import { ingest, summary } from "@/lib/cv";
import { getProfile } from "@/lib/db";
import { bad, errMsg, ok } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX = 4 * 1024 * 1024; // Vercel request bodies are capped at 4.5 MB

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return bad("No file");
  if (file.size > MAX) return bad("File too large (max 4 MB)");
  if (!/\.(pdf|docx)$/i.test(file.name)) return bad("Send a PDF or DOCX");
  try {
    const [cv, err] = await ingest(Buffer.from(await file.arrayBuffer()), file.name);
    if (err) return bad(err);
    return ok({ summary: summary(cv!, (await getProfile())!.prefs) });
  } catch (e) {
    return bad(errMsg(e), 500);
  }
}
