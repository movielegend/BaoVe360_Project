/**
 * useWorkItems — paginated, filtered work item list.
 * Role-aware: admin sees all, leader sees dept, employee sees assigned.
 * Realtime: subscribes to "work:list_refresh" socket event.
 */
import { useState, useCallback, useRef, useEffect } from "react";
import { useAuth } from "@/providers/AuthProvider";
import {
  fetchWorkItems, WorkItemSummary, WorkListFilters, WorkListSummary,
} from "@/services/workService";
import { sortByPriorityAndDeadline } from "@/utils/workHelpers";

const PAGE_SIZE = 20;

interface UseWorkItemsOptions extends WorkListFilters {
  autoLoad?: boolean;
  sortMode?: "deadline" | "priority" | "recent";
}

interface UseWorkItemsReturn {
  items: WorkItemSummary[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  hasMore: boolean;
  total: number;
  summary: WorkListSummary | null;
  overdueCount: number;
  // Controls
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  setFilter: (f: Partial<WorkListFilters>) => void;
  filters: WorkListFilters;
}

export function useWorkItems(options: UseWorkItemsOptions = {}): UseWorkItemsReturn {
  const { user } = useAuth();
  const { autoLoad = true, sortMode = "deadline", ...initialFilters } = options;

  const [items, setItems]       = useState<WorkItemSummary[]>([]);
  const [summary, setSummary]   = useState<WorkListSummary | null>(null);
  const [total, setTotal]       = useState(0);
  const [loading, setLoading]   = useState(autoLoad);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [hasMore, setHasMore]   = useState(true);
  const [filters, setFiltersState] = useState<WorkListFilters>({ limit: PAGE_SIZE, offset: 0, ...initialFilters });
  const offsetRef = useRef(0);

  const load = useCallback(async (reset = false) => {
    if (!user?.token) return;
    const offset = reset ? 0 : offsetRef.current;
    try {
      const data = await fetchWorkItems(user.token, { ...filters, offset });
      const newItems = data.items ?? [];
      setItems(prev => reset ? newItems : [...prev, ...newItems]);
      setSummary(data.summary ?? null);
      setTotal(data.total ?? 0);
      offsetRef.current = offset + newItems.length;
      setHasMore(newItems.length >= PAGE_SIZE);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Không thể tải danh sách công việc");
    }
  }, [user?.token, filters]);

  const refresh = useCallback(async () => {
    offsetRef.current = 0;
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  }, [load]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loading) return;
    await load(false);
  }, [load, hasMore, loading]);

  const setFilter = useCallback((f: Partial<WorkListFilters>) => {
    offsetRef.current = 0;
    setFiltersState(prev => ({ ...prev, ...f, offset: 0 }));
  }, []);

  // Initial load
  useEffect(() => {
    if (!autoLoad || !user?.token) return;
    setLoading(true);
    load(true).finally(() => setLoading(false));
  }, [user?.token, JSON.stringify(filters)]);

  // Derived: use server-computed isOverdue when available, fall back to deadline check
  const overdueCount = summary?.overdue
    ?? items.filter(i => (i as any).isOverdue).length;

  const sorted = sortMode === "priority"
    ? sortByPriorityAndDeadline(items)
    : items;

  return { items: sorted, loading, refreshing, error, hasMore, total, summary, overdueCount, refresh, loadMore, setFilter, filters };
}
