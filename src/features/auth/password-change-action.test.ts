import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findOwnerContext: vi.fn(),
  verifyPassword: vi.fn(),
  updateUser: vi.fn(),
  signOutVerification: vi.fn(),
  signOutBrowser: vi.fn(),
  setCookie: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: mocks.setCookie }) }));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerContext: mocks.findOwnerContext }));
vi.mock("@/lib/server-env", () => ({ getAuthorizedOwnerEmail: () => "owner@example.com" }));
vi.mock("@/lib/operational-log", () => ({ logOperationalFailure: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signOut: mocks.signOutBrowser } }),
}));
vi.mock("./isolated-auth-client", () => ({
  createIsolatedAuthClient: () => ({ auth: {
    signInWithPassword: mocks.verifyPassword, updateUser: mocks.updateUser, signOut: mocks.signOutVerification,
  } }),
}));

import { changePasswordAction } from "./password-change-action";

const initial = { status: "idle", message: "" } as const;
const currentPassword = "Contraseña inicial de prueba";
const newPassword = "frutaluna";

function passwordForm(overrides: Record<string, string> = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ currentPassword, password: newPassword, confirmation: newPassword, ...overrides })) {
    form.set(key, value);
  }
  return form;
}

describe("cambio de contraseña en Seguridad", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.findOwnerContext.mockResolvedValue({ context: { userId: "owner-id" }, error: null });
    mocks.verifyPassword.mockResolvedValue({ data: { user: { id: "owner-id" }, session: {} }, error: null });
    mocks.updateUser.mockResolvedValue({ error: null });
    mocks.signOutVerification.mockResolvedValue({ error: null });
    mocks.signOutBrowser.mockResolvedValue({ error: null });
  });

  it("solo intenta verificar la contraseña si hay una sesión autorizada y el formulario es válido", async () => {
    await expect(changePasswordAction(initial, passwordForm({ confirmation: "distinta" }))).resolves.toMatchObject({ status: "error" });
    mocks.findOwnerContext.mockResolvedValueOnce({ context: null, error: "La sesión no está autorizada." });
    await expect(changePasswordAction(initial, passwordForm())).resolves.toMatchObject({ status: "error" });
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
  });

  it("rechaza la contraseña actual incorrecta aunque la sesión del propietario siga activa", async () => {
    mocks.verifyPassword.mockResolvedValueOnce({ data: { user: null, session: null }, error: { code: "invalid_credentials" } });
    await expect(changePasswordAction(initial, passwordForm())).resolves.toMatchObject({ status: "error" });
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(mocks.signOutBrowser).not.toHaveBeenCalled();
  });

  it("rechaza una verificación que devuelve una cuenta distinta y cierra solo esa sesión", async () => {
    mocks.verifyPassword.mockResolvedValueOnce({ data: { user: { id: "other-id" }, session: {} }, error: null });
    await expect(changePasswordAction(initial, passwordForm())).resolves.toMatchObject({ status: "error" });
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(mocks.signOutVerification).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
  });

  it("actualiza la cuenta verificada y pide iniciar sesión con la contraseña nueva", async () => {
    await expect(changePasswordAction(initial, passwordForm())).rejects.toThrow("/iniciar-sesion?clave=actualizada");
    expect(mocks.verifyPassword).toHaveBeenCalledExactlyOnceWith({ email: "owner@example.com", password: currentPassword });
    expect(mocks.updateUser).toHaveBeenCalledExactlyOnceWith({ current_password: currentPassword, password: newPassword });
    expect(mocks.signOutVerification).toHaveBeenCalledExactlyOnceWith({ scope: "global" });
    expect(mocks.signOutBrowser).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
    expect(mocks.setCookie).toHaveBeenCalledWith("musicalpay-session", "", expect.objectContaining({ maxAge: 0 }));
  });

  it("informa el mínimo de Supabase si el proveedor rechaza la contraseña nueva", async () => {
    mocks.updateUser.mockResolvedValueOnce({ error: { code: "weak_password", message: "Password should be at least 6 characters.", status: 422 } });
    await expect(changePasswordAction(initial, passwordForm({ password: "luna", confirmation: "luna" })))
      .resolves.toEqual({ status: "error", message: "Supabase requiere al menos 6 caracteres." });
    expect(mocks.updateUser).toHaveBeenCalledExactlyOnceWith({ current_password: currentPassword, password: "luna" });
    expect(mocks.signOutVerification).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
    expect(mocks.setCookie).not.toHaveBeenCalled();
  });
});
