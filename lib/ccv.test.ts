// Acceptance tests of the CCV WhatsApp addendum (14-Dec-2026) §5.7, for option A.
import { expect, test } from "vitest";
import { filterMessages, gapsIn, maskPhone, oldestOf, parseMessages, runLog } from "./ccv";

const HEAD = ["Message ID", "Date", "Time", "Sender", "Phone", "Type", "Text / Caption", "Photo reading", "Photo status", "Captured at"];
const rows = [
  HEAD,
  ["m1", "10/11/2026", "04:18", "Kuntal", "+91 70012 75745", "Text", "Drum No 2000/313 changed", "", "", "10-Nov-26 05:00"],
  ["m2", "12-Nov-26", "", "(name not captured)", "+91 83178 33974", "Photo", "tube touch not ok", "Gauge 4.2", "Pending", ""],
  ["m3", "12-Nov-26", "14:50", "Mukesh", "", "Photo", "Leakage near tank", "Leak at joint 3", "Read", ""],
  ["m4", "13-Nov-26", "09:00", "Mukesh", "", "Text", "Good morning all", "", "", ""],
  ["m1", "10-Nov-26", "4:18 am", "Kuntal", "", "Text", "Drum No 2000/313 changed", "", "", ""],
];

test("each Message ID once; date and time read, a blank time stays unknown", () => {
  const m = parseMessages(rows);
  expect(m.map((x) => x.id)).toEqual(["m1", "m2", "m3", "m4"]);
  expect(m[0]).toMatchObject({ date: "2026-11-10", time: "04:18" });
  expect(m[1].time).toBeNull();
});

test("a Pending photo never shows a reading; a Read one does", () => {
  const m = parseMessages(rows);
  expect(m[1]).toMatchObject({ photoStatus: "Pending", photoReading: null });
  expect(m[2].photoReading).toBe("Leak at joint 3");
});

test("phone numbers are masked, and never stand in full for a missing name", () => {
  expect(maskPhone("+91 83178 33974")).toBe("••••••74");
  const m = parseMessages(rows);
  expect(m[1].sender).toBe("••••••74");
  expect(JSON.stringify(m)).not.toMatch(/33974|75745/);
});

test("only curing-related messages, newest first; keyword, date range and text narrow them", () => {
  const m = parseMessages(rows);
  expect(filterMessages(m, {}).map((x) => x.id)).toEqual(["m3", "m2", "m1"]);
  expect(filterMessages(m, { keyword: "drum" }).map((x) => x.id)).toEqual(["m1"]);
  expect(filterMessages(m, { from: "2026-11-11", to: "2026-11-12" }).map((x) => x.id)).toEqual(["m3", "m2"]);
  expect(filterMessages(m, { q: "mukesh" }).map((x) => x.id)).toEqual(["m3"]);
  // A hidden reading cannot be found by search either.
  expect(filterMessages(m, { q: "gauge" })).toEqual([]);
});

test("a date in a known gap is reported as not archived", () => {
  expect(gapsIn("2026-11-16", "2026-11-16").map((g) => g.label)).toEqual([expect.stringContaining("16-Nov 01:37")]);
  expect(gapsIn("2026-11-01", "2026-11-05")).toHaveLength(1);
  expect(gapsIn("2026-11-20", "2026-11-25")).toEqual([]);
  expect(gapsIn()).toHaveLength(2);
});

test("run log: newest first, the last run and the last successful one", () => {
  const log = runLog([
    ["Run at (IST)", "Browser used", "Result", "Messages added", "Photos read", "Oldest message covered", "Notes"],
    ["15/11/2026 18:20", "Browser 1", "OK", "2", "0", "", ""],
    ["17/11/2026 19:15", "Browser 1", "Partial - WhatsApp history limit", "64", "3", "", "gap"],
  ]);
  expect(log.last).toMatchObject({ at: "17/11/2026 19:15", added: "64" });
  expect(log.lastOk?.at).toBe("15/11/2026 18:20");
  expect(runLog([]).last).toBeNull();
});

test("oldest message covered; a changed header row is an error, not an empty panel", () => {
  expect(oldestOf(parseMessages(rows))).toBe("2026-11-10");
  expect(() => parseMessages([["Date", "Text"]])).toThrow(/Message ID|id/);
});
