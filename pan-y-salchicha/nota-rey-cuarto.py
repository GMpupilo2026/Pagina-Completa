# -*- coding: utf-8 -*-
"""Salchicha secuestra al rey blanco del ajedrez de Tito: nota de rescate con un mate en 1 (cuarto de hoja).

La posición está comprobada con chess.js (0.10.3): blancas juegan y el ÚNICO mate es Ta8#.
  FEN: 6k1/5ppp/8/4n3/8/8/5PPP/R5K1 w - - 0 1
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from reportlab.pdfgen import canvas
from estilo import *
from dibujos import salchicha as dibujo_salchicha, marco

SALIDA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, "..", "Nota-rescate-del-rey-cuarto.pdf")
pdfmetrics.registerFont(TTFont("Piezas", F + "seguisym.ttf"))
CW, CH = W / 2, H / 2
FEN = "6k1/5ppp/8/4n3/8/8/5PPP/R5K1"
CLARA, OSCURA = HexColor("#F0D9B5"), HexColor("#B58863")
GLIFO = {"k": "♚", "q": "♛", "r": "♜", "b": "♝", "n": "♞", "p": "♟"}
CONTORNO = {"k": "♔", "q": "♕", "r": "♖", "b": "♗", "n": "♘", "p": "♙"}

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
    c.saveState(); c.translate(cx, cy); c.scale(s, s)
    marco(c, dib, 0, 0, 100, ang, pie, tam_pie=13, **kw); c.restoreState()

def tablero(c, x, y, lado):
    """Diagrama desde el lado de las blancas; (x, y) es la esquina de abajo a la izquierda."""
    q = lado / 8
    filas = FEN.split("/")
    for f in range(8):
        for cc in range(8):
            c.setFillColor(CLARA if (cc + (7 - f)) % 2 else OSCURA)   # a1 es oscura
            c.rect(x + cc * q, y + (7 - f) * q, q, q, stroke=0, fill=1)
    for f, fila in enumerate(filas):
        cc = 0
        for ch in fila:
            if ch.isdigit():
                cc += int(ch); continue
            px, py = x + cc * q + q / 2, y + (7 - f) * q + q * 0.13
            t = ch.lower(); c.setFont("Piezas", q * 1.02)
            if ch.isupper():   # blancas: relleno blanco y contorno negro
                c.setFillColor(white); c.drawCentredString(px, py, GLIFO[t])
                c.setFillColor(black); c.drawCentredString(px, py, CONTORNO[t])
            else:
                c.setFillColor(black); c.drawCentredString(px, py, GLIFO[t])
            cc += 1
    c.setStrokeColor(LINEA_T); c.setLineWidth(0.8); c.rect(x, y, lado, lado, stroke=1, fill=0)
    c.setFillColor(TEXTO); c.setFont("Mano", 5.6)
    for i in range(8):
        c.drawCentredString(x + i * q + q / 2, y - 7, "abcdefgh"[i])
        c.drawCentredString(x - 5, y + i * q + q / 2 - 2, str(i + 1))

from reportlab.lib.colors import black
LINEA_T = HexColor("#5A4632")

def cuarto(c):
    borde_chico(c)
    x = 26; w = CW - 2 * x

    marco_chico(c, dibujo_salchicha, CW - 54, CH - 70, 0.52, 7, "Salchicha", pose="rey")
    c.setFillColor(VERDE); c.setFont("Tinta", 7); c.drawString(x, CH - 34, "Nota de rescate · ¡ultrasecreta!")
    c.setFillColor(ROJO); c.setFont("ManoB", 17); c.drawString(x, CH - 54, "¡Je, je, je!")
    c.setFont("ManoB", 12.5); c.drawString(x, CH - 71, "Nico: tengo a tu REY.")

    st = estilo("n", tam=7.4, interlinea=10.2)
    y = parrafo(c, "El rey blanco del ajedrez de Tito ya no está en su casilla… <b>está conmigo</b>, escondido en un "
                "lugar secreto. Si lo quieres de vuelta, demuéstrame que eres un gran ajedrecista:",
                x, CH - 82, w - 72, st) - 10

    # el problema
    c.setFillColor(VERDE); c.setFont("ManoB", 10.5); c.drawString(x, y - 6, "Juegan las blancas y dan mate en 1")
    lado = 126
    by = y - 20 - lado
    tablero(c, x + 8, by, lado)
    rx = x + 8 + lado + 14
    c.setFillColor(TEXTO); c.setFont("Mano", 7.4)
    for i, linea in enumerate(["Una sola jugada", "y el rey negro", "queda atrapado.", "",
                               "Escribe tu jugada:"]):
        c.drawString(rx, by + lado - 10 - i * 11, linea)
    c.setStrokeColor(LINEA_T); c.setLineWidth(0.7); c.line(rx, by + lado - 72, rx + 80, by + lado - 72)
    c.setFont("Tinta", 6.8)
    for i, linea in enumerate(["Cuando la tengas,", "pon la hoja de cabeza", "y lee la solución."]):
        c.drawString(rx, by + 26 - i * 9, linea)
    y = by - 24

    c.setFillColor(TEXTO); c.setFont("Mano", 7.4); c.drawString(x, y - 2, "Tu elfo más pícaro,")
    c.setFillColor(VERDE); c.setFont("FirmaB", 15); c.drawString(x + 4, y - 21, "Salchicha")
    parrafo(c, "<b>P. D. de Pan:</b> Yo le dije que no lo hiciera. Te lo juro. Pan (inocente otra vez).",
            x + 100, y + 1, w - 100, estilo("pd", "Tinta", 6.8, 8.6))

    # solución, al revés (se lee poniendo la hoja de cabeza)
    sy = 26; alto = 44
    c.saveState(); c.translate(CW / 2, sy + alto / 2); c.rotate(180)
    c.setFillColor(HexColor("#EAF4EC")); c.setStrokeColor(VERDE); c.setLineWidth(0.9); c.setDash(3, 2)
    c.roundRect(-w / 2 - 3, -alto / 2, w + 6, alto, 7, stroke=1, fill=1); c.setDash()
    c.setFillColor(ROJO); c.setFont("ManoB", 8.2)
    c.drawCentredString(0, alto / 2 - 12, "Solución: torre a a8, ¡jaque mate!")
    c.setFillColor(TEXTO); c.setFont("Tinta", 8.6)
    c.drawCentredString(0, alto / 2 - 25, "Tu rey no está en el tablero:")
    c.drawCentredString(0, alto / 2 - 36, "duerme en el zapato de un caballero.")
    c.restoreState()

c = canvas.Canvas(SALIDA, pagesize=A4)
c.setTitle("¡Tengo a tu rey! (Salchicha) — cuarto de hoja"); c.setAuthor("Salchicha, un elfo pícaro")
c.saveState(); c.translate(0, CH); cuarto(c); c.restoreState()
c.setStrokeColor(HexColor("#9A8A7A")); c.setLineWidth(0.6); c.setDash(4, 3)
c.line(CW, CH, CW, H); c.line(0, CH, CW, CH); c.setDash()
c.setFillColor(HexColor("#9A8A7A")); c.setFont("Tinta", 9)
c.drawString(CW + 10, H - 20, "Recortar por la línea punteada")
c.showPage(); c.save()
print("listo", os.path.abspath(SALIDA))
