"use server";
// Saves the answer from the alert link page (app/a/[token]). No login: the signed link is the proof.
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { alertIdFromToken, ANSWER_LIMIT, ANSWERS, answerTaps, openTap, type Answer, type AnswerTap } from "@/lib/alert-link";

export async function respondToAlert(token: string, form: FormData) {
  const id = alertIdFromToken(token);
  const answer = String(form.get("answer")) as Answer;
  if (!id || !ANSWERS.includes(answer)) redirect(`/a/${token}`);
  const a = await prisma.alert.findUnique({ where: { id }, select: { ackAt: true, actionAt: true, helpAt: true, actionNote: true, phone: true, person: { select: { name: true } } } });
  if (!a) redirect(`/a/${token}`);

  const now = new Date();
  // Count and append in one statement, so two quick taps cannot get past the limit.
  const tap: AnswerTap = { answer, at: now.toISOString(), note: null }; // the comment comes next, from commentOnAnswer
  const added = await prisma.$executeRaw`
    UPDATE "alerts" SET "answers" = "answers" || ${JSON.stringify([tap])}::jsonb
    WHERE "id" = ${id}
      AND (SELECT count(*) FROM jsonb_array_elements("answers") t WHERE t->>'answer' = ${answer}) < ${ANSWER_LIMIT}`;
  if (!added) redirect(`/a/${token}?saved=LOCKED`);

  const data = {
    ackAt: a.ackAt ?? now, // any answer means the message was seen
    ...(answer === "DONE" ? { actionAt: now } : {}),
    ...(answer === "HELP" ? { helpAt: now } : {}),
  };
  await prisma.alert.update({ where: { id }, data });
  const old = { ackAt: a.ackAt, actionAt: a.actionAt, helpAt: a.helpAt, actionNote: a.actionNote };
  await audit("alerts", id, "UPDATE", Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { old: old[k as keyof typeof old], new: v }])), `${a.person?.name ?? "?"} (WhatsApp link ${a.phone ?? ""})`, "API");
  // shortcut: "Need help" is only recorded here; escalating it at once comes with the escalation work (task 6/7).
  redirect(`/a/${token}?saved=${answer}`);
}

/** The comment written after a tap: stored on that button's own tap, once. */
export async function commentOnAnswer(token: string, answer: Answer, form: FormData) {
  const id = alertIdFromToken(token);
  const note = String(form.get("note") ?? "").trim().slice(0, 500);
  if (!id || !note) redirect(`/a/${token}`);
  const a = await prisma.alert.findUnique({ where: { id }, select: { answers: true, actionNote: true, phone: true, person: { select: { name: true } } } });
  const taps = answerTaps(a?.answers);
  const tap = openTap(taps, answer);
  if (!a || !tap) redirect(`/a/${token}`);
  tap.note = note;
  // shortcut: read, change, write; one person answers one link, so two saves at the same moment are not expected.
  await prisma.alert.update({ where: { id }, data: { answers: taps, actionNote: note } });
  await audit("alerts", id, "UPDATE", { actionNote: { old: a.actionNote, new: note }, answer: { old: null, new: answer } }, `${a.person?.name ?? "?"} (WhatsApp link ${a.phone ?? ""})`, "API");
  redirect(`/a/${token}?saved=NOTE`);
}
