# -*- coding: utf-8 -*-
"""Salchicha se pone celoso de Ale y decide que él también es bebé (cuarto de hoja)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from estilo import *
from dibujos import salchicha as dibujo_salchicha, marco_chico

SALIDA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, "..", "Nota-bebe-Salchicha-cuarto.pdf")

def cuarto(c):
    borde_chico(c)
    x = 26; w = CW - 2 * x

    marco_chico(c, dibujo_salchicha, CW - 54, CH - 70, 0.52, 6, "Bebé Salchicha", pose="bebe")
    c.setFillColor(VERDE); c.setFont("Tinta", 7); c.drawString(x, CH - 34, "Noticia urgente del Polo Norte")
    c.setFillColor(ROJO); c.setFont("ManoB", 17); c.drawString(x, CH - 54, "¡Gu, gu, ta, ta!")
    c.setFont("ManoB", 11.5); c.drawString(x, CH - 70, "Hoy Salchicha es bebé")

    st = estilo("n", tam=8.1, interlinea=11.6)
    y = parrafo(c, "Nico: tenemos un problema. Salchicha vio lo mucho que todos quieren a Ale y se puso "
                "<b>celosito</b>. Ahora dice que él TAMBIÉN es bebé: se puso un chupón y un babero, pide pacha "
                "cada cinco minutos y ya no quiere caminar.", x, CH - 82, w - 72, st) - 4
    y = parrafo(c, "Yo ya no aguanto más. <b>¿Me ayudas a cuidarlo hoy?</b>", x, y, w, st) - 9

    # misiones
    alto = 122
    c.setFillColor(HexColor("#EAF4EC")); c.setStrokeColor(VERDE); c.setLineWidth(0.9); c.setDash(3, 2)
    c.roundRect(x - 3, y - alto, w + 6, alto, 7, stroke=1, fill=1); c.setDash()
    c.setFillColor(VERDE); c.setFont("ManoB", 9.6); c.drawString(x + 6, y - 15, "Misiones para cuidar a bebé Salchicha")
    misiones = ["Darle su pacha (de mentiritas).", "Cantarle una canción de cuna.",
                "Hacerlo reír con caras chistosas.", "Enseñarle a ser un bebé de verdad: ¡que mire a Ale!",
                "Acostarlo a dormir sin que llore."]
    yy = y - 33
    for m in misiones:
        c.setStrokeColor(ROJO); c.setLineWidth(0.9); c.setFillColor(white); c.rect(x + 7, yy - 1.5, 7.5, 7.5, stroke=1, fill=1)
        c.setFillColor(TEXTO); c.setFont("Mano", 8); c.drawString(x + 20, yy, m)
        yy -= 17
    y = y - alto - 12

    y = parrafo(c, "Ale es el <b>experto en ser bebé</b> de esta casa, así que él es el profe de Salchicha. "
                "Cada vez que Ale se ría, Salchicha aprende algo nuevo.", x, y, w, st) - 10

    c.setFillColor(TEXTO); c.setFont("Mano", 8.1)
    c.drawString(x, y - 2, "Tu elfo cansado (y un poquito despeinado),")
    c.setFillColor(ROJO); c.setFont("FirmaB", 18); c.drawString(x + 4, y - 26, "Pan")
    estrella(c, x + 58, y - 18, 5, relleno=ORO)
    parrafo(c, "<b>P. D. de Salchicha:</b> «Gu, gu, ta, ta, ta». "
            "<i>(Traducción de Pan: «Quiero galletas». Otra vez.)</i>",
            x + 76, y - 8, w - 76, estilo("pd", "Tinta", 7.6, 9.6))

hoja_con_cuarto(SALIDA, "¡Gu, gu, ta, ta! Hoy Salchicha es bebé — cuarto de hoja", "Pan, un elfo cansado", cuarto)
print("listo", os.path.abspath(SALIDA))
