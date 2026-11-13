# -*- coding: utf-8 -*-
"""Pan y Salchicha en caricatura, dibujados con trazos (sin fotos).

Cada figura se dibuja en una caja de unos 120 x 170 unidades centrada en (0, 0);
`escala` la agranda o achica. `pose` cambia lo que hacen:
  Pan:       "inocente" (aureola y manos juntas) o "saludo"
  Salchicha: "galleta" (con una galleta y migas), "rey" (con el rey blanco robado), "bebe" (chupón, babero y pacha) o "saludo"
"""
from reportlab.lib.colors import HexColor, white, black

ROJO = HexColor("#C8102E"); ROJO_OSC = HexColor("#8E0B20"); BLANCO = white
PIEL = HexColor("#F6CBA4"); MEJILLA = HexColor("#F29C8F"); PELO = HexColor("#1F1A17")
AZUL = HexColor("#3D8BD8"); ORO = HexColor("#D9A72B"); CAFE = HexColor("#7A4E1E")
GALLETA = HexColor("#D9A066"); VERDE_G = HexColor("#86CF3E"); VERDE_OSC = HexColor("#3F7A1A")
AMARILLO = HexColor("#F4E87A"); LINEA = HexColor("#3B2A1A")

def _trazo(c, color=LINEA, ancho=1.6):
    c.setStrokeColor(color); c.setLineWidth(ancho); c.setLineJoin(1); c.setLineCap(1)

def _brazo(c, x1, y1, x2, y2, guante=BLANCO):
    _trazo(c, LINEA, 11); c.line(x1, y1, x2, y2)
    _trazo(c, ROJO, 8); c.line(x1, y1, x2, y2)
    if guante is not None:
        c.setFillColor(guante); _trazo(c); c.circle(x2, y2, 6, stroke=1, fill=1)

def _cuello(c, y, ancho=26):
    """Cuello blanco en picos, como el de los dos muñecos."""
    p = c.beginPath(); n = 6
    p.moveTo(-ancho, y)
    for i in range(n + 1):
        x = -ancho + i * (2 * ancho / n)
        p.lineTo(x, y - 9 if i % 2 == 0 else y - 3)
    p.lineTo(ancho, y); p.lineTo(ancho * 0.6, y + 5); p.lineTo(-ancho * 0.6, y + 5); p.close()
    c.setFillColor(BLANCO); _trazo(c); c.drawPath(p, stroke=1, fill=1)

def _cuerpo(c):
    c.setFillColor(ROJO); _trazo(c)
    c.roundRect(-21, -28, 42, 56, 12, stroke=1, fill=1)

def _ojo(c, x, y, iris, pupila_dx=0):
    c.setFillColor(BLANCO); _trazo(c, LINEA, 1.1); c.ellipse(x - 5.5, y - 7, x + 5.5, y + 7, stroke=1, fill=1)
    c.setFillColor(iris); c.circle(x + pupila_dx, y - 1, 4, stroke=0, fill=1)
    c.setFillColor(black); c.circle(x + pupila_dx, y - 1, 2, stroke=0, fill=1)
    c.setFillColor(BLANCO); c.circle(x + pupila_dx + 1.3, y + 0.6, 1, stroke=0, fill=1)

# ------------------------------------------------------------------ Pan
def pan(c, x, y, escala=1.0, pose="inocente"):
    c.saveState(); c.translate(x, y); c.scale(escala, escala)
    # piernas largas de fieltro
    for dx in (-10, 10):
        _trazo(c, LINEA, 13); c.line(dx, -26, dx * 1.1, -78)
        _trazo(c, ROJO, 10); c.line(dx, -26, dx * 1.1, -78)
        c.setFillColor(ROJO); _trazo(c); c.ellipse(dx * 1.1 - 8 + dx * 0.4, -84, dx * 1.1 + 8 + dx * 0.4, -74, stroke=1, fill=1)
    _cuerpo(c)
    if pose == "inocente":   # manos juntas sobre la panza, cara de «yo no fui»
        _brazo(c, -19, 20, -4, -4); _brazo(c, 19, 20, 4, -4)
    else:
        _brazo(c, -19, 20, -44, 42); _brazo(c, 19, 20, 44, 0)
    _cuello(c, 31)
    # cabeza
    c.setFillColor(PIEL); _trazo(c); c.circle(0, 52, 22, stroke=1, fill=1)
    # pelo negro
    p = c.beginPath(); p.moveTo(-22, 54); p.curveTo(-20, 72, 20, 72, 22, 54)
    p.curveTo(12, 64, -4, 66, -14, 58); p.curveTo(-17, 57, -20, 55, -22, 54); p.close()
    c.setFillColor(PELO); c.drawPath(p, stroke=0, fill=1)
    # gorro rojo con banda blanca y punta caída
    g = c.beginPath(); g.moveTo(-21, 66); g.curveTo(-14, 98, 10, 108, 30, 100)
    g.curveTo(22, 92, 16, 80, 21, 66); g.close()
    c.setFillColor(ROJO); _trazo(c); c.drawPath(g, stroke=1, fill=1)
    c.setFillColor(BLANCO); c.roundRect(-24, 61, 48, 10, 5, stroke=1, fill=1)
    # cara
    _ojo(c, -8, 50, AZUL, 1.2 if pose == "inocente" else 0); _ojo(c, 8, 50, AZUL, 1.2 if pose == "inocente" else 0)
    _trazo(c, LINEA, 1)   # pestañas
    for ex in (-8, 8):
        for k in (-3, 0, 3): c.line(ex + k, 57, ex + k * 1.4, 60)
    c.setFillColor(MEJILLA); c.circle(-14, 40, 4, stroke=0, fill=1); c.circle(14, 40, 4, stroke=0, fill=1)
    _trazo(c, ROJO_OSC, 1.6)
    if pose == "inocente":   # sonrisita chiquita de inocente
        p = c.beginPath(); p.moveTo(-4, 38); p.curveTo(-2, 35, 2, 35, 4, 38); c.drawPath(p, stroke=1, fill=0)
        # aureola dorada
        c.setStrokeColor(ORO); c.setLineWidth(2.6); c.ellipse(-20, 106, 20, 116, stroke=1, fill=0)
    else:
        p = c.beginPath(); p.moveTo(-7, 39); p.curveTo(-3, 33, 3, 33, 7, 39); c.drawPath(p, stroke=1, fill=0)
    c.restoreState()

# ------------------------------------------------------------ Salchicha
def _galleta(c, x, y, r, mordida=True):
    c.setFillColor(GALLETA); _trazo(c, CAFE, 1.2); c.circle(x, y, r, stroke=1, fill=1)
    c.setFillColor(CAFE)
    for dx, dy in ((-0.4, 0.3), (0.35, 0.4), (0.1, -0.4), (-0.3, -0.35), (0.45, -0.1)):
        c.circle(x + dx * r, y + dy * r, r * 0.12, stroke=0, fill=1)
    if mordida:   # la mordida se «come» un pedazo del borde
        c.setFillColor(HexColor("#FFFFFF")); c.circle(x + r * 0.85, y + r * 0.6, r * 0.38, stroke=0, fill=1)

def _rey(c, x, y, s=1.0):
    """Un rey blanco de ajedrez: base, cuerpo, cuello y cruz."""
    c.saveState(); c.translate(x, y); c.scale(s, s)
    _trazo(c, LINEA, 1.3); c.setFillColor(BLANCO)
    c.roundRect(-9, -14, 18, 4.5, 1.5, stroke=1, fill=1)                    # base
    p = c.beginPath(); p.moveTo(-6, -9.5); p.lineTo(6, -9.5); p.curveTo(5, -2, 3, 3, 4.5, 6)
    p.lineTo(-4.5, 6); p.curveTo(-3, 3, -5, -2, -6, -9.5); p.close(); c.drawPath(p, stroke=1, fill=1)   # cuerpo
    c.roundRect(-6.5, 5, 13, 3.5, 1.5, stroke=1, fill=1)                    # collar
    c.ellipse(-5, 8, 5, 14, stroke=1, fill=1)                               # cabeza
    c.rect(-1.2, 13.5, 2.4, 7, stroke=1, fill=1); c.rect(-3.6, 16, 7.2, 2.4, stroke=1, fill=1)   # cruz
    c.restoreState()

def _pacha(c, x, y, s=1.0):
    """Una pacha (biberón) con leche y chupeta."""
    c.saveState(); c.translate(x, y); c.scale(s, s); _trazo(c, LINEA, 1.2)
    c.setFillColor(HexColor("#FFFFFF")); c.roundRect(-5.5, -12, 11, 20, 3, stroke=1, fill=1)
    c.setFillColor(HexColor("#FFF6E0")); c.rect(-5, -11.5, 10, 11, stroke=0, fill=1)
    _trazo(c, LINEA, 0.6)
    for k in (-6, -2, 2): c.line(-5.5, k, -2.5, k)
    _trazo(c, LINEA, 1.2); c.setFillColor(HexColor("#7FB3E6")); c.rect(-6.5, 7, 13, 4, stroke=1, fill=1)
    c.setFillColor(HexColor("#F2C48D")); p = c.beginPath(); p.moveTo(-4, 11); p.curveTo(-3, 18, 3, 18, 4, 11); p.close()
    c.drawPath(p, stroke=1, fill=1)
    c.restoreState()

def salchicha(c, x, y, escala=1.0, pose="galleta", fondo=white):
    c.saveState(); c.translate(x, y); c.scale(escala, escala)
    # piernas de rayas y botas negras
    for dx in (-10, 10):
        c.saveState()
        p = c.beginPath(); p.rect(dx - 5.5, -78, 11, 52); c.clipPath(p, stroke=0, fill=0)
        for k in range(10):
            c.setFillColor(ROJO if k % 2 == 0 else BLANCO); c.rect(dx - 6, -78 + k * 5.2, 12, 5.2, stroke=0, fill=1)
        c.restoreState()
        _trazo(c); c.rect(dx - 5.5, -78, 11, 52, stroke=1, fill=0)
        b = c.beginPath(); b.moveTo(dx - 7, -76); b.lineTo(dx + 7, -76); b.lineTo(dx + 7, -84)
        b.curveTo(dx + 14 * (1 if dx > 0 else -1), -84, dx + 16 * (1 if dx > 0 else -1), -80, dx + 17 * (1 if dx > 0 else -1), -77)
        b.lineTo(dx + 18 * (1 if dx > 0 else -1), -88); b.lineTo(dx - 7 * (1 if dx > 0 else -1), -88); b.close()
        c.setFillColor(HexColor("#1A1A1A")); c.drawPath(b, stroke=1, fill=1)
    _cuerpo(c)
    # cinturón con hebilla
    c.setFillColor(HexColor("#1A1A1A")); c.rect(-21, -12, 42, 7, stroke=0, fill=1)
    c.setFillColor(BLANCO); _trazo(c, LINEA, 1); c.rect(-5, -13.5, 10, 10, stroke=1, fill=1)
    c.setFillColor(HexColor("#1A1A1A")); c.rect(-2.5, -11, 5, 5, stroke=0, fill=1)
    if pose in ("galleta", "rey"):   # una mano en la cintura y la otra con lo robado
        _brazo(c, -19, 20, -30, -2, guante=None); _brazo(c, -30, -2, -14, -8)
        _brazo(c, 19, 20, 40, 30)
        if pose == "galleta": _galleta(c, 46, 40, 11, mordida=False)
        else: _rey(c, 44, 44, 1.15)
    elif pose == "bebe":   # babero y una pacha en la mano
        c.setFillColor(BLANCO); _trazo(c, HexColor("#3D8BD8"), 1.4)
        c.ellipse(-14, -2, 14, 28, stroke=1, fill=1)
        c.setFillColor(HexColor("#3D8BD8")); c.setFont("Helvetica-Bold", 6.5); c.drawCentredString(0, 9, "BEBÉ")
        _brazo(c, -19, 20, -40, 4); _brazo(c, 19, 20, 40, 30)
        _pacha(c, 46, 42, 1.2)
    else:
        _brazo(c, -19, 20, -44, 42); _brazo(c, 19, 20, 40, 2)
    _cuello(c, 31)
    # cabeza verde, un poco ovalada
    c.setFillColor(VERDE_G); _trazo(c); c.ellipse(-21, 30, 21, 76, stroke=1, fill=1)
    # ojos amarillos con párpados caídos (cara de pícaro)
    for ex in (-8, 8):
        c.setFillColor(AMARILLO); _trazo(c, LINEA, 1); c.ellipse(ex - 6, 51, ex + 6, 61, stroke=1, fill=1)
        if pose == "bebe":   # ojitos bien abiertos de bebé
            c.setFillColor(black); c.circle(ex, 56, 3.4, stroke=0, fill=1)
            c.setFillColor(BLANCO); c.circle(ex + 1.2, 57.4, 1.2, stroke=0, fill=1)
            continue
        c.setFillColor(black); c.circle(ex + 2, 54.5, 2.2, stroke=0, fill=1)
        c.setFillColor(VERDE_G); c.rect(ex - 7, 57, 14, 5, stroke=0, fill=1)
        _trazo(c, VERDE_OSC, 1.6); c.line(ex - 6.5, 57, ex + 6.5, 57)
    # cejas peludas, una levantada
    c.setFillColor(VERDE_OSC)
    c.ellipse(-16, 63, -2, 67.5, stroke=0, fill=1)
    c.saveState(); c.translate(9, 67); c.rotate(0 if pose == "bebe" else 14)
    c.ellipse(-7, -2.2, 7, 2.2, stroke=0, fill=1); c.restoreState()
    # nariz y sonrisa larga
    c.setFillColor(VERDE_OSC); c.ellipse(-3, 45, 3, 50, stroke=0, fill=1)
    if pose == "bebe":   # chupón celeste en vez de la sonrisa de pícaro
        c.setFillColor(HexColor("#7FB3E6")); _trazo(c, LINEA, 1.1); c.ellipse(-8, 35, 8, 43, stroke=1, fill=1)
        c.setFillColor(BLANCO); c.circle(0, 39, 2.6, stroke=1, fill=1)
        c.setStrokeColor(HexColor("#E86A92")); c.setLineWidth(1.8); c.circle(0, 33, 4, stroke=1, fill=0)
    else:
        _trazo(c, HexColor("#B8860B"), 1.8)
        s = c.beginPath(); s.moveTo(-15, 43); s.curveTo(-8, 34, 8, 34, 16, 45); c.drawPath(s, stroke=1, fill=0)
        _trazo(c, HexColor("#B8860B"), 1.2); c.line(16, 45, 18, 48)
    # gorro de Santa con pompón
    g = c.beginPath(); g.moveTo(-20, 70); g.curveTo(-14, 100, 18, 104, 34, 84)
    g.curveTo(26, 82, 20, 76, 19, 70); g.close()
    c.setFillColor(ROJO); _trazo(c); c.drawPath(g, stroke=1, fill=1)
    c.setFillColor(BLANCO); c.roundRect(-23, 66, 46, 10, 5, stroke=1, fill=1)
    c.circle(36, 82, 6.5, stroke=1, fill=1)
    if pose == "galleta":   # migas que lo delatan
        c.setFillColor(GALLETA)
        for mx, my in ((30, -40), (38, -60), (-26, -70), (46, -82), (22, -88), (-40, -50)):
            c.circle(mx, my, 1.8, stroke=0, fill=1)
    c.restoreState()

def marco(c, dibujo, cx, cy, w, ang, pie, fondo=HexColor("#E3F0F8"), tam_pie=14, **kw):
    """Un cuadro tipo polaroid con el dibujo adentro (en lugar de una foto)."""
    from reportlab.lib.colors import HexColor as _H
    h = w / 0.72
    c.saveState(); c.translate(cx, cy); c.rotate(ang)
    c.setFillColor(_H("#00000022", hasAlpha=True)); c.rect(-w / 2 - 6, -h / 2 - 30, w + 12, h + 38, stroke=0, fill=1)
    c.setFillColor(white); c.rect(-w / 2 - 8, -h / 2 - 28, w + 16, h + 36, stroke=0, fill=1)
    c.setFillColor(fondo); c.rect(-w / 2, -h / 2, w, h, stroke=0, fill=1)
    c.saveState(); p = c.beginPath(); p.rect(-w / 2, -h / 2, w, h); c.clipPath(p, stroke=0, fill=0)
    e = w / 155; dibujo(c, 0, -14 * e, escala=e, **kw)
    c.restoreState()
    c.setFillColor(_H("#B3122E")); c.setFont("ManoB", tam_pie); c.drawCentredString(0, -h / 2 - 20, pie)
    c.setFillColor(_H("#F3D27AAA", hasAlpha=True)); c.rotate(-ang * 0.6); c.rect(-22, h / 2 - 4, 44, 14, stroke=0, fill=1)
    c.restoreState()

def marco_chico(c, dib, cx, cy, s, ang, pie, **kw):
    """El marco de la hoja grande achicado entero (cinta y pie incluidos), para el cuarto de hoja."""
    c.saveState(); c.translate(cx, cy); c.scale(s, s)
    marco(c, dib, 0, 0, 100, ang, pie, tam_pie=13, **kw); c.restoreState()
