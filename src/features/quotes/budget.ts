import { z } from "zod";
import { quoteDraftSchema } from "./domain";

export const copAmountSchema = z.union([z.number(), z.string().trim().min(1, "Escribe un valor, incluso si es cero.")]).pipe(z.coerce.number<string | number>().int().min(0).max(999_999_999));
const optionalMemberId = z.preprocess((value) => value === "" || value === null ? undefined : value, z.coerce.number().int().positive().optional());

export const budgetPersonSchema = z.object({
  label: z.string().trim().max(120).default(""),
  memberId: optionalMemberId,
  roleIds: z.array(z.coerce.number().int().positive()).min(1).max(20).refine((ids) => new Set(ids).size === ids.length, "No repitas el mismo rol."),
  costCop: copAmountSchema,
});
export const budgetExpenseSchema = z.object({
  categoryId: z.coerce.number().int().positive(),
  description: z.string().trim().min(2).max(240),
  amountCop: copAmountSchema,
});
export const quoteBudgetSchema = z.object({
  people: z.array(budgetPersonSchema).min(1, "Agrega al menos un integrante.").max(40),
  expenses: z.array(budgetExpenseSchema).max(30),
}).refine(({ people }) => {
  const ids = people.flatMap((person) => person.memberId ? [person.memberId] : []);
  return new Set(ids).size === ids.length;
}, "Una persona con varios roles debe tener un solo pago total.");

export const budgetOptionSchema = quoteDraftSchema.shape.options.element.extend({
  priceCop: copAmountSchema,
  ...quoteBudgetSchema.shape,
  lossAcknowledged: z.boolean().default(false),
}).superRefine((option, context) => {
  const result = quoteBudgetSchema.safeParse(option);
  if (!result.success) for (const issue of result.error.issues) context.addIssue({ code: "custom", path: issue.path, message: issue.message });
  if (calculateQuoteBudget(option).profitCop < 0 && !option.lossAcknowledged) {
    context.addIssue({ code: "custom", path: ["lossAcknowledged"], message: "Reconoce la advertencia para continuar con una cotización inviable." });
  }
});

export const budgetQuoteSchema = quoteDraftSchema.extend({
  eventDate: z.iso.date("Selecciona una fecha válida."),
  quoteId: optionalMemberId,
  baseRevisionNumber: z.coerce.number().int().min(0).max(32766).default(0),
  options: z.array(budgetOptionSchema).min(1).max(5),
});
export type BudgetOption = z.infer<typeof budgetOptionSchema>;
export type BudgetQuote = z.infer<typeof budgetQuoteSchema>;
export type QuoteBudget = z.infer<typeof quoteBudgetSchema>;

export function calculateQuoteBudget(option: {
  priceCop: number | string;
  people: { costCop: number | string; roleIds?: number[] }[];
  expenses: { amountCop: number | string }[];
  durationTandas?: number | string;
}) {
  const peopleCostCop = option.people.reduce((total, person) => total + Number(person.costCop || 0), 0);
  const expensesCostCop = option.expenses.reduce((total, expense) => total + Number(expense.amountCop || 0), 0);
  const totalCostCop = peopleCostCop + expensesCostCop;
  const profitCop = Number(option.priceCop || 0) - totalCostCop;
  return { peopleCostCop, expensesCostCop, totalCostCop, profitCop, memberCount: option.people.length, viability: profitCop < 0 ? "loss" : profitCop === 0 ? "break_even" : "profitable" };
}

export function toPublicQuoteOption(option: BudgetOption) {
  return {
    name: option.name, priceCop: option.priceCop, durationTandas: option.durationTandas,
    breakMinutes: option.breakMinutes, requiredAdvanceCop: option.requiredAdvanceCop,
    customerConditions: option.customerConditions, memberCount: option.people.length,
    includedServices: [...new Set(option.expenses.map((expense) => expense.description))].join(" · "),
  };
}
