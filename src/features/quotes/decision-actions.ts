"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

const decisionInput = z.object({
  quoteId: z.coerce.number().int().positive(),
  revisionId: z.coerce.number().int().positive(),
  decision: z.enum(["rejected", "expired", "cancelled"]),
});

export async function recordQuoteDecisionAction(_previous: string, formData: FormData) {
  const parsed = decisionInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return "Selecciona una decisión para la cotización.";

  const { quoteId, revisionId, decision } = parsed.data;
  await requireOwnerContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_quote_decision", {
    p_quote_id: quoteId, p_revision_id: revisionId, p_decision: decision,
  });
  if (error) return "No se pudo registrar la decisión. Comprueba la vigencia y el estado de esta revisión.";

  revalidatePath("/cotizaciones");
  revalidatePath(`/cotizaciones/${quoteId}`);
  redirect(`/cotizaciones/${quoteId}?decision=1`);
}
