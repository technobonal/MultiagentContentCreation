# Biblioteca de sonido de Fidalia: licencias

Solo licencias que permiten **uso comercial y obras derivadas** dentro de los videos que la plataforma genera para
sus clientes (nunca NonCommercial ni NoDerivatives). Aprobado por Frank el 2026-12-14. Las pistas nunca se entregan
sueltas: siempre van mezcladas dentro del MP4.

- **CC0 1.0** (dominio público): sin crédito. Los efectos y casi toda la música.
- **CC BY** (4.0, 3.0, 2.0 FR): uso libre **con crédito**. La ficha trae `credito` y el video lo muestra en la escena
  de cierre, debajo de la fuente: «Música: «título» de autor · CC BY x.x». Solo las 3 pistas brasileñas.

## Regla para sumar una pista o un efecto

1. La página **de la pista misma** (no solo la del álbum) tiene que decir CC0 o CC BY. Se guarda la frase literal en
   `prueba_licencia`, con la fecha de verificación y el sha256 del archivo original.
2. La pista se recorta y se mide con `video/scripts/analizar_pistas.py` (tempo, golpes, compases, volumen -16 LUFS).
3. Si una plataforma reclama una pista (Content ID), se responde con la ficha de `musica.json` o `efectos.json`.

## Música (`musica.json`, 20 pistas)

- HoliznaCC0 en Free Music Archive (CC0), álbumes *Power Pop!* (14) y *Winter Lofi* (3). Cada página dice
  «<título> by HoliznaCC0 is licensed under a CC0 1.0 Universal License».
- CC BY, con crédito (Frank, 2026-12-14: solo Sambarama suena a Brasil; las otras dos quedan como «calma»): «Brazilian Sunsets» de Ketsa (CC BY 4.0), «Sambarama» de Juanitos (CC BY 2.0 FR) y
  «Suco de Abacaxi» de Guifrog (CC BY 3.0), en Free Music Archive. Casi toda la música brasileña gratis de FMA es
  NonCommercial (297 pistas del género revisadas el 2026-12-14): para samba o forró con más variedad, API paga.
Recorte de 60 s desde el primer compás con energía, nivelado a -16 LUFS, MP3 128 kbps.

## Efectos (`efectos.json`)

Kenney (kenney.nl), paquetes *Interface Sounds* e *Impact Sounds*. El `License.txt` de cada paquete dice
«License: (Creative Commons Zero, CC0)». Convertidos a MP3 128 kbps sin otros cambios.

## Descartadas

- FreePD: cerró en 2025; no se pudo verificar la licencia.
- Mixkit: su licencia no dice nada claro sobre apps que generan videos para terceros.
- Pixabay: algunas pistas están registradas en Content ID por sus autores; queda para más adelante.
