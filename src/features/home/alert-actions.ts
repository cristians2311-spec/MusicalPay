"use server";

import { findOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";
import { getBogotaDate } from "./date";

export async function claimDailyCollectionAlert(renderedOn: string) {
  const today = getBogotaDate();
  if (renderedOn !== today) return false;
  const { context } = await findOwnerContext();
  if (!context) return false;

  const db = await createClient();
  const alerts = db.from("daily_alert_state");
  const { data: current, error } = await alerts.select("last_shown_on")
    .eq("user_id", context.userId).eq("band_id", context.bandId).maybeSingle();
  if (error || (current?.last_shown_on ?? "") >= today || getBogotaDate() !== today) return false;

  // Only the request that inserts the row or advances its date receives it back.
  const claim = current
    ? alerts.update({ last_shown_on: today }).eq("user_id", context.userId).eq("band_id", context.bandId)
      .or(`last_shown_on.is.null,last_shown_on.lt.${today}`)
    : alerts.upsert({ user_id: context.userId, band_id: context.bandId, last_shown_on: today },
      { onConflict: "user_id", ignoreDuplicates: true });
  const { data: claimed, error: claimError } = await claim.select("last_shown_on").maybeSingle();
  return !claimError && claimed?.last_shown_on === today;
}
