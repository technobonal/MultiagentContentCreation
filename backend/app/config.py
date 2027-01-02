"""Configuración del backend: rutas y límites.

Los valores se leen del entorno para poder ajustarlos sin tocar código
(por ejemplo, en OCI). Si la variable no existe, se usa el valor por defecto.
"""

import os
from pathlib import Path

# Raíz del proyecto: este archivo vive en backend/app/, así que se suben dos niveles.
RAIZ_PROYECTO = Path(__file__).resolve().parents[2]

# S1: la página compilada (`npm run build`) que sirve el mismo backend en modo «siempre encendido».
# Si la carpeta no existe (desarrollo con Vite en :5173), no se sirve nada y todo sigue igual.
FRONTEND_DIST = Path(os.environ.get("FRONTEND_DIST", str(RAIZ_PROYECTO / "frontend" / "dist")))

# Si existe un archivo .env en la raíz (y python-dotenv está instalado), se cargan sus variables.
# Nunca pisa variables ya definidas en el entorno. El .env NO debe subirse a git.
try:
    from dotenv import load_dotenv

    load_dotenv(RAIZ_PROYECTO / ".env", override=False)
except ImportError:
    pass  # sin python-dotenv, solo se usa el entorno del sistema

# Carpeta con los esquemas JSON (fuente de verdad compartida con el frontend).
CONTRATOS_DIR = RAIZ_PROYECTO / "contracts"

# Carpeta con las secuencias grabadas (origen "grabado").
GRABACIONES_DIR = CONTRATOS_DIR / "recordings"

# Catálogo de plantillas: una carpeta por plantilla, con su card.json dentro.
CATALOGO_DIR = RAIZ_PROYECTO / "templates" / "catalog"

# Carpeta con los kits de marca y nombre (sin .json) del kit que usa el relleno del paso 1.
KITS_DIR = RAIZ_PROYECTO / "templates" / "brand-kits"
KIT_MARCA = os.environ.get("KIT_MARCA", "mvp")

# Brecha máxima, en segundos, entre dos eventos consecutivos al emitirlos (repeticiones 1x/2x/3x de un run guardado).
# Tiene que ser mayor que la pausa entre fotos (FOTOS_PAUSA_SEG, 3,5 s): con 2 s cada escena de foto (~3 s) se cortaba
# antes de colocarla. Si el valor del entorno no es un número, falla al arrancar (error visible, no silencioso).
BRECHA_MAX_SEG = float(os.environ.get("BRECHA_MAX_SEG", "4"))

# Tamaño máximo de un evento serializado, en bytes (64 KB por defecto).
TAM_MAX_EVENTO_BYTES = int(os.environ.get("TAM_MAX_EVENTO_BYTES", str(64 * 1024)))

# Orígenes permitidos por CORS, separados por coma. Vacío = sin CORS (se usa el proxy de Vite).
CORS_ORIGENES = [
    origen.strip()
    for origen in os.environ.get("CORS_ORIGENES", "").split(",")
    if origen.strip()  # descarta entradas vacías (por ejemplo, una coma final)
]

# Modo de ejecución de POST /api/runs: "relleno" (secuencia grabada, sin LLM) o "real" (agentes con Groq).
# Se normaliza (espacios y mayúsculas) y un valor vacío cuenta como "relleno". Un valor inválido
# falla al arrancar (error visible, no silencioso).
MODOS_RUN = ("relleno", "real")
MODO_RUN = os.environ.get("MODO_RUN", "").strip().lower() or "relleno"
if MODO_RUN not in MODOS_RUN:  # valor fuera de la lista: no se arranca con un modo desconocido
    raise ValueError(f"MODO_RUN debe ser uno de {MODOS_RUN}; llegó {MODO_RUN!r}")

# Ejecuciones simultáneas en curso. Superado el límite, POST /api/runs responde 429.
# En modo real el límite por defecto es menor (2): los runs comparten el cupo de tokens de Groq,
# así que más ejecuciones a la vez solo se encolan y parecen congeladas.
MAX_RUNS_ACTIVOS = int(os.environ.get("MAX_RUNS_ACTIVOS", "2" if MODO_RUN == "real" else "3"))

# Ejecuciones terminadas que se conservan en memoria; las más viejas se descartan.
MAX_RUNS_CONSERVADOS = int(os.environ.get("MAX_RUNS_CONSERVADOS", "20"))
# SD3a · Cuántos carruseles pueden esperar turno (MAX_RUNS_ACTIVOS generan a la vez). Con la fila llena: 429.
MAX_RUNS_EN_FILA = int(os.environ.get("MAX_RUNS_EN_FILA", "20"))

# Pausa, en segundos, entre eventos del relleno (para que el lienzo se vea avanzar).
RITMO_RELLENO_SEG = float(os.environ.get("RITMO_RELLENO_SEG", "0.6"))

# Cada cuántos segundos sin eventos se envía un latido ": ping" (Nginx corta a los 60 s sin tráfico).
LATIDO_SEG = float(os.environ.get("LATIDO_SEG", "15"))

# --- Paso 2 (fase 2): carga de la fuente ---

# Carpeta del servidor donde viven las fuentes (.md y .txt). La `referencia` de la
# entrada se resuelve solo por nombre de archivo dentro de esta carpeta.
FUENTES_DIR = Path(os.environ.get("FUENTES_DIR", str(RAIZ_PROYECTO / "backend" / "fuentes")))

# Tamaño máximo de un archivo de fuente, en bytes (200 KB por defecto).
FUENTE_MAX_BYTES = int(os.environ.get("FUENTE_MAX_BYTES", str(200 * 1024)))

# Tamaño máximo, en caracteres, de cada fragmento en que se indexa la fuente.
FRAGMENTO_MAX_CHARS = int(os.environ.get("FRAGMENTO_MAX_CHARS", "1000"))

# PDF con texto (tanda de fuentes en PDF): páginas máximas y texto mínimo por página. Por debajo del mínimo el
# PDF se considera escaneado y se rechaza (el OCR todavía no está conectado). El tope de tamaño del texto
# extraído es FUENTE_MAX_BYTES, igual que para .md y .txt.
PDF_MAX_BYTES = int(os.environ.get("PDF_MAX_BYTES", str(10 * 1024 * 1024)))  # peso del ARCHIVO (un PDF pesa mucho más que su texto)
# SD1f-3 · Fotos propias para el carrusel (JPG/PNG): peso máximo del archivo y píxeles máximos (frena imágenes bomba).
FOTO_MAX_BYTES = int(os.environ.get("FOTO_MAX_BYTES", str(10 * 1024 * 1024)))
FOTO_MAX_PIXELES = int(os.environ.get("FOTO_MAX_PIXELES", str(50_000_000)))
PDF_MAX_PAGINAS = int(os.environ.get("PDF_MAX_PAGINAS", "40"))
PDF_MIN_CARACTERES_POR_PAGINA = int(os.environ.get("PDF_MIN_CARACTERES_POR_PAGINA", "80"))

# OCR de PDF escaneados (rapidocr, local; el modelo se descarga la primera vez). Solo se usa cuando el PDF no trae capa de texto; con PDF_OCR=0 un
# PDF escaneado se rechaza como antes (`pdf_sin_texto`). Tarda unos 3 s por página, por eso el tope de páginas.
PDF_OCR_MAX_PAGINAS = int(os.environ.get("PDF_OCR_MAX_PAGINAS", "20"))
PDF_OCR_LADO_MAX_PX = int(os.environ.get("PDF_OCR_LADO_MAX_PX", "2000"))  # lado mayor de la imagen que se lee

# --- Paso 2 (fase 2): cliente LLM (Groq) ---

# Clave de Groq. Vacía = sin clave (el modo real no arranca; MODO_RUN=relleno sigue disponible).
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "")

# Modelos por rol (los del spike de fidelidad v3b). Redactor y revisores deben ser de familias distintas.
GROQ_MODELO_REDACTOR = os.environ.get("GROQ_MODELO_REDACTOR", "qwen/qwen3.8-27b")
GROQ_MODELO_ESTRATEGA = os.environ.get("GROQ_MODELO_ESTRATEGA", GROQ_MODELO_REDACTOR)
GROQ_MODELO_REVISOR_A = os.environ.get("GROQ_MODELO_REVISOR_A", "openai/gpt-oss-120b")
GROQ_MODELO_REVISOR_B = os.environ.get("GROQ_MODELO_REVISOR_B", "openai/gpt-oss-20b")

# Límites del plan gratuito de Groq por modelo (tokens y peticiones por minuto). Ajustar si cambia el plan.
# Nivel del log del backend (`app.*`). INFO muestra el resumen de tiempos por etapa de cada run.
LOG_NIVEL = (os.environ.get("LOG_NIVEL") or "INFO").upper()

GROQ_TPM = int(os.environ.get("GROQ_TPM", "8000"))
GROQ_RPM = int(os.environ.get("GROQ_RPM", "30"))

# Tope por llamada al LLM, en segundos.
LLM_TIMEOUT_SEG = float(os.environ.get("LLM_TIMEOUT_SEG", "30"))

# Máximo de segundos que una llamada espera cupo de tokens antes de fallar con "sin_cupo".
LLM_ESPERA_MAX_SEG = float(os.environ.get("LLM_ESPERA_MAX_SEG", "90"))

# Tokens de salida que se piden por defecto (y que se reservan en el límite por minuto).
LLM_MAX_TOKENS = int(os.environ.get("LLM_MAX_TOKENS", "1500"))

# Segundos que un modelo queda bloqueado tras un 429 cuando el mensaje de Groq NO trae la pista de espera
# («try again in Xs»). Si la trae, se usa esa pista (ver LLM_COLCHON_429_SEG y LLM_BLOQUEO_429_MAX_SEG).
LLM_BLOQUEO_429_SEG = float(os.environ.get("LLM_BLOQUEO_429_SEG", "20"))

# --- Tanda 1 de velocidad: espera exacta tras un 429 ---
# Medido en el run run_db6c83fe: qwen tiene un límite de tokens de SALIDA por minuto (OTPM = 1000) que no aparece
# en la consola de Groq pero sí en el mensaje del 429. Groq dice cuánto esperar y el cliente lo respeta.

# Segundos que se suman a la pista de Groq para no volver a chocar justo en el borde de la ventana.
LLM_COLCHON_429_SEG = float(os.environ.get("LLM_COLCHON_429_SEG", "0.5"))

# Tope, en segundos, del bloqueo de un modelo tras un 429 con pista (una pista absurda no lo deja fuera del run).
LLM_BLOQUEO_429_MAX_SEG = float(os.environ.get("LLM_BLOQUEO_429_MAX_SEG", "60"))

# --- Tanda 10B: menos espera por cupo (medido en la tanda 10A) ---

def _mapa_de_enteros(texto: str) -> dict[str, int]:
    """Convierte «modelo=valor,modelo=valor» en un diccionario; vacío si no hay nada.

    Un par mal escrito falla al arrancar (error visible, no silencioso).
    """
    mapa: dict[str, int] = {}
    # Cada par separado por coma aporta un modelo y su valor.
    for par in texto.split(","):
        if not par.strip():  # descarta entradas vacías (por ejemplo, una coma final)
            continue
        modelo, _, valor = par.partition("=")
        mapa[modelo.strip()] = int(valor)  # int() falla si falta el "=" o el valor no es un número
    return mapa


# Tokens por minuto de cada modelo cuando difieren de GROQ_TPM, por ejemplo
# GROQ_TPM_POR_MODELO="qwen/qwen3.8-27b=6000,openai/gpt-oss-20b=8000". Sin valor, todos usan GROQ_TPM.
# Los números reales de tu cuenta están en la consola de Groq (sección de límites).
GROQ_TPM_POR_MODELO = _mapa_de_enteros(os.environ.get("GROQ_TPM_POR_MODELO", ""))

# Tope de max_tokens por modelo (2026-12-22, run_7dbe7125): qwen tiene un límite de 1000 tokens de SALIDA por minuto
# y Groq rechaza SIEMPRE un pedido con más («Request too large»). El corrector en lote pedía 1200 y el estratega 1200:
# la llamada se perdía y el slide caía en gpt-oss, que es la ventana del revisor. Recortado, qwen responde (la salida
# real del redactor: p99 922 tokens).
LLM_TOPE_SALIDA_POR_MODELO = _mapa_de_enteros(
    os.environ.get("LLM_TOPE_SALIDA_POR_MODELO", "qwen/qwen3.8-27b=1000")
)

# Tokens de salida que se piden (y se reservan en el límite por minuto) en cada llamada del revisor de
# fidelidad. Medido en la 10A: una llamada gasta entre 1.200 y 1.750 tokens en total, entrada incluida.
LLM_MAX_TOKENS_REVISOR = int(os.environ.get("LLM_MAX_TOKENS_REVISOR", "2000"))

# Cuántos slides revisa el revisor de fidelidad en UNA llamada (tanda 2 de velocidad, 2026-11-25). El prompt fijo
# pesa ~813 tokens de los ~1.100 de entrada de cada llamada y Groq no devolvió tokens cacheados, así que revisar
# 3 slides por llamada ahorra ~1.600 tokens por pasada. 1 = una llamada por slide (comportamiento anterior).
LLM_REVISOR_SLIDES_POR_LLAMADA = int(os.environ.get("LLM_REVISOR_SLIDES_POR_LLAMADA", "3"))
if LLM_REVISOR_SLIDES_POR_LLAMADA < 1:  # sin slides por llamada no hay revisión posible
    raise ValueError(f"LLM_REVISOR_SLIDES_POR_LLAMADA debe ser 1 o más; llegó {LLM_REVISOR_SLIDES_POR_LLAMADA}")

# CR1 · Corrección en lote: cuántos slides marcados reescribe el redactor en UNA llamada (1 = una llamada por slide,
# como antes). Lotes chicos: qwen admite ~1.000 tokens de salida por minuto y cada slide reescrito son unos 300.
CORRECCION_LOTE_MAX = int(os.environ.get("CORRECCION_LOTE_MAX", "3"))
if CORRECCION_LOTE_MAX < 1:
    raise ValueError(f"CORRECCION_LOTE_MAX debe ser 1 o más; llegó {CORRECCION_LOTE_MAX}")

# Cadena de modelos del revisor, separados por coma (el primero es el que se pide). Ambos son gpt-oss, distintos
# de la familia del redactor (qwen), así el revisor sigue siendo independiente y gana una segunda ventana de tokens.
GROQ_FALLBACK_REVISOR = [
    m.strip()
    for m in os.environ.get("GROQ_FALLBACK_REVISOR", f"{GROQ_MODELO_REVISOR_A},{GROQ_MODELO_REVISOR_B}").split(",")
    if m.strip()  # descarta entradas vacías
]

# --- Tanda 8F: tope global por ejecución real ---

# Máximo de segundos que puede durar UN run real completo (de run_iniciada a run_finalizada).
# Al vencer, el run se corta con un run_error visible y libera su cupo de MAX_RUNS_ACTIVOS.
# Debe dar margen a varias llamadas al LLM con espera de cupo (ver LLM_ESPERA_MAX_SEG). 0 o menos = sin tope.
RUN_TIMEOUT_SEG = float(os.environ.get("RUN_TIMEOUT_SEG", "600"))

# --- Tanda 2A: cadenas por rol, reserva realista y respaldo solo por falla ---
# Medido en el run run_348cc81c: el redactor saltaba a gpt-oss sin falla técnica (qwen sin cupo por una reserva
# inflada), gastaba 2 o 3 veces más tokens y dejaba sin ventana al revisor. Estas variables lo corrigen.


def _lista_de_texto(texto: str) -> list[str]:
    """Convierte «a,b,c» en una lista de textos sin espacios y sin entradas vacías."""
    # Cada entrada separada por coma se limpia; las vacías (por ejemplo, una coma final) se descartan.
    return [parte.strip() for parte in texto.split(",") if parte.strip()]


# Modelo de respaldo del estratega y el redactor (solo se usa si qwen falla por motivos técnicos).
GROQ_MODELO_RESPALDO = os.environ.get("GROQ_MODELO_RESPALDO", "openai/gpt-oss-20b")

# Cadena de cada rol: el primero es el que se pide y los siguientes son el respaldo, en orden.
# Por defecto el 120b queda libre para el revisor (el respaldo es solo el 20b).
GROQ_FALLBACK_ESTRATEGA = _lista_de_texto(
    os.environ.get("GROQ_FALLBACK_ESTRATEGA", f"{GROQ_MODELO_ESTRATEGA},{GROQ_MODELO_RESPALDO}")
)
# Último recurso del redactor (y del corrector): el modelo principal del revisor. Solo entra si qwen y el 20b no tienen
# cupo (run_d95dcd67: 45 s de espera con ambos llenos). Rompe la independencia con el revisor solo en ese caso, y el log
# lo marca con fallback=True. Para quitarlo: GROQ_FALLBACK_REDACTOR="qwen/qwen3.8-27b,openai/gpt-oss-20b".
GROQ_MODELO_RESPALDO_FINAL = os.environ.get("GROQ_MODELO_RESPALDO_FINAL", GROQ_MODELO_REVISOR_A)
GROQ_FALLBACK_REDACTOR = _lista_de_texto(
    os.environ.get(
        "GROQ_FALLBACK_REDACTOR",
        f"{GROQ_MODELO_REDACTOR},{GROQ_MODELO_RESPALDO},{GROQ_MODELO_RESPALDO_FINAL}",
    )
)

# Roles cuyo respaldo entra SOLO ante una falla técnica (429, 413, 5xx, timeout, conexión) y no por falta de cupo:
# si su modelo principal está lleno, esperan unos segundos en vez de gastar la ventana de otro rol.
ROLES_RESPALDO_SOLO_POR_FALLA = tuple(
    _lista_de_texto(os.environ.get("ROLES_RESPALDO_SOLO_POR_FALLA", "estratega,redactor"))
)

# Si el modelo principal de uno de esos roles tendría que esperar MÁS de estos segundos, deja de esperar y se
# permite el salto por cupo al respaldo (evita que un run falle con «sin_cupo» o se quede dormido un minuto).
# Desde la tanda 1 de velocidad también decide si un 429 de qwen se espera (pista de Groq dentro de este tope)
# o salta al respaldo. Desde el 2026-12-21 (pedido de Frank: «no quiero más espera por cupo») el tope es 2 s:
# en run_d66bc0c6 qwen chocó con su límite de 1000 tokens de SALIDA por minuto, Groq pidió 19 s y el slide 2 los
# esperó. Ahora ese slide lo escribe el respaldo en el acto; el revisor igual verifica cada frase contra la fuente.
LLM_ESPERA_ANTES_DE_SALTAR_SEG = float(os.environ.get("LLM_ESPERA_ANTES_DE_SALTAR_SEG", "2"))

# Tokens de SALIDA que el limitador reserva por rol (se suman a la entrada estimada). Antes se reservaba el
# `max_tokens` completo (1500 a 2000) aunque el gasto real era de 1.050 tokens (redactor) y 1.200 a 1.750
# (revisor), entrada incluida. Esto es solo la reserva: el tope que se envía a Groq sigue siendo `max_tokens`.
# Si Groq empieza a responder 429 con frecuencia, sube estos valores; los reales salen de `tokens=` en el log.
# Formato de la variable de entorno (pisa solo los roles que nombres): "redactor=700,revisor_a=1100".
# Desde la tanda 2 de velocidad esto es solo el valor de ARRANQUE: con LLM_CALIBRAR_RESERVA activo, cuando el
# cliente ya tiene muestras reales de un rol, usa lo que ese rol gastó de verdad (ver abajo).
LLM_RESERVA_SALIDA_POR_ROL = {
    **_mapa_de_enteros("estratega=700,redactor=600,revisor_a=1000,revisor_b=1000"),
    **_mapa_de_enteros(os.environ.get("LLM_RESERVA_SALIDA_POR_ROL", "")),
}

# Fracción del límite por minuto de Groq que el limitador considera utilizable (0.8 = deja un 20 % de colchón).
# Probar 0.9 solo después de comprobar los límites reales de cada modelo en la consola de Groq.
GROQ_MARGEN = float(os.environ.get("GROQ_MARGEN", "0.8"))
if not 0 < GROQ_MARGEN <= 1:  # fuera de rango: no se arranca con un margen sin sentido
    raise ValueError(f"GROQ_MARGEN debe estar entre 0 (excluido) y 1; llegó {GROQ_MARGEN}")

# Nivel de razonamiento de los modelos gpt-oss (low, medium o high; vacío = no se envía). En «low» el modelo
# gasta pocos tokens pensando y no se come la salida: el redactor sobre gpt-oss-120b se cortó con finish=length.
NIVEL_RAZONAMIENTO_GPT_OSS = os.environ.get("NIVEL_RAZONAMIENTO_GPT_OSS", "low").strip().lower()
if NIVEL_RAZONAMIENTO_GPT_OSS not in ("", "low", "medium", "high"):  # valor desconocido: falla al arrancar
    raise ValueError(f"NIVEL_RAZONAMIENTO_GPT_OSS debe ser low, medium, high o vacío; llegó {NIVEL_RAZONAMIENTO_GPT_OSS!r}")

# Parámetros fijos por modelo que el cliente añade a cada petición (el llamador puede pisarlos con `extra`).
# Hoy solo el razonamiento de los dos gpt-oss; qwen no recibe nada.
GROQ_EXTRA_POR_MODELO = (
    {
        modelo: {"reasoning_effort": NIVEL_RAZONAMIENTO_GPT_OSS}
        for modelo in dict.fromkeys((GROQ_MODELO_REVISOR_A, GROQ_MODELO_REVISOR_B, GROQ_MODELO_RESPALDO))
    }
    if NIVEL_RAZONAMIENTO_GPT_OSS
    else {}
)

# --- Tanda 2 de velocidad: reserva calibrada con el gasto real ---
# Medido en el run run_4e47da95 (85 s, 64 s de espera por cupo, 53,7 s en una sola llamada del revisor): la reserva
# del limitador era la entrada estimada con «1 token por cada 3 caracteres» más una salida fija por rol, bastante
# por encima del gasto real (~1.300 tokens por llamada del revisor). Con el 20b ya cargado por respaldos del
# redactor, esa reserva inflada no cabía en la ventana y la llamada dormía casi un minuto. Ahora el cliente aprende,
# por rol, cuántos caracteres caben en un token y cuántos tokens de salida se gastan de verdad.

def _booleano(texto: str, defecto: bool) -> bool:
    """Interpreta «1/0», «true/false», «si/no», «on/off»; vacío = el valor por defecto. Un valor raro falla al arrancar."""
    limpio = texto.strip().lower()
    if not limpio:  # variable ausente o vacía: se queda con el valor por defecto
        return defecto
    if limpio in ("1", "true", "si", "sí", "on", "yes"):
        return True
    if limpio in ("0", "false", "no", "off"):
        return False
    raise ValueError(f"Valor booleano no reconocido: {texto!r} (usa 1/0, true/false, si/no, on/off)")


# Interruptor: 1 = reserva calibrada (por defecto); 0 = vuelve a la fórmula de siempre (chars // 3 + salida fija).
LLM_CALIBRAR_RESERVA = _booleano(os.environ.get("LLM_CALIBRAR_RESERVA", ""), True)

# Cuántas respuestas recientes de un rol se recuerdan para calibrar (ventana deslizante por rol).
LLM_CALIBRACION_MUESTRAS = int(os.environ.get("LLM_CALIBRACION_MUESTRAS", "5"))

# Cuántas respuestas reales hacen falta antes de fiarse de la calibración; con menos se usa la fórmula de siempre.
LLM_CALIBRACION_MIN_MUESTRAS = int(os.environ.get("LLM_CALIBRACION_MIN_MUESTRAS", "2"))

# Factor de seguridad sobre lo medido (1.15 = 15 % de colchón). Debe ser 1 o más.
LLM_CALIBRACION_COLCHON = float(os.environ.get("LLM_CALIBRACION_COLCHON", "1.15"))
if LLM_CALIBRACION_MUESTRAS < 1 or LLM_CALIBRACION_MIN_MUESTRAS < 1:  # sin muestras no hay calibración posible
    raise ValueError("LLM_CALIBRACION_MUESTRAS y LLM_CALIBRACION_MIN_MUESTRAS deben ser 1 o más")
if LLM_CALIBRACION_COLCHON < 1:  # un colchón menor que 1 reservaría MENOS de lo medido
    raise ValueError(f"LLM_CALIBRACION_COLCHON debe ser 1 o más; llegó {LLM_CALIBRACION_COLCHON}")

# Aprobación humana (HITL). Con APROBACION_HUMANA activa, tras `aprobacion_solicitada` el run espera la decisión de una
# persona (POST /api/runs/{id}/aprobacion) antes de emitir `run_finalizada`. Arranca ENCENDIDA (el lienzo ya tiene el panel);
# APROBACION_HUMANA=0 la apaga para scripts sin pantalla, donde cada run esperaría y ocuparía un cupo de MAX_RUNS_ACTIVOS.
APROBACION_HUMANA = _booleano(os.environ.get("APROBACION_HUMANA", ""), True)

# Segundos que el run espera esa decisión (el tope RUN_TIMEOUT_SEG solo cubre el trabajo de los agentes, no esta espera).
# Si vence, el run termina con estado `requiere_humano`. 0 o menos = espera sin límite. 24 h (UX1; eran 15 minutos y la
# pieza se perdía sin aviso): esperar a una persona no ocupa un turno de generación, y la pantalla muestra el plazo.
APROBACION_TIMEOUT_SEG = float(os.environ.get("APROBACION_TIMEOUT_SEG", "86400"))

# Re-verificación a pedido (A5): cuántas veces se puede volver a verificar un slide en un mismo run antes de que
# solo queden aprobar-con-excepción o rechazar. En modo «agente» cada pedido corre un ciclo interno de este tope.
# 6, una por slide del carrusel (2026-12-22, pedido de Frank: con 4 slides en rojo y tope 3 el agente no llegaba al
# cuarto).
REVERIF_MAX_RONDAS = int(os.environ.get("REVERIF_MAX_RONDAS", "6"))
# Mientras se re-verifica, el run se guarda a medida que salen los eventos, como mucho una vez cada tantos segundos
# (2026-12-24): un reinicio a mitad de camino ya no pierde lo que el revisor y el corrector ya hicieron.
REVERIF_GUARDADO_SEG = float(os.environ.get("REVERIF_GUARDADO_SEG", "3"))
# Rondas (= revisiones) del ciclo interno de «Que lo corrija el agente». 4 = la revisión inicial más una por cada
# escalón de la escalera (reescritura, reescritura estricta, red de seguridad por código). Con 3, un hallazgo nuevo no
# llegaba a la red. Eran 6 hasta CR4-2 (2026-12-25), para que la red probara más veces; cada revisión gasta ~2.000
# tokens. Un hallazgo que ya venía abierto entra en el escalón 2: la red puede pasar dos veces, con OTRA oración.
REVERIF_RONDAS_AGENTE = int(os.environ.get("REVERIF_RONDAS_AGENTE", "4"))

# OCR de PDF escaneados: ver PDF_OCR_MAX_PAGINAS arriba. Arranca encendido; PDF_OCR=0 vuelve a rechazarlos con `pdf_sin_texto`.
PDF_OCR = _booleano(os.environ.get("PDF_OCR", ""), True)

# Visión (describir imágenes) por OpenRouter, solo con modelos gratis. La key va en el .env (`OPENROUTER_API_KEY`) y nunca
# se imprime. Los modelos se prueban en orden: salta al siguiente ante 429, 5xx, timeout o respuesta vacía. Los gratis de
# OpenRouter se limitan seguido y pueden usar lo que se les envía para entrenar: no mandarles fuentes privadas.
OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "")
# Asesor de aprobación (solo a pedido), en Cloudflare Workers AI. Modelos en orden: el segundo es el respaldo y es de
# otra familia. Solo se usan los «@cf/» (alojados por Cloudflare). Las claves van en el .env y nunca se imprimen.
CLOUDFLARE_ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
CLOUDFLARE_API_TOKEN = os.environ.get("CLOUDFLARE_API_KEY_TOKEN", "").strip()
ASESOR_MODELOS = tuple(
    m.strip() for m in os.environ.get(
        "ASESOR_MODELOS", "@cf/google/gemma-4-26b-a4b-it,@cf/meta/llama-3.3-70b-instruct-fp8-fast"
    ).split(",") if m.strip()
)
# Gemma razona antes de responder (1.321 tokens de salida para 3 frases en la prueba): con poco tope llega cortada.
ASESOR_MAX_TOKENS = int(os.environ.get("ASESOR_MAX_TOKENS", "8000"))
# Tope por modelo: si el primero no contesta en 1 minuto se pasa al siguiente (antes 180 s: la persona esperaba 3 min).
ASESOR_TIMEOUT_SEG = float(os.environ.get("ASESOR_TIMEOUT_SEG", "60"))
# F4 tanda 2 · Crítico visual: un modelo de Cloudflare que VE las fotos elige cuál va con cada slide (mismo cliente
# y mismas claves que el asesor; solo modelos «@cf/»). Probados el 2026-12-08: Gemma 4 26B y Llama 4 Scout ven
# imágenes (Scout primero: 10 s contra 88 s de Gemma, que se colgó al elegir); gemma-3-12b y llama-3.2-11b-vision
# responden 403. CRITICO_VISUAL=0 lo apaga (queda el reparto por código).
CRITICO_VISUAL = os.environ.get("CRITICO_VISUAL", "1").strip() not in ("0", "false", "no", "")
CRITICO_MODELOS = tuple(
    m.strip() for m in os.environ.get(
        "CRITICO_MODELOS", "@cf/meta/llama-4-scout-17b-16e-instruct,@cf/google/gemma-4-26b-a4b-it"
    ).split(",") if m.strip()
)
# Paso 2 (elegir) es solo texto: puede ir con otros modelos. Llama 3.3 70B devolvió un JSON roto en la prueba.
CRITICO_MODELOS_ELEGIR = tuple(
    m.strip() for m in os.environ.get(
        "CRITICO_MODELOS_ELEGIR", "@cf/meta/llama-4-scout-17b-16e-instruct,@cf/meta/llama-3.3-70b-instruct-fp8-fast"
    ).split(",") if m.strip()
)
# Tope por modelo del paso «elegir» (solo texto; tardaba de 8 a 20 s). El 2026-12-22 Scout se colgó el minuto entero
# en run_56c64273 y run_9626872a (crítico de 63 a 77 s): elegir es opcional, así que a los 15 s pasa al siguiente.
CRITICO_ELEGIR_TIMEOUT_SEG = float(os.environ.get("CRITICO_ELEGIR_TIMEOUT_SEG", "15"))
# F4 tanda 3: revisiones del carrusel armado que la persona puede pedir por run (cada una, una llamada por slide con foto).
CRITICO_REVISION_MAX = int(os.environ.get("CRITICO_REVISION_MAX", "2"))
CRITICO_MAX_FOTOS = int(os.environ.get("CRITICO_MAX_FOTOS", "8"))  # fotos que describe (una llamada cada una)
# Respaldo del revisor (2027-01-01, decisión de Frank): si los dos gpt-oss de Groq están sin cupo y la espera pasa de
# REVISOR_RESPALDO_TRAS_SEG, el pedido va a los mismos modelos en Cloudflare. Medido con el material de run_f82cb40e:
# el 20b contesta en 2 a 5 s y coincide en 9 de 10 veredictos; el 120b tarda de 4 a 32 s y queda segundo; Llama 3.3
# 70B no respeta el formato del revisor. REVISOR_RESPALDO=0 lo apaga (vuelve a esperar el cupo de Groq).
REVISOR_RESPALDO = _booleano(os.environ.get("REVISOR_RESPALDO", ""), True)
REVISOR_RESPALDO_MODELOS = tuple(
    m.strip() for m in os.environ.get(
        "REVISOR_RESPALDO_MODELOS", "@cf/openai/gpt-oss-20b,@cf/openai/gpt-oss-120b"
    ).split(",") if m.strip()
)
REVISOR_RESPALDO_TIMEOUT_SEG = float(os.environ.get("REVISOR_RESPALDO_TIMEOUT_SEG", "15"))  # por modelo
REVISOR_RESPALDO_TRAS_SEG = float(os.environ.get("REVISOR_RESPALDO_TRAS_SEG", "4"))
# Si Cloudflare no contesta, no se le vuelve a preguntar por este rato: no sumar su demora a la espera de Groq.
REVISOR_RESPALDO_PAUSA_SEG = float(os.environ.get("REVISOR_RESPALDO_PAUSA_SEG", "120"))
ASESOR_MAX_CONSULTAS = int(os.environ.get("ASESOR_MAX_CONSULTAS", "3"))  # por run
VIDEO_DIRECTOR_MAX = int(os.environ.get("VIDEO_DIRECTOR_MAX", "3"))  # RM1-d2: guiones del Director por run
# RM1-e: videos renderizados (fuera de Git) y tope de renders por run. Uno a la vez en todo el servidor: usa mucha CPU.
VIDEOS_DIR = Path(os.environ.get("VIDEOS_DIR") or Path(__file__).resolve().parents[1] / "datos" / "videos")
# Con ALMACEN=oci los videos viven en la nube y acá queda una copia temporal que se borra sola (app/video/archivo.py).
VIDEOS_TEMP_DIR = Path(os.environ.get("VIDEOS_TEMP_DIR") or Path(__file__).resolve().parents[1] / "datos" / "temporal" / "videos")
VIDEOS_TEMP_HORAS = float(os.environ.get("VIDEOS_TEMP_HORAS", "24"))
# Vencimiento (pedido de Frank, 2026-12-21): un video se borra de la nube a los 30 días de hecho; la pantalla muestra la
# fecha desde el primer día y avisa en el inicio los últimos VIDEOS_AVISO_DIAS. 0 = no vencen nunca.
VIDEOS_DIAS = int(os.environ.get("VIDEOS_DIAS", "30"))
VIDEOS_AVISO_DIAS = int(os.environ.get("VIDEOS_AVISO_DIAS", "7"))
# Lo que suben los usuarios (fuentes y fotos) se borra solo a los 20 días (pedido de Frank, 2026-12-21). 0 = no vence.
SUBIDAS_DIAS = int(os.environ.get("SUBIDAS_DIAS", "20"))
SUBIDAS_TEMP_DIR = Path(os.environ.get("SUBIDAS_TEMP_DIR") or Path(__file__).resolve().parents[1] / "datos" / "temporal" / "subidas")
VIDEO_RENDER_MAX = int(os.environ.get("VIDEO_RENDER_MAX", "5"))
OPENROUTER_BASE_URL = os.environ.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
OPENROUTER_MODELOS_VISION = tuple(
    m.strip() for m in os.environ.get(
        "OPENROUTER_MODELOS_VISION",
        "nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free,inclusionai/ling-3.2-flash:free",
    ).split(",") if m.strip()
)
OPENROUTER_TIMEOUT_SEG = float(os.environ.get("OPENROUTER_TIMEOUT_SEG", "60"))

# Fotos de la fuente en el hueco de imagen de la plantilla. Licencia BLOQUEADA por defecto: sin `FOTOS_LICENCIA` el run
# no coloca ninguna foto. Quien la define confirma que puede usar las imágenes de esa fuente; el texto va tal cual en el
# evento `colocar_imagen` (2 a 120 caracteres), así que queda a la vista en el lienzo y en el slide de fuentes.
FOTOS_LICENCIA = os.environ.get("FOTOS_LICENCIA", "").strip()
# Pausa (s) antes de colocar cada foto: el lienzo anima de a un evento y un evento nuevo CORTA la animación en curso, así que
# la pausa tiene que ser mayor que lo que dura la coreografía de una foto en el lienzo (~3,15 s a 1x, ver
# frontend/src/lienzo/colocarImagenEnVivo.ts). Con 1,5 s se veía cada foto a medias. 0 las emite todas seguidas.
FOTOS_PAUSA_SEG = float(os.environ.get("FOTOS_PAUSA_SEG", "3.5"))
# F4 tanda 4: pausa (s) entre la `critica_visual` de un slide y su `colocar_imagen`, solo si el crítico eligió esa foto.
# Como un evento nuevo corta la escena en curso, la burbuja del crítico necesita su propio momento para leerse. 0 la quita.
CRITICO_PAUSA_SEG = float(os.environ.get("CRITICO_PAUSA_SEG", "2"))
# Pausa (s) del director de arte al pasar de un slide al siguiente: sin ella emitía todo el carrusel de golpe y la burbuja
# «Tipografía: componiendo el slide N…» no llegaba a leerse. Solo en la composición inicial (no en las reescrituras);
# suma ~ARTE_PAUSA_SEG × 5 al run. 0 vuelve a emitir todo seguido.
ARTE_PAUSA_SEG = float(os.environ.get("ARTE_PAUSA_SEG", "1.2"))
# Páginas del PDF que se miran en busca de fotos (el OCR de una página escaneada tarda ~1-2 s). Con 6 quedaban afuera
# las fotos de las últimas páginas de un folleto, justo las del tema de algunos slides (F4, run_0c47003f: el slide 3 cita
# las páginas 7 y 8). Con 10 el folleto CTRL entero (8) entra en ~8 s.
FOTOS_MAX_PAGINAS = int(os.environ.get("FOTOS_MAX_PAGINAS", "10"))

# Plantilla que se usa con la plantilla en modo auto (si no cumple la entrada, la primera compatible por id).
PLANTILLA_POR_DEFECTO = os.environ.get("PLANTILLA_POR_DEFECTO", "ig_carrusel_pasos_oscuro_6slides")
# Con plantilla automática, la que gana para un tipo de publicación aunque otras también lo recomienden (Collage pop
# también sirve para educativo e infantil, pero Aventura Kira es la hecha para eso).
PLANTILLA_PRINCIPAL_POR_PUBLICACION = {"educativo": "ig_carrusel_pasos_kira_6slides",
                                       "infantil": "ig_carrusel_pasos_kira_6slides"}
# Fija una variante de color para probarla (por ejemplo "menta"). Vacía: la elige el código según el run_id.
VARIANTE_PLANTILLA = os.environ.get("VARIANTE_PLANTILLA", "")
# Igual para la composición ("a" o "b" en la Cápsula).
COMPOSICION_PLANTILLA = os.environ.get("COMPOSICION_PLANTILLA", "")

# Efecto de texto fijo para probarlo ("marcador", "bloque3d", "corte", "trama", "holografico",
# "globo", "aurora", "neon", "purpurina", "galaxia", "lava", "liquido", "inflado",
# "peluche", "gelatina", "eclipse" o "ninguno"). Vacío: se sortea.
EFECTO_TEXTO = os.environ.get("EFECTO_TEXTO", "")

# Registro de rechazos (una línea JSON por rechazo). Puede tener texto de fuentes privadas: está fuera de Git.
RECHAZOS_ARCHIVO = Path(os.environ.get("RECHAZOS_ARCHIVO") or Path(__file__).resolve().parents[1] / "datos" / "rechazos.jsonl")

# Métricas por run para la pestaña «Aprendizaje» (plan M1): una línea JSON por run cerrado. Fuera de Git.
METRICAS_ARCHIVO = Path(os.environ.get("METRICAS_ARCHIVO") or Path(__file__).resolve().parents[1] / "datos" / "metricas_runs.jsonl")

# Lecciones aprendidas de los rechazos (plan A6): las que una persona aprueba viajan al prompt. Fuera de Git.
LECCIONES_ARCHIVO = Path(os.environ.get("LECCIONES_ARCHIVO") or Path(__file__).resolve().parents[1] / "datos" / "lecciones.json")
# Pocas por agente para no inflar el prompt ni ahogar la señal: se empieza en 5.
LECCIONES_MAX_POR_AGENTE = int(os.environ.get("LECCIONES_MAX_POR_AGENTE") or 5)

# P1 · Exportar: dirección donde el Chromium sin ventana abre la página para fotografiar los slides. Vacía = la misma
# del pedido (el servidor sirve la página compilada en :8000). En desarrollo con Vite, la de Vite (http://127.0.0.1:5173).
EXPORTAR_URL_BASE = os.environ.get("EXPORTAR_URL_BASE", "").strip()

# P2 · Almacén de los datos de la plataforma (runs, fotos…): «local» (carpeta, por defecto) u «oci» (Object Storage, SD2).
ALMACEN = os.environ.get("ALMACEN", "local").strip().lower() or "local"
ALMACEN_DIR = Path(os.environ.get("ALMACEN_DIR") or Path(__file__).resolve().parents[1] / "datos" / "almacen")
# Credenciales de OCI: ver app/almacen/oci_storage.py. El bucket es compartido con otros proyectos: siempre con prefijo.
OCI_BUCKET_NAME = os.environ.get("OCI_BUCKET_NAME", "").strip() or "nuevamente-storage"
OCI_PREFIJO = os.environ.get("OCI_PREFIJO", "").strip() or "fidalia"
# Espacio contra el que se compara el uso en «Almacenamiento OCI» (solo informa: no frena ninguna subida).
OCI_LIMITE_GB = float(os.environ.get("OCI_LIMITE_GB", "20"))
OCI_LIMITE_PEDIDOS = int(os.environ.get("OCI_LIMITE_PEDIDOS", "50000"))  # por mes, toda la cuenta (Always Free)

# SD1 · Cuentas. Con CUENTAS=0 (por defecto, desarrollo local y tests) no se pide ingreso: todo es del usuario «local».
# Con CUENTAS=1 cada ruta de /api pide una sesión (cookie HttpOnly) y cada cliente ve solo lo suyo.
CUENTAS = os.environ.get("CUENTAS", "0").strip().lower() in ("1", "true", "si", "sí")
SESION_COOKIE = "mcc_sesion"
# Entrar con Google (mismos nombres que en el otro proyecto de Frank). Los valores van SOLO en el .env de la raíz.
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
# Firma la cookie corta del ingreso con Google (state + PKCE). Obligatoria con CUENTAS=1 y Google configurado.
SESSION_SECRET_KEY = os.environ.get("SESSION_SECRET_KEY", "").strip()
# Dirección pública para armar la vuelta de Google (…/api/sesion/google/callback). Vacía = la del pedido.
URL_PUBLICA = os.environ.get("URL_PUBLICA", "").strip().rstrip("/")
# SD4 · Correo por SMTP (app/correo). Los valores van SOLO en el .env. Sin ellos no se envía nada.
SMTP_SERVIDOR = os.environ.get("SMTP_SERVIDOR", "").strip()
SMTP_PUERTO = int(os.environ.get("SMTP_PUERTO", "587"))
SMTP_USUARIO = os.environ.get("SMTP_USUARIO", "").strip()
SMTP_CLAVE = os.environ.get("SMTP_CLAVE", "").strip()
CORREO_REMITENTE = os.environ.get("CORREO_REMITENTE", "").strip() or SMTP_USUARIO
CORREO_NOMBRE = os.environ.get("CORREO_NOMBRE", "").strip() or "Fidalia"
# SD1c · Los datos de antes de las cuentas (sin dueño) son de este email (el de Frank). Vacío = de nadie con CUENTAS=1.
CUENTAS_DUENO_LEGADO = os.environ.get("CUENTAS_DUENO_LEGADO", "").strip().casefold()
# Quién administra la plataforma (ve «Almacenamiento OCI»), separados por comas. Vacío = el dueño legado.
ADMIN_EMAILS = {e.strip().casefold() for e in (os.environ.get("ADMIN_EMAILS") or CUENTAS_DUENO_LEGADO).split(",") if e.strip()}
# SD1d · Registro abierto: cualquiera crea su cuenta (email y contraseña, o entrando con Google). Apagado (0), solo
# entran los invitados con `python -m app.cuentas.crear_usuario`. Antes de publicar: límite de runs por día.
REGISTRO_ABIERTO = os.environ.get("REGISTRO_ABIERTO", "1").strip().lower() in ("1", "true", "si", "sí")
# Tope de registros con email y contraseña en 24 h (cada uno manda un email; Gmail tiene tope diario). 0 = sin límite.
REGISTRO_MAX_POR_IP = int(os.environ.get("REGISTRO_MAX_POR_IP", "3"))
REGISTRO_MAX_DIA = int(os.environ.get("REGISTRO_MAX_DIA", "50"))
# Detrás de un proxy propio (Nginx, Ingress), la dirección real viene en X-Forwarded-For. Sin proxy, dejarlo en 0.
CONFIAR_PROXY = os.environ.get("CONFIAR_PROXY", "0").strip().lower() in ("1", "true", "si", "sí")
# SD3b · Cupo de carruseles por usuario en las últimas 24 h (solo con CUENTAS=1; 0 = sin límite). Beta: 5 (Frank).
CUPO_DIARIO = int(os.environ.get("CUPO_DIARIO", "5"))
# Emails sin cupo (p. ej. el dueño que prueba), separados por comas.
CUPO_EXENTOS = {e.strip().casefold() for e in os.environ.get("CUPO_EXENTOS", "").split(",") if e.strip()}
