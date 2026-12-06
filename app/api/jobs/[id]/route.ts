import { getJob, setJobStatus } from "@/lib/db";
import { bad, ok, parseId } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set(["selected", "skipped", "shown"]);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  if (!id) return bad("Bad id");
  const { status } = await req.json().catch(() => ({}));
  if (!ALLOWED.has(status)) return bad("Bad status");
  const j = await getJob(id);
  if (!j) return bad("Not found", 404);
  if (["sent", "applied"].includes(j.status)) return bad("Already applied", 409);
  await setJobStatus(id, status);
  return ok({ id, status });
}
