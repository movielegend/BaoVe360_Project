'use strict';

/**
 * Migration 013 — Schema Consistency: CHECK Constraints + Missing Indexes
 *
 * Scope:
 *   1. CHECK constraints (WITH NOCHECK — enforces on new data only, safe for existing rows)
 *   2. Composite indexes for high-frequency queries
 *
 * NOT in scope:
 *   - Business logic changes
 *   - API changes
 *   - Timezone migration (documented in docs/TIMEZONE_POLICY.md, deferred to Phase 6)
 *   - Nullable → NOT NULL changes (requires data verification, deferred)
 */

module.exports = {
  version: '013',
  name: 'consistency_constraints_indexes',

  async up(pool, sql) {
    async function addCheck(table, constraintName, expression) {
      await pool.request().query(`
        IF NOT EXISTS (
          SELECT 1 FROM sys.check_constraints
          WHERE name = '${constraintName}'
            AND parent_object_id = OBJECT_ID('dbo.${table}')
        )
          ALTER TABLE ${table}
            WITH NOCHECK
            ADD CONSTRAINT ${constraintName} CHECK (${expression});
      `);
    }

    async function addIndex(ddl) {
      await pool.request().query(ddl);
    }

    // ── CHECK CONSTRAINTS ─────────────────────────────────────────────────────

    await addCheck('Users', 'CK_Users_role',
      `role IN ('admin','leader','employee')`);
    await addCheck('Users', 'CK_Users_status',
      `status IN ('pending','approved','rejected')`);
    await addCheck('CheckIns', 'CK_CheckIns_checkType',
      `checkType IN ('checkin','checkout')`);
    await addCheck('Targets', 'CK_Targets_status',
      `status IN ('active','inactive')`);
    await addCheck('Shifts', 'CK_Shifts_status',
      `status IN ('scheduled','confirmed','completed','cancelled')`);
    await addCheck('Requests', 'CK_Requests_status',
      `status IN ('pending','approved','rejected')`);
    await addCheck('Payroll', 'CK_Payroll_status',
      `status IN ('draft','confirmed','paid')`);
    await addCheck('Equipment', 'CK_Equipment_status',
      `status IN ('available','assigned','maintenance','lost')`);
    await addCheck('EquipmentAssignments', 'CK_EquipmentAssignments_status',
      `status IN ('active','inactive')`);
    await addCheck('PendingRegistrations', 'CK_PendingRegistrations_status',
      `status IN ('pending','approved','rejected')`);
    await addCheck('EquipmentReport', 'CK_EquipmentReport_reportType',
      `reportType IN ('damage','lost')`);
    await addCheck('EquipmentReport', 'CK_EquipmentReport_status',
      `status IN ('pending','approved','rejected')`);
    await addCheck('TargetAssignments', 'CK_TargetAssignments_status',
      `status IN ('active','revoked')`);

    // ── COMPOSITE INDEXES ─────────────────────────────────────────────────────

    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_CheckIns_UserId_CheckTime' AND object_id=OBJECT_ID('dbo.CheckIns'))
        CREATE INDEX IX_CheckIns_UserId_CheckTime ON CheckIns(userId, checkTime DESC);
    `);
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_CheckIns_UserId_FaceVerified_CheckTime' AND object_id=OBJECT_ID('dbo.CheckIns'))
        CREATE INDEX IX_CheckIns_UserId_FaceVerified_CheckTime ON CheckIns(userId, faceVerified, checkTime)
        WHERE faceVerified = 1;
    `);
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Payroll_UserId_MonthYear' AND object_id=OBJECT_ID('dbo.Payroll'))
        CREATE UNIQUE INDEX IX_Payroll_UserId_MonthYear ON Payroll(userId, monthYear);
    `);
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Shifts_UserId_ShiftDate' AND object_id=OBJECT_ID('dbo.Shifts'))
        CREATE INDEX IX_Shifts_UserId_ShiftDate ON Shifts(userId, shiftDate);
    `);
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Notifications_UserId_CreatedAt' AND object_id=OBJECT_ID('dbo.Notifications'))
        CREATE INDEX IX_Notifications_UserId_CreatedAt ON Notifications(userId, isRead, createdAt DESC);
    `);
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Users_Role_Status_Active' AND object_id=OBJECT_ID('dbo.Users'))
        CREATE INDEX IX_Users_Role_Status_Active ON Users(role, status, isActive)
        WHERE isDeleted = 0;
    `);
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Requests_UserId_Type_Status' AND object_id=OBJECT_ID('dbo.Requests'))
        CREATE INDEX IX_Requests_UserId_Type_Status ON Requests(userId, requestType, status);
    `);
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_LocationTracking_UserId_RecordedAt' AND object_id=OBJECT_ID('dbo.LocationTracking'))
        CREATE INDEX IX_LocationTracking_UserId_RecordedAt ON LocationTracking(userId, recordedAt DESC, id DESC);
    `);
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Tasks_AssignedTo_Status' AND object_id=OBJECT_ID('dbo.Tasks'))
        CREATE INDEX IX_Tasks_AssignedTo_Status ON Tasks(assignedTo, status)
        WHERE isActive = 1;
    `);
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Tasks_ParentTaskId_Status' AND object_id=OBJECT_ID('dbo.Tasks'))
        CREATE INDEX IX_Tasks_ParentTaskId_Status ON Tasks(parentTaskId, status)
        WHERE parentTaskId IS NOT NULL;
    `);
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_FaceData_UserId_UpdatedAt' AND object_id=OBJECT_ID('dbo.FaceData'))
        CREATE INDEX IX_FaceData_UserId_UpdatedAt ON FaceData(userId, updatedAt DESC);
    `);
  },

  async down(pool, sql) {
    // Drop CHECK constraints
    const checks = [
      { table: 'Users',                  name: 'CK_Users_role' },
      { table: 'Users',                  name: 'CK_Users_status' },
      { table: 'CheckIns',               name: 'CK_CheckIns_checkType' },
      { table: 'Targets',                name: 'CK_Targets_status' },
      { table: 'Shifts',                 name: 'CK_Shifts_status' },
      { table: 'Requests',               name: 'CK_Requests_status' },
      { table: 'Payroll',                name: 'CK_Payroll_status' },
      { table: 'Equipment',              name: 'CK_Equipment_status' },
      { table: 'EquipmentAssignments',   name: 'CK_EquipmentAssignments_status' },
      { table: 'PendingRegistrations',   name: 'CK_PendingRegistrations_status' },
      { table: 'EquipmentReport',        name: 'CK_EquipmentReport_reportType' },
      { table: 'EquipmentReport',        name: 'CK_EquipmentReport_status' },
      { table: 'TargetAssignments',      name: 'CK_TargetAssignments_status' },
    ];
    for (const { table, name } of checks) {
      await pool.request().query(`
        IF EXISTS (
          SELECT 1 FROM sys.check_constraints
          WHERE name='${name}' AND parent_object_id=OBJECT_ID('dbo.${table}')
        )
          ALTER TABLE ${table} DROP CONSTRAINT ${name};
      `);
    }

    // Drop composite indexes
    const indexes = [
      { table: 'CheckIns',         name: 'IX_CheckIns_UserId_CheckTime' },
      { table: 'CheckIns',         name: 'IX_CheckIns_UserId_FaceVerified_CheckTime' },
      { table: 'Payroll',          name: 'IX_Payroll_UserId_MonthYear' },
      { table: 'Shifts',           name: 'IX_Shifts_UserId_ShiftDate' },
      { table: 'Notifications',    name: 'IX_Notifications_UserId_CreatedAt' },
      { table: 'Users',            name: 'IX_Users_Role_Status_Active' },
      { table: 'Requests',         name: 'IX_Requests_UserId_Type_Status' },
      { table: 'LocationTracking', name: 'IX_LocationTracking_UserId_RecordedAt' },
      { table: 'Tasks',            name: 'IX_Tasks_AssignedTo_Status' },
      { table: 'Tasks',            name: 'IX_Tasks_ParentTaskId_Status' },
      { table: 'FaceData',         name: 'IX_FaceData_UserId_UpdatedAt' },
    ];
    for (const { table, name } of indexes) {
      await pool.request().query(`
        IF EXISTS (SELECT 1 FROM sys.indexes WHERE name='${name}' AND object_id=OBJECT_ID('dbo.${table}'))
          DROP INDEX ${name} ON ${table};
      `);
    }
  },
};
