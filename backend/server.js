const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const logger   = require('./utils/logger');
const pinoHttp = require('pino-http');

// Fail-safe: log uncaught errors before process crash
process.on('uncaughtException', (err) => {
  logger.fatal({ tag: '[UNCAUGHT_EXCEPTION]', err });
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  logger.error({ tag: '[UNHANDLED_REJECTION]', err: reason instanceof Error ? reason : new Error(String(reason)) });
});

// ── Extracted modules ──────────────────────────────────────────
const { sql, dbConfig, getPool, setPool, pruneLocationTracking } = require('./src/database/connection');
const { runMigrations } = require('./src/database/migrations/runner');
const { authMiddleware, authMiddlewareWithQueryToken } = require('./src/middleware/auth');
const { adminMiddleware, leaderMiddleware, adminOrLeaderMiddleware } = require('./src/middleware/roles');
const { createSocketServer } = require('./src/socket/index');

// Socket emit functions — assigned after createSocketServer() is called below
let emitToUser = () => {};
let emitToDept = () => {};
let emitToAdmins = () => {};
let emitToManagers = () => {};
let broadcastNotification = () => {};
let broadcastEvent = () => {};

const app = express();
const PORT = process.env.PORT || 3001;

if (!process.env.JWT_SECRET) {
  throw new Error('[STARTUP] JWT_SECRET environment variable is required. Set it in .env file.');
}
if (process.env.JWT_SECRET.length < 32) {
  throw new Error(`[STARTUP] JWT_SECRET is too short (${process.env.JWT_SECRET.length} chars). Minimum 32 characters required for HS256.`);
}

const corsOrigins = process.env.CORS_ORIGINS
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

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (process.env.CORS_ORIGINS?.trim() === '*') return callback(null, true);
    if (corsOrigins.includes(origin)) return callback(null, true);
    if (isLocalOrigin(origin)) return callback(null, true);
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
}));

// Security headers via helmet
// contentSecurityPolicy disabled — pure JSON API, no HTML served
// crossOriginEmbedderPolicy disabled — mobile app loads cross-origin resources
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));

app.use(express.json({ limit: '10mb' }));

// HTTP access log — method, path, status, latency, userId, requestId
app.use(pinoHttp({
  logger,
  customAttributeKeys: { reqId: 'requestId' },
  customSuccessMessage: (req, res) => `${req.method} ${req.url} ${res.statusCode}`,
  customErrorMessage:   (req, res, err) => `${req.method} ${req.url} ${res.statusCode}: ${err.message}`,
  serializers: {
    req: (req) => ({ method: req.method, url: req.url, userId: req.raw?.user?.id ?? null }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
}));

// Public uploads — equipment images, avatars, logos (UUID-named, not enumerable)
// Protected uploads — checkin face photos contain biometric data + userId in filename.
// Checkin photos are protected — require auth.
// authMiddlewareWithQueryToken is used here because React Native <Image> cannot send headers;
// ?token= is intentionally restricted to this static-file route only.
app.use('/uploads', (req, res, next) => {
  const filename = path.basename(req.path);
  if (/^(wm_)?checkin_/.test(filename)) {
    return authMiddlewareWithQueryToken(req, res, next);
  }
  next();
}, express.static(path.join(__dirname, 'uploads')));



sql.connect(dbConfig)
  .then(async (startupPool) => {
    setPool(startupPool);
    logger.info({ tag: '[DB]', msg: 'Connected to SQL Server' });
    const pool = await getPool();
    await runMigrations(pool, sql);
  })
  .catch(err => logger.fatal({ tag: '[DB]', msg: 'SQL Connection Error', err }));

// Run pruneLocationTracking 30s after startup, then every 24h
setTimeout(() => {
  pruneLocationTracking();
  setInterval(pruneLocationTracking, 24 * 60 * 60 * 1000);
}, 30_000);




// ── Socket.IO + HTTP server ───────────────────────────────────────
const socketModule = createSocketServer(app);
const server = socketModule.server;
({ emitToUser, emitToDept, emitToAdmins, emitToManagers, broadcastNotification, broadcastEvent } = socketModule);

// ===== WORK DOMAIN =====
const deps = {
  sql, getPool,
  authMiddleware, adminMiddleware, leaderMiddleware, adminOrLeaderMiddleware,
  broadcastEvent,
  broadcastNotification,
  emitToUser,
  emitToDept,
  emitToAdmins,
  emitToManagers,
};
require('./src/domains/work')(app, deps);
require('./src/domains/workforce')(app, deps);

// ── Phase 5: Background Workers ───────────────────────────────
require('./workers/workItemWorker')({
  sql, getPool,
  broadcastNotification, emitToUser, emitToAdmins,
});

// ── Global error handler — MUST be the last app.use() ────────────────────────
// Catches errors passed via next(err) from any route or middleware above.
// Also catches Express parse errors (malformed JSON, payload too large, etc.)
app.use((err, req, res, next) => {
  const status = err.statusCode || err.status || 500;
  if (status >= 500) {
    logger.error({ tag: '[GLOBAL_ERROR]', err, requestId: req.id, method: req.method, path: req.path, userId: req.user?.id ?? null });
  }
  if (res.headersSent) return next(err);
  const isProd = process.env.NODE_ENV === 'production';
  const message = (status < 500 || !isProd) ? (err.message || 'Internal Server Error') : 'Internal Server Error';
  res.status(status).json({ error: message });
});

server.listen(PORT, '0.0.0.0', () => {
  logger.info({ tag: '[STARTUP]', msg: `BaoVe360 Backend running on port ${PORT}`, port: PORT });
});
