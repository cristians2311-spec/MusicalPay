import "server-only";

import { getRevisionBudget } from "@/features/quotes/budget-data";
import type { createClient } from "@/lib/supabase/server";

export async function getEventBudgetData(supabase: Awaited<ReturnType<typeof createClient>>, bandId: number, acceptanceId: number | null) {
  if (!acceptanceId) return null;
  const { data: acceptance, error } = await supabase.from("quote_acceptances").select("option_id,revision_id,quote_id").eq("id", acceptanceId).eq("band_id", bandId).single();
  if (error || !acceptance) throw new Error("No se pudo consultar el presupuesto aceptado.");
  const [option] = await getRevisionBudget(Number(acceptance.revision_id), bandId, Number(acceptance.option_id));
  if (!option?.recorded) return null;

  // The accepted lineup also displays the names of archived members.
  const members = await supabase.from("members").select("id,name,is_active,archived_at").eq("band_id", bandId).order("name");
  return { quoteId: acceptance.quote_id, option, members };
}
