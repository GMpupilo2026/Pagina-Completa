"""Los íconos de «Celular Metropolitano», la app que instalan los celulares de
la organización del Metropolitano 2026 (manifest-metropolitano-celular.json):

    img/metropolitano-celular/icon-192.png, icon-512.png,
    icon-512-maskable.png y apple-touch-icon.png

y los de «Portón Metro» (manifest-metropolitano-porton.json), en
img/metropolitano-porton/.

Es el caballo de la marca de agua de Ajedrez Integral (img/marca-agua-ajedrez-
integral.png, la de herramientas/lib/marca-agua.js: sin el nombre de Oscar) en
dorado sobre el petróleo del sitio, los mismos colores de los fondos de
pantalla de los celulares. Sin las letras de «AJEDREZ INTEGRAL»: a 48 píxeles
no se leen. El «maskable» deja el dibujo dentro de la zona segura (el 80 % del
medio), porque Android lo recorta en círculo o en gota.

No se editan a mano: se vuelven a generar con este script.

Uso:  python3 herramientas/metropolitano-celular-iconos.py
"""
import os
from PIL import Image

PETROLEO = (7, 33, 40)       # brand-900 del tema Clásico (#072128)
ORO = (232, 196, 120)        # el dorado de los fondos de pantalla
CARPETA = "img/metropolitano-celular"
CORTE_DIBUJO = 470           # en la marca de agua, el caballo termina antes de esta fila (luego van las letras)


CARPETA_PORTON = "img/metropolitano-porton"
VERDE = (22, 101, 52)        # el «sí tiene acceso» (green-800)


def dibujo():
    ma = Image.open("img/marca-agua-ajedrez-integral.png").convert("RGBA")
    ma = ma.crop((0, 0, ma.width, CORTE_DIBUJO))
    ma = ma.crop(ma.getbbox())
    pintado = Image.new("RGBA", ma.size, ORO + (255,))
    pintado.putalpha(ma.split()[3])
    return pintado


def icono(lado, ocupa, color=PETROLEO):
    """El dibujo centrado, ocupando `ocupa` del ancho."""
    fondo = Image.new("RGBA", (lado, lado), color + (255,))
    d = dibujo()
    ancho = round(lado * ocupa)
    alto = round(d.height * ancho / d.width)
    d = d.resize((ancho, alto), Image.LANCZOS)
    fondo.alpha_composite(d, ((lado - ancho) // 2, (lado - alto) // 2))
    return fondo.convert("RGB")


def main():
    # El del portón, el mismo caballo sobre el verde: los dos íconos se distinguen de un vistazo.
    for carpeta, color in ((CARPETA, PETROLEO), (CARPETA_PORTON, VERDE)):
        os.makedirs(carpeta, exist_ok=True)
        icono(192, 0.86, color).save(os.path.join(carpeta, "icon-192.png"), optimize=True)
        icono(512, 0.86, color).save(os.path.join(carpeta, "icon-512.png"), optimize=True)
        icono(512, 0.66, color).save(os.path.join(carpeta, "icon-512-maskable.png"), optimize=True)
        icono(180, 0.80, color).save(os.path.join(carpeta, "apple-touch-icon.png"), optimize=True)
        print("Íconos en", carpeta)


if __name__ == "__main__":
    main()

# rev bfb5bbb0d2d82f9f
