/**
 * PO1-c2: QR real del póster. El enlace sale de run_iniciada (`recursos.enlace`), nunca del LLM.
 *
 * Contrato con la plantilla: el grupo `g.hueco-qr` tiene dos rectángulos; el primero es la tarjeta clara
 * y el segundo (punteado) marca el área de los módulos. Con enlace, los módulos se dibujan dentro de ese
 * segundo rectángulo con el color de su trazo y el punteado se oculta. Sin enlace, el hueco opcional se oculta.
 */
import qrcode from "qrcode-generator";

const SVG_NS = "http://www.w3.org/2000/svg";
/** Un módulo de margen dentro del área: sumado al borde de la tarjeta da una zona muda de más de 3 módulos. */
const MARGEN_MODULOS = 1;

/** Normaliza el enlace a ASCII (la librería codifica byte a byte); null si no es una URL. */
function enlaceAscii(enlace: string): string | null {
  try {
    return new URL(enlace).href;
  } catch {
    return null;
  }
}

/** Trazado SVG de los módulos oscuros del QR de `texto`, dentro del cuadrado (x, y, lado). */
export function caminoQr(texto: string, x: number, y: number, lado: number): string {
  // Tipo 0 = el menor que alcance; nivel M (15 %) aguanta bien la impresión y la pantalla.
  const qr = qrcode(0, "M");
  qr.addData(texto, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const paso = lado / (n + 2 * MARGEN_MODULOS);
  const r = (v: number) => Math.round(v * 100) / 100;
  const s = r(paso);
  const partes: string[] = [];
  for (let fila = 0; fila < n; fila += 1) {
    for (let col = 0; col < n; col += 1) {
      if (!qr.isDark(fila, col)) continue;
      const px = r(x + (col + MARGEN_MODULOS) * paso);
      const py = r(y + (fila + MARGEN_MODULOS) * paso);
      partes.push(`M${px} ${py}h${s}v${s}h-${s}z`);
    }
  }
  return partes.join("");
}

/** Dibuja (o quita) el QR del hueco según el enlace de la corrida. */
export function pintarQr(campoEl: SVGElement, enlace: string | undefined, opcional: boolean): void {
  const area = campoEl.querySelectorAll<SVGRectElement>("rect")[1];
  let modulos = campoEl.querySelector<SVGPathElement>("path.qr-modulos");
  const texto = enlace ? enlaceAscii(enlace) : null;

  if (!texto || !area) {
    modulos?.remove();
    if (area) area.style.display = "";
    campoEl.style.display = opcional ? "none" : "";
    return;
  }

  campoEl.style.display = "";
  area.style.display = "none";
  // El mismo enlace ya está dibujado: no se recalcula.
  if (modulos?.getAttribute("data-enlace") === texto) return;
  if (!modulos) {
    modulos = document.createElementNS(SVG_NS, "path") as SVGPathElement;
    modulos.setAttribute("class", "qr-modulos");
    modulos.setAttribute("shape-rendering", "crispEdges");
    campoEl.appendChild(modulos);
  }
  const num = (a: string) => Number(area.getAttribute(a) ?? 0);
  modulos.setAttribute("d", caminoQr(texto, num("x"), num("y"), num("width")));
  modulos.setAttribute("fill", area.getAttribute("stroke") ?? "#000000");
  modulos.setAttribute("data-enlace", texto);
  const titulo = campoEl.querySelector("title");
  if (titulo) titulo.textContent = `Código QR: ${texto}`;
}
