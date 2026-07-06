'use strict';

const logger = require('../../../../utils/logger');
const createDepartmentsService = require('../services/departments.service');
const { getPool, sql } = require('../../../database/connection');

const svc = createDepartmentsService({ getPool, sql });

async function listDepartments(req, res) {
  try {
    const result = await svc.listDepartments(req.user.id, req.user.role, { all: req.query.scope === 'all' });
    res.json(result);
  } catch (e) {
    logger.error({ tag: '[V2 GET /departments]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function createDepartment(req, res) {
  try {
    const result = await svc.createDepartment(req.body || {}, req.user.id);
    if (result.badName)    return res.status(400).json({ error: 'Tên phòng ban không được để trống' });
    if (result.dupCode)    return res.status(409).json({ error: 'Mã phòng ban đã tồn tại' });
    if (result.badLeader)  return res.status(400).json({ error: 'Trưởng phòng không hợp lệ' });
    res.status(201).json(result.dept);
  } catch (e) {
    logger.error({ tag: '[V2 POST /departments]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function getDepartmentById(req, res) {
  try {
    const deptId = parseInt(req.params.id);
    if (isNaN(deptId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.getDepartmentById(deptId, req.user.id, req.user.role);
    if (result.forbidden) return res.status(403).json({ error: 'Không có quyền xem phòng ban này' });
    if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy phòng ban' });
    res.json(result.dept);
  } catch (e) {
    logger.error({ tag: '[V2 GET /departments/:id]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function updateDepartment(req, res) {
  try {
    const deptId = parseInt(req.params.id);
    if (isNaN(deptId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.updateDepartment(deptId, req.body || {});
    if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy phòng ban' });
    if (result.dupCode)   return res.status(409).json({ error: 'Mã phòng ban đã tồn tại' });
    if (result.badLeader) return res.status(400).json({ error: 'Trưởng phòng không hợp lệ' });
    if (result.noChanges) return res.status(400).json({ error: 'Không có thông tin cần cập nhật' });
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[V2 PUT /departments/:id]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function deleteDepartment(req, res) {
  try {
    const deptId = parseInt(req.params.id);
    if (isNaN(deptId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.deleteDepartment(deptId);
    if (result.hasMembers) return res.status(409).json({ error: 'Phòng ban còn nhân viên, không thể xóa' });
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[V2 DELETE /departments/:id]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function listMembers(req, res) {
  try {
    const deptId = parseInt(req.params.id);
    if (isNaN(deptId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.listMembers(deptId, req.user.id, req.user.role);
    if (result.forbidden) return res.status(403).json({ error: 'Không có quyền' });
    res.json(result.members);
  } catch (e) {
    logger.error({ tag: '[V2 GET /departments/:id/members]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function addMember(req, res) {
  try {
    const deptId = parseInt(req.params.id);
    if (isNaN(deptId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const { userId } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'Thiếu userId' });
    const uid = parseInt(userId);
    if (isNaN(uid)) return res.status(400).json({ error: 'userId không hợp lệ' });

    const result = await svc.addMember(deptId, uid);
    if (result.notFound)     return res.status(404).json({ error: 'Không tìm thấy phòng ban' });
    if (result.userNotFound) return res.status(404).json({ error: 'Không tìm thấy người dùng' });
    res.json({ ok: true, message: `Đã thêm ${result.fullName} vào phòng ban` });
  } catch (e) {
    logger.error({ tag: '[V2 POST /departments/:id/members]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function removeMember(req, res) {
  try {
    const deptId = parseInt(req.params.id);
    const userId = parseInt(req.params.uid);
    if (isNaN(deptId) || isNaN(userId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.removeMember(deptId, userId);
    if (result.notFound) return res.status(404).json({ error: 'Người dùng không thuộc phòng ban này' });
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[V2 DELETE /departments/:id/members/:uid]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function getDeptKpi(req, res) {
  try {
    const deptId = parseInt(req.params.id);
    if (isNaN(deptId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.getDeptKpi(deptId, req.user.id, req.user.role);
    if (result.forbidden) return res.status(403).json({ error: 'Không có quyền' });
    res.json(result.kpi);
  } catch (e) {
    logger.error({ tag: '[V2 GET /departments/:id/kpi]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

module.exports = { listDepartments, createDepartment, getDepartmentById, updateDepartment, deleteDepartment, listMembers, addMember, removeMember, getDeptKpi };
