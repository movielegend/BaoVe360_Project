'use strict';

module.exports = {
  version: '012',
  name: 'task_extensions_default_fix',

  async up(pool, sql) {
    // Fix DEFAULT constraint on TaskExtensions.status — was 'approved', must be 'pending'
    await pool.request().query(`
      IF EXISTS (
        SELECT 1 FROM sys.default_constraints dc
        JOIN sys.columns c ON dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id
        WHERE dc.parent_object_id=OBJECT_ID('TaskExtensions') AND c.name='status'
          AND dc.definition='(''approved'')'
      )
      BEGIN
        DECLARE @cn NVARCHAR(256);
        SELECT @cn = dc.name FROM sys.default_constraints dc
          JOIN sys.columns c ON dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id
          WHERE dc.parent_object_id=OBJECT_ID('TaskExtensions') AND c.name='status';
        EXEC('ALTER TABLE TaskExtensions DROP CONSTRAINT [' + @cn + ']');
        ALTER TABLE TaskExtensions ADD CONSTRAINT DF_TaskExtensions_status DEFAULT 'pending' FOR status;
      END
    `);
  },

  async down(pool, sql) {
    // Restores the original (incorrect) DEFAULT — intentional, this undoes the fix
    await pool.request().query(`
      IF EXISTS (
        SELECT 1 FROM sys.default_constraints dc
        JOIN sys.columns c ON dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id
        WHERE dc.parent_object_id=OBJECT_ID('TaskExtensions') AND c.name='status'
          AND dc.definition='(''pending'')'
      )
      BEGIN
        DECLARE @cn NVARCHAR(256);
        SELECT @cn = dc.name FROM sys.default_constraints dc
          JOIN sys.columns c ON dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id
          WHERE dc.parent_object_id=OBJECT_ID('TaskExtensions') AND c.name='status';
        EXEC('ALTER TABLE TaskExtensions DROP CONSTRAINT [' + @cn + ']');
        ALTER TABLE TaskExtensions ADD CONSTRAINT DF_TaskExtensions_status DEFAULT 'approved' FOR status;
      END
    `);
  },
};
