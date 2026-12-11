"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { z } from "zod";

import { findOwnerProfile } from "@/lib/auth/owner-context";
import { lockCookieOptions, makeSessionLock, readSessionLock, sealSessionValue, sessionCookieOptions, sessionLockCookie } from "@/lib/auth/session-lock";
import { hasSupabaseConfig } from "@/lib/env";
import { logOperationalFailure } from "@/lib/operational-log";
import { getAuthorizedOwnerEmail } from "@/lib/server-env";
import { createClient } from "@/lib/supabase/server";

export type PasswordSignInState = {
  status: "idle" | "error";
  message: string;
};

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(4096),
});

const invalidCredentials = {
  status: "error",
  message: "Revisa el correo y la contraseña e inténtalo de nuevo.",
} as const;

const unavailable = {
  status: "error",
  message: "El acceso no está disponible en este momento. Inténtalo de nuevo más tarde.",
} as const;

export async function signInWithPasswordAction(
  _previousState: PasswordSignInState,
  formData: FormData,
): Promise<PasswordSignInState> {
  const ownerEmail = getAuthorizedOwnerEmail();
  if (!hasSupabaseConfig() || !ownerEmail) return unavailable;

  const credentials = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!credentials.success || credentials.data.email !== ownerEmail) return invalidCredentials;

  const cookieStore = await cookies();
  const candidate = formData.get("resume") === "1" ? readSessionLock(cookieStore.get(sessionLockCookie)?.value) : null;
  const prior = candidate && candidate.expires > Date.now() ? candidate : null;
  const remember = prior?.remembered ?? formData.get("remember") === "on";
  const supabase = await createClient(remember, prior?.expires);
  const { data: { user, session }, error } = await supabase.auth.signInWithPassword(credentials.data);
  if (error || !user) {
    if (error?.status === 429) {
      return { status: "error", message: "Hubo demasiados intentos. Espera unos minutos e inténtalo de nuevo." };
    }
    if (error?.name === "AuthRetryableFetchError" || (error?.status ?? 0) >= 500) {
      logOperationalFailure("password_sign_in", "auth_service");
      return unavailable;
    }
    return invalidCredentials;
  }

  const profile = user.email?.toLowerCase() === ownerEmail
    ? await findOwnerProfile(supabase, user.id)
    : null;
  if (!profile?.data || profile.error) {
    const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
    if (signOutError) logOperationalFailure("password_sign_in", "sign_out");
    if (profile?.error) {
      logOperationalFailure("password_sign_in", "owner_profile");
      return unavailable;
    }
    return invalidCredentials;
  }

  const lock = makeSessionLock(session?.access_token, user.id, remember, prior);
  const value = lock && sealSessionValue(lock, "session");
  if (!lock || !value) {
    await supabase.auth.signOut({ scope: "local" });
    logOperationalFailure("password_sign_in", "session_lock");
    return unavailable;
  }
  cookieStore.set(sessionLockCookie, value, lockCookieOptions(lock));
  redirect("/inicio");
}

export async function signOutAction() {
  const jar = await cookies();
  jar.set(sessionLockCookie, "", { ...sessionCookieOptions, maxAge: 0 });
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    logOperationalFailure("sign_out", "auth_service");
    redirect("/iniciar-sesion?error=logout");
  }
  redirect("/iniciar-sesion");
}
