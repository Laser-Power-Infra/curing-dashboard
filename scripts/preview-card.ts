// The transfer card as it would be made now, without saving it, using a Rev or mailing anyone (acceptance test, MD guide v2 §4.10).
//   npx tsx scripts/preview-card.ts <out.pdf> ["P126Y-00948=Party name;P126Y-00792=Other party"]
// Prints the Curing Log rows as the sheet shows them (unsent, made on or after the cut-off) and then the card's rows, to compare by eye.
// The second argument gives prod order → party by hand, for when the HT Cable Core Stock sheet cannot be read; a PDF made with it is not the app's card.
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";
import { parseDateOnly } from "@/lib/format";
import { sheetDate } from "@/services/sheet-import";
import { readTab } from "@/services/google-sheets";
import { buildModel, cardSettings } from "@/services/transfer-card";
import { renderCardPdf } from "@/services/transfer-card-pdf";

(async () => {
  const [out, given] = process.argv.slice(2);
  if (!out) throw new Error("Give the PDF path to write");
  const c = await cardSettings();
  const log = await readTab(process.env.CURING_SHEET_ID ?? "1GgRE8r_r75vQt4ZZlFMlPCDkkVf1DJZrlfosT0Mc_bI", "Curing Log");
  console.log("Curing Log, Sent Date blank, made on or after", c.cutoffDate, "(lot | made | product | drum | m | test due | status | prod order):");
  for (const r of log.slice(1)) if (r[5] && !r[22] && (parseDateOnly(sheetDate(r[1] ?? ""))?.toISOString().slice(0, 10) ?? "") >= c.cutoffDate) console.log(" ", [r[0], r[1], r[2], r[5], r[6], r[20], r[23], r[26]].join(" | "));
  const m = await buildModel(c, new Date(), 0, given ? new Map(given.split(";").map((x) => x.split("=") as [string, string])) : undefined);
  console.log(`\nCard ${m.cardDate} · ${m.lorry}`);
  console.log("Section 1:", m.s1Drums, "drums ·", m.s1Km, "km");
  for (const r of m.s1) console.log(" ", Object.values(r).join(" | "));
  console.log("Section 2:", m.s2Drums, "drums ·", m.s2Km, "km");
  for (const r of m.s2) console.log(" ", Object.values(r).join(" | "));
  writeFileSync(out, await renderCardPdf(m));
  console.log("\nPDF written:", out, given ? "(party given by hand – not the app's card)" : "");
})()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
