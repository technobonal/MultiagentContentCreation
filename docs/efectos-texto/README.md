# Esparcido sobre campo de distancia: la técnica de los efectos de texto con volumen

**Nombre:** esparcido sobre campo de distancia. Técnicamente es pelo procedural por hebras sobre un campo de
distancia (en inglés, *procedural strand-based fur* sobre un *distance field*). Combina técnicas conocidas:

- **Campo de distancia** (*distance field*; SDF si también mide fuera de la letra): qué tan lejos está cada punto
  del borde. Con eso los videojuegos dibujan texto nítido a cualquier tamaño.
- **Mapa de alturas y normales** (*heightmap* y *normal map*): la forma de almohadón y hacia dónde mira cada punto.
- **Esparcido procedural** (*procedural scattering*): miles de elementos repartidos con una semilla.
- **Hebras** (*strand-based hair*): como las partículas de pelo de Blender, en 2D.
- **Iluminación de Lambert**: luz difusa, oscuro donde la superficie no mira a la luz.

Entre un efecto y otro solo cambia **qué se esparce**: hebras (peluche), gotas (slime), granos (purpurina),
discos (escamas).

## El peluche, primer efecto con esta técnica

El 2026-12-22 Frank aprobó el Peluche con hebras dibujadas (variante **medio**). Hasta ahí los efectos eran CSS y
filtros SVG, que solo corren píxeles e iluminan una superficie: sirven para brillos y relieve (Inflado, Gelatina),
pero no dibujan **cosas** sobre la letra (hebras, gotas, granos). Esta técnica sí, y es la base de los próximos.

Prototipo: [`peluche-prototipo.js`](peluche-prototipo.js) y [`prototipo.html`](prototipo.html). Para verlo, abrí la
página con un servidor local o con Chromium y `--allow-file-access-from-files`.

## Los cuatro pasos

1. **Máscara.** La palabra se dibuja en un canvas oculto con la letra gorda (Fredoka 700). Un píxel es letra si su
   alfa pasa de 127.
2. **Forma.** La distancia de cada píxel al borde (chamfer 3-4, dos pasadas) da la forma de almohadón:
   `alto = sqrt(1 - (1 - min(d / R, 1))²)` con `R = tam × 0,11`. La normal sale de las diferencias del alto, y la luz
   (arriba a la izquierda y algo de frente) se calcula con Lambert.
3. **Primitivas.** Sobre la máscara se reparten miles de elementos con un generador con semilla (mulberry32), así
   el mismo texto sale siempre igual. En el peluche son hebras curvas (`quadraticCurveTo`). Su dirección mezcla la
   normal hacia afuera (en el borde las hebras sobresalen) y un campo de peinado hecho con ruido de valor, con caída
   hacia abajo. Se dibujan de abajo hacia arriba según su alto: las de la cima tapan.
4. **Color por luz.** Antes de las hebras va una base oscura sombreada, que tapa los huecos, y una sombra
   desenfocada. Cada hebra va de la raíz (oscura, según la luz) a la punta (clara y algo transparente).

## Parámetros aprobados (medio)

`largo: 14, densidad: .45, grosor: 1.2`, magenta `color [240,70,170]`, `oscuro [90,10,70]`, `claro [255,200,240]`.
En el borde: dirección hacia afuera ×1,1 y largo ×(0,85 + 0,25 × afuera); si se abre más, la U y la S se mezclan.
La luz en la hebra es `0,12 + 0,95 × luz^1,3 × (0,45 + 0,55 × alto)`.

## Cómo reusarla en otros efectos

Los pasos 1, 2 y 4 son los mismos; cambia la primitiva del paso 3:

| Efecto | Primitiva |
|---|---|
| Slime / miel | gotas que cuelgan del borde de abajo (normal hacia abajo), con brillo especular |
| Purpurina 3D | granos o hexágonos chicos con un brillo según el ángulo de la luz |
| Escamas / lentejuelas | discos superpuestos en filas, orientados por la normal |
| Hilo / tejido | trazos en zigzag a lo largo del esqueleto de la letra |
| Hierba / musgo | hebras cortas y verdes hacia arriba (solo dentro de la paleta aurora) |

## Para llevarlo al producto

- Va después del ajuste del texto (`pintarLienzo`), como una imagen encima de la letra. El texto verificado queda
  debajo, intacto: el efecto nunca cambia una palabra.
- Hay que guardar en caché por texto, tamaño, color y semilla. Hoy tarda unos 0,5 s por palabra grande (unas 50 000
  hebras, con un degradado por hebra). Para bajarlo: agrupar las hebras por color y recorrer una sola vez la máscara.
- Hay que esperar a que cargue la letra antes de dibujar la máscara, y dibujar a 2× para la descarga de 1080 px.
- Si el canvas falla, queda el filtro SVG de `lienzo/efectos.ts` como respaldo.
