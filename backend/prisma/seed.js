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

// ---------------------------------------------------------------------------
// Sample data
// ---------------------------------------------------------------------------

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
  });

  const userCount = await prisma.registeredUser.count();
  const ticketCount = await prisma.ticket.count();
  const messageCount = await prisma.message.count();

  console.log(
    `Seed selesai: ${userCount} user, ${ticketCount} tiket, ${messageCount} pesan.`,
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
