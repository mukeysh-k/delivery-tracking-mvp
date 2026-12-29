"use client";

import dynamic from "next/dynamic";
import { use, useCallback, useEffect, useState } from "react";
import { LinkNotFound, DeliveryTimeLine, EtaLine, ChatBox, RoleHeader, RiderLiveLine, Spinner, Tabs, riderLiveState, LoadingScreen } from "@/components/ui";
import type { Pin } from "@/components/PinMap";
import { getStore } from "@/lib/store";
import type { TokenLookup } from "@/lib/types";

// Leaflet needs the browser; load the map only on the client.
const LiveMap = dynamic(() => import("@/components/LiveMap"), {
  ssr: false,
  loading: () => <LoadingScreen label="Loading live map…" />,
});

const PinMap = dynamic(() => import("@/components/PinMap"), {
  ssr: false,
  loading: () => <LoadingScreen label="Loading map…" />,
});

type Phase = "idle" | "locating" | "adjust" | "saving" | "shared";

export default function CustomerLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token: rawToken } = use(params);
  const token = decodeURIComponent(rawToken);
  const [found, setFound] = useState<TokenLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState<Phase>("idle");
  const [pin, setPin] = useState<Pin | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [manual, setManual] = useState(false);
  const [tab, setTab] = useState<"track" | "location" | "chat">("track");

  const reload = useCallback(async () => {
    const result = await getStore().findByToken("customer", token);
    setFound(result);
    if (result?.delivery.customerLat != null && result.delivery.customerLng != null) {
      setPin({ lat: result.delivery.customerLat, lng: result.delivery.customerLng });
      setPhase((p) => (p === "idle" ? "shared" : p));
    }
    return result;
  }, [token]);

  useEffect(() => {
    void (async () => {
      await reload();
      setLoading(false);
    })();
    const t = setInterval(() => void reload(), 7_000);
    return () => clearInterval(t);
  }, [reload]);

  function locate() {
    setError("");
    setDenied(false);
    if (!("geolocation" in navigator)) {
      setDenied(true);
      setError("This browser cannot share GPS location. Drop the pin on the map instead.");
      startManualPin();
      return;
    }
    setPhase("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setManual(false);
        setPin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setAccuracy(Math.round(pos.coords.accuracy));
        setPhase("adjust");
      },
      (err) => {
        setPhase(pin ? "shared" : "idle");
        if (err.code === err.PERMISSION_DENIED) {
          setDenied(true);
          setError(
            "Location permission was blocked. Allow location for this site in your browser settings, or drop the pin on the map below.",
          );
          startManualPin();
        } else if (err.code === err.TIMEOUT) {
          setError("GPS is taking too long. Move near a window and try again, or drop the pin on the map.");
          startManualPin();
        } else {
          setError("Could not get your location. Please try again, or drop the pin on the map.");
          startManualPin();
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  function startManualPin() {
    // Centre on the existing pin, or India view if we have nothing yet.
    setManual(!pin);
    setPin((current) => current ?? { lat: 20.5937, lng: 78.9629 });
    setAccuracy(null);
    setPhase("adjust");
  }

  async function confirm() {
    if (!pin) return;
    setError("");
    setPhase("saving");
    try {
      await getStore().shareCustomerLocation(token, pin.lat, pin.lng);
      await reload();
      setPhase("shared");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your location.");
      setPhase("adjust");
    }
  }

  if (loading) return <LoadingScreen label="Loading your delivery…" />;
  if (!found) return <LinkNotFound />;

  const { delivery: d, shop } = found;
  const shared = d.customerLat != null && d.customerLng != null;

  // After delivery ends, show a clean receipt only: no code, no live
  // rider/map/ETA, no location sharing. The link stops tracking.
  if (d.status === "Delivered" || d.status === "Cancelled") {
    return (
      <>
        <RoleHeader role="customer" name={d.customerName} shopName={shop?.name ?? "the shop"} />
        <section className="card">
          <div className="delivery-head">
            <span className="delivery-id">{d.id}</span>
            <span className="status-pill">{d.status}</span>
          </div>
          {d.status === "Delivered" ? (
            <>
              <p className="shared-note">✅ Delivered</p>
              <p className="detail">
                Thank you for ordering from {shop?.name ?? "the shop"}!
              </p>
              <p className="detail">
                <strong>Delivered by</strong> {d.riderName}
              </p>
              {d.deliveredAt && (
                <p className="detail">
                  <strong>Delivered at</strong>{" "}
                  {new Date(d.deliveredAt).toLocaleString("en-IN")}
                </p>
              )}
              <DeliveryTimeLine delivery={d} />
              <p className="detail">
                This link has stopped tracking. If anything is wrong with
                your order, please contact the shop directly.
              </p>
            </>
          ) : (
            <p className="detail">
              This delivery was cancelled by the shop. Please contact the
              shop if you still need your order.
            </p>
          )}
        </section>
      </>
    );
  }

  return (
    <>
      <RoleHeader role="customer" name={d.customerName} shopName={shop?.name ?? "the shop"} />
      <Tabs
        tabs={[
          { id: "track", label: "🛵 Track" },
          { id: "location", label: shared ? "📍 Location ✓" : "📍 Location" },
          { id: "chat", label: "💬 Chat" },
        ]}
        active={tab}
        onChange={setTab}
      />
      <div style={{ display: tab === "track" ? undefined : "none" }}>
      <section className="card">
        <p className="detail" style={{ fontSize: "1.05rem" }}>
          <strong>{d.riderName}</strong> · <RiderLiveLine delivery={d} />
        </p>
        <p className="detail" style={{ fontSize: "1.05rem" }}>
          <EtaLine delivery={d} />
        </p>
        {!shared && (
          <button className="btn btn-primary" type="button" onClick={() => setTab("location")}>
            📍 Share my location
          </button>
        )}
        {d.riderLat != null && d.riderLng != null ? (
          <LiveMap
            customerPin={
              d.customerLat != null && d.customerLng != null
                ? { lat: d.customerLat, lng: d.customerLng }
                : null
            }
            riderPin={{ lat: d.riderLat, lng: d.riderLng }}
            riderState={riderLiveState(d)}
            deliveryId={d.id}
            height={280}
          />
        ) : (
          <p className="detail">Map appears when your rider starts.</p>
        )}
        <p className="detail" style={{ marginTop: 12 }}>
          Delivery code <strong style={{ fontSize: "1.3rem", letterSpacing: 2 }}>{d.code}</strong>
          {" "}— give it to the rider on arrival.
        </p>
      </section>
      </div>

      <div style={{ display: tab === "location" ? undefined : "none" }}>
      <section className="card">
        {phase === "shared" && shared ? (
          <>
            <p className="shared-note">Location shared ✓</p>
            <p className="detail">
              The shop and rider can now see your pin. Moved or pin looks
              wrong? Update it below.
            </p>
            {pin && <PinMap pin={pin} onChange={setPin} />}
            <button
              className="btn btn-secondary"
              type="button"
              onClick={locate}
            >
              Update my location
            </button>
            {pin && (
              <button
                className="btn btn-primary"
                type="button"
                onClick={confirm}
              >
                Save adjusted pin
              </button>
            )}
          </>
        ) : phase === "adjust" || phase === "saving" ? (
          <>
            <p className="detail">
              Drag the pin (or tap the map) so it sits exactly on your
              building entrance, then confirm.
              {accuracy != null && <> GPS accuracy: about {accuracy} m.</>}
            </p>
            {pin && <PinMap pin={pin} onChange={setPin} initialZoom={manual ? 5 : 17} />}
            <button
              className="btn btn-primary"
              type="button"
              onClick={confirm}
              disabled={phase === "saving" || !pin}
              aria-busy={phase === "saving"}
            >
              {phase === "saving" ? (
                <>
                  <Spinner /> Saving location…
                </>
              ) : (
                "Confirm this location"
              )}
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={locate}
              disabled={phase === "saving"}
            >
              Use my GPS again
            </button>
          </>
        ) : (
          <>
            <p className="detail">
              One tap, so the rider reaches your door without calling for
              directions. Only this delivery&apos;s shop and rider can see it.
            </p>
            <button
              className="btn btn-primary"
              type="button"
              onClick={locate}
              disabled={phase === "locating"}
              aria-busy={phase === "locating"}
            >
              {phase === "locating" ? (
                <>
                  <Spinner /> Getting your location…
                </>
              ) : (
                "📍 Share my location"
              )}
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={startManualPin}
              disabled={phase === "locating"}
            >
              Drop a pin on the map instead
            </button>
          </>
        )}
        {error && (
          <div className="error show" role="alert">
            {error}
            {denied && (
              <>
                <br />
                Tip: tap the lock/site icon in the address bar → Permissions →
                Location → Allow, then tap Share again.
              </>
            )}
          </div>
        )}
      </section>
      </div>
      <div style={{ display: tab === "chat" ? undefined : "none" }}>
      <ChatBox
        myRole="customer"
        labels={{ customer: d.customerName, rider: d.riderName, shop: shop?.name ?? "Shop" }}
        loadMessages={() => getStore().listTokenMessages(token)}
        sendMessage={(body) => getStore().sendTokenMessage(token, body)}
        quickReplies={["I am at the gate", "Please call when you reach", "Location is correct"]}
      />
      </div>
    </>
  );
}
