"""SD2 (P2b) · AlmacenOCI con un cliente de mentira: sin red ni credenciales."""

from datetime import datetime, timezone
from types import SimpleNamespace as N

import pytest

from app import almacen as modulo
from app import config
from app.almacen import AlmacenError, crear_almacen, oci_storage
from app.almacen.copiar_a_oci import copiar
from app.almacen.local import AlmacenLocal
from app.almacen.oci_storage import AlmacenOCI


HOY = datetime(2026, 12, 21, tzinfo=timezone.utc)


class ErrorOCI(Exception):
    def __init__(self, status, code):
        super().__init__("detalle con datos sensibles")
        self.status, self.code = status, code


class ClienteFalso:
    def __init__(self):
        self.objetos, self.lecturas, self.falla = {}, 0, None

    def _ver(self):
        if self.falla:
            raise self.falla

    def put_object(self, namespace, bucket, nombre, datos, content_type):
        self._ver()
        self.objetos[nombre] = datos

    def get_object(self, namespace, bucket, nombre):
        self._ver()
        self.lecturas += 1
        if nombre not in self.objetos:
            raise ErrorOCI(404, "ObjectNotFound")
        return N(data=N(content=self.objetos[nombre]))

    def delete_object(self, namespace, bucket, nombre):
        self._ver()
        if self.objetos.pop(nombre, None) is None:
            raise ErrorOCI(404, "ObjectNotFound")

    def list_objects(self, namespace, bucket, prefix, fields, start=""):
        self._ver()
        nombres = [n for n in sorted(self.objetos) if n.startswith(prefix) and n >= start]
        return N(data=N(objects=[N(name=n, time_created=HOY, size=len(self.objetos[n])) for n in nombres[:2]], next_start_with=nombres[2] if len(nombres) > 2 else None))


def _nuevo(reloj=lambda: 0.0):
    cliente = ClienteFalso()
    return cliente, AlmacenOCI(cliente, "ns", "bucket", "fidalia/", reloj)


def test_guarda_lee_y_lista_dentro_de_su_prefijo():
    cliente, almacen = _nuevo()
    cliente.objetos["fuentes/de-otro-proyecto.pdf"] = b"x"
    for i in range(5):  # más de una página del listado
        almacen.guardar(f"runs/r{i}/run.json", b"{}")
    assert "fidalia/runs/r0/run.json" in cliente.objetos
    assert almacen.listar("runs/") == [f"runs/r{i}/run.json" for i in range(5)] == almacen.listar("")
    assert almacen.leer("runs/r1/run.json") == b"{}" and almacen.leer("runs/no/run.json") is None
    assert almacen.fechas("runs/r1/") == {"runs/r1/run.json": HOY}
    almacen.borrar("runs/r1/run.json"), almacen.borrar("runs/r1/run.json")  # borrar dos veces no falla
    assert almacen.leer("runs/r1/run.json") is None and "fuentes/de-otro-proyecto.pdf" in cliente.objetos
    with pytest.raises(ValueError):
        almacen.leer("../fuentes/de-otro-proyecto.pdf")
    with pytest.raises(ValueError):
        AlmacenOCI(cliente, "ns", "bucket", "/")  # el bucket es compartido: siempre con prefijo


@pytest.mark.parametrize("falla", [ErrorOCI(404, "BucketNotFound"), ErrorOCI(401, "NotAuthenticated"), TimeoutError()])
def test_un_error_no_se_confunde_con_que_no_exista(falla):
    cliente, almacen = _nuevo()
    cliente.falla = falla
    for accion in (lambda: almacen.leer("cuentas/usuarios.json"), lambda: almacen.guardar("a", b""), lambda: almacen.listar(""),
                   lambda: almacen.borrar("a")):
        with pytest.raises(AlmacenError) as exc:
            accion()
        assert "sensibles" not in str(exc.value)


def test_las_cuentas_se_recuerdan_un_rato_y_los_runs_no():
    ahora = [0.0]
    cliente, almacen = _nuevo(lambda: ahora[0])
    almacen.guardar("cuentas/usuarios.json", b"1")
    cliente.objetos["fidalia/cuentas/usuarios.json"] = b"2"  # otro proceso lo cambió
    assert almacen.leer("cuentas/usuarios.json") == b"1" and cliente.lecturas == 0
    ahora[0] = 11
    assert almacen.leer("cuentas/usuarios.json") == b"2"
    almacen.guardar("runs/r/run.json", b"{}")
    almacen.leer("runs/r/run.json"), almacen.leer("runs/r/run.json")
    assert cliente.lecturas == 3


def test_credenciales_incompletas_dicen_cual_falta_sin_mostrar_valores(monkeypatch):
    for nombre in oci_storage._VARS_API_KEY:
        monkeypatch.delenv(nombre, raising=False)
    assert oci_storage._config_desde_entorno() is None
    monkeypatch.setenv("OCI_PRIVATE_KEY", "clave-secreta")
    with pytest.raises(AlmacenError, match="OCI_USER_OCID") as exc:
        oci_storage._config_desde_entorno()
    assert "clave-secreta" not in str(exc.value)


def test_se_elige_con_la_configuracion_y_se_conecta_una_sola_vez(monkeypatch):
    conexiones = []
    monkeypatch.setattr(oci_storage, "conectar", lambda: conexiones.append(1) or (ClienteFalso(), "ns"))
    monkeypatch.setattr(config, "ALMACEN", "oci")
    modulo.almacen_oci.cache_clear()
    try:
        assert crear_almacen() is crear_almacen() and conexiones == [1]
    finally:
        modulo.almacen_oci.cache_clear()
    monkeypatch.setattr(config, "ALMACEN", "otro")
    with pytest.raises(ValueError):
        crear_almacen()


def test_copiar_verifica_se_puede_repetir_y_no_pisa(tmp_path):
    local = AlmacenLocal(tmp_path)
    for clave in ("runs/a/run.json", "runs/b/run.json", "cuentas/usuarios.json"):
        local.guardar(clave, b"{}")
    cliente, nube = _nuevo()
    nube.guardar("runs/b/run.json", b"otra version")
    primera = copiar(local, nube)
    assert sorted(primera["copiado"]) == ["cuentas/usuarios.json", "runs/a/run.json"]
    assert primera["distinto"] == ["runs/b/run.json"] and nube.leer("runs/b/run.json") == b"otra version"
    assert len(copiar(local, nube)["ya estaba"]) == 2
    assert len(local.listar("")) == 3  # el disco queda intacto


def test_si_la_nube_no_responde_la_api_lo_dice(monkeypatch):
    from fastapi.testclient import TestClient

    from app.api import sesion
    from app.main import app

    cliente, almacen = _nuevo()
    cliente.falla = TimeoutError()
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(sesion, "crear_almacen", lambda: almacen)
    respuesta = TestClient(app).post("/api/sesion", json={"email": "a@b.co", "clave": "x" * 12})
    assert respuesta.status_code == 503 and "No se perdió nada" in respuesta.json()["detail"]
