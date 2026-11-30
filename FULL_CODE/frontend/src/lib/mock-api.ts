import type { SessionOut } from "@/types/api";

const ADVISORS = [
  { advisor_id: "ADV-4KKBRK", advisor_name: "Priya Sharma", email: "priya.sharma@saffronlife.example" },
  { advisor_id: "ADV-1", advisor_name: "Rajesh Kumar", email: "rajesh.kumar@saffronlife.example" },
  { advisor_id: "ADV-2", advisor_name: "Anita Desai", email: "anita.desai@saffronlife.example" },
];

export function handleMockRequest(endpoint: string, options: RequestInit = {}): unknown | null {
  const norm = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const method = (options.method || "GET").toUpperCase();

  let body: Record<string, unknown> = {};
  if (typeof options.body === "string") {
    try {
      body = JSON.parse(options.body);
    } catch {
      body = {};
    }
  }

  // Auth options
  if (norm === "/auth/options") {
    return { demo_login: true };
  }

  // Demo advisors list
  if (norm === "/auth/demo/advisors") {
    return ADVISORS.map((a) => ({ advisor_id: a.advisor_id, advisor_name: a.advisor_name }));
  }

  // Auth Login
  if (norm === "/auth/login") {
    const rawId = String(body.email || body.username || "").trim();
    const id = rawId.toLowerCase();

    let session: SessionOut;
    if (id.startsWith("adv-") || id.includes("advisor") || id.includes("priya")) {
      const adv = ADVISORS.find((a) => a.advisor_id.toLowerCase() === id) || ADVISORS[0];
      session = {
        token: `mock-jwt-advisor-${adv.advisor_id}`,
        email: adv.email,
        name: adv.advisor_name,
        role: "advisor",
        advisor_id: adv.advisor_id,
        demo: true,
      };
    } else if (id.startsWith("adm-") || id.includes("admin")) {
      session = {
        token: "mock-jwt-admin-0001",
        email: "admin@lifesure.app",
        name: "Demo Admin",
        role: "admin",
        advisor_id: null,
        demo: true,
      };
    } else {
      session = {
        token: "mock-jwt-customer-demo",
        email: rawId || "demo.customer@saffronbank.example",
        name: rawId ? rawId.split("@")[0] : "Demo Customer",
        role: "customer",
        advisor_id: null,
        demo: true,
      };
    }

    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem("lifesure_active_user", JSON.stringify(session));
      } catch {}
    }
    return session;
  }

  // Register
  if (norm === "/auth/register") {
    const session: SessionOut = {
      token: "mock-jwt-customer-" + Date.now(),
      email: String(body.email || "user@example.com"),
      name: String(body.full_name || "New Customer"),
      role: "customer",
      advisor_id: null,
      demo: true,
    };
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem("lifesure_active_user", JSON.stringify(session));
      } catch {}
    }
    return session;
  }

  // Demo Customer
  if (norm === "/auth/demo") {
    const session: SessionOut = {
      token: "mock-jwt-customer-demo",
      email: "demo.customer@saffronbank.example",
      name: "Demo Customer",
      role: "customer",
      advisor_id: null,
      demo: true,
    };
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem("lifesure_active_user", JSON.stringify(session));
      } catch {}
    }
    return session;
  }

  // Demo Advisor
  if (norm === "/auth/demo/advisor") {
    const advId = String(body.advisor_id || "ADV-4KKBRK");
    const adv = ADVISORS.find((a) => a.advisor_id === advId) || ADVISORS[0];
    const session: SessionOut = {
      token: `mock-jwt-advisor-${adv.advisor_id}`,
      email: adv.email,
      name: adv.advisor_name,
      role: "advisor",
      advisor_id: adv.advisor_id,
      demo: true,
    };
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem("lifesure_active_user", JSON.stringify(session));
      } catch {}
    }
    return session;
  }

  // Demo Admin
  if (norm === "/auth/demo/admin") {
    const session: SessionOut = {
      token: "mock-jwt-admin-0001",
      email: "admin@lifesure.app",
      name: "Demo Admin",
      role: "admin",
      advisor_id: null,
      demo: true,
    };
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem("lifesure_active_user", JSON.stringify(session));
      } catch {}
    }
    return session;
  }

  // Current session user /auth/me
  if (norm === "/auth/me") {
    if (typeof window !== "undefined") {
      try {
        const saved = sessionStorage.getItem("lifesure_active_user");
        if (saved) return JSON.parse(saved);
      } catch {}
    }
    return {
      email: "demo.customer@saffronbank.example",
      name: "Demo Customer",
      role: "customer",
      demo: true,
    };
  }

  // Events
  if (norm === "/events") {
    return { ok: true };
  }

  // Assessments
  if (norm === "/assessments" || norm.startsWith("/assessments/")) {
    const income = Number(body.annual_income || 1200000);
    const expenses = Number(body.annual_expenses || 600000);
    const liabilities = Number(body.outstanding_liabilities || 0);
    const immediate = Number(body.immediate_expenses || 300000);
    const assets = Number(body.eligible_assets || 0);
    const existing = Number(body.existing_cover || 0);

    const incomeReplacementPv = Math.round(expenses * 15 * 0.85);
    const futureGoalsPv = 2500000;
    const totalGrossNeed = incomeReplacementPv + futureGoalsPv + liabilities + immediate;
    const netGap = Math.max(0, totalGrossNeed - assets - existing);
    const recommendedCover = Math.max(2500000, Math.ceil(netGap / 500000) * 500000);

    return {
      assessment_id: "asm-demo-" + Date.now(),
      net_needs: {
        income_replacement_pv: incomeReplacementPv,
        income_replacement_years: 15,
        future_goals_pv: futureGoalsPv,
        outstanding_liabilities: liabilities,
        immediate_expenses: immediate,
        total_gross_need: totalGrossNeed,
        eligible_assets_deducted: assets,
        existing_cover_deducted: existing,
        net_coverage_gap: netGap,
        recommended_cover: recommendedCover,
      },
      hlv: {
        hlv_gross: income * 18,
        earning_horizon_years: 25,
        personal_consumption_ratio: 0.3,
        wage_growth_rate: 0.08,
        discount_rate: 0.07,
        hlv_net_gap: Math.max(0, income * 18 * 0.7 - existing),
      },
      methodology: {
        method: "Comprehensive Human Life Value & Expense Replacement Model",
        description: "Evaluates inflation-adjusted future commitments and discounted future earning capacity.",
        assumptions_summary: "Inflation: 6%, Real Return: 2%, Retirement: 60.",
        limitations: ["Tax rules under Indian Section 80C/10(10D) are indicative."],
      },
      recommended_sum_assured: recommendedCover,
      protection_health_score: Math.min(100, Math.round(((existing + assets) / Math.max(1, totalGrossNeed)) * 100)),
      recommendation_summary: `Recommended sum assured of ₹${(recommendedCover / 100000).toFixed(0)} Lakhs based on family expense horizon and liabilities.`,
    };
  }

  // Recommendations
  if (norm === "/recommendations") {
    return {
      recommended_cover: 10000000,
      coverage_gap: 7500000,
      term_years: 30,
      budget_monthly: 2500,
      ranking_method: "fit_score_desc",
      methodology_note: "Prioritizes pure term protection with optional critical illness riders.",
      type_counts: { "Term Life": 2, Endowment: 1, ULIP: 1 },
      basket: {
        total_annual_premium: 14850,
        total_cover: 10000000,
        items: [
          {
            product_id: "PRD-X4CBUF",
            product_name: "Saffron Pure Term Shield",
            cover_amount: 10000000,
            annual_premium: 14850,
            term_years: 30,
          },
        ],
      },
      products: [
        {
          product_id: "PRD-X4CBUF",
          product_name: "Saffron Pure Term Shield",
          product_type: "Term Life",
          fit_score: 96,
          rationale: "Highest pure protection per rupee spent with flexible claim payout options.",
          annual_premium: 14850,
          sum_assured: 10000000,
          features: ["Terminal Illness benefit included", "Zero claim hassles", "Tax benefits under 80C"],
        },
        {
          product_id: "PRD-Y7MK2L",
          product_name: "Saffron Secure Life Plus",
          product_type: "Term Life",
          fit_score: 91,
          rationale: "Whole life term option offering return of premium at maturity.",
          annual_premium: 24200,
          sum_assured: 10000000,
          features: ["Return of Premium variant", "Critical illness add-on", "Waiver of premium"],
        },
      ],
    };
  }

  // Pack products
  if (norm === "/pack/products") {
    return [
      {
        product_id: "PRD-X4CBUF",
        product_name: "Saffron Pure Term Shield",
        product_type: "Term Life",
        plain_language_summary: "Pure high-cover term insurance providing complete financial security for your family.",
        min_entry_age: 18,
        max_entry_age: 65,
        max_maturity_age: 85,
        min_sum_assured_inr: 2500000,
        max_sum_assured_inr: 100000000,
        premium_payment_options: ["regular", "limited", "single"],
        premium_modes: ["annual", "monthly"],
        riders_allowed: ["RID-CI01", "RID-ADB01"],
        death_benefit: "100% of sum assured payable to nominees on unfortunate demise.",
        maturity_benefit: "Nil for pure protection.",
      },
      {
        product_id: "PRD-Y7MK2L",
        product_name: "Saffron Smart Wealth ULIP",
        product_type: "ULIP",
        plain_language_summary: "Market-linked investment plan with insurance protection.",
        min_entry_age: 18,
        max_entry_age: 55,
        max_maturity_age: 75,
        min_sum_assured_inr: 1000000,
        max_sum_assured_inr: 25000000,
        premium_payment_options: ["regular"],
        premium_modes: ["annual", "monthly"],
        riders_allowed: [],
        death_benefit: "Higher of Sum Assured or Fund Value.",
        maturity_benefit: "Total accumulated fund value at maturity.",
      },
    ];
  }

  // Pack riders
  if (norm === "/pack/riders") {
    return [
      { rider_id: "RID-CI01", rider_name: "Critical Illness Shield", rider_type: "critical_illness" },
      { rider_id: "RID-ADB01", rider_name: "Accidental Death Benefit", rider_type: "accidental_death" },
    ];
  }

  // Pack funds
  if (norm === "/pack/funds") {
    return [
      { fund_id: "FND-EQ01", fund_name: "Bluechip Equity Growth Fund", asset_class: "equity" },
      { fund_id: "FND-BL01", fund_name: "Balanced Multi-Asset Fund", asset_class: "balanced" },
    ];
  }

  // My plan
  if (norm.startsWith("/my-plan")) {
    if (method === "PUT") return { ok: true };
    return {
      assessment: {
        recommended_cover: 10000000,
        coverage_gap: 7500000,
        net_coverage_gap: 7500000,
      },
      chosen_product: null,
      appointments: [],
    };
  }

  // Advisor bookings
  if (norm.startsWith("/advisory/bookings")) {
    return [];
  }

  // Default fallback for any other safe route
  return { ok: true };
}
