'use strict';

const { z } = require('zod');

const proposeSchema = z.object({
  workItemId:     z.coerce.number().int().positive('work_item_id phải là số nguyên dương'),
  employeeId:     z.coerce.number().int().positive('employee_id phải là số nguyên dương'),
  reason:         z.string().trim().min(10, 'Lý do phải có ít nhất 10 ký tự').max(1000),
  proposedAmount: z.coerce.number().positive('Số tiền phải lớn hơn 0'),
});

const respondSchema = z.object({
  response: z.string().trim().min(5, 'Giải trình phải có ít nhất 5 ký tự').max(1000),
});

const approveSchema = z.object({
  finalAmount: z.coerce.number().positive('Số tiền xác nhận phải lớn hơn 0'),
});

const rejectSchema = z.object({
  rejectionReason: z.string().trim().min(5, 'Lý do từ chối phải có ít nhất 5 ký tự').max(500),
});

module.exports = { proposeSchema, respondSchema, approveSchema, rejectSchema };
