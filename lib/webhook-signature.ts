/**
 * Webhook signature helpers (Node only). The same code is shown in
 * docs/API.md for receivers to copy.
 *
 * Signature: X-AayaKya-Signature: sha256=<HMAC_SHA256(secret, "<timestamp>.<raw body>")>
 * Timestamp: X-AayaKya-Timestamp (unix seconds). Reject stale timestamps
 * (> 5 minutes) to stop replay attacks, and dedupe on X-AayaKya-Event-Id.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export function signWebhookPayload(
  secret: string,
  timestamp: string | number,
  rawBody: string,
): string {
  return (
    "sha256=" +
    createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")
  );
}

export function verifyWebhookSignature(
  secret: string,
  timestamp: string | number,
  rawBody: string,
  signatureHeader: string | null | undefined,
  opts: { nowSeconds?: number; toleranceSeconds?: number } = {},
): boolean {
  if (!secret || !signatureHeader) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = opts.toleranceSeconds ?? 300;
  if (Math.abs(now - ts) > tolerance) return false;

  const expected = signWebhookPayload(secret, ts, rawBody);
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}
