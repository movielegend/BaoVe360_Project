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
// Kiểm tra kết nối SQL Server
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
    if (!user) return res.status(400).json({ error: 'S\u1ed1 \u0111i\u1ec7n tho\u1ea1i ho\u1eb7c m\u1eadt kh\u1ea9u kh\u00f4ng \u0111\u00fang' });
    if (user.status !== 'approved') return res.status(400).json({ error: 'T\u00e0i kho\u1ea3n ch\u01b0a \u0111\u01b0\u1ee3c duy\u1ec7t' });
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) return res.status(400).json({ error: 'S\u1ed1 \u0111i\u1ec7n tho\u1ea1i ho\u1eb7c m\u1eadt kh\u1ea9u kh\u00f4ng \u0111\u00fang' });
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

app.post('/api/auth/register-with-images', upload.fields([{ name: 'idCardFront' }, { name: 'idCardBack' }]), async (req, res) => {
  try {
    const { fullName, phone, password, idCard } = req.body;
    const pool = await getPool();
    const hash = await bcrypt.hash(password, 10);
    const front = req.files['idCardFront'] ? `/uploads/${req.files['idCardFront'][0].filename}` : null;
    const back = req.files['idCardBack'] ? `/uploads/${req.files['idCardBack'][0].filename}` : null;
    await pool.request()
      .input('fullName', sql.NVarChar, fullName)
      .input('phone', sql.NVarChar, phone)
      .input('passwordHash', sql.NVarChar, hash)
      .input('idCard', sql.NVarChar, idCard)
      .input('front', sql.NVarChar, front)
      .input('back', sql.NVarChar, back)
      .query(`INSERT INTO PendingRegistrations (fullName, phone, idCard, passwordHash, idCardFrontImage, idCardBackImage, status) VALUES (@fullName, @phone, @idCard, @passwordHash, @front, @back, 'pending')`);
    res.json({ message: 'Đăng ký thành công, vui lòng chờ admin duyệt' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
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
    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('targetId', sql.Int, targetId)
      .input('shiftId', sql.Int, shiftId || null)
      .input('checkType', sql.NVarChar, checkType)
      .input('lat', sql.Decimal(10,7), lat)
      .input('lng', sql.Decimal(10,7), lng)
      .input('distance', sql.Int, distanceMeters)
      .input('photo', sql.NVarChar, photoUri)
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
    res.json(result.recordset);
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
      await pool.request()
        .input('userId', sql.Int, req.user.id)
        .input('targetId', sql.Int, item.targetId)
        .input('checkType', sql.NVarChar, item.type)
        .input('checkTime', sql.DateTime2, item.timestamp)
        .input('lat', sql.Decimal(10,7), item.lat)
        .input('lng', sql.Decimal(10,7), item.lng)
        .input('distance', sql.Int, item.distanceMeters || 0)
        .input('photo', sql.NVarChar, item.photoUri)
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

// ===================== TARGETS =====================
app.get('/api/targets', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query('SELECT * FROM Targets WHERE status = \'active\'');
    res.json(result.recordset);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/targets', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { targetCode, name, address, latitude, longitude, radiusMeters, ratePerHour } = req.body;
    const pool = await getPool();
    await pool.request()
      .input('code', sql.NVarChar, targetCode)
      .input('name', sql.NVarChar, name)
      .input('address', sql.NVarChar, address)
      .input('lat', sql.Decimal(10,7), latitude)
      .input('lng', sql.Decimal(10,7), longitude)
      .input('radius', sql.Int, radiusMeters)
      .input('rate', sql.Decimal(12,2), ratePerHour)
      .query(`INSERT INTO Targets (targetCode, name, address, latitude, longitude, radiusMeters, ratePerHour) VALUES (@code, @name, @address, @lat, @lng, @radius, @rate)`);
    res.json({ message: 'Tạo mục tiêu thành công' });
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
      .query(`SELECT s.*, t.name as targetName, t.address as targetAddress FROM Shifts s LEFT JOIN Targets t ON s.targetId = t.id WHERE s.userId = @userId ORDER BY s.shiftDate DESC`);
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
    await pool.request()
      .input('userId', sql.Int, req.user.id)
      .input('type', sql.NVarChar, requestType)
      .input('title', sql.NVarChar, title)
      .input('description', sql.NVarChar, description)
      .input('date', sql.Date, requestDate)
      .query(`INSERT INTO Requests (userId, requestType, title, description, requestDate) VALUES (@userId, @type, @title, @description, @date)`);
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
      .query('SELECT id, userCode, fullName, phone, idCard, role, title, team, joinDate, allowanceCoefficient, status, isActive FROM Users ORDER BY createdAt DESC');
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
    const { equipmentId, reportType, description } = req.body;
    const pool = await getPool();
    const photo = req.file ? `/uploads/${req.file.filename}` : null;
    await pool.request()
      .input('equipmentId', sql.Int, equipmentId)
      .input('userId', sql.Int, req.user.id)
      .input('type', sql.NVarChar, reportType)
      .input('description', sql.NVarChar, description)
      .input('photo', sql.NVarChar, photo)
      .query(`INSERT INTO EquipmentReports (equipmentId, userId, reportType, description, photoUri) VALUES (@equipmentId, @userId, @type, @description, @photo)`);

    await pool.request()
      .input('title', sql.NVarChar, `Báo cáo ${reportType} thiết bị`)
      .input('message', sql.NVarChar, `Thiết bị #${equipmentId} được báo ${reportType} bởi nhân viên`)
      .input('type', sql.NVarChar, 'equipment_report')
      .query(`INSERT INTO Notifications (title, message, type) VALUES (@title, @message, @type)`);

    res.json({ message: 'Báo cáo thành công' });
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
    const codeResult = await pool.request().query("SELECT COUNT(*) as cnt FROM Users");
    const count = codeResult.recordset[0].cnt;
    const userCode = `NV${String(count + 1).padStart(3, '0')}`;
    await pool.request()
      .input('code', sql.NVarChar, userCode)
      .input('name', sql.NVarChar, reg.fullName)
      .input('phone', sql.NVarChar, reg.phone)
      .input('hash', sql.NVarChar, reg.passwordHash)
      .input('idCard', sql.NVarChar, reg.idCard)
      .input('front', sql.NVarChar, reg.idCardFrontImage)
      .input('back', sql.NVarChar, reg.idCardBackImage)
      .query(`INSERT INTO Users (userCode, fullName, phone, passwordHash, idCard, idCardFrontImage, idCardBackImage, role, title, status)
              VALUES (@code, @name, @phone, @hash, @idCard, @front, @back, 'employee', N'Nhân viên bảo vệ', 'approved')`);
    await pool.request().input('id', sql.Int, req.params.id).input('adminId', sql.Int, req.user.id)
      .query("UPDATE PendingRegistrations SET status = 'approved', reviewedBy = @adminId, reviewedAt = GETDATE() WHERE id = @id");
    res.json({ message: 'Duyệt tài khoản thành công' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`BaoVe360 Backend running on port ${PORT}`);
  console.log(`API Base: http://localhost:${PORT}/api`);
  console.log(`Để kết nối từ điện thoại, dùng IP máy tính của bạn!`);
});
