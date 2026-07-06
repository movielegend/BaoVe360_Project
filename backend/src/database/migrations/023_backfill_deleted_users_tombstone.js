'use strict';

/**
 * Migration 023 — Backfill tombstone for users deleted before 022
 *
 * Rows soft-deleted before deleteUser() started tombstoning phone/idCard
 * (see 022_users_original_contact.js) are stuck half-fixed: isDeleted=1
 * but phone/idCard still hold the live original values (never freed),
 * and originalPhone/originalIdCard are NULL (pendingRegistrations.service.js
 * can't find them via the conflict-detection query). Re-registering with
 * that phone/idCard falls through to "create new user" and crashes with a
 * raw UNIQUE constraint violation. This backfills the same tombstone
 * treatment onto every already-deleted row that was missed.
 */

const version = '023';
const name    = 'backfill_deleted_users_tombstone';

async function up(pool, sql) {
  await pool.request().query(`
    UPDATE Users
    SET originalPhone = phone, originalIdCard = idCard,
        phone = CONCAT('DEL', id), idCard = CONCAT('DEL', id)
    WHERE isDeleted = 1 AND originalPhone IS NULL;
  `);
}

async function down(pool, sql) {
  // Not reversible — original phone/idCard already lives in originalPhone/originalIdCard
  // for any row this touched; a real rollback would need to copy them back manually.
}

module.exports = { version, name, up, down };
