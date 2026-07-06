#!/usr/bin/env node
'use strict';

/**
 * db-rollback.js — Roll back the last N applied migrations
 *
 * Usage:
 *   npm run db:rollback                     # roll back 1 (default)
 *   npm run db:rollback -- --steps=3        # roll back 3
 *   npm run db:rollback -- --dry-run        # preview only
 *   npm run db:rollback -- --steps=2 --dry-run
 *
 * Production safety:
 *   Blocked in production unless NODE_ENV != 'production' OR --force is passed.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { sql, dbConfig }       = require('../src/database/connection');
const { rollbackMigrations }  = require('../src/database/migrations/runner');

const args    = process.argv.slice(2);
const dryRun  = args.includes('--dry-run');
const force   = args.includes('--force');

const stepsArg = args.find(a => a.startsWith('--steps='));
const steps    = stepsArg ? parseInt(stepsArg.split('=')[1], 10) : 1;

if (isNaN(steps) || steps < 1) {
  console.error('[db:rollback] --steps must be a positive integer');
  process.exit(1);
}

// Production guard
if (process.env.NODE_ENV === 'production' && !force && !dryRun) {
  console.error(
    '[db:rollback] ❌ Rollback is blocked in production.\n' +
    '  Use --dry-run to preview, or --force to override (dangerous).'
  );
  process.exit(1);
}

if (dryRun) {
  console.log(`[db:rollback] DRY-RUN mode — rolling back up to ${steps} migration(s), no changes will be made\n`);
} else {
  console.log(`[db:rollback] Rolling back up to ${steps} migration(s)...\n`);
}

sql.connect(dbConfig)
  .then(async pool => {
    try {
      await rollbackMigrations(pool, sql, { steps, dryRun });
      process.exit(0);
    } finally {
      await pool.close();
    }
  })
  .catch(err => {
    console.error('[db:rollback] Fatal error:', err.message);
    process.exit(1);
  });
