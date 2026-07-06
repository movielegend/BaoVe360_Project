'use strict';

/**
 * Migration 015 — Add missing FK constraints
 *
 * All constraints use WITH NOCHECK so existing data is not validated.
 * New inserts/updates after this migration WILL be checked.
 *
 * Tables touched:
 *   PendingRegistrations.reviewedBy → Users(id)
 *   Notifications.userId            → Users(id)  [nullable — NULL bypasses FK check]
 *   Tasks.departmentId              → Departments(id) [nullable]
 *
 * Intentionally NOT added:
 *   EquipmentReport.equipmentId  — column is NVARCHAR(50), FK not possible (table is deprecated)
 *   EquipmentReport.reviewedBy   — deprecated table, cleanup deferred
 */

module.exports = {
  version: '015',
  name: 'fk_constraints',

  async up(pool, sql) {
    // ── PendingRegistrations.reviewedBy → Users(id) ────────────────────────
    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.foreign_keys
        WHERE name = 'FK_PendingRegistrations_ReviewedBy'
          AND parent_object_id = OBJECT_ID('dbo.PendingRegistrations')
      )
        ALTER TABLE PendingRegistrations
          WITH NOCHECK
          ADD CONSTRAINT FK_PendingRegistrations_ReviewedBy
            FOREIGN KEY (reviewedBy) REFERENCES Users(id);
    `);

    // ── Notifications.userId → Users(id) ───────────────────────────────────
    // userId is nullable: NULL rows represent broadcast notifications (no specific user).
    // The FK only applies when userId IS NOT NULL.
    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.foreign_keys
        WHERE name = 'FK_Notifications_UserId'
          AND parent_object_id = OBJECT_ID('dbo.Notifications')
      )
        ALTER TABLE Notifications
          WITH NOCHECK
          ADD CONSTRAINT FK_Notifications_UserId
            FOREIGN KEY (userId) REFERENCES Users(id);
    `);

    // ── Tasks.departmentId → Departments(id) ───────────────────────────────
    // Departments table is created in migration 006.
    // departmentId is nullable: tasks without a department assignment have NULL.
    await pool.request().query(`
      IF OBJECT_ID('dbo.Departments','U') IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM sys.foreign_keys
          WHERE name = 'FK_Tasks_Department'
            AND parent_object_id = OBJECT_ID('dbo.Tasks')
        )
        ALTER TABLE Tasks
          WITH NOCHECK
          ADD CONSTRAINT FK_Tasks_Department
            FOREIGN KEY (departmentId) REFERENCES Departments(id);
    `);
  },

  async down(pool, sql) {
    const constraints = [
      { table: 'PendingRegistrations', name: 'FK_PendingRegistrations_ReviewedBy' },
      { table: 'Notifications',        name: 'FK_Notifications_UserId' },
      { table: 'Tasks',                name: 'FK_Tasks_Department' },
    ];
    for (const { table, name } of constraints) {
      await pool.request().query(`
        IF EXISTS (
          SELECT 1 FROM sys.foreign_keys
          WHERE name = '${name}' AND parent_object_id = OBJECT_ID('dbo.${table}')
        )
          ALTER TABLE ${table} DROP CONSTRAINT ${name};
      `);
    }
  },
};
