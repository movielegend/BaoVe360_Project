'use strict';

/**
 * Bước 5 — Cross-dept 2-tầng full rebuild:
 *  • Thêm PENDING_ADMIN_REVIEW vào requestStatus CHECK
 *  • Thêm assignedEmployeeId (target leader có thể giao cho employee cụ thể)
 *  • Thêm adminReviewedAt + adminNote (cho admin final sign-off)
 */
module.exports = {
  version: '019',
  name: 'crossdept_v2',

  async up(pool, sql) {
    // ── 1. Expand requestStatus CHECK ────────────────────────────────
    await pool.request().query(`
      DECLARE @cn NVARCHAR(256)
      SELECT @cn = cc.name
      FROM sys.check_constraints cc
      JOIN sys.columns c ON cc.parent_object_id = c.object_id AND cc.parent_column_id = c.column_id
      WHERE OBJECT_NAME(cc.parent_object_id) = 'CrossDeptWorkflows' AND c.name = 'requestStatus'
      IF @cn IS NOT NULL EXEC('ALTER TABLE CrossDeptWorkflows DROP CONSTRAINT [' + @cn + ']')
    `);
    await pool.request().query(`
      ALTER TABLE CrossDeptWorkflows ADD CHECK (requestStatus IN (
        'PENDING_SOURCE_APPROVAL',
        'PENDING_TARGET_ACCEPT',
        'IN_PROGRESS',
        'PENDING_TARGET_CONFIRM',
        'PENDING_SOURCE_REVIEW',
        'PENDING_ADMIN_REVIEW',
        'COMPLETED',
        'REJECTED',
        'CANCELLED'
      ))
    `);

    // ── 2. Add assignedEmployeeId ─────────────────────────────────────
    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID('CrossDeptWorkflows') AND name = 'assignedEmployeeId'
      )
        ALTER TABLE CrossDeptWorkflows ADD assignedEmployeeId INT NULL
    `);

    // ── 3. Add admin columns ──────────────────────────────────────────
    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID('CrossDeptWorkflows') AND name = 'adminReviewedAt'
      )
        ALTER TABLE CrossDeptWorkflows ADD adminReviewedAt DATETIME2 NULL
    `);
    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID('CrossDeptWorkflows') AND name = 'adminNote'
      )
        ALTER TABLE CrossDeptWorkflows ADD adminNote NVARCHAR(500) NULL
    `);

    console.log('[019] crossdept_v2 schema upgrade done');
  },

  async down(pool, sql) {
    // Remove new columns
    for (const col of ['assignedEmployeeId', 'adminReviewedAt', 'adminNote']) {
      await pool.request().query(`
        IF EXISTS (
          SELECT 1 FROM sys.columns
          WHERE object_id = OBJECT_ID('CrossDeptWorkflows') AND name = '${col}'
        )
          ALTER TABLE CrossDeptWorkflows DROP COLUMN ${col}
      `);
    }
    // Restore original CHECK (without PENDING_ADMIN_REVIEW)
    await pool.request().query(`
      DECLARE @cn NVARCHAR(256)
      SELECT @cn = cc.name
      FROM sys.check_constraints cc
      JOIN sys.columns c ON cc.parent_object_id = c.object_id AND cc.parent_column_id = c.column_id
      WHERE OBJECT_NAME(cc.parent_object_id) = 'CrossDeptWorkflows' AND c.name = 'requestStatus'
      IF @cn IS NOT NULL EXEC('ALTER TABLE CrossDeptWorkflows DROP CONSTRAINT [' + @cn + ']')
    `);
    await pool.request().query(`
      ALTER TABLE CrossDeptWorkflows ADD CHECK (requestStatus IN (
        'PENDING_SOURCE_APPROVAL','PENDING_TARGET_ACCEPT','IN_PROGRESS',
        'PENDING_TARGET_CONFIRM','PENDING_SOURCE_REVIEW',
        'COMPLETED','REJECTED','CANCELLED'
      ))
    `);
  },
};
