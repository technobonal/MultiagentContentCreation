import { describe, expect, it } from "vitest";
import { conFotos, huecosDeImagen, nombreRol, paginasDe, prepararPagina } from "./vistaPrevia.ts";

const SVG =
  '<svg><g id="slide-N" class="slide"></g>' +
  '<g id="slide-1" class="slide activo" data-rol="gancho"><foreignObject data-campo="{{titulo}}"><div>{{titulo}}</div></foreignObject></g>' +
  '<g id="slide-2" class="slide" data-rol="fuentes"><div>{{fuente_atribucion}}</div><div>{{fuente_licencia}}</div>' +
  '<image data-campo="{{imagen_cierre}}"/><div>{{imagen_cierre}}</div></g></svg>';

describe("vistaPrevia", () => {
  it("lista las páginas reales con su rol y salta el molde", () => {
    expect(paginasDe(SVG)).toEqual([
      { numero: 1, rol: "gancho" },
      { numero: 2, rol: "fuentes" },
    ]);
    expect(nombreRol("gancho")).toBe("Portada");
    expect(nombreRol("raro")).toBe("Slide");
  });

  it("no cuenta como página un <g id=\"slide-1\"> citado en un comentario (póster Oscuro de mensaje central)", () => {
    const svg = '<svg><!-- Contrato: <g id="slide-1" class="slide" data-rol="poster"> --><g id="slide-1" class="slide activo" data-rol="poster"></g></svg>';
    expect(paginasDe(svg)).toEqual([{ numero: 1, rol: "poster" }]);
    expect(prepararPagina(svg, 1, "es")).toContain('<g id="slide-1" class="slide activo"');
  });

  it("pone texto de ejemplo y deja los atributos data-campo intactos", () => {
    const html = prepararPagina(SVG, 1, "es");
    expect(html).toContain("<div>Tu título va aquí</div>");
    expect(html).toContain('data-campo="{{titulo}}"');
    expect(prepararPagina(SVG, 1, "pt-BR")).toContain("Seu título vai aqui");
  });

  it("activa solo la página pedida", () => {
    const html = prepararPagina(SVG, 2, "es");
    expect(html).toContain('id="slide-1" class="slide" data-rol');
    expect(html).toContain('id="slide-2" class="slide activo"');
  });

  it("usa la atribución y la licencia escritas, escapadas, y vacía los huecos de imagen", () => {
    const html = prepararPagina(SVG, 2, "es", { atribucion: "Ana <Docs>", licencia: "CC BY" });
    expect(html).toContain("<div>Ana &lt;Docs&gt;</div><div>CC BY</div>");
    expect(html).toContain("<div></div>");
    expect(prepararPagina(SVG, 2, "es")).toContain("<div>Autor del documento</div>");
  });

  it("quita los @font-face de la plantilla (la app ya los declara una vez)", () => {
    const conFuentes = SVG.replace("<svg>", '<svg><style>@font-face { font-family: "Inter"; src: url(x.ttf); } .t{}</style>');
    const html = prepararPagina(conFuentes, 1, "es");
    expect(html).not.toContain("@font-face");
    expect(html).toContain(".t{}");
  });

  it("SD1f-5: pone tus fotos en los huecos en orden de slide", () => {
    const svg =
      '<g data-campo="{{imagen_portada}}"><rect/><g><image x="0"/></g></g>' +
      '<g data-campo="{{imagen_producto}}"><image x="1"/></g><g data-campo="{{imagen_cierre}}"><image x="2"/></g>';
    expect(huecosDeImagen(svg)).toEqual(["imagen_portada", "imagen_producto", "imagen_cierre"]);
    const html = conFotos(svg, [null, "/api/fotos/b%20c.png", "/api/fotos/a.jpg"]);
    expect(html).toContain('<image x="0"/>'); // null: el hueco queda como está (lo llena el PDF o nadie)
    expect(html).toContain('<image href="/api/fotos/b%20c.png" x="1"/>');
    expect(html).toContain('<image href="/api/fotos/a.jpg" x="2"/>');
    expect(prepararPagina(svg, 1, "es", {}, ["/api/fotos/a.jpg"])).toContain('href="/api/fotos/a.jpg"');
  });
});
