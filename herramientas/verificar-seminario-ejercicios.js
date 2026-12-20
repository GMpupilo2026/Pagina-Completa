#!/usr/bin/env node
/* Los casos y las prácticas del Aula de Arbitraje que se lanzan en la sala de
 * seminario (js/arbitro-seminario/ejercicios.js), y las imágenes del examen.
 * Ver «La sala de seminario de arbitraje» en docs/decisiones/permisos-y-roles.md.
 *
 * Lo que se rompe acá se rompe CALLADO:
 *  - la solución viaja con la pregunta y cualquiera la lee antes de contestar;
 *  - quien contesta exactamente la solución sale «mal» (o al revés);
 *  - un ejercicio pasa el tope que pone la base y no se puede lanzar;
 *  - una secuencia que no se puede recorrer, o una posición ilegal.
 *
 * Uso:  node herramientas/verificar-seminario-ejercicios.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Chess } = require("chess.js");
const RAIZ = path.join(__dirname, "..");
let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a.slice(0, 1500)); fallos++; } else console.log("  ✓ " + nombre);
}
const c = { console, Chess };
c.window = c; c.self = c;
vm.createContext(c);
const correr = (f) => vm.runInContext(fs.readFileSync(path.join(RAIZ, f), "utf8"), c);
const fuente = fs.readFileSync(path.join(RAIZ, "js/arbitro-seminario/ejercicios.js"), "utf8");
correr("js/aula-arbitraje/ajuste.js");
correr("js/arbitro-seminario/ejercicios.js");
// Los mismos archivos que baja la página.
const archivos = [...fuente.matchAll(/"(js\/[a-z0-9\/-]+\.js)"/g)].map((m) => m[1]);
archivos.forEach(correr);
correr("js/arbitro-seminario/contenido.js");
const S = c.SeminarioEjercicios, L = S.todos(c), D = c.AULA_CONTENIDO;

console.log("\nLos ejercicios");
const pasos = c.AULA_CASOS_REALES.reduce((n, x) => n + x.pasos.length, 0);
igual("están todos: casos, casos reales, repeticiones y preguntas", L.length, D.casos.length + pasos + D.repeticiones.length + D.preguntas.length);
igual("ningún id repetido, y caben con su sufijo (80)", [new Set(L.map((x) => x.id)).size === L.length, L.every((x) => x.id.length <= 66)], [true, true]);
igual("ninguno pasa los topes de la base", L.filter((x) => JSON.stringify(x.pregunta).length > 35000 || JSON.stringify(x.solucion).length > 35000 || !x.pregunta.texto || x.pregunta.texto.length > 1000 ||
  !(x.pregunta.campos ? x.pregunta.campos.length >= 1 && x.pregunta.campos.length <= 60 && !x.pregunta.opciones : x.pregunta.opciones.length >= 2 && x.pregunta.opciones.length <= 6)).map((x) => x.id), []);
const PERMITIDAS = ["tipo", "titulo", "detalle", "escena", "texto", "opciones", "fen", "pie", "secuencia", "reloj", "tabla", "ayuda", "campos", "video"];
igual("la pregunta no lleva la respuesta", L.filter((x) => Object.keys(x.pregunta).some((k) => !PERMITIDAS.includes(k)) || (x.pregunta.secuencia && Object.keys(x.pregunta.secuencia).some((k) => !["fen", "jugadas"].includes(k))) ||
  (x.pregunta.campos || []).some((k) => Object.keys(k).some((z) => !["id", "grupo", "etiqueta", "tipo", "opciones", "sinRepetir", "ancho"].includes(z)))).map((x) => x.id), []);
igual("la opción buena existe", L.filter((x) => x.pregunta.opciones && !(x.correcta >= 0 && x.correcta < x.pregunta.opciones.length)).map((x) => x.id), []);
igual("todo va como texto, sin etiquetas HTML", L.filter((x) => /<\/?[a-z][^>]*>|&[a-z]+;/i.test(JSON.stringify([x.pregunta, x.solucion]))).map((x) => x.id), []);

console.log("\nCorregir");
const malCorregidos = [], regalados = [];
L.filter((x) => x.pregunta.campos).forEach((x) => {
  x.solucion.alternativas.forEach((a) => {
    const usados = {}, d = {};
    x.pregunta.campos.forEach((k) => {
      const e = a.valores[k.id];
      if (k.tipo === "elige") { const v = [].concat(e.v).find((z) => !k.sinRepetir || !usados[z]); usados[v] = true; d[k.id] = v; }
      else d[k.id] = S.textoEsperado(k, e);
    });
    if (!S.corregir(x.pregunta, d, x.solucion).ok) malCorregidos.push(x.id + " " + a.nombre);
    // Un solo campo cambiado ya no está bien.
    const k = x.pregunta.campos.find((z) => z.tipo !== "elige");
    if (S.corregir(x.pregunta, Object.assign({}, d, { [k.id]: "" }), x.solucion).ok) regalados.push(x.id);
  });
  if (S.corregir(x.pregunta, {}, x.solucion).bien) regalados.push(x.id + " (en blanco)");
});
igual("contestar exactamente cada solución sale bien", malCorregidos, []);
igual("en blanco, o con un dato de menos, no sale bien", regalados, []);

console.log("\nPosiciones");
igual("cada secuencia se recorre entera", L.filter((x) => x.pregunta.secuencia).map((x) => [x.id, S.posiciones(x.pregunta.secuencia).falla]).filter((x) => x[1]), []);
const legal = (f) => { const v = new Chess().validate_fen(f); if (!v.valid) return false; const p = f.split(" "); p[1] = p[1] === "w" ? "b" : "w"; p[3] = "-"; const h = new Chess(); return !(h.load(p.join(" ")) && h.in_check()); };
igual("cada diagrama es legal", L.filter((x) => x.pregunta.fen && !legal(x.pregunta.fen)).map((x) => x.id), []);

console.log("\nLas imágenes del examen");
correr("js/arbitro-seminario/ilustraciones.js");
const I = c.SeminarioIlustraciones, ex = c.SEMINARIO_CONTENIDO.examen;
igual("cada pregunta tiene su imagen", ex.filter((q) => !q.imagen || !I.conoce(q.imagen)).map((q) => q.texto), []);
igual("cada imagen dice qué muestra", ex.filter((q) => !q.imagen || !q.imagen.alt || q.imagen.alt.length < 10).map((q) => q.texto), []);
igual("los tableros son legales", ex.filter((q) => q.imagen && q.imagen.fen && !legal(q.imagen.fen)).map((q) => q.texto), []);
const ahogado = ex.find((q) => /^Ahogado/.test(q.texto));
igual("el ahogado está ahogado", new Chess(ahogado.imagen.fen).in_stalemate(), true);
const enrocar = ex.find((q) => /toca primero la torre/.test(q.texto));
igual("en la del enroque, el enroque es legal", new Chess(enrocar.imagen.fen).moves().includes("O-O"), true);
const mate = ex.find((q) => /única jugada daría mate/.test(q.texto));
{ const g = new Chess(mate.imagen.fen), ms = g.moves({ square: mate.imagen.pieza, verbose: true }); if (ms[0]) g.move(ms[0]); igual("la pieza tocada tiene una sola jugada, y es mate", [ms.length, g.in_checkmate(), new Chess(mate.imagen.fen).moves().length > 5], [1, true, true]); }

console.log(fallos ? `\n✗ ${fallos} comprobaciones fallaron.` : "\nLos ejercicios de la sala están bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
