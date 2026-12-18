"use client";

import { use, useEffect, useState } from "react";
import { Brand, LinkNotFound } from "@/components/ui";
import { getStore } from "@/lib/store";
import type { TokenLookup } from "@/lib/types";

export default function CustomerLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [found, setFound] = useState<TokenLookup | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      setFound(await getStore().findByToken("customer", decodeURIComponent(token)));
      setLoading(false);
    })();
  }, [token]);

  if (loading) return <p className="loading">Loading your delivery…</p>;
  if (!found) return <LinkNotFound />;

  const { delivery: d, shop } = found;
  return (
    <>
      <Brand subtitle={`Your delivery from ${shop?.name ?? "the shop"}`} />
      <section className="card">
        <div className="delivery-head">
          <span className="delivery-id">{d.id}</span>
          <span className="status-pill">{d.status}</span>
        </div>
        <p className="detail">
          <strong>Shop</strong> {shop?.name ?? "—"}
        </p>
        <p className="detail">
          <strong>Rider</strong> {d.riderName}
        </p>
        <div className="code-box">
          <div className="code">{d.code}</div>
          <p>
            Your delivery code. Give this code to the rider only when your
            delivery arrives.
          </p>
        </div>
        <div className="coming-next">
          <strong>Live tracking coming next</strong>
          Soon this page will ask you to share your location and show the rider
          live on a map. (Features 2–4)
        </div>
      </section>
      <p className="footer-note">No app needed — this link is your delivery page.</p>
    </>
  );
}
