import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";
import type { SetAllCookies } from "@supabase/ssr";

const setCookies = vi.hoisted(() => ({ value: undefined as SetAllCookies | undefined }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: { setAll: SetAllCookies } }) => {
    setCookies.value = options.cookies.setAll;
    return { auth: { getUser: async () => ({ data: { user: null }, error: null }) } };
  },
}));
vi.mock("@/lib/env", () => ({
  getSupabaseConfig: () => ({ supabaseUrl: "http://localhost", supabasePublishableKey: "test" }),
  hasSupabaseConfig: () => true,
}));
vi.mock("@/lib/server-env", () => ({ getAuthorizedOwnerEmail: () => "owner@example.com" }));

import { createRequestAuth, preventSessionCaching, redirectSession } from "./session-response";
import { updateSession } from "./proxy";

describe("respuestas de sesión", () => {
  it("conserva cambios de cookies y cabeceras del SDK al redirigir", async () => {
    const request = new NextRequest("http://localhost/auth/callback");
    const { respond } = createRequestAuth(request);
    await setCookies.value?.(
      [{ name: "session", value: "valor-de-prueba", options: { httpOnly: true, path: "/" } }],
      { "Cache-Control": "private, no-store", Expires: "0" },
    );
    await setCookies.value?.(
      [{ name: "verifier", value: "", options: { maxAge: 0, path: "/" } }],
      {},
    );
    const response = respond(redirectSession("/inicio"));

    expect(request.cookies.get("session")?.value).toBe("valor-de-prueba");
    expect(response.cookies.get("session")?.httpOnly).toBe(true);
    expect(response.cookies.get("verifier")?.maxAge).toBe(0);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Expires")).toBe("0");
    expect(response.headers.get("Location")).toBe("/inicio");
  });

  it("impide caché compartida también en respuestas sin cambios de cookies", () => {
    const response = preventSessionCaching(NextResponse.next());
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(response.headers.get("Pragma")).toBe("no-cache");
  });

  it("entrega al proxy de Next una URL absoluta para redirigir desde una ruta privada", async () => {
    const response = await updateSession(new NextRequest("http://127.0.0.1:3126/inicio"));
    expect(response.status).toBe(303);
    expect(new URL(response.headers.get("Location") ?? "").pathname).toBe("/iniciar-sesion");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });
});
