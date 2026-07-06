'use strict';
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const crypto  = require('crypto');
const fs      = require('fs');
const logger  = require('../../../../utils/logger');
const { normalizeEmail, isValidEmail } = require('../../../../utils/email');
const {
  analyzeFaceBuffer,
  analyzePreprocessedFaceBuffer,
  preprocessBuffer,
} = require('../../../../utils/faceRecognition');
const { FACE_QUALITY_MSG } = require('../utils/face.utils');

const JWT_SECRET = process.env.JWT_SECRET;
const TOKEN_TTL_DAYS = 7;

// ── In-process rate limiting state ────────────────────────────────────────────
const loginAttempts      = new Map();
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCK_MS      = 15 * 60 * 1000;

const forgotPasswordAttempts = new Map();
const FORGOT_PW_MAX_ATTEMPTS = 5;
const FORGOT_PW_LOCK_MS      = 15 * 60 * 1000;

function _normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '').replace(/^84/, '0');
}

module.exports = function createAuthService({ getPool, sql }) {
  function checkLoginAllowed(ip) {
    const entry = loginAttempts.get(ip);
    if (entry?.lockUntil && Date.now() < entry.lockUntil) {
      const mins = Math.ceil((entry.lockUntil - Date.now()) / 60000);
      return { locked: true, mins };
    }
    return { locked: false };
  }

  function _recordLoginFailure(ip) {
    const entry = loginAttempts.get(ip) || { count: 0, lockUntil: 0 };
    entry.count += 1;
    if (entry.count >= LOGIN_MAX_ATTEMPTS) { entry.lockUntil = Date.now() + LOGIN_LOCK_MS; entry.count = 0; }
    loginAttempts.set(ip, entry);
  }

  function _clearLoginAttempts(ip) { loginAttempts.delete(ip); }

  function checkForgotPasswordAllowed(phone) {
    const key   = _normalizePhone(phone);
    const entry = forgotPasswordAttempts.get(key);
    if (entry?.lockUntil && Date.now() < entry.lockUntil) {
      const mins = Math.ceil((entry.lockUntil - Date.now()) / 60000);
      return { locked: true, mins };
    }
    return { locked: false };
  }

  function _recordForgotPasswordFailure(phone) {
    const key   = _normalizePhone(phone);
    const entry = forgotPasswordAttempts.get(key) || { count: 0, lockUntil: 0 };
    entry.count += 1;
    if (entry.count >= FORGOT_PW_MAX_ATTEMPTS) { entry.lockUntil = Date.now() + FORGOT_PW_LOCK_MS; entry.count = 0; }
    forgotPasswordAttempts.set(key, entry);
  }

  function _clearForgotPasswordAttempts(phone) { forgotPasswordAttempts.delete(_normalizePhone(phone)); }

  // SEC-03: mint a JWT carrying tokenVersion (tv) + a unique jti, and record the session.
  // Session insert is best-effort — a bookkeeping failure must not break login (tv still protects).
  async function _issueSession(pool, { userId, role, phone, tokenVersion }, { ip, device } = {}) {
    const jti = crypto.randomUUID();
    const token = jwt.sign(
      { id: userId, role, phone, tv: tokenVersion ?? 0, jti },
      JWT_SECRET,
      { algorithm: 'HS256', expiresIn: `${TOKEN_TTL_DAYS}d` }
    );
    try {
      await pool.request()
        .input('userId', sql.Int,          userId)
        .input('jti',    sql.NVarChar(64), jti)
        .input('tv',     sql.Int,          tokenVersion ?? 0)
        .input('device', sql.NVarChar(200), device || null)
        .input('ip',     sql.NVarChar(60), ip || null)
        .input('exp',    sql.DateTime2,    new Date(Date.now() + TOKEN_TTL_DAYS * 86400 * 1000))
        .query(`INSERT INTO UserSessions (userId, jti, tokenVersion, device, ip, expiresAt)
                VALUES (@userId, @jti, @tv, @device, @ip, @exp)`);
    } catch (e) {
      logger.warn({ tag: '[SESSION]', msg: 'session insert failed', userId, err: e });
    }
    return token;
  }

  async function login(phone, password, ip, device) {
    const check = checkLoginAllowed(ip);
    if (check.locked) return { rateLimited: true, mins: check.mins };

    const pool   = await getPool();
    const result = await pool.request().input('phone', sql.NVarChar, phone)
      .query(`
        SELECT u.*, d.name AS departmentName, d.code AS departmentCode
        FROM Users u
        LEFT JOIN Departments d ON u.departmentId = d.id
        WHERE u.phone = @phone AND u.isActive = 1 AND u.isDeleted = 0
      `);
    const user = result.recordset[0];
    if (!user) { _recordLoginFailure(ip); return { notFound: true }; }
    if (user.status !== 'approved') { _recordLoginFailure(ip); return { notApproved: true }; }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid)  { _recordLoginFailure(ip); return { badPassword: true }; }

    _clearLoginAttempts(ip);
    const token = await _issueSession(pool, { userId: user.id, role: user.role, phone: user.phone, tokenVersion: user.tokenVersion }, { ip, device });
    return {
      ok: true, token,
      user: {
        id: user.id,
        userCode: user.userCode,
        name: user.fullName,
        phone: user.phone,
        email: user.email || null,
        idCard: user.idCard,
        role: user.role,
        title: user.title,
        departmentId: user.departmentId,
        departmentName: user.departmentName || null,
        departmentCode: user.departmentCode || null,
        joinDate: user.joinDate,
        avatar: user.avatar,
      },
    };
  }

  async function register({ fullName, phone, password, idCard }) {
    const pool = await getPool();
    const [dupPhone, dupIdCard] = await Promise.all([
      pool.request().input('phone', sql.NVarChar, phone)
        .query(`SELECT id FROM Users WHERE phone=@phone AND isDeleted=0 UNION SELECT id FROM PendingRegistrations WHERE phone=@phone AND status='pending'`),
      pool.request().input('idCard', sql.NVarChar, idCard)
        .query(`SELECT id FROM Users WHERE idCard=@idCard AND isDeleted=0 UNION SELECT id FROM PendingRegistrations WHERE idCard=@idCard AND status='pending'`),
    ]);
    if (dupPhone.recordset.length)  return { dupPhone: true };
    if (dupIdCard.recordset.length) return { dupIdCard: true };
    const hash = await bcrypt.hash(password, 10);
    await pool.request()
      .input('fullName',     sql.NVarChar, fullName)
      .input('phone',        sql.NVarChar, phone)
      .input('passwordHash', sql.NVarChar, hash)
      .input('idCard',       sql.NVarChar, idCard)
      .query(`INSERT INTO PendingRegistrations (fullName, phone, idCard, passwordHash, status, createdAt)
              VALUES (@fullName, @phone, @idCard, @passwordHash, 'pending', SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'))`);
    let notif = null;
    try {
      const notifRes = await pool.request()
        .input('title', sql.NVarChar, 'Đăng ký tài khoản mới')
        .input('msg',   sql.NVarChar, `Yêu cầu đăng ký từ ${fullName} (${phone}) đang chờ duyệt`)
        .query(`INSERT INTO Notifications (userId, title, message, type, isRead, createdAt) OUTPUT INSERTED.* VALUES (NULL, @title, @msg, 'registration', 0, SYSDATETIME())`);
      notif = notifRes.recordset[0];
    } catch (ne) { logger.warn({ tag: '[REGISTER]', msg: 'admin notification failed', err: ne }); }
    return { ok: true, notif };
  }

  async function registerWithImages({ fullName, phone, email, password, idCard }, files) {
    const emailNorm = email?.trim() ? normalizeEmail(email) : null;
    if (emailNorm && !isValidEmail(emailNorm)) return { invalidEmail: true };

    const front     = files['idCardFront']  ? `/uploads/${files['idCardFront'][0].filename}`  : null;
    const back      = files['idCardBack']   ? `/uploads/${files['idCardBack'][0].filename}`   : null;
    if (!front || !back) return { missingIdCardPhoto: true };
    const avatarFile = files['facePhoto']?.[0];
    if (!avatarFile) return { missingFacePhoto: true };
    const frontFile = files['photo_front']?.[0];
    const leftFile  = files['photo_left']?.[0];
    const rightFile = files['photo_right']?.[0];
    if (!frontFile || !leftFile || !rightFile) return { missingAnglePhotos: true };

    const pool = await getPool();
    const [dupPhone, dupEmailResult, dupIdUser, dupIdPending, hash, processedFront, processedLeft, processedRight] = await Promise.all([
      pool.request().input('phone', sql.NVarChar, phone.trim()).query(`SELECT id FROM Users WHERE phone = @phone AND isDeleted = 0 UNION SELECT id FROM PendingRegistrations WHERE phone = @phone AND status = 'pending'`),
      emailNorm
        ? pool.request().input('email', sql.NVarChar, emailNorm).query(`SELECT id FROM Users WHERE LOWER(email) = @email AND isDeleted = 0 UNION SELECT id FROM PendingRegistrations WHERE LOWER(email) = @email AND status = 'pending'`)
        : Promise.resolve({ recordset: [] }),
      pool.request().input('idCard', sql.NVarChar, idCard.trim()).query('SELECT id FROM Users WHERE idCard = @idCard AND isDeleted = 0'),
      pool.request().input('idCard', sql.NVarChar, idCard.trim()).query("SELECT id FROM PendingRegistrations WHERE idCard = @idCard AND status = 'pending'"),
      bcrypt.hash(password, 10),
      preprocessBuffer(fs.readFileSync(frontFile.path)),
      preprocessBuffer(fs.readFileSync(leftFile.path)),
      preprocessBuffer(fs.readFileSync(rightFile.path)),
    ]);

    if (dupPhone.recordset.length)            return { dupPhone: true };
    if (emailNorm && dupEmailResult.recordset.length) return { dupEmail: true };
    if (dupIdUser.recordset.length)           return { dupIdCard: true };
    if (dupIdPending.recordset.length)        return { dupIdPending: true };

    // TF inference is CPU-bound — must run sequentially
    const angleChecks = [
      { buf: processedFront, angle: 'front', label: 'nhìn thẳng', allowTurnedFace: false },
      { buf: processedLeft,  angle: 'left',  label: 'quay trái',  allowTurnedFace: true  },
      { buf: processedRight, angle: 'right', label: 'quay phải',  allowTurnedFace: true  },
    ];
    for (const { buf, angle, label, allowTurnedFace } of angleChecks) {
      const analysis = await analyzePreprocessedFaceBuffer(buf, { allowTurnedFace });
      if (!analysis?.ok) {
        return {
          faceQualityFailed: true, angle, label,
          reason:    analysis?.reason,
          errorMsg:  `Ảnh ${label}: ${FACE_QUALITY_MSG[analysis?.reason] || 'không đạt chất lượng. Vui lòng chụp lại.'}`,
          faceConfidence: analysis?.faceConfidence,
        };
      }
      logger.info({ tag: '[REG_FACE_QUALITY]', msg: 'OK', angle, faceConfidence: analysis.faceConfidence });
    }

    const facePhotoPath  = `/uploads/${avatarFile.filename}`;
    const facePhotoFront = frontFile ? `/uploads/${frontFile.filename}` : null;
    const facePhotoLeft  = leftFile  ? `/uploads/${leftFile.filename}`  : null;
    const facePhotoRight = rightFile ? `/uploads/${rightFile.filename}` : null;

    await pool.request()
      .input('fullName',       sql.NVarChar(200), fullName.trim())
      .input('phone',          sql.NVarChar(20),  phone.trim())
      .input('email',          sql.NVarChar(200), emailNorm)
      .input('passwordHash',   sql.NVarChar(500), hash)
      .input('idCard',         sql.NVarChar(20),  idCard.trim())
      .input('front',          sql.NVarChar(500), front)
      .input('back',           sql.NVarChar(500), back)
      .input('facePhoto',      sql.NVarChar(500), facePhotoPath)
      .input('facePhotoFront', sql.NVarChar(500), facePhotoFront)
      .input('facePhotoLeft',  sql.NVarChar(500), facePhotoLeft)
      .input('facePhotoRight', sql.NVarChar(500), facePhotoRight)
      .query(`INSERT INTO PendingRegistrations (fullName, phone, email, idCard, passwordHash, idCardFrontImage, idCardBackImage, facePhoto, facePhotoFront, facePhotoLeft, facePhotoRight, status, createdAt)
              VALUES (@fullName, @phone, @email, @idCard, @passwordHash, @front, @back, @facePhoto, @facePhotoFront, @facePhotoLeft, @facePhotoRight, 'pending', SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'))`);

    logger.info({ tag: '[REGISTER]', msg: 'new pending', fullName, phone });
    let notif = null;
    try {
      const notifRes = await pool.request()
        .input('title', sql.NVarChar, 'Đăng ký tài khoản mới')
        .input('msg',   sql.NVarChar, `Yêu cầu đăng ký từ ${fullName.trim()} (${phone.trim()}) đang chờ duyệt`)
        .query(`INSERT INTO Notifications (userId, title, message, type, isRead, createdAt) OUTPUT INSERTED.* VALUES (NULL, @title, @msg, 'registration', 0, SYSDATETIME())`);
      notif = notifRes.recordset[0];
    } catch (ne) { logger.warn({ tag: '[REGISTER]', msg: 'admin notification failed', err: ne }); }

    return { ok: true, notif };
  }

  async function validateFaceQuality(buffer, angle) {
    const allowTurnedFace = angle === 'left' || angle === 'right';
    const analysis        = await analyzeFaceBuffer(buffer, { allowTurnedFace });
    if (!analysis?.ok) {
      return { ok: false, reason: analysis?.reason, errorMsg: FACE_QUALITY_MSG[analysis?.reason] || 'Ảnh chưa đạt yêu cầu. Vui lòng chụp lại.' };
    }
    return { ok: true, faceConfidence: analysis.faceConfidence };
  }

  async function forgotPassword(phone, idCard, newPassword) {
    const check = checkForgotPasswordAllowed(phone);
    if (check.locked) return { rateLimited: true, mins: check.mins };

    const pool   = await getPool();
    const result = await pool.request().input('phone', sql.NVarChar, phone).input('idCard', sql.NVarChar, idCard)
      .query(`SELECT id, status FROM Users WHERE phone = @phone AND idCard = @idCard AND isActive = 1 AND isDeleted = 0`);
    const user = result.recordset[0];
    if (!user) { _recordForgotPasswordFailure(phone); return { notFound: true }; }
    if (user.status !== 'approved') return { notApproved: true };

    const hash = await bcrypt.hash(newPassword, 10);
    // SEC-03: bump tokenVersion (kill all old JWTs) + revoke session rows for accurate admin view.
    await pool.request().input('id', sql.Int, user.id).input('hash', sql.NVarChar, hash)
      .query('UPDATE Users SET passwordHash = @hash, tokenVersion = ISNULL(tokenVersion, 0) + 1 WHERE id = @id');
    await pool.request().input('id', sql.Int, user.id)
      .query('UPDATE UserSessions SET revokedAt = SYSDATETIME() WHERE userId = @id AND revokedAt IS NULL');
    _clearForgotPasswordAttempts(phone);
    return { ok: true };
  }

  async function changePassword(userId, oldPassword, newPassword, { ip, device } = {}) {
    const pool   = await getPool();
    const result = await pool.request().input('id', sql.Int, userId).query('SELECT * FROM Users WHERE id = @id');
    const user   = result.recordset[0];
    if (!user) return { notFound: true };
    const valid  = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!valid) return { badOldPassword: true };
    const hash = await bcrypt.hash(newPassword, 10);
    // SEC-03: bump tokenVersion → mọi token cũ (kể cả các thiết bị khác) chết ngay.
    const upd = await pool.request().input('id', sql.Int, userId).input('hash', sql.NVarChar, hash)
      .query(`UPDATE Users SET passwordHash = @hash, tokenVersion = ISNULL(tokenVersion, 0) + 1
              OUTPUT INSERTED.tokenVersion, INSERTED.role, INSERTED.phone
              WHERE id = @id`);
    const row = upd.recordset[0];
    // Revoke tất cả session cũ, rồi cấp session/token mới cho CHÍNH thiết bị đang đổi mật khẩu
    // để phiên hiện tại không bị đăng xuất (chỉ các thiết bị khác bị thu hồi).
    await pool.request().input('id', sql.Int, userId)
      .query('UPDATE UserSessions SET revokedAt = SYSDATETIME() WHERE userId = @id AND revokedAt IS NULL');
    const token = await _issueSession(pool, { userId, role: row.role, phone: row.phone, tokenVersion: row.tokenVersion }, { ip, device });
    return { ok: true, token };
  }

  async function getProfile(userId) {
    const pool   = await getPool();
    const result = await pool.request().input('id', sql.Int, userId)
      .query(`
        SELECT u.id, u.userCode, u.fullName, u.phone, u.email, u.idCard, u.role, u.title,
          u.departmentId, d.name AS departmentName, d.code AS departmentCode,
          u.joinDate, u.avatar
        FROM Users u
        LEFT JOIN Departments d ON u.departmentId = d.id
        WHERE u.id = @id
      `);
    return result.recordset[0] || null;
  }

  return { checkLoginAllowed, checkForgotPasswordAllowed, login, register, registerWithImages, validateFaceQuality, forgotPassword, changePassword, getProfile };
};
