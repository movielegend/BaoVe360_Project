const http   = require('http');
const logger = require('../../utils/logger');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { getPool } = require('../database/connection');
const { sql } = require('../database/connection');

const JWT_VERIFY_OPTS = { algorithms: ['HS256'] };

function socketAuthError(message, code) {
  const err = new Error(message);
  err.data = { code };
  return err;
}

function createSocketServer(app) {
  const server = http.createServer(app);

  const allowedOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map(s => s.trim())
    : [
      'http://localhost:3001', 'http://127.0.0.1:3001',
      'http://localhost:8081', 'http://127.0.0.1:8081',
      'http://localhost:19006', 'http://127.0.0.1:19006',
    ];

  const isLocalOrigin = (origin) => {
    try {
      const url = new URL(origin);
      const hostname = url.hostname;
      if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
      return /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(hostname);
    } catch (e) {
      return false;
    }
  };

  const io = new Server(server, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (process.env.CORS_ORIGINS?.trim() === '*') return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        if (isLocalOrigin(origin)) return callback(null, true);
        callback(new Error('Socket.IO: origin not allowed by CORS policy'));
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
    // Use polling-first so mobile clients always get a reliable initial connection,
    // then engine.io auto-upgrades to WebSocket when the path is clear.
    transports: ['polling', 'websocket'],
    // Generous timeouts for mobile/background transitions
    pingTimeout:    60000,  // 60s — time to wait for pong before treating connection as dead
    pingInterval:   25000,  // 25s — how often to ping (same as Socket.IO default, explicit)
    connectTimeout: 45000,  // 45s — max time allowed for initial connection handshake
    maxHttpBufferSize: 1e6, // 1 MB — prevent abnormally large payloads
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(socketAuthError('Authentication token required', 'TOKEN_REQUIRED'));
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET, JWT_VERIFY_OPTS);
    } catch (_) {
      return next(socketAuthError('Invalid token', 'INVALID_TOKEN'));
    }

    try {
      const pool = await getPool();
      const r = await pool.request()
        .input('userId', sql.Int, decoded.id)
        .input('jti', sql.NVarChar(64), decoded.jti ?? null)
        .query(`SELECT u.isActive, u.status, u.isDeleted, u.tokenVersion, u.departmentId, s.revokedAt
                FROM Users u
                LEFT JOIN UserSessions s ON s.jti = @jti AND s.userId = u.id
                WHERE u.id = @userId`);

      if (r.recordset.length === 0) return next(socketAuthError('Account not found', 'ACCOUNT_NOT_FOUND'));

      const dbUser = r.recordset[0];
      if (dbUser.isDeleted) return next(socketAuthError('Account deleted', 'ACCOUNT_DELETED'));
      if (!dbUser.isActive || dbUser.status !== 'approved') return next(socketAuthError('Account inactive', 'ACCOUNT_INACTIVE'));
      if ((decoded.tv ?? 0) !== (dbUser.tokenVersion ?? 0)) return next(socketAuthError('Token revoked', 'TOKEN_REVOKED'));
      if (dbUser.revokedAt) return next(socketAuthError('Session revoked', 'SESSION_REVOKED'));

      socket.authUser = { ...decoded, departmentId: dbUser.departmentId ?? null };
      return next();
    } catch (e) {
      logger.error({ tag: '[SOCKET_AUTH]', msg: 'DB check error', err: e, uid: decoded?.id ?? null });
      return next(socketAuthError('Socket authentication failed', 'AUTH_DB_ERROR'));
    }
  });

  io.on('connection', async (socket) => {
    if (socket.authUser) {
      const { id, role } = socket.authUser;
      socket.join(`user:${id}`);
      socket.join(`role:${role}`);

      const deptId = socket.authUser.departmentId;
      if (deptId) socket.join(`dept:${deptId}`);
    }

    socket.on('disconnect', (reason) => {
      logger.debug({ tag: '[SOCKET]', msg: 'disconnect', uid: socket.authUser?.id ?? 'anon', reason });
    });
  });

  function emitToUser(userId, eventName, data) {
    if (!userId) return;
    io.to(`user:${userId}`).emit(eventName, data);
  }

  function emitToDept(deptId, eventName, data) {
    if (!deptId) return;
    io.to(`dept:${deptId}`).emit(eventName, data);
  }

  function emitToAdmins(eventName, data) {
    io.to('role:admin').emit(eventName, data);
  }

  function emitToManagers(eventName, data) {
    io.to('role:admin').to('role:leader').emit(eventName, data);
  }

  function broadcastNotification(notif) {
    if (!notif) return;
    if (notif.userId) {
      emitToUser(notif.userId, 'notification:new', notif);
    } else {
      emitToAdmins('notification:new', notif);
    }
  }

  function broadcastEvent(eventName, data) {
    io.emit(eventName, data);
  }

  return {
    server,
    io,
    emitToUser,
    emitToDept,
    emitToAdmins,
    emitToManagers,
    broadcastNotification,
    broadcastEvent,
  };
}

module.exports = { createSocketServer };
