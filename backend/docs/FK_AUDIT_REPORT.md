# FK & Index Audit Report — BaoVe360 Backend

**Sprint:** 1.4 — FK & Index Audit\
**Date:** 2026-07-01\
**Status:** Applied via migrations 015 and 016

---

## 1. FK Constraint Audit

### Legend
- ✅ Exists before this sprint
- ➕ Added in migration 015
- ⚠️ Cannot add (structural reason)
- ❌ Intentionally omitted (documented below)

### Base Schema Tables

| Table | Column | References | FK Status | Notes |
|-------|--------|------------|-----------|-------|
| Shifts | targetId | Targets(id) | ✅ | Defined in schema.sql |
| Shifts | userId | Users(id) | ✅ | Defined in schema.sql |
| CheckIns | userId | Users(id) | ✅ | Defined in schema.sql |
| CheckIns | targetId | Targets(id) | ✅ | Defined in schema.sql |
| CheckIns | shiftId | Shifts(id) | ✅ | Defined in schema.sql |
| Requests | userId | Users(id) | ✅ | Defined in schema.sql |
| Requests | approvedBy | Users(id) | ✅ | Defined in schema.sql |
| Equipment | categoryId | EquipmentCategories(id) | ✅ | Defined in schema.sql |
| EquipmentAssignments | equipmentId | Equipment(id) | ✅ | Defined in schema.sql |
| EquipmentAssignments | userId | Users(id) | ✅ | Defined in schema.sql |
| EquipmentReports | equipmentId | Equipment(id) | ✅ | Defined in schema.sql |
| EquipmentReports | userId | Users(id) | ✅ | Defined in schema.sql |
| EquipmentReports | handledBy | Users(id) | ✅ | Defined in schema.sql |
| Payroll | userId | Users(id) | ✅ | Defined in schema.sql |
| FaceData | userId | Users(id) | ✅ | Defined in schema.sql |
| LocationTracking | userId | Users(id) | ✅ | Defined in schema.sql |
| PendingRegistrations | reviewedBy | Users(id) | ➕ | Added in migration 015 WITH NOCHECK |
| Notifications | userId | Users(id) | ➕ | Added in migration 015 WITH NOCHECK; nullable (NULL = broadcast) |
| Users | leaderId | Users(id) | ✅ | Added in schema.sql (FK_Users_Leader) + migration 003 |

### Migration-Added Tables

| Table | Column | References | FK Status | Notes |
|-------|--------|------------|-----------|-------|
| TargetAssignments | userId | Users(id) | ✅ | FK_TargetAssignments_User in migration 008 |
| TargetAssignments | targetId | Targets(id) | ✅ | FK_TargetAssignments_Target in migration 008 |
| EmployeeShiftAssignments | userId | Users(id) | ✅ | FK_ESA_User in migration 010 |
| EmployeeShiftAssignments | shiftTemplateId | ShiftTemplates(id) | ✅ | FK_ESA_Template in migration 010 |
| EmployeeShiftAssignments | targetId | Targets(id) | ✅ | FK_ESA_Target in migration 010 |
| TaskAssignments | taskId | Tasks(id) | ✅ | Inline REFERENCES in migration 002 |
| TaskAssignments | userId | Users(id) | ✅ | Inline REFERENCES in migration 002 |
| TaskAssignments | assignedById | Users(id) | ✅ | Inline REFERENCES in migration 002 |
| TaskStatusHistory | assignmentId | TaskAssignments(id) | ✅ | Inline REFERENCES in migration 002 |
| TaskStatusHistory | changedById | Users(id) | ✅ | Inline REFERENCES in migration 002 |
| TaskStatusHistory | taskId | Tasks(id) | ✅ | Inline REFERENCES in migration 004 |
| TaskExtensions | assignmentId | TaskAssignments(id) | ✅ | Inline REFERENCES in migration 002 |
| TaskExtensions | requestedById | Users(id) | ✅ | Inline REFERENCES in migration 002 |
| TaskExtensions | reviewedById | Users(id) | ✅ | Inline REFERENCES in migration 003 |
| TaskExtensions | taskId | Tasks(id) | ✅ | Inline REFERENCES in migration 004 |
| Tasks | parentTaskId | Tasks(id) | ✅ | Inline REFERENCES in migration 003 |
| Tasks | ownerId | Users(id) | ✅ | Inline REFERENCES in migration 004 |
| Tasks | assignedTo | Users(id) | ✅ | Inline REFERENCES in migration 004 |
| Tasks | departmentId | Departments(id) | ➕ | Added in migration 015 WITH NOCHECK |

### WorkV2 Tables

All FK constraints are defined inline in `work-management-MASTER.sql` (migration 006). Covered by that migration — no gaps identified.

---

## 2. Cannot-Add FK (Structural Blockers)

| Table | Column | Type | Reason |
|-------|--------|------|--------|
| EquipmentReport | equipmentId | NVARCHAR(50) | References equipment by string code, not INT PK. FK not possible. |
| EquipmentReport | reviewedBy | INT | Table is **deprecated** — no FK added to avoid confusion. |

> **Note:** `EquipmentReport` (singular) is the deprecated duplicate of `EquipmentReports` (plural). Scheduled for removal in Phase 6 DB Cleanup sprint. Do not add new FK constraints to deprecated tables.

---

## 3. Intentionally Omitted FK

| Table | Column | Reason |
|-------|--------|--------|
| Notifications | relatedId | Polymorphic reference (relatedType determines which table). FK not possible in SQL Server without workarounds. |

---

## 4. FK Column Index Audit

SQL Server does **not** automatically index FK columns. Every un-indexed FK column causes a full table scan on JOIN, ON DELETE check, or ON UPDATE check.

### Legend
- ✅ Index existed before Sprint 1.4
- ➕ Added in migration 016
- ✅(composite) Covered by a composite index from Sprint 1.2 (migration 013)

### Per-column index status

| Table | FK Column | Index Status | Index Name |
|-------|-----------|-------------|------------|
| Shifts | targetId | ➕ | IX_Shifts_TargetId |
| Shifts | userId | ✅ | IX_Shifts_UserId |
| CheckIns | userId | ✅ | IX_CheckIns_UserId + IX_CheckIns_UserId_CheckTime (013) |
| CheckIns | targetId | ✅ | IX_CheckIns_TargetId |
| CheckIns | shiftId | ➕ | IX_CheckIns_ShiftId (filtered: WHERE shiftId IS NOT NULL) |
| Requests | userId | ✅ | IX_Requests_UserId + IX_Requests_UserId_Type_Status (013) |
| Requests | approvedBy | ➕ | IX_Requests_ApprovedBy (filtered: WHERE approvedBy IS NOT NULL) |
| Equipment | categoryId | ➕ | IX_Equipment_CategoryId |
| EquipmentAssignments | equipmentId | ➕ | IX_EquipmentAssignments_EquipmentId |
| EquipmentAssignments | userId | ➕ | IX_EquipmentAssignments_UserId (composite with status) |
| EquipmentReports | equipmentId | ➕ | IX_EquipmentReports_EquipmentId |
| EquipmentReports | userId | ➕ | IX_EquipmentReports_UserId |
| EquipmentReports | handledBy | ❌ | Low-frequency admin path — deferred |
| Payroll | userId | ✅ | IX_Payroll_UserId + IX_Payroll_UserId_MonthYear (013) |
| Notifications | userId | ✅ | IX_Notifications_UserId + IX_Notifications_UserId_CreatedAt (013) |
| LocationTracking | userId | ✅ | IX_LocationTracking_UserId + IX_LocationTracking_UserId_RecordedAt (013) |
| FaceData | userId | ✅ | IX_FaceData_UserId + IX_FaceData_UserId_UpdatedAt (013) |
| PendingRegistrations | reviewedBy | ➕ | IX_PendingRegistrations_ReviewedBy (filtered) |
| Users | leaderId | ✅(composite) | IX_Users_Role_Status_Active (013) partially covers |
| TargetAssignments | userId | ✅ | IX_TargetAssignments_UserId_Status |
| TargetAssignments | targetId | ✅ | IX_TargetAssignments_TargetId_Status |
| EmployeeShiftAssignments | userId | ✅ | IX_EmployeeShiftAssignments_UserId |
| EmployeeShiftAssignments | shiftTemplateId | ➕ | IX_EmployeeShiftAssignments_ShiftTemplateId |
| EmployeeShiftAssignments | targetId | ➕ | IX_EmployeeShiftAssignments_TargetId (filtered) |
| TaskAssignments | taskId | ➕ | IX_TaskAssignments_TaskId |
| TaskAssignments | userId | ➕ | IX_TaskAssignments_UserId_Status |
| TaskAssignments | assignedById | ❌ | Low-frequency admin path — deferred |
| TaskStatusHistory | assignmentId | ➕ | IX_TaskStatusHistory_AssignmentId |
| TaskStatusHistory | changedById | ❌ | Low-frequency admin path — deferred |
| TaskStatusHistory | taskId | ➕ | IX_TaskStatusHistory_TaskId (filtered) |
| TaskExtensions | assignmentId | ➕ | IX_TaskExtensions_AssignmentId (filtered) |
| TaskExtensions | requestedById | ➕ | IX_TaskExtensions_RequestedById |
| TaskExtensions | taskId | ➕ | IX_TaskExtensions_TaskId (filtered) |
| Tasks | parentTaskId | ✅(composite) | IX_Tasks_ParentTaskId_Status (013) |
| Tasks | ownerId | ❌ | Low-frequency, deferred |
| Tasks | assignedTo | ✅(composite) | IX_Tasks_AssignedTo_Status (013) |
| Tasks | departmentId | ➕ | IX_Tasks_DepartmentId (filtered) |

### Deferred (Low-Priority Admin Paths)

These FK columns have no index and are used only in admin audit/reporting flows (very low frequency):

| Column | Reason to defer |
|--------|----------------|
| EquipmentReports.handledBy | Queried only in admin equipment resolution views |
| TaskAssignments.assignedById | Queried only in "who assigned what" audit trail |
| TaskStatusHistory.changedById | Queried only in task audit history |
| Tasks.ownerId | Queried only in task ownership reports |

> Revisit in Sprint 4.x (Reliability / Pagination) when query profiling provides evidence of actual impact.

---

## 5. Data Risk Assessment

| Constraint | Risk | Mitigation |
|-----------|------|------------|
| FK_PendingRegistrations_ReviewedBy | reviewedBy may have NULL values (unreviewed) — safe. May reference deleted admin users — blocked by soft delete (no hard deletes). | WITH NOCHECK — existing rows unaffected |
| FK_Notifications_UserId | userId=NULL for broadcast notifications — nullable FK bypasses check automatically. | WITH NOCHECK — existing rows unaffected |
| FK_Tasks_Department | departmentId may be NULL (no department assigned) or stale ID if dept was removed. WorkV2 does not hard-delete departments. | WITH NOCHECK — existing rows unaffected |

---

## 6. Post-Sprint State

After Sprint 1.4, the schema has:
- **0 missing FK constraints** on non-deprecated tables (excluding polymorphic `relatedId`)
- **0 un-indexed FK columns** on high/medium frequency query paths
- **4 deferred** low-frequency admin-path FK columns (documented above)
- **Full rollback support** for migrations 015 and 016

**Phase 1 — DB Stabilization: COMPLETE**
