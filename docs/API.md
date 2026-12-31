# AayaKya API — developer guide

AayaKya adds live delivery tracking to your existing website/app. Your system
creates a delivery when an order is ready; AayaKya returns a **customer
tracking link** and a **rider link** (no app install for either). Status
changes are pushed to your server with **signed webhooks**.

Base URL: `https://delivery-tracking-mvp.vercel.app`

> **Security rule #1:** your API key (`ak_live_…`) lives **only on your
> server**. Never put it in browser JavaScript, a mobile app, or a public
> repo. Anyone with the key can create deliveries on your account. If it
> leaks, revoke it from the shop's **Integration** page and create a new one.

## Quickstart

1. Shop owner logs in to AayaKya → **🔌 Integration** page → **Create API
   key**. The key is shown **once**; copy it into your server's environment
   variables (e.g. `AAYAKYA_API_KEY`).
2. (Optional but recommended) On the same page, set your **webhook URL** and
   copy the signing secret (`whsec_…`) into `AAYAKYA_WEBHOOK_SECRET`.
3. Create a delivery from your server (examples below), then send
   `customer_link` to the customer and `rider_link` to the rider (WhatsApp,
   SMS, your own app — your choice).
4. Receive webhooks for status changes, or poll `GET` (max ~1/min/delivery;
   webhooks are better).

API access requires the shop to be approved and on the **API plan**
(₹1,499/month). Without it you get `403 api_plan_required`.

## Authentication

Every request:

```
Authorization: Bearer ak_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
Content-Type: application/json
```

Wrong/revoked keys return one generic `401 unauthorized` — the API never
reveals whether a shop or key exists.

## Create a delivery

`POST /api/v1/deliveries`

```bash
curl -X POST https://delivery-tracking-mvp.vercel.app/api/v1/deliveries \
  -H "Authorization: Bearer $AAYAKYA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "external_id": "ORDER-1042",
    "customer_name": "Priya Sharma",
    "customer_mobile": "9876543210",
    "rider_name": "Ramesh",
    "rider_mobile": "9812345678",
    "pickup_note": "Sharma Kirana, MG Road",
    "drop_note": "House 12, near temple",
    "customer_lat": 32.219,
    "customer_lng": 76.323
  }'
```

JavaScript (Node 18+, server-side):

```js
const res = await fetch("https://delivery-tracking-mvp.vercel.app/api/v1/deliveries", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.AAYAKYA_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    external_id: order.id,            // YOUR order id — required, see idempotency
    customer_name: order.customerName,
    customer_mobile: order.customerMobile,
    rider_name: order.riderName,      // optional
    rider_mobile: order.riderMobile,  // optional (defaults to shop mobile)
    drop_note: order.address,         // optional
  }),
});
const data = await res.json();
if (!res.ok) throw new Error(data.error.message);
// data.delivery.customer_link -> send to customer
// data.delivery.rider_link    -> send to rider
```

### Request fields

| Field | Required | Notes |
|---|---|---|
| `external_id` | ✅ | **Your order id.** Max 128 chars: letters, numbers, `. _ : -`. Makes retries safe (below). |
| `customer_name` | ✅ | Max 80 chars. |
| `customer_mobile` | ✅ | Indian mobile; `+91`/`91`/`0` prefixes accepted. |
| `rider_name` | — | Defaults to `Rider`. |
| `rider_mobile` | — | Defaults to the shop's mobile. |
| `pickup_note` | — | Defaults to `Pickup from <shop name>`. Max 300 chars. |
| `drop_note` | — | Address/landmark for the rider (`drop_address`/`address` also accepted). Max 300 chars. |
| `order_ref` | — | Shown on the rider page; defaults to `external_id`. |
| `customer_lat`, `customer_lng` | — | Send **both** if you already have the customer's location; status then starts as `location_shared`. Otherwise the customer shares it from their link. |

### Response — `201 Created` (or `200` on an idempotent retry)

```json
{
  "created": true,
  "delivery": {
    "id": "DLV-8K2P4Q",
    "external_id": "ORDER-1042",
    "status": "Created",
    "status_key": "created",
    "customer": { "name": "Priya Sharma", "mobile": "9876543210" },
    "rider": { "name": "Ramesh", "mobile": "9812345678" },
    "pickup_note": "Sharma Kirana, MG Road",
    "drop_note": "House 12, near temple",
    "order_ref": "ORDER-1042",
    "delivery_code": "4821",
    "customer_lat": null,
    "customer_lng": null,
    "rider_lat": null,
    "rider_lng": null,
    "rider_sharing": false,
    "created_at": "2026-12-31T10:15:00.000Z",
    "rider_started_at": null,
    "delivered_at": null,
    "customer_link": "https://delivery-tracking-mvp.vercel.app/c/<token>",
    "rider_link": "https://delivery-tracking-mvp.vercel.app/r/<token>"
  }
}
```

`delivery_code` is the 4-digit proof code the **customer** tells the rider
on arrival. It is in this shop-side response so your system can show it to
the customer if you want. **Never send it to the rider** — the rider link
deliberately does not contain it.

### Idempotency — retries are safe, duplicates are not possible

Always send `external_id` = your order id. If your request times out or you
get a `503`, **retry with the exact same `external_id`**: you will get the
same delivery back with `200` and `"created": false` instead of a duplicate.
This holds even if two retries race each other. One order id = one delivery,
forever (per shop).

## Get a delivery

`GET /api/v1/deliveries/{id}` — `{id}` may be the AayaKya id (`DLV-XXXXXX`)
**or your `external_id`**.

```bash
curl https://delivery-tracking-mvp.vercel.app/api/v1/deliveries/ORDER-1042 \
  -H "Authorization: Bearer $AAYAKYA_API_KEY"
```

Returns `{ "delivery": { …same shape as create… } }`, including last known
`rider_lat`/`rider_lng` while the rider is sharing. Unknown id → `404`.

Statuses: `created` → `location_shared` → `rider_started` → `on_the_way` →
`delivered`, or `cancelled`. (`status` is the human label, `status_key` is
the stable machine value — code against `status_key`.)

## Cancel a delivery

`POST /api/v1/deliveries/{id}/cancel` (no body needed; id or `external_id`).

Cancelling is idempotent: cancelling an already-cancelled delivery returns
`200`. Cancelling a **delivered** delivery returns `409 conflict`.

## Webhooks

Set your webhook URL on the Integration page. It must be a **public
`https://` URL** (localhost/private IPs are rejected). Saving rotates the
signing secret — copy the new `whsec_…` each time you save.

Events (queued transactionally with the status change, so none are lost if
your server is down):

| Event | When |
|---|---|
| `delivery.created` | Delivery created (API or dashboard) |
| `delivery.location_shared` | Customer location known (sent at create, or customer shared from link) |
| `delivery.rider_started` | Rider started sharing live GPS |
| `delivery.on_the_way` | Status moved to On the way |
| `delivery.delivered` | Delivered with customer code |
| `delivery.cancelled` | Cancelled by shop or API |

Payload:

```json
{
  "id": "9b1f…-uuid",
  "type": "delivery.delivered",
  "created_at": "2026-12-31T10:42:00.000Z",
  "data": {
    "delivery": {
      "id": "DLV-8K2P4Q",
      "external_id": "ORDER-1042",
      "status": "Delivered",
      "status_key": "delivered",
      "order_ref": "ORDER-1042",
      "customer_lat": 32.219, "customer_lng": 76.323,
      "rider_lat": 32.220, "rider_lng": 76.324,
      "created_at": "…", "rider_started_at": "…", "delivered_at": "…"
    }
  }
}
```

Headers: `X-AayaKya-Event-Id`, `X-AayaKya-Event-Type`,
`X-AayaKya-Timestamp` (unix seconds), and
`X-AayaKya-Signature: sha256=<HMAC_SHA256(secret, "<timestamp>.<raw body>")>`.

**Your receiver must:**

1. Verify the signature over the **raw** request body (before JSON parsing).
2. Reject timestamps older than 5 minutes (replay protection).
3. **Dedupe on `X-AayaKya-Event-Id`** — delivery is at-least-once; the same
   event may arrive twice after a retry.
4. Return any `2xx` quickly; do slow work after responding.

Retries: if you return non-2xx or time out (10s), we retry with backoff —
1m, 5m, 15m, 1h, 3h, 6h, 12h — up to 8 attempts. Recent attempts are
visible on the Integration page.

Verify in Node (Express example — note `express.raw`):

```js
import crypto from "node:crypto";
import express from "express";

const app = express();
app.post(
  "/aayakya/webhook",
  express.raw({ type: "application/json" }),
  (req, res) => {
    const ts = req.get("X-AayaKya-Timestamp");
    const signature = req.get("X-AayaKya-Signature") ?? "";
    const expected =
      "sha256=" +
      crypto
        .createHmac("sha256", process.env.AAYAKYA_WEBHOOK_SECRET)
        .update(`${ts}.${req.body.toString("utf8")}`)
        .digest("hex");
    const ok =
      Math.abs(Date.now() / 1000 - Number(ts)) <= 300 &&
      signature.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    if (!ok) return res.status(401).send("bad signature");

    const event = JSON.parse(req.body.toString("utf8"));
    // TODO: if event.id already processed, skip. Else update your order
    // using event.data.delivery.external_id + event.type.
    res.status(200).send("ok");
  },
);
```

## Errors

All errors use one envelope:

```json
{ "error": { "code": "validation_error", "message": "customer_mobile: …" } }
```

| HTTP | `code` | Meaning / what to do |
|---|---|---|
| 400 | `bad_request` | Not JSON, wrong Content-Type, or body > 16 KB. Fix the request. |
| 401 | `unauthorized` | Missing/invalid/revoked API key. Check the key; don't retry blindly. |
| 403 | `api_plan_required` | Shop not approved or API plan inactive/expired. Contact AayaKya. |
| 404 | `not_found` | No delivery with that id/`external_id` for your shop. |
| 409 | `conflict` | E.g. cancelling a delivered delivery. Don't retry. |
| 422 | `validation_error` | A field is wrong; `message` says which. Fix and resend. |
| 429 | `rate_limited` | Over the per-key limit; wait for `Retry-After` seconds. |
| 503 | `service_unavailable` / `integration_not_enabled` | Temporary. **Safe to retry** with the same `external_id` after `Retry-After`. |

## Rate limits (per API key)

- Create delivery: **60/minute**
- Get delivery: **300/minute**
- Cancel: **120/minute**

Over the limit → `429` with `Retry-After: 60`. Normal shop volumes are far
below these; they exist to stop runaway loops.

## Test flow (5 minutes)

1. Create an API key on the Integration page; set a webhook URL you can
   inspect (your staging server, or a request-bin style HTTPS endpoint).
2. `POST /api/v1/deliveries` with `external_id: "TEST-1"` → expect `201`
   and both links. Repeat the same call → expect `200`, `created: false`,
   same delivery id.
3. Open the **customer link** on a phone: share location. Open the **rider
   link** on another phone: start delivery, walk a little, then complete
   with the code shown on the customer link.
4. Confirm webhooks arrived in order (`created`, `location_shared`,
   `rider_started`, `delivered`) and signatures verify.
5. `GET /api/v1/deliveries/TEST-1` → `status_key: "delivered"`.
6. Create `TEST-2`, cancel it via API, cancel again → both `200`.

## Notes & limits (v1)

- One API key = one shop. Multiple keys per shop are fine (e.g. staging +
  production); revoke independently.
- The customer/rider links are the tracking UI. There is no embeddable map
  widget or rider-location stream API in v1 — poll `GET` if you need
  coordinates in your own UI.
- Webhook events fire on status changes only, not on every GPS point.
- Keep your server clock synced (NTP) or signature timestamp checks will
  fail on your side.
