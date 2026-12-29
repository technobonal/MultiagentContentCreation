/**
 * E4 · La marca en el formulario, en una línea: dice si la pieza sale con ella y, si cambiaste algo, vuelve con un
 * toque. Sin marca guardada, invita a crearla. Sin cuentas (o mientras se lee) no aparece.
 */
import { abrirMarca, tieneMarca, type MarcaLeida } from "../cuenta/marcaPropia.ts";
import { nombrePlantilla } from "./api.ts";
import { resumenEfecto, resumenTamano } from "./SlidesEspeciales.tsx";

export function FilaMarca({ marca, puesta, onUsar }: { marca: MarcaLeida; puesta: boolean; onUsar: () => void }) {
  if (!marca) return null;
  if (!tieneMarca(marca)) {
    return (
      <div className="fila-marca">
        <span><strong>✨ Guarda tu marca una vez</strong> y cada pieza arranca con tu estilo y tu firma.</span>
        <button type="button" className="boton boton--secundaria boton--chico" onClick={abrirMarca}>Crear mi marca</button>
      </div>
    );
  }
  const estilo = [
    marca.plantilla === "auto" ? "Diseño automático" : nombrePlantilla(marca.plantilla),
    `Letra ${resumenTamano(marca.tamano_letra, false).toLowerCase()}`,
    ...(marca.efecto === "auto" ? [] : [resumenEfecto(marca.efecto)]),
  ].join(" · ");
  return (
    <div className="fila-marca" role="status">
      <span>
        <strong>{puesta ? "✓ Con tu marca" : "✨ Cambiaste el estilo de tu marca"}</strong>
        {puesta ? ` · ${estilo}` : " solo para esta pieza."}
      </span>
      {puesta ? (
        <button type="button" className="boton boton--sutil boton--chico" onClick={abrirMarca}>Editar mi marca</button>
      ) : (
        <button type="button" className="boton boton--secundaria boton--chico" onClick={onUsar}>Volver a mi marca</button>
      )}
    </div>
  );
}
