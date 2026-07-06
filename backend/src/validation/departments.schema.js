'use strict';

const { z } = require('zod');

const createDeptSchema = z.object({
  name:        z.string().trim().min(1, 'Tên phòng ban không được để trống'),
  code:        z.string().trim().optional().nullable(),
  description: z.string().optional().nullable(),
  color:       z.string().optional().nullable(),
  iconName:    z.string().optional().nullable(),
  leaderId:    z.coerce.number().int().positive().optional().nullable(),
  sortOrder:   z.coerce.number().int().optional(),
});

const updateDeptSchema = createDeptSchema.partial().extend({
  isActive: z.boolean().optional(),
});

const addMemberSchema = z.object({
  userId: z.coerce.number().int().positive('userId phải là số nguyên dương'),
});

module.exports = { createDeptSchema, updateDeptSchema, addMemberSchema };
