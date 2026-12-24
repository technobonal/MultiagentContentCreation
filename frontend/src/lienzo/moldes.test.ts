// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { aplicarEfecto, ponerTexto, trozoClave } from "./efectos.ts";
import { aplicarMoldes, minutosDelDato, porcionDeReloj, unirCampos } from "./moldes.ts";

const XHTML = 'xmlns="http://www.w3.org/1999/xhtml"';
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg">' +
  '<g id="slide-3"><rect id="de-siempre"/><g id="progreso-3"><rect fill="#FFF"/></g></g>' +
  '<g id="slide-4"><rect id="otro"/></g>' +
  '<g class="molde" data-molde="dato" data-tinta="#0F172A"><rect id="del-dato"/></g>' +
  '<g class="molde" data-molde="lista"><rect id="de-la-lista"/></g></svg>';

const doc = (texto: string) => new DOMParser().parseFromString(texto, "image/svg+xml");

describe("aplicarMoldes", () => {
  it("copia el molde en su slide, conserva y tiñe el progreso y quita los moldes sueltos", () => {
    const d = doc(aplicarMoldes(SVG, [{ slide: 3, molde: "dato" }]));
    const slide = d.querySelector('[id="slide-3"]')!;
    expect(slide.getAttribute("data-molde-activo")).toBe("dato");
    expect(slide.querySelector('[id="de-siempre"]')).toBeNull();
    expect(slide.querySelector('[id="del-dato"]')).not.toBeNull();
    expect(slide.querySelector('[id="progreso-3"] rect')!.getAttribute("fill")).toBe("#0F172A");
    expect(d.querySelectorAll(".molde[data-molde]").length).toBe(1);
    expect(d.querySelector('[id="de-la-lista"]')).toBeNull();
    expect(d.querySelector('[id="otro"]')).not.toBeNull();
  });

  it("sin moldes en el run solo quita los dibujos sueltos; un molde desconocido se ignora", () => {
    const d = doc(aplicarMoldes(SVG, [{ slide: 4, molde: "inventado" as never }]));
    expect(d.querySelector('[id="del-dato"]')).toBeNull();
    expect(d.querySelector('[id="otro"]')).not.toBeNull();
  });

  it("la carta coleccionable dice su lugar en el carrusel (lo calcula el código)", () => {
    const conCarta = SVG.replace(
      "</svg>",
      '<g id="slide-N"/><g class="molde" data-molde="carta"><text data-carta-numero="">0/0</text></g></svg>',
    );
    const d = doc(aplicarMoldes(conCarta, [{ slide: 4, molde: "carta" }]));
    expect(d.querySelector('[id="slide-4"] [data-carta-numero]')!.textContent).toBe("4/2");
  });

  it("una plantilla sin moldes queda idéntica", () => {
    const simple = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';
    expect(aplicarMoldes(simple, [{ slide: 3, molde: "dato" }])).toBe(simple);
  });
});

describe("campos del molde", () => {
  it("unirCampos junta la cifra con su título y cada lado con su texto", () => {
    expect(unirCampos({ numero: "15", titulo: "minutos", lado_a: "A", texto_a: "x", cuerpo: "c" })).toEqual({
      titulo: "15 minutos", texto_a: "A: x", cuerpo: "c",
    });
  });

  it("el reloj solo aparece con minutos de 1 a 60", () => {
    expect(minutosDelDato("15", "minutos por reunión")).toBe(15);
    expect(minutosDelDato("15", "personas")).toBeNull();
    expect(minutosDelDato("90", "minutos")).toBeNull();
    expect(minutosDelDato("1,5", "min")).toBeNull();
  });

  it("porcionDeReloj: cuarto, más de la mitad y la hora entera", () => {
    expect(porcionDeReloj(100, 100, 50, 15)).toBe("M100 100V50A50 50 0 0 1 150 100Z");
    expect(porcionDeReloj(100, 100, 50, 45)).toBe("M100 100V50A50 50 0 1 1 50 100Z");
    expect(porcionDeReloj(100, 100, 50, 60)).toContain("Z");
  });
});

const PORTADA =
  '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject data-efecto-texto="portada" ' +
  'data-efecto-caja="y:500;alto:336;fuente:124;linea:112;min:76;abajo:1" y="0" height="10">' +
  `<div ${XHTML} class="titulo" style="font-size:80px">Hola</div></foreignObject><rect data-sin-efecto=""/></svg>`;

describe("aplicarEfecto", () => {
  it("cambia la caja y la letra, quita lo que choca y agrega el CSS", () => {
    const d = doc(aplicarEfecto(PORTADA, "corte"));
    const caja = d.querySelector("foreignObject")!;
    expect(caja.getAttribute("y")).toBe("500");
    expect(caja.getAttribute("height")).toBe("336");
    expect(caja.getAttribute("data-fuente-min")).toBe("76");
    expect(caja.getAttribute("data-efecto-activo")).toBe("corte");
    const div = caja.querySelector("div")!;
    expect(div.getAttribute("class")).toBe("desde-abajo impacto efecto efecto-corte");
    expect(div.getAttribute("style")).toContain("font-size:124px");
    expect(div.getAttribute("data-texto")).toBe("Hola");
    expect(d.querySelector("[data-sin-efecto]")).toBeNull();
    expect(d.querySelector("style")!.textContent).toContain(".plantilla-svg");
  });

  it("el degradé recortado al texto de los pósters geométricos («aurora») se va con el efecto", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject data-efecto-texto="portada">` +
      `<div ${XHTML} class="t negra aurora">Hola</div></foreignObject></svg>`;
    const div = doc(aplicarEfecto(svg, "peluche")).querySelector("div")!;
    expect(div.getAttribute("class")).toBe("t negra impacto efecto efecto-peluche");
  });

  it("sin efecto el SVG queda como la plantilla", () => {
    expect(aplicarEfecto(PORTADA, undefined)).toBe(PORTADA);
  });
});

describe("marcador", () => {
  it("trozoClave prefiere la cifra con lo que cuenta y si no, la palabra más fuerte", () => {
    expect(trozoClave("Dura 15 minutos por día")).toBe("15 minutos");
    expect(trozoClave("El 40 % de los equipos")).toBe("40 %");
    expect(trozoClave("Cómo ordenar el backlog")).toBe("backlog");
  });

  it("ponerTexto envuelve el trozo con su puntuación y no cambia el texto que se lee", () => {
    const div = document.createElement("div");
    div.className = "efecto efecto-marcador";
    ponerTexto(div, "Cómo ordenar el backlog: guía");
    expect(div.textContent).toBe("Cómo ordenar el backlog: guía");
    expect(div.querySelector(".marca-efecto")!.textContent).toBe("backlog:");
  });

  it("sin marcador escribe el texto plano", () => {
    const div = document.createElement("div");
    ponerTexto(div, "Hola mundo");
    expect(div.children.length).toBe(0);
    expect(div.textContent).toBe("Hola mundo");
  });
});

describe("efecto en todos los títulos", () => {
  const CARRUSEL =
    '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<g id="slide-1"><foreignObject data-campo="{{titulo}}" data-efecto-texto="portada" style="--ef-tinta:#FFF;--ef-sombra:#000">' +
    `<div ${XHTML} class="t titulo" style="font-size:64px;line-height:74px">a</div></foreignObject></g>` +
    '<g id="slide-3"><foreignObject data-campo="{{titulo}}">' +
    `<div ${XHTML} class="t titulo" style="font-size:52px;line-height:62px">b</div></foreignObject>` +
    `<foreignObject data-campo="{{cuerpo}}"><div ${XHTML} class="t cuerpo">c</div></foreignObject></g>` +
    '<g id="slide-4"><foreignObject data-campo="{{numero}}" data-efecto-texto="numero" style="--ef-tinta:#111">' +
    `<div ${XHTML} class="t numero">15</div></foreignObject><foreignObject data-campo="{{titulo}}">` +
    `<div ${XHTML} class="t fuerte" style="line-height:72px">minutos</div></foreignObject></g></svg>`;

  it("los títulos de los demás slides llevan el mismo efecto y los colores de la portada; el cuerpo no", () => {
    const d = doc(aplicarEfecto(CARRUSEL, "trama"));
    const titulo3 = d.querySelector('[id="slide-3"] [data-campo="{{titulo}}"]')!;
    expect(titulo3.getAttribute("data-efecto-activo")).toBe("trama");
    expect(titulo3.getAttribute("style")).toBe("--ef-tinta:#FFF;--ef-sombra:#000");
    expect(titulo3.querySelector("div")!.getAttribute("class")).toBe("t impacto efecto efecto-trama");
    expect(titulo3.querySelector("div")!.getAttribute("style")).toContain("font-size:69px");
    expect(d.querySelector('[data-campo="{{cuerpo}}"]')!.hasAttribute("data-efecto-activo")).toBe(false);
  });

  it("los materiales y las texturas marcan la letra y su CSS pone el material encima, en ::after", () => {
    for (const material of ["holografico", "globo", "aurora", "purpurina", "galaxia", "lava", "liquido", "eclipse"] as const) {
      const d = doc(aplicarEfecto(CARRUSEL, material));
      const titulo3 = d.querySelector('[id="slide-3"] [data-campo="{{titulo}}"]')!;
      expect(titulo3.querySelector("div")!.getAttribute("class")).toBe(`t impacto efecto efecto-${material}`);
      // El fondo de un elemento se pinta debajo de sus capas con z-index negativo: el material no puede ir en él.
      const css = d.querySelector("style")!.textContent ?? "";
      expect(css).toMatch(new RegExp(`\\.efecto-${material}::after \\{ background:[^}]*background-clip:text`));
      expect(css).not.toMatch(new RegExp(`\\.efecto-${material} \\{[^}]*background:`));
    }
  });

  it("los de volumen 3D usan su filtro de luz y lo agregan al SVG (con la variante grande para la cifra)", () => {
    for (const efecto of ["inflado", "peluche", "gelatina"] as const) {
      const d = doc(aplicarEfecto(CARRUSEL, efecto));
      expect(d.getElementById(`fx-${efecto}`)?.tagName).toBe("filter");
      expect(d.getElementById(`fx-${efecto}-g`)?.tagName).toBe("filter");
      expect(d.querySelector("style")!.textContent).toContain(`filter:url(#fx-${efecto});`);
    }
    expect(doc(aplicarEfecto(CARRUSEL, "neon")).getElementById("fx-inflado")).toBeNull();
  });

  it("el neón es letra blanca con el resplandor detrás (sin capa de material)", () => {
    const css = doc(aplicarEfecto(CARRUSEL, "neon")).querySelector("style")!.textContent ?? "";
    expect(css).toContain(".efecto-neon::after { content:none; }");
    expect(css).toMatch(/\.efecto-neon::before \{ z-index:-1;[^}]*drop-shadow/);
  });

  it("los halos tienen tope en px: en la cifra gigante no dibujan un rectángulo detrás del número", () => {
    const css = doc(aplicarEfecto(CARRUSEL, "galaxia")).querySelector("style")!.textContent ?? "";
    expect(css).toMatch(/drop-shadow\(0 0 min\(\.25em,28px\)/);
    expect(css).not.toMatch(/drop-shadow\(\S+ \S+ [\d.]+em /);
  });

  it("las texturas son SVG de ruido en línea, sin pedir archivos afuera", () => {
    const css = doc(aplicarEfecto(CARRUSEL, "lava")).querySelector("style")!.textContent ?? "";
    expect(css).toContain('url("data:image/svg+xml,');
    expect(css).toContain(encodeURIComponent("<feTurbulence"));
    expect(css).not.toMatch(/url\("?https?:/);
  });

  it("un slide que ya tiene su letra grande con efecto (la cifra) no suma otro", () => {
    const d = doc(aplicarEfecto(CARRUSEL, "trama"));
    expect(d.querySelector('[id="slide-4"] [data-campo="{{titulo}}"]')!.hasAttribute("data-efecto-activo")).toBe(false);
  });
});
