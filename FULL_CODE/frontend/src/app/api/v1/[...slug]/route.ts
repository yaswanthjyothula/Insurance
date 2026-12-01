import { NextRequest, NextResponse } from "next/server";
import { handleMockRequest } from "@/lib/mock-api";
import { isSupabaseConfigured, resolveRequestUser } from "@/lib/supabase-server";
import { handleAdvisoryRoute } from "@/lib/supabase-handlers/advisory";
import { handleAdvisorRoute } from "@/lib/supabase-handlers/advisor";
import { handleCustomerRoute } from "@/lib/supabase-handlers/customer";

async function dispatch(req: NextRequest, method: string, slug: string[]) {
  const path = "/" + slug.join("/");
  const body =
    method === "POST" || method === "PUT" || method === "PATCH"
      ? ((await req.json().catch(() => ({}))) as Record<string, unknown>)
      : {};

  if (isSupabaseConfigured()) {
    try {
      const user = await resolveRequestUser(req);
      const searchParams = req.nextUrl.searchParams;
      const hit =
        (await handleAdvisoryRoute(method, path, searchParams, body, user)) ||
        (await handleAdvisorRoute(method, path, searchParams, body, user)) ||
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
