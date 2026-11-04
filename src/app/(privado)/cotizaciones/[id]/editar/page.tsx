import Link from "next/link";
import { notFound } from "next/navigation";
import { QuoteForm } from "@/features/quotes/components/quote-form";
import { getRevisionBudget } from "@/features/quotes/budget-data";
import { getQuoteFormData } from "@/features/quotes/form-data";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export default async function EditQuotePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const owner = await requireOwnerContext();
  const supabase = await createClient();
  const { data: quote } = await supabase.from("quotes").select("id,client_id,status,current_revision_number").eq("id", id).eq("band_id", owner.bandId).single();
  if (!quote) notFound();
  if (["accepted", "cancelled"].includes(quote.status)) return <article className="content-card"><h1>La cotización ya no admite revisiones</h1><Link className="text-link" href={`/cotizaciones/${id}`}>Volver a la cotización</Link></article>;
  const { data: revision } = await supabase.from("quote_revisions").select("id,event_date,starts_at,venue,address,occasion,validity_days,general_conditions,internal_notes").eq("quote_id", id).eq("revision_number", quote.current_revision_number).eq("band_id", owner.bandId).single();
  if (!revision) notFound();
  const [data, options] = await Promise.all([getQuoteFormData(owner.bandId), getRevisionBudget(revision.id, owner.bandId)]);
  const startTime = revision.starts_at ? new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(revision.starts_at)) : "";
  return <div className="page-stack quote-create-page"><section className="page-heading"><div><span className="eyebrow">Nueva revisión</span><h1>Ajustar cotización</h1><p>La propuesta anterior se conserva. Ajusta el presupuesto o negocia el precio final.</p></div></section><QuoteForm data={data} initial={{ quoteId: id, baseRevisionNumber: quote.current_revision_number, clientId: Number(quote.client_id), eventDate: revision.event_date, startTime, venue: revision.venue, address: revision.address ?? "", occasion: revision.occasion, validityDays: revision.validity_days, generalConditions: revision.general_conditions ?? "", internalNotes: revision.internal_notes ?? "", options: options.map((option) => ({ ...option.budget, lossAcknowledged: false })) }} /></div>;
}
