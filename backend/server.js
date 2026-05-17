const express = require('express');
const cors = require('cors');
const sql = require('mssql');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'baove360-secret-key-2026';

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
    const { fullName, phone, password, idCard } = req.body;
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
    
    await pool.request()
      .input('fullName', sql.NVarChar, fullName)
      .input('phone', sql.NVarChar, phone)
      .input('passwordHash', sql.NVarChar, hash)
      .input('idCard', sql.NVarChar, idCard)
      .input('front', sql.NVarChar, front)
      .input('back', sql.NVarChar, back)
      .input('facePhoto', sql.NVarChar, facePhoto)
      .query(`INSERT INTO PendingRegistrations (fullName, phone, idCard, passwordHash, idCardFrontImage, idCardBackImage, facePhoto, status) 
               VALUES (@fullName, @phone, @idCard, @passwordHash, @front, @back, @facePhoto, 'pending')`);
    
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
      .query('SELECT id, userCode, fullName, phone, idCard, role, title, team, joinDate, avatar FROM Users WHERE id = @id');
    res.json(result.recordset[0]);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== CHECK IN =====================
app.post('/api/checkin', authMiddleware, async (req, res) => {
  try {
    const { targetId, shiftId, checkType, lat, lng, distanceMeters, photoUri, faceVerified } = req.body;
    const pool = await getPool();
    let resolvedTargetId = targetId;
    let savedPhotoPath = photoUri;
    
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
    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('targetId', sql.Int, resolvedTargetId)
      .input('shiftId', sql.Int, shiftId || null)
      .input('checkType', sql.NVarChar, checkType)
      .input('lat', sql.Decimal(10,7), lat)
      .input('lng', sql.Decimal(10,7), lng)
      .input('distance', sql.Int, distanceMeters)
      .input('photo', sql.NVarChar, savedPhotoPath)
      .input('faceVerified', sql.Bit, faceVerified ? 1 : 0)
      .input('isInside', sql.Bit, distanceMeters <= 50 ? 1 : 0)
      .query(`INSERT INTO CheckIns (userId, targetId, shiftId, checkType, latitude, longitude, distanceMeters, photoUri, faceVerified, isInsideGeofence)
              VALUES (@userId, @targetId, @shiftId, @checkType, @lat, @lng, @distance, @photo, @faceVerified, @isInside)`);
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
    
    // Prepend full URL to photo paths
    const records = result.recordset.map(record => ({
      ...record,
      photoUri: record.photoUri 
        ? (record.photoUri.startsWith('http') ? record.photoUri : `${req.protocol}://${req.get('host')}${record.photoUri}`) 
        : null
    }));
    
    res.json(records);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Endpoint for admin to get check-in history for a specific user (for timesheet)
app.get('/api/checkin/history/:userId', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const userId = parseInt(req.params.userId, 10);
    if (isNaN(userId)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    
    const pool = await getPool();
    let query = `SELECT c.*, t.name as targetName FROM CheckIns c JOIN Targets t ON c.targetId = t.id WHERE c.userId = @userId`;
    
    // Optional monthYear filter (format: MM/YYYY)
    if (req.query.monthYear) {
      const [month, year] = req.query.monthYear.split('/');
      if (month && year) {
        query += ` AND MONTH(c.checkTime) = ${parseInt(month, 10)} AND YEAR(c.checkTime) = ${parseInt(year, 10)}`;
      }
    }
    
    query += ` ORDER BY c.checkTime DESC`;
    
    const result = await pool.request()
      .input('userId', sql.Int, userId)
      .query(query);
    
    // Prepend full URL to photo paths
    const records = result.recordset.map(record => ({
      ...record,
      photoUri: record.photoUri 
        ? (record.photoUri.startsWith('http') ? record.photoUri : `${req.protocol}://${req.get('host')}${record.photoUri}`) 
        : null
    }));
    
    res.json(records);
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
    
    // Prepend full URL to photo paths
    const records = result.recordset.map(record => ({
      ...record,
      photoUri: record.photoUri 
        ? (record.photoUri.startsWith('http') ? record.photoUri : `${req.protocol}://${req.get('host')}${record.photoUri}`) 
        : null
    }));
    
    console.log("📤 Sending back", records.length, "records");
    res.json(records);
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
    for (const item of items) {
      let resolvedTargetId = item.targetId;
      let savedPhotoPath = item.photoUri;
      
      // Handle base64 image and save to uploads folder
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
        .input('checkType', sql.NVarChar, item.type)
        .input('checkTime', sql.DateTime2, item.timestamp)
        .input('lat', sql.Decimal(10,7), item.lat)
        .input('lng', sql.Decimal(10,7), item.lng)
        .input('distance', sql.Int, item.distanceMeters || 0)
        .input('photo', sql.NVarChar, savedPhotoPath)
        .input('isInside', sql.Bit, (item.distanceMeters || 0) <= 50 ? 1 : 0)
        .query(`INSERT INTO CheckIns (userId, targetId, checkType, checkTime, latitude, longitude, distanceMeters, photoUri, isInsideGeofence, isOfflineSync, syncedAt)
                VALUES (@userId, @targetId, @checkType, @checkTime, @lat, @lng, @distance, @photo, @isInside, 1, GETDATE())`);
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
    const result = await pool.request().input('userId', sql.Int, req.user.id)
      .query(`SELECT s.*, t.targetCode as targetCode, t.name as targetName, t.address as targetAddress, t.latitude as targetLat, t.longitude as targetLng, t.radiusMeters as targetRadius 
              FROM Shifts s 
              LEFT JOIN Targets t ON s.targetId = t.id 
              WHERE s.userId = @userId 
              ORDER BY s.shiftDate DESC`);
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
      .query('SELECT fullName, userCode FROM Users WHERE id = @userId');
    const currentUser = userResult.recordset[0];
    
    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('type', sql.NVarChar, requestType)
      .input('title', sql.NVarChar, title)
      .input('description', sql.NVarChar, description)
      .input('date', sql.Date, requestDate)
      .query(`INSERT INTO Requests (userId, requestType, title, description, requestDate) VALUES (@userId, @type, @title, @description, @date)`);
    
    // Insert notification for all admins
    const adminsResult = await pool.request().query("SELECT id FROM Users WHERE role = 'admin' AND isActive = 1");
    for (const admin of adminsResult.recordset) {
      await pool.request()
        .input('title', sql.NVarChar, `Yêu cầu mới: ${title}`)
        .input('msg', sql.NVarChar, `${currentUser?.fullName || currentUser?.userCode || 'Nhân viên'} đã gửi yêu cầu`)
        .input('type', sql.NVarChar, 'request')
        .input('userId', sql.Int, admin.id)
        .query(`INSERT INTO Notifications (title, message, type, userId, isRead) VALUES (@title, @msg, @type, @userId, 0)`);
    }
    
    res.json({ message: 'Gửi yêu cầu thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== USERS / HR =====================
app.get('/api/users', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .query('SELECT id, userCode, fullName, phone, idCard, role, title, team, joinDate, allowanceCoefficient, status, isActive FROM Users WHERE isActive = 1 ORDER BY createdAt DESC');
    res.json(result.recordset);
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
      .query('SELECT TOP 1 * FROM Payroll WHERE userId = @userId ORDER BY id DESC');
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
      .query('SELECT * FROM Payroll WHERE userId = @userId ORDER BY monthYear DESC');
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
app.get('/api/location/employees', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .query(`SELECT l.*, u.fullName, u.phone, u.title, t.name as targetName
              FROM LocationTracking l
              JOIN Users u ON l.userId = u.id
              LEFT JOIN Shifts s ON u.id = s.userId AND s.shiftDate = CAST(GETDATE() AS DATE)
              LEFT JOIN Targets t ON s.targetId = t.id
              WHERE l.id IN (SELECT MAX(id) FROM LocationTracking GROUP BY userId)`);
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
      .query(`INSERT INTO LocationTracking (userId, latitude, longitude, accuracy) VALUES (@userId, @lat, @lng, @accuracy)`);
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
      .query("SELECT * FROM PendingRegistrations WHERE status = 'pending' ORDER BY createdAt DESC");
    res.json(result.recordset);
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
      .input('hash', sql.NVarChar, reg.passwordHash)
      .input('idCard', sql.NVarChar, reg.idCard)
      .input('front', sql.NVarChar, reg.idCardFrontImage)
      .input('back', sql.NVarChar, reg.idCardBackImage)
      .query(`INSERT INTO Users (userCode, fullName, phone, passwordHash, idCard, idCardFrontImage, idCardBackImage, role, title, status)
              OUTPUT INSERTED.id
              VALUES (@code, @name, @phone, @hash, @idCard, @front, @back, 'employee', N'Nhân viên bảo vệ', 'approved')`);
    
    const newUserId = userResult.recordset[0].id;
    
    if (reg.facePhoto) {
      await pool.request()
        .input('userId', sql.Int, newUserId)
        .input('photoUri', sql.NVarChar, reg.facePhoto)
        .query(`INSERT INTO FaceData (userId, photoUri) VALUES (@userId, @photoUri)`);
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
      .query(`SELECT p.*, u.fullName, u.userCode FROM Payroll p JOIN Users u ON p.userId = u.id WHERE p.monthYear = @my ORDER BY p.totalSalary DESC`);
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
    const users = await pool.request().query("SELECT * FROM Users WHERE role = 'employee' AND status = 'approved'");
    for (const user of users.recordset) {
      const checkins = await pool.request()
        .input('userId', sql.Int, user.id)
        .input('start', sql.DateTime2, `${monthYear.split('/')[1]}-${monthYear.split('/')[0]}-01`)
        .input('end', sql.DateTime2, `${monthYear.split('/')[1]}-${monthYear.split('/')[0]}-31`)
        .query(`SELECT * FROM CheckIns WHERE userId = @userId AND checkTime >= @start AND checkTime <= @end`);
      const totalHours = checkins.recordset.length * 8;
      const baseSalary = totalHours * 25000;
      await pool.request()
        .input('userId', sql.Int, user.id)
        .input('monthYear', sql.NVarChar, monthYear)
        .input('totalHours', sql.Decimal(8,2), totalHours)
        .input('normalHours', sql.Decimal(8,2), totalHours)
        .input('baseSalary', sql.Decimal(15,2), baseSalary)
        .input('totalSalary', sql.Decimal(15,2), baseSalary)
        .query(`INSERT INTO Payroll (userId, monthYear, totalHours, normalHours, baseSalary, totalSalary) VALUES (@userId, @monthYear, @totalHours, @normalHours, @baseSalary, @totalSalary)`);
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
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('adminId', sql.Int, req.user.id)
      .query(`UPDATE EquipmentReport SET status = 'approved', reviewedBy = @adminId, reviewedAt = GETDATE() WHERE id = @id`);
    res.json({ message: 'Duyệt báo cáo thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== USER MANAGEMENT =====================
app.delete('/api/users/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM FaceData WHERE userId = @id');
    
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM Users WHERE id = @id');
    
    res.json({ message: 'Xóa tài khoản thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/users/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { fullName, phone, idCard, role, title, team, joinDate } = req.body;
    const pool = await getPool();
    
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('fullName', sql.NVarChar, fullName)
      .input('phone', sql.NVarChar, phone)
      .input('idCard', sql.NVarChar, idCard)
      .input('role', sql.NVarChar, role)
      .input('title', sql.NVarChar, title)
      .input('team', sql.NVarChar, team || null)
      .input('joinDate', sql.NVarChar, joinDate)
      .query(`UPDATE Users 
               SET fullName = ISNULL(@fullName, fullName), 
                   phone = ISNULL(@phone, phone), 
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

app.get('/api/checkin/history/:userId', authMiddleware, async (req, res) => {
  try {
    const { userId } = req.params;
    const { monthYear } = req.query;
    const pool = await getPool();
    
    let query = `SELECT * FROM CheckIns WHERE userId = @userId`;
    const request = pool.request().input('userId', sql.Int, userId);
    
    if (monthYear) {
      const parts = (monthYear + '').split('/');
      const month = parts[0];
      const year = parts[1];
      const startDate = `${year}-${month}-01`;
      const daysInMonth = new Date(parseInt(year), parseInt(month), 0).getDate();
      const endDate = `${year}-${month}-${daysInMonth}`;
      query += ` AND checkTime >= @start AND checkTime <= @end`;
      request.input('start', sql.DateTime2, startDate);
      request.input('end', sql.DateTime2, endDate + ' 23:59:59');
    }
    
    query += ` ORDER BY checkTime DESC`;
    const result = await request.query(query);
    
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ===================== ADMIN SHIFTS =====================
app.get('/api/admin/shifts', authMiddleware, adminMiddleware, async (req, res) => {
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

app.post('/api/admin/shifts', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate } = req.body;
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
      .query(`INSERT INTO Shifts (shiftCode, name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, status)
               VALUES (@code, @name, CAST(@startTime AS TIME), CAST(@endTime AS TIME), @isNight, @isOT, @targetId, @userId, @shiftDate, 'scheduled')`);
    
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

app.put('/api/admin/shifts/:id', authMiddleware, adminMiddleware, async (req, res) => {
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

app.delete('/api/admin/shifts/:id', authMiddleware, adminMiddleware, async (req, res) => {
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

app.get('/api/assignments', authMiddleware, adminMiddleware, async (req, res) => {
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

app.post('/api/assignments', authMiddleware, adminMiddleware, async (req, res) => {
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
      .query("INSERT INTO TargetAssignments (userId, targetId, status, assignedBy) VALUES (@userId, @targetId, 'active', @assignedBy)");
    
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

app.post('/api/assignments/:userId/revoke', authMiddleware, adminMiddleware, async (req, res) => {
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
