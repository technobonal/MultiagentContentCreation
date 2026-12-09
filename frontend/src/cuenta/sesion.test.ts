import { afterEach, describe, expect, it, vi } from "vitest";
import { iniciales, mensajeIngreso, problemaFormulario, vigilarSesion } from "./sesion";

describe("sesion", () => {
  afterEach(() => vi.restoreAllMocks());

  it("arma las iniciales del avatar", () => {
    expect(iniciales("Frank Bonal")).toBe("FB");
    expect(iniciales("ana")).toBe("AN");
    expect(iniciales("", "carlos.perez@x.com")).toBe("CP");
    expect(iniciales("")).toBe("?");
  });

  it("traduce el regreso de Google", () => {
    expect(mensajeIngreso("?ingreso=no_habilitado")).toMatch(/invitación/);
    expect(mensajeIngreso("?ingreso=raro")).toBeNull();
    expect(mensajeIngreso("")).toBeNull();
  });

  it("valida el formulario antes de mandarlo", () => {
    expect(problemaFormulario("entrar", "sin-arroba", "x")).toMatch(/email/);
    expect(problemaFormulario("entrar", "a@b.co", "")).toMatch(/contraseña/);
    expect(problemaFormulario("entrar", "a@b.co", "corta")).toBeNull();
    expect(problemaFormulario("crear", "a@b.co", "corta")).toMatch(/10/);
  });

  it("un 401 de /api avisa que venció la sesión; el de /api/sesion no", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response("{}", { status: 401 }));
    const alVencer = vi.fn();
    const soltar = vigilarSesion(alVencer);
    await fetch("/api/sesion");
    expect(alVencer).not.toHaveBeenCalled();
    await fetch("/api/fuentes");
    expect(alVencer).toHaveBeenCalledTimes(1);
    soltar();
    globalThis.fetch = original;
  });
});
