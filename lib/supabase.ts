/**
 * Supabase client (agreed stack: Postgres + Auth + Realtime).
 *
 * Unused until Mukeysh creates the free Supabase project and sets
 * NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local
 * (see .env.example and supabase/schema.sql). Until then the app runs in
 * clearly-labelled demo mode via lib/demo-store.ts.
 *
 * The anon key is a public client key; safety comes from Row Level
 * Security policies in supabase/schema.sql, never from hiding the key.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  client ??= createClient(url!, anonKey!);
  return client;
}
