"use client";
import { btnClass } from "@/components/ui";
import { useT } from "@/components/i18n";

export function PrintButton() {
  const t = useT();
  return (
    <button type="button" onClick={() => window.print()} className={btnClass()}>
      {t("Print")}
    </button>
  );
}
