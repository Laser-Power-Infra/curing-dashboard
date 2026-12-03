// The answer page behind the link in a rule alert: Received / Action taken / Need help, each with its own comment.
// Outside the (app) group on purpose: no login, the signed link is the proof (lib/alert-link.ts).
// Each button works once (enforced in actions/alert-response.ts). A tap is saved at once; the other buttons then wait
// until the comment for that tap is saved, so every comment belongs to one button. The wait is read from the saved taps,
// not from the address, so closing the page and opening the link again still asks for that comment.
// Always light (app/layout.tsx) and sized to fit one phone screen.
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { alertIdFromToken, ANSWER_LABEL, ANSWERS, answerTaps, type Answer } from "@/lib/alert-link";
import { TRIGGER_LABEL } from "@/lib/alert-labels";
import { fmtDateTime } from "@/lib/format";
import { commentOnAnswer, respondToAlert } from "@/actions/alert-response";

export const metadata: Metadata = { title: "Alert reply", robots: { index: false } };

const CARD = "rounded-lg border border-slate-200 bg-white shadow-sm";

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
      <main className="skin min-h-dvh bg-slate-50 p-4">
        <p className={`${CARD} mx-auto max-w-md p-4 text-sm text-slate-800`}>This link is not valid. Please open the latest alert message.</p>
      </main>
    );

  // The message without its link and test lines (the person has those in WhatsApp) and without emoji.
  const lines = alert.message
    .split("\n")
    .filter((l) => l.trim() && !/https?:\/\/|^Level \d+ · \/|^\[TEST\] For /.test(l))
    .map((l) => l.replace(/[\p{Extended_Pictographic}\u{FE0F}]/gu, "").trim());
  const [head, ...body] = lines;
  const taps = answerTaps(alert.answers);
  const used = (a: Answer) => taps.some((t) => t.answer === a);
  // The tapped button whose comment is still to be written.
  const pending = taps.find((t) => !t.note)?.answer ?? null;
  const allUsed = ANSWERS.every(used);
  const note =
    saved === "LOCKED" ? "Not saved: that button was already used." : saved === "NOTE" ? "Comment saved." : pending ? `Saved: ${ANSWER_LABEL[pending]}. Write your comment below to continue.` : null;

  return (
    <main className="skin min-h-dvh bg-slate-50 px-4 py-4 text-slate-900">
      <div className="mx-auto flex max-w-md flex-col gap-3">
        <p className="text-xs text-slate-500">Laser Power &amp; Infra · Curing Dashboard</p>

        <article className={`${CARD} p-4`}>
          <p className="text-xs font-medium text-slate-500">
            {TRIGGER_LABEL[alert.trigger]}
            {alert.level ? ` · Level ${alert.level}` : ""}
            {alert.isTest ? " · Test" : ""}
          </p>
          <h1 className="mt-1 text-base font-semibold">{head}</h1>
          {body.length > 0 && <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-slate-700">{body.join("\n")}</p>}
          <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">
            To {alert.person?.name ?? "–"} · Sent {fmtDateTime(alert.sentAt ?? alert.queuedAt)}
          </p>
        </article>

        {note && (
          <p role="status" className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800">
            {note}
          </p>
        )}

        <section className={`${CARD} flex flex-col gap-3 p-4`}>
          <form action={respondToAlert.bind(null, token)} className="grid grid-cols-3 gap-2">
            {ANSWERS.map((a) =>
              used(a) || pending ? (
                <button key={a} type="button" disabled className="flex min-h-11 cursor-not-allowed flex-col items-center justify-center rounded-md border border-slate-200 bg-slate-100 px-2 text-sm text-slate-400">
                  {ANSWER_LABEL[a]}
                  <span className="text-[11px]">{used(a) ? "Sent" : "Wait"}</span>
                </button>
              ) : (
                <button
                  key={a}
                  name="answer"
                  value={a}
                  className={`flex min-h-11 items-center justify-center rounded-md px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                    a === "ACK" ? "bg-slate-900 text-white hover:bg-slate-700" : "border border-slate-300 bg-white hover:bg-slate-100"
                  }`}
                >
                  {ANSWER_LABEL[a]}
                </button>
              ),
            )}
          </form>
          {pending ? (
            <form action={commentOnAnswer.bind(null, token, pending)} className="flex flex-col gap-2">
              <label htmlFor="note" className="text-sm font-medium">Comment for “{ANSWER_LABEL[pending]}”</label>
              <textarea id="note" name="note" rows={3} maxLength={500} required placeholder="Write the issue or what was done" className="w-full rounded-md border border-slate-300 bg-white p-2 text-sm" />
              <button className="min-h-11 rounded-md bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900">Save comment</button>
            </form>
          ) : (
            <p className="text-xs text-slate-500">{allUsed ? "All three replies are used. Nothing more can be sent from this link." : "Each button can be tapped once. After the tap, write your comment for it; then the other buttons open again."}</p>
          )}
        </section>

        {taps.length > 0 && (
          <section className={`${CARD} px-4 py-3`}>
            <h2 className="text-xs font-medium text-slate-500">Replies so far</h2>
            <ol className="mt-1 flex flex-col gap-1 text-sm">
              {taps.map((t, i) => (
                <li key={i} className="text-slate-800">
                  {ANSWER_LABEL[t.answer]} <span className="text-xs text-slate-500">· {fmtDateTime(new Date(t.at))}</span>
                  {t.note && <span className="text-slate-600"> – {t.note}</span>}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </main>
  );
}
