/**
 * Tracking & Geo Utilities for Marketing Field Duty
 * - Haversine distance calculation
 * - Speed computation & outlier detection (max 120 km/h)
 * - Accuracy filtering (<= 100m)
 * - Stationary stop detection (>= 5 min within 100m)
 */

export interface GeoPoint {
  lat: number;
  lng: number;
  recordedAt: Date;
  accuracyM?: number | null;
  isOutlier?: boolean;
}

export interface StationaryStop {
  arrivalAt: string;
  departureAt: string;
  durationMinutes: number;
  lat: number;
  lng: number;
  pointCount: number;
}

export interface RouteSummaryMetrics {
  totalDistanceKm: number;
  stationaryStopsCount: number;
  stationaryMinutes: number;
  validPointsCount: number;
  outlierPointsCount: number;
  stops: StationaryStop[];
}

/**
 * Calculates Haversine distance between two coordinates in meters.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Computes speed in km/h between two timestamped points.
 */
export function computeSpeedKmh(
  p1: { lat: number; lng: number; recordedAt: Date },
  p2: { lat: number; lng: number; recordedAt: Date }
): number {
  const distMeters = haversineDistanceMeters(p1.lat, p1.lng, p2.lat, p2.lng);
  const dtSeconds = Math.abs(p2.recordedAt.getTime() - p1.recordedAt.getTime()) / 1000;
  if (dtSeconds < 1) return 0;
  const speedMps = distMeters / dtSeconds;
  return speedMps * 3.6; // convert m/s to km/h
}

/**
 * Evaluates whether a point is a speed outlier compared to the preceding point.
 */
export function isSpeedOutlier(
  previousPoint: { lat: number; lng: number; recordedAt: Date } | null,
  currentPoint: { lat: number; lng: number; recordedAt: Date },
  maxSpeedKmh = 120
): boolean {
  if (!previousPoint) return false;
  const speed = computeSpeedKmh(previousPoint, currentPoint);
  return speed > maxSpeedKmh;
}

/**
 * Computes comprehensive route metrics:
 * - Total distance (km)
 * - Stationary stops (stops >= 5 mins within 100m radius)
 */
export function computeRouteMetrics(
  points: GeoPoint[],
  options: {
    maxAccuracyM?: number;
    stopRadiusMeters?: number;
    minStopDurationMinutes?: number;
  } = {}
): RouteSummaryMetrics {
  const maxAccuracyM = options.maxAccuracyM ?? 100;
  const stopRadiusMeters = options.stopRadiusMeters ?? 100;
  const minStopDurationMinutes = options.minStopDurationMinutes ?? 5;

  let totalDistanceMeters = 0;
  let outlierCount = 0;

  // Filter valid points for distance & stop detection
  const validPoints: GeoPoint[] = [];

  for (const p of points) {
    if (p.isOutlier) {
      outlierCount++;
      continue;
    }
    if (p.accuracyM != null && p.accuracyM > maxAccuracyM) {
      continue;
    }
    validPoints.push(p);
  }

  // Sort chronologically
  validPoints.sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());

  // Compute pairwise distance
  for (let i = 1; i < validPoints.length; i++) {
    const prev = validPoints[i - 1];
    const curr = validPoints[i];
    const d = haversineDistanceMeters(prev.lat, prev.lng, curr.lat, curr.lng);
    totalDistanceMeters += d;
  }

  // Detect stationary stops
  const stops: StationaryStop[] = [];
  let stopCluster: GeoPoint[] = [];

  for (let i = 0; i < validPoints.length; i++) {
    const pt = validPoints[i];
    if (stopCluster.length === 0) {
      stopCluster.push(pt);
      continue;
    }

    const anchor = stopCluster[0];
    const distFromAnchor = haversineDistanceMeters(anchor.lat, anchor.lng, pt.lat, pt.lng);

    if (distFromAnchor <= stopRadiusMeters) {
      stopCluster.push(pt);
    } else {
      // Cluster broke, evaluate if previous cluster was a stationary stop
      if (stopCluster.length > 1) {
        const first = stopCluster[0];
        const last = stopCluster[stopCluster.length - 1];
        const durationMins = (last.recordedAt.getTime() - first.recordedAt.getTime()) / (1000 * 60);

        if (durationMins >= minStopDurationMinutes) {
          const avgLat = stopCluster.reduce((sum, p) => sum + p.lat, 0) / stopCluster.length;
          const avgLng = stopCluster.reduce((sum, p) => sum + p.lng, 0) / stopCluster.length;
          stops.push({
            arrivalAt: first.recordedAt.toISOString(),
            departureAt: last.recordedAt.toISOString(),
            durationMinutes: Math.round(durationMins * 10) / 10,
            lat: Math.round(avgLat * 1e6) / 1e6,
            lng: Math.round(avgLng * 1e6) / 1e6,
            pointCount: stopCluster.length,
          });
        }
      }
      stopCluster = [pt];
    }
  }

  // Check last cluster
  if (stopCluster.length > 1) {
    const first = stopCluster[0];
    const last = stopCluster[stopCluster.length - 1];
    const durationMins = (last.recordedAt.getTime() - first.recordedAt.getTime()) / (1000 * 60);

    if (durationMins >= minStopDurationMinutes) {
      const avgLat = stopCluster.reduce((sum, p) => sum + p.lat, 0) / stopCluster.length;
      const avgLng = stopCluster.reduce((sum, p) => sum + p.lng, 0) / stopCluster.length;
      stops.push({
        arrivalAt: first.recordedAt.toISOString(),
        departureAt: last.recordedAt.toISOString(),
        durationMinutes: Math.round(durationMins * 10) / 10,
        lat: Math.round(avgLat * 1e6) / 1e6,
        lng: Math.round(avgLng * 1e6) / 1e6,
        pointCount: stopCluster.length,
      });
    }
  }

  const totalStationaryMinutes = stops.reduce((sum, s) => sum + s.durationMinutes, 0);

  return {
    totalDistanceKm: Math.round((totalDistanceMeters / 1000) * 100) / 100,
    stationaryStopsCount: stops.length,
    stationaryMinutes: Math.round(totalStationaryMinutes),
    validPointsCount: validPoints.length,
    outlierPointsCount: outlierCount,
    stops,
  };
}
