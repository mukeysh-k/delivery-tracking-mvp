"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PLANS } from "@/lib/plans";

const WA = "https://wa.me/919736400284?text=" + encodeURIComponent("Hi AayaKya, I want to know more about delivery tracking for my shop.");

/* ---------- small helpers ---------- */

function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const els = root.querySelectorAll(".mkt-reveal");
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("mkt-in"); io.unobserve(e.target); } }),
      { threshold: 0.12 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return ref;
}

export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="mkt-copy" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* clipboard unavailable */ }
    }}>{done ? "Copied ✓" : "Copy"}</button>
  );
}

export function SiteNav() {
  return (
    <header className="mkt-nav">
      <Link href="/" className="mkt-logo"><span className="mkt-logo-mark">➤</span> AayaKya</Link>
      <nav className="mkt-nav-links">
        <Link href="/#how">How it works</Link>
        <Link href="/#features">Features</Link>
        <Link href="/#developers">Developers</Link>
        <Link href="/docs">API Docs</Link>
        <Link href="/#pricing">Pricing</Link>
        <Link href="/#start" className="mkt-nav-cta">Log in / Start free</Link>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mkt-footer">
      <div className="mkt-wrap mkt-footer-grid">
        <div>
          <p className="mkt-logo"><span className="mkt-logo-mark">➤</span> AayaKya</p>
          <p>Live delivery tracking for local shops, restaurants and pharmacies. Your customer and rider need no app — just a link.</p>
        </div>
        <div>
          <h3>Product</h3>
          <Link href="/#how">How it works</Link>
          <Link href="/#features">Features</Link>
          <Link href="/#pricing">Pricing</Link>
          <Link href="/plans">Plans</Link>
        </div>
        <div>
          <h3>Developers</h3>
          <Link href="/docs">API documentation</Link>
          <Link href="/docs#webhooks">Webhooks</Link>
          <Link href="/integration">Integration page</Link>
        </div>
        <div>
          <h3>Contact</h3>
          <a href={WA} target="_blank" rel="noreferrer">WhatsApp us</a>
          <Link href="/#start">Register your shop</Link>
        </div>
      </div>
      <p className="mkt-footer-note">Made for small shops in India. Start free — no card needed.</p>
    </footer>
  );
}

/* ---------- hero animated phone ---------- */

const HERO_STEPS = [
  { label: "Delivery created", sub: "Shop sent two links on WhatsApp" },
  { label: "Location shared", sub: "Customer shared their home pin" },
  { label: "Rider started", sub: "Live GPS is on" },
  { label: "On the way · 1.2 km · ~5 min", sub: "Customer is watching live" },
  { label: "Delivered ✓", sub: "Completed with the customer's code" },
];

function HeroPhone() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % HERO_STEPS.length), 1800);
    return () => clearInterval(t);
  }, []);
  const pos = [
    { left: "12%", top: "68%" }, { left: "12%", top: "68%" },
    { left: "34%", top: "50%" }, { left: "62%", top: "34%" }, { left: "82%", top: "20%" },
  ][step];
  return (
    <div className="mkt-phone" aria-label="Animated demo of a delivery being tracked live">
      <div className="mkt-phone-notch" />
      <div className="mkt-phone-head"><span>➤ AayaKya</span><span className="mkt-live-dot">● LIVE</span></div>
      <div className="mkt-map">
        <svg viewBox="0 0 300 220" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0,60 H300 M0,130 H300 M0,190 H300 M60,0 V220 M150,0 V220 M235,0 V220" stroke="#d7e6dc" strokeWidth="10" fill="none" />
          <path d="M36,150 C110,150 120,95 185,80 C225,70 240,55 252,44" stroke="#0b6e4f" strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray="1 10" className="mkt-route-dash" />
        </svg>
        <span className="mkt-pin" style={{ left: "8%", top: "62%" }}>🏪</span>
        <span className="mkt-pin" style={{ left: "80%", top: "12%" }}>🏠</span>
        <span className="mkt-rider" style={pos}>🛵</span>
      </div>
      <div className="mkt-phone-status" key={step}>
        <strong>{HERO_STEPS[step].label}</strong>
        <span>{HERO_STEPS[step].sub}</span>
        {step === 4 && <span className="mkt-code-chip">Delivery code ✓ verified</span>}
      </div>
      <div className="mkt-dots">{HERO_STEPS.map((_, i) => <span key={i} className={i === step ? "on" : ""} />)}</div>
    </div>
  );
}

/* ---------- role tabs ---------- */

const ROLES = {
  shop: {
    tab: "🏪 Shop", title: "Create a delivery in 30 seconds",
    points: ["Enter customer and rider details — or tap a recent customer to repeat an order", "Send the customer link and rider link on WhatsApp in one tap", "Watch every delivery live, with today's summary on your dashboard"],
    screen: (<><p className="mkt-screen-title">Create delivery</p><div className="mkt-field">Customer · Priya Sharma</div><div className="mkt-field">Rider · Ramesh</div><div className="mkt-screen-btn">Create + send links</div><p className="mkt-screen-note">Today: 12 · Delivered: 9 · Active: 3</p></>),
  },
  customer: {
    tab: "🏠 Customer", title: "No app. Just open the link.",
    points: ["Share your location in one tap, adjust the pin if needed", "Watch the rider move live on the map with distance and time left", "Tell the rider your 4-digit code only when the order reaches you"],
    screen: (<><p className="mkt-screen-title">Your delivery is on the way</p><div className="mkt-screen-map">🛵 ┄┄┄ 🏠</div><p className="mkt-screen-note">1.2 km away · arriving in ~5 min</p><div className="mkt-screen-code">4 8 2 1</div><p className="mkt-screen-note">Your delivery code</p></>),
  },
  rider: {
    tab: "🛵 Rider", title: "Simple screen, clear directions",
    points: ["Open the link, tap Start — live GPS sharing begins", "See the customer's exact pin, route, distance and time left", "Chat with the customer and complete delivery with their code"],
    screen: (<><p className="mkt-screen-title">Deliver to Priya</p><div className="mkt-screen-map">🏪 ┄┄┄ 🛵 ┄ 🏠</div><p className="mkt-screen-note">Distance left: 1.2 km · ~5 min</p><div className="mkt-screen-btn">Start delivery</div></>),
  },
} as const;
type Role = keyof typeof ROLES;

function RoleTabs() {
  const [role, setRole] = useState<Role>("shop");
  const r = ROLES[role];
  return (
    <div>
      <div className="mkt-tabs" role="tablist" aria-label="Who uses AayaKya">
        {(Object.keys(ROLES) as Role[]).map((k) => (
          <button key={k} role="tab" aria-selected={role === k} className={role === k ? "on" : ""} onClick={() => setRole(k)}>{ROLES[k].tab}</button>
        ))}
      </div>
      <div className="mkt-role-grid" key={role}>
        <div className="mkt-role-copy">
          <h3>{r.title}</h3>
          <ul>{r.points.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
        <div className="mkt-phone mkt-phone-small"><div className="mkt-phone-notch" /><div className="mkt-phone-head"><span>➤ AayaKya</span></div><div className="mkt-screen">{r.screen}</div></div>
      </div>
    </div>
  );
}

/* ---------- live tracking preview ---------- */

const TRACK_STEPS = [
  { label: "Created", dist: "—", eta: "Waiting to start", left: "8%", top: "66%" },
  { label: "Location shared", dist: "3.4 km", eta: "~14 min", left: "8%", top: "66%" },
  { label: "Rider started", dist: "3.1 km", eta: "~13 min", left: "26%", top: "54%" },
  { label: "On the way", dist: "1.2 km", eta: "~5 min", left: "58%", top: "36%" },
  { label: "Delivered", dist: "0 km", eta: "Delivered ✓", left: "84%", top: "18%" },
];

function TrackingPreview() {
  const [step, setStep] = useState(2);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setStep((s) => (s + 1) % TRACK_STEPS.length), 2000);
    return () => clearInterval(t);
  }, [playing]);
  const s = TRACK_STEPS[step];
  return (
    <div className="mkt-track">
      <div className="mkt-map mkt-map-big">
        <svg viewBox="0 0 600 300" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0,80 H600 M0,170 H600 M0,250 H600 M110,0 V300 M300,0 V300 M470,0 V300" stroke="#d7e6dc" strokeWidth="14" fill="none" />
          <path d="M55,205 C200,205 230,130 360,105 C450,88 500,70 520,52" stroke="#0b6e4f" strokeWidth="6" fill="none" strokeLinecap="round" strokeDasharray="1 12" className="mkt-route-dash" />
        </svg>
        <span className="mkt-pin" style={{ left: "5%", top: "60%" }}>🏪 Shop</span>
        <span className="mkt-pin" style={{ left: "84%", top: "10%" }}>🏠 Home</span>
        <span className="mkt-rider mkt-rider-big" style={{ left: s.left, top: s.top }}>🛵</span>
        <div className="mkt-track-badge"><strong>{s.label}</strong><span>{s.dist} · {s.eta}</span></div>
      </div>
      <div className="mkt-track-controls">
        <button type="button" className="mkt-play" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause preview" : "Play preview"}>{playing ? "⏸ Pause" : "▶ Play"}</button>
        <div className="mkt-steps">
          {TRACK_STEPS.map((st, i) => (
            <button key={st.label} type="button" className={i === step ? "on" : i < step ? "done" : ""} onClick={() => { setStep(i); setPlaying(false); }}>
              <span className="mkt-step-dot">{i < step ? "✓" : i + 1}</span>{st.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- features ---------- */

const FEATURES = [
  ["🗺️", "Live map tracking", "Shop and customer watch the rider move on a live map, with road distance and time left. No more \"where has he reached?\" calls."],
  ["🔗", "No app needed", "Customer and rider just open a link in their phone browser. Nothing to install, no sign-up for them."],
  ["💬", "WhatsApp share", "Send the customer and rider links on WhatsApp in one tap, with a ready message. The delivery code is never in the message."],
  ["🗨️", "In-delivery chat", "Customer, rider and shop can chat inside the delivery — \"I am at the gate\", \"Please come down\" — without sharing phone numbers."],
  ["🔐", "Delivery code proof", "The rider completes delivery only with the customer's 4-digit code. Time and final location are saved as proof."],
  ["🔁", "Repeat customers", "Recent customers and riders appear as one-tap chips, so repeat orders take seconds to create."],
  ["📊", "Today's summary", "See today's total, delivered, active and average delivery time at a glance on your dashboard."],
  ["📱", "Installable app", "Add AayaKya to your phone home screen like an app — fast to open, works like a normal app."],
] as const;

function FeatureCards() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="mkt-features">
      {FEATURES.map(([icon, title, body], i) => (
        <button key={title} type="button" className={`mkt-feature ${open === i ? "open" : ""}`} onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
          <span className="mkt-feature-icon">{icon}</span>
          <span className="mkt-feature-title">{title}<span className="mkt-feature-chev">{open === i ? "−" : "+"}</span></span>
          {open === i && <span className="mkt-feature-body">{body}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------- developers ---------- */

const CODE_TABS = [
  {
    id: "create", label: "Create delivery",
    req: `curl -X POST https://delivery-tracking-mvp.vercel.app/api/v1/deliveries \\
  -H "Authorization: Bearer $AAYAKYA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "external_id": "ORDER-1042",
    "customer_name": "Priya Sharma",
    "customer_mobile": "9876543210",
    "rider_name": "Ramesh",
    "rider_mobile": "9812345678",
    "drop_note": "House 12, near temple"
  }'`,
    res: `{
  "created": true,
  "delivery": {
    "id": "DLV-8K2P4Q",
    "external_id": "ORDER-1042",
    "status_key": "created",
    "customer_link": "https://…/c/<token>",
    "rider_link": "https://…/r/<token>"
  }
}`,
  },
  {
    id: "get", label: "Get status",
    req: `curl https://delivery-tracking-mvp.vercel.app/api/v1/deliveries/ORDER-1042 \\
  -H "Authorization: Bearer $AAYAKYA_API_KEY"

# Use your own order id, or the AayaKya id (DLV-XXXXXX)`,
    res: `{
  "delivery": {
    "id": "DLV-8K2P4Q",
    "external_id": "ORDER-1042",
    "status": "On the way",
    "status_key": "on_the_way",
    "rider_lat": 32.219, "rider_lng": 76.323,
    "rider_sharing": true
  }
}`,
  },
  {
    id: "cancel", label: "Cancel",
    req: `curl -X POST https://delivery-tracking-mvp.vercel.app/api/v1/deliveries/ORDER-1042/cancel \\
  -H "Authorization: Bearer $AAYAKYA_API_KEY"

# Safe to call twice — cancelling again returns 200`,
    res: `{
  "delivery": {
    "id": "DLV-8K2P4Q",
    "external_id": "ORDER-1042",
    "status": "Cancelled",
    "status_key": "cancelled"
  }
}`,
  },
  {
    id: "webhook", label: "Webhook",
    req: `// AayaKya POSTs this to your server on every status change
// Headers: X-AayaKya-Event-Id, X-AayaKya-Timestamp,
// X-AayaKya-Signature: sha256=<HMAC of "timestamp.rawBody">

// Events: delivery.created, delivery.location_shared,
// delivery.rider_started, delivery.on_the_way,
// delivery.delivered, delivery.cancelled`,
    res: `{
  "id": "9b1f…-uuid",
  "type": "delivery.delivered",
  "created_at": "2026-12-31T10:42:00.000Z",
  "data": {
    "delivery": {
      "id": "DLV-8K2P4Q",
      "external_id": "ORDER-1042",
      "status_key": "delivered"
    }
  }
}`,
  },
] as const;

function DevPlayground() {
  const [tab, setTab] = useState<(typeof CODE_TABS)[number]["id"]>("create");
  const active = CODE_TABS.find((t) => t.id === tab) ?? CODE_TABS[0];
  return (
    <div className="mkt-code">
      <div className="mkt-code-tabs" role="tablist" aria-label="API examples">
        {CODE_TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      <div className="mkt-code-grid" key={active.id}>
        <div>
          <div className="mkt-code-head"><span>Request</span><CopyButton text={active.req} /></div>
          <pre>{active.req}</pre>
        </div>
        <div>
          <div className="mkt-code-head"><span>Response</span><CopyButton text={active.res} /></div>
          <pre>{active.res}</pre>
        </div>
      </div>
    </div>
  );
}

/* ---------- pricing ---------- */

const PLAN_COPY: Record<string, { tagline: string; features: string[] }> = {
  free: { tagline: "To get started", features: ["3 deliveries / day", "Live tracking map + ETA", "Customer & rider links (no app)", "In-delivery chat", "Delivery code proof"] },
  starter: { tagline: "Small kirana / pharmacy", features: ["15 deliveries / day (~450/month)", "Everything in Free", "Saved customers & riders (1-tap repeat)", "Today's summary dashboard", "Installable app (PWA)"] },
  growth: { tagline: "Restaurant / busy pharmacy", features: ["Unlimited deliveries", "Everything in Starter", "Multiple riders", "Daily / monthly reports", "Priority WhatsApp support"] },
  api: { tagline: "Automatic tracking from your website/app", features: ["Unlimited deliveries", "Create deliveries by API — no double entry", "Customer + rider links in the API response", "Signed webhooks on every status change", "API keys + webhook setup from the Integration page"] },
};

function Pricing() {
  const [yearly, setYearly] = useState(false);
  return (
    <div>
      <div className="mkt-toggle" role="group" aria-label="Billing period">
        <button type="button" className={!yearly ? "on" : ""} onClick={() => setYearly(false)}>Monthly</button>
        <button type="button" className={yearly ? "on" : ""} onClick={() => setYearly(true)}>Yearly · 2 months free</button>
      </div>
      <div className="mkt-plans">
        {PLANS.map((p) => {
          const price = yearly ? p.yearly : p.monthly;
          const copy = PLAN_COPY[p.id];
          return (
            <article key={p.id} className={`mkt-plan ${p.id === "api" ? "highlight" : ""}`}>
              {p.id === "api" && <span className="mkt-plan-badge">For integrations</span>}
              <h3>{p.emoji} {p.name}</h3>
              <p className="mkt-plan-tag">{copy.tagline}</p>
              <p className="mkt-price" key={String(yearly)}>₹{price.toLocaleString("en-IN")}<span>{price === 0 ? " forever" : yearly ? " / year" : " / month"}</span></p>
              <p className="mkt-plan-limit">{p.dailyLimit === null ? "Unlimited deliveries" : `${p.dailyLimit} deliveries / day`}</p>
              <ul>{copy.features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
              <Link className={`mkt-btn ${p.id === "api" ? "mkt-btn-primary" : "mkt-btn-ghost"}`} href={p.id === "api" ? "/docs" : "/#start"}>
                {p.id === "api" ? "Read API docs" : p.id === "free" ? "Start free" : "Choose " + p.name}
              </Link>
            </article>
          );
        })}
      </div>
      <p className="mkt-note">Pilot shops get the first month on Growth free. Payment is simple UPI for now — <Link href="/plans">see full plan details</Link>.</p>
    </div>
  );
}

/* ---------- FAQ ---------- */

const FAQS = [
  ["Does my customer need to install an app?", "No. The customer and rider just open a link in their phone browser. Only the shop has an account, and the shop can optionally install AayaKya like an app."],
  ["How does the delivery code work?", "The customer's link shows a 4-digit code. The rider never sees it. On arrival, the customer tells the code to the rider, who enters it to complete the delivery. Time and final location are saved as proof."],
  ["Can AayaKya integrate with my website or app?", "Yes. With the API plan, your system creates a delivery with one API call when an order is ready, gets the customer and rider tracking links back, and receives status updates by webhook. See the developer docs."],
  ["What if my server is down when a webhook is sent?", "The event is saved safely and retried with increasing gaps — up to 8 attempts over about a day. Nothing is lost, and every webhook is signed so your developer can verify it really came from AayaKya."],
  ["What if my system retries creating a delivery?", "Send your order id as external_id. A retry returns the same delivery instead of creating a duplicate — one order id always means one delivery."],
  ["How much does it cost to start?", "Free. The Free plan gives 3 deliveries a day with live tracking, chat and code proof. No card needed. Paid plans start at ₹299/month when you grow."],
] as const;

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="mkt-faq">
      {FAQS.map(([q, a], i) => (
        <div key={q} className={`mkt-faq-item ${open === i ? "open" : ""}`}>
          <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>{q}<span>{open === i ? "−" : "+"}</span></button>
          {open === i && <p>{a}</p>}
        </div>
      ))}
    </div>
  );
}

/* ---------- page ---------- */

export default function MarketingHome({ authSection }: { authSection: ReactNode }) {
  const ref = useReveal();
  return (
    <div className="mkt" ref={ref}>
      <SiteNav />
      <section className="mkt-hero mkt-wrap">
        <div className="mkt-hero-copy">
          <p className="mkt-eyebrow">Live delivery tracking for local shops</p>
          <h1>Your customer asks “Aaya kya?”<br />Now they can see it live.</h1>
          <p className="mkt-lead">Create a delivery, send two links on WhatsApp, and everyone watches the rider live on a map — customer, rider and shop. No app for your customer or rider.</p>
          <div className="mkt-cta-row">
            <Link className="mkt-btn mkt-btn-primary" href="#start">Start free</Link>
            <Link className="mkt-btn mkt-btn-ghost" href="#how">See how it works ↓</Link>
          </div>
          <p className="mkt-note">Free plan · 3 deliveries/day · No card needed</p>
        </div>
        <HeroPhone />
      </section>

      <section id="how" className="mkt-section mkt-wrap mkt-reveal">
        <h2>One delivery, three simple screens</h2>
        <p className="mkt-sub">Tap a role to see exactly what each person sees.</p>
        <RoleTabs />
      </section>

      <section className="mkt-section mkt-wrap mkt-reveal">
        <h2>Watch a delivery, step by step</h2>
        <p className="mkt-sub">This is what your customer sees — live rider, distance and time left. Press pause, or jump to any step.</p>
        <TrackingPreview />
      </section>

      <section id="features" className="mkt-section mkt-wrap mkt-reveal">
        <h2>Everything a small shop needs</h2>
        <p className="mkt-sub">Tap any feature to see how it helps.</p>
        <FeatureCards />
      </section>

      <section id="developers" className="mkt-section mkt-dev">
        <div className="mkt-wrap mkt-reveal">
          <p className="mkt-eyebrow">For developers</p>
          <h2>Add live tracking to your own website or app</h2>
          <p className="mkt-sub">Already take orders online? One API call when an order is ready — AayaKya returns the customer tracking link and rider link, and pushes every status change to your server by signed webhook.</p>
          <div className="mkt-dev-points">
            <div><strong>1 API call</strong><span>Create a delivery from your server with your order id.</span></div>
            <div><strong>Links returned</strong><span>Send the customer and rider links your way — WhatsApp, SMS or your app.</span></div>
            <div><strong>Webhook status</strong><span>Started, on the way, delivered — pushed to you, signed and retried if your server is down.</span></div>
            <div><strong>Retry-safe</strong><span>Same order id retried? Same delivery back. Duplicates are not possible.</span></div>
          </div>
          <DevPlayground />
          <div className="mkt-cta-row">
            <Link className="mkt-btn mkt-btn-primary" href="/docs">Read the API documentation</Link>
            <a className="mkt-btn mkt-btn-ghost" href={WA} target="_blank" rel="noreferrer">Talk to us on WhatsApp</a>
          </div>
        </div>
      </section>

      <section id="pricing" className="mkt-section mkt-wrap mkt-reveal">
        <h2>Simple pricing</h2>
        <p className="mkt-sub">Start free. Upgrade only when your deliveries grow.</p>
        <Pricing />
      </section>

      <section className="mkt-section mkt-wrap mkt-reveal">
        <h2>Common questions</h2>
        <Faq />
      </section>

      <section id="start" className="mkt-section mkt-wrap mkt-reveal">
        <h2>Register your shop — or log in</h2>
        <p className="mkt-sub">Create your free shop account in one minute. New shops are approved by our team, usually within a few hours.</p>
        <div className="mkt-auth">{authSection}</div>
      </section>

      <section className="mkt-final mkt-wrap mkt-reveal">
        <h2>Stop answering “Aaya kya?” on calls.</h2>
        <p>Let your customer watch the delivery live instead.</p>
        <div className="mkt-cta-row mkt-cta-center">
          <Link className="mkt-btn mkt-btn-primary" href="#start">Register your shop</Link>
          <a className="mkt-btn mkt-btn-whatsapp" href={WA} target="_blank" rel="noreferrer">WhatsApp us</a>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
