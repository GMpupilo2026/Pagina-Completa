# -*- coding: utf-8 -*-
"""La nota de las galletas en un cuarto de hoja (A6), puesta en la esquina de una hoja A4 con guías de corte."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from reportlab.pdfgen import canvas
from estilo import *
from dibujos import pan as dibujo_pan, salchicha as dibujo_salchicha, marco

SALIDA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, "..", "Nota-Pan-galletas.pdf")
CW, CH = W / 2, H / 2          # un cuarto de A4 (= A6)

def borde_chico(c):
    m, g = 7, 7
    c.setFillColor(CREMA); c.rect(0, 0, CW, CH, stroke=0, fill=1)
    c.saveState()
    c.setFillColor(white); c.rect(m, m, CW - 2 * m, CH - 2 * m, stroke=0, fill=1)
    p = c.beginPath(); p.rect(m, m, CW - 2 * m, CH - 2 * m); c.clipPath(p, stroke=0, fill=0)
    c.setStrokeColor(ROJO); c.setLineWidth(3)
    for x in range(-int(CH), int(CW) + 10, 8): c.line(x, 0, x + CH, CH)
    c.restoreState()
    c.setFillColor(CREMA); c.rect(m + g, m + g, CW - 2 * (m + g), CH - 2 * (m + g), stroke=0, fill=1)
    c.setStrokeColor(VERDE); c.setLineWidth(0.8)
    c.rect(m + g + 2.5, m + g + 2.5, CW - 2 * (m + g + 2.5), CH - 2 * (m + g + 2.5), stroke=1, fill=0)

def marco_chico(c, dib, cx, cy, s, ang, pie, **kw):
    """El mismo marco de la hoja grande, achicado entero (cinta y pie incluidos)."""
    c.saveState(); c.translate(cx, cy); c.scale(s, s)
    marco(c, dib, 0, 0, 100, ang, pie, tam_pie=13, **kw); c.restoreState()

def cuarto(c):
    borde_chico(c)
    x = 26; w = CW - 2 * x

    # --- la nota de Pan ---
    marco_chico(c, dibujo_pan, CW - 54, CH - 68, 0.52, 7, "Pan (inocente)", pose="inocente")
    c.setFillColor(ROJO); c.setFont("ManoB", 19); c.drawString(x, CH - 48, "¡Nico!")
    c.setFont("ManoB", 10.5); c.drawString(x, CH - 64, "¡Esto no fue culpa mía!")
    c.setFillColor(VERDE); c.setFont("Tinta", 6.5); c.drawString(x, CH - 75, "Polo Norte · de un elfo muy preocupado")

    st = estilo("n", tam=7.4, interlinea=10.2)
    y = parrafo(c, "Te lo juro por mi gorrito: yo solo abrí la bolsa para <b>oler</b> tus galletas. Una nada más. "
                "Bueno… me comí un pedacito chiquitito de una. Pero te la dejé ahí, al lado de la bolsa, para "
                "que veas que soy un elfo honrado.", x, CH - 84, w - 70, st) - 4
    y = parrafo(c, "El problema es que <b>Salchicha</b> estaba viendo. Y cuando me di vuelta… <b>¡ZAS!</b> "
                "Se llevó <b><font color='#B3122E'>3 galletas</font></b> y las escondió por toda la casa. Dice que no "
                "se las va a comer, que es «un juego». Yo no le creo nada.", x, y, w, st) - 4
    y = parrafo(c, "Por favor, encuéntralas antes de que se le antojen. Y cuando lo veas, míralo fijamente para "
                "que sepa que lo descubriste.", x, y, w, st) - 8
    c.setFillColor(TEXTO); c.setFont("Mano", 7.4); c.drawString(x, y - 2, "Tu elfo inocente (de verdad, de verdad),")
    c.setFillColor(ROJO); c.setFont("FirmaB", 16); c.drawString(x + 4, y - 22, "Pan")
    estrella(c, x + 52, y - 15, 4.5, relleno=ORO)
    y = parrafo(c, "<b>P. D.:</b> Salchicha dice que te dejó una pista en idioma de elfo. Te la pegué aquí abajo. Suerte.",
                x + 62, y - 8, w - 62, estilo("pd", "Tinta", 6.8, 8.6)) - 8

    # --- la pista de Salchicha ---
    top, alto = y, y - 26
    c.setFillColor(HexColor("#EAF4EC")); c.setStrokeColor(VERDE); c.setLineWidth(0.9); c.setDash(3, 2)
    c.roundRect(x - 3, top - alto, w + 6, alto, 8, stroke=1, fill=1); c.setDash()
    marco_chico(c, dibujo_salchicha, x + 34, top - alto / 2 + 6, 0.5, -7, "Salchicha", pose="galleta")
    tx = x + 72
    c.setFillColor(VERDE); c.setFont("ManoB", 9.5); c.drawString(tx, top - 18, "Pista en idioma de elfo")
    c.setFillColor(TEXTO); c.setFont("Tinta", 9.6)
    for i, v in enumerate(["Tres galletas escondí:", "una la tengo junto a mí,",
                           "otra cuida tu sonrisa sana", "y otra mira la mañana."]):
        c.drawString(tx + 3, top - 38 - i * 14, v)
    c.setFillColor(VERDE); c.setFont("FirmaB", 12); c.drawString(tx + 3, top - 102, "¡Jijiji! — S.")
    c.setFillColor(TEXTO); c.setFont("Mano", 6); c.drawString(tx + 3, top - 124, "Galletas encontradas:")
    for k in range(3):
        cx = tx + 82 + k * 16
        c.setStrokeColor(ORO); c.setLineWidth(0.9); c.setFillColor(white); c.circle(cx, top - 122, 5.5, stroke=1, fill=1)
        c.setFillColor(HexColor("#7A4E1E"))
        for dx, dy in ((-2, 1.4), (2, 1.7), (0.3, -2)): c.circle(cx + dx, top - 122 + dy, 0.9, stroke=0, fill=1)

c = canvas.Canvas(SALIDA, pagesize=A4)
c.setTitle("¡Esto no fue culpa mía! (Pan) — cuarto de hoja"); c.setAuthor("Pan, un elfo inocente")
# el cuarto va arriba a la izquierda; guías de corte en el resto de la hoja
c.saveState(); c.translate(0, CH); cuarto(c); c.restoreState()
c.setStrokeColor(HexColor("#9A8A7A")); c.setLineWidth(0.6); c.setDash(4, 3)
c.line(CW, CH, CW, H); c.line(0, CH, CW, CH); c.setDash()
c.setFillColor(HexColor("#9A8A7A")); c.setFont("Tinta", 9)
c.drawString(CW + 10, H - 20, "Recortar por la línea punteada")
c.showPage(); c.save()
print("listo", os.path.abspath(SALIDA))
