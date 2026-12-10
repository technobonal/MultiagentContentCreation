/**
 * «Tokens por carrusel»: cuánto consume cada agente en promedio, y qué parte sirvió el caché de Groq.
 *
 * Lógica pura (sin React) sobre `tendencia`: cada run trae sus etapas con tokens. `redactor` y `revisor` ya vienen
 * agrupados por el backend (todas las slides y rondas juntas). Los runs sin medir no cuentan para el promedio.
 */
import type { PuntoTendencia } from "./api.ts";

export interface FilaTokens {
  etapa: string;
  nombre: string;
  promedio: number; // tokens por carrusel (redondeado)
  cache: number; // parte del promedio servida desde el caché de Groq
  anchoNuevos: number; // 0..1 sobre la etapa que más consume
  anchoCache: number;
}

export interface ResumenTokens {
  runs: number; // carruseles medidos
  promedio: number; // tokens por carrusel, todos los agentes
  fraccionCache: number | null; // null si ningún run midió el caché
  filas: FilaTokens[];
}

const NOMBRES: Record<string, string> = {
  estratega: "Estratega",
  redactor: "Redactor",
  revisor: "Revisor",
  corrector: "Corrector",
  director_arte: "Director de arte",
  critico_visual: "Crítico visual",
  fotos: "Fotos",
};

export function nombreEtapa(etapa: string): string {
  const texto = etapa.replace(/_/g, " ");
  return NOMBRES[etapa] ?? texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function tokensPorAgente(tendencia: PuntoTendencia[]): ResumenTokens {
  const medidos = tendencia.filter((p) => Object.values(p.etapas ?? {}).some((e) => (e.tokens ?? 0) > 0));
  const suma = new Map<string, { tokens: number; cache: number }>();
  let conCache = 0;
  let cacheTotal = 0;
  for (const p of medidos) {
    for (const [etapa, e] of Object.entries(p.etapas)) {
      const tokens = e.tokens ?? 0;
      const cache = e.tokens_cache ?? 0;
      const acc = suma.get(etapa) ?? { tokens: 0, cache: 0 };
      acc.tokens += tokens;
      acc.cache += cache;
      suma.set(etapa, acc);
      // El % de caché solo mira etapas que lo midieron: las viejas lo bajarían sin motivo.
      if (typeof e.tokens_cache === "number") {
        conCache += tokens;
        cacheTotal += cache;
      }
    }
  }
  const n = medidos.length;
  const crudas = [...suma.entries()]
    .filter(([, s]) => s.tokens > 0)
    .map(([etapa, s]) => ({ etapa, promedio: n ? s.tokens / n : 0, cache: n ? Math.min(s.cache, s.tokens) / n : 0 }))
    .sort((a, b) => b.promedio - a.promedio);
  const maximo = crudas[0]?.promedio ?? 0;
  return {
    runs: n,
    promedio: Math.round(crudas.reduce((s, f) => s + f.promedio, 0)),
    fraccionCache: conCache > 0 ? cacheTotal / conCache : null,
    filas: crudas.map((f) => ({
      etapa: f.etapa,
      nombre: nombreEtapa(f.etapa),
      promedio: Math.round(f.promedio),
      cache: Math.round(f.cache),
      anchoNuevos: maximo ? (f.promedio - f.cache) / maximo : 0,
      anchoCache: maximo ? f.cache / maximo : 0,
    })),
  };
}
