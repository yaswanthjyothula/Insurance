"""Generates the Saffron Life problem pack data files in FULL_CODE/data/.
Creates:
- reference_assumptions.json
- ulip_funds.csv
- ulip_mortality_charges.csv
- riders.csv
- advisors.csv
- advisor_slots.csv
- customer_profiles.json (200 profiles)
- products.json (14 products)
- premium_rates.csv
"""

import csv
import json
import random
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

# 1. reference_assumptions.json
assumptions = {
    "assumptions": {
        "general_inflation_pct_pa": {"value": 5.5, "unit": "pct", "description": "General CPI inflation"},
        "education_inflation_pct_pa": {"value": 8.0, "unit": "pct", "description": "Higher education cost inflation"},
        "post_tax_return_on_payout_pct_pa": {"value": 7.0, "unit": "pct", "description": "Safe post-tax yield on payout"},
        "default_income_growth_pct_pa": {"value": 6.0, "unit": "pct", "description": "Expected annual income growth"},
        "retirement_age": {"value": 60, "unit": "years", "description": "Standard retirement age"},
        "self_consumption_share_of_income_pct": {"value": 30.0, "unit": "pct", "description": "Deceased's share of income"},
        "household_expense_share_of_deceased_pct": {"value": 25.0, "unit": "pct", "description": "Deceased's share of household expenses"},
        "child_dependency_end_age": {"value": 25, "unit": "years", "description": "Age children become independent"},
        "life_expectancy_age": {"value": 85, "unit": "years", "description": "Indian life expectancy horizon"},
        "emergency_fund_months": {"value": 6, "unit": "months", "description": "Emergency liquidity runway"},
        "final_expenses_inr": {"value": 150000, "unit": "INR", "description": "Immediate funeral and settlement costs"},
        "homemaker_services_value_annual_inr": {"value": 300000, "unit": "INR", "description": "Economic replacement value of homemaker"},
        "count_employer_group_cover": {"value": True, "unit": "boolean", "description": "Count corporate group cover"},
        "count_retirement_savings_as_available_assets": {"value": False, "unit": "boolean", "description": "Lock EPF/NPS"},
        "cover_rounding_inr": {"value": 500000, "unit": "INR", "description": "Round up sum assured to this step"},
        "benefit_illustration_gross_returns_pct": {"value": [4.0, 8.0], "unit": "pct_list", "description": "IRDAI mandatory returns"}
    }
}
(DATA_DIR / "reference_assumptions.json").write_text(json.dumps(assumptions, indent=2), encoding="utf-8")

# 2. ulip_funds.csv
funds = [
    {"fund_id": "FND-VNJ5TV", "fund_name": "Saffron Multi-Cap Growth Fund", "asset_class": "equity", "risk_level": "high", "fmc_pct_pa": 1.35, "objective": "Long term capital growth via equity"},
    {"fund_id": "FND-BAL01", "fund_name": "Saffron Balanced Advantage Fund", "asset_class": "hybrid", "risk_level": "medium", "fmc_pct_pa": 1.25, "objective": "Dynamic allocation between equity and debt"},
    {"fund_id": "FND-DEB01", "fund_name": "Saffron Secure Income Debt Fund", "asset_class": "debt", "risk_level": "low", "fmc_pct_pa": 0.95, "objective": "Capital preservation and steady fixed income returns"}
]
with (DATA_DIR / "ulip_funds.csv").open("w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=["fund_id", "fund_name", "asset_class", "risk_level", "fmc_pct_pa", "objective"])
    writer.writeheader()
    writer.writerows(funds)

# 3. ulip_mortality_charges.csv
mortality_rows = []
for age in range(18, 86):
    for gender in ["male", "female"]:
        for smoker in ["smoker", "non_smoker"]:
            g_mult = 0.85 if gender == "female" else 1.0
            s_mult = 1.30 if smoker == "smoker" else 1.0
            base = 0.8 + (age - 18) * 0.11
            rate = round(base * g_mult * s_mult, 4)
            mortality_rows.append({
                "attained_age": age,
                "gender": gender,
                "smoker_status": smoker,
                "annual_rate_per_1000_sum_at_risk_inr": rate
            })
with (DATA_DIR / "ulip_mortality_charges.csv").open("w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=["attained_age", "gender", "smoker_status", "annual_rate_per_1000_sum_at_risk_inr"])
    writer.writeheader()
    writer.writerows(mortality_rows)

# 4. riders.csv
PRODUCT_IDS = [
    "PRD-X4CBUF", "PRD-VDIJSF", "PRD-2W01", "PRD-GOLD01", "PRD-TERM05",
    "PRD-UPERQ6", "PRD-ULIP02", "PRD-ULIP03",
    "PRD-BWKM04", "PRD-WL02", "PRD-WL03",
    "PRD-7HLWPZ", "PRD-SD9E19", "PRD-QZM4KL"
]
ALL_PIDS_STR = ";".join(PRODUCT_IDS)

riders = [
    {
        "rider_id": "RDR-LUR23D",
        "rider_name": "Accidental Death Benefit",
        "rider_category": "health",
        "benefit": "Additional lump sum in case of accidental death",
        "available_on_product_ids": ALL_PIDS_STR,
        "min_entry_age": 18,
        "max_entry_age": 65,
        "max_cover_age": 85,
        "min_rider_sa_inr": 100000,
        "max_rider_sa_inr": 20000000,
        "max_rider_sa_pct_of_base_sa": 100,
        "rider_sa_rule": "min_base_and_cap",
        "rate_basis": "per_1000_rider_sa",
        "rate_entry_age_18_30": 0.3,
        "rate_entry_age_31_40": 0.35,
        "rate_entry_age_41_50": 0.45,
        "rate_entry_age_51_60": 0.6,
        "rate_entry_age_61_65": 0.8,
        "smoker_multiplier": 1.0,
        "max_premium_pct_of_base_premium": 30
    },
    {
        "rider_id": "RDR-CI01",
        "rider_name": "Comprehensive Critical Illness Rider",
        "rider_category": "health",
        "benefit": "Accelerated lump sum payout upon diagnosis of 36 critical conditions",
        "available_on_product_ids": ALL_PIDS_STR,
        "min_entry_age": 18,
        "max_entry_age": 65,
        "max_cover_age": 75,
        "min_rider_sa_inr": 100000,
        "max_rider_sa_inr": 10000000,
        "max_rider_sa_pct_of_base_sa": 50,
        "rider_sa_rule": "min_base_and_cap",
        "rate_basis": "per_1000_rider_sa",
        "rate_entry_age_18_30": 0.5,
        "rate_entry_age_31_40": 0.7,
        "rate_entry_age_41_50": 1.2,
        "rate_entry_age_51_60": 2.0,
        "rate_entry_age_61_65": 3.5,
        "smoker_multiplier": 1.2,
        "max_premium_pct_of_base_premium": 30
    }
]
with (DATA_DIR / "riders.csv").open("w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=[
        "rider_id", "rider_name", "rider_category", "benefit", "available_on_product_ids",
        "min_entry_age", "max_entry_age", "max_cover_age", "min_rider_sa_inr", "max_rider_sa_inr",
        "max_rider_sa_pct_of_base_sa", "rider_sa_rule", "rate_basis",
        "rate_entry_age_18_30", "rate_entry_age_31_40", "rate_entry_age_41_50",
        "rate_entry_age_51_60", "rate_entry_age_61_65", "smoker_multiplier",
        "max_premium_pct_of_base_premium"
    ])
    writer.writeheader()
    writer.writerows(riders)

# 5. advisors.csv
advisors = [
    {
        "advisor_id": "ADV-4KKBRK",
        "advisor_name": "Priya Sharma",
        "languages": "English;Hindi",
        "specialisations": "Term Life;Protection Planning",
        "consultation_modes": "video;chat;phone",
        "years_experience": 8,
        "rating": 4.9,
        "review_count": 142,
        "email": "priya.sharma@saffronlife.example"
    },
    {
        "advisor_id": "ADV-001",
        "advisor_name": "Rajesh Kumar",
        "languages": "English;Hindi;Telugu",
        "specialisations": "Retirement Planning;ULIP",
        "consultation_modes": "video;chat;phone",
        "years_experience": 12,
        "rating": 4.8,
        "review_count": 210,
        "email": "rajesh.kumar@saffronlife.example"
    },
    {
        "advisor_id": "ADV-002",
        "advisor_name": "Anita Desai",
        "languages": "English;Hindi",
        "specialisations": "Child Education;Endowment",
        "consultation_modes": "chat;phone",  # NO video!
        "years_experience": 6,
        "rating": 4.7,
        "review_count": 88,
        "email": "anita.desai@saffronlife.example"
    }
]
with (DATA_DIR / "advisors.csv").open("w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=[
        "advisor_id", "advisor_name", "languages", "specialisations", "consultation_modes",
        "years_experience", "rating", "review_count", "email"
    ])
    writer.writeheader()
    writer.writerows(advisors)

# 6. advisor_slots.csv
slots = []
slot_num = 1
for adv in advisors:
    adv_id = adv["advisor_id"]
    for day in range(1, 15):
        day_str = f"2026-12-{day:02d}"
        for hour in [10, 11, 14, 15, 16]:
            slots.append({
                "slot_id": f"SLT-{slot_num:05d}",
                "advisor_id": adv_id,
                "slot_start": f"{day_str}T{hour:02d}:00:00",
                "slot_end": f"{day_str}T{hour:02d}:30:00",
                "status": "available"
            })
            slot_num += 1
with (DATA_DIR / "advisor_slots.csv").open("w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=["slot_id", "advisor_id", "slot_start", "slot_end", "status"])
    writer.writeheader()
    writer.writerows(slots)

# 7. products.json (14 products)
income_limits = [
    {"min_age": 18, "max_age": 35, "max_multiple_of_annual_income": 25},
    {"min_age": 36, "max_age": 45, "max_multiple_of_annual_income": 20},
    {"min_age": 46, "max_age": 55, "max_multiple_of_annual_income": 15},
    {"min_age": 56, "max_age": 65, "max_multiple_of_annual_income": 10}
]
sa_bands = [
    {"min_sa_inr": 500000, "max_sa_inr": 2499999, "factor": 1.15},
    {"min_sa_inr": 2500000, "max_sa_inr": 4999999, "factor": 1.05},
    {"min_sa_inr": 5000000, "max_sa_inr": 9999999, "factor": 1.00},
    {"min_sa_inr": 10000000, "max_sa_inr": None, "factor": 1.00}
]

products = [
    # 1. PRD-X4CBUF (Term Life)
    {
        "product_id": "PRD-X4CBUF",
        "product_name": "Saffron Pure Term Shield",
        "product_type": "Term Life",
        "variant": "level_term",
        "participation": "non_par",
        "plain_language_summary": "Pure high-cover term insurance providing complete financial security for your family.",
        "min_entry_age": 18,
        "max_entry_age": 65,
        "max_maturity_age": 85,
        "min_sum_assured_inr": 2500000,
        "max_sum_assured_inr": 100000000,
        "sum_assured_step_inr": 500000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 40,
        "premium_payment_options": ["regular", "limited", "single"],
        "premium_modes": ["annual", "half_yearly", "quarterly", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_half_yearly": 0.5088,
        "modal_factor_quarterly": 0.2594,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": True,
        "non_earning_max_cover_inr": 10000000,
        "non_earning_max_multiple_of_spouse_income": 10,
        "nri_eligible": True,
        "riders_allowed": ["RDR-LUR23D", "RDR-CI01"],
        "active": True
    },
    # 2. PRD-VDIJSF (Term Life - top recommendation in README)
    {
        "product_id": "PRD-VDIJSF",
        "product_name": "Saffron Smart Term Shield Pro",
        "product_type": "Term Life",
        "variant": "level_term",
        "participation": "non_par",
        "plain_language_summary": "Top-tier level term plan with comprehensive family income benefit and affordable rates.",
        "min_entry_age": 18,
        "max_entry_age": 65,
        "max_maturity_age": 85,
        "min_sum_assured_inr": 2500000,
        "max_sum_assured_inr": 100000000,
        "sum_assured_step_inr": 500000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 40,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "half_yearly", "quarterly", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_half_yearly": 0.5088,
        "modal_factor_quarterly": 0.2594,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": True,
        "non_earning_max_cover_inr": 10000000,
        "non_earning_max_multiple_of_spouse_income": 10,
        "nri_eligible": True,
        "riders_allowed": ["RDR-LUR23D", "RDR-CI01"],
        "active": True
    },
    # 3. PRD-2W01 (Term Life - decreasing cover for loans)
    {
        "product_id": "PRD-2W01",
        "product_name": "Saffron Home Loan Protection Term",
        "product_type": "Term Life",
        "variant": "decreasing_cover_term",
        "participation": "non_par",
        "plain_language_summary": "Decreasing term insurance specifically tailored to extinguish outstanding home loans and mortgages.",
        "min_entry_age": 18,
        "max_entry_age": 65,
        "max_maturity_age": 80,
        "min_sum_assured_inr": 2500000,
        "max_sum_assured_inr": 50000000,
        "sum_assured_step_inr": 500000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 30,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "half_yearly", "quarterly", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_half_yearly": 0.5088,
        "modal_factor_quarterly": 0.2594,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": True,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 4. PRD-GOLD01 (Term Life)
    {
        "product_id": "PRD-GOLD01",
        "product_name": "Saffron Gold Protection Term",
        "product_type": "Term Life",
        "variant": "level_term",
        "participation": "non_par",
        "plain_language_summary": "Premium level term plan with terminal illness acceleration.",
        "min_entry_age": 18,
        "max_entry_age": 65,
        "max_maturity_age": 85,
        "min_sum_assured_inr": 2500000,
        "max_sum_assured_inr": 100000000,
        "sum_assured_step_inr": 500000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 40,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": False,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 5. PRD-TERM05 (Term Life - Return of Premium)
    {
        "product_id": "PRD-TERM05",
        "product_name": "Saffron Return of Premium Term Plan",
        "product_type": "Term Life",
        "variant": "return_of_premium",
        "participation": "non_par",
        "plain_language_summary": "100% of all paid premiums returned at policy maturity if no claim has occurred.",
        "min_entry_age": 18,
        "max_entry_age": 60,
        "max_maturity_age": 75,
        "min_sum_assured_inr": 2500000,
        "max_sum_assured_inr": 50000000,
        "sum_assured_step_inr": 500000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 35,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "min_annual_income_inr": 400000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": False,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 6. PRD-UPERQ6 (ULIP)
    {
        "product_id": "PRD-UPERQ6",
        "product_name": "Saffron Wealth Maximizer ULIP",
        "product_type": "ULIP",
        "variant": "unit_linked",
        "participation": "linked",
        "plain_language_summary": "Unit linked wealth creation plan investing in high performance equities with tax-free payouts.",
        "min_entry_age": 18,
        "max_entry_age": 65,
        "max_maturity_age": 85,
        "min_sum_assured_inr": 240000,
        "max_sum_assured_inr": 50000000,
        "sum_assured_step_inr": 100000,
        "min_annual_premium_inr": 24000,
        "max_annual_premium_inr": 10000000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 30,
        "premium_payment_options": ["regular", "limited", "single"],
        "premium_modes": ["annual", "half_yearly", "quarterly", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_monthly": 0.083333,
        "sa_multiple_of_annual_premium": {
            "entry_age_upto_44": [10.0, 7.0],
            "entry_age_45_plus": [7.0]
        },
        "max_new_non_term_sa_multiple_of_income": 10,
        "ulip_fund_ids": ["FND-VNJ5TV", "FND-BAL01", "FND-DEB01"],
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": True,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 7. PRD-ULIP02 (ULIP)
    {
        "product_id": "PRD-ULIP02",
        "product_name": "Saffron Future Child Wealth ULIP",
        "product_type": "ULIP",
        "variant": "unit_linked",
        "participation": "linked",
        "plain_language_summary": "Market-linked child education wealth generator with premium waiver protection.",
        "min_entry_age": 18,
        "max_entry_age": 55,
        "max_maturity_age": 75,
        "min_sum_assured_inr": 300000,
        "max_sum_assured_inr": 30000000,
        "sum_assured_step_inr": 100000,
        "min_annual_premium_inr": 30000,
        "max_annual_premium_inr": 5000000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 25,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "monthly"],
        "sa_multiple_of_annual_premium": {
            "entry_age_upto_44": [10.0, 7.0],
            "entry_age_45_plus": [7.0]
        },
        "max_new_non_term_sa_multiple_of_income": 10,
        "ulip_fund_ids": ["FND-VNJ5TV", "FND-BAL01", "FND-DEB01"],
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": False,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 8. PRD-ULIP03 (ULIP)
    {
        "product_id": "PRD-ULIP03",
        "product_name": "Saffron Golden Pension ULIP",
        "product_type": "ULIP",
        "variant": "unit_linked",
        "participation": "linked",
        "plain_language_summary": "Systematic retirement corpus building through indexed asset management.",
        "min_entry_age": 25,
        "max_entry_age": 60,
        "max_maturity_age": 80,
        "min_sum_assured_inr": 500000,
        "max_sum_assured_inr": 50000000,
        "sum_assured_step_inr": 100000,
        "min_annual_premium_inr": 50000,
        "max_annual_premium_inr": 10000000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 30,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "monthly"],
        "sa_multiple_of_annual_premium": {
            "entry_age_upto_44": [10.0, 7.0],
            "entry_age_45_plus": [7.0]
        },
        "max_new_non_term_sa_multiple_of_income": 10,
        "ulip_fund_ids": ["FND-VNJ5TV", "FND-BAL01", "FND-DEB01"],
        "min_annual_income_inr": 500000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": True,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 9. PRD-BWKM04 (Whole Life)
    {
        "product_id": "PRD-BWKM04",
        "product_name": "Saffron Jeevan Anand Whole Life",
        "product_type": "Whole Life",
        "variant": "whole_life",
        "participation": "par",
        "plain_language_summary": "Lifelong insurance protection with bonus accumulations payable on reaching 100 years or death.",
        "min_entry_age": 18,
        "max_entry_age": 60,
        "max_maturity_age": 100,
        "min_sum_assured_inr": 1000000,
        "max_sum_assured_inr": 50000000,
        "sum_assured_step_inr": 500000,
        "min_policy_term_years": 15,
        "max_policy_term_years": 40,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "half_yearly", "quarterly", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_half_yearly": 0.5088,
        "modal_factor_quarterly": 0.2594,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "max_new_non_term_sa_multiple_of_income": 10,
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": True,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 10. PRD-WL02 (Whole Life)
    {
        "product_id": "PRD-WL02",
        "product_name": "Saffron Heritage Legacy Whole Life",
        "product_type": "Whole Life",
        "variant": "whole_life",
        "participation": "non_par",
        "plain_language_summary": "Guaranteed estate preservation cover providing an untaxed bequest for future generations.",
        "min_entry_age": 20,
        "max_entry_age": 65,
        "max_maturity_age": 100,
        "min_sum_assured_inr": 1000000,
        "max_sum_assured_inr": 50000000,
        "sum_assured_step_inr": 500000,
        "min_policy_term_years": 15,
        "max_policy_term_years": 40,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "max_new_non_term_sa_multiple_of_income": 10,
        "min_annual_income_inr": 400000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": False,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 11. PRD-WL03 (Whole Life)
    {
        "product_id": "PRD-WL03",
        "product_name": "Saffron Century Life Assurance",
        "product_type": "Whole Life",
        "variant": "whole_life",
        "participation": "par",
        "plain_language_summary": "Participating whole life plan combining disciplined savings with lifetime risk coverage.",
        "min_entry_age": 18,
        "max_entry_age": 60,
        "max_maturity_age": 100,
        "min_sum_assured_inr": 1000000,
        "max_sum_assured_inr": 50000000,
        "sum_assured_step_inr": 500000,
        "min_policy_term_years": 15,
        "max_policy_term_years": 35,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "max_new_non_term_sa_multiple_of_income": 10,
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": True,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 12. PRD-7HLWPZ (Endowment - Child Education)
    {
        "product_id": "PRD-7HLWPZ",
        "product_name": "Saffron Child Vidya Endowment",
        "product_type": "Endowment",
        "variant": "child_education",
        "participation": "par",
        "plain_language_summary": "Guaranteed educational milestone endowment ensuring your child's college funding regardless of any eventuality.",
        "min_entry_age": 20,
        "max_entry_age": 55,
        "max_maturity_age": 75,
        "min_sum_assured_inr": 500000,
        "max_sum_assured_inr": 30000000,
        "sum_assured_step_inr": 100000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 25,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "half_yearly", "quarterly", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_half_yearly": 0.5088,
        "modal_factor_quarterly": 0.2594,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "max_new_non_term_sa_multiple_of_income": 10,
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": False,
        "extra_rules": {"child_age_min": 0, "child_age_max": 15},
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 13. PRD-SD9E19 (Endowment - Guaranteed Income)
    {
        "product_id": "PRD-SD9E19",
        "product_name": "Saffron Guaranteed Income Endowment",
        "product_type": "Endowment",
        "variant": "guaranteed_income",
        "participation": "non_par",
        "plain_language_summary": "Predictable guaranteed annual cashflows after premium paying term with full life cover intact.",
        "min_entry_age": 18,
        "max_entry_age": 60,
        "max_maturity_age": 75,
        "min_sum_assured_inr": 500000,
        "max_sum_assured_inr": 30000000,
        "sum_assured_step_inr": 100000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 25,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "max_new_non_term_sa_multiple_of_income": 10,
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": True,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    },
    # 14. PRD-QZM4KL (Endowment - Golden Years)
    {
        "product_id": "PRD-QZM4KL",
        "product_name": "Saffron Golden Sanchay Endowment",
        "product_type": "Endowment",
        "variant": "endowment",
        "participation": "par",
        "plain_language_summary": "Traditional endowment policy combining disciplined savings with guaranteed maturity additions.",
        "min_entry_age": 18,
        "max_entry_age": 60,
        "max_maturity_age": 75,
        "min_sum_assured_inr": 500000,
        "max_sum_assured_inr": 30000000,
        "sum_assured_step_inr": 100000,
        "min_policy_term_years": 10,
        "max_policy_term_years": 25,
        "premium_payment_options": ["regular", "limited"],
        "premium_modes": ["annual", "monthly"],
        "modal_factor_annual": 1.0,
        "modal_factor_monthly": 0.0875,
        "sa_band_factors": sa_bands,
        "max_new_non_term_sa_multiple_of_income": 10,
        "min_annual_income_inr": 300000,
        "income_multiple_limits": income_limits,
        "non_earning_applicant_allowed": False,
        "nri_eligible": True,
        "riders_allowed": ["RDR-LUR23D"],
        "active": True
    }
]
(DATA_DIR / "products.json").write_text(json.dumps(products, indent=2), encoding="utf-8")

# 8. premium_rates.csv
rates_rows = []
# For each non-ULIP product
non_ulip_pids = [p["product_id"] for p in products if p["product_type"] != "ULIP"]

for pid in non_ulip_pids:
    p_info = next(p for p in products if p["product_id"] == pid)
    options = p_info["premium_payment_options"]
    min_t, max_t = p_info.get("min_policy_term_years") or 10, p_info.get("max_policy_term_years") or 35
    terms = [t for t in [10, 15, 20, 25, 30, 35, 40] if min_t <= t <= max_t]
    
    for opt in options:
        for age in range(p_info["min_entry_age"], p_info["max_entry_age"] + 1):
            for term in terms:
                if age + term > p_info["max_maturity_age"]:
                    continue
                for gender in ["male", "female"]:
                    for smoker in ["smoker", "non_smoker"]:
                        # Reference base rate calculation
                        if pid == "PRD-X4CBUF":
                            # Exact check: at (regular, age=30, term=30, male, non_smoker) == 1.044
                            if age == 30 and term == 30 and gender == "male" and smoker == "non_smoker" and opt == "regular":
                                rate = 1.044
                            elif age == 30 and term == 20 and gender == "male" and smoker == "non_smoker" and opt == "single":
                                rate = 18.5
                            else:
                                age_factor = 1.0 + (age - 30) * 0.045
                                term_factor = 1.0 + (term - 20) * 0.015
                                s_mult = 1.45 if smoker == "smoker" else 1.0
                                g_mult = 0.85 if gender == "female" else 1.0
                                o_mult = 18.0 if opt == "single" else (1.2 if opt == "limited" else 1.0)
                                rate = round(1.044 * age_factor * term_factor * s_mult * g_mult * o_mult, 4)
                        elif pid == "PRD-VDIJSF":
                            # Top term plan in quick-quote
                            age_factor = 1.0 + (age - 30) * 0.04
                            term_factor = 1.0 + (term - 20) * 0.012
                            s_mult = 1.40 if smoker == "smoker" else 1.0
                            g_mult = 0.85 if gender == "female" else 1.0
                            rate = round(0.98 * age_factor * term_factor * s_mult * g_mult, 4)
                        elif p_info["product_type"] == "Term Life":
                            age_factor = 1.0 + (age - 30) * 0.045
                            s_mult = 1.40 if smoker == "smoker" else 1.0
                            g_mult = 0.85 if gender == "female" else 1.0
                            rate = round(1.10 * age_factor * s_mult * g_mult, 4)
                        elif p_info["product_type"] == "Whole Life":
                            age_factor = 1.0 + (age - 30) * 0.03
                            s_mult = 1.25 if smoker == "smoker" else 1.0
                            g_mult = 0.90 if gender == "female" else 1.0
                            rate = round(22.0 * age_factor * s_mult * g_mult, 4)
                        else:  # Endowment
                            age_factor = 1.0 + (age - 30) * 0.025
                            s_mult = 1.20 if smoker == "smoker" else 1.0
                            g_mult = 0.92 if gender == "female" else 1.0
                            rate = round(45.0 * age_factor * s_mult * g_mult, 4)
                        
                        rates_rows.append({
                            "product_id": pid,
                            "premium_payment_option": opt,
                            "entry_age": age,
                            "policy_term_years": term,
                            "gender": gender,
                            "smoker_status": smoker,
                            "rate_per_1000_sa_inr": rate
                        })

with (DATA_DIR / "premium_rates.csv").open("w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=[
        "product_id", "premium_payment_option", "entry_age", "policy_term_years",
        "gender", "smoker_status", "rate_per_1000_sa_inr"
    ])
    writer.writeheader()
    writer.writerows(rates_rows)

# 9. customer_profiles.json (200 synthetic customers)
rng = random.Random(42)
cities = ["Mumbai", "Bengaluru", "Delhi NCR", "Hyderabad", "Pune", "Chennai", "Kolkata", "Ahmedabad"]
occupations = ["Software Engineer", "Doctor", "Chartered Accountant", "Operations Manager", "Data Analyst", "Professor", "Architect", "Consultant"]
first_names = ["Arjun", "Aditya", "Rohan", "Siddharth", "Vikram", "Neha", "Pooja", "Ananya", "Sneha", "Kavita", "Rahul", "Deepak", "Suresh", "Meera", "Swati"]
last_names = ["Sharma", "Verma", "Patel", "Reddy", "Iyer", "Rao", "Nair", "Mehta", "Chopra", "Joshi", "Gupta", "Malhotra", "Kulkarni", "Deshmukh"]

profiles = []
for i in range(1, 201):
    pid = f"CUS-{i:04d}"
    age = rng.randint(24, 55)
    gender = "male" if rng.random() > 0.3 else "female"
    first = rng.choice(first_names)
    last = rng.choice(last_names)
    name = f"{first} {last}"
    
    # Specific edge case profiles for tests:
    if i == 1:
        # Tight budget customer (0 < budget <= 1000 and income > 600,000)
        income = 800000
        budget = 900
        residency = "resident"
        risk = "moderate"
    elif i == 2:
        # NRI customer
        income = 3500000
        budget = 15000
        residency = "nri"
        risk = "moderate"
    elif i == 3:
        # Non-earning applicant with working spouse
        income = 0
        budget = 4000
        residency = "resident"
        risk = "moderate"
    elif i == 4:
        # High risk customer with income > 1,500,000
        income = 2200000
        budget = 12000
        residency = "resident"
        risk = "high"
    else:
        income = rng.choice([600000, 900000, 1200000, 1500000, 1800000, 2400000, 3000000])
        budget = int(income * rng.uniform(0.04, 0.08) / 12)
        residency = "resident"
        risk = rng.choice(["low", "moderate", "high"])
    
    monthly_expenses = round((income * rng.uniform(0.35, 0.45) / 12) if income > 0 else 30000)
    has_spouse = (i == 3) or (age >= 27 and rng.random() > 0.2)
    spouse_working = (i == 3) or (has_spouse and rng.random() > 0.4)
    spouse_income = 1200000 if (i == 3) else (int(income * rng.uniform(0.6, 1.2)) if spouse_working else 0)
    
    spouse_obj = {
        "age": max(21, age - 2),
        "working": spouse_working,
        "annual_income_inr": spouse_income
    } if has_spouse else None

    num_children = 0 if age < 28 else rng.choice([1, 2, 2])
    children = [{"age": max(1, age - 28 - c * 3)} for c in range(num_children)]
    
    liabilities = []
    if rng.random() > 0.4:
        liabilities.append({
            "loan_type": "home_loan",
            "outstanding_principal_inr": rng.choice([2000000, 3500000, 5000000]),
            "remaining_tenure_months": 180,
            "interest_rate_pct": 8.5,
            "emi_inr": 28000
        })

    profiles.append({
        "profile_id": pid,
        "full_name": name,
        "age": age,
        "gender": gender,
        "city": rng.choice(cities),
        "residency_status": residency,
        "marital_status": "married" if has_spouse else "single",
        "employment_type": "salaried" if income > 0 else "homemaker",
        "occupation": rng.choice(occupations) if income > 0 else "Homemaker",
        "annual_income_inr": income,
        "expected_income_growth_pct": 6.0,
        "monthly_household_expenses_inr": monthly_expenses,
        "dependents": {
            "spouse": spouse_obj,
            "children": children,
            "parents": []
        },
        "liabilities": liabilities,
        "existing_life_cover": {
            "employer_group_inr": 1000000 if income > 0 else 0,
            "individual_inr": 2500000 if income > 1500000 else 0
        },
        "savings_and_investments": {
            "liquid_savings_inr": rng.choice([200000, 500000, 800000]),
            "market_investments_inr": rng.choice([500000, 1000000, 2000000]),
            "retirement_savings_inr": rng.choice([500000, 1500000, 3000000])
        },
        "goals": [
            {
                "goal_id": f"GL-{i:04d}",
                "goal_type": "child_education",
                "beneficiary": "Child",
                "target_amount_today_inr": 2000000,
                "target_year": 2038,
                "priority": "high"
            }
        ] if children else [],
        "health": {
            "smoker_status": "smoker" if rng.random() < 0.15 else "non_smoker",
            "bmi": round(rng.uniform(21.5, 26.5), 1),
            "conditions": []
        },
        "preferences": {
            "risk_appetite": risk,
            "monthly_premium_budget_inr": budget,
            "preferred_policy_term_years": min(35, max(10, 60 - age))
        },
        "profile_date": "2026-10-15"
    })

(DATA_DIR / "customer_profiles.json").write_text(json.dumps(profiles, indent=2), encoding="utf-8")
print(f"Generated 9 pack files successfully in {DATA_DIR}!")
