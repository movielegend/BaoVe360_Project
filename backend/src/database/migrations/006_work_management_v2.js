'use strict';

const fs   = require('fs');
const path = require('path');

module.exports = {
  version: '006',
  name: 'work_management_v2',

  async up(pool, sql) {
    const masterSqlPath = path.join(__dirname, '..', '..', '..', 'sql', 'work-management-MASTER.sql');
    if (!fs.existsSync(masterSqlPath)) {
      console.warn('[Migration 006] work-management-MASTER.sql not found — skipping');
      return;
    }
    const masterSql = fs.readFileSync(masterSqlPath, 'utf8');
    await pool.request().query(masterSql);
  },

  async down(pool, sql) {
    // Drop WorkV2 tables in reverse FK dependency order (children before parents)
    const tables = [
      'WorkUserKPISnapshots',
      'WorkKPISnapshots',
      'WorkItemTemplateChecklistItems',
      'WorkItemTemplateChecklists',
      'WorkItemTemplates',
      'WorkItemReminders',
      'SLAConfigs',
      'WorkItemSOPs',
      'WorkItemAttachments',
      'WorkItemExtensions',
      'WorkItemHistory',
      'WorkItemMentions',
      'WorkItemCommentFiles',
      'WorkItemComments',
      'WorkItemChecklistItems',
      'WorkItemChecklists',
      'WorkItemAssignees',
      'CrossDeptWorkflows',
      'UserFCMTokens',
      'WorkItems',
      'Departments',
    ];
    for (const t of tables) {
      await pool.request().query(
        `IF OBJECT_ID('dbo.${t}','U') IS NOT NULL DROP TABLE ${t}`
      );
    }
  },
};
