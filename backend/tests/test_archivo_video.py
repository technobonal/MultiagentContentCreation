"""SD2 (P2b-2) · Los MP4 viven en la nube y en el disco queda una copia temporal."""

import asyncio
import os
from datetime import datetime, timedelta, timezone

import pytest

from app import config
from app.almacen import AlmacenError
from app.almacen.local import AlmacenLocal
from app.video import archivo
from app.video.render import leer_avisos, ruta_avisos, ruta_mp4

NOMBRE = "video-run_a-0123456789ab.mp4"
DIA = 24 * 3600


class Nube(AlmacenLocal):
    caida = False

    def _ruta(self, clave):
        if self.caida:
            raise AlmacenError("sin red")
        return super()._ruta(clave)

    def listar(self, prefijo):
        if self.caida:
            raise AlmacenError("sin red")
        return super().listar(prefijo)


@pytest.fixture
def nube(tmp_path, monkeypatch):
    nube = Nube(tmp_path / "nube")
    monkeypatch.setattr(config, "ALMACEN", "oci")
    monkeypatch.setattr(config, "VIDEOS_DIR", tmp_path / "videos_de_siempre")
    monkeypatch.setattr(archivo, "crear_almacen", lambda: nube)
    return nube


def _publicar(avisos=()):
    mp4 = ruta_mp4("run_a", NOMBRE)
    mp4.parent.mkdir(parents=True, exist_ok=True)
    temporal = mp4.with_suffix(".parcial.mp4")
    temporal.write_bytes(b"mp4")
    asyncio.run(archivo.publicar_mp4(temporal, mp4, list(avisos)))
    return mp4


def _envejecer(mp4):
    os.utime(mp4, (mp4.stat().st_mtime - 2 * DIA,) * 2)


def test_se_sube_se_limpia_y_se_vuelve_a_bajar_con_sus_avisos(nube):
    mp4 = _publicar(["Escena 2: algo"])
    assert nube.leer(f"videos/run_a/{NOMBRE}") == b"mp4"
    assert archivo.limpiar() == 0 and mp4.is_file()  # recién hecho: se queda
    _envejecer(mp4)
    assert archivo.limpiar() == 1 and not mp4.exists() and not ruta_avisos(mp4).exists()
    assert asyncio.run(archivo.buscar_mp4("run_a", NOMBRE)).read_bytes() == b"mp4"
    assert leer_avisos(mp4) == ["Escena 2: algo"]
    assert asyncio.run(archivo.buscar_mp4("run_a", "video-run_a-ffffffffffff.mp4")) is None


def test_mirarlo_reinicia_el_plazo(nube):
    mp4 = _publicar()
    _envejecer(mp4)
    asyncio.run(archivo.buscar_mp4("run_a", NOMBRE))
    assert archivo.limpiar() == 0


def test_sin_nube_el_video_no_se_pierde(nube):
    nube.caida = True
    mp4 = _publicar()
    _envejecer(mp4)
    assert archivo.limpiar() == 0 and mp4.is_file()  # no está en la nube: no se borra
    nube.caida = False
    assert archivo.limpiar() == 1 and nube.leer(f"videos/run_a/{NOMBRE}") == b"mp4"  # primero lo sube
    nube.caida = True
    assert asyncio.run(archivo.ya_renderizado("run_a", NOMBRE)) is None  # se renderiza de nuevo
    with pytest.raises(AlmacenError):  # al descargar se dice que falló la nube, no que no existe
        asyncio.run(archivo.buscar_mp4("run_a", NOMBRE))


def test_la_carpeta_de_siempre_no_se_toca(nube, monkeypatch):
    viejo = config.VIDEOS_DIR / "run_a" / NOMBRE
    viejo.parent.mkdir(parents=True)
    viejo.write_bytes(b"mp4")
    _envejecer(viejo)
    assert archivo.limpiar() == 0 and viejo.is_file()
    monkeypatch.setattr(config, "ALMACEN", "local")
    mp4 = _publicar()
    _envejecer(mp4)
    assert mp4 == viejo and archivo.limpiar() == 0 and nube.listar("") == []


def _en(dias):
    return datetime.now(timezone.utc) + timedelta(days=dias)


def test_a_los_30_dias_se_borra_de_la_nube_y_del_disco_y_no_vuelve(nube, monkeypatch):
    mp4 = _publicar(["aviso"])
    assert archivo.vencer(_en(29)) == 0 and nube.leer(f"videos/run_a/{NOMBRE}") == b"mp4"
    monkeypatch.setattr(config, "VIDEOS_DIAS", 0)
    assert archivo.vencer(_en(999)) == 0  # 0 = no vencen
    monkeypatch.setattr(config, "VIDEOS_DIAS", 30)
    nube.guardar("runs/run_a/run.json", b"{}")
    assert archivo.vencer(_en(31)) == 1
    assert nube.listar("") == ["runs/run_a/run.json"] and not mp4.exists()  # solo videos: los textos siguen
    assert archivo.limpiar() == 0 and nube.listar("videos/") == []


def test_se_avisa_la_ultima_semana_y_solo_de_los_runs_propios(nube, monkeypatch):
    _publicar()
    assert archivo.por_vencer({"run_a"}) == []  # recién hecho
    fecha = asyncio.run(archivo.vence("run_a", NOMBRE))
    assert 29 < (datetime.fromisoformat(fecha) - datetime.now(timezone.utc)).days + 1 <= 30 and not archivo.ya_vencio(fecha)
    monkeypatch.setattr(config, "VIDEOS_DIAS", 5)
    assert [v["run_id"] for v in archivo.por_vencer({"run_a"})] == ["run_a"]
    assert archivo.por_vencer({"run_de_otro"}) == []


def test_sin_nube_no_se_borra_ni_se_rompe(nube):
    _publicar()
    nube.caida = True
    assert archivo.vencer(_en(31)) == 0 and asyncio.run(archivo.vence("run_a", NOMBRE)) is None
