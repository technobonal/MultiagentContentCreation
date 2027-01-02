// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { distancia, semillaDe, vestirPeluche } from "./peluche.ts";
import { ponerTexto } from "./efectos.ts";

describe("peluche con hebras", () => {
  it("la semilla sale del texto: el mismo título se dibuja siempre igual", () => {
    expect(semillaDe("HOLA MUNDO")).toBe(semillaDe("HOLA MUNDO"));
    expect(semillaDe("HOLA MUNDO")).not.toBe(semillaDe("HOLA MUNDA"));
  });

  it("la distancia al borde crece hacia el centro de la letra y es cero afuera", () => {
    const W = 9, H = 9, m = new Uint8Array(W * H);
    for (let y = 1; y < 8; y++) for (let x = 1; x < 8; x++) m[y * W + x] = 1;
    const d = distancia(m, W, H);
    expect(d[0]).toBe(0);
    expect(d[4 * W + 4]!).toBeGreaterThan(d[4 * W + 2]!);
    expect(d[4 * W + 2]!).toBeGreaterThan(d[4 * W + 1]!);
  });

  it("sin canvas queda el filtro de respaldo: no agrega imagen ni vuelve transparente la letra", () => {
    const slide = document.createElement("div");
    const div = document.createElement("div");
    div.className = "impacto efecto efecto-peluche";
    div.textContent = "TÍTULO";
    slide.append(div);
    vestirPeluche(slide);
    expect(div.querySelector(".hebras")).toBeNull();
    expect(div.classList.contains("con-hebras")).toBe(false);
  });

  it("reescribir el texto saca las hebras (la escritura en vivo muestra el respaldo)", () => {
    const div = document.createElement("div");
    div.className = "efecto-peluche con-hebras";
    div.innerHTML = 'VIEJO<img class="hebras">';
    ponerTexto(div, "NUEVO");
    expect(div.classList.contains("con-hebras")).toBe(false);
    expect(div.querySelector(".hebras")).toBeNull();
    expect(div.textContent).toBe("NUEVO");
  });
});

describe("suavizar la distancia", () => {
  it("quita los escalones adentro de la letra y deja cero afuera", async () => {
    const { suavizar } = await import("./peluche.ts");
    const W = 20, H = 5, m = new Uint8Array(W * H).fill(1), d = new Float32Array(W * H);
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) d[y * W + x] = Math.floor(x / 5);
    m[0] = 0;
    const s = suavizar(d, m, W, H, 2);
    expect(s[0]).toBe(0);
    // En el escalón (de 0 a 1 entre x=4 y x=5) el valor queda intermedio.
    expect(s[2 * W + 5]!).toBeGreaterThan(0.2);
    expect(s[2 * W + 5]!).toBeLessThan(0.9);
  });
});

describe("CSS del peluche con hebras", () => {
  it("con hebras se apaga el filtro también en la cifra gigante (si no, filtraba la imagen de hebras)", async () => {
    const { CSS_EFECTOS } = await import("./efectos.ts");
    const quitar = CSS_EFECTOS.indexOf(".efecto.efecto-peluche.con-hebras {");
    expect(quitar).toBeGreaterThan(-1);
    // Más específica (4 clases) que «.plantilla-svg .numero.efecto-peluche» (3): gana aunque venga antes.
    expect(CSS_EFECTOS.slice(quitar, CSS_EFECTOS.indexOf("}", quitar))).toContain("filter:none");
  });
});

describe("pelaje según el fondo", () => {
  it("magenta por defecto; sobre un fondo magenta cambia a otro que se distinga", async () => {
    const { pelajePara } = await import("./peluche.ts");
    expect(pelajePara("#0B1530")).toBe("magenta");
    expect(pelajePara("url(#degradado)")).toBe("magenta");
    expect(pelajePara(undefined)).toBe("magenta");
    expect(pelajePara("#F04DD2")).not.toBe("magenta");
    expect(pelajePara("rgb(240, 77, 210)")).not.toBe("magenta");
    // Sobre cian (la explosión de Manga) no elige cian.
    expect(pelajePara("rgb(34, 211, 238)")).not.toBe("cian");
  });
});

describe("el detalle según el tamaño en que se ve", () => {
  it("a tamaño real (descarga y MP4) va al doble; una miniatura, a una fracción", async () => {
    const { detalleDe } = await import("./peluche.ts");
    expect(detalleDe(1)).toBe(2);
    expect(detalleDe(0.5)).toBe(2);
    expect(detalleDe(0.28)).toBe(1);
    expect(detalleDe(0.06)).toBe(0.5);
    // Nunca menos del doble de lo que ocupa en pantalla.
    for (let e = 0.02; e <= 1; e += 0.01) expect(detalleDe(e) / e).toBeGreaterThan(1.99);
  });

  it("dibuja de a una, en orden", async () => {
    const { enTurno } = await import("./peluche.ts");
    const pasos: string[] = [];
    void enTurno(() => void pasos.push("a"));
    void enTurno(() => { pasos.push("b"); });
    await enTurno(() => void pasos.push("c"));
    expect(pasos).toEqual(["a", "b", "c"]);
  });
});
