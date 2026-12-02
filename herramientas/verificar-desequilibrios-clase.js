#!/usr/bin/env node
/* «Desequilibrios de material»: el plan de clase y el cuestionario del profe
   Oscar (herramientas/desequilibrios-clase.js).

   Lo que se rompe callado:
   - una FEN copiada mal: la pregunta habla de una posición y el tablero
     muestra otra. Acá cada posición se saca de la fila de Lichess (la FEN de
     antes y las jugadas) y la correcta tiene que ser la de la solución;
   - una posición que «es nueva» y en realidad ya estaba en el sitio (en un
     curso, un banco o un plan de arranque);
   - una opción ilegal o repetida, o mal pasada al español;
   - algo que el armador del cuestionario recortaría al guardarlo, un renglón
     del plan más largo de lo que admite la base, o una posición que la clase
     en vivo no puede poner en el tablero (js/posicion-valida.js);
   - la correcta siempre en la misma letra;
   - que el SQL lo deje a nombre de otra cuenta o borre algo más.

       node herramientas/verificar-desequilibrios-clase.js
*/
const fs = require("fs");
const path = require("path");
const { Chess } = require("chess.js");
const D = require("./desequilibrios-clase.js");

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + (a.length > 120 ? a.slice(0, 117) + "…" : a));
}

// La parte pura del armador y la validación de la clase en vivo: son archivos
// de este mismo repositorio, los mismos que cargan las páginas.
global.window = {};
global.Chess = Chess;
const raiz = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(raiz, "js", "cuestionario-editor.js"), "utf8");
const i0 = src.indexOf("window.Cuestionario"), j0 = src.indexOf("})();", i0) + 5;
eval(src.slice(i0, j0));
eval(fs.readFileSync(path.join(raiz, "js", "posicion-valida.js"), "utf8"));
const C = global.window.Cuestionario;
const PosicionValida = global.window.PosicionValida;

let c, plan;
try { c = D.cuestionario(); plan = D.plan(); } catch (err) {
  console.log("  ✗ no se pudo armar el plan ni el cuestionario: " + err.message); process.exit(1);
}
const E = D.EJERCICIOS;
const J = D.PARA_JUGAR;

console.log("\n=== Las posiciones ===");
igual("15 posiciones", E.length, 15);
igual("los temas no se repiten (quince desequilibrios distintos)", new Set(E.map((e) => e.tema)).size, 15);
igual("ningún ejercicio de Lichess se repite", new Set(E.map((e) => e.lichess.id)).size, 15);
const malas = [], invalidas = [], noLegal = [];
E.forEach((e) => {
  const jugadas = e.lichess.jugadas.split(" ");
  const g = new Chess(e.lichess.fen);
  for (const u of jugadas) {
    if (!g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })) { noLegal.push(e.lichess.id + ": " + u); break; }
  }
  const h = new Chess(D.posicion(e));
  const m = h.move(e.correcta);
  if (!m || m.from + m.to + (m.promotion || "") !== jugadas[1]) malas.push(e.lichess.id + ": " + e.correcta + " ≠ " + jugadas[1]);
  const motivo = PosicionValida.motivo(D.posicion(e));
  if (motivo) invalidas.push(e.lichess.id + ": " + motivo);
});
igual("la solución de Lichess es legal entera", noLegal, []);
igual("la correcta es la primera jugada de la solución", malas, []);
igual("la clase en vivo puede poner cada posición", invalidas, []);
igual("el texto dice quién juega", E.filter((e) => !e.texto.includes("Juegan las " + D.juegan(e))).map((e) => e.lichess.id), []);

console.log("\n=== Son nuevas: ninguna estaba ya en el sitio ===");
// Se busca el tablero de cada una (y el de antes de la jugada del rival) en
// todo lo que publica o siembra el repositorio, salvo estos dos archivos.
const tableros = new Map();
E.forEach((e) => {
  tableros.set(D.posicion(e).split(" ")[0], e.lichess.id);
  tableros.set(e.lichess.fen.split(" ")[0], e.lichess.id);
});
J.forEach((e) => tableros.set(e.lichess.fen.split(" ")[0], e.lichess.id));
// La salida del generador (herramientas/cuestionarios/, no se commitea) tampoco cuenta.
const propios = new Set([path.join(__dirname, "desequilibrios-clase.js"), __filename,
  path.join(__dirname, "cuestionarios", "desequilibrios.sql")]);
const yaEstaban = new Set();
function recorrer(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.name.startsWith(".") || f.name === "node_modules") continue;
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { recorrer(p); continue; }
    if (!/\.(js|json|html|sql|txt|pgn)$/.test(f.name) || propios.has(p)) continue;
    const t = fs.readFileSync(p, "utf8");
    for (const [tablero, id] of tableros) if (t.includes(tablero)) yaEstaban.add(id + " en " + path.relative(raiz, p));
  }
}
recorrer(raiz);
igual("ningún tablero aparece en otro archivo", [...yaEstaban], []);

console.log("\n=== El cuestionario ===");
igual("15 preguntas, nivel avanzado", [c.preguntas.length, c.nivel], [15, "avanzado"]);
igual("el título cabe", c.titulo.length <= C.LARGO_TITULO, true);
igual("sin problemas para el armador", C.problemas(c), []);
igual("nada se recorta al guardarlo",
  c.preguntas.filter((p) => JSON.stringify(C.limpiar(p)) !== JSON.stringify(p)).map((p) => p.texto), []);
const ilegales = [], malEspanol = [], repetidas = [], sinMotor = [];
E.forEach((e, i) => {
  const p = c.preguntas[i];
  const sans = [e.correcta].concat(e.otras);
  sans.forEach((s) => { if (!new Chess(D.posicion(e)).move(s)) ilegales.push(e.lichess.id + ": " + s); });
  if (new Set(sans).size !== 4) repetidas.push(e.lichess.id);
  if (p.opciones[p.correcta] !== D.espanol(e.correcta)) malEspanol.push(e.lichess.id);
  if (p.opciones.some((o) => /^[NBQK]/.test(o))) malEspanol.push(e.lichess.id + ": " + p.opciones.join(" "));
  if (!e.motor || !e.explicacion) sinMotor.push(e.lichess.id);
});
igual("todas las opciones son legales", ilegales, []);
igual("cuatro opciones distintas en cada una", repetidas, []);
igual("la correcta, en español y en su lugar", malEspanol, []);
igual("cada una con lo que dijo el motor y su explicación", sinMotor, []);
const cuenta = [0, 0, 0, 0];
c.preguntas.forEach((p) => { cuenta[p.correcta] += 1; });
igual("cada letra es la correcta entre 2 y 6 veces", cuenta.every((n) => n >= 2 && n <= 6), true);
console.log("      (A, B, C, D: " + cuenta.join(", ") + ")");

console.log("\n=== El plan de clase ===");
const pos = plan.items.filter((it) => it.tipo === "posicion");
igual("dos notas y veinte posiciones (15 + 5 para jugar)", [plan.items.length, pos.length], [22, 20]);
igual("el orden va de 1 en 1", plan.items.map((it) => it.orden), plan.items.map((_, i) => i + 1));
igual("las 15 primeras, las mismas del cuestionario", pos.slice(0, 15).map((it) => it.fen), c.preguntas.map((p) => p.fen));
igual("caben en la base (título 200, pregunta 500, nota 2000, FEN 120; notas del plan 4000)",
  plan.items.filter((it) => it.titulo.length > 200 || (it.pregunta || "").length > 500 ||
    (it.nota || "").length > 2000 || (it.fen || "").length > 120).map((it) => it.titulo).concat(plan.notas.length > 4000 ? ["notas"] : []), []);
igual("la chuleta de cada una empieza por la jugada correcta",
  E.filter((e, i) => !pos[i].nota.startsWith("Solución: ") || !pos[i].nota.includes(D.espanol(e.correcta))).map((e) => e.lichess.id), []);


console.log("\n=== Las cinco para jugar entre alumnos ===");
igual("5 posiciones, de temas distintos y que no repiten ninguna de las 15",
  [J.length, new Set(J.map((e) => e.tema)).size, J.filter((e) => E.some((x) => x.lichess.id === e.lichess.id)).length], [5, 5, 0]);
const malJ = [], partidaMal = [];
J.forEach((e) => {
  const m = PosicionValida.motivo(e.lichess.fen);
  if (m) malJ.push(e.lichess.id + ": " + m);
  // La línea que cuenta la chuleta tiene que ser la de la partida, jugada por jugada.
  const g = new Chess(e.lichess.fen);
  const sans = [];
  for (const u of e.lichess.jugadas.split(" ")) {
    const mv = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (!mv) { partidaMal.push(e.lichess.id + ": " + u + " no es legal"); return; }
    sans.push(D.espanol(mv.san));
  }
  const texto = e.partida.replace(/(^|\s)\d+\.(\.\.)?/g, " ").replace(/[!?]/g, "");
  let desde = 0;
  for (const s of sans) {
    const k = texto.indexOf(s, desde);
    if (k < 0) { partidaMal.push(e.lichess.id + ": falta " + s); break; }
    desde = k + s.length;
  }
});
igual("la clase en vivo puede poner cada posición", malJ, []);
igual("la chuleta cuenta la partida tal cual, en orden", partidaMal, []);
igual("el motor las ve parejas: la mejor entre −0,5 y +0,5",
  J.filter((e) => { const v = parseFloat(e.motor.split(" ")[1].replace("−", "-")); return !(Math.abs(v) <= 0.5); }).map((e) => e.lichess.id), []);
const jugar = plan.items.filter((it) => it.tipo === "posicion" && it.titulo.startsWith("Para jugar "));
igual("van al final del plan, con su nota antes, y no al cuestionario",
  [plan.items.length, jugar.length, plan.items[plan.items.length - 6].tipo,
   c.preguntas.filter((p) => J.some((e) => e.lichess.fen === p.fen)).length], [22, 5, "nota", 0]);
igual("cada una pregunta qué bando es más fácil y dice quién empieza",
  jugar.filter((it, i) => !/más fácil/.test(it.pregunta) ||
    !it.pregunta.includes("Empiezan las " + (J[i].lichess.fen.split(" ")[1] === "w" ? "blancas" : "negras"))).map((it) => it.titulo), []);

console.log("\n=== El SQL ===");
const s = D.sql();
igual("a nombre de la cuenta «Profe Oscar»", D.PROFE_OSCAR === "30761e7a-cb28-49f2-ba55-4b89de9e41d3" &&
  !/'(?!30761e7a)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'/.test(s), true);
igual("solo borra lo suyo, por título", (s.match(/^delete from public\.\w+ where profesor_id = '[^']+' and titulo = '[^']+';$/gm) || []).length, 2);
const json = s.match(/, '(\[.*?\])'::jsonb\);/s);
igual("las preguntas viajan tal cual", json ? JSON.parse(json[1].replace(/''/g, "'")) : null, c.preguntas);

if (fallos) { console.log("\n" + fallos + " comprobación(es) fallaron."); process.exit(1); }
console.log("\nTodo bien.");

/*! rev bfb5bbb0d2d82f9f */
