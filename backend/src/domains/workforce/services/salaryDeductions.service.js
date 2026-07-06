'use strict';
const logger = require('../../../../utils/logger');

/**
 * SalaryDeductions service
 *
 * State machine (Option A — not connected to Payroll yet):
 *   PROPOSED → EMPLOYEE_RESPONDED → APPROVED
 *                                 → REJECTED
 *   PROPOSED → REJECTED  (admin can short-circuit)
 *
 * ⚠️ payroll_id link is intentionally absent until HR/legal confirmation.
 */

module.exports = function createSalaryDeductionsService({ getPool, sql, broadcastNotification }) {

  async function sendDeductionNotif(pool, toUserId, title, message, notifType, refId) {
    if (!broadcastNotification) return;
    try {
      const r = await pool.request()
        .input('uid',   sql.Int,      toUserId)
        .input('title', sql.NVarChar, title)
        .input('msg',   sql.NVarChar, message)
        .input('type',  sql.NVarChar, notifType)
        .input('refId', sql.Int,      refId)
        .query(`
          INSERT INTO Notifications (userId, title, message, type, isRead, relatedId, relatedType, createdAt)
          OUTPUT INSERTED.*
          VALUES (@uid, @title, @msg, @type, 0, @refId, 'salary_deduction', SYSDATETIME())
        `);
      broadcastNotification(r.recordset[0]);
    } catch (e) {
      logger.warn({ tag: '[SALARY_DEDUCTIONS]', msg: 'sendDeductionNotif error', err: e });
    }
  }

  // ── List ─────────────────────────────────────────────────────────────────────

  async function list({ role, userId, status, page = 1, limit = 20 }) {
    const pool    = await getPool();
    const offset  = (page - 1) * limit;

    const req = pool.request()
      .input('limit',  sql.Int, limit)
      .input('offset', sql.Int, offset);
    const countReq = pool.request();

    const conditions = ['sd.is_deleted = 0'];

    // Scope: employee sees only own; leader/admin see all
    if (role === 'employee') {
      conditions.push('sd.employee_id = @userId');
      req.input('userId', sql.Int, userId);
      countReq.input('userId', sql.Int, userId);
    }

    if (status) {
      conditions.push('sd.status = @status');
      req.input('status', sql.NVarChar, status);
      countReq.input('status', sql.NVarChar, status);
    }

    const where = conditions.join(' AND ');

    const [rows, countRow] = await Promise.all([
      req.query(`
        SELECT
          sd.id, sd.work_item_id, sd.employee_id, sd.reason,
          sd.proposed_amount, sd.proposed_by, sd.proposed_at,
          sd.employee_response, sd.responded_at,
          sd.status,
          sd.approved_by, sd.approved_at, sd.final_amount, sd.rejection_reason,
          sd.payroll_id, sd.created_at, sd.updated_at,
          wi.title        AS work_item_title,
          wi.itemCode     AS work_item_code,
          emp.fullName    AS employee_name,
          proposer.fullName AS proposed_by_name,
          approver.fullName AS approved_by_name
        FROM SalaryDeductions sd
        JOIN WorkItems wi        ON wi.id  = sd.work_item_id
        JOIN Users     emp       ON emp.id = sd.employee_id
        JOIN Users     proposer  ON proposer.id = sd.proposed_by
        LEFT JOIN Users approver ON approver.id = sd.approved_by
        WHERE ${where}
        ORDER BY sd.created_at DESC
        OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
      `),
      countReq.query(`
        SELECT COUNT(*) AS total
        FROM SalaryDeductions sd
        WHERE ${where}
      `),
    ]);

    return {
      items: rows.recordset,
      total: countRow.recordset[0].total,
      page:  Number(page),
      limit: Number(limit),
    };
  }

  // ── Get by ID ─────────────────────────────────────────────────────────────────

  async function getById(id, { role, userId }) {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT
          sd.id, sd.work_item_id, sd.employee_id, sd.reason,
          sd.proposed_amount, sd.proposed_by, sd.proposed_at,
          sd.employee_response, sd.responded_at,
          sd.status,
          sd.approved_by, sd.approved_at, sd.final_amount, sd.rejection_reason,
          sd.payroll_id, sd.created_at, sd.updated_at,
          wi.title        AS work_item_title,
          wi.itemCode     AS work_item_code,
          emp.fullName    AS employee_name,
          proposer.fullName AS proposed_by_name,
          approver.fullName AS approved_by_name
        FROM SalaryDeductions sd
        JOIN WorkItems wi        ON wi.id  = sd.work_item_id
        JOIN Users     emp       ON emp.id = sd.employee_id
        JOIN Users     proposer  ON proposer.id = sd.proposed_by
        LEFT JOIN Users approver ON approver.id = sd.approved_by
        WHERE sd.id = @id AND sd.is_deleted = 0
      `);

    if (!result.recordset.length) return { notFound: true };

    const row = result.recordset[0];

    // Employee can only see their own
    if (role === 'employee' && row.employee_id !== userId) return { forbidden: true };

    return { deduction: row };
  }

  // ── Propose (leader / admin) ──────────────────────────────────────────────────

  async function propose({ workItemId, employeeId, reason, proposedAmount, proposedBy }) {
    const pool = await getPool();

    // Verify work item exists and is overdue/completed
    const wiRow = await pool.request()
      .input('wiId', sql.Int, workItemId)
      .query(`SELECT id, status, assignedTo, title FROM WorkItems WHERE id = @wiId AND isDeleted = 0`);

    if (!wiRow.recordset.length) return { notFound: true };

    const wi = wiRow.recordset[0];

    // Only deduct for items in terminal/overdue states
    const eligibleStatuses = new Set(['OVERDUE','COMPLETED','CLOSED','CANCELLED']);
    if (!eligibleStatuses.has(wi.status)) {
      return { invalidStatus: true, currentStatus: wi.status };
    }

    // Verify employee matches work item assignee (or admin bypasses)
    if (wi.assignedTo !== employeeId) return { employeeMismatch: true };

    // Check for existing active deduction on same work item + employee
    const existing = await pool.request()
      .input('wiId2', sql.Int, workItemId)
      .input('empId', sql.Int, employeeId)
      .query(`
        SELECT id FROM SalaryDeductions
        WHERE work_item_id = @wiId2 AND employee_id = @empId
          AND status NOT IN ('REJECTED') AND is_deleted = 0
      `);

    if (existing.recordset.length) return { alreadyExists: true, existingId: existing.recordset[0].id };

    const insertResult = await pool.request()
      .input('workItemId',     sql.Int,         workItemId)
      .input('employeeId',     sql.Int,         employeeId)
      .input('reason',         sql.NVarChar,    reason)
      .input('proposedAmount', sql.Decimal(18,2), proposedAmount)
      .input('proposedBy',     sql.Int,         proposedBy)
      .query(`
        INSERT INTO SalaryDeductions (work_item_id, employee_id, reason, proposed_amount, proposed_by)
        OUTPUT INSERTED.id
        VALUES (@workItemId, @employeeId, @reason, @proposedAmount, @proposedBy)
      `);

    const newId = insertResult.recordset[0].id;

    // Notify employee
    await sendDeductionNotif(pool, employeeId, 'Đề xuất khấu trừ lương', `Có đề xuất khấu trừ lương liên quan đến công việc "${wi.title}". Vui lòng giải trình.`, 'salary_deduction_proposed', newId);

    return { id: newId };
  }

  // ── Respond (employee) ────────────────────────────────────────────────────────

  async function respond(id, { employeeId, response }) {
    const pool = await getPool();

    const row = await _fetchForTransition(pool, id);
    if (!row) return { notFound: true };
    if (row.employee_id !== employeeId) return { forbidden: true };
    if (row.status !== 'PROPOSED') return { invalidTransition: true, from: row.status, to: 'EMPLOYEE_RESPONDED' };

    await pool.request()
      .input('id',           sql.Int,      id)
      .input('response',     sql.NVarChar, response)
      .query(`
        UPDATE SalaryDeductions
        SET status = 'EMPLOYEE_RESPONDED',
            employee_response = @response,
            responded_at = SYSDATETIME(),
            updated_at   = SYSDATETIME()
        WHERE id = @id
      `);

    // Notify proposer
    await sendDeductionNotif(pool, row.proposed_by, 'Nhân viên đã giải trình', `Nhân viên đã phản hồi về đề xuất khấu trừ lương #${id}.`, 'salary_deduction_responded', id);

    return { ok: true };
  }

  // ── Approve (admin) ───────────────────────────────────────────────────────────

  async function approve(id, { adminId, finalAmount }) {
    const pool = await getPool();

    const row = await _fetchForTransition(pool, id);
    if (!row) return { notFound: true };

    const approvableStatuses = new Set(['PROPOSED', 'EMPLOYEE_RESPONDED']);
    if (!approvableStatuses.has(row.status)) {
      return { invalidTransition: true, from: row.status, to: 'APPROVED' };
    }

    await pool.request()
      .input('id',          sql.Int,          id)
      .input('adminId',     sql.Int,          adminId)
      .input('finalAmount', sql.Decimal(18,2), finalAmount)
      .query(`
        UPDATE SalaryDeductions
        SET status       = 'APPROVED',
            approved_by  = @adminId,
            approved_at  = SYSDATETIME(),
            final_amount = @finalAmount,
            updated_at   = SYSDATETIME()
        WHERE id = @id
      `);

    await sendDeductionNotif(pool, row.employee_id, 'Khấu trừ lương được duyệt', `Đề xuất khấu trừ lương #${id} đã được phê duyệt với số tiền ${finalAmount.toLocaleString('vi-VN')} VNĐ.`, 'salary_deduction_approved', id);

    return { ok: true };
  }

  // ── Reject (admin) ────────────────────────────────────────────────────────────

  async function reject(id, { adminId, rejectionReason }) {
    const pool = await getPool();

    const row = await _fetchForTransition(pool, id);
    if (!row) return { notFound: true };

    const rejectableStatuses = new Set(['PROPOSED', 'EMPLOYEE_RESPONDED']);
    if (!rejectableStatuses.has(row.status)) {
      return { invalidTransition: true, from: row.status, to: 'REJECTED' };
    }

    await pool.request()
      .input('id',              sql.Int,      id)
      .input('adminId',         sql.Int,      adminId)
      .input('rejectionReason', sql.NVarChar, rejectionReason)
      .query(`
        UPDATE SalaryDeductions
        SET status           = 'REJECTED',
            approved_by      = @adminId,
            approved_at      = SYSDATETIME(),
            rejection_reason = @rejectionReason,
            updated_at       = SYSDATETIME()
        WHERE id = @id
      `);

    await sendDeductionNotif(pool, row.employee_id, 'Đề xuất khấu trừ lương bị từ chối', `Đề xuất khấu trừ lương #${id} đã bị từ chối.`, 'salary_deduction_rejected', id);

    return { ok: true };
  }

  // ── Private ───────────────────────────────────────────────────────────────────

  async function _fetchForTransition(pool, id) {
    const result = await pool.request()
      .input('id', sql.Int, id)
      .query(`SELECT id, status, employee_id, proposed_by FROM SalaryDeductions WHERE id = @id AND is_deleted = 0`);
    return result.recordset[0] ?? null;
  }

  return { list, getById, propose, respond, approve, reject };
};
