"""S2 · Biblioteca de sonido: recorta, nivela y mide el pulso de cada pista (se corre una vez por pista nueva).

Uso (librosa NO está en el .venv del proyecto: es una herramienta de armado, no del servidor):
    python analizar_pistas.py <fichas_origen.json> <carpeta_mp3_originales> <ffmpeg> <salida video/public/sonido>

Por pista:
- Busca dónde «arranca» la música (el primer compás con energía alta y sostenida) y recorta 60 s desde ahí,
  así un Reel de 15-30 s empieza con la canción ya en marcha y no con una intro floja.
- Nivela el volumen a -16 LUFS (lo que piden Instagram y TikTok) con loudnorm y guarda MP3 128 kbps estéreo.
- Mide en el recorte: tempo (BPM), cada golpe (s) y cada compás (cada 4 golpes desde el golpe más fuerte).
  Con eso el video corta y anima sobre el golpe (S3).
El catálogo (`musica.json`) junta lo medido con el origen y la PRUEBA de licencia de cada pista.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import librosa
import numpy as np

DURACION_RECORTE = 60.0
SR = 22050


def compases_desde(golpes: np.ndarray, fuerza: np.ndarray) -> int:
    """Fase del compás (0-3): la que suma más fuerza en sus golpes (el «uno» suele ser el golpe más marcado)."""
    sumas = [fuerza[f::4].sum() for f in range(4)]
    return int(np.argmax(sumas))


def medir(y: np.ndarray) -> dict:
    tempo, cuadros = librosa.beat.beat_track(y=y, sr=SR, units="frames")
    golpes = librosa.frames_to_time(cuadros, sr=SR)
    envolvente = librosa.onset.onset_strength(y=y, sr=SR)
    fuerza = envolvente[np.minimum(cuadros, len(envolvente) - 1)]
    fase = compases_desde(golpes, fuerza)
    return {"bpm": round(float(np.atleast_1d(tempo)[0]), 1), "golpes": [round(float(t), 3) for t in golpes],
            "compases": [round(float(t), 3) for t in golpes[fase::4]]}


def inicio_con_energia(y: np.ndarray) -> float:
    """Primer compás donde la energía de los 4 compases siguientes llega al 80 % de la parte fuerte de la canción."""
    datos = medir(y)
    compases = np.array(datos["compases"])
    rms = librosa.feature.rms(y=y)[0]
    t_rms = librosa.frames_to_time(np.arange(len(rms)), sr=SR)
    fuerte = np.percentile(rms, 75)
    for i, t in enumerate(compases):
        fin = compases[i + 4] if i + 4 < len(compases) else t + 8
        tramo = rms[(t_rms >= t) & (t_rms < fin)]
        if len(tramo) and tramo.mean() >= 0.8 * fuerte and t + DURACION_RECORTE <= len(y) / SR:
            return float(t)
    return 0.0


def main() -> None:
    fichas_ruta, originales, ffmpeg, salida = sys.argv[1:5]
    fichas = json.loads(Path(fichas_ruta).read_text(encoding="utf-8"))
    musica = Path(salida) / "musica"
    musica.mkdir(parents=True, exist_ok=True)
    # Suma o reemplaza: las pistas que ya estaban y no vienen en estas fichas se conservan.
    previo = Path(salida) / "musica.json"
    nuevas = {f["id"] for f in fichas}
    catalogo = [p for p in json.loads(previo.read_text(encoding="utf-8"))] if previo.is_file() else []
    catalogo = [p for p in catalogo if p["id"] not in nuevas]
    for ficha in fichas:
        original = Path(originales) / f"{ficha['id']}.mp3"
        y, _ = librosa.load(original, sr=SR, mono=True)
        desde = inicio_con_energia(y)
        destino = musica / f"{ficha['id']}.mp3"
        subprocess.run([ffmpeg, "-v", "error", "-y", "-ss", f"{desde:.3f}", "-t", str(DURACION_RECORTE), "-i", str(original),
                        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "44100", "-ac", "2",
                        "-c:a", "libmp3lame", "-b:a", "128k", str(destino)], check=True)
        recorte, _ = librosa.load(destino, sr=SR, mono=True)
        datos = medir(recorte)
        catalogo.append({**{k: ficha[k] for k in ("id", "titulo", "autor", "album", "animo")},
                         "archivo": f"sonido/musica/{ficha['id']}.mp3", "duracion": round(len(recorte) / SR, 2),
                         **datos, "recorte_desde": round(desde, 2),
                         "licencia": {k: ficha[k] for k in ("licencia", "licencia_url", "pagina", "prueba_licencia",
                                                            "verificada", "sha256_original")},
                         # CC BY: el crédito se muestra en la escena de cierre (sin crédito, CC0).
                         **({"credito": ficha["credito"]} if ficha.get("credito") else {})})
        print(f"{ficha['id']:16} {datos['bpm']:6} BPM  desde {desde:5.1f} s  {len(datos['golpes'])} golpes")
    (Path(salida) / "musica.json").write_text(json.dumps(catalogo, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
