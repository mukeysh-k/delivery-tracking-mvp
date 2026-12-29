// Logic tests for Feature 1. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { DemoStore, memoryStorage } from "../lib/demo-store";
import {
  generateDeliveryCode,
  generateDeliveryId,
  generateToken,
  isValidMobile,
  normalizeMobile,
} from "../lib/ids";

test("delivery ID format DLV-XXXXXX, unambiguous alphabet", () => {
  for (let i = 0; i < 200; i++) {
    assert.match(
      generateDeliveryId(),
      /^DLV-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/,
    );
  }
});

test("delivery ID avoids existing IDs", () => {
  const existing = Array.from({ length: 500 }, () => generateDeliveryId());
  assert.ok(!existing.includes(generateDeliveryId(existing)));
});

test("delivery code is always 4 digits", () => {
  for (let i = 0; i < 500; i++) assert.match(generateDeliveryCode(), /^\d{4}$/);
});

test("tokens are 32 URL-safe chars and unique", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const t = generateToken();
    assert.match(t, /^[A-Za-z0-9_-]{32}$/);
    assert.ok(!seen.has(t));
    seen.add(t);
  }
});

test("mobile normalization and validation", () => {
  assert.equal(normalizeMobile("+91 98765 43210"), "9876543210");
  assert.equal(normalizeMobile("09876543210"), "9876543210");
  assert.ok(isValidMobile("9876543210"));
  assert.ok(!isValidMobile("1234567890"));
  assert.ok(!isValidMobile("98765"));
});

test("shop sign-up, duplicate rejected, login again", async () => {
  const store = new DemoStore(memoryStorage());
  const shop = await store.signUpShop("Sharma Kirana", "98765 43210", "secret1");
  assert.equal((await store.currentShop())?.id, shop.id);
  await assert.rejects(() => store.signUpShop("Other", "9876543210", "secret1"), /already registered/);
  await store.logOut();
  assert.equal(await store.currentShop(), null);
  assert.equal((await store.logInShop("+919876543210", "secret1")).id, shop.id);
  await assert.rejects(() => store.logInShop("9000000001", "secret1"), /No shop found/);
});

test("create delivery, validation, dashboard order, role-locked tokens", async () => {
  const store = new DemoStore(memoryStorage());
  const shop = await store.signUpShop("Sharma Kirana", "9876543210", "secret1");
  const delivery = await store.createDelivery(shop.id, {
    customerName: "Priya Sharma",
    customerMobile: "9812345678",
    riderName: "Ramesh",
    riderMobile: "9898765432",
    pickupNote: "Shop counter",
    dropNote: "Green Heights B",
    orderRef: "Bill 123",
  });
  assert.match(delivery.id, /^DLV-/);
  assert.match(delivery.code, /^\d{4}$/);
  assert.notEqual(delivery.customerToken, delivery.riderToken);
  assert.equal(delivery.status, "Created");

  const base = {
    customerName: "A",
    customerMobile: "9812345678",
    riderName: "B",
    riderMobile: "9898765432",
    pickupNote: "x",
    dropNote: "y",
  };
  await assert.rejects(
    () => store.createDelivery(shop.id, { ...base, customerMobile: "123" }),
    /customer mobile/,
  );
  await assert.rejects(
    () => store.createDelivery(shop.id, { ...base, riderName: " " }),
    /rider name/,
  );
  await assert.rejects(
    () => store.createDelivery(shop.id, { ...base, dropNote: "" }),
    /drop note/,
  );
  await assert.rejects(
    () => store.createDelivery("shop_missing", base),
    /log in/,
  );

  const second = await store.createDelivery(shop.id, {
    ...base,
    customerName: "Amit",
    customerMobile: "9812345679",
  });
  const list = await store.listDeliveries(shop.id);
  assert.equal(list.length, 2);
  assert.ok(list[0].createdAt >= list[1].createdAt);
  assert.equal((await store.listDeliveries("another-shop")).length, 0);
  assert.notEqual(second.id, delivery.id);

  // Tokens open only their own role page.
  assert.equal(
    (await store.findByToken("customer", delivery.customerToken))?.delivery.id,
    delivery.id,
  );
  assert.equal(
    (await store.findByToken("rider", delivery.riderToken))?.delivery.id,
    delivery.id,
  );
  assert.equal(await store.findByToken("rider", delivery.customerToken), null);
  assert.equal(await store.findByToken("customer", delivery.riderToken), null);

  // Tampered / short / empty tokens are rejected.
  const tampered =
    delivery.customerToken.slice(0, -1) +
    (delivery.customerToken.endsWith("A") ? "B" : "A");
  assert.equal(await store.findByToken("customer", tampered), null);
  assert.equal(await store.findByToken("customer", "short"), null);
  assert.equal(await store.findByToken("customer", ""), null);

  // Customer view has the code and shop/rider names.
  const found = await store.findByToken("customer", delivery.customerToken);
  assert.equal(found?.shop?.name, "Sharma Kirana");
  assert.equal(found?.delivery.riderName, "Ramesh");
  assert.match(found!.delivery.code, /^\d{4}$/);
});

import {
  shopEmailForMobile,
  tokenLookupFromRpc,
} from "../lib/supabase-store";

test("supabase shop login identity is the normalized mobile", () => {
  assert.equal(
    shopEmailForMobile("+91 98765 43210"),
    "9876543210@shops.delivery-tracking.invalid",
  );
});

test("supabase token RPC mapping: customer gets code, rider never does", () => {
  const customer = tokenLookupFromRpc("customer", "tok", {
    id: "DLV-ABC234",
    shop_name: "Sharma Kirana",
    rider_name: "Ramesh",
    code: "4821",
    status: "Created",
    created_at: "2026-12-18T00:00:00Z",
  });
  assert.equal(customer.delivery.code, "4821");
  assert.equal(customer.shop?.name, "Sharma Kirana");

  const rider = tokenLookupFromRpc("rider", "tok", {
    id: "DLV-ABC234",
    shop_name: "Sharma Kirana",
    customer_name: "Priya",
    pickup_note: "Counter",
    drop_note: "Green Heights",
    order_ref: "",
    status: "Created",
    created_at: "2026-12-18T00:00:00Z",
  });
  assert.equal(rider.delivery.code, "");
  assert.equal(rider.delivery.customerName, "Priya");
});

test("Feature 2: customer shares location, status + rider pin update", async () => {
  const store = new DemoStore(memoryStorage());
  const shop = await store.signUpShop("Pin Shop", "9876501234", "secret1");
  const d = await store.createDelivery(shop.id, {
    customerName: "Priya", customerMobile: "9812345678",
    riderName: "Ramesh", riderMobile: "9898989898",
    pickupNote: "Counter", dropNote: "Gate", orderRef: "",
  });
  await store.shareCustomerLocation(d.customerToken, 28.6139, 77.209);
  const rider = await store.findByToken("rider", d.riderToken);
  assert.equal(rider?.delivery.customerLat, 28.6139);
  assert.equal(rider?.delivery.status, "Location shared");
  const customer = await store.findByToken("customer", d.customerToken);
  assert.equal(customer?.delivery.customerLng, 77.209);
  // update moves the pin
  await store.shareCustomerLocation(d.customerToken, 28.62, 77.21);
  assert.equal((await store.findByToken("rider", d.riderToken))?.delivery.customerLat, 28.62);
  // rider token cannot share, invalid coords rejected
  await assert.rejects(() => store.shareCustomerLocation(d.riderToken, 28.6, 77.2));
  await assert.rejects(() => store.shareCustomerLocation(d.customerToken, 999, 77.2));
});

test("Feature 3: rider GPS updates, status, stop sharing", async () => {
  const store = new DemoStore(memoryStorage());
  const shop = await store.signUpShop("GPS Shop", "9876501235", "secret1");
  const d = await store.createDelivery(shop.id, {
    customerName: "Priya", customerMobile: "9812345678",
    riderName: "Ramesh", riderMobile: "9898989898",
    pickupNote: "Counter", dropNote: "Gate", orderRef: "",
  });
  await store.shareCustomerLocation(d.customerToken, 28.6139, 77.209);
  await store.updateRiderLocation(d.riderToken, 28.61, 77.2);
  const customer = await store.findByToken("customer", d.customerToken);
  assert.equal(customer?.delivery.riderLat, 28.61);
  assert.equal(customer?.delivery.riderSharing, true);
  assert.equal(customer?.delivery.status, "Rider started");
  await store.updateRiderLocation(d.riderToken, 28.612, 77.205);
  assert.equal((await store.findByToken("customer", d.customerToken))?.delivery.riderLat, 28.612);
  await store.stopRiderSharing(d.riderToken);
  assert.equal((await store.findByToken("customer", d.customerToken))?.delivery.riderSharing, false);
  // customer token cannot stream rider GPS; invalid coords rejected
  await assert.rejects(() => store.updateRiderLocation(d.customerToken, 28.6, 77.2));
  await assert.rejects(() => store.updateRiderLocation(d.riderToken, 999, 77.2));
});

test("Feature 6: code completion, wrong code, cancel", async () => {
  const store = new DemoStore(memoryStorage());
  const shop = await store.signUpShop("Code Shop", "9876501236", "secret1");
  const d = await store.createDelivery(shop.id, {
    customerName: "Priya", customerMobile: "9812345678",
    riderName: "Ramesh", riderMobile: "9898989898",
    pickupNote: "Counter", dropNote: "Gate", orderRef: "",
  });
  await store.updateRiderLocation(d.riderToken, 28.61, 77.2);
  await assert.rejects(() => store.completeDelivery(d.riderToken, "0000" === d.code ? "1111" : "0000"));
  assert.equal((await store.findByToken("customer", d.customerToken))?.delivery.status, "Rider started");
  await store.completeDelivery(d.riderToken, d.code, 28.6139, 77.209);
  const done = await store.findByToken("customer", d.customerToken);
  assert.equal(done?.delivery.status, "Delivered");
  assert.equal(done?.delivery.riderSharing, false);
  assert.equal(done?.delivery.finalLat, 28.6139);
  assert.ok(done?.delivery.deliveredAt);
  // GPS blocked after delivery; cancel after delivery rejected
  await assert.rejects(() => store.updateRiderLocation(d.riderToken, 28.62, 77.21));
  await assert.rejects(() => store.cancelDelivery(d.id));
  const d2 = await store.createDelivery(shop.id, {
    customerName: "Asha", customerMobile: "9812345679",
    riderName: "Ramesh", riderMobile: "9898989898",
    pickupNote: "Counter", dropNote: "Gate", orderRef: "",
  });
  await store.cancelDelivery(d2.id);
  assert.equal((await store.findByToken("rider", d2.riderToken))?.delivery.status, "Cancelled");
});

test("Feature 7: in-delivery chat roles, quick reply, closes on completion", async () => {
  const store = new DemoStore(memoryStorage());
  const shop = await store.signUpShop("Chat Shop", "9876501237", "secret1");
  const d = await store.createDelivery(shop.id, {
    customerName: "Priya", customerMobile: "9812345678",
    riderName: "Ramesh", riderMobile: "9898989898",
    pickupNote: "Counter", dropNote: "Gate", orderRef: "",
  });
  await store.sendTokenMessage(d.customerToken, "I am at the gate");
  await store.sendTokenMessage(d.riderToken, "Reached your building");
  await store.sendShopMessage(d.id, "Please hand over at gate");
  const msgs = await store.listTokenMessages(d.customerToken);
  assert.deepEqual(msgs.map((m) => m.senderRole), ["customer", "rider", "shop"]);
  assert.equal((await store.listShopMessages(d.id)).length, 3);
  await assert.rejects(() => store.sendTokenMessage("tampered-token", "hi"));
  await assert.rejects(() => store.sendTokenMessage(d.customerToken, "   "));
  await store.completeDelivery(d.riderToken, d.code);
  await assert.rejects(() => store.sendTokenMessage(d.customerToken, "thanks"));
  await assert.rejects(() => store.sendShopMessage(d.id, "thanks"));
  assert.equal((await store.listShopMessages(d.id)).length, 3); // history remains
});

import { customerWhatsappMessage, riderWhatsappMessage, whatsappLink } from "../lib/share";

test("Feature 8: WhatsApp share links and messages", () => {
  const link = whatsappLink("+91 98123 45678", "Hello Priya\nTrack: https://x.test/c/abc");
  assert.ok(link.startsWith("https://wa.me/919812345678?text="));
  assert.ok(decodeURIComponent(link.split("text=")[1]).includes("https://x.test/c/abc"));
  const cust = customerWhatsappMessage({
    customerName: "Priya", shopName: "Sharma Store",
    deliveryId: "DLV-ABC123", link: "https://x.test/c/abc",
  });
  assert.ok(cust.includes("Sharma Store") && cust.includes("DLV-ABC123"));
  assert.ok(cust.includes("share your location") && cust.includes("4-digit code"));
  const rider = riderWhatsappMessage({
    riderName: "Ramesh", shopName: "Sharma Store",
    deliveryId: "DLV-ABC123", link: "https://x.test/r/xyz",
  });
  assert.ok(rider.includes("Start delivery") && rider.includes("https://x.test/r/xyz"));
});

test("Super admin overview aggregates all shops (demo)", async () => {
  const store = new DemoStore(memoryStorage());
  const a = await store.signUpShop("Shop A", "9876501238", "secret1");
  await store.createDelivery(a.id, {
    customerName: "Priya", customerMobile: "9812345678",
    riderName: "Ramesh", riderMobile: "9898989898",
    pickupNote: "Counter", dropNote: "Gate", orderRef: "",
  });
  const overview = await store.adminOverview();
  assert.equal(overview?.stats.shops, 1);
  assert.equal(overview?.stats.deliveries, 1);
  assert.equal(overview?.shops[0].deliveries, 1);
  assert.equal(overview?.deliveries[0].shopName, "Shop A");
});

import { smoothGpsPoint, bearingDeg } from "../lib/geo";
test("GPS smoothing rejects jumps and steady pin", () => {
  const prev = { lat: 32.21, lng: 76.32 };
  assert.equal(smoothGpsPoint(prev, { lat: 32.22, lng: 76.32 }, 10), null);
  assert.equal(smoothGpsPoint(prev, { lat: 32.21001, lng: 76.32 }, 20), prev);
  const moved = smoothGpsPoint(prev, { lat: 32.2105, lng: 76.32 }, 10);
  assert.ok(moved && moved.lat > prev.lat && moved.lat < 32.2105);
  assert.ok(Math.abs(bearingDeg(32.21, 76.32, 32.22, 76.32)) < 1);
});

import { recentPeople, todaySummary } from "../lib/insights";
test("Repeat delivery: recent customers/riders from history, newest first", async () => {
  const store = new DemoStore(memoryStorage());
  const shop = await store.signUpShop("Shop R", "9876501239", "secret1");
  const mk = (cn: string, cm: string, rn: string, rm: string, drop: string) =>
    store.createDelivery(shop.id, { customerName: cn, customerMobile: cm, riderName: rn, riderMobile: rm, pickupNote: "Counter", dropNote: drop, orderRef: "" });
  await mk("Priya", "9811111111", "Ramesh", "9898989898", "Old gate");
  await new Promise((r) => setTimeout(r, 5));
  await mk("Amit", "9822222222", "Ramesh", "9898989898", "Tower B");
  await new Promise((r) => setTimeout(r, 5));
  await mk("Priya", "9811111111", "Suresh", "9877777777", "New gate");
  const all = await store.listDeliveries(shop.id);
  const customers = recentPeople(all, "customer");
  assert.deepEqual(customers.map((c) => c.name), ["Priya", "Amit"]);
  assert.equal(customers[0].deliveries, 2);
  assert.equal(customers[0].dropNote, "New gate");
  const riders = recentPeople(all, "rider");
  assert.deepEqual(riders.map((r) => r.name), ["Suresh", "Ramesh"]);
  assert.equal(riders[1].deliveries, 2);
});

test("Today summary counts IST day and average delivery time", async () => {
  const base = {
    shopId: "s", customerName: "A", customerMobile: "9811111111",
    riderName: "R", riderMobile: "9898989898", pickupNote: "", dropNote: "",
    orderRef: "", code: "1234", customerToken: "c", riderToken: "r",
    customerLat: null, customerLng: null, customerLocationUpdatedAt: null,
    riderLat: null, riderLng: null, riderLocationUpdatedAt: null,
    riderSharing: false, finalLat: null, finalLng: null,
  };
  const deliveries = [
    { ...base, id: "DLV-1", status: "Delivered" as const, createdAt: "2026-12-29T04:00:00Z", riderStartedAt: "2026-12-29T04:10:00Z", deliveredAt: "2026-12-29T04:40:00Z" },
    { ...base, id: "DLV-2", status: "On the way" as const, createdAt: "2026-12-29T05:00:00Z", riderStartedAt: "2026-12-29T05:05:00Z", deliveredAt: null },
    { ...base, id: "DLV-3", status: "Delivered" as const, createdAt: "2026-12-28T04:00:00Z", riderStartedAt: "2026-12-28T04:10:00Z", deliveredAt: "2026-12-28T05:10:00Z" },
  ];
  const t = todaySummary(deliveries, new Date("2026-12-29T06:00:00Z"));
  assert.deepEqual(t, { total: 2, delivered: 1, active: 1, cancelled: 0, avgMinutes: 30 });
});

import { planUsage, effectivePlan } from "../lib/plans";
test("Plans: free 3/day limit, starter 15, growth unlimited, expiry falls back", () => {
  const mk = (createdAt: string) => ({ createdAt } as never);
  const today = [mk("2026-12-29T04:00:00Z"), mk("2026-12-29T05:00:00Z"), mk("2026-12-29T06:00:00Z")];
  const now = new Date("2026-12-29T07:00:00Z");
  assert.equal(planUsage("free", null, today, now).atLimit, true);
  assert.equal(planUsage("free", null, today.slice(0, 2), now).remaining, 1);
  assert.equal(planUsage("starter", null, today, now).remaining, 12);
  assert.equal(planUsage("growth", null, today, now).remaining, null);
  assert.equal(effectivePlan("starter", "2026-12-01T00:00:00Z", now).id, "free");
  assert.equal(effectivePlan("starter", "2027-01-29T00:00:00Z", now).id, "starter");
  assert.equal(planUsage(undefined, null, [], now).plan.id, "free");
});
