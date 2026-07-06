'use strict';

/**
 * Seed sample/demo data into the database.
 * Usage: node scripts/seed-sample-data.js
 *    or: npm run db:seed
 *
 * Reads: backend/sql/sample-data-demo.sql
 */

const sql  = require('mssql');
const path = require('path');
const fs   = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const dbConfig = {
  user:     process.env.DB_USER     || 'sa',
  password: process.env.DB_PASSWORD || '123456',
  server:   process.env.DB_SERVER   || 'localhost',
  database: process.env.DB_NAME     || 'BaoVe360',
  options: {
    encrypt: true,
    trustServerCertificate: true,
  },
};

async function main() {
  let pool;
  try {
    console.log('[Seed] Connecting to database...');
    pool = await sql.connect(dbConfig);
    console.log('[Seed] Connected.');

    const sqlFile = path.join(__dirname, '..', 'sql', 'sample-data-demo.sql');
    if (!fs.existsSync(sqlFile)) {
      console.error(`[Seed] SQL file not found: ${sqlFile}`);
      process.exit(1);
    }

    const batches = fs.readFileSync(sqlFile, 'utf8').split(/\bGO\b/i);
    console.log(`[Seed] Executing ${batches.length} batch(es)...`);

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i].trim();
      if (!batch) continue;
      try {
        await pool.request().batch(batch);
        process.stdout.write('.');
      } catch (err) {
        console.warn(`\n[Seed] ⚠️  Batch ${i + 1} warning: ${err.message}`);
      }
    }

    console.log('\n[Seed] ✅ Done. Sample credentials:');
    console.log('  Admin:  phone=0909888888  password=admin123');
    console.log('  NV1:    phone=0909123456  password=123456');
    console.log('  NV2:    phone=0909234567  password=123456  (out-of-zone)');
    console.log('  NV3:    phone=0909345678  password=123456  (leader)');
  } catch (err) {
    console.error('[Seed] ❌ Error:', err.message);
    process.exit(1);
  } finally {
    if (pool) await pool.close();
  }
}

main();
