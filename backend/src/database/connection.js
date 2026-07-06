const sql    = require('mssql');
const logger = require('../../utils/logger');

if (!process.env.DB_PASSWORD) {
  throw new Error('[STARTUP] DB_PASSWORD environment variable is required. Set it in .env file.');
}

const dbPort = process.env.DB_PORT ? Number(process.env.DB_PORT) : 1433;
const dbConfig = {
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD,
  server: process.env.DB_SERVER || 'localhost',
  port: dbPort,
  database: process.env.DB_NAME || 'BaoVe360',
  options: {
    encrypt: process.env.DB_ENCRYPT ? process.env.DB_ENCRYPT === 'true' : false,
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE ? process.env.DB_TRUST_SERVER_CERTIFICATE === 'true' : true,
  },
};

let pool = null;

async function getPool() {
  if (!pool) {
    pool = await sql.connect(dbConfig);
  }
  return pool;
}

function setPool(p) {
  pool = p;
}

async function pruneLocationTracking() {
  try {
    const p = await getPool();
    const result = await p.request().query(`
      DELETE FROM LocationTracking
      WHERE recordedAt < DATEADD(DAY, -7, SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'))
        AND OBJECT_ID('dbo.LocationTracking','U') IS NOT NULL
    `);
    if (result.rowsAffected[0] > 0) {
      logger.info({ tag: '[CLEANUP]', msg: `Pruned ${result.rowsAffected[0]} old LocationTracking rows`, rows: result.rowsAffected[0] });
    }
  } catch (e) {
    logger.warn({ tag: '[CLEANUP]', msg: 'LocationTracking prune failed', err: e });
  }
}

module.exports = { sql, dbConfig, getPool, setPool, pruneLocationTracking };
