import type { NextRequest } from "next/server";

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
  options: { method?: string; body?: unknown; prefer?: string; headers?: Record<string, string> } = {},
): Promise<{ ok: boolean; status: number; data: T | null }> {
  if (!isSupabaseConfigured()) return { ok: false, status: 0, data: null };
  const url = `${SUPABASE_URL.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
  const res = await fetch(url, {
    method: options.method || "GET",
    headers: supabaseHeaders({ ...(options.prefer ? { Prefer: options.prefer } : {}), ...(options.headers || {}) }),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as T | null;
  return { ok: res.ok, status: res.status, data };
}

export const INTERNAL_DOMAIN = "users.lifesure.app";
const LOGIN_ID = /^(cus|adv|adm)-[a-z0-9]{3,20}$/i;

export function toSupabaseEmail(identifier: string): string {
  const clean = identifier.trim().toLowerCase();
  return LOGIN_ID.test(clean) ? `${clean}@${INTERNAL_DOMAIN}` : clean;
}

export interface ResolvedUser {
  email: string;
  name: string;
  role: "customer" | "advisor" | "admin";
  advisor_id: string | null;
  demo: boolean;
}

const ADVISOR_FALLBACKS: Record<string, { email: string; name: string }> = {
  "ADV-4KKBRK": { email: "priya.sharma@saffronlife.example", name: "Priya Sharma" },
  "ADV-001": { email: "rajesh.kumar@saffronlife.example", name: "Rajesh Kumar" },
  "ADV-002": { email: "anita.desai@saffronlife.example", name: "Anita Desai" },
};

export async function resolveRequestUser(req: NextRequest): Promise<ResolvedUser | null> {
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;

  if (token.startsWith("mock-jwt-advisor-")) {
    const advisorId = token.slice("mock-jwt-advisor-".length);
    const info = ADVISOR_FALLBACKS[advisorId] || { email: `${advisorId.toLowerCase()}@saffronlife.example`, name: advisorId };
    return { email: info.email, name: info.name, role: "advisor", advisor_id: advisorId, demo: true };
  }
  if (token === "mock-jwt-admin-0001") {
    return { email: "admin@lifesure.app", name: "Demo Admin", role: "admin", advisor_id: null, demo: true };
  }
  if (token === "mock-jwt-customer-demo") {
    return { email: "demo.customer@saffronbank.example", name: "Demo Customer", role: "customer", advisor_id: null, demo: true };
  }
  if (token.startsWith("mock-jwt-customer-")) {
    return { email: "demo.customer@saffronbank.example", name: "Customer", role: "customer", advisor_id: null, demo: true };
  }

  // Real Supabase Auth access token
  if (isSupabaseConfigured()) {
    const res = await sbRequest<{
      email?: string;
      user_metadata?: { full_name?: string };
      app_metadata?: { role?: string; advisor_id?: string };
    }>("/auth/v1/user", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok && res.data?.email) {
      const meta = res.data.app_metadata || {};
      const role = meta.role === "advisor" || meta.role === "admin" ? meta.role : "customer";
      return {
        email: res.data.email,
        name: res.data.user_metadata?.full_name || res.data.email.split("@")[0],
        role,
        advisor_id: role === "advisor" ? meta.advisor_id || null : null,
        demo: false,
      };
    }
  }

  // Local HS256 token payload (sub, name, role, advisor_id)
  const parts = token.split(".");
  if (parts.length >= 2) {
    try {
      const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as {
        sub?: string;
        name?: string;
        role?: string;
        advisor_id?: string;
      };
      if (payload.sub) {
        const role = payload.role === "advisor" || payload.role === "admin" ? payload.role : "customer";
        return {
          email: payload.sub,
          name: payload.name || payload.sub.split("@")[0],
          role,
          advisor_id: role === "advisor" ? payload.advisor_id || null : null,
          demo: false,
        };
      }
    } catch {}
  }

  return null;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Formats zone-less "YYYY-MM-DDTHH:MM:SS" into "Wed 02 Dec, 10:00 AM" without timezone shift. */
export function formatSlotLabel(isoStart: string): string {
  const [datePart, timePart = "10:00:00"] = isoStart.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = timePart.split(":").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayName = WEEKDAYS[dt.getUTCDay()] || "Mon";
  const monName = MONTHS[(m || 1) - 1] || "Dec";
  const period = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 || 12;
  return `${dayName} ${d} ${monName}, ${h12}:${String(mm || 0).padStart(2, "0")} ${period}`;
}

export function parseSlotMs(iso: string): number {
  const [datePart, timePart = "00:00:00"] = iso.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm, ss] = timePart.split(":").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, ss || 0);
}

export function referenceNowMs(slots: { slot_start: string }[]): number {
  if (!slots.length) return Date.now();
  const times = slots.map((s) => parseSlotMs(s.slot_start)).sort((a, b) => a - b);
  const nowIst = Date.now() + 5.5 * 3600 * 1000;
  return nowIst >= times[0] && nowIst <= times[times.length - 1] ? nowIst : times[0];
}

export function bookingPhaseAndMinutes(
  b: { status?: string; outcome?: string; slot_start: string },
  refMs: number,
): { phase: "upcoming" | "past" | "completed" | "no_show" | "cancelled"; starts_in_minutes: number } {
  const startsIn = Math.floor((parseSlotMs(b.slot_start) - refMs) / 60000);
  if (b.status === "cancelled") return { phase: "cancelled", starts_in_minutes: startsIn };
  if (b.outcome === "completed") return { phase: "completed", starts_in_minutes: startsIn };
  if (b.outcome === "no_show") return { phase: "no_show", starts_in_minutes: startsIn };
  return { phase: startsIn > 0 ? "upcoming" : "past", starts_in_minutes: startsIn };
}
