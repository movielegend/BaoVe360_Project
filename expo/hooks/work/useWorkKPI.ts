/**
 * useWorkKPI — KPI snapshots per user per month.
 * Admin and Leader only (enforced at API level too).
 */
import { useState, useCallback, useEffect } from "react";
import { useAuth } from "@/providers/AuthProvider";
import { fetchKPI, KPISnapshot } from "@/services/workService";

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

interface UseWorkKPIReturn {
  snapshots: KPISnapshot[];
  month: string;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  setMonth: (m: string) => void;
  refresh: () => Promise<void>;
}

export function useWorkKPI(): UseWorkKPIReturn {
  const { user } = useAuth();

  const [snapshots, setSnapshots] = useState<KPISnapshot[]>([]);
  const [month, setMonth]         = useState(currentMonth());
  const [loading, setLoading]     = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]         = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.token) return;
    try {
      const data = await fetchKPI(user.token, month);
      setSnapshots(data);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Không thể tải KPI");
    }
  }, [user?.token, month]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  useEffect(() => {
    if (!user?.token) return;
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [user?.token, month]);

  return { snapshots, month, loading, refreshing, error, setMonth, refresh };
}
