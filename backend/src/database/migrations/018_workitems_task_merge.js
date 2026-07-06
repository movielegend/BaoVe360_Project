'use strict';

module.exports = {
  version: '018',
  name: 'workitems_task_merge',

  async up(pool, sql) {
    // ── 1. Expand WorkItems.status CHECK (add DECLINED, OVERDUE) ─────────
    await pool.request().query(`
      DECLARE @sc NVARCHAR(256)
      SELECT @sc = cc.name
      FROM sys.check_constraints cc
      JOIN sys.columns c ON cc.parent_object_id = c.object_id AND cc.parent_column_id = c.column_id
      WHERE OBJECT_NAME(cc.parent_object_id) = 'WorkItems' AND c.name = 'status'
      IF @sc IS NOT NULL EXEC('ALTER TABLE WorkItems DROP CONSTRAINT [' + @sc + ']')
    `);
    await pool.request().query(`
      ALTER TABLE WorkItems ADD CHECK (status IN (
        'NEW','ACCEPTED','DECLINED','PROCESSING','PAUSED',
        'WAITING_REVIEW','REWORK','OVERDUE','COMPLETED','CLOSED','CANCELLED'
      ))
    `);

    // ── 2. Expand WorkItems.itemType CHECK (add QUICK_TASK) ──────────────
    await pool.request().query(`
      DECLARE @tc NVARCHAR(256)
      SELECT @tc = cc.name
      FROM sys.check_constraints cc
      JOIN sys.columns c ON cc.parent_object_id = c.object_id AND cc.parent_column_id = c.column_id
      WHERE OBJECT_NAME(cc.parent_object_id) = 'WorkItems' AND c.name = 'itemType'
      IF @tc IS NOT NULL EXEC('ALTER TABLE WorkItems DROP CONSTRAINT [' + @tc + ']')
    `);
    await pool.request().query(`
      ALTER TABLE WorkItems ADD CHECK (itemType IN ('MANAGEMENT','DEPARTMENT','REQUEST','QUICK_TASK'))
    `);

    // ── 3. Add migratedToWorkItemId to Tasks (migration tracker) ─────────
    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID('Tasks') AND name = 'migratedToWorkItemId'
      )
        ALTER TABLE Tasks ADD migratedToWorkItemId INT NULL
    `);

    // ── 4. Data migration: Tasks → WorkItems (QUICK_TASK) ────────────────
    // Only migrate tasks not yet migrated. Maps status/priority to WorkItems values.
    // After migration Tasks is read-only; WorkItems is source of truth.
    const tasksRes = await pool.request().query(`
      SELECT
        t.id, t.title, t.description, t.priority, t.status,
        t.departmentId,
        ISNULL(t.ownerId, t.createdById) AS createdBy,
        t.assignedTo, t.deadline, ISNULL(t.progress, 0) AS progress,
        t.startedAt, t.completedAt,
        CASE WHEN ISNULL(t.isActive, 1) = 0 THEN 1 ELSE 0 END AS isDeleted,
        t.createdAt, t.updatedAt
      FROM Tasks t
      WHERE t.migratedToWorkItemId IS NULL
        AND t.title IS NOT NULL
    `);

    const tasks = tasksRes.recordset;
    if (tasks.length === 0) {
      console.log('[018] No tasks to migrate');
      return;
    }

    // Get current max TASK-NNN number to generate sequential item codes
    const maxRes = await pool.request().query(`
      SELECT ISNULL(MAX(
        CASE WHEN itemCode LIKE 'TASK-%'
          THEN TRY_CAST(SUBSTRING(itemCode, 6, 10) AS INT)
          ELSE 0 END
      ), 0) AS maxNum
      FROM WorkItems
    `);
    let nextNum = (maxRes.recordset[0]?.maxNum || 0) + 1;

    const priorityMap = { low: 'LOW', normal: 'MEDIUM', high: 'HIGH', urgent: 'CRITICAL' };
    const statusMap   = {
      NOT_STARTED: 'NEW', NEW: 'NEW', IN_PROGRESS: 'PROCESSING',
      PAUSED: 'PAUSED', EXTENDED: 'PROCESSING',
      COMPLETED: 'COMPLETED', CANCELLED: 'CANCELLED',
    };

    for (const t of tasks) {
      const itemCode = `TASK-${String(nextNum).padStart(3, '0')}`;
      const priority = priorityMap[t.priority] || 'MEDIUM';
      const status   = statusMap[t.status]     || 'NEW';

      const ins = await pool.request()
        .input('itemCode',    sql.NVarChar,  itemCode)
        .input('title',       sql.NVarChar,  t.title)
        .input('description', sql.NVarChar,  t.description || null)
        .input('priority',    sql.NVarChar,  priority)
        .input('status',      sql.NVarChar,  status)
        .input('deptId',      sql.Int,       t.departmentId || null)
        .input('createdBy',   sql.Int,       t.createdBy    || null)
        .input('assignedTo',  sql.Int,       t.assignedTo   || null)
        .input('deadline',    sql.DateTime2, t.deadline     || null)
        .input('progress',    sql.Int,       t.progress)
        .input('startedAt',   sql.DateTime2, t.startedAt    || null)
        .input('completedAt', sql.DateTime2, t.completedAt  || null)
        .input('isDeleted',   sql.Bit,       t.isDeleted)
        .input('createdAt',   sql.DateTime2, t.createdAt)
        .input('updatedAt',   sql.DateTime2, t.updatedAt)
        .query(`
          INSERT INTO WorkItems
            (itemCode, itemType, title, description, priority, status,
             departmentId, createdBy, assignedTo, deadline, progress,
             startedAt, completedAt, isDeleted, createdAt, updatedAt)
          OUTPUT INSERTED.id
          VALUES
            (@itemCode, 'QUICK_TASK', @title, @description, @priority, @status,
             @deptId, @createdBy, @assignedTo, @deadline, @progress,
             @startedAt, @completedAt, @isDeleted, @createdAt, @updatedAt)
        `);

      const newId = ins.recordset[0]?.id;
      if (newId) {
        await pool.request()
          .input('tid', sql.Int, t.id)
          .input('wid', sql.Int, newId)
          .query(`UPDATE Tasks SET migratedToWorkItemId = @wid WHERE id = @tid`);
      }
      nextNum++;
    }

    console.log(`[018] Migrated ${tasks.length} tasks to WorkItems as QUICK_TASK`);
  },

  async down(pool, sql) {
    // Remove migrated QUICK_TASK items, restore CHECK constraints
    await pool.request().query(`DELETE FROM WorkItems WHERE itemType = 'QUICK_TASK'`);
    await pool.request().query(`
      IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='migratedToWorkItemId')
        ALTER TABLE Tasks DROP COLUMN migratedToWorkItemId
    `);

    // Restore original CHECK constraints
    await pool.request().query(`
      DECLARE @sc NVARCHAR(256)
      SELECT @sc = cc.name FROM sys.check_constraints cc
      JOIN sys.columns c ON cc.parent_object_id = c.object_id AND cc.parent_column_id = c.column_id
      WHERE OBJECT_NAME(cc.parent_object_id) = 'WorkItems' AND c.name = 'status'
      IF @sc IS NOT NULL EXEC('ALTER TABLE WorkItems DROP CONSTRAINT [' + @sc + ']')
    `);
    await pool.request().query(`
      ALTER TABLE WorkItems ADD CHECK (status IN (
        'NEW','ACCEPTED','PROCESSING','PAUSED','WAITING_REVIEW','REWORK','COMPLETED','CLOSED','CANCELLED'
      ))
    `);
    await pool.request().query(`
      DECLARE @tc NVARCHAR(256)
      SELECT @tc = cc.name FROM sys.check_constraints cc
      JOIN sys.columns c ON cc.parent_object_id = c.object_id AND cc.parent_column_id = c.column_id
      WHERE OBJECT_NAME(cc.parent_object_id) = 'WorkItems' AND c.name = 'itemType'
      IF @tc IS NOT NULL EXEC('ALTER TABLE WorkItems DROP CONSTRAINT [' + @tc + ']')
    `);
    await pool.request().query(`
      ALTER TABLE WorkItems ADD CHECK (itemType IN ('MANAGEMENT','DEPARTMENT','REQUEST'))
    `);
  },
};
