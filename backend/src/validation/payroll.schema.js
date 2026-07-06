'use strict';

const { z } = require('zod');

const generatePayrollSchema = z.object({
  monthYear: z
    .string()
    .trim()
    .regex(/^\d{2}\/\d{4}$/, 'monthYear phải có định dạng MM/YYYY'),
});

const updatePayrollStatusSchema = z.object({
  status: z.enum(['paid', 'unpaid'], {
    errorMap: () => ({ message: 'Trạng thái phải là paid hoặc unpaid' }),
  }),
});

const payrollIdParams = z.object({
  payrollId: z.coerce.number().int().positive('payrollId phải là số nguyên dương'),
});

module.exports = { generatePayrollSchema, updatePayrollStatusSchema, payrollIdParams };
