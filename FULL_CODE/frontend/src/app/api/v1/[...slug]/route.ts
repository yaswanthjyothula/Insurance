import { NextRequest, NextResponse } from "next/server";
import { handleMockRequest } from "@/lib/mock-api";
import { isSupabaseConfigured, sbRequest, toSupabaseEmail } from "@/lib/supabase-server";
import type { SessionOut } from "@/types/api";

async function trySupabaseRoute(
  method: string,
  path: string,
  body: Record<string, unknown>,
  req: NextRequest,
): Promise<NextResponse | null> {
  if (!isSupabaseConfigured()) return null;

  try {
    // Real Supabase Auth sign-in when not using the synthetic Password@123 autofill
    if (method === "POST" && path === "/auth/login") {
      const password = String(body.password || "");
      const rawId = String(body.email || body.username || "").trim();
      const norm = rawId.toLowerCase();
      const isMockAutofill =
        password === "Password@123" &&
        (norm === "demo.customer@saffronbank.example" || norm.startsWith("adv-") || norm.startsWith("adm-"));
      if (!isMockAutofill && rawId && password) {
        const email = toSupabaseEmail(rawId);
        const res = await sbRequest<{
          access_token?: string;
          user?: { email?: string; user_metadata?: { full_name?: string }; app_metadata?: { role?: string; advisor_id?: string } };
        }>("/auth/v1/token?grant_type=password", {
          method: "POST",
          body: { email, password },
        });
        if (res.ok && res.data?.access_token) {
          const user = res.data.user || {};
          const meta = user.app_metadata || {};
          const role = meta.role === "advisor" || meta.role === "admin" ? meta.role : "customer";
          const session: SessionOut = {
            token: res.data.access_token,
            email: user.email || email,
            name: user.user_metadata?.full_name || rawId.split("@")[0],
            role,
            advisor_id: role === "advisor" ? meta.advisor_id || null : null,
            demo: false,
          };
          return NextResponse.json(session);
        }
      }
    }

    // Persist assessments directly to public.assessments
    if (method === "POST" && path === "/assessments") {
      const computed = handleMockRequest(path, { method: "POST", body: JSON.stringify(body) }) as Record<string, unknown>;
      const aid = String(computed.assessment_id || `asm-${Date.now()}`);
      await sbRequest("/rest/v1/assessments?on_conflict=assessment_id", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: { assessment_id: aid, data: { ...computed, inputs: body } },
      });
      return NextResponse.json(computed);
    }

    if (method === "GET" && path.startsWith("/assessments/")) {
      const aid = decodeURIComponent(path.slice("/assessments/".length));
      const res = await sbRequest<{ data: unknown }[]>(`/rest/v1/assessments?assessment_id=eq.${encodeURIComponent(aid)}&limit=1`);
      if (res.ok && Array.isArray(res.data) && res.data[0]?.data) {
        return NextResponse.json(res.data[0].data);
      }
    }

    // Read seeded customers from public.customers
    if (method === "GET" && path === "/pack/customers") {
      const res = await sbRequest<{ profile_id: string; full_name: string; data: Record<string, unknown> }[]>(
        "/rest/v1/customers?select=profile_id,full_name,data&order=profile_id.asc&limit=20",
      );
      if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
        return NextResponse.json(
          res.data.map((r) => ({
            profile_id: r.profile_id,
            full_name: r.full_name,
            age: Number(r.data?.age || 32),
            city: String(r.data?.city || "Mumbai"),
            occupation: String(r.data?.occupation || "Salaried"),
          })),
        );
      }
    }

    if (method === "GET" && path.startsWith("/pack/customers/")) {
      const pid = decodeURIComponent(path.slice("/pack/customers/".length));
      const res = await sbRequest<{ data: unknown }[]>(`/rest/v1/customers?profile_id=eq.${encodeURIComponent(pid)}&limit=1`);
      if (res.ok && Array.isArray(res.data) && res.data[0]?.data) {
        return NextResponse.json(res.data[0].data);
      }
    }

    // Record analytics events
    if (method === "POST" && path === "/events") {
      const kind = String(body.kind || "page_event");
      await sbRequest("/rest/v1/analytics_events", {
        method: "POST",
        prefer: "return=minimal",
        body: { kind, actor: req.headers.get("authorization") ? "authenticated" : "anonymous", data: body },
      });
      return NextResponse.json({ ok: true });
    }
  } catch {
    // Fall back gracefully to local mock response
  }
  return null;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = "/" + slug.join("/");
  const sb = await trySupabaseRoute("GET", path, {}, req);
  if (sb) return sb;
  const res = handleMockRequest(path, { method: "GET" });
  if (res !== null) return NextResponse.json(res);
  return NextResponse.json({ detail: "Not found" }, { status: 404 });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = "/" + slug.join("/");
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const sb = await trySupabaseRoute("POST", path, body, req);
  if (sb) return sb;
  const res = handleMockRequest(path, { method: "POST", body: JSON.stringify(body) });
  if (res !== null) return NextResponse.json(res);
  return NextResponse.json({ detail: "Not found" }, { status: 404 });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = "/" + slug.join("/");
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const sb = await trySupabaseRoute("PUT", path, body, req);
  if (sb) return sb;
  const res = handleMockRequest(path, { method: "PUT", body: JSON.stringify(body) });
  if (res !== null) return NextResponse.json(res);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = "/" + slug.join("/");
  const sb = await trySupabaseRoute("DELETE", path, {}, req);
  if (sb) return sb;
  const res = handleMockRequest(path, { method: "DELETE" });
  if (res !== null) return NextResponse.json(res);
  return NextResponse.json({ ok: true });
}
