'use strict';

const { z } = require('zod');

const updateUserSchema = z.object({
  fullName: z.string().trim().optional().nullable(),
  phone:    z.string().trim().optional().nullable(),
  email:    z.string().trim().optional().nullable(),
  idCard:   z.string().trim().optional().nullable(),
  role:     z.enum(['admin', 'leader', 'employee']).optional().nullable(),
  title:    z.string().trim().optional().nullable(),
  departmentId: z.coerce.number().int().positive().optional().nullable(),
  joinDate: z.string().optional().nullable(),
}).partial();

module.exports = { updateUserSchema };
