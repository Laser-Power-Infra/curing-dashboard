"use client";
// Client side of the language switch: the root layout passes the language down; client components call useT().
import { createContext, useContext, type ReactNode } from "react";
import { translate, type Lang } from "@/lib/i18n/core";

const LangContext = createContext<Lang>("en");

export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);
/** In a client component: const t = useT(); t("Save") */
export const useT = () => translate(useContext(LangContext));
