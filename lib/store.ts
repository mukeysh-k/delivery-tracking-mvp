import { DemoStore } from "./demo-store";
import { SupabaseStore } from "./supabase-store";
import { isSupabaseConfigured } from "./supabase";
import type { DeliveryStore } from "./types";

export type { DeliveryStore } from "./types";
export { DemoStore, memoryStorage } from "./demo-store";

/**
 * The store pages use. Demo mode until Supabase env vars exist;
 * then this returns the Supabase implementation (same interface).
 */
let instance: DeliveryStore | null = null;

export function getStore(): DeliveryStore {
  if (!instance) {
    instance = isSupabaseConfigured ? new SupabaseStore() : new DemoStore();
  }
  return instance;
}

export const isDemoMode = !isSupabaseConfigured;
