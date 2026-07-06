-- ================================================================
-- BaoVe360 Enterprise Work Management — MASTER MIGRATION
-- Tổng hợp từ v2.0 → v2.3, chạy từ đầu trên DB sạch
--
-- Thứ tự thực thi:
--   1. Prerequisites  (Departments, ALTER Users)
--   2. Core           (WorkItems, CrossDeptWorkflows, Assignees)
--   3. Checklists     (WorkItemChecklists, ChecklistItems)
--   4. Comments       (WorkItemComments, CommentFiles, Mentions)
--   5. History & Ext  (WorkItemHistory, WorkItemExtensions)
--   6. Attachments    (WorkItemAttachments, WorkItemSOPs)
--   7. Config         (SLAConfigs, WorkItemReminders, UserFCMTokens)
--   8. Templates      (WorkItemTemplates, TemplateChecklists, Items)
--   9. KPI            (WorkKPISnapshots, WorkUserKPISnapshots)
--  10. Foreign Keys   (tất cả FK sau khi bảng đã tạo xong)
--  11. Final Report
--
-- Idempotent: mỗi block được bọc IF OBJECT_ID / IF COL_LENGTH.
-- Tương thích SQL Server 2016+.
-- Prerequisites: bảng Users và Notifications đã tồn tại (schema.sql).
-- ================================================================

SET NOCOUNT ON;
PRINT '=== BaoVe360 Work Management — MASTER MIGRATION ===';
PRINT '';

-- ================================================================
-- SECTION 1: PREREQUISITES
-- ================================================================

-- ----------------------------------------------------------------
-- 1a. Departments — tạo mới nếu chưa có
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.Departments','U') IS NULL
BEGIN
    CREATE TABLE Departments (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        name        NVARCHAR(200) NOT NULL,
        code        NVARCHAR(20)  NULL,
        description NVARCHAR(500) NULL,
        color       NVARCHAR(20)  NULL,       -- hex color, vd: #3B82F6
        iconName    NVARCHAR(50)  NULL,
        leaderId    INT           NULL,        -- FK → Users.id (thêm sau)
        sortOrder   INT           NOT NULL DEFAULT 0,
        isActive    BIT           NOT NULL DEFAULT 1,
        createdBy   INT           NULL,
        createdAt   DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
        updatedAt   DATETIME2     NULL
    );

    -- Unique code (nullable, chỉ unique khi có giá trị)
    CREATE UNIQUE INDEX UQ_Departments_code ON Departments(code) WHERE code IS NOT NULL;
    CREATE INDEX IX_Departments_leaderId ON Departments(leaderId) WHERE isActive = 1;

    PRINT '✅ Departments created';
END
ELSE
BEGIN
    -- Bổ sung cột nếu thiếu (cho DB đã có Departments)
    IF COL_LENGTH('dbo.Departments','code')        IS NULL ALTER TABLE Departments ADD code        NVARCHAR(20)  NULL;
    IF COL_LENGTH('dbo.Departments','description') IS NULL ALTER TABLE Departments ADD description NVARCHAR(500) NULL;
    IF COL_LENGTH('dbo.Departments','color')       IS NULL ALTER TABLE Departments ADD color       NVARCHAR(20)  NULL;
    IF COL_LENGTH('dbo.Departments','iconName')    IS NULL ALTER TABLE Departments ADD iconName    NVARCHAR(50)  NULL;
    IF COL_LENGTH('dbo.Departments','leaderId')    IS NULL ALTER TABLE Departments ADD leaderId    INT           NULL;
    IF COL_LENGTH('dbo.Departments','sortOrder')   IS NULL ALTER TABLE Departments ADD sortOrder   INT           NOT NULL DEFAULT 0;
    IF COL_LENGTH('dbo.Departments','isActive')    IS NULL ALTER TABLE Departments ADD isActive    BIT           NOT NULL DEFAULT 1;
    IF COL_LENGTH('dbo.Departments','createdBy')   IS NULL ALTER TABLE Departments ADD createdBy   INT           NULL;
    IF COL_LENGTH('dbo.Departments','createdAt')   IS NULL ALTER TABLE Departments ADD createdAt   DATETIME2     NULL DEFAULT SYSDATETIME();
    IF COL_LENGTH('dbo.Departments','updatedAt')   IS NULL ALTER TABLE Departments ADD updatedAt   DATETIME2     NULL;
    PRINT '⏭ Departments already exists — columns patched';
END

-- ----------------------------------------------------------------
-- 1b. ALTER Users — thêm cột cần thiết cho Work Management
-- ----------------------------------------------------------------
IF COL_LENGTH('dbo.Users','departmentId') IS NULL
BEGIN
    ALTER TABLE Users ADD departmentId INT NULL;
    PRINT '✅ Users.departmentId added';
END

IF COL_LENGTH('dbo.Users','isDeleted') IS NULL
BEGIN
    ALTER TABLE Users ADD isDeleted BIT NOT NULL DEFAULT 0;
    PRINT '✅ Users.isDeleted added';
END

-- Index cho departmentId
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Users_departmentId' AND object_id = OBJECT_ID('dbo.Users'))
    CREATE INDEX IX_Users_departmentId ON Users(departmentId) WHERE isDeleted = 0;

PRINT '';

-- ================================================================
-- SECTION 2: CORE — WorkItems + CrossDeptWorkflows + Assignees
-- ================================================================

-- ----------------------------------------------------------------
-- 2a. WorkItems — bảng trung tâm cho tất cả 3 loại công việc
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItems','U') IS NULL
BEGIN
    CREATE TABLE WorkItems (
        -- Identity
        id              INT IDENTITY(1,1) PRIMARY KEY,
        itemCode        NVARCHAR(30)  NOT NULL,
        itemType        NVARCHAR(20)  NOT NULL
                        CHECK (itemType IN ('MANAGEMENT','DEPARTMENT','REQUEST')),

        -- Basic info
        title           NVARCHAR(500) NOT NULL,
        description     NVARCHAR(MAX) NULL,
        priority        NVARCHAR(20)  NOT NULL DEFAULT 'MEDIUM'
                        CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),

        -- State machine
        status          NVARCHAR(30)  NOT NULL DEFAULT 'NEW'
                        CHECK (status IN (
                            'NEW','ACCEPTED','PROCESSING','PAUSED',
                            'WAITING_REVIEW','REWORK','COMPLETED','CLOSED','CANCELLED'
                        )),

        -- Hierarchy
        parentId        INT NULL,           -- FK → WorkItems.id (subtask)

        -- Relations
        departmentId    INT NULL,           -- FK → Departments.id
        createdBy       INT NOT NULL,       -- FK → Users.id
        assignedTo      INT NULL,           -- FK → Users.id (người thực hiện chính)
        templateId      INT NULL,           -- FK → WorkItemTemplates.id

        -- Scheduling
        startDate       DATETIME2 NULL,
        deadline        DATETIME2 NULL,
        originalDeadline DATETIME2 NULL,   -- lưu deadline gốc khi gia hạn
        estimatedHours  DECIMAL(8,2) NULL,
        actualHours     DECIMAL(8,2) NULL,

        -- Timestamps
        startedAt       DATETIME2 NULL,
        completedAt     DATETIME2 NULL,
        reviewedAt      DATETIME2 NULL,
        closedAt        DATETIME2 NULL,

        -- Progress & review
        progress        INT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
        reviewScore     TINYINT NULL        CHECK (reviewScore BETWEEN 1 AND 5),
        reviewNote      NVARCHAR(1000) NULL,

        -- SLA
        slaHours        INT NULL,
        slaDeadline     DATETIME2 NULL,
        slaBreached     BIT NOT NULL DEFAULT 0,

        -- Requirements (Phase 2)
        requireEvidence BIT NOT NULL DEFAULT 0,
        requireGPS      BIT NOT NULL DEFAULT 0,
        requireFace     BIT NOT NULL DEFAULT 0,
        requireCheckin  BIT NOT NULL DEFAULT 0,

        -- Extension tracking (Phase 2)
        extensionCount  TINYINT NOT NULL DEFAULT 0,

        -- Soft delete
        isDeleted       BIT NOT NULL DEFAULT 0,
        deletedAt       DATETIME2 NULL,
        deletedBy       INT NULL,

        -- Audit
        createdAt       DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updatedAt       DATETIME2 NULL,
        updatedBy       INT NULL
    );

    ALTER TABLE WorkItems ADD CONSTRAINT UQ_WorkItems_itemCode UNIQUE (itemCode);

    -- Composite index — filter by type+status (most common query)
    CREATE INDEX IX_WI_type_status    ON WorkItems(itemType, status)    WHERE isDeleted = 0;
    CREATE INDEX IX_WI_departmentId   ON WorkItems(departmentId)        WHERE isDeleted = 0;
    CREATE INDEX IX_WI_assignedTo     ON WorkItems(assignedTo)          WHERE isDeleted = 0;
    CREATE INDEX IX_WI_createdBy      ON WorkItems(createdBy)           WHERE isDeleted = 0;
    CREATE INDEX IX_WI_parentId       ON WorkItems(parentId)            WHERE isDeleted = 0;
    -- Deadline index — chỉ với task chưa xong, dùng cho worker reminder
    CREATE INDEX IX_WI_deadline
        ON WorkItems(deadline);
    -- SLA index — chỉ với task chưa breach
    CREATE INDEX IX_WI_slaDeadline
        ON WorkItems(slaDeadline);
    CREATE INDEX IX_WI_status_created
        ON WorkItems(status, createdAt);

    PRINT '✅ WorkItems created';
END
ELSE
    PRINT '⏭ WorkItems already exists';

-- ----------------------------------------------------------------
-- 2b. CrossDeptWorkflows — workflow state cho REQUEST items
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.CrossDeptWorkflows','U') IS NULL
BEGIN
    CREATE TABLE CrossDeptWorkflows (
        id                  INT IDENTITY(1,1) PRIMARY KEY,
        workItemId          INT NOT NULL,       -- FK → WorkItems.id (1:1)
        sourceDeptId        INT NOT NULL,       -- FK → Departments.id
        targetDeptId        INT NOT NULL,       -- FK → Departments.id
        requestingLeaderId  INT NOT NULL,       -- FK → Users.id
        targetLeaderId      INT NULL,           -- FK → Users.id (người nhận)
        requestStatus       NVARCHAR(40) NOT NULL DEFAULT 'PENDING_SOURCE_APPROVAL'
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
        slaHours            INT NULL,
        slaStartedAt        DATETIME2 NULL,
        createdAt           DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updatedAt           DATETIME2 NULL
    );

    CREATE UNIQUE INDEX UQ_CrossDeptWorkflows_workItemId ON CrossDeptWorkflows(workItemId);
    CREATE INDEX IX_CDW_sourceDept ON CrossDeptWorkflows(sourceDeptId);
    CREATE INDEX IX_CDW_targetDept ON CrossDeptWorkflows(targetDeptId);
    CREATE INDEX IX_CDW_status     ON CrossDeptWorkflows(requestStatus);

    PRINT '✅ CrossDeptWorkflows created';
END
ELSE
    PRINT '⏭ CrossDeptWorkflows already exists';

-- ----------------------------------------------------------------
-- 2c. WorkItemAssignees — nhiều người tham gia 1 task
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemAssignees','U') IS NULL
BEGIN
    CREATE TABLE WorkItemAssignees (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,               -- FK → WorkItems.id
        userId      INT NOT NULL,               -- FK → Users.id
        role        NVARCHAR(30) NOT NULL DEFAULT 'MEMBER'
                    CHECK (role IN ('OWNER','MEMBER','REVIEWER','OBSERVER')),
        assignedBy  INT NULL,
        assignedAt  DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT UQ_WorkItemAssignees UNIQUE (workItemId, userId)
    );

    CREATE INDEX IX_WIA2_userId     ON WorkItemAssignees(userId);
    CREATE INDEX IX_WIA2_workItemId ON WorkItemAssignees(workItemId);

    PRINT '✅ WorkItemAssignees created';
END
ELSE
    PRINT '⏭ WorkItemAssignees already exists';

PRINT '';

-- ================================================================
-- SECTION 3: CHECKLISTS
-- ================================================================

-- ----------------------------------------------------------------
-- 3a. WorkItemChecklists — nhóm checklist
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemChecklists','U') IS NULL
BEGIN
    CREATE TABLE WorkItemChecklists (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,               -- FK → WorkItems.id
        title       NVARCHAR(200) NOT NULL,
        sortOrder   INT NOT NULL DEFAULT 0,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WICL_workItemId ON WorkItemChecklists(workItemId);

    PRINT '✅ WorkItemChecklists created';
END
ELSE
    PRINT '⏭ WorkItemChecklists already exists';

-- ----------------------------------------------------------------
-- 3b. WorkItemChecklistItems — từng mục trong checklist
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemChecklistItems','U') IS NULL
BEGIN
    CREATE TABLE WorkItemChecklistItems (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        checklistId     INT NOT NULL,           -- FK → WorkItemChecklists.id
        title           NVARCHAR(500) NOT NULL, -- nội dung mục
        isChecked       BIT NOT NULL DEFAULT 0,
        checkedBy       INT NULL,               -- FK → Users.id
        checkedAt       DATETIME2 NULL,
        isRequired      BIT NOT NULL DEFAULT 0,
        evidenceRequired BIT NOT NULL DEFAULT 0,
        sortOrder       INT NOT NULL DEFAULT 0,
        createdAt       DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WICI_checklistId ON WorkItemChecklistItems(checklistId);

    PRINT '✅ WorkItemChecklistItems created';
END
ELSE
    PRINT '⏭ WorkItemChecklistItems already exists';

PRINT '';

-- ================================================================
-- SECTION 4: COMMENTS & FILES
-- ================================================================

-- ----------------------------------------------------------------
-- 4a. WorkItemComments — comment phân luồng (thread)
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemComments','U') IS NULL
BEGIN
    CREATE TABLE WorkItemComments (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,               -- FK → WorkItems.id
        userId      INT NOT NULL,               -- FK → Users.id
        parentId    INT NULL,                   -- FK → WorkItemComments.id (reply)
        content     NVARCHAR(MAX) NOT NULL,
        isEdited    BIT NOT NULL DEFAULT 0,
        isDeleted   BIT NOT NULL DEFAULT 0,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updatedAt   DATETIME2 NULL
    );

    CREATE INDEX IX_WICM_workItemId ON WorkItemComments(workItemId) WHERE isDeleted = 0;
    CREATE INDEX IX_WICM_parentId   ON WorkItemComments(parentId)   WHERE isDeleted = 0;
    CREATE INDEX IX_WICM_userId     ON WorkItemComments(userId)     WHERE isDeleted = 0;

    PRINT '✅ WorkItemComments created';
END
ELSE
    PRINT '⏭ WorkItemComments already exists';

-- ----------------------------------------------------------------
-- 4b. WorkItemCommentFiles — file đính kèm trong comment
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemCommentFiles','U') IS NULL
BEGIN
    CREATE TABLE WorkItemCommentFiles (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        commentId   INT NOT NULL,               -- FK → WorkItemComments.id
        fileType    NVARCHAR(10) NOT NULL DEFAULT 'IMAGE'
                    CHECK (fileType IN ('IMAGE','VIDEO','AUDIO','DOC','OTHER')),
        fileName    NVARCHAR(500) NOT NULL,
        fileUri     NVARCHAR(1000) NOT NULL,
        fileSize    INT NULL,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WICF_commentId ON WorkItemCommentFiles(commentId);

    PRINT '✅ WorkItemCommentFiles created';
END
ELSE
    PRINT '⏭ WorkItemCommentFiles already exists';

-- ----------------------------------------------------------------
-- 4c. WorkItemMentions — theo dõi @mention trong comment
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemMentions','U') IS NULL
BEGIN
    CREATE TABLE WorkItemMentions (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        commentId       INT NOT NULL,           -- FK → WorkItemComments.id
        mentionedUserId INT NOT NULL,           -- FK → Users.id
        isRead          BIT NOT NULL DEFAULT 0
    );

    CREATE INDEX IX_WIM_userId    ON WorkItemMentions(mentionedUserId) WHERE isRead = 0;
    CREATE INDEX IX_WIM_commentId ON WorkItemMentions(commentId);

    PRINT '✅ WorkItemMentions created';
END
ELSE
    PRINT '⏭ WorkItemMentions already exists';

PRINT '';

-- ================================================================
-- SECTION 5: HISTORY & EXTENSIONS
-- ================================================================

-- ----------------------------------------------------------------
-- 5a. WorkItemHistory — audit trail đầy đủ
--     userId nullable để hệ thống (background worker) có thể ghi
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemHistory','U') IS NULL
BEGIN
    CREATE TABLE WorkItemHistory (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,               -- FK → WorkItems.id
        userId      INT NULL,                   -- NULL = system action
        action      NVARCHAR(50) NOT NULL,
        -- Common action values:
        -- CREATED, ACCEPTED, STARTED, PAUSED, RESUMED,
        -- SUBMITTED_REVIEW, REWORK, COMPLETED, CLOSED, CANCELLED,
        -- STATUS_CHANGED, PRIORITY_CHANGED, ASSIGNEE_CHANGED,
        -- DEADLINE_EXTENDED, SLA_BREACHED, CREATED_FROM_TEMPLATE
        fromValue   NVARCHAR(500) NULL,
        toValue     NVARCHAR(500) NULL,
        note        NVARCHAR(1000) NULL,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WIH_workItemId ON WorkItemHistory(workItemId);
    CREATE INDEX IX_WIH_userId     ON WorkItemHistory(userId) WHERE userId IS NOT NULL;
    CREATE INDEX IX_WIH_action     ON WorkItemHistory(action, createdAt);

    PRINT '✅ WorkItemHistory created';
END
ELSE
BEGIN
    -- Patch: nếu userId đang NOT NULL, cho phép NULL (system actions)
    -- Không thể ALTER NOT NULL thành NULL trực tiếp trong SQL Server
    -- Cần drop constraint DEFAULT rồi mới ALTER (handled manually nếu cần)
    PRINT '⏭ WorkItemHistory already exists';
END

-- ----------------------------------------------------------------
-- 5b. WorkItemExtensions — yêu cầu gia hạn deadline
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemExtensions','U') IS NULL
BEGIN
    CREATE TABLE WorkItemExtensions (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,               -- FK → WorkItems.id
        requestedBy INT NOT NULL,               -- FK → Users.id
        reason      NVARCHAR(1000) NOT NULL,
        newDeadline DATETIME2 NOT NULL,
        status      NVARCHAR(20) NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING','APPROVED','REJECTED')),
        reviewedBy  INT NULL,
        reviewedAt  DATETIME2 NULL,
        reviewNote  NVARCHAR(500) NULL,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WIE_workItemId ON WorkItemExtensions(workItemId);
    CREATE INDEX IX_WIE_status     ON WorkItemExtensions(status) WHERE status = 'PENDING';

    PRINT '✅ WorkItemExtensions created';
END
ELSE
    PRINT '⏭ WorkItemExtensions already exists';

PRINT '';

-- ================================================================
-- SECTION 6: ATTACHMENTS & SOPs
-- ================================================================

-- ----------------------------------------------------------------
-- 6a. WorkItemAttachments — file đính kèm + evidence GPS
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemAttachments','U') IS NULL
BEGIN
    CREATE TABLE WorkItemAttachments (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        workItemId      INT NOT NULL,           -- FK → WorkItems.id
        commentId       INT NULL,               -- FK → WorkItemComments.id (tuỳ chọn)
        uploadedBy      INT NOT NULL,           -- FK → Users.id

        -- File metadata
        fileType        NVARCHAR(10)  NOT NULL DEFAULT 'IMAGE'
                        CHECK (fileType IN ('IMAGE','VIDEO','AUDIO','DOC','OTHER')),
        fileName        NVARCHAR(500) NOT NULL,
        fileSize        BIGINT NULL,
        mimeType        NVARCHAR(100) NULL,
        fileUri         NVARCHAR(1000) NOT NULL,
        thumbnailUri    NVARCHAR(1000) NULL,
        duration        INT NULL,               -- giây (video/audio)

        -- Evidence metadata
        isEvidence      BIT NOT NULL DEFAULT 0,
        gpsLat          DECIMAL(10,7) NULL,
        gpsLng          DECIMAL(10,7) NULL,
        gpsAccuracy     DECIMAL(8,2) NULL,
        capturedAt      DATETIME2 NULL,

        -- Soft delete
        isDeleted       BIT NOT NULL DEFAULT 0,
        deletedAt       DATETIME2 NULL,
        createdAt       DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WIA_workItemId ON WorkItemAttachments(workItemId) WHERE isDeleted = 0;
    CREATE INDEX IX_WIA_commentId  ON WorkItemAttachments(commentId)  WHERE commentId IS NOT NULL AND isDeleted = 0;
    CREATE INDEX IX_WIA_uploadedBy ON WorkItemAttachments(uploadedBy) WHERE isDeleted = 0;
    CREATE INDEX IX_WIA_evidence   ON WorkItemAttachments(workItemId, isEvidence) WHERE isDeleted = 0;

    PRINT '✅ WorkItemAttachments created';
END
ELSE
    PRINT '⏭ WorkItemAttachments already exists';

-- ----------------------------------------------------------------
-- 6b. WorkItemSOPs — Standard Operating Procedure (Markdown)
--     Mỗi SOP được version; khi cập nhật: isActive cũ = 0, tạo dòng mới
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemSOPs','U') IS NULL
BEGIN
    CREATE TABLE WorkItemSOPs (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        workItemId  INT NOT NULL,               -- FK → WorkItems.id
        title       NVARCHAR(300) NOT NULL,
        content     NVARCHAR(MAX) NOT NULL,     -- Markdown
        version     INT NOT NULL DEFAULT 1,
        isActive    BIT NOT NULL DEFAULT 1,     -- chỉ 1 SOP active/workItem
        createdBy   INT NOT NULL,               -- FK → Users.id
        updatedBy   INT NULL,
        createdAt   DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updatedAt   DATETIME2 NULL
    );

    CREATE INDEX IX_WISOP_workItemId ON WorkItemSOPs(workItemId) WHERE isActive = 1;

    PRINT '✅ WorkItemSOPs created';
END
ELSE
    PRINT '⏭ WorkItemSOPs already exists';

PRINT '';

-- ================================================================
-- SECTION 7: CONFIGURATION & SUPPORT
-- ================================================================

-- ----------------------------------------------------------------
-- 7a. SLAConfigs — Cấu hình SLA theo phòng ban và độ ưu tiên
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.SLAConfigs','U') IS NULL
BEGIN
    CREATE TABLE SLAConfigs (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        departmentId    INT NULL,               -- NULL = default toàn hệ thống
        itemType        NVARCHAR(20) NULL,       -- NULL = áp dụng cho mọi loại
        priority        NVARCHAR(10) NOT NULL,
        slaHours        INT NOT NULL,
        createdAt       DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT UQ_SLA_Dept_Type_Priority UNIQUE (departmentId, itemType, priority)
    );

    -- Seed: giá trị SLA mặc định toàn hệ thống
    INSERT INTO SLAConfigs (departmentId, itemType, priority, slaHours) VALUES
        (NULL, NULL, 'CRITICAL',  2),
        (NULL, NULL, 'HIGH',      8),
        (NULL, NULL, 'MEDIUM',   24),
        (NULL, NULL, 'LOW',      72);

    PRINT '✅ SLAConfigs created + seeded';
END
ELSE
    PRINT '⏭ SLAConfigs already exists';

-- ----------------------------------------------------------------
-- 7b. WorkItemReminders — log reminder đã gửi (idempotency)
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemReminders','U') IS NULL
BEGIN
    CREATE TABLE WorkItemReminders (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        workItemId      INT NOT NULL,           -- FK → WorkItems.id
        reminderType    NVARCHAR(30) NOT NULL,
        -- Các loại: UNACCEPTED_24H, DEADLINE_2H, DEADLINE_1H, OVERDUE, SLA_BREACH
        sentToUserId    INT NOT NULL,           -- FK → Users.id
        sentAt          DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_WIR_workItemId ON WorkItemReminders(workItemId);
    CREATE INDEX IX_WIR_lookup     ON WorkItemReminders(workItemId, reminderType, sentToUserId);
    CREATE INDEX IX_WIR_type_sent  ON WorkItemReminders(reminderType, sentAt);

    PRINT '✅ WorkItemReminders created';
END
ELSE
    PRINT '⏭ WorkItemReminders already exists';

-- ----------------------------------------------------------------
-- 7c. UserFCMTokens — Push notification tokens (Phase 2+)
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.UserFCMTokens','U') IS NULL
BEGIN
    CREATE TABLE UserFCMTokens (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        userId      INT NOT NULL,               -- FK → Users.id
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

PRINT '';

-- ================================================================
-- SECTION 8: TEMPLATES (Phase 3)
-- ================================================================

-- ----------------------------------------------------------------
-- 8a. WorkItemTemplates — mẫu công việc tái sử dụng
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
        departmentId    INT NULL,               -- FK → Departments.id (NULL = tất cả)
        requireEvidence BIT NOT NULL DEFAULT 0,
        requireGPS      BIT NOT NULL DEFAULT 0,
        requireCheckin  BIT NOT NULL DEFAULT 0,
        sopTitle        NVARCHAR(300) NULL,     -- SOP tự động gắn khi áp dụng template
        sopContent      NVARCHAR(MAX) NULL,
        isActive        BIT NOT NULL DEFAULT 1,
        usageCount      INT NOT NULL DEFAULT 0,
        createdBy       INT NOT NULL,           -- FK → Users.id
        createdAt       DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updatedAt       DATETIME2 NULL
    );

    CREATE INDEX IX_WIT_departmentId ON WorkItemTemplates(departmentId) WHERE isActive = 1;
    CREATE INDEX IX_WIT_itemType     ON WorkItemTemplates(itemType)     WHERE isActive = 1;
    CREATE INDEX IX_WIT_createdBy    ON WorkItemTemplates(createdBy)    WHERE isActive = 1;

    PRINT '✅ WorkItemTemplates created';
END
ELSE
    PRINT '⏭ WorkItemTemplates already exists';

-- ----------------------------------------------------------------
-- 8b. WorkItemTemplateChecklists — nhóm checklist của template
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemTemplateChecklists','U') IS NULL
BEGIN
    CREATE TABLE WorkItemTemplateChecklists (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        templateId  INT NOT NULL,               -- FK → WorkItemTemplates.id
        title       NVARCHAR(300) NOT NULL,
        sortOrder   INT NOT NULL DEFAULT 0
    );

    CREATE INDEX IX_WITCL_templateId ON WorkItemTemplateChecklists(templateId);

    PRINT '✅ WorkItemTemplateChecklists created';
END
ELSE
    PRINT '⏭ WorkItemTemplateChecklists already exists';

-- ----------------------------------------------------------------
-- 8c. WorkItemTemplateChecklistItems — mục trong template checklist
--     Chú ý: cột tên là "text" (khác với WorkItemChecklistItems dùng "title")
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkItemTemplateChecklistItems','U') IS NULL
BEGIN
    CREATE TABLE WorkItemTemplateChecklistItems (
        id          INT IDENTITY(1,1) PRIMARY KEY,
        checklistId INT NOT NULL,               -- FK → WorkItemTemplateChecklists.id
        text        NVARCHAR(500) NOT NULL,     -- nội dung mục (intentional: "text" not "title")
        isRequired  BIT NOT NULL DEFAULT 0,
        sortOrder   INT NOT NULL DEFAULT 0
    );

    CREATE INDEX IX_WITCI_checklistId ON WorkItemTemplateChecklistItems(checklistId);

    PRINT '✅ WorkItemTemplateChecklistItems created';
END
ELSE
    PRINT '⏭ WorkItemTemplateChecklistItems already exists';

PRINT '';

-- ================================================================
-- SECTION 9: KPI & ANALYTICS
-- ================================================================

-- ----------------------------------------------------------------
-- 9a. WorkKPISnapshots — daily scope-based KPI (dept/leader/employee)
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
        slaBreachCount   INT NOT NULL DEFAULT 0,
        extensionCount   INT NOT NULL DEFAULT 0,
        createdAt        DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT UQ_KPI_Snapshot UNIQUE (snapshotDate, scopeType, scopeId)
    );

    CREATE INDEX IX_WKPI_scope    ON WorkKPISnapshots(scopeType, scopeId);
    CREATE INDEX IX_WKPI_date     ON WorkKPISnapshots(snapshotDate);

    PRINT '✅ WorkKPISnapshots created';
END
ELSE
    PRINT '⏭ WorkKPISnapshots already exists';

-- ----------------------------------------------------------------
-- 9b. WorkUserKPISnapshots — monthly per-user KPI (Phase 5)
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkUserKPISnapshots','U') IS NULL
BEGIN
    CREATE TABLE WorkUserKPISnapshots (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        userId          INT NOT NULL,           -- FK → Users.id
        departmentId    INT NULL,               -- FK → Departments.id
        month           NVARCHAR(7) NOT NULL,   -- YYYY-MM
        totalAssigned   INT NOT NULL DEFAULT 0,
        totalCompleted  INT NOT NULL DEFAULT 0,
        totalCancelled  INT NOT NULL DEFAULT 0,
        overdueCount    INT NOT NULL DEFAULT 0,
        slaBreachCount  INT NOT NULL DEFAULT 0,
        extensionCount  INT NOT NULL DEFAULT 0,
        avgReviewScore  DECIMAL(4,2) NULL,
        completionRate  INT NOT NULL DEFAULT 0, -- 0-100 phần trăm
        snapshotDate    DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT UQ_UserKPI_UserMonth UNIQUE (userId, month)
    );

    CREATE INDEX IX_WUKPI_userId   ON WorkUserKPISnapshots(userId);
    CREATE INDEX IX_WUKPI_month    ON WorkUserKPISnapshots(month);
    CREATE INDEX IX_WUKPI_deptMonth ON WorkUserKPISnapshots(departmentId, month);

    PRINT '✅ WorkUserKPISnapshots created';
END
ELSE
    PRINT '⏭ WorkUserKPISnapshots already exists';

PRINT '';

-- ================================================================
-- SECTION 10: FOREIGN KEYS
-- Thêm sau khi tất cả bảng đã tồn tại để tránh thứ tự phụ thuộc
-- ================================================================
PRINT '--- Adding Foreign Keys ---';

-- Departments ← Users (leader)
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Departments_leaderId')
  AND OBJECT_ID('dbo.Departments','U') IS NOT NULL
    ALTER TABLE Departments
        ADD CONSTRAINT FK_Departments_leaderId
        FOREIGN KEY (leaderId) REFERENCES Users(id);

-- Users ← Departments
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Users_departmentId')
    ALTER TABLE Users
        ADD CONSTRAINT FK_Users_departmentId
        FOREIGN KEY (departmentId) REFERENCES Departments(id);

-- WorkItems internal + external FKs
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WorkItems_parentId')
    ALTER TABLE WorkItems
        ADD CONSTRAINT FK_WorkItems_parentId
        FOREIGN KEY (parentId) REFERENCES WorkItems(id);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WorkItems_departmentId')
    ALTER TABLE WorkItems
        ADD CONSTRAINT FK_WorkItems_departmentId
        FOREIGN KEY (departmentId) REFERENCES Departments(id);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WorkItems_createdBy')
    ALTER TABLE WorkItems
        ADD CONSTRAINT FK_WorkItems_createdBy
        FOREIGN KEY (createdBy) REFERENCES Users(id);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WorkItems_assignedTo')
    ALTER TABLE WorkItems
        ADD CONSTRAINT FK_WorkItems_assignedTo
        FOREIGN KEY (assignedTo) REFERENCES Users(id);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WorkItems_templateId')
  AND OBJECT_ID('dbo.WorkItemTemplates','U') IS NOT NULL
    ALTER TABLE WorkItems
        ADD CONSTRAINT FK_WorkItems_templateId
        FOREIGN KEY (templateId) REFERENCES WorkItemTemplates(id);

-- CrossDeptWorkflows
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_CDW_workItemId')
    ALTER TABLE CrossDeptWorkflows
        ADD CONSTRAINT FK_CDW_workItemId
        FOREIGN KEY (workItemId) REFERENCES WorkItems(id);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_CDW_sourceDeptId')
    ALTER TABLE CrossDeptWorkflows
        ADD CONSTRAINT FK_CDW_sourceDeptId
        FOREIGN KEY (sourceDeptId) REFERENCES Departments(id);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_CDW_targetDeptId')
    ALTER TABLE CrossDeptWorkflows
        ADD CONSTRAINT FK_CDW_targetDeptId
        FOREIGN KEY (targetDeptId) REFERENCES Departments(id);

-- WorkItemAssignees
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WIA_workItemId')
    ALTER TABLE WorkItemAssignees
        ADD CONSTRAINT FK_WIA_workItemId
        FOREIGN KEY (workItemId) REFERENCES WorkItems(id);

-- WorkItemChecklists
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WICL_workItemId')
    ALTER TABLE WorkItemChecklists
        ADD CONSTRAINT FK_WICL_workItemId
        FOREIGN KEY (workItemId) REFERENCES WorkItems(id);

-- WorkItemChecklistItems
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WICI_checklistId')
    ALTER TABLE WorkItemChecklistItems
        ADD CONSTRAINT FK_WICI_checklistId
        FOREIGN KEY (checklistId) REFERENCES WorkItemChecklists(id);

-- WorkItemComments
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WICM_workItemId')
    ALTER TABLE WorkItemComments
        ADD CONSTRAINT FK_WICM_workItemId
        FOREIGN KEY (workItemId) REFERENCES WorkItems(id);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WICM_userId')
    ALTER TABLE WorkItemComments
        ADD CONSTRAINT FK_WICM_userId
        FOREIGN KEY (userId) REFERENCES Users(id);

-- WorkItemCommentFiles
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WICF_commentId')
    ALTER TABLE WorkItemCommentFiles
        ADD CONSTRAINT FK_WICF_commentId
        FOREIGN KEY (commentId) REFERENCES WorkItemComments(id);

-- WorkItemMentions
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WIM_commentId')
    ALTER TABLE WorkItemMentions
        ADD CONSTRAINT FK_WIM_commentId
        FOREIGN KEY (commentId) REFERENCES WorkItemComments(id);

-- WorkItemHistory
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WIH_workItemId')
    ALTER TABLE WorkItemHistory
        ADD CONSTRAINT FK_WIH_workItemId
        FOREIGN KEY (workItemId) REFERENCES WorkItems(id);

-- WorkItemExtensions
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WIE_workItemId')
    ALTER TABLE WorkItemExtensions
        ADD CONSTRAINT FK_WIE_workItemId
        FOREIGN KEY (workItemId) REFERENCES WorkItems(id);

-- WorkItemAttachments
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WIA3_workItemId')
    ALTER TABLE WorkItemAttachments
        ADD CONSTRAINT FK_WIA3_workItemId
        FOREIGN KEY (workItemId) REFERENCES WorkItems(id);

-- WorkItemSOPs
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WISOP_workItemId')
    ALTER TABLE WorkItemSOPs
        ADD CONSTRAINT FK_WISOP_workItemId
        FOREIGN KEY (workItemId) REFERENCES WorkItems(id);

-- WorkItemReminders
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WIR_workItemId')
    ALTER TABLE WorkItemReminders
        ADD CONSTRAINT FK_WIR_workItemId
        FOREIGN KEY (workItemId) REFERENCES WorkItems(id);

-- WorkItemTemplates
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WIT_createdBy')
    ALTER TABLE WorkItemTemplates
        ADD CONSTRAINT FK_WIT_createdBy
        FOREIGN KEY (createdBy) REFERENCES Users(id);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WIT_departmentId')
    ALTER TABLE WorkItemTemplates
        ADD CONSTRAINT FK_WIT_departmentId
        FOREIGN KEY (departmentId) REFERENCES Departments(id);

-- WorkItemTemplateChecklists
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WITCL_templateId')
    ALTER TABLE WorkItemTemplateChecklists
        ADD CONSTRAINT FK_WITCL_templateId
        FOREIGN KEY (templateId) REFERENCES WorkItemTemplates(id);

-- WorkItemTemplateChecklistItems
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WITCI_checklistId')
    ALTER TABLE WorkItemTemplateChecklistItems
        ADD CONSTRAINT FK_WITCI_checklistId
        FOREIGN KEY (checklistId) REFERENCES WorkItemTemplateChecklists(id);

-- WorkUserKPISnapshots
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WUKPI_userId')
    ALTER TABLE WorkUserKPISnapshots
        ADD CONSTRAINT FK_WUKPI_userId
        FOREIGN KEY (userId) REFERENCES Users(id);

PRINT '✅ Foreign Keys added';
PRINT '';

-- -- ================================================================
-- -- SECTION 11: FINAL REPORT
-- -- ================================================================
-- PRINT '=== MIGRATION COMPLETE — TABLE SUMMARY ===';
-- PRINT '';

-- SELECT
--     t.name AS TableName,
--     p.rows AS RowCount,
--     CAST(SUM(a.total_pages) * 8 / 1024.0 AS DECIMAL(8,2)) AS SizeMB
-- FROM sys.tables t
-- JOIN sys.indexes i       ON t.object_id = i.object_id AND i.type IN (0,1)
-- JOIN sys.partitions p    ON i.object_id = p.object_id AND i.index_id = p.index_id
-- JOIN sys.allocation_units a ON p.partition_id = a.container_id
-- WHERE t.name IN (
--     'Departments',
--     'WorkItems',
--     'CrossDeptWorkflows',
--     'WorkItemAssignees',
--     'WorkItemChecklists',
--     'WorkItemChecklistItems',
--     'WorkItemComments',
--     'WorkItemCommentFiles',
--     'WorkItemMentions',
--     'WorkItemHistory',
--     'WorkItemExtensions',
--     'WorkItemAttachments',
--     'WorkItemSOPs',
--     'SLAConfigs',
--     'WorkItemReminders',
--     'UserFCMTokens',
--     'WorkItemTemplates',
--     'WorkItemTemplateChecklists',
--     'WorkItemTemplateChecklistItems',
--     'WorkKPISnapshots',
--     'WorkUserKPISnapshots'
-- )
-- GROUP BY t.name, p.rows
-- ORDER BY t.name;

-- PRINT '';
PRINT '✅ BaoVe360 Work Management — MASTER MIGRATION hoàn tất.';
-- PRINT 'Tiếp theo: chạy server.js và kiểm tra API endpoints.';
