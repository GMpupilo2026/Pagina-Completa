#!/usr/bin/env node
/*
 * La batería de las tablets de los árbitros: la tablet la manda, la función
 * centroamericano-mesa la guarda y el principal la ve en la Mesa.
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - la función solo acepta { nivel: entero 0-100, cargando: sí o no }, y
 *     escribe enseguida (sin esperar los 20 s) si se desenchufó o bajó a 20 %;
 *   - la escritura va con ultimo_uso y bateria_en, y la fila trae lo de antes
 *     (bateria, cargando) para poder comparar;
 *   - la tablet manda la batería en cada pedido;
 *   - la Mesa no muestra una lectura de hace más de 5 min, y la baja la dice
 *     escrita, no solo en rojo;
 *   - la base: las tres columnas existen y la escritura no queda abierta al
 *     navegador (authenticated solo SELECT).
 * La celda en la página la prueba verificar-centroamericano-mesas-pagina.js.
 *
 * Sin red ni navegador.  node herramientas/verificar-centroamericano-bateria.js
 * Ver «La batería de las tablets de los árbitros» en docs/decisiones/juegos-y-torneos.md.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const RAIZ = path.join(__dirname, "..");
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), "utf8");
let fallos = 0;
const ok = (c, m, detalle) => {
  if (c) console.log("  ✓ " + m);
  else { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; }
};
const igual = (m, a, b) => ok(JSON.stringify(a) === JSON.stringify(b), m, "esperaba " + JSON.stringify(b) + ", salió " + JSON.stringify(a));

console.log("\n=== La función: qué acepta y cuándo escribe (bateria.ts) ===");
const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", `
  import * as B from ${JSON.stringify(require("url").pathToFileURL(path.join(RAIZ, "supabase/functions/centroamericano-mesa/bateria.ts")).href)};
  process.stdout.write(JSON.stringify({
    leer: [{ nivel: 45, cargando: false }, { nivel: 100, cargando: true }, { nivel: 0, cargando: false }, { nivel: 45.5, cargando: false }, { nivel: 101, cargando: true },
      { nivel: -1, cargando: true }, { nivel: "45", cargando: false }, { nivel: 45, cargando: "no" }, { nivel: 45 }, [45, true], null, "45"].map(B.leerBateria),
    urgente: [
      B.urgente({}, { nivel: 80, cargando: true }),
      B.urgente({ bateria: 80, cargando: true }, { nivel: 79, cargando: true }),
      B.urgente({ bateria: 80, cargando: true }, { nivel: 80, cargando: false }),
      B.urgente({ bateria: 50, cargando: false }, { nivel: 50, cargando: true }),
      B.urgente({ bateria: 21, cargando: false }, { nivel: 20, cargando: false }),
      B.urgente({ bateria: 20, cargando: false }, { nivel: 19, cargando: false }),
      B.urgente({ bateria: 21, cargando: true }, { nivel: 20, cargando: true }),
    ],
  }));
`], { encoding: "utf8" });
let res = null;
try { res = JSON.parse(r.stdout); } catch (e) { ok(false, "bateria.ts se pudo cargar", r.stderr || r.stdout); }
if (res) {
  igual("solo un entero de 0 a 100 y un sí o no; lo demás se ignora",
    res.leer, [{ nivel: 45, cargando: false }, { nivel: 100, cargando: true }, { nivel: 0, cargando: false }, null, null, null, null, null, null, null, null, null]);
  igual("se escribe ya: la primera vez, al desenchufar, al enchufar, al bajar a 20 % sin cargador; no por un punto menos ni ya baja",
    res.urgente, [true, false, true, true, true, false, false]);
}

const fn = leer("supabase/functions/centroamericano-mesa/index.ts");
ok(/import \{ leerBateria, urgente \} from "\.\/bateria\.ts"/.test(fn), "la función usa bateria.ts");
ok(/\.from\("centroamericano_asignaciones"\)\s*\.select\("[^"]*\bbateria, cargando\b[^"]*"\)\s*\.eq\("token", token\)/.test(fn), "la fila del token trae la batería de antes, para comparar");
ok(/const bateria = leerBateria\(cuerpo\.bateria\);/.test(fn) && /if \(!toca && !\(bateria && urgente\(a, bateria\)\)\) return;/.test(fn),
  "escribe cada 20 s, o enseguida si es urgente");
ok(/Object\.assign\(cambio, \{ bateria: bateria\.nivel, cargando: bateria\.cargando, bateria_en: ahora \}\)/.test(fn) && /update\(cambio\)\.eq\("id", a\.id\)/.test(fn),
  "con su hora (bateria_en) y en SU fila");
ok(fs.existsSync(path.join(RAIZ, "supabase/functions/centroamericano-mesa/bateria.ts")), "bateria.ts va con la función (no es de _compartido)");

console.log("\n=== La tablet la manda ===");
const tab = leer("js/centroamericano-arbitro.js");
ok(/navigator\.getBattery\(\)\.then\(\(b\) => \{ bateria = b; \}\)/.test(tab) && /nivel: Math\.round\(bateria\.level \* 100\), cargando: !!bateria\.charging/.test(tab),
  "lee navigator.getBattery() como porcentaje entero");
ok(/body: Object\.assign\(\{ action: accion, token: token\(\), bateria: datosBateria\(\) \}, cuerpo \|\| \{\}\)/.test(tab), "en cada pedido a la función");

console.log("\n=== La Mesa del principal ===");
const C = require("../js/centroamericano-mesas.js");
const t0 = new Date("2026-12-27T15:00:00Z");
const hace = (s) => new Date(t0.getTime() - s * 1000).toISOString();
igual("baja: sin cargador y 20 % o menos, escrito",
  [C.bateriaTablet({ bateria: 20, cargando: false, bateria_en: hace(10) }, t0), C.bateriaTablet({ bateria: 21, cargando: false, bateria_en: hace(10) }, t0).baja, C.bateriaTablet({ bateria: 5, cargando: true, bateria_en: hace(10) }, t0)],
  [{ baja: true, cargando: false, texto: "🔋 Tablet: 20 %, sin cargador: que la conecte ya." }, false, { baja: false, cargando: true, texto: "🔋 Tablet: 5 %, cargando." }]);
igual("una lectura de hace más de 5 min o sin hora no se muestra; sin batería, tampoco",
  [C.bateriaTablet({ bateria: 50, cargando: false, bateria_en: hace(301) }, t0), C.bateriaTablet({ bateria: 50, cargando: false, bateria_en: null }, t0), C.bateriaTablet({ bateria: null, bateria_en: hace(1) }, t0), C.bateriaTablet({ bateria: 50, cargando: false, bateria_en: hace(299) }, t0).texto],
  [null, null, null, "🔋 Tablet: 50 %, sin cargador."]);
const pag = leer("js/centroamericano-mesas-pagina.js");
ok(/const bat = linea \? C\.bateriaTablet\(a, new Date\(\)\) : null;/.test(pag), "solo de la tablet conectada ahora");
ok(/C\.bateriaTablet\(a, ahora\)\.texto : null\]\)\]\);/.test(pag), "un cambio de batería vuelve a pintar la tabla (va en la firma)");

console.log("\n=== La base ===");
const mig = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).find((f) => /_centroamericano_bateria_tablet\.sql$/.test(f));
const sql = mig ? leer("supabase/migraciones/" + mig) : "";
ok(/add column bateria smallint check \(bateria between 0 and 100\)/.test(sql) && /add column cargando boolean/.test(sql) && /add column bateria_en timestamptz/.test(sql), "las tres columnas, con el rango en la base");
ok(!/grant|create policy|alter policy/i.test(sql.replace(/^--.*$/gm, "")), "sin permisos nuevos: solo la función la escribe");
const inv = leer("supabase/esquema/inventario-academia.txt");
ok(/centroamericano_asignaciones[^\n]*\bbateria_en\b/.test(inv) || /bateria_en/.test(inv), "el retrato del esquema la tiene");

if (fallos) { console.log("\n✗ " + fallos + " comprobación(es) fallaron"); process.exit(1); }
console.log("\n✓ Todo en orden");

/*! rev bfb5bbb0d2d82f9f */
