import { calculateQuoteBudget } from "../budget";
import { formatCop } from "../domain";

export function BudgetSummary({ option, showResult = false }: { option: Parameters<typeof calculateQuoteBudget>[0]; showResult?: boolean }) {
  const summary = calculateQuoteBudget(option);
  return <div className="budget-summary" aria-live="polite">
    <dl className="budget-totals"><div><dt>{summary.memberCount} integrante(s)</dt><dd>{formatCop(summary.peopleCostCop)}</dd></div><div><dt>Gastos estimados</dt><dd>{formatCop(summary.expensesCostCop)}</dd></div><div className="budget-totals__total"><dt>Costo interno total</dt><dd>{formatCop(summary.totalCostCop)}</dd></div></dl>
    {showResult ? <div className={`budget-result budget-result--${summary.viability}`} role="status">
      <strong>{summary.viability === "loss" ? "Cotización inviable" : "Cotización viable"}</strong>
      <span>{summary.viability === "loss" ? `Faltan ${formatCop(-summary.profitCop)} para cubrir los costos.` : summary.viability === "break_even" ? "Cubre los costos, sin utilidad adicional." : `Utilidad adicional estimada: ${formatCop(summary.profitCop)}`}</span>
      <small>Tu pago como integrante está incluido en el costo. Esta diferencia es adicional.</small>
    </div> : null}
  </div>;
}
