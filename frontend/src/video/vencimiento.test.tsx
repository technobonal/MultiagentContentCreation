import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { detalleReel, puedeReintentar } from "../lienzo/FilaReel.tsx";
import { ListaVencimientos } from "./AvisoVencimientos.tsx";
import { cuantoFalta, pedirPorVencer, textoVence, textoFotos, textoSubida } from "./vencimiento.ts";

const HOY = new Date(2026, 11, 21, 22, 0);
const el = (mes: number, dia: number, año = 2026) => new Date(año, mes - 1, dia, 9, 0).toISOString();
const video = (n: number) => ({ run_id: `r${n}`, fuente: `guia-${n}.pdf`, vence: el(12, 24), url: `/v/${n}` });

describe("vencimiento de los videos", () => {
  it("dice la fecha exacta y cuánto falta, por día de calendario", () => {
    expect(textoVence(el(1, 20, 2027), HOY)).toBe("Guardado hasta el 20 de enero de 2027: descárgalo antes.");
    expect(textoVence(null)).toBe("");
    expect([el(12, 21), el(12, 22), el(12, 26)].map((f) => cuantoFalta(f, HOY))).toEqual(["hoy", "mañana", "en 5 días"]);
  });

  it("la fila del Reel muestra la fecha y, si venció, ofrece volver a hacerlo", () => {
    expect(detalleReel({ estado: "listo", url: "/v", vence: el(1, 20, 2027) })).toContain("Guardado hasta el 20 de enero");
    const vencido = { estado: "vencido", motivos: ["ya se borró"], reintentos: 3 } as const;
    expect(detalleReel(vencido)).toBe("ya se borró");
    expect(puedeReintentar(vencido)).toBe(true);
  });

  it("el aviso del inicio lista tres y deja ver el resto", () => {
    const html = renderToStaticMarkup(<ListaVencimientos videos={[1, 2, 3, 4].map(video)} todos={false} verTodos={() => {}} />);
    expect(html).toContain("4 videos se borran pronto");
    expect(html).toContain("Ver los 4");
    expect(html).toContain('href="/v/3"');
    expect(html).not.toContain('href="/v/4"');
  });

  it("si el servidor no responde, no hay aviso", async () => {
    expect(await pedirPorVencer(async () => { throw new Error("red"); })).toEqual([]);
    expect(await pedirPorVencer(async () => new Response("{}", { status: 503 }))).toEqual([]);
  });
});

describe("lo que sube la persona", () => {
  const hoy = new Date("2026-12-21T12:00:00");
  it("dice cuándo se borra y que lo creado queda", () => {
    expect(textoSubida("2027-01-10T12:00:00+00:00", hoy)).toBe("Se borra sola el 10 de enero de 2027. Lo que ya creaste con ella no se pierde.");
    expect(textoSubida(null, hoy)).toBe("");
  });
  it("con varias fotos avisa por la primera que se va", () => {
    const fotos = [{ vence: "2027-01-10T12:00:00+00:00" }, { vence: "2026-12-29T12:00:00+00:00" }];
    expect(textoFotos(fotos, hoy)).toBe("Tus fotos se borran solas; la primera, el 29 de diciembre.");
    expect([textoFotos([], hoy), textoFotos([{}], hoy)]).toEqual(["", ""]);
  });
});
