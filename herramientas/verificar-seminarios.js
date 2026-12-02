#!/usr/bin/env node
/* Los seminarios de arbitraje (seminario.html, seminarios-admin.html). Ver
 * «Los seminarios de arbitraje» en docs/decisiones/permisos-y-roles.md.
 *
 * No es la sala de seminario de arbitro.html (verificar-seminario-arbitraje.js).
 * También comprueba que js/seminario-temas.js esté al día con su generador,
 * herramientas/seminario-temas.js.
 *
 * Lo que se rompe acá se rompe CALLADO:
 *  - una política de escritura en seminario_inscritos, o una función sin su
 *    coalesce o su revoke, y un participante se da acceso solo (o a otro);
 *  - la política del bucket que no mira el seminario: cualquier cuenta lee
 *    las diapositivas de todos los seminarios;
 *  - puede_bajar() sin el seminario: la cuenta de árbitro inscrita no ve las
 *    presentaciones del curso (403 del worker) y nadie se entera;
 *  - acceso-vigente.js manda al árbitro de seminario.html a su panel;
 *  - una hora del programa mal pasada a Costa Rica, un nombre pintado como
 *    HTML, un visor que no se maneja con el teclado.
 *
 * Primero lee las promesas en la migración y el código; después abre las dos
 * páginas con un Supabase de mentira que FILTRA de verdad (como la RLS: el
 * participante solo recibe lo suyo, lo decide el doble con los filtros que
 * manda la página).
 *
 * Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
 *       node herramientas/verificar-seminarios.js
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8").replace(/\r\n/g, "\n");

let fallos = 0;
function ok(cond, texto) {
  console.log((cond ? "  ✓ " : "  ✗ ") + texto);
  if (!cond) fallos++;
}
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
  else console.log("  ✓ " + nombre);
}

// ---------------------------------------------------------------- la base
console.log("\nLa base (migración seminarios_base)");
// Nombrada, no buscada en la carpeta: así el CI sabe que este verificador la lee.
const MIGRACION = "supabase/migraciones/20261123220336_seminarios_base.sql";
ok(fs.existsSync(path.join(RAIZ, MIGRACION)), "está la migración seminarios_base");
const sql = fs.existsSync(path.join(RAIZ, MIGRACION)) ? leer(MIGRACION) : "";
const sinComentarios = sql.replace(/^\s*--.*$/gm, "");
const funcion = (nombre) => (sql.match(new RegExp("create or replace function " + nombre.replace(/\./g, "\\.") + "\\([\\s\\S]*?\\$function\\$;")) || [""])[0];
["seminarios", "seminario_clases", "seminario_inscritos"].forEach((t) => ok(new RegExp("alter table public\\." + t + " enable row level security").test(sql), t + " tiene RLS"));
ok(/revoke all on public\.seminarios, public\.seminario_clases, public\.seminario_inscritos from public, anon, authenticated;/.test(sql), "nada para anon ni para public");
ok(/grant select on public\.seminario_inscritos to authenticated;/.test(sql) && !/grant [a-z, ]*(insert|update|delete)[a-z, ]* on [a-z_., ]*seminario_inscritos/.test(sinComentarios),
  "seminario_inscritos: authenticated solo lee");
ok(!/create policy [a-z_]+ on public\.seminario_inscritos\s+for (insert|update|delete|all)/.test(sinComentarios), "seminario_inscritos: ninguna política de escritura (la escriben funciones que validan)");
const escrituras = sinComentarios.match(/create policy [a-z_]+ on public\.(seminarios|seminario_clases)\s+for (insert|update|delete)[\s\S]*?;/g) || [];
ok(escrituras.length === 6 && escrituras.every((p) => /\(select public\.soy_admin\(\)\)/.test(p) && !/auth\.uid\(\)/.test(p)), "seminarios y clases: las seis escrituras, solo administración");
const ver = (t) => (sinComentarios.match(new RegExp("create policy [a-z_]+ on public\\." + t + "\\s+for select[\\s\\S]*?;")) || [""])[0];
ok(/soy_admin/.test(ver("seminarios")) && /id in \(select interno\.seminarios_mios\(\)\)/.test(ver("seminarios")), "un seminario lo ve administración o quien está en él (el conjunto, una vez)");
ok(/seminario_id in \(select interno\.seminarios_mios\(\)\)/.test(ver("seminario_clases")), "las clases, igual");
ok(/persona_id = \(select auth\.uid\(\)\)/.test(ver("seminario_inscritos")), "de seminario_inscritos, cada quien su fila (y administración todas)");
const mios = funcion("interno.seminarios_mios");
ok(/security definer/.test(mios) && /estado <> 'borrador'/.test(mios) && /i\.hasta is null or i\.hasta >= \(now\(\) at time zone 'America\/Costa_Rica'\)::date/.test(mios),
  "seminarios_mios(): acceso vigente en hora de Costa Rica y sin los borradores");
ok(/create trigger auditar after insert or update or delete on public\.seminario_inscritos/.test(sql), "quién entra queda en la bitácora");
ok(/"seminario_inscritos"/.test(leer("herramientas/verificar-auditoria.js")), "seminario_inscritos está en VIGILADAS de verificar-auditoria.js");
["public.seminarios_acceso_dar", "public.seminarios_acceso_quitar", "public.seminarios_inscritos_de"].forEach((n) => {
  const f = funcion(n);
  ok(/security definer/.test(f) && /if not coalesce\(\(select public\.soy_admin\(\)\), false\) then/.test(f), n + ": solo administración, con coalesce");
});
ok(/select \* into v from public\.seminario_inscritos/.test(funcion("public.seminarios_acceso_dar")), "dar el acceso vuelve a LEER la fila");
["seminarios_acceso_dar\\(uuid, uuid, date, text\\)", "seminarios_acceso_quitar\\(uuid, uuid\\)", "seminarios_inscritos_de\\(uuid\\)", "interno\\.seminarios_mios\\(\\)", "interno\\.seminario_material_mio\\(text\\)"]
  .forEach((f) => ok(new RegExp("revoke execute on function (public\\.)?" + f + " from public, anon;").test(sql), f.replace(/\\/g, "") + ": revocada de public y anon"));
ok(/revoke execute on function interno\.seminarios_tocar\(\) from public, anon, authenticated;/.test(sql), "el trigger de la fecha: nadie de afuera lo llama");
ok(/or coalesce\(interno\.seminario_material_mio\(p_producto\), false\)/.test(funcion("public.puede_bajar")), "puede_bajar(): el material del curso, también a quien está en un seminario que lo usa");
ok(/c\.curso = p_producto and c\.leccion is not null/.test(funcion("interno.seminario_material_mio")), "y solo el del curso que usa alguna clase");
const bucket = sinComentarios.match(/create policy seminarios_diapositivas_[a-z]+ on storage\.objects[\s\S]*?;/g) || [];
ok(/values \('seminarios', 'seminarios', false,/.test(sql), "el bucket «seminarios» es privado");
ok(bucket.length === 3, "el bucket tiene sus tres políticas (ver, subir, borrar)");
ok(bucket.some((p) => /for select/.test(p) && /\(storage\.foldername\(name\)\)\[1\] in \(select s::text from interno\.seminarios_mios\(\) s\)/.test(p)),
  "las diapositivas: todas las del seminario, para quien está en él");
ok(bucket.filter((p) => /for (insert|delete)/.test(p)).every((p) => /\(select public\.soy_admin\(\)\)/.test(p) && !/seminarios_mios/.test(p)), "subir y borrar: solo administración");

// ---------------------------------------------------------------- el código
console.log("\nEl código");
const av = leer("js/acceso-vigente.js");
// (La lista tiene también la tesorería del Metropolitano: basta con que seminario.html esté.)
ok(/FUERA_DE_LA_ACADEMIA = new Set\(\[[^\]]*"seminario\.html"/.test(av), "acceso-vigente.js: seminario.html no es de la Academia");
ok(/if \(aqui === "arbitro\.html" \|\| FUERA_DE_LA_ACADEMIA\.has\(aqui\)\) return;/.test(av), "la cuenta de árbitro se queda en seminario.html");
ok(/if \(FUERA_DE_LA_ACADEMIA\.has\(paginaActual\(\)\)\) return;/.test(av), "y no se tapa por el acceso de la Academia");
const ef = leer("supabase/functions/arbitro-cuentas/index.ts");
ok(/comoQuienLlama\s*\.rpc\("seminarios_acceso_dar"/.test(ef) && !/adminClient\s*\.rpc\("seminarios_acceso_dar"/.test(ef), "arbitro-cuentas da el seminario con el token de quien llama, nunca con la clave de servicio");
ok(/if \(errSem\) return await deshacer/.test(ef), "si no puede darlo, la cuenta no queda suelta");
ok(/!herramientas\.length && !seminario/.test(ef), "sin herramientas, solo si es para un seminario");
const pres = leer("js/clase-presentacion.js");
ok(/PdfDiapositivas\.partir\(/.test(pres) && !/getViewport/.test(pres), "la clase en vivo parte el PDF con js/pdf-diapositivas.js (una sola copia)");
ok(/PdfDiapositivas\.partir\(/.test(leer("js/seminarios-admin.js")), "y los seminarios también");
ok(/<script src="js\/pdf-diapositivas\.js"><\/script>\s*<script src="js\/clase-presentacion\.js">/.test(leer("sesion.html")), "sesion.html carga el módulo antes de clase-presentacion.js");
// El archivo de temas lo arma su generador, y cada tema tiene su presentación.
const temasGen = require(path.join(RAIZ, "herramientas/seminario-temas.js"));
igual("js/seminario-temas.js está al día con su generador", leer("js/seminario-temas.js") === temasGen.armar().replace(/\r\n/g, "\n"), true);
const ctx = { window: {} };
require("vm").runInNewContext(leer("js/seminario-temas.js"), ctx);
const TEMAS = ctx.window.SeminarioTemas.TEMAS;
ok(TEMAS.length >= 10 && TEMAS.every((t) => fs.existsSync(path.join(RAIZ, "cursos", "recursos", "arbitro-nacional", t.id + ".pptx")) && /^[0-9]{2}-[a-z0-9-]{1,200}$/.test(t.id)),
  "cada tema (" + TEMAS.length + ") tiene su .pptx y un id que acepta la columna leccion");
const cab = leer("herramientas/academia-cabecera.py");
ok(/"seminario\.html": \("Seminario de arbitraje"/.test(cab) && /"seminarios-admin\.html": \("Seminarios de arbitraje", "admin\.html"\)/.test(cab), "las dos páginas en las migas de la Academia");
ok(/href: "seminarios-admin\.html"/.test(leer("js/paginas-admin.js")), "administración llega desde sus páginas (paginas-admin.js)");

// ---------------------------------------------------------------- en el navegador
const SEM = "11111111-2222-4333-8444-555555555555";
const OTRO = "99999999-2222-4333-8444-555555555555";
const C1 = "aaaaaaaa-2222-4333-8444-555555555555";
const C2 = "bbbbbbbb-2222-4333-8444-555555555555";
const CARPETA = "cccccccc-2222-4333-8444-555555555555";
const NOMBRE_RARO = '<img src=x onerror="window.__xss=1">Reglas';
const SEMINARIO = { id: SEM, titulo: "Seminario de prueba", subtitulo: "Leyes del Ajedrez", fecha_inicio: "2026-12-02", fecha_fin: "2026-12-03",
  zona_horaria: "America/Argentina/Buenos_Aires", zoom_url: "https://zoom.us/j/123", zoom_detalle: "ID 123 · código 456",
  asistencia: "Hay que estar en todas las clases.", estado: "publicado" };
const CLASES = [
  { id: C1, seminario_id: SEM, orden: 1, titulo: NOMBRE_RARO, dia: "2026-12-02", hora_inicio: "18:00:00", hora_fin: "19:30:00", docente: "Ana Pérez",
    curso: "arbitro-nacional", leccion: null, enlaces: [{ titulo: "Leyes", url: "https://handbook.fide.com" }, { titulo: "Malo", url: "javascript:alert(1)" }],
    grabacion_url: "https://drive.google.com/x", pdf_carpeta: CARPETA, pdf_paginas: 3, pdf_formato: "webp", pdf_textos: ["Uno", "Dos", "Tres"] },
  { id: C2, seminario_id: SEM, orden: 2, titulo: "El reloj", dia: "2026-12-03", hora_inicio: "18:00:00", hora_fin: "19:00:00", docente: "Luis Mora",
    curso: "arbitro-nacional", leccion: TEMAS[2].id, enlaces: [], grabacion_url: null, pdf_carpeta: null, pdf_paginas: null, pdf_formato: null, pdf_textos: null },
];
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";

function cliente(c) {
  return `(function(){
    const C = ${JSON.stringify(c)};
    window.__rpc = []; window.__firmadas = [];
    // Los filtros se apuntan y se aplican al RESOLVER, como hace PostgREST.
    function chain(tabla) {
      const filtros = [];
      const b = {};
      ["select","order","limit","range","neq","in","is","or","ilike","not","filter","contains","match","gte","lte","gt","lt"].forEach((m) => b[m] = () => b);
      b.eq = (col, val) => { filtros.push([col, val]); return b; };
      const filas = () => ((C.tablas && C.tablas[tabla]) || []).filter((f) => filtros.every(([k, v]) => String(f[k]) === String(v)));
      b.maybeSingle = () => Promise.resolve({ data: filas()[0] || null, error: null });
      b.single = b.maybeSingle;
      b.then = (ok, ko) => Promise.resolve({ data: filas(), error: null, count: filas().length }).then(ok, ko);
      b.insert = b.update = b.upsert = b.delete = () => b;
      return b;
    }
    window.SUPABASE_URL = "https://prueba.supabase.co"; window.SUPABASE_ANON_KEY = "anon";
    window.sb = {
      auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: "yo" }, access_token: "t" } } }),
              getUser: () => Promise.resolve({ data: { user: { id: "yo" } } }),
              onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
              signOut: () => Promise.resolve({ error: null }) },
      from: (t) => chain(t),
      rpc: (nombre, args) => { window.__rpc.push([nombre, args || null]); return Promise.resolve({ data: nombre in C.rpc ? C.rpc[nombre] : null, error: null }); },
      storage: { from: (bucket) => ({
        createSignedUrls: (rutas) => { window.__firmadas.push([bucket, rutas]); return Promise.resolve({ data: rutas.map((r) => ({ path: r, signedUrl: C.pixel + "#" + r })), error: null }); },
        upload: () => Promise.resolve({ error: null }), remove: () => Promise.resolve({ error: null }) }) },
      channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel: () => {},
    };
  })();`;
}
async function abrir(browser, pagina, c) {
  const ctx2 = await browser.newContext({ serviceWorkers: "block", timezoneId: "Asia/Tokyo" });
  const page = await ctx2.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/vendor/supabase.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: cliente(Object.assign({ pixel: PIXEL }, c)) }));
  await page.route("https://prueba.supabase.co/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await page.goto(BASE + "/" + pagina, { waitUntil: "domcontentloaded" });
  return { ctx: ctx2, page, errores };
}
const visible = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);
const ARBITRO = { id: "yo", full_name: "Marta Solís", role: "arbitro", is_admin: false };
const ADMIN = { id: "yo", full_name: "Oscar", role: "profesor", is_admin: true };
const RPC_ARB = { mi_acceso: { vigente: false, motivo: "arbitro" } };

(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });

  console.log("\nseminario.html, participante con cuenta de árbitro");
  {
    const { ctx: c, page, errores } = await abrir(browser, "seminario.html#" + SEM, { rpc: RPC_ARB,
      tablas: { profiles: [ARBITRO], seminarios: [SEMINARIO], seminario_clases: CLASES, seminario_inscritos: [{ seminario_id: SEM, persona_id: "yo", hasta: "2026-12-31" }] } });
    await page.waitForFunction(() => !document.getElementById("vista-seminario").hidden, null, { timeout: 15000 });
    igual("ve el título, las fechas y los docentes", [await page.textContent("#sem-titulo"), (await page.textContent("#sem-docentes"))],
      ["Seminario de prueba", "Ana Pérez · Luis Mora"]);
    ok(await visible(page, "#zoom-ir") && (await page.getAttribute("#zoom-ir", "href")) === "https://zoom.us/j/123", "la tarjeta del Zoom, con su enlace");
    ok(await visible(page, "#asistencia-caja"), "el aviso de asistencia se ve");
    const filas = await page.$$eval("#programa tbody tr", (trs) => trs.map((tr) => Array.from(tr.cells).map((td) => td.textContent.replace(/\s+/g, " ").trim())));
    igual("el programa: dos días, una clase cada uno", filas.length, 2);
    // 18:00 en Buenos Aires (UTC−3) son las 15:00 en Costa Rica (UTC−6), en cualquier computadora.
    ok(/^6:00\s*p\.\s*m\..*7:30\s*p\.\s*m\./.test(filas[0][0]) && /^3:00\s*p\.\s*m\..*4:30\s*p\.\s*m\./.test(filas[0][1]), "las horas del programa y las de Costa Rica (" + filas[0][0] + " | " + filas[0][1] + ")");
    igual("el título raro se pinta literal, nunca como HTML", await page.evaluate(() => [!!window.__xss, document.querySelectorAll("#clases img, #programa img").length]), [false, 0]);
    igual("dos tarjetas de clase", await page.$$eval("#clases > li", (l) => l.length), 2);
    igual("un enlace que no es https no se pinta", await page.$$eval("#clase-" + C1 + " a[href^='https://handbook']", (a) => a.length) + "/" + await page.$$eval("#clase-" + C1 + " a[href^='javascript']", (a) => a.length), "1/0");
    // Prácticas y Examen final: apagados, sin href, alcanzables con Tab.
    igual("Prácticas y Examen final, apagados y con «Pendiente»", await page.evaluate(() => ["practicas-tarjeta", "examen-tarjeta"].map((id) => {
      const e = document.getElementById(id); return [e.getAttribute("aria-disabled"), e.tabIndex, e.hasAttribute("href"), e.textContent.includes("Pendiente")]; })),
      [["true", 0, false, true], ["true", 0, false, true]]);
    await page.waitForTimeout(1500);
    ok(/seminario\.html/.test(page.url()), "acceso-vigente.js no lo manda a su panel (" + page.url().split("/").pop() + ")");
    ok(!(await page.$("#acceso-tapa, .acceso-tapa")), "ni le tapa la página");

    // El visor del PDF propio, con el teclado.
    await page.click("[data-diapositivas='" + C1 + "']");
    await page.waitForFunction(() => document.querySelector("dialog.sv-dialogo") && document.querySelector("dialog.sv-dialogo").open && document.querySelector(".sv-imagen"), null, { timeout: 10000 });
    igual("firma las tres diapositivas del seminario en su bucket", await page.evaluate(() => window.__firmadas), [["seminarios", [1, 2, 3].map((n) => `${"11111111-2222-4333-8444-555555555555"}/${"aaaaaaaa-2222-4333-8444-555555555555"}/${"cccccccc-2222-4333-8444-555555555555"}/${n}.webp`)]]);
    const estado = () => page.textContent('[data-sv="estado"]');
    igual("abre en la primera", await estado(), "Diapositiva 1 de 3");
    await page.click('[data-sv="siguiente"]');
    igual("«Siguiente» pasa a la segunda, con su texto", [await estado(), await page.textContent('[data-sv="texto-cuerpo"]')], ["Diapositiva 2 de 3", "Dos"]);
    await page.keyboard.press("End");
    igual("Fin va a la última y apaga «Siguiente»", [await estado(), await page.isDisabled('[data-sv="siguiente"]')], ["Diapositiva 3 de 3", true]);
    // Con el foco en «Siguiente», al apagarse el foco se iba al <body> y las flechas dejaban de andar.
    igual("el foco sigue dentro del visor (pasa a «Anterior»)", await page.evaluate(() => document.activeElement && document.activeElement.dataset.sv), "anterior");
    await page.keyboard.press("ArrowLeft");
    igual("flecha izquierda vuelve una", await estado(), "Diapositiva 2 de 3");
    await page.selectOption('[data-sv="selector"]', "0");
    igual("el selector va a la que se elija", await estado(), "Diapositiva 1 de 3");
    ok(await visible(page, '[data-sv="completa"]'), "está el botón de pantalla completa");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog.sv-dialogo").open);
    igual("al cerrar, el foco vuelve al botón", await page.evaluate(() => document.activeElement && document.activeElement.dataset.diapositivas), C1);

    // El tema del curso: el .pptx de cursos/recursos/ (sin worker en la prueba).
    await page.click("[data-diapositivas='" + C2 + "']");
    await page.waitForFunction(() => document.querySelector(".sv-escenario figure.vista-diapositiva") || /No se pudieron/.test(document.querySelector(".sv-escenario").textContent), null, { timeout: 20000 });
    const nPptx = await page.$$eval('[data-sv="selector"] option', (o) => o.length);
    ok(nPptx > 1 && await visible(page, ".sv-escenario figure.vista-diapositiva"), "sin PDF propio, abre las diapositivas del tema del curso (" + nPptx + ")");
    // Un «close» viejo (Esc y enseguida otra clase) que llega con el visor ya abierto no borra nada.
    await page.evaluate(() => document.querySelector("dialog.sv-dialogo").dispatchEvent(new Event("close")));
    ok(await visible(page, ".sv-escenario figure.vista-diapositiva") && (await page.$$eval('[data-sv="selector"] option', (o) => o.length)) === nPptx,
      "un cierre viejo que llega con el visor abierto no lo deja vacío");
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\nseminario.html, sin acceso a ese seminario");
  {
    // La «base» no le devuelve el seminario: es lo que hace la RLS.
    const { ctx: c, page, errores } = await abrir(browser, "seminario.html#" + OTRO, { rpc: RPC_ARB,
      tablas: { profiles: [ARBITRO], seminarios: [SEMINARIO], seminario_clases: CLASES } });
    await page.waitForFunction(() => !document.getElementById("app").hidden, null, { timeout: 15000 });
    ok(await visible(page, "#sin-acceso") && !(await visible(page, "#vista-seminario")), "dice que no está disponible y no pinta nada del seminario");
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, su seminario en el panel");
  {
    const { ctx: c, page, errores } = await abrir(browser, "arbitro.html", { rpc: Object.assign({ mis_herramientas: [], seminario_salas_para_mi: [], arbitros_puedo_dar: [] }, RPC_ARB),
      tablas: { profiles: [ARBITRO], seminarios: [SEMINARIO], seminario_inscritos: [{ seminario_id: SEM, persona_id: "yo" }] } });
    await page.waitForFunction(() => !document.getElementById("app").hidden, null, { timeout: 15000 });
    ok(await visible(page, "#seminarios-caja") && (await page.getAttribute("#seminarios-lista a", "href")) === "seminario.html#" + SEM, "«Mis seminarios» lleva a su seminario");
    ok(!(await visible(page, "#vacio")), "y no le dice que no tiene nada");
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\nseminarios-admin.html");
  {
    const { ctx: c, page, errores } = await abrir(browser, "seminarios-admin.html#" + SEM, {
      rpc: { mi_acceso: { vigente: true, motivo: "equipo" }, seminarios_inscritos_de: [{ persona_id: "p1", nombre: NOMBRE_RARO, usuario: "marta.solis", rol: "arbitro", hasta: null, vigente: true }] },
      tablas: { profiles: [ADMIN], seminarios: [SEMINARIO], seminario_clases: CLASES } });
    await page.waitForFunction(() => document.querySelectorAll("#clases > li").length === 2, null, { timeout: 15000 });
    igual("abre el seminario con sus dos clases", await page.$$eval("#clases > li", (l) => l.length), 2);
    const temas = await page.$$eval("#clases > li:nth-child(2) select", (ss) => ss.map((s) => [s.options.length, s.value]));
    ok(temas.some(([n, v]) => n === TEMAS.length + 1 && v === TEMAS[2].id), "el selector de temas trae los del curso y marca el de la clase");
    ok(await page.$$eval("#clases > li:first-child input[type=file]", (i) => i.length) === 1, "cada clase tiene dónde subir su PDF");
    igual("el participante se pinta literal", await page.evaluate(() => [!!window.__xss, document.querySelectorAll("#gente img").length]), [false, 0]);
    ok((await page.textContent("#gente")).includes("marta.solis"), "la lista de participantes con su usuario");
    igual("sin errores en la consola", errores, []);
    await c.close();
  }
  {
    // Un profesor (la cuenta de árbitro ni llega: acceso-vigente.js la manda a su panel).
    const PROFE = { id: "yo", full_name: "Ana", role: "profesor", is_admin: false };
    const { ctx: c, page } = await abrir(browser, "seminarios-admin.html", { rpc: { mi_acceso: { vigente: true, motivo: "equipo" } }, tablas: { profiles: [PROFE], seminarios: [SEMINARIO] } });
    await page.waitForFunction(() => document.getElementById("loading").hidden, null, { timeout: 15000 });
    ok(await visible(page, "#no-admin") && !(await visible(page, "#app")), "quien no administra no ve la pantalla");
    await c.close();
  }

  await browser.close();
  console.log(fallos ? "\n✗ " + fallos + " comprobación(es) fallaron." : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
