// Carga las tipografías locales (copiadas desde templates/typography). La ruta es la misma
// en video/public y en frontend/public, así las escenas sirven en el render y en la app.
// loadFont hace esperar al render hasta que la fuente está lista.
import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

export const INTER = "Inter";
export const MONO = "JetBrains Mono";

loadFont({ family: INTER, url: staticFile("plantillas/typography/inter/Inter-Variable.ttf"), weight: "100 900" });
loadFont({ family: MONO, url: staticFile("plantillas/typography/jetbrains-mono/JetBrainsMono-Regular.ttf"), weight: "400" });
