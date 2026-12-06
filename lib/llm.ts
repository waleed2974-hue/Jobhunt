import { cfg } from "./config";
import { addUsage, usage } from "./db";

export class LLMError extends Error {
  name = "LLMError";
}
export class BudgetExceeded extends LLMError {
  name = "BudgetExceeded";
}
export class RateLimited extends LLMError {
  name = "RateLimited";
}

const URL_ = "https://api.groq.com/openai/v1/chat/completions";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const minify = (o: unknown) => JSON.stringify(o);

export async function budgetLeft(): Promise<number> {
  return Math.floor(cfg.DAILY_TOKEN_CAP * 0.9) - (await usage()).llm_tokens;
}

function parse(text: string | null | undefined): Record<string, unknown> | null {
  const t = (text ?? "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch {
        /* fallthrough */
      }
    }
  }
  return null;
}

/** Short system prompt + minified JSON input → parsed JSON object. Throws LLMError. */
export async function chatJson<T = Record<string, unknown>>(
  system: string,
  user: unknown,
  maxTokens: number,
  temperature = 0.3,
  backoffMs = [20000, 40000, 80000],
): Promise<T> {
  if (!cfg.GROQ_API_KEY) throw new LLMError("GROQ_API_KEY is not set");
  if ((await budgetLeft()) <= 0) throw new BudgetExceeded("Daily LLM token budget reached (90% of cap). Resuming tomorrow.");
  const body: Record<string, unknown> = {
    model: cfg.LLM_MODEL,
    messages: [
      { role: "system", content: system },
      { role: "user", content: typeof user === "string" ? user : minify(user) },
    ],
    max_tokens: maxTokens,
    temperature,
    response_format: { type: "json_object" },
  };
  if (cfg.LLM_MODEL.includes("gpt-oss")) body.reasoning_effort = "low";

  let attempt = 0;
  for (;;) {
    let r: Response;
    try {
      r = await fetch(URL_, {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.GROQ_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
      });
    } catch (e) {
      throw new LLMError(`LLM network error: ${(e as Error).name}`);
    }
    if (r.status === 429) {
      if (attempt >= backoffMs.length) throw new RateLimited("Groq rate limit (429) persisted after back-off; skipped.");
      await sleep(backoffMs[attempt++]);
      continue;
    }
    const raw = await r.text();
    if (r.status === 400 && raw.includes("json_validate_failed") && body.response_format) {
      delete body.response_format; // retry once without strict JSON mode
      continue;
    }
    if (!r.ok) throw new LLMError(`LLM HTTP ${r.status}: ${raw.slice(0, 200)}`);
    const data = JSON.parse(raw);
    await addUsage("llm_tokens", data?.usage?.total_tokens ?? 0);
    const choice = data.choices?.[0];
    const out = parse(choice?.message?.content);
    if (!out) throw new LLMError(`LLM returned invalid JSON (finish=${choice?.finish_reason})`);
    return out as T;
  }
}
