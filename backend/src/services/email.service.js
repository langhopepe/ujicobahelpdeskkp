/**
 * Email service (Nodemailer).
 *
 * Sends the "ticket created" email containing the tracking/chat link:
 *   http://localhost:5173/ticket/<TOKEN>
 *
 * SMTP is only active when SMTP_USER and SMTP_PASS are set in .env.
 * If not configured (or sending fails) the email is reported as `sent: false`
 * so the API can still return a successful ticket creation.
 */

require("dotenv").config();

const nodemailer = require("nodemailer");

function isConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

let transporter = null;

if (isConfigured()) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 60_000,
  });
  console.log(
    "[email] Nodemailer transporter siap (SMTP: %s:%s)",
    process.env.SMTP_HOST || "smtp.gmail.com",
    process.env.SMTP_PORT || 587,
  );
} else {
  console.warn("[email] SMTP tidak dikonfigurasi (set SMTP_USER & SMTP_PASS di .env). Email tidak akan dikirim.");
}

/**
 * Send the "ticket created" email.
 * @param {{to: string, name: string, token: string}} params
 * @returns {Promise<{sent: boolean, reason?: string}>}
 */
async function sendTicketCreatedEmail({ to, name, token }) {
  if (!transporter) {
    return { sent: false, reason: "SMTP tidak dikonfigurasi" };
  }

  const baseUrl = (process.env.TICKET_BASE_URL || "http://localhost:5173/ticket").replace(/\/+$/, "");
  const link = `${baseUrl}/${token}`;
  const from =
    process.env.SMTP_FROM ||
    (process.env.SMTP_USER
      ? `Helpdesk <${process.env.SMTP_USER}>`
      : "Helpdesk <no-reply@helpdesk.local>");

  try {
    await transporter.sendMail({
      from,
      to,
      subject: "Pengaduan Anda Terdaftar - Klik untuk Memantau Tiket",
      text: `Halo ${name},

Pengaduan Anda telah kami terima dan sedang diproses.

Untuk melihat status pengaduan dan berkomunikasi dengan chatbot maupun admin kami, buka link berikut:

${link}

Terima kasih sudah menghubungi Helpdesk.

— Tim Helpdesk`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #eee; border-radius: 8px;">
          <h2 style="color: #1a73e8; margin-top: 0;">Pengaduan Anda Terdaftar</h2>
          <p>Halo <strong>${name}</strong>,</p>
          <p>Pengaduan Anda telah kami terima dan sedang diproses. Untuk melihat status pengaduan serta berkomunikasi dengan chatbot dan admin kami, buka link berikut:</p>
          <p style="text-align: center; margin: 28px 0;">
            <a href="${link}" style="background: #1a73e8; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">Buka Tiket Saya</a>
          </p>
          <p style="color: #666; font-size: 13px;">Jika tombol tidak berfungsi, salin link berikut ke browser: <br/><a href="${link}" style="color: #1a73e8;">${link}</a></p>
          <p style="color: #666; font-size: 13px; margin-bottom: 0;">— Tim Helpdesk</p>
        </div>`,
    });
    console.log("[email] Email terkirim ke %s", to);
    return { sent: true };
  } catch (err) {
    console.error("[email] Gagal mengirim email ke %s: %s", to, err.message);
    return { sent: false, reason: err.message };
  }
}

module.exports = { sendTicketCreatedEmail, isConfigured };