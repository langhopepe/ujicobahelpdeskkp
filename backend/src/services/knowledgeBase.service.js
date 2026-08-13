/**
 * Knowledge base service.
 *
 * Retrieves the most relevant KnowledgeBase entries for a user message and
 * turns them into grounding context for the Gemini prompt, so the chatbot
 * only answers helpdesk / administrative topics from the KB.
 */

const prisma = require("../config/database");

const MAX_MATCHES = 3;

/** Tokenize Indonesian text into lowercase word stems. */
function tokenize(text) {
  const raw = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const stop = new Set([
    "yang", "dan", "atau", "di", "ke", "dari", "dengan", "untuk", "pada",
    "apakah", "bagaimana", "kenapa", "mengapa", "saya", "aku", "anda", "kamu",
    "sudah", "tidak", "belum", "bisa", "dapat", "tolong", "minta", "mau",
    "adalah", "itu", "ini", "ada", "bukan", "saat", "jika", "kalau",
    "silahkan", "silakan", "coba", "yah", "ya", "hai", "halo", "hello",
  ]);
  return raw.filter((word) => !stop.has(word));
}

function scoreEntry(queryTokens, entry) {
  const corpus = tokenize(`${entry.question} ${entry.keywords || ""} ${entry.category}`);
  if (corpus.length === 0) return 0;
  let hits = 0;
  for (const token of queryTokens) {
    if (corpus.includes(token)) hits += 1;
  }
  return hits / Math.max(1, Math.sqrt(queryTokens.length));
}

/**
 * Return the top matching KB entries for a user message.
 * @returns {Promise<Array<{category: string, question: string, answer: string, score: number}>>}
 */
async function searchKnowledgeBase(query) {
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return [];

  const entries = await prisma.knowledgeBase.findMany({
    where: { active: true },
    select: { category: true, question: true, answer: true, keywords: true },
  });

  return entries
    .map((entry) => ({ ...entry, score: scoreEntry(queryTokens, entry) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_MATCHES);
}

/**
 * Build the grounding context (system prompt) for Gemini.
 * @param {Array} matches entries from searchKnowledgeBase
 * @param {boolean} retry true when retrying after a "not helpful" answer
 * @returns {string}
 */
function buildSystemPrompt(matches, retry = false) {
  let kbSection = "Tidak ada artikel pengetahuan yang relevan ditemukan. " +
    "Anda hanya boleh membantu topik helpdesk kampus yang sudah jelas, dan " +
    "jangan menjawab pertanyaan di luar layanan helpdesk.";

  if (matches.length > 0) {
    kbSection = matches
      .map(
        (m, i) =>
          `[Artikel ${i + 1}] Kategori: ${m.category}\nPertanyaan: ${m.question}\nJawaban: ${m.answer}`,
      )
      .join("\n\n");
  }

  let prompt = `Anda adalah asisten chatbot Helpdesk kampus yang ramah.

TUGAS: Hanya membantu hal-hal yang terkait dengan layanan helpdesk, administrasi kampus, dan pengaduan (mis. login akun, email kampus, WiFi, KTM/NIM, printer, reset password, prosedur pengaduan). Gunakan bahasa Indonesia yang ringkas, jelas, dan empatik.

BATASAN PENTING:
1. Hanya jawab berdasarkan pengetahuan helpdesk yang disediakan di bawah. JANGAN membuat fakta sendiri.
2. Jika pertanyaan user TIDAK terkait helpdesk kampus (mis. pertanyaan umum tentang sains, kesehatan, politik, agama, atau opini), jangan menjawab isinya. Sampaikan dengan sopan bahwa Anda hanya dapat membantu topik helpdesk kampus, dan tawarkan untuk mengalihkan ke agen manusia jika diperlukan.
3. Jika artikel pengetahuan tidak relevan dengan pertanyaan, jawab dengan sopan bahwa Anda belum memiliki informasi itu, dan sarankan pengalihan ke agen manusia.

PENGETAHUAN HELPDESK:
${kbSection}`;

  if (retry) {
    prompt += `

PERINTAH RETRY: Jawaban Anda sebelumnya DINILAI TIDAK MEMBANTU oleh user. Berikan jawaban BARU dengan pendekatan yang BERBEDA: lebih spesifik, langkah-langkah praktis yang bisa langsung dicoba, dan hindari mengulangi jawaban sebelumnya. Tetap patuhi batasan topik di atas.`;
  }

  return prompt;
}

module.exports = { searchKnowledgeBase, buildSystemPrompt };