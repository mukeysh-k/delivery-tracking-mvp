"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { CopyButton, SiteFooter, SiteNav } from "@/components/Marketing";

const BASE = "https://delivery-tracking-mvp.vercel.app";

const MENU = [
  ["quickstart", "Quickstart"],
  ["authentication", "Authentication"],
  ["create", "Create delivery"],
  ["get", "Get delivery"],
  ["cancel", "Cancel delivery"],
  ["webhooks", "Webhooks"],
  ["errors", "Errors"],
  ["rate-limits", "Rate limits"],
  ["security", "Security"],
] as const;

function Code({ title, children }: { title?: string; children: string }) {
  return (
    <div className="mkt-code mkt-code-single">
      <div className="mkt-code-head"><span>{title ?? "Code"}</span><CopyButton text={children} /></div>
      <pre>{children}</pre>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="mkt-doc-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export default function DocsPage() {
  const [active, setActive] = useState<string>("quickstart");
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.id); }),
      { rootMargin: "-20% 0px -70% 0px" },
    );
    MENU.forEach(([id]) => { const el = document.getElementById(id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);

  return (
    <div className="mkt">
      <SiteNav />
      <div className="mkt-wrap mkt-docs">
        <aside className="mkt-docs-menu">
          <p className="mkt-docs-menu-title">API documentation</p>
          {MENU.map(([id, label]) => (
            <a key={id} href={`#${id}`} className={active === id ? "on" : ""}>{label}</a>
          ))}
          <div className="mkt-docs-menu-extra">
            <Link href="/integration">Integration page →</Link>
            <Link href="/#pricing">API plan · ₹1,499/month</Link>
          </div>
        </aside>

        <article className="mkt-docs-body">
          <p className="mkt-eyebrow">AayaKya for developers</p>
          <h1>Add live delivery tracking to your website or app</h1>
          <p className="mkt-lead">Your system creates a delivery when an order is ready. AayaKya returns a <strong>customer tracking link</strong> and a <strong>rider link</strong> — no app install for either — and pushes status changes to your server with <strong>signed webhooks</strong>.</p>
          <p>Base URL: <code>{BASE}</code></p>
          <div className="mkt-callout"><strong>Security rule #1:</strong> your API key (<code>ak_live_…</code>) lives <strong>only on your server</strong>. Never put it in browser JavaScript, a mobile app, or a public repo. If it leaks, revoke it from the shop&apos;s Integration page and create a new one.</div>

          <Section id="quickstart" title="Quickstart">
            <ol>
              <li>Shop owner logs in to AayaKya → <strong>Integration</strong> page → <strong>Create API key</strong>. The key is shown <strong>once</strong>; copy it into your server&apos;s environment variables (e.g. <code>AAYAKYA_API_KEY</code>).</li>
              <li>Recommended: on the same page, set your <strong>webhook URL</strong> and copy the signing secret (<code>whsec_…</code>) into <code>AAYAKYA_WEBHOOK_SECRET</code>.</li>
              <li>Create a delivery from your server, then send <code>customer_link</code> to the customer and <code>rider_link</code> to the rider — WhatsApp, SMS or your own app, your choice.</li>
              <li>Receive webhooks for status changes, or poll <code>GET</code> (max ~1/min/delivery; webhooks are better).</li>
            </ol>
            <p>API access needs the shop to be approved and on the <strong>API plan (₹1,499/month)</strong>. Without it you get <code>403 api_plan_required</code>. A trial month can be granted — <a href="https://wa.me/919736400284" target="_blank" rel="noreferrer">talk to us on WhatsApp</a>.</p>
            <h3>5-minute test</h3>
            <ol>
              <li>Create an API key; set a webhook URL you can inspect.</li>
              <li><code>POST /api/v1/deliveries</code> with <code>external_id: "TEST-1"</code> → expect <code>201</code> and both links. Repeat the same call → expect <code>200</code>, <code>created: false</code>, same delivery id.</li>
              <li>Open the customer link on a phone and share location. Open the rider link on another phone, start, walk a little, complete with the code from the customer link.</li>
              <li>Confirm webhooks arrived in order and signatures verify.</li>
              <li><code>GET /api/v1/deliveries/TEST-1</code> → <code>status_key: "delivered"</code>.</li>
            </ol>
          </Section>

          <Section id="authentication" title="Authentication">
            <p>Every request sends your key as a Bearer token:</p>
            <Code title="Headers">{`Authorization: Bearer ak_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
Content-Type: application/json`}</Code>
            <p>Wrong or revoked keys return one generic <code>401 unauthorized</code> — the API never reveals whether a shop or key exists. Keys are stored only as a hash, shown once, and can be revoked any time from the Integration page. Multiple keys per shop are fine (e.g. staging + production).</p>
          </Section>

          <Section id="create" title="Create a delivery">
            <p><code>POST /api/v1/deliveries</code></p>
            <Code title="curl">{`curl -X POST ${BASE}/api/v1/deliveries \\
  -H "Authorization: Bearer $AAYAKYA_API_KEY" \\
  -H "Content-Type: application/json" \\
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
  }'`}</Code>
            <Code title="JavaScript (Node 18+, server-side)">{`const res = await fetch("${BASE}/api/v1/deliveries", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.AAYAKYA_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    external_id: order.id,          // YOUR order id — required
    customer_name: order.customerName,
    customer_mobile: order.customerMobile,
    rider_name: order.riderName,    // optional
    rider_mobile: order.riderMobile, // optional
    drop_note: order.address,       // optional
  }),
});
const data = await res.json();
if (!res.ok) throw new Error(data.error.message);
// data.delivery.customer_link -> send to customer
// data.delivery.rider_link    -> send to rider`}</Code>
            <div className="mkt-table-wrap"><table>
              <thead><tr><th>Field</th><th>Required</th><th>Notes</th></tr></thead>
              <tbody>
                <tr><td><code>external_id</code></td><td>Yes</td><td><strong>Your order id.</strong> Max 128 chars: letters, numbers, <code>. _ : -</code>. Makes retries safe.</td></tr>
                <tr><td><code>customer_name</code></td><td>Yes</td><td>Max 80 chars.</td></tr>
                <tr><td><code>customer_mobile</code></td><td>Yes</td><td>Indian mobile; <code>+91</code>/<code>91</code>/<code>0</code> prefixes accepted.</td></tr>
                <tr><td><code>rider_name</code></td><td>No</td><td>Defaults to <code>Rider</code>.</td></tr>
                <tr><td><code>rider_mobile</code></td><td>No</td><td>Defaults to the shop&apos;s mobile.</td></tr>
                <tr><td><code>pickup_note</code></td><td>No</td><td>Defaults to <code>Pickup from &lt;shop name&gt;</code>. Max 300 chars.</td></tr>
                <tr><td><code>drop_note</code></td><td>No</td><td>Address/landmark for the rider. Max 300 chars.</td></tr>
                <tr><td><code>order_ref</code></td><td>No</td><td>Shown on the rider page; defaults to <code>external_id</code>.</td></tr>
                <tr><td><code>customer_lat</code>, <code>customer_lng</code></td><td>No</td><td>Send <strong>both</strong> if you already have the customer&apos;s location; status then starts as <code>location_shared</code>.</td></tr>
              </tbody>
            </table></div>
            <h3>Response — 201 Created (200 on an idempotent retry)</h3>
            <Code title="JSON">{`{
  "created": true,
  "delivery": {
    "id": "DLV-8K2P4Q",
    "external_id": "ORDER-1042",
    "status": "Created",
    "status_key": "created",
    "customer": { "name": "Priya Sharma", "mobile": "9876543210" },
    "rider": { "name": "Ramesh", "mobile": "9812345678" },
    "delivery_code": "4821",
    "customer_link": "${BASE}/c/<token>",
    "rider_link": "${BASE}/r/<token>"
  }
}`}</Code>
            <div className="mkt-callout"><code>delivery_code</code> is the 4-digit proof code the <strong>customer</strong> tells the rider on arrival. <strong>Never send it to the rider</strong> — the rider link deliberately does not contain it.</div>
            <h3>Idempotency — retries are safe</h3>
            <p>Always send <code>external_id</code> = your order id. If a request times out or returns <code>503</code>, <strong>retry with the exact same <code>external_id</code></strong>: you get the same delivery back with <code>200</code> and <code>"created": false</code> instead of a duplicate — even if two retries race each other. One order id = one delivery, forever, per shop.</p>
          </Section>

          <Section id="get" title="Get a delivery">
            <p><code>GET /api/v1/deliveries/{"{id}"}</code> — the id may be the AayaKya id (<code>DLV-XXXXXX</code>) <strong>or your <code>external_id</code></strong>.</p>
            <Code title="curl">{`curl ${BASE}/api/v1/deliveries/ORDER-1042 \\
  -H "Authorization: Bearer $AAYAKYA_API_KEY"`}</Code>
            <p>Returns <code>{`{ "delivery": { …same shape as create… } }`}</code>, including last known <code>rider_lat</code>/<code>rider_lng</code> while the rider is sharing. Unknown id → <code>404</code>.</p>
            <p>Statuses: <code>created</code> → <code>location_shared</code> → <code>rider_started</code> → <code>on_the_way</code> → <code>delivered</code>, or <code>cancelled</code>. Code against <code>status_key</code>; <code>status</code> is the human label.</p>
          </Section>

          <Section id="cancel" title="Cancel a delivery">
            <p><code>POST /api/v1/deliveries/{"{id}"}/cancel</code> — no body needed; id or <code>external_id</code>.</p>
            <Code title="curl">{`curl -X POST ${BASE}/api/v1/deliveries/ORDER-1042/cancel \\
  -H "Authorization: Bearer $AAYAKYA_API_KEY"`}</Code>
            <p>Cancelling is idempotent: cancelling an already-cancelled delivery returns <code>200</code>. Cancelling a <strong>delivered</strong> delivery returns <code>409 conflict</code>.</p>
          </Section>

          <Section id="webhooks" title="Webhooks">
            <p>Set your webhook URL on the Integration page. It must be a <strong>public <code>https://</code> URL</strong> (localhost/private IPs are rejected). Saving rotates the signing secret — copy the new <code>whsec_…</code> each time you save.</p>
            <p>Events are queued together with the status change, so none are lost if your server is down:</p>
            <div className="mkt-table-wrap"><table>
              <thead><tr><th>Event</th><th>When</th></tr></thead>
              <tbody>
                <tr><td><code>delivery.created</code></td><td>Delivery created (API or dashboard)</td></tr>
                <tr><td><code>delivery.location_shared</code></td><td>Customer location known</td></tr>
                <tr><td><code>delivery.rider_started</code></td><td>Rider started sharing live GPS</td></tr>
                <tr><td><code>delivery.on_the_way</code></td><td>Status moved to On the way</td></tr>
                <tr><td><code>delivery.delivered</code></td><td>Delivered with customer code</td></tr>
                <tr><td><code>delivery.cancelled</code></td><td>Cancelled by shop or API</td></tr>
              </tbody>
            </table></div>
            <Code title="Payload">{`{
  "id": "9b1f…-uuid",
  "type": "delivery.delivered",
  "created_at": "2026-12-31T10:42:00.000Z",
  "data": {
    "delivery": {
      "id": "DLV-8K2P4Q",
      "external_id": "ORDER-1042",
      "status": "Delivered",
      "status_key": "delivered",
      "delivered_at": "2026-12-31T10:42:00.000Z"
    }
  }
}`}</Code>
            <p>Headers: <code>X-AayaKya-Event-Id</code>, <code>X-AayaKya-Event-Type</code>, <code>X-AayaKya-Timestamp</code> (unix seconds), and <code>X-AayaKya-Signature: sha256=&lt;HMAC_SHA256(secret, "timestamp.rawBody")&gt;</code>.</p>
            <h3>Your receiver must</h3>
            <ol>
              <li>Verify the signature over the <strong>raw</strong> request body, before JSON parsing.</li>
              <li>Reject timestamps older than 5 minutes (replay protection).</li>
              <li><strong>Dedupe on <code>X-AayaKya-Event-Id</code></strong> — delivery is at-least-once; the same event may arrive twice after a retry.</li>
              <li>Return any <code>2xx</code> quickly; do slow work after responding.</li>
            </ol>
            <p>Retries: non-2xx or timeout (10s) → retry after 1m, 5m, 15m, 1h, 3h, 6h, 12h — up to 8 attempts. Recent attempts are visible on the Integration page.</p>
            <Code title="Verify in Node (Express)">{`import crypto from "node:crypto";
import express from "express";

const app = express();
app.post("/aayakya/webhook", express.raw({ type: "application/json" }), (req, res) => {
  const ts = req.get("X-AayaKya-Timestamp");
  const signature = req.get("X-AayaKya-Signature") ?? "";
  const expected = "sha256=" + crypto
    .createHmac("sha256", process.env.AAYAKYA_WEBHOOK_SECRET)
    .update(\`\${ts}.\${req.body.toString("utf8")}\`)
    .digest("hex");
  const ok =
    Math.abs(Date.now() / 1000 - Number(ts)) <= 300 &&
    signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  if (!ok) return res.status(401).send("bad signature");

  const event = JSON.parse(req.body.toString("utf8"));
  // If event.id was already processed, skip it.
  // Else update your order using event.data.delivery.external_id.
  res.status(200).send("ok");
});`}</Code>
          </Section>

          <Section id="errors" title="Errors">
            <p>All errors use one envelope:</p>
            <Code title="JSON">{`{ "error": { "code": "validation_error", "message": "customer_mobile: …" } }`}</Code>
            <div className="mkt-table-wrap"><table>
              <thead><tr><th>HTTP</th><th>code</th><th>Meaning / what to do</th></tr></thead>
              <tbody>
                <tr><td>400</td><td><code>bad_request</code></td><td>Not JSON, wrong Content-Type, or body over 16 KB. Fix the request.</td></tr>
                <tr><td>401</td><td><code>unauthorized</code></td><td>Missing/invalid/revoked API key. Check the key; don&apos;t retry blindly.</td></tr>
                <tr><td>403</td><td><code>api_plan_required</code></td><td>Shop not approved or API plan inactive/expired. Contact AayaKya.</td></tr>
                <tr><td>404</td><td><code>not_found</code></td><td>No delivery with that id for your shop.</td></tr>
                <tr><td>409</td><td><code>conflict</code></td><td>E.g. cancelling a delivered delivery. Don&apos;t retry.</td></tr>
                <tr><td>422</td><td><code>validation_error</code></td><td>A field is wrong; <code>message</code> says which. Fix and resend.</td></tr>
                <tr><td>429</td><td><code>rate_limited</code></td><td>Over the per-key limit; wait for <code>Retry-After</code> seconds.</td></tr>
                <tr><td>503</td><td><code>service_unavailable</code></td><td>Temporary. <strong>Safe to retry</strong> with the same <code>external_id</code>.</td></tr>
              </tbody>
            </table></div>
          </Section>

          <Section id="rate-limits" title="Rate limits">
            <p>Per API key:</p>
            <ul>
              <li>Create delivery: <strong>60/minute</strong></li>
              <li>Get delivery: <strong>300/minute</strong></li>
              <li>Cancel: <strong>120/minute</strong></li>
            </ul>
            <p>Over the limit → <code>429</code> with <code>Retry-After: 60</code>. Normal shop volumes are far below these; they exist to stop runaway loops.</p>
          </Section>

          <Section id="security" title="Security">
            <ul>
              <li><strong>Key on your server only.</strong> Never in browser code, mobile apps or public repos. Revoke instantly from the Integration page if it leaks.</li>
              <li>Keys are stored only as a SHA-256 hash and shown once. We cannot show you a key again.</li>
              <li>Generic <code>401</code> responses never reveal whether a shop or key exists.</li>
              <li>Webhooks are HMAC-signed; verify the signature and timestamp, and dedupe on the event id.</li>
              <li>Webhook URLs must be public HTTPS — localhost and private addresses are rejected.</li>
              <li>Never send the <code>delivery_code</code> to the rider.</li>
              <li>Keep your server clock synced (NTP), or signature timestamp checks will fail on your side.</li>
            </ul>
            <h3>Notes and limits (v1)</h3>
            <ul>
              <li>One API key = one shop.</li>
              <li>The customer/rider links are the tracking UI. There is no embeddable map widget or rider-location stream API in v1 — poll <code>GET</code> if you need coordinates in your own UI.</li>
              <li>Webhook events fire on status changes only, not on every GPS point.</li>
            </ul>
            <div className="mkt-cta-row">
              <Link className="mkt-btn mkt-btn-primary" href="/#start">Register your shop</Link>
              <a className="mkt-btn mkt-btn-whatsapp" href="https://wa.me/919736400284" target="_blank" rel="noreferrer">WhatsApp us</a>
            </div>
          </Section>
        </article>
      </div>
      <SiteFooter />
    </div>
  );
}
