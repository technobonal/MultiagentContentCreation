import { describe, expect, it } from "vitest";
import type { PedidoVideo } from "./api.ts";
import { conLugares } from "./PasoVideo.tsx";

const BASE: PedidoVideo = { estilo: "tipografia_cinetica", pista: null };

describe("conLugares (R2: casillas libres de dónde va el efecto)", () => {
  it("ninguna casilla = sin efecto", () => {
    expect(conLugares({ ...BASE, efecto: "neon", efectoEn: ["cifra"] }, [], false)).toEqual({ ...BASE, efecto: "ninguno", efectoEn: undefined });
  });

  it("tildar sin efecto elige uno: Peluche en el Reel solo, el de la pieza con pieza", () => {
    expect(conLugares(BASE, ["cifra"], true)).toEqual({ ...BASE, efecto: "peluche", efectoEn: ["cifra"] });
    expect(conLugares({ ...BASE, efecto: "ninguno" }, ["titulo"], false)).toEqual({ ...BASE, efecto: undefined, efectoEn: ["titulo"] });
  });

  it("con efecto, conserva la letra; las tres casillas = sin valor", () => {
    expect(conLugares({ ...BASE, efecto: "neon" }, ["titulo", "cifra", "cierre"], true)).toEqual({ ...BASE, efecto: "neon", efectoEn: undefined });
  });
});
