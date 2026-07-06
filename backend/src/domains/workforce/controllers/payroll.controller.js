'use strict';
const { getPool, sql }      = require('../../../database/connection');
const createPayrollService  = require('../services/payroll.service');
const logger                = require('../../../../utils/logger');
const { auditFromReq }      = require('../../../audit/audit');

const svc = createPayrollService({ getPool, sql });

async function listPayroll(req, res) {
  try {
    const { monthYear } = req.query;
    const result        = await svc.listPayroll(monthYear);
    res.json(result.records);
  } catch (err) {
    logger.error({ tag: '[ADMIN PAYROLL] Error:', err, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: err.message });
  }
}

async function exportPayrollBulk(req, res) {
  try {
    const { monthYear } = req.query;
    const result        = await svc.getPayrollExportData(monthYear);
    const XLSX          = require('xlsx');
    const worksheet     = XLSX.utils.json_to_sheet(result.records);
    const workbook      = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, `BangLuong_${result.monthYear.replace('/', '_')}`);
    worksheet['!cols'] = [
      { wch: 15 }, { wch: 25 }, { wch: 12 }, { wch: 12 }, { wch: 18 }, { wch: 18 },
      { wch: 18 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 12 },
      { wch: 18 }, { wch: 18 }, { wch: 12 }, { wch: 18 }, { wch: 15 }, { wch: 12 },
    ];
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="BangLuong_${result.monthYear.replace('/', '_')}.xlsx"`);
    res.send(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function exportPayrollSingle(req, res) {
  try {
    const result = await svc.getPayrollDetailExportData(parseInt(req.params.payrollId, 10));
    if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy bảng lương' });

    const { payroll, shifts, checkins } = result;
    const monthYear = payroll.monthYear;
    const payrollData = [
      { "Thông tin": "Mã nhân viên",  "Giá trị": payroll.userCode },
      { "Thông tin": "Họ và tên",     "Giá trị": payroll.fullName },
      { "Thông tin": "Số điện thoại", "Giá trị": payroll.phone },
      { "Thông tin": "Chức danh",     "Giá trị": payroll.title || "" },
      { "Thông tin": "Tháng/Năm",     "Giá trị": monthYear },
      { "Thông tin": "", "Giá trị": "" },
      { "Thông tin": "Công chuẩn",                "Giá trị": payroll.standardWorkDays },
      { "Thông tin": "Ngày làm thực tế",          "Giá trị": payroll.actualWorkDays },
      { "Thông tin": "Ngày nghỉ phép",            "Giá trị": payroll.allowedLeaveDays },
      { "Thông tin": "Ngày nghỉ ngoài quy định",  "Giá trị": payroll.unapprovedLeaveDays },
      { "Thông tin": "Số phút đi trễ",            "Giá trị": payroll.lateMinutes },
      { "Thông tin": "Số giờ tăng ca",            "Giá trị": payroll.otHours },
      { "Thông tin": "", "Giá trị": "" },
      { "Thông tin": "Lương cứng",                     "Giá trị": payroll.basicSalaryFixed },
      { "Thông tin": "Phụ cấp",                        "Giá trị": payroll.allowance },
      { "Thông tin": "Phụ cấp ca đêm",                 "Giá trị": payroll.nightShiftAllowance },
      { "Thông tin": "Chuyên cần",                     "Giá trị": payroll.attendanceBonus },
      { "Thông tin": "Tăng ca",                        "Giá trị": payroll.overtimePay },
      { "Thông tin": "Phạt đi trễ",                    "Giá trị": payroll.lateDeduction },
      { "Thông tin": "Phạt nghỉ ngoài quy định",       "Giá trị": payroll.unapprovedLeaveDeduction },
      { "Thông tin": "", "Giá trị": "" },
      { "Thông tin": "Tổng lương",  "Giá trị": payroll.totalSalary },
      { "Thông tin": "Trạng thái", "Giá trị": payroll.status === 'paid' ? 'Đã trả lương' : payroll.status === 'unpaid' ? 'Chưa trả lương' : 'Đã tính' },
    ];
    const shiftsData   = shifts.map(s => ({ "Mã ca": s.shiftCode, "Tên ca": s.shiftName, "Ngày": s.shiftDate, "Giờ bắt đầu": s.startTime, "Giờ kết thúc": s.endTime, "Địa điểm": s.targetName || "", "Trạng thái": s.shiftStatus }));
    const checkinsData = checkins.map(c => ({ "Loại": c.checkType === 'checkin' ? 'Vào ca' : 'Ra ca', "Thời gian": c.checkTime, "Địa điểm": c.targetName || "", "Khoảng cách (m)": c.distanceMeters, "Xác thực khuôn mặt": c.faceVerified ? 'Đã xác thực' : 'Chưa xác thực' }));

    const XLSX     = require('xlsx');
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(payrollData),  'Thông tin lương');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(shiftsData),   'Ca làm');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(checkinsData), 'Chấm công');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="BangLuong_${payroll.userCode}_${monthYear.replace('/', '_')}.xlsx"`);
    res.send(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updatePayrollStatus(req, res) {
  try {
    const payrollId = parseInt(req.params.payrollId, 10);
    const { status } = req.body;
    if (!status || !['paid', 'unpaid'].includes(status)) {
      return res.status(400).json({ error: 'Trạng thái không hợp lệ' });
    }
    const result = await svc.updatePayrollStatus(payrollId, status);
    if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy bản ghi lương', code: 'PAYROLL_NOT_FOUND' });
    if (result.unchanged) return res.status(409).json({ error: `Bảng lương đã ở trạng thái "${status}". Không cần cập nhật.`, code: 'PAYROLL_STATUS_UNCHANGED' });
    auditFromReq(req, { action: 'PAYROLL_STATUS_UPDATE', entity: 'Payroll', entityId: payrollId, summary: `Đổi trạng thái lương #${payrollId} → ${status}`, metadata: { status } });
    res.json({ message: 'Cập nhật trạng thái thành công' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function generatePayroll(req, res) {
  try {
    const { monthYear } = req.body;
    const result        = await svc.generatePayroll(monthYear);
    if (result.invalidMonth)        return res.status(400).json({ error: 'monthYear không hợp lệ. Dạng MM/YYYY' });
    if (result.alreadyPaid)         return res.status(409).json({ error: `Bảng lương tháng ${result.monthYear} đã có bản ghi thanh toán. Không thể tính lại.`, code: 'PAYROLL_ALREADY_PAID' });
    if (result.timesheetNotLocked)  return res.status(409).json({ error: `Chấm công tháng ${result.monthYear} chưa được khóa. Vui lòng khóa chấm công trước khi tính lương.`, code: 'TIMESHEET_NOT_LOCKED' });
    auditFromReq(req, { action: 'PAYROLL_GENERATE', entity: 'Payroll', entityId: monthYear, summary: `Tính lương tháng ${monthYear}` });
    res.json({ message: 'Tính lương thành công' });
  } catch (err) {
    logger.error({ err, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: err.message });
  }
}

module.exports = { listPayroll, exportPayrollBulk, exportPayrollSingle, updatePayrollStatus, generatePayroll };
