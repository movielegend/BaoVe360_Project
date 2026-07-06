'use strict';

const { canAccessWorkItem } = require('./workItemAccess');

module.exports = function createWorkItemsExtrasService({ getPool, sql }) {

  async function _assertItemAccess(pool, itemId, userId, userRole) {
    const r = await pool.request().input('id', sql.Int, itemId)
      .query(`SELECT id, assignedTo, createdBy, departmentId FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    const wi = r.recordset[0];
    if (!wi) return { notFound: true };
    if (!(await canAccessWorkItem(pool, sql, wi, userId, userRole))) return { forbidden: true };
    return { ok: true, wi };
  }

  // CHK-12: giải quyền truy cập từ checklistId → work-item cha (chặn IDOR khi mutate checklist).
  async function _assertChecklistAccess(pool, clId, userId, userRole) {
    const r = await pool.request().input('clId', sql.Int, clId)
      .query(`SELECT wi.id, wi.assignedTo, wi.createdBy, wi.departmentId
              FROM WorkItemChecklists cl
              JOIN WorkItems wi ON cl.workItemId = wi.id AND wi.isDeleted = 0
              WHERE cl.id = @clId`);
    const wi = r.recordset[0];
    if (!wi) return { notFound: true };
    if (!(await canAccessWorkItem(pool, sql, wi, userId, userRole))) return { forbidden: true };
    return { ok: true, wi };
  }

  // CHK-12: giải quyền truy cập từ checklistItemId → work-item cha.
  async function _assertChecklistItemAccess(pool, iid, userId, userRole) {
    const r = await pool.request().input('iid', sql.Int, iid)
      .query(`SELECT wi.id, wi.assignedTo, wi.createdBy, wi.departmentId
              FROM WorkItemChecklistItems ci
              JOIN WorkItemChecklists cl ON ci.checklistId = cl.id
              JOIN WorkItems wi ON cl.workItemId = wi.id AND wi.isDeleted = 0
              WHERE ci.id = @iid`);
    const wi = r.recordset[0];
    if (!wi) return { notFound: true };
    if (!(await canAccessWorkItem(pool, sql, wi, userId, userRole))) return { forbidden: true };
    return { ok: true, wi };
  }

  // ── Comments ────────────────────────────────────────────────────────

  async function getComments(itemId, userId, userRole) {
    const pool = await getPool();
    const access = await _assertItemAccess(pool, itemId, userId, userRole);
    if (access.notFound) return { notFound: true };
    if (access.forbidden) return { forbidden: true };

    const result = await pool.request().input('wid', sql.Int, itemId).query(`
      SELECT c.id, c.workItemId, c.userId, c.parentId,
        c.content, c.isEdited, c.createdAt, c.updatedAt,
        u.fullName AS authorName, u.userCode AS authorCode, u.role AS authorRole,
        (SELECT COUNT(*) FROM WorkItemComments r WHERE r.parentId = c.id AND r.isDeleted = 0) AS replyCount
      FROM WorkItemComments c
      JOIN Users u ON c.userId = u.id
      WHERE c.workItemId = @wid AND c.isDeleted = 0 AND c.parentId IS NULL
      ORDER BY c.createdAt ASC
    `);

    const comments = result.recordset;
    if (comments.length > 0) {
      const ids = comments.map(c => c.id).join(',');
      const replies = await pool.request().query(`
        SELECT c.id, c.workItemId, c.userId, c.parentId,
          c.content, c.isEdited, c.createdAt, c.updatedAt,
          u.fullName AS authorName, u.userCode AS authorCode, u.role AS authorRole
        FROM WorkItemComments c
        JOIN Users u ON c.userId = u.id
        WHERE c.parentId IN (${ids}) AND c.isDeleted = 0
        ORDER BY c.createdAt ASC
      `);
      const replyMap = {};
      for (const r of replies.recordset) {
        if (!replyMap[r.parentId]) replyMap[r.parentId] = [];
        replyMap[r.parentId].push(r);
      }
      for (const c of comments) c.replies = replyMap[c.id] || [];
    }

    return { ok: true, comments };
  }

  async function createComment(itemId, userId, userRole, content, parentId) {
    const pool = await getPool();
    const access = await _assertItemAccess(pool, itemId, userId, userRole);
    if (access.notFound) return { notFound: true };
    if (access.forbidden) return { forbidden: true };

    let pId = null;
    if (parentId) {
      // pChk is intentionally unused (code duplication bug preserved from original)
      const pChk = await pool.request().input('pid', sql.Int, parseInt(parentId))
        .query(`SELECT id FROM WorkItemComments WHERE id = @pid AND workItemId = @wid AND isDeleted = 0`);
      const pChk2 = await pool.request()
        .input('pid', sql.Int, parseInt(parentId))
        .input('wid', sql.Int, itemId)
        .query(`SELECT id FROM WorkItemComments WHERE id = @pid AND workItemId = @wid AND isDeleted = 0`);
      if (pChk2.recordset[0]) pId = parseInt(parentId);
    }

    const r = await pool.request()
      .input('wid',      sql.Int,      itemId)
      .input('uid',      sql.Int,      userId)
      .input('parentId', sql.Int,      pId)
      .input('content',  sql.NVarChar, String(content).trim())
      .query(`
        INSERT INTO WorkItemComments (workItemId, userId, parentId, content)
        OUTPUT INSERTED.*
        VALUES (@wid, @uid, @parentId, @content)
      `);

    const comment = r.recordset[0];
    const userRow = await pool.request().input('uid', sql.Int, userId)
      .query(`SELECT fullName AS authorName, userCode AS authorCode, role AS authorRole FROM Users WHERE id = @uid`);
    const { authorName, authorCode, authorRole } = userRow.recordset[0] || {};
    return { ok: true, comment: { ...comment, authorName, authorCode, authorRole, replies: [] } };
  }

  async function updateComment(itemId, commentId, userId, userRole, content) {
    const pool = await getPool();
    const cur = await pool.request()
      .input('id',  sql.Int, commentId)
      .input('wid', sql.Int, itemId)
      .query(`SELECT id, userId FROM WorkItemComments WHERE id = @id AND workItemId = @wid AND isDeleted = 0`);
    if (!cur.recordset[0]) return { notFound: true };
    if (cur.recordset[0].userId !== userId && userRole !== 'admin') return { forbidden: true };

    await pool.request()
      .input('id',      sql.Int,      commentId)
      .input('content', sql.NVarChar, String(content).trim())
      .query(`UPDATE WorkItemComments SET content = @content, isEdited = 1, updatedAt = SYSDATETIME() WHERE id = @id`);
    return { ok: true };
  }

  async function deleteComment(itemId, commentId, userId, userRole) {
    const pool = await getPool();
    const cur = await pool.request()
      .input('id',  sql.Int, commentId)
      .input('wid', sql.Int, itemId)
      .query(`SELECT id, userId FROM WorkItemComments WHERE id = @id AND workItemId = @wid AND isDeleted = 0`);
    if (!cur.recordset[0]) return { notFound: true };
    if (cur.recordset[0].userId !== userId && userRole !== 'admin') return { forbidden: true };

    await pool.request().input('id', sql.Int, commentId)
      .query(`UPDATE WorkItemComments SET isDeleted = 1, updatedAt = SYSDATETIME() WHERE id = @id OR parentId = @id`);
    return { ok: true };
  }

  // ── Checklists ──────────────────────────────────────────────────────

  async function getChecklists(itemId, userId, userRole) {
    const pool = await getPool();
    const access = await _assertItemAccess(pool, itemId, userId, userRole);
    if (access.notFound) return { notFound: true };
    if (access.forbidden) return { forbidden: true };

    const clRes = await pool.request().input('wid', sql.Int, itemId)
      .query(`SELECT * FROM WorkItemChecklists WHERE workItemId = @wid ORDER BY sortOrder, createdAt`);
    const checklists = clRes.recordset;

    if (checklists.length > 0) {
      const ids = checklists.map(c => c.id).join(',');
      const itemsRes = await pool.request().query(`
        SELECT ci.*, u.fullName AS checkedByName
        FROM WorkItemChecklistItems ci
        LEFT JOIN Users u ON ci.checkedBy = u.id
        WHERE ci.checklistId IN (${ids})
        ORDER BY ci.sortOrder, ci.createdAt
      `);
      const itemMap = {};
      for (const item of itemsRes.recordset) {
        if (!itemMap[item.checklistId]) itemMap[item.checklistId] = [];
        itemMap[item.checklistId].push(item);
      }
      for (const cl of checklists) {
        cl.items = itemMap[cl.id] || [];
        cl.totalItems   = cl.items.length;
        cl.checkedItems = cl.items.filter(i => i.isChecked).length;
      }
    }

    return { ok: true, checklists };
  }

  async function createChecklist(itemId, userId, userRole, title) {
    const pool = await getPool();
    const access = await _assertItemAccess(pool, itemId, userId, userRole);
    if (access.notFound) return { notFound: true };
    if (access.forbidden) return { forbidden: true };

    const countRes = await pool.request().input('wid', sql.Int, itemId)
      .query(`SELECT COUNT(*) AS cnt FROM WorkItemChecklists WHERE workItemId = @wid`);
    const sortOrder = countRes.recordset[0].cnt;

    const r = await pool.request()
      .input('wid',   sql.Int,      itemId)
      .input('title', sql.NVarChar, String(title).trim())
      .input('sort',  sql.Int,      sortOrder)
      .query(`INSERT INTO WorkItemChecklists (workItemId, title, sortOrder) OUTPUT INSERTED.* VALUES (@wid, @title, @sort)`);
    return { ok: true, checklist: { ...r.recordset[0], items: [], totalItems: 0, checkedItems: 0 } };
  }

  async function updateChecklist(clId, userId, userRole, title) {
    const pool = await getPool();
    const access = await _assertChecklistAccess(pool, clId, userId, userRole);
    if (access.notFound) return { notFound: true };
    if (access.forbidden) return { forbidden: true };
    const r = await pool.request()
      .input('id',    sql.Int,      clId)
      .input('title', sql.NVarChar, String(title).trim())
      .query(`UPDATE WorkItemChecklists SET title = @title WHERE id = @id`);
    if (r.rowsAffected[0] === 0) return { notFound: true };
    return { ok: true };
  }

  async function deleteChecklist(clId, userId, userRole) {
    const pool = await getPool();
    const access = await _assertChecklistAccess(pool, clId, userId, userRole);
    if (access.notFound) return { notFound: true };
    if (access.forbidden) return { forbidden: true };
    await pool.request().input('id', sql.Int, clId)
      .query(`DELETE FROM WorkItemChecklistItems WHERE checklistId = @id`);
    await pool.request().input('id', sql.Int, clId)
      .query(`DELETE FROM WorkItemChecklists WHERE id = @id`);
    return { ok: true };
  }

  async function createChecklistItem(itemId, clId, userId, userRole, title) {
    const pool = await getPool();
    const access = await _assertItemAccess(pool, itemId, userId, userRole);
    if (access.notFound) return { notFound: true };
    if (access.forbidden) return { forbidden: true };

    const clChk = await pool.request()
      .input('clId', sql.Int, clId).input('wid', sql.Int, itemId)
      .query(`SELECT id FROM WorkItemChecklists WHERE id = @clId AND workItemId = @wid`);
    if (!clChk.recordset[0]) return { clNotFound: true };

    const countRes = await pool.request().input('clId', sql.Int, clId)
      .query(`SELECT COUNT(*) AS cnt FROM WorkItemChecklistItems WHERE checklistId = @clId`);
    const sortOrder = countRes.recordset[0].cnt;

    const r = await pool.request()
      .input('clId',  sql.Int,      clId)
      .input('title', sql.NVarChar, String(title).trim())
      .input('sort',  sql.Int,      sortOrder)
      .query(`INSERT INTO WorkItemChecklistItems (checklistId, title, sortOrder) OUTPUT INSERTED.* VALUES (@clId, @title, @sort)`);
    return { ok: true, item: r.recordset[0] };
  }

  async function updateChecklistItem(iid, userId, userRole, data) {
    const pool = await getPool();
    const access = await _assertChecklistItemAccess(pool, iid, userId, userRole);
    if (access.notFound) return { notFound: true };
    if (access.forbidden) return { forbidden: true };
    const { isChecked, title } = data;
    const sets = [];
    const r = pool.request().input('id', sql.Int, iid);

    if (isChecked !== undefined) {
      const checked = isChecked === true || isChecked === 1;
      sets.push('isChecked = @checked');
      r.input('checked', sql.Bit, checked ? 1 : 0);
      if (checked) {
        sets.push('checkedBy = @uid', 'checkedAt = SYSDATETIME()');
        r.input('uid', sql.Int, userId);
      } else {
        sets.push('checkedBy = NULL', 'checkedAt = NULL');
      }
    }
    if (title && String(title).trim()) { sets.push('title = @title'); r.input('title', sql.NVarChar, String(title).trim()); }
    if (sets.length === 0) return { noChanges: true };

    const result = await r.query(`UPDATE WorkItemChecklistItems SET ${sets.join(', ')} WHERE id = @id`);
    if (result.rowsAffected[0] === 0) return { notFound: true };
    return { ok: true };
  }

  async function deleteChecklistItem(iid, userId, userRole) {
    const pool = await getPool();
    const access = await _assertChecklistItemAccess(pool, iid, userId, userRole);
    if (access.notFound) return { notFound: true };
    if (access.forbidden) return { forbidden: true };
    await pool.request().input('id', sql.Int, iid)
      .query(`DELETE FROM WorkItemChecklistItems WHERE id = @id`);
    return { ok: true };
  }

  return {
    getComments, createComment, updateComment, deleteComment,
    getChecklists, createChecklist, updateChecklist, deleteChecklist,
    createChecklistItem, updateChecklistItem, deleteChecklistItem,
  };
};
