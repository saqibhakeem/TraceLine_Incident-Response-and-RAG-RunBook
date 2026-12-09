import axios from "axios";
import { supabase } from "./supabase";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1";

export const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 65000,
});

api.interceptors.request.use(async (config) => {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token || localStorage.getItem("traceline_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    const localToken = localStorage.getItem("traceline_token");
    if (localToken) {
      config.headers.Authorization = `Bearer ${localToken}`;
    }
  }
  return config;
});
