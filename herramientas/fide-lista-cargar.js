#!/usr/bin/env node
/* Baja la lista completa de FIDE y la carga en la base de la Academia, para
 * que las inscripciones busquen el ID FIDE sin esperar a ratings.fide.com.
 *
 * Pedido del dueño (5/12/2026): «podemos bajar la lista de fide actualizada y
 * que la busque sin tener que esperar al servidor». FIDE publica en
 * https://ratings.fide.com/download/players_list.zip un .txt de ancho fijo con
 * todos sus jugadores (~2 millones, ~45 MB comprimido, ~320 MB sin comprimir).
 *
 * Lo corre el flujo .github/workflows/fide-lista.yml una vez al mes (y a mano
 * con «Run workflow»). Habla con la base por la API de administración de
 * Supabase (POST /v1/projects/{ref}/database/query, con SUPABASE_ACCESS_TOKEN,
 * que el flujo llena con el secreto SUPABASE_TOKEN_BASE: una clave con permiso
 * sobre la base, no la que despliega las funciones):
 *   1. si la versión (la fecha «Last-Modified» del archivo) ya está cargada, no
 *      hace nada;
 *   2. interno.fide_lista_preparar(): una tabla nueva y vacía;
 *   3. la llena de a LOTE jugadores;
 *   4. interno.fide_lista_indexar(): la llave y el índice de trigramas;
 *   5. interno.fide_lista_publicar(): la cambia por la vieja de una vez, si
 *      trae al menos MINIMO jugadores y el 90 % de la anterior.
 * Hasta el paso 5 la búsqueda sigue con la lista de antes.
 *
 *   SUPABASE_ACCESS_TOKEN=… node herramientas/fide-lista-cargar.js
 *   node herramientas/fide-lista-cargar.js --probar players_list.zip   (solo lee: no toca la base)
 *
 * Ver «La lista de FIDE en la base» en docs/decisiones/juegos-y-torneos.md.
 */
"use strict";
const fs = require("fs");
const zlib = require("zlib");

const URL_LISTA = "https://ratings.fide.com/download/players_list.zip";
const PROYECTO = process.env.PROYECTO || "bgtijpimpcokxatxxbki";
const LOTE = 8000;          // jugadores por pedido (~600 KB de SQL)
const MINIMO = 1500000;     // una lista con menos no se publica (en dic. de 2026 traía 1 972 481)

/* El primer archivo de un .zip (método 0, guardado, u 8, deflate), leyendo el
   directorio central: en el encabezado local los tamaños pueden venir en 0. */
function descomprimir(zip) {
  let fin = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error("No es un .zip (no tiene directorio central).");
  const central = zip.readUInt32LE(fin + 16);
  if (zip.readUInt32LE(central) !== 0x02014b50) throw new Error("El directorio central del .zip está dañado.");
  const metodo = zip.readUInt16LE(central + 10), comprimido = zip.readUInt32LE(central + 20);
  const local = zip.readUInt32LE(central + 42);
  const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const datos = zip.subarray(inicio, inicio + comprimido);
  if (metodo === 0) return Buffer.from(datos);
  if (metodo === 8) return zlib.inflateRawSync(datos);
  throw new Error("El .zip usa un método de compresión que no se lee (" + metodo + ").");
}

/* Las columnas salen del encabezado (dónde empieza cada nombre), no de números
   fijos: si FIDE agrega o corre una, se sigue leyendo bien o falla claro. */
const COLUMNAS = ["ID Number", "Name", "Fed", "Sex", "Tit", "WTit", "OTit", "FOA", "SRtng", "SGm", "SK", "RRtng", "RGm", "Rk", "BRtng", "BGm", "BK", "B-day", "Flag"];
function posiciones(encabezado) {
  const pos = {};
  let desde = 0;
  for (const c of COLUMNAS) {
    const i = encabezado.indexOf(c, desde);
    if (i < 0) throw new Error("La lista de FIDE ya no trae la columna «" + c + "»: revisar el formato.");
    pos[c] = i; desde = i + c.length;
  }
  return COLUMNAS.map((c, k) => [c, pos[c], k + 1 < COLUMNAS.length ? pos[COLUMNAS[k + 1]] : undefined]);
}

const elo = (s) => { const n = Number(s); return n > 0 && n < 4000 ? n : null; };
/* Una línea → [id, nombre, fed, sexo, titulo, nacimiento, estandar, rapido, blitz, inactivo], o null. */
function fila(linea, cols) {
  const c = {};
  for (const [n, a, b] of cols) c[n] = linea.slice(a, b).trim();
  if (!/^\d{1,12}$/.test(c["ID Number"]) || !c.Name) return null;
  const anio = Number(c["B-day"]);
  return [Number(c["ID Number"]), c.Name, c.Fed, c.Sex === "F" ? "w" : c.Sex === "M" ? "m" : "", c.Tit || c.WTit || "",
    anio >= 1900 && anio <= 2100 ? anio : null, elo(c.SRtng), elo(c.RRtng), elo(c.BRtng), /i/.test(c.Flag)];
}

/* Recorre el .txt línea por línea sobre el Buffer (convertirlo entero en un
   solo texto pasa de lo que aguanta un string de V8 si la lista crece). */
function* filas(txt) {
  let i = 0, cols = null;
  while (i < txt.length) {
    let j = txt.indexOf(10, i);
    if (j < 0) j = txt.length;
    const linea = txt.toString("latin1", i, j).replace(/\r$/, "");
    i = j + 1;
    if (!cols) { cols = posiciones(linea); continue; }
    const f = fila(linea, cols);
    if (f) yield f;
  }
}

// La fecha del archivo, en hora de Costa Rica: «2026-12».
function periodoDe(ultimaModificacion) {
  const d = new Date(ultimaModificacion || Date.now());
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit" }).formatToParts(d);
  return p.find((x) => x.type === "year").value + "-" + p.find((x) => x.type === "month").value;
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* Un pedido a FIDE con reintentos. Desde las máquinas de GitHub, ratings.fide.com
   a veces no contesta: el 5/12/2026 la primera corrida pasó el HEAD y la segunda,
   media hora después, se cayó ahí con «fetch failed» a los 10 s (y desde Costa
   Rica contestaba en menos de un segundo). Se prueba hasta `intentos` veces,
   esperando 15 s, 30 s, 45 s… Lo que FIDE contesta (aunque sea un error) se
   devuelve: solo se repite cuando la red falla o el servidor da 5xx. */
async function pedirFide(url, opciones, intentos = 6, pausa = 15000) {
  for (let k = 1; ; k++) {
    try {
      const res = await fetch(url, opciones());
      if (res.status < 500 || k >= intentos) return res;
      console.log("  FIDE contestó " + res.status + " (intento " + k + " de " + intentos + ").");
    } catch (e) {
      if (k >= intentos) throw new Error("FIDE no contestó tras " + intentos + " intentos: " + (e && e.message || e));
      console.log("  FIDE no contestó (" + (e && e.message || e) + "; intento " + k + " de " + intentos + ").");
    }
    await esperar(pausa * k);
  }
}
async function sql(consulta, intentos = 5) {
  for (let k = 1; ; k++) {
    let res, texto;
    try {
      res = await fetch("https://api.supabase.com/v1/projects/" + PROYECTO + "/database/query", {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env.SUPABASE_ACCESS_TOKEN, "Content-Type": "application/json" },
        body: JSON.stringify({ query: consulta }),
        signal: AbortSignal.timeout(170000),
      });
      texto = await res.text();
      if (res.ok) return texto ? JSON.parse(texto) : [];
    } catch (e) { texto = String(e && e.message || e); }
    // Lo que no se arregla repitiendo (un error de SQL) no se repite.
    if (res && res.status >= 400 && res.status < 500 && res.status !== 429 && res.status !== 408) throw new Error("La base contestó " + res.status + ": " + texto.slice(0, 500));
    if (k >= intentos) throw new Error("La base no contestó tras " + intentos + " intentos: " + String(texto).slice(0, 300));
    await esperar(5000 * k);
  }
}

// Un lote como SQL: el JSON va entre $fide$…$fide$ (los nombres son ASCII y no traen «$»).
function insercion(lote) {
  const json = JSON.stringify(lote);
  if (json.includes("$fide$")) throw new Error("Un nombre trae «$fide$»: no se puede cargar así.");
  return "insert into interno.fide_jugadores_nueva (fide_id, nombre, fed, sexo, titulo, nacimiento, estandar, rapido, blitz, inactivo)"
    + " select (r->>0)::bigint, r->>1, r->>2, r->>3, r->>4, (r->>5)::smallint, (r->>6)::smallint, (r->>7)::smallint, (r->>8)::smallint, (r->>9)::boolean"
    + " from jsonb_array_elements($fide$" + json + "$fide$::jsonb) r on conflict do nothing";
}

/* Los caminos para llegar al archivo, en orden: directo a FIDE y, si FIDE no le
   contesta a esta máquina, por la Edge Function fide-lista-zip desde una región
   donde sí contesta (la misma clave abre la función; ver su cabecera). Cuáles
   contestan cambia: el 16/12/2026, ap-southeast-1 y ap-northeast-2 sí, y
   us-west-2 y eu-central-2 (las del 5/12) ya no. */
const FUENTES = [null, "ap-southeast-1", "ap-northeast-2", "us-west-2", "eu-central-2"];
const urlDe = (region) => region ? "https://" + PROYECTO + ".supabase.co/functions/v1/fide-lista-zip?forceFunctionRegion=" + region : URL_LISTA;
async function pedirLista(metodo, espera, fuentes = FUENTES, pausa = 15000) {
  let ultimo = null;
  for (const region of fuentes) {
    const cabeceras = region ? { Authorization: "Bearer " + process.env.SUPABASE_ACCESS_TOKEN } : {};
    try {
      const res = await pedirFide(urlDe(region), () => ({ method: metodo, headers: cabeceras, signal: AbortSignal.timeout(espera) }), region ? 3 : 2, pausa);
      if (res.status < 500) { if (region) console.log("  (por la Edge Function, región " + region + ")"); return { res, region }; }
      ultimo = new Error((region ? "La función en " + region : "FIDE") + " contestó " + res.status + ".");
    } catch (e) { ultimo = e; }
    console.log("  " + (ultimo.message || ultimo).toString().slice(0, 200) + (region ? "" : " Pruebo por la Edge Function…"));
  }
  throw ultimo;
}

async function main() {
  const i = process.argv.indexOf("--probar");
  if (i > 0) {
    const t = descomprimir(fs.readFileSync(process.argv[i + 1]));
    let n = 0, cr = 0, ejemplo = null;
    for (const f of filas(t)) { n++; if (f[2] === "CRC") { cr++; ejemplo = ejemplo || f; } }
    console.log("Jugadores: " + n + " (de Costa Rica: " + cr + "). Uno de Costa Rica: " + JSON.stringify(ejemplo));
    return;
  }
  if (!process.env.SUPABASE_ACCESS_TOKEN) throw new Error("Falta SUPABASE_ACCESS_TOKEN.");
  const forzar = process.argv.includes("--forzar");

  const { res: cabeza, region } = await pedirLista("HEAD", 60000);
  if (!cabeza.ok) throw new Error("FIDE contestó " + cabeza.status + " al pedir la lista.");
  const version = cabeza.headers.get("last-modified") || "";
  const [actual] = await sql("select periodo, version, jugadores from interno.fide_lista where id = 1");
  if (!forzar && actual && actual.version && actual.version === version) {
    console.log("La lista de FIDE ya está cargada (" + version + ", " + actual.jugadores + " jugadores). Nada que hacer.");
    return;
  }

  console.log("Bajando " + URL_LISTA + " (" + version + ")…");
  // El cuerpo también se lee dentro del reintento: una descarga cortada a medias se vuelve a pedir.
  let zip = null;
  for (let k = 1; !zip; k++) {
    // Por el mismo camino que contestó el HEAD (y si ese falla, los demás).
    const { res } = await pedirLista("GET", 600000, [region, ...FUENTES.filter((r) => r !== region)]);
    if (!res.ok) throw new Error("FIDE contestó " + res.status + " al bajar la lista.");
    try { zip = Buffer.from(await res.arrayBuffer()); }
    catch (e) { if (k >= 3) throw e; console.log("  La descarga se cortó (" + e.message + "); otra vez…"); await esperar(15000 * k); }
  }
  const txt = descomprimir(zip);

  await sql("select interno.fide_lista_preparar()");
  let lote = [], n = 0;
  const t0 = Date.now();
  for (const f of filas(txt)) {
    lote.push(f);
    if (lote.length === LOTE) {
      await sql(insercion(lote)); n += lote.length; lote = [];
      if (n % (LOTE * 25) === 0) console.log("  " + n + " jugadores cargados (" + Math.round((Date.now() - t0) / 1000) + " s)");
    }
  }
  if (lote.length) { await sql(insercion(lote)); n += lote.length; }
  console.log("Cargados " + n + " jugadores. Armando el índice…");

  /* El índice tarda (un par de minutos con 2 millones). Si el pedido se corta
     antes de terminar, se pregunta a la base hasta que el índice aparezca. */
  try { await sql("select interno.fide_lista_indexar()", 1); }
  catch (e) {
    console.log("  El pedido del índice se cortó (" + e.message.slice(0, 120) + "); espero a que la base lo termine…");
    for (let k = 0; ; k++) {
      await esperar(20000);
      const [x] = await sql("select exists (select 1 from pg_indexes where schemaname = 'interno' and indexname = 'fide_jugadores_nueva_nombre_trgm') as listo");
      if (x && x.listo) break;
      if (k > 45) throw new Error("El índice de la lista nueva no apareció en 15 minutos.");
    }
  }
  const [pub] = await sql("select interno.fide_lista_publicar(" + lit(periodoDe(version)) + ", " + lit(version) + ", " + MINIMO + ") as jugadores");
  console.log("Lista de FIDE publicada: " + pub.jugadores + " jugadores, periodo " + periodoDe(version) + ".");
}
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";

if (require.main === module) main().catch((e) => { console.error(e.message || e); process.exit(1); });
module.exports = { descomprimir, posiciones, fila, filas, periodoDe, insercion, pedirFide, pedirLista };

/*! rev bfb5bbb0d2d82f9f */
