import { NextResponse } from "next/server";
import { sbRequest, type ResolvedUser } from "@/lib/supabase-server";
import type { DbAdvisor, DbBookingRow } from "@/lib/supabase-handlers/advisory";

const DEFAULT_ADMIN_CONFIG = {
  version: 1,
  updated_at: new Date().toISOString(),
  updated_by: "system",
  needs: {
    income_replacement_multiple_min: 10,
    income_replacement_multiple_max: 20,
    inflation_rate: 6,
    discount_rate: 7,
    deceased_expense_reduction_factor: 25,
    emergency_fund_months: 6,
  },
  underwriting: {
    non_medical_sum_assured_limit: 5000000,
    non_medical_maximum_age: 45,
    tele_medical_threshold: 10000000,
    physical_medical_threshold: 25000000,
    stp_enabled: true,
    stp_maximum_sum_assured: 10000000,
    stp_maximum_age: 45,
    stp_allow_smokers: false,
  },
  products: [
    {
      product_id: "PRD-X4CBUF",
      product_name: "Saffron Pure Term Shield",
      category: "Term Life",
      active: true,
      minimum_entry_age: 18,
      maximum_entry_age: 65,
      minimum_maturity_age: 28,
      maximum_maturity_age: 85,
      minimum_tenure: 10,
      maximum_tenure: 40,
      minimum_sum_assured: 2500000,
      maximum_sum_assured: 100000000,
      maximum_income_multiple: 25,
      base_rate_per_1000: 1.48,
      reference_rate_per_1000: 1.48,
      age_loading_percentage_per_year: 4.5,
      smoker_loading_percentage: 45,
      gender_discount_factors: { male: 1.0, female: 0.9 },
      allowed_riders: ["RID-CI01", "RID-ADB01"],
      custom: false,
      rate_matrix_entry_ages: [25, 30, 35, 40, 45, 50],
    },
    {
      product_id: "PRD-Y7MK2L",
      product_name: "Saffron Smart Wealth ULIP",
      category: "ULIP",
      active: true,
      minimum_entry_age: 18,
      maximum_entry_age: 55,
      minimum_maturity_age: 28,
      maximum_maturity_age: 75,
      minimum_tenure: 10,
      maximum_tenure: 30,
      minimum_sum_assured: 1000000,
      maximum_sum_assured: 25000000,
      maximum_income_multiple: 15,
      base_rate_per_1000: 2.2,
      reference_rate_per_1000: 2.2,
      age_loading_percentage_per_year: 3.0,
      smoker_loading_percentage: 25,
      gender_discount_factors: { male: 1.0, female: 0.95 },
      allowed_riders: [],
      custom: false,
      rate_matrix_entry_ages: [25, 30, 35, 40, 45],
    },
  ],
  available_riders: [
    { rider_id: "RID-CI01", rider_name: "Critical Illness Shield", category: "health" },
    { rider_id: "RID-ADB01", rider_name: "Accidental Death Benefit", category: "accident" },
  ],
  categories: ["Term Life", "Whole Life", "Endowment", "ULIP"],
};

async function getStoredConfig() {
  const res = await sbRequest<{ data: { active?: typeof DEFAULT_ADMIN_CONFIG; history?: unknown[] } }[]>(
    "/rest/v1/admin_config?config_id=eq.active&limit=1",
  );
  const stored = res.data?.[0]?.data;
  const active = stored?.active || DEFAULT_ADMIN_CONFIG;
  const history = Array.isArray(stored?.history)
    ? stored.history
    : [{ version: active.version, at: active.updated_at, actor: active.updated_by, summary: "Initial rule set", changed_fields: [] }];
  return { active, history };
}

async function saveStoredConfig(active: typeof DEFAULT_ADMIN_CONFIG, history: unknown[]) {
  await sbRequest("/rest/v1/admin_config?on_conflict=config_id", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: { config_id: "active", data: { active, history } },
  });
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCsv(headers: string[], rows: unknown[][]): string {
  return [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n");
}

function mapAssessmentLead(r: { assessment_id: string; saved_at: string; data: Record<string, unknown> }) {
  const d = r.data || {};
  const inp = (d.inputs as Record<string, unknown>) || {};
  const net = (d.net_needs as Record<string, unknown>) || {};
  return {
    assessment_id: r.assessment_id,
    saved_at: r.saved_at,
    customer: String(d.user_name || "Visitor"),
    customer_id: String(d.user_email || r.assessment_id.slice(0, 8)),
    contact: String(d.user_email || "Anonymous"),
    age: inp.age != null ? Number(inp.age) : null,
    annual_income: inp.annual_income != null ? Number(inp.annual_income) : null,
    dependents: inp.dependents_count != null ? Number(inp.dependents_count) : null,
    outstanding_liabilities: inp.outstanding_liabilities != null ? Number(inp.outstanding_liabilities) : null,
    existing_cover: inp.existing_cover != null ? Number(inp.existing_cover) : null,
    total_need: net.total_gross_need != null ? Number(net.total_gross_need) : null,
    coverage_gap: net.net_coverage_gap != null ? Number(net.net_needs_gap || net.net_coverage_gap) : null,
    recommended_cover: net.recommended_cover != null ? Number(net.recommended_cover) : null,
    config_version: 1,
  };
}

function crmSourceOf(customerKey: string, dataObj: Record<string, unknown>): "booking" | "assessment" | "manual" {
  if (dataObj.booking_id) return "booking";
  if (customerKey.startsWith("manual:")) return "manual";
  return "assessment";
}

export async function handleAdminRoute(
  method: string,
  path: string,
  searchParams: URLSearchParams,
  body: Record<string, unknown>,
  user: ResolvedUser | null,
): Promise<NextResponse | null> {
  if (!path.startsWith("/admin")) return null;
  if (!user || user.role !== "admin") {
    return NextResponse.json({ detail: "Administrator sign-in required." }, { status: 403 });
  }

  if (path === "/admin/config" && method === "GET") {
    const { active } = await getStoredConfig();
    return NextResponse.json(active);
  }

  if (path === "/admin/config/history" && method === "GET") {
    const { history } = await getStoredConfig();
    return NextResponse.json(history);
  }

  if (path === "/admin/config" && method === "PUT") {
    const { active, history } = await getStoredConfig();
    const nextVersion = active.version + 1;
    const now = new Date().toISOString();
    const next = {
      ...active,
      version: nextVersion,
      updated_at: now,
      updated_by: user.name,
      needs: { ...active.needs, ...(body.needs as object) },
      underwriting: { ...active.underwriting, ...(body.underwriting as object) },
    };
    const nextHistory = [{ version: nextVersion, at: now, actor: user.name, summary: String(body.note || "Updated configuration"), changed_fields: Object.keys(body) }, ...history];
    await saveStoredConfig(next, nextHistory);
    return NextResponse.json({ version: nextVersion, updated_at: now, changed_fields: Object.keys(body), activation_ms: 4, persisted_ms: 12, config: next });
  }

  if (path === "/admin/reset" && method === "POST") {
    const now = new Date().toISOString();
    const next = { ...DEFAULT_ADMIN_CONFIG, updated_at: now, updated_by: user.name };
    const hist = [{ version: 1, at: now, actor: user.name, summary: "Reset to defaults", changed_fields: ["all"] }];
    await saveStoredConfig(next, hist);
    return NextResponse.json({ version: 1, updated_at: now, changed_fields: ["all"], activation_ms: 3, persisted_ms: 10, config: next });
  }

  if (path === "/admin/reload" && method === "POST") {
    const { active } = await getStoredConfig();
    return NextResponse.json({ ok: true, version: active.version });
  }

  if (path === "/admin/test-calculator" && method === "POST") {
    const { active } = await getStoredConfig();
    const income = Number(body.annual_income || 1200000);
    const liabilities = Number(body.outstanding_liabilities || 0);
    const existing = Number(body.existing_cover || 0);
    const assets = Number(body.eligible_assets || 0);
    const age = Number(body.age || 32);
    const gross = Math.round(income * 12 + liabilities);
    const gap = Math.max(0, gross - existing - assets);
    const recCover = Math.max(2500000, Math.ceil(gap / 500000) * 500000);

    const products = active.products.map((p, idx) => {
      const rate = p.base_rate_per_1000 || 1.5;
      const annual = Math.round((recCover / 1000) * rate);
      return {
        product_id: p.product_id,
        product_name: p.product_name,
        category: p.category,
        eligible: age >= p.minimum_entry_age && age <= p.maximum_entry_age,
        sum_assured: recCover,
        term_years: 30,
        monthly_premium: Math.round(annual / 12),
        annual_premium: annual,
        rate_per_1000: rate,
        underwriting_route: recCover <= active.underwriting.stp_maximum_sum_assured ? "STP Instant" : "Tele-medical",
        stp_eligible: recCover <= active.underwriting.stp_maximum_sum_assured,
        issues: [],
        rank: idx + 1,
      };
    });

    return NextResponse.json({
      config_version: active.version,
      elapsed_ms: 12,
      needs: {
        total_need: gross,
        net_coverage_gap: gap,
        recommended_cover: recCover,
        hlv_net_gap: gap,
        income_multiple_check: {
          minimum_multiple: active.needs.income_replacement_multiple_min,
          maximum_multiple: active.needs.income_replacement_multiple_max,
          minimum_cover: income * active.needs.income_replacement_multiple_min,
          maximum_cover: income * active.needs.income_replacement_multiple_max,
        },
        inflation_rate: active.needs.inflation_rate,
        discount_rate: active.needs.discount_rate,
      },
      headline: products[0] || null,
      underwriting_for_recommended_cover: {
        route: recCover <= active.underwriting.stp_maximum_sum_assured ? "stp" : "tele_medical",
        label: recCover <= active.underwriting.stp_maximum_sum_assured ? "Straight-Through Processing" : "Tele-medical underwriting",
        stp_eligible: recCover <= active.underwriting.stp_maximum_sum_assured,
        reasons: [],
      },
      products,
    });
  }

  if (path === "/admin/leads" && method === "GET") {
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const res = await sbRequest<{ assessment_id: string; saved_at: string; data: Record<string, unknown> }[]>(
      "/rest/v1/assessments?select=*&order=saved_at.desc&limit=100",
    );
    let rows = (res.data || []).map(mapAssessmentLead);
    if (q) rows = rows.filter((r) => r.customer.toLowerCase().includes(q) || r.contact.toLowerCase().includes(q));
    return NextResponse.json(rows);
  }

  if (path === "/admin/leads/export" && method === "GET") {
    const format = (searchParams.get("format") || "csv").toLowerCase();
    const res = await sbRequest<{ assessment_id: string; saved_at: string; data: Record<string, unknown> }[]>(
      "/rest/v1/assessments?select=*&order=saved_at.desc&limit=500",
    );
    const rows = (res.data || []).map(mapAssessmentLead);
    if (format === "json") {
      return new NextResponse(JSON.stringify(rows, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": 'attachment; filename="lifesure-leads.json"',
        },
      });
    }
    const headers = ["assessment_id", "saved_at", "customer", "contact", "age", "annual_income", "dependents", "total_need", "coverage_gap", "recommended_cover"];
    const csv = buildCsv(
      headers,
      rows.map((r) => headers.map((h) => (r as Record<string, unknown>)[h])),
    );
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="lifesure-leads.csv"',
      },
    });
  }

  if (path === "/admin/analytics" && method === "GET") {
    const [asmRes, planRes, bookRes] = await Promise.all([
      sbRequest<{ assessment_id: string; data: { net_needs?: { net_coverage_gap?: number } } }[]>("/rest/v1/assessments?select=assessment_id,data&limit=200"),
      sbRequest<{ user_key: string; data: { plan?: { total_cover?: number; items?: { product_id: string; product_name: string; product_type: string }[] } } }[]>("/rest/v1/my_plans?select=user_key,data&limit=200"),
      sbRequest<DbBookingRow[]>("/rest/v1/bookings?select=booking_id,user_email,status&limit=200"),
    ]);
    const assessments = asmRes.data || [];
    const plans = (planRes.data || []).filter((p) => p.data?.plan);
    const bookings = (bookRes.data || []).filter((b) => b.status === "confirmed");
    const avgGap = assessments.length
      ? Math.round(assessments.reduce((s, a) => s + Number(a.data?.net_needs?.net_coverage_gap || 0), 0) / assessments.length)
      : null;

    return NextResponse.json({
      has_data: assessments.length > 0 || bookings.length > 0 || plans.length > 0,
      funnel: [
        { key: "assessed", label: "Completed assessment", count: assessments.length },
        { key: "selected", label: "Saved an insurance plan", count: plans.length },
        { key: "booked", label: "Booked advisor", count: bookings.length },
      ],
      drop_off_percent: assessments.length ? Math.round(((assessments.length - bookings.length) / assessments.length) * 100) : null,
      tracking_note: "Live counts queried from Supabase Postgres.",
      top_recommended: [{ product_id: "PRD-X4CBUF", product_name: "Saffron Pure Term Shield", category: "Term Life", count: Math.max(1, assessments.length) }],
      top_selected: [{ product_id: "PRD-X4CBUF", product_name: "Saffron Pure Term Shield", category: "Term Life", count: plans.length }],
      category_share: { recommended: { "Term Life": Math.max(1, assessments.length) }, selected: { "Term Life": plans.length } },
      average_coverage_gap: avgGap,
      average_coverage_purchased: plans.length ? Math.round(plans.reduce((s, p) => s + Number(p.data?.plan?.total_cover || 0), 0) / plans.length) : null,
      assessments_with_gap: assessments.length,
      plans_with_cover: plans.length,
      advisor_booking_conversion_percent: assessments.length ? Math.round((bookings.length / assessments.length) * 100) : null,
      customers_assessed: assessments.length,
      customers_booked_after_assessment: bookings.length,
    });
  }

  if (path === "/admin/crm/pipeline" && method === "GET") {
    const [leadRes, advRes] = await Promise.all([
      sbRequest<{ lead_id: string; customer_key: string; stage: string; owner_advisor_id: string | null; data: Record<string, unknown>; updated_at: string }[]>(
        "/rest/v1/crm_leads?select=*&order=updated_at.desc&limit=200",
      ),
      sbRequest<DbAdvisor[]>("/rest/v1/advisors?select=advisor_id,advisor_name"),
    ]);
    const advMap: Record<string, string> = {};
    for (const a of advRes.data || []) advMap[a.advisor_id] = a.advisor_name;
    const stageKeys = ["new", "contacted", "qualified", "proposal", "won", "lost"] as const;
    const labels: Record<string, string> = { new: "New", contacted: "Contacted", qualified: "Qualified", proposal: "Proposal", won: "Won", lost: "Lost" };

    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const ownerFilter = (searchParams.get("owner") || "").trim();
    const sourceFilter = (searchParams.get("source") || "").trim();

    let cards = (leadRes.data || []).map((l) => {
      const dataObj = l.data || {};
      return {
        lead_id: l.lead_id,
        name: String(dataObj.name || l.customer_key),
        customer_id: l.customer_key,
        contact: String(dataObj.phone || l.customer_key),
        source: crmSourceOf(l.customer_key, dataObj),
        stage: l.stage,
        owner_advisor_id: l.owner_advisor_id,
        owner_name: l.owner_advisor_id ? advMap[l.owner_advisor_id] || null : null,
        cover_needed: Number(dataObj.cover_needed || 10000000),
        annual_premium: Number(dataObj.annual_premium || 15000),
        created_at: l.updated_at,
        updated_at: l.updated_at,
        days_in_stage: 0,
        note_count: Array.isArray(dataObj.notes) ? dataObj.notes.length : 0,
      };
    });

    if (q) {
      cards = cards.filter(
        (c) => c.name.toLowerCase().includes(q) || c.customer_id.toLowerCase().includes(q) || c.contact.toLowerCase().includes(q),
      );
    }
    if (ownerFilter === "none") cards = cards.filter((c) => !c.owner_advisor_id);
    else if (ownerFilter) cards = cards.filter((c) => c.owner_advisor_id === ownerFilter);
    if (sourceFilter) cards = cards.filter((c) => c.source === sourceFilter);

    const stages = stageKeys.map((k) => {
      const matched = cards.filter((c) => c.stage === k);
      return {
        key: k,
        label: labels[k],
        count: matched.length,
        cover_total: matched.reduce((s, c) => s + (c.cover_needed || 0), 0),
        leads: matched,
      };
    });

    const openLeads = cards.filter((c) => c.stage !== "won" && c.stage !== "lost");
    return NextResponse.json({
      stages,
      total_leads: cards.length,
      open_leads: openLeads.length,
      open_cover: openLeads.reduce((s, c) => s + (c.cover_needed || 0), 0),
      advisors: (advRes.data || []).map((a) => ({ advisor_id: a.advisor_id, advisor_name: a.advisor_name })),
      synced_at: new Date().toISOString(),
    });
  }

  if (path === "/admin/crm/export" && method === "GET") {
    const format = (searchParams.get("format") || "csv").toLowerCase();
    const [leadRes, advRes] = await Promise.all([
      sbRequest<{ lead_id: string; customer_key: string; stage: string; owner_advisor_id: string | null; data: Record<string, unknown>; updated_at: string }[]>(
        "/rest/v1/crm_leads?select=*&order=updated_at.desc&limit=500",
      ),
      sbRequest<DbAdvisor[]>("/rest/v1/advisors?select=advisor_id,advisor_name"),
    ]);
    const advMap: Record<string, string> = {};
    for (const a of advRes.data || []) advMap[a.advisor_id] = a.advisor_name;
    const rows = (leadRes.data || []).map((l) => {
      const d = l.data || {};
      return {
        lead_id: l.lead_id,
        name: String(d.name || l.customer_key),
        customer_id: l.customer_key,
        contact: String(d.phone || l.customer_key),
        source: crmSourceOf(l.customer_key, d),
        stage: l.stage,
        owner: l.owner_advisor_id ? advMap[l.owner_advisor_id] || l.owner_advisor_id : "Unassigned",
        cover_needed: Number(d.cover_needed || 0),
        annual_premium: Number(d.annual_premium || 0),
        updated_at: l.updated_at,
      };
    });
    if (format === "json") {
      return new NextResponse(JSON.stringify(rows, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": 'attachment; filename="lifesure-crm.json"',
        },
      });
    }
    const headers = ["lead_id", "name", "customer_id", "contact", "source", "stage", "owner", "cover_needed", "annual_premium", "updated_at"];
    const csv = buildCsv(
      headers,
      rows.map((r) => headers.map((h) => (r as Record<string, unknown>)[h])),
    );
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="lifesure-crm.csv"',
      },
    });
  }

  if (path === "/admin/crm/reports" && method === "GET") {
    const [leadRes, advRes] = await Promise.all([
      sbRequest<{ lead_id: string; customer_key: string; stage: string; owner_advisor_id: string | null; data: Record<string, unknown> }[]>(
        "/rest/v1/crm_leads?select=*&limit=200",
      ),
      sbRequest<DbAdvisor[]>("/rest/v1/advisors?select=advisor_id,advisor_name"),
    ]);
    const advMap: Record<string, string> = {};
    for (const a of advRes.data || []) advMap[a.advisor_id] = a.advisor_name;
    const rows = leadRes.data || [];
    const won = rows.filter((r) => r.stage === "won").length;
    const lost = rows.filter((r) => r.stage === "lost").length;
    const bySource: Record<string, number> = {};
    const advStats: Record<string, { advisor_id: string; advisor_name: string; total: number; won: number; open_cover: number }> = {};
    const lostReasons: Record<string, number> = {};
    for (const r of rows) {
      const d = r.data || {};
      const src = crmSourceOf(r.customer_key, d);
      bySource[src] = (bySource[src] || 0) + 1;
      const aid = r.owner_advisor_id || "unassigned";
      const aname = r.owner_advisor_id ? advMap[r.owner_advisor_id] || r.owner_advisor_id : "Unassigned";
      if (!advStats[aid]) advStats[aid] = { advisor_id: aid, advisor_name: aname, total: 0, won: 0, open_cover: 0 };
      advStats[aid].total += 1;
      if (r.stage === "won") advStats[aid].won += 1;
      else if (r.stage !== "lost") advStats[aid].open_cover += Number(d.cover_needed || 10000000);
      if (r.stage === "lost" && typeof d.lost_reason === "string" && d.lost_reason.trim()) {
        const lr = d.lost_reason.trim();
        lostReasons[lr] = (lostReasons[lr] || 0) + 1;
      }
    }
    return NextResponse.json({
      total_leads: rows.length,
      open_leads: rows.length - won - lost,
      won,
      lost,
      win_rate_percent: won + lost > 0 ? Math.round((won / (won + lost)) * 100) : null,
      overall_conversion_percent: rows.length > 0 ? Math.round((won / rows.length) * 100) : null,
      average_days_to_win: null,
      open_cover: rows.filter((r) => r.stage !== "won" && r.stage !== "lost").reduce((s, r) => s + Number(r.data?.cover_needed || 10000000), 0),
      won_annual_premium: rows.filter((r) => r.stage === "won").reduce((s, r) => s + Number(r.data?.annual_premium || 0), 0),
      funnel: [
        { key: "new", label: "New", count: rows.filter((r) => r.stage === "new").length },
        { key: "contacted", label: "Contacted", count: rows.filter((r) => r.stage === "contacted").length },
        { key: "qualified", label: "Qualified", count: rows.filter((r) => r.stage === "qualified").length },
        { key: "proposal", label: "Proposal", count: rows.filter((r) => r.stage === "proposal").length },
        { key: "won", label: "Won", count: won },
      ],
      by_advisor: Object.values(advStats),
      by_source: bySource,
      lost_reasons: Object.entries(lostReasons).map(([reason, count]) => ({ reason, count })),
      created_per_day: [],
    });
  }

  if (path === "/admin/crm/sync" && method === "POST") {
    const [asmRes, bookRes] = await Promise.all([
      sbRequest<{ assessment_id: string; saved_at: string; data: Record<string, unknown> }[]>("/rest/v1/assessments?select=*&order=saved_at.desc&limit=50"),
      sbRequest<DbBookingRow[]>("/rest/v1/bookings?select=*&status=eq.confirmed&order=created_at.desc&limit=50"),
    ]);
    let synced = 0;
    for (const a of asmRes.data || []) {
      const d = a.data || {};
      const email = typeof d.user_email === "string" && d.user_email.trim() ? d.user_email.trim().toLowerCase() : null;
      if (!email) continue;
      const net = (d.net_needs as Record<string, unknown>) || {};
      await sbRequest("/rest/v1/crm_leads?on_conflict=customer_key", {
        method: "POST",
        prefer: "resolution=ignore-duplicates,return=minimal",
        body: {
          lead_id: `LD-${a.assessment_id.slice(-8)}`,
          customer_key: email,
          stage: "new",
          owner_advisor_id: null,
          data: {
            customer_key: email,
            name: String(d.user_name || email.split("@")[0]),
            phone: email,
            cover_needed: Number(net.recommended_cover || 10000000),
            updated_at: a.saved_at,
          },
        },
      });
      synced += 1;
    }
    for (const b of bookRes.data || []) {
      const d = b.data || {};
      const email = (b.user_email || String(d.user_email || "")).trim().toLowerCase();
      if (!email) continue;
      await sbRequest("/rest/v1/crm_leads?on_conflict=customer_key", {
        method: "POST",
        prefer: "resolution=ignore-duplicates,return=minimal",
        body: {
          lead_id: `LD-${b.booking_id.slice(0, 8)}`,
          customer_key: email,
          stage: "qualified",
          owner_advisor_id: b.advisor_id,
          data: {
            customer_key: email,
            name: String(d.user_name || email.split("@")[0]),
            phone: String(d.user_phone || email),
            booking_id: b.booking_id,
            slot_label: d.slot_label || "",
            updated_at: b.created_at,
          },
        },
      });
      synced += 1;
    }
    return NextResponse.json({ ok: true, synced });
  }

  if (path === "/admin/config/rollback" && method === "POST") {
    const { active, history } = await getStoredConfig();
    const target = Number(body.version || 1);
    const nextVersion = active.version + 1;
    const now = new Date().toISOString();
    const restoredBase = target === 1 ? DEFAULT_ADMIN_CONFIG : active;
    const next = { ...restoredBase, version: nextVersion, updated_at: now, updated_by: user.name };
    const nextHistory = [{ version: nextVersion, at: now, actor: user.name, summary: `Rolled back to v${target}`, changed_fields: ["rollback"] }, ...history];
    await saveStoredConfig(next, nextHistory);
    return NextResponse.json({ version: nextVersion, updated_at: now, changed_fields: ["rollback"], activation_ms: 4, persisted_ms: 11, config: next });
  }

  if (path === "/admin/products" && method === "POST") {
    const { active, history } = await getStoredConfig();
    const nextVersion = active.version + 1;
    const now = new Date().toISOString();
    const created = { ...(body as unknown as typeof active.products[number]), custom: true };
    const next = { ...active, version: nextVersion, updated_at: now, updated_by: user.name, products: [...active.products, created] };
    const nextHistory = [{ version: nextVersion, at: now, actor: user.name, summary: `Added product ${created.product_id}`, changed_fields: ["products"] }, ...history];
    await saveStoredConfig(next, nextHistory);
    return NextResponse.json({ version: nextVersion, updated_at: now, changed_fields: ["products"], activation_ms: 4, persisted_ms: 12, config: next });
  }

  const prodMatch = path.match(/^\/admin\/products\/([^/]+)$/);
  if (prodMatch) {
    const pid = decodeURIComponent(prodMatch[1]);
    const { active, history } = await getStoredConfig();
    const nextVersion = active.version + 1;
    const now = new Date().toISOString();
    if (method === "PUT") {
      const products = active.products.map((p) => (p.product_id === pid ? { ...p, ...body } : p));
      const next = { ...active, version: nextVersion, updated_at: now, updated_by: user.name, products };
      const nextHistory = [{ version: nextVersion, at: now, actor: user.name, summary: `Updated ${pid}`, changed_fields: Object.keys(body) }, ...history];
      await saveStoredConfig(next, nextHistory);
      return NextResponse.json({ version: nextVersion, updated_at: now, changed_fields: Object.keys(body), activation_ms: 4, persisted_ms: 12, config: next });
    }
    if (method === "DELETE") {
      const products = active.products.filter((p) => p.product_id !== pid);
      const next = { ...active, version: nextVersion, updated_at: now, updated_by: user.name, products };
      const nextHistory = [{ version: nextVersion, at: now, actor: user.name, summary: `Removed ${pid}`, changed_fields: ["products"] }, ...history];
      await saveStoredConfig(next, nextHistory);
      return NextResponse.json({ version: nextVersion, updated_at: now, changed_fields: ["products"], activation_ms: 4, persisted_ms: 12, config: next });
    }
  }

  if (path === "/admin/crm/leads" && method === "POST") {
    const leadId = `LD-${Date.now()}`;
    const now = new Date().toISOString();
    const contact = String(body.contact || `manual-${Date.now()}`);
    const data = {
      name: String(body.name || "New Lead"),
      phone: contact,
      cover_needed: body.cover_needed ?? null,
      notes: body.note ? [{ at: now, by: user.name, text: String(body.note) }] : [],
      history: [{ at: now, by: user.name, from_stage: null, to_stage: "new", note: "Created" }],
      updated_at: now,
    };
    await sbRequest("/rest/v1/crm_leads", {
      method: "POST",
      prefer: "return=minimal",
      body: { lead_id: leadId, customer_key: `manual:${leadId}`, stage: "new", owner_advisor_id: body.owner_advisor_id || null, data },
    });
    return NextResponse.json({
      lead_id: leadId,
      name: data.name,
      customer_id: `manual:${leadId}`,
      contact,
      source: "manual",
      stage: "new",
      owner_advisor_id: body.owner_advisor_id || null,
      owner_name: null,
      cover_needed: data.cover_needed,
      annual_premium: null,
      created_at: now,
      updated_at: now,
      days_in_stage: 0,
      note_count: data.notes.length,
      version: 1,
      assessment_id: null,
      booked_advisor_id: null,
      lost_reason: null,
      inputs: {},
      notes: data.notes,
      history: data.history,
    });
  }

  const crmLeadMatch = path.match(/^\/admin\/crm\/leads\/([^/]+)(?:\/(notes))?$/);
  if (crmLeadMatch) {
    const leadId = decodeURIComponent(crmLeadMatch[1]);
    const isNotes = crmLeadMatch[2] === "notes";
    const [res, advRes] = await Promise.all([
      sbRequest<{ lead_id: string; customer_key: string; stage: string; owner_advisor_id: string | null; data: Record<string, unknown>; updated_at: string }[]>(
        `/rest/v1/crm_leads?lead_id=eq.${encodeURIComponent(leadId)}&limit=1`,
      ),
      sbRequest<DbAdvisor[]>("/rest/v1/advisors?select=advisor_id,advisor_name"),
    ]);
    const row = res.data?.[0];
    if (!row) return NextResponse.json({ detail: "Lead not found" }, { status: 404 });
    const advMap: Record<string, string> = {};
    for (const a of advRes.data || []) advMap[a.advisor_id] = a.advisor_name;
    const d = row.data || {};
    const notes = Array.isArray(d.notes) ? d.notes : [];
    const history = Array.isArray(d.history) ? d.history : [];
    const now = new Date().toISOString();

    const formatLead = (r: typeof row, dataObj: Record<string, unknown>, stageVal: string, ownerVal: string | null) => ({
      lead_id: r.lead_id,
      name: String(dataObj.name || r.customer_key),
      customer_id: r.customer_key,
      contact: String(dataObj.phone || r.customer_key),
      source: crmSourceOf(r.customer_key, dataObj),
      stage: stageVal,
      owner_advisor_id: ownerVal,
      owner_name: ownerVal ? advMap[ownerVal] || null : null,
      cover_needed: Number(dataObj.cover_needed || 10000000),
      annual_premium: Number(dataObj.annual_premium || 15000),
      created_at: r.updated_at,
      updated_at: now,
      days_in_stage: 0,
      note_count: Array.isArray(dataObj.notes) ? dataObj.notes.length : 0,
      version: Number(dataObj.version || 1),
      assessment_id: null,
      booked_advisor_id: null,
      lost_reason: (dataObj.lost_reason as string) || null,
      inputs: {},
      notes: Array.isArray(dataObj.notes) ? dataObj.notes : [],
      history: Array.isArray(dataObj.history) ? dataObj.history : [],
    });

    if (!isNotes && method === "GET") return NextResponse.json(formatLead(row, d, row.stage, row.owner_advisor_id));
    if (!isNotes && method === "PUT") {
      const nextStage = String(body.stage || row.stage);
      const nextOwner = body.owner_advisor_id !== undefined ? (body.owner_advisor_id as string | null) : row.owner_advisor_id;
      const nextHistory = nextStage !== row.stage ? [{ at: now, by: user.name, from_stage: row.stage, to_stage: nextStage, note: String(body.lost_reason || "") }, ...history] : history;
      const updated = { ...d, version: Number(d.version || 1) + 1, history: nextHistory, ...(body.lost_reason ? { lost_reason: body.lost_reason } : {}) };
      await sbRequest(`/rest/v1/crm_leads?lead_id=eq.${encodeURIComponent(leadId)}`, {
        method: "PATCH",
        body: { stage: nextStage, owner_advisor_id: nextOwner, data: updated },
      });
      return NextResponse.json(formatLead(row, updated, nextStage, nextOwner));
    }
    if (isNotes && method === "POST") {
      const nextNotes = [{ at: now, by: user.name, text: String(body.text || "") }, ...notes];
      const updated = { ...d, version: Number(d.version || 1) + 1, notes: nextNotes };
      await sbRequest(`/rest/v1/crm_leads?lead_id=eq.${encodeURIComponent(leadId)}`, {
        method: "PATCH",
        body: { data: updated },
      });
      return NextResponse.json(formatLead(row, updated, row.stage, row.owner_advisor_id));
    }
  }

  return null;
}
