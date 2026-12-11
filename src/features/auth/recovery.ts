import { z } from "zod";

export const recoveryPath = "/recuperar-contrasena";

export const recoveryEmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

export function readNewPassword(form: FormData): { password: string } | { error: string } {
  const password = form.get("password");
  if (typeof password !== "string" || [...password].length < 15 || Buffer.byteLength(password, "utf8") > 72) {
    return { error: "Usa al menos 15 caracteres y un máximo de 72 bytes." };
  }
  if (password !== form.get("confirmation")) return { error: "Las dos contraseñas deben coincidir." };
  return { password };
}
