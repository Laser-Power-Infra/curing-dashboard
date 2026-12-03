"use client";
// Client-side shared pieces: nav links, submit button, form message.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";
import type { ComponentProps } from "react";
import { btnClass } from "@/components/ui";
import { Icon, type IconName } from "@/components/ui/icons";
import { useT } from "@/components/i18n";

/** Nav links with an icon. `tabs` = the phone's bottom bar (icon over a short label); otherwise a row in the side list or the phone menu. */
export function NavLinks({ items, tabs }: { items: { href: string; label: string; icon: IconName }[]; tabs?: boolean }) {
  const path = usePathname();
  return items.map((i) => {
    // "/transfers" must not light up on "/transfer-card": match the whole segment.
    const active = i.href === "/" ? path === "/" : path === i.href || path.startsWith(`${i.href}/`);
    return (
      <Link
        key={i.href}
        href={i.href}
        aria-current={active ? "page" : undefined}
        title={i.label}
        // In the phone menu (a <details>): close it once a page is chosen.
        onClick={(e) => e.currentTarget.closest("details")?.removeAttribute("open")}
        className={
          tabs
            ? `flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md text-xs font-medium focus-visible:outline-2 focus-visible:outline-blue-700 ${active ? "text-blue-700" : "text-slate-600"}`
            : `flex min-h-11 shrink-0 items-center gap-2.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 md:min-h-9 ${
                active ? "bg-green-100 text-green-800" : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              }`
        }
      >
        <Icon name={i.icon} className={tabs ? "size-[22px]" : "size-[18px]"} />
        <span className={tabs ? "max-w-full truncate" : undefined}>{i.label}</span>
      </Link>
    );
  });
}

/** Submit button for a <form action={serverAction}>: disables itself and shows "Saving…" while pending. */
export function SubmitButton({ children, variant, ...p }: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "danger" }) {
  const { pending } = useFormStatus();
  const t = useT();
  return (
    <button type="submit" {...p} disabled={pending || p.disabled} className={`${btnClass(variant)} ${p.className ?? ""}`}>
      {pending ? t("Saving…") : children}
    </button>
  );
}

/**
 * Result shape for server actions used with useActionState:
 *   const [state, action] = useActionState(saveThing, null);
 *   <form action={action}> … <FormMessage state={state} /> <SubmitButton>Save</SubmitButton></form>
 */
export type ActionState = { ok: boolean; message: string; fieldErrors?: Record<string, string> } | null;

export function FormMessage({ state }: { state: ActionState }) {
  if (!state) return null;
  return (
    <p role={state.ok ? "status" : "alert"} className={`text-sm font-medium ${state.ok ? "text-green-700" : "text-red-700"}`}>
      {state.ok && <span className="tick" aria-hidden>✓ </span>}
      {state.message}
    </p>
  );
}

/** Light / dark switch. The click is handled by the script in app/layout.tsx (works before hydration); the icon is swapped by CSS. */
export function ThemeToggle({ label = "Switch between light and dark" }: { label?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-theme-toggle
      className="flex size-11 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700 md:size-9"
    >
      <svg viewBox="0 0 24 24" className="size-5 dark:hidden" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
      </svg>
      <svg viewBox="0 0 24 24" className="hidden size-5 dark:block" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4" />
      </svg>
    </button>
  );
}
