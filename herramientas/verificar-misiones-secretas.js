#!/usr/bin/env node
/* Misiones secretas y Volcanes: las reglas, sin navegador.

   Misiones (js/misiones-secretas.js):
     · el catálogo tiene las MISMAS misiones que reparte la base
       (repartir_misiones() en la última migración que la define): una misión
       que la base reparte y la página no conoce se ve como «—» y nunca se
       puede ganar, sin ningún error;
     · ninguna está cumplida en la posición de salida (se ganaría en la
       primera jugada);
     · cada una se cumple en una posición donde debe y no en otra donde no.
   Volcanes (Variantes.Volcanes en js/variantes-engines.js):
     · el primero hace erupción en la jugada 10 y se anuncia 4 antes;
     · la pieza del volcán se pierde, un rey en el volcán pierde, y un rey
       que el volcán deja atacado después de su propia jugada también;
     · al quemarse una torre se pierde ese enroque (si no, chess.js dejaría
       enrocar con una torre que ya no está);
     · la jugada escrita pasa por el volcán igual que la tocada.
   Ver «Misiones secretas» y «Volcanes» en docs/decisiones/juegos-y-torneos.md. */
const fs = require("fs");
const path = require("path");
const { Chess } = require("chess.js");

const RAIZ = path.join(__dirname, "..");
global.window = {};
global.Chess = Chess;
require(path.join(RAIZ, "js/variantes-engines.js"));
require(path.join(RAIZ, "js/misiones-secretas.js"));
const { MisionesSecretas, Variantes } = global.window;

let fallos = 0;
function ok(cond, msg, detalle) {
  if (cond) console.log("  ✓ " + msg);
  else { fallos += 1; console.log("  ✗ " + msg + (detalle !== undefined ? "  →  " + JSON.stringify(detalle) : "")); }
}

console.log("=== Misiones secretas ===");
const migraciones = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).filter((f) => f.endsWith(".sql")).sort();
let sql = null;
for (const f of migraciones) {
  const s = fs.readFileSync(path.join(RAIZ, "supabase/migraciones", f), "utf8");
  if (/function public\.repartir_misiones/.test(s)) sql = s;
}
ok(!!sql, "hay una migración que define repartir_misiones()");
const enLaBase = sql ? [...(sql.match(/unnest\(array\[([^\]]+)\]\)/) || [, ""])[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]) : [];
const enLaPagina = MisionesSecretas.CATALOGO.map((m) => m.id);
ok(enLaBase.length >= 2, "la base reparte al menos dos misiones distintas (" + enLaBase.length + ")");
ok(JSON.stringify(enLaBase.slice().sort()) === JSON.stringify(enLaPagina.slice().sort()),
  "la base y la página conocen las mismas misiones", { base: enLaBase, pagina: enLaPagina });

const salida = new Chess();
for (const m of MisionesSecretas.CATALOGO) {
  ok(!MisionesSecretas.cumple(m.id, salida, "w") && !MisionesSecretas.cumple(m.id, salida, "b"),
    "«" + m.titulo + "» no está cumplida en la posición de salida");
}

// [misión, color, FEN donde se cumple, FEN donde no]
const CASOS = [
  ["caballo_avanzado", "w", "rnbqkb1r/pppppppp/3N4/8/8/8/PPPPPPPP/R1BQKBNR b KQkq - 0 1", "rnbqkb1r/pppppppp/N7/8/8/8/PPPPPPPP/R1BQKBNR b KQkq - 0 1"],
  ["caballo_avanzado", "b", "rnbqkb1r/pppppppp/8/8/8/4n3/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "rnbqkb1r/pppppppp/8/8/4n3/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"],
  ["torre_septima", "w", "4k3/R7/8/8/8/8/8/4K3 b - - 0 1", "4k3/8/R7/8/8/8/8/4K3 b - - 0 1"],
  ["torre_septima", "b", "4k3/8/8/8/8/8/r7/4K3 w - - 0 1", "4k3/8/8/8/8/r7/8/4K3 w - - 0 1"],
  ["sin_alfiles", "w", "rn1qk1nr/pppppppp/8/8/8/8/PPPPPPPP/RNBQK1NR b KQkq - 0 1", "rnbqk1nr/pppppppp/8/8/8/8/PPPPPPPP/RNBQK1NR b KQkq - 0 1"],
  ["cazar_dama", "w", "rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1", "rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR b KQkq - 0 1"],
  ["peon_sexta", "w", "rnbqkbnr/pp1ppppp/2P5/8/8/8/PP1PPPPP/RNBQKBNR b KQkq - 0 1", "rnbqkbnr/pp1ppppp/8/2P5/8/8/PP1PPPPP/RNBQKBNR b KQkq - 0 1"],
  ["peon_sexta", "b", "rnbqkbnr/pp1ppppp/8/8/8/2p5/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "rnbqkbnr/pp1ppppp/8/8/2p5/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"],
  ["torres_dobladas", "w", "4k3/8/8/8/8/8/4R3/4RK2 b - - 0 1", "4k3/8/8/8/8/8/4P3/R3RK2 b - - 0 1"],
  ["torres_dobladas", "w", "4k3/8/8/8/8/4R3/8/4RK2 b - - 0 1", "4k3/8/8/8/8/4R3/4N3/4RK2 b - - 0 1"],
  ["sin_caballos", "b", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKB1R w KQkq - 0 1", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1"],
  ["rey_valiente", "w", "4k3/8/8/8/4K3/8/8/8 b - - 0 1", "4k3/8/8/8/8/4K3/8/8 b - - 0 1"],
  ["rey_valiente", "b", "8/8/8/4k3/8/8/8/4K3 w - - 0 1", "8/8/4k3/8/8/8/8/4K3 w - - 0 1"],
  ["centro", "w", "rnbqkbnr/ppp2ppp/8/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq - 0 1", "rnbqkbnr/ppp1pppp/8/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq - 0 1"],
  ["centro", "b", "rnbqkbnr/ppp2ppp/8/3pp3/8/8/PPP2PPP/RNBQKBNR w KQkq - 0 1", "rnbqkbnr/ppp2ppp/8/3pp3/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1"],
  ["ventaja_material", "w", "1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQk - 0 1", "rnbqkbnr/1ppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1"],
];
for (const [id, color, si, no] of CASOS) {
  const a = new Chess(si), b = new Chess(no);
  ok(a.fen().split(" ")[0] === si.split(" ")[0] && b.fen().split(" ")[0] === no.split(" ")[0], id + " (" + color + "): las posiciones de prueba se cargan");
  ok(MisionesSecretas.cumple(id, a, color), id + " (" + color + ") se cumple donde debe");
  ok(!MisionesSecretas.cumple(id, b, color), id + " (" + color + ") no se cumple donde no debe");
}
ok(!MisionesSecretas.cumple("no_existe", salida, "w"), "una misión desconocida no se da por cumplida");

console.log("\n=== Volcanes ===");
function jugar(volcanes, jugadas) {
  const e = Variantes.crear("volcanes");
  e.configurar({ volcanes });
  let r = null;
  for (const j of jugadas) {
    r = e.move({ from: j.slice(0, 2), to: j.slice(2, 4), promotion: j[4] });
    if (!r) throw new Error("jugada ilegal en la prueba: " + j);
  }
  return { e, r };
}
{
  const e = Variantes.crear("volcanes");
  e.configurar({ volcanes: ["e4", "d5"] });
  const p = e.proximo();
  ok(p && p.casilla === "e4" && p.faltan === 10 && !p.anunciado, "al empezar, el primer volcán es el de la lista y falta para anunciarlo", p);
  ok(!e.marca("e4"), "y todavía no se marca en el tablero");
}
{
  const { e, r } = jugar(["e4", "d5"], ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6"]);
  const p = e.proximo();
  ok(p.anunciado && p.faltan === 4, "a 4 jugadas de la erupción, el volcán se anuncia", p);
  const m = e.marca("e4");
  ok(m && m.emoji === "🌋" && m.cuenta === "4" && /dentro de 4 jugadas/.test(m.texto), "y la casilla lo dice escrito (no solo con color)", m);
  ok(!r.erupcion, "antes de la jugada 10 no hay erupción");
}
{
  const { e, r } = jugar(["e4", "d5"], ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "d2d3", "f8c5", "b1c3", "d7d6"]);
  ok(r.erupcion && r.erupcion.casilla === "e4" && r.erupcion.pieza && r.erupcion.pieza.type === "p", "en la jugada 10 hace erupción y se lleva la pieza", r.erupcion);
  ok(!e.game.get("e4"), "la casilla queda vacía");
  ok(/🌋e4×P$/.test(r.san), "la planilla lo anota («d6 🌋e4×P»)", r.san);
  ok(!r.gameOver, "y la partida sigue");
  ok(e.proximo().casilla === "d5" && e.proximo().faltan === 6, "el siguiente es el segundo de la lista, 6 jugadas después", e.proximo());
  ok(e.marca("e4") && e.marca("e4").emoji === "💥", "la casilla que hizo erupción queda marcada un momento");
}
{
  const { r } = jugar(["e1"], ["e2e4", "e7e5", "h2h3", "h7h6", "a2a3", "a7a6", "b2b3", "b7b6", "g2g3", "g7g6"]);
  ok(r.gameOver && r.result === "black" && r.erupcion.rey === "volcan", "un rey en el volcán: pierde su bando", r);
}
{
  const { r } = jugar(["d7"], ["e2e4", "e7e5", "f1b5", "h7h6", "h2h3", "h6h5", "a2a3", "g7g6", "b2b3", "g6g5"]);
  ok(r.gameOver && r.result === "white" && r.erupcion.rey === "expuesto", "el volcán le quita al rey negro su tapón justo después de su jugada: pierde", r);
}
{
  const { e } = jugar(["h1"], ["e2e4", "e7e5", "h2h3", "h7h6", "a2a3", "a7a6", "b2b3", "b7b6", "g2g3", "g7g6"]);
  ok(e.game.fen().split(" ")[2] === "Qkq", "al quemarse la torre de h1, las blancas pierden el enroque corto", e.game.fen());
}
{
  const e = Variantes.crear("volcanes");
  e.configurar({ volcanes: ["e4"] });
  for (const j of ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "d2d3", "f8c5", "b1c3"]) e.move({ from: j.slice(0, 2), to: j.slice(2) });
  const r = e.moveText("d6");
  ok(r && r.erupcion && r.erupcion.casilla === "e4" && !e.game.get("e4"), "la jugada escrita también hace erupción", r);
  ok(e.moveText("Rf9") === null, "y lo que no es jugada no mueve nada");
}
{
  const s = Variantes.Volcanes.sorteo(), g = s.volcanes;
  ok(g.length >= 4 && g.every((x) => x.length === 4 && new Set(x).size === 4 && x.every((c) => /^[a-h][3-6]$/.test(c))),
    "el sorteo da erupciones de 4 casillas distintas del medio del tablero", g);
  ok(g.every((x, k) => !x.some((c) => g[(k + 1) % g.length].includes(c))), "dos erupciones seguidas (también la última y la primera) no comparten casilla", g);
  ok(s.lava.length === g.length && s.lava.every((n) => n === 2 || n === 4), "cada erupción deja lava 2 o 4 medias jugadas (1 o 2 turnos de cada uno)", s.lava);
  ok(new Set(Array.from({ length: 30 }, () => Variantes.Volcanes.sorteo().lava.join())).size > 1, "y la lava sale al azar, no siempre igual");
}

console.log("\n=== Volcanes: 4 a la vez y lava ===");
const DIEZ = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "d2d3", "f8c5", "b1c3", "d7d6"];
function jugarLava(estado, jugadas) {
  const e = Variantes.crear("volcanes");
  e.configurar(estado);
  let r = null;
  for (const j of jugadas) {
    r = e.move({ from: j.slice(0, 2), to: j.slice(2, 4), promotion: j[4] });
    if (!r) throw new Error("jugada ilegal en la prueba: " + j);
  }
  return { e, r };
}
{
  const e = Variantes.crear("volcanes");
  e.configurar({ volcanes: [["e4", "c4", "f3", "a5"], ["d5", "h6", "b3", "g4"]], lava: [2, 4] });
  for (const j of DIEZ.slice(0, 6)) e.move({ from: j.slice(0, 2), to: j.slice(2) });
  const p = e.proximo();
  ok(p.anunciado && p.casillas.join() === "e4,c4,f3,a5", "se anuncian los 4 volcanes juntos", p);
  ok(["e4", "c4", "f3", "a5"].every((c) => e.marca(c) && e.marca(c).emoji === "🌋"), "y las 4 casillas se marcan con 🌋");
}
{
  const { e, r } = jugarLava({ volcanes: [["e4", "c4", "f3", "a5"], ["d5", "h6", "b3", "g4"]], lava: [2, 4] }, DIEZ);
  ok(r.erupcion && r.erupcion.casillas.length === 4, "en la jugada 10 hacen erupción los 4", r.erupcion);
  ok(!e.game.get("e4") && !e.game.get("c4") && !e.game.get("f3"), "y se llevan todas las piezas que estaban ahí (peón, alfil y caballo)", e.game.fen());
  ok(r.san === "d6 🌋e4×P,c4×A,f3×C,a5", "la planilla anota una erupción con sus 4 casillas", r.san);
  const l = e.lavaActiva();
  ok(l && l.casillas.length === 4 && l.faltan === 2, "queda lava en las 4 casillas, por 2 medias jugadas", l);
  ok(e.marca("e4") && e.marca("e4").emoji === "🔥" && /no se puede poner ninguna pieza/.test(e.marca("e4").texto), "la casilla con lava lo dice escrito", e.marca("e4"));
  ok(!e.movesFrom("c3").some((m) => m.to === "e4") && e.move({ from: "c3", to: "e4" }) === null, "a la lava no se puede ir: ni la ofrece el tablero ni la acepta el motor");
  ok(e.moveText("Cxe4") === null && e.moveText("Ce4") === null, "tampoco escribiéndola");
  ok(e.movesFrom("c3").some((m) => m.to === "d5"), "el resto de las casillas sí");
  e.move({ from: "a2", to: "a3" });
  ok(e.lavaActiva() && e.lavaActiva().faltan === 1 && !e.movesFrom("c6").some((m) => m.to === "a5"), "a la jugada siguiente la lava sigue (le toca al otro)");
  e.move({ from: "a7", to: "a6" });
  ok(!e.lavaActiva() && e.movesFrom("c3").some((m) => m.to === "e4"), "con 2 medias jugadas, la lava se enfría y la casilla se vuelve a usar");
}
{
  const { e } = jugarLava({ volcanes: [["e4", "c4", "f3", "a5"]], lava: [4] }, DIEZ.concat(["a2a3", "a7a6"]));
  ok(e.lavaActiva() && e.lavaActiva().faltan === 2 && !e.movesFrom("c3").some((m) => m.to === "e4"), "con lava de 4 medias jugadas, a las 2 todavía no se puede pisar");
  e.move({ from: "h2", to: "h3" }); e.move({ from: "h7", to: "h6" });
  ok(!e.lavaActiva() && e.movesFrom("c3").some((m) => m.to === "e4"), "y a las 4 ya sí");
}
{
  // Ta1+ y la única salida del rey (g2) es lava: mate, aunque chess.js no lo sepa.
  const mate = (lava) => {
    const e = Variantes.crear("volcanes");
    e.configurar({ volcanes: [["g2", "c4", "d4", "e4"]], lava: [lava] });
    e.load("2k5/r7/8/8/8/8/5P1P/7K b - - 0 5");
    return e.move({ from: "a7", to: "a1" });
  };
  const r = mate(2);
  ok(r.gameOver && r.result === "black" && /#$/.test(r.san), "un rey en jaque cuya única salida es la lava está mateado", r);
  const sin = mate(0);
  ok(!sin.gameOver && /\+$/.test(sin.san), "sin lava, la misma jugada es solo jaque", sin);
}
{
  // La lava tapa el paso: Tb8-a8 «da jaque» por la columna a, pero a4 queda con lava.
  const e = Variantes.crear("volcanes");
  e.configurar({ volcanes: [["a4", "b3", "d4", "g5"]], lava: [4] });
  e.load("1r5k/8/8/8/8/8/1P6/K2R2N1 b - - 0 5");
  const r = e.move({ from: "b8", to: "a8" });
  ok(r && !/[+#]/.test(r.san) && !e.inCheck(), "un jaque por detrás de la lava no es jaque: la lava lo tapa", r && r.san);
  const torre = e.movesFrom("d1").map((m) => m.to);
  ok(torre.includes("d3") && !torre.includes("d4") && !torre.includes("d5") && !torre.includes("d8"), "la torre no cruza la lava", torre);
  ok(e.move({ from: "d1", to: "d8" }) === null && e.moveText("Td8") === null, "ni con clic ni escribiéndola");
  ok(e.movesFrom("b2").length === 0, "el peón no avanza dos por encima de la lava (b3)", e.movesFrom("b2"));
  ok(e.movesFrom("a1").some((m) => m.to === "a2"), "el rey puede ir a a2: la torre no lo ataca a través de la lava");
  ok(e.movesFrom("g1").some((m) => m.to === "h3") && e.movesFrom("g1").some((m) => m.to === "f3"), "el caballo salta, como siempre");
  const r2 = e.move({ from: "d1", to: "d3" });
  ok(r2 && !e.game.get("a4") && !e.game.get("b3") && e.game.get("d3"), "la jugada se hace y la lava no deja piezas en el tablero de verdad", e.game.fen());
}
{
  /* La lava de e5 tapa al rey negro de la torre de e3 y se enfría después de
     la próxima jugada. Antes no pasaba nada y las blancas podían «tomar» al
     rey: chess.js se caía sin rey y la jugada no llegaba a la base (el CI del
     19/12/2026, en verificar-partidas-modalidades). */
  const ESTADO = { volcanes: [["a6", "b6", "c6", "d6"], ["e5", "a5", "h3", "d4"]], lava: [2, 2] };
  const en = (fen, lava) => { const e = Variantes.crear("volcanes"); e.configurar(Object.assign({}, ESTADO, lava ? { lava } : {})); e.load(fen); return e; };
  const NEGRAS = "rnbqkbn1/1ppp3r/5p2/2P2Ppp/PP6/N3R3/3PP1PP/2BQKBNR b Kq - 4 9";
  const e = en(NEGRAS);
  ok(e.lavaActiva() && e.lavaActiva().faltan === 1 && !e.inCheck(), "con la lava en medio el rey no está en jaque, y a la lava le queda una jugada", e.lavaActiva());
  const r = e.move({ from: "h7", to: "h8" });
  ok(r.gameOver && r.result === "white" && r.motivo === "lava", "si la lava que tapaba al rey se enfría justo después de su jugada, ese bando pierde", r);
  const tapa = en(NEGRAS).move({ from: "f8", to: "e7" });
  ok(tapa && !tapa.gameOver && tapa.motivo === null, "si con esa jugada lo tapa, la partida sigue", tapa);
  const dura = en(NEGRAS, [2, 4]).move({ from: "h7", to: "h8" });
  ok(dura && !dura.gameOver, "y si la lava todavía no se enfría, también", dura);
  // Una partida que ya había quedado así: ninguna jugada revienta.
  const BLANCAS = "rnbqkbn1/1ppp3r/5p2/2P2Ppp/PP6/N3R3/3PP1PP/2BQKBNR w Kq - 4 10";
  const caidas = [];
  let toma = null;
  for (const f of "abcdefgh") for (let n = 1; n <= 8; n++) {
    const p = en(BLANCAS).get(f + n);
    if (!p || p.color !== "w") continue;
    for (const m of en(BLANCAS).movesFrom(f + n)) {
      try { const x = en(BLANCAS).move(m); if (m.to === "e8") toma = x; } catch (err) { caidas.push(m.from + m.to + ": " + err.message); }
    }
  }
  ok(!caidas.length, "en una partida que ya quedó así, ninguna jugada hace caer el motor", caidas);
  ok(toma && toma.gameOver && toma.result === "white", "y tomar al rey la termina", toma);
}
{
  const { r } = jugarLava({ volcanes: [["e1", "e8", "c4", "d4"]], lava: [2] }, ["e2e4", "e7e5", "h2h3", "h7h6", "a2a3", "a7a6", "b2b3", "b7b6", "g2g3", "g7g6"]);
  ok(r.gameOver && r.result === "draw" && r.erupcion.rey === "volcan", "si caen los dos reyes en volcanes, tablas", r);
}
{
  const e = Variantes.crear("volcanes");
  e.configurar({ volcanes: ["e4", "d5"] });
  for (const j of DIEZ) e.move({ from: j.slice(0, 2), to: j.slice(2) });
  ok(!e.lavaActiva() && e.movesFrom("c3").some((m) => m.to === "e4") && e.marca("e4").emoji === "💥", "una partida de antes (casillas sueltas) sigue con su regla: un volcán y sin lava");
}

console.log(fallos ? `\n${fallos} fallo(s).` : "\nTodo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
