import axios from "axios";
import { isSupabaseConfigured, supabase } from "./supabase";

function resolveApiBaseUrl(): string {
  const isLocalHost =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
  const fallbackUrl = isLocalHost
    ? "http://localhost:8000/api/v1"
    : "https://traceline-incident-response-and-rag.onrender.com/api/v1";

  const raw = (import.meta.env.VITE_API_BASE_URL || fallbackUrl)
    .trim()
    .replace(/\/+$/, "");
  return raw.endsWith("/api/v1") ? raw : `${raw}/api/v1`;
}

export const apiBaseUrl = resolveApiBaseUrl();

export const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 65000,
});

api.interceptors.request.use(async (config) => {
  const localToken = localStorage.getItem("traceline_token");
  if (localToken) {
    config.headers.Authorization = `Bearer ${localToken}`;
    return config;
  }
  if (isSupabaseConfigured) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        config.headers.Authorization = `Bearer ${data.session.access_token}`;
      }
    } catch {
      // Ignore session lookup error
    }
  }
  return config;
});
