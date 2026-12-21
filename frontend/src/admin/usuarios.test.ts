import { describe, expect, it } from "vitest";
import { buscarUsuarios, personas, type FilaUsuario } from "./usuarios";

const fila = (nombre: string, email: string): FilaUsuario => ({ nombre, email, creado: 0, verificado: true, plan: "beta", piezas: 0, ultima: null });

describe("usuarios", () => {
  it("busca por nombre o email sin importar tildes ni mayúsculas", () => {
    const filas = [fila("Inés Pérez", "ines@a.com"), fila("Bruno", "bruno@b.com")];
    expect(buscarUsuarios(filas, "PEREZ").map((f) => f.nombre)).toEqual(["Inés Pérez"]);
    expect(buscarUsuarios(filas, "b.com").map((f) => f.nombre)).toEqual(["Bruno"]);
    expect(buscarUsuarios(filas, " ")).toHaveLength(2);
  });

  it("cuenta personas", () => {
    expect(personas(1)).toBe("1 persona");
    expect(personas(2)).toBe("2 personas");
  });
});
