// Carga las tipografías locales (copiadas desde templates/typography).
// loadFont hace esperar al render hasta que la fuente está lista.
import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

export const INTER = "Inter";
export const MONO = "JetBrains Mono";

loadFont({ family: INTER, url: staticFile("fuentes/Inter-Variable.ttf"), weight: "100 900" });
loadFont({ family: MONO, url: staticFile("fuentes/JetBrainsMono-Regular.ttf"), weight: "400" });
