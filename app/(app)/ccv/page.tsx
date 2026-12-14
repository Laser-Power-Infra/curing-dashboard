// CCV line messages (MD's CCV WhatsApp addendum, 14-Dec-2026, option A): a read-only panel over the Google Sheet
// "CCV WhatsApp Log". Reference only – it changes no drum, feeds no rule and sends nothing. The rules are in lib/ccv.ts.
import Link from "next/link";
import { can, viewer } from "@/lib/auth";
import { fmtDateOnly, parseDateOnly } from "@/lib/format";
import { CCV_SHEET, filterMessages, gapsIn, KEYWORDS, oldestOf, parseMessages, runLog } from "@/lib/ccv";
import { readTab } from "@/services/google-sheets";
import { Banner, Button, Card, Chip, EmptyState, Field, Input, LinkButton, PageHeader, SEG, segItem, type Tone } from "@/components/ui";
import { one, qs, type SP } from "@/components/drums/shared";
import { getT } from "@/lib/i18n";

// shortcut: at most this many messages drawn (newest first); narrow the dates to see older ones, add paging if that gets tiresome.
const CAP = 200;
const RUNS_SHOWN = 5;
const day = (iso: string | null | undefined) => fmtDateOnly(parseDateOnly(iso));
const PHOTO_TONE: Record<string, Tone> = { read: "green", pending: "amber", unreadable: "red" };

export default async function CcvPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [user, t, sp] = await Promise.all([viewer(), getT(), searchParams]);
  const title = t("CCV line messages");
  if (!can(user, "ccvFeed"))
    return (
      <>
        <PageHeader title={title} />
        <Banner>{t("Only the MD, the production head and the admin can see the CCV line messages.")}</Banner>
      </>
    );

  const keyword = KEYWORDS.find((k) => k === one(sp.kw));
  const from = parseDateOnly(one(sp.from)) ? one(sp.from) : undefined;
  const to = parseDateOnly(one(sp.to)) ? one(sp.to) : undefined;
  const q = one(sp.q);
  const filters = { kw: keyword, from, to, q };

  // shortcut: the sheet is read on every page view (two calls, a few hundred rows); cache it if the page gets slow.
  let all, log;
  try {
    const [messages, runs] = await Promise.all([readTab(CCV_SHEET, "Messages"), readTab(CCV_SHEET, "Run Log")]);
    all = parseMessages(messages);
    log = runLog(runs);
  } catch (e) {
    return (
      <>
        <PageHeader title={title} />
        <Banner tone="red">{t("The CCV WhatsApp Log sheet could not be read: {error}", { error: e instanceof Error ? e.message : String(e) })}</Banner>
      </>
    );
  }
  const found = filterMessages(all, { keyword, from, to, q });
  const shown = found.slice(0, CAP);
  const gaps = gapsIn(from, to);
  const oldest = oldestOf(all);
  const pending = all.filter((m) => /^pending$/i.test(m.photoStatus)).length;

  return (
    <div className="space-y-4">
      <PageHeader title={title} sub={t("Read-only copy of the CCV WhatsApp group archive – curing-related messages only.")} />

      <Banner>
        <strong>{t("For reference only.")}</strong> {t("This is the CCV line group, not the curing tanks. The archive is not complete, so nothing here changes a drum or sends an alert.")}
      </Banner>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          { label: t("Last successful update"), value: log.lastOk?.at ?? "–", sub: log.last && log.last !== log.lastOk ? t("Last run {at}: {result}", { at: log.last.at, result: log.last.result }) : "" },
          { label: t("Oldest message covered"), value: oldest ? day(oldest) : "–", sub: t("Nothing before this is in the archive") },
          { label: t("Messages in the archive"), value: all.length, sub: t("{n} about curing words", { n: filterMessages(all, {}).length }) },
          { label: t("Photos not read yet"), value: pending, sub: t("Shown as Pending, never with a reading") },
        ].map((x) => (
          <div key={x.label} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
            <div className="text-xs font-medium text-slate-600">{x.label}</div>
            <div className="font-(family-name:--font-outfit) text-xl font-bold tabular-nums text-slate-900">{x.value}</div>
            <div className="text-xs text-slate-600">{x.sub}</div>
          </div>
        ))}
      </div>

      {gaps.length > 0 && (
        <Banner tone="red">
          <strong>{t(from || to ? "Not archived in these dates:" : "Gaps in the archive – messages of these times are not archived:")}</strong>
          <ul className="mt-1 list-disc pl-5">
            {gaps.map((g) => (
              <li key={g.from}>{g.label}</li>
            ))}
          </ul>
        </Banner>
      )}

      <nav aria-label={t("Keyword")} className={SEG}>
        {[undefined, ...KEYWORDS].map((k) => (
          <Link key={k ?? "all"} href={`/ccv${qs({ ...filters, kw: k })}`} aria-current={k === keyword ? "page" : undefined} className={segItem(k === keyword)}>
            {k ?? t("All curing words")}
          </Link>
        ))}
      </nav>

      <form action="/ccv" className="flex flex-wrap items-end gap-3">
        {keyword && <input type="hidden" name="kw" value={keyword} />}
        <Field id="from" label={t("From")}><Input id="from" name="from" type="date" defaultValue={from} /></Field>
        <Field id="to" label={t("To")}><Input id="to" name="to" type="date" defaultValue={to} /></Field>
        <Field id="q" label={t("Search in messages")}><Input id="q" name="q" type="search" defaultValue={q} /></Field>
        <Button>{t("Show")}</Button>
        {(from || to || q) && <LinkButton variant="secondary" href={`/ccv${qs({ kw: keyword })}`}>{t("Clear")}</LinkButton>}
      </form>

      <Card title={found.length > CAP ? t("Messages – newest {n} of {total}", { n: CAP, total: found.length }) : t("Messages ({n})", { n: found.length })}>
        {shown.length === 0 ? (
          <EmptyState>{t(gaps.length && (from || to) ? "No message found. Part of these dates is not archived (see above)." : "No curing-related message for this choice.")}</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((m) => {
              const status = m.photoStatus.toLowerCase();
              return (
                <li key={m.id} className="flex flex-col gap-1 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                    <span className="font-mono tabular-nums text-slate-900">{m.date ? day(m.date) : t("date not recovered")} · {m.time ?? t("time not recovered")}</span>
                    <span className="font-medium text-slate-900">{m.sender}</span>
                    <Chip>{m.type}</Chip>
                    {m.photoStatus && <Chip tone={PHOTO_TONE[status] ?? "grey"}>{t("Photo: {status}", { status: m.photoStatus })}</Chip>}
                  </div>
                  {m.text && <p className="whitespace-pre-wrap text-slate-900">{m.text}</p>}
                  {m.photoReading && <p className="whitespace-pre-wrap text-slate-700"><span className="font-medium">{t("Photo reading:")}</span> {m.photoReading}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title={t("Archive run log (last {n} runs)", { n: Math.min(RUNS_SHOWN, log.runs.length) })}>
        {log.runs.length === 0 ? (
          <EmptyState>{t("No archive run is logged.")}</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {log.runs.slice(0, RUNS_SHOWN).map((r) => (
              <li key={r.at} className="py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono tabular-nums text-slate-900">{r.at}</span>
                  <Chip tone={/^ok\b/i.test(r.result) ? "green" : "amber"}>{r.result || "–"}</Chip>
                  <span className="text-xs text-slate-600">{t("{n} messages added", { n: r.added || "0" })}</span>
                </div>
                {r.notes && <p className="mt-1 text-xs leading-5 text-slate-600">{r.notes}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
