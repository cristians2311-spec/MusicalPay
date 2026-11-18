import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { BudgetOption } from "./budget";

export async function getRevisionBudget(revisionId: number, bandId: number, optionId?: number) {
  const supabase = await createClient();
  let query = supabase.from("quote_options").select("id,option_number,name,price_cop,half_tanda_units,break_minutes,required_advance_cop,customer_conditions,budget_recorded,loss_acknowledged").eq("revision_id", revisionId).eq("band_id", bandId);
  if (optionId !== undefined) query = query.eq("id", optionId);
  const { data: options, error } = await query.order("option_number");
  if (error) throw new Error("No se pudo cargar el presupuesto.");
  if (!options?.length) return [];
  const ids = options.map((option) => option.id);
  const [{ data: people, error: peopleError }, { data: expenses, error: expensesError }] = await Promise.all([
    supabase.from("quote_budget_people").select("id,option_id,member_id,label,cost_cop").eq("band_id", bandId).in("option_id", ids).order("id"),
    supabase.from("quote_estimated_expenses").select("option_id,category_id,description,amount_cop").eq("band_id", bandId).in("option_id", ids).order("id"),
  ]);
  if (peopleError || expensesError) throw new Error("No se pudo cargar el detalle del presupuesto.");
  const personIds = (people ?? []).map((person) => person.id);
  const { data: roles, error: rolesError } = personIds.length ? await supabase.from("quote_budget_person_roles").select("budget_person_id,role_id").eq("band_id", bandId).in("budget_person_id", personIds) : { data: [], error: null };
  if (rolesError) throw new Error("No se pudieron cargar los roles del presupuesto.");
  return options.map((option) => {
    const optionPeople = (people ?? []).filter((person) => person.option_id === option.id);
    const budget: BudgetOption = {
      name: option.name, priceCop: Number(option.price_cop), durationTandas: option.half_tanda_units / 2,
      breakMinutes: option.break_minutes, requiredAdvanceCop: option.required_advance_cop ?? "", customerConditions: option.customer_conditions ?? "",
      lossAcknowledged: option.loss_acknowledged,
      people: optionPeople.map((person) => ({ label: person.label ?? "", memberId: person.member_id ? Number(person.member_id) : undefined, costCop: Number(person.cost_cop), roleIds: (roles ?? []).filter((role) => role.budget_person_id === person.id).map((role) => Number(role.role_id)) })),
      expenses: (expenses ?? []).filter((expense) => expense.option_id === option.id).map((expense) => ({ categoryId: Number(expense.category_id), description: expense.description, amountCop: Number(expense.amount_cop) })),
    };
    return { id: Number(option.id), number: option.option_number, recorded: Boolean(option.budget_recorded), budget, people: optionPeople };
  });
}
