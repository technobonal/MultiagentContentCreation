// node --test scripts/ (npm test): la corrección automática con una sonda de mentira.
import assert from "node:assert/strict";
import { test } from "node:test";
import { corregir, estiloSugerido } from "./corregir.mjs";

const guion = { estilo: "zine", escenas: [{ texto: "a", segundos: 2 }, { texto: "b", segundos: 2 }] };
const fallo = (tipo) => ({ tipo, escena: 2 });
/** Sonda falsa: `regla(escena 2)` dice qué fallos quedan; el total sale de los segundos. */
const sonda = (regla) => {
  const vistos = [];
  const medir = async (g) => {
    vistos.push(g);
    const cuadros = g.escenas.map((e) => Math.round(e.segundos * 30));
    return { fallos: regla(g.escenas[1], g), cuadros, total: cuadros.reduce((s, c) => s + c, 0) };
  };
  return { medir, vistos };
};

test("sin fallos mide una vez y no toca el guion", async () => {
  const { medir, vistos } = sonda(() => []);
  const r = await corregir(guion, medir);
  assert.equal(r.guion, guion);
  assert.equal(vistos.length, 1);
});

test("si falta texto, primero le da más tiempo a esa escena", async () => {
  const { medir } = sonda((e) => (e.segundos >= 3 ? [] : [fallo("falta_texto")]));
  const r = await corregir(guion, medir);
  assert.deepEqual(r.guion.escenas, [guion.escenas[0], { texto: "b", segundos: 3 }]);
  assert.deepEqual(r.fallos, []);
});

test("si el tiempo no alcanza, vuelve al original y achica la letra", async () => {
  const { medir } = sonda((e) => (e.letra ? [] : [fallo("falta_texto")]));
  const r = await corregir(guion, medir);
  assert.deepEqual(r.guion.escenas[1], { texto: "b", segundos: 2, letra: 0.85 });
});

test("encimado o fuera del cuadro: achica, y un poco más en la segunda vuelta", async () => {
  const { medir, vistos } = sonda((e) => (e.letra < 0.8 ? [] : [fallo("encimado")]));
  const r = await corregir(guion, medir);
  assert.ok(Math.abs(r.guion.escenas[1].letra - 0.7225) < 1e-9);
  assert.equal(vistos.length, 3);
});

test("nunca alarga el Reel más de 3 segundos: pasado el tope achica la letra", async () => {
  const largo = { estilo: "zine", escenas: Array.from({ length: 5 }, () => ({ texto: "x", segundos: 2 })) };
  const medir = async (g) => ({
    fallos: g.escenas.flatMap((e, i) => (i > 0 && !e.letra && e.segundos < 3 ? [{ tipo: "falta_texto", escena: i + 1 }] : [])),
    cuadros: g.escenas.map((e) => e.segundos * 30), total: g.escenas.reduce((s, e) => s + e.segundos * 30, 0),
  });
  const r = await corregir(largo, medir); // las cuatro juntas pedirían 4 s
  assert.deepEqual(r.fallos, []);
  assert.ok(r.total - 300 <= 90);
  assert.ok(r.guion.escenas.slice(1).every((e) => e.letra === 0.85 && e.segundos === 2));
});

test("lo que no se puede arreglar queda como fallo, con el guion original y en dos vueltas", async () => {
  const { medir, vistos } = sonda(() => [fallo("encimado")]);
  const r = await corregir(guion, medir);
  assert.equal(r.guion, guion);
  assert.equal(r.fallos.length, 1);
  assert.equal(vistos.length, 3);
});

test("un dato falso no se corrige: corta en la primera medida", async () => {
  const { medir, vistos } = sonda(() => [fallo("numero_distinto"), fallo("falta_texto")]);
  const r = await corregir(guion, medir);
  assert.equal(r.fallos[0].tipo, "numero_distinto");
  assert.equal(vistos.length, 1);
});

test("sugiere el primer estilo donde el mismo guion queda bien, sin cambiarlo", async () => {
  const { medir } = sonda((_, g) => (g.estilo === "cristal" ? [] : [fallo("encimado")]));
  assert.equal(await estiloSugerido(guion, medir), "cristal");
  assert.equal(await estiloSugerido({ ...guion, estilo: "cristal" }, medir), undefined);
  assert.equal(guion.estilo, "zine");
});
