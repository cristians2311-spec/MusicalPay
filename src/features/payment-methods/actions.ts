"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireOwnerContext } from "@/lib/auth/owner-context";
import { logOperationalFailure } from "@/lib/operational-log";
import { createClient } from "@/lib/supabase/server";

export async function togglePaymentMethodAction(formData: FormData) {
  const id = Number(formData.get("paymentMethodId"));
  const nextActive = formData.get("nextActive");
  if (!Number.isSafeInteger(id) || id <= 0 || (nextActive !== "true" && nextActive !== "false")) {
    redirect("/configuracion?medio=error#medios-de-pago");
  }

  const owner = await requireOwnerContext();
  const supabase = await createClient();
  const { data, error } = await supabase.from("payment_methods")
    .update({ is_active: nextActive === "true" })
    .eq("band_id", owner.bandId)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    logOperationalFailure("payment_method", "update_failed");
    redirect("/configuracion?medio=error#medios-de-pago");
  }

  revalidatePath("/configuracion");
  revalidatePath("/cobros/nuevo");
  revalidatePath("/pagos/nuevo");
  revalidatePath("/cotizaciones/[id]", "page");
  revalidatePath("/eventos/[id]", "page");
  redirect("/configuracion?medio=actualizado#medios-de-pago");
}
