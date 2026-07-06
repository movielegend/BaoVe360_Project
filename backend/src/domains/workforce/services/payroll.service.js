'use strict';
const logger = require('../../../../utils/logger');

async function getSystemConfig(pool, sql) {
  const result = await pool.request().query('SELECT configKey, configValue FROM SystemConfig');
  const config = {};
  for (const row of result.recordset) config[row.configKey] = row.configValue;
  return config;
}

function parseMonthYear(s) {
  if (!s || typeof s !== 'string') return null;
  const parts = s.split('/');
  if (parts.length !== 2) return null;
  const month = parseInt(parts[0], 10);
  const year  = parseInt(parts[1], 10);
  if (!month || !year || month < 1 || month > 12) return null;
  return { month, year };
}

module.exports = function createPayrollService({ getPool, sql }) {
  async function listPayroll(monthYear) {
    const pool    = await getPool();
    const my      = monthYear || (() => { const now = new Date(); return `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`; })();
    const result  = await pool.request().input('my', sql.NVarChar, my)
      .query(`SELECT p.id, p.userId, p.monthYear, p.basicSalaryFixed, p.standardWorkDays,
                p.actualWorkDays, p.allowedLeaveDays, p.unapprovedLeaveDays, p.allowance,
                p.nightShiftAllowance, p.attendanceBonus, p.overtimePay, p.lateDeduction,
                p.unapprovedLeaveDeduction, p.totalSalary, p.status, p.createdAt,
                u.fullName, u.userCode, u.fullName AS name, p.lateMinutes, p.otHours
              FROM Payroll p JOIN Users u ON p.userId = u.id
              WHERE p.monthYear = @my AND u.isDeleted = 0 ORDER BY p.totalSalary DESC`);
    return { records: result.recordset, monthYear: my };
  }

  async function getPayrollExportData(monthYear) {
    const pool   = await getPool();
    const my     = monthYear || (() => { const now = new Date(); return `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`; })();
    const result = await pool.request().input('my', sql.NVarChar, my)
      .query(`SELECT
          u.userCode AS [Mã nhân viên], u.fullName AS [Họ và tên],
          p.basicSalaryFixed AS [Lương cứng], p.standardWorkDays AS [Công chuẩn],
          p.actualWorkDays AS [Ngày làm thực tế], p.allowedLeaveDays AS [Ngày nghỉ phép],
          p.unapprovedLeaveDays AS [Ngày nghỉ ngoài quy định], p.allowance AS [Phụ cấp],
          p.nightShiftAllowance AS [Phụ cấp ca đêm], p.attendanceBonus AS [Chuyên cần],
          p.overtimePay AS [Tăng ca], p.lateDeduction AS [Phạt đi trễ],
          p.unapprovedLeaveDeduction AS [Phạt nghỉ ngoài quy định],
          p.totalSalary AS [Tổng lương], p.lateMinutes AS [Số phút đi trễ],
          p.otHours AS [Số giờ tăng ca], p.status AS [Trạng thái]
        FROM Payroll p JOIN Users u ON p.userId = u.id
        WHERE p.monthYear = @my AND u.isDeleted = 0 ORDER BY u.fullName`);
    return { records: result.recordset, monthYear: my };
  }

  async function getPayrollDetailExportData(payrollId) {
    const pool = await getPool();
    const payrollResult = await pool.request().input('payrollId', sql.Int, payrollId)
      .query(`SELECT p.*, u.userCode, u.fullName, u.phone, u.title
              FROM Payroll p JOIN Users u ON p.userId = u.id WHERE p.id = @payrollId`);
    if (!payrollResult.recordset[0]) return { notFound: true };

    const payroll           = payrollResult.recordset[0];
    const { monthYear, userId } = payroll;
    const [month, year]     = monthYear.split('/');

    const [shiftsResult, checkinsResult] = await Promise.all([
      pool.request()
        .input('userId', sql.Int, userId).input('month', sql.Int, parseInt(month, 10)).input('year', sql.Int, parseInt(year, 10))
        .query(`SELECT s.shiftCode, s.name AS shiftName, s.shiftDate, s.startTime, s.endTime, t.name AS targetName, s.status AS shiftStatus
                FROM Shifts s LEFT JOIN Targets t ON s.targetId = t.id
                WHERE s.userId = @userId AND MONTH(s.shiftDate) = @month AND YEAR(s.shiftDate) = @year ORDER BY s.shiftDate`),
      pool.request()
        .input('userId', sql.Int, userId).input('month', sql.Int, parseInt(month, 10)).input('year', sql.Int, parseInt(year, 10))
        .query(`SELECT c.checkType, c.checkTime, t.name AS targetName, c.distanceMeters, c.faceVerified
                FROM CheckIns c LEFT JOIN Targets t ON c.targetId = t.id
                WHERE c.userId = @userId AND c.isDeleted = 0 AND MONTH(c.checkTime) = @month AND YEAR(c.checkTime) = @year ORDER BY c.checkTime`),
    ]);

    return { payroll, shifts: shiftsResult.recordset, checkins: checkinsResult.recordset };
  }

  async function updatePayrollStatus(payrollId, status) {
    const pool   = await getPool();
    const curRes = await pool.request().input('payrollId', sql.Int, payrollId)
      .query('SELECT status FROM Payroll WHERE id = @payrollId');
    if (!curRes.recordset[0])                   return { notFound: true };
    if (curRes.recordset[0].status === status)  return { unchanged: true, status };
    await pool.request()
      .input('payrollId', sql.Int,      payrollId)
      .input('status',    sql.NVarChar, status)
      .query('UPDATE Payroll SET status = @status WHERE id = @payrollId');
    return { ok: true };
  }

  async function generatePayroll(monthYear) {
    const pool = await getPool();
    const my   = parseMonthYear(monthYear);
    if (!my) return { invalidMonth: true };

    const formattedMonthYear = `${String(my.month).padStart(2, '0')}/${my.year}`;
    logger.info({ tag: '[PAYROLL]', msg: 'generate START', monthYear: formattedMonthYear });

    const paidCheck = await pool.request().input('my', sql.NVarChar, formattedMonthYear)
      .query("SELECT COUNT(*) AS cnt FROM Payroll WHERE monthYear = @my AND status = 'paid'");
    if ((paidCheck.recordset[0]?.cnt || 0) > 0) return { alreadyPaid: true, monthYear: formattedMonthYear };

    const nextMonth = my.month === 12 ? { year: my.year + 1, month: 1 } : { year: my.year, month: my.month + 1 };
    const startDate = `${my.year}-${String(my.month).padStart(2, '0')}-01`;
    const endDate   = `${nextMonth.year}-${String(nextMonth.month).padStart(2, '0')}-01`;

    // Timesheet lock gate — payroll only reads rows a Leader/Admin has reviewed & locked.
    // Blocks if any Timesheet row for the month isn't locked yet, or none exist at all.
    const lockCheck = await pool.request().input('startD', sql.Date, startDate).input('endD', sql.Date, endDate)
      .query(`
        SELECT
          SUM(CASE WHEN status = 'locked' THEN 1 ELSE 0 END) AS lockedCount,
          SUM(CASE WHEN status <> 'locked' THEN 1 ELSE 0 END) AS unlockedCount
        FROM Timesheets WHERE workDate >= @startD AND workDate < @endD
      `);
    const lockedCount   = lockCheck.recordset[0]?.lockedCount ?? 0;
    const unlockedCount = lockCheck.recordset[0]?.unlockedCount ?? 0;
    if (lockedCount === 0 || unlockedCount > 0) return { timesheetNotLocked: true, monthYear: formattedMonthYear };

    const users  = await pool.request()
      .query("SELECT id FROM Users WHERE (role = 'employee' OR role = 'leader') AND status = 'approved' AND isActive = 1 AND isDeleted = 0");
    logger.info({ tag: '[PAYROLL]', msg: 'found users', count: users.recordset.length });

    const config = await getSystemConfig(pool, sql);

    for (const u of users.recordset) {
      const userId = u.id;
      logger.info({ tag: '[PAYROLL]', msg: 'processing user', userId });

      const tsRes = await pool.request()
        .input('userId', sql.Int, userId).input('startD', sql.Date, startDate).input('endD', sql.Date, endDate)
        .query(`
          SELECT workDate, totalMinutes, otMinutes, nightMinutes, lateMinutes, earlyMinutes, adjustedMinutes
          FROM Timesheets
          WHERE userId = @userId AND workDate >= @startD AND workDate < @endD AND status = 'locked'
        `);

      const leaveRequestsRes = await pool.request()
        .input('userId', sql.Int, userId).input('startDate', sql.Date, startDate).input('endDate', sql.Date, endDate)
        .query(`SELECT requestDate, status FROM Requests WHERE userId = @userId AND requestType = 'leave' AND requestDate >= @startDate AND requestDate < @endDate`);
      const leaveRequests = leaveRequestsRes.recordset;

      // Effective minutes = Leader/Admin's adjustedMinutes override if set, else the computed totalMinutes.
      let totalMinutes = 0, otMinutes = 0, nightMinutes = 0, lateMinutes = 0, earlyMinutes = 0;
      const workedDaysSet = new Set();
      for (const row of tsRes.recordset) {
        const effective = row.adjustedMinutes != null ? row.adjustedMinutes : row.totalMinutes;
        totalMinutes += effective;
        otMinutes    += row.otMinutes;
        nightMinutes += row.nightMinutes;
        lateMinutes  += row.lateMinutes;
        earlyMinutes += row.earlyMinutes;
        if (effective > 0) workedDaysSet.add(String(row.workDate));
      }

      const totalHours   = Math.round((totalMinutes / 60) * 100) / 100;
      const otHours      = Math.round((otMinutes    / 60) * 100) / 100;
      const normalHours  = Math.max(0, Math.round(((totalMinutes - otMinutes) / 60) * 100) / 100);
      const nightHours   = Math.round((nightMinutes / 60) * 100) / 100;

      const basicSalaryFixed        = parseFloat(config.basicSalaryFixed         || '6000000.00');
      const standardWorkDays        = parseInt(config.standardWorkDays             || '26', 10);
      const actualWorkDays          = workedDaysSet.size;
      const allowedLeaveDays        = parseInt(config.allowedLeaveDays             || '4', 10);
      const approvedLeaveDays       = leaveRequests.filter(r => r.status === 'approved').length;
      const unapprovedLeaveDays     = Math.max(0, standardWorkDays - actualWorkDays - approvedLeaveDays);
      const hasNightShift           = nightMinutes > 0;
      const allowance               = hasNightShift ? 0.00 : parseFloat(config.allowanceAmount               || '1200000.00');
      const nightShiftAllowance     = hasNightShift ? parseFloat(config.nightShiftAllowanceAmount || '2000000.00') : 0.00;
      const attendanceBonus         = (unapprovedLeaveDays === 0 && lateMinutes === 0 && earlyMinutes === 0) ? parseFloat(config.attendanceBonusAmount || '200000.00') : 0.00;
      const overtimePay             = otHours * parseFloat(config.overtimeRatePerHour || '25000.00');
      const lateDeduction           = lateMinutes * (basicSalaryFixed / (standardWorkDays * 8 * 60));
      const unapprovedLeaveDeduction = unapprovedLeaveDays * (basicSalaryFixed / standardWorkDays);
      const totalSalary             = Math.max(0, Math.round(basicSalaryFixed + allowance + nightShiftAllowance + attendanceBonus + overtimePay - lateDeduction - unapprovedLeaveDeduction));

      // Legacy V1 display columns — not part of totalSalary. Approximated with the same
      // flat pro-rated rate used for lateDeduction above (Target-specific rates are no
      // longer looked up here; Timesheets only stores minutes, not money).
      const flatRatePerMin = basicSalaryFixed / (standardWorkDays * 8 * 60);
      const otRatePerMin   = parseFloat(config.overtimeRatePerHour || '25000.00') / 60;
      const baseSalary     = totalMinutes * flatRatePerMin;
      const otSalary       = otMinutes * otRatePerMin;
      const nightSalary    = nightMinutes * flatRatePerMin * 0.3;
      const penalty        = (lateMinutes + earlyMinutes) * flatRatePerMin;

      const tx = new sql.Transaction(pool);
      await tx.begin();
      try {
        const paidRow = await tx.request()
          .input('userId', sql.Int, userId).input('my', sql.NVarChar, formattedMonthYear)
          .query("SELECT TOP 1 status FROM Payroll WHERE userId = @userId AND monthYear = @my");
        if (paidRow.recordset[0]?.status === 'paid') { await tx.rollback(); logger.info({ tag: '[PAYROLL]', msg: 'skip—already paid', userId }); continue; }

        await tx.request().input('userId', sql.Int, userId).input('my', sql.NVarChar, formattedMonthYear)
          .query('DELETE FROM Payroll WHERE userId = @userId AND monthYear = @my');

        await tx.request()
          .input('userId', sql.Int, userId).input('monthYear', sql.NVarChar, formattedMonthYear)
          .input('totalHours', sql.Decimal(8, 2), totalHours).input('normalHours', sql.Decimal(8, 2), normalHours)
          .input('otHours', sql.Decimal(8, 2), otHours).input('nightHours', sql.Decimal(8, 2), nightHours)
          .input('lateMinutes', sql.Int, lateMinutes).input('earlyMinutes', sql.Int, earlyMinutes)
          .input('baseSalary', sql.Decimal(15, 2), baseSalary).input('otSalary', sql.Decimal(15, 2), otSalary)
          .input('nightSalary', sql.Decimal(15, 2), nightSalary).input('allowance', sql.Decimal(15, 2), allowance)
          .input('penalty', sql.Decimal(15, 2), penalty).input('totalSalary', sql.Decimal(15, 2), totalSalary)
          .input('status', sql.NVarChar, 'calculated').input('basicSalaryFixed', sql.Decimal(18, 2), basicSalaryFixed)
          .input('standardWorkDays', sql.Int, standardWorkDays).input('actualWorkDays', sql.Int, actualWorkDays)
          .input('allowedLeaveDays', sql.Int, allowedLeaveDays).input('unapprovedLeaveDays', sql.Int, unapprovedLeaveDays)
          .input('nightShiftAllowance', sql.Decimal(18, 2), nightShiftAllowance)
          .input('attendanceBonus', sql.Decimal(18, 2), attendanceBonus)
          .input('overtimePay', sql.Decimal(18, 2), overtimePay).input('lateDeduction', sql.Decimal(18, 2), lateDeduction)
          .input('unapprovedLeaveDeduction', sql.Decimal(18, 2), unapprovedLeaveDeduction)
          .query(`INSERT INTO Payroll (
              userId, monthYear, totalHours, normalHours, otHours, nightHours, lateMinutes, earlyMinutes,
              baseSalary, otSalary, nightSalary, allowance, penalty, totalSalary, status,
              basicSalaryFixed, standardWorkDays, actualWorkDays, allowedLeaveDays, unapprovedLeaveDays,
              nightShiftAllowance, attendanceBonus, overtimePay, lateDeduction, unapprovedLeaveDeduction
            ) VALUES (
              @userId, @monthYear, @totalHours, @normalHours, @otHours, @nightHours, @lateMinutes, @earlyMinutes,
              @baseSalary, @otSalary, @nightSalary, @allowance, @penalty, @totalSalary, @status,
              @basicSalaryFixed, @standardWorkDays, @actualWorkDays, @allowedLeaveDays, @unapprovedLeaveDays,
              @nightShiftAllowance, @attendanceBonus, @overtimePay, @lateDeduction, @unapprovedLeaveDeduction
            )`);
        await tx.commit();
        logger.info({ tag: '[PAYROLL]', msg: 'payroll saved', userId });
      } catch (txErr) {
        await tx.rollback();
        logger.error({ tag: '[PAYROLL]', msg: 'tx rolled back', userId, err: txErr });
        throw txErr;
      }
    }

    return { ok: true };
  }

  return { listPayroll, getPayrollExportData, getPayrollDetailExportData, updatePayrollStatus, generatePayroll };
};
