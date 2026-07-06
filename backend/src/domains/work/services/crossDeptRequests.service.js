'use strict';

const logger             = require('../../../../utils/logger');
const { sendPushToUser } = require('../../../../utils/pushNotification');

const SLA_HOURS = { CRITICAL: 2, HIGH: 8, MEDIUM: 24, LOW: 72 };

// Statuses that are truly finished — cannot be acted on further
const TERMINAL = ['COMPLETED', 'REJECTED', 'CANCELLED'];

module.exports = function createCrossDeptRequestsService({ getPool, sql, broadcastNotification }) {

  // ── Internal helpers ──────────────────────────────────────────────

  function departmentMemberWhere(userAlias = 'u', deptAlias = 'd') {
    return `${userAlias}.departmentId = ${deptAlias}.id`;
  }

  async function _getMyDeptId(pool, userId) {
    const r = await pool.request().input('uid', sql.Int, userId)
      .query(`
        SELECT TOP 1 d.id AS departmentId
        FROM Users u
        LEFT JOIN Departments d ON d.isActive = 1 AND ${departmentMemberWhere('u', 'd')}
        WHERE u.id = @uid AND u.isDeleted = 0
        ORDER BY CASE WHEN u.departmentId = d.id THEN 0 ELSE 1 END
      `);
    return r.recordset[0]?.departmentId || null;
  }

  async function _getDeptMember(pool, userId, deptId) {
    const r = await pool.request().input('uid', sql.Int, userId).input('deptId', sql.Int, deptId).query(`
      SELECT TOP 1 u.id, u.fullName
      FROM Users u
      JOIN Departments d ON d.id = @deptId
      WHERE u.id = @uid AND u.isDeleted = 0 AND u.isActive = 1 AND ${departmentMemberWhere('u', 'd')}
    `);
    return r.recordset[0] || null;
  }

  async function _getActiveUser(pool, userId) {
    const r = await pool.request().input('uid', sql.Int, userId).query(`
      SELECT TOP 1 id, fullName
      FROM Users
      WHERE id = @uid AND isDeleted = 0 AND isActive = 1
    `);
    return r.recordset[0] || null;
  }

  async function _getWorkflow(pool, cdwId) {
    const r = await pool.request().input('id', sql.Int, cdwId).query(`
      SELECT cdw.*,
        wi.title, wi.priority, wi.status AS itemStatus, wi.createdBy AS itemCreatedBy,
        wi.itemCode, wi.description, wi.slaHours, wi.slaDeadline, wi.progress,
        wi.deadline,
        sdept.name AS sourceDeptName, sdept.color AS sourceDeptColor,
        tdept.name AS targetDeptName, tdept.color AS targetDeptColor,
        creator.fullName  AS requestingUserName,
        tleader.fullName  AS targetLeaderName,
        assignee.fullName AS assignedEmployeeName,
        handled.fullName  AS handledByName
      FROM CrossDeptWorkflows cdw
      JOIN WorkItems wi ON cdw.workItemId = wi.id
      LEFT JOIN Departments sdept    ON cdw.sourceDeptId        = sdept.id
      LEFT JOIN Departments tdept    ON cdw.targetDeptId        = tdept.id
      LEFT JOIN Users creator        ON cdw.requestingLeaderId  = creator.id
      LEFT JOIN Users tleader        ON cdw.targetLeaderId      = tleader.id
      LEFT JOIN Users assignee       ON cdw.assignedEmployeeId  = assignee.id
      LEFT JOIN Users handled        ON cdw.handledBy           = handled.id
      WHERE cdw.id = @id
    `);
    return r.recordset[0] || null;
  }

  async function _notify(pool, toUserId, title, message, pushData = {}) {
    if (!toUserId) return;
    try {
      const r = await pool.request()
        .input('uid',   sql.Int,      toUserId)
        .input('title', sql.NVarChar, title)
        .input('msg',   sql.NVarChar, message)
        .query(`
          INSERT INTO Notifications (userId, title, message, type, isRead, createdAt)
          OUTPUT INSERTED.*
          VALUES (@uid, @title, @msg, 'request', 0, SYSDATETIME())
        `);
      broadcastNotification(r.recordset[0]);
      sendPushToUser(pool, sql, toUserId, title, message, { type: 'crossdept', ...pushData }).catch(() => {});
    } catch (e) { logger.warn({ tag: '[CDW Notif]', err: e }); }
  }

  async function _notifyDeptLeaders(pool, deptId, title, message, excludeUserId = null) {
    try {
      const leaders = await pool.request().input('deptId', sql.Int, deptId)
        .query(`
          SELECT u.id
          FROM Users u
          JOIN Departments d ON d.id = @deptId
          WHERE ${departmentMemberWhere('u', 'd')} AND u.role = 'leader' AND u.isDeleted = 0 AND u.isActive = 1
        `);
      for (const u of leaders.recordset) {
        if (u.id !== excludeUserId) await _notify(pool, u.id, title, message);
      }
    } catch (e) { logger.warn({ tag: '[CDW NotifDept]', err: e }); }
  }

  async function _notifyAdmins(pool, title, message) {
    try {
      const admins = await pool.request()
        .query(`SELECT id FROM Users WHERE role = 'admin' AND isDeleted = 0 AND isActive = 1`);
      for (const u of admins.recordset) await _notify(pool, u.id, title, message);
    } catch (e) { logger.warn({ tag: '[CDW NotifAdmin]', err: e }); }
  }

  async function _logHistory(pool, workItemId, userId, action, fromVal, toVal, note) {
    try {
      await pool.request()
        .input('wid',  sql.Int,      workItemId)
        .input('uid',  sql.Int,      userId)
        .input('act',  sql.NVarChar, action)
        .input('from', sql.NVarChar, fromVal || null)
        .input('to',   sql.NVarChar, toVal   || null)
        .input('note', sql.NVarChar, note    || null)
        .query(`INSERT INTO WorkItemHistory (workItemId, userId, action, fromValue, toValue, note) VALUES (@wid, @uid, @act, @from, @to, @note)`);
    } catch (e) { logger.warn({ tag: '[CDW History]', err: e }); }
  }

  // ── Public methods ────────────────────────────────────────────────

  async function listRequests(userId, role, query) {
    const pool = await getPool();
    const { direction = 'all', requestStatus, page = '1', limit = '50' } = query;
    const offset = (Math.max(parseInt(page) || 1, 1) - 1) * Math.min(parseInt(limit) || 50, 100);

    const r = pool.request()
      .input('limit',  sql.Int, Math.min(parseInt(limit) || 50, 100))
      .input('offset', sql.Int, offset);

    const conditions = ['wi.isDeleted = 0'];
    if (requestStatus) {
      conditions.push('cdw.requestStatus = @reqStatus');
      r.input('reqStatus', sql.NVarChar, requestStatus);
    }

    if (role !== 'admin') {
      const myDeptId = await _getMyDeptId(pool, userId);
      if (!myDeptId) return [];
      r.input('myDeptId', sql.Int, myDeptId);
      if (direction === 'outgoing')      conditions.push('cdw.sourceDeptId = @myDeptId');
      else if (direction === 'incoming') conditions.push('cdw.targetDeptId = @myDeptId');
      else                               conditions.push('(cdw.sourceDeptId = @myDeptId OR cdw.targetDeptId = @myDeptId)');
      if (role === 'employee') {
        conditions.push('(wi.createdBy = @myId OR cdw.assignedEmployeeId = @myId)');
        r.input('myId', sql.Int, userId);
      }
    }

    const result = await r.query(`
      SELECT
        cdw.id, cdw.workItemId, cdw.sourceDeptId, cdw.targetDeptId,
        cdw.requestStatus, cdw.requestingLeaderId, cdw.targetLeaderId,
        cdw.assignedEmployeeId,
        cdw.reviewScore, cdw.createdAt, cdw.updatedAt,
        wi.itemCode, wi.title, wi.description, wi.priority, wi.status AS itemStatus,
        wi.progress, wi.slaHours, wi.slaDeadline, wi.deadline, wi.createdBy,
        CASE WHEN wi.slaDeadline IS NOT NULL
              AND wi.slaDeadline < SYSDATETIME()
              AND wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED')
             THEN 1 ELSE 0 END AS slaBreached,
        sdept.name AS sourceDeptName, sdept.color AS sourceDeptColor,
        tdept.name AS targetDeptName, tdept.color AS targetDeptColor,
        creator.fullName  AS requestingUserName,
        assignee.fullName AS assignedEmployeeName
      FROM CrossDeptWorkflows cdw
      JOIN WorkItems wi ON cdw.workItemId = wi.id
      LEFT JOIN Departments sdept  ON cdw.sourceDeptId       = sdept.id
      LEFT JOIN Departments tdept  ON cdw.targetDeptId       = tdept.id
      LEFT JOIN Users creator      ON cdw.requestingLeaderId = creator.id
      LEFT JOIN Users assignee     ON cdw.assignedEmployeeId = assignee.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY
        CASE wi.priority WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,
        cdw.createdAt DESC
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
    `);
    return result.recordset;
  }

  /**
   * Tầng 1 — Tạo yêu cầu (employee hoặc leader)
   * • Employee tạo → PENDING_SOURCE_APPROVAL, thông báo leader phòng nguồn
   * • Leader tạo → tự động duyệt → PENDING_TARGET_ACCEPT, thông báo leader phòng đích
   */
  async function createRequest(body, userId, role) {
    const { title, description, priority, targetDeptId, deadline } = body || {};
    if (!title || !String(title).trim()) return { badTitle: true };
    if (!targetDeptId) return { noTarget: true };

    const pool = await getPool();
    // Admin không thuộc phòng nào → phải chọn "phòng ban gửi" (sourceDeptId).
    // Người dùng thường → phòng gửi = phòng của chính họ.
    let myDeptId;
    if (role === 'admin') {
      const srcId = parseInt(body.sourceDeptId);
      if (!srcId) return { noSource: true };
      const srcChk = await pool.request().input('id', sql.Int, srcId)
        .query(`SELECT id FROM Departments WHERE id = @id AND isActive = 1`);
      if (!srcChk.recordset[0]) return { sourceNotFound: true };
      myDeptId = srcId;
    } else {
      myDeptId = await _getMyDeptId(pool, userId);
      if (!myDeptId) return { noDept: true };
    }

    const tDeptId = parseInt(targetDeptId);
    if (tDeptId === myDeptId) return { sameDept: true };

    const deptChk = await pool.request().input('id', sql.Int, tDeptId)
      .query(`SELECT id, name FROM Departments WHERE id = @id AND isActive = 1`);
    if (!deptChk.recordset[0]) return { deptNotFound: true };
    const targetDeptName = deptChk.recordset[0].name;

    const priorityVal = ['LOW','MEDIUM','HIGH','CRITICAL'].includes(priority) ? priority : 'MEDIUM';
    const slaH  = SLA_HOURS[priorityVal];
    const slaAt = new Date(Date.now() + slaH * 3600000);
    const dl    = deadline ? new Date(deadline) : null;

    // Generate REQ-NNN code
    const codeRes = await pool.request()
      .input('like', sql.NVarChar, 'REQ-%').input('plen', sql.Int, 4)
      .query(`SELECT ISNULL(MAX(CASE WHEN itemCode LIKE @like THEN TRY_CAST(SUBSTRING(itemCode, @plen + 1, 10) AS INT) ELSE 0 END), 0) + 1 AS n FROM WorkItems`);
    const itemCode = `REQ-${String(codeRes.recordset[0].n).padStart(3, '0')}`;

    const wiRes = await pool.request()
      .input('itemCode',    sql.NVarChar,  itemCode)
      .input('title',       sql.NVarChar,  String(title).trim())
      .input('description', sql.NVarChar,  description ? String(description).trim() : null)
      .input('priority',    sql.NVarChar,  priorityVal)
      .input('deptId',      sql.Int,       myDeptId)
      .input('createdBy',   sql.Int,       userId)
      .input('deadline',    sql.DateTime2, dl && !isNaN(dl.getTime()) ? dl : null)
      .input('slaHours',    sql.Int,       slaH)
      .input('slaDeadline', sql.DateTime2, slaAt)
      .query(`
        INSERT INTO WorkItems
          (itemCode, itemType, title, description, priority, status,
           departmentId, createdBy, slaHours, slaDeadline, deadline, progress)
        OUTPUT INSERTED.*
        VALUES (@itemCode, 'REQUEST', @title, @description, @priority, 'NEW',
                @deptId, @createdBy, @slaHours, @slaDeadline, @deadline, 0)
      `);
    const wi = wiRes.recordset[0];

    // Find target dept leader (for routing)
    const tLeaderRes = await pool.request().input('deptId', sql.Int, tDeptId)
      .query(`
        SELECT TOP 1 u.id
        FROM Users u
        JOIN Departments d ON d.id = @deptId
        WHERE ${departmentMemberWhere('u', 'd')} AND u.role = 'leader' AND u.isDeleted = 0 AND u.isActive = 1
        ORDER BY u.id
      `);
    const targetLeaderId = tLeaderRes.recordset[0]?.id || null;

    const isLeader = role === 'admin' || role === 'leader';
    const initialStatus = isLeader ? 'PENDING_TARGET_ACCEPT' : 'PENDING_SOURCE_APPROVAL';

    const cdwRes = await pool.request()
      .input('wid',         sql.Int,      wi.id)
      .input('srcDept',     sql.Int,      myDeptId)
      .input('tgtDept',     sql.Int,      tDeptId)
      .input('creator',     sql.Int,      userId)
      .input('tgtLeader',   sql.Int,      targetLeaderId)
      .input('status',      sql.NVarChar, initialStatus)
      .query(`
        INSERT INTO CrossDeptWorkflows
          (workItemId, sourceDeptId, targetDeptId, requestingLeaderId,
           targetLeaderId, requestStatus, createdAt)
        OUTPUT INSERTED.*
        VALUES (@wid, @srcDept, @tgtDept, @creator, @tgtLeader, @status, SYSDATETIME())
      `);
    const cdw = cdwRes.recordset[0];

    await _logHistory(pool, wi.id, userId, 'CREATED', null, initialStatus,
      `Tạo yêu cầu liên phòng tới ${targetDeptName} (SLA: ${slaH}h)`);

    if (isLeader) {
      // Auto-approved — notify target dept
      if (targetLeaderId) {
        await _notify(pool, targetLeaderId, 'Yêu cầu liên phòng mới',
          `Phòng ${(await _getSrcDeptName(pool, myDeptId))} gửi yêu cầu "${String(title).trim()}" — cần xem xét`);
      } else {
        await _notifyDeptLeaders(pool, tDeptId, 'Yêu cầu liên phòng mới',
          `Yêu cầu "${String(title).trim()}" cần được phòng ${targetDeptName} xem xét`);
      }
    } else {
      // Employee creates → notify source dept leaders to approve
      await _notifyDeptLeaders(pool, myDeptId, 'Yêu cầu liên phòng chờ duyệt',
        `Nhân viên vừa tạo yêu cầu "${String(title).trim()}" cần trưởng phòng duyệt trước khi gửi đi`, userId);
    }

    return { ok: true, cdw: { ...cdw, itemCode: wi.itemCode, title: wi.title, priority: wi.priority, initialStatus } };
  }

  async function _getSrcDeptName(pool, deptId) {
    const r = await pool.request().input('id', sql.Int, deptId)
      .query(`SELECT name FROM Departments WHERE id = @id`);
    return r.recordset[0]?.name || 'Phòng nguồn';
  }

  async function getRequest(cdwId, userId, role) {
    const pool = await getPool();
    const cdw = await _getWorkflow(pool, cdwId);
    if (!cdw) return { notFound: true };

    if (role !== 'admin') {
      const myDeptId = await _getMyDeptId(pool, userId);
      const isRelated = cdw.sourceDeptId === myDeptId || cdw.targetDeptId === myDeptId;
      const isAssignee = cdw.assignedEmployeeId === userId;
      const isCreator  = cdw.itemCreatedBy === userId;
      if (!isRelated && !isAssignee && !isCreator) return { forbidden: true };
    }

    const histRes = await pool.request().input('wid', sql.Int, cdw.workItemId).query(`
      SELECT h.*, u.fullName AS changedByName
      FROM WorkItemHistory h LEFT JOIN Users u ON h.userId = u.id
      WHERE h.workItemId = @wid ORDER BY h.createdAt DESC
    `);
    const slaBreached = cdw.slaDeadline && new Date(cdw.slaDeadline) < new Date()
      && !['COMPLETED','REJECTED','CANCELLED'].includes(cdw.requestStatus);
    return { ok: true, cdw: { ...cdw, slaBreached, history: histRes.recordset } };
  }

  /**
   * Tầng 1 — Trưởng phòng nguồn duyệt yêu cầu do nhân viên tạo
   */
  async function approveRequest(cdwId, userId, role) {
    const pool = await getPool();
    const cdw = await _getWorkflow(pool, cdwId);
    if (!cdw) return { notFound: true };
    if (cdw.requestStatus !== 'PENDING_SOURCE_APPROVAL') return { badStatus: true };

    if (role !== 'admin') {
      const myDeptId = await _getMyDeptId(pool, userId);
      if (cdw.sourceDeptId !== myDeptId) return { forbidden: true };
    }

    await pool.request().input('id', sql.Int, cdwId).input('uid', sql.Int, userId)
      .query(`
        UPDATE CrossDeptWorkflows
        SET requestStatus = 'PENDING_TARGET_ACCEPT',
            requestingLeaderId = @uid,
            sourceApprovedAt   = SYSDATETIME(),
            updatedAt          = SYSDATETIME()
        WHERE id = @id
      `);
    await pool.request().input('id', sql.Int, cdw.workItemId).input('uid', sql.Int, userId)
      .query(`UPDATE WorkItems SET status = 'ACCEPTED', updatedAt = SYSDATETIME(), updatedBy = @uid WHERE id = @id`);
    await _logHistory(pool, cdw.workItemId, userId, 'STATUS_CHANGED',
      'PENDING_SOURCE_APPROVAL', 'PENDING_TARGET_ACCEPT', 'Trưởng phòng nguồn đã duyệt yêu cầu');

    // Notify original creator that their request was approved
    if (cdw.itemCreatedBy && cdw.itemCreatedBy !== userId) {
      await _notify(pool, cdw.itemCreatedBy, 'Yêu cầu liên phòng đã được duyệt',
        `Yêu cầu "${cdw.title}" đã được trưởng phòng duyệt và chuyển đến ${cdw.targetDeptName}`);
    }
    // Notify target dept
    if (cdw.targetLeaderId) {
      await _notify(pool, cdw.targetLeaderId, 'Yêu cầu liên phòng mới',
        `Phòng ${cdw.sourceDeptName} gửi yêu cầu "${cdw.title}" — cần xem xét và tiếp nhận`);
    } else {
      await _notifyDeptLeaders(pool, cdw.targetDeptId, 'Yêu cầu liên phòng mới',
        `Yêu cầu "${cdw.title}" từ phòng ${cdw.sourceDeptName} cần được xem xét`);
    }
    return { ok: true };
  }

  /**
   * Tầng 2 — Trưởng phòng đích tiếp nhận (bắt đầu xử lý)
   * Có thể kèm assignedEmployeeId để giao ngay cho nhân viên cụ thể
   */
  async function acceptRequest(cdwId, userId, role, assignedEmployeeId) {
    const pool = await getPool();
    const cdw = await _getWorkflow(pool, cdwId);
    if (!cdw) return { notFound: true };
    if (cdw.requestStatus !== 'PENDING_TARGET_ACCEPT') return { badStatus: true };

    if (role !== 'admin') {
      const myDeptId = await _getMyDeptId(pool, userId);
      if (cdw.targetDeptId !== myDeptId) return { forbidden: true };
    }

    let empId = assignedEmployeeId ? parseInt(assignedEmployeeId) : null;
    if (empId) {
      const activeEmp = await _getActiveUser(pool, empId);
      if (!activeEmp) return { empNotFound: true };
      const emp = await _getDeptMember(pool, empId, cdw.targetDeptId);
      if (!emp) return { wrongDept: true };
    }

    await pool.request()
      .input('id',    sql.Int, cdwId)
      .input('uid',   sql.Int, userId)
      .input('empId', sql.Int, empId)
      .query(`
        UPDATE CrossDeptWorkflows
        SET requestStatus       = 'IN_PROGRESS',
            targetLeaderId      = @uid,
            targetAcceptedAt    = SYSDATETIME(),
            handledBy           = @uid,
            assignedEmployeeId  = @empId,
            updatedAt           = SYSDATETIME()
        WHERE id = @id
      `);
    await pool.request().input('id', sql.Int, cdw.workItemId).input('uid', sql.Int, userId)
      .query(`UPDATE WorkItems SET status = 'PROCESSING', assignedTo = @uid, startedAt = SYSDATETIME(), updatedAt = SYSDATETIME(), updatedBy = @uid WHERE id = @id`);
    await _logHistory(pool, cdw.workItemId, userId, 'STATUS_CHANGED',
      'PENDING_TARGET_ACCEPT', 'IN_PROGRESS', 'Phòng đích đã tiếp nhận và bắt đầu xử lý');

    await _notify(pool, cdw.requestingLeaderId, 'Yêu cầu được tiếp nhận',
      `Phòng ${cdw.targetDeptName} đã tiếp nhận "${cdw.title}" và bắt đầu xử lý`);
    if (empId) {
      await _notify(pool, empId, `Bạn được giao xử lý yêu cầu liên phòng`,
        `"${cdw.title}" từ phòng ${cdw.sourceDeptName} đã được giao cho bạn`);
    }
    return { ok: true };
  }

  /**
   * Giao cho nhân viên cụ thể trong phòng đích (sau khi đã IN_PROGRESS)
   */
  async function assignEmployee(cdwId, employeeId, userId, role) {
    const pool = await getPool();
    const cdw = await _getWorkflow(pool, cdwId);
    if (!cdw) return { notFound: true };
    if (cdw.requestStatus !== 'IN_PROGRESS') return { badStatus: true };

    if (role !== 'admin') {
      const myDeptId = await _getMyDeptId(pool, userId);
      if (cdw.targetDeptId !== myDeptId) return { forbidden: true };
    }

    const uid = parseInt(employeeId);
    const activeEmp = await _getActiveUser(pool, uid);
    if (!activeEmp) return { empNotFound: true };
    const emp = await _getDeptMember(pool, uid, cdw.targetDeptId);
    if (!emp) return { wrongDept: true };

    const prev = cdw.assignedEmployeeId;
    await pool.request()
      .input('id',    sql.Int, cdwId)
      .input('empId', sql.Int, uid)
      .query(`UPDATE CrossDeptWorkflows SET assignedEmployeeId = @empId, updatedAt = SYSDATETIME() WHERE id = @id`);
    await _logHistory(pool, cdw.workItemId, userId, 'REASSIGNED',
      prev ? String(prev) : null, String(uid),
      `Giao cho ${emp.fullName}`);

    await _notify(pool, uid, 'Bạn được giao xử lý yêu cầu liên phòng',
      `"${cdw.title}" từ phòng ${cdw.sourceDeptName} đã được giao cho bạn`);
    return { ok: true };
  }

  /**
   * Tầng 2 — Phòng đích xác nhận hoàn thành
   * Được thực hiện bởi: target leader HOẶC assigned employee
   */
  async function confirmRequest(cdwId, userId, role, note) {
    const pool = await getPool();
    const cdw = await _getWorkflow(pool, cdwId);
    if (!cdw) return { notFound: true };
    if (cdw.requestStatus !== 'IN_PROGRESS') return { badStatus: true };

    if (role !== 'admin') {
      const myDeptId = await _getMyDeptId(pool, userId);
      const isTargetMember = cdw.targetDeptId === myDeptId;
      const isAssignedEmp  = cdw.assignedEmployeeId === userId;
      if (!isTargetMember && !isAssignedEmp) return { forbidden: true };
    }

    await pool.request().input('id', sql.Int, cdwId).input('uid', sql.Int, userId)
      .query(`
        UPDATE CrossDeptWorkflows
        SET requestStatus      = 'PENDING_SOURCE_REVIEW',
            targetConfirmedAt  = SYSDATETIME(),
            updatedAt          = SYSDATETIME()
        WHERE id = @id
      `);
    await pool.request().input('id', sql.Int, cdw.workItemId).input('uid', sql.Int, userId)
      .query(`UPDATE WorkItems SET status = 'WAITING_REVIEW', updatedAt = SYSDATETIME(), updatedBy = @uid WHERE id = @id`);
    await _logHistory(pool, cdw.workItemId, userId, 'STATUS_CHANGED',
      'IN_PROGRESS', 'PENDING_SOURCE_REVIEW',
      note || 'Phòng đích xác nhận hoàn thành, chờ nghiệm thu');

    await _notify(pool, cdw.requestingLeaderId, 'Yêu cầu chờ nghiệm thu',
      `Phòng ${cdw.targetDeptName} đã hoàn thành "${cdw.title}" — vui lòng nghiệm thu`);
    return { ok: true };
  }

  /**
   * Tầng 1 — Trưởng phòng nguồn nghiệm thu
   * → PENDING_ADMIN_REVIEW (chờ admin ký duyệt cuối)
   */
  async function reviewRequest(cdwId, userId, role, score, note) {
    const pool = await getPool();
    const cdw = await _getWorkflow(pool, cdwId);
    if (!cdw) return { notFound: true };
    if (cdw.requestStatus !== 'PENDING_SOURCE_REVIEW') return { badStatus: true };

    if (role !== 'admin') {
      const myDeptId = await _getMyDeptId(pool, userId);
      if (cdw.sourceDeptId !== myDeptId) return { forbidden: true };
    }

    const scoreVal = score !== undefined ? parseInt(score) : null;
    if (scoreVal !== null && (scoreVal < 1 || scoreVal > 5)) return { badScore: true };

    await pool.request()
      .input('id',    sql.Int,      cdwId)
      .input('uid',   sql.Int,      userId)
      .input('score', sql.TinyInt,  scoreVal)
      .input('note',  sql.NVarChar, note || null)
      .query(`
        UPDATE CrossDeptWorkflows
        SET requestStatus    = 'PENDING_ADMIN_REVIEW',
            reviewScore      = @score,
            reviewNote       = @note,
            sourceReviewedAt = SYSDATETIME(),
            updatedAt        = SYSDATETIME()
        WHERE id = @id
      `);
    await pool.request().input('id', sql.Int, cdw.workItemId).input('uid', sql.Int, userId)
      .query(`UPDATE WorkItems SET status = 'WAITING_REVIEW', updatedAt = SYSDATETIME(), updatedBy = @uid WHERE id = @id`);
    await _logHistory(pool, cdw.workItemId, userId, 'STATUS_CHANGED',
      'PENDING_SOURCE_REVIEW', 'PENDING_ADMIN_REVIEW',
      `Nghiệm thu xong${scoreVal ? ` (${scoreVal}/5⭐)` : ''} — chờ admin duyệt cuối`);

    // Notify admins
    const scoreText = scoreVal ? ` (${scoreVal}/5⭐)` : '';
    await _notifyAdmins(pool, 'Yêu cầu liên phòng chờ duyệt cuối',
      `"${cdw.title}" giữa ${cdw.sourceDeptName} → ${cdw.targetDeptName} đã được nghiệm thu${scoreText}, cần ký duyệt`);
    if (cdw.targetLeaderId) {
      await _notify(pool, cdw.targetLeaderId, 'Yêu cầu đang chờ admin ký duyệt cuối',
        `"${cdw.title}" đã được phòng ${cdw.sourceDeptName} nghiệm thu, chờ admin xác nhận`);
    }
    return { ok: true };
  }

  /**
   * Admin final sign-off → COMPLETED
   */
  async function adminComplete(cdwId, userId, note) {
    const pool = await getPool();
    const cdw = await _getWorkflow(pool, cdwId);
    if (!cdw) return { notFound: true };
    if (cdw.requestStatus !== 'PENDING_ADMIN_REVIEW') return { badStatus: true };

    await pool.request()
      .input('id',   sql.Int,      cdwId)
      .input('uid',  sql.Int,      userId)
      .input('note', sql.NVarChar, note || null)
      .query(`
        UPDATE CrossDeptWorkflows
        SET requestStatus   = 'COMPLETED',
            adminReviewedAt = SYSDATETIME(),
            adminNote       = @note,
            updatedAt       = SYSDATETIME()
        WHERE id = @id
      `);
    await pool.request()
      .input('id',    sql.Int,      cdw.workItemId)
      .input('uid',   sql.Int,      userId)
      .input('score', sql.TinyInt,  cdw.reviewScore || null)
      .input('note',  sql.NVarChar, note || null)
      .query(`
        UPDATE WorkItems
        SET status = 'COMPLETED', completedAt = SYSDATETIME(),
            reviewScore = @score, reviewNote = @note,
            progress = 100, updatedAt = SYSDATETIME(), updatedBy = @uid
        WHERE id = @id
      `);
    await _logHistory(pool, cdw.workItemId, userId, 'STATUS_CHANGED',
      'PENDING_ADMIN_REVIEW', 'COMPLETED', note || 'Admin đã ký duyệt hoàn tất');

    await _notify(pool, cdw.requestingLeaderId, 'Yêu cầu liên phòng hoàn tất',
      `"${cdw.title}" đã được admin xác nhận hoàn tất`);
    if (cdw.targetLeaderId) {
      await _notify(pool, cdw.targetLeaderId, 'Yêu cầu liên phòng hoàn tất',
        `"${cdw.title}" giữa ${cdw.sourceDeptName} → ${cdw.targetDeptName} đã được đóng`);
    }
    if (cdw.assignedEmployeeId) {
      await _notify(pool, cdw.assignedEmployeeId, 'Công việc liên phòng hoàn tất',
        `"${cdw.title}" đã được ghi nhận hoàn thành`);
    }
    return { ok: true };
  }

  /**
   * Admin force-escalate stuck request (can push from any non-terminal status to next step)
   */
  async function escalate(cdwId, userId) {
    const pool = await getPool();
    const cdw = await _getWorkflow(pool, cdwId);
    if (!cdw) return { notFound: true };
    if (TERMINAL.includes(cdw.requestStatus)) return { terminal: true };

    const escalationMap = {
      PENDING_SOURCE_APPROVAL: 'PENDING_TARGET_ACCEPT',
      PENDING_TARGET_ACCEPT:   'IN_PROGRESS',
    };
    const nextStatus = escalationMap[cdw.requestStatus];
    if (!nextStatus) return { badStatus: true };

    await pool.request().input('id', sql.Int, cdwId).input('uid', sql.Int, userId)
      .query(`UPDATE CrossDeptWorkflows SET requestStatus = '${nextStatus}', updatedAt = SYSDATETIME() WHERE id = @id`);
    await pool.request().input('id', sql.Int, cdw.workItemId).input('uid', sql.Int, userId)
      .query(`UPDATE WorkItems SET status = 'PROCESSING', updatedAt = SYSDATETIME(), updatedBy = @uid WHERE id = @id`);
    await _logHistory(pool, cdw.workItemId, userId, 'ESCALATED',
      cdw.requestStatus, nextStatus, 'Admin đã leo thang yêu cầu bị tắc');

    await _notify(pool, cdw.requestingLeaderId, 'Yêu cầu được leo thang',
      `Admin đã xử lý yêu cầu "${cdw.title}" bị tắc — trạng thái mới: ${nextStatus}`);
    if (cdw.targetLeaderId) {
      await _notify(pool, cdw.targetLeaderId, 'Yêu cầu liên phòng cần xử lý',
        `Admin đã leo thang yêu cầu "${cdw.title}" — vui lòng xử lý ngay`);
    } else {
      await _notifyDeptLeaders(pool, cdw.targetDeptId, 'Yêu cầu liên phòng cần xử lý khẩn',
        `Admin đã leo thang yêu cầu "${cdw.title}" từ phòng ${cdw.sourceDeptName}`);
    }
    return { ok: true, nextStatus };
  }

  async function rejectRequest(cdwId, userId, role, note) {
    const pool = await getPool();
    const cdw = await _getWorkflow(pool, cdwId);
    if (!cdw) return { notFound: true };
    if (cdw.requestStatus !== 'PENDING_TARGET_ACCEPT') return { badStatus: true };

    if (role !== 'admin') {
      const myDeptId = await _getMyDeptId(pool, userId);
      if (cdw.targetDeptId !== myDeptId) return { forbidden: true };
    }

    await pool.request().input('id', sql.Int, cdwId)
      .query(`UPDATE CrossDeptWorkflows SET requestStatus = 'REJECTED', updatedAt = SYSDATETIME() WHERE id = @id`);
    await pool.request().input('id', sql.Int, cdw.workItemId).input('uid', sql.Int, userId)
      .query(`UPDATE WorkItems SET status = 'CANCELLED', updatedAt = SYSDATETIME(), updatedBy = @uid WHERE id = @id`);
    await _logHistory(pool, cdw.workItemId, userId, 'STATUS_CHANGED',
      'PENDING_TARGET_ACCEPT', 'REJECTED', note || 'Phòng đích từ chối yêu cầu');

    await _notify(pool, cdw.requestingLeaderId, 'Yêu cầu liên phòng bị từ chối',
      `Phòng ${cdw.targetDeptName} đã từ chối "${cdw.title}"${note ? ': ' + note : ''}`);
    if (cdw.itemCreatedBy && cdw.itemCreatedBy !== cdw.requestingLeaderId) {
      await _notify(pool, cdw.itemCreatedBy, 'Yêu cầu liên phòng bị từ chối',
        `Phòng ${cdw.targetDeptName} đã từ chối "${cdw.title}"${note ? ': ' + note : ''}`);
    }
    return { ok: true };
  }

  async function cancelRequest(cdwId, userId, role, note) {
    const pool = await getPool();
    const cdw = await _getWorkflow(pool, cdwId);
    if (!cdw) return { notFound: true };
    if (TERMINAL.includes(cdw.requestStatus)) return { terminal: true };

    if (role !== 'admin') {
      const myDeptId = await _getMyDeptId(pool, userId);
      const isSource  = cdw.sourceDeptId === myDeptId;
      const isCreator = cdw.itemCreatedBy === userId;
      if (!isSource && !isCreator) return { forbidden: true };
      if (['IN_PROGRESS','PENDING_SOURCE_REVIEW','PENDING_ADMIN_REVIEW'].includes(cdw.requestStatus)) {
        return { inProgress: true };
      }
    }

    await pool.request().input('id', sql.Int, cdwId)
      .query(`UPDATE CrossDeptWorkflows SET requestStatus = 'CANCELLED', updatedAt = SYSDATETIME() WHERE id = @id`);
    await pool.request().input('id', sql.Int, cdw.workItemId).input('uid', sql.Int, userId)
      .query(`UPDATE WorkItems SET status = 'CANCELLED', updatedAt = SYSDATETIME(), updatedBy = @uid WHERE id = @id`);
    await _logHistory(pool, cdw.workItemId, userId, 'STATUS_CHANGED',
      cdw.requestStatus, 'CANCELLED', note || 'Hủy yêu cầu liên phòng');

    if (cdw.targetLeaderId) {
      await _notify(pool, cdw.targetLeaderId, 'Yêu cầu liên phòng bị hủy',
        `Phòng ${cdw.sourceDeptName} đã hủy yêu cầu "${cdw.title}"`);
    }
    if (cdw.assignedEmployeeId) {
      await _notify(pool, cdw.assignedEmployeeId, 'Yêu cầu liên phòng bị hủy',
        `Yêu cầu "${cdw.title}" bạn đang xử lý đã bị hủy`);
    }
    return { ok: true };
  }

  return {
    listRequests, createRequest, getRequest,
    approveRequest, acceptRequest, assignEmployee,
    confirmRequest, reviewRequest, adminComplete, escalate,
    rejectRequest, cancelRequest,
  };
};
