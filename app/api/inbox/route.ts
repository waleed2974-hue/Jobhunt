import { checkInbox } from "@/lib/inbox";
import { say } from "@/lib/telegram";
import { bad, errMsg, ok } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Manual "check inbox now" from the dashboard (session-protected by middleware).
export async function POST() {
  try {
    return ok({ notified: await checkInbox(say) });
  } catch (e) {
    return bad(errMsg(e), 500);
  }
}
