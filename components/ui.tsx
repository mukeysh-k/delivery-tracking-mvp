"use client";

import { useEffect, useState } from "react";
import { isDemoMode } from "@/lib/store";
import type { Delivery, Role, Shop } from "@/lib/types";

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
        <h1>Delivery Tracking</h1>
      </div>
      <p className="subtitle">{subtitle}</p>
    </>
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

export function linkFor(role: Role, token: string): string {
  const path = `/${role === "customer" ? "c" : "r"}/${token}`;
  return typeof window === "undefined" ? path : `${window.location.origin}${path}`;
}

function whatsappLink(mobile: string, message: string): string {
  return `https://wa.me/91${mobile}?text=${encodeURIComponent(message)}`;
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
          WhatsApp
        </a>
      </div>
    </>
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
  useEffect(() => {
    setLinks({
      customer: linkFor("customer", d.customerToken),
      rider: linkFor("rider", d.riderToken),
    });
  }, [d.customerToken, d.riderToken]);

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
      {links && (
        <>
          <LinkActions
            label="Customer link"
            link={links.customer}
            whatsapp={whatsappLink(
              d.customerMobile,
              `Hello ${d.customerName}, your delivery from ${shop.name} (${d.id}) is on its way soon. Track it here: ${links.customer}`,
            )}
            toast={toast}
          />
          <LinkActions
            label="Rider link"
            link={links.rider}
            whatsapp={whatsappLink(
              d.riderMobile,
              `Hello ${d.riderName}, new delivery ${d.id} from ${shop.name}. Open your rider link: ${links.rider}`,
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
