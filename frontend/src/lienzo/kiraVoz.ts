/**
 * kiraVoz.ts — Lo que dice Kira en el estudio mientras trabaja el equipo. Función pura, sin red ni LLM.
 *
 * Su personalidad está en `docs/kira.md`: exploradora de las fuentes, frases cortas, voseo, un «!» como mucho.
 * Cada momento del run tiene una pose y unas pocas frases; cuál se dice sale del run_id, así la misma ejecución
 * dice siempre lo mismo (al reproducirla o volver atrás) y dos ejecuciones distintas no suenan idénticas.
 * Si la persona eligió «Sin mascota», Kira también calla acá.
 */
import type { Estado } from "../timeline/types.ts";
import { ultimoEvento, type IdiomaFase } from "./fase.ts";
import type { Pose } from "./mascota.ts";

type Momento =
  | "leyendo" | "planificando" | "redactando" | "disenando" | "verificando" | "hallazgo"
  | "corrigiendo" | "aprobacion" | "aprobada" | "con_advertencias" | "requiere_humano" | "sin_visto_bueno" | "rechazada";

type Frases = Readonly<Record<IdiomaFase, readonly string[]>>;

const MOMENTO_POR_TIPO: Readonly<Record<string, Momento>> = {
  run_iniciada: "leyendo",
  fuente_indexada: "leyendo",
  brief_emitido: "planificando",
  nota_director: "planificando",
  plantilla_elegida: "disenando",
  texto_propuesto: "redactando",
  colocar_fondo: "disenando",
  colocar_imagen: "disenando",
  escribir_texto: "disenando",
  critica_visual: "disenando",
  verificacion_fidelidad: "verificando",
  hallazgo_abierto: "hallazgo",
  hallazgo_corregido: "corrigiendo",
  corregir: "corrigiendo",
  editada: "corrigiendo",
  aprobacion_solicitada: "aprobacion",
  control_dibujo: "aprobacion",
};

const VOZ: Readonly<Record<Momento, { pose: Pose; frases: Frases }>> = {
  leyendo: { pose: "lupa", frases: {
    es: ["Abro tu fuente. Acá empieza todo.", "Leo la fuente de punta a punta.", "Primero leer, después hablar."],
    "pt-BR": ["Abro sua fonte. Tudo começa aqui.", "Leio a fonte de ponta a ponta.", "Primeiro ler, depois falar."],
  } },
  planificando: { pose: "piensa", frases: {
    es: ["¿Qué es lo que más sorprende de tu tema?", "Elegimos el hilo de la historia."],
    "pt-BR": ["O que mais surpreende no seu tema?", "Escolhemos o fio da história."],
  } },
  redactando: { pose: "piensa", frases: {
    es: ["Cada frase va a tener su cita.", "Escribimos corto: cada palabra cuenta."],
    "pt-BR": ["Cada frase vai ter sua citação.", "Escrevemos curto: cada palavra conta."],
  } },
  disenando: { pose: "lista", frases: {
    es: ["Colores, letras y ritmo. ¡Esto se pone lindo!", "Que se lea bien, hasta en el celular."],
    "pt-BR": ["Cores, letras e ritmo. Isso está ficando lindo!", "Que dê para ler bem, até no celular."],
  } },
  verificando: { pose: "lupa", frases: {
    es: ["Busco la cita exacta en tu fuente.", "Sin fuente, no cuenta. Reviso cada dato."],
    "pt-BR": ["Procuro a citação exata na sua fonte.", "Sem fonte, não conta. Reviso cada dado."],
  } },
  hallazgo: { pose: "duda", frases: {
    es: ["Este dato no está en tu fuente. Lo arreglamos.", "Hmm, eso no lo dice la fuente."],
    "pt-BR": ["Esse dado não está na sua fonte. Vamos corrigir.", "Hmm, isso a fonte não diz."],
  } },
  corrigiendo: { pose: "piensa", frases: {
    es: ["Lo reescribimos para que diga lo que dice la fuente.", "Corregido es mejor que inventado."],
    "pt-BR": ["Reescrevemos para dizer o que a fonte diz.", "Corrigido é melhor que inventado."],
  } },
  aprobacion: { pose: "senala", frases: {
    es: ["Listo para que lo mires. Cada dato tiene su cita.", "Mirá el resultado: vos decidís."],
    "pt-BR": ["Pronto para você olhar. Cada dado tem sua citação.", "Olhe o resultado: você decide."],
  } },
  aprobada: { pose: "sello", frases: {
    es: ["Sin fuente, no cuenta. Y acá todo tiene fuente.", "Verificado y aprobado. ¡A publicar!"],
    "pt-BR": ["Sem fonte, não conta. E aqui tudo tem fonte.", "Verificado e aprovado. Hora de publicar!"],
  } },
  con_advertencias: { pose: "senala", frases: {
    es: ["Aprobado. Te marqué un par de detalles para mirar.", "Todo con fuente; hay detalles para pulir."],
    "pt-BR": ["Aprovado. Marquei alguns detalhes para você olhar.", "Tudo com fonte; há detalhes para ajustar."],
  } },
  requiere_humano: { pose: "duda", frases: {
    es: ["Acá necesito tus ojos antes de publicar.", "No pude confirmarlo todo. Miralo vos."],
    "pt-BR": ["Aqui preciso dos seus olhos antes de publicar.", "Não consegui confirmar tudo. Dê uma olhada."],
  } },
  sin_visto_bueno: { pose: "duda", frases: {
    es: ["Aprobado con una excepción. Ojo con ese dato.", "Salió, pero un dato quedó sin respaldo."],
    "pt-BR": ["Aprovado com uma exceção. Atenção a esse dado.", "Saiu, mas um dado ficou sem respaldo."],
  } },
  rechazada: { pose: "piensa", frases: {
    es: ["Anotado. La próxima sale mejor.", "Gracias por decirlo: así aprendemos."],
    "pt-BR": ["Anotado. A próxima sai melhor.", "Obrigada por dizer: assim aprendemos."],
  } },
};

/** Momento del run según su estado; null antes del primer evento o en pasos que Kira no comenta. */
function momentoDe(estado: Estado): Momento | null {
  const final = estado.final?.estado_final;
  if (final === "aprobada_sin_visto_bueno") return "sin_visto_bueno";
  if (final === "aprobada_con_advertencias") return "con_advertencias";
  if (final === "requiere_humano") return "requiere_humano";
  if (final === "aprobada") return "aprobada";
  if (final === "rechazada") return "rechazada";
  const tipo = ultimoEvento(estado)?.tipo;
  if (tipo === "aprobada") return "aprobada";
  if (tipo === "rechazada") return "rechazada";
  return tipo ? MOMENTO_POR_TIPO[tipo] ?? null : null;
}

/** Número estable a partir de un texto (para elegir la frase sin azar). */
function semilla(texto: string): number {
  let h = 0;
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** Lo que dice Kira ahora (pose + frase), o null si calla. */
export function vozDeKira(estado: Estado, idioma: IdiomaFase): { pose: Pose; texto: string } | null {
  if (estado.plantilla?.mascota === false) return null;
  const momento = momentoDe(estado);
  if (momento === null) return null;
  const { pose, frases } = VOZ[momento];
  const lista = frases[idioma];
  return { pose, texto: lista[semilla(`${estado.runId ?? ""}:${momento}`) % lista.length] ?? lista[0] ?? "" };
}

/** Todas las frases (para el test de estilo: largo, «!» y que los dos idiomas tengan las mismas). */
export const FRASES_KIRA: readonly Frases[] = Object.values(VOZ).map((v) => v.frases);
