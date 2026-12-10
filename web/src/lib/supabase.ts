import { createClient } from "@supabase/supabase-js";

const rawUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const supabaseUrl = rawUrl || "https://placeholder.supabase.co";
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim() || "placeholder-anon-key";

export const isSupabaseConfigured = Boolean(
  rawUrl &&
    !rawUrl.includes("your-project-ref") &&
    !rawUrl.includes("placeholder") &&
    !rawUrl.includes("example.supabase.co")
);

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
