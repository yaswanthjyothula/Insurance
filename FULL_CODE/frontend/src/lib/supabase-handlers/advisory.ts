import { NextResponse } from "next/server";
import {
  bookingPhaseAndMinutes,
  formatSlotLabel,
  parseSlotMs,
  referenceNowMs,
  sbRequest,
  type ResolvedUser,
} from "@/lib/supabase-server";

export interface DbAdvisor {
  advisor_id: string;
  advisor_name: string;
  email: string;
  languages: string[];
  specialisations: string[];
  consultation_modes: string[];
  years_experience: number;
  rating: number;
  review_count: number;
}

export interface DbSlot {
  slot_id: string;
  advisor_id: string;
  slot_start: string;
  slot_end: string;
  status: string;
}

export interface DbBookingRow {
  booking_id: string;
  advisor_id: string | null;
  user_email: string | null;
  status: string;
  created_at: string;
  data: Record<string, unknown>;
}

export async function getAvailability(modeFilter?: string | null) {
  const [advRes, slotRes, bookRes, setRes] = await Promise.all([
    sbRequest<DbAdvisor[]>("/rest/v1/advisors?select=*"),
    sbRequest<DbSlot[]>("/rest/v1/advisor_slots?select=*&order=slot_start.asc&limit=1000"),
    sbRequest<{ data: { slot_id?: string } }[]>("/rest/v1/bookings?select=data&status=eq.confirmed&limit=1000"),
    sbRequest<{ advisor_id: string; data: { bio?: string; consultation_modes?: string[] } }[]>("/rest/v1/advisor_settings?select=*"),
  ]);

  if (!advRes.ok || !advRes.data) return null;

  const takenSlotIds = new Set(
    (bookRes.data || []).map((r) => r.data?.slot_id).filter((id): id is string => Boolean(id)),
  );
  const allSlots = slotRes.data || [];
  const refMs = referenceNowMs(allSlots);

  const settingsByAdv: Record<string, { bio?: string; consultation_modes?: string[] }> = {};
  for (const row of setRes.data || []) {
    settingsByAdv[row.advisor_id] = row.data || {};
  }

  const openByAdvisor: Record<string, { slot_id: string; start: string; end: string; label: string }[]> = {};
  for (const s of allSlots) {
    if (s.status !== "available" || takenSlotIds.has(s.slot_id)) continue;
    if (parseSlotMs(s.slot_start) <= refMs) continue;
    const list = (openByAdvisor[s.advisor_id] ||= []);
    if (list.length < 36) {
      list.push({
        slot_id: s.slot_id,
        start: s.slot_start,
        end: s.slot_end,
        label: formatSlotLabel(s.slot_start),
      });
    }
  }

  const advisors = advRes.data
    .map((adv) => {
      const ov = settingsByAdv[adv.advisor_id] || {};
      const chosen = ov.consultation_modes;
      const modes = chosen && chosen.length ? adv.consultation_modes.filter((m) => chosen.includes(m)) : adv.consultation_modes;
      const effectiveModes = modes.length ? modes : adv.consultation_modes;
      if (modeFilter && !effectiveModes.includes(modeFilter)) return null;
      const slots = openByAdvisor[adv.advisor_id] || [];
      return {
        advisor_id: adv.advisor_id,
        advisor_name: adv.advisor_name,
        languages: adv.languages,
        specialisations: adv.specialisations,
        consultation_modes: effectiveModes,
        years_experience: adv.years_experience,
        rating: Number(adv.rating),
        review_count: adv.review_count,
        slots,
        has_availability: slots.length > 0,
        bio: ov.bio || "",
      };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null)
    .sort((a, b) => Number(!a.has_availability) - Number(!b.has_availability) || b.rating - a.rating);

  return {
    advisors,
    calendar_note: "Live slot availability synced with Supabase. Booked slots lock immediately across all sessions.",
  };
}

export async function handleAdvisoryRoute(
  method: string,
  path: string,
  searchParams: URLSearchParams,
  body: Record<string, unknown>,
  user: ResolvedUser | null,
): Promise<NextResponse | null> {
  if (method === "GET" && path === "/advisory/availability") {
    const avail = await getAvailability(searchParams.get("mode"));
    return avail ? NextResponse.json(avail) : null;
  }

  if (path === "/advisory/bookings" && method === "GET") {
    if (!user) return NextResponse.json({ detail: "Please sign in to view bookings." }, { status: 401 });
    const [bookRes, slotRes] = await Promise.all([
      sbRequest<DbBookingRow[]>(`/rest/v1/bookings?user_email=eq.${encodeURIComponent(user.email.toLowerCase())}&order=created_at.desc`),
      sbRequest<DbSlot[]>("/rest/v1/advisor_slots?select=slot_start&limit=200"),
    ]);
    if (!bookRes.ok) return null;
    const refMs = referenceNowMs(slotRes.data || []);
    const out = (bookRes.data || []).map((row) => {
      const d = row.data || {};
      const slotStart = String(d.slot_start || "");
      const meta = bookingPhaseAndMinutes({ status: row.status, outcome: d.outcome as string | undefined, slot_start: slotStart }, refMs);
      return { ...d, status: row.status, ...meta };
    });
    return NextResponse.json(out);
  }

  if (path === "/advisory/bookings" && method === "POST") {
    if (!user) return NextResponse.json({ detail: "Please sign in to book an advisor." }, { status: 401 });
    const advisorId = String(body.advisor_id || "");
    const slotId = String(body.slot_id || "");
    const [advRes, slotRes, existingRes] = await Promise.all([
      sbRequest<DbAdvisor[]>(`/rest/v1/advisors?advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
      sbRequest<DbSlot[]>(`/rest/v1/advisor_slots?slot_id=eq.${encodeURIComponent(slotId)}&advisor_id=eq.${encodeURIComponent(advisorId)}&limit=1`),
      sbRequest<{ booking_id: string; data: { slot_id?: string } }[]>("/rest/v1/bookings?select=booking_id,data&status=eq.confirmed&limit=1000"),
    ]);
    const advisor = advRes.data?.[0];
    const slot = slotRes.data?.[0];
    if (!advisor || !slot) {
      return NextResponse.json({ detail: "That advisor or time slot does not exist." }, { status: 404 });
    }
    const alreadyTaken = (existingRes.data || []).some((b) => b.data?.slot_id === slotId);
    if (alreadyTaken || slot.status !== "available") {
      return NextResponse.json({ detail: "That slot is already booked by another user. Please pick another time." }, { status: 409 });
    }

    const bookingId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const record = {
      booking_id: bookingId,
      advisor_id: advisor.advisor_id,
      advisor_name: advisor.advisor_name,
      slot_id: slot.slot_id,
      slot_start: slot.slot_start,
      slot_end: slot.slot_end,
      slot_label: formatSlotLabel(slot.slot_start),
      status: "confirmed",
      consultation_mode: String(body.consultation_mode || "video"),
      meeting_link: `https://meet.saffronlife.example/${bookingId.slice(0, 8)}`,
      user_name: String(body.user_name || user.name || "Customer"),
      user_email: user.email.toLowerCase(),
      user_phone: String(body.user_phone || ""),
      notes: body.notes ? String(body.notes) : null,
      assessment_id: body.assessment_id ? String(body.assessment_id) : null,
      share_summary: Boolean(body.share_summary),
      created_at: nowIso,
    };

    const insertRes = await sbRequest<{ booking_id: string }[]>("/rest/v1/bookings", {
      method: "POST",
      prefer: "return=representation",
      body: {
        booking_id: bookingId,
        advisor_id: advisor.advisor_id,
        user_email: user.email.toLowerCase(),
        status: "confirmed",
        data: record,
      },
    });

    if (!insertRes.ok) {
      // Unique partial index bookings_one_confirmed_per_slot rejects concurrent double booking with 409 / 23505
      if (insertRes.status === 409) {
        return NextResponse.json({ detail: "That slot is already booked by another user. Please pick another time." }, { status: 409 });
      }
      return NextResponse.json({ detail: "We couldn't complete the booking. Please try again." }, { status: 500 });
    }

    // Best-effort sync to crm_leads
    void sbRequest("/rest/v1/crm_leads?on_conflict=customer_key", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: {
        lead_id: `LD-${Date.now()}`,
        customer_key: user.email.toLowerCase(),
        stage: "qualified",
        owner_advisor_id: advisor.advisor_id,
        data: {
          customer_key: user.email.toLowerCase(),
          name: record.user_name,
          phone: record.user_phone,
          booking_id: bookingId,
          slot_label: record.slot_label,
          updated_at: nowIso,
        },
      },
    });

    const refMs = Date.now() + 5.5 * 3600 * 1000;
    return NextResponse.json({ ...record, ...bookingPhaseAndMinutes(record, refMs) });
  }

  const cancelMatch = path.match(/^\/advisory\/bookings\/([^/]+)\/cancel$/);
  if (cancelMatch && method === "POST") {
    if (!user) return NextResponse.json({ detail: "Please sign in." }, { status: 401 });
    const bookingId = decodeURIComponent(cancelMatch[1]);
    const existing = await sbRequest<DbBookingRow[]>(
      `/rest/v1/bookings?booking_id=eq.${encodeURIComponent(bookingId)}&user_email=eq.${encodeURIComponent(user.email.toLowerCase())}&limit=1`,
    );
    const row = existing.data?.[0];
    if (!row) return NextResponse.json({ detail: "Booking not found" }, { status: 404 });
    const updatedData = { ...(row.data || {}), status: "cancelled", cancelled_by: "customer" };
    await sbRequest(`/rest/v1/bookings?booking_id=eq.${encodeURIComponent(bookingId)}`, {
      method: "PATCH",
      body: { status: "cancelled", data: updatedData },
    });
    return NextResponse.json({ ...updatedData, phase: "cancelled" });
  }

  const msgMatch = path.match(/^\/advisory\/bookings\/([^/]+)\/messages$/);
  if (msgMatch) {
    if (!user) return NextResponse.json({ detail: "Please sign in." }, { status: 401 });
    const bookingId = decodeURIComponent(msgMatch[1]);
    const existing = await sbRequest<DbBookingRow[]>(
      `/rest/v1/bookings?booking_id=eq.${encodeURIComponent(bookingId)}&user_email=eq.${encodeURIComponent(user.email.toLowerCase())}&limit=1`,
    );
    if (!existing.data?.[0]) return NextResponse.json({ detail: "Booking not found" }, { status: 404 });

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
        body: { booking_id: bookingId, sender_role: "customer", text },
      });
      return NextResponse.json(res.data?.[0] || { id: Date.now(), sender_role: "customer", text, at: new Date().toISOString() });
    }
  }

  return null;
}
