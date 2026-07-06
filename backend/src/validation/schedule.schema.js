'use strict';

const { z } = require('zod');

const createRequestSchema = z.object({
  requestType:  z.string().trim().min(1, 'Loại yêu cầu không được để trống'),
  title:        z.string().trim().min(1, 'Tiêu đề không được để trống'),
  description:  z.string().optional().nullable(),
  requestDate:  z.string().trim().min(1, 'Ngày yêu cầu không được để trống'),
});

const updateRequestStatusSchema = z.object({
  status: z.enum(['approved', 'rejected'], {
    errorMap: () => ({ message: 'Trạng thái phải là approved hoặc rejected' }),
  }),
});

module.exports = { createRequestSchema, updateRequestStatusSchema };
