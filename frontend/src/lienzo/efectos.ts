/**
 * efectos.ts — Efectos de texto de las letras grandes (portada, títulos y dato gigante): marcador, bloque 3D, corte,
 * trama, neón, los materiales (holográfico, globo, aurora), las texturas (purpurina, galaxia, lava, líquido) los
 * de volumen 3D (inflado, peluche, gelatina) y eclipse. El
 * efecto elegido vale para TODOS los títulos del carrusel: un solo estilo de letra en toda la pieza.
 *
 * El SVG de la plantilla marca qué cajas los aceptan (`data-efecto-texto`), cómo cambia la caja cuando hay efecto
 * (`data-efecto-caja="y:276;alto:336;fuente:124;linea:112;min:76"`) y con qué colores (`--ef-*` en su style, en hex:
 * así cada paleta los tiñe). Acá se aplican antes de dibujar. Todo es CSS sobre el texto ya verificado: el efecto
 * nunca escribe ni cambia una palabra. Las capas extra repiten `data-texto`, que ya mantienen pintarLienzo y la
 * escritura en vivo.
 */
import type { EfectoTexto } from "../timeline/types.ts";

/** `box` y sombras en `em`: el efecto escala con la letra cuando el texto se achica para entrar. */
const pila = (capas: number, paso: number) =>
  Array.from({ length: capas }, (_, i) => `${((i + 1) * paso).toFixed(4)}em ${((i + 1) * paso).toFixed(4)}em 0 var(--ef-sombra)`).join(",");

/**
 * Materiales (al estilo de los efectos de texto de Adobe), en tres capas del mismo texto: ::before es el borde oscuro
 * con su sombra, la letra misma es el cuerpo engordado y ::after (encima) lleva el material, un degradado recortado
 * al texto. El fondo de un elemento se pinta debajo de sus capas con z-index negativo: por eso el material va en
 * ::after y no en el fondo de la letra. El degradado se repite por renglón (`1lh`) para que cada línea tenga su
 * brillo. El borde es oscuro fijo: se lee sobre fondo claro u oscuro.
 */
const MATERIAL = "-webkit-text-stroke:0;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;";
const CUERPO = (color: string, grosor: string) => `text-shadow:none;-webkit-text-fill-color:${color};-webkit-text-stroke:${grosor} ${color};`;
const BORDE = (color: string, grosor: string, baja: string) =>
  `z-index:-1;-webkit-text-fill-color:${color};-webkit-text-stroke:${grosor} ${color};transform:translateY(${baja});`;
const BRILLO = "linear-gradient(180deg,transparent 0 14%,rgb(255 255 255/.7) 20% 24%,transparent 32%) 0 0/100% 1lh";
/** Textura de ruido (feTurbulence) como imagen SVG en línea, en mosaico sin costuras: el grano de los efectos tipo Adobe. */
const textura = (lado: number, filtro: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${lado}' height='${lado}'><filter id='f' x='0' y='0' width='100%' height='100%'>${filtro}</filter><rect width='100%' height='100%' filter='url(#f)'/></svg>`,
  )}") 0 0/${lado}px ${lado}px`;
const RUIDO = (frecuencia: number, octavas: number, semilla: number, tipo = "fractalNoise") =>
  `<feTurbulence type='${tipo}' baseFrequency='${frecuencia}' numOctaves='${octavas}' seed='${semilla}' stitchTiles='stitch'/>`;
/** Puntos blancos donde el ruido pasa un umbral: brillos de purpurina o estrellas. */
const DESTELLOS = (lado: number, frecuencia: number, umbral: number, semilla: number) =>
  textura(lado, `${RUIDO(frecuencia, 2, semilla)}<feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 14 ${-umbral * 14}'/>`);
const TEXTURAS = `
.plantilla-svg .efecto-purpurina { ${CUERPO("#F3E8FF", ".04em")} }
.plantilla-svg .efecto-purpurina::after { background:${DESTELLOS(90, 0.9, 0.62, 3)}, ${DESTELLOS(140, 0.55, 0.66, 8)},
    ${textura(160, `${RUIDO(0.7, 2, 5)}<feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.6 -.55'/>`)},
    linear-gradient(112deg,#FF4FC3 0%,#B57BFF 30%,#5FE3FF 55%,#FFE16B 78%,#FF6AD5 100%); ${MATERIAL} }
.plantilla-svg .efecto-purpurina::before { ${BORDE("#1B1035", ".11em", ".03em")} filter:drop-shadow(0 0 .14em rgb(255 79 195/.7)); }
.plantilla-svg .efecto-galaxia { ${CUERPO("#C4B5FD", ".04em")} }
.plantilla-svg .efecto-galaxia::after { background:${DESTELLOS(120, 0.85, 0.7, 11)},
    ${textura(320, `${RUIDO(0.012, 4, 2)}<feColorMatrix values='1.9 0 0 0 -.45 0 .5 0 0 -.1 0 0 2.2 0 -.35 0 0 0 0 1'/>`)},
    linear-gradient(180deg,#2A0B5E,#120835 55%,#06263F); ${MATERIAL} }
.plantilla-svg .efecto-galaxia::before { ${BORDE("#F5EEFF", ".07em", "0")} filter:drop-shadow(0 0 .1em #A855F7) drop-shadow(0 0 .25em rgb(34 211 238/.55)); }
.plantilla-svg .efecto-lava { ${CUERPO("#FF5A1F", ".04em")} }
.plantilla-svg .efecto-lava::after { background:${textura(260, `${RUIDO(0.028, 3, 7)}<feColorMatrix values='1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 1'/>` +
    "<feComponentTransfer><feFuncR type='table' tableValues='.25 .85 1 1 1'/><feFuncG type='table' tableValues='0 .05 .35 .75 1'/>" +
    "<feFuncB type='table' tableValues='0 0 0 .1 .7'/></feComponentTransfer>")}; ${MATERIAL} }
.plantilla-svg .efecto-lava::before { ${BORDE("#1A0500", ".11em", ".035em")} filter:drop-shadow(0 0 .16em rgb(255 106 0/.8)); }
.plantilla-svg .efecto-liquido { ${CUERPO("#E0F2FE", ".04em")} }
.plantilla-svg .efecto-liquido::after { background:${BRILLO},
    ${textura(300, `${RUIDO(0.018, 2, 4, "turbulence")}<feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 2.4 -.2'/><feComponentTransfer><feFuncA type='table' tableValues='0 .9 0 .9 0'/></feComponentTransfer>`)},
    linear-gradient(120deg,#FF7AD9 0%,#9D7CFF 25%,#4FE6FF 50%,#8BFFC9 70%,#FF9EE6 100%); ${MATERIAL} }
.plantilla-svg .efecto-liquido::before { ${BORDE("#141033", ".11em", ".03em")} filter:drop-shadow(0 0 .12em rgb(79 230 255/.7)); }
`;
/**
 * Volumen 3D (2026-12-22, pedido de Frank con ejemplos de Firefly: letras infladas, de peluche, de caramelo) y luz,
 * solo con la paleta de la marca. El volumen no sale de degradados: son filtros SVG de luz (`FILTROS_3D`) que se
 * agregan al SVG de la plantilla y la letra los usa con `filter:url(#…)`. El texto sigue siendo texto: el filtro solo
 * lo ilumina. La letra se engorda con un trazo del mismo color para que el relieve tenga cuerpo.
 * - Inflado: globo rosa magenta, sombreado suave y brillo especular ancho.
 * - Peluche: magenta, borde en mechones y pelusa, pelo corto y denso con mucho volumen.
 * - Gelatina: cian translúcido con un brillo chico y duro, como un caramelo de goma.
 * - Eclipse: letra violeta profunda (nunca negro plano) con borde cian y una corona magenta y violeta detrás.
 */
const VOLUMEN = (relleno: string, grosor: string, filtro: string) =>
  `text-shadow:none;letter-spacing:calc(${grosor} * .9);-webkit-text-fill-color:${relleno};-webkit-text-stroke:${grosor} ${relleno};filter:url(#fx-${filtro});`;
const LUZ_AURORA = `
.plantilla-svg .efecto-inflado { ${VOLUMEN("#FF5FC8", ".035em", "inflado")} }
.plantilla-svg .efecto-peluche { ${VOLUMEN("#F062B8", ".025em", "peluche")} }
.plantilla-svg .efecto-gelatina { ${VOLUMEN("rgb(79 230 255/.72)", ".035em", "gelatina")} }
.plantilla-svg .efecto-inflado::before, .plantilla-svg .efecto-inflado::after, .plantilla-svg .efecto-peluche::before,
.plantilla-svg .efecto-peluche::after, .plantilla-svg .efecto-gelatina::before, .plantilla-svg .efecto-gelatina::after { content:none; }
/* Letra gorda y redonda: el volumen necesita trazos anchos (con Bebas, angosta, el pelo y el brillo se comían la forma). */
.plantilla-svg .impacto.efecto-inflado, .plantilla-svg .impacto.efecto-peluche, .plantilla-svg .impacto.efecto-gelatina {
  font-family:"Fredoka", "Bebas Neue", sans-serif; font-weight:700; }
/* El pelo sobresale del borde: sin aire, cada letra invade a la vecina (pedido de Frank, 2026-12-22). */
.plantilla-svg .impacto.efecto-peluche { letter-spacing:.12em; word-spacing:.2em; }
/* Con las hebras dibujadas (peluche.ts) la letra queda debajo, transparente: se sigue pudiendo leer y copiar. */
.plantilla-svg .efecto.efecto-peluche.con-hebras { -webkit-text-fill-color:transparent; -webkit-text-stroke-color:transparent; filter:none; }
.plantilla-svg .numero.efecto-inflado { filter:url(#fx-inflado-g); }
.plantilla-svg .numero.efecto-peluche { filter:url(#fx-peluche-g); }
.plantilla-svg .numero.efecto-gelatina { filter:url(#fx-gelatina-g); }
.plantilla-svg .efecto-eclipse { ${CUERPO("#7CF7FF", ".05em")} }
.plantilla-svg .efecto-eclipse::after { background:linear-gradient(180deg,#3B1A7A 0%,#1A0B33 55%,#0F1E3D 100%) 0 0/100% 1lh; ${MATERIAL} }
.plantilla-svg .efecto-eclipse::before { z-index:-1; -webkit-text-fill-color:#FF6BD5; -webkit-text-stroke:.1em #FF6BD5;
  filter:blur(.02em) drop-shadow(0 0 .1em #FF2EA6) drop-shadow(0 0 .25em #A855F7) drop-shadow(0 0 .4em rgb(34 211 238/.6)); }
.plantilla-svg .desde-abajo.efecto-eclipse::after { background-position:0 100%; }
`;
const MATERIALES = `
.plantilla-svg .efecto-holografico { ${CUERPO("#E9DDFF", ".04em")} }
.plantilla-svg .efecto-holografico::after { background:${BRILLO},
    linear-gradient(112deg,#FF5FC8 0%,#FFC4EC 14%,#6FF3FF 28%,#A98BFF 42%,#FFF29A 56%,#5FE3FF 70%,#FF7AD6 84%,#C7B8FF 100%); ${MATERIAL} }
.plantilla-svg .efecto-holografico::before { ${BORDE("#1B1035", ".11em", ".03em")} filter:drop-shadow(0 0 .12em rgb(169 139 255/.75)); }
.plantilla-svg .efecto-globo { ${CUERPO("var(--ef-acento)", ".085em")} }
.plantilla-svg .efecto-globo::after { background:linear-gradient(180deg,transparent 0 12%,rgb(255 255 255/.92) 17% 25%,transparent 34%) 0 0/100% 1lh,
    linear-gradient(180deg,color-mix(in srgb,var(--ef-acento) 45%,#fff) 0%,var(--ef-acento) 48%,color-mix(in srgb,var(--ef-acento) 62%,#000) 100%) 0 0/100% 1lh; ${MATERIAL} }
.plantilla-svg .efecto-globo::before { ${BORDE("#120A24", ".18em", ".04em")} filter:drop-shadow(0 .06em .08em rgb(0 0 0/.4)); }
.plantilla-svg .efecto-aurora { ${CUERPO("#F5D0FE", ".04em")} }
.plantilla-svg .efecto-aurora::after { background:${BRILLO},
    linear-gradient(100deg,#FF2EA6 0%,#FF6BD5 18%,#A855F7 40%,#7C83FF 58%,#22D3EE 80%,#7CF7FF 100%); ${MATERIAL} }
.plantilla-svg .efecto-aurora::before { ${BORDE("#170B2E", ".11em", ".03em")} filter:drop-shadow(-.06em 0 .14em rgb(255 46 166/.7)) drop-shadow(.06em 0 .14em rgb(34 211 238/.7)); }
.plantilla-svg .efecto-neon { text-shadow:none; -webkit-text-fill-color:#FFFFFF; -webkit-text-stroke:.025em #FFE4FA; }
.plantilla-svg .efecto-neon::before { z-index:-1; -webkit-text-fill-color:#FF2EA6; -webkit-text-stroke:.06em #FF2EA6;
  filter:blur(.03em) drop-shadow(0 0 .08em #FF2EA6) drop-shadow(0 0 .22em #A855F7) drop-shadow(0 0 .45em rgb(34 211 238/.8)); }
.plantilla-svg .efecto-neon::after { content:none; }
.plantilla-svg .desde-abajo.efecto-globo::after { background-position:0 100%; }
.plantilla-svg .desde-abajo.efecto-holografico::after, .plantilla-svg .desde-abajo.efecto-aurora::after { background-position:0 100%,0 0; }
`;

/**
 * Tope del halo (2026-12-22, run_55b92078): los brillos se miden en `em` y en la cifra gigante (900 px) un halo de
 * .25em medía 225 px; la caja lo cortaba y quedaba un rectángulo de color detrás del número. Se topa en px: en un
 * título (~70-124 px) no cambia nada.
 */
const HALO_MAX_PX = 28;
const toparHalos = (css: string) =>
  css.replace(/drop-shadow\((\S+) (\S+) ([\d.]+)em /g, `drop-shadow($1 $2 min($3em,${HALO_MAX_PX}px) `);

/**
 * Capas del efecto (::before y ::after). Sobresalen .3em arriba y abajo con el mismo relleno, así el texto queda en el
 * mismo lugar pero el material alcanza las letras que pasan su caja (un número de 900 px con line-height menor):
 * sin esto, el relleno se cortaba plano arriba (run_4314d75a).
 */
const CAPA = "content:attr(data-texto);position:absolute;inset:-.3em 0;padding:.3em 0;background-origin:content-box;-webkit-mask-origin:content-box;mask-origin:content-box;display:block;align-content:inherit;pointer-events:none;";

export const CSS_EFECTOS = toparHalos(`
.plantilla-svg foreignObject[data-efecto-texto]:has(> .efecto) { overflow:visible; }
.plantilla-svg .efecto { overflow:visible; position:relative; isolation:isolate; color:var(--ef-tinta) !important; }
.plantilla-svg .impacto { font-family:"Bebas Neue", Impact, sans-serif; font-weight:400; text-transform:uppercase; text-wrap:balance; }
.plantilla-svg .efecto::before, .plantilla-svg .efecto::after { ${CAPA} background:none; -webkit-mask-image:none; mask-image:none; }
.plantilla-svg .efecto-marcador::before, .plantilla-svg .efecto-marcador::after, .plantilla-svg .efecto-bloque3d::before, .plantilla-svg .efecto-bloque3d::after, .plantilla-svg .efecto-trama::after { content:none; }
.plantilla-svg .marca-efecto { position:relative; display:inline-block; isolation:isolate; color:var(--ef-sobre); padding:0 .05em; margin:0 .08em; }
.plantilla-svg .marca-efecto::before { content:""; position:absolute; inset:.03em -.02em .07em; z-index:-1; background:var(--ef-acento); transform:rotate(-1.4deg);
  clip-path:polygon(1% 16%,13% 5%,34% 10%,57% 2%,80% 7%,99% 1%,97% 24%,100% 47%,98% 71%,100% 93%,78% 97%,52% 91%,29% 99%,8% 94%,0 97%,2% 66%,0 41%); }
.plantilla-svg .efecto-bloque3d { text-shadow:${pila(14, 0.0095)}; }
.plantilla-svg .numero.efecto-bloque3d { text-shadow:${pila(48, 0.0014)}; }
.plantilla-svg .efecto-corte { color:transparent !important; text-shadow:none; }
.plantilla-svg .efecto-corte::before { color:var(--ef-tinta); transform:translateX(-.03em);
  -webkit-mask-image:repeating-linear-gradient(180deg,#000 0 .5lh,transparent .5lh 1lh); mask-image:repeating-linear-gradient(180deg,#000 0 .5lh,transparent .5lh 1lh); }
.plantilla-svg .efecto-corte::after { color:var(--ef-corte); -webkit-text-fill-color:currentColor; transform:translateX(.03em);
  -webkit-mask-image:repeating-linear-gradient(180deg,transparent 0 .5lh,#000 .5lh 1lh); mask-image:repeating-linear-gradient(180deg,transparent 0 .5lh,#000 .5lh 1lh); }
.plantilla-svg .efecto-corte.desde-abajo::before { -webkit-mask-image:repeating-linear-gradient(0deg,transparent 0 .5lh,#000 .5lh 1lh); mask-image:repeating-linear-gradient(0deg,transparent 0 .5lh,#000 .5lh 1lh); }
.plantilla-svg .efecto-corte.desde-abajo::after { -webkit-mask-image:repeating-linear-gradient(0deg,#000 0 .5lh,transparent .5lh 1lh); mask-image:repeating-linear-gradient(0deg,#000 0 .5lh,transparent .5lh 1lh); }
.plantilla-svg .efecto-trama { text-shadow:none; background:radial-gradient(circle,var(--ef-sombra) 28%,transparent 31%) 0 0/.075em .075em, var(--ef-tinta);
  -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent; }
.plantilla-svg .efecto-trama::before { z-index:-1; color:var(--ef-sombra); -webkit-text-fill-color:var(--ef-sombra); transform:translate(.05em,.05em); }
.plantilla-svg .desde-abajo { align-content:end; }
${MATERIALES}
${TEXTURAS}
${LUZ_AURORA}
`);

const SOMBRA_3D = (k: number) => `<feDropShadow dx="0" dy="${6 * k}" stdDeviation="${7 * k}" flood-color="#2A0B5E" flood-opacity=".55"/>`;
const RELIEVE = (k: number, id: string, blur: number, alto: number, exponente: number, especular: number, sombreado: number) =>
  `<filter id="fx-${id}" x="-10%" y="-25%" width="120%" height="160%" color-interpolation-filters="sRGB">` +
  `<feGaussianBlur in="SourceAlpha" stdDeviation="${blur * k}" result="b"/>` +
  `<feDiffuseLighting in="b" surfaceScale="${alto * k}" diffuseConstant="1" lighting-color="#fff" result="d"><feDistantLight azimuth="235" elevation="50"/></feDiffuseLighting>` +
  `<feComposite in="SourceGraphic" in2="d" operator="arithmetic" k1="${sombreado}" k2="${1 - sombreado * 0.6}" result="c"/>` +
  `<feSpecularLighting in="b" surfaceScale="${alto * k}" specularConstant="${especular}" specularExponent="${exponente}" lighting-color="#fff" result="s"><feDistantLight azimuth="235" elevation="42"/></feSpecularLighting>` +
  `<feComposite in="s" in2="SourceAlpha" operator="in" result="si"/>` +
  `<feComposite in="c" in2="SourceAlpha" operator="in" result="ci"/>` +
  `<feComposite in="si" in2="ci" operator="arithmetic" k2="1" k3="1" result="v"/>` +
  `${SOMBRA_3D(k)}<feBlend in="v" mode="normal"/></filter>`;
/**
 * Peluche (referencia de Frank: letras «plush» gordas, pelo corto, denso y suave). El borde se mueve dos veces: un
 * ruido medio lo ondula en mechones y uno fino lo deshilacha en pelusa; un núcleo erosionado sostiene la lectura. La
 * luz de volumen marca los huecos y la cima, y la luz sobre un ruido isótropo da la textura del pelo corto.
 */
const PELUCHE = (k: number, id: string) =>
  `<filter id="fx-${id}" x="-20%" y="-35%" width="140%" height="180%" color-interpolation-filters="sRGB">` +
  `<feTurbulence type="fractalNoise" baseFrequency="${(0.22 / k).toFixed(3)}" numOctaves="2" seed="3" result="m"/>` +
  `<feDisplacementMap in="SourceGraphic" in2="m" scale="${12 * k}" xChannelSelector="R" yChannelSelector="G" result="mechones"/>` +
  `<feTurbulence type="fractalNoise" baseFrequency="${(1.7 / k).toFixed(3)}" numOctaves="2" seed="8" result="f"/>` +
  `<feDisplacementMap in="mechones" in2="f" scale="${7 * k}" xChannelSelector="R" yChannelSelector="G" result="pelusa0"/>` +
  `<feGaussianBlur in="pelusa0" stdDeviation="${0.7 * k}" result="pelusa"/>` +
  `<feMorphology in="SourceGraphic" operator="erode" radius="${2 * k}" result="nucleo"/>` +
  `<feMerge result="p"><feMergeNode in="pelusa"/><feMergeNode in="nucleo"/></feMerge>` +
  `<feGaussianBlur in="p" stdDeviation="${7 * k}" result="b"/>` +
  `<feDiffuseLighting in="b" surfaceScale="${14 * k}" diffuseConstant="1.15" lighting-color="#fff" result="vol"><feDistantLight azimuth="235" elevation="38"/></feDiffuseLighting>` +
  `<feTurbulence type="fractalNoise" baseFrequency="${(0.9 / k).toFixed(3)}" numOctaves="2" seed="5" result="pelo0"/>` +
  `<feGaussianBlur in="pelo0" stdDeviation="${0.5 * k}" result="pelo"/>` +
  `<feDiffuseLighting in="pelo" surfaceScale="${1.8 * k}" diffuseConstant="1.1" lighting-color="#fff" result="grano"><feDistantLight azimuth="235" elevation="50"/></feDiffuseLighting>` +
  `<feComposite in="vol" in2="grano" operator="arithmetic" k1="1" result="luz"/>` +
  `<feComposite in="p" in2="luz" operator="arithmetic" k1="1.2" result="pl"/>` +
  `<feSpecularLighting in="b" surfaceScale="${14 * k}" specularConstant=".4" specularExponent="10" lighting-color="#FFC4EC" result="s"><feDistantLight azimuth="235" elevation="40"/></feSpecularLighting>` +
  `<feComposite in="s" in2="p" operator="in" result="si"/>` +
  `<feComposite in="pl" in2="p" operator="in" result="pi"/>` +
  `<feComposite in="si" in2="pi" operator="arithmetic" k2="1" k3="1" result="v"/>` +
  `${SOMBRA_3D(k)}<feBlend in="v" mode="normal"/></filter>`;
/** Los filtros de los efectos con volumen, en px del título; los `-g` (x4) son para la cifra gigante. */
export const FILTROS_3D = [1, 4].map((k) => {
  const g = k === 1 ? "" : "-g";
  return RELIEVE(k, `inflado${g}`, 6, 10, 16, .95, 1.05) + PELUCHE(k, `peluche${g}`) + RELIEVE(k, `gelatina${g}`, 4, 6, 60, 2.2, 0.25);
}).join("");
export const CON_VOLUMEN = new Set<EfectoTexto>(["inflado", "peluche", "gelatina"]);

/** «y:276;alto:336» -> { y: 276, alto: 336 }. */
function leerCaja(texto: string | null): Record<string, number> {
  return Object.fromEntries(
    (texto ?? "").split(";").filter(Boolean).map((par) => {
      const [clave = "", valor = ""] = par.split(":");
      return [clave, Number(valor)];
    }),
  );
}

/** Cambia o agrega una propiedad en un atributo style (sirve igual para XHTML dentro del SVG y en las pruebas). */
function conPropiedad(style: string, propiedad: string, valor: string): string {
  const resto = style.split(";").filter((p) => p.trim() !== "" && p.split(":")[0]?.trim() !== propiedad);
  return `${[...resto, `${propiedad}:${valor}`].join(";")};`;
}

/**
 * Los títulos de los demás slides llevan el mismo efecto (pedido de Frank: todas las letras grandes con el estilo que
 * eligió). Un slide que ya tiene su letra grande con efecto (portada, cifra gigante) no suma otro: un foco por slide.
 * Los colores salen de la portada de la misma plantilla, así cada paleta los tiñe igual.
 */
function marcarTitulos(doc: Document): void {
  const colores = (doc.querySelector('[data-efecto-texto="portada"]')?.getAttribute("style") ?? "")
    .split(";").filter((p) => p.trim().startsWith("--ef-")).join(";");
  for (const grupo of Array.from(doc.querySelectorAll('[id^="slide-"], .molde'))) {
    if (grupo.querySelector("[data-efecto-texto]")) continue;
    for (const caja of Array.from(grupo.querySelectorAll('foreignObject[data-campo="{{titulo}}"]'))) {
      const div = caja.querySelector("div");
      if (!div) continue;
      caja.setAttribute("data-efecto-texto", "titulo");
      const propio = caja.getAttribute("style") ?? "";
      if (colores && !propio.includes("--ef-")) caja.setAttribute("style", propio ? `${propio};${colores}` : colores);
      // Bebas es angosta y baja: misma caja y misma interlínea, con la letra un 12 % más alta que la línea (como en
      // la portada: 124 sobre 112). Las mayúsculas no chocan y el efecto deja dibujar los acentos fuera de la caja.
      const linea = Number(/line-height:\s*([\d.]+)px/.exec(div.getAttribute("style") ?? "")?.[1]);
      if (linea) div.setAttribute("style", conPropiedad(div.getAttribute("style") ?? "", "font-size", `${Math.round(linea * 1.12)}px`));
    }
  }
}

/** Aplica el efecto del run a las cajas marcadas y a los títulos. Sin efecto, el SVG queda como la plantilla. */
export function aplicarEfecto(texto: string, efecto: EfectoTexto | undefined): string {
  if (!efecto || !texto.includes("data-efecto-texto=")) return texto;
  const doc = new DOMParser().parseFromString(texto, "image/svg+xml");
  if (doc.querySelector("parsererror")) return texto;
  for (const caja of Array.from(doc.querySelectorAll("[data-efecto-caja]"))) {
    const c = leerCaja(caja.getAttribute("data-efecto-caja"));
    const div = caja.querySelector("div");
    if (!div) continue;
    let style = div.getAttribute("style") ?? "";
    if (c.y !== undefined) caja.setAttribute("y", String(c.y));
    if (c.alto !== undefined) {
      caja.setAttribute("height", String(c.alto));
      style = conPropiedad(style, "height", `${c.alto}px`);
    }
    if (c.fuente !== undefined) style = conPropiedad(style, "font-size", `${c.fuente}px`);
    if (c.linea !== undefined) style = conPropiedad(style, "line-height", `${c.linea}px`);
    if (c.min !== undefined) caja.setAttribute("data-fuente-min", String(c.min));
    if (c.abajo) div.setAttribute("class", `${div.getAttribute("class")} desde-abajo`);
    div.setAttribute("style", style);
  }
  marcarTitulos(doc);
  for (const caja of Array.from(doc.querySelectorAll("[data-efecto-texto]"))) {
    const div = caja.querySelector("div");
    if (!div) continue;
    caja.setAttribute("data-efecto-activo", efecto);
    const numero = caja.getAttribute("data-efecto-texto") === "numero";
    // El título de la portada deja su letra de siempre (y el remate de color de la Geométrica) por la de impacto.
    // Tampoco conserva el degradé recortado al texto de los pósters geométricos («aurora»): con el efecto, la letra
    // base queda transparente y ese degradé asomaba como un segundo título corrido.
    const clases = (div.getAttribute("class") ?? "").split(/\s+/).filter((k) => k !== "titulo" && k !== "aurora");
    div.setAttribute("class", [...clases, "impacto", "efecto", `efecto-${efecto}`, ...(numero ? ["desde-abajo"] : [])].join(" "));
    if (!div.hasAttribute("data-texto")) div.setAttribute("data-texto", div.textContent ?? "");
  }
  for (const sobra of Array.from(doc.querySelectorAll("[data-sin-efecto]"))) sobra.remove();
  const estilo = doc.createElementNS("http://www.w3.org/2000/svg", "style");
  estilo.textContent = CSS_EFECTOS;
  doc.documentElement.append(estilo);
  if (CON_VOLUMEN.has(efecto)) {
    const defs = new DOMParser().parseFromString(`<defs xmlns="http://www.w3.org/2000/svg">${FILTROS_3D}</defs>`, "image/svg+xml").documentElement;
    doc.documentElement.append(doc.importNode(defs, true));
  }
  return new XMLSerializer().serializeToString(doc);
}

const VACIAS = new Set(
  ("para como desde hasta sobre entre cada todo toda todos todas este esta estos estas pero donde cuando porque quien " +
    "sin con por que los las una uno unos unas del sus tus más mas muy qué cómo quem você seus suas seu sua pelo pela " +
    "uma não isso esse essa mais tudo onde quando porque").split(" "),
);

/** El trozo del título que lleva el marcador: una cifra con lo que cuenta, o la palabra con más peso. */
export function trozoClave(texto: string): string {
  const cifra = /\d[\d.,]*(?:\s?%)?(?:\s+\p{L}{3,})?/u.exec(texto);
  if (cifra) return cifra[0];
  const palabras = texto.match(/[\p{L}\p{N}-]+/gu) ?? [];
  const fuertes = palabras.filter((p) => !VACIAS.has(p.toLocaleLowerCase()));
  // A igual largo gana la última: el final de la frase es donde el ojo descansa.
  return (fuertes.length > 0 ? fuertes : palabras).reduce((mejor, p) => (p.length >= mejor.length ? p : mejor), "");
}

/** El texto partido para el marcador: [antes, marcado, después], o null si no hay trozo clave. Pura (la usa el Reel). */
export function trozosMarcador(texto: string, numero = false): [string, string, string] | null {
  const clave = numero ? texto : trozoClave(texto);
  const desde = clave ? texto.lastIndexOf(clave) : -1;
  if (desde < 0) return null;
  // La marca no corta una palabra de su puntuación («MINUTOS:»): el «:» solo en la línea de abajo se ve roto.
  let hasta = desde + clave.length;
  while (hasta < texto.length && !/\s/.test(texto[hasta] ?? " ")) hasta += 1;
  return [texto.slice(0, desde), texto.slice(desde, hasta), texto.slice(hasta)];
}

/** Escribe el texto en su div; con el marcador, envuelve el trozo clave. El texto que se lee es siempre el mismo. */
export function ponerTexto(div: HTMLElement, texto: string): void {
  // Reescribir el texto saca las hebras del Peluche (vuelve el filtro de respaldo hasta el próximo pintado).
  div.classList.remove("con-hebras");
  div.textContent = texto;
  if (!div.classList.contains("efecto-marcador")) return;
  const trozos = trozosMarcador(texto, div.classList.contains("numero"));
  if (!trozos) return;
  const marca = document.createElementNS("http://www.w3.org/1999/xhtml", "span") as HTMLElement;
  marca.className = "marca-efecto";
  marca.textContent = trozos[1];
  div.replaceChildren(trozos[0], marca, trozos[2]);
}
