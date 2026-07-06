/**
 * useWorkKanban — kanban board data with column ordering.
 * Groups items by status in the correct workflow order.
 */
import { useState, useCallback, useEffect } from "react";
import { useAuth } from "@/providers/AuthProvider";
import { fetchKanban, KanbanColumn } from "@/services/workService";
import { KANBAN_ORDER, STATUS_META } from "@/utils/workHelpers";

interface UseWorkKanbanReturn {
  columns: KanbanColumn[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  totalItems: number;
}

export function useWorkKanban(): UseWorkKanbanReturn {
  const { user } = useAuth();

  const [columns, setColumns] = useState<KanbanColumn[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.token) return;
    try {
      const raw = await fetchKanban(user.token);
      // Ensure correct column order + fill missing statuses
      const ordered: KanbanColumn[] = KANBAN_ORDER.map(status => {
        const found = raw.find(c => c.status === status);
        return found ?? {
          status,
          label: STATUS_META[status]?.label ?? status,
          items: [],
          total: 0,
        };
      });
      setColumns(ordered);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Không thể tải kanban");
    }
  }, [user?.token]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  useEffect(() => {
    if (!user?.token) return;
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [user?.token]);

  const totalItems = columns.reduce((sum, c) => sum + c.total, 0);

  return { columns, loading, refreshing, error, refresh, totalItems };
}
