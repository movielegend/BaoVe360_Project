'use strict';
const logger = require('../../../../utils/logger');
const { sql, getPool }     = require('../../../database/connection');
const createSalaryService  = require('../services/salary.service');

const salaryService = createSalaryService({ getPool, sql });

exports.getSalaryOverview = async (req, res) => {
  try {
    logger.info({ tag: '[SALARY_OVERVIEW]', msg: 'START', userId: req.user.id, requestId: req.id });
    let { month } = req.query;
    if (!month) {
      const now = new Date();
      const m   = String(now.getMonth() + 1).padStart(2, '0');
      const y   = now.getFullYear();
      month     = `${m}/${y}`;
      logger.info({ tag: '[SALARY_OVERVIEW]', msg: 'no month provided, defaulting', month });
    }
    logger.info({ tag: '[SALARY_OVERVIEW]', msg: 'querying', userId: req.user.id, month });
    const row = await salaryService.getSalaryOverview(req.user.id, month);
    logger.info({ tag: '[SALARY_OVERVIEW]', msg: 'END', found: row ? 1 : 0 });
    if (row) return res.json(row);
    res.status(404).json({ error: 'Chưa có dữ liệu lương. Vui lòng liên hệ quản trị viên để tạo bảng lương.' });
  } catch (e) {
    logger.error({ tag: '[SALARY OVERVIEW] ERROR:', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.getSalaryDetail = async (req, res) => {
  try {
    logger.info({ tag: '[SALARY_DETAIL]', msg: 'START', userId: req.user.id, requestId: req.id });
    const rows = await salaryService.getSalaryDetail(req.user.id);
    logger.info({ tag: '[SALARY_DETAIL]', msg: 'found records', count: rows.length });
    res.json(rows);
  } catch (e) {
    logger.error({ tag: '[SALARY DETAIL] Error:', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};
