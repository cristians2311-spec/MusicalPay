"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { collectionSchema } from "@/features/collections/domain";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export type CollectionFormState = { status: "idle" | "error"; message: string };

export async function createCollectionAction(
  _previousState: CollectionFormState,
  formData: FormData,
): Promise<CollectionFormState> {
  const parsed = collectionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Revisa los datos del cobro." };
  const { eventId, amountCop, paymentMethodId, receivedOn, reference, notes, idempotencyKey } = parsed.data;

  try {
    await requireOwnerContext();
    const supabase = await createClient();
    const { error } = await supabase.rpc("register_event_collection", {
      requested_event_id: eventId,
      requested_amount_cop: amountCop,
      requested_payment_method_id: paymentMethodId,
      requested_received_on: receivedOn,
      requested_reference: reference,
      requested_notes: notes,
      requested_idempotency_key: idempotencyKey,
    });
    if (error) {
      if (["22023", "23514", "P0002"].includes(error.code)) return { status: "error", message: error.message };
      throw error;
    }
  } catch {
    return { status: "error", message: "No fue posible registrar el cobro. Inténtalo nuevamente." };
  }

  revalidatePath("/cobros");
  revalidatePath("/cobros/nuevo");
  revalidatePath(`/eventos/${eventId}`);
  revalidatePath("/inicio");
  redirect("/cobros?creado=1");
}
