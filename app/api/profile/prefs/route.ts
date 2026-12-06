import { getProfile, kvSet, savePrefs, type Prefs } from "@/lib/db";
import { bad, ok } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const list = (v: unknown) =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [])
    .map((x) => String(x).trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 20);

export async function PUT(req: Request) {
  if (!(await getProfile())) return bad("Upload your CV first");
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return bad("Bad body");
  const sal = Number(b.min_salary);
  const prefs: Prefs = {
    roles: list(b.roles),
    locations: list(b.locations),
    keywords: list(b.keywords),
    exclude: list(b.exclude),
    min_salary: b.min_salary === "" || b.min_salary == null || !Number.isFinite(sal) ? null : sal,
  };
  if (!prefs.roles.length) return bad("Add at least one role");
  await savePrefs(prefs);
  if (typeof b.paused === "boolean") await kvSet("paused", b.paused ? "1" : "0");
  return ok({ prefs });
}
