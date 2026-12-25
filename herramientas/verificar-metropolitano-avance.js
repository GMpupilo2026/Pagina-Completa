/* La vista de solo lectura del Metropolitano 2026 para la federación
 * (metropolitano-avance.html, js/metropolitano-avance.js y la migración
 * 20261125040856_metropolitano_vista_federacion.sql), y el recuadro
 * «Compartir solo para mirar» de metropolitano-organizacion.html.
 *
 * Lo que se rompe acá no da ningún error: una vista «de solo mirar» con un
 * control que cambia algo, las notas internas del equipo a la vista de la
 * federación, un enlace apagado que sigue mostrando todo, o la sesión de quien
 * mira viajando en el pedido. Dos partes:
 *
 *   1. La base, leída de la migración: quién ejecuta cada función, la tabla
 *      sin permisos y con auditoría, solo administración crea y apaga, y lo
 *      que devuelve la vista no trae notas ni historial.
 *   2. La página, en un navegador, con la base doblada por la red: sin enlace
 *      y con uno apagado; con el enlace, el avance sin un solo control que
 *      cambie algo; el pedido sin la sesión; el texto como texto; el celular
 *      sin desbordar; y que se apague mientras está abierta.
 *
 * Uso:  node herramientas/verificar-todo.js metropolitano-avance
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const TOKEN = "cd".repeat(32);
const MIGRACION = "supabase/migraciones/20261125040856_metropolitano_vista_federacion.sql";
// La que le sumó las esperas y los bloqueos (y la volvió a definir entera).
const MIGRACION_SEGUIMIENTO = "supabase/migraciones/20261129060043_metropolitano_checklist_seguimiento.sql";

let fallos = 0;
const mal = (m, d) => { console.log("  ✗ " + m + (d ? "\n      " + String(d).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, d) => (c ? bien(m) : mal(m, d));

function laBase() {
  console.log("=== La base ===");
  const sql = fs.readFileSync(path.join(RAIZ, MIGRACION), "utf8");
  ok(/alter table public\.metropolitano_org_enlaces enable row level security/.test(sql) && /revoke all on public\.metropolitano_org_enlaces from anon, authenticated/.test(sql) && !/create policy/.test(sql),
    "la tabla de los enlaces tiene RLS, ningún permiso y ninguna política: solo la tocan las funciones");
  ok(/create trigger auditar after insert or delete on public\.metropolitano_org_enlaces[^;]*interno\.auditar\(\)/.test(sql), "y lleva el trigger de auditoría al crear y al apagar (reparte acceso)");
  ok(/token ~ '\^\[0-9a-f\]\{64\}\$'/.test(sql) && /gen_random_uuid\(\)::text \|\| gen_random_uuid\(\)::text/.test(sql), "el token son 64 hexadecimales al azar");
  const paraAnon = [...sql.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to anon/g)].map((m) => m[1]);
  ok(paraAnon.join() === "metropolitano_org_avance", "sin cuenta solo se puede llamar metropolitano_org_avance", paraAnon.join());
  const cuerpo = (n) => { const a = sql.indexOf("function public." + n + "("); return sql.slice(a, sql.indexOf("$$;", a)); };
  for (const f of ["metropolitano_org_enlace_crear", "metropolitano_org_enlace_apagar", "metropolitano_org_enlaces_ver"]) {
    ok(new RegExp("revoke execute on function public\\." + f + "\\([^)]*\\) from public, anon").test(sql) && /coalesce\(\(select public\.soy_admin\(\)\), false\)/.test(cuerpo(f)),
      f + "(): solo administración, con el permiso envuelto en coalesce");
  }
  const av = cuerpo("metropolitano_org_avance");
  ok(!/\bnota\b|metropolitano_tareas_historial|externo_detalle,|'token'/.test(av.replace(/when 'otros' then coalesce\(t\.externo_detalle, 'Otros'\)/, "")),
    "la vista no devuelve las notas, el historial ni el token");
  ok(/where t\.activa/.test(av), "y solo las tareas activas");
  const sql2 = fs.readFileSync(path.join(RAIZ, MIGRACION_SEGUIMIENTO), "utf8");
  const a2 = sql2.indexOf("function public.metropolitano_org_avance(");
  const av2 = sql2.slice(a2, sql2.indexOf("$$;", a2)).replace(/^\s*--.*$/gm, "");
  ok(a2 > 0 && /'espera_de'/.test(av2) && /'bloqueada_por'/.test(av2), "la versión del 29/11 suma de quién se espera respuesta y qué la bloquea");
  ok(!/\bnota\b|metropolitano_tareas_historial|monto|'token'/.test(av2), "y sigue sin las notas, el historial, los montos ni el token");
  ok(!/to anon/.test(sql2), "esa migración no le abre nada nuevo a quien no tiene cuenta");
}

function elCodigo() {
  console.log("\n=== El código ===");
  const js = fs.readFileSync(path.join(RAIZ, "js/metropolitano-avance.js"), "utf8");
  const html = fs.readFileSync(path.join(RAIZ, "metropolitano-avance.html"), "utf8");
  const sin = js.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  ok(!/window\.sb\b|\bsb\.rpc\(/.test(sin) && /if \(!token\) return window\.AdminSiempre\.avance\(\);/.test(sin) && /Authorization: "Bearer " \+ clave/.test(js), "con enlace, los pedidos van con fetch y la clave pública, nunca con el cliente que lleva la sesión");
  const rpcs = [...sin.matchAll(/rest\/v1\/rpc\/(\w+)/g)].map((m) => m[1]);
  ok(rpcs.join() === "metropolitano_org_avance", "y la única función que llama es la de mirar", rpcs.join());
  ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(sin), "nada se escribe con innerHTML");
  ok(!/\balert\(|\bconfirm\(|\bprompt\(/.test(sin), "sin alert(), confirm() ni prompt()");
  ok(/<meta name="robots" content="noindex">/.test(html) && !/setAttribute\('data-academia'/.test(html), "la página no se indexa y no exige sesión");
  const org = fs.readFileSync(path.join(RAIZ, "js/metropolitano-organizacion.js"), "utf8");
  ok(/sb\.rpc\("metropolitano_org_enlaces_ver"\)/.test(org) && /sb\.rpc\("metropolitano_org_enlace_crear"/.test(org) && /sb\.rpc\("metropolitano_org_enlace_apagar"/.test(org),
    "la organización crea, lista y apaga los enlaces por las funciones de la base");
  ok(/aceptar: "Apagar el enlace"/.test(org), "y apagar se confirma con un botón que dice lo que hace");
}

// El día de la prueba, fijo: con el real, el ritmo cambiaba de texto la víspera de la
// ronda 1 («en 1 día») y el verificador fallaba el 25/12/2026 sin que nada se rompiera.
const HOY = new Date("2026-12-10T18:00:00Z");
const DATOS = () => {
  const hoy = HOY;
  // Los días de calendario, en hora de Costa Rica (como los cuenta la página).
  const dia = (d) => new Date(hoy.getTime() + d * 86400000).toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
  return {
    ok: true, para: "Federación <b>Central</b>", al_dia: hoy.toISOString(),
    tareas: [
      { seccion: "Dirección, acuerdos y dinero", titulo: "Acuerdo escrito con la FCA", detalle: "Quién cobra y quién paga.", para: dia(-2), hecho: false, hecho_en: null, hecho_por: null, responsable: "Karina Rojas", externo: null },
      { seccion: "Dirección, acuerdos y dinero", titulo: "Abrir la cuenta del torneo", detalle: null, para: dia(3), hecho: false, hecho_en: null, hecho_por: null, responsable: null, externo: "Tesorería", espera_de: "Banco Nacional", espera_volver: dia(2), bloqueada_por: [] },
      { seccion: "Sede", titulo: "Reservar el Estadio <script>window.__inyectado=1</script>", detalle: null, para: dia(-10), hecho: true, hecho_en: new Date(hoy.getTime() - 86400000).toISOString(), hecho_por: "Jean Quesada", responsable: "Jean Quesada", externo: null },
      { seccion: "Sede", titulo: "Mesas y sillas", detalle: null, para: dia(30), hecho: false, hecho_en: null, hecho_por: null, responsable: null, externo: null, espera_de: null, espera_volver: null, bloqueada_por: ["Acuerdo escrito con la FCA"] },
    ],
    recientes: [{ titulo: "Reservar el Estadio", quien: "Jean Quesada", en: new Date(hoy.getTime() - 86400000).toISOString() }],
  };
};

async function abrir(browser, o) {
  o = o || {};
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: o.viewport || { width: 1280, height: 1000 } });
  const page = await ctx.newPage();
  const errores = [], pedidos = [];
  const estado = { apagado: !!o.apagado };
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/rest/v1/**", async (r) => {
    const req = r.request();
    const fn = req.url().split("/rest/v1/")[1].split("?")[0];
    const cuerpo = JSON.parse(req.postData() || "{}");
    pedidos.push({ fn, cuerpo, auth: req.headers().authorization || "", apikey: req.headers().apikey || "" });
    const resp = fn === "rpc/soy_admin" ? !!o.admin
      : fn === "rpc/metropolitano_org_avance" && (cuerpo.p_token === TOKEN || (o.admin && cuerpo.p_token === null && /TOKEN-DE-ALGUIEN/.test(req.headers().authorization || ""))) && !estado.apagado ? { ...DATOS(), ...(cuerpo.p_token ? {} : { para: null }) } : { ok: false };
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(resp) });
  });
  if (o.conSesion) {
    await page.addInitScript(() => {
      const s = { access_token: "TOKEN-DE-ALGUIEN", refresh_token: "x", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated" } };
      try { localStorage.setItem("sb-bgtijpimpcokxatxxbki-auth-token", JSON.stringify(s)); } catch (e) {}
    });
  }
  await page.clock.install({ time: HOY });
  await page.goto(BASE + "/metropolitano-avance.html" + (o.hash == null ? "#k=" + TOKEN : o.hash), { waitUntil: "networkidle" });
  return { ctx, page, errores, pedidos, estado };
}
const vis = (page, sel) => page.$eval(sel, (n) => n.checkVisibility()).catch(() => false);

async function laPagina(browser) {
  console.log("\n=== La página ===");
  let x = await abrir(browser, { hash: "" });
  await x.page.waitForFunction(() => document.getElementById("denegado").checkVisibility()).catch(() => {});
  ok(await vis(x.page, "#denegado") && !(await vis(x.page, "#app")) && !x.pedidos.length, "sin enlace no pide nada y dice que el enlace no sirve");
  await x.ctx.close();
  x = await abrir(browser, { hash: "", conSesion: true });
  await x.page.waitForFunction(() => document.getElementById("denegado").checkVisibility()).catch(() => {});
  ok(await vis(x.page, "#denegado") && !x.pedidos.some((p) => /org_avance/.test(p.fn)), "con sesión pero sin administrar, sin enlace tampoco entra");
  await x.ctx.close();
  x = await abrir(browser, { hash: "", conSesion: true, admin: true });
  await x.page.waitForFunction(() => document.getElementById("app").checkVisibility()).catch(() => {});
  ok(await vis(x.page, "#app") && !(await vis(x.page, "#denegado")) && /porque administras/.test(await x.page.textContent("#para-quien")), "administración entra sin enlace");
  await x.ctx.close();
  x = await abrir(browser, { apagado: true });
  ok(await vis(x.page, "#denegado") && !(await vis(x.page, "#app")), "con un enlace apagado no muestra nada");
  await x.ctx.close();

  x = await abrir(browser, { conSesion: true });
  const { page } = x;
  const p0 = x.pedidos[0];
  ok(p0 && p0.cuerpo.p_token === TOKEN && p0.auth === "Bearer " + p0.apikey && !/TOKEN-DE-ALGUIEN/.test(p0.auth), "aunque quien mira tenga sesión, el pedido va con la clave pública");
  ok(await vis(page, "#app") && !(await vis(page, "#loading")), "con el enlace se ve el avance");
  if (process.env.FOTOS) await page.screenshot({ path: path.join(process.env.FOTOS, "metropolitano-avance.png"), fullPage: true });
  const todo = await page.textContent("#app");
  ok(/Enlace para: Federación <b>Central<\/b>\./.test(todo) && !(await page.$("#para-quien b")), "para quién es el enlace, como texto");
  ok(/25 %/.test(todo) && /hecho \(1 de 4\)/.test(todo) && /3\s*por hacer/.test(todo), "las cifras: 1 de 4 hecho, 3 por hacer");
  ok(/Responsable: Karina Rojas/.test(todo) && /Le corresponde a: Tesorería/.test(todo) && /vencida hace 2 días/.test(todo) && /faltan 3 días/.test(todo), "responsable, encargado de afuera y urgencia escritos");
  ok(/Cumplida el [\s\S]{0,40}la marcó Jean Quesada/.test(todo) && /Lo último que se cumplió[\s\S]*Reservar el Estadio/.test(todo), "lo cumplido: cuándo y quién, y lo último que se cumplió");
  ok(!(await page.evaluate("window.__inyectado")), "un título con código se pinta como texto");
  const ritmo = await page.textContent("#ritmo");
  ok(/^Faltan 3 tareas en \d+ días: hay que cerrar [\d,]+ por día\. En los últimos 7 días se cerraron 1 \(0,1 por día\)/.test(ritmo), "el ritmo, con la misma cuenta que ve el equipo", ritmo);
  ok(/⏳ Esperando a: Banco Nacional · volver a preguntar el/.test(todo) && /🔒 Bloqueada por: «Acuerdo escrito con la FCA»/.test(todo), "de quién se espera respuesta y qué la bloquea, escritos");
  await page.click('[data-filtro="esperando"]');
  const esperando = await page.$$eval(".mo-item .mo-titulo", (n) => n.map((e) => e.textContent));
  await page.click('[data-filtro="bloqueadas"]');
  const bloqueadas = await page.$$eval(".mo-item .mo-titulo", (n) => n.map((e) => e.textContent));
  ok(esperando.join() === "Pendiente: Abrir la cuenta del torneo" && bloqueadas.join() === "Pendiente: Mesas y sillas", "los filtros «Esperando respuesta» y «Bloqueadas»", esperando.join() + " / " + bloqueadas.join());
  await page.click('[data-filtro="todo"]');
  // Ningún control que cambie algo: ni casillas, ni selects, ni textareas, ni
  // botones fuera de los filtros (y el del tema del sitio).
  const controles = await page.$$eval("#app input:not([type=search]), #app select, #app textarea, #app button:not(.filtro), #app form", (n) => n.map((e) => e.outerHTML.slice(0, 80)));
  ok(!controles.length, "no hay un solo control que cambie algo: solo los filtros y el buscador", controles.join(" | "));
  const sr = await page.$$eval(".mo-titulo .sr-only", (n) => n.map((e) => e.textContent));
  ok(sr.filter((t) => t === "Hecha: ").length === 1 && sr.filter((t) => t === "Pendiente: ").length === 3, "hecha o pendiente va escrito para el lector de pantalla, no solo con el sello");
  const fondoHecha = await page.$eval(".mo-sello.hecha", (n) => [getComputedStyle(n).color, getComputedStyle(n).backgroundColor]);
  ok(fondoHecha[0] !== fondoHecha[1], "el sello de hecha se ve (color distinto del fondo)");
  await page.click('[data-filtro="hechas"]');
  ok((await page.$$(".mo-item")).length === 1, "el filtro «Hechas» deja solo la hecha");
  await page.click('[data-filtro="todo"]');
  await page.fill("#buscar", "tesorería");
  await page.clock.runFor(300);
  ok((await page.$$(".mo-item")).length === 1, "el buscador encuentra por encargado de afuera");
  // Se apaga mientras está abierta: a la siguiente lectura, deja de mostrar.
  x.estado.apagado = true;
  await page.clock.runFor(61000);
  await page.waitForTimeout(300);
  ok(await vis(page, "#denegado") && !(await vis(page, "#app")), "si apagan el enlace con la página abierta, al minuto deja de mostrar el avance");
  ok(!x.errores.length, "sin errores de JavaScript", x.errores.join(" | "));
  await x.ctx.close();

  x = await abrir(browser, { viewport: { width: 375, height: 800 } });
  const ancho = await x.page.evaluate(() => document.documentElement.scrollWidth);
  ok(ancho <= 375, "en el celular no desborda (" + ancho + " px)");
  await x.ctx.close();
}

(async () => {
  laBase();
  elCodigo();
  if (process.argv.includes("--sin-navegador")) { console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\n✓ todo bien (sin navegador)"); process.exit(fallos ? 1 : 0); }
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  try { await laPagina(browser); } catch (e) { mal("la prueba se cayó", e.stack); }
  await browser.close();
  console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\n✓ todo bien");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
