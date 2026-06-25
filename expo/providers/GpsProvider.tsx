import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as Location from "expo-location";
import { useAuth } from "./AuthProvider";

// ── Tuning constants ─────────────────────────────────────────────────────────
const GPS_CACHE_MAX_AGE_MS = 20_000;   // cache older than 20 s = stale
const GPS_MAX_ACCURACY_M   = 15;       // ≤ 15 m = READY
const GPS_WEAK_ACCURACY_M  = 30;       // > 30 m = WEAK
const GPS_SPOOFING_SPEED_KMH = 150;   // velocity anomaly threshold
const GPS_WATCH_TIME_MS    = 10_000;   // minimum update interval when stationary
const GPS_WATCH_DISTANCE_M = 5;        // update after 5 m movement

// ── Types ────────────────────────────────────────────────────────────────────
export interface GpsLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  altitude: number | null;
  timestamp: number; // Date.now() at time of fix
}

export type GpsStatus = "init" | "ready" | "stale" | "weak" | "error";

export interface GpsContextValue {
  /** Latest cached GPS fix. Null until first fix arrives. */
  location: GpsLocation | null;
  status: GpsStatus;
  /** Human-readable status label for UI ("GPS sẵn sàng", "Đang cập nhật...", …) */
  statusText: string;
  /** Accuracy display string, e.g. "±8m". Null while no fix. */
  accuracyText: string | null;
  /** Anti-spoofing flags raised by the watcher. Empty when clean. */
  suspiciousFlags: string[];
  permissionGranted: boolean;
  isRefreshing: boolean;
  /**
   * Return the cached location if it is fresh (< 20 s old, accuracy ≤ 15 m).
   * Otherwise call getCurrentPositionAsync(High) to get a fresh fix,
   * update the cache, and return the new location.
   */
  refreshIfStale: () => Promise<GpsLocation | null>;
  /** Unconditionally call getCurrentPositionAsync(High) and update cache. */
  forceRefresh: () => Promise<GpsLocation | null>;
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Context ──────────────────────────────────────────────────────────────────
export const GpsContext = createContext<GpsContextValue | undefined>(undefined);

export function GpsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  // Only start GPS for non-admin employees (not for admin role).
  const shouldWatch = user !== null && user.role !== "admin";

  const [cache, setCache] = useState<GpsLocation | null>(null);
  const [permGranted, setPermGranted] = useState(false);
  const [suspiciousFlags, setSuspiciousFlags] = useState<string[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Refs so callbacks always see the latest values without stale closures.
  const cacheRef = useRef<GpsLocation | null>(null);
  const watcherRef = useRef<Location.LocationSubscription | null>(null);
  const prevLocRef = useRef<{ lat: number; lng: number; ts: number } | null>(null);
  const refreshingRef = useRef(false);

  useEffect(() => {
    cacheRef.current = cache;
  }, [cache]);

  // ── Permission ─────────────────────────────────────────────────────────────
  const requestPerm = useCallback(async (): Promise<boolean> => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    const granted = status === "granted";
    setPermGranted(granted);
    return granted;
  }, []);

  // ── Watcher callback ───────────────────────────────────────────────────────
  const onLocationUpdate = useCallback((loc: Location.LocationObject) => {
    const c = loc.coords;
    const ts = Date.now();
    const flags: string[] = [];

    // Velocity anomaly check
    if (prevLocRef.current) {
      const dtSec = (ts - prevLocRef.current.ts) / 1000;
      const distM = haversineM(prevLocRef.current.lat, prevLocRef.current.lng, c.latitude, c.longitude);
      if (dtSec > 0) {
        const speedKmh = (distM / dtSec) * 3.6;
        if (speedKmh > GPS_SPOOFING_SPEED_KMH) {
          flags.push(`Tốc độ bất thường (${Math.round(speedKmh)} km/h)`);
        }
      }
    }

    // Missing motion fields (fake GPS apps often omit these)
    if (c.speed === null || c.speed === undefined) flags.push("Thiếu tốc độ GPS");
    if (c.heading === null || c.heading === undefined) flags.push("Thiếu hướng GPS");

    prevLocRef.current = { lat: c.latitude, lng: c.longitude, ts };
    setSuspiciousFlags(flags);

    const fix: GpsLocation = {
      latitude: c.latitude,
      longitude: c.longitude,
      accuracy: c.accuracy ?? 999,
      speed: c.speed ?? null,
      heading: c.heading ?? null,
      altitude: c.altitude ?? null,
      timestamp: ts,
    };
    setCache(fix);
    cacheRef.current = fix;

    console.info("[GPS_WATCH]", JSON.stringify({
      lat: c.latitude.toFixed(6),
      lng: c.longitude.toFixed(6),
      accuracy: c.accuracy?.toFixed(1) ?? "?",
      age: 0,
      flags,
    }));
  }, []);

  // ── Watcher lifecycle ──────────────────────────────────────────────────────
  const startWatcher = useCallback(async () => {
    if (watcherRef.current) return; // already running

    const granted = permGranted || (await requestPerm());
    if (!granted) return;

    watcherRef.current = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: GPS_WATCH_TIME_MS,
        distanceInterval: GPS_WATCH_DISTANCE_M,
      },
      onLocationUpdate
    );
    console.info("[GPS_WATCH] started (Balanced, 10s/5m)");
  }, [permGranted, requestPerm, onLocationUpdate]);

  const stopWatcher = useCallback(() => {
    if (watcherRef.current) {
      watcherRef.current.remove();
      watcherRef.current = null;
      console.info("[GPS_WATCH] stopped");
    }
  }, []);

  useEffect(() => {
    if (shouldWatch) {
      startWatcher();
    } else {
      stopWatcher();
    }
    return () => {
      if (shouldWatch) stopWatcher();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldWatch]);

  // ── forceRefresh ───────────────────────────────────────────────────────────
  const forceRefresh = useCallback(async (): Promise<GpsLocation | null> => {
    if (refreshingRef.current) return cacheRef.current;

    const granted = permGranted || (await requestPerm());
    if (!granted) return null;

    refreshingRef.current = true;
    setIsRefreshing(true);
    const t0 = Date.now();

    try {
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const c = loc.coords;
      const ts = Date.now();
      const fix: GpsLocation = {
        latitude: c.latitude,
        longitude: c.longitude,
        accuracy: c.accuracy ?? 999,
        speed: c.speed ?? null,
        heading: c.heading ?? null,
        altitude: c.altitude ?? null,
        timestamp: ts,
      };
      setCache(fix);
      cacheRef.current = fix;
      console.info("[GPS_FORCE]", JSON.stringify({
        elapsed: Date.now() - t0,
        accuracy: c.accuracy?.toFixed(1) ?? "?",
      }));
      return fix;
    } catch (e) {
      console.warn("[GPS_FORCE] failed:", e);
      return cacheRef.current;
    } finally {
      refreshingRef.current = false;
      setIsRefreshing(false);
    }
  }, [permGranted, requestPerm]);

  // ── refreshIfStale ─────────────────────────────────────────────────────────
  const refreshIfStale = useCallback(async (): Promise<GpsLocation | null> => {
    const now = Date.now();
    const c = cacheRef.current;
    const isFresh =
      c !== null &&
      now - c.timestamp < GPS_CACHE_MAX_AGE_MS &&
      c.accuracy <= GPS_MAX_ACCURACY_M;

    if (isFresh) {
      console.info("[GPS_CACHE] hit", { age: now - c!.timestamp, accuracy: c!.accuracy });
      return c!;
    }

    console.info("[GPS_CACHE] miss — refreshing");
    return forceRefresh();
  }, [forceRefresh]);

  // ── Compute status ─────────────────────────────────────────────────────────
  const { status, statusText, accuracyText } = useMemo<{
    status: GpsStatus;
    statusText: string;
    accuracyText: string | null;
  }>(() => {
    const now = Date.now();
    const age = cache ? now - cache.timestamp : Infinity;
    const acc = cache?.accuracy ?? Infinity;
    const accStr = cache ? `±${Math.round(acc)}m` : null;

    if (!permGranted) return { status: "error", statusText: "Chưa cấp quyền GPS", accuracyText: null };
    if (!cache)       return { status: "init",  statusText: "GPS đang khởi động...", accuracyText: null };
    if (age > GPS_CACHE_MAX_AGE_MS || acc > GPS_MAX_ACCURACY_M)
      return { status: "stale", statusText: isRefreshing ? "GPS đang cập nhật..." : "GPS cần cập nhật", accuracyText: accStr };
    if (acc > GPS_WEAK_ACCURACY_M)
      return { status: "weak",  statusText: "GPS yếu", accuracyText: accStr };
    return { status: "ready", statusText: "GPS sẵn sàng", accuracyText: accStr };
  }, [cache, permGranted, isRefreshing]);

  const value = useMemo<GpsContextValue>(
    () => ({
      location: cache,
      status,
      statusText,
      accuracyText,
      suspiciousFlags,
      permissionGranted: permGranted,
      isRefreshing,
      refreshIfStale,
      forceRefresh,
    }),
    [cache, status, statusText, accuracyText, suspiciousFlags, permGranted, isRefreshing, refreshIfStale, forceRefresh]
  );

  return <GpsContext.Provider value={value}>{children}</GpsContext.Provider>;
}

export function useGpsContext(): GpsContextValue {
  const ctx = useContext(GpsContext);
  if (!ctx) throw new Error("useGpsContext must be used inside GpsProvider");
  return ctx;
}
