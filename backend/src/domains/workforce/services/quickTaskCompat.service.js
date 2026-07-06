'use strict';

/**
 * Wave 4c: Compatibility adapter making /api/tasks/* endpoints read from WorkItems
 * (itemType = 'QUICK_TASK') instead of the Tasks table.
 *
 * Tasks table is now read-only. WorkItems is the source of truth.
 * ID translation: old Tasks.id → Tasks.migratedToWorkItemId → WorkItems.id
 */
module.exports = function createQuickTaskCompatService({ getPool, sql, broadcastNotification }) {
  const createWorkItemsService = require('../../work/services/workItems.service');
  const wi = createWorkItemsService({ getPool, sql, broadcastNotification });

  // Translate incoming ID: may be old Tasks.id or new WorkItems.id
  async function resolveWorkItemId(pool, rawId) {
    const direct = await pool.request()
      .input('id', sql.Int, rawId)
      .query(`SELECT id FROM WorkItems WHERE id = @id AND itemType = 'QUICK_TASK' AND isDeleted = 0`);
    if (direct.recordset[0]) return rawId;

    const migrated = await pool.request()
      .input('tid', sql.Int, rawId)
      .query(`SELECT migratedToWorkItemId FROM Tasks WHERE id = @tid AND migratedToWorkItemId IS NOT NULL`);
    return migrated.recordset[0]?.migratedToWorkItemId || null;
  }

  // Map WorkItems row to Task-like shape for backward compatibility
  function mapToTask(w) {
    if (!w) return null;
    return {
      id:           w.id,
      itemCode:     w.itemCode,
      title:        w.title,
      description:  w.description,
      status:       w.status,
      priority:     w.priority,
      progress:     w.progress,
      deadline:     w.deadline,
      startDate:    w.startDate || w.startedAt,
      completedAt:  w.completedAt,
      createdAt:    w.createdAt,
      updatedAt:    w.updatedAt,
      departmentId: w.departmentId,
      createdBy:    w.createdBy,
      createdByName:w.createdByName,
      assignedTo:   w.assignedTo,
      assignedToName: w.assignedToName,
      assignedToCode: w.assignedToCode,
      departmentName: w.departmentName,
      // legacy aliases used by some screens
      taskType:     'QUICK_TASK',
      isActive:     !w.isDeleted,
      history:      w.history,
      extensions:   w.extensions,
    };
  }

  async function getMyTasks(userId) {
    const { items } = await wi.listItems(userId, 'employee', { type: 'QUICK_TASK', limit: '200' });
    return items.map(mapToTask);
  }

  async function getLeaderMyTasks(userId) {
    const pool = await getPool();
    const myId = userId;
    // Leader's own QUICK_TASK items
    const r = await pool.request()
      .input('uid',  sql.Int, myId)
      .query(`
        SELECT wi.id, wi.itemCode, wi.title, wi.status, wi.priority, wi.progress,
          wi.deadline, wi.startDate, wi.startedAt, wi.completedAt, wi.createdAt, wi.updatedAt,
          wi.departmentId, wi.createdBy, wi.assignedTo,
          creator.fullName AS createdByName,
          assignee.fullName AS assignedToName, assignee.userCode AS assignedToCode,
          dept.name AS departmentName
        FROM WorkItems wi
        LEFT JOIN Users creator  ON wi.createdBy  = creator.id
        LEFT JOIN Users assignee ON wi.assignedTo = assignee.id
        LEFT JOIN Departments dept ON wi.departmentId = dept.id
        WHERE wi.itemType = 'QUICK_TASK'
          AND wi.isDeleted = 0
          AND (wi.assignedTo = @uid OR wi.createdBy = @uid)
        ORDER BY wi.deadline ASC, wi.createdAt DESC
      `);
    return r.recordset.map(mapToTask);
  }

  async function getLeaderTeamTasks(userId) {
    const pool = await getPool();
    const deptRes = await pool.request()
      .input('uid', sql.Int, userId)
      .query(`SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0`);
    const deptId = deptRes.recordset[0]?.departmentId;
    if (!deptId) return [];

    const r = await pool.request()
      .input('deptId', sql.Int, deptId)
      .query(`
        SELECT wi.id, wi.itemCode, wi.title, wi.status, wi.priority, wi.progress,
          wi.deadline, wi.startDate, wi.startedAt, wi.completedAt, wi.createdAt, wi.updatedAt,
          wi.departmentId, wi.createdBy, wi.assignedTo,
          creator.fullName AS createdByName,
          assignee.fullName AS assignedToName, assignee.userCode AS assignedToCode,
          dept.name AS departmentName
        FROM WorkItems wi
        LEFT JOIN Users creator  ON wi.createdBy  = creator.id
        LEFT JOIN Users assignee ON wi.assignedTo = assignee.id
        LEFT JOIN Departments dept ON wi.departmentId = dept.id
        WHERE wi.itemType = 'QUICK_TASK'
          AND wi.isDeleted = 0
          AND (wi.departmentId = @deptId OR wi.assignedTo IN (
            SELECT id FROM Users WHERE departmentId = @deptId AND isDeleted = 0
          ))
        ORDER BY wi.deadline ASC, wi.createdAt DESC
      `);
    return r.recordset.map(mapToTask);
  }

  async function getAdminTasks(query = {}) {
    const { status, assignedTo, departmentId } = query;
    const { items } = await wi.listItems(null, 'admin', {
      type: 'QUICK_TASK',
      status: status || undefined,
      assignedTo: assignedTo || undefined,
      departmentId: departmentId || undefined,
      limit: query.limit || '100',
      page:  query.page  || '1',
    });
    return items.map(mapToTask);
  }

  async function getTaskDetail(taskId, userId, role) {
    const pool = await getPool();
    const wiId = await resolveWorkItemId(pool, taskId);
    if (!wiId) return { notFound: true };
    const result = await wi.getItemById(wiId, userId, role);
    if (!result.ok) return result;
    return { ok: true, task: mapToTask(result.item) };
  }

  async function start(taskId, userId, role) {
    const pool = await getPool();
    const wiId = await resolveWorkItemId(pool, taskId);
    if (!wiId) return { notFound: true };
    return wi.start(wiId, userId, role);
  }

  async function pause(taskId, userId, role, note) {
    const pool = await getPool();
    const wiId = await resolveWorkItemId(pool, taskId);
    if (!wiId) return { notFound: true };
    return wi.pause(wiId, userId, role, note);
  }

  async function complete(taskId, userId, role, note) {
    const pool = await getPool();
    const wiId = await resolveWorkItemId(pool, taskId);
    if (!wiId) return { notFound: true };
    // "complete" maps to submit for review in WorkItems state machine
    return wi.submit(wiId, userId, role, note);
  }

  async function cancel(taskId, userId, role, note) {
    const pool = await getPool();
    const wiId = await resolveWorkItemId(pool, taskId);
    if (!wiId) return { notFound: true };
    return wi.cancel(wiId, userId, role, note);
  }

  async function accept(taskId, userId, role) {
    const pool = await getPool();
    const wiId = await resolveWorkItemId(pool, taskId);
    if (!wiId) return { notFound: true };
    return wi.accept(wiId, userId, role);
  }

  async function create(body, userId, role) {
    return wi.createQuickTask(body, userId, role);
  }

  async function updateTask(taskId, body, userId, role) {
    const pool = await getPool();
    const wiId = await resolveWorkItemId(pool, taskId);
    if (!wiId) return { notFound: true };
    return wi.updateItem(wiId, body, userId, role);
  }

  async function softDelete(taskId, userId) {
    const pool = await getPool();
    const wiId = await resolveWorkItemId(pool, taskId);
    if (!wiId) return { notFound: true };
    return wi.deleteItem(wiId, userId);
  }

  return {
    getMyTasks, getLeaderMyTasks, getLeaderTeamTasks, getAdminTasks,
    getTaskDetail, start, pause, complete, cancel, accept,
    create, updateTask, softDelete,
  };
};
