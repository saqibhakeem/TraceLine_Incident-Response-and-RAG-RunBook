const TOKEN = "traceline_token";
const REFRESH = "traceline_refresh";
const EMAIL = "traceline_user";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null | undefined): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Storage can be blocked by the browser
  }
}

export const session = {
  token: () => read(TOKEN),
  refreshToken: () => read(REFRESH),
  email: () => read(EMAIL),
  save(token: string, email?: string | null, refreshToken?: string | null) {
    write(TOKEN, token);
    write(REFRESH, refreshToken);
    if (email) write(EMAIL, email);
  },
  clear() {
    [TOKEN, REFRESH, EMAIL].forEach((key) => write(key, null));
  },
};
