/**
 * One-time data fixes from the 28/30-Nov guidelines (§9 "Data fixes before go-live"). Nothing is deleted.
 *
 *   npx tsx --env-file=.env scripts/fix-30nov.ts            dry run: prints what it would change
 *   npx tsx --env-file=.env scripts/fix-30nov.ts --apply    writes, all or nothing, with an audit row per change
 *
 * Lots 448 / 452 ("duplicate test rows") are NOT touched here: their second curing rows are re-cures ("RECUREING" in
 * the sheet), and the same 13-Nov lab samples sit on both cycles. Which cycle the test belongs to is for the lab to confirm.
 * 1. Data-error drums (drum 879 entered twice on 14-Nov): lot 467 (5,075 m) is linked to Grid ID 336163 (5,075 m).
 *    Lot 485 (written "879", 3,045 m, 24-Nov) is linked to drum 879TOP (ERP PL26N-00417, 3,045 m, 23-Nov).
 * Afterwards the rules run once, so statuses follow at once.
 */
import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { fmtDate } from "@/lib/format";
import { runAll } from "@/services/rules/run";

const BY = "script:fix-30nov";
const LINKS = [
  { lot: "467", drum: "879", start: "2026-11-15", gridEntryId: "336163" },
  { lot: "485", drum: "879", start: "2026-11-24", gridEntryId: "PL26N-00417" },
];

async function main() {
  const apply = process.argv.includes("--apply");
  console.log(apply ? "APPLY" : "DRY RUN – nothing is written");
  const writes: (() => Promise<unknown>)[] = [];

  for (const l of LINKS) {
    const day = new Date(`${l.start}T00:00:00+05:30`);
    const [row, drum] = await Promise.all([
      prisma.curingLog.findFirst({ where: { lotNo: l.lot, coreDrumNo: l.drum, curingStartAt: { gte: day, lt: new Date(day.getTime() + 86_400_000) } } }),
      prisma.drum.findUnique({ where: { gridEntryId: l.gridEntryId }, include: { curingLogs: { select: { id: true } } } }),
    ]);
    if (!row || !drum) { console.log(`  lot ${l.lot}: curing row or drum ${l.gridEntryId} not found – skipped`); continue; }
    if (row.drumId) { console.log(`  lot ${l.lot}: already linked – skipped`); continue; }
    if (drum.curingLogs.length) { console.log(`  drum ${drum.drumNo} (${l.gridEntryId}) already has a curing row – skipped`); continue; }
    if (Number(row.lengthM) !== Number(drum.lengthM)) { console.log(`  lot ${l.lot}: length ${row.lengthM} ≠ drum ${drum.lengthM} – skipped`); continue; }
    console.log(`  link lot ${l.lot} (drum ${row.coreDrumNo}, ${row.lengthM} m, started ${fmtDate(row.curingStartAt)}) → drum ${drum.drumNo} ${l.gridEntryId} (${drum.lengthM} m, unloaded ${fmtDate(drum.unloadDate)})`);
    writes.push(async () => {
      const done = await prisma.curingLog.updateMany({ where: { id: row.id, drumId: null }, data: { drumId: drum.id, matchMethod: "MANUAL", matchedAt: new Date(), updatedBy: BY } });
      if (done.count !== 1) throw new Error(`lot ${l.lot} changed while this ran`);
      await audit("curing_logs", row.id, "UPDATE", { drumId: { old: null, new: drum.id } }, BY, "JOB");
    });
  }

  if (!apply) return console.log(`\n${writes.length} change(s). Dry run: nothing was written. Add --apply to write them.`);
  for (const w of writes) await w();
  const r = await runAll(BY);
  console.log(`\nDone: ${writes.length} change(s). Rules run: ${r.rowsChanged} rows updated, ${r.alerts} alerts.`);
}

main()
  .catch((e) => { console.error(`Stopped: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
