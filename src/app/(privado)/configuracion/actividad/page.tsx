import Link from "next/link";
import { notFound } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { formatCop } from "@/lib/formatting";
import { createClient } from "@/lib/supabase/server";

const actionLabels: Record<string, string> = {
  quote_sent: "Cotización emitida",
  quote_accepted: "Cotización aceptada",
  quote_rejected: "Cotización rechazada",
  quote_expired: "Cotización vencida",
  quote_cancelled: "Cotización cancelada",
  event_created: "Evento creado",
  event_confirmed: "Evento confirmado",
  event_performed: "Evento realizado",
  event_cancelled: "Evento cancelado",
  event_pending: "Evento marcado como pendiente",
  event_price_changed: "Valor del evento ajustado",
  event_finance_review: "Cuentas del evento en revisión",
  event_finance_open: "Cuentas del evento abiertas",
  event_finance_closed: "Cuentas del evento cerradas",
  event_rescheduled: "Evento reprogramado",
  event_schedule_changed: "Fecha, hora o lugar del evento actualizado",
  participation_assigned: "Músico asignado",
  participation_updated: "Participación actualizada",
  participation_removed: "Participación retirada",
  expense_recorded: "Gasto registrado",
  expense_removed: "Gasto retirado",
  collections_recorded: "Cobro registrado",
  refunds_recorded: "Devolución registrada",
  payments_recorded: "Pago registrado",
  payment_allocations_recorded: "Pago aplicado al evento",
  financial_correction_recorded: "Corrección financiera registrada",
  clients_updated: "Datos de cliente actualizados",
  members_updated: "Datos de músico actualizados",
  member_payment_details_updated: "Datos de pago del músico actualizados",
  document_removed: "Documento retirado",
  financial_review_closed: "Revisión financiera cerrada",
  financial_review_reopened: "Revisión financiera reabierta",
};
const dateTime = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });
const pageSize = 30;

function parseId(value?: string) {
  if (value === undefined) return null;
  const id = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(id) || id < 1) notFound();
  return id;
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ evento?: string; antes?: string }> }) {
  const owner = await requireOwnerContext();
  const params = await searchParams;
  const eventId = parseId(params.evento);
  const beforeId = parseId(params.antes);
  const db = await createClient();
  let activity = db.from("audit_log").select("id,event_id,action,target_type,target_id,reason,change_summary,created_at").eq("band_id", owner.bandId);
  if (eventId) activity = activity.eq("event_id", eventId);
  if (beforeId) activity = activity.lt("id", beforeId);
  const { data, error } = await activity.order("id", { ascending: false }).limit(pageSize + 1);
  const rows = (data ?? []).slice(0, pageSize);
  const previousPage = data && data.length > pageSize
    ? `/configuracion/actividad?antes=${rows.at(-1)?.id}${eventId ? `&evento=${eventId}` : ""}`
    : null;

  return (
    <div className="page-stack">
      <section className="page-heading">
        <h1>{eventId ? "Historial del evento" : "Historial de actividad"}</h1>
        <Link className="secondary-button" href={eventId ? `/eventos/${eventId}` : "/configuracion"}>Volver</Link>
      </section>
      <article className="content-card">
        {error ? <p className="action-message action-message--error" role="alert">No se pudo consultar el historial. Vuelve a intentarlo.</p> : null}
        {!error && rows.length === 0 ? <p>Aún no hay movimientos registrados en este historial.</p> : null}
        <div className="record-list">
          {rows.map((entry) => {
            const amount = entry.change_summary?.amount_cop;
            const quoteNumber = entry.change_summary?.number;
            return (
              <article className="record-row" key={entry.id}>
                <span className="record-avatar"><Icon name="file" size={18} /></span>
                <div className="record-row__body">
                  <strong>{actionLabels[entry.action] ?? "Cambios registrados"}</strong>
                  <time dateTime={entry.created_at}>{dateTime.format(new Date(entry.created_at))}</time>
                  {typeof amount === "number" ? <span>{formatCop(amount)}</span> : null}
                  {entry.reason ? <span>{entry.reason}</span> : null}
                  {!eventId && entry.event_id ? <Link className="text-link" href={`/eventos/${entry.event_id}`} prefetch={false}>Ver evento</Link> : null}
                  {entry.target_type === "quotes" && typeof quoteNumber === "number" ? (
                    <Link className="text-link" href={`/cotizaciones/${entry.target_id}?revision=${entry.change_summary.revision}`} prefetch={false}>
                      COT-{String(quoteNumber).padStart(6, "0")}
                    </Link>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
        {previousPage ? <Link className="text-link" href={previousPage} prefetch={false}>Ver actividad anterior</Link> : null}
      </article>
    </div>
  );
}
