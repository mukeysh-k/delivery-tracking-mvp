/** Straight-line distance in km (road distance/ETA is Feature 5). */
export function distanceKm(
  aLat: number, aLng: number, bLat: number, bLng: number,
): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

/** Compass bearing in degrees from A to B (0 = north). */
export function bearingDeg(aLat:number,aLng:number,bLat:number,bLng:number):number{
  const toRad=(d:number)=>(d*Math.PI)/180;
  const y=Math.sin(toRad(bLng-aLng))*Math.cos(toRad(bLat));
  const x=Math.cos(toRad(aLat))*Math.sin(toRad(bLat))-Math.sin(toRad(aLat))*Math.cos(toRad(bLat))*Math.cos(toRad(bLng-aLng));
  return ((Math.atan2(y,x)*180)/Math.PI+360)%360;
}

/**
 * Smooth a raw GPS point against the previous accepted point.
 * Ignores wild jumps and blends by accuracy so the pin glides
 * instead of jittering. Returns null to reject the point.
 */
export function smoothGpsPoint(
  prev: { lat: number; lng: number } | null,
  next: { lat: number; lng: number },
  accuracyM: number,
): { lat: number; lng: number } | null {
  if (!prev) return next;
  const movedM = distanceKm(prev.lat, prev.lng, next.lat, next.lng) * 1000;
  // Reject impossible jumps (>300 m in one update) unless accuracy is terrible.
  if (movedM > 300 && accuracyM < 100) return null;
  // Standing still: tiny movements are GPS noise, keep pin steady.
  if (movedM < Math.max(8, accuracyM * 0.4)) return prev;
  // Blend: trust good fixes more.
  const w = accuracyM <= 15 ? 0.75 : accuracyM <= 35 ? 0.55 : 0.35;
  return {
    lat: prev.lat + (next.lat - prev.lat) * w,
    lng: prev.lng + (next.lng - prev.lng) * w,
  };
}
