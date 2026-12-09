import { expect, test } from "vitest";
import { toRecords } from "@/services/sheet-import";
import { BY_KUNTAL, cardMail, cardModel, cardNote, kharagpurKm, km, registerDrums, type DrumState, type ErpStock } from "./transfer-card";

// Drum Register rows as the sheet showed them on 09-Dec-26 (cells as text), plus three made-up drums (T1–T3, FS1) that are still in stock.
const HEAD = ["Grid entry ID", "Line", "Made on", "Prod Order", "MC No", "Party", "Core / conductor", "Drum no", "Drum size", "Length (m)", "Entered by", "Days since made", "Stock status", "Curing done", "Cured on", "Cured by", "Remarks"];
const CESC = "300 SQ. MM. CORE INSULATED 11kv (SIO) (CESC) (IS)";
const JVVNL = "300 SQ. MM. CORE INSULATED 33kv (CCV/IS)";
const row = (id: string, made: string, order: string, party: string, item: string, drum: string, m: string, stock: string, line = "Sioplas 4") => [id, line, made, order, "", party, item, drum, "PROCESS DRUM 2600x1350x1570", m, "", "", stock, "TRUE"];
const REGISTER = [
  HEAD,
  // The eight drums of the wrong card of 09-Dec-26 Rev 1: all Consumed.
  row("PL26N-00639", "28-Nov-2026", "P126Y-00874", "JAIPUR VIDYUT VITRAN NIGAM LIMITED", JVVNL, "906", "2,525", "Consumed"),
  row("PL26N-00495", "24-Nov-2026", "P126Y-00993", "JAKSON LIMITED", "300 SQ. MM. CORE INSULATED 33kv (SIO/GENERAL)", "883TOP", "3,045", "Consumed"),
  row("325387", "09-Oct-2026", "P126Y-00593", "TP WESTERN ODISHA DISTRIBUTION LIMITED", "300 SQ. MM. CORE INSULATED 11kv (TPNODL/GENERAL) (XLPE/SIO)", "882", "5,070", "Consumed"),
  row("326777", "13-Oct-2026", "P126Y-00589", "TP CENTRAL ODISHA DISTRIBUTION LIMITED", "400 SQ. MM. CORE INSULATED 11kv (SIO) (TPSODL - GENERAL)", "883", "3,030", "Consumed"),
  row("327578", "15-Oct-2026", "P126Y-00745", "MONTECARLO LIMITED", "300 SQ. MM. CORE INSULATED 11kv (XLPE/SIO - SBPDCL/GENERAL)", "633", "5,070", "Consumed"),
  row("327649", "15-Oct-2026", "P126Y-00860", "FREE STOCK", "300 SQ. MM. CORE INSULATED 11kv (XLPE/SIOPLASS - SPECIAL)", "887", "500", "Consumed"),
  row("327660", "15-Oct-2026", "P126Y-00745", "MONTECARLO LIMITED", "300 SQ. MM. CORE INSULATED 11kv (XLPE/SIO - SBPDCL/GENERAL)", "DU443", "3,035", "Consumed"),
  row("336108", "14-Nov-2026", "P126Y-00844", "CESC LIMITED", CESC, "879", "4,065", "Consumed"),
  // The only two "In stock": both marked Sent in the app on 18-Nov.
  row("336804", "16-Nov-2026", "P126Y-00844", "CESC LIMITED", CESC, "915", "5,075", "In stock"),
  row("336964", "16-Nov-2026", "P126Y-00844", "CESC LIMITED", CESC, "907", "2,275", "In stock"),
  row("321574", "30-Sep-2026", "P126Y-00823", "GOUTAM MAJHI", "COVERED CONDUCTOR - 70 SQ. MM.(XLPE) (AAAC-7/3.57) - 11 KV (SIO) (GENERAL)", "1021", "6,030", "In stock", "Sioplas 2"),
];
const T = (s: string) => new Date(`${s}+05:30`);
const now = T("2026-12-09T15:00");
const st = (x: Partial<DrumState>): DrumState => ({ sent: false, passedAt: null, status: "MADE", statusLabel: "Made", curingStart: null, expectedReady: null, ...x });
const SENT = new Map([["336804", st({ sent: true, status: "SENT" })], ["336964", st({ sent: true, status: "SENT" })]]);
// The app's stale view of two Consumed drums, as on 09-Dec-26: it must not bring them back.
const STALE = new Map([...SENT, ["PL26N-00639", st({ status: "PASSED", statusLabel: "Passed – ready to send", passedAt: T("2026-12-04T12:00") })], ["PL26N-00495", st({ status: "IN_CURING", statusLabel: "In curing", curingStart: T("2026-11-27T12:57") })]]);
const model = (rows: string[][], app: Map<string, DrumState>, erp: ErpStock[] | null = null, rev = 2) => cardModel({ register: registerDrums(toRecords(rows, "Grid entry ID")), app, erp, dataTime: T("2026-12-09T14:45") }, now, rev);

test("09-Dec-26: none of the eight Consumed drums, and the two CESC drums marked Sent, are on the card", () => {
  const m = model(REGISTER, STALE);
  expect([m.s1, m.s2]).toEqual([[], []]);
  expect(m.lorry).toBe("Lorry to place today: NONE · 0 drums · 0.0 core km");
  expect(m.notes).toEqual(["Marked Sent in the app, but not Consumed in the register (left off the card): drum 915 (Grid ID 336804, CESC LIMITED, P126Y-00844, 5.1 km); drum 907 (Grid ID 336964, CESC LIMITED, P126Y-00844, 2.3 km)."]);
  expect(cardMail(m).text).toBe(
    "Transfer today: 0 drums · 0.0 core km. Lorry to place today: NO.\nNext after curing: 0 drums · 0.0 core km.\nNilanjana: no lorry today. Kuntal: curing and hot set of the section 2 drums. Mukesh and Devika: loading and ERP entry. Shambhu and Jayanta: priority.\nDeepak Goel",
  );
});

// Three drums still at Kharagpur. T1 has the drum number of a Consumed drum (906) and T3 the number of T2.
const STOCK = [
  ...REGISTER,
  row("T1", "06-Dec-2026", "P126Y-00874", "JAIPUR VIDYUT VITRAN NIGAM LIMITED", JVVNL, "906", "2,500", "In stock"),
  row("T2", "07-Dec-2026", "P126Y-00976", "CESC LIMITED", CESC, "880", "5,050", "In stock"),
  row("T3", "08-Dec-2026", "P126Y-00976", "CESC LIMITED", CESC, "880", "5,050", "In stock"),
  row("FS1", "08-Dec-2026", "P126Y-00860", "FREE STOCK", "300 SQ. MM. CORE INSULATED 11kv (XLPE/SIOPLASS - SPECIAL)", "887", "500", ""),
];
const APP = new Map([...SENT, ["T1", st({ status: "PASSED", statusLabel: "Passed – ready to send", passedAt: T("2026-12-08T10:30") })], ["T2", st({ status: "AWAITING_TEST", statusLabel: "Awaiting test", curingStart: T("2026-12-07T13:08"), expectedReady: T("2026-12-10T05:18") })]]);

test("register rule: a drum is its Grid ID; section 1 = passed, section 2 = the rest; FREE STOCK and data problems only in the note", () => {
  const m = model(STOCK, APP);
  expect(m.s1).toEqual([{ i: 1, party: "JAIPUR VIDYUT VITRAN NIGAM LIMITED", order: "P126Y-00874", core: "300 sq mm · 33 kV", drum: "906", size: "2600x1350x1570", km: "2.5", passed: "08-Dec 10:30", wait: "28" }]);
  expect(m.s2).toEqual([
    { i: 1, party: "CESC LIMITED", order: "P126Y-00976", core: "300 sq mm · 11 kV", drum: "880", size: "2600x1350x1570", km: "5.1", made: "07-Dec", status: "Awaiting test", orange: false, start: "07-Dec 13:08", ready: "10-Dec 05:18" },
    { i: 2, party: "CESC LIMITED", order: "P126Y-00976", core: "300 sq mm · 11 kV", drum: "880", size: "2600x1350x1570", km: "5.1", made: "08-Dec", status: "Made", orange: false, start: "–", ready: "–" },
  ]);
  expect(m.lorry).toBe("Lorry to place today: YES · 1 drum · 2.5 core km");
  expect([m.s1Drums, m.s1M, m.s2Drums, m.s2Km, m.erpChecked]).toEqual([1, 2500, 2, "10.1", false]);
  expect(cardMail(m).text.split("\n").slice(0, 2)).toEqual(["Transfer today: 1 drum · 2.5 core km. Lorry to place today: YES.", "Next after curing: 2 drums · 10.1 core km."]);
  const note = cardNote(m)!;
  expect(note.subject).toBe("KGP HT Core Transfer Card – note for Deepak – VERSION 09-Dec-26 / Rev 2");
  expect(note.text.split("\n")).toEqual([
    "FREE STOCK, not on the card:",
    "- drum 887 (Grid ID FS1, FREE STOCK, P126Y-00860, 0.5 km) · Made",
    "Data to check:",
    "- Passed 28 h ago and not sent: drum 906 (Grid ID T1, JAIPUR VIDYUT VITRAN NIGAM LIMITED, P126Y-00874, 2.5 km).",
    "- Marked Sent in the app, but not Consumed in the register (left off the card): drum 915 (Grid ID 336804, CESC LIMITED, P126Y-00844, 5.1 km); drum 907 (Grid ID 336964, CESC LIMITED, P126Y-00844, 2.3 km).",
    "- Drum number 880 is on 2 drums that are not Consumed: Grid IDs T2, T3.",
  ]);
  expect(cardNote(model([HEAD, STOCK[13]], new Map()))).toBeNull(); // a clean card: no note
});

test("ERP rule: made (higher of ERP and Grid) − transferred; above 0.2 km → newest drums first; no drum → Kuntal confirms", () => {
  expect(kharagpurKm({ coreItem: "", prodKm: 30.42, iltiKm: 30.42 }, 34.485)).toBeCloseTo(4.065); // CESC item on 09-Dec-26
  const erp: ErpStock[] = [
    // Register: 21.515 km made (5 drums); ERP: 26 made, 20 transferred → 6 km at Kharagpur → T3 (5.05) then T2.
    { coreItem: CESC, prodKm: 26, iltiKm: 20 },
    // All transferred: T1 is "In stock" in the register only.
    { coreItem: JVVNL, prodKm: 5.025, iltiKm: 5.025 },
    // In ERP only: no register row at all.
    { coreItem: "300 SQ. MM. CORE INSULATED 11kv (SIO) (IS/CPDL)", prodKm: 49.446, iltiKm: 19.186 },
  ];
  const m = model(STOCK, APP, erp);
  expect(m.s1).toEqual([]);
  expect(m.s2.map((r) => [r.party, r.order, r.drum, r.km, r.status])).toEqual([
    ["CESC LIMITED", "P126Y-00976", "880", "5.1", "Awaiting test"],
    ["CESC LIMITED", "P126Y-00976", "880", "5.1", "Made"],
    ["to confirm", "to confirm", "–", "30.3", BY_KUNTAL],
  ]);
  expect([m.s2Drums, m.s2ToConfirm, m.s2Km, m.erpChecked]).toEqual([2, 1, "40.4", true]);
  expect(m.free).toEqual(["drum 887 (Grid ID FS1, FREE STOCK, P126Y-00860, 0.5 km) · Made"]); // not in the ERP feed: the register decides
  expect(m.notes.slice(0, 2)).toEqual([
    "ERP shows nothing at Kharagpur for 300 SQ. MM. CORE INSULATED 33kv (CCV/IS), but the register has 1 drum not Consumed: drum 906 (Grid ID T1, JAIPUR VIDYUT VITRAN NIGAM LIMITED, P126Y-00874, 2.5 km).",
    "300 SQ. MM. CORE INSULATED 11kv (SIO) (IS/CPDL): ERP shows 30.3 km at Kharagpur with no matching drum in the register.",
  ]);
  expect(cardMail(m).text.split("\n")[1]).toBe(`Next after curing: 2 drums · 40.4 core km. ${BY_KUNTAL} for 1 of the lines.`);
  // One drum covers the quantity: the older one stays off and is reported.
  const one = model(STOCK, APP, [{ coreItem: CESC, prodKm: 25, iltiKm: 20 }, erp[1]]);
  expect(one.s2.map((r) => r.made)).toEqual(["08-Dec"]);
  expect(one.notes).toContain(`${CESC}: ERP shows 5.0 km at Kharagpur, the register has more drums not Consumed: drum 880 (Grid ID T2, CESC LIMITED, P126Y-00976, 5.1 km).`);
});

test("km: one decimal, half up; unknown length says so", () => {
  expect([km(5050), km(null)]).toEqual(["5.1", "to confirm"]);
});
