import axios from "axios";
import { session } from "./session";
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
  if (err?.code === "ECONNABORTED") return "The server took too long to answer. Try again.";
  if (err?.isAxiosError && !err.response) return "Could not reach the server. Check your connection and try again.";
  return err?.message || fallback;
}

export const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 120000,
});

let renewing: Promise<string | null> | null = null;

async function requestNewToken(): Promise<string | null> {
  const refreshToken = session.refreshToken();
  if (refreshToken) {
    try {
      const { data } = await axios.post(`${apiBaseUrl}/auth/refresh`, { refresh_token: refreshToken }, { timeout: 30000 });
      session.save(data.access_token, data.user?.email, data.refresh_token);
      return data.access_token;
    } catch (err: any) {
      if (err.response?.status === 401) return null;
      throw err;
    }
  }
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase.auth.refreshSession();
  if (!data.session) return null;
  session.save(data.session.access_token, data.session.user?.email);
  return data.session.access_token;
}

/** Returns a working token after `rejected` was refused, or null when the person must sign in again. */
export async function renewToken(rejected: string | null): Promise<string | null> {
  const current = session.token();
  if (current && current !== rejected) return current;
  renewing ??= requestNewToken().finally(() => {
    renewing = null;
  });
  return renewing;
}

api.interceptors.request.use((config) => {
  const token = session.token();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(undefined, async (error) => {
  const { config, response } = error;
  const isSignIn = config?.url?.startsWith("/auth/sign");
  if (response?.status !== 401 || !config || config.renewed || isSignIn) throw error;
  const rejected = String(config.headers?.Authorization ?? "").replace("Bearer ", "") || null;
  const token = await renewToken(rejected);
  if (!token) throw error;
  return api.request({ ...config, renewed: true } as typeof config);
});
