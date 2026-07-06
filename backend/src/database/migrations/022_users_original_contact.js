'use strict';

/**
 * Migration 022 — Users original contact columns
 *
 * `phone`/`idCard` are NOT NULL UNIQUE, so a soft-deleted user's row can't
 * free them up for reuse without violating the constraint. deleteUser()
 * now tombstones phone/idCard (e.g. 'DEL123') and copies the real values
 * here first — so a deleted account's original phone/idCard stays
 * searchable (for the "restore or create new?" admin prompt in
 * pendingRegistrations.service.js) without blocking a fresh registration.
 */

const version = '022';
const name    = 'users_original_contact';

async function up(pool, sql) {
  await pool.request().query(`
    IF COL_LENGTH('dbo.Users','originalPhone') IS NULL
      ALTER TABLE Users ADD originalPhone NVARCHAR(15) NULL;
  `);
  await pool.request().query(`
    IF COL_LENGTH('dbo.Users','originalIdCard') IS NULL
      ALTER TABLE Users ADD originalIdCard NVARCHAR(20) NULL;
  `);
  await pool.request().query(`
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Users_OriginalContact' AND object_id = OBJECT_ID('dbo.Users'))
      CREATE INDEX IX_Users_OriginalContact ON Users(originalPhone, originalIdCard) WHERE isDeleted = 1;
  `);
}

async function down(pool, sql) {
  await pool.request().query(`
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Users_OriginalContact' AND object_id = OBJECT_ID('dbo.Users'))
      DROP INDEX IX_Users_OriginalContact ON Users;
  `);
  await pool.request().query(`
    IF COL_LENGTH('dbo.Users','originalIdCard') IS NOT NULL ALTER TABLE Users DROP COLUMN originalIdCard;
  `);
  await pool.request().query(`
    IF COL_LENGTH('dbo.Users','originalPhone') IS NOT NULL ALTER TABLE Users DROP COLUMN originalPhone;
  `);
}

module.exports = { version, name, up, down };
