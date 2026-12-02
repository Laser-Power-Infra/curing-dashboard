import { expect, test } from "vitest";
import { cardMail, cardModel, km } from "./transfer-card";

const T = (s: string) => new Date(`${s}+05:30`);
const now = T("2026-11-30T13:15");

test("section 1: oldest pass first, waiting in whole hours, totals summed in metres then rounded", () => {
  const m = cardModel(
    [
      { party: "JAKSON LIMITED", prodOrders: ["P126Y-00993"], core: "300 sq mm · 33 kV", drumNo: "904", lengthM: 2522, passedAt: T("2026-11-30T12:00") },
      { party: null, prodOrders: ["P1", "P2"], core: "300 sq mm · 33 kV", drumNo: "912", lengthM: 2540, passedAt: T("2026-11-28T12:00") },
      { party: "X", prodOrders: [], core: "", drumNo: "1", lengthM: null, passedAt: T("2026-11-30T13:00") },
    ],
    [],
    now,
    1,
  );
  expect(m.s1.map((r) => [r.drum, r.party, r.order, r.km, r.passed, r.wait])).toEqual([
    ["912", "Party not linked", "P1, P2", "2.5", "28-Nov 12:00", "49"],
    ["904", "JAKSON LIMITED", "P126Y-00993", "2.5", "30-Nov 12:00", "1"],
    ["1", "X", "", "to confirm", "30-Nov 13:00", "0"],
  ]);
  expect(m.s1Km).toBe("5.1"); // 5,062 m → 5.1, not 2.5 + 2.5
  expect(m.lorry).toBe("Lorry to place today: YES · 3 drums · 5.1 core km");
  expect(m.cardDate).toBe("30-Nov-26");
  expect(m.generatedAt).toBe("30-Nov-26 13:15");
});

test("no drums to send: NONE, and the mail still goes with the values", () => {
  const m = cardModel([], [{ party: "J", core: "c", drumNo: "910", lengthM: 2500, unloadDate: new Date("2026-11-20T00:00:00Z"), status: "MADE", statusLabel: "Made", curingStart: null }], now, 2);
  expect(m.lorry).toBe("Lorry to place today: NONE · 0 drums · 0.0 core km");
  expect(m.s2[0]).toMatchObject({ made: "20-Nov", status: "Made", start: "–" });
  expect(cardMail(m)).toEqual({
    subject: "KGP HT Core Transfer Card – VERSION 30-Nov-26 / Rev 2",
    text: "Transfer today: 0 drums · 0.0 core km\nLorry to place today: NONE\nNext to transfer: 1 drums · 2.5 core km\nDeepak Goel",
  });
});

test("section 2 order: failed, awaiting test, in curing, made; then oldest made first", () => {
  const row = (drumNo: string, status: string, day: string) => ({ party: "P", core: "c", drumNo, lengthM: 1000, unloadDate: new Date(`${day}T00:00:00Z`), status, statusLabel: status, curingStart: null });
  const m = cardModel([], [row("a", "MADE", "2026-11-20"), row("b", "IN_CURING", "2026-11-25"), row("c", "FAILED", "2026-11-24"), row("d", "MADE", "2026-11-10"), row("e", "AWAITING_TEST", "2026-11-26")], now, 1);
  expect(m.s2.map((r) => r.drum)).toEqual(["c", "e", "b", "d", "a"]);
  expect(km(0)).toBe("to confirm");
});
