import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";

import { getAuthorizedOwnerEmail } from "@/lib/server-env";
import { createClient } from "@/lib/supabase/server";
import { readSessionLock, sessionId, sessionLockCookie, sessionLockStatus } from "./session-lock";

export type OwnerContext = {
  bandId: number;
  userId: string;
};

export const getAuthenticatedUser = cache(async () => {
  const supabase = await createClient();
  return supabase.auth.getUser();
});

export const getOwnerSessionLock = cache(async (userId: string) => {
  const lock = readSessionLock((await cookies()).get(sessionLockCookie)?.value);
  const supabase = await createClient();
  const { data: { session } } = await supabase.auth.getSession();
  const status = sessionLockStatus(lock, sessionId(session?.access_token), userId);
  return { lock, status };
});

export async function findOwnerProfile(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  return supabase
    .from("app_users")
    .select("band_id")
    .eq("user_id", userId)
    .eq("role", "owner")
    .eq("is_active", true)
    .maybeSingle();
}

export const findOwnerContext = cache(async (): Promise<
  { context: OwnerContext; error: null } | { context: null; error: string }
> => {
  const {
    data: { user },
    error: userError,
  } = await getAuthenticatedUser();

  const allowedEmail = getAuthorizedOwnerEmail();
  if (
    userError ||
    !user ||
    !allowedEmail ||
    user.email?.toLocaleLowerCase("en-US") !== allowedEmail
  ) {
    return { context: null, error: "La sesión no está autorizada." };
  }

  const { status } = await getOwnerSessionLock(user.id);
  if (status !== "active") return { context: null, error: "Desbloquea MusicalPay para continuar." };

  const supabase = await createClient();
  const { data: appUser, error: profileError } = await findOwnerProfile(supabase, user.id);

  if (profileError || !appUser) {
    return {
      context: null,
      error: "Falta vincular esta cuenta con la agrupación en Supabase.",
    };
  }

  return {
    context: { bandId: Number(appUser.band_id), userId: user.id },
    error: null,
  };
});

export async function requireOwnerContext() {
  const result = await findOwnerContext();
  if (!result.context) throw new Error(result.error);
  return result.context;
}
