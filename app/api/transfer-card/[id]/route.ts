// One saved KGP HT Core Transfer Card as its PDF. Shown inline on /transfer-card; ?download=1 saves it.
import { prisma } from "@/lib/prisma";
import { viewer } from "@/lib/auth";
import { fmtDateOnly } from "@/lib/format";
import { cardFileName } from "@/lib/transfer-card";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await viewer(); // same access as the app's pages
  const card = await prisma.transferCard.findUnique({ where: { id: (await params).id }, select: { pdf: true, cardDate: true, rev: true } });
  if (!card) return new Response("Not found", { status: 404 });
  const name = cardFileName({ cardDate: fmtDateOnly(card.cardDate), rev: card.rev });
  const download = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(card.pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`, "Cache-Control": "private, no-store" },
  });
}
