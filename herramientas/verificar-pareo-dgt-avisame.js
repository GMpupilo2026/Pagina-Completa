#!/usr/bin/env node
/*
 * «Avísame cuando termine» de la transmisión de los tableros DGT
 * (transmision-dgt.html → Edge Function pareo-publicar → Web Push).
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - qué partidas cuentan como terminadas en lo publicado: las que el tablero
 *     dio por terminadas (que ya vienen con el retraso) o con resultado oficial,
 *     nunca una que sigue ni la de quien queda libre (dgt-avisame.ts);
 *   - el aviso dice el resultado desde el lado del jugador seguido, con su
 *     color, su rival, la ronda y la mesa;
 *   - la función: lo terminado se lee de pareo_dgt_publico (no de quien
 *     llama), lo avisado se anota ANTES de mandar, lo que ya había terminado
 *     al suscribirse no se avisa, el jugador tiene que estar en la
 *     transmisión, y una dirección que el navegador ya no reconoce se borra;
 *   - la base: las dos tablas sin ningún permiso para el navegador y la
 *     función de suscribir solo para el servidor;
 *   - la Política de privacidad lo cuenta.
 * El botón de la página y el pedido al publicar los prueba
 * verificar-pareo-dgt-lector.js (pruebaFamilias y pruebaDiez).
 *
 * Sin red ni navegador.  node herramientas/verificar-pareo-dgt-avisame.js
 * Ver «"Avísame cuando termine"» en docs/decisiones/juegos-y-torneos.md.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const RAIZ = path.join(__dirname, "..");
const DIR = path.join(RAIZ, "supabase/functions/pareo-publicar");
let fallos = 0;
const ok = (c, m, detalle) => {
  if (c) console.log("  ✓ " + m);
  else { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; }
};
const igual = (m, a, b) => ok(JSON.stringify(a) === JSON.stringify(b), m, "esperaba " + JSON.stringify(b) + ", salió " + JSON.stringify(a));

const j = (nombre) => ({ nombre, elo: 1500, puntos: 0 });
const datos = {
  titulo: "Metropolitano 2026",
  categorias: [
    { tnr: "9", nombre: "Sub-12", rondas: [
      { ronda: 1, mesas: [
        { mesa: 1, blancas: j("Ana Pérez"), negras: j("Luis Mora"), resultado: "1 - 0" },
        { mesa: 2, blancas: j("Eva Solís"), negras: j("Beto Ruiz"), resultado: "½ - ½" },
        { mesa: 3, blancas: j("Carla Vega"), negras: null, sinRival: "bye", resultado: "+" },
      ] },
      { ronda: 2, mesas: [
        { mesa: 1, blancas: j("Luis Mora"), negras: j("Ana Pérez"), resultado: "", jugadas: ["e4"], final: "0-1" },
        { mesa: 2, blancas: j("Beto Ruiz"), negras: j("Eva Solís"), resultado: "", jugadas: ["d4"], final: "*" },
        { mesa: 3, blancas: j("Carla Vega"), negras: j("Dani Soto"), resultado: "-+" },
      ] },
    ] },
    { tnr: "10", nombre: "Abierto", rondas: [{ ronda: 1, mesas: [{ mesa: 1, blancas: j("Ana Pérez"), negras: j("Otro"), resultado: "0 - 1" }] }] },
  ],
};

const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", `
  import * as A from ${JSON.stringify(require("url").pathToFileURL(path.join(DIR, "dgt-avisame.ts")).href)};
  const d = JSON.parse(process.argv[1]);
  const ts = A.terminadas(d);
  const ana = A.deJugador(ts, "9", "Ana Pérez");
  process.stdout.write(JSON.stringify({
    ts: ts.map((p) => [p.tnr, p.ronda, p.mesa, p.resultado]),
    ana: ana.map(A.claveAviso),
    textos: ana.map((p) => A.textoAviso(p, "Ana Pérez", d.titulo)),
    tablas: A.textoAviso(ts.find((p) => p.resultado === "1/2-1/2"), "Beto Ruiz", ""),
    perdio: A.textoAviso(ts.find((p) => p.ronda === 2 && p.mesa === 1), "Luis Mora", d.titulo).titulo,
    juega: [A.juega(d, "9", "Ana Pérez"), A.juega(d, "9", "Otro"), A.juega(d, "77", "Ana Pérez"), A.juega(null, "9", "Ana Pérez")],
    res: ["1-0", "0 - 1", "½-½", "0.5-0.5", "+-", "-+", "", "*", "1-0 F"].map(A.resultadoCR),
    raro: A.terminadas({ categorias: [{ tnr: 1, rondas: [{ ronda: 1, mesas: [null, { mesa: 1 }, { mesa: 2, blancas: { nombre: "A" }, negras: { nombre: "B" }, resultado: "1-0" }] }, "x"] }, null] }).length,
  }));
`, JSON.stringify(datos)], { encoding: "utf8" });
if (r.status !== 0) { console.log(r.stderr); process.exit(1); }
const o = JSON.parse(r.stdout);

console.log("\n=== Qué partidas terminaron ===");
igual("las de resultado oficial y las que el tablero dio por terminadas; no la que sigue ni la de quien queda libre", o.ts,
  [["9", 1, 1, "1-0"], ["9", 1, 2, "1/2-1/2"], ["9", 2, 1, "0-1"], ["9", 2, 3, "0-1"], ["10", 1, 1, "0-1"]]);
igual("las de un jugador, solo en su categoría (otra con el mismo nombre no cuenta)", o.ana, ["1|1", "2|1"]);
igual("los resultados se leen como en js/pareo/dgt.js", o.res, ["1-0", "0-1", "1/2-1/2", "1/2-1/2", "1-0", "0-1", null, null, null]);
igual("lo publicado con algo raro no rompe nada", o.raro, 1);
const U = require("../js/pareo-dgt-publicar.js"), P = require("../js/pareo/dgt.js");
igual("la computadora de los tableros pide avisar con las mismas partidas que la función da por terminadas (dos copias, en dos lenguajes)",
  U.terminadas(datos, P.resultadoCR).split(","), o.ts.map((x) => x.slice(0, 3).join("|")));
igual("el jugador tiene que estar en esa categoría de la transmisión", o.juega, [true, false, false, false]);

console.log("\n=== Lo que dice el aviso ===");
igual("desde el lado del jugador: qué pasó, con qué color, contra quién, el marcador, la ronda, la mesa y la categoría", o.textos, [
  { titulo: "Ganó: Ana Pérez", cuerpo: "Ganó con blancas contra Luis Mora (1 – 0), ronda 1, mesa 1, Sub-12 · Metropolitano 2026." },
  { titulo: "Ganó: Ana Pérez", cuerpo: "Ganó con negras contra Luis Mora (0 – 1), ronda 2, mesa 1, Sub-12 · Metropolitano 2026." },
]);
igual("tablas", o.tablas, { titulo: "Tablas: Beto Ruiz", cuerpo: "Hizo tablas con negras contra Eva Solís (½ – ½), ronda 1, mesa 2, Sub-12." });
igual("y la del otro lado, perdió", o.perdio, "Perdió: Luis Mora");

console.log("\n=== La función (pareo-publicar) ===");
const idx = fs.readFileSync(path.join(DIR, "index.ts"), "utf8");
const trozo = (desde, hasta) => { const i = idx.indexOf(desde); return i < 0 ? "" : idx.slice(i, hasta ? idx.indexOf(hasta, i + desde.length) : i + 4000); };
const avisar = trozo("async function avisarDgt(", "function enSegundoPlano(");
const suscribir = trozo('if (accion === "dgt_avisame") {', 'if (accion === "dgt_avisame_baja")');
const pedir = trozo('if (accion === "dgt_avisar") {', 'return json({ ok: false, error: "Acción desconocida." }');
ok(/datosDgt\(slug\)/.test(avisar) && /from\("pareo_dgt_publico"\)/.test(trozo("async function datosDgt(", "async function avisarDgt(")), "lo terminado se lee de pareo_dgt_publico, no de lo que mande quien llama");
const anota = avisar.indexOf('from("pareo_dgt_avisos_enviados").insert'), manda = avisar.indexOf("mandarPush(");
ok(anota > 0 && manda > anota && /if \(error\) continue;/.test(avisar.slice(anota, manda)), "lo avisado se anota ANTES de mandar, y si ya estaba (la clave primaria), no se manda");
ok(/r\.caduca/.test(avisar) && /from\("pareo_dgt_avisame"\)\.delete\(\)\.eq\("endpoint"/.test(avisar), "una dirección que el navegador ya no reconoce se borra");
ok(/TOPE_DGT/.test(avisar), "con un tope de avisos por llamada");
ok(/juega\(pub\.datos, tnr, jugador\)/.test(suscribir), "solo se sigue a un jugador que está en la transmisión");
ok(/SERVICIO_PUSH\.test\(endpoint\)/.test(suscribir) && /SLUG_DGT\.test\(slug\)/.test(suscribir), "la dirección de avisos tiene que ser de un servicio de notificaciones conocido, y el torneo un slug válido");
const viejas = suscribir.indexOf("const viejas"), prueba = suscribir.indexOf("mandarPush(");
ok(viejas > 0 && prueba > viejas && /if \(viejas\.length\) await admin\.from\("pareo_dgt_avisos_enviados"\)\.upsert\(viejas,/.test(suscribir.slice(viejas, prueba)), "lo que ya había terminado al suscribirse queda como avisado (no llega una tanda de resultados viejos)");
ok(/enSegundoPlano\(avisarDgt\(slug\)\)/.test(pedir) && /10_000/.test(pedir), "dgt_avisar contesta enseguida y manda después, con un freno por torneo");
ok(/^import \{[^}]*\} from "\.\/dgt-avisame\.ts";$/m.test(idx), "la función usa dgt-avisame.ts (lo que se prueba aquí)");

console.log("\n=== La base ===");
const mig = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).find((f) => /_pareo_dgt_avisame\.sql$/.test(f));
const sql = mig ? fs.readFileSync(path.join(RAIZ, "supabase/migraciones", mig), "utf8") : "";
ok(!!mig, "la migración está guardada", mig);
ok(/alter table public\.pareo_dgt_avisame enable row level security/.test(sql) && /alter table public\.pareo_dgt_avisos_enviados enable row level security/.test(sql) && !/create policy/i.test(sql),
  "las dos tablas con RLS y sin ninguna política");
ok(/revoke all on public\.pareo_dgt_avisame from public, anon, authenticated/.test(sql) && /revoke all on public\.pareo_dgt_avisos_enviados from public, anon, authenticated/.test(sql), "sin permisos para el navegador");
ok(/revoke all on function public\.pareo_dgt_avisame_suscribir\([^)]*\) from public, anon, authenticated/.test(sql) && /grant execute on function public\.pareo_dgt_avisame_suscribir\([^)]*\) to service_role/.test(sql),
  "la función de suscribir, solo para el servidor");
ok(/primary key \(avisame_id, que\)/.test(sql), "la clave primaria que impide avisar dos veces la misma partida");
ok(/references public\.pareo_dgt_publico \(slug\) on delete cascade/.test(sql), "las suscripciones se van con el torneo cuando deja de publicarse");

console.log("\n=== La Política de privacidad ===");
const priv = fs.readFileSync(path.join(RAIZ, "privacidad.html"), "utf8");
ok(/«Avísame cuando termine»[^<]*dirección de avisos de tu navegador/.test(priv), "cuenta qué se guarda con «Avísame cuando termine» y cuándo se borra");
const html = fs.readFileSync(path.join(RAIZ, "transmision-dgt.html"), "utf8");
ok(/id="td-avisame"[\s\S]*?href="privacidad\.html#torneos"/.test(html), "y el botón lleva su enlace");

console.log(fallos ? "\n✗ " + fallos + " falla(s)" : "\n✓ Todo en orden");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
