"""oci_storage.py — SD2 (P2b) · Almacén en un bucket de OCI Object Storage. Se activa con `ALMACEN=oci`.

La conexión está adaptada del servidor de Object Storage de otro proyecto de Frank. Credenciales, en este orden:
  1. `OCI_LOCAL_DEV=1`: el archivo `~/.oci/config` de esta máquina (desarrollo).
  2. `OCI_USER_OCID`, `OCI_TENANCY_OCID`, `OCI_FINGERPRINT`, `OCI_REGION` y `OCI_PRIVATE_KEY` (servidor fuera de OCI).
  3. Instance Principal (servidor dentro de OCI: sin claves guardadas); si no hay, `~/.oci/config`.
Ningún mensaje de error incluye valores de las credenciales.
"""
from __future__ import annotations

import os
import threading
import time
from collections.abc import Callable, Iterator
from datetime import datetime
from typing import Any

from app.almacen import AlmacenError, Objeto, validar_clave

_VARS_API_KEY = ("OCI_USER_OCID", "OCI_TENANCY_OCID", "OCI_FINGERPRINT", "OCI_REGION", "OCI_PRIVATE_KEY")
_TIMEOUT_SEG = (5, 60)  # conectar, leer
# La sesión y la cuenta se leen en CADA pedido: sin esta memoria corta, cada clic pagaría dos viajes a la nube.
_PREFIJO_MEMORIA = "cuentas/"
_MEMORIA_SEG = 10.0


def _config_desde_entorno() -> dict | None:
    """La config de la API key, o None si no hay ninguna variable. Si faltan algunas, falla diciendo cuáles."""
    valores = {nombre: (os.environ.get(nombre) or "").strip() for nombre in _VARS_API_KEY}
    if not any(valores.values()):
        return None
    faltan = [nombre for nombre, valor in valores.items() if not valor]
    if faltan:
        raise AlmacenError("Configuración de OCI incompleta. Faltan variables: " + ", ".join(faltan))
    return {
        "user": valores["OCI_USER_OCID"],
        "tenancy": valores["OCI_TENANCY_OCID"],
        "fingerprint": valores["OCI_FINGERPRINT"],
        "region": valores["OCI_REGION"],
        # Algunos paneles guardan los saltos de línea de la clave como «\n» escritos.
        "key_content": valores["OCI_PRIVATE_KEY"].replace("\\n", "\n"),
    }


def crear_cliente(clase: Callable[..., Any]) -> tuple[Any, str]:
    """Un cliente de OCI de esa clase con las credenciales de la plataforma, y el id de la cuenta (tenancy)."""
    import oci

    opciones = {"timeout": _TIMEOUT_SEG, "retry_strategy": oci.retry.DEFAULT_RETRY_STRATEGY}
    if os.environ.get("OCI_LOCAL_DEV") == "1":
        datos = oci.config.from_file()
    elif (propia := _config_desde_entorno()) is not None:
        oci.config.validate_config(propia)
        datos = propia
    else:
        try:
            firmante = oci.auth.signers.InstancePrincipalsSecurityTokenSigner()
            return clase({}, signer=firmante, **opciones), firmante.tenancy_id
        except Exception:  # noqa: BLE001 - fuera de OCI no hay Instance Principal: queda el archivo local
            datos = oci.config.from_file()
    return clase(datos, **opciones), datos["tenancy"]


def conectar() -> tuple[Any, str]:
    """El cliente de Object Storage y el namespace de la cuenta."""
    import oci

    try:
        cliente, _ = crear_cliente(oci.object_storage.ObjectStorageClient)
        return cliente, cliente.get_namespace().data
    except AlmacenError:
        raise
    except Exception as exc:  # noqa: BLE001 - se informa el tipo, no el detalle (podría traer datos de la credencial)
        raise AlmacenError(f"No se pudo conectar con OCI ({type(exc).__name__}). Revisá las credenciales.") from exc


def _motivo(exc: Exception) -> str:
    estado, codigo = getattr(exc, "status", None), getattr(exc, "code", None)
    return f"{estado} {codigo}" if estado else type(exc).__name__


class AlmacenOCI:
    def __init__(self, cliente: Any, namespace: str, bucket: str, prefijo: str, reloj=time.monotonic):
        self.cliente, self.namespace, self.bucket = cliente, namespace, bucket
        self.prefijo = validar_clave(prefijo.strip("/")) + "/"  # nunca la raíz: el bucket lo usan otros proyectos
        self._reloj = reloj
        self._memoria: dict[str, tuple[float, bytes]] = {}
        self._candado = threading.Lock()

    def _recordar(self, clave: str, datos: bytes) -> None:
        if clave.startswith(_PREFIJO_MEMORIA):
            ahora = self._reloj()
            with self._candado:
                self._memoria = {c: v for c, v in self._memoria.items() if v[0] > ahora}
                self._memoria[clave] = (ahora + _MEMORIA_SEG, datos)

    def guardar(self, clave: str, datos: bytes, tipo: str = "application/octet-stream") -> None:
        nombre = self.prefijo + validar_clave(clave)
        try:
            self.cliente.put_object(self.namespace, self.bucket, nombre, datos, content_type=tipo)
        except Exception as exc:  # noqa: BLE001 - red, permisos o servicio: quien llama solo conoce AlmacenError
            with self._candado:
                self._memoria.pop(clave, None)
            raise AlmacenError(f"No se pudo guardar {clave} en OCI: {_motivo(exc)}") from exc
        self._recordar(clave, datos)

    def leer(self, clave: str) -> bytes | None:
        nombre = self.prefijo + validar_clave(clave)
        with self._candado:
            recordado = self._memoria.get(clave)
        if recordado and recordado[0] > self._reloj():
            return recordado[1]
        try:
            datos = self.cliente.get_object(self.namespace, self.bucket, nombre).data.content
        except Exception as exc:  # noqa: BLE001
            # OCI también responde 404 si falta el bucket o el permiso. Tomarlo como «no existe» haría creer que no hay
            # usuarios, y la próxima alta pisaría el archivo: solo ObjectNotFound es un objeto que no está.
            if getattr(exc, "status", None) == 404 and getattr(exc, "code", None) == "ObjectNotFound":
                return None
            raise AlmacenError(f"No se pudo leer {clave} de OCI: {_motivo(exc)}") from exc
        self._recordar(clave, datos)
        return datos

    def listar(self, prefijo: str) -> list[str]:
        return sorted(self.fechas(prefijo))

    def fechas(self, prefijo: str) -> dict[str, datetime]:
        return {o.name[len(self.prefijo):]: o.time_created
                for o in self._recorrer(self.prefijo + prefijo, "name,timeCreated")}

    def _recorrer(self, prefijo: str, campos: str) -> Iterator[Any]:
        inicio = None
        while True:
            opciones = {"start": inicio} if inicio else {}
            try:
                pagina = self.cliente.list_objects(self.namespace, self.bucket, prefix=prefijo, fields=campos,
                                                    **opciones).data
            except Exception as exc:  # noqa: BLE001
                raise AlmacenError(f"No se pudo listar «{prefijo}» en OCI: {_motivo(exc)}") from exc
            yield from pagina.objects
            inicio = pagina.next_start_with
            if not inicio:
                return

    def inventario(self) -> tuple[list[Objeto], dict[str, int]]:
        # Recorre el bucket entero: los otros proyectos comparten el límite. De ellos solo se suma el tamaño.
        propios: list[Objeto] = []
        ajenos = {"bytes": 0, "archivos": 0}
        for o in self._recorrer("", "name,size,timeCreated"):
            if o.name.startswith(self.prefijo):
                propios.append(Objeto(o.name[len(self.prefijo):], o.size or 0, o.time_created))
            else:
                ajenos["bytes"] += o.size or 0
                ajenos["archivos"] += 1
        return propios, ajenos

    def borrar(self, clave: str) -> None:
        nombre = self.prefijo + validar_clave(clave)
        with self._candado:
            self._memoria.pop(clave, None)
        try:
            self.cliente.delete_object(self.namespace, self.bucket, nombre)
        except Exception as exc:  # noqa: BLE001
            if getattr(exc, "status", None) == 404 and getattr(exc, "code", None) == "ObjectNotFound":
                return
            raise AlmacenError(f"No se pudo borrar {clave} en OCI: {_motivo(exc)}") from exc
