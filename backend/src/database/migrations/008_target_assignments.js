'use strict';

module.exports = {
  version: '008',
  name: 'target_assignments',

  async up(pool, sql) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.TargetAssignments','U') IS NULL
      BEGIN
        CREATE TABLE TargetAssignments (
          id          INT IDENTITY(1,1) PRIMARY KEY,
          userId      INT           NOT NULL,
          targetId    INT           NOT NULL,
          status      NVARCHAR(20)  DEFAULT 'active',
          assignedBy  INT           NULL,
          assignedAt  DATETIMEOFFSET DEFAULT SWITCHOFFSET(SYSDATETIMEOFFSET(),'+07:00'),
          revokedAt   DATETIMEOFFSET NULL,
          CONSTRAINT FK_TargetAssignments_User   FOREIGN KEY (userId)   REFERENCES Users(id),
          CONSTRAINT FK_TargetAssignments_Target FOREIGN KEY (targetId) REFERENCES Targets(id)
        );
        CREATE INDEX IX_TargetAssignments_UserId_Status   ON TargetAssignments(userId,   status);
        CREATE INDEX IX_TargetAssignments_TargetId_Status ON TargetAssignments(targetId, status);
      END
      ELSE
      BEGIN
        IF COL_LENGTH('dbo.TargetAssignments','assignedBy') IS NULL ALTER TABLE TargetAssignments ADD assignedBy INT NULL;
        IF COL_LENGTH('dbo.TargetAssignments','assignedAt') IS NULL ALTER TABLE TargetAssignments ADD assignedAt DATETIMEOFFSET NULL;
        IF COL_LENGTH('dbo.TargetAssignments','revokedAt')  IS NULL ALTER TABLE TargetAssignments ADD revokedAt  DATETIMEOFFSET NULL;
      END
    `);
  },

  async down(pool, sql) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.TargetAssignments','U') IS NOT NULL DROP TABLE TargetAssignments;
    `);
  },
};
