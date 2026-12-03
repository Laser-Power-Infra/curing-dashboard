import { beforeAll, expect, test } from "vitest";
import { alertIdFromToken, alertToken, answerTaps, openTap, type AnswerTap } from "./alert-link";

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret";
});

test("a link opens only its own alert", () => {
  const t = alertToken("abc123");
  expect(alertIdFromToken(t)).toBe("abc123");
  expect(alertIdFromToken(t.replace("abc123", "abc124"))).toBeNull();
  expect(alertIdFromToken(`${t}x`)).toBeNull();
  expect(alertIdFromToken("abc123")).toBeNull();
  expect(alertIdFromToken(`${t}.more`)).toBeNull();
});

test("stored taps are read back, junk dropped", () => {
  const ok = { answer: "ACK", at: "2026-12-01T10:00:00Z", note: null };
  expect(answerTaps([ok, { answer: "NOPE", at: "x" }, null, { answer: "HELP" }])).toEqual([ok]);
  expect(answerTaps({})).toEqual([]);
});

test("a comment goes to the tap of its own button, once", () => {
  const taps: AnswerTap[] = [{ answer: "ACK", at: "a", note: "seen" }, { answer: "HELP", at: "b", note: null }];
  expect(openTap(taps, "HELP")).toBe(taps[1]);
  expect(openTap(taps, "ACK")).toBeUndefined(); // already has its comment
  expect(openTap(taps, "DONE")).toBeUndefined(); // not tapped
});
