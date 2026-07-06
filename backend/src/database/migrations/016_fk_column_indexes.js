'use strict';

/**
 * Migration 016 — Indexes on FK columns
 *
 * SQL Server does NOT automatically create indexes on FK columns (unlike MySQL/PostgreSQL).
 * Every un-indexed FK column causes a full table scan on the child table during JOIN or
 * ON DELETE/UPDATE cascades.
 *
 * This migration covers all FK columns identified in the Sprint 1.4 audit that lack indexes.
 * Composite indexes from Sprint 1.2 (013) that already cover a column are noted but not duplicated.
 */

module.exports = {
  version: '016',
  name: 'fk_column_indexes',

  async up(pool, sql) {
    async function addIndex(ddl) {
      await pool.request().query(ddl);
    }

    // ── Shifts ────────────────────────────────────────────────────────────────
    // targetId: no index — used in schedule queries filtered by target
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Shifts_TargetId' AND object_id=OBJECT_ID('dbo.Shifts'))
        CREATE INDEX IX_Shifts_TargetId ON Shifts(targetId);
    `);

    // ── CheckIns ─────────────────────────────────────────────────────────────
    // shiftId: no index — used in JOIN to Shifts for detailed attendance reports
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_CheckIns_ShiftId' AND object_id=OBJECT_ID('dbo.CheckIns'))
        CREATE INDEX IX_CheckIns_ShiftId ON CheckIns(shiftId)
        WHERE shiftId IS NOT NULL;
    `);

    // ── Requests ──────────────────────────────────────────────────────────────
    // approvedBy: admin audit trail — who approved what requests
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Requests_ApprovedBy' AND object_id=OBJECT_ID('dbo.Requests'))
        CREATE INDEX IX_Requests_ApprovedBy ON Requests(approvedBy)
        WHERE approvedBy IS NOT NULL;
    `);

    // ── Equipment ─────────────────────────────────────────────────────────────
    // categoryId: browse equipment by category — most common inventory query
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Equipment_CategoryId' AND object_id=OBJECT_ID('dbo.Equipment'))
        CREATE INDEX IX_Equipment_CategoryId ON Equipment(categoryId);
    `);

    // ── EquipmentAssignments ──────────────────────────────────────────────────
    // equipmentId: find all assignments for a given piece of equipment
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_EquipmentAssignments_EquipmentId' AND object_id=OBJECT_ID('dbo.EquipmentAssignments'))
        CREATE INDEX IX_EquipmentAssignments_EquipmentId ON EquipmentAssignments(equipmentId);
    `);
    // userId: find all equipment assigned to a user
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_EquipmentAssignments_UserId' AND object_id=OBJECT_ID('dbo.EquipmentAssignments'))
        CREATE INDEX IX_EquipmentAssignments_UserId ON EquipmentAssignments(userId, status);
    `);

    // ── EquipmentReports ──────────────────────────────────────────────────────
    // equipmentId: find all reports for a given piece of equipment
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_EquipmentReports_EquipmentId' AND object_id=OBJECT_ID('dbo.EquipmentReports'))
        CREATE INDEX IX_EquipmentReports_EquipmentId ON EquipmentReports(equipmentId);
    `);
    // userId: find reports submitted by a user
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_EquipmentReports_UserId' AND object_id=OBJECT_ID('dbo.EquipmentReports'))
        CREATE INDEX IX_EquipmentReports_UserId ON EquipmentReports(userId);
    `);

    // ── TaskAssignments ───────────────────────────────────────────────────────
    // taskId: find all assignments for a task (task detail view)
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_TaskAssignments_TaskId' AND object_id=OBJECT_ID('dbo.TaskAssignments'))
        CREATE INDEX IX_TaskAssignments_TaskId ON TaskAssignments(taskId);
    `);
    // userId + status: user's task list — most queried path in task management
    // Note: IX_Tasks_AssignedTo_Status (013) covers Tasks.assignedTo; this covers TaskAssignments.userId
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_TaskAssignments_UserId_Status' AND object_id=OBJECT_ID('dbo.TaskAssignments'))
        CREATE INDEX IX_TaskAssignments_UserId_Status ON TaskAssignments(userId, status);
    `);

    // ── TaskStatusHistory ─────────────────────────────────────────────────────
    // assignmentId: history for a specific assignment
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_TaskStatusHistory_AssignmentId' AND object_id=OBJECT_ID('dbo.TaskStatusHistory'))
        CREATE INDEX IX_TaskStatusHistory_AssignmentId ON TaskStatusHistory(assignmentId);
    `);
    // taskId: full history of a task (across all assignments)
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_TaskStatusHistory_TaskId' AND object_id=OBJECT_ID('dbo.TaskStatusHistory'))
        CREATE INDEX IX_TaskStatusHistory_TaskId ON TaskStatusHistory(taskId)
        WHERE taskId IS NOT NULL;
    `);

    // ── TaskExtensions ────────────────────────────────────────────────────────
    // assignmentId: extensions for a specific assignment
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_TaskExtensions_AssignmentId' AND object_id=OBJECT_ID('dbo.TaskExtensions'))
        CREATE INDEX IX_TaskExtensions_AssignmentId ON TaskExtensions(assignmentId)
        WHERE assignmentId IS NOT NULL;
    `);
    // taskId: extensions linked directly to a task (enterprise v2 path)
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_TaskExtensions_TaskId' AND object_id=OBJECT_ID('dbo.TaskExtensions'))
        CREATE INDEX IX_TaskExtensions_TaskId ON TaskExtensions(taskId)
        WHERE taskId IS NOT NULL;
    `);
    // requestedById: find all extension requests by a user
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_TaskExtensions_RequestedById' AND object_id=OBJECT_ID('dbo.TaskExtensions'))
        CREATE INDEX IX_TaskExtensions_RequestedById ON TaskExtensions(requestedById, status);
    `);

    // ── EmployeeShiftAssignments ──────────────────────────────────────────────
    // shiftTemplateId: find all employees on a specific shift template
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_EmployeeShiftAssignments_ShiftTemplateId' AND object_id=OBJECT_ID('dbo.EmployeeShiftAssignments'))
        CREATE INDEX IX_EmployeeShiftAssignments_ShiftTemplateId ON EmployeeShiftAssignments(shiftTemplateId);
    `);
    // targetId: find all shift assignments for a specific target location
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_EmployeeShiftAssignments_TargetId' AND object_id=OBJECT_ID('dbo.EmployeeShiftAssignments'))
        CREATE INDEX IX_EmployeeShiftAssignments_TargetId ON EmployeeShiftAssignments(targetId)
        WHERE targetId IS NOT NULL;
    `);

    // ── Tasks.departmentId ────────────────────────────────────────────────────
    // FK added in migration 015 — index the column for department-based task queries
    await addIndex(`
      IF OBJECT_ID('dbo.Tasks','U') IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Tasks_DepartmentId' AND object_id=OBJECT_ID('dbo.Tasks'))
        CREATE INDEX IX_Tasks_DepartmentId ON Tasks(departmentId)
        WHERE departmentId IS NOT NULL;
    `);

    // ── PendingRegistrations.reviewedBy ───────────────────────────────────────
    // FK added in 015 — support queries like "show registrations I reviewed"
    await addIndex(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_PendingRegistrations_ReviewedBy' AND object_id=OBJECT_ID('dbo.PendingRegistrations'))
        CREATE INDEX IX_PendingRegistrations_ReviewedBy ON PendingRegistrations(reviewedBy)
        WHERE reviewedBy IS NOT NULL;
    `);
  },

  async down(pool, sql) {
    const indexes = [
      { table: 'Shifts',                      name: 'IX_Shifts_TargetId' },
      { table: 'CheckIns',                     name: 'IX_CheckIns_ShiftId' },
      { table: 'Requests',                     name: 'IX_Requests_ApprovedBy' },
      { table: 'Equipment',                    name: 'IX_Equipment_CategoryId' },
      { table: 'EquipmentAssignments',         name: 'IX_EquipmentAssignments_EquipmentId' },
      { table: 'EquipmentAssignments',         name: 'IX_EquipmentAssignments_UserId' },
      { table: 'EquipmentReports',             name: 'IX_EquipmentReports_EquipmentId' },
      { table: 'EquipmentReports',             name: 'IX_EquipmentReports_UserId' },
      { table: 'TaskAssignments',              name: 'IX_TaskAssignments_TaskId' },
      { table: 'TaskAssignments',              name: 'IX_TaskAssignments_UserId_Status' },
      { table: 'TaskStatusHistory',            name: 'IX_TaskStatusHistory_AssignmentId' },
      { table: 'TaskStatusHistory',            name: 'IX_TaskStatusHistory_TaskId' },
      { table: 'TaskExtensions',               name: 'IX_TaskExtensions_AssignmentId' },
      { table: 'TaskExtensions',               name: 'IX_TaskExtensions_TaskId' },
      { table: 'TaskExtensions',               name: 'IX_TaskExtensions_RequestedById' },
      { table: 'EmployeeShiftAssignments',     name: 'IX_EmployeeShiftAssignments_ShiftTemplateId' },
      { table: 'EmployeeShiftAssignments',     name: 'IX_EmployeeShiftAssignments_TargetId' },
      { table: 'Tasks',                        name: 'IX_Tasks_DepartmentId' },
      { table: 'PendingRegistrations',         name: 'IX_PendingRegistrations_ReviewedBy' },
    ];
    for (const { table, name } of indexes) {
      await pool.request().query(`
        IF EXISTS (SELECT 1 FROM sys.indexes WHERE name='${name}' AND object_id=OBJECT_ID('dbo.${table}'))
          DROP INDEX ${name} ON ${table};
      `);
    }
  },
};
