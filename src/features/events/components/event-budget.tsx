import Link from "next/link";
import { calculateQuoteBudget } from "@/features/quotes/budget";
import { formatCop } from "@/features/quotes/domain";
import { calculateEventBudget } from "../budget";
import type { getEventBudgetData } from "../event-budget-data";
import { BudgetMemberForm } from "./budget-member-form";

type Rows<T> = { data: T[] | null; error: unknown };

export async function EventBudget({ eventId, priceCop, editable, data, participationRows, memberRows, memberRoleRows, expenseRows }: {
  eventId: number; priceCop: number; editable: boolean;
  data: ReturnType<typeof getEventBudgetData>;
  participationRows: Rows<{
    id: number;
    member_id: number;
    budget_person_id: number | null;
    agreed_fee_cop: number;
    participation_status: string;
    member: { name: string } | null;
  }>;
  memberRows: Rows<{ id: number; name: string }>;
  memberRoleRows: Rows<{ member_id: number; role_id: number }>;
  expenseRows: Rows<{ estimated_amount_cop: number | null; actual_amount_cop: number | null }>;
}) {
  const accepted = await data.catch(() => ({ failed: true } as const));
  if (!accepted) return null;
  if ("failed" in accepted || memberRows.error || participationRows.error || memberRoleRows.error || expenseRows.error) return <p className="action-message action-message--error" role="alert">No se pudo cargar la formación presupuestada. Actualiza la página antes de continuar.</p>;
  const { option } = accepted;
  const people = option.people;
  const participations = (participationRows.data ?? []).filter((person) => !["absent", "replaced"].includes(person.participation_status));
  const members = memberRows.data ?? [];
  const roles = memberRoleRows.data ?? [];
  const original = calculateQuoteBudget(option.budget);
  const current = calculateEventBudget({ priceCop, people: people.map((person) => ({ id: Number(person.id), costCop: Number(person.cost_cop) })), participations: participations.map((person) => ({ budgetPersonId: person.budget_person_id ? Number(person.budget_person_id) : null, feeCop: Number(person.agreed_fee_cop) })), expenses: (expenseRows.data ?? []).map((expense) => ({ estimatedCop: expense.estimated_amount_cop, actualCop: expense.actual_amount_cop })) });
  return <article className="content-card event-budget"><div className="section-heading"><div><span className="eyebrow">Presupuesto aceptado · privado</span><h2>Formación y resultado</h2></div><Link className="text-link" href={`/cotizaciones/${accepted.quoteId}`}>Ver cotización</Link></div>
    <dl className="budget-totals"><div><dt>Costo presupuestado original</dt><dd>{formatCop(original.totalCostCop)}</dd></div><div><dt>Utilidad adicional original</dt><dd>{formatCop(original.profitCop)}</dd></div><div><dt>Costo con ajustes</dt><dd>{formatCop(current.projectedCostCop)}</dd></div><div className="budget-totals__total"><dt>Utilidad adicional con ajustes</dt><dd>{formatCop(current.profitCop)}</dd></div></dl>
    <p className="field-help">{current.pendingPeople || current.pendingExpenses ? `Proyección: faltan ${current.pendingPeople} integrante(s) por asignar y ${current.pendingExpenses} gasto(s) por confirmar. Se conservan sus costos estimados en el cálculo.` : "Todos los integrantes y gastos tienen valores confirmados."} Las deudas a músicos nacen al marcar el evento como realizado.</p>
    {people.map((person, index) => {
      const assigned = participations.find((participation) => participation.budget_person_id === person.id);
      const requiredRoles = option.budget.people[index]?.roleIds ?? [];
      const available = members.filter((member) =>
        requiredRoles.every((roleId) => roles.some((role) => role.member_id === member.id && Number(role.role_id) === roleId)) &&
        !participations.some((participation) => participation.member_id === member.id && participation.id !== assigned?.id),
      );
      const assignedName = assigned?.member?.name;
      return <section className="event-budget__person" key={person.id}><h3>{person.label || `Integrante ${index + 1}`}</h3><p>Presupuestado: {formatCop(person.cost_cop)}{assigned ? ` · ${assignedName ?? "Músico asignado"}: ${formatCop(assigned.agreed_fee_cop)}` : " · Pendiente de asignación"}</p>{editable ? available.length ? <BudgetMemberForm key={`${person.id}-${assigned?.member_id ?? 0}-${assigned?.agreed_fee_cop ?? person.cost_cop}`} eventId={eventId} personId={Number(person.id)} members={available.map((member) => ({ id: Number(member.id), name: String(member.name) }))} memberId={assigned ? Number(assigned.member_id) : person.member_id ? Number(person.member_id) : undefined} feeCop={Number(assigned?.agreed_fee_cop ?? person.cost_cop)} /> : <p className="field-help">No hay músicos disponibles con estos roles. <Link className="text-link" href="/musicos">Registrar o revisar músicos</Link></p> : null}</section>;
    })}
  </article>;
}
