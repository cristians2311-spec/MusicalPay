import { z } from "zod";

export const recoveryPath = "/recuperar-contrasena";

export const recoveryEmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

export function readNewPassword(form: FormData): { password: string } | { error: string } {
  const password = form.get("password");
  if (typeof password !== "string" || !password) return { error: "Escribe tu nueva contraseña." };
  if (password !== form.get("confirmation")) return { error: "Las dos contraseñas deben coincidir." };
  return { password };
}

export function passwordPolicyMessage(error: { code?: string; message?: string }): string | null {
  if (error.code === "same_password") return "Elige una contraseña distinta de la actual.";
  if (error.code === "weak_password") {
    const minimum = error.message?.match(/at least (\d+) characters/i)?.[1];
    return minimum ? `Supabase requiere al menos ${minimum} caracteres.` : "Supabase rechazó la contraseña por la política de acceso del proyecto.";
  }
  if (error.code === "validation_failed") {
    const maximum = error.message?.match(/password cannot be longer than (\d+) characters/i)?.[1];
    if (maximum) return `Supabase admite contraseñas de hasta ${maximum} bytes.`;
  }
  return null;
}
