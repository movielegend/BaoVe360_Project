#!/usr/bin/env node
'use strict';

/**
 * db-status.js — Show the current migration state of the database
 *
 * Usage:
 *   npm run db:status
 *
 * Output columns:
 *   Status    — ✅ applied | ⏳ pending | ❌ failed (success=0)
 *   Version   — migration version string
 *   Name      — migration name
 *   Applied   — timestamp or '--'
 *   Time(ms)  — execution time or '--'
 *   Rollback  — ✓ (has down()) or ✗
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { sql, dbConfig }       = require('../src/database/connection');
const { getMigrationStatus }  = require('../src/database/migrations/runner');

sql.connect(dbConfig)
  .then(async pool => {
    try {
      const rows = await getMigrationStatus(pool, sql);

      const applied  = rows.filter(r => r.applied && r.success !== false);
      const pending  = rows.filter(r => !r.applied);
      const failed   = rows.filter(r => r.applied && r.success === false);

      console.log('\n──────────────────────────────────────────────────────────────────────');
      console.log(' BaoVe360 — Database Migration Status');
      console.log('──────────────────────────────────────────────────────────────────────');
      console.log(
        ' St  Ver   Name                               Applied At           ms    ↩️'
      );
      console.log('──────────────────────────────────────────────────────────────────────');

      for (const r of rows) {
        let status;
        if (!r.applied)          status = '⏳';
        else if (r.success === 0) status = '❌';
        else                      status = '✅';

        const ver     = r.version.padEnd(5);
        const name    = r.name.substring(0, 34).padEnd(34);
        const ts      = r.appliedAt
          ? new Date(r.appliedAt).toISOString().replace('T', ' ').slice(0, 19)
          : '--                 ';
        const ms      = r.executionTime != null ? String(r.executionTime).padStart(5) : '  -- ';
        const hasDown = r.hasDown ? ' ✓' : ' ✗';

        console.log(` ${status}  ${ver} ${name} ${ts}  ${ms} ${hasDown}`);
      }

      console.log('──────────────────────────────────────────────────────────────────────');
      console.log(` Applied: ${applied.length}  |  Pending: ${pending.length}  |  Failed: ${failed.length}`);

      if (failed.length > 0) {
        console.log('\n⚠️  Failed migrations detected — they will be retried on next migrate run.');
      }
      if (pending.length > 0) {
        console.log(`\n💡 Run "npm run db:migrate" to apply ${pending.length} pending migration(s).`);
      }

      console.log('');
      process.exit(failed.length > 0 ? 1 : 0);
    } finally {
      await pool.close();
    }
  })
  .catch(err => {
    console.error('[db:status] Fatal error:', err.message);
    process.exit(1);
  });
