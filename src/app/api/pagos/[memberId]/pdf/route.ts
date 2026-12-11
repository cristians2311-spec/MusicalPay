import { readFile } from "node:fs/promises";
import path from "node:path";
import { getOwnedMemberStatement, parseMemberId, statementVersion } from "@/features/payments/member-account-data";
import { generateStatementPdf } from "@/features/payments/statement-pdf";
import { PdfTextError } from "@/lib/pdf-fonts";

export const runtime = "nodejs";

const privateHeaders = { "Cache-Control": "private, no-store" };
const errorResponse = (message: string, status: number) => new Response(message, { status, headers: privateHeaders });

export async function GET(request: Request, { params }: { params: Promise<{ memberId: string }> }) {
  const memberId = parseMemberId((await params).memberId);
  if (memberId === null) return errorResponse("Músico inválido.", 400);
  try {
    const result = await getOwnedMemberStatement(memberId);
    if (result.status === "unauthorized") return errorResponse("Acceso no autorizado.", 403);
    if (result.status === "missing") return errorResponse("Estado de cuenta no disponible.", 404);
    const version = new URL(request.url).searchParams.get("version");
    if (version !== null && version !== statementVersion(result.statement)) return errorResponse("El estado de cuenta cambió.", 409);
    const logo = await readFile(path.join(process.cwd(), "public", "brand", "cristian-santiago-music.png")).catch(() => undefined);
    const bytes = await generateStatementPdf(result.statement, new Date(), logo);
    return new Response(Buffer.from(bytes), { headers: {
      ...privateHeaders, "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Estado-de-cuenta-${memberId}.pdf"`,
    } });
  } catch (error) {
    if (error instanceof PdfTextError) return errorResponse(error.message, 422);
    return errorResponse("No fue posible generar el estado de cuenta.", 500);
  }
}
