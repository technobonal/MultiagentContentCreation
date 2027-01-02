// ---------------------------------------------------------------------------
// types.ts — Tipos del contrato de eventos 0.1 y del estado del reductor.
// Reflejan contracts/common.schema.json y contracts/events/*.schema.json.
// Sin `enum` (erasableSyntaxOnly): se usan objetos `as const` y uniones literales.
// ---------------------------------------------------------------------------

// Catálogo de tipos de evento (mismo orden que el enum de envelope.schema.json).
export const TIPOS_EVENTO = [
  "run_iniciada",
  "fuente_indexada",
  "brief_emitido",
  "plantilla_elegida",
  "texto_propuesto",
  "colocar_fondo",
  "colocar_imagen",
  "critica_visual",
  "escribir_texto",
  "verificacion_fidelidad",
  "hallazgo_abierto",
  "hallazgo_corregido",
  "corregir",
  "aprobacion_solicitada",
  "asesoria",
  "revision_visual",
  "control_dibujo",
  "aprobada",
  "rechazada",
  "editada",
  "run_finalizada",
  "nota_director",
] as const;

export type TipoEvento = (typeof TIPOS_EVENTO)[number];

// --- Tipos comunes (common.schema.json) ------------------------------------
export type Agente =
  | "estratega"
  | "redactor"
  | "director_arte"
  | "revisor"
  | "asesor"
  | "critico_visual"
  | "director_creativo"
  | "sistema"
  | "humano";
export type Origen = "real" | "grabado";
export type Idioma = "es" | "pt-BR";
export type Modo = "auto" | "fijo";
export type TipoMensaje = "lista_de_pasos" | "antes_despues" | "comparativa";
export type RolSlide =
  | "gancho"
  | "segundo_gancho"
  | "desarrollo"
  | "cierre"
  | "fuentes";
export type Veredicto =
  | "respaldada"
  | "parcialmente_respaldada"
  | "no_respaldada"
  | "contradice"
  | "no_verificada"
  | "no_aplica";
export type Gravedad = "bloqueante" | "mayor" | "menor";
export type Dimension =
  | "fidelidad"
  | "especificaciones_red"
  | "atribucion_licencia"
  | "claridad"
  | "gancho"
  | "gancho_slide2"
  | "valor_guardable"
  | "estructura"
  | "contraste"
  | "desbordes"
  | "zona_segura"
  | "idioma"
  | "longitud"
  | "marca"
  | "variedad";
export type EstadoRevision =
  | "aprobada"
  | "aprobada_con_advertencias"
  | "requiere_humano";

// Sello "N de M afirmaciones respaldadas".
export interface Sello {
  readonly afirmaciones_respaldadas: number;
  readonly afirmaciones_totales: number;
}

// Fragmento literal de la fuente con su posición.
export interface Cita {
  readonly fragmento: string;
  readonly inicio: number;
  readonly fin: number;
}

// Fondo de un slide: color sólido o imagen con licencia.
export type Fondo =
  | { readonly tipo: "color"; readonly valor: string }
  | {
      readonly tipo: "imagen";
      readonly referencia: string;
      readonly licencia: string;
    };

// --- Payloads (uno por tipo de evento) -------------------------------------
export interface FirmaMarca {
  readonly nombre?: string;
  readonly usuario?: string;
  readonly logo?: string;
}
export interface PayloadRunIniciada {
  readonly entrada_ref: string;
  readonly plataforma: "instagram" | "multiplataforma";
  /** RM1-d4: ausente = carrusel. */
  /** c5-8a: «reel» = Reel solo, escrito por el Director del Reel (cada escena viaja en `slide`). */
  readonly pieza?: "carrusel" | "poster" | "reel";
  /** Lo que la persona quiso publicar; ausente = no eligió, o es un póster (su tipo lo dice la plantilla). */
  readonly publicacion?: "tutorial" | "tips" | "promocion" | "marca" | "noticia" | "educativo" | "infantil";
  /** PO1-c5: pidió Reel; «principal» = Reel solo (la pieza es su guion). Ausente = sin Reel. */
  readonly reel?: "principal" | "extra";
  /** PO1-c5 (c5-6a): el estilo de video pedido (con «Reel» solo, el Reel se arma en vivo con este estilo). */
  readonly reel_estilo?: "poster_plano" | "tipografia_cinetica" | "efectos_texto" | "shonen" | "acido" | "subtitulos" | "cristal" | "zine" | "cromo" | "garabato";
  /** RV4: la música elegida en el formulario; ausente = la elige el Director. */
  readonly reel_pista?: string;
  /** R2: letra con efecto pedida para el Reel; ausente = la de la pieza. */
  readonly reel_efecto?: EfectoTexto | "ninguno";
  readonly reel_efecto_en?: readonly ("titulo" | "cifra" | "cierre")[];
  /** RM1-d4: el lienzo dibuja su QR (campo calculado). */
  readonly enlace?: string;
  /** E4-2: la firma de la persona en la imagen (`lienzo/firma.ts`); `logo` es una imagen del run. */
  readonly marca?: FirmaMarca;
  readonly idioma_salida: Idioma;
  readonly num_slides: number;
  readonly verificacion: "verificada" | "sin_fuente_verificada";
  readonly fuente: {
    readonly tipo: "documento" | "url" | "tema";
    readonly atribucion: string;
    readonly licencia: string;
  };
}
export interface PayloadFuenteIndexada {
  readonly num_fragmentos: number;
  readonly num_caracteres: number;
  readonly sha256: string;
}
export interface PayloadBriefEmitido {
  readonly angulo: string;
  readonly tono: string;
  readonly num_slides: number;
  readonly tipo_mensaje: TipoMensaje;
  readonly roles: readonly RolSlide[];
}
/** Slides especiales (contracts/common.schema.json, molde_id). */
export type Molde = "dato" | "comparacion" | "lista" | "carta";
export interface MoldeDeSlide {
  readonly slide: number;
  readonly molde: Molde;
}
/** Efectos de texto de las letras grandes (efecto_id). */
export type EfectoTexto = "marcador" | "bloque3d" | "corte" | "trama" | "holografico" | "globo" | "aurora" | "neon" | "purpurina" | "galaxia" | "lava" | "liquido" | "inflado" | "peluche" | "gelatina" | "eclipse";
/** Tamaño de letra del carrusel (tamano_letra). */
export type TamanoLetra = "pequena" | "mediana" | "grande";
export interface PayloadPlantillaElegida {
  /** Slides que usan un molde en este run; ausente si van todos como siempre. */
  readonly moldes?: readonly MoldeDeSlide[];
  /** Efecto de texto de la portada y el dato gigante; ausente si va sin efecto. */
  readonly efecto?: EfectoTexto;
  /** Solo false: la persona pidió el carrusel sin Kira. Ausente: con Kira. */
  readonly mascota?: false;
  /** Solo si la persona no dejó la mediana. */
  readonly tamano_letra?: Exclude<TamanoLetra, "mediana">;
  readonly plantilla_id: string;
  /** Composición (siluetas y adornos), si la plantilla declara composiciones. */
  readonly composicion?: string;
  /** Variante de color, si la plantilla declara variantes. */
  readonly variante?: { readonly id: string; readonly reemplazos: Readonly<Record<string, string>> };
  readonly modo: Modo;
  readonly motivo: string;
  readonly confianza: number;
}
export interface PayloadTextoCampo {
  // Sirve para texto_propuesto y escribir_texto (misma forma).
  readonly campo: string;
  readonly texto: string;
  /** Escalera, tanda 2: solo en un texto_propuesto que corrige un hallazgo, cómo se arregló el slide. */
  readonly arreglo?: Arreglo;
}
export type Arreglo = "agente" | "agente_estricto" | "quito_frase" | "frase_fuente" | "frase_traducida";
export interface PayloadColocarFondo {
  readonly fondo: Fondo;
  // F5b: el slide quedó sin foto y la ficha trae cómo reacomodar el texto («sin_foto»).
  readonly disposicion?: DisposicionSlide;
}
// Imagen en un campo de imagen de la plantilla (no el fondo del slide). La sirve el backend por `referencia`.
export interface PayloadColocarImagen {
  readonly campo: string;
  readonly referencia: string;
  readonly licencia: string;
  readonly texto_alternativo: string;
  // F3: otra disposición del slide (foto más alta, texto más corto); sin ella, la base de la plantilla.
  readonly disposicion?: DisposicionSlide;
}
export interface DisposicionSlide {
  readonly id: string;
  readonly elementos: readonly { readonly campo: string; readonly y: number; readonly alto: number; readonly lineas_max?: number }[];
}
export type ImagenColocada = Omit<PayloadColocarImagen, "campo">;
export interface PayloadVerificacionFidelidad {
  readonly afirmacion_id: string;
  readonly afirmacion: string;
  readonly clasificacion: "factual" | "opinion_cta";
  readonly veredicto: Veredicto;
  readonly cita: Cita | null;
  readonly motivo: string;
  /** La cita en el idioma de salida, solo para mostrarla (la prueba es `cita`, literal). */
  readonly cita_traducida?: string;
}
export interface PayloadHallazgoAbierto {
  readonly hallazgo_id: string;
  readonly dimension: Dimension;
  readonly gravedad: Gravedad;
  readonly evidencia: string;
  readonly explicacion: string;
  readonly accion: string;
  readonly responsable: "redactor" | "director_arte" | "estratega";
}
export interface PayloadHallazgoCorregido {
  readonly hallazgo_id: string;
  readonly resultado: "corregido" | "persiste";
  readonly reevaluacion: string;
}
export interface PayloadCorregir {
  readonly motivo: string;
  readonly operacion_nueva: {
    readonly tipo: "escribir_texto";
    readonly campo: string;
    readonly texto: string;
  };
}
export interface PayloadAprobacionSolicitada {
  readonly estado_revision: EstadoRevision;
  readonly hallazgos_abiertos: number;
  readonly sello: Sello;
}
// El crítico visual eligió la foto de un slide: su página, qué ve, por qué y qué modelo (F4).
export interface PayloadCriticaVisual {
  readonly pagina: number;
  readonly descripcion: string;
  readonly motivo: string;
  readonly modelo: string;
}

// El crítico visual miró los slides armados a pedido (F4 tanda 3): sus alertas solo ponen en rojo.
export type TipoProblemaVisual = "recorte" | "texto_tapa" | "desentona" | "calidad";
// RM1-d4 · El Director creativo anotó una de sus especialidades (póster).
export type RolDirectorPoster = "mensaje" | "redaccion" | "datos" | "jerarquia" | "plataforma" | "accesibilidad";
// c5-8a · El Director del Reel anota los roles del video (mismo evento, otra lista).
export type RolDirectorReel = "retencion" | "guion" | "motion" | "ritmo" | "plataforma" | "accesibilidad";
export interface PayloadNotaDirector {
  readonly rol: RolDirectorPoster | RolDirectorReel;
  readonly nota: string;
}

export interface PayloadRevisionVisual {
  readonly modelo: string;
  readonly slides_revisados: number;
  readonly alertas: readonly { readonly slide: number; readonly tipo: TipoProblemaVisual; readonly explicacion: string }[];
}

/** Control del slide terminado: problemas que el lienzo midió en el dibujo real (2026-12-22). */
export type TipoProblemaDibujo = "texto_sobre_foto" | "texto_cortado" | "fuera_del_slide";
export interface ProblemaDibujo {
  readonly slide: number;
  readonly campo: string;
  readonly tipo: TipoProblemaDibujo;
  readonly explicacion: string;
}
export interface PayloadControlDibujo {
  readonly slides: readonly number[];
  readonly problemas: readonly ProblemaDibujo[];
}

export interface PayloadAsesoria {
  readonly modelo: string;
  readonly frases_revisadas: number;
  readonly frases_totales: number;
  readonly alertas: readonly {
    readonly slide: number;
    readonly frase: string;
    readonly explicacion: string;
    readonly sugerencia: "reescribir" | "quitar" | "rechazar";
  }[];
}
export interface PayloadAprobada {
  readonly decision: "aprobada";
  readonly comentario?: string;
  /** Solo si aprobó con el semáforo en rojo. */
  readonly excepcion?: { readonly motivo: string; readonly slides_en_rojo: readonly number[] };
}
export interface PayloadRechazada {
  readonly decision: "rechazada";
  readonly motivo: string;
  readonly responsable?: "estratega" | "redactor" | "director_arte" | "revisor";
  readonly esperado?: string;
}
export interface PayloadEditada {
  readonly campo: string;
  readonly texto_antes: string;
  readonly texto_despues: string;
}
export interface PayloadRunFinalizada {
  /** Los dos últimos salen solo de la decisión humana. */
  readonly estado_final: EstadoRevision | "rechazada" | "aprobada_sin_visto_bueno";
  readonly fact_ledger_ref: string;
  readonly sello: Sello;
}

// --- Sobre del evento (envelope.schema.json) -------------------------------
// `slide` y `causa` son opcionales en el sobre; cada tipo exige los suyos en el esquema.
interface Sobre<T extends TipoEvento, P> {
  readonly version: string;
  readonly run_id: string;
  readonly seq: number;
  readonly timestamp: string;
  readonly origen: Origen;
  readonly agente: Agente;
  readonly tipo: T;
  readonly slide?: number;
  readonly causa?: number;
  readonly payload: P;
}

// Unión discriminada por `tipo`: el compilador estrecha el payload en cada `case`.
export type Evento =
  | Sobre<"run_iniciada", PayloadRunIniciada>
  | Sobre<"fuente_indexada", PayloadFuenteIndexada>
  | Sobre<"brief_emitido", PayloadBriefEmitido>
  | Sobre<"plantilla_elegida", PayloadPlantillaElegida>
  | Sobre<"texto_propuesto", PayloadTextoCampo>
  | Sobre<"colocar_fondo", PayloadColocarFondo>
  | Sobre<"colocar_imagen", PayloadColocarImagen>
  | Sobre<"critica_visual", PayloadCriticaVisual>
  | Sobre<"escribir_texto", PayloadTextoCampo>
  | Sobre<"verificacion_fidelidad", PayloadVerificacionFidelidad>
  | Sobre<"hallazgo_abierto", PayloadHallazgoAbierto>
  | Sobre<"hallazgo_corregido", PayloadHallazgoCorregido>
  | Sobre<"corregir", PayloadCorregir>
  | Sobre<"aprobacion_solicitada", PayloadAprobacionSolicitada>
  | Sobre<"asesoria", PayloadAsesoria>
  | Sobre<"revision_visual", PayloadRevisionVisual>
  | Sobre<"control_dibujo", PayloadControlDibujo>
  | Sobre<"aprobada", PayloadAprobada>
  | Sobre<"rechazada", PayloadRechazada>
  | Sobre<"editada", PayloadEditada>
  | Sobre<"run_finalizada", PayloadRunFinalizada>
  | Sobre<"nota_director", PayloadNotaDirector>;

// --- Anomalías --------------------------------------------------------------
export type CodigoAnomalia =
  | "run_distinto"
  | "tipo_desconocido"
  | "slide_ausente"
  | "editada_texto_antes_distinto"
  | "editada_sin_cambio"
  | "sello_distinto"
  | "hallazgos_abiertos_distinto"
  | "hallazgo_corregido_sin_hallazgo"
  | "aprobada_con_bloqueante_abierto"
  | "fondo_imagen_sin_licencia";

export interface Anomalia {
  readonly seq: number; // seq del evento que la provocó
  readonly codigo: CodigoAnomalia;
  readonly detalle: string;
}

// --- Estado del reductor ----------------------------------------------------
export interface Hueco {
  readonly esperado: number;
  readonly recibido: number;
}

// Entrada del ledger por afirmacion_id: la última verificación gana, el resto es historial.
export interface EntradaLedger {
  readonly seq: number;
  readonly slide: number | null;
  readonly afirmacion: string;
  readonly clasificacion: "factual" | "opinion_cta";
  readonly veredicto: Veredicto;
  readonly cita: Cita | null;
  readonly motivo: string;
  readonly cita_traducida?: string;
}
export interface RegistroLedger {
  readonly actual: EntradaLedger;
  readonly historial: readonly EntradaLedger[]; // incluye la actual, en orden de seq
}

export interface Reevaluacion {
  readonly seq: number;
  readonly resultado: "corregido" | "persiste";
  readonly texto: string;
}
export interface Hallazgo {
  readonly hallazgo_id: string;
  readonly estado: "abierto" | "corregido";
  readonly slide: number | null;
  readonly abiertoEnSeq: number;
  readonly dimension: Dimension;
  readonly gravedad: Gravedad;
  readonly evidencia: string;
  readonly explicacion: string;
  readonly accion: string;
  readonly responsable: "redactor" | "director_arte" | "estratega";
  readonly reevaluaciones: readonly Reevaluacion[];
}

export interface Edicion {
  readonly seq: number;
  readonly slide: number | null;
  readonly campo: string;
  readonly texto_antes: string;
  readonly texto_despues: string;
}

// Mapa slide -> campo -> valor (usado por propuestas y por los textos dibujados).
export type TextosPorSlide = Readonly<
  Record<number, Readonly<Record<string, string>>>
>;

export interface Estado {
  readonly ultimoSeq: number;
  readonly hueco: Hueco | null;
  readonly runId: string | null;
  readonly origenes: readonly Origen[];
  readonly run: PayloadRunIniciada | null;
  readonly fuente: PayloadFuenteIndexada | null;
  readonly brief: PayloadBriefEmitido | null;
  readonly plantilla: PayloadPlantillaElegida | null;
  // Capa borrador (redactor): lo que se propuso pero aún no se dibuja.
  readonly propuestas: TextosPorSlide;
  // Escalera, tanda 2: cómo se arregló cada slide corregido (el último arreglo manda).
  readonly arreglos?: Readonly<Record<number, Arreglo>>;
  // Capa dibujada: lo único que pinta el lienzo.
  readonly lienzo: {
    readonly fondos: Readonly<Record<number, Fondo>>;
    readonly textos: TextosPorSlide;
    // Imágenes dibujadas: por slide y por campo de imagen de la plantilla.
    readonly imagenes: Readonly<Record<number, Readonly<Record<string, ImagenColocada>>>>;
    // F5b: disposición de los slides que quedaron sin foto (llega con su colocar_fondo). Opcional en estados viejos.
    readonly disposiciones?: Readonly<Record<number, DisposicionSlide>>;
  };
  readonly ledger: Readonly<Record<string, RegistroLedger>>;
  readonly hallazgos: Readonly<Record<string, Hallazgo>>;
  readonly revision: PayloadAprobacionSolicitada | null;
  // La decisión humana: una aprobación (con su comentario) o, si trae `rechazo`, un rechazo.
  readonly decision: {
    readonly seq: number;
    readonly comentario?: string;
    readonly excepcion?: PayloadAprobada["excepcion"];
    readonly rechazo?: PayloadRechazada & { readonly slide?: number };
  } | null;
  readonly final: PayloadRunFinalizada | null;
  // La última asesoría recibida (el asesor opina a pedido; una consulta nueva reemplaza a la anterior).
  readonly asesor: (PayloadAsesoria & { readonly seq: number }) | null;
  // F4: lo que eligió el crítico visual en cada slide. Opcional en estados viejos.
  readonly criticas?: Readonly<Record<number, PayloadCriticaVisual>>;
  // F4 tanda 3: la última revisión del carrusel armado. Opcional en estados viejos.
  readonly revisionVisual?: PayloadRevisionVisual & { readonly seq: number };
  // RM1-d4: las especialidades que el Director creativo ya anotó en el póster (un chip por rol). Opcional en estados viejos.
  readonly notasDirector?: Readonly<Partial<Record<RolDirectorPoster | RolDirectorReel, string>>>;
  readonly ediciones: readonly Edicion[];
  /** Slides con texto corregido después de aprobar (`ajustesRun.ts`; no viene de los eventos). */
  readonly corregidos?: readonly number[];
  readonly agentes: Readonly<Record<string, { readonly tipo: string; readonly seq: number }>>;
  readonly slideActivo: number;
  readonly anomalias: readonly Anomalia[];
}