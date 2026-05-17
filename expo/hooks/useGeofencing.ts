import { useState, useEffect, useCallback } from "react";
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

  const checkLocation = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setError("Vui lòng cấp quyền truy cập vị trí để chấm công.");
        setIsLoading(false);
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const dist = getDistanceFromLatLonInMeters(
        loc.coords.latitude,
        loc.coords.longitude,
        target.lat,
        target.lng
      );

      setCurrentLocation(loc.coords);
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
