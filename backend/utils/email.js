/**
 * Gửi OTP qua email — cấu hình MỘT LẦN trên server (không đổi theo từng user).
 *
 * Cách 1 (khuyên dùng): RESEND_API_KEY từ https://resend.com
 * Cách 2: SMTP Gmail (SMTP_HOST, SMTP_USER, SMTP_PASS, ...)
 */

const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;

  if (!transporter) {
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const secure = process.env.SMTP_SECURE === '1' || port === 465;
    transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });
  }
  return transporter;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

function maskEmail(email) {
  const e = normalizeEmail(email);
  const at = e.indexOf('@');
  if (at < 1) return '***';
  const local = e.slice(0, at);
  const domain = e.slice(at + 1);
  const maskedLocal =
    local.length <= 2 ? `${local[0]}***` : `${local.slice(0, 2)}***${local.slice(-1)}`;
  return `${maskedLocal}@${domain}`;
}

function buildOtpContent(code) {
  const subject = 'Mã OTP Bảo Vệ 360';
  const text = `Mã OTP Bảo Vệ 360: ${code}. Hiệu lực 5 phút. Không chia sẻ với ai.`;
  const html = `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2 style="color:#0d9488">Bảo Vệ 360</h2>
      <p>Mã xác minh của bạn:</p>
      <p style="font-size:28px;font-weight:bold;letter-spacing:4px;color:#111">${code}</p>
      <p style="color:#666;font-size:14px">Mã có hiệu lực <strong>5 phút</strong>. Không chia sẻ với bất kỳ ai.</p>
    </div>
  `;
  return { subject, text, html };
}

async function sendViaResend(to, code) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;

  // Giống mẫu Resend: onboarding@resend.dev (gói miễn phí chỉ gửi được tới email đăng ký Resend)
  const from = process.env.RESEND_FROM || 'onboarding@resend.dev';
  const { subject, text, html } = buildOtpContent(code);

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [normalizeEmail(to)],
      subject,
      text,
      html,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      data.message ||
      (Array.isArray(data.errors) ? data.errors.map((e) => e.message).join('; ') : null) ||
      data.error ||
      `Resend lỗi ${res.status}`;
    throw new Error(msg);
  }
  return { provider: 'resend', id: data.id };
}

async function sendViaSmtp(to, code) {
  const transport = getTransporter();
  if (!transport) return null;

  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  const { subject, text, html } = buildOtpContent(code);
  await transport.sendMail({ from, to: normalizeEmail(to), subject, text, html });
  return { provider: 'smtp' };
}

function isEmailConfigured() {
  return !!(
    process.env.RESEND_API_KEY ||
    (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
  );
}

/**
 * Gửi OTP tới đúng địa chỉ email người dùng nhập (mọi email hợp lệ).
 * @returns {Promise<{ provider: string, delivered: boolean }>}
 */
async function sendOtpEmail(to, code) {
  const email = normalizeEmail(to);
  if (!isValidEmail(email)) {
    throw new Error('Email không hợp lệ');
  }

  if (process.env.RESEND_API_KEY) {
    try {
      const result = await sendViaResend(email, code);
      console.log(`[Email] Resend → ${email}`);
      return { ...result, delivered: true };
    } catch (e) {
      console.error('[Email Resend]', e.message);
      throw e;
    }
  }

  let result = await sendViaSmtp(email, code).catch((e) => {
    console.error('[Email SMTP]', e.message);
    return null;
  });
  if (result) {
    console.log(`[Email] SMTP → ${email}`);
    return { ...result, delivered: true };
  }

  if (process.env.OTP_ALLOW_CONSOLE === '1') {
    console.log(`[Email DEV] OTP gửi tới ${email}: ${code}`);
    return { provider: 'console', delivered: false };
  }

  throw new Error(
    'Chưa bật gửi email thật. Admin thêm RESEND_API_KEY vào backend/.env (một lần, xem .env.example). ' +
      'Sau đó mọi email người dùng nhập sẽ nhận OTP tự động — không cần cấu hình lại từng lần.'
  );
}

module.exports = {
  sendOtpEmail,
  isEmailConfigured,
  normalizeEmail,
  isValidEmail,
  maskEmail,
};
