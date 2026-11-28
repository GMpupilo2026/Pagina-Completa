#!/usr/bin/env node
/* «Desequilibrios de material: 15 ejercicios para la clase», un cuestionario
   del profe Oscar (cuenta «Profe Oscar») para jugarlo en la clase en vivo
   (estilo Kahoot) o mandarlo como tarea desde cuestionarios.html. Ver «Los
   15 ejercicios de desequilibrio de material del profe Oscar» en
   docs/decisiones/clase-en-vivo.md.

   Ninguna posición se inventa: las quince son momentos clave de partidas del
   curso «Desequilibrios de material»
   (cursos/protegido/data/desequilibrios-de-material.json), verificadas con
   python-chess y contrastadas con Stockfish. Cada ejercicio dice de qué
   partida y de qué jugada sale (`partida`, `ply`), y el verificador
   comprueba que la FEN sea la de esa jugada y que la correcta sea la jugada
   de la partida. Que cada distractor sea claramente peor lo comprobó
   Stockfish 16 (profundidad 20) al armarlo; la diferencia queda anotada en
   `motor` de cada uno.

   Cada pregunta se escribe con la CORRECTA PRIMERO, en notación inglesa
   (como la entiende chess.js); el script la pasa al español, reparte la
   correcta entre A, B, C y D (con un hash del texto: armar dos veces da lo
   mismo) y escribe herramientas/cuestionarios/desequilibrios.sql (no se
   commitea), que reemplaza el cuestionario del profe Oscar con este título y
   no toca ninguno más.

       node herramientas/cuestionario-desequilibrios.js
       node herramientas/verificar-cuestionario-desequilibrios.js
*/

const fs = require("fs");
const path = require("path");

const PROFE_OSCAR = "30761e7a-cb28-49f2-ba55-4b89de9e41d3";
const TITULO = "Desequilibrios de material: 15 ejercicios";
const NIVEL = "avanzado";

// motor: lo que dijo Stockfish 16 a profundidad 20 de cada opción, desde el
// bando que juega (en centésimas de peón; «M» es mate).
const EJERCICIOS = [
  {
    partida: "imb-7", ply: 7, tema: "Torre contra caballo: dos flancos",
    motor: "a5 +6.38 · axb5 +0.36 · Txa6 +0.38 · Re4 +0.35",
    fen: "8/5pk1/p2R2n1/1p3KP1/P7/8/8/8 w - - 0 4",
    texto: "Torre contra caballo, con peones en los dos flancos. Las negras ofrecen cambiar con ...b5. Juegan las blancas: ¿qué juegas?",
    correcta: "a5", otras: ["axb5", "Rxa6", "Ke4"], tiempo: 60,
    explicacion: "a5! no cambia y deja el peón de a6 fijo como blanco. Con peones en un solo flanco la calidad de más no basta para ganar; con dos debilidades, sí.",
  },
  {
    partida: "imb-5", ply: 1, tema: "Material igual, estructuras distintas",
    motor: "Cxc4 +3.31 · Txf4 −2.82 · Tf8 −1.10 · Rd8 −4.87",
    fen: "8/pp2k2p/3pP1p1/2p1nrP1/2P1RN1P/5P2/P5K1/8 b - - 0 31",
    texto: "Material igual. Las blancas quieren Cd5+ y f4, con el peón de e6 muy fuerte. Juegan las negras: ¿qué juegas?",
    correcta: "Nxc4", otras: ["Rxf4", "Rf8", "Kd8"], tiempo: 60,
    explicacion: "...Cxc4! da el caballo por peones: tras Txc4 b5 y ...d5 las negras recuperan la pieza y quedan con dos peones pasados unidos en el flanco de dama.",
  },
  {
    partida: "imb-12", ply: 72, tema: "Torre y caballo contra torre",
    motor: "Cc6 mate en 9 · Ta6+ 0.00 · Cb5+ 0.00 · Rc3 0.00",
    fen: "8/3R4/1r6/8/3n4/K7/2k5/8 b - - 71 89",
    texto: "Torre y caballo contra torre. El rey blanco está encerrado en la banda, en a3. Juegan las negras: ¿qué jugada arma la red de mate?",
    correcta: "Nc6", otras: ["Ra6+", "Nb5+", "Kc3"], tiempo: 60,
    explicacion: "...Cc6 quita b4 y a5, las únicas salidas del rey, y renueva la amenaza ...Ta6 mate. Los jaques sueltos dejan escapar al rey.",
  },
  {
    partida: "imb-13", ply: 33, tema: "Dama y caballo contra dama",
    motor: "Db8+ mate en 10 · Da8+ +0.07 · Da5+ +0.04 · Cc5 −4.64",
    fen: "3k4/Q3q3/8/1K6/8/3N4/8/8 w - - 31 84",
    texto: "Dama y caballo contra dama. El rey negro acaba de ir a d8. Juegan las blancas: ¿cómo lo castigas?",
    correcta: "Qb8+", otras: ["Qa8+", "Qa5+", "Nc5"], tiempo: 60,
    explicacion: "Db8+ obliga a ...Rd7 y Cc5+ deja al rey sin casillas: la negra solo puede dar la dama. Así cayó Karpov.",
  },
  {
    partida: "imb-14", ply: 2, tema: "Dama y alfil contra dama",
    motor: "Dd5+ mate en 16 · Da6+ +0.18 · Da7+ +0.01 · De4 0.00",
    fen: "7Q/1qb5/8/8/8/8/K3k3/8 b - - 1 86",
    texto: "Dama y alfil contra dama. El rey blanco se fue a a2, lejos de su dama. Juegan las negras: ¿qué jaque gana?",
    correcta: "Qd5+", otras: ["Qa6+", "Qa7+", "Qe4"], tiempo: 60,
    explicacion: "...Dd5+! Contra Rb2, Ra1 o Ra3 el alfil entra con jaque (...Ae5+ o ...Ad6+) y la dama blanca cae; tras Rb1 De4+ llega la red. Los otros jaques no llevan a nada.",
  },
  {
    partida: "imb-15", ply: 26, tema: "Alfil contra caballo: la fortaleza",
    motor: "Rc6 −0.32 · Rxd7 −35.96 · b4 recibe mate en 7 · Ae5 recibe mate en 5",
    fen: "8/1PkN4/P2b4/1p6/4K3/8/8/8 b - - 2 59",
    texto: "Alfil contra caballo y dos peones. Las blancas acaban de jugar Cd7. Juegan las negras: ¿cuál es la única jugada que salva la partida?",
    correcta: "Kc6", otras: ["Kxd7", "b4", "Be5"], tiempo: 60,
    explicacion: "...Rc6! El rey defiende b5 y ataca b7, y el alfil vigila b8: es una fortaleza. Si ...Rxd7? a7 y el peón corona.",
  },
  {
    partida: "imb-19", ply: 23, tema: "Alfil contra caballo: el alfil manda",
    motor: "Af2 +5.85 · h3 +0.34 · f5+ +0.18 · Axf4 −6.94",
    fen: "8/8/3k1p2/3P4/4KP1p/6b1/6N1/8 b - - 0 58",
    texto: "Alfil contra caballo, con peones en los dos lados. Juegan las negras: ¿cuál es la única jugada que gana?",
    correcta: "Bf2", otras: ["h3", "f5+", "Bxf4"], tiempo: 60,
    explicacion: "...Af2! El alfil vigila g1 y h1 desde lejos y el peón h avanza sin que el caballo se reorganice. ...h3? apura y da tablas.",
  },
  {
    partida: "imb-20", ply: 9, tema: "Alfiles de distinto color",
    motor: "Axe5 +4.03 · Rxf5 −0.34 · h6 0.00 · g7 −0.12",
    fen: "8/4k3/6P1/3ppbKP/2p5/1p6/p7/B7 w - - 0 5",
    texto: "Alfiles de distinto color. Las negras acaban de jugar ...e5 para complicar. Juegan las blancas: ¿qué juegas?",
    correcta: "Bxe5", otras: ["Kxf5", "h6", "g7"], tiempo: 60,
    explicacion: "Axe5! El alfil sigue en la gran diagonal frenando a los peones negros. Rxf5? gana una pieza pero deja correr los peones, y es tablas.",
  },
  {
    partida: "imb-30", ply: 77, tema: "La pareja de alfiles al ataque",
    motor: "Txg6 +11.65 · Dxg6 −4.48 · Dxf7 −5.43 · e6 −1.04",
    fen: "q3r2k/4rpb1/2p3np/1pPpPQ1p/1P1B1P2/6R1/6P1/1B2R1K1 w - - 12 39",
    texto: "Las blancas atacan con la pareja de alfiles. Juegan las blancas: ¿qué sacrificio de calidad derrumba al rey negro?",
    correcta: "Rxg6", otras: ["Qxg6", "Qxf7", "e6"], tiempo: 60,
    explicacion: "Txg6! elimina al caballo, último defensor del rey; los dos alfiles y la dama hacen el resto.",
  },
  {
    partida: "imb-36", ply: 18, tema: "Torre contra dos piezas menores",
    motor: "Dd7 +3.72 · Dxe7+ 0.00 · Da8 +0.15 · Db6 +0.15",
    fen: "2R1nk2/1Q2q1pp/2Pbp3/3p1p2/3P4/4P2P/5PP1/6K1 w - - 2 32",
    texto: "Torre y peón contra dos piezas menores, con un peón pasado en c6. Juegan las blancas: ¿qué jugada de dama aprieta más?",
    correcta: "Qd7", otras: ["Qxe7+", "Qa8", "Qb6"], tiempo: 60,
    explicacion: "Dd7! clava el caballo de e8 y amenaza Txe8+ y luego Dxd6: las piezas menores negras quedan atadas por el peón de c6.",
  },
  {
    partida: "imb-46", ply: 71, tema: "Calidad por peones pasados",
    motor: "Txe4 +3.03 · d5 −2.35 · fxg7 0.00 · Ag3 0.00",
    fen: "2r1r1k1/p1P2ppp/5Pq1/8/1p1PbB2/1P5P/P4QB1/4R1K1 w - - 3 36",
    texto: "Las blancas tienen peones en c7 y f6, y el alfil de e4 frena al de d4. Juegan las blancas: ¿qué juegas?",
    correcta: "Rxe4", otras: ["d5", "fxg7", "Bg3"], tiempo: 60,
    explicacion: "Txe4! da la calidad para que el peón d corra con d5-d6: los peones pasados valen más que la torre.",
  },
  {
    partida: "imb-48", ply: 70, tema: "Calidad por la iniciativa",
    motor: "Ab2 +4.48 · Ae5 +1.31 · Ad4 +1.24 · Ac3 −4.24",
    fen: "q4rk1/2p3bp/3p2p1/8/2P1Pn1Q/pR1P4/R7/4N2K b - - 1 35",
    texto: "Las negras dieron la calidad por la iniciativa. Juegan las negras: ¿qué jugada de alfil deja fuera de juego a una torre blanca?",
    correcta: "Bb2", otras: ["Be5", "Bd4", "Bc3"], tiempo: 60,
    explicacion: "...Ab2! encierra la torre de a2 detrás del peón de a3: las blancas juegan con una torre menos aunque la tengan en el tablero.",
  },
  {
    partida: "imb-52", ply: 25, tema: "Compensación por la calidad",
    motor: "Re7 +4.86 · Ce2+ +0.82 · c5 +0.07 · Ad4 −5.61",
    fen: "r3k3/1p4b1/2p1B1p1/8/2P5/2n1P3/p1R3PP/R5K1 b q - 1 34",
    texto: "Las negras tienen calidad de menos pero un peón en a2. El alfil de e6 es la única defensa activa blanca. Juegan las negras: ¿qué juegas?",
    correcta: "Ke7", otras: ["Ne2+", "c5", "Bd4"], tiempo: 60,
    explicacion: "...Re7! El rey ataca el alfil y lo saca de la diagonal a2-g8; sin ese contrajuego, el peón de a2 y el caballo deciden.",
  },
  {
    partida: "imb-60", ply: 19, tema: "Dama contra dos torres",
    motor: "Dg5 +1.68 · Dh6+ 0.00 · e7 −0.08 · f3 0.00",
    fen: "5r1k/r7/2p1P1Q1/5p2/6p1/8/5PK1/8 w - - 1 46",
    texto: "Dama contra dos torres. Las negras acaban de jugar ...Ta7. Juegan las blancas: ¿cuál es la única jugada que gana?",
    correcta: "Qg5", otras: ["Qh6+", "e7", "f3"], tiempo: 60,
    explicacion: "Dg5! amenaza e7 y el jaque en h5 a la vez: la dama trabaja con el peón pasado y las torres no alcanzan a cubrir todo.",
  },
  {
    partida: "imb-68", ply: 8, tema: "Pieza contra peones pasados",
    motor: "Axf7 +5.01 · Aa4 +0.32 · Rxg5 0.00 · Ac6 +0.39",
    fen: "4B3/b3kp2/P3p3/6p1/6K1/4P2P/5P2/8 w - - 5 46",
    texto: "Alfiles de distinto color y un peón de más para las blancas. Juegan las blancas: ¿cómo se gana?",
    correcta: "Bxf7", otras: ["Ba4", "Kxg5", "Bc6"], tiempo: 60,
    explicacion: "Axf7! Rxf7 y los peones pasados de a6 y del flanco de rey están demasiado lejos uno del otro: un solo alfil no para a los dos.",
  },
];

// Del inglés de chess.js al español de las páginas.
const AL_ESPANOL = { N: "C", B: "A", R: "T", Q: "D", K: "R" };
function espanol(san) {
  return san.replace(/^([NBRQK])/, (m) => AL_ESPANOL[m]).replace(/=([NBRQ])/, (m, l) => "=" + AL_ESPANOL[l]);
}

// Un hash corto del texto: reparte la correcta igual cada vez que se arma.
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
    return { texto: e.texto, opciones, correcta: lugar, tiempo: e.tiempo, fen: e.fen };
  });
}

function cuestionario() {
  return { titulo: TITULO, nivel: NIVEL, preguntas: preguntas() };
}

const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";

function sql() {
  const c = cuestionario();
  return [
    "-- Generado por herramientas/cuestionario-desequilibrios.js. No se edita a mano.",
    "begin;",
    "delete from public.cuestionarios where profesor_id = " + lit(PROFE_OSCAR) + " and titulo = " + lit(TITULO) + ";",
    "insert into public.cuestionarios (profesor_id, titulo, nivel, preguntas)",
    "values (" + lit(PROFE_OSCAR) + ", " + lit(TITULO) + ", " + lit(NIVEL) + ", " + lit(JSON.stringify(c.preguntas)) + "::jsonb);",
    "commit;",
    "",
  ].join("\n");
}

module.exports = { PROFE_OSCAR, TITULO, NIVEL, EJERCICIOS, espanol, cuestionario, sql };

if (require.main === module) {
  const dir = path.join(__dirname, "cuestionarios");
  fs.mkdirSync(dir, { recursive: true });
  const salida = path.join(dir, "desequilibrios.sql");
  fs.writeFileSync(salida, sql());
  console.log("Escrito " + path.relative(process.cwd(), salida) + " (" + EJERCICIOS.length + " preguntas).");
}

/*! rev bfb5bbb0d2d82f9f */
