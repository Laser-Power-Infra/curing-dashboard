import { expect, test } from "vitest";
import { boilerEntryText, boilerWeekText } from "./templates";

test("weekly boiler summary counts days, tank range, fuel and names the days with no reading", () => {
  const from = new Date("2026-11-23T00:00:00Z");
  const row = (day: number, t1: number | null, fuel: string | null) => ({ date: new Date(Date.UTC(2026, 10, day)), time: "10:00", shift: null, tank1C: t1, tank2C: 90, tank3C: null, fuel, operator: null, remarks: null });
  const rows = [23, 24, 25, 26, 27, 28].map((d) => row(d, 80 + (d - 23) * 2, "Wood")).concat([row(23, null, "Diesel"), row(24, 91, null)]);
  expect(boilerWeekText(from, rows)).toBe(
    "Boiler Temp Log ka hafte ka summary, 23 November se 29 November tak. 7 mein se 6 din reading li gayi, kul 8 reading. " +
      "Water tank ka temperature: Tank 1 ka average 86 degree, sabse kam 80 aur sabse zyada 91 degree. Tank 2 ka average 90 degree, sabse kam 90 aur sabse zyada 90 degree. Tank 3 ki koi reading nahi hai. " +
      "Boiler 6 baar Wood par aur 1 baar Diesel par chal raha tha. 1 reading mein yeh nahi likha hai ki boiler Wood par tha ya Diesel par. 29 November ko koi reading nahi li gayi.",
  );
  expect(boilerWeekText(from, [])).toBe("Boiler Temp Log ka hafte ka summary, 23 November se 29 November tak. Is hafte ek bhi reading nahi li gayi.");
});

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
