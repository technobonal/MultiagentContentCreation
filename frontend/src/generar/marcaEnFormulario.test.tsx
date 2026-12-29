// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ABRIR_MARCA, fijarMarca } from "../cuenta/marcaPropia.ts";
import { NuevoCarrusel } from "./NuevoCarrusel.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KIRA = "ig_carrusel_pasos_kira_6slides";
const OSCURO = "ig_carrusel_pasos_oscuro_6slides";
const MARCA = { nombre: "Luna", usuario: "luna", plantilla: KIRA, variante: "auto", tamano_letra: "grande", efecto: "galaxia", idioma: "pt-BR" };
const ficha = (id: string) => ({
  id, descripcion: "x", fondos: [], num_slides: 6, formato: "carrusel_1080x1350", etiquetas: [], variantes: [], composiciones: [],
  efectos: [{ id: "galaxia", nombre: "Galaxia" }], huecos: [],
});

let raiz: Root | null = null;
async function abrir(cuenta: unknown) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/cuenta") return cuenta ? Response.json(cuenta) : Response.json({ detail: "sin cuentas" }, { status: 409 });
    if (url === "/api/fuentes") return Response.json({ fuentes: [{ nombre: "guia.txt", tipo: "txt", bytes: 9, modificada: "2026-12-29T10:00:00Z" }] });
    if (url === "/api/plantillas") return Response.json({ plantillas: [ficha(OSCURO), ficha(KIRA)] });
    if (url === "/api/fotos") return Response.json({ fotos: [] });
    return new Response("", { status: 404 });
  }));
  const caja = document.body.appendChild(document.createElement("div"));
  raiz = createRoot(caja);
  await act(async () => raiz!.render(<NuevoCarrusel onIniciado={() => {}} enCurso={false} />));
  await act(async () => new Promise((r) => setTimeout(r, 20)));
  return caja;
}
const cuentaCon = (marca: unknown) => ({ usuario: { marca }, editable: true, cobro: { disponible: false, plan: "beta", uso: null } });
const elegida = (caja: HTMLElement) => caja.querySelector<HTMLInputElement>('input[name="plantilla"]:checked')?.value;
const boton = (caja: HTMLElement, texto: string) => [...caja.querySelectorAll("button")].find((b) => b.textContent?.includes(texto));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fijarMarca(undefined);
});
afterEach(async () => {
  await act(async () => raiz?.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

it("la pieza nueva llega con la marca, se puede cambiar y vuelve con un toque", async () => {
  localStorage.setItem("nuevo-carrusel", JSON.stringify({ plantilla: OSCURO, idioma: "es" })); // la última vez usó otro
  const caja = await abrir(cuentaCon(MARCA));
  expect(elegida(caja)).toBe(KIRA);
  expect(caja.querySelector<HTMLInputElement>('input[name="idioma"]:checked')?.parentElement?.textContent).toBe("Português");
  expect(caja.querySelector(".fila-marca")?.textContent).toContain("✓ Con tu marca");
  await act(async () => caja.querySelector<HTMLInputElement>(`input[name="plantilla"][value="${OSCURO}"]`)!.click());
  expect(elegida(caja)).toBe(OSCURO);
  await act(async () => boton(caja, "Volver a mi marca")!.click());
  expect(elegida(caja)).toBe(KIRA);
});

it("al volver del ejemplo, lo que ya había elegido le gana a la marca", async () => {
  localStorage.setItem("nuevo-carrusel", JSON.stringify({ plantilla: OSCURO }));
  sessionStorage.setItem("nuevo-carrusel-borrador", "1");
  expect(elegida(await abrir(cuentaCon(MARCA)))).toBe(OSCURO);
  expect(sessionStorage.getItem("nuevo-carrusel-borrador")).toBeNull();
});

it("sin marca guardada invita a crearla y no cambia nada; sin cuentas no aparece", async () => {
  localStorage.setItem("nuevo-carrusel", JSON.stringify({ plantilla: OSCURO }));
  const caja = await abrir(cuentaCon({}));
  const abrio = vi.fn();
  window.addEventListener(ABRIR_MARCA, abrio, { once: true });
  await act(async () => boton(caja, "Crear mi marca")!.click());
  expect(abrio).toHaveBeenCalledOnce();
  expect(elegida(caja)).toBe(OSCURO);
  await act(async () => raiz?.unmount());
  fijarMarca(undefined);
  expect((await abrir(null)).querySelector(".fila-marca")).toBeNull();
});
