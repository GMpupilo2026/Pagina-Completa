#!/usr/bin/env node
/* «Desequilibrios de material»: 15 posiciones nuevas para la clase del profe
   Oscar (cuenta «Profe Oscar»), en dos formas que salen de esta misma lista:

   - un PLAN DE CLASE (planes.html → la clase en vivo): un renglón por
     posición, con la pregunta y la solución en la chuleta, que solo ve él;
   - un CUESTIONARIO (cuestionarios.html → la clase en vivo, estilo Kahoot, o
     como tarea), con cuatro opciones por posición.

   El plan lleva además cinco posiciones PARA JUGAR ENTRE ALUMNOS (abajo,
   `PARA_JUGAR`), que no van al cuestionario.

   Ver «Los 15 ejercicios de desequilibrio de material del profe Oscar» en
   docs/decisiones/clase-en-vivo.md.

   Ninguna posición se inventa y ninguna estaba ya en el sitio: salen de la
   base abierta de ejercicios de Lichess (licencia CC0; tabla «Ejercicios
   Lichess» de Supabase), elegidas por su material desigual. Cada una trae en
   `lichess` la fila tal cual (la FEN de antes de la jugada del rival y las
   jugadas), y el verificador comprueba que la posición sea la que queda tras
   la primera jugada y que la correcta sea la de la solución. Stockfish 16 la
   aceptó solo si la correcta es la mejor jugada y la ÚNICA buena (la segunda
   no pasa de +1,5), y evaluó a profundidad 20 cada distractor (queda en
   `motor`).

   Cada pregunta se escribe con la CORRECTA PRIMERO, en notación inglesa
   (como la entiende chess.js); el script la pasa al español, reparte la
   correcta entre A, B, C y D (con un hash fijo: armar dos veces da lo mismo) y
   escribe herramientas/cuestionarios/desequilibrios.sql (no se commitea), que
   reemplaza el plan y el cuestionario de Oscar con estos títulos y no toca
   nada más. OJO: volver a sembrarlo pisa lo que Oscar les haya cambiado.

       node herramientas/desequilibrios-clase.js
       node herramientas/verificar-desequilibrios-clase.js
*/

const fs = require("fs");
const path = require("path");
const { Chess } = require("chess.js");

const PROFE_OSCAR = "30761e7a-cb28-49f2-ba55-4b89de9e41d3";
const TITULO = "Desequilibrios de material: 15 ejercicios";
const TITULO_PLAN = "Desequilibrios de material: 15 posiciones";
const NIVEL = "avanzado";

// motor: lo que dijo Stockfish 16 a profundidad 20 de cada opción, desde el
// bando que juega (en peones; «mate en N» a favor, «recibe mate» en contra).
const EJERCICIOS = [
  {
    lichess: { id: "UKEA4", rating: 1327, fen: "4r3/8/p2p2pk/2rP4/2PQ4/8/P7/1K6 b - - 0 29", jugadas: "g6g5 d4f6 h6h5 f6f7 h5h4 f7e8" },
    tema: "Dama contra dos torres sueltas",
    texto: "Dama contra dos torres. Las torres negras no se defienden entre sí. Juegan las blancas: ¿qué jugada gana una torre?",
    correcta: "Qf6+", otras: ["Qh8+", "Qg7+", "Qh4+"], tiempo: 60,
    motor: "Df6+ +4.81 · Dh8+ recibe mate en 14 · Dg7+ recibe mate en 11 · Dh4+ recibe mate en 11",
    explicacion: "Df6+! y Df7+ acercan la dama con jaque a la torre de e8, que nadie defiende. Frente a la dama, dos torres separadas son dos blancos.",
  },
  {
    lichess: { id: "Y1sQq", rating: 1817, fen: "8/p6p/1p6/3R2R1/5q1P/4k2K/8/8 b - - 1 44", jugadas: "a7a5 g5e5 e3f3 e5f5 f3e4 f5f4" },
    tema: "Dos torres contra dama",
    texto: "Dos torres y un peón contra dama y tres peones. Juegan las blancas: ¿cómo empiezan a ganar la dama?",
    correcta: "Rge5+", otras: ["Rde5+", "Rg3+", "Rd3+"], tiempo: 60,
    motor: "Tge5+ +6.35 · Tde5+ −1.14 · Tg3+ −1.16 · Td3+ −8.07",
    explicacion: "Tge5+! y la torre pasa a f5: la dama queda clavada contra su rey y cae. Dos torres que trabajan juntas pueden con la dama.",
  },
  {
    lichess: { id: "2mYgm", rating: 1729, fen: "4k3/5RP1/8/2q1K3/2B2P2/pP6/8/8 w - - 7 63", jugadas: "c4d5 c5d5 e5d5 e8f7" },
    tema: "Devolver la dama",
    texto: "Dama contra torre y alfil, y el peón de g7 amenaza coronar. Juegan las negras: ¿qué juegas?",
    correcta: "Qxd5+", otras: ["Qe3+", "Qd4+", "Qc7+"], tiempo: 60,
    motor: "Dxd5+ +7.07 · De3+ 0.00 · Dd4+ recibe mate en 2 · Dc7+ recibe mate en 3",
    explicacion: "...Dxd5+! devuelve la dama: tras Rxd5 Rxf7 el rey negro para el peón de g7 y el de a3 corona solo. Saber cuándo devolver material también es jugar desequilibrios.",
  },
  {
    lichess: { id: "1a4qV", rating: 1618, fen: "3r4/pp4k1/2p2p1p/4bR2/6PK/3r4/P1Q3P1/8 b - - 9 35", jugadas: "g7g6 f5f3 g6f7 f3d3 d8d3 c2d3" },
    tema: "Dama y torre contra torres y alfil",
    texto: "Dama y torre contra dos torres y alfil. Juegan las blancas: ¿qué jugada de torre gana material?",
    correcta: "Rf3", otras: ["Rxf6+", "Qxd3", "Rg5+"], tiempo: 60,
    motor: "Tf3 +5.76 · Txf6+ recibe mate en 3 · Dxd3 −6.86 · Tg5+ recibe mate en 1",
    explicacion: "Tf3! deja libre la diagonal c2-g6: la torre de d3 queda clavada contra el rey y atacada dos veces. Tras ...Rf7 Txd3 Txd3 Dxd3 las blancas ganan una torre.",
  },
  {
    lichess: { id: "341tB", rating: 1633, fen: "3k4/ppp4p/3b3p/4nprb/2P4Q/P2P3P/1P3PP1/R5K1 w - - 4 21", jugadas: "g1h1 e5f3 h4h5 g5h5" },
    tema: "Las piezas menores cazan la dama",
    texto: "Torre y tres piezas menores contra dama y torre. Juegan las negras: ¿qué jugada atrapa a la dama blanca?",
    correcta: "Nf3", otras: ["Ng6", "Bg4", "Nxd3"], tiempo: 60,
    motor: "Cf3 +5.09 · Cg6 −2.85 · Ag4 −5.16 · Cxd3 −3.55",
    explicacion: "...Cf3! ataca la dama y no le deja ninguna casilla buena. En la partida siguió Dxh5 Txh5 y las negras quedaron con material de más. Las piezas menores coordinadas son una red para la dama.",
  },
  {
    lichess: { id: "0jQQK", rating: 1530, fen: "r3Q3/p5b1/bp4Pk/4p1P1/3np3/8/P4P1K/5R2 b - - 0 32", jugadas: "h6g5 f1g1 g5h6 e8a8" },
    tema: "Dama contra tres piezas menores",
    texto: "Dama y torre contra torre y tres piezas menores. La torre de a8 está suelta. Juegan las blancas: ¿qué juegas?",
    correcta: "Rg1+", otras: ["Qxa8", "Qe7+", "Qxe5+"], tiempo: 60,
    motor: "Tg1+ +4.80 · Dxa8 +0.39 · De7+ +0.24 · Dxe5+ recibe mate en 11",
    explicacion: "Tg1+! saca la torre del ataque del alfil de a6 con jaque, y después Dxa8. Si Dxa8 de una vez, ...Axf1 y se pierde la torre: primero se cuida lo propio, después se come.",
  },
  {
    lichess: { id: "vvpXs", rating: 1946, fen: "8/1r3ppk/8/P1p1p1Pp/2P2r1P/1B6/K4P1R/8 b - - 0 35", jugadas: "f4f3 b3c2 f7f5 g5f6 h7g8 c2e4" },
    tema: "Alfil contra torre: el ataque doble",
    texto: "Las blancas tienen calidad de menos: torre y alfil contra dos torres. Juegan las blancas: ¿qué juegas?",
    correcta: "Bc2+", otras: ["g6+", "Bd1", "Kb2"], tiempo: 60,
    motor: "Ac2+ +2.70 · g6+ −5.45 · Ad1 −4.70 · Rb2 −6.84",
    explicacion: "Ac2+! obliga a tapar con ...f5; gxf6 al paso es jaque a la descubierta, y tras ...Rg8, Ae4 ataca las dos torres a la vez. El alfil gana la calidad de vuelta.",
  },
  {
    lichess: { id: "ymB9O", rating: 1677, fen: "8/4bpkp/1qp1p1p1/pr1pP3/QP1p1P2/P2P2PP/7K/RR6 w - - 0 27", jugadas: "b4a5 b5b2 b1b2 b6b2" },
    tema: "Calidad de menos: el golpe de la dama",
    texto: "Las negras tienen calidad de menos: torre y alfil contra dos torres. Juegan las negras: ¿qué juegas?",
    correcta: "Rb2+", otras: ["Qxa5", "Rxa5", "Rxb1"], tiempo: 60,
    motor: "Tb2+ +5.36 · Dxa5 −2.29 · Txa5 −3.63 · Txb1 −4.68",
    explicacion: "...Tb2+! Txb2 Dxb2+ y la dama, con jaque, se lleva después la torre de a1: las negras pasan de tener calidad de menos a tener una pieza de más.",
  },
  {
    lichess: { id: "1Guk3", rating: 1665, fen: "8/p1p4p/2P5/1P6/Pk1r2B1/2N5/2K5/8 w - - 9 44", jugadas: "g4d1 d4c4 c2d3 c4c3" },
    tema: "Torre contra dos piezas menores: la clavada",
    texto: "Torre contra alfil y caballo. Juegan las negras: ¿qué jugada de torre gana una pieza?",
    correcta: "Rc4", otras: ["Rxd1", "Kc5", "h5"], tiempo: 60,
    motor: "Tc4 +6.15 · Txd1 −5.84 · Rc5 −0.11 · h5 +0.32",
    explicacion: "...Tc4! clava el caballo contra su rey: lo atacan la torre y el rey negro y solo lo defiende el rey blanco. Tras Rd3 Txc3+ cae. Las piezas menores sufren cuando no se defienden entre sí.",
  },
  {
    lichess: { id: "2tGmC", rating: 1993, fen: "r5k1/pR6/2p1Rbp1/8/3p1P2/6P1/b5KP/8 b - - 1 28", jugadas: "f6h8 e6g6 g8f8 b7h7" },
    tema: "Dos torres contra la pareja de alfiles",
    texto: "Dos torres contra torre y dos alfiles. Juegan las blancas: ¿qué juegas?",
    correcta: "Rxg6+", otras: ["Rxa7", "Ree7", "Rxc6"], tiempo: 60,
    motor: "Txg6+ +4.12 · Txa7 −6.79 · Tee7 −5.28 · Txc6 −6.56",
    explicacion: "Txg6+! Rf8 Th7: las dos torres se juntan contra el rey y el alfil de h8 queda perdido. Dos torres activas valen más que dos alfiles que no defienden a su rey.",
  },
  {
    lichess: { id: "2ObTX", rating: 1554, fen: "1k1r4/p7/Bp5p/6p1/1P3n2/5P2/2R3PP/5K2 b - - 0 34", jugadas: "f4d3 c2d2 b6b5 a6b5" },
    tema: "Alfil contra caballo: la clavada",
    texto: "Torre y alfil contra torre y caballo. El caballo acaba de saltar a d3. Juegan las blancas: ¿qué juegas?",
    correcta: "Rd2", otras: ["Bxd3", "Rc8+", "Rc3"], tiempo: 60,
    motor: "Td2 +4.70 · Axd3 0.00 · Tc8+ −5.49 · Tc3 −2.47",
    explicacion: "Td2! clava el caballo contra la torre de d8: no se puede ir y no hay cómo defenderlo otra vez. Tras ...b5 Axb5 cae el caballo. Cambiar en d3 solo iguala.",
  },
  {
    lichess: { id: "2HK5d", rating: 1994, fen: "5B2/2k5/8/3P1npp/2K2p2/P4P1P/8/8 w - - 0 53", jugadas: "c4c5 g5g4 h3g4 h5g4 f3g4 f4f3" },
    tema: "Caballo contra alfil: la casilla que el alfil no ve",
    texto: "Caballo y tres peones contra alfil y cuatro peones. Juegan las negras: ¿qué jugada decide el final?",
    correcta: "g4", otras: ["Kd7", "Nh4", "h4"], tiempo: 60,
    motor: "g4 +3.56 · Rd7 0.00 · Ch4 −0.06 · h4 −4.75",
    explicacion: "...g4! rompe: tras hxg4 hxg4 fxg4 f3, el peón de f corona en f1, una casilla clara que el alfil de casillas oscuras nunca podrá tapar.",
  },
  {
    lichess: { id: "2rL9z", rating: 1758, fen: "q6k/3pBrp1/2bPr2p/1p3p2/pP2p3/P1R5/3Q1PPP/2R3K1 b - - 1 31", jugadas: "h8h7 c3c6 d7c6 d6d7 e6e7 d7d8q a8d8 d2d8" },
    tema: "La calidad por un peón que corona",
    texto: "Alfiles de distinto color y un peón blanco en d6. Juegan las blancas: ¿qué juegas?",
    correcta: "Rxc6", otras: ["Bd8", "Qd4", "h3"], tiempo: 60,
    motor: "Txc6 +3.19 · Ad8 −5.59 · Dd4 −1.62 · h3 −0.94",
    explicacion: "Txc6! elimina el alfil que vigilaba d7: tras ...dxc6 d7 el peón ya no se para, y después de d8=D Dxd8 Dxd8 las blancas quedan con dama y torre contra dos torres.",
  },
  {
    lichess: { id: "Y90HJ", rating: 1997, fen: "8/5B2/Pp5p/2P2bp1/1k6/4p3/8/6K1 b - - 0 58", jugadas: "b4c5 f7d5 c5d5 a6a7" },
    tema: "Alfil contra peones: cortar la diagonal",
    texto: "Alfiles del mismo color: alfil y peón contra alfil y cuatro peones. Juegan las blancas: ¿cómo se gana?",
    correcta: "Bd5", otras: ["a7", "Be8", "Bb3"], tiempo: 60,
    motor: "Ad5 +3.61 · a7 −5.67 · Ae8 −5.78 · Ab3 −6.35",
    explicacion: "Ad5! corta la diagonal por la que el alfil negro llegaría a a8; si ...Rxd5, a7 y el propio rey negro le tapa el camino a su alfil: el peón corona.",
  },
  {
    lichess: { id: "05Sh0", rating: 1798, fen: "8/8/p1b2k2/2p1pp1P/P1N2b1P/1P3N2/4K3/8 w - - 0 50", jugadas: "h5h6 c6f3 e2f3 f4h6" },
    tema: "La pareja de alfiles contra dos caballos",
    texto: "La pareja de alfiles contra dos caballos. Las blancas acaban de jugar h6. Juegan las negras: ¿qué juegas?",
    correcta: "Bxf3+", otras: ["Bxh6", "e4", "Bxa4"], tiempo: 60,
    motor: "Axf3+ +4.35 · Axh6 +0.03 · e4 +0.03 · Axa4 −3.80",
    explicacion: "...Axf3+! Rxf3 Axh6: la pareja de alfiles no es un tesoro que se guarda. Las negras la cambian para ganar un peón limpio y quedarse con alfil contra caballo.",
  },
];

// Del inglés de chess.js al español de las páginas.
const AL_ESPANOL = { N: "C", B: "A", R: "T", Q: "D", K: "R" };
function espanol(san) {
  return san.replace(/^([NBRQK])/, (m) => AL_ESPANOL[m]).replace(/=([NBRQ])/, (m, l) => "=" + AL_ESPANOL[l]);
}

// La posición del ejercicio: la de Lichess después de la jugada del rival.
function posicion(e) {
  const g = new Chess(e.lichess.fen);
  const u = e.lichess.jugadas.split(" ")[0];
  g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  return g.fen();
}

// La solución entera, en español y con números de jugada (para la chuleta).
function solucion(e) {
  const fen = posicion(e);
  const g = new Chess(fen);
  let n = Number(fen.split(" ")[5]);
  let negras = fen.split(" ")[1] === "b";
  const partes = [];
  e.lichess.jugadas.split(" ").slice(1).forEach((u, i) => {
    const m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (!m) throw new Error("Lichess " + e.lichess.id + ": la jugada " + u + " no es legal");
    const san = espanol(m.san);
    if (!negras) partes.push(n + "." + san);
    else { partes.push(i === 0 ? n + "..." + san : san); n += 1; }
    negras = !negras;
  });
  return partes.join(" ");
}

function juegan(e) { return posicion(e).split(" ")[1] === "w" ? "blancas" : "negras"; }

// Un hash corto del texto: siempre el mismo orden.
function hash(s) {
  let h = 2166136261;
  for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}

// El lugar de la correcta: A, B, C y D casi la misma cantidad de veces, en un
// orden barajado con el hash (siempre el mismo) para que no haya patrón.
function lugares() {
  const l = EJERCICIOS.map((_, i) => i % 4);
  let h = hash(TITULO);
  for (let i = l.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    const j = h % (i + 1);
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

function preguntas() {
  const lugar_ = lugares();
  return EJERCICIOS.map((e, i) => {
    const lugar = lugar_[i];
    const otras = e.otras.map(espanol);
    const opciones = otras.slice(0, lugar).concat([espanol(e.correcta)], otras.slice(lugar));
    return { texto: e.texto, opciones, correcta: lugar, tiempo: e.tiempo, fen: posicion(e) };
  });
}

function cuestionario() {
  return { titulo: TITULO, nivel: NIVEL, preguntas: preguntas() };
}

// ============================================== PARA JUGAR ENTRE ALUMNOS
/* Cinco posiciones para que los alumnos las jueguen entre ellos, una partida
   con cada color, y decidan con qué bando fue más fácil jugar. Van solo al
   plan (no al cuestionario: no tienen una respuesta única).

   Son posiciones de partidas reales: la FEN de un ejercicio de Lichess TAL
   CUAL, antes de la jugada del rival, que en la partida fue un error. Se
   aceptaron solo si Stockfish 16 (profundidad 24) las ve parejas —la mejor
   jugada entre −0,5 y +0,5— y con al menos tres jugadas razonables (la
   tercera a menos de 0,6 de la mejor): una posición con una sola jugada que
   aguanta no se juega, se resuelve. Las que daban 0.00 en todas las jugadas
   se descartaron: suelen ser jaque perpetuo o una fortaleza, tablas sin
   partida. `motor` guarda las tres mejores, desde el bando que mueve. */
const PARA_JUGAR = [
  {
    lichess: { id: "QA58x", rating: 1553, fen: "5r2/7k/3Q4/4p3/ppP5/8/PP3r2/4K3 w - - 0 47", jugadas: "d6e5 f2f1 e1d2 f8f2 d2d3 f1d1 d3e3 d1e1 e3f2 e1e5" },
    tema: "Dama contra dos torres",
    material: "Las blancas tienen dama y tres peones; las negras, dos torres y tres peones. Para la cuenta clásica, las negras van un punto arriba.",
    motor: "Db4 +0.20 · Dd3+ +0.05 · De7+ +0.05",
    ideas: "Blancas: la dama vive de jaques y de peones sueltos, y tiene que impedir que las torres se junten contra su rey. Negras: las torres juntas en la segunda fila o en una columna abierta mandan; separadas, son blancos de un jaque doble.",
    partida: "En la partida se jugó 47.Dxe5?, que parece ganar un peón, y las torres cazaron la dama con jaques: 47...Tf1+ 48.Rd2 T8f2+ 49.Rd3 Td1+ 50.Re3 Te1+ 51.Rxf2 Txe5.",
  },
  {
    lichess: { id: "ZhTKG", rating: 2144, fen: "r4r2/pp1nn2k/2p2b2/5bBP/2P1p3/6Q1/PP3P2/3RR1K1 w - - 1 28", jugadas: "g1h1 f8g8 f2f4 e4f3 d1d7 f5d7" },
    tema: "Dama contra tres piezas menores",
    material: "Las blancas tienen dama, dos torres y un alfil; las negras, dos torres, dos alfiles y dos caballos. Dama contra alfil y dos caballos, con un peón de más para las blancas.",
    motor: "f4 +0.20 · Txe4 +0.02 · Txd7 0.00",
    ideas: "Blancas: la dama necesita blancos: abrir líneas hacia el rey negro y atacar piezas que no estén defendidas. Negras: las piezas menores juntas se defienden entre sí y buscan casillas fijas; el peón de e4 les da espacio.",
    partida: "En la partida se jugó 28.Rh1?, una jugada de espera, y tras 28...Tg8 29.f4 exf3 al paso 30.Txd7 Axd7 las negras quedaron mejor.",
  },
  {
    lichess: { id: "2WIPG", rating: 2131, fen: "4r1k1/1R3pp1/2p4p/2Qb4/8/5PPP/2R4K/4q3 w - - 1 41", jugadas: "c2f2 d5f3 b7b1 e1b1" },
    tema: "La calidad contra un peón, con damas",
    material: "Las blancas tienen dama y dos torres; las negras, dama, torre y alfil, y un peón de más. Calidad contra peón.",
    motor: "Df2 −0.04 · Dg1 −0.04 · Tg2 −0.36",
    ideas: "Blancas: la torre de séptima y la calidad de más piden actividad, pero el rey de h2 está a la vista. Negras: la dama de e1 y el alfil de d5 apuntan al rey blanco y al peón de f3; con damas, el alfil vale más que en un final.",
    partida: "En la partida se jugó 41.Tf2?, y 41...Axf3! 42.Tb1 Dxb1 dejó a las negras con ventaja decisiva.",
  },
  {
    lichess: { id: "2PyQx", rating: 1753, fen: "8/5pkp/1nRn2p1/1P4P1/7P/6K1/8/8 b - - 6 49", jugadas: "d6c4 g3f4 b6d5 f4e4" },
    tema: "Torre contra dos caballos",
    material: "Las blancas tienen torre y tres peones; las negras, dos caballos y tres peones. Para la cuenta clásica, las negras van un punto arriba.",
    motor: "Cdc8 0.00 · Cf5+ −0.06 · Cxb5 −0.09",
    ideas: "Blancas: la torre activa y el peón pasado de b, en la banda, donde los caballos son lentos. Negras: los caballos juntos se defienden y tienen que frenar el peón de b sin dejar solo al rey.",
    partida: "En la partida se jugó 49...Cdc4?, y tras 50.Rf4 Cd5+ 51.Re4 las blancas quedaron mejor.",
  },
  {
    lichess: { id: "MrE9n", rating: 2007, fen: "1r3rk1/p1p1qpp1/2Bb1n1p/3Pp3/4P3/7P/3B1PP1/1R1QR1K1 b - - 9 23", jugadas: "d6b4 d2b4 b8b4 d5d6 c7d6 b1b4" },
    tema: "La pareja de alfiles contra un peón",
    material: "Las blancas tienen la pareja de alfiles; las negras, alfil y caballo y un peón de más. Damas y torres en el tablero.",
    motor: "Txb1 +0.38 · Ac5 +0.29 · Tb6 +0.20",
    ideas: "Negras: el peón de más y casillas fijas para el caballo; cambiar un alfil blanco acerca el final bueno. Blancas: los dos alfiles piden abrir el juego, y el peón de d5 corta en dos la posición negra.",
    partida: "En la partida se jugó 23...Ab4?, y tras 24.Axb4 Txb4 llegó la intermedia 25.d6! cxd6 26.Txb4, con ventaja decisiva para las blancas.",
  },
];

// El plan: una nota de cómo se da y un renglón por posición. La pregunta y la
// solución van en la chuleta (`pregunta`, `nota`), que solo ve el profe.
const NOTAS_PLAN =
  "Quince posiciones de material desigual, una por tipo de desequilibrio: dama contra torres, " +
  "dama contra piezas menores, la calidad, torre contra dos menores, alfil contra caballo, " +
  "alfiles de distinto color y la pareja de alfiles. Posiciones nuevas, de la base abierta de " +
  "Lichess, comprobadas con Stockfish: en cada una hay una sola jugada buena. Son las mismas del " +
  "cuestionario «" + TITULO + "». Al final, cinco posiciones parejas de partidas reales para que " +
  "los alumnos las jueguen entre ellos, con los dos colores, y decidan con qué bando fue más fácil jugar.";

function plan() {
  const items = [{
    tipo: "nota", titulo: "Cómo se da",
    nota: "Antes de cada posición, pregúntale a la clase qué material tiene cada bando y qué pieza es " +
      "mejor aquí, no solo cuántos puntos suma. Toca la posición para mandarla al tablero y pregunta la " +
      "jugada (Preguntar: el alumno contesta moviendo) o déjala para Practicar contra el motor. La " +
      "solución de cada una está en su renglón: solo la ves tú.",
  }];
  EJERCICIOS.forEach((e, i) => {
    items.push({
      tipo: "posicion",
      titulo: (i + 1) + " · " + e.tema,
      fen: posicion(e),
      pregunta: e.texto,
      nota: "Solución: " + solucion(e) + ". " + e.explicacion + " (Lichess " + e.lichess.id + ", rating " + e.lichess.rating + ".)",
    });
  });
  items.push({
    tipo: "nota", titulo: "Para jugar entre ustedes: ¿qué bando es más fácil?",
    nota: "Cinco posiciones parejas para el motor, con material distinto. Manda la posición al tablero y, " +
      "en Practicar, «Emparejar a los alumnos conectados» desde la posición del tablero (sugerido: 5 minutos " +
      "y 3 segundos por jugada). Al terminar, otra ronda con los colores cambiados. Después, que cada pareja " +
      "diga con qué bando fue más fácil jugar y por qué, y compara con lo que ganó cada bando en la clase: " +
      "la posición más fácil de jugar no siempre es la que el motor prefiere.",
  });
  PARA_JUGAR.forEach((e, i) => {
    const turno = e.lichess.fen.split(" ")[1] === "w" ? "blancas" : "negras";
    items.push({
      tipo: "posicion",
      titulo: "Para jugar " + (i + 1) + " · " + e.tema,
      fen: e.lichess.fen,
      pregunta: e.material + " Empiezan las " + turno + ". Jueguen una partida con cada color: ¿con qué bando fue más fácil jugar, y por qué?",
      nota: "Motor: pareja (" + e.motor + "). " + e.ideas + " " + e.partida + " (Lichess " + e.lichess.id + ", rating " + e.lichess.rating + ".)",
    });
  });
  return { titulo: TITULO_PLAN, notas: NOTAS_PLAN, items: items.map((it, i) => Object.assign({ orden: i + 1 }, it)) };
}

const lit = (s) => (s == null ? "null" : "'" + String(s).replace(/'/g, "''") + "'");

function sql() {
  const c = cuestionario();
  const p = plan();
  const filas = p.items.map((it) => "  (" + [it.orden, lit(it.tipo), lit(it.titulo), lit(it.fen), lit(it.pregunta), lit(it.nota)].join(", ") + ")");
  return [
    "-- Generado por herramientas/desequilibrios-clase.js. No se edita a mano.",
    "begin;",
    "-- El cuestionario",
    "delete from public.cuestionarios where profesor_id = " + lit(PROFE_OSCAR) + " and titulo = " + lit(TITULO) + ";",
    "insert into public.cuestionarios (profesor_id, titulo, nivel, preguntas)",
    "values (" + lit(PROFE_OSCAR) + ", " + lit(TITULO) + ", " + lit(NIVEL) + ", " + lit(JSON.stringify(c.preguntas)) + "::jsonb);",
    "-- El plan de clase (sus renglones se borran con él)",
    "delete from public.planes_clase where profesor_id = " + lit(PROFE_OSCAR) + " and titulo = " + lit(TITULO_PLAN) + ";",
    "with p as (insert into public.planes_clase (profesor_id, titulo, notas) values (" + lit(PROFE_OSCAR) + ", " + lit(TITULO_PLAN) + ", " + lit(p.notas) + ") returning id)",
    "insert into public.plan_items (plan_id, orden, tipo, titulo, fen, pregunta, nota)",
    "select p.id, x.orden, x.tipo, x.titulo, x.fen, x.pregunta, x.nota from p, (values",
    filas.join(",\n"),
    ") as x(orden, tipo, titulo, fen, pregunta, nota);",
    "commit;",
    "",
  ].join("\n");
}

module.exports = { PROFE_OSCAR, TITULO, TITULO_PLAN, NIVEL, EJERCICIOS, PARA_JUGAR, espanol, posicion, solucion, juegan, cuestionario, plan, sql };

if (require.main === module) {
  const dir = path.join(__dirname, "cuestionarios");
  fs.mkdirSync(dir, { recursive: true });
  const salida = path.join(dir, "desequilibrios.sql");
  fs.writeFileSync(salida, sql());
  console.log("Escrito " + path.relative(process.cwd(), salida) + " (" + EJERCICIOS.length + " posiciones en el plan y el cuestionario, y " + PARA_JUGAR.length + " para jugar entre alumnos en el plan).");
}

/*! rev bfb5bbb0d2d82f9f */
