import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGps } from "./useGps";

export interface TargetLocation {
  lat: number;
  lng: number;
  radius: number;
}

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

/**
 * Geofencing hook backed by the shared GPS cache (GpsProvider).
 *
 * No longer calls getCurrentPositionAsync on its own — GPS is kept warm by
 * the background watcher started at login.  Call refreshIfStale() / forceRefresh()
 * from GpsProvider to control precision when needed.
 */
export function useGeofencing(target: TargetLocation) {
  const {
    location,
    status,
    statusText,
    accuracyText,
    suspiciousFlags,
    isRefreshing,
    refreshIfStale,
    forceRefresh,
  } = useGps();

  // Target-specific suspicious flag: exact coordinate match (common with fake-GPS apps).
  const [targetMatchFlag, setTargetMatchFlag] = useState<string | null>(null);
  useEffect(() => {
    if (!location) { setTargetMatchFlag(null); return; }
    const latDiff = Math.abs(location.latitude - target.lat);
    const lngDiff = Math.abs(location.longitude - target.lng);
    setTargetMatchFlag(
      latDiff < 0.000001 && lngDiff < 0.000001
        ? "Vị trí trùng khớp hoàn toàn với mục tiêu"
        : null
    );
  }, [location, target.lat, target.lng]);

  const allFlags = useMemo(
    () => (targetMatchFlag ? [...suspiciousFlags, targetMatchFlag] : suspiciousFlags),
    [suspiciousFlags, targetMatchFlag]
  );

  // Compute distance and geofence membership.
  const distance = useMemo(() => {
    if (!location) return null;
    return Math.round(haversineM(location.latitude, location.longitude, target.lat, target.lng));
  }, [location, target.lat, target.lng]);

  const isInside = distance !== null && distance <= target.radius;

  // Anti-spoofing: 2+ flags = error.
  const spoofError =
    allFlags.length >= 2
      ? `Phát hiện vị trí bất thường: ${allFlags.join(", ")}. Vui lòng tắt ứng dụng giả mạo vị trí và thử lại.`
      : null;

  const error =
    status === "error"
      ? "Vui lòng cấp quyền truy cập vị trí để chấm công."
      : spoofError;

  // checkLocation: refresh if stale, then re-derive from new cache.
  const checkLocation = useCallback(async () => {
    await refreshIfStale();
  }, [refreshIfStale]);

  // isLoading is true only during the very first fix (watcher not yet fired once).
  const isLoading = status === "init" || (isRefreshing && !location);

  console.info("[GEO]", JSON.stringify({
    status,
    accuracy: location?.accuracy?.toFixed(1) ?? "?",
    distance,
    isInside,
    age: location ? Date.now() - location.timestamp : -1,
    flags: allFlags,
  }));

  return {
    /** Latest GPS fix (compatible with Location.LocationObjectCoords latitude/longitude fields). */
    currentLocation: location,
    distance,
    isInside,
    isLoading,
    error,
    /** Refresh GPS if stale; no-op if cache is fresh. */
    checkLocation,
    /** Unconditionally fetch a fresh High-accuracy fix. */
    forceRefresh,
    // Expose for UI
    gpsStatus: status,
    gpsStatusText: statusText,
    gpsAccuracyText: accuracyText,
  };
}
