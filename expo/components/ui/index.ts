/**
 * BaoVe360 UI Component Library — Index
 * Import from "@/components/ui" for all components.
 */

// ── Primitives ──────────────────────────────────────────────────────
export { default as Button }           from "./Button";
export { default as Card }             from "./Card";
export { default as Avatar }           from "./Avatar";
export type { BadgeColor }             from "./Badge";
export { default as Badge }            from "./Badge";
export { default as Chip }             from "./Chip";
export { default as Divider }          from "./Divider";

// ── Feedback ────────────────────────────────────────────────────────
export { Skeleton, SkeletonCard, SkeletonList } from "./Skeleton";
export { default as EmptyState }       from "./EmptyState";
export { ToastProvider, useToast }     from "./Toast";

// ── Input controls ──────────────────────────────────────────────────
export { default as Input }            from "./Input";
export { default as SearchBar }        from "./SearchBar";
export { default as Switch }           from "./Switch";
export { default as Checkbox }         from "./Checkbox";
export { default as Radio, RadioGroup } from "./Radio";
export { default as SegmentedControl } from "./SegmentedControl";

// ── Layout ──────────────────────────────────────────────────────────
export { default as SectionHeader }    from "./SectionHeader";
export { default as ListItem }         from "./ListItem";
export { default as BottomSheet }      from "./BottomSheet";

// ── Progress & indicators ───────────────────────────────────────────
export { default as ProgressBar }      from "./ProgressBar";
export { default as ProgressRing }     from "./ProgressRing";

// ── Navigation ──────────────────────────────────────────────────────
export { default as FAB }              from "./FAB";

// ── Timeline ────────────────────────────────────────────────────────
export { default as TimelineItem }     from "./TimelineItem";

// ── Domain Cards ────────────────────────────────────────────────────
export { default as AttendanceCard }   from "./cards/AttendanceCard";
export type { AttendanceRecord }       from "./cards/AttendanceCard";

export { default as TaskCard }         from "./cards/TaskCard";
export type { TaskItem, TaskStatus, TaskPriority } from "./cards/TaskCard";

export { default as PayrollCard }      from "./cards/PayrollCard";
export type { PayrollData, PayrollStatus } from "./cards/PayrollCard";

export { default as NotificationCard } from "./cards/NotificationCard";
export type { NotificationItem, NotifType } from "./cards/NotificationCard";

export { default as StatisticCard }    from "./cards/StatisticCard";
export type { StatisticData }          from "./cards/StatisticCard";

export { default as CalendarCard }     from "./cards/CalendarCard";
export type { ShiftData, ShiftPeriod, ShiftStatus } from "./cards/CalendarCard";
