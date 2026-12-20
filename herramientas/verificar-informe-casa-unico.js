/* ===== Los informes a la casa salen UNA vez por destinatario y período =====
 *
 *   node herramientas/verificar-informe-casa-unico.js
 *
 * El 19 y el 20/12/2026 los informes a la casa salieron dos veces a cada
 * destinatario, con milisegundos de diferencia: la tanda de
 * `informes-encargados` llega dos veces por hora (dos POST de pg_net con una
 * sola tarea en cron.job) y las dos corridas mandaban. Ahora cada correo se
 * reserva antes en `informes_casa_envios`, con índice único (alumno, correo,
 * período): supabase/functions/informes-encargados/envio-unico.ts.
 *
 * Sin navegador ni red:
 *   - corre dos tandas A LA VEZ contra un doble que hace cumplir el índice
 *     único (herramientas/casos-envio-unico.mts) y cuenta los correos;
 *   - si Resend falla, la reserva se suelta y la tanda siguiente lo manda;
 *   - la tanda de index.ts pasa por enviarUnaVez() para la bienvenida y el
 *     informe, y manda la clave de idempotencia a Resend;
 *   - la migración crea el índice único y no abre la tabla a nadie.
 *
 * Ver «Uno solo por destinatario y período» en docs/decisiones/informes.md.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const RAIZ = path.join(__dirname, "..");
const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", path.join(__dirname, "casos-envio-unico.mts")],
  { cwd: RAIZ, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
if (r.status !== 0) { console.error("No se pudieron correr los casos:\n" + (r.stderr || r.stdout)); process.exit(1); }
const casos = JSON.parse(r.stdout);

let fallos = 0;
function igual(nombre, a, b) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) { console.log("  ✗ " + nombre + "\n      esperaba: " + sb + "\n      salió:    " + sa); fallos += 1; }
  else console.log("  ✓ " + nombre);
}

console.log("\n=== Dos tandas a la vez ===");
const d = casos.dobles;
const porDestino = {};
for (const m of d.mandados) { const k = m.split("|").slice(0, 2).join("|"); porDestino[k] = (porDestino[k] || 0) + 1; }
igual("cada destinatario y período recibe uno solo", Object.values(porDestino).every((n) => n === 1), true);
igual("salen 4 correos (la misma dirección escrita distinto es un destinatario)", d.mandados.length, 4);
igual("entre las dos corridas: 4 mandados y 6 saltados", [d.a.mandados + d.b.mandados, d.a.saltados + d.b.saltados], [4, 6]);
igual("los 4 quedan anotados como enviados", [d.filas, d.enviados], [4, 4]);

console.log("\n=== Si Resend falla, la próxima tanda lo vuelve a intentar ===");
const re = casos.reintento;
igual("la primera manda 3 y falla 1", [re.primera.mandados, re.primera.fallos], [3, 1]);
igual("la reserva del que falló se suelta", re.filasTrasFallo, 3);
igual("la segunda manda solo el que faltaba", [re.segunda.mandados, re.segunda.saltados], [1, 4]);

console.log("\n=== Las claves ===");
const c = casos.claves;
igual("el día es el de Costa Rica (UTC-6)", [c.dia, c.diaSig], ["2026-12-20", "2026-12-21"]);
igual("informe: frecuencia y día", c.semanal, "semanal:2026-12-20");
igual("bienvenida: también con su día", c.bienvenida, "bienvenida:2026-12-20");
igual("la clave de Resend no distingue mayúsculas ni espacios", c.idem, "informe-casa/a2/casa@ejemplo.com/diario:2026-12-20");

console.log("\n=== La tanda de la Edge Function ===");
const idx = fs.readFileSync(path.join(RAIZ, "supabase/functions/informes-encargados/index.ts"), "utf8");
const tanda = idx.slice(idx.indexOf('if (accion === "tanda")'), idx.indexOf("lo que pide una persona"));
igual("reserva con enviarUnaVez() antes de mandar", /await enviarUnaVez\(admin, e, periodo, ahora,/.test(tanda), true);
igual("la bienvenida y el informe pasan por la reserva",
  /enviarUnaVez\([^]*?mandarBienvenida\(e, clave\)[^]*?mandar\([^;]*clave\)/.test(tanda), true);
igual("no queda ningún mandar() fuera de la reserva",
  (tanda.match(/\bmandar(Bienvenida)?\(/g) || []).length, 2);
igual("si otra corrida ya lo tiene, lo salta", /r\.estado === "saltado"\) \{ saltados \+= 1; continue; \}/.test(tanda), true);
igual("ultimo_envio_at se marca después de mandar", /r\.estado === "fallo"[^]*?ultimo_envio_at: ahora\.toISOString\(\)/.test(tanda), true);
igual("Resend recibe la clave de idempotencia", /"Idempotency-Key": clave/.test(idx), true);

console.log("\n=== La migración ===");
const dir = path.join(RAIZ, "supabase/migraciones");
const mig = fs.readdirSync(dir).filter((f) => f.endsWith(".sql"))
  .map((f) => fs.readFileSync(path.join(dir, f), "utf8")).find((s) => /create table public\.informes_casa_envios/.test(s)) || "";
igual("crea la tabla de reservas", mig.length > 0, true);
igual("índice único (alumno, lower(correo), período)",
  /create unique index \w+\s+on public\.informes_casa_envios \(student_id, lower\(email\), periodo\)/.test(mig), true);
igual("RLS activa y cerrada a public, anon y authenticated",
  /enable row level security/.test(mig) && /revoke all on public\.informes_casa_envios from public, anon, authenticated/.test(mig) && !/create policy/.test(mig), true);

console.log(fallos ? `\n✗ ${fallos} comprobación(es) fallaron.` : "\n✓ Todo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
