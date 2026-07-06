-- ================================================================
-- BaoVe360 Work Management V2.1 — Phase 2 Migration
-- Attachments, SOPs, Evidence fields, SLA configs
-- Run once. All statements are idempotent.
-- ================================================================

-- ----------------------------------------------------------------
-- 1. WorkItemAttachments — file đính kèm cho WorkItems
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemAttachments','U') IS NULL
BEGIN
    CREATE TABLE WorkItemAttachments (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        workItemId      INT NOT NULL,
        commentId       INT NULL,         -- đính kèm trong comment (tuỳ chọn)
        uploadedBy      INT NOT NULL,

        -- File metadata
        fileType        NVARCHAR(10)  NOT NULL DEFAULT 'IMAGE'
                        CHECK (fileType IN ('IMAGE','VIDEO','AUDIO','DOC','OTHER')),
        fileName        NVARCHAR(500) NOT NULL,
        fileSize        BIGINT NULL,
        mimeType        NVARCHAR(100) NULL,
        fileUri         NVARCHAR(1000) NOT NULL,   -- path/URL đến file
        thumbnailUri    NVARCHAR(1000) NULL,
        duration        INT NULL,                  -- giây, dùng cho video/audio

        -- Evidence metadata
        isEvidence      BIT NOT NULL DEFAULT 0,
        gpsLat          DECIMAL(10,7) NULL,
        gpsLng          DECIMAL(10,7) NULL,
        gpsAccuracy     DECIMAL(8,2) NULL,
        capturedAt      DATETIME2 NULL,            -- thời điểm thực tế chụp

        isDeleted       BIT NOT NULL DEFAULT 0,
        deletedAt       DATETIME2 NULL,
        createdAt       DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WIA_workItemId ON WorkItemAttachments(workItemId) WHERE isDeleted = 0;
    CREATE INDEX IX_WIA_commentId  ON WorkItemAttachments(commentId)  WHERE isDeleted = 0;
    CREATE INDEX IX_WIA_uploadedBy ON WorkItemAttachments(uploadedBy) WHERE isDeleted = 0;

    PRINT '✅ WorkItemAttachments created';
END
ELSE
    PRINT '⏭ WorkItemAttachments already exists';

-- ----------------------------------------------------------------
-- 2. WorkItemSOPs — Standard Operating Procedure
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemSOPs','U') IS NULL
BEGIN
    CREATE TABLE WorkItemSOPs (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,
        title       NVARCHAR(300) NOT NULL,
        content     NVARCHAR(MAX) NOT NULL,    -- Markdown
        version     INT NOT NULL DEFAULT 1,
        isActive    BIT NOT NULL DEFAULT 1,
        createdBy   INT NOT NULL,
        updatedBy   INT NULL,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updatedAt   DATETIME2 NULL
    );

    CREATE INDEX IX_WISOP_workItemId ON WorkItemSOPs(workItemId) WHERE isActive = 1;

    PRINT '✅ WorkItemSOPs created';
END
ELSE
    PRINT '⏭ WorkItemSOPs already exists';

-- ----------------------------------------------------------------
-- 3. SLAConfigs — Cấu hình SLA linh hoạt theo dept/priority
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.SLAConfigs','U') IS NULL
BEGIN
    CREATE TABLE SLAConfigs (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        departmentId    INT NULL,              -- NULL = default toàn hệ thống
        priority        NVARCHAR(10) NOT NULL,
        slaHours        INT NOT NULL,
        createdAt       DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT UQ_SLA_Dept_Priority UNIQUE (departmentId, priority)
    );

    -- Seed defaults
    INSERT INTO SLAConfigs (departmentId, priority, slaHours) VALUES
        (NULL, 'CRITICAL',  2),
        (NULL, 'HIGH',      8),
        (NULL, 'MEDIUM',   24),
        (NULL, 'LOW',      72);

    PRINT '✅ SLAConfigs created and seeded';
END
ELSE
    PRINT '⏭ SLAConfigs already exists';

-- ----------------------------------------------------------------
-- 4. WorkItemReminders — log reminder đã gửi
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemReminders','U') IS NULL
BEGIN
    CREATE TABLE WorkItemReminders (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        workItemId      INT NOT NULL,
        reminderType    NVARCHAR(30) NOT NULL,
        -- 'UNACCEPTED_24H','DEADLINE_2H','DEADLINE_1H','OVERDUE','SLA_BREACH'
        sentAt          DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        sentToUserId    INT NOT NULL
    );

    CREATE INDEX IX_WIR_workItemId ON WorkItemReminders(workItemId);
    CREATE INDEX IX_WIR_type_sent  ON WorkItemReminders(reminderType, sentAt);

    PRINT '✅ WorkItemReminders created';
END
ELSE
    PRINT '⏭ WorkItemReminders already exists';

-- ----------------------------------------------------------------
-- 5. UserFCMTokens — Push notification tokens
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.UserFCMTokens','U') IS NULL
BEGIN
    CREATE TABLE UserFCMTokens (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        userId      INT NOT NULL,
        token       NVARCHAR(500) NOT NULL,
        platform    NVARCHAR(10) NOT NULL DEFAULT 'android'
                    CHECK (platform IN ('ios','android','web')),
        isActive    BIT NOT NULL DEFAULT 1,
        lastSeenAt  DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT UQ_FCMToken UNIQUE (token)
    );

    CREATE INDEX IX_FCM_userId ON UserFCMTokens(userId) WHERE isActive = 1;

    PRINT '✅ UserFCMTokens created';
END
ELSE
    PRINT '⏭ UserFCMTokens already exists';

-- ----------------------------------------------------------------
-- 6. ALTER WorkItems — thêm các cột evidence + extension tracking
-- ----------------------------------------------------------------
IF COL_LENGTH('dbo.WorkItems','requireEvidence') IS NULL
BEGIN
    ALTER TABLE WorkItems ADD requireEvidence BIT NOT NULL DEFAULT 0;
    PRINT '✅ WorkItems.requireEvidence added';
END

IF COL_LENGTH('dbo.WorkItems','requireGPS') IS NULL
BEGIN
    ALTER TABLE WorkItems ADD requireGPS BIT NOT NULL DEFAULT 0;
    PRINT '✅ WorkItems.requireGPS added';
END

IF COL_LENGTH('dbo.WorkItems','requireFace') IS NULL
BEGIN
    ALTER TABLE WorkItems ADD requireFace BIT NOT NULL DEFAULT 0;
    PRINT '✅ WorkItems.requireFace added';
END

IF COL_LENGTH('dbo.WorkItems','requireCheckin') IS NULL
BEGIN
    ALTER TABLE WorkItems ADD requireCheckin BIT NOT NULL DEFAULT 0;
    PRINT '✅ WorkItems.requireCheckin added';
END

IF COL_LENGTH('dbo.WorkItems','templateId') IS NULL
BEGIN
    ALTER TABLE WorkItems ADD templateId INT NULL;
    PRINT '✅ WorkItems.templateId added';
END

IF COL_LENGTH('dbo.WorkItems','originalDeadline') IS NULL
BEGIN
    ALTER TABLE WorkItems ADD originalDeadline DATETIME2 NULL;
    PRINT '✅ WorkItems.originalDeadline added';
END

IF COL_LENGTH('dbo.WorkItems','extensionCount') IS NULL
BEGIN
    ALTER TABLE WorkItems ADD extensionCount TINYINT NOT NULL DEFAULT 0;
    PRINT '✅ WorkItems.extensionCount added';
END

-- ----------------------------------------------------------------
-- 7. ALTER WorkItemChecklistItems — evidence support
-- ----------------------------------------------------------------
IF COL_LENGTH('dbo.WorkItemChecklistItems','isRequired') IS NULL
BEGIN
    ALTER TABLE WorkItemChecklistItems ADD isRequired BIT NOT NULL DEFAULT 0;
    PRINT '✅ WorkItemChecklistItems.isRequired added';
END

IF COL_LENGTH('dbo.WorkItemChecklistItems','evidenceRequired') IS NULL
BEGIN
    ALTER TABLE WorkItemChecklistItems ADD evidenceRequired BIT NOT NULL DEFAULT 0;
    PRINT '✅ WorkItemChecklistItems.evidenceRequired added';
END

-- ----------------------------------------------------------------
-- 8. ALTER CrossDeptWorkflows — SLA tracking
-- ----------------------------------------------------------------
IF COL_LENGTH('dbo.CrossDeptWorkflows','slaHours') IS NULL
BEGIN
    ALTER TABLE CrossDeptWorkflows ADD slaHours INT NULL;
    PRINT '✅ CrossDeptWorkflows.slaHours added';
END

IF COL_LENGTH('dbo.CrossDeptWorkflows','slaStartedAt') IS NULL
BEGIN
    ALTER TABLE CrossDeptWorkflows ADD slaStartedAt DATETIME2 NULL;
    PRINT '✅ CrossDeptWorkflows.slaStartedAt added';
END

-- ----------------------------------------------------------------
-- 9. ALTER WorkKPISnapshots — thêm metrics còn thiếu
-- ----------------------------------------------------------------
IF COL_LENGTH('dbo.WorkKPISnapshots','slaBreachCount') IS NULL
BEGIN
    ALTER TABLE WorkKPISnapshots ADD slaBreachCount INT NOT NULL DEFAULT 0;
    PRINT '✅ WorkKPISnapshots.slaBreachCount added';
END

IF COL_LENGTH('dbo.WorkKPISnapshots','extensionCount') IS NULL
BEGIN
    ALTER TABLE WorkKPISnapshots ADD extensionCount INT NOT NULL DEFAULT 0;
    PRINT '✅ WorkKPISnapshots.extensionCount added';
END

PRINT '';
PRINT '✅ BaoVe360 Work Management V2.1 migration completed.';
