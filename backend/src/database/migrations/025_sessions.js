'use strict';

/**
 * Migration 025 — Session revocation (SEC-03)
 *
 *   - Users.tokenVersion: monotonically bumped on password change / global logout.
 *     A JWT carries the tokenVersion (`tv`) it was minted with; authMiddleware rejects
 *     any token whose tv < the user's current tokenVersion → instant revoke of ALL old
 *     tokens when the password changes.
 *
 *   - UserSessions: one row per issued token (keyed by JWT `jti`), so an admin can list
 *     active sessions per user and revoke a single device without touching the others.
 *
 * Design notes:
 *   - No FK on userId: session bookkeeping must never block auth or a user hard-delete.
 *   - jti is unique; a revoked session sets revokedAt (soft revoke, keeps audit trail).
 *   - tokenVersion defaults to 0 so every EXISTING token (which has no `tv`, read as 0)
 *     stays valid after deploy — no forced logout until a password actually changes.
 */

const version = '025';
const name    = 'sessions';

async function up(pool, sql) {
  await pool.request().query(`
    IF COL_LENGTH('dbo.Users', 'tokenVersion') IS NULL
      ALTER TABLE Users ADD tokenVersion INT NOT NULL CONSTRAINT DF_Users_tokenVersion DEFAULT 0;
  `);

  await pool.request().query(`
    IF OBJECT_ID('dbo.UserSessions', 'U') IS NULL
    BEGIN
      CREATE TABLE UserSessions (
        id           BIGINT        IDENTITY(1,1) PRIMARY KEY,
        userId       INT           NOT NULL,
        jti          NVARCHAR(64)  NOT NULL,
        tokenVersion INT           NOT NULL DEFAULT 0,
        device       NVARCHAR(200) NULL,
        ip           NVARCHAR(60)  NULL,
        createdAt    DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
        lastSeenAt   DATETIME2     NULL,
        expiresAt    DATETIME2     NULL,
        revokedAt    DATETIME2     NULL,
        revokedBy    INT           NULL
      );

      CREATE UNIQUE INDEX UX_UserSessions_jti    ON UserSessions(jti);
      CREATE INDEX        IX_UserSessions_user   ON UserSessions(userId, revokedAt);
    END
  `);
}

async function down(pool, sql) {
  await pool.request().query(`
    IF OBJECT_ID('dbo.UserSessions', 'U') IS NOT NULL
    BEGIN
      DROP INDEX IF EXISTS IX_UserSessions_user ON UserSessions;
      DROP INDEX IF EXISTS UX_UserSessions_jti  ON UserSessions;
      DROP TABLE UserSessions;
    END
  `);
  await pool.request().query(`
    IF COL_LENGTH('dbo.Users', 'tokenVersion') IS NOT NULL
    BEGIN
      IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_Users_tokenVersion')
        ALTER TABLE Users DROP CONSTRAINT DF_Users_tokenVersion;
      ALTER TABLE Users DROP COLUMN tokenVersion;
    END
  `);
}

module.exports = { version, name, up, down };
