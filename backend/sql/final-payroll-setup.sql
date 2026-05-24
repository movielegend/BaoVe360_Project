-- ============================================
-- FINAL PAYROLL SETUP - ONLY NECESSARY COLUMNS
-- ============================================
USE BaoVe360;
GO

PRINT '=============================================';
PRINT '1. CLEAN UP OLD PAYROLL DATA';
PRINT '=============================================';
DELETE FROM Payroll WHERE monthYear IN ('04/2026', '05/2026');
GO

PRINT '=============================================';
PRINT '2. DROP REDUNDANT COLUMNS FROM PAYROLL';
PRINT '=============================================';
-- (Only keep necessary columns - if you need to drop, uncomment below)
-- ALTER TABLE Payroll DROP COLUMN IF EXISTS baseSalary;
-- ALTER TABLE Payroll DROP COLUMN IF EXISTS otSalary;
-- ALTER TABLE Payroll DROP COLUMN IF EXISTS nightSalary;
-- ALTER TABLE Payroll DROP COLUMN IF EXISTS penalty;
-- ALTER TABLE Payroll DROP COLUMN IF EXISTS totalHours;
-- ALTER TABLE Payroll DROP COLUMN IF EXISTS normalHours;
-- ALTER TABLE Payroll DROP COLUMN IF EXISTS otHours;
-- ALTER TABLE Payroll DROP COLUMN IF EXISTS nightHours;
-- ALTER TABLE Payroll DROP COLUMN IF EXISTS lateMinutes;
-- ALTER TABLE Payroll DROP COLUMN IF EXISTS earlyMinutes;
-- PRINT '✅ Dropped redundant columns';
GO

PRINT '=============================================';
PRINT '3. ENSURE ALL REQUIRED NEW COLUMNS EXIST';
PRINT '=============================================';

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'basicSalaryFixed')
BEGIN
    ALTER TABLE Payroll ADD basicSalaryFixed DECIMAL(18,2) DEFAULT 6000000; -- Lương cứng 6 triệu
    PRINT '✅ Added basicSalaryFixed';
END

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'standardWorkDays')
BEGIN
    ALTER TABLE Payroll ADD standardWorkDays INT DEFAULT 26; -- Công chuẩn 26 ngày
    PRINT '✅ Added standardWorkDays';
END

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'actualWorkDays')
BEGIN
    ALTER TABLE Payroll ADD actualWorkDays INT DEFAULT 0; -- Số ngày đi làm thực tế
    PRINT '✅ Added actualWorkDays';
END

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'allowedLeaveDays')
BEGIN
    ALTER TABLE Payroll ADD allowedLeaveDays INT DEFAULT 4; -- Ngày nghỉ phép cho phép (4 ngày)
    PRINT '✅ Added allowedLeaveDays';
END

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'unapprovedLeaveDays')
BEGIN
    ALTER TABLE Payroll ADD unapprovedLeaveDays INT DEFAULT 0; -- Ngày nghỉ ngoài quy định
    PRINT '✅ Added unapprovedLeaveDays';
END

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'allowance')
BEGIN
    ALTER TABLE Payroll ADD allowance DECIMAL(18,2) DEFAULT 1200000; -- Phụ cấp 1.2 triệu
    PRINT '✅ Added allowance';
END

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'nightShiftAllowance')
BEGIN
    ALTER TABLE Payroll ADD nightShiftAllowance DECIMAL(18,2) DEFAULT 2000000; -- Phụ cấp ca đêm 2 triệu
    PRINT '✅ Added nightShiftAllowance';
END

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'attendanceBonus')
BEGIN
    ALTER TABLE Payroll ADD attendanceBonus DECIMAL(18,2) DEFAULT 0; -- Chuyên cần 200k
    PRINT '✅ Added attendanceBonus';
END

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'overtimePay')
BEGIN
    ALTER TABLE Payroll ADD overtimePay DECIMAL(18,2) DEFAULT 0; -- Lương tăng ca
    PRINT '✅ Added overtimePay';
END

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'lateDeduction')
BEGIN
    ALTER TABLE Payroll ADD lateDeduction DECIMAL(18,2) DEFAULT 0; -- Phạt đi trễ
    PRINT '✅ Added lateDeduction';
END

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Payroll') AND name = 'unapprovedLeaveDeduction')
BEGIN
    ALTER TABLE Payroll ADD unapprovedLeaveDeduction DECIMAL(18,2) DEFAULT 0; -- Phạt nghỉ ngoài quy định
    PRINT '✅ Added unapprovedLeaveDeduction';
END
GO

PRINT '=============================================';
PRINT '4. INSERT FINAL PAYROLL DATA FOR MAY 2026';
PRINT '=============================================';

-- Payroll for user13 (NV008 - Năm Thành)
INSERT INTO Payroll (
    userId, monthYear, 
    basicSalaryFixed, standardWorkDays, actualWorkDays, allowedLeaveDays, unapprovedLeaveDays,
    allowance, nightShiftAllowance, attendanceBonus, overtimePay, lateDeduction, unapprovedLeaveDeduction,
    totalSalary, status, createdAt
) VALUES (
    13, '05/2026',
    6000000.00, 26, 24, 4, 2,
    1200000.00, 0.00, 0.00, 0.00, 20833.00, 461538.00,
    6517629.00, 'confirmed', GETDATE()
);

-- Payroll for user14 (NV007 - Abc)
INSERT INTO Payroll (
    userId, monthYear, 
    basicSalaryFixed, standardWorkDays, actualWorkDays, allowedLeaveDays, unapprovedLeaveDays,
    allowance, nightShiftAllowance, attendanceBonus, overtimePay, lateDeduction, unapprovedLeaveDeduction,
    totalSalary, status, createdAt
) VALUES (
    14, '05/2026',
    6000000.00, 26, 25, 4, 1,
    1200000.00, 0.00, 200000.00, 0.00, 41667.00, 230769.00,
    7127598.00, 'confirmed', GETDATE()
);

-- Payroll for user18 (NV004 - Dương thành nam - Ca đêm)
INSERT INTO Payroll (
    userId, monthYear, 
    basicSalaryFixed, standardWorkDays, actualWorkDays, allowedLeaveDays, unapprovedLeaveDays,
    allowance, nightShiftAllowance, attendanceBonus, overtimePay, lateDeduction, unapprovedLeaveDeduction,
    totalSalary, status, createdAt
) VALUES (
    18, '05/2026',
    6000000.00, 26, 26, 4, 0,
    0.00, 2000000.00, 200000.00, 600000.00, 0.00, 0.00,
    10000000.00, 'paid', GETDATE()
);
GO

PRINT '=============================================';
PRINT '✅ DONE! FINAL PAYROLL SETUP COMPLETED!';
PRINT '=============================================';
PRINT 'Files to keep in backend/sql:';
PRINT '  1. schema.sql';
PRINT '  2. final-payroll-setup.sql';
GO
