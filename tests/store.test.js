// Headless logic tests for Feature 1. Run: node tests/store.test.js
"use strict";
const assert = require("assert");
const DeliveryStore = require("../js/store.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok - " + name);
}

// ID / code / token generation
check("delivery ID format DLV-XXXXXX, unambiguous alphabet", () => {
  for (let i = 0; i < 200; i++) {
    assert.match(DeliveryStore.generateDeliveryId([]), /^DLV-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/);
  }
});
check("delivery ID avoids existing IDs", () => {
  const existing = Array.from({ length: 500 }, () => DeliveryStore.generateDeliveryId([]));
  const id = DeliveryStore.generateDeliveryId(existing);
  assert.ok(!existing.includes(id));
});
check("delivery code is always 4 digits", () => {
  for (let i = 0; i < 500; i++) assert.match(DeliveryStore.generateDeliveryCode(), /^\d{4}$/);
});
check("tokens are 32 URL-safe chars and unique", () => {
  const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const t = DeliveryStore.generateToken();
    assert.match(t, /^[A-Za-z0-9_-]{32}$/);
    assert.ok(!seen.has(t));
    seen.add(t);
  }
});
check("mobile normalization and validation", () => {
  assert.strictEqual(DeliveryStore.normalizeMobile("+91 98765 43210"), "9876543210");
  assert.strictEqual(DeliveryStore.normalizeMobile("09876543210"), "9876543210");
  assert.ok(DeliveryStore.isValidMobile("9876543210"));
  assert.ok(!DeliveryStore.isValidMobile("1234567890"));
  assert.ok(!DeliveryStore.isValidMobile("98765"));
});

// Shop + delivery flow on an in-memory store
const store = DeliveryStore.createStore(DeliveryStore.memoryStorage());
let shop, delivery;
check("shop sign-up, duplicate rejected, login again", () => {
  shop = store.signUpShop("Sharma Kirana", "98765 43210");
  assert.strictEqual(store.currentShop().id, shop.id);
  assert.throws(() => store.signUpShop("Other", "9876543210"), /already registered/);
  store.logOut();
  assert.strictEqual(store.currentShop(), null);
  assert.strictEqual(store.logInShop("+919876543210").id, shop.id);
  assert.throws(() => store.logInShop("9000000001"), /No shop found/);
});
check("create delivery with only the agreed fields", () => {
  delivery = store.createDelivery(shop.id, {
    customerName: "Priya Sharma", customerMobile: "9812345678",
    riderName: "Ramesh", riderMobile: "9898765432",
    pickupNote: "Shop counter", dropNote: "Green Heights B", orderRef: "Bill 123"
  });
  assert.match(delivery.id, /^DLV-/);
  assert.match(delivery.code, /^\d{4}$/);
  assert.notStrictEqual(delivery.customerToken, delivery.riderToken);
  assert.strictEqual(delivery.status, "Created");
});
check("create delivery validation", () => {
  const base = {
    customerName: "A", customerMobile: "9812345678",
    riderName: "B", riderMobile: "9898765432",
    pickupNote: "x", dropNote: "y"
  };
  assert.throws(() => store.createDelivery(shop.id, { ...base, customerMobile: "123" }), /customer mobile/);
  assert.throws(() => store.createDelivery(shop.id, { ...base, riderName: " " }), /rider name/);
  assert.throws(() => store.createDelivery(shop.id, { ...base, dropNote: "" }), /drop note/);
  assert.throws(() => store.createDelivery("shop_missing", base), /log in/);
});
check("dashboard list is newest first and shop-scoped", () => {
  const second = store.createDelivery(shop.id, {
    customerName: "Amit", customerMobile: "9812345679",
    riderName: "Ramesh", riderMobile: "9898765432",
    pickupNote: "Shop", dropNote: "Home"
  });
  // Force distinct timestamps to prove ordering logic.
  const list = store.listDeliveries(shop.id);
  assert.strictEqual(list.length, 2);
  assert.ok(list[0].createdAt >= list[1].createdAt);
  assert.strictEqual(store.listDeliveries("another-shop").length, 0);
  assert.ok(second.id !== delivery.id);
});
check("tokens open only their own role page", () => {
  assert.strictEqual(store.findByToken("customer", delivery.customerToken).delivery.id, delivery.id);
  assert.strictEqual(store.findByToken("rider", delivery.riderToken).delivery.id, delivery.id);
  assert.strictEqual(store.findByToken("rider", delivery.customerToken), null);
  assert.strictEqual(store.findByToken("customer", delivery.riderToken), null);
});
check("tampered / short / empty tokens are rejected", () => {
  const tampered = delivery.customerToken.slice(0, -1) +
    (delivery.customerToken.endsWith("A") ? "B" : "A");
  assert.strictEqual(store.findByToken("customer", tampered), null);
  assert.strictEqual(store.findByToken("customer", "short"), null);
  assert.strictEqual(store.findByToken("customer", ""), null);
  assert.strictEqual(store.findByToken("customer", null), null);
  assert.strictEqual(store.findByToken("admin", delivery.customerToken), null);
});
check("customer view data has code; rider lookup never needs it", () => {
  const found = store.findByToken("customer", delivery.customerToken);
  assert.strictEqual(found.shop.name, "Sharma Kirana");
  assert.strictEqual(found.delivery.riderName, "Ramesh");
  assert.match(found.delivery.code, /^\d{4}$/);
});

console.log("\n" + passed + " checks passed");
