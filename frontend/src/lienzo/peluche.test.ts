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
