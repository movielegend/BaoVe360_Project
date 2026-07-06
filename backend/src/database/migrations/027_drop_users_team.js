'use strict';

/**
 * Migration 027 — Gộp `team` (legacy) vào `departmentId` rồi DROP cột team
 *
 * Bối cảnh: `Users.team` (NVARCHAR free-text) là field cũ, đã được thay bằng
 * `Users.departmentId` (FK → Departments). Nhiều nơi từng dùng fallback
 * "departmentId IS NULL AND team IN (dept.name, dept.code)" để suy ra phòng ban
 * cho NV chưa migrate. Migration này hoàn tất việc gộp:
 *
 *   1. Backfill: NV nào chưa có departmentId nhưng team khớp tên/mã 1 phòng ban
 *      → gán departmentId tương ứng.
 *   2. Guard an toàn (KHÔNG mất dữ liệu): nếu còn NV team IS NOT NULL mà
 *      departmentId vẫn NULL và team không khớp phòng nào → THROW để dừng,
 *      KHÔNG drop cột. Admin phải xử lý tay (gán phòng) rồi chạy lại.
 *   3. Chỉ khi không còn ai kẹt mới DROP COLUMN team.
 *
 * Không hoàn tác được phần dữ liệu: down() chỉ dựng lại cột rỗng.
 */

const version = '027';
const name    = 'drop_users_team';

async function up(pool, sql) {
  // Cột đã bị drop từ lần chạy trước → coi như xong.
  const colCheck = await pool.request().query(
    `SELECT COL_LENGTH('dbo.Users','team') AS len`
  );
  if (colCheck.recordset[0].len === null) {
    return;
  }

  // 1. Backfill departmentId từ team (khớp theo name HOẶC code của phòng ban)
  await pool.request().query(`
    UPDATE u
    SET u.departmentId = d.id
    FROM Users u
    JOIN Departments d ON u.team IN (d.name, d.code)
    WHERE u.departmentId IS NULL AND u.team IS NOT NULL;
  `);

  // 2. Guard: còn NV nào có team nhưng vẫn chưa map được phòng?
  const stuck = await pool.request().query(`
    SELECT u.id, u.userCode, u.fullName, u.team
    FROM Users u
    WHERE u.team IS NOT NULL AND u.departmentId IS NULL;
  `);
  if (stuck.recordset.length > 0) {
    const list = stuck.recordset
      .map(r => `#${r.id} ${r.userCode} (team="${r.team}")`)
      .join(', ');
    throw new Error(
      `Không thể DROP cột team: còn ${stuck.recordset.length} nhân sự có team nhưng không khớp ` +
      `phòng ban nào. Hãy gán phòng ban thủ công cho các NV sau rồi chạy lại migration: ${list}`
    );
  }

  // 3. An toàn — DROP cột team. Cột này không có FK/default/index riêng.
  await pool.request().query(`
    IF COL_LENGTH('dbo.Users','team') IS NOT NULL
      ALTER TABLE Users DROP COLUMN team;
  `);
}

async function down(pool, sql) {
  // Không hoàn tác được dữ liệu team đã bị xoá — chỉ dựng lại cột rỗng.
  await pool.request().query(`
    IF COL_LENGTH('dbo.Users','team') IS NULL
      ALTER TABLE Users ADD team NVARCHAR(100) NULL;
  `);
}

module.exports = { version, name, up, down };
