import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getSupabaseConfig } from "@/lib/env";
import { readSessionLock, sessionLockCookie, supabaseCookieOptions } from "@/lib/auth/session-lock";

export async function createClient(remember?: boolean, expires?: number) {
  const cookieStore = await cookies();
  const locked = readSessionLock(cookieStore.get(sessionLockCookie)?.value);
  const persist = remember ?? locked?.remembered ?? false;
  const cookieExpiry = remember === undefined ? locked?.expires : expires;
  const { supabaseUrl, supabasePublishableKey } = getSupabaseConfig();

  return createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, supabaseCookieOptions(options, persist, cookieExpiry));
          }
        } catch {
          // Un Server Component no puede escribir cookies. El proxy se encarga
          // de refrescar la sesión antes de renderizar rutas privadas.
        }
      },
    },
  });
}

