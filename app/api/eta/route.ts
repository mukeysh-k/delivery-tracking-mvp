import { NextResponse } from "next/server";

/**
 * Feature 5 server route: OpenRouteService road distance/ETA.
 * Key stays server-side in ORS_API_KEY (Vercel env, never exposed).
 * Returns { distanceKm, durationMin, route } or 503 when no key / ORS fails,
 * so the client falls back to its estimate.
 */
export async function POST(request: Request) {
  const apiKey = process.env.ORS_API_KEY ?? process.env.NEXT_PUBLIC_ORS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "no-key" }, { status: 503 });
  }
  let body: {
    riderLat?: number;
    riderLng?: number;
    custLat?: number;
    custLng?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad-json" }, { status: 400 });
  }
  const { riderLat, riderLng, custLat, custLng } = body;
  const valid = [riderLat, riderLng, custLat, custLng].every(
    (n) => typeof n === "number" && Number.isFinite(n),
  );
  if (!valid) {
    return NextResponse.json({ error: "bad-coords" }, { status: 400 });
  }

  try {
    const res = await fetch(
      "https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson",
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
    if (!res.ok) {
      return NextResponse.json({ error: `ors-${res.status}` }, { status: 503 });
    }
    const data = (await res.json()) as {
      features?: {
        properties?: { summary?: { distance?: number; duration?: number } };
        geometry?: { coordinates?: [number, number][] };
      }[];
    };
    const feature = data.features?.[0];
    const summary = feature?.properties?.summary;
    if (!summary?.distance || !summary?.duration) {
      return NextResponse.json({ error: "ors-empty" }, { status: 503 });
    }
    return NextResponse.json({
      distanceKm: summary.distance / 1000,
      durationMin: Math.max(1, Math.round(summary.duration / 60)),
      route: (feature?.geometry?.coordinates ?? []).map(
        ([lng, lat]) => [lat, lng] as [number, number],
      ),
    });
  } catch {
    return NextResponse.json({ error: "ors-fetch-failed" }, { status: 503 });
  }
}
