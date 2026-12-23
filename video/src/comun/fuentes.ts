// Carga las tipografías locales (copiadas desde templates/typography). La ruta es la misma
// en video/public y en frontend/public, así las escenas sirven en el render y en la app.
// loadFont hace esperar al render hasta que la fuente está lista.
import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

export const INTER = "Inter";
export const MONO = "JetBrains Mono";
export const BEBAS = "Bebas Neue"; // OFL; estilo Shōnen (títulos y onomatopeyas)
export const FREDOKA = "Fredoka"; // OFL; letras con volumen (promo)
export const PINCEL = "Caveat Brush"; // OFL; estilo «Garabato naif» (letra a mano)

loadFont({ family: INTER, url: staticFile("plantillas/typography/inter/Inter-Variable.ttf"), weight: "100 900" });
loadFont({ family: MONO, url: staticFile("plantillas/typography/jetbrains-mono/JetBrainsMono-Regular.ttf"), weight: "400" });
loadFont({ family: BEBAS, url: staticFile("plantillas/typography/bebas-neue/BebasNeue-Regular.ttf"), weight: "400" });
loadFont({ family: PINCEL, url: staticFile("plantillas/typography/caveat-brush/CaveatBrush-Regular.ttf"), weight: "400" });
loadFont({ family: FREDOKA, url: staticFile("plantillas/typography/fredoka/Fredoka-Variable.ttf"), weight: "300 700" });
