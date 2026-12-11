"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { eventParticipationSchema } from "@/features/events/participation-domain";
import { requireOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export type ParticipationFormState = { status: "idle" | "error" | "success"; message: string };

export async function addEventParticipationAction(
  _previousState: ParticipationFormState,
  formData: FormData,
): Promise<ParticipationFormState> {
  const parsed = eventParticipationSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Revisa el músico, el rol y el valor." };
  try {
    await requireOwnerContext();
    const supabase = await createClient();
    const { error } = await supabase.rpc("add_event_participation", {
      requested_event_id: parsed.data.eventId,
      requested_member_id: parsed.data.memberId,
      requested_role_id: parsed.data.roleId,
      requested_fee_cop: parsed.data.agreedFeeCop,
      requested_notes: parsed.data.notes || null,
    });
    if (error?.code === "23505") return { status: "error", message: "Este músico ya está asignado al evento." };
    if (error && ["22023", "23514", "P0002"].includes(error.code)) return { status: "error", message: error.message };
    if (error) throw error;
    revalidatePath(`/eventos/${parsed.data.eventId}`);
    return { status: "success", message: "Músico agregado al evento." };
  } catch {
    return { status: "error", message: "No fue posible agregar el músico." };
  }
}

export async function markEventPerformedAction(formData: FormData) {
  const eventId = Number(formData.get("eventId"));
  if (!Number.isSafeInteger(eventId) || eventId <= 0) return;
  const performed: number[] = [];
  const absent: number[] = [];
  const roster: Record<string, string> = {};
  for (const [field, value] of formData) {
    if (!field.startsWith("attendance-")) continue;
    const participantId = Number(field.slice("attendance-".length));
    const attendance = typeof value === "string" ? /^(performed|absent):(\d+:\d+)$/.exec(value) : null;
    if (!Number.isSafeInteger(participantId) || participantId <= 0 || !attendance) {
      redirect(`/eventos/${eventId}?error=nomina`);
    }
    (attendance[1] === "performed" ? performed : absent).push(participantId);
    roster[participantId] = attendance[2];
  }
  const owner = await requireOwnerContext();
  const supabase = await createClient();
  if (!owner.bandId) return;
  const { error } = await supabase.rpc("finish_event_with_attendance", {
    requested_event_id: eventId,
    performed_participant_ids: performed,
    absent_participant_ids: absent,
    expected_roster: roster,
  });
  if (error) redirect(`/eventos/${eventId}?error=${error.code === "23514" || error.code === "P0001" ? "nomina" : "cierre"}`);
  revalidatePath(`/eventos/${eventId}`);
  revalidatePath("/eventos");
  revalidatePath("/pagos");
  revalidatePath("/cobros");
  revalidatePath("/inicio");
}

export async function cancelEventAction(formData: FormData) {
  const eventId = Number(formData.get("eventId"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!Number.isSafeInteger(eventId) || eventId <= 0 || reason.length < 3 || reason.length > 500) return;
  await requireOwnerContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_event", { requested_event_id: eventId, requested_reason: reason });
  if (error) redirect(`/eventos/${eventId}?error=cancelacion`);
  revalidatePath(`/eventos/${eventId}`);
  revalidatePath("/eventos");
  revalidatePath("/cobros");
  revalidatePath("/cobros/nuevo");
  revalidatePath("/inicio");
}
