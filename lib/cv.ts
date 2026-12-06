import { chatJson } from "./llm";
import * as prompts from "./prompts";
import { getProfile, saveProfile, type Cv, type Prefs } from "./db";

export async function extractText(buf: Buffer, filename: string): Promise<string> {
  const ext = filename.toLowerCase().split(".").pop();
  if (ext === "pdf") {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await pdfText(pdf, { mergePages: true });
    return (Array.isArray(text) ? text.join("\n") : text).trim();
  }
  if (ext === "docx") {
    const mammoth = await import("mammoth");
    return (await mammoth.extractRawText({ buffer: buf })).value.trim();
  }
  throw new Error("Unsupported file type. Send a PDF or DOCX.");
}

function clean(cv: Partial<Cv>): Cv {
  const arr = <T>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);
  return {
    ...cv,
    contact: cv.contact ?? {},
    skills: arr<string>(cv.skills).map(String),
    roles: arr<Cv["roles"][number]>(cv.roles).map((r) => ({ ...r, bullets: arr<string>(r?.bullets).map(String) })),
    education: arr(cv.education),
    certs: arr(cv.certs),
    target_roles: arr<string>(cv.target_roles).map(String),
  };
}

/** One LLM call → cv_json. Returns [cv, null] or [null, message]. */
export async function ingest(buf: Buffer, filename: string): Promise<[Cv, null] | [null, string]> {
  const text = await extractText(buf, filename);
  if (text.length < 200) return [null, "I could not read enough text from that file. Please send a text-based PDF or a DOCX."];
  const cv = clean(await chatJson<Partial<Cv>>(prompts.CV, text.slice(0, 20000), 3000, 0.2));
  const old = await getProfile();
  const prefs: Prefs = {
    roles: cv.target_roles,
    locations: old?.prefs?.locations?.length ? old.prefs.locations : cv.contact?.location ? [cv.contact.location] : [],
    keywords: old?.prefs?.keywords ?? [],
    exclude: old?.prefs?.exclude ?? [],
    min_salary: old?.prefs?.min_salary ?? null,
  };
  await saveProfile(text, cv, prefs);
  return [cv, null];
}

export function summary(cv: Cv, prefs: Prefs): string {
  const r = cv.roles[0];
  return [
    `✅ CV saved: ${cv.name ?? "?"}`,
    cv.headline ?? "",
    `Experience: ${cv.years_exp ?? "?"} years · ${cv.seniority ?? ""}`,
    `Latest: ${r ? `${r.title} at ${r.company}` : "n/a"}`,
    `Roles in CV: ${cv.roles.length}`,
    `Top skills: ${cv.skills.slice(0, 10).join(", ")}`,
    "",
    `🎯 Target roles: ${prefs.roles.join(", ")}`,
    `📍 Locations: ${prefs.locations.join(", ") || "none"}`,
  ].join("\n");
}
