import { q, q1 } from "@/lib/db";
import { bad, ok, parseId } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set(["ready", "applied", "sent", "replied", "interview", "assessment", "rejected", "offer"]);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  if (!id) return bad("Bad id");
  const { status } = await req.json().catch(() => ({}));
  if (!ALLOWED.has(status)) return bad("Bad status");
  const a = await q1<{ job_id: number }>("update applications set status=$1 where id=$2 returning job_id", [status, id]);
  if (!a) return bad("Not found", 404);
  if (status === "applied") await q("update jobs set status='applied' where id=$1", [a.job_id]);
  return ok({ id, status });
}
