# Backend Map

Tai lieu nay ghi lai hien trang backend de don tung buoc, tranh nham giua route cu, route moi va cac file SQL phu.

Cap nhat gan nhat: 2026-07-04

## Luong khoi dong

| Thu tu | Thanh phan | File | Ghi chu |
| --- | --- | --- | --- |
| 1 | Express app, security, CORS, JSON parser, log HTTP | `backend/server.js` | Diem vao chinh cua backend |
| 2 | Ket noi SQL Server | `backend/src/database/connection.js` | Dung `getPool`, `setPool`, `dbConfig` |
| 3 | Chay migration | `backend/src/database/migrations/runner.js` | Day nen la nguon schema chinh |
| 4 | Socket.IO | `backend/src/socket/index.js` | Da kiem tra token/session khi handshake |
| 5 | Work domain | `backend/src/domains/work/index.js` | Cong viec lien phong, phong ban, KPI, WorkItems v2 |
| 6 | Workforce domain | `backend/src/domains/workforce/index.js` | Dang nhap, user, cham cong, luong, ca truc, thiet bi, task cu |
| 7 | Background worker | `backend/workers/workItemWorker.js` | Xu ly nhac viec/thong bao WorkItem |
| 8 | Global error handler | `backend/server.js` | Phai nam sau route registration |

## Tong quan module

| Domain | Routes | Controllers | Services | Utils | Vai tro |
| --- | ---: | ---: | ---: | ---: | --- |
| `work` | 9 | 9 | 10 | 0 | He cong viec moi: WorkItems, lien phong, phong ban, KPI, template, SOP |
| `workforce` | 22 | 24 | 23 | 3 | He nhan su/van hanh: auth, user, cham cong, ca truc, luong, thiet bi, task legacy |

## Thong ke API hien tai

Tong endpoint dang dang ky: **223**.

Khong thay trung lap chinh xac theo cap `METHOD + PATH`.

| Prefix | So endpoint | Nhan xet |
| --- | ---: | --- |
| `/api/v2/work` | 71 | Module WorkItems/lien phong moi |
| `/api/v2` | 22 | Luong moi nhung nam trong workforce: salary deductions, timesheet |
| `/api/admin` | 48 | Quan tri workforce va task legacy |
| `/api/leader` | 11 | Leader task legacy |
| `/api` | 71 | Auth, user, cham cong, salary, schedule, target, task legacy |

## Route theo file

| Domain | File | Endpoint | Ghi chu |
| --- | --- | ---: | --- |
| work | `routes/workItems.routes.js` | 24 | WorkItems v2, nen la huong chinh thay cho `Tasks` legacy |
| work | `routes/crossDeptRequests.routes.js` | 12 | Lien phong |
| work | `routes/workItemsExtras.routes.js` | 11 | Comment, checklist |
| work | `routes/departments.routes.js` | 9 | Phong ban, thanh vien, KPI |
| work | `routes/workDashboard.routes.js` | 9 | Dashboard/KPI/Kanban/Calendar |
| work | `routes/workTemplates.routes.js` | 6 | Mau cong viec |
| work | `routes/workSOPs.routes.js` | 4 | SOP cho WorkItem |
| work | `routes/workAttachments.routes.js` | 3 | Tep dinh kem WorkItem |
| work | `routes/workExport.routes.js` | 2 | Export KPI/items |
| workforce | `routes/tasks.routes.js` | 38 | Diem lon nhat can tach/don: task legacy, admin task, leader task, department cu |
| workforce | `routes/shiftTemplates.routes.js` | 13 | Ca truc va phan ca |
| workforce | `routes/users.routes.js` | 10 | Users, push token, system config |
| workforce | `routes/targets.routes.js` | 8 | Muc tieu va gan muc tieu |
| workforce | `routes/faceData.routes.js` | 8 | Face data/embedding |
| workforce | `routes/auth.routes.js` | 7 | Dang nhap/dang ky/doi mat khau |
| workforce | `routes/checkin.routes.js` | 7 | Cham cong |
| workforce | `routes/timesheet.routes.js` | 7 | Bang cong v2 |
| workforce | `routes/inventory.routes.js` | 6 | Kho/thiet bi |
| workforce | `routes/salaryDeductions.routes.js` | 6 | Phieu tru luong v2 |
| workforce | `routes/adminShifts.routes.js` | 5 | Admin ca truc |
| workforce | `routes/payroll.routes.js` | 5 | Payroll |
| workforce | `routes/schedule.routes.js` | 4 | Lich/yeu cau lich |
| workforce | `routes/equipmentReports.routes.js` | 3 | Bao cao thiet bi |
| workforce | `routes/location.routes.js` | 3 | Vi tri nhan vien |
| workforce | `routes/pendingRegistrations.routes.js` | 3 | Duyet dang ky |
| workforce | `routes/notifications.routes.js` | 2 | Thong bao |
| workforce | `routes/salary.routes.js` | 2 | Luong ca nhan |
| workforce | `routes/sessions.routes.js` | 2 | Quan ly phien |
| workforce | `routes/auditLog.routes.js` | 1 | Audit log |
| workforce | `routes/dashboard.routes.js` | 1 | Admin dashboard cu |

## Database map

### Nguon schema

| Nguon | File/thu muc | Trang thai de xuat |
| --- | --- | --- |
| Migration runner | `backend/src/database/migrations/*.js` | **Nen chon lam source of truth** |
| Schema tong hop | `backend/sql/schema.sql` | Dang lech voi migration moi, nen de tham khao/seed ban dau |
| SQL work rời | `backend/sql/work-management-*.sql` | Co nhieu noi dung trung voi migrations 006, 018, 019; nen archive sau khi doi chieu |
| SQL payroll/checkin rời | `backend/sql/final-payroll-setup.sql`, `backend/sql/checkins-*.sql` | Nen doi chieu voi migration 011, 017, 020, 021, 026 |

### Migration hien co

| Version | Ten | Bang cham toi |
| ---: | --- | --- |
| 000 | `schema_migrations_table` | `SchemaMigrations` |
| 001 | `face_data_columns` | `FaceData`, `PendingRegistrations` |
| 002 | `task_management_tables` | `Tasks`, `TaskAssignments`, `TaskStatusHistory`, `TaskExtensions` |
| 003 | `task_columns` | `Tasks`, `TaskAssignments`, `TaskExtensions`, `Users` |
| 004 | `enterprise_task_v2` | `Tasks`, `TaskStatusHistory`, `TaskExtensions` |
| 005 | `soft_delete` | `Users`, `PendingRegistrations` |
| 006 | `work_management_v2` | Work v2 schema, can xem chi tiet trong file |
| 007 | `shift_templates` | `ShiftTemplates` |
| 008 | `target_assignments` | `TargetAssignments` |
| 009 | `system_config` | `SystemConfig` |
| 010 | `employee_shift_assignments` | `EmployeeShiftAssignments` |
| 011 | `checkins_watermark_columns` | `CheckIns` |
| 012 | `task_extensions_default_fix` | `TaskExtensions` |
| 013 | `consistency_constraints_indexes` | Index/constraint |
| 014 | `extend_schema_migrations` | `SchemaMigrations` |
| 015 | `fk_constraints` | `PendingRegistrations`, `Notifications`, `Tasks` |
| 016 | `fk_column_indexes` | Index cho FK |
| 017 | `DF_Payroll_basicSalaryFixed` | `Payroll` |
| 018 | `workitems_task_merge` | `WorkItems`, `Tasks` |
| 019 | `crossdept_v2` | `CrossDeptWorkflows` |
| 020 | `salary_deductions` | `SalaryDeductions` |
| 021 | `timesheets` | `Timesheets` |
| 022 | `users_original_contact` | `Users` |
| 023 | `backfill_deleted_users_tombstone` | Data backfill |
| 024 | `audit_log` | `AuditLog` |
| 025 | `sessions` | `Users`, `UserSessions` |
| 026 | `checkins_soft_delete` | `CheckIns` |

### Nhom bang dang ton tai/theo schema

| Nhom | Bang |
| --- | --- |
| Nhan su/Auth | `Users`, `PendingRegistrations`, `FaceData`, `UserSessions`, `AuditLog`, `Notifications`, `UserFCMTokens` |
| Cham cong/Lich/Ca | `CheckIns`, `Shifts`, `ShiftTemplates`, `EmployeeShiftAssignments`, `Requests`, `LocationTracking`, `Targets`, `TargetAssignments` |
| Thiet bi | `EquipmentCategories`, `Equipment`, `EquipmentAssignments`, `EquipmentReports`, `EquipmentReport` |
| Payroll | `Payroll`, `SalaryDeductions`, `Timesheets` |
| Task legacy | `Tasks`, `TaskAssignments`, `TaskStatusHistory`, `TaskExtensions` |
| Work v2 | `Departments`, `WorkItems`, `CrossDeptWorkflows`, `WorkItemAssignees`, `WorkItemChecklists`, `WorkItemChecklistItems`, `WorkItemComments`, `WorkItemCommentFiles`, `WorkItemMentions`, `WorkItemHistory`, `WorkItemExtensions`, `WorkItemAttachments`, `WorkItemSOPs`, `SLAConfigs`, `WorkItemReminders`, `WorkItemTemplates`, `WorkItemTemplateChecklists`, `WorkItemTemplateChecklistItems`, `WorkKPISnapshots`, `WorkUserKPISnapshots` |
| He thong | `SystemConfig`, `SchemaMigrations` |

## Diem dang gay roi

| Muc | Van de | Huong don |
| --- | --- | --- |
| Task legacy vs Work v2 | `Tasks/*` va `WorkItems/*` cung ton tai; `tasks.routes.js` co 38 endpoint | Chot WorkItems v2 la huong chinh, lap bang endpoint legacy nao con frontend dung |
| Department cu vs moi | `team` va `departmentId` cung ton tai | Da co bridge tam thoi; buoc tiep theo can thong ke user thieu `departmentId` |
| SQL source | `backend/sql/*.sql` va migrations cung ton tai | Chon migrations lam chuan, archive SQL rời sau khi doi chieu |
| EquipmentReports | Co ca `EquipmentReports` va `EquipmentReport` trong schema SQL | Can kiem tra DB that su co bang singular khong; neu co thi xac dinh bang nao dang dung |
| Route folder cu | `backend/routes/v2/*` xuat hien trong git status dang add/delete | Route dang chay nam o `backend/src/domains/...`; nen xoa/bo qua folder cu khi sach working tree |
| Backend qua nhieu prefix | `/api`, `/api/admin`, `/api/leader`, `/api/v2`, `/api/v2/work` | Giu hien trang de khong vo app, sau do gom tai lieu theo tung man hinh frontend |

## Buoc tiep theo de don an toan

1. Thong ke du lieu user/phong ban: user nao co `departmentId`, user nao chi co `team`, user nao khong co ca hai.
2. Tao bang doi chieu frontend -> endpoint cho `Tasks` legacy va `WorkItems` v2. Da ghi tai `backend/docs/TASK_LEGACY_AUDIT.md`.
3. Chuyen tung man hinh FE con dung `Tasks` legacy sang WorkItems v2, chua xoa route ngay.
4. Chot migrations la source of truth, dua SQL rời vao `backend/sql/archive` hoac doi ten thanh `*.reference.sql`.
5. Sau khi admin don data phong ban, bo bridge `team` va chuyen code sang `departmentId`.
