import { NextResponse } from "next/server";

export const ok = (data: unknown = { ok: true }) => NextResponse.json(data);
export const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export function errMsg(e: unknown): string {
  const m = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  return m.slice(0, 300);
}

export function parseId(v: string): number | null {
  return /^\d{1,9}$/.test(v) ? Number(v) : null;
}

export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}
