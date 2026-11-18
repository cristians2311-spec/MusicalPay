"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { budgetQuoteSchema, quoteBudgetSchema } from "./budget";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export type BudgetSaveState = { message: string };

export async function refreshQuoteClientsAction() {
  const owner = await requireOwnerContext();
  const supabase = await createClient();
  const { data, error } = await supabase.from("clients").select("id,name,phone").eq("band_id", owner.bandId).is("archived_at", null).order("name");
  if (error) return { clients: null, message: "No se pudo actualizar la lista de clientes." };
  return { clients: (data ?? []).map((client) => ({ id: Number(client.id), name: String(client.name), phone: client.phone as string | null })), message: "Clientes actualizados." };
}

export async function saveBudgetQuoteAction(_previous: BudgetSaveState, formData: FormData): Promise<BudgetSaveState> {
  let quoteId: number;
  try {
    await requireOwnerContext();
    const raw = formData.get("payload");
    if (typeof raw !== "string" || raw.length > 200_000) return { message: "No se pudo leer la cotización." };
    const parsed = budgetQuoteSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Revisa los datos y el presupuesto." };
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("save_quote_budget", { p_quote_id: parsed.data.quoteId ?? null, p_payload: parsed.data });
    if (error) throw error;
    quoteId = Number(data);
    if (!Number.isSafeInteger(quoteId) || quoteId <= 0) throw new Error("No se confirmó el guardado.");
  } catch (error) {
    return { message: error instanceof Error ? error.message : "No se pudo guardar la cotización. Revisa los datos e inténtalo otra vez." };
  }
  revalidatePath("/cotizaciones");
  revalidatePath(`/cotizaciones/${quoteId}`);
  redirect(`/cotizaciones/${quoteId}?guardada=1`);
}

export async function saveQuoteFormatAction(input: unknown) {
  const parsed = z.object({ name: z.string().trim().min(2).max(120), budget: quoteBudgetSchema, makeDefault: z.boolean().default(false) }).safeParse(input);
  if (!parsed.success) return { message: "Completa los roles, pagos y gastos antes de guardar el formato.", success: false };
  try {
    await requireOwnerContext();
    const supabase = await createClient();
    const { makeDefault } = parsed.data;
    const budget = makeDefault ? parsed.data.budget : {
      ...parsed.data.budget, people: parsed.data.budget.people.map(({ label, roleIds, costCop }) => ({ label, roleIds, costCop })),
    };
    const { data, error } = await supabase.rpc(makeDefault ? "save_default_quote_format" : "save_quote_format", { p_name: parsed.data.name, p_budget: budget });
    if (error) throw error;
    revalidatePath("/cotizaciones/nueva");
    revalidatePath("/configuracion");
    return { message: makeDefault ? "Formación habitual guardada para próximas cotizaciones." : "Formato guardado para próximas cotizaciones.", success: true, id: Number(data), budget, makeDefault };
  } catch {
    return { message: "No se pudo guardar el formato. Inténtalo nuevamente.", success: false };
  }
}
