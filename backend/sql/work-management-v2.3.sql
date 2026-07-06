-- ================================================================
-- BaoVe360 Work Management V2.3 Migration
-- Phase 5: Background Worker support tables
-- Run AFTER v2.2.sql
-- ================================================================

SET NOCOUNT ON;

-- ----------------------------------------------------------------
-- 1. WorkUserKPISnapshots — monthly per-user KPI aggregates
--    (separate from WorkKPISnapshots which is daily scope-based)
-- ----------------------------------------------------------------
IF OBJECT_ID('dbo.WorkUserKPISnapshots','U') IS NULL
BEGIN
    CREATE TABLE WorkUserKPISnapshots (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        userId          INT NOT NULL,
        departmentId    INT NULL,
        month           NVARCHAR(7) NOT NULL,   -- YYYY-MM
        totalAssigned   INT NOT NULL DEFAULT 0,
        totalCompleted  INT NOT NULL DEFAULT 0,
        totalCancelled  INT NOT NULL DEFAULT 0,
        overdueCount    INT NOT NULL DEFAULT 0,
        slaBreachCount  INT NOT NULL DEFAULT 0,
        extensionCount  INT NOT NULL DEFAULT 0,
        avgReviewScore  DECIMAL(4,2) NULL,
        completionRate  INT NOT NULL DEFAULT 0, -- percent 0-100
        snapshotDate    DATETIME2 NOT NULL DEFAULT SYSDATETIME(),

        CONSTRAINT UQ_UserKPI_UserMonth UNIQUE (userId, month)
    );

    CREATE INDEX IX_WUKPI_UserId     ON WorkUserKPISnapshots(userId);
    CREATE INDEX IX_WUKPI_Month      ON WorkUserKPISnapshots(month);
    CREATE INDEX IX_WUKPI_DeptMonth  ON WorkUserKPISnapshots(departmentId, month);

    PRINT '✅ WorkUserKPISnapshots created';
END
ELSE
    PRINT '⏭ WorkUserKPISnapshots already exists';

-- ----------------------------------------------------------------
-- 2. ALTER WorkItems — add completedAt if missing
--    (needed for on-time vs late completion tracking)
-- ----------------------------------------------------------------
IF COL_LENGTH('dbo.WorkItems','completedAt') IS NULL
BEGIN
    ALTER TABLE WorkItems ADD completedAt DATETIME2 NULL;
    PRINT '✅ WorkItems.completedAt added';
END
ELSE
    PRINT '⏭ WorkItems.completedAt already exists';

-- Auto-backfill completedAt from history where status went to COMPLETED
-- (only for records where completedAt is still NULL and status is terminal)
UPDATE WorkItems
SET completedAt = (
    SELECT TOP 1 h.createdAt
    FROM WorkItemHistory h
    WHERE h.workItemId = WorkItems.id
      AND h.action IN ('COMPLETED','CLOSED')
    ORDER BY h.createdAt ASC
)
WHERE status IN ('COMPLETED','CLOSED')
  AND completedAt IS NULL
  AND EXISTS (SELECT 1 FROM WorkItemHistory WHERE workItemId = WorkItems.id AND action IN ('COMPLETED','CLOSED'));

PRINT '✅ WorkItems.completedAt backfilled';

-- ----------------------------------------------------------------
-- 3. Ensure WorkItemHistory.createdAt exists
-- ----------------------------------------------------------------
IF COL_LENGTH('dbo.WorkItemHistory','createdAt') IS NULL
BEGIN
    ALTER TABLE WorkItemHistory ADD createdAt DATETIME2 NOT NULL DEFAULT SYSDATETIME();
    PRINT '✅ WorkItemHistory.createdAt added';
END
ELSE
    PRINT '⏭ WorkItemHistory.createdAt already exists';

PRINT '';
PRINT '✅ BaoVe360 Work Management V2.3 migration completed.';
