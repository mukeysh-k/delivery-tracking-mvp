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
  riderLat: number | null;
  riderLng: number | null;
  riderLocationUpdatedAt: string | null;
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

export interface TokenLookup {
  delivery: Delivery;
  shop: Shop | null;
}

/**
 * Data layer contract. Pages talk only to this interface.
 * Today: DemoStore (localStorage, one device).
 * Next: SupabaseStore (Auth + Postgres + RLS + Realtime) with the
 * same methods, so pages do not change when Supabase is connected.
 * Methods are async because Supabase calls are async.
 */
export interface DeliveryStore {
  readonly mode: "demo" | "supabase";
  signUpShop(shopName: string, mobile: string): Promise<Shop>;
  logInShop(mobile: string): Promise<Shop>;
  currentShop(): Promise<Shop | null>;
  logOut(): Promise<void>;
  createDelivery(shopId: string, input: CreateDeliveryInput): Promise<Delivery>;
  listDeliveries(shopId: string): Promise<Delivery[]>;
  findByToken(role: Role, token: string): Promise<TokenLookup | null>;
}
