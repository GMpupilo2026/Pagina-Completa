/* Comprueba herramientas/planillas-transcribir.js: de lo leído en la foto de las planillas de una mesa
 * (celda por celda) al PGN, y de ahí al SQL que lo manda a Pareo Integral con la función de «Aprobar y
 * publicar». Sin navegador ni red: lo escrito es el de una mesa de verdad (lib/planillas-reales.js, solo
 * las jugadas) con nombres de prueba, en una carpeta temporal.
 *
 *   - arma el PGN de cada mesa, con el resultado oficial y sin las marcas de duda;
 *   - avisa lo que hay que mirar a mano: una partida que se corta, un mate que no cuadra con el
 *     resultado oficial, una mesa sin resultado;
 *   - el SQL llama a la función con el torneo, la ronda y la mesa, con la sesión de quien organiza, de a
 *     doce partidas por archivo, y no se arma para un torneo que no es de Pareo ni con un id mal escrito;
 *   - la huella de una partida no cambia si Pareo le quita los encabezados (es lo que se compara después
 *     de publicar), y sí cambia con una sola jugada distinta.
 *
 * Uso: node herramientas/verificar-planillas-transcribir.js
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Chess } = require("chess.js");
const PT = require("./planillas-transcribir.js");
const PR = require("./lib/planillas-reales.js");

let fallos = 0, pruebas = 0;
function ok(nombre, cond, detalle) {
    pruebas++;
    if (cond) { console.log("  ✓ " + nombre); return; }
    fallos++;
    console.log("  ✗ " + nombre + (detalle ? "\n      " + String(detalle).slice(0, 500) : ""));
}
const callado = (f) => { const log = console.log; console.log = () => {}; try { return f(); } finally { console.log = log; } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "planillas-"));
const entradas = path.join(dir, "entradas"), salida = path.join(dir, "salida");
fs.mkdirSync(entradas);
const TNR = "p" + "0123456789abcdef".repeat(2), ORGANIZA = "11111111-2222-4333-8444-555555555555";
const base = { tnr: TNR, torneo: "PRUEBA DE TORNEO – U12", ronda: 2, blancas: "PRUEBA A", negras: "PRUEBA B", fecha: "2026.11.22" };
const escribir = (e) => fs.writeFileSync(path.join(entradas, e.etiqueta + ".json"), JSON.stringify(e));
// la mesa 7: «Td1» con dos torres posibles y «Td8#» al final
escribir(Object.assign({}, base, { etiqueta: "a-r2-m07", mesa: 7, oficial: "1-0", hojas: [PR.pz_r2_m07.una.join(" "), PR.pz_r2_m07.otra.join(" ")] }));
// la misma, con el resultado oficial al revés: el mate no cuadra
escribir(Object.assign({}, base, { etiqueta: "b-r2-m08", mesa: 8, oficial: "0-1", hojas: [PR.pz_r2_m07.una.join(" ")] }));
// una que se vuelve basura a la mitad, y sin resultado oficial
escribir(Object.assign({}, base, { etiqueta: "c-r2-m09", mesa: 9, hojas: [PR.pz_r2_m07.una.slice(0, 20).concat(["zz", "Ww", "kq", "yy", "Lw", "m3m", "uu", "XX", "j7", "vv"]).join(" ")] }));

console.log("\n=== De lo leído al PGN ===");
const resumen = callado(() => PT.armar(entradas, salida));
const [a, b, c] = resumen;
ok("arma una partida por cada mesa, en orden", resumen.length === 3 && a.etiqueta === "a-r2-m07" && c.etiqueta === "c-r2-m09");
const pgnA = fs.readFileSync(path.join(salida, "pgn", "a-r2-m07.pgn"), "utf8");
const g = new Chess();
ok("el PGN se abre, termina en mate y lleva el resultado oficial", g.load_pgn(pgnA) && g.in_checkmate() && a.mate && /\[Result "1-0"\]/.test(pgnA) && /Rd8# 1-0\s*$/.test(pgnA), pgnA.slice(-160));
ok("…con el torneo, la ronda y los jugadores, y sin marcas de duda", /\[Event "PRUEBA DE TORNEO – U12"\]/.test(pgnA) && /\[Round "2"\]/.test(pgnA) && /\[White "PRUEBA A"\]/.test(pgnA) && /\[Black "PRUEBA B"\]/.test(pgnA) && !/\{/.test(pgnA), pgnA.slice(0, 200));
ok("una partida que cuadra no trae avisos", a.avisos.length === 0, JSON.stringify(a.avisos));
ok("un mate que no cuadra con el resultado oficial se avisa (y el PGN lleva el oficial: lo decide una persona)", b.avisos.some((x) => /mate 1-0 pero el resultado oficial es 0-1/.test(x)) && b.resultado === "0-1", JSON.stringify([b.avisos, b.resultado]));
ok("una que se corta se avisa, termina en «*» y no se le inventan jugadas", c.avisos.some((x) => /se corta/.test(x)) && c.avisos.some((x) => /sin resultado oficial/.test(x)) && c.resultado === "*" && c.medias <= 20, JSON.stringify([c.avisos, c.resultado, c.medias]));
ok("el resumen queda en resumen.json, sin los PGN adentro", (() => { const r = JSON.parse(fs.readFileSync(path.join(salida, "resumen.json"), "utf8")); return r.length === 3 && r.every((x) => !x.pgn) && r[0].texto.startsWith("1. e4"); })());
fs.writeFileSync(path.join(entradas, "d-mala.json"), JSON.stringify({ etiqueta: "d-mala", hojas: ["e4 e5"] }));
let error = "";
try { callado(() => PT.armar(entradas, salida)); } catch (e) { error = e.message; }
ok("una entrada sin el torneo o la mesa no se arma: dice qué falta", /d-mala\.json: falta «tnr»/.test(error), error);
fs.unlinkSync(path.join(entradas, "d-mala.json"));

console.log("\n=== El SQL de publicar ===");
callado(() => PT.armar(entradas, salida));
const hecho = callado(() => PT.sql(salida, ORGANIZA));
const sql1 = fs.readFileSync(path.join(salida, "publicar-1.sql"), "utf8");
ok("un archivo con las tres, dentro de una transacción y con la sesión de quien organiza", hecho.archivos === 1 && /^begin;\nset local role authenticated;/.test(sql1) && sql1.includes('"sub":"' + ORGANIZA + '"') && /commit;\n$/.test(sql1));
ok("cada partida llama a la función de «Aprobar y publicar» con su torneo, su ronda y su mesa", (sql1.match(/select public\.centroamericano_partida_aprobar\(/g) || []).length === 3 && sql1.includes("centroamericano_partida_aprobar('" + TNR + "', 2, 7, $q$[Event ") && sql1.includes("', 2, 9, $q$"));
const huellas = JSON.parse(fs.readFileSync(path.join(salida, "huellas.json"), "utf8"));
const cuerpo = pgnA.slice(pgnA.indexOf("\n\n"));
ok("la huella es la de las jugadas: no cambia si Pareo le quita los encabezados o cambia los saltos de línea", huellas["a-r2-m07"] === PT.huella(cuerpo) && huellas["a-r2-m07"] === PT.huella(cuerpo.replace(/\s+/g, " ")));
ok("…y sí cambia con una sola jugada distinta", PT.huella(cuerpo.replace("Rd8#", "Rd7")) !== huellas["a-r2-m07"]);
for (let i = 0; i < 12; i++) escribir(Object.assign({}, base, { etiqueta: "x-r3-m" + String(i + 1).padStart(2, "0"), ronda: 3, mesa: i + 1, oficial: "1-0", hojas: ["e4 e5 Dh5 Cc6 Ac4 Cf6 Dxf7#"] }));
callado(() => PT.armar(entradas, salida));
ok("de a doce partidas por archivo", callado(() => PT.sql(salida, ORGANIZA)).archivos === 2 && (fs.readFileSync(path.join(salida, "publicar-2.sql"), "utf8").match(/partida_aprobar\(/g) || []).length === 3);
error = "";
try { callado(() => PT.sql(salida, "no-es-un-id'; drop table x; --")); } catch (e) { error = e.message; }
ok("con un id de quien organiza mal escrito no arma nada", /no tiene forma de id/.test(error), error);
escribir(Object.assign({}, base, { etiqueta: "z-otro", tnr: "1234567", mesa: 1, oficial: "1-0", hojas: ["e4 e5"] }));
callado(() => PT.armar(entradas, salida));
error = "";
try { callado(() => PT.sql(salida, ORGANIZA)); } catch (e) { error = e.message; }
ok("ni para un torneo que no es de Pareo Integral (los de chess-results no tienen página nuestra)", /z-otro: el torneo no es de Pareo Integral/.test(error), error);

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${pruebas - fallos}/${pruebas} comprobaciones bien.`);
if (fallos) { console.log(`✗ ${fallos} fallaron.`); process.exit(1); }
console.log("✓ Todo bien.");

/*! rev bfb5bbb0d2d82f9f */
