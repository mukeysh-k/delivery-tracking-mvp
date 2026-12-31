/**
 * Server-only helpers for /api/v1 routes. Calls Supabase RPCs over PostgREST
 * with the public anon key — all auth/validation lives in Postgres
 * (supabase/feature9-api.sql). There is deliberately NO service-role key.
 */
import { NextResponse } from "next/server";
import { isApiKeyFormat, mapRpcError, type ApiErrorShape } from "./api";

export class ApiRouteError extends Error {
  shape: ApiErrorShape;
  constructor(shape: ApiErrorShape) {
    super(shape.message);
    this.shape = shape;
  }
}

export function errorResponse(shape: ApiErrorShape): NextResponse {
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
  };
  if (shape.retryAfterSeconds) {
    headers["Retry-After"] = String(shape.retryAfterSeconds);
  }
  return NextResponse.json(
    { error: { code: shape.code, message: shape.message } },
    { status: shape.status, headers },
  );
}

export function jsonResponse(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** Extract + format-check the Bearer API key. Throws ApiRouteError(401). */
export function requireApiKey(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const key = match?.[1]?.trim();
  if (!isApiKeyFormat(key)) {
    throw new ApiRouteError({
      status: 401,
      code: "unauthorized",
      message: "Send your API key as: Authorization: Bearer ak_live_...",
    });
  }
  return key as string;
}

const MAX_BODY_BYTES = 16 * 1024;

/** Read a JSON body with a hard size limit. Throws ApiRouteError. */
export async function readJsonBody(request: Request): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new ApiRouteError({
      status: 400,
      code: "bad_request",
      message: "Content-Type must be application/json.",
    });
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    throw new ApiRouteError({
      status: 400,
      code: "bad_request",
      message: "Request body too large (max 16 KB).",
    });
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    throw new ApiRouteError({
      status: 400,
      code: "bad_request",
      message: "Request body too large (max 16 KB).",
    });
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiRouteError({
      status: 400,
      code: "bad_request",
      message: "Body is not valid JSON.",
    });
  }
}

/** Call a Supabase RPC. Throws ApiRouteError with a mapped public error. */
export async function callRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new ApiRouteError({
      status: 503,
      code: "integration_not_enabled",
      message: "API integration is not enabled on the server yet.",
      retryAfterSeconds: 300,
    });
  }
  let res: Response;
  try {
    res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new ApiRouteError({
      status: 503,
      code: "service_unavailable",
      message:
        "Service temporarily unavailable. Safe to retry with the same external_id.",
      retryAfterSeconds: 30,
    });
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = data as { message?: string; code?: string } | null;
    throw new ApiRouteError(
      mapRpcError(`${err?.code ?? ""} ${err?.message ?? text}`),
    );
  }
  return data as T;
}

/**
 * Nudge webhook dispatch after create/cancel so events go out in seconds,
 * not on the next cron minute. Best-effort: failures are ignored because
 * pg_cron retries from the outbox anyway. Call inside next/server after().
 */
export async function nudgeWebhookDispatch(): Promise<void> {
  try {
    await callRpc("dispatch_webhooks", { p_limit: 20 });
  } catch {
    // Outbox + cron remain the safety net.
  }
}
