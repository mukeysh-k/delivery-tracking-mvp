# Delivery Tracking MVP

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
via API/webhook (Feature 9).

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
| Showing the map | Google Maps JavaScript API | 70,000 free map loads/month in India |
| Road distance and ETA | Google Routes API (Compute Routes) | 70,000 free calls/month in India, then $1.50 per 1,000 |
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

🚧 **Feature 1 rebuilt in Next.js, demo mode** — shop sign-up/login, create
delivery, customer + rider links, dashboard. The frontend is Next.js
(App Router + TypeScript) as agreed. Data is still saved in the browser's
`localStorage` on one device only, because no Supabase project exists yet —
so links open only on that same device/browser until Supabase is connected.
Location, maps and live tracking are placeholders (Features 2–4).
Feature 1 still needs a real-phone test before it counts as done.

### Next step: connect Supabase (free)

1. Create a free project at supabase.com (Mukeysh's account).
2. In the Supabase dashboard, open **SQL Editor**, paste
   [`supabase/schema.sql`](supabase/schema.sql), and run it. It creates the
   `shops` and `deliveries` tables, Row Level Security (a shop sees only
   its own deliveries), and the secure token-lookup function customer/rider
   links use without login — the rider result never includes the code.
3. Copy `.env.example` to `.env.local` and fill in
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   (Project Settings → API). Never commit `.env.local`.
4. Then the demo data layer (`lib/demo-store.ts`) is swapped for the
   Supabase implementation behind the same interface (`lib/types.ts`),
   and links work on any phone.

**Login decision for Mukeysh:** the user story says shop account "with my
mobile number". Supabase phone-OTP login needs a paid SMS provider, which
breaks free-first. Recommended: mobile number as the shop identity +
password via Supabase Auth. This is flagged, not silently changed — the
user story stays as written until Mukeysh decides.

## Run / test locally

```bash
npm install
npm run dev        # open http://127.0.0.1:3000/
npm test           # logic tests (IDs, codes, tokens, validation, rejection)
npm run typecheck
npm run build      # production build
npm run start      # serve the production build
```

Test flow: create a shop account (shop name + mobile) → **Create delivery**
→ copy/open the customer link and rider link → check the customer page shows
the 4-digit code and the rider page does not → change one character in a
link and confirm "Link not found" → log out and log in again with the mobile.

### Hosting note

Use a Next.js-friendly free host — **Vercel** or **Cloudflare** — so the
`/c/[token]` and `/r/[token]` routes work as real URLs. GitHub Pages only
serves static files; it would need a static export and the token routes
would need workarounds, so it is not recommended for this app.

## Project layout

- `app/page.tsx` — shop sign-up/login + dashboard (`/`)
- `app/new/page.tsx` — create delivery (`/new`)
- `app/c/[token]/page.tsx` — customer link page, no login, shows the code
- `app/r/[token]/page.tsx` — rider link page, no login, never shows the code
- `app/layout.tsx`, `app/globals.css` — shell, demo banner, mobile-first styles
- `components/ui.tsx` — shared UI (brand, delivery card, copy/WhatsApp actions)
- `lib/types.ts` — typed data-layer contract pages depend on
- `lib/demo-store.ts` — demo `localStorage` implementation, clearly labelled
- `lib/supabase.ts` — Supabase client from env vars, unused until keys exist
- `lib/store.ts` — picks demo vs Supabase store
- `lib/ids.ts` — delivery IDs, codes, tokens, mobile validation
- `supabase/schema.sql` — tables, RLS policies, token-lookup RPC, ready to run
- `tests/store.test.ts` — Feature 1 logic tests (`npm test`)
- `.env.example` — empty Supabase / Google Maps placeholders, no secrets
