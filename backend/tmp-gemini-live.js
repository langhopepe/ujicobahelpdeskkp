const WebSocket = require("ws");
const http = require("http");

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(
      { host: "localhost", port: 5000, path, method, headers: data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {} },
      (res) => {
        let raw = "";
        res.on("data", (c) => (raw += c));
        res.on("end", () => resolve(JSON.parse(raw)));
      },
    );
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const events = [];
    ws.on("message", (d) => events.push(JSON.parse(d.toString())));
    ws.on("open", () => resolve({ ws, events }));
    ws.on("error", reject);
  });
}

function waitFor(client, pred, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      if (pred(client.events)) return resolve();
      if (Date.now() - start > timeout) return reject(new Error("timeout"));
      setTimeout(check, 200);
    };
    check();
  });
}

async function main() {
  const t = await request("POST", "/api/pengaduan", {
    email: "andi.pratama@example.com",
    identity_number: "2023010001",
    issue_description: "Tes Gemini real-time: printer lab tidak terdeteksi setelah update driver.",
  });
  const token = t.ticket.token;
  console.log("ticket:", token.slice(0, 8));

  const user = await connectWs(`ws://localhost:5000/?token=${token}`);
  await waitFor(user, (ev) => ev.some((e) => e.type === "connected"));
  user.ws.send(JSON.stringify({ type: "chat", content: "Halo, bagaimana cara saya mengatasi printer yang tidak terdeteksi?" }));

  await waitFor(user, (ev) => ev.some((e) => e.type === "user"));
  console.log("user echo OK");
  await waitFor(user, (ev) => ev.some((e) => e.type === "ai"));
  const ai = user.events.find((e) => e.type === "ai").message;
  console.log("AI REPLY (real):", ai.content.slice(0, 200));

  if (ai.content.includes("layanan asisten otomatis sedang tidak tersedia")) {
    throw new Error("Masih fallback! Gemini tidak merespons.");
  }
  user.ws.close();
  console.log("GEMINI REAL REPLY VERIFIED");
  process.exit(0);
}

main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });