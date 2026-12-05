/* Carga en la base las sesiones de entrenamiento de los libros (el SQL que
 * arma herramientas/libros-planes.js) por la API de administración de
 * Supabase, y después cuenta lo que quedó.
 *
 * Lo corre el flujo «Planes de los libros» (.github/workflows/planes-libros.yml),
 * a mano, con el secreto SUPABASE_ACCESS_TOKEN. No se corre desde la página:
 * la RLS de planes_clase solo deja escribir al profesor dueño, y estos planes
 * van a nombre del Profe Oscar, así que se insertan con la clave de
 * administración, que no pasa por PostgREST.
 *
 * Si libros.sql cabe en una consulta (TOPE), lo manda entero: una sola
 * transacción, o entra todo o nada. Hoy pesa unos 2 MB, más de lo que acepta
 * la API de una vez, así que manda los pedazos
 * libros-1.sql … en orden (cada uno con su begin/commit; el primero borra los
 * de la marca). Si un pedazo falla a la mitad quedan cargados los anteriores,
 * pero volver a correr el flujo lo arregla: el primer pedazo borra todo lo de
 * la marca antes de insertar.
 *
 * Al final cuenta los planes del profesor con la marca y los compara con los
 * de libros.json: si no son los mismos, falla.
 *
 *   SUPABASE_ACCESS_TOKEN=… PROYECTO=bgtijpimpcokxatxxbki node herramientas/libros-planes-cargar.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
const PROYECTO = process.env.PROYECTO || "bgtijpimpcokxatxxbki";
const DIR = path.join(__dirname, "planes");
// La API de administración rechaza una consulta de unos 2 MB o más.
const TOPE = 1500 * 1024;

async function consulta(sql) {
  const r = await fetch("https://api.supabase.com/v1/projects/" + PROYECTO + "/database/query", {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  const texto = await r.text();
  return { ok: r.ok, status: r.status, texto };
}

async function main() {
  if (!TOKEN) {
    console.error("Falta SUPABASE_ACCESS_TOKEN.");
    process.exit(1);
  }
  const datos = JSON.parse(fs.readFileSync(path.join(DIR, "libros.json"), "utf8"));
  const esperados = datos.planes.length;

  const entero = fs.readFileSync(path.join(DIR, "libros.sql"), "utf8");
  let r;
  if (Buffer.byteLength(entero) <= TOPE) {
    console.log("Se manda libros.sql entero (" + esperados + " planes, una sola transacción)…");
    r = await consulta(entero);
  } else {
    console.log("libros.sql pesa " + Math.round(Buffer.byteLength(entero) / 1024) +
      " KB, más de lo que acepta la API de una vez: va en pedazos.");
    const pedazos = fs.readdirSync(DIR).filter((f) => /^libros-\d+\.sql$/.test(f))
      .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
    for (const f of pedazos) {
      r = await consulta(fs.readFileSync(path.join(DIR, f), "utf8"));
      if (!r.ok) { console.error("  ✗ " + f); break; }
      console.log("  ✓ " + f);
    }
  }
  if (!r.ok) {
    console.error("La base rechazó la carga (" + r.status + "): " + r.texto.slice(0, 2000));
    process.exit(1);
  }

  const marca = datos.marca.replace(/'/g, "''");
  const c = await consulta(
    "select count(*)::int as n, (select count(*)::int from public.plan_items i join public.planes_clase p on p.id = i.plan_id" +
    " where p.profesor_id = '" + datos.profesor_id + "' and p.titulo like '% " + marca + "') as renglones" +
    " from public.planes_clase where profesor_id = '" + datos.profesor_id + "' and titulo like '% " + marca + "'");
  if (!c.ok) {
    console.error("No se pudo contar lo cargado (" + c.status + "): " + c.texto.slice(0, 500));
    process.exit(1);
  }
  const fila = JSON.parse(c.texto)[0];
  const renglonesEsperados = datos.planes.reduce((n, p) => n + p.items.length, 0);
  console.log("En la base: " + fila.n + " planes y " + fila.renglones + " renglones (se esperaban " +
    esperados + " y " + renglonesEsperados + ").");
  if (fila.n !== esperados || fila.renglones !== renglonesEsperados) {
    console.error("Lo cargado no coincide con lo generado.");
    process.exit(1);
  }
  console.log("Listo: las sesiones de los libros están a nombre del profesor.");
}

main().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
