import { SubmitButton } from "@/components/ui/submit-button";
import { getRevisionBudget } from "../budget-data";
import { formatCop, getQuotePresentationLabels } from "../domain";
import { acceptQuoteOptionAction } from "../lifecycle-actions";
import { BudgetSummary } from "./budget-summary";

export async function QuoteBudgetDetails({ revisionId, bandId, quoteId, canAccept }: { revisionId: number; bandId: number; quoteId: number; canAccept: boolean }) {
  const options = await getRevisionBudget(revisionId, bandId);
  const presentation = getQuotePresentationLabels(options.length);
  return <section className="option-stack quote-proposals">{options.map((option) => <article className="form-panel" key={option.id}>
    <div className="section-heading"><div><span className="eyebrow">{presentation.showOptionNumber ? `Opción ${option.number}` : "Propuesta"}</span><h2>{option.budget.name}</h2></div><strong>{formatCop(option.budget.priceCop)}</strong></div>
    <p>{option.recorded ? `${option.budget.people.length} integrantes · ` : ""}{option.budget.durationTandas} tanda(s) · {option.budget.breakMinutes} min de descanso</p>
    {option.budget.customerConditions ? <p>{option.budget.customerConditions}</p> : null}
    {option.recorded ? <details open><summary>Presupuesto interno privado</summary><div className="record-list">{option.budget.people.map((person, index) => <div className="record-row" key={index}><div className="record-row__body"><strong>{person.label || `Integrante ${index + 1}`}</strong><span>{formatCop(person.costCop)}</span></div></div>)}{option.budget.expenses.map((expense, index) => <div className="record-row" key={`expense-${index}`}><div className="record-row__body"><strong>{expense.description}</strong><span>{formatCop(expense.amountCop)}</span></div></div>)}</div><BudgetSummary option={option.budget} showResult /></details> : <p className="field-help">Sin presupuesto registrado. Crea una nueva revisión para calcular su viabilidad.</p>}
    {canAccept ? <form action={acceptQuoteOptionAction}><input name="quoteId" type="hidden" value={quoteId} /><input name="optionId" type="hidden" value={option.id} /><label className="checkbox-row"><input name="advanceWaived" type="checkbox" /><span>Reservar sin exigir anticipo</span></label><SubmitButton pendingLabel="Creando evento…">Aceptar esta opción y crear evento</SubmitButton></form> : null}
  </article>)}</section>;
}
