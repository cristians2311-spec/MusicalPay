"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { paymentSchema } from "@/features/payments/domain";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { logOperationalFailure } from "@/lib/operational-log";
import { createClient } from "@/lib/supabase/server";

export type PaymentFormState = { status: "idle" | "error"; message: string };

export async function createPaymentAction(
  _previousState: PaymentFormState,
  formData: FormData,
): Promise<PaymentFormState> {
  const parsed = paymentSchema.safeParse({
    memberId: formData.get("memberId"),
    obligationIds: formData.getAll("obligationIds"),
    amountCop: formData.get("amountCop"),
    idempotencyKey: formData.get("idempotencyKey"),
    paidOn: formData.get("paidOn"),
    paymentMethodId: formData.get("paymentMethodId"),
    reference: formData.get("reference"),
    notes: formData.get("notes"),
  });
  if (!parsed.success) return { status: "error", message: "Revisa el músico, las deudas, el importe y el medio de pago." };
  try {
    await requireOwnerContext();
    const supabase = await createClient();
    const { error } = await supabase.rpc("register_member_payment_amount", {
      requested_idempotency_key: parsed.data.idempotencyKey,
      requested_member_id: parsed.data.memberId,
      requested_notes: parsed.data.notes,
      requested_obligation_ids: parsed.data.obligationIds,
      requested_paid_on: parsed.data.paidOn,
      requested_payment_method_id: parsed.data.paymentMethodId,
      requested_reference: parsed.data.reference,
      requested_amount_cop: parsed.data.amountCop,
    });
    if (error?.code === "23514" || error?.code === "23503") {
      return { status: "error", message: "El saldo o el medio de pago cambió. Actualiza los datos antes de registrar el pago." };
    }
    if (error?.code === "23505") {
      return { status: "error", message: "Este intento ya registró un pago con otros datos. Revisa el historial antes de registrar otro." };
    }
    if (error) throw error;
  } catch {
    logOperationalFailure("member_payment", "registration_failed");
    return { status: "error", message: "No se pudo confirmar el pago. Puedes reintentar con los mismos datos." };
  }
  revalidatePath("/pagos");
  revalidatePath("/pagos/nuevo");
  revalidatePath(`/pagos/${parsed.data.memberId}`);
  revalidatePath("/inicio");
  redirect("/pagos?creado=1");
}
