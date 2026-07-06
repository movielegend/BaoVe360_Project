/**
 * useWorkItem — single item with all sub-resources.
 * Loads detail + checklists + history + comments lazily.
 * Supports optimistic updates for progress and status.
 */
import { useState, useCallback, useEffect } from "react";
import { useAuth } from "@/providers/AuthProvider";
import {
  fetchWorkItem, fetchChecklists, fetchHistory, fetchComments, fetchAttachments,
  WorkItemDetail, WorkChecklist, WorkHistory, WorkComment, WorkAttachment,
  toggleChecklistItem as apiToggleChecklistItem,
  addComment as apiAddComment, deleteComment as apiDeleteComment,
} from "@/services/workService";
import { getChecklistProgress } from "@/utils/workHelpers";

interface UseWorkItemReturn {
  item: WorkItemDetail | null;
  checklists: WorkChecklist[];
  history: WorkHistory[];
  comments: WorkComment[];
  attachments: WorkAttachment[];
  loading: boolean;
  error: string | null;
  checklistProgress: { done: number; total: number; pct: number };
  // Actions
  refresh: () => Promise<void>;
  refreshChecklists: () => Promise<void>;
  refreshComments: () => Promise<void>;
  refreshHistory: () => Promise<void>;
  refreshAttachments: () => Promise<void>;
  toggleChecklistItem: (checklistId: number, itemId: number, isChecked: boolean) => Promise<void>;
  addComment: (content: string, parentId?: number) => Promise<void>;
  deleteComment: (commentId: number) => Promise<void>;
  // Optimistic
  updateItemLocally: (patch: Partial<WorkItemDetail>) => void;
}

export function useWorkItem(id: number | null): UseWorkItemReturn {
  const { user } = useAuth();

  const [item, setItem]               = useState<WorkItemDetail | null>(null);
  const [checklists, setChecklists]   = useState<WorkChecklist[]>([]);
  const [history, setHistory]         = useState<WorkHistory[]>([]);
  const [comments, setComments]       = useState<WorkComment[]>([]);
  const [attachments, setAttachments] = useState<WorkAttachment[]>([]);
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!id || !user?.token) return;
    setLoading(true);
    try {
      const data = await fetchWorkItem(user.token, id);
      setItem(data);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Không thể tải công việc");
    } finally {
      setLoading(false);
    }
  }, [id, user?.token]);

  const refreshChecklists = useCallback(async () => {
    if (!id || !user?.token) return;
    try { setChecklists(await fetchChecklists(user.token, id)); } catch {}
  }, [id, user?.token]);

  const refreshHistory = useCallback(async () => {
    if (!id || !user?.token) return;
    try { setHistory(await fetchHistory(user.token, id)); } catch {}
  }, [id, user?.token]);

  const refreshComments = useCallback(async () => {
    if (!id || !user?.token) return;
    try { setComments(await fetchComments(user.token, id)); } catch {}
  }, [id, user?.token]);

  const refreshAttachments = useCallback(async () => {
    if (!id || !user?.token) return;
    try { setAttachments(await fetchAttachments(user.token, id)); } catch {}
  }, [id, user?.token]);

  useEffect(() => {
    if (!id) return;
    refresh();
    refreshChecklists();
    refreshHistory();
    refreshComments();
    refreshAttachments();
  }, [id, user?.token]);

  const toggleChecklistItem = useCallback(async (checklistId: number, itemId: number, isChecked: boolean) => {
    if (!id || !user?.token) return;
    // Optimistic update
    setChecklists(prev => prev.map(cl =>
      cl.id === checklistId
        ? { ...cl, items: cl.items.map(it => it.id === itemId ? { ...it, isChecked } : it) }
        : cl
    ));
    try {
      await apiToggleChecklistItem(user.token, id, checklistId, itemId, isChecked);
    } catch {
      // Rollback on error
      await refreshChecklists();
    }
  }, [id, user?.token, refreshChecklists]);

  const addComment = useCallback(async (content: string, parentId?: number) => {
    if (!id || !user?.token) return;
    const comment = await apiAddComment(user.token, id, content, parentId);
    setComments(prev => [...prev, comment]);
  }, [id, user?.token]);

  const deleteComment = useCallback(async (commentId: number) => {
    if (!id || !user?.token) return;
    await apiDeleteComment(user.token, id, commentId);
    setComments(prev => prev.filter(c => c.id !== commentId));
  }, [id, user?.token]);

  const updateItemLocally = useCallback((patch: Partial<WorkItemDetail>) => {
    setItem(prev => prev ? { ...prev, ...patch } : null);
  }, []);

  const checklistProgress = item
    ? getChecklistProgress({ ...item, checklists })
    : { done: 0, total: 0, pct: 0 };

  return {
    item, checklists, history, comments, attachments,
    loading, error, checklistProgress,
    refresh, refreshChecklists, refreshComments, refreshHistory, refreshAttachments,
    toggleChecklistItem, addComment, deleteComment, updateItemLocally,
  };
}
