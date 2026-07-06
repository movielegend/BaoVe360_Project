'use strict';

const { z } = require('zod');

// ── Shared param schemas ────────────────────────────────────────────────────

const idParams = z.object({
  id: z.coerce.number().int().positive('ID phải là số nguyên dương'),
});

const userIdParams = z.object({
  userId: z.coerce.number().int().positive('userId phải là số nguyên dương'),
});

// monthYear: MM/YYYY
const monthYearString = z
  .string()
  .regex(/^\d{2}\/\d{4}$/, 'Tháng/Năm phải có định dạng MM/YYYY');

// yearMonth: YYYY-MM (used in work domain exports)
const yearMonthString = z
  .string()
  .regex(/^\d{4}-\d{2}$/, 'Năm-Tháng phải có định dạng YYYY-MM');

const dualIdParams = z.object({
  id:  z.coerce.number().int().positive('ID phải là số nguyên dương'),
  cid: z.coerce.number().int().positive('cid phải là số nguyên dương'),
});

const tripleIdParams = z.object({
  id:  z.coerce.number().int().positive('ID phải là số nguyên dương'),
  cid: z.coerce.number().int().positive('cid phải là số nguyên dương'),
  iid: z.coerce.number().int().positive('iid phải là số nguyên dương'),
});

const memberParams = z.object({
  id:  z.coerce.number().int().positive('ID phải là số nguyên dương'),
  uid: z.coerce.number().int().positive('uid phải là số nguyên dương'),
});

module.exports = { idParams, userIdParams, monthYearString, yearMonthString, dualIdParams, tripleIdParams, memberParams };
