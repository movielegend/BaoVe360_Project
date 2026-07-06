'use strict';

/**
 * Pure attendance-math helpers, shared by timesheet.service.js (daily aggregation
 * for review/lock) and previously inlined in payroll.service.js. Extracted so both
 * consumers use the exact same OT/night/late/early computation.
 */

function toVietnamKey(d) {
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return null;
  const dtf   = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
  const parts = dtf.formatToParts(dt);
  const map   = {};
  for (const p of parts) if (p.type !== 'literal') map[p.type] = p.value;
  return `${map.year}-${map.month}-${map.day}`;
}

const vnMidnightUtc    = (year, month, day) => new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - 7 * 60 * 60 * 1000);
const clampMinutes     = (x) => Math.max(0, Math.min(24 * 60, x));
const diffMinutes      = (a, b) => clampMinutes(Math.round((b.getTime() - a.getTime()) / 60000));
const intersectMinutes = (a1, a2, b1, b2) => {
  const s = Math.max(a1.getTime(), b1.getTime());
  const e = Math.min(a2.getTime(), b2.getTime());
  return s < e ? Math.round((e - s) / 60000) : 0;
};

const getNightMinutes = (start, end) => {
  if (end.getTime() <= start.getTime()) return 0;
  let total = 0;
  const keys = new Set([toVietnamKey(start), toVietnamKey(end)]);
  for (const key of keys) {
    if (!key) continue;
    const [yS, mS, dS] = key.split('-');
    const y = parseInt(yS, 10), m = parseInt(mS, 10), d = parseInt(dS, 10);
    if (!y || !m || !d) continue;
    const nightStart = new Date(Date.UTC(y, m - 1, d,     22, 0, 0) - 7 * 60 * 60 * 1000);
    const nightEnd    = new Date(Date.UTC(y, m - 1, d + 1,  6, 0, 0) - 7 * 60 * 60 * 1000);
    total += intersectMinutes(start, end, nightStart, nightEnd);
  }
  return clampMinutes(total);
};

function vnDateTimeToUtc(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;
  const ds            = String(dateStr).slice(0, 10);
  const [yS, mS, dS]  = ds.split('-');
  const y = parseInt(yS, 10), m = parseInt(mS, 10), d = parseInt(dS, 10);
  let hh = 0, mm = 0, ss = 0;
  if (timeStr instanceof Date) {
    hh = timeStr.getUTCHours(); mm = timeStr.getUTCMinutes(); ss = timeStr.getUTCSeconds();
  } else {
    const [hhS, mmS, ssS] = String(timeStr).split(':');
    hh = parseInt(hhS, 10) || 0; mm = parseInt(mmS, 10) || 0; ss = parseInt(ssS, 10) || 0;
  }
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d, hh, mm, ss) - 7 * 60 * 60 * 1000);
}

/**
 * computeDailyAttendance({ checkins, shifts }) → [{ workDate, totalMinutes, otMinutes, nightMinutes, lateMinutes, earlyMinutes }]
 *
 * Same matching logic previously inlined in payroll.service.js's generatePayroll():
 * if the user has scheduled Shifts that month, match checkin/checkout pairs to each
 * shift's target+time window; otherwise fall back to grouping raw checkins by
 * Vietnam calendar day. Results are bucketed per day instead of summed into month
 * totals, since Timesheet rows are per (user, workDate).
 */
function computeDailyAttendance({ checkins, shifts }) {
  const byDate = new Map();

  const addToDay = (dayKey, workedMin, otMin, nightMin, lateMin, earlyMin) => {
    if (!dayKey) return;
    const cur = byDate.get(dayKey) || { totalMinutes: 0, otMinutes: 0, nightMinutes: 0, lateMinutes: 0, earlyMinutes: 0 };
    cur.totalMinutes += workedMin;
    cur.otMinutes    += otMin;
    cur.nightMinutes += nightMin;
    cur.lateMinutes  += lateMin;
    cur.earlyMinutes += earlyMin;
    byDate.set(dayKey, cur);
  };

  const addFromInterval = ({ start, end, scheduledStart, scheduledEnd }) => {
    if (!start || !end || end.getTime() <= start.getTime()) return;
    const workedMin = clampMinutes(Math.min(diffMinutes(start, end), 16 * 60));
    if (workedMin <= 0) return;
    const scheduledEndEff   = scheduledEnd   ?? end;
    const scheduledStartEff = scheduledStart ?? start;
    const otMin    = clampMinutes(Math.max(0, Math.round((end.getTime()   - scheduledEndEff.getTime())   / 60000)));
    const nightMin = getNightMinutes(start, end);
    const lateMin  = clampMinutes(Math.max(0, Math.round((start.getTime() - scheduledStartEff.getTime()) / 60000)));
    const earlyMin = clampMinutes(Math.max(0, Math.round((scheduledEndEff.getTime() - end.getTime())     / 60000)));
    addToDay(toVietnamKey(start), workedMin, otMin, nightMin, lateMin, earlyMin);
  };

  if (shifts.length > 0) {
    for (const s of shifts) {
      const startAt = vnDateTimeToUtc(s.shiftDate, s.startTime);
      let   endAt   = vnDateTimeToUtc(s.shiftDate, s.endTime);
      if (!startAt || !endAt) continue;
      if (endAt.getTime() <= startAt.getTime()) endAt = new Date(endAt.getTime() + 24 * 60 * 60 * 1000);
      const windowStart = new Date(startAt.getTime() - 6  * 60 * 60 * 1000);
      const windowEnd   = new Date(endAt.getTime()   + 10 * 60 * 60 * 1000);
      const related = checkins.filter((c) => c.targetId === s.targetId && c.checkTime >= windowStart && c.checkTime <= windowEnd);
      const inC  = related.find((c) => c.checkType === 'checkin');
      const outC = [...related].reverse().find((c) => c.checkType === 'checkout');
      if (!inC || !outC) continue;
      addFromInterval({ start: inC.checkTime, end: outC.checkTime, scheduledStart: startAt, scheduledEnd: endAt });
    }
  } else {
    const byDay = new Map();
    for (const c of checkins) {
      const key = toVietnamKey(c.checkTime);
      if (!key) continue;
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(c);
    }
    for (const [, list] of byDay) {
      const inC  = list.find((c) => c.checkType === 'checkin');
      const outC = [...list].reverse().find((c) => c.checkType === 'checkout');
      if (!inC || !outC) continue;
      addFromInterval({ start: inC.checkTime, end: outC.checkTime });
    }
  }

  return [...byDate.entries()].map(([workDate, v]) => ({ workDate, ...v }));
}

module.exports = {
  toVietnamKey, vnMidnightUtc, clampMinutes, diffMinutes, intersectMinutes,
  getNightMinutes, vnDateTimeToUtc, computeDailyAttendance,
};
