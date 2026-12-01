import { NextRequest, NextResponse } from "next/server";
import { handleMockRequest } from "@/lib/mock-api";
import { isSupabaseConfigured, resolveRequestUser } from "@/lib/supabase-server";
import { handleAdvisoryRoute } from "@/lib/supabase-handlers/advisory";
import { handleAdvisorRoute } from "@/lib/supabase-handlers/advisor";
import { handleCustomerRoute } from "@/lib/supabase-handlers/customer";
import { handleScenariosAndTools } from "@/lib/supabase-handlers/scenarios";
import { handleAdminRoute } from "@/lib/supabase-handlers/admin";

async function parseBody(req: NextRequest, method: string): Promise<Record<string, unknown>> {
  if (method !== "POST" && method !== "PUT" && method !== "PATCH") return {};
  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const text = await req.text().catch(() => "");
    return Object.fromEntries(new URLSearchParams(text).entries());
  }
  return (await req.json().catch(() => ({}))) as Record<string, unknown>;
}

async function dispatch(req: NextRequest, method: string, slug: string[]) {
  const path = "/" + slug.join("/");
  const body = await parseBody(req, method);
  const useSupabase = isSupabaseConfigured();

  const searchParams = req.nextUrl.searchParams;
  const toolHit = await handleScenariosAndTools(method, path, body, useSupabase, searchParams);
  if (toolHit) return toolHit;

  if (useSupabase) {
    try {
      const user = await resolveRequestUser(req);
      const hit =
        (await handleAdvisoryRoute(method, path, searchParams, body, user)) ||
        (await handleAdvisorRoute(method, path, searchParams, body, user)) ||
        (await handleAdminRoute(method, path, searchParams, body, user)) ||
        (await handleCustomerRoute(method, path, body, user, req));
      if (hit) return hit;
    } catch {
      // Fall through to safe local mock response
    }
  }

  const res = handleMockRequest(path, {
    method,
    body: method === "POST" || method === "PUT" ? JSON.stringify(body) : undefined,
  });
  if (res !== null) return NextResponse.json(res);
  return NextResponse.json({ detail: "Not found" }, { status: 404 });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  return dispatch(req, "GET", (await params).slug);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  return dispatch(req, "POST", (await params).slug);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  return dispatch(req, "PUT", (await params).slug);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  return dispatch(req, "PATCH", (await params).slug);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  return dispatch(req, "DELETE", (await params).slug);
}
