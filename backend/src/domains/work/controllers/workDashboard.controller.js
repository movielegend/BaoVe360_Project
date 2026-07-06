'use strict';

const logger = require('../../../../utils/logger');
const createWorkDashboardService = require('../services/workDashboard.service');
const { getPool, sql } = require('../../../database/connection');

const svc = createWorkDashboardService({ getPool, sql });

async function adminDashboard(req, res) {
  try {
    const result = await svc.adminDashboard();
    res.json(result);
  } catch (e) {
    logger.error({ tag: '[V2 GET /dashboard/admin]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function leaderDashboard(req, res) {
  try {
    if (!['admin','leader'].includes(req.user.role)) return res.status(403).json({ error: 'Khong co quyen' });
    const result = await svc.leaderDashboard(req.user.id);
    res.json(result);
  } catch (e) {
    logger.error({ tag: '[V2 GET /dashboard/leader]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function employeeDashboard(req, res) {
  try {
    const result = await svc.employeeDashboard(req.user.id);
    res.json(result);
  } catch (e) {
    logger.error({ tag: '[V2 GET /dashboard/employee]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function kpiDepartments(req, res) {
  try {
    const result = await svc.kpiDepartments();
    res.json(result);
  } catch (e) {
    logger.error({ tag: '[V2 GET /kpi/departments]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function kpiLeaders(req, res) {
  try {
    const result = await svc.kpiLeaders();
    res.json(result);
  } catch (e) {
    logger.error({ tag: '[V2 GET /kpi/leaders]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function kpiEmployees(req, res) {
  try {
    const result = await svc.kpiEmployees(req.user.id, req.user.role);
    res.json(result);
  } catch (e) {
    logger.error({ tag: '[V2 GET /kpi/employees]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function kpiUser(req, res) {
  try {
    const uid = parseInt(req.params.id);
    if (isNaN(uid)) return res.status(400).json({ error: 'ID khong hop le' });
    const result = await svc.kpiUser(uid, req.user.id, req.user.role);
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen' });
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay nguoi dung' });
    res.json({ user: result.user, summary: result.summary, byType: result.byType, recentCompleted: result.recentCompleted });
  } catch (e) {
    logger.error({ tag: '[V2 GET /kpi/users/:id]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function kanban(req, res) {
  try {
    const { deptId, type, limit } = req.query;
    const result = await svc.kanban(req.user.id, req.user.role, deptId, type, limit);
    res.json(result);
  } catch (e) {
    logger.error({ tag: '[V2 GET /dashboard/kanban]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function calendar(req, res) {
  try {
    const monthStr = req.query.month || new Date().toISOString().slice(0, 7);
    const result = await svc.calendar(req.user.id, req.user.role, monthStr);
    if (result.badMonth) return res.status(400).json({ error: 'month phai la YYYY-MM' });
    res.json({ month: monthStr, byDate: result.byDate });
  } catch (e) {
    logger.error({ tag: '[V2 GET /dashboard/calendar]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

module.exports = { adminDashboard, leaderDashboard, employeeDashboard, kpiDepartments, kpiLeaders, kpiEmployees, kpiUser, kanban, calendar };
