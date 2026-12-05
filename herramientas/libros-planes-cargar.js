/* Carga en la base las sesiones de entrenamiento de los libros (el SQL que
 * arma herramientas/libros-planes.js) por la API de administración de
 * Supabase, una copia para cada profe de PROFESORES, y después cuenta lo que
 * quedó a nombre de cada uno.
 *
 * Lo corre el flujo «Planes de los libros» (.github/workflows/planes-libros.yml),
 * a mano, con el secreto SUPABASE_ACCESS_TOKEN. No se corre desde la página:
 * la RLS de planes_clase solo deja escribir al profesor dueño, y estos planes
 * van a nombre de cada profe, así que se insertan con la clave de
 * administración, que no pasa por PostgREST.
 *
 * El SQL viene armado para PROFESOR_ID (el Profe Oscar); para cada profe se
 * cambia ese id por el suyo, que es lo único que distingue una copia de otra.
 * Si libros.sql cabe en una consulta (TOPE) va entero: una sola transacción, o
 * entra todo o nada. Hoy pesa unos 2 MB, más de lo que acepta la API de una
 * vez, así que van los pedazos libros-1.sql … en orden (cada uno con su
 * begin/commit; el primero borra los de la marca de ESE profe). Si un pedazo
 * falla a la mitad quedan cargados los anteriores, pero volver a correr el
 * flujo lo arregla: el primer pedazo borra todo lo de la marca antes de
 * insertar, y no toca los planes que cada profe armó a mano.
 *
 * Al final cuenta, profe por profe, los planes y renglones con la marca y los
 * compara con los de libros.json: si alguno no coincide, falla.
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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
  const renglonesEsperados = datos.planes.reduce((n, p) => n + p.items.length, 0);
  const profesores = datos.profesores || [{ id: datos.profesor_id, nombre: "el profesor" }];
  profesores.forEach((p) => { if (!UUID.test(p.id)) throw new Error("id de profe que no es un uuid: " + p.id); });

  const entero = fs.readFileSync(path.join(DIR, "libros.sql"), "utf8");
  let partes;
  if (Buffer.byteLength(entero) <= TOPE) {
    partes = [{ nombre: "libros.sql", sql: entero }];
  } else {
    console.log("libros.sql pesa " + Math.round(Buffer.byteLength(entero) / 1024) +
      " KB, más de lo que acepta la API de una vez: va en pedazos.");
    partes = fs.readdirSync(DIR).filter((f) => /^libros-\d+\.sql$/.test(f))
      .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10))
      .map((f) => ({ nombre: f, sql: fs.readFileSync(path.join(DIR, f), "utf8") }));
  }
  // Que el id que se reemplaza esté de verdad en el SQL: si no, cada copia
  // iría a nombre de Oscar y la cuenta de abajo lo taparía para el primero.
  if (!partes.every((p) => p.sql.includes("'" + datos.profesor_id + "'"))) {
    console.error("El SQL no lleva el id " + datos.profesor_id + " en todas sus partes.");
    process.exit(1);
  }

  const marca = datos.marca.replace(/'/g, "''");
  let mal = 0;
  for (const prof of profesores) {
    console.log("\n" + prof.nombre + " (" + prof.id + ")");
    let r = { ok: true };
    for (const parte of partes) {
      r = await consulta(parte.sql.split("'" + datos.profesor_id + "'").join("'" + prof.id + "'"));
      if (!r.ok) { console.error("  ✗ " + parte.nombre + " (" + r.status + "): " + r.texto.slice(0, 1000)); break; }
      console.log("  ✓ " + parte.nombre);
    }
    if (!r.ok) { mal += 1; continue; }
    const c = await consulta(
      "select count(*)::int as n, (select count(*)::int from public.plan_items i join public.planes_clase p on p.id = i.plan_id" +
      " where p.profesor_id = '" + prof.id + "' and p.titulo like '% " + marca + "') as renglones" +
      " from public.planes_clase where profesor_id = '" + prof.id + "' and titulo like '% " + marca + "'");
    if (!c.ok) { console.error("  ✗ no se pudo contar (" + c.status + "): " + c.texto.slice(0, 500)); mal += 1; continue; }
    const fila = JSON.parse(c.texto)[0];
    const bien = fila.n === esperados && fila.renglones === renglonesEsperados;
    console.log("  " + (bien ? "✓" : "✗") + " en la base: " + fila.n + " planes y " + fila.renglones + " renglones");
    if (!bien) mal += 1;
  }

  console.log("\nSe esperaban " + esperados + " planes y " + renglonesEsperados + " renglones por profe.");
  if (mal) {
    console.error(mal + " de " + profesores.length + " profes sin sus sesiones completas. Volver a correr el flujo.");
    process.exit(1);
  }
  console.log("Listo: los " + profesores.length + " profes tienen sus sesiones de los libros.");
}

main().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
