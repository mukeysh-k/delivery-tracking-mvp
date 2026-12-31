export type Role = "customer" | "rider";

export type DeliveryStatus =
  | "Created"
  | "Location shared"
  | "Rider started"
  | "On the way"
  | "Delivered"
  | "Cancelled";

export interface Shop {
  id: string;
  name: string;
  mobile: string;
  createdAt: string;
  /** Pricing plan id (free/starter/growth); set by admin, never by the shop. */
  plan?: string;
  planExpiresAt?: string | null;
  /** Admin approval: pending shops cannot create deliveries. */
  status?: "pending" | "approved" | "rejected";
}

export interface Delivery {
  id: string; // DLV-XXXXXX
  shopId: string;
  customerName: string;
  customerMobile: string;
  riderName: string;
  riderMobile: string;
  pickupNote: string;
  dropNote: string;
  orderRef: string;
  code: string; // 4 digits, shown only on the customer link
  customerToken: string;
  riderToken: string;
  status: DeliveryStatus;
  createdAt: string;
  // Features 2-3 (customer pin, rider live GPS). Null until then.
  customerLat: number | null;
  customerLng: number | null;
  customerLocationUpdatedAt: string | null;
  riderLat: number | null;
  riderLng: number | null;
  riderLocationUpdatedAt: string | null;
  riderSharing: boolean;
  deliveredAt: string | null;
  riderStartedAt: string | null;
  finalLat: number | null;
  finalLng: number | null;
  codeAttempts?: number;
}

export interface CreateDeliveryInput {
  customerName: string;
  customerMobile: string;
  riderName: string;
  riderMobile: string;
  pickupNote: string;
  dropNote: string;
  orderRef?: string;
}

export type ChatRole = "customer" | "rider" | "shop";

export interface ChatMessage {
  id: string;
  senderRole: ChatRole;
  body: string;
  createdAt: string;
}

export interface AdminOverview {
  stats: {
    shops: number;
    pending: number;
    deliveries: number;
    deliveriesToday: number;
    active: number;
    delivered: number;
    cancelled: number;
  };
  shops: {
    id: string;
    name: string;
    mobile: string;
    isAdmin: boolean;
    status: string;
    plan: string;
    planExpiresAt: string | null;
    createdAt: string;
    deliveries: number;
    delivered: number;
    lastDeliveryAt: string | null;
  }[];
  deliveries: {
    id: string;
    shopName: string;
    customerName: string;
    riderName: string;
    status: DeliveryStatus;
    orderRef: string;
    createdAt: string;
    riderStartedAt: string | null;
    deliveredAt: string | null;
  }[];
}

export interface TokenLookup {
  delivery: Delivery;
  shop: Shop | null;
}

/**
 * Data layer contract. Pages talk only to this interface.
 * DemoStore (localStorage, one device) until Supabase env vars exist,
 * then SupabaseStore (Auth + Postgres + RLS). Shop login is mobile +
 * password (free-first; phone OTP needs a paid SMS provider).
 * Methods are async because Supabase calls are async.
 */
export interface DeliveryStore {
  readonly mode: "demo" | "supabase";
  signUpShop(shopName: string, mobile: string, password: string): Promise<Shop>;
  logInShop(mobile: string, password: string): Promise<Shop>;
  currentShop(): Promise<Shop | null>;
  logOut(): Promise<void>;
  createDelivery(shopId: string, input: CreateDeliveryInput): Promise<Delivery>;
  listDeliveries(shopId: string): Promise<Delivery[]>;
  findByToken(role: Role, token: string): Promise<TokenLookup | null>;
  /** Feature 2: customer link saves/updates their pin (no login). */
  shareCustomerLocation(token: string, lat: number, lng: number): Promise<void>;
  /** Feature 3: rider link streams live GPS (no login). */
  updateRiderLocation(token: string, lat: number, lng: number): Promise<void>;
  stopRiderSharing(token: string): Promise<void>;
  /** Feature 6: rider completes with customer code; shop can cancel. */
  completeDelivery(token: string, code: string, lat?: number | null, lng?: number | null): Promise<void>;
  cancelDelivery(deliveryId: string): Promise<void>;
  /** Feature 7: in-delivery chat. Token role is derived from the token. */
  listTokenMessages(token: string): Promise<ChatMessage[]>;
  sendTokenMessage(token: string, body: string): Promise<ChatMessage>;
  listShopMessages(deliveryId: string): Promise<ChatMessage[]>;
  sendShopMessage(deliveryId: string, body: string): Promise<ChatMessage>;
  /** Super admin (read-only): null when the signed-in shop is not admin. */
  adminOverview(): Promise<AdminOverview | null>;
  /** Super admin approves/rejects a shop account. */
  setShopStatus(shopId: string, status: "pending" | "approved" | "rejected"): Promise<void>;
  /** Super admin sets/renews a shop plan (months added to expiry). */
  setShopPlan(shopId: string, plan: "free" | "starter" | "growth" | "api", months: number): Promise<void>;
}
