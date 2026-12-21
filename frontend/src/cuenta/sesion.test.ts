import { afterEach, describe, expect, it, vi } from "vitest";
import {
  codigoDeClave,
  idiomaDelNavegador,
  limpiarCodigo,
  iniciales,
  mensajeIngreso,
  problemaClaveNueva,
  problemaEmail,
  problemaFormulario,
  vigilarSesion,
} from "./sesion";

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

describe("confirmar el email", () => {
  it("se queda con los seis números de lo que se pega", () => {
    expect(limpiarCodigo(" 123 456 ")).toBe("123456");
    expect(limpiarCodigo("Código: 12a3")).toBe("123");
    expect(limpiarCodigo("12345678")).toBe("123456");
  });

  it("manda los emails en portugués a quien navega en portugués", () => {
    expect(idiomaDelNavegador("pt-BR")).toBe("pt-BR");
    expect(idiomaDelNavegador("es-AR")).toBe("es");
    expect(idiomaDelNavegador("")).toBe("es");
  });
});

describe("recuperar la contraseña", () => {
  it("lee el código del enlace del email y nada más", () => {
    expect(codigoDeClave("#/clave/u_1a.Ab-_9")).toBe("u_1a.Ab-_9");
    for (const h of ["", "#/clave/", "#/run/run_1", "#/clave/a/b", "#/clave/<x>"]) expect(codigoDeClave(h)).toBeNull();
  });

  it("pide el mínimo antes de mandar la contraseña nueva", () => {
    expect(problemaClaveNueva("corta")).toMatch(/10/);
    expect(problemaClaveNueva("clave nueva 456")).toBeNull();
    expect(problemaEmail("sin arroba")).not.toBeNull();
    expect(problemaEmail(" ana@ejemplo.com ")).toBeNull();
  });
});
