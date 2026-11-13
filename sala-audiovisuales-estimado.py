"""Plano ESTIMADO de la sala de audiovisuales del Estadio Nacional (junto a la pista
bajo techo), con las mesas de ajedrez acomodadas.

Medidas sacadas de 5 fotos (baldosas de 60 cm): NO son medidas reales. Cuando se
cuenten las baldosas en el sitio, se cambian los números de MEDIDAS y se vuelve a
correr: el dibujo y la cuenta de tableros salen solos.

    python sala-audiovisuales-estimado.py            filas a lo largo de la sala
    python sala-audiovisuales-estimado.py vertical   filas de la pared de azulejo a las ventanas
"""
import math
import sys
from PIL import Image, ImageDraw, ImageFont

# ------------------------------------------------------------------ MEDIDAS (cambiar aquí)
LARGO = 38.0          # m, a lo largo, por el centro de la sala (≈ 30 a 45)
ANCHO = 16.0          # m, de la pared de azulejo a la de las ventanas (≈ 14 a 18)
RADIO_AZULEJO = 100.0 # m, radio de la curva de la pared de azulejo (la sala sigue el arco)
COLUMNAS_A = 5.8      # m desde la pared de azulejo a la fila de columnas
COLUMNAS_EN = [9.5, 19.0, 28.5]   # m desde la puerta A, a lo largo (3 columnas, repartidas parejo: estimado)
COLUMNA = 0.7         # m de lado
# Mesas
MESA_LARGO = 1.8      # m por mesa (2 tableros de 0,9 m)
MESA_FONDO = 0.8
SILLA = 0.5           # m que ocupa la silla de cada lado
PASO_FILAS = 2.6      # m de una fila de mesas a la siguiente (deja ~0,8 m entre respaldos)
LIBRE_PARED = 1.0     # m libres junto a cada pared larga
LIBRE_PUERTA_A = 2.0  # m libres en la punta A
ZONA_ARBITRO = 4.0    # m en la punta B para la mesa del árbitro y la entrada
PASILLO_CENTRAL = 1.5 # m del pasillo que cruza a la mitad
MESAS_POR_GRUPO = 2   # filas a lo largo: un espacio para pasar cada tantas mesas
ESPACIO = 0.8         # m de ese espacio
PASILLO_COLUMNAS = 1.6 # m del pasillo a lo largo, por la fila de columnas (distribución vertical)

VERTICAL = len(sys.argv) > 1 and sys.argv[1] == "vertical"

SALIDA = r"C:\Users\angul\Pagina-Completa\sala-audiovisuales-estimado" + ("-vertical" if VERTICAL else "") + ".png"
F = "C:/Windows/Fonts/"
fuente = lambda n, b=False: ImageFont.truetype(F + ("arialbd.ttf" if b else "arial.ttf"), n)

PX = 58                               # píxeles por metro
W, H = 3200, 1720
img = Image.new("RGB", (W, H), "white")
d = ImageDraw.Draw(img)
TXT = "#1a1a1a"

# La sala es un sector de corona: la pared de azulejo (abajo, hacia la cancha) con
# radio RADIO_AZULEJO y la de las ventanas (arriba) con RADIO_AZULEJO + ANCHO.
Rm = RADIO_AZULEJO + ANCHO / 2        # radio por el centro: ahí se mide el LARGO
ang = LARGO / Rm                      # radianes que abre la sala
cx = W / 2
cy = 420 + (RADIO_AZULEJO + ANCHO) * PX   # el centro del arco, muy abajo

def punto(s, r):
    """s: metros a lo largo (desde la puerta A, por el centro); r: metros desde el azulejo."""
    a = -math.pi / 2 - ang / 2 + s / Rm
    R = (RADIO_AZULEJO + r) * PX
    return (cx + R * math.cos(a), cy + R * math.sin(a))

def caja(s1, s2, r1, r2, **k):
    n = max(2, int(abs(s2 - s1) * 2) + 1)
    pts = [punto(s1 + (s2 - s1) * i / n, r1) for i in range(n + 1)] + [punto(s2 - (s2 - s1) * i / n, r2) for i in range(n + 1)]
    d.polygon(pts, **k)

def texto(xy, t, f, color=TXT):
    b = d.textbbox((0, 0), t, font=f)
    d.text((xy[0] - (b[2] - b[0]) / 2 - b[0], xy[1] - (b[3] - b[1]) / 2 - b[1]), t, font=f, fill=color)

# El piso y las paredes.
caja(0, LARGO, 0, ANCHO, fill="#f7f4ee", outline="#333333", width=6)
caja(0, LARGO, -0.25, 0, fill="#9aa5b1")                       # azulejo
for k in range(12):                                           # ventanas, en tramos
    s1 = 1 + k * (LARGO - 2) / 12
    caja(s1 + 0.2, s1 + (LARGO - 2) / 12 - 0.2, ANCHO, ANCHO + 0.25, fill="#7cc0ee")
for s, nombre in ((0, "Puerta A (vidrio, salida)"), (LARGO, "Puerta B (vidrio, salida)")):
    caja(s - 0.15, s + 0.15, ANCHO / 2 - 1.4, ANCHO / 2 + 1.4, fill="#ffffff", outline="#b45309", width=6)
    x, y = punto(s, ANCHO / 2)
    dx = -150 if s == 0 else 150
    texto((x + dx, y - 20), nombre.split(" (")[0], fuente(34, True), "#7a3e00")
    texto((x + dx, y + 22), "(vidrio, salida)", fuente(28), "#7a3e00")

def mesa(s1, s2, r1, r2):
    caja(s1, s2, r1, r2, fill="#cfe8fb", outline="#1e40af", width=2)

def silla(s, r):
    x, y = punto(s, r)
    d.ellipse([x - 7, y - 7, x + 7, y + 7], fill="#64748b")

tableros = 0
choques = 0
if not VERTICAL:
    # Las mesas: filas a lo largo, con las columnas en el pasillo entre respaldos.
    filas = []
    r = LIBRE_PARED + SILLA + MESA_FONDO / 2
    while r + MESA_FONDO / 2 + SILLA <= ANCHO - LIBRE_PARED + 1e-9:
        filas.append(r); r += PASO_FILAS
    tramo_fin = LARGO - ZONA_ARBITRO
    mitad = (LIBRE_PUERTA_A + tramo_fin) / 2
    tramos = [(LIBRE_PUERTA_A, mitad - PASILLO_CENTRAL / 2), (mitad + PASILLO_CENTRAL / 2, tramo_fin)]
    for rf in filas:
        for a, b in tramos:
            # Grupos de MESAS_POR_GRUPO mesas con un ESPACIO entre grupos para pasar.
            pos, inicios = a, []
            while pos + MESA_LARGO <= b + 1e-9:
                inicios.append(pos); pos += MESA_LARGO
                if len(inicios) % MESAS_POR_GRUPO == 0: pos += ESPACIO
            if not inicios: continue
            corre = (b - (inicios[-1] + MESA_LARGO)) / 2      # centrar el tramo
            for s1 in (x + corre for x in inicios):
                # ¿Choca la mesa (con sus sillas) con una columna?
                choca = any(abs((s1 + MESA_LARGO / 2) - c) < (MESA_LARGO + COLUMNA) / 2 and
                            abs(rf - COLUMNAS_A) < (MESA_FONDO + COLUMNA) / 2 + SILLA for c in COLUMNAS_EN)
                if choca:
                    choques += 1
                    continue
                caja(s1 + 0.04, s1 + MESA_LARGO - 0.04, rf - MESA_FONDO / 2, rf + MESA_FONDO / 2, fill="#cfe8fb", outline="#1e40af", width=2)
                # Las sillas: un punto por jugador, a cada lado.
                for t in (0.45, 1.35):
                    for lado in (-1, 1):
                        x, y = punto(s1 + t, rf + lado * (MESA_FONDO / 2 + 0.25))
                        d.ellipse([x - 7, y - 7, x + 7, y + 7], fill="#64748b")
                tableros += 2
else:
    # Filas de la pared de azulejo a las ventanas, una detrás de otra a lo largo de la sala.
    # Por la fila de columnas pasa un pasillo a lo largo, que corta cada fila en dos tramos.
    tramos_r = [(LIBRE_PARED, COLUMNAS_A - PASILLO_COLUMNAS / 2), (COLUMNAS_A + PASILLO_COLUMNAS / 2, ANCHO - LIBRE_PARED)]
    filas = []
    sf = LIBRE_PUERTA_A + SILLA + MESA_FONDO / 2
    while sf + MESA_FONDO / 2 + SILLA <= LARGO - ZONA_ARBITRO + 1e-9:
        filas.append(sf); sf += PASO_FILAS
    for sf in filas:
        for a, b in tramos_r:
            n = int((b - a + 1e-9) // MESA_LARGO)
            inicio = a + ((b - a) - n * MESA_LARGO) / 2
            for i in range(n):
                r1 = inicio + i * MESA_LARGO
                mesa(sf - MESA_FONDO / 2, sf + MESA_FONDO / 2, r1 + 0.04, r1 + MESA_LARGO - 0.04)
                for t in (0.45, 1.35):
                    for lado in (-1, 1):
                        silla(sf + lado * (MESA_FONDO / 2 + 0.25), r1 + t)
                tableros += 2

# Las columnas.
for c in COLUMNAS_EN:
    caja(c - COLUMNA / 2, c + COLUMNA / 2, COLUMNAS_A - COLUMNA / 2, COLUMNAS_A + COLUMNA / 2, fill="#4b5563")

# La mesa del árbitro, junto a la puerta B.
caja(LARGO - 3.2, LARGO - 1.4, ANCHO / 2 - 1.5, ANCHO / 2 + 1.5, fill="#fde68a", outline="#92400e", width=4)
x, y = punto(LARGO - 2.3, ANCHO / 2)
texto((x, y), "Árbitro", fuente(28, True))

# Medidas y rótulos.
x, y = punto(LARGO / 2, ANCHO + 1.6); texto((x, y), "≈ %g m de largo (estimado)" % LARGO, fuente(40, True), "#b91c1c")
x, y = punto(LARGO / 2, ANCHO + 0.9); texto((x, y), "Ventanas con cortinas (fachada)", fuente(30), "#1e3a8a")
x, y = punto(LARGO / 2, -0.9); texto((x, y), "Pared de azulejo (tomacorrientes y cajas eléctricas) · hacia la pista bajo techo", fuente(30), "#374151")
xa, ya = punto(LARGO, 0); xb, yb = punto(LARGO, ANCHO)
d.line([xa + 300, ya, xb + 300, yb], fill="#b91c1c", width=4)
for yy, xx in ((ya, xa), (yb, xb)): d.line([xx + 280, yy, xx + 320, yy], fill="#b91c1c", width=4)
texto(((xa + xb) / 2 + 300 + 95, (ya + yb) / 2 + 120), "≈ %g m" % ANCHO, fuente(36, True), "#b91c1c")
texto(((xa + xb) / 2 + 300 + 95, (ya + yb) / 2 + 160), "de ancho", fuente(28), "#b91c1c")

d.text((70, 40), "Sala de audiovisuales (junto a la pista bajo techo) — DIBUJO ESTIMADO · filas " + ("de pared a ventanas" if VERTICAL else "a lo largo"), font=fuente(50, True), fill=TXT)
d.text((70, 112), "Medidas sacadas de fotos (baldosas de 60 cm): hay que confirmarlas contando baldosas en el sitio.", font=fuente(34), fill="#b91c1c")
d.text((70, 160), ("%d tableros = %d jugadores · %d filas de mesas · %.1f m² por tablero (área estimada ≈ %d m²)"
       % (tableros, tableros * 2, len(filas), LARGO * ANCHO / tableros, round(LARGO * ANCHO))).replace(".", ","), font=fuente(38, True), fill="#1e40af")

# Escala y leyenda.
ly = H - 150
d.line([70, ly, 70 + 5 * PX, ly], fill=TXT, width=6)
for k in range(6): d.line([70 + k * PX, ly - 12, 70 + k * PX, ly + 12], fill=TXT, width=3)
d.text((70, ly + 22), "5 m  (cada marca, 1 m)", font=fuente(28), fill=TXT)
lx = 560
for color, t in (("#cfe8fb", "Mesa de 1,8 m con 2 tableros"), ("#64748b", "Jugador (silla)"), ("#4b5563", "Columna"), ("#fde68a", "Árbitro")):
    d.rectangle([lx, ly - 18, lx + 40, ly + 18], fill=color, outline=TXT)
    d.text((lx + 52, ly - 16), t, font=fuente(30), fill=TXT)
    lx += 80 + d.textlength(t, font=fuente(30)) + 30
nota = ("Filas a %.1f m (≈0,8 m entre respaldos), un paso de %.1f m cada %d mesas, %.0f m libres junto a las paredes, pasillo de %.1f m a la mitad; las columnas quedan entre respaldos."
        % (PASO_FILAS, ESPACIO, MESAS_POR_GRUPO, LIBRE_PARED, PASILLO_CENTRAL)) if not VERTICAL else (
        "Filas de pared a ventanas cada %.1f m (≈0,8 m entre respaldos), %.0f m libres junto a las paredes y un pasillo de %.1f m a lo largo, por las columnas."
        % (PASO_FILAS, LIBRE_PARED, PASILLO_COLUMNAS))
d.text((560, ly + 34), nota.replace(".", ",").replace("respaldos,", "respaldos.").replace("columnas,", "columnas."), font=fuente(26), fill="#374151")

img.save(SALIDA, dpi=(300, 300))
print("tableros", tableros, "filas", len(filas), "mesas quitadas por columnas", choques, "->", SALIDA)
