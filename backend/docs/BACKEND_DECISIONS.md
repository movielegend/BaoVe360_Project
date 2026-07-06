# Backend Decisions

Cap nhat: 2026-07-04

## D-001: `departmentId` la nguon phong ban chuan

Trang thai: **Chot**

Tu thoi diem nay backend coi `Users.departmentId` la nguon du lieu chinh de xac dinh phong ban/doi nhom.

`Users.team` chi con la truong tuong thich cu trong giai doan chuyen doi. Code moi khong duoc dung `team` de quyet dinh quyen truy cap, danh sach nhan vien, lien phong, KPI, WorkItems hoac Socket room.

## Quy tac ap dung

| Luong | Quy tac |
| --- | --- |
| Login/profile | Tra `departmentId`, `departmentName`, `departmentCode`; van tra `team` de FE cu khong vo |
| Duyet dang ky | Bat buoc admin chon `departmentId` active truoc khi tao/restore user |
| Cap nhat user | Nhan `departmentId`; neu gan phong ban thi clear `team` |
| Them thanh vien vao phong ban | Update `Users.departmentId`, clear `team` |
| Xoa user | Clear `departmentId` va `team` khi tombstone |
| Leader scope | Loc nhan vien theo cung `departmentId`, khong theo `team` |

## Viec chua lam ngay

Chua xoa cot `team` khoi DB vi FE va mot so route legacy van con doc truong nay. Se xoa sau khi:

1. FE da hien phong ban bang `departmentName`/`departmentCode`.
2. Route legacy `Tasks` da tat hoac da chuyen sang WorkItems v2.
3. Audit khong con query nao dung `team` de quyet dinh logic.

## D-002: Socket phai xac thuc bang token/session

Trang thai: **Chot**

Socket.IO chi chap nhan handshake co JWT hop le. Backend kiem tra:

- User con ton tai, chua bi xoa, dang active va da approved.
- `decoded.tv` khop `Users.tokenVersion`.
- `UserSessions.revokedAt` chua co gia tri.
- Socket room theo phong ban dung `Users.departmentId` (`dept:<id>`), khong dung `team`.

FE se reconnect socket khi `user.token` thay doi de handshake moi dung session moi sau doi mat khau/refresh token.
