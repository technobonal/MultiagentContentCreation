// guionDesdeEstado.ts — RM1-b · Arma el guion de escenas del video a partir del carrusel, por CÓDIGO.
//
// No llama a un LLM: toma los textos FINALES del lienzo (los que verificó el revisor y los que editó la persona) y los
// reparte en escenas. Así el video no puede decir nada que el carrusel no diga. En RM1-d el Director de video va a
// escribir un guion mejor; esta función queda como respaldo («Automático» sin costo).
//   · Portada: el título del primer slide; se destaca lo que va después de «:» (o las dos últimas palabras).
//   · Desarrollo: un slide por escena. Si su texto trae un número, es una escena «dato» (el número cuenta hacia
//     arriba); si no, una «frase».
//   · Cierre: el CTA del slide que lo tiene, o una frase fija si no hay.
//   · Fotos (F1): cada escena lleva la foto REAL que el carrusel colocó en su slide (la de la fuente, con su texto
//     alternativo). La portada, si su slide no tiene, toma la primera libre. Ninguna foto se repite.

import { cifras } from "@video/comun/texto";
import type { Escena, Estilo, Guion, Imagen } from "@video/guion";
import { unirCampos } from "../lienzo/moldes.ts";
import type { Estado } from "../timeline/types.ts";

const MAX_ESCENAS_DESARROLLO = 5;
// Pieza de un solo slide (póster): el desarrollo sale de sus otros campos, en este orden (lo que cuenta → los datos
// del evento). Antes solo había portada y cierre: un Reel de ~4 s (run_69c410a8).
const CAMPOS_PIEZA_UNICA = ["bajada", "subtitulo", "cuerpo", "oferta", "cuando", "donde", "quien"] as const;
export const CIERRE_POR_DEFECTO = "Guárdalo para después";
// Duración del Reel por tipo de pieza (la misma regla que `DURACION_POR_PIEZA` del backend, app/video/guion.py).
export const DURACION_POR_PIEZA = { carrusel: [15, 25], poster: [7, 12] } as const;
const SEGUNDOS_ESCENA_MAX = 4;

/** Si sobra, quita escenas del medio desde la última (portada y cierre quedan); si falta, estira de a 0,5 s hasta 4. */
export function ajustarDuracion(escenas: Escena[], minimo: number, maximo: number): Escena[] {
  const r = escenas.map((e) => ({ ...e }));
  const total = () => r.reduce((s, e) => s + e.segundos, 0);
  while (total() > maximo && r.length > 2) r.splice(r.length - 2, 1);
  let falta = minimo - total();
  while (falta > 1e-9 && r.some((e) => e.segundos < SEGUNDOS_ESCENA_MAX)) {
    for (const e of r) {
      if (falta <= 1e-9) break;
      if (e.segundos >= SEGUNDOS_ESCENA_MAX) continue;
      e.segundos = Math.min(SEGUNDOS_ESCENA_MAX, e.segundos + 0.5);
      falta -= 0.5;
    }
  }
  return r;
}
// Largo máximo del texto de un cierre (contracts/video/guion.schema.json). Un CTA de carrusel más largo («Guarda este
// carrusel y descubre…») rompía el guion entero: entonces va el cierre fijo, que es del catálogo y siempre entra.
export const MAX_CIERRE = 80;

// Unidad que puede seguir al número: «15 minutos», «45 min», «30 %», «3 veces».
// La unidad tiene que ser palabra entera: en «15 hace» la «h» no es «horas».
const UNIDAD = /^\s*(%|por ciento|minutos?|min|horas?|h|días?|semanas?|meses|mes|años?|segundos?|veces)(?![a-záéíóúñ])/i;

const UNIDADES: Record<string, string> = {
  "%": "%",
  "por ciento": "%",
  minuto: "min",
  minutos: "min",
  min: "min",
  hora: "h",
  horas: "h",
  h: "h",
  segundo: "s",
  segundos: "s",
};

function limpio(texto: string | undefined): string {
  return (texto ?? "").replace(/\s+/g, " ").trim();
}

/** Lo que se destaca de un título: lo que sigue a «:» si lo hay; si no, las dos últimas palabras. */
export function destacarDeTitulo(titulo: string): string {
  const dosPuntos = titulo.indexOf(":");
  if (dosPuntos >= 0 && titulo.slice(dosPuntos + 1).trim() !== "") return titulo.slice(dosPuntos + 1).trim();
  return titulo.split(" ").slice(-2).join(" ");
}

/**
 * Segundos de una escena según cuántas palabras hay que leer. c5-8b: ritmo de Reel (entre `minimo` y 4, antes 3 y
 * 5,5): unas 4 palabras por segundo, en pasos de medio segundo.
 */
export function segundosParaLeer(texto: string, base = 1, minimo = 1.5): number {
  const palabras = texto.split(" ").filter(Boolean).length;
  return Math.round(Math.min(4, Math.max(minimo, base + palabras * 0.22)) * 2) / 2;
}

/** Una escena de desarrollo: «dato» si el texto trae un número, «frase» si no. */
export function escenaDeTexto(texto: string): Escena {
  const cifra = cifras(texto)[0];
  if (cifra) {
    const m = UNIDAD.exec(texto.slice(cifra.fin));
    const palabraUnidad = (m?.[1] ?? "").toLowerCase();
    return {
      tipo: "dato",
      texto,
      destacar: cifra.escrito + (m?.[0] ?? ""),
      numero: cifra.valor,
      unidad: UNIDADES[palabraUnidad] ?? palabraUnidad,
      segundos: segundosParaLeer(texto, 1.4, 2.5), // el número cuenta ~1 s y después entra el texto
    };
  }
  return { tipo: "frase", texto, destacar: destacarDeTitulo(texto), segundos: segundosParaLeer(texto) };
}

/** La foto colocada en un slide como imagen del video (ruta del run), o undefined. */
export function fotoDeSlide(estado: Estado, slide: number): (Imagen & { ref: string }) | undefined {
  const runId = estado.runId;
  const colocada = Object.values(estado.lienzo.imagenes[slide] ?? {})[0];
  if (!runId || !colocada) return undefined;
  return {
    ref: colocada.referencia,
    src: `/api/runs/${encodeURIComponent(runId)}/imagenes/${encodeURIComponent(colocada.referencia)}`,
    alt: colocada.texto_alternativo,
  };
}

/** E4-3 · El guion con la marca de la persona: la misma regla que `con_firma` del backend (app/video/reel_auto.py). */
export function conFirma(guion: Guion, estado: Estado): Guion {
  const { firma: _firma, ...resto } = guion;
  const { nombre, usuario, logo } = estado.run?.marca ?? {};
  if (!estado.runId || !(nombre || usuario)) return resto;
  const dos = nombre && usuario && nombre.toLowerCase().replace(/\s/g, "") !== usuario;
  const marca = dos || !usuario ? nombre! : `@${usuario}`;
  const src = `/api/runs/${encodeURIComponent(estado.runId)}/imagenes/${encodeURIComponent(logo ?? "")}`;
  return { ...resto, marca, firma: { ...(dos ? { usuario } : {}), ...(logo ? { logo: { src, alt: `Logo de ${marca}` } } : {}) } };
}

/**
 * R2 · El guion con la letra del Reel (y TL3 · el tamaño de letra de la pieza): la pedida en el formulario o, sin pedido, la de la pieza. La misma regla que
 * `efecto_reel` y `con_efecto` del backend (app/video/reel_auto.py): lo que se ve acá es lo que sale en el MP4.
 */
export function conLetra(sinFirma: Guion, estado: Estado): Guion {
  const guion = conFirma(sinFirma, estado);
  const { efecto: _efecto, efecto_en: _lugares, tamano_letra: _tamano, ...resto } = guion;
  const tamano = estado.plantilla?.tamano_letra;
  const limpio: Guion = tamano ? { ...resto, tamano_letra: tamano } : resto;
  const efecto = estado.run?.reel_efecto ?? estado.plantilla?.efecto;
  if (!efecto || efecto === "ninguno") return limpio;
  const lugares = estado.run?.reel_efecto_en;
  return { ...limpio, efecto, ...(lugares ? { efecto_en: [...lugares] } : {}) };
}

export function guionDesdeEstado(estado: Estado, estilo: Estilo, marca = "Fidalia"): Guion | null {
  const textos = estado.lienzo.textos;
  const numeros = Object.keys(textos)
    .map(Number)
    .sort((a, b) => a - b);
  const primero = numeros[0];
  if (primero === undefined) return null;

  const portada = limpio(textos[primero]?.titulo) || limpio(textos[primero]?.subtitulo);
  if (portada === "") return null;

  const cierre = numeros.find((n) => limpio(textos[n]?.cta) !== "");
  const porSlide = numeros
    .filter((n) => n !== primero && n !== cierre)
    // El cuerpo cuenta el dato; si el slide no tiene cuerpo, alcanza con su título.
    // Con molde manda el título: en el dato gigante trae la cifra unida («15 minutos por reunión»).
    .map((n) => {
      const t = unirCampos(textos[n]);
      return { slide: n, texto: (textos[n]?.numero ? "" : limpio(t.cuerpo)) || limpio(t.titulo) };
    });
  const campos = textos[primero] as Record<string, string | undefined> | undefined;
  const desdeCampos =
    numeros.length === 1 ? CAMPOS_PIEZA_UNICA.map((c) => ({ slide: primero, texto: limpio(campos?.[c]) })) : [];
  const desarrollo = [...porSlide, ...desdeCampos]
    .filter((d, i, todos) => d.texto !== "" && d.texto !== portada && todos.findIndex((o) => o.texto === d.texto) === i)
    .slice(0, MAX_ESCENAS_DESARROLLO);

  // Fotos sin repetir: primero las de su propio slide; la portada, si no tiene, la primera que nadie usa.
  const usadas = new Set<string>();
  const tomar = (f: (Imagen & { ref: string }) | undefined): Imagen | undefined => {
    if (!f || usadas.has(f.ref)) return undefined;
    usadas.add(f.ref);
    return { src: f.src, alt: f.alt };
  };
  const fotoPortadaPropia = fotoDeSlide(estado, primero);
  const fotosDesarrollo = desarrollo.map((d) =>
    fotoDeSlide(estado, d.slide)?.ref === fotoPortadaPropia?.ref ? undefined : fotoDeSlide(estado, d.slide),
  );
  const fotoPortada =
    tomar(fotoPortadaPropia) ??
    tomar(
      Object.keys(estado.lienzo.imagenes)
        .map(Number)
        .sort((a, b) => a - b)
        .map((n) => fotoDeSlide(estado, n))
        .find((f) => f && !fotosDesarrollo.some((o) => o?.ref === f.ref)),
    );
  const escenasDesarrollo = desarrollo.map((d, i) => {
    const escena = escenaDeTexto(d.texto);
    const foto = tomar(fotosDesarrollo[i]);
    return foto && escena.tipo !== "cierre" ? { ...escena, imagen: foto } : escena;
  });

  const ctaCierre = cierre !== undefined ? limpio(textos[cierre]?.cta) : "";
  const textoCierre = ctaCierre !== "" && ctaCierre.length <= MAX_CIERRE ? ctaCierre : CIERRE_POR_DEFECTO;
  const atribucion = limpio(estado.run?.fuente.atribucion);
  const rango: readonly [number, number] = DURACION_POR_PIEZA[numeros.length === 1 ? "poster" : "carrusel"];

  return {
    estilo,
    formato: "reel_9x16",
    marca,
    atribucion: atribucion ? `Fuente: ${atribucion}` : "",
    escenas: ajustarDuracion([
      {
        tipo: "portada",
        texto: portada,
        destacar: destacarDeTitulo(portada),
        ...(fotoPortada ? { imagen: fotoPortada } : {}),
        segundos: segundosParaLeer(portada, 1.2),
      },
      ...escenasDesarrollo,
      { tipo: "cierre", texto: textoCierre, segundos: 2.5 }, // la marca y el pie terminan de entrar
    ], ...rango),
  };
}
