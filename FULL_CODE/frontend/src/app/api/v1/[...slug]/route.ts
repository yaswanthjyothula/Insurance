import { NextRequest, NextResponse } from "next/server";
import { handleMockRequest } from "@/lib/mock-api";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = "/" + slug.join("/");
  const res = handleMockRequest(path, { method: "GET" });
  if (res !== null) return NextResponse.json(res);
  return NextResponse.json({ detail: "Not found" }, { status: 404 });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = "/" + slug.join("/");
  const body = await req.json().catch(() => ({}));
  const res = handleMockRequest(path, { method: "POST", body: JSON.stringify(body) });
  if (res !== null) return NextResponse.json(res);
  return NextResponse.json({ detail: "Not found" }, { status: 404 });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = "/" + slug.join("/");
  const body = await req.json().catch(() => ({}));
  const res = handleMockRequest(path, { method: "PUT", body: JSON.stringify(body) });
  if (res !== null) return NextResponse.json(res);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = "/" + slug.join("/");
  const res = handleMockRequest(path, { method: "DELETE" });
  if (res !== null) return NextResponse.json(res);
  return NextResponse.json({ ok: true });
}
