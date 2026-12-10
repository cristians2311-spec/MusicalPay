import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/auth/actions", () => ({ signInWithPasswordAction: async () => ({ status: "idle", message: "" }) }));

import { LoginForm } from "./login-form";

describe("formulario de acceso", () => {
  it("ofrece correo, contraseña y recuperación por código", () => {
    const form = renderToStaticMarkup(createElement(LoginForm, { configured: true }));
    expect(form).toContain('name="email"');
    expect(form).toContain('name="password"');
    expect(form).toContain('href="/recuperar-contrasena"');
    expect(form).toContain('name="remember"');
    expect(form).not.toMatch(/Google|oauth/i);
  });

  it("deshabilita el acceso si el despliegue todavía requiere configuración", () => {
    const form = renderToStaticMarkup(createElement(LoginForm, { configured: false }));
    expect(form).toContain("El acceso todavía no está configurado en este despliegue.");
    expect(form).toMatch(/<button[^>]*disabled[^>]*>Entrar<\/button>/);
  });
});
