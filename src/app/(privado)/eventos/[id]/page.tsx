import { SubmitButton } from "@/components/ui/submit-button";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { EventBudget } from "@/features/events/components/event-budget";
import { FinancialReview } from "@/features/events/components/financial-review";
import { ParticipationForm } from "@/features/events/components/participation-form";
import { RescheduleEventForm } from "@/features/events/components/reschedule-event-form";
import { getEventBudgetData } from "@/features/events/event-budget-data";
import { applyDefaultFormationAction } from "@/features/events/formation-actions";
import { cancelEventAction, markEventPerformedAction } from "@/features/events/participation-actions";
import { eventFinancialStatusLabels, eventStatusLabels, participationStatusLabels } from "@/features/events/status";
import { ExpenseForm } from "@/features/expenses/components/expense-form";
import { optionalDisplayText } from "@/features/quotes/domain";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { formatCop, formatPaymentDate } from "@/lib/formatting";
import { createClient } from "@/lib/supabase/server";

const eventActionErrors: Partial<Record<string, string>> = {
  nomina: "Revisa la nómina y registra la asistencia de los músicos antes de volver a finalizar.",
  cierre: "No se pudo completar el cierre. Recarga la página para comprobar el estado antes de volver a intentarlo.",
  cancelacion: "No se pudo completar la cancelación. Recarga la página para comprobar si se registró la devolución.",
};
const formationResults: Partial<Record<string, { message: string; error: boolean }>> = {
  aplicada: { message: "Se aplicó la formación habitual.", error: false },
  parcial: { message: "Se asignaron los músicos disponibles. Revisa los integrantes sin músico o con roles que cambiaron.", error: false },
  "sin-sugerencias": { message: "La formación habitual no tiene músicos disponibles. Puedes revisar el formato al editar una cotización o agregarlos a mano.", error: true },
  "no-aplica": { message: "La formación habitual solo se aplica a eventos manuales pendientes sin músicos asignados.", error: true },
  error: { message: "No se pudo aplicar la formación habitual. Recarga el evento para comprobar las asignaciones.", error: true },
};
const bogotaInputTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Bogota" });

export default async function EventDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; formacion?: string; "revision-financiera"?: string }> }) {
  const query = await searchParams;
  const eventId = Number((await params).id);
  if (!Number.isSafeInteger(eventId) || eventId <= 0) notFound();
  const ownerResult = await findOwnerContext();
  if (!ownerResult.context) return <p>{ownerResult.error}</p>;
  const supabase = await createClient();
  const bandId = ownerResult.context.bandId;
  const { data: event, error: eventError } = await supabase.from("events").select("id,event_number,client_id,acceptance_id,occasion,agreed_price_cop,operational_status,financial_status,event_date,starts_at,half_tanda_units,venue,address").eq("id", eventId).eq("band_id", bandId).maybeSingle();
  if (eventError) return <div className="page-stack">
    <section className="page-heading"><h1>Evento</h1><Link className="text-link" href="/eventos">Volver a la agenda</Link></section>
    <p role="alert" className="action-message action-message--error">No se pudo cargar el evento. Recarga la página para volver a intentarlo.</p>
  </div>;
  if (!event) notFound();
  const budgetData = getEventBudgetData(supabase, bandId, event.acceptance_id);
  // Start the read early; the nested component still owns its original rejection and loading behavior.
  void budgetData.catch(() => undefined);
  const [clientRow, participationRows, memberRows, memberRoleRows, roleRows, expenseRows, categoryRows] = await Promise.all([
    supabase.from("clients").select("name").eq("id", event.client_id).eq("band_id", bandId).single(),
    supabase.from("event_participations").select("id,member_id,budget_person_id,agreed_fee_cop,participation_status,member:members!event_participations_member_band_fkey(name)")
      .eq("event_id", eventId).eq("band_id", bandId).order("id")
      .overrideTypes<Array<{ id: number; member_id: number; budget_person_id: number | null; agreed_fee_cop: number; participation_status: string; member: { name: string } | null }>, { merge: false }>(),
    supabase.from("members").select("id,name").eq("band_id", bandId).eq("is_active", true).is("archived_at", null).order("name"),
    supabase.from("member_roles").select("member_id,role_id").eq("band_id", bandId),
    supabase.from("roles").select("id,name").eq("band_id", bandId).eq("is_active", true).order("sort_order").order("name"),
    supabase.from("event_expenses").select("id,category_id,description,payee_name,estimated_amount_cop,actual_amount_cop,expense_date").eq("event_id", eventId).eq("band_id", bandId).order("expense_date", { ascending: false }),
    supabase.from("expense_categories").select("id,name").eq("band_id", bandId).eq("is_active", true).order("sort_order").order("name"),
  ]);
  const participations = participationRows.data ?? [];
  const expenses = expenseRows.data ?? [];
  const expenseCategories = categoryRows.data ?? [];
  const assignmentsUnavailable = participationRows.error || memberRows.error || memberRoleRows.error || roleRows.error;
  const roleMap = new Map((roleRows.data ?? []).map((role) => [role.id, role.name]));
  const assignedMemberIds = new Set(participations.map((participation) => participation.member_id));
  const memberOptions = (memberRows.data ?? []).filter((member) => !assignedMemberIds.has(member.id)).map((member) => ({ id: member.id, name: member.name, roles: (memberRoleRows.data ?? []).filter((assignment) => assignment.member_id === member.id).flatMap((assignment) => { const name = roleMap.get(assignment.role_id); return name ? [{ id: assignment.role_id, name }] : []; }) })).filter((member) => member.roles.length > 0);
  const editable = event.operational_status !== "performed" && event.operational_status !== "cancelled" && event.financial_status !== "closed";
  const categoryNames = new Map(expenseCategories.map((category) => [category.id, category.name]));
  const expenseTotal = expenses.reduce((sum, expense) => sum + Number(expense.actual_amount_cop ?? 0), 0);
  const hasAvailableParticipation = participations.some(({ participation_status }) => ["assigned", "confirmed", "performed"].includes(participation_status));
  const address = optionalDisplayText(event.address);
  const actionError = typeof query.error === "string" && Object.hasOwn(eventActionErrors, query.error) ? eventActionErrors[query.error] : undefined;
  const formationResult = typeof query.formacion === "string" && Object.hasOwn(formationResults, query.formacion) ? formationResults[query.formacion] : undefined;
  const canApplyFormation = editable && event.operational_status === "pending" && !event.acceptance_id && !participationRows.error && !participations.length;
  return (
    <div className="page-stack event-detail">
      {actionError ? <p className="action-message action-message--error" role="alert">{actionError}</p> : null}
      {formationResult ? <p className={`action-message action-message--${formationResult.error ? "error" : "success"}`} role={formationResult.error ? "alert" : "status"}>{formationResult.message}</p> : null}
      <section className="page-heading"><div><span className="eyebrow">EV-{String(event.event_number).padStart(4, "0")}</span><h1>{event.occasion}</h1>
        <p>{clientRow.data?.name ? `${clientRow.data.name} · ` : ""}<time dateTime={event.event_date}>{formatPaymentDate(event.event_date)}</time> · {event.venue}</p>
        <p>{eventStatusLabels[event.operational_status] ?? event.operational_status} · {eventFinancialStatusLabels[event.financial_status] ?? event.financial_status}</p>
        {clientRow.error ? <p className="action-message action-message--error" role="alert">No se pudo consultar el cliente de este evento.</p> : null}
      </div><div className="sticky-form-actions"><Link className="text-link" href="/eventos">Volver</Link><Link className="secondary-button" href={`/configuracion/actividad?evento=${event.id}`} prefetch={false}>Ver historial</Link></div></section>
      <article className="content-card"><div className="section-heading"><div><span className="eyebrow">Acuerdo</span><h2>{formatCop(event.agreed_price_cop)}</h2></div></div><p>{event.half_tanda_units / 2} tanda(s){event.starts_at ? ` · ${new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Bogota" }).format(new Date(event.starts_at))}` : ""}{address ? ` · ${address}` : ""}</p></article>
      {editable ? <RescheduleEventForm eventId={eventId} date={event.event_date} startTime={event.starts_at ? bogotaInputTime.format(new Date(event.starts_at)) : ""} venue={event.venue} address={address ?? ""} /> : null}
      <EventBudget
        eventId={eventId}
        data={budgetData}
        priceCop={Number(event.agreed_price_cop)}
        editable={editable}
        participationRows={participationRows}
        memberRows={memberRows}
        memberRoleRows={memberRoleRows}
        expenseRows={expenseRows}
      />
      <article className="content-card">
        <div className="section-heading"><h2>Nómina del evento</h2></div>
        {participationRows.error ? <p className="action-message action-message--error" role="alert">No se pudo cargar la nómina. Recarga la página para volver a intentarlo.</p> : participations.length ? (
          <div className="record-list">{participations.map((participation) => <article className="record-row" key={participation.id}>
            <div className="record-avatar" aria-hidden="true"><Icon name="users" size={18} /></div><div className="record-row__body">
              <strong>{participation.member?.name ?? "Músico"}</strong>
              <span>{formatCop(participation.agreed_fee_cop)}</span>
              <small>{participationStatusLabels[participation.participation_status] ?? participation.participation_status}</small>
              {editable && ["assigned", "confirmed"].includes(participation.participation_status) ? <label className="field-group">
                <span className="field-label">Asistencia de {participation.member?.name ?? "este músico"}</span>
                <select className="text-field" name={`attendance-${participation.id}`} form="finish-event" defaultValue="" required>
                  <option value="" disabled>Selecciona asistencia</option>
                  <option value={`performed:${participation.member_id}:${participation.agreed_fee_cop}`}>Participó</option>
                  <option value={`absent:${participation.member_id}:${participation.agreed_fee_cop}`}>No participó</option>
                </select>
              </label> : null}
            </div>
          </article>)}</div>
        ) : <p>Aún no has asignado músicos a este evento.</p>}
      </article>
      {editable ? <article className="form-panel"><div className="form-section-heading"><span className="eyebrow">Asignación</span><h2>Agregar músico</h2></div>
        {canApplyFormation ? <form action={applyDefaultFormationAction}>
          <input name="eventId" type="hidden" value={eventId} />
          <p className="field-help">Copia los músicos, roles y pagos guardados como formación habitual.</p>
          <SubmitButton className="secondary-button" pendingLabel="Aplicando…">Aplicar formación habitual</SubmitButton>
        </form> : null}
        {assignmentsUnavailable ? <p className="action-message action-message--error" role="alert">No se pudo consultar qué músicos se pueden agregar.</p> : memberOptions.length ? <>
          <p>El valor corresponde solamente a esta presentación.</p><ParticipationForm eventId={eventId} members={memberOptions} />
        </> : <p>No hay músicos disponibles con un rol activo para agregar a este evento.</p>}
      </article> : null}
      <article className="content-card event-expenses">
        <div className="section-heading"><div><span className="eyebrow">Gastos del presupuesto</span><h2>{expenseRows.error ? "Gastos del evento" : `${formatCop(expenseTotal)} pagados`}</h2></div></div>
        {categoryRows.error ? <p className="action-message action-message--error" role="alert">No se pudieron consultar las categorías para confirmar gastos.</p> : null}
        {expenseRows.error ? <p className="action-message action-message--error" role="alert">No se pudieron cargar los gastos del evento.</p> : expenses.length ? <div className="record-list">{expenses.map((expense) => <article className="record-row" key={expense.id}>
          <div className="record-row__body">
            <strong>{expense.description} · {expense.actual_amount_cop === null ? `Estimado: ${formatCop(expense.estimated_amount_cop ?? 0)}` : formatCop(expense.actual_amount_cop)}</strong>
            <span>{expense.actual_amount_cop === null ? "Pendiente de confirmar; no es un pago registrado." : expense.payee_name === "Sin especificar" ? "Pago registrado" : expense.payee_name}</span>
            <small>{categoryNames.get(expense.category_id) ?? "Gasto"}{expense.expense_date ? ` · ${expense.expense_date}` : ""}</small>
            {expense.actual_amount_cop === null && event.operational_status !== "cancelled" && event.financial_status !== "closed" && !categoryRows.error ? <details className="event-expense-confirm"><summary>Confirmar pago de este gasto</summary><ExpenseForm eventId={eventId} categories={expenseCategories} defaultDate={event.event_date} planned={{ id: Number(expense.id), categoryId: Number(expense.category_id), description: expense.description, amountCop: Number(expense.estimated_amount_cop ?? 0) }} /></details> : null}
          </div>
        </article>)}</div> : <p>No hay gastos presupuestados para este evento.</p>}
      </article>
      {editable ? <section className="event-actions" aria-label="Cierre del evento">
        <article className="form-panel event-complete">
          <div className="form-section-heading"><span className="eyebrow">Al terminar la presentación</span><h2>Finalizar evento</h2><p>Registra la asistencia en la nómina. Se generará una deuda para cada músico que participó.</p></div>
          {participationRows.error ? <p className="field-help">Recupera la nómina para poder finalizar.</p> : !hasAvailableParticipation ? <p className="field-help">Asigna al menos un músico para poder finalizar.</p> : null}
          <form id="finish-event" action={markEventPerformedAction}><input name="eventId" type="hidden" value={eventId} /><SubmitButton disabled={Boolean(participationRows.error) || !hasAvailableParticipation} pendingLabel="Confirmando…">Marcar evento como realizado</SubmitButton></form>
        </article>
        <details className="content-card event-cancel">
          <summary>Cancelar evento</summary>
          <form action={cancelEventAction} className="form-grid">
            <p className="field-help">Se registrará la devolución total de todos los cobros recibidos.</p>
            <input name="eventId" type="hidden" value={eventId} />
            <label className="field-group"><span className="field-label">Motivo *</span><input className="text-field" maxLength={500} minLength={3} name="reason" required /></label>
            <div><SubmitButton className="secondary-button" pendingLabel="Registrando devolución…">Cancelar evento y registrar devolución</SubmitButton></div>
          </form>
        </details>
      </section> : null}
      {!editable ? <FinancialReview key={event.financial_status} eventId={eventId} closed={event.financial_status === "closed"} result={query["revision-financiera"]} /> : null}
    </div>
  );
}
