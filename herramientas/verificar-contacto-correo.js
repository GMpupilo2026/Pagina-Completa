/* El WhatsApp de los correos a la casa: el de la academia del alumno.

   El 8/12/2026 un alumno de CCDR San José recibía en sus correos (informes a
   la casa, informe de un examen, avisos de cobro) el WhatsApp general de
   consultas, que era el de ADAPZ, aunque su academia tenía el suyo. Ahora
   contactoDeConsultas(admin, alumnoId) le pregunta a la base
   whatsapp_de_alumno() y, si falla, lee el general como antes.

   Lo que comprueba, sin red ni base (con un doble del cliente):

   - con alumno, el número de su academia, escrito legible y con wa.me;
   - si la pregunta falla o no contesta nada, el general;
   - sin alumno, el general sin preguntar nada;
   - sin ningún número, null (no se inventa uno);
   - los tres correos le pasan el alumno, y la migración deja la función solo
     para la service role.

   Ver «El alumno escribe al WhatsApp de SU academia» en
   docs/decisiones/cobros-acceso-y-tienda.md.

       node herramientas/verificar-contacto-correo.js                        */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { pathToFileURL } = require("url");

const RAIZ = path.join(__dirname, "..");
let fallos = 0;
function cierto(nombre, valor, detalle) {
  if (valor) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; }
}

const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e",
  `import { contactoDeConsultas, telefonoLegible } from ${JSON.stringify(pathToFileURL(path.join(RAIZ, "supabase/functions/_compartido/contacto-academia.ts")).href)};
   // Un doble del cliente: la tabla de ajustes y la rpc, y apunta qué le pidieron.
   const doble = (general, rpc) => {
     const pedidos = [];
     return { pedidos,
       from: (t) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { pedidos.push("from:" + t); return { data: general == null ? null : { valor: general } }; } }) }) }),
       rpc: async (f, a) => { pedidos.push("rpc:" + f + ":" + (a && a.p_alumno)); if (rpc instanceof Error) throw rpc; return rpc; },
     };
   };
   const out = {};
   let d = doble("+506 8309-2291", { data: "50684554870", error: null });
   out.academia = { c: await contactoDeConsultas(d, "alumno-1"), pedidos: d.pedidos };
   d = doble("+506 8309-2291", { data: null, error: { message: "function whatsapp_de_alumno does not exist" } });
   out.error = { c: await contactoDeConsultas(d, "alumno-1"), pedidos: d.pedidos };
   d = doble("+506 8309-2291", new Error("red caída"));
   out.lanza = { c: await contactoDeConsultas(d, "alumno-1") };
   d = doble("+506 8309-2291", { data: "   ", error: null });
   out.vacio = { c: await contactoDeConsultas(d, "alumno-1") };
   d = doble("+506 8309-2291", { data: "50684554870", error: null });
   out.sinAlumno = { c: await contactoDeConsultas(d), pedidos: d.pedidos };
   d = doble(null, { data: null, error: null });
   out.ninguno = { c: await contactoDeConsultas(d, "alumno-1") };
   out.legible = [telefonoLegible("50684554870"), telefonoLegible("8455 4870"), telefonoLegible("+1 555 123 4567")];
   process.stdout.write(JSON.stringify(out));`], { encoding: "utf8" });
if (r.status !== 0) { console.log(r.stderr); process.exit(1); }
const out = JSON.parse(r.stdout);
const j = (x) => JSON.stringify(x);

console.log("\nEl número");
cierto("con alumno, el de su academia, legible y con wa.me",
  j(out.academia.c) === j({ texto: "+506 8455-4870", enlace: "https://wa.me/50684554870" }), j(out.academia.c));
cierto("y se lo pregunta a whatsapp_de_alumno con ese alumno", out.academia.pedidos.includes("rpc:whatsapp_de_alumno:alumno-1"), j(out.academia.pedidos));
cierto("si la base contesta con error, el general",
  j(out.error.c) === j({ texto: "+506 8309-2291", enlace: "https://wa.me/50683092291" }), j(out.error.c));
cierto("si la pregunta revienta, también el general", out.lanza.c && out.lanza.c.enlace === "https://wa.me/50683092291", j(out.lanza.c));
cierto("si contesta vacío, el general", out.vacio.c && out.vacio.c.enlace === "https://wa.me/50683092291", j(out.vacio.c));
cierto("sin alumno, el general y sin preguntar por ninguno",
  out.sinAlumno.c && out.sinAlumno.c.enlace === "https://wa.me/50683092291" && !out.sinAlumno.pedidos.some((p) => p.startsWith("rpc:")), j(out.sinAlumno));
cierto("sin ningún número, null: no se inventa uno", out.ninguno.c === null, j(out.ninguno.c));
cierto("el número se escribe como una persona (y uno de afuera se deja igual)",
  j(out.legible) === j(["+506 8455-4870", "+506 8455-4870", "+1 555 123 4567"]), j(out.legible));

console.log("\nLos correos le pasan el alumno");
const leer = (p) => fs.readFileSync(path.join(RAIZ, "supabase/functions", p), "utf8");
const examen = leer("informe-examen/index.ts");
cierto("el informe de un examen", examen.includes("contactoDeConsultas(admin, inf.alumno_id)"));
const casa = leer("informes-encargados/index.ts");
const sinAlumnoCasa = (casa.match(/contactoDeConsultas\(admin\)/g) || []).length;
cierto("los informes a la casa (ninguna llamada sin alumno)", sinAlumnoCasa === 0 && /contactoDeConsultas\(admin, /.test(casa), "sin alumno: " + sinAlumnoCasa);
const cobros = leer("cobros-recordatorios/index.ts");
const conGeneral = (cobros.match(/sitio: SITE_URL, contacto,/g) || []).length;
cierto("los avisos de cobro: solo la muestra usa el general",
  conGeneral === 1 && /cobros: ejemplo, sitio: SITE_URL, contacto,/.test(cobros), "con el general: " + conGeneral);
cierto("y el aviso de las cuentas, el del mismo alumno que el remitente",
  cobros.includes("contactoDeConsultas(admin, f.alumnos[0])") && cobros.includes("contacto: contactoAl?.texto"));

console.log("\nLa migración");
const mig = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).find((f) => /_whatsapp_de_alumno\.sql$/.test(f));
const sql = mig ? fs.readFileSync(path.join(RAIZ, "supabase/migraciones", mig), "utf8") : "";
cierto("existe", !!mig);
cierto("la academia solo cuenta si es UNA, como marca_de_alumno", /count\(\*\) from public\.academia_miembros x where x\.persona_id = p_alumno\) = 1/.test(sql));
cierto("cae al general (whatsapp_consultas)", sql.includes("'whatsapp_consultas'"));
cierto("solo la service role puede llamarla",
  /revoke execute on function public\.whatsapp_de_alumno\(uuid\) from public, anon, authenticated;/.test(sql)
  && /grant execute on function public\.whatsapp_de_alumno\(uuid\) to service_role;/.test(sql));

console.log(fallos ? `\n${fallos} comprobación(es) fallaron.` : "\nTodo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
