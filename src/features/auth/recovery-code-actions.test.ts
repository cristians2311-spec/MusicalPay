import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  generateLink: vi.fn(),
  verifyOtp: vi.fn(),
  findOwnerProfile: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  clearBrowser: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error(path); },
}));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerProfile: mocks.findOwnerProfile }));
vi.mock("@/lib/server-env", () => ({ getAuthorizedOwnerEmail: () => "owner@example.com" }));
vi.mock("@/lib/operational-log", () => ({ logOperationalFailure: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signOut: mocks.clearBrowser } }),
}));
vi.mock("./isolated-auth-client", () => ({
  createIsolatedAuthClient: () => ({ auth: {
    verifyOtp: mocks.verifyOtp, updateUser: mocks.updateUser, signOut: mocks.signOut,
  } }),
}));
vi.mock("./recovery-codes", async (importOriginal) => ({
  ...await importOriginal<typeof import("./recovery-codes")>(),
  createRecoveryCodesAdmin: () => ({ rpc: mocks.rpc, auth: { admin: { generateLink: mocks.generateLink } } }),
}));

import { recoverWithCodeAction } from "./recovery-code-actions";
import { hashRecoveryCode } from "./recovery-codes";

const initial = { status: "idle", message: "" } as const;
const email = "owner@example.com";
const ownerId = "owner-id";
const code = "ABCD-1234-ABCD-1234-ABCD-1234-ABCD-1234";
const password = "Contraseña ficticia de prueba";

function recoveryForm(overrides: Record<string, string> = {}) {
  const form = new FormData();
  const fields = { email, code, password, confirmation: password, ...overrides };
  for (const [field, value] of Object.entries(fields)) form.set(field, value);
  return form;
}

describe("recuperación con códigos", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.rpc.mockImplementation(async (name: string) => ({
      data: name === "reserve_password_recovery_code" ? ownerId : true,
      error: null,
    }));
    mocks.generateLink.mockResolvedValue({
      data: { user: { id: ownerId }, properties: { hashed_token: "token-interno" } },
      error: null,
    });
    mocks.verifyOtp.mockResolvedValue({ data: { user: { id: ownerId, email }, session: {} }, error: null });
    mocks.findOwnerProfile.mockResolvedValue({ data: { band_id: 1 }, error: null });
    mocks.updateUser.mockResolvedValue({ error: null });
    mocks.signOut.mockResolvedValue({ error: null });
    mocks.clearBrowser.mockResolvedValue({ error: null });
  });

  it("rechaza una cuenta ajena y contraseñas que no coinciden sin reservar un código", async () => {
    await expect(recoverWithCodeAction(initial, recoveryForm({ email: "other@example.com" })))
      .resolves.toMatchObject({ status: "error" });
    await expect(recoverWithCodeAction(initial, recoveryForm({ confirmation: "otra contraseña" })))
      .resolves.toMatchObject({ status: "error" });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.generateLink).not.toHaveBeenCalled();
  });

  it("no intenta iniciar una recuperación si no puede reservar el código", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(recoverWithCodeAction(initial, recoveryForm())).resolves.toMatchObject({ status: "error" });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("reserve_password_recovery_code", {
      p_email: email, p_hash: hashRecoveryCode(code), p_reservation: expect.any(String),
    });
    expect(mocks.generateLink).not.toHaveBeenCalled();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("cambia la contraseña, consume el juego de códigos y revoca las sesiones", async () => {
    await expect(recoverWithCodeAction(initial, recoveryForm({ email: " Owner@Example.com " })))
      .rejects.toThrow("/iniciar-sesion?clave=actualizada");

    const reservation = mocks.rpc.mock.calls[0][1].p_reservation;
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, "begin_password_recovery_change", {
      p_email: email, p_reservation: reservation,
    });
    expect(mocks.updateUser).toHaveBeenCalledExactlyOnceWith({ password });
    expect(mocks.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "global" });
    expect(mocks.rpc).toHaveBeenNthCalledWith(3, "finish_password_recovery_code", {
      p_email: email, p_reservation: reservation, p_consumed: true,
    });
    expect(mocks.clearBrowser).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
  });

  it("libera el código si el servicio rechaza explícitamente la contraseña nueva", async () => {
    mocks.updateUser.mockResolvedValueOnce({ error: { status: 422 } });
    await expect(recoverWithCodeAction(initial, recoveryForm())).resolves.toMatchObject({ status: "error" });
    expect(mocks.rpc).toHaveBeenLastCalledWith("finish_password_recovery_code", {
      p_email: email, p_reservation: expect.any(String), p_consumed: false,
    });
    expect(mocks.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
    expect(mocks.clearBrowser).not.toHaveBeenCalled();
  });
});
