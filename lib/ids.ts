/**
 * IDs, codes, tokens and mobile helpers.
 * Shared by the demo store today and the Supabase store later
 * (in production, tokens/IDs should also be generated server-side).
 */

// No 0/O/1/I/L so IDs are easy to read aloud.
const ID_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

function randomBytes(count: number): Uint8Array {
  const bytes = new Uint8Array(count);
  // Web Crypto: available in browsers and Node 19+.
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function generateDeliveryId(existingIds: Iterable<string> = []): string {
  const taken = new Set(existingIds);
  for (let attempt = 0; attempt < 100; attempt++) {
    const bytes = randomBytes(6);
    let suffix = "";
    for (let i = 0; i < 6; i++) {
      suffix += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
    }
    const id = `DLV-${suffix}`;
    if (!taken.has(id)) return id;
  }
  throw new Error("Could not create a unique delivery ID. Please try again.");
}

export function generateDeliveryCode(): string {
  const bytes = randomBytes(2);
  const value = ((bytes[0] << 8) + bytes[1]) % 10000;
  return String(value).padStart(4, "0");
}

export function generateToken(): string {
  // 24 random bytes = 192 bits, shown as 32 URL-safe characters.
  const bytes = randomBytes(24);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  const base64 =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function normalizeMobile(raw: string): string {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

export function isValidMobile(raw: string): boolean {
  return /^[6-9]\d{9}$/.test(normalizeMobile(raw));
}
