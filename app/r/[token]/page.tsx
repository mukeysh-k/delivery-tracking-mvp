"use client";

import { use, useEffect, useState } from "react";
import { Brand, LinkNotFound } from "@/components/ui";
import { getStore } from "@/lib/store";
import type { TokenLookup } from "@/lib/types";

export default function RiderLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [found, setFound] = useState<TokenLookup | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      setFound(await getStore().findByToken("rider", decodeURIComponent(token)));
      setLoading(false);
    })();
  }, [token]);

  if (loading) return <p className="loading">Loading your delivery job…</p>;
  if (!found) return <LinkNotFound />;

  const { delivery: d, shop } = found;
  // NOTE: the delivery code is intentionally never rendered here.
  // The customer gives it to the rider on arrival (Feature 6).
  return (
    <>
      <Brand subtitle={`Delivery job from ${shop?.name ?? "the shop"}`} />
      <section className="card">
        <div className="delivery-head">
          <span className="delivery-id">{d.id}</span>
          <span className="status-pill">{d.status}</span>
        </div>
        <p className="detail">
          <strong>Customer</strong> {d.customerName}
        </p>
        <p className="detail">
          <strong>Pickup</strong> {d.pickupNote}
        </p>
        <p className="detail">
          <strong>Drop</strong> {d.dropNote}
        </p>
        {d.orderRef && (
          <p className="detail">
            <strong>Order ref</strong> {d.orderRef}
          </p>
        )}
        <div className="coming-next">
          <strong>Location &amp; directions coming next</strong>
          Soon this page will show the customer location, open directions, and
          share your live GPS with the shop and customer. (Features 2–3)
        </div>
      </section>
      <p className="footer-note">
        Ask the customer for their 4-digit delivery code when you hand over the
        delivery.
      </p>
    </>
  );
}
