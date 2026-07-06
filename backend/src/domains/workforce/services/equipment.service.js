'use strict';

module.exports = function createEquipmentService({ getPool, sql }) {
  async function getMyEquipment(userId) {
    const pool = await getPool();
    const r    = await pool.request().input('userId', sql.Int, userId)
      .query(`SELECT e.*, ea.userId as assignedUserId, ea.assignedAt, ea.status as assignStatus
              FROM Equipment e
              LEFT JOIN EquipmentAssignments ea ON e.id = ea.equipmentId AND ea.status = 'active'
              WHERE ea.userId = @userId OR e.status = 'available'`);
    return r.recordset;
  }

  async function submitReport({ userId, equipmentId, equipmentName, reportType, note, photoUri }) {
    const pool = await getPool();
    await pool.request()
      .input('userId',        sql.Int,      userId)
      .input('equipmentId',   sql.NVarChar, equipmentId)
      .input('equipmentName', sql.NVarChar, equipmentName)
      .input('reportType',    sql.NVarChar, reportType)
      .input('note',          sql.NVarChar, note || null)
      .input('photoUri',      sql.NVarChar, photoUri)
      .query(`INSERT INTO EquipmentReport (userId, equipmentId, equipmentName, reportType, note, photoUri, status)
              VALUES (@userId, @equipmentId, @equipmentName, @reportType, @note, @photoUri, 'pending')`);

    const userResult   = await pool.request().input('userId', sql.Int, userId)
      .query('SELECT fullName, userCode FROM Users WHERE id = @userId');
    const reporter     = userResult.recordset[0];
    const reporterName = reporter?.fullName || reporter?.userCode || 'Nhân viên';
    const typeLabel    = reportType === 'damage' ? 'hư hỏng' : 'mất mát';

    // GAP-10: định tuyến báo cáo tới tất cả admin + tất cả leader (không tự báo cho chính người gửi).
    const recipientsResult = await pool.request()
      .input('reporterId', sql.Int, userId)
      .query(`SELECT id FROM Users
              WHERE role IN ('admin', 'leader') AND isActive = 1 AND isDeleted = 0 AND id <> @reporterId`);

    // Ghi Notifications cho từng người nhận, lấy lại bản ghi để đẩy realtime (BUG-05).
    const notifs = [];
    for (const recipient of recipientsResult.recordset) {
      const inserted = await pool.request()
        .input('recipientId', sql.Int,      recipient.id)
        .input('title',       sql.NVarChar, `Báo cáo ${typeLabel} thiết bị`)
        .input('msg',         sql.NVarChar, `${reporterName} báo cáo ${typeLabel}: ${equipmentName}`)
        .input('type',        sql.NVarChar, 'equipment_report')
        .query(`INSERT INTO Notifications (userId, title, message, type, isRead)
                OUTPUT INSERTED.*
                VALUES (@recipientId, @title, @msg, @type, 0)`);
      if (inserted.recordset[0]) notifs.push(inserted.recordset[0]);
    }

    return { notifs };
  }

  return { getMyEquipment, submitReport };
};
