"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { eventSchema, rescheduleEventSchema } from "@/features/events/domain";
import { toBogotaTimestamp } from "@/features/quotes/domain";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export type EventFormState = { status: "idle" | "error"; message: string };
export type RescheduleEventState = { status: "idle" | "error" | "success"; message: string };

export async function rescheduleEventAction(
  _previous: RescheduleEventState,
  formData: FormData,
): Promise<RescheduleEventState> {
  const parsed = rescheduleEventSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Revisa la fecha, el lugar y el motivo de la reprogramación." };
  const { eventId, eventDate, startTime, venue, address, reason } = parsed.data;

  try {
    await requireOwnerContext();
    const supabase = await createClient();
    const { error } = await supabase.rpc("reschedule_event", {
      requested_event_id: eventId,
      requested_event_date: eventDate,
      requested_starts_at: toBogotaTimestamp(eventDate, startTime),
      requested_venue: venue,
      requested_address: address || null,
      requested_reason: reason,
    });
    if (error && ["22023", "23514", "P0002"].includes(error.code)) return { status: "error", message: error.message };
    if (error) throw error;
  } catch {
    return { status: "error", message: "No fue posible reprogramar el evento." };
  }

  revalidatePath(`/eventos/${eventId}`);
  revalidatePath("/eventos");
  revalidatePath("/inicio");
  revalidatePath("/cobros");
  revalidatePath("/cobros/nuevo");
  revalidatePath("/configuracion/actividad");
  return { status: "success", message: "Cambios del evento guardados." };
}

export async function createEventAction(
  _previousState: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const parsed = eventSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Revisa los datos del evento." };

  try {
    const owner = await requireOwnerContext();
    const supabase = await createClient();
    const { data: client, error: clientError } = await supabase
      .from("clients")
      .select("id")
      .eq("id", parsed.data.clientId)
      .eq("band_id", owner.bandId)
      .is("archived_at", null)
      .single();
    if (clientError || !client) return { status: "error", message: "El cliente no está disponible." };

    const { data: eventNumber, error: numberError } = await supabase.rpc("next_document_number", { requested_type: "event" });
    if (numberError) throw numberError;
    const { error } = await supabase.from("events").insert({
      address: parsed.data.address || null,
      agreed_price_cop: parsed.data.agreedPriceCop,
      band_id: owner.bandId,
      break_minutes: parsed.data.breakMinutes,
      client_id: parsed.data.clientId,
      event_date: parsed.data.eventDate,
      event_number: Number(eventNumber),
      half_tanda_units: parsed.data.halfTandaUnits,
      internal_notes: parsed.data.internalNotes || null,
      occasion: parsed.data.occasion,
      starts_at: parsed.data.startTime ? toBogotaTimestamp(parsed.data.eventDate, parsed.data.startTime) : null,
      venue: parsed.data.venue,
    });
    if (error) throw error;
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "No fue posible crear el evento." };
  }

  revalidatePath("/eventos");
  revalidatePath("/cobros");
  revalidatePath("/cobros/nuevo");
  revalidatePath("/inicio");
  redirect("/eventos?creado=1");
}
