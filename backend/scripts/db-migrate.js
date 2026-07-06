#!/usr/bin/env node
'use strict';

/**
 * db-migrate.js — Apply pending migrations
 *
 * Usage:
 *   npm run db:migrate
 *   npm run db:migrate -- --dry-run
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { sql, dbConfig } = require('../src/database/connection');
const { runMigrations }  = require('../src/database/migrations/runner');

const dryRun = process.argv.includes('--dry-run');

if (dryRun) {
  console.log('[db:migrate] DRY-RUN mode — no changes will be made\n');
}

sql.connect(dbConfig)
  .then(async pool => {
    try {
      await runMigrations(pool, sql, { dryRun });
      process.exit(0);
    } finally {
      await pool.close();
    }
  })
  .catch(err => {
    console.error('[db:migrate] Fatal error:', err.message);
    process.exit(1);
  });
