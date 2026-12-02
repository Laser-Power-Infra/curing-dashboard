// Language switch (English default, Hindi on request). Shared by server and client code: no server-only imports here.
// Text is written in English in the code and looked up in the Hindi dictionary; a missing entry shows the English.
// Placeholders: t("{n} drums", { n: 5 }). Data (drum nos, names, remarks) is never translated.
import { HI } from "./hi";

export type Lang = "en" | "hi";
export type T = (english: string, params?: Record<string, string | number>) => string;

const fill = (s: string, params?: Record<string, string | number>) => (params ? s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : s);

export const translate = (lang: Lang): T => (english, params) => fill(lang === "hi" ? (HI[english] ?? english) : english, params);

/** "Hinglish / English" pairs (lib/labels.ts, STATUS): English half in English; in Hindi the dictionary entry for that English, else the Hindi half. */
export function pick(pair: string, lang: Lang): string {
  const [hi, ...rest] = pair.split(" / ");
  const en = rest.join(" / ");
  if (!en) return translate(lang)(pair);
  return lang === "hi" ? (HI[en] ?? hi) : en;
}

/** Text built in a library function, kept translatable: the English template and its values. Render with t(m.tpl, m.params). */
export type Msg = { tpl: string; params?: Record<string, string | number> };
/** Render a Msg, falling back to the plain English text when the library did not give one. */
export const say = (t: T, m: Msg | undefined, fallback: string) => (m ? t(m.tpl, m.params) : t(fallback));
