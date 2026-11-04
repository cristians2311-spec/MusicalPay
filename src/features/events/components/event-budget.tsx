import Link from "next/link";
import { calculateQuoteBudget } from "@/features/quotes/budget";
import { getRevisionBudget } from "@/features/quotes/budget-data";
import { formatCop } from "@/features/quotes/domain";
import { createClient } from "@/lib/supabase/server";
import { calculateEventBudget } from "../budget";
import { BudgetMemberForm } from "./budget-member-form";

export async function EventBudget({ eventId, bandId, acceptanceId, priceCop, editable }: { eventId: number; bandId: number; acceptanceId: number | null; priceCop: number; editable: boolean }) {
  if (!acceptanceId) return null;
  const supabase = await createClient();
  const { data: acceptance } = await supabase.from("quote_acceptances").select("option_id,revision_id,quote_id").eq("id", acceptanceId).eq("band_id", bandId).single();
  if (!acceptance) return null;
  const options = await getRevisionBudget(Number(acceptance.revision_id), bandId);
  const option = options.find((option) => option.id === Number(acceptance.option_id));
  if (!option?.recorded) return null;
  const results = await Promise.all([
    supabase.from("quote_budget_people").select("id,label,member_id,cost_cop").eq("option_id", option.id).eq("band_id", bandId).order("id"),
    supabase.from("event_participations").select("id,member_id,budget_person_id,agreed_fee_cop,participation_status").eq("event_id", eventId).eq("band_id", bandId),
    supabase.from("members").select("id,name,is_active,archived_at").eq("band_id", bandId).order("name"),
    supabase.from("member_roles").select("member_id,role_id").eq("band_id", bandId),
    supabase.from("event_expenses").select("estimated_amount_cop,actual_amount_cop").eq("event_id", eventId).eq("band_id", bandId),
  ]);
  if (results.some((result) => result.error)) return <p role="alert">No se pudo cargar la formación presupuestada. Actualiza la página antes de continuar.</p>;
  const people = results[0].data ?? [];
  const participations = (results[1].data ?? []).filter((person) => !["absent", "replaced"].includes(person.participation_status));
  const members = results[2].data ?? [];
  const roles = results[3].data ?? [];
  const original = calculateQuoteBudget(option.budget);
  const current = calculateEventBudget({ priceCop, people: people.map((person) => ({ id: Number(person.id), costCop: Number(person.cost_cop) })), participations: participations.map((person) => ({ budgetPersonId: person.budget_person_id ? Number(person.budget_person_id) : null, feeCop: Number(person.agreed_fee_cop) })), expenses: (results[4].data ?? []).map((expense) => ({ estimatedCop: expense.estimated_amount_cop, actualCop: expense.actual_amount_cop })) });
  return <article className="content-card event-budget"><div className="section-heading"><div><span className="eyebrow">Presupuesto aceptado · privado</span><h2>Formación y resultado</h2></div><Link className="text-link" href={`/cotizaciones/${acceptance.quote_id}`}>Ver cotización</Link></div>
    <dl className="budget-totals"><div><dt>Costo presupuestado original</dt><dd>{formatCop(original.totalCostCop)}</dd></div><div><dt>Utilidad adicional original</dt><dd>{formatCop(original.profitCop)}</dd></div><div><dt>Costo con ajustes</dt><dd>{formatCop(current.projectedCostCop)}</dd></div><div className="budget-totals__total"><dt>Utilidad adicional con ajustes</dt><dd>{formatCop(current.profitCop)}</dd></div></dl>
    <p className="field-help">{current.pendingPeople || current.pendingExpenses ? `Proyección: faltan ${current.pendingPeople} integrante(s) por asignar y ${current.pendingExpenses} gasto(s) por confirmar. Se conservan sus costos estimados en el cálculo.` : "Todos los integrantes y gastos tienen valores confirmados."} Las deudas a músicos nacen al marcar el evento como realizado.</p>
    {people.map((person, index) => {
      const assigned = participations.find((participation) => participation.budget_person_id === person.id);
      const requiredRoles = option.budget.people[index]?.roleIds ?? [];
      const available = members.filter((member) => member.is_active && !member.archived_at && requiredRoles.every((roleId) => roles.some((role) => role.member_id === member.id && Number(role.role_id) === roleId)) && !participations.some((participation) => participation.member_id === member.id && participation.id !== assigned?.id));
      const assignedName = members.find((member) => member.id === assigned?.member_id)?.name;
      return <section className="event-budget__person" key={person.id}><h3>{person.label || `Integrante ${index + 1}`}</h3><p>Presupuestado: {formatCop(person.cost_cop)}{assigned ? ` · ${assignedName ?? "Músico asignado"}: ${formatCop(assigned.agreed_fee_cop)}` : " · Pendiente de asignación"}</p>{editable ? available.length ? <BudgetMemberForm key={`${person.id}-${assigned?.member_id ?? 0}-${assigned?.agreed_fee_cop ?? person.cost_cop}`} eventId={eventId} personId={Number(person.id)} members={available.map((member) => ({ id: Number(member.id), name: String(member.name) }))} memberId={assigned ? Number(assigned.member_id) : person.member_id ? Number(person.member_id) : undefined} feeCop={Number(assigned?.agreed_fee_cop ?? person.cost_cop)} /> : <p className="field-help">No hay músicos disponibles con estos roles. <Link className="text-link" href="/musicos">Registrar o revisar músicos</Link></p> : null}</section>;
    })}
  </article>;
}
