import { SubmitButton } from "@/components/ui/submit-button";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBogotaDate } from "@/features/home/date";
import { QuoteBudgetDetails } from "@/features/quotes/components/quote-budget-details";
import { QuoteDecisionForm } from "@/features/quotes/components/decision-form";
import { issueQuoteAction } from "@/features/quotes/lifecycle-actions";
import { isQuoteIssuancePaused } from "@/features/quotes/stored-pdf";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { pdfTextErrorMessage } from "@/lib/pdf-fonts";
import { formatPaymentDate } from "@/lib/formatting";
import { createClient } from "@/lib/supabase/server";

const statusLabels: Record<string, string> = { draft: "Borrador", sent: "Enviada", accepted: "Aceptada", rejected: "Rechazada", expired: "Vencida", cancelled: "Cancelada" };

export default async function QuoteDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ emitida?: string; guardada?: string; error?: string; revision?: string; campo?: string; decision?: string }>;
}) {
  const quoteId = Number((await params).id);
  const query = await searchParams;
  if (!Number.isSafeInteger(quoteId) || quoteId <= 0) notFound();
  const owner = await requireOwnerContext();
  const supabase = await createClient();
  const { data: quote } = await supabase.from("quotes").select("id,client_id,status,current_revision_number,quote_number").eq("id", quoteId).eq("band_id", owner.bandId).single();
  if (!quote) notFound();
  const selectedRevision = query.revision ? Number(query.revision) : quote.current_revision_number;
  if (!Number.isSafeInteger(selectedRevision) || selectedRevision < 1) notFound();
  const [{ data: client }, { data: revision }, { data: revisions }] = await Promise.all([
    supabase.from("clients").select("name,phone").eq("id", quote.client_id).eq("band_id", owner.bandId).single(),
    supabase.from("quote_revisions").select("id,revision_number,event_date,starts_at,venue,occasion,validity_days,issued_at,expires_on,client_snapshot").eq("quote_id", quote.id).eq("revision_number", selectedRevision).eq("band_id", owner.bandId).single(),
    supabase.from("quote_revisions").select("revision_number,issued_at").eq("quote_id", quote.id).eq("band_id", owner.bandId).order("revision_number", { ascending: false }),
  ]);
  if (!revision) notFound();
  const current = revision.revision_number === quote.current_revision_number;
  const issuancePaused = isQuoteIssuancePaused();
  const errorMessage = query.error === "texto-pdf" ? pdfTextErrorMessage(query.campo)
    : query.error === "emision-pausada" ? "La emisión de cotizaciones está pausada temporalmente."
      : "No se pudo completar la operación. Revisa el presupuesto y el estado de la cotización.";
  const sent = current && quote.status === "sent";
  const expiresOn: string | null = revision.expires_on;
  const expired = sent && expiresOn !== null && expiresOn < getBogotaDate();
  const status = expired ? "expired" : quote.status;
  const validity = expiresOn ? `Hasta el ${formatPaymentDate(expiresOn)}` : revision.issued_at ? "Sin fecha registrada" : `${revision.validity_days} días`;
  const clientName = revision.client_snapshot?.name ?? client?.name ?? "Cliente";
  return <div className="page-stack">
    <section className="page-heading"><div><span className="eyebrow">Cotización {quote.quote_number ? `COT-${String(quote.quote_number).padStart(6, "0")}` : "sin emitir"} · Revisión {revision.revision_number}</span><h1>{clientName}</h1><p>{revision.occasion} · {revision.venue}</p></div><div className="sticky-form-actions"><Link className="secondary-button" href="/cotizaciones">Volver</Link>{revision.issued_at ? <Link className="primary-button" href={`/cotizaciones/${quote.id}/documento?revision=${revision.revision_number}`}>Ver documento</Link> : null}{current && !["accepted", "cancelled"].includes(quote.status) ? <Link className="secondary-button" href={`/cotizaciones/${quote.id}/editar`}>Ajustar o negociar</Link> : null}</div></section>
    {query.guardada ? <p role="status" className="action-message action-message--success">Borrador guardado con su presupuesto interno.</p> : null}
    {query.emitida ? <p role="status" className="action-message action-message--success">La revisión fue emitida y está lista para compartir.</p> : null}
    {query.decision === "1" ? <p role="status" className="action-message action-message--success">Decisión registrada.</p> : null}
    {query.error ? <p role="alert" className="action-message action-message--error">{errorMessage}</p> : null}
    <nav className="quote-revision-links" aria-label="Historial de revisiones">{(revisions ?? []).map((item) => <Link className="text-link" key={item.revision_number} aria-current={item.revision_number === selectedRevision ? "page" : undefined} href={`/cotizaciones/${quote.id}?revision=${item.revision_number}`}>Revisión {item.revision_number} · {item.issued_at ? "Emitida" : "Borrador"}</Link>)}</nav>
    <article className="content-card quote-facts"><div className="section-heading"><div><span className={`status-chip status-chip--${status}`}>{current ? statusLabels[status] ?? status : "Revisión anterior"}</span><h2>Datos de la presentación</h2></div></div><div className="pending-list"><div><span>Fecha</span><strong>{new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeZone: "America/Bogota" }).format(new Date(`${revision.event_date}T12:00:00`))}</strong></div><div><span>Cliente</span><strong>{clientName}</strong></div><div><span>Vigencia</span><strong>{validity}</strong></div></div></article>
    {sent && (expired || !expiresOn) ? <p className="field-help">Emite una nueva revisión para poder aceptar la cotización.</p> : null}
    <QuoteBudgetDetails bandId={owner.bandId} revisionId={revision.id} quoteId={quote.id} canAccept={sent && Boolean(revision.issued_at && expiresOn) && !expired} />
    {sent && revision.issued_at ? <QuoteDecisionForm quoteId={quote.id} revisionId={revision.id} expired={expired} /> : null}
    {current && quote.status === "draft" ? issuancePaused
      ? <p role="status" className="field-help">La emisión de cotizaciones está pausada temporalmente.</p>
      : <form action={issueQuoteAction}><input name="quoteId" type="hidden" value={quote.id} /><input name="revisionId" type="hidden" value={revision.id} /><SubmitButton pendingLabel="Emitiendo…">Emitir cotización</SubmitButton></form> : null}
  </div>;
}
