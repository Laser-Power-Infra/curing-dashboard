// "CCV line messages" panel – option A of the MD's CCV WhatsApp addendum (14-Dec-2026): a read-only view of the
// Google Sheet "CCV WhatsApp Log". Reference only: nothing here feeds the curing rules or sends a message.
import { sheetDate, sheetTime } from "@/services/sheet-import";

export const CCV_SHEET = process.env.CCV_LOG_SHEET_ID ?? "17abqnDvT8YI6HswOkwD2mS0iOtvR1tK0_2aQCw2ClNo";

/** Only messages holding one of these words are shown; the rest stays in the archive (addendum §1, §3 A). */
export const KEYWORDS = ["drum", "tube", "leakage", "cutting", "test", "tank", "curing"] as const;

// shortcut: the gaps the MD listed on 14-Dec-2026, typed here because the Run Log names its gaps only in free-text notes;
// add a row when the archive job reports a new gap, or read them from the sheet once it has a gap column. Times are IST, "YYYY-MM-DD HH:mm".
export const GAPS = [
  { from: "2026-10-28 00:00", to: "2026-11-10 04:18", label: "28-Oct to 10-Nov 04:18 – not archived (WhatsApp Web held no older history)" },
  { from: "2026-11-16 01:37", to: "2026-11-16 23:35", label: "16-Nov 01:37 to 23:35 – missing" },
];

export type CcvMessage = {
  id: string;
  date: string | null; // "YYYY-MM-DD", IST
  time: string | null; // "HH:mm"; null = time not recovered
  sender: string; // display name, or the masked phone
  type: string;
  text: string;
  /** Photo status as written in the sheet; the reading only where that status is Read. */
  photoStatus: string;
  photoReading: string | null;
  capturedAt: string;
};

/** Phone numbers are personal data (addendum §5.5): only the last two digits are shown. */
export const maskPhone = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  return digits.length < 4 ? "" : `••••••${digits.slice(-2)}`;
};

/** "10-Nov-26", "2026-11-10" or "10/11/2026" → "2026-11-10". */
function dateOf(s: string): string | null {
  const t = s.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return iso[0];
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return sheetDate(t);
}

/** Rows of the Messages tab (header first) → messages, each Message ID once. Throws when the tab is not the one the addendum describes. */
export function parseMessages(rows: string[][]): CcvMessage[] {
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  const c = { id: col("message id"), date: col("date"), time: col("time"), sender: col("sender"), phone: col("phone"), type: col("type"), text: col("text / caption"), reading: col("photo reading"), status: col("photo status"), captured: col("captured at") };
  const missing = (["id", "date", "text"] as const).filter((k) => c[k] < 0);
  if (missing.length) throw new Error(`The Messages tab has no column for: ${missing.join(", ")}. Its header row has changed.`);
  const cell = (r: string[], i: number) => (i < 0 ? "" : (r[i] ?? "").trim());
  const seen = new Set<string>();
  const out: CcvMessage[] = [];
  for (const r of rows.slice(1)) {
    const id = cell(r, c.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = cell(r, c.sender);
    const status = cell(r, c.status);
    out.push({
      id,
      date: dateOf(cell(r, c.date)),
      time: sheetTime(cell(r, c.time)),
      sender: name && !/not captured/i.test(name) ? name : maskPhone(cell(r, c.phone)) || "(name not captured)",
      type: cell(r, c.type) || "Other",
      text: cell(r, c.text),
      photoStatus: status,
      // Never invent a reading: Pending and Unreadable show the status only (addendum §4).
      photoReading: /^read$/i.test(status) ? cell(r, c.reading) || null : null,
      capturedAt: cell(r, c.captured),
    });
  }
  return out;
}

const WORD = new RegExp(`\\b(${KEYWORDS.join("|")})`, "i");

/** Curing-related messages only, newest first; narrowed by one keyword, a date range (inclusive, "YYYY-MM-DD") and free text. */
export function filterMessages(all: CcvMessage[], f: { keyword?: string; from?: string; to?: string; q?: string }): CcvMessage[] {
  const kw = KEYWORDS.find((k) => k === f.keyword);
  const word = kw ? new RegExp(`\\b${kw}`, "i") : WORD;
  const q = f.q?.toLowerCase();
  return all
    .filter((m) => {
      const body = `${m.text} ${m.photoReading ?? ""}`;
      if (!word.test(body)) return false;
      if (q && !`${body} ${m.sender}`.toLowerCase().includes(q)) return false;
      // A message with no date cannot be placed in a range: it shows only when no range is asked for.
      if (f.from && (!m.date || m.date < f.from)) return false;
      if (f.to && (!m.date || m.date > f.to)) return false;
      return true;
    })
    .sort((a, b) => `${b.date ?? ""} ${b.time ?? ""}`.localeCompare(`${a.date ?? ""} ${a.time ?? ""}`));
}

/** The archive gaps that fall inside a date range: those days must read "not archived", not "no messages". */
export const gapsIn = (from?: string, to?: string) => GAPS.filter((g) => (!to || g.from.slice(0, 10) <= to) && (!from || g.to.slice(0, 10) >= from));

/** Run Log tab (header first) → every run newest first, the last run and the last run whose Result is OK (addendum §5.3). */
export function runLog(rows: string[][]) {
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const at = head.indexOf("run at (ist)");
  const cell = (r: string[], name: string) => (r[head.indexOf(name)] ?? "").trim();
  const runs = rows
    .slice(1)
    .filter((r) => r[at]?.trim())
    .map((r) => ({ at: r[at].trim(), result: cell(r, "result"), added: cell(r, "messages added"), notes: cell(r, "notes") }))
    .reverse();
  return { runs, last: runs[0] ?? null, lastOk: runs.find((r) => /^ok\b/i.test(r.result)) ?? null };
}

/** The oldest dated message in the archive: how far back the feed reaches. */
export const oldestOf = (all: CcvMessage[]) => all.reduce<string | null>((min, m) => (m.date && (!min || m.date < min) ? m.date : min), null);
