// How to Use – for the plant team (guide 6.11, 12.7). Limits and the alert table come from live settings.
import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { viewer } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { fmtDuration } from "@/lib/format";
import { Card, Chip, EmptyState, PageHeader, Table } from "@/components/ui";
import { StatusChip } from "@/components/ui/server";
import type { AlertTrigger } from "@/generated/prisma/enums";
import { TRIGGER_LABEL } from "@/lib/alert-labels";
import { getT } from "@/lib/i18n";

const A = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="font-medium text-blue-700 underline">{children}</Link>;
// Guidelines §3: the seven stages (the step bar on every card) and the WhatsApp alert when a stage is late.
const JOURNEY: [string, string, string, string][] = [
  ["Drum unloaded", "Sioplas 3 or 4 · time from ERP", "6-hour clock starts", "Unload time from ERP / SFG dashboard"],
  ["Loaded in curing tank", "Within 6 h of unload", "Not in tank: escalation ladder", "6 h Kuntal · 8 h Mukesh · 12 h Kamlesh + MD"],
  ["Curing running", "Recipe hours · tank ≥ 90 °C", "Under-cured / temp low / no end time", "Kuntal + Mukesh · next day MD"],
  ["Curing done", "Test due = end + wait hours", "Boiler reading missed", "Pravatranjan · next shift Mukesh"],
  ["Hot set test", "Lab enters Pass / Fail", "Test result late", "+2 h Suvajit · +6 h Mukesh · +24 h MD"],
  ["Passed (Fail → re-cure)", "Fail = hold, new curing row", "Test failed", "Suvajit + Mukesh · no re-cure 24 h → MD"],
  ["Requisition → Sent", "Kharagpur → Polypark", "Passed, requisition not raised", "Prasenjit, Mukesh, Kamlesh, Kuntal · 48 h MD"],
];
/** A translated sentence with {name} slots filled by links, chips or bold words, so the whole sentence is one dictionary entry. */
const rich = (text: string, parts: Record<string, ReactNode>) =>
  text.split(/(\{\w+\})/).map((p, i) => <Fragment key={i}>{(i % 2 && parts[p.slice(1, -1)]) || p}</Fragment>);
const Steps = ({ children }: { children: ReactNode }) => <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-800">{children}</ol>;

export default async function HelpPage() {
  await viewer();
  const [s, rules, t] = await Promise.all([
    getSettings(),
    prisma.escalationRule.findMany({ where: { active: true }, include: { recipients: true }, orderBy: [{ trigger: "asc" }, { level: "asc" }] }),
    getT(),
  ]);
  const limit = fmtDuration(s.curingStartLimitHours);
  const grace = fmtDuration(s.testOverdueGraceHours);
  const statuses: [string, string][] = [
    ["MADE", t("Drum is unloaded from the line. It is not in curing yet, but still within {limit}.", { limit })],
    ["MISSING", t("More than {limit} since unload and still no curing entry. Load it and enter it now.", { limit })],
    ["IN_CURING", t("Curing has started and has not ended yet.")],
    ["AWAITING_TEST", t("Curing has ended. The hot set test is not entered yet.")],
    ["TEST_OVERDUE", t("No test result {grace} after the test was due.", { grace })],
    ["FAILED", t("The hot set test failed. The drum is on hold. It must be re-cured and pass before it can be sent.")],
    ["PASSED", t("The hot set test passed. The drum is ready to go to Polypark.")],
    ["REQUISITION_RAISED", t("The drum is on a transfer requisition, not yet dispatched.")],
    ["SENT", t("The drum has been dispatched to Polypark.")],
    ["DATA_ERROR", t("The dashboard cannot tell which curing entry belongs to which drum. A person must link them.")],
    ["NOT_CURING_ITEM", t("Compact or bare conductor. It is not cured, so it is left out of every list and count.")],
    ["LATE", t("Missing drum tracker: the drum did go into curing, but more than {limit} after unload.", { limit })],
    ["CURED", t("Missing drum tracker: the drum went into curing within {limit}.", { limit })],
    ["UNDER_CURED", t("Curing ended before the approved hours of the recipe.")],
    ["NO_RECIPE", t("There is no approved recipe in use for this compound and product.")],
  ];
  const triggers = [...new Set(rules.map((r) => r.trigger))] as AlertTrigger[];
  const levels = [...new Set(rules.map((r) => r.level))].sort();

  return (
    <>
      <PageHeader title={t("How to use")} sub={t("A short guide for the plant team.")} />
      <div className="grid max-w-4xl gap-4">
        <Card title={t("Drum journey and alert triggers")}>
          <p className="mb-3 text-sm text-slate-700">{t("Every drum moves through seven stages – the same steps as the bar on every drum card. On the right: the WhatsApp alert that goes out when that stage is late (one per person, per drum, per level).")}</p>
          <ol className="space-y-2">
            {JOURNEY.map(([stage, stageSub, alert, alertSub], i) => (
              <li key={stage} className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-md border border-st-green bg-green-50 px-3 py-2 text-center">
                  <div className="text-sm font-semibold text-green-900">{i + 1}. {t(stage)}</div>
                  <div className="text-xs text-green-800">{t(stageSub)}</div>
                </div>
                <div className={`rounded-md border px-3 py-2 text-center ${i === 0 ? "border-slate-300 bg-slate-100" : "border-st-red bg-red-50"}`}>
                  <div className={`text-sm font-semibold ${i === 0 ? "text-slate-800" : "text-red-900"}`}>{t(alert)}</div>
                  <div className={`text-xs ${i === 0 ? "text-slate-600" : "text-red-800"}`}>{t(alertSub)}</div>
                </div>
              </li>
            ))}
          </ol>
        </Card>
        <Card title={t("The {limit} rule", { limit })}>
          <p className="text-sm text-slate-800">
            {rich(t("Every insulated core or covered conductor drum from Sioplas 3 and 4 must be {rule}. If it is not, it shows as {chip} on {link} and WhatsApp alerts start. A drum stays on that list until it has a curing entry. Nothing is ever deleted."), {
              rule: <strong>{t("in curing within {limit} of unloading", { limit })}</strong>,
              chip: <StatusChip status="MISSING" />,
              link: <A href="/tracker">{t("Missing drums")}</A>,
            })}
          </p>
        </Card>

        <Card title={t("What each status means")}>
          <dl className="grid gap-2 text-sm">
            {statuses.map(([status, text]) => (
              <div key={status} className="grid gap-1 sm:grid-cols-[13rem_1fr]">
                <dt><StatusChip status={status} /></dt>
                <dd className="text-slate-800">{text}</dd>
              </div>
            ))}
            <div className="grid gap-1 sm:grid-cols-[13rem_1fr]">
              <dt><Chip>{t("time unknown")}</Chip></dt>
              <dd className="text-slate-800">
                {t("We know the date the drum was unloaded but not the time. The {limit} check cannot be done for it, so it never shows as Missing and no alert is sent. It still needs its curing entry.", { limit })}
              </dd>
            </div>
          </dl>
        </Card>

        <Card title={t("Enter a curing row (curing team)")}>
          <Steps>
            <li>{rich(t("Open {link} and tap {button}."), { link: <A href="/curing">{t("Curing log")}</A>, button: <strong>{t("New curing entry")}</strong> })}</li>
            <li>{t("Choose the drum from the list of drums waiting for curing. Check the drum no, line and unload time. The same drum no can come twice in a day, so pick the right one.")}</li>
            <li>{t("Choose the tank or autoclave and the compound. The start time is now; change it if curing started earlier.")}</li>
            <li>{t("The approved hours and the expected end time are shown from the recipe. Save.")}</li>
          </Steps>
        </Card>

        <Card title={t("End curing (curing team)")}>
          <Steps>
            <li>{rich(t("In {link}, find the drum that is {chip} and tap {button}."), { link: <A href="/curing">{t("Curing log")}</A>, chip: <StatusChip status="IN_CURING" />, button: <strong>{t("End curing")}</strong> })}</li>
            <li>{t("Enter the end time and the visual check.")}</li>
            <li>{rich(t("If the hours are less than the approved hours you will see an {chip} warning before you save. Hours, deviation and the test due time are worked out by the dashboard. You never type them."), { chip: <StatusChip status="UNDER_CURED" /> })}</li>
          </Steps>
        </Card>

        <Card title={t("Enter a hot set test (lab)")}>
          <Steps>
            <li>{rich(t("Open {link}. Drums are listed by test due time; overdue ones are marked."), { link: <A href="/tests">{t("Hot set test")}</A> })}</li>
            <li>{rich(t("Enter the sample end, readings and {result}. The result you enter is final. The dashboard does not work it out from the percentages."), { result: <strong>{t("Result: Pass or Fail")}</strong> })}</li>
            <li>{t("Fail puts the drum on hold. It must be cured again (a new curing row) and tested again.")}</li>
          </Steps>
        </Card>

        <Card title={t("Enter a boiler reading (boiler team)")}>
          <Steps>
            <li>{rich(t("Open {link}. Today and the current shift are already chosen."), { link: <A href="/boiler">{t("Boiler log")}</A> })}</li>
            <li>{t("Choose the boiler, enter temperature and pressure, and save. One reading for each boiler in each shift.")}</li>
            <li>{rich(t("A red {missing} box means that shift ended with no reading. Tap the box to fill it."), { missing: <strong>{t("Missing")}</strong> })}</li>
          </Steps>
        </Card>

        <Card title={t("Raise a requisition (transfer team)")}>
          <Steps>
            <li>{rich(t("Open {link}. It lists passed drums, oldest first."), { link: <A href="/transfers">{t("Ready to send")}</A> })}</li>
            <li>{rich(t("Tick the drums that are going and tap {button}. You get a requisition number; open it to print or share."), { button: <strong>{t("Raise requisition")}</strong> })}</li>
            <li>{rich(t("When the drums leave Kharagpur, tap {button}. All drums on it become {chip}."), { button: <strong>{t("Mark dispatched")}</strong>, chip: <StatusChip status="SENT" /> })}</li>
            <li>{t("Failed drums are shown separately and cannot be ticked.")}</li>
          </Steps>
        </Card>

        <Card title={t("Who gets which WhatsApp alert, and when")}>
          {!rules.length ? (
            <EmptyState>{t("No alert levels are set up yet.")}</EmptyState>
          ) : (
            <Table>
              <thead>
                <tr><th>{t("Alert")}</th>{levels.map((l) => <th key={l}>{t("Level {n}", { n: l })}</th>)}</tr>
              </thead>
              <tbody>
                {triggers.map((tr) => (
                  <tr key={tr}>
                    <td className="font-medium">{t(TRIGGER_LABEL[tr])}</td>
                    {levels.map((l) => {
                      const r = rules.find((x) => x.trigger === tr && x.level === l);
                      return <td key={l} className="min-w-44">{r ? <>{r.description}<div className="text-xs text-slate-600">{r.recipients.map((p) => p.name).join(", ") || t("nobody set")}</div></> : "–"}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p className="mt-3 text-sm text-slate-800">
            {rich(t("Each person gets one message per drum per level. Alerts stop as soon as the problem is fixed, for example when the drum gets its curing entry. Every message is listed on {link}."), { link: <A href="/alerts">{t("Alerts")}</A> })}
          </p>
        </Card>

        <Card title={t("Test mode")}>
          <p className="text-sm text-slate-800">
            {rich(t("Test mode is {state} now. While it is on, WhatsApp alerts go only to the test numbers and start with [TEST]; plant staff and the MD do not get them. It is switched off only after the MD has seen the test results and approved live alerts."), { state: <strong>{t(s.testMode ? "ON" : "OFF")}</strong> })}
          </p>
        </Card>
      </div>
    </>
  );
}
