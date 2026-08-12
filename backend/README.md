# Helpdesk Backend (Fase 1â€“2)

Backend untuk aplikasi Helpdesk Tiket berbasis AI Chatbot (Gemini API) dan
Live Chat Agent.

**Stack:** Node.js (LTS) Â· Express.js Â· MySQL + Prisma Â· WebSocket (`ws`) Â·
Nodemailer Â· Gemini API

> Status: **Fase 2 â€” REST API pengaduan + email, WebSocket chat, dan integrasi
> Gemini AI.** Autentikasi JWT dan live-chat manual belum diimplementasikan.

## Struktur Folder

```
backend/
â”œâ”€â”€ src/
â”‚   â”œâ”€â”€ server.js            # Entry point (Express + WebSocket upgrade)
â”‚   â”œâ”€â”€ config/
â”‚   â”‚   â””â”€â”€ database.js      # Prisma Client singleton (MySQL via MariaDB adapter)
â”‚   â”œâ”€â”€ routes/
â”‚   â”‚   â””â”€â”€ pengaduan.js     # POST /api/pengaduan + GET /api/tickets/:token
â”‚   â”œâ”€â”€ services/
â”‚   â”‚   â”œâ”€â”€ email.service.js # Nodemailer (email tiket + link)
â”‚   â”‚   â””â”€â”€ gemini.service.js# Gemini AI (gemini-flash-latest)
â”‚   â”œâ”€â”€ websocket/
â”‚   â”‚   â””â”€â”€ ticketChat.js    # Validasi token, grouping per tiket, alur AI
â”‚   â”œâ”€â”€ middleware/          # (kosong â€” untuk fase berikutnya)
â”‚   â”œâ”€â”€ routes/              # (lihat pengaduan.js di atas)
â”‚   â””â”€â”€ services/            # (lihat email/gemini service di atas)
â”œâ”€â”€ prisma/
â”‚   â”œâ”€â”€ schema.prisma        # Model RegisteredUser, Ticket, Message (MySQL)
â”‚   â””â”€â”€ seed.js              # Sample data lengkap (idempotent)
â”œâ”€â”€ prisma.config.ts         # Konfigurasi Prisma 7 (datasource + seed)
â”œâ”€â”€ .env                     # Local env (tidak di-commit)
â”œâ”€â”€ .env.example             # Template env untuk dokumentasi
â”œâ”€â”€ .gitignore
â”œâ”€â”€ package.json
â””â”€â”€ package-lock.json
```

## Prasyarat

- Node.js 20+ (current LTS)
- MySQL server berjalan di `localhost:3306`
- Database sudah dibuat, misalnya:

```sql
CREATE DATABASE helpdesk_dev;
```

## Setup

```bash
# 1. Masuk ke folder backend
cd backend

# 2. Install dependencies
npm install

# 3. Buat file .env dari template
copy .env.example .env
# lalu sesuaikan DATABASE_URL, GEMINI_API_KEY, SMTP_*, JWT_SECRET, PORT

# 4. Sinkronkan schema ke database (buat tabel)
npx prisma db push
# atau untuk migration formal: npx prisma migrate dev

# 5. Seed sample data
npx prisma db seed

# 6. Jalankan server
npm run dev            # atau: node src/server.js
```

Server berjalan di `http://localhost:5000` (sesuaikan via `PORT` di `.env`).
Health check: `GET http://localhost:5000/health`.

> Catatan: Prisma 7 membutuhkan driver adapter. Koneksi database sudah
> dikonfigurasi di `src/config/database.js` menggunakan
> `@prisma/adapter-mariadb` (kompatibel dengan MySQL).

## Schema Database

- **RegisteredUser** â€” `id` (UUID), `email` (unique), `name`,
  `identity_number` (unique, NIM/ID), relasi `hasMany` Ticket.
- **Ticket** â€” `id` (UUID), `token` (UUID unique), `status`
  (`OPEN` | `CLOSED`), `issue_description` (text), `registered_user_id` (FK),
  relasi `belongsTo` RegisteredUser dan `hasMany` Message.
- **Message** â€” `id` (UUID), `ticket_id` (FK), `sender`
  (`USER` | `AGENT` | `AI`), `content` (text).

## Seed Data

`prisma/seed.js` mengisi data untuk local development:

- **2 RegisteredUser:** Andi Pratama (`2023010001`) dan Siti Rahayu
  (`2023010002`).
- **3 Tiket** (1â€“2 per user) dengan status `OPEN` dan `CLOSED`:
  - Login gagal ke Sistem Akademik.
  - Printer lab 2 tidak terdeteksi.
  - Lupa password email kampus.
- **17 Messages** yang menunjukkan interaksi nyata `USER â†’ AI â†’ USER â†’ AGENT`
  dengan timestamp berurutan.

Script bersifat **idempotent** â€” aman dijalankan berkali-kali. Ia menghapus
hanya record yang di-seed (berdasarkan `email` dan `token` unik) lalu
membuatnya ulang dalam satu transaksi.

```bash
npx prisma db seed
```

## Prisma Studio

Prisma Studio adalah GUI untuk melihat dan mengubah data langsung di database
tanpa menulis SQL.

```bash
npx prisma db studio
# alias: npm run db:studio
```

Browser akan terbuka di `http://localhost:5555`.

**Kapan Prisma Studio berguna:**

- **Data exploration** â€” melihat struktur tabel dan relasi (User â†’ Ticket â†’
  Message) secara visual.
- **Debugging** â€” memeriksa data yang dihasilkan oleh seed atau API selama
  development.
- **Manual seed adjustment** â€” menambah/mengubah/hapus record sementara untuk
  menguji skenario (misal mengubah status tiket ke `CLOSED`).

> Tips: gunakan tombol **Filter** untuk menyaring relasi dan
> **Relations** tab untuk menavigasi data terkait.

## Perintah yang Berguna

| Perintah                       | Kegunaan                                        |
| ------------------------------ | ----------------------------------------------- |
| `npm run dev`                  | Jalankan server dengan auto-restart             |
| `npm start`                    | Jalankan server (production-style)              |
| `npx prisma db push`           | Sinkronkan schema ke database (tanpa migration) |
| `npx prisma migrate dev`       | Buat migration formal + apply                   |
| `npx prisma db seed`           | Isi sample data                                 |
| `npx prisma studio`            | Buka Prisma Studio                              |
| `npx prisma generate`          | Regenerasi Prisma Client                        |

## Environment Variables

Salin `.env.example` ke `.env` lalu sesuaikan:

| Variable         | Contoh                                             |
| ---------------- | -------------------------------------------------- |
| `DATABASE_URL`   | `mysql://root:password@localhost:3306/helpdesk_dev` |
| `GEMINI_API_KEY` | (placeholder untuk fase AI chatbot)                |
| `SMTP_*`         | (placeholder untuk fase email)                     |
| `JWT_SECRET`     | (placeholder untuk fase autentikasi)               |
| `PORT`           | `5000`                                             |

## REST API (Fase 2)

### POST /api/pengaduan

Mendaftarkan pengaduan baru. Memvalidasi pengguna ke tabel `RegisteredUser`
(email + identity_number harus cocok), membuat `Ticket` + token UUID, lalu
mengirim email berisi link `http://localhost:5173/ticket/<TOKEN>`.

```bash
curl -X POST http://localhost:5000/api/pengaduan \
  -H "Content-Type: application/json" \
  -d '{"email":"andi.pratama@example.com","identity_number":"2023010001","issue_description":"WiFi kampus tidak dapat diakses di gedung A."}'
```

**Respons sukses (201):**
```json
{
  "message": "Pengaduan berhasil didaftarkan. Periksa email Anda.",
  "ticket": { "id": "...", "token": "...", "status": "OPEN", "link": "http://localhost:5173/ticket/..." },
  "email": { "sent": true }
}
```

- `400` â€” field wajib kosong.
- `404` â€” email / identity_number tidak cocok dengan pengguna terdaftar.
- `email.sent: false` â€” SMTP tidak dikonfigurasi / gagal kirim (tiket tetap dibuat).

### GET /api/tickets/:token

Mengambil metadata tiket + riwayat pesan (untuk UI chat).

```bash
curl http://localhost:5000/api/tickets/0e0bfdd2-d3ab-40a2-be00-e7da4d367739
```

## WebSocket Chat (Fase 2)

Connect dengan token tiket dari URL:

```
ws://localhost:5000/?token=<TICKET_TOKEN>
```

Token divalidasi terhadap tabel `Ticket`; koneksi dikelompokkan per ticketId
(menggunakan `Map<ticketId, Set<WebSocket>>`). Token invalid â†’ koneksi ditutup
(kode `1008`).

**Client â†’ Server:**
```json
{ "type": "chat", "content": "Apakah WiFi gedung A sedang ada masalah?" }
```

**Server â†’ Client:**

| Type        | Payload                                  |
| ----------- | ---------------------------------------- |
| `connected` | `{ ticketId, status }`                   |
| `history`   | `{ messages: [...] }`                    |
| `user`      | `{ message }` (echo pesan USER)          |
| `ai`        | `{ message }` (balasan Gemini, sender AI)|
| `error`     | `{ message }`                            |

Alur: pesan USER disimpan â†’ dikirim ke Gemini (`gemini-flash-latest`, dengan
riwayat percakapan sebagai konteks) â†’ balasan AI disimpan (sender `AI`) â†’
di-broadcast ke seluruh grup WebSocket tiket tersebut.

Jika `GEMINI_API_KEY` kosong atau Gemini gagal, disimpan pesan pengganti:
_layanan asisten otomatis sedang tidak tersedia_ (agar flow tidak putus saat
development).

### GET /api/tickets?status=OPEN

Daftar ringkasan tiket untuk sidebar dashboard agent (filter `status` opsional).

```bash
curl "http://localhost:5000/api/tickets?status=OPEN"
```

## WebSocket Agent (Fase 5)

Agen dashboard terhubung sebagai admin tanpa token tiket:

```
ws://localhost:5000/?role=agent
```

**Client â†’ Server:**

| Type                  | Payload                              |
| --------------------- | ------------------------------------ |
| `agent:join`          | `{ ticketId }` (subscribe + history) |
| `agent:leave`         | `{ ticketId }`                       |
| `agent:takeOver`      | `{ ticketId }` (nonaktifkan Gemini)  |
| `chat`                | `{ ticketId, content }` (sender AGENT) |

**Server â†’ Client (tambahan):**

| Type             | Payload                                        |
| ---------------- | ---------------------------------------------- |
| `connected`      | `{ role: "agent" }`                            |
| `joined`         | `{ ticketId, status, takenOver }`              |
| `ticket:new`     | `{ ticket }` (broadcast ke semua agent)        |
| `agent:takenOver`| `{ ticketId }`                                 |

Setelah **Ambil Alih Chat** (`agent:takeOver`), pesan user di tiket itu TIDAK
lagi diteruskan ke Gemini â€” pesan agen (`chat` dari socket agent) disimpan
dengan sender `AGENT` dan di-broadcast langsung ke user.

## Next Steps (Fase 3+)

1. Autentikasi JWT + magic link / OTP passwordless (Nodemailer).
2. Gate keamanan koneksi agent (token khusus, bukan `?role=agent`).
3. Penutupan tiket (status `CLOSED`) dan manajemen tiket.

