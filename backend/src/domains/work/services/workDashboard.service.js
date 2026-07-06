'use strict';

module.exports = function createWorkDashboardService({ getPool, sql }) {

  async function _getMyDeptId(pool, userId) {
    const r = await pool.request().input('uid', sql.Int, userId)
      .query(`SELECT departmentId FROM Users WHERE id = @uid AND isDeleted = 0`);
    return r.recordset[0]?.departmentId || null;
  }

  function _statusMap(rows) {
    const m = {};
    for (const r of rows) m[r.status] = r.cnt;
    return m;
  }

  async function adminDashboard() {
    const pool = await getPool();
    const [statusRes, typeRes, overdueRes, slaRes, recentRes, pendingReviewRes, deptStatsRes] = await Promise.all([
      pool.request().query(`SELECT status, COUNT(*) AS cnt FROM WorkItems WHERE isDeleted = 0 GROUP BY status`),
      pool.request().query(`SELECT itemType, COUNT(*) AS cnt FROM WorkItems WHERE isDeleted = 0 GROUP BY itemType`),
      pool.request().query(`SELECT COUNT(*) AS cnt FROM WorkItems WHERE isDeleted = 0 AND deadline < SYSDATETIME() AND status NOT IN ('COMPLETED','CLOSED','CANCELLED')`),
      pool.request().query(`SELECT COUNT(*) AS cnt FROM WorkItems WHERE isDeleted = 0 AND slaDeadline IS NOT NULL AND slaDeadline < SYSDATETIME() AND status NOT IN ('COMPLETED','CLOSED','CANCELLED')`),
      pool.request().query(`
        SELECT TOP 8 wi.id, wi.itemCode, wi.itemType, wi.title, wi.priority, wi.status, wi.progress,
          wi.deadline, wi.createdAt,
          assignee.fullName AS assignedToName,
          dept.name AS departmentName, dept.color AS departmentColor
        FROM WorkItems wi
        LEFT JOIN Users assignee ON wi.assignedTo = assignee.id
        LEFT JOIN Departments dept ON wi.departmentId = dept.id
        WHERE wi.isDeleted = 0 ORDER BY wi.createdAt DESC
      `),
      pool.request().query(`
        SELECT TOP 5 wi.id, wi.itemCode, wi.title, wi.priority, wi.deadline,
          assignee.fullName AS assignedToName
        FROM WorkItems wi LEFT JOIN Users assignee ON wi.assignedTo = assignee.id
        WHERE wi.isDeleted = 0 AND wi.status = 'WAITING_REVIEW'
        ORDER BY wi.deadline ASC, wi.createdAt ASC
      `),
      pool.request().query(`
        SELECT d.id, d.name, d.color,
          COUNT(wi.id) AS total,
          SUM(CASE WHEN wi.status IN ('COMPLETED','CLOSED') THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN wi.status IN ('PROCESSING','ACCEPTED','PAUSED') THEN 1 ELSE 0 END) AS inProgress,
          SUM(CASE WHEN wi.deadline IS NOT NULL AND wi.deadline < SYSDATETIME() AND wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED') THEN 1 ELSE 0 END) AS overdueCount
        FROM Departments d LEFT JOIN WorkItems wi ON wi.departmentId = d.id AND wi.isDeleted = 0
        WHERE d.isActive = 1 GROUP BY d.id, d.name, d.color ORDER BY total DESC
      `),
    ]);

    const byStatus = _statusMap(statusRes.recordset);
    const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
    return {
      summary: {
        total, byStatus,
        byType:        Object.fromEntries(typeRes.recordset.map(r => [r.itemType, r.cnt])),
        overdue:       overdueRes.recordset[0]?.cnt || 0,
        slaBreached:   slaRes.recordset[0]?.cnt || 0,
        inProgress:    (byStatus['PROCESSING'] || 0) + (byStatus['ACCEPTED'] || 0),
        completed:     (byStatus['COMPLETED'] || 0) + (byStatus['CLOSED'] || 0),
        pendingReview: byStatus['WAITING_REVIEW'] || 0,
      },
      recentItems:    recentRes.recordset,
      pendingReviews: pendingReviewRes.recordset,
      deptStats:      deptStatsRes.recordset,
    };
  }

  async function leaderDashboard(myId) {
    const pool = await getPool();
    const myDeptId = await _getMyDeptId(pool, myId);

    const [deptStatusRes, myTasksRes, pendingReviewRes, teamRes, overdueRes] = await Promise.all([
      myDeptId ? pool.request().input('deptId', sql.Int, myDeptId).query(`
        SELECT status, COUNT(*) AS cnt FROM WorkItems WHERE isDeleted = 0 AND departmentId = @deptId GROUP BY status
      `) : Promise.resolve({ recordset: [] }),
      pool.request().input('myId', sql.Int, myId).query(`
        SELECT TOP 5 wi.id, wi.itemCode, wi.title, wi.priority, wi.status, wi.progress, wi.deadline
        FROM WorkItems wi WHERE wi.isDeleted = 0 AND wi.assignedTo = @myId AND wi.itemType = 'MANAGEMENT'
          AND wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED')
        ORDER BY CASE wi.priority WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END, wi.deadline ASC
      `),
      pool.request().input('myId', sql.Int, myId).query(`
        SELECT TOP 5 wi.id, wi.itemCode, wi.title, wi.priority, wi.deadline,
          assignee.fullName AS assignedToName
        FROM WorkItems wi LEFT JOIN Users assignee ON wi.assignedTo = assignee.id
        WHERE wi.isDeleted = 0 AND wi.createdBy = @myId AND wi.itemType = 'DEPARTMENT' AND wi.status = 'WAITING_REVIEW'
        ORDER BY wi.deadline ASC
      `),
      myDeptId ? pool.request().input('deptId', sql.Int, myDeptId).query(`
        SELECT u.id, u.fullName, u.userCode,
          COUNT(wi.id) AS totalActive,
          SUM(CASE WHEN wi.status = 'PROCESSING' THEN 1 ELSE 0 END) AS processing,
          SUM(CASE WHEN wi.status = 'REWORK'     THEN 1 ELSE 0 END) AS rework,
          (SELECT COUNT(*) FROM WorkItems wi2 WHERE wi2.assignedTo = u.id AND wi2.isDeleted = 0 AND wi2.status = 'COMPLETED') AS completedTotal
        FROM Users u LEFT JOIN WorkItems wi ON wi.assignedTo = u.id AND wi.isDeleted = 0 AND wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED')
        WHERE u.departmentId = @deptId AND u.role = 'employee' AND u.isDeleted = 0 AND u.isActive = 1
        GROUP BY u.id, u.fullName, u.userCode ORDER BY totalActive DESC
      `) : Promise.resolve({ recordset: [] }),
      myDeptId ? pool.request().input('deptId', sql.Int, myDeptId).query(`
        SELECT COUNT(*) AS cnt FROM WorkItems WHERE isDeleted = 0 AND departmentId = @deptId AND deadline < SYSDATETIME() AND status NOT IN ('COMPLETED','CLOSED','CANCELLED')
      `) : Promise.resolve({ recordset: [{ cnt: 0 }] }),
    ]);

    const byStatus = _statusMap(deptStatusRes.recordset);
    const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
    return {
      summary: {
        total, byStatus,
        inProgress:    (byStatus['PROCESSING'] || 0) + (byStatus['ACCEPTED'] || 0),
        completed:     (byStatus['COMPLETED'] || 0) + (byStatus['CLOSED'] || 0),
        pendingReview: byStatus['WAITING_REVIEW'] || 0,
        overdue:       overdueRes.recordset[0]?.cnt || 0,
      },
      myManagementTasks: myTasksRes.recordset,
      pendingReviews:    pendingReviewRes.recordset,
      teamWorkload:      teamRes.recordset,
    };
  }

  async function employeeDashboard(myId) {
    const pool = await getPool();
    const [statusRes, upcomingRes, recentCompletedRes] = await Promise.all([
      pool.request().input('myId', sql.Int, myId).query(`
        SELECT status, COUNT(*) AS cnt FROM WorkItems WHERE isDeleted = 0 AND assignedTo = @myId GROUP BY status
      `),
      pool.request().input('myId', sql.Int, myId).query(`
        SELECT TOP 5 wi.id, wi.itemCode, wi.title, wi.priority, wi.status, wi.progress, wi.deadline,
          dept.name AS departmentName
        FROM WorkItems wi LEFT JOIN Departments dept ON wi.departmentId = dept.id
        WHERE wi.isDeleted = 0 AND wi.assignedTo = @myId AND wi.deadline IS NOT NULL AND wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED')
        ORDER BY wi.deadline ASC
      `),
      pool.request().input('myId', sql.Int, myId).query(`
        SELECT TOP 3 wi.id, wi.itemCode, wi.title, wi.reviewScore, wi.completedAt
        FROM WorkItems wi WHERE wi.isDeleted = 0 AND wi.assignedTo = @myId AND wi.status IN ('COMPLETED','CLOSED')
        ORDER BY wi.completedAt DESC
      `),
    ]);

    const byStatus = _statusMap(statusRes.recordset);
    const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
    return {
      summary: {
        total, byStatus,
        inProgress: (byStatus['PROCESSING'] || 0) + (byStatus['ACCEPTED'] || 0),
        completed:  (byStatus['COMPLETED'] || 0) + (byStatus['CLOSED'] || 0),
        rework:     byStatus['REWORK'] || 0,
        waiting:    byStatus['WAITING_REVIEW'] || 0,
      },
      upcomingDeadlines: upcomingRes.recordset,
      recentCompleted:   recentCompletedRes.recordset,
    };
  }

  async function kpiDepartments() {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT d.id, d.name AS deptName, d.color AS deptColor,
        COUNT(wi.id) AS total,
        SUM(CASE WHEN wi.status IN ('COMPLETED','CLOSED') THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN wi.status IN ('PROCESSING','ACCEPTED','PAUSED') THEN 1 ELSE 0 END) AS inProgress,
        SUM(CASE WHEN wi.status = 'WAITING_REVIEW' THEN 1 ELSE 0 END) AS pendingReview,
        SUM(CASE WHEN wi.status = 'REWORK' THEN 1 ELSE 0 END) AS rework,
        CAST(CASE WHEN COUNT(wi.id) = 0 THEN 0 ELSE SUM(CASE WHEN wi.status IN ('COMPLETED','CLOSED') THEN 100 ELSE 0 END) / COUNT(wi.id) END AS DECIMAL(5,1)) AS completionRate,
        CAST(AVG(CAST(wi.reviewScore AS FLOAT)) AS DECIMAL(3,1)) AS avgScore,
        SUM(CASE WHEN wi.slaDeadline IS NOT NULL AND wi.slaDeadline < SYSDATETIME() AND wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED') THEN 1 ELSE 0 END) AS slaBreached,
        SUM(CASE WHEN wi.deadline IS NOT NULL AND wi.deadline < SYSDATETIME() AND wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED') THEN 1 ELSE 0 END) AS overdueCount
      FROM Departments d LEFT JOIN WorkItems wi ON wi.departmentId = d.id AND wi.isDeleted = 0
      WHERE d.isActive = 1 GROUP BY d.id, d.name, d.color ORDER BY completionRate DESC, total DESC
    `);
    return result.recordset;
  }

  async function kpiLeaders() {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT u.id, u.fullName AS name, u.userCode,
        dept.name AS deptName, dept.color AS deptColor,
        COUNT(wi.id) AS totalAssigned,
        SUM(CASE WHEN wi.status IN ('COMPLETED','CLOSED') THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN wi.status IN ('PROCESSING','ACCEPTED','PAUSED') THEN 1 ELSE 0 END) AS inProgress,
        CAST(CASE WHEN COUNT(wi.id) = 0 THEN 0 ELSE SUM(CASE WHEN wi.status IN ('COMPLETED','CLOSED') THEN 100 ELSE 0 END) / COUNT(wi.id) END AS DECIMAL(5,1)) AS completionRate,
        CAST(AVG(CAST(wi.reviewScore AS FLOAT)) AS DECIMAL(3,1)) AS avgScore,
        (SELECT COUNT(*) FROM WorkItems wi2 WHERE wi2.createdBy = u.id AND wi2.itemType = 'DEPARTMENT' AND wi2.isDeleted = 0) AS deptTasksCreated
      FROM Users u
      LEFT JOIN Departments dept ON u.departmentId = dept.id
      LEFT JOIN WorkItems wi ON wi.assignedTo = u.id AND wi.itemType = 'MANAGEMENT' AND wi.isDeleted = 0
      WHERE u.role = 'leader' AND u.isDeleted = 0 AND u.isActive = 1
      GROUP BY u.id, u.fullName, u.userCode, dept.name, dept.color
      ORDER BY completionRate DESC, totalAssigned DESC
    `);
    return result.recordset;
  }

  async function kpiEmployees(userId, role) {
    const pool = await getPool();
    let deptFilter = '';
    const r = pool.request();
    if (role === 'leader') {
      const myDeptId = await _getMyDeptId(pool, userId);
      if (myDeptId) { deptFilter = 'AND u.departmentId = @deptId'; r.input('deptId', sql.Int, myDeptId); }
    }
    const result = await r.query(`
      SELECT u.id, u.fullName AS name, u.userCode,
        dept.name AS deptName, dept.color AS deptColor,
        COUNT(wi.id) AS totalAssigned,
        SUM(CASE WHEN wi.status IN ('COMPLETED','CLOSED') THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN wi.status IN ('PROCESSING','ACCEPTED','PAUSED') THEN 1 ELSE 0 END) AS inProgress,
        SUM(CASE WHEN wi.status = 'REWORK' THEN 1 ELSE 0 END) AS rework,
        CAST(CASE WHEN COUNT(wi.id) = 0 THEN 0 ELSE SUM(CASE WHEN wi.status IN ('COMPLETED','CLOSED') THEN 100 ELSE 0 END) / COUNT(wi.id) END AS DECIMAL(5,1)) AS completionRate,
        CAST(AVG(CAST(wi.reviewScore AS FLOAT)) AS DECIMAL(3,1)) AS avgScore
      FROM Users u
      LEFT JOIN Departments dept ON u.departmentId = dept.id
      LEFT JOIN WorkItems wi ON wi.assignedTo = u.id AND wi.itemType = 'DEPARTMENT' AND wi.isDeleted = 0
      WHERE u.role = 'employee' AND u.isDeleted = 0 AND u.isActive = 1 ${deptFilter}
      GROUP BY u.id, u.fullName, u.userCode, dept.name, dept.color
      ORDER BY completionRate DESC, totalAssigned DESC
    `);
    return result.recordset;
  }

  async function kpiUser(targetUid, requesterId, requesterRole) {
    const pool = await getPool();
    if (requesterRole !== 'admin' && requesterId !== targetUid) {
      if (requesterRole === 'leader') {
        const [myDept, theirDept] = await Promise.all([
          _getMyDeptId(pool, requesterId),
          _getMyDeptId(pool, targetUid),
        ]);
        if (myDept !== theirDept) return { forbidden: true };
      } else {
        return { forbidden: true };
      }
    }

    const [userRes, summaryRes, byTypeRes, recentRes] = await Promise.all([
      pool.request().input('uid', sql.Int, targetUid).query(`
        SELECT u.id, u.fullName, u.userCode, u.role, u.phone, dept.name AS deptName, dept.color AS deptColor
        FROM Users u LEFT JOIN Departments dept ON u.departmentId = dept.id
        WHERE u.id = @uid AND u.isDeleted = 0
      `),
      pool.request().input('uid', sql.Int, targetUid).query(`
        SELECT COUNT(*) AS total,
          SUM(CASE WHEN status IN ('COMPLETED','CLOSED') THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN status IN ('PROCESSING','ACCEPTED','PAUSED') THEN 1 ELSE 0 END) AS inProgress,
          SUM(CASE WHEN status = 'WAITING_REVIEW' THEN 1 ELSE 0 END) AS waiting,
          SUM(CASE WHEN status = 'REWORK' THEN 1 ELSE 0 END) AS rework,
          SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled,
          CAST(AVG(CAST(reviewScore AS FLOAT)) AS DECIMAL(3,1)) AS avgScore,
          CAST(CASE WHEN COUNT(*) = 0 THEN 0 ELSE SUM(CASE WHEN status IN ('COMPLETED','CLOSED') THEN 100 ELSE 0 END) / COUNT(*) END AS DECIMAL(5,1)) AS completionRate
        FROM WorkItems WHERE assignedTo = @uid AND isDeleted = 0
      `),
      pool.request().input('uid', sql.Int, targetUid).query(`
        SELECT itemType, COUNT(*) AS cnt, SUM(CASE WHEN status IN ('COMPLETED','CLOSED') THEN 1 ELSE 0 END) AS completed
        FROM WorkItems WHERE assignedTo = @uid AND isDeleted = 0 GROUP BY itemType
      `),
      pool.request().input('uid', sql.Int, targetUid).query(`
        SELECT TOP 5 id, itemCode, title, status, reviewScore, completedAt, deadline
        FROM WorkItems WHERE assignedTo = @uid AND isDeleted = 0 AND status IN ('COMPLETED','CLOSED')
        ORDER BY completedAt DESC
      `),
    ]);

    if (!userRes.recordset[0]) return { notFound: true };
    return {
      ok: true,
      user:            userRes.recordset[0],
      summary:         summaryRes.recordset[0],
      byType:          Object.fromEntries(byTypeRes.recordset.map(r => [r.itemType, { cnt: r.cnt, completed: r.completed }])),
      recentCompleted: recentRes.recordset,
    };
  }

  async function kanban(userId, role, deptId, type, limit) {
    const pool = await getPool();
    const ACTIVE_STATUSES = `'NEW','ACCEPTED','PROCESSING','PAUSED','WAITING_REVIEW','REWORK'`;
    let scopeWhere = '';
    let deptId_scope = null;
    if (role === 'admin') {
      if (deptId) { scopeWhere = 'AND wi.departmentId = @deptId'; deptId_scope = parseInt(deptId); }
    } else if (role === 'leader') {
      deptId_scope = await _getMyDeptId(pool, userId);
      scopeWhere = 'AND wi.departmentId = @deptId';
    } else {
      scopeWhere = 'AND wi.assignedTo = @uid';
    }
    const typeWhere = type ? 'AND wi.itemType = @type' : '';
    const req2 = pool.request().input('uid', sql.Int, userId).input('limit', sql.Int, limit);
    if (deptId_scope) req2.input('deptId', sql.Int, deptId_scope);
    if (type) req2.input('type', sql.NVarChar, type);

    const r = await req2.query(`
      WITH ranked AS (
        SELECT wi.id, wi.itemCode, wi.title, wi.itemType, wi.priority, wi.status,
          wi.progress, wi.deadline, wi.slaBreached, wi.slaDeadline, wi.createdAt, wi.updatedAt,
          assignee.fullName AS assignedToName,
          d.name AS departmentName, d.color AS departmentColor,
          ROW_NUMBER() OVER (PARTITION BY wi.status ORDER BY wi.priority ASC, CASE WHEN wi.deadline IS NULL THEN 1 ELSE 0 END ASC, wi.deadline ASC) AS rn
        FROM WorkItems wi
        LEFT JOIN Users       assignee ON wi.assignedTo   = assignee.id
        LEFT JOIN Departments d        ON wi.departmentId = d.id
        WHERE wi.isDeleted = 0 AND wi.status IN (${ACTIVE_STATUSES}) ${scopeWhere} ${typeWhere}
      )
      SELECT * FROM ranked WHERE rn <= @limit ORDER BY status, rn
    `);

    const COLUMNS = ['NEW','ACCEPTED','PROCESSING','PAUSED','WAITING_REVIEW','REWORK'];
    const columns = {};
    for (const col of COLUMNS) columns[col] = [];
    for (const row of r.recordset) {
      if (columns[row.status]) {
        columns[row.status].push({ ...row, slaBreached: Boolean(row.slaBreached), isOverdue: row.deadline && new Date(row.deadline) < new Date() });
      }
    }
    return { columns };
  }

  async function calendar(userId, role, monthStr) {
    const pool = await getPool();
    const [yr, mo] = monthStr.split('-').map(Number);
    if (!yr || !mo) return { badMonth: true };

    const startDate = new Date(yr, mo - 1, 1);
    const endDate   = new Date(yr, mo, 0, 23, 59, 59);

    let scopeWhere = '';
    let deptId_scope = null;
    if (role === 'leader') {
      deptId_scope = await _getMyDeptId(pool, userId);
      scopeWhere = 'AND wi.departmentId = @deptId';
    } else if (role === 'employee') {
      scopeWhere = 'AND wi.assignedTo = @uid';
    }

    const req2 = pool.request()
      .input('uid',   sql.Int,       userId)
      .input('start', sql.DateTime2, startDate)
      .input('end',   sql.DateTime2, endDate);
    if (deptId_scope) req2.input('deptId', sql.Int, deptId_scope);

    const r = await req2.query(`
      SELECT wi.id, wi.itemCode, wi.title, wi.itemType, wi.priority, wi.status,
        wi.deadline, wi.slaBreached, wi.progress,
        CONVERT(NVARCHAR(10), wi.deadline, 120) AS deadlineDate,
        assignee.fullName AS assignedToName,
        d.name AS departmentName, d.color AS departmentColor
      FROM WorkItems wi
      LEFT JOIN Users       assignee ON wi.assignedTo   = assignee.id
      LEFT JOIN Departments d        ON wi.departmentId = d.id
      WHERE wi.isDeleted = 0 AND wi.deadline IS NOT NULL AND wi.deadline >= @start AND wi.deadline <= @end AND wi.status NOT IN ('CANCELLED') ${scopeWhere}
      ORDER BY wi.deadline ASC
    `);

    const byDate = {};
    for (const row of r.recordset) {
      const key = row.deadlineDate;
      if (!byDate[key]) byDate[key] = [];
      byDate[key].push({
        ...row,
        slaBreached: Boolean(row.slaBreached),
        isOverdue: row.status !== 'COMPLETED' && row.status !== 'CLOSED' && new Date(row.deadline) < new Date(),
      });
    }
    return { ok: true, byDate };
  }

  return { adminDashboard, leaderDashboard, employeeDashboard, kpiDepartments, kpiLeaders, kpiEmployees, kpiUser, kanban, calendar };
};
