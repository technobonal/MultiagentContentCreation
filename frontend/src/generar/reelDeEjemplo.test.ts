import { describe, expect, it } from "vitest";
import { problemasDe } from "../video/useEstudioVideo.ts";
import { reelDeEjemplo } from "./reelDeEjemplo.ts";

describe("reelDeEjemplo (c5-7a)", () => {
  it("es un guion válido en los dos estilos y los dos idiomas", () => {
    for (const estilo of ["tipografia_cinetica", "poster_plano"] as const)
      for (const idioma of ["es", "pt-BR"] as const)
        expect(problemasDe(reelDeEjemplo(estilo, idioma, null, "OMS"))).toEqual([]);
  });

  it("R2: con letra elegida, el guion la lleva y sigue siendo válido; «ninguno» no la pone", () => {
    const guion = reelDeEjemplo("poster_plano", "es", null, "", [], "neon");
    expect(guion.efecto).toBe("neon");
    expect(problemasDe(guion)).toEqual([]);
    expect(reelDeEjemplo("poster_plano", "es", null, "", [], "ninguno").efecto).toBeUndefined();
    const soloCifra = reelDeEjemplo("poster_plano", "es", null, "", [], "neon", ["cifra"]);
    expect(soloCifra.efecto_en).toEqual(["cifra"]);
    expect(problemasDe(soloCifra)).toEqual([]);
  });

  it("sin pista elegida suena la sugerida del estilo; con pista, la elegida", () => {
    expect(reelDeEjemplo("tipografia_cinetica", "es", null, "").musica?.pista).toBeTruthy();
    const otra = reelDeEjemplo("poster_plano", "es", null, "").musica!.pista;
    expect(reelDeEjemplo("tipografia_cinetica", "es", otra, "").musica?.pista).toBe(otra);
  });

  it("lleva la atribución de la fuente o un genérico", () => {
    expect(reelDeEjemplo("poster_plano", "es", null, " OMS ").atribucion).toBe("Fuente: OMS");
    expect(reelDeEjemplo("poster_plano", "pt-BR", null, "").atribucion).toBe("Fuente: tu documento");
  });
});

describe("reelDeEjemplo con tus fotos (c5-8f)", () => {
  it("pone cada foto en su escena y el cierre nunca lleva", () => {
    const g = reelDeEjemplo("tipografia_cinetica", "es", null, "", ["/api/fotos/a.jpg", null, "/api/fotos/c.jpg"]);
    expect(g.escenas.map((e) => ("imagen" in e ? e.imagen?.src : null))).toEqual([
      "/api/fotos/a.jpg", null, "/api/fotos/c.jpg", null,
    ]);
  });
});
