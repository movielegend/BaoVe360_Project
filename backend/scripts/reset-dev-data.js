'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const sql = require('mssql');

const CONFIRM_TOKEN = 'RESET_DEV_DATA';

const args = new Set(process.argv.slice(2));
const execute = args.has('--execute');
const confirmed = process.argv.includes(`--confirm=${CONFIRM_TOKEN}`);

const dbPort = process.env.DB_PORT ? Number(process.env.DB_PORT) : 1433;
const dbConfig = {
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD,
  server: process.env.DB_SERVER || 'localhost',
  port: dbPort,
  database: process.env.DB_NAME || 'BaoVe360',
  options: {
    encrypt: process.env.DB_ENCRYPT ? process.env.DB_ENCRYPT === 'true' : false,
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE ? process.env.DB_TRUST_SERVER_CERTIFICATE === 'true' : true,
  },
};

const DELETE_ALL_TABLES = [
  'AuditLog',
  'WorkItemTemplateChecklistItems',
  'WorkItemTemplateChecklists',
  'WorkItemCommentFiles',
  'WorkItemMentions',
  'WorkItemComments',
  'WorkItemChecklistItems',
  'WorkItemChecklists',
  'WorkItemAttachments',
  'WorkItemSOPs',
  'WorkItemReminders',
  'WorkItemAssignees',
  'WorkItemHistory',
  'WorkItemExtensions',
  'CrossDeptWorkflows',
  'WorkItems',
  'WorkItemTemplates',
  'WorkKPISnapshots',
  'WorkUserKPISnapshots',
  'SLAConfigs',
  'TaskAssignments',
  'TaskStatusHistory',
  'TaskExtensions',
  'Tasks',
  'SalaryDeductions',
  'Timesheets',
  'Payroll',
  'CheckIns',
  'LocationTracking',
  'Requests',
  'EmployeeShiftAssignments',
  'Shifts',
  'TargetAssignments',
  'EquipmentAssignments',
  'EquipmentReports',
  'EquipmentReport',
  'FaceData',
  'Notifications',
  'UserFCMTokens',
  'PendingRegistrations',
];

const DELETE_AFTER_USER_REFS_CLEARED = [
  'Departments',
];

function quoteName(name) {
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`Unsafe table name: ${name}`);
  return `[${name}]`;
}

function execIfTable(table, sqlText) {
  const safeTable = table.replace(/'/g, "''");
  const safeSql = sqlText.replace(/'/g, "''");
  return `IF OBJECT_ID('dbo.${safeTable}', 'U') IS NOT NULL EXEC(N'${safeSql}');`;
}

async function tableExists(pool, table) {
  const result = await pool.request()
    .input('tableName', sql.NVarChar, table)
    .query("SELECT CASE WHEN OBJECT_ID('dbo.' + @tableName, 'U') IS NULL THEN 0 ELSE 1 END AS existsFlag");
  return result.recordset[0]?.existsFlag === 1;
}

async function countRows(pool, table, where = '1 = 1') {
  if (!(await tableExists(pool, table))) return null;
  const result = await pool.request().query(`SELECT COUNT_BIG(*) AS count FROM dbo.${quoteName(table)} WHERE ${where}`);
  return Number(result.recordset[0]?.count || 0);
}

async function collectCounts(pool) {
  const tableSet = new Set([
    'Users',
    'UserSessions',
    'Departments',
    ...DELETE_ALL_TABLES,
    ...DELETE_AFTER_USER_REFS_CLEARED,
  ]);

  const counts = [];
  for (const table of [...tableSet].sort()) {
    const count = await countRows(pool, table);
    if (count !== null) counts.push({ table, count });
  }
  return counts;
}

function buildResetSql() {
  const statements = [];

  statements.push(`
IF OBJECT_ID('dbo.Users', 'U') IS NOT NULL
BEGIN
  UPDATE dbo.Users
  SET departmentId = NULL,
      leaderId = NULL
  WHERE departmentId IS NOT NULL
     OR leaderId IS NOT NULL;
END;
`);

  statements.push(execIfTable('Departments', 'UPDATE dbo.Departments SET leaderId = NULL'));
  statements.push(execIfTable('WorkItems', 'UPDATE dbo.WorkItems SET parentId = NULL, templateId = NULL'));

  statements.push(execIfTable(
    'UserSessions',
    "DELETE FROM dbo.UserSessions WHERE userId NOT IN (SELECT id FROM dbo.Users WHERE role = 'admin' AND ISNULL(isDeleted, 0) = 0)"
  ));

  for (const table of DELETE_ALL_TABLES) {
    statements.push(execIfTable(table, `DELETE FROM dbo.${quoteName(table)}`));
  }

  for (const table of DELETE_AFTER_USER_REFS_CLEARED) {
    statements.push(execIfTable(table, `DELETE FROM dbo.${quoteName(table)}`));
  }

  statements.push(`
IF OBJECT_ID('dbo.Users', 'U') IS NOT NULL
BEGIN
  UPDATE dbo.Users
  SET status = 'approved',
      isActive = 1,
      isDeleted = 0,
      deletedAt = NULL,
      updatedAt = SYSDATETIME()
  WHERE role = 'admin';

  DELETE FROM dbo.Users WHERE ISNULL(role, '') <> 'admin';
END;
`);

  return statements.join('\n');
}

function printCounts(title, counts) {
  console.log(`\n${title}`);
  console.table(counts.filter((row) => row.count > 0));
}

async function main() {
  if (!process.env.DB_PASSWORD) {
    throw new Error('DB_PASSWORD is missing. Set it in backend/.env first.');
  }

  if (execute && !confirmed) {
    throw new Error(`Refusing to write. Re-run with --execute --confirm=${CONFIRM_TOKEN}`);
  }

  let pool;
  try {
    pool = await sql.connect(dbConfig);
    const adminCount = await countRows(pool, 'Users', "role = 'admin' AND ISNULL(isDeleted, 0) = 0");
    if (!adminCount) {
      throw new Error('No active admin user found. Reset would leave the app without an admin account.');
    }

    const before = await collectCounts(pool);
    printCounts('Current data snapshot', before);

    if (!execute) {
      console.log('\nDRY RUN ONLY. No data was changed.');
      console.log(`To execute: npm run db:reset:dev`);
      console.log('\nReset will keep active admin users and remove non-admin users plus user/work/task operational data.');
      return;
    }

    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      await new sql.Request(tx).batch(buildResetSql());
      await tx.commit();
    } catch (err) {
      try { await tx.rollback(); } catch {}
      throw err;
    }

    const after = await collectCounts(pool);
    printCounts('Data snapshot after reset', after);
    console.log('\nReset complete. Only admin users should remain.');
  } finally {
    if (pool) await pool.close();
  }
}

main().catch((err) => {
  console.error('[reset-dev-data] ERROR:', err.message);
  process.exit(1);
});
