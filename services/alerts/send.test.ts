import { expect, test, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const { whatsAppType } = await import("./send");

test("only Rakhi's messages are voice", () => {
  expect(whatsAppType("Rakhi")).toBe("whatsapp_voice");
  expect(whatsAppType(" rakhi Agarwal")).toBe("whatsapp_voice");
  expect(whatsAppType("Mukesh")).toBe("whatsapp_text");
  expect(whatsAppType("Rakhimuddin")).toBe("whatsapp_text");
});
