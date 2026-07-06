/**
 * useWorkDashboard — role-aware dashboard stats + recent items.
 * Admin: all depts + team stats.
 * Leader: own dept stats + team.
 * Employee: personal stats.
 */
import { useState, useCallback, useEffect } from "react";
import { useAuth } from "@/providers/AuthProvider";
import { fetchDashboard, DashboardData } from "@/services/workService";

interface UseWorkDashboardReturn {
  data: DashboardData | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useWorkDashboard(): UseWorkDashboardReturn {
  const { user, isAdmin, isLeader } = useAuth();

  const [data, setData]           = useState<DashboardData | null>(null);
  const [loading, setLoading]     = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]         = useState<string | null>(null);

  const role = isAdmin ? "admin" : isLeader ? "leader" : "employee";

  const load = useCallback(async () => {
    if (!user?.token) return;
    try {
      const d = await fetchDashboard(user.token, role);
      setData(d);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Không thể tải dashboard");
    }
  }, [user?.token, role]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  useEffect(() => {
    if (!user?.token) return;
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [user?.token, role]);

  return { data, loading, refreshing, error, refresh };
}
