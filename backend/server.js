const express = require('express');
const cors = require('cors');
const sql = require('mssql');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { Server } = require('socket.io');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const {
  normalizeEmail: normalizeEmailUtil,
  isValidEmail: isValidEmailUtil,
} = require('./utils/email');

const {
  parseEmbeddingPayload,
  serializeEmbedding,
  verifyFaceEmbedding,
} = require('./utils/faceEmbedding');
const {
  analyzeFacePhoto,
  computeEmbeddingFromPhoto,
  bufferFromPhotoInput,
} = require('./utils/faceRecognition');
const { analyzeAntiSpoof } = require('./utils/geminiAntiSpoof');
const { buildVerificationResult } = require('./utils/attendanceVerification');
const { addWatermark } = require('./utils/watermark');
function normalizeEmail(email) {
  return normalizeEmailUtil(email);
}

function isValidEmail(email) {
  return isValidEmailUtil(email);
}

/** Giới hạn thử quên mật khẩu sai — key: số điện thoại */
const forgotPasswordAttempts = new Map();
const FORGOT_PW_MAX_ATTEMPTS = 5;
const FORGOT_PW_LOCK_MS = 15 * 60 * 1000;

function assertForgotPasswordAllowed(phone) {
  const key = normalizePhone(phone);
  const entry = forgotPasswordAttempts.get(key);
  if (entry?.lockUntil && Date.now() < entry.lockUntil) {
    const mins = Math.ceil((entry.lockUntil - Date.now()) / 60000);
    const err = new Error(`Thử quá nhiều lần. Vui lòng thử lại sau ${mins} phút hoặc liên hệ quản trị viên.`);
    err.statusCode = 429;
    throw err;
  }
}

function recordForgotPasswordFailure(phone) {
  const key = normalizePhone(phone);
  const entry = forgotPasswordAttempts.get(key) || { count: 0, lockUntil: 0 };
  entry.count += 1;
  if (entry.count >= FORGOT_PW_MAX_ATTEMPTS) {
    entry.lockUntil = Date.now() + FORGOT_PW_LOCK_MS;
    entry.count = 0;
  }
  forgotPasswordAttempts.set(key, entry);
}

function clearForgotPasswordAttempts(phone) {
  forgotPasswordAttempts.delete(normalizePhone(phone));
}

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'baove360-secret-key-2026';

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

function normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '').replace(/^84/, '0');
}

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

function toUploadRelativePath(filePath) {
  if (!filePath) return null;
  const basename = path.basename(String(filePath));
  return basename ? `/uploads/${basename}` : null;
}

function resolveUploadAbsolutePath(filePath) {
  if (!filePath) return null;
  const trimmed = String(filePath).trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/uploads/')) {
    const basename = path.basename(trimmed);
    return basename ? path.join(uploadDir, basename) : null;
  }

  if (path.isAbsolute(trimmed)) {
    return trimmed;
  }

  return null;
}

function safeDeleteUploadFile(filePath) {
  const absPath = resolveUploadAbsolutePath(filePath);
  if (!absPath) return;
  try {
    if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
  } catch {}
}

function saveBase64UploadPhoto(photoUri, userId, prefix = 'checkin') {
  if (!photoUri || !String(photoUri).startsWith('data:image')) {
    return {
      relativePath: photoUri || null,
      absolutePath: resolveUploadAbsolutePath(photoUri),
    };
  }

  const matches = String(photoUri).match(/^data:image\/([A-Za-z0-9.+-]+);base64,(.+)$/);
  if (!matches) {
    return {
      relativePath: photoUri,
      absolutePath: resolveUploadAbsolutePath(photoUri),
    };
  }

  const rawExt = matches[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt.replace(/[^a-z0-9]+/g, '') || 'jpg';
  const filename = `${prefix}_${Date.now()}_${userId}.${ext}`;
  const absolutePath = path.join(uploadDir, filename);
  fs.writeFileSync(absolutePath, Buffer.from(matches[2], 'base64'));

  return {
    relativePath: `/uploads/${filename}`,
    absolutePath,
  };
}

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
  .then(async () => {
    console.log("✅ Connected to SQL Server");
    // Cập nhật các mẫu ca làm để đảm bảo đúng giờ
    try {
      const pool = await getPool();
      await pool.request().query(`
        MERGE INTO ShiftTemplates AS target
        USING (VALUES 
          (1, N'Ca sáng', '06:00:00', '14:00:00', 0),
          (2, N'Ca chiều', '14:00:00', '22:00:00', 0),
          (3, N'Ca đêm', '22:00:00', '06:00:00', 1)
        ) AS source (id, name, startTime, endTime, isNightShift)
        ON target.id = source.id
        WHEN MATCHED THEN
          UPDATE SET 
            name = source.name,
            startTime = source.startTime,
            endTime = source.endTime,
            isNightShift = source.isNightShift
        WHEN NOT MATCHED THEN
          INSERT (name, startTime, endTime, isNightShift)
          VALUES (source.name, source.startTime, source.endTime, source.isNightShift);
      `);
      console.log("✅ Shift templates updated to correct times");
    } catch (e) {
      console.error("❌ Error updating shift templates:", e);
    }
  })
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
        assignedAt DATETIMEOFFSET DEFAULT SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'),
        revokedAt DATETIMEOFFSET NULL,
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
        ALTER TABLE TargetAssignments ADD assignedAt DATETIMEOFFSET NULL;
      IF COL_LENGTH('dbo.TargetAssignments','revokedAt') IS NULL
        ALTER TABLE TargetAssignments ADD revokedAt DATETIMEOFFSET NULL;
    END
  `);
}

async function ensureSystemConfigTable() {
  const p = await getPool();
  await p.request().query(`
    IF OBJECT_ID('dbo.SystemConfig', 'U') IS NULL
    BEGIN
      CREATE TABLE SystemConfig (
        id INT IDENTITY(1,1) PRIMARY KEY,
        configKey NVARCHAR(100) UNIQUE NOT NULL,
        configValue NVARCHAR(500) NOT NULL,
        description NVARCHAR(500) NULL,
        updatedAt DATETIME2 DEFAULT GETDATE()
      );
      
      INSERT INTO SystemConfig (configKey, configValue, description) VALUES 
      ('basicSalaryFixed', '6000000.00', 'Lương cứng cơ bản'),
      ('standardWorkDays', '26', 'Số công chuẩn/tháng'),
      ('allowedLeaveDays', '4', 'Số ngày nghỉ phép được phép'),
      ('allowanceAmount', '1200000.00', 'Phụ cấp thông thường'),
      ('nightShiftAllowanceAmount', '2000000.00', 'Phụ cấp ca đêm'),
      ('attendanceBonusAmount', '200000.00', 'Thưởng chuyên cần'),
      ('overtimeRatePerHour', '25000.00', 'Đơn giá tăng ca/giờ');
    END
  `);
}

async function getSystemConfig() {
  const p = await getPool();
  const result = await p.request().query('SELECT configKey, configValue FROM SystemConfig');
  const config = {};
  for (const row of result.recordset) {
    config[row.configKey] = row.configValue;
  }
  return config;
}

async function ensureShiftTemplatesTable() {
  const p = await getPool();
  await p.request().query(`
    IF OBJECT_ID('dbo.ShiftTemplates', 'U') IS NULL
    BEGIN
      CREATE TABLE ShiftTemplates (
        id INT IDENTITY(1,1) PRIMARY KEY,
        name NVARCHAR(100) NOT NULL,
        startTime TIME NOT NULL,
        endTime TIME NOT NULL,
        isNightShift BIT DEFAULT 0,
        isActive BIT DEFAULT 1,
        createdAt DATETIME2 DEFAULT GETDATE()
      );
      
      INSERT INTO ShiftTemplates (name, startTime, endTime, isNightShift) VALUES 
      (N'Ca sáng', '06:00:00', '14:00:00', 0),
      (N'Ca chiều', '14:00:00', '22:00:00', 0),
      (N'Ca đêm', '22:00:00', '06:00:00', 1);
    END
    ELSE
    BEGIN
      -- Update existing shift templates to correct names AND times
      UPDATE ShiftTemplates 
      SET name = N'Ca sáng', startTime = '06:00:00', endTime = '14:00:00', isNightShift = 0 
      WHERE id = 1;
      
      UPDATE ShiftTemplates 
      SET name = N'Ca chiều', startTime = '14:00:00', endTime = '22:00:00', isNightShift = 0 
      WHERE id = 2;
      
      UPDATE ShiftTemplates 
      SET name = N'Ca đêm', startTime = '22:00:00', endTime = '06:00:00', isNightShift = 1 
      WHERE id = 3;
    END
  `);
}

async function ensureEmployeeShiftAssignmentsTable() {
  const p = await getPool();
  await p.request().query(`
    IF OBJECT_ID('dbo.EmployeeShiftAssignments', 'U') IS NULL
    BEGIN
      CREATE TABLE EmployeeShiftAssignments (
        id INT IDENTITY(1,1) PRIMARY KEY,
        userId INT NOT NULL,
        shiftTemplateId INT NOT NULL,
        monthYear NVARCHAR(7) NOT NULL,
        targetId INT NULL,
        status NVARCHAR(20) DEFAULT 'active',
        assignedBy INT NULL,
        assignedAt DATETIME2 DEFAULT GETDATE(),
        overtimeHours INT DEFAULT 0,
        CONSTRAINT FK_EmployeeShiftAssignments_User FOREIGN KEY (userId) REFERENCES Users(id),
        CONSTRAINT FK_EmployeeShiftAssignments_Template FOREIGN KEY (shiftTemplateId) REFERENCES ShiftTemplates(id),
        CONSTRAINT FK_EmployeeShiftAssignments_Target FOREIGN KEY (targetId) REFERENCES Targets(id),
        CONSTRAINT UQ_EmployeeMonth UNIQUE (userId, monthYear)
      );
      
      CREATE INDEX IX_EmployeeShiftAssignments_UserId ON EmployeeShiftAssignments(userId);
      CREATE INDEX IX_EmployeeShiftAssignments_MonthYear ON EmployeeShiftAssignments(monthYear);
    END
    ELSE
    BEGIN
      -- Add overtimeHours column if it doesn't exist
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('dbo.EmployeeShiftAssignments') AND name = 'overtimeHours')
      BEGIN
        ALTER TABLE EmployeeShiftAssignments ADD overtimeHours INT DEFAULT 0;
      END
    END
  `);
}

async function ensureCheckInsWatermarkColumns() {
  const p = await getPool();
  await p.request().query(`
    IF OBJECT_ID('dbo.CheckIns', 'U') IS NOT NULL
    BEGIN
      IF COL_LENGTH('dbo.CheckIns', 'originalPhotoUri') IS NULL
        ALTER TABLE CheckIns ADD originalPhotoUri NVARCHAR(500) NULL;

      IF COL_LENGTH('dbo.CheckIns', 'displayPhotoUri') IS NULL
        ALTER TABLE CheckIns ADD displayPhotoUri NVARCHAR(500) NULL;

      IF COL_LENGTH('dbo.CheckIns', 'watermarkCreated') IS NULL
        ALTER TABLE CheckIns ADD watermarkCreated BIT NOT NULL DEFAULT 0;

      IF COL_LENGTH('dbo.CheckIns', 'faceDistance') IS NULL
        ALTER TABLE CheckIns ADD faceDistance DECIMAL(10, 6) NULL;

      IF COL_LENGTH('dbo.CheckIns', 'faceSimilarity') IS NULL
        ALTER TABLE CheckIns ADD faceSimilarity DECIMAL(10, 6) NULL;

      IF COL_LENGTH('dbo.CheckIns', 'geminiResult') IS NULL
        ALTER TABLE CheckIns ADD geminiResult NVARCHAR(MAX) NULL;

      IF COL_LENGTH('dbo.CheckIns', 'livenessResult') IS NULL
        ALTER TABLE CheckIns ADD livenessResult NVARCHAR(MAX) NULL;

      IF COL_LENGTH('dbo.CheckIns', 'verificationScore') IS NULL
        ALTER TABLE CheckIns ADD verificationScore DECIMAL(5, 2) NULL;

      UPDATE CheckIns
      SET originalPhotoUri = COALESCE(originalPhotoUri, photoUri),
          watermarkCreated = COALESCE(watermarkCreated, 0)
      WHERE originalPhotoUri IS NULL OR watermarkCreated IS NULL;
    END
  `);
}

ensureTargetAssignmentsTable().catch((e) => console.error("ensureTargetAssignmentsTable:", e));
ensureSystemConfigTable().catch((e) => console.error("ensureSystemConfigTable:", e));
ensureShiftTemplatesTable().catch((e) => console.error("ensureShiftTemplatesTable:", e));
ensureEmployeeShiftAssignmentsTable().catch((e) => console.error("ensureEmployeeShiftAssignmentsTable:", e));
ensureCheckInsWatermarkColumns().catch((e) => console.error("ensureCheckInsWatermarkColumns:", e));

function authMiddleware(req, res, next) {
  let token = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (req.query.token) {
    token = req.query.token;
  }
  
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    
    // Try to check user status in background, but don't block the request
    getPool().then(pool => {
      return pool.request()
        .input('userId', sql.Int, decoded.id)
        .query('SELECT * FROM Users WHERE id = @userId');
    }).then(userResult => {
      if (userResult.recordset.length > 0) {
        const user = userResult.recordset[0];
        if (user.status !== 'approved' || user.isActive !== 1) {
          console.warn('[AUTH] User account is not active or approved:', decoded.id);
        }
      }
    }).catch(dbErr => {
      console.warn('[AUTH] DB check failed:', dbErr.message);
    });
    
    next();
  } catch (tokenErr) {
    console.error('[AUTH] Token error:', tokenErr);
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

/** Thời gian hiện tại theo múi giờ Việt Nam */
function vnNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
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
      .query(`INSERT INTO PendingRegistrations (fullName, phone, idCard, passwordHash, status, createdAt) VALUES (@fullName, @phone, @idCard, @passwordHash, 'pending', SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'))`);
    res.json({ message: 'Đăng ký thành công, vui lòng chờ admin duyệt' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/auth/register-with-images', upload.fields([{ name: 'idCardFront' }, { name: 'idCardBack' }, { name: 'facePhoto' }]), async (req, res) => {
  try {
    const { fullName, phone, email, password, idCard } = req.body;
    if (!fullName?.trim() || !phone?.trim() || !idCard?.trim() || !password) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ thông tin đăng ký' });
    }
    if (!/^[0-9]{10}$/.test(String(phone).trim())) {
      return res.status(400).json({ error: 'Số điện thoại phải có 10 số' });
    }
    if (!/^[0-9]{12}$/.test(String(idCard).trim())) {
      return res.status(400).json({ error: 'Số CCCD phải có 12 số' });
    }
    const emailNorm = email?.trim() ? normalizeEmail(email) : null;
    if (emailNorm && !isValidEmail(emailNorm)) {
      return res.status(400).json({ error: 'Email không hợp lệ' });
    }
    const pool = await getPool();

    const dupPhone = await pool.request().input('phone', sql.NVarChar, phone.trim())
      .query('SELECT id FROM Users WHERE phone = @phone');
    if (dupPhone.recordset.length) {
      return res.status(400).json({ error: 'Số điện thoại đã được đăng ký' });
    }
    if (emailNorm) {
      const dupEmail = await pool.request().input('email', sql.NVarChar, emailNorm)
        .query(`SELECT id FROM Users WHERE LOWER(email) = @email
          UNION SELECT id FROM PendingRegistrations WHERE LOWER(email) = @email AND status = 'pending'`);
      if (dupEmail.recordset.length) {
        return res.status(400).json({ error: 'Email đã được sử dụng hoặc đang chờ duyệt' });
      }
    }
    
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
      .input('email', sql.NVarChar, emailNorm)
      .input('passwordHash', sql.NVarChar, hash)
      .input('idCard', sql.NVarChar, idCard)
      .input('front', sql.NVarChar, front)
      .input('back', sql.NVarChar, back)
      .input('facePhoto', sql.NVarChar, facePhoto)
      .query(`INSERT INTO PendingRegistrations (fullName, phone, email, idCard, passwordHash, idCardFrontImage, idCardBackImage, facePhoto, status, createdAt) 
               VALUES (@fullName, @phone, @email, @idCard, @passwordHash, @front, @back, @facePhoto, 'pending', SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'))`);
    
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

/** Quên mật khẩu: xác minh SĐT + CCCD (khớp hồ sơ đã duyệt) rồi đặt mật khẩu mới */
app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const { phone, idCard, newPassword } = req.body;
    const phoneInput = String(phone || '').trim();
    const idCardNorm = String(idCard || '').trim();

    if (!/^[0-9]{10}$/.test(phoneInput)) {
      return res.status(400).json({ error: 'Số điện thoại phải có 10 số' });
    }
    if (!/^[0-9]{12}$/.test(idCardNorm)) {
      return res.status(400).json({ error: 'Số CCCD phải có 12 số' });
    }
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: 'Mật khẩu mới tối thiểu 6 ký tự' });
    }

    try {
      assertForgotPasswordAllowed(phoneInput);
    } catch (e) {
      return res.status(e.statusCode || 429).json({ error: e.message });
    }

    const pool = await getPool();
    const result = await pool.request()
      .input('phone', sql.NVarChar, phoneInput)
      .input('idCard', sql.NVarChar, idCardNorm)
      .query(`SELECT id, status FROM Users
              WHERE phone = @phone AND idCard = @idCard AND isActive = 1`);

    const user = result.recordset[0];
    if (!user) {
      recordForgotPasswordFailure(phoneInput);
      return res.status(400).json({
        error: 'Số điện thoại và CCCD không khớp tài khoản. Kiểm tra lại hoặc liên hệ quản trị viên.',
      });
    }
    if (user.status !== 'approved') {
      return res.status(400).json({ error: 'Tài khoản chưa được duyệt. Vui lòng liên hệ quản trị viên.' });
    }

    const hash = await bcrypt.hash(newPassword, 10);
    await pool.request()
      .input('id', sql.Int, user.id)
      .input('hash', sql.NVarChar, hash)
      .query('UPDATE Users SET passwordHash = @hash WHERE id = @id');

    clearForgotPasswordAttempts(phoneInput);
    res.json({ message: 'Đổi mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.' });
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

async function resolveTargetInfo(poolRef, targetId) {
  if (typeof targetId === 'string') {
    const result = await poolRef.request()
      .input('code', sql.NVarChar, targetId)
      .query('SELECT id, name, latitude, longitude, radiusMeters FROM Targets WHERE targetCode = @code');
    return result.recordset[0] || null;
  }

  if (typeof targetId === 'number') {
    const result = await poolRef.request()
      .input('id', sql.Int, targetId)
      .query('SELECT id, name, latitude, longitude, radiusMeters FROM Targets WHERE id = @id');
    return result.recordset[0] || null;
  }

  return null;
}

async function createCheckInWatermarkRecord({
  pool: poolRef,
  userId,
  targetId,
  shiftId,
  checkType,
  checkTime,
  lat,
  lng,
  distanceMeters,
  originalPhotoUri,
  faceVerified,
  isInside,
  isOfflineSync,
  targetName,
  faceDistance,
  faceSimilarity,
  geminiResult,
  livenessResult,
  verificationScore,
}) {
  const insertResult = await poolRef.request()
    .input('userId', sql.Int, userId)
    .input('targetId', sql.Int, targetId)
    .input('shiftId', sql.Int, shiftId || null)
    .input('checkType', sql.NVarChar, checkType)
    .input('checkTime', sql.DateTime2, checkTime)
    .input('lat', sql.Decimal(10, 7), lat)
    .input('lng', sql.Decimal(10, 7), lng)
    .input('distance', sql.Int, Math.round(distanceMeters || 0))
    .input('photo', sql.NVarChar, originalPhotoUri)
    .input('originalPhotoUri', sql.NVarChar, originalPhotoUri)
    .input('faceVerified', sql.Bit, faceVerified ? 1 : 0)
    .input('isInside', sql.Bit, isInside ? 1 : 0)
    .input('isOfflineSync', sql.Bit, isOfflineSync ? 1 : 0)
    .input('faceDistance', sql.Decimal(10, 6), faceDistance)
    .input('faceSimilarity', sql.Decimal(10, 6), faceSimilarity)
    .input('geminiResult', sql.NVarChar(sql.MAX), JSON.stringify(geminiResult))
    .input('livenessResult', sql.NVarChar(sql.MAX), JSON.stringify(livenessResult))
    .input('verificationScore', sql.Decimal(5, 2), verificationScore)
    .query(`
      INSERT INTO CheckIns (
        userId,
        targetId,
        shiftId,
        checkType,
        checkTime,
        latitude,
        longitude,
        distanceMeters,
        photoUri,
        originalPhotoUri,
        displayPhotoUri,
        watermarkCreated,
        faceVerified,
        faceDistance,
        faceSimilarity,
        geminiResult,
        livenessResult,
        verificationScore,
        isInsideGeofence,
        isOfflineSync,
        syncedAt
      )
      VALUES (
        @userId,
        @targetId,
        @shiftId,
        @checkType,
        @checkTime,
        @lat,
        @lng,
        @distance,
        @photo,
        @originalPhotoUri,
        NULL,
        0,
        @faceVerified,
        @faceDistance,
        @faceSimilarity,
        @geminiResult,
        @livenessResult,
        @verificationScore,
        @isInside,
        @isOfflineSync,
        SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00')
      );
      SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
    `);

  const checkInId = insertResult.recordset[0]?.id;
  if (!checkInId || !originalPhotoUri) {
    return { checkInId, displayPhotoUri: null, watermarkCreated: 0 };
  }

  const originalAbsolutePath = resolveUploadAbsolutePath(originalPhotoUri);
  if (!originalAbsolutePath) {
    return { checkInId, displayPhotoUri: null, watermarkCreated: 0 };
  }

  const watermarkedPath = await addWatermark(originalAbsolutePath, {
    checkInId,
    timestamp: checkTime,
    gps: { lat, lng },
    targetName,
    faceVerified,
    gpsVerified: isInside,
  });

  if (!watermarkedPath) {
    return { checkInId, displayPhotoUri: null, watermarkCreated: 0 };
  }

  const displayPhotoUri = toUploadRelativePath(watermarkedPath);
  await poolRef.request()
    .input('id', sql.Int, checkInId)
    .input('displayPhotoUri', sql.NVarChar, displayPhotoUri)
    .query(`
      UPDATE CheckIns
      SET displayPhotoUri = @displayPhotoUri,
          watermarkCreated = 1
      WHERE id = @id
    `);

  return { checkInId, displayPhotoUri, watermarkCreated: 1 };
}

function writeAttendanceVerificationLog({
  userId,
  checkType,
  targetId,
  gpsDistance,
  neutralAnalysis,
  faceMatch,
  geminiResult,
  verificationScore,
  accepted,
  failure,
}) {
  console.info('[ATTENDANCE_VERIFICATION]', JSON.stringify({
    userId,
    checkType,
    targetId,
    accepted,
    failure: failure || null,
    gpsDistance: Number.isFinite(gpsDistance) ? Number(gpsDistance.toFixed(2)) : null,
    faceCount: neutralAnalysis?.faceCount ?? null,
    faceConfidence: neutralAnalysis?.faceConfidence ?? null,
    embeddingDistance: faceMatch?.distance ?? null,
    similarityScore: faceMatch?.similarity ?? null,
    geminiResult: geminiResult || null,
    verificationScore: verificationScore ?? 0,
  }));
}

const FACE_QUALITY_MESSAGES = {
  NO_FACE: 'Không phát hiện khuôn mặt. Đảm bảo khuôn mặt nằm trong khung hình.',
  MULTIPLE_FACES: 'Phát hiện nhiều hơn một khuôn mặt. Chỉ để một người trong khung hình.',
  LOW_FACE_CONFIDENCE: 'Không nhận diện được khuôn mặt rõ. Vui lòng chụp lại.',
  FACE_TOO_SMALL: 'Khuôn mặt quá nhỏ. Đưa khuôn mặt lại gần camera hơn.',
  IMAGE_TOO_DARK: 'Ảnh quá tối. Vui lòng chụp ở nơi có đủ ánh sáng.',
  IMAGE_OVEREXPOSED: 'Ảnh quá sáng. Tránh ánh đèn hoặc nắng chiếu thẳng vào mặt.',
  IMAGE_TOO_BLURRY: 'Ảnh bị mờ. Giữ tay cố định và chụp lại.',
  FACE_YAW_TOO_HIGH: 'Vui lòng nhìn thẳng vào camera, không quay đầu sang ngang.',
  FACE_ROLL_TOO_HIGH: 'Vui lòng giữ đầu thẳng đứng, không nghiêng đầu.',
  FACE_POSSIBLY_OCCLUDED: 'Khuôn mặt bị che khuất. Bỏ kính, khẩu trang hoặc vật cản nếu có.',
  INVALID_IMAGE: 'Ảnh không hợp lệ. Vui lòng thử lại.',
};

function getFaceQualityMessage(code) {
  return FACE_QUALITY_MESSAGES[code] || `Ảnh không đạt chất lượng (${code}). Vui lòng chụp lại.`;
}

async function verifyAttendancePayload({ pool: poolRef, userId, body }) {
  const {
    targetId,
    checkType,
    lat,
    lng,
    photoUri,
  } = body;
  const normalizedType = String(checkType || '').toLowerCase();
  if (!['checkin', 'checkout'].includes(normalizedType)) {
    return { ok: false, status: 400, error: 'Loại chấm công không hợp lệ.', code: 'INVALID_CHECK_TYPE' };
  }

  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { ok: false, status: 400, error: 'Tọa độ GPS không hợp lệ.', code: 'INVALID_GPS' };
  }

  const targetInfo = await resolveTargetInfo(poolRef, targetId);
  if (!targetInfo) {
    return { ok: false, status: 400, error: 'Không tìm thấy mục tiêu.', code: 'TARGET_NOT_FOUND' };
  }
  if (targetInfo.latitude == null || targetInfo.longitude == null) {
    return { ok: false, status: 409, error: 'Mục tiêu chưa cấu hình GPS.', code: 'TARGET_GPS_NOT_CONFIGURED' };
  }

  const gpsDistance = calculateDistance(
    latitude,
    longitude,
    Number(targetInfo.latitude),
    Number(targetInfo.longitude)
  );
  const allowedRadius = Number(targetInfo.radiusMeters || 50);
  if (!Number.isFinite(gpsDistance) || gpsDistance > allowedRadius) {
    writeAttendanceVerificationLog({
      userId,
      checkType: normalizedType,
      targetId: targetInfo.id,
      gpsDistance,
      accepted: false,
      failure: 'GPS_OUTSIDE_GEOFENCE',
    });
    return {
      ok: false,
      status: 403,
      error: `Bạn đang ngoài phạm vi chấm công (${Math.round(gpsDistance)}m / ${allowedRadius}m).`,
      code: 'GPS_OUTSIDE_GEOFENCE',
      gpsDistance,
    };
  }

  if (!photoUri) {
    return {
      ok: false,
      status: 400,
      error: 'Thiếu ảnh chấm công.',
      code: 'PHOTO_REQUIRED',
    };
  }

  const faceRow = await poolRef.request()
    .input('userId', sql.Int, userId)
    .query('SELECT TOP 1 id, faceEmbedding FROM FaceData WHERE userId = @userId ORDER BY updatedAt DESC');
  if (!faceRow.recordset[0]?.faceEmbedding) {
    writeAttendanceVerificationLog({
      userId,
      checkType: normalizedType,
      targetId: targetInfo.id,
      gpsDistance,
      accepted: false,
      failure: 'FACE_ENROLLMENT_REQUIRED',
    });
    return {
      ok: false,
      status: 409,
      error: 'Chưa có dữ liệu khuôn mặt hợp lệ. Vui lòng đăng ký lại khuôn mặt.',
      code: 'FACE_ENROLLMENT_REQUIRED',
    };
  }

  const neutralAnalysis = await analyzeFacePhoto(photoUri, uploadDir);
  if (!neutralAnalysis?.ok) {
    writeAttendanceVerificationLog({
      userId,
      checkType: normalizedType,
      targetId: targetInfo.id,
      gpsDistance,
      neutralAnalysis,
      accepted: false,
      failure: neutralAnalysis?.reason || 'FACE_ANALYSIS_FAILED',
    });
    return {
      ok: false,
      status: 422,
      error: getFaceQualityMessage(neutralAnalysis?.reason),
      code: neutralAnalysis?.reason || 'FACE_ANALYSIS_FAILED',
      faceQuality: neutralAnalysis?.quality || null,
      faceCount: neutralAnalysis?.faceCount ?? 0,
    };
  }

  const faceMatch = verifyFaceEmbedding(
    faceRow.recordset[0].faceEmbedding,
    neutralAnalysis.embedding,
    neutralAnalysis.model,
    { faceConfidence: neutralAnalysis.faceConfidence ?? 1.0 }
  );
  if (!faceMatch.ok) {
    writeAttendanceVerificationLog({
      userId,
      checkType: normalizedType,
      targetId: targetInfo.id,
      gpsDistance,
      neutralAnalysis,
      faceMatch,
      accepted: false,
      failure: faceMatch.reason,
    });
    if (faceMatch.retake) {
      // Gray zone or low-confidence quality — ask client to retake, not a hard reject.
      return {
        ok: false,
        status: 422,
        error: 'Khuôn mặt chưa đủ rõ nét. Vui lòng chụp lại ở nơi đủ sáng, nhìn thẳng vào camera.',
        code: 'LOW_CONFIDENCE_MATCH',
        retake: true,
        faceDistance: faceMatch.distance,
        faceZone: faceMatch.zone,
      };
    }
    return {
      ok: false,
      status: 403,
      error: faceMatch.reason === 'legacy_embedding_requires_enrollment'
        ? 'Dữ liệu khuôn mặt cũ không còn đạt chuẩn. Vui lòng đăng ký lại khuôn mặt.'
        : 'Khuôn mặt không khớp với nhân viên.',
      code: faceMatch.reason,
      faceDistance: faceMatch.distance,
      faceSimilarity: faceMatch.similarity,
    };
  }

  const neutralBuffer = bufferFromPhotoInput(photoUri, uploadDir);
  const geminiResult = neutralBuffer?.length
    ? await analyzeAntiSpoof(neutralBuffer)
    : { isRealPerson: false, type: 'UNKNOWN', confidence: 0, reason: 'INVALID_IMAGE' };
  const verification = buildVerificationResult({
    gpsVerified: true,
    neutralAnalysis,
    storedEmbedding: faceRow.recordset[0].faceEmbedding,
    geminiResult,
  });

  writeAttendanceVerificationLog({
    userId,
    checkType: normalizedType,
    targetId: targetInfo.id,
    gpsDistance,
    neutralAnalysis,
    faceMatch: verification.faceMatch,
    geminiResult,
    verificationScore: verification.verificationScore,
    accepted: verification.ok,
    failure: verification.failures[0],
  });

  if (!verification.ok) {
    return {
      ok: false,
      status: 403,
      error: 'Xác thực không đạt. Vui lòng chụp lại bằng khuôn mặt thật, nhìn thẳng vào camera.',
      code: verification.failures[0],
      verification: {
        faceDistance: verification.faceMatch.distance,
        faceSimilarity: verification.faceMatch.similarity,
        geminiResult,
        verificationScore: verification.verificationScore,
      },
    };
  }

  return {
    ok: true,
    targetInfo,
    checkType: normalizedType,
    latitude,
    longitude,
    gpsDistance,
    verification,
  };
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
        .query(`UPDATE FaceData SET photoUri = @photoUri, faceEmbedding = @faceEmbedding, updatedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE userId = @userId`);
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
      .query(`UPDATE FaceData SET faceEmbedding = @faceEmbedding, updatedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE userId = @userId`);

    res.json({ message: 'Đã đồng bộ dữ liệu khuôn mặt' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== CHECK IN =====================
app.post('/api/checkin', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const finalCheckTime = new Date();
    const verified = await verifyAttendancePayload({
      pool,
      userId: req.user.id,
      body: req.body,
    });
    if (!verified.ok) {
      return res.status(verified.status).json({
        error: verified.error,
        code: verified.code,
        gpsDistance: verified.gpsDistance,
        faceCount: verified.faceCount,
        faceQuality: verified.faceQuality,
        faceDistance: verified.faceDistance,
        faceSimilarity: verified.faceSimilarity,
        verification: verified.verification,
      });
    }

    const savedPhotoPath = saveBase64UploadPhoto(req.body.photoUri, req.user.id, 'checkin').relativePath;
    if (!resolveUploadAbsolutePath(savedPhotoPath)) {
      return res.status(400).json({ error: 'Không thể lưu ảnh chấm công.', code: 'PHOTO_SAVE_FAILED' });
    }

    const { checkInId } = await createCheckInWatermarkRecord({
      pool,
      userId: req.user.id,
      targetId: verified.targetInfo.id,
      shiftId: req.body.shiftId,
      checkType: verified.checkType,
      checkTime: finalCheckTime,
      lat: verified.latitude,
      lng: verified.longitude,
      distanceMeters: verified.gpsDistance,
      originalPhotoUri: savedPhotoPath,
      faceVerified: true,
      isInside: true,
      isOfflineSync: false,
      targetName: verified.targetInfo.name || 'Chua xac dinh',
      faceDistance: verified.verification.faceMatch.distance,
      faceSimilarity: verified.verification.faceMatch.similarity,
      geminiResult: verified.verification.geminiResult,
      livenessResult: null,
      verificationScore: verified.verification.verificationScore,
    });

    // Get the full check-in data with user and target info
    const checkInResult = await pool.request()
      .input('id', sql.Int, checkInId)
      .query(`SELECT TOP 1 c.*, t.name as targetName, u.fullName, u.userCode 
              FROM CheckIns c 
              JOIN Targets t ON c.targetId = t.id 
              JOIN Users u ON c.userId = u.id 
              WHERE c.id = @id`);
    
    const newCheckIn = checkInResult.recordset[0];
    if (newCheckIn) {
      broadcastEvent('checkin:new', newCheckIn);
    }

    const typeNorm = verified.checkType;
    if (typeNorm === 'checkout') {
      await pool.request()
        .input('userId', sql.Int, req.user.id)
        .query(`
          ;WITH latest AS (
            SELECT TOP 1 id FROM LocationTracking WHERE userId = @userId ORDER BY recordedAt DESC, id DESC
          )
          UPDATE LocationTracking SET isOnline = 0, recordedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE id IN (SELECT id FROM latest)
        `);
      broadcastEvent('location:offline', { userId: req.user.id });
    } else if (typeNorm === 'checkin') {
      await pool.request()
        .input('userId', sql.Int, req.user.id)
        .input('lat', sql.Decimal(10,7), verified.latitude)
        .input('lng', sql.Decimal(10,7), verified.longitude)
        .input('accuracy', sql.Decimal(8,2), null)
        .query(`INSERT INTO LocationTracking (userId, latitude, longitude, accuracy, isOnline, recordedAt) VALUES (@userId, @lat, @lng, @accuracy, 1, SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'))`);
      broadcastEvent('location:online', {
        userId: req.user.id,
        lat: verified.latitude,
        lng: verified.longitude,
      });
    }

    res.json({
      message: 'Chấm công thành công',
      checkInId,
      verificationScore: verified.verification.verificationScore,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/checkin/today-status', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query(`
        SELECT TOP 1 checkType, checkTime
        FROM CheckIns
        WHERE userId = @userId AND CAST(checkTime AS DATE) = CAST(SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') AS DATE)
        ORDER BY checkTime DESC, id DESC
      `);
    const row = result.recordset[0];
    if (!row) {
      return res.json({ status: 'none', lastCheckType: null, lastCheckTime: null });
    }
    const t = String(row.checkType || '').toLowerCase();
    const status = t === 'checkin' ? 'checkedin' : t === 'checkout' ? 'checkedout' : 'none';
    res.json({
      status,
      lastCheckType: row.checkType,
      lastCheckTime: row.checkTime,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/checkin/history', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const reqCheck = pool.request().input('userId', sql.Int, req.user.id);
    let checkQuery = `SELECT c.*, t.name as targetName FROM CheckIns c 
      LEFT JOIN Targets t ON c.targetId = t.id WHERE c.userId = @userId`;

    if (req.query.monthYear) {
      const parts = (req.query.monthYear + '').split('/');
      const m = parseInt(parts[0], 10);
      const y = parseInt(parts[1], 10);
      if (m && y) {
        checkQuery += ` AND MONTH(c.checkTime) = @m AND YEAR(c.checkTime) = @y`;
        reqCheck.input('m', sql.Int, m).input('y', sql.Int, y);
      }
    }

    checkQuery += ` ORDER BY c.checkTime DESC`;
    const checkResult = await reqCheck.query(checkQuery);
    
    res.json(checkResult.recordset);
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
    const existing = await pool.request()
      .input('id', sql.Int, checkInId)
      .query('SELECT TOP 1 photoUri, originalPhotoUri, displayPhotoUri FROM CheckIns WHERE id = @id');
    if (!existing.recordset[0]) {
      return res.status(404).json({ error: 'Check-in not found' });
    }

    const result = await pool.request()
      .input('id', sql.Int, checkInId)
      .query('DELETE FROM CheckIns WHERE id = @id');

    safeDeleteUploadFile(existing.recordset[0].displayPhotoUri);
    safeDeleteUploadFile(existing.recordset[0].originalPhotoUri);
    safeDeleteUploadFile(existing.recordset[0].photoUri);
    
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Check-in not found' });
    }
    
    res.json({ message: 'Xóa bản ghi chấm công thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/checkin/sync', authMiddleware, (req, res) => {
  res.status(409).json({
    error: 'Chấm công ngoại tuyến đã bị vô hiệu hóa vì không thể bảo đảm GPS và xác thực khuôn mặt theo thời gian thực.',
    code: 'SECURE_ONLINE_ATTENDANCE_REQUIRED',
  });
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
    
    const insertResult = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('type', sql.NVarChar, requestType)
      .input('title', sql.NVarChar, title)
      .input('description', sql.NVarChar, description)
      .input('date', sql.Date, requestDate)
      .input('status', sql.NVarChar, 'pending')
      .query(`INSERT INTO Requests (userId, requestType, title, description, requestDate, status) 
              OUTPUT INSERTED.*
              VALUES (@userId, @type, @title, @description, @date, @status)`);
    const newRequest = insertResult.recordset[0];
    console.log('📡 New request created:', newRequest);
    
    // Broadcast the new request to all clients
    broadcastEvent('request:created', newRequest);
    
    const managersResult = await pool.request()
      .input('team', sql.NVarChar, currentUser?.team || null)
      .query(`SELECT id FROM Users WHERE isActive = 1 AND (
        role = 'admin' OR (role = 'leader' AND (@team IS NULL OR team = @team))
      )`);
    for (const mgr of managersResult.recordset) {
      const notifInsert = await pool.request()
        .input('title', sql.NVarChar, `Yêu cầu mới: ${title}`)
        .input('msg', sql.NVarChar, `${currentUser?.fullName || currentUser?.userCode || 'Nhân viên'} đã gửi yêu cầu`)
        .input('type', sql.NVarChar, 'request')
        .input('userId', sql.Int, mgr.id)
        .query(`INSERT INTO Notifications (title, message, type, userId, isRead) VALUES (@title, @msg, @type, @userId, 0);
                SELECT SCOPE_IDENTITY() as id;`);
      
      const notifId = notifInsert.recordset[0]?.id;
      const notifResult = await pool.request()
        .input('notifId', sql.Int, notifId)
        .query('SELECT * FROM Notifications WHERE id = @notifId');
      
      if (notifResult.recordset[0]) {
        broadcastEvent('notification:new', notifResult.recordset[0]);
      }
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

    const updateResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('status', sql.NVarChar, status)
      .input('approvedBy', sql.Int, req.user.id)
      .query(`UPDATE Requests SET status = @status, approvedBy = @approvedBy, approvedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') 
              OUTPUT INSERTED.*
              WHERE id = @id`);
    const updatedRequest = updateResult.recordset[0];
    
    // Broadcast the updated request
    broadcastEvent('request:updated', updatedRequest);

    const notifInsert = await pool.request()
      .input('title', sql.NVarChar, status === 'approved' ? 'Yêu cầu đã được duyệt' : 'Yêu cầu bị từ chối')
      .input('msg', sql.NVarChar, `${row.title || 'Yêu cầu'} của bạn đã ${status === 'approved' ? 'được duyệt' : 'bị từ chối'}`)
      .input('type', sql.NVarChar, 'request')
      .input('userId', sql.Int, row.userId)
      .query(`INSERT INTO Notifications (title, message, type, userId, isRead) VALUES (@title, @msg, @type, @userId, 0);
              SELECT SCOPE_IDENTITY() as id;`);
    
    const notifId = notifInsert.recordset[0]?.id;
    const notifResult = await pool.request()
      .input('notifId', sql.Int, notifId)
      .query('SELECT * FROM Notifications WHERE id = @notifId');
    
    if (notifResult.recordset[0]) {
      broadcastEvent('notification:new', notifResult.recordset[0]);
    }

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
    console.log('========================================');
    console.log('[SALARY OVERVIEW] START');
    console.log('[SALARY OVERVIEW] req.user:', JSON.stringify(req.user, null, 2));
    console.log('[SALARY OVERVIEW] User ID:', req.user.id, '(type:', typeof req.user.id, ')');
    const pool = await getPool();
    
    let { month } = req.query;
    if (!month) {
      const now = new Date();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const y = now.getFullYear();
      month = `${m}/${y}`;
      console.log('[SALARY OVERVIEW] No month provided, defaulting to:', month);
    }
    
    console.log('[SALARY OVERVIEW] Executing query with userId =', req.user.id, 'month =', month);
    const result = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('month', sql.NVarChar, month)
      .query(`
        SELECT TOP 1
          id,
          userId,
          monthYear,
          basicSalaryFixed,
          standardWorkDays,
          actualWorkDays,
          allowedLeaveDays,
          unapprovedLeaveDays,
          allowance,
          nightShiftAllowance,
          attendanceBonus,
          overtimePay,
          lateDeduction,
          unapprovedLeaveDeduction,
          totalSalary,
          status,
          createdAt,
          lateMinutes,
          otHours
        FROM Payroll
        WHERE userId = @userId AND monthYear = @month
        ORDER BY id DESC
      `);
    
    console.log('[SALARY OVERVIEW] Query executed, recordset length:', result.recordset.length);
    if (result.recordset.length > 0) {
      console.log('[SALARY OVERVIEW] Record found:', JSON.stringify(result.recordset[0], null, 2));
    } else {
      console.log('[SALARY OVERVIEW] NO RECORD FOUND for userId =', req.user.id, 'month =', month);
    }
    
    console.log('[SALARY OVERVIEW] END');
    console.log('========================================');
    
    if (result.recordset.length > 0) {
      res.json(result.recordset[0]);
    } else {
      res.status(404).json({ error: 'Chưa có dữ liệu lương. Vui lòng liên hệ quản trị viên để tạo bảng lương.' });
    }
  } catch (e) {
    console.error('[SALARY OVERVIEW] ERROR:', e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/salary/detail', authMiddleware, async (req, res) => {
  try {
    console.log('[SALARY DETAIL] User ID:', req.user.id);
    const pool = await getPool();
    const result = await pool.request().input('userId', sql.Int, req.user.id)
      .query(`
        SELECT
          id,
          userId,
          monthYear,
          basicSalaryFixed,
          standardWorkDays,
          actualWorkDays,
          allowedLeaveDays,
          unapprovedLeaveDays,
          allowance,
          nightShiftAllowance,
          attendanceBonus,
          overtimePay,
          lateDeduction,
          unapprovedLeaveDeduction,
          totalSalary,
          status,
          createdAt,
          lateMinutes,
          otHours
        FROM Payroll
        WHERE userId = @userId
        ORDER BY monthYear DESC
      `);
    console.log('[SALARY DETAIL] Found:', result.recordset.length, 'records');
    
    if (result.recordset.length > 0) {
      res.json(result.recordset);
    } else {
      res.json([]);
    }
  } catch (e) {
    console.error('[SALARY DETAIL] Error:', e);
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
    const result = await pool.request()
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
            ELSE l.isOnline
          END AS isOnline,
          t.name AS targetName
        FROM Users u
        OUTER APPLY (
          SELECT TOP 1 latitude, longitude, accuracy, isOnline, recordedAt
          FROM LocationTracking
          WHERE userId = u.id
          ORDER BY recordedAt DESC, id DESC
        ) l
        LEFT JOIN Shifts s ON u.id = s.userId AND s.shiftDate = CAST(SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') AS DATE)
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
      .query(`INSERT INTO LocationTracking (userId, latitude, longitude, accuracy, isOnline, recordedAt) VALUES (@userId, @lat, @lng, @accuracy, 1, SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'))`);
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
        SET isOnline = 0, recordedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00')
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
        .query(`UPDATE PendingRegistrations SET status = 'rejected', rejectionReason = 'CCCD đã được đăng ký', reviewedBy = @adminId, reviewedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE id = @id`);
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
      .query(`UPDATE PendingRegistrations SET status = 'approved', reviewedBy = @adminId, reviewedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE id = @id`);
    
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
      .query(`UPDATE PendingRegistrations SET status = 'rejected', reviewedBy = @adminId, reviewedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'), rejectionReason = @reason WHERE id = @id`);
    res.json({ message: 'Từ chối tài khoản' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== PAYROLL ENGINE =====================
app.get('/api/admin/payroll', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    let { monthYear } = req.query;
    const pool = await getPool();
    
    // Nếu không có monthYear, mặc định lấy tháng hiện tại
    if (!monthYear) {
      const now = new Date();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const y = now.getFullYear();
      monthYear = `${m}/${y}`;
      console.log('[ADMIN PAYROLL] No monthYear provided, defaulting to:', monthYear);
    }
    
    const result = await pool.request().input('my', sql.NVarChar, monthYear)
      .query(`
        SELECT 
          p.id,
          p.userId,
          p.monthYear,
          p.basicSalaryFixed,
          p.standardWorkDays,
          p.actualWorkDays,
          p.allowedLeaveDays,
          p.unapprovedLeaveDays,
          p.allowance,
          p.nightShiftAllowance,
          p.attendanceBonus,
          p.overtimePay,
          p.lateDeduction,
          p.unapprovedLeaveDeduction,
          p.totalSalary,
          p.status,
          p.createdAt,
          u.fullName,
          u.userCode,
          u.fullName AS name,
          p.lateMinutes,
          p.otHours
        FROM Payroll p
        JOIN Users u ON p.userId = u.id
        WHERE p.monthYear = @my
        ORDER BY p.totalSalary DESC
      `);
    
    if (result.recordset.length > 0) {
      res.json(result.recordset);
    } else {
      res.json([]);
    }
  } catch (e) {
    console.error('[ADMIN PAYROLL] Error:', e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/admin/payroll/export', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    let { monthYear } = req.query;
    if (!monthYear) {
      const now = new Date();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const y = now.getFullYear();
      monthYear = `${m}/${y}`;
      console.log('[ADMIN PAYROLL EXPORT] No monthYear provided, defaulting to:', monthYear);
    }
    const pool = await getPool();
    const result = await pool.request().input('my', sql.NVarChar, monthYear)
      .query(`
        SELECT 
          u.userCode AS "Mã nhân viên",
          u.fullName AS "Họ và tên",
          p.basicSalaryFixed AS "Lương cứng",
          p.standardWorkDays AS "Công chuẩn",
          p.actualWorkDays AS "Ngày làm thực tế",
          p.allowedLeaveDays AS "Ngày nghỉ phép",
          p.unapprovedLeaveDays AS "Ngày nghỉ ngoài quy định",
          p.allowance AS "Phụ cấp",
          p.nightShiftAllowance AS "Phụ cấp ca đêm",
          p.attendanceBonus AS "Chuyên cần",
          p.overtimePay AS "Tăng ca",
          p.lateDeduction AS "Phạt đi trễ",
          p.unapprovedLeaveDeduction AS "Phạt nghỉ ngoài quy định",
          p.totalSalary AS "Tổng lương",
          p.lateMinutes AS "Số phút đi trễ",
          p.otHours AS "Số giờ tăng ca",
          p.status AS "Trạng thái"
        FROM Payroll p
        JOIN Users u ON p.userId = u.id
        WHERE p.monthYear = @my
        ORDER BY u.fullName
      `);

    const XLSX = require('xlsx');
    const worksheet = XLSX.utils.json_to_sheet(result.recordset);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, `BangLuong_${monthYear.replace('/', '_')}`);

    const wscols = [
      { wch: 15 }, { wch: 25 }, { wch: 12 }, { wch: 12 }, { wch: 18 }, { wch: 18 },
      { wch: 18 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 12 },
      { wch: 18 }, { wch: 18 }, { wch: 12 }, { wch: 18 }, { wch: 15 }, { wch: 12 }
    ];
    worksheet['!cols'] = wscols;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="BangLuong_${monthYear.replace('/', '_')}.xlsx"`);
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    res.send(buffer);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/admin/payroll/:payrollId/export', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { payrollId } = req.params;
    const pool = await getPool();

    const payrollResult = await pool.request()
      .input('payrollId', sql.Int, payrollId)
      .query(`
        SELECT 
          p.*,
          u.userCode,
          u.fullName,
          u.phone,
          u.title,
          u.team
        FROM Payroll p
        JOIN Users u ON p.userId = u.id
        WHERE p.id = @payrollId
      `);

    if (!payrollResult.recordset[0]) {
      return res.status(404).json({ error: 'Không tìm thấy bảng lương' });
    }

    const payroll = payrollResult.recordset[0];
    const { monthYear, userId } = payroll;
    const [month, year] = monthYear.split('/');

    const shiftsResult = await pool.request()
      .input('userId', sql.Int, userId)
      .input('month', sql.Int, parseInt(month, 10))
      .input('year', sql.Int, parseInt(year, 10))
      .query(`
        SELECT 
          s.shiftCode,
          s.name AS shiftName,
          s.shiftDate,
          s.startTime,
          s.endTime,
          t.name AS targetName,
          s.status AS shiftStatus
        FROM Shifts s
        LEFT JOIN Targets t ON s.targetId = t.id
        WHERE s.userId = @userId 
          AND MONTH(s.shiftDate) = @month 
          AND YEAR(s.shiftDate) = @year
        ORDER BY s.shiftDate
      `);

    const checkinsResult = await pool.request()
      .input('userId', sql.Int, userId)
      .input('month', sql.Int, parseInt(month, 10))
      .input('year', sql.Int, parseInt(year, 10))
      .query(`
        SELECT 
          c.checkType,
          c.checkTime,
          t.name AS targetName,
          c.distanceMeters,
          c.faceVerified
        FROM CheckIns c
        LEFT JOIN Targets t ON c.targetId = t.id
        WHERE c.userId = @userId 
          AND MONTH(c.checkTime) = @month 
          AND YEAR(c.checkTime) = @year
        ORDER BY c.checkTime
      `);

    const payrollData = [
      { "Thông tin": "Mã nhân viên", "Giá trị": payroll.userCode },
      { "Thông tin": "Họ và tên", "Giá trị": payroll.fullName },
      { "Thông tin": "Số điện thoại", "Giá trị": payroll.phone },
      { "Thông tin": "Chức danh", "Giá trị": payroll.title || "" },
      { "Thông tin": "Đội", "Giá trị": payroll.team || "" },
      { "Thông tin": "Tháng/Năm", "Giá trị": monthYear },
      { "Thông tin": "", "Giá trị": "" },
      { "Thông tin": "Công chuẩn", "Giá trị": payroll.standardWorkDays },
      { "Thông tin": "Ngày làm thực tế", "Giá trị": payroll.actualWorkDays },
      { "Thông tin": "Ngày nghỉ phép", "Giá trị": payroll.allowedLeaveDays },
      { "Thông tin": "Ngày nghỉ ngoài quy định", "Giá trị": payroll.unapprovedLeaveDays },
      { "Thông tin": "Số phút đi trễ", "Giá trị": payroll.lateMinutes },
      { "Thông tin": "Số giờ tăng ca", "Giá trị": payroll.otHours },
      { "Thông tin": "", "Giá trị": "" },
      { "Thông tin": "Lương cứng", "Giá trị": payroll.basicSalaryFixed },
      { "Thông tin": "Phụ cấp", "Giá trị": payroll.allowance },
      { "Thông tin": "Phụ cấp ca đêm", "Giá trị": payroll.nightShiftAllowance },
      { "Thông tin": "Chuyên cần", "Giá trị": payroll.attendanceBonus },
      { "Thông tin": "Tăng ca", "Giá trị": payroll.overtimePay },
      { "Thông tin": "Phạt đi trễ", "Giá trị": payroll.lateDeduction },
      { "Thông tin": "Phạt nghỉ ngoài quy định", "Giá trị": payroll.unapprovedLeaveDeduction },
      { "Thông tin": "", "Giá trị": "" },
      { "Thông tin": "Tổng lương", "Giá trị": payroll.totalSalary },
      { "Thông tin": "Trạng thái", "Giá trị": payroll.status === 'paid' ? 'Đã trả lương' : payroll.status === 'unpaid' ? 'Chưa trả lương' : 'Đã tính' },
    ];

    const shiftsData = shiftsResult.recordset.map(s => ({
      "Mã ca": s.shiftCode,
      "Tên ca": s.shiftName,
      "Ngày": s.shiftDate,
      "Giờ bắt đầu": s.startTime,
      "Giờ kết thúc": s.endTime,
      "Địa điểm": s.targetName || "",
      "Trạng thái": s.shiftStatus
    }));

    const checkinsData = checkinsResult.recordset.map(c => ({
      "Loại": c.checkType === 'checkin' ? 'Vào ca' : 'Ra ca',
      "Thời gian": c.checkTime,
      "Địa điểm": c.targetName || "",
      "Khoảng cách (m)": c.distanceMeters,
      "Xác thực khuôn mặt": c.faceVerified ? 'Đã xác thực' : 'Chưa xác thực'
    }));

    const XLSX = require('xlsx');
    const workbook = XLSX.utils.book_new();

    const ws1 = XLSX.utils.json_to_sheet(payrollData);
    XLSX.utils.book_append_sheet(workbook, ws1, "Thông tin lương");

    const ws2 = XLSX.utils.json_to_sheet(shiftsData);
    XLSX.utils.book_append_sheet(workbook, ws2, "Ca làm");

    const ws3 = XLSX.utils.json_to_sheet(checkinsData);
    XLSX.utils.book_append_sheet(workbook, ws3, "Chấm công");

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="BangLuong_${payroll.userCode}_${monthYear.replace('/', '_')}.xlsx"`);
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    res.send(buffer);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/payroll/:payrollId/status', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { payrollId } = req.params;
    const { status } = req.body;
    if (!status || !['paid', 'unpaid'].includes(status)) {
      return res.status(400).json({ error: 'Trạng thái không hợp lệ' });
    }
    
    const pool = await getPool();
    await pool.request()
      .input('payrollId', sql.Int, payrollId)
      .input('status', sql.NVarChar, status)
      .query('UPDATE Payroll SET status = @status WHERE id = @payrollId');
    
    res.json({ message: 'Cập nhật trạng thái thành công' });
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
      const dtf = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      const parts = dtf.formatToParts(dt);
      const map = {};
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = p.value;
      }
      return `${map.year}-${map.month}-${map.day}`;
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
    const formattedMonthYear = `${String(my.month).padStart(2, '0')}/${my.year}`;
    console.log('[PAYROLL] Using formatted monthYear:', formattedMonthYear);

    const startUtc = vnMidnightUtc(my.year, my.month, 1);
    const nextMonth = my.month === 12 ? { year: my.year + 1, month: 1 } : { year: my.year, month: my.month + 1 };
    const endUtc = vnMidnightUtc(nextMonth.year, nextMonth.month, 1);
    const endUtcPlus1Day = new Date(endUtc.getTime() + 24 * 60 * 60 * 1000);

    const startDate = `${my.year}-${String(my.month).padStart(2, '0')}-01`;
    const endDate = `${nextMonth.year}-${String(nextMonth.month).padStart(2, '0')}-01`;

    const users = await pool.request().query("SELECT id, allowanceCoefficient FROM Users WHERE (role = 'employee' OR role = 'leader') AND status = 'approved' AND isActive = 1");
    console.log('[PAYROLL] Found users:', users.recordset.length);

    const config = await getSystemConfig();
    
    for (const u of users.recordset) {
      console.log('[PAYROLL] Processing user:', u.id);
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
      console.log('[PAYROLL] User', userId, 'CheckIns count:', checkins.length);

      const shifts = shiftsRes.recordset;
      console.log('[PAYROLL] User', userId, 'Shifts count:', shifts.length);

      const leaveRequestsRes = await pool.request()
        .input('userId', sql.Int, userId)
        .input('startDate', sql.Date, startDate)
        .input('endDate', sql.Date, endDate)
        .query(`
          SELECT requestDate, status
          FROM Requests
          WHERE userId = @userId
            AND requestType = 'leave'
            AND requestDate >= @startDate
            AND requestDate < @endDate
        `);
      const leaveRequests = leaveRequestsRes.recordset;

      let totalMinutes = 0;
      let otMinutes = 0;
      let nightMinutes = 0;
      let lateMinutes = 0;
      let earlyMinutes = 0;
      let baseSalary = 0;
      let otSalary = 0;
      let nightSalary = 0;
      let penalty = 0;
      const workedDaysSet = new Set();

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
        const otRatePerMinute = 25000.00 / 60;
        baseSalary += workedMin * ratePerMinute;
        otSalary += otMin * otRatePerMinute;
        nightSalary += nightMin * ratePerMinute * Math.max(0, (nightMul || 1) - 1);
        penalty += (lateMin + earlyMin) * ratePerMinute;

        const dayKey = toVietnamKey(start);
        if (dayKey) workedDaysSet.add(dayKey);
      };

      if (shifts.length > 0) {
        for (const s of shifts) {
          console.log('[PAYROLL] Processing shift:', s.id, 'targetId:', s.targetId, 'ratePerHour:', s.ratePerHour);
          // Nếu không có targetId hoặc ratePerHour, dùng giá trị mặc định
          const rate = s.ratePerHour ? parseFloat(s.ratePerHour) : (parseFloat(config.basicSalaryFixed || '6000000.00') / (parseInt(config.standardWorkDays || '26', 10) * 8));
          const nightMul = s.nightRateMultiplier ? parseFloat(s.nightRateMultiplier) : 1.3;
          const otMul = s.otRateMultiplier ? parseFloat(s.otRateMultiplier) : 1.5;

          const startAt = vnDateTimeToUtc(s.shiftDate, s.startTime);
          let endAt = vnDateTimeToUtc(s.shiftDate, s.endTime);
          console.log('[PAYROLL] Shift time:', { shiftDate: s.shiftDate, startTime: s.startTime, endTime: s.endTime, startAt, endAt });
          if (!startAt || !endAt) {
            console.log('[PAYROLL] SKIPPING shift - invalid startAt/endAt');
            continue;
          }
          if (endAt.getTime() <= startAt.getTime()) endAt = new Date(endAt.getTime() + 24 * 60 * 60 * 1000);

          const windowStart = new Date(startAt.getTime() - 6 * 60 * 60 * 1000);
          const windowEnd = new Date(endAt.getTime() + 10 * 60 * 60 * 1000);
          console.log('[PAYROLL] Searching checkins between', windowStart, 'and', windowEnd, 'targetId', s.targetId);
          
          const related = checkins.filter((c) => c.targetId === s.targetId && c.checkTime >= windowStart && c.checkTime <= windowEnd);
          console.log('[PAYROLL] Found related checkins:', related.length);
          
          const inC = related.find((c) => c.checkType === 'checkin');
          const outC = [...related].reverse().find((c) => c.checkType === 'checkout');
          console.log('[PAYROLL] Checkin found:', !!inC, 'Checkout found:', !!outC);
          
          if (!inC || !outC) {
            console.log('[PAYROLL] SKIPPING shift - missing checkin or checkout');
            continue;
          }

          addFromInterval({
            start: inC.checkTime,
            end: outC.checkTime,
            rate: rate,
            nightMul: nightMul,
            otMul: otMul,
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

      // Thêm tất cả các ngày có ít nhất 1 checkin vào workedDaysSet (để tính ngày đi làm thực tế chính xác hơn)
      for (const c of checkins) {
        const dayKey = toVietnamKey(c.checkTime);
        if (dayKey) workedDaysSet.add(dayKey);
      }

      const totalHours = Math.round((totalMinutes / 60) * 100) / 100;
      const otHours = Math.round((otMinutes / 60) * 100) / 100;
      const normalHours = Math.max(0, Math.round(((totalMinutes - otMinutes) / 60) * 100) / 100);
      const nightHours = Math.round((nightMinutes / 60) * 100) / 100;

      const basicSalaryFixed = parseFloat(config.basicSalaryFixed || '6000000.00');
      const standardWorkDays = parseInt(config.standardWorkDays || '26', 10);
      const actualWorkDays = workedDaysSet.size;
      const allowedLeaveDays = parseInt(config.allowedLeaveDays || '4', 10);
      
      const approvedLeaveDays = leaveRequests.filter(r => r.status === 'approved').length;
      const unapprovedLeaveDays = Math.max(0, standardWorkDays - actualWorkDays - approvedLeaveDays);
      
      const hasNightShift = shifts.some(s => s.isNightShift === 1) || (nightMinutes > 0);
      const allowance = hasNightShift ? 0.00 : parseFloat(config.allowanceAmount || '1200000.00');
      const nightShiftAllowance = hasNightShift ? parseFloat(config.nightShiftAllowanceAmount || '2000000.00') : 0.00;
      
      const attendanceBonus = (unapprovedLeaveDays === 0 && lateMinutes === 0 && earlyMinutes === 0) 
        ? parseFloat(config.attendanceBonusAmount || '200000.00') 
        : 0.00;
      
      const overtimePay = otHours * parseFloat(config.overtimeRatePerHour || '25000.00');
      const lateDeduction = lateMinutes * (basicSalaryFixed / (standardWorkDays * 8 * 60));
      const unapprovedLeaveDeduction = unapprovedLeaveDays * (basicSalaryFixed / standardWorkDays);
      
      // Kết hợp cả hai cách tính lương: lương cố định + phụ cấp + tăng ca + chuyên cần - phạt
      const totalSalaryNewRules = Math.max(0, Math.round(
        basicSalaryFixed + 
        allowance + 
        nightShiftAllowance + 
        attendanceBonus + 
        overtimePay - 
        lateDeduction - 
        unapprovedLeaveDeduction
      ));
      // Hoặc dùng lương tính từ ca làm (nếu có) + các phụ cấp khác - bạn chọn cách nào hợp lý hơn
      // const totalSalaryFromShifts = Math.max(0, Math.round(
      //   baseSalary + otSalary + nightSalary + allowance + nightShiftAllowance + attendanceBonus - penalty
      // ));
      let totalSalary = totalSalaryNewRules;

      console.log('[PAYROLL] User', userId, 'Calculated (NEW RULES):', { 
        basicSalaryFixed, standardWorkDays, actualWorkDays, 
        allowedLeaveDays, approvedLeaveDays, unapprovedLeaveDays, 
        allowance, nightShiftAllowance, attendanceBonus, 
        overtimePay, lateDeduction, unapprovedLeaveDeduction, 
        totalSalary 
      });

      await pool.request()
        .input('userId', sql.Int, userId)
        .input('my', sql.NVarChar, formattedMonthYear)
        .query('DELETE FROM Payroll WHERE userId = @userId AND monthYear = @my');

      await pool.request()
        .input('userId', sql.Int, userId)
        .input('monthYear', sql.NVarChar, formattedMonthYear)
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
        .input('basicSalaryFixed', sql.Decimal(18, 2), basicSalaryFixed)
        .input('standardWorkDays', sql.Int, standardWorkDays)
        .input('actualWorkDays', sql.Int, actualWorkDays)
        .input('allowedLeaveDays', sql.Int, allowedLeaveDays)
        .input('unapprovedLeaveDays', sql.Int, unapprovedLeaveDays)
        .input('nightShiftAllowance', sql.Decimal(18, 2), nightShiftAllowance)
        .input('attendanceBonus', sql.Decimal(18, 2), attendanceBonus)
        .input('overtimePay', sql.Decimal(18, 2), overtimePay)
        .input('lateDeduction', sql.Decimal(18, 2), lateDeduction)
        .input('unapprovedLeaveDeduction', sql.Decimal(18, 2), unapprovedLeaveDeduction)
        .query(`
          INSERT INTO Payroll (
            userId, monthYear, totalHours, normalHours, otHours, nightHours, lateMinutes, earlyMinutes,
            baseSalary, otSalary, nightSalary, allowance, penalty, totalSalary, status,
            basicSalaryFixed, standardWorkDays, actualWorkDays, allowedLeaveDays, unapprovedLeaveDays,
            nightShiftAllowance, attendanceBonus, overtimePay, lateDeduction, unapprovedLeaveDeduction
          )
          VALUES (
            @userId, @monthYear, @totalHours, @normalHours, @otHours, @nightHours, @lateMinutes, @earlyMinutes,
            @baseSalary, @otSalary, @nightSalary, @allowance, @penalty, @totalSalary, @status,
            @basicSalaryFixed, @standardWorkDays, @actualWorkDays, @allowedLeaveDays, @unapprovedLeaveDays,
            @nightShiftAllowance, @attendanceBonus, @overtimePay, @lateDeduction, @unapprovedLeaveDeduction
          )
        `);
      console.log('[PAYROLL] User', userId, 'Payroll saved to DB!');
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
    const newEquipment = rowRes.recordset[0];
    broadcastEvent('equipment:created', newEquipment);

    res.json(newEquipment);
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
    const updatedEquipment = rowRes.recordset[0];
    broadcastEvent('equipment:updated', updatedEquipment);

    res.json(updatedEquipment);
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

      const existing = await r.query('SELECT TOP 1 imageUrl, equipmentCode FROM Equipment WHERE id = @id');
      if (!existing.recordset[0]) {
        await tx.rollback();
        return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
      }

      const filePaths = [];
      const equipImg = existing.recordset[0]?.imageUrl;
      if (equipImg) filePaths.push(equipImg);
      const equipCode = existing.recordset[0]?.equipmentCode;
      r.input('code', sql.NVarChar, equipCode);

      const reportPhotos = await r.query("IF OBJECT_ID('dbo.EquipmentReport','U') IS NOT NULL SELECT photoUri FROM EquipmentReport WHERE CAST(equipmentId AS NVARCHAR(50)) = CAST(@id AS NVARCHAR(50)) OR equipmentId = @code ELSE SELECT CAST(NULL AS NVARCHAR(500)) AS photoUri WHERE 1=0");
      for (const row of reportPhotos.recordset) if (row.photoUri) filePaths.push(row.photoUri);
      const reportPhotos2 = await r.query("IF OBJECT_ID('dbo.EquipmentReports','U') IS NOT NULL SELECT photoUri FROM EquipmentReports WHERE equipmentId = @id ELSE SELECT CAST(NULL AS NVARCHAR(500)) AS photoUri WHERE 1=0");
      for (const row of reportPhotos2.recordset) if (row.photoUri) filePaths.push(row.photoUri);

      await r.query("IF OBJECT_ID('dbo.EquipmentAssignments','U') IS NOT NULL DELETE FROM EquipmentAssignments WHERE equipmentId = @id");
      await r.query("IF OBJECT_ID('dbo.EquipmentReport','U') IS NOT NULL DELETE FROM EquipmentReport WHERE CAST(equipmentId AS NVARCHAR(50)) = CAST(@id AS NVARCHAR(50)) OR equipmentId = @code");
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

      broadcastEvent('equipment:deleted', { id: id });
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

      await r.query(`UPDATE EquipmentAssignments SET status = 'inactive', returnedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE equipmentId = @equipmentId AND status = 'active'`);
      await r.query(`INSERT INTO EquipmentAssignments (equipmentId, userId, assignedAt, status) VALUES (@equipmentId, @userId, SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'), 'active')`);
      await r.query("UPDATE Equipment SET status = 'assigned' WHERE id = @equipmentId");

      r.input('msg', sql.NVarChar, `${equip.name}`);
      await r.query(`
        INSERT INTO Notifications (title, message, type, userId)
        VALUES (N'Bạn được cấp thiết bị', @msg, 'equipment_assign', @userId)
      `);

      const updatedEquipRes = await r.query(`SELECT e.*, c.name as categoryName, u.fullName as assignedToName FROM Equipment e LEFT JOIN EquipmentCategories c ON e.categoryId = c.id LEFT JOIN EquipmentAssignments ea ON e.id = ea.equipmentId AND ea.status = 'active' LEFT JOIN Users u ON ea.userId = u.id WHERE e.id = @equipmentId`);
      const updatedEquipment = updatedEquipRes.recordset[0];
      await tx.commit();
      broadcastEvent('equipment:updated', updatedEquipment);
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

      await r.query("UPDATE EquipmentAssignments SET status = 'inactive', returnedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE equipmentId = @equipmentId AND status = 'active'");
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

      const updatedEquipRes = await r.query(`SELECT e.*, c.name as categoryName, NULL as assignedToName FROM Equipment e LEFT JOIN EquipmentCategories c ON e.categoryId = c.id WHERE e.id = @equipmentId`);
      const updatedEquipment = updatedEquipRes.recordset[0];
      await tx.commit();
      broadcastEvent('equipment:updated', updatedEquipment);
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
    const checkinsToday = await pool.request().query("SELECT COUNT(*) as total FROM CheckIns WHERE CAST(checkTime AS DATE) = CAST(SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') AS DATE)");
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
      .query(`UPDATE EquipmentReport SET status = 'approved', reviewedBy = @adminId, reviewedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE id = @id`);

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
      .query(`UPDATE EquipmentReport SET status = 'rejected', reviewedBy = @adminId, reviewedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE id = @id`);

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
// ===================== SYSTEM CONFIG =====================
app.get('/api/admin/system-config', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const config = await getSystemConfig();
    res.json(config);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/admin/system-config', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const updates = req.body;
    
    for (const [key, value] of Object.entries(updates)) {
      await pool.request()
        .input('key', sql.NVarChar, key)
        .input('value', sql.NVarChar, String(value))
        .query(`
          IF EXISTS (SELECT 1 FROM SystemConfig WHERE configKey = @key)
            UPDATE SystemConfig SET configValue = @value, updatedAt = GETDATE() WHERE configKey = @key
          ELSE
            INSERT INTO SystemConfig (configKey, configValue) VALUES (@key, @value)
        `);
    }
    
    const updatedConfig = await getSystemConfig();
    res.json(updatedConfig);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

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
      const checkinFiles = await r.query('SELECT photoUri, originalPhotoUri, displayPhotoUri FROM CheckIns WHERE userId = @id');
      for (const row of checkinFiles.recordset) {
        if (row.displayPhotoUri) filePaths.push(row.displayPhotoUri);
        if (row.originalPhotoUri) filePaths.push(row.originalPhotoUri);
        if (row.photoUri) filePaths.push(row.photoUri);
      }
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
    const { date, targetId, monthYear } = req.query;
    let query = `SELECT s.*, u.fullName, u.userCode, t.name as targetName 
                 FROM Shifts s 
                 LEFT JOIN Users u ON s.userId = u.id 
                 LEFT JOIN Targets t ON s.targetId = t.id 
                 WHERE 1=1`;
    const request = pool.request();
    
    if (date) {
      query += ` AND s.shiftDate = @date`;
      request.input('date', sql.Date, date);
    } else if (monthYear) {
      const [month, year] = String(monthYear).split('/');
      const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
      const endDate = `${year}-${String(parseInt(month) + 1).padStart(2, '0')}-01`;
      query += ` AND s.shiftDate >= @startDate AND s.shiftDate < @endDate`;
      request.input('startDate', sql.Date, startDate);
      request.input('endDate', sql.Date, endDate);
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

// ============== HÀM HỖ TRỢ KIỂM TRA CA LÀM ==============

/** Chuyển thời gian HH:MM thành phút */
function timeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Kiểm tra trùng lặp thời gian giữa 2 ca */
function checkTimeOverlap(existingShifts, newStartTime, newEndTime, newDate, excludeShiftId = null) {
  const newStart = timeToMinutes(newStartTime);
  const newEnd = timeToMinutes(newEndTime);
  const isNightShift = newEnd <= newStart;

  for (const shift of existingShifts) {
    if (excludeShiftId && shift.id === excludeShiftId) continue;
    if (shift.shiftDate !== newDate) continue;

    const existingStart = timeToMinutes(shift.startTime);
    const existingEnd = timeToMinutes(shift.endTime);
    const existingIsNightShift = existingEnd <= existingStart;

    let overlaps = false;

    if (!isNightShift && !existingIsNightShift) {
      overlaps = !(newEnd <= existingStart || newStart >= existingEnd);
    } else if (isNightShift && !existingIsNightShift) {
      overlaps = !(24 * 60 <= existingStart || newStart >= existingEnd);
    } else if (!isNightShift && existingIsNightShift) {
      overlaps = !(newEnd <= 0 || 0 >= existingEnd);
    } else {
      overlaps = true;
    }

    if (overlaps) {
      return {
        valid: false,
        reason: 'overlap',
        message: `Ca làm mới trùng lặp thời gian với ca "${shift.name}" (${shift.startTime} - ${shift.endTime})`,
        conflictingShift: shift
      };
    }
  }
  return { valid: true };
}

/** Kiểm tra thời gian nghỉ giữa các ca */
function checkRestTime(existingShifts, newStartTime, newDate, restHours = 8) {
  const restMinutes = restHours * 60;
  
  function dateToMinutes(dateStr) {
    const [year, month, day] = dateStr.split('-').map(Number);
    return new Date(year, month - 1, day).getTime() / (1000 * 60);
  }

  const newStartMinutes = dateToMinutes(newDate) + timeToMinutes(newStartTime);

  for (const shift of existingShifts) {
    const shiftDateMinutes = dateToMinutes(shift.shiftDate);
    const shiftEndMinutes = shiftDateMinutes + timeToMinutes(shift.endTime);
    const actualEndMinutes = shift.endTime <= shift.startTime 
      ? shiftEndMinutes + 24 * 60 
      : shiftEndMinutes;

    const timeBetween = newStartMinutes - actualEndMinutes;
    
    if (timeBetween > 0 && timeBetween < restMinutes) {
      const hoursAvailable = Math.round(timeBetween / 60 * 10) / 10;
      return {
        valid: false,
        reason: 'insufficient_rest',
        message: `Thời gian nghỉ giữa ca "${shift.name}" và ca mới chỉ là ${hoursAvailable} tiếng (yêu cầu ${restHours} tiếng)`,
        restTimeNeeded: restHours,
        restTimeAvailable: hoursAvailable,
        previousShift: shift
      };
    }
  }
  return { valid: true };
}

app.post('/api/admin/shifts', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const { name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, shiftDates, status, skipWarnings } = req.body;
    const pool = await getPool();
    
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

    const datesToProcess = shiftDates && Array.isArray(shiftDates) ? shiftDates : [shiftDate];
    
    // Lấy tất cả ca làm hiện có của nhân viên (nếu có) để kiểm tra
    let allExistingShifts = [];
    if (userId) {
      const allShiftsRes = await pool.request()
        .input('userId', sql.Int, userId)
        .query('SELECT * FROM Shifts WHERE userId = @userId ORDER BY shiftDate, startTime');
      allExistingShifts = allShiftsRes.recordset;
    }
    
    const createdShifts = [];
    const warnings = [];
    const errors = [];
    
    for (let i = 0; i < datesToProcess.length; i++) {
      const currentDate = datesToProcess[i];
      
      if (userId) {
        // Kiểm tra trùng lặp thời gian
        const overlapCheck = checkTimeOverlap(allExistingShifts, formattedStartTime, formattedEndTime, currentDate);
        if (!overlapCheck.valid) {
          errors.push({ date: currentDate, message: overlapCheck.message });
          continue;
        }
        
        // Kiểm tra thời gian nghỉ
        const restCheck = checkRestTime(allExistingShifts, formattedStartTime, currentDate, 8);
        if (!restCheck.valid && !skipWarnings) {
          warnings.push({ date: currentDate, message: restCheck.message });
        }
      }
      
      const codeResult = await pool.request().query("SELECT COUNT(*) as cnt FROM Shifts");
      const count = codeResult.recordset[0].cnt;
      const shiftCode = `CA${String(count + 1 + createdShifts.length).padStart(3, '0')}`;
      
      await pool.request()
        .input('code', sql.NVarChar, shiftCode)
        .input('name', sql.NVarChar, name)
        .input('startTime', sql.NVarChar, formattedStartTime)
        .input('endTime', sql.NVarChar, formattedEndTime)
        .input('isNight', sql.Bit, isNightShift || 0)
        .input('isOT', sql.Bit, isOvertime || 0)
        .input('targetId', sql.Int, targetId || null)
        .input('userId', sql.Int, userId || null)
        .input('shiftDate', sql.Date, currentDate)
        .input('status', sql.NVarChar, status === 'confirmed' ? 'confirmed' : 'scheduled')
        .query(`INSERT INTO Shifts (shiftCode, name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, status)
                 VALUES (@code, @name, CAST(@startTime AS TIME), CAST(@endTime AS TIME), @isNight, @isOT, @targetId, @userId, @shiftDate, @status)`);
      
      // Get the full shift data to broadcast
      const shiftResult = await pool.request()
        .input('code', sql.NVarChar, shiftCode)
        .query(`SELECT s.*, u.fullName, u.userCode, t.name as targetName 
                FROM Shifts s 
                LEFT JOIN Users u ON s.userId = u.id 
                LEFT JOIN Targets t ON s.targetId = t.id 
                WHERE s.shiftCode = @code`);
      const newShift = shiftResult.recordset[0];
      if (newShift) {
        createdShifts.push(newShift);
        allExistingShifts.push(newShift);
        broadcastEvent('shift:created', newShift);
      }
      
      if (userId) {
        const notifInsert = await pool.request()
          .input('title', sql.NVarChar, 'Ca làm mới')
          .input('msg', sql.NVarChar, `Bạn được phân ca ${name} vào ngày ${currentDate}`)
          .input('type', sql.NVarChar, 'shift')
          .input('userId', sql.Int, userId)
          .query(`INSERT INTO Notifications (title, message, type, userId, isRead) VALUES (@title, @msg, @type, @userId, 0);
                  SELECT SCOPE_IDENTITY() as id;`);
        const notifId = notifInsert.recordset[0]?.id;
        const notifResult = await pool.request().input('notifId', sql.Int, notifId).query('SELECT * FROM Notifications WHERE id = @notifId');
        if (notifResult.recordset[0]) {
          broadcastEvent('notification:new', notifResult.recordset[0]);
        }
      }
    }
    
    // Trả về kết quả
    const response = {
      message: errors.length > 0 
        ? `Đã tạo ${createdShifts.length} ca làm, có ${errors.length} lỗi và ${warnings.length} cảnh báo`
        : warnings.length > 0
        ? `Đã tạo ${createdShifts.length} ca làm, có ${warnings.length} cảnh báo`
        : `Đã tạo ${createdShifts.length} ca làm thành công`,
      createdCount: createdShifts.length,
      createdShifts,
      warnings,
      errors
    };
    
    res.json(response);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/admin/shifts/:id', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const { name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, status, skipWarnings } = req.body;
    const pool = await getPool();
    const shiftId = parseInt(req.params.id, 10);
    
    const formatTime = (timeStr) => {
      if (!timeStr) return null;
      const parts = timeStr.split(':');
      if (parts.length >= 2) {
        return `${parts[0]}:${parts[1]}`;
      }
      return timeStr;
    };

    // Lấy thông tin ca làm cũ
    const oldShiftRes = await pool.request()
      .input('id', sql.Int, shiftId)
      .query('SELECT * FROM Shifts WHERE id = @id');
    const oldShift = oldShiftRes.recordset[0];
    
    if (!oldShift) {
      return res.status(404).json({ error: 'Không tìm thấy ca làm' });
    }

    const formattedStartTime = startTime ? formatTime(startTime) : oldShift.startTime;
    const formattedEndTime = endTime ? formatTime(endTime) : oldShift.endTime;
    const finalUserId = userId !== undefined ? userId : oldShift.userId;
    const finalShiftDate = shiftDate || oldShift.shiftDate;
    
    // Kiểm tra validation nếu có thay đổi về userId, thời gian hoặc ngày
    if (finalUserId) {
      const allShiftsRes = await pool.request()
        .input('userId', sql.Int, finalUserId)
        .query('SELECT * FROM Shifts WHERE userId = @userId ORDER BY shiftDate, startTime');
      const allExistingShifts = allShiftsRes.recordset;
      
      // Kiểm tra trùng lặp (loại trừ chính ca này)
      const overlapCheck = checkTimeOverlap(allExistingShifts, formattedStartTime, formattedEndTime, finalShiftDate, shiftId);
      if (!overlapCheck.valid) {
        return res.status(400).json({ 
          error: overlapCheck.message,
          reason: overlapCheck.reason,
          conflictingShift: overlapCheck.conflictingShift
        });
      }
      
      // Kiểm tra thời gian nghỉ
      const restCheck = checkRestTime(allExistingShifts, formattedStartTime, finalShiftDate, 8);
      if (!restCheck.valid && !skipWarnings) {
        // Chỉ cảnh báo, không chặn nếu có skipWarnings
      }
    }

    await pool.request()
      .input('id', sql.Int, shiftId)
      .input('name', sql.NVarChar, name || null)
      .input('startTime', sql.NVarChar, formattedStartTime)
      .input('endTime', sql.NVarChar, formattedEndTime)
      .input('isNight', sql.Bit, isNightShift !== undefined ? isNightShift : null)
      .input('isOT', sql.Bit, isOvertime !== undefined ? isOvertime : null)
      .input('targetId', sql.Int, targetId || null)
      .input('userId', sql.Int, userId !== undefined ? userId : null)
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
    
    // Get updated shift and broadcast
    const updatedShiftResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`SELECT s.*, u.fullName, u.userCode, t.name as targetName 
              FROM Shifts s 
              LEFT JOIN Users u ON s.userId = u.id 
              LEFT JOIN Targets t ON s.targetId = t.id 
              WHERE s.id = @id`);
    const updatedShift = updatedShiftResult.recordset[0];
    if (updatedShift) {
      broadcastEvent('shift:updated', updatedShift);
    }
    
    res.json({ message: 'Cập nhật ca làm thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/admin/shifts/:id', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const shiftId = parseInt(req.params.id, 10);
    const pool = await getPool();
    await pool.request().input('id', sql.Int, shiftId).query('DELETE FROM Shifts WHERE id = @id');
    broadcastEvent('shift:deleted', { id: shiftId });
    res.json({ message: 'Xóa ca làm thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/admin/shifts/user/:userId/month/:monthYear', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const { userId, monthYear } = req.params;
    const [month, year] = String(monthYear).split('/');
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const endDate = `${year}-${String(parseInt(month) + 1).padStart(2, '0')}-01`;
    
    const pool = await getPool();
    const deleteResult = await pool.request()
      .input('userId', sql.Int, parseInt(userId, 10))
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate)
      .query('DELETE FROM Shifts WHERE userId = @userId AND shiftDate >= @startDate AND shiftDate < @endDate');
    
    res.json({ message: `Đã xóa ${deleteResult.rowsAffected[0]} ca làm` });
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
    
    // Get the new target and broadcast
    const targetResult = await pool.request()
      .input('code', sql.NVarChar, targetCode)
      .query('SELECT * FROM Targets WHERE targetCode = @code');
    const newTarget = targetResult.recordset[0];
    if (newTarget) {
      broadcastEvent('target:created', {
        id: newTarget.id,
        targetCode: newTarget.targetCode,
        name: newTarget.name,
        address: newTarget.address || `${newTarget.latitude}, ${newTarget.longitude}`,
        lat: parseFloat(newTarget.latitude),
        lng: parseFloat(newTarget.longitude),
        radius: newTarget.radiusMeters || 50,
        ratePerHour: parseFloat(newTarget.ratePerHour),
      });
    }
    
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
    
    // Get updated target and broadcast
    const updatedTargetResult = await pool.request().input('id', sql.Int, targetId).query('SELECT * FROM Targets WHERE id = @id');
    const updatedTarget = updatedTargetResult.recordset[0];
    if (updatedTarget) {
      broadcastEvent('target:updated', {
        id: updatedTarget.id,
        targetCode: updatedTarget.targetCode,
        name: updatedTarget.name,
        address: updatedTarget.address || `${updatedTarget.latitude}, ${updatedTarget.longitude}`,
        lat: parseFloat(updatedTarget.latitude),
        lng: parseFloat(updatedTarget.longitude),
        radius: updatedTarget.radiusMeters || 50,
        ratePerHour: parseFloat(updatedTarget.ratePerHour),
      });
    }
    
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
    
    broadcastEvent('target:deleted', { id: targetId });
    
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
      .query(`UPDATE TargetAssignments SET status = 'inactive', revokedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE userId = @userId AND status = 'active'`);
    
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
      .query(`UPDATE TargetAssignments SET status = 'inactive', revokedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE userId = @userId AND status = 'active'`);
    res.json({ message: 'Hủy điều động thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ============== API HỆ THỐNG LỊCH LÀM MỚI ==============

// API: Cập nhật các mẫu ca làm (đồng bộ giờ đúng)
app.post('/api/shift-templates/sync', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request().query(`
      MERGE INTO ShiftTemplates AS target
      USING (VALUES 
        (1, N'Ca sáng', '06:00:00', '14:00:00', 0),
        (2, N'Ca chiều', '14:00:00', '22:00:00', 0),
        (3, N'Ca đêm', '22:00:00', '06:00:00', 1)
      ) AS source (id, name, startTime, endTime, isNightShift)
      ON target.id = source.id
      WHEN MATCHED THEN
        UPDATE SET 
          name = source.name,
          startTime = source.startTime,
          endTime = source.endTime,
          isNightShift = source.isNightShift
      WHEN NOT MATCHED THEN
        INSERT (name, startTime, endTime, isNightShift)
        VALUES (source.name, source.startTime, source.endTime, source.isNightShift);
    `);
    console.log("✅ Shift templates synchronized manually");
    res.json({ message: 'Đã đồng bộ các mẫu ca làm thành công' });
  } catch (e) {
    console.error("❌ Error syncing shift templates:", e);
    res.status(500).json({ error: e.message });
  }
});

// API: Lấy danh sách mẫu ca làm
app.get('/api/shift-templates', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query('SELECT * FROM ShiftTemplates WHERE isActive = 1 ORDER BY id');
    
    // Định dạng thời gian cho tất cả các mẫu
    function formatTimeField(timeVal) {
      if (timeVal instanceof Date) {
        const h = String(timeVal.getUTCHours()).padStart(2, '0');
        const m = String(timeVal.getUTCMinutes()).padStart(2, '0');
        const s = String(timeVal.getUTCSeconds()).padStart(2, '0');
        return `${h}:${m}:${s}`;
      }
      return String(timeVal || '');
    }
    
    const formattedData = result.recordset.map(row => ({
      ...row,
      startTime: formatTimeField(row.startTime),
      endTime: formatTimeField(row.endTime)
    }));
    
    res.json(formattedData);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// API: Lấy tất cả phân ca theo tháng
app.get('/api/shift-assignments/:monthYear', authMiddleware, async (req, res) => {
  try {
    const { monthYear } = req.params;
    const pool = await getPool();
    const result = await pool.request()
      .input('monthYear', sql.NVarChar, monthYear)
      .query(`
        SELECT esa.*, 
               st.name as shiftName, st.startTime, st.endTime, st.isNightShift,
               u.fullName, u.userCode, u.phone,
               t.name as targetName
        FROM EmployeeShiftAssignments esa
        LEFT JOIN ShiftTemplates st ON esa.shiftTemplateId = st.id
        LEFT JOIN Users u ON esa.userId = u.id
        LEFT JOIN Targets t ON esa.targetId = t.id
        WHERE esa.monthYear = @monthYear
        ORDER BY u.fullName
      `);
    
    // Định dạng thời gian cho tất cả các bản ghi
    function formatTimeField(timeVal) {
      if (timeVal instanceof Date) {
        const h = String(timeVal.getUTCHours()).padStart(2, '0');
        const m = String(timeVal.getUTCMinutes()).padStart(2, '0');
        const s = String(timeVal.getUTCSeconds()).padStart(2, '0');
        return `${h}:${m}:${s}`;
      }
      return String(timeVal || '');
    }
    
    const formattedData = result.recordset.map(row => ({
      ...row,
      startTime: formatTimeField(row.startTime),
      endTime: formatTimeField(row.endTime)
    }));
    
    res.json(formattedData);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// API: Lấy phân ca của bản thân theo tháng
app.get('/api/my-shift-assignments/:monthYear', authMiddleware, async (req, res) => {
  try {
    const { monthYear } = req.params;
    console.log('📋 [API] Getting shift assignment for user:', req.user.id, 'monthYear:', monthYear);
    const pool = await getPool();
    const result = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('monthYear', sql.NVarChar, monthYear)
      .query(`
        SELECT esa.*, 
               st.name as shiftName, st.startTime, st.endTime, st.isNightShift,
               t.name as targetName
        FROM EmployeeShiftAssignments esa
        LEFT JOIN ShiftTemplates st ON esa.shiftTemplateId = st.id
        LEFT JOIN Targets t ON esa.targetId = t.id
        WHERE esa.userId = @userId AND esa.monthYear = @monthYear
      `);
    
    console.log('📋 [API] Found shift assignment:', result.recordset[0]);
    
    // Định dạng startTime và endTime nếu là Date object - KHÔNG dùng múi giờ!
    let assignment = result.recordset[0] || null;
    if (assignment) {
      function formatTimeField(timeVal) {
        if (timeVal instanceof Date) {
          // Lấy giá trị tuyệt đối từ Date object, KHÔNG dùng múi giờ local!
          // Vì mssql trả về TIME như Date với ngày 1900-01-01
          const h = String(timeVal.getUTCHours()).padStart(2, '0');
          const m = String(timeVal.getUTCMinutes()).padStart(2, '0');
          const s = String(timeVal.getUTCSeconds()).padStart(2, '0');
          return `${h}:${m}:${s}`;
        }
        return String(timeVal || '');
      }
      assignment.startTime = formatTimeField(assignment.startTime);
      assignment.endTime = formatTimeField(assignment.endTime);
    }
    
    res.json(assignment);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// API: Lấy ca làm của bản thân theo tháng
app.get('/api/my-shifts/:monthYear', authMiddleware, async (req, res) => {
  try {
    const { monthYear } = req.params;
    const [month, year] = String(monthYear).split('/');
    const monthStart = `${year}-${month}-01`;
    const monthEnd = `${year}-${String(parseInt(month) + 1).padStart(2, '0')}-01`;
    
    const pool = await getPool();
    const result = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('startDate', sql.Date, monthStart)
      .input('endDate', sql.Date, monthEnd)
      .query(`
        SELECT s.*, t.name as targetName
        FROM Shifts s
        LEFT JOIN Targets t ON s.targetId = t.id
        WHERE s.userId = @userId 
          AND s.shiftDate >= @startDate 
          AND s.shiftDate < @endDate
        ORDER BY s.shiftDate ASC
      `);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// API: Thêm/cập nhật phân ca cho nhân viên
app.post('/api/shift-assignments', authMiddleware, adminOrLeaderMiddleware, async (req, res) => {
  try {
    const { assignments, monthYear } = req.body;
    const pool = await getPool();
    const results = [];
    
    const [month, year] = String(monthYear).split('/');
    const startDate = new Date(parseInt(year), parseInt(month) - 1, 1);
    const endDate = new Date(parseInt(year), parseInt(month), 1);
    const numDays = new Date(parseInt(year), parseInt(month), 0).getDate();
    
    const userIds = [];
    
    for (const assignment of assignments) {
      const { userId, shiftTemplateId, targetId, overtimeHours } = assignment;
      userIds.push(userId);
      
      // Get shift template details
      const templateRes = await pool.request()
        .input('id', sql.Int, shiftTemplateId)
        .query('SELECT * FROM ShiftTemplates WHERE id = @id');
      const template = templateRes.recordset[0];
      console.log('📋 Template data:', template);
      console.log('📋 template.startTime type:', typeof template.startTime, 'value:', template.startTime);
      console.log('📋 template.endTime type:', typeof template.endTime, 'value:', template.endTime);
      if (!template) {
        continue;
      }
      
      // Định dạng thời gian từ đối tượng Date (mssql trả về TIME như Date)
      function formatTimeFromDate(timeValue) {
        if (timeValue instanceof Date) {
          // Lấy giờ, phút, giây từ Date
          const hours = String(timeValue.getHours()).padStart(2, '0');
          const minutes = String(timeValue.getMinutes()).padStart(2, '0');
          const seconds = String(timeValue.getSeconds()).padStart(2, '0');
          return `${hours}:${minutes}:${seconds}`;
        }
        // Nếu đã là string, đảm bảo có :ss
        let timeStr = String(timeValue);
        if (timeStr.length === 5 && timeStr.includes(':')) {
          return timeStr + ':00';
        }
        return timeStr;
      }
      
      const startTimeStr = formatTimeFromDate(template.startTime);
      const endTimeStr = formatTimeFromDate(template.endTime);
      console.log('✅ Formatted times:', { startTimeStr, endTimeStr });
      
      // Kiểm tra xem đã có phân ca cho nhân viên này tháng này chưa
      const existing = await pool.request()
        .input('userId', sql.Int, userId)
        .input('monthYear', sql.NVarChar, monthYear)
        .query('SELECT * FROM EmployeeShiftAssignments WHERE userId = @userId AND monthYear = @monthYear');
      
      if (existing.recordset.length > 0) {
        // Cập nhật
        await pool.request()
          .input('id', sql.Int, existing.recordset[0].id)
          .input('shiftTemplateId', sql.Int, shiftTemplateId)
          .input('targetId', sql.Int, targetId || null)
          .input('overtimeHours', sql.Int, overtimeHours || 0)
          .input('assignedBy', sql.Int, req.user.id)
          .query(`
            UPDATE EmployeeShiftAssignments 
            SET shiftTemplateId = @shiftTemplateId, 
                targetId = @targetId,
                overtimeHours = @overtimeHours,
                assignedBy = @assignedBy,
                assignedAt = GETDATE()
            WHERE id = @id
          `);
        results.push({ userId, action: 'updated' });
      } else {
        // Thêm mới
        await pool.request()
          .input('userId', sql.Int, userId)
          .input('shiftTemplateId', sql.Int, shiftTemplateId)
          .input('monthYear', sql.NVarChar, monthYear)
          .input('targetId', sql.Int, targetId || null)
          .input('overtimeHours', sql.Int, overtimeHours || 0)
          .input('assignedBy', sql.Int, req.user.id)
          .query(`
            INSERT INTO EmployeeShiftAssignments (userId, shiftTemplateId, monthYear, targetId, overtimeHours, assignedBy)
            VALUES (@userId, @shiftTemplateId, @monthYear, @targetId, @overtimeHours, @assignedBy)
          `);
        results.push({ userId, action: 'created' });
      }
      
      // Trước khi xóa Shifts, cập nhật CheckIns để set shiftId = NULL (vì ràng buộc khóa ngoại)
      const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
      const monthEnd = `${year}-${String(parseInt(month) + 1).padStart(2, '0')}-01`;
      
      // Cập nhật CheckIns bằng JOIN (an toàn, không nối chuỗi)
      await pool.request()
        .input('userId', sql.Int, userId)
        .input('startDate', sql.Date, monthStart)
        .input('endDate', sql.Date, monthEnd)
        .query(`
          UPDATE CheckIns 
          SET shiftId = NULL 
          WHERE shiftId IN (
            SELECT id FROM Shifts 
            WHERE userId = @userId 
            AND shiftDate >= @startDate 
            AND shiftDate < @endDate
          )
        `);
      
      // Bây giờ mới xóa Shifts
      await pool.request()
        .input('userId', sql.Int, userId)
        .input('startDate', sql.Date, monthStart)
        .input('endDate', sql.Date, monthEnd)
        .query('DELETE FROM Shifts WHERE userId = @userId AND shiftDate >= @startDate AND shiftDate < @endDate');
      
      // Generate shifts for all days in the month
      const codeResult = await pool.request().query("SELECT ISNULL(MAX(id), 0) as maxId FROM Shifts");
      let shiftCodeCount = codeResult.recordset[0].maxId;
      
      for (let day = 1; day <= numDays; day++) {
        const shiftDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const shiftCode = `CA${String(shiftCodeCount + 1).padStart(3, '0')}`;
        shiftCodeCount++;
        
        console.log('📝 Inserting shift:', {
          shiftCode,
          name: template.name,
          startTimeStr,
          endTimeStr,
          isNightShift: template.isNightShift || 0,
          targetId,
          userId,
          shiftDate
        });
        
        await pool.request()
          .input('code', sql.NVarChar, shiftCode)
          .input('name', sql.NVarChar, template.name)
          .input('startTime', sql.NVarChar, startTimeStr)
          .input('endTime', sql.NVarChar, endTimeStr)
          .input('isNight', sql.Bit, template.isNightShift || 0)
          .input('targetId', sql.Int, targetId || null)
          .input('userId', sql.Int, userId)
          .input('shiftDate', sql.Date, shiftDate)
          .query(`INSERT INTO Shifts (shiftCode, name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, status)
                   VALUES (@code, @name, CAST(@startTime AS TIME), CAST(@endTime AS TIME), @isNight, 0, @targetId, @userId, @shiftDate, 'scheduled')`);
      }
    }
    
    // Broadcast event to sync with employees - gửi cho tất cả userIds sau khi hoàn thành
    for (const userId of userIds) {
      broadcastEvent('shiftAssignment:updated', { userId, monthYear });
    }
    
    res.json({ 
      message: `Đã cập nhật phân ca cho ${results.length} nhân viên`,
      results 
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// API: Xóa tất cả phân ca và ca làm (temporary để xóa dữ liệu mẫu)
app.delete('/api/shift-assignments', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    
    // Xóa tất cả Shifts trước (vì có ràng buộc khóa ngoại)
    await pool.request().query('DELETE FROM Shifts');
    // Xóa tất cả EmployeeShiftAssignments
    await pool.request().query('DELETE FROM EmployeeShiftAssignments');
    
    res.json({ message: 'Đã xóa tất cả phân ca và ca làm' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// API: Xóa phân ca
app.delete('/api/shift-assignments/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    
    // Get the assignment first to get userId and monthYear
    const assignmentRes = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM EmployeeShiftAssignments WHERE id = @id');
    const assignment = assignmentRes.recordset[0];
    
    if (assignment) {
      // Delete corresponding Shifts
      const [month, year] = String(assignment.monthYear).split('/');
      const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
      const monthEnd = `${year}-${String(parseInt(month) + 1).padStart(2, '0')}-01`;
      await pool.request()
        .input('userId', sql.Int, assignment.userId)
        .input('startDate', sql.Date, monthStart)
        .input('endDate', sql.Date, monthEnd)
        .query('DELETE FROM Shifts WHERE userId = @userId AND shiftDate >= @startDate AND shiftDate < @endDate');
    }
    
    // Delete the assignment
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM EmployeeShiftAssignments WHERE id = @id');
      
    res.json({ message: 'Đã xóa phân ca' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// API: Lấy danh sách yêu cầu của bản thân
app.get('/api/requests/my', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('userId', sql.Int, req.user.id)
      .query(`SELECT * FROM Requests WHERE userId = @userId ORDER BY createdAt DESC`);
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// API: Tạo yêu cầu mới
app.post('/api/requests', authMiddleware, async (req, res) => {
  try {
    const { requestType, title, description, requestDate } = req.body;
    const pool = await getPool();
    
    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('requestType', sql.NVarChar, requestType)
      .input('title', sql.NVarChar, title)
      .input('description', sql.NVarChar, description)
      .input('requestDate', sql.Date, requestDate)
      .query(`
        INSERT INTO Requests (userId, requestType, title, description, requestDate, status)
        VALUES (@userId, @requestType, @title, @description, @requestDate, 'pending')
      `);
    
    res.json({ message: 'Đã tạo yêu cầu' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

io.on('connection', (socket) => {
  console.log('A user connected:', socket.id);
  
  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });
});

// Function to broadcast real-time events
function broadcastEvent(eventName, data) {
  io.emit(eventName, data);
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`BaoVe360 Backend running on port ${PORT}`);
  console.log(`API Base: http://localhost:${PORT}/api`);
  console.log(`Socket.IO server running`);
  console.log(`Để kết nối từ điện thoại, dùng IP máy tính của bạn!`);
});
