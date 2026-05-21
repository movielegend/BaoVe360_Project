const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

function dateKeyParts(ymd: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  return { y: +m[1], m: +m[2], d: +m[3] };
}

/** Ngày hôm nay theo múi giờ Việt Nam (YYYY-MM-DD) */
export function getVietnamTodayKey(): string {
  const dtf = new Intl.DateTimeFormat("en-CA", {
    timeZone: VN_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = dtf.formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

export function addDaysToDateKey(ymd: string, delta: number): string {
  const p = dateKeyParts(ymd);
  if (!p) return ymd;
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + delta));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Chuẩn hóa shiftDate từ SQL/JSON → YYYY-MM-DD */
export function parseShiftDateKey(value: unknown): string {
  if (value == null) return "";
  const s = String(value).trim();
  if (!s) return "";
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const key = getVietnamDateKeyFromDate(d);
    if (key) return key;
  }
  return s.slice(0, 10);
}

function getVietnamDateKeyFromDate(date: Date): string | null {
  const dtf = new Intl.DateTimeFormat("en-CA", {
    timeZone: VN_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = dtf.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  if (!map.year || !map.month || !map.day) return null;
  return `${map.year}-${map.month}-${map.day}`;
}

export function getShiftDayNumber(shiftDate: unknown): string {
  const key = parseShiftDateKey(shiftDate);
  const p = dateKeyParts(key);
  return p ? String(p.d).padStart(2, "0") : "--";
}

export function formatDateKeyDisplay(ymd: string): string {
  const p = dateKeyParts(ymd);
  if (!p) return ymd;
  return `${String(p.d).padStart(2, "0")}/${String(p.m).padStart(2, "0")}/${p.y}`;
}

/** Hiển thị giờ từ SQL TIME / ISO */
export function formatSqlTime(value: unknown): string {
  if (value == null) return "--:--";
  const s = String(value).trim();
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (m) return `${m[1].padStart(2, "0")}:${m[2]}`;
  return s.slice(0, 5);
}

export function isValidVnDateInput(ddmmyyyy: string): boolean {
  const regex = /^\d{2}\/\d{2}\/\d{4}$/;
  if (!regex.test(ddmmyyyy)) return false;
  const [day, month, year] = ddmmyyyy.split("/").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2020 || year > 2100) return false;
  return true;
}

export function vnDateInputToKey(ddmmyyyy: string): string {
  const [day, month, year] = ddmmyyyy.split("/");
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** Hiển thị ngày áp dụng: 20/05/2026 */
export function formatRequestApplyDate(value: unknown): string {
  const key = parseShiftDateKey(value);
  if (!key) return "—";
  return formatDateKeyDisplay(key);
}

/** Giờ VN hiện tại: 14:30 */
export function formatVietnamTimeNow(): string {
  const dtf = new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return dtf.format(new Date());
}

/** Thời điểm gửi yêu cầu: 14:30 · 20/05/2026 */
export function formatVietnamDateTime(value: unknown): string {
  if (value == null || value === "") return "—";
  const s = String(value).trim();
  const d = new Date(s.includes("T") ? s : s.replace(/\s+/, "T"));
  if (Number.isNaN(d.getTime())) {
    const key = parseShiftDateKey(s);
    return key ? formatDateKeyDisplay(key) : s;
  }
  const dtf = new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour12: false,
  });
  const parts = dtf.formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const hh = map.hour ?? "";
  const min = map.minute ?? "";
  const dd = map.day ?? "";
  const mm = map.month ?? "";
  const yyyy = map.year ?? "";
  if (!hh || !dd) return s;
  return `${hh}:${min} · ${dd}/${mm}/${yyyy}`;
}

export function formatShiftDateLong(value: unknown): string {
  const key = parseShiftDateKey(value);
  if (!key) return "—";
  const p = dateKeyParts(key);
  if (!p) return key;
  const weekdays = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const wd = weekdays[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
  return `${wd}, ${formatDateKeyDisplay(key)}`;
}

export function compareDateKeysDesc(a: string, b: string): number {
  return b.localeCompare(a);
}

export function compareDateTimeDesc(a: string, b: string): number {
  return new Date(b).getTime() - new Date(a).getTime();
}

export function getMonthYearFromKey(ymd: string): { month: number; year: number } | null {
  const p = dateKeyParts(ymd);
  if (!p) return null;
  return { month: p.m, year: p.y };
}

export function buildMonthGrid(year: number, month: number) {
  const firstDow = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells: { key: string; day: number; empty: boolean }[] = [];
  for (let i = 0; i < firstDow; i++) cells.push({ key: `e-${year}-${month}-${i}`, day: 0, empty: true });
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ key, day: d, empty: false });
  }
  return cells;
}
