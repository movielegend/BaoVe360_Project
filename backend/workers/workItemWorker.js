'use strict';
const logger = require('../utils/logger');

/**
 * Work Item Background Worker — Phase 5
 *
 * Runs every 5 minutes:
 *  1. SLA breach detection  — mark slaBreached=1 + notify
 *  2. Deadline reminders    — DEADLINE_2H, DEADLINE_1H, OVERDUE
 *  3. Unaccepted 24h alert  — tasks stuck in NEW >24h
 *  4. KPI snapshot          — daily aggregate (once per calendar day)
 */

const INTERVAL_MS      = 5 * 60 * 1000;  // 5 minutes
const STARTUP_DELAY_MS = 30 * 1000;       // 30s warm-up

module.exports = function startWorkItemWorker({ sql, getPool, broadcastNotification, emitToUser, emitToAdmins }) {

  // ── Helper: insert a Notification + emit via socket ───────────

  async function sendNotif(pool, toUserId, title, message, type = 'task') {
    try {
      const r = await pool.request()
        .input('uid',   sql.Int,      toUserId)
        .input('title', sql.NVarChar, title)
        .input('msg',   sql.NVarChar, message)
        .input('type',  sql.NVarChar, type)
        .query(`
          INSERT INTO Notifications (userId, title, message, type, isRead, createdAt)
          OUTPUT INSERTED.*
          VALUES (@uid, @title, @msg, @type, 0, SYSDATETIME())
        `);
      broadcastNotification(r.recordset[0]);
    } catch (e) {
      logger.warn({ tag: '[WORKER]', msg: 'sendNotif error', err: e });
    }
  }

  // ── Helper: check if reminder was already sent ────────────────

  async function alreadySent(pool, workItemId, reminderType, sentToUserId) {
    const r = await pool.request()
      .input('wid',  sql.Int,      workItemId)
      .input('type', sql.NVarChar, reminderType)
      .input('uid',  sql.Int,      sentToUserId)
      .query(`
        SELECT TOP 1 id FROM WorkItemReminders
        WHERE workItemId = @wid AND reminderType = @type AND sentToUserId = @uid
      `);
    return r.recordset.length > 0;
  }

  async function logReminder(pool, workItemId, reminderType, sentToUserId) {
    try {
      await pool.request()
        .input('wid',  sql.Int,      workItemId)
        .input('type', sql.NVarChar, reminderType)
        .input('uid',  sql.Int,      sentToUserId)
        .query(`INSERT INTO WorkItemReminders (workItemId, reminderType, sentToUserId) VALUES (@wid, @type, @uid)`);
    } catch (_) {}
  }

  // ── 1. SLA Breach Detection ───────────────────────────────────

  async function runSLABreachCheck() {
    try {
      const pool = await getPool();

      // Find items where slaDeadline has passed but not yet marked breached
      const result = await pool.request().query(`
        SELECT
          wi.id, wi.itemCode, wi.title, wi.priority,
          wi.assignedTo, wi.createdBy, wi.departmentId,
          wi.slaDeadline, wi.deadline,
          assignee.fullName AS assigneeName,
          dept.name AS deptName
        FROM WorkItems wi
        LEFT JOIN Users       assignee ON wi.assignedTo   = assignee.id
        LEFT JOIN Departments dept     ON wi.departmentId = dept.id
        WHERE
          wi.isDeleted = 0
          AND wi.slaBreached = 0
          AND wi.slaDeadline IS NOT NULL
          AND wi.slaDeadline < SYSDATETIME()
          AND wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED')
      `);

      for (const wi of result.recordset) {
        // Mark breached
        await pool.request()
          .input('id', sql.Int, wi.id)
          .query(`UPDATE WorkItems SET slaBreached = 1, updatedAt = SYSDATETIME() WHERE id = @id`);

        // Log to history
        try {
          await pool.request()
            .input('wid', sql.Int, wi.id)
            .input('act', sql.NVarChar, 'SLA_BREACHED')
            .query(`INSERT INTO WorkItemHistory (workItemId, action) VALUES (@wid, @act)`);
        } catch (_) {}

        const msg = `[${wi.itemCode}] "${wi.title}" đã vượt ngưỡng SLA (${wi.priority}). Cần xử lý ngay!`;

        // Notify assignee
        if (wi.assignedTo) {
          await sendNotif(pool, wi.assignedTo, 'Vi phạm SLA', msg, 'sla');
        }

        // Notify admins via socket broadcast
        emitToAdmins('work:sla_breach', {
          workItemId: wi.id, itemCode: wi.itemCode, title: wi.title,
          priority: wi.priority, deptName: wi.deptName,
        });

        logger.info({ tag: '[WORKER]', msg: 'SLA breach', itemCode: wi.itemCode });
      }
    } catch (e) {
      logger.error({ tag: '[WORKER]', msg: 'SLA breach check failed', err: e });
    }
  }

  // ── 2. Deadline Reminders ─────────────────────────────────────

  async function runDeadlineReminders() {
    try {
      const pool = await getPool();

      // Items with deadline within the next 2 hours and not terminal
      const { recordset: upcoming } = await pool.request().query(`
        SELECT
          wi.id, wi.itemCode, wi.title, wi.priority,
          wi.assignedTo, wi.createdBy, wi.deadline,
          DATEDIFF(MINUTE, SYSDATETIME(), wi.deadline) AS minutesLeft
        FROM WorkItems wi
        WHERE
          wi.isDeleted = 0
          AND wi.deadline IS NOT NULL
          AND wi.deadline > SYSDATETIME()
          AND wi.deadline <= DATEADD(HOUR, 2, SYSDATETIME())
          AND wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED','WAITING_REVIEW')
          AND wi.assignedTo IS NOT NULL
      `);

      for (const wi of upcoming) {
        const mins = wi.minutesLeft;
        const reminderType = mins <= 60 ? 'DEADLINE_1H' : 'DEADLINE_2H';
        const uid = wi.assignedTo;

        if (await alreadySent(pool, wi.id, reminderType, uid)) continue;

        const label = mins <= 60 ? '1 giờ' : '2 giờ';
        const msg   = `[${wi.itemCode}] "${wi.title}" còn khoảng ${label} tới deadline!`;
        await sendNotif(pool, uid, `Sắp đến deadline`, msg, 'reminder');
        await logReminder(pool, wi.id, reminderType, uid);
        emitToUser(uid, 'work:deadline_warning', { workItemId: wi.id, minutesLeft: mins });
        logger.info({ tag: '[WORKER]', msg: 'reminder sent', reminderType, itemCode: wi.itemCode, uid });
      }

      // Mark overdue items as OVERDUE in DB (idempotent — only affects non-terminal statuses)
      await pool.request().query(`
        UPDATE WorkItems
        SET status = 'OVERDUE', updatedAt = SYSDATETIME()
        WHERE
          isDeleted = 0
          AND deadline IS NOT NULL
          AND deadline < SYSDATETIME()
          AND status IN ('NEW','ACCEPTED','PROCESSING','PAUSED','REWORK')
      `);

      // Overdue items (deadline passed, not completed) — send notifications
      const { recordset: overdue } = await pool.request().query(`
        SELECT wi.id, wi.itemCode, wi.title, wi.assignedTo, wi.createdBy
        FROM WorkItems wi
        WHERE
          wi.isDeleted = 0
          AND wi.deadline IS NOT NULL
          AND wi.deadline < SYSDATETIME()
          AND wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED','WAITING_REVIEW','DECLINED')
          AND wi.assignedTo IS NOT NULL
      `);

      for (const wi of overdue) {
        const uid = wi.assignedTo;
        if (await alreadySent(pool, wi.id, 'OVERDUE', uid)) continue;

        const msg = `[${wi.itemCode}] "${wi.title}" đã QUÁ HẠN! Cập nhật tiến độ ngay.`;
        await sendNotif(pool, uid, 'Công việc quá hạn', msg, 'overdue');
        await logReminder(pool, wi.id, 'OVERDUE', uid);

        // Also notify the creator (if different)
        if (wi.createdBy && wi.createdBy !== uid) {
          if (!(await alreadySent(pool, wi.id, 'OVERDUE', wi.createdBy))) {
            const msgCreator = `[${wi.itemCode}] "${wi.title}" được giao đã quá hạn.`;
            await sendNotif(pool, wi.createdBy, 'Công việc quá hạn', msgCreator, 'overdue');
            await logReminder(pool, wi.id, 'OVERDUE', wi.createdBy);
          }
        }

        logger.info({ tag: '[WORKER]', msg: 'OVERDUE', itemCode: wi.itemCode });
      }
    } catch (e) {
      logger.error({ tag: '[WORKER]', msg: 'deadline reminders failed', err: e });
    }
  }

  // ── 3. Unaccepted 24h Alert ───────────────────────────────────

  async function runUnacceptedAlert() {
    try {
      const pool = await getPool();

      const { recordset: stale } = await pool.request().query(`
        SELECT wi.id, wi.itemCode, wi.title, wi.assignedTo, wi.createdBy
        FROM WorkItems wi
        WHERE
          wi.isDeleted = 0
          AND wi.status = 'NEW'
          AND wi.assignedTo IS NOT NULL
          AND wi.createdAt < DATEADD(HOUR, -24, SYSDATETIME())
      `);

      for (const wi of stale) {
        const uid = wi.assignedTo;
        if (await alreadySent(pool, wi.id, 'UNACCEPTED_24H', uid)) continue;

        const msg = `[${wi.itemCode}] "${wi.title}" đã được giao 24h nhưng chưa được tiếp nhận.`;
        await sendNotif(pool, uid, 'Cần tiếp nhận công việc', msg, 'reminder');
        await logReminder(pool, wi.id, 'UNACCEPTED_24H', uid);

        // Also notify creator
        if (wi.createdBy && wi.createdBy !== uid) {
          if (!(await alreadySent(pool, wi.id, 'UNACCEPTED_24H', wi.createdBy))) {
            const msgC = `[${wi.itemCode}] "${wi.title}" chưa được tiếp nhận sau 24h.`;
            await sendNotif(pool, wi.createdBy, 'Công việc chưa được tiếp nhận', msgC, 'reminder');
            await logReminder(pool, wi.id, 'UNACCEPTED_24H', wi.createdBy);
          }
        }

        logger.info({ tag: '[WORKER]', msg: 'UNACCEPTED_24H', itemCode: wi.itemCode });
      }
    } catch (e) {
      logger.error({ tag: '[WORKER]', msg: 'unaccepted alert failed', err: e });
    }
  }

  // ── 4. Daily KPI Snapshot ─────────────────────────────────────
  // Runs once per calendar day — inserts/updates WorkUserKPISnapshots

  let lastSnapshotDate = '';

  async function maybeRunKPISnapshot() {
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    if (today === lastSnapshotDate) return;

    try {
      const pool = await getPool();

      // Get all active users
      const users = await pool.request().query(`
        SELECT id, departmentId FROM Users WHERE isDeleted = 0 AND isActive = 1
      `);

      const month = today.slice(0, 7); // YYYY-MM

      for (const u of users.recordset) {
        // Aggregate KPI for this user in current month
        const kpi = await pool.request()
          .input('uid',   sql.Int,       u.id)
          .input('start', sql.DateTime2, new Date(`${month}-01`))
          .query(`
            SELECT
              COUNT(*) AS totalAssigned,
              SUM(CASE WHEN status IN ('COMPLETED','CLOSED') THEN 1 ELSE 0 END) AS totalCompleted,
              SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS totalCancelled,
              SUM(CASE WHEN slaBreached = 1 THEN 1 ELSE 0 END) AS slaBreachCount,
              SUM(extensionCount) AS extensionCount,
              AVG(CASE WHEN reviewScore IS NOT NULL THEN CAST(reviewScore AS FLOAT) ELSE NULL END) AS avgScore,
              SUM(CASE WHEN status NOT IN ('COMPLETED','CLOSED','CANCELLED')
                        AND deadline < SYSDATETIME() THEN 1 ELSE 0 END) AS overdueCount
            FROM WorkItems
            WHERE assignedTo = @uid AND isDeleted = 0 AND createdAt >= @start
          `);

        const k = kpi.recordset[0];
        const total     = k.totalAssigned || 0;
        const completed = k.totalCompleted || 0;
        const rate      = total > 0 ? Math.round((completed / total) * 100) : 0;

        // UPSERT into WorkUserKPISnapshots (created in v2.3 migration)
        await pool.request()
          .input('uid',         sql.Int,         u.id)
          .input('deptId',      sql.Int,         u.departmentId || null)
          .input('month',       sql.NVarChar,    month)
          .input('total',       sql.Int,         total)
          .input('completed',   sql.Int,         completed)
          .input('cancelled',   sql.Int,         k.totalCancelled || 0)
          .input('overdue',     sql.Int,         k.overdueCount || 0)
          .input('slaBreach',   sql.Int,         k.slaBreachCount || 0)
          .input('extensions',  sql.Int,         k.extensionCount || 0)
          .input('avgScore',    sql.Decimal(4,2), k.avgScore || null)
          .input('rate',        sql.Int,         rate)
          .query(`
            MERGE WorkUserKPISnapshots AS target
            USING (SELECT @uid AS userId, @month AS month) AS source
              ON target.userId = source.userId AND target.month = source.month
            WHEN MATCHED THEN
              UPDATE SET
                totalAssigned  = @total,
                totalCompleted = @completed,
                totalCancelled = @cancelled,
                overdueCount   = @overdue,
                slaBreachCount = @slaBreach,
                extensionCount = @extensions,
                avgReviewScore = @avgScore,
                completionRate = @rate,
                snapshotDate   = SYSDATETIME()
            WHEN NOT MATCHED THEN
              INSERT (userId, departmentId, month, totalAssigned, totalCompleted, totalCancelled,
                      overdueCount, slaBreachCount, extensionCount, avgReviewScore, completionRate)
              VALUES (@uid, @deptId, @month, @total, @completed, @cancelled,
                      @overdue, @slaBreach, @extensions, @avgScore, @rate);
          `);
      }

      lastSnapshotDate = today;
      logger.info({ tag: '[WORKER]', msg: 'KPI snapshot done', date: today, userCount: users.recordset.length });
    } catch (e) {
      logger.error({ tag: '[WORKER]', msg: 'KPI snapshot failed', err: e });
    }
  }

  // ── 5. Cross-dept SLA Escalation ─────────────────────────────
  // • PENDING_SOURCE_APPROVAL > 2h  → nhắc leader phòng nguồn
  // • PENDING_TARGET_ACCEPT   > 4h  → nhắc leader phòng đích + cảnh báo admin
  // • PENDING_ADMIN_REVIEW    > 8h  → nhắc admin

  async function runCrossDeptEscalation() {
    try {
      const pool = await getPool();

      // ── Source not approved after 2h ─────────────────────────
      const staleSource = await pool.request().query(`
        SELECT cdw.id, cdw.workItemId, cdw.sourceDeptId, wi.title,
               cdw.requestingLeaderId, wi.itemCode
        FROM CrossDeptWorkflows cdw
        JOIN WorkItems wi ON cdw.workItemId = wi.id
        WHERE cdw.requestStatus = 'PENDING_SOURCE_APPROVAL'
          AND wi.isDeleted = 0
          AND cdw.createdAt < DATEADD(HOUR, -2, SYSDATETIME())
      `);
      for (const r of staleSource.recordset) {
        if (await alreadySent(pool, r.workItemId, 'CDW_SOURCE_STALE', r.requestingLeaderId)) continue;
        const leaders = await pool.request().input('deptId', sql.Int, r.sourceDeptId)
          .query(`SELECT id FROM Users WHERE departmentId = @deptId AND role = 'leader' AND isDeleted = 0 AND isActive = 1`);
        for (const u of leaders.recordset) {
          await sendNotif(pool, u.id,
            'Yêu cầu liên phòng chờ duyệt quá 2 giờ',
            `[${r.itemCode}] "${r.title}" vẫn chưa được duyệt gửi đi`, 'reminder');
        }
        await logReminder(pool, r.workItemId, 'CDW_SOURCE_STALE', r.requestingLeaderId);
        logger.info({ tag: '[WORKER]', msg: 'CDW_SOURCE_STALE', itemCode: r.itemCode });
      }

      // ── Target not accepted after 4h → warn admin too ────────
      const staleTarget = await pool.request().query(`
        SELECT cdw.id, cdw.workItemId, cdw.targetDeptId, cdw.requestingLeaderId,
               cdw.targetLeaderId, wi.title, wi.itemCode,
               sdept.name AS sourceDeptName, tdept.name AS targetDeptName
        FROM CrossDeptWorkflows cdw
        JOIN WorkItems wi ON cdw.workItemId = wi.id
        LEFT JOIN Departments sdept ON cdw.sourceDeptId = sdept.id
        LEFT JOIN Departments tdept ON cdw.targetDeptId = tdept.id
        WHERE cdw.requestStatus = 'PENDING_TARGET_ACCEPT'
          AND wi.isDeleted = 0
          AND cdw.sourceApprovedAt IS NOT NULL
          AND cdw.sourceApprovedAt < DATEADD(HOUR, -4, SYSDATETIME())
      `);
      for (const r of staleTarget.recordset) {
        if (await alreadySent(pool, r.workItemId, 'CDW_TARGET_STALE', r.requestingLeaderId)) continue;
        // Remind target leaders
        const leaders = await pool.request().input('deptId', sql.Int, r.targetDeptId)
          .query(`SELECT id FROM Users WHERE departmentId = @deptId AND role = 'leader' AND isDeleted = 0 AND isActive = 1`);
        for (const u of leaders.recordset) {
          await sendNotif(pool, u.id,
            'Yêu cầu liên phòng chờ tiếp nhận quá 4 giờ',
            `[${r.itemCode}] "${r.title}" từ phòng ${r.sourceDeptName} vẫn chưa được tiếp nhận`, 'overdue');
        }
        // Also notify admins
        const admins = await pool.request()
          .query(`SELECT id FROM Users WHERE role = 'admin' AND isDeleted = 0 AND isActive = 1`);
        for (const u of admins.recordset) {
          await sendNotif(pool, u.id,
            'Cảnh báo: yêu cầu liên phòng tắc nghẽn',
            `[${r.itemCode}] "${r.title}" (${r.sourceDeptName} → ${r.targetDeptName}) chờ tiếp nhận hơn 4 giờ`, 'overdue');
        }
        await logReminder(pool, r.workItemId, 'CDW_TARGET_STALE', r.requestingLeaderId);
        logger.info({ tag: '[WORKER]', msg: 'CDW_TARGET_STALE', itemCode: r.itemCode });
      }

      // ── Admin not reviewed after 8h ────────────────────────
      const staleAdmin = await pool.request().query(`
        SELECT cdw.workItemId, wi.title, wi.itemCode,
               sdept.name AS sourceDeptName, tdept.name AS targetDeptName
        FROM CrossDeptWorkflows cdw
        JOIN WorkItems wi ON cdw.workItemId = wi.id
        LEFT JOIN Departments sdept ON cdw.sourceDeptId = sdept.id
        LEFT JOIN Departments tdept ON cdw.targetDeptId = tdept.id
        WHERE cdw.requestStatus = 'PENDING_ADMIN_REVIEW'
          AND wi.isDeleted = 0
          AND cdw.sourceReviewedAt IS NOT NULL
          AND cdw.sourceReviewedAt < DATEADD(HOUR, -8, SYSDATETIME())
      `);
      for (const r of staleAdmin.recordset) {
        const admins = await pool.request()
          .query(`SELECT id FROM Users WHERE role = 'admin' AND isDeleted = 0 AND isActive = 1`);
        for (const u of admins.recordset) {
          if (await alreadySent(pool, r.workItemId, 'CDW_ADMIN_STALE', u.id)) continue;
          await sendNotif(pool, u.id,
            'Yêu cầu liên phòng chờ ký duyệt cuối quá 8 giờ',
            `[${r.itemCode}] "${r.title}" (${r.sourceDeptName} → ${r.targetDeptName}) cần ký duyệt ngay`, 'overdue');
          await logReminder(pool, r.workItemId, 'CDW_ADMIN_STALE', u.id);
        }
        logger.info({ tag: '[WORKER]', msg: 'CDW_ADMIN_STALE', itemCode: r.itemCode });
      }
    } catch (e) {
      logger.error({ tag: '[WORKER]', msg: 'cross-dept escalation failed', err: e });
    }
  }

  // ── Runner ────────────────────────────────────────────────────

  async function runAll() {
    logger.info({ tag: '[WORKER]', msg: 'running work item checks' });
    await runSLABreachCheck();
    await runDeadlineReminders();
    await runUnacceptedAlert();
    await maybeRunKPISnapshot();
    await runCrossDeptEscalation();
  }

  // Startup: delay 30s to let DB pool warm up, then run every 5 min
  setTimeout(() => {
    runAll();
    setInterval(runAll, INTERVAL_MS);
  }, STARTUP_DELAY_MS);

  logger.info({ tag: '[WORKER]', msg: 'work item worker scheduled', intervalMs: INTERVAL_MS, startupDelayMs: STARTUP_DELAY_MS });
};
