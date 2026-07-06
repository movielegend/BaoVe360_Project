'use strict';

const { z } = require('zod');

const hhmm = z.string().regex(/^\d{2}:\d{2}$/, 'Giờ phải có định dạng HH:MM');

const createShiftSchema = z.object({
  name:         z.string().trim().min(1, 'Tên ca không được để trống'),
  startTime:    hhmm,
  endTime:      hhmm,
  isNightShift: z.boolean().optional(),
  isOvertime:   z.boolean().optional(),
  targetId:     z.coerce.number().int().positive().optional().nullable(),
  userId:       z.coerce.number().int().positive().optional().nullable(),
  shiftDate:    z.string().optional().nullable(),
  shiftDates:   z.array(z.string()).optional(),
  status:       z.string().optional(),
  skipWarnings: z.boolean().optional(),
});

const updateShiftSchema = createShiftSchema.partial();

// POST /api/shift-templates
const createShiftTemplateSchema = z.object({
  name:         z.string().trim().min(1, 'Tên ca không được để trống'),
  startTime:    hhmm,
  endTime:      hhmm,
  isNightShift: z.boolean().optional(),
});

// PUT /api/shift-templates/:id
const updateShiftTemplateSchema = createShiftTemplateSchema.partial();

// POST /api/shift-assignments
const shiftAssignmentsBodySchema = z.object({
  monthYear:   z
    .string()
    .regex(/^\d{2}\/\d{4}$/, 'monthYear phải có định dạng MM/YYYY'),
  assignments: z
    .array(z.object({
      userId:          z.coerce.number().int().positive(),
      shiftTemplateId: z.coerce.number().int().positive(),
      targetId:        z.coerce.number().int().positive().optional().nullable(),
      overtimeHours:   z.coerce.number().optional(),
    }))
    .min(1, 'Cần ít nhất 1 nhân viên phân công'),
});

// DELETE /api/shift-assignments (body with monthYear)
const deleteShiftAssignmentsBodySchema = z.object({
  monthYear: z
    .string()
    .regex(/^\d{2}\/\d{4}$/, 'monthYear phải có định dạng MM/YYYY'),
});

module.exports = {
  hhmm,
  createShiftSchema,
  updateShiftSchema,
  createShiftTemplateSchema,
  updateShiftTemplateSchema,
  shiftAssignmentsBodySchema,
  deleteShiftAssignmentsBodySchema,
};
