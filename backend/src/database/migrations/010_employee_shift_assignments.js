'use strict';

module.exports = {
  version: '010',
  name: 'employee_shift_assignments',

  async up(pool, sql) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.EmployeeShiftAssignments','U') IS NULL
      BEGIN
        CREATE TABLE EmployeeShiftAssignments (
          id              INT IDENTITY(1,1) PRIMARY KEY,
          userId          INT          NOT NULL,
          shiftTemplateId INT          NOT NULL,
          monthYear       NVARCHAR(7)  NOT NULL,
          targetId        INT          NULL,
          status          NVARCHAR(20) DEFAULT 'active',
          assignedBy      INT          NULL,
          assignedAt      DATETIME2    DEFAULT GETDATE(),
          overtimeHours   INT          DEFAULT 0,
          CONSTRAINT FK_ESA_User     FOREIGN KEY (userId)          REFERENCES Users(id),
          CONSTRAINT FK_ESA_Template FOREIGN KEY (shiftTemplateId) REFERENCES ShiftTemplates(id),
          CONSTRAINT FK_ESA_Target   FOREIGN KEY (targetId)        REFERENCES Targets(id),
          CONSTRAINT UQ_EmployeeMonth UNIQUE (userId, monthYear)
        );
        CREATE INDEX IX_EmployeeShiftAssignments_UserId     ON EmployeeShiftAssignments(userId);
        CREATE INDEX IX_EmployeeShiftAssignments_MonthYear  ON EmployeeShiftAssignments(monthYear);
      END
      ELSE
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.EmployeeShiftAssignments') AND name='overtimeHours')
          ALTER TABLE EmployeeShiftAssignments ADD overtimeHours INT DEFAULT 0;
      END
    `);
  },

  async down(pool, sql) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.EmployeeShiftAssignments','U') IS NOT NULL DROP TABLE EmployeeShiftAssignments;
    `);
  },
};
