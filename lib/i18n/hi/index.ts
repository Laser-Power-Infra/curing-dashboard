// The Hindi dictionary: English text as written in the code → Hindi. One file per area so they can be edited side by side.
// Style: Devanagari Hindi, keeping the shop-floor words people say in English (drum, lot, tank, curing, test, pass, fail,
// recipe, boiler, requisition, ERP, WhatsApp, Sioplas, kV) in Latin letters, as in the MD's Control Tower design.
import common from "./common";
import shared from "./shared";
import boiler from "./boiler";
import tracker from "./tracker";
import transfers from "./transfers";
import unload from "./unload";
import login from "./login";
import drums from "./drums";
import curing from "./curing";
import tests from "./tests";
import office from "./office";
import analysis from "./analysis";
import alerts from "./alerts";
import settings from "./settings";
import home from "./home";
import help from "./help";
import timeline from "./timeline";
import card from "./card";
import overrides from "./overrides";

export const HI: Record<string, string> = { ...common, ...shared, ...boiler, ...tracker, ...transfers, ...unload, ...login, ...drums, ...curing, ...tests, ...home, ...help, ...timeline, ...office, ...analysis, ...alerts, ...settings, ...card, ...overrides };
