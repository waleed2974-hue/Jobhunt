// Gmail: SMTP for sending, IMAP read-only (EXAMINE + BODY.PEEK) for watching replies.
import { cfg } from "./config";
import { htmlToText } from "./text";

export type InMail = { uid: string; from_addr: string; subject: string; msg_id: string; refs: string; body: string };

export async function sendMail(o: {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments: { filename: string; content: Buffer }[];
  fromName?: string;
}): Promise<string> {
  if (!cfg.EMAIL_ADDRESS || !cfg.GMAIL_APP_PASSWORD) throw new Error("Gmail is not configured");
  const nodemailer = (await import("nodemailer")).default;
  const t = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: cfg.EMAIL_ADDRESS, pass: cfg.GMAIL_APP_PASSWORD },
  });
  const info = await t.sendMail({
    from: o.fromName ? { name: o.fromName, address: cfg.EMAIL_ADDRESS } : cfg.EMAIL_ADDRESS,
    to: o.to,
    subject: o.subject,
    text: o.text,
    html: o.html ? `<html><body>${o.html}</body></html>` : undefined,
    attachments: o.attachments,
  });
  return info.messageId;
}

/** cursor = last processed UID. First call only records the current position. */
export async function fetchNew(cursor: string | null): Promise<{ mails: InMail[]; cursor: string }> {
  if (!cfg.EMAIL_ADDRESS || !cfg.GMAIL_APP_PASSWORD) throw new Error("Gmail is not configured");
  const { ImapFlow } = await import("imapflow");
  const { simpleParser } = await import("mailparser");
  const c = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: cfg.EMAIL_ADDRESS, pass: cfg.GMAIL_APP_PASSWORD },
    logger: false,
  });
  await c.connect();
  try {
    const mb = await c.mailboxOpen("INBOX", { readOnly: true }); // EXAMINE: flags can't change
    if (cursor === null) return { mails: [], cursor: String(Number(mb.uidNext) - 1) };
    const last = Number(cursor);
    const raw: { uid: number; source: Buffer }[] = [];
    for await (const m of c.fetch(`${last + 1}:*`, { uid: true, source: { maxLength: 60000 } }, { uid: true })) {
      if (m.uid > last && m.source) raw.push({ uid: m.uid, source: m.source });
    }
    raw.sort((a, b) => a.uid - b.uid);
    const batch = raw.slice(0, 50);
    const mails: InMail[] = [];
    for (const r of batch) {
      const p = await simpleParser(r.source);
      const body = (p.text || htmlToText(typeof p.html === "string" ? p.html : "")).replace(/\s+/g, " ").trim();
      const refs = [p.inReplyTo ?? "", ...(Array.isArray(p.references) ? p.references : [p.references ?? ""])].join(" ");
      mails.push({
        uid: String(r.uid),
        from_addr: (p.from?.value?.[0]?.address ?? "").toLowerCase(),
        subject: p.subject ?? "",
        msg_id: p.messageId ?? "",
        refs,
        body: body.slice(0, 600),
      });
    }
    const next = batch.length ? batch[batch.length - 1].uid : last;
    return { mails, cursor: String(next) };
  } finally {
    await c.logout().catch(() => undefined);
  }
}
