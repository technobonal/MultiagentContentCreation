"""PDF1 · Orden de lectura de una página con OCR: medidas reales de CTRL_BROCHURE (páginas 4, 5 y 8) y casos sueltos."""
from app.fuentes.orden_lectura import ordenar_en_parrafos


def r(x1, x2, y1, y2, texto):
    return [(x1, y1), (x2, y1), (x2, y2), (x1, y2)], texto


FICHA = [
    r(863, 1461, 95, 167, "THOUGHTFULLY"), r(866, 1236, 176, 246, "DESIGNED"), r(860, 1499, 228, 331, "RESIDENCES"),
    r(880, 1107, 418, 539, "268"), r(1233, 1546, 420, 457, "2B+G+P+17+R"),
    r(1234, 1529, 462, 488, "BUILDING CONFIGURATION"), r(1231, 1391, 515, 562, "Q2 2029"),
    r(889, 1016, 544, 589, "UNITS"), r(1234, 1529, 562, 589, "ANTICIPATED COMPLETION"),
]
TABLA = [
    r(900, 1033, 764, 793, "UNIT TYPE"), r(1131, 1347, 766, 792, "UNITS AVAILABLE"),
    r(1461, 1738, 765, 794, "SIZE (SQ.FT, MIN-MAX)"),
    r(893, 1042, 858, 884, "1 BEDROOM"), r(1332, 1380, 857, 887, "227"), r(1526, 1640, 851, 881, "566-753"),
    r(894, 1061, 902, 929, "2 BEDROOMS"), r(1339, 1369, 901, 932, "17"), r(1526, 1666, 896, 926, "1,250 - 1,785"),
    r(893, 978, 1012, 1044, "TOTAL"), r(1335, 1391, 1011, 1044, "268"),
]
MAPA = [
    r(457, 509, 438, 460, "PALM"), r(457, 545, 459, 479, "JUMEIRAH"), r(639, 711, 449, 470, "BURJ AL"),
    r(613, 642, 454, 486, "直"), r(748, 837, 448, 469, "JUMEIRAH"), r(747, 809, 469, 489, "BEACH"),
    r(269, 329, 471, 494, "DUBAI"), r(270, 342, 491, 512, "MARINA"), r(851, 934, 527, 548, "BUSINESS"),
    r(935, 1027, 527, 574, "20MIN"), r(1183, 1241, 555, 599, "25"), r(1229, 1265, 564, 592, "MIN"),
    r(421, 478, 673, 694, "DUBAI"), r(395, 502, 692, 714, "MOTOR CITY"), r(564, 711, 643, 663, "DUBAI HILLS MALL"),
    r(1055, 1165, 428, 448, "DOWNTOWN"), r(917, 967, 783, 823, "10"), r(958, 991, 789, 814, "MIN"),
    r(912, 971, 830, 851, "DUBAI"), r(912, 1031, 849, 871, "SILICON OASIS"),
]
TITULO_MAPA = [
    r(113, 302, 75, 141, "NEXT"), r(117, 444, 141, 181, "TO A TECH HUB"), r(111, 536, 176, 244, "20 MINUTES"),
    r(118, 364, 234, 261, "FROM DOWNTOWN"), r(588, 892, 128, 154, "SUPERMARKETS, NURSERIES"),
    r(590, 981, 156, 179, "AND CLINICS INSIDE THE COMMUNITY"),
]
TIEMPOS = [
    r(1485, 1617, 504, 625, "15"), r(1602, 1650, 583, 609, "MIN"), r(1699, 1807, 532, 556, "TO GLOBAL"),
    r(1698, 1888, 556, 578, "VILLAGE AND DUBAI"), r(1699, 1830, 579, 602, "OUTLET MALL"),
    r(1492, 1657, 662, 780, "20"), r(1637, 1689, 738, 767, "MIN"), r(1700, 1855, 681, 704, "TO DOWNTOWN"),
    r(1700, 1748, 705, 726, "AND"), r(1699, 1835, 727, 750, "BUSINESS BAY"),
]


def test_una_cifra_grande_va_con_su_rotulo_y_no_con_la_columna_de_al_lado():
    assert ordenar_en_parrafos(FICHA) == [
        "THOUGHTFULLY DESIGNED RESIDENCES", "268 UNITS", "2B+G+P+17+R BUILDING CONFIGURATION",
        "Q2 2029 ANTICIPATED COMPLETION"]


def test_una_tabla_se_lee_fila_por_fila():
    assert ordenar_en_parrafos(FICHA + TABLA)[4:] == [
        "UNIT TYPE UNITS AVAILABLE SIZE (SQ.FT, MIN-MAX)", "1 BEDROOM 227 566-753", "2 BEDROOMS 17 1,250 - 1,785",
        "TOTAL 268"]


def test_los_rotulos_de_un_mapa_no_llegan_y_la_informacion_de_los_lados_si():
    assert ordenar_en_parrafos(MAPA + TITULO_MAPA + TIEMPOS) == [
        "NEXT TO A TECH HUB 20 MINUTES FROM DOWNTOWN", "SUPERMARKETS, NURSERIES AND CLINICS INSIDE THE COMMUNITY",
        "15 MIN TO GLOBAL VILLAGE AND DUBAI OUTLET MALL", "20 MIN TO DOWNTOWN AND BUSINESS BAY"]


def test_una_pagina_que_es_solo_un_esquema_no_se_vacia():
    assert len(" ".join(ordenar_en_parrafos(MAPA)).split()) == sum(len(t.split()) for _, t in MAPA)


def test_cada_tarjeta_va_con_su_texto():
    assert ordenar_en_parrafos([
        r(143, 279, 518, 556, "ARRIVE"), r(296, 377, 598, 625, "LOBBY"),
        r(145, 286, 675, 712, "CREATE"), r(562, 733, 669, 703, "BALANCE"),
        r(298, 485, 759, 785, "PODCAST STUDIO"), r(682, 814, 757, 786, "YOGA ZONE"),
        r(146, 341, 835, 868, "RECHARGE"), r(568, 680, 833, 870, "MOVE"),
        r(297, 378, 916, 944, "SAUNA"), r(684, 796, 893, 917, "GYM WITH"), r(684, 906, 915, 938, "AI TRAINER DISPLAYS"),
    ]) == ["ARRIVE", "LOBBY", "CREATE", "PODCAST STUDIO", "RECHARGE", "SAUNA", "BALANCE", "YOGA ZONE", "MOVE",
           "GYM WITH AI TRAINER DISPLAYS"]


def test_dos_columnas_de_texto_corrido_se_leen_una_y_despues_la_otra():
    izq = [r(50, 400, 200 + 28 * i, 220 + 28 * i, f"izquierda renglón {n}") for i, n in enumerate("abcd")]
    der = [r(450, 800, 200 + 28 * i, 220 + 28 * i, f"derecha renglón {n}") for i, n in enumerate("abcd")]
    assert ordenar_en_parrafos([r(50, 800, 100, 130, "Un título que cruza las dos columnas"), *izq, *der]) == [
        "Un título que cruza las dos columnas", " ".join(t for _, t in izq), " ".join(t for _, t in der)]


def test_parrafos_y_vinetas_quedan_separados():
    assert ordenar_en_parrafos([
        r(50, 700, 100, 120, "Primer renglón del párrafo"), r(50, 500, 126, 146, "y su final."),
        r(50, 700, 180, 200, "Otro párrafo."), r(50, 400, 206, 226, "• uno"), r(50, 400, 232, 252, "• dos"),
    ]) == ["Primer renglón del párrafo y su final.", "Otro párrafo.", "• uno", "• dos"]


def test_una_palabra_cortada_al_final_del_renglon_se_une():
    assert ordenar_en_parrafos([
        r(50, 700, 100, 120, "el derecho a la pro-"), r(50, 500, 126, 146, "tección de la salud"),
    ]) == ["el derecho a la protección de la salud"]


def test_un_renglon_partido_se_lee_seguido():
    assert ordenar_en_parrafos([
        r(300, 400, 12, 32, "mundo"), r(10, 110, 10, 30, "hola"), r(10, 110, 100, 120, "segunda fila"),
    ]) == ["hola mundo", "segunda fila"]


def test_sin_texto_no_hay_parrafos():
    assert ordenar_en_parrafos([]) == []
    assert ordenar_en_parrafos([r(0, 100, 0, 20, "   ")]) == []


def test_un_titulo_separado_de_su_texto_no_se_une():
    assert ordenar_en_parrafos([
        r(588, 1047, 83, 112, "THE DLRC MARKET, LAST 12 MONTHS"), r(588, 892, 128, 154, "SUPERMARKETS, NURSERIES"),
        r(590, 981, 156, 179, "AND CLINICS INSIDE THE COMMUNITY"),
    ]) == ["THE DLRC MARKET, LAST 12 MONTHS", "SUPERMARKETS, NURSERIES AND CLINICS INSIDE THE COMMUNITY"]
