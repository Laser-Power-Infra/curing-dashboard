// WhatsApp message texts (guide 9.3). Pure: no database.
import type { AlertTrigger } from "@/generated/prisma/enums";
import { fmtKm } from "@/lib/format";

export type AlertItem = { text: string; lengthM?: number };

const T: Partial<Record<AlertTrigger, { head: string; intro: (n: number) => string; foot: string }>> = {
  DRUM_NOT_IN_CURING: {
    head: "⚠️ Drums not in curing",
    intro: (n) => `${n} drum${n > 1 ? "s" : ""} past the curing start limit with no curing entry:`,
    foot: "Please load and enter in the Curing Dashboard.",
  },
  CURING_LOG_NOT_UPDATED: {
    head: "⚠️ Curing Log not updated",
    intro: () => "Line is running but no new curing entry:",
    foot: "Please enter the curing rows in the Curing Dashboard.",
  },
  UNDER_CURED: {
    head: "⚠️ Under-cured drums",
    intro: (n) => `${n} drum${n > 1 ? "s" : ""} cured for less than the approved hours:`,
    foot: "Please hold and re-cure, or correct the curing entry.",
  },
  NO_RECIPE: {
    head: "⚠️ No approved curing recipe",
    intro: (n) => `${n} curing entr${n > 1 ? "ies have" : "y has"} no in-use, approved recipe:`,
    foot: "Please add or approve the recipe in the Curing Recipe Master.",
  },
  TEST_OVERDUE: {
    head: "⚠️ Hot set test overdue",
    intro: (n) => `${n} lot${n > 1 ? "s" : ""} past test due with no result:`,
    foot: "Please test and enter the result in the Curing Dashboard.",
  },
  TEST_FAILED: {
    head: "❌ Hot set FAILED – hold / re-cure",
    intro: (n) => `${n} lot${n > 1 ? "s" : ""} failed. Do not send:`,
    foot: "Please re-cure and test again.",
  },
  PASSED_NO_REQUISITION: {
    head: "✅ Hot set PASSED – send from Kharagpur to Polypark",
    intro: () => "",
    foot: "Please raise the transfer requisition (Kharagpur → Polypark).",
  },
  BOILER_READING_MISSED: {
    head: "⚠️ Boiler reading missed",
    intro: () => "No reading entered for:",
    foot: "Please enter the reading in the Boiler Log.",
  },
  JOB_FAILURE: {
    head: "⚠️ Curing Dashboard job failed twice in a row",
    intro: () => "",
    foot: "Please check the job monitor.",
  },
};

/** A full link into the app: APP_URL, else Vercel's production domain (https://curing-dashboard.vercel.app). null when neither is set, e.g. a local script. */
export function appUrl(path: string): string | null {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const base = (process.env.APP_URL || (host ? `https://${host}` : "")).replace(/\/+$/, "");
  return base ? base + path : null;
}

export type BoilerEntry = { date: Date; time: string | null; shift: string | null; tank1C: unknown; tank2C: unknown; tank3C: unknown; fuel: string | null; operator: string | null; remarks: string | null };

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "14:18" → "dopahar 2 baj kar 18 minute": words a voice can read out. */
function spokenTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const part = h < 4 ? "raat" : h < 12 ? "subah" : h < 16 ? "dopahar" : h < 20 ? "shaam" : "raat";
  return `${part} ${h % 12 || 12} baj${m ? ` kar ${m} minute` : "e"}`;
}

/**
 * BOILER_LOG_ENTRY: one Hinglish paragraph per new Boiler Temp Log row (the user asked for Hinglish here,
 * unlike the other alerts). Plain words, no emoji or symbols: it is meant to be turned into a voice message.
 */
export function boilerEntryText(e: BoilerEntry): string {
  const when = `${e.date.getUTCDate()} ${MONTH_NAMES[e.date.getUTCMonth()]} ko${e.time ? ` ${spokenTime(e.time)}` : ""}${e.shift ? `, ${e.shift} shift mein` : ""}`;
  const fuel = e.fuel?.trim();
  const tanks = [e.tank1C, e.tank2C, e.tank3C].map((v, i) => (v == null || v === "" ? `Tank ${i + 1} ki reading nahi hai` : `Tank ${i + 1} ka ${Number(v)} degree`));
  return [
    `Boiler Temp Log mein nayi entry aayi hai. ${when} boiler ki reading li gayi.`,
    fuel ? `Boiler abhi ${fuel} par chal raha hai.` : "Boiler Wood par chal raha hai ya Diesel par, yeh sheet mein abhi nahi likha hai.",
    `Water tank ka temperature: ${tanks.slice(0, -1).join(", ")} aur ${tanks.at(-1)}.`,
    e.operator ? `Yeh reading ${e.operator} ne li hai.` : "Operator ka naam nahi likha hai.",
    e.remarks ? `Remark mein likha hai: ${e.remarks}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

const dayMonth = (d: Date) => `${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`;

/** Weekly Boiler Temp Log summary for the 7 days starting `from` (UTC midnight, as @db.Date): spoken Hinglish like boilerEntryText. */
export function boilerWeekText(from: Date, rows: BoilerEntry[]): string {
  const days = Array.from({ length: 7 }, (_, i) => new Date(from.getTime() + i * 86_400_000));
  const head = `Boiler Temp Log ka hafte ka summary, ${dayMonth(days[0])} se ${dayMonth(days[6])} tak.`;
  if (!rows.length) return `${head} Is hafte ek bhi reading nahi li gayi.`;
  const logged = new Set(rows.map((r) => r.date.getTime()));
  const missed = days.filter((d) => !logged.has(d.getTime()));
  const tanks = (["tank1C", "tank2C", "tank3C"] as const).map((k, i) => {
    const v = rows.map((r) => r[k]).filter((x) => x != null && x !== "").map(Number);
    if (!v.length) return `Tank ${i + 1} ki koi reading nahi hai`;
    return `Tank ${i + 1} ka average ${Math.round(v.reduce((a, b) => a + b, 0) / v.length)} degree, sabse kam ${Math.min(...v)} aur sabse zyada ${Math.max(...v)} degree`;
  });
  const fuels = new Map<string, number>();
  for (const r of rows) {
    const f = r.fuel?.trim() || "";
    fuels.set(f, (fuels.get(f) ?? 0) + 1);
  }
  const named = [...fuels].filter(([f]) => f);
  return [
    head,
    `7 mein se ${7 - missed.length} din reading li gayi, kul ${rows.length} reading.`,
    `Water tank ka temperature: ${tanks.join(". ")}.`,
    named.length ? `Boiler ${named.map(([f, n]) => `${n} baar ${f} par`).join(" aur ")} chal raha tha.` : "",
    fuels.get("") ? `${fuels.get("")} reading mein yeh nahi likha hai ki boiler Wood par tha ya Diesel par.` : "",
    missed.length ? `${missed.map(dayMonth).join(", ")} ko koi reading nahi li gayi.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** One grouped message for one person and one trigger. */
export function renderAlert(trigger: AlertTrigger, level: number | null, items: AlertItem[]): string {
  const t = T[trigger];
  if (!t) throw new Error(`No message template for ${trigger}`);
  const total = items.reduce((s, i) => s + (i.lengthM ?? 0), 0);
  const isPassed = trigger === "PASSED_NO_REQUISITION";
  return [
    t.head,
    t.intro(items.length),
    ...items.map((i) => (isPassed ? i.text : `• ${i.text}`)),
    isPassed ? `Total ${fmtKm(total)}. ${t.foot}` : t.foot,
  ]
    .filter(Boolean)
    .join("\n");
}
