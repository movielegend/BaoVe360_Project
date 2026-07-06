'use strict';

/**
 * Migration 024 — Audit Log
 *
 * Append-only trail of sensitive actions (who / what / when + optional before/after).
 *
 * Design notes:
 *   - No FK on actorId: audit writes must never fail on referential issues, and the
 *     trail must survive any future hard-delete of a user.
 *   - entityId is NVARCHAR so it can hold numeric ids or codes (e.g. 'NV003').
 *   - metadata is a JSON blob for structured before/after context.
 */

const version = '024';
const name    = 'audit_log';

async function up(pool, sql) {
  await pool.request().query(`
    IF OBJECT_ID('dbo.AuditLog', 'U') IS NULL
    BEGIN
      CREATE TABLE AuditLog (
        id         BIGINT        IDENTITY(1,1) PRIMARY KEY,
        actorId    INT           NULL,
        actorRole  NVARCHAR(20)  NULL,
        action     NVARCHAR(60)  NOT NULL,
        entity     NVARCHAR(60)  NOT NULL,
        entityId   NVARCHAR(60)  NULL,
        summary    NVARCHAR(400) NULL,
        metadata   NVARCHAR(MAX) NULL,
        ip         NVARCHAR(60)  NULL,
        createdAt  DATETIME2     NOT NULL DEFAULT SYSDATETIME()
      );

      CREATE INDEX IX_AuditLog_entity    ON AuditLog(entity, entityId);
      CREATE INDEX IX_AuditLog_actor     ON AuditLog(actorId);
      CREATE INDEX IX_AuditLog_createdAt ON AuditLog(createdAt DESC);
    END
  `);
}

async function down(pool, sql) {
  await pool.request().query(`
    IF OBJECT_ID('dbo.AuditLog', 'U') IS NOT NULL
    BEGIN
      DROP INDEX IF EXISTS IX_AuditLog_createdAt ON AuditLog;
      DROP INDEX IF EXISTS IX_AuditLog_actor     ON AuditLog;
      DROP INDEX IF EXISTS IX_AuditLog_entity    ON AuditLog;
      DROP TABLE AuditLog;
    END
  `);
}

module.exports = { version, name, up, down };
