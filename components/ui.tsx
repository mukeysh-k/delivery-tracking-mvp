"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { getStore, isDemoMode } from "@/lib/store";
import type { ChatMessage, ChatRole, Delivery, Role, Shop } from "@/lib/types";
import { distanceKm, formatDistance } from "@/lib/geo";
import { fetchEta, type Eta } from "@/lib/eta";
import { customerWhatsappMessage, riderWhatsappMessage, whatsappLink } from "@/lib/share";
export { distanceKm, formatDistance };

const LiveMap = dynamic(() => import("@/components/LiveMap"), {
  ssr: false,
  loading: () => <LoadingScreen label="Loading live map…" />,
});

/**
 * Full-page loading: the rider scoots along a dashed route from shop to home.
 * Pure CSS, no images — the brand story in one loop.
 */
export function LoadingScreen({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="loading-screen" role="status" aria-label={label}>
      <div className="loading-route" aria-hidden="true">
        <span className="loading-shop">🏪</span>
        <span className="loading-track" />
        <span className="loading-rider">🛵</span>
        <span className="loading-home">🏠</span>
        <span className="loading-pin">📍</span>
      </div>
      <p className="loading-brand">➤ AayaKya</p>
      <p className="loading-label">
        {label.replace(/…$/, "")}
        <span className="loading-dots"><span>.</span><span>.</span><span>.</span></span>
      </p>
    </div>
  );
}

/** Small loading spinner shown inside a button while a submit is in flight. */
export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function DemoBanner() {
  if (!isDemoMode) return null;
  return (
    <div className="demo-banner" role="note">
      Demo mode — data is saved only on this device until Supabase is connected.
    </div>
  );
}

export function Brand({ subtitle }: { subtitle: string }) {
  return (
    <>
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          ➤
        </div>
        <h1>AayaKya</h1>
      </div>
      <p className="subtitle">{subtitle}</p>
    </>
  );
}

/** Small logo + site title shown on every screen (shop, customer, rider). */
export function BrandBar() {
  return (
    <div className="brand-bar">
      <span className="brand-mark small" aria-hidden="true">➤</span>
      <span className="brand-title">AayaKya</span>
    </div>
  );
}

/** Compact distinct header so customer and rider pages never look alike. */
export function RoleHeader({
  role,
  name,
  shopName,
}: {
  role: "customer" | "rider";
  name: string;
  shopName: string;
}) {
  const first = name.trim().split(/\s+/)[0] || name;
  return (
    <header className={`role-banner ${role}`}>
      <div className="role-top">
        <span className="role-brand">
          <span className="role-logo" aria-hidden="true">➤</span> AayaKya
        </span>
        <span className="role-chip" role="img" aria-label={role}>
          {role === "customer" ? "🏠" : "🛵"}
        </span>
      </div>
      <h1>Hello{first ? `, ${first}` : ""} 👋</h1>
      <p>
        {role === "customer"
          ? `Track your delivery from ${shopName}`
          : `Delivery job from ${shopName}`}
      </p>
    </header>
  );
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "just now" / "45 sec ago" / "3 min ago" for last-seen labels. */
export function formatAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const sec = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (sec < 10) return "just now";
  if (sec < 60) return `${sec} sec ago`;
  const min = Math.round(sec / 60);
  return min === 1 ? "1 min ago" : `${min} min ago`;
}

/** "8 min" / "1 hr 5 min" riding time: rider tapped Start -> delivered.
 *  Old deliveries without a start stamp fall back to created time. */
export function formatDeliveryDuration(d: Delivery): string | null {
  if (!d.deliveredAt) return null;
  const start = d.riderStartedAt ?? d.createdAt;
  const ms = new Date(d.deliveredAt).getTime() - new Date(start).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const totalMin = Math.max(1, Math.round(ms / 60_000));
  if (totalMin < 60) return `${totalMin} min`;
  const hr = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  return min ? `${hr} hr ${min} min` : `${hr} hr`;
}

export function DeliveryTimeLine({ delivery: d }: { delivery: Delivery }) {
  const duration = formatDeliveryDuration(d);
  if (!duration) return null;
  return (
    <p className="detail">
      <strong>⏱ Delivery time</strong> {duration}
    </p>
  );
}

/** Shop only: created -> delivered, includes prep/wait before rider starts. */
export function TotalTimeLine({ delivery: d }: { delivery: Delivery }) {
  if (!d.deliveredAt || !d.riderStartedAt) return null;
  const ms = new Date(d.deliveredAt).getTime() - new Date(d.createdAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const totalMin = Math.max(1, Math.round(ms / 60_000));
  const label = totalMin < 60 ? `${totalMin} min` : `${Math.floor(totalMin / 60)} hr${totalMin % 60 ? ` ${totalMin % 60} min` : ""}`;
  return (
    <p className="detail">
      <strong>Total time</strong> {label} (created to delivered)
    </p>
  );
}

export type RiderLiveState = "not-started" | "live" | "paused" | "stopped";

/** Live = sharing + update within 60s. Older = paused (screen locked etc). */
export function riderLiveState(d: Delivery, now = Date.now()): RiderLiveState {
  if (d.riderLat == null || !d.riderLocationUpdatedAt) return "not-started";
  if (!d.riderSharing) return "stopped";
  const ageMs = now - new Date(d.riderLocationUpdatedAt).getTime();
  return ageMs <= 60_000 ? "live" : "paused";
}


export function linkFor(role: Role, token: string): string {
  const path = `/${role === "customer" ? "c" : "r"}/${token}`;
  return typeof window === "undefined" ? path : `${window.location.origin}${path}`;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function useToast() {
  const [message, setMessage] = useState("");
  const [show, setShow] = useState(false);
  function toast(text: string) {
    setMessage(text);
    setShow(true);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => setShow(false), 2400);
  }
  const node = (
    <div className={`toast${show ? " show" : ""}`} role="status" aria-live="polite">
      {message}
    </div>
  );
  return { toast, node };
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }
}

function LinkActions({
  label,
  link,
  whatsapp,
  toast,
}: {
  label: string;
  link: string;
  whatsapp: string;
  toast: (text: string) => void;
}) {
  return (
    <>
      <p className="link-label">{label}</p>
      <div className="btn-row">
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={async () =>
            toast(
              (await copyText(link))
                ? `${label} copied ✓`
                : "Copy failed — long-press the link to copy it.",
            )
          }
        >
          Copy
        </button>
        <a
          className="btn btn-secondary btn-small"
          href={link}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open
        </a>
        <a
          className="btn btn-whatsapp btn-small"
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
        >
          Send on WhatsApp
        </a>
      </div>
    </>
  );
}

/** Rider live/paused/stopped line shared by dashboard + customer page. */
export function RiderLiveLine({ delivery: d }: { delivery: Delivery }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, []);
  const state = riderLiveState(d);
  if (state === "not-started") {
    return <span className="waiting-note">Rider has not started yet</span>;
  }
  const pin =
    d.riderLat != null && d.riderLng != null ? (
      <>
        {" "}
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${d.riderLat},${d.riderLng}`}
          target="_blank"
          rel="noreferrer"
        >
          View rider
        </a>
      </>
    ) : null;
  if (state === "live") {
    return (
      <>
        <span className="shared-note">🛵 Rider live</span> · updated{" "}
        {formatAgo(d.riderLocationUpdatedAt)}
        {pin}
      </>
    );
  }
  if (state === "paused") {
    return (
      <>
        <span className="paused-note">
          ⏸ Location paused — last seen {formatAgo(d.riderLocationUpdatedAt)}
        </span>
        {pin}
      </>
    );
  }
  return (
    <>
      <span className="waiting-note">
        Rider stopped sharing · last seen {formatAgo(d.riderLocationUpdatedAt)}
      </span>
      {pin}
    </>
  );
}

/** Feature 5: "1.2 km away · arriving in ~8 min" (road ETA when ORS key set). */
export function EtaLine({ delivery: d, audience = "customer" }: { delivery: Delivery; audience?: "customer" | "rider" }) {
  const [eta, setEta] = useState<Eta | null>(null);
  const riderLat = d.riderLat;
  const riderLng = d.riderLng;
  const custLat = d.customerLat;
  const custLng = d.customerLng;
  useEffect(() => {
    if (riderLat == null || riderLng == null || custLat == null || custLng == null) {
      setEta(null);
      return;
    }
    let cancelled = false;
    void fetchEta(d.id, riderLat, riderLng, custLat, custLng).then((result) => {
      if (!cancelled) setEta(result);
    });
    return () => {
      cancelled = true;
    };
  }, [d.id, riderLat, riderLng, custLat, custLng]);

  if (riderLat == null || custLat == null || custLng == null) return null;
  const straight = distanceKm(riderLat, riderLng ?? 0, custLat, custLng);
  if (straight < 0.2) {
    return <span className="shared-note">{audience === "rider" ? "🔔 You are nearby — customer is within 200 m" : "🔔 Rider is nearby — please come to the door"}</span>;
  }
  if (!eta) return <span className="waiting-note">Calculating distance…</span>;
  return (
    <span>
      <strong>{formatDistance(eta.distanceKm)} away</strong> ·{" "}
      {audience === "rider" ? `~${eta.durationMin} min left` : `arriving in ~${eta.durationMin} min`}
      {eta.source === "estimate" ? " (approx.)" : ""}
    </span>
  );
}


/** Feature 7: in-delivery chat. Polls every 5s (free-tier friendly,
 * same pattern as live map/ETA); no phone numbers are exposed. */
export function ChatBox({
  myRole,
  labels,
  loadMessages,
  sendMessage,
  quickReplies,
  readOnly,
}: {
  myRole: ChatRole;
  labels: Record<ChatRole, string>;
  loadMessages: () => Promise<ChatMessage[]>;
  sendMessage: (body: string) => Promise<ChatMessage>;
  quickReplies?: string[];
  readOnly?: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const loadRef = useRef(loadMessages);
  loadRef.current = loadMessages;

  const refresh = useCallback(async () => {
    try {
      setMessages(await loadRef.current());
    } catch {
      // keep last messages; next poll retries
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 5000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function send(body: string) {
    const text = body.trim();
    if (!text || sending) return;
    setSending(true);
    setError("");
    try {
      const msg = await sendMessage(text);
      setMessages((prev) => [...prev, msg]);
      setDraft("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send. Try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card chat-card">
      <h2>💬 Chat</h2>
      <div className="chat-list" ref={listRef}>
        {messages.length === 0 ? (
          <p className="detail chat-empty">
            No messages yet. Say hello — phone numbers stay private.
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`chat-msg ${m.senderRole === myRole ? "mine" : "theirs"}`}
            >
              <span className="chat-who">
                {m.senderRole === myRole ? "You" : labels[m.senderRole]} ·{" "}
                {new Date(m.createdAt).toLocaleTimeString("en-IN", {
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </span>
              <span className="chat-body">{m.body}</span>
            </div>
          ))
        )}
      </div>
      {readOnly ? (
        <p className="detail">Chat closed — delivery finished.</p>
      ) : (
        <>
          {quickReplies && quickReplies.length > 0 && (
            <div className="chat-quick">
              {quickReplies.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="btn-secondary chat-quick-btn"
                  disabled={sending}
                  onClick={() => void send(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          <form
            className="chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Type a message…"
              maxLength={500}
              aria-label="Chat message"
            />
            <button
              type="submit"
              className="btn-primary chat-send"
              disabled={sending || !draft.trim()}
              aria-busy={sending}
            >
              {sending ? <Spinner /> : "Send"}
            </button>
          </form>
          {error && <p className="error">{error}</p>}
        </>
      )}
    </section>
  );
}

export function DeliveryCard({
  delivery: d,
  shop,
  toast,
}: {
  delivery: Delivery;
  shop: Shop;
  toast: (text: string) => void;
}) {
  // Links need window.origin; render after mount to avoid hydration mismatch.
  const [links, setLinks] = useState<{ customer: string; rider: string } | null>(
    null,
  );
  const [showMap, setShowMap] = useState(false);
  const [showChat, setShowChat] = useState(false);
  useEffect(() => {
    setLinks({
      customer: linkFor("customer", d.customerToken),
      rider: linkFor("rider", d.riderToken),
    });
  }, [d.customerToken, d.riderToken]);

  // History card: record only. No live map, ETA, rider-live line,
  // location waiting state, share links or cancel after delivery ends.
  if (d.status === "Delivered" || d.status === "Cancelled") {
    return (
      <article className="card">
        <div className="delivery-head">
          <span className="delivery-id">{d.id}</span>
          <span className="status-pill">{d.status}</span>
        </div>
        <p className="meta">
          Created {formatTime(d.createdAt)}
          {d.orderRef ? ` · Order ref: ${d.orderRef}` : ""}
        </p>
        <p className="detail">
          <strong>Customer</strong> {d.customerName} · {d.customerMobile}
        </p>
        <p className="detail">
          <strong>Rider</strong> {d.riderName} · {d.riderMobile}
        </p>
        {d.status === "Delivered" ? (
          <p className="detail">
            <span className="shared-note">✅ Delivered</span>
            {d.deliveredAt ? ` · ${formatTime(d.deliveredAt)}` : ""}
            {d.finalLat != null && d.finalLng != null && (
              <>
                {" "}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${d.finalLat},${d.finalLng}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Proof location
                </a>
              </>
            )}
          </p>
        ) : (
          <p className="detail">Cancelled by shop.</p>
        )}
        <DeliveryTimeLine delivery={d} />
        <TotalTimeLine delivery={d} />
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => setShowChat((v) => !v)}
        >
          {showChat ? "Hide chat" : "💬 Chat"}
        </button>
        {showChat && (
          <ChatBox
            myRole="shop"
            labels={{ customer: d.customerName, rider: d.riderName, shop: shop.name }}
            loadMessages={() => getStore().listShopMessages(d.id)}
            sendMessage={(body) => getStore().sendShopMessage(d.id, body)}
            readOnly
          />
        )}
      </article>
    );
  }

  return (
    <article className="card">
      <div className="delivery-head">
        <span className="delivery-id">{d.id}</span>
        <span className="status-pill">{d.status}</span>
      </div>
      <p className="meta">
        Created {formatTime(d.createdAt)}
        {d.orderRef ? ` · Order ref: ${d.orderRef}` : ""}
      </p>
      <p className="detail">
        {d.customerLat != null && d.customerLng != null ? (
          <>
            <span className="shared-note">Location shared ✓</span>{" "}
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${d.customerLat},${d.customerLng}`}
              target="_blank"
              rel="noreferrer"
            >
              View pin
            </a>
          </>
        ) : (
          <span className="waiting-note">Waiting for customer location</span>
        )}
      </p>
      <p className="detail">
        <RiderLiveLine delivery={d} />
      </p>
      <p className="detail">
        <EtaLine delivery={d} />
      </p>
      {d.riderLat != null && d.riderLng != null && (
        <>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => setShowMap((v) => !v)}
          >
            {showMap ? "Hide live map" : "🗺 View live map"}
          </button>
          {showMap && (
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
          )}
        </>
      )}
      <p className="detail">
        <strong>Customer</strong> {d.customerName} · {d.customerMobile}
      </p>
      <p className="detail">
        <strong>Rider</strong> {d.riderName} · {d.riderMobile}
      </p>
      <p className="detail">
        <strong>Pickup</strong> {d.pickupNote}
      </p>
      <p className="detail">
        <strong>Drop</strong> {d.dropNote}
      </p>

        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => setShowChat((v) => !v)}
        >
          {showChat ? "Hide chat" : "💬 Chat"}
        </button>
        {showChat && (
          <ChatBox
            myRole="shop"
            labels={{ customer: d.customerName, rider: d.riderName, shop: shop.name }}
            loadMessages={() => getStore().listShopMessages(d.id)}
            sendMessage={(body) => getStore().sendShopMessage(d.id, body)}
            readOnly={false}
          />
        )}
      <button
          type="button"
          className="link-btn"
          onClick={async () => {
            if (!window.confirm(`Cancel delivery ${d.id}?`)) return;
            try {
              await getStore().cancelDelivery(d.id);
              toast(`Delivery ${d.id} cancelled`);
            } catch (err) {
              toast(err instanceof Error ? err.message : "Could not cancel");
            }
          }}
        >
        Cancel delivery
      </button>
      {links && (
        <>
          <LinkActions
            label="Customer link"
            link={links.customer}
            whatsapp={whatsappLink(
              d.customerMobile,
              customerWhatsappMessage({
                customerName: d.customerName,
                shopName: shop.name,
                deliveryId: d.id,
                link: links.customer,
              }),
            )}
            toast={toast}
          />
          <LinkActions
            label="Rider link"
            link={links.rider}
            whatsapp={whatsappLink(
              d.riderMobile,
              riderWhatsappMessage({
                riderName: d.riderName,
                shopName: shop.name,
                deliveryId: d.id,
                link: links.rider,
              }),
            )}
            toast={toast}
          />
        </>
      )}
    </article>
  );
}

export function LinkNotFound() {
  return (
    <>
      <Brand subtitle="This link does not look right." />
      <section className="card empty">
        <h2>Link not found</h2>
        <p>
          This delivery link is invalid or has expired. Please ask the shop to
          send you a fresh link.
        </p>
        {isDemoMode && (
          <p className="hint">
            In demo mode, links only open on the same phone/browser where the
            shop created them.
          </p>
        )}
      </section>
    </>
  );
}

export function Tabs<T extends string>({
  tabs, active, onChange,
}: {
  tabs: { id: T; label: string }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <nav className="tabs" aria-label="Sections">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`tab-btn${active === t.id ? " active" : ""}`}
          onClick={() => onChange(t.id)}
          aria-pressed={active === t.id}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}
