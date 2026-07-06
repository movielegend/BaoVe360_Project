'use strict';

const { z } = require('zod');

// GET /api/v2/work/dashboard/kanban — ?deptId=&type=&limit=
const kanbanQuery = z.object({
  deptId: z.coerce.number().int().positive().optional(),
  type:   z.enum(['MANAGEMENT', 'DEPARTMENT', 'REQUEST']).optional(),
  limit:  z.coerce.number().int().min(1).max(50).optional(),
}).catchall(z.unknown());

// GET /api/v2/work/dashboard/calendar — ?month=YYYY-MM
// GET /api/v2/work/export/kpi          — ?month=YYYY-MM
const yearMonthQuery = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'month phải có định dạng YYYY-MM').optional(),
}).catchall(z.unknown());

// GET /api/v2/work/export/items — ?month=&status=&type=&deptId=
const exportItemsQuery = z.object({
  month:  z.string().regex(/^\d{4}-\d{2}$/, 'month phải có định dạng YYYY-MM').optional(),
  status: z.string().optional(),
  type:   z.enum(['MANAGEMENT', 'DEPARTMENT', 'REQUEST']).optional(),
  deptId: z.coerce.number().int().positive().optional(),
}).catchall(z.unknown());

// GET /api/salary/overview — ?month=MM/YYYY
const salaryMonthQuery = z.object({
  month: z.string().regex(/^\d{2}\/\d{4}$/, 'month phải có định dạng MM/YYYY').optional(),
}).catchall(z.unknown());

// Params with :attachId (not :id)
const attachIdParams = z.object({
  attachId: z.coerce.number().int().positive('attachId phải là số nguyên dương'),
});

module.exports = { kanbanQuery, yearMonthQuery, exportItemsQuery, salaryMonthQuery, attachIdParams };
