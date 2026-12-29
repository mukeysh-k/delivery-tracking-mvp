"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import {
  LinkNotFound,
  Spinner,
  distanceKm,
  formatAgo,
  formatDistance,
  ChatBox,
  DeliveryTimeLine,
  RoleHeader,
  EtaLine,
  Tabs, LoadingScreen } from "@/components/ui";
import { getStore } from "@/lib/store";
import { smoothGpsPoint } from "@/lib/geo";
import dynamic from "next/dynamic";
import { riderLiveState } from "@/components/ui";

const LiveMap = dynamic(() => import("@/components/LiveMap"), {
  ssr: false,
  loading: () => <LoadingScreen label="Loading map…" />,
});
import type { TokenLookup } from "@/lib/types";

const SEND_EVERY_MS = 5_000; // 5–10s window: free-tier friendly

type Phase = "idle" | "starting" | "sharing" | "stopping";

export default function RiderLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token: rawToken } = use(params);
  const token = decodeURIComponent(rawToken);
  const [found, setFound] = useState<TokenLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [myPin, setMyPin] = useState<{ lat: number; lng: number } | null>(null);
  const [wakeLockOn, setWakeLockOn] = useState(false);
  const [code, setCode] = useState("");
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState("");
  const [, setTick] = useState(0);
  const [tab, setTab] = useState<"map" | "chat" | "complete">("map");

  const watchId = useRef<number | null>(null);
  const lastSentMs = useRef(0);
  const sending = useRef(false);
  const wakeLock = useRef<{ release: () => Promise<void> } | null>(null);

  const reload = useCallback(async () => {
    const result = await getStore().findByToken("rider", token);
    setFound(result);
    return result;
  }, [token]);

  useEffect(() => {
    void (async () => {
      await reload();
      setLoading(false);
    })();
  }, [reload]);

  // Keep "last sent x sec ago" fresh.
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 5_000);
    return () => clearInterval(t);
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLock.current = await nav.wakeLock.request("screen");
        setWakeLockOn(true);
      }
    } catch {
      setWakeLockOn(false); // unsupported / denied — warning text covers it
    }
  }, []);

  // Re-acquire wake lock when rider returns to this tab mid-delivery.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === "visible" && watchId.current != null) {
        void requestWakeLock();
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [requestWakeLock]);

  async function send(lat: number, lng: number) {
    const now = Date.now();
    if (sending.current || now - lastSentMs.current < SEND_EVERY_MS) return;
    sending.current = true;
    lastSentMs.current = now;
    try {
      await getStore().updateRiderLocation(token, lat, lng);
      setLastSentAt(new Date().toISOString());
      setError("");
      setPhase((p) => (p === "starting" ? "sharing" : p));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not send your location. Check your internet.",
      );
    } finally {
      sending.current = false;
    }
  }

  function start() {
    setError("");
    if (!("geolocation" in navigator)) {
      setError("This browser cannot share GPS location.");
      return;
    }
    setPhase("starting");
    void requestWakeLock();
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        setAccuracy(Math.round(pos.coords.accuracy));
        setMyPin((prev) => {
          const smoothed = smoothGpsPoint(
            prev,
            { lat: pos.coords.latitude, lng: pos.coords.longitude },
            pos.coords.accuracy,
          );
          if (smoothed && smoothed !== prev) void send(smoothed.lat, smoothed.lng);
          return smoothed ?? prev;
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setError(
            "Location permission was blocked. Allow location for this site (lock icon in address bar → Permissions → Location → Allow), then tap Start again.",
          );
          stopWatch();
          setPhase("idle");
        } else {
          setError("GPS signal is weak right now — keep this page open, it will retry automatically.");
        }
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 2000 },
    );
  }

  function stopWatch() {
    if (watchId.current != null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    void wakeLock.current?.release().catch(() => undefined);
    wakeLock.current = null;
    setWakeLockOn(false);
  }

  async function stop() {
    setPhase("stopping");
    stopWatch();
    try {
      await getStore().stopRiderSharing(token);
      await reload();
    } catch {
      // Sharing already stopped on this phone; viewers will see it go stale.
    }
    setPhase("idle");
  }

  async function complete() {
    if (code.trim().length !== 4) {
      setCompleteError("Enter the customer's 4-digit code.");
      return;
    }
    setCompleting(true);
    setCompleteError("");
    try {
      await getStore().completeDelivery(token, code.trim(), myPin?.lat ?? null, myPin?.lng ?? null);
      stopWatch();
      setPhase("idle");
      await reload();
    } catch (err) {
      setCompleteError(err instanceof Error ? err.message : "Could not complete delivery.");
    } finally {
      setCompleting(false);
    }
  }

  // Never keep sharing after leaving the page.
  useEffect(() => {
    return () => {
      if (watchId.current != null) {
        navigator.geolocation.clearWatch(watchId.current);
      }
      void wakeLock.current?.release().catch(() => undefined);
    };
  }, []);

  if (loading) return <LoadingScreen label="Loading your delivery job…" />;
  if (!found) return <LinkNotFound />;

  const { delivery: d, shop } = found;

  // After delivery ends, show a clean receipt only: no directions, no
  // customer location, no GPS sharing, no code entry.
  if (d.status === "Delivered" || d.status === "Cancelled") {
    return (
      <>
        <RoleHeader role="rider" name={d.riderName} shopName={shop?.name ?? "the shop"} />
        <section className="card">
          <div className="delivery-head">
            <span className="delivery-id">{d.id}</span>
            <span className="status-pill">{d.status}</span>
          </div>
          {d.status === "Delivered" ? (
            <>
              <p className="shared-note">✅ Delivery completed</p>
              <p className="detail">
                <strong>Customer</strong> {d.customerName}
              </p>
              {d.deliveredAt && (
                <p className="detail">
                  <strong>Completed at</strong>{" "}
                  {new Date(d.deliveredAt).toLocaleString("en-IN")}
                </p>
              )}
              <DeliveryTimeLine delivery={d} />
              <p className="detail">
                Proof of delivery is saved and live sharing is off.
                Thank you!
              </p>
            </>
          ) : (
            <p className="detail">
              This delivery was cancelled by the shop. Live sharing is off.
            </p>
          )}
        </section>
      </>
    );
  }

  const sharing = phase !== "idle";
  const dist =
    myPin && d.customerLat != null && d.customerLng != null
      ? distanceKm(myPin.lat, myPin.lng, d.customerLat, d.customerLng)
      : null;

  return (
    <>
      <RoleHeader role="rider" name={d.riderName} shopName={shop?.name ?? "the shop"} />
      <Tabs
        tabs={[
          { id: "map", label: "🗺 Map" },
          { id: "chat", label: "💬 Chat" },
          { id: "complete", label: "✅ Complete" },
        ]}
        active={tab}
        onChange={setTab}
      />
      <div style={{ display: tab === "map" ? undefined : "none" }}>
      <>
      <section className="card">
        <p className="detail" style={{ fontSize: "1.05rem" }}>
          <strong>{d.customerName}</strong>
          {d.dropNote ? <> · {d.dropNote}</> : null}
        </p>
        {d.pickupNote && (
          <p className="detail">Pickup: {d.pickupNote}</p>
        )}
        {d.customerLat != null && d.customerLng != null ? (
          <>
            {(myPin || d.riderLat != null) && (
              <p className="detail" style={{ fontSize: "1.05rem" }}>
                🛵{" "}
                <EtaLine
                  audience="rider"
                  delivery={{
                    ...d,
                    riderLat: myPin?.lat ?? d.riderLat,
                    riderLng: myPin?.lng ?? d.riderLng,
                  }}
                />
              </p>
            )}
            <LiveMap
              customerPin={{ lat: d.customerLat, lng: d.customerLng }}
              riderPin={
                myPin ??
                (d.riderLat != null && d.riderLng != null
                  ? { lat: d.riderLat, lng: d.riderLng }
                  : null)
              }
              riderState={riderLiveState(d)}
              deliveryId={d.id}
              height={260}
            />
            <a
              className="btn btn-secondary"
              href={`https://www.google.com/maps/dir/?api=1&destination=${d.customerLat},${d.customerLng}`}
              target="_blank"
              rel="noreferrer"
            >
              🧭 Google Maps directions
            </a>
          </>
        ) : (
          <p className="detail">Waiting for customer location…</p>
        )}
      </section>

      <section className="card">
        {sharing ? (
          <>
            <p className="detail">
              <span className="live-dot">● Live</span>
              {lastSentAt && <> · sent {formatAgo(lastSentAt)}</>}
              {" "}· keep this page open
            </p>
            <button
              className="btn btn-primary"
              type="button"
              onClick={stop}
              disabled={phase === "stopping"}
              aria-busy={phase === "stopping"}
            >
              {phase === "stopping" ? (
                <>
                  <Spinner /> Stopping…
                </>
              ) : (
                "Stop sharing"
              )}
            </button>
          </>
        ) : (
          <>
            <button
              className="btn btn-primary"
              type="button"
              onClick={start}
            >
              🛵 Start delivery
            </button>
          </>
        )}
        {error && (
          <div className="error show" role="alert">
            {error}
          </div>
        )}
      </section>
      </>
      </div>
      <div style={{ display: tab === "complete" ? undefined : "none" }}>
      <section className="card">
          <label htmlFor="delivery-code">Customer code</label>
          <input
            id="delivery-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="4-digit code"
            maxLength={4}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
          <button
            className="btn btn-primary"
            type="button"
            onClick={complete}
            disabled={completing}
            aria-busy={completing}
          >
            {completing ? (
              <>
                <Spinner /> Completing…
              </>
            ) : (
              "✅ Complete delivery"
            )}
          </button>
          {completeError && (
            <div className="error show" role="alert">
              {completeError}
            </div>
          )}
      </section>
      </div>
      <div style={{ display: tab === "chat" ? undefined : "none" }}>
      <ChatBox
        myRole="rider"
        labels={{ customer: d.customerName, rider: d.riderName, shop: shop?.name ?? "Shop" }}
        loadMessages={() => getStore().listTokenMessages(token)}
        sendMessage={(body) => getStore().sendTokenMessage(token, body)}
        quickReplies={["On my way", "Reached your building", "Please come down", "Location not clear"]}
      />
      </div>
    </>
  );
}
