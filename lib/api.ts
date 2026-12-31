/**
 * Feature 9 — public API helpers (validation, error mapping, responses).
 * Pure functions, unit-tested in tests/api.test.ts. The same validation is
 * repeated inside Postgres (supabase/feature9-api.sql) so the DB is safe
 * even if a route bug lets something through.
 */
import { normalizeMobile } from "./ids";

export const API_ORIGIN =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
  "https://delivery-tracking-mvp.vercel.app";

export interface CreateDeliveryPayload {
  external_id: string;
  customer_name: string;
  customer_mobile: string;
  rider_name?: string;
  rider_mobile?: string;
  pickup_note?: string;
  drop_note?: string;
  order_ref?: string;
  customer_lat?: number;
  customer_lng?: number;
}

export type ValidationResult =
  | { ok: true; value: CreateDeliveryPayload }
  | { ok: false; message: string; field?: string };

const EXTERNAL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function strField(
  body: Record<string, unknown>,
  field: string,
  max: number,
): string | undefined {
  const v = body[field];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

export function validateCreatePayload(body: unknown): ValidationResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Body must be a JSON object." };
  }
  const b = body as Record<string, unknown>;

  const externalId = typeof b.external_id === "string" ? b.external_id.trim() : "";
  if (!EXTERNAL_ID_RE.test(externalId)) {
    return {
      ok: false,
      field: "external_id",
      message:
        "external_id is required: send your order id (max 128 chars, letters/numbers/._:-). It makes retries safe.",
    };
  }

  const customerName = strField(b, "customer_name", 80);
  if (!customerName) {
    return { ok: false, field: "customer_name", message: "customer_name is required." };
  }

  const customerMobileRaw =
    typeof b.customer_mobile === "string" || typeof b.customer_mobile === "number"
      ? String(b.customer_mobile)
      : "";
  const customerMobile = normalizeMobile(customerMobileRaw);
  if (!/^[6-9]\d{9}$/.test(customerMobile)) {
    return {
      ok: false,
      field: "customer_mobile",
      message: "customer_mobile must be a valid Indian mobile number.",
    };
  }

  let riderMobile: string | undefined;
  if (b.rider_mobile !== undefined && b.rider_mobile !== null && b.rider_mobile !== "") {
    riderMobile = normalizeMobile(String(b.rider_mobile));
    if (!/^[6-9]\d{9}$/.test(riderMobile)) {
      return {
        ok: false,
        field: "rider_mobile",
        message: "rider_mobile must be a valid Indian mobile number.",
      };
    }
  }

  const hasLat = b.customer_lat !== undefined && b.customer_lat !== null;
  const hasLng = b.customer_lng !== undefined && b.customer_lng !== null;
  if (hasLat !== hasLng) {
    return {
      ok: false,
      field: "customer_lat",
      message: "customer_lat and customer_lng must be sent together.",
    };
  }
  let customerLat: number | undefined;
  let customerLng: number | undefined;
  if (hasLat) {
    if (typeof b.customer_lat !== "number" || typeof b.customer_lng !== "number") {
      return {
        ok: false,
        field: "customer_lat",
        message: "customer_lat/customer_lng must be numbers.",
      };
    }
    customerLat = b.customer_lat;
    customerLng = b.customer_lng;
    if (
      !Number.isFinite(customerLat) ||
      !Number.isFinite(customerLng) ||
      customerLat < -90 ||
      customerLat > 90 ||
      customerLng < -180 ||
      customerLng > 180
    ) {
      return {
        ok: false,
        field: "customer_lat",
        message: "customer_lat/customer_lng out of range.",
      };
    }
  }

  const dropNote =
    strField(b, "drop_note", 300) ??
    strField(b, "drop_address", 300) ??
    strField(b, "address", 300);

  return {
    ok: true,
    value: {
      external_id: externalId,
      customer_name: customerName,
      customer_mobile: customerMobile,
      rider_name: strField(b, "rider_name", 80),
      rider_mobile: riderMobile,
      pickup_note: strField(b, "pickup_note", 300),
      drop_note: dropNote,
      order_ref: strField(b, "order_ref", 80),
      customer_lat: customerLat,
      customer_lng: customerLng,
    },
  };
}

export interface ApiErrorShape {
  status: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
}

/** Map a Postgres RPC error message to a clean public API error. */
export function mapRpcError(rawMessage: string): ApiErrorShape {
  const msg = rawMessage || "";
  if (msg.includes("API_UNAUTHORIZED")) {
    return {
      status: 401,
      code: "unauthorized",
      message: "Invalid or revoked API key.",
    };
  }
  if (msg.includes("API_FORBIDDEN") || msg.includes("API_PLAN_REQUIRED")) {
    return {
      status: 403,
      code: "api_plan_required",
      message:
        "API access needs an approved shop on the API plan. Contact AayaKya to activate or renew.",
    };
  }
  if (msg.includes("API_RATE_LIMITED")) {
    return {
      status: 429,
      code: "rate_limited",
      message: "Too many requests for this API key. Wait a minute and retry.",
      retryAfterSeconds: 60,
    };
  }
  if (msg.includes("API_NOT_FOUND")) {
    return { status: 404, code: "not_found", message: "Delivery not found." };
  }
  if (msg.includes("API_CONFLICT")) {
    return {
      status: 409,
      code: "conflict",
      message: msg.replace(/^.*API_CONFLICT:\s*/, "") || "Conflict.",
    };
  }
  if (msg.includes("API_VALIDATION")) {
    return {
      status: 422,
      code: "validation_error",
      message: msg.replace(/^.*API_VALIDATION:\s*/, "") || "Validation failed.",
    };
  }
  if (
    msg.includes("PGRST202") ||
    msg.includes("Could not find the function") ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  ) {
    return {
      status: 503,
      code: "integration_not_enabled",
      message:
        "API integration is not enabled on the server yet. Please try again later.",
      retryAfterSeconds: 300,
    };
  }
  return {
    status: 503,
    code: "service_unavailable",
    message: "Service temporarily unavailable. Safe to retry with the same external_id.",
    retryAfterSeconds: 30,
  };
}

/** Shape returned by the api_* RPCs (tokens are internal to the route). */
export interface RpcDelivery {
  id: string;
  external_id: string | null;
  status: string;
  status_key: string;
  customer: { name: string; mobile: string };
  rider: { name: string; mobile: string };
  pickup_note: string;
  drop_note: string;
  order_ref: string;
  delivery_code: string;
  customer_lat: number | null;
  customer_lng: number | null;
  rider_lat: number | null;
  rider_lng: number | null;
  rider_sharing: boolean;
  created_at: string;
  rider_started_at: string | null;
  delivered_at: string | null;
  customer_token: string;
  rider_token: string;
}

/** Public response: absolute links, no raw token fields. */
export function buildDeliveryResponse(
  d: RpcDelivery,
  origin: string = API_ORIGIN,
  created?: boolean,
) {
  const { customer_token, rider_token, ...rest } = d;
  return {
    ...(created === undefined ? {} : { created }),
    delivery: {
      ...rest,
      customer_link: `${origin}/c/${customer_token}`,
      rider_link: `${origin}/r/${rider_token}`,
    },
  };
}

/** Mirror of the DB webhook URL rule, for UI + tests. */
export function isSafeWebhookUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    !host.includes(".")
  ) {
    return false;
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    if (
      /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|2[3-5]\d\.)/.test(
        host,
      )
    ) {
      return false;
    }
  }
  if (host.includes(":")) return false;
  return raw.length <= 500 && !/\s/.test(raw);
}

export function isApiKeyFormat(key: string | null | undefined): boolean {
  return Boolean(key && /^ak_live_[A-Za-z0-9_-]{32,}$/.test(key));
}
