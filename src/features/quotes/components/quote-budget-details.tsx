import { getActiveCollectionMethods } from "@/features/collections/data";
import { createClient } from "@/lib/supabase/server";
import { getRevisionBudget } from "../budget-data";
import { formatCop, getQuotePresentationLabels } from "../domain";
import { AcceptQuoteForm } from "./accept-quote-form";
import { BudgetSummary } from "./budget-summary";

export async function QuoteBudgetDetails({ revisionId, bandId, quoteId, canAccept }: { revisionId: number; bandId: number; quoteId: number; canAccept: boolean }) {
  const [options, methods] = await Promise.all([
    getRevisionBudget(revisionId, bandId),
    canAccept ? createClient().then((db) => getActiveCollectionMethods(db, bandId)) : [],
  ]);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
  const presentation = getQuotePresentationLabels(options.length);
  return <section className="option-stack quote-proposals">{options.map((option) => <article className="form-panel" key={option.id}>
    <div className="section-heading"><div><span className="eyebrow">{presentation.showOptionNumber ? `Opción ${option.number}` : "Propuesta"}</span><h2>{option.budget.name}</h2></div><strong>{formatCop(option.budget.priceCop)}</strong></div>
    <p>{option.recorded ? `${option.budget.people.length} integrantes · ` : ""}{option.budget.durationTandas} tanda(s) · {option.budget.breakMinutes} min de descanso</p>
    {option.budget.customerConditions ? <p>{option.budget.customerConditions}</p> : null}
    {option.recorded ? <details open><summary>Presupuesto interno privado</summary><div className="record-list">{option.budget.people.map((person, index) => <div className="record-row" key={index}><div className="record-row__body"><strong>{person.label || `Integrante ${index + 1}`}</strong><span>{formatCop(person.costCop)}</span></div></div>)}{option.budget.expenses.map((expense, index) => <div className="record-row" key={`expense-${index}`}><div className="record-row__body"><strong>{expense.description}</strong><span>{formatCop(expense.amountCop)}</span></div></div>)}</div><BudgetSummary option={option.budget} showResult /></details> : <p className="field-help">Sin presupuesto registrado. Crea una nueva revisión para calcular su viabilidad.</p>}
    {canAccept ? <AcceptQuoteForm quoteId={quoteId} optionId={option.id} priceCop={option.budget.priceCop} requiredAdvanceCop={Number(option.budget.requiredAdvanceCop)} methods={methods} today={today} receiptKey={crypto.randomUUID()} /> : null}
  </article>)}</section>;
}
