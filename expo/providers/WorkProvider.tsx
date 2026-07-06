/**
 * WorkProvider — Global Work Management state.
 *
 * Responsibilities:
 *  1. Selected item cache (avoids re-fetch on back-navigate)
 *  2. List invalidation signal (bump refreshKey on socket events)
 *  3. Realtime: socket "work:*" events → invalidate & notify
 *  4. Assignable users cache
 *  5. Departments cache
 *
 * Layer: State
 * Business logic (API calls, transitions): stays in hooks/workService
 */
import React, {
  createContext, useContext, useState, useCallback,
  useRef, useEffect, useMemo,
} from "react";
import { useAuth } from "./AuthProvider";
import { fetchAssignableUsers, fetchDepartments, AssignableUser, Department } from "@/services/workService";

// ── Context shape ──────────────────────────────────────────
interface WorkContextValue {
  /** Bump to trigger list refreshes across screens */
  refreshKey: number;
  invalidateList: () => void;

  /** Assignable users cache (for pickers) */
  assignableUsers: AssignableUser[];
  loadAssignableUsers: () => Promise<void>;

  /** Departments cache */
  departments: Department[];
  loadDepartments: () => Promise<void>;

  /** Per-item cache: avoids re-fetch when navigating back from sub-screens */
  getCachedItem: (id: number) => any | null;
  setCachedItem: (id: number, item: any) => void;
  clearItemCache: (id: number) => void;
}

const WorkContext = createContext<WorkContextValue>({
  refreshKey: 0,
  invalidateList: () => {},
  assignableUsers: [],
  loadAssignableUsers: async () => {},
  departments: [],
  loadDepartments: async () => {},
  getCachedItem: () => null,
  setCachedItem: () => {},
  clearItemCache: () => {},
});

export function useWorkContext() {
  return useContext(WorkContext);
}

// ── Provider ───────────────────────────────────────────────
interface WorkProviderProps {
  children: React.ReactNode;
}

export function WorkProvider({ children }: WorkProviderProps) {
  const { user } = useAuth();

  const [refreshKey, setRefreshKey]           = useState(0);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUser[]>([]);
  const [departments, setDepartments]         = useState<Department[]>([]);
  const itemCacheRef = useRef<Record<number, any>>({});

  const invalidateList = useCallback(() => {
    setRefreshKey(k => k + 1);
  }, []);

  const loadAssignableUsers = useCallback(async () => {
    if (!user?.token || assignableUsers.length > 0) return;
    try {
      const data = await fetchAssignableUsers(user.token);
      setAssignableUsers(data);
    } catch {}
  }, [user?.token, assignableUsers.length]);

  const loadDepartments = useCallback(async () => {
    if (!user?.token || departments.length > 0) return;
    try {
      const data = await fetchDepartments(user.token);
      setDepartments(data);
    } catch {}
  }, [user?.token, departments.length]);

  const getCachedItem = useCallback((id: number) => {
    return itemCacheRef.current[id] ?? null;
  }, []);

  const setCachedItem = useCallback((id: number, item: any) => {
    itemCacheRef.current[id] = item;
  }, []);

  const clearItemCache = useCallback((id: number) => {
    delete itemCacheRef.current[id];
  }, []);

  // Pre-load caches on login
  useEffect(() => {
    if (!user?.token) {
      setAssignableUsers([]);
      setDepartments([]);
      itemCacheRef.current = {};
      return;
    }
    loadAssignableUsers();
    loadDepartments();
  }, [user?.token]);

  // ── Socket realtime ──────────────────────────────────────
  // We listen to SocketProvider's events via a global event bus pattern.
  // Socket events expected from backend:
  //   "work:created"   → invalidate list
  //   "work:updated"   → clear item cache + invalidate list
  //   "work:deleted"   → clear item cache + invalidate list
  //   "work:action"    → clear item cache + invalidate list
  //
  // Implementation: backend emits via socket to role/dept/user rooms.
  // We hook into the SocketProvider's socket instance via a shared ref.
  // Since SocketProvider doesn't expose a ref, we use a document-level
  // custom event bridge that SocketProvider fires.
  useEffect(() => {
    const handler = (e: any) => {
      const { event, data } = e.detail ?? {};
      if (!event?.startsWith("work:")) return;
      if (data?.id) clearItemCache(data.id);
      invalidateList();
    };
    // @ts-ignore — custom event
    globalThis.__workEventBus?.addEventListener?.("socket", handler);
    return () => {
      // @ts-ignore
      globalThis.__workEventBus?.removeEventListener?.("socket", handler);
    };
  }, [invalidateList, clearItemCache]);

  const value = useMemo<WorkContextValue>(() => ({
    refreshKey, invalidateList,
    assignableUsers, loadAssignableUsers,
    departments, loadDepartments,
    getCachedItem, setCachedItem, clearItemCache,
  }), [
    refreshKey, assignableUsers, departments,
    invalidateList, loadAssignableUsers, loadDepartments,
    getCachedItem, setCachedItem, clearItemCache,
  ]);

  return (
    <WorkContext.Provider value={value}>
      {children}
    </WorkContext.Provider>
  );
}
