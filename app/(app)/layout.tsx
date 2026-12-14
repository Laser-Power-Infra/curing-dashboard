// Shared shell: top bar (name, search, freshness, user) + grouped left nav. On a phone: a menu button with every page,
// and a bottom tab bar with the five most used (guide 6).
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { viewer, signOut } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { fmtDateOnly, fmtDateTime } from "@/lib/format";
import { NavLinks, ThemeToggle } from "@/components/ui/client";
import { Icon, type IconName } from "@/components/ui/icons";
import { getLang, getT } from "@/lib/i18n";
import { setLang } from "@/actions/lang";

// Guidelines §8 pages, grouped: Home · Curing Control Tower (/timeline) · Failure analysis, then the shop-floor entries, then the office.
const NAV: { group: string; items: { href: string; label: string; icon: IconName; tab?: string }[] }[] = [
  {
    group: "Overview",
    items: [
      { href: "/", label: "Home", icon: "home", tab: "Home" },
      { href: "/timeline", label: "Curing Control Tower", icon: "tower", tab: "Tower" },
      { href: "/analysis", label: "Failure analysis", icon: "chart", tab: "Analysis" },
    ],
  },
  {
    group: "Operations",
    items: [
      { href: "/unload", label: "Unload entry", icon: "unload" },
      { href: "/curing", label: "Curing log", icon: "drop", tab: "Curing" },
      { href: "/boiler", label: "Boiler log", icon: "thermo" },
      { href: "/tests", label: "Hot set test", icon: "flask", tab: "Tests" },
      { href: "/transfers", label: "Ready to send", icon: "truck" },
      { href: "/transfer-card", label: "Transfer card", icon: "card" },
    ],
  },
  {
    group: "Office & Admin",
    items: [
      { href: "/office", label: "Office", icon: "office" },
      { href: "/tracker", label: "Missing drums", icon: "unlink" },
      { href: "/alerts", label: "Alerts", icon: "bell" },
      { href: "/ccv", label: "CCV line messages", icon: "info" },
      { href: "/settings", label: "Settings", icon: "settings" },
      { href: "/help", label: "How to use", icon: "book" },
    ],
  },
];
// Order of the bottom bar on a phone, as in the design.
const TABS = ["/", "/timeline", "/curing", "/tests", "/analysis"];

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const [user, settings, lastSync, latestDrum, lang, t] = await Promise.all([
    viewer(),
    getSettings(),
    prisma.jobRun.findFirst({ where: { job: { in: ["SHEET_SYNC", "W1_DRUM_SYNC"] }, status: "SUCCESS" }, orderBy: { startedAt: "desc" } }),
    prisma.drum.findFirst({ orderBy: [{ unloadDate: "desc" }, { unloadedAt: "desc" }] }),
    getLang(),
    getT(),
  ]);
  const all = NAV.flatMap((g) => g.items);
  const tabs = TABS.map((href) => all.find((n) => n.href === href)!).map((n) => ({ href: n.href, icon: n.icon, label: t(n.tab!) }));
  const groups = NAV.map((g) => (
    <div key={g.group} className="flex flex-col gap-1">
      <span className="px-3 py-1 text-xs font-medium text-slate-600">{t(g.group)}</span>
      <NavLinks items={g.items.map((n) => ({ href: n.href, icon: n.icon, label: t(n.label) }))} />
    </div>
  ));
  const testMode = t("Test mode: WhatsApp alerts go only to the test numbers.");
  const sync = lastSync ? t("Last sync {at}", { at: `${fmtDateTime(lastSync.startedAt)} IST` }) : t("Last sync never");
  const latest = latestDrum ? t("Latest drum {at}", { at: latestDrum.unloadedAt ? fmtDateTime(latestDrum.unloadedAt) : fmtDateOnly(latestDrum.unloadDate) }) : t("Latest drum none");
  const langTo = <input type="hidden" name="lang" value={lang === "hi" ? "en" : "hi"} />;
  const logOut = async () => {
    "use server";
    await signOut({ redirectTo: "/" });
  };
  const quiet = "items-center rounded-md border border-slate-300 bg-white px-3 font-medium whitespace-nowrap text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700";

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50 text-slate-900 print:h-auto print:overflow-visible">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2">{t("Skip to content")}</a>
      <header className="skin relative z-30 shrink-0 border-b border-slate-200 bg-white text-slate-900">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-2.5 md:px-6">
          {/* Desktop: shrink the side menu to icons, or widen it again. The click is handled by the script in app/layout.tsx. */}
          <button type="button" data-nav-toggle aria-label={t("Shrink or widen the menu")} title={t("Shrink or widen the menu")} className={`${quiet} -ml-2 hidden size-9 justify-center border-transparent px-0 text-slate-700 md:flex`}>
            <Icon name="menu" className="size-5" />
          </button>
          <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
            <span className="flex size-8 items-center justify-center rounded-md bg-blue-700 text-(--on-solid)">
              <Icon name="bolt" />
            </span>
            <span className="flex items-baseline gap-2">
              <span className="font-(family-name:--font-outfit) text-base font-semibold text-slate-900">Laser Power &amp; Infra</span>
              <span className="text-xs font-medium text-slate-600">Curing</span>
            </span>
          </Link>
          <form action="/drums" className="relative order-last w-full md:order-none md:ml-3 md:w-64">
            <label htmlFor="q" className="sr-only">{t("Search by drum no, lot no or Grid / ERP ID")}</label>
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-500">
              <Icon name="search" />
            </span>
            <input
              id="q"
              name="q"
              type="search"
              placeholder={t("Drum no, lot no or ERP ID")}
              className="min-h-11 w-full rounded-md border border-slate-200 bg-slate-100 pr-3 pl-9 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-700 focus:ring-2 focus:ring-blue-700 focus:outline-none md:min-h-9 md:text-[13px]"
            />
          </form>

          <div className="ml-auto flex items-center gap-2 md:gap-3">
            {settings.testMode && (
              <span title={testMode} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-amber-900">
                <Icon name="flask" className="size-3.5" />
                {t("Test mode")}
                <span className="sr-only">: {testMode}</span>
              </span>
            )}
            <div className="hidden border-l border-slate-200 pl-3 font-mono text-xs leading-4 whitespace-nowrap text-slate-600 lg:block">
              <div>{sync}</div>
              <div>{latest}</div>
            </div>
            <form action={setLang} className="hidden md:block">
              {langTo}
              <button
                className="flex min-h-9 items-center gap-0.5 rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-blue-700"
                aria-label={t(lang === "hi" ? "Switch to English" : "Switch to Hindi")}
                title={t("Language")}
              >
                <span className={`rounded px-2 py-1 ${lang === "en" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>EN</span>
                <span className={`rounded px-2 py-1 ${lang === "hi" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>हिंदी</span>
              </button>
            </form>
            <ThemeToggle label={t("Switch between light and dark")} />
            {user.email ? (
              <form action={logOut} className="hidden md:block">
                <button className={`${quiet} flex min-h-9 text-xs`} title={user.email}>
                  {user.name} · {t("Sign out")}
                </button>
              </form>
            ) : (
              <Link href="/login" className={`${quiet} hidden min-h-9 text-xs md:flex`}>{t("Sign in")}</Link>
            )}

            {/* Phone: every page, the language, the account and the freshness lines are behind the menu button. */}
            <details className="md:hidden">
              <summary aria-label={t("Menu")} title={t("Menu")} className={`${quiet} flex size-11 cursor-pointer list-none justify-center px-0 [&::-webkit-details-marker]:hidden`}>
                <Icon name="menu" className="size-5" />
              </summary>
              <div className="absolute inset-x-0 top-full z-40 flex max-h-[calc(100dvh-9rem)] flex-col gap-4 overflow-y-auto border-b border-slate-200 bg-white p-4 shadow-lg">
                <nav aria-label="Main" className="flex flex-col gap-4">{groups}</nav>
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
                  <form action={setLang}>
                    {langTo}
                    <button className={`${quiet} flex min-h-11 text-sm`}>{t(lang === "hi" ? "Switch to English" : "Switch to Hindi")}</button>
                  </form>
                  {user.email ? (
                    <form action={logOut}>
                      <button className={`${quiet} flex min-h-11 text-sm`}>{user.name} · {t("Sign out")}</button>
                    </form>
                  ) : (
                    <Link href="/login" className={`${quiet} flex min-h-11 text-sm`}>{t("Sign in")}</Link>
                  )}
                </div>
                <p className="font-mono text-xs leading-5 text-slate-600">
                  {sync}
                  <br />
                  {latest}
                </p>
              </div>
            </details>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav id="side" aria-label="Main" className="skin hidden w-60 shrink-0 flex-col gap-5 overflow-y-auto border-r border-slate-200 bg-white p-4 md:flex">
          {groups}
        </nav>
        <main id="main" className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-slate-50 p-4 pb-24 text-slate-900 md:p-6 print:overflow-visible">{children}</main>
      </div>

      <nav aria-label={t("Menu")} className="skin fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white px-2 py-1 md:hidden">
        <NavLinks tabs items={tabs} />
      </nav>
    </div>
  );
}
