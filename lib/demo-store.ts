/**
 * DEMO data layer — clearly labelled, temporary.
 *
 * Stores shops + deliveries in localStorage on this device only, because
 * no Supabase project/keys exist yet. Links therefore open only on the
 * same device/browser. This is NOT the agreed production stack; it exists
 * so Feature 1 screens and flows can be tested before accounts are created.
 * The Supabase implementation will satisfy the same DeliveryStore interface.
 */
import {
  generateDeliveryCode,
  generateDeliveryId,
  generateToken,
  isValidMobile,
  normalizeMobile,
} from "./ids";
import type {
  AdminOverview,
  ChatMessage,
  ChatRole,
  CreateDeliveryInput,
  Delivery,
  DeliveryStore,
  Role,
  Shop,
  TokenLookup,
} from "./types";

const STORAGE_KEY = "dtmvp_demo_v1";
const SESSION_KEY = "dtmvp_demo_session_v1";

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function memoryStorage(): StorageAdapter {
  const data = new Map<string, string>();
  return {
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
  };
}

interface DemoDb {
  shops: Shop[];
  deliveries: Delivery[];
  messages?: (ChatMessage & { deliveryId: string })[];
}

export class DemoStore implements DeliveryStore {
  readonly mode = "demo" as const;
  private storage: StorageAdapter;

  constructor(storage?: StorageAdapter) {
    this.storage =
      storage ??
      (typeof localStorage !== "undefined" ? localStorage : memoryStorage());
  }

  private load(): DemoDb {
    try {
      const parsed = JSON.parse(this.storage.getItem(STORAGE_KEY) ?? "null");
      if (parsed && Array.isArray(parsed.shops) && Array.isArray(parsed.deliveries)) {
        return parsed as DemoDb;
      }
    } catch {
      // fall through to empty
    }
    return { shops: [], deliveries: [] };
  }

  private save(db: DemoDb): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(db));
  }

  async signUpShop(shopName: string, mobile: string, password: string): Promise<Shop> {
    const name = String(shopName ?? "").trim();
    if (!name) throw new Error("Please enter your shop name.");
    if (!isValidMobile(mobile)) {
      throw new Error("Please enter a valid 10-digit mobile number.");
    }
    if (!password || password.length < 6) {
      throw new Error("Please choose a password of at least 6 characters.");
    }
    const db = this.load();
    const normalized = normalizeMobile(mobile);
    if (db.shops.some((s) => s.mobile === normalized)) {
      throw new Error("This mobile is already registered. Please log in instead.");
    }
    const shop: Shop = {
      id: `shop_${generateToken().slice(0, 16)}`,
      name,
      mobile: normalized,
      createdAt: new Date().toISOString(),
    };
    db.shops.push(shop);
    this.save(db);
    this.storage.setItem(SESSION_KEY, shop.id);
    return shop;
  }

  async logInShop(mobile: string, _password: string): Promise<Shop> {
    if (!isValidMobile(mobile)) {
      throw new Error("Please enter a valid 10-digit mobile number.");
    }
    const normalized = normalizeMobile(mobile);
    const shop = this.load().shops.find((s) => s.mobile === normalized);
    if (!shop) {
      throw new Error(
        "No shop found with this mobile on this device. Please sign up first.",
      );
    }
    this.storage.setItem(SESSION_KEY, shop.id);
    return shop;
  }

  async currentShop(): Promise<Shop | null> {
    const id = this.storage.getItem(SESSION_KEY);
    if (!id) return null;
    return this.load().shops.find((s) => s.id === id) ?? null;
  }

  async logOut(): Promise<void> {
    this.storage.removeItem(SESSION_KEY);
  }

  async createDelivery(
    shopId: string,
    input: CreateDeliveryInput,
  ): Promise<Delivery> {
    const fields = {
      customerName: String(input.customerName ?? "").trim(),
      customerMobile: normalizeMobile(input.customerMobile),
      riderName: String(input.riderName ?? "").trim(),
      riderMobile: normalizeMobile(input.riderMobile),
      pickupNote: String(input.pickupNote ?? "").trim(),
      dropNote: String(input.dropNote ?? "").trim(),
      orderRef: String(input.orderRef ?? "").trim(),
    };
    if (!fields.customerName) throw new Error("Please enter the customer name.");
    if (!isValidMobile(fields.customerMobile)) {
      throw new Error("Please enter a valid customer mobile number.");
    }
    if (!fields.riderName) throw new Error("Please enter the rider name.");
    if (!isValidMobile(fields.riderMobile)) {
      throw new Error("Please enter a valid rider mobile number.");
    }
    if (!fields.pickupNote) {
      throw new Error("Please enter a pickup note (where the rider picks up).");
    }
    if (!fields.dropNote) {
      throw new Error("Please enter a drop note (where the rider delivers).");
    }

    const db = this.load();
    if (!db.shops.some((s) => s.id === shopId)) {
      throw new Error("Please log in as a shop first.");
    }
    const delivery: Delivery = {
      ...fields,
      id: generateDeliveryId(db.deliveries.map((d) => d.id)),
      shopId,
      code: generateDeliveryCode(),
      customerToken: generateToken(),
      riderToken: generateToken(),
      status: "Created",
      createdAt: new Date().toISOString(),
      customerLat: null,
      customerLng: null,
      customerLocationUpdatedAt: null,
      riderLat: null,
      riderLng: null,
      riderLocationUpdatedAt: null,
      riderSharing: false,
      deliveredAt: null,
      riderStartedAt: null,
      finalLat: null,
      finalLng: null,
      codeAttempts: 0,
    };
    db.deliveries.push(delivery);
    this.save(db);
    return delivery;
  }

  async listDeliveries(shopId: string): Promise<Delivery[]> {
    return this.load()
      .deliveries.filter((d) => d.shopId === shopId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Role matters: a customer token must not open the rider page and vice versa. */
  async findByToken(role: Role, token: string): Promise<TokenLookup | null> {
    if (!token || typeof token !== "string" || token.length < 20) return null;
    const key =
      role === "customer"
        ? "customerToken"
        : role === "rider"
          ? "riderToken"
          : null;
    if (!key) return null;
    const db = this.load();
    const delivery = db.deliveries.find((d) => d[key] === token);
    if (!delivery) return null;
    const shop = db.shops.find((s) => s.id === delivery.shopId) ?? null;
    return { delivery, shop };
  }

  async shareCustomerLocation(token: string, lat: number, lng: number): Promise<void> {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
        !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new Error("That location looks invalid. Please try again.");
    }
    const db = this.load();
    const delivery = db.deliveries.find((d) => d.customerToken === token);
    if (!delivery) throw new Error("Link not found.");
    delivery.customerLat = lat;
    delivery.customerLng = lng;
    delivery.customerLocationUpdatedAt = new Date().toISOString();
    if (delivery.status === "Created") delivery.status = "Location shared";
    this.save(db);
  }

  async updateRiderLocation(token: string, lat: number, lng: number): Promise<void> {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
        !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new Error("That location looks invalid. Please try again.");
    }
    const db = this.load();
    const delivery = db.deliveries.find((d) => d.riderToken === token);
    if (!delivery || delivery.status === "Delivered" || delivery.status === "Cancelled") {
      throw new Error("Link not found.");
    }
    delivery.riderLat = lat;
    delivery.riderLng = lng;
    delivery.riderLocationUpdatedAt = new Date().toISOString();
    delivery.riderSharing = true;
    delivery.riderStartedAt = delivery.riderStartedAt ?? delivery.riderLocationUpdatedAt;
    if (delivery.status === "Created" || delivery.status === "Location shared") {
      delivery.status = "Rider started";
    }
    this.save(db);
  }

  async stopRiderSharing(token: string): Promise<void> {
    const db = this.load();
    const delivery = db.deliveries.find((d) => d.riderToken === token);
    if (!delivery) throw new Error("Link not found.");
    delivery.riderSharing = false;
    this.save(db);
  }

  async completeDelivery(token: string, code: string, lat?: number | null, lng?: number | null): Promise<void> {
    const db = this.load();
    const delivery = db.deliveries.find((d) => d.riderToken === token);
    if (!delivery) throw new Error("Link not found.");
    if (delivery.status === "Delivered") return;
    if (delivery.status === "Cancelled") throw new Error("This delivery was cancelled by the shop.");
    if ((delivery.codeAttempts ?? 0) >= 5) {
      throw new Error("Too many wrong code attempts. Please ask the shop for help.");
    }
    if (code !== delivery.code) {
      delivery.codeAttempts = (delivery.codeAttempts ?? 0) + 1;
      this.save(db);
      throw new Error("Wrong delivery code. Please check with the customer and try again.");
    }
    delivery.status = "Delivered";
    delivery.deliveredAt = new Date().toISOString();
    delivery.riderSharing = false;
    delivery.finalLat = lat ?? delivery.riderLat;
    delivery.finalLng = lng ?? delivery.riderLng;
    if (lat != null && lng != null) {
      delivery.riderLat = lat;
      delivery.riderLng = lng;
      delivery.riderLocationUpdatedAt = delivery.deliveredAt;
    }
    this.save(db);
  }

  async cancelDelivery(deliveryId: string): Promise<void> {
    const db = this.load();
    const delivery = db.deliveries.find((d) => d.id === deliveryId);
    if (!delivery) throw new Error("Delivery not found.");
    if (delivery.status === "Delivered") throw new Error("Already delivered.");
    delivery.status = "Cancelled";
    delivery.riderSharing = false;
    this.save(db);
  }

  private chatDelivery(db: DemoDb, token: string): { delivery: Delivery; role: ChatRole } {
    const delivery = db.deliveries.find(
      (d) => d.customerToken === token || d.riderToken === token,
    );
    if (!delivery) throw new Error("Link not found.");
    return { delivery, role: delivery.customerToken === token ? "customer" : "rider" };
  }

  async listTokenMessages(token: string): Promise<ChatMessage[]> {
    const db = this.load();
    const { delivery } = this.chatDelivery(db, token);
    return (db.messages ?? [])
      .filter((m) => m.deliveryId === delivery.id)
      .map(({ deliveryId: _ignored, ...m }) => m);
  }

  async sendTokenMessage(token: string, body: string): Promise<ChatMessage> {
    const text = body.trim();
    if (!text || text.length > 500) throw new Error("Message must be 1-500 characters.");
    const db = this.load();
    const { delivery, role } = this.chatDelivery(db, token);
    if (delivery.status === "Delivered" || delivery.status === "Cancelled") {
      throw new Error("Chat is closed for this delivery.");
    }
    const msg = {
      id: generateToken(),
      deliveryId: delivery.id,
      senderRole: role,
      body: text,
      createdAt: new Date().toISOString(),
    };
    db.messages = [...(db.messages ?? []), msg];
    this.save(db);
    const { deliveryId: _ignored, ...rest } = msg;
    return rest;
  }

  async listShopMessages(deliveryId: string): Promise<ChatMessage[]> {
    const db = this.load();
    return (db.messages ?? [])
      .filter((m) => m.deliveryId === deliveryId)
      .map(({ deliveryId: _ignored, ...m }) => m);
  }

  async sendShopMessage(deliveryId: string, body: string): Promise<ChatMessage> {
    const text = body.trim();
    if (!text || text.length > 500) throw new Error("Message must be 1-500 characters.");
    const db = this.load();
    const delivery = db.deliveries.find((d) => d.id === deliveryId);
    if (!delivery) throw new Error("Delivery not found.");
    if (delivery.status === "Delivered" || delivery.status === "Cancelled") {
      throw new Error("Chat is closed for this delivery.");
    }
    const msg = {
      id: generateToken(),
      deliveryId,
      senderRole: "shop" as const,
      body: text,
      createdAt: new Date().toISOString(),
    };
    db.messages = [...(db.messages ?? []), msg];
    this.save(db);
    const { deliveryId: _ignored, ...rest } = msg;
    return rest;
  }

  async setShopStatus(): Promise<void> {
    // Demo mode has no approval gate.
  }

  async setShopPlan(): Promise<void> {
    // Demo mode has no plans.
  }

  async adminOverview(): Promise<AdminOverview> {
    const db = this.load();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const shopName = (id: string) => db.shops.find((x) => x.id === id)?.name ?? "—";
    return {
      stats: {
        shops: db.shops.length,
        pending: 0,
        deliveries: db.deliveries.length,
        deliveriesToday: db.deliveries.filter((d) => new Date(d.createdAt) >= today).length,
        active: db.deliveries.filter((d) => d.status !== "Delivered" && d.status !== "Cancelled").length,
        delivered: db.deliveries.filter((d) => d.status === "Delivered").length,
        cancelled: db.deliveries.filter((d) => d.status === "Cancelled").length,
      },
      shops: db.shops.map((shop) => {
        const mine = db.deliveries.filter((d) => d.shopId === shop.id);
        return {
          id: shop.id, name: shop.name, mobile: shop.mobile, isAdmin: false,
        status: "approved",
        plan: "free",
        planExpiresAt: null,
          createdAt: shop.createdAt, deliveries: mine.length,
          delivered: mine.filter((d) => d.status === "Delivered").length,
          lastDeliveryAt: mine[0]?.createdAt ?? null,
        };
      }),
      deliveries: [...db.deliveries]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 100)
        .map((d) => ({
          id: d.id, shopName: shopName(d.shopId), customerName: d.customerName,
          riderName: d.riderName, status: d.status, orderRef: d.orderRef,
          createdAt: d.createdAt, riderStartedAt: d.riderStartedAt,
          deliveredAt: d.deliveredAt,
        })),
    };
  }
}
