import { expect, test } from "vitest";

// The service file also holds the database part: the client is only built, never connected, here.
process.env.DATABASE_URL ??= "postgres://test";
const { gridTimes, kgpOrders, kgpStock, sfgRows } = await import("./sfg-sync");

test("gridTimes – Grid entry id → entry date and uploaded time (IST, to the minute); unreadable rows are left out", () => {
  const times = gridTimes([
    { id: "335615", date: "2026-11-13", uploaded_time: "2026-11-13 00:17:00" },
    { id: "335616", date: "2026-11-13", uploaded_time: null },
    { id: "", date: "2026-11-13", uploaded_time: "2026-11-13 00:17:00" },
    { id: "335617", date: "13-11-2026", uploaded_time: "2026-11-13 00:17:00" },
    null,
  ]);
  expect([...times]).toEqual([["335615", { date: new Date("2026-11-13T00:00:00Z"), at: new Date("2026-11-13T00:17:00+05:30") }]]);
});

const receipt = { VRNO: "PL26N-00527", SLNO: "1.001", VRDATE: "2026-11-25", TNATURE: "PROD", ITEM_NATURE: "SM", ITEM_CODE: "MS0700260", ITEM_NAME: "300 SQ. MM. CORE INSULATED 33kv (SIO/GENERAL)", GODOWN_CODE: "G0399", BATCHNO: "888", QTYRECD: "2.38", QTYISSUED: "0", USER_CODE: "ADMIN", LASTUPDATE: "2026-11-25 14:07" };

test("sfgRows – keeps Sioplas production receipts, drops other movements, rejects bad rows", () => {
  const { rows, rejected } = sfgRows([
    receipt,
    { ...receipt, SLNO: "2.001", QTYRECD: "0", QTYISSUED: "238" }, // material issued on the same voucher
    { ...receipt, VRNO: "IP26N-1", TNATURE: "ISTI" }, // stock transfer
    { ...receipt, VRNO: "PH26N-1", GODOWN_CODE: "G0224" }, // another machine
    { ...receipt, VRNO: "PL26N-9", VRDATE: "25-11-2026" },
    null,
  ]);
  expect(rows).toEqual([{ vrNo: "PL26N-00527", slNo: "1.001", vrDate: new Date("2026-11-25T00:00:00Z"), godownCode: "G0399", line: "Sioplas 4", itemCode: "MS0700260", itemName: receipt.ITEM_NAME, batchNo: "888", qtyKm: 2.38, userCode: "ADMIN", enteredAt: new Date("2026-11-25T14:07:00+05:30") }]);
  expect(rejected).toEqual([{ vrNo: "PL26N-9", reason: "Voucher date must start with YYYY-MM-DD" }]);
});

test("kgpStock – drums in the Sioplas 4 WIP godown in km; other godowns, kg items and empty lines are left out", () => {
  const line = { ITEM_CODE: "MS0700240", ITEM_NAME: "300 SQ. MM. CORE INSULATED 11kv (SIO) (IS/CPDL)", GODOWN_CODE: "G0399", BATCHNO: "907TOP", UM: "KM", YRCLQTY_ENGINE: "5.05", PROD_DATE: "2026-12-07" };
  expect(kgpStock([line, { ...line, GODOWN_CODE: "G0066" }, { ...line, ITEM_CODE: "MX0100004", UM: "KG", YRCLQTY_ENGINE: "500" }, { ...line, BATCHNO: "878", YRCLQTY_ENGINE: "0" }, null])).toEqual([
    { itemCode: "MS0700240", itemName: line.ITEM_NAME, batchNo: "907TOP", km: 5.05, prodDate: "2026-12-07" },
  ]);
});

test("kgpOrders – an order counts for a core item only while its Kharagpur stage line is open", () => {
  const po = (PORD_NO: string, MC_NO: string, x = {}) => ({ PORD_NO, MC_NO, SFG_BOM: "U1-C0018-3520", SFG_CODE: "MS0700240", ACC_NAME: "CHANDIGARH POWER DISTRIBUTION LTD", ...x });
  const line = (id: string, hod: string, done: string) => ({ line_id: `${id}||U1-C0018-3520||MS0700240`, hod, done });
  expect(
    kgpOrders(
      [po("P126Y-00948", "L126Y-00352"), po("P126Y-00625", "SP26Y-00126"), po("P125Y-01046", "SP25Y-00063"), po("P126Y-00700", "L126Y-00001"), null],
      [line("P126Y-00948||L126Y-00352", "Kamalesh Sharma", "0"), line("P126Y-00625||SP26Y-00126", "Kamalesh Sharma", "1"), line("P126Y-00700||L126Y-00001", "PRASENJIT PATRA", "0")],
    ),
  ).toEqual([{ itemCode: "MS0700240", order: "P126Y-00948", party: "CHANDIGARH POWER DISTRIBUTION LTD" }]);
});
