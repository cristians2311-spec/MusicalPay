export function calculateEventBudget(data: {
  priceCop: number;
  people: { id: number; costCop: number }[];
  participations: { budgetPersonId: number | null; feeCop: number }[];
  expenses: { estimatedCop: number | null; actualCop: number | null }[];
}) {
  const assigned = new Set(data.participations.flatMap((person) => person.budgetPersonId === null ? [] : [person.budgetPersonId]));
  const unassigned = data.people.filter((person) => !assigned.has(person.id));
  const projectedCostCop = data.participations.reduce((sum, person) => sum + person.feeCop, 0)
    + unassigned.reduce((sum, person) => sum + person.costCop, 0)
    + data.expenses.reduce((sum, expense) => sum + (expense.actualCop ?? expense.estimatedCop ?? 0), 0);
  return { projectedCostCop, profitCop: data.priceCop - projectedCostCop, pendingPeople: unassigned.length, pendingExpenses: data.expenses.filter((expense) => expense.actualCop === null).length };
}
