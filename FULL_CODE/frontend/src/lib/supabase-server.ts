const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_KEY = process.env.SUPABASE_KEY || "";

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

function supabaseHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_KEY,
    "Content-Type": "application/json",
    ...extra,
  };
  if (!SUPABASE_KEY.startsWith("sb_")) {
    headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  }
  return headers;
}

export async function sbRequest<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; prefer?: string } = {},
): Promise<{ ok: boolean; status: number; data: T | null }> {
  if (!isSupabaseConfigured()) return { ok: false, status: 0, data: null };
  const url = `${SUPABASE_URL.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
  const res = await fetch(url, {
    method: options.method || "GET",
    headers: supabaseHeaders(options.prefer ? { Prefer: options.prefer } : {}),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as T | null;
  return { ok: res.ok, status: res.status, data };
}

const INTERNAL_DOMAIN = "users.lifesure.app";
const LOGIN_ID = /^(cus|adv|adm)-[a-z0-9]{3,20}$/i;

export function toSupabaseEmail(identifier: string): string {
  const clean = identifier.trim().toLowerCase();
  return LOGIN_ID.test(clean) ? `${clean}@${INTERNAL_DOMAIN}` : clean;
}
