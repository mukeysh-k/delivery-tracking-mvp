"use client";

/**
 * Adjustable location pin (Feature 2).
 * Free-first: OpenStreetMap tiles via Leaflet — no API key, no billing.
 * The live tracking map (Feature 4) is where Google Maps comes in;
 * directions always open in the Google Maps app.
 */
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

export interface Pin {
  lat: number;
  lng: number;
}

export default function PinMap({
  pin,
  onChange,
  height = 280,
  initialZoom = 17,
}: {
  pin: Pin;
  onChange: (pin: Pin) => void;
  height?: number;
  initialZoom?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<unknown>(null);
  const markerRef = useRef<unknown>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const initialPin = useRef(pin);
  const initialZoomRef = useRef(initialZoom);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;

      const start = initialPin.current;
      const map = L.map(containerRef.current).setView([start.lat, start.lng], initialZoomRef.current);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);

      const icon = L.divIcon({
        className: "pin-marker",
        html: '<div class="pin-dot"></div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const marker = L.marker([start.lat, start.lng], {
        draggable: true,
        icon,
      }).addTo(map);

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        onChangeRef.current({ lat: pos.lat, lng: pos.lng });
      });
      map.on("click", (e) => {
        marker.setLatLng(e.latlng);
        onChangeRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      });

      mapRef.current = map;
      markerRef.current = marker;
    })();
    return () => {
      cancelled = true;
      const map = mapRef.current as { remove?: () => void } | null;
      map?.remove?.();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Keep marker centred when the pin is set from GPS / outside the map.
  useEffect(() => {
    const map = mapRef.current as
      | { setView: (ll: [number, number], zoom?: number) => void; getZoom: () => number }
      | null;
    const marker = markerRef.current as
      | { setLatLng: (ll: [number, number]) => void; getLatLng: () => { lat: number; lng: number } }
      | null;
    if (!map || !marker) return;
    const current = marker.getLatLng();
    if (Math.abs(current.lat - pin.lat) > 1e-9 || Math.abs(current.lng - pin.lng) > 1e-9) {
      marker.setLatLng([pin.lat, pin.lng]);
      map.setView([pin.lat, pin.lng], Math.max(map.getZoom(), 17));
    }
  }, [pin]);

  return (
    <div
      ref={containerRef}
      className="pin-map"
      style={{ height }}
      role="application"
      aria-label="Map — drag the pin or tap to set your exact location"
    />
  );
}
