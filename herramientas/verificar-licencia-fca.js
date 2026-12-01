/* La licencia de la Federación Costarricense de Ajedrez (Edge Function
   licencia-fca), sin navegador:
   - el lector de la lista oficial (supabase/functions/licencia-fca/lista.ts)
     busca las columnas por su nombre, toma ACTIVO = SI como «al día», salta a
     quien no tiene ID FIDE y dice que la lista cambió si falta una columna;
   - la función contesta solo por ID FIDE, guarda la lista una hora y está en
     el retrato de las funciones desplegadas;
   - las tres páginas la usan (la ficha del federado, el formulario y la lista
     de inscritos del Metropolitano).
   Lo que se ve en las páginas lo prueban verificar-ficha-federado.js y
   verificar-metropolitano.js.

   Ver «La licencia de la Federación» en docs/decisiones/juegos-y-torneos.md.

       node herramientas/verificar-todo.js licencia-fca                       */
"use strict";
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const RAIZ = path.join(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");
let fallos = 0;
function cierto(nombre, valor, detalle) {
  if (valor) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + (detalle !== undefined ? "\n      " + detalle : "")); fallos++; }
}

console.log("\n=== lista.ts: leer la lista oficial de la FCA ===");
const CSV = [
  "﻿RANK;TITULO;NOMBRE;RATING;FACTOR_K;FED;RAMA;FECHA NACIMIENTO;CLUB;FIDE ID;FIDE_RT;FIDE_K;RAPID_RT;RAPID_K;BLITZ_RT;BLITZ_K;CARNET;ACTIVO;",
  "1;GM;Gonzalez Acosta, Bernal;2543;10;CRC;m;1973;Ajedrez Belen;6500170;2453;10;2405;10;2441;10;0001;SI;",
  "4;IM;Minero Pineda, Sergio;2430;10;CRC;m;1974;;6500374;2330;10;2372;20;2384;20;0003;NO;",
  "344;;Wong Au, Chun Pan;1903;20;CRC;m;1970;;0;0;0;0;0;0;0;0291;SI;",
  "",
].join("\r\n");
// La misma lista con las columnas en otro orden: se buscan por el nombre.
const MOVIDA = "ACTIVO;CARNET;NOMBRE;FIDE ID\nsi;0001;Gonzalez Acosta, Bernal;6500170\n";
const SIN_ACTIVO = "RANK;NOMBRE;FIDE ID;CARNET\n1;Gonzalez Acosta, Bernal;6500170;0001\n";
const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", `
  const m = await import(${JSON.stringify(require("url").pathToFileURL(path.join(RAIZ, "supabase/functions/licencia-fca/lista.ts")).href)});
  const [csv, movida, sinActivo] = JSON.parse(process.argv[1]);
  const obj = (x) => x && Object.fromEntries(x);
  process.stdout.write(JSON.stringify({ lista: obj(m.leerLista(csv)), movida: obj(m.leerLista(movida)), sinActivo: m.leerLista(sinActivo), vacia: m.leerLista(""),
    fecha: m.fechaDe('attachment; filename="lista-completa-2026_12_01.csv"'), sinFecha: m.fechaDe(null) }));
`, JSON.stringify([CSV, MOVIDA, SIN_ACTIVO])], { cwd: RAIZ, encoding: "utf8" });
if (r.status !== 0) cierto("se pudo cargar lista.ts", false, r.stderr || r.stdout);
else {
  const x = JSON.parse(r.stdout);
  cierto("ACTIVO «SI» es al día y «NO» no, cada uno con su carné, por ID FIDE",
    JSON.stringify(x.lista) === JSON.stringify({ "6500170": { activo: true, carnet: "0001" }, "6500374": { activo: false, carnet: "0003" } }), JSON.stringify(x.lista));
  cierto("quien tiene ID FIDE «0» (solo carné) no entra: sin ID FIDE no se sabe quién es", x.lista && !("0" in x.lista) && Object.keys(x.lista).length === 2);
  cierto("con las columnas en otro orden se lee igual (y «si» en minúscula también vale)", JSON.stringify(x.movida) === JSON.stringify({ "6500170": { activo: true, carnet: "0001" } }), JSON.stringify(x.movida));
  cierto("si falta la columna ACTIVO, dice que la lista cambió (null) en vez de contestar cualquier cosa", x.sinActivo === null && x.vacia === null);
  cierto("la fecha de la lista sale del nombre del archivo", x.fecha === "2026-12-01" && x.sinFecha === null, JSON.stringify([x.fecha, x.sinFecha]));
}

console.log("\n=== La función licencia-fca ===");
const fn = leer("supabase/functions/licencia-fca/index.ts");
cierto("lee la lista oficial de fcacostarica.com con lista.ts", /fcacostarica\.com\/sistema\/EloCR_CSV\.php/.test(fn) && /from "\.\/lista\.ts"/.test(fn));
cierto("la guarda en memoria una hora (no le pide la lista a la Federación en cada consulta)", /VIGENCIA = 60 \* 60 \* 1000/.test(fn) && /Date\.now\(\) - guardada\.en < VIGENCIA/.test(fn));
cierto("recibe solo ID FIDE (dígitos), con un techo por pedido", /body\.ids/.test(fn) && fn.includes(String.raw`.replace(/\D+/g, "")`) && /MAX_IDS/.test(fn) && !/body\.(nombres|documento|correo)/.test(fn));
const desplegadas = leer("supabase/esquema/funciones-desplegadas.txt");
cierto("está en el retrato de funciones desplegadas, sin exigir sesión (el formulario es público)", /^licencia-fca\s+false\s+/m.test(desplegadas));

console.log("\n=== Las páginas ===");
const cliente = leer("js/pareo/elo-nacional.js");
cierto("el cliente pregunta de a 400 y nunca lanza", /pedir\("licencia-fca", \{ ids: unicos\.slice\(i, i \+ 400\) \}\)/.test(cliente));
cierto("la ficha del federado la muestra", /PareoEloNacional\.licencias\(\[grupo\.fideId\]\)/.test(leer("js/admin-jugador.js")));
const form = leer("js/inscripcion-metropolitano.js");
cierto("el formulario solo se la revisa a quien juega por Costa Rica", /if \(f\.fed === "CRC" && yo\.rol\(\) === "jugador"\)/.test(form));
const ins = leer("js/metropolitano-inscritos.js");
cierto("la lista de inscritos la pide para los jugadores de CRC con ID FIDE", /x\.rol === "jugador" && x\.federacion === "CRC" && !!x\.fide_id/.test(ins));
cierto("y la página carga el cliente", /<script src="js\/pareo\/elo-nacional\.js"><\/script>\s*<script src="js\/metropolitano-inscritos\.js">/.test(leer("metropolitano-inscritos.html")));

console.log(fallos ? `\n✗ ${fallos} comprobación(es) fallaron.` : "\n✓ Todo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
