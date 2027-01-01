import { expect, it } from "vitest";
import { conPista, type MensajeDirector } from "./director.ts";

const MENSAJES = [
  { tipo: "musica", pista: "del-director" },
  { tipo: "guion", modelo: "m", guion: { estilo: "zine", musica: { pista: "del-director" } } },
] as unknown as MensajeDirector[];
const pasar = (pista: string | null) => {
  const salida: MensajeDirector[] = [];
  MENSAJES.forEach(conPista((m) => salida.push(m), pista));
  return salida;
};

it("la música que eligió la persona manda en la mesa y en el guion", () => {
  expect(pasar("mia")).toMatchObject([{ pista: "mia" }, { guion: { estilo: "zine", musica: { pista: "mia" } } }]);
});

it("sin música elegida, va la del Director", () => {
  expect(pasar(null)).toEqual(MENSAJES);
});
