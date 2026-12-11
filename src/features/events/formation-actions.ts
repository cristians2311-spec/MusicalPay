"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

const resultSchema = z.object({ assigned: z.number().int().nonnegative(), skipped: z.number().int().nonnegative() });

export async function applyDefaultFormationAction(formData: FormData) {
  const eventId = Number(formData.get("eventId"));
  if (!Number.isSafeInteger(eventId) || eventId <= 0) return;
  await requireOwnerContext();
  const supabase = await createClient();
  const path = `/eventos/${eventId}`;
  const { data, error } = await supabase.rpc("apply_default_formation", { requested_event_id: eventId });
  const result = resultSchema.safeParse(data);
  if (error?.code === "23514") redirect(`${path}?formacion=no-aplica`);
  if (error || !result.success) redirect(`${path}?formacion=error`);
  if (result.data.assigned === 0) redirect(`${path}?formacion=sin-sugerencias`);
  revalidatePath(path);
  revalidatePath("/configuracion/actividad");
  redirect(`${path}?formacion=${result.data.skipped > 0 ? "parcial" : "aplicada"}`);
}
