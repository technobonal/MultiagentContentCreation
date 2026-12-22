"""El crítico visual recuerda las fotos que ya describió: por dueño, con la versión del prompt y con vencimiento."""
import asyncio
from datetime import datetime, timedelta, timezone

from app.agentes import memoria_vistas
from app.agentes.critico_visual import criticar_fotos
from app.agentes.memoria_vistas import MemoriaVistas, borrar_de, vencer_vistas
from app.almacen.local import AlmacenLocal
from tests.test_critico_visual import ClienteFalso, _fotos

SHA = "ab" * 32
ELECCION = {"slides": [{"slide": 2, "fotos": [{"foto": "f3", "palabra_del_texto": "hogar", "motivo": "Habla del hogar"}]}]}
TEXTOS = {2: "Un hogar luminoso para vivir", 3: "Piscina para los más chicos"}


def test_guarda_y_lee_por_dueno_y_sin_dueno_no_recuerda(tmp_path):
    almacen = AlmacenLocal(tmp_path)
    memoria = MemoriaVistas(almacen, "u1")
    assert memoria.leer(SHA) is None
    memoria.guardar(SHA, "Sala de estar luminosa", True)
    assert memoria.leer(SHA) == ("Sala de estar luminosa", True) and memoria.recordadas == 1
    assert MemoriaVistas(almacen, "u2").leer(SHA) is None  # cada uno ve lo suyo
    sin_dueno = MemoriaVistas(almacen, None)
    sin_dueno.guardar(SHA, "x", True)
    assert sin_dueno.leer(SHA) is None and almacen.listar("vistas/") == [f"vistas/u1/{SHA}-{memoria._version}.json"]
    assert memoria.leer("no-es-un-hash") is None


def test_si_cambian_las_reglas_de_describir_no_usa_lo_viejo(tmp_path, monkeypatch):
    almacen = AlmacenLocal(tmp_path)
    MemoriaVistas(almacen, "u1").guardar(SHA, "Descripción con las reglas viejas", False)
    monkeypatch.setattr(memoria_vistas, "_version_prompt", lambda: "otra")
    assert MemoriaVistas(almacen, "u1").leer(SHA) is None


class MemoriaFalsa:
    def __init__(self):
        self.datos, self.recordadas = {}, 0

    def leer(self, sha):
        if sha in self.datos:
            self.recordadas += 1
        return self.datos.get(sha)

    def guardar(self, sha, descripcion, util):
        self.datos[sha] = (descripcion, util)


def test_la_segunda_vez_no_manda_las_fotos_al_modelo_y_elige_igual():
    memoria = MemoriaFalsa()
    primero = ClienteFalso(ELECCION)
    antes = asyncio.run(criticar_fotos(primero, _fotos(), TEXTOS, memoria=memoria))
    assert sum(isinstance(p, list) for p in primero.pedidos) == 3 and set(memoria.datos) == {"a", "b", "c"}
    segundo = ClienteFalso(ELECCION)
    despues = asyncio.run(criticar_fotos(segundo, _fotos(), TEXTOS, memoria=memoria))
    assert not any(isinstance(p, list) for p in segundo.pedidos)  # solo el paso de elegir
    assert memoria.recordadas == 3
    assert [(c.slide, c.pagina) for c in despues] == [(c.slide, c.pagina) for c in antes]
    assert despues.descartadas == antes.descartadas == {"a"}  # el logo sigue sin ofrecerse


def test_una_foto_que_el_modelo_no_pudo_describir_no_se_guarda():
    memoria = MemoriaFalsa()
    piscina = {"slides": [{"slide": 3, "fotos": [{"foto": "f2", "palabra_del_texto": "Piscina", "motivo": "Habla de la piscina"}]}]}
    asyncio.run(criticar_fotos(ClienteFalso(piscina, describir_falla={7}), _fotos(), TEXTOS, memoria=memoria))
    assert set(memoria.datos) == {"a", "b"}


def test_eliminar_la_cuenta_y_el_vencimiento_la_borran(tmp_path, monkeypatch):
    almacen = AlmacenLocal(tmp_path)
    MemoriaVistas(almacen, "u1").guardar(SHA, "a", True)
    MemoriaVistas(almacen, "u2").guardar(SHA, "b", True)
    assert borrar_de("u1", almacen) == 1 and [c.split("/")[1] for c in almacen.listar("vistas/")] == ["u2"]
    monkeypatch.setattr("app.fuentes.nube._plazo", lambda: timedelta(days=20))
    assert vencer_vistas(datetime.now(timezone.utc) + timedelta(days=19), almacen) == 0
    assert vencer_vistas(datetime.now(timezone.utc) + timedelta(days=21), almacen) == 1
    assert almacen.listar("vistas/") == []
