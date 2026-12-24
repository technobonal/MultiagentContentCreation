"""conftest.py — Los tests no esperan una decisión humana salvo que lo pidan (`esperar_aprobacion=True`)."""
import pytest

from app import config


@pytest.fixture(autouse=True)
def _sin_aprobacion_humana_por_defecto(monkeypatch):
    monkeypatch.setattr(config, "APROBACION_HUMANA", False)


@pytest.fixture(autouse=True)
def _sin_fotos_por_defecto(monkeypatch):
    """La licencia de las fotos está bloqueada por defecto: ningún test coloca una foto salvo que la libere."""
    monkeypatch.setattr(config, "FOTOS_LICENCIA", "")


@pytest.fixture(autouse=True)
def _sin_pausa_entre_fotos(monkeypatch):
    """Los tests no esperan entre foto y foto (salvo el que prueba la pausa, que la fija a mano)."""
    monkeypatch.setattr(config, "FOTOS_PAUSA_SEG", 0.0)
    monkeypatch.setattr(config, "ARTE_PAUSA_SEG", 0.0)  # ni entre slide y slide del director de arte


@pytest.fixture(autouse=True)
def _sin_tope_de_registros(monkeypatch):
    """El tope de registros vive en memoria: cada test arranca con uno vacío y sin límite (salvo el que lo prueba)."""
    from app.cuentas import limite_registro
    monkeypatch.setattr(limite_registro, "LIMITE", limite_registro.LimiteRegistros(0, 0))


@pytest.fixture(autouse=True)
def _sin_critico_visual(monkeypatch):
    """El crítico visual llama a Cloudflare: apagado salvo en los tests que lo prueban con un cliente falso."""
    monkeypatch.setattr(config, "CRITICO_VISUAL", False)


@pytest.fixture(autouse=True)
def _sin_escribir_en_el_registro_real(tmp_path, monkeypatch):
    """Ningún test toca el registro de rechazos de la persona: de ahí van a aprender los agentes."""
    monkeypatch.setattr(config, "RECHAZOS_ARCHIVO", tmp_path / "rechazos.jsonl")
    monkeypatch.setattr(config, "METRICAS_ARCHIVO", tmp_path / "metricas_runs.jsonl")
    monkeypatch.setattr(config, "LECCIONES_ARCHIVO", tmp_path / "lecciones.json")


@pytest.fixture(autouse=True)
def _almacen_temporal(tmp_path, monkeypatch):
    """P2a: los runs que guarde un test van a una carpeta temporal, nunca a backend/datos/almacen."""
    monkeypatch.setattr(config, "ALMACEN", "local")  # aunque el .env diga oci: un test nunca escribe en la nube
    monkeypatch.setattr(config, "VIDEOS_TEMP_DIR", tmp_path / "videos_temporales")
    monkeypatch.setattr(config, "SUBIDAS_TEMP_DIR", tmp_path / "subidas_temporales")
    monkeypatch.setattr(config, "ALMACEN_DIR", tmp_path / "almacen")


@pytest.fixture(autouse=True)
def _cuentas_apagadas(monkeypatch):
    """SD1: la suite no hereda el `.env` de quien la corre (CUENTAS=1, dueño legado). Cada test que prueba cuentas
    las enciende con monkeypatch."""
    monkeypatch.setattr(config, "CUENTAS", False)
    monkeypatch.setattr(config, "CUENTAS_DUENO_LEGADO", "")
    monkeypatch.setattr(config, "ADMIN_EMAILS", set())
    monkeypatch.setattr(config, "SMTP_SERVIDOR", "")  # ningún test manda un correo de verdad
    monkeypatch.setattr(config, "REGISTRO_ABIERTO", True)
