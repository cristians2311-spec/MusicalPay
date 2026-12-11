import "server-only";
import { createClient } from "@/lib/supabase/server";

// Proyección explícita: el documento nunca recibe costos ni presupuestos internos.
export async function getPublicQuoteDocument(quoteId: number, bandId: number, revisionNumber?: number) {
  const supabase = await createClient();
  const { data: quote, error: quoteError } = await supabase.from("quotes").select("id,quote_number,client_id").eq("id", quoteId).eq("band_id", bandId).maybeSingle();
  if (quoteError) throw new Error("No se pudo cargar la cotización.");
  if (!quote?.quote_number) return null;
  let revisionQuery = supabase.from("quote_revisions").select("id,revision_number,event_date,starts_at,venue,address,occasion,expires_on,general_conditions,client_snapshot,issued_document_id").eq("quote_id", quote.id).eq("band_id", bandId).not("issued_at", "is", null);
  if (revisionNumber !== undefined) revisionQuery = revisionQuery.eq("revision_number", revisionNumber);
  const { data: revision, error: revisionError } = await revisionQuery.order("revision_number", { ascending: false }).limit(1).maybeSingle();
  if (revisionError) throw new Error("No se pudo cargar la revisión.");
  if (!revision) return null;
  const { data: options, error: optionsError } = await supabase.from("quote_options").select("option_number,name,price_cop,half_tanda_units,break_minutes,required_advance_cop,customer_conditions,member_count,included_services").eq("revision_id", revision.id).eq("band_id", bandId).order("option_number");
  if (optionsError) throw new Error("No se pudieron cargar las propuestas.");
  let clientName: string = revision.client_snapshot?.name ?? "";
  let clientPhone: string | null = revision.client_snapshot?.phone ?? null;
  if (!clientName) {
    const { data: client } = await supabase.from("clients").select("name,phone").eq("id", quote.client_id).eq("band_id", bandId).single();
    clientName = client?.name ?? "Cliente";
    clientPhone = client?.phone ?? null;
  }
  return {
    revisionId: Number(revision.id), issuedDocumentId: revision.issued_document_id ? Number(revision.issued_document_id) : null,
    quoteId: Number(quote.id), quoteNumber: Number(quote.quote_number), revisionNumber: Number(revision.revision_number), clientName, clientPhone,
    occasion: String(revision.occasion), eventDate: String(revision.event_date), startsAt: revision.starts_at as string | null,
    venue: String(revision.venue), address: revision.address as string | null, expiresOn: revision.expires_on as string | null, generalConditions: revision.general_conditions as string | null,
    options: (options ?? []).map((option) => ({ optionNumber: Number(option.option_number), name: String(option.name), priceCop: Number(option.price_cop), halfTandaUnits: Number(option.half_tanda_units), breakMinutes: Number(option.break_minutes), requiredAdvanceCop: option.required_advance_cop as number | null, customerConditions: option.customer_conditions as string | null, memberCount: option.member_count as number | null, includedServices: option.included_services as string | null })),
  };
}
