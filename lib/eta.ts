/**
 * Feature 5 — road distance + ETA.
 * OpenRouteService (free key, no card, ~2,000 req/day) via the
 * /api/eta server route (key in ORS_API_KEY env, never exposed);
 * otherwise a clearly-labelled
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

  let eta: Eta;
  try {
    const res = await fetch("/api/eta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ riderLat, riderLng, custLat, custLng }),
    });
    if (!res.ok) throw new Error(`eta ${res.status}`);
    const data = (await res.json()) as {
      distanceKm: number;
      durationMin: number;
      route: [number, number][] | null;
    };
    eta = {
      distanceKm: data.distanceKm,
      durationMin: data.durationMin,
      source: "road",
      route: data.route,
      fetchedAt: Date.now(),
    };
  } catch {
    eta = estimate(riderLat, riderLng, custLat, custLng);
  }

  cache.set(cacheKey, { key: cacheKey, eta, riderLat, riderLng });
  return eta;
}
