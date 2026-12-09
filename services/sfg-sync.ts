/**
 * SFG Dashboard → sfg_production. The job /api/jobs/sfg receives rows of the SFG API table
 * oracle_itx_recent (ERP stock transactions) and keeps the drums received on the Sioplas lines.
 * The SFG API is on the factory LAN, so the scheduler on the company server reads it and POSTs here
 * (docs/scheduler/curing-sfg-sync.sh).
 * shortcut: a voucher line deleted in the ERP stays here; compare against the feed's date window if that matters.
 */
import { prisma } from "@/lib/prisma";
import { parseDateOnly, parseIstInput } from "@/lib/format";
import { runAll } from "@/services/rules/run";
import type { JobResult } from "@/services/jobs";

// The WIP godown a drum is received into tells the line. The script pre-filters on the same codes.
const GODOWN_LINE: Record<string, string> = { G0246: "Sioplas 1", G0276: "Sioplas 2", G0379: "Sioplas 3", G0399: "Sioplas 4" };

const str = (v: unknown) => (v == null ? "" : String(v).trim());

export type SfgRow = { vrNo: string; slNo: string; vrDate: Date; godownCode: string; line: string; itemCode: string; itemName: string; batchNo: string | null; qtyKm: number; userCode: string | null; enteredAt: Date | null };

/** Keeps the production receipts of semi-finished items on a Sioplas line; the rest of the feed is other stock movements. */
export function sfgRows(raw: unknown[]) {
  const rows = new Map<string, SfgRow>();
  const rejected: { vrNo: string; reason: string }[] = [];
  for (const x of raw) {
    const r = (x ?? {}) as Record<string, unknown>;
    const godownCode = str(r.GODOWN_CODE);
    const line = GODOWN_LINE[godownCode];
    const qtyKm = Number(str(r.QTYRECD));
    if (!line || str(r.TNATURE) !== "PROD" || str(r.ITEM_NATURE) !== "SM" || !(qtyKm > 0)) continue;
    const vrNo = str(r.VRNO);
    const slNo = str(r.SLNO);
    const vrDate = parseDateOnly(str(r.VRDATE).slice(0, 10));
    const itemCode = str(r.ITEM_CODE);
    const reason = !vrNo || !slNo ? "Voucher no or line no is blank" : !vrDate ? "Voucher date must start with YYYY-MM-DD" : !itemCode ? "Item code is blank" : qtyKm >= 1e7 ? "Quantity is too large" : "";
    if (reason || !vrDate) {
      rejected.push({ vrNo, reason });
      continue;
    }
    // ERP "Entered" time (LASTUPDATE, IST): the drum's unload time.
    const enteredAt = parseIstInput(str(r.LASTUPDATE).replace(" ", "T"));
    rows.set(`${vrNo}|${slNo}`, { vrNo, slNo, vrDate, godownCode, line, itemCode, itemName: str(r.ITEM_NAME), batchNo: str(r.BATCHNO) || null, qtyKm, userCode: str(r.USER_CODE) || null, enteredAt });
  }
  return { rows: [...rows.values()], rejected };
}

export async function sfgSync(body: unknown): Promise<JobResult> {
  const raw = (body as { rows?: unknown } | null)?.rows;
  if (!Array.isArray(raw)) throw new Error('Body must be { "rows": [ … ] }');
  const { rows, rejected } = sfgRows(raw);

  const existing = await prisma.sfgProduction.findMany({ where: { vrNo: { in: [...new Set(rows.map((r) => r.vrNo))] } } });
  const old = new Map(existing.map((e) => [`${e.vrNo}|${e.slNo}`, e]));
  const fresh = rows.filter((r) => !old.has(`${r.vrNo}|${r.slNo}`));
  const inserted = fresh.length ? (await prisma.sfgProduction.createMany({ data: fresh, skipDuplicates: true })).count : 0;

  // A voucher can be corrected in the ERP after it was first seen: the feed wins.
  let updated = 0;
  for (const r of rows) {
    const e = old.get(`${r.vrNo}|${r.slNo}`);
    if (!e) continue;
    // The first Entered time seen is kept: LASTUPDATE moves when the voucher is edited later.
    const enteredAt = e.enteredAt ?? r.enteredAt;
    const same = e.enteredAt?.getTime() === enteredAt?.getTime() && e.vrDate.getTime() === r.vrDate.getTime() && e.godownCode === r.godownCode && e.itemCode === r.itemCode && e.itemName === r.itemName && e.batchNo === r.batchNo && Number(e.qtyKm) === r.qtyKm && e.userCode === r.userCode;
    if (same) continue;
    await prisma.sfgProduction.update({ where: { id: e.id }, data: { ...r, enteredAt } });
    updated++;
  }

  // The Grid entry ID of a drum is its ERP voucher no. Fill only a blank unload time, on the voucher's own date.
  // Read from the table, not the feed: the feed holds 3 days only and a drum can reach the dashboard later.
  let timeFilled = 0;
  const blank = await prisma.drum.findMany({ where: { unloadedAt: null }, select: { gridEntryId: true } });
  const stored = await prisma.sfgProduction.findMany({ where: { vrNo: { in: blank.map((d) => d.gridEntryId) }, enteredAt: { not: null } }, select: { vrNo: true, vrDate: true, enteredAt: true } });
  for (const s of stored) {
    timeFilled += (
      await prisma.drum.updateMany({
        where: { gridEntryId: s.vrNo, unloadedAt: null, unloadDate: s.vrDate },
        data: { unloadedAt: s.enteredAt, unloadTimeSource: "SFG", lastSyncAt: new Date(), updatedBy: "job:SFG" },
      })
    ).count;
  }
  const alerts = timeFilled ? (await runAll("job:SFG")).alerts : 0;

  return {
    rowsRead: raw.length,
    rowsChanged: inserted + updated + timeFilled,
    alerts,
    details: { inserted, updated, timeFilled, unchanged: rows.length - fresh.length - updated, notSioplasProduction: raw.length - rows.length - rejected.length, rejected: rejected.slice(0, 200), rejectedCount: rejected.length },
  };
}
