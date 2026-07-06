-- ================================================================
-- BaoVe360 Work Management V2.2 — Phase 3: Task Templates
-- Run once. All statements are idempotent.
-- ================================================================

-- ----------------------------------------------------------------
-- 1. WorkItemTemplates
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemTemplates','U') IS NULL
BEGIN
    CREATE TABLE WorkItemTemplates (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        title           NVARCHAR(300) NOT NULL,
        description     NVARCHAR(MAX) NULL,
        itemType        NVARCHAR(20) NOT NULL DEFAULT 'DEPARTMENT'
                        CHECK (itemType IN ('MANAGEMENT','DEPARTMENT','REQUEST')),
        priority        NVARCHAR(10) NOT NULL DEFAULT 'MEDIUM'
                        CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
        estimatedHours  INT NULL,
        departmentId    INT NULL,           -- NULL = áp dụng cho tất cả phòng ban
        requireEvidence BIT NOT NULL DEFAULT 0,
        requireGPS      BIT NOT NULL DEFAULT 0,
        requireCheckin  BIT NOT NULL DEFAULT 0,
        sopTitle        NVARCHAR(300) NULL, -- SOP tự động gắn vào task
        sopContent      NVARCHAR(MAX) NULL,
        isActive        BIT NOT NULL DEFAULT 1,
        usageCount      INT NOT NULL DEFAULT 0,
        createdBy       INT NOT NULL,
        createdAt       DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updatedAt       DATETIME2 NULL
    );

    CREATE INDEX IX_WIT_departmentId ON WorkItemTemplates(departmentId) WHERE isActive = 1;
    CREATE INDEX IX_WIT_itemType     ON WorkItemTemplates(itemType)     WHERE isActive = 1;

    PRINT 'WorkItemTemplates created';
END
ELSE
    PRINT 'WorkItemTemplates already exists';

-- ----------------------------------------------------------------
-- 2. WorkItemTemplateChecklists
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemTemplateChecklists','U') IS NULL
BEGIN
    CREATE TABLE WorkItemTemplateChecklists (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        templateId  INT NOT NULL,
        title       NVARCHAR(300) NOT NULL,
        sortOrder   INT NOT NULL DEFAULT 0,
        CONSTRAINT FK_WITC_Template FOREIGN KEY (templateId)
            REFERENCES WorkItemTemplates(id)
    );

    CREATE INDEX IX_WITC_templateId ON WorkItemTemplateChecklists(templateId);

    PRINT 'WorkItemTemplateChecklists created';
END
ELSE
    PRINT 'WorkItemTemplateChecklists already exists';

-- ----------------------------------------------------------------
-- 3. WorkItemTemplateChecklistItems
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemTemplateChecklistItems','U') IS NULL
BEGIN
    CREATE TABLE WorkItemTemplateChecklistItems (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        checklistId INT NOT NULL,
        text        NVARCHAR(500) NOT NULL,
        isRequired  BIT NOT NULL DEFAULT 0,
        sortOrder   INT NOT NULL DEFAULT 0,
        CONSTRAINT FK_WITCI_Checklist FOREIGN KEY (checklistId)
            REFERENCES WorkItemTemplateChecklists(id)
    );

    CREATE INDEX IX_WITCI_checklistId ON WorkItemTemplateChecklistItems(checklistId);

    PRINT 'WorkItemTemplateChecklistItems created';
END
ELSE
    PRINT 'WorkItemTemplateChecklistItems already exists';

PRINT '';
PRINT 'BaoVe360 Work Management V2.2 migration completed.';
