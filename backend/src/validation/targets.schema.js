'use strict';

const { z } = require('zod');

const createTargetSchema = z.object({
  name:         z.string().trim().min(1, 'Tên mục tiêu không được để trống'),
  address:      z.string().optional().nullable(),
  latitude:     z.coerce.number().optional(),
  longitude:    z.coerce.number().optional(),
  radiusMeters: z.coerce.number().int().positive().optional(),
  ratePerHour:  z.coerce.number().positive().optional(),
});

const updateTargetSchema = createTargetSchema.partial();

const assignTargetSchema = z.object({
  userId:   z.coerce.number().int().positive('userId phải là số nguyên dương'),
  targetId: z.coerce.number().int().positive('targetId phải là số nguyên dương'),
});

module.exports = { createTargetSchema, updateTargetSchema, assignTargetSchema };
