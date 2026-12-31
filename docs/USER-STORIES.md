# User Stories

User stories first: we agree what each person needs **before** writing code
for a feature. Each feature below has stories in the form
*"As a …, I want …, so that …"* plus acceptance criteria — the checklist that
tells us the feature is done.

## Personas

- **Shop owner** — runs a local shop, restaurant, or pharmacy. Sends their own
  rider. Comfortable with WhatsApp, not with complex software. Phone-first.
- **Customer** — ordered from the shop. Has a smartphone and WhatsApp. Will
  not install an app just to track one delivery.
- **Rider** — delivers for the shop, often on a two-wheeler. Needs the
  customer's exact location and simple directions. Phone battery and data
  matter.
- **Integrating app** — an existing ordering app (or its developer) that has
  orders but no delivery tracking.

## Product principles (apply to every feature)

- **No app install** for customer or rider — everything works from a link.
- **Free-first** — stay inside free tiers (see README) until usage proves value.
- **Simple words, big buttons** — usable by a first-time smartphone user.
- **Privacy by link** — customer/rider links contain an unguessable token;
  a delivery is visible only to people holding its link (and the shop).
- **Tracking only** — no menu, cart, payments, or order management.

---

## Feature 1 — Shop account + create delivery + links

**Stories**

- As a **shop owner**, I want to create my shop account with my mobile number,
  so that my deliveries belong to my shop.
- As a **shop owner**, I want to create a delivery by entering the customer
  and rider details, so that I get a customer link and a rider link to send.
- As a **shop owner**, I want to see my list of deliveries with their status,
  so that I know what is pending today.
- As a **customer**, I want my link to open my delivery details without
  logging in, so that I can check what is coming.
- As a **rider**, I want my link to open my delivery details without logging
  in, so that I know where I am going.

**Acceptance criteria**

- [ ] Shop can sign up (shop name + mobile) and log in again later.
- [ ] Creating a delivery asks only for: customer name + mobile, rider name +
      mobile, pickup note, drop note, optional order reference.
- [ ] Each delivery gets a short delivery ID (e.g. `DLV-8K2P4Q`), a 4-digit
      delivery code, and separate customer and rider links.
- [ ] Links contain an unguessable token; guessing or changing a character
      does not open someone else's delivery.
- [ ] Dashboard lists deliveries newest first, with status and created time.
- [ ] Shop can copy or open each link from the dashboard.
- [ ] Customer link shows shop name, delivery ID, rider name, and the
      delivery code (to give the rider on arrival). Rider link shows customer
      name and pickup/drop notes, but **not** the delivery code.
- [ ] An invalid/expired link shows a friendly "link not found" message.
- [ ] Works well on a small phone screen.

## Feature 2 — Customer shares location

**Stories**

- As a **customer**, I want to share my exact location with one tap, so that
  the rider reaches my door without calling me for directions.
- As a **customer**, I want to adjust the pin if GPS is slightly wrong, so
  that the rider comes to the right building.
- As a **shop owner**, I want to see whether the customer has shared their
  location, so that I know the rider can start.
- As a **rider**, I want to open the customer's location in Google Maps, so
  that I get turn-by-turn directions.

**Acceptance criteria**

- [ ] Customer link has one clear "Share my location" button.
- [ ] Browser asks for location permission; if denied, the page explains how
      to allow it and offers dropping a pin on the map instead.
- [ ] Customer can drag/adjust the pin and confirm.
- [ ] Shared location is saved to the delivery; shop dashboard shows
      "Location shared ✓" for that delivery.
- [ ] Rider link shows the customer pin and an "Open in Google Maps"
      directions link.
- [ ] Customer can update their location if they move (e.g. come downstairs).
- [ ] Location is visible only via the delivery's links and the shop account.

## Feature 3 — Rider live GPS

**Stories**

- As a **rider**, I want to start sharing my live location with one tap, so
  that the shop and customer stop calling me to ask where I am.
- As a **rider**, I want the page to keep working while I ride, so that
  tracking does not stop mid-delivery.
- As a **shop owner**, I want to know if the rider's location has gone stale,
  so that I know tracking may have paused.

**Acceptance criteria**

- [ ] Rider link has one clear "Start delivery" button that begins GPS sharing.
- [ ] Location updates are sent every 5–10 seconds (free-tier friendly), only
      while the delivery is active.
- [ ] Rider page requests keep-screen-awake where the browser supports it and
      warns that locking the screen or switching apps pauses sharing.
- [ ] If updates stop for >60 seconds, viewers see "Location paused — last
      seen X minutes ago" instead of a frozen, misleading pin.
- [ ] Rider can stop sharing when the delivery ends; sharing never continues
      after completion.
- [ ] Battery/data use is reasonable for a 30-minute delivery (tested on a
      real phone, on a real ride).

## Feature 4 — Live map for shop and customer

**Stories**

- As a **customer**, I want to see the rider moving on a map, so that I know
  when to come to the door.
- As a **shop owner**, I want to see my rider(s) on a map, so that I can
  answer "where is my order?" without calling the rider.
- As a **customer**, I want the map to work without refreshing, so that I can
  just watch it arrive.

**Acceptance criteria**

- [ ] Customer link shows a Google Map with customer pin and rider pin.
- [ ] Rider pin moves live (within ~10 seconds of the rider's update) with no
      page refresh, via Supabase Realtime.
- [ ] Shop dashboard can open the same live map for a delivery.
- [ ] Map loads once per page view (marker updates do not reload the map) to
      stay inside the 70,000 free map loads/month.
- [ ] Before the rider starts, the page clearly says "Rider has not started
      yet" instead of showing an empty map.
- [ ] If the rider's location is stale, the pin is visually marked as paused.

## Feature 5 — Distance + ETA

**Stories**

- As a **customer**, I want to see "1.2 km away · arriving in ~8 minutes", so
  that I can plan around the delivery.
- As a **shop owner**, I want the same distance/ETA on my dashboard, so that
  I can quote realistic times.
- As a **rider**, I want to see remaining distance to the customer, so that I
  know how far I still have to go.

**Acceptance criteria**

- [ ] Distance and ETA come from Google Routes API (road distance, not
      straight-line).
- [ ] Routes API is called at delivery start, then at most every 2–3 minutes
      or after ~500 m of rider movement; ETA counts down locally in between
      (stays inside 70,000 free calls/month).
- [ ] ETA is shown as an estimate ("~8 min"), never as a promise.
- [ ] When the rider is very close (<200 m), the page says "Rider is nearby".
- [ ] If Routes API fails or quota is exhausted, the page falls back to
      straight-line distance and hides ETA instead of breaking.

## Feature 6 — Status + delivery code proof

**Stories**

- As a **shop owner**, I want clear delivery statuses (Created → Rider
  started → On the way → Delivered), so that I can follow each delivery.
- As a **rider**, I want to mark the delivery complete by entering the
  customer's 4-digit code, so that there is proof I handed it over.
- As a **customer**, I want to see the status change to Delivered, so that I
  know the delivery is closed.

**Acceptance criteria**

- [ ] Statuses: `Created`, `Location shared`, `Rider started`, `On the way`,
      `Delivered`, `Cancelled` (shop can cancel before delivery).
- [ ] Status changes update live on shop, customer, and rider pages.
- [ ] Rider completes delivery only by entering the correct 4-digit code;
      wrong code shows an error and does not complete the delivery.
- [ ] On completion: live sharing stops, completion time and rider's final
      location are recorded as proof of delivery.
- [ ] Completed/cancelled deliveries move out of the active list but remain
      visible in history.
- [ ] The delivery code is never shown on the rider link or dashboard list.

## Feature 7 — In-delivery chat

**Stories**

- As a **customer**, I want to message the rider from my tracking page
  ("I am at the gate"), so that we can find each other without sharing phone
  numbers.
- As a **rider**, I want quick-reply buttons ("Reached your building",
  "Please come down"), so that I can reply safely with one tap.
- As a **shop owner**, I want to see the conversation, so that I can help if
  something goes wrong.

**Acceptance criteria**

- [ ] Chat lives inside the delivery link pages — no separate app or login.
- [ ] Messages appear live for customer, rider, and shop (Supabase Realtime).
- [ ] Rider gets one-tap quick replies; customer and shop can type freely.
- [ ] Chat is tied to one delivery and closes when the delivery completes
      (history remains visible to the shop).
- [ ] Phone numbers are not exposed in chat.

## Feature 8 — WhatsApp share links

**Stories**

- As a **shop owner**, I want to send the customer and rider links on WhatsApp
  with one tap, so that I do not copy-paste links all day.
- As a **customer/rider**, I want the WhatsApp message to clearly say what
  the link is, so that I trust and open it.

**Acceptance criteria**

- [ ] Dashboard has "Send on WhatsApp" buttons for customer and rider links.
- [ ] Buttons open `wa.me` with the person's number and a prefilled message
      containing shop name, delivery ID, and the link (free — no WhatsApp
      Business API).
- [ ] Message wording is short, polite, and in simple English (Hindi version
      can be added later).
- [ ] Copy-link buttons remain available for shops that prefer SMS/other apps.

## Feature 9 — API / webhook for integrating apps

Context (2026-12-31): Mukeysh's first client is a shop/startup with a website
and a developer. They want tracking integrated into their system; exact
volumes/flows are still unclear. Mukeysh's instruction: build it so **any web
app can integrate without failure, in a secure way**. So v1 is a small,
strict, retry-safe API — not client-specific hacks.

**Stories**

- As an **integrating app**, I want to create a delivery through an API when
  an order is ready, so that tracking starts automatically with no double
  entry.
- As an **integrating app**, I want to retry a timed-out create call safely
  (same `external_id` = my order id), so that a network failure never creates
  two deliveries for one order.
- As an **integrating app**, I want to fetch a delivery by AayaKya id or by
  my own `external_id`, and cancel it, so that my system stays in sync.
- As an **integrating app**, I want signed webhooks on status changes, with
  retries when my server is down, so that I can show live status to my users
  and never silently lose a "delivered" event.
- As a **shop owner**, I want to create/revoke API keys and set my webhook
  URL myself, see each secret only once, and know the key must stay on my
  server — never in browser/mobile code.
- As **AayaKya admin**, I want API access limited to approved shops on the
  API plan (₹1,499/month, trial month possible), so that free-plan abuse
  cannot burn the free tiers.

**Acceptance criteria**

- [ ] `POST /api/v1/deliveries` with a Bearer API key creates a delivery and
      returns id, `external_id`, status, absolute customer + rider links.
      Same shop + `external_id` again returns the existing delivery
      (200, `created: false`) instead of duplicating — even under retries.
- [ ] `GET /api/v1/deliveries/{id}` (AayaKya id or `external_id`) returns
      status + last known locations; `POST .../cancel` cancels idempotently
      (already-cancelled is success, delivered is 409).
- [ ] Keys are per-shop, `ak_live_…`, ≥192-bit, stored only as SHA-256 hash,
      shown once, revocable; wrong/revoked keys get one generic 401 that
      does not reveal whether a shop/key exists.
- [ ] Only approved shops on an active API plan can use the API (403
      otherwise); inputs are validated in the API route **and** in Postgres;
      per-key rate limits (60 creates/min) return 429 + `Retry-After`.
- [ ] Rider link/response paths never expose the delivery code to the rider;
      the shop-side API response includes it (documented: never forward it
      to the rider).
- [ ] Webhooks (`delivery.created`, `delivery.location_shared`,
      `delivery.rider_started`, `delivery.on_the_way`, `delivery.delivered`,
      `delivery.cancelled`) are queued transactionally in an outbox,
      HMAC-SHA256 signed with timestamp + stable event id, retried with
      backoff; receiver URLs must be public HTTPS (no localhost/private).
- [ ] Developer docs (`docs/API.md`) let the client's developer integrate
      without talking to us: quickstart, curl + JS examples, idempotency,
      errors, webhook verification, security rules, test flow.
- [ ] Before the one-time SQL migration is run, API routes fail with a clean
      503 and the existing app keeps working. Feature 9 is **not** "done"
      until Mukeysh runs `supabase/feature9-api.sql` and we pass the live
      test: create key → create delivery via curl → open both links →
      receive a signed webhook.

---

## Out of scope for the MVP

Order management, menus/cart, payments, rider assignment/optimisation,
multi-rider fleet management, native mobile apps, and paid SMS/WhatsApp
Business messaging. These come later only if the pilot proves demand.
