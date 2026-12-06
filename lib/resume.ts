// ATS-safe resume (.docx): single column, no tables, images or text boxes; empty header/footer.
import { AlignmentType, Document, Packer, Paragraph, TextRun } from "docx";
import type { Cv } from "./db";

export type Tailored = {
  target_title?: string;
  summary?: string;
  skills?: string[];
  roles: { idx: number; bullets: string[] }[];
  cover_letter: string;
  email_subject?: string;
  kw_matched?: string[];
  kw_missing?: string[];
};

const FONT = "Calibri";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtDate(s?: string): string {
  const v = (s || "").trim();
  if (!v) return "";
  if (/^(present|current|now|to date|ongoing)$/i.test(v)) return "Present";
  let m = v.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${MONTHS[+m[2] - 1]} ${m[1]}`;
  m = v.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (m && +m[1] >= 1 && +m[1] <= 12) return `${MONTHS[+m[1] - 1]} ${m[2]}`;
  m = v.match(/^([A-Za-z]+)\.?,?\s+(\d{4})$/);
  if (m) {
    const i = MONTHS.findIndex((x) => x.toLowerCase() === m![1].slice(0, 3).toLowerCase());
    if (i >= 0) return `${MONTHS[i]} ${m[2]}`;
  }
  return v;
}

const pt = (n: number) => Math.round(n * 2); // docx sizes are half-points
const para = (text: string, o: { size?: number; bold?: boolean; after?: number; before?: number; indent?: boolean } = {}) =>
  new Paragraph({
    spacing: { after: (o.after ?? 2) * 20, before: (o.before ?? 0) * 20 },
    indent: o.indent ? { left: 288, hanging: 216 } : undefined,
    alignment: AlignmentType.LEFT,
    children: text ? [new TextRun({ text, bold: o.bold, size: pt(o.size ?? 10.5), font: FONT })] : [],
  });
const heading = (t: string) => para(t, { size: 11.5, bold: true, after: 3, before: 8 });
const itemText = (e: unknown) =>
  typeof e === "string" ? e : Object.values((e as Record<string, unknown>) ?? {}).filter(Boolean).join(", ");

export const safeName = (s: string, max = 40) => (s || "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, max) || "Job";

export async function renderResume(cv: Cv, t: Tailored, jobTitle: string): Promise<{ buffer: Buffer; filename: string }> {
  const out: Paragraph[] = [];
  const name = cv.name ?? "";
  out.push(para(name, { size: 17, bold: true, after: 1 }));
  const title = t.target_title || cv.headline || "";
  if (title) out.push(para(title, { size: 11, after: 1 }));
  const c = cv.contact ?? {};
  out.push(para([c.location, c.phone, c.email, c.linkedin].filter(Boolean).join(" | "), { size: 10, after: 4 }));

  out.push(heading("SUMMARY"), para(t.summary || cv.summary || ""));
  const skills = t.skills?.length ? t.skills : cv.skills;
  if (skills.length) out.push(heading("SKILLS"), para(skills.slice(0, 20).join(" • ")));

  if (cv.roles.length) {
    out.push(heading("EXPERIENCE"));
    const tb = new Map(t.roles.map((r) => [Number(r.idx), r.bullets]));
    cv.roles.forEach((r, i) => {
      const where = [r.company, r.location].filter(Boolean).join(", ");
      const dates = [fmtDate(r.start), fmtDate(r.end)].filter(Boolean).join(" – ");
      out.push(para([r.title, where, dates].filter(Boolean).join(" | "), { bold: true, after: 1, before: 4 }));
      const bullets = (tb.get(i)?.length ? tb.get(i)! : r.bullets).slice(0, i < 2 ? 5 : 3);
      for (const b of bullets) out.push(para(`• ${b.replace(/^[•\-–*\s]+/, "").trim()}`, { after: 1, indent: true }));
    });
  }
  if (cv.education.length) out.push(heading("EDUCATION"), ...cv.education.map((e) => para(itemText(e))));
  if (cv.certs.length) out.push(heading("CERTIFICATIONS"), ...cv.certs.map((e) => para(itemText(e))));

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: pt(10.5) } } } },
    sections: [
      {
        properties: { page: { margin: { top: 864, bottom: 864, left: 1008, right: 1008 } } },
        children: out,
      },
    ],
  });
  const parts = name.split(/\s+/).filter(Boolean);
  const fn = [safeName(parts[0] ?? "Candidate"), parts.length > 1 ? safeName(parts[parts.length - 1]) : ""]
    .filter(Boolean)
    .join("_");
  return { buffer: await Packer.toBuffer(doc), filename: `${fn}_Resume_${safeName(jobTitle)}.docx` };
}
