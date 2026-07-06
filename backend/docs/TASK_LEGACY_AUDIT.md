# Task Legacy Audit

Cap nhat: 2026-07-04

Muc tieu: xac dinh route `Tasks` legacy nao frontend con dung truoc khi tat/gop sang `WorkItems v2`.

## Ket luan nhanh

Chua xoa `backend/src/domains/workforce/routes/tasks.routes.js` luc nay. FE van con goi cac endpoint `/api/tasks`, `/api/admin/tasks`, `/api/leader/*` trong nhieu man hinh.

Backend da chuyen cac logic pham vi leader/team quan trong trong service task legacy sang `departmentId`, nhung route legacy van can giu tam thoi de app khong vo.

## FE dang dung Task legacy

| Man hinh | Endpoint dang goi | Muc dich | Huong xu ly |
| --- | --- | --- | --- |
| `expo/app/(tabs)/tasks.tsx` | `GET /api/tasks/my-tasks`, `GET /api/leader/my-tasks` | Danh sach task ca nhan | Chuyen sang `GET /api/v2/work/items` voi filter theo user |
| `expo/app/task-detail.tsx` | `GET /api/tasks/:id` | Chi tiet task legacy | Chuyen sang `GET /api/v2/work/items/:id` |
| `expo/app/task-detail.tsx` | `POST /api/tasks/:id/start|pause|complete|cancel` | Doi trang thai task | Chuyen sang action cua WorkItems: `start|pause|submit|cancel/review` |
| `expo/app/task-detail.tsx` | `POST /api/tasks/:id/extend-request` | Xin gia han | Chuyen sang `POST /api/v2/work/items/:id/extensions` |
| `expo/app/admin-tasks.tsx` | `GET/POST/PUT/DELETE /api/admin/tasks` | Admin quan ly task legacy | Chuyen sang man `admin-work`/WorkItems v2 |
| `expo/app/admin-tasks.tsx` | `GET /api/admin/tasks/leader-kpi` | KPI leader legacy | Chuyen sang `GET /api/v2/work/kpi/leaders` |
| `expo/app/admin-tasks.tsx` | `GET /api/admin/tasks/leader-overview/:leaderId` | Drilldown leader legacy | Chuyen sang dashboard/KPI Work v2 |
| `expo/app/leader-tasks.tsx` | `GET /api/leader/my-tasks`, `GET /api/leader/team-tasks` | Leader xem task minh/doi | Chuyen sang WorkItems v2 theo `departmentId` |
| `expo/app/leader-tasks.tsx` | `POST /api/leader/tasks/:id/subtasks` | Tao subtask legacy | Chuyen sang `POST /api/v2/work/items/:id/subtasks` |
| `expo/app/(tabs)/index.tsx` | `GET /api/tasks/checkout-pending`, `POST /api/tasks/checkout-submit` | Check-out phu thuoc task legacy | Chot lai nghiep vu: WorkItems v2 co can chan checkout khong |

## Backend route legacy can giu tam thoi

| Nhom | Route | Ly do chua xoa |
| --- | --- | --- |
| Employee task | `/api/tasks/*` | `tasks.tsx`, `task-detail.tsx`, home checkout con dung |
| Admin task | `/api/admin/tasks*` | `admin-tasks.tsx` con dung |
| Leader task | `/api/leader/my-tasks`, `/api/leader/team-tasks`, `/api/leader/tasks*` | `leader-tasks.tsx` con dung |
| Legacy department helpers | `/api/admin/departments`, `/api/admin/employees`, `/api/leader/team` | Mot so man cu co the con tham chieu qua API constants |

## Thu tu migration de tranh vo app

1. Giu route legacy, khong xoa.
2. Chuyen man danh sach task ca nhan sang WorkItems v2 truoc.
3. Chuyen man chi tiet/action task sang WorkItems v2.
4. Chuyen admin/leader task legacy sang `admin-work`, `leader-work`, `leader-dept-tasks`.
5. Quyet dinh nghiep vu checkout co con can check task dang cho hay khong.
6. Khi FE khong con goi `API.TASKS`/`API.LEADER.*TASK*`, moi tat route legacy.
