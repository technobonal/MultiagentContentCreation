# Roadmap por fases

Tope para la Fase 0: **3 días**. Más papel no baja el riesgo; ejecutar sí.

| Fase | Contenido | Criterio de salida | Estado |
| ---- | --------- | ------------------ | ------ |
| 0. Fundamentos | Contratos mínimos (15 eventos), esquema de entrada, ficha de plantilla, kit de marca, secuencia grabada, validador | `python contracts/validate.py` pasa sin fallas | Cerrada (2026-11-13) |
| 1. Lienzo | Lienzo SVG que reproduce la secuencia grabada (marcada como desarrollo) y línea de tiempo | Se puede grabar un video del lienzo | Cerrada (2026-11-17) |
| 2. Agentes reales | Backend con SSE; estratega, redactor, director de arte y revisor con corrección visible | Un carrusel de punta a punta desde una fuente real | Cerrada (2026-11-30): PDFs y fotos (`run_f9fd0dd0`, 5/5 fotos) y velocidad estable de ~2 min hasta la aprobación (`run_505d9e83`, `run_3cdd91fe`). La espera de ~50 s es cupo de la cuenta gratis de Groq (~30K tokens por run contra ~24K por minuto); se acepta así |
| 3. Portfolio | 3 plantillas, caso estrella, README con demo en video y ejemplos antes y después, despliegue en OCI con HTTPS | Demo pública estable | Pendiente |
| 4. Catálogo y segunda red | 10 a 15 plantillas, RAG con Chroma y Cohere, LinkedIn como configuración, bloques de código, PDF para LinkedIn | Panel de candidatas funcionando | Pendiente |
| 5. Producto | Kit de marca por usuario, "trae tu plantilla", exportación a Penpot, publicación como borrador vía intermediario | Señales de validación positivas | Pendiente |
| 6. Ciclo cerrado | Analítica de vuelta al estratega, programación, más redes, aprendizaje desde las ediciones del humano | Uso y pago medidos | Pendiente |

## Revisión de producto (2026-12-06, pedido de Frank: «sombrero de ingeniero de producto»)

Qué falta para pasar de un buen prototipo a un producto sólido y vendible. Lo fuerte ya está: fidelidad verificada con
cita literal y sello calculado por código, lienzo en vivo que muestra el trabajo, aprobación humana, métricas de calidad
y aprendizaje con lecciones. Eso es el diferencial («carruseles con fuentes verificadas»). Lo que falta, por prioridad:

| # | Hueco | Por qué importa | Cuándo |
|---|-------|-----------------|--------|
| P1 | ✅ **Exportar el resultado** (hecho 2026-12-07: Instagram ZIP de PNG y LinkedIn PDF, `app/render/exportar.py`) | Sin descarga no hay entrega | Antes de la Fase 3 |
| P2 | **Persistencia** (runs, eventos, fotos y métricas en base de datos u Object Storage; hoy viven en memoria y en `.jsonl`) | Reiniciar el servidor borra los runs en curso; en OCI cada despliegue perdería el historial | Antes de la Fase 3 |
| P3 | **Tiempo y costo por carrusel** (hoy 90–250 s, ~25K tokens, cupo gratis de Groq con esperas de ~54 s y cortes diarios) | El usuario no espera 4 minutos; hay que saber el costo por carrusel para poner precio | Fase 3 (medirlo) y Fase 4 (bajarlo) |
| P4 | **Edición después de aprobar** (cambiar un texto o una foto a mano y volver a exportar sin rehacer el run) | Ningún cliente publica sin retocar algo | Fase 3 |
| P5 | **Confiabilidad**: CI con los tests en cada push (hoy no hay `.github/workflows`), un test de punta a punta del navegador, cola de runs y límite de runs a la vez, registro de errores | Que no se rompa en una demo ni con dos usuarios a la vez | Fase 3 |
| P6 | **Cuentas y datos por cliente**: login, kit de marca y fuentes por usuario, separación de datos | Sin esto no se puede cobrar ni tener más de un cliente | Fase 5 |
| P7 | **Legal y confianza**: términos, derechos de las fotos (ya hay permiso por PDF), aviso de contenido generado con IA, borrado de fuentes subidas | Requisito para vender a empresas | Antes de cobrar |
| P8 | **Propuesta y precio**: a quién se le vende primero (inmobiliarias, salud, educación: textos que no pueden inventar), plan gratis con tope y planes por cantidad de carruseles | Sin un cliente claro, el producto no tiene foco | Fase 5, validándolo antes con 3–5 usuarios reales |
| P9 | ✅ (hecho 2026-12-07: notas, logs y zips locales movidos a `_notas/`, fuera de Git) **Orden del repositorio**: sacar de la raíz los logs, zips y notas sueltas (`backend_run.log`, `contexto_tests.zip`, `lista_inter.txt`, `resumen_sesion_revisor.md`…) | Primera impresión del portfolio y del código | En cualquier tanda chica |

**Enfoque acordado (propuesta):** no esperar al final. Un carril de consolidación en paralelo a las fases: P1, P2 y P9
antes de la Fase 3, porque la demo pública los necesita; P3, P4 y P5 dentro de la Fase 3; P6, P7 y P8 en la Fase 5.
Cada hueco es una o dos tandas chicas, igual que el resto del roadmap.

**Decisión de Frank (2026-12-06):** aprobado. P1 (exportar) va justo después de F5. Después vienen LinkedIn y luego video.
Criterio: proyecto escalable pero vendible desde temprano. Hito «se puede vender» = F5 + P1 + P2 + P4 mínimo, con un
piloto de 3–5 clientes de un rubro (Instagram solo). LinkedIn y video entran como planes superiores, sin frenar la venta.

## Qué sigue (actualizado el 2026-12-07)

### Prioritario: system design para vender (evaluación del 2026-12-07: arquitectura 7.5/10, sistema de diseño 6.5/10)

Sin estas tres no hay producto para más de una persona. En este orden:

- [ ] SD1. Cuentas y datos por cliente: login y que cada cliente vea solo lo suyo (runs, métricas, lecciones), con los datos separados por cliente en OCI.
- [ ] SD2. P2b, OCI: `AlmacenOCI` (ver P2 abajo). Faltan dos decisiones de Frank: bucket nuevo o `nuevamente-storage` con prefijo, y credenciales locales por variables de entorno o `~/.oci/config`.
- [ ] SD3. Cola de trabajos con un worker: el orquestador y el export (Playwright) salen del proceso de la API; hoy un solo proceso con los runs en memoria hace que dos usuarios a la vez compitan y que un reinicio corte los runs abiertos.

### Pósters: estático primero, animado después (idea de Frank, 2026-12-08; antes de la Fase Video)

Un tipo de pieza nuevo además del carrusel: un póster de un solo mensaje central, armado por los mismos agentes en el mismo lienzo en vivo. Es el paso que prepara el video: el collage tipo póster de V1 es el cuadro quieto del video, y el video después arma y desarma esas mismas piezas. En este orden:

- [ ] PO1. Póster estático: el estratega elige un mensaje central, el redactor escribe título, bajada y CTA, el director de arte compone y el revisor verifica como hoy. 2-3 plantillas (collage, tipográfico, foto con título), formatos 1080×1350 (Instagram) y A3/A2 (imprenta). Tipo de pieza «póster» en el contrato de entrada (`validate.py` y las dos suites). Exportar PNG grande y PDF para imprimir (el SVG escala sin pixelarse). Rol extra: un diseñador gráfico para las plantillas.
- [ ] PO2. Póster animado con Remotion: loop de 6-10 s exportado a MP4. Las piezas del póster son componentes React y se reusan dentro de la composición; la animación se calcula por cuadro (`useCurrentFrame`, `interpolate`, `spring`) para que el render salga sin saltos (GSAP queda para la interfaz). `@remotion/player` da el ensayo con ▶ dentro del lienzo. El render (Chrome sin ventana + ffmpeg, ~30 s-2 min por póster) corre en el worker de SD3. ANTES de empezar: revisar la licencia de Remotion (gratis para personas y empresas chicas; empresas más grandes pagan), porque la plataforma se vende.
- [ ] PO3. El video completo (V0-V3, abajo) sobre ese mismo motor.

### Fase Video: collage animado al ritmo de la música (idea de Frank, 2026-12-07; después de SD3 y de PO1-PO2)

Del carrusel aprobado sale también un video corto (9:16 para Reels, 4:5 para feed y LinkedIn) que NO es el carrusel animado: cuenta la historia con lenguaje de video. Referencia de Frank: un póster collage editorial (papel rasgado, cinta, fotos recortadas, garabatos, sellos, textura) que se ARMA pieza por pieza al ritmo, queda quieto, se DESARMA y entran letras gigantes con imagen adentro; todo coordinado y «bailando» con la música y los sonidos.

**Principios.** Todo sale del carrusel verificado (textos del revisor y fotos reales de la fuente: nada inventado con IA de video, que además es cara). La música manda: se detectan sus golpes y cada entrada, salida y transición cae en un golpe. Animación determinista (cada pieza tiene su lugar final; el código calcula entrada, rebote y orden). Costo por video: centavos (solo el guion con Groq y la voz, si se usa). Sin logos de terceros: solo la marca del cliente.

**Efectos variados, que elige la persona** (como hoy elige plantilla): una BIBLIOTECA de efectos con vista previa, y por video se elige un estilo (o «Automático», que elige el director según el tipo de mensaje). Primeros estilos:
- Póster collage que se arma y se desarma (el de la referencia).
- Letras con imagen adentro (máscara de texto) que entran y salen al ritmo.
- Tipografía en movimiento palabra por palabra (kinetic typography) sobre las fotos.
- Stop-motion de recortes de papel (pocos cuadros por segundo, piezas que «tiemblan»).
- Fotos de los slides con transiciones (barrido, zoom, deslizamiento, profundidad con la figura recortada).
Cada estilo es un preset de código (entradas, salidas, transiciones, sonidos por tipo de movimiento) sobre el mismo motor; sumar un estilo no toca el resto. Opciones aparte: música (biblioteca libre de derechos), voz en off con subtítulos palabra por palabra, duración.

**Piezas.** Agentes: guionista de video (LLM; ordena la historia gancho → tensión → revelación → cierre solo con afirmaciones verificadas), revisor (el actual), director de video/collage (código: qué pieza, dónde y en qué golpe), locutor (texto a voz, opcional), editor (render en el worker de SD3). Herramientas candidatas (gratis o casi; VERIFICAR licencias antes de usar): GSAP para la animación (ya lo usamos), detección de golpes local (librosa o aubio), rembg para recortar figuras, ffmpeg para el MP4, Whisper chico local para los tiempos de los subtítulos, texto a voz con Piper local o Cloudflare Workers AI, Lottie para stickers animados, música y efectos de bibliotecas libres de derechos (revisar la licencia de cada pista), Remotion solo si su licencia encaja. Inversión única: un kit de recursos de collage (papeles, cintas, sellos, garabatos, texturas) y 2-3 plantillas de póster, diseñados por un motion designer una vez.

**En el mismo lienzo en vivo** (decidido con Frank, 2026-12-07): el video se construye en el lienzo de siempre, que suma un modo video en 9:16. El guionista escribe la historia escena por escena; el director de collage, con su avatar, lleva cada pieza y la pega en su lugar (misma mecánica que la escena de la foto del director de arte); el revisor subraya y verifica cada frase; las miniaturas pasan a ser escenas. Al terminar, ▶ reproduce el ensayo completo con la música para verlo antes de aprobar. Al aprobar, el worker (SD3) hace el render final en MP4 cuadro por cuadro desde la MISMA línea de tiempo: lo que se vio es lo que sale. Diferencial de producto: el cliente ve a los agentes armar su video.

- [ ] Lienzo en modo video 9:16 (mismo componente `Lienzo`; las miniaturas pasan a ser escenas).
- [ ] Ensayo con ▶: reproduce el video armado con la música antes de aprobar.
- [ ] Contratos: eventos nuevos (escena, pieza colocada, golpe de música) en `contracts/events/`, con `validate.py` y las dos suites, como cualquier cambio de contrato.

- [ ] V0. Prueba aparte (sin tocar la plataforma): ~10 s con run_16f794a6, póster que se arma en ~6 golpes, se desarma y entra una frase con foto adentro de las letras.
- [ ] V1. Motor + primer estilo (póster collage) + exportar MP4 9:16 y 4:5 junto a la descarga del carrusel.
- [ ] V2. Biblioteca de efectos con vista previa y selector (los otros estilos) + música elegible.
- [ ] V3. Voz en off y subtítulos palabra por palabra.

### Sistema de diseño de la interfaz (2026-12-07, 9-10 tandas, intercaladas con SD1-SD3)

Pulido interno: no desbloquea ventas, pero hace que cada ajuste deje de ser a mano. Medido: `style.css` tiene 3903 líneas, 206 espaciados en px escritos a mano y 27 tamaños de letra distintos. En este orden (celular al final, sobre una base limpia):

- [ ] DS1. Tokens de espaciado y letra (2 tandas): escala de espaciado (4·8·12·16·24·32) y unos 6 tamaños de letra. Tanda 1: definir y aplicar al estudio. Tanda 2: Calidad, «Nuevo carrusel» y el resto, con capturas antes/después.
  - [x] DS1 tanda 1 (2026-12-07): tokens en `:root` (`--esp-05/1/15/2/3/4/5/6` = 2·4·6·8·12·16·24·32 px; `--letra-mini/chica/detalle/base/cuerpo/titulo/cifra` = 11·12·13·14·16·20·28 px) y aplicados al estudio (botones, agentes, lienzo, tarjeta del revisor, controles, miniaturas, escena de fotos, estudio, aprobación, descarga, texto para publicar): 176 valores. Regla al migrar: impares al paso más cercano; 10/14/20/28 redondean hacia arriba en el relleno y hacia abajo en huecos y márgenes. Fuera a propósito: escritura dentro del SVG, avatares, teléfono de las descargas y vista de exportación (son dibujo, no espaciado). Capturas antes/después iguales salvo ±2-4 px; «Director de arte» pedía 6rem de ancho.
  - [x] DS1 tanda 2 (2026-12-07): Calidad, «Nuevo carrusel», permiso de fotos, lecciones y base (`.app`, `h1`, selector): 153 valores. Suma `--letra-subtitulo` (18 px) y `--letra-hero` (56 px, la cifra principal de Calidad): nueve tamaños en total. Con el hueco de 8 px, «Subir» entraba al lado del selector de fuente y cortaba el nombre del archivo: el selector ocupa ahora su fila a propósito. Quedan fuera a propósito 12 espaciados y 4 tamaños que son dibujo (avatares, teléfono, texto del SVG, exportación) y la hoja impresa (en pt). En total, 390 usos de tokens.
- [x] DS2. Partir `style.css` por pantalla o componente (3 tandas, mecánico y sin cambios visuales; se verifica con capturas iguales): 1) base (tokens, reset, botones) + estudio y lienzo; 2) Calidad y aprendizaje; 3) «Nuevo carrusel», aprobación, descarga, impresión y borrar reglas muertas.
  - [x] DS2 tanda 1 (2026-12-07): `src/estilos/` con `base.css` (tokens, reset, app), `botones.css`, `agentes.css`, `lienzo.css` (lienzo, escritura, subrayado, tarjeta del revisor, avatares, controles, animaciones), `miniaturas.css` y `escena-foto.css`. `style.css` queda como punto de entrada con los `@import` EN ORDEN (el orden es cascada) más lo que falta partir. Verificado: el CSS compilado es idéntico byte a byte al de antes.
  - [x] DS2 tanda 2 (2026-12-07): `pestanas-aprendizaje.css`, `calidad-tablero.css`, `calidad-errores.css` y `calidad-lecciones.css`. Las tres primeras salen en orden (CSS compilado idéntico byte a byte); las lecciones estaban después del estudio y se adelantaron: el compilado tiene las mismas 578 reglas, solo cambia el orden, y no comparten clases con lo que quedaba en medio (no puede cambiar qué regla gana). `style.css` baja a 1383 líneas.
  - [x] DS2 tanda 3 (2026-12-07): `nuevo-carrusel.css` (con el permiso de fotos), `estudio.css` (barra, columnas, aprobación, agentes en vertical, resultado de la re-verificación), `avisos.css`, `exportar.css`, `descarga.css` e `impresion.css`, en orden (compilado idéntico). `style.css` queda en 20 líneas: solo los 16 `@import` en orden y la regla para mover reglas. Reglas muertas: de 323 clases, solo `.boton-secundario` (quedó de la tanda 3 de botones: «Ver N errores» había perdido su lugar en la grilla y en pantalla angosta; ahora apunta a `.boton`). «Retraer» pasó de `nuevo-carrusel.css` a `calidad-errores.css` (no comparte clases con lo que había en medio).
- [x] DS3. Catálogo de componentes (1 tanda): página `#/catalogo` (solo desarrollo) con botones por rol y estado, tarjetas, chips, avisos y semáforo.
  - [x] Hecho (2026-12-07): `#/catalogo` (`catalogo/Catalogo.tsx` + `estilos/catalogo.css`, sin enlace en la interfaz y cargado aparte con `lazy`: 4.7 kB que la app no descarga). Muestra colores, escalas de espaciado y letra, los 6 roles de botón en dos tamaños y sus estados (grande, deshabilitado, trabajando), tarjetas (panel, cifra principal con halo, descarga), etiquetas de grupo y chip, avatares e íconos, semáforo verde y rojo, las tres tarjetas del revisor y los avisos. Usa los componentes y clases reales: si algo se ve mal ahí, se ve mal en la app. Funciona en el servidor (localhost:8000/#/catalogo) y en Vite.
- [ ] DS4. Celular, el DT3 (3-4 tandas): 1) estudio en una columna (lienzo arriba, revisión y equipo debajo); 2) «Nuevo carrusel» y descarga con botones grandes para el dedo; 3) Calidad con tarjetas y gráficos apilados; 4) si hace falta, aprobación y barra de decisión fija abajo.
  - [x] DS4 tanda 1 (2026-12-07): estudio en una columna (< 1100 px). Ya se apilaba, pero el equipo quedaba al final (el código contradecía su comentario) y sus cinco fichas verticales ocupaban una pantalla. Ahora: carrusel → equipo como fila compacta de cinco (avatar arriba, nombre y estado centrados, letra mini, cortes por sílaba con `hyphens: auto` para «Termi-nado» a 360 px) → revisión y descarga. Probado a 360, 390 y 768 px sin scroll horizontal; escritorio igual (fichas de 220×62).
  - [x] DS4 tanda 2 (2026-12-07): `estilos/tactil.css` (último en `style.css`): con `pointer: coarse` todo lo que se toca mide ≥ 44 px (tokens `--boton-alto*` a 44; selectores, campos, desplegables, pestañas Instagram/LinkedIn, «Copiar», controles de reproducción y área de la barra de avance). Medido a 390 px con un script que lista lo tocable: antes 19 elementos por debajo de 44 px (el más chico, «Copiar», de 26), ahora ninguno (los radios de 13 px van dentro de tarjetas tocables enteras). «Nuevo carrusel»: plantillas en una columna bajo 520 px (en dos, descripción y chip se partían en tres líneas). Con mouse no cambia nada.
  - [x] DS4 tanda 3 (2026-12-07): Calidad en el celular. Ya se apilaba, pero había un error real: abrir «Ver los datos» (tabla de 7 columnas) ensanchaba la página a 678 px y la tarjeta de lecciones tapaba «Mostrar errores». Arreglo: `.bento > * { min-width: 0 }` (una celda de grilla crece con su contenido por defecto) y la tabla dentro de `.tabla-desplazable`. «Detalle de errores» bajo 520 px: cada error es una tarjetita (estado, agente, tipo y slide con rótulo de `data-etiqueta`; debajo el texto entero y el run) en vez de 6 columnas con «Qué dijo el revisor» cortado. Probado a 390 px: 390 de ancho con todo abierto.

### Prioritario: design thinking (evaluación del 2026-12-07, nota 7/10)

Fuerte en definir, idear y prototipar; flojo en empatizar y testear (todo lo prueba un solo usuario). Para llegar a 9:

- [ ] DT1. Probar con 3 a 5 personas reales: darles una fuente y pedirles «hacé un carrusel y publicalo» sin ayuda, mirando dónde se traban. Es lo que más sube la nota (no requiere código).
- [ ] DT2. Primer uso guiado: hoy la pantalla de inicio da por sentado que sabés qué es una fuente, un run o el semáforo. Falta un ejemplo precargado o tres pasos de bienvenida.
- [ ] DT3. Celular: quien publica en Instagram vive en el teléfono, y la app está pensada para escritorio.
- [ ] DT4. Medir el uso: registrar en qué paso abandona la gente, cuánto tarda en aprobar y qué edita más.
- [ ] DT5. Accesibilidad: una auditoría completa de teclado, lector de pantalla y contraste. Hay buena base, pero nunca se auditó entera.

Hito «se puede vender»: F5 ✅ · P1 ✅ · **P2 persistencia** ❌ · **P4 editar después de aprobar** ❌. Después, Fase 3 (demo pública).

1. **P2 persistencia** — destino: **OCI Object Storage** (pedido de Frank: todos los datos de la plataforma van a OCI).
   - [x] P2a (2026-12-07): `app/almacen` (interfaz `guardar/leer/listar`, pensada como Object Storage: objetos enteros, sin append; `AlmacenLocal` con escritura atómica). Cada run es `runs/<run_id>/run.json` + `runs/<run_id>/imagenes/<ref>`; se guarda al esperar la decisión, al terminar y al apagar. `obtener_o_cargar` lo recupera después de un reinicio, de solo lectura (eventos, informe, fotos y descarga); uno que quedó abierto vuelve como interrumpido con un motivo claro. En la pantalla, un run que no existe dice «Este carrusel ya no está en el servidor…» en vez del error técnico. Probado reiniciando el servidor: 32/32 eventos.
   - [ ] P2b: `AlmacenOCI` (mismo patrón de autenticación que `servidor_objeStorageOracle.py`: Instance Principal en OCI, API key por variables o archivo de config en local), `ALMACEN=oci`, `OCI_BUCKET_NAME`, prefijo propio de la plataforma; `oci` en requirements; tests con un cliente falso.
   - [ ] P2c: métricas, rechazos, lecciones y fuentes subidas al almacén (un objeto por run o por registro, sin .jsonl).
   - [x] Retomar un run que esperaba la aprobación (2026-12-08): el run.json guarda también la resolución; al cargarlo, si pidió la aprobación y nadie decidió, se reanuda la espera (`reanudar_aprobacion`) y se puede aprobar, editar o rechazar. Re-verificar y el asesor responden 409 con el motivo (su material no sobrevive al reinicio) y la pantalla los oculta con un aviso (`reanudada` en el informe). Un apagado ordenado ya no lo marca como fallido. Arreglada de paso una carrera: dos guardados del mismo run podían terminar al revés y el viejo pisaba al nuevo (ahora se escriben en orden). Probado con `run_73402843`: reinicio forzado y vuelve esperando.
2. **P4 edición después de aprobar**: cambiar un texto o una foto y volver a descargar sin rehacer el run.
3. Chicos:
   - [x] Sistema de botones tanda 3 (2026-12-07): los botones de texto que quedaban sueltos usan `.boton` + un rol (SPEC §11). Calidad: «Aprobar» lección principal, «Descartar»/«Revocar» peligro, «Ver N errores»/«Mostrar más»/«Reintentar»/«Limpiar filtros» secundaria, «Deshacer»/«Retraer»/«Sin filtros» sutil. Permiso de fotos: «Sí» principal (gradiente aurora), «No» secundaria, «Cambiar» sutil. «← Nuevo carrusel» sutil con borde de pastilla; «Conectar al run» principal. Fuera de `.boton` a propósito: controles propios (reproducción, pestañas, miniaturas, semáforo, destinos de descarga, subir archivo, Generar).
   - [x] M4 «Imprimir reporte» (2026-12-07), ver abajo.
   - [x] Títulos contenidos (2026-12-07): `comprobar_titulos_repetidos` también marca un título que contiene entero a otro (≥ 3 palabras seguidas, como en run_16f794a6: «El ruido se desvanece» y «El ruido se desvanece, queda tu espacio»).
   - [x] Logs visibles: ya estaban (`main._configurar_log`).
   - [x] Texto para publicar (2026-12-07): debajo de las descargas, «Texto para publicar» por red (Instagram / LinkedIn) con «Copiar». Lo arma el CÓDIGO (`lienzo/textoPublicar.ts`) con los textos finales verificados del carrusel: gancho, un punto por slide de desarrollo, CTA, invitación a deslizar (frase fija por idioma) y fuente con licencia; LinkedIn suma el título del documento. Respeta los topes (2.200 / 3.000; título 100). Sin LLM: no puede inventar.
   - [x] Recarga por versión también ante un build nuevo del front (2026-12-07): una pestaña vieja no mostraba «Texto para publicar» porque solo se comparaban los contratos. `GET /api/version` publica además `pagina` (el `index-<huella>.js` que sirve el servidor) y la pestaña la compara con la suya (`import.meta.url`); en desarrollo con Vite no compara. El teléfono de LinkedIn cuenta los slides del run (decía 1/5).
4. Abiertos de calidad (abajo): A6.4 (lo comprobable pasa a regla de código), F4 crítico visual, prefiltro del revisor (solo si hace falta).

## Principio: el LLM solo donde hace falta juicio de lenguaje (2026-11-23)

Todo lo que no requiera un LLM se resuelve con código; así bajan las llamadas y la espera del limitador, que en el run medido era cerca del 93 % del tiempo total (y en `run_6367a164` representó 52.2 s de 80.6 s).

- **Solo código:** carga de fuentes, extracción de PDF, OCR, fragmentado, director de arte (plantilla, fondo, ajuste de texto), `verificar_hechos`, `revisor_codigo` (citas literales y cifras), orquestador, eventos, límites, sello y render.
- **Con LLM:** estratega (qué ideas y qué gancho por slide), redactor (textos cortos con cita literal), revisor de fidelidad (solo los casos que `revisor_codigo` no puede decidir), reescritura del ciclo de corrección. Opcional: visión para desempatar qué foto va a qué slide.
- **Cascada de modelos Groq:** `openai/gpt-oss-120b` → `openai/gpt-oss-20b` → `qwen/qwen3.8-27b` (qwen al final y con log de cualquier falla de modo JSON; ya verificado con `json=True` y `finish=stop` en `run_6367a164`). Decisión pendiente de Frank: si el revisor puede saltar de modelo solo cuando el suyo no tiene cupo (queda en el log con `fallback=True` y el modelo que verificó) o se mantiene sin fallback como en el spike v3b.
- **Ciclo de corrección y chequeo de cifras:** cada corrección reescribe el slide completo reutilizando `redactor.md` (~3.4k tokens por slide corregido entre redacción/corrección y re-revisión). Revisar falsos positivos de cifras (`mayor` en `revisor_fidelidad.py`) y hallazgos persistentes entre rondas (`h4` en `run_6367a164`) para evitar rondas extra.
- La mejora de velocidad (de ~365 s a 30-60 s) es una **estimación** hasta medirla con el log de tiempos; el techo real lo fija el TPM de la cuenta de Groq.

## LangGraph: cuándo entra

LangGraph entra en la **Fase 2, después de que existan el revisor y el ciclo de corrección**, y no antes: mientras el flujo es lineal (estratega, redactor, director de arte) un grafo solo añade capas. Reemplaza únicamente el pegamento del orquestador: cada agente actual (`generar_brief`, `redactar_slide`, `componer_carrusel`, revisor) se envuelve como un nodo, y el ciclo revisar, corregir y re-revisar pasa a ser una arista condicional con tope de 3 rondas. El contrato de eventos, `ClienteLLM` (limitador y fallback), el emisor SSE y los tests existentes no cambian, y solo se agrega la dependencia `langgraph`. Se activa con `ORQUESTADOR=grafo`, con `lineal` como valor por defecto, y se da por válido cuando una prueba de paridad con cliente falso produce la misma secuencia de eventos en ambos modos.

**Estado (2026-11-22):** el revisor y el ciclo de corrección ya existen en el orquestador lineal (`orquestador_real.py`), así que la condición de entrada se cumple. Todavía no se empezó `grafo.py`. Decisión pendiente: hacerlo ahora o esperar al HITL real, porque hoy `aprobacion_solicitada` no pausa nada y el grafo aportaría poco sin esa pausa (el grafo sí se justifica con la espera de la persona, vía interrupt).

## Checklist de la Fase 0

- [x] Esquema de entrada en `contracts/input` con ejemplos válidos e inválidos
- [x] Sobre de eventos y catálogo 0.1 (15 eventos)
- [x] Secuencia grabada válida contra el esquema
- [x] Ficha de plantilla definida (`card.json` de la plantilla de pasos)
- [x] Kit de marca del MVP definido
- [x] `template.svg` renderizable de la plantilla de pasos
- [x] Reglas del canal acordadas: SSE, reanudación por `seq`, validación (pruebas de reanudación e idempotencia diferidas al reductor del frontend, Fase 1)
- [x] Caso estrella elegido y licencia confirmada (Scrum Guide 2020, CC BY-SA 4.0; ver `docs/licencias.md`)

## Checklist de la Fase 1

- [x] Paso 1: tipos, estado y reductor (`frontend/src/timeline`)
- [x] Paso 2: validación con ajv y carga de la grabación (`frontend/src/lib`)
- [x] Paso 3: ordenador por `seq`, reloj inyectable y reproductor
- [x] Paso 4a: ajuste de texto, fondo, sello, carga de plantilla, componente `Lienzo`, avatares vivos y mesa de agentes
- [x] Grabación `b5_cifra_inventada` con 24 eventos (un `colocar_fondo` por slide, fondo `#1E1B4B`) y pruebas alineadas
- [x] Tarjeta de hallazgos del revisor montada y verificada en pantalla
- [x] Paso 4b: controles definitivos (reproducir/pausar, reiniciar, velocidad 1x/2x/3x, seek) y tira de miniaturas (clic en la miniatura salta al primer evento que le da contenido a ese slide; slides sin contenido, ni eventos ni campos calculados, atenuados y no clicables)
- [x] Slide de fuentes y sello accesible a mano (2026-11-18): la miniatura se habilita con campos calculados (atribución, licencia, sello) aunque ningún evento la active; la selección se suelta al llegar un evento nuevo, al reiniciar o al mover el tiempo (`slideManual.ts`)
- [x] Retoques visuales: margen entre la tarjeta de hallazgos y el indicador de progreso; texto legible en la burbuja del revisor
- [x] Segunda grabación, más completa, para el video (cerrada: el video de demostración ya está hecho con `b5_cifra_inventada`)
- [x] Criterio de salida: grabar el video del lienzo

## Checklist de la Fase 2

### Hecho

- [x] Modo Servidor en el lienzo (2026-11-18): conexión por SSE a `/api/runs/{run_id}/eventos`, estado de la conexión visible y error claro si el run no existe
- [x] Verificado a mano en pantalla (2026-11-18), con servidor y con grabación local: sello 2 de 2 en el slide de fuentes, reiniciar con el flujo terminado, pausar con el flujo en curso (el contador se detiene y el total sigue creciendo) y run inexistente
- [x] Paso 1: orquestador, POST /api/runs, SSE en vivo y run_error (19 nov, 254 tests)
- [x] Paso 2, tramo 1: cargador de fuentes con OCR
- [x] Paso 2, tramo 2: cliente Groq con fallback y limitador de tokens (75 passed, 1 skipped)
- [x] Paso 2, tramo 3 (tandas 8A a 8D): estratega, redactor, director de arte y revisor (código y fidelidad) reales, con el ciclo de corrección y el sello calculado por código (`orquestador_real.py`, `sello.py`); probados con agentes falsos
- [x] Tanda 8E-1: contexto del modo real (`MODO_RUN`, `contexto_real.py`: cliente Groq y kit de marca construidos una vez al arrancar)
- [x] Tanda 8E-2 (2026-11-22): `POST /api/runs` despacha relleno o real, lifespan en `main.py` con cierre ordenado, `test_rutas_modo_real.py` y `test_lifespan_modo_real.py` (6 passed)
- [x] Tanda 8F (2026-11-22): tope global por run (`RUN_TIMEOUT_SEG`, 600 s, corta con `run_error`) y `aprobacion_solicitada` emitida siempre antes de `run_finalizada` (el run no espera a la persona); `test_orquestador_real.py` 21 passed
- [x] Tandas 9A y 9B-1/9B-2 (2026-11-22): reintento del redactor y memoria del modo JSON por modelo; `run_error` corta el SSE con tope de 20 reconexiones; fichas de agentes a "Terminado" o "Sin intervención" al cerrar el run (verificado en pantalla)
- [x] Arreglo de citas del redactor (2026-11-22, commit 30774b1): regla de copia exacta en `redactor.md`, `validar_ultimo` en `pedir_json` y descarte de citas no literales en el último intento
- [x] Frontend 9B-3 (2026-11-22): cierre de avatares (burbuja de cierre 3 s y vuelta a reposo) y `runFallido` conectado a `conexion === "error"`; `tsc` limpio, 247 tests
- [x] Primer run real de punta a punta (2026-11-22, `guia_scrum_sintetica.txt`, Groq): 82 eventos con ciclo de corrección, pero ~8 min (cerca del tope de 600 s); suite 745 passed, 1 skipped
- [x] Tanda 10A (2026-11-22): medición de tiempos por agente y por llamada a Groq (`cliente_llm.py`, `orquestador_real.py`, `test_medicion_tiempos.py`); 751 passed, 1 skipped. Hallazgo: las llamadas duran 1 a 5 s, pero casi todo el run es espera de cupo del limitador, y estratega y redactor caen en `fallback=True`
- [x] Prueba de `qwen/qwen3.8-27b` en modo JSON y diagnóstico de rondas en `run_6367a164` (2026-11-23): respuestas `json=True` / `finish=stop` confirmadas; detectados 52.2 s de espera de cupo (`corrector_3` y `revisor_2`), ~3.4k tokens por slide corregido y persistencia de hallazgo de cifra `h4` en slide 4

### En curso: tanda 2 (velocidad)

- [x] Reserva de tokens realista por rol en el limitador (revisor ~1.700, redactor ~2.700) en lugar de entrada + `max_tokens` completo — Hecho: `_salida_estimada` calibra la salida por rol y por frase (A1, 2026-12).
- [x] Revisar `GROQ_TPM` en `config.py` contra el límite real de la cuenta — Hecho: `GROQ_TPM` y `GROQ_TPM_POR_MODELO` por modelo.
- [x] Cascada de tres modelos con ventana propia por modelo (ver principio arriba); decidir si el revisor puede saltar de modelo — Hecho: cascada por rol con ventana propia por modelo; el revisor usa su propia cadena (gpt-oss) y nunca cae al modelo del redactor.
- [x] Probar `qwen/qwen3.8-27b` con una llamada real en modo JSON antes de confiar en él como tercer escalón (verificado en `run_6367a164`)
- [ ] Prefiltro del revisor en código: el LLM solo ve los casos que `revisor_codigo` / `verificar_hechos` no pueden decidir
- [ ] Evaluar el chequeo de cifras (`mayor` en `revisor_fidelidad.py`) y el disparo/agrupación en `ciclo_correccion.py` / `redactor.md` para reducir falsos positivos y rondas extra
  - [x] Códigos (2026-12-08, `run_843635e2`): «E11» se comparaba como «la cifra 11» (la fuente dice E611: el rojo era correcto, el aviso confundía, y un «11» suelto en la fuente lo habría tapado). Ahora un código de letras y número se compara entero (tolera «E 66» y «E-66») y el aviso dice «el código E11».
- [x] `reasoning_effort` bajo en los modelos gpt-oss (ya aplicado en `config.py` y `EXTRA_REVISOR`; verificado el 2026-11-25)
- [x] Loguear por qué estratega y redactor caen en `fallback=True` — Ya estaba: la línea `LLM ...` del log trae `salto=` (en `run_843635e2`, `salto=cupo`: el TPM del modelo principal lleno)
- [x] Mejorar los estados de espera en el lienzo (hoy Estratega "Planificando…" y Revisor "En espera" quedan desactualizados durante la espera de cupo) — Hecho: `AvisoEspera` + `useSilencioLargo` (relevo del agente que espera cupo).
- [x] Límites de Groq verificados en la consola (2026-11-25): 8K TPM, 30 RPM y 200K tokens por día en `qwen/qwen3.8-27b`, `gpt-oss-120b` y `gpt-oss-20b`; `GROQ_TPM=8000` es correcto, así que la espera de cupo es real y el único camino es gastar menos tokens por run (~27K en `run_d95dcd67`, unos 7 runs completos por día y modelo)
- [x] Medición de dos runs reales (2026-11-25): `run_d95dcd67` en 71.7 s (51 s de espera de cupo, 45 s solo en `qwen` con el 20b también lleno) y `run_a3f9cf5c` en 14.8 s (sin espera, una sola ronda de corrección; no es comparable). Sin esperas un run cuesta unos 15 s de trabajo real
- [x] Cadena del redactor `qwen → gpt-oss-20b → gpt-oss-120b` (commit `a0f1daf`): el 120b entra solo si los otros dos no tienen cupo, y rompe la independencia con el revisor solo en ese caso (log con `fallback=True`). Se quita con `GROQ_FALLBACK_REDACTOR`. Falta confirmarlo con 2 o 3 runs seguidos que saturen la ventana
- [x] Repetición animada de un run guardado (2026-11-25): un run terminado se abría de golpe, sin animación. `GET /api/runs/{id}/eventos?ritmo=1|2|3` reenvía los eventos guardados con su brecha original (tope `BRECHA_MAX_SEG`) dividida por el ritmo; sin el parámetro nada cambia. En modo Servidor los botones 1x/2x/3x reconectan pidiendo ese ritmo (`emisor.py`, `rutas.py`, `fuenteEnVivo.ts`, `App.tsx`; 793 tests del backend y `fuenteEnVivo.test.ts` 21 passed)
- [x] Diagnóstico de la espera (2026-11-25, `run_480b9626` y `run_3f203c23`): la espera de ~50 s cae en `revisor_2` porque los tres modelos se llenan a la vez (la primera pasada del revisor usa ~8.3K tokens y los correctores saltan al 20b). Un run gastaba ~27K tokens y los tres modelos permiten ~21.6K por minuto con `GROQ_MARGEN=0.9`: un run entero no entraba en un minuto. Subir el margen a 0.95 no ayudó (68.9 s) y se descartó; el `.env` sigue en 0.9
- [x] Caché de Groq verificado (2026-11-25): la documentación dice que los tokens cacheados no cuentan contra el TPM, pero con esta cuenta los tres modelos devuelven `cached_tokens` vacío, así que el limitador cuenta bien. El prompt fijo pesa ~813 de los ~1.100 tokens de entrada de cada llamada, y el supuesto de que el redactor «aprovecha el caché» yendo slide por slide hoy no se cumple
- [x] Revisor agrupado (2026-11-25): `LLM_REVISOR_SLIDES_POR_LLAMADA=3` revisa varios slides en una llamada con formato `{"slides": [...]}`; cada slide conserva sus fragmentos y su cita se ubica solo en ellos. Un slide omitido o ilegible se revisa solo en otra llamada (nunca tumba el run). Primera pasada: de 5 llamadas y ~8.3K tokens a 2 llamadas y ~5.8K. `run_93613b0a`: **13.2 s** sin espera (~17.4K tokens por run). Un run lanzado segundos después de otro (`run_f65997ee`) sigue esperando ~52 s: con 8K TPM por modelo entra un run por minuto, y eso es un límite de la cuenta, no del código
- [ ] Prefiltro del revisor en código y recorte de `redactor.md`/`revisor.md`: solo si hace falta más de un run por minuto o el run con 3 rondas de corrección vuelve a pasar los ~21K tokens
- [x] Medir el run completo (2026-11-30; los INFO de `app.*` ahora se ven con `LOG_NIVEL`, antes uvicorn los tapaba): `run_505d9e83` y `run_3cdd91fe` (Geométrica + CTRL_BROCHURE con fotos) piden la aprobación a los **~2 min, estables entre runs**. Reparto de `run_3cdd91fe`: carga + OCR ~15 s, estratega + redactor ~6 s, fotos ~23 s (21 s son la pausa a propósito de 3.5 s por foto para la animación), revisor + corrección ~60 s de los que **52 s son espera de cupo**: 17 llamadas y **~30K tokens** (redactor 16.4K con las correcciones, revisor 13K) contra ~24K por minuto entre los tres modelos. Bajar de ~20K tokens por run es lo único que quita esa espera

### Para retomar (anotado el 2026-11-27, noche) — EMPEZAR POR AQUÍ (seguimos mañana)

Dónde quedamos (todo pusheado hasta `cf2db64`). Pruebas: backend 1221, frontend 330, `validate.py` OK.
- ✅ UX Paso 2 (barra de decisión fija: semáforo de puntos con salto al slide + recuento + Asesor/Rechazar/Aprobar con jerarquía) y ✅ UX Paso 3 (revisión como tarjeta: Problemas → Campos → Acciones).
- ✅ Paleta: primero tokens semánticos 2026 (índigo); DESPUÉS Frank eligió la paleta DEFINITIVA «aurora» (tinta + gradiente magenta→violeta→cian) con una captura — usarla SIEMPRE (memoria `paleta-2026`). La familia Geométrica ya está en aurora.
- ✅ Familia Geométrica (tanda 9): 9b base solo texto, 9c huecos de foto rómbicos (slides 1–5), 9d-1 variantes de paleta (aurora/solar/bioma; remapean solo los acentos). Verificada EN VIVO con `run_0a008482`.
- ✅ UX extra: al topar las 3 re-verificaciones la tarjeta guía a decidir (no deja botones muertos); aviso en rojo de por qué «Aprobar sin visto bueno» está deshabilitado.

Seguir por aquí (orden recomendado):
0. **Design thinking sobre los botones (pedido de Frank el 2026-11-27)**: que tocar los botones sea fácil e intuitivo en toda la experiencia (barra de decisión, revisión del slide, asesor). Revisar jerarquía, estados (habilitado/deshabilitado con el porqué visible), rótulos claros, foco/orden y que nunca quede un botón «muerto» sin salida (como pasó con el tope). Aplicar UX/UI + design thinking antes de seguir sumando pantallas.
1. ✅ UI (barra/paneles) a la paleta aurora (tokens `:root` + filo de gradiente en la barra; semáforo intacto). Commit `91362df`.
2. ✅ 9d-2 variantes de composición de Geométrica (a: rombos / b: hexágonos): solo cambia la silueta de los huecos; texto y fotos fijos. Test espejo del de Cápsula. Commit `f973860`.
3. A6: aprendizaje a partir de rechazos y excepciones (`backend/datos/rechazos.jsonl`).
   - ✅ A6.1: `agentes/lecciones.py` — destilar rechazo/excepción → lección candidata, tope por agente, cargar/guardar en `datos/lecciones.json` (fuera de Git). Commit `e391199`.
   - ✅ A6.2: estratega, redactor y revisor aceptan las lecciones APROBADAS en la parte VARIABLE del prompt (nunca en el system → no rompe el caché); cableado en el orquestador vía `bloques_por_agente`. Commits `5cea6af`/`668bccb`/`57f4901`/`a4db375`.
   - ✅ A6.3: capa de servicio (`reconciliar`/`decidir` con tope y `CupoLleno`) + endpoints `GET /api/lecciones` y `POST /api/lecciones/decidir` (aprobar/descartar/revocar). Lector `leer_rechazos`. Commits `c0d3097`/`904ce11`. El ciclo de A6 ya cierra por API.
   - [ ] A6.4 (lo que falta de A6): UI para revisar/aprobar candidatas (hoy se hace por API/curl); «lo comprobable pasa a regla de código» (frase prohibida, límite → regla determinista); medir si el error se repite entre runs.
4. Menores: mejorar cómo CITA el revisor para bajar los rojos por paráfrasis sin relajar el semáforo (confirmado en vivo: slide 4 de Scrum en rojo aunque el contenido es correcto); redacción marketinera; las alertas del asesor caducan por slide y no por campo. El asesor (Cloudflare) tarda ~1 min a propósito (a pedido, modelos grandes + cascada) — se dejó así.

---
### Para retomar (anotado el 2026-11-27, tarde)

Dónde quedamos (todo pusheado hasta `7b0bd81`):
- ✅ A4.2 (asesor en pantalla), ✅ A5 completa (A5.1a lazo+endpoint, A5.2 botones, A5.1b arreglo del semáforo), ✅ prueba real con Groq (`run_ae45df0e`): fidelidad por frase, semáforo por código, re-verificación rojo→verde confirmada.
- ✅ UX Paso 1 (una sola edición: editar texto solo en la revisión del slide).
- ✅ Robustez del revisor: una respuesta mala (JSON roto / cupo) ya NO tira el run; degrada a «sin verificar» → requiere_humano. Encontrado en el run real (el error «El modelo no devolvió una respuesta válida»).

Seguir por aquí (orden recomendado):
1. UX Paso 2: barra de decisión fija abajo (semáforo compacto con salto al slide rojo + Asesor + Aprobar/Rechazar) con jerarquía de botones (primaria llena, rechazar outline-rojo, resto neutras).
2. UX Paso 3: la revisión del slide como tarjeta ordenada (problemas → campos → acciones).
3. A6: aprendizaje a partir de rechazos y excepciones (`backend/datos/rechazos.jsonl`).
4. Tanda 9 de estilos: familia Geométrica (maqueta aprobada).

Menores vistos en los runs reales (no bloquean): redacción algo marketinera (títulos tipo «Domina Scrum en 4 pasos», «Inscríbete ahora») y 2/6 rojos por paráfrasis sin cita literal → mejorar cómo cita el revisor sin relajar el semáforo. Y: las alertas del asesor caducan por slide, no por campo — Hecho (`31f535e`): caducan solo si se reescribe SU campo (`semaforo.py`, test `test_la_alerta_caduca_solo_si_se_reescribe_su_campo`).

Menores: redacción (portada con frase rara, títulos repetidos); el conteo por slide del revisor no se ve en un arranque normal (la app no configura el registro INFO); burbuja de Tipografía; run real que cubra la pausa tras la última foto; pendientes de fotos y animaciones de la sección del 2026-11-25.

Cómo levantar todo (modo real con LLM): backend desde `backend/` con `MODO_RUN=real FOTOS_LICENCIA="Uso autorizado por el titular" ../.venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000`; lienzo con `npm run dev` desde `frontend/` (:5173). Lanzar un run: `POST /api/runs` con la entrada (ejemplo en `contracts/input/examples/valido_minimo_todo_auto.json`; fuente de prueba `guia_scrum_sintetica.txt`). Claves en el `.env` de la raíz (Groq y, para el asesor, `CLOUDFLARE_ACCOUNT_ID` y `CLOUDFLARE_API_KEY_TOKEN`). Nota: los runs viven en memoria; reiniciar el backend los borra. Al cierre del 2026-11-27 (tarde) se apagaron backend y lienzo.

### Para retomar (anotado el 2026-11-26)

Dónde quedamos: van 8 de las 9 tandas de «Estilos y plantillas» (más abajo, con el detalle). La Cápsula azul funciona en vivo con fotos en píldora, arco y círculo, fondo celeste `#BBDEFF`, tipografía, especialidades visibles y recortes que no cortan cabezas. Último run de prueba aprobado por Frank: `run_68b4a97e` (los runs viven en memoria: se pierden al reiniciar el backend).

Lo que sigue:
- [x] Run real en la B (2026-11-26, `run_2c314df9`, celeste): la escena de la foto toma la forma de cada silueta y los 5 slides salen con su foto; la cabeza del slide 4, completa. Si una cara cae en los slides 2 o 3, revisar que sus curvas grandes no la rocen (en el folleto de prueba ahí van edificios). En la paleta celeste el título azul queda al límite (4,7 de 4,5 mínimo): no oscurecer más ese fondo
- [x] 9, familia Geométrica (diagonales y rombos; maqueta aprobada) — Hecho: `ig_carrusel_pasos_geometrica_6slides` en el catálogo.
- [x] Fidelidad: ningún slide con texto pasa sin veredictos (2026-11-26). Visto en `run_2c314df9`: los slides 1 a 3 (primer grupo de una llamada) volvieron sin afirmaciones y el run dio «aprobada», sello 4 de 4. Ahora el slide vacío se verifica otra vez por separado y, si sigue vacío, abre un hallazgo «mayor» con responsable `estratega` (nadie lo corrige solo: el run pide una persona). Una afirmación ajena al texto del slide no suma al sello (`es_del_texto`: la mitad de sus palabras con contenido tiene que estar en el slide); si abre un hallazgo, se conserva. El log dice cuántas llegan y cuántas cuentan por slide. Sin cambios de contrato; 1062 tests de backend
- [x] Arreglo probado con un run real (`run_515f388f`, 2026-11-26): la ronda 1 verificó los 5 slides y se descartaron 12 afirmaciones que no estaban en su slide (nombres de modos, carretera E66, colegios) y habrían podido inflar el sello. Tres (modos CREATE, RECHARGE y CONNECT) son dudosas: el slide 4 dice «crea, recarga o conecta». Ningún slide volvió vacío, así que el reintento solo está probado con tests
- [x] El conteo por slide del revisor es `log.info` y la app no configura el registro: en un arranque normal no se ve (tampoco el resumen de tiempos de `_Medidor`) — Hecho: `main._configurar_log` muestra `app.*` desde `LOG_NIVEL`; en `servidor.log` se ven el conteo del revisor y el «Resumen de tiempos» de cada run.
- [x] Redacción (`run_515f388f`): los slides 2 y 3 terminan con el mismo título — Hecho (2026-12-07): `comprobar_titulos_repetidos` en `revisor_codigo` abre un hallazgo «variedad» mayor sobre el slide que repite y el redactor lo reescribe (visto también en run_79f99369).
- [x] Límites del arreglo: si un slide trae solo ALGUNAS de sus afirmaciones, no se detecta; la comparación es por palabras, no por significado — Ya resuelto por A1 (`bac8fe6`): el código numera las frases de cada slide y el revisor solo las juzga; una frase sin veredicto se pide otra vez por separado y, si sigue sin juicio, abre `hallazgo_sin_verificar` (mayor, lo mira una persona). Revisado el 2026-12-08.
- [x] Calidad de texto vista en `run_2c314df9` (revisar con Frank): el subtítulo de la portada termina en «el refugio que deseas final» y el cuerpo del slide 4 casi repite el del 2 — Hecho (2026-12-08): `comprobar_cuerpos_repetidos` en `revisor_codigo` (≥ 60 % de las palabras con contenido del cuerpo más corto en otro, mínimo 5) abre un hallazgo «variedad» mayor sobre el slide que repite; regla 14 del redactor: frases completas, sin palabras sueltas ni etiquetas.
- [x] Opcional: espaciar el arte para que se vea la burbuja de Tipografía (suma segundos al run; consultar antes) — Hecho (2026-12-08): el director de arte pausa `ARTE_PAUSA_SEG` (1,2 s) al pasar de un slide al siguiente, solo en la composición inicial; suma ~6 s. Visto en `run_843635e2`: un slide cada 1,2 s.
- [x] Opcional: probar un run real que cubra la pausa tras la última foto (cubierta por test) — Hecho (2026-12-08, `run_843635e2`, folleto CTRL): 5 fotos cada 3,5 s y el revisor recién habla 8,6 s después de la última, así que su escena (~3,15 s) termina entera.

Pedir la Cápsula: la interfaz todavía no permite elegirla; se envía `diseno.plantilla = {"modo": "fijo", "valor": "ig_carrusel_pasos_capsula_6slides"}` en `POST /api/runs`. En modo auto sale la plantilla oscura. Los colores de un run quedan grabados en sus eventos: un cambio de color solo se ve en runs nuevos.

La plantilla Cápsula se generó con un script temporal fuera del repo: de aquí en adelante `templates/catalog/ig_carrusel_pasos_capsula_6slides/` (SVG y ficha) es la fuente de verdad y se edita a mano.

Al verificar en el navegador, capturar la pantalla COMPLETA (así se detectó que el CSS de la plantilla pisaba el de la app). Cómo levantar todo: ver la sección del 2026-11-25, justo debajo.

### Plan «Aprobación con criterio y aprendizaje» (acordado el 2026-11-26, unas 6 tandas) — VA ANTES de la familia Geométrica

Pedido de Frank: poder rechazar, con un agente que ayude a decidir, corrigiendo hasta tener el visto bueno, y que cada rechazo sirva para que el agente no lo repita. Decisión de Frank sobre el semáforo en rojo: **opción B** (se puede aprobar escribiendo el motivo y queda marcado como «aprobada por una persona, sin visto bueno»).

Principio: la luz verde la decide el CÓDIGO (todos los textos verificados, sin hallazgos abiertos y ediciones re-verificadas). El asesor (LLM, de un modelo distinto al redactor) explica y puede frenar, pero no pone en verde lo que está en rojo. La persona puede rechazar siempre.

- [x] A1. Cerrar el hueco de las frases cambiadas. PROGRAMADO (2026-11-26), falta el run real (Frank lo dejó para el final): `app/agentes/frases.py` separa cada campo en frases y el revisor solo devuelve el número y su juicio (el texto del evento lo pone el código, así no puede reformularlo). Frase sin veredicto: se pide el slide una vez más (sin pisar lo ya juzgado) y, si falta, hallazgo «mayor» que la muestra. Reemplaza el filtro por palabras. Sin cambios de contrato; 1081 tests de backend. Límites: el modelo puede juzgar mal; una abreviatura rara puede unir dos frases (no se pierde texto). Medir en el run real cuántos parciales, rondas y tokens aparecen — Hecho: `frases.py` en uso en todos los runs reales desde entonces.
- [x] A2. Botón Rechazar (2026-11-26): evento `rechazada` (catálogo 17) con motivo obligatorio y, opcionales, agente que falló, slide y qué debía hacer; el run termina «rechazada» sin `aprobada`. Cada rechazo se guarda como una línea en `backend/datos/rechazos.jsonl` (`RECHAZOS_ARCHIVO`; fuera de Git) con textos, veredictos y hallazgos del momento; si el disco falla, el rechazo vale igual y se avisa. 1100 tests de backend y 318 de frontend; probado en navegador sin LLM (textos de relleno y el cierre real)
- [x] A3. Semáforo y excepción B (2026-11-26): `runs/semaforo.py` pone en rojo un slide con hallazgo mayor o bloqueante abierto, frase «no verificada», texto sin veredicto sobre su versión actual o edición a mano (y todo el run sin fuente verificada); los menores son avisos. El servidor bloquea con 422 la aprobación en rojo sin `excepcion`; con ella el run termina `aprobada_sin_visto_bueno` y se guarda en el registro (`tipo: excepcion`). El panel muestra el informe (`GET /api/runs/{id}/informe`). Los tests ya no pueden escribir en el registro real (una prueba lo hizo una vez; se borró esa línea). 1125 tests de backend y 324 de frontend; probado en navegador en rojo y en verde con veredictos simulados
- [x] A4.1. Asesor en el backend (2026-11-26): `agentes/asesor.py` + `cliente_asesor.py` en Cloudflare Workers AI (Gemma 4 26B, respaldo Llama 3.3 70B), evento `asesoria` (18), alertas que ponen en rojo y se acumulan hasta reescribir, `POST /api/runs/{id}/asesor`, máximo 3 consultas por run. 1157 tests de backend. Probado con el asesor real sobre un carrusel inventado (fuente en inglés, 12 frases, 6 con error, UNA corrida): Gemma 6/6 sin falsas alarmas en 48 s; Llama 5/6 con 1 de más en 16 s (se le escapó el título reformulado). Falta probarlo sobre un run real. (Antes: OpenRouter, Gemma con 429 y Nemotron bloqueado por privacidad)
- [x] Miniaturas para revisar (2026-11-27, pedido de Frank): antes un clic rebobinaba la reproducción hasta que el slide empezaba a tener contenido (se veía vacío y apagaba las demás). Ahora muestra el slide como está mientras el run sigue por detrás, sin avatares ni tarjetas encima, con los problemas del revisor y, tras pedir la aprobación, el color y los motivos del semáforo; «Volver al directo» o cualquier control lo suelta. Se borró `indiceDeSalto`. 321 tests de frontend; probado en navegador a mitad de una grabación y con un run esperando
- [x] A4.2 (2026-11-27). Botón «Pedir consejo» con aviso de que envía textos y fragmentos a Cloudflare y estado «el asesor está revisando…»; las alertas se guardan en el estado (`asesor` en el reductor) y se muestran por slide en `RevisionSlide` con su sugerencia; resumen en el panel con «sin alertas no es una aprobación»; `FormularioRechazo` pregunta cuando el motivo es muy general (`motivoDemasiadoGeneral`); avatar del asesor (balanza, color teal, oculto hasta que opina). Solo frontend (el backend ya estaba en A4.1). 325 tests, tsc limpio
- [x] A5. Ciclo corregir y volver a verificar (incluidas las ediciones a mano), con tope de rondas — Hecho: A5.1a/b y A5.2; «Que lo corrija el agente» con resultado visible (2026-12).
  - [x] A5.1a (2026-11-27) backend: canal de re-verificación en `Ejecucion` (`registrar_reverificacion`/`esperar_pedido`, `reverificando`, `rondas_reverif`); `_finalizar` ahora es un lazo (`_esperar_decision_con_reverificaciones`) que re-verifica un slide sin cerrar el run y vuelve a esperar; `reverificacion.py` (reconstruir hallazgos abiertos + validar el pedido); `ciclo_correccion` acepta `abiertos_iniciales` y `alcance_inicial`; `POST /runs/{id}/reverificar` (modo «edicion» reusa el revisor con tope 1; «agente» corre el ciclo con tope `REVERIF_MAX_RONDAS`=3). 1177 tests
  - [x] A5.1b (2026-11-27) backend, arreglo encontrado en el run real `run_ae45df0e` (Groq): el semáforo trataba toda `editada` como «sin re-verificar» y no caducaba los veredictos del texto viejo, así que una edición re-verificada seguía en rojo. `semaforo.py`: una `editada` emitida ahora cuenta como cambio de texto (avanza `ultimo_cambio`), así los veredictos anteriores caducan y los posteriores (de la re-verificación) deciden el color; solo las ediciones de una decisión sin emitir se marcan «sin re-verificar». Verificado sobre los eventos reales: editar el cuerpo del slide 3 a una frase citable y re-verificar lo pasó de rojo a verde. Test de regresión en `test_semaforo.py`. 1178 tests
  - [x] Citas con «...» (2026-11-30): si cada trozo es literal, en orden y en un mismo fragmento asignado, la cita pasa a ser el tramo CONTINUO de la fuente que los abarca (sigue `fuente.texto[inicio:fin] == cita`, tope de 300 caracteres). Trozos fuera de orden, cortos (<4), ausentes o en fragmentos distintos siguen en `no_verificada`. Era el rojo de `run_3cdd91fe`/`run_76e0e57b` («CREATE BALANCE ... RECHARGE ...»). Lo demás de «no aparece en los fragmentos» se va a medir con la pestaña Aprendizaje antes de tocarlo.
  - [x] Alertas del asesor por campo (2026-11-30): el semáforo ubica la frase de la alerta en el texto que tenía cada campo al consultar y la alerta caduca solo si se reescribe ESE campo (sin campo ubicable, sigue el criterio por slide). El panel ya no muestra alertas caducadas ni las repite como texto suelto.
  - [x] Pendiente menor (visto en el run real): Y falta validar el modo «agente» (corrector) con un run que tenga un hallazgo corregible pendiente — Hecho: validado en run_19793eee (2026-12) y su resultado ahora se muestra.
  - [x] A5.2 (2026-11-27) frontend: `reverificar.ts` (`cuerpoEdicion`, `cambiosDelSlide`, `pedirReverificacion`); en `RevisionSlide`, con un `runId` de Servidor y mientras el run espera, aparecen los campos editables del slide y los botones «Verificar mi edición» (activo si cambiaste algo) y «Corregir con el agente», con estado «Verificando…» y errores del servidor. El informe se recarga solo con los eventos nuevos (`ultimoSeq`). `runId` baja App→Pantalla→RevisionSlide (solo modo Servidor). 329 tests, tsc limpio
  - Nota: la UI no muestra todavía cuántas re-verificaciones quedan; el tope lo avisa el servidor con un 409 (se ve como error). Pulir en A5.1b/validación real.
- [ ] A6. Aprendizaje: lecciones que Frank aprueba, pocas por agente (empezar con 5), en la parte variable del prompt (no romper el caché); lo comprobable pasa a regla de código; medir si el error se repite

### Pestaña «Aprendizaje» (plan M, acordado el 2026-11-30)

Dashboard interactivo dentro de la plataforma con las métricas del revisor y las lecciones; reporte imprimible. Simulación «qué pasaría si»: EN PAUSA (Frank, 2026-12-05).

- [x] M1 (`850c0df`): métricas de cada run al cerrarlo, por código, en `backend/datos/metricas_runs.jsonl` (fuera de Git)
- [x] M2.1 (2026-12-05): `runs/aprendizaje.py` puro: `filtrar` (fuente, plantilla, agente, rango de días), `agregar` (resumen, ranking por agente con rechazos, errores repetidos = mismo agente y dimensión en 2+ runs, tendencia por run, detalle de cada hallazgo) y `opciones_de_filtro`
- [x] M2.2 (2026-12-05): `GET /api/aprendizaje` con esos filtros (422 si una fecha o agente no es válido) + las lecciones (`_lecciones_para_revisar`, compartido con `GET /api/lecciones`)
- [x] M2.3a (2026-12-05): `operativa` en cada línea de métricas (`_Medidor.operativa`): tokens, llamadas, espera de cupo, segundos hasta la aprobación (sin la espera de la persona) y etapas agrupadas por tipo; el agregador suma promedios (solo sobre runs medidos) y los valores por run en la tendencia
- [x] M2.3b (2026-12-05): causa de cada cita descartada en el comienzo del `motivo` que escribe el código (`MOTIVO_CITA_FUERA` = estaba en otro fragmento de la fuente → falla de recuperación; `MOTIVO_CITA_NO_LITERAL` = en ninguno → falla del LLM). Sin cambio de contrato; el semáforo no cambia (sigue `no_verificada`). Métricas: `citas_por_causa` (recuperacion/llm/otra)
- [x] M3.1 (2026-12-05): `frontend/src/aprendizaje/api.ts`, cliente tipado de `/api/aprendizaje` (filtros → query; 422 con los motivos; nunca lanza)
- [x] M3.2 (2026-12-05): pestañas Lienzo / Aprendizaje en `App.tsx` (el lienzo queda oculto, no se desmonta: conserva el run) y `PanelAprendizaje.tsx` con estados cargando / error con «Reintentar» / sin historial / sin resultados con «Limpiar filtros»; la página se ensancha a 1080 px en Aprendizaje
- [x] M3.3 (2026-12-05): `FiltrosAprendizaje.tsx` (una fila; opciones del historial; se aplican al cambiar; «Limpiar filtros (N)») y `NumerosClave.tsx` + `numeros.ts` puro (6 tarjetas con valor, detalle y ayuda; «—» y el porqué cuando no hay dato). Verificado con Playwright a 1280 y 400 px
- [x] M3.4 (2026-12-05): ranking por agente + «Errores que se repiten» (top 5, ejemplos del revisor, «Ver N errores») + «Detalle de errores» filtrado por la selección (chip para quitarla, abiertos primero, 20 por vez). `filtrarHallazgos` en `graficos.ts` con tests
- [x] M3.5: tendencia + secciones LLM (tokens, tiempos, cupo) y recuperación (citas por causa) — Hecho: `TendenciaErrores`, `CitasPorCausa` y los números de tiempo y cupo en `NumerosClave`.
- [x] M3.6: lecciones con Aprobar / Descartar / Revocar (cierra A6.4) — Hecho: `LeccionesAgentes.tsx` (Aprobar / Descartar / Revocar, con evidencia). Cierra la parte de UI de A6.4.
  - Pedido de Frank (2026-12-06): que el sistema APRENDA DE CADA PROBLEMA para retroalimentar la mejora. Cada hallazgo, rechazo, excepción y alerta del asesor alimenta lecciones candidatas; la persona las aprueba en Calidad y las aprobadas entran en el prompt del agente responsable en el run siguiente. Lo comprobable pasa a regla de código. Incluye los problemas de fotos de F5 (encuadre, disposición) como lecciones del director de arte. Medir en Calidad si el error deja de repetirse.
- [x] M4 (2026-12-07): botón «Imprimir reporte» con el run terminado (`lienzo/ReporteImpresion.tsx` + `lienzo/reporte.ts`): estado, sello, fuente, decisión, textos por slide con cada afirmación vigente, su veredicto y su cita literal, y los hallazgos. Sale del historial del ledger (las rondas reusan los ids) y solo lista lo que sigue en el texto publicado. Hoja en un portal de `<body>`; `@media print` oculta la app. Botón arriba a la derecha de la barra del run (junto al id que certifica); en Calidad, «Imprimir métricas» en el mismo lugar imprime el tablero tal como se ve (con el tema oscuro). Las dos impresiones pasan por `lib/imprimir.ts`, que marca en `<body>` qué se imprime para que no se pisen.
- [x] P1 (2026-12-05): `iniciar.bat` en la raíz: doble clic levanta el backend en modo real (8000) y el frontend (5173) en dos ventanas y abre el navegador; si alguno ya corre, no lo duplica
- [x] P2 (2026-12-05): `GET/POST /api/fuentes` (`fuentes/biblioteca.py`: nombre limpio, nunca pisa — agrega « (2)» —, topes del cargador, PDF verificado por cabecera, escritura atómica; sin multipart) y `GET /api/plantillas`
- [x] P3 (2026-12-05): panel «Nuevo carrusel» en el lienzo (modo Generar por defecto): fuente (elegir o subir), plantilla con miniatura real (o Automática), idioma, autor y licencia; ▶ Generar carrusel conecta el lienzo solo; recuerda la última elección («▶ Generar otro»). `generar/api.ts` con tests contra el contrato de entrada
- [x] S1-S2 (2026-12-05): «siempre encendido» en la PC: el backend sirve también la página compilada (`montar_frontend` en `main.py`, sin tapar la API) en localhost:8000; `backend/servir.py` (pythonw, modo real, solo 127.0.0.1, registro en `backend/datos/servidor.log`); `windows/instalar.bat` deja el arranque en la carpeta Inicio de Windows, más `encender`, `detener`, `actualizar` (recompila tras cambios) y `quitar`. `iniciar.bat` queda para desarrollo
- [x] F1 (2026-12-05): permiso de fotos por carrusel. Contrato: `fuente.licencia_fotos` opcional (2-120) en `input.schema.json`; el orquestador usa ese permiso y, si no viene, el global `FOTOS_LICENCIA`. En «Nuevo carrusel», con un PDF elegido, una tarjeta titila pidiendo permiso («Sí, usar las fotos» / «No, solo texto»); se recuerda por archivo y el ▶ no se habilita hasta decidir
- [x] F2 (2026-12-05): recorte que entiende la foto. `recortar_foto.py` arma un mapa de detalle (dónde está el tema) y la ventana busca cubrir el tema sin tapar texto; se descartan adornos y desenfoques (`tiene_detalle`), nunca se agranda una foto (`ESCALA_MAX`) y un recorte que deja afuera más del 60 % del tema no se usa (`COBERTURA_MIN` 0,40). Una textura pareja no tiene tema y se queda con la base
- [x] F3 (2026-12-05): disposiciones por slide. La ficha declara en cada campo de imagen otras disposiciones (`media`, `alta`: foto más alta, texto más corto, con un castigo); las fotos se eligen ANTES de redactar y la ficha que leen redactor, revisor y corrector toma los límites de la disposición elegida (`ficha_con_disposiciones`). `colocar_imagen` lleva `disposicion {id, elementos}` y el lienzo mueve textos, foto, recorte y formas con `data-ancla`. Solo la plantilla Oscuro tiene disposiciones por ahora
- [ ] F4: crítico visual al final (revisa el carrusel renderizado y reordena o descarta fotos)
- [x] F5 (anotado 2026-12-06, pedido de Frank): seguir mejorando la forma dinámica de mostrar las fotos hasta que quede excelente. Revisar en runs reales con fotos (p. ej. CTRL_BROCHURE): encuadre y recorte (mapa de detalle, `COBERTURA_MIN`, `ESCALA_MAX`), elección de disposición por slide (castigos de `card.json`), entrada animada y convivencia con el texto. Se complementa con F4 (crítico visual). — Hecho: F5a, F5b, F5b-2 y F5c (abajo).
  - [x] F5a (2026-12-07): auditoría de run_c1eea251 sin código. Fotos solo en los slides 1, 2 y 5; los 3 y 4 con un hueco vacío abajo; el cierre con una tira de 920×300 que muestra el 43 % del tema; los slides 1 y 2 con el mismo diseño. Además, el CTA del slide 5 trae los eslóganes que prohíbe la regla 12 (el revisor no verifica opinion_cta) y el navegador pide `{{imagen_*}}` (404 en el log).
  - [x] F5b: (1) `ESCALA_MAX` 1,02 → 1,08 (recorte de 864 px para un hueco de 920); mirar 8 páginas no sumaba fotos en el CTRL. (2) Disposición `sin_foto` en la ficha (contrato: `sin_foto` en el campo de imagen y `disposicion` opcional en `colocar_fondo`): el slide sin foto centra su texto; Oscura declarada. (3) En una tira (proporción > 3) se exige el 50 % del tema. Además, la elección de fotos pasa a la MEJOR COMBINACIÓN del carrusel (antes hueco por hueco y el cierre se llevaba la foto con cara del gancho), con más peso al gancho y un extra si la foto tiene cara. CTRL en Oscura: 4 fotos (antes 3) y la de la mujer en la portada.
  - [x] Comprobado con run_8c12cda4 (CTRL pt-BR, Oscura): aprobada, sello 10/10, 1 hallazgo, 33 s, 19K tokens.
  - [x] Cápsula y Geométrica NO llevan `sin_foto`: sin foto ya muestran su silueta con degradado o su brillo (diseñados), y centrar el texto chocaría con ellos. Un test exige que todo hueco de foto de cualquier plantilla tenga `sin_foto` o una silueta `zona-foto`.
  - [x] F5b-2 (run_7ca1f749): un recorte que esquivó el rótulo «1 CTRL+» del mapa quedó con el tercio de abajo negro y liso (brillo 15) y en la plantilla oscura parecía una foto cortada. `tiene_banda_vacia`: si el tercio de arriba o el de abajo es oscuro (< 35) y liso (desvío < 25), el recorte se descarta (un cielo claro no cuenta). CTRL: el slide 2 pasa a la torre con el logo; el 4 queda sin foto (texto centrado).
  - [x] Versión de la app (2026-12-07): la página lleva compilada la huella de los contratos (`frontend/scripts/huella-contratos.mjs`) y el servidor publica la suya en `GET /api/version` (`app/version.py`; un test comprueba que las dos dan igual). Si no coinciden (pestaña abierta antes de reiniciar), la pestaña se recarga sola con el cartel «Hay una versión nueva de la app: actualizando…» en vez de cortar con «Evento inválido». Se revisa al abrir, al volver a la pestaña, antes de «Generar» (guarda la elección) y ante un evento que no cumple el contrato. Con texto escrito sin enviar no recarga: ofrece «Actualizar ahora». Tope: un solo intento por huella (si sigue vieja, falta `npm run build` y el error se ve).
  - [x] F5c (2026-12-07, run_55408176 de referencia):
    - Oscura v0.4.0: el slide 2 va con la foto ARRIBA y el texto abajo (antes repetía el esquema del gancho); su disposición «alta» también.
    - CTA: regla 13 del redactor (invita a una acción y no promete; si nombra el tema, solo con ideas de sus fragmentos) y el revisor clasifica como «factual» una invitación que además describe o promete algo («Descubra como transformar sua rotina em Dubai e viver com liberdade total» había pasado como opinion_cta).
    - Sin 404 de `{{imagen_*}}`: el lienzo quita los `href` que son marcadores al cargar la plantilla (`quitarHrefsDeMarcador`).
    - [x] Comprobado con run_74ba2fec (Oscura): aprobada, 10/13, 3 hallazgos, 90 s. El CTA ya invita («Guarde este slide…») pero aún cuela «transformar sua casa em refúgio» como opinion_cta: vigilar.
  - [x] P1 exportar (2026-12-07): `GET /api/runs/{id}/exportar?formato=zip|pdf`. El backend abre la propia página en un Chromium sin ventana (Playwright, `app/render/exportar.py`) en la vista `#/exportar/<run_id>` (`VistaExportar.tsx`: los slides finales a 1080×1350, sin interfaz ni animaciones) y fotografía cada slide: el PNG es idéntico al lienzo. ZIP con `carrusel-<run>-01.png`… y PDF de una página por slide. Solo con el carrusel aprobado (409 si no; 502 con el motivo si la página no pudo dibujarlo). En la pantalla del run, la tarjeta «Descargar el carrusel» (ZIP = decisión, PDF = secundaria). Probado: 6 PNG en 2,7 s. `EXPORTAR_URL_BASE` si la página no está en la misma dirección del servidor.
    - [x] Destinos por plataforma (pedido de Frank): la tarjeta «Descargar para publicar» ofrece Instagram (carrusel de PNG en ZIP) y LinkedIn (documento PDF), cada una con su logo y un teléfono que anticipa cómo se verá. 1080×1350 (4:5) sirve para las dos. Antes de entregar, el backend comprueba que se pueda subir sin fallas (2 a 20 slides, 1080×1350 exacto, RGB sin transparencia); el PDF lleva las imágenes SIN pérdida y título. Archivos `carrusel-<run>-instagram.zip` / `-linkedin.pdf`.
  - [x] Comprobado con run_79f99369 (Oscura, con fotos): ZIP en 4,4 s y PDF en 3,9 s, 6 slides 1080×1350 RGB. El CTA ya sale sin promesa («Salve este post e conheça as residências…»). Visto: los slides 1 y 2 repitieron el título («Controle como você vive»): pendiente en el redactor.
