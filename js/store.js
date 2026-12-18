/*
 * Data layer for Feature 1.
 *
 * Demo mode stores shops + deliveries in localStorage on this device only.
 * The UI talks only to this module, so the internals can later be swapped
 * for Supabase (Auth + Postgres + RLS) without rewriting the pages:
 *   signUpShop / logInShop  -> Supabase Auth (phone OTP) + shops table
 *   createDelivery          -> insert into deliveries (tokens server-side)
 *   listDeliveries          -> select where shop_id = current shop
 *   findByToken             -> select via a security-definer RPC by token
 */
(function (global) {
  "use strict";

  var STORAGE_KEY = "dtmvp_demo_v1";
  var SESSION_KEY = "dtmvp_demo_session_v1";
  // No 0/O/1/I/L so IDs are easy to read aloud.
  var ID_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

  function randomBytes(count) {
    var bytes = new Uint8Array(count);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(bytes);
      return bytes;
    }
    // Node (tests) fallback.
    var nodeCrypto = typeof require === "function" ? require("crypto") : null;
    if (nodeCrypto) return new Uint8Array(nodeCrypto.randomBytes(count));
    throw new Error("Secure random numbers are not available on this device.");
  }

  function generateDeliveryId(existingIds) {
    var taken = {};
    (existingIds || []).forEach(function (id) { taken[id] = true; });
    for (var attempt = 0; attempt < 100; attempt++) {
      var bytes = randomBytes(6);
      var suffix = "";
      for (var i = 0; i < 6; i++) suffix += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
      var id = "DLV-" + suffix;
      if (!taken[id]) return id;
    }
    throw new Error("Could not create a unique delivery ID. Please try again.");
  }

  function generateDeliveryCode() {
    var bytes = randomBytes(2);
    var value = ((bytes[0] << 8) + bytes[1]) % 10000;
    return String(value).padStart(4, "0");
  }

  function generateToken() {
    // 24 random bytes = 192 bits, shown as 32 URL-safe characters.
    var bytes = randomBytes(24);
    var binary = "";
    bytes.forEach(function (b) { binary += String.fromCharCode(b); });
    var base64 = typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
    return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function normalizeMobile(raw) {
    var digits = String(raw || "").replace(/\D/g, "");
    if (digits.length === 12 && digits.indexOf("91") === 0) digits = digits.slice(2);
    if (digits.length === 11 && digits.charAt(0) === "0") digits = digits.slice(1);
    return digits;
  }

  function isValidMobile(raw) {
    return /^[6-9]\d{9}$/.test(normalizeMobile(raw));
  }

  function memoryStorage() {
    var data = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; }
    };
  }

  function createStore(storage) {
    var store = storage ||
      (typeof localStorage !== "undefined" ? localStorage : memoryStorage());

    function load() {
      try {
        var parsed = JSON.parse(store.getItem(STORAGE_KEY) || "null");
        if (parsed && Array.isArray(parsed.shops) && Array.isArray(parsed.deliveries)) return parsed;
      } catch (e) { /* fall through to empty */ }
      return { shops: [], deliveries: [] };
    }

    function save(db) { store.setItem(STORAGE_KEY, JSON.stringify(db)); }

    function signUpShop(shopName, mobile) {
      shopName = String(shopName || "").trim();
      if (!shopName) throw new Error("Please enter your shop name.");
      if (!isValidMobile(mobile)) throw new Error("Please enter a valid 10-digit mobile number.");
      var db = load();
      var normalized = normalizeMobile(mobile);
      var existing = db.shops.find(function (s) { return s.mobile === normalized; });
      if (existing) throw new Error("This mobile is already registered. Please log in instead.");
      var shop = {
        id: "shop_" + generateToken().slice(0, 16),
        name: shopName,
        mobile: normalized,
        createdAt: new Date().toISOString()
      };
      db.shops.push(shop);
      save(db);
      store.setItem(SESSION_KEY, shop.id);
      return shop;
    }

    function logInShop(mobile) {
      if (!isValidMobile(mobile)) throw new Error("Please enter a valid 10-digit mobile number.");
      var db = load();
      var normalized = normalizeMobile(mobile);
      var shop = db.shops.find(function (s) { return s.mobile === normalized; });
      if (!shop) throw new Error("No shop found with this mobile on this device. Please sign up first.");
      store.setItem(SESSION_KEY, shop.id);
      return shop;
    }

    function currentShop() {
      var id = store.getItem(SESSION_KEY);
      if (!id) return null;
      return load().shops.find(function (s) { return s.id === id; }) || null;
    }

    function logOut() { store.removeItem(SESSION_KEY); }

    function createDelivery(shopId, input) {
      input = input || {};
      var fields = {
        customerName: String(input.customerName || "").trim(),
        customerMobile: normalizeMobile(input.customerMobile),
        riderName: String(input.riderName || "").trim(),
        riderMobile: normalizeMobile(input.riderMobile),
        pickupNote: String(input.pickupNote || "").trim(),
        dropNote: String(input.dropNote || "").trim(),
        orderRef: String(input.orderRef || "").trim()
      };
      if (!fields.customerName) throw new Error("Please enter the customer name.");
      if (!isValidMobile(fields.customerMobile)) throw new Error("Please enter a valid customer mobile number.");
      if (!fields.riderName) throw new Error("Please enter the rider name.");
      if (!isValidMobile(fields.riderMobile)) throw new Error("Please enter a valid rider mobile number.");
      if (!fields.pickupNote) throw new Error("Please enter a pickup note (where the rider picks up).");
      if (!fields.dropNote) throw new Error("Please enter a drop note (where the rider delivers).");

      var db = load();
      if (!db.shops.some(function (s) { return s.id === shopId; })) {
        throw new Error("Please log in as a shop first.");
      }
      var delivery = Object.assign({}, fields, {
        id: generateDeliveryId(db.deliveries.map(function (d) { return d.id; })),
        shopId: shopId,
        code: generateDeliveryCode(),
        customerToken: generateToken(),
        riderToken: generateToken(),
        status: "Created",
        createdAt: new Date().toISOString()
      });
      db.deliveries.push(delivery);
      save(db);
      return delivery;
    }

    function listDeliveries(shopId) {
      return load().deliveries
        .filter(function (d) { return d.shopId === shopId; })
        .sort(function (a, b) { return b.createdAt.localeCompare(a.createdAt); });
    }

    // Returns { delivery, shop } or null. Role matters: a customer token
    // must not open the rider page and vice versa.
    function findByToken(role, token) {
      if (!token || typeof token !== "string" || token.length < 20) return null;
      var db = load();
      var key = role === "customer" ? "customerToken" : role === "rider" ? "riderToken" : null;
      if (!key) return null;
      var delivery = db.deliveries.find(function (d) { return d[key] === token; });
      if (!delivery) return null;
      var shop = db.shops.find(function (s) { return s.id === delivery.shopId; }) || null;
      return { delivery: delivery, shop: shop };
    }

    return {
      signUpShop: signUpShop,
      logInShop: logInShop,
      currentShop: currentShop,
      logOut: logOut,
      createDelivery: createDelivery,
      listDeliveries: listDeliveries,
      findByToken: findByToken
    };
  }

  var api = {
    createStore: createStore,
    memoryStorage: memoryStorage,
    generateDeliveryId: generateDeliveryId,
    generateDeliveryCode: generateDeliveryCode,
    generateToken: generateToken,
    normalizeMobile: normalizeMobile,
    isValidMobile: isValidMobile,
    // Default instance used by the browser app.
    store: createStore()
  };

  global.DeliveryStore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
