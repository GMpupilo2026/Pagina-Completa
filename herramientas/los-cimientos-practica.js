/* ===== La práctica de «Los cimientos del ajedrez» en el curso =====
 *
 * El libro trae, por cada una de las 72 lecciones, cuatro ejercicios con su
 * solución, y doce de repaso por nivel: 324 posiciones comprobadas con
 * Stockfish que arma herramientas/los-cimientos-generar.js en
 * material/los-cimientos-del-ajedrez/banco.js. Este script las lleva al CURSO,
 * para que se resuelvan en el tablero, y les suma las preguntas de cada tema:
 *
 *   - `ejercicios` de cada lección de herramientas/cursos/los-cimientos-del-ajedrez.json:
 *     los cuatro del libro, en notación inglesa (el banco los guarda en
 *     español, como se imprimen);
 *   - `repaso` de cada bloque: los doce del repaso del nivel, sin decir de qué
 *     tema es cada uno;
 *   - `quiz` de cada lección: las preguntas de
 *     herramientas/cursos/los-cimientos-preguntas-{1,2,3}.json, una por nivel
 *     (por la `clave` de la lección), escritas con la correcta aparte y
 *     repartida acá parejo entre las cuatro opciones.
 *
 * No elige ni inventa ninguna posición: son las del libro, las mismas, y
 * verificar-los-cimientos.js comprueba que sigan siéndolo. Reescribe solo esos
 * tres campos; el texto de las lecciones es a mano.
 *
 *   node herramientas/los-cimientos-practica.js
 *
 * Después: curso-posiciones.js, curso-generar.py --solo-html,
 * curso-material-enlazar.js y los-cimientos-cuestionarios.js.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Chess } = require("chess.js");

const RAIZ = path.join(__dirname, "..");
const CURSO = path.join(__dirname, "cursos", "los-cimientos-del-ajedrez.json");
const PREGUNTAS = [1, 2, 3].map((n) => path.join(__dirname, "cursos", "los-cimientos-preguntas-" + n + ".json"));
const BANCO = path.join(RAIZ, "material", "los-cimientos-del-ajedrez", "banco.js");

const BANDO = { w: "blancas", b: "negras" };
const RIVAL = { w: "negras", b: "blancas" };
const DE_ES = { R: "K", D: "Q", T: "R", A: "B", C: "N" };

function banco() {
  const caja = { window: {} };
  require("vm").runInNewContext(fs.readFileSync(BANCO, "utf8"), caja);
  return caja.window.LOS_CIMIENTOS_ITEMS;
}

/* "26.Tf8+ Dxf8 27.Dxh7#" → ["Rf8+", "Qxf8", "Qxh7#"], comprobando cada
   jugada sobre el tablero: una pieza mal traducida no tiene que pasar. */
function lineaInglesa(it) {
  const g = new Chess();
  if (!g.load(it.fen)) throw new Error(it.id + ": la FEN no carga");
  return it.linea.split(/\s+/).map((t) => t.replace(/^\d+(\.|…)*/, "")).filter(Boolean).map((t) => {
    const en = t.replace(/^[RDTAC]/, (p) => DE_ES[p]).replace(/=([DTAC])/, (m, p) => "=" + DE_ES[p]);
    const mv = g.move(en, { sloppy: true });
    if (!mv) throw new Error(it.id + ": «" + t + "» no es legal en la línea " + it.linea);
    return mv.san;
  });
}

function consigna(it) {
  const antes = `Juegan las ${BANDO[it.juegan]}; las ${RIVAL[it.juegan]} acaban de jugar ${it.juegan === "w" ? "…" : ""}${it.ultima}.`;
  const m = /^mate en (\d+)/.exec(it.valor);
  if (m) return `${antes} Encuentra el mate en ${m[1]}.`;
  if (!it.gana) return `${antes} Estás peor: encuentra la jugada que salva la partida.`;
  return `${antes} Encuentra la jugada que gana.`;
}

function ejercicio(it, titulo) {
  return {
    id: it.id,
    titulo: titulo + (it.partida ? " · " + it.partida : ""),
    fen: it.fen,
    pregunta: consigna(it),
    pista: it.explica ? it.explica.replace(/\.?$/, ".") : "",
    explicacion: it.linea + "." + (it.explica ? " " + it.explica.replace(/\.?$/, ".") : ""),
    linea: lineaInglesa(it),
  };
}

const huella = (t) => crypto.createHash("sha1").update(t).digest("hex");

/* Las preguntas de una lección, con la correcta primero en la fuente. Se
   reparte su lugar A, B, C, D, A… en el orden de la huella del texto: parejo y
   siempre igual (correrlo dos veces da lo mismo). */
function quiz(n, preguntas) {
  const lugar = new Map();
  preguntas.map((p) => p.p).sort((a, b) => (huella(a) < huella(b) ? -1 : 1)).forEach((t, i) => lugar.set(t, i % 4));
  return {
    id: "lc-quiz-" + String(n).padStart(2, "0"),
    preguntas: preguntas.map((p) => {
      const correcta = lugar.get(p.p) % (p.otras.length + 1);
      const opciones = p.otras.slice();
      opciones.splice(correcta, 0, p.ok);
      return { pregunta: p.p, opciones, correcta, explicacion: p.exp };
    }),
  };
}

function main() {
  const curso = JSON.parse(fs.readFileSync(CURSO, "utf8"));
  const items = banco();
  const preguntas = Object.assign({}, ...PREGUNTAS.map((f) => JSON.parse(fs.readFileSync(f, "utf8"))));
  const faltan = [];
  let n = 0, nEj = 0, nRep = 0, nPreg = 0;
  curso.bloques.forEach((bloque, b) => {
    bloque.lecciones.forEach((l) => {
      n += 1;
      const suyos = items.filter((x) => x.uso === "ejercicio" && x.leccion === n).sort((a, c) => a.n - c.n);
      if (suyos.length !== 4) faltan.push(`lección ${n}: ${suyos.length} ejercicios en el banco, no 4`);
      l.ejercicios = suyos.map((x, i) => ejercicio(x, "Ejercicio " + (i + 1)));
      nEj += l.ejercicios.length;
      const qs = preguntas[l.clave];
      if (!qs || qs.length < 4) faltan.push(`lección ${n} (${l.clave}): ${qs ? qs.length : 0} preguntas, hacen falta al menos 4`);
      else { l.quiz = quiz(n, qs); nPreg += qs.length; }
    });
    const rep = items.filter((x) => x.uso === "repaso" && x.nivel === b + 1).sort((a, c) => a.n - c.n);
    bloque.repaso = {
      titulo: "Repaso del nivel " + (b + 1),
      texto: "Doce posiciones de todo el nivel, mezcladas y sin decir de qué tema es cada una: como en una partida, " +
             "primero hay que reconocer la idea y después calcularla. Hazlo al terminar las 24 lecciones.",
      ejercicios: rep.map((x, i) => ejercicio(x, "Repaso " + (i + 1))),
    };
    nRep += rep.length;
  });
  const sobran = Object.keys(preguntas).filter((k) => !curso.bloques.some((bl) => bl.lecciones.some((l) => l.clave === k)));
  if (sobran.length) faltan.push("preguntas de claves que no son de ninguna lección: " + sobran.join(", "));
  if (faltan.length) { console.error("No se escribió nada:\n- " + faltan.join("\n- ")); process.exit(1); }
  fs.writeFileSync(CURSO, JSON.stringify(curso, null, 2) + "\n");
  console.log(`${path.relative(RAIZ, CURSO)}: ${nEj} ejercicios en ${n} lecciones, ${nRep} de repaso, ${nPreg} preguntas.`);
}

module.exports = { banco, lineaInglesa, quiz };
if (require.main === module) main();

/*! rev bfb5bbb0d2d82f9f */
