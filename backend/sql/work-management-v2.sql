-- ================================================================
-- BaoVe360 Work Management V2 — Database Migration
-- Run once. All statements are idempotent (guarded with IF NOT EXISTS).
-- Prerequisites: existing Departments, Users, Tasks tables must exist.
-- ================================================================

-- ----------------------------------------------------------------
-- 1. Enhance existing Departments table (add new columns if missing)
-- ----------------------------------------------------------------
IF COL_LENGTH('dbo.Departments','description') IS NULL
    ALTER TABLE Departments ADD description NVARCHAR(500) NULL;

IF COL_LENGTH('dbo.Departments','color') IS NULL
    ALTER TABLE Departments ADD color NVARCHAR(20) NULL;

IF COL_LENGTH('dbo.Departments','iconName') IS NULL
    ALTER TABLE Departments ADD iconName NVARCHAR(50) NULL;

IF COL_LENGTH('dbo.Departments','sortOrder') IS NULL
    ALTER TABLE Departments ADD sortOrder INT NOT NULL DEFAULT 0;

IF COL_LENGTH('dbo.Departments','createdBy') IS NULL
    ALTER TABLE Departments ADD createdBy INT NULL;

IF COL_LENGTH('dbo.Departments','createdAt') IS NULL
    ALTER TABLE Departments ADD createdAt DATETIME2 NULL DEFAULT SYSDATETIME();

IF COL_LENGTH('dbo.Departments','updatedAt') IS NULL
    ALTER TABLE Departments ADD updatedAt DATETIME2 NULL;

-- ----------------------------------------------------------------
-- 2. Add departmentId to Users (links user to their department)
-- ----------------------------------------------------------------
IF COL_LENGTH('dbo.Users','departmentId') IS NULL
    ALTER TABLE Users ADD departmentId INT NULL;

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Users_departmentId' AND object_id = OBJECT_ID('dbo.Users')
)
    CREATE INDEX IX_Users_departmentId ON Users(departmentId);

-- FK: only add if Departments table exists and FK doesn't already exist
IF OBJECT_ID('dbo.Departments','U') IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Users_departmentId')
    ALTER TABLE Users
        ADD CONSTRAINT FK_Users_departmentId FOREIGN KEY (departmentId) REFERENCES Departments(id);

-- ----------------------------------------------------------------
-- 3. WorkItems — unified table for all 3 task types
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItems','U') IS NULL
BEGIN
    CREATE TABLE WorkItems (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        itemCode        NVARCHAR(30)  NOT NULL,
        itemType        NVARCHAR(20)  NOT NULL
                        CHECK (itemType IN ('MANAGEMENT','DEPARTMENT','REQUEST')),
        title           NVARCHAR(500) NOT NULL,
        description     NVARCHAR(MAX) NULL,
        priority        NVARCHAR(20)  NOT NULL DEFAULT 'MEDIUM'
                        CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
        status          NVARCHAR(30)  NOT NULL DEFAULT 'NEW'
                        CHECK (status IN (
                            'NEW','ACCEPTED','PROCESSING','PAUSED',
                            'WAITING_REVIEW','REWORK','COMPLETED','CLOSED','CANCELLED'
                        )),
        parentId        INT NULL,
        departmentId    INT NULL,
        createdBy       INT NOT NULL,
        assignedTo      INT NULL,
        startDate       DATETIME2 NULL,
        deadline        DATETIME2 NULL,
        estimatedHours  DECIMAL(8,2) NULL,
        actualHours     DECIMAL(8,2) NULL,
        startedAt       DATETIME2 NULL,
        completedAt     DATETIME2 NULL,
        reviewedAt      DATETIME2 NULL,
        closedAt        DATETIME2 NULL,
        progress        INT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
        reviewScore     TINYINT NULL CHECK (reviewScore BETWEEN 1 AND 5),
        reviewNote      NVARCHAR(1000) NULL,
        slaHours        INT NULL,
        slaDeadline     DATETIME2 NULL,
        slaBreached     BIT NOT NULL DEFAULT 0,
        isDeleted       BIT NOT NULL DEFAULT 0,
        deletedAt       DATETIME2 NULL,
        deletedBy       INT NULL,
        createdAt       DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updatedAt       DATETIME2 NULL,
        updatedBy       INT NULL
    );

    ALTER TABLE WorkItems ADD CONSTRAINT UQ_WorkItems_itemCode UNIQUE (itemCode);

    CREATE INDEX IX_WorkItems_type_status   ON WorkItems(itemType, status)  WHERE isDeleted = 0;
    CREATE INDEX IX_WorkItems_departmentId  ON WorkItems(departmentId)      WHERE isDeleted = 0;
    CREATE INDEX IX_WorkItems_assignedTo    ON WorkItems(assignedTo)        WHERE isDeleted = 0;
    CREATE INDEX IX_WorkItems_createdBy     ON WorkItems(createdBy)         WHERE isDeleted = 0;
    CREATE INDEX IX_WorkItems_parentId      ON WorkItems(parentId)          WHERE isDeleted = 0;
    CREATE INDEX IX_WorkItems_deadline      ON WorkItems(deadline)
        WHERE isDeleted = 0 AND status NOT IN ('COMPLETED','CLOSED','CANCELLED');
    CREATE INDEX IX_WorkItems_slaDeadline   ON WorkItems(slaDeadline)
        WHERE slaBreached = 0 AND isDeleted = 0;
END

-- ----------------------------------------------------------------
-- 4. CrossDeptWorkflows — request workflow state for REQUEST items
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.CrossDeptWorkflows','U') IS NULL
BEGIN
    CREATE TABLE CrossDeptWorkflows (
        id                  INT IDENTITY(1,1) PRIMARY KEY,
        workItemId          INT NOT NULL,
        sourceDeptId        INT NOT NULL,
        targetDeptId        INT NOT NULL,
        requestingLeaderId  INT NOT NULL,
        targetLeaderId      INT NULL,
        requestStatus       NVARCHAR(30) NOT NULL DEFAULT 'PENDING_SOURCE_APPROVAL'
                            CHECK (requestStatus IN (
                                'PENDING_SOURCE_APPROVAL',
                                'PENDING_TARGET_ACCEPT',
                                'IN_PROGRESS',
                                'PENDING_TARGET_CONFIRM',
                                'PENDING_SOURCE_REVIEW',
                                'COMPLETED',
                                'REJECTED',
                                'CANCELLED'
                            )),
        handledBy           INT NULL,
        sourceApprovedAt    DATETIME2 NULL,
        targetAcceptedAt    DATETIME2 NULL,
        targetConfirmedAt   DATETIME2 NULL,
        sourceReviewedAt    DATETIME2 NULL,
        reviewScore         TINYINT NULL CHECK (reviewScore BETWEEN 1 AND 5),
        reviewNote          NVARCHAR(1000) NULL,
        createdAt           DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updatedAt           DATETIME2 NULL
    );

    CREATE UNIQUE INDEX UQ_CrossDeptWorkflows_workItemId ON CrossDeptWorkflows(workItemId);
    CREATE INDEX IX_CrossDeptWorkflows_sourceDept ON CrossDeptWorkflows(sourceDeptId);
    CREATE INDEX IX_CrossDeptWorkflows_targetDept ON CrossDeptWorkflows(targetDeptId);
END

-- ----------------------------------------------------------------
-- 5. WorkItemAssignees — multiple participants per work item
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemAssignees','U') IS NULL
BEGIN
    CREATE TABLE WorkItemAssignees (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,
        userId      INT NOT NULL,
        role        NVARCHAR(30) NOT NULL DEFAULT 'MEMBER'
                    CHECK (role IN ('OWNER','MEMBER','REVIEWER','OBSERVER')),
        assignedBy  INT NULL,
        assignedAt  DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    ALTER TABLE WorkItemAssignees ADD CONSTRAINT UQ_WorkItemAssignees UNIQUE (workItemId, userId);
    CREATE INDEX IX_WorkItemAssignees_userId     ON WorkItemAssignees(userId);
    CREATE INDEX IX_WorkItemAssignees_workItemId ON WorkItemAssignees(workItemId);
END

-- ----------------------------------------------------------------
-- 6. WorkItemChecklists + WorkItemChecklistItems
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemChecklists','U') IS NULL
BEGIN
    CREATE TABLE WorkItemChecklists (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,
        title       NVARCHAR(200) NOT NULL,
        sortOrder   INT NOT NULL DEFAULT 0,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WorkItemChecklists_workItemId ON WorkItemChecklists(workItemId);
END

IF OBJECT_ID('dbo.WorkItemChecklistItems','U') IS NULL
BEGIN
    CREATE TABLE WorkItemChecklistItems (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        checklistId INT NOT NULL,
        title       NVARCHAR(500) NOT NULL,
        isChecked   BIT NOT NULL DEFAULT 0,
        checkedBy   INT NULL,
        checkedAt   DATETIME2 NULL,
        sortOrder   INT NOT NULL DEFAULT 0,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_ChecklistItems_checklistId ON WorkItemChecklistItems(checklistId);
END

-- ----------------------------------------------------------------
-- 7. WorkItemComments — threaded comments with files and mentions
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemComments','U') IS NULL
BEGIN
    CREATE TABLE WorkItemComments (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,
        userId      INT NOT NULL,
        parentId    INT NULL,
        content     NVARCHAR(MAX) NOT NULL,
        isEdited    BIT NOT NULL DEFAULT 0,
        isDeleted   BIT NOT NULL DEFAULT 0,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updatedAt   DATETIME2 NULL
    );

    CREATE INDEX IX_WorkItemComments_workItemId ON WorkItemComments(workItemId) WHERE isDeleted = 0;
    CREATE INDEX IX_WorkItemComments_parentId   ON WorkItemComments(parentId)   WHERE isDeleted = 0;
END

IF OBJECT_ID('dbo.WorkItemCommentFiles','U') IS NULL
BEGIN
    CREATE TABLE WorkItemCommentFiles (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        commentId   INT NOT NULL,
        fileType    NVARCHAR(10) NOT NULL
                    CHECK (fileType IN ('IMAGE','VIDEO','AUDIO','DOC','OTHER')),
        fileName    NVARCHAR(500) NOT NULL,
        fileUri     NVARCHAR(1000) NOT NULL,
        fileSize    INT NULL,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_CommentFiles_commentId ON WorkItemCommentFiles(commentId);
END

IF OBJECT_ID('dbo.WorkItemMentions','U') IS NULL
BEGIN
    CREATE TABLE WorkItemMentions (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        commentId       INT NOT NULL,
        mentionedUserId INT NOT NULL,
        isRead          BIT NOT NULL DEFAULT 0
    );

    CREATE INDEX IX_WorkItemMentions_userId    ON WorkItemMentions(mentionedUserId) WHERE isRead = 0;
    CREATE INDEX IX_WorkItemMentions_commentId ON WorkItemMentions(commentId);
END

-- ----------------------------------------------------------------
-- 8. WorkItemHistory — full audit trail
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemHistory','U') IS NULL
BEGIN
    CREATE TABLE WorkItemHistory (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,
        userId      INT NOT NULL,
        action      NVARCHAR(50) NOT NULL,
        fromValue   NVARCHAR(500) NULL,
        toValue     NVARCHAR(500) NULL,
        note        NVARCHAR(1000) NULL,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WorkItemHistory_workItemId ON WorkItemHistory(workItemId);
    CREATE INDEX IX_WorkItemHistory_userId     ON WorkItemHistory(userId);
END

-- ----------------------------------------------------------------
-- 9. WorkItemExtensions — deadline extension requests
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemExtensions','U') IS NULL
BEGIN
    CREATE TABLE WorkItemExtensions (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,
        requestedBy INT NOT NULL,
        reason      NVARCHAR(1000) NOT NULL,
        newDeadline DATETIME2 NOT NULL,
        status      NVARCHAR(20) NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING','APPROVED','REJECTED')),
        reviewedBy  INT NULL,
        reviewedAt  DATETIME2 NULL,
        reviewNote  NVARCHAR(500) NULL,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WorkItemExtensions_workItemId ON WorkItemExtensions(workItemId);
END

-- ----------------------------------------------------------------
-- 10. WorkKPISnapshots — daily KPI aggregates
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkKPISnapshots','U') IS NULL
BEGIN
    CREATE TABLE WorkKPISnapshots (
        id               INT IDENTITY(1,1) PRIMARY KEY,
        snapshotDate     DATE NOT NULL,
        scopeType        NVARCHAR(20) NOT NULL
                         CHECK (scopeType IN ('DEPARTMENT','LEADER','EMPLOYEE')),
        scopeId          INT NOT NULL,
        totalTasks       INT NOT NULL DEFAULT 0,
        completedOnTime  INT NOT NULL DEFAULT 0,
        completedLate    INT NOT NULL DEFAULT 0,
        overdue          INT NOT NULL DEFAULT 0,
        cancelled        INT NOT NULL DEFAULT 0,
        reworkCount      INT NOT NULL DEFAULT 0,
        avgCompletionHrs DECIMAL(8,2) NULL,
        avgReviewScore   DECIMAL(4,2) NULL,
        completionRate   DECIMAL(5,2) NULL,
        onTimeRate       DECIMAL(5,2) NULL,
        createdAt        DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    ALTER TABLE WorkKPISnapshots
        ADD CONSTRAINT UQ_KPI_Snapshot UNIQUE (snapshotDate, scopeType, scopeId);
END

PRINT '✅ BaoVe360 Work Management V2 migration completed successfully.';
