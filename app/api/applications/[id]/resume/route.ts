import { q1 } from "@/lib/db";
import { bad, parseId } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  if (!id) return bad("Bad id");
  const a = await q1<{ resume_name: string; resume_b64: string }>("select resume_name, resume_b64 from applications where id=$1", [id]);
  if (!a?.resume_b64) return bad("Not found", 404);
  const name = a.resume_name.replace(/[^A-Za-z0-9_.-]/g, "_");
  return new Response(new Uint8Array(Buffer.from(a.resume_b64, "base64")), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
