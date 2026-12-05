/* Comprueba las sesiones de entrenamiento de los libros que arma
 * herramientas/libros-planes.js.
 *
 * Sin navegador ni red: arma los planes en memoria (el mismo armar() que
 * escribe el SQL) y revisa lo que se rompe callado, delante de la clase:
 *
 *  1. UNA POSICIÓN QUE LA CLASE EN VIVO RECHAZA: se corre la regla de
 *     js/posicion-valida.js, cargada tal cual, sobre cada posición.
 *  2. UNA SOLUCIÓN QUE NO SE PUEDE JUGAR: la de cada chuleta se juega con
 *     chess.js, jugada por jugada, y lo que promete mate tiene que serlo.
 *     Tampoco puede quedar cortada por el tope de 500 caracteres.
 *  3. UNA LECCIÓN QUE NO ES LA QUE DICE: el número de cada renglón «leccion»
 *     se vuelve a contar en el HTML del curso, como la clase en vivo
 *     (detallesDeLeccion de js/sesion.js), y el título tiene que coincidir.
 *     Contado de otra forma, se abre la lección de al lado sin ningún error.
 *  4. UNA SESIÓN INCOMPLETA: cada sesión trae su guion, calentamiento (3),
 *     la idea, práctica guiada (2 o más), individual (3 o más), juego temático
 *     y cierre; y ningún calentamiento se repite entre sesiones.
 *  5. Planes vacíos, títulos repetidos, el orden con huecos y los topes de la
 *     base (título 200, chuleta 500, nota 2000).
 *
 * Uso:  node herramientas/verificar-libros-planes.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const Chess = require(path.join(RAIZ, "node_modules", "chess.js")).Chess;
const { armar, MARCA, PROFESOR_ID, PROFESORES } = require("./libros-planes");

global.window = {};
global.Chess = Chess;
require(path.join(RAIZ, "js", "posicion-valida.js"));
const PosicionValida = global.window.PosicionValida;

const A_INGLES = { R: "K", D: "Q", T: "R", A: "B", C: "N" };
const aIngles = (san) => String(san).replace(/[RDTAC]/g, (m) => A_INGLES[m]);

let fallos = 0;
const mal = (msg) => { if (fallos < 60) console.log("  ✗ " + msg); fallos += 1; };

const { planes, sinLeccion } = armar();
sinLeccion.forEach((s) => mal("lección que no está en el HTML del curso: " + s));

// ------------------------------------------------------------------ 5
console.log("=== Los planes ===");
console.log("  " + planes.length + " planes · " + planes.reduce((n, p) => n + p.items.length, 0) + " renglones");
if (planes.length < 300) mal("se esperaban más de 300 planes y salieron " + planes.length);
const titulos = new Set();
planes.forEach((p) => {
  if (!p.items.length) mal("plan sin renglones: " + p.titulo);
  if (titulos.has(p.titulo)) mal("dos planes con el mismo título: " + p.titulo);
  titulos.add(p.titulo);
  if (!p.titulo.endsWith(" " + MARCA)) mal("sin la marca " + MARCA + ": " + p.titulo);
  if (p.titulo.length > 200) mal("título de más de 200: " + p.titulo);
  p.items.forEach((it, i) => {
    if (it.orden !== i) mal("orden con huecos en " + p.titulo);
    if (it.titulo.length > 200) mal("renglón con título largo en " + p.titulo);
    if (it.tipo === "posicion" && !it.fen) mal("posición sin FEN en " + p.titulo);
    if (it.pregunta && it.pregunta.length > 500) mal("chuleta de más de 500 en " + p.titulo + ": " + it.titulo);
    if (it.tipo === "nota" && (!it.nota || it.nota.length > 2000)) mal("nota vacía o de más de 2000 en " + p.titulo + ": " + it.titulo);
  });
});
if (!fallos) console.log("  ✓ ninguno vacío ni repetido, todos con su marca, su orden y dentro de los topes");

// ------------------------------------------------------------------ 1
console.log("\n=== Las posiciones, contra la regla de la clase en vivo ===");
const posiciones = [];
planes.forEach((p) => p.items.forEach((it) => { if (it.tipo === "posicion") posiciones.push({ p, it }); }));
let rechazadas = 0;
posiciones.forEach(({ p, it }) => {
  const motivo = PosicionValida.motivo(it.fen);
  if (motivo) { rechazadas += 1; mal("la clase en vivo la rechazaría (" + motivo + "): " + p.titulo + " / " + it.titulo); }
  const c = new Chess();
  if (!c.load(it.fen) || !c.moves().length) { rechazadas += 1; mal("sin jugadas o no carga: " + p.titulo + " / " + it.titulo); }
});
if (!rechazadas) console.log("  ✓ las " + posiciones.length + " posiciones pasan la regla del botón «Al tablero» y tienen jugadas");

// ------------------------------------------------------------------ 2
console.log("\n=== La solución escrita en cada chuleta ===");
let jugadas = 0, soluciones = 0, mates = 0;
posiciones.forEach(({ p, it }) => {
  const m = (it.pregunta || "").match(/(?:Solución|Línea):\s*(.+?)(?:\s·\s|$)/);
  if (!m) return;
  const linea = m[1].trim();
  if (/…$/.test(linea) && !/\d…$/.test(linea)) { mal("solución cortada por el tope: " + p.titulo + " / " + it.titulo); return; }
  soluciones += 1;
  const c = new Chess();
  c.load(it.fen);
  let prometeMate = false;
  const pasos = linea.split(/\s+/).map((x) => x.replace(/^\d+(\.\.\.|…|\.)/, "")).filter((x) => x && !/^\d+\.*$/.test(x));
  for (const paso of pasos) {
    const san = aIngles(paso.replace(/[!?]+$/, ""));
    if (san.includes("#")) prometeMate = true;
    if (!c.move(san, { sloppy: true })) {
      mal("esa jugada no existe ahí (" + paso + "): " + p.titulo + " / " + it.titulo + "\n        fen: " + it.fen + "\n        solución: " + linea);
      return;
    }
    jugadas += 1;
  }
  if (prometeMate) { mates += 1; if (!c.in_checkmate()) mal("promete mate y no lo es: " + p.titulo + " / " + it.titulo); }
});
console.log("  ✓ " + soluciones + " soluciones jugadas con chess.js (" + jugadas + " jugadas); " + mates + " prometen mate y lo dan");
if (soluciones < posiciones.length * 0.8) mal("solo " + soluciones + " de " + posiciones.length + " posiciones traen una solución que se pueda jugar");

// ------------------------------------------------------------------ 3
console.log("\n=== Cada renglón de lección abre su lección ===");
const cache = {};
function leccionesComoLaClase(slug) {
  if (cache[slug]) return cache[slug];
  const html = fs.readFileSync(path.join(RAIZ, "cursos", "protegido", slug + ".html"), "utf8");
  const tokens = html.match(/<details\b[^>]*>|<\/details>|<summary\b[^>]*>[\s\S]*?<\/summary>/gi) || [];
  const out = [];
  let prof = 0, abierto = false;
  tokens.forEach((t) => {
    if (/^<details/i.test(t)) { prof += 1; abierto = prof === 1; return; }
    if (/^<\/details/i.test(t)) { prof -= 1; return; }
    if (abierto && prof === 1) {
      out.push(t.replace(/<span class="cp-sum">[\s\S]*?<\/span>/, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
      abierto = false;
    }
  });
  return (cache[slug] = out);
}
const normal = (t) => String(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/^\d+\.\s*/, "").replace(/[^a-z0-9ñ]+/g, " ").trim();
let lecciones = 0;
planes.forEach((p) => p.items.filter((it) => it.tipo === "leccion").forEach((it) => {
  lecciones += 1;
  const lista = leccionesComoLaClase(it.curso);
  const titulo = it.titulo.split("»: ").slice(1).join("»: ");
  const enHTML = lista[it.leccion];
  if (!enHTML || normal(enHTML) !== normal(titulo)) {
    mal("la lección " + (it.leccion + 1) + " de " + it.curso + " es «" + enHTML + "», no «" + titulo + "» (" + p.titulo + ")");
  }
}));
console.log("  ✓ " + lecciones + " renglones de lección, cada uno con el número que cuenta la clase en vivo");

// ------------------------------------------------------------------ 4
console.log("\n=== Cada sesión está completa ===");
const PARTES = ["Guion de la sesión", "1. Calentamiento", "2.", "3. Práctica guiada", "4. Práctica individual", "5. Juego temático", "6. Cierre"];
const calVistos = new Map();
let sesiones = 0;
planes.forEach((p) => {
  if (/Plan de entrenamiento/.test(p.titulo)) {
    if (!p.items.some((it) => /^Semana \d+/.test(it.titulo))) mal("plan de entrenamiento sin semanas: " + p.titulo);
    // Cada sesión que nombra tiene que existir.
    p.items.forEach((it) => (it.nota.match(/«([^»]+)»/g) || []).forEach((q) => {
      const t = q.slice(1, -1) + " " + MARCA;
      if (/ · /.test(q) && !titulos.has(t)) mal("el plan " + p.titulo + " nombra una sesión que no existe: " + q);
    }));
    return;
  }
  if (/^Peonita/.test(p.titulo)) return;   // los cuentos tienen su propio guion, de 45 minutos
  sesiones += 1;
  const notas = p.items.filter((it) => it.tipo === "nota").map((it) => it.titulo);
  PARTES.forEach((parte) => { if (!notas.some((t) => t.startsWith(parte))) mal("a " + p.titulo + " le falta «" + parte + "»"); });
  const cuenta = (k) => p.items.filter((it) => it.tipo === "posicion" && it.titulo.startsWith(k)).length;
  if (cuenta("Calentamiento") !== 3) mal(p.titulo + ": " + cuenta("Calentamiento") + " de calentamiento (van 3)");
  if (cuenta("Guiada") < 2) mal(p.titulo + ": práctica guiada con " + cuenta("Guiada"));
  if (cuenta("Individual") + cuenta("Test") < 3) mal(p.titulo + ": práctica individual con " + (cuenta("Individual") + cuenta("Test")));
  p.items.filter((it) => it.tipo === "posicion" && it.titulo.startsWith("Calentamiento")).forEach((it) => {
    if (calVistos.has(it.fen)) mal("calentamiento repetido en " + p.titulo + " y " + calVistos.get(it.fen));
    calVistos.set(it.fen, p.titulo);
  });
});
console.log("  ✓ " + sesiones + " sesiones con sus seis partes; " + calVistos.size + " calentamientos, ninguno repetido");

const libros = new Set(planes.map((p) => p.titulo.split(" · ")[0]));
["Rompe", "Ganar con poco", "Ideas", "Cambiar", "Estrategia final", "Partidas modelo", "Desequilibrios",
 "Una clase al día", "Mide tu fuerza N1", "Mide tu fuerza N2", "Mide tu fuerza N3", "Ponte a prueba",
 "Peonita", "Peonita y los trucos", "Peonita y el rey"].forEach((l) => {
  if (!libros.has(l)) mal("no salió ninguna sesión de «" + l + "»");
  if (!planes.some((p) => p.titulo.startsWith(l + " · Plan de entrenamiento"))) mal("«" + l + "» no tiene plan de entrenamiento");
});

// ------------------------------------------------------------------ 6
// A quiénes se siembra: el cargador cambia PROFESOR_ID por cada id, así que un
// id repetido sembraría dos veces lo mismo (el segundo borra al primero) y uno
// mal escrito no le llega a nadie, sin dar ningún error hasta la cuenta final.
console.log("\n=== A quiénes se les siembra ===");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ids = new Set();
const antes = fallos;
PROFESORES.forEach((p) => {
  if (!UUID.test(p.id)) mal("id de profe que no es un uuid: " + p.id + " (" + p.nombre + ")");
  if (ids.has(p.id)) mal("profe repetido: " + p.nombre);
  if (!p.nombre) mal("profe sin nombre: " + p.id);
  ids.add(p.id);
});
if (!ids.has(PROFESOR_ID)) mal("el Profe Oscar (PROFESOR_ID) no está en PROFESORES");
if (fallos === antes) console.log("  ✓ " + PROFESORES.length + " profes, sin repetir, con su uuid");

console.log(fallos ? "\n" + fallos + " fallo(s)." : "\nTodo bien: las sesiones de los libros se pueden dar tal cual.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
