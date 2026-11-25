# Pone en las lecciones los diagramas de la TEORÍA: los que el texto nombra
# fuera de una partida o un ejercicio («la estructura del diagrama siguiente:»,
# «la posición del diagrama corresponde a…»).
#
# armar.py solo guardaba los diagramas que caen dentro de una partida o un
# ejercicio (ahí la posición sale de las jugadas); los de la prosa se perdían
# al partir el texto en párrafos, y la lección hablaba de un diagrama que no
# estaba, para todos y no solo en Modo Adaptado. Se recuperaron del PDF el
# 24/11/2026: reconocer.py leyó cada imagen (cuál es, la columna «diag») y cada
# FEN se comparó a ojo con su imagen; la de p0452-456 la leyó mal el
# reconocedor (confianza 0,5) y se copió a mano de la imagen ampliada.
# Ninguna se inventa: las que vienen de una partida se comprueban con sus
# jugadas (las del propio texto de la lección, o las que llevan a ella desde el
# principio).
#
# Muchas son ESTRUCTURAS: el libro dibuja solo los peones (a veces con los
# reyes). Van tal cual el libro, y el pie lo dice; no son posiciones legales, y
# sesion.js ya explica por qué una así no se puede llevar al tablero de la
# clase (motivoPosicionInvalida). El turno de la FEN solo importa en las que
# son de partida.
#
# Es idempotente: quita los items «diagrama» que haya y los vuelve a poner.
#
#     python3 herramientas/mil-lecciones/diagramas_teoria.py <repo> [ext/reconocidos.json]
#
# Con el segundo argumento (lo que dejó reconocer.py en la carpeta de trabajo)
# comprueba además que cada FEN sea la que reconoció del libro.
import sys, os, json, chess

RAIZ = sys.argv[1]
DATOS = os.path.join(RAIZ, 'cursos/protegido/data/una-clase-al-dia')
RECONOCIDOS = json.load(open(sys.argv[2], encoding='utf-8')) if len(sys.argv) > 2 else None

# archivo, imagen del libro, FEN, después del párrafo que contiene «ancla»
# (o antes, con «antes»), pie; «jugadas»: SAN en inglés que tienen que ser
# legales desde la FEN; «desde_inicio»: jugadas desde la posición inicial que
# llevan exactamente a la FEN.
DIAGRAMAS = [
    dict(archivo='l284', diag='p1652-2028', fen='4k3/ppp2pp1/4p2p/8/3P4/8/PPP2PPP/4K3 w - - 0 1',
         ancla='como la del diagrama siguiente:', pie='La estructura de la partida modelo: las negras ya jugaron h7-h6.'),
    dict(archivo='l004', diag='p0024-21', fen='r2q1rk1/2p1bppp/4b3/1p1pP3/p2P4/7P/PPBB1PP1/R2QR1K1 w - - 0 17',
         ancla='aunque en una versión algo diferente:', pie='Martín – García Palermo, Benasque. Juegan las blancas.',
         jugadas=['Bh6', 'gxh6']),
    dict(archivo='l010', diag='p0051-47', fen='6k1/p1p2ppp/2pp4/8/3P4/8/PPP2PPP/2K5 w - - 0 1',
         ancla='aislado en la columna a:', pie='Ejemplo basado en una partida de Rubinstein. Juegan las blancas.',
         jugadas=['Kd2', 'Kf8', 'Kc3', 'Ke7', 'Kb4', 'Kd7', 'Ka5', 'Kc8', 'Ka6', 'Kb8']),
    dict(archivo='l010', diag='p0051-48', fen='8/ppp2ppp/2p5/8/3P4/8/PPP2PPP/8 w - - 0 1',
         ancla='las dos posiciones siguientes, aparentemente bastante similares:', pie='Primera posición: el peón blanco en d4.'),
    dict(archivo='l010', diag='p0051-49', fen='8/ppp2ppp/2p5/8/4P3/8/PPP2PPP/8 w - - 0 1',
         ancla='las dos posiciones siguientes, aparentemente bastante similares:', pie='Segunda posición: el peón blanco en e4.'),
    dict(archivo='l014', diag='p0067-64', fen='8/p4ppp/2p5/3p4/8/6P1/PP2PP1P/8 w - - 0 1',
         ancla='una estructura similar a la del diagrama:', pie='La pareja de peones aislados: c6 y d5.'),
    dict(archivo='l014', diag='p0067-65', fen='8/p4ppp/8/2pp4/8/6P1/PP2PP1P/8 w - - 0 1',
         ancla='y que estudiaremos en una clase posterior.', pie='Los peones colgantes: c5 y d5.'),
    dict(archivo='l035', diag='p0168-183', fen='8/p4ppp/1p2p3/8/3P4/8/PP3PPP/8 w - - 0 1',
         ancla='estructuras de peones similares a la siguiente:', pie='El peón central aislado en d4.'),
    dict(archivo='l116', diag='p0582-580', fen='8/p4ppp/1p2p3/8/2PP4/8/P4PPP/8 w - - 0 1',
         ancla='La estructura típica es la que refleja el siguiente diagrama:', pie='Los peones colgantes: c4 y d4.'),
    dict(archivo='l227', diag='p1280-1370', fen='8/p4ppp/1p2p3/8/3P4/2P5/P4PPP/8 w - - 0 1',
         ancla='estructura similar a la del diagrama siguiente:', pie='La pareja de peones aislados: c3 y d4.'),
    dict(archivo='l265', diag='p1535-1817', fen='8/pp3ppp/8/3p4/3P4/8/PP3PPP/8 w - - 0 1',
         ancla='similar a la del diagrama siguiente:', pie='Peones aislados y enfrentados: d4 contra d5.'),
    dict(archivo='l266', diag='p1541-1827', fen='8/pp4pp/4p3/3p4/8/6P1/PP2PP1P/8 w - - 0 1',
         ancla='como la del diagrama siguiente:', pie='El par de peones centrales aislados: d5 y e6.'),
    dict(archivo='l280', diag='p1630-1988', fen='6k1/ppp2p1p/4pp2/8/3P4/8/PPP2PPP/6K1 w - - 0 1',
         ancla='Es la que refleja el siguiente diagrama', pie='Peones doblados pero unidos: f6 y f7.'),
    dict(archivo='l033', diag='p0155-168', fen='8/pp2pp1p/3p2p1/8/2P1P3/8/PP3PPP/8 w - - 0 1',
         ancla='cuya configuración se presenta en el siguiente diagrama.', pie='La estructura Maroczy: peones blancos en c4 y e4.'),
    dict(archivo='l082', diag='p0397-399', fen='8/ppp2ppp/4p3/8/3P4/8/PPP2PPP/8 w - - 0 1',
         ancla='es la que se muestra en el siguiente diagrama:', pie='El pequeño centro: el peón blanco en d4 contra el negro en e6.'),
    dict(archivo='l083', diag='p0403-405', fen='8/ppp2ppp/4p3/8/3P4/8/PPP2PPP/8 w - - 0 1',
         ancla='donde las blancas se enrocan largo.', pie='El pequeño centro: el peón blanco en d4 contra el negro en e6.'),
    dict(archivo='l092', diag='p0452-456', fen='8/pp3ppp/8/3p4/3P4/8/PP3PPP/8 w - - 0 1', a_mano=True,
         ancla='es la que se muestra en el siguiente diagrama:', pie='El centro fijo: los peones bloqueados en d4 y d5.'),
    dict(archivo='l152', diag='p0788-760', fen='r2q1rk1/1b1nbppp/pp1ppn2/8/2PNP3/2N1BP2/PP1QB1PP/R2R2K1 b - - 1 12',
         ancla='10.Ae3 Cbd7 11.Dd2 a6 12.Tfd1', pie='La posición después de 12.Tfd1. Juegan las negras.',
         desde_inicio=['Nf3', 'Nf6', 'd4', 'c5', 'c4', 'cxd4', 'Nxd4', 'b6', 'Nc3', 'Bb7', 'f3', 'd6', 'e4', 'e6',
                       'Be2', 'Be7', 'O-O', 'O-O', 'Be3', 'Nbd7', 'Qd2', 'a6', 'Rfd1']),
    dict(archivo='l245', diag='p1409-1588', fen='8/pp3ppp/2p5/3p4/1P1P4/4P3/P4PPP/8 w - - 0 1',
         ancla='el esquema del diagrama siguiente:', pie='El ataque de minorías: peones blancos en b4, d4 y e3.'),
    dict(archivo='l023', diag='p0109-110', fen='6k1/pp3ppp/4p3/8/3PP3/8/P4PPP/6K1 w - - 0 1',
         ancla='típicamente una situación como la siguiente:', pie='El centro clásico: peones blancos en d4 y e4.'),
]

# Clase 14 (lección 155): la teoría que nombra los dos diagramas se le coló a
# «Qué verás en esta clase» (armar.py sigue en ese modo hasta el primer item
# que no es texto). Vuelve al cuerpo de la lección, antes de la primera
# partida, que es el «Veamos un ejemplo» con el que termina.
TEORIA_EN_QUE_VERAS = {'l014': 'Seguimos con el estudio de las estructuras de peones típicas.'}

def pie_de(dg):
    b = chess.Board(dg['fen'])
    otras = [p for p in b.piece_map().values() if p.piece_type not in (chess.PAWN, chess.KING)]
    # Una posición de partida (se comprueba con sus jugadas) es la posición
    # entera aunque solo tenga reyes y peones: no es una estructura.
    if otras or dg.get('jugadas') or dg.get('desde_inicio'): return dg['pie']
    reyes = any(p.piece_type == chess.KING for p in b.piece_map().values())
    return dg['pie'] + (' Solo los reyes y los peones, como en el libro.' if reyes else ' Solo los peones, como en el libro.')

def comprobar(dg):
    b = chess.Board(dg['fen'])
    if b.board_fen() != dg['fen'].split()[0]: raise SystemExit('%s: la FEN no se lee igual' % dg['diag'])
    if RECONOCIDOS is not None and not dg.get('a_mano'):
        r = RECONOCIDOS.get(dg['diag'], {}).get('tablero')
        if r != b.board_fen(): raise SystemExit('%s: el libro dice %s y la tabla %s' % (dg['diag'], r, b.board_fen()))
    for san in dg.get('jugadas', []):
        b.push_san(san)   # ValueError si no es legal: la posición no es la de la partida
    if 'desde_inicio' in dg:
        c = chess.Board()
        for san in dg['desde_inicio']: c.push_san(san)
        if c.fen() != dg['fen']: raise SystemExit('%s: las jugadas llevan a %s' % (dg['diag'], c.fen()))
    if not b.is_valid() and (dg.get('jugadas') or dg.get('desde_inicio')):
        raise SystemExit('%s: una posición de partida que no es legal' % dg['diag'])

def poner(items, dg):
    nuevo = {'tipo': 'diagrama', 'fen': dg['fen'], 'pie': pie_de(dg), 'libro': dg['diag']}
    donde = [i for i, it in enumerate(items) if it['tipo'] == 'texto' and dg['ancla'] in it['texto']]
    if len(donde) != 1: raise SystemExit('%s: el ancla «%s» está %d veces' % (dg['diag'], dg['ancla'], len(donde)))
    i = donde[0]; t = items[i]['texto']
    fin = t.index(dg['ancla']) + len(dg['ancla'])
    while fin < len(t) and t[fin] in ':.': fin += 1
    resto = t[fin:].strip()
    if resto:   # el párrafo sigue después del diagrama: se parte en dos
        items[i] = {'tipo': 'texto', 'texto': t[:fin].strip()}
        items.insert(i + 1, {'tipo': 'texto', 'texto': resto})
    j = i + 1
    while j < len(items) and items[j]['tipo'] == 'diagrama': j += 1   # dos seguidos van en orden
    items.insert(j, nuevo)

if __name__ == '__main__':
    for dg in DIAGRAMAS: comprobar(dg)
    por_archivo = {}
    for dg in DIAGRAMAS: por_archivo.setdefault(dg['archivo'], []).append(dg)
    for archivo in sorted(set(por_archivo) | set(TEORIA_EN_QUE_VERAS)):
        ruta = os.path.join(DATOS, archivo + '.json')
        d = json.load(open(ruta, encoding='utf-8'))
        L = d['leccion']
        L['items'] = [it for it in L['items'] if it['tipo'] != 'diagrama']
        if archivo in TEORIA_EN_QUE_VERAS and TEORIA_EN_QUE_VERAS[archivo] in L['que_veras']:
            k = L['que_veras'].index(TEORIA_EN_QUE_VERAS[archivo])
            primera = next(i for i, it in enumerate(L['items']) if it['tipo'] != 'texto')
            L['items'][primera:primera] = [{'tipo': 'texto', 'texto': t} for t in L['que_veras'][k:]]
            L['que_veras'] = L['que_veras'][:k]
        for dg in por_archivo.get(archivo, []): poner(L['items'], dg)
        s = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
        open(ruta, 'w', encoding='utf-8', newline='\n').write(s)
    print(len(DIAGRAMAS), 'diagramas en', len(por_archivo), 'lecciones')

# rev bfb5bbb0d2d82f9f
