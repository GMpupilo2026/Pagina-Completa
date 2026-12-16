#!/usr/bin/env node
/* El cargador de la lista de FIDE (herramientas/fide-lista-cargar.js), sin
 * navegador y sin tocar la base.
 *
 * Arma un players_list.zip como el de FIDE (el mismo encabezado de ancho fijo,
 * comprimido con deflate y también guardado sin comprimir) y comprueba que se
 * descomprime, que cada columna sale de su lugar (ID, nombre, federación,
 * sexo, título, año, los tres Elo, inactivo), que un Elo en 0 es «sin Elo» y
 * que una línea rota se salta. Ver «La lista de FIDE en la base» en
 * docs/decisiones/juegos-y-torneos.md.
 *
 *   node herramientas/verificar-fide-lista.js
 */
"use strict";
const zlib = require("zlib");
const L = require("./fide-lista-cargar.js");

let fallas = 0;
function igual(nombre, real, esperado) {
  const ok = JSON.stringify(real) === JSON.stringify(esperado);
  if (!ok) fallas++;
  console.log((ok ? "  ✓ " : "  ✗ ") + nombre + (ok ? "" : "\n      esperado " + JSON.stringify(esperado) + "\n      llegó    " + JSON.stringify(real)));
}

// El encabezado tal como lo trae FIDE (diciembre de 2026).
const ENC = "ID Number      Name                                                         Fed Sex Tit  WTit OTit           FOA SRtng SGm SK RRtng RGm Rk BRtng BGm BK B-day Flag";
const cols = L.posiciones(ENC);
// Una línea con cada valor en el lugar de su columna.
function linea(v) {
  let s = "";
  for (const [n, a] of cols) { s = s.padEnd(a, " "); s += v[n] || ""; }
  return s.padEnd(ENC.length + 2, " ");
}
const TXT = [ENC,
  linea({ "ID Number": "6400000", Name: "Mora Solis, Ana", Fed: "CRC", Sex: "F", WTit: "WCM", SRtng: "1950", SGm: "0", SK: "40", RRtng: "1900", BRtng: "1880", "B-day": "2013" }),
  linea({ "ID Number": "1503014", Name: "Carlsen, Magnus", Fed: "NOR", Sex: "M", Tit: "GM", SRtng: "2804", RRtng: "2792", BRtng: "2867", "B-day": "1990" }),
  linea({ "ID Number": "6400099", Name: "Mora Solis, Andrea", Fed: "CRC", Sex: "F", SRtng: "0", RRtng: "0", BRtng: "0", "B-day": "0", Flag: "wi" }),
  "esto no es un jugador",
  ""].join("\r\n");

// Un .zip de un archivo, con el método que se pida (0 guardado, 8 deflate).
function zip(nombre, datos, metodo) {
  const n = Buffer.from(nombre), d = metodo === 8 ? zlib.deflateRawSync(datos) : datos;
  const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(metodo, 8); loc.writeUInt16LE(n.length, 26);
  // En el encabezado local los tamaños van en 0 (como cuando hay descriptor): se leen del directorio central.
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(metodo, 10); cen.writeUInt32LE(d.length, 20);
  cen.writeUInt32LE(datos.length, 24); cen.writeUInt16LE(n.length, 28); cen.writeUInt32LE(0, 42);
  const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(1, 8); fin.writeUInt16LE(1, 10);
  fin.writeUInt32LE(cen.length + n.length, 12); fin.writeUInt32LE(loc.length + n.length + d.length, 16);
  return Buffer.concat([loc, n, d, cen, n, fin]);
}

console.log("La lista de FIDE, como la publica FIDE");
const esperado = [
  [6400000, "Mora Solis, Ana", "CRC", "w", "WCM", 2013, 1950, 1900, 1880, false],
  [1503014, "Carlsen, Magnus", "NOR", "m", "GM", 1990, 2804, 2792, 2867, false],
  [6400099, "Mora Solis, Andrea", "CRC", "w", "", null, null, null, null, true],
];
for (const metodo of [8, 0]) {
  const txt = L.descomprimir(zip("players_list_foa.txt", Buffer.from(TXT, "latin1"), metodo));
  igual("comprimida con " + (metodo ? "deflate" : "nada") + ": cada columna de su lugar, el Elo en 0 es «sin Elo», la línea rota se salta", [...L.filas(txt)], esperado);
}
let falta = null;
try { L.posiciones(ENC.replace("SRtng", "Std  ")); } catch (e) { falta = e.message; }
igual("si FIDE quita una columna, falla claro en vez de leer corrido", /SRtng/.test(falta || ""), true);
igual("el periodo, en hora de Costa Rica (el 1.° a las 02:00 UTC todavía es el mes anterior)", [L.periodoDe("Fri, 04 Dec 2026 22:03:13 GMT"), L.periodoDe("Tue, 01 Dec 2026 02:00:00 GMT")], ["2026-12", "2026-11"]);
const ins = L.insercion(esperado);
igual("el lote va como JSON entre $fide$ a la tabla nueva", [/^insert into interno\.fide_jugadores_nueva /.test(ins), ins.split("$fide$").length, /"Carlsen, Magnus"/.test(ins)], [true, 3, true]);

(async () => {
  console.log("Si FIDE no contesta, se reintenta");
  const real = globalThis.fetch, log = console.log;
  let pedidos = 0;
  console.log = () => {};
  globalThis.fetch = async () => { pedidos++; if (pedidos < 3) throw new TypeError("fetch failed"); return { status: 200, ok: true }; };
  const r = await L.pedirFide("https://x", () => ({}), 6, 1);
  pedidos = 0; globalThis.fetch = async () => { pedidos++; return { status: 404, ok: false }; };
  const r404 = await L.pedirFide("https://x", () => ({}), 6, 1);
  const p404 = pedidos;
  pedidos = 0; globalThis.fetch = async () => { pedidos++; throw new TypeError("fetch failed"); };
  let error = null; try { await L.pedirFide("https://x", () => ({}), 3, 1); } catch (e) { error = e.message; }
  // Los caminos: FIDE directo no contesta, la función en ap-southeast-1 da 502, la de ap-northeast-2 sí.
  const vistos = [];
  process.env.SUPABASE_ACCESS_TOKEN = "sbp_prueba";
  globalThis.fetch = async (url, op) => {
    vistos.push([url.includes("fide-lista-zip") ? (url.match(/forceFunctionRegion=([a-z0-9-]+)/) || [])[1] : "fide", (op.headers || {}).Authorization || null]);
    if (!url.includes("fide-lista-zip")) throw new TypeError("fetch failed");
    return url.includes("ap-southeast-1") ? { status: 502, ok: false } : { status: 200, ok: true };
  };
  const camino = await L.pedirLista("HEAD", 1000, undefined, 1);
  globalThis.fetch = real; console.log = log;
  igual("si FIDE no contesta directo, se pide por la Edge Function y se prueba otra región", [camino.region, vistos.map((v) => v[0])],
    ["ap-northeast-2", ["fide", "fide", "ap-southeast-1", "ap-southeast-1", "ap-southeast-1", "ap-northeast-2"]]);
  igual("la clave va solo a nuestra función, nunca a FIDE", vistos.filter((v) => v[0] === "fide").every((v) => v[1] === null) && vistos.filter((v) => v[0] !== "fide").every((v) => v[1] === "Bearer sbp_prueba"), true);
  igual("la red falla dos veces y a la tercera contesta: se usa esa respuesta", r.status, 200);
  igual("un 404 de FIDE no se repite (no lo arregla otro intento)", [r404.status, p404], [404, 1]);
  igual("si nunca contesta, se rinde tras los intentos y lo dice", [pedidos, /no contestó tras 3 intentos/.test(error || "")], [3, true]);
  console.log(fallas ? "\n" + fallas + " falla(s)." : "\nTodo bien.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.log = console.info; console.error("  ✗ los reintentos: " + e.message); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
