'use strict';

/**
 * Migration 014 — Extend SchemaMigrations with executionTime + success
 *
 * Existing rows receive:
 *   executionTime = NULL  (unknown — applied before tracking was available)
 *   success       = 1    (DEFAULT fills in; they ran successfully or we wouldn't be here)
 */

module.exports = {
  version: '014',
  name: 'extend_schema_migrations',

  async up(pool, sql) {
    await pool.request().query(`
      IF COL_LENGTH('dbo.SchemaMigrations','executionTime') IS NULL
        ALTER TABLE SchemaMigrations ADD executionTime INT NULL;
    `);

    await pool.request().query(`
      IF COL_LENGTH('dbo.SchemaMigrations','success') IS NULL
        ALTER TABLE SchemaMigrations
          ADD success BIT NOT NULL
          CONSTRAINT DF_SchemaMigrations_success DEFAULT 1;
    `);
  },

  async down(pool, sql) {
    // Drop DEFAULT constraint before dropping the success column
    await pool.request().query(`
      IF EXISTS (
        SELECT 1 FROM sys.default_constraints
        WHERE name = 'DF_SchemaMigrations_success'
          AND parent_object_id = OBJECT_ID('dbo.SchemaMigrations')
      )
        ALTER TABLE SchemaMigrations DROP CONSTRAINT DF_SchemaMigrations_success;
    `);

    const stmts = [
      `IF COL_LENGTH('dbo.SchemaMigrations','success')       IS NOT NULL ALTER TABLE SchemaMigrations DROP COLUMN success`,
      `IF COL_LENGTH('dbo.SchemaMigrations','executionTime') IS NOT NULL ALTER TABLE SchemaMigrations DROP COLUMN executionTime`,
    ];
    for (const s of stmts) await pool.request().query(s);
  },
};
