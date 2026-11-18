import { NextResponse, type NextRequest } from "next/server";

import { hasSupabaseConfig } from "@/lib/env";
import { getAuthorizedOwnerEmail } from "@/lib/server-env";
import { createRequestAuth, preventSessionCaching, redirectSession } from "@/lib/supabase/session-response";

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/auth/callback" || pathname === "/acceso-no-autorizado") {
    return preventSessionCaching(NextResponse.next());
  }

  const isLogin = pathname === "/iniciar-sesion";
  if (!hasSupabaseConfig()) {
    const response = isLogin
      ? NextResponse.next()
      : redirectSession("/iniciar-sesion?estado=sin-configurar");
    return preventSessionCaching(response);
  }

  const { client, respond } = createRequestAuth(request);
  const { data: { user }, error } = await client.auth.getUser();
  if ((!user || error) && !isLogin) {
    const response = pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Sesión expirada." }, { status: 401 })
      : redirectSession("/iniciar-sesion", 303);
    return respond(response);
  }

  if (isLogin && !request.nextUrl.search && user?.email &&
    user.email.toLowerCase() === getAuthorizedOwnerEmail()) {
    return respond(redirectSession("/inicio"));
  }

  return respond(NextResponse.next({ request }));
}
