"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

const reviewInput = z.object({
  eventId: z.coerce.number().int().positive(),
  step: z.enum(["close", "reopen"]),
  reviewed: z.literal("yes").optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function updateFinancialReviewAction(_previous: string, formData: FormData) {
  const parsed = reviewInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return "Revisa los datos del cierre financiero.";
  const { eventId, step, reviewed, reason } = parsed.data;
  if (step === "close" && reviewed !== "yes") return "Confirma que revisaste participantes, gastos y saldos.";
  if (step === "reopen" && (reason?.length ?? 0) < 5) return "Escribe un motivo de reapertura de al menos 5 caracteres.";

  await requireOwnerContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_event_financial_review", {
    p_event_id: eventId,
    p_step: step,
    p_review_confirmed: reviewed === "yes",
    p_reason: reason ?? null,
  });
  if (error?.code === "23514" || error?.code === "22023") return error.message;
  if (error) return "No se pudo actualizar el cierre financiero. Comprueba el estado del evento.";

  revalidatePath("/eventos");
  revalidatePath("/inicio");
  revalidatePath(`/eventos/${eventId}`);
  redirect(`/eventos/${eventId}?revision-financiera=${step}`);
}
