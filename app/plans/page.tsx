"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BrandBar, LoadingScreen } from "@/components/ui";
import { getStore } from "@/lib/store";
import { PLANS, planUsage, type PlanUsage } from "@/lib/plans";
import type { Shop } from "@/lib/types";

// Upgrade contact: AayaKya owner on WhatsApp. Change here if needed.
const UPGRADE_WHATSAPP = "919736400284";

export default function PlansPage() {
  const [shop, setShop] = useState<Shop | null>(null);
  const [usage, setUsage] = useState<PlanUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [yearly, setYearly] = useState(false);

  useEffect(() => {
    void (async () => {
      const current = await getStore().currentShop().catch(() => null);
      setShop(current);
      if (current) {
        const deliveries = await getStore().listDeliveries(current.id).catch(() => []);
        setUsage(planUsage(current.plan, current.planExpiresAt, deliveries));
      }
      setLoading(false);
    })();
  }, []);

  if (loading) return <LoadingScreen label="Loading plans…" />;

  return (
    <>
      <BrandBar />
      <p>
        <Link href="/" className="link-btn">
          ← Back to deliveries
        </Link>
      </p>
      <h1>Plans</h1>
      <p className="subtitle">
        Free me roz 3 delivery. Zyada chahiye to chhota sa monthly plan —
        koi hidden charge nahi.
      </p>

      {shop && usage && (
        <div className="success">
          {shop.name} · <strong>{usage.plan.name} plan</strong> · aaj{" "}
          {usage.usedToday}
          {usage.plan.dailyLimit === null
            ? " delivery (unlimited)"
            : `/${usage.plan.dailyLimit} delivery use ho gayi`}
          {shop.planExpiresAt &&
            ` · plan ${new Date(shop.planExpiresAt).toLocaleDateString("en-IN")} tak`}
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Billing period">
        <button
          type="button"
          role="tab"
          aria-selected={!yearly}
          className={`tab-btn ${!yearly ? "active" : ""}`}
          onClick={() => setYearly(false)}
        >
          Monthly
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={yearly}
          className={`tab-btn ${yearly ? "active" : ""}`}
          onClick={() => setYearly(true)}
        >
          Yearly · 2 mahine free
        </button>
      </div>

      {PLANS.map((plan) => {
        const isCurrent = usage?.plan.id === plan.id;
        const price = yearly ? plan.yearly : plan.monthly;
        const upgradeText = encodeURIComponent(
          `Namaste, mujhe AayaKya ka ${plan.name} plan (${yearly ? "yearly" : "monthly"} ₹${price}) lena hai.${shop ? ` Shop: ${shop.name} (${shop.mobile})` : ""}`,
        );
        return (
          <section key={plan.id} className={`card plan-card ${isCurrent ? "plan-current" : ""}`}>
            <div className="plan-head">
              <h2>
                {plan.emoji} {plan.name}
              </h2>
              {isCurrent && <span className="plan-badge">Current plan</span>}
            </div>
            <p className="plan-price">
              ₹{price.toLocaleString("en-IN")}
              <span className="hint">{price === 0 ? " hamesha" : yearly ? " / year" : " / month"}</span>
            </p>
            <p className="subtitle" style={{ margin: "0 0 10px" }}>
              {plan.tagline} ·{" "}
              {plan.dailyLimit === null
                ? "Unlimited delivery"
                : `${plan.dailyLimit} delivery/day`}
            </p>
            <ul className="plan-features">
              {plan.features.map((f) => (
                <li key={f}>✓ {f}</li>
              ))}
            </ul>
            {plan.id !== "free" && !isCurrent && (
              <a
                className="btn btn-primary"
                href={`https://wa.me/${UPGRADE_WHATSAPP}?text=${upgradeText}`}
                target="_blank"
                rel="noreferrer"
              >
                WhatsApp par upgrade karo
              </a>
            )}
            {plan.id === "free" && !shop && (
              <Link className="btn btn-primary" href="/">
                Free shuru karo
              </Link>
            )}
          </section>
        );
      })}

      <section className="card plan-card">
        <h2>🔌 API integration</h2>
        <p className="subtitle" style={{ margin: 0 }}>
          Apni website/app hai? API plan se delivery automatic banegi —
          API key aur webhook setup ke liye{" "}
          <Link href="/integration" className="link-btn">
            Integration page →
          </Link>
        </p>
      </section>

      <p className="footer-note">
        Payment abhi UPI se hota hai, WhatsApp par baat karke. Plan activate
        hote hi limit badh jayegi. Chalti delivery kabhi nahi rukti.
      </p>
    </>
  );
}
