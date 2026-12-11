import { expect, test } from "vitest";
import { toRecords } from "@/services/sheet-import";
import { cardFileName, cardMail, cardModel, hotSetRows, km, logRows, type CardInput } from "./transfer-card";

// The Curing Log as it stood on 08-Dec-26 15:00 IST (the MD's acceptance sample, guide v2 §4.10), cells as the sheet shows them.
const HEAD = ["Lot No", "Core Production Date", "Product", "Voltage (auto)", "Type N/IS (auto)", "Core Drum No", "Length (m)", "Insulation Thickness (mm) (auto)", "XLPE Compound", "Chamber / Tank", "Curing Type (auto)", "Curing Start Date", "Curing Start Time", "Curing End Date", "Curing End Time", "Planned Curing Hrs (auto)", "Actual Curing Hrs (auto)", "Hours Deviation (auto)", "Time Check (auto)", "Visual Check", "Test Due (auto)", "Test Result (auto)", "Sent Date", "Lot Status (auto)", "Remarks", "MD Remarks"];
const row = (lot: string, made: string, product: string, drum: string, m: string, start: [string, string], due: string, sent: string, status: string) => {
  const r = Array<string>(HEAD.length).fill("");
  [r[0], r[1], r[2], r[5], r[6], r[11], r[12], r[20], r[22], r[23]] = [lot, made, product, drum, m, start[0], start[1], due, sent, status];
  return r;
};
const IS11 = "3C X 300 SQMM 11KV (IS)";
const LOG = [
  HEAD,
  row("470", "15-Nov-26", IS11, "912", "4060", ["15-Nov-26", "9:19 pm"], "No recipe", "19-Nov-26", "Sent"), // drum no reused later
  row("446", "30-Oct-26", "100 SQMM 11KV (IS)", "1213", "5080", ["30-Oct-26", "2:50 am"], "31-Oct-26 03:50", "", "Failed – hold / re-cure"), // covered conductor: not HT core
  row("499", "01-Dec-26", "3C X 300 SQMM 33KV (IS)", "906", "2525", ["02-Dec-26", "1:00 am"], "No recipe", "05-Dec-26", "Sent"),
  row("506", "04-Dec-26", IS11, "914", "3535", ["04-Dec-26", "5:10 pm"], "07-Dec-26 09:45", "", "Failed – hold / re-cure"),
  row("507", "04-Dec-26", IS11, "886", "3505", ["04-Dec-26", "6:20 pm"], "07-Dec-26 11:02", "", "Failed – hold / re-cure"),
  row("508", "05-Dec-26", "3C X 300 SQMM 11KV (N)", "711", "4040", ["05-Dec-26", "1:50 am"], "06-Dec-26 12:39", "", "Failed – hold / re-cure"),
  row("509", "05-Dec-26", "3C X 300 SQMM 11KV (N)", "908", "3880", ["05-Dec-26", "6:10 am"], "06-Dec-26 14:57", "", "Passed – ready to send"),
  row("510", "05-Dec-26", IS11, "912", "4036", ["05-Dec-26", "7:18 am"], "07-Dec-26 19:27", "", "Failed – hold / re-cure"),
  row("511", "06-Dec-26", IS11, "880", "5050", ["06-Dec-26", "11:00 pm"], "09-Dec-26 16:49", "", "Awaiting test"),
  row("512", "06-Dec-26", IS11, "879", "5050", ["06-Dec-26", "11:31 pm"], "09-Dec-26 21:05", "", "Awaiting test"),
  row("513", "06-Dec-26", IS11, "904", "5075", ["06-Dec-26", "11:51 am"], "09-Dec-26 17:26", "", "Awaiting test"),
  row("514", "07-Dec-26", IS11, "889", "5050", ["07-Dec-26", "1:08 pm"], "10-Dec-26 05:18", "", "Awaiting test"),
  row("515", "07-Dec-26", IS11, "883", "5050", ["07-Dec-26", "3:10 pm"], "10-Dec-26 06:33", "", "Awaiting test"),
  row("516", "08-Dec-26", IS11, "907", "5050", ["08-Dec-26", "3:09 am"], "10-Dec-26 15:47", "", "Awaiting test"),
  row("517", "08-Dec-26", IS11, "878", "5030", ["08-Dec-26", "11:54 am"], "", "", "In curing"),
];
const sample = (date: string, lot: string, drum: string, result: string) => {
  const r = Array<string>(17).fill("");
  [r[0], r[1], r[2], r[16]] = [date, lot, drum, result];
  return r;
};
const HOT = [
  [" ", "Lot No", "Core Drum No", "Product (auto)", "Sample End", "Layer", "Test Type", "Tested By", "Load (gm)", "Hot Set Elongation (mm)", "Permanent Set (mm)", "Sample Cut / Broke", "Hot Set % – entered (Polypark / old data)", "Perm Set % – entered (Polypark / old data)", "Hot Set % (auto) – max 175", "Permanent Set % (auto) – max 15", "Result (auto)"],
  sample("06-Dec-26", "509", "908", "Pass"),
  sample("06-Dec-26", "509", "908", "Pass"),
  sample("06-Dec-26", "510", "912", "Fail"),
];
const T = (s: string) => new Date(`${s}+05:30`);
const now = T("2026-12-08T15:00");
const input = (log = LOG, parties = new Map<string, string>()): CardInput => ({
  log: logRows(toRecords(log, "Core Drum No")),
  hotSet: hotSetRows(toRecords(HOT, "Lot No")),
  parties,
  cutoffDate: new Date("2026-11-01T00:00:00Z"),
  productPattern: "^\\s*[13]\\s*C\\s*X",
  dataTime: T("2026-12-08T14:45"),
});

test("the MD's sample card of 08-Dec-26: section 1 = drum 908, 3.9 km; section 2 = 11 drums, 50.5 km", () => {
  const m = cardModel(input(), now, 1);
  expect(m.s1).toEqual([{ i: 1, party: "Party not linked", order: "–", core: "300 sq mm · 11 kV", drum: "908", lot: "509", km: "3.9", passed: "06-Dec", wait: "2" }]);
  expect(m.lorry).toBe("Lorry to place today: YES · 1 drums · 3.9 core km");
  expect(m.s2.map((r) => [r.drum, r.lot, r.km, r.made, r.status, r.orange, r.start, r.due])).toEqual([
    ["914", "506", "3.5", "04-Dec", "Failed – hold / re-cure", true, "04-Dec 17:10", "–"],
    ["886", "507", "3.5", "04-Dec", "Failed – hold / re-cure", true, "04-Dec 18:20", "–"],
    ["711", "508", "4.0", "05-Dec", "Failed – hold / re-cure", true, "05-Dec 01:50", "–"],
    ["912", "510", "4.0", "05-Dec", "Failed – hold / re-cure", true, "05-Dec 07:18", "–"],
    ["904", "513", "5.1", "06-Dec", "Awaiting test", false, "06-Dec 11:51", "09-Dec 17:26"],
    ["880", "511", "5.1", "06-Dec", "Awaiting test", false, "06-Dec 23:00", "09-Dec 16:49"],
    ["879", "512", "5.1", "06-Dec", "Awaiting test", false, "06-Dec 23:31", "09-Dec 21:05"],
    ["889", "514", "5.1", "07-Dec", "Awaiting test", false, "07-Dec 13:08", "10-Dec 05:18"],
    ["883", "515", "5.1", "07-Dec", "Awaiting test", false, "07-Dec 15:10", "10-Dec 06:33"],
    ["907", "516", "5.1", "08-Dec", "Awaiting test", false, "08-Dec 03:09", "10-Dec 15:47"],
    ["878", "517", "5.0", "08-Dec", "In curing", false, "08-Dec 11:54", "–"],
  ]);
  expect([m.s2Drums, m.s2Km, m.s2M]).toEqual([11, "50.5", 50471]); // metres summed first, then rounded
  expect([m.cardDate, m.generatedAt, m.dataTime]).toEqual(["08-Dec-26", "08-Dec-26 15:00", "08-Dec-26 14:45"]);
  expect(cardFileName(m)).toBe("KGP_HT_Core_Transfer_Card_V08Dec-R1.pdf");
});

test("09-Dec-26: section 2 as the MD wrote it in his mail of 10-Dec-26 – party from column AA, Curing Log length, date and drum no, Test due", () => {
  const CPDL = "Chandigarh Power Distribution Ltd";
  const r = (lot: string, made: string, drum: string, m: string, start: [string, string], due: string, sent: string, status: string, order: string) => [...row(lot, made, IS11, drum, m, start, due, sent, status), order];
  const log = [
    [...HEAD, "Prod Order"],
    r("513", "06-Dec-26", "904", "5075", ["06-Dec-26", "11:51 am"], "09-Dec-26 17:26", "09-Dec-26", "Sent", "P126Y-00948"), // Sent Date filled → off the card
    r("514", "07-Dec-26", "889", "5050", ["07-Dec-26", "1:08 pm"], "10-Dec-26 05:18", "", "Awaiting test", "P126Y-00948"),
    r("515", "07-Dec-26", "883", "5050", ["07-Dec-26", "3:10 pm"], "10-Dec-26 06:33", "", "Awaiting test", "P126Y-00948"),
    r("516", "08-Dec-26", "907", "5050", ["08-Dec-26", "3:09 am"], "10-Dec-26 15:47", "", "Awaiting test", "P126Y-00948"),
    r("517", "08-Dec-26", "878", "5030", ["08-Dec-26", "11:54 am"], "11-Dec-26 02:24", "", "Awaiting test", "P126Y-00948"),
    r("518", "09-Dec-26", "897", "5050", ["09-Dec-26", "12:10 am"], "11-Dec-26 12:53", "", "Awaiting test", "P126Y-00948"),
    r("519", "09-Dec-26", "884", "5050", ["09-Dec-26", "9:16 am"], "", "", "In curing", ""),
  ];
  const m = cardModel(input(log, new Map([["P126Y-00948", CPDL]])), T("2026-12-09T15:00"), 3);
  expect(m.s2.map((x) => [x.party, x.core, x.drum, x.lot, x.km, x.made, x.status, x.start, x.due])).toEqual([
    [CPDL, "300 sq mm · 11 kV", "889", "514", "5.1", "07-Dec", "Awaiting test", "07-Dec 13:08", "10-Dec 05:18"],
    [CPDL, "300 sq mm · 11 kV", "883", "515", "5.1", "07-Dec", "Awaiting test", "07-Dec 15:10", "10-Dec 06:33"],
    [CPDL, "300 sq mm · 11 kV", "907", "516", "5.1", "08-Dec", "Awaiting test", "08-Dec 03:09", "10-Dec 15:47"],
    [CPDL, "300 sq mm · 11 kV", "878", "517", "5.0", "08-Dec", "Awaiting test", "08-Dec 11:54", "11-Dec 02:24"],
    [CPDL, "300 sq mm · 11 kV", "897", "518", "5.1", "09-Dec", "Awaiting test", "09-Dec 00:10", "11-Dec 12:53"],
    ["Party not linked", "300 sq mm · 11 kV", "884", "519", "5.1", "09-Dec", "In curing", "09-Dec 09:16", "–"],
  ]);
  expect([m.s1, m.s2Drums, m.s2Km, m.lorry]).toEqual([[], 6, "30.3", "Lorry to place today: NONE · 0 drums · 0.0 core km"]);
});

test("party: from the prod order; an order the HT core sheet does not have says so", () => {
  const withOrder = (order: string) => [[...HEAD, "Prod Order"], [...row("509", "05-Dec-26", IS11, "908", "3880", ["05-Dec-26", "6:10 am"], "", "", "Passed – ready to send"), order]];
  const parties = new Map([["P126Y-00993", "JAKSON LIMITED"]]);
  expect(cardModel(input(withOrder("P126Y-00993"), parties), now, 1).s1[0]).toMatchObject({ party: "JAKSON LIMITED", order: "P126Y-00993" });
  expect(cardModel(input(withOrder("P126Y-1"), parties), now, 1).s1[0]).toMatchObject({ party: "Order not in HT core sheet", order: "P126Y-1" });
});

test("one row per drum: the highest lot wins; no pass sample → to confirm, sorted last", () => {
  const log = [
    HEAD,
    row("520", "08-Dec-26", IS11, "900", "", ["", ""], "", "", "Passed – ready to send"),
    row("327-1", "02-Nov-26", IS11, "908", "1000", ["02-Nov-26", "1:00 am"], "", "", "Failed – hold / re-cure"),
    row("509", "05-Dec-26", IS11, "908", "3880", ["05-Dec-26", "6:10 am"], "", "", "Passed – ready to send"),
    row("300", "31-Oct-26", IS11, "777", "1000", ["31-Oct-26", "1:00 am"], "", "", "Awaiting test"), // made before the cut-off date
  ];
  const m = cardModel(input(log), now, 2);
  expect(m.s1.map((r) => [r.drum, r.lot, r.km, r.passed, r.wait])).toEqual([["908", "509", "3.9", "06-Dec", "2"], ["900", "520", "to confirm", "to confirm", "–"]]);
  expect(m.s2).toEqual([]);
  expect(m.s1Km).toBe("3.9"); // a length "to confirm" is not counted
});

test("no drums to send: NONE, and the mail still goes with the values", () => {
  const m = cardModel(input([HEAD]), now, 2);
  expect(m.lorry).toBe("Lorry to place today: NONE · 0 drums · 0.0 core km");
  expect(cardMail(m)).toEqual({
    subject: "KGP HT Core Transfer Card – VERSION 08-Dec-26 / Rev 2",
    text: "Transfer today: 0 drums · 0.0 core km\nLorry to place today: NONE\nNext to transfer: 0 drums · 0.0 core km\nDeepak Goel",
  });
  expect(km(5050)).toBe("5.1"); // round half up
});
