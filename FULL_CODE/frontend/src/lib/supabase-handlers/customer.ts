import { NextRequest, NextResponse } from "next/server";
import { handleMockRequest } from "@/lib/mock-api";
import { INTERNAL_DOMAIN, sbRequest, toSupabaseEmail, type ResolvedUser } from "@/lib/supabase-server";
import type { DbAdvisor } from "@/lib/supabase-handlers/advisory";
import type { SessionOut } from "@/types/api";

export async function handleCustomerRoute(
  method: string,
  path: string,
  body: Record<string, unknown>,
  user: ResolvedUser | null,
  req: NextRequest,
): Promise<NextResponse | null> {
  // Real Supabase Auth login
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
        const u = res.data.user || {};
        const meta = u.app_metadata || {};
        const role = meta.role === "advisor" || meta.role === "admin" ? meta.role : "customer";
        const session: SessionOut = {
          token: res.data.access_token,
          email: u.email || email,
          name: u.user_metadata?.full_name || rawId.split("@")[0],
          role,
          advisor_id: role === "advisor" ? meta.advisor_id || null : null,
          demo: false,
        };
        return NextResponse.json(session);
      }
      return NextResponse.json({ detail: "Incorrect ID, email or password." }, { status: 400 });
    }
  }

  // Real Supabase Auth registration
  if (method === "POST" && path === "/auth/register") {
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const fullName = String(body.full_name || "").trim();
    if (!email || !password || !fullName) {
      return NextResponse.json({ detail: "Enter your full name, email, and password." }, { status: 422 });
    }
    const created = await sbRequest<{ id?: string; msg?: string }>("/auth/v1/admin/users", {
      method: "POST",
      body: {
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
        app_metadata: { role: "customer" },
      },
    });
    if (!created.ok) {
      return NextResponse.json({ detail: created.data?.msg || "An account with this email already exists." }, { status: 400 });
    }
    const signed = await sbRequest<{ access_token?: string }>("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: { email, password },
    });
    return NextResponse.json({
      token: signed.data?.access_token || `mock-jwt-customer-${Date.now()}`,
      email,
      name: fullName,
      role: "customer",
      advisor_id: null,
      demo: false,
    });
  }

  if (method === "GET" && path === "/auth/me") {
    if (!user) return NextResponse.json({ detail: "Not signed in" }, { status: 401 });
    return NextResponse.json(user);
  }

  if (method === "GET" && path === "/auth/demo/advisors") {
    const res = await sbRequest<DbAdvisor[]>("/rest/v1/advisors?select=advisor_id,advisor_name&order=advisor_id.asc");
    if (res.ok && res.data?.length) return NextResponse.json(res.data);
  }

  // Customer profile & preferences
  if (method === "GET" && path === "/me/profile") {
    const active = user || { email: "demo.customer@saffronbank.example", name: "Demo Customer", role: "customer", advisor_id: null, demo: true };
    const lid = active.email.endsWith(`@${INTERNAL_DOMAIN}`)
      ? active.email.slice(0, -(`@${INTERNAL_DOMAIN}`.length)).toUpperCase()
      : null;

    const [planRes, custRes] = await Promise.all([
      sbRequest<{ data: { settings?: Record<string, unknown> } }[]>(`/rest/v1/my_plans?user_key=eq.${encodeURIComponent(active.email.toLowerCase())}&limit=1`),
      lid
        ? sbRequest<{ profile_id: string; advisor_id: string | null; full_name: string; data: Record<string, unknown> }[]>(
            `/rest/v1/customers?profile_id=eq.${encodeURIComponent(lid)}&limit=1`,
          )
        : Promise.resolve({ ok: false, status: 0, data: null }),
    ]);

    const savedSettings = planRes.data?.[0]?.data?.settings || {};
    const cust = custRes.data?.[0];
    let advisor = null;
    if (cust?.advisor_id) {
      const advRes = await sbRequest<DbAdvisor[]>(`/rest/v1/advisors?advisor_id=eq.${encodeURIComponent(cust.advisor_id)}&limit=1`);
      const adv = advRes.data?.[0];
      if (adv) {
        advisor = {
          advisor_id: adv.advisor_id,
          advisor_name: adv.advisor_name,
          bio: "",
          languages: adv.languages,
          specialisations: adv.specialisations,
          consultation_modes: adv.consultation_modes,
          years_experience: adv.years_experience,
          rating: Number(adv.rating),
        };
      }
    }

    const d = cust?.data || {};
    return NextResponse.json({
      name: active.name || cust?.full_name || "Customer",
      login_id: lid,
      email: lid ? null : active.email,
      profile: cust
        ? {
            age: Number(d.age || 32),
            gender: String(d.gender || "male"),
            city: String(d.city || "Mumbai"),
            occupation: String(d.occupation || "Salaried"),
            employment_type: String(d.employment_type || "salaried").replace(/_/g, " "),
            marital_status: String(d.marital_status || "married"),
            annual_income_inr: Number(d.annual_income_inr || 1200000),
            dependents: Number(d.dependents_count || 1),
            children: Array.isArray(d.children_ages) ? d.children_ages.length : 0,
            parents: Array.isArray(d.parent_ages) ? d.parent_ages.length : 0,
            risk_appetite: String(d.risk_appetite || "moderate"),
            smoker: d.smoker_status === "smoker",
          }
        : null,
      advisor,
      preferences: {
        phone: (savedSettings.phone as string) ?? null,
        language: String(savedSettings.language || "en"),
        preferred_mode: (savedSettings.preferred_mode as string) ?? null,
        share_summary_default: Boolean(savedSettings.share_summary_default),
      },
      password_change_supported: false,
    });
  }

  if (method === "PUT" && path === "/me/preferences") {
    if (!user) return NextResponse.json({ detail: "Please sign in." }, { status: 401 });
    const key = user.email.toLowerCase();
    const existing = await sbRequest<{ data: Record<string, unknown> }[]>(`/rest/v1/my_plans?user_key=eq.${encodeURIComponent(key)}&limit=1`);
    const prev = existing.data?.[0]?.data || {};
    await sbRequest("/rest/v1/my_plans?on_conflict=user_key", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: { user_key: key, data: { ...prev, settings: body } },
    });
    return NextResponse.json(body);
  }

  // Saved plan & applied insurance products
  if (path === "/my-plan" || path === "/my-plan/choice") {
    if (!user) return NextResponse.json({ detail: "Please sign in." }, { status: 401 });
    const key = user.email.toLowerCase();
    const existing = await sbRequest<{ data: Record<string, unknown> }[]>(`/rest/v1/my_plans?user_key=eq.${encodeURIComponent(key)}&limit=1`);
    const prev = existing.data?.[0]?.data || {};

    if (method === "GET" && path === "/my-plan") {
      return NextResponse.json(prev);
    }

    if (method === "PUT" && path === "/my-plan") {
      const merged = { ...prev, ...body, updated_at: new Date().toISOString() };
      await sbRequest("/rest/v1/my_plans?on_conflict=user_key", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: { user_key: key, data: merged },
      });
      if (body.plan) {
        void sbRequest("/rest/v1/crm_leads?on_conflict=customer_key", {
          method: "POST",
          prefer: "resolution=merge-duplicates,return=minimal",
          body: {
            lead_id: `LD-${Date.now()}`,
            customer_key: key,
            stage: "proposal",
            data: { customer_key: key, name: user.name, plan: body.plan, updated_at: new Date().toISOString() },
          },
        });
      }
      return NextResponse.json(merged);
    }

    if (method === "DELETE" && path === "/my-plan/choice") {
      const next = { ...prev };
      delete next.plan;
      await sbRequest("/rest/v1/my_plans?on_conflict=user_key", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: { user_key: key, data: next },
      });
      return NextResponse.json({ cleared: true });
    }
  }

  // Assessments
  if (method === "POST" && path === "/assessments") {
    const computed = handleMockRequest(path, { method: "POST", body: JSON.stringify(body) }) as Record<string, unknown>;
    const aid = String(computed.assessment_id || `asm-${Date.now()}`);
    await sbRequest("/rest/v1/assessments?on_conflict=assessment_id", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: {
        assessment_id: aid,
        data: { ...computed, inputs: body, user_email: user?.email || null, user_name: user?.name || null },
      },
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

  // Customer pack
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
          annual_income: Number(r.data?.annual_income_inr || 1200000),
          risk_appetite: String(r.data?.risk_appetite || "moderate"),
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

  if (method === "POST" && path === "/events") {
    const kind = String(body.kind || "page_event");
    await sbRequest("/rest/v1/analytics_events", {
      method: "POST",
      prefer: "return=minimal",
      body: { kind, actor: user?.email || (req.headers.get("authorization") ? "authenticated" : "anonymous"), data: body },
    });
    return NextResponse.json({ ok: true });
  }

  return null;
}
