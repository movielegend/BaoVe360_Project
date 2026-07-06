'use strict';

// Ordered list of all migrations — add new ones at the end only
const MIGRATIONS = [
  require('./000_schema_migrations_table'),
  require('./001_face_data_columns'),
  require('./002_task_management_tables'),
  require('./003_task_columns'),
  require('./004_enterprise_task_v2'),
  require('./005_soft_delete'),
  require('./006_work_management_v2'),
  require('./007_shift_templates'),
  require('./008_target_assignments'),
  require('./009_system_config'),
  require('./010_employee_shift_assignments'),
  require('./011_checkins_watermark_columns'),
  require('./012_task_extensions_default_fix'),
  require('./013_consistency_constraints_indexes'),
  require('./014_extend_schema_migrations'),
  require('./015_fk_constraints'),
  require('./016_fk_column_indexes'),
  require('./017_payroll_schema_upgrade'),
  require('./018_workitems_task_merge'),
  require('./019_crossdept_v2'),
  require('./020_salary_deductions'),
  require('./021_timesheets'),
  require('./022_users_original_contact'),
  require('./023_backfill_deleted_users_tombstone'),
  require('./024_audit_log'),
  require('./025_sessions'),
  require('./026_checkins_soft_delete'),
  require('./027_drop_users_team'),
];

// ── Validation ───────────────────────────────────────────────────────────────

function validateMigrationChain(migrations) {
  const seen = new Set();
  for (let i = 0; i < migrations.length; i++) {
    const m = migrations[i];
    if (!m.version) throw new Error(`Migration at index ${i} has no version field`);
    if (!m.name)    throw new Error(`Migration at index ${i} has no name field`);
    if (typeof m.up !== 'function') throw new Error(`Migration ${m.version} is missing up()`);
    if (seen.has(m.version)) throw new Error(`Duplicate migration version: ${m.version}`);
    if (i > 0 && migrations[i].version <= migrations[i - 1].version) {
      throw new Error(
        `Migration chain out of order: ${migrations[i - 1].version} → ${migrations[i].version}`
      );
    }
    seen.add(m.version);
  }

  const noDown = migrations.filter(m => typeof m.down !== 'function').map(m => m.version);
  if (noDown.length > 0) {
    console.warn(`[Migration] ⚠️  Missing down(): ${noDown.join(', ')}`);
  }
}

// ── Schema column detection ───────────────────────────────────────────────────

async function getSchemaMigrationsColumns(pool) {
  const result = await pool.request().query(`
    SELECT name FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.SchemaMigrations')
  `);
  return new Set(result.recordset.map(r => r.name));
}

// ── Applied version query ─────────────────────────────────────────────────────

async function queryAppliedVersions(pool, hasSuccessCol) {
  const result = await pool.request().query(
    hasSuccessCol
      ? `SELECT version FROM SchemaMigrations WHERE success = 1`
      : `SELECT version FROM SchemaMigrations`
  );
  return new Set(result.recordset.map(r => r.version));
}

// ── INSERT helpers ────────────────────────────────────────────────────────────

async function recordApplied(pool, sql, migration, ms, hasExtended) {
  if (hasExtended) {
    await pool.request()
      .input('ver',  sql.NVarChar, migration.version)
      .input('name', sql.NVarChar, migration.name)
      .input('ms',   sql.Int,      ms)
      .input('ok',   sql.Bit,      true)
      .query(`INSERT INTO SchemaMigrations (version, name, executionTime, success) VALUES (@ver, @name, @ms, @ok)`);
  } else {
    await pool.request()
      .input('ver',  sql.NVarChar, migration.version)
      .input('name', sql.NVarChar, migration.name)
      .query(`INSERT INTO SchemaMigrations (version, name) VALUES (@ver, @name)`);
  }
}

// ── Bootstrap ────────────────────────────────────────────────────────────────

async function bootstrapSchemaMigrations(pool) {
  await pool.request().query(`
    IF OBJECT_ID('dbo.SchemaMigrations','U') IS NULL
    BEGIN
      CREATE TABLE SchemaMigrations (
        id        INT IDENTITY(1,1) PRIMARY KEY,
        version   NVARCHAR(10)  NOT NULL,
        name      NVARCHAR(200) NOT NULL,
        appliedAt DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT UQ_SchemaMigrations_version UNIQUE (version)
      );
    END
  `);
}

// ═════════════════════════════════════════════════════════════════════════════
// runMigrations — called by server.js on startup
// ═════════════════════════════════════════════════════════════════════════════

async function runMigrations(pool, sql, options = {}) {
  const { dryRun = false } = options;

  await bootstrapSchemaMigrations(pool);

  // Validate before touching anything
  validateMigrationChain(MIGRATIONS);

  let cols = await getSchemaMigrationsColumns(pool);
  let hasExtended = cols.has('executionTime') && cols.has('success');

  const appliedSet = await queryAppliedVersions(pool, cols.has('success'));

  // Warn about orphaned versions (in DB but not in this codebase)
  const registered = new Set(MIGRATIONS.map(m => m.version));
  const orphans = [...appliedSet].filter(v => !registered.has(v));
  if (orphans.length > 0) {
    console.warn(`[Migration] ⚠️  Orphaned versions in DB (not in codebase): ${orphans.join(', ')}`);
    console.warn(`[Migration] ⚠️  Possible causes: deleted migration file, wrong branch. Proceeding...`);
  }

  let ran = 0;
  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.version)) continue;

    if (dryRun) {
      console.log(`[DRY-RUN] Would apply ${migration.version} — ${migration.name}`);
      ran++;
      continue;
    }

    console.log(`[Migration] Applying ${migration.version} — ${migration.name}...`);
    const start = Date.now();
    try {
      await migration.up(pool, sql);
      const ms = Date.now() - start;

      await recordApplied(pool, sql, migration, ms, hasExtended);

      // After 014 runs, SchemaMigrations gains executionTime + success — refresh flag
      if (migration.version === '014') {
        cols = await getSchemaMigrationsColumns(pool);
        hasExtended = cols.has('executionTime') && cols.has('success');
      }

      console.log(`[Migration] ✅ ${migration.version} — ${migration.name} (${ms}ms)`);
      ran++;
    } catch (e) {
      const ms = Date.now() - start;
      console.error(`[Migration] ❌ ${migration.version} — ${migration.name} (${ms}ms):`, e.message);
      throw e; // halt — do not apply partial migrations
    }
  }

  if (dryRun && ran > 0) {
    console.log(`[DRY-RUN] ${ran} migration(s) pending. No changes made.`);
  } else if (ran === 0) {
    console.log('[Migration] ✅ Schema up to date — no pending migrations');
  } else {
    console.log(`[Migration] ✅ Applied ${ran} migration(s)`);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// rollbackMigrations — called by CLI scripts only
// ═════════════════════════════════════════════════════════════════════════════

async function rollbackMigrations(pool, sql, options = {}) {
  const { steps = 1, dryRun = false } = options;

  validateMigrationChain(MIGRATIONS);

  const cols = await getSchemaMigrationsColumns(pool);
  const hasSuccess = cols.has('success');

  const appliedResult = await pool.request().query(
    hasSuccess
      ? `SELECT version, name FROM SchemaMigrations WHERE success = 1 ORDER BY version DESC`
      : `SELECT version, name FROM SchemaMigrations ORDER BY version DESC`
  );

  const toRollback = appliedResult.recordset.slice(0, steps);
  if (toRollback.length === 0) {
    console.log('[Migration] Nothing to rollback — no applied migrations found');
    return;
  }

  let rolled = 0;
  for (const row of toRollback) {
    const migration = MIGRATIONS.find(m => m.version === row.version);

    if (!migration) {
      throw new Error(
        `Cannot rollback ${row.version} '${row.name}' — migration file not found in MIGRATIONS array.\n` +
        `If the file was intentionally deleted, manually remove this version from SchemaMigrations.`
      );
    }

    if (typeof migration.down !== 'function') {
      throw new Error(
        `Migration ${row.version} '${row.name}' has no down() function — cannot rollback.\n` +
        `Add a down() function or manually revert the changes and delete from SchemaMigrations.`
      );
    }

    if (dryRun) {
      console.log(`[DRY-RUN] Would rollback ${migration.version} — ${migration.name}`);
      rolled++;
      continue;
    }

    console.log(`[Migration] Rolling back ${migration.version} — ${migration.name}...`);
    const start = Date.now();
    try {
      await migration.down(pool, sql);
      const ms = Date.now() - start;

      await pool.request()
        .input('ver', sql.NVarChar, migration.version)
        .query(`DELETE FROM SchemaMigrations WHERE version = @ver`);

      console.log(`[Migration] ↩️  ${migration.version} — ${migration.name} (${ms}ms)`);
      rolled++;
    } catch (e) {
      const ms = Date.now() - start;
      console.error(`[Migration] ❌ Rollback failed for ${migration.version} (${ms}ms):`, e.message);
      throw e;
    }
  }

  if (dryRun) {
    console.log(`[DRY-RUN] Would rollback ${rolled} migration(s). No changes made.`);
  } else {
    console.log(`[Migration] ✅ Rolled back ${rolled} migration(s)`);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// getMigrationStatus — called by db-status.js
// ═════════════════════════════════════════════════════════════════════════════

async function getMigrationStatus(pool, sql) {
  const tableExists = await pool.request().query(`
    SELECT CASE WHEN OBJECT_ID('dbo.SchemaMigrations','U') IS NOT NULL THEN 1 ELSE 0 END AS [exists]
  `);
  if (!tableExists.recordset[0].exists) {
    return MIGRATIONS.map(m => ({
      version:       m.version,
      name:          m.name,
      applied:       false,
      appliedAt:     null,
      executionTime: null,
      success:       null,
      hasDown:       typeof m.down === 'function',
    }));
  }

  const cols = await getSchemaMigrationsColumns(pool);
  const hasExtended = cols.has('executionTime') && cols.has('success');

  const select = hasExtended
    ? `SELECT version, name, appliedAt, executionTime, success FROM SchemaMigrations ORDER BY version`
    : `SELECT version, name, appliedAt FROM SchemaMigrations ORDER BY version`;

  const applied = await pool.request().query(select);
  const appliedMap = new Map(applied.recordset.map(r => [r.version, r]));

  return MIGRATIONS.map(m => {
    const row = appliedMap.get(m.version);
    return {
      version:       m.version,
      name:          m.name,
      applied:       !!row,
      appliedAt:     row ? row.appliedAt : null,
      executionTime: row ? (row.executionTime ?? null) : null,
      success:       row ? (row.success    ?? null) : null,
      hasDown:       typeof m.down === 'function',
    };
  });
}

module.exports = { runMigrations, rollbackMigrations, getMigrationStatus, MIGRATIONS };
