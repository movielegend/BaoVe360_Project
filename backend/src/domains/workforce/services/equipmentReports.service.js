'use strict';

module.exports = function createEquipmentReportsService({ getPool, sql }) {
  async function _getReport(pool, id) {
    const r = await pool.request().input('id', sql.Int, id)
      .query('SELECT * FROM EquipmentReport WHERE id = @id');
    return r.recordset[0] || null;
  }

  async function listReports() {
    const pool = await getPool();
    const r    = await pool.request().query(`
      SELECT er.*, u.fullName as userName, u.phone as userPhone
      FROM EquipmentReport er
      JOIN Users u ON er.userId = u.id
      ORDER BY er.createdAt DESC
    `);
    return r.recordset;
  }

  async function approveReport(id, adminId) {
    const pool   = await getPool();
    const report = await _getReport(pool, id);
    if (!report) return { notFound: true };
    if (report.status !== 'pending') return { alreadyProcessed: true, status: report.status };

    await pool.request()
      .input('id',      sql.Int, id)
      .input('adminId', sql.Int, adminId)
      .query(`UPDATE EquipmentReport SET status = 'approved', reviewedBy = @adminId,
              reviewedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE id = @id`);

    if (report.userId) {
      const typeLabel = report.reportType === 'damage' ? 'hư hỏng' : 'mất mát';
      await pool.request()
        .input('userId', sql.Int,      report.userId)
        .input('title',  sql.NVarChar, 'Báo cáo thiết bị đã được tiếp nhận')
        .input('msg',    sql.NVarChar, `Báo cáo ${typeLabel} thiết bị "${report.equipmentName}" đã được admin xác nhận.`)
        .input('type',   sql.NVarChar, 'equipment_report')
        .query(`INSERT INTO Notifications (userId, title, message, type, isRead) VALUES (@userId, @title, @msg, @type, 0)`);
    }
    return { ok: true };
  }

  async function rejectReport(id, adminId, reason) {
    const pool   = await getPool();
    const report = await _getReport(pool, id);
    if (!report) return { notFound: true };
    if (report.status !== 'pending') return { alreadyProcessed: true, status: report.status };

    await pool.request()
      .input('id',      sql.Int, id)
      .input('adminId', sql.Int, adminId)
      .query(`UPDATE EquipmentReport SET status = 'rejected', reviewedBy = @adminId,
              reviewedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE id = @id`);

    if (report.userId) {
      const typeLabel  = report.reportType === 'damage' ? 'hư hỏng' : 'mất mát';
      const reasonText = reason ? ` Lý do: ${reason}` : '';
      await pool.request()
        .input('userId', sql.Int,      report.userId)
        .input('title',  sql.NVarChar, 'Báo cáo thiết bị bị từ chối')
        .input('msg',    sql.NVarChar, `Báo cáo ${typeLabel} thiết bị "${report.equipmentName}" đã bị từ chối.${reasonText}`)
        .input('type',   sql.NVarChar, 'equipment_report')
        .query(`INSERT INTO Notifications (userId, title, message, type, isRead) VALUES (@userId, @title, @msg, @type, 0)`);
    }
    return { ok: true };
  }

  return { listReports, approveReport, rejectReport };
};
