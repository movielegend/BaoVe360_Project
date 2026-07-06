const jwt    = require('jsonwebtoken');
const logger = require('../../utils/logger');
const { sql, getPool } = require('../database/connection');

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_VERIFY_OPTS = { algorithms: ['HS256'] };

const SCOPE_ORDER = { own: 0, department: 1, all: 2 };

function roleToScope(role) {
  if (role === 'admin')  return 'all';
  if (role === 'leader') return 'department';
  return 'own';
}

function makeAuthMiddleware({ allowQueryToken = false } = {}) {
  return async function authMiddleware(req, res, next) {
    let token = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (allowQueryToken && req.query.token) {
      // ?token= is only accepted for static file routes (React Native <Image> cannot send headers)
      token = req.query.token;
    }

    if (!token) return res.status(401).json({ error: 'Unauthorized' });

    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET, JWT_VERIFY_OPTS);
    } catch {
      return res.status(401).json({ error: 'Invalid token' });
    }

    try {
      const pool = await getPool();
      const userResult = await pool.request()
        .input('userId', sql.Int, decoded.id)
        .input('jti', sql.NVarChar(64), decoded.jti ?? null)
        .query(`SELECT u.isActive, u.status, u.isDeleted, u.tokenVersion, s.revokedAt
                FROM Users u
                LEFT JOIN UserSessions s ON s.jti = @jti AND s.userId = u.id
                WHERE u.id = @userId`);

      if (userResult.recordset.length === 0) {
        return res.status(401).json({ error: 'Tài khoản không tồn tại' });
      }
      const dbUser = userResult.recordset[0];
      if (dbUser.isDeleted) {
        return res.status(401).json({ error: 'Tài khoản đã bị xóa' });
      }
      if (!dbUser.isActive || dbUser.status !== 'approved') {
        return res.status(401).json({ error: 'Tài khoản chưa được kích hoạt hoặc phê duyệt' });
      }
      // SEC-03: token cũ bị vô hiệu khi đổi mật khẩu (tokenVersion tăng). Token trước migration
      // không có `tv` → đọc là 0, khớp default 0 → vẫn hợp lệ, không ép đăng xuất khi deploy.
      if ((decoded.tv ?? 0) !== (dbUser.tokenVersion ?? 0)) {
        return res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', code: 'TOKEN_REVOKED' });
      }
      // Session bị thu hồi riêng lẻ (admin thu hồi thiết bị, hoặc do đổi mật khẩu).
      if (dbUser.revokedAt) {
        return res.status(401).json({ error: 'Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.', code: 'SESSION_REVOKED' });
      }

      req.user = { ...decoded, scope: roleToScope(decoded.role) };
      next();
    } catch (dbErr) {
      logger.error({ tag: '[AUTH]', msg: 'DB check error', err: dbErr, requestId: req.id });
      return res.status(500).json({ error: 'Lỗi xác thực, vui lòng thử lại' });
    }
  };
}

// Standard auth — Bearer header only (all API routes)
const authMiddleware = makeAuthMiddleware({ allowQueryToken: false });

// Auth for static file routes — also accepts ?token= query param
// (React Native <Image> components cannot send Authorization headers)
const authMiddlewareWithQueryToken = makeAuthMiddleware({ allowQueryToken: true });

module.exports = { authMiddleware, authMiddlewareWithQueryToken, roleToScope, SCOPE_ORDER };
