import { expect, test } from "vitest";
import { cardMail, cardModel, cardNote, km, s2Count, type CuringRow, type StockDrum } from "./transfer-card";

const T = (s: string) => new Date(`${s}+05:30`);
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const now = T("2026-12-09T15:00");
const CPDL = "300 SQ. MM. CORE INSULATED 11kv (SIO) (IS/CPDL)";
const drum = (drumNo: string, made: string, kmQty: number, x: Partial<StockDrum> = {}): StockDrum => ({ itemCode: "MS0700240", itemName: CPDL, drumNo, km: kmQty, madeOn: D(made), gridEntryId: null, party: "", prodOrder: "", drumSize: "", ...x });
const row = (lotNo: string, drumNo: string, start: string, status: string, statusLabel: string, x: Partial<CuringRow> = {}): CuringRow => ({ lotNo, drumNo, km: null, start: T(start), end: null, sent: status === "SENT", passedAt: null, status, statusLabel, expectedReady: null, ...x });

// ERP stock of the Sioplas 4 WIP godown and the Curing Log as they stood on 09-Dec-26; the MD's own Rev 2 of that day is the sample.
const CP = { party: "CHANDIGARH POWER DISTRIBUTION LTD", prodOrder: "P126Y-00948" };
const STOCK = [
  drum("897TOP", "2026-12-08", 5.05, CP),
  drum("883", "2026-12-07", 5.04, CP),
  drum("889", "2026-12-07", 5.02, CP),
  drum("907TOP", "2026-12-07", 5.05, CP),
  drum("884", "2026-12-09", 5.05, CP),
  drum("878", "2026-12-08", 5.05, CP),
  drum("433BOT", "2026-12-01", 0.72, { itemCode: "MS0700176", itemName: "300 SQ. MM. CORE INSULATED 11kv (SIO) (IS)" }),
];
const CURING = [
  // Older drums with the same numbers, sent long ago: they are not these drums.
  row("491", "883", "2026-11-28T12:57", "SENT", "Sent"),
  row("492", "907", "2026-11-28T18:09", "SENT", "Sent"),
  row("504", "433", "2026-12-04T02:31", "SENT", "Sent"),
  row("513", "889", "2026-12-07T13:08", "IN_CURING", "In curing"),
  row("514", "889", "2026-12-07T13:08", "AWAITING_TEST", "Awaiting test", { km: 5.05, end: T("2026-12-08T01:18"), expectedReady: T("2026-12-10T05:08") }),
  row("515", "883", "2026-12-07T15:10", "AWAITING_TEST", "Awaiting test", { km: 5.05, end: T("2026-12-08T02:33") }),
  row("516", "907", "2026-12-08T03:09", "AWAITING_TEST", "Awaiting test", { km: 5.05, end: T("2026-12-08T11:47") }),
  row("517", "878", "2026-12-08T11:54", "AWAITING_TEST", "Awaiting test", { km: 5.04, end: T("2026-12-08T22:24") }),
  row("518", "897", "2026-12-09T00:10", "AWAITING_TEST", "Awaiting test", { km: 5.05, end: T("2026-12-09T08:53") }),
  row("519", "884", "2026-12-09T09:16", "IN_CURING", "In curing", { km: 5.05 }),
];
const model = (stock: StockDrum[], curing: CuringRow[], dataTime = T("2026-12-09T14:30")) => cardModel({ stock, curing, dataTime }, now, 3);

test("09-Dec-26 matches the MD's card: six drums by curing end with Curing Log number, length and dates, then the stock with no drum", () => {
  const m = model(STOCK, CURING);
  expect(m.s1).toEqual([]);
  expect(m.s2.map((r) => `${r.drum} | ${r.km} | ${r.made} | ${r.status}`)).toEqual([
    "889 | 5.1 | 07-Dec | Cured 08-Dec 01:18 · hot set test pending",
    "883 | 5.1 | 07-Dec | Cured 08-Dec 02:33 · hot set test pending",
    "907 | 5.1 | 08-Dec | Cured 08-Dec 11:47 · hot set test pending",
    "878 | 5.0 | 08-Dec | Cured 08-Dec 22:24 · hot set test pending",
    "897 | 5.1 | 09-Dec | Cured 09-Dec 08:53 · hot set test pending",
    "884 | 5.1 | 09-Dec | In curing since 09-Dec 09:16 · then hot set test",
    "to be confirmed by Kuntal | 0.7 | – | ERP shows 0.72 km at Kharagpur; no drum found",
  ]);
  expect(m.s2[0]).toEqual({ i: 1, party: "CHANDIGARH POWER DISTRIBUTION LTD", order: "P126Y-00948", core: "300 sq mm · 11 kV", drum: "889", size: "–", km: "5.1", made: "07-Dec", status: "Cured 08-Dec 01:18 · hot set test pending", orange: false, start: "07-Dec 13:08", ready: "10-Dec 05:08" });
  expect([m.s2[6].party, m.s2[6].order]).toEqual(["Order to be confirmed (item MS0700176)", "to confirm"]);
  expect([m.lorry, s2Count(m), m.s2Km, m.s2M, m.toConfirm, m.dataTime]).toEqual(["Lorry to place today: NONE · 31.0 core km is at Kharagpur, but no drum has passed the hot set test yet", "6 drums + 1 line to be confirmed", "31.0", 30980, 0, "09-Dec-26 14:30"]);
  expect(m.notes).toEqual(['Marked Sent in the app, but still in ERP stock at Kharagpur (on the card as "to be confirmed by Kuntal"): drum 433BOT (300 sq mm · 11 kV, made 01-Dec-26, 0.7 km).']);
  expect(cardMail(m).text).toBe(
    "Transfer today: 0 drums · 0.0 core km. Lorry to place today: NO.\nNext after curing: 6 drums + 1 line to be confirmed · 31.0 core km.\nNilanjana: no lorry today. Kuntal: curing and hot set of the section 2 drums, and the drum and order of the stock with no drum found. Mukesh and Devika: loading and ERP entry. Shambhu and Jayanta: priority.\nDeepak Goel",
  );
});

test("passed → section 1 with party, order and size from the dashboard's drum; FREE STOCK, small items and data problems stay off the card", () => {
  const known = { gridEntryId: "PL26D-00199", party: "CHANDIGARH POWER DISTRIBUTION LTD", prodOrder: "P126Y-00948,P126Y-00949", drumSize: "PROCESS DRUM 2600x1350x1570" };
  const m = model(
    [
      drum("883", "2026-12-07", 5.04, known),
      drum("883", "2026-12-08", 2.5, { ...known, gridEntryId: "PL26D-00300" }), // the same number on a second drum
      drum("887", "2026-12-08", 0.5, { party: "FREE STOCK" }),
      drum("433BOT", "2026-12-01", 0.15, { itemCode: "MS0700176", itemName: "300 SQ. MM. CORE INSULATED 11kv (SIO) (IS)" }), // 0.2 km or less of the item
    ],
    [row("515", "883", "2026-12-07T15:10", "PASSED", "Passed – ready to send", { passedAt: T("2026-12-08T10:30") }), row("520", "887", "2026-12-08T20:00", "FAILED", "Failed")],
    T("2026-12-09T08:30"),
  );
  // shortcut in the rule: both 883 drums share lot 515, because the older one is still in stock; the note below asks the MD to look.
  expect(m.s1[0]).toEqual({ i: 1, party: "CHANDIGARH POWER DISTRIBUTION LTD", order: "P126Y-00948, P126Y-00949", core: "300 sq mm · 11 kV", drum: "883", size: "2600x1350x1570", km: "5.0", passed: "08-Dec 10:30", wait: "28" });
  expect([m.s1Drums, m.s2Drums, m.toConfirm, m.lorryFlag]).toEqual([2, 0, 0, "YES"]);
  expect(m.free).toEqual(["drum 887 (300 sq mm · 11 kV, made 08-Dec-26, 0.5 km, FREE STOCK) · Failed"]);
  expect(m.notes.filter((n) => n.startsWith("Passed 28 h ago and not sent"))).toHaveLength(2);
  expect(m.notes.some((n) => n.startsWith("Drum number 883 is on 2 drums in ERP stock at Kharagpur"))).toBe(true);
  expect(m.notes.at(-1)).toBe("The ERP stock on this card is 6 h old: the hourly feed from the factory did not arrive.");
  expect(cardMail(m).text.split("\n")[0]).toBe("Transfer today: 2 drums · 7.5 core km. Lorry to place today: YES.");
  expect(cardNote(m)!.text.startsWith("FREE STOCK, not on the card:\n- drum 887")).toBe(true);
});

test("km – one decimal, half up; 1 drum is singular", () => {
  expect([km(5.05), km(2.525), km(0)]).toEqual(["5.1", "2.5", "0.0"]);
  const m = model([drum("884", "2026-12-09", 5.05)], [row("519", "884", "2026-12-09T09:16", "PASSED", "Passed – ready to send", { passedAt: T("2026-12-09T14:00") })]);
  expect(m.lorry).toBe("Lorry to place today: YES · 1 drum · 5.1 core km");
  expect(cardNote(model([drum("884", "2026-12-09", 5.05, { party: "X" })], []))).toBeNull();
});
