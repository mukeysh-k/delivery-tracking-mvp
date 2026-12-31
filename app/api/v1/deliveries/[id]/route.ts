import { buildDeliveryResponse, type RpcDelivery } from "@/lib/api";
import {
  ApiRouteError,
  callRpc,
  errorResponse,
  jsonResponse,
  requireApiKey,
} from "@/lib/api-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/deliveries/{id} — id may be the AayaKya delivery id
 * (DLV-XXXXXX) or your own external_id. See docs/API.md.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const apiKey = requireApiKey(request);
    const { id } = await params;
    const result = await callRpc<{ delivery: RpcDelivery }>("api_get_delivery", {
      p_api_key: apiKey,
      p_id: decodeURIComponent(id),
    });
    return jsonResponse(buildDeliveryResponse(result.delivery));
  } catch (err) {
    if (err instanceof ApiRouteError) return errorResponse(err.shape);
    return errorResponse({
      status: 503,
      code: "service_unavailable",
      message: "Service temporarily unavailable.",
      retryAfterSeconds: 30,
    });
  }
}
