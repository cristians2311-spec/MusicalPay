import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { signInWithPassword, signOut, findOwnerProfile, redirect, setCookie } = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  findOwnerProfile: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(path); }),
  setCookie: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: setCookie }) }));
vi.mock("@/lib/env", () => ({ hasSupabaseConfig: () => true }));
vi.mock("@/lib/server-env", () => ({ getAuthorizedOwnerEmail: () => "owner@example.com" }));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerProfile }));
vi.mock("@/lib/operational-log", () => ({ logOperationalFailure: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signInWithPassword, signOut } }),
}));

import { signInWithPasswordAction } from "./actions";

const idle = { status: "idle", message: "" } as const;

function credentials(email: string, password: string) {
  const form = new FormData();
  form.set("email", email);
  form.set("password", password);
  return form;
}

describe("acceso del propietario con contraseña", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("MUSICALPAY_SESSION_SECRET", "session-secret-for-tests-with-at-least-32-characters");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("normaliza el correo, conserva la contraseña y abre Inicio para el propietario activo", async () => {
    signInWithPassword.mockResolvedValue({
      data: {
        user: { id: "owner-id", email: "owner@example.com" },
        session: { access_token: `fake.${Buffer.from(JSON.stringify({ session_id: "session-a" })).toString("base64url")}.fake` },
      },
      error: null,
    });
    findOwnerProfile.mockResolvedValue({ data: { band_id: 7 }, error: null });

    await expect(signInWithPasswordAction(idle, credentials(" Owner@Example.com ", "  clave  ")))
      .rejects.toThrow("/inicio");
    expect(signInWithPassword).toHaveBeenCalledExactlyOnceWith({
      email: "owner@example.com", password: "  clave  ",
    });
    expect(findOwnerProfile).toHaveBeenCalledExactlyOnceWith(expect.anything(), "owner-id");
    expect(setCookie).toHaveBeenCalledExactlyOnceWith("musicalpay-session", expect.any(String), expect.objectContaining({ httpOnly: true }));
    expect(signOut).not.toHaveBeenCalled();
  });

  it("devuelve el mismo mensaje para un correo ajeno y para una contraseña incorrecta", async () => {
    const denied = await signInWithPasswordAction(idle, credentials("other@example.com", "clave"));
    expect(signInWithPassword).not.toHaveBeenCalled();
    signInWithPassword.mockResolvedValue({ data: { user: null }, error: { code: "invalid_credentials" } });

    await expect(signInWithPasswordAction(idle, credentials("owner@example.com", "incorrecta")))
      .resolves.toEqual(denied);
    expect(denied.status).toBe("error");
    expect(findOwnerProfile).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("descarta la sesión si el perfil del propietario no está activo o no pudo comprobarse", async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: { id: "owner-id", email: "owner@example.com" } },
      error: null,
    });
    findOwnerProfile.mockResolvedValue({ data: null, error: null });
    signOut.mockResolvedValue({ error: null });

    await expect(signInWithPasswordAction(idle, credentials("owner@example.com", "clave")))
      .resolves.toMatchObject({ status: "error" });
    expect(signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
    expect(redirect).not.toHaveBeenCalled();
  });
});
