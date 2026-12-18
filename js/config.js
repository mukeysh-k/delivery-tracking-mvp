// Public configuration placeholders only. Never put secret keys here.
// Supabase anon key is a public client key (protected by Row Level Security),
// but it stays empty until the Supabase project exists.
window.APP_CONFIG = {
  supabaseUrl: "",
  supabaseAnonKey: "",
  googleMapsApiKey: "",
  // "demo" = localStorage on this device only.
  // Later: "supabase" once accounts, tables and RLS policies exist.
  dataMode: "demo"
};
