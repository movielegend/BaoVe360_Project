'use strict';

module.exports = {
  version: '005',
  name: 'soft_delete',

  async up(pool, sql) {
    const stmts = [
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Users') AND name='isDeleted') ALTER TABLE Users ADD isDeleted BIT NOT NULL DEFAULT 0`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('Users') AND name='deletedAt') ALTER TABLE Users ADD deletedAt DATETIME2 NULL`,
      `IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('PendingRegistrations') AND name='reactivateUserId') ALTER TABLE PendingRegistrations ADD reactivateUserId INT NULL`,
    ];
    for (const s of stmts) await pool.request().query(s);
  },

  async down(pool, sql) {
    // isDeleted has a DEFAULT constraint — must drop constraint before column
    await pool.request().query(`
      DECLARE @cn NVARCHAR(256) = NULL;
      SELECT @cn = dc.name FROM sys.default_constraints dc
        JOIN sys.columns c ON dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id
        WHERE dc.parent_object_id=OBJECT_ID('dbo.Users') AND c.name='isDeleted';
      IF @cn IS NOT NULL EXEC('ALTER TABLE Users DROP CONSTRAINT [' + @cn + ']');
      IF COL_LENGTH('dbo.Users','isDeleted') IS NOT NULL ALTER TABLE Users DROP COLUMN isDeleted;
    `);

    const stmts = [
      `IF COL_LENGTH('dbo.Users','deletedAt') IS NOT NULL ALTER TABLE Users DROP COLUMN deletedAt`,
      `IF COL_LENGTH('dbo.PendingRegistrations','reactivateUserId') IS NOT NULL ALTER TABLE PendingRegistrations DROP COLUMN reactivateUserId`,
    ];
    for (const s of stmts) await pool.request().query(s);
  },
};
