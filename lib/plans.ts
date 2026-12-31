import type { Delivery } from "./types";

export type PlanId = "free" | "starter" | "growth" | "api";

export interface Plan {
  id: PlanId;
  name: string;
  emoji: string;
  monthly: number; // ₹, 0 = free
  yearly: number; // ₹, 2 months free
  dailyLimit: number | null; // null = unlimited
  tagline: string;
  features: string[];
}

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    emoji: "🆓",
    monthly: 0,
    yearly: 0,
    dailyLimit: 3,
    tagline: "Shuru karne ke liye",
    features: [
      "3 delivery / day",
      "Live tracking map + ETA",
      "Customer & rider link (no app)",
      "In-delivery chat",
      "Delivery code proof",
    ],
  },
  {
    id: "starter",
    name: "Starter",
    emoji: "⭐",
    monthly: 299,
    yearly: 2990,
    dailyLimit: 15,
    tagline: "Chhoti kirana / pharmacy",
    features: [
      "15 delivery / day (~450/month)",
      "Sab Free features",
      "Saved customer & rider (1-tap repeat)",
      "Today summary dashboard",
      "Installable app (PWA)",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    emoji: "🚀",
    monthly: 699,
    yearly: 6990,
    dailyLimit: null,
    tagline: "Restaurant / badi pharmacy",
    features: [
      "Unlimited delivery",
      "Sab Starter features",
      "Multiple riders",
      "Daily / monthly reports",
      "Priority WhatsApp support",
    ],
  },
  {
    id: "api",
    name: "API",
    emoji: "🔌",
    monthly: 1499,
    yearly: 14990,
    dailyLimit: null,
    tagline: "Apni website/app se automatic tracking",
    features: [
      "Unlimited delivery",
      "API se delivery create — koi double entry nahi",
      "Customer + rider tracking link API response me",
      "Signed webhooks: status change par turant update",
      "API keys + webhook setup Integration page se",
    ],
  },
];

export function planById(id: string | null | undefined): Plan {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}

/** Expired paid plan falls back to Free limits. */
export function effectivePlan(
  planId: string | null | undefined,
  expiresAt: string | null | undefined,
  now = new Date(),
): Plan {
  const plan = planById(planId);
  if (plan.id !== "free" && expiresAt && Date.parse(expiresAt) < now.getTime()) {
    return PLANS[0];
  }
  return plan;
}

function istDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** Deliveries created today (India calendar day) — what the limit counts. */
export function deliveriesToday(deliveries: Delivery[], now = new Date()): number {
  const today = istDay(now.toISOString());
  return deliveries.filter((d) => istDay(d.createdAt) === today).length;
}

export interface PlanUsage {
  plan: Plan;
  usedToday: number;
  remaining: number | null; // null = unlimited
  atLimit: boolean;
}

export function planUsage(
  planId: string | null | undefined,
  expiresAt: string | null | undefined,
  deliveries: Delivery[],
  now = new Date(),
): PlanUsage {
  const plan = effectivePlan(planId, expiresAt, now);
  const usedToday = deliveriesToday(deliveries, now);
  const remaining =
    plan.dailyLimit === null ? null : Math.max(0, plan.dailyLimit - usedToday);
  return { plan, usedToday, remaining, atLimit: remaining === 0 };
}

export const PLAN_LIMIT_MESSAGE =
  "Aaj ki free limit khatam ho gayi hai. Kal phir 3 free delivery milengi, ya Starter plan le lo — 15 delivery/day sirf ₹299/month.";
