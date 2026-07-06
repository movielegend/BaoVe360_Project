'use strict';

module.exports = function createSalaryService({ getPool, sql }) {
  async function getSalaryOverview(userId, month) {
    const pool = await getPool();
    const r    = await pool.request()
      .input('userId', sql.Int,      userId)
      .input('month',  sql.NVarChar, month)
      .query(`
        SELECT TOP 1
          id, userId, monthYear, basicSalaryFixed, standardWorkDays, actualWorkDays,
          allowedLeaveDays, unapprovedLeaveDays, allowance, nightShiftAllowance,
          attendanceBonus, overtimePay, lateDeduction, unapprovedLeaveDeduction,
          totalSalary, status, createdAt, lateMinutes, otHours
        FROM Payroll
        WHERE userId = @userId AND monthYear = @month
        ORDER BY id DESC
      `);
    return r.recordset[0] || null;
  }

  async function getSalaryDetail(userId) {
    const pool = await getPool();
    const r    = await pool.request().input('userId', sql.Int, userId)
      .query(`
        SELECT
          id, userId, monthYear, basicSalaryFixed, standardWorkDays, actualWorkDays,
          allowedLeaveDays, unapprovedLeaveDays, allowance, nightShiftAllowance,
          attendanceBonus, overtimePay, lateDeduction, unapprovedLeaveDeduction,
          totalSalary, status, createdAt, lateMinutes, otHours
        FROM Payroll
        WHERE userId = @userId
        ORDER BY monthYear DESC
      `);
    return r.recordset;
  }

  return { getSalaryOverview, getSalaryDetail };
};
