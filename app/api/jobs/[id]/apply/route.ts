import { applyToJob } from "@/lib/apply";
import { q1 } from "@/lib/db";
import { bad, errMsg, ok, parseId } from "@/lib/http";
import { sendDoc } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  if (!id) return bad("Bad id");
  try {
    const r = await applyToJob(id);
    if (r.ok && r.resume && r.applicationId) {
      const app = await q1<{ kw_missing: string[] }>("select kw_missing from applications where id=$1", [r.applicationId]);
      await sendDoc(r.resume.buffer, r.resume.filename, `${r.message}\nMissing keywords: ${(app?.kw_missing ?? []).slice(0, 12).join(", ") || "none"}`);
    }
    return ok({ ok: r.ok, message: r.message, applicationId: r.applicationId ?? null });
  } catch (e) {
    return bad(errMsg(e), 500);
  }
}
