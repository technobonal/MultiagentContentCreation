/**
 * Marca Fidalia: el logotipo con brillo aurora y su bajada. Uno solo para el ingreso y la cabecera de la app.
 * `nivel`: el ingreso la usa como rótulo (el título de esa pantalla es otro); la app, como su h1.
 */
export const NOMBRE_MARCA = "Fidalia";
export const BAJADA_MARCA = "Carruseles fieles a la fuente";

export function Marca({ grande = false, comoTitulo = false }: { grande?: boolean; comoTitulo?: boolean }) {
  const Logo = comoTitulo ? "h1" : "p";
  return (
    <div className={grande ? "marca marca--grande" : "marca"}>
      <Logo className="marca-logo">
        <span className="marca-chispa" aria-hidden="true">
          ✦
        </span>
        <span className="marca-nombre" data-texto={NOMBRE_MARCA}>
          {NOMBRE_MARCA}
        </span>
      </Logo>
      <p className="marca-bajada">{BAJADA_MARCA}</p>
    </div>
  );
}
