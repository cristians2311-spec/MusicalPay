import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { ModulePlaceholder } from "@/components/ui/module-placeholder";
import { formatCop } from "@/features/quotes/domain";
import { getQuoteListPage, getQuotePageNumber } from "@/features/quotes/list-data";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

const statusLabels: Record<string, string> = {
  draft: "Borrador",
  sent: "Enviada",
  accepted: "Aceptada",
  rejected: "Rechazada",
  expired: "Vencida",
  cancelled: "Cancelada",
};
const eventDay = new Intl.DateTimeFormat("es-CO", { day: "2-digit" });
const eventMonth = new Intl.DateTimeFormat("es-CO", { month: "short" });

export default async function QuotesPage({ searchParams }: { searchParams: Promise<{ creada?: string; pagina?: string | string[] }> }) {
  const { creada, pagina } = await searchParams;
  const page = getQuotePageNumber(pagina);
  const ownerResult = await findOwnerContext();
  if (!ownerResult.context) return <ModulePlaceholder eyebrow="Ventas" title="Cotizaciones" description={ownerResult.error} action="Configurar" href="/configuracion" />;

  const supabase = await createClient();
  const list = await getQuoteListPage(supabase, ownerResult.context.bandId, page);

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div><span className="eyebrow">Ventas</span><h1>Cotizaciones</h1><p>Alternativas claras, historial de revisiones y documentos listos para compartir.</p></div>
        <Link className="primary-button" href="/cotizaciones/nueva"><Icon name="file" size={18} />Nueva cotización</Link>
      </section>
      {creada ? <p className="action-message action-message--success">El borrador quedó guardado. Puedes revisarlo antes de emitirlo.</p> : null}
      <article className="content-card">
        <div className="section-heading"><h2>Historial de cotizaciones</h2></div>
        {list.error ? <p className="action-message action-message--error" role="alert">No fue posible cargar las cotizaciones. Recarga la página para volver a intentarlo.</p> : list.rows.length ? (
          <div className="quote-list">
            {list.rows.map((quote) => {
              const date = quote.eventDate ? new Date(`${quote.eventDate}T12:00:00`) : null;
              return (
                <article className="quote-row" key={quote.id}>
                  <div className="quote-row__date"><strong>{date ? eventDay.format(date) : "—"}</strong><span>{date ? eventMonth.format(date).replace(".", "") : ""}</span></div>
                  <div className="quote-row__body">
                    <div><strong>{quote.clientName}</strong><span className={`status-chip status-chip--${quote.status}`}>{statusLabels[quote.status] ?? quote.status}</span></div>
                    <span>{quote.occasion ?? "Sin ocasión"} · {quote.venue ?? "Sin lugar"}</span>
                    <small>{quote.optionCount} {quote.optionCount === 1 ? "opción" : "opciones"}{quote.lowestPrice !== null ? ` · Desde ${formatCop(quote.lowestPrice)}` : ""}</small>
                  </div>
                  <Link className="text-link" href={`/cotizaciones/${quote.id}`} prefetch={false}>Ver <Icon name="arrow-right" size={16} /></Link>
                </article>
              );
            })}
          </div>
        ) : page === 1 ? (
          <div className="empty-state"><span className="empty-state__icon"><Icon name="file" size={24} /></span><h2>Aún no hay cotizaciones</h2><p>Crea la primera propuesta con una o varias opciones para tu cliente.</p><Link className="secondary-button" href="/cotizaciones/nueva">Crear borrador</Link></div>
        ) : <p>No hay cotizaciones en esta página.</p>}
        {!list.error && (page > 1 || list.hasNextPage) ? (
          <nav className="quote-revision-links" aria-label="Páginas de cotizaciones">
            {page > 2 && !list.rows.length ? <Link className="text-link" href="/cotizaciones" prefetch={false}>Primera página</Link> : null}
            {page > 1 ? <Link className="text-link" href={page === 2 ? "/cotizaciones" : `/cotizaciones?pagina=${page - 1}`} prefetch={false}>Página anterior</Link> : null}
            <span>Página {page}</span>
            {list.hasNextPage ? <Link className="text-link" href={`/cotizaciones?pagina=${page + 1}`} prefetch={false}>Página siguiente</Link> : null}
          </nav>
        ) : null}
      </article>
    </div>
  );
}

