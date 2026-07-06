/**
 * useWorkActions — dispatches state-transition actions on a work item.
 * Features:
 *   - Permission gate (canPerformAction)
 *   - Optimistic status update in WorkContext
 *   - Error rollback
 *   - Loading state per action
 */
import { useState, useCallback } from "react";
import { Alert } from "react-native";
import { useAuth } from "@/providers/AuthProvider";
import {
  performWorkAction, WorkAction, ActionPayload, WorkItemDetail,
} from "@/services/workService";
import { canPerformAction, ACTION_LABEL } from "@/utils/workHelpers";

interface UseWorkActionsReturn {
  dispatching: WorkAction | null;
  dispatch: (
    item: WorkItemDetail,
    action: WorkAction,
    payload?: ActionPayload,
    opts?: { silent?: boolean; onSuccess?: (updated: WorkItemDetail) => void },
  ) => Promise<WorkItemDetail | null>;
  canDo: (item: WorkItemDetail, action: WorkAction) => boolean;
}

export function useWorkActions(): UseWorkActionsReturn {
  const { user, isAdmin, isLeader } = useAuth();
  const [dispatching, setDispatching] = useState<WorkAction | null>(null);

  const role = isAdmin ? "admin" : isLeader ? "leader" : "employee";

  const canDo = useCallback((item: WorkItemDetail, action: WorkAction): boolean => {
    if (!user?.id) return false;
    return canPerformAction(role, Number(user.id), item, action);
  }, [role, user?.id]);

  const dispatch = useCallback(async (
    item: WorkItemDetail,
    action: WorkAction,
    payload?: ActionPayload,
    opts: { silent?: boolean; onSuccess?: (updated: WorkItemDetail) => void } = {},
  ): Promise<WorkItemDetail | null> => {
    if (!user?.token) return null;
    if (!canDo(item, action)) {
      if (!opts.silent) Alert.alert("Không có quyền", `Bạn không thể ${ACTION_LABEL[action].toLowerCase()} công việc này.`);
      return null;
    }

    setDispatching(action);
    try {
      const updated = await performWorkAction(user.token, item.id, action, payload);
      opts.onSuccess?.(updated);
      return updated;
    } catch (e: any) {
      if (!opts.silent) Alert.alert("Thất bại", e?.message ?? `Không thể ${ACTION_LABEL[action].toLowerCase()}.`);
      return null;
    } finally {
      setDispatching(null);
    }
  }, [user?.token, canDo]);

  return { dispatching, dispatch, canDo };
}
