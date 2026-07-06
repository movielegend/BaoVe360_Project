'use strict';

module.exports = {
  version: '003',
  name: 'task_columns',

  async up(pool, sql) {
    const stmts = [
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='parentTaskId') ALTER TABLE Tasks ADD parentTaskId INT NULL REFERENCES Tasks(id)`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='scheduledDate') ALTER TABLE Tasks ADD scheduledDate DATE NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='scheduledStartTime') ALTER TABLE Tasks ADD scheduledStartTime NVARCHAR(10) NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='scheduledEndTime') ALTER TABLE Tasks ADD scheduledEndTime NVARCHAR(10) NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='requiresPhoto') ALTER TABLE Tasks ADD requiresPhoto BIT NOT NULL DEFAULT 0`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Tasks') AND name='requiresGPS') ALTER TABLE Tasks ADD requiresGPS BIT NOT NULL DEFAULT 0`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskAssignments') AND name='completionNote') ALTER TABLE TaskAssignments ADD completionNote NVARCHAR(2000) NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskAssignments') AND name='completionPhotoUri') ALTER TABLE TaskAssignments ADD completionPhotoUri NVARCHAR(500) NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskAssignments') AND name='rating') ALTER TABLE TaskAssignments ADD rating INT NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskExtensions') AND name='reviewedById') ALTER TABLE TaskExtensions ADD reviewedById INT NULL REFERENCES Users(id)`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('TaskExtensions') AND name='reviewedAt') ALTER TABLE TaskExtensions ADD reviewedAt DATETIME2 NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Users') AND name='leaderId') ALTER TABLE Users ADD leaderId INT NULL REFERENCES Users(id)`,
    ];
    for (const s of stmts) await pool.request().query(s);
  },

  async down(pool, sql) {
    // Helper: find system-generated FK constraint name on a column, drop it, then drop column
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

    async function dropCol(table, col) {
      await pool.request().query(
        `IF COL_LENGTH('dbo.${table}','${col}') IS NOT NULL ALTER TABLE ${table} DROP COLUMN ${col}`
      );
    }

    // FK columns need constraint removal first
    await dropFKColumn('Tasks', 'parentTaskId');
    await dropFKColumn('TaskExtensions', 'reviewedById');
    await dropFKColumn('Users', 'leaderId');

    // Plain columns
    await dropCol('Tasks', 'scheduledDate');
    await dropCol('Tasks', 'scheduledStartTime');
    await dropCol('Tasks', 'scheduledEndTime');
    await dropCol('Tasks', 'requiresPhoto');
    await dropCol('Tasks', 'requiresGPS');
    await dropCol('TaskAssignments', 'completionNote');
    await dropCol('TaskAssignments', 'completionPhotoUri');
    await dropCol('TaskAssignments', 'rating');
    await dropCol('TaskExtensions', 'reviewedAt');
  },
};
