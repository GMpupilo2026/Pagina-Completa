#!/usr/bin/env node
/* Verifica los celulares de la organización del Metropolitano 2026:
 * metropolitano-dispositivos.html (administración), metropolitano-dispositivo.html
 * (vincular) y js/metropolitano-dispositivo.js en las páginas de cada tarea
 * (la guarda, la acreditación y el portón).
 *
 * Sin navegador, en el código:
 *   - la migración: cada función de siempre pasa a metropolitano_puede() con
 *     su tarea, el permiso del celular mira la sesión viva (auth.sessions),
 *     canjear solo con la clave de servicio, la tabla con su bitácora y sin
 *     el hash del código en lo que se deja leer;
 *   - acceso-vigente.js no manda al panel de arbitraje a la cuenta de un
 *     celular en sus tres páginas; las tres cargan el script; la Edge Function
 *     está en el armado y en la lista de desplegadas con verify_jwt en false.
 * Con un doble de Supabase (nunca la base real):
 *   - administración: las tarjetas dicen con palabras si está en línea, sin
 *     Fully Kiosk o si todavía no obedeció el bloqueo; «Bloquear todos»
 *     manda p_ids nulo; «Vincular» muestra el QR con el enlace y la cuenta
 *     atrás; «Agregar» llama a la Edge Function con lo escrito;
 *   - en la guarda, con la cuenta de un celular bloqueado: la franja, sin la
 *     barra del Metropolitano ni las migas, y Fully recibe lockKiosk();
 *     desbloqueado, unlockKiosk(); apagado, la página se tapa y queda inerte;
 *   - con otra tarea, la guarda lo manda a la página de su tarea;
 *   - una respuesta que no es la de un celular (el doble de siempre, «[]»)
 *     no toca nada;
 *   - vincular: con otra cuenta abierta pregunta antes; canjea el código en
 *     la Edge Function, abre la sesión con el token_hash y lleva a su tarea.
 *
 * Ver «Los celulares de la organización» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-dispositivos.js   (con el sitio en BASE_URL o en el 8777)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), "utf8");
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

/* ---------------------------------------------------------------- sin navegador */
console.log("=== En el código ===");
{
  const m = leer("supabase/migraciones/20261208180458_metropolitano_dispositivos.sql");
  for (const [f, tarea] of [["metropolitano_guarda_personas()", "guarda"], ["metropolitano_guarda_entregar(int, uuid, text, text, text)", "guarda"],
    ["metropolitano_guarda_devolver(uuid, text, text, text)", "guarda"], ["metropolitano_guarda_deshacer(uuid)", "guarda"], ["metropolitano_parqueo_lista()", "porton"]]) {
    cierto(f + " pasa a metropolitano_puede('" + tarea + "')", m.includes("('public." + f + "'::regprocedure, 'coalesce((select interno.metropolitano_puede(''" + tarea + "'')), false)')"));
  }
  cierto("anotar una entrada al parqueo: el portón o el celular de la acreditación", /metropolitano_parqueo_entrada\(text, date\)'::regprocedure,\s*'\(coalesce\(\(select interno\.metropolitano_puede\(''porton''\)\), false\) or coalesce\(\(select interno\.metropolitano_dispositivo_puede\(''acreditacion''\)\), false\)\)'/.test(m));
  cierto("el reemplazo se detiene si no encuentra el permiso exactamente una vez", /if v_veces <> 1 then\s*raise exception/.test(m));
  cierto("el permiso del celular exige la sesión viva en auth.sessions", /from auth\.sessions s\s*where s\.id = nullif\(\(select auth\.jwt\(\)\) ->> 'session_id', ''\)::uuid\s*and s\.user_id = d\.persona_id/.test(m) && /and d\.activo\s*and d\.funcion = p_funcion/.test(m));
  cierto("canjear el código: solo la clave de servicio", /revoke execute on function public\.metropolitano_dispositivo_canjear\(text\) from public, anon, authenticated;\s*grant execute on function public\.metropolitano_dispositivo_canjear\(text\) to service_role;/.test(m));
  const grantSel = (/grant select \(([^)]*)\)\s*on public\.metropolitano_dispositivos to authenticated/.exec(m) || [])[1] || "";
  cierto("lo que se deja leer de la tabla no trae el hash del código", grantSel && !/vinculo_hash/.test(grantSel), grantSel);
  cierto("la tabla lleva la bitácora (sin el pulso ni el código)", /create trigger auditar after insert or delete or update on public\.metropolitano_dispositivos\s*for each row execute function interno\.auditar\('numero', 'nombre', 'funcion', 'persona_id', 'activo', 'bloqueado', 'vinculado_en'\)/.test(m));
  cierto("la acreditación del celular no trae el documento entero ni la fecha de nacimiento", /function public\.metropolitano_acreditacion_personas\(\)[\s\S]*?'documento4'/.test(m) && !/'documento', m\.documento/.test(m) && !/'nacimiento', m\.nacimiento/.test(m));

  const av = leer("js/acceso-vigente.js");
  const fuera = (/FUERA_DE_LA_ACADEMIA = new Set\(\[([^\]]*)\]/.exec(av) || [])[1] || "";
  cierto("acceso-vigente.js deja a la cuenta de un celular en sus tres páginas", ["metropolitano-guarda.html", "metropolitano-acreditacion.html", "metropolitano-parqueo.html"].every((p) => fuera.includes('"' + p + '"')), fuera);
  cierto("las tres páginas cargan js/metropolitano-dispositivo.js", ["metropolitano-guarda.html", "metropolitano-acreditacion.html", "metropolitano-parqueo.html"].every((p) => leer(p).includes('<script src="js/metropolitano-dispositivo.js"></script>')));
  cierto("la Edge Function está en el armado (con usuario-alumno.ts)", /"metropolitano-dispositivos": \["usuario-alumno\.ts"\]/.test(leer("herramientas/funciones-armar.js")));
  cierto("y en la lista de desplegadas, con verify_jwt en false (vincular no tiene sesión)", /^metropolitano-dispositivos\s+false\s/m.test(leer("supabase/esquema/funciones-desplegadas.txt")));
  const ef = leer("supabase/functions/metropolitano-dispositivos/index.ts");
  cierto("crear y borrar le preguntan soy_admin() con el token de quien llama", /comoQuienLlama\.rpc\("soy_admin"\)/.test(ef) && ef.indexOf('accion === "vincular"') < ef.indexOf('comoQuienLlama.rpc("soy_admin")') && ef.indexOf('comoQuienLlama.rpc("soy_admin")') < ef.indexOf('accion === "crear"'));
}

/* ---------------------------------------------------------------- con navegador */
const CELULARES = () => {
  const ahora = Date.now();
  return [
    { id: "c1", numero: 1, nombre: "Guarda 1", funcion: "guarda", persona_id: "p1", activo: true, bloqueado: true, vinculo_vence: null, vinculado_en: new Date(ahora - 3600e3).toISOString(), ultimo_uso: new Date(ahora - 5e3).toISOString(), aparato: { fully: true, kiosko: false, bateria: 54, cargando: true }, creado_en: "2026-12-08T10:00:00Z" },
    { id: "c2", numero: 2, nombre: "Entrada <b>norte</b>", funcion: "acreditacion", persona_id: "p2", activo: true, bloqueado: false, vinculo_vence: null, vinculado_en: new Date(ahora - 3600e3).toISOString(), ultimo_uso: new Date(ahora - 4e3).toISOString(), aparato: { fully: false }, creado_en: "2026-12-08T10:01:00Z" },
    { id: "c3", numero: 3, nombre: "Portón", funcion: "porton", persona_id: "p3", activo: false, bloqueado: false, vinculo_vence: null, vinculado_en: null, ultimo_uso: null, aparato: null, creado_en: "2026-12-08T10:02:00Z" },
  ];
};
const json = (r, body, status) => r.fulfill({ status: status || 200, contentType: "application/json", body: JSON.stringify(body) });

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });

    /* ----- Administración ----- */
    console.log("\n=== Administración ===");
    let filas = CELULARES();
    const pedidos = { bloquear: [], codigo: [], funcion: [], cambiar: [] };
    const a = await ctx.newPage();
    const aErr = []; a.on("pageerror", (e) => aErr.push(e.message));
    await a.route("**/rest/v1/**", (r) => json(r, []));
    await a.route("**/rest/v1/profiles**", (r) => json(r, { is_admin: true }));
    await a.route("**/rest/v1/metropolitano_dispositivos**", (r) => {
      const u = new URL(r.request().url());
      cierto("la lista pide las columnas una por una (el hash del código no se deja leer)", (u.searchParams.get("select") || "") !== "*" && !/vinculo_hash/.test(u.searchParams.get("select") || ""));
      return json(r, filas);
    });
    await a.route("**/rest/v1/rpc/metropolitano_dispositivo_bloquear", (r) => {
      const q = JSON.parse(r.request().postData()); pedidos.bloquear.push(q);
      filas.forEach((x) => { if (q.p_ids === null || q.p_ids.includes(x.id)) x.bloqueado = q.p_bloqueado; });
      return json(r, 1);
    });
    await a.route("**/rest/v1/rpc/metropolitano_dispositivo_codigo", (r) => { pedidos.codigo.push(JSON.parse(r.request().postData())); return json(r, { ok: true, codigo: "a".repeat(64), vence: new Date(Date.now() + 15 * 60e3).toISOString() }); });
    await a.route("**/rest/v1/rpc/metropolitano_dispositivo_cambiar", (r) => { const q = JSON.parse(r.request().postData()); pedidos.cambiar.push(q); const x = filas.find((f) => f.id === q.p_id); x.funcion = q.p_funcion; if (q.p_activo !== null) x.activo = q.p_activo; return json(r, { ok: true, fila: x }); });
    await a.route("**/functions/v1/metropolitano-dispositivos", (r) => {
      const q = JSON.parse(r.request().postData()); pedidos.funcion.push(q);
      const fila = { id: "c9", numero: 9, nombre: q.nombre, funcion: q.funcion, persona_id: "p9", activo: true, bloqueado: false, vinculo_vence: null, vinculado_en: null, ultimo_uso: null, aparato: null, creado_en: new Date().toISOString() };
      filas.push(fila);
      return json(r, { ok: true, fila });
    });
    await a.goto(BASE + "/metropolitano-dispositivos.html");
    await a.locator("#app").waitFor({ state: "visible", timeout: 10000 });
    await a.waitForSelector("#lista li[data-celular]");
    const t1 = await a.textContent('[data-celular="1"]');
    cierto("la tarjeta dice que está en línea, con Fully, el aparato todavía libre y la batería", /Celular 01 · Guarda 1/.test(t1) && /En línea/.test(t1) && /Fully Kiosk: sí/.test(t1) && /el aparato está libre/.test(t1) && /batería 54 % \(cargando\)/.test(t1), t1);
    cierto("y que todavía no se bloqueó (lo pidió la organización, el aparato aún no obedece)", /Todavía no se bloqueó/.test(t1));
    const t2 = await a.textContent('[data-celular="2"]');
    cierto("sin Fully Kiosk, lo dice: el bloqueo no se aplica", /Sin Fully Kiosk: el bloqueo no se aplica/.test(t2), t2);
    cierto("el nombre escrito por la gente va como texto", await a.locator('[data-celular="2"] h3').textContent() === "Celular 02 · Entrada <b>norte</b>" && (await a.locator('[data-celular="2"] h3 b').count()) === 0);
    const t3 = await a.textContent('[data-celular="3"]');
    cierto("apagado y sin vincular, con palabras", /Apagado: no puede leer ni anotar nada/.test(t3) && /Sin vincular/.test(t3), t3);
    cierto("arriba: cuántos están bloqueados", /1 de 3 celulares están bloqueados/.test(await a.textContent("#bloqueo-estado")));

    await a.click("#bloquear-todos");
    await a.click("dialog[open] [data-avisos-aceptar]");
    await a.waitForFunction(() => /Los 3 celulares están bloqueados/.test(document.getElementById("bloqueo-estado").textContent));
    igual("«Bloquear todos» manda p_ids nulo (todos)", pedidos.bloquear[0], { p_ids: null, p_bloqueado: true });

    await a.selectOption('[data-celular="3"] select', "guarda");
    await a.waitForFunction(() => /ahora es para guarda de dispositivos/.test(document.getElementById("estado").textContent));
    igual("cambiar la tarea la decide la base (metropolitano_dispositivo_cambiar)", pedidos.cambiar[0], { p_id: "c3", p_nombre: "Portón", p_funcion: "guarda", p_activo: null });

    await a.click('[data-celular="1"] button:has-text("Vincular otro aparato")');
    await a.locator("#qr-dialogo[open]").waitFor({ timeout: 5000 });
    cierto("«Vincular» muestra el QR y la cuenta atrás", (await a.locator("#qr-imagen svg[role=img]").count()) === 1 && /Vence en 1[45]:\d\d\. Sirve una sola vez\./.test(await a.textContent("#qr-vence")), await a.textContent("#qr-vence"));
    igual("el código lo pide la base para ese celular", pedidos.codigo[0], { p_id: "c1" });
    await a.click("#qr-cerrar");

    await a.fill("#nombre", "Guarda 2");
    await a.selectOption("#funcion", "porton");
    await a.fill("#numero", "9");
    await a.click("#agregar-boton");
    await a.waitForFunction(() => /Listo: Celular 09 · Guarda 2/.test(document.getElementById("estado").textContent));
    igual("«Agregar» llama a la Edge Function con lo escrito", pedidos.funcion[0], { accion: "crear", nombre: "Guarda 2", funcion: "porton", numero: 9 });
    igual("sin errores en administración", aErr, []);
    await a.close();

    /* ----- La cuenta de un celular en la guarda ----- */
    console.log("\n=== El celular en su página ===");
    let estado = { numero: 1, nombre: "Guarda 1", funcion: "guarda", activo: true, bloqueado: true, sesion: true };
    const g = await ctx.newPage();
    const gErr = []; g.on("pageerror", (e) => gErr.push(e.message));
    await g.addInitScript(() => {
      window.__fully = [];
      let bloqueado = false;
      window.fully = { lockKiosk() { bloqueado = true; window.__fully.push("lock"); }, unlockKiosk() { bloqueado = false; window.__fully.push("unlock"); }, isKioskLocked() { return bloqueado; }, getBatteryLevel() { return 77; }, isPlugged() { return false; }, getFullyVersion() { return "1.60"; } };
    });
    let aparato = null;
    await g.route("**/rest/v1/**", (r) => json(r, []));
    await g.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => { aparato = JSON.parse(r.request().postData()).p_aparato; return json(r, estado); });
    await g.goto(BASE + "/metropolitano-guarda.html");
    await g.locator("#metro-celular").waitFor({ timeout: 10000 });
    const vis = (sel) => g.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);
    cierto("la franja dice qué celular es, su tarea y que está bloqueado", /Celular 01 · Guarda de dispositivos/.test(await g.textContent("#metro-celular")) && /Bloqueado por la organización/.test(await g.textContent("#metro-celular")));
    await g.waitForTimeout(400);
    cierto("sin la barra del Metropolitano ni las migas (se mide si se ven)", !(await vis("#metro-paginas")) && !(await vis("#migas")));
    igual("Fully recibe lockKiosk()", await g.evaluate(() => window.__fully), ["lock"]);
    igual("y le cuenta a la base cómo está el aparato", aparato, { fully: true, kiosko: false, bateria: 77, cargando: false, version: "1.60" });
    estado = Object.assign({}, estado, { bloqueado: false });
    await g.evaluate(async () => { const e = await window.MetroDispositivo.consultar(); window.MetroDispositivo._aplicar(e); });
    igual("desbloqueado: unlockKiosk()", await g.evaluate(() => window.__fully), ["lock", "unlock"]);
    estado = Object.assign({}, estado, { activo: false });
    await g.evaluate(async () => { const e = await window.MetroDispositivo.consultar(); window.MetroDispositivo._aplicar(e); });
    cierto("apagado: la página se tapa, lo dice y lo de abajo queda inerte", await vis("#metro-celular-apagado") && /Este celular está apagado/.test(await g.textContent("#metro-celular-apagado")) && await g.evaluate(() => document.getElementById("main-content").inert));
    estado = Object.assign({}, estado, { activo: false, sesion: false });
    await g.evaluate(async () => { const e = await window.MetroDispositivo.consultar(); window.MetroDispositivo._aplicar(e); });
    cierto("desvinculado: lo dice y ofrece vincularlo otra vez", /ya no está vinculado/.test(await g.textContent("#metro-celular-apagado")) && (await g.locator('#metro-celular-apagado a[href="metropolitano-dispositivo.html"]').count()) === 1);
    estado = Object.assign({}, estado, { activo: true, sesion: true });
    await g.evaluate(async () => { const e = await window.MetroDispositivo.consultar(); window.MetroDispositivo._aplicar(e); });
    cierto("encendido otra vez: se destapa", !(await vis("#metro-celular-apagado")) && !(await g.evaluate(() => document.getElementById("main-content").inert)));
    igual("sin errores en la guarda del celular", gErr, []);
    await g.close();

    // Con otra tarea, la guarda lo manda a la suya.
    const o = await ctx.newPage();
    await o.route("**/rest/v1/**", (r) => json(r, []));
    await o.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => json(r, { numero: 2, nombre: "Entrada", funcion: "acreditacion", activo: true, bloqueado: false, sesion: true }));
    await o.goto(BASE + "/metropolitano-guarda.html");
    await o.waitForURL(/metropolitano-acreditacion\.html$/, { timeout: 10000 }).catch(() => {});
    cierto("el celular de la acreditación que abre la guarda va a la acreditación", /metropolitano-acreditacion\.html$/.test(o.url()), o.url());
    await o.close();

    // La respuesta del doble de siempre («[]») no es la de un celular: no se toca nada.
    const n = await ctx.newPage();
    await n.route("**/rest/v1/**", (r) => json(r, []));
    await n.goto(BASE + "/metropolitano-parqueo.html");
    await n.locator("#metro-paginas").waitFor({ timeout: 10000 });
    await n.waitForTimeout(600);
    cierto("con otra cuenta, ni franja ni nada escondido", (await n.locator("#metro-celular").count()) === 0 && await n.evaluate(() => document.getElementById("metro-paginas").checkVisibility()));
    await n.close();

    /* ----- Vincular ----- */
    console.log("\n=== Vincular ===");
    const v = await ctx.newPage();
    const vErr = []; v.on("pageerror", (e) => vErr.push(e.message));
    let canje = null, verificado = null, vinculado = false;
    await v.route("**/rest/v1/**", (r) => json(r, []));
    await v.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => json(r, vinculado ? { numero: 1, nombre: "Guarda 1", funcion: "guarda", activo: true, bloqueado: false, sesion: true } : null));
    await v.route("**/auth/v1/logout**", (r) => r.fulfill({ status: 204, body: "" }));
    await v.route("**/auth/v1/verify**", (r) => {
      verificado = JSON.parse(r.request().postData()); vinculado = true;
      const exp = Math.floor(Date.now() / 1000) + 3600;
      return json(r, { access_token: "x.eyJzdWIiOiJwMSJ9.y", refresh_token: "r1", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: "p1", aud: "authenticated", email: "met-celular-01-abc@alumno.ajedrez-integral.com" } });
    });
    await v.route("**/functions/v1/metropolitano-dispositivos", (r) => { canje = JSON.parse(r.request().postData()); return json(r, { ok: true, token_hash: "th-1", numero: 1, funcion: "guarda" }); });
    await v.route("**/metropolitano-guarda.html", (r) => r.fulfill({ contentType: "text/html", body: "<!DOCTYPE html><title>guarda</title><p>la guarda</p>" }));
    await v.goto(BASE + "/metropolitano-dispositivo.html#v=" + "b".repeat(64));
    // El navegador de prueba trae otra sesión guardada: pregunta antes de cerrarla.
    await v.locator("dialog[open]").waitFor({ timeout: 10000 });
    cierto("con otra cuenta abierta, pregunta antes de vincular", /Si lo vinculas como celular de la organización, esa sesión se cierra aquí/.test(await v.textContent("dialog[open]")));
    await v.click("dialog[open] button:has-text('Vincular como celular')");
    await v.waitForURL(/metropolitano-guarda\.html$/, { timeout: 10000 }).catch(() => {});
    igual("canjea el código en la Edge Function", canje, { accion: "vincular", codigo: "b".repeat(64) });
    cierto("abre la sesión con el token_hash del enlace", verificado && verificado.token_hash === "th-1" && /magiclink|email/.test(verificado.type), verificado);
    cierto("y lleva al celular a su tarea", /metropolitano-guarda\.html$/.test(v.url()), v.url());
    igual("sin errores al vincular", vErr, []);
    await v.close();
  } finally {
    await nav.close();
  }
  console.log(fallas ? "\n✗ " + fallas + " comprobaciones fallaron." : "\nLos celulares de la organización están como se pidió.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
