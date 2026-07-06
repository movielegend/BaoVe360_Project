-- ============================================
-- BAO VE 360 - SQL SERVER SCHEMA
-- SSMS 20 Compatible
-- ============================================

CREATE DATABASE BaoVe360;
GO

USE BaoVe360;
GO

-- ============================================
-- 1. BANG NHAN VIEN (Users)
-- ============================================
CREATE TABLE Users (
    id INT IDENTITY(1,1) PRIMARY KEY,
    userCode NVARCHAR(20) UNIQUE NOT NULL,
    fullName NVARCHAR(100) NOT NULL,
    phone NVARCHAR(15) UNIQUE NOT NULL,
    passwordHash NVARCHAR(255) NOT NULL,
    idCard NVARCHAR(20) UNIQUE NOT NULL,
    idCardFrontImage NVARCHAR(500) NULL,
    idCardBackImage NVARCHAR(500) NULL,
    avatar NVARCHAR(500) NULL,
    role NVARCHAR(20) NOT NULL DEFAULT 'employee',
    title NVARCHAR(50) NULL,
    joinDate DATE NULL,
    allowanceCoefficient DECIMAL(3,2) DEFAULT 1.00,
    status NVARCHAR(20) DEFAULT 'pending',
    isActive BIT DEFAULT 1,
    createdAt DATETIME2 DEFAULT GETDATE(),
    updatedAt DATETIME2 DEFAULT GETDATE()
);
GO

-- ============================================
-- 2. BANG MUC TIEU (Targets / Customers)
-- ============================================
CREATE TABLE Targets (
    id INT IDENTITY(1,1) PRIMARY KEY,
    targetCode NVARCHAR(20) UNIQUE NOT NULL,
    name NVARCHAR(200) NOT NULL,
    address NVARCHAR(500) NULL,
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    radiusMeters INT DEFAULT 50,
    ratePerHour DECIMAL(12, 2) NOT NULL,
    nightRateMultiplier DECIMAL(3,2) DEFAULT 1.30,
    otRateMultiplier DECIMAL(3,2) DEFAULT 1.50,
    latePenaltyRule NVARCHAR(50) DEFAULT 'per_minute',
    earlyLeavePenaltyRule NVARCHAR(50) DEFAULT 'per_minute',
    status NVARCHAR(20) DEFAULT 'active',
    createdAt DATETIME2 DEFAULT GETDATE()
);
GO

-- ============================================
-- 3. BANG CA LAM VIEC (Shifts)
-- ============================================
CREATE TABLE Shifts (
    id INT IDENTITY(1,1) PRIMARY KEY,
    shiftCode NVARCHAR(20) UNIQUE NOT NULL,
    name NVARCHAR(50) NOT NULL,
    startTime TIME NOT NULL,
    endTime TIME NOT NULL,
    isNightShift BIT DEFAULT 0,
    isOvertime BIT DEFAULT 0,
    targetId INT NULL,
    userId INT NULL,
    shiftDate DATE NOT NULL,
    status NVARCHAR(20) DEFAULT 'scheduled',
    createdAt DATETIME2 DEFAULT GETDATE(),
    FOREIGN KEY (targetId) REFERENCES Targets(id),
    FOREIGN KEY (userId) REFERENCES Users(id)
);
GO

-- ============================================
-- 4. BANG CHAM CONG (CheckIns)
-- ============================================
CREATE TABLE CheckIns (
    id INT IDENTITY(1,1) PRIMARY KEY,
    userId INT NOT NULL,
    targetId INT NOT NULL,
    shiftId INT NULL,
    checkType NVARCHAR(10) NOT NULL,
    checkTime DATETIME2 DEFAULT GETDATE(),
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    distanceMeters INT NULL,
    photoUri NVARCHAR(500) NULL,
    originalPhotoUri NVARCHAR(500) NULL,
    displayPhotoUri NVARCHAR(500) NULL,
    watermarkCreated BIT DEFAULT 0,
    faceVerified BIT DEFAULT 0,
    faceDistance DECIMAL(10, 6) NULL,
    faceSimilarity DECIMAL(10, 6) NULL,
    geminiResult NVARCHAR(MAX) NULL,
    livenessResult NVARCHAR(MAX) NULL,
    verificationScore DECIMAL(5, 2) NULL,
    isInsideGeofence BIT NOT NULL,
    isOfflineSync BIT DEFAULT 0,
    syncedAt DATETIME2 NULL,
    createdAt DATETIME2 DEFAULT GETDATE(),
    FOREIGN KEY (userId) REFERENCES Users(id),
    FOREIGN KEY (targetId) REFERENCES Targets(id),
    FOREIGN KEY (shiftId) REFERENCES Shifts(id)
);
GO

-- ============================================
-- 5. BANG YEU CAU CONG VIEC (Requests)
-- ============================================
CREATE TABLE Requests (
    id INT IDENTITY(1,1) PRIMARY KEY,
    userId INT NOT NULL,
    requestType NVARCHAR(20) NOT NULL,
    title NVARCHAR(200) NULL,
    description NVARCHAR(1000) NULL,
    requestDate DATE NULL,
    status NVARCHAR(20) DEFAULT 'pending',
    approvedBy INT NULL,
    approvedAt DATETIME2 NULL,
    rejectionReason NVARCHAR(500) NULL,
    createdAt DATETIME2 DEFAULT GETDATE(),
    FOREIGN KEY (userId) REFERENCES Users(id),
    FOREIGN KEY (approvedBy) REFERENCES Users(id)
);
GO

-- ============================================
-- 6. BANG CONG CU HO TRO (Equipment)
-- ============================================
CREATE TABLE EquipmentCategories (
    id INT IDENTITY(1,1) PRIMARY KEY,
    categoryCode NVARCHAR(20) UNIQUE NOT NULL,
    name NVARCHAR(100) NOT NULL,
    description NVARCHAR(500) NULL,
    imageUrl NVARCHAR(500) NULL,
    createdAt DATETIME2 DEFAULT GETDATE()
);
GO

CREATE TABLE Equipment (
    id INT IDENTITY(1,1) PRIMARY KEY,
    equipmentCode NVARCHAR(20) UNIQUE NOT NULL,
    categoryId INT NULL,
    name NVARCHAR(100) NOT NULL,
    description NVARCHAR(500) NULL,
    imageUrl NVARCHAR(500) NULL,
    status NVARCHAR(20) DEFAULT 'available',
    conditionNote NVARCHAR(500) NULL,
    createdAt DATETIME2 DEFAULT GETDATE(),
    FOREIGN KEY (categoryId) REFERENCES EquipmentCategories(id)
);
GO

CREATE TABLE EquipmentAssignments (
    id INT IDENTITY(1,1) PRIMARY KEY,
    equipmentId INT NOT NULL,
    userId INT NOT NULL,
    assignedAt DATETIME2 DEFAULT GETDATE(),
    returnedAt DATETIME2 NULL,
    conditionOnReturn NVARCHAR(500) NULL,
    status NVARCHAR(20) DEFAULT 'active',
    FOREIGN KEY (equipmentId) REFERENCES Equipment(id),
    FOREIGN KEY (userId) REFERENCES Users(id)
);
GO

-- ============================================
-- 7. BANG BAO CAO TAI SAN (Equipment Reports)
-- ============================================
CREATE TABLE EquipmentReports (
    id INT IDENTITY(1,1) PRIMARY KEY,
    equipmentId INT NOT NULL,
    userId INT NOT NULL,
    reportType NVARCHAR(20) NOT NULL,
    description NVARCHAR(1000) NULL,
    photoUri NVARCHAR(500) NULL,
    status NVARCHAR(20) DEFAULT 'pending',
    handledBy INT NULL,
    handledAt DATETIME2 NULL,
    createdAt DATETIME2 DEFAULT GETDATE(),
    FOREIGN KEY (equipmentId) REFERENCES Equipment(id),
    FOREIGN KEY (userId) REFERENCES Users(id),
    FOREIGN KEY (handledBy) REFERENCES Users(id)
);
GO

-- ============================================
-- 8. BANG BANG LUONG (Payroll)
-- ============================================
CREATE TABLE Payroll (
    id INT IDENTITY(1,1) PRIMARY KEY,
    userId INT NOT NULL,
    monthYear NVARCHAR(7) NOT NULL,
    totalHours DECIMAL(8,2) DEFAULT 0,
    normalHours DECIMAL(8,2) DEFAULT 0,
    otHours DECIMAL(8,2) DEFAULT 0,
    nightHours DECIMAL(8,2) DEFAULT 0,
    lateMinutes INT DEFAULT 0,
    earlyMinutes INT DEFAULT 0,
    baseSalary DECIMAL(15,2) DEFAULT 0,
    otSalary DECIMAL(15,2) DEFAULT 0,
    nightSalary DECIMAL(15,2) DEFAULT 0,
    allowance DECIMAL(15,2) DEFAULT 0,
    penalty DECIMAL(15,2) DEFAULT 0,
    totalSalary DECIMAL(15,2) DEFAULT 0,
    status NVARCHAR(20) DEFAULT 'draft',
    createdAt DATETIME2 DEFAULT GETDATE(),
    FOREIGN KEY (userId) REFERENCES Users(id)
);
GO

-- ============================================
-- 9. BANG THONG BAO (Notifications)
-- ============================================
CREATE TABLE Notifications (
    id INT IDENTITY(1,1) PRIMARY KEY,
    userId INT NULL,
    title NVARCHAR(200) NOT NULL,
    message NVARCHAR(1000) NULL,
    type NVARCHAR(50) NULL,
    isRead BIT DEFAULT 0,
    relatedId INT NULL,
    relatedType NVARCHAR(50) NULL,
    createdAt DATETIME2 DEFAULT GETDATE()
);
GO

-- ============================================
-- 10. BANG VI TRI REALTIME (LocationTracking)
-- ============================================
CREATE TABLE LocationTracking (
    id INT IDENTITY(1,1) PRIMARY KEY,
    userId INT NOT NULL,
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    accuracy DECIMAL(8,2) NULL,
    isOnline BIT DEFAULT 1,
    recordedAt DATETIME2 DEFAULT GETDATE(),
    FOREIGN KEY (userId) REFERENCES Users(id)
);
GO

-- ============================================
-- 11. BANG DANG KY TAI KHOAN (Pending Registrations)
-- ============================================
CREATE TABLE PendingRegistrations (
    id INT IDENTITY(1,1) PRIMARY KEY,
    fullName NVARCHAR(100) NOT NULL,
    phone NVARCHAR(15) NOT NULL,
    idCard NVARCHAR(20) NOT NULL,
    idCardFrontImage NVARCHAR(500) NULL,
    idCardBackImage NVARCHAR(500) NULL,
    passwordHash NVARCHAR(255) NOT NULL,
    status NVARCHAR(20) DEFAULT 'pending',
    reviewedBy INT NULL,
    reviewedAt DATETIME2 NULL,
    rejectionReason NVARCHAR(500) NULL,
    createdAt DATETIME2 DEFAULT GETDATE()
);
GO
	-- thêm c?t facePhoto
	ALTER TABLE PendingRegistrations
	ADD facePhoto NVARCHAR(500) NULL;
	GO

	--ki?m tra c?u trúc b?ng:
	EXEC sp_help 'PendingRegistrations';

USE BaoVe360;
GO

-- ============================================
-- 12. BANG DU LIEU KHUON MAT (FaceData)
-- ============================================
CREATE TABLE FaceData (
    id INT IDENTITY(1,1) PRIMARY KEY,
    userId INT NOT NULL,
    faceEmbedding VARBINARY(MAX) NULL, -- Vector khuôn m?t (s? dùng sau khi tích h?p AI)
    photoUri NVARCHAR(500) NULL,       -- ?nh khuôn m?t g?c khi dang ký
    createdAt DATETIME2 DEFAULT GETDATE(),
    updatedAt DATETIME2 DEFAULT GETDATE(),
    FOREIGN KEY (userId) REFERENCES Users(id)
);
GO

-- Index cho FaceData
CREATE INDEX IX_FaceData_UserId ON FaceData(userId);
GO

PRINT '? Table FaceData created successfully!';
GO

-- ============================================
-- 13. BANG BAO CAO THIET BI (EquipmentReport)
-- DEPRECATED: Trùng lặp với EquipmentReports (bảng 9 phía trên).
-- Sẽ bị xóa trong Sprint 10 (Database Cleanup).
-- Dùng bảng EquipmentReports thay thế.
-- ============================================
CREATE TABLE EquipmentReport (
    id INT IDENTITY(1,1) PRIMARY KEY,
    userId INT NOT NULL,
    equipmentId NVARCHAR(50) NOT NULL,
    equipmentName NVARCHAR(100) NOT NULL,
    reportType NVARCHAR(20) NOT NULL, -- 'damage' or 'lost'
    note NVARCHAR(500) NULL,
    photoUri NVARCHAR(500) NULL,
    status NVARCHAR(20) DEFAULT 'pending', -- pending, approved, rejected
    reviewedBy INT NULL,
    reviewedAt DATETIME2 NULL,
    createdAt DATETIME2 DEFAULT GETDATE(),
    FOREIGN KEY (userId) REFERENCES Users(id)
);
GO

CREATE INDEX IX_EquipmentReport_UserId ON EquipmentReport(userId);
GO

PRINT '? Table EquipmentReport created successfully!';
GO

-- ============================================
-- INDEXES
-- ============================================
CREATE INDEX IX_CheckIns_UserId ON CheckIns(userId);
CREATE INDEX IX_CheckIns_TargetId ON CheckIns(targetId);
CREATE INDEX IX_CheckIns_CheckTime ON CheckIns(checkTime);
CREATE INDEX IX_Shifts_UserId ON Shifts(userId);
CREATE INDEX IX_Shifts_ShiftDate ON Shifts(shiftDate);
CREATE INDEX IX_Requests_UserId ON Requests(userId);
CREATE INDEX IX_Requests_Status ON Requests(status);
CREATE INDEX IX_EquipmentReports_Status ON EquipmentReports(status);
CREATE INDEX IX_Payroll_UserId ON Payroll(userId);
CREATE INDEX IX_Payroll_MonthYear ON Payroll(monthYear);
CREATE INDEX IX_Notifications_UserId ON Notifications(userId);
CREATE INDEX IX_Notifications_IsRead ON Notifications(isRead);
CREATE INDEX IX_LocationTracking_UserId ON LocationTracking(userId);
CREATE INDEX IX_LocationTracking_RecordedAt ON LocationTracking(recordedAt);
GO

-- ============================================
-- INSERT DU LIEU MAU
-- ============================================

-- Admin account
INSERT INTO Users (userCode, fullName, phone, passwordHash, idCard, role, title, joinDate, status, isActive)
VALUES ('ADMIN001', N'Qu?n Tr? Viên', '0909888888', '$2a$10$N9qo8uLOickgx2ZMRZoMy.Mqr5J5O4hQ4WzK1FqyL7WZ8T1YvG1K2', '079202009999', 'admin', N'Giám d?c', '2020-01-01', 'approved', 1);

-- Employee 1 - Can check in (within target area)
INSERT INTO Users (userCode, fullName, phone, passwordHash, idCard, role, title, joinDate, status, isActive)
VALUES ('NV001', N'Nguy?n Van An', '0909123456', '$2a$10$N9qo8uLOickgx2ZMRZoMy.Mqr5J5O4hQ4WzK1FqyL7WZ8T1YvG1K2', '079202001234', 'employee', N'Nhân viên b?o v?', '2023-03-15', 'approved', 1);

-- Employee 2 - Cannot check in (outside target area)
INSERT INTO Users (userCode, fullName, phone, passwordHash, idCard, role, title, joinDate, status, isActive)
VALUES ('NV002', N'Tr?n Van Bình', '0909234567', '$2a$10$N9qo8uLOickgx2ZMRZoMy.Mqr5J5O4hQ4WzK1FqyL7WZ8T1YvG1K2', '079202005678', 'employee', N'Nhân viên b?o v?', '2023-06-20', 'approved', 1);

-- Employee 3 - Team lead
INSERT INTO Users (userCode, fullName, phone, passwordHash, idCard, role, title, joinDate, allowanceCoefficient, status, isActive)
VALUES ('NV003', N'Lê Th? C?m', '0909345678', '$2a$10$N9qo8uLOickgx2ZMRZoMy.Mqr5J5O4hQ4WzK1FqyL7WZ8T1YvG1K2', '079202003456', 'employee', N'Ð?i tru?ng', '2022-01-10', 1.20, 'approved', 1);
GO

-- Targets with 2 coordinates
INSERT INTO Targets (targetCode, name, address, latitude, longitude, radiusMeters, ratePerHour, status)
VALUES ('MT001', N'V? trí A', N'123 Lê L?i, Qu?n 1, TP.HCM', 21.419417, 105.577167, 50, 25000.00, 'active');

INSERT INTO Targets (targetCode, name, address, latitude, longitude, radiusMeters, ratePerHour, status)
VALUES ('MT002', N'V? trí B', N'456 Nguy?n Van Linh, Qu?n 7, TP.HCM', 21.322278, 105.599028, 50, 20000.00, 'active');
GO

-- Shifts
INSERT INTO Shifts (shiftCode, name, startTime, endTime, isNightShift, targetId, userId, shiftDate, status)
VALUES ('CA001', N'Ca dêm', '22:00', '06:00', 1, 1, 1, '2026-05-01', 'confirmed');

INSERT INTO Shifts (shiftCode, name, startTime, endTime, isNightShift, targetId, userId, shiftDate, status)
VALUES ('CA002', N'Ca ngày', '06:00', '14:00', 0, 1, 1, '2026-05-02', 'confirmed');

INSERT INTO Shifts (shiftCode, name, startTime, endTime, isNightShift, targetId, userId, shiftDate, status)
VALUES ('CA003', N'Ca chi?u', '14:00', '22:00', 0, 2, 2, '2026-05-01', 'confirmed');
GO

-- Equipment Categories
INSERT INTO EquipmentCategories (categoryCode, name, description, imageUrl)
VALUES ('CAT001', N'B? dàm', N'Thi?t b? liên l?c b? dàm chuyên d?ng', 'https://images.unsplash.com/photo-1587829741301-dc798b91add1?w=400');

INSERT INTO EquipmentCategories (categoryCode, name, description, imageUrl)
VALUES ('CAT002', N'Ðèn pin', N'Ðèn pin siêu sáng ch?ng nu?c', 'https://images.unsplash.com/photo-1504829857797-ddff29c27927?w=400');

INSERT INTO EquipmentCategories (categoryCode, name, description, imageUrl)
VALUES ('CAT003', N'Áo ph?n quang', N'Áo ph?n quang b?o h? lao d?ng', 'https://images.unsplash.com/photo-1591195853828-11db59a44f6b?w=400');

INSERT INTO EquipmentCategories (categoryCode, name, description, imageUrl)
VALUES ('CAT004', N'G?y tu?n tra', N'G?y cao su tu?n tra chuyên d?ng', 'https://images.unsplash.com/photo-1589254065878-42c9da997008?w=400');
GO

-- Equipment
INSERT INTO Equipment (equipmentCode, categoryId, name, description, imageUrl, status)
VALUES ('TB001', 1, N'B? dàm Motorola CP1660', N'B? dàm c?m tay 16 kênh', 'https://images.unsplash.com/photo-1587829741301-dc798b91add1?w=400', 'assigned');

INSERT INTO Equipment (equipmentCode, categoryId, name, description, imageUrl, status)
VALUES ('TB002', 2, N'Ðèn pin Fenix PD36R', N'Ðèn pin siêu sáng 1600 lumens', 'https://images.unsplash.com/photo-1504829857797-ddff29c27927?w=400', 'assigned');

INSERT INTO Equipment (equipmentCode, categoryId, name, description, imageUrl, status)
VALUES ('TB003', 3, N'Áo ph?n quang lo?i II', N'Áo ph?n quang tiêu chu?n an toàn', 'https://images.unsplash.com/photo-1591195853828-11db59a44f6b?w=400', 'assigned');

INSERT INTO Equipment (equipmentCode, categoryId, name, description, imageUrl, status)
VALUES ('TB004', 4, N'G?y tu?n tra 60cm', N'G?y cao su chuyên d?ng', 'https://images.unsplash.com/photo-1589254065878-42c9da997008?w=400', 'available');

INSERT INTO Equipment (equipmentCode, categoryId, name, description, imageUrl, status)
VALUES ('TB005', 1, N'B? dàm Kenwood TK-3000', N'B? dàm c?m tay 6 kênh', 'https://images.unsplash.com/photo-1587829741301-dc798b91add1?w=400', 'available');
GO

-- Equipment Assignments
INSERT INTO EquipmentAssignments (equipmentId, userId, assignedAt, status)
VALUES (1, 1, '2026-01-10', 'active');

INSERT INTO EquipmentAssignments (equipmentId, userId, assignedAt, status)
VALUES (2, 1, '2026-01-10', 'active');

INSERT INTO EquipmentAssignments (equipmentId, userId, assignedAt, status)
VALUES (3, 2, '2026-02-01', 'active');
GO

-- Payroll sample
INSERT INTO Payroll (userId, monthYear, totalHours, normalHours, otHours, nightHours, lateMinutes, earlyMinutes, baseSalary, otSalary, nightSalary, allowance, penalty, totalSalary, status)
VALUES (1, '04/2026', 192.00, 160.00, 24.00, 8.00, 15, 0, 4000000.00, 900000.00, 260000.00, 200000.00, 0.00, 5280000.00, 'confirmed');

INSERT INTO Payroll (userId, monthYear, totalHours, normalHours, otHours, nightHours, lateMinutes, earlyMinutes, baseSalary, otSalary, nightSalary, allowance, penalty, totalSalary, status)
VALUES (2, '04/2026', 176.00, 160.00, 16.00, 0.00, 0, 10, 3200000.00, 480000.00, 0.00, 0.00, 50000.00, 3630000.00, 'confirmed');
GO

-- Notifications
INSERT INTO Notifications (userId, title, message, type, isRead, createdAt)
VALUES (NULL, N'Yêu c?u dang ký tài kho?n m?i', N'Có 1 tài kho?n m?i ch? duy?t: Nguy?n Van Dung', 'registration', 0, GETDATE());

INSERT INTO Notifications (userId, title, message, type, isRead, createdAt)
VALUES (NULL, N'Báo cáo hu h?ng thi?t b?', N'B? dàm Motorola CP1660 du?c báo h?ng b?i NV001', 'equipment_report', 0, GETDATE());

INSERT INTO Notifications (userId, title, message, type, isRead, createdAt)
VALUES (1, N'Ca tr?c ngày mai', N'B?n có ca dêm t?i Ngân hàng TPBank (22:00 - 06:00)', 'shift_reminder', 0, GETDATE());
GO

-- Location Tracking (sample positions)
INSERT INTO LocationTracking (userId, latitude, longitude, accuracy, isOnline, recordedAt)
VALUES (1, 21.419417, 105.577167, 5.0, 1, GETDATE());

INSERT INTO LocationTracking (userId, latitude, longitude, accuracy, isOnline, recordedAt)
VALUES (2, 21.350000, 105.620000, 8.0, 1, GETDATE());

INSERT INTO LocationTracking (userId, latitude, longitude, accuracy, isOnline, recordedAt)
VALUES (3, 21.419500, 105.577200, 4.0, 1, GETDATE());
GO

PRINT 'BaoVe360 Database Schema Created Successfully!';
PRINT 'Sample Data Inserted!';
PRINT '';
PRINT '--- TAI KHOAN MAU ---';
PRINT 'Admin: phone=0909888888, password=admin123';
PRINT 'NV1 (cham cong duoc): phone=0909123456, password=123456';
PRINT 'NV2 (khong cham cong duoc - ngoai vung): phone=0909234567, password=123456';
PRINT 'NV3 (Doi truong): phone=0909345678, password=123456';
GO


-- ============================================
-- 15. BANG CAU HINH HE THONG (SystemConfig)
-- ============================================
CREATE TABLE SystemConfig (
    id INT IDENTITY(1,1) PRIMARY KEY,
    configKey NVARCHAR(100) UNIQUE NOT NULL,
    configValue NVARCHAR(500) NOT NULL,
    description NVARCHAR(500) NULL,
    updatedAt DATETIME2 DEFAULT GETDATE()
);
GO

INSERT INTO SystemConfig (configKey, configValue, description) VALUES 
('basicSalaryFixed', '6000000.00', 'Lương cứng cơ bản'),
('standardWorkDays', '26', 'Số công chuẩn/tháng'),
('allowedLeaveDays', '4', 'Số ngày nghỉ phép được phép'),
('allowanceAmount', '1200000.00', 'Phụ cấp thông thường'),
('nightShiftAllowanceAmount', '2000000.00', 'Phụ cấp ca đêm'),
('attendanceBonusAmount', '200000.00', 'Thưởng chuyên cần'),
('overtimeRatePerHour', '25000.00', 'Đơn giá tăng ca/giờ');
GO

-- ============================================
-- MIGRATION: Add leaderId to Users table
-- ============================================

-- 1. Thêm cột leaderId vào bảng Users
ALTER TABLE Users
ADD leaderId INT NULL;
GO

-- 2. Thêm khóa ngoại
ALTER TABLE Users
ADD CONSTRAINT FK_Users_Leader FOREIGN KEY (leaderId) REFERENCES Users(id);
GO

-- 3. Sửa vai trò của mẫu leader từ 'employee' thành 'leader'
UPDATE Users
SET role = 'leader'
WHERE userCode = 'NV003';
GO

-- 4. Gán nhân viên cho leader mẫu
UPDATE Users
SET leaderId = 3 -- NV003 có id=3
WHERE userCode IN ('NV001', 'NV002');
GO

PRINT '✅ Migration completed successfully!';
GO

ALTER TABLE Users ADD email NVARCHAR(255) NULL;
ALTER TABLE PendingRegistrations ADD email NVARCHAR(255) NULL;

select * from PendingRegistrations;
select * from Users;
select * from Shifts;
