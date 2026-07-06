'use strict';

const { z } = require('zod');

// POST /api/checkin — the verifyAttendancePayload util handles deep logic validation;
// this schema ensures required fields are present before hitting that util.
const checkinBodySchema = z.object({
  photoUri:  z.string().min(1, 'Thiếu ảnh chấm công'),
  checkType: z.enum(['checkin', 'checkout']).optional(),
  targetId:  z.coerce.number().int().positive().optional().nullable(),
  shiftId:   z.coerce.number().int().positive().optional().nullable(),
  lat:       z.coerce.number().optional().nullable(),
  lng:       z.coerce.number().optional().nullable(),
});

// GET /api/checkin/history — optional monthYear query
const checkinHistoryQuery = z.object({
  monthYear: z
    .string()
    .regex(/^\d{2}\/\d{4}$/, 'monthYear phải có định dạng MM/YYYY')
    .optional(),
}).catchall(z.unknown());

module.exports = { checkinBodySchema, checkinHistoryQuery };
