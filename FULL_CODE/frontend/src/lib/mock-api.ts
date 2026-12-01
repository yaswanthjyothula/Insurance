import type { SessionOut } from "@/types/api";

const ADVISORS = [
  {
    advisor_id: "ADV-4KKBRK",
    advisor_name: "Priya Sharma",
    email: "priya.sharma@saffronlife.example",
    languages: ["English", "Hindi"],
    specialisations: ["Term Life", "Protection Planning"],
    consultation_modes: ["video", "chat", "phone"],
    years_experience: 8,
    rating: 4.9,
    review_count: 142,
  },
  {
    advisor_id: "ADV-001",
    advisor_name: "Rajesh Kumar",
    email: "rajesh.kumar@saffronlife.example",
    languages: ["English", "Hindi", "Telugu"],
    specialisations: ["Retirement Planning", "ULIP"],
    consultation_modes: ["video", "chat", "phone"],
    years_experience: 12,
    rating: 4.8,
    review_count: 210,
  },
  {
    advisor_id: "ADV-002",
    advisor_name: "Anita Desai",
    email: "anita.desai@saffronlife.example",
    languages: ["English", "Hindi"],
    specialisations: ["Child Education", "Endowment"],
    consultation_modes: ["chat", "phone"],
    years_experience: 6,
    rating: 4.7,
    review_count: 88,
  },
];

function buildAssessment(body: Record<string, unknown>) {
  const age = Number(body.age || 32);
  const income = Number(body.annual_income || 1200000);
  const expenses = Number(body.annual_expenses || 600000);
  const liabilities = Number(body.outstanding_liabilities || 0);
  const immediate = Number(body.immediate_expenses || 300000);
  const assets = Number(body.eligible_assets || 0);
  const existing = Number(body.existing_cover || 0);
  const retirementAge = Number(body.retirement_age || 60);

  const years = Math.max(10, retirementAge - age);
  const incomeReplacementPv = Math.round(expenses * Math.min(20, years) * 0.85);
  const futureGoalsPv = 2500000;
  const totalGrossNeed = incomeReplacementPv + futureGoalsPv + liabilities + immediate;
  const netGap = Math.max(0, totalGrossNeed - assets - existing);
  const recommendedCover = Math.max(2500000, Math.ceil(netGap / 500000) * 500000);

  return {
    assessment_id: "asm-" + Date.now(),
    net_needs: {
      income_replacement_pv: incomeReplacementPv,
      income_replacement_years: years,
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
      earning_horizon_years: years,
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

export function handleMockRequest(endpoint: string, options: RequestInit = {}): unknown | null {
  const norm = endpoint.split("?")[0].startsWith("/") ? endpoint.split("?")[0] : `/${endpoint.split("?")[0]}`;
  const method = (options.method || "GET").toUpperCase();

  let body: Record<string, unknown> = {};
  if (typeof options.body === "string") {
    try {
      body = JSON.parse(options.body);
    } catch {
      body = {};
    }
  }

  if (norm === "/auth/options") return { demo_login: true };
  if (norm === "/auth/demo/advisors") {
    return ADVISORS.map((a) => ({ advisor_id: a.advisor_id, advisor_name: a.advisor_name }));
  }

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
      advisor_id: null,
      demo: true,
    };
  }

  if (norm === "/me/profile") {
    return {
      name: "Demo Customer",
      login_id: null,
      email: "demo.customer@saffronbank.example",
      profile: null,
      advisor: null,
      preferences: {
        phone: null,
        language: "en",
        preferred_mode: null,
        share_summary_default: false,
      },
      password_change_supported: false,
    };
  }

  if (norm === "/me/preferences") {
    return {
      phone: body.phone ?? null,
      language: body.language || "en",
      preferred_mode: body.preferred_mode ?? null,
      share_summary_default: Boolean(body.share_summary_default),
    };
  }

  if (norm === "/events") return { ok: true };

  if (norm === "/assessments" || norm.startsWith("/assessments/")) {
    return buildAssessment(body);
  }

  if (norm === "/scenarios/compare") {
    const baseInp = (body.baseline_input as Record<string, unknown>) || {};
    const scenario = (body.scenario as Record<string, unknown>) || {};
    const title = String(scenario.title || "Life Change Scenario");
    const stype = String(scenario.scenario_type || "custom");
    const baseRes = buildAssessment(baseInp);
    const modInp = {
      ...baseInp,
      annual_expenses: Number(baseInp.annual_expenses || 600000) * 1.15,
      outstanding_liabilities: Number(baseInp.outstanding_liabilities || 0) + (stype.includes("loan") ? 3500000 : 1000000),
    };
    const scenRes = buildAssessment(modInp);
    const diff = scenRes.net_needs.recommended_cover - baseRes.net_needs.recommended_cover;
    return {
      scenario_id: "scn-" + Date.now(),
      scenario_type: stype,
      title,
      description: String(scenario.description || title),
      baseline_result: baseRes,
      scenario_result: scenRes,
      diffs: [
        {
          field: "recommended_cover",
          label: "Recommended cover",
          baseline_value: baseRes.net_needs.recommended_cover,
          scenario_value: scenRes.net_needs.recommended_cover,
          difference_str: `${diff >= 0 ? "+" : ""}₹${Math.round(diff / 100000)}L`,
        },
      ],
      cover_difference: diff,
      estimated_premium_difference: Math.round((diff / 100000) * 120),
      explanation: `Under ${title}, recommended cover adjusts by ₹${Math.round(Math.abs(diff) / 100000)} Lakhs to protect increased household obligations.`,
    };
  }

  if (norm === "/recommendations/model-info") {
    return {
      method: "Deterministic Protection Engine + Gradient Boosted Ranking",
      note: "Balances protection gap coverage, annual affordability, and product suitability.",
    };
  }

  if (norm === "/quotes/basket") {
    return { valid: true, issues: [] };
  }

  if (norm === "/recommendations") {
    const assessment = (body.assessment as Record<string, unknown>) || {};
    const computed = buildAssessment(assessment);
    const cover = computed.net_needs.recommended_cover;
    const gap = computed.net_needs.net_coverage_gap;
    const term = 30;
    const termAnnual = Math.max(8500, Math.round((cover / 10000000) * 14850));
    const termMonthly = Math.round((termAnnual / 12) * 1.05);
    const ulipAnnual = Math.max(12000, Math.round((cover / 10000000) * 36000));
    const ulipMonthly = Math.round((ulipAnnual / 12) * 1.05);

    const termItem = {
      product_id: "PRD-X4CBUF",
      product_name: "Saffron Pure Term Shield",
      product_type: "Term Life" as const,
      variant: "level_term",
      summary: "Pure high-cover term insurance providing complete financial security for your family.",
      eligible: true,
      issues: [],
      role: "Core Protection",
      rank: 1,
      match_percent: 96,
      rule_percent: 96,
      model_percent: 95,
      factors: [
        { key: "gap", label: "Cover fit", weight: 0.5, score: 98, detail: "Covers your full protection gap affordably" },
        { key: "cost", label: "Premium efficiency", weight: 0.5, score: 94, detail: "Lowest cost per lakh of life cover" },
      ],
      reason: "Highest pure protection per rupee spent with flexible payout options.",
      in_basket: true,
      quote: {
        product_id: "PRD-X4CBUF",
        product_name: "Saffron Pure Term Shield",
        product_type: "Term Life" as const,
        valid: true,
        issues: [],
        sum_assured: cover,
        policy_term_years: term,
        premium_paying_term_years: term,
        payment_option: "regular",
        mode: "monthly" as const,
        rate_per_1000: 1.48,
        band_factor: 1.0,
        base_annual_premium: termAnnual,
        base_instalment: termMonthly,
        riders: [],
        total_annual_premium: termAnnual,
        total_instalment: termMonthly,
        allowed_terms: [10, 15, 20, 25, 30, 35],
        max_sum_assured_for_applicant: 100000000,
      },
    };

    const ulipItem = {
      product_id: "PRD-Y7MK2L",
      product_name: "Saffron Smart Wealth ULIP",
      product_type: "ULIP" as const,
      variant: "wealth_builder",
      summary: "Market-linked wealth accumulation paired with life protection.",
      eligible: true,
      issues: [],
      role: "Goal & Growth",
      rank: 2,
      match_percent: 87,
      rule_percent: 86,
      model_percent: 88,
      factors: [
        { key: "goals", label: "Long-term goals", weight: 0.6, score: 89, detail: "Supports long-horizon corpus growth" },
      ],
      reason: "Pairs life protection with long-term market-linked goal compounding.",
      in_basket: false,
      fund_id: "FND-EQ01",
      quote: {
        product_id: "PRD-Y7MK2L",
        product_name: "Saffron Smart Wealth ULIP",
        product_type: "ULIP" as const,
        valid: true,
        issues: [],
        sum_assured: Math.min(cover, 5000000),
        policy_term_years: 20,
        premium_paying_term_years: 20,
        payment_option: "regular",
        mode: "monthly" as const,
        base_annual_premium: ulipAnnual,
        base_instalment: ulipMonthly,
        riders: [],
        total_annual_premium: ulipAnnual,
        total_instalment: ulipMonthly,
        allowed_terms: [10, 15, 20, 25],
        max_sum_assured_for_applicant: 25000000,
      },
    };

    return {
      recommended_cover: cover,
      coverage_gap: gap,
      term_years: term,
      budget_monthly: body.monthly_budget ?? null,
      ranking_method: "hybrid_fit_score",
      methodology_note: "Prioritizes pure term protection first to close the protection gap efficiently.",
      type_counts: { "Term Life": 1, ULIP: 1 },
      products: [termItem, ulipItem],
      basket: {
        items: [termItem],
        total_monthly: termMonthly,
        total_one_time: 0,
        total_cover: cover,
        budget_monthly: body.monthly_budget ?? null,
        within_budget: true,
        cover_shortfall: 0,
        notes: ["Recommended pure-protection core plan."],
      },
    };
  }

  if (norm === "/pack/customers") {
    return [
      {
        profile_id: "CUS-0001",
        full_name: "Vikram Reddy",
        age: 31,
        city: "Mumbai",
        occupation: "Doctor",
        annual_income: 800000,
        risk_appetite: "medium",
      },
    ];
  }

  if (norm.startsWith("/pack/customers/")) {
    const profile = {
      profile_id: "CUS-0001",
      full_name: "Vikram Reddy",
      gender: "male",
      residency_status: "resident",
      employment_type: "salaried",
      smoker_status: "non_smoker",
      risk_appetite: "medium",
      annual_income_inr: 1200000,
      monthly_household_expenses_inr: 50000,
      spouse: { age: 29, working: true, annual_income_inr: 600000 },
      children_ages: [4],
      parent_ages: [60],
      liabilities: [{ loan_type: "home", outstanding_principal_inr: 2500000 }],
      individual_cover_inr: 1000000,
      employer_group_cover_inr: 500000,
      liquid_savings_inr: 300000,
      market_investments_inr: 200000,
      monthly_premium_budget_inr: 3000,
      preferred_policy_term_years: 30,
    };
    const assessment = {
      age: 31,
      annual_income: 1200000,
      annual_expenses: 600000,
      dependents_count: 3,
      outstanding_liabilities: 2500000,
      existing_cover: 1500000,
      eligible_assets: 500000,
      future_goals: [],
      spouse_age: 29,
      children_ages: [4],
      parent_ages: [60],
      income_growth_pct: 8,
      smoker_status: false,
    };
    const applicant = {
      age: 31,
      gender: "male",
      smoker: false,
      annual_income: 1200000,
      residency: "resident",
      spouse_working: true,
      spouse_annual_income: 600000,
      existing_individual_cover: 1000000,
      youngest_child_age: 4,
    };
    return {
      profile,
      assessment,
      applicant,
      recommend_request: {
        assessment,
        applicant,
        monthly_budget: 3000,
        preferred_term_years: 30,
        risk_appetite: "medium",
        priority: "balanced",
        liquid_investable: 500000,
        goal_types: ["child_education"],
      },
    };
  }

  if (norm === "/pack/products") {
    return [
      {
        product_id: "PRD-X4CBUF",
        product_name: "Saffron Pure Term Shield",
        product_type: "Term Life",
        variant: "level_term",
        participation: "non_par",
        plain_language_summary: "Pure high-cover term insurance providing complete financial security for your family.",
        min_entry_age: 18,
        max_entry_age: 65,
        max_maturity_age: 85,
        min_sum_assured_inr: 2500000,
        max_sum_assured_inr: 100000000,
        sum_assured_step_inr: 500000,
        premium_payment_options: ["regular", "limited", "single"],
        premium_modes: ["annual", "half_yearly", "quarterly", "monthly"],
        min_policy_term_years: 10,
        max_policy_term_years: 40,
        riders_allowed: ["RID-CI01", "RID-ADB01"],
        ulip_fund_ids: [],
        death_benefit: "100% of sum assured payable to nominees.",
        maturity_benefit: "Nil for pure protection.",
        survival_benefits: "Nil.",
        key_features: "High cover at low cost; tax benefits under Sec 80C.",
        key_exclusions: "Suicide exclusion applies during the first 12 months.",
      },
      {
        product_id: "PRD-Y7MK2L",
        product_name: "Saffron Smart Wealth ULIP",
        product_type: "ULIP",
        variant: "wealth_builder",
        participation: "unit_linked",
        plain_language_summary: "Market-linked investment plan with insurance protection.",
        min_entry_age: 18,
        max_entry_age: 55,
        max_maturity_age: 75,
        min_sum_assured_inr: 1000000,
        max_sum_assured_inr: 25000000,
        sum_assured_step_inr: 100000,
        premium_payment_options: ["regular"],
        premium_modes: ["annual", "monthly"],
        min_policy_term_years: 10,
        max_policy_term_years: 30,
        riders_allowed: [],
        ulip_fund_ids: ["FND-EQ01", "FND-BL01"],
        death_benefit: "Higher of Sum Assured or Fund Value.",
        maturity_benefit: "Total accumulated fund value at maturity.",
        survival_benefits: "Partial withdrawals allowed after 5 years.",
        key_features: "Choice of equity & balanced funds.",
        key_exclusions: "5-year lock-in period applies.",
      },
    ];
  }

  if (norm === "/pack/riders") {
    return [
      {
        rider_id: "RID-CI01",
        rider_name: "Critical Illness Shield",
        rider_category: "health",
        benefit: "Lump sum payout on diagnosis of listed critical illnesses.",
        rate_basis: "per_1000_rider_sa",
        rider_sa_rule: "Up to 50% of base sum assured",
      },
      {
        rider_id: "RID-ADB01",
        rider_name: "Accidental Death Benefit",
        rider_category: "accident",
        benefit: "Additional payout in case of accidental death.",
        rate_basis: "per_1000_rider_sa",
        rider_sa_rule: "Up to 100% of base sum assured",
      },
    ];
  }

  if (norm === "/pack/funds") {
    return [
      {
        fund_id: "FND-EQ01",
        fund_name: "Bluechip Equity Growth Fund",
        asset_class: "equity",
        risk_level: "high",
        fmc_pct_pa: 1.35,
        objective: "Long-term capital appreciation via large-cap Indian equities.",
      },
      {
        fund_id: "FND-BL01",
        fund_name: "Balanced Multi-Asset Fund",
        asset_class: "balanced",
        risk_level: "medium",
        fmc_pct_pa: 1.15,
        objective: "Balanced growth across equity and sovereign debt.",
      },
    ];
  }

  if (norm.startsWith("/my-plan")) {
    if (method === "PUT") return { ok: true };
    if (method === "DELETE") return { cleared: true };
    return {};
  }

  if (norm.startsWith("/advisory/bookings")) {
    return [];
  }

  return { ok: true };
}
