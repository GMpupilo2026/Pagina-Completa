# -*- coding: utf-8 -*-
"""Los elfos extrañan la nieve: hacen «nieve» de harina y le piden a Nico copos de papel (cuarto de hoja)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from estilo import *
from dibujos import salchicha as dibujo_salchicha, marco_chico

SALIDA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, "..", "Nota-nieve-cuarto.pdf")
AZUL_HIELO = HexColor("#7FB3E6")

def cuarto(c):
    borde_chico(c)
    x = 26; w = CW - 2 * x

    marco_chico(c, dibujo_salchicha, CW - 54, CH - 70, 0.52, 6, "Salchicha", pose="saludo")
    for cx, cy, r in ((x + 150, CH - 40, 6), (x + 166, CH - 58, 4), (x + 140, CH - 64, 3.5)):
        copo(c, cx, cy, r, AZUL_HIELO, 0.9)
    c.setFillColor(VERDE); c.setFont("Tinta", 7); c.drawString(x, CH - 34, "Polo Norte · ¡qué calor hace aquí!")
    c.setFillColor(ROJO); c.setFont("ManoB", 15); c.drawString(x, CH - 54, "¡Extrañamos")
    c.drawString(x, CH - 72, "la nieve!")

    st = estilo("n", tam=8.2, interlinea=11.7)
    y = parrafo(c, "Nico: en el Polo Norte siempre hay nieve, pero aquí en Costa Rica… ¡nada! Salchicha la extrañaba "
                "tanto que anoche agarró la <b>harina</b> de la cocina e hizo nieve afuera, frente a la puerta de la casa.",
                x, CH - 84, w - 72, st) - 4
    y = parrafo(c, "Hicimos ángeles de nieve (bueno, de harina) y nos divertimos muchísimo… hasta que vimos el "
                "desorden en la entrada. Para que Salchicha no vuelva a usar la harina, <b>¿nos ayudas a hacer nieve de papel?</b>",
                x, y, w, st) - 6

    # instrucciones
    pasos = ["Dobla una hoja cuadrada por la mitad, en triángulo.",
             "Dóblala otra vez por la mitad, y otra vez más.",
             "Recórtale piquitos y figuras en los bordes (con ayuda de un grande y sus tijeras).",
             "Ábrela con cuidado… ¡y listo! Cada copo sale distinto."]
    sp = estilo("p", tam=8.1, interlinea=11)
    ps = [Paragraph(t, sp) for t in pasos]; hs = [p.wrap(w - 30, 300)[1] for p in ps]
    alto = sum(hs) + 5 * len(ps) + 26
    c.setFillColor(HexColor("#EAF4EC")); c.setStrokeColor(VERDE); c.setLineWidth(0.9); c.setDash(3, 2)
    c.roundRect(x - 3, y - alto, w + 6, alto, 7, stroke=1, fill=1); c.setDash()
    c.setFillColor(VERDE); c.setFont("ManoB", 9.2); c.drawString(x + 6, y - 14, "Cómo hacer un copo de nieve de papel")
    copo(c, x + w - 10, y - 11, 6, VERDE, 0.8)
    yy = y - 24
    for i, (p, h) in enumerate(zip(ps, hs)):
        c.setFillColor(ROJO); c.circle(x + 12, yy - 5, 5.2, stroke=0, fill=1)
        c.setFillColor(white); c.setFont("ManoB", 6.8); c.drawCentredString(x + 12, yy - 7.4, str(i + 1))
        p.drawOn(c, x + 22, yy - h); yy -= h + 5
    y = y - alto - 8

    y = parrafo(c, "Péguenlos en la ventana para que <b>Ale</b> los vea. ¡Así tenemos nieve de Navidad sin pasar frío!",
                x, y, w, st) - 8

    c.setFillColor(TEXTO); c.setFont("Mano", 8.2); c.drawString(x, y - 2, "Tu elfo con los pies llenos de harina,")
    c.setFillColor(ROJO); c.setFont("FirmaB", 19); c.drawString(x + 4, y - 27, "Pan")
    estrella(c, x + 60, y - 19, 5, relleno=ORO)
    parrafo(c, "<b>P. D. de Salchicha:</b> La harina no sabe a nieve. Ya la probé.",
            x + 80, y - 9, w - 80, estilo("pd", "Tinta", 8, 10))

hoja_con_cuarto(SALIDA, "¡Extrañamos la nieve! — cuarto de hoja", "Pan y Salchicha", cuarto)
print("listo", os.path.abspath(SALIDA))
