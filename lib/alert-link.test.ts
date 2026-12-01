import { beforeAll, expect, test } from "vitest";
import { alertIdFromToken, alertToken, answerTaps } from "./alert-link";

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
