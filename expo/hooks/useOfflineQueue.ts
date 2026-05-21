import { useState, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { API } from "@/constants/api";
import { useAuth } from "@/providers/AuthProvider";

export interface OfflineCheckIn {
  id: string;
  type: "checkin" | "checkout";
  timestamp: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  photoUri: string;
  shiftId?: number | null;
  targetId: number | string;
  targetName: string;
  synced: boolean;
}

const STORAGE_KEY = "@offline_queue";

export function useOfflineQueue() {
  const [queue, setQueue] = useState<OfflineCheckIn[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    loadQueue();
  }, []);

  const loadQueue = async () => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (stored) {
        setQueue(JSON.parse(stored));
      }
    } catch (e) {
      console.error("Failed to load offline queue", e);
    }
  };

  const addToQueue = useCallback(async (item: Omit<OfflineCheckIn, "id" | "synced">) => {
    const newItem: OfflineCheckIn = {
      ...item,
      id: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
      synced: false,
    };
    const updated = [...queue, newItem];
    setQueue(updated);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    return newItem;
  }, [queue]);

  const syncQueue = useCallback(async () => {
    if (queue.length === 0 || isSyncing || !user?.token) return;
    setIsSyncing(true);
    try {
      const unsynced = queue.filter(item => !item.synced);
      if (unsynced.length === 0) {
        setIsSyncing(false);
        return;
      }

      const items = await Promise.all(
        unsynced.map(async (item) => {
          const uri = item.photoUri?.trim?.() ?? "";
          if (uri.startsWith("data:image/")) return item;
          if (!uri.startsWith("file://")) return item;
          try {
            const base64 = await FileSystem.readAsStringAsync(uri, { encoding: "base64" as any });
            const lower = uri.toLowerCase();
            const mime = lower.endsWith(".png") ? "image/png" : "image/jpeg";
            return { ...item, photoUri: `data:${mime};base64,${base64}` };
          } catch {
            return { ...item, photoUri: "" };
          }
        })
      );

      const response = await fetch(API.CHECK_IN.OFFLINE_SYNC, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user.token}`,
        },
        body: JSON.stringify({ items }),
      });

      if (response.ok) {
        const updated = queue.map(item => ({ ...item, synced: true }));
        setQueue(updated);
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      }
    } catch (e) {
      console.error("Sync failed", e);
    } finally {
      setIsSyncing(false);
    }
  }, [queue, isSyncing, user?.token]);

  const clearSynced = useCallback(async () => {
    const unsynced = queue.filter((item) => !item.synced);
    setQueue(unsynced);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(unsynced));
  }, [queue]);

  return { queue, isSyncing, addToQueue, syncQueue, clearSynced, pendingCount: queue.filter((i) => !i.synced).length };
}
