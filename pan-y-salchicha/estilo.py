# -*- coding: utf-8 -*-
"""Estilo común de los papeles de Pan y Salchicha: borde de bastón de caramelo, copos, fotos tipo polaroid."""
import math, os, random
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor, white
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader

AQUI = os.path.dirname(os.path.abspath(__file__))
F = "C:/Windows/Fonts/"
for nombre, archivo in (("Mano", "segoepr.ttf"), ("ManoB", "segoeprb.ttf"), ("Firma", "segoesc.ttf"),
                        ("FirmaB", "segoescb.ttf"), ("Tinta", "Inkfree.ttf")):
    pdfmetrics.registerFont(TTFont(nombre, F + archivo))
pdfmetrics.registerFontFamily("Mano", normal="Mano", bold="ManoB", italic="Mano", boldItalic="ManoB")

W, H = A4
CREMA = HexColor("#FFF8EC"); ROJO = HexColor("#B3122E"); VERDE = HexColor("#1E6B3A")
TEXTO = HexColor("#3B2A1A"); ORO = HexColor("#C99A2E"); HIELO = HexColor("#CFE3F2")
random.seed(2026)

def fotos():
    """Pan (el elfo) y Salchicha (el del Grinch), ya recortadas a 900 x 1250."""
    return ImageReader(os.path.join(AQUI, "foto0.png")), ImageReader(os.path.join(AQUI, "foto1.png"))

def borde(c):
    m, g = 14, 14
    c.setFillColor(CREMA); c.rect(0, 0, W, H, stroke=0, fill=1)
    c.saveState()
    c.setFillColor(white); c.rect(m, m, W - 2 * m, H - 2 * m, stroke=0, fill=1)
    p = c.beginPath(); p.rect(m, m, W - 2 * m, H - 2 * m); c.clipPath(p, stroke=0, fill=0)
    c.setStrokeColor(ROJO); c.setLineWidth(6)
    for x in range(-int(H), int(W) + 20, 16):
        c.line(x, 0, x + H, H)
    c.restoreState()
    c.setFillColor(CREMA); c.rect(m + g, m + g, W - 2 * (m + g), H - 2 * (m + g), stroke=0, fill=1)
    c.setStrokeColor(VERDE); c.setLineWidth(1.5)
    c.rect(m + g + 4, m + g + 4, W - 2 * (m + g + 4), H - 2 * (m + g + 4), stroke=1, fill=0)

def copo(c, x, y, r, color=HIELO, lw=1.2):
    c.saveState(); c.setStrokeColor(color); c.setLineWidth(lw); c.setLineCap(1)
    for i in range(6):
        a = math.radians(60 * i + 90)
        c.line(x, y, x + r * math.cos(a), y + r * math.sin(a))
        bx, by = x + r * 0.55 * math.cos(a), y + r * 0.55 * math.sin(a)
        for s in (-1, 1):
            b = a + s * math.radians(40)
            c.line(bx, by, bx + r * 0.32 * math.cos(b), by + r * 0.32 * math.sin(b))
    c.restoreState()

def copos_de_fondo(c, n, sin_abajo=False):
    """Copos solo en los márgenes, para no tapar el texto."""
    for _ in range(n):
        if random.random() < 0.5:
            x, y = random.choice((random.uniform(38, 54), random.uniform(W - 54, W - 38))), random.uniform(45, H - 45)
        else:
            x, y = random.uniform(45, W - 45), random.choice((random.uniform(38, 50), random.uniform(H - 50, H - 38)))
        if sin_abajo and y < 130: continue
        copo(c, x, y, random.uniform(5, 11))

def estrella(c, x, y, r, relleno=None, trazo=ORO, lw=1.2):
    pts = [(x + (r if i % 2 == 0 else r * 0.45) * math.cos(math.radians(90 + 36 * i)),
            y + (r if i % 2 == 0 else r * 0.45) * math.sin(math.radians(90 + 36 * i))) for i in range(10)]
    p = c.beginPath(); p.moveTo(*pts[0])
    for q in pts[1:]: p.lineTo(*q)
    p.close()
    c.saveState(); c.setStrokeColor(trazo); c.setLineWidth(lw)
    if relleno: c.setFillColor(relleno)
    c.drawPath(p, stroke=1, fill=1 if relleno else 0); c.restoreState()

def acebo(c, x, y, s=1.0):
    c.saveState(); c.translate(x, y); c.scale(s, s); c.setFillColor(VERDE)
    for ang in (-35, 35, 180):
        c.saveState(); c.rotate(ang)
        p = c.beginPath(); p.moveTo(0, 0); p.curveTo(8, 6, 18, 6, 26, 0); p.curveTo(18, -6, 8, -6, 0, 0); p.close()
        c.drawPath(p, stroke=0, fill=1); c.restoreState()
    c.setFillColor(ROJO)
    for dx, dy in ((-3, 2), (3, 3), (0, -3)): c.circle(dx, dy, 3.6, stroke=0, fill=1)
    c.restoreState()

def foto(c, img, cx, cy, w, ang, pie, tam_pie=15):
    h = w / 0.72
    c.saveState(); c.translate(cx, cy); c.rotate(ang)
    c.setFillColor(HexColor("#00000022", hasAlpha=True)); c.rect(-w / 2 - 6, -h / 2 - 30, w + 12, h + 38, stroke=0, fill=1)
    c.setFillColor(white); c.rect(-w / 2 - 8, -h / 2 - 28, w + 16, h + 36, stroke=0, fill=1)
    c.drawImage(img, -w / 2, -h / 2, w, h)
    c.setFillColor(ROJO); c.setFont("ManoB", tam_pie); c.drawCentredString(0, -h / 2 - 21, pie)
    c.setFillColor(HexColor("#F3D27AAA", hasAlpha=True)); c.rotate(-ang * 0.6)
    c.rect(-22, h / 2 - 4, 44, 14, stroke=0, fill=1)
    c.restoreState()

def parrafo(c, html, x, ytop, w, st):
    p = Paragraph(html, st); _, h = p.wrap(w, 1000); p.drawOn(c, x, ytop - h); return ytop - h

def estilo(nombre, fuente="Mano", tam=11, interlinea=None, color=TEXTO):
    return ParagraphStyle(nombre, fontName=fuente, fontSize=tam, leading=interlinea or tam * 1.42, textColor=color)

# ---- cuarto de hoja (A6) ----
CW, CH = W / 2, H / 2

def borde_chico(c):
    """El mismo borde de bastón de caramelo, a escala de cuarto de hoja."""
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

def hoja_con_cuarto(salida, titulo, autor, dibujar):
    """Hoja A4 con el cuarto arriba a la izquierda y las guías para recortarlo."""
    from reportlab.pdfgen import canvas
    c = canvas.Canvas(salida, pagesize=A4); c.setTitle(titulo); c.setAuthor(autor)
    c.saveState(); c.translate(0, CH); dibujar(c); c.restoreState()
    c.setStrokeColor(HexColor("#9A8A7A")); c.setLineWidth(0.6); c.setDash(4, 3)
    c.line(CW, CH, CW, H); c.line(0, CH, CW, CH); c.setDash()
    c.setFillColor(HexColor("#9A8A7A")); c.setFont("Tinta", 9)
    c.drawString(CW + 10, H - 20, "Recortar por la línea punteada")
    c.showPage(); c.save()
