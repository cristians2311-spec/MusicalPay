"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { collectionReceiptSchema } from "@/features/collections/domain";
import { createQuoteIssuanceClient, isQuoteIssuancePaused, issueStoredQuote } from "@/features/quotes/stored-pdf";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { logOperationalFailure } from "@/lib/operational-log";
import { PdfTextError } from "@/lib/pdf-fonts";
import { createClient } from "@/lib/supabase/server";

export async function issueQuoteAction(formData: FormData) {
  const quoteId = Number(formData.get("quoteId"));
  const revisionId = Number(formData.get("revisionId"));
  if (!Number.isSafeInteger(quoteId) || quoteId <= 0 || !Number.isSafeInteger(revisionId) || revisionId <= 0) return;
  if (isQuoteIssuancePaused()) redirect(`/cotizaciones/${quoteId}?error=emision-pausada`);
  try {
    const owner = await requireOwnerContext();
    await issueStoredQuote(createQuoteIssuanceClient(), owner, quoteId, revisionId);
  } catch (error) {
    if (error instanceof PdfTextError) redirect(`/cotizaciones/${quoteId}?error=texto-pdf&campo=${error.field}`);
    if (!error || typeof error !== "object" || !("code" in error) || !["22023", "23514", "42501"].includes(String(error.code))) {
      logOperationalFailure("quote_issuance", "issue_failed");
    }
    redirect(`/cotizaciones/${quoteId}?error=emitir`);
  }
  revalidatePath(`/cotizaciones/${quoteId}`);
  revalidatePath("/cotizaciones");
  redirect(`/cotizaciones/${quoteId}?emitida=1`);
}

export type AcceptQuoteState = { message: string };

export async function acceptQuoteOptionAction(_previous: AcceptQuoteState, formData: FormData): Promise<AcceptQuoteState> {
  const quoteId = Number(formData.get("quoteId"));
  const optionId = Number(formData.get("optionId"));
  if (!Number.isSafeInteger(quoteId) || quoteId <= 0 || !Number.isSafeInteger(optionId) || optionId <= 0) return { message: "La propuesta no está disponible." };
  const receivedAdvance = formData.get("receivedAdvance");
  if (receivedAdvance !== "yes" && receivedAdvance !== "no") return { message: "Indica si recibiste un anticipo." };
  const receipt = receivedAdvance === "yes" ? collectionReceiptSchema.safeParse(Object.fromEntries(formData)) : null;
  if (receipt && !receipt.success) return { message: "Escribe el valor recibido, la fecha y el medio de pago." };

  let eventId: number;
  try {
    await requireOwnerContext();
    const supabase = await createClient();
    const selection = { requested_quote_id: quoteId, requested_option_id: optionId };
    const { data, error } = receipt ? await supabase.rpc("accept_quote_with_advance", {
      ...selection,
      requested_amount_cop: receipt.data.amountCop,
      requested_payment_method_id: receipt.data.paymentMethodId,
      requested_received_on: receipt.data.receivedOn,
      requested_idempotency_key: receipt.data.idempotencyKey,
    }) : await supabase.rpc("accept_quote_option", { ...selection, requested_advance_waived: false });
    if (error && ["22023", "23514", "P0002"].includes(error.code)) return { message: error.message };
    eventId = Number(data);
    if (error || !Number.isSafeInteger(eventId) || eventId <= 0) throw error ?? new Error("Evento no confirmado.");
  } catch {
    return { message: "No fue posible crear el evento. Revisa el estado de la cotización e inténtalo nuevamente." };
  }

  revalidatePath("/cotizaciones");
  revalidatePath(`/cotizaciones/${quoteId}`);
  revalidatePath("/eventos");
  revalidatePath("/cobros");
  revalidatePath("/cobros/nuevo");
  revalidatePath("/inicio");
  redirect(`/eventos/${eventId}`);
}
