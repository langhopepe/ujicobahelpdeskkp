/**
 * Email service (Brevo HTTP API primary, Nodemailer SMTP fallback).
 *
 * Sends the "ticket created" email containing the tracking/chat link.
 *
 * Delivery modes (priority order):
 *   1. BREVO_API_KEY set -> uses Brevo HTTP API over HTTPS
 *      (works even when the host blocks outbound SMTP ports, e.g. Railway).
 *   2. SMTP_USER & SMTP_PASS set -> uses Nodemailer with the configured SMTP relay.
 *
 * If nothing is configured, the email is reported as `sent: false` and the
 * ticket creation still succeeds (email delivery is non-fatal).
 */

require("dotenv").config();

const nodemailer = require("nodemailer");

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

const useBrevo = Boolean(process.env.BREVO_API_KEY);

let transporter = null;

if (useBrevo) {
  console.log("[email] Mode: Brevo HTTP API");
} else if (process.env.SMTP_USER && process.env.SMTP_PASS) {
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
  console.warn(
    "[email] Email tidak dikonfigurasi (set BREVO_API_KEY atau SMTP_USER & SMTP_PASS di .env). Email tidak akan dikirim.",
  );
}

/**
 * Parse "Name <email>" (SMTP_FROM) into separate name/email parts.
 * Tolerates surrounding quotes and extra whitespace.
 */
function parseFrom(value) {
  const v = (value || "").trim().replace(/^"+|"+$/g, "").trim();
  const m = /^\s*(.*?)\s*<([^<>]+)>\s*$/.exec(v);
  if (m) return { name: (m[1] || "Helpdesk").trim(), email: m[2].trim() };
  return { name: "Helpdesk", email: v };
}

function isConfigured() {
  return Boolean(
    process.env.BREVO_API_KEY ||
      (process.env.SMTP_USER && process.env.SMTP_PASS),
  );
}

/**
 * Send via Brevo HTTP API (HTTPS).
 */
async function sendBrevo({ fromName, fromEmail, to, subject, text, html }) {
  if (!fromEmail) {
    return { sent: false, reason: "SMTP_FROM / SMTP_USER belum diisi" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(BREVO_API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "api-key": process.env.BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: { email: fromEmail, name: fromName },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      const body = await res.text();
      return {
        sent: false,
        reason: `Brevo API ${res.status}: ${body.slice(0, 300)}`,
      };
    }
    console.log("[email] Email terkirim ke %s (Brevo)", to);
    return { sent: true };
  } catch (err) {
    console.error("[email] Gagal mengirim email ke %s: %s", to, err.message);
    return { sent: false, reason: err.message };
  }
}

/**
 * Send the "ticket created" email.
 * @param {{to: string, name: string, token: string}} params
 * @returns {Promise<{sent: boolean, reason?: string}>}
 */
async function sendTicketCreatedEmail({ to, name, token }) {
  if (!useBrevo && !transporter) {
    return { sent: false, reason: "Email tidak dikonfigurasi" };
  }

  const baseUrl = (process.env.TICKET_BASE_URL || "http://localhost:5173/ticket").replace(/\/+$/, "");
  const link = `${baseUrl}/${token}`;

  const subject = "Pengaduan Anda Terdaftar - Klik untuk Memantau Tiket";
  const text = `Halo ${name},

Pengaduan Anda telah kami terima dan sedang diproses.

Untuk melihat status pengaduan dan berkomunikasi dengan chatbot maupun admin kami, buka link berikut:

${link}

Terima kasih sudah menghubungi Helpdesk.

— Tim Helpdesk`;

  const html = `
  <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #eee; border-radius: 8px;">
    <h2 style="color: #1a73e8; margin-top: 0;">Pengaduan Anda Terdaftar</h2>
    <p>Halo <strong>${name}</strong>,</p>
    <p>Pengaduan Anda telah kami terima dan sedang diproses. Untuk melihat status pengaduan serta berkomunikasi dengan chatbot dan admin kami, buka link berikut:</p>
    <p style="text-align: center; margin: 28px 0;">
      <a href="${link}" style="background: #1a73e8; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">Buka Tiket Saya</a>
    </p>
    <p style="color: #666; font-size: 13px;">Jika tombol tidak berfungsi, salin link berikut ke browser: <br/><a href="${link}" style="color: #1a73e8;">${link}</a></p>
    <p style="color: #666; font-size: 13px; margin-bottom: 0;">— Tim Helpdesk</p>
  </div>`;

  if (useBrevo) {
    const { name: fromName, email: fromEmail } = parseFrom(
      process.env.SMTP_FROM || process.env.SMTP_USER,
    );
    return sendBrevo({ fromName, fromEmail, to, subject, text, html });
  }

  try {
    await transporter.sendMail({
      from:
        process.env.SMTP_FROM ||
        (process.env.SMTP_USER
          ? `Helpdesk <${process.env.SMTP_USER}>`
          : "Helpdesk <no-reply@helpdesk.local>"),
      to,
      subject,
      text,
      html,
    });
    console.log("[email] Email terkirim ke %s", to);
    return { sent: true };
  } catch (err) {
    console.error("[email] Gagal mengirim email ke %s: %s", to, err.message);
    return { sent: false, reason: err.message };
  }
}

/**
 * Send the "ticket assigned to agent" email.
 * @param {{to: string, name: string, ticketId: string, ticketShort: string, issueDescription: string}} params
 * @returns {Promise<{sent: boolean, reason?: string}>}
 */
async function sendTicketAssignedEmail({
  to,
  name,
  ticketId,
  ticketShort,
  issueDescription,
}) {
  if (!useBrevo && !transporter) {
    return { sent: false, reason: "Email tidak dikonfigurasi" };
  }

  const baseUrl = (process.env.AGENT_DASHBOARD_URL || "http://localhost:5173/dashboard").replace(/\/+$/, "");
  const link = `${baseUrl}?ticket=${ticketId}`;

  const subject = `Tiket Baru Ditugaskan - #${ticketShort}`;
  const text = `Halo ${name},

Sebuah tiket baru telah ditugaskan kepada Anda.

Tiket #${ticketShort}
Keluhan: ${issueDescription}

Buka dashboard untuk menindaklanjuti:
${link}

— Tim Helpdesk`;

  const html = `
  <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #eee; border-radius: 8px;">
    <h2 style="color: #1a73e8; margin-top: 0;">Tiket Baru Ditugaskan</h2>
    <p>Halo <strong>${name}</strong>,</p>
    <p>Sebuah tiket baru telah ditugaskan kepada Anda:</p>
    <p style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px;">
      <strong>Tiket #${ticketShort}</strong><br/>
      <span style="color: #475569;">${issueDescription}</span>
    </p>
    <p style="text-align: center; margin: 28px 0;">
      <a href="${link}" style="background: #1a73e8; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">Buka Dashboard</a>
    </p>
    <p style="color: #666; font-size: 13px;">Jika tombol tidak berfungsi, salin link berikut ke browser: <br/><a href="${link}" style="color: #1a73e8;">${link}</a></p>
    <p style="color: #666; font-size: 13px; margin-bottom: 0;">— Tim Helpdesk</p>
  </div>`;

  if (useBrevo) {
    const { name: fromName, email: fromEmail } = parseFrom(
      process.env.SMTP_FROM || process.env.SMTP_USER,
    );
    return sendBrevo({ fromName, fromEmail, to, subject, text, html });
  }

  try {
    await transporter.sendMail({
      from:
        process.env.SMTP_FROM ||
        (process.env.SMTP_USER
          ? `Helpdesk <${process.env.SMTP_USER}>`
          : "Helpdesk <no-reply@helpdesk.local>"),
      to,
      subject,
      text,
      html,
    });
    console.log("[email] Email tugasan terkirim ke %s", to);
    return { sent: true };
  } catch (err) {
    console.error("[email] Gagal mengirim email tugasan ke %s: %s", to, err.message);
    return { sent: false, reason: err.message };
  }
}

module.exports = { sendTicketCreatedEmail, sendTicketAssignedEmail, isConfigured };