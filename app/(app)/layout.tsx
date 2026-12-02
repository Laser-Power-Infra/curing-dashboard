// Shared shell: top bar (name, search, freshness, user) + left nav that becomes a bottom tab bar on a phone (guide 6).
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { viewer, signOut } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { fmtDateOnly, fmtDateTime } from "@/lib/format";
import { NavLinks, ThemeToggle } from "@/components/ui/client";
import { getLang, getT } from "@/lib/i18n";
import { setLang } from "@/actions/lang";

// Guidelines §8 pages: Home · Curing Control Tower (/timeline) · Failure analysis · Office (its tables and settings indented under it) · How to use.
const NAV = [
  { href: "/", label: "Home" },
  { href: "/timeline", label: "Curing Control Tower" },
  { href: "/analysis", label: "Failure analysis" },
  { href: "/office", label: "Office" },
  { sub: true, href: "/tracker", label: "Missing drums" },
  { sub: true, href: "/curing", label: "Curing log" },
  { sub: true, href: "/tests", label: "Hot set test" },
  { sub: true, href: "/transfers", label: "Ready to send" },
  { sub: true, href: "/transfer-card", label: "Transfer card" },
  { sub: true, href: "/boiler", label: "Boiler log" },
  { sub: true, href: "/unload", label: "Unload entry" },
  { sub: true, href: "/alerts", label: "Alerts" },
  { sub: true, href: "/settings", label: "Settings" },
  { href: "/help", label: "How to use" },
];

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const [user, settings, lastSync, latestDrum, lang, t] = await Promise.all([
    viewer(),
    getSettings(),
    prisma.jobRun.findFirst({ where: { job: { in: ["SHEET_SYNC", "W1_DRUM_SYNC"] }, status: "SUCCESS" }, orderBy: { startedAt: "desc" } }),
    prisma.drum.findFirst({ orderBy: [{ unloadDate: "desc" }, { unloadedAt: "desc" }] }),
    getLang(),
    getT(),
  ]);
  const nav = NAV.map((n) => ({ ...n, label: t(n.label) }));

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50 text-slate-900 print:h-auto print:overflow-visible">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2">{t("Skip to content")}</a>
      <header className="z-30 shrink-0 border-b border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
          <Link href="/" className="text-sm font-semibold text-slate-900">
            Laser Power &amp; Infra <span className="font-normal text-slate-600">· Curing</span>
          </Link>
          <form action="/drums" className="order-last w-full sm:order-none sm:w-64">
            <label htmlFor="q" className="sr-only">{t("Search by drum no, lot no or Grid / ERP ID")}</label>
            <input id="q" name="q" type="search" placeholder={t("Drum no, lot no or ERP ID")} className="min-h-11 w-full rounded-md border border-slate-300 px-3 text-base sm:text-sm" />
          </form>
          <div className="ml-auto text-right text-xs leading-4 text-slate-600">
            <div>{lastSync ? t("Last sync {at}", { at: `${fmtDateTime(lastSync.startedAt)} IST` }) : t("Last sync never")}</div>
            <div>{latestDrum ? t("Latest drum {at}", { at: latestDrum.unloadedAt ? fmtDateTime(latestDrum.unloadedAt) : fmtDateOnly(latestDrum.unloadDate) }) : t("Latest drum none")}</div>
          </div>
          <form action={setLang}>
            <input type="hidden" name="lang" value={lang === "hi" ? "en" : "hi"} />
            <button
              className="flex min-h-11 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700"
              aria-label={t(lang === "hi" ? "Switch to English" : "Switch to Hindi")}
              title={t("Language")}
            >
              <span className={lang === "en" ? "text-blue-700" : "text-slate-400"}>EN</span>
              <span aria-hidden className="text-slate-300">|</span>
              <span className={lang === "hi" ? "text-blue-700" : "text-slate-400"}>हिंदी</span>
            </button>
          </form>
          <ThemeToggle label={t("Switch between light and dark")} />
          {user.email ? (
            <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
              <button className="min-h-11 rounded-md px-2 text-xs text-slate-700 hover:bg-slate-100" title={user.email}>
                {user.name} · {t("Sign out")}
              </button>
            </form>
          ) : (
            <Link href="/login" className="flex min-h-11 items-center rounded-md px-2 text-xs font-medium text-blue-700 hover:bg-slate-100">{t("Sign in")}</Link>
          )}
        </div>
        {settings.testMode && (
          <div className="border-t border-amber-200 bg-amber-50 px-4 py-1 text-xs font-medium text-amber-900">
            {t("Test mode: WhatsApp alerts go only to the test numbers and are labelled [TEST].")}
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Main" className="hidden w-48 shrink-0 flex-col gap-1 overflow-y-auto border-r border-slate-200 bg-white p-2 md:flex">
          <NavLinks items={nav} />
        </nav>
        <main id="main" className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto p-4 pb-20 md:p-6 print:overflow-visible">{children}</main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex gap-1 overflow-x-auto border-t border-slate-200 bg-white p-1 md:hidden">
        <NavLinks items={nav} />
      </nav>
    </div>
  );
}
