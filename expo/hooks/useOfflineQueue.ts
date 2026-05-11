import { useState, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface OfflineCheckIn {
  id: string;
  type: "checkin" | "checkout";
  timestamp: string;
  lat: number;
  lng: number;
  photoUri: string;
  targetId: string;
  targetName: string;
  synced: boolean;
}

const STORAGE_KEY = "@offline_queue";

export function useOfflineQueue() {
  const [queue, setQueue] = useState<OfflineCheckIn[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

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
    if (queue.length === 0 || isSyncing) return;
    setIsSyncing(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const updated = queue.map((item) => ({ ...item, synced: true }));
      setQueue(updated);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error("Sync failed", e);
    } finally {
      setIsSyncing(false);
    }
  }, [queue, isSyncing]);

  const clearSynced = useCallback(async () => {
    const unsynced = queue.filter((item) => !item.synced);
    setQueue(unsynced);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(unsynced));
  }, [queue]);

  return { queue, isSyncing, addToQueue, syncQueue, clearSynced, pendingCount: queue.filter((i) => !i.synced).length };
}
