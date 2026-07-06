'use strict';

module.exports = {
  version: '004',
  name: 'enterprise_task_v2',

  async up(pool, sql) {
    const stmts = [
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='status') ALTER TABLE Tasks ADD status NVARCHAR(30) NOT NULL DEFAULT 'NEW'`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='ownerId') ALTER TABLE Tasks ADD ownerId INT NULL REFERENCES Users(id)`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='assignedTo') ALTER TABLE Tasks ADD assignedTo INT NULL REFERENCES Users(id)`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='departmentId') ALTER TABLE Tasks ADD departmentId INT NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='progress') ALTER TABLE Tasks ADD progress INT NOT NULL DEFAULT 0`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='sla') ALTER TABLE Tasks ADD sla NVARCHAR(100) NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='deadline') ALTER TABLE Tasks ADD deadline DATETIME2 NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='startTime') ALTER TABLE Tasks ADD startTime NVARCHAR(10) NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='endTime') ALTER TABLE Tasks ADD endTime NVARCHAR(10) NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='viewedAt') ALTER TABLE Tasks ADD viewedAt DATETIME2 NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='startedAt') ALTER TABLE Tasks ADD startedAt DATETIME2 NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='completedAt') ALTER TABLE Tasks ADD completedAt DATETIME2 NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='completionPhotoUri') ALTER TABLE Tasks ADD completionPhotoUri NVARCHAR(500) NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskStatusHistory') AND name='taskId') ALTER TABLE TaskStatusHistory ADD taskId INT NULL REFERENCES Tasks(id)`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskStatusHistory') AND name='fromStatus') ALTER TABLE TaskStatusHistory ADD fromStatus NVARCHAR(30) NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskStatusHistory') AND name='toStatus') ALTER TABLE TaskStatusHistory ADD toStatus NVARCHAR(30) NULL`,
      `IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskStatusHistory') AND name='assignmentId' AND is_nullable=0) EXEC sp_executesql N'ALTER TABLE TaskStatusHistory ALTER COLUMN assignmentId INT NULL'`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskExtensions') AND name='taskId') ALTER TABLE TaskExtensions ADD taskId INT NULL REFERENCES Tasks(id)`,
      `IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskExtensions') AND name='assignmentId' AND is_nullable=0) EXEC sp_executesql N'ALTER TABLE TaskExtensions ALTER COLUMN assignmentId INT NULL'`,
    ];
    for (const s of stmts) await pool.request().query(s);
  },

  async down(pool, sql) {
    async function dropFKColumn(table, col) {
      await pool.request().query(`
        DECLARE @cn NVARCHAR(256) = NULL;
        SELECT TOP 1 @cn = fk.name
          FROM sys.foreign_keys fk
          JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
          JOIN sys.columns c ON fkc.parent_object_id = c.object_id AND fkc.parent_column_id = c.column_id
          WHERE fk.parent_object_id = OBJECT_ID('dbo.${table}') AND c.name = '${col}';
        IF @cn IS NOT NULL EXEC('ALTER TABLE ${table} DROP CONSTRAINT [' + @cn + ']');
        IF COL_LENGTH('dbo.${table}','${col}') IS NOT NULL ALTER TABLE ${table} DROP COLUMN ${col};
      `);
    }

    async function dropColWithDefault(table, col) {
      await pool.request().query(`
        DECLARE @cn NVARCHAR(256) = NULL;
        SELECT @cn = dc.name FROM sys.default_constraints dc
          JOIN sys.columns c ON dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id
          WHERE dc.parent_object_id=OBJECT_ID('dbo.${table}') AND c.name='${col}';
        IF @cn IS NOT NULL EXEC('ALTER TABLE ${table} DROP CONSTRAINT [' + @cn + ']');
        IF COL_LENGTH('dbo.${table}','${col}') IS NOT NULL ALTER TABLE ${table} DROP COLUMN ${col};
      `);
    }

    async function dropCol(table, col) {
      await pool.request().query(
        `IF COL_LENGTH('dbo.${table}','${col}') IS NOT NULL ALTER TABLE ${table} DROP COLUMN ${col}`
      );
    }

    // FK columns on Tasks
    await dropFKColumn('Tasks', 'ownerId');
    await dropFKColumn('Tasks', 'assignedTo');
    // FK columns on TaskStatusHistory / TaskExtensions
    await dropFKColumn('TaskStatusHistory', 'taskId');
    await dropFKColumn('TaskExtensions', 'taskId');

    // Columns with DEFAULT constraints
    await dropColWithDefault('Tasks', 'status');
    await dropColWithDefault('Tasks', 'progress');

    // Plain nullable columns
    await dropCol('Tasks', 'departmentId');
    await dropCol('Tasks', 'sla');
    await dropCol('Tasks', 'deadline');
    await dropCol('Tasks', 'startTime');
    await dropCol('Tasks', 'endTime');
    await dropCol('Tasks', 'viewedAt');
    await dropCol('Tasks', 'startedAt');
    await dropCol('Tasks', 'completedAt');
    await dropCol('Tasks', 'completionPhotoUri');
    await dropCol('TaskStatusHistory', 'fromStatus');
    await dropCol('TaskStatusHistory', 'toStatus');
  },
};
