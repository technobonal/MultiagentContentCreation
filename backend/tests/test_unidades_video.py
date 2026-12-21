"""La unidad del número grande del video sale del texto: nunca «miles» donde dice «millones»."""
import pytest

from app.agentes.director_video import corregir_dato
from app.video.unidades import UNIDAD_MAX, unidad_fiel

CASOS = [
    # texto, número, unidad del modelo, unidad correcta
    ("Ya la usan 5 millones de personas", 5, "millones", "millones"),
    ("Ya la usan 5 millones de personas", 5, "mil", "millones"),
    ("Ya la usan 5 millones de personas", 5, "personas", "millones"),  # «5 personas» sería falso
    ("Ya la usan 5 millones de personas", 5, "", "millones"),
    ("Ya la usan 5 mil personas", 5, "millones", "mil"),
    ("Ya la usan 5 mil personas", 5, "personas", "mil personas"),
    ("Factura 3 mil millones al año", 3, "millones", "mil millones"),
    ("São 5 milhões de usuários", 5, "mil", "milhões"),
    ("São 5 milhões de usuários", 5, "milhões", "milhões"),
    ("Superó los 5M de descargas", 5, "millones", "millones"),
    ("Superó los 5M de descargas", 5, "K", "M"),
    ("Recorre 12.500 km", 12500, "mil km", "km"),
    ("El Daily dura 15 minutos.", 15, "min", "min"),
    ("El Daily dura 15 minutos.", 15, "horas", "minutos"),
    ("El Daily dura 15 minutos.", 15, "", ""),
    ("Sube un 20% en un mes", 20, "%", "%"),
    ("Sube un 20 por ciento", 20, "%", "%"),
    ("Sube un 20% en un mes", 20, "", "%"),
    ("Sube un 20% en un mes", 20, "meses", "%"),
    ("Sube 5 puntos porcentuales", 5, "%", "puntos"),
    ("Reduce entre 5 a 10% el gasto", 5, "%", "%"),
    ("Reúne de 5 a 11 personas", 5, "personas", "personas"),
    ("Reúne a 5 grandes equipos", 5, "equipos", "equipos"),
    ("Son 5 personas por semana", 5, "semanas", ""),
    ("Hasta 5 equipos en 3 semanas", 5, "semanas", ""),
    ("Hasta 5 equipos en 3 semanas", 3, "semanas", "semanas"),
    ("Dura 5 minutos; el resto, 5 horas", 5, "h", "h"),  # la aparición que coincide
    ("Cuesta US$ 40 por mes", 40, "US$", "US$"),
    ("Cuesta US$ 40 por mes", 40, "dólares", "dólares"),
    ("Cuesta US$ 40 por mes", 40, "R$", ""),
    ("Un lote de 300 m² con parque", 300, "m²", "m²"),
    ("Un lote de 300 m² con parque", 300, "m", "m²"),
    ("Va a 80 km/h", 80, "km/h", "km/h"),
    ("El 15 de diciembre abre", 15, "min", ""),
    ("Nació en 2020", 2020, "años", ""),
]


@pytest.mark.parametrize(("texto", "numero", "dicha", "correcta"), CASOS)
def test_unidad_segun_el_texto(texto, numero, dicha, correcta):
    assert unidad_fiel(texto, numero, dicha) == correcta
    assert unidad_fiel(texto, numero, correcta) == correcta  # corregir dos veces no cambia nada
    assert len(correcta) <= UNIDAD_MAX


def test_corregir_dato_arregla_numero_y_unidad():
    base = {"tipo": "dato", "texto": "Ya la usan 5 millones de personas", "destacar": "5 millones", "segundos": 3}
    dato = corregir_dato({**base, "numero": 9, "unidad": "miles"})
    assert (dato["numero"], dato["unidad"]) == (5, "millones")
