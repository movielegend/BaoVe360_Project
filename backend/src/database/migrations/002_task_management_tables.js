'use strict';

module.exports = {
  version: '002',
  name: 'task_management_tables',

  async up(pool, sql) {
    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Tasks')
        CREATE TABLE Tasks (
          id               INT IDENTITY(1,1) PRIMARY KEY,
          title            NVARCHAR(200)  NOT NULL,
          description      NVARCHAR(2000) NULL,
          priority         NVARCHAR(20)   NOT NULL DEFAULT 'normal',
          estimatedMinutes INT            NULL,
          locationNote     NVARCHAR(500)  NULL,
          isActive         BIT            NOT NULL DEFAULT 1,
          createdById      INT            NULL,
          createdAt        DATETIME2      NOT NULL DEFAULT SYSDATETIME(),
          updatedAt        DATETIME2      NOT NULL DEFAULT SYSDATETIME()
        );
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'TaskAssignments')
        CREATE TABLE TaskAssignments (
          id            INT IDENTITY(1,1) PRIMARY KEY,
          taskId        INT       NOT NULL REFERENCES Tasks(id),
          userId        INT       NOT NULL REFERENCES Users(id),
          assignedDate  DATE      NOT NULL,
          deadline      DATETIME2 NOT NULL,
          status        NVARCHAR(30) NOT NULL DEFAULT 'pending',
          assignedById  INT       NULL REFERENCES Users(id),
          note          NVARCHAR(1000) NULL,
          viewedAt      DATETIME2 NULL,
          startedAt     DATETIME2 NULL,
          completedAt   DATETIME2 NULL,
          createdAt     DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
          updatedAt     DATETIME2 NOT NULL DEFAULT SYSDATETIME()
        );
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'TaskStatusHistory')
        CREATE TABLE TaskStatusHistory (
          id           INT IDENTITY(1,1) PRIMARY KEY,
          assignmentId INT       NOT NULL REFERENCES TaskAssignments(id),
          status       NVARCHAR(30) NOT NULL,
          note         NVARCHAR(1000) NULL,
          changedById  INT       NULL REFERENCES Users(id),
          changedAt    DATETIME2 NOT NULL DEFAULT SYSDATETIME()
        );
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'TaskExtensions')
        CREATE TABLE TaskExtensions (
          id             INT IDENTITY(1,1) PRIMARY KEY,
          assignmentId   INT       NOT NULL REFERENCES TaskAssignments(id),
          requestedById  INT       NOT NULL REFERENCES Users(id),
          reason         NVARCHAR(1000) NOT NULL,
          newDeadline    DATETIME2 NOT NULL,
          status         NVARCHAR(20) NOT NULL DEFAULT 'pending',
          createdAt      DATETIME2 NOT NULL DEFAULT SYSDATETIME()
        );
    `);
  },

  async down(pool, sql) {
    // Drop in reverse FK order: children before parents
    const tables = ['TaskExtensions', 'TaskStatusHistory', 'TaskAssignments', 'Tasks'];
    for (const t of tables) {
      await pool.request().query(
        `IF OBJECT_ID('dbo.${t}','U') IS NOT NULL DROP TABLE ${t}`
      );
    }
  },
};
