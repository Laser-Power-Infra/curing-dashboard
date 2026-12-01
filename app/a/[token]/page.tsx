// The answer page behind the link in a rule alert: Received / Action taken / Need help + a note.
// Outside the (app) group on purpose: no login, the signed link is the proof (lib/alert-link.ts).
// Each answer can be given ANSWER_LIMIT times; then its button is locked (enforced in actions/alert-response.ts).
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { alertIdFromToken, ANSWER_LIMIT, answerTaps, type Answer } from "@/lib/alert-link";
import { TRIGGER_LABEL } from "@/lib/alert-labels";
import { fmtDateTime } from "@/lib/format";
import { Chip } from "@/components/ui";
import { respondToAlert } from "@/actions/alert-response";

export const metadata: Metadata = { title: "Alert reply", robots: { index: false } };

const CHOICES: { answer: Answer; icon: string; label: string; done: string; btn: string }[] = [
  { answer: "ACK", icon: "✅", label: "Received", done: "Received", btn: "bg-green-700 hover:bg-green-800" },
  { answer: "DONE", icon: "🛠", label: "Action taken", done: "Action taken", btn: "bg-blue-700 hover:bg-blue-800" },
  { answer: "HELP", icon: "🙋", label: "Need help", done: "Need help – sent up to the next level", btn: "bg-red-700 hover:bg-red-800" },
];
const CARD = "rounded-xl border border-slate-200 bg-white shadow-sm";

export default async function AlertReplyPage({ params, searchParams }: PageProps<"/a/[token]">) {
  const { token } = await params;
  const { saved } = await searchParams;
  const id = alertIdFromToken(token);
  const alert = id
    ? await prisma.alert.findUnique({
        where: { id },
        select: { trigger: true, level: true, isTest: true, message: true, queuedAt: true, sentAt: true, answers: true, person: { select: { name: true } } },
      })
    : null;

  if (!alert)
    return (
      <main className="min-h-full bg-slate-100 p-4">
        <div className={`${CARD} mx-auto max-w-md p-5`}>
          <p className="text-base text-red-800">This link is not valid. Please open the latest alert message.</p>
        </div>
      </main>
    );

  // The message without its link and test lines – the person already has those in WhatsApp.
  const lines = alert.message.split("\n").filter((l) => l.trim() && !/https?:\/\/|^Level \d+ · \/|^\[TEST\] For /.test(l));
  const [head, ...body] = lines;
  const taps = answerTaps(alert.answers);
  const used = (a: Answer) => taps.filter((t) => t.answer === a).length;
  const allLocked = CHOICES.every((c) => used(c.answer) >= ANSWER_LIMIT);
  const savedChoice = CHOICES.find((c) => c.answer === saved);

  return (
    <main className="min-h-full bg-slate-100 px-4 py-6">
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <p className="text-center text-xs font-semibold tracking-widest text-slate-500 uppercase">Laser Power &amp; Infra · Curing Dashboard</p>

        <article className={`${CARD} overflow-hidden`}>
          <div className="h-1.5 bg-st-navy" aria-hidden />
          <div className="p-5">
            <div className="flex flex-wrap gap-2">
              <Chip tone="red">{TRIGGER_LABEL[alert.trigger]}</Chip>
              {alert.level ? <Chip tone="amber">Level {alert.level}</Chip> : null}
              {alert.isTest && <Chip>Test</Chip>}
            </div>
            <h1 className="mt-3 text-xl leading-snug font-semibold text-slate-900">{head}</h1>
            {body.length > 0 && <p className="mt-2 text-base leading-relaxed whitespace-pre-line text-slate-700">{body.join("\n")}</p>}
          </div>
          <dl className="grid grid-cols-2 gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 text-sm">
            <div>
              <dt className="text-slate-500">To</dt>
              <dd className="font-medium text-slate-900">{alert.person?.name ?? "–"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Sent</dt>
              <dd className="font-medium text-slate-900">{fmtDateTime(alert.sentAt ?? alert.queuedAt)}</dd>
            </div>
          </dl>
        </article>

        {savedChoice && (
          <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-base font-medium text-green-900">
            ✔ Saved: {savedChoice.done}. Thank you – you can close this page.
          </p>
        )}
        {saved === "LOCKED" && (
          <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-base font-medium text-amber-900">
            🔒 Not saved: that button has already been used {ANSWER_LIMIT} times.
          </p>
        )}

        <section className={`${CARD} p-5`}>
          <h2 className="text-base font-semibold text-slate-900">Your reply</h2>
          {allLocked ? (
            <p className="mt-2 text-base text-slate-700">🔒 All replies used. Nothing more can be sent from this link.</p>
          ) : (
            <form action={respondToAlert.bind(null, token)} className="mt-3 flex flex-col gap-3">
              <label className="text-sm font-medium text-slate-800">
                What did you do? (optional)
                <textarea name="note" rows={3} maxLength={500} placeholder="e.g. Drum loaded in Tank 2 at 14:20" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-base text-slate-900" />
              </label>
              <p className="-mt-1 text-sm text-slate-500">Write the note first, then tap a button.</p>
              {CHOICES.map((c) => {
                const left = ANSWER_LIMIT - used(c.answer);
                return left > 0 ? (
                  <button
                    key={c.answer}
                    name="answer"
                    value={c.answer}
                    className={`flex min-h-14 w-full items-center justify-between rounded-lg px-4 text-lg font-semibold text-(--on-solid) focus-visible:outline-3 focus-visible:outline-offset-2 ${c.btn}`}
                  >
                    <span>{c.icon} {c.label}</span>
                    <span className="text-sm font-normal opacity-90">{left} of {ANSWER_LIMIT} left</span>
                  </button>
                ) : (
                  <button key={c.answer} type="button" disabled className="flex min-h-14 w-full cursor-not-allowed items-center justify-between rounded-lg border border-slate-200 bg-slate-100 px-4 text-lg font-semibold text-slate-500">
                    <span>{c.icon} {c.label}</span>
                    <span className="text-sm font-normal">🔒 Locked</span>
                  </button>
                );
              })}
            </form>
          )}
        </section>

        {taps.length > 0 && (
          <section className={`${CARD} p-5`}>
            <h2 className="text-base font-semibold text-slate-900">Replies so far</h2>
            <ol className="mt-3 flex flex-col gap-3">
              {taps.map((t, i) => (
                <li key={i} className="border-l-2 border-slate-300 pl-3">
                  <p className="text-sm font-medium text-slate-900">
                    {CHOICES.find((c) => c.answer === t.answer)?.label} · <span className="font-normal text-slate-600">{fmtDateTime(new Date(t.at))}</span>
                  </p>
                  {t.note && <p className="mt-0.5 text-sm text-slate-700">{t.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </main>
  );
}
