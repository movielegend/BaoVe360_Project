const express = require('express');
const cors = require('cors');
const sql = require('mssql');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const {
  parseEmbeddingPayload,
  serializeEmbedding,
  verifyFaceEmbedding,
} = require('./utils/faceEmbedding');
const { computeEmbeddingFromPhoto } = require('./utils/faceRecognition');
const {
  sendOtpEmail,
  isEmailConfigured,
  normalizeEmail,
  isValidEmail,
  maskEmail,
} = require('./utils/email');

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'baove360-secret-key-2026';

/** OTP tạm (gửi qua email SMTP) */
const otpStore = new Map();
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

function generateOtpCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '').replace(/^84/, '0');
}

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, `${Date.now()}_${file.originalname}`),
});
const upload = multer({ storage });

const dbConfig = {
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || '123456',
  server: process.env.DB_SERVER || 'DESKTOP-1113Q27',
  database: process.env.DB_NAME || 'BaoVe360',
  options: {
    encrypt: true,
    trustServerCertificate: true,
  },
};

sql.connect(dbConfig)
  .then(() => console.log("✅ Connected to SQL Server"))
  .catch(err => console.error("❌ SQL Connection Error:", err));

let pool = null;
async function getPool() {
  if (!pool) {
    pool = await sql.connect(dbConfig);
  }
  return pool;
}

  async function ensureTargetAssignmentsTable() {
  const p = await getPool();
  await p.request().query(`
    IF OBJECT_ID('dbo.TargetAssignments', 'U') IS NULL
    BEGIN
      CREATE TABLE TargetAssignments (
        id INT IDENTITY(1,1) PRIMARY KEY,
        userId INT NOT NULL,
        targetId INT NOT NULL,
        status NVARCHAR(20) DEFAULT 'active',
        assignedBy INT NULL,
        assignedAt DATETIME2 DEFAULT GETDATE(),
        revokedAt DATETIME2 NULL,
        CONSTRAINT FK_TargetAssignments_User FOREIGN KEY (userId) REFERENCES Users(id),
        CONSTRAINT FK_TargetAssignments_Target FOREIGN KEY (targetId) REFERENCES Targets(id)
      );
      CREATE INDEX IX_TargetAssignments_UserId_Status ON TargetAssignments(userId, status);
      CREATE INDEX IX_TargetAssignments_TargetId_Status ON TargetAssignments(targetId, status);
    END
    ELSE
    BEGIN
      IF COL_LENGTH('dbo.TargetAssignments','assignedBy') IS NULL
        ALTER TABLE TargetAssignments ADD assignedBy INT NULL;
      IF COL_LENGTH('dbo.TargetAssignments','assignedAt') IS NULL
        ALTER TABLE TargetAssignments ADD assignedAt DATETIME2 NULL;
      IF COL_LENGTH('dbo.TargetAssignments','revokedAt') IS NULL
        ALTER TABLE TargetAssignments ADD revokedAt DATETIME2 NULL;
    END
  `);
}

ensureTargetAssignmentsTable().catch((e) => console.error("ensureTargetAssignmentsTable:", e));

function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const token = auth.split(' ')[1];
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

function adminMiddleware(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin only' });
  }
  next();
}

function adminOrLeaderMiddleware(req, res, next) {
  if (req.user.role !== 'admin' && req.user.role !== 'leader') {
    return res.status(403).json({ error: 'Admin or leader only' });
  }
  next();
}

/** Ngày hiện tại theo múi giờ Việt Nam (YYYY-MM-DD) */
function vnTodayKey() {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = dtf.formatToParts(new Date());
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

// ===================== AUTH =====================
app.post('/api/auth/login', async (req, res) => {
  try {
    const { phone, password } = req.body;
    const pool = await getPool();
    const result = await pool.request().input('phone', sql.NVarChar, phone)
      .query('SELECT * FROM Users WHERE phone = @phone AND isActive = 1');
    const user = result.recordset[0];
    if (!user) return res.status(400).json({ error: 'Số điện thoại hoặc mật khẩu không đúng' });
    if (user.status !== 'approved') return res.status(400).json({ error: 'Tài khoản chưa được duyệt' });
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) return res.status(400).json({ error: 'Số điện thoại hoặc mật khẩu không đúng' });
    const token = jwt.sign({ id: user.id, role: user.role, phone: user.phone }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      token,
      user: {
        id: user.id,
        userCode: user.userCode,
        name: user.fullName,
        phone: user.phone,
        email: user.email || null,
        idCard: user.idCard,
        role: user.role,
        title: user.title,
        team: user.team,
        joinDate: user.joinDate,
        avatar: user.avatar,
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { fullName, phone, password, idCard } = req.body;
    const pool = await getPool();
    const hash = await bcrypt.hash(password, 10);
    await pool.request()
      .input('fullName', sql.NVarChar, fullName)
      .input('phone', sql.NVarChar, phone)
      .input('passwordHash', sql.NVarChar, hash)
      .input('idCard', sql.NVarChar, idCard)
      .query(`INSERT INTO PendingRegistrations (fullName, phone, idCard, passwordHash, status) VALUES (@fullName, @phone, @idCard, @passwordHash, 'pending')`);
    res.json({ message: 'Đăng ký thành công, vui lòng chờ admin duyệt' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/auth/register-with-images', upload.fields([{ name: 'idCardFront' }, { name: 'idCardBack' }, { name: 'facePhoto' }]), async (req, res) => {
  try {
    const { fullName, phone, email, password, idCard, verificationToken } = req.body;
    if (!verificationToken) {
      return res.status(400).json({ error: 'Chưa xác minh OTP. Vui lòng hoàn tất bước xác nhận mã OTP.' });
    }
    let otpPayload;
    try {
      otpPayload = jwt.verify(verificationToken, JWT_SECRET);
    } catch {
      return res.status(400).json({ error: 'Phiên xác minh OTP hết hạn. Vui lòng gửi lại mã OTP.' });
    }
    if (otpPayload.purpose !== 'register') {
      return res.status(400).json({ error: 'Token xác minh không hợp lệ' });
    }
    if (otpPayload.phone !== phone?.trim() || otpPayload.idCard !== idCard?.trim()) {
      return res.status(400).json({ error: 'Thông tin không khớp với OTP đã xác minh' });
    }
    if (otpPayload.email !== normalizeEmail(email)) {
      return res.status(400).json({ error: 'Email không khớp với bước xác minh OTP' });
    }
    if (otpPayload.fullName !== fullName?.trim()) {
      return res.status(400).json({ error: 'Họ tên không khớp với bước xác minh OTP' });
    }
    const pool = await getPool();
    
    const checkUserResult = await pool.request()
      .input('idCard', sql.NVarChar, idCard)
      .query('SELECT id FROM Users WHERE idCard = @idCard');
    
    if (checkUserResult.recordset.length > 0) {
      return res.status(400).json({ error: 'Số CCCD đã được đăng ký và sử dụng' });
    }
    
    const checkPendingResult = await pool.request()
      .input('idCard', sql.NVarChar, idCard)
      .query('SELECT id FROM PendingRegistrations WHERE idCard = @idCard AND status = \'pending\'');
    
    if (checkPendingResult.recordset.length > 0) {
      return res.status(400).json({ error: 'Số CCCD đã được đăng ký và đang chờ duyệt' });
    }
    
    const hash = await bcrypt.hash(password, 10);
    const front = req.files['idCardFront'] ? `/uploads/${req.files['idCardFront'][0].filename}` : null;
    const back = req.files['idCardBack'] ? `/uploads/${req.files['idCardBack'][0].filename}` : null;
    const facePhoto = req.files['facePhoto'] ? `/uploads/${req.files['facePhoto'][0].filename}` : null;

    if (!front || !back) {
      return res.status(400).json({ error: 'Thiếu ảnh CCCD mặt trước hoặc mặt sau.' });
    }
    if (!facePhoto) {
      return res.status(400).json({ error: 'Thiếu ảnh khuôn mặt. Vui lòng chụp ảnh khuôn mặt để đăng ký.' });
    }
    
    await pool.request()
      .input('fullName', sql.NVarChar, fullName)
      .input('phone', sql.NVarChar, phone)
      .input('email', sql.NVarChar, normalizeEmail(email))
      .input('passwordHash', sql.NVarChar, hash)
      .input('idCard', sql.NVarChar, idCard)
      .input('front', sql.NVarChar, front)
      .input('back', sql.NVarChar, back)
      .input('facePhoto', sql.NVarChar, facePhoto)
      .query(`INSERT INTO PendingRegistrations (fullName, phone, email, idCard, passwordHash, idCardFrontImage, idCardBackImage, facePhoto, status) 
               VALUES (@fullName, @phone, @email, @idCard, @passwordHash, @front, @back, @facePhoto, 'pending')`);
    
    res.json({ message: 'Đăng ký thành công, vui lòng chờ admin duyệt' });
  } catch (e) {
    console.error(e);
    if (e.message.includes('UNIQUE KEY') || e.message.includes('duplicate key')) {
      res.status(400).json({ error: 'Số CCCD hoặc số điện thoại đã được đăng ký' });
    } else {
      res.status(500).json({ error: e.message });
    }
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const { phone, idCard, newPassword } = req.body;
    const pool = await getPool();
    const result = await pool.request()
      .input('phone', sql.NVarChar, phone)
      .input('idCard', sql.NVarChar, idCard)
      .query('SELECT * FROM Users WHERE phone = @phone AND idCard = @idCard');
    if (!result.recordset[0]) return res.status(400).json({ error: 'Thông tin không khớp' });
    const hash = await bcrypt.hash(newPassword, 10);
    await pool.request()
      .input('phone', sql.NVarChar, phone)
      .input('hash', sql.NVarChar, hash)
      .query('UPDATE Users SET passwordHash = @hash WHERE phone = @phone');
    res.json({ message: 'Đổi mật khẩu thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

/** Gửi OTP email — purpose: register | forgot_password */
app.post('/api/auth/otp/send', async (req, res) => {
  try {
    const { email, phone, purpose, fullName, idCard } = req.body;
    const normalizedEmail = normalizeEmail(email);
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ error: 'Email không hợp lệ' });
    }
    const otpPurpose = purpose === 'register' ? 'register' : 'forgot_password';
    const pool = await getPool();
    let targetEmail = normalizedEmail;

    if (otpPurpose === 'register') {
      if (!fullName?.trim() || !idCard?.trim()) {
        return res.status(400).json({ error: 'Vui lòng nhập họ tên và số CCCD' });
      }
      if (!/^[0-9]{10}$/.test(String(phone).trim())) {
        return res.status(400).json({ error: 'Số điện thoại phải có 10 số' });
      }
      if (!/^[0-9]{12}$/.test(String(idCard).trim())) {
        return res.status(400).json({ error: 'Số CCCD phải có 12 số' });
      }
      const dupUser = await pool.request().input('phone', sql.NVarChar, phone.trim())
        .query('SELECT id FROM Users WHERE phone = @phone');
      if (dupUser.recordset.length) {
        return res.status(400).json({ error: 'Số điện thoại đã được đăng ký' });
      }
      const dupEmail = await pool.request().input('email', sql.NVarChar, normalizedEmail)
        .query(`SELECT id FROM Users WHERE LOWER(email) = @email
          UNION SELECT id FROM PendingRegistrations WHERE LOWER(email) = @email AND status = 'pending'`);
      if (dupEmail.recordset.length) {
        return res.status(400).json({ error: 'Email đã được sử dụng hoặc đang chờ duyệt' });
      }
      const dupId = await pool.request().input('idCard', sql.NVarChar, idCard.trim())
        .query(`SELECT id FROM Users WHERE idCard = @idCard
          UNION SELECT id FROM PendingRegistrations WHERE idCard = @idCard AND status = 'pending'`);
      if (dupId.recordset.length) {
        return res.status(400).json({ error: 'Số CCCD đã được sử dụng hoặc đang chờ duyệt' });
      }
    } else {
      const userResult = await pool.request()
        .input('email', sql.NVarChar, normalizedEmail)
        .query(`SELECT id, phone, fullName, email FROM Users
          WHERE LOWER(email) = @email AND isActive = 1 AND status = 'approved'`);
      const user = userResult.recordset[0];
      if (!user) {
        return res.status(400).json({ error: 'Email chưa được đăng ký hoặc tài khoản chưa được duyệt' });
      }
      if (!user.email) {
        return res.status(400).json({
          error: 'Tài khoản chưa có email. Vui lòng liên hệ quản trị viên để cập nhật email.',
        });
      }
      targetEmail = normalizeEmail(user.email);
    }

    const key = `${otpPurpose}:${targetEmail}`;
    const prev = otpStore.get(key);
    if (prev?.lastSentAt && Date.now() - prev.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
      const retryAfterSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (Date.now() - prev.lastSentAt)) / 1000);
      return res.status(429).json({
        error: `Vui lòng đợi ${retryAfterSec} giây trước khi gửi lại mã OTP`,
        retryAfterSec,
      });
    }

    const code = generateOtpCode();
    let sendResult;
    try {
      sendResult = await sendOtpEmail(targetEmail, code);
    } catch (mailErr) {
      return res.status(500).json({ error: mailErr.message || 'Không gửi được email OTP' });
    }
    if (sendResult?.delivered === false) {
      return res.status(503).json({
        error:
          'Chế độ dev: chưa gửi email thật. Admin thêm RESEND_API_KEY vào backend/.env (một lần).',
        devOtp: process.env.OTP_DEBUG === '1' ? code : undefined,
      });
    }

    const entry = {
      code,
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
      lastSentAt: Date.now(),
      email: targetEmail,
      purpose: otpPurpose,
    };
    if (otpPurpose === 'register') {
      entry.fullName = fullName.trim();
      entry.idCard = idCard.trim();
      entry.phone = phone.trim();
    } else {
      const userResult = await pool.request().input('email', sql.NVarChar, targetEmail)
        .query(`SELECT id FROM Users WHERE LOWER(email) = @email AND isActive = 1`);
      entry.userId = userResult.recordset[0]?.id;
    }
    otpStore.set(key, entry);

    const payload = {
      message: `Đã gửi mã OTP tới ${maskEmail(targetEmail)}. Kiểm tra hộp thư (cả thư rác). Mã có hiệu lực 5 phút.`,
      maskedEmail: maskEmail(targetEmail),
      canResendAfterSec: 60,
      emailConfigured: isEmailConfigured(),
    };
    if (process.env.OTP_DEBUG === '1') {
      payload.devOtp = code;
    }
    res.json(payload);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

/** Xác minh OTP đăng ký — trả token để hoàn tất bước 3 */
app.post('/api/auth/otp/verify-register', async (req, res) => {
  try {
    const { email, code } = req.body;
    const normalized = normalizeEmail(email);
    if (!normalized || !code) {
      return res.status(400).json({ error: 'Thiếu email hoặc mã OTP' });
    }
    const key = `register:${normalized}`;
    const entry = otpStore.get(key);
    if (!entry) return res.status(400).json({ error: 'Mã OTP hết hạn hoặc chưa được gửi' });
    if (Date.now() > entry.expiresAt) {
      otpStore.delete(key);
      return res.status(400).json({ error: 'Mã OTP đã hết hạn. Vui lòng gửi lại mã.' });
    }
    entry.attempts += 1;
    if (entry.attempts > OTP_MAX_ATTEMPTS) {
      otpStore.delete(key);
      return res.status(400).json({ error: 'Nhập sai quá số lần. Vui lòng gửi lại mã OTP.' });
    }
    if (String(code).trim() !== entry.code) {
      return res.status(400).json({ error: 'Mã OTP không đúng. Vui lòng nhập lại.' });
    }
    const verificationToken = jwt.sign(
      {
        purpose: 'register',
        email: entry.email,
        phone: entry.phone,
        fullName: entry.fullName,
        idCard: entry.idCard,
      },
      JWT_SECRET,
      { expiresIn: '30m' }
    );
    otpStore.delete(key);
    res.json({
      message: 'Xác minh OTP thành công',
      verificationToken,
      fullName: entry.fullName,
      phone: entry.phone,
      email: entry.email,
      idCard: entry.idCard,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

/** Xác minh OTP và đặt lại mật khẩu */
app.post('/api/auth/otp/reset-password', async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    const normalized = normalizeEmail(email);
    if (!normalized || !code || !newPassword) {
      return res.status(400).json({ error: 'Thiếu thông tin' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: 'Mật khẩu mới tối thiểu 6 ký tự' });
    }
    const key = `forgot_password:${normalized}`;
    const entry = otpStore.get(key);
    if (!entry) return res.status(400).json({ error: 'Mã OTP hết hạn hoặc chưa được gửi' });
    if (Date.now() > entry.expiresAt) {
      otpStore.delete(key);
      return res.status(400).json({ error: 'Mã OTP đã hết hạn' });
    }
    entry.attempts += 1;
    if (entry.attempts > OTP_MAX_ATTEMPTS) {
      otpStore.delete(key);
      return res.status(400).json({ error: 'Nhập sai quá số lần cho phép. Vui lòng gửi lại mã.' });
    }
    if (String(code).trim() !== entry.code) {
      return res.status(400).json({ error: 'Mã OTP không đúng' });
    }
    const hash = await bcrypt.hash(newPassword, 10);
    const pool = await getPool();
    await pool.request()
      .input('id', sql.Int, entry.userId)
      .input('hash', sql.NVarChar, hash)
      .query('UPDATE Users SET passwordHash = @hash WHERE id = @id');
    otpStore.delete(key);
    res.json({ message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập.' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/auth/change-password', authMiddleware, async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    const pool = await getPool();
    const result = await pool.request().input('id', sql.Int, req.user.id)
      .query('SELECT * FROM Users WHERE id = @id');
    const user = result.recordset[0];
    const valid = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!valid) return res.status(400).json({ error: 'Mật khẩu cũ không đúng' });
    const hash = await bcrypt.hash(newPassword, 10);
    await pool.request().input('id', sql.Int, req.user.id).input('hash', sql.NVarChar, hash)
      .query('UPDATE Users SET passwordHash = @hash WHERE id = @id');
    res.json({ message: 'Đổi mật khẩu thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/auth/profile', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().input('id', sql.Int, req.user.id)
      .query('SELECT id, userCode, fullName, phone, email, idCard, role, title, team, joinDate, avatar FROM Users WHERE id = @id');
    res.json(result.recordset[0]);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

function saveBase64FacePhoto(photoUri, userId, prefix = 'face') {
  if (!photoUri || !photoUri.startsWith('data:image')) return photoUri;
  const matches = photoUri.match(/^data:image\/([A-Za-z-+/]+);base64,(.+)$/);
  if (!matches) return photoUri;
  const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
  const filename = `${prefix}_${Date.now()}_${userId}.${ext}`;
  const filepath = path.join(uploadDir, filename);
  fs.writeFileSync(filepath, Buffer.from(matches[2], 'base64'));
  return `/uploads/${filename}`;
}

app.get('/api/face-data/me', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query('SELECT TOP 1 photoUri, faceEmbedding FROM FaceData WHERE userId = @userId ORDER BY updatedAt DESC');
    const row = result.recordset[0] || null;
    const payload = row?.faceEmbedding ? parseEmbeddingPayload(row.faceEmbedding) : null;
    res.json({
      photoUri: row?.photoUri || null,
      hasEmbedding: !!(payload?.embedding?.length),
      embeddingModel: payload?.model || null,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/face-data/compute-embedding', authMiddleware, async (req, res) => {
  try {
    const { photoUri } = req.body;
    if (!photoUri) return res.status(400).json({ error: 'Thiếu ảnh.' });
    const result = await computeEmbeddingFromPhoto(photoUri, uploadDir);
    if (!result?.embedding) return res.status(400).json({ error: 'Không thể phân tích khuôn mặt.' });
    res.json({ embedding: result.embedding, model: result.model });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/face-data/verify', authMiddleware, async (req, res) => {
  try {
    const { photoUri } = req.body;
    if (!photoUri) return res.status(400).json({ error: 'Thiếu ảnh.' });
    const pool = await getPool();
    const row = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query('SELECT TOP 1 faceEmbedding FROM FaceData WHERE userId = @userId ORDER BY updatedAt DESC');
    if (!row.recordset[0]?.faceEmbedding) {
      return res.status(400).json({ error: 'Chưa có dữ liệu khuôn mặt đăng ký.' });
    }
    const live = await computeEmbeddingFromPhoto(photoUri, uploadDir);
    if (!live?.embedding) return res.status(400).json({ error: 'Không phát hiện khuôn mặt trong ảnh.' });
    const verify = verifyFaceEmbedding(row.recordset[0].faceEmbedding, live.embedding, live.model);
    res.json({ ok: verify.ok, score: verify.score, threshold: verify.threshold, model: live.model });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/face-data/register', authMiddleware, async (req, res) => {
  try {
    const { photoUri } = req.body;
    if (!photoUri) return res.status(400).json({ error: 'Thiếu ảnh khuôn mặt.' });

    const savedPhotoPath = saveBase64FacePhoto(photoUri, req.user.id, 'face_reg');
    const computed = await computeEmbeddingFromPhoto(photoUri, uploadDir);
    if (!computed?.embedding?.length) {
      return res.status(400).json({ error: 'Không phát hiện khuôn mặt. Vui lòng chụp lại ở nơi đủ sáng.' });
    }
    const embeddingBuf = serializeEmbedding(computed.embedding, computed.model);
    if (!embeddingBuf) return res.status(400).json({ error: 'Dữ liệu khuôn mặt không hợp lệ.' });

    const pool = await getPool();
    const existing = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query('SELECT TOP 1 id FROM FaceData WHERE userId = @userId');

    if (existing.recordset[0]) {
      await pool.request()
        .input('userId', sql.Int, req.user.id)
        .input('photoUri', sql.NVarChar, savedPhotoPath)
        .input('faceEmbedding', sql.VarBinary(sql.MAX), embeddingBuf)
        .query(`UPDATE FaceData SET photoUri = @photoUri, faceEmbedding = @faceEmbedding, updatedAt = GETDATE() WHERE userId = @userId`);
    } else {
      await pool.request()
        .input('userId', sql.Int, req.user.id)
        .input('photoUri', sql.NVarChar, savedPhotoPath)
        .input('faceEmbedding', sql.VarBinary(sql.MAX), embeddingBuf)
        .query(`INSERT INTO FaceData (userId, photoUri, faceEmbedding) VALUES (@userId, @photoUri, @faceEmbedding)`);
    }

    res.json({ message: 'Đăng ký khuôn mặt thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/face-data/sync-embedding', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const row = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query('SELECT TOP 1 id, photoUri FROM FaceData WHERE userId = @userId ORDER BY updatedAt DESC');

    if (!row.recordset[0]?.photoUri) {
      return res.status(400).json({ error: 'Chưa có ảnh khuôn mặt. Vui lòng chờ admin duyệt hoặc đăng ký ảnh.' });
    }

    const computed = await computeEmbeddingFromPhoto(row.recordset[0].photoUri, uploadDir);
    if (!computed?.embedding?.length) {
      return res.status(400).json({ error: 'Không thể phân tích ảnh khuôn mặt đã lưu.' });
    }
    const embeddingBuf = serializeEmbedding(computed.embedding, computed.model);
    if (!embeddingBuf) return res.status(400).json({ error: 'Dữ liệu khuôn mặt không hợp lệ.' });

    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('faceEmbedding', sql.VarBinary(sql.MAX), embeddingBuf)
      .query('UPDATE FaceData SET faceEmbedding = @faceEmbedding, updatedAt = GETDATE() WHERE userId = @userId');

    res.json({ message: 'Đã đồng bộ dữ liệu khuôn mặt' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== CHECK IN =====================
app.post('/api/checkin', authMiddleware, async (req, res) => {
  try {
    const { targetId, shiftId, checkType, checkTime, timestamp, lat, lng, distanceMeters, photoUri, faceEmbedding } = req.body;
    const pool = await getPool();
    let resolvedTargetId = targetId;
    let savedPhotoPath = photoUri;
    let finalCheckTime = null;
    try {
      const source = checkTime || timestamp;
      if (source) {
        const d = new Date(source);
        if (!Number.isNaN(d.getTime())) finalCheckTime = d;
      }
    } catch {}
    if (!finalCheckTime) finalCheckTime = new Date();
    
    // Handle base64 image and save to uploads folder
    if (photoUri && photoUri.startsWith('data:image')) {
      const matches = photoUri.match(/^data:image\/([A-Za-z-+/]+);base64,(.+)$/);
      if (matches) {
        const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
        const filename = `checkin_${Date.now()}_${req.user.id}.${ext}`;
        const filepath = path.join(uploadDir, filename);
        fs.writeFileSync(filepath, Buffer.from(matches[2], 'base64'));
        savedPhotoPath = `/uploads/${filename}`;
      }
    }
    
    if (typeof targetId === 'string') {
      const t = await pool.request().input('code', sql.NVarChar, targetId).query('SELECT id FROM Targets WHERE targetCode = @code');
      resolvedTargetId = t.recordset[0]?.id;
    } else if (typeof targetId === 'number') {
      resolvedTargetId = targetId;
    }
    
    if (!resolvedTargetId) return res.status(400).json({ error: 'Target not found' });

    const faceRow = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query('SELECT TOP 1 id, faceEmbedding FROM FaceData WHERE userId = @userId ORDER BY updatedAt DESC');
    if (!faceRow.recordset[0]) {
      return res.status(400).json({ error: 'Chưa có dữ liệu khuôn mặt. Vui lòng đăng ký và chờ admin duyệt.' });
    }

    const live = await computeEmbeddingFromPhoto(savedPhotoPath || photoUri, uploadDir);
    if (!live?.embedding?.length) {
      return res.status(400).json({ error: 'Không phát hiện khuôn mặt trong ảnh chấm công.' });
    }
    const verify = verifyFaceEmbedding(faceRow.recordset[0].faceEmbedding, live.embedding, live.model);
    if (!verify.ok) {
      const msg = verify.reason === 'missing_embedding'
        ? 'Chưa có dữ liệu nhận diện. Vui lòng đăng ký lại khuôn mặt trong Hồ sơ.'
        : `Khuôn mặt không khớp (${(verify.score * 100).toFixed(0)}%). Vui lòng chấm công lại.`;
      return res.status(400).json({ error: msg, score: verify.score, threshold: verify.threshold });
    }

    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('targetId', sql.Int, resolvedTargetId)
      .input('shiftId', sql.Int, shiftId || null)
      .input('checkType', sql.NVarChar, checkType)
      .input('checkTime', sql.DateTime2, finalCheckTime)
      .input('lat', sql.Decimal(10,7), lat)
      .input('lng', sql.Decimal(10,7), lng)
      .input('distance', sql.Int, distanceMeters)
      .input('photo', sql.NVarChar, savedPhotoPath)
      .input('faceVerified', sql.Bit, 1)
      .input('isInside', sql.Bit, distanceMeters <= 50 ? 1 : 0)
      .query(`INSERT INTO CheckIns (userId, targetId, shiftId, checkType, checkTime, latitude, longitude, distanceMeters, photoUri, faceVerified, isInsideGeofence, isOfflineSync, syncedAt)
              VALUES (@userId, @targetId, @shiftId, @checkType, @checkTime, @lat, @lng, @distance, @photo, @faceVerified, @isInside, 0, GETDATE())`);
    res.json({ message: 'Chấm công thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/checkin/history', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().input('userId', sql.Int, req.user.id)
      .query(`SELECT c.*, t.name as targetName FROM CheckIns c JOIN Targets t ON c.targetId = t.id WHERE c.userId = @userId ORDER BY c.checkTime DESC`);
    
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Lịch sử chấm công + ngày nghỉ phép đã duyệt (bảng chấm công)
app.get('/api/checkin/history/:userId', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const userId = parseInt(req.params.userId, 10);
    if (isNaN(userId)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    if (req.user.role === 'leader') {
      const me = await (await getPool()).request().input('id', sql.Int, req.user.id)
        .query('SELECT team FROM Users WHERE id = @id');
      const target = await (await getPool()).request().input('uid', sql.Int, userId)
        .query('SELECT team, role FROM Users WHERE id = @uid');
      const myTeam = me.recordset[0]?.team;
      const u = target.recordset[0];
      if (u?.role !== 'employee' || (myTeam && u?.team !== myTeam)) {
        return res.status(403).json({ error: 'Không có quyền xem nhân viên ngoài đội' });
      }
    }

    const pool = await getPool();
    const reqCheck = pool.request().input('userId', sql.Int, userId);
    const reqLeave = pool.request().input('userId', sql.Int, userId);

    let checkQuery = `SELECT c.*, t.name as targetName FROM CheckIns c 
      LEFT JOIN Targets t ON c.targetId = t.id WHERE c.userId = @userId`;
    let leaveQuery = `SELECT requestDate FROM Requests 
      WHERE userId = @userId AND requestType = 'leave' AND status = 'approved' AND requestDate IS NOT NULL`;

    if (req.query.monthYear) {
      const parts = (req.query.monthYear + '').split('/');
      const m = parseInt(parts[0], 10);
      const y = parseInt(parts[1], 10);
      if (m && y) {
        checkQuery += ` AND MONTH(c.checkTime) = @m AND YEAR(c.checkTime) = @y`;
        leaveQuery += ` AND MONTH(requestDate) = @m AND YEAR(requestDate) = @y`;
        reqCheck.input('m', sql.Int, m).input('y', sql.Int, y);
        reqLeave.input('m', sql.Int, m).input('y', sql.Int, y);
      }
    }

    checkQuery += ` ORDER BY c.checkTime DESC`;
    const checkResult = await reqCheck.query(checkQuery);
    const leaveResult = await reqLeave.query(leaveQuery);

    const approvedLeaveDates = [...new Set(leaveResult.recordset.map((r) => {
      const d = r.requestDate;
      if (!d) return null;
      if (d instanceof Date) {
        const y = d.getUTCFullYear();
        const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
        const da = String(d.getUTCDate()).padStart(2, '0');
        return `${y}-${mo}-${da}`;
      }
      return String(d).slice(0, 10);
    }).filter(Boolean))];

    res.json({
      checkIns: checkResult.recordset,
      approvedLeaveDates,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Admin: Lấy lịch sử chấm công toàn bộ nhân viên
app.get('/api/admin/checkin-history', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    console.log("📥 GET /api/admin/checkin-history called by user:", req.user.id);
    const pool = await getPool();
    const result = await pool.request()
      .query(`SELECT c.*, t.name as targetName, u.fullName, u.userCode 
              FROM CheckIns c 
              JOIN Targets t ON c.targetId = t.id 
              JOIN Users u ON c.userId = u.id 
              ORDER BY c.checkTime DESC`);
    
    console.log("✅ Query result count:", result.recordset.length);
    console.log("📤 Sending back", result.recordset.length, "records");
    res.json(result.recordset);
  } catch (e) {
    console.error("❌ Error in /api/admin/checkin-history:", e);
    res.status(500).json({ error: e.message });
  }
});

// Admin: Xóa bản ghi chấm công
app.delete('/api/admin/checkins/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const checkInId = parseInt(req.params.id, 10);
    if (isNaN(checkInId)) {
      return res.status(400).json({ error: 'Invalid check-in id' });
    }
    
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, checkInId)
      .query('DELETE FROM CheckIns WHERE id = @id');
    
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Check-in not found' });
    }
    
    res.json({ message: 'Xóa bản ghi chấm công thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/checkin/sync', authMiddleware, async (req, res) => {
  try {
    const { items } = req.body;
    const pool = await getPool();
    const faceRow = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query('SELECT TOP 1 id, faceEmbedding FROM FaceData WHERE userId = @userId ORDER BY updatedAt DESC');
    if (!faceRow.recordset[0]) return res.status(400).json({ error: 'Chưa có dữ liệu khuôn mặt. Vui lòng đăng ký và chờ admin duyệt.' });
    const storedEmbedding = faceRow.recordset[0].faceEmbedding;

    for (const item of items) {
      let resolvedTargetId = item.targetId;
      let savedPhotoPath = item.photoUri;
      let finalCheckTime = null;
      try {
        if (item.timestamp) {
          const d = new Date(item.timestamp);
          if (!Number.isNaN(d.getTime())) finalCheckTime = d;
        }
      } catch {}
      if (!finalCheckTime) finalCheckTime = new Date();

      if (item.photoUri && item.photoUri.startsWith('data:image')) {
        const matches = item.photoUri.match(/^data:image\/([A-Za-z-+/]+);base64,(.+)$/);
        if (matches) {
          const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
          const filename = `checkin_${Date.now()}_${req.user.id}.${ext}`;
          const filepath = path.join(uploadDir, filename);
          fs.writeFileSync(filepath, Buffer.from(matches[2], 'base64'));
          savedPhotoPath = `/uploads/${filename}`;
        }
      }

      const live = await computeEmbeddingFromPhoto(savedPhotoPath || item.photoUri, uploadDir);
      if (!live?.embedding?.length) continue;
      const verify = verifyFaceEmbedding(storedEmbedding, live.embedding, live.model);
      if (!verify.ok) continue;

      if (typeof item.targetId === 'string') {
        const t = await pool.request().input('code', sql.NVarChar, item.targetId).query('SELECT id FROM Targets WHERE targetCode = @code');
        resolvedTargetId = t.recordset[0]?.id;
      } else if (typeof item.targetId === 'number') {
        resolvedTargetId = item.targetId;
      }
      if (!resolvedTargetId) continue;
      await pool.request()
        .input('userId', sql.Int, req.user.id)
        .input('targetId', sql.Int, resolvedTargetId)
        .input('shiftId', sql.Int, item.shiftId || null)
        .input('checkType', sql.NVarChar, item.type)
        .input('checkTime', sql.DateTime2, finalCheckTime)
        .input('lat', sql.Decimal(10,7), item.lat)
        .input('lng', sql.Decimal(10,7), item.lng)
        .input('distance', sql.Int, item.distanceMeters || 0)
        .input('photo', sql.NVarChar, savedPhotoPath)
        .input('faceVerified', sql.Bit, 1)
        .input('isInside', sql.Bit, (item.distanceMeters || 0) <= 50 ? 1 : 0)
        .query(`INSERT INTO CheckIns (userId, targetId, shiftId, checkType, checkTime, latitude, longitude, distanceMeters, photoUri, faceVerified, isInsideGeofence, isOfflineSync, syncedAt)
                VALUES (@userId, @targetId, @shiftId, @checkType, @checkTime, @lat, @lng, @distance, @photo, @faceVerified, @isInside, 1, GETDATE())`);
    }
    res.json({ message: `Đồng bộ ${items.length} bản ghi thành công` });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== SHIFTS =====================
app.get('/api/schedule', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const today = vnTodayKey();
    const result = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('today', sql.Date, today)
      .query(`SELECT s.*, t.targetCode as targetCode, t.name as targetName, t.address as targetAddress, t.latitude as targetLat, t.longitude as targetLng, t.radiusMeters as targetRadius 
              FROM Shifts s 
              LEFT JOIN Targets t ON s.targetId = t.id 
              WHERE s.userId = @userId AND s.shiftDate >= @today
              ORDER BY s.shiftDate ASC, s.startTime ASC`);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/schedule/requests', authMiddleware, async (req, res) => {
  try {
    const { requestType, title, description, requestDate } = req.body;
    const pool = await getPool();
    
    // Get full user data
    const userResult = await pool.request().input('userId', sql.Int, req.user.id)
      .query('SELECT fullName, userCode, team FROM Users WHERE id = @userId');
    const currentUser = userResult.recordset[0];
    
    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('type', sql.NVarChar, requestType)
      .input('title', sql.NVarChar, title)
      .input('description', sql.NVarChar, description)
      .input('date', sql.Date, requestDate)
      .query(`INSERT INTO Requests (userId, requestType, title, description, requestDate) VALUES (@userId, @type, @title, @description, @date)`);
    
    const managersResult = await pool.request()
      .input('team', sql.NVarChar, currentUser?.team || null)
      .query(`SELECT id FROM Users WHERE isActive = 1 AND (
        role = 'admin' OR (role = 'leader' AND (@team IS NULL OR team = @team))
      )`);
    for (const mgr of managersResult.recordset) {
      await pool.request()
        .input('title', sql.NVarChar, `Yêu cầu mới: ${title}`)
        .input('msg', sql.NVarChar, `${currentUser?.fullName || currentUser?.userCode || 'Nhân viên'} đã gửi yêu cầu`)
        .input('type', sql.NVarChar, 'request')
        .input('userId', sql.Int, mgr.id)
        .query(`INSERT INTO Notifications (title, message, type, userId, isRead) VALUES (@title, @msg, @type, @userId, 0)`);
    }
    
    res.json({ message: 'Gửi yêu cầu thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/schedule/requests', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const isManager = req.user.role === 'admin' || req.user.role === 'leader';

    if (isManager) {
      let query = `SELECT r.*, u.fullName, u.userCode, u.team
                   FROM Requests r
                   JOIN Users u ON r.userId = u.id
                   WHERE 1=1`;
      const request = pool.request();
      if (req.user.role === 'leader') {
        const me = await pool.request().input('id', sql.Int, req.user.id)
          .query('SELECT team FROM Users WHERE id = @id');
        const team = me.recordset[0]?.team;
        if (team) {
          query += ' AND u.team = @team';
          request.input('team', sql.NVarChar, team);
        }
        query += " AND u.role = 'employee'";
      }
      if (req.query.status) {
        query += ' AND r.status = @status';
        request.input('status', sql.NVarChar, req.query.status);
      }
      query += ' ORDER BY r.createdAt DESC';
      const result = await request.query(query);
      return res.json(result.recordset);
    }

    const result = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query(`SELECT * FROM Requests WHERE userId = @userId ORDER BY createdAt DESC`);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.patch('/api/schedule/requests/:id', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const { status } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Trạng thái không hợp lệ' });
    }
    const pool = await getPool();
    const reqRow = await pool.request().input('id', sql.Int, req.params.id)
      .query('SELECT r.*, u.team, u.fullName FROM Requests r JOIN Users u ON r.userId = u.id WHERE r.id = @id');
    const row = reqRow.recordset[0];
    if (!row) return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });

    if (req.user.role === 'leader') {
      const me = await pool.request().input('id', sql.Int, req.user.id)
        .query('SELECT team FROM Users WHERE id = @id');
      if (me.recordset[0]?.team && row.team !== me.recordset[0].team) {
        return res.status(403).json({ error: 'Không có quyền duyệt yêu cầu ngoài đội' });
      }
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('status', sql.NVarChar, status)
      .input('approvedBy', sql.Int, req.user.id)
      .query(`UPDATE Requests SET status = @status, approvedBy = @approvedBy, approvedAt = GETDATE() WHERE id = @id`);

    await pool.request()
      .input('title', sql.NVarChar, status === 'approved' ? 'Yêu cầu đã được duyệt' : 'Yêu cầu bị từ chối')
      .input('msg', sql.NVarChar, `${row.title || 'Yêu cầu'} của bạn đã ${status === 'approved' ? 'được duyệt' : 'bị từ chối'}`)
      .input('type', sql.NVarChar, 'request')
      .input('userId', sql.Int, row.userId)
      .query(`INSERT INTO Notifications (title, message, type, userId, isRead) VALUES (@title, @msg, @type, @userId, 0)`);

    res.json({ message: 'Cập nhật yêu cầu thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== USERS / HR =====================
app.get('/api/users', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    let teamFilter = '';
    if (req.user.role === 'leader') {
      const me = await pool.request().input('id', sql.Int, req.user.id)
        .query('SELECT team FROM Users WHERE id = @id');
      const team = me.recordset[0]?.team;
      if (team) {
        teamFilter = " AND u.team = @team AND u.role = 'employee'";
        request.input('team', sql.NVarChar, team);
      } else {
        teamFilter = " AND u.role = 'employee'";
      }
    }
    const result = await request.query(`
        SELECT 
          u.id,
          u.userCode,
          u.fullName,
          u.phone,
          u.email,
          u.idCard,
          u.idCardFrontImage,
          u.idCardBackImage,
          u.role,
          u.title,
          u.team,
          u.joinDate,
          u.allowanceCoefficient,
          u.status,
          u.isActive,
          f.photoUri AS facePhotoUri,
          CASE WHEN f.photoUri IS NULL THEN 0 ELSE 1 END AS hasFaceData
        FROM Users u
        OUTER APPLY (
          SELECT TOP 1 photoUri
          FROM FaceData
          WHERE userId = u.id
          ORDER BY updatedAt DESC
        ) f
        WHERE u.isActive = 1 ${teamFilter}
        ORDER BY u.createdAt DESC
      `);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/users/:id', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const userId = parseInt(req.params.id, 10);
    if (isNaN(userId)) return res.status(400).json({ error: 'Invalid user id' });
    const pool = await getPool();
    let teamFilter = '';
    const request = pool.request().input('id', sql.Int, userId);
    if (req.user.role === 'leader') {
      const me = await pool.request().input('lid', sql.Int, req.user.id)
        .query('SELECT team FROM Users WHERE id = @lid');
      const team = me.recordset[0]?.team;
      if (team) {
        teamFilter = " AND u.team = @team AND u.role = 'employee'";
        request.input('team', sql.NVarChar, team);
      } else {
        teamFilter = " AND u.role = 'employee'";
      }
    }
    const result = await request.query(`
      SELECT 
        u.id, u.userCode, u.fullName, u.phone, u.email, u.idCard,
        u.idCardFrontImage, u.idCardBackImage,
        u.role, u.title, u.team, u.joinDate, u.status,
        f.photoUri AS facePhotoUri,
        CASE WHEN f.photoUri IS NULL THEN 0 ELSE 1 END AS hasFaceData
      FROM Users u
      OUTER APPLY (
        SELECT TOP 1 photoUri FROM FaceData WHERE userId = u.id ORDER BY updatedAt DESC
      ) f
      WHERE u.id = @id AND u.isActive = 1 ${teamFilter}
    `);
    const row = result.recordset[0];
    if (!row) return res.status(404).json({ error: 'Không tìm thấy nhân viên' });
    res.json(row);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/users/:id/approve', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request().input('id', sql.Int, req.params.id)
      .query("UPDATE Users SET status = 'approved' WHERE id = @id");
    res.json({ message: 'Duyệt tài khoản thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== EQUIPMENT =====================
app.get('/api/equipment', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().input('userId', sql.Int, req.user.id)
      .query(`SELECT e.*, ea.userId as assignedUserId, ea.assignedAt, ea.status as assignStatus FROM Equipment e LEFT JOIN EquipmentAssignments ea ON e.id = ea.equipmentId AND ea.status = 'active' WHERE ea.userId = @userId OR e.status = 'available'`);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/equipment/report', authMiddleware, upload.single('photo'), async (req, res) => {
  try {
    const { equipmentId, equipmentName, reportType, note } = req.body;
    const pool = await getPool();
    const photoUri = req.file ? `/uploads/${req.file.filename}` : null;
    
    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('equipmentId', sql.NVarChar, equipmentId)
      .input('equipmentName', sql.NVarChar, equipmentName)
      .input('reportType', sql.NVarChar, reportType)
      .input('note', sql.NVarChar, note || null)
      .input('photoUri', sql.NVarChar, photoUri)
      .query(`INSERT INTO EquipmentReport (userId, equipmentId, equipmentName, reportType, note, photoUri, status)
               VALUES (@userId, @equipmentId, @equipmentName, @reportType, @note, @photoUri, 'pending')`);

    // Lấy thông tin nhân viên để gửi notification cho admin
    const userResult = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query('SELECT fullName, userCode FROM Users WHERE id = @userId');
    const reporter = userResult.recordset[0];
    const reporterName = reporter?.fullName || reporter?.userCode || 'Nhân viên';
    const typeLabel = reportType === 'damage' ? 'hư hỏng' : 'mất mát';

    // Gửi notification cho tất cả admin
    const adminsResult = await pool.request()
      .query("SELECT id FROM Users WHERE role = 'admin' AND isActive = 1");
    for (const admin of adminsResult.recordset) {
      await pool.request()
        .input('adminId', sql.Int, admin.id)
        .input('title', sql.NVarChar, `Báo cáo ${typeLabel} thiết bị`)
        .input('msg', sql.NVarChar, `${reporterName} báo cáo ${typeLabel}: ${equipmentName}`)
        .input('type', sql.NVarChar, 'equipment_report')
        .query(`INSERT INTO Notifications (userId, title, message, type, isRead)
                VALUES (@adminId, @title, @msg, @type, 0)`);
    }
    
    res.json({ message: 'Gửi báo cáo thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== SALARY =====================
app.get('/api/salary/overview', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().input('userId', sql.Int, req.user.id)
      .query(`
        SELECT TOP 1
          id,
          userId,
          monthYear,
          totalHours,
          normalHours,
          otHours,
          nightHours,
          lateMinutes,
          earlyMinutes,
          baseSalary,
          otSalary,
          nightSalary,
          allowance AS bonus,
          penalty AS deduction,
          totalSalary,
          status,
          createdAt
        FROM Payroll
        WHERE userId = @userId
        ORDER BY id DESC
      `);
    res.json(result.recordset[0] || null);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/salary/detail', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().input('userId', sql.Int, req.user.id)
      .query(`
        SELECT
          id,
          userId,
          monthYear,
          totalHours,
          normalHours,
          otHours,
          nightHours,
          lateMinutes,
          earlyMinutes,
          baseSalary,
          otSalary,
          nightSalary,
          allowance AS bonus,
          penalty AS deduction,
          totalSalary,
          status,
          createdAt
        FROM Payroll
        WHERE userId = @userId
        ORDER BY monthYear DESC
      `);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== NOTIFICATIONS =====================
app.get('/api/notifications', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    let query = '';
    if (req.user.role === 'admin') {
      query = `SELECT * FROM Notifications WHERE userId IS NULL ORDER BY createdAt DESC`;
    } else {
      query = `SELECT * FROM Notifications WHERE userId = ${req.user.id} ORDER BY createdAt DESC`;
    }
    const result = await pool.request().query(query);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/notifications/:id/read', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request().input('id', sql.Int, req.params.id)
      .query('UPDATE Notifications SET isRead = 1 WHERE id = @id');
    res.json({ message: 'OK' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== LIVE MAP / LOCATION =====================
app.get('/api/location/employees', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const onlineWindowSeconds = 90;
    const result = await pool.request()
      .input('onlineSec', sql.Int, onlineWindowSeconds)
      .query(`
        SELECT
          u.id AS userId,
          u.fullName,
          u.phone,
          u.title,
          u.team,
          l.latitude,
          l.longitude,
          l.accuracy,
          l.recordedAt,
          CASE 
            WHEN l.recordedAt IS NULL THEN CAST(0 AS BIT)
            WHEN l.isOnline = 0 THEN CAST(0 AS BIT)
            WHEN DATEDIFF(SECOND, l.recordedAt, GETDATE()) <= @onlineSec THEN CAST(1 AS BIT)
            ELSE CAST(0 AS BIT)
          END AS isOnline,
          t.name AS targetName
        FROM Users u
        OUTER APPLY (
          SELECT TOP 1 latitude, longitude, accuracy, isOnline, recordedAt
          FROM LocationTracking
          WHERE userId = u.id
          ORDER BY recordedAt DESC, id DESC
        ) l
        LEFT JOIN Shifts s ON u.id = s.userId AND s.shiftDate = CAST(GETDATE() AS DATE)
        LEFT JOIN Targets t ON s.targetId = t.id
        WHERE u.isActive = 1 AND u.role <> 'admin' AND u.status = 'approved'
        ORDER BY u.createdAt DESC
      `);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/location/update', authMiddleware, async (req, res) => {
  try {
    const { lat, lng, accuracy } = req.body;
    const pool = await getPool();
    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('lat', sql.Decimal(10,7), lat)
      .input('lng', sql.Decimal(10,7), lng)
      .input('accuracy', sql.Decimal(8,2), accuracy)
      .query(`INSERT INTO LocationTracking (userId, latitude, longitude, accuracy, isOnline) VALUES (@userId, @lat, @lng, @accuracy, 1)`);
    res.json({ message: 'OK' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/location/offline', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query(`
        ;WITH latest AS (
          SELECT TOP 1 id
          FROM LocationTracking
          WHERE userId = @userId
          ORDER BY recordedAt DESC, id DESC
        )
        UPDATE LocationTracking
        SET isOnline = 0, recordedAt = GETDATE()
        WHERE id IN (SELECT id FROM latest)
      `);
    res.json({ message: 'OK' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== PENDING REGISTRATIONS =====================
app.get('/api/admin/pending-registrations', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .query(`SELECT id, fullName, phone, email, idCard,
        idCardFrontImage, idCardBackImage, facePhoto, status, createdAt
        FROM PendingRegistrations WHERE status = 'pending' ORDER BY createdAt DESC`);
    const rows = (result.recordset || []).map((row) => ({
      id: row.id,
      fullName: row.fullName,
      phone: row.phone,
      email: row.email,
      idCard: row.idCard,
      idCardFrontImage: row.idCardFrontImage || null,
      idCardBackImage: row.idCardBackImage || null,
      facePhoto: row.facePhoto || null,
      status: row.status,
      createdAt: row.createdAt,
    }));
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/pending-registrations/:id/approve', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const regResult = await pool.request().input('id', sql.Int, req.params.id)
      .query("SELECT * FROM PendingRegistrations WHERE id = @id");
    const reg = regResult.recordset[0];
    if (!reg) return res.status(404).json({ error: 'Not found' });

    if (!reg.facePhoto) {
      return res.status(400).json({ error: 'Không thể duyệt: tài khoản chưa có ảnh khuôn mặt khi đăng ký.' });
    }
    
    const checkUserResult = await pool.request()
      .input('idCard', sql.NVarChar, reg.idCard)
      .query('SELECT id FROM Users WHERE idCard = @idCard');
    
    if (checkUserResult.recordset.length > 0) {
      await pool.request().input('id', sql.Int, req.params.id).input('adminId', sql.Int, req.user.id)
        .query("UPDATE PendingRegistrations SET status = 'rejected', rejectionReason = 'CCCD đã được đăng ký', reviewedBy = @adminId, reviewedAt = GETDATE() WHERE id = @id");
      return res.status(400).json({ error: 'Số CCCD đã được đăng ký trước đó' });
    }
    
    const codeResult = await pool.request().query("SELECT COUNT(*) as cnt FROM Users");
    const count = codeResult.recordset[0].cnt;
    const userCode = `NV${String(count + 1).padStart(3, '0')}`;
    
    const userResult = await pool.request()
      .input('code', sql.NVarChar, userCode)
      .input('name', sql.NVarChar, reg.fullName)
      .input('phone', sql.NVarChar, reg.phone)
      .input('email', sql.NVarChar, reg.email ? normalizeEmail(reg.email) : null)
      .input('hash', sql.NVarChar, reg.passwordHash)
      .input('idCard', sql.NVarChar, reg.idCard)
      .input('front', sql.NVarChar, reg.idCardFrontImage)
      .input('back', sql.NVarChar, reg.idCardBackImage)
      .query(`INSERT INTO Users (userCode, fullName, phone, email, passwordHash, idCard, idCardFrontImage, idCardBackImage, role, title, status)
              OUTPUT INSERTED.id
              VALUES (@code, @name, @phone, @email, @hash, @idCard, @front, @back, 'employee', N'Nhân viên bảo vệ', 'approved')`);
    
    const newUserId = userResult.recordset[0].id;
    
    if (reg.facePhoto) {
      const computed = await computeEmbeddingFromPhoto(reg.facePhoto, uploadDir);
      const embeddingBuf = computed?.embedding?.length
        ? serializeEmbedding(computed.embedding, computed.model)
        : null;
      if (embeddingBuf) {
        await pool.request()
          .input('userId', sql.Int, newUserId)
          .input('photoUri', sql.NVarChar, reg.facePhoto)
          .input('faceEmbedding', sql.VarBinary(sql.MAX), embeddingBuf)
          .query(`INSERT INTO FaceData (userId, photoUri, faceEmbedding) VALUES (@userId, @photoUri, @faceEmbedding)`);
      } else {
        await pool.request()
          .input('userId', sql.Int, newUserId)
          .input('photoUri', sql.NVarChar, reg.facePhoto)
          .query(`INSERT INTO FaceData (userId, photoUri) VALUES (@userId, @photoUri)`);
      }
    }
    
    await pool.request().input('id', sql.Int, req.params.id).input('adminId', sql.Int, req.user.id)
      .query("UPDATE PendingRegistrations SET status = 'approved', reviewedBy = @adminId, reviewedAt = GETDATE() WHERE id = @id");
    
    res.json({ message: 'Duyệt tài khoản thành công' });
  } catch (e) {
    console.error(e);
    if (e.message.includes('UNIQUE KEY') || e.message.includes('duplicate key')) {
      res.status(400).json({ error: 'Số CCCD hoặc số điện thoại đã được đăng ký' });
    } else {
      res.status(500).json({ error: e.message });
    }
  }
});

app.post('/api/admin/pending-registrations/:id/reject', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { reason } = req.body;
    const pool = await getPool();
    await pool.request().input('id', sql.Int, req.params.id).input('adminId', sql.Int, req.user.id).input('reason', sql.NVarChar, reason)
      .query("UPDATE PendingRegistrations SET status = 'rejected', reviewedBy = @adminId, reviewedAt = GETDATE(), rejectionReason = @reason WHERE id = @id");
    res.json({ message: 'Từ chối tài khoản' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== PAYROLL ENGINE =====================
app.get('/api/admin/payroll', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { monthYear } = req.query;
    const pool = await getPool();
    const result = await pool.request().input('my', sql.NVarChar, monthYear)
      .query(`
        SELECT 
          p.id,
          p.userId,
          p.monthYear,
          p.totalHours,
          p.normalHours,
          p.otHours,
          p.nightHours,
          p.lateMinutes,
          p.earlyMinutes,
          p.baseSalary,
          p.otSalary,
          p.nightSalary,
          p.allowance AS bonus,
          p.penalty AS deduction,
          p.totalSalary,
          p.status,
          p.createdAt,
          u.fullName,
          u.userCode
        FROM Payroll p
        JOIN Users u ON p.userId = u.id
        WHERE p.monthYear = @my
        ORDER BY p.totalSalary DESC
      `);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/payroll/generate', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { monthYear } = req.body;
    const pool = await getPool();

    const parseMonthYear = (s) => {
      if (!s || typeof s !== 'string') return null;
      const parts = s.split('/');
      if (parts.length !== 2) return null;
      const month = parseInt(parts[0], 10);
      const year = parseInt(parts[1], 10);
      if (!month || !year || month < 1 || month > 12) return null;
      return { month, year };
    };

    const toVietnamKey = (d) => {
      const dt = new Date(d);
      if (Number.isNaN(dt.getTime())) return null;
      const vn = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
      const y = vn.getUTCFullYear();
      const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
      const day = String(vn.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    const vnMidnightUtc = (year, month, day) => new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - 7 * 60 * 60 * 1000);

    const vnDateTimeToUtc = (dateStr, timeStr) => {
      if (!dateStr || !timeStr) return null;
      const ds = String(dateStr).slice(0, 10);
      const [yS, mS, dS] = ds.split('-');
      const y = parseInt(yS, 10);
      const m = parseInt(mS, 10);
      const d = parseInt(dS, 10);
      let hh = 0;
      let mm = 0;
      let ss = 0;
      if (timeStr instanceof Date) {
        hh = timeStr.getUTCHours();
        mm = timeStr.getUTCMinutes();
        ss = timeStr.getUTCSeconds();
      } else {
        const ts = String(timeStr);
        const [hhS, mmS, ssS] = ts.split(':');
        hh = parseInt(hhS, 10) || 0;
        mm = parseInt(mmS, 10) || 0;
        ss = parseInt(ssS, 10) || 0;
      }
      if (!y || !m || !d) return null;
      return new Date(Date.UTC(y, m - 1, d, hh, mm, ss) - 7 * 60 * 60 * 1000);
    };

    const clampMinutes = (x) => Math.max(0, Math.min(24 * 60, x));
    const diffMinutes = (a, b) => clampMinutes(Math.round((b.getTime() - a.getTime()) / 60000));
    const intersectMinutes = (a1, a2, b1, b2) => {
      const s = Math.max(a1.getTime(), b1.getTime());
      const e = Math.min(a2.getTime(), b2.getTime());
      return s < e ? Math.round((e - s) / 60000) : 0;
    };
    const getNightMinutes = (start, end) => {
      if (end.getTime() <= start.getTime()) return 0;
      let total = 0;
      const startVnKey = toVietnamKey(start) || '';
      const endVnKey = toVietnamKey(end) || '';
      const keys = new Set([startVnKey, endVnKey]);
      for (const key of keys) {
        if (!key) continue;
        const [yS, mS, dS] = key.split('-');
        const y = parseInt(yS, 10);
        const m = parseInt(mS, 10);
        const d = parseInt(dS, 10);
        if (!y || !m || !d) continue;
        const nightStart = new Date(Date.UTC(y, m - 1, d, 22, 0, 0) - 7 * 60 * 60 * 1000);
        const nightEnd = new Date(Date.UTC(y, m - 1, d + 1, 6, 0, 0) - 7 * 60 * 60 * 1000);
        total += intersectMinutes(start, end, nightStart, nightEnd);
      }
      return clampMinutes(total);
    };

    const my = parseMonthYear(monthYear);
    if (!my) return res.status(400).json({ error: 'monthYear không hợp lệ. Dạng MM/YYYY' });

    const startUtc = vnMidnightUtc(my.year, my.month, 1);
    const nextMonth = my.month === 12 ? { year: my.year + 1, month: 1 } : { year: my.year, month: my.month + 1 };
    const endUtc = vnMidnightUtc(nextMonth.year, nextMonth.month, 1);
    const endUtcPlus1Day = new Date(endUtc.getTime() + 24 * 60 * 60 * 1000);

    const startDate = `${my.year}-${String(my.month).padStart(2, '0')}-01`;
    const endDate = `${nextMonth.year}-${String(nextMonth.month).padStart(2, '0')}-01`;

    const users = await pool.request().query("SELECT id, allowanceCoefficient FROM Users WHERE role = 'employee' AND status = 'approved' AND isActive = 1");

    for (const u of users.recordset) {
      const userId = u.id;

      const shiftsRes = await pool.request()
        .input('userId', sql.Int, userId)
        .input('startD', sql.Date, startDate)
        .input('endD', sql.Date, endDate)
        .query(`
          SELECT 
            s.id,
            s.shiftDate,
            s.startTime,
            s.endTime,
            s.isNightShift,
            s.isOvertime,
            s.targetId,
            t.ratePerHour,
            t.nightRateMultiplier,
            t.otRateMultiplier
          FROM Shifts s
          LEFT JOIN Targets t ON s.targetId = t.id
          WHERE s.userId = @userId
            AND s.shiftDate >= @startD
            AND s.shiftDate < @endD
          ORDER BY s.shiftDate ASC
        `);

      const checkinsRes = await pool.request()
        .input('userId', sql.Int, userId)
        .input('startUtc', sql.DateTime2, startUtc)
        .input('endUtc', sql.DateTime2, endUtcPlus1Day)
        .query(`
          SELECT id, targetId, shiftId, checkType, checkTime, faceVerified, isInsideGeofence
          FROM CheckIns
          WHERE userId = @userId
            AND faceVerified = 1
            AND checkTime >= @startUtc
            AND checkTime < @endUtc
          ORDER BY checkTime ASC
        `);

      const checkins = checkinsRes.recordset.map((c) => ({
        ...c,
        checkTime: new Date(c.checkTime),
      }));

      const shifts = shiftsRes.recordset;

      let totalMinutes = 0;
      let otMinutes = 0;
      let nightMinutes = 0;
      let lateMinutes = 0;
      let earlyMinutes = 0;
      let baseSalary = 0;
      let otSalary = 0;
      let nightSalary = 0;
      let penalty = 0;

      const addFromInterval = ({ start, end, rate, nightMul, otMul, scheduledStart, scheduledEnd }) => {
        if (!start || !end) return;
        if (end.getTime() <= start.getTime()) return;
        const workedMin = clampMinutes(Math.min(diffMinutes(start, end), 16 * 60));
        if (workedMin <= 0) return;

        const scheduledEndEffective = scheduledEnd ?? end;
        const scheduledStartEffective = scheduledStart ?? start;

        const otMin = clampMinutes(Math.max(0, Math.round((end.getTime() - scheduledEndEffective.getTime()) / 60000)));
        const nightMin = getNightMinutes(start, end);
        const lateMin = clampMinutes(Math.max(0, Math.round((start.getTime() - scheduledStartEffective.getTime()) / 60000)));
        const earlyMin = clampMinutes(Math.max(0, Math.round((scheduledEndEffective.getTime() - end.getTime()) / 60000)));

        totalMinutes += workedMin;
        otMinutes += otMin;
        nightMinutes += nightMin;
        lateMinutes += lateMin;
        earlyMinutes += earlyMin;

        const ratePerMinute = (rate || 0) / 60;
        baseSalary += workedMin * ratePerMinute;
        otSalary += otMin * ratePerMinute * Math.max(0, (otMul || 1) - 1);
        nightSalary += nightMin * ratePerMinute * Math.max(0, (nightMul || 1) - 1);
        penalty += (lateMin + earlyMin) * ratePerMinute;
      };

      if (shifts.length > 0) {
        for (const s of shifts) {
          if (!s.targetId || !s.ratePerHour) continue;

          const startAt = vnDateTimeToUtc(s.shiftDate, s.startTime);
          let endAt = vnDateTimeToUtc(s.shiftDate, s.endTime);
          if (!startAt || !endAt) continue;
          if (endAt.getTime() <= startAt.getTime()) endAt = new Date(endAt.getTime() + 24 * 60 * 60 * 1000);

          const windowStart = new Date(startAt.getTime() - 6 * 60 * 60 * 1000);
          const windowEnd = new Date(endAt.getTime() + 10 * 60 * 60 * 1000);

          const related = checkins.filter((c) => c.targetId === s.targetId && c.checkTime >= windowStart && c.checkTime <= windowEnd);
          const inC = related.find((c) => c.checkType === 'checkin');
          const outC = [...related].reverse().find((c) => c.checkType === 'checkout');
          if (!inC || !outC) continue;

          addFromInterval({
            start: inC.checkTime,
            end: outC.checkTime,
            rate: parseFloat(s.ratePerHour) || 0,
            nightMul: parseFloat(s.nightRateMultiplier) || 1.3,
            otMul: parseFloat(s.otRateMultiplier) || 1.5,
            scheduledStart: startAt,
            scheduledEnd: endAt,
          });
        }
      } else {
        const byDay = new Map();
        for (const c of checkins) {
          const key = toVietnamKey(c.checkTime);
          if (!key) continue;
          if (!byDay.has(key)) byDay.set(key, []);
          byDay.get(key).push(c);
        }
        for (const [_, list] of byDay) {
          const inC = list.find((c) => c.checkType === 'checkin');
          const outC = [...list].reverse().find((c) => c.checkType === 'checkout');
          if (!inC || !outC) continue;
          const target = await pool.request()
            .input('id', sql.Int, inC.targetId)
            .query('SELECT ratePerHour, nightRateMultiplier, otRateMultiplier FROM Targets WHERE id = @id');
          const t = target.recordset[0];
          addFromInterval({
            start: inC.checkTime,
            end: outC.checkTime,
            rate: parseFloat(t?.ratePerHour) || 0,
            nightMul: parseFloat(t?.nightRateMultiplier) || 1.3,
            otMul: parseFloat(t?.otRateMultiplier) || 1.5,
          });
        }
      }

      const totalHours = Math.round((totalMinutes / 60) * 100) / 100;
      const otHours = Math.round((otMinutes / 60) * 100) / 100;
      const normalHours = Math.max(0, Math.round(((totalMinutes - otMinutes) / 60) * 100) / 100);
      const nightHours = Math.round((nightMinutes / 60) * 100) / 100;

      const allowance = 0;
      const totalSalary = Math.max(0, baseSalary + otSalary + nightSalary + allowance - penalty);

      await pool.request()
        .input('userId', sql.Int, userId)
        .input('my', sql.NVarChar, monthYear)
        .query('DELETE FROM Payroll WHERE userId = @userId AND monthYear = @my');

      await pool.request()
        .input('userId', sql.Int, userId)
        .input('monthYear', sql.NVarChar, monthYear)
        .input('totalHours', sql.Decimal(8, 2), totalHours)
        .input('normalHours', sql.Decimal(8, 2), normalHours)
        .input('otHours', sql.Decimal(8, 2), otHours)
        .input('nightHours', sql.Decimal(8, 2), nightHours)
        .input('lateMinutes', sql.Int, lateMinutes)
        .input('earlyMinutes', sql.Int, earlyMinutes)
        .input('baseSalary', sql.Decimal(15, 2), baseSalary)
        .input('otSalary', sql.Decimal(15, 2), otSalary)
        .input('nightSalary', sql.Decimal(15, 2), nightSalary)
        .input('allowance', sql.Decimal(15, 2), allowance)
        .input('penalty', sql.Decimal(15, 2), penalty)
        .input('totalSalary', sql.Decimal(15, 2), totalSalary)
        .input('status', sql.NVarChar, 'calculated')
        .query(`
          INSERT INTO Payroll (
            userId, monthYear, totalHours, normalHours, otHours, nightHours, lateMinutes, earlyMinutes,
            baseSalary, otSalary, nightSalary, allowance, penalty, totalSalary, status
          )
          VALUES (
            @userId, @monthYear, @totalHours, @normalHours, @otHours, @nightHours, @lateMinutes, @earlyMinutes,
            @baseSalary, @otSalary, @nightSalary, @allowance, @penalty, @totalSalary, @status
          )
        `);
    }

    res.json({ message: 'Tính lương thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== INVENTORY =====================
app.get('/api/admin/inventory', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .query(`SELECT e.*, c.name as categoryName, u.fullName as assignedToName FROM Equipment e LEFT JOIN EquipmentCategories c ON e.categoryId = c.id LEFT JOIN EquipmentAssignments ea ON e.id = ea.equipmentId AND ea.status = 'active' LEFT JOIN Users u ON ea.userId = u.id ORDER BY e.id DESC`);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/inventory', authMiddleware, adminMiddleware, upload.single('image'), async (req, res) => {
  try {
    const { equipmentCode, name, categoryName, description, status, conditionNote } = req.body || {};
    const trimmedName = String(name || '').trim();
    if (!trimmedName) return res.status(400).json({ error: 'Thiếu tên thiết bị' });

    const pool = await getPool();
    let code = String(equipmentCode || '').trim();
    if (!code) {
      const cntRes = await pool.request().query('SELECT COUNT(*) as cnt FROM Equipment');
      const cnt = cntRes.recordset[0]?.cnt || 0;
      code = `TB${String(cnt + 1).padStart(3, '0')}`;
    }

    let categoryId = null;
    const catName = String(categoryName || '').trim();
    if (catName) {
      const catRes = await pool.request().input('name', sql.NVarChar, catName).query('SELECT TOP 1 id FROM EquipmentCategories WHERE name = @name');
      categoryId = catRes.recordset[0]?.id || null;
      if (!categoryId) {
        const ccRes = await pool.request().query('SELECT COUNT(*) as cnt FROM EquipmentCategories');
        const cc = ccRes.recordset[0]?.cnt || 0;
        const categoryCode = `CAT${String(cc + 1).padStart(3, '0')}`;
        const ins = await pool.request()
          .input('code', sql.NVarChar, categoryCode)
          .input('name', sql.NVarChar, catName)
          .query('INSERT INTO EquipmentCategories (categoryCode, name) OUTPUT INSERTED.id VALUES (@code, @name)');
        categoryId = ins.recordset[0]?.id || null;
      }
    }

    const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const finalStatus = String(status || 'available').trim() || 'available';

    const insertRes = await pool.request()
      .input('equipmentCode', sql.NVarChar, code)
      .input('categoryId', sql.Int, categoryId)
      .input('name', sql.NVarChar, trimmedName)
      .input('description', sql.NVarChar, description ? String(description) : null)
      .input('imageUrl', sql.NVarChar, imageUrl)
      .input('status', sql.NVarChar, finalStatus)
      .input('conditionNote', sql.NVarChar, conditionNote ? String(conditionNote) : null)
      .query(`
        INSERT INTO Equipment (equipmentCode, categoryId, name, description, imageUrl, status, conditionNote)
        OUTPUT INSERTED.id
        VALUES (@equipmentCode, @categoryId, @name, @description, @imageUrl, @status, @conditionNote)
      `);
    const id = insertRes.recordset[0]?.id;

    const rowRes = await pool.request()
      .input('id', sql.Int, id)
      .query(`SELECT e.*, c.name as categoryName, NULL as assignedToName FROM Equipment e LEFT JOIN EquipmentCategories c ON e.categoryId = c.id WHERE e.id = @id`);

    res.json(rowRes.recordset[0]);
  } catch (e) {
    console.error(e);
    if (String(e?.message || '').includes('UNIQUE') || String(e?.message || '').includes('duplicate')) {
      res.status(400).json({ error: 'Mã thiết bị hoặc nhóm thiết bị đã tồn tại' });
    } else {
      res.status(500).json({ error: e.message });
    }
  }
});

app.put('/api/admin/inventory/:id', authMiddleware, adminMiddleware, upload.single('image'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid equipment id' });

    const { equipmentCode, name, categoryName, description, status, conditionNote } = req.body || {};
    const pool = await getPool();
    const existing = await pool.request().input('id', sql.Int, id).query('SELECT TOP 1 * FROM Equipment WHERE id = @id');
    if (!existing.recordset[0]) return res.status(404).json({ error: 'Không tìm thấy thiết bị' });

    let categoryId = existing.recordset[0]?.categoryId || null;
    const catName = String(categoryName || '').trim();
    if (catName) {
      const catRes = await pool.request().input('name', sql.NVarChar, catName).query('SELECT TOP 1 id FROM EquipmentCategories WHERE name = @name');
      categoryId = catRes.recordset[0]?.id || null;
      if (!categoryId) {
        const ccRes = await pool.request().query('SELECT COUNT(*) as cnt FROM EquipmentCategories');
        const cc = ccRes.recordset[0]?.cnt || 0;
        const categoryCode = `CAT${String(cc + 1).padStart(3, '0')}`;
        const ins = await pool.request()
          .input('code', sql.NVarChar, categoryCode)
          .input('name', sql.NVarChar, catName)
          .query('INSERT INTO EquipmentCategories (categoryCode, name) OUTPUT INSERTED.id VALUES (@code, @name)');
        categoryId = ins.recordset[0]?.id || null;
      }
    }

    const newImageUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const finalName = name != null ? String(name).trim() : null;
    const finalCode = equipmentCode != null ? String(equipmentCode).trim() : null;
    const finalStatus = status != null ? String(status).trim() : null;

    await pool.request()
      .input('id', sql.Int, id)
      .input('equipmentCode', sql.NVarChar, finalCode)
      .input('categoryId', sql.Int, categoryId)
      .input('name', sql.NVarChar, finalName)
      .input('description', sql.NVarChar, description != null ? String(description) : null)
      .input('imageUrl', sql.NVarChar, newImageUrl)
      .input('status', sql.NVarChar, finalStatus)
      .input('conditionNote', sql.NVarChar, conditionNote != null ? String(conditionNote) : null)
      .query(`
        UPDATE Equipment
        SET
          equipmentCode = COALESCE(@equipmentCode, equipmentCode),
          categoryId = @categoryId,
          name = COALESCE(@name, name),
          description = @description,
          imageUrl = COALESCE(@imageUrl, imageUrl),
          status = COALESCE(@status, status),
          conditionNote = @conditionNote
        WHERE id = @id
      `);

    const rowRes = await pool.request()
      .input('id', sql.Int, id)
      .query(`SELECT e.*, c.name as categoryName, u.fullName as assignedToName FROM Equipment e LEFT JOIN EquipmentCategories c ON e.categoryId = c.id LEFT JOIN EquipmentAssignments ea ON e.id = ea.equipmentId AND ea.status = 'active' LEFT JOIN Users u ON ea.userId = u.id WHERE e.id = @id`);

    res.json(rowRes.recordset[0]);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/admin/inventory/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid equipment id' });

    const p = await getPool();
    const tx = new sql.Transaction(p);
    await tx.begin();
    try {
      const r = new sql.Request(tx);
      r.input('id', sql.Int, id);

      const existing = await r.query('SELECT TOP 1 imageUrl FROM Equipment WHERE id = @id');
      if (!existing.recordset[0]) {
        await tx.rollback();
        return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
      }

      const filePaths = [];
      const equipImg = existing.recordset[0]?.imageUrl;
      if (equipImg) filePaths.push(equipImg);

      const reportPhotos = await r.query("IF OBJECT_ID('dbo.EquipmentReport','U') IS NOT NULL SELECT photoUri FROM EquipmentReport WHERE equipmentId = @id ELSE SELECT CAST(NULL AS NVARCHAR(500)) AS photoUri WHERE 1=0");
      for (const row of reportPhotos.recordset) if (row.photoUri) filePaths.push(row.photoUri);
      const reportPhotos2 = await r.query("IF OBJECT_ID('dbo.EquipmentReports','U') IS NOT NULL SELECT photoUri FROM EquipmentReports WHERE equipmentId = @id ELSE SELECT CAST(NULL AS NVARCHAR(500)) AS photoUri WHERE 1=0");
      for (const row of reportPhotos2.recordset) if (row.photoUri) filePaths.push(row.photoUri);

      await r.query("IF OBJECT_ID('dbo.EquipmentAssignments','U') IS NOT NULL DELETE FROM EquipmentAssignments WHERE equipmentId = @id");
      await r.query("IF OBJECT_ID('dbo.EquipmentReport','U') IS NOT NULL DELETE FROM EquipmentReport WHERE equipmentId = @id");
      await r.query("IF OBJECT_ID('dbo.EquipmentReports','U') IS NOT NULL DELETE FROM EquipmentReports WHERE equipmentId = @id");
      await r.query('DELETE FROM Equipment WHERE id = @id');

      await tx.commit();

      const safeRel = (s) => {
        if (!s || typeof s !== 'string') return null;
        const trimmed = s.trim();
        if (!trimmed.startsWith('/uploads/')) return null;
        const basename = path.basename(trimmed);
        return basename ? path.join(uploadDir, basename) : null;
      };
      for (const rel of filePaths) {
        const abs = safeRel(rel);
        if (!abs) continue;
        try {
          if (fs.existsSync(abs)) fs.unlinkSync(abs);
        } catch {}
      }

      res.json({ message: 'Xóa thiết bị thành công' });
    } catch (e) {
      try { await tx.rollback(); } catch {}
      throw e;
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/inventory/:id/assign', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const equipmentId = parseInt(req.params.id, 10);
    const userId = parseInt(req.body?.userId, 10);
    if (isNaN(equipmentId)) return res.status(400).json({ error: 'Invalid equipment id' });
    if (isNaN(userId)) return res.status(400).json({ error: 'Invalid userId' });

    const p = await getPool();
    const tx = new sql.Transaction(p);
    await tx.begin();
    try {
      const r = new sql.Request(tx);
      r.input('equipmentId', sql.Int, equipmentId);
      r.input('userId', sql.Int, userId);

      const equipRes = await r.query('SELECT TOP 1 id, name FROM Equipment WHERE id = @equipmentId');
      const equip = equipRes.recordset[0];
      if (!equip) {
        await tx.rollback();
        return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
      }

      const userRes = await r.query("SELECT TOP 1 id, fullName, role, isActive, status FROM Users WHERE id = @userId");
      const u = userRes.recordset[0];
      if (!u || !u.isActive || u.status !== 'approved') {
        await tx.rollback();
        return res.status(400).json({ error: 'Nhân viên không hợp lệ hoặc chưa được duyệt' });
      }
      if (u.role === 'admin') {
        await tx.rollback();
        return res.status(400).json({ error: 'Không thể giao thiết bị cho admin' });
      }

      await r.query("UPDATE EquipmentAssignments SET status = 'inactive', returnedAt = GETDATE() WHERE equipmentId = @equipmentId AND status = 'active'");
      await r.query("INSERT INTO EquipmentAssignments (equipmentId, userId, assignedAt, status) VALUES (@equipmentId, @userId, GETDATE(), 'active')");
      await r.query("UPDATE Equipment SET status = 'assigned' WHERE id = @equipmentId");

      r.input('msg', sql.NVarChar, `${equip.name}`);
      await r.query(`
        INSERT INTO Notifications (title, message, type, userId)
        VALUES (N'Bạn được cấp thiết bị', @msg, 'equipment_assign', @userId)
      `);

      await tx.commit();
      res.json({ message: 'Giao thiết bị thành công' });
    } catch (e) {
      try { await tx.rollback(); } catch {}
      throw e;
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/inventory/:id/return', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const equipmentId = parseInt(req.params.id, 10);
    if (isNaN(equipmentId)) return res.status(400).json({ error: 'Invalid equipment id' });

    const p = await getPool();
    const tx = new sql.Transaction(p);
    await tx.begin();
    try {
      const r = new sql.Request(tx);
      r.input('equipmentId', sql.Int, equipmentId);

      const equipRes = await r.query('SELECT TOP 1 id, name FROM Equipment WHERE id = @equipmentId');
      const equip = equipRes.recordset[0];
      if (!equip) {
        await tx.rollback();
        return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
      }

      const activeRes = await r.query("SELECT TOP 1 userId FROM EquipmentAssignments WHERE equipmentId = @equipmentId AND status = 'active' ORDER BY assignedAt DESC");
      const assignedUserId = activeRes.recordset[0]?.userId || null;

      await r.query("UPDATE EquipmentAssignments SET status = 'inactive', returnedAt = GETDATE() WHERE equipmentId = @equipmentId AND status = 'active'");
      await r.query("UPDATE Equipment SET status = 'available' WHERE id = @equipmentId");

      if (assignedUserId) {
        const rr = new sql.Request(tx);
        rr.input('userId', sql.Int, assignedUserId);
        rr.input('msg', sql.NVarChar, `${equip.name}`);
        await rr.query(`
          INSERT INTO Notifications (title, message, type, userId)
          VALUES (N'Thiết bị đã được thu hồi', @msg, 'equipment_return', @userId)
        `);
      }

      await tx.commit();
      res.json({ message: 'Thu hồi thiết bị thành công' });
    } catch (e) {
      try { await tx.rollback(); } catch {}
      throw e;
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== STATS =====================
app.get('/api/admin/dashboard', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const users = await pool.request().query("SELECT COUNT(*) as total FROM Users WHERE role = 'employee'");
    const targets = await pool.request().query("SELECT COUNT(*) as total FROM Targets WHERE status = 'active'");
    const checkinsToday = await pool.request().query("SELECT COUNT(*) as total FROM CheckIns WHERE CAST(checkTime AS DATE) = CAST(GETDATE() AS DATE)");
    const pendingReqs = await pool.request().query("SELECT COUNT(*) as total FROM PendingRegistrations WHERE status = 'pending'");
    res.json({
      totalEmployees: users.recordset[0].total,
      totalTargets: targets.recordset[0].total,
      checkinsToday: checkinsToday.recordset[0].total,
      pendingRegistrations: pendingReqs.recordset[0].total,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== EQUIPMENT REPORTS =====================
app.get('/api/admin/equipment-reports', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT er.*, u.fullName as userName, u.phone as userPhone 
      FROM EquipmentReport er 
      JOIN Users u ON er.userId = u.id 
      ORDER BY er.createdAt DESC
    `);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/equipment-reports/:id/approve', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    // Lấy thông tin báo cáo để gửi notification cho nhân viên
    const reportResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM EquipmentReport WHERE id = @id');
    const report = reportResult.recordset[0];

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('adminId', sql.Int, req.user.id)
      .query(`UPDATE EquipmentReport SET status = 'approved', reviewedBy = @adminId, reviewedAt = GETDATE() WHERE id = @id`);

    // Gửi notification cho nhân viên
    if (report?.userId) {
      const typeLabel = report.reportType === 'damage' ? 'hư hỏng' : 'mất mát';
      await pool.request()
        .input('userId', sql.Int, report.userId)
        .input('title', sql.NVarChar, 'Báo cáo thiết bị đã được tiếp nhận')
        .input('msg', sql.NVarChar, `Báo cáo ${typeLabel} thiết bị "${report.equipmentName}" đã được admin xác nhận.`)
        .input('type', sql.NVarChar, 'equipment_report')
        .query(`INSERT INTO Notifications (userId, title, message, type, isRead) VALUES (@userId, @title, @msg, @type, 0)`);
    }

    res.json({ message: 'Duyệt báo cáo thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/equipment-reports/:id/reject', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { reason } = req.body;
    const pool = await getPool();
    const reportResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM EquipmentReport WHERE id = @id');
    const report = reportResult.recordset[0];

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('adminId', sql.Int, req.user.id)
      .query(`UPDATE EquipmentReport SET status = 'rejected', reviewedBy = @adminId, reviewedAt = GETDATE() WHERE id = @id`);

    // Gửi notification cho nhân viên
    if (report?.userId) {
      const typeLabel = report.reportType === 'damage' ? 'hư hỏng' : 'mất mát';
      const reasonText = reason ? ` Lý do: ${reason}` : '';
      await pool.request()
        .input('userId', sql.Int, report.userId)
        .input('title', sql.NVarChar, 'Báo cáo thiết bị bị từ chối')
        .input('msg', sql.NVarChar, `Báo cáo ${typeLabel} thiết bị "${report.equipmentName}" đã bị từ chối.${reasonText}`)
        .input('type', sql.NVarChar, 'equipment_report')
        .query(`INSERT INTO Notifications (userId, title, message, type, isRead) VALUES (@userId, @title, @msg, @type, 0)`);
    }

    res.json({ message: 'Từ chối báo cáo thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== USER MANAGEMENT =====================
app.delete('/api/users/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const userId = parseInt(req.params.id, 10);
    if (isNaN(userId)) return res.status(400).json({ error: 'Invalid user id' });
    if (userId === req.user.id) return res.status(400).json({ error: 'Không thể xóa chính tài khoản admin đang đăng nhập' });

    const p = await getPool();
    const tx = new sql.Transaction(p);
    await tx.begin();
    try {
      const r = new sql.Request(tx);
      r.input('id', sql.Int, userId);

      const userRow = await r.query('SELECT TOP 1 role, idCardFrontImage, idCardBackImage, avatar FROM Users WHERE id = @id');
      const role = userRow.recordset[0]?.role;
      if (role === 'admin') {
        await tx.rollback();
        return res.status(400).json({ error: 'Không thể xóa tài khoản admin' });
      }

      const filePaths = [];
      const faceFiles = await r.query('SELECT photoUri FROM FaceData WHERE userId = @id');
      for (const row of faceFiles.recordset) if (row.photoUri) filePaths.push(row.photoUri);
      const checkinFiles = await r.query('SELECT photoUri FROM CheckIns WHERE userId = @id');
      for (const row of checkinFiles.recordset) if (row.photoUri) filePaths.push(row.photoUri);
      const equipFiles = await r.query("IF OBJECT_ID('dbo.EquipmentReport','U') IS NOT NULL SELECT photoUri FROM EquipmentReport WHERE userId = @id ELSE SELECT CAST(NULL AS NVARCHAR(500)) AS photoUri WHERE 1=0");
      for (const row of equipFiles.recordset) if (row.photoUri) filePaths.push(row.photoUri);

      const u = userRow.recordset[0];
      if (u?.idCardFrontImage) filePaths.push(u.idCardFrontImage);
      if (u?.idCardBackImage) filePaths.push(u.idCardBackImage);
      if (u?.avatar) filePaths.push(u.avatar);

      await r.query(`
        IF OBJECT_ID('dbo.TargetAssignments','U') IS NOT NULL
        BEGIN
          DECLARE @sql NVARCHAR(MAX);
          IF COL_LENGTH('dbo.TargetAssignments','assignedBy') IS NULL
            SET @sql = N'DELETE FROM TargetAssignments WHERE userId = @id';
          ELSE
            SET @sql = N'DELETE FROM TargetAssignments WHERE userId = @id OR assignedBy = @id';
          EXEC sp_executesql @sql, N'@id INT', @id = @id;
        END
      `);
      await r.query("IF OBJECT_ID('dbo.LocationTracking','U') IS NOT NULL DELETE FROM LocationTracking WHERE userId = @id");
      await r.query("IF OBJECT_ID('dbo.Notifications','U') IS NOT NULL DELETE FROM Notifications WHERE userId = @id");
      await r.query("IF OBJECT_ID('dbo.Requests','U') IS NOT NULL DELETE FROM Requests WHERE userId = @id OR approvedBy = @id");
      await r.query("IF OBJECT_ID('dbo.PendingRegistrations','U') IS NOT NULL UPDATE PendingRegistrations SET reviewedBy = NULL WHERE reviewedBy = @id");
      await r.query("IF OBJECT_ID('dbo.Payroll','U') IS NOT NULL DELETE FROM Payroll WHERE userId = @id");
      await r.query(`
        IF OBJECT_ID('dbo.EquipmentAssignments','U') IS NOT NULL
        BEGIN
          DECLARE @sql NVARCHAR(MAX);
          IF COL_LENGTH('dbo.EquipmentAssignments','assignedBy') IS NULL
            SET @sql = N'DELETE FROM EquipmentAssignments WHERE userId = @id';
          ELSE
            SET @sql = N'DELETE FROM EquipmentAssignments WHERE userId = @id OR assignedBy = @id';
          EXEC sp_executesql @sql, N'@id INT', @id = @id;
        END
      `);
      await r.query(`
        IF OBJECT_ID('dbo.EquipmentReport','U') IS NOT NULL
        BEGIN
          DECLARE @sql NVARCHAR(MAX);
          IF COL_LENGTH('dbo.EquipmentReport','reviewedBy') IS NULL
            SET @sql = N'DELETE FROM EquipmentReport WHERE userId = @id';
          ELSE
            SET @sql = N'DELETE FROM EquipmentReport WHERE userId = @id OR reviewedBy = @id';
          EXEC sp_executesql @sql, N'@id INT', @id = @id;
        END
      `);
      await r.query(`
        IF OBJECT_ID('dbo.EquipmentReports','U') IS NOT NULL
        BEGIN
          DECLARE @sql NVARCHAR(MAX);
          IF COL_LENGTH('dbo.EquipmentReports','handledBy') IS NULL
            SET @sql = N'DELETE FROM EquipmentReports WHERE userId = @id';
          ELSE
            SET @sql = N'DELETE FROM EquipmentReports WHERE userId = @id OR handledBy = @id';
          EXEC sp_executesql @sql, N'@id INT', @id = @id;
        END
      `);
      await r.query("IF OBJECT_ID('dbo.CheckIns','U') IS NOT NULL DELETE FROM CheckIns WHERE userId = @id");
      await r.query("IF OBJECT_ID('dbo.Shifts','U') IS NOT NULL DELETE FROM Shifts WHERE userId = @id");
      await r.query("IF OBJECT_ID('dbo.FaceData','U') IS NOT NULL DELETE FROM FaceData WHERE userId = @id");
      await r.query("IF OBJECT_ID('dbo.Users','U') IS NOT NULL DELETE FROM Users WHERE id = @id");

      await tx.commit();

      const safeRel = (s) => {
        if (!s || typeof s !== 'string') return null;
        const trimmed = s.trim();
        if (!trimmed.startsWith('/uploads/')) return null;
        const basename = path.basename(trimmed);
        return basename ? path.join(uploadDir, basename) : null;
      };
      for (const rel of filePaths) {
        const abs = safeRel(rel);
        if (!abs) continue;
        try {
          if (fs.existsSync(abs)) fs.unlinkSync(abs);
        } catch {}
      }

      res.json({ message: 'Xóa tài khoản thành công' });
    } catch (e) {
      try { await tx.rollback(); } catch {}
      throw e;
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/users/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { fullName, phone, email, idCard, role, title, team, joinDate } = req.body;
    const pool = await getPool();
    const emailVal = email != null && String(email).trim() !== ''
      ? normalizeEmail(email)
      : null;
    if (emailVal && !isValidEmail(emailVal)) {
      return res.status(400).json({ error: 'Email không hợp lệ' });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('fullName', sql.NVarChar, fullName)
      .input('phone', sql.NVarChar, phone)
      .input('email', sql.NVarChar, emailVal)
      .input('idCard', sql.NVarChar, idCard)
      .input('role', sql.NVarChar, role)
      .input('title', sql.NVarChar, title)
      .input('team', sql.NVarChar, team || null)
      .input('joinDate', sql.NVarChar, joinDate)
      .query(`UPDATE Users 
               SET fullName = ISNULL(@fullName, fullName), 
                   phone = ISNULL(@phone, phone), 
                   email = CASE WHEN @email IS NOT NULL THEN @email ELSE email END,
                   idCard = ISNULL(@idCard, idCard), 
                   role = ISNULL(@role, role), 
                   title = ISNULL(@title, title), 
                   team = ISNULL(@team, team),
                   joinDate = ISNULL(@joinDate, joinDate)
               WHERE id = @id`);
    
    res.json({ message: 'Cập nhật thông tin nhân viên thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== ADMIN SHIFTS =====================
app.get('/api/admin/shifts', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const { date, targetId } = req.query;
    let query = `SELECT s.*, u.fullName, u.userCode, t.name as targetName 
                 FROM Shifts s 
                 LEFT JOIN Users u ON s.userId = u.id 
                 LEFT JOIN Targets t ON s.targetId = t.id 
                 WHERE 1=1`;
    const request = pool.request();
    
    if (date) {
      query += ` AND s.shiftDate = @date`;
      request.input('date', sql.Date, date);
    }
    if (targetId) {
      query += ` AND s.targetId = @targetId`;
      request.input('targetId', sql.Int, targetId);
    }
    
    query += ` ORDER BY s.shiftDate DESC, s.startTime`;
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/shifts', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const { name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, status } = req.body;
    const pool = await getPool();
    const codeResult = await pool.request().query("SELECT COUNT(*) as cnt FROM Shifts");
    const count = codeResult.recordset[0].cnt;
    const shiftCode = `CA${String(count + 1).padStart(3, '0')}`;
    
    const formatTime = (timeStr) => {
      if (!timeStr) return null;
      const parts = timeStr.split(':');
      if (parts.length >= 2) {
        return `${parts[0]}:${parts[1]}`;
      }
      return timeStr;
    };

    const formattedStartTime = formatTime(startTime);
    const formattedEndTime = formatTime(endTime);

    await pool.request()
      .input('code', sql.NVarChar, shiftCode)
      .input('name', sql.NVarChar, name)
      .input('startTime', sql.NVarChar, formattedStartTime)
      .input('endTime', sql.NVarChar, formattedEndTime)
      .input('isNight', sql.Bit, isNightShift || 0)
      .input('isOT', sql.Bit, isOvertime || 0)
      .input('targetId', sql.Int, targetId || null)
      .input('userId', sql.Int, userId || null)
      .input('shiftDate', sql.Date, shiftDate)
      .input('status', sql.NVarChar, status === 'confirmed' ? 'confirmed' : 'scheduled')
      .query(`INSERT INTO Shifts (shiftCode, name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, status)
               VALUES (@code, @name, CAST(@startTime AS TIME), CAST(@endTime AS TIME), @isNight, @isOT, @targetId, @userId, @shiftDate, @status)`);
    
    if (userId) {
      await pool.request()
        .input('title', sql.NVarChar, 'Ca làm mới')
        .input('msg', sql.NVarChar, `Bạn được phân ca ${name} vào ngày ${shiftDate}`)
        .input('type', sql.NVarChar, 'shift')
        .input('userId', sql.Int, userId)
        .query(`INSERT INTO Notifications (title, message, type, userId) VALUES (@title, @msg, @type, @userId)`);
    }
    
    res.json({ message: 'Tạo ca làm thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/admin/shifts/:id', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const { name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, status } = req.body;
    const pool = await getPool();
    
    const formatTime = (timeStr) => {
      if (!timeStr) return null;
      const parts = timeStr.split(':');
      if (parts.length >= 2) {
        return `${parts[0]}:${parts[1]}`;
      }
      return timeStr;
    };

    const formattedStartTime = startTime ? formatTime(startTime) : null;
    const formattedEndTime = endTime ? formatTime(endTime) : null;

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('name', sql.NVarChar, name || null)
      .input('startTime', sql.NVarChar, formattedStartTime)
      .input('endTime', sql.NVarChar, formattedEndTime)
      .input('isNight', sql.Bit, isNightShift !== undefined ? isNightShift : null)
      .input('isOT', sql.Bit, isOvertime !== undefined ? isOvertime : null)
      .input('targetId', sql.Int, targetId || null)
      .input('userId', sql.Int, userId || null)
      .input('shiftDate', sql.Date, shiftDate || null)
      .input('status', sql.NVarChar, status || null)
      .query(`UPDATE Shifts 
               SET name = ISNULL(@name, name), 
                   startTime = ISNULL(CAST(@startTime AS TIME), startTime), 
                   endTime = ISNULL(CAST(@endTime AS TIME), endTime), 
                   isNightShift = ISNULL(@isNight, isNightShift), 
                   isOvertime = ISNULL(@isOT, isOvertime), 
                   targetId = ISNULL(@targetId, targetId), 
                   userId = ISNULL(@userId, userId), 
                   shiftDate = ISNULL(@shiftDate, shiftDate), 
                   status = ISNULL(@status, status)
               WHERE id = @id`);
    res.json({ message: 'Cập nhật ca làm thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/admin/shifts/:id', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request().input('id', sql.Int, req.params.id).query('DELETE FROM Shifts WHERE id = @id');
    res.json({ message: 'Xóa ca làm thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== TARGETS CRUD (CHỈ CÓ 1 BỘ!) =====================
app.get('/api/targets', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query('SELECT * FROM Targets WHERE status = \'active\' ORDER BY id ASC');
    const targets = result.recordset.map((t) => ({
      id: t.id,
      targetCode: t.targetCode,
      name: t.name,
      address: t.address || `${t.latitude}, ${t.longitude}`,
      lat: parseFloat(t.latitude),
      lng: parseFloat(t.longitude),
      radius: t.radiusMeters || 50,
      ratePerHour: parseFloat(t.ratePerHour),
    }));
    console.log("📊 Trả về targets:", targets);
    res.json(targets);
  } catch (e) {
    console.error("❌ Lỗi get targets:", e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/targets', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { name, address, latitude, longitude, radiusMeters, ratePerHour } = req.body;
    const pool = await getPool();
    
    const codeResult = await pool.request().query("SELECT ISNULL(MAX(id), 0) as maxId FROM Targets");
    const maxId = codeResult.recordset[0].maxId;
    const targetCode = `MT${String(maxId + 1).padStart(3, '0')}`;
    
    const validLat = (typeof latitude === 'string' ? parseFloat(latitude) : latitude) ?? 21.0285;
    const validLng = (typeof longitude === 'string' ? parseFloat(longitude) : longitude) ?? 105.8542;
    const validRadius = (typeof radiusMeters === 'string' ? parseInt(radiusMeters, 10) : radiusMeters) ?? 50;
    const validRate = (typeof ratePerHour === 'string' ? parseFloat(ratePerHour) : ratePerHour) ?? 25000;
    
    console.log("📝 Đang insert target:", { targetCode, name, address, validLat, validLng, validRadius, validRate });
    
    await pool.request()
      .input('code', sql.NVarChar, targetCode)
      .input('name', sql.NVarChar, name)
      .input('address', sql.NVarChar, address || null)
      .input('lat', sql.Decimal(10,7), validLat)
      .input('lng', sql.Decimal(10,7), validLng)
      .input('radius', sql.Int, validRadius)
      .input('rate', sql.Decimal(12,2), validRate)
      .query(`INSERT INTO Targets (targetCode, name, address, latitude, longitude, radiusMeters, ratePerHour, status)
               VALUES (@code, @name, @address, @lat, @lng, @radius, @rate, 'active')`);
    
    console.log("✅ Insert target thành công!");
    res.json({ message: 'Tạo mục tiêu thành công', targetCode });
  } catch (e) {
    console.error("❌ Lỗi insert target:", e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/targets/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { name, address, latitude, longitude, radiusMeters, ratePerHour } = req.body;
    const pool = await getPool();
    
    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) {
      return res.status(400).json({ error: 'Invalid target id' });
    }
    
    const checkResult = await pool.request()
      .input('id', sql.Int, targetId)
      .query('SELECT id FROM Targets WHERE id = @id');
    
    if (!checkResult.recordset[0]) {
      return res.status(404).json({ error: 'Không tìm thấy mục tiêu' });
    }
    
    await pool.request()
      .input('id', sql.Int, targetId)
      .input('name', sql.NVarChar, name || null)
      .input('address', sql.NVarChar, address || null)
      .input('lat', sql.Decimal(10,7), latitude ? parseFloat(latitude) : null)
      .input('lng', sql.Decimal(10,7), longitude ? parseFloat(longitude) : null)
      .input('radius', sql.Int, radiusMeters ? parseInt(radiusMeters) : null)
      .input('rate', sql.Decimal(12,2), ratePerHour ? parseFloat(ratePerHour) : null)
      .query(`UPDATE Targets 
               SET name = ISNULL(@name, name), 
                   address = ISNULL(@address, address), 
                   latitude = ISNULL(@lat, latitude), 
                   longitude = ISNULL(@lng, longitude), 
                   radiusMeters = ISNULL(@radius, radiusMeters), 
                   ratePerHour = ISNULL(@rate, ratePerHour)
               WHERE id = @id`);
    
    res.json({ message: 'Cập nhật mục tiêu thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/targets/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) {
      return res.status(400).json({ error: 'Invalid target id' });
    }
    
    const checkResult = await pool.request()
      .input('id', sql.Int, targetId)
      .query('SELECT id FROM Targets WHERE id = @id');
    
    if (!checkResult.recordset[0]) {
      return res.status(404).json({ error: 'Không tìm thấy mục tiêu' });
    }
    
    await pool.request().input('targetId', sql.Int, targetId).query('DELETE FROM TargetAssignments WHERE targetId = @targetId');
    await pool.request().input('targetId', sql.Int, targetId).query('DELETE FROM Shifts WHERE targetId = @targetId');
    await pool.request().input('targetId', sql.Int, targetId).query('DELETE FROM CheckIns WHERE targetId = @targetId');
    await pool.request().input('id', sql.Int, targetId).query('DELETE FROM Targets WHERE id = @id');
    
    res.json({ message: 'Xóa mục tiêu thành công', deleted: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/assignments', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT a.userId, t.id AS targetId
      FROM TargetAssignments a
      JOIN Targets t ON a.targetId = t.id
      WHERE a.status = 'active'
    `);
    const assignments = {};
    for (const row of result.recordset) {
      assignments[String(row.userId)] = row.targetId;
    }
    res.json({ assignments });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/assignments/me', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().input('userId', sql.Int, req.user.id).query(`
      SELECT TOP 1 t.id, t.targetCode, t.name, t.address, t.latitude, t.longitude, t.radiusMeters, t.ratePerHour
      FROM TargetAssignments a
      JOIN Targets t ON a.targetId = t.id
      WHERE a.userId = @userId AND a.status = 'active'
      ORDER BY a.assignedAt DESC
    `);
    const row = result.recordset[0];
    if (!row) return res.json({ assignedTargetId: null });
    res.json({
      assignedTargetId: row.id,
      target: {
        id: row.id,
        targetCode: row.targetCode,
        name: row.name,
        address: row.address || `${row.latitude}, ${row.longitude}`,
        lat: parseFloat(row.latitude),
        lng: parseFloat(row.longitude),
        radius: row.radiusMeters || 50,
        ratePerHour: parseFloat(row.ratePerHour),
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/assignments', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    console.log("📥 POST /api/assignments req.body:", req.body);
    const { userId, targetId } = req.body;
    console.log("🔍 Parsed: userId =", userId, "(type:", typeof userId, "), targetId =", targetId, "(type:", typeof targetId, ")");
    if (!userId || !targetId) return res.status(400).json({ error: 'Missing userId or targetId' });
    const pool = await getPool();
    const targetResult = await pool.request()
      .input('id', sql.Int, targetId)
      .query('SELECT id, targetCode, name, address, latitude, longitude, radiusMeters FROM Targets WHERE id = @id');
    console.log("🎯 Target query result:", targetResult.recordset);
    const target = targetResult.recordset[0];
    if (!target) return res.status(404).json({ error: 'Target not found' });
    
    await pool.request()
      .input('userId', sql.Int, userId)
      .query("UPDATE TargetAssignments SET status = 'inactive', revokedAt = GETDATE() WHERE userId = @userId AND status = 'active'");
    
    await pool.request()
      .input('userId', sql.Int, userId)
      .input('targetId', sql.Int, target.id)
      .input('assignedBy', sql.Int, req.user.id)
      .query(`
        DECLARE @sql NVARCHAR(MAX);
        IF COL_LENGTH('dbo.TargetAssignments','assignedBy') IS NULL
          SET @sql = N'INSERT INTO TargetAssignments (userId, targetId, status) VALUES (@userId, @targetId, ''active'')';
        ELSE
          SET @sql = N'INSERT INTO TargetAssignments (userId, targetId, status, assignedBy) VALUES (@userId, @targetId, ''active'', @assignedBy)';
        EXEC sp_executesql @sql, N'@userId INT, @targetId INT, @assignedBy INT', @userId = @userId, @targetId = @targetId, @assignedBy = @assignedBy;
      `);
    
    await pool.request()
      .input('title', sql.NVarChar, 'Bạn được điều động đến mục tiêu mới')
      .input('msg', sql.NVarChar, `${target.name} · ${target.address || ''}\nTọa độ: ${parseFloat(target.latitude).toFixed(6)}, ${parseFloat(target.longitude).toFixed(6)} · bán kính ${target.radiusMeters || 50}m`)
      .input('type', sql.NVarChar, 'dispatch')
      .input('userId', sql.Int, userId)
      .query('INSERT INTO Notifications (title, message, type, userId) VALUES (@title, @msg, @type, @userId)');
    
    res.json({ message: 'Điều động thành công', assignedTargetId: target.id });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/assignments/:userId/revoke', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request()
      .input('userId', sql.Int, req.params.userId)
      .query("UPDATE TargetAssignments SET status = 'inactive', revokedAt = GETDATE() WHERE userId = @userId AND status = 'active'");
    res.json({ message: 'Hủy điều động thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`BaoVe360 Backend running on port ${PORT}`);
  console.log(`API Base: http://localhost:${PORT}/api`);
  console.log(`Để kết nối từ điện thoại, dùng IP máy tính của bạn!`);
});
