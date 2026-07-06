'use strict';

const SLA_HOURS = { CRITICAL: 2, HIGH: 8, MEDIUM: 24, LOW: 72 };

module.exports = function createWorkTemplatesService({ getPool, sql }) {

  async function _getMyDeptId(pool, userId) {
    const r = await pool.request().input('uid', sql.Int, userId)
      .query('SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0');
    return r.recordset[0]?.departmentId || null;
  }

  async function listTemplates(userId, role, filters) {
    const pool = await getPool();
    const { itemType, deptId, search } = filters;
    let conditions = ['t.isActive = 1'];
    const r = pool.request();

    if (itemType) { conditions.push('t.itemType = @itemType'); r.input('itemType', sql.NVarChar, itemType); }
    if (deptId) { conditions.push('(t.departmentId IS NULL OR t.departmentId = @deptId)'); r.input('deptId', sql.Int, parseInt(deptId)); }
    if (search) { conditions.push('(t.title LIKE @search OR t.description LIKE @search)'); r.input('search', sql.NVarChar, `%${search}%`); }

    if (role === 'leader') {
      const myDeptRes = await pool.request().input('uid', sql.Int, userId)
        .query('SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0');
      const myDept = myDeptRes.recordset[0]?.departmentId || null;
      conditions.push('(t.departmentId IS NULL OR t.departmentId = @myDept)');
      r.input('myDept', sql.Int, myDept);
    }

    const result = await r.query(`
      SELECT t.id, t.title, t.description, t.itemType, t.priority,
        t.estimatedHours, t.departmentId, t.requireEvidence, t.requireGPS, t.requireCheckin,
        t.sopTitle, t.isActive, t.usageCount, t.createdAt, t.updatedAt,
        creator.fullName AS createdByName,
        dept.name AS departmentName,
        (SELECT COUNT(*) FROM WorkItemTemplateChecklists c WHERE c.templateId = t.id) AS checklistCount
      FROM WorkItemTemplates t
      LEFT JOIN Users       creator ON t.createdBy    = creator.id
      LEFT JOIN Departments dept    ON t.departmentId = dept.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY t.usageCount DESC, t.createdAt DESC
    `);
    return result.recordset;
  }

  async function createTemplate(data, createdBy) {
    const { title, description, itemType, priority, estimatedHours, departmentId,
            requireEvidence, requireGPS, requireCheckin, sopTitle, sopContent, checklists } = data;
    if (!title?.trim()) return { badTitle: true };
    const validType = ['MANAGEMENT','DEPARTMENT','REQUEST'];
    if (!validType.includes(itemType)) return { badType: true };

    const pool = await getPool();
    const tplRes = await pool.request()
      .input('title',           sql.NVarChar, title.trim())
      .input('description',     sql.NVarChar, description?.trim() || null)
      .input('itemType',        sql.NVarChar, itemType)
      .input('priority',        sql.NVarChar, priority || 'MEDIUM')
      .input('estimatedHours',  sql.Int,      estimatedHours ? parseInt(estimatedHours) : null)
      .input('departmentId',    sql.Int,      departmentId   ? parseInt(departmentId)   : null)
      .input('requireEvidence', sql.Bit,      requireEvidence ? 1 : 0)
      .input('requireGPS',      sql.Bit,      requireGPS      ? 1 : 0)
      .input('requireCheckin',  sql.Bit,      requireCheckin  ? 1 : 0)
      .input('sopTitle',        sql.NVarChar, sopTitle?.trim()   || null)
      .input('sopContent',      sql.NVarChar, sopContent?.trim() || null)
      .input('createdBy',       sql.Int,      createdBy)
      .query(`
        INSERT INTO WorkItemTemplates
          (title, description, itemType, priority, estimatedHours, departmentId,
           requireEvidence, requireGPS, requireCheckin, sopTitle, sopContent, createdBy)
        OUTPUT INSERTED.id, INSERTED.title, INSERTED.itemType, INSERTED.priority, INSERTED.createdAt
        VALUES (@title, @description, @itemType, @priority, @estimatedHours, @departmentId,
                @requireEvidence, @requireGPS, @requireCheckin, @sopTitle, @sopContent, @createdBy)
      `);

    const templateId = tplRes.recordset[0].id;
    if (Array.isArray(checklists) && checklists.length > 0) {
      for (let ci = 0; ci < checklists.length; ci++) {
        const cl = checklists[ci];
        if (!cl.title?.trim()) continue;
        const clRes = await pool.request()
          .input('tplId', sql.Int,      templateId)
          .input('title', sql.NVarChar, cl.title.trim())
          .input('sort',  sql.Int,      ci)
          .query(`INSERT INTO WorkItemTemplateChecklists (templateId, title, sortOrder) OUTPUT INSERTED.id VALUES (@tplId, @title, @sort)`);
        const checklistId = clRes.recordset[0].id;
        if (Array.isArray(cl.items)) {
          for (let ii = 0; ii < cl.items.length; ii++) {
            const it = cl.items[ii];
            if (!it.text?.trim()) continue;
            await pool.request()
              .input('clId',       sql.Int,      checklistId)
              .input('text',       sql.NVarChar, it.text.trim())
              .input('isRequired', sql.Bit,      it.isRequired ? 1 : 0)
              .input('sort',       sql.Int,      ii)
              .query(`INSERT INTO WorkItemTemplateChecklistItems (checklistId, text, isRequired, sortOrder) VALUES (@clId, @text, @isRequired, @sort)`);
          }
        }
      }
    }
    return { ok: true, template: tplRes.recordset[0] };
  }

  async function getTemplateById(id) {
    const pool = await getPool();
    const tplRes = await pool.request().input('id', sql.Int, id).query(`
      SELECT t.id, t.title, t.description, t.itemType, t.priority,
        t.estimatedHours, t.departmentId, t.requireEvidence, t.requireGPS, t.requireCheckin,
        t.sopTitle, t.sopContent, t.isActive, t.usageCount, t.createdAt, t.updatedAt,
        creator.fullName AS createdByName, dept.name AS departmentName
      FROM WorkItemTemplates t
      LEFT JOIN Users       creator ON t.createdBy    = creator.id
      LEFT JOIN Departments dept    ON t.departmentId = dept.id
      WHERE t.id = @id
    `);
    if (!tplRes.recordset[0]) return { notFound: true };

    const clRes = await pool.request().input('tplId', sql.Int, id).query(`
      SELECT c.id, c.title, c.sortOrder,
        (SELECT i.id, i.text, i.isRequired, i.sortOrder FROM WorkItemTemplateChecklistItems i WHERE i.checklistId = c.id ORDER BY i.sortOrder FOR JSON PATH) AS itemsJson
      FROM WorkItemTemplateChecklists c WHERE c.templateId = @tplId ORDER BY c.sortOrder
    `);
    const checklists = clRes.recordset.map(cl => ({ ...cl, items: cl.itemsJson ? JSON.parse(cl.itemsJson) : [], itemsJson: undefined }));
    return { ok: true, template: { ...tplRes.recordset[0], checklists } };
  }

  async function updateTemplate(id, data) {
    const pool = await getPool();
    const exist = await pool.request().input('id', sql.Int, id)
      .query('SELECT id FROM WorkItemTemplates WHERE id = @id AND isActive = 1');
    if (!exist.recordset[0]) return { notFound: true };

    const { title, description, priority, estimatedHours, departmentId,
            requireEvidence, requireGPS, requireCheckin, sopTitle, sopContent } = data;
    if (!title?.trim()) return { badTitle: true };

    await pool.request()
      .input('id',              sql.Int,      id)
      .input('title',           sql.NVarChar, title.trim())
      .input('description',     sql.NVarChar, description?.trim() || null)
      .input('priority',        sql.NVarChar, priority || 'MEDIUM')
      .input('estimatedHours',  sql.Int,      estimatedHours ? parseInt(estimatedHours) : null)
      .input('departmentId',    sql.Int,      departmentId   ? parseInt(departmentId)   : null)
      .input('requireEvidence', sql.Bit,      requireEvidence ? 1 : 0)
      .input('requireGPS',      sql.Bit,      requireGPS      ? 1 : 0)
      .input('requireCheckin',  sql.Bit,      requireCheckin  ? 1 : 0)
      .input('sopTitle',        sql.NVarChar, sopTitle?.trim()   || null)
      .input('sopContent',      sql.NVarChar, sopContent?.trim() || null)
      .query(`
        UPDATE WorkItemTemplates SET
          title=@title, description=@description, priority=@priority, estimatedHours=@estimatedHours,
          departmentId=@departmentId, requireEvidence=@requireEvidence, requireGPS=@requireGPS,
          requireCheckin=@requireCheckin, sopTitle=@sopTitle, sopContent=@sopContent, updatedAt=SYSDATETIME()
        WHERE id=@id
      `);
    return { ok: true };
  }

  async function deleteTemplate(id) {
    const pool = await getPool();
    const exist = await pool.request().input('id', sql.Int, id)
      .query('SELECT id FROM WorkItemTemplates WHERE id = @id AND isActive = 1');
    if (!exist.recordset[0]) return { notFound: true };
    await pool.request().input('id', sql.Int, id)
      .query('UPDATE WorkItemTemplates SET isActive = 0, updatedAt = SYSDATETIME() WHERE id = @id');
    return { ok: true };
  }

  async function applyTemplate(templateId, data, userId) {
    const pool = await getPool();
    const tplRes = await pool.request().input('id', sql.Int, templateId)
      .query('SELECT * FROM WorkItemTemplates WHERE id = @id AND isActive = 1');
    const tpl = tplRes.recordset[0];
    if (!tpl) return { notFound: true };

    const { assignedTo, departmentId, startDate, deadline, title: customTitle } = data;

    const prefixMap = { MANAGEMENT: 'MGMT', DEPARTMENT: 'DEPT', REQUEST: 'REQ' };
    const prefix = prefixMap[tpl.itemType] || 'WORK';
    const codeRes = await pool.request()
      .input('like', sql.NVarChar, prefix + '-%')
      .input('plen', sql.Int,      prefix.length + 1)
      .query(`SELECT ISNULL(MAX(TRY_CAST(SUBSTRING(itemCode,@plen+1,10) AS INT)),0)+1 AS n FROM WorkItems WHERE itemCode LIKE @like`);
    const itemCode = `${prefix}-${String(codeRes.recordset[0].n).padStart(3,'0')}`;

    const effectiveDeptId = departmentId ? parseInt(departmentId) : (tpl.departmentId || null);
    const slaHours   = SLA_HOURS[tpl.priority] || 24;
    const deadlineDate = new Date(deadline);
    const slaDeadline  = new Date(deadlineDate.getTime() - slaHours * 3600 * 1000);

    const wiRes = await pool.request()
      .input('code',        sql.NVarChar,  itemCode)
      .input('type',        sql.NVarChar,  tpl.itemType)
      .input('title',       sql.NVarChar,  (customTitle?.trim() || tpl.title).substring(0, 300))
      .input('description', sql.NVarChar,  tpl.description || null)
      .input('priority',    sql.NVarChar,  tpl.priority)
      .input('assignedTo',  sql.Int,       parseInt(assignedTo))
      .input('deptId',      sql.Int,       effectiveDeptId)
      .input('createdBy',   sql.Int,       userId)
      .input('startDate',   sql.DateTime2, startDate ? new Date(startDate) : null)
      .input('deadline',    sql.DateTime2, deadlineDate)
      .input('estHours',    sql.Int,       tpl.estimatedHours || null)
      .input('templateId',  sql.Int,       templateId)
      .input('slaHours',    sql.Int,       slaHours)
      .input('slaDeadline', sql.DateTime2, slaDeadline)
      .input('reqEvidence', sql.Bit,       tpl.requireEvidence)
      .input('reqGPS',      sql.Bit,       tpl.requireGPS)
      .input('reqCheckin',  sql.Bit,       tpl.requireCheckin)
      .input('origDeadline',sql.DateTime2, deadlineDate)
      .query(`
        INSERT INTO WorkItems
          (itemCode, itemType, title, description, priority, status,
           assignedTo, departmentId, createdBy, startDate, deadline, estimatedHours,
           templateId, slaHours, slaDeadline, requireEvidence, requireGPS, requireCheckin, originalDeadline)
        OUTPUT INSERTED.id, INSERTED.itemCode, INSERTED.title, INSERTED.status
        VALUES (@code, @type, @title, @description, @priority, 'NEW',
                @assignedTo, @deptId, @createdBy, @startDate, @deadline, @estHours,
                @templateId, @slaHours, @slaDeadline, @reqEvidence, @reqGPS, @reqCheckin, @origDeadline)
      `);
    const workItemId = wiRes.recordset[0].id;

    // Clone checklists
    const clLists = await pool.request().input('tplId', sql.Int, templateId)
      .query('SELECT * FROM WorkItemTemplateChecklists WHERE templateId = @tplId ORDER BY sortOrder');
    for (const cl of clLists.recordset) {
      const clInsert = await pool.request()
        .input('wid',   sql.Int,      workItemId)
        .input('title', sql.NVarChar, cl.title)
        .input('sort',  sql.Int,      cl.sortOrder)
        .query(`INSERT INTO WorkItemChecklists (workItemId, title, sortOrder) OUTPUT INSERTED.id VALUES (@wid, @title, @sort)`);
      const newClId = clInsert.recordset[0].id;
      const items = await pool.request().input('clId', sql.Int, cl.id)
        .query('SELECT * FROM WorkItemTemplateChecklistItems WHERE checklistId = @clId ORDER BY sortOrder');
      for (const it of items.recordset) {
        await pool.request()
          .input('clId',       sql.Int,      newClId)
          .input('text',       sql.NVarChar, it.text)
          .input('isRequired', sql.Bit,      it.isRequired)
          .input('sort',       sql.Int,      it.sortOrder)
          .query(`INSERT INTO WorkItemChecklistItems (checklistId, text, isRequired, sortOrder) VALUES (@clId, @text, @isRequired, @sort)`);
      }
    }

    // Clone SOP
    if (tpl.sopTitle && tpl.sopContent) {
      await pool.request()
        .input('wid',       sql.Int,      workItemId)
        .input('title',     sql.NVarChar, tpl.sopTitle)
        .input('content',   sql.NVarChar, tpl.sopContent)
        .input('createdBy', sql.Int,      userId)
        .query(`INSERT INTO WorkItemSOPs (workItemId, title, content, version, isActive, createdBy) VALUES (@wid, @title, @content, 1, 1, @createdBy)`);
    }

    await pool.request().input('id', sql.Int, templateId)
      .query('UPDATE WorkItemTemplates SET usageCount = usageCount + 1 WHERE id = @id');

    try {
      await pool.request()
        .input('wid',    sql.Int,      workItemId)
        .input('uid',    sql.Int,      userId)
        .input('action', sql.NVarChar, 'CREATED_FROM_TEMPLATE')
        .input('toVal',  sql.NVarChar, tpl.title)
        .query(`INSERT INTO WorkItemHistory (workItemId, userId, action, toValue) VALUES (@wid, @uid, @action, @toVal)`);
    } catch (_) {}

    return { ok: true, workItem: { ...wiRes.recordset[0], id: workItemId } };
  }

  return { listTemplates, createTemplate, getTemplateById, updateTemplate, deleteTemplate, applyTemplate };
};
