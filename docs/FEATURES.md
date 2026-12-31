# Feature Build Order

We build **one feature at a time**. A feature is done only when its acceptance
criteria in [USER-STORIES.md](USER-STORIES.md) pass on a real phone. Then we
start the next one.

| # | Feature | Who it serves | Depends on | Status |
|---|---|---|---|---|
| 1 | Shop account + create delivery + customer/rider links | Shop, customer, rider | — | ✅ Done — live on Vercel, real-phone tested by Mukeysh 2026-12-18 |
| 2 | Customer shares location | Customer, rider | 1 | ✅ Done — live-verified 12/12, real-phone tested by Mukeysh 2026-12-18 |
| 3 | Rider live GPS | Rider, shop | 1 | ✅ Done — live-verified 15/15, real-ride tested by Mukeysh 2026-12-18 |
| 4 | Live map for shop and customer | Customer, shop | 2, 3 | ✅ Done — OpenStreetMap, phone tested by Mukeysh 2026-12-18 |
| 5 | Distance + ETA | Customer, shop, rider | 4 | ✅ Done — road ETA live, phone tested by Mukeysh 2026-12-18 |
| 6 | Status + delivery code proof | Shop, rider, customer | 1, 3 | ✅ Done — live-verified 17/17, phone tested by Mukeysh 2026-12-19 |
| 7 | In-delivery chat | Customer, rider, shop | 1 | ✅ Done — phone tested 2026-12-19 |
| 8 | WhatsApp share links | Shop | 1 | ✅ Done — phone tested 2026-12-19 |
| 9 | API / webhook for integrating apps | Integrating app | 1, 6 | 🛠 Built 2026-12-31 — pending one-time SQL run + live client test |

## Feature 1 — Shop account + create delivery + links

- **Scope:** shop sign-up/login, create-delivery form (customer, rider,
  pickup/drop notes, optional order reference), delivery ID + 4-digit code,
  unguessable customer/rider links, dashboard list with status, customer and
  rider link pages showing delivery details.
- **Not yet:** location sharing, maps, live tracking (placeholders only).
- **Acceptance test:** shop signs up on a phone, creates a delivery, opens
  both links, and sees the right details on each; a tampered link is rejected.

## Feature 2 — Customer shares location

- **Scope:** "Share my location" on the customer link, permission handling,
  pin adjustment, saving the location to the delivery, rider sees the pin and
  a Google Maps directions link, shop sees "Location shared".
- **Acceptance test:** customer shares location from their phone; rider link
  shows the pin and opens correct directions in the Google Maps app.
- **Built:** one-tap GPS share with spinner, permission-denied guidance +
  manual pin drop, draggable pin adjustment (OpenStreetMap/Leaflet, free, no
  key — Feature 4 live map also OpenStreetMap, decided 2026-12-18; directions open in
  the Google Maps app), pin saved via token-only `set_customer_location`
  RPC, status Created → Location shared, shop dashboard "Location shared ✓"
  + View pin, rider directions link, customer can update the pin.

## Feature 3 — Rider live GPS

- **Scope:** "Start delivery" on the rider link, browser Geolocation updates
  every 5–10 s to Supabase, keep-screen-awake, stale-location detection,
  stop sharing on completion.
- **Acceptance test:** real ride with a real phone — updates keep flowing,
  pausing is detected when the screen locks, battery/data use is acceptable.
- **Built:** "Start delivery" streams GPS every ~7 s via token-only
  `set_rider_location` RPC (status → Rider started, blocked after
  Delivered/Cancelled), keep-screen-awake wake lock + lock/switch warning,
  Stop sharing, straight-line distance to customer on rider page, customer
  page + shop dashboard auto-refresh with live/paused (>60 s stale)/
  stopped last-seen states.

## Feature 4 — Live map for shop and customer

- **Scope:** OpenStreetMap/Leaflet map on customer link and shop dashboard,
  customer + rider pins, live marker movement (polling first, Supabase
  Realtime if needed), "not started yet" and "location paused" states.
  Decided 2026-12-18 by Mukeysh: OpenStreetMap over Google Maps to stay
  ₹0 with no billing card on file.
- **Acceptance test:** customer watches the rider pin move without refreshing;
  one map load per page view.
- **Built:** customer link live map (🏠 customer + 🛵 rider pins, dashed
  line, smooth marker glide, follow-rider toggle, paused pin greyed) polling
  every 7 s; shop dashboard "View live map" per delivery (10 s refresh);
  "Rider has not started yet" state before start. Polling first — Supabase
  Realtime is a later optimization, marker updates never reload the map.

## Feature 5 — Distance + ETA

- **Scope:** OpenRouteService road distance + ETA (free key, no card,
  ~2,000 req/day; speed-profile ETA, no live traffic — Google Routes is a
  later swap if traffic-aware ETA is needed), throttled calls (start,
  then every 2–3 min or ~500 m), local countdown between calls, "Rider is
  nearby" state, graceful fallback if quota/API fails.
- **Acceptance test:** ETA updates during a ride while routing calls per
  delivery stay in single digits.
- **Built:** `lib/eta.ts` — OpenRouteService driving route when
  `ORS_API_KEY` env is set (server route /api/eta, key never exposed; endpoint api.heigit.org — old api.openrouteservice.org shut down Nov 2026), throttled to 1 call / 2 min or 500 m
  with local countdown; straight-line estimate fallback (labelled approx.)
  when no key / API fails. Customer + dashboard show "X km away · arriving
  in ~Y min", "Rider is nearby" under 200 m.

## Feature 6 — Status + delivery code proof

- **Scope:** status flow (`Created → Location shared → Rider started → On the
  way → Delivered / Cancelled`), live status on all pages, rider enters the
  customer's 4-digit code to complete, proof record (time + final location),
  delivery history.
- **Acceptance test:** wrong code cannot complete a delivery; correct code
  completes it, stops sharing, and updates every page.
- **Built:** rider code entry (5 wrong attempts locks), `complete_delivery`
  RPC records delivered_at + final location proof and stops sharing,
  customer Delivered banner, dashboard active/history split + proof
  location link + shop cancel.

## Feature 7 — In-delivery chat ✅ done — phone tested 2026-12-19

- **Scope:** chat inside customer/rider/shop views for one delivery, live
  messages via 5s polling (free-tier pattern, not Realtime), rider quick replies, chat closes on
  completion.
- **Acceptance test:** customer and rider exchange messages (including a
  quick reply) without exchanging phone numbers.

## Feature 8 — WhatsApp share links ✅ done — phone tested 2026-12-19

- **Scope:** "Send on WhatsApp" buttons using free `wa.me` links with
  prefilled messages for customer and rider; copy-link stays as fallback.
- **Acceptance test:** one tap from the dashboard opens WhatsApp with the
  right number, message, and link.

## Feature 9 — API / webhook for integrating apps 🛠 built, pending live test

- **Scope:** per-shop API keys (hash-only storage, shown once, revocable),
  idempotent create-delivery API returning customer/rider links, get/cancel
  API, signed webhooks queued in a transactional outbox with backoff retries,
  `/integration` shop page, admin API-plan button, developer docs
  (`docs/API.md`), per-key rate limits. API plan ₹1,499/month; admin can
  grant a trial month.
- **Acceptance test:** a test app creates a delivery via API, receives the
  links, retries with the same `external_id` without duplicating, and gets a
  signed webhook when the delivery is marked delivered.
- **Built (2026-12-31):** code + docs + `supabase/feature9-api.sql`. **Not
  live-verified end-to-end yet:** Mukeysh must run that one SQL file in the
  Supabase SQL Editor first (API routes return a clean 503 until then), then
  we run the acceptance test above with the first client.

## Working agreements

- **User stories first:** before coding a feature, re-read its stories and
  acceptance criteria; update them if Mukeysh changes his mind.
- **Free-first:** every feature must fit the free tiers in the README, or
  clearly flag the cost before building.
- **Demo before accounts:** until Supabase/Google accounts exist, build in a
  clearly labelled demo mode so nothing fake looks real.
- **Real-phone test:** a feature is not done until it works on an actual
  phone, ideally with an actual rider for location features.
