# -*- coding: utf-8 -*-
"""El Gran Torneo del Polo Norte: Pan y Salchicha jugaron la final y Nico es el árbitro (cuarto de hoja).

La partida está comprobada con chess.js (0.10.3): 1. e4 e5 2. Ac4 Cc6 3. Dh5 Cf6 4. Dxf7# (mate del pastor).
  FEN final: r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from estilo import *
from dibujos import pan as dibujo_pan, salchicha as dibujo_salchicha, marco_chico

SALIDA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, "..", "Nota-torneo-cuarto.pdf")
JUGADAS = [("1", "e4", "e5", ""),
           ("2", "Ac4", "Cc6", ""),
           ("3", "Dh5", "Cf6", "(Salchicha estaba comiendo galletas)"),
           ("4", "Dxf7", "", "")]

def cuarto(c):
    borde_chico(c)
    x = 26; w = CW - 2 * x

    c.setFillColor(VERDE); c.setFont("Tinta", 7); c.drawCentredString(CW / 2, CH - 32, "Acta oficial · ¡se juega en la noche!")
    c.setFillColor(ROJO); c.setFont("ManoB", 15); c.drawCentredString(CW / 2, CH - 50, "Gran Torneo del Polo Norte")

    # los dos finalistas
    marco_chico(c, dibujo_pan, x + 40, CH - 100, 0.38, -6, "Pan (blancas)", pose="saludo")
    marco_chico(c, dibujo_salchicha, CW - x - 40, CH - 100, 0.38, 6, "Salchicha (negras)", pose="galleta")
    c.setFillColor(ROJO); c.setFont("FirmaB", 22); c.drawCentredString(CW / 2, CH - 104, "vs.")
    estrella(c, CW / 2 - 18, CH - 80, 4, relleno=ORO); estrella(c, CW / 2 + 18, CH - 80, 4, relleno=ORO)

    st = estilo("n", tam=7.6, interlinea=10.6)
    y = parrafo(c, "Nico: anoche, mientras dormías, jugamos la <b>gran final</b>. Pero ahora Pan dice que ganó él… "
                "¡y Salchicha dice que ganó él! Necesitamos un árbitro de verdad: <b>tú</b>.",
                x, CH - 144, w, st) - 5

    # planilla
    c.setFillColor(TEXTO); c.setFont("ManoB", 8.6); c.drawString(x, y - 8, "La planilla de la partida")
    y -= 14
    fila = 13.5; cols = (x, x + 18, x + 66, x + 114)
    c.setFillColor(ROJO); c.roundRect(x - 2, y - fila, w + 4, fila, 4, stroke=0, fill=1)
    c.setFillColor(white); c.setFont("ManoB", 7.4)
    for cx, t in zip(cols, ("#", "Pan", "Salchicha", "Notas del árbitro")): c.drawString(cx + 3, y - 9.6, t)
    y -= fila
    for i, (n, b, ne, nota) in enumerate(JUGADAS):
        c.setFillColor(HexColor("#F7EBDD") if i % 2 == 0 else white); c.rect(x - 2, y - fila, w + 4, fila, stroke=0, fill=1)
        c.setFillColor(TEXTO); c.setFont("Mano", 7.6)
        c.drawString(cols[0] + 3, y - 9.6, n); c.drawString(cols[1] + 3, y - 9.6, b); c.drawString(cols[2] + 3, y - 9.6, ne)
        c.setFont("Tinta", 6.6); c.drawString(cols[3] + 3, y - 9.4, nota)
        y -= fila
    c.setStrokeColor(ROJO); c.setLineWidth(0.6); c.rect(x - 2, y, w + 4, fila * (len(JUGADAS) + 1), stroke=1, fill=0)
    y -= 9

    y = parrafo(c, "<b>Salchicha reclama:</b> «¡Ese peón de f7 era mi amigo, la dama no se lo puede comer!»",
                x, y, w, estilo("r", "Tinta", 7.6, 9.8)) - 6

    # decisión del árbitro
    c.setFillColor(VERDE); c.setFont("ManoB", 8.8); c.drawString(x, y - 6, "Arma las jugadas en el tablero y decide:")
    y -= 20
    for k, t in enumerate(("Ganó Pan", "Ganó Salchicha", "Tablas")):
        bx = x + 4 + (0, 68, 160)[k]
        c.setStrokeColor(ROJO); c.setLineWidth(0.9); c.setFillColor(white); c.rect(bx, y - 1.5, 7.5, 7.5, stroke=1, fill=1)
        c.setFillColor(TEXTO); c.setFont("Mano", 7.8); c.drawString(bx + 11, y, t)
    y -= 15
    c.setFont("Mano", 7.6); c.drawString(x + 4, y, "¿Cómo se llama este mate?")
    c.setStrokeColor(LINEA_GRIS); c.setLineWidth(0.6); c.line(x + 112, y - 1.5, x + w, y - 1.5)
    y -= 14
    c.setFont("Mano", 7.6); c.drawString(x + 4, y, "Firma del árbitro:")
    c.line(x + 76, y - 1.5, x + w, y - 1.5)

    # solución, de cabeza
    alto = 34; sy = 26
    c.saveState(); c.translate(CW / 2, sy + alto / 2); c.rotate(180)
    c.setFillColor(HexColor("#EAF4EC")); c.setStrokeColor(VERDE); c.setLineWidth(0.9); c.setDash(3, 2)
    c.roundRect(-w / 2 - 3, -alto / 2, w + 6, alto, 7, stroke=1, fill=1); c.setDash()
    c.setFillColor(ROJO); c.setFont("ManoB", 7.8)
    c.drawCentredString(0, alto / 2 - 12, "Ganó Pan con el mate del pastor (4. Dxf7, ¡mate!).")
    c.setFillColor(TEXTO); c.setFont("Tinta", 7)
    c.drawCentredString(0, alto / 2 - 24, "La dama, cuidada por el alfil, se come el peón y el rey no tiene salida.")
    c.restoreState()

LINEA_GRIS = HexColor("#7A6A5A")
hoja_con_cuarto(SALIDA, "Gran Torneo del Polo Norte — cuarto de hoja", "Pan y Salchicha", cuarto)
print("listo", os.path.abspath(SALIDA))
