/**
 * Supabase data layer — the agreed production stack (Auth + Postgres + RLS).
 * Same DeliveryStore interface as the demo store, so pages do not change.
 *
 * Shop login, free-first: mobile number + password. Supabase phone-OTP
 * needs a paid SMS provider, so the mobile is mapped to an internal
 * synthetic email for Supabase Auth (the real mobile lives, unique, in
 * public.shops). This requires ONE dashboard setting on the free project:
 *   Authentication -> Providers -> Email -> "Confirm email" OFF
 * otherwise sign-up waits for a confirmation mail that can never arrive.
 * Trade-off, flagged for Mukeysh: no email password-reset with a synthetic
 * address; a forgotten shop password needs manual reset for now.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  generateDeliveryCode,
  generateDeliveryId,
  generateToken,
  isValidMobile,
  normalizeMobile,
} from "./ids";
import { getSupabaseClient } from "./supabase";
import type {
  AdminOverview,
  ChatMessage,
  ChatRole,
  CreateDeliveryInput,
  Delivery,
  DeliveryStatus,
  DeliveryStore,
  Role,
  Shop,
  TokenLookup,
} from "./types";

export function shopEmailForMobile(mobile: string): string {
  return `${normalizeMobile(mobile)}@shops.delivery-tracking.invalid`;
}

interface ShopRow {
  id: string;
  name: string;
  mobile: string;
  created_at: string;
  plan?: string | null;
  plan_expires_at?: string | null;
  status?: string | null;
}

interface DeliveryRow {
  id: string;
  shop_id: string;
  customer_name: string;
  customer_mobile: string;
  rider_name: string;
  rider_mobile: string;
  pickup_note: string;
  drop_note: string;
  order_ref: string;
  code: string;
  customer_token: string;
  rider_token: string;
  status: DeliveryStatus;
  created_at: string;
  customer_lat: number | null;
  customer_lng: number | null;
  customer_location_updated_at: string | null;
  rider_lat: number | null;
  rider_lng: number | null;
  rider_location_updated_at: string | null;
  rider_sharing: boolean | null;
  delivered_at: string | null;
  rider_started_at: string | null;
  final_lat: number | null;
  final_lng: number | null;
}

export function shopFromRow(row: ShopRow): Shop {
  return {
    id: row.id,
    name: row.name,
    mobile: row.mobile,
    createdAt: row.created_at,
    plan: row.plan ?? "free",
    planExpiresAt: row.plan_expires_at ?? null,
    status: (row.status as Shop["status"]) ?? "approved",
  };
}

export function deliveryFromRow(row: DeliveryRow): Delivery {
  return {
    id: row.id,
    shopId: row.shop_id,
    customerName: row.customer_name,
    customerMobile: row.customer_mobile,
    riderName: row.rider_name,
    riderMobile: row.rider_mobile,
    pickupNote: row.pickup_note,
    dropNote: row.drop_note,
    orderRef: row.order_ref ?? "",
    code: row.code,
    customerToken: row.customer_token,
    riderToken: row.rider_token,
    status: row.status,
    createdAt: row.created_at,
    customerLat: row.customer_lat,
    customerLng: row.customer_lng,
    customerLocationUpdatedAt: row.customer_location_updated_at ?? null,
    riderLat: row.rider_lat,
    riderLng: row.rider_lng,
    riderLocationUpdatedAt: row.rider_location_updated_at,
    riderSharing: row.rider_sharing ?? false,
    deliveredAt: row.delivered_at ?? null,
    riderStartedAt: row.rider_started_at ?? null,
    finalLat: row.final_lat ?? null,
    finalLng: row.final_lng ?? null,
  };
}

/**
 * Map the get_delivery_by_token RPC result (role-appropriate fields only)
 * into the page shape. The rider payload has no code key at all, so the
 * mapped rider delivery carries an empty code — never the real one.
 */
export function tokenLookupFromRpc(
  role: Role,
  token: string,
  data: Record<string, unknown>,
): TokenLookup {
  const str = (key: string) =>
    typeof data[key] === "string" ? (data[key] as string) : "";
  const num = (key: string) =>
    typeof data[key] === "number" ? (data[key] as number) : null;
  const delivery: Delivery = {
    id: str("id"),
    shopId: "",
    customerName: str("customer_name"),
    customerMobile: "",
    riderName: str("rider_name"),
    riderMobile: "",
    pickupNote: str("pickup_note"),
    dropNote: str("drop_note"),
    orderRef: str("order_ref"),
    code: role === "customer" ? str("code") : "",
    customerToken: role === "customer" ? token : "",
    riderToken: role === "rider" ? token : "",
    status: (str("status") || "Created") as DeliveryStatus,
    createdAt: str("created_at"),
    customerLat: num("customer_lat"),
    customerLng: num("customer_lng"),
    customerLocationUpdatedAt: str("customer_location_updated_at") || null,
    riderLat: num("rider_lat"),
    riderLng: num("rider_lng"),
    riderLocationUpdatedAt: str("rider_location_updated_at") || null,
    riderSharing: data.rider_sharing === true,
    deliveredAt: str("delivered_at") || null,
    riderStartedAt: str("rider_started_at") || null,
    finalLat: num("final_lat"),
    finalLng: num("final_lng"),
  };
  const shop: Shop | null = data.shop_name
    ? { id: "", name: str("shop_name"), mobile: "", createdAt: "" }
    : null;
  return { delivery, shop };
}

function validateShopInput(name: string, mobile: string, password: string) {
  if (!name.trim()) throw new Error("Please enter your shop name.");
  if (!isValidMobile(mobile)) {
    throw new Error("Please enter a valid 10-digit mobile number.");
  }
  if (!password || password.length < 6) {
    throw new Error("Please choose a password of at least 6 characters.");
  }
}

export class SupabaseStore implements DeliveryStore {
  readonly mode = "supabase" as const;
  private client: SupabaseClient;

  constructor(client?: SupabaseClient) {
    const resolved = client ?? getSupabaseClient();
    if (!resolved) throw new Error("Supabase is not configured yet.");
    this.client = resolved;
  }

  async signUpShop(
    shopName: string,
    mobile: string,
    password: string,
  ): Promise<Shop> {
    validateShopInput(shopName, mobile, password);
    const normalized = normalizeMobile(mobile);
    const { data, error } = await this.client.auth.signUp({
      email: shopEmailForMobile(normalized),
      password,
    });
    if (error) {
      if (/already registered/i.test(error.message)) {
        throw new Error("This mobile is already registered. Please log in instead.");
      }
      throw new Error(error.message);
    }
    if (!data.user) throw new Error("Sign-up failed. Please try again.");
    if (!data.session) {
      // Email confirmation is still ON in the Supabase dashboard; the
      // synthetic address can never receive the confirmation mail.
      throw new Error(
        "Supabase setup incomplete: turn OFF 'Confirm email' under Authentication → Providers → Email, then sign up again.",
      );
    }
    const { data: row, error: insertError } = await this.client
      .from("shops")
      .insert({ owner_id: data.user.id, name: shopName.trim(), mobile: normalized })
      .select("id,name,mobile,created_at")
      .single();
    if (insertError) {
      await this.client.auth.signOut();
      if (insertError.code === "23505") {
        throw new Error("This mobile is already registered. Please log in instead.");
      }
      throw new Error(insertError.message);
    }
    return shopFromRow(row as ShopRow);
  }

  async logInShop(mobile: string, password: string): Promise<Shop> {
    if (!isValidMobile(mobile)) {
      throw new Error("Please enter a valid 10-digit mobile number.");
    }
    if (!password) throw new Error("Please enter your password.");
    const { error } = await this.client.auth.signInWithPassword({
      email: shopEmailForMobile(mobile),
      password,
    });
    if (error) {
      throw new Error("Mobile number or password is incorrect. Please try again.");
    }
    const shop = await this.currentShop();
    if (!shop) {
      await this.client.auth.signOut();
      throw new Error("No shop found for this mobile. Please sign up first.");
    }
    return shop;
  }

  async currentShop(): Promise<Shop | null> {
    const { data } = await this.client.auth.getUser();
    if (!data.user) return null;
    const { data: row, error } = await this.client
      .from("shops")
      .select("id,name,mobile,created_at,plan,plan_expires_at,status")
      .eq("owner_id", data.user.id)
      .maybeSingle();
    if (error) {
      // plans.sql not run yet: plan columns do not exist. Fall back so
      // login keeps working; everyone counts as Free until then.
      const retry = await this.client
        .from("shops")
        .select("id,name,mobile,created_at")
        .eq("owner_id", data.user.id)
        .maybeSingle();
      if (retry.error || !retry.data) return null;
      return shopFromRow(retry.data as ShopRow);
    }
    if (!row) return null;
    return shopFromRow(row as ShopRow);
  }

  async logOut(): Promise<void> {
    await this.client.auth.signOut();
  }

  async createDelivery(
    shopId: string,
    input: CreateDeliveryInput,
  ): Promise<Delivery> {
    const fields = {
      customer_name: String(input.customerName ?? "").trim(),
      customer_mobile: normalizeMobile(input.customerMobile),
      rider_name: String(input.riderName ?? "").trim(),
      rider_mobile: normalizeMobile(input.riderMobile),
      pickup_note: String(input.pickupNote ?? "").trim(),
      drop_note: String(input.dropNote ?? "").trim(),
      order_ref: String(input.orderRef ?? "").trim(),
    };
    if (!fields.customer_name) throw new Error("Please enter the customer name.");
    if (!isValidMobile(fields.customer_mobile)) {
      throw new Error("Please enter a valid customer mobile number.");
    }
    if (!fields.rider_name) throw new Error("Please enter the rider name.");
    if (!isValidMobile(fields.rider_mobile)) {
      throw new Error("Please enter a valid rider mobile number.");
    }
    if (!fields.pickup_note) {
      throw new Error("Please enter a pickup note (where the rider picks up).");
    }
    if (!fields.drop_note) {
      throw new Error("Please enter a drop note (where the rider delivers).");
    }

    // Retry only on ID/token collision (unique violation); anything else
    // (RLS, validation) is a real error and surfaces immediately.
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: row, error } = await this.client
        .from("deliveries")
        .insert({
          ...fields,
          id: generateDeliveryId(),
          shop_id: shopId,
          code: generateDeliveryCode(),
          customer_token: generateToken(),
          rider_token: generateToken(),
          status: "Created",
        })
        .select("*")
        .single();
      if (!error && row) return deliveryFromRow(row as DeliveryRow);
      if (error?.code !== "23505") {
        if (error?.message.includes("SHOP_NOT_APPROVED")) {
          throw new Error(
            "Aapka account abhi approval ke liye pending hai. Admin approve karega tab delivery bana sakte ho.",
          );
        }
        if (error?.message.includes("PLAN_LIMIT")) {
          throw new Error(
            "Aaj ki limit khatam ho gayi hai. Kal phir free delivery milengi, ya Starter plan le lo — 15 delivery/day sirf ₹299/month. Plans page dekho.",
          );
        }
        throw new Error(error?.message ?? "Could not create the delivery.");
      }
    }
    throw new Error("Could not create a unique delivery ID. Please try again.");
  }

  async listDeliveries(shopId: string): Promise<Delivery[]> {
    const { data, error } = await this.client
      .from("deliveries")
      .select("*")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data as DeliveryRow[]).map(deliveryFromRow);
  }

  async findByToken(role: Role, token: string): Promise<TokenLookup | null> {
    if (!token || typeof token !== "string" || token.length < 20) return null;
    const { data, error } = await this.client.rpc("get_delivery_by_token", {
      p_role: role,
      p_token: token,
    });
    if (error || !data) return null;
    return tokenLookupFromRpc(role, token, data as Record<string, unknown>);
  }

  async shareCustomerLocation(token: string, lat: number, lng: number): Promise<void> {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
        !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new Error("That location looks invalid. Please try again.");
    }
    const { data, error } = await this.client.rpc("set_customer_location", {
      p_token: token,
      p_lat: lat,
      p_lng: lng,
    });
    if (error) {
      if (/function|schema cache|does not exist/i.test(error.message)) {
        throw new Error(
          "Location sharing is not switched on yet. Please ask the shop to finish setup, then try again.",
        );
      }
      throw new Error(error.message);
    }
    if (!data) throw new Error("Link not found.");
  }

  async updateRiderLocation(token: string, lat: number, lng: number): Promise<void> {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
        !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new Error("That location looks invalid. Please try again.");
    }
    const { data, error } = await this.client.rpc("set_rider_location", {
      p_token: token,
      p_lat: lat,
      p_lng: lng,
    });
    if (error) {
      if (/function|schema cache|does not exist/i.test(error.message)) {
        throw new Error(
          "Rider GPS is not switched on yet. Please ask the shop to finish setup, then try again.",
        );
      }
      throw new Error(error.message);
    }
    if (!data) throw new Error("Link not found.");
  }

  async stopRiderSharing(token: string): Promise<void> {
    const { data, error } = await this.client.rpc("stop_rider_sharing", {
      p_token: token,
    });
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Link not found.");
  }

  async completeDelivery(token: string, code: string, lat?: number | null, lng?: number | null): Promise<void> {
    const { data, error } = await this.client.rpc("complete_delivery", {
      p_token: token,
      p_code: code.trim(),
      p_lat: lat ?? null,
      p_lng: lng ?? null,
    });
    if (error) {
      if (/function|schema cache|does not exist/i.test(error.message)) {
        throw new Error("Delivery completion is not switched on yet. Please ask the shop to finish setup.");
      }
      throw new Error(error.message);
    }
    if (!data) throw new Error("Link not found.");
  }

  async cancelDelivery(deliveryId: string): Promise<void> {
    const { error } = await this.client
      .from("deliveries")
      .update({ status: "Cancelled", rider_sharing: false })
      .eq("id", deliveryId)
      .neq("status", "Delivered");
    if (error) throw new Error(error.message);
  }

  private mapMessage(row: {
    id: string;
    sender_role: ChatRole;
    body: string;
    created_at: string;
  }): ChatMessage {
    return {
      id: row.id,
      senderRole: row.sender_role,
      body: row.body,
      createdAt: row.created_at,
    };
  }

  async listTokenMessages(token: string): Promise<ChatMessage[]> {
    const { data, error } = await this.client.rpc("get_messages_by_token", {
      p_token: token,
    });
    if (error) {
      if (/function|schema cache|does not exist/i.test(error.message)) return [];
      throw new Error(error.message);
    }
    if (!data) throw new Error("Link not found.");
    return (data as Parameters<SupabaseStore["mapMessage"]>[0][]).map((r) =>
      this.mapMessage(r),
    );
  }

  async sendTokenMessage(token: string, body: string): Promise<ChatMessage> {
    const { data, error } = await this.client.rpc("send_message_by_token", {
      p_token: token,
      p_body: body.trim(),
    });
    if (error) {
      if (/function|schema cache|does not exist/i.test(error.message)) {
        throw new Error("Chat is not switched on yet. Please ask the shop to finish setup.");
      }
      throw new Error(error.message);
    }
    if (!data) throw new Error("Link not found.");
    return this.mapMessage(data);
  }

  async listShopMessages(deliveryId: string): Promise<ChatMessage[]> {
    const { data, error } = await this.client
      .from("messages")
      .select("id, sender_role, body, created_at")
      .eq("delivery_id", deliveryId)
      .order("created_at", { ascending: true });
    if (error) {
      if (/does not exist|schema cache/i.test(error.message)) return [];
      throw new Error(error.message);
    }
    return (data ?? []).map((r) => this.mapMessage(r));
  }

  async sendShopMessage(deliveryId: string, body: string): Promise<ChatMessage> {
    const { data, error } = await this.client
      .from("messages")
      .insert({ delivery_id: deliveryId, sender_role: "shop", body: body.trim() })
      .select("id, sender_role, body, created_at")
      .single();
    if (error) throw new Error(error.message);
    return this.mapMessage(data);
  }

  async adminOverview(): Promise<AdminOverview | null> {
    const { data, error } = await this.client.rpc("admin_overview");
    if (error || !data) return null;
    const raw = data as {
      stats: Record<string, number>;
      shops: Record<string, unknown>[];
      deliveries: Record<string, unknown>[];
    };
    return {
      stats: {
        shops: raw.stats.shops ?? 0,
        pending: raw.stats.pending ?? 0,
        deliveries: raw.stats.deliveries ?? 0,
        deliveriesToday: raw.stats.deliveries_today ?? 0,
        active: raw.stats.active ?? 0,
        delivered: raw.stats.delivered ?? 0,
        cancelled: raw.stats.cancelled ?? 0,
      },
      shops: raw.shops.map((x) => ({
        id: String(x.id), name: String(x.name), mobile: String(x.mobile),
        isAdmin: Boolean(x.is_admin), status: String(x.status ?? "approved"),
        plan: String(x.plan ?? "free"),
        planExpiresAt: (x.plan_expires_at as string | null) ?? null,
        createdAt: String(x.created_at),
        deliveries: Number(x.deliveries ?? 0), delivered: Number(x.delivered ?? 0),
        lastDeliveryAt: (x.last_delivery_at as string | null) ?? null,
      })),
      deliveries: raw.deliveries.map((x) => ({
        id: String(x.id), shopName: String(x.shop_name),
        customerName: String(x.customer_name), riderName: String(x.rider_name),
        status: x.status as DeliveryStatus, orderRef: String(x.order_ref ?? ""),
        createdAt: String(x.created_at),
        riderStartedAt: (x.rider_started_at as string | null) ?? null,
        deliveredAt: (x.delivered_at as string | null) ?? null,
      })),
    };
  }

  async setShopStatus(
    shopId: string,
    status: "pending" | "approved" | "rejected",
  ): Promise<void> {
    const { error } = await this.client.rpc("set_shop_status", {
      p_shop_id: shopId,
      p_status: status,
    });
    if (error) throw new Error(error.message);
  }

  async setShopPlan(
    shopId: string,
    plan: "free" | "starter" | "growth" | "api",
    months: number,
  ): Promise<void> {
    const { error } = await this.client.rpc("set_shop_plan", {
      p_shop_id: shopId,
      p_plan: plan,
      p_months: months,
    });
    if (error) throw new Error(error.message);
  }
}
