// Small shared component set (guide 8). Server-safe: no hooks here. Client pieces live in ./client.tsx.
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// --- Status chips: colour always comes with a text label (guide 7, 8) -------------------------
export type Tone = "red" | "amber" | "blue" | "green" | "grey";
const TONE: Record<Tone, string> = {
  red: "bg-red-100 text-red-800 border-red-100",
  amber: "bg-amber-100 text-amber-900 border-amber-100",
  // sky, not blue: blue is the accent of the skin (green), and this tone has to stay a real blue
  blue: "bg-sky-100 text-sky-800 border-sky-100",
  green: "bg-green-100 text-green-800 border-green-100",
  grey: "bg-slate-100 text-slate-700 border-slate-100",
};

/** Label and colour for every status value in the schema (DrumStatus, TrackerStatus, TimeCheck, …). */
export const STATUS: Record<string, { label: string; tone: Tone }> = {
  // DrumStatus (guide 5.9)
  MADE: { label: "Bana / Made", tone: "grey" },
  MISSING: { label: "Tank mein nahi / Missing", tone: "red" },
  IN_CURING: { label: "Curing mein / In curing", tone: "blue" },
  AWAITING_TEST: { label: "Test baaki / Awaiting test", tone: "amber" },
  TEST_OVERDUE: { label: "Test mein der / Test overdue", tone: "red" },
  FAILED: { label: "Fail – rokein / Failed – hold / re-cure", tone: "red" },
  PASSED: { label: "Pass – bhejna hai / Passed – ready to send", tone: "green" },
  REQUISITION_RAISED: { label: "Requisition bana / Requisition raised", tone: "blue" },
  SENT: { label: "Bheja / Sent", tone: "grey" },
  DATA_ERROR: { label: "Data galti / Data error", tone: "red" },
  NOT_CURING_ITEM: { label: "Curing nahi / Not a curing item", tone: "grey" },
  // TrackerStatus
  LATE: { label: "Late", tone: "amber" },
  CURED: { label: "Cured on time", tone: "green" },
  // TimeCheck / VisualCheck / TestResult
  OK: { label: "OK", tone: "green" },
  UNDER_CURED: { label: "Kam curing / Under-cured", tone: "amber" },
  NO_RECIPE: { label: "Recipe nahi / No recipe", tone: "red" },
  NOT_OK: { label: "Not OK", tone: "red" },
  PASS: { label: "Pass", tone: "green" },
  FAIL: { label: "Fail", tone: "red" },
  // RequisitionStatus / AlertStatus / RecipeStatus
  RAISED: { label: "Raised", tone: "blue" },
  DISPATCHED: { label: "Dispatched", tone: "grey" },
  RECEIVED: { label: "Received", tone: "grey" },
  CANCELLED: { label: "Cancelled", tone: "grey" },
  QUEUED: { label: "Queued", tone: "amber" },
  SKIPPED: { label: "Not sent – no number", tone: "amber" },
  DRAFT: { label: "Draft", tone: "amber" },
  APPROVED: { label: "Approved", tone: "green" },
  RETIRED: { label: "Retired", tone: "grey" },
  CLOSED: { label: "Closed", tone: "grey" },
};

export function Chip({ tone = "grey", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium", TONE[tone])}>
      {children}
    </span>
  );
}

// --- Buttons: 44 px tap targets (guide 7) -----------------------------------------------------
const BTN = {
  primary: "bg-blue-700 text-(--on-solid) hover:bg-blue-600",
  secondary: "border border-slate-300 bg-white text-slate-900 hover:bg-slate-100",
  danger: "bg-red-700 text-(--on-solid) hover:bg-red-800",
};
export const btnClass = (variant: keyof typeof BTN = "primary") =>
  cx(
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50",
    BTN[variant],
  );

/** Tab strip (period, line, team, …): `<nav className={SEG}>` with `<Link className={segItem(active)}>` inside. */
export const SEG = "flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-md border border-slate-200 bg-slate-100 p-1";
export const segItem = (active: boolean) =>
  cx(
    "flex min-h-11 shrink-0 items-center gap-2 rounded px-3.5 text-sm font-medium whitespace-nowrap transition-colors md:min-h-9",
    "focus-visible:outline-2 focus-visible:outline-blue-700",
    active ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900",
  );

export function Button({ variant, className, ...p }: ComponentProps<"button"> & { variant?: keyof typeof BTN }) {
  return <button {...p} className={cx(btnClass(variant), className)} />;
}
export function LinkButton({ variant, className, ...p }: ComponentProps<typeof Link> & { variant?: keyof typeof BTN }) {
  return <Link {...p} className={cx(btnClass(variant), className)} />;
}

// --- Layout pieces ----------------------------------------------------------------------------
export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl leading-7 font-semibold text-slate-900 md:text-2xl md:leading-8">{title}</h1>
        {sub && <p className="mt-1 text-sm text-slate-600">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, children, className }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:p-5", className)}>
      {title && <h2 className="mb-3 text-base font-semibold text-slate-900">{title}</h2>}
      {children}
    </section>
  );
}

/** KPI tile. Every number is clickable (guide 7): `href` opens the drums behind it. */
export function KpiTile({ label, value, sub, tone = "grey", href }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Tone; href: string }) {
  const ink = { red: "text-red-600", amber: "text-st-amber", blue: "text-slate-900", green: "text-blue-700", grey: "text-slate-900" }[tone];
  return (
    <Link href={href} className="flex h-full min-h-11 flex-col gap-1 rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-blue-600 focus-visible:outline-2 focus-visible:outline-blue-700">
      <div className="text-xs font-medium text-slate-600">{label}</div>
      <div className={cx("font-(family-name:--font-outfit) text-3xl leading-10 font-bold md:text-4xl", ink)}>{value}</div>
      {sub && <div className="font-mono text-xs text-slate-600">{sub}</div>}
    </Link>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">{children}</div>;
}

export function Banner({ tone = "amber", children }: { tone?: Tone; children: ReactNode }) {
  return <div role="status" className={cx("mb-4 rounded-md border px-3 py-2 text-sm", TONE[tone])}>{children}</div>;
}

// --- Table: own scroll area, fixed header, search and a filter on every column (see ./table.tsx) ---
// Use plain <thead>/<tbody>/<tr>/<th>/<td> inside.
export { Table } from "./table";

// --- Form fields: every input has a label (guide 7) ---------------------------------------------
export const inputClass =
  "block min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700 disabled:bg-slate-100";

/** Label + control + hint / error. Put the <input>/<select>/<textarea> as children with id={id}. */
export function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-800">{label}</label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-600">{hint}</p>}
      {error && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  );
}

export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input {...p} className={cx(inputClass, className)} />;
}
export function Select({ className, ...p }: ComponentProps<"select">) {
  return <select {...p} className={cx(inputClass, className)} />;
}
export function Textarea({ className, ...p }: ComponentProps<"textarea">) {
  return <textarea rows={2} {...p} className={cx(inputClass, "py-2", className)} />;
}
