'use strict';

module.exports = {
  version: '000',
  name: 'schema_migrations_table',

  async up(pool, sql) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.SchemaMigrations','U') IS NULL
      BEGIN
        CREATE TABLE SchemaMigrations (
          id         INT IDENTITY(1,1) PRIMARY KEY,
          version    NVARCHAR(10)  NOT NULL,
          name       NVARCHAR(200) NOT NULL,
          appliedAt  DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
          CONSTRAINT UQ_SchemaMigrations_version UNIQUE (version)
        );
      END
    `);
  },

  // ⚠️  Rolling back 000 destroys the migration tracking table entirely.
  // Only use when decommissioning the whole migration system.
  async down(pool, sql) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.SchemaMigrations','U') IS NOT NULL
        DROP TABLE SchemaMigrations;
    `);
  },
};
