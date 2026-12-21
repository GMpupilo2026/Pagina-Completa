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
    JSON.stringify(x.lista) === JSON.stringify({ "6500170": { activo: true, carnet: "0001", elo: 2543, k: 10 }, "6500374": { activo: false, carnet: "0003", elo: 2430, k: 10 } }), JSON.stringify(x.lista));
  cierto("quien tiene ID FIDE «0» (solo carné) no entra: sin ID FIDE no se sabe quién es", x.lista && !("0" in x.lista) && Object.keys(x.lista).length === 2);
  cierto("con cada uno, su Elo nacional (RATING) y su factor K (FACTOR_K), para la lista del pareo", x.lista && x.lista["6500170"].elo === 2543 && x.lista["6500170"].k === 10);
  cierto("sin las columnas RATING y FACTOR_K la licencia se lee igual, sin elo ni k", x.movida && !("elo" in x.movida["6500170"]) && !("k" in x.movida["6500170"]));
  cierto("con las columnas en otro orden se lee igual (y «si» en minúscula también vale)", JSON.stringify(x.movida) === JSON.stringify({ "6500170": { activo: true, carnet: "0001" } }), JSON.stringify(x.movida));
  cierto("si falta la columna ACTIVO, dice que la lista cambió (null) en vez de contestar cualquier cosa", x.sinActivo === null && x.vacia === null);
  cierto("la fecha de la lista sale del nombre del archivo", x.fecha === "2026-12-01" && x.sinFecha === null, JSON.stringify([x.fecha, x.sinFecha]));
}

console.log("\n=== La función licencia-fca ===");
const fn = leer("supabase/functions/licencia-fca/index.ts");
cierto("lee la lista oficial de fcacostarica.com con lista.ts", /fcacostarica\.com\/sistema\/EloCR_CSV\.php/.test(fn) && /from "\.\/lista\.ts"/.test(fn));
cierto("la guarda en memoria una hora (no le pide la lista a la Federación en cada consulta)", /VIGENCIA = 60 \* 60 \* 1000/.test(fn) && /Date\.now\(\) - guardada\.en < \(forzar \? MIN_SINCRONIZAR : VIGENCIA\)/.test(fn));
cierto("recibe solo ID FIDE (dígitos), con un techo por pedido", /body\.ids/.test(fn) && fn.includes(String.raw`.replace(/\D+/g, "")`) && /MAX_IDS/.test(fn) && !/body\.(nombres|documento|correo)/.test(fn));
const desplegadas = leer("supabase/esquema/funciones-desplegadas.txt");
cierto("está en el retrato de funciones desplegadas, sin exigir sesión (el formulario es público)", /^licencia-fca\s+false\s+/m.test(desplegadas));
cierto("cada lista nueva la guarda en la base (fca_licencias_cargar, con la clave de servicio)",
  /admin\.rpc\("fca_licencias_cargar"/.test(fn) && /SUPABASE_SERVICE_ROLE_KEY/.test(fn) && /cargadaEnLaBase = await guardarEnLaBase\(mapa/.test(fn));
cierto("y la tarea programada la sincroniza cada hora (sin bajarla más de una vez cada 10 minutos)",
  /body\.sincronizar === true/.test(fn) && /MIN_SINCRONIZAR = 10 \* 60 \* 1000/.test(fn) && /^licencia-fca\s+20 \* \* \* \*\s+activo=true/m.test(leer("supabase/esquema/cron.txt")));

console.log("\n=== La licencia de un torneo (₡5 000): las reglas ===");
const R = require("../js/metropolitano-reglas.js");
const L = (o) => R.licenciaCrc(Object.assign({ rol: "jugador", federacion: "CRC", origen: "cr", fideId: "6544126", estado: "sin", nacimiento: "1990-02-02" }, o));
cierto("sin la licencia activa o sin aparecer en la lista paga ₡5 000; con ella, nada", L({}) === 5000 && L({ estado: "no_aparece" }) === 5000 && L({ estado: "con" }) === 0);
cierto("sin ID FIDE la paga (no hay cómo comprobarla); sin lista cargada, a quien tiene ID FIDE no se le cobra", L({ fideId: null, estado: undefined }) === 5000 && L({ estado: null }) === 0);
cierto("no la pagan el invitado (GM, IM, WGM), el mayor de 65 (por año, desde 1961), el de otra federación ni quien no juega",
  L({ titulo: "IM" }) === 0 && L({ nacimiento: "1961-12-31" }) === 0 && L({ nacimiento: "1962-01-01" }) === 5000 && L({ federacion: "GUA", origen: "fuera" }) === 0 && L({ rol: "entrenador" }) === 0
  && L({ federacion: "", origen: "cr", fideId: null }) === 5000);
const conLic = R.precio({ rol: "jugador", torneos: ["A"], metodo: "colones", hoy: "2026-12-02", nacimiento: "1990-01-01", factura: true, licenciaCrc: 5000 });
const sinLic = R.precio({ rol: "jugador", torneos: ["A"], metodo: "colones", hoy: "2026-12-02", nacimiento: "1990-01-01", factura: true });
cierto("en el precio va aparte, después del IVA (no lo lleva) y exacta en colones: ₡5 000 más",
  conLic.iva === sinLic.iva && conLic.crc - sinLic.crc === 5000 && conLic.lineas.some((l) => l.torneo === "LICENCIA" && l.usd === 10.87), JSON.stringify([conLic.crc, sinLic.crc, conLic.iva, sinLic.iva]));
const conCodigo = R.precio({ rol: "jugador", torneos: ["A"], metodo: "colones", hoy: "2026-12-02", nacimiento: "1990-01-01", licenciaCrc: 5000, descuento: 100 });
cierto("y el código de descuento no la baja: con el 100 % queda solo la licencia", conCodigo.usd === 10.87 && conCodigo.crc === 5000, JSON.stringify([conCodigo.usd, conCodigo.crc]));

console.log("\n=== La base ===");
const mig = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).filter((f) => /_metropolitano_licencia_cobro\.sql$/.test(f)).map((f) => leer("supabase/migraciones/" + f))[0] || "";
cierto("la migración guarda la lista y cobra en metropolitano_inscribir con las mismas reglas",
  /create table interno\.fca_licencias/.test(mig) && /interno\.metropolitano_licencia_crc\(r->>'rol', r->>'titulo'/.test(mig) && /in \('GM', 'IM', 'WGM'\) then return 0/.test(mig)
  && /2026 - left\(p_nacimiento, 4\)::int >= 65 then return 0/.test(mig) && /if coalesce\(btrim\(p_fide\), ''\) = '' then return 5000/.test(mig));
cierto("la suma después del IVA (también pide el comprobante) y en colones exacta",
  /La licencia de la FCA, después del IVA: también pide el comprobante\./.test(mig) && /monto_crc = monto_crc \+ \(r->>'licencia_crc'\)::int/.test(mig));
cierto("la carga solo la Edge Function, y una lista de menos de mil jugadores se rechaza",
  /grant execute on function public\.fca_licencias_cargar\(date, jsonb\) to service_role/.test(mig) && /jsonb_array_length\(p_filas\) < 1000/.test(mig));

console.log("\n=== Las páginas y el correo ===");
const cliente = leer("js/pareo/elo-nacional.js");
cierto("el cliente de la función pregunta de a 400 y nunca lanza", /pedir\("licencia-fca", \{ ids: unicos\.slice\(i, i \+ 400\) \}\)/.test(cliente));
cierto("la ficha del federado la muestra", /PareoEloNacional\.licencias\(\[grupo\.fideId\]\)/.test(leer("js/admin-jugador.js")));
const form = leer("js/inscripcion-metropolitano.js");
cierto("el formulario le pregunta a la base (la misma lista con la que cobra) y suma la licencia con R.licenciaCrc",
  /window\.sb\.rpc\("fca_licencia_estado", \{ p_fide: String\(id\) \}\)/.test(form) && /licenciaCrc: yo\.licencia\(\) \}\)/.test(form));
cierto("y no deja mandar mientras no sabe si la tiene", /yo\.licEstado\(\) === "buscando" \|\| yo\.licEstado\(\) === "error"/.test(form));
const ins = leer("js/metropolitano-inscritos.js");
cierto("la lista de inscritos lee de la fila el estado (licencia_fca) y lo que paga (licencia_crc)",
  /\[x\.licencia_fca\]/.test(ins) && /x\.licencia_crc/.test(ins) && !/PareoEloNacional/.test(ins));
// Quien no paga no sale en rojo (21/12/2026: un mayor de 65 sin ID FIDE salía «licencia sin
// comprobar»). Se corre la licenciaDe de la página de verdad, con las reglas de verdad.
{
  const m = ins.match(/\n  function licenciaDe\(x\) \{[\s\S]*?\n  \}\n/);
  const licenciaDe = m ? new Function("R", m[0] + "return licenciaDe;")(R) : () => "?";
  const D = (o) => licenciaDe(Object.assign({ rol: "jugador", federacion: "CRC", origen: "cr", fide_id: null, licencia_fca: null, titulo: null, nacimiento: "1990-02-02" }, o));
  const casos = [D({}), D({ nacimiento: "1960-10-23" }), D({ nacimiento: "1961-12-31" }), D({ nacimiento: "1962-01-01" }), D({ titulo: "IM" }),
    D({ fide_id: "6544126", licencia_fca: "sin", nacimiento: "1950-01-01" }), D({ fide_id: "6544126", licencia_fca: "sin" }), D({ fide_id: "6544126", licencia_fca: "con" }),
    D({ federacion: "GUA", origen: "fuera" })];
  const esperado = ["sin_fide", "exento", "exento", "sin_fide", "exento", "exento", "no_activa", "al_dia", ""];
  cierto("en la lista, el mayor de 65 y el titulado invitado no pagan (exento, en verde), tengan o no ID FIDE; los demás, como antes",
    JSON.stringify(casos) === JSON.stringify(esperado), JSON.stringify(casos));
  cierto("y el exento lleva la etiqueta escrita en verde y no entra en el filtro de «sin licencia»",
    /exento: "✓ No paga licencia FCA \(mayor de 65 o titulado invitado\)"/.test(ins) && /sin_fide: ROJO_LIC, exento: VERDE_LIC/.test(ins)
    && /\["no_activa", "no_aparece", "sin_fide"\]\.includes\(licenciaDe\(x\)\)/.test(ins));
}
const correo = leer("supabase/functions/metropolitano-correo/correo.ts"), correoIdx = leer("supabase/functions/metropolitano-correo/index.ts");
cierto("el correo de confirmación dice que el monto incluye la licencia, y a los ya inscritos les llega el aviso",
  /\["Licencia FCA", "Incluye la licencia de un torneo/.test(correo) && /export function correoLicencia/.test(correo)
  && /mandarTomados\(admin, apiKey, "metropolitano_licencia_aviso_tomar", correoLicencia\)/.test(correoIdx) && /licencia_crc, licencia_avisar/.test(correoIdx));

console.log(fallos ? `\n✗ ${fallos} comprobación(es) fallaron.` : "\n✓ Todo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
