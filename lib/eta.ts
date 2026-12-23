/**
 * Feature 5 — road distance + ETA.
 * OpenRouteService (free key, no card, ~2,000 req/day) via the
 * /api/eta server route (key in ORS_API_KEY env, never exposed);
 * otherwise a clearly-labelled
 * straight-line estimate so the page never breaks.
 * Calls are throttled: route is trimmed locally as rider moves; refetch at most every 2 minutes or when off-route.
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
const OFF_ROUTE_KM = 0.08;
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


/** Trim travelled part of route; return remaining route + km, or null if off-route. */
function trimRoute(route:[number,number][], lat:number, lng:number){
  let best=0, bestD=Infinity;
  route.forEach(([la,ln],i)=>{const d=distanceKm(lat,lng,la,ln); if(d<bestD){bestD=d;best=i;}});
  if(bestD>OFF_ROUTE_KM) return null;
  const rest=route.slice(best);
  let km=bestD;
  for(let i=1;i<rest.length;i++) km+=distanceKm(rest[i-1][0],rest[i-1][1],rest[i][0],rest[i][1]);
  return {route:[[lat,lng],...rest] as [number,number][], km};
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
    if (age < MIN_INTERVAL_MS) {
      // Trim the existing route locally instead of calling routing again:
      // stable green line, almost no quota use. Off-route -> refetch below.
      if (hit.eta.route && hit.eta.route.length > 1) {
        const trimmed = trimRoute(hit.eta.route, riderLat, riderLng);
        if (trimmed) {
          return {
            ...hit.eta,
            route: trimmed.route,
            distanceKm: trimmed.km,
            durationMin: Math.max(1, Math.round((trimmed.km / AVG_SPEED_KMH) * 60)),
          };
        }
        if (age < 15_000) return hit.eta; // avoid refetch storms
      } else {
        const elapsedMin = age / 60_000;
        return {
          ...hit.eta,
          durationMin: Math.max(1, Math.round(hit.eta.durationMin - elapsedMin)),
        };
      }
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
