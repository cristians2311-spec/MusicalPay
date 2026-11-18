import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { getHomeOverview } from "@/features/home/data";
import { DailyCollectionNotice } from "@/features/home/daily-collection-notice";
import { getBogotaDate } from "@/features/home/date";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { formatCop, formatPaymentDate } from "@/lib/formatting";
import { createClient } from "@/lib/supabase/server";

const eventTime = new Intl.DateTimeFormat("es-CO", {
  hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Bogota",
});

type Overview = Awaited<ReturnType<typeof getHomeOverview>>;

function UpcomingEvents({ events, today }: { events: Overview["upcoming"]; today: string }) {
  const tomorrowDate = new Date(`${today}T12:00:00Z`);
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const tomorrow = getBogotaDate(tomorrowDate);

  return (
    <article className="content-card content-card--wide">
      <div className="section-heading">
        <h2>Próximos eventos</h2>
        <Link className="text-link" href="/eventos" prefetch={false}>Ver agenda <Icon name="arrow-right" size={16} /></Link>
      </div>
      {events.length ? <div className="record-list">{events.map((event) => {
        const date = event.event_date === today ? "Hoy" : event.event_date === tomorrow ? "Mañana" : formatPaymentDate(event.event_date);
        const time = event.starts_at ? eventTime.format(new Date(event.starts_at)) : "Hora por acordar";
        const status = event.operational_status === "confirmed" ? "Confirmado" : "Pendiente";
        return (
          <Link className="record-row" href={`/eventos/${event.id}`} key={event.id} prefetch={false}>
            <div className="record-avatar" aria-hidden="true">{Number(event.event_date.slice(-2))}</div>
            <div className="record-row__body">
              <strong>{event.occasion} · {event.client?.name ?? "Cliente"}</strong>
              <span><time dateTime={event.starts_at ?? event.event_date}>{date} · {time}</time> · {event.venue}</span>
              <small>{status} · {formatCop(event.agreed_price_cop)}</small>
            </div>
          </Link>
        );
      })}</div> : <div className="empty-state">
        <span className="empty-state__icon"><Icon name="calendar" size={24} /></span>
        <h3>Tu agenda está lista</h3>
        <p>Agrega el primer evento o acepta una cotización para verlo aquí.</p>
        <Link className="secondary-button" href="/eventos/nuevo" prefetch={false}>Crear evento</Link>
      </div>}
    </article>
  );
}

function PendingBalances({ overview }: { overview: Overview }) {
  const { customerPendingCop, memberPendingCop, expensePendingCop } = overview;
  const hasPending = customerPendingCop + memberPendingCop + expensePendingCop > 0;
  return (
    <article className="content-card" id="pendientes">
      <div className="section-heading"><h2>Pendientes</h2></div>
      {!hasPending ? <div className="attention-zero"><Icon name="sparkles" size={20} /><div><strong>Todo en orden</strong><span>No hay asuntos pendientes.</span></div></div> : null}
      <div className="pending-list" aria-label="Resumen de pendientes">
        <div><Link className="text-link" href="/cobros" prefetch={false}>Cobros de clientes</Link><strong>{formatCop(customerPendingCop)}</strong></div>
        <div><span>Pagos a músicos</span><strong>{formatCop(memberPendingCop)}</strong></div>
        <div><span>Gastos pendientes</span><strong>{formatCop(expensePendingCop)}</strong></div>
      </div>
      <Link className="secondary-button secondary-button--full" href="/pagos" prefetch={false}><Icon name="hand-coins" size={18} /> Preparar pagos</Link>
    </article>
  );
}

export default async function HomePage() {
  const { context, error } = await findOwnerContext();
  if (!context) return <p>{error}</p>;
  const supabase = await createClient();
  const today = getBogotaDate();
  const overview = await getHomeOverview(supabase, context.bandId, today).catch(() => null);

  return (
    <div className="page-stack">
      <section className="home-intro"><div className="home-intro__copy"><span className="eyebrow">Centro de operación</span><h1>Tu música en escena.<br />Tus cuentas en orden.</h1><p>Controla cotizaciones, agenda y pagos desde un solo lugar.</p></div><div className="home-intro__action"><span>Siguiente paso</span><strong>Prepara una propuesta profesional para tu próximo cliente.</strong><Link className="primary-button" href="/cotizaciones/nueva"><Icon name="file" size={18} /> Nueva cotización</Link></div></section>
      {overview ? <>
        {overview.performedWithBalanceCount > 0 ? (
          <DailyCollectionNotice key={today} day={today} eventCount={overview.performedWithBalanceCount} pendingCop={overview.performedPendingCop} />
        ) : null}
        <section className="metric-grid" aria-label="Resumen del mes">
          <article className="metric-card"><span>Eventos este mes</span><div><strong>{overview.eventsThisMonth}</strong><small>realizados</small></div></article>
          <article className="metric-card"><span>Valor contratado</span><div><strong>{formatCop(overview.contractedThisMonthCop)}</strong><small>en eventos realizados</small></div></article>
        </section>
        <section className="dashboard-grid">
          <UpcomingEvents events={overview.upcoming} today={today} />
          <PendingBalances overview={overview} />
        </section>
      </> : <p className="action-message action-message--error" role="alert">No se pudieron cargar los datos de Inicio. Vuelve a intentarlo.</p>}
    </div>
  );
}
