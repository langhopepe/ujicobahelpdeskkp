/**
 * Seed script for local development.
 *
 * Inserts sample RegisteredUsers, Tickets, and Messages that illustrate real
 * user / agent / ai_chatbot interactions.
 *
 * The script is IDEMPOTENT: running it multiple times safely resets only the
 * seeded records (identified by unique email / token) and recreates them.
 *
 * Run with:
 *   npx prisma db seed
 * (after `npx prisma db push` or `npx prisma migrate dev`)
 */

const prisma = require("../src/config/database");
const { hashPassword } = require("../src/services/auth.service");

// ---------------------------------------------------------------------------
// Sample data
// ---------------------------------------------------------------------------

// Agent accounts (password: "agent123", admin: "admin123").
const AGENTS = [
  {
    email: "admin@helpdesk.example.com",
    name: "Admin Helpdesk",
    role: "ADMIN",
    password: "admin123",
  },
  {
    email: "budi.santoso@helpdesk.example.com",
    name: "Budi Santoso",
    role: "AGENT",
    password: "agent123",
  },
  {
    email: "citra.dewi@helpdesk.example.com",
    name: "Citra Dewi",
    role: "AGENT",
    password: "agent123",
  },
];

// Knowledge base: grounding source for the AI chatbot.
const KB_ENTRIES = [
  {
    category: "Akun & Login",
    question: "Cara reset password Sistem Akademik",
    keywords: "login, sistem akademik, password, akun, invalid credentials, lupa, reset, siakad",
    answer:
      "Untuk mereset password Sistem Akademik: 1) buka portal Sistem Akademik lalu klik 'Lupa Password', 2) masukkan NIM dan email kampus terdaftar, 3) ikuti link verifikasi yang dikirim ke email. Jika email verifikasi tidak masuk, periksa folder spam. Bila tetap gagal, hubungi helpdesk untuk reset manual.",
  },
  {
    category: "Akun & Login",
    question: "Muncul 'Invalid credentials' saat login",
    keywords: "invalid credentials, login gagal, tidak bisa login, salah password, akun terkunci",
    answer:
      "Pastikan Caps Lock mati, gunakan NIM tanpa spasi, dan periksa tanggal/waktu perangkat Anda. Jika sudah benar namun tetap gagal, kemungkinan akun terkunci karena percobaan login berulang. Hubungi helpdesk untuk membuka kunci akun.",
  },
  {
    category: "Email Kampus",
    question: "Lupa password email kampus",
    keywords: "email kampus, lupa password email, reset email, mail, outlook, google workspace",
    answer:
      "Untuk reset password email kampus, gunakan menu 'Lupa Password' pada portal email. Jika pertanyaan keamanan tidak diingat atau verifikasi tidak masuk, bawa dokumen identitas (KTM/NIM) ke helpdesk untuk reset manual. Proses verifikasi biasanya 1x24 jam kerja.",
  },
  {
    category: "Jaringan & WiFi",
    question: "WiFi kampus tidak bisa terhubung",
    keywords: "wifi, internet, jaringan, tidak bisa konek, hotspot, eduroam, login wifi, lemot",
    answer:
      "Langkah yang bisa dicoba: 1) pastikan SSID dan password benar, 2) lupakan jaringan lalu hubungkan ulang, 3) gunakan mode 'forget' dan pilih login portal (captive portal), 4) restart perangkat. Jika masih gagal, beri tahu nama gedung/lantai dan perangkat Anda agar dapat dicek ke jaringan.",
  },
  {
    category: "Fasilitas & Printer",
    question: "Printer tidak terdeteksi / rusak",
    keywords: "printer, print, lab, tidak terdeteksi, mati total, paper jam, tinta",
    answer:
      "Cek: 1) pastikan printer menyala dan indikator tidak merah, 2) cek kabel USB atau koneksi WiFi printer, 3) buka Devices and Printers lalu 'Add a printer'. Jika printer mati total, laporkan lokasi printer dan tim teknis akan melakukan pengecekan fisik.",
  },
  {
    category: "Identitas & KTM",
    question: "Cara membuat KTM atau mengganti NIM",
    keywords: "ktm, kartu mahasiswa, nim, identitas, ganti nim, kartu baru, hilang ktm",
    answer:
      "Pembuatan KTM baru atau penggantian dilakukan melalui helpdesk. Siapkan pas foto, bukti pembayaran, dan surat keterangan (untuk penggantian karena hilang/rusak). Waktu proses sekitar 3-5 hari kerja. Anda akan dihubungi saat kartu siap diambil.",
  },
  {
    category: "Prosedur Helpdesk",
    question: "Berapa lama tiket diproses?",
    keywords: "lama, proses, berapa lama, respon, timeline, selesai, waktu",
    answer:
      "Balasan awal dari chatbot bersifat langsung. Jika dialihkan ke agen, target respons pertama dalam 1x24 jam kerja, dan penyelesaian menyesuaikan kompleksitas masalah. Anda dapat memantau status tiket melalui link di email.",
  },
  {
    category: "Prosedur Helpdesk",
    question: "Cara membuat pengaduan baru",
    keywords: "pengaduan, komplain, lapor, keluhan, cara lapor, buat tiket",
    answer:
      "Buka halaman utama Helpdesk, isi email terdaftar, NIM/ID, dan deskripsi masalah, lalu klik 'Kirim Pengaduan'. Anda akan menerima link tiket via email untuk memantau progres dan chat dengan asisten.",
  },
  {
    category: "Prosedur Helpdesk",
    question: "Jam operasional layanan helpdesk",
    keywords: "jam, operasional, buka, tutup, jadwal, lokasi helpdesk, kantor",
    answer:
      "Helpdesk buka Senin-Jumat pukul 08.00-16.00 WIB. Di luar jam kerja, pengaduan tetap bisa dibuat dan chatbot asisten tetap tersedia 24 jam. Lokasi helpdesk di Gedung Rektorat lantai 1.",
  },
  {
    category: "Akun & Login",
    question: "Akun terkunci karena salah password",
    keywords: "akun terkunci, locked, terkunci, brute force, ganti password",
    answer:
      "Akun yang terkunci karena percobaan login salah berulang akan terbuka otomatis setelah 30 menit. Jika masih terkunci, hubungi helpdesk untuk dibuka paksa.",
  },
];

const USERS = [
  {
    email: "andi.pratama@example.com",
    name: "Andi Pratama",
    identityNumber: "2023010001",
  },
  {
    email: "siti.rahayu@example.com",
    name: "Siti Rahayu",
    identityNumber: "2023010002",
  },
];

// ticket.token must be unique and stable for idempotent seeding.
const TICKETS = [
  {
    token: "ticket-andi-login-001",
    status: "OPEN",
    issueDescription:
      "Saya tidak bisa login ke Sistem Akademik. Muncul pesan 'Invalid credentials' padahal password sudah benar.",
    userEmail: "andi.pratama@example.com",
  },
  {
    token: "ticket-andi-printer-002",
    status: "CLOSED",
    issueDescription:
      "Printer di ruang lab 2 tidak terdeteksi oleh komputer saya sejak pagi.",
    userEmail: "andi.pratama@example.com",
  },
  {
    token: "ticket-siti-email-003",
    status: "OPEN",
    issueDescription:
      "Saya lupa password email kampus dan tidak bisa meresetnya sendiri karena pertanyaan keamanan tidak diingat.",
    userEmail: "siti.rahayu@example.com",
  },
];

// Messages reference tickets by token; createdAt is explicit to simulate a
// realistic conversation timeline.
const MESSAGES = [
  // ---- Ticket 1: andi login (OPEN) ----
  {
    token: "ticket-andi-login-001",
    sender: "USER",
    content:
      "Halo, saya tidak bisa login ke Sistem Akademik. Muncul pesan 'Invalid credentials' padahal password sudah benar. Mohon bantuannya.",
    createdAt: "2026-08-01T08:00:00.000Z",
  },
  {
    token: "ticket-andi-login-001",
    sender: "AI",
    content:
      "Baik, saya bantu. Beberapa hal yang bisa dicek dulu: 1) Pastikan Caps Lock mati, 2) Coba reset password melalui menu 'Lupa Password', 3) Pastikan menggunakan NIM tanpa spasi. Apakah langkah di atas sudah dicoba?",
    createdAt: "2026-08-01T08:01:00.000Z",
  },
  {
    token: "ticket-andi-login-001",
    sender: "USER",
    content:
      "Sudah saya coba reset password, tetapi email verifikasi tidak kunjung masuk ke inbox saya. Mohon diperiksa dari sisi server.",
    createdAt: "2026-08-01T08:05:00.000Z",
  },
  {
    token: "ticket-andi-login-001",
    sender: "AI",
    content:
      "Terima kasih atas informasinya. Saya akan mengarahkan tiket ini ke tim helpdesk untuk ditindaklanjuti secara manual.",
    createdAt: "2026-08-01T08:06:00.000Z",
  },
  {
    token: "ticket-andi-login-001",
    sender: "AGENT",
    content:
      "Halo Andi, kami sudah memeriksa dari sisi server dan email verifikasi berhasil dikirim ulang ke andi.pratama@example.com. Silakan cek folder spam, dan kabari kami bila sudah berhasil login.",
    createdAt: "2026-08-02T09:30:00.000Z",
  },
  {
    token: "ticket-andi-login-001",
    sender: "USER",
    content:
      "Sudah bisa login, terima kasih atas bantuannya!",
    createdAt: "2026-08-02T10:00:00.000Z",
  },

  // ---- Ticket 2: andi printer (CLOSED) ----
  {
    token: "ticket-andi-printer-002",
    sender: "USER",
    content:
      "Printer di ruang lab 2 tidak terdeteksi oleh komputer saya sejak pagi. Sudah saya restart komputer tapi tetap tidak muncul.",
    createdAt: "2026-08-03T07:15:00.000Z",
  },
  {
    token: "ticket-andi-printer-002",
    sender: "AI",
    content:
      "Saya bantu. Silakan coba: 1) Pastikan printer menyala dan indikator tidak merah, 2) Cek kabel USB / pastikan koneksi WiFi printer stabil, 3) Buka Devices and Printers lalu 'Add a printer'. Beri tahu hasilnya ya.",
    createdAt: "2026-08-03T07:16:00.000Z",
  },
  {
    token: "ticket-andi-printer-002",
    sender: "USER",
    content:
      "Printernya mati total, tidak ada indikator sama sekali meskipun sudah ditekan tombol power.",
    createdAt: "2026-08-03T07:20:00.000Z",
  },
  {
    token: "ticket-andi-printer-002",
    sender: "AI",
    content:
      "Terima kasih, kami catat printer di lab 2 dalam kondisi mati total. Tiket diteruskan ke tim teknis untuk pengecekan fisik.",
    createdAt: "2026-08-03T07:21:00.000Z",
  },
  {
    token: "ticket-andi-printer-002",
    sender: "AGENT",
    content:
      "Halo Andi, tim kami telah mengganti power supply printer lab 2 dan printer sudah berfungsi normal. Mohon dicek kembali. Terima kasih atas laporannya.",
    createdAt: "2026-08-04T11:00:00.000Z",
  },
  {
    token: "ticket-andi-printer-002",
    sender: "USER",
    content:
      "Sudah berfungsi normal, terima kasih!",
    createdAt: "2026-08-04T11:20:00.000Z",
  },
  {
    token: "ticket-andi-printer-002",
    sender: "AGENT",
    content:
      "Sama-sama, tiket kami tutup. Jangan ragu menghubungi kami lagi bila ada kendala lain.",
    createdAt: "2026-08-04T11:25:00.000Z",
  },

  // ---- Ticket 3: siti email (OPEN) ----
  {
    token: "ticket-siti-email-003",
    sender: "USER",
    content:
      "Saya lupa password email kampus dan tidak bisa meresetnya sendiri karena pertanyaan keamanan tidak diingat. Mohon bantuan untuk reset manual.",
    createdAt: "2026-08-05T13:10:00.000Z",
  },
  {
    token: "ticket-siti-email-003",
    sender: "AI",
    content:
      "Baik Siti, untuk reset manual silakan siapkan dokumen identitas (KTM). Tim helpdesk akan menghubungi Anda. Sementara itu, pastikan Anda sudah mencoba opsi reset yang tersedia di portal.",
    createdAt: "2026-08-05T13:11:00.000Z",
  },
  {
    token: "ticket-siti-email-003",
    sender: "AGENT",
    content:
      "Halo Siti, untuk proses reset manual kami memerlukan verifikasi identitas. Mohon kirimkan foto KTM Anda melalui email atau datang langsung ke helpdesk. Setelah terverifikasi, password baru akan dikirim.",
    createdAt: "2026-08-06T09:00:00.000Z",
  },
  {
    token: "ticket-siti-email-003",
    sender: "USER",
    content:
      "Baik, saya akan datang ke helpdesk besok siang. Terima kasih.",
    createdAt: "2026-08-06T09:15:00.000Z",
  },
];

// ---------------------------------------------------------------------------
// Seeding logic (idempotent)
// ---------------------------------------------------------------------------

async function main() {
  const userEmails = USERS.map((u) => u.email);
  const ticketTokens = TICKETS.map((t) => t.token);
  const agentEmails = AGENTS.map((a) => a.email);
  const kbQuestions = KB_ENTRIES.map((k) => k.question);

  await prisma.$transaction(async (tx) => {
    // 1. Remove previously seeded records (reverse dependency order).
    await tx.message.deleteMany({
      where: { ticket: { token: { in: ticketTokens } } },
    });
    await tx.ticket.deleteMany({
      where: { token: { in: ticketTokens } },
    });
    await tx.registeredUser.deleteMany({
      where: { email: { in: userEmails } },
    });
    await tx.agent.deleteMany({
      where: { email: { in: agentEmails } },
    });
    await tx.knowledgeBase.deleteMany({
      where: { question: { in: kbQuestions } },
    });

    // 2. Recreate users.
    await tx.registeredUser.createMany({ data: USERS });
    const users = await tx.registeredUser.findMany({
      where: { email: { in: userEmails } },
    });
    const userIdByEmail = new Map(
      users.map((u) => [u.email, u.id]),
    );

    // 3. Recreate tickets, mapping each to its registered user.
    await tx.ticket.createMany({
      data: TICKETS.map((t) => ({
        token: t.token,
        status: t.status,
        issueDescription: t.issueDescription,
        registeredUserId: userIdByEmail.get(t.userEmail),
      })),
    });
    const tickets = await tx.ticket.findMany({
      where: { token: { in: ticketTokens } },
    });
    const ticketIdByToken = new Map(
      tickets.map((t) => [t.token, t.id]),
    );

    // 4. Recreate messages, mapping each to its ticket.
    await tx.message.createMany({
      data: MESSAGES.map((m) => ({
        ticketId: ticketIdByToken.get(m.token),
        sender: m.sender,
        content: m.content,
        createdAt: new Date(m.createdAt),
      })),
    });

    // 5. Recreate agent accounts (dev password hashed).
    await tx.agent.createMany({
      data: await Promise.all(
        AGENTS.map(async (a) => ({
          email: a.email,
          name: a.name,
          role: a.role,
          passwordHash: await hashPassword(a.password),
        })),
      ),
    });

    // 6. Recreate KB entries.
    await tx.knowledgeBase.createMany({
      data: KB_ENTRIES.map((k) => ({
        category: k.category,
        question: k.question,
        answer: k.answer,
        keywords: k.keywords,
      })),
    });
  });

  const userCount = await prisma.registeredUser.count();
  const ticketCount = await prisma.ticket.count();
  const messageCount = await prisma.message.count();
  const agentCount = await prisma.agent.count();
  const kbCount = await prisma.knowledgeBase.count();

  console.log(
    `Seed selesai: ${userCount} user, ${ticketCount} tiket, ${messageCount} pesan, ` +
      `${agentCount} agent, ${kbCount} KB.`,
  );
}

main()
  .catch((e) => {
    console.error("Seed gagal:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
