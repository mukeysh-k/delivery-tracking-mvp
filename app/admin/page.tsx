"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BrandBar, formatTime, LoadingScreen } from "@/components/ui";
import { getStore } from "@/lib/store";
import type { AdminOverview } from "@/lib/types";

export default function AdminPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");

  useEffect(() => {
    void (async () => {
      try {
        setData(await getStore().adminOverview());
      } catch {
        setData(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <LoadingScreen label="Loading admin…" />;

  if (!data) {
    return (
      <>
        <BrandBar />
        <section className="card empty">
          <h2>Super admin only</h2>
          <p>
            This page is only for the AayaKya super admin account. Log in with
            that shop account first, then open this page again.
          </p>
          <p>
            <Link href="/" className="link-btn">
              ← Go to shop login
            </Link>
          </p>
        </section>
      </>
    );
  }

  const q = search.trim().toLowerCase();
  const shops = data.shops.filter(
    (s) => !q || s.name.toLowerCase().includes(q) || s.mobile.includes(q),
  );
  const deliveries = data.deliveries.filter(
    (d) =>
      (status === "All" || d.status === status) &&
      (!q ||
        d.id.toLowerCase().includes(q) ||
        d.shopName.toLowerCase().includes(q) ||
        d.customerName.toLowerCase().includes(q) ||
        d.riderName.toLowerCase().includes(q)),
  );

  const stats: [string, number][] = [
    ["Client shops", data.stats.shops],
    ["Deliveries today", data.stats.deliveriesToday],
    ["Active now", data.stats.active],
    ["Delivered", data.stats.delivered],
    ["Cancelled", data.stats.cancelled],
    ["Total deliveries", data.stats.deliveries],
  ];

  return (
    <>
      <BrandBar />
      <h1>Super admin</h1>
      <p className="subtitle">
        All AayaKya clients and deliveries. Read-only.
      </p>

      <div className="admin-stats">
        {stats.map(([label, value]) => (
          <div key={label} className="admin-stat">
            <span className="admin-stat-value">{value}</span>
            <span className="admin-stat-label">{label}</span>
          </div>
        ))}
      </div>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search shop, mobile, delivery ID, customer, rider…"
        aria-label="Search admin data"
      />

      <h2 className="admin-heading">Clients ({shops.length})</h2>
      {shops.length === 0 ? (
        <p className="detail">No shops match.</p>
      ) : (
        shops.map((s) => (
          <article key={s.id} className="card admin-row">
            <div className="delivery-head">
              <strong>
                {s.name}
                {s.isAdmin ? " · super admin" : ""}
              </strong>
              <span className="status-pill">
                {s.deliveries} deliveries
              </span>
            </div>
            <p className="detail">
              📱 {s.mobile} · Joined {formatTime(s.createdAt)}
            </p>
            <p className="detail">
              ✅ {s.delivered} delivered
              {s.lastDeliveryAt
                ? ` · Last delivery ${formatTime(s.lastDeliveryAt)}`
                : " · No deliveries yet"}
            </p>
          </article>
        ))
      )}

      <h2 className="admin-heading">Recent deliveries ({deliveries.length})</h2>
      <div className="chat-quick">
        {["All", "Created", "Location shared", "Rider started", "Delivered", "Cancelled"].map(
          (s) => (
            <button
              key={s}
              type="button"
              className={status === s ? "btn-primary chat-quick-btn" : "btn-secondary chat-quick-btn"}
              onClick={() => setStatus(s)}
            >
              {s}
            </button>
          ),
        )}
      </div>
      {deliveries.length === 0 ? (
        <p className="detail">No deliveries match.</p>
      ) : (
        deliveries.map((d) => (
          <article key={d.id} className="card admin-row">
            <div className="delivery-head">
              <span className="delivery-id">{d.id}</span>
              <span className="status-pill">{d.status}</span>
            </div>
            <p className="detail">
              <strong>{d.shopName}</strong> → {d.customerName} · Rider{" "}
              {d.riderName}
              {d.orderRef ? ` · Order ${d.orderRef}` : ""}
            </p>
            <p className="detail">
              Created {formatTime(d.createdAt)}
              {d.deliveredAt ? ` · Delivered ${formatTime(d.deliveredAt)}` : ""}
            </p>
          </article>
        ))
      )}

      <p>
        <Link href="/" className="link-btn">
          ← Back to my shop dashboard
        </Link>
      </p>
    </>
  );
}
