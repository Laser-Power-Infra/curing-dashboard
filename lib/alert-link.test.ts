import { beforeAll, expect, test } from "vitest";
import { alertIdFromToken, alertToken } from "./alert-link";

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
