"use server";

import { revalidatePath } from "next/cache";

import { eventExpenseSchema } from "@/features/expenses/domain";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export type ExpenseFormState = { status: "idle" | "error" | "success"; message: string };

export async function createEventExpenseAction(
  _previousState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const parsed = eventExpenseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Revisa los datos del gasto." };
  const sourceExpense = formData.get("expenseId");
  const sourceExpenseId = sourceExpense ? Number(sourceExpense) : null;
  if (sourceExpenseId !== null && (!Number.isSafeInteger(sourceExpenseId) || sourceExpenseId <= 0)) return { status: "error", message: "Gasto presupuestado inválido." };
  try {
    await requireOwnerContext();
    const supabase = await createClient();
    const { error } = await supabase.rpc("register_event_expense", {
      requested_event_id: parsed.data.eventId,
      requested_category_id: parsed.data.categoryId,
      requested_description: parsed.data.description,
      requested_payee_name: parsed.data.payeeName,
      requested_amount_cop: parsed.data.amountCop,
      requested_expense_date: parsed.data.expenseDate,
      requested_notes: parsed.data.notes || null,
      requested_expense_id: sourceExpenseId,
    });
    if (error && ["22023", "23514", "P0002"].includes(error.code)) return { status: "error", message: error.message };
    if (error) throw error;
    revalidatePath(`/eventos/${parsed.data.eventId}`);
    revalidatePath("/inicio");
    return { status: "success", message: "Gasto registrado correctamente." };
  } catch {
    return { status: "error", message: "No fue posible registrar el gasto." };
  }
}
