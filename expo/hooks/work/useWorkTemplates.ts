/**
 * useWorkTemplates — fetch and apply work item templates.
 */
import { useState, useCallback, useEffect } from "react";
import { useAuth } from "@/providers/AuthProvider";
import {
  fetchTemplates, fetchTemplate, applyTemplate,
  WorkTemplate, WorkItemDetail,
} from "@/services/workService";

interface UseWorkTemplatesReturn {
  templates: WorkTemplate[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  getTemplate: (id: number) => Promise<WorkTemplate | null>;
  apply: (id: number, data: { title: string; assignedTo?: number; deadline?: string }) => Promise<WorkItemDetail | null>;
  applying: boolean;
}

export function useWorkTemplates(): UseWorkTemplatesReturn {
  const { user } = useAuth();

  const [templates, setTemplates] = useState<WorkTemplate[]>([]);
  const [loading, setLoading]     = useState(true);
  const [applying, setApplying]   = useState(false);
  const [error, setError]         = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.token) return;
    try {
      setTemplates(await fetchTemplates(user.token));
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Không thể tải templates");
    }
  }, [user?.token]);

  const refresh = useCallback(async () => {
    setLoading(true);
    await load();
    setLoading(false);
  }, [load]);

  const getTemplate = useCallback(async (id: number): Promise<WorkTemplate | null> => {
    if (!user?.token) return null;
    try { return await fetchTemplate(user.token, id); } catch { return null; }
  }, [user?.token]);

  const apply = useCallback(async (
    id: number,
    data: { title: string; assignedTo?: number; deadline?: string },
  ): Promise<WorkItemDetail | null> => {
    if (!user?.token) return null;
    setApplying(true);
    try { return await applyTemplate(user.token, id, data); }
    catch { return null; }
    finally { setApplying(false); }
  }, [user?.token]);

  useEffect(() => {
    if (!user?.token) return;
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [user?.token]);

  return { templates, loading, error, refresh, getTemplate, apply, applying };
}
