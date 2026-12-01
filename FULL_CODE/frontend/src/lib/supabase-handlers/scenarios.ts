import { NextResponse } from "next/server";
import { sbRequest } from "@/lib/supabase-server";

interface BaselineInput {
  age: number;
  annual_income: number;
  annual_expenses: number;
  dependents_count: number;
  support_horizon_years?: number;
  outstanding_liabilities: number;
  existing_cover: number;
  eligible_assets: number;
  retirement_age?: number;
  gender?: "male" | "female";
  smoker_status?: boolean;
  future_goals?: { name: string; cost_today: number; years_away: number; category: string }[];
}

export function computeNeeds(inp: BaselineInput) {
  const age = Number(inp.age || 32);
  const retireAge = Number(inp.retirement_age || 60);
  const horizon = Math.max(5, Number(inp.support_horizon_years || retireAge - age));
  const income = Number(inp.annual_income || 1200000);
  const expenses = Number(inp.annual_expenses || 600000);
  const liabilities = Number(inp.outstanding_liabilities || 0);
  const existing = Number(inp.existing_cover || 0);
  const assets = Number(inp.eligible_assets || 0);
  const goals = Array.isArray(inp.future_goals) ? inp.future_goals : [];

  const incomeReplacementPv = Math.round(expenses * Math.min(25, horizon) * 0.85);
  const futureGoalsPv = Math.round(
    goals.reduce((sum, g) => sum + Number(g.cost_today || 0) * Math.pow(1.01, Number(g.years_away || 5)), 0),
  );
  const immediateExpenses = 300000;
  const totalGrossNeed = incomeReplacementPv + futureGoalsPv + liabilities + immediateExpenses;
  const netGap = Math.max(0, totalGrossNeed - assets - existing);
  const recommendedCover = Math.max(2500000, Math.ceil(netGap / 500000) * 500000);

  return {
    assessment_id: "asm-" + Date.now(),
    net_needs: {
      income_replacement_pv: incomeReplacementPv,
      income_replacement_years: horizon,
      future_goals_pv: futureGoalsPv,
      outstanding_liabilities: liabilities,
      immediate_expenses: immediateExpenses,
      total_gross_need: totalGrossNeed,
      eligible_assets_deducted: assets,
      existing_cover_deducted: existing,
      net_coverage_gap: netGap,
      recommended_cover: recommendedCover,
    },
    hlv: {
      hlv_gross: Math.round(income * Math.min(25, horizon) * 0.8),
      earning_horizon_years: horizon,
      personal_consumption_ratio: 0.3,
      wage_growth_rate: 0.08,
      discount_rate: 0.07,
      hlv_net_gap: Math.max(0, Math.round(income * Math.min(25, horizon) * 0.56 - existing)),
    },
  };
}

function estimateAnnualPremium(coverGap: number, age: number, gender: string, smoker: boolean): number {
  const lakhs = Math.max(0, coverGap) / 100000;
  const basePerLakh = age <= 30 ? 115 : age <= 40 ? 155 : age <= 50 ? 250 : 420;
  const genderFactor = gender === "female" ? 0.9 : 1.0;
  const smokerFactor = smoker ? 1.45 : 1.0;
  return Math.round(lakhs * basePerLakh * genderFactor * smokerFactor);
}

function formatInrShort(n: number): string {
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(2)} Cr`;
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)} L`;
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

function buildComparison(
  baseline: BaselineInput,
  modified: BaselineInput,
  scenarioType: string,
  title: string,
  description: string,
  explanation: string,
) {
  const baseRes = computeNeeds(baseline);
  const scenRes = computeNeeds(modified);
  const diff = scenRes.net_needs.net_coverage_gap - baseRes.net_needs.net_coverage_gap;

  const basePrem = estimateAnnualPremium(baseRes.net_needs.net_coverage_gap, baseline.age, baseline.gender || "male", Boolean(baseline.smoker_status));
  const scenPrem = estimateAnnualPremium(scenRes.net_needs.net_coverage_gap, modified.age, modified.gender || "male", Boolean(modified.smoker_status));

  const fields: [keyof BaselineInput, string, (v: number) => string][] = [
    ["annual_income", "Yearly income", formatInrShort],
    ["annual_expenses", "Yearly expenses", formatInrShort],
    ["outstanding_liabilities", "Loans outstanding", formatInrShort],
    ["dependents_count", "Dependents", (v) => String(v)],
    ["retirement_age", "Retirement age", (v) => `${v} yrs`],
    ["eligible_assets", "Savings and investments", formatInrShort],
  ];

  const diffs: { field: string; label: string; baseline_value: unknown; scenario_value: unknown; difference_str: string }[] = [];
  for (const [key, label, fmt] of fields) {
    const bv = Number(baseline[key] ?? 0);
    const sv = Number(modified[key] ?? 0);
    if (bv !== sv) {
      diffs.push({
        field: key,
        label,
        baseline_value: fmt(bv),
        scenario_value: fmt(sv),
        difference_str: `${sv - bv >= 0 ? "+" : "-"}${fmt(Math.abs(sv - bv))}`,
      });
    }
  }
  const baseGoals = baseline.future_goals?.length || 0;
  const modGoals = modified.future_goals?.length || 0;
  if (modGoals > baseGoals) {
    diffs.push({
      field: "future_goals",
      label: "Future milestone goals",
      baseline_value: `${baseGoals} goals`,
      scenario_value: `${modGoals} goals`,
      difference_str: `+${modGoals - baseGoals}`,
    });
  }

  return {
    scenario_id: "scn-" + Date.now(),
    scenario_type: scenarioType,
    title,
    description,
    baseline_result: baseRes,
    scenario_result: scenRes,
    diffs,
    cover_difference: diff,
    estimated_premium_difference: scenPrem - basePrem,
    explanation,
  };
}

function applyPreset(baseline: BaselineInput, id: string, title: string, desc: string) {
  const mod: BaselineInput = { ...baseline, future_goals: [...(baseline.future_goals || [])] };
  let explanation = desc;

  if (id === "another_child") {
    mod.dependents_count = (baseline.dependents_count || 1) + 1;
    mod.annual_expenses = Math.round((baseline.annual_expenses || 600000) * 1.15);
    mod.future_goals!.push({ name: "Child college fund", cost_today: 2000000, years_away: 18, category: "education" });
    explanation = "Adding a child increases annual household living expenses by ~15% and adds a ₹20 L college education milestone.";
  } else if (id === "retire_55") {
    mod.retirement_age = 55;
    mod.support_horizon_years = Math.max(5, 55 - (baseline.age || 32));
    explanation = "Retiring at 55 shortens your earning horizon by 5 years, reducing the remaining years your family needs income replacement.";
  } else if (id === "income_down_20") {
    mod.annual_income = Math.round((baseline.annual_income || 1200000) * 0.8);
    mod.annual_expenses = Math.round((baseline.annual_expenses || 600000) * 0.92);
    explanation = "A 20% income drop reduces long-term savings capacity while household core expenses remain sticky.";
  } else if (id === "loan_cleared") {
    mod.outstanding_liabilities = 0;
    explanation = "Clearing all outstanding debt removes loan repayment pressure from your family, reducing the life cover required.";
  } else if (id === "add_home_loan") {
    mod.outstanding_liabilities = (baseline.outstanding_liabilities || 0) + 5000000;
    explanation = "Adding a ₹50 L home mortgage increases your net protection gap rupee-for-rupee until the loan is insured or repaid.";
  }

  return buildComparison(baseline, mod, id, title, desc, explanation);
}

function heuristicInterpret(prompt: string, base: BaselineInput) {
  const lower = prompt.toLowerCase();
  const overrides: Record<string, number> = {};
  const addedGoals: { name: string; cost_today: number; years_away: number; category: string }[] = [];

  // Parse INR amounts like "75 lakh", "1.5 crore", "15 lakhs"
  const loanMatch = lower.match(/(\d+(?:\.\d+)?)\s*(lakh|lac|lakhs|crore|cr)/i);
  let parsedAmt = 0;
  if (loanMatch) {
    const val = Number(loanMatch[1]);
    parsedAmt = /crore|cr/i.test(loanMatch[2]) ? val * 10000000 : val * 100000;
  }

  if (lower.includes("loan") || lower.includes("mortgage") || lower.includes("flat") || lower.includes("house") || lower.includes("home")) {
    overrides.outstanding_liabilities = (base.outstanding_liabilities || 0) + (parsedAmt || 5000000);
  }
  if (lower.includes("baby") || lower.includes("child") || lower.includes("kid")) {
    overrides.dependents_count = (base.dependents_count || 1) + 1;
    overrides.annual_expenses = Math.round((base.annual_expenses || 600000) * 1.15);
    addedGoals.push({ name: "Child education milestone", cost_today: 2000000, years_away: 18, category: "education" });
  }
  if (lower.includes("business") || lower.includes("sabbatical") || lower.includes("no salary") || lower.includes("study break")) {
    overrides.annual_income = Math.round((base.annual_income || 1200000) * 0.65);
    overrides.eligible_assets = Math.max(0, (base.eligible_assets || 0) - 300000);
  }
  const retireMatch = lower.match(/retire\s+(?:at\s+)?(\d{2})/);
  if (retireMatch) {
    overrides.retirement_age = Math.max(40, Math.min(70, Number(retireMatch[1])));
  }
  if (lower.includes("fall by") || lower.includes("smaller city") || lower.includes("cut costs")) {
    overrides.annual_expenses = Math.round((base.annual_expenses || 600000) * 0.75);
  }

  if (Object.keys(overrides).length === 0 && addedGoals.length === 0) {
    overrides.annual_expenses = Math.round((base.annual_expenses || 600000) * 1.1);
  }

  return {
    scenario_title: "Custom Life Scenario Impact",
    ai_analysis:
      "Based on your described life event, LifeSure recommends pairing Saffron Pure Term Shield (pure high-cover term protection) with Saffron Smart Wealth ULIP or a Child Education rider to keep your family's income, debt payoff, and long-term milestones fully protected.",
    overrides,
    added_goals: addedGoals,
    actionable_recommendations: [
      "Primary Plan Prediction: Saffron Pure Term Shield — covers the updated protection gap & outstanding debt.",
      "Optional Add-On: Critical Illness Shield & Waiver of Premium riders to protect during income disruptions.",
      "Goal Plan: Consider Saffron Smart Wealth ULIP if you have 10+ year education or retirement milestones.",
    ],
    model_used: "built-in-rules",
  };
}

async function callGeminiScenario(prompt: string, base: BaselineInput) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const systemPrompt = `You are the LifeSure AI Scenario Studio Engine.
A user describes a life change. Output strictly valid JSON predicting:
1. "scenario_title": 3-6 word title
2. "ai_analysis": 2-3 clear sentences explaining the financial impact AND explicitly recommending which LifeSure insurance plan fits best ("Saffron Pure Term Shield" for pure protection/loans, "Saffron Secure Life Plus" for return of premium, "Saffron Smart Wealth ULIP" for wealth/child goals, plus riders like Critical Illness Shield).
3. "overrides": only changed numeric fields from {annual_income, annual_expenses, outstanding_liabilities, dependents_count, retirement_age, eligible_assets}. (1 lakh = 100000, 1 crore = 10000000)
4. "added_goals": list of {"name", "cost_today", "years_away", "category"} where category is education|marriage|property|family_support|other.
5. "actionable_recommendations": 3 concise bullet points naming the predicted LifeSure insurance plan, recommended sum assured range, and rider/savings step.

Baseline: age=${base.age}, annual_income=${base.annual_income}, annual_expenses=${base.annual_expenses}, dependents=${base.dependents_count}, liabilities=${base.outstanding_liabilities}, assets=${base.eligible_assets}, retirement_age=${base.retirement_age || 60}.
User scenario: ${prompt.slice(0, 800)}`;

  const models = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-3.1-flash-lite"];
  for (const model of models) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: systemPrompt }] }],
          generationConfig: { temperature: 0.2, responseMimeType: "application/json", maxOutputTokens: 900 },
        }),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;
      const parsed = JSON.parse(rawText) as {
        scenario_title?: string;
        ai_analysis?: string;
        overrides?: Record<string, number>;
        added_goals?: { name: string; cost_today: number; years_away: number; category: string }[];
        actionable_recommendations?: string[];
      };
      if (parsed.scenario_title && parsed.ai_analysis) {
        return {
          scenario_title: parsed.scenario_title,
          ai_analysis: parsed.ai_analysis,
          overrides: parsed.overrides || {},
          added_goals: Array.isArray(parsed.added_goals) ? parsed.added_goals : [],
          actionable_recommendations: Array.isArray(parsed.actionable_recommendations) ? parsed.actionable_recommendations : [],
          model_used: model,
        };
      }
    } catch {
      continue;
    }
  }
  return null;
}

export async function handleScenariosAndTools(
  method: string,
  path: string,
  body: Record<string, unknown>,
  useSupabase: boolean,
  searchParams?: URLSearchParams,
): Promise<NextResponse | null> {
  if (path === "/premium/indicative" && method === "GET") {
    const age = Number(searchParams?.get("age") || 32);
    const gender = String(searchParams?.get("gender") || "male");
    const sa = Number(searchParams?.get("sum_assured") || 10000000);
    const smoker = searchParams?.get("smoker") === "true";
    if (age < 18 || age > 65) return NextResponse.json({ annual_premium: null, available: false });
    const annual = estimateAnnualPremium(sa, age, gender, smoker);
    return NextResponse.json({ annual_premium: annual, available: true });
  }

  if (path === "/scenarios" && method === "GET") {
    if (useSupabase) {
      const res = await sbRequest<{ data: Record<string, unknown> }[]>("/rest/v1/scenarios?select=data&order=saved_at.desc&limit=10");
      if (res.ok && Array.isArray(res.data)) {
        return NextResponse.json(res.data.map((r) => r.data));
      }
    }
    return NextResponse.json([]);
  }

  if ((path === "/scenarios" || path === "/scenarios/compare") && method === "POST") {
    const scenario = (body.scenario as { scenario_type?: string; title?: string; description?: string }) || {};
    const base = (body.baseline_input as BaselineInput) || {
      age: 32,
      annual_income: 1800000,
      annual_expenses: 720000,
      dependents_count: 2,
      outstanding_liabilities: 4000000,
      existing_cover: 5000000,
      eligible_assets: 2000000,
    };
    const comparison = applyPreset(
      base,
      String(scenario.scenario_type || "custom"),
      String(scenario.title || "Life Change Scenario"),
      String(scenario.description || ""),
    );
    if (useSupabase) {
      void sbRequest("/rest/v1/scenarios?on_conflict=scenario_id", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: { scenario_id: comparison.scenario_id, data: comparison },
      });
    }
    return NextResponse.json(comparison);
  }

  if (path === "/scenarios/ai-custom" && method === "POST") {
    const prompt = String(body.user_scenario_prompt || "").trim();
    const base = (body.baseline_input as BaselineInput) || {
      age: 32,
      annual_income: 1800000,
      annual_expenses: 720000,
      dependents_count: 2,
      outstanding_liabilities: 4000000,
      existing_cover: 5000000,
      eligible_assets: 2000000,
    };

    const reading = (await callGeminiScenario(prompt, base)) || heuristicInterpret(prompt, base);
    const modified: BaselineInput = {
      ...base,
      ...reading.overrides,
      future_goals: [...(base.future_goals || []), ...(reading.added_goals || [])],
    };
    if (reading.overrides?.retirement_age) {
      modified.support_horizon_years = Math.max(5, Number(reading.overrides.retirement_age) - (base.age || 32));
    }

    const comparison = buildComparison(
      base,
      modified,
      "ai_custom",
      reading.scenario_title,
      reading.ai_analysis,
      reading.ai_analysis,
    );

    if (useSupabase) {
      void sbRequest("/rest/v1/scenarios?on_conflict=scenario_id", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: { scenario_id: comparison.scenario_id, data: comparison },
      });
    }

    return NextResponse.json({
      scenario_comparison: comparison,
      ai_title: reading.scenario_title,
      ai_analysis: reading.ai_analysis,
      actionable_recommendations: reading.actionable_recommendations,
      detected_adjustments: reading.overrides,
      model_used: reading.model_used,
    });
  }

  if (path === "/tools/survival-simulation" && method === "POST") {
    const liquid = Number(body.initial_liquid_assets || 1500000);
    const existing = Number(body.existing_insurance_payout || 2500000);
    const added = Number(body.additional_coverage_considered || 12500000);
    const expenses = Number(body.annual_living_expenses || 720000);
    const debt = Number(body.annual_debt_obligation || 360000);
    const debtTenure = Number(body.debt_tenure_years_remaining || 8);
    const inf = Number(body.inflation_rate || 0.06);
    const yld = Number(body.investment_yield_rate || 0.075);
    const years = Math.min(40, Math.max(5, Number(body.projection_years || 25)));

    let cWithout = liquid + existing;
    let cWith = liquid + existing + added;
    let depWithout: number | null = null;
    let depWith: number | null = null;
    const timeline = [];

    for (let y = 1; y <= years; y++) {
      const expY = Math.round(expenses * Math.pow(1 + inf, y - 1));
      const debtY = y <= debtTenure ? debt : 0;

      const openW = Math.round(cWith);
      cWith = cWith * (1 + yld) - expY - debtY;
      if (cWith <= 0 && depWith === null) depWith = y;
      cWith = Math.max(0, cWith);

      cWithout = cWithout * (1 + yld) - expY - debtY;
      if (cWithout <= 0 && depWithout === null) depWithout = y;
      cWithout = Math.max(0, cWithout);

      timeline.push({
        year: y,
        opening_corpus: openW,
        living_expenses_withdrawn: expY,
        debt_paid: debtY,
        closing_corpus: Math.round(cWith),
      });
    }

    const rWithout = depWithout ?? years;
    const rWith = depWith ?? years;
    return NextResponse.json({
      depletion_year_without_new_cover: depWithout,
      depletion_year_with_new_cover: depWith,
      financial_runway_years_without_new_cover: rWithout,
      financial_runway_years_with_new_cover: rWith,
      yearly_timeline_with_cover: timeline,
      summary_verdict:
        depWith === null
          ? `With ${formatInrShort(added)} additional cover, the family corpus remains positive for all ${years} years (vs ${rWithout} years without new cover).`
          : `New cover extends financial runway from ${rWithout} years to ${rWith} years.`,
      disclaimer: "Simulated projection assuming steady annual inflation and post-tax yield.",
    });
  }

  if (path === "/policies/analyse" && method === "POST") {
    const raw = String(body.raw_text || "");
    const extract = (re: RegExp) => raw.match(re)?.[1]?.trim() || null;
    const numExtract = (re: RegExp) => {
      const m = raw.match(re)?.[1];
      return m ? Number(m.replace(/,/g, "")) : null;
    };
    const product = extract(/(?:Plan name|Product|Policy name)\s*:\s*([^\n]+)/i) || "Life Insurance Policy";
    const insurer = extract(/(?:Insurer|Company)\s*:\s*([^\n]+)/i);
    const polNo = extract(/(?:Policy number|Policy no)\s*:\s*([^\n]+)/i);
    const masked = polNo ? `${"*".repeat(Math.max(4, polNo.length - 4))}${polNo.slice(-4)}` : null;
    const sa = numExtract(/Sum assured\s*:\s*(?:Rs\.?|INR|₹)?\s*([\d,]+)/i);
    const prem = numExtract(/(?:Annual premium|Premium)\s*:\s*(?:Rs\.?|INR|₹)?\s*([\d,]+)/i);
    const term = numExtract(/Policy term\s*:\s*(\d+)/i);
    const ppt = numExtract(/Premium paying term\s*:\s*(\d+)/i);

    return NextResponse.json({
      insurer,
      product_name: product,
      policy_number_masked: masked,
      sum_assured: sa,
      annual_premium: prem,
      policy_term_years: term,
      premium_paying_term_years: ppt,
      key_benefits: raw.toLowerCase().includes("death benefit") ? ["100% Sum Assured paid to nominee on death during policy term."] : [],
      exclusions: raw.toLowerCase().includes("suicide") ? ["Suicide clause applies during the first 12 months of cover."] : [],
      waiting_periods: [],
      critical_deadlines: [
        ...(raw.toLowerCase().includes("grace period") ? ["30-day grace period from premium due date."] : []),
        ...(raw.toLowerCase().includes("free-look") ? ["30-day free-look cancellation window from policy receipt."] : []),
      ],
      citations: [{ clause_title: "Parsed summary", extracted_text: raw.slice(0, 220), confidence_score: 0.9 }],
      uncertain_fields: insurer ? [] : ["Insurer name was not specified in the pasted text."],
      potential_protection_gaps: sa && sa < 10000000 ? ["Verify whether existing Sum Assured covers 10-15x annual expenses plus loans."] : [],
      suggested_questions_for_insurer: ["Does this plan include Waiver of Premium or Critical Illness acceleration?"],
      disclaimer: "Automated structural summary for educational comparison. Always verify against your original policy document.",
    });
  }

  if (path === "/quotes" && method === "POST") {
    const pid = String(body.product_id || "PRD-X4CBUF");
    const applicant = (body.applicant as { age?: number; gender?: string; smoker?: boolean }) || {};
    const sa = Number(body.sum_assured || 10000000);
    const term = Number(body.policy_term_years || 30);
    const payOpt = String(body.payment_option || "regular");
    const mode = String(body.mode || "monthly") as "annual" | "half_yearly" | "quarterly" | "monthly";
    const isUlip = pid === "PRD-Y7MK2L";
    const baseAnnual = estimateAnnualPremium(sa, Number(applicant.age || 32), String(applicant.gender || "male"), Boolean(applicant.smoker)) * (isUlip ? 2.4 : 1);
    const riders = Array.isArray(body.riders)
      ? (body.riders as { rider_id: string; sum_assured?: number }[]).map((r) => ({
          rider_id: r.rider_id,
          rider_name: r.rider_id === "RID-CI01" ? "Critical Illness Shield" : "Accidental Death Benefit",
          sum_assured: r.sum_assured || Math.round(sa * 0.5),
          annual_premium: Math.round((r.sum_assured || sa * 0.5) * 0.0012),
          instalment: Math.round(((r.sum_assured || sa * 0.5) * 0.0012) / 12),
        }))
      : [];
    const totalAnnual = baseAnnual + riders.reduce((s, r) => s + r.annual_premium, 0);
    const divisor = mode === "annual" ? 1 : mode === "half_yearly" ? 2 : mode === "quarterly" ? 4 : 12;
    const factor = mode === "annual" ? 1 : 1.04;
    const totalInst = Math.round((totalAnnual / divisor) * factor);
    const baseInst = Math.round((baseAnnual / divisor) * factor);

    return NextResponse.json({
      product_id: pid,
      product_name: isUlip ? "Saffron Smart Wealth ULIP" : "Saffron Pure Term Shield",
      product_type: isUlip ? "ULIP" : "Term Life",
      valid: true,
      issues: [],
      sum_assured: sa,
      policy_term_years: term,
      premium_paying_term_years: payOpt === "single" ? 1 : payOpt === "limited" ? Math.min(10, term) : term,
      payment_option: payOpt,
      mode,
      rate_per_1000: 1.48,
      band_factor: 1.0,
      base_annual_premium: baseAnnual,
      base_instalment: baseInst,
      riders,
      total_annual_premium: totalAnnual,
      total_instalment: totalInst,
      allowed_terms: [10, 15, 20, 25, 30, 35],
      max_sum_assured_for_applicant: 100000000,
    });
  }

  if (path === "/quotes/basket" && method === "POST") {
    const items = Array.isArray(body.items) ? (body.items as { product_id?: string; sum_assured?: number }[]) : [];
    const applicant = (body.applicant as { annual_income?: number }) || {};
    const income = Number(applicant.annual_income || 1200000);
    const totalCover = items.reduce((s, item) => s + Number(item.sum_assured || 0), 0);
    const issues: string[] = [];
    if (items.length > 5) issues.push("Select at most 5 plans in one basket.");
    if (income > 0 && totalCover > income * 35) {
      issues.push("Combined cover exceeds typical 35x annual income underwriting guidelines.");
    }
    return NextResponse.json({ valid: issues.length === 0, issues });
  }

  if (path === "/ulip/projection" && method === "POST") {
    const annualPrem = Number(body.annual_premium || 60000);
    const term = Math.min(30, Math.max(5, Number(body.policy_term_years || 20)));
    const sa = Number(body.sum_assured || annualPrem * 10);
    const buildScenario = (grossPct: number) => {
      const netPct = Math.max(1, grossPct - 1.5);
      let fv = 0;
      const years = [];
      for (let y = 1; y <= term; y++) {
        fv = (fv + annualPrem) * (1 + netPct / 100);
        years.push({
          year: y,
          premiums_paid: annualPrem * y,
          fund_value: Math.round(fv),
          death_benefit: Math.max(sa, Math.round(fv)),
        });
      }
      return {
        gross_return_pct: grossPct,
        net_return_pct: netPct,
        maturity_value: Math.round(fv),
        total_premiums: annualPrem * term,
        total_charges: Math.round(annualPrem * term * 0.08),
        years,
      };
    };

    return NextResponse.json({
      product_name: "Saffron Smart Wealth ULIP",
      fund_name: "Bluechip Equity Growth Fund",
      sum_assured: sa,
      scenarios: [buildScenario(4), buildScenario(8)],
      note: "Standard 4% and 8% gross return illustrations per IRDAI guidelines.",
    });
  }

  return null;
}
