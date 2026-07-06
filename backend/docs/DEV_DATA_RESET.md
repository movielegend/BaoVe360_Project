# Dev Data Reset

Dung khi muon dua backend ve trang thai gon de lam lai flow, giu tai khoan admin va xoa nhan vien/du lieu van hanh cu.

## Khi nao nen dung

- Moi truong local/dev.
- Muon xoa toan bo user khong phai admin.
- Muon tranh Socket/FE bi loi vi token/session/user/phong ban/work item cu con tro vao nhau.

Khong dung truc tiep tren production.

## Lenh

Xem truoc, khong sua DB:

```bash
npm run db:reset:dry
```

Xoa that tren DB dang cau hinh trong `backend/.env`:

```bash
npm run db:reset:dev
```

Script chi ghi DB khi co day du:

```bash
--execute --confirm=RESET_DEV_DATA
```

## Script se giu lai

| Nhom | Giu lai |
| --- | --- |
| Admin | Tat ca user co `role = 'admin'` va chua xoa |
| Cau hinh DB | `SchemaMigrations`, `SystemConfig` |
| Cau truc schema | Tat ca bang va migration da apply |

Admin se duoc dua ve trang thai sach:

- `departmentId = NULL`
- `team = NULL`
- `leaderId = NULL`
- `status = 'approved'`
- `isActive = 1`
- `isDeleted = 0`

## Script se xoa/reset

| Nhom | Bang |
| --- | --- |
| User/session | Non-admin users, non-admin sessions, `UserFCMTokens`, `FaceData`, `Notifications` |
| Phong ban/work v2 | `Departments`, `WorkItems`, `CrossDeptWorkflows`, assignee/comment/checklist/history/template/SOP/reminder/KPI tables |
| Task legacy | `Tasks`, `TaskAssignments`, `TaskStatusHistory`, `TaskExtensions` |
| Cham cong/lich/target | `CheckIns`, `LocationTracking`, `Requests`, `Shifts`, `EmployeeShiftAssignments`, `TargetAssignments` |
| Payroll | `Payroll`, `SalaryDeductions`, `Timesheets` |
| Thiet bi lien quan user | `EquipmentAssignments`, `EquipmentReports`, `EquipmentReport` |
| Audit/pending | `AuditLog`, `PendingRegistrations` |

## Vi sao tot cho Socket va FE

- User cu bi xoa thi session/token cua user do cung bi xoa truoc.
- Socket handshake se khong con gap user da thu hoi/da xoa.
- FE khong con nhan work/task/department cu dang tro vao user khong ton tai.
- Sau reset, backend chi con admin de tao lai phong ban, leader, nhan vien theo flow moi.

## Buoc sau reset

1. Login bang admin.
2. Tao phong ban moi.
3. Tao/duyet user moi.
4. Gan `departmentId` ngay tu flow admin, han che dung lai `team`.
5. Sau khi flow moi on dinh, bat dau tat route task legacy.
