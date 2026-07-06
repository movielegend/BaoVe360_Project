# Department Data Audit

Audit doc du lieu ngay 2026-07-04. Chua sua du lieu trong buoc nay.

## Ket luan nhanh

Loi "chon phong ban khong hien user" hien tai den tu data, khong phai chi do UI:

1. Khong co user active nao co `departmentId`.
2. Co 3 user active chi co `team`, nhung chuoi `team` bi loi ma hoa nen khong match voi `Departments.name` hoac `Departments.code`.
3. Tat ca phong ban hien co dang `isActive = false`.
4. Phong CSKH dang tro `leaderId` toi user da xoa.
5. Phong DOI1 dang tro `leaderId` toi user active nhung role hien la `employee`, khong phai `leader`.

## Tong quan Users

| Chi so | Gia tri |
| --- | ---: |
| Tong user | 11 |
| User chua xoa | 4 |
| User active | 4 |
| User co `departmentId` | 0 |
| User chi co `team` | 3 |
| User khong co `departmentId` va khong co `team` | 1 |
| User co `departmentId` sai | 0 |

## Users theo role

| Role | Tong | Chua xoa | Co `departmentId` | Chi co `team` | Khong phong ban |
| --- | ---: | ---: | ---: | ---: | ---: |
| admin | 1 | 1 | 0 | 1 | 0 |
| employee | 6 | 3 | 0 | 2 | 1 |
| leader | 4 | 0 | 0 | 0 | 0 |

## Phong ban hien co

| id | code | name | isActive | leaderId | Member by departmentId | Member by team bridge | Member combined |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: |
| 2 | LIVE | Live | false | null | 0 | 0 | 0 |
| 1002 | CSKH | Cham Soc Khach Hang | false | 18 | 0 | 0 | 0 |
| 1003 | DOI1 | Doi 1 - Khu vuc Quan 1 | false | 3 | 0 | 0 | 0 |

## User can don data

| id | userCode | role | issue | departmentId | team | Ghi chu |
| ---: | --- | --- | --- | ---: | --- | --- |
| 19 | NV010 | employee | no_department | null | null | User active nhung chua thuoc phong nao |
| 1 | ADMIN001 | admin | team_only | null | Ban Quan Tri | Admin co team cu, khong match Departments |
| 2 | NV001 | employee | team_only | null | `Ð?i 1 - Khu v?c Qu?n 1` | Team bi loi ma hoa, khong match DOI1 |
| 3 | NV002 | employee | team_only | null | `Ð?i 1 - Khu v?c Qu?n 1` | Team bi loi ma hoa, khong match DOI1; dang la leaderId cua DOI1 nhung role employee |

## Leader cua phong ban

| Department | leaderId | Leader user | Trang thai |
| --- | ---: | --- | --- |
| LIVE | null | null | Chua co leader |
| CSKH | 18 | NV009 | User da xoa, inactive |
| DOI1 | 3 | NV002 | User active nhung role la employee |

## Vi sao bridge `team -> departmentId` khong cuu duoc data hien tai

Code tam thoi dang match thanh vien theo:

```sql
u.departmentId = d.id
OR (u.departmentId IS NULL AND (u.team = d.name OR u.team = d.code))
```

Nhung data hien tai:

- `Users.departmentId` cua 4 user active deu `NULL`.
- `Users.team` cua NV001/NV002 la `Ð?i 1 - Khu v?c Qu?n 1`.
- `Departments.name` cua DOI1 la `Doi 1 - Khu vuc Quan 1` trong audit doc, trong DB that la ten tieng Viet dung dau.
- `Departments.code` cua DOI1 la `DOI1`.

Vi vay `team` khong bang `name`, cung khong bang `code`, nen danh sach member tra ve rong.

## De xuat sua data o buoc tiep theo

Can admin chot truoc khi update:

1. Co kich hoat lai cac phong ban (`isActive = 1`) khong?
2. Gan NV001 va NV002 vao DOI1 (`departmentId = 1003`) co dung khong?
3. NV010 se thuoc phong ban nao?
4. NV002 co phai truong phong DOI1 khong? Neu co, co doi role tu `employee` sang `leader` khong?
5. CSKH co con dung khong? Neu dung, ai la leader thay cho user da xoa NV009?

Sau khi chot, co the update data theo huong:

```sql
-- Vi du, chi chay sau khi admin xac nhan:
UPDATE Departments SET isActive = 1 WHERE id IN (1002, 1003);

UPDATE Users
SET departmentId = 1003, team = NULL
WHERE id IN (2, 3) AND isDeleted = 0;

-- Neu NV002 la leader DOI1:
UPDATE Users SET role = 'leader' WHERE id = 3 AND isDeleted = 0;
UPDATE Departments SET leaderId = 3 WHERE id = 1003;
```

Chua nen xoa cot `team` luc nay. Nen doi den khi tat ca user active co `departmentId` dung.
