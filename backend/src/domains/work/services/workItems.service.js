'use strict';

const logger             = require('../../../../utils/logger');
const { sendPushToUser } = require('../../../../utils/pushNotification');
const { canAccessWorkItem } = require('./workItemAccess');

const TERMINAL_STATUSES = new Set(['COMPLETED', 'CLOSED', 'CANCELLED', 'DECLINED']);

function _deadlineInfo(item) {
  const now = Date.now();
  const dl  = item.deadline ? new Date(item.deadline).getTime() : null;
  if (!dl) return { isOverdue: false, deadlineState: 'none', minutesUntilDeadline: null };
  const minutesUntilDeadline = Math.round((dl - now) / 60000);
  const isOverdue = dl < now && !TERMINAL_STATUSES.has(item.status);
  let deadlineState = 'ok';
  if (isOverdue)                         deadlineState = 'overdue';
  else if (minutesUntilDeadline <= 1440) deadlineState = 'soon';
  return { isOverdue, deadlineState, minutesUntilDeadline };
}

const TRANSITIONS = {
  leader: {
    NEW:            ['ACCEPTED', 'DECLINED'],
    ACCEPTED:       ['PROCESSING'],
    PROCESSING:     ['PAUSED', 'WAITING_REVIEW'],
    PAUSED:         ['PROCESSING'],
    REWORK:         ['PROCESSING'],
    WAITING_REVIEW: ['REWORK', 'COMPLETED'],
    COMPLETED:      ['CLOSED'],
    OVERDUE:        ['WAITING_REVIEW', 'CANCELLED'],
  },
  employee: {
    NEW:            ['ACCEPTED', 'DECLINED'],
    ACCEPTED:       ['PROCESSING'],
    PROCESSING:     ['PAUSED', 'WAITING_REVIEW'],
    PAUSED:         ['PROCESSING'],
    REWORK:         ['PROCESSING'],
    OVERDUE:        ['WAITING_REVIEW'],
  },
  admin: {
    NEW:            ['ACCEPTED', 'DECLINED', 'PROCESSING', 'CANCELLED'],
    ACCEPTED:       ['PROCESSING', 'CANCELLED'],
    PROCESSING:     ['PAUSED', 'WAITING_REVIEW', 'CANCELLED'],
    PAUSED:         ['PROCESSING', 'CANCELLED'],
    WAITING_REVIEW: ['REWORK', 'COMPLETED', 'CANCELLED'],
    REWORK:         ['PROCESSING', 'CANCELLED'],
    COMPLETED:      ['CLOSED', 'CANCELLED'],
    OVERDUE:        ['PROCESSING', 'WAITING_REVIEW', 'CANCELLED', 'COMPLETED'],
    DECLINED:       ['NEW', 'CANCELLED'],
  },
};

module.exports = function createWorkItemsService({ getPool, sql, broadcastNotification }) {

  async function _generateItemCode(pool, itemType) {
    const prefixMap = { MANAGEMENT: 'MGMT', DEPARTMENT: 'DEPT', REQUEST: 'REQ', QUICK_TASK: 'TASK' };
    const prefix     = prefixMap[itemType] || 'WORK';
    const prefixDash = prefix + '-';
    const res = await pool.request()
      .input('likePattern', sql.NVarChar, prefixDash + '%')
      .input('prefixLen',   sql.Int,      prefixDash.length)
      .query(`
        SELECT ISNULL(MAX(CASE WHEN itemCode LIKE @likePattern THEN TRY_CAST(SUBSTRING(itemCode, @prefixLen + 1, 10) AS INT) ELSE 0 END), 0) + 1 AS nextNum
        FROM WorkItems
      `);
    const num = res.recordset[0]?.nextNum || 1;
    return `${prefix}-${String(num).padStart(3, '0')}`;
  }

  async function _logWorkHistory(pool, workItemId, userId, action, fromValue, toValue, note) {
    try {
      await pool.request()
        .input('wid',       sql.Int,      workItemId)
        .input('uid',       sql.Int,      userId)
        .input('action',    sql.NVarChar, action)
        .input('fromValue', sql.NVarChar, fromValue || null)
        .input('toValue',   sql.NVarChar, toValue   || null)
        .input('note',      sql.NVarChar, note      || null)
        .query(`INSERT INTO WorkItemHistory (workItemId, userId, action, fromValue, toValue, note) VALUES (@wid, @uid, @action, @fromValue, @toValue, @note)`);
    } catch (e) { logger.warn({ tag: '[WorkHistory]', err: e }); }
  }

  async function _sendWorkNotification(pool, toUserId, title, message, pushData = {}) {
    try {
      const notifRes = await pool.request()
        .input('uid',   sql.Int,      toUserId)
        .input('title', sql.NVarChar, title)
        .input('msg',   sql.NVarChar, message)
        .query(`INSERT INTO Notifications (userId, title, message, type, isRead, createdAt) OUTPUT INSERTED.* VALUES (@uid, @title, @msg, 'task', 0, SYSDATETIME())`);
      broadcastNotification(notifRes.recordset[0]);
      // Fire-and-forget push; don't await to avoid slowing down the caller
      sendPushToUser(pool, sql, toUserId, title, message, { type: 'task', ...pushData }).catch(() => {});
    } catch (e) { logger.warn({ tag: '[WorkNotif]', err: e }); }
  }

  // Returns { notFound, forbidden, invalidTransition, ok, wi }
  async function _doStatusTransition(pool, itemId, userId, userRole, targetStatus, note) {
    const itemRes = await pool.request().input('id', sql.Int, itemId)
      .query(`SELECT id, status, assignedTo, createdBy, itemType, title, startedAt FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!itemRes.recordset[0]) return { notFound: true };
    const wi = itemRes.recordset[0];

    if (userRole !== 'admin') {
      const isAssignee = wi.assignedTo === userId;
      const isCreatorReviewing = userRole === 'leader' && wi.createdBy === userId && ['WAITING_REVIEW', 'COMPLETED'].includes(wi.status);
      if (!isAssignee && !isCreatorReviewing) return { forbidden: true };
    }

    const allowed = TRANSITIONS[userRole]?.[wi.status] || [];
    if (!allowed.includes(targetStatus)) return { invalidTransition: true, from: wi.status, to: targetStatus };

    const timeSets = [];
    if (targetStatus === 'PROCESSING' && !wi.startedAt) timeSets.push('startedAt = SYSDATETIME()');
    if (targetStatus === 'COMPLETED') timeSets.push('completedAt = SYSDATETIME()', 'reviewedAt = SYSDATETIME()', 'progress = 100');
    if (targetStatus === 'CLOSED')    timeSets.push('closedAt = SYSDATETIME()');

    const extraSet = timeSets.length > 0 ? ', ' + timeSets.join(', ') : '';
    await pool.request()
      .input('id',     sql.Int,      itemId)
      .input('status', sql.NVarChar, targetStatus)
      .input('uid',    sql.Int,      userId)
      .query(`UPDATE WorkItems SET status = @status${extraSet}, updatedAt = SYSDATETIME(), updatedBy = @uid WHERE id = @id`);

    await _logWorkHistory(pool, itemId, userId, 'STATUS_CHANGED', wi.status, targetStatus, note || null);
    return { ok: true, wi };
  }

  // ── Public service methods ──────────────────────────────────────────

  async function listItems(userId, role, query) {
    const pool = await getPool();
    const { type, status, departmentId, assignedTo, page = '1', limit = '50' } = query;
    const pageNum   = Math.max(parseInt(page) || 1, 1);
    const limitNum  = Math.min(parseInt(limit) || 50, 200);
    const offset    = (pageNum - 1) * limitNum;

    const conditions = ['wi.isDeleted = 0'];

    // Build shared request for filter params
    const buildRequest = (req) => {
      req.input('limit',  sql.Int, limitNum)
         .input('offset', sql.Int, offset);
      if (type)          { conditions.push('wi.itemType = @type');        req.input('type',       sql.NVarChar, type); }
      if (status && status !== 'ALL') { conditions.push('wi.status = @status'); req.input('status', sql.NVarChar, status); }
      if (departmentId)  { conditions.push('wi.departmentId = @deptId'); req.input('deptId',     sql.Int, parseInt(departmentId)); }
      if (assignedTo)    { conditions.push('wi.assignedTo = @assignedTo'); req.input('assignedTo', sql.Int, parseInt(assignedTo)); }
      if (role === 'leader') {
        conditions.push(`(wi.assignedTo = @myId OR wi.departmentId = (SELECT TOP 1 departmentId FROM Users WHERE id = @myId AND isDeleted = 0))`);
        req.input('myId', sql.Int, userId);
      } else if (role === 'employee') {
        conditions.push('wi.assignedTo = @myId');
        req.input('myId', sql.Int, userId);
      }
      return req;
    };

    const where = () => conditions.join(' AND ');

    const listReq    = buildRequest(pool.request());
    const countReq   = pool.request();
    const summaryReq = pool.request();

    // Copy filter params to count + summary requests
    if (type)          { countReq.input('type', sql.NVarChar, type);              summaryReq.input('type', sql.NVarChar, type); }
    if (status && status !== 'ALL') { countReq.input('status', sql.NVarChar, status); summaryReq.input('status', sql.NVarChar, status); }
    if (departmentId)  { countReq.input('deptId', sql.Int, parseInt(departmentId)); summaryReq.input('deptId', sql.Int, parseInt(departmentId)); }
    if (assignedTo)    { countReq.input('assignedTo', sql.Int, parseInt(assignedTo)); summaryReq.input('assignedTo', sql.Int, parseInt(assignedTo)); }
    if (role === 'leader' || role === 'employee') {
      countReq.input('myId', sql.Int, userId);
      summaryReq.input('myId', sql.Int, userId);
    }

    const [result, countRes, summaryRes] = await Promise.all([
      listReq.query(`
        SELECT wi.id, wi.itemCode, wi.itemType, wi.title,
          wi.priority, wi.status, wi.progress,
          wi.departmentId, wi.createdBy, wi.assignedTo,
          wi.startDate, wi.deadline, wi.estimatedHours,
          wi.startedAt, wi.completedAt, wi.reviewedAt, wi.closedAt,
          wi.reviewScore, wi.slaHours, wi.slaDeadline, wi.slaBreached,
          wi.createdAt, wi.updatedAt,
          creator.fullName  AS createdByName,
          assignee.fullName AS assignedToName,
          assignee.userCode AS assignedToCode,
          assignee.role     AS assignedToRole,
          dept.name         AS departmentName,
          dept.color        AS departmentColor,
          (SELECT COUNT(*) FROM WorkItems sub WHERE sub.parentId = wi.id AND sub.isDeleted = 0) AS subtaskCount,
          (SELECT COUNT(*) FROM WorkItems sub WHERE sub.parentId = wi.id AND sub.isDeleted = 0 AND sub.status IN ('COMPLETED','CLOSED')) AS subtaskDone
        FROM WorkItems wi
        LEFT JOIN Users       creator  ON wi.createdBy    = creator.id
        LEFT JOIN Users       assignee ON wi.assignedTo   = assignee.id
        LEFT JOIN Departments dept     ON wi.departmentId = dept.id
        WHERE ${where()}
        ORDER BY CASE wi.priority WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END, wi.deadline ASC, wi.createdAt DESC
        OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
      `),
      countReq.query(`SELECT COUNT(*) AS total FROM WorkItems wi WHERE ${where()}`),
      summaryReq.query(`
        SELECT
          SUM(CASE WHEN wi.status = 'NEW'            THEN 1 ELSE 0 END) AS [new],
          SUM(CASE WHEN wi.status = 'ACCEPTED'        THEN 1 ELSE 0 END) AS accepted,
          SUM(CASE WHEN wi.status = 'PROCESSING'      THEN 1 ELSE 0 END) AS processing,
          SUM(CASE WHEN wi.status = 'PAUSED'          THEN 1 ELSE 0 END) AS paused,
          SUM(CASE WHEN wi.status = 'WAITING_REVIEW'  THEN 1 ELSE 0 END) AS waitingReview,
          SUM(CASE WHEN wi.status = 'REWORK'          THEN 1 ELSE 0 END) AS rework,
          SUM(CASE WHEN wi.status = 'OVERDUE'         THEN 1 ELSE 0 END) AS overdue,
          SUM(CASE WHEN wi.status = 'COMPLETED'       THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN wi.status = 'CLOSED'          THEN 1 ELSE 0 END) AS closed,
          SUM(CASE WHEN wi.status = 'CANCELLED'       THEN 1 ELSE 0 END) AS cancelled,
          SUM(CASE WHEN wi.status = 'DECLINED'        THEN 1 ELSE 0 END) AS declined
        FROM WorkItems wi WHERE ${where()}
      `),
    ]);

    const total = countRes.recordset[0]?.total ?? 0;
    const raw   = summaryRes.recordset[0] ?? {};
    const summary = {
      total,
      new:          raw.new          ?? 0,
      accepted:     raw.accepted     ?? 0,
      processing:   raw.processing   ?? 0,
      paused:       raw.paused       ?? 0,
      waitingReview:raw.waitingReview ?? 0,
      rework:       raw.rework       ?? 0,
      overdue:      raw.overdue      ?? 0,
      completed:    raw.completed    ?? 0,
      closed:       raw.closed       ?? 0,
      cancelled:    raw.cancelled    ?? 0,
      declined:     raw.declined     ?? 0,
    };

    const items = result.recordset.map(item => ({ ...item, ..._deadlineInfo(item) }));
    return { items, total, page: pageNum, limit: limitNum, summary };
  }

  async function createItem(body, userId, role) {
    const { itemType, title, description, priority, assignedTo, departmentId, startDate, deadline, estimatedHours } = body || {};
    if (!title || !String(title).trim()) return { badTitle: true };
    if (!itemType || !['MANAGEMENT','DEPARTMENT','REQUEST'].includes(itemType)) return { badType: true };
    if (itemType === 'MANAGEMENT' && role !== 'admin') return { forbidden: true };
    if (itemType === 'DEPARTMENT' && !['admin','leader'].includes(role)) return { forbidden: true };

    const pool = await getPool();
    const assignedToId = assignedTo ? parseInt(assignedTo) : null;
    if (assignedToId && itemType === 'MANAGEMENT') {
      const chk = await pool.request().input('uid', sql.Int, assignedToId)
        .query(`SELECT id FROM Users WHERE id = @uid AND role = 'leader' AND isDeleted = 0 AND isActive = 1`);
      if (!chk.recordset[0]) return { badAssignee: true };
    }
    if (assignedToId && itemType === 'DEPARTMENT') {
      const chk = await pool.request().input('uid', sql.Int, assignedToId)
        .query(`SELECT id, departmentId FROM Users WHERE id = @uid AND role = 'employee' AND isDeleted = 0 AND isActive = 1`);
      if (!chk.recordset[0]) return { badAssignee: true };
      if (role === 'leader') {
        const leaderDept = await pool.request().input('lid', sql.Int, userId)
          .query(`SELECT departmentId FROM Users WHERE id = @lid AND isDeleted = 0`);
        const myDeptId = leaderDept.recordset[0]?.departmentId;
        if (!myDeptId || chk.recordset[0].departmentId !== myDeptId) return { wrongDept: true };
      }
    }

    const itemCode    = await _generateItemCode(pool, itemType);
    const dl = deadline  ? new Date(deadline)  : null;
    const sd = startDate ? new Date(startDate) : null;
    const priorityVal = ['LOW','MEDIUM','HIGH','CRITICAL'].includes(priority) ? priority : 'MEDIUM';

    const r = await pool.request()
      .input('itemCode',       sql.NVarChar,  itemCode)
      .input('itemType',       sql.NVarChar,  itemType)
      .input('title',          sql.NVarChar,  String(title).trim())
      .input('description',    sql.NVarChar,  description ? String(description).trim() : null)
      .input('priority',       sql.NVarChar,  priorityVal)
      .input('departmentId',   sql.Int,       departmentId ? parseInt(departmentId) : null)
      .input('createdBy',      sql.Int,       userId)
      .input('assignedTo',     sql.Int,       assignedToId)
      .input('startDate',      sql.DateTime2, sd && !isNaN(sd.getTime()) ? sd : null)
      .input('deadline',       sql.DateTime2, dl && !isNaN(dl.getTime()) ? dl : null)
      .input('estimatedHours', sql.Decimal,   estimatedHours ? parseFloat(estimatedHours) : null)
      .query(`
        INSERT INTO WorkItems (itemCode, itemType, title, description, priority, status, departmentId, createdBy, assignedTo, startDate, deadline, estimatedHours, progress)
        OUTPUT INSERTED.*
        VALUES (@itemCode, @itemType, @title, @description, @priority, 'NEW', @departmentId, @createdBy, @assignedTo, @startDate, @deadline, @estimatedHours, 0)
      `);

    const newItem = r.recordset[0];
    await _logWorkHistory(pool, newItem.id, userId, 'CREATED', null, 'NEW', `Tạo ${itemType}`);

    if (assignedToId) {
      const creatorRow = await pool.request().input('uid', sql.Int, userId)
        .query(`SELECT ISNULL(fullName, userCode) AS name FROM Users WHERE id = @uid`);
      const creatorName = creatorRow.recordset[0]?.name || 'Hệ thống';
      await _sendWorkNotification(pool, assignedToId, `Công việc mới: ${String(title).trim()}`, `${creatorName} đã giao việc cho bạn`);
    }

    return { ok: true, item: newItem };
  }

  async function getItemById(itemId, userId, role) {
    const pool = await getPool();
    const [itemRes, histRes, extRes] = await Promise.all([
      pool.request().input('id', sql.Int, itemId).query(`
        SELECT wi.*,
          creator.fullName  AS createdByName, creator.userCode AS createdByCode,
          assignee.fullName AS assignedToName, assignee.userCode AS assignedToCode,
          assignee.role AS assignedToRole, assignee.phone AS assignedToPhone,
          dept.name AS departmentName, dept.color AS departmentColor
        FROM WorkItems wi
        LEFT JOIN Users creator  ON wi.createdBy    = creator.id
        LEFT JOIN Users assignee ON wi.assignedTo   = assignee.id
        LEFT JOIN Departments dept ON wi.departmentId = dept.id
        WHERE wi.id = @id AND wi.isDeleted = 0
      `),
      pool.request().input('id', sql.Int, itemId).query(`
        SELECT h.*, u.fullName AS changedByName, u.userCode AS changedByCode
        FROM WorkItemHistory h LEFT JOIN Users u ON h.userId = u.id
        WHERE h.workItemId = @id ORDER BY h.createdAt DESC
      `),
      pool.request().input('id', sql.Int, itemId).query(`
        SELECT e.*, req.fullName AS requestedByName, rev.fullName AS reviewedByName
        FROM WorkItemExtensions e
        LEFT JOIN Users req ON e.requestedBy = req.id LEFT JOIN Users rev ON e.reviewedBy = rev.id
        WHERE e.workItemId = @id ORDER BY e.createdAt DESC
      `),
    ]);
    if (!itemRes.recordset[0]) return { notFound: true };
    const item = itemRes.recordset[0];
    if (!(await canAccessWorkItem(pool, sql, item, userId, role))) return { forbidden: true };
    return { ok: true, item: { ...item, ..._deadlineInfo(item), history: histRes.recordset, extensions: extRes.recordset } };
  }

  async function updateItem(itemId, body, userId, role) {
    const pool = await getPool();
    const cur = await pool.request().input('id', sql.Int, itemId)
      .query(`SELECT status, createdBy FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!cur.recordset[0]) return { notFound: true };
    if (role !== 'admin' && cur.recordset[0].createdBy !== userId) return { forbidden: true };
    if (['COMPLETED','CLOSED','CANCELLED'].includes(cur.recordset[0].status)) return { terminal: true };

    const { title, description, priority, deadline, startDate, estimatedHours } = body || {};
    const setClauses = [];
    const r = pool.request().input('id', sql.Int, itemId).input('updatedBy', sql.Int, userId);

    if (title       !== undefined) { setClauses.push('title = @title');               r.input('title',          sql.NVarChar,  String(title).trim()); }
    if (description !== undefined) { setClauses.push('description = @description');   r.input('description',    sql.NVarChar,  description || null); }
    if (priority    !== undefined) {
      if (!['LOW','MEDIUM','HIGH','CRITICAL'].includes(priority)) return { badPriority: true };
      setClauses.push('priority = @priority'); r.input('priority', sql.NVarChar, priority);
    }
    if (deadline    !== undefined) {
      const dl = deadline ? new Date(deadline) : null;
      setClauses.push('deadline = @deadline'); r.input('deadline', sql.DateTime2, dl && !isNaN(dl.getTime()) ? dl : null);
    }
    if (startDate   !== undefined) {
      const sd = startDate ? new Date(startDate) : null;
      setClauses.push('startDate = @startDate'); r.input('startDate', sql.DateTime2, sd && !isNaN(sd.getTime()) ? sd : null);
    }
    if (estimatedHours !== undefined) {
      setClauses.push('estimatedHours = @estimatedHours'); r.input('estimatedHours', sql.Decimal, estimatedHours ? parseFloat(estimatedHours) : null);
    }
    if (setClauses.length === 0) return { noChanges: true };

    setClauses.push('updatedAt = SYSDATETIME()', 'updatedBy = @updatedBy');
    await r.query(`UPDATE WorkItems SET ${setClauses.join(', ')} WHERE id = @id`);
    await _logWorkHistory(pool, itemId, userId, 'UPDATED', null, null, 'Cập nhật thông tin');
    return { ok: true };
  }

  async function deleteItem(itemId, userId) {
    const pool = await getPool();
    const chk = await pool.request().input('id', sql.Int, itemId)
      .query(`SELECT id FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!chk.recordset[0]) return { notFound: true };
    await pool.request().input('id', sql.Int, itemId).input('uid', sql.Int, userId)
      .query(`UPDATE WorkItems SET isDeleted = 1, deletedAt = SYSDATETIME(), deletedBy = @uid WHERE id = @id`);
    await _logWorkHistory(pool, itemId, userId, 'DELETED', null, null, null);
    return { ok: true };
  }

  // ── Status transition actions ───────────────────────────────────────

  async function accept(itemId, userId, role)  { return _doStatusTransition(await getPool(), itemId, userId, role, 'ACCEPTED', 'Nhận công việc'); }
  async function start(itemId, userId, role)   { return _doStatusTransition(await getPool(), itemId, userId, role, 'PROCESSING', 'Bắt đầu thực hiện'); }
  async function pause(itemId, userId, role, note)  { return _doStatusTransition(await getPool(), itemId, userId, role, 'PAUSED', note || 'Tạm dừng'); }
  async function resume(itemId, userId, role)  { return _doStatusTransition(await getPool(), itemId, userId, role, 'PROCESSING', 'Tiếp tục thực hiện'); }
  async function close(itemId, userId, role)   { return _doStatusTransition(await getPool(), itemId, userId, role, 'CLOSED', 'Đóng công việc'); }
  async function cancel(itemId, userId, role, note) { return _doStatusTransition(await getPool(), itemId, userId, role, 'CANCELLED', note || 'Hủy công việc'); }

  async function submit(itemId, userId, role, note) {
    const pool = await getPool();
    const result = await _doStatusTransition(pool, itemId, userId, role, 'WAITING_REVIEW', note || 'Gửi yêu cầu xem xét');
    if (!result.ok) return result;
    const { wi } = result;
    const submitterRow = await pool.request().input('uid', sql.Int, userId)
      .query(`SELECT ISNULL(fullName, userCode) AS name FROM Users WHERE id = @uid`);
    const submitterName = submitterRow.recordset[0]?.name || 'Nhân viên';
    if (wi.itemType === 'DEPARTMENT' && wi.createdBy) {
      await _sendWorkNotification(pool, wi.createdBy, 'Công việc chờ xem xét', `${submitterName} đã hoàn thành "${wi.title}"`);
    } else {
      const admins = await pool.request().query(`SELECT id FROM Users WHERE role = 'admin' AND isDeleted = 0 AND isActive = 1`);
      for (const admin of admins.recordset) {
        await _sendWorkNotification(pool, admin.id, 'Công việc chờ xem xét', `${submitterName} đã hoàn thành "${wi.title}"`);
      }
    }
    return { ok: true };
  }

  async function requestRework(itemId, userId, role, note) {
    const pool = await getPool();
    const result = await _doStatusTransition(pool, itemId, userId, role, 'REWORK', note || 'Yêu cầu làm lại');
    if (!result.ok) return result;
    const { wi } = result;
    if (wi.assignedTo) {
      await _sendWorkNotification(pool, wi.assignedTo, 'Cần làm lại', `"${wi.title}" cần được làm lại${note ? ': ' + note : ''}`);
    }
    return { ok: true };
  }

  async function reviewItem(itemId, userId, role, score, note) {
    const pool = await getPool();
    const scoreVal = score !== undefined ? parseInt(score) : null;
    if (scoreVal !== null && (scoreVal < 1 || scoreVal > 5)) return { badScore: true };

    const result = await _doStatusTransition(pool, itemId, userId, role, 'COMPLETED', note || 'Đánh giá hoàn thành');
    if (!result.ok) return result;
    const { wi } = result;

    if (scoreVal !== null || note) {
      await pool.request()
        .input('id',    sql.Int,      itemId)
        .input('score', sql.TinyInt,  scoreVal)
        .input('note',  sql.NVarChar, note || null)
        .query(`UPDATE WorkItems SET reviewScore = @score, reviewNote = @note WHERE id = @id`);
    }
    if (wi.assignedTo) {
      const scoreText = scoreVal ? ` (${scoreVal}/5 ⭐)` : '';
      await _sendWorkNotification(pool, wi.assignedTo, 'Công việc được chấp nhận', `"${wi.title}" đã được đánh giá hoàn thành${scoreText}`);
    }
    return { ok: true };
  }

  async function assignItem(itemId, userId, role, assignedTo) {
    const pool = await getPool();
    const cur = await pool.request().input('id', sql.Int, itemId)
      .query(`SELECT assignedTo AS prev, createdBy, departmentId, itemType FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!cur.recordset[0]) return { notFound: true };

    const uid = parseInt(assignedTo);
    const userChk = await pool.request().input('uid', sql.Int, uid)
      .query(`SELECT fullName FROM Users WHERE id = @uid AND isDeleted = 0 AND isActive = 1`);
    if (!userChk.recordset[0]) return { userNotFound: true };

    if (role === 'leader') {
      const wi = cur.recordset[0];
      // H-02: leader chỉ giao việc thuộc phòng mình (hoặc do mình tạo/được giao)…
      if (!(await canAccessWorkItem(pool, sql, { departmentId: wi.departmentId, createdBy: wi.createdBy, assignedTo: wi.prev }, userId, role))) return { forbidden: true };
      // …và chỉ giao cho nhân viên cùng phòng.
      const [leaderDept, assigneeDept] = await Promise.all([
        pool.request().input('uid', sql.Int, userId).query(`SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0`),
        pool.request().input('uid', sql.Int, uid).query(`SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0`),
      ]);
      if (leaderDept.recordset[0]?.departmentId !== assigneeDept.recordset[0]?.departmentId) return { wrongDept: true };
    }

    await pool.request().input('id', sql.Int, itemId).input('uid', sql.Int, uid).input('by', sql.Int, userId)
      .query(`UPDATE WorkItems SET assignedTo = @uid, updatedAt = SYSDATETIME(), updatedBy = @by WHERE id = @id`);
    await _logWorkHistory(pool, itemId, userId, 'ASSIGNED', String(cur.recordset[0].prev || ''), String(uid), `Giao cho ${userChk.recordset[0].fullName}`);
    await _sendWorkNotification(pool, uid, 'Bạn được giao công việc', 'Một công việc đã được giao cho bạn');
    return { ok: true };
  }

  async function updateProgress(itemId, userId, role, pct) {
    const pool = await getPool();
    const cur = await pool.request().input('id', sql.Int, itemId)
      .query(`SELECT assignedTo, progress AS prev FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!cur.recordset[0]) return { notFound: true };
    if (role !== 'admin' && cur.recordset[0].assignedTo !== userId) return { forbidden: true };

    await pool.request().input('id', sql.Int, itemId).input('pct', sql.Int, pct).input('uid', sql.Int, userId)
      .query(`UPDATE WorkItems SET progress = @pct, updatedAt = SYSDATETIME(), updatedBy = @uid WHERE id = @id`);
    await _logWorkHistory(pool, itemId, userId, 'PROGRESS_UPDATED', String(cur.recordset[0].prev), String(pct), null);
    return { ok: true };
  }

  // H-02: chặn đọc timeline/gia hạn của việc ngoài phạm vi (trước đây không kiểm tra gì).
  async function _assertItemAccessById(pool, itemId, userId, role) {
    const wiRes = await pool.request().input('id', sql.Int, itemId)
      .query(`SELECT id, assignedTo, createdBy, departmentId FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    const wi = wiRes.recordset[0];
    if (!wi) return { notFound: true };
    if (!(await canAccessWorkItem(pool, sql, wi, userId, role))) return { forbidden: true };
    return { ok: true };
  }

  async function getHistory(itemId, userId, role) {
    const pool = await getPool();
    const access = await _assertItemAccessById(pool, itemId, userId, role);
    if (access.notFound)  return { notFound: true };
    if (access.forbidden) return { forbidden: true };
    const r = await pool.request().input('id', sql.Int, itemId).query(`
      SELECT h.*, u.fullName AS changedByName, u.userCode AS changedByCode
      FROM WorkItemHistory h LEFT JOIN Users u ON h.userId = u.id
      WHERE h.workItemId = @id ORDER BY h.createdAt DESC
    `);
    return { records: r.recordset };
  }

  async function getExtensions(itemId, userId, role) {
    const pool = await getPool();
    const access = await _assertItemAccessById(pool, itemId, userId, role);
    if (access.notFound)  return { notFound: true };
    if (access.forbidden) return { forbidden: true };
    const r = await pool.request().input('id', sql.Int, itemId).query(`
      SELECT e.*, req.fullName AS requestedByName, rev.fullName AS reviewedByName
      FROM WorkItemExtensions e
      LEFT JOIN Users req ON e.requestedBy = req.id LEFT JOIN Users rev ON e.reviewedBy = rev.id
      WHERE e.workItemId = @id ORDER BY e.createdAt DESC
    `);
    return { records: r.recordset };
  }

  async function requestExtension(itemId, userId, role, reason, newDeadline) {
    const pool = await getPool();
    const cur = await pool.request().input('id', sql.Int, itemId)
      .query(`SELECT assignedTo, createdBy, status FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!cur.recordset[0]) return { notFound: true };
    if (['CLOSED','CANCELLED','COMPLETED'].includes(cur.recordset[0].status)) return { terminal: true, status: cur.recordset[0].status };
    if (role !== 'admin' && cur.recordset[0].assignedTo !== userId && cur.recordset[0].createdBy !== userId) return { forbidden: true };

    const nd = new Date(newDeadline);
    await pool.request()
      .input('wid',    sql.Int,       itemId)
      .input('uid',    sql.Int,       userId)
      .input('reason', sql.NVarChar,  String(reason).trim())
      .input('nd',     sql.DateTime2, nd)
      .query(`INSERT INTO WorkItemExtensions (workItemId, requestedBy, reason, newDeadline, status) VALUES (@wid, @uid, @reason, @nd, 'PENDING')`);
    await _logWorkHistory(pool, itemId, userId, 'EXTENSION_REQUESTED', null, nd.toISOString(), String(reason).trim());
    return { ok: true };
  }

  async function reviewExtension(itemId, extId, userId, role, action, note) {
    const pool = await getPool();
    const extRes = await pool.request().input('id', sql.Int, extId)
      .query(`SELECT * FROM WorkItemExtensions WHERE id = @id AND status = 'PENDING'`);
    if (!extRes.recordset[0]) return { notFound: true };
    const ext = extRes.recordset[0];

    const newStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    await pool.request()
      .input('id',     sql.Int,      extId)
      .input('status', sql.NVarChar, newStatus)
      .input('uid',    sql.Int,      userId)
      .input('note',   sql.NVarChar, note || null)
      .query(`UPDATE WorkItemExtensions SET status = @status, reviewedBy = @uid, reviewedAt = SYSDATETIME(), reviewNote = @note WHERE id = @id`);

    if (action === 'APPROVE') {
      const nd = new Date(ext.newDeadline);
      await pool.request().input('id', sql.Int, itemId).input('nd', sql.DateTime2, nd).input('uid', sql.Int, userId)
        .query(`UPDATE WorkItems SET deadline = @nd, updatedAt = SYSDATETIME(), updatedBy = @uid WHERE id = @id`);
      await _logWorkHistory(pool, itemId, userId, 'EXTENSION_APPROVED', null, nd.toISOString(), note || null);
      await _sendWorkNotification(pool, ext.requestedBy, 'Gia hạn được duyệt', `Gia hạn đến ${nd.toLocaleDateString('vi-VN')} đã được chấp thuận`);
    } else {
      await _logWorkHistory(pool, itemId, userId, 'EXTENSION_REJECTED', null, null, note || null);
      await _sendWorkNotification(pool, ext.requestedBy, 'Gia hạn bị từ chối', 'Yêu cầu gia hạn của bạn không được chấp thuận');
    }
    return { ok: true };
  }

  async function createQuickTask(body, userId, role) {
    const { title, description, priority, assignedTo, departmentId, deadline, startDate, estimatedHours } = body || {};
    if (!title || !String(title).trim()) return { badTitle: true };

    const pool = await getPool();
    const assignedToId = assignedTo ? parseInt(assignedTo) : null;

    if (assignedToId) {
      const chk = await pool.request().input('uid', sql.Int, assignedToId)
        .query(`SELECT id FROM Users WHERE id = @uid AND isDeleted = 0 AND isActive = 1`);
      if (!chk.recordset[0]) return { badAssignee: true };
      if (role === 'leader') {
        const [leaderDept, assigneeDept] = await Promise.all([
          pool.request().input('uid', sql.Int, userId).query(`SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0`),
          pool.request().input('uid', sql.Int, assignedToId).query(`SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0`),
        ]);
        const myDeptId = leaderDept.recordset[0]?.departmentId;
        if (myDeptId && assigneeDept.recordset[0]?.departmentId !== myDeptId) return { wrongDept: true };
      }
      if (role === 'employee' && assignedToId !== userId) return { forbidden: true };
    }

    const itemCode    = await _generateItemCode(pool, 'QUICK_TASK');
    const dl = deadline  ? new Date(deadline)  : null;
    const sd = startDate ? new Date(startDate) : null;
    const priorityVal = ['LOW','MEDIUM','HIGH','CRITICAL'].includes(priority) ? priority : 'MEDIUM';

    const r = await pool.request()
      .input('itemCode',       sql.NVarChar,  itemCode)
      .input('title',          sql.NVarChar,  String(title).trim())
      .input('description',    sql.NVarChar,  description ? String(description).trim() : null)
      .input('priority',       sql.NVarChar,  priorityVal)
      .input('departmentId',   sql.Int,       departmentId ? parseInt(departmentId) : null)
      .input('createdBy',      sql.Int,       userId)
      .input('assignedTo',     sql.Int,       assignedToId || userId)
      .input('startDate',      sql.DateTime2, sd && !isNaN(sd.getTime()) ? sd : null)
      .input('deadline',       sql.DateTime2, dl && !isNaN(dl.getTime()) ? dl : null)
      .input('estimatedHours', sql.Decimal,   estimatedHours ? parseFloat(estimatedHours) : null)
      .query(`
        INSERT INTO WorkItems (itemCode, itemType, title, description, priority, status, departmentId, createdBy, assignedTo, startDate, deadline, estimatedHours, progress)
        OUTPUT INSERTED.*
        VALUES (@itemCode, 'QUICK_TASK', @title, @description, @priority, 'NEW', @departmentId, @createdBy, @assignedTo, @startDate, @deadline, @estimatedHours, 0)
      `);

    const newItem = r.recordset[0];
    await _logWorkHistory(pool, newItem.id, userId, 'CREATED', null, 'NEW', 'Tạo QUICK_TASK');

    if (assignedToId && assignedToId !== userId) {
      const creatorRow = await pool.request().input('uid', sql.Int, userId)
        .query(`SELECT ISNULL(fullName, userCode) AS name FROM Users WHERE id = @uid`);
      const creatorName = creatorRow.recordset[0]?.name || 'Hệ thống';
      await _sendWorkNotification(pool, assignedToId, `Nhiệm vụ mới: ${String(title).trim()}`, `${creatorName} đã giao nhiệm vụ cho bạn`);
    }
    return { ok: true, item: newItem };
  }

  async function decline(itemId, userId, role, note) {
    const pool = await getPool();
    const result = await _doStatusTransition(pool, itemId, userId, role, 'DECLINED', note || 'Từ chối công việc');
    if (!result.ok) return result;
    const { wi } = result;
    if (wi.createdBy && wi.createdBy !== userId) {
      const declinerRow = await pool.request().input('uid', sql.Int, userId)
        .query(`SELECT ISNULL(fullName, userCode) AS name FROM Users WHERE id = @uid`);
      const declinerName = declinerRow.recordset[0]?.name || 'Nhân viên';
      await _sendWorkNotification(pool, wi.createdBy, 'Công việc bị từ chối', `${declinerName} đã từ chối "${wi.title}"${note ? ': ' + note : ''}`);
    }
    return { ok: true };
  }

  async function reassign(itemId, newAssigneeId, userId, role) {
    const pool = await getPool();
    const cur = await pool.request().input('id', sql.Int, itemId)
      .query(`SELECT assignedTo AS prev, createdBy, departmentId, title, status, itemType FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!cur.recordset[0]) return { notFound: true };
    if (['COMPLETED','CLOSED','CANCELLED'].includes(cur.recordset[0].status)) return { terminal: true };

    const uid = parseInt(newAssigneeId);
    const userChk = await pool.request().input('uid', sql.Int, uid)
      .query(`SELECT fullName FROM Users WHERE id = @uid AND isDeleted = 0 AND isActive = 1`);
    if (!userChk.recordset[0]) return { userNotFound: true };

    if (role === 'leader') {
      const wi = cur.recordset[0];
      // H-02: leader chỉ giao lại việc thuộc phòng mình (hoặc do mình tạo/được giao).
      if (!(await canAccessWorkItem(pool, sql, { departmentId: wi.departmentId, createdBy: wi.createdBy, assignedTo: wi.prev }, userId, role))) return { forbidden: true };
      const [leaderDept, assigneeDept] = await Promise.all([
        pool.request().input('uid', sql.Int, userId).query(`SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0`),
        pool.request().input('uid', sql.Int, uid).query(`SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0`),
      ]);
      if (leaderDept.recordset[0]?.departmentId !== assigneeDept.recordset[0]?.departmentId) return { wrongDept: true };
    }

    await pool.request()
      .input('id',  sql.Int, itemId)
      .input('uid', sql.Int, uid)
      .input('by',  sql.Int, userId)
      .query(`UPDATE WorkItems SET assignedTo = @uid, status = 'NEW', updatedAt = SYSDATETIME(), updatedBy = @by WHERE id = @id`);
    await _logWorkHistory(pool, itemId, userId, 'REASSIGNED', String(cur.recordset[0].prev || ''), String(uid), `Giao lại cho ${userChk.recordset[0].fullName}`);
    await _sendWorkNotification(pool, uid, `Công việc được giao lại: ${cur.recordset[0].title}`, 'Công việc đã được giao lại cho bạn, vui lòng xem xét và nhận việc');
    return { ok: true };
  }

  async function listAssignableUsers(userId, role) {
    const pool = await getPool();
    if (role === 'leader') {
      const deptRes = await pool.request().input('uid', sql.Int, userId)
        .query(`SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0`);
      const deptId = deptRes.recordset[0]?.departmentId;
      if (!deptId) return [];
      const r = await pool.request().input('deptId', sql.Int, deptId)
        .query(`SELECT id, fullName, userCode FROM Users WHERE departmentId = @deptId AND status = 'approved' AND isDeleted = 0 AND isActive = 1 ORDER BY fullName`);
      return r.recordset;
    }
    const r = await pool.request()
      .query(`SELECT id, fullName, userCode FROM Users WHERE status = 'approved' AND isDeleted = 0 AND isActive = 1 ORDER BY fullName`);
    return r.recordset;
  }

  return {
    listItems, createItem, createQuickTask, getItemById, updateItem, deleteItem,
    accept, start, pause, resume, submit, requestRework, reviewItem, close, cancel,
    decline, reassign, assignItem, updateProgress,
    getHistory, getExtensions, requestExtension, reviewExtension,
    listAssignableUsers,
  };
};
