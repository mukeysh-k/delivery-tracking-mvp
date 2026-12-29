/**
 * Live end-to-end check against the real Supabase project (Feature 1).
 * Run:  set -a; . ./.env.local; set +a; npx tsx scripts/verify-supabase.ts
 * NOTE (approval gate): new shops start pending and cannot create
 * deliveries until the super admin approves them. For a full run, set
 * TEST_SHOP_MOBILE + TEST_SHOP_PASSWORD to an approved test shop.
 * Without them, the script signs up a fresh shop, verifies the pending
 * block, and stops.
 * Creates a clearly-labelled test shop + delivery, verifies sign-up,
 * login, dashboard list, customer/rider token views and tamper rejection,
 * then deletes the test delivery + shop rows. (The synthetic Auth user
 * remains; it has no shop and cannot see any data.)
 */
import { createClient } from "@supabase/supabase-js";
import { SupabaseStore } from "../lib/supabase-store";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY first");

function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) process.exitCode = 1;
}

const client = createClient(url, key);
const store = new SupabaseStore(client);
// Unique fake mobile per run so re-runs never collide with a real shop.
const mobile = "9" + String(Date.now()).slice(-9);
const password = "Test-" + Math.random().toString(36).slice(2, 10);

async function main() {
let shopId = "";
let deliveryId = "";
try {
  const testMobile = process.env.TEST_SHOP_MOBILE;
  const testPassword = process.env.TEST_SHOP_PASSWORD;
  const shop = testMobile && testPassword
    ? await store.logInShop(testMobile, testPassword)
    : await store.signUpShop("TEST SHOP (auto-check)", mobile, password);
  shopId = shop.id;
  check("shop sign-up/login (mobile + password)", Boolean(shop.id));
  if (shop.status === "pending") {
    let blocked = false;
    try {
      await store.createDelivery(shop.id, {
        customerName: "Test", customerMobile: "9812345678",
        riderName: "Test", riderMobile: "9898765432",
        pickupNote: "counter", dropNote: "home", orderRef: "",
      });
    } catch { blocked = true; }
    check("pending shop cannot create delivery (approval gate)", blocked);
    console.log("Approve this test shop in /admin, then re-run with TEST_SHOP_MOBILE/PASSWORD for the full check.");
    return;
  }

  const delivery = await store.createDelivery(shop.id, {
    customerName: "Test Customer",
    customerMobile: "9812345678",
    riderName: "Test Rider",
    riderMobile: "9898765432",
    pickupNote: "Test counter",
    dropNote: "Test address",
    orderRef: "AUTO-CHECK",
  });
  deliveryId = delivery.id;
  check("create delivery with DLV id + 4-digit code",
    /^DLV-/.test(delivery.id) && /^\d{4}$/.test(delivery.code));

  const list = await store.listDeliveries(shop.id);
  check("dashboard lists the delivery", list.some((d) => d.id === delivery.id));

  const customer = await store.findByToken("customer", delivery.customerToken);
  check("customer link shows shop, rider and code",
    customer?.shop?.name === "TEST SHOP (auto-check)" &&
    customer?.delivery.riderName === "Test Rider" &&
    customer?.delivery.code === delivery.code);

  const rider = await store.findByToken("rider", delivery.riderToken);
  check("rider link shows customer + notes, never the code",
    rider?.delivery.customerName === "Test Customer" &&
    rider?.delivery.dropNote === "Test address" &&
    rider?.delivery.code === "");

  const tampered = delivery.customerToken.slice(0, -1) +
    (delivery.customerToken.endsWith("A") ? "B" : "A");
  check("names in token views for greeting",
    customer?.delivery.customerName === "Test Customer" &&
    rider?.delivery.riderName === "Test Rider");
  check("tampered token rejected", (await store.findByToken("customer", tampered)) === null);
  // Feature 2: customer shares pin; rider + dashboard see it
  await store.shareCustomerLocation(delivery.customerToken, 28.6139, 77.209);
  const riderAfterPin = await store.findByToken("rider", delivery.riderToken);
  check("customer pin visible on rider link + status Location shared",
    riderAfterPin?.delivery.customerLat === 28.6139 &&
    riderAfterPin?.delivery.status === "Location shared");
  const listAfterPin = await store.listDeliveries(shop.id);
  check("dashboard shows Location shared pin",
    listAfterPin.some((d) => d.id === delivery.id && d.customerLng === 77.209));
  let riderShareRejected = false;
  try { await store.shareCustomerLocation(delivery.riderToken, 28.6, 77.2); }
  catch { riderShareRejected = true; }
  check("rider token cannot set customer location", riderShareRejected);
  // Feature 3: rider streams GPS; customer + dashboard see it; stop works
  await store.updateRiderLocation(delivery.riderToken, 28.61, 77.2);
  const customerAfterRider = await store.findByToken("customer", delivery.customerToken);
  check("rider GPS visible on customer link + status Rider started",
    customerAfterRider?.delivery.riderLat === 28.61 &&
    customerAfterRider?.delivery.riderSharing === true &&
    customerAfterRider?.delivery.status === "Rider started");
  await store.stopRiderSharing(delivery.riderToken);
  const startedView = await store.findByToken("customer", delivery.customerToken);
  check("rider start time recorded", Boolean(startedView?.delivery.riderStartedAt));
  check("stop sharing flips rider_sharing off",
    (await store.findByToken("customer", delivery.customerToken))?.delivery.riderSharing === false);
  let customerGpsRejected = false;
  try { await store.updateRiderLocation(delivery.customerToken, 28.6, 77.2); }
  catch { customerGpsRejected = true; }
  check("customer token cannot stream rider GPS", customerGpsRejected);
  // Feature 7: chat exchange + roles, tampered token rejected
  await store.sendTokenMessage(delivery.customerToken, "I am at the gate");
  await store.sendTokenMessage(delivery.riderToken, "Reached your building");
  await store.sendShopMessage(delivery.id, "Please hand over at gate");
  const chatMsgs = await store.listTokenMessages(delivery.customerToken);
  check("chat exchange customer/rider/shop with correct roles",
    chatMsgs.map((m) => m.senderRole).join(",") === "customer,rider,shop");
  let tamperedChatRejected = false;
  try { await store.sendTokenMessage("tampered-token", "hi"); }
  catch { tamperedChatRejected = true; }
  check("tampered token cannot chat", tamperedChatRejected);
  // Feature 6: wrong code rejected, correct code completes with proof
  let wrongCodeRejected = false;
  try {
    await store.completeDelivery(delivery.riderToken, delivery.code === "0000" ? "1111" : "0000");
  } catch { wrongCodeRejected = true; }
  check("wrong delivery code cannot complete", wrongCodeRejected);
  await store.completeDelivery(delivery.riderToken, delivery.code, 28.6139, 77.209);
  const completed = await store.findByToken("customer", delivery.customerToken);
  check("correct code completes + proof recorded + sharing off",
    completed?.delivery.status === "Delivered" &&
    completed?.delivery.riderSharing === false &&
    completed?.delivery.finalLat === 28.6139 &&
    Boolean(completed?.delivery.deliveredAt));
  let chatClosedRejected = false;
  try { await store.sendTokenMessage(delivery.customerToken, "thanks"); }
  catch { chatClosedRejected = true; }
  check("chat closes after delivery, shop history remains",
    chatClosedRejected && (await store.listShopMessages(delivery.id)).length === 3);
  check("customer token cannot open rider view",
    (await store.findByToken("rider", delivery.customerToken)) === null);

  check("non-admin shop cannot open super admin overview",
    (await store.adminOverview()) === null);
  await store.logOut();
  check("logout clears session", (await store.currentShop()) === null);
  const again = await store.logInShop(mobile, password);
  check("login again with mobile + password", again.id === shop.id);
} finally {
  // Clean up test rows (owner RLS allows deleting own delivery + shop).
  if (deliveryId) await client.from("deliveries").delete().eq("id", deliveryId);
  if (shopId) await client.from("shops").delete().eq("id", shopId);
  await store.logOut().catch(() => {});
  console.log("cleanup: test delivery + shop rows deleted");
}

}
main().catch((e)=>{console.error(e);process.exitCode=1;});
