/**
 * Gemini AI service (@google/generative-ai).
 *
 * Sends a user message (with prior ticket conversation history) to the
 * `gemini-flash-latest` model and returns the model's text reply.
 *
 * Requires GEMINI_API_KEY in .env. If it is missing, `getAiReply` returns
 * `{ ok: false }` so callers can degrade gracefully during development.
 */

require("dotenv").config();

const { GoogleGenerativeAI } = require("@google/generative-ai");

const { buildSystemPrompt } = require("./knowledgeBase.service");

const MODEL = "gemini-flash-latest";

function isConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

/**
 * Map stored Message records into Gemini chat history.
 * Consecutive messages with the same speaker are merged so user/model
 * turns always alternate (required by the Gemini chat API).
 *
 * @param {Array<{sender: string, content: string}>} messages ordered by createdAt ascending
 * @returns {Array<{role: "user"|"model", parts: [{text: string}]}>}
 */
function buildHistory(messages) {
  const history = [];
  for (const m of messages) {
    const role = m.sender === "USER" ? "user" : "model";
    const last = history[history.length - 1];
    if (last && last.role === role) {
      last.parts[0].text += `\n${m.content}`;
    } else {
      history.push({ role, parts: [{ text: m.content }] });
    }
  }
  return history;
}

/**
 * Get an AI reply for `message` given prior conversation `messages`.
 * @param {Array<{sender: string, content: string}>} messages ordered ascending
 * @param {string} message
 * @param {{kbMatches?: Array<{category: string, question: string, answer: string, score: number}>, retry?: boolean}} [options]
 * @returns {Promise<{ok: true, reply: string} | {ok: false, error: string}>}
 */
async function getAiReply(messages, message, options = {}) {
  if (!isConfigured()) {
    return { ok: false, error: "GEMINI_API_KEY tidak dikonfigurasi di .env" };
  }

  const systemPrompt = buildSystemPrompt(
    options.kbMatches || [],
    Boolean(options.retry),
  );

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: MODEL });
  const chat = model.startChat({
    history: buildHistory(messages),
    systemInstruction: { parts: [{ text: systemPrompt }] },
  });

  try {
    const result = await chat.sendMessage(message);
    const reply = result.response.text();
    if (!reply) {
      return { ok: false, error: "Gemini mengembalikan respons kosong" };
    }
    return { ok: true, reply };
  } catch (err) {
    console.error("[gemini] Gagal mendapatkan balasan:", err.message);
    return { ok: false, error: err.message };
  }
}

module.exports = { getAiReply, isConfigured, MODEL };

module.exports = { getAiReply, isConfigured, MODEL };