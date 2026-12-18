import { DemoStore } from "./demo-store";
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
    if (isSupabaseConfigured) {
      // TODO(next step, after Supabase account exists): return SupabaseStore.
      // Falling back to demo with a loud warning is safer than pretending.
      console.warn(
        "Supabase env vars are set but SupabaseStore is not implemented yet; using demo store.",
      );
    }
    instance = new DemoStore();
  }
  return instance;
}

export const isDemoMode = !isSupabaseConfigured;
