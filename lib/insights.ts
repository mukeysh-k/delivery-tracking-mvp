import type { Delivery } from "./types";

export interface SavedPerson {
  name: string;
  mobile: string;
  dropNote: string; // customer's last drop note; "" for riders
  deliveries: number;
}

/**
 * Repeat-delivery helpers: recent customers/riders derived from the shop's
 * own past deliveries (newest first). No extra table — the delivery history
 * is the address book.
 */
export function recentPeople(
  deliveries: Delivery[],
  kind: "customer" | "rider",
  limit = 6,
): SavedPerson[] {
  const byMobile = new Map<string, SavedPerson>();
  for (const d of deliveries) {
    const name = kind === "customer" ? d.customerName : d.riderName;
    const mobile = kind === "customer" ? d.customerMobile : d.riderMobile;
    if (!mobile) continue;
    const existing = byMobile.get(mobile);
    if (existing) {
      existing.deliveries += 1;
    } else {
      byMobile.set(mobile, {
        name,
        mobile,
        dropNote: kind === "customer" ? d.dropNote : "",
        deliveries: 1,
      });
    }
  }
  return [...byMobile.values()].slice(0, limit);
}

export interface TodaySummary {
  total: number;
  delivered: number;
  active: number;
  cancelled: number;
  /** Average rider-start → delivered minutes for today's delivered; null if none. */
  avgMinutes: number | null;
}

function istDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** Shop's day at a glance, on the India calendar day. */
export function todaySummary(deliveries: Delivery[], now = new Date()): TodaySummary {
  const today = istDay(now.toISOString());
  const todays = deliveries.filter((d) => istDay(d.createdAt) === today);
  const delivered = todays.filter((d) => d.status === "Delivered");
  const durations = delivered
    .map((d) => {
      const start = d.riderStartedAt ?? d.createdAt;
      if (!d.deliveredAt) return null;
      const mins = (Date.parse(d.deliveredAt) - Date.parse(start)) / 60000;
      return Number.isFinite(mins) && mins >= 0 ? mins : null;
    })
    .filter((m): m is number => m !== null);
  return {
    total: todays.length,
    delivered: delivered.length,
    active: todays.filter((d) => d.status !== "Delivered" && d.status !== "Cancelled").length,
    cancelled: todays.filter((d) => d.status === "Cancelled").length,
    avgMinutes: durations.length
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null,
  };
}
