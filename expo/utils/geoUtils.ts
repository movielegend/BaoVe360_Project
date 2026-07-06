/**
 * Shared geographic utilities for GPS-based geofencing.
 * Single source of truth for the Haversine formula used in both
 * GpsProvider (spoofing velocity check) and useGeofencing (distance/radius).
 */

/**
 * Haversine great-circle distance in metres.
 * Both client-side GPS modules import this instead of defining their own copy.
 */
export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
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
