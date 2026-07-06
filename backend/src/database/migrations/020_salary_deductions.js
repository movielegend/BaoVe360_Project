'use strict';

/**
 * Migration 020 — Salary Deductions
 *
 * Creates SalaryDeductions table with state machine:
 *   PROPOSED → EMPLOYEE_RESPONDED → APPROVED / REJECTED
 *   (Admin can also reject directly from PROPOSED)
 *
 * payroll_id is intentionally left without FK — will be linked
 * when payroll integration is confirmed by HR/legal.
 *
 * ⚠️ Legal constraint: only deduct for actual damages, registered
 *    internal rules, max 30%/month. HR must confirm before connecting payroll.
 */

const version = '020';
const name    = 'salary_deductions';

async function up(pool, sql) {
  await pool.request().query(`
    IF OBJECT_ID('dbo.SalaryDeductions', 'U') IS NULL
    BEGIN
      CREATE TABLE SalaryDeductions (
        id                INT           IDENTITY(1,1) PRIMARY KEY,
        work_item_id      INT           NOT NULL,
        employee_id       INT           NOT NULL,
        reason            NVARCHAR(1000) NOT NULL,
        proposed_amount   DECIMAL(18,2) NOT NULL,
        proposed_by       INT           NOT NULL,
        proposed_at       DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
        employee_response NVARCHAR(1000) NULL,
        responded_at      DATETIME2     NULL,
        status            NVARCHAR(30)  NOT NULL DEFAULT 'PROPOSED'
                          CONSTRAINT CHK_SalaryDeductions_status
                          CHECK (status IN ('PROPOSED','EMPLOYEE_RESPONDED','APPROVED','REJECTED')),
        approved_by       INT           NULL,
        approved_at       DATETIME2     NULL,
        final_amount      DECIMAL(18,2) NULL,
        rejection_reason  NVARCHAR(500) NULL,
        payroll_id        INT           NULL,
        created_at        DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
        updated_at        DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
        is_deleted        BIT           NOT NULL DEFAULT 0,
        CONSTRAINT FK_SalaryDeductions_WorkItem   FOREIGN KEY (work_item_id) REFERENCES WorkItems(id),
        CONSTRAINT FK_SalaryDeductions_Employee   FOREIGN KEY (employee_id)  REFERENCES Users(id),
        CONSTRAINT FK_SalaryDeductions_ProposedBy FOREIGN KEY (proposed_by)  REFERENCES Users(id),
        CONSTRAINT FK_SalaryDeductions_ApprovedBy FOREIGN KEY (approved_by)  REFERENCES Users(id),
        CONSTRAINT CHK_SalaryDeductions_amount    CHECK (proposed_amount > 0)
      );

      CREATE INDEX IX_SalaryDeductions_employee
        ON SalaryDeductions(employee_id) WHERE is_deleted = 0;

      CREATE INDEX IX_SalaryDeductions_work_item
        ON SalaryDeductions(work_item_id) WHERE is_deleted = 0;

      CREATE INDEX IX_SalaryDeductions_status
        ON SalaryDeductions(status, employee_id) WHERE is_deleted = 0;
    END
  `);
}

async function down(pool, sql) {
  await pool.request().query(`
    IF OBJECT_ID('dbo.SalaryDeductions', 'U') IS NOT NULL
    BEGIN
      DROP INDEX IF EXISTS IX_SalaryDeductions_status  ON SalaryDeductions;
      DROP INDEX IF EXISTS IX_SalaryDeductions_work_item ON SalaryDeductions;
      DROP INDEX IF EXISTS IX_SalaryDeductions_employee ON SalaryDeductions;
      DROP TABLE SalaryDeductions;
    END
  `);
}

module.exports = { version, name, up, down };
