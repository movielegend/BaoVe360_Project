# Timezone Policy — BaoVe360 Backend

**Status:** Documentation only. Code changes deferred to Phase 6 (Enterprise Readiness).\
**Last Updated:** 2026-06-30\
**Author:** Backend Architecture Audit — Sprint 1.2

---

## 1. Current State (Inconsistent)

Three different approaches coexist in the codebase today:

| Approach | Where Used | Example |
|----------|------------|---------|
| `GETDATE()` (server local time) | Most columns: `CheckIns.checkTime`, `Shifts.shiftDate`, `Users.createdAt`, `Notifications.createdAt` | `DEFAULT GETDATE()` in schema.sql |
| `SYSDATETIME()` (server local time, higher precision) | Migration runner: `SchemaMigrations.appliedAt` | `DEFAULT SYSDATETIME()` in migration 000 |
| `GETUTCDATE()` | Not yet used in any table definition | — |
| JavaScript `new Date()` / `Date.now()` | Passed as query parameters from Node.js process | `checkTime: new Date()` in attendance routes |

**Root problem:** The Node.js process and the SQL Server instance are assumed to be in the same timezone, but this is not guaranteed in containerized or cloud deployments.

---

## 2. Current Behavior

- **Server timezone:** Vietnam Standard Time (UTC+7), assumed from the deployment machine
- **Database timezone:** `GETDATE()` returns the SQL Server local time — same UTC+7 assumption
- **Client timezone:** Mobile app (React Native/Expo) runs on employee devices in Vietnam — UTC+7
- **Result:** Currently works correctly because all three layers are in the same timezone, but this is fragile

### Known Issues

1. **`GETDATE()` vs `GETUTCDATE()` mixing risk:** If the SQL Server is ever migrated to a cloud instance defaulting to UTC, all timestamp data would shift by 7 hours without warning.

2. **Date-only queries use implicit timezone:** Attendance check queries use `CAST(checkTime AS DATE) = CAST(GETDATE() AS DATE)` — this breaks if server and DB are in different timezones.

3. **`SchemaMigrations.appliedAt`** uses `SYSDATETIME()` (higher precision but same local-time semantics as `GETDATE()`).

4. **JavaScript `Date` objects:** When Node.js passes `new Date()` as a query parameter, the `mssql` driver converts it to UTC for transmission. SQL Server stores what it receives. If the column type is `DATETIME2` (no timezone info), the stored value is UTC but displayed as-is — no automatic conversion to UTC+7.

---

## 3. Recommended Standard (Phase 6)

**Decision: Store all timestamps in UTC (`DATETIMEOFFSET` or `DATETIME2` with UTC convention). Convert to local time only at display layer.**

### Why UTC

- Unambiguous across deployments, DST changes, and cloud regions
- Industry standard for backend systems
- Eliminates the "same machine" dependency

### Migration Plan (Phase 6)

1. **Audit all `DATETIME2` columns** — list every column currently using server-local time
2. **Add `AT TIME ZONE 'SE Asia Standard Time'`** wrapper to all existing queries that compare against `GETDATE()` 
3. **Convert new inserts** to `GETUTCDATE()` instead of `GETDATE()`
4. **Backfill existing data** (one-time migration): `UPDATE ... SET col = DATEADD(hour, -7, col)` for each timestamp column (requires maintenance window)
5. **Update Node.js layer**: Pass `new Date().toISOString()` explicitly, ensure `mssql` config has `useUTC: true`
6. **Update frontend**: Parse UTC strings and convert to Vietnam local time using `date-fns-tz` or `dayjs` with `vi` locale

### Interim Mitigation (Safe, No Code Change)

Until Phase 6:
- Document that SQL Server **must** be configured for `SE Asia Standard Time` (UTC+7)
- Add deployment checklist item: verify server timezone before production deploy
- Never run SQL Server on a UTC-default cloud instance without the conversion wrapper

---

## 4. Tables Affected (Phase 6 Scope)

| Table | Affected Columns |
|-------|-----------------|
| `Users` | `createdAt`, `updatedAt`, `deletedAt` |
| `CheckIns` | `checkTime`, `createdAt` |
| `Shifts` | `shiftDate`, `createdAt` |
| `Targets` | `startDate`, `endDate`, `createdAt` |
| `Requests` | `requestDate`, `createdAt`, `updatedAt` |
| `Payroll` | `createdAt`, `updatedAt` |
| `Equipment` | `purchaseDate`, `createdAt` |
| `EquipmentAssignments` | `assignedDate`, `returnDate` |
| `Notifications` | `createdAt` |
| `LocationTracking` | `recordedAt` |
| `PendingRegistrations` | `createdAt` |
| `FaceData` | `createdAt`, `updatedAt` |
| `SchemaMigrations` | `appliedAt` |
| All WorkV2 tables | `createdAt`, `updatedAt`, `dueDate`, `completedAt`, etc. |

---

## 5. Do Not Change Before Phase 6

- Do not change any `GETDATE()` to `GETUTCDATE()` without the full backfill migration
- Do not change column types from `DATETIME2` to `DATETIMEOFFSET` without testing all query paths
- Do not change the Node.js date-passing behavior without coordinating with the mobile app team
