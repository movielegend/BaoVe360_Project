'use strict';
const logger = require('../../../../utils/logger');
const { getPool, sql }    = require('../../../database/connection');
const createUsersService  = require('../services/users.service');
const { auditFromReq }    = require('../../../audit/audit');

const svc = createUsersService({ getPool, sql });

exports.getSystemConfig = async (req, res) => {
  try {
    res.json(await svc.getSystemConfig());
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.updateSystemConfig = async (req, res) => {
  try {
    res.json(await svc.updateSystemConfig(req.body));
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.listUsers = async (req, res) => {
  try {
    res.json(await svc.listUsers(req.user.id, req.user.role));
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.listLeaders = async (req, res) => {
  try {
    res.json(await svc.listLeaders());
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.getUserById = async (req, res) => {
  try {
    const userId = parseInt(req.params.id, 10);
    if (isNaN(userId)) return res.status(400).json({ error: 'Invalid user id' });
    const result = await svc.getUserById(userId, req.user.id, req.user.role);
    if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy nhân viên' });
    res.json(result.user);
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.approveUser = async (req, res) => {
  try {
    await svc.approveUser(req.params.id);
    auditFromReq(req, { action: 'USER_APPROVE', entity: 'User', entityId: req.params.id, summary: `Duyệt tài khoản #${req.params.id}` });
    res.json({ message: 'Duyệt tài khoản thành công' });
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const userId = parseInt(req.params.id, 10);
    if (isNaN(userId)) return res.status(400).json({ error: 'Invalid user id' });
    const result = await svc.deleteUser(userId, req.user.id);
    if (result.selfDelete)   return res.status(400).json({ error: 'Không thể xóa chính tài khoản admin đang đăng nhập' });
    if (result.notFound)     return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
    if (result.adminTarget)  return res.status(400).json({ error: 'Không thể xóa tài khoản admin' });
    auditFromReq(req, { action: 'USER_DELETE', entity: 'User', entityId: userId, summary: `Xóa (soft-delete) tài khoản #${userId}` });
    res.json({ message: 'Xóa tài khoản thành công' });
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.updateUser = async (req, res) => {
  try {
    const result = await svc.updateUser(req.params.id, req.body);
    if (result.invalidEmail) return res.status(400).json({ error: 'Email không hợp lệ' });
    if (result.invalidDepartment) return res.status(400).json({ error: 'Phòng ban không hợp lệ hoặc chưa active' });
    if (result.departmentRequired) return res.status(400).json({ error: 'Nhân viên/trưởng nhóm phải thuộc một phòng ban' });
    if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy nhân viên' });
    auditFromReq(req, { action: 'USER_UPDATE', entity: 'User', entityId: req.params.id, summary: `Cập nhật hồ sơ nhân viên #${req.params.id}`, metadata: { changes: req.body } });
    res.json({ message: 'Cập nhật thông tin nhân viên thành công' });
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};
