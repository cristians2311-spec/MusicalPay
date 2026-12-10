import { isPastBogotaDate } from "@/features/home/date";
import { expiredQuoteShareMessage, quotePdfFilename } from "@/features/quotes/document-file";
import { getPublicQuoteDocument } from "@/features/quotes/public-document";
import { readStoredQuotePdf, renderQuotePdf } from "@/features/quotes/stored-pdf";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { PdfTextError } from "@/lib/pdf-fonts";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const privateHeaders = { "Cache-Control": "private, no-store" };
const errorResponse = (message: string, status: number) => new Response(message, { status, headers: privateHeaders });

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const quoteId = Number((await params).id);
  const query = new URL(request.url).searchParams;
  const requestedRevision = query.get("revision");
  const revisionNumber = requestedRevision ? Number(requestedRevision) : undefined;
  if (!Number.isSafeInteger(quoteId) || quoteId <= 0 || (revisionNumber !== undefined && (!Number.isSafeInteger(revisionNumber) || revisionNumber <= 0))) return errorResponse("Cotización inválida", 400);
  try {
    const { context: owner } = await findOwnerContext();
    if (!owner) return errorResponse("Acceso no autorizado", 403);
    const data = await getPublicQuoteDocument(quoteId, owner.bandId, revisionNumber);
    if (!data) return errorResponse("Cotización no disponible", 404);
    const now = new Date();
    const expired = isPastBogotaDate(data.expiresOn, now);
    if (expired && query.get("compartir") === "1") return errorResponse(expiredQuoteShareMessage, 409);
    // La copia vencida se genera de la revisión emitida. El archivo oficial conserva sus bytes.
    const bytes = !expired && data.issuedDocumentId
      ? await readStoredQuotePdf(await createClient(), owner.bandId, data.revisionId, data.issuedDocumentId)
      : await renderQuotePdf(data, now);
    const filename = quotePdfFilename(data.quoteNumber, data.revisionNumber, expired);
    const disposition = query.get("vista") === "1" ? "inline" : "attachment";
    return new Response(new Uint8Array(bytes), { headers: { ...privateHeaders, "Content-Disposition": `${disposition}; filename="${filename}"`, "Content-Type": "application/pdf" } });
  } catch (error) {
    if (error instanceof PdfTextError) return errorResponse(error.message, 422);
    return errorResponse("No fue posible abrir el PDF", 500);
  }
}
