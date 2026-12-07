"""La huella de los contratos: la misma en el servidor y en el build de la página (scripts/huella-contratos.mjs)."""
import shutil
import subprocess

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import app
from app.version import huella_actual, huella_contratos, pagina_actual


def test_la_huella_cambia_si_cambia_un_contrato_y_no_por_los_saltos_de_linea(tmp_path):
    (tmp_path / "events").mkdir()
    esquema = tmp_path / "events" / "a.schema.json"
    esquema.write_bytes(b'{"type": "object"}\n')
    base = huella_contratos(tmp_path)
    esquema.write_bytes(b'{"type": "object"}\r\n')
    assert huella_contratos(tmp_path) == base
    (tmp_path / "otro.json").write_text("{}")  # no es un esquema: no cuenta
    assert huella_contratos(tmp_path) == base
    esquema.write_bytes(b'{"type": "string"}\n')
    assert huella_contratos(tmp_path) != base


def test_get_version_publica_la_huella_sin_cache():
    r = TestClient(app).get("/api/version")
    assert r.status_code == 200
    assert r.json() == {"contratos": huella_actual(), "pagina": pagina_actual(config.FRONTEND_DIST)}
    assert r.headers["cache-control"] == "no-store"


@pytest.mark.skipif(shutil.which("node") is None, reason="sin Node no se puede comparar con el build")
def test_la_huella_es_la_misma_que_calcula_el_build_de_la_pagina():
    script = config.RAIZ_PROYECTO / "frontend" / "scripts" / "huella-contratos.mjs"
    salida = subprocess.run(["node", str(script), str(config.CONTRATOS_DIR)], capture_output=True, text=True, check=True)
    assert salida.stdout.strip() == huella_contratos(config.CONTRATOS_DIR)


def test_la_pagina_se_reconoce_por_su_script_principal(tmp_path):
    assert pagina_actual(tmp_path) is None  # sin build (desarrollo con Vite)
    (tmp_path / "index.html").write_text('<script type="module" crossorigin src="/assets/index-DN3xIb2G.js"></script>')
    assert pagina_actual(tmp_path) == "index-DN3xIb2G.js"
