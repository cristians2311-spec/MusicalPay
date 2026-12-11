import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseConfig } from "@/lib/env";
import { readSessionLock, sessionLockCookie, supabaseCookieOptions } from "@/lib/auth/session-lock";

export function redirectSession(location: `/${string}`, status = 307) {
  return new NextResponse(null, { status, headers: { Location: location } });
}

export function preventSessionCaching(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate, max-age=0");
  response.headers.set("Expires", "0");
  response.headers.set("Pragma", "no-cache");
  return response;
}

export function createRequestAuth(request: NextRequest, remember?: boolean) {
  const { supabaseUrl, supabasePublishableKey } = getSupabaseConfig();
  const pendingCookies = new Map<string, { name: string; value: string; options: CookieOptions }>();
  const sessionHeaders = new Headers();
  const lock = readSessionLock(request.cookies.get(sessionLockCookie)?.value);
  const persist = remember ?? lock?.remembered ?? false;
  const client = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value, options } of cookiesToSet) {
          request.cookies.set(name, value);
          pendingCookies.set(name, { name, value, options: supabaseCookieOptions(options, persist, lock?.expires) });
        }
        for (const [name, value] of Object.entries(headers)) sessionHeaders.set(name, value);
      },
    },
  });

  return {
    client,
    respond(response: NextResponse) {
      preventSessionCaching(response);
      for (const { name, value, options } of pendingCookies.values()) response.cookies.set(name, value, options);
      sessionHeaders.forEach((value, name) => response.headers.set(name, value));
      return response;
    },
  };
}
