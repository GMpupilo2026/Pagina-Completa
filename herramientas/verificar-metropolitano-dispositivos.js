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
 *   - administración: las tarjetas dicen con palabras si está en línea, si
 *     está abierto como app o todavía en el navegador (sin instalar ni fijar),
 *     la pantalla encendida y la batería; «Vincular» muestra el QR con el
 *     enlace y la cuenta atrás; «Agregar» llama a la Edge Function con lo
 *     escrito; ya no hay nada de Fully Kiosk ni del bloqueo desde la página;
 *   - el celular se instala como su propia app (manifest-metropolitano-celular.json);
 *   - en la guarda, con la cuenta de un celular: la franja, sin la barra del
 *     Metropolitano ni las migas; pide que la pantalla no se apague (Screen
 *     Wake Lock) y le cuenta a la base si está como app y la batería; apagado,
 *     la página se tapa y queda inerte;
 *   - con otra tarea, la guarda lo manda a la página de su tarea;
 *   - una respuesta que no es la de un celular (el doble de siempre, «[]»)
 *     no toca nada;
 *   - vincular: con otra cuenta abierta pregunta antes; canjea el código en
 *     la Edge Function y abre la sesión con el token_hash; en el navegador se
 *     queda para instalarla como app (con su botón cuando Chrome deja), y ya
 *     abierta como app lleva a su tarea.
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
  cierto("acceso-vigente.js deja a la cuenta de un celular en sus páginas", ["metropolitano-guarda.html", "metropolitano-acreditacion.html", "metropolitano-parqueo.html", "metropolitano-porton.html"].every((p) => fuera.includes('"' + p + '"')), fuera);
  cierto("sus páginas cargan js/metropolitano-dispositivo.js", ["metropolitano-guarda.html", "metropolitano-acreditacion.html", "metropolitano-parqueo.html", "metropolitano-porton.html"].every((p) => leer(p).includes('<script src="js/metropolitano-dispositivo.js"></script>')));
  cierto("la Edge Function está en el armado (con usuario-alumno.ts)", /"metropolitano-dispositivos": \["usuario-alumno\.ts"\]/.test(leer("herramientas/funciones-armar.js")));
  cierto("y en la lista de desplegadas, con verify_jwt en false (vincular no tiene sesión)", /^metropolitano-dispositivos\s+false\s/m.test(leer("supabase/esquema/funciones-desplegadas.txt")));
  const man = JSON.parse(leer("manifest-metropolitano-celular.json"));
  cierto("la app propia arranca en la página de vincular y se abre sin barra de direcciones", man.start_url === "/metropolitano-dispositivo.html" && man.id === "/metropolitano-dispositivo.html" && man.display === "standalone");
  cierto("y la página de vincular la declara (pwa-cabecera.py, PROPIAS)", leer("metropolitano-dispositivo.html").includes('<link rel="manifest" href="/manifest-metropolitano-celular.json">'));
  const todo = ["js/metropolitano-dispositivo.js", "js/metropolitano-dispositivo-vincular.js", "js/metropolitano-dispositivos.js", "metropolitano-dispositivos.html", "metropolitano-dispositivo.html"].map(leer).join("\n");
  cierto("ya no queda nada de Fully Kiosk ni del bloqueo desde la página", !/fully|lockKiosk|metropolitano_dispositivo_bloquear|bloquear-todos/i.test(todo));
  const ef = leer("supabase/functions/metropolitano-dispositivos/index.ts");
  cierto("crear y borrar le preguntan soy_admin() con el token de quien llama", /comoQuienLlama\.rpc\("soy_admin"\)/.test(ef) && ef.indexOf('accion === "vincular"') < ef.indexOf('comoQuienLlama.rpc("soy_admin")') && ef.indexOf('comoQuienLlama.rpc("soy_admin")') < ef.indexOf('accion === "crear"'));
}

/* ---------------------------------------------------------------- con navegador */
const CELULARES = () => {
  const ahora = Date.now();
  return [
    { id: "c1", numero: 1, nombre: "Guarda 1", funcion: "guarda", persona_id: "p1", activo: true, vinculo_vence: null, vinculado_en: new Date(ahora - 3600e3).toISOString(), ultimo_uso: new Date(ahora - 5e3).toISOString(), aparato: { app: true, despierto: true, bateria: 54, cargando: true }, creado_en: "2026-12-08T10:00:00Z" },
    { id: "c2", numero: 2, nombre: "Entrada <b>norte</b>", funcion: "acreditacion", persona_id: "p2", activo: true, vinculo_vence: null, vinculado_en: new Date(ahora - 3600e3).toISOString(), ultimo_uso: new Date(ahora - 4e3).toISOString(), aparato: { app: false }, creado_en: "2026-12-08T10:01:00Z" },
    { id: "c3", numero: 3, nombre: "Portón", funcion: "porton", persona_id: "p3", activo: false, vinculo_vence: null, vinculado_en: null, ultimo_uso: null, aparato: null, creado_en: "2026-12-08T10:02:00Z" },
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
    const pedidos = { codigo: [], funcion: [], cambiar: [] };
    const a = await ctx.newPage();
    const aErr = []; a.on("pageerror", (e) => aErr.push(e.message));
    await a.route("**/rest/v1/**", (r) => json(r, []));
    await a.route("**/rest/v1/profiles**", (r) => json(r, { is_admin: true }));
    await a.route("**/rest/v1/metropolitano_dispositivos**", (r) => {
      const u = new URL(r.request().url());
      cierto("la lista pide las columnas una por una (el hash del código no se deja leer)", (u.searchParams.get("select") || "") !== "*" && !/vinculo_hash/.test(u.searchParams.get("select") || ""));
      return json(r, filas);
    });
    await a.route("**/rest/v1/rpc/metropolitano_dispositivo_codigo", (r) => { pedidos.codigo.push(JSON.parse(r.request().postData())); return json(r, { ok: true, codigo: "a".repeat(64), vence: new Date(Date.now() + 15 * 60e3).toISOString() }); });
    await a.route("**/rest/v1/rpc/metropolitano_dispositivo_cambiar", (r) => { const q = JSON.parse(r.request().postData()); pedidos.cambiar.push(q); const x = filas.find((f) => f.id === q.p_id); x.funcion = q.p_funcion; if (q.p_activo !== null) x.activo = q.p_activo; return json(r, { ok: true, fila: x }); });
    await a.route("**/functions/v1/metropolitano-dispositivos", (r) => {
      const q = JSON.parse(r.request().postData()); pedidos.funcion.push(q);
      const fila = { id: "c9", numero: 9, nombre: q.nombre, funcion: q.funcion, persona_id: "p9", activo: true, vinculo_vence: null, vinculado_en: null, ultimo_uso: null, aparato: null, creado_en: new Date().toISOString() };
      filas.push(fila);
      return json(r, { ok: true, fila });
    });
    await a.goto(BASE + "/metropolitano-dispositivos.html");
    await a.locator("#app").waitFor({ state: "visible", timeout: 10000 });
    await a.waitForSelector("#lista li[data-celular]");
    const t1 = await a.textContent('[data-celular="1"]');
    cierto("la tarjeta dice que está en línea, abierto como app, con la pantalla encendida y la batería", /Celular 01 · Guarda 1/.test(t1) && /En línea/.test(t1) && /Abierto como app/.test(t1) && /la pantalla se queda encendida/.test(t1) && /batería 54 % \(cargando\)/.test(t1), t1);
    const t2 = await a.textContent('[data-celular="2"]');
    cierto("abierto en el navegador, lo dice: falta instalarlo y fijarlo", /Abierto en el navegador, no como app: instálalo y fíjalo/.test(t2), t2);
    cierto("y ya no hay botones de bloqueo", (await a.locator("#bloquear-todos, #lista button:has-text('Bloquear')").count()) === 0);
    cierto("el nombre escrito por la gente va como texto", await a.locator('[data-celular="2"] h3').textContent() === "Celular 02 · Entrada <b>norte</b>" && (await a.locator('[data-celular="2"] h3 b').count()) === 0);
    const t3 = await a.textContent('[data-celular="3"]');
    cierto("apagado y sin vincular, con palabras", /Apagado: no puede leer ni anotar nada/.test(t3) && /Sin vincular/.test(t3), t3);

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

    // Una persona, con usuario y contraseña, para el portón desde su celular.
    await a.route("**/functions/v1/metropolitano-dispositivos", (r) => {
      const q = JSON.parse(r.request().postData()); pedidos.funcion.push(q);
      if (q.accion === "clave") return json(r, { ok: true, usuario: "carlos.mora", clave: "dama-reloj-0002" });
      filas.push({ id: "c10", numero: 10, nombre: q.nombre, usuario: "carlos.mora", funcion: q.funcion, persona_id: "p10", activo: true, vinculo_vence: null, vinculado_en: null, ultimo_uso: null, aparato: null, creado_en: new Date().toISOString() });
      return json(r, { ok: true, usuario: "carlos.mora", clave: "torre-alfil-0001", fila: filas[filas.length - 1] });
    });
    await a.fill("#persona", "Carlos Mora");
    await a.click("#persona-boton");
    await a.locator("#clave-dialogo[open]").waitFor({ timeout: 5000 });
    igual("«Crear usuario» pide una cuenta del portón con usuario", pedidos.funcion[1], { accion: "crear", nombre: "Carlos Mora", funcion: "porton", con_usuario: true });
    const msj = await a.inputValue("#clave-texto");
    cierto("el mensaje para mandarle trae la dirección, el usuario y la contraseña", /metropolitano-porton\.html/.test(msj) && /Usuario: carlos\.mora/.test(msj) && /Contraseña: torre-alfil-0001/.test(msj), msj);
    await a.locator("#clave-qr svg[role=img]").waitFor({ timeout: 5000 }).catch(() => {});
    cierto("y al lado, el código QR para que entre sin escribir nada, con su cuenta atrás", (await a.locator("#clave-qr svg[role=img]").count()) === 1 && /Vence en 1[45]:\d\d\. Sirve una sola vez\./.test(await a.textContent("#clave-vence")), await a.textContent("#clave-vence"));
    igual("ese código es el de su usuario", pedidos.codigo[pedidos.codigo.length - 1], { p_id: "c10" });
    if (process.env.CAPTURAS) await a.screenshot({ path: process.env.CAPTURAS + "/usuario.png" });
    await a.click("#clave-cerrar");
    // El navegador avisa «close» un instante DESPUÉS de cerrar: se espera a que la página lo atienda.
    await a.waitForFunction(() => document.getElementById("clave-texto").value === "", null, { timeout: 5000 }).catch(() => {});
    igual("al cerrar, la contraseña no queda en la página", await a.inputValue("#clave-texto"), "");
    igual("ni el código QR", await a.locator("#clave-qr svg").count(), 0);
    const tu = a.locator('[data-celular="10"]');
    await tu.waitFor();
    cierto("su tarjeta dice su usuario, sin vincular ni otras tareas", /Usuario: carlos\.mora/.test(await tu.textContent()) && (await tu.locator("select").count()) === 0 && (await tu.locator("button:has-text('Vincular')").count()) === 0, await tu.textContent());
    if (process.env.CAPTURAS) await a.screenshot({ path: process.env.CAPTURAS + "/usuarios.png", fullPage: true });
    await tu.locator("button:has-text('Entrar con QR')").click();
    await a.locator("#qr-dialogo[open]").waitFor({ timeout: 5000 });
    cierto("«Entrar con QR» da otro código, con lo que tiene que hacer la persona", (await a.locator("#qr-imagen svg[role=img]").count()) === 1 && /Entrar como Carlos Mora/.test(await a.textContent("#qr-titulo")) && await a.locator("#qr-ayuda-persona").evaluate((e) => e.checkVisibility()) && !(await a.locator("#qr-ayuda-celular").evaluate((e) => e.checkVisibility())));
    igual("y lo pide para esa persona", pedidos.codigo[pedidos.codigo.length - 1], { p_id: "c10" });
    if (process.env.CAPTURAS) await a.screenshot({ path: process.env.CAPTURAS + "/usuario-qr.png" });
    await a.click("#qr-cerrar");
    // Sin código (la base no contestó), la contraseña igual se tiene que ver.
    await a.route("**/rest/v1/rpc/metropolitano_dispositivo_codigo", (r) => json(r, { ok: false, error: "No se pudo." }));
    await tu.locator("button:has-text('Contraseña nueva')").click();
    await a.click("dialog[open] button:has-text('Dar una contraseña nueva')");
    await a.locator("#clave-dialogo[open]").waitFor({ timeout: 5000 });
    cierto("la contraseña nueva también se muestra una vez", /dama-reloj-0002/.test(await a.inputValue("#clave-texto")));
    await a.waitForFunction(() => document.getElementById("clave-vence").textContent !== "", null, { timeout: 5000 }).catch(() => {});
    cierto("si el código QR no sale, lo dice y la contraseña sigue ahí", /No salió el código QR/.test(await a.textContent("#clave-vence")) && /dama-reloj-0002/.test(await a.inputValue("#clave-texto")));
    igual("sin errores en administración", aErr, []);
    await a.close();

    /* ----- La cuenta de un celular en la guarda ----- */
    console.log("\n=== El celular en su página ===");
    let estado = { numero: 1, nombre: "Guarda 1", funcion: "guarda", activo: true, bloqueado: false, sesion: true };
    const g = await ctx.newPage();
    const gErr = []; g.on("pageerror", (e) => gErr.push(e.message));
    // Instalada como app, con la batería y el Wake Lock de Chrome (dobles: el navegador de prueba no los da).
    await g.addInitScript(() => {
      const mm = window.matchMedia.bind(window);
      window.matchMedia = (q) => (q === "(display-mode: standalone)" ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q));
      Object.defineProperty(navigator, "getBattery", { value: () => Promise.resolve({ level: 0.77, charging: false }) });
      window.__despierto = [];
      Object.defineProperty(navigator, "wakeLock", { value: { request: (t) => { window.__despierto.push(t); return Promise.resolve({ released: false, release() { this.released = true; window.__despierto.push("suelto"); return Promise.resolve(); } }); } } });
    });
    let aparato = null;
    await g.route("**/rest/v1/**", (r) => json(r, []));
    await g.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => { aparato = JSON.parse(r.request().postData()).p_aparato; return json(r, estado); });
    await g.goto(BASE + "/metropolitano-guarda.html");
    await g.locator("#metro-celular").waitFor({ timeout: 10000 });
    const vis = (sel) => g.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);
    cierto("la franja dice qué celular es y su tarea", /Celular 01 · Guarda de dispositivos/.test(await g.textContent("#metro-celular")));
    await g.waitForTimeout(400);
    cierto("sin la barra del Metropolitano ni las migas (se mide si se ven)", !(await vis("#metro-paginas")) && !(await vis("#migas")));
    igual("pide que la pantalla no se apague mientras está en su tarea", await g.evaluate(() => window.__despierto), ["screen"]);
    await g.evaluate(() => window.MetroDispositivo.consultar());
    igual("y le cuenta a la base cómo está el aparato: como app, despierto y la batería", aparato, { app: true, despierto: true, bateria: 77, cargando: false });
    estado = Object.assign({}, estado, { activo: false });
    await g.evaluate(async () => { const e = await window.MetroDispositivo.consultar(); window.MetroDispositivo._aplicar(e); });
    igual("apagado: suelta la pantalla", await g.evaluate(() => window.__despierto), ["screen", "suelto"]);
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
    await o.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => json(r, { numero: 2, nombre: "Entrada", funcion: "acreditacion", activo: true, sesion: true }));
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
    await v.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => json(r, vinculado ? { numero: 1, nombre: "Guarda 1", funcion: "guarda", activo: true, sesion: true } : null));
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
    await v.locator("#listo").waitFor({ state: "visible", timeout: 10000 });
    igual("canjea el código en la Edge Function", canje, { accion: "vincular", codigo: "b".repeat(64) });
    cierto("abre la sesión con el token_hash del enlace", verificado && verificado.token_hash === "th-1" && /magiclink|email/.test(verificado.type), verificado);
    await v.waitForTimeout(1800);
    cierto("en el navegador se queda: el siguiente paso es instalarlo como app", /metropolitano-dispositivo\.html$/.test(v.url()) && await v.locator("#instalar").evaluate((e) => e.checkVisibility()), v.url());
    cierto("sin el aviso de Chrome, dice los pasos del menú (y el botón no sale)", /Agregar a la pantalla principal/.test(await v.textContent("#instalar-pasos")) && !(await v.locator("#instalar-boton").evaluate((e) => e.checkVisibility())));
    // Chrome avisa que se puede instalar: sale el botón, y al tocarlo abre el cuadro de Chrome.
    await v.evaluate(() => { const ev = new Event("beforeinstallprompt", { cancelable: true }); ev.prompt = () => { window.__instalar = true; }; ev.userChoice = Promise.resolve({ outcome: "accepted" }); window.dispatchEvent(ev); });
    cierto("cuando Chrome deja instalar, sale el botón «Instalar «Celular Metropolitano»»", await v.locator("#instalar-boton").evaluate((e) => e.checkVisibility()));
    await v.click("#instalar-boton");
    cierto("y al tocarlo abre el cuadro de instalar de Chrome", await v.evaluate(() => window.__instalar === true));
    await v.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    cierto("instalada, dice que se abra desde su ícono y se fije", /Ábrela desde el ícono «Celular Metropolitano» y fíjala/.test(await v.textContent("#instalar-estado")));
    cierto("el enlace a su tarea queda a mano", (await v.getAttribute("#ir", "href")) === "metropolitano-guarda.html");
    igual("sin errores al vincular", vErr, []);
    await v.close();

    // El QR de una persona: su nombre y derecho al portón, sin pedirle instalar «Celular Metropolitano».
    const q = await ctx.newPage();
    let dentro = false;
    await q.route("**/rest/v1/**", (r) => json(r, []));
    await q.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => json(r, dentro ? { numero: 10, nombre: "Carlos Mora", usuario: "carlos.mora", funcion: "porton", activo: true, sesion: true } : null));
    await q.route("**/auth/v1/logout**", (r) => r.fulfill({ status: 204, body: "" }));
    await q.route("**/auth/v1/verify**", (r) => {
      dentro = true;
      return json(r, { access_token: "x.eyJzdWIiOiJwMTAifQ.y", refresh_token: "r2", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "p10", aud: "authenticated", email: "carlos.mora@alumno.ajedrez-integral.com" } });
    });
    await q.route("**/functions/v1/metropolitano-dispositivos", (r) => json(r, { ok: true, token_hash: "th-2", numero: 10, funcion: "porton" }));
    await q.route("**/metropolitano-porton.html", (r) => r.fulfill({ contentType: "text/html", body: "<!DOCTYPE html><title>porton</title><p>el portón</p>" }));
    await q.goto(BASE + "/metropolitano-dispositivo.html#v=" + "c".repeat(64));
    const pregunta = q.locator("dialog[open] button:has-text('Vincular como celular')");
    await pregunta.or(q.locator("#listo:not(.hidden)")).first().waitFor({ timeout: 10000 });
    if (await pregunta.count()) await pregunta.click();
    await q.locator("#listo").waitFor({ state: "visible", timeout: 10000 });
    cierto("con el QR de una persona, la saluda por su nombre y no le pide instalar ni fijar", /Entraste: Carlos Mora/.test(await q.textContent("#listo-titulo")) && !(await q.locator("#instalar").evaluate((e) => e.checkVisibility())), await q.textContent("#listo-titulo"));
    await q.waitForURL(/metropolitano-porton\.html$/, { timeout: 5000 }).catch(() => {});
    cierto("y sigue derecho al portón", /metropolitano-porton\.html$/.test(q.url()), q.url());
    await q.close();

    // Ya abierta como app, lleva derecho a su tarea.
    const w = await ctx.newPage();
    await w.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (q === "(display-mode: standalone)" ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q)); });
    await w.route("**/rest/v1/**", (r) => json(r, []));
    await w.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => json(r, { numero: 1, nombre: "Guarda 1", funcion: "guarda", activo: true, sesion: true }));
    await w.route("**/metropolitano-guarda.html", (r) => r.fulfill({ contentType: "text/html", body: "<!DOCTYPE html><title>guarda</title><p>la guarda</p>" }));
    await w.goto(BASE + "/metropolitano-dispositivo.html");
    await w.waitForURL(/metropolitano-guarda\.html$/, { timeout: 10000 }).catch(() => {});
    cierto("abierta como app, la página de vincular lleva al celular a su tarea", /metropolitano-guarda\.html$/.test(w.url()), w.url());
    await w.close();
  } finally {
    await nav.close();
  }
  console.log(fallas ? "\n✗ " + fallas + " comprobaciones fallaron." : "\nLos celulares de la organización están como se pidió.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
