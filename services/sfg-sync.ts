/**
 * SFG Dashboard → sfg_production. The job /api/jobs/sfg receives rows of the SFG API table
 * oracle_itx_recent (ERP stock transactions) and keeps the drums received on the Sioplas lines.
 * The SFG API is on the factory LAN, so the scheduler on the company server reads it and POSTs here
 * (docs/scheduler/curing-job.sh).
 * The same call brings "grid": id, date and uploaded_time of the SFG API table grid_production (Work-on-Grid
 * production entries). A drum's numeric Grid entry ID is that row's id; its uploaded time is the drum's unload time.
 * And "stock": the ERP stock report rows of the Sioplas 4 WIP godown, kept as the latest stock at Kharagpur for the ERP check panel on /transfer-card (never on the card).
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

/** Work-on-Grid production entries by row id (= the drum's Grid entry ID): the entry's date and its uploaded time (IST), the drum's unload time. */
// shortcut: the uploaded time is when the operator saved the entry, which can be hours after the drum came off (drum 907, 16-Nov: curing started 7 h before it); use a real unload stamp if Work-on-Grid ever records one.
export function gridTimes(raw: unknown[]) {
  const times = new Map<string, { date: Date; at: Date }>();
  for (const x of raw) {
    const r = (x ?? {}) as Record<string, unknown>;
    const id = str(r.id);
    const date = parseDateOnly(str(r.date));
    const at = parseIstInput(str(r.uploaded_time).replace(" ", "T"));
    if (id && date && at) times.set(id, { date, at });
  }
  return times;
}

/** Settings key of the latest ERP stock at Kharagpur: { at, rows }. The /transfer-card page's ERP check panel reads it; the card itself does not (MD guide v2). */
export const KGP_STOCK_KEY = "feed.kgpStock";
export type KgpStockRow = { itemCode: string; itemName: string; batchNo: string; km: number; prodDate: string };
export type KgpOrder = { itemCode: string; order: string; party: string };

/**
 * The open HT core orders made at Kharagpur (MD's mapping, 09-Dec-2026): production-order rows (oracle_prod_ord_ag_open_mc)
 * whose stage line in input_api (line_id = PORD_NO||MC_NO||SFG_BOM||SFG_CODE) has a Kharagpur HOD and is not marked done.
 * Not read by anything since the card went back to MD guide v2 (11-Dec-2026); a done line is how P126Y-00625 drops out for MS0700240.
 */
export function kgpOrders(orders: unknown[], lines: unknown[]): KgpOrder[] {
  const open = new Set(
    lines.map((x) => (x ?? {}) as Record<string, unknown>).filter((l) => /^(kamalesh|mukesh sharma)/i.test(str(l.hod)) && str(l.done) !== "1").map((l) => str(l.line_id)),
  );
  const out = new Map<string, KgpOrder>();
  for (const x of orders) {
    const r = (x ?? {}) as Record<string, unknown>;
    if (open.has([r.PORD_NO, r.MC_NO, r.SFG_BOM, r.SFG_CODE].map(str).join("||"))) out.set(`${str(r.SFG_CODE)}|${str(r.PORD_NO)}`, { itemCode: str(r.SFG_CODE), order: str(r.PORD_NO), party: str(r.ACC_NAME) });
  }
  return [...out.values()];
}

/** ERP stock report rows (SFG API table oracle_894e5742) → what stands in the Sioplas 4 WIP godown, by drum, in km. */
export function kgpStock(raw: unknown[]): KgpStockRow[] {
  const out: KgpStockRow[] = [];
  for (const x of raw) {
    const r = (x ?? {}) as Record<string, unknown>;
    const km = Number(str(r.YRCLQTY_ENGINE));
    // UM KM: the godown also holds compound and masterbatch, in kg.
    if (str(r.GODOWN_CODE) !== "G0399" || str(r.UM) !== "KM" || !(km > 0) || !str(r.ITEM_CODE)) continue;
    out.push({ itemCode: str(r.ITEM_CODE), itemName: str(r.ITEM_NAME), batchNo: str(r.BATCHNO), km, prodDate: str(r.PROD_DATE).slice(0, 10) });
  }
  return out;
}

export async function sfgSync(body: unknown): Promise<JobResult> {
  const raw = (body as { rows?: unknown } | null)?.rows;
  if (!Array.isArray(raw)) throw new Error('Body must be { "rows": [ … ] }');
  const { rows, rejected } = sfgRows(raw);
  // Optional: a scheduler script from before the Grid times sends only "rows".
  const grid = (body as { grid?: unknown }).grid;
  const times = gridTimes(Array.isArray(grid) ? grid : []);
  // "stock" is sent only when the ERP stock report answered, so an empty list means no stock, not no answer.
  // shortcut: the latest stock is one settings row, no history; give it a table if the card ever needs yesterday's stock.
  const stock = (body as { stock?: unknown }).stock;
  const stockRows = Array.isArray(stock) ? kgpStock(stock) : null;
  const { orders, lines } = body as { orders?: unknown; lines?: unknown };
  if (stockRows) {
    // No order tables in this run = no orders: the card then says "to confirm" rather than print a stale order.
    const value = { at: new Date().toISOString(), rows: stockRows, orders: Array.isArray(orders) && Array.isArray(lines) ? kgpOrders(orders, lines) : [] };
    await prisma.setting.upsert({ where: { key: KGP_STOCK_KEY }, update: { value, updatedBy: "job:SFG" }, create: { key: KGP_STOCK_KEY, value, description: "ERP stock in the Sioplas 4 WIP godown at Kharagpur, by drum (written by the hourly SFG job)", updatedBy: "job:SFG" } });
  }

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

  // The Grid entry ID of a drum is its ERP voucher no, or the id of its Work-on-Grid entry (older drums).
  // Fill only a blank unload time, on the voucher's / entry's own date.
  // Read from the table, not the feed: the feed holds 3 days only and a drum can reach the dashboard later.
  let timeFilled = 0;
  const blank = await prisma.drum.findMany({ where: { unloadedAt: null }, select: { gridEntryId: true } });
  const stored = await prisma.sfgProduction.findMany({ where: { vrNo: { in: blank.map((d) => d.gridEntryId) }, enteredAt: { not: null } }, select: { vrNo: true, vrDate: true, enteredAt: true } });
  const fills = [
    ...stored.map((s) => ({ id: s.vrNo, date: s.vrDate, at: s.enteredAt })),
    ...blank.flatMap((d) => {
      const g = times.get(d.gridEntryId);
      return g ? [{ id: d.gridEntryId, ...g }] : [];
    }),
  ];
  for (const f of fills) {
    timeFilled += (
      await prisma.drum.updateMany({
        where: { gridEntryId: f.id, unloadedAt: null, unloadDate: f.date },
        data: { unloadedAt: f.at, unloadTimeSource: "SFG", lastSyncAt: new Date(), updatedBy: "job:SFG" },
      })
    ).count;
  }
  const alerts = timeFilled ? (await runAll("job:SFG")).alerts : 0;

  return {
    rowsRead: raw.length,
    rowsChanged: inserted + updated + timeFilled,
    alerts,
    details: { inserted, updated, timeFilled, gridRows: times.size, stockRows: stockRows?.length ?? null, unchanged: rows.length - fresh.length - updated, notSioplasProduction: raw.length - rows.length - rejected.length, rejected: rejected.slice(0, 200), rejectedCount: rejected.length },
  };
}
