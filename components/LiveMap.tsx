"use client";

/**
 * Live tracking map (Feature 4) — OpenStreetMap + Leaflet, ₹0, no card
 * (decided 2026-12-18). Live movement comes from our rider GPS + Supabase;
 * this component only draws pins. Map loads once; markers move in place.
 */
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { RiderLiveState } from "@/components/ui";
import { fetchEta } from "@/lib/eta";
import { bearingDeg, distanceKm } from "@/lib/geo";

export interface MapPin {
  lat: number;
  lng: number;
}

export default function LiveMap({
  customerPin,
  riderPin,
  riderState,
  deliveryId,
  height = 320,
}: {
  customerPin: MapPin | null;
  riderPin: MapPin | null;
  riderState: RiderLiveState;
  deliveryId?: string;
  height?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<unknown>(null);
  const riderMarkerRef = useRef<unknown>(null);
  const customerMarkerRef = useRef<unknown>(null);
  const lineRef = useRef<unknown>(null);
  const trailRef = useRef<unknown>(null);
  const trailPointsRef = useRef<[number, number][]>([]);
  const headingRef = useRef<number | null>(null);
  const [route, setRoute] = useState<[number, number][] | null>(null);
  const leafletRef = useRef<unknown>(null);
  const animRef = useRef<number | null>(null);
  const [follow, setFollow] = useState(true);
  const followRef = useRef(follow);
  followRef.current = follow;
  const initial = useRef({ customerPin, riderPin });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;
      leafletRef.current = L;

      const { customerPin: c, riderPin: r } = initial.current;
      const center = r ?? c ?? { lat: 20.5937, lng: 78.9629 };
      const map = L.map(containerRef.current).setView(
        [center.lat, center.lng],
        r || c ? 15 : 5,
      );
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);
      mapRef.current = map;

      if (c && r) {
        map.fitBounds(
          L.latLngBounds([c.lat, c.lng], [r.lat, r.lng]),
          { padding: [40, 40], maxZoom: 16 },
        );
      }
    })();
    return () => {
      cancelled = true;
      if (animRef.current) cancelAnimationFrame(animRef.current);
      const map = mapRef.current as { remove?: () => void } | null;
      map?.remove?.();
      mapRef.current = null;
      riderMarkerRef.current = null;
      customerMarkerRef.current = null;
      lineRef.current = null;
    };
  }, []);

  // Road route rider -> customer (OpenRouteService via /api/eta,
  // throttled to ~1 call / 2 min or 500 m inside fetchEta).
  const rLat = riderPin?.lat; const rLng = riderPin?.lng;
  const cLat = customerPin?.lat; const cLng = customerPin?.lng;
  useEffect(() => {
    if (rLat == null || rLng == null || cLat == null || cLng == null) return;
    let cancelled = false;
    void fetchEta(deliveryId ?? "map", rLat, rLng, cLat, cLng).then((eta) => {
      if (!cancelled && eta.route && eta.route.length > 1) setRoute(eta.route);
    });
    return () => { cancelled = true; };
  }, [deliveryId, rLat, rLng, cLat, cLng]);

  // Sync markers + line whenever pins/state change (no map reload).
  useEffect(() => {
    const L = leafletRef.current as typeof import("leaflet") | null;
    const map = mapRef.current as import("leaflet").Map | null;
    if (!L || !map) {
      // Map still loading; retry shortly so first pins appear.
      const t = setTimeout(() => setFollow((f) => f), 300);
      return () => clearTimeout(t);
    }

    if (customerPin) {
      if (!customerMarkerRef.current) {
        customerMarkerRef.current = L.marker([customerPin.lat, customerPin.lng], {
          icon: L.divIcon({
            className: "live-marker",
            html: '<div class="live-pin customer-pin">🏠</div>',
            iconSize: [36, 36],
            iconAnchor: [18, 18],
          }),
        })
          .addTo(map)
          .bindTooltip("You", { permanent: false });
      } else {
        (customerMarkerRef.current as import("leaflet").Marker).setLatLng([
          customerPin.lat,
          customerPin.lng,
        ]);
      }
    }

    if (riderPin) {
      const paused = riderState === "paused" || riderState === "stopped";
      const lastTrail = trailPointsRef.current[trailPointsRef.current.length - 1];
      if (lastTrail && distanceKm(lastTrail[0], lastTrail[1], riderPin.lat, riderPin.lng) > 0.02) {
        headingRef.current = bearingDeg(lastTrail[0], lastTrail[1], riderPin.lat, riderPin.lng);
      }
      const arrow = headingRef.current != null && !paused
        ? `<span class="heading-arrow" style="transform:rotate(${headingRef.current}deg)">▲</span>` : "";
      const icon = L.divIcon({
        className: "live-marker",
        html: `<div class="live-pin rider-pin${paused ? " paused" : " live"}">${arrow}🛵</div>`,
        iconSize: [40, 40],
        iconAnchor: [20, 20],
      });
      if (!riderMarkerRef.current) {
        riderMarkerRef.current = L.marker([riderPin.lat, riderPin.lng], { icon })
          .addTo(map)
          .bindTooltip(paused ? "Rider (paused)" : "Rider");
        if (!customerPin) map.setView([riderPin.lat, riderPin.lng], 15);
      } else {
        const marker = riderMarkerRef.current as import("leaflet").Marker;
        marker.setIcon(icon);
        // Smooth glide from current position to the new GPS point.
        const from = marker.getLatLng();
        const to = L.latLng(riderPin.lat, riderPin.lng);
        if (animRef.current) cancelAnimationFrame(animRef.current);
        const start = performance.now();
        const step = (now: number) => {
          const raw = Math.min(1, (now - start) / 3500);
          const t = 1 - (1 - raw) * (1 - raw);
          marker.setLatLng([
            from.lat + (to.lat - from.lat) * t,
            from.lng + (to.lng - from.lng) * t,
          ]);
          if (raw < 1) animRef.current = requestAnimationFrame(step);
        };
        animRef.current = requestAnimationFrame(step);
        if (followRef.current) {
          const b = map.getBounds();
          const latPad = (b.getNorth() - b.getSouth()) * 0.25;
          const lngPad = (b.getEast() - b.getWest()) * 0.25;
          if (
            to.lat > b.getNorth() - latPad || to.lat < b.getSouth() + latPad ||
            to.lng > b.getEast() - lngPad || to.lng < b.getWest() + lngPad
          ) {
            map.panTo(to, { animate: true, duration: 1 });
          }
        }
      }
    }

    // Trail of where the rider has been this session (shows movement).
    if (riderPin) {
      const last = trailPointsRef.current[trailPointsRef.current.length - 1];
      if (!last || distanceKm(last[0], last[1], riderPin.lat, riderPin.lng) > 0.015) {
        trailPointsRef.current = [...trailPointsRef.current.slice(-200), [riderPin.lat, riderPin.lng]];
      }
      if (trailPointsRef.current.length > 1) {
        if (!trailRef.current) {
          trailRef.current = L.polyline(trailPointsRef.current, {
            color: "#2563eb", weight: 4, opacity: 0.55,
          }).addTo(map);
        } else {
          (trailRef.current as import("leaflet").Polyline).setLatLngs(trailPointsRef.current);
        }
      }
    }

    if (customerPin && riderPin) {
      // Solid road route when routing succeeded; dashed straight line
      // only as fallback while route loads / if routing fails.
      const points: [number, number][] = route
        ? [[riderPin.lat, riderPin.lng], ...route]
        : [
            [riderPin.lat, riderPin.lng],
            [customerPin.lat, customerPin.lng],
          ];
      // dashArray must be explicitly cleared, else Leaflet keeps the
      // fallback dashes under the solid road route.
      const style = route
        ? { color: "#15803d", weight: 5, opacity: 0.85, dashArray: undefined }
        : { color: "#15803d", weight: 3, dashArray: "6 8", opacity: 0.7 };
      if (!lineRef.current) {
        lineRef.current = L.polyline(points, style).addTo(map);
      } else {
        const line = lineRef.current as import("leaflet").Polyline;
        line.setLatLngs(points);
        line.setStyle(style);
      }
    }
  }, [customerPin, riderPin, riderState, route]);

  return (
    <div>
      <div
        ref={containerRef}
        className="pin-map"
        style={{ height }}
        role="application"
        aria-label="Live map showing rider and customer locations"
      />
      <label className="follow-toggle">
        <input
          type="checkbox"
          checked={follow}
          onChange={(e) => setFollow(e.target.checked)}
        />{" "}
        Follow rider
      </label>
    </div>
  );
}
