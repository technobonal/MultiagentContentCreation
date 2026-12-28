"""SD2 (P2c) · Métricas, rechazos y lecciones en la nube: nada se pierde ni se duplica."""

import json

import pytest

from app import config
from app.agentes import lecciones as lecc
from app.almacen import AlmacenError
from app.almacen.local import AlmacenLocal
from app.runs import bitacora
from app.runs.metricas import guardar_metricas, leer_metricas
from app.runs.rechazos import guardar_rechazo, leer_rechazos


class Nube(AlmacenLocal):
    caida, lecturas = False, 0

    def _ver(self):
        if self.caida:
            raise AlmacenError("sin red")

    def guardar(self, *a):
        self._ver()
        super().guardar(*a)

    def leer(self, clave):
        self._ver()
        self.lecturas += 1
        return super().leer(clave)

    def listar(self, prefijo):
        self._ver()
        return super().listar(prefijo)


@pytest.fixture
def nube(tmp_path, monkeypatch):
    nube = Nube(tmp_path / "nube")
    monkeypatch.setattr(config, "ALMACEN", "oci")
    monkeypatch.setattr(bitacora, "crear_almacen", lambda: nube)
    monkeypatch.setattr(lecc, "crear_almacen", lambda: nube)
    bitacora._memoria.clear()
    yield nube
    bitacora._memoria.clear()


def _registro(run, hora):
    return {"run_id": run, "fecha": f"2026-12-21T{hora}:00:00-03:00", "motivo": "ñandú"}


def test_un_objeto_por_registro_en_orden_y_se_lee_una_sola_vez(nube):
    guardar_metricas(config.METRICAS_ARCHIVO, _registro("run_b", "15"))
    guardar_metricas(config.METRICAS_ARCHIVO, _registro("run_a", "09"))
    guardar_rechazo(config.RECHAZOS_ARCHIVO, _registro("run_a", "10"))
    assert [m["run_id"] for m in leer_metricas(config.METRICAS_ARCHIVO)] == ["run_a", "run_b"]
    assert leer_rechazos(config.RECHAZOS_ARCHIVO) == [_registro("run_a", "10")]
    antes = nube.lecturas
    leer_metricas(config.METRICAS_ARCHIVO)
    assert nube.lecturas == antes and not config.METRICAS_ARCHIVO.exists()


def test_sin_nube_el_registro_espera_en_el_disco_y_despues_sube_sin_duplicarse(nube):
    guardar_rechazo(config.RECHAZOS_ARCHIVO, _registro("run_a", "09"))
    nube.caida = True
    guardar_rechazo(config.RECHAZOS_ARCHIVO, _registro("run_b", "10"))
    with pytest.raises(AlmacenError):
        leer_rechazos(config.RECHAZOS_ARCHIVO)  # caída no es «no hay rechazos»
    assert bitacora.subir_pendientes() == 0
    nube.caida = False
    esperado = [_registro("run_a", "09"), _registro("run_b", "10")]
    assert leer_rechazos(config.RECHAZOS_ARCHIVO) == esperado  # se ve aunque todavía no subió
    assert bitacora.subir_pendientes() == 1 and bitacora.subir_pendientes() == 0
    assert leer_rechazos(config.RECHAZOS_ARCHIVO) == esperado
    assert len(nube.listar("aprendizaje/")) == 2


def test_subir_el_mismo_archivo_dos_veces_no_duplica(nube, tmp_path):
    viejo = tmp_path / "metricas_runs.jsonl"
    registros = [_registro("run_a", "09"), _registro("run_a", "11"), {"sin": "fecha"}]
    viejo.write_text("\n".join(json.dumps(r) for r in registros) + "\n{rota\n", encoding="utf-8")
    assert bitacora.subir(viejo, bitacora.leer_lineas(viejo), nube) == 3
    assert bitacora.subir(viejo, bitacora.leer_lineas(viejo), nube) == 0
    assert len(leer_metricas(viejo)) == 3


def test_lecciones_en_la_nube_y_un_run_sin_nube_sale_sin_lecciones(nube):
    leccion = lecc.Leccion("redactor", "Usa cifras.", "r", "f", "aprobada")
    lecc.guardar(config.LECCIONES_ARCHIVO, [leccion])
    assert lecc.cargar(config.LECCIONES_ARCHIVO) == [leccion] and not config.LECCIONES_ARCHIVO.exists()
    assert "Usa cifras." in lecc.bloques_por_agente(config.LECCIONES_ARCHIVO, 5)["redactor"]
    nube.caida = True
    assert lecc.bloques_por_agente(config.LECCIONES_ARCHIVO, 5)["redactor"] == ""
    with pytest.raises(AlmacenError):  # decidir con la nube caída falla: guardar encima borraría las demás
        lecc.cargar(config.LECCIONES_ARCHIVO)


def test_precargar_deja_todo_leido_y_quien_llega_en_el_medio_no_repite_la_lectura(nube, monkeypatch):
    import threading
    import time

    for i in range(3):
        bitacora.agregar(config.METRICAS_ARCHIVO, _registro(f"run_{i}", 10 + i))
    bitacora._memoria.clear()
    leidas, leer_nube = [], nube.leer

    def lenta(clave):
        leidas.append(clave)
        time.sleep(0.05)
        return leer_nube(clave)

    monkeypatch.setattr(nube, "leer", lenta)
    adelanto = threading.Thread(target=bitacora.precargar)
    adelanto.start()
    assert len(bitacora.leer(config.METRICAS_ARCHIVO)) == 3
    adelanto.join()
    assert len(leidas) == 3


def test_precargar_sin_nube_no_rompe_el_arranque(nube, monkeypatch):
    def caida(_prefijo):
        raise bitacora.AlmacenError("sin conexión")

    monkeypatch.setattr(nube, "listar", caida)
    bitacora.precargar()
