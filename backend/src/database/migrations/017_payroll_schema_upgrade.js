'use strict';

/**
 * Migration 017 — Payroll Schema Upgrade (V2)
 *
 * Context:
 *   The original Payroll table (schema.sql) was designed with a coarse breakdown
 *   (baseSalary, otSalary, nightSalary, penalty). The generate-payroll business
 *   logic evolved to a richer V2 model that stores detailed components used in
 *   the admin list view and the per-employee export.
 *
 *   These V2 columns were previously added ad-hoc via final-payroll-setup.sql
 *   (not tracked by the migration system). This migration formalises them.
 *
 * Scope:
 *   1. ADD 10 missing V2 columns (idempotent via COL_LENGTH)
 *   2. Fix CK_Payroll_status: previous definition in migration 013 only allowed
 *      ('draft','confirmed','paid') — the code writes 'calculated' and 'unpaid'.
 *      Drop and re-add with the correct 5-value enum.
 *   3. ADD IX_Payroll_Status covering index for status-filtered admin queries.
 *
 * NOT in scope:
 *   - Business logic changes
 *   - Dropping legacy V1 columns (baseSalary, otSalary, nightSalary, penalty)
 *     — still inserted by generate logic, kept for historical data
 *   - Changing precision of existing DECIMAL columns (ALTER COLUMN would lock table)
 *   - NOT NULL constraints on new columns (existing rows backfill via DEFAULT)
 */

// Named DEFAULT constraints for clean down() teardown
const DEFAULTS = [
  { col: 'basicSalaryFixed',        name: 'DF_Payroll_basicSalaryFixed',        ddl: 'DECIMAL(18,2)',  val: '6000000.00' },
  { col: 'standardWorkDays',        name: 'DF_Payroll_standardWorkDays',        ddl: 'INT',            val: '26'         },
  { col: 'actualWorkDays',          name: 'DF_Payroll_actualWorkDays',          ddl: 'INT',            val: '0'          },
  { col: 'allowedLeaveDays',        name: 'DF_Payroll_allowedLeaveDays',        ddl: 'INT',            val: '4'          },
  { col: 'unapprovedLeaveDays',     name: 'DF_Payroll_unapprovedLeaveDays',     ddl: 'INT',            val: '0'          },
  { col: 'nightShiftAllowance',     name: 'DF_Payroll_nightShiftAllowance',     ddl: 'DECIMAL(18,2)',  val: '0.00'       },
  { col: 'attendanceBonus',         name: 'DF_Payroll_attendanceBonus',         ddl: 'DECIMAL(18,2)',  val: '0.00'       },
  { col: 'overtimePay',             name: 'DF_Payroll_overtimePay',             ddl: 'DECIMAL(18,2)',  val: '0.00'       },
  { col: 'lateDeduction',           name: 'DF_Payroll_lateDeduction',           ddl: 'DECIMAL(18,2)',  val: '0.00'       },
  { col: 'unapprovedLeaveDeduction',name: 'DF_Payroll_unapprovedLeaveDeduction',ddl: 'DECIMAL(18,2)',  val: '0.00'       },
];

module.exports = {
  version: '017',
  name: 'payroll_schema_upgrade',

  async up(pool, sql) {
    // ── 1. ADD MISSING V2 COLUMNS ────────────────────────────────────────────
    for (const { col, name, ddl, val } of DEFAULTS) {
      await pool.request().query(`
        IF COL_LENGTH('dbo.Payroll', '${col}') IS NULL
          ALTER TABLE Payroll
            ADD ${col} ${ddl} NOT NULL
            CONSTRAINT ${name} DEFAULT ${val};
      `);
    }

    // ── 2. FIX CK_Payroll_status (013 only had 3 values; code uses 5) ────────
    //
    // Drop the old constraint regardless of which migration created it,
    // then add the correct 5-value version with WITH NOCHECK so existing rows
    // that pre-date this migration are not rejected.
    await pool.request().query(`
      IF EXISTS (
        SELECT 1 FROM sys.check_constraints
        WHERE name = 'CK_Payroll_status'
          AND parent_object_id = OBJECT_ID('dbo.Payroll')
      )
        ALTER TABLE Payroll DROP CONSTRAINT CK_Payroll_status;
    `);
    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.check_constraints
        WHERE name = 'CK_Payroll_status'
          AND parent_object_id = OBJECT_ID('dbo.Payroll')
      )
        ALTER TABLE Payroll
          WITH NOCHECK
          ADD CONSTRAINT CK_Payroll_status
          CHECK (status IN ('draft','calculated','confirmed','paid','unpaid'));
    `);

    // ── 3. ADD NON-NEGATIVE CHECK CONSTRAINTS ────────────────────────────────
    //
    // Guard numeric columns against accidental negative values.
    const nonNegChecks = [
      ['CK_Payroll_totalSalary_nn',           'totalSalary >= 0'],
      ['CK_Payroll_basicSalaryFixed_nn',       'basicSalaryFixed >= 0'],
      ['CK_Payroll_standardWorkDays_nn',       'standardWorkDays > 0'],
      ['CK_Payroll_actualWorkDays_nn',         'actualWorkDays >= 0'],
      ['CK_Payroll_allowedLeaveDays_nn',       'allowedLeaveDays >= 0'],
      ['CK_Payroll_unapprovedLeaveDays_nn',    'unapprovedLeaveDays >= 0'],
      ['CK_Payroll_nightShiftAllowance_nn',    'nightShiftAllowance >= 0'],
      ['CK_Payroll_attendanceBonus_nn',        'attendanceBonus >= 0'],
      ['CK_Payroll_overtimePay_nn',            'overtimePay >= 0'],
      ['CK_Payroll_lateDeduction_nn',          'lateDeduction >= 0'],
      ['CK_Payroll_unapprovedLeaveDeduction_nn','unapprovedLeaveDeduction >= 0'],
    ];
    for (const [constraintName, expression] of nonNegChecks) {
      await pool.request().query(`
        IF NOT EXISTS (
          SELECT 1 FROM sys.check_constraints
          WHERE name = '${constraintName}'
            AND parent_object_id = OBJECT_ID('dbo.Payroll')
        )
          ALTER TABLE Payroll
            WITH NOCHECK
            ADD CONSTRAINT ${constraintName} CHECK (${expression});
      `);
    }

    // ── 4. ADD COVERING INDEX FOR STATUS FILTER ───────────────────────────────
    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE name = 'IX_Payroll_Status_MonthYear'
          AND object_id = OBJECT_ID('dbo.Payroll')
      )
        CREATE INDEX IX_Payroll_Status_MonthYear
          ON Payroll(status, monthYear)
          INCLUDE (userId, totalSalary);
    `);
  },

  async down(pool, sql) {
    // Drop covering index
    await pool.request().query(`
      IF EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE name = 'IX_Payroll_Status_MonthYear'
          AND object_id = OBJECT_ID('dbo.Payroll')
      )
        DROP INDEX IX_Payroll_Status_MonthYear ON Payroll;
    `);

    // Drop non-negative CHECK constraints
    const nonNegNames = [
      'CK_Payroll_totalSalary_nn',
      'CK_Payroll_basicSalaryFixed_nn',
      'CK_Payroll_standardWorkDays_nn',
      'CK_Payroll_actualWorkDays_nn',
      'CK_Payroll_allowedLeaveDays_nn',
      'CK_Payroll_unapprovedLeaveDays_nn',
      'CK_Payroll_nightShiftAllowance_nn',
      'CK_Payroll_attendanceBonus_nn',
      'CK_Payroll_overtimePay_nn',
      'CK_Payroll_lateDeduction_nn',
      'CK_Payroll_unapprovedLeaveDeduction_nn',
    ];
    for (const name of nonNegNames) {
      await pool.request().query(`
        IF EXISTS (
          SELECT 1 FROM sys.check_constraints
          WHERE name = '${name}' AND parent_object_id = OBJECT_ID('dbo.Payroll')
        )
          ALTER TABLE Payroll DROP CONSTRAINT ${name};
      `);
    }

    // Restore CK_Payroll_status to migration-013 definition (3 values)
    await pool.request().query(`
      IF EXISTS (
        SELECT 1 FROM sys.check_constraints
        WHERE name = 'CK_Payroll_status'
          AND parent_object_id = OBJECT_ID('dbo.Payroll')
      )
        ALTER TABLE Payroll DROP CONSTRAINT CK_Payroll_status;
    `);
    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.check_constraints
        WHERE name = 'CK_Payroll_status'
          AND parent_object_id = OBJECT_ID('dbo.Payroll')
      )
        ALTER TABLE Payroll
          WITH NOCHECK
          ADD CONSTRAINT CK_Payroll_status
          CHECK (status IN ('draft','confirmed','paid'));
    `);

    // Drop DEFAULT constraints before dropping columns
    for (const { name } of DEFAULTS) {
      await pool.request().query(`
        IF EXISTS (
          SELECT 1 FROM sys.default_constraints
          WHERE name = '${name}' AND parent_object_id = OBJECT_ID('dbo.Payroll')
        )
          ALTER TABLE Payroll DROP CONSTRAINT ${name};
      `);
    }

    // Drop V2 columns (reverse order)
    for (const { col } of [...DEFAULTS].reverse()) {
      await pool.request().query(`
        IF COL_LENGTH('dbo.Payroll', '${col}') IS NOT NULL
          ALTER TABLE Payroll DROP COLUMN ${col};
      `);
    }
  },
};
