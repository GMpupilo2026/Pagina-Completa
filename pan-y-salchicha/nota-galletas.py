# -*- coding: utf-8 -*-
"""Broma de las galletas: Pan se declara inocente y Salchicha deja un acertijo (recortable)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from reportlab.pdfgen import canvas
from estilo import *
from dibujos import pan as dibujo_pan, salchicha as dibujo_salchicha, marco

SALIDA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, "..", "Nota-Pan-galletas.pdf")

def nota(c, pan, sal):
    borde(c); copos_de_fondo(c, 18)
    x, w = 62, W - 124

    # --- la nota de Pan ---
    marco(c, dibujo_pan, W - 125, 688, 108, 7, "Pan (inocente)", tam_pie=13, pose="inocente")
    c.setFillColor(ROJO); c.setFont("ManoB", 36); c.drawString(x, 742, "¡Nico!")
    c.setFont("ManoB", 19); c.drawString(x, 710, "¡Esto no fue culpa mía!")
    c.setFillColor(VERDE); c.setFont("Tinta", 11.5); c.drawString(x, 688, "Polo Norte · de un elfo muy preocupado")
    acebo(c, x + 262, 692, 0.7)

    st = estilo("n", tam=12.6, interlinea=19)
    y = parrafo(c, "Te lo juro por mi gorrito: yo solo abrí la bolsa para <b>oler</b> tus galletas. Una nada más. "
                "Bueno… me comí un pedacito chiquitito de una. Pero te la dejé ahí, al lado de la bolsa, para que "
                "veas que soy un elfo honrado.", x, 664, w - 165, st) - 12
    y = parrafo(c, "El problema es que <b>Salchicha</b> estaba viendo. Y cuando me di vuelta… <b>¡ZAS!</b> "
                "Se llevó <b><font color='#B3122E'>3 galletas</font></b> y las escondió por toda la casa. Dice que no "
                "se las va a comer, que es «un juego». Yo no le creo nada.", x, y, w, st) - 12
    y = parrafo(c, "Por favor, encuéntralas antes de que se le antojen. Y cuando lo veas, míralo fijamente para "
                "que sepa que lo descubriste.", x, y, w, st) - 22

    c.setFillColor(TEXTO); c.setFont("Mano", 12.5)
    c.drawString(x, y - 2, "Tu elfo inocente (de verdad, de verdad),")
    c.setFillColor(ROJO); c.setFont("FirmaB", 32); c.drawString(x + 8, y - 44, "Pan")
    estrella(c, x + 108, y - 30, 8, relleno=ORO)
    parrafo(c, "<b>P. D.:</b> Salchicha dice que te dejó una pista, pero que está en idioma de elfo. "
            "Te la pegué aquí abajo. Suerte.", x, y - 66, w, estilo("pd", "Tinta", 12.5, 16))

    # --- línea para recortar ---
    yc = 300
    c.setStrokeColor(HexColor("#8A7A6A")); c.setLineWidth(1); c.setDash(6, 4)
    c.line(36, yc, W - 36, yc); c.setDash()
    c.setFillColor(CREMA); c.rect(W / 2 - 50, yc - 8, 100, 16, stroke=0, fill=1)
    c.setFillColor(HexColor("#6B5B4B")); c.setFont("Tinta", 10.5); c.drawCentredString(W / 2, yc - 3.5, "recortar aquí")

    # --- la pista de Salchicha ---
    top, alto = yc - 22, 240
    c.setFillColor(HexColor("#EAF4EC")); c.setStrokeColor(VERDE); c.setLineWidth(1.6); c.setDash(4, 3)
    c.roundRect(x - 4, top - alto, w + 8, alto, 14, stroke=1, fill=1); c.setDash()
    marco(c, dibujo_salchicha, x + 72, top - 106, 92, -7, "Salchicha", tam_pie=13, pose="galleta")
    tx = x + 168
    c.setFillColor(VERDE); c.setFont("ManoB", 17); c.drawString(tx, top - 34, "Pista en idioma de elfo")
    c.setFillColor(TEXTO); c.setFont("Tinta", 16)
    for i, v in enumerate(["Tres galletas escondí:", "una la tengo junto a mí,",
                           "otra cuida tu sonrisa sana", "y otra mira la mañana."]):
        c.drawString(tx + 6, top - 66 - i * 25, v)
    c.setFillColor(VERDE); c.setFont("FirmaB", 21); c.drawString(tx + 6, top - 176, "¡Jijiji! — S.")
    # una casilla-galleta por cada una que encuentre
    c.setFillColor(TEXTO); c.setFont("Mano", 10); c.drawString(tx + 6, top - 214, "Galletas encontradas:")
    for k in range(3):
        cx = tx + 150 + k * 30
        c.setStrokeColor(ORO); c.setLineWidth(1.4); c.setFillColor(white)
        c.circle(cx, top - 210, 10, stroke=1, fill=1)
        c.setFillColor(HexColor("#7A4E1E"))
        for dx, dy in ((-3.5, 2.5), (3.5, 3), (0.5, -3.5)): c.circle(cx + dx, top - 210 + dy, 1.5, stroke=0, fill=1)

pan, sal = None, None
c = canvas.Canvas(SALIDA, pagesize=A4)
c.setTitle("¡Esto no fue culpa mía! (Pan)"); c.setAuthor("Pan, un elfo inocente")
nota(c, pan, sal); c.showPage(); c.save()
print("listo", os.path.abspath(SALIDA))
