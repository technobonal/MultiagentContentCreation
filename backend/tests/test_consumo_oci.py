"""SD2 · Pedidos del mes y otros buckets, según OCI Monitoring (con una consulta de mentira)."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace as N

from app import config
from app.almacen import consumo_oci
from app.almacen.consumo_oci import calcular_consumo, medir_consumo

AHORA = datetime(2026, 12, 21, 12, tzinfo=timezone.utc)


def _serie(puntos, bucket="b"):
    return N(dimensions={"resourceDisplayName": bucket},
             aggregated_datapoints=[N(timestamp=t, value=float(v)) for t, v in puntos])


def _consulta(dias, **metricas):
    todos = [_serie([(datetime(2026, 12, 1, tzinfo=timezone.utc) + timedelta(days=d - 1), n) for d, n in dias.items()])]
    return lambda texto, desde, hasta: metricas.get(texto.split("[")[0], todos if texto.startswith("AllRequests") else [])


def test_suma_solo_el_mes_y_separa_por_tipo():
    dia = AHORA.replace(hour=0)
    d = calcular_consumo(_consulta({0: 900, 21: 100}, PutRequests=[_serie([(dia, 30)])], GetRequests=[_serie([(dia, 60)])]), AHORA)
    p = d["pedidos"]
    assert p["mes"] == 100 and p["tipos"] == {"guardar": 30, "leer": 60, "listar": 0, "otros": 10}
    assert p["reinicia"] == "2027-01-01" and p["limite"] == config.OCI_LIMITE_PEDIDOS


def test_no_proyecta_hasta_tener_una_semana_despues_de_la_carga_inicial():
    recien = calcular_consumo(_consulta({14: 5000, 20: 70}), AHORA)["pedidos"]
    assert recien["por_dia"] is None and recien["proyeccion"] is None
    p = calcular_consumo(_consulta({13: 5000, 14: 70, 20: 70}), AHORA)["pedidos"]
    assert p["por_dia"] == 20 and p["proyeccion"] == 5140 + 20 * 10.5


def test_suma_el_ultimo_valor_de_los_otros_buckets():
    antes = AHORA - timedelta(hours=2)
    espacio = [_serie([(antes, 1), (AHORA, 40)], "otro"), _serie([(AHORA, 5)], "web"), _serie([(AHORA, 999)], config.OCI_BUCKET_NAME)]
    d = calcular_consumo(_consulta({}, StoredBytes=espacio, ObjectCount=[_serie([(AHORA, 3)], "otro")]), AHORA)
    assert d["otros_buckets"] == {"bytes": 45, "archivos": 3} and d["pedidos"]["mes"] == 0


def test_si_monitoring_falla_no_tumba_la_pantalla(monkeypatch, caplog):
    def falla():
        raise RuntimeError("detalle sensible")

    monkeypatch.setattr(consumo_oci, "_consulta", falla)
    assert medir_consumo(AHORA) is None and "sensible" not in caplog.text
