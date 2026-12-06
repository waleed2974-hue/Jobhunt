import { runHunt } from "@/lib/telegram";
import { bad, errMsg, ok } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

let running = false;

export async function POST() {
  if (running) return bad("A hunt is already running.", 409);
  running = true;
  try {
    const r = await runHunt("manual");
    return ok({ runId: r.runId, shown: r.shown.length, message: r.message });
  } catch (e) {
    return bad(errMsg(e), 500);
  } finally {
    running = false;
  }
}
