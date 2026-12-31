import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  buildDeliveryResponse,
  isApiKeyFormat,
  isSafeWebhookUrl,
  mapRpcError,
  validateCreatePayload,
  type RpcDelivery,
} from "../lib/api";
import {
  signWebhookPayload,
  verifyWebhookSignature,
} from "../lib/webhook-signature";

describe("validateCreatePayload", () => {
  test("accepts a minimal valid payload and normalizes mobile", () => {
    const r = validateCreatePayload({
      external_id: "ORDER-1042",
      customer_name: " Priya ",
      customer_mobile: "+91 98765 43210",
    });
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.value.customer_mobile, "9876543210");
      assert.equal(r.value.customer_name, "Priya");
      assert.equal(r.value.rider_name, undefined);
    }
  });

  test("requires external_id in a safe format", () => {
    for (const bad of [undefined, "", "has space", "x".repeat(129), "-lead"]) {
      const r = validateCreatePayload({
        external_id: bad,
        customer_name: "A",
        customer_mobile: "9876543210",
      });
      assert.equal(r.ok, false, String(bad));
    }
  });

  test("rejects bad customer/rider mobiles", () => {
    assert.equal(
      validateCreatePayload({
        external_id: "O1",
        customer_name: "A",
        customer_mobile: "12345",
      }).ok,
      false,
    );
    assert.equal(
      validateCreatePayload({
        external_id: "O1",
        customer_name: "A",
        customer_mobile: "9876543210",
        rider_mobile: "55555",
      }).ok,
      false,
    );
  });

  test("lat/lng must come together, be numbers, and be in range", () => {
    const base = {
      external_id: "O1",
      customer_name: "A",
      customer_mobile: "9876543210",
    };
    assert.equal(validateCreatePayload({ ...base, customer_lat: 32 }).ok, false);
    assert.equal(
      validateCreatePayload({ ...base, customer_lat: "32", customer_lng: 76 }).ok,
      false,
    );
    assert.equal(
      validateCreatePayload({ ...base, customer_lat: 91, customer_lng: 76 }).ok,
      false,
    );
    assert.equal(
      validateCreatePayload({ ...base, customer_lat: 32.2, customer_lng: 76.3 }).ok,
      true,
    );
  });

  test("accepts address aliases for drop_note", () => {
    const r = validateCreatePayload({
      external_id: "O1",
      customer_name: "A",
      customer_mobile: "9876543210",
      address: "House 12",
    });
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.value.drop_note, "House 12");
  });

  test("rejects non-object bodies", () => {
    assert.equal(validateCreatePayload(null).ok, false);
    assert.equal(validateCreatePayload([1, 2]).ok, false);
    assert.equal(validateCreatePayload("x").ok, false);
  });
});

describe("mapRpcError", () => {
  test("maps auth/plan/rate/not-found/conflict/validation", () => {
    assert.equal(mapRpcError("API_UNAUTHORIZED").status, 401);
    assert.equal(mapRpcError("API_FORBIDDEN").status, 403);
    assert.equal(mapRpcError("API_PLAN_REQUIRED").status, 403);
    const rate = mapRpcError("API_RATE_LIMITED");
    assert.equal(rate.status, 429);
    assert.equal(rate.retryAfterSeconds, 60);
    assert.equal(mapRpcError("API_NOT_FOUND").status, 404);
    assert.equal(mapRpcError("API_CONFLICT: already delivered").status, 409);
    const v = mapRpcError("API_VALIDATION: customer_name is required");
    assert.equal(v.status, 422);
    assert.match(v.message, /customer_name/);
  });

  test("missing migration -> clean 503, unknown -> retryable 503", () => {
    const missing = mapRpcError(
      "PGRST202 Could not find the function public.api_create_delivery in the schema cache",
    );
    assert.equal(missing.status, 503);
    assert.equal(missing.code, "integration_not_enabled");
    const unknown = mapRpcError("connection reset");
    assert.equal(unknown.status, 503);
    assert.ok(unknown.retryAfterSeconds);
  });
});

describe("buildDeliveryResponse", () => {
  const rpc: RpcDelivery = {
    id: "DLV-8K2P4Q",
    external_id: "ORDER-1",
    status: "Created",
    status_key: "created",
    customer: { name: "Priya", mobile: "9876543210" },
    rider: { name: "Ramesh", mobile: "9812345678" },
    pickup_note: "Shop",
    drop_note: "Home",
    order_ref: "ORDER-1",
    delivery_code: "4821",
    customer_lat: null,
    customer_lng: null,
    rider_lat: null,
    rider_lng: null,
    rider_sharing: false,
    created_at: "2026-12-31T00:00:00Z",
    rider_started_at: null,
    delivered_at: null,
    customer_token: "ctoken",
    rider_token: "rtoken",
  };

  test("builds absolute links and strips raw tokens", () => {
    const out = buildDeliveryResponse(rpc, "https://example.com", true);
    assert.equal(out.created, true);
    assert.equal(out.delivery.customer_link, "https://example.com/c/ctoken");
    assert.equal(out.delivery.rider_link, "https://example.com/r/rtoken");
    assert.equal("customer_token" in out.delivery, false);
    assert.equal("rider_token" in out.delivery, false);
  });
});

describe("isSafeWebhookUrl", () => {
  test("allows public https, blocks private/local/http", () => {
    assert.equal(isSafeWebhookUrl("https://shop.example.com/hook"), true);
    assert.equal(isSafeWebhookUrl("http://shop.example.com/hook"), false);
    assert.equal(isSafeWebhookUrl("https://localhost/hook"), false);
    assert.equal(isSafeWebhookUrl("https://127.0.0.1/hook"), false);
    assert.equal(isSafeWebhookUrl("https://192.168.1.5/hook"), false);
    assert.equal(isSafeWebhookUrl("https://10.0.0.5/hook"), false);
    assert.equal(isSafeWebhookUrl("https://172.16.0.5/hook"), false);
    assert.equal(isSafeWebhookUrl("https://169.254.169.254/latest"), false);
    assert.equal(isSafeWebhookUrl("https://metadata.google.internal/"), false);
    assert.equal(isSafeWebhookUrl("https://user:pass@shop.example.com/"), false);
    assert.equal(isSafeWebhookUrl("not a url"), false);
  });
});

describe("api key format", () => {
  test("ak_live_ + 32+ chars only", () => {
    assert.equal(isApiKeyFormat("ak_live_" + "a".repeat(48)), true);
    assert.equal(isApiKeyFormat("ak_live_short"), false);
    assert.equal(isApiKeyFormat("sk_live_" + "a".repeat(48)), false);
    assert.equal(isApiKeyFormat(null), false);
  });
});

describe("webhook signatures", () => {
  const secret = "whsec_testsecret";
  const body = JSON.stringify({ id: "evt-1", type: "delivery.delivered" });
  const ts = 1_767_000_000;

  test("sign + verify round trip", () => {
    const sig = signWebhookPayload(secret, ts, body);
    assert.match(sig, /^sha256=[0-9a-f]{64}$/);
    assert.equal(
      verifyWebhookSignature(secret, ts, body, sig, { nowSeconds: ts + 10 }),
      true,
    );
  });

  test("rejects tampered body, wrong secret, stale timestamp", () => {
    const sig = signWebhookPayload(secret, ts, body);
    assert.equal(
      verifyWebhookSignature(secret, ts, body + " ", sig, { nowSeconds: ts }),
      false,
    );
    assert.equal(
      verifyWebhookSignature("whsec_other", ts, body, sig, { nowSeconds: ts }),
      false,
    );
    assert.equal(
      verifyWebhookSignature(secret, ts, body, sig, { nowSeconds: ts + 3600 }),
      false,
    );
    assert.equal(verifyWebhookSignature(secret, ts, body, null), false);
  });
});
