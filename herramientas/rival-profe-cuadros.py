#!/usr/bin/env python3
"""Los cuadros para animar la cara del profe rival: ojos cerrados (parpadeo) y
boca abierta (habla), sacados de los dibujos originales de cada cara.

Lee herramientas/avatar-profe-<profe>/originales/<cara>.png (oscar, pame,
karina y sebas) y escribe .../cuadros/<cara>-ojos.png y <cara>-boca.png, del
mismo tamaño que el original y cambiando SOLO los ojos o la boca (si algo se
corre, la cara salta al alternar). Esos PNG no van a git (pesan 32 MB y salen
iguales cada vez): los corre herramientas/rival-profe-medios.py antes de
convertirlos a webp, así que basta con

    py -3 herramientas/rival-profe-medios.py
    node herramientas/sello-estampar.js

Cada cara tiene el centro aproximado de cada ojo y de la boca, medido a mano
sobre el original (en píxeles del original); el programa ajusta el ojo a lo
que encuentra alrededor (blanco del ojo, iris y pestañas). Las caras que ya
tienen los ojos cerrados (risa) o la boca abierta (wow, risa, qué jugadón…) no
llevan ese cuadro; en las que ya guiñan un ojo, solo se cierra el otro. Si un
dibujo nuevo reemplaza un original, hay que volver a medir su cara.

Las profes no se cierran igual que Oscar (cerrar_ojos_ajustado): con pestañas
largas (Pame) o anteojos (Karina), lo oscuro alrededor del ojo se une al pelo
o al marco y la caja del ojo crecía hasta taparlos. Ahí la caja sale del BLANCO
del ojo más el iris que lo toca, la piel del anillo de alrededor, y lo oscuro y
grueso que queda fuera de la abertura (el marco, la ceja) vuelve encima.

Ver «El profe Oscar como rival» en docs/decisiones/juegos-y-torneos.md.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
# herramientas/avatar-profe-<profe>/originales → .../cuadros
CARPETA = RAIZ / "herramientas"

# ojos: [(x, y) de cada ojo que se puede cerrar]; boca: (x, y, tipo, ancho)
# tipo "labios" = boca cerrada (se abre un óvalo entre los labios);
# tipo "dientes" = sonrisa con dientes (baja la mandíbula debajo de los dientes).
CARAS = {
    "oscar": {
        "mmm":             dict(ojos=[(207, 447), (436, 417)], boca=(340, 610, "labios", 170)),
        "pobrecillo":      dict(ojos=[(196, 451), (407, 418)], boca=(319, 610, "labios", 165)),
        "esa-vara":        dict(ojos=[(408, 462), (616, 413)], boca=(586, 598, "dientes", 110)),
        "burlon":          dict(ojos=[(191, 481), (401, 427)], boca=(331, 611, "labios", 165)),
        "brazos-cruzados": dict(ojos=[(221, 407), (427, 407)], boca=(326, 578, "dientes", 124)),
        "wow":             dict(ojos=[(268, 447), (495, 453)]),
        "atencion":        dict(ojos=[(381, 414), (588, 414)]),
        "vagabundo":       dict(ojos=[(232, 403), (440, 372)], boca=(346, 560, "labios", 168)),
        "idea":            dict(ojos=[(202, 452), (412, 421)], boca=(337, 600, "labios", 148)),
        "esa-no-es":       dict(ojos=[(334, 467), (574, 441)], boca=(480, 634, "dientes", 160)),
        "casi":            dict(ojos=[(297, 454), (505, 422)], boca=(441, 624, "labios", 115)),
        "bien-hecho":      dict(ojos=[(195, 232), (309, 232)], boca=(253, 332, "dientes", 70)),
        "tu-puedes":       dict(ojos=[(400, 411), (606, 411)], boca=(500, 582, "dientes", 136)),
        "tiempo":          dict(ojos=[(273, 474), (486, 462)]),
        "te-toca":         dict(ojos=[(300, 434), (501, 422)], boca=(410, 600, "dientes", 140)),
        "que-jugadon":     dict(ojos=[(559, 427), (768, 427)]),
        "muy-bien":        dict(ojos=[(549, 447)], separacion=205, boca=(440, 630, "dientes", 205)),
        "hola":            dict(ojos=[(553, 409), (761, 409)], boca=(652, 584, "dientes", 136)),
        "felicidades":     dict(ojos=[(315, 405), (521, 405)], boca=(418, 574, "dientes", 124)),
        "excelente":       dict(ojos=[(525, 457), (757, 457)], boca=(638, 627, "dientes", 164)),
        "dormidos":        dict(ojos=[(448, 441), (668, 441)]),
        "campeones":       dict(ojos=[(340, 245), (468, 245)], boca=(394, 344, "dientes", 90)),
    },
    "pame": {
        "mmm":             dict(ojos=[(175, 268), (317, 233)], boca=(255, 356, "labios", 105)),
        "pobrecillo":      dict(ojos=[(183, 298), (318, 256)], boca=(278, 383, "labios", 100)),
        "esa-vara":        dict(ojos=[(312, 306), (442, 256)], boca=(407, 396, "labios", 96)),
        "burlon":          dict(ojos=[(180, 306), (325, 276)], boca=(280, 421, "dientes", 115)),
        "brazos-cruzados": dict(ojos=[(293, 251)], separacion=150, boca=(235, 376, "dientes", 120)),
        "wow":             dict(ojos=[(161, 266), (306, 246)]),
        "atencion":        dict(ojos=[(215, 286), (365, 266)], boca=(310, 396, "labios", 110)),
        "vagabundo":       dict(ojos=[(165, 292), (324, 256)], boca=(259, 386, "labios", 110)),
        "idea":            dict(ojos=[(235, 435), (365, 405)]),
        "esa-no-es":       dict(ojos=[(257, 306), (402, 256)], boca=(362, 386, "labios", 100)),
        "casi":            dict(ojos=[(426, 286)], separacion=150, boca=(376, 426, "dientes", 160)),
        "bien-hecho":      dict(ojos=[(214, 266), (349, 241)], boca=(299, 361, "dientes", 130)),
        "tu-puedes":       dict(ojos=[(371, 261)], separacion=150, boca=(311, 396, "dientes", 160)),
        "tiempo":          dict(ojos=[(290, 316), (420, 286)]),
        "te-toca":         dict(ojos=[(331, 261)], separacion=150, boca=(281, 386, "dientes", 150)),
        "que-jugadon":     dict(ojos=[(469, 288)], separacion=150, boca=(419, 408, "dientes", 140)),
        "muy-bien":        dict(ojos=[(402, 286)], separacion=150, boca=(347, 426, "dientes", 160)),
        "hola":            dict(ojos=[(459, 261)], separacion=150, boca=(404, 391, "dientes", 150)),
        "felicidades":     dict(ojos=[(405, 276)], separacion=150, boca=(355, 411, "dientes", 155)),
        "excelente":       dict(ojos=[(438, 282)], separacion=150),
        "campeones":       dict(ojos=[(524, 313)], separacion=150, boca=(474, 428, "dientes", 130)),
        "no-puede-ser":    dict(ojos=[(266, 311), (406, 271)], boca=(361, 401, "labios", 100)),
    },
    "karina": {
        "mmm":             dict(ojos=[(120, 205), (215, 171)], boca=(180, 276, "labios", 75)),
        "pobrecillo":      dict(ojos=[(154, 214), (259, 171)], boca=(226, 266, "labios", 75)),
        "esa-vara":        dict(ojos=[(258, 230), (362, 192)], boca=(329, 290, "labios", 75)),
        "burlon":          dict(ojos=[(242, 176)], separacion=110, boca=(202, 276, "dientes", 85)),
        "brazos-cruzados": dict(ojos=[(240, 191)], separacion=110, boca=(200, 278, "dientes", 85)),
        "wow":             dict(ojos=[(148, 203), (241, 184)]),
        "atencion":        dict(ojos=[(186, 206), (291, 186)], boca=(253, 278, "labios", 70)),
        "vagabundo":       dict(ojos=[(111, 208), (222, 181)], boca=(197, 264, "labios", 75)),
        "idea":            dict(ojos=[(311, 306)], separacion=110, boca=(281, 391, "dientes", 85)),
        "esa-no-es":       dict(ojos=[(167, 214), (287, 176)], boca=(252, 266, "labios", 70)),
        "casi":            dict(ojos=[(298, 186)], separacion=110, boca=(258, 274, "labios", 70)),
        "bien-hecho":      dict(ojos=[(286, 181)], separacion=110, boca=(251, 278, "dientes", 85)),
        "tu-puedes":       dict(ojos=[(309, 181)], separacion=110, boca=(269, 278, "dientes", 85)),
        "tiempo":          dict(ojos=[(249, 241), (344, 206)]),
        "te-toca":         dict(ojos=[(263, 186)], separacion=110, boca=(223, 278, "dientes", 85)),
        "que-jugadon":     dict(ojos=[(344, 285), (444, 265)]),
        "muy-bien":        dict(ojos=[(280, 190)], separacion=110, boca=(242, 281, "dientes", 85)),
        "hola":            dict(ojos=[(392, 176)], separacion=110, boca=(352, 276, "dientes", 85)),
        "felicidades":     dict(ojos=[(293, 181)], separacion=110, boca=(258, 278, "dientes", 85)),
        "excelente":       dict(ojos=[(427, 275)], separacion=110),
        "campeones":       dict(ojos=[(279, 416)], separacion=110),
        "no-puede-ser":    dict(ojos=[(241, 216), (351, 176)]),
    },
    # El profe Sebas: sus dibujos son más chicos (unos 105 px entre los ojos,
    # contra 210 del profe Oscar) y lleva lentes: el marco de arriba vuelve con
    # la ceja, que es lo oscuro que viene de encima del ojo. Casi todas sus
    # sonrisas son de labios cerrados; «atencion» sí lleva boca (la tiene cerrada).
    "sebas": {
        "mmm":             dict(ojos=[(170, 196), (272, 219)], boca=(202, 309, "labios", 80)),
        "pobrecillo":      dict(ojos=[(185, 248), (295, 233)], boca=(252, 354, "labios", 87)),
        "esa-vara":        dict(ojos=[(288, 212), (383, 197)], boca=(348, 295, "labios", 80)),
        "burlon":          dict(ojos=[(200, 224), (312, 234)], boca=(242, 324, "labios", 90)),
        "brazos-cruzados": dict(ojos=[(186, 220), (288, 220)], boca=(236, 317, "labios", 100)),
        "wow":             dict(ojos=[(205, 240), (320, 240)]),
        "atencion":        dict(ojos=[(230, 231), (337, 231)], boca=(282, 339, "labios", 70)),
        "vagabundo":       dict(ojos=[(181, 215), (293, 205)], boca=(248, 312, "labios", 100)),
        "idea":            dict(ojos=[(256, 388), (356, 391)], boca=(304, 492, "dientes", 70)),
        "esa-no-es":       dict(ojos=[(213, 232), (321, 231)], boca=(266, 336, "labios", 78)),
        "casi":            dict(ojos=[(249, 242)], separacion=115, boca=(312, 343, "labios", 100)),
        "bien-hecho":      dict(ojos=[(280, 222), (385, 222)], boca=(331, 320, "labios", 75)),
        "tu-puedes":       dict(ojos=[(208, 225), (309, 225)], boca=(259, 325, "labios", 90)),
        # «tiempo» no parpadea: mira hacia abajo, con los lentes de lado, y el
        # parche del ojo derecho se salía del lente.
        "te-toca":         dict(ojos=[(186, 232), (296, 231)], boca=(241, 334, "labios", 100)),
        "que-jugadon":     dict(ojos=[(506, 258), (596, 258)]),
        "muy-bien":        dict(ojos=[(249, 243)], separacion=122, boca=(304, 347, "labios", 110)),
        "hola":            dict(ojos=[(361, 238), (471, 243)], boca=(411, 346, "dientes", 80)),
        "felicidades":     dict(ojos=[(291, 205), (391, 205)], boca=(330, 295, "labios", 85)),
        "excelente":       dict(ojos=[(520, 373), (633, 358)]),
        "campeones":       dict(ojos=[(175, 450), (255, 450)]),
    },
}

PESTANA = (45, 28, 22, 255)
INTERIOR = (78, 22, 24, 255)
LENGUA = (196, 92, 96, 255)
DIENTE = (250, 248, 244, 255)


def es_piel(p):
    r, g, b, a = p
    return a > 200 and r > 170 and r - b > 60 and 110 < g < 225 and r >= g


def mediana_piel(a, x0, y0, x1, y1):
    zona = a[max(0, y0):y1, max(0, x0):x1].reshape(-1, 4)
    piel = [p for p in zona if es_piel(p)]
    if not piel:
        return (225, 160, 110, 255)
    return tuple(int(v) for v in np.median(np.array(piel), axis=0))


def caja_del_ojo(a, cx, cy, d):
    """El rectángulo del ojo abierto: lo que no es piel alrededor del centro."""
    rx, ry = int(d * 0.36), int(d * 0.17)
    y0, y1, x0, x1 = cy - ry, cy + ry, cx - rx, cx + rx
    zona = a[y0:y1, x0:x1].astype(int)
    r, g, b, al = zona[..., 0], zona[..., 1], zona[..., 2], zona[..., 3]
    blanco = (np.minimum(np.minimum(r, g), b) > 170) & ((np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)) < 50)
    oscuro = (r + g + b) < 330
    ojo = (blanco | oscuro) & (al > 200)
    # solo la mancha que toca el centro: así la ceja o la barba que asoman en
    # la ventana no agrandan el ojo
    h, w = ojo.shape
    semillas = [(y, x) for y in range(ry - 6, ry + 7) for x in range(rx - 6, rx + 7) if ojo[y, x]]
    if not semillas:
        return cx - rx * 0.7, cy - ry * 0.6, cx + rx * 0.7, cy + ry * 0.6
    visto = np.zeros_like(ojo); pila = list(semillas)
    for y, x in semillas:
        visto[y, x] = True
    while pila:
        y, x = pila.pop()
        for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= yy < h and 0 <= xx < w and ojo[yy, xx] and not visto[yy, xx]:
                visto[yy, xx] = True; pila.append((yy, xx))
    ys, xs = np.nonzero(visto)
    return x0 + xs.min(), y0 + ys.min(), x0 + xs.max(), y0 + ys.max()


def mascara_suave(tam, dibujar, radio):
    m = Image.new("L", tam, 0)
    dibujar(ImageDraw.Draw(m))
    return m.filter(ImageFilter.GaussianBlur(radio))


def cerrar_ojos(im, ojos, d):
    out = im.copy()
    a = np.asarray(im)
    for cx, cy in ojos:
        x0, y0, x1, y1 = caja_del_ojo(a, cx, cy, d)
        w, h = x1 - x0, y1 - y0
        px = w * 0.16
        # más arriba que abajo: el párpado de arriba lleva la raya gruesa
        ex0, ey0, ex1, ey1 = x0 - px, y0 - h * 0.30, x1 + px, y1 + h * 0.18
        # el párpado: piel de debajo del ojo (la de arriba tiene la ceja)
        piel = mediana_piel(a, int(x0), int(y1 + h * 0.3), int(x1), int(y1 + h * 0.9))
        capa = Image.new("RGBA", im.size, piel)
        m = mascara_suave(im.size, lambda dr: dr.ellipse([ex0, ey0, ex1, ey1], fill=255), max(1.5, d * 0.012))
        out.paste(capa, (0, 0), m)
        # la ceja, si quedaba cerca, vuelve tal cual: lo muy oscuro por encima del ojo
        # (solo lo que viene desde arriba del parche: la raya del pliegue del
        # párpado, que queda adentro, no vuelve)
        wy0, wy1 = max(0, int(ey0 - h)), int(y0 - h * 0.08)
        wx0, wx1 = max(0, int(ex0) - 2), int(ex1) + 3
        osc = a[wy0:wy1, wx0:wx1, :3].astype(int).sum(axis=2) < 200
        visto = np.zeros_like(osc)
        borde = max(0, int(ey0) - 2 - wy0)
        pila = [(y, x) for y in range(min(borde, osc.shape[0])) for x in range(osc.shape[1]) if osc[y, x]]
        for y, x in pila:
            visto[y, x] = True
        while pila:
            y, x = pila.pop()
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < osc.shape[0] and 0 <= xx < osc.shape[1] and osc[yy, xx] and not visto[yy, xx]:
                    visto[yy, xx] = True; pila.append((yy, xx))
        oscuro = np.zeros(a.shape[:2], bool)
        oscuro[wy0:wy1, wx0:wx1] = visto
        ceja = Image.fromarray((oscuro * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1))
        out.paste(im, (0, 0), ceja)
        # la línea de las pestañas: un arco hacia abajo, del borde de afuera al de adentro
        dr = ImageDraw.Draw(out)
        grosor = max(3, int(d * 0.035))
        ym = y0 + h * 0.55
        caida = h * 0.35
        dr.arc([x0 - px * 0.3, ym - caida, x1 + px * 0.3, ym + caida], start=15, end=165, fill=PESTANA, width=grosor)
    return out


def caja_por_el_blanco(a, cx, cy, d):
    """El ojo abierto medido por su BLANCO, no por lo oscuro: con pestañas
    largas o con anteojos, lo oscuro se une al marco o al pelo y la caja se
    agranda. El alto sale del ancho (un ojo abierto mide ~la mitad de alto)."""
    rx, ry = int(d * 0.38), int(d * 0.20)
    y0, x0 = cy - ry, cx - rx
    zona = a[y0:cy + ry, x0:cx + rx].astype(int)
    r, g, b, al = zona[..., 0], zona[..., 1], zona[..., 2], zona[..., 3]
    mn = np.minimum(np.minimum(r, g), b); mx = np.maximum(np.maximum(r, g), b)
    blanco = (mn > 185) & (mx - mn < 45) & (al > 200)
    # el iris (café oscuro, no negro: el marco y las pestañas son grises)
    # cuenta también: si mira de lado, el iris está en la esquina del ojo
    iris = (r + g + b < 330) & (r - b > 22) & (al > 200)
    ys, xs = np.nonzero(blanco)
    if len(xs) >= 30:
        # solo el iris que TOCA el blanco (conectado con él): el pelo, la ceja
        # y las sombras también son café, pero no tocan el blanco del ojo
        # y crece desde el CENTRO: un brillo o el fondo blanco junto al pelo
        # también son blancos, pero no están pegados al ojo
        m = blanco | iris
        hh, ww = m.shape
        s = max(3, int(d * 0.12))
        visto = np.zeros_like(m)
        visto[ry - s:ry + s, rx - s:rx + s] = m[ry - s:ry + s, rx - s:rx + s]
        pila = list(zip(*np.nonzero(visto)))
        while pila:
            y, x = pila.pop()
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < hh and 0 <= xx < ww and m[yy, xx] and not visto[yy, xx]:
                    visto[yy, xx] = True; pila.append((yy, xx))
        ys, xs = np.nonzero(visto)
        if len(xs):
            # la pupila y el borde del iris parten el blanco en dos: el blanco
            # del otro lado, a la misma altura y cerca, también es del ojo
            wb = xs.max() - xs.min() + 1
            franja = np.zeros_like(m)
            franja[max(0, ys.min() - 3):ys.max() + 4, max(0, int(xs.min() - wb * 0.7)):int(xs.max() + wb * 0.7) + 1] = True
            ys, xs = np.nonzero(visto | (blanco & franja))
    if len(xs) < 30:
        return cx - rx * 0.7, cy - ry * 0.6, cx + rx * 0.7, cy + ry * 0.6
    bx0, bx1 = np.percentile(xs, [1, 99]) + x0
    by0, by1 = np.percentile(ys, [1, 99]) + y0
    w = bx1 - bx0; h = max(by1 - by0, w * 0.5); ym = (by0 + by1) / 2
    return bx0, ym - h / 2, bx1, ym + h / 2


def piel_alrededor(a, ex0, ey0, ex1, ey1):
    """La mediana de la piel en un anillo alrededor del ojo (la de abajo sola
    sale más clara: ahí está el brillo de la mejilla)."""
    cx, cy, rx, ry = (ex0 + ex1) / 2, (ey0 + ey1) / 2, (ex1 - ex0) / 2, (ey1 - ey0) / 2
    X0, X1, Y0, Y1 = int(cx - rx * 1.7), int(cx + rx * 1.7), int(cy - ry * 1.9), int(cy + ry * 1.9)
    zona = a[max(0, Y0):Y1, max(0, X0):X1].astype(int)
    yy, xx = np.mgrid[max(0, Y0):Y1, max(0, X0):X1]
    k = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
    anillo = zona[(k > 1.4) & (k < 3.2)]
    piel = [px for px in anillo if es_piel(px)]
    if len(piel) < 20:
        return mediana_piel(a, int(ex0), int(ey1), int(ex1), int(ey1 + (ey1 - ey0)))
    return tuple(int(v) for v in np.median(np.array(piel), axis=0))


def cerrar_ojos_ajustado(im, ojos, d):
    """Como cerrar_ojos, para las caras con pestañas largas o anteojos (las
    profes): la caja sale del blanco del ojo, la piel del anillo de alrededor,
    y lo OSCURO Y GRUESO (el marco de los anteojos, la ceja) vuelve encima tal
    cual: las pestañas y la raya del párpado son finas y no vuelven."""
    out = im.copy()
    a = np.asarray(im)
    oscuro = Image.fromarray(((a[..., :3].astype(int).sum(axis=2) < 230) & (a[..., 3] > 200)).astype(np.uint8) * 255)
    g = max(3, int(d * 0.035)) | 1          # grosor mínimo de lo que vuelve
    grueso = oscuro.filter(ImageFilter.MinFilter(g)).filter(ImageFilter.MaxFilter(g))
    # lo de adentro del ojo (iris, pupila, la raya de arriba) no vuelve
    adentro = Image.new("L", im.size, 0); da = ImageDraw.Draw(adentro)
    for cx, cy in ojos:
        x0, y0, x1, y1 = caja_por_el_blanco(a, cx, cy, d)
        w, h = x1 - x0, y1 - y0
        px = w * 0.22
        ex0, ey0, ex1, ey1 = x0 - px, y0 - h * 0.34, x1 + px, y1 + h * 0.24
        piel = piel_alrededor(a, ex0, ey0, ex1, ey1)
        da.ellipse([x0, y0 - h * 0.12, x1, y1 + h * 0.05], fill=255)
        m = mascara_suave(im.size, lambda dr: dr.ellipse([ex0, ey0, ex1, ey1], fill=255), max(1.5, d * 0.012))
        out.paste(Image.new("RGBA", im.size, piel), (0, 0), m)
        dr = ImageDraw.Draw(out)
        grosor = max(3, int(d * 0.03))
        ym = y0 + h * 0.58
        caida = h * 0.32
        dr.arc([x0 - px * 0.2, ym - caida, x1 + px * 0.2, ym + caida], start=12, end=168, fill=PESTANA, width=grosor)
    vuelve = Image.fromarray(np.where(np.asarray(adentro) > 0, 0, np.asarray(grueso)).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
    out.paste(im, (0, 0), vuelve)
    return out


def abrir_boca(im, cx, cy, tipo, ancho):
    out = im.copy()
    a = np.asarray(im).astype(int)
    if tipo == "labios":
        w, h = ancho * 0.55, ancho * 0.32
        caja = [cx - w / 2, cy - h * 0.40, cx + w / 2, cy + h * 0.60]
        m = mascara_suave(im.size, lambda dr: dr.ellipse(caja, fill=255), max(1.5, ancho * 0.02))
        out.paste(Image.new("RGBA", im.size, INTERIOR), (0, 0), m)
        dr = ImageDraw.Draw(out)
        # dientes de arriba y lengua
        dr.chord([caja[0] + w * 0.12, caja[1] - h * 0.05, caja[2] - w * 0.12, caja[1] + h * 0.45], 180, 360, fill=DIENTE)
        dr.chord([caja[0] + w * 0.18, cy + h * 0.15, caja[2] - w * 0.18, caja[3] + h * 0.25], 180, 360, fill=LENGUA)
        m2 = mascara_suave(im.size, lambda dr: dr.ellipse(caja, fill=255), 1)
        fondo = im.copy(); fondo.paste(out, (0, 0), m2)
        return fondo
    # dientes: se busca el blanco de los dientes cerca del centro
    rx, ry = int(ancho * 0.7), int(ancho * 0.35)
    zona = a[cy - ry:cy + ry, cx - rx:cx + rx]
    r, g, b = zona[..., 0], zona[..., 1], zona[..., 2]
    blanco = (np.minimum(np.minimum(r, g), b) > 175) & ((np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)) < 50)
    ys, xs = np.nonzero(blanco)
    if len(xs) < 20:
        sys.exit(f"no encontré los dientes cerca de ({cx}, {cy})")
    tx0, tx1 = np.percentile(xs, [2, 98]) + cx - rx
    ty0, ty1 = np.percentile(ys, [2, 98]) + cy - ry
    tw, th = tx1 - tx0, max(ty1 - ty0, ancho * 0.08)
    # la mandíbula baja: un óvalo oscuro que arranca a media altura de los dientes
    caja = [tx0 + tw * 0.06, ty0 + th * 0.5, tx1 - tw * 0.06, ty1 + th * 1.5]
    m = mascara_suave(im.size, lambda dr: dr.ellipse(caja, fill=255), max(1.5, ancho * 0.02))
    out.paste(Image.new("RGBA", im.size, INTERIOR), (0, 0), m)
    dr = ImageDraw.Draw(out)
    dr.chord([caja[0] + tw * 0.15, ty1 + th * 0.4, caja[2] - tw * 0.15, caja[3] + th * 0.6], 180, 360, fill=LENGUA)
    # los dientes de arriba vuelven encima, tal cual estaban
    dientes = Image.new("L", im.size, 0)
    dm = np.zeros((im.size[1], im.size[0]), np.uint8)
    dm[cy - ry:cy + ry, cx - rx:cx + rx][blanco] = 255
    dientes = Image.fromarray(dm).filter(ImageFilter.MaxFilter(3))
    out.paste(im, (0, 0), dientes)
    return out


def main():
    for profe, caras in CARAS.items():
        hacer(profe, caras)


def hacer(profe, caras):
    ORIGEN = CARPETA / f"avatar-profe-{profe}" / "originales"
    DESTINO = CARPETA / f"avatar-profe-{profe}" / "cuadros"
    DESTINO.mkdir(parents=True, exist_ok=True)
    hechos = 0
    for cara, datos in caras.items():
        im = Image.open(ORIGEN / f"{cara}.png").convert("RGBA")
        ojos = datos.get("ojos", [])
        d = abs(ojos[1][0] - ojos[0][0]) if len(ojos) == 2 else datos.get("separacion", 210)
        if ojos:
            # El profe Sebas va con el de siempre: con lentes, es el que repone el
            # marco de arriba (lo oscuro que viene de encima del ojo).
            (cerrar_ojos if profe in ("oscar", "sebas") else cerrar_ojos_ajustado)(im, ojos, d).save(DESTINO / f"{cara}-ojos.png", optimize=True)
            hechos += 1
        if "boca" in datos:
            abrir_boca(im, *datos["boca"]).save(DESTINO / f"{cara}-boca.png", optimize=True)
            hechos += 1
    print(f"{hechos} cuadros en {DESTINO.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()

# rev bfb5bbb0d2d82f9f
