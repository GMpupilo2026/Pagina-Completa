#!/usr/bin/env node
/* «Desequilibrios de material: 15 ejercicios», el cuestionario del profe
   Oscar (herramientas/cuestionario-desequilibrios.js).

   Lo que se rompe callado en un cuestionario con posiciones:
   - una FEN copiada mal: la pregunta habla de una posición y el tablero
     muestra otra. Acá cada FEN tiene que ser, carácter por carácter, la de la
     jugada de la partida del curso de la que sale
     (cursos/protegido/data/desequilibrios-de-material.json), y la correcta
     la jugada que se hizo en esa partida;
   - una opción ilegal o repetida, o mal pasada al español;
   - algo que el armador recortaría al guardarlo, o una posición que la clase
     en vivo no puede poner en el tablero (js/posicion-valida.js);
   - la correcta siempre en la misma letra;
   - que el SQL lo deje a nombre de otra cuenta.

       node herramientas/verificar-cuestionario-desequilibrios.js
*/
const fs = require("fs");
const path = require("path");
const { Chess } = require("chess.js");
const D = require("./cuestionario-desequilibrios.js");

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + (a.length > 120 ? a.slice(0, 117) + "…" : a));
}

// La parte pura del armador y la validación de la clase en vivo, las mismas de las páginas.
global.window = {};
global.Chess = Chess;
const raiz = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(raiz, "js", "cuestionario-editor.js"), "utf8");
const i0 = src.indexOf("window.Cuestionario"), j0 = src.indexOf("})();", i0) + 5;
eval(src.slice(i0, j0));
eval(fs.readFileSync(path.join(raiz, "js", "posicion-valida.js"), "utf8"));
const C = global.window.Cuestionario;
const PosicionValida = global.window.PosicionValida;

const curso = JSON.parse(fs.readFileSync(path.join(raiz, "cursos/protegido/data/desequilibrios-de-material.json"), "utf8"));
const c = D.cuestionario();

console.log("\n=== El cuestionario ===");
igual("15 preguntas", c.preguntas.length, 15);
igual("nivel avanzado, como el curso", c.nivel, "avanzado");
igual("el título cabe", c.titulo.length <= C.LARGO_TITULO, true);
igual("sin problemas para el armador", C.problemas(c), []);
igual("nada se recorta al guardarlo",
  c.preguntas.filter((p) => JSON.stringify(C.limpiar(p)) !== JSON.stringify(p)).map((p) => p.texto), []);
igual("ninguna pregunta se repite", new Set(c.preguntas.map((p) => p.texto)).size, c.preguntas.length);
igual("ninguna posición se repite", new Set(c.preguntas.map((p) => p.fen.split(" ")[0])).size, c.preguntas.length);
igual("los temas no se repiten (quince desequilibrios distintos)", new Set(D.EJERCICIOS.map((e) => e.tema)).size, 15);

console.log("\n=== Cada posición sale de una partida del curso ===");
const malFen = [], malJugada = [], invalidas = [], sinCurso = [];
D.EJERCICIOS.forEach((e) => {
  const g = curso.partidas[e.partida];
  if (!g || !g.claves.some((k) => k.ply === e.ply)) { sinCurso.push(e.partida + ":" + e.ply); return; }
  const fen = e.ply === 1 ? g.start_fen : g.moves[e.ply - 2].fen;
  if (fen !== e.fen) malFen.push(e.partida + ":" + e.ply);
  if (g.moves[e.ply - 1].san !== e.correcta) malJugada.push(e.partida + ": " + e.correcta + " ≠ " + g.moves[e.ply - 1].san);
  const m = PosicionValida.motivo(e.fen);
  if (m) invalidas.push(e.partida + ": " + m);
});
igual("cada una es un momento clave de su partida", sinCurso, []);
igual("la FEN es la de esa jugada", malFen, []);
igual("la correcta es la jugada de la partida", malJugada, []);
igual("la clase en vivo puede poner cada posición", invalidas, []);

console.log("\n=== Las opciones ===");
const ilegales = [], malEspanol = [], repetidas = [], sinMotor = [];
D.EJERCICIOS.forEach((e, i) => {
  const p = c.preguntas[i];
  const sans = [e.correcta].concat(e.otras);
  sans.forEach((s) => { if (!new Chess(e.fen).move(s)) ilegales.push(e.partida + ": " + s); });
  if (new Set(sans).size !== sans.length) repetidas.push(e.partida);
  if (p.opciones[p.correcta] !== D.espanol(e.correcta)) malEspanol.push(e.partida);
  if (p.opciones.some((o) => /^[NBQK]/.test(o))) malEspanol.push(e.partida + ": " + p.opciones.join(" "));
  if (!e.motor || !e.explicacion) sinMotor.push(e.partida);
});
igual("todas son legales", ilegales, []);
igual("ninguna se repite", repetidas, []);
igual("la correcta, en español y en su lugar", malEspanol, []);
igual("cada una con lo que dijo el motor y su explicación", sinMotor, []);
igual("el turno lo dice el texto", D.EJERCICIOS.filter((e) =>
  !e.texto.includes(e.fen.split(" ")[1] === "w" ? "Juegan las blancas" : "Juegan las negras")).map((e) => e.partida), []);
igual("cuatro opciones en cada una", c.preguntas.every((p) => p.opciones.length === 4), true);
const cuenta = [0, 0, 0, 0];
c.preguntas.forEach((p) => { cuenta[p.correcta] += 1; });
igual("cada letra es la correcta entre 2 y 6 veces", cuenta.every((n) => n >= 2 && n <= 6), true);
console.log("      (A, B, C, D: " + cuenta.join(", ") + ")");

console.log("\n=== El SQL ===");
const s = D.sql();
igual("a nombre de la cuenta «Profe Oscar»", s.includes("'" + D.PROFE_OSCAR + "'") && D.PROFE_OSCAR === "30761e7a-cb28-49f2-ba55-4b89de9e41d3", true);
igual("solo borra el suyo, con este título", (s.match(/delete from public\.cuestionarios where profesor_id = '[^']+' and titulo = '[^']+';/g) || []).length, 1);
const json = s.match(/, '(\[.*\])'::jsonb\);/s);
igual("las preguntas viajan tal cual", json ? JSON.parse(json[1].replace(/''/g, "'")) : null, c.preguntas);

if (fallos) { console.log("\n" + fallos + " comprobación(es) fallaron."); process.exit(1); }
console.log("\nTodo bien.");

/*! rev bfb5bbb0d2d82f9f */
