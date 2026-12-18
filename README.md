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
| Rider's location | Phone GPS via browser Geolocation API | Free |
| Sending it live to shop + customer | Supabase Realtime | Free up to 2M messages/month, then from the $25 plan |
| Showing the map | Google Maps JavaScript API | 70,000 free map loads/month in India |
| Road distance and ETA | Google Routes API (Compute Routes) | 70,000 free calls/month in India, then $1.50 per 1,000 |
| Turn-by-turn directions | Link that opens the Google Maps app | Free |
| Database + shop login | Supabase (Postgres + Auth) | Free tier |
| Hosting | Static hosting (e.g. Cloudflare Pages) | Free tier |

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

📝 **Foundation stage** — user stories and feature plan. No app code yet.
Next steps: create the GitHub repo, review the user stories with Mukeysh,
then build Feature 1.
