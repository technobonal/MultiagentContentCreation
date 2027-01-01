// ---------------------------------------------------------------------------
// fase.ts — Etiquetas de fase, nombres de agentes y detalle del paso actual.
// Funciones puras: solo leen el Estado del reductor y devuelven texto en el
// idioma pedido. No tocan el reductor ni el reproductor.
// ---------------------------------------------------------------------------
import type { Estado, Evento, RolDirectorPoster, RolDirectorReel } from "../timeline/types.ts";

// Idiomas disponibles para las etiquetas (los mismos que acepta el contrato).
export type IdiomaFase = "es" | "pt-BR";

// Lo que puede elegir el usuario: "auto" = usar el idioma de la guía.
export type EleccionIdioma = "auto" | IdiomaFase;

// Claves internas de fase (varios tipos de evento comparten la misma fase).
type ClaveFase =
  | "inicio"
  | "leyendo"
  | "planificando"
  | "plantilla"
  | "redactando"
  | "disenando"
  | "verificando"
  | "corrigiendo"
  | "aprobacion"
  | "asesorando"
  | "aprobada"
  | "rechazada"
  | "editando"
  | "terminado"
  | "desconocida";

// Texto de cada fase en cada idioma.
const TEXTOS: Readonly<Record<ClaveFase, Readonly<Record<IdiomaFase, string>>>> = {
  inicio: { es: "Listo para reproducir", "pt-BR": "Pronto para reproduzir" },
  leyendo: { es: "Leyendo tu documento…", "pt-BR": "Lendo a fonte…" },
  planificando: { es: "Planificando…", "pt-BR": "Planejando…" },
  plantilla: { es: "Eligiendo el diseño…", "pt-BR": "Escolhendo template…" },
  redactando: { es: "Redactando…", "pt-BR": "Redigindo…" },
  disenando: { es: "Diseñando…", "pt-BR": "Desenhando…" },
  verificando: { es: "Verificando…", "pt-BR": "Verificando…" },
  corrigiendo: { es: "Corrigiendo…", "pt-BR": "Corrigindo…" },
  aprobacion: { es: "Esperando aprobación…", "pt-BR": "Aguardando aprovação…" },
  asesorando: { es: "Dio su consejo", "pt-BR": "Deu seu conselho" },
  aprobada: { es: "Aprobada", "pt-BR": "Aprovada" },
  rechazada: { es: "Rechazada", "pt-BR": "Rejeitada" },
  editando: { es: "Editando…", "pt-BR": "Editando…" },
  terminado: { es: "Terminado", "pt-BR": "Concluído" },
  desconocida: { es: "Procesando…", "pt-BR": "Processando…" },
};

// Qué fase corresponde a cada tipo de evento conocido.
const FASE_POR_TIPO: Readonly<Record<string, ClaveFase>> = {
  run_iniciada: "leyendo",
  fuente_indexada: "leyendo",
  brief_emitido: "planificando",
  nota_director: "planificando", // PO1-c: el Director del póster piensa por especialidades
  plantilla_elegida: "plantilla",
  texto_propuesto: "redactando",
  colocar_fondo: "disenando",
  colocar_imagen: "disenando",
  critica_visual: "disenando",
  escribir_texto: "disenando",
  verificacion_fidelidad: "verificando",
  hallazgo_abierto: "verificando",
  hallazgo_corregido: "corrigiendo",
  corregir: "corrigiendo",
  aprobacion_solicitada: "aprobacion",
  asesoria: "asesorando",
  revision_visual: "asesorando",
  control_dibujo: "aprobacion",
  aprobada: "aprobada",
  rechazada: "rechazada",
  editada: "editando",
  run_finalizada: "terminado",
};

// Nombre visible de cada agente en cada idioma.
const NOMBRES_AGENTE: Readonly<Record<string, Readonly<Record<IdiomaFase, string>>>> = {
  estratega: { es: "Estratega", "pt-BR": "Estrategista" },
  redactor: { es: "Redactor", "pt-BR": "Redator" },
  director_arte: { es: "Director de arte", "pt-BR": "Diretor de arte" },
  revisor: { es: "Revisor", "pt-BR": "Revisor" },
  asesor: { es: "Asesor", "pt-BR": "Consultor" },
  critico_visual: { es: "Crítico visual", "pt-BR": "Crítico visual" },
  director_creativo: { es: "Director creativo", "pt-BR": "Diretor criativo" }, // RM1-d4: el póster
  sistema: { es: "Sistema", "pt-BR": "Sistema" },
  humano: { es: "Humano", "pt-BR": "Humano" },
};

// Agentes que se muestran en la mesa de trabajo, en orden de intervención.
export const AGENTES_MESA: readonly string[] = [
  "estratega",
  "redactor",
  "director_arte",
  "critico_visual",
  "revisor",
  "humano",
];

// PO1-c · El póster lo arma UN Director creativo: no hay estratega, redactor ni crítico visual en la mesa.
export const AGENTES_MESA_POSTER: readonly string[] = ["director_creativo", "director_arte", "revisor", "humano"];

// true si la ejecución es un póster (lo dice run_iniciada).
export function esPoster(estado: Estado): boolean {
  return estado.run?.pieza === "poster";
}

// PO1-c5 · Cómo se llama lo que se arma, para que la pantalla diga lo que la persona pidió: un póster es «póster» y un
// Reel solo es «Reel» (los slides verificados son su guion), aunque por dentro sea el mismo flujo del carrusel.
export type PiezaVisible = "carrusel" | "poster" | "reel";

export function piezaVisible(estado: Estado): PiezaVisible {
  if (esPoster(estado)) return "poster";
  return estado.run?.reel === "principal" ? "reel" : "carrusel";
}

const NOMBRES_PIEZA: Readonly<Record<PiezaVisible, Readonly<Record<IdiomaFase, string>>>> = {
  carrusel: { es: "carrusel", "pt-BR": "carrossel" },
  poster: { es: "póster", "pt-BR": "pôster" },
  reel: { es: "Reel", "pt-BR": "Reel" },
};

/** Nombre de la pieza en minúscula («carrusel», «póster»; «Reel» siempre con mayúscula). */
export function nombrePieza(estado: Estado, idioma: IdiomaFase = "es"): string {
  return NOMBRES_PIEZA[piezaVisible(estado)][idioma];
}

/** Con mayúscula inicial, para empezar una frase o un estado: «Póster aprobado». */
export function NombrePieza(estado: Estado, idioma: IdiomaFase = "es"): string {
  const n = nombrePieza(estado, idioma);
  return n.charAt(0).toUpperCase() + n.slice(1);
}

/** Estado final con la pieza: «Póster aprobado», «Reel rechazado» (los tres nombres son masculinos). */
export function estadoDePieza(estado: Estado, aprobada: boolean, idioma: IdiomaFase = "es"): string {
  const verbo = aprobada ? (idioma === "es" ? "aprobado" : "aprovado") : idioma === "es" ? "rechazado" : "rejeitado";
  return `${NombrePieza(estado, idioma)} ${verbo}`;
}

// Agentes de la mesa según la pieza.
// c5-8d-2 · El Reel solo lo escribe UN Director del Reel (firma como director_creativo); el código coloca los
// textos (sin director de arte que mostrar) y después revisan el revisor y la persona.
export const AGENTES_MESA_REEL: readonly string[] = ["director_creativo", "revisor", "humano"];

export function agentesDeMesa(estado: Estado): readonly string[] {
  if (esPoster(estado)) return AGENTES_MESA_POSTER;
  return piezaVisible(estado) === "reel" ? AGENTES_MESA_REEL : AGENTES_MESA;
}

/** Nombre del agente en la mesa: en un Reel solo, el Director creativo es «Director del Reel». */
export function nombreAgenteEn(estado: Estado, agente: string, idioma: IdiomaFase): string {
  if (agente === "director_creativo" && piezaVisible(estado) === "reel") {
    return idioma === "es" ? "Director del Reel" : "Diretor do Reel";
  }
  return nombreAgente(agente, idioma);
}

/** Cómo se nombra cada parte de la pieza, con sus artículos (la escena es femenina, el slide masculino). */
export interface Unidad {
  readonly uno: string; // «Slide» / «Escena»
  readonly varios: string; // «slides» / «escenas»
  readonly el: string; // «el slide» / «la escena»
  readonly los: string; // «los slides» / «las escenas»
  readonly al: string; // «al slide» / «a la escena»
  readonly cada: string; // «cada slide» / «cada escena»
}

export const UNIDAD_SLIDE: Unidad = { uno: "Slide", varios: "slides", el: "el slide", los: "los slides", al: "al slide", cada: "cada slide" };
export const UNIDAD_ESCENA: Unidad = { uno: "Escena", varios: "escenas", el: "la escena", los: "las escenas", al: "a la escena", cada: "cada escena" };

/** c5-8d-2 · En un Reel solo cada escena viaja como un slide, pero la persona ve escenas. */
export function unidadDe(estado: Estado): Unidad {
  return piezaVisible(estado) === "reel" ? UNIDAD_ESCENA : UNIDAD_SLIDE;
}

/** «Escena» en un Reel solo, «Slide» en lo demás. */
export function nombreUnidad(estado: Estado): string {
  return unidadDe(estado).uno;
}

// Las seis especialidades del Director creativo del póster, en el orden en que piensa.
export const ROLES_POSTER: readonly RolDirectorPoster[] = [
  "mensaje", "redaccion", "datos", "jerarquia", "plataforma", "accesibilidad",
];

const NOMBRES_ROL_POSTER: Readonly<Record<RolDirectorPoster, Readonly<Record<IdiomaFase, string>>>> = {
  mensaje: { es: "Mensaje", "pt-BR": "Mensagem" },
  redaccion: { es: "Redacción", "pt-BR": "Redação" },
  datos: { es: "Datos", "pt-BR": "Dados" },
  jerarquia: { es: "Jerarquía", "pt-BR": "Hierarquia" },
  plataforma: { es: "Plataforma", "pt-BR": "Plataforma" },
  accesibilidad: { es: "Accesibilidad", "pt-BR": "Acessibilidade" },
};

export function nombreRolPoster(rol: RolDirectorPoster, idioma: IdiomaFase): string {
  return NOMBRES_ROL_POSTER[rol][idioma];
}

// c5-8d-2 · Los seis roles del Director del Reel (los mismos del Director del video), en el orden en que piensa.
export const ROLES_REEL: readonly RolDirectorReel[] = ["retencion", "guion", "motion", "ritmo", "plataforma", "accesibilidad"];

const NOMBRES_ROL_REEL: Readonly<Record<RolDirectorReel, Readonly<Record<IdiomaFase, string>>>> = {
  retencion: { es: "Retención", "pt-BR": "Retenção" },
  guion: { es: "Guion", "pt-BR": "Roteiro" },
  motion: { es: "Motion", "pt-BR": "Motion" },
  ritmo: { es: "Ritmo", "pt-BR": "Ritmo" },
  plataforma: { es: "Plataforma", "pt-BR": "Plataforma" },
  accesibilidad: { es: "Accesibilidad", "pt-BR": "Acessibilidade" },
};

/** Roles del Director según la pieza (Reel solo o póster) y su nombre visible. */
export function rolesDelDirector(estado: Estado): readonly (RolDirectorPoster | RolDirectorReel)[] {
  return piezaVisible(estado) === "reel" ? ROLES_REEL : ROLES_POSTER;
}

export function nombreRolDirector(rol: RolDirectorPoster | RolDirectorReel, idioma: IdiomaFase): string {
  return (NOMBRES_ROL_REEL as Record<string, Record<IdiomaFase, string>>)[rol]?.[idioma]
    ?? (NOMBRES_ROL_POSTER as Record<string, Record<IdiomaFase, string>>)[rol]?.[idioma] ?? rol;
}

// Última especialidad que ejerció el Director (las notas llegan una por rol, en orden), o null si aún no pensó.
export function rolEnCurso(estado: Estado): RolDirectorPoster | RolDirectorReel | null {
  const roles = Object.keys(estado.notasDirector ?? {}) as (RolDirectorPoster | RolDirectorReel)[];
  return roles.at(-1) ?? null;
}

// Último evento aplicado: qué agente lo hizo y de qué tipo era.
export interface UltimoEvento {
  readonly agente: string;
  readonly tipo: string;
}

// Busca en `agentes` la entrada cuyo seq es el último aplicado (null si no hay eventos).
export function ultimoEvento(estado: Estado): UltimoEvento | null {
  if (estado.ultimoSeq === 0) return null;
  // Solo una entrada puede coincidir: cada seq pertenece a un único evento.
  for (const [agente, entrada] of Object.entries(estado.agentes)) {
    if (entrada.seq === estado.ultimoSeq) return { agente, tipo: entrada.tipo };
  }
  return null;
}

// Frase de fase para un tipo de evento (tipos desconocidos caen en "Procesando…").
export function textoFaseDeTipo(tipo: string, idioma: IdiomaFase): string {
  const clave: ClaveFase = FASE_POR_TIPO[tipo] ?? "desconocida";
  return TEXTOS[clave][idioma];
}

// Etiqueta de fase para el estado actual y el idioma pedido.
export function faseDeEstado(estado: Estado, idioma: IdiomaFase): string {
  // Sin eventos aplicados todavía: el reproductor está en el evento 0.
  if (estado.ultimoSeq === 0) return TEXTOS.inicio[idioma];
  const ultimo = ultimoEvento(estado);
  // Si no se encuentra el último evento se usa la fase genérica.
  if (ultimo === null) return TEXTOS.desconocida[idioma];
  const final = estado.final?.estado_final;
  if (ultimo.tipo === "aprobada" || (final !== undefined && final.startsWith("aprobada"))) {
    return estadoDePieza(estado, true, idioma);
  }
  if (ultimo.tipo === "rechazada" || final === "rechazada") return estadoDePieza(estado, false, idioma);
  return textoFaseDeTipo(ultimo.tipo, idioma);
}

// Especialidades del director de arte. No son agentes aparte: nombran qué oficio hay detrás de cada paso que hace en
// código (componer los textos o encuadrar y colocar las fotos), así que salen del tipo de evento y no tocan el contrato.
export type Especialidad = "tipografia" | "fotografia";

const NOMBRES_ESPECIALIDAD: Readonly<Record<Especialidad, Record<IdiomaFase, string>>> = {
  tipografia: { es: "Tipografía", "pt-BR": "Tipografia" },
  fotografia: { es: "Fotografía", "pt-BR": "Fotografia" },
};

// Especialidad que trabaja en un tipo de evento, o null si ninguna.
export function especialidadDe(tipo: string): Especialidad | null {
  if (tipo === "escribir_texto") return "tipografia";
  return tipo === "colocar_imagen" ? "fotografia" : null;
}

export function nombreEspecialidad(especialidad: Especialidad, idioma: IdiomaFase): string {
  return NOMBRES_ESPECIALIDAD[especialidad][idioma];
}

// Especialidad a mostrar en la ficha de un agente: la de su último paso, mientras la ejecución sigue abierta.
export function especialidadDeAgente(estado: Estado, agente: string): Especialidad | null {
  const entrada = estado.agentes[agente];
  if (agente !== "director_arte" || entrada === undefined || ejecucionTerminada(estado) || tocaDecidir(estado)) return null;
  const propia = especialidadDe(entrada.tipo);
  if (propia !== null) return propia;
  // Pintar un fondo no borra el oficio en curso: el arte llega en ráfaga y termina con el fondo del slide de fuentes,
  // así que sin esto «Tipografía» no llegaba a verse. Con textos ya escritos y sin fotos, su último oficio fue ese.
  const hayTextos = Object.keys(estado.lienzo.textos).length > 0;
  const hayFotos = Object.keys(estado.lienzo.imagenes).length > 0;
  return entrada.tipo === "colocar_fondo" && hayTextos && !hayFotos ? "tipografia" : null;
}

// Nombre visible de un agente (si es desconocido, se devuelve la clave tal cual).
export function nombreAgente(agente: string, idioma: IdiomaFase): string {
  return NOMBRES_AGENTE[agente]?.[idioma] ?? agente;
}

// Texto de un agente que todavía no intervino.
export function textoEspera(idioma: IdiomaFase): string {
  return idioma === "es" ? "En espera" : "Em espera";
}

// true cuando la ejecución ya cerró (se aplicó run_finalizada); al mirar el pasado con irA vuelve a false.
export function ejecucionTerminada(estado: Estado): boolean {
  return estado.final !== null;
}

/** La pieza está hecha y nadie trabaja: le toca decidir a la persona. Si re-verifica algo, deja de serlo. */
export function tocaDecidir(estado: Estado): boolean {
  return estado.final === null && ultimoEvento(estado)?.tipo === "aprobacion_solicitada";
}

// Texto de un agente que no llegó a intervenir en una ejecución ya terminada.
export function textoSinIntervencion(idioma: IdiomaFase): string {
  return idioma === "es" ? "Sin intervención" : "Sem intervenção";
}

// Texto de la ficha de un agente en la mesa: su última acción mientras el run avanza,
// y un estado final cuando el run terminó (si no, las fichas se quedarían en "Planificando…" etc.).
export function textoEstadoAgente(estado: Estado, agente: string, idioma: IdiomaFase): string {
  const entrada = estado.agentes[agente];
  // Run terminado: quien actuó figura como terminado y quien nunca actuó ya no "espera" nada.
  if (ejecucionTerminada(estado)) {
    // Póster sin datos que verificar: el revisor no «faltó», no tenía nada que revisar (pedido de Frank).
    if (!entrada && agente === "revisor" && esPoster(estado)) {
      return idioma === "es" ? "Nada que verificar" : "Nada a verificar";
    }
    return entrada ? TEXTOS.terminado[idioma] : textoSinIntervencion(idioma);
  }
  // Ya terminaron y falta la persona: sin esto seguían «Redactando…» hasta que decidiera.
  if (tocaDecidir(estado)) {
    if (agente === "humano") return idioma === "es" ? "Te toca a ti" : "É a sua vez";
    if (entrada) return TEXTOS.terminado[idioma];
    if (agente === "revisor" && esPoster(estado)) return idioma === "es" ? "Nada que verificar" : "Nada a verificar";
  }
  // Run en curso: sin intervención todavía = en espera; si no, la frase de su última acción.
  if (!entrada) return textoEspera(idioma);
  return textoFaseDeTipo(entrada.tipo, idioma);
}

// Detalle del paso actual (solo para los pasos del estratega y del sistema); null si no hay.
export function detalleDeFase(estado: Estado, idioma: IdiomaFase): string | null {
  const ultimo = ultimoEvento(estado);
  if (ultimo === null) return null;

  switch (ultimo.tipo) {
    case "run_iniciada": {
      const r = estado.run;
      if (r === null) return null;
      // PO1-c5: con Reel solo, los slides son las escenas de su guion.
      if (r.reel === "principal") return `Reel · ${r.num_slides} ${idioma === "es" ? "escenas" : "cenas"} · ${r.idioma_salida}`;
      return `${r.plataforma} · ${r.num_slides} slides · ${r.idioma_salida}`;
    }
    case "fuente_indexada": {
      const f = estado.fuente;
      if (f === null) return null;
      const trozos = idioma === "es" ? "fragmentos" : "trechos";
      return `${f.num_fragmentos} ${trozos} · ${f.num_caracteres} caracteres`;
    }
    case "brief_emitido": {
      const b = estado.brief;
      return b === null ? null : b.angulo;
    }
    case "plantilla_elegida": {
      const p = estado.plantilla;
      if (p === null) return null;
      return `${p.motivo} · ${Math.round(p.confianza * 100)} %`;
    }
    default:
      return null;
  }
}

// Idioma de la guía: sale del evento run_iniciada (campo idioma_salida); por defecto español.
export function idiomaDeGuia(eventos: readonly Evento[]): IdiomaFase {
  // Se busca el primer run_iniciada de la lista.
  for (const evento of eventos) {
    // El chequeo de tipo estrecha el payload a PayloadRunIniciada.
    if (evento.tipo === "run_iniciada") {
      return evento.payload.idioma_salida === "pt-BR" ? "pt-BR" : "es";
    }
  }
  return "es";
}

// Convierte el valor crudo de un <select> en una elección válida ("auto" si no reconoce).
export function leerEleccion(valor: string): EleccionIdioma {
  return valor === "es" || valor === "pt-BR" ? valor : "auto";
}