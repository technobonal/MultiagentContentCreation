// c5-8d-2 · La pantalla de un Reel solo habla de su Director y de escenas (no del equipo del carrusel ni de slides).
import { describe, expect, it } from "vitest";
import type { Estado } from "../timeline/types.ts";
import {
  AGENTES_MESA, AGENTES_MESA_POSTER, AGENTES_MESA_REEL, ROLES_POSTER, ROLES_REEL, agentesDeMesa, nombreAgenteEn,
  nombreRolDirector, nombreUnidad, rolesDelDirector, unidadDe,
} from "./fase.ts";

const con = (run: Record<string, unknown>) => ({ run }) as unknown as Estado;
const reel = con({ reel: "principal" });
const carruselConReel = con({ reel: "extra" });
const poster = con({ pieza: "poster", reel: "extra" });

describe("Reel solo en la pantalla", () => {
  it("la mesa muestra al Director del Reel, al revisor y a la persona", () => {
    expect(agentesDeMesa(reel)).toBe(AGENTES_MESA_REEL);
    expect(AGENTES_MESA_REEL).toEqual(["director_creativo", "revisor", "humano"]);
    expect(agentesDeMesa(carruselConReel)).toBe(AGENTES_MESA);
    expect(agentesDeMesa(poster)).toBe(AGENTES_MESA_POSTER);
    expect(nombreAgenteEn(reel, "director_creativo", "es")).toBe("Director del Reel");
    expect(nombreAgenteEn(reel, "director_creativo", "pt-BR")).toBe("Diretor do Reel");
    expect(nombreAgenteEn(poster, "director_creativo", "es")).toBe("Director creativo");
  });

  it("el Director del Reel piensa con los roles del video", () => {
    expect(rolesDelDirector(reel)).toBe(ROLES_REEL);
    expect(rolesDelDirector(poster)).toBe(ROLES_POSTER);
    expect(nombreRolDirector("retencion", "es")).toBe("Retención");
    expect(nombreRolDirector("guion", "pt-BR")).toBe("Roteiro");
    expect(nombreRolDirector("jerarquia", "es")).toBe("Jerarquía");
  });

  it("dice «escena» con sus artículos en un Reel y «slide» en lo demás", () => {
    expect(nombreUnidad(reel)).toBe("Escena");
    expect(unidadDe(reel)).toMatchObject({ el: "la escena", al: "a la escena", cada: "cada escena", varios: "escenas" });
    expect(nombreUnidad(carruselConReel)).toBe("Slide");
    expect(unidadDe(poster).al).toBe("al slide");
  });
});
