// Tests de textoPublicar: solo reordena textos del carrusel (verificados) y agrega frases fijas por idioma.
import { describe, expect, it } from "vitest";
import type { Estado } from "../timeline/types.ts";
import { textoParaPublicar } from "./textoPublicar.ts";

function estado(idioma: "es" | "pt-BR" = "pt-BR"): Estado {
  return {
    run: { idioma_salida: idioma, fuente: { tipo: "documento", atribucion: "CTRL Brochure", licencia: "Uso interno" } },
    lienzo: {
      textos: {
        1: { titulo: "Controle como você vive", subtitulo: "Um dia nos seus termos" },
        2: { titulo: "Liberdade para cada momento", cuerpo: "…" },
        3: { titulo: "12 modos para ajustar seu ritmo", cuerpo: "…" },
        4: { titulo: "12 modos para ajustar seu ritmo", cuerpo: "repetido" },
        5: { titulo: "Modele cada momento", cta: "Salve este post e conheça as residências." },
        6: { fuente_atribucion: "CTRL Brochure" },
      },
    },
  } as unknown as Estado;
}

describe("textoParaPublicar", () => {
  it("LinkedIn: título del documento = gancho; descripción con gancho, puntos, CTA, deslizar y fuente", () => {
    const t = textoParaPublicar(estado(), "linkedin");
    expect(t.titulo).toBe("Controle como você vive");
    expect(t.descripcion).toBe(
      [
        "Controle como você vive\nUm dia nos seus termos",
        "→ Liberdade para cada momento\n→ 12 modos para ajustar seu ritmo",
        "Salve este post e conheça as residências.\n👉 Deslize para ver o carrossel completo.",
        "Fonte: CTRL Brochure.",
      ].join("\n\n"),
    );
  });

  it("Instagram no lleva título y las frases fijas siguen el idioma del carrusel", () => {
    const t = textoParaPublicar(estado("es"), "instagram");
    expect(t.titulo).toBeNull();
    expect(t.descripcion).toContain("👉 Desliza para ver el carrusel completo.");
    expect(t.descripcion).toContain("Fuente: CTRL Brochure.");
  });

  it("una licencia pública sí se cita; «Uso interno», no", () => {
    const base = estado("es");
    const conLicencia = { ...base, run: { ...base.run, fuente: { ...base.run?.fuente, licencia: "CC BY 4.0" } } } as Estado;
    expect(textoParaPublicar(conLicencia, "instagram").descripcion).toContain("Fuente: CTRL Brochure (CC BY 4.0).");
    expect(textoParaPublicar(base, "instagram").descripcion).not.toContain("Uso interno");
  });

  it("E4: la firma de la marca va justo antes de la fuente", () => {
    const t = textoParaPublicar(estado("es"), "instagram", "✨ Sigue a @luna para ver más.");
    expect(t.descripcion).toMatch(/✨ Sigue a @luna para ver más\.\n\nFuente: CTRL Brochure/);
  });

  it("respeta el tope de cada red", () => {
    const largo = estado();
    const textos = { ...largo.lienzo.textos, 1: { titulo: "x".repeat(150), subtitulo: "y".repeat(3000) } };
    const t = textoParaPublicar({ ...largo, lienzo: { ...largo.lienzo, textos } } as Estado, "instagram");
    expect(t.descripcion.length).toBeLessThanOrEqual(2200);
    expect(textoParaPublicar({ ...largo, lienzo: { ...largo.lienzo, textos } } as Estado, "linkedin").titulo?.length).toBe(100);
  });

  it("un punto contenido en otro no se repite", () => {
    const base = estado("es");
    const textos = { ...base.lienzo.textos, 2: { titulo: "El ruido se desvanece, queda tu espacio" }, 3: { titulo: "Diseña cada momento" }, 4: { titulo: "El ruido se desvanece" } };
    const t = textoParaPublicar({ ...base, lienzo: { ...base.lienzo, textos } } as Estado, "instagram");
    expect(t.descripcion).toContain("→ El ruido se desvanece, queda tu espacio\n→ Diseña cada momento\n\n");
    expect(t.descripcion.match(/El ruido se desvanece/g)).toHaveLength(1);
  });

  it("póster: sin «deslizá» ni título de documento; título, datos con viñeta, CTA con el enlace y fuente", () => {
    const poster = {
      run: {
        idioma_salida: "es",
        pieza: "poster",
        enlace: "https://ejemplo.org/inscripcion",
        fuente: { tipo: "documento", atribucion: "Programa del taller", licencia: "Propio" },
      },
      lienzo: {
        textos: {
          1: {
            tipo_evento: "Taller gratuito",
            titulo: "Empezá a trabajar con Scrum",
            cuando: "Jueves 12 de marzo, 18:00",
            donde: "Auditorio Central",
            cta: "Inscribite: cupos limitados",
          },
        },
      },
    } as unknown as Estado;
    const t = textoParaPublicar(poster, "linkedin");
    expect(t.titulo).toBeNull();
    expect(t.descripcion).toBe(
      "Taller gratuito\nEmpezá a trabajar con Scrum\n\n🗓️ Jueves 12 de marzo, 18:00\n📍 Auditorio Central\n\n" +
        "Inscribite: cupos limitados\n🔗 https://ejemplo.org/inscripcion\n\nFuente: Programa del taller (Propio).",
    );
    expect(t.descripcion).not.toContain("Desliza");
  });

  it("Reel solo: un punto por escena (su cuerpo), sin «deslizá» ni título de documento, con «Míralo hasta el final»", () => {
    const reel = {
      run: { idioma_salida: "es", reel: "principal", fuente: { tipo: "documento", atribucion: "CTRL Brochure", licencia: "Uso interno" } },
      lienzo: {
        textos: {
          1: { titulo: "No controlás todo, pero sí tu vida" },
          2: { cuerpo: "12 modos para ajustar tu ritmo." },
          3: { cuerpo: "Un hogar debe darte espacio para tu ritmo" },
          4: { cta: "Guarda para tu próximo paso" },
        },
      },
    } as unknown as Estado;
    for (const red of ["instagram", "tiktok", "youtube"] as const) {
      const t = textoParaPublicar(reel, red);
      expect(t.titulo).toBe(red === "youtube" ? "No controlás todo, pero sí tu vida" : null); // UF5: Shorts pide título
      expect(t.descripcion).toBe(
        "No controlás todo, pero sí tu vida\n\n→ 12 modos para ajustar tu ritmo.\n→ Un hogar debe darte espacio para tu ritmo\n\n" +
          "Guarda para tu próximo paso\n▶ Míralo hasta el final.\n\nFuente: CTRL Brochure.",
      );
    }
  });
});

