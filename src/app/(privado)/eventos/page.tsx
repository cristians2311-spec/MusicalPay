import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { eventFinancialStatusLabels, eventStatusLabels } from "@/features/events/status";
import { getBogotaDate } from "@/features/home/date";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { formatCop, formatPaymentDate } from "@/lib/formatting";
import { createClient } from "@/lib/supabase/server";

const pageSize = 25;

function getPage(value: unknown) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page * pageSize + 1) ? page : 1;
}

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ creado?: string; vista?: string | string[]; pagina?: string | string[] }> }) {
  const { creado, vista, pagina } = await searchParams;
  const past = vista === "anteriores";
  const page = getPage(pagina);
  const today = getBogotaDate();
  const pagePath = (number: number) => `/eventos?vista=${past ? "anteriores" : "proximos"}&pagina=${number}`;
  const offset = (page - 1) * pageSize;

  const ownerResult = await findOwnerContext();
  if (!ownerResult.context) return <p>{ownerResult.error}</p>;
  const supabase = await createClient();
  const query = supabase.from("events")
    .select("id,event_number,occasion,agreed_price_cop,operational_status,financial_status,event_date,venue,client:clients!events_client_band_fkey(name)")
    .eq("band_id", ownerResult.context.bandId);
  const filtered = past ? query.lt("event_date", today) : query.gte("event_date", today);
  const { data, error } = await filtered.order("event_date", { ascending: !past })
    .order("starts_at", { ascending: !past, nullsFirst: false }).order("id", { ascending: !past })
    .range(offset, offset + pageSize).overrideTypes<Array<{
      id: number; event_number: number; occasion: string; agreed_price_cop: number; operational_status: string;
      financial_status: string; event_date: string; venue: string; client: { name: string } | null;
    }>, { merge: false }>();
  const events = data?.slice(0, pageSize) ?? [];
  const hasMore = (data?.length ?? 0) > pageSize;
  return (
    <div className="page-stack">
      <section className="page-heading"><div><span className="eyebrow">Agenda</span><h1>Eventos</h1><p>Consulta cada presentación y su valor contratado.</p></div><Link className="primary-button" href="/eventos/nuevo"><Icon name="calendar" size={18} />Nuevo evento</Link></section>
      {creado ? <p role="status" className="action-message action-message--success">El evento quedó registrado.</p> : null}
      <article className="content-card">
        <div className="section-heading">
          <h2>{past ? "Eventos anteriores" : "Eventos desde hoy"}</h2>
          <nav className="quote-revision-links" aria-label="Período de la agenda">
            <Link className="text-link" href="/eventos" aria-current={past ? undefined : "page"}>Desde hoy</Link>
            <Link className="text-link" href="/eventos?vista=anteriores" aria-current={past ? "page" : undefined}>Anteriores</Link>
          </nav>
        </div>
        {error ? <p className="action-message action-message--error" role="alert">No fue posible cargar los eventos. Recarga la página para volver a intentarlo.</p> : events.length ? (
          <div className="record-list">{events.map((event) => (
            <Link className="record-row" href={`/eventos/${event.id}`} key={event.id}>
              <div className="record-avatar" aria-hidden="true">{String(event.event_number).padStart(2, "0")}</div>
              <div className="record-row__body">
                <strong>{event.occasion} · {event.client?.name ?? "Cliente"}</strong>
                <span><time dateTime={event.event_date}>{formatPaymentDate(event.event_date)}</time> · {event.venue}</span>
                <small>{eventStatusLabels[event.operational_status] ?? event.operational_status} · {eventFinancialStatusLabels[event.financial_status] ?? event.financial_status} · {formatCop(event.agreed_price_cop)}</small>
              </div>
            </Link>
          ))}</div>
        ) : <p>{page > 1 ? "No hay eventos en esta página." : past ? "Aún no hay eventos anteriores." : "Aún no hay eventos programados desde hoy."}</p>}
        {!error && (page > 1 || hasMore) ? <nav className="quote-revision-links" aria-label="Páginas de la agenda">
          {page > 1 ? <Link className="text-link" href={pagePath(page - 1)}>Página anterior</Link> : null}
          <span>Página {page}</span>
          {hasMore ? <Link className="text-link" href={pagePath(page + 1)}>Página siguiente</Link> : null}
        </nav> : null}
      </article>
    </div>
  );
}
