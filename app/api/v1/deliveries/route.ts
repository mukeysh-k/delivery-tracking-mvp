import { after } from "next/server";
import { buildDeliveryResponse, validateCreatePayload, type RpcDelivery } from "@/lib/api";
import {
  ApiRouteError,
  callRpc,
  errorResponse,
  jsonResponse,
  nudgeWebhookDispatch,
  readJsonBody,
  requireApiKey,
} from "@/lib/api-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/v1/deliveries — create a delivery (idempotent on external_id).
 * 201 when created, 200 with created:false on a safe retry.
 * See docs/API.md.
 */
export async function POST(request: Request) {
  try {
    const apiKey = requireApiKey(request);
    const body = await readJsonBody(request);
    const validation = validateCreatePayload(body);
    if (!validation.ok) {
      return errorResponse({
        status: 422,
        code: "validation_error",
        message: validation.field
          ? `${validation.field}: ${validation.message}`
          : validation.message,
      });
    }
    const result = await callRpc<{ created: boolean; delivery: RpcDelivery }>(
      "api_create_delivery",
      { p_api_key: apiKey, p_payload: validation.value },
    );
    after(nudgeWebhookDispatch);
    return jsonResponse(
      buildDeliveryResponse(result.delivery, undefined, result.created),
      result.created ? 201 : 200,
    );
  } catch (err) {
    if (err instanceof ApiRouteError) return errorResponse(err.shape);
    return errorResponse({
      status: 503,
      code: "service_unavailable",
      message:
        "Service temporarily unavailable. Safe to retry with the same external_id.",
      retryAfterSeconds: 30,
    });
  }
}
