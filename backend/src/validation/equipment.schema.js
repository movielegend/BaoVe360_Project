'use strict';

const { z } = require('zod');

const equipmentStatus = z.enum(['available', 'assigned', 'maintenance', 'damaged']).optional();

// POST /api/admin/inventory (multipart — validates non-file fields)
const createEquipmentSchema = z.object({
  name:          z.string().trim().min(1, 'Tên thiết bị không được để trống'),
  equipmentCode: z.string().trim().optional(),
  categoryName:  z.string().trim().optional().nullable(),
  description:   z.string().optional().nullable(),
  status:        equipmentStatus,
  conditionNote: z.string().optional().nullable(),
});

const updateEquipmentSchema = createEquipmentSchema.partial();

// POST /api/admin/inventory/:id/assign
const assignEquipmentSchema = z.object({
  userId: z.coerce.number().int().positive('userId phải là số nguyên dương'),
});

// POST /api/equipment/report (multipart — validates non-file fields)
const reportEquipmentSchema = z.object({
  reportType:    z.enum(['damage', 'loss', 'maintenance'], {
    errorMap: () => ({ message: 'reportType phải là damage, loss, hoặc maintenance' }),
  }),
  equipmentId:   z.coerce.number().int().positive().optional().nullable(),
  equipmentName: z.string().optional().nullable(),
  note:          z.string().optional().nullable(),
});

module.exports = {
  createEquipmentSchema,
  updateEquipmentSchema,
  assignEquipmentSchema,
  reportEquipmentSchema,
};
