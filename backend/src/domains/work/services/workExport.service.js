'use strict';

module.exports = function createWorkExportService({ getPool, sql }) {

  async function _getMyDeptId(pool, userId) {
    const r = await pool.request().input('uid', sql.Int, userId)
      .query('SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0');
    return r.recordset[0]?.departmentId || null;
  }

  async function kpiData(userId, role, monthStr) {
    const pool = await getPool();
    const [yr, mo] = monthStr.split('-').map(Number);
    if (!yr || !mo) return { badMonth: true };

    const startDate = new Date(yr, mo - 1, 1);
    const endDate   = new Date(yr, mo, 0, 23, 59, 59);

    let deptWhere = '';
    let deptId_scope = null;
    if (role === 'leader') {
      deptId_scope = await _getMyDeptId(pool, userId);
      if (deptId_scope) deptWhere = 'AND wi.departmentId = @deptId';
    }

    const baseReq = () => {
      const r = pool.request().input('start', sql.DateTime2, startDate).input('end', sql.DateTime2, endDate);
      if (deptId_scope) r.input('deptId', sql.Int, deptId_scope);
      return r;
    };

    const [deptRows, empRows, slaRows] = await Promise.all([
      baseReq().query(`
        SELECT d.name AS deptName, COUNT(*) AS total,
          SUM(CASE WHEN wi.status IN ('COMPLETED','CLOSED') THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED') AND wi.deadline < SYSDATETIME() THEN 1 ELSE 0 END) AS overdue,
          SUM(CASE WHEN wi.slaBreached = 1 THEN 1 ELSE 0 END) AS slaBreached,
          SUM(CASE WHEN wi.status = 'REWORK' THEN 1 ELSE 0 END) AS rework,
          CAST(AVG(CASE WHEN wi.reviewScore IS NOT NULL THEN CAST(wi.reviewScore AS FLOAT) ELSE NULL END) AS DECIMAL(3,1)) AS avgScore
        FROM WorkItems wi JOIN Departments d ON wi.departmentId = d.id
        WHERE wi.isDeleted = 0 AND wi.createdAt >= @start AND wi.createdAt <= @end ${deptWhere}
        GROUP BY d.id, d.name ORDER BY completed DESC
      `),
      baseReq().query(`
        SELECT u.userCode, u.fullName, d.name AS deptName, COUNT(*) AS total,
          SUM(CASE WHEN wi.status IN ('COMPLETED','CLOSED') THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN wi.status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled,
          SUM(CASE WHEN wi.status NOT IN ('COMPLETED','CLOSED','CANCELLED') AND wi.deadline < SYSDATETIME() THEN 1 ELSE 0 END) AS overdue,
          SUM(CASE WHEN wi.slaBreached = 1 THEN 1 ELSE 0 END) AS slaBreached,
          SUM(CAST(wi.extensionCount AS INT)) AS extensionCount,
          CAST(AVG(CASE WHEN wi.reviewScore IS NOT NULL THEN CAST(wi.reviewScore AS FLOAT) ELSE NULL END) AS DECIMAL(3,1)) AS avgScore
        FROM WorkItems wi JOIN Users u ON wi.assignedTo = u.id LEFT JOIN Departments d ON wi.departmentId = d.id
        WHERE wi.isDeleted = 0 AND wi.createdAt >= @start AND wi.createdAt <= @end ${deptWhere} AND wi.assignedTo IS NOT NULL
        GROUP BY u.id, u.userCode, u.fullName, d.name ORDER BY completed DESC
      `),
      baseReq().query(`
        SELECT wi.itemCode, wi.title, wi.priority, wi.itemType, wi.status,
          d.name AS deptName, u.fullName AS assignedToName,
          CONVERT(NVARCHAR(16), wi.slaDeadline, 120) AS slaDeadline,
          CONVERT(NVARCHAR(16), wi.createdAt, 120) AS createdAt
        FROM WorkItems wi LEFT JOIN Departments d ON wi.departmentId = d.id LEFT JOIN Users u ON wi.assignedTo = u.id
        WHERE wi.isDeleted = 0 AND wi.slaBreached = 1 AND wi.createdAt >= @start AND wi.createdAt <= @end ${deptWhere}
        ORDER BY wi.slaDeadline ASC
      `),
    ]);

    return { ok: true, deptRows: deptRows.recordset, empRows: empRows.recordset, slaRows: slaRows.recordset };
  }

  async function itemsData(userId, role, filters) {
    const pool = await getPool();
    let { month, status, type, deptId } = filters;

    if (role === 'leader') {
      deptId = await _getMyDeptId(pool, userId);
    }

    const conditions = ['wi.isDeleted = 0'];
    const params = {};

    if (month) {
      const [yr, mo] = String(month).split('-').map(Number);
      if (yr && mo) {
        conditions.push('wi.createdAt >= @start AND wi.createdAt <= @end');
        params.start = { type: sql.DateTime2, value: new Date(yr, mo - 1, 1) };
        params.end   = { type: sql.DateTime2, value: new Date(yr, mo, 0, 23, 59, 59) };
      }
    }
    if (status && status !== 'ALL') { conditions.push('wi.status = @status'); params.status = { type: sql.NVarChar, value: status }; }
    if (type) { conditions.push('wi.itemType = @type'); params.type = { type: sql.NVarChar, value: type }; }
    if (deptId) { conditions.push('wi.departmentId = @deptId'); params.deptId = { type: sql.Int, value: parseInt(String(deptId)) }; }

    const req2 = pool.request();
    for (const [k, p] of Object.entries(params)) req2.input(k, p.type, p.value);

    const rows = await req2.query(`
      SELECT wi.itemCode, wi.title, wi.itemType, wi.priority, wi.status, wi.progress,
        CONVERT(NVARCHAR(16), wi.deadline, 120) AS deadline,
        CONVERT(NVARCHAR(16), wi.createdAt, 120) AS createdAt,
        CONVERT(NVARCHAR(16), wi.completedAt, 120) AS completedAt,
        wi.slaBreached, wi.reviewScore, wi.extensionCount,
        d.name AS deptName, creator.fullName AS creatorName, assignee.fullName AS assignedToName
      FROM WorkItems wi
      LEFT JOIN Departments d  ON wi.departmentId = d.id
      LEFT JOIN Users creator  ON wi.createdBy    = creator.id
      LEFT JOIN Users assignee ON wi.assignedTo   = assignee.id
      WHERE ${conditions.join(' AND ')} ORDER BY wi.createdAt DESC
    `);

    return { ok: true, rows: rows.recordset };
  }

  return { kpiData, itemsData };
};
