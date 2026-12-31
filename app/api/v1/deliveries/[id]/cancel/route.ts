import { after } from "next/server";
import { buildDeliveryResponse, type RpcDelivery } from "@/lib/api";
import {
  ApiRouteError,
  callRpc,
  errorResponse,
  jsonResponse,
  nudgeWebhookDispatch,
  requireApiKey,
} from "@/lib/api-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/v1/deliveries/{id}/cancel — idempotent: cancelling an already
 * cancelled delivery succeeds; a delivered one returns 409. See docs/API.md.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const apiKey = requireApiKey(request);
    const { id } = await params;
    const result = await callRpc<{ delivery: RpcDelivery }>(
      "api_cancel_delivery",
      { p_api_key: apiKey, p_id: decodeURIComponent(id) },
    );
    after(nudgeWebhookDispatch);
    return jsonResponse(buildDeliveryResponse(result.delivery));
  } catch (err) {
    if (err instanceof ApiRouteError) return errorResponse(err.shape);
    return errorResponse({
      status: 503,
      code: "service_unavailable",
      message: "Service temporarily unavailable. Safe to retry.",
      retryAfterSeconds: 30,
    });
  }
}
