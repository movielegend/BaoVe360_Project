'use strict';

module.exports = function createDashboardService({ getPool }) {
  async function getDashboardStats() {
    const pool = await getPool();
    const [users, targets, checkinsToday, pendingReqs] = await Promise.all([
      pool.request().query("SELECT COUNT(*) as total FROM Users WHERE role = 'employee' AND isDeleted = 0 AND isActive = 1"),
      pool.request().query("SELECT COUNT(*) as total FROM Targets WHERE status = 'active'"),
      pool.request().query("SELECT COUNT(*) as total FROM CheckIns WHERE isDeleted = 0 AND CAST(checkTime AS DATE) = CAST(SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') AS DATE)"),
      pool.request().query("SELECT COUNT(*) as total FROM PendingRegistrations WHERE status = 'pending'"),
    ]);
    return {
      totalEmployees:       users.recordset[0].total,
      totalTargets:         targets.recordset[0].total,
      checkinsToday:        checkinsToday.recordset[0].total,
      pendingRegistrations: pendingReqs.recordset[0].total,
    };
  }

  return { getDashboardStats };
};
