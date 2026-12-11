import { getMonthlyStatistics, isStatisticsMonth } from "@/features/events/monthly-statistics";
import { getBogotaDate } from "@/features/home/date";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { formatCop } from "@/lib/formatting";
import { createClient } from "@/lib/supabase/server";

export default async function StatisticsPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const { context, error } = await findOwnerContext();
  if (!context) return <p>{error}</p>;
  const requestedMonth = (await searchParams).mes;
  const month = isStatisticsMonth(requestedMonth) ? requestedMonth : getBogotaDate().slice(0, 7);
  const supabase = await createClient();
  const stats = await getMonthlyStatistics(supabase, context.bandId, month).catch(() => null);

  return (
    <div className="page-stack">
      <section className="page-heading"><div><span className="eyebrow">Resultados</span><h1>Estadísticas</h1><p>Consulta eventos realizados y valores contratados por mes.</p></div></section>
      <form className="content-card report-filter" method="get"><label className="field-group"><span className="field-label">Mes del reporte</span><input className="text-field" defaultValue={month} name="mes" type="month" required /></label><button className="primary-button" type="submit">Ver reporte</button></form>
      {requestedMonth !== undefined && requestedMonth !== month ? <p className="action-message" role="status">No se reconoció el mes solicitado. Se muestra el mes actual.</p> : null}
      {stats ? <>
        <section className="metric-grid">
          <article className="metric-card"><span>Eventos realizados</span><div><strong>{stats.eventCount}</strong><small>en el período</small></div></article>
          <article className="metric-card"><span>Valor contratado</span><div><strong>{formatCop(stats.contractedCop)}</strong><small>en el período</small></div></article>
        </section>
        <article className="content-card">
          <div className="section-heading"><div><span className="eyebrow">Reporte por músico</span><h2>Participaciones</h2></div></div>
          {stats.members.length ? <div className="record-list">{stats.members.map(({ memberId, name, eventCount, contractedCop }) => (
            <article className="record-row" key={memberId}><div className="record-avatar" aria-hidden="true">{eventCount}</div><div className="record-row__body"><strong>{name}</strong><span>{eventCount} {eventCount === 1 ? "evento" : "eventos"}</span><small>{formatCop(contractedCop)} contratado</small></div></article>
          ))}</div> : <div className="empty-state"><h3>Sin participaciones en este mes</h3><p>Las participaciones realizadas aparecerán en este reporte.</p></div>}
        </article>
      </> : <p className="action-message action-message--error" role="alert">No se pudo cargar el reporte. Vuelve a intentar con el mes seleccionado.</p>}
    </div>
  );
}
