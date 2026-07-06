'use strict';
const logger = require('../../../../utils/logger');

async function _logTaskEvent(pool, sql, taskId, fromStatus, toStatus, note, userId) {
  try {
    await pool.request()
      .input('taskId',      sql.Int,      taskId)
      .input('fromStatus',  sql.NVarChar, fromStatus || null)
      .input('toStatus',    sql.NVarChar, toStatus   || null)
      .input('note',        sql.NVarChar, note       || null)
      .input('changedById', sql.Int,      userId     || null)
      .query(`INSERT INTO TaskStatusHistory (taskId, fromStatus, toStatus, note, changedById) VALUES (@taskId, @fromStatus, @toStatus, @note, @changedById)`);
  } catch (e) { logger.error({ tag: '[TASK LOG]', err: e }); }
}

async function _sendTaskNotification(pool, sql, userId, title, message) {
  try {
    await pool.request()
      .input('userId',  sql.Int,      userId)
      .input('title',   sql.NVarChar, String(title).substring(0, 200))
      .input('message', sql.NVarChar, String(message).substring(0, 500))
      .query(`IF OBJECT_ID('dbo.Notifications','U') IS NOT NULL INSERT INTO Notifications (userId, title, message, type, isRead) VALUES (@userId, @title, @message, 'task', 0)`);
  } catch {}
}

async function _updateParentProgress(pool, sql, childTaskId) {
  try {
    const row = await pool.request().input('id', sql.Int, childTaskId).query(`SELECT parentTaskId FROM Tasks WHERE id=@id`);
    const parentId = row.recordset[0]?.parentTaskId;
    if (!parentId) return;
    const stats = await pool.request().input('pid', sql.Int, parentId).query(`SELECT COUNT(*) AS total, SUM(CASE WHEN status='COMPLETED' THEN 1 ELSE 0 END) AS done FROM Tasks WHERE parentTaskId=@pid AND status!='CANCELLED'`);
    const { total, done } = stats.recordset[0];
    const progress  = total > 0 ? Math.round((done / total) * 100) : 0;
    const newStatus = done === total && total > 0 ? 'COMPLETED' : progress > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
    await pool.request()
      .input('pid', sql.Int, parentId).input('progress', sql.Int, progress).input('status', sql.NVarChar, newStatus)
      .query(`UPDATE Tasks SET progress=@progress, status=@status, completedAt=CASE WHEN @status='COMPLETED' THEN SYSDATETIME() ELSE completedAt END, updatedAt=SYSDATETIME() WHERE id=@pid`);
    await _updateParentProgress(pool, sql, parentId);
  } catch (e) { logger.error({ tag: '[PROGRESS]', err: e }); }
}

async function _logTaskStatus(pool, sql, assignmentId, status, note, userId) {
  try {
    await pool.request()
      .input('assignmentId', sql.Int,      assignmentId)
      .input('status',       sql.NVarChar, status)
      .input('note',         sql.NVarChar, note   || null)
      .input('changedById',  sql.Int,      userId || null)
      .query(`INSERT INTO TaskStatusHistory (assignmentId, status, note, changedById) VALUES (@assignmentId, @status, @note, @changedById)`);
  } catch {}
}

module.exports = function createTasksService({ getPool, sql }) {
  async function getMyTasks(userId) {
    const pool = await getPool();
    const r    = await pool.request().input('userId', sql.Int, userId).query(`
      SELECT t.id, t.title, t.description, t.priority, t.status, t.progress,
        t.deadline, t.scheduledDate, t.startTime, t.endTime, t.sla,
        t.locationNote, t.requiresPhoto, t.requiresGPS,
        t.viewedAt, t.startedAt, t.completedAt, t.parentTaskId,
        creator.fullName AS assignedByName, parent.title AS parentTitle
      FROM Tasks t
      LEFT JOIN Users creator ON t.createdById=creator.id
      LEFT JOIN Tasks parent ON t.parentTaskId=parent.id
      WHERE t.assignedTo=@userId AND t.status NOT IN ('CANCELLED')
      ORDER BY CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END, t.deadline ASC
    `);
    return r.recordset;
  }

  async function getCheckoutPending(userId) {
    const pool  = await getPool();
    const today = new Date().toISOString().slice(0, 10);
    const r     = await pool.request().input('userId', sql.Int, userId).input('date', sql.Date, today).query(`
      SELECT ta.id, ta.status, ta.deadline, t.title, t.priority
      FROM TaskAssignments ta JOIN Tasks t ON ta.taskId=t.id
      WHERE ta.userId=@userId AND ta.assignedDate=@date AND ta.status NOT IN ('completed','incomplete')
      ORDER BY ta.deadline ASC
    `);
    return r.recordset;
  }

  async function getTaskDetail(taskId, userId, role) {
    const pool    = await getPool();
    const taskRes = await pool.request().input('id', sql.Int, taskId).query(`
      SELECT t.*, owner.fullName AS ownerName, assigned.fullName AS assignedToName,
        creator.fullName AS createdByName, parent.title AS parentTitle
      FROM Tasks t
      LEFT JOIN Users owner    ON t.ownerId=owner.id
      LEFT JOIN Users assigned ON t.assignedTo=assigned.id
      LEFT JOIN Users creator  ON t.createdById=creator.id
      LEFT JOIN Tasks parent   ON t.parentTaskId=parent.id
      WHERE t.id=@id
    `);
    if (!taskRes.recordset[0]) return { notFound: true };
    const task = taskRes.recordset[0];
    if (role !== 'admin' && task.assignedTo !== userId && task.ownerId !== userId && task.createdById !== userId)
      return { forbidden: true };
    if (task.assignedTo === userId && !task.viewedAt) {
      await pool.request().input('id', sql.Int, taskId).query(`UPDATE Tasks SET viewedAt=SYSDATETIME() WHERE id=@id AND viewedAt IS NULL`);
      task.viewedAt = new Date().toISOString();
    }
    const [childRes, histRes, extRes] = await Promise.all([
      pool.request().input('pid', sql.Int, taskId).query(`SELECT t.id, t.title, t.status, t.priority, t.progress, t.deadline, t.completedAt, assigned.fullName AS assignedToName FROM Tasks t LEFT JOIN Users assigned ON t.assignedTo=assigned.id WHERE t.parentTaskId=@pid AND t.status!='CANCELLED' ORDER BY t.createdAt`),
      pool.request().input('tid', sql.Int, taskId).query(`SELECT tsh.id, tsh.fromStatus, tsh.toStatus, tsh.status, tsh.note, tsh.changedAt, u.fullName AS changedByName FROM TaskStatusHistory tsh LEFT JOIN Users u ON tsh.changedById=u.id WHERE tsh.taskId=@tid ORDER BY tsh.changedAt ASC`),
      pool.request().input('tid', sql.Int, taskId).query(`SELECT te.id, te.reason, te.newDeadline, te.status, te.createdAt, u.fullName AS requestedByName, rev.fullName AS reviewedByName FROM TaskExtensions te LEFT JOIN Users u ON te.requestedById=u.id LEFT JOIN Users rev ON te.reviewedById=rev.id WHERE te.taskId=@tid ORDER BY te.createdAt DESC`),
    ]);
    return { task: { ...task, children: childRes.recordset, history: histRes.recordset, extensions: extRes.recordset } };
  }

  async function markTaskViewed(taskId, userId) {
    const pool = await getPool();
    await pool.request().input('id', sql.Int, taskId).input('userId', sql.Int, userId)
      .query(`UPDATE Tasks SET viewedAt=COALESCE(viewedAt,SYSDATETIME()), updatedAt=SYSDATETIME() WHERE id=@id AND assignedTo=@userId`);
  }

  async function startTask(taskId, userId, role) {
    const pool = await getPool();
    const row  = await pool.request().input('id', sql.Int, taskId).query(`SELECT status, assignedTo, ownerId FROM Tasks WHERE id=@id`);
    if (!row.recordset[0]) return { notFound: true };
    const { status, assignedTo, ownerId } = row.recordset[0];
    if (assignedTo !== userId && ownerId !== userId && role !== 'admin') return { forbidden: true };
    if (!['NOT_STARTED','PAUSED','NEW','EXTENDED'].includes(status)) return { invalidStatus: true, status };
    await pool.request().input('id', sql.Int, taskId).query(`UPDATE Tasks SET status='IN_PROGRESS', startedAt=COALESCE(startedAt,SYSDATETIME()), viewedAt=COALESCE(viewedAt,SYSDATETIME()), updatedAt=SYSDATETIME() WHERE id=@id`);
    await _logTaskEvent(pool, sql, taskId, status, 'IN_PROGRESS', null, userId);
    return { ok: true };
  }

  async function pauseTask(taskId, userId, role, note) {
    const pool = await getPool();
    const row  = await pool.request().input('id', sql.Int, taskId).query(`SELECT status, assignedTo, ownerId FROM Tasks WHERE id=@id`);
    if (!row.recordset[0]) return { notFound: true };
    const { status, assignedTo, ownerId } = row.recordset[0];
    if (assignedTo !== userId && ownerId !== userId && role !== 'admin') return { forbidden: true };
    if (status !== 'IN_PROGRESS') return { invalidStatus: true };
    await pool.request().input('id', sql.Int, taskId).query(`UPDATE Tasks SET status='PAUSED', updatedAt=SYSDATETIME() WHERE id=@id`);
    await _logTaskEvent(pool, sql, taskId, 'IN_PROGRESS', 'PAUSED', note || null, userId);
    return { ok: true };
  }

  async function completeTask(taskId, userId, role, { note, completionPhotoUri }) {
    const pool = await getPool();
    const row  = await pool.request().input('id', sql.Int, taskId).query(`SELECT status, assignedTo, ownerId, requiresPhoto, parentTaskId, createdById, title FROM Tasks WHERE id=@id`);
    if (!row.recordset[0]) return { notFound: true };
    const t = row.recordset[0];
    if (t.assignedTo !== userId && t.ownerId !== userId && role !== 'admin') return { forbidden: true };
    if (['COMPLETED','CANCELLED'].includes(t.status)) return { terminalStatus: true, status: t.status };
    if (t.requiresPhoto && !completionPhotoUri) return { requiresPhoto: true };
    const childCheck = await pool.request().input('id', sql.Int, taskId).query(`SELECT COUNT(*) AS cnt FROM Tasks WHERE parentTaskId=@id AND status NOT IN ('COMPLETED','CANCELLED')`);
    if (childCheck.recordset[0].cnt > 0) return { pendingChildren: true };
    const r2 = pool.request().input('id', sql.Int, taskId);
    if (completionPhotoUri) r2.input('photo', sql.NVarChar, completionPhotoUri);
    await r2.query(`UPDATE Tasks SET status='COMPLETED', completedAt=SYSDATETIME(), progress=100${completionPhotoUri ? ', completionPhotoUri=@photo' : ''}, updatedAt=SYSDATETIME() WHERE id=@id`);
    await _logTaskEvent(pool, sql, taskId, t.status, 'COMPLETED', note || null, userId);
    if (t.parentTaskId) {
      await _updateParentProgress(pool, sql, taskId);
      const pRow = await pool.request().input('pid', sql.Int, t.parentTaskId).query(`SELECT ownerId FROM Tasks WHERE id=@pid`);
      const lo   = pRow.recordset[0]?.ownerId;
      if (lo && lo !== userId) await _sendTaskNotification(pool, sql, lo, 'Nhân viên hoàn thành', `"${t.title}" đã hoàn thành`);
    } else if (t.createdById && t.createdById !== userId) {
      await _sendTaskNotification(pool, sql, t.createdById, 'Công việc hoàn thành', `Leader hoàn thành "${t.title}"`);
    }
    return { ok: true };
  }

  async function cancelTask(taskId, userId, role, note) {
    const pool = await getPool();
    const row  = await pool.request().input('id', sql.Int, taskId).query(`SELECT status, createdById, ownerId FROM Tasks WHERE id=@id`);
    if (!row.recordset[0]) return { notFound: true };
    if (role !== 'admin' && row.recordset[0].createdById !== userId && row.recordset[0].ownerId !== userId) return { forbidden: true };
    await pool.request().input('id', sql.Int, taskId).query(`UPDATE Tasks SET status='CANCELLED', isActive=0, updatedAt=SYSDATETIME() WHERE id=@id`);
    await pool.request().input('pid', sql.Int, taskId).query(`UPDATE Tasks SET status='CANCELLED', isActive=0, updatedAt=SYSDATETIME() WHERE parentTaskId=@pid AND status NOT IN ('COMPLETED','CANCELLED')`);
    await _logTaskEvent(pool, sql, taskId, row.recordset[0].status, 'CANCELLED', note || null, userId);
    return { ok: true };
  }

  async function requestExtension(taskId, userId, { reason, newDeadline }) {
    const pool = await getPool();
    const nd   = new Date(newDeadline);
    if (isNaN(nd.getTime())) return { invalidDeadline: true };
    const row = await pool.request().input('id', sql.Int, taskId).query(`SELECT assignedTo, ownerId, status FROM Tasks WHERE id=@id`);
    if (!row.recordset[0]) return { notFound: true };
    const { assignedTo, ownerId, status: taskStatus } = row.recordset[0];
    if (['COMPLETED','CANCELLED'].includes(taskStatus)) return { terminalStatus: true, status: taskStatus };
    if (assignedTo !== userId && ownerId !== userId) return { forbidden: true };

    const extTx = new sql.Transaction(pool);
    await extTx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      const dupExt = await extTx.request().input('tid', sql.Int, taskId).query(`SELECT TOP 1 1 AS found FROM TaskExtensions WHERE taskId = @tid AND status = 'pending'`);
      if (dupExt.recordset[0]) { await extTx.rollback(); return { alreadyPending: true }; }
      await extTx.request().input('tid', sql.Int, taskId).input('rid', sql.Int, userId).input('reason', sql.NVarChar, reason).input('nd', sql.DateTime2, nd)
        .query(`INSERT INTO TaskExtensions (taskId, requestedById, reason, newDeadline, status) VALUES (@tid, @rid, @reason, @nd, 'pending')`);
      await extTx.commit();
    } catch (txErr) { await extTx.rollback(); throw txErr; }

    await pool.request().input('id', sql.Int, taskId).query(`UPDATE Tasks SET status=CASE WHEN status NOT IN ('COMPLETED','CANCELLED') THEN 'WAITING' ELSE status END, updatedAt=SYSDATETIME() WHERE id=@id`);
    await _logTaskEvent(pool, sql, taskId, null, 'WAITING', `Xin gia hạn: ${reason}`, userId);
    if (ownerId && ownerId !== userId) {
      const senderRow = await pool.request().input('uid', sql.Int, userId).query(`SELECT ISNULL(fullName, userCode) AS displayName FROM Users WHERE id = @uid`);
      const senderName = senderRow.recordset[0]?.displayName || 'Nhân viên';
      await _sendTaskNotification(pool, sql, ownerId, 'Yêu cầu gia hạn', `${senderName} xin gia hạn đến ${nd.toLocaleDateString('vi-VN')}`);
    }
    return { ok: true };
  }

  async function submitCheckout(userId, updates) {
    const pool = await getPool();
    for (const u of updates) {
      const { id, status, note, newDeadline } = u;
      if (!id || !status) continue;
      if (!['completed','incomplete','extended'].includes(status)) continue;
      if (status === 'extended' && newDeadline) {
        const nd = new Date(newDeadline);
        if (!isNaN(nd.getTime())) {
          await pool.request().input('id', sql.Int, id).input('userId', sql.Int, userId).input('dl', sql.DateTime2, nd)
            .query(`UPDATE TaskAssignments SET deadline=@dl, status='pending', updatedAt=SYSDATETIME() WHERE id=@id AND userId=@userId`);
          await pool.request().input('aId', sql.Int, id).input('rid', sql.Int, userId).input('reason', sql.NVarChar, note || 'Gia hạn tại checkout').input('nd', sql.DateTime2, nd)
            .query(`INSERT INTO TaskExtensions (assignmentId, requestedById, reason, newDeadline, status) VALUES (@aId, @rid, @reason, @nd, 'approved')`);
          await _logTaskStatus(pool, sql, id, 'extended', note || null, userId);
        }
      } else {
        const col = status === 'completed' ? ', completedAt=SYSDATETIME()' : '';
        await pool.request().input('id', sql.Int, id).input('userId', sql.Int, userId).input('status', sql.NVarChar, status)
          .query(`UPDATE TaskAssignments SET status=@status${col}, updatedAt=SYSDATETIME() WHERE id=@id AND userId=@userId`);
        await _logTaskStatus(pool, sql, id, status, note || null, userId);
      }
    }
  }

  async function getTaskStats() {
    const pool = await getPool();
    const r    = await pool.request().query(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN status='COMPLETED' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status='IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgress,
        SUM(CASE WHEN status IN ('NEW','NOT_STARTED') THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status NOT IN ('COMPLETED','CANCELLED') AND deadline < SYSDATETIME() THEN 1 ELSE 0 END) AS overdue
      FROM Tasks WHERE parentTaskId IS NULL AND status!='CANCELLED'
    `);
    return r.recordset[0] || {};
  }

  async function getLeaderKPI(date) {
    const pool = await getPool();
    const d    = date || new Date().toISOString().slice(0, 10);
    const r    = await pool.request().input('date', sql.Date, d).query(`
      SELECT leader.id AS leaderId, leader.fullName AS leaderName, leader.userCode AS leaderCode,
        leader.departmentId, dept.name AS departmentName,
        COUNT(DISTINCT t.id) AS total, SUM(CASE WHEN t.status='COMPLETED' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN t.status='IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgress,
        SUM(CASE WHEN t.status IN ('NEW','NOT_STARTED') THEN 1 ELSE 0 END) AS notStarted,
        SUM(CASE WHEN t.status NOT IN ('COMPLETED','CANCELLED') AND t.deadline<SYSDATETIME() THEN 1 ELSE 0 END) AS overdue,
        COUNT(DISTINCT emp.id) AS teamSize
      FROM Users leader
      LEFT JOIN Departments dept ON leader.departmentId = dept.id
      LEFT JOIN Users emp ON emp.departmentId=leader.departmentId AND emp.role='employee' AND emp.isDeleted=0 AND emp.isActive=1
      LEFT JOIN Tasks t ON t.ownerId=leader.id AND t.parentTaskId IS NULL
      WHERE leader.role='leader' AND leader.isDeleted=0 AND leader.isActive=1
      GROUP BY leader.id, leader.fullName, leader.userCode, leader.departmentId, dept.name ORDER BY leader.fullName
    `);
    return r.recordset;
  }

  async function getLeaderOverview(leaderId) {
    const pool = await getPool();
    const [leaderRes, tasksRes, teamRes] = await Promise.all([
      pool.request().input('lid', sql.Int, leaderId).query(`SELECT u.id, u.fullName, u.userCode, u.departmentId, d.name AS departmentName FROM Users u LEFT JOIN Departments d ON u.departmentId=d.id WHERE u.id=@lid AND u.role='leader' AND u.isDeleted=0`),
      pool.request().input('lid', sql.Int, leaderId).query(`SELECT t.id, t.title, t.status, t.priority, t.progress, t.deadline, t.locationNote, t.createdAt, (SELECT COUNT(*) FROM Tasks c WHERE c.parentTaskId=t.id AND c.status!='CANCELLED') AS childCount, (SELECT COUNT(*) FROM Tasks c WHERE c.parentTaskId=t.id AND c.status='COMPLETED') AS completedChildCount FROM Tasks t WHERE t.ownerId=@lid AND t.parentTaskId IS NULL AND t.status NOT IN ('CANCELLED') ORDER BY CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END, t.deadline ASC`),
      pool.request().input('lid', sql.Int, leaderId).query(`SELECT u.id, u.fullName, u.userCode, u.departmentId, COUNT(t.id) AS total, SUM(CASE WHEN t.status='COMPLETED' THEN 1 ELSE 0 END) AS completed, SUM(CASE WHEN t.status='IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgress, SUM(CASE WHEN t.status NOT IN ('COMPLETED','CANCELLED') AND t.deadline<SYSDATETIME() THEN 1 ELSE 0 END) AS overdue FROM Users leader JOIN Users u ON u.departmentId=leader.departmentId AND u.role='employee' LEFT JOIN Tasks t ON t.assignedTo=u.id AND t.ownerId=@lid AND t.status!='CANCELLED' WHERE leader.id=@lid AND u.isDeleted=0 AND u.isActive=1 GROUP BY u.id, u.fullName, u.userCode, u.departmentId ORDER BY u.fullName`),
    ]);
    if (!leaderRes.recordset[0]) return { notFound: true };
    return { leader: leaderRes.recordset[0], tasks: tasksRes.recordset, team: teamRes.recordset };
  }

  async function listAdminTasks({ status, ownerId, userId, role }) {
    const pool  = await getPool();
    const r     = pool.request();
    const conds = ['t.parentTaskId IS NULL'];
    if (status)  { conds.push('t.status=@status');   r.input('status',  sql.NVarChar, status); }
    if (ownerId) { conds.push('t.ownerId=@ownerId'); r.input('ownerId', sql.Int, parseInt(ownerId, 10)); }
    if (role === 'leader') { conds.push('t.ownerId=@myId'); r.input('myId', sql.Int, userId); }
    const result = await r.query(`
      SELECT t.id, t.title, t.description, t.priority, t.status, t.progress, t.deadline, t.scheduledDate, t.startTime, t.endTime, t.sla, t.locationNote, t.requiresPhoto, t.requiresGPS, t.completedAt, t.createdAt, t.ownerId, t.assignedTo,
        owner.fullName AS ownerName, owner.userCode AS ownerCode, creator.fullName AS createdByName,
        (SELECT COUNT(*) FROM Tasks c WHERE c.parentTaskId=t.id AND c.status!='CANCELLED') AS childCount,
        (SELECT COUNT(*) FROM Tasks c WHERE c.parentTaskId=t.id AND c.status='COMPLETED') AS completedChildCount
      FROM Tasks t LEFT JOIN Users owner ON t.ownerId=owner.id LEFT JOIN Users creator ON t.createdById=creator.id
      WHERE ${conds.join(' AND ')}
      ORDER BY CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END, t.deadline ASC, t.createdAt DESC
    `);
    return result.recordset;
  }

  async function getAdminTaskDetail(taskId, userId, role) {
    const pool    = await getPool();
    const taskRes = await pool.request().input('id', sql.Int, taskId).query(`SELECT t.*, owner.fullName AS ownerName, assigned.fullName AS assignedToName, creator.fullName AS createdByName FROM Tasks t LEFT JOIN Users owner ON t.ownerId=owner.id LEFT JOIN Users assigned ON t.assignedTo=assigned.id LEFT JOIN Users creator ON t.createdById=creator.id WHERE t.id=@id`);
    if (!taskRes.recordset[0]) return { notFound: true };
    if (role === 'leader' && taskRes.recordset[0].ownerId !== userId) return { forbidden: true };
    const [childRes, histRes, extRes] = await Promise.all([
      pool.request().input('pid', sql.Int, taskId).query(`SELECT t.id, t.title, t.status, t.priority, t.progress, t.deadline, t.completedAt, assigned.fullName AS assignedToName FROM Tasks t LEFT JOIN Users assigned ON t.assignedTo=assigned.id WHERE t.parentTaskId=@pid ORDER BY t.createdAt`),
      pool.request().input('tid', sql.Int, taskId).query(`SELECT tsh.*, u.fullName AS changedByName FROM TaskStatusHistory tsh LEFT JOIN Users u ON tsh.changedById=u.id WHERE tsh.taskId=@tid ORDER BY tsh.changedAt`),
      pool.request().input('tid', sql.Int, taskId).query(`SELECT te.*, u.fullName AS requestedByName, rev.fullName AS reviewedByName FROM TaskExtensions te LEFT JOIN Users u ON te.requestedById=u.id LEFT JOIN Users rev ON te.reviewedById=rev.id WHERE te.taskId=@tid ORDER BY te.createdAt DESC`),
    ]);
    return { task: { ...taskRes.recordset[0], children: childRes.recordset, history: histRes.recordset, extensions: extRes.recordset } };
  }

  async function createTask(data, createdById, role) {
    const pool = await getPool();
    const { title, description, priority, ownerId, departmentId, locationNote, deadline, scheduledDate, startTime, endTime, sla, requiresPhoto, requiresGPS } = data;
    if (!title) return { missingTitle: true };
    const assignTo = ownerId ? parseInt(ownerId, 10) : null;
    if (role === 'admin' && assignTo) {
      const chk = await pool.request().input('id', sql.Int, assignTo).query(`SELECT role FROM Users WHERE id=@id AND isDeleted=0 AND isActive=1`);
      if (!chk.recordset[0] || chk.recordset[0].role !== 'leader') return { notLeader: true };
    }
    const dl = deadline ? new Date(deadline) : null;
    const r  = await pool.request()
      .input('title',        sql.NVarChar, String(title).trim())
      .input('description',  sql.NVarChar, description ? String(description).trim() : null)
      .input('priority',     sql.NVarChar, priority || 'normal')
      .input('ownerId',      sql.Int,      assignTo)
      .input('assignedTo',   sql.Int,      assignTo)
      .input('createdById',  sql.Int,      createdById)
      .input('departmentId', sql.Int,      departmentId ? parseInt(departmentId, 10) : null)
      .input('locationNote', sql.NVarChar, locationNote ? String(locationNote).trim() : null)
      .input('deadline',     sql.DateTime2, dl && !isNaN(dl.getTime()) ? dl : null)
      .input('scheduledDate',sql.Date,     scheduledDate || null)
      .input('startTime',    sql.NVarChar, startTime  || null)
      .input('endTime',      sql.NVarChar, endTime    || null)
      .input('sla',          sql.NVarChar, sla ? String(sla).trim() : null)
      .input('requiresPhoto',sql.Bit,      requiresPhoto ? 1 : 0)
      .input('requiresGPS',  sql.Bit,      requiresGPS   ? 1 : 0)
      .query(`INSERT INTO Tasks (title,description,priority,status,ownerId,assignedTo,createdById,departmentId,locationNote,deadline,scheduledDate,startTime,endTime,sla,requiresPhoto,requiresGPS,progress) OUTPUT INSERTED.id VALUES (@title,@description,@priority,'NEW',@ownerId,@assignedTo,@createdById,@departmentId,@locationNote,@deadline,@scheduledDate,@startTime,@endTime,@sla,@requiresPhoto,@requiresGPS,0)`);
    const newId = r.recordset[0].id;
    await _logTaskEvent(pool, sql, newId, null, 'NEW', 'Tạo công việc mới', createdById);
    if (assignTo) await _sendTaskNotification(pool, sql, assignTo, `Công việc mới: ${String(title).trim()}`, 'Bạn có công việc mới được giao');
    return { ok: true, id: newId };
  }

  async function updateTask(taskId, data, userId, role) {
    const pool = await getPool();
    const ownerCheck = await pool.request().input('id', sql.Int, taskId).query(`SELECT ownerId FROM Tasks WHERE id=@id`);
    if (!ownerCheck.recordset[0]) return { notFound: true };
    if (role === 'leader' && ownerCheck.recordset[0].ownerId !== userId) return { forbidden: true };
    const { title, description, priority, locationNote, deadline, scheduledDate, startTime, endTime, sla, requiresPhoto, requiresGPS, isActive } = data;
    const dl = deadline ? new Date(deadline) : null;
    await pool.request()
      .input('id', sql.Int, taskId)
      .input('title',        sql.NVarChar, title       ? String(title).trim()        : null)
      .input('description',  sql.NVarChar, description !== undefined ? String(description   || '') : null)
      .input('priority',     sql.NVarChar, priority    || null)
      .input('locationNote', sql.NVarChar, locationNote !== undefined ? String(locationNote || '') : null)
      .input('deadline',     sql.DateTime2, dl && !isNaN(dl.getTime()) ? dl : null)
      .input('scheduledDate',sql.Date,     scheduledDate || null)
      .input('startTime',    sql.NVarChar, startTime   || null)
      .input('endTime',      sql.NVarChar, endTime     || null)
      .input('sla',          sql.NVarChar, sla ? String(sla).trim() : null)
      .input('requiresPhoto',sql.Bit,      requiresPhoto !== undefined ? (requiresPhoto ? 1 : 0) : null)
      .input('requiresGPS',  sql.Bit,      requiresGPS   !== undefined ? (requiresGPS   ? 1 : 0) : null)
      .input('isActive',     sql.Bit,      isActive      !== undefined ? (isActive      ? 1 : 0) : null)
      .query(`UPDATE Tasks SET title=COALESCE(@title,title), description=COALESCE(@description,description), priority=COALESCE(@priority,priority), locationNote=COALESCE(@locationNote,locationNote), deadline=COALESCE(@deadline,deadline), scheduledDate=COALESCE(@scheduledDate,scheduledDate), startTime=COALESCE(@startTime,startTime), endTime=COALESCE(@endTime,endTime), sla=COALESCE(@sla,sla), requiresPhoto=COALESCE(@requiresPhoto,requiresPhoto), requiresGPS=COALESCE(@requiresGPS,requiresGPS), isActive=COALESCE(@isActive,isActive), updatedAt=SYSDATETIME() WHERE id=@id`);
    return { ok: true };
  }

  async function softDeleteTask(taskId, userId, role) {
    const pool = await getPool();
    const prev = await pool.request().input('id', sql.Int, taskId).query(`SELECT status, ownerId FROM Tasks WHERE id=@id`);
    if (!prev.recordset[0]) return { notFound: true };
    if (role === 'leader' && prev.recordset[0].ownerId !== userId) return { forbidden: true };
    await pool.request().input('id', sql.Int, taskId).query(`UPDATE Tasks SET status='CANCELLED', isActive=0, updatedAt=SYSDATETIME() WHERE id=@id`);
    await pool.request().input('pid', sql.Int, taskId).query(`UPDATE Tasks SET status='CANCELLED', isActive=0, updatedAt=SYSDATETIME() WHERE parentTaskId=@pid AND status NOT IN ('COMPLETED','CANCELLED')`);
    await _logTaskEvent(pool, sql, taskId, prev.recordset[0]?.status, 'CANCELLED', 'Huỷ công việc', userId);
    return { ok: true };
  }

  async function listDepartments() {
    const pool = await getPool();
    const r    = await pool.request().query(`SELECT d.*, u.fullName AS leaderName FROM Departments d LEFT JOIN Users u ON d.leaderId=u.id WHERE d.isActive=1 ORDER BY d.name`);
    return r.recordset;
  }

  async function createDepartment({ name, code, leaderId }) {
    if (!name) return { missingName: true };
    const pool = await getPool();
    const r    = await pool.request().input('name', sql.NVarChar, String(name).trim()).input('code', sql.NVarChar, code ? String(code).trim() : null).input('leaderId', sql.Int, leaderId ? parseInt(leaderId, 10) : null)
      .query(`INSERT INTO Departments (name,code,leaderId) OUTPUT INSERTED.id VALUES (@name,@code,@leaderId)`);
    return { ok: true, id: r.recordset[0].id };
  }

  async function updateDepartment(id, { name, code, leaderId, isActive }) {
    const pool = await getPool();
    await pool.request()
      .input('id',       sql.Int,      id)
      .input('name',     sql.NVarChar, name ? String(name).trim() : null)
      .input('code',     sql.NVarChar, code ? String(code).trim() : null)
      .input('leaderId', sql.Int,      leaderId ? parseInt(leaderId, 10) : null)
      .input('isActive', sql.Bit,      isActive !== undefined ? (isActive ? 1 : 0) : null)
      .query(`UPDATE Departments SET name=COALESCE(@name,name), code=COALESCE(@code,code), leaderId=COALESCE(@leaderId,leaderId), isActive=COALESCE(@isActive,isActive) WHERE id=@id`);
  }

  async function listTaskAssignments({ date, userId }) {
    const pool = await getPool();
    const r2   = pool.request();
    let where  = '1=1';
    if (date)   { where += ' AND ta.assignedDate=@date';   r2.input('date',   sql.Date, date); }
    if (userId) { where += ' AND ta.userId=@userId'; r2.input('userId', sql.Int, parseInt(userId, 10)); }
    const r = await r2.query(`SELECT ta.id, ta.taskId, ta.userId, ta.status, ta.deadline, ta.assignedDate, ta.note, ta.viewedAt, ta.startedAt, ta.completedAt, ta.createdAt, t.title, t.priority, t.estimatedMinutes, u.fullName AS userName, u2.fullName AS assignedByName FROM TaskAssignments ta JOIN Tasks t ON ta.taskId=t.id JOIN Users u ON ta.userId=u.id LEFT JOIN Users u2 ON ta.assignedById=u2.id WHERE ${where} ORDER BY ta.assignedDate DESC, ta.deadline ASC`);
    return r.recordset;
  }

  async function createTaskAssignment({ taskId, userId, assignedDate, deadline, note, assignedById }) {
    const pool = await getPool();
    const dl   = new Date(deadline);
    if (isNaN(dl.getTime())) return { invalidDeadline: true };
    const r = await pool.request()
      .input('taskId',      sql.Int,      parseInt(taskId, 10)).input('userId', sql.Int, parseInt(userId, 10))
      .input('assignedDate',sql.Date,     assignedDate).input('deadline', sql.DateTime2, dl)
      .input('note',        sql.NVarChar, note ? String(note).trim() : null).input('assignedById', sql.Int, assignedById)
      .query(`INSERT INTO TaskAssignments (taskId,userId,assignedDate,deadline,note,assignedById) OUTPUT INSERTED.id VALUES (@taskId,@userId,@assignedDate,@deadline,@note,@assignedById)`);
    await _logTaskStatus(pool, sql, r.recordset[0].id, 'pending', 'Giao việc mới', assignedById);
    return { ok: true, id: r.recordset[0].id };
  }

  async function updateTaskAssignment(id, { deadline, note, status }, updatedById) {
    const pool = await getPool();
    if (deadline) { const dl = new Date(deadline); if (!isNaN(dl.getTime())) await pool.request().input('id', sql.Int, id).input('dl', sql.DateTime2, dl).query(`UPDATE TaskAssignments SET deadline=@dl, updatedAt=SYSDATETIME() WHERE id=@id`); }
    if (note !== undefined) await pool.request().input('id', sql.Int, id).input('note', sql.NVarChar, note ? String(note).trim() : null).query(`UPDATE TaskAssignments SET note=@note, updatedAt=SYSDATETIME() WHERE id=@id`);
    if (status) { await pool.request().input('id', sql.Int, id).input('status', sql.NVarChar, status).query(`UPDATE TaskAssignments SET status=@status, updatedAt=SYSDATETIME() WHERE id=@id`); await _logTaskStatus(pool, sql, id, status, 'Cập nhật bởi admin', updatedById); }
  }

  async function deleteTaskAssignment(id) {
    const pool = await getPool();
    await pool.request().input('id', sql.Int, id).query(`IF OBJECT_ID('dbo.TaskExtensions','U') IS NOT NULL DELETE FROM TaskExtensions WHERE assignmentId=@id`);
    await pool.request().input('id', sql.Int, id).query(`IF OBJECT_ID('dbo.TaskStatusHistory','U') IS NOT NULL DELETE FROM TaskStatusHistory WHERE assignmentId=@id`);
    await pool.request().input('id', sql.Int, id).query(`DELETE FROM TaskAssignments WHERE id=@id`);
  }

  async function getLeaderMyTasks(userId) {
    const pool = await getPool();
    const r    = await pool.request().input('uid', sql.Int, userId).query(`SELECT t.id, t.title, t.description, t.priority, t.status, t.progress, t.deadline, t.scheduledDate, t.startTime, t.endTime, t.sla, t.locationNote, t.requiresPhoto, t.requiresGPS, t.viewedAt, t.startedAt, t.completedAt, creator.fullName AS createdByName, (SELECT COUNT(*) FROM Tasks c WHERE c.parentTaskId=t.id AND c.status!='CANCELLED') AS childCount, (SELECT COUNT(*) FROM Tasks c WHERE c.parentTaskId=t.id AND c.status='COMPLETED') AS completedChildCount FROM Tasks t LEFT JOIN Users creator ON t.createdById=creator.id WHERE t.ownerId=@uid AND t.parentTaskId IS NULL AND t.status NOT IN ('CANCELLED') ORDER BY CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END, t.deadline ASC`);
    return r.recordset;
  }

  async function getLeaderTeamTasks(userId) {
    const pool = await getPool();
    const r    = await pool.request().input('lid', sql.Int, userId).query(`SELECT t.id, t.title, t.status, t.priority, t.progress, t.deadline, t.completedAt, assigned.fullName AS assignedToName, assigned.userCode AS assignedToCode, parent.title AS parentTitle FROM Tasks t LEFT JOIN Users assigned ON t.assignedTo=assigned.id LEFT JOIN Tasks parent ON t.parentTaskId=parent.id WHERE t.ownerId=@lid AND t.parentTaskId IS NOT NULL AND t.status!='CANCELLED' ORDER BY t.deadline ASC, t.createdAt DESC`);
    return r.recordset;
  }

  async function getLeaderTeam(userId) {
    const pool = await getPool();
    const r    = await pool.request().input('lid', sql.Int, userId).query(`SELECT u.id, u.fullName, u.userCode, u.phone, u.departmentId, d.name AS departmentName FROM Users leader JOIN Users u ON u.departmentId=leader.departmentId AND u.role='employee' LEFT JOIN Departments d ON u.departmentId=d.id WHERE leader.id=@lid AND u.isDeleted=0 AND u.isActive=1 ORDER BY u.fullName`);
    return r.recordset;
  }

  async function getLeaderTeamProgress(userId) {
    const pool = await getPool();
    const r    = await pool.request().input('lid', sql.Int, userId).query(`SELECT u.id AS userId, u.fullName, u.userCode, u.departmentId, COUNT(t.id) AS total, SUM(CASE WHEN t.status='COMPLETED' THEN 1 ELSE 0 END) AS completed, SUM(CASE WHEN t.status='IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgress, SUM(CASE WHEN t.status IN ('NEW','NOT_STARTED') THEN 1 ELSE 0 END) AS notStarted, SUM(CASE WHEN t.status NOT IN ('COMPLETED','CANCELLED') AND t.deadline<SYSDATETIME() THEN 1 ELSE 0 END) AS overdue FROM Users leader JOIN Users u ON u.departmentId=leader.departmentId AND u.role='employee' LEFT JOIN Tasks t ON t.assignedTo=u.id AND t.ownerId=@lid AND t.status!='CANCELLED' WHERE leader.id=@lid AND u.isDeleted=0 AND u.isActive=1 GROUP BY u.id, u.fullName, u.userCode, u.departmentId ORDER BY u.fullName`);
    return r.recordset;
  }

  async function acceptTask(taskId, userId) {
    const pool = await getPool();
    const row  = await pool.request().input('id', sql.Int, taskId).input('uid', sql.Int, userId).query(`SELECT status FROM Tasks WHERE id=@id AND ownerId=@uid`);
    if (!row.recordset[0]) return { notFound: true };
    if (row.recordset[0].status !== 'NEW') return { invalidStatus: true };
    await pool.request().input('id', sql.Int, taskId).query(`UPDATE Tasks SET status='NOT_STARTED', viewedAt=COALESCE(viewedAt,SYSDATETIME()), updatedAt=SYSDATETIME() WHERE id=@id`);
    await _logTaskEvent(pool, sql, taskId, 'NEW', 'NOT_STARTED', 'Leader nhận nhiệm vụ', userId);
    return { ok: true };
  }

  async function createSubtask(parentId, data, leaderId) {
    const pool = await getPool();
    const { title, description, priority, assignedTo, deadline, locationNote, requiresPhoto, requiresGPS } = data;
    if (!title) return { missingTitle: true };
    const parentRow = await pool.request().input('id', sql.Int, parentId).input('lid', sql.Int, leaderId).query(`SELECT id, title FROM Tasks WHERE id=@id AND ownerId=@lid`);
    if (!parentRow.recordset[0]) return { forbidden: true };
    let assignToId = assignedTo ? parseInt(assignedTo, 10) : leaderId;
    if (assignToId !== leaderId) {
      const empChk = await pool.request().input('uid', sql.Int, assignToId).input('lid', sql.Int, leaderId).query(`
        SELECT employee.id
        FROM Users leader
        JOIN Users employee ON employee.departmentId = leader.departmentId
        WHERE leader.id = @lid
          AND employee.id = @uid
          AND employee.role = 'employee'
          AND employee.isDeleted = 0
          AND employee.isActive = 1
      `);
      if (!empChk.recordset[0]) return { notTeamMember: true };
    }
    const dl = deadline ? new Date(deadline) : null;
    const r  = await pool.request()
      .input('parentId',    sql.Int,      parentId)
      .input('title',       sql.NVarChar, String(title).trim())
      .input('description', sql.NVarChar, description ? String(description).trim() : null)
      .input('priority',    sql.NVarChar, priority || 'normal')
      .input('ownerId',     sql.Int,      leaderId)
      .input('assignedTo',  sql.Int,      assignToId)
      .input('createdById', sql.Int,      leaderId)
      .input('locationNote',sql.NVarChar, locationNote ? String(locationNote).trim() : null)
      .input('deadline',    sql.DateTime2, dl && !isNaN(dl.getTime()) ? dl : null)
      .input('requiresPhoto',sql.Bit,     requiresPhoto ? 1 : 0)
      .input('requiresGPS', sql.Bit,      requiresGPS   ? 1 : 0)
      .query(`INSERT INTO Tasks (parentTaskId,title,description,priority,status,ownerId,assignedTo,createdById,locationNote,deadline,requiresPhoto,requiresGPS,progress) OUTPUT INSERTED.id VALUES (@parentId,@title,@description,@priority,'NOT_STARTED',@ownerId,@assignedTo,@createdById,@locationNote,@deadline,@requiresPhoto,@requiresGPS,0)`);
    const newId = r.recordset[0].id;
    await _logTaskEvent(pool, sql, newId, null, 'NOT_STARTED', `Sub-task từ "${parentRow.recordset[0].title}"`, leaderId);
    await pool.request().input('pid', sql.Int, parentId).query(`UPDATE Tasks SET status=CASE WHEN status='NOT_STARTED' THEN 'IN_PROGRESS' ELSE status END, updatedAt=SYSDATETIME() WHERE id=@pid`);
    if (assignToId !== leaderId) await _sendTaskNotification(pool, sql, assignToId, `Công việc mới: ${String(title).trim()}`, 'Bạn có công việc mới được giao');
    return { ok: true, id: newId };
  }

  async function getPendingExtensions(userId) {
    const pool = await getPool();
    const r    = await pool.request().input('lid', sql.Int, userId).query(`SELECT te.id, te.taskId, te.reason, te.newDeadline, te.status, te.createdAt, t.deadline AS currentDeadline, t.status AS taskStatus, t.title AS taskTitle, t.priority, u.fullName AS requestedByName FROM TaskExtensions te JOIN Tasks t ON te.taskId=t.id JOIN Users u ON te.requestedById=u.id WHERE te.status='pending' AND t.ownerId=@lid ORDER BY te.createdAt DESC`);
    return r.recordset;
  }

  async function reviewExtension(extId, { action }, userId, role) {
    const pool = await getPool();
    if (!['approve','reject'].includes(action)) return { invalidAction: true };
    const extRes = await pool.request().input('id', sql.Int, extId).query(`SELECT te.*, t.ownerId FROM TaskExtensions te JOIN Tasks t ON te.taskId=t.id WHERE te.id=@id AND te.status='pending'`);
    if (!extRes.recordset[0]) return { notFound: true };
    const ext = extRes.recordset[0];
    if (ext.ownerId !== userId && role !== 'admin') return { forbidden: true };
    const newStatus = action === 'approve' ? 'approved' : 'rejected';
    await pool.request().input('id', sql.Int, extId).input('status', sql.NVarChar, newStatus).input('rid', sql.Int, userId)
      .query(`UPDATE TaskExtensions SET status=@status, reviewedById=@rid, reviewedAt=SYSDATETIME() WHERE id=@id`);
    if (action === 'approve') {
      const nd = new Date(ext.newDeadline);
      await pool.request().input('tid', sql.Int, ext.taskId).input('dl', sql.DateTime2, nd).query(`UPDATE Tasks SET deadline=@dl, status='EXTENDED', updatedAt=SYSDATETIME() WHERE id=@tid AND status='WAITING'`);
      await _logTaskEvent(pool, sql, ext.taskId, 'WAITING', 'EXTENDED', 'Gia hạn được duyệt', userId);
      await _sendTaskNotification(pool, sql, ext.requestedById, 'Gia hạn được duyệt', `Gia hạn đến ${nd.toLocaleDateString('vi-VN')} đã được chấp thuận`);
    } else {
      await pool.request().input('tid', sql.Int, ext.taskId).query(`UPDATE Tasks SET status=CASE WHEN status='WAITING' THEN 'IN_PROGRESS' ELSE status END, updatedAt=SYSDATETIME() WHERE id=@tid`);
      await _sendTaskNotification(pool, sql, ext.requestedById, 'Gia hạn bị từ chối', 'Yêu cầu gia hạn không được chấp thuận');
    }
    return { ok: true };
  }

  async function getLeaderTasks(userId, date) {
    const pool = await getPool();
    const d    = date || new Date().toISOString().slice(0, 10);
    const r    = await pool.request().input('lid', sql.Int, userId).input('date', sql.Date, d).query(`SELECT ta.id, ta.taskId, ta.userId, ta.status, ta.deadline, ta.assignedDate, ta.note, ta.viewedAt, ta.startedAt, ta.completedAt, t.title, t.description, t.priority, t.estimatedMinutes, t.locationNote, u.fullName AS userName, u.userCode, u2.fullName AS assignedByName FROM TaskAssignments ta JOIN Tasks t ON ta.taskId=t.id JOIN Users u ON ta.userId=u.id LEFT JOIN Users u2 ON ta.assignedById=u2.id JOIN Users leader ON leader.id=@lid WHERE ta.assignedDate=@date AND (ta.userId=@lid OR (u.departmentId=leader.departmentId AND u.role='employee')) ORDER BY u.fullName, CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END, ta.deadline ASC`);
    return r.recordset;
  }

  async function createLeaderTaskAssignment({ taskId, userId, assignedDate, deadline, note, assignedById, leaderId }) {
    const pool = await getPool();
    const check = await pool.request().input('uid', sql.Int, parseInt(userId, 10)).input('lid', sql.Int, leaderId).query(`
      SELECT target.id
      FROM Users leader
      JOIN Users target ON target.id = @uid
      WHERE leader.id = @lid
        AND target.isDeleted = 0
        AND target.isActive = 1
        AND (target.id = @lid OR (target.role = 'employee' AND target.departmentId = leader.departmentId))
    `);
    if (!check.recordset[0]) return { notTeamMember: true };
    const dl = new Date(deadline);
    if (isNaN(dl.getTime())) return { invalidDeadline: true };
    const r = await pool.request()
      .input('taskId',      sql.Int,      parseInt(taskId, 10)).input('userId', sql.Int, parseInt(userId, 10))
      .input('assignedDate',sql.Date,     assignedDate).input('deadline', sql.DateTime2, dl)
      .input('note',        sql.NVarChar, note ? String(note).trim() : null).input('assignedById', sql.Int, assignedById)
      .query(`INSERT INTO TaskAssignments (taskId,userId,assignedDate,deadline,note,assignedById) OUTPUT INSERTED.id VALUES (@taskId,@userId,@assignedDate,@deadline,@note,@assignedById)`);
    await _logTaskStatus(pool, sql, r.recordset[0].id, 'pending', 'Giao việc bởi trưởng nhóm', assignedById);
    return { ok: true, id: r.recordset[0].id };
  }

  async function getLeaders() {
    const pool = await getPool();
    const r    = await pool.request().query(`SELECT u.id, u.fullName, u.userCode, u.departmentId, d.name AS departmentName FROM Users u LEFT JOIN Departments d ON u.departmentId=d.id WHERE u.role='leader' AND u.isDeleted=0 AND u.isActive=1 ORDER BY u.fullName`);
    return r.recordset;
  }

  async function setLeader(userId, leaderId) {
    const pool = await getPool();
    const uid = parseInt(userId, 10);
    const lid = leaderId ? parseInt(leaderId, 10) : null;
    if (lid) {
      const chk = await pool.request().input('uid', sql.Int, uid).input('lid', sql.Int, lid).query(`
        SELECT employee.id AS employeeId, leader.id AS leaderId
        FROM Users employee
        JOIN Users leader ON leader.id = @lid
        WHERE employee.id = @uid
          AND employee.role = 'employee'
          AND leader.role = 'leader'
          AND employee.departmentId IS NOT NULL
          AND employee.departmentId = leader.departmentId
          AND employee.isDeleted = 0 AND employee.isActive = 1
          AND leader.isDeleted = 0 AND leader.isActive = 1
      `);
      if (!chk.recordset[0]) return { wrongDepartment: true };
    }
    await pool.request().input('uid', sql.Int, uid).input('leaderId', sql.Int, lid)
      .query(`UPDATE Users SET leaderId=@leaderId WHERE id=@uid AND isDeleted=0`);
    return { ok: true };
  }

  async function getAllEmployees() {
    const pool = await getPool();
    const r    = await pool.request().query(`
      SELECT u.id, u.fullName, u.userCode, u.departmentId, d.name AS departmentName
      FROM Users u
      LEFT JOIN Departments d ON u.departmentId = d.id
      WHERE u.status='approved' AND u.role='employee' AND u.isDeleted=0 AND u.isActive=1
      ORDER BY u.fullName
    `);
    return r.recordset;
  }

  return {
    getMyTasks, getCheckoutPending, getTaskDetail, markTaskViewed, startTask, pauseTask,
    completeTask, cancelTask, requestExtension, submitCheckout,
    getTaskStats, getLeaderKPI, getLeaderOverview, listAdminTasks, getAdminTaskDetail,
    createTask, updateTask, softDeleteTask,
    listDepartments, createDepartment, updateDepartment,
    listTaskAssignments, createTaskAssignment, updateTaskAssignment, deleteTaskAssignment,
    getLeaderMyTasks, getLeaderTeamTasks, getLeaderTeam, getLeaderTeamProgress, acceptTask, createSubtask,
    getPendingExtensions, reviewExtension, getLeaderTasks, createLeaderTaskAssignment,
    getLeaders, setLeader, getAllEmployees,
  };
};
