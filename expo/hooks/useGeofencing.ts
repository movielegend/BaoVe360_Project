import { useState, useEffect, useCallback, useRef } from "react";
import * as Location from "expo-location";

export interface TargetLocation {
  lat: number;
  lng: number;
  radius: number;
}

function getDistanceFromLatLonInMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function useGeofencing(target: TargetLocation) {
  const [currentLocation, setCurrentLocation] = useState<Location.LocationObjectCoords | null>(null);
  const [distance, setDistance] = useState<number | null>(null);
  const [isInside, setIsInside] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasCheckedInitial, setHasCheckedInitial] = useState(false);
  const lastLocationRef = useRef<{ lat: number; lng: number; timestamp: number } | null>(null);
  const suspiciousFlagsRef = useRef<string[]>([]);

  const checkLocation = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    suspiciousFlagsRef.current = [];
    
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setError("Vui lòng cấp quyền truy cập vị trí để chấm công.");
        setIsLoading(false);
        return;
      }

      // Lấy vị trí với độ chính xác cao nhất
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
        timeInterval: 1000,
        distanceInterval: 1,
      });

      const coords = loc.coords;
      const now = Date.now();

      // ========================================
      // 1. Kiểm tra độ chính xác của GPS
      // ========================================
      if (!coords.accuracy || coords.accuracy > 50) {
        suspiciousFlagsRef.current.push("Độ chính xác GPS quá thấp (< 50m)");
      }

      // ========================================
      // 2. Kiểm tra tốc độ di chuyển bất thường
      // ========================================
      if (lastLocationRef.current) {
        const timeDiff = (now - lastLocationRef.current.timestamp) / 1000;
        const distDiff = getDistanceFromLatLonInMeters(
          lastLocationRef.current.lat,
          lastLocationRef.current.lng,
          coords.latitude,
          coords.longitude
        );
        
        if (timeDiff > 0) {
          const speedMps = distDiff / timeDiff; // m/s
          const speedKmh = speedMps * 3.6; // km/h
          
          // Nếu tốc độ > 150 km/h -> rất có thể fake GPS
          if (speedKmh > 150) {
            suspiciousFlagsRef.current.push(`Tốc độ di chuyển bất thường (${Math.round(speedKmh)} km/h)`);
          }
        }
      }

      // ========================================
      // 3. Kiểm tra nếu vị trí trùng khớp hoàn toàn với mục tiêu (thường là fake)
      // ========================================
      const latDiff = Math.abs(coords.latitude - target.lat);
      const lngDiff = Math.abs(coords.longitude - target.lng);
      if (latDiff < 0.000001 && lngDiff < 0.000001) {
        suspiciousFlagsRef.current.push("Vị trí trùng khớp hoàn toàn với mục tiêu");
      }

      // ========================================
      // 4. Kiểm tra nếu vị trí không thay đổi trong nhiều lần lấy (thường là fake)
      // ========================================
      if (lastLocationRef.current) {
        const staticDist = getDistanceFromLatLonInMeters(
          lastLocationRef.current.lat,
          lastLocationRef.current.lng,
          coords.latitude,
          coords.longitude
        );
        if (staticDist < 0.1 && (now - lastLocationRef.current.timestamp) > 5000) {
          suspiciousFlagsRef.current.push("Vị trí không thay đổi trong thời gian dài");
        }
      }

      // ========================================
      // 5. Kiểm tra gói tin vị trí có chứa speed và heading hay không (fake GPS thường thiếu)
      // ========================================
      if (coords.speed === null || coords.speed === undefined) {
        suspiciousFlagsRef.current.push("Không có thông tin tốc độ");
      }
      if (coords.heading === null || coords.heading === undefined) {
        suspiciousFlagsRef.current.push("Không có thông tin hướng di chuyển");
      }

      // ========================================
      // Nếu có nhiều cờ đáng ngờ -> báo lỗi
      // ========================================
      if (suspiciousFlagsRef.current.length >= 2) {
        setError(`Phát hiện vị trí bất thường: ${suspiciousFlagsRef.current.join(", ")}. Vui lòng tắt ứng dụng giả mạo vị trí và thử lại.`);
        setIsLoading(false);
        return;
      }

      // Lưu vị trí hiện tại để so sánh lần sau
      lastLocationRef.current = {
        lat: coords.latitude,
        lng: coords.longitude,
        timestamp: now,
      };

      const dist = getDistanceFromLatLonInMeters(
        coords.latitude,
        coords.longitude,
        target.lat,
        target.lng
      );

      setCurrentLocation(coords);
      setDistance(Math.round(dist));
      setIsInside(dist <= target.radius);
    } catch (e) {
      setError("Không thể lấy vị trí. Vui lòng thử lại.");
    } finally {
      setIsLoading(false);
    }
  }, [target.lat, target.lng, target.radius]);

  useEffect(() => {
    if (!hasCheckedInitial) {
      checkLocation();
      setHasCheckedInitial(true);
    }
  }, [hasCheckedInitial, checkLocation]);

  return { currentLocation, distance, isInside, isLoading, error, checkLocation };
}
