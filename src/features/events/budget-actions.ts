"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { copAmountSchema } from "@/features/quotes/budget";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

const assignmentSchema = z.object({ eventId: z.coerce.number().int().positive(), budgetPersonId: z.coerce.number().int().positive(), memberId: z.coerce.number().int().positive(), feeCop: copAmountSchema });

export async function assignBudgetMemberAction(_previous: { message: string; success: boolean }, formData: FormData) {
  const parsed = assignmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { success: false, message: "Selecciona un músico y escribe su pago total en COP enteros." };
  try {
    await requireOwnerContext();
    const supabase = await createClient();
    const { error } = await supabase.rpc("assign_budget_member", { p_event_id: parsed.data.eventId, p_budget_person_id: parsed.data.budgetPersonId, p_member_id: parsed.data.memberId, p_fee: parsed.data.feeCop });
    if (error) return { success: false, message: error.message.includes("duplicate") ? "Ese músico ya está asignado al evento. Una persona debe tener un solo pago total." : error.message };
    revalidatePath(`/eventos/${parsed.data.eventId}`);
    return { success: true, message: "Asignación y pago acordado guardados. El presupuesto original se conserva." };
  } catch {
    return { success: false, message: "No se pudo guardar la asignación. Inténtalo nuevamente." };
  }
}
