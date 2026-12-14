#!/usr/bin/env node
/* Comprueba la etapa 1 del Fair Play del Metropolitano 2026 (ver «Fair Play del Metropolitano, etapa 1» en
 * docs/decisiones/juegos-y-torneos.md), sin base de datos ni navegador:
 *   - la migración: las dos tablas con RLS, nada escribible directo, las funciones que escriben con su permiso
 *     (soy_admin() con coalesce y auth.uid() envuelto), y las dos que solo llama la clave de servicio;
 *   - la Edge Function: el token se valida antes de cualquier lectura, solo se leen los controles pendientes,
 *     y su línea está en supabase/esquema/funciones-desplegadas.txt con verify_jwt en false;
 *   - las páginas: sin atributos on…, sin alert/confirm/prompt, y el número de WhatsApp (de 8 dígitos, el 506)
 *     y el mensaje salen bien;
 *   - la privacidad lo dice.
 * Un fallo sale con código 1 y dice cuál. Se corre solo, o con verificar-todo.js.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), "utf8");
let fallos = 0;
function cierto(nombre, ok, detalle) {
  if (ok) console.log("  ok  " + nombre);
  else { fallos++; console.log("  FALLA " + nombre + (detalle ? " — " + detalle : "")); }
}

// ---------- 1. la migración
const MIG = leer("supabase/migraciones/20261214010936_metropolitano_fair_play_control.sql");
const sinComentarios = MIG.replace(/--[^\n]*/g, "");
console.log("La migración del control:");
cierto("las dos tablas tienen RLS", /enable row level security/.test(MIG) && (MIG.match(/enable row level security/g) || []).length >= 2);
cierto("ninguna tabla es escribible directo: revoke all a public, anon y authenticated",
  /revoke all on public\.metropolitano_fp_enlaces from public, anon, authenticated/.test(MIG) &&
  /revoke all on public\.metropolitano_fp_controles from public, anon, authenticated/.test(MIG));
cierto("el enlace solo deja cambiar nombre, vence y revocada (no el token ni el creador)",
  /grant update \(nombre, vence, revocada\) on public\.metropolitano_fp_enlaces to authenticated/.test(MIG) &&
  !/grant update \(.*token/.test(MIG));
cierto("auth.uid() va envuelto en las políticas", !/with check \(creada_por = auth\.uid\(\)/.test(sinComentarios) && !/using \(auth\.uid\(\)/.test(sinComentarios));
cierto("marcar y anular piden el permiso de quien administra con coalesce (un nulo no deja pasar)",
  (sinComentarios.match(/coalesce\(\(select public\.soy_admin\(\)\), false\)/g) || []).length === 2);
cierto("metropolitano_fp_contactado solo la puede llamar la clave de servicio",
  /revoke execute on function public\.metropolitano_fp_contactado\(uuid, text, text\) from public, anon, authenticated;/.test(MIG) &&
  /grant execute on function public\.metropolitano_fp_contactado\(uuid, text, text\) to service_role;/.test(MIG));
cierto("metropolitano_fp_pendientes solo la clave de servicio",
  /revoke execute on function public\.metropolitano_fp_pendientes\(\) from public, anon, authenticated;/.test(MIG) &&
  /grant execute on function public\.metropolitano_fp_pendientes\(\) to service_role;/.test(MIG));
cierto("marcar y anular, para quien administra, con su revoke a public y anon",
  /revoke execute on function public\.metropolitano_fp_marcar\(uuid, text, text\) from public, anon;/.test(MIG) &&
  /revoke execute on function public\.metropolitano_fp_anular\(uuid, text\) from public, anon;/.test(MIG));
cierto("pendientes solo lista los controles pendientes de inscripciones no anuladas",
  /where c\.estado = 'pendiente'/.test(MIG) && /i\.estado <> 'anulada'/.test(MIG));
cierto("las tablas quedan en la bitácora de auditoría", (MIG.match(/create trigger auditar/g) || []).length === 2);
cierto("un jugador tiene un solo control pendiente (índice único parcial)",
  /create unique index metropolitano_fp_controles_uno_pendiente on public\.metropolitano_fp_controles \(inscripcion_id\) where estado = 'pendiente'/.test(MIG));

// ---------- 2. la Edge Function y su línea de despliegue
console.log("La Edge Function:");
const FN = leer("supabase/functions/metropolitano-fair-play/index.ts");
const iToken = FN.indexOf("/^[0-9a-f]{64}$/.test(token)");
const iLeer = FN.indexOf('accion === "leer"');
const iRevoc = FN.indexOf("e.revocada");
const iVence = FN.indexOf("new Date(e.vence)");
const iPend = FN.indexOf('rpc("metropolitano_fp_pendientes"');
cierto("el token se valida antes de cualquier lectura", iToken > 0 && iToken < iRevoc && iRevoc < iLeer && iVence < iLeer);
cierto("un enlace apagado o vencido no lee nada", iRevoc > 0 && iVence > 0 && iRevoc < iLeer && iVence < iLeer);
cierto("«leer» solo trae los controles pendientes (la función de la base)", iPend > iLeer);
cierto("«contactado» exige un id de control con formato", /\[0-9a-f-\]\{36\}/.test(FN));
const desplegadas = leer("supabase/esquema/funciones-desplegadas.txt");
cierto("la función está en funciones-desplegadas.txt con verify_jwt en false",
  /^metropolitano-fair-play\s+false\s/m.test(desplegadas));

// ---------- 3. las páginas
console.log("Las páginas:");
const PAGINAS = ["metropolitano-control.html", "metropolitano-fair-play.html", "js/metropolitano-control.js", "js/metropolitano-fair-play.js"];
for (const p of PAGINAS) {
  const src = leer(p);
  cierto(p + ": sin atributos on…", !/\son[a-z]+\s*=/i.test(src.replace(/<!--[\s\S]*?-->/g, "")));
  cierto(p + ": sin alert, confirm ni prompt", !/\b(alert|confirm|prompt)\s*\(/.test(src.replace(/\/\/[^\n]*/g, "")));
}
const CONTROL = leer("metropolitano-control.html");
cierto("metropolitano-control.html pide sesión y quien no administra ve «denegado»",
  /login\.html/.test(leer("js/metropolitano-control.js")) && /is_admin/.test(leer("js/metropolitano-control.js")) && /id="denegado"/.test(CONTROL));
cierto("el encargado no lee el número de emergencia de otra forma que por la función",
  !/from\("metropolitano_inscripciones"\)/.test(leer("js/metropolitano-fair-play.js")));
cierto("la página del encargado no lleva el guardia de sesión (entra sin cuenta)",
  !/guardia: inicio/.test(leer("metropolitano-fair-play.html")));

// Número de WhatsApp y mensaje: se saca la función real de su archivo y se prueba.
const FP = leer("js/metropolitano-fair-play.js");
const mNum = FP.match(/function numeroWhatsApp\(tel\) \{[\s\S]*?\n  \}/);
cierto("numeroWhatsApp está en su sitio", !!mNum);
if (mNum) {
  const numeroWhatsApp = require("vm").runInNewContext("(" + mNum[0] + ")");
  const casos = [["8888 8888", "50688888888"], ["+506 8888-8888", "50688888888"], ["00506 8888 8888", "50688888888"],
    ["+34 612 345 678", "34612345678"], ["8888-8888", "50688888888"]];
  for (const [entrada, esperado] of casos) {
    const obtenido = numeroWhatsApp(entrada);
    cierto("el número «" + entrada + "» sale como " + esperado, obtenido === esperado, "salió " + obtenido);
  }
}
cierto("el mensaje de WhatsApp va de usted y no acusa", /Le escribo|Le agradecemos/.test(FP) && !/trampa|tramposo|sospech/i.test(FP));

// ---------- 4. la privacidad
console.log("La privacidad:");
cierto("privacidad.html dice para qué sirve el número de emergencia en los controles",
  /para avisarle por WhatsApp; lo ve solo quien tiene el enlace del encargado/.test(leer("privacidad.html")));

console.log(fallos ? "\n" + fallos + " comprobación(es) fallaron." : "\nTodo en orden.");
process.exitCode = fallos ? 1 : 0;

/*! rev bfb5bbb0d2d82f9f */
