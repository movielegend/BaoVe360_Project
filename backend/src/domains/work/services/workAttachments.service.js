'use strict';

module.exports = function createWorkAttachmentsService({ getPool, sql }) {

  async function listAttachments(workItemId) {
    const pool = await getPool();
    const wiRes = await pool.request().input('id', sql.Int, workItemId)
      .query(`SELECT id, departmentId, assignedTo, createdBy FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!wiRes.recordset[0]) return { notFound: true };

    const result = await pool.request().input('wid', sql.Int, workItemId).query(`
      SELECT
        a.id, a.workItemId, a.commentId, a.fileType,
        a.fileName, a.fileSize, a.mimeType,
        a.fileUri, a.thumbnailUri, a.duration,
        a.isEvidence, a.gpsLat, a.gpsLng, a.gpsAccuracy, a.capturedAt,
        a.createdAt,
        u.fullName AS uploadedByName, u.userCode AS uploadedByCode
      FROM WorkItemAttachments a
      JOIN Users u ON a.uploadedBy = u.id
      WHERE a.workItemId = @wid AND a.isDeleted = 0
      ORDER BY a.createdAt DESC
    `);
    return { ok: true, attachments: result.recordset };
  }

  async function createAttachment(workItemId, userId, file, body) {
    const pool = await getPool();
    const wiRes = await pool.request().input('id', sql.Int, workItemId)
      .query(`SELECT id, status FROM WorkItems WHERE id = @id AND isDeleted = 0`);
    if (!wiRes.recordset[0]) return { notFound: true };

    const { commentId, isEvidence, gpsLat, gpsLng, gpsAccuracy, capturedAt } = body;
    const fileUri      = `/uploads/${file.filename}`;
    const commentIdVal = commentId ? parseInt(commentId) : null;
    const evidenceFlag = isEvidence === '1' || isEvidence === 'true' ? 1 : 0;

    const insertRes = await pool.request()
      .input('wid',        sql.Int,           workItemId)
      .input('cid',        sql.Int,           commentIdVal)
      .input('uid',        sql.Int,           userId)
      .input('fileType',   sql.NVarChar,      file.fileType)
      .input('fileName',   sql.NVarChar,      file.originalname)
      .input('fileSize',   sql.BigInt,        file.size)
      .input('mimeType',   sql.NVarChar,      file.mimetype)
      .input('fileUri',    sql.NVarChar,      fileUri)
      .input('isEvidence', sql.Bit,           evidenceFlag)
      .input('gpsLat',     sql.Decimal(10,7), gpsLat      ? parseFloat(gpsLat)      : null)
      .input('gpsLng',     sql.Decimal(10,7), gpsLng      ? parseFloat(gpsLng)      : null)
      .input('gpsAccuracy',sql.Decimal(8,2),  gpsAccuracy ? parseFloat(gpsAccuracy) : null)
      .input('capturedAt', sql.DateTime2,     capturedAt  ? new Date(capturedAt)    : null)
      .query(`
        INSERT INTO WorkItemAttachments
          (workItemId, commentId, uploadedBy, fileType, fileName, fileSize,
           mimeType, fileUri, isEvidence, gpsLat, gpsLng, gpsAccuracy, capturedAt)
        OUTPUT
          INSERTED.id, INSERTED.workItemId, INSERTED.fileType, INSERTED.fileName,
          INSERTED.fileSize, INSERTED.mimeType, INSERTED.fileUri,
          INSERTED.isEvidence, INSERTED.gpsLat, INSERTED.gpsLng,
          INSERTED.capturedAt, INSERTED.createdAt
        VALUES
          (@wid, @cid, @uid, @fileType, @fileName, @fileSize,
           @mimeType, @fileUri, @isEvidence, @gpsLat, @gpsLng, @gpsAccuracy, @capturedAt)
      `);

    try {
      await pool.request()
        .input('wid',    sql.Int,      workItemId)
        .input('uid',    sql.Int,      userId)
        .input('action', sql.NVarChar, 'ATTACHMENT_ADDED')
        .input('toVal',  sql.NVarChar, file.originalname)
        .query(`INSERT INTO WorkItemHistory (workItemId, userId, action, toValue) VALUES (@wid, @uid, @action, @toVal)`);
    } catch (_) {}

    return { ok: true, attachment: insertRes.recordset[0] };
  }

  async function deleteAttachment(attachId, userId, userRole) {
    const pool = await getPool();
    const attRes = await pool.request().input('id', sql.Int, attachId)
      .query(`SELECT id, uploadedBy, fileUri, workItemId FROM WorkItemAttachments WHERE id = @id AND isDeleted = 0`);
    const att = attRes.recordset[0];
    if (!att) return { notFound: true };
    if (userRole !== 'admin' && att.uploadedBy !== userId) return { forbidden: true };

    await pool.request()
      .input('id',  sql.Int,      attachId)
      .input('now', sql.DateTime2, new Date())
      .query(`UPDATE WorkItemAttachments SET isDeleted = 1, deletedAt = @now WHERE id = @id`);
    return { ok: true, fileUri: att.fileUri };
  }

  return { listAttachments, createAttachment, deleteAttachment };
};
