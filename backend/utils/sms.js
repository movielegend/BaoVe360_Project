/**
 * Gửi SMS OTP — cấu hình một trong các nhà cung cấp qua .env
 *
 * Twilio: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER
 * eSMS VN: ESMS_API_KEY, ESMS_SECRET_KEY, ESMS_BRANDNAME (đăng ký tại esms.vn)
 */

function toE164(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('84')) return `+${digits}`;
  if (digits.startsWith('0')) return `+84${digits.slice(1)}`;
  return `+84${digits}`;
}

function toEsmsPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('84')) return `0${digits.slice(2)}`;
  if (digits.startsWith('0')) return digits;
  return `0${digits}`;
}

async function sendViaTwilio(phone, content) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_PHONE_NUMBER;
  if (!sid || !token || !from) return null;

  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  const body = new URLSearchParams({
    To: toE164(phone),
    From: from,
    Body: content,
  });

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Twilio lỗi ${res.status}`);
  }
  return { provider: 'twilio', sid: data.sid };
}

async function sendViaEsms(phone, content) {
  const apiKey = process.env.ESMS_API_KEY;
  const secretKey = process.env.ESMS_SECRET_KEY;
  const brandname = process.env.ESMS_BRANDNAME || 'Baove360';
  if (!apiKey || !secretKey) return null;

  const payload = {
    ApiKey: apiKey,
    SecretKey: secretKey,
    Phone: toEsmsPhone(phone),
    Content: content,
    Brandname: brandname,
    SmsType: '2',
    IsUnicode: '0',
    Sandbox: process.env.ESMS_SANDBOX === '1' ? '1' : '0',
  };

  const res = await fetch(
    'https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );

  const data = await res.json().catch(() => ({}));
  const code = String(data.CodeResult ?? data.codeResult ?? '');
  if (code !== '100') {
    throw new Error(data.ErrorMessage || data.errorMessage || `eSMS lỗi mã ${code}`);
  }
  return { provider: 'esms', smsId: data.SMSID };
}

/**
 * @returns {Promise<{ provider: string }>}
 */
async function sendOtpSms(phone, code) {
  const content = `Ma OTP Bao Ve 360: ${code}. Hieu luc 5 phut. Khong chia se voi ai.`;

  const twilio = await sendViaTwilio(phone, content).catch((e) => {
    console.error('[SMS Twilio]', e.message);
    return null;
  });
  if (twilio) {
    console.log(`[SMS] Twilio → ${phone}`);
    return twilio;
  }

  const esms = await sendViaEsms(phone, content).catch((e) => {
    console.error('[SMS eSMS]', e.message);
    return null;
  });
  if (esms) {
    console.log(`[SMS] eSMS → ${phone}`);
    return esms;
  }

  if (process.env.OTP_ALLOW_CONSOLE === '1' || process.env.NODE_ENV !== 'production') {
    console.log(`[SMS DEV] Không cấu hình Twilio/eSMS. OTP ${phone}: ${code}`);
    return { provider: 'console' };
  }

  throw new Error(
    'Chưa cấu hình gửi SMS. Thêm Twilio hoặc eSMS vào file .env (xem backend/.env.example).'
  );
}

function isSmsConfigured() {
  return !!(
    (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) ||
    (process.env.ESMS_API_KEY && process.env.ESMS_SECRET_KEY)
  );
}

module.exports = { sendOtpSms, isSmsConfigured, toE164 };
