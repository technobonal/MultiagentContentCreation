// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ABRIR_MARCA, fijarMarca } from "../cuenta/marcaPropia.ts";
import { NuevoCarrusel } from "./NuevoCarrusel.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// La vista previa del Reel baja tipografías que acá no existen.
vi.mock("./VistaReel.tsx", () => ({ default: () => null }));

const KIRA = "ig_carrusel_pasos_kira_6slides";
const OSCURO = "ig_carrusel_pasos_oscuro_6slides";
const MARCA = { nombre: "Luna", usuario: "luna", plantilla: KIRA, variante: "auto", tamano_letra: "grande", efecto: "galaxia", idioma: "pt-BR" };
const ficha = (id: string) => ({
  id, descripcion: "x", fondos: [], num_slides: 6, formato: "carrusel_1080x1350", etiquetas: [], variantes: [], composiciones: [],
  efectos: [{ id: "galaxia", nombre: "Galaxia" }], huecos: [],
});

let raiz: Root | null = null;
async function abrir(cuenta: unknown, otras: unknown[] = []) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/cuenta") return cuenta ? Response.json(cuenta) : Response.json({ detail: "sin cuentas" }, { status: 409 });
    if (url === "/api/fuentes") return Response.json({ fuentes: [{ nombre: "guia.txt", tipo: "txt", bytes: 9, modificada: "2026-12-29T10:00:00Z" }] });
    if (url === "/api/plantillas") return Response.json({ plantillas: [ficha(OSCURO), ficha(KIRA), ...otras] });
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

it("UF2: el póster no arranca con un tipo puesto; al elegirlo toma el diseño de la marca y al cambiarlo lo conserva", async () => {
  const poster = (tipo: string, diseno: string) => ({ ...ficha(`poster_${tipo}_${diseno}`), formato: "poster_4x5", tipo_mensaje: tipo, etiquetas: [diseno] });
  localStorage.setItem("nuevo-carrusel", JSON.stringify({
    fuente: "guia.txt", pieza: "poster", poster: { plantilla: "poster_evento_oscuro", formato: "poster_4x5", objetivo: "evento" }, atribucion: "Ana", // el de la última pieza
  }));
  const caja = await abrir(cuentaCon(MARCA), [poster("evento", "oscuro"), poster("evento", "kira"), poster("mensaje_central", "oscuro"), poster("mensaje_central", "kira")]);
  const marcado = (nombre: string) => caja.querySelector<HTMLInputElement>(`input[name="${nombre}"]:checked`)?.value;
  const tocar = (nombre: string, valor: string) => act(async () => caja.querySelector<HTMLInputElement>(`input[name="${nombre}"][value="${valor}"]`)!.click());
  expect(marcado("tipo-poster")).toBeUndefined();
  expect(caja.querySelector(".accion-nota")?.textContent).toBe("Elige qué quieres publicar.");
  await tocar("tipo-poster", "mensaje_central");
  expect(marcado("diseno-poster")).toBe("poster_mensaje_central_kira");
  await tocar("diseno-poster", "poster_mensaje_central_oscuro");
  await tocar("tipo-poster", "evento");
  expect(marcado("diseno-poster")).toBe("poster_evento_oscuro");
});

it("UF4: pasos del 1 al 5 en orden en las cinco entregas, lo opcional en «Personalizar» y el Reel de una pieza se elige después", async () => {
  const poster = (diseno: string, huecos: unknown[]) => ({ ...ficha(`poster_evento_${diseno}`), formato: "poster_4x5", tipo_mensaje: "evento", etiquetas: [diseno], huecos });
  localStorage.setItem("nuevo-carrusel", JSON.stringify({ fuente: "guia.txt", atribucion: "Ana", enlace: "mal" }));
  const caja = await abrir(null, [poster("oscuro", []), poster("kira", [{ slide: 1 }])]);
  const entregas = [...caja.querySelectorAll<HTMLInputElement>('input[name="entrega"]')];
  expect(entregas).toHaveLength(5);
  for (const [i, e] of entregas.entries()) {
    await act(async () => e.click());
    expect([...caja.querySelectorAll(".paso-numero")].map((n) => n.textContent)).toEqual(["1", "2", "3", "4", "5"]);
    expect(caja.querySelectorAll(".personalizar")).toHaveLength(1);
    expect(caja.querySelector<HTMLDetailsElement>(".personalizar")!.open).toBe(false);
    expect(caja.querySelectorAll('input[name="estilo-reel"]').length > 0).toBe(i === 1); // solo «Reel» solo
    expect(caja.querySelector(".nota-reel") !== null).toBe(i === 2 || i === 4);
  }
  // Póster con un diseño sin foto: el paso 3 sigue ahí y nombra el que la lleva.
  await act(async () => caja.querySelector<HTMLInputElement>('input[name="tipo-poster"]')!.click());
  await act(async () => caja.querySelector<HTMLInputElement>('input[name="diseno-poster"][value="poster_evento_oscuro"]')!.click());
  expect(caja.querySelector(".paso-fotos")?.textContent).toContain("Este diseño va sin foto. Si quieres una, elige en el paso 5:");
  // Un enlace mal escrito está adentro de «Personalizar»: el ▶ lo abre y llega.
  HTMLElement.prototype.scrollIntoView = () => {};
  await act(async () => caja.querySelector<HTMLButtonElement>(".boton-play")!.click());
  expect(caja.querySelector<HTMLDetailsElement>(".personalizar")!.open).toBe(true);
});

it("el póster marca los diseños recomendados para su tipo, arranca en uno de ellos y respeta el que elige la persona", async () => {
  const poster = (tipo: string, diseno: string) => ({ ...ficha(`poster_${tipo}_${diseno}`), formato: "poster_4x5", tipo_mensaje: tipo, etiquetas: [diseno] });
  const disenos = ["bento", "capsula", "geometrico", "manga", "oscuro"];
  localStorage.setItem("nuevo-carrusel", JSON.stringify({ fuente: "guia.txt", pieza: "poster", atribucion: "Ana" }));
  const caja = await abrir(null, ["evento", "promocion", "mensaje_central"].flatMap((t) => disenos.map((d) => poster(t, d))));
  const tocar = (nombre: string, valor: string) => act(async () => caja.querySelector<HTMLInputElement>(`input[name="${nombre}"][value="${valor}"]`)!.click());
  const marcado = () => caja.querySelector<HTMLInputElement>('input[name="diseno-poster"]:checked')?.value;
  const recomendados = () => [...caja.querySelectorAll(".plantilla-recomendada")].map((e) => e.closest("label")!.querySelector("input")!.value);
  await tocar("tipo-poster", "evento");
  expect(recomendados()).toEqual(["poster_evento_bento", "poster_evento_geometrico"]);
  expect(marcado()).toBe("poster_evento_bento");
  await tocar("tipo-poster", "mensaje_central");
  expect(recomendados()).toEqual(["poster_mensaje_central_capsula", "poster_mensaje_central_oscuro"]);
  expect(marcado()).toBe("poster_mensaje_central_capsula");
  await tocar("diseno-poster", "poster_mensaje_central_manga");
  await tocar("tipo-poster", "promocion");
  expect(marcado()).toBe("poster_promocion_manga");
});
