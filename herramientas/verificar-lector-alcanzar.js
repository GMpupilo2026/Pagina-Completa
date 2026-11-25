/* Verifica «ponerse al día» de js/lector-tablero.js (`alcanzar`): cuando a la
 * cámara que lee el tablero (Notara) se le escapan tres jugadas o más, tiene
 * que encontrar solas las que faltan, y NUNCA anotar una posición que no es.
 * Sin navegador: se toman partidas de maestros del repositorio, se saltan
 * jugadas y se le da al lector lo que vería la cámara (qué casillas tienen
 * pieza blanca, negra o nada). Ver «Notara se pone al día sola» en
 * docs/decisiones/juegos-y-torneos.md.
 *
 *   node herramientas/verificar-lector-alcanzar.js
 */
"use strict";
const { Chess } = require("chess.js");
const L = require("../js/lector-tablero.js").LectorTablero;
const maestros = require("./lib/partidas-maestros.js");

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const ok = JSON.stringify(hallado) === JSON.stringify(esperado);
  if (!ok) fallos++;
  console.log((ok ? "  ✓ " : "  ✗ ") + nombre + (ok ? "" : " — hallado " + JSON.stringify(hallado) + ", se esperaba " + JSON.stringify(esperado)));
}
function cierto(nombre, ok, detalle) {
  if (!ok) fallos++;
  console.log((ok ? "  ✓ " : "  ✗ ") + nombre + (detalle ? " (" + detalle + ")" : ""));
}

const SEGURA = new Float32Array(64).fill(1);
const piezas = (j) => j.fen().split(" ")[0];
const con = (sans, fen) => { const j = fen ? new Chess(fen) : new Chess(); sans.forEach((x) => j.move(x)); return j; };
// Lo que anota desde `antes` viendo la posición de `despues`: la posición a la que llega, o lo que devolvió.
function ponerse(antes, despues, seguridad, lectura) {
  const r = L.alcanzar(antes, lectura || L.esperada(despues), seguridad === undefined ? SEGURA : seguridad);
  if (!r || !r.jugadas) return r;
  const j = new Chess(antes.fen());
  return r.jugadas.every((x) => j.move(x)) ? { llega: piezas(j), jugadas: r.jugadas } : { ilegal: r.jugadas };
}

console.log("Las jugadas que arma el lector son las de chess.js");
{
  const partidas = maestros.leer(Chess).slice(0, 60);
  let posiciones = 0, faltan = 0, sobran = 0;
  for (const p of partidas) {
    const j = p.inicial ? new Chess(p.inicial) : new Chess();
    for (const san of p.sans) {
      const pos = [];
      for (let k = 0; k < 64; k++) { const x = j.get(L.casilla(k)); pos.push(!x ? "." : x.color === "w" ? x.type.toUpperCase() : x.type); }
      const mias = new Set(L.legales(pos, j.turn() === "w").map((m) => L.casilla(m.de) + L.casilla(m.a)));
      const suyas = j.moves({ verbose: true });
      posiciones++;
      for (const m of suyas) if (!mias.has(m.from + m.to)) faltan++;
      // De más solo puede haber un enroque o una captura al paso sin derecho:
      // eso el lector no lo sabe, y lo decide chess.js al anotar.
      const suyasSet = new Set(suyas.map((m) => m.from + m.to));
      for (const m of mias) {
        if (suyasSet.has(m)) continue;
        const t = j.get(m.slice(0, 2)).type, salto = Math.abs(m.charCodeAt(0) - m.charCodeAt(2));
        if (!(t === "k" && salto === 2) && !(t === "p" && salto === 1)) sobran++;
      }
      if (!j.move(san)) break;
    }
  }
  cierto("se miraron muchas posiciones de partidas de maestros", posiciones > 3000, posiciones + " posiciones");
  igual("no le falta ninguna jugada legal", faltan, 0);
  igual("no le sobra ninguna (salvo enroques y capturas al paso sin derecho)", sobran, 0);
}

console.log("\nSe escaparon tres jugadas o más");
{
  // La de la foto del torneo: la cámara entendió 1. d4 y no anotó nada más.
  const antes = con(["d4"]);
  const tres = con(["d4", "d5", "c4", "e6"]);
  igual("después de 1. d4, viendo 1… d5 2. c4 e6, llega a esa posición", (ponerse(antes, tres) || {}).llega, piezas(tres));
  const cuatro = con(["d4", "Nf6", "c4", "e6", "Nc3"]);
  igual("y viendo cuatro (1… Cf6 2. c4 e6 3. Cc3), también", (ponerse(antes, cuatro) || {}).llega, piezas(cuatro));
  /* Con 3… Ab4 más ya no anota sola, y está bien: peón en c4 y caballo en c3
   * se ve igual que caballo en c4 y peón en c3 (Cd2, c3, Cc4). Pregunta, y
   * la primera que ofrece es la corta, la que se jugó. */
  const cinco = con(["d4", "Nf6", "c4", "e6", "Nc3", "Bb4"]);
  const r5 = L.alcanzar(antes, L.esperada(cinco), SEGURA) || {};
  igual("si lo mismo se ve con otras piezas (c4 y Cc3, o Cc4 y c3), pregunta", [!!r5.dudas, !r5.jugadas], [true, true]);
  igual("y la primera que ofrece llega a la posición que hay", piezas(con(r5.dudas ? r5.dudas[0] : [], antes.fen())), piezas(cinco));
  const enroque = con(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"]);
  const despues = con(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "O-O", "Nf6", "d3"]);
  igual("con un enroque en el medio", (ponerse(enroque, despues) || {}).llega, piezas(despues));
  igual("las jugadas que devuelve son legales y van en un orden que se puede jugar", (ponerse(enroque, despues) || {}).jugadas.length, 3);
  // Una casilla dudosa (una pieza alta que tapa la de atrás) no lo impide.
  const lectura = L.esperada(tres).split(""); lectura[L.esperada(tres).indexOf(".", 20)] = "B";
  const seg = new Float32Array(64).fill(1); seg[L.esperada(tres).indexOf(".", 20)] = 0.1;
  igual("una casilla dudosa mal leída no lo impide", (ponerse(antes, tres, seg, lectura.join("")) || {}).llega, piezas(tres));
}

console.log("\nLo que no son jugadas no se anota");
{
  const j = con(["e4", "e5", "Nf3"]);
  // Un brazo encima: seis casillas vacías del medio se ven oscuras.
  const brazo = L.esperada(j).split("");
  ["a4", "b4", "c4", "d4", "c5", "d5"].forEach((c) => { brazo[(Number(c[1]) - 1) * 8 + "abcdefgh".indexOf(c[0])] = "N"; });
  igual("un brazo encima del tablero no inventa jugadas", L.alcanzar(j, brazo.join(""), SEGURA), null);
  igual("un tablero vacío tampoco", L.alcanzar(j, ".".repeat(64), SEGURA), null);
  // La cámara ve colores, no piezas: si dos posiciones se ven igual, pregunta.
  const dos = new Chess("4k3/8/8/8/8/8/8/R3K2R w - - 0 1");
  const a = con(["Rad1", "Kf7", "Rhf1"], dos.fen()), lect = L.esperada(a);
  const r = L.alcanzar(dos, lect, SEGURA);
  cierto("si lo mismo se ve con otras piezas en otro lugar, no anota sola: pregunta o espera", !r || !r.jugadas, JSON.stringify(r));
  igual("sin la seguridad de cada casilla solo vale lo exacto", L.alcanzar(j, brazo.join("")), null);
}

console.log("\nCon partidas de maestros, saltándose jugadas");
{
  const partidas = maestros.leer(Chess).filter((p) => p.sans.length > 30).slice(0, 60);
  const fens = partidas.map((p) => {
    const j = p.inicial ? new Chess(p.inicial) : new Chess(), f = [j.fen()];
    for (const san of p.sans.slice(0, 60)) { if (!j.move(san)) break; f.push(j.fen()); }
    return f;
  });
  let s = 7;
  const azar = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const medir = (salto, veces) => {
    const m = { bien: 0, mal: 0, pregunta: 0, nada: 0, peor: 0 };
    for (let i = 0; i < veces; i++) {
      const f = fens[Math.floor(azar() * fens.length)];
      const desde = Math.floor(azar() * (f.length - salto));
      const antes = new Chess(f[desde]), despues = new Chess(f[desde + salto]);
      const t = Date.now(), r = ponerse(antes, despues);
      m.peor = Math.max(m.peor, Date.now() - t);
      if (!r) m.nada++; else if (r.dudas) m.pregunta++; else if (r.llega === piezas(despues)) m.bien++; else m.mal++;
    }
    return m;
  };
  const m3 = medir(3, 200), m4 = medir(4, 200), m5 = medir(5, 200);
  const dice = (m) => m.bien + " bien, " + m.pregunta + " pregunta, " + m.nada + " sin anotar, " + m.mal + " mal; la más lenta, " + m.peor + " ms";
  igual("con 3 jugadas escapadas no anota ninguna posición que no es", m3.mal, 0);
  cierto("y se pone al día sola en más de 8 de cada 10", m3.bien >= 160, dice(m3));
  igual("con 4 tampoco anota ninguna que no es", m4.mal, 0);
  cierto("y se pone al día sola en más de la mitad", m4.bien >= 100, dice(m4));
  cierto("con 5, a lo sumo 2 de 200 mal", m5.mal <= 2, dice(m5));
  const m7 = medir(7, 60);
  igual("con 7 (más de lo que busca) no anota nada mal", m7.mal, 0);
}

console.log(fallos ? "\n" + fallos + " comprobaciones fallaron." : "\nTodo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
