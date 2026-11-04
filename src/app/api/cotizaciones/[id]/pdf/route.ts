import { readFile } from "node:fs/promises";
import path from "node:path";
import { generateQuotePdf } from "@/features/quotes/pdf";
import { getPublicQuoteDocument } from "@/features/quotes/public-document";
import { requireOwnerContext } from "@/lib/auth/owner-context";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const quoteId = Number((await params).id);
  const requestedRevision = new URL(request.url).searchParams.get("revision");
  const revisionNumber = requestedRevision ? Number(requestedRevision) : undefined;
  if (!Number.isSafeInteger(quoteId) || quoteId <= 0 || (revisionNumber !== undefined && (!Number.isSafeInteger(revisionNumber) || revisionNumber <= 0))) return new Response("Cotización inválida", { status: 400 });
  try {
    const owner = await requireOwnerContext();
    const data = await getPublicQuoteDocument(quoteId, owner.bandId, revisionNumber);
    if (!data) return new Response("Cotización no disponible", { status: 404 });
    const logoBytes = await readFile(path.join(process.cwd(), "public", "brand", "cristian-santiago-music.png"));
    const bytes = await generateQuotePdf({ ...data, logoBytes });
    const filename = `Cotizacion-COT-${String(data.quoteNumber).padStart(6, "0")}-R${data.revisionNumber}.pdf`;
    return new Response(Buffer.from(bytes), { headers: { "Cache-Control": "private, no-store", "Content-Disposition": `attachment; filename="${filename}"`, "Content-Type": "application/pdf" } });
  } catch {
    return new Response("No fue posible generar el PDF", { status: 500 });
  }
}
