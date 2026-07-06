'use strict';
const { getPool, sql }                  = require('../../../database/connection');
const createPendingRegistrationsService = require('../services/pendingRegistrations.service');
const { auditFromReq }                  = require('../../../audit/audit');

module.exports = function createPendingRegistrationsController({ broadcastNotification }) {
  const svc = createPendingRegistrationsService({ getPool, sql });

  async function listPending(req, res) {
    try {
      const items = await svc.listPending();
      res.json({ success: true, data: items });
    } catch (err) {
      req.log.error({ tag: '[PENDING_LIST]', err });
      res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
    }
  }

  async function approvePending(req, res) {
    try {
      const id         = parseInt(req.params.id, 10);
      const adminId    = req.user.id;
      const result     = await svc.approvePending(id, adminId, req.body || {});
      if (result.notFound)          return res.status(404).json({ success: false, message: 'Không tìm thấy đơn đăng ký' });
      if (result.error)             return res.status(result.status || 400).json({ success: false, message: result.error });
      if (result.conflict)          return res.status(409).json({ success: false, conflict: true, deletedUser: result.deletedUser, message: 'Số điện thoại/CCCD này từng thuộc một tài khoản đã xóa' });
      if (result.notif)             broadcastNotification(result.notif);
      auditFromReq(req, { action: 'REGISTRATION_APPROVE', entity: 'PendingRegistration', entityId: id, summary: `Duyệt đăng ký #${id}`, metadata: { resolution: req.body?.resolution || null, departmentId: req.body?.departmentId || null } });
      res.json({ success: true, message: result.message || 'Duyệt tài khoản thành công', faceWarning: result.faceWarning || null });
    } catch (err) {
      req.log.error({ tag: '[PENDING_APPROVE]', err });
      res.status(500).json({ success: false, message: 'Lỗi máy chủ khi duyệt đăng ký' });
    }
  }

  async function rejectPending(req, res) {
    try {
      const id      = parseInt(req.params.id, 10);
      const adminId = req.user.id;
      const reason  = req.body.reason || '';
      const result  = await svc.rejectPending(id, adminId, reason);
      if (result.notFound)         return res.status(404).json({ success: false, message: 'Không tìm thấy đơn đăng ký' });
      if (result.alreadyProcessed) return res.status(400).json({ success: false, message: 'Đơn đăng ký đã được xử lý' });
      if (result.notif) broadcastNotification(result.notif);
      auditFromReq(req, { action: 'REGISTRATION_REJECT', entity: 'PendingRegistration', entityId: id, summary: `Từ chối đăng ký #${id}`, metadata: { reason: reason || null } });
      res.json({ success: true, message: 'Đã từ chối đăng ký' });
    } catch (err) {
      req.log.error({ tag: '[PENDING_REJECT]', err });
      res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
    }
  }

  return { listPending, approvePending, rejectPending };
};
