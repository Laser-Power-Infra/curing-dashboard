"use client";
// Plain-language error state with a retry: no raw error codes (guide 7).
import { useT } from "@/components/i18n";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-white p-8 text-center">
      <p className="text-sm text-slate-800">{t("Couldn't load this page.")}</p>
      <button onClick={reset} className="mt-3 min-h-11 rounded-md bg-blue-700 px-4 text-sm font-medium text-(--on-solid) hover:bg-blue-800">
        {t("Retry")}
      </button>
    </div>
  );
}
