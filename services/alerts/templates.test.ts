import { expect, test } from "vitest";
import { boilerEntryText } from "./templates";

test("boiler entry message is one spoken paragraph naming the fuel, or saying it is not written yet", () => {
  const e = { date: new Date("2026-12-01T00:00:00Z"), time: "14:18", shift: "Afternoon", tank1C: "90", tank2C: 87, tank3C: null, fuel: "Wood", operator: "Pravas", remarks: null };
  expect(boilerEntryText(e)).toBe(
    "Boiler Temp Log mein nayi entry aayi hai. 1 December ko dopahar 2 baj kar 18 minute, Afternoon shift mein boiler ki reading li gayi. " +
      "Boiler abhi Wood par chal raha hai. Water tank ka temperature: Tank 1 ka 90 degree, Tank 2 ka 87 degree aur Tank 3 ki reading nahi hai. " +
      "Yeh reading Pravas ne li hai.",
  );
  const blank = boilerEntryText({ ...e, time: "00:00", fuel: null, operator: null, remarks: "Pump check" });
  expect(blank).toContain("raat 12 baje");
  expect(blank).toContain("Wood par chal raha hai ya Diesel par, yeh sheet mein abhi nahi likha hai.");
  expect(blank).toMatch(/Operator ka naam nahi likha hai\. Remark mein likha hai: Pump check\.$/);
});
