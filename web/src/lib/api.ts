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

export function formatApiError(err: any, fallback = "Request failed."): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((item: any) => {
        const field = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : null;
        const msg = item?.msg || JSON.stringify(item);
        return field ? `${field}: ${msg}` : msg;
      })
      .join("; ");
  }
  if (detail && typeof detail === "object") {
    return JSON.stringify(detail);
  }
  return err?.message || fallback;
}

export const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 120000,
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
