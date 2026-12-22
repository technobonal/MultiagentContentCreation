// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { aplicarDisposicion } from "./pintarLienzo.ts";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { DisposicionSlide, Estado } from "../timeline/types.ts";

// Mini slide como el 3 de la plantilla Oscuro: título, barra anclada al cuerpo, cuerpo y hueco de foto con recorte.
function crearRaiz(): HTMLElement {
  const raiz = document.createElement("div");
  raiz.innerHTML = `<svg>
    <defs><clipPath id="recorte-foto-3"><rect x="80" y="880" width="920" height="250"/></clipPath></defs>
    <g id="slide-3" class="slide">
      <foreignObject x="80" y="360" width="920" height="124" data-campo="{{titulo}}" data-lineas-max="2"><div style="height:124px;"></div></foreignObject>
      <rect x="80" y="528" width="6" height="312" data-ancla="{{cuerpo}}"/>
      <foreignObject x="116" y="528" width="884" height="312" data-campo="{{cuerpo}}" data-lineas-max="6"><div style="height:312px;"></div></foreignObject>
      <g data-campo="{{imagen_apoyo_3}}" data-opcional="true">
        <rect x="80" y="880" width="920" height="250"/>
        <g clip-path="url(#recorte-foto-3)"><image x="80" y="880" width="920" height="250"/></g>
      </g>
    </g>
  </svg>`;
  return raiz;
}

const ALTA: DisposicionSlide = {
  id: "alta",
  elementos: [
    { campo: "titulo", y: 200, alto: 124, lineas_max: 2 },
    { campo: "cuerpo", y: 360, alto: 104, lineas_max: 2 },
    { campo: "imagen_apoyo_3", y: 510, alto: 620 },
  ],
};

function estadoCon(disposicion?: DisposicionSlide): Estado {
  const base = crearEstadoInicial();
  const imagen = { referencia: "foto-3", licencia: "Propias", texto_alternativo: "Foto", ...(disposicion ? { disposicion } : {}) };
  return { ...base, lienzo: { ...base.lienzo, imagenes: { 3: { imagen_apoyo_3: imagen } } } };
}

const sel = (raiz: HTMLElement, s: string) => raiz.querySelector<SVGElement>(s)!;
const geo = (el: Element) => [el.getAttribute("y"), el.getAttribute("height")];

describe("aplicarDisposicion", () => {
  it("mueve textos, foto, recorte y barra anclada, y achica el tope de líneas", () => {
    const raiz = crearRaiz();
    aplicarDisposicion(raiz, sel(raiz, "#slide-3"), 3, estadoCon(ALTA));
    const cuerpo = sel(raiz, '[data-campo="{{cuerpo}}"]');
    expect(geo(cuerpo)).toEqual(["360", "104"]);
    expect(cuerpo.getAttribute("data-lineas-max")).toBe("2");
    expect(cuerpo.querySelector("div")!.style.height).toBe("104px");
    expect(geo(sel(raiz, '[data-campo="{{titulo}}"]'))).toEqual(["200", "124"]);
    expect(geo(sel(raiz, "image"))).toEqual(["510", "620"]);
    expect(geo(sel(raiz, "#recorte-foto-3 rect"))).toEqual(["510", "620"]);
    expect(geo(sel(raiz, "[data-ancla]"))).toEqual(["360", "104"]);
  });

  it("sin disposición vuelve a la base de la plantilla, y repetir no acumula", () => {
    const raiz = crearRaiz();
    const slide = sel(raiz, "#slide-3");
    aplicarDisposicion(raiz, slide, 3, estadoCon(ALTA));
    aplicarDisposicion(raiz, slide, 3, estadoCon(ALTA));
    expect(geo(sel(raiz, "[data-ancla]"))).toEqual(["360", "104"]);
    aplicarDisposicion(raiz, slide, 3, estadoCon());
    expect(geo(sel(raiz, '[data-campo="{{cuerpo}}"]'))).toEqual(["528", "312"]);
    expect(sel(raiz, '[data-campo="{{cuerpo}}"]').getAttribute("data-lineas-max")).toBe("6");
    expect(geo(sel(raiz, "#recorte-foto-3 rect"))).toEqual(["880", "250"]);
    expect(geo(sel(raiz, "[data-ancla]"))).toEqual(["528", "312"]);
  });

  it("un título con efecto crece hacia arriba pero nunca se mete debajo de la foto que tiene encima", () => {
    // run_55b92078: foto arriba (200-820) y título abajo (860-1000); con efecto crecía a su alto de plantilla (210)
    // y arrancaba en 790, con la mitad de las letras tapadas por la foto.
    const raiz = crearRaiz();
    const titulo = sel(raiz, '[data-campo="{{titulo}}"]');
    titulo.setAttribute("height", "210");
    titulo.setAttribute("data-efecto-activo", "galaxia");
    titulo.querySelector("div")!.style.lineHeight = "70px";
    const fotoArriba: DisposicionSlide = {
      id: "alta",
      elementos: [
        { campo: "imagen_apoyo_3", y: 200, alto: 620 },
        { campo: "titulo", y: 860, alto: 140, lineas_max: 2 },
        { campo: "cuerpo", y: 1030, alto: 100, lineas_max: 2 },
      ],
    };
    aplicarDisposicion(raiz, sel(raiz, "#slide-3"), 3, estadoCon(fotoArriba));
    const [y = Number.NaN, alto = Number.NaN] = geo(titulo).map(Number);
    expect(y).toBeGreaterThanOrEqual(820);
    expect(y + alto).toBe(1000); // conserva el borde de abajo
  });
});

