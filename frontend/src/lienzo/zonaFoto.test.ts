// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { alternarZonaFoto } from "./pintarLienzo.ts";

// Un slide de la Geométrica reducido a lo que importa: el halo, la silueta nítida y el hueco de la foto.
function slide(): { raiz: HTMLElement; campo: Element; halo: HTMLElement; vacia: HTMLElement } {
  const raiz = document.createElement("div");
  raiz.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><g class="slide">
    <g class="zona-foto" data-foto="imagen_apoyo_3"></g>
    <g class="zona-foto-vacia" data-foto="imagen_apoyo_3" style="display:none"></g>
    <g class="hueco-imagen" data-campo="{{imagen_apoyo_3}}"></g>
  </g></svg>`;
  return {
    raiz,
    campo: raiz.querySelector("[data-campo]")!,
    halo: raiz.querySelector<HTMLElement>(".zona-foto")!,
    vacia: raiz.querySelector<HTMLElement>(".zona-foto-vacia")!,
  };
}

describe("alternarZonaFoto", () => {
  it("sin foto oculta el halo difuminado y muestra la silueta nítida", () => {
    const { campo, halo, vacia } = slide();
    alternarZonaFoto(campo, false);
    expect(halo.style.display).toBe("none");
    expect(vacia.style.display).toBe("");
  });

  it("con foto vuelve el halo que la enmarca y se oculta la silueta nítida", () => {
    const { campo, halo, vacia } = slide();
    alternarZonaFoto(campo, false);
    alternarZonaFoto(campo, true);
    expect(halo.style.display).toBe("");
    expect(vacia.style.display).toBe("none");
  });

  it("una plantilla sin silueta nítida no cambia", () => {
    const { raiz, campo, halo } = slide();
    raiz.querySelector(".zona-foto-vacia")!.remove();
    alternarZonaFoto(campo, false);
    expect(halo.style.display).toBe("");
  });
});
