import { SubmitButton } from "@/components/ui/submit-button";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { EventBudget } from "@/features/events/components/event-budget";
import { ParticipationForm } from "@/features/events/components/participation-form";
import { cancelEventAction, markEventPerformedAction } from "@/features/events/participation-actions";
import { ExpenseForm } from "@/features/expenses/components/expense-form";
import { formatCop, optionalDisplayText } from "@/features/quotes/domain";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export default async function EventDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const query = await searchParams;
  const eventId = Number((await params).id);
  if (!Number.isSafeInteger(eventId) || eventId <= 0) notFound();
  const ownerResult = await findOwnerContext();
  if (!ownerResult.context) return <p>{ownerResult.error}</p>;
  const supabase = await createClient();
  const { data: event } = await supabase.from("events").select("id,event_number,client_id,acceptance_id,occasion,agreed_price_cop,operational_status,event_date,starts_at,half_tanda_units,venue,address").eq("id", eventId).eq("band_id", ownerResult.context.bandId).maybeSingle();
  if (!event) notFound();
  const [{ data: client }, { data: participations }, { data: members }, { data: memberRoles }, { data: roles }, { data: expenses }, { data: expenseCategories }] = await Promise.all([
    supabase.from("clients").select("name,phone").eq("id", event.client_id).eq("band_id", ownerResult.context.bandId).single(),
    supabase.from("event_participations").select("id,member_id,agreed_fee_cop,participation_status").eq("event_id", eventId).eq("band_id", ownerResult.context.bandId).order("id"),
    supabase.from("members").select("id,name").eq("band_id", ownerResult.context.bandId).eq("is_active", true).is("archived_at", null).order("name"),
    supabase.from("member_roles").select("member_id,role_id").eq("band_id", ownerResult.context.bandId),
    supabase.from("roles").select("id,name").eq("band_id", ownerResult.context.bandId).eq("is_active", true).order("sort_order").order("name"),
    supabase.from("event_expenses").select("id,category_id,description,payee_name,estimated_amount_cop,actual_amount_cop,expense_date").eq("event_id", eventId).eq("band_id", ownerResult.context.bandId).order("expense_date", { ascending: false }),
    supabase.from("expense_categories").select("id,name").eq("band_id", ownerResult.context.bandId).eq("is_active", true).order("sort_order").order("name"),
  ]);
  const roleMap = new Map((roles ?? []).map((role) => [role.id, role.name]));
  const assignedMemberIds = new Set((participations ?? []).map((participation) => participation.member_id));
  const memberOptions = (members ?? []).filter((member) => !assignedMemberIds.has(member.id)).map((member) => ({ id: member.id, name: member.name, roles: (memberRoles ?? []).filter((assignment) => assignment.member_id === member.id).flatMap((assignment) => { const name = roleMap.get(assignment.role_id); return name ? [{ id: assignment.role_id, name }] : []; }) })).filter((member) => member.roles.length > 0);
  const memberNames = new Map((members ?? []).map((member) => [member.id, member.name]));
  const editable = event.operational_status !== "performed" && event.operational_status !== "cancelled";
  const categoryNames = new Map((expenseCategories ?? []).map((category) => [category.id, category.name]));
  const expenseTotal = (expenses ?? []).reduce((sum, expense) => sum + (expense.actual_amount_cop ?? 0), 0);
  const address = optionalDisplayText(event.address);
  return (
    <div className="page-stack event-detail">
      {query.error === "nomina" ? <p className="action-message action-message--error" role="alert">Revisa la nómina: asigna todos los integrantes presupuestados antes de marcar el evento como realizado.</p> : null}
      <section className="page-heading"><div><span className="eyebrow">EV-{String(event.event_number).padStart(4, "0")}</span><h1>{event.occasion}</h1><p>{client?.name ?? "Cliente"} · {event.event_date} · {event.venue}</p></div><Link className="text-link" href="/eventos">Volver</Link></section>
      <article className="content-card"><div className="section-heading"><div><span className="eyebrow">Acuerdo</span><h2>{formatCop(event.agreed_price_cop)}</h2></div></div><p>{event.half_tanda_units / 2} tanda(s){event.starts_at ? ` · ${new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Bogota" }).format(new Date(event.starts_at))}` : ""}{address ? ` · ${address}` : ""}</p></article>
      <EventBudget eventId={eventId} bandId={ownerResult.context.bandId} acceptanceId={event.acceptance_id} priceCop={Number(event.agreed_price_cop)} editable={editable} />
      <article className="content-card">
        <div className="section-heading"><div><span className="eyebrow">Nómina del evento</span><h2>{participations?.length ?? 0} músico(s)</h2></div></div>
        {participations?.length ? <div className="record-list">{participations.map((participation) => <article className="record-row" key={participation.id}><div className="record-avatar"><Icon name="users" size={18} /></div><div className="record-row__body"><strong>{memberNames.get(participation.member_id) ?? "Músico"}</strong><span>{formatCop(participation.agreed_fee_cop)}</span><small>{participation.participation_status === "performed" ? "Participación realizada" : "Asignado"}</small></div></article>)}</div> : <p>Aún no has asignado músicos a este evento.</p>}
      </article>
      {editable ? <article className="form-panel"><div className="form-section-heading"><span className="eyebrow">Asignación</span><h2>Agregar músico</h2><p>{memberOptions.length ? "El valor corresponde solamente a esta presentación." : "Todos los músicos disponibles ya están asignados a este evento."}</p></div>{memberOptions.length ? <ParticipationForm eventId={eventId} members={memberOptions} /> : null}</article> : null}
      <article className="content-card event-expenses">
        <div className="section-heading"><div><span className="eyebrow">Gastos del presupuesto</span><h2>{formatCop(expenseTotal)} pagados</h2></div></div>
        <p className="field-help">Confirma el valor pagado de cada gasto previsto en la cotización.</p>
        {expenses?.length ? <div className="record-list">{expenses.map((expense) => <article className="record-row" key={expense.id}>
          <div className="record-row__body">
            <strong>{expense.description} · {expense.actual_amount_cop === null ? `Estimado: ${formatCop(expense.estimated_amount_cop ?? 0)}` : formatCop(expense.actual_amount_cop)}</strong>
            <span>{expense.actual_amount_cop === null ? "Pendiente de confirmar; no es un pago registrado." : expense.payee_name === "Sin especificar" ? "Pago registrado" : expense.payee_name}</span>
            <small>{categoryNames.get(expense.category_id) ?? "Gasto"}{expense.expense_date ? ` · ${expense.expense_date}` : ""}</small>
            {expense.actual_amount_cop === null && event.operational_status !== "cancelled" ? <details className="event-expense-confirm"><summary>Confirmar pago de este gasto</summary><ExpenseForm eventId={eventId} categories={expenseCategories ?? []} defaultDate={event.event_date} planned={{ id: Number(expense.id), categoryId: Number(expense.category_id), description: expense.description, amountCop: Number(expense.estimated_amount_cop ?? 0) }} /></details> : null}
          </div>
        </article>)}</div> : <p>No hay gastos presupuestados para este evento.</p>}
      </article>
      {editable ? <section className="event-actions" aria-label="Cierre del evento">
        <article className="form-panel event-complete">
          <div className="form-section-heading"><span className="eyebrow">Al terminar la presentación</span><h2>Finalizar evento</h2><p>Revisa los músicos y sus pagos antes de confirmar que se realizó la presentación.</p></div>
          {!participations?.length ? <p className="field-help">Asigna al menos un músico para poder finalizar.</p> : null}
          <form action={markEventPerformedAction}><input name="eventId" type="hidden" value={eventId} /><SubmitButton disabled={!participations?.length} pendingLabel="Confirmando…">Marcar evento como realizado</SubmitButton></form>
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
    </div>
  );
}
