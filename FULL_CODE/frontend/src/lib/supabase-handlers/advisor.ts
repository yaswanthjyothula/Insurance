import { NextResponse } from "next/server";
import {
  bookingPhaseAndMinutes,
  formatSlotLabel,
  parseSlotMs,
  referenceNowMs,
  sbRequest,
  type ResolvedUser,
} from "@/lib/supabase-server";
import type { DbAdvisor, DbBookingRow, DbSlot } from "@/lib/supabase-handlers/advisory";

interface DbCustomerRow {
  profile_id: string;
  advisor_id: string | null;
  full_name: string;
  data: Record<string, unknown>;
}

function estimateGap(c: DbCustomerRow) {
  const d = c.data || {};
  const income = Number(d.annual_income_inr || 1200000);
  const expenses = Number(d.monthly_expenses_inr || 50000) * 12;
  const existing = Number(d.existing_life_cover_inr || d.individual_cover_inr || 0);
  const assets = Number(d.eligible_assets_inr || d.liquid_savings_inr || 0);
  const gross = Math.round(expenses * 15);
  const netGap = Math.max(0, gross - existing - assets);
  const share = gross > 0 ? netGap / gross : 0;
  const band = netGap <= 0 ? "covered" : share <= 0.25 ? "small" : share <= 0.6 ? "moderate" : "large";
  return { income, expenses, existing, assets, gross, netGap, band };
}

function summarizeBooking(row: DbBookingRow, refMs: number, slotEndMap: Record<string, string>, msgCount = 0, lastMsg?: { text: string; at: string }) {
  const d = row.data || {};
  const slotStart = String(d.slot_start || "");
  const meta = bookingPhaseAndMinutes({ status: row.status, outcome: d.outcome as string | undefined, slot_start: slotStart }, refMs);
  return {
    booking_id: row.booking_id,
    customer_name: String(d.user_name || "Customer"),
    slot_start: slotStart,
    slot_end: String(d.slot_end || slotEndMap[String(d.slot_id || "")] || ""),
    slot_label: String(d.slot_label || formatSlotLabel(slotStart)),
    consultation_mode: String(d.consultation_mode || "video"),
    status: row.status,
    phase: meta.phase,
    outcome: (d.outcome as string) || null,
    outcome_at: (d.outcome_at as string) || null,
    starts_in_minutes: meta.starts_in_minutes,
    cancelled_by: String(d.cancelled_by || ""),
    message_count: msgCount,
    last_message_preview: lastMsg ? lastMsg.text.slice(0, 80) : null,
    last_message_at: lastMsg ? lastMsg.at : null,
    simulated: true,
  };
}

export async function handleAdvisorRoute(
  method: string,
  path: string,
  searchParams: URLSearchParams,
  body: Record<string, unknown>,
  user: ResolvedUser | null,
): Promise<NextResponse | null> {
  if (!path.startsWith("/advisor")) return null;
  if (!user || user.role !== "advisor" || !user.advisor_id) {
    return NextResponse.json({ detail: "Advisor sign-in required." }, { status: 403 });
  }
  const advisorId = user.advisor_id;

  if (method === "GET" && path === "/advisor/me") {
    const [advRes, custRes] = await Promise.all([
      sbRequest<DbAdvisor[]>(`/rest/v1/advisors?advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
      sbRequest<{ profile_id: string }[]>(`/rest/v1/customers?select=profile_id&advisor_id=eq.${encodeURIComponent(advisorId)}`),
    ]);
    const adv = advRes.data?.[0];
    if (!adv) return null;
    return NextResponse.json({
      ...adv,
      rating: Number(adv.rating),
      assigned_customers: (custRes.data || []).length,
    });
  }

  if (method === "GET" && path === "/advisor/dashboard") {
    const [advRes, custRes, slotRes, bookRes, fupRes] = await Promise.all([
      sbRequest<DbAdvisor[]>(`/rest/v1/advisors?advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
      sbRequest<DbCustomerRow[]>(`/rest/v1/customers?advisor_id=eq.${encodeURIComponent(advisorId)}`),
      sbRequest<DbSlot[]>(`/rest/v1/advisor_slots?advisor_id=eq.${encodeURIComponent(advisorId)}&order=slot_start.asc&limit=500`),
      sbRequest<DbBookingRow[]>(`/rest/v1/bookings?advisor_id=eq.${encodeURIComponent(advisorId)}&order=created_at.desc&limit=200`),
      sbRequest<{ follow_up_id: string; data: { status?: string; due_date?: string } }[]>(
        `/rest/v1/follow_ups?advisor_id=eq.${encodeURIComponent(advisorId)}`,
      ),
    ]);
    const adv = advRes.data?.[0];
    if (!adv) return null;

    const customers = custRes.data || [];
    const slots = slotRes.data || [];
    const bookings = bookRes.data || [];
    const refMs = referenceNowMs(slots);

    const bandCounts: Record<string, number> = { covered: 0, small: 0, moderate: 0, large: 0 };
    let totalGap = 0;
    for (const c of customers) {
      const g = estimateGap(c);
      bandCounts[g.band] = (bandCounts[g.band] || 0) + 1;
      totalGap += g.netGap;
    }

    const confirmed = bookings.filter((b) => b.status === "confirmed");
    const takenSlots = new Set(confirmed.map((b) => String(b.data?.slot_id || "")));
    const openSlots = slots.filter((s) => s.status === "available" && !takenSlots.has(s.slot_id) && parseSlotMs(s.slot_start) > refMs).length;

    const upcoming = confirmed
      .filter((b) => parseSlotMs(String(b.data?.slot_start || "")) > refMs)
      .sort((a, b) => String(a.data?.slot_start || "").localeCompare(String(b.data?.slot_start || "")));

    const openFollowUps = (fupRes.data || []).filter((f) => f.data?.status !== "done").length;

    const perDay: Record<string, number> = {};
    for (const b of upcoming) {
      const day = String(b.data?.slot_start || "").slice(0, 10);
      perDay[day] = (perDay[day] || 0) + 1;
    }

    const load = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(refMs + i * 86400_000);
      const iso = d.toISOString().slice(0, 10);
      const label = formatSlotLabel(`${iso}T10:00:00`).split(", ")[0];
      return { date: iso, label, count: perDay[iso] || 0 };
    });

    return NextResponse.json({
      advisor: { ...adv, rating: Number(adv.rating), assigned_customers: customers.length },
      kpis: [
        { key: "assigned_customers", label: "Assigned customers", value: customers.length, note: null },
        { key: "upcoming_consultations", label: "Upcoming consultations", value: upcoming.length, note: null },
        { key: "open_slots", label: "Open slots", value: openSlots, note: null },
        { key: "open_follow_ups", label: "Open follow-ups", value: openFollowUps, note: null },
      ],
      upcoming_appointments: upcoming.slice(0, 6).map((b) => ({
        booking_id: b.booking_id,
        customer_name: String(b.data?.user_name || "Customer"),
        slot_start: String(b.data?.slot_start || ""),
        slot_label: String(b.data?.slot_label || formatSlotLabel(String(b.data?.slot_start || ""))),
        consultation_mode: String(b.data?.consultation_mode || "video"),
        simulated: true,
      })),
      recent_activity: bookings.slice(0, 8).map((b) => ({
        kind: "booking",
        summary:
          b.status === "confirmed"
            ? `${b.data?.user_name || "Customer"} booked a ${b.data?.consultation_mode || "video"} consultation for ${b.data?.slot_label || ""}`
            : `${b.data?.user_name || "Customer"}'s consultation for ${b.data?.slot_label || ""} was cancelled`,
        at: b.created_at,
        status: b.status,
      })),
      gap_distribution: [
        { key: "covered", label: "Fully covered", count: bandCounts.covered },
        { key: "small", label: "Small gap", count: bandCounts.small },
        { key: "moderate", label: "Moderate gap", count: bandCounts.moderate },
        { key: "large", label: "Large gap", count: bandCounts.large },
      ],
      total_protection_gap_inr: Math.round(totalGap),
      appointment_load: load,
      open_slots: openSlots,
      calendar_note: "Live sync enabled with Supabase Postgres.",
    });
  }

  if (method === "GET" && path === "/advisor/customers") {
    const res = await sbRequest<DbCustomerRow[]>(`/rest/v1/customers?advisor_id=eq.${encodeURIComponent(advisorId)}&order=profile_id.asc`);
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const band = searchParams.get("band");
    const risk = searchParams.get("risk");
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const pageSize = Math.min(50, Math.max(1, Number(searchParams.get("page_size") || 10)));

    let items = (res.data || []).map((c) => {
      const d = c.data || {};
      const g = estimateGap(c);
      return {
        profile_id: c.profile_id,
        full_name: c.full_name,
        age: Number(d.age || 32),
        city: String(d.city || "Mumbai"),
        occupation: String(d.occupation || "Salaried"),
        annual_income_inr: g.income,
        risk_appetite: String(d.risk_appetite || "moderate"),
        dependents: Number(d.dependents_count || 1),
        gap_band: g.band,
        net_coverage_gap_inr: g.netGap,
      };
    });

    if (q) items = items.filter((i) => i.full_name.toLowerCase().includes(q) || i.city.toLowerCase().includes(q) || i.occupation.toLowerCase().includes(q));
    if (band) items = items.filter((i) => i.gap_band === band);
    if (risk) items = items.filter((i) => i.risk_appetite === risk);

    const total = items.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const sliced = items.slice((page - 1) * pageSize, page * pageSize);
    return NextResponse.json({ items: sliced, total, page, page_size: pageSize, pages });
  }

  const custDetailMatch = path.match(/^\/advisor\/customers\/([^/]+)$/);
  if (custDetailMatch && method === "GET") {
    const pid = decodeURIComponent(custDetailMatch[1]);
    const [custRes, advRes] = await Promise.all([
      sbRequest<DbCustomerRow[]>(`/rest/v1/customers?profile_id=eq.${encodeURIComponent(pid)}&advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
      sbRequest<DbAdvisor[]>(`/rest/v1/advisors?advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
    ]);
    const c = custRes.data?.[0];
    if (!c) return NextResponse.json({ detail: "Customer not found" }, { status: 404 });
    const d = c.data || {};
    const g = estimateGap(c);
    const advName = advRes.data?.[0]?.advisor_name || user.name;
    return NextResponse.json({
      overview: {
        profile_id: c.profile_id,
        full_name: c.full_name,
        age: Number(d.age || 32),
        gender: String(d.gender || "male"),
        city: String(d.city || "Mumbai"),
        occupation: String(d.occupation || "Salaried"),
        employment_type: String(d.employment_type || "salaried"),
        marital_status: String(d.marital_status || "married"),
        annual_income_inr: g.income,
        dependents: Number(d.dependents_count || 1),
        children: Array.isArray(d.children_ages) ? d.children_ages.length : 0,
        parents: Array.isArray(d.parent_ages) ? d.parent_ages.length : 0,
        spouse_working: Boolean(d.spouse),
        risk_appetite: String(d.risk_appetite || "moderate"),
        smoker: d.smoker_status === "smoker",
        assigned_advisor_id: advisorId,
        assigned_advisor_name: advName,
      },
      financial: {
        monthly_income_inr: Math.round(g.income / 12),
        monthly_expenses_inr: Math.round(g.expenses / 12),
        individual_cover_inr: g.existing,
        employer_group_cover_inr: 0,
        liabilities: Array.isArray(d.liabilities)
          ? (d.liabilities as Record<string, unknown>[]).map((li) => ({
              loan_type: String(li.loan_type || "loan"),
              outstanding_inr: Number(li.outstanding_inr ?? li.outstanding_principal_inr ?? 0),
              emi_inr: li.emi_inr != null ? Number(li.emi_inr) : null,
              remaining_months: li.remaining_months != null ? Number(li.remaining_months) : null,
            }))
          : [],
        liquid_savings_inr: g.assets,
        market_investments_inr: 0,
        retirement_savings_inr: 0,
        eligible_assets_inr: g.assets,
        goals: Array.isArray(d.goals)
          ? (d.goals as Record<string, unknown>[]).map((gl) => ({
              goal_type: String(gl.goal_type || "goal"),
              amount_today_inr: Number(gl.amount_today_inr ?? gl.target_amount_today_inr ?? 0),
              target_year: Number(gl.target_year || 2036),
              priority: String(gl.priority || "medium"),
              beneficiary: gl.beneficiary ? String(gl.beneficiary) : null,
            }))
          : [],
        monthly_premium_budget_inr: Number(d.monthly_premium_budget_inr || 3000),
      },
      analysis: {
        inputs: { inflation_rate: 0.06, discount_rate: 0.07, edu_inflation_rate: 0.08, retirement_age: 60, income_growth_pct: 8 },
        net_needs: {
          income_replacement_pv: g.gross,
          future_goals_pv: 0,
          outstanding_liabilities: 0,
          immediate_expenses: 0,
          total_gross_need: g.gross,
          eligible_assets_deducted: g.assets,
          existing_cover_deducted: g.existing,
          net_coverage_gap: g.netGap,
          recommended_cover: Math.max(2500000, g.netGap),
        },
        hlv: {
          hlv_gross: g.income * 15,
          earning_horizon_years: 20,
          personal_consumption_ratio: 0.3,
          wage_growth_rate: 0.08,
          discount_rate: 0.07,
          hlv_net_gap: g.netGap,
        },
        methodology: {
          method: "Net Needs & Expense Replacement",
          description: "Calculated directly from Supabase customer profile.",
          assumptions_summary: "6% inflation, 7% discount rate",
          limitations: [],
        },
        recommendation_summary: `Recommended life cover gap: ₹${Math.round(g.netGap / 100000)}L.`,
      },
      timeline: [],
    });
  }

  if (method === "GET" && path === "/advisor/appointments") {
    const scope = searchParams.get("scope") || "upcoming";
    const [bookRes, slotRes] = await Promise.all([
      sbRequest<DbBookingRow[]>(`/rest/v1/bookings?advisor_id=eq.${encodeURIComponent(advisorId)}&order=created_at.desc&limit=200`),
      sbRequest<DbSlot[]>(`/rest/v1/advisor_slots?advisor_id=eq.${encodeURIComponent(advisorId)}&limit=500`),
    ]);
    const slots = slotRes.data || [];
    const slotEndMap: Record<string, string> = {};
    for (const s of slots) slotEndMap[s.slot_id] = s.slot_end;
    const refMs = referenceNowMs(slots);
    const all = (bookRes.data || []).map((row) => summarizeBooking(row, refMs, slotEndMap));
    const filtered =
      scope === "upcoming"
        ? all.filter((b) => b.phase === "upcoming").sort((a, b) => a.slot_start.localeCompare(b.slot_start))
        : scope === "cancelled"
          ? all.filter((b) => b.status === "cancelled")
          : scope === "past"
            ? all.filter((b) => b.phase === "past" || b.phase === "completed" || b.phase === "no_show")
            : all;
    return NextResponse.json(filtered);
  }

  const apptMatch = path.match(/^\/advisor\/appointments\/([^/]+)(?:\/(.+))?$/);
  if (apptMatch) {
    const bookingId = decodeURIComponent(apptMatch[1]);
    const sub = apptMatch[2] || "";
    const [bookRes, slotRes] = await Promise.all([
      sbRequest<DbBookingRow[]>(`/rest/v1/bookings?booking_id=eq.${encodeURIComponent(bookingId)}&advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
      sbRequest<DbSlot[]>(`/rest/v1/advisor_slots?advisor_id=eq.${encodeURIComponent(advisorId)}&order=slot_start.asc&limit=500`),
    ]);
    const row = bookRes.data?.[0];
    if (!row) return NextResponse.json({ detail: "Appointment not found" }, { status: 404 });
    const slots = slotRes.data || [];
    const slotEndMap: Record<string, string> = {};
    for (const s of slots) slotEndMap[s.slot_id] = s.slot_end;
    const refMs = referenceNowMs(slots);

    const buildDetail = (r: DbBookingRow) => {
      const d = r.data || {};
      const sum = summarizeBooking(r, refMs, slotEndMap);
      return {
        ...sum,
        customer_phone: sum.consultation_mode === "phone" ? String(d.user_phone || "") : null,
        meeting_link: sum.consultation_mode === "video" ? String(d.meeting_link || "") : null,
        customer_note: (d.notes as string) || null,
        advisor_notes: String(d.advisor_notes || ""),
        outcome_note: String(d.outcome_note || ""),
        can_record_outcome: r.status === "confirmed" && sum.starts_in_minutes <= 15,
        booked_at: r.created_at,
        rescheduled: Boolean(d.rescheduled_from),
      };
    };

    if (!sub && method === "GET") return NextResponse.json(buildDetail(row));

    if (sub === "notes" && method === "PUT") {
      const updated = { ...(row.data || {}), advisor_notes: String(body.advisor_notes || "") };
      await sbRequest(`/rest/v1/bookings?booking_id=eq.${encodeURIComponent(bookingId)}`, { method: "PATCH", body: { data: updated } });
      return NextResponse.json(buildDetail({ ...row, data: updated }));
    }

    if (sub === "outcome" && method === "POST") {
      const updated = {
        ...(row.data || {}),
        outcome: String(body.outcome || "completed"),
        outcome_note: String(body.note || ""),
        outcome_at: new Date().toISOString(),
      };
      await sbRequest(`/rest/v1/bookings?booking_id=eq.${encodeURIComponent(bookingId)}`, { method: "PATCH", body: { data: updated } });
      return NextResponse.json(buildDetail({ ...row, data: updated }));
    }

    if (sub === "slots" && method === "GET") {
      const taken = await sbRequest<{ data: { slot_id?: string } }[]>("/rest/v1/bookings?select=data&status=eq.confirmed&limit=1000");
      const takenSet = new Set((taken.data || []).map((t) => t.data?.slot_id).filter(Boolean));
      return NextResponse.json(
        slots
          .filter((s) => s.status === "available" && !takenSet.has(s.slot_id) && parseSlotMs(s.slot_start) > refMs)
          .slice(0, 36)
          .map((s) => ({ slot_id: s.slot_id, start: s.slot_start, end: s.slot_end, label: formatSlotLabel(s.slot_start) })),
      );
    }

    if (sub === "reschedule" && method === "POST") {
      const nextSlotId = String(body.slot_id || "");
      const slot = slots.find((s) => s.slot_id === nextSlotId);
      const taken = await sbRequest<{ booking_id: string; data: { slot_id?: string } }[]>(
        "/rest/v1/bookings?select=booking_id,data&status=eq.confirmed&limit=1000",
      );
      const conflict = (taken.data || []).some((b) => b.booking_id !== bookingId && b.data?.slot_id === nextSlotId);
      if (!slot || slot.status !== "available" || conflict) {
        return NextResponse.json({ detail: "That slot is already booked or no longer available." }, { status: 409 });
      }
      const updated = {
        ...(row.data || {}),
        slot_id: slot.slot_id,
        slot_start: slot.slot_start,
        slot_end: slot.slot_end,
        slot_label: formatSlotLabel(slot.slot_start),
        rescheduled_from: row.data?.slot_label || "",
      };
      const patchRes = await sbRequest(`/rest/v1/bookings?booking_id=eq.${encodeURIComponent(bookingId)}`, {
        method: "PATCH",
        body: { data: updated },
      });
      if (!patchRes.ok) return NextResponse.json({ detail: "That slot is already booked. Please pick another." }, { status: 409 });
      return NextResponse.json(buildDetail({ ...row, data: updated }));
    }

    if (sub === "cancel" && method === "POST") {
      const updated = { ...(row.data || {}), status: "cancelled", cancelled_by: "advisor" };
      await sbRequest(`/rest/v1/bookings?booking_id=eq.${encodeURIComponent(bookingId)}`, {
        method: "PATCH",
        body: { status: "cancelled", data: updated },
      });
      return NextResponse.json(buildDetail({ ...row, status: "cancelled", data: updated }));
    }

    if (sub === "messages") {
      if (method === "GET") {
        const after = Number(searchParams.get("after") || 0);
        const msgs = await sbRequest<{ id: number; sender_role: string; text: string; at: string }[]>(
          `/rest/v1/messages?booking_id=eq.${encodeURIComponent(bookingId)}&id=gt.${after}&order=id.asc`,
        );
        return NextResponse.json(msgs.data || []);
      }
      if (method === "POST") {
        const text = String(body.text || "").trim();
        if (!text) return NextResponse.json({ detail: "Enter a message." }, { status: 422 });
        const res = await sbRequest<{ id: number; sender_role: string; text: string; at: string }[]>("/rest/v1/messages", {
          method: "POST",
          prefer: "return=representation",
          body: { booking_id: bookingId, sender_role: "advisor", text },
        });
        return NextResponse.json(res.data?.[0] || { id: Date.now(), sender_role: "advisor", text, at: new Date().toISOString() });
      }
    }
  }

  if (path === "/advisor/follow-ups") {
    if (method === "GET") {
      const scope = searchParams.get("scope") || "open";
      const customerFilter = (searchParams.get("customer") || "").trim();
      const res = await sbRequest<{ follow_up_id: string; data: Record<string, unknown>; created_at: string }[]>(
        `/rest/v1/follow_ups?advisor_id=eq.${encodeURIComponent(advisorId)}&order=created_at.desc`,
      );
      const todayMs = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
      let items = (res.data || []).map((r) => {
        const d = r.data || {};
        const dueStr = String(d.due_date || new Date().toISOString().slice(0, 10));
        const dueMs = Date.parse(dueStr);
        const days = Number.isFinite(dueMs) ? Math.round((dueMs - todayMs) / 86400_000) : 0;
        const st = String(d.status || "open");
        return {
          ...d,
          follow_up_id: r.follow_up_id,
          created_at: r.created_at,
          status: st,
          overdue: st !== "done" && days < 0,
          days_until_due: days,
        };
      });
      if (customerFilter) {
        items = items.filter((f) => String((f as Record<string, unknown>).profile_id || "") === customerFilter);
      }
      if (scope === "open") items = items.filter((f) => f.status !== "done");
      else if (scope === "done") items = items.filter((f) => f.status === "done");
      else if (scope === "overdue") items = items.filter((f) => f.overdue);
      return NextResponse.json(items);
    }
    if (method === "POST") {
      const fid = `FUP-${Date.now()}`;
      const record = {
        follow_up_id: fid,
        title: String(body.title || "Follow up"),
        note: String(body.note || ""),
        due_date: String(body.due_date || new Date().toISOString().slice(0, 10)),
        priority: String(body.priority || "medium"),
        status: "open",
        profile_id: body.profile_id || null,
        customer_name: body.customer_name || null,
        booking_id: body.booking_id || null,
        created_at: new Date().toISOString(),
        completed_at: null,
        overdue: false,
        days_until_due: 3,
      };
      await sbRequest("/rest/v1/follow_ups", { method: "POST", prefer: "return=minimal", body: { follow_up_id: fid, advisor_id: advisorId, data: record } });
      return NextResponse.json(record);
    }
  }

  const fupItemMatch = path.match(/^\/advisor\/follow-ups\/([^/]+)$/);
  if (fupItemMatch) {
    const fid = decodeURIComponent(fupItemMatch[1]);
    if (method === "DELETE") {
      await sbRequest(`/rest/v1/follow_ups?follow_up_id=eq.${encodeURIComponent(fid)}&advisor_id=eq.${encodeURIComponent(advisorId)}`, { method: "DELETE" });
      return NextResponse.json({ deleted: true });
    }
    if (method === "PUT" || method === "PATCH") {
      const existing = await sbRequest<{ data: Record<string, unknown> }[]>(
        `/rest/v1/follow_ups?follow_up_id=eq.${encodeURIComponent(fid)}&advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`,
      );
      const prev = existing.data?.[0]?.data || {};
      const nextStatus = String(body.status || prev.status || "open");
      const updated = { ...prev, ...body, status: nextStatus, completed_at: nextStatus === "done" ? new Date().toISOString() : null };
      await sbRequest(`/rest/v1/follow_ups?follow_up_id=eq.${encodeURIComponent(fid)}`, { method: "PATCH", body: { data: updated } });
      return NextResponse.json(updated);
    }
  }

  if (path === "/advisor/profile") {
    const [advRes, setRes, custRes] = await Promise.all([
      sbRequest<DbAdvisor[]>(`/rest/v1/advisors?advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
      sbRequest<{ data: Record<string, unknown> }[]>(`/rest/v1/advisor_settings?advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
      sbRequest<{ profile_id: string }[]>(`/rest/v1/customers?select=profile_id&advisor_id=eq.${encodeURIComponent(advisorId)}`),
    ]);
    const adv = advRes.data?.[0];
    const current = setRes.data?.[0]?.data || {};
    if (!adv) return null;
    if (method === "PUT") {
      const merged = { ...current, bio: String(body.bio || "") };
      await sbRequest("/rest/v1/advisor_settings?on_conflict=advisor_id", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: { advisor_id: advisorId, data: merged },
      });
      return NextResponse.json({ ...adv, rating: Number(adv.rating), assigned_customers: (custRes.data || []).length, bio: merged.bio });
    }
    return NextResponse.json({ ...adv, rating: Number(adv.rating), assigned_customers: (custRes.data || []).length, bio: String(current.bio || "") });
  }

  if (path === "/advisor/settings") {
    const [advRes, setRes] = await Promise.all([
      sbRequest<DbAdvisor[]>(`/rest/v1/advisors?advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
      sbRequest<{ data: Record<string, unknown> }[]>(`/rest/v1/advisor_settings?advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
    ]);
    const adv = advRes.data?.[0];
    const current = setRes.data?.[0]?.data || {};
    if (method === "GET") {
      return NextResponse.json({
        follow_up_default_days: Number(current.follow_up_default_days || 3),
        consultation_modes: (current.consultation_modes as string[]) || adv?.consultation_modes || ["video", "phone", "chat"],
        available_modes: adv?.consultation_modes || ["video", "phone", "chat"],
        password_change_supported: false,
      });
    }
    if (method === "PUT") {
      const merged = { ...current, ...body };
      await sbRequest("/rest/v1/advisor_settings?on_conflict=advisor_id", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: { advisor_id: advisorId, data: merged },
      });
      return NextResponse.json({
        follow_up_default_days: Number(merged.follow_up_default_days || 3),
        consultation_modes: (merged.consultation_modes as string[]) || adv?.consultation_modes || ["video", "phone", "chat"],
        available_modes: adv?.consultation_modes || ["video", "phone", "chat"],
        password_change_supported: false,
      });
    }
  }

  if (path === "/advisor/settings/password" && method === "POST") {
    return NextResponse.json({ detail: "Password changes are managed by the directory." }, { status: 400 });
  }

  return null;
}
