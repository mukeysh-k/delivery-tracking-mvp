# AayaKya — delivery tracking MVP

A **delivery-tracking-only** product for small vendors in India — local shops,
restaurants, and pharmacies. No order management: the shop already has orders
(on paper, WhatsApp, or another app). This product only answers one question
for everyone: **where is the delivery right now?**

## The idea in 4 steps

1. **Shop creates a delivery** and gets two links — one for the customer, one
   for the rider.
2. **Customer opens their link** (no app install) and shares their location.
3. **Rider opens their link** and shares live GPS from the phone browser.
4. **Shop and customer watch the rider live on a map**, with distance and ETA,
   until the delivery is completed with a delivery code.

It can also integrate with apps that already take orders but have no tracking,
via API/webhook (Feature 9 — see `docs/API.md`).

## Who it is for

- **Shop owner** — local shop, restaurant, or pharmacy sending its own rider.
- **Customer** — wants to know when the delivery will reach, without calling.
- **Rider** — wants the customer's exact location and simple directions.
- **Integrating app** — an existing ordering app that wants tracking added.

## Free-first stack

The MVP is designed to run at **₹0/month** on free tiers until real usage
proves the product:

| Job | What we use | Cost |
|---|---|---|
| Frontend | Next.js (App Router, TypeScript, PWA-ready) | Free / open source |
| Rider's location | Phone GPS via browser Geolocation API | Free |
| Sending it live to shop + customer | Supabase Realtime | Free up to 2M messages/month, then from the $25 plan |
| Showing the map | OpenStreetMap + Leaflet (decided 2026-12-18: no Google billing card) | Free, no key, no card |
| Road distance and ETA | OpenRouteService (OSM routing, decided 2026-12-18) | Free key, no card, ~2,000 req/day; no live traffic |
| Turn-by-turn directions | Link that opens the Google Maps app | Free |
| Database + shop login | Supabase (Postgres + Auth) | Free tier |
| Hosting | Vercel or Cloudflare (Next.js-friendly) | Free tier |

### Free-tier traps we design around

- **Routes quota runs out first** if ETA is refreshed too often. Call it at
  the start, then every 2–3 minutes or after the rider moves ~500 m, and
  estimate ETA locally in between.
- **Location updates every 5–10 seconds**, not every second, to stay inside
  Supabase's 2M Realtime messages/month.
- **Supabase free projects pause after ~1 week of inactivity** and have no
  automatic backups — fine for a pilot with daily use; export data regularly.
- **SMS / WhatsApp Business messaging is not free.** Use `wa.me` share links
  (the shop taps to send) and show the delivery code on the customer's page
  instead of sending an OTP by SMS.
- **Browser GPS pauses** when the rider locks the screen or switches apps.
  The rider page needs a keep-screen-awake mode and a simple distance view,
  and this must be tested with a real rider early.
- Google still needs a billing account and API key inside the free quota —
  set hard quota caps and budget alerts so it can never surprise-charge.

No accounts or keys exist yet. Nothing in this repo contains secrets; keys
will live in environment/config files that are never committed.

## How we build: user stories first, feature by feature

1. **[User stories](docs/USER-STORIES.md)** — what each person needs, with
   acceptance criteria, for all 9 features. We agree these before coding.
2. **[Feature build order](docs/FEATURES.md)** — one feature at a time, each
   finished and tested before the next starts:

   1. Shop account + create delivery + customer/rider links
   2. Customer shares location
   3. Rider live GPS
   4. Live map for shop and customer
   5. Distance + ETA
   6. Status + delivery code proof
   7. In-delivery chat
   8. WhatsApp share links
   9. API / webhook for integrating apps

## Status

✅ **Features 1–8 done** (core loop, chat, WhatsApp share — phone tested).
🛠 **Feature 9 API/webhook built 2026-12-31** for the first integrating
client: per-shop API keys, idempotent create/get/cancel API, signed webhooks
with retries, `/integration` page, developer docs in `docs/API.md`.
**Not live end-to-end until** `supabase/feature9-api.sql` is run once in the
Supabase SQL Editor (API routes return a clean 503 before that) and the live
test in `docs/API.md` passes. **Pilot phase**: one real shop, see
`docs/PILOT.md`. Next.js + Supabase — shop sign-up/login
(mobile + password), create delivery, customer + rider links, dashboard.
The free Supabase project exists and `supabase/schema.sql` has been run:
anonymous table access is denied, and a live end-to-end check
(`scripts/verify-supabase.ts`: sign-up, create delivery, customer/rider
token views, tamper rejection, login again) passes 9/9 (2026-12-18). With `NEXT_PUBLIC_SUPABASE_URL` /
`NEXT_PUBLIC_SUPABASE_ANON_KEY` set (`.env.local` locally, host env vars in
production) the app uses Supabase Auth + Postgres; without them it falls
back to clearly-labelled demo mode. Location, maps and live tracking are
placeholders (Features 2–4). Feature 1 still needs a real-phone,
cross-device test before it counts as done.

**One dashboard setting is required (done on Mukeysh's project):**
Authentication → Providers → Email → **"Confirm email" OFF**. Shop login is mobile + password to stay free-first
(phone OTP needs a paid SMS provider); the mobile maps to an internal
synthetic email in Supabase Auth, so a confirmation mail could never
arrive. Trade-off: no email password-reset for shops yet — a forgotten
password needs a manual reset until a real email/OTP flow is added.

## Run / test locally

```bash
npm install
npm run dev        # open http://127.0.0.1:3000/
npm test           # logic tests (IDs, codes, tokens, validation, rejection)
npm run typecheck
npm run build      # production build
npm run start      # serve the production build
```

Test flow: create a shop account (shop name + mobile + password) → **Create delivery**
→ copy/open the customer link and rider link → check the customer page shows
the 4-digit code and the rider page does not → change one character in a
link and confirm "Link not found" → log out and log in again with mobile + password.

### Hosting: Vercel (live)

Production: https://delivery-tracking-mvp.vercel.app
(Vercel project `delivery-tracking-mvp`, git-linked to this repo's `main`;
every push auto-deploys. Env vars `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` are set for Production in Vercel.)

Cloudflare Workers config (`wrangler.jsonc`, OpenNext adapter) remains in
the repo as an unused fallback: `npm run deploy` ships there instead.

## Project layout

- `app/page.tsx` — marketing home for logged-out visitors (register/login embedded at `#start`) + shop dashboard when logged in (`/`)
- `components/Marketing.tsx` — interactive marketing site (animated demo, role tabs, tracking preview, pricing, FAQ)
- `app/docs/page.tsx` + `components/Docs.tsx` — developer API documentation (`/docs`)
- `app/new/page.tsx` — create delivery (`/new`)
- `app/c/[token]/page.tsx` — customer link page, no login, shows the code
- `app/r/[token]/page.tsx` — rider link page, no login, never shows the code
- `app/layout.tsx`, `app/globals.css` — shell, demo banner, mobile-first styles
- `components/ui.tsx` — shared UI (brand, delivery card, copy/WhatsApp actions)
- `lib/types.ts` — typed data-layer contract pages depend on
- `lib/demo-store.ts` — demo `localStorage` implementation, clearly labelled
- `lib/supabase.ts` — Supabase client from env vars
- `lib/supabase-store.ts` — Supabase Auth + Postgres implementation (mobile + password)
- `lib/store.ts` — picks demo vs Supabase store
- `lib/ids.ts` — delivery IDs, codes, tokens, mobile validation
- `supabase/schema.sql` — tables, RLS policies, token-lookup RPC, ready to run
- `supabase/feature9-api.sql` — Feature 9 migration (run once in SQL Editor)
- `docs/API.md` — developer guide for integrating apps
- `app/api/v1/` — public API routes; `app/integration/` — shop key/webhook page
- `tests/store.test.ts` — Feature 1 logic tests (`npm test`)
- `.env.example` — empty Supabase / Google Maps placeholders, no secrets
