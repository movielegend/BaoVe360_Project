'use strict';

/**
 * H-02 — Cổng truy cập work-item dùng chung cho toàn module Work.
 *
 * Quy tắc (khớp mô hình lọc của listItems):
 *   - admin    : mọi công việc.
 *   - leader   : công việc THUỘC phòng ban của leader, HOẶC do leader tạo, HOẶC được giao cho leader.
 *   - employee : chỉ công việc được giao cho chính mình.
 *
 * @param wi  hàng WorkItems đã nạp sẵn (cần: departmentId, createdBy, assignedTo)
 * @returns {Promise<boolean>}
 */
async function canAccessWorkItem(pool, sql, wi, userId, role) {
  if (!wi) return false;
  if (role === 'admin') return true;
  if (role === 'leader') {
    if (wi.createdBy === userId || wi.assignedTo === userId) return true;
    if (wi.departmentId == null) return false;
    const r = await pool.request().input('uid', sql.Int, userId)
      .query('SELECT TOP 1 departmentId FROM Users WHERE id = @uid AND isDeleted = 0');
    return r.recordset[0]?.departmentId === wi.departmentId;
  }
  // employee
  return wi.assignedTo === userId;
}

module.exports = { canAccessWorkItem };
