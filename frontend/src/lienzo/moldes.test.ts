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
