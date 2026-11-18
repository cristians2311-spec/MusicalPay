"use server";

import { redirect } from "next/navigation";

import { logOperationalFailure } from "@/lib/operational-log";
import { createClient } from "@/lib/supabase/server";

export async function signOutAction() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    logOperationalFailure("sign_out", "auth_service");
    redirect("/iniciar-sesion?error=logout");
  }
  redirect("/iniciar-sesion");
}
