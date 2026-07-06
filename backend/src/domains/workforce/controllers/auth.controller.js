'use strict';
const logger = require('../../../../utils/logger');
const { sendError } = require('../../../../utils/httpError');
const { getPool, sql }   = require('../../../database/connection');
const createAuthService  = require('../services/auth.service');
const { auditFromReq }   = require('../../../audit/audit');

module.exports = function createAuthController({ broadcastNotification }) {
  const svc = createAuthService({ getPool, sql });

  async function login(req, res) {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const device   = req.headers['user-agent'] || null;
    try {
      const result = await svc.login(req.body.phone, req.body.password, clientIp, device);
      if (result.rateLimited) return res.status(429).json({ error: `Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau ${result.mins} phút.` });
      if (result.notFound || result.badPassword) return res.status(400).json({ error: 'Số điện thoại hoặc mật khẩu không đúng' });
      if (result.notApproved) return res.status(400).json({ error: 'Tài khoản chưa được duyệt' });
      res.json({ token: result.token, user: result.user });
    } catch (e) {
      logger.error({ tag: '[LOGIN]', err: e, requestId: req.id });
      res.status(500).json({ error: 'Đăng nhập thất bại, vui lòng thử lại' });
    }
  }

  async function register(req, res) {
    try {
      const result = await svc.register(req.body);
      if (result.dupPhone)  return res.status(400).json({ error: 'Số điện thoại đã được đăng ký hoặc đang chờ duyệt' });
      if (result.dupIdCard) return res.status(400).json({ error: 'Số CCCD đã được đăng ký hoặc đang chờ duyệt' });
      if (result.notif) { try { broadcastNotification(result.notif); } catch {} }
      res.json({ message: 'Đăng ký thành công, vui lòng chờ admin duyệt' });
    } catch (e) {
      return sendError(res, e, 'Đăng ký thất bại, vui lòng thử lại');
    }
  }

  async function registerWithImages(req, res) {
    try {
      const { fullName, phone, email, password, idCard } = req.body;
      if (!fullName?.trim() || !phone?.trim() || !idCard?.trim() || !password) {
        return res.status(400).json({ error: 'Vui lòng nhập đầy đủ thông tin đăng ký' });
      }
      if (!/^[0-9]{10}$/.test(String(phone).trim())) {
        return res.status(400).json({ error: 'Số điện thoại phải có 10 số' });
      }
      if (!/^[0-9]{12}$/.test(String(idCard).trim())) {
        return res.status(400).json({ error: 'Số CCCD phải có 12 số' });
      }

      const result = await svc.registerWithImages({ fullName, phone, email, password, idCard }, req.files);
      if (result.invalidEmail)       return res.status(400).json({ error: 'Email không hợp lệ' });
      if (result.missingIdCardPhoto) return res.status(400).json({ error: 'Thiếu ảnh CCCD mặt trước hoặc mặt sau.' });
      if (result.missingFacePhoto)   return res.status(400).json({ error: 'Thiếu ảnh cá nhân (ảnh đại diện). Vui lòng chụp ảnh cá nhân.' });
      if (result.missingAnglePhotos) return res.status(400).json({ error: 'Thiếu ảnh khuôn mặt 3 góc. Vui lòng hoàn thành đăng ký khuôn mặt.' });
      if (result.dupPhone)           return res.status(400).json({ error: 'Số điện thoại đã được đăng ký hoặc đang chờ duyệt' });
      if (result.dupEmail)           return res.status(400).json({ error: 'Email đã được sử dụng hoặc đang chờ duyệt' });
      if (result.dupIdCard)          return res.status(400).json({ error: 'Số CCCD đã được đăng ký và sử dụng' });
      if (result.dupIdPending)       return res.status(400).json({ error: 'Số CCCD đã được đăng ký và đang chờ duyệt' });
      if (result.faceQualityFailed) {
        return res.status(422).json({ ok: false, failedAngle: result.angle, error: result.errorMsg, reason: result.reason });
      }
      if (result.notif) {
        try { broadcastNotification(result.notif); } catch {}
      }
      res.json({ message: 'Đăng ký thành công, vui lòng chờ admin duyệt' });
    } catch (e) {
      if (e.message?.includes('UNIQUE KEY') || e.message?.includes('duplicate key')) {
        logger.warn({ tag: '[REGISTER]', msg: 'duplicate key conflict', err: e, requestId: req.id });
        return res.status(400).json({ error: 'Số CCCD hoặc số điện thoại đã được đăng ký' });
      }
      return sendError(res, e, 'Đăng ký thất bại, vui lòng thử lại');
    }
  }

  async function validateFaceQuality(req, res) {
    try {
      const buffer = req.file?.buffer;
      if (!buffer?.length) return res.status(400).json({ ok: false, error: 'Thiếu ảnh. Vui lòng chụp lại.' });
      const angle  = req.body?.angle || 'front';
      logger.debug({ tag: '[VALIDATE_FACE]', msg: 'incoming', angle, size: buffer.length });
      const result = await svc.validateFaceQuality(buffer, angle);
      if (!result.ok) {
        logger.info({ tag: '[VALIDATE_FACE]', msg: 'FAIL', angle, reason: result.reason });
        return res.status(422).json({ ok: false, reason: result.reason, error: result.errorMsg });
      }
      logger.info({ tag: '[VALIDATE_FACE]', msg: 'OK', angle, faceConfidence: result.faceConfidence });
      res.json({ ok: true, faceConfidence: result.faceConfidence });
    } catch (e) {
      logger.error({ tag: '[VALIDATE_FACE]', err: e, requestId: req.id });
      res.status(500).json({ ok: false, error: 'Lỗi server khi kiểm tra ảnh.' });
    }
  }

  async function forgotPassword(req, res) {
    try {
      const { phone, idCard, newPassword } = req.body;
      const phoneInput = String(phone  || '').trim();
      const idCardNorm = String(idCard || '').trim();
      if (!/^[0-9]{10}$/.test(phoneInput)) return res.status(400).json({ error: 'Số điện thoại phải có 10 số' });
      if (!/^[0-9]{12}$/.test(idCardNorm)) return res.status(400).json({ error: 'Số CCCD phải có 12 số' });
      if (!newPassword || String(newPassword).length < 6) return res.status(400).json({ error: 'Mật khẩu mới tối thiểu 6 ký tự' });

      const result = await svc.forgotPassword(phoneInput, idCardNorm, newPassword);
      if (result.rateLimited) return res.status(429).json({ error: `Thử quá nhiều lần. Vui lòng thử lại sau ${result.mins} phút hoặc liên hệ quản trị viên.` });
      if (result.notFound)    return res.status(400).json({ error: 'Số điện thoại và CCCD không khớp tài khoản. Kiểm tra lại hoặc liên hệ quản trị viên.' });
      if (result.notApproved) return res.status(400).json({ error: 'Tài khoản chưa được duyệt. Vui lòng liên hệ quản trị viên.' });
      res.json({ message: 'Đổi mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.' });
    } catch (e) {
      return sendError(res, e, 'Đổi mật khẩu thất bại, vui lòng thử lại');
    }
  }

  async function changePassword(req, res) {
    try {
      const { oldPassword, newPassword } = req.body;
      const clientIp = req.ip || req.socket?.remoteAddress || null;
      const device   = req.headers['user-agent'] || null;
      const result = await svc.changePassword(req.user.id, oldPassword, newPassword, { ip: clientIp, device });
      if (result.notFound)       return res.status(401).json({ error: 'Tài khoản không tồn tại' });
      if (result.badOldPassword) return res.status(400).json({ error: 'Mật khẩu cũ không đúng' });
      // SEC-03: token cũ đã bị vô hiệu; trả token mới để phiên hiện tại tiếp tục hoạt động.
      auditFromReq(req, { action: 'PASSWORD_CHANGE', entity: 'User', entityId: req.user.id, summary: 'Đổi mật khẩu — thu hồi các phiên khác' });
      res.json({ message: 'Đổi mật khẩu thành công', token: result.token });
    } catch (e) {
      return sendError(res, e, 'Đổi mật khẩu thất bại, vui lòng thử lại');
    }
  }

  async function profile(req, res) {
    try {
      const user = await svc.getProfile(req.user.id);
      if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
      res.json(user);
    } catch (e) {
      return sendError(res, e, 'Không thể tải thông tin tài khoản, vui lòng thử lại');
    }
  }

  return { login, register, registerWithImages, validateFaceQuality, forgotPassword, changePassword, profile };
};
