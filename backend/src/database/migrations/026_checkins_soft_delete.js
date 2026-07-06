'use strict';

/**
 * Migration 026 — Soft-delete cho CheckIns (M-03)
 *
 * Chấm công là dữ liệu gốc để tính lương & đối soát tranh chấp. Xóa cứng (DELETE) làm
 * mất khả năng kiểm toán. Chuyển sang soft-delete: giữ hàng + ảnh, đánh dấu isDeleted.
 * Mọi truy vấn đọc (lịch sử, lương, timesheet, dashboard) lọc isDeleted = 0.
 */

const version = '026';
const name    = 'checkins_soft_delete';

async function up(pool, sql) {
  await pool.request().query(`
    IF COL_LENGTH('dbo.CheckIns', 'isDeleted') IS NULL
      ALTER TABLE CheckIns ADD isDeleted BIT NOT NULL CONSTRAINT DF_CheckIns_isDeleted DEFAULT 0;
  `);
  await pool.request().query(`
    IF COL_LENGTH('dbo.CheckIns', 'deletedAt') IS NULL ALTER TABLE CheckIns ADD deletedAt DATETIME2 NULL;
  `);
  await pool.request().query(`
    IF COL_LENGTH('dbo.CheckIns', 'deletedBy') IS NULL ALTER TABLE CheckIns ADD deletedBy INT NULL;
  `);
  // Index hỗ trợ các truy vấn lọc theo user + trạng thái (đa số reader lọc userId & isDeleted).
  await pool.request().query(`
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_CheckIns_user_active')
      CREATE INDEX IX_CheckIns_user_active ON CheckIns(userId, isDeleted) INCLUDE (checkTime);
  `);
}

async function down(pool, sql) {
  await pool.request().query(`DROP INDEX IF EXISTS IX_CheckIns_user_active ON CheckIns;`);
  await pool.request().query(`
    IF COL_LENGTH('dbo.CheckIns', 'isDeleted') IS NOT NULL
    BEGIN
      IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_CheckIns_isDeleted')
        ALTER TABLE CheckIns DROP CONSTRAINT DF_CheckIns_isDeleted;
      ALTER TABLE CheckIns DROP COLUMN isDeleted;
    END
  `);
  await pool.request().query(`IF COL_LENGTH('dbo.CheckIns','deletedAt') IS NOT NULL ALTER TABLE CheckIns DROP COLUMN deletedAt;`);
  await pool.request().query(`IF COL_LENGTH('dbo.CheckIns','deletedBy') IS NOT NULL ALTER TABLE CheckIns DROP COLUMN deletedBy;`);
}

module.exports = { version, name, up, down };
