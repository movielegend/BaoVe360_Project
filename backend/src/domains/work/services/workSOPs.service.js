'use strict';

module.exports = function createWorkSOPsService({ getPool, sql }) {

  async function getSOP(workItemId) {
    const pool = await getPool();
    const wiRes = await pool.request().input('id', sql.Int, workItemId)
      .query(`SELECT id FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!wiRes.recordset[0]) return { notFound: true };

    const result = await pool.request().input('wid', sql.Int, workItemId).query(`
      SELECT s.id, s.workItemId, s.title, s.content, s.version,
        s.createdAt, s.updatedAt,
        creator.fullName AS createdByName,
        updater.fullName AS updatedByName
      FROM WorkItemSOPs s
      LEFT JOIN Users creator ON s.createdBy = creator.id
      LEFT JOIN Users updater ON s.updatedBy = updater.id
      WHERE s.workItemId = @wid AND s.isActive = 1
      ORDER BY s.version DESC
    `);
    return { ok: true, sop: result.recordset[0] || null };
  }

  async function createSOP(workItemId, title, content, userId) {
    const pool = await getPool();
    const wiRes = await pool.request().input('id', sql.Int, workItemId)
      .query(`SELECT id, createdBy, departmentId FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!wiRes.recordset[0]) return { notFound: true };

    const existing = await pool.request().input('wid', sql.Int, workItemId)
      .query(`SELECT id FROM WorkItemSOPs WHERE workItemId = @wid AND isActive = 1`);
    if (existing.recordset[0]) return { alreadyExists: true };

    const result = await pool.request()
      .input('wid',       sql.Int,      workItemId)
      .input('title',     sql.NVarChar, title.trim())
      .input('content',   sql.NVarChar, content.trim())
      .input('createdBy', sql.Int,      userId)
      .query(`
        INSERT INTO WorkItemSOPs (workItemId, title, content, version, isActive, createdBy)
        OUTPUT INSERTED.id, INSERTED.workItemId, INSERTED.title, INSERTED.content, INSERTED.version, INSERTED.createdAt
        VALUES (@wid, @title, @content, 1, 1, @createdBy)
      `);

    try {
      await pool.request()
        .input('wid',    sql.Int,      workItemId)
        .input('uid',    sql.Int,      userId)
        .input('action', sql.NVarChar, 'SOP_CREATED')
        .input('toVal',  sql.NVarChar, title.trim())
        .query(`INSERT INTO WorkItemHistory (workItemId, userId, action, toValue) VALUES (@wid, @uid, @action, @toVal)`);
    } catch (_) {}

    return { ok: true, sop: result.recordset[0] };
  }

  async function updateSOP(workItemId, title, content, userId) {
    const pool = await getPool();
    const existRes = await pool.request().input('wid', sql.Int, workItemId)
      .query(`SELECT id, title, content, version FROM WorkItemSOPs WHERE workItemId = @wid AND isActive = 1`);
    const current = existRes.recordset[0];
    if (!current) return { notFound: true };

    const newTitle   = title?.trim()   || current.title;
    const newContent = content?.trim() || current.content;
    const newVersion = current.version + 1;

    await pool.request().input('id', sql.Int, current.id)
      .query(`UPDATE WorkItemSOPs SET isActive = 0, updatedAt = SYSDATETIME() WHERE id = @id`);

    const result = await pool.request()
      .input('wid',       sql.Int,      workItemId)
      .input('title',     sql.NVarChar, newTitle)
      .input('content',   sql.NVarChar, newContent)
      .input('version',   sql.Int,      newVersion)
      .input('createdBy', sql.Int,      userId)
      .query(`
        INSERT INTO WorkItemSOPs (workItemId, title, content, version, isActive, createdBy)
        OUTPUT INSERTED.id, INSERTED.workItemId, INSERTED.title, INSERTED.content, INSERTED.version, INSERTED.createdAt
        VALUES (@wid, @title, @content, @version, 1, @createdBy)
      `);

    try {
      await pool.request()
        .input('wid',      sql.Int,      workItemId)
        .input('uid',      sql.Int,      userId)
        .input('action',   sql.NVarChar, 'SOP_UPDATED')
        .input('fromVal',  sql.NVarChar, `v${current.version}`)
        .input('toVal',    sql.NVarChar, `v${newVersion}`)
        .query(`INSERT INTO WorkItemHistory (workItemId, userId, action, fromValue, toValue) VALUES (@wid, @uid, @action, @fromVal, @toVal)`);
    } catch (_) {}

    return { ok: true, sop: result.recordset[0], newVersion };
  }

  async function deleteSOP(workItemId) {
    const pool = await getPool();
    const existRes = await pool.request().input('wid', sql.Int, workItemId)
      .query(`SELECT id FROM WorkItemSOPs WHERE workItemId = @wid AND isActive = 1`);
    if (!existRes.recordset[0]) return { notFound: true };
    await pool.request().input('wid', sql.Int, workItemId)
      .query(`UPDATE WorkItemSOPs SET isActive = 0, updatedAt = SYSDATETIME() WHERE workItemId = @wid AND isActive = 1`);
    return { ok: true };
  }

  return { getSOP, createSOP, updateSOP, deleteSOP };
};
