'use strict';

const { z } = require('zod');

// Single source of truth for Work Item priority — UPPERCASE, matching what the service
// layer (workItems.service.js) and the WorkItems table actually store. A stale lowercase
// enum used to validate these fields and silently rejected the valid values, which is what
// broke "Tạo Management Task" (Invalid option: expected low|normal|high|urgent).
const workPriorityV2 = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional();

// ── Work Items ──────────────────────────────────────────────────────────────

const createWorkItemSchema = z.object({
  itemType:       z.string().trim().min(1, 'Loại công việc không được để trống'),
  title:          z.string().trim().min(1, 'Tiêu đề không được để trống'),
  description:    z.string().optional().nullable(),
  priority:       workPriorityV2,
  assignedTo:     z.coerce.number().int().positive().optional().nullable(),
  departmentId:   z.coerce.number().int().positive().optional().nullable(),
  startDate:      z.string().optional().nullable(),
  deadline:       z.string().optional().nullable(),
  estimatedHours: z.coerce.number().positive().optional().nullable(),
});

const createQuickTaskSchema = z.object({
  title:          z.string().trim().min(1, 'Tiêu đề không được để trống'),
  description:    z.string().optional().nullable(),
  priority:       workPriorityV2,
  assignedTo:     z.coerce.number().int().positive().optional().nullable(),
  departmentId:   z.coerce.number().int().positive().optional().nullable(),
  startDate:      z.string().optional().nullable(),
  deadline:       z.string().optional().nullable(),
  estimatedHours: z.coerce.number().positive().optional().nullable(),
});

const updateWorkItemSchema = createWorkItemSchema.omit({ itemType: true }).partial();

const workItemNoteSchema = z.object({
  note: z.string().optional().nullable(),
});

const declineWorkItemSchema = z.object({
  note: z.string().trim().min(1, 'Lý do từ chối không được để trống'),
});

const reassignWorkItemSchema = z.object({
  assignedTo: z.coerce.number().int().positive('assignedTo phải là số nguyên dương'),
  note:       z.string().optional().nullable(),
});

const reviewWorkItemSchema = z.object({
  score: z.coerce.number().min(0).max(100).optional(),
  note:  z.string().optional().nullable(),
});

const assignWorkItemSchema = z.object({
  assignedTo: z.coerce.number().int().positive('assignedTo phải là số nguyên dương'),
});

const progressSchema = z.object({
  progress: z.coerce.number().int().min(0).max(100, 'progress phải từ 0–100'),
});

const workExtensionRequestSchema = z.object({
  reason:      z.string().trim().min(1, 'Lý do gia hạn không được để trống'),
  newDeadline: z.string().trim().min(1, 'Hạn mới không được để trống'),
});

const workExtensionActionSchema = z.object({
  action: z.enum(['approve', 'reject'], {
    errorMap: () => ({ message: 'action phải là approve hoặc reject' }),
  }),
  note: z.string().optional().nullable(),
});

// ── Comments ────────────────────────────────────────────────────────────────

const createCommentSchema = z.object({
  content:  z.string().trim().min(1, 'Nội dung bình luận không được để trống'),
  parentId: z.coerce.number().int().positive().optional().nullable(),
});

const updateCommentSchema = z.object({
  content: z.string().trim().min(1, 'Nội dung bình luận không được để trống'),
});

// ── Checklists ───────────────────────────────────────────────────────────────

const checklistTitleSchema = z.object({
  title: z.string().trim().min(1, 'Tiêu đề checklist không được để trống'),
});

const checklistItemUpdateSchema = z.object({
  isChecked: z.boolean().optional(),
  title:     z.string().trim().optional(),
});

// ── SOPs ─────────────────────────────────────────────────────────────────────

const sopSchema = z.object({
  title:   z.string().trim().min(1, 'Tiêu đề SOP không được để trống'),
  content: z.string().trim().min(1, 'Nội dung SOP không được để trống'),
});

const sopUpdateSchema = sopSchema.partial().refine(
  d => d.title || d.content,
  { message: 'Cần ít nhất title hoặc content' }
);

// ── Cross-dept Requests ──────────────────────────────────────────────────────

const createCrossDeptRequestSchema = z.object({
  title:        z.string().trim().min(1, 'Tiêu đề không được để trống'),
  description:  z.string().optional().nullable(),
  priority:     workPriorityV2,
  targetDeptId: z.coerce.number().int().positive('targetDeptId phải là số nguyên dương'),
  sourceDeptId: z.coerce.number().int().positive().optional().nullable(), // admin chọn phòng gửi
  deadline:     z.string().optional().nullable(),
});

const crossDeptActionSchema = z.object({
  note: z.string().optional().nullable(),
});

// ── Templates ────────────────────────────────────────────────────────────────

const createTemplateSchema = z.object({
  title:           z.string().trim().min(1, 'Tiêu đề mẫu không được để trống'),
  description:     z.string().optional().nullable(),
  itemType:        z.string().trim().min(1, 'Loại công việc không được để trống'),
  priority:        workPriorityV2,
  estimatedHours:  z.coerce.number().positive().optional().nullable(),
  departmentId:    z.coerce.number().int().positive().optional().nullable(),
  requireEvidence: z.boolean().optional(),
  requireGPS:      z.boolean().optional(),
  requireCheckin:  z.boolean().optional(),
  sopTitle:        z.string().optional().nullable(),
  sopContent:      z.string().optional().nullable(),
  checklists:      z.array(z.object({
    title: z.string(),
    items: z.array(z.object({
      text:       z.string(),
      isRequired: z.boolean().optional(),
    })).optional(),
  })).optional(),
});

const updateTemplateSchema = createTemplateSchema.omit({ itemType: true, checklists: true }).partial().required({ title: true });

const applyTemplateSchema = z.object({
  assignedTo:   z.coerce.number().int().positive('assignedTo phải là số nguyên dương'),
  departmentId: z.coerce.number().int().positive().optional().nullable(),
  startDate:    z.string().optional().nullable(),
  deadline:     z.string().trim().min(1, 'Hạn hoàn thành không được để trống'),
  title:        z.string().optional().nullable(),
});

module.exports = {
  // work items
  createWorkItemSchema,
  createQuickTaskSchema,
  updateWorkItemSchema,
  workItemNoteSchema,
  declineWorkItemSchema,
  reassignWorkItemSchema,
  reviewWorkItemSchema,
  assignWorkItemSchema,
  progressSchema,
  workExtensionRequestSchema,
  workExtensionActionSchema,
  // comments
  createCommentSchema,
  updateCommentSchema,
  // checklists
  checklistTitleSchema,
  checklistItemUpdateSchema,
  // sop
  sopSchema,
  sopUpdateSchema,
  // cross-dept
  createCrossDeptRequestSchema,
  crossDeptActionSchema,
  // templates
  createTemplateSchema,
  updateTemplateSchema,
  applyTemplateSchema,
};
