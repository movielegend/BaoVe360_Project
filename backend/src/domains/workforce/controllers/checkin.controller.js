'use strict';
const { getPool, sql }      = require('../../../database/connection');
const createCheckinService  = require('../services/checkin.service');
const { auditFromReq }      = require('../../../audit/audit');

module.exports = function createCheckinController({ emitToAdmins, emitToUser }) {
  const svc = createCheckinService({ getPool, sql });

  async function submitCheckin(req, res) {
    try {
      const userId = req.user.id;
      const result = await svc.submitCheckin({ userId, body: req.body });

      if (result.verifyFailed) {
        return res.status(result.status || 400).json({
          success: false,
          message: result.error,
          code:            result.code,
          gpsDistance:     result.gpsDistance,
          faceCount:       result.faceCount,
          faceQuality:     result.faceQuality,
          faceDistance:    result.faceDistance,
          faceSimilarity:  result.faceSimilarity,
          verification:    result.verification,
        });
      }
      if (result.photoSaveFailed) return res.status(500).json({ success: false, message: 'Lỗi lưu ảnh' });
      if (result.conflict)        return res.status(409).json({ success: false, message: 'Chấm công trùng lặp trong khoảng thời gian ngắn, vui lòng thử lại.' });

      const { newCheckIn, checkType, lat, lng, verificationScore } = result;
      emitToAdmins('checkin:new', newCheckIn);
      emitToUser(userId, 'checkin:new', newCheckIn);
      if (checkType === 'checkout') {
        emitToAdmins('location:offline', { userId });
        emitToUser(userId, 'location:offline', { userId });
      } else if (checkType === 'checkin') {
        emitToAdmins('location:online', { userId, lat, lng });
      }
      res.json({ success: true, message: `${checkType === 'checkin' ? 'Check-in' : 'Check-out'} thành công`, data: newCheckIn, verificationScore });
    } catch (err) {
      req.log.error({ tag: '[CHECKIN_SUBMIT]', err });
      res.status(500).json({ success: false, message: 'Lỗi máy chủ khi chấm công' });
    }
  }

  async function getTodayStatus(req, res) {
    try {
      const data = await svc.getTodayStatus(req.user.id);
      res.json({ success: true, data });
    } catch (err) {
      req.log.error({ tag: '[CHECKIN_STATUS]', err });
      res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
    }
  }

  async function getMyHistory(req, res) {
    try {
      const monthYear = req.query.month;
      const records   = await svc.getMyHistory(req.user.id, monthYear);
      res.json({ success: true, data: records });
    } catch (err) {
      req.log.error({ tag: '[CHECKIN_MY_HISTORY]', err });
      res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
    }
  }

  async function getUserHistory(req, res) {
    try {
      const targetUserId = parseInt(req.params.userId, 10);
      if (isNaN(targetUserId)) return res.status(400).json({ success: false, message: 'Invalid user id' });
      const monthYear = req.query.monthYear;

      if (req.user.role === 'leader') {
        const pool = await getPool();
        const me     = await pool.request().input('id',  sql.Int, req.user.id).query('SELECT departmentId FROM Users WHERE id = @id');
        const target = await pool.request().input('uid', sql.Int, targetUserId).query('SELECT departmentId, role FROM Users WHERE id = @uid');
        const myDeptId = me.recordset[0]?.departmentId;
        const u      = target.recordset[0];
        if (u?.role !== 'employee' || !myDeptId || u?.departmentId !== myDeptId) {
          return res.status(403).json({ success: false, message: 'Không có quyền xem nhân viên ngoài phòng ban' });
        }
      }

      const result = await svc.getUserHistory({ userId: req.user.id, targetUserId, monthYear, role: req.user.role });
      res.json({ success: true, data: result.checkIns, approvedLeaveDates: result.approvedLeaveDates });
    } catch (err) {
      req.log.error({ tag: '[CHECKIN_USER_HISTORY]', err });
      res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
    }
  }

  async function getAdminHistory(req, res) {
    try {
      const monthYear = req.query.month;
      const records   = await svc.getAdminHistory(monthYear);
      res.json({ success: true, data: records });
    } catch (err) {
      req.log.error({ tag: '[CHECKIN_ADMIN_HISTORY]', err });
      res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
    }
  }

  async function deleteCheckin(req, res) {
    try {
      const id     = parseInt(req.params.id, 10);
      const result = await svc.deleteCheckin(id, req.user.id);
      if (result.notFound) return res.status(404).json({ success: false, message: 'Không tìm thấy bản ghi chấm công' });
      emitToAdmins('checkin:deleted', { id });
      auditFromReq(req, { action: 'CHECKIN_DELETE', entity: 'CheckIn', entityId: id, summary: `Xóa chấm công #${id} của NV #${result.deleted?.userId ?? '?'}`, metadata: result.deleted || null });
      res.json({ success: true, message: 'Đã xóa bản ghi chấm công' });
    } catch (err) {
      req.log.error({ tag: '[CHECKIN_DELETE]', err });
      res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
    }
  }

  return { submitCheckin, getTodayStatus, getMyHistory, getUserHistory, getAdminHistory, deleteCheckin };
};
