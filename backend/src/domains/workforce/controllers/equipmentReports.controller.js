'use strict';
const logger = require('../../../../utils/logger');
const { sql, getPool }                  = require('../../../database/connection');
const createEquipmentReportsService     = require('../services/equipmentReports.service');
const { auditFromReq }                  = require('../../../audit/audit');

const equipmentReportsService = createEquipmentReportsService({ getPool, sql });

exports.listReports = async (req, res) => {
  try {
    const rows = await equipmentReportsService.listReports();
    res.json(rows);
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.approveReport = async (req, res) => {
  try {
    const result = await equipmentReportsService.approveReport(parseInt(req.params.id, 10), req.user.id);
    if (result.notFound)        return res.status(404).json({ error: 'Không tìm thấy báo cáo thiết bị', code: 'REPORT_NOT_FOUND' });
    if (result.alreadyProcessed) return res.status(409).json({ error: `Báo cáo đã được xử lý (${result.status}). Không thể thay đổi.`, code: 'REPORT_ALREADY_PROCESSED' });
    auditFromReq(req, { action: 'EQUIPMENT_REPORT_APPROVE', entity: 'EquipmentReport', entityId: req.params.id, summary: `Duyệt báo cáo sự cố thiết bị #${req.params.id}` });
    res.json({ message: 'Duyệt báo cáo thành công' });
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.rejectReport = async (req, res) => {
  try {
    const { reason } = req.body;
    const result = await equipmentReportsService.rejectReport(parseInt(req.params.id, 10), req.user.id, reason);
    if (result.notFound)        return res.status(404).json({ error: 'Không tìm thấy báo cáo thiết bị', code: 'REPORT_NOT_FOUND' });
    if (result.alreadyProcessed) return res.status(409).json({ error: `Báo cáo đã được xử lý (${result.status}). Không thể thay đổi.`, code: 'REPORT_ALREADY_PROCESSED' });
    auditFromReq(req, { action: 'EQUIPMENT_REPORT_REJECT', entity: 'EquipmentReport', entityId: req.params.id, summary: `Từ chối báo cáo sự cố thiết bị #${req.params.id}`, metadata: { reason: reason || null } });
    res.json({ message: 'Từ chối báo cáo thành công' });
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};
