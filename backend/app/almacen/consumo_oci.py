"""SD2 · Lo que Oracle ya mide de la cuenta (OCI Monitoring): los pedidos a Object Storage del mes y los otros buckets.

El plan Always Free limita dos cosas para TODA la cuenta: el espacio y los pedidos por mes. Leerlo de Oracle es más exacto
que contarlos acá: incluye los otros proyectos, los reintentos y lo gastado con el servidor apagado. Consultar Monitoring
no gasta pedidos de Object Storage. Los datos llegan con unos minutos de demora.
"""
from __future__ import annotations

import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Any

from app import config

_log = logging.getLogger(__name__)
_ESPACIO = "oci_objectstorage"
_DIAS_RITMO = 7
Consulta = Callable[[str, datetime, datetime], list[Any]]


@lru_cache(maxsize=1)
def _consulta() -> Consulta:
    import oci

    from app.almacen.oci_storage import crear_cliente

    cliente, cuenta = crear_cliente(oci.monitoring.MonitoringClient)

    def consultar(texto: str, desde: datetime, hasta: datetime) -> list[Any]:
        pedido = oci.monitoring.models.SummarizeMetricsDataDetails(namespace=_ESPACIO, query=texto, start_time=desde,
                                                                   end_time=hasta)
        return cliente.summarize_metrics_data(cuenta, pedido, compartment_id_in_subtree=True).data

    return consultar


def _por_dia(series: list[Any]) -> dict[str, int]:
    dias: dict[str, int] = {}
    for serie in series:
        for p in serie.aggregated_datapoints:
            dia = p.timestamp.astimezone(timezone.utc).date().isoformat()
            dias[dia] = dias.get(dia, 0) + int(p.value)
    return dias


def _ultimo_por_bucket(series: list[Any]) -> dict[str, int]:
    """El último valor de cada bucket (suma sus capas: estándar, archivo…)."""
    salida: dict[str, int] = {}
    for serie in series:
        if serie.aggregated_datapoints:
            nombre = serie.dimensions.get("resourceDisplayName", "")
            valor = max(serie.aggregated_datapoints, key=lambda p: p.timestamp).value
            salida[nombre] = salida.get(nombre, 0) + int(valor)
    return salida


def _ritmo(dias: dict[str, int], ahora: datetime) -> int | None:
    """Pedidos por día de la última semana completa, o None si todavía no hay una semana de uso. El primer día con datos
    no cuenta: suele ser una carga inicial (como la copia del disco) y no el uso normal."""
    hoy = ahora.date()
    semana = [(hoy - timedelta(days=n)).isoformat() for n in range(1, _DIAS_RITMO + 1)]
    if not dias or min(dias) >= semana[-1]:
        return None
    return round(sum(dias.get(d, 0) for d in semana) / _DIAS_RITMO)


def calcular_consumo(consultar: Consulta, ahora: datetime) -> dict:
    mes = ahora.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    ayer = ahora - timedelta(days=1)
    pedidas = {
        "todos": ("AllRequests[1d].grouping().sum()", mes - timedelta(days=_DIAS_RITMO + 1)),
        "guardar": ("PutRequests[1d].grouping().sum()", mes),
        "leer": ("GetRequests[1d].grouping().sum()", mes),
        "listar": ("ListRequests[1d].grouping().sum()", mes),
        "espacio": ("StoredBytes[1h].max()", ayer),
        "objetos": ("ObjectCount[1h].max()", ayer),
    }
    with ThreadPoolExecutor(len(pedidas)) as hilos:
        futuros = {nombre: hilos.submit(consultar, texto, desde, ahora) for nombre, (texto, desde) in pedidas.items()}
        series = {nombre: f.result() for nombre, f in futuros.items()}

    dias = _por_dia(series["todos"])
    total = sum(n for dia, n in dias.items() if dia >= mes.date().isoformat())
    tipos = {t: sum(_por_dia(series[t]).values()) for t in ("guardar", "leer", "listar")}
    siguiente = (mes + timedelta(days=32)).replace(day=1)
    ritmo = _ritmo(dias, ahora)
    faltan = (siguiente - ahora).total_seconds() / 86400
    ajenos = {c: sum(v for b, v in _ultimo_por_bucket(series[s]).items() if b != config.OCI_BUCKET_NAME)
              for c, s in (("bytes", "espacio"), ("archivos", "objetos"))}
    return {
        "otros_buckets": ajenos,
        "pedidos": {"mes": total, "limite": config.OCI_LIMITE_PEDIDOS, "reinicia": siguiente.date().isoformat(),
                    "tipos": {**tipos, "otros": max(0, total - sum(tipos.values()))}, "por_dia": ritmo,
                    "proyeccion": None if ritmo is None else round(total + ritmo * faltan)},
    }


def medir_consumo(ahora: datetime) -> dict | None:
    """None si Monitoring no responde o falta el permiso: la pantalla muestra igual lo guardado y lo aclara."""
    try:
        return calcular_consumo(_consulta(), ahora)
    except Exception as exc:  # noqa: BLE001 - solo el tipo: el detalle puede traer datos de la credencial
        _log.warning("No se pudo leer el consumo en OCI Monitoring (%s)", type(exc).__name__)
        return None
