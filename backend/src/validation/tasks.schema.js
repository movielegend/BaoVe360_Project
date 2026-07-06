'use strict';

const { z } = require('zod');

const taskPriority = z.enum(['normal', 'high', 'urgent', 'low']).optional();

const createTaskSchema = z.object({
  title:         z.string().trim().min(1, 'Tiêu đề công việc không được để trống'),
  description:   z.string().optional().nullable(),
  priority:      taskPriority,
  ownerId:       z.coerce.number().int().positive().optional().nullable(),
  departmentId:  z.coerce.number().int().positive().optional().nullable(),
  locationNote:  z.string().optional().nullable(),
  deadline:      z.string().optional().nullable(),
  scheduledDate: z.string().optional().nullable(),
  startTime:     z.string().optional().nullable(),
  endTime:       z.string().optional().nullable(),
  sla:           z.string().optional().nullable(),
  requiresPhoto: z.boolean().optional(),
  requiresGPS:   z.boolean().optional(),
});

const updateTaskSchema = createTaskSchema.omit({ title: true }).extend({
  title:    z.string().trim().min(1).optional(),
  isActive: z.boolean().optional(),
}).partial();

const taskNoteSchema = z.object({
  note: z.string().optional().nullable(),
});

const completeTaskSchema = z.object({
  note:               z.string().optional().nullable(),
  completionPhotoUri: z.string().optional().nullable(),
});

const extendRequestSchema = z.object({
  reason:      z.string().trim().min(1, 'Lý do gia hạn không được để trống'),
  newDeadline: z.string().trim().min(1, 'Hạn mới không được để trống'),
});

const reviewExtensionSchema = z.object({
  approved: z.boolean({ required_error: 'Thiếu quyết định duyệt/từ chối' }),
  note:     z.string().optional().nullable(),
});

module.exports = {
  createTaskSchema,
  updateTaskSchema,
  taskNoteSchema,
  completeTaskSchema,
  extendRequestSchema,
  reviewExtensionSchema,
};
