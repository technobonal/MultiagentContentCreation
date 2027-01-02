"""Respaldo del revisor en Cloudflare: cuándo entra, cuándo no y que nunca rompe la espera de siempre (sin red)."""

import asyncio

import httpx
import pytest

from app import config
from app.agentes.cliente_llm import LimitadorTokens, LLMError
from app.agentes.respaldo_cloudflare import RespaldoCloudflare, RespuestaExterna
from tests.test_cliente_llm import MSGS, REV_A, REV_B, RelojFalso, SDKFalso, _cliente, _err, _resp

CUENTA = "a" * 32


def _afuera(respuesta=RespuestaExterna("{}", "@cf/x", "stop", 30)):
    """Respaldo falso que anota cada pedido."""
    async def pedir(mensajes, **kw):
        pedir.pedidos.append((mensajes, kw))
        if isinstance(respuesta, Exception):
            raise respuesta
        return respuesta
    pedir.pedidos = []
    return pedir


def _sin_cupo(afuera, *guion, bloqueo=40.0, **kw):
    """Cliente con los dos modelos del revisor bloqueados `bloqueo` segundos."""
    reloj = RelojFalso()
    limitador = LimitadorTokens(tpm_defecto=100000, rpm_defecto=1000, reloj=reloj)
    for m in (REV_A, REV_B):
        limitador.bloquear(m, bloqueo)
    cliente = _cliente(SDKFalso(*guion), reloj, limitador=limitador, respaldo_externo=afuera,
                       respaldo_externo_tras_seg=4, fallback_por_rol={"revisor_a": [REV_A, REV_B]}, **kw)
    return cliente, reloj


def test_con_espera_larga_contesta_el_respaldo_sin_dormir():
    afuera = _afuera()
    cliente, reloj = _sin_cupo(afuera)
    r = asyncio.run(cliente.completar("revisor_a", MSGS, max_tokens=70))
    assert (r.modelo, r.fallback, r.motivo_salto, reloj.dormidos) == ("@cf/x", True, "cupo", [])
    assert afuera.pedidos == [(MSGS, {"max_tokens": 70, "temperatura": 0.2, "json_mode": True})]
    assert cliente.metricas()["respaldo"] == 1 and cliente.metricas()["tokens"] == 30


def test_con_espera_corta_se_espera_a_groq():
    afuera = _afuera()
    cliente, reloj = _sin_cupo(afuera, _resp(), bloqueo=3.0)
    assert asyncio.run(cliente.completar("revisor_a", MSGS)).modelo == REV_A
    assert afuera.pedidos == [] and len(reloj.dormidos) == 1


@pytest.mark.parametrize("falla", [None, RuntimeError("x")])
def test_si_el_respaldo_falla_se_espera_como_antes_y_no_se_insiste(falla):
    afuera = _afuera(falla)
    cliente, reloj = _sin_cupo(afuera, _resp())

    async def dos():
        primera = await cliente.completar("revisor_a", MSGS)
        for m in (REV_A, REV_B):
            cliente.limitador.bloquear(m, 40)
        cliente.sdk.guion.append(_resp())
        return primera, await cliente.completar("revisor_a", MSGS)

    assert [r.modelo for r in asyncio.run(dos())] == [REV_A, REV_A]
    assert len(afuera.pedidos) == 1 and len(reloj.dormidos) == 2


def test_el_redactor_nunca_usa_el_respaldo_del_revisor():
    afuera = _afuera()
    cliente, _ = _sin_cupo(afuera, _err(500), _err(500), _err(500), _err(500))
    with pytest.raises(LLMError):
        asyncio.run(cliente.completar("redactor", MSGS))
    assert afuera.pedidos == []


def test_si_groq_falla_del_todo_contesta_el_respaldo():
    afuera = _afuera()
    cliente, _ = _sin_cupo(afuera, _err(500), _err(500), bloqueo=0.0)
    r = asyncio.run(cliente.completar("revisor_a", MSGS))
    assert (r.modelo, r.motivo_salto) == ("@cf/x", "falla_tecnica")


def _cuerpo(texto='{"a": 1}', fin="stop"):
    return {"choices": [{"message": {"content": texto}, "finish_reason": fin}], "usage": {"total_tokens": 9}}


def _pedir(*guion, modelos=("@cf/openai/gpt-oss-20b", "@cf/otro")):
    """Corre el respaldo con respuestas HTTP falsas; devuelve (respuesta, cuerpos enviados)."""
    pasos, enviados = list(guion), []

    async def enviar(url, cabeceras, cuerpo, timeout):
        enviados.append(cuerpo)
        paso = pasos.pop(0)
        if isinstance(paso, Exception):
            raise paso
        return paso
    r = RespaldoCloudflare("clave", CUENTA, modelos, enviar)
    return asyncio.run(r(MSGS, max_tokens=50, temperatura=0.1, json_mode=True)), enviados


def test_cloudflare_devuelve_el_texto_y_manda_el_mismo_pedido():
    r, enviados = _pedir((200, _cuerpo()))
    assert r == RespuestaExterna('{"a": 1}', "@cf/openai/gpt-oss-20b", "stop", 9)
    assert enviados[0]["messages"] == MSGS and enviados[0]["max_tokens"] == 50
    assert enviados[0]["reasoning_effort"] == config.NIVEL_RAZONAMIENTO_GPT_OSS


@pytest.mark.parametrize("primero", [
    (429, None), (200, _cuerpo(fin="length")), (200, _cuerpo("  ")), (200, None), httpx.ReadTimeout("x"),
])
def test_una_respuesta_inutil_pasa_al_segundo_modelo(primero):
    r, enviados = _pedir(primero, (200, _cuerpo()))
    assert r.modelo == "@cf/otro" and "reasoning_effort" not in enviados[1]


def test_sin_claves_o_con_modelos_ajenos_no_esta_disponible():
    assert not RespaldoCloudflare("", CUENTA).disponible
    assert not RespaldoCloudflare("clave", "corta").disponible
    assert not RespaldoCloudflare("clave", CUENTA, ("openai/otro",)).disponible
    assert _pedir((500, None), (500, None))[0] is None


def test_el_respaldo_es_de_la_familia_del_revisor_y_no_la_del_redactor():
    familia = config.GROQ_MODELO_REDACTOR.split("/")[0]
    assert all("gpt-oss" in m and familia not in m for m in config.REVISOR_RESPALDO_MODELOS)
