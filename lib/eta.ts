/**
 * Feature 5 — road distance + ETA.
 * OpenRouteService (free key, no card, ~2,000 req/day) when
 * NEXT_PUBLIC_ORS_API_KEY is set; otherwise a clearly-labelled
 * straight-line estimate so the page never breaks.
 * Calls are throttled: at most every 2 minutes or after ~500 m movement.
 */
import { distanceKm } from "@/lib/geo";

export interface Eta {
  distanceKm: number;
  durationMin: number;
  /** road = OpenRouteService route; estimate = straight-line fallback */
  source: "road" | "estimate";
  /** Route polyline [lat,lng][] when road routing succeeded. */
  route: [number, number][] | null;
  fetchedAt: number;
}

interface CacheEntry {
  key: string;
  eta: Eta;
  riderLat: number;
  riderLng: number;
}

const cache = new Map<string, CacheEntry>();
const MIN_INTERVAL_MS = 120_000;
const MIN_MOVE_KM = 0.5;
const AVG_SPEED_KMH = 22; // local delivery average incl. signals

function estimate(riderLat: number, riderLng: number, custLat: number, custLng: number): Eta {
  // Road distance is typically ~1.3x straight-line in town.
  const roadKm = distanceKm(riderLat, riderLng, custLat, custLng) * 1.3;
  return {
    distanceKm: roadKm,
    durationMin: Math.max(1, Math.round((roadKm / AVG_SPEED_KMH) * 60)),
    source: "estimate",
    route: null,
    fetchedAt: Date.now(),
  };
}

export async function fetchEta(
  cacheKey: string,
  riderLat: number,
  riderLng: number,
  custLat: number,
  custLng: number,
): Promise<Eta> {
  const hit = cache.get(cacheKey);
  if (hit) {
    const age = Date.now() - hit.eta.fetchedAt;
    const moved = distanceKm(hit.riderLat, hit.riderLng, riderLat, riderLng);
    if (age < MIN_INTERVAL_MS && moved < MIN_MOVE_KM) {
      // Count ETA down locally between routing calls.
      const elapsedMin = age / 60_000;
      return {
        ...hit.eta,
        durationMin: Math.max(1, Math.round(hit.eta.durationMin - elapsedMin)),
      };
    }
  }

  const apiKey = process.env.NEXT_PUBLIC_ORS_API_KEY;
  let eta: Eta;
  if (!apiKey) {
    eta = estimate(riderLat, riderLng, custLat, custLng);
  } else {
    try {
      const res = await fetch(
        "https://api.openrouteservice.org/v2/directions/driving-car/geojson",
        {
          method: "POST",
          headers: {
            Authorization: apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            coordinates: [
              [riderLng, riderLat],
              [custLng, custLat],
            ],
          }),
        },
      );
      if (!res.ok) throw new Error(`ORS ${res.status}`);
      const data = (await res.json()) as {
        features?: {
          properties?: { summary?: { distance?: number; duration?: number } };
          geometry?: { coordinates?: [number, number][] };
        }[];
      };
      const feature = data.features?.[0];
      const summary = feature?.properties?.summary;
      if (!summary?.distance || !summary?.duration) throw new Error("ORS empty");
      eta = {
        distanceKm: summary.distance / 1000,
        durationMin: Math.max(1, Math.round(summary.duration / 60)),
        source: "road",
        route: (feature?.geometry?.coordinates ?? []).map(
          ([lng, lat]) => [lat, lng] as [number, number],
        ),
        fetchedAt: Date.now(),
      };
    } catch {
      eta = estimate(riderLat, riderLng, custLat, custLng);
    }
  }

  cache.set(cacheKey, { key: cacheKey, eta, riderLat, riderLng });
  return eta;
}
