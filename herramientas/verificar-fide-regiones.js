#!/usr/bin/env node
/* El buscador de FIDE prueba varias regiones (js/pareo/elo-nacional.js), sin
 * navegador.
 *
 * ratings.fide.com deja de contestarle a la Edge Function desde algunas
 * regiones, y cuáles cambia: el 5/12/2026 us-west-1, la que estaba fija, dejó
 * de contestar y toda búsqueda de FIDE devolvía «FIDE no contestó». Aquí se
 * comprueba, con un fetch de mentira, que:
 *   - si FIDE no contesta en una región, se prueba la siguiente;
 *   - la región que contestó se recuerda y la próxima búsqueda va primero ahí;
 *   - un error que no es de FIDE (el freno, lo escrito) no se reintenta.
 *
 *   node herramientas/verificar-fide-regiones.js
 */
"use strict";
const almacen = new Map();
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (almacen.has(k) ? almacen.get(k) : null), setItem: (k, v) => almacen.set(k, String(v)) };
let mudas = new Set(), urls = [], respuestaOtra = null;
globalThis.fetch = async (url) => {
  urls.push(url);
  const region = (String(url).match(/forceFunctionRegion=([a-z0-9-]+)/) || [])[1];
  const cuerpo = respuestaOtra ? respuestaOtra
    : mudas.has(region) ? { ok: false, error: "FIDE no contestó. Intenta de nuevo en un rato." }
    : { ok: true, filas: [{ fideId: "6400000", nombre: "Mora Solis, Ana" }], region };
  return { json: async () => cuerpo };
};
require("../js/pareo/elo-nacional.js");
const E = window.PareoEloNacional;

let fallas = 0;
function igual(nombre, real, esperado) {
  const ok = JSON.stringify(real) === JSON.stringify(esperado);
  if (!ok) fallas++;
  console.log((ok ? "  ✓ " : "  ✗ ") + nombre + (ok ? "" : "\n      esperado " + JSON.stringify(esperado) + "\n      llegó    " + JSON.stringify(real)));
}
const regiones = () => urls.map((u) => (u.match(/forceFunctionRegion=([a-z0-9-]+)/) || [])[1]);

(async () => {
  console.log("El buscador de FIDE, cuando una región no contesta");
  mudas = new Set(["us-west-2"]); urls = [];
  let r = await E.buscarEnLista("fide", "6400000");
  igual("si FIDE no contesta en la primera región, prueba la siguiente y encuentra", [r.ok, r.region, regiones()], [true, "eu-central-2", ["us-west-2", "eu-central-2"]]);
  urls = [];
  r = await E.buscarEnLista("fide", "Mora");
  igual("y la próxima búsqueda va primero a la que contestó", regiones(), ["eu-central-2"]);

  mudas = new Set(["us-west-2", "eu-central-2", "ap-southeast-1", "us-west-1"]); urls = [];
  r = await E.buscarEnLista("fide", "Mora");
  igual("si ninguna contesta, prueba las cuatro una vez y lo dice", [r.ok, /no contestó/.test(r.error), regiones().length, new Set(regiones()).size], [false, true, 4, 4]);

  mudas = new Set(); respuestaOtra = { ok: false, error: "Hiciste muchas búsquedas seguidas." }; urls = [];
  r = await E.buscarEnLista("fide", "Mora");
  igual("un error que no es de FIDE no se reintenta en otra región", [r.error, urls.length], ["Hiciste muchas búsquedas seguidas.", 1]);

  console.log(fallas ? "\n" + fallas + " falla(s)." : "\nTodo bien.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
