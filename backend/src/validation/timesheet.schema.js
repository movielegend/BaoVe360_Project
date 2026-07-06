'use strict';
const { z } = require('zod');

const monthYearRegex = /^(0[1-9]|1[0-2])\/\d{4}$/;
const monthYearField  = z.string().regex(monthYearRegex, 'monthYear phải có dạng MM/YYYY');

const generateSchema = z.object({
  monthYear: monthYearField,
});

const adjustSchema = z.object({
  adjustedMinutes: z.coerce.number().int().min(0, 'Số phút phải >= 0').max(24 * 60, 'Số phút không được vượt quá 1440'),
  reason:          z.string().trim().min(5, 'Lý do điều chỉnh phải có ít nhất 5 ký tự').max(500),
});

const approveSchema = z.object({
  userId:    z.coerce.number().int().positive('userId phải là số nguyên dương'),
  monthYear: monthYearField,
});

const lockSchema = z.object({
  monthYear: monthYearField,
  userId:    z.coerce.number().int().positive().optional().nullable(),
});

const unlockSchema = z.object({
  monthYear: monthYearField,
  userId:    z.coerce.number().int().positive('userId phải là số nguyên dương'),
});

const userIdParams = z.object({
  userId: z.coerce.number().int().positive('userId phải là số nguyên dương'),
});

const timesheetIdParams = z.object({
  id: z.coerce.number().int().positive('id phải là số nguyên dương'),
});

module.exports = {
  generateSchema, adjustSchema, approveSchema, lockSchema, unlockSchema,
  userIdParams, timesheetIdParams,
};
