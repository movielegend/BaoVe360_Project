'use strict';

/**
 * Migration 021 — Timesheets
 *
 * Daily attendance-review table sitting between CheckIns (raw, immutable log)
 * and Payroll (money calculation). Leader/Admin review the per-day minutes
 * computed from CheckIns/Shifts, optionally override them (adjustedMinutes),
 * approve, then lock. generatePayroll() only reads rows with status='locked'.
 *
 *   draft → approved → locked
 *
 * Regenerating a month never touches locked rows (see timesheet.service.js).
 */

const version = '021';
const name    = 'timesheets';

async function up(pool, sql) {
  await pool.request().query(`
    IF OBJECT_ID('dbo.Timesheets', 'U') IS NULL
    BEGIN
      CREATE TABLE Timesheets (
        id                INT           IDENTITY(1,1) PRIMARY KEY,
        userId            INT           NOT NULL,
        workDate          DATE          NOT NULL,
        totalMinutes      INT           NOT NULL DEFAULT 0,
        otMinutes         INT           NOT NULL DEFAULT 0,
        nightMinutes      INT           NOT NULL DEFAULT 0,
        lateMinutes       INT           NOT NULL DEFAULT 0,
        earlyMinutes      INT           NOT NULL DEFAULT 0,
        adjustedMinutes   INT           NULL,
        adjustmentReason  NVARCHAR(500) NULL,
        status            NVARCHAR(20)  NOT NULL DEFAULT 'draft'
                          CONSTRAINT CHK_Timesheets_status
                          CHECK (status IN ('draft','approved','locked')),
        approvedBy        INT           NULL,
        approvedAt        DATETIME2     NULL,
        lockedBy          INT           NULL,
        lockedAt          DATETIME2     NULL,
        createdAt         DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
        updatedAt         DATETIME2     NULL,
        updatedBy         INT           NULL,
        CONSTRAINT FK_Timesheets_User FOREIGN KEY (userId) REFERENCES Users(id),
        CONSTRAINT FK_Timesheets_ApprovedBy FOREIGN KEY (approvedBy) REFERENCES Users(id),
        CONSTRAINT FK_Timesheets_LockedBy   FOREIGN KEY (lockedBy)   REFERENCES Users(id)
      );

      CREATE UNIQUE INDEX UQ_Timesheets_UserId_WorkDate ON Timesheets(userId, workDate);
      CREATE INDEX IX_Timesheets_Status ON Timesheets(status) WHERE status <> 'locked';
      CREATE INDEX IX_Timesheets_WorkDate ON Timesheets(workDate);
    END
  `);
}

async function down(pool, sql) {
  await pool.request().query(`
    IF OBJECT_ID('dbo.Timesheets', 'U') IS NOT NULL DROP TABLE Timesheets;
  `);
}

module.exports = { version, name, up, down };
