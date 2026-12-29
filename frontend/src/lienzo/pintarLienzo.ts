/**
 * pintarLienzo.ts — Pinta el estado del reductor sobre el SVG de la plantilla.
 * Lee `estado.lienzo.textos`, `estado.lienzo.fondos`, `estado.lienzo.imagenes`, `estado.slideActivo` y los campos
 * calculados (sello, atribución y licencia de la fuente). Opcionalmente muestra los
 * borradores del redactor (`estado.propuestas`) en los campos que aún no tienen texto
 * dibujado, marcados con data-borrador="true". Es idempotente: se puede llamar
 * en cada cambio de estado. No recorta ni corrige texto: si no cabe en el tamaño mínimo,
 * lo marca como desborde visible.
 */
import { ajustarTexto } from "./ajusteTexto.ts";
import type { Medidor, ResultadoAjuste } from "./ajusteTexto.ts";
import { textoCampoCalculado } from "./camposCalculados.ts";
import { ponerTexto } from "./efectos.ts";
import { vestirPeluche } from "./peluche.ts";
import { crearMedidorDOM } from "./medidorDOM.ts";
import { firmar } from "./firma.ts";
import { pintarReloj } from "./moldes.ts";
import { pintarQr } from "./qr.ts";
import { aplicarTamanoLetra } from "./tamanoLetra.ts";
import type { Estado, ImagenColocada } from "../timeline/types.ts";

// Crea el medidor de un campo; en pruebas se inyecta uno falso.
export type FabricaMedidor = (div: HTMLElement) => Medidor;

// Opciones de pintado.
export interface OpcionesPintado {
  // Si es true, los campos sin texto dibujado muestran el borrador del redactor.
  readonly borradores?: boolean;
  // false: no dibuja las hebras del Peluche (queda el filtro de respaldo).
  readonly hebras?: boolean;
}

// Resultado por campo; `resultado` es null si no se ajustó (sin texto o slide inactivo).
export interface CampoPintado {
  readonly slide: number;
  readonly campo: string;
  readonly resultado: ResultadoAjuste | null;
}

// Color del marcador de desborde.
export const COLOR_DESBORDE = "#EF4444";

// Quita las llaves dobles: "{{titulo}}" -> "titulo".
export function nombreDeCampo(atributo: string): string {
  return atributo.replace(/^\{\{/, "").replace(/\}\}$/, "");
}

// Lee un atributo numérico; NaN si falta (Number(null) daría 0 y se confundiría con un valor real).
function numeroDeAtributo(el: Element, nombre: string): number {
  const valor = el.getAttribute(nombre);
  // Atributo ausente: NaN para que el llamador lo detecte.
  if (valor === null) return Number.NaN;
  return Number(valor);
}

// Quita el marcador de desborde y el estado de un div.
function limpiarMarcador(div: HTMLElement): void {
  div.style.outline = "";
  div.style.outlineOffset = "";
  delete div.dataset.estado;
}

// Marca o desmarca un div como borrador (el estilo atenuado vive en style.css).
function marcarBorrador(div: HTMLElement, esBorrador: boolean): void {
  if (esBorrador) {
    div.dataset.borrador = "true";
  } else {
    delete div.dataset.borrador;
  }
}

/**
 * Pinta el fondo: el SVG tiene un solo <rect id="fondo">, así que se usa el fondo del
 * slide activo. Un fondo de tipo imagen se ignora en el MVP (queda el color de la plantilla).
 */
function pintarFondo(raiz: ParentNode, estado: Estado): void {
  const rect = raiz.querySelector("#fondo");
  // Plantilla sin <rect id="fondo">: nada que pintar.
  if (!rect) return;

  // Se guarda el color original la primera vez, para poder restaurarlo.
  if (rect.getAttribute("data-fondo-base") === null) {
    rect.setAttribute("data-fondo-base", rect.getAttribute("fill") ?? "");
  }
  const base = rect.getAttribute("data-fondo-base") ?? "";

  const fondo = estado.lienzo.fondos[estado.slideActivo];
  const color = fondo !== undefined && fondo.tipo === "color" ? fondo.valor : base;

  // Sin color que aplicar (ni propio ni de la plantilla), no se toca el atributo.
  if (color === "") return;
  rect.setAttribute("fill", color);
}

// Espacio por defecto entre un texto y el que lo sigue, en unidades del SVG.
const SEPARACION_POR_DEFECTO = 32;

/**
 * Tipografía: un campo con `data-sigue="titulo"` sube hasta quedar justo debajo de las líneas que de verdad ocupa
 * ese campo, para que con títulos cortos no quede un hueco. Solo SUBE desde su posición en la plantilla, así que
 * nunca puede pisar lo que hay debajo. Sin el atributo (la plantilla no lo pide) o sin medida del otro campo, el
 * campo vuelve a su sitio.
 */
export function acercarTextos(slide: ParentNode, resultados: readonly CampoPintado[], numero: number): void {
  for (const seguidor of Array.from(slide.querySelectorAll<SVGElement>("[data-sigue]"))) {
    if (seguidor.getAttribute("data-y-base") === null) seguidor.setAttribute("data-y-base", seguidor.getAttribute("y") ?? "");
    const yBase = numeroDeAtributo(seguidor, "data-y-base");
    const nombre = seguidor.getAttribute("data-sigue") ?? "";
    const guia = slide.querySelector<SVGElement>(`[data-campo="{{${nombre}}}"]`);
    const medida = resultados.find((r) => r.slide === numero && r.campo === nombre)?.resultado;
    const separacion = seguidor.hasAttribute("data-separacion") ? numeroDeAtributo(seguidor, "data-separacion") : SEPARACION_POR_DEFECTO;
    const yNueva = guia && medida ? numeroDeAtributo(guia, "y") + medida.lineas * medida.lineHeightPx + separacion : Number.NaN;
    if (Number.isFinite(yBase)) seguidor.setAttribute("y", String(Number.isFinite(yNueva) ? Math.min(yBase, yNueva) : yBase));
  }
}

/** Guarda una vez el valor original de un atributo (para volver a la disposición base) y lo devuelve. */
function original(el: Element, atributo: string): number {
  const clave = `data-base-${atributo}`;
  if (!el.hasAttribute(clave)) el.setAttribute(clave, el.getAttribute(atributo) ?? "");
  return Number(el.getAttribute(clave));
}

/** Pone y/alto en un elemento SVG (foreignObject, rect o image), partiendo siempre de su valor original. */
function moverA(el: Element, y: number, alto: number): void {
  original(el, "y");
  original(el, "height");
  el.setAttribute("y", String(y));
  el.setAttribute("height", String(alto));
}

// Hasta dónde puede subir un título con efecto cuando la foto le deja menos lugar.
const TOPE_TITULO_EFECTO = 150;
// Aire mínimo entre el título que crece y lo que tiene arriba en la disposición (la foto, casi siempre).
const AIRE_SOBRE_TITULO = 16;

/** Borde de abajo más bajo de los elementos de la disposición que están ENTERAMENTE por encima de `y`. */
function techoSobre(y: number, elementos: Iterable<{ y: number; alto: number }>): number {
  let techo = TOPE_TITULO_EFECTO;
  for (const otro of elementos) if (otro.y + otro.alto <= y) techo = Math.max(techo, otro.y + otro.alto + AIRE_SOBRE_TITULO);
  return techo;
}

/**
 * Un título con efecto usa letra más grande que la caja de la disposición: conserva su borde de abajo (el que lo separa
 * del subtítulo) y crece hacia arriba. Si aun así no le alcanza, la letra se achica en proporción (`data-factor`).
 * Nunca sube por encima de lo que la disposición puso arriba (2026-12-22, run_55b92078: crecía hasta su alto de
 * plantilla y quedaba debajo de la foto, con la mitad de las letras tapadas).
 * Sin efecto la caja queda como la pide la disposición, pero la letra también se achica si sus líneas no entran de alto
 * (2026-12-25: en los diseños de letra grande el gancho con foto perdía la segunda línea).
 */
export function ajustarADisposicion<T extends { y: number; alto: number; lineas_max?: number }>(
  campoEl: SVGElement, e: T | undefined, alto0: number, otros: Iterable<{ y: number; alto: number }> = [], lineaComun?: number,
): T | undefined {
  const div = campoEl.querySelector<HTMLElement>("div");
  if (!div) return e;
  delete div.dataset.factor;
  if (lineaComun) {
    div.classList.remove("desde-abajo");
    div.style.removeProperty("align-content");
  }
  if (!e) return e;
  const abajo = e.y + e.alto;
  if (lineaComun) return conLetraComun(campoEl, div, e, abajo - techoSobre(e.y, otros), lineaComun);
  const alto = campoEl.hasAttribute("data-efecto-activo")
    ? Math.max(e.alto, Math.min(alto0, abajo - techoSobre(e.y, otros)))
    : e.alto;
  const linea = parseFloat(div.dataset.baseLh ?? div.style.lineHeight);
  const lineas = e.lineas_max ?? original(campoEl, "data-lineas-max");
  if (linea * lineas > alto) div.dataset.factor = String(alto / (linea * lineas));
  return { ...e, y: abajo - alto, alto };
}

// Con lugar de sobra arriba, un título interior usa hasta tres líneas antes que achicar la letra.
const LINEAS_TITULO_INTERIOR = 3;
const AIRE_BAJO_TITULO = 14;

/**
 * Los títulos de los slides interiores usan todos la misma letra, la más grande de la plantilla (2026-12-25, run_a2ac4d31: cada uno se
 * achicaba solo para entrar en su caja baja y quedaban de 81, 69 y 64 px, con el lugar de arriba vacío). La caja conserva
 * su borde de abajo y crece hacia arriba hasta `disponible`; el texto se apoya abajo, junto a lo que lo sigue.
 */
function conLetraComun<T extends { y: number; alto: number; lineas_max?: number }>(
  campoEl: SVGElement, div: HTMLElement, e: T, disponible: number, lineaComun: number,
): T {
  const propia = parseFloat(div.dataset.baseLh ?? div.style.lineHeight);
  const lineas = disponible >= lineaComun * LINEAS_TITULO_INTERIOR
    ? LINEAS_TITULO_INTERIOR
    : e.lineas_max ?? original(campoEl, "data-lineas-max");
  const alto = Math.max(e.alto, Math.min(disponible, lineaComun * lineas));
  const linea = Math.min(lineaComun, alto / lineas);
  if (propia > 0 && linea !== propia) div.dataset.factor = String(linea / propia);
  div.classList.add("desde-abajo");
  div.style.setProperty("align-content", "end");
  // Si sobra lugar arriba, un poco de aire con la caja que lo sigue.
  const aire = Math.max(0, Math.min(AIRE_BAJO_TITULO, disponible - alto));
  return { ...e, y: e.y + e.alto - alto - aire, alto, lineas_max: lineas };
}

/** La interlínea más grande de los títulos interiores (2 a 5), que usan todos; fuera de ellos o en un molde, ninguna. */
function lineaDeTitulos(raiz: ParentNode, campoEl: Element, numero: number): number | undefined {
  const enMolde = (el: Element) => el.closest("[data-molde-activo], .molde") !== null;
  if (numero < 2 || numero > 5 || enMolde(campoEl)) return undefined;
  const lineas = [2, 3, 4, 5].flatMap((n) => {
    const caja = raiz.querySelector(`#slide-${n} [data-campo="{{titulo}}"]`);
    const div = caja && !enMolde(caja) ? caja.querySelector<HTMLElement>("div") : null;
    const linea = parseFloat(div?.dataset.baseLh ?? div?.style.lineHeight ?? "");
    return linea > 0 ? [linea] : [];
  });
  return lineas.length > 0 ? Math.max(...lineas) : undefined;
}

// Aire entre una figura y el título (el Peluche sobresale unos px de su caja), y hasta dónde puede subir la figura.
const AIRE_ADORNO = 30;
const TOPE_ADORNO = 40;

/**
 * Las figuras de arriba del título (`data-adorno="titulo"`: la placa del número, la flecha, las estrellas) no pueden
 * tocar las letras (2026-12-25, run_2f3d7730: con foto el título sube a y=200 y caía encima del «02»). Si no entran
 * enteras arriba del título, suben hasta el tope y se achican desde `data-x`. Con el título en su lugar, no cambian.
 */
export function acomodarAdornos(slide: ParentNode): void {
  for (const adorno of Array.from(slide.querySelectorAll<SVGElement>("[data-adorno]"))) {
    const guia = slide.querySelector<SVGElement>(`foreignObject[data-campo="{{${adorno.getAttribute("data-adorno")}}}"]`);
    const [arriba, abajo, x] = ["data-arriba", "data-abajo", "data-x"].map((a) => numeroDeAtributo(adorno, a)) as [number, number, number];
    const limite = guia ? numeroDeAtributo(guia, "y") - AIRE_ADORNO : Number.NaN;
    if (![arriba, abajo, x, limite].every(Number.isFinite) || abajo <= limite) {
      adorno.removeAttribute("transform");
      continue;
    }
    const alto = abajo - arriba;
    const escala = Math.max(0, Math.min(1, (limite - TOPE_ADORNO) / alto));
    const y = limite - alto * escala;
    adorno.setAttribute("transform", `translate(${(x * (1 - escala)).toFixed(1)} ${(y - arriba * escala).toFixed(1)}) scale(${escala.toFixed(3)})`);
  }
}

/**
 * F3 · Aplica la disposición del slide (la que eligió el backend según la foto) o vuelve a la base de la plantilla.
 * Mueve los textos (y su alto y su tope de líneas), el hueco de la foto con su recorte, y las formas ancladas a un
 * campo (`data-ancla`, como la barra del cuerpo o la caja del CTA), que conservan su distancia al campo.
 * Idempotente: siempre parte de los valores originales guardados en `data-base-*`.
 */
export function aplicarDisposicion(raiz: ParentNode, slide: ParentNode, numero: number, estado: Estado): void {
  const imagenes = Object.values(estado.lienzo.imagenes[numero] ?? {});
  // La de la foto manda; si el slide quedó sin foto, la «sin_foto» que llegó con su fondo (F5b).
  const disposicion = imagenes.find((i) => i.disposicion)?.disposicion ?? estado.lienzo.disposiciones?.[numero];
  const destino = new Map((disposicion?.elementos ?? []).map((e) => [e.campo, e]));
  const desplazamiento = new Map<string, { dy: number; dh: number }>();

  for (const campoEl of Array.from(slide.querySelectorAll<SVGElement>("[data-campo]"))) {
    const nombre = nombreDeCampo(campoEl.getAttribute("data-campo") ?? "");
    const div = campoEl.querySelector<HTMLElement>("div");
    // El elemento que tiene la geometría: el foreignObject del texto, o el rect y la imagen del hueco de foto.
    const formas = div ? [campoEl] : Array.from(campoEl.querySelectorAll<SVGElement>("rect, image"));
    const principal = formas[0];
    if (!principal?.hasAttribute("y")) continue;
    const y0 = original(principal, "y");
    const h0 = original(principal, "height");
    const e = ajustarADisposicion(campoEl, destino.get(nombre), h0, [...destino.values()].filter((o) => o.campo !== nombre),
      nombre === "titulo" ? lineaDeTitulos(raiz, campoEl, numero) : undefined);
    const y = e?.y ?? y0;
    const alto = e?.alto ?? h0;
    desplazamiento.set(nombre, { dy: y - y0, dh: alto - h0 });
    for (const forma of formas) moverA(forma, y, alto);
    if (div) {
      const lineas0 = original(campoEl, "data-lineas-max");
      campoEl.setAttribute("data-lineas-max", String(e?.lineas_max ?? lineas0));
      div.style.height = `${alto}px`;
    } else {
      // El recorte redondeado de la foto vive en <defs>: se mueve con el hueco.
      const id = /url\(#([^)]+)\)/.exec(campoEl.querySelector("[clip-path]")?.getAttribute("clip-path") ?? "")?.[1];
      const recorte = id ? raiz.querySelector(`[id="${id}"] rect`) : null;
      if (recorte) moverA(recorte, y, alto);
    }
  }

  acomodarAdornos(slide);

  for (const ancla of Array.from(slide.querySelectorAll<SVGElement>("[data-ancla]"))) {
    const d = desplazamiento.get(nombreDeCampo(ancla.getAttribute("data-ancla") ?? ""));
    if (!d) continue;
    ancla.setAttribute("y", String(original(ancla, "y") + d.dy));
    ancla.setAttribute("height", String(original(ancla, "height") + d.dh));
  }
}

/**
 * Pinta (o limpia) la imagen de un campo de imagen de la plantilla. La URL la sirve el backend por run y referencia.
 * Es idempotente: solo toca el <image> cuando cambia la referencia. Mientras carga queda transparente y, al cargar,
 * entra con un fundido (CSS) y oculta el borde punteado del hueco; si falla, el hueco punteado queda a la vista.
 */
/**
 * Geométrica: alrededor del hueco de una foto hay una silueta. Con foto se ve el halo difuminado (`.zona-foto`), que la
 * enmarca; sin foto, ese halo solo era una mancha borrosa, así que se muestra la misma silueta NÍTIDA
 * (`.zona-foto-vacia`). Las plantillas sin `.zona-foto-vacia` no cambian.
 */
export function alternarZonaFoto(campoEl: Element, conFoto: boolean): void {
  const nombre = nombreDeCampo(campoEl.getAttribute("data-campo") ?? "");
  const slide = campoEl.closest(".slide") ?? campoEl.parentElement;
  const vacia = slide?.querySelector<SVGElement>(`.zona-foto-vacia[data-foto="${nombre}"]`);
  if (!slide || !vacia) return;
  const halo = slide.querySelector<SVGElement>(`.zona-foto[data-foto="${nombre}"]`);
  if (halo) halo.style.display = conFoto ? "" : "none";
  vacia.style.display = conFoto ? "none" : "";
}

function pintarImagen(campoEl: SVGElement, imagen: ImagenColocada | undefined, runId: string | null, opcional: boolean): void {
  const img = campoEl.querySelector("image");
  // Contorno del hueco: una forma marcada con .hueco-forma (píldora, arco, círculo) o, si no, un rectángulo.
  const hueco = campoEl.querySelector<SVGElement>(".hueco-forma, rect");
  if (!img) {
    // Sin <image> no hay dónde dibujar: se oculta si es opcional (como antes de que hubiera imágenes).
    if (opcional) campoEl.style.display = "none";
    return;
  }
  // Sin imagen dibujada (o sin run al que pedírsela): el campo opcional se oculta y se olvida lo anterior.
  if (imagen === undefined || runId === null) {
    img.removeAttribute("data-ref");
    img.removeAttribute("data-cargada");
    img.removeAttribute("data-error");
    img.removeAttribute("href");
    if (hueco) hueco.style.display = "";
    campoEl.style.display = opcional ? "none" : "";
    alternarZonaFoto(campoEl, false);
    return;
  }
  const url = `/api/runs/${encodeURIComponent(runId)}/imagenes/${encodeURIComponent(imagen.referencia)}`;
  campoEl.style.display = "";
  alternarZonaFoto(campoEl, true);
  campoEl.setAttribute("data-licencia", imagen.licencia);
  const titulo = campoEl.querySelector("title");
  if (titulo) titulo.textContent = imagen.texto_alternativo;
  img.setAttribute("aria-label", imagen.texto_alternativo);
  // La misma imagen ya está pedida: no se vuelve a asignar (reiniciaría la carga y el fundido).
  if (img.getAttribute("data-ref") === url) return;
  img.setAttribute("data-ref", url);
  img.removeAttribute("data-cargada");
  img.removeAttribute("data-error");
  if (hueco) hueco.style.display = "";
  img.addEventListener("load", () => {
    if (img.getAttribute("data-ref") !== url) return; // llegó tarde: ya hay otra imagen
    img.setAttribute("data-cargada", "true");
    if (hueco) hueco.style.display = "none";
  }, { once: true });
  img.addEventListener("error", () => {
    if (img.getAttribute("data-ref") === url) img.setAttribute("data-error", "true");
  }, { once: true });
  img.setAttribute("href", url);
}

/**
 * Pinta todos los slides: marca el activo, escribe los textos y ajusta el tamaño
 * de los campos del slide activo. Devuelve el resultado por campo.
 */
export function pintarLienzo(
  raiz: ParentNode,
  estado: Estado,
  fabrica: FabricaMedidor = crearMedidorDOM,
  opciones: OpcionesPintado = {},
): CampoPintado[] {
  const resultados: CampoPintado[] = [];

  pintarFondo(raiz, estado);

  // Un ciclo por slide del SVG.
  for (const slide of Array.from(raiz.querySelectorAll<SVGElement>("g.slide"))) {
    const numero = Number(slide.id.replace("slide-", ""));
    // Un id que no sea "slide-N" no es un slide de la plantilla.
    if (!Number.isFinite(numero)) continue;

    // Solo el slide activo lleva la clase "activo".
    const activo = numero === estado.slideActivo;
    slide.classList.toggle("activo", activo);
    aplicarDisposicion(raiz, slide, numero, estado);
    if (activo) firmar(raiz, slide, estado); // antes de los textos: en el póster les deja menos ancho

    // Un ciclo por campo del slide (textos con div e imagen opcional sin div).
    for (const campoEl of Array.from(slide.querySelectorAll<SVGElement>("[data-campo]"))) {
      const nombre = nombreDeCampo(campoEl.getAttribute("data-campo") ?? "");
      const opcional = campoEl.getAttribute("data-opcional") === "true";
      const div = campoEl.querySelector<HTMLElement>("div");

      // El hueco del QR lo dibuja el código desde el enlace de la corrida (PO1-c2).
      if (campoEl.classList.contains("hueco-qr")) {
        pintarQr(campoEl, estado.run?.enlace, opcional);
        continue;
      }

      // Sin div no es un campo de texto sino un campo de imagen: se dibuja la imagen del evento colocar_imagen.
      if (!div) {
        pintarImagen(campoEl, estado.lienzo.imagenes[numero]?.[nombre], estado.runId, opcional);
        continue;
      }

      // Se guarda el tamaño base la primera vez, para reajustar siempre desde él.
      if (div.dataset.baseFuente === undefined) {
        div.dataset.baseFuente = String(parseFloat(div.style.fontSize));
        div.dataset.baseLh = String(parseFloat(div.style.lineHeight));
      }
      const factor = Number(div.dataset.factor ?? 1);
      const fuenteBase = Math.floor(Number(div.dataset.baseFuente) * factor);
      const lineHeightBase = Math.floor(Number(div.dataset.baseLh) * factor);

      // Un evento de texto tiene prioridad; si no hay, se usa el campo calculado por código.
      const dibujado = estado.lienzo.textos[numero]?.[nombre] ?? textoCampoCalculado(estado, nombre);
      // Sin texto dibujado, y si se pidió, se muestra el borrador del redactor.
      const borrador =
        opciones.borradores === true && dibujado === undefined
          ? estado.propuestas[numero]?.[nombre]
          : undefined;
      const texto = dibujado ?? borrador;
      marcarBorrador(div, dibujado === undefined && borrador !== undefined);

      // Campo sin texto: se limpia; si es opcional se oculta del todo.
      if (texto === undefined) {
        div.textContent = "";
        div.dataset.texto = "";
        div.style.fontSize = `${fuenteBase}px`;
        div.style.lineHeight = `${lineHeightBase}px`;
        limpiarMarcador(div);
        campoEl.style.display = opcional ? "none" : "";
        resultados.push({ slide: numero, campo: nombre, resultado: null });
        continue;
      }

      // Hay texto: el campo se muestra.
      campoEl.style.display = "";

      // Slide inactivo: se escribe el texto sin ajustar (puede estar en display:none y no medir).
      if (!activo) {
        ponerTexto(div, texto);
        div.dataset.texto = texto;
        limpiarMarcador(div);
        resultados.push({ slide: numero, campo: nombre, resultado: null });
        continue;
      }

      const fuenteMin = numeroDeAtributo(campoEl, "data-fuente-min");
      const lineasMax = numeroDeAtributo(campoEl, "data-lineas-max");

      // Datos incompletos en el SVG: se escribe el texto con el tamaño base y no se ajusta.
      if (![fuenteBase, lineHeightBase, fuenteMin, lineasMax].every(Number.isFinite)) {
        ponerTexto(div, texto);
        div.dataset.texto = texto;
        limpiarMarcador(div);
        resultados.push({ slide: numero, campo: nombre, resultado: null });
        continue;
      }

      // Ajuste puro con el medidor del campo.
      const resultado = ajustarTexto(
        // `data-paso`: una cifra de 900 px bajando de a 2 px mediría cientos de veces.
        { texto, fuenteBase, lineHeightBase, fuenteMin: Math.min(fuenteMin, fuenteBase), lineasMax,
          paso: numeroDeAtributo(campoEl, "data-paso") },
        fabrica(div),
      );

      // Se aplica el resultado de forma explícita (no se depende del último estado del medidor).
      ponerTexto(div, texto);
      div.dataset.texto = texto;
      div.style.fontSize = `${resultado.fuentePx}px`;
      div.style.lineHeight = `${resultado.lineHeightPx}px`;
      div.dataset.estado = resultado.estado;

      // Desborde: marcador visible; nunca se recorta ni se corrige el texto.
      if (resultado.estado === "desborda") {
        div.style.outline = `4px dashed ${COLOR_DESBORDE}`;
        div.style.outlineOffset = "4px";
      } else {
        div.style.outline = "";
        div.style.outlineOffset = "";
      }

      resultados.push({ slide: numero, campo: nombre, resultado });
    }
    // Solo el slide activo tiene medidas; los demás se acomodan cuando se muestran.
    if (activo) acercarTextos(slide, resultados, numero);
    pintarReloj(slide);
    mostrarAcompanantes(slide);
  }

  // Al final, con todos los slides ya escritos y ubicados: el título grande mira a los otros para usar su misma medida.
  const visible = raiz.querySelector<SVGElement>("g.slide.activo");
  if (visible) {
    aplicarTamanoLetra(raiz, visible, Number(visible.id.replace("slide-", "")), estado.plantilla?.tamano_letra, fabrica);
    // El Peluche con hebras se dibuja con el texto ya en su tamaño y lugar finales (docs/efectos-texto).
    if (opciones.hebras !== false) vestirPeluche(visible);
  }

  return resultados;
}

/**
 * PO1-d · Un adorno con `data-acompana="oferta"` (la cinta de la oferta, la viñeta de la fecha) se ve solo si ese
 * campo tiene texto: un dato opcional que la fuente no trae no deja una forma vacía en el póster.
 */
function mostrarAcompanantes(slide: SVGElement): void {
  for (const adorno of Array.from(slide.querySelectorAll<SVGElement>("[data-acompana]"))) {
    const campo = slide.querySelector<SVGElement>(`[data-campo="{{${adorno.getAttribute("data-acompana")}}}"]`);
    const texto = campo?.querySelector<HTMLElement>("div")?.dataset.texto ?? "";
    adorno.style.display = texto !== "" ? "" : "none";
  }
  // Un eco (`data-eco="titulo"`: la palabra fantasma del fondo) repite el texto de ese campo, sin ajuste ni
  // verificación propia: es decoración del mismo texto ya verificado.
  for (const eco of Array.from(slide.querySelectorAll<SVGElement>("[data-eco]"))) {
    const campo = slide.querySelector<SVGElement>(`[data-campo="{{${eco.getAttribute("data-eco")}}}"]`);
    const div = eco.querySelector<HTMLElement>("div");
    if (div) div.textContent = campo?.querySelector<HTMLElement>("div")?.dataset.texto ?? "";
  }
}