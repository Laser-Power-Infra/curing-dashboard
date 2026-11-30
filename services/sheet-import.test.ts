import { expect, test } from "vitest";
import { checkEntry, collapseSamples, parseCsv, sheetDate, sheetNumber, sheetTime, toRecords } from "./sheet-import";
import { itemSize, unloadTimeOf } from "./sheet-import";

test("parseCsv – quoted commas, doubled quotes, newlines in a cell", () => {
  expect(parseCsv('a,"6,030","say ""hi""","two\nlines"\r\nb,,\n')).toEqual([["a", "6,030", 'say "hi"', "two\nlines"], ["b", "", ""]]);
});

test("toRecords – finds the header row, skips blank rows, keeps the sheet row number", () => {
  const recs = toRecords([["title"], ["Lot No", " Drum "], ["176", "1214"], ["", ""], ["177", "1212"]], "Lot No");
  expect(recs).toEqual([{ "Lot No": "176", Drum: "1214", _row: "3" }, { "Lot No": "177", Drum: "1212", _row: "5" }]);
  expect(() => toRecords([["x"]], "Lot No")).toThrow();
});

test("sheetDate, sheetTime, sheetNumber", () => {
  expect(sheetDate("05-Aug-26")).toBe("2026-08-05");
  expect(sheetDate("30-Sep-2026")).toBe("2026-09-30");
  expect(sheetDate("06-Aug-26 16:50")).toBe("2026-08-06");
  expect(sheetDate("31-Feb-26")).toBeNull();
  expect(sheetDate("")).toBeNull();
  expect(sheetTime("2:50 pm")).toBe("14:50");
  expect(sheetTime("12:05 am")).toBe("00:05");
  expect(sheetTime("12:05 PM")).toBe("12:05");
  expect(sheetTime("3:44")).toBe("03:44");
  expect(sheetTime("25:00")).toBeNull();
  expect(sheetNumber("6,030")).toBe(6030);
  expect(sheetNumber("")).toBeNull();
});

test("collapseSamples – the sheet's Test Result rule", () => {
  const s = (lot: string, drum: string, result: string, testType = "First") => ({ lot, drum, testType, result });
  // Own samples win over the rest of the lot.
  expect(collapseSamples([s("1", "A", "Pass"), s("1", "B", "Fail")], "1", "A").result).toBe("PASS");
  // No sample for this drum → the whole lot's samples decide; one Fail is a Fail.
  expect(collapseSamples([s("1", "B", "Pass"), s("1", "C", "Fail")], "1", "A").result).toBe("FAIL");
  // A retest replaces the first test.
  expect(collapseSamples([s("1", "A", "Fail"), s("1", "A", "Pass", "Retest")], "1", "A").result).toBe("PASS");
  // Nothing measured → no result.
  expect(collapseSamples([s("1", "A", "Incomplete")], "1", "A").result).toBeNull();
  expect(collapseSamples([s("2", "A", "Pass")], "1", "A")).toEqual({ used: [], result: null });
});

test("checkEntry – entered result against the limits (hot set 175 %, permanent set 15 %)", () => {
  expect(checkEntry("FAIL", 65.3, 9.5)).toBe(true); // within limits but marked Fail
  expect(checkEntry("FAIL", 84.65, 36.3)).toBe(false); // a real fail
  expect(checkEntry("FAIL", 65.3, null)).toBe(false); // a value is missing: nothing to compare
  expect(checkEntry("PASS", 107.8, 10.15)).toBe(false);
  expect(checkEntry("PASS", 175, 15)).toBe(false); // the limit itself passes
  expect(checkEntry("PASS", 175.1, null)).toBe(true);
  expect(checkEntry("PASS", null, 15.5)).toBe(true);
  expect(checkEntry("PASS", null, null)).toBe(false);
});

test("unloadTimeOf – a time column, a time after the date in Made on, or none", () => {
  expect(unloadTimeOf({ "Made on": "25-Nov-2026" })).toBeNull();
  expect(unloadTimeOf({ "Made on": "25-Nov-2026 2:30 pm" })).toBe("14:30");
  expect(unloadTimeOf({ "Made on": "25-Nov-2026 09:05" })).toBe("09:05");
  expect(unloadTimeOf({ "Made on": "25-Nov-2026 09:05", "Unload time": "10:15" })).toBe("10:15");
});

test("itemSize – size and voltage from the item name", () => {
  expect(itemSize("300 SQ. MM. CORE INSULATED 33kv (SIO/GENERAL)")).toEqual({ sizeSqMm: 300, voltageKv: 33 });
  expect(itemSize("COVERED CONDUCTOR - 100 SQ. MM. (AAAC) - 11 KV")).toEqual({ sizeSqMm: 100, voltageKv: 11 });
  expect(itemSize("630 SQ. MM. COMPACT CONDUCTOR - IS")).toEqual({ sizeSqMm: 630, voltageKv: null });
});
