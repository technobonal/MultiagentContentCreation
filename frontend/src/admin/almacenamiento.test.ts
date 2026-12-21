import { describe, expect, it } from "vitest";
import { archivos, capacidad, diaCorto, porcentaje, tamano, type Informe } from "./almacenamiento";

const GB = 1024 ** 3;
const informe = (usadoGb: number, otrosGb = 0, bytes_medio = GB / 256): Informe => ({
  lugar: "oci",
  medido: "2026-12-21T12:00:00Z",
  limite_bytes: 20 * GB,
  total: { bytes: usadoGb * GB, archivos: 1 },
  otros_proyectos: { bytes: otrosGb * GB, archivos: 1 },
  tipos: [],
  videos: { cantidad: 1, bytes_medio, vencen_dias: 30 },
  dias: [],
  usuarios: { total: 1, nuevos: 0, filas: [], sin_cuenta_bytes: 0 },
  en_disco: { bytes: 0, archivos: 0 },
});

describe("almacenamiento", () => {
  it("escribe los tamaños en la unidad que se lee mejor", () => {
    expect([0, 1666, 155_596_472, 1.6 * GB, 15.3 * GB, 20 * GB].map(tamano)).toEqual(["0 B", "1,6 KB", "148 MB", "1,6 GB", "15,3 GB", "20 GB"]);
    expect(tamano(1024 ** 2 - 1)).toBe("1 MB"); // nunca «1.024 KB»
  });

  it("no muestra como cero lo que existe", () => {
    expect([porcentaje(1, 1e6), porcentaje(0, 10), porcentaje(8, 1000), porcentaje(1, 0)]).toEqual(["<0,1 %", "0 %", "0,8 %", "0 %"]);
  });

  it("avisa cuándo escalar y cuenta lo que ocupan los otros proyectos", () => {
    expect(capacidad(informe(1)).nivel).toBe("bien");
    expect(capacidad(informe(13, 1)).nivel).toBe("planear");
    expect(capacidad(informe(18)).nivel).toBe("escalar");
    expect(capacidad(informe(30))).toMatchObject({ libre: 0, fraccion: 1, nivel: "escalar" });
    expect(capacidad(informe(19)).consejo).toContain("256 videos");
    expect(capacidad(informe(1, 0, 0)).consejo).toBe("Hay lugar de sobra.");
  });

  it("nombra días y cantidades", () => {
    expect(diaCorto("2026-12-21")).toMatch(/^21 (de )?dic/);
    expect([archivos(1), archivos(39)]).toEqual(["1 archivo", "39 archivos"]);
  });
});
