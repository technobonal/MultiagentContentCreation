// F1 · Foto real de la fuente dentro de una escena: cubre su caja y se acerca despacio (efecto Ken Burns).
// <Img> de Remotion espera a que la foto cargue antes de mostrar el cuadro: el render nunca sale con un hueco.
import { Img, interpolate, useCurrentFrame } from "remotion";
import type { Imagen } from "../guion";

export const Foto: React.FC<{ imagen: Imagen; filtro?: string; desde?: number; hasta?: number }> = ({
  imagen,
  filtro,
  desde = 1.04,
  hasta = 1.16,
}) => {
  const frame = useCurrentFrame();
  const escala = interpolate(frame, [0, 165], [desde, hasta], { extrapolateRight: "clamp" });
  return (
    <Img
      src={imagen.src}
      alt={imagen.alt}
      // F2: marca para que el láser del Director «imprima» la foto en la mesa de armado (no cambia el MP4).
      data-foto=""
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover",
        transform: `scale(${escala})`,
        filter: filtro,
      }}
    />
  );
};
