import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Default (no R2 incremental cache): this app is client-rendered against
// Supabase and uses no ISR, so we stay free-first without enabling R2.
export default defineCloudflareConfig();
