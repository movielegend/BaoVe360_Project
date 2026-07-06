'use strict';

const XLSX   = require('xlsx');
const logger = require('../../../../utils/logger');
const createWorkExportService = require('../services/workExport.service');
const { getPool, sql } = require('../../../database/connection');

const svc = createWorkExportService({ getPool, sql });

function autoCols(ws, data) {
  if (!data.length) return;
  const widths = data[0].map((_, ci) =>
    Math.max(...data.map(row => String(row[ci] ?? '').length), 10)
  );
  ws['!cols'] = widths.map(w => ({ wch: Math.min(w + 2, 50) }));
}

async function exportKpi(req, res) {
  try {
    const monthStr = req.query.month || new Date().toISOString().slice(0, 7);
    const result = await svc.kpiData(req.user.id, req.user.role, monthStr);
    if (result.badMonth) return res.status(400).json({ error: 'month phai la YYYY-MM' });
    const { deptRows, empRows, slaRows } = result;

    const PRIORITY_VN = { CRITICAL: 'Khẩn cấp', HIGH: 'Cao', MEDIUM: 'Bình thường', LOW: 'Thấp' };
    const TYPE_VN = { MANAGEMENT: 'Ban QL', DEPARTMENT: 'Phong ban', REQUEST: 'Lien phong' };

    const deptSheet = [
      ['Phòng ban', 'Tổng CV', 'Hoàn thành', 'Tỷ lệ HT (%)', 'Quá hạn', 'Vi phạm SLA', 'Làm lại', 'Điểm TB'],
      ...deptRows.map(r => {
        const rate = r.total > 0 ? ((r.completed / r.total) * 100).toFixed(1) : '0.0';
        return [r.deptName, r.total, r.completed, rate, r.overdue, r.slaBreached, r.rework, r.avgScore ?? ''];
      }),
    ];

    const empSheet = [
      ['Mã NV', 'Họ tên', 'Phòng ban', 'Tổng CV', 'Hoàn thành', 'Tỷ lệ HT (%)', 'Đã hủy', 'Quá hạn', 'Vi phạm SLA', 'Gia hạn', 'Điểm TB'],
      ...empRows.map(r => {
        const rate = r.total > 0 ? ((r.completed / r.total) * 100).toFixed(1) : '0.0';
        return [r.userCode, r.fullName, r.deptName ?? '', r.total, r.completed, rate, r.cancelled, r.overdue, r.slaBreached, r.extensionCount ?? 0, r.avgScore ?? ''];
      }),
    ];

    const slaSheet = [
      ['Mã CV', 'Tiêu đề', 'Ưu tiên', 'Loại', 'Trạng thái', 'Phòng ban', 'Người thực hiện', 'Deadline SLA', 'Ngày tạo'],
      ...slaRows.map(r => [
        r.itemCode, r.title,
        PRIORITY_VN[r.priority] || r.priority,
        TYPE_VN[r.itemType]     || r.itemType,
        r.status, r.deptName ?? '', r.assignedToName ?? '', r.slaDeadline ?? '', r.createdAt ?? '',
      ]),
    ];

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet(deptSheet); autoCols(ws1, deptSheet); XLSX.utils.book_append_sheet(wb, ws1, 'KPI Phong ban');
    const ws2 = XLSX.utils.aoa_to_sheet(empSheet);  autoCols(ws2, empSheet);  XLSX.utils.book_append_sheet(wb, ws2, 'KPI Nhan vien');
    const ws3 = XLSX.utils.aoa_to_sheet(slaSheet);  autoCols(ws3, slaSheet);  XLSX.utils.book_append_sheet(wb, ws3, 'Vi pham SLA');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="kpi-${monthStr}.xlsx"`);
    res.setHeader('Content-Length', buf.length);
    res.send(buf);
  } catch (e) {
    logger.error({ tag: '[V2 GET /export/kpi]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function exportItems(req, res) {
  try {
    const { month, status, type, deptId } = req.query;
    const result = await svc.itemsData(req.user.id, req.user.role, { month, status, type, deptId });

    const PRIORITY_VN = { CRITICAL: 'Khẩn cấp', HIGH: 'Cao', MEDIUM: 'Bình thường', LOW: 'Thấp' };
    const TYPE_VN    = { MANAGEMENT: 'Ban QL', DEPARTMENT: 'Phong ban', REQUEST: 'Lien phong' };
    const STATUS_VN  = {
      NEW: 'Mới', ACCEPTED: 'Đã nhận', PROCESSING: 'Đang làm', PAUSED: 'Tạm dừng',
      WAITING_REVIEW: 'Chờ xem xét', REWORK: 'Làm lại',
      COMPLETED: 'Hoàn thành', CLOSED: 'Đã đóng', CANCELLED: 'Đã hủy',
    };

    const wsData = [
      ['Mã CV', 'Tiêu đề', 'Loại', 'Ưu tiên', 'Trạng thái', 'Tiến độ (%)', 'Phòng ban', 'Người tạo', 'Người thực hiện', 'Deadline', 'Ngày tạo', 'Ngày HT', 'Vi phạm SLA', 'Điểm đánh giá', 'Số lần gia hạn'],
      ...result.rows.map(r => [
        r.itemCode, r.title,
        TYPE_VN[r.itemType]     || r.itemType,
        PRIORITY_VN[r.priority] || r.priority,
        STATUS_VN[r.status]     || r.status,
        r.progress ?? 0, r.deptName ?? '', r.creatorName ?? '', r.assignedToName ?? '',
        r.deadline ?? '', r.createdAt ?? '', r.completedAt ?? '',
        r.slaBreached ? 'Có' : 'Không', r.reviewScore ?? '', r.extensionCount ?? 0,
      ]),
    ];

    const wb  = XLSX.utils.book_new();
    const ws  = XLSX.utils.aoa_to_sheet(wsData); autoCols(ws, wsData);
    XLSX.utils.book_append_sheet(wb, ws, 'Danh sach cong viec');
    const label = month || new Date().toISOString().slice(0, 7);
    const buf   = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="cong-viec-${label}.xlsx"`);
    res.setHeader('Content-Length', buf.length);
    res.send(buf);
  } catch (e) {
    logger.error({ tag: '[V2 GET /export/items]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

module.exports = { exportKpi, exportItems };
