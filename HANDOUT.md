# HANDOUT — Proyek Eksperimen: AI Helpdesk Ticketing

> Dokumen ini adalah handout lengkap proyek **eksperimen** (proof-of-concept) yang tujuannya menjadi
> acuan untuk membangun **proyek sesungguhnya** nanti. Semua isi di sini adalah **hasil yang sudah
> terbukti berjalan** (bukan teori): arsitektur, kode, konfigurasi produksi, dan pelajaran di lapangan
> saat mendeploy.
>
> Repo: `github.com/langhopepe/ujicobahelpdeskkp`

---

## 1. Ringkasan & Tujuan

Aplikasi **helpdesk ticketing berbasis AI** dengan 3 aktor:
- **User** — mengirim pengaduan lewat form; melacak tiket & chat lewat link yang dikirim via email.
- **AI (Gemini)** — membalas chat user secara otomatis, hingga user meminta dialihkan ke manusia.
- **Agent/Admin** — melihat daftar tiket, mengambil alih chat, membalas, dan menutup tiket. Dashboard agent menerima notifikasi real-time (WebSocket) saat ada tiket baru/dieskalasi.

Ini eksperimen untuk: memvalidasi arsitektur (Express + Prisma/MySQL + WebSocket + AI), proses deploy gratis tanpa kartu kredit, dan integrasi email. Proyek sesungguhnya akan berkembang dari pola di bawah.

---

## 2. Arsitektur

```
Browser (frontend)
   │  HTTPS (REST: axios)          │  WSS (WebSocket "ws")
   ▼                              ▼
Vercel (React/Vite frontend)   Railway (Express backend)   ──►  Aiven MySQL (gratis)
   ▲                              │  │
   └── VITE_API_URL ──────────────┘  ├─► Gemini API (AI reply)
                                     └─► Brevo API (email tiket)
```

- **Frontend** dan **backend** adalah 2 deploy terpisah dari repo yang sama (monorepo: `backend/`, `frontend/`).
- **Komunikasi**: REST untuk operasi CRUD; **WebSocket** untuk chat real-time (satu koneksi panjang, upgrade di server yang sama dengan HTTP via `ws`).
- **State chat ada 2 sumber**: DB (pesan tersimpan) + in-memory di backend (state `ai/esc/taken`, grup koneksi). In-memory **reset saat server restart**.

---

## 3. Stack & Versi (terverifikasi bekerja)

**Backend** (`backend/`)
| Teknologi | Versi | Catatan |
|---|---|---|
| Node.js | **>=20.19.0** | Wajib; Prisma 7 tidak jalan di Node 18 |
| Express | 5.2.1 | `app.use("/api", ...)`, middleware CORS + JSON |
| Prisma | 7.9.1 | **Wajib driver adapter** utk MySQL (`@prisma/adapter-mariadb`) |
| @prisma/client | 7.9.1 | v7 **tidak** auto-generate saat install → harus `prisma generate` |
| ws | 8.21.3 | WebSocket server di server HTTP yang sama |
| @google/generative-ai | 0.24.1 | Model `gemini-flash-latest` |
| nodemailer | 9.0.5 | Mode fallback; primer = Brevo HTTP API |
| cors, dotenv, uuid | — | utilities |

**Frontend** (`frontend/`)
| Teknologi | Versi |
|---|---|
| Vite + React | 8.x / React 19 |
| TypeScript | ~6.0 |
| axios, react-router-dom 7, tailwindcss 3, lucide-react, oxlint | — |

**Produksi (gratis, tanpa kartu kredit — hasil eksplorasi):**
| Komponen | Provider | Setelan penting |
|---|---|---|
| Backend | **Railway** (trial $5/30 hari → free $1/bln) | root directory `backend`; Railpack auto-build |
| Frontend | **Vercel** (free selamanya) | root directory `frontend`; SPA rewrite |
| Database | **Aiven MySQL** (free) | TLS wajib: `DB_SSL=true` |
| Email | **Brevo API** (free, 300 email/hari) | via HTTPS — Railway blokir port SMTP |

---

## 4. Struktur Repo

```
ujicobahelpdeskkp/
├── backend/
│   ├── package.json          # start, build (prisma generate), db:push/seed/studio
│   ├── prisma.config.ts      # datasource url dari env (Prisma 7 style)
│   ├── prisma/
│   │   ├── schema.prisma     # RegisteredUser, Ticket, Message
│   │   └── seed.js           # data demo (idempotent)
│   └── src/
│       ├── server.js              # entry: CORS, routes, /health, WSS
│       ├── config/database.js     # PrismaClient + driver adapter + SSL options
│       ├── routes/
│       │   ├── pengaduan.js       # POST /api/pengaduan, GET /api/tickets[/:token]
│       │   └── admin.js           # GET /api/admin/summary
│       ├── services/
│       │   ├── email.service.js   # Brevo HTTP API (primer) / SMTP (fallback)
│       │   └── gemini.service.js  # gemini-flash-latest, history handling
│       └── websocket/
│           └── ticketChat.js      # protokol chat user ↔ ai ↔ agent (628 baris)
├── frontend/
│   ├── vercel.json           # {"rewrites":[{...,"/index.html"}]} (SPA)
│   └── src/
│       ├── lib/api.ts            # axios; API_URL dari VITE_API_URL
│       ├── hooks/useTicketSocket.ts  # WS_URL turun dari VITE_API_URL (http→ws)
│       ├── pages/  components/  App.tsx
├── render.yaml               # TIDAK DIPAKAI (rencana Render lama, dibatalkan)
└── HANDOUT.md                # dokumen ini
```

---

## 5. Database (Prisma / MySQL)

`schema.prisma` (provider `mysql`, url di `prisma.config.ts` dari `DATABASE_URL`):

- **RegisteredUser** `@map("registered_users")`: `id` (uuid), `email` (unique), `name`, `identityNumber` (unique, snake `identity_number`), `createdAt`, `updatedAt`. Relasi `tickets`.
- **Ticket** `@map("tickets")`: `id` (uuid), `token` (uuid, unique — dipakai user sbg kunci link/chat), `status` (`OPEN`/`CLOSED`), `issueDescription` (`@db.Text`, snake `issue_description`), `registeredUserId`, `handledBy` (String?, name agen yg mengambil), timestamps. Relasi `messages`.
- **Message** `@map("messages")`: `id`, `ticketId`, `sender` (`USER`/`AGENT`/`AI`), `content` (`@db.Text`), `createdAt`.
- `prisma.config.ts` membaca `DATABASE_URL` dari env; `db:seed` diatur di sana.
- Seed `seed.js`: idempotent; menghapus data seed lalu membuat 2 user demo (**Andi Pratama**, **Siti Rahayu**), 3 tiket + percakapan contoh. **Wajib `db:push` dulu** (tidak ada folder migrations).

Koneksi (`src/config/database.js`) — penting:
- `DATABASE_URL` diparse manual (`new URL`) → host/port/user/password/database.
- Driver: `PrismaMariaDb` (`@prisma/adapter-mariadb`), `connectTimeout 5000`, `connectionLimit = DB_CONNECTION_LIMIT || 5`.
- TLS diaktifkan bila `DB_SSL === "true"`; `rejectUnauthorized` ikut `DB_SSL_REJECT_UNAUTHORIZED`.

---

## 6. Backend — REST API

Entry: `src/server.js`. Semua di bawah `/api`.

| Method & Path | Deskripsi |
|---|---|
| `GET /health` | Healthcheck → `{status:"ok", uptime}` |
| `POST /api/pengaduan` | Daftarkan pengaduan. Body `{email, identity_number, issue_description}`. Validasi user (email+identityNumber harus cocok di Tabel RegisteredUser) → buat Ticket+token → broadcast `ticket:new` ke agent → kirim email (non-fatal). Response `400` field kosong, `404` user tak terdaftar, `201 {message, ticket:{id,token,status,link}, email:{sent,reason}}` |
| `GET /api/tickets?status=OPEN` | Daftar tiket (+ user, count pesan, state `ai/esc/taken`) utk sidebar agent |
| `GET /api/tickets/:token` | Detail tiket + riwayat pesan asc |
| `GET /api/admin/summary` | Statistik dashboard: counts (total/open/closed/users/messages/byState), last7Days (created/closed per hari), recentTickets (10), agentSummary (per `handledBy`) |

Catatan: `CORS_ORIGIN` default `"*"` bila env kosong (server.js:31). Link email dibuat dari `TICKET_BASE_URL` + `/` + token.

---

## 7. Backend — WebSocket Protocol (`ws`)

Server: `WebSocketServer({ server })` pada port HTTP yang sama (biasanya 8080). URL koneksi:

- **User**: `wss://HOST/?token=<TOKEN>` — validasi token; token invalid ditutup `1008`.
- **Agent**: `wss://HOST/?role=agent[&name=NamaAgen]`.

### State tiket (in-memory, per ticketId)
- `"ai"` — ditangani Gemini (default). Agent **belum** boleh join.
- `"esc"` — dieskalasi (agent diberitahu `ticket:escalated`). Join diizinkan; Gemini tetap balas sampai agent mengambil.
- `"taken"` — agent sudah mengambil/membalas; Gemini **nonaktif**.

### Eskalasi
- Deteksi kata kunci user (list di `ticketChat.js`: "alihkan ke agen", "bicara dengan admin", "minta agen", dll.) → langsung notifikasi semua agent.
- Setelah `ESCALATION_MAX_FAILURES = 2` kegagalan Gemini beruntun → auto-escalate.
- Saat escalate: simpan pesan AI notice, broadcast `{type:"ai", message}` ke grup + `{type:"ticket:escalated", ticketId}` ke semua agent.

### Wire protocol (JSON)

Client → Server:
```
{type:"chat", content}                       // user
{type:"chat", ticketId, content}             // agent
{type:"agent:join", ticketId} / {type:"agent:leave", ticketId}
{type:"agent:takeOver", ticketId}
{type:"agent:close", ticketId}
```

Server → Client:
```
{type:"connected", ticketId, status, takenOver}      // user
{type:"connected", role:"agent"}                     // agent
{type:"history", messages:[...]}
{type:"joined", ticketId, status, state, takenOver}  // agent join (harus state esc/taken)
{type:"user"|"ai"|"agent", message}
{type:"agent:takenOver", ticketId}
{type:"ticket:new", ticket}         // broadcast ke agent
{type:"ticket:escalated", ticketId} // broadcast ke agent
{type:"ticket:closed", ticketId}    // grup + agent
{type:"error", message}
```

### Rules penting di handler
- Tiket CLOSED menolak pesan baru.
- Jika state `taken`, pesan user TIDAK diteruskan ke Gemini (langsung ke agent).
- Ketika agent membalas/takeOver → `handledBy` diisi nama agen (dipakai admin summary).
- `buildHistory` di gemini.service menggabung pesan berantai dari speaker yang sama (agar role `user`/`model` selalu bergantian — syarat Gemini API).

---

## 8. Frontend (Vite + React)

- `src/lib/api.ts`: `API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5000"`. Mengirim `POST /api/pengaduan`, `GET /api/tickets[...]`, `GET /api/admin/summary`.
- `src/hooks/useTicketSocket.ts`:
  - `WS_BASE_URL = VITE_WS_URL ?? VITE_API_URL.replace(/^http/,"ws")` → otomatis `ws://`/`wss://` dari API URL.
  - Koneksi `new WebSocket(\`${WS_BASE_URL}/?token=...\`)`; menangani `connected/history/user/ai/agent/ticket:closed/error`; dedup pesan by id; ada `reconnect` (bump session).
- `vercel.json`: rewrite semua path ke `index.html` (SPA routing).
- Build: `tsc -b && vite build`; lint `oxlint`.

---

## 9. Environment Variables

### Backend (di Railway → tab Variables)
| Var | Nilai produksi | Keterangan |
|---|---|---|
| `DATABASE_URL` | `mysql://USER:PASS@HOST:PORT/DBNAME?ssl-mode=REQUIRED` | dari Aiven (Service URI) |
| `DB_SSL` | `true` | membentuk opsi TLS adapter |
| `DB_SSL_REJECT_UNAUTHORIZED` | `false` | biarkan false (sertifikat Aiven) |
| `DB_CONNECTION_LIMIT` | `5` | pool koneksi |
| `BREVO_API_KEY` | `xkeysib-...` | **primer** utk email via HTTP API |
| `SMTP_FROM` | `Helpdesk <ballcorn.help@gmail.com>` | pengirim; email ini harus **diverifikasi di Brevo** |
| `SMTP_HOST/PORT/SECURE/USER/PASS` | (opsional) | hanya dipakai kalau `BREVO_API_KEY` kosong |
| `GEMINI_API_KEY` | `...` | key Gemini |
| `CORS_ORIGIN` | `https://<nama>.vercel.app` | isi setelah frontend jadi |
| `TICKET_BASE_URL` | `https://<nama>.vercel.app/ticket` | isi setelah frontend jadi (dipakai link email + respon API) |
| `PORT` | **jangan diisi** | Railway inject otomatis (8080) |

### Frontend (di Vercel → Project Settings → Environment Variables)
| Var | Nilai |
|---|---|
| `VITE_API_URL` | `https://<backend>.up.railway.app` (tanpa garis miring akhir) |
| `VITE_WS_URL` | (opsional; default turun dari `VITE_API_URL`) |

---

## 10. Deployment (panduan yang TERBUKTI jalan)

> Urutan penting: backend → (tentukan URL backend) → frontend → (tentukan URL frontend) → set `CORS_ORIGIN` + `TICKET_BASE_URL` di backend → redeploy.

### 10.1 Database — Aiven MySQL (free)
1. console.aiven.io → Create service → MySQL → plan **Free/Hobbyist** → buat; tunggu Running.
2. Salin **Service URI** (`mysql://...?ssl-mode=REQUIRED`).
3. Isi sementara `backend/.env` (khusus utk db push):
   ```
   DATABASE_URL="<Service URI>"
   DB_SSL=true
   DB_SSL_REJECT_UNAUTHORIZED=false
   DB_CONNECTION_LIMIT=5
   ```
4. Dari `backend/`:
   ```
   npm install
   npm run db:push     # buat tabel (Prisma 7, cara ini)
   npm run db:seed     # data demo (opsional)
   ```

### 10.2 Backend — Railway (tanpa kartu)
1. railway.com → Sign up (via GitHub). Trial $5/30 hari otomatis.
2. New Project → Deploy from GitHub → pilih repo → **Root Directory = `backend`**.
   - ⚠️ Root Directory ada di **Settings → Source** (bukan menu Deploy). Tanpa ini Railpack gagal: `could not determine how to build the app`.
3. Tab Variables: isi semua var backend di §9.
4. Railpack otomatis: `npm install` → `npm run build` (prisma generate) → `npm start`.
5. Settings → Networking → **Generate Domain** → URL `https://<nama>.up.railway.app`. Tes `/health`.
6. ⚠️ **JANGAN aktifkan Serverless** (biar tidak tidur). Free tidak tidur selama kredit ada.

### 10.3 Frontend — Vercel (free)
1. vercel.com → Add New → Project → import repo → **Root Directory = `frontend`** (framework terdeteksi Vite).
2. Env: `VITE_API_URL = https://<nama>.up.railway.app`. Deploy.
3. Tutup loop: set `CORS_ORIGIN` & `TICKET_BASE_URL` di Railway = URL Vercel. Railway auto-redeploy.

### 10.4 Email — Brevo (karena Railway memblokir port SMTP)
1. Rilis alasan: di Railway, koneksi ke `smtp.gmail.com:587/465` DAN `smtp-relay.brevo.com:587` semuanya **timeout** — outbound SMTP terblokir. HTTPS (443) lancar → solusi: HTTP API.
2. daftar brevo.com (free, tanpa kartu) → menu **SMTP & API → API Keys** → salin **v3 API key** (awal `xkeysib-...`).
3. Set `BREVO_API_KEY` + `SMTP_FROM`. **Verifikasi sender**: Brevo → menu Senders → add `ballcorn.help@gmail.com` → klik link konfirmasi di email.
4. Kode `email.service.js`: jika `BREVO_API_KEY` ada → `POST https://api.brevo.com/v3/smtp/email` (fetch, timeout 30s); jika tidak → fallback nodemailer SMTP.

### 10.5 Menyalakan/mematikan (hemat)
- Matikan backend tanpa hapus: Railway → Settings → **Replicas = 0** (biaya $0, variabel aman). Nyalakan lagi → Replicas = 1.
- Aiven free: tidak ada biaya → boleh dibiarkan menyala.
- Vercel: gratis selamanya → biarkan.

---

## 11. Pelajaran Lapangan & Gotchas (paling berharga utk proyek berikut)

1. **Prisma 7 berubah besar**: `@prisma/client` **tidak auto-generate** saat `npm install` → wajib script `build: prisma generate`. Node **>=20.19**. URL datasource pindah dari `schema.prisma` ke `prisma.config.ts`. MySQL/TLS wajib pakai driver adapter (`@prisma/adapter-mariadb`) — koneksi default/`connectionString` tidak diandalkan.
2. **Railway memblokir outbound SMTP (587/465)** → semua pengiriman SMTP `Connection timeout`. Solusi teruji: **email lewat HTTP API** (Brevo). Ini pola penting: bila hosting memblokir port tertentu, pindah ke API berbasis HTTPS.
3. **Railpack (build Railway)**: monorepo harus set **Root Directory** atau build gagal dengan pesan `could not determine how to build the app` (analyze root yang tidak ada package.json).
4. **Deploy error `failed to fetch oauth token: denied`** di Railway = error infrastruktur transient. Solusi: **Redeploy** (atau tunggu 2-5 mnt + Clear build cache). Bukan error kode.
5. **Gmail app password**: harus **tanpa spasi** (16 char), 2FA aktif, dan `SMTP_USER` = email Gmail lengkap.
6. **Brevo punya 3 hal berbeda**: `SMTP_USER` (login relay, mis. `b54bb7001@smtp-brevo.com`), `SMTP key`, dan **API key v3** (`xkeysib-...`). Untuk HTTP API pakai API key; sender (`SMTP_FROM`) harus email yang **diverifikasi**.
7. **Environment variable di Railway**: jangan sertakan tanda kutip `"..."` pada nilainya (kode kami sudah strip kutip, tapi lebih aman tanpa kutip).
8. **Link email**: dulu hardcoded `http://localhost:5173` → harus `TICKET_BASE_URL`. Selalu cek: kode manapun yang memakai URL lokal di dev akan salah di prod.
9. **Landscape free hosting 2026 berubah cepat** (hasil eksplorasi kami):
   - **Koyeb**: diakuisisi **Mistral (Feb 2026)** → pendaftaran baru hanya paket berbayar (free dihapus).
   - **Glitch** (tutup Jul 2025), **Adaptable** (tutup Feb 2025).
   - **Render**: minta kartu; **SMTP diblokir di free tier** (sejak Sep 2025); tidur 15 mnt.
   - **Belmo/Bonto**: baru/kecil, diragukan.
   - **Sevalla**, **Fly.io**, **Railway**, **Heroku**: butuh kartu atau trial terbatas.
   - Yang bertahan gratis tanpa kartu: **Railway** (trial, lalu $1/bln), **Vercel** (frontend), **Aiven** (MySQL), **Brevo** (email), **Serv00** (manual SSH, selalu hidup, ada MySQL sendiri — cadangan utk always-on gratis selamanya).
10. **State chat in-memory** (`ticketGroups`, `ticketState`, `aiFailStreak`) **hilang saat restart** → state `ai/esc/taken` tidak persist. Untuk produksi sungguhan, pertimbangkan persist (Redis/db) atau toleransi reset.
11. **Kesalahan umum yang sudah teratasi**:
    - Email link menunjuk `localhost` (fix: `TICKET_BASE_URL`).
    - SMTP timeout (fix: Brevo HTTP API).
    - 404 di `/api/pengaduan` (fix: `VITE_API_URL` harus backend agent, bukan domain frontend).
    - Railpack build gagal (fix: Root Directory = `backend`).

---

## 12. Runbook Local Development

```
# Backend (terminal 1)
cd backend
npm install
npm run db:push      # schema ke MySQL lokal (.env)
npm run db:seed      # data demo
node --watch src/server.js   # atau npm run dev (port 5000)

# Frontend (terminal 2)
cd frontend
npm install
npm run dev          # Vite, port 5173

# Tes
POST http://localhost:5000/api/pengaduan
  {"email":"andi.pratama@example.com","identity_number":"2023010001","issue_description":"..."}
Buka http://localhost:5173         # user form
Chat : ws://localhost:5000/?token=<TOKEN>
Agent: ws://localhost:5000/?role=agent
```

---

## 13. Checklist untuk Proyek Sesungguhnya (reuse vs ubah)

**Reuse persis (sudah teruji):**
- Struktur Express (routes/services/websocket terpisah), protokol WebSocket, skema fondasi (Ticket + Message).
- Pola email via HTTP API (Brevo) dengan fallback SMTP.
- Deployment backend Railway + frontend Vercel + DB Aiven (tanpa kartu).
- Prisma 7 + driver adapter + buildscript `prisma generate`.

**Perlu diperkuat untuk produksi nyata:**
- **Autentikasi & otorisasi** (agent/login, JWT) — saat ini agent dashboard **tanpa login**, `?role=agent` siapa pun bisa.
- **Persist state** anti-restart (Redis/pub/sub bila multi-replica; sticky session tidak wajib di Railway tapi perlu dipikirkan utk skala).
- **Rate limiting**, validasi input lebih ketat, sanitasi.
- **Migrations** (`prisma migrate`) daripada `db:push`.
- **HTTPS/domain custom**, logging terstruktur, monitoring (uptime) — banyak tersedia saat naik ke plan berbayar/host lain.
- **Email sender dedicated** (verifikasi domain) bila volume naik.
- Backup DB otomatis.
```
```