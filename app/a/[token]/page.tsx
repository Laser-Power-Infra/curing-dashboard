// The answer page behind the link in every WhatsApp alert: Received / Action taken / Need help + a note.
// Outside the (app) group on purpose: no login, the signed link is the proof (lib/alert-link.ts).
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { alertIdFromToken } from "@/lib/alert-link";
import { fmtDateTime } from "@/lib/format";
import { respondToAlert } from "@/actions/alert-response";

export const metadata: Metadata = { title: "Alert reply", robots: { index: false } };

const SAVED: Record<string, string> = { ACK: "Received", DONE: "Action taken", HELP: "Need help – sent up to the next level" };
const BTN = "min-h-14 w-full rounded-lg px-4 text-lg font-semibold text-white focus-visible:outline-3 focus-visible:outline-offset-2";

export default async function AlertReplyPage({ params, searchParams }: PageProps<"/a/[token]">) {
  const { token } = await params;
  const { saved } = await searchParams;
  const id = alertIdFromToken(token);
  const alert = id
    ? await prisma.alert.findUnique({ where: { id }, select: { message: true, queuedAt: true, sentAt: true, ackAt: true, actionAt: true, helpAt: true, actionNote: true, person: { select: { name: true } } } })
    : null;

  if (!alert)
    return (
      <main className="mx-auto max-w-md p-4">
        <p className="rounded-lg bg-red-50 p-4 text-base text-red-800">This link is not valid. Please open the latest alert message.</p>
      </main>
    );

  // The message without its link lines – the person already has those in WhatsApp.
  const lines = alert.message.split("\n").filter((l) => !/https?:\/\/|^Level \d+ · \//.test(l));
  const [head, ...body] = lines;
  const savedText = typeof saved === "string" ? SAVED[saved] : undefined;

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col gap-4 bg-slate-50 p-4">
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h1 className="text-lg font-semibold text-slate-900">{head}</h1>
        <p className="mt-2 whitespace-pre-line text-base text-slate-800">{body.join("\n")}</p>
        <p className="mt-3 text-sm text-slate-600">
          To {alert.person?.name ?? "–"} · sent {fmtDateTime(alert.sentAt ?? alert.queuedAt)}
        </p>
      </section>

      {savedText && (
        <p role="status" className="rounded-lg bg-green-50 p-4 text-base font-medium text-green-900">
          ✔ Saved: {savedText}. Thank you – you can close this page.
        </p>
      )}

      <form action={respondToAlert.bind(null, token)} className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <button name="answer" value="ACK" className={`${BTN} bg-green-700 hover:bg-green-800`}>✅ Received</button>
        <button name="answer" value="DONE" className={`${BTN} bg-blue-700 hover:bg-blue-800`}>🛠 Action taken</button>
        <button name="answer" value="HELP" className={`${BTN} bg-red-700 hover:bg-red-800`}>🙋 Need help</button>
        <label className="mt-1 text-base font-medium text-slate-800">
          What did you do? (optional)
          <textarea name="note" rows={3} maxLength={500} placeholder="e.g. Drum loaded in Tank 2 at 14:20" className="mt-1 w-full rounded-md border border-slate-300 p-3 text-base" />
        </label>
        <p className="text-sm text-slate-600">Write the note first, then tap a button.</p>
      </form>

      {(alert.ackAt || alert.actionAt || alert.helpAt) && (
        <section className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
          {alert.ackAt && <p>Received: {fmtDateTime(alert.ackAt)}</p>}
          {alert.actionAt && <p>Action taken: {fmtDateTime(alert.actionAt)}</p>}
          {alert.helpAt && <p>Need help: {fmtDateTime(alert.helpAt)}</p>}
          {alert.actionNote && <p>Note: {alert.actionNote}</p>}
        </section>
      )}
    </main>
  );
}
