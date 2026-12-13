/* La prueba gratis de 5 días: que se pueda entrar sin correo y que se cierre
 * sola.
 *
 * Lo que se rompe acá se rompe callado, y siempre hacia el mismo lado —acceso
 * gratis para siempre—, así que nadie se queja:
 *
 *  - Una migración futura vuelve a crear `acceso_vigente()` copiando la versión
 *    de antes: la pregunta por la prueba desaparece y, con el interruptor del
 *    acceso apagado, la cuenta de prueba entra sin límite.
 *  - La pregunta por la prueba queda DESPUÉS de la del interruptor: con el
 *    interruptor apagado nunca se llega a ella. Mismo resultado.
 *  - La Edge Function crea la cuenta abierta y la activación falla: una cuenta
 *    sin fila de prueba es una cuenta normal. Por eso nace bloqueada.
 *  - La función deja de preguntar si quien llama administra: cualquiera con
 *    una sesión (o sin ella) se abre pruebas, y la de administración
 *    se vuelve decorativa.
 *
 * Esas cuatro se miran leyendo supabase/ (sin red ni base). Lo que decide la
 * base se comprobó además impersonando roles en SQL (ver «La prueba gratis de
 * 3 días» en docs/decisiones/cobros-acceso-y-tienda.md). En el navegador se
 * mira lo que manda y pinta la pantalla: prueba-gratis.html (la cara pública
 * que la pide por WhatsApp y la de administración que la crea, con la
 * función de mentira), precios.html y el aviso de js/acceso-vigente.js.
 *
 *   python3 -m http.server 8777     (desde la raíz del sitio)
 *   node herramientas/verificar-prueba-gratis.js
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = typeof hallado === "object" ? JSON.stringify(hallado) : String(hallado);
  const b = typeof esperado === "object" ? JSON.stringify(esperado) : String(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + a);
}
function cierto(nombre, cond, detalle) {
  if (cond) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + (detalle ? "\n      " + detalle : "")); fallos += 1; }
}
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");

/* ==================================================================
   1. Sin navegador: la base y la Edge Function
   ================================================================== */

/** El cuerpo de la ÚLTIMA migración que define esa función (la que vale). */
function ultimaDefinicion(nombre) {
  const dir = path.join(RAIZ, "supabase", "migraciones");
  const inicio = new RegExp("create\\s+(?:or\\s+replace\\s+)?function\\s+" + nombre.replace(".", "\\.") + "\\s*\\(", "i");
  let hallada = null;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    const m = sql.match(inicio);
    if (!m) continue;
    const resto = sql.slice(m.index);
    const d = resto.match(/as\s+(\$[a-z_]*\$)/i);
    if (!d) continue;
    const desde = resto.indexOf(d[1]) + d[1].length;
    hallada = { archivo: f, cuerpo: resto.slice(desde, resto.indexOf(d[1], desde)), sql };
  }
  return hallada;
}

function pruebaBase() {
  console.log("=== La base (supabase/migraciones) ===");
  const av = ultimaDefinicion("public.acceso_vigente");
  if (!av) { cierto("hay una migración que define acceso_vigente()", false); return; }
  const prueba = av.cuerpo.search(/pruebas_gratis/);
  const interruptor = av.cuerpo.search(/acceso_config/);
  cierto(`acceso_vigente() pregunta por la prueba (${av.archivo})`, prueba >= 0);
  cierto("y lo hace ANTES que el interruptor (si no, con el interruptor apagado no llega)",
    prueba >= 0 && interruptor >= 0 && prueba < interruptor);
  cierto("la prueba vale mientras `vence > now()`", /vence\s*>\s*now\(\)/.test(av.cuerpo));

  const mi = ultimaDefinicion("public.mi_acceso");
  cierto("mi_acceso() sale de acceso_vigente() (no pueden contradecirse)", !!mi && /public\.acceso_vigente\(\)/.test(mi.cuerpo));
  cierto("y dice «prueba» y «prueba_vencida»", !!mi && /'prueba'/.test(mi.cuerpo) && /'prueba_vencida'/.test(mi.cuerpo));

  for (const [fn, firma] of [["public.prueba_gratis_activar", "uuid, text, text, text, text"],
      ["public.prueba_autoservicio_activar", "uuid, text, text, text, text"], ["public.prueba_autoservicio_frenar", "text"]]) {
    const d = ultimaDefinicion(fn);
    const revoca = d && new RegExp("revoke\\s+execute\\s+on\\s+function\\s+" + fn.replace(".", "\\.") +
      "\\(" + firma.replace(/, /g, ",\\s*") + "\\)\\s+from\\s+public,\\s*anon,\\s*authenticated", "i").test(d.sql);
    cierto(`${fn}() solo la llama la service role (revoke de public, anon y authenticated)`, !!revoca);
  }
  const act = ultimaDefinicion("public.prueba_gratis_activar");
  cierto("prueba_gratis_activar() exige la versión legal aceptada", !!act && /version_legal_valida/.test(act.cuerpo));
  cierto("y solo marca una cuenta recién creada (no le pone corte a un alumno viejo)", !!act && /created_at\s*>\s*now\(\)/.test(act.cuerpo));
  // Los 5 días: la prueba de administración y la de autoservicio, las dos desde la base.
  cierto("prueba_gratis_activar() da 5 días (no 3)", !!act && /interval\s*'5 days'/.test(act.cuerpo) && !/interval\s*'3 days'/.test(act.cuerpo));
  const auto = ultimaDefinicion("public.prueba_autoservicio_activar");
  cierto("prueba_autoservicio_activar() da 5 días y origen 'autoservicio'",
    !!auto && /interval\s*'5 days'/.test(auto.cuerpo) && /'autoservicio'/.test(auto.cuerpo));
  cierto("prueba_autoservicio_activar() exige la versión legal y una cuenta recién creada",
    !!auto && /version_legal_valida/.test(auto.cuerpo) && /created_at\s*>\s*now\(\)/.test(auto.cuerpo));
  const frenar = ultimaDefinicion("public.prueba_autoservicio_frenar");
  cierto("prueba_autoservicio_frenar() pasa por el freno de envíos públicos (tipo 'prueba')",
    !!frenar && /frenar_envio_publico\('prueba',\s*'autoservicio'/.test(frenar.cuerpo));
}

function pruebaFuncion() {
  console.log("\n=== La Edge Function (supabase/functions/prueba-gratis) ===");
  const ts = leer("supabase/functions/prueba-gratis/index.ts");
  const pos = (re) => ts.search(re);
  const esAdmin = pos(/if\s*\(!perfil\?\.is_admin\)\s*return/);
  const crear = pos(/auth\.admin\.createUser\(/);
  const activar = pos(/rpc\("prueba_gratis_activar"/);
  const abrir = pos(/updateUserById\([^)]*ban_duration:\s*"none"/);
  cierto("solo quien administra: mira la sesión y el perfil ANTES de crear nada",
    /auth\.getUser\(jwt\)/.test(ts) && esAdmin >= 0 && crear > esAdmin);
  cierto("la cuenta nace bloqueada (ban_duration al crearla)", /createUser\(\{[\s\S]*?ban_duration:\s*"\d+h"[\s\S]*?\}\)/.test(ts));
  cierto("y se desbloquea solo DESPUÉS de guardar el vencimiento", activar > crear && abrir > activar);
  cierto("si la activación falla, la cuenta se borra", /activarError[\s\S]{0,120}deleteUser\(id\)/.test(ts));
  cierto("usa el usuario sin buzón compartido (usuario-alumno.ts)", /from "\.\/usuario-alumno\.ts"/.test(ts));
  cierto("funciones-armar.js la arma con usuario-alumno.ts",
    /"prueba-gratis":\s*\["usuario-alumno\.ts"\]/.test(leer("herramientas/funciones-armar.js")));

  // La de autoservicio: sin sesión (verify_jwt en false), sin fechas y con 5 días en la base.
  const tsa = leer("supabase/functions/prueba-autoservicio/index.ts");
  const posA = (re) => tsa.search(re);
  const frenoA = posA(/rpc\("prueba_autoservicio_frenar"/), crearA = posA(/auth\.admin\.createUser\(/), activarA = posA(/rpc\("prueba_autoservicio_activar"/);
  cierto("prueba-autoservicio: el freno va ANTES de crear la cuenta, y la activación DESPUÉS",
    frenoA >= 0 && frenoA < crearA && crearA < activarA);
  cierto("prueba-autoservicio: la cuenta nace bloqueada y se desbloquea solo después de guardar el vencimiento",
    /createUser\(\{[\s\S]*?ban_duration:\s*"876000h"/.test(tsa) && activarA < posA(/ban_duration:\s*"none"/));
  cierto("prueba-autoservicio: si la activación falla, la cuenta se borra", /activarError[\s\S]{0,160}deleteUser\(id\)/.test(tsa));
  cierto("prueba-autoservicio: no tiene fechas (la prueba vale todos los días)", !/cuentas_invitado_abiertas|1 al 9|noviembre/.test(tsa));
  cierto("funciones-armar.js arma prueba-autoservicio con usuario-alumno.ts",
    /"prueba-autoservicio":\s*\["usuario-alumno\.ts"\]/.test(leer("herramientas/funciones-armar.js")));
  cierto("funciones-desplegadas.txt la anota con verify_jwt en false",
    /^prueba-autoservicio\s+false\b/m.test(leer("supabase/esquema/funciones-desplegadas.txt")));
}

/* ==================================================================
   2. En un navegador
   ================================================================== */
function clienteFalso(cfg) {
  return `
window.__rpc = []; window.__login = []; window.__fn = [];
window.SUPABASE_URL = "https://falso.supabase.co";
window.SUPABASE_ANON_KEY = "anon-falsa";
(function () {
  const CFG = ${JSON.stringify(cfg)};
  const TABLAS = CFG.tablas || {};
  function b(filas, error) {
    let datos = Array.isArray(filas) ? filas.slice() : filas, unica = false;
    const q = {
      select() { return q; },
      eq(c, v) { if (Array.isArray(datos)) datos = datos.filter((f) => String(f[c]) === String(v)); return q; },
      in(c, vs) { if (Array.isArray(datos)) datos = datos.filter((f) => vs.map(String).includes(String(f[c]))); return q; },
      order() { return q; }, limit() { return q; }, gte() { return q; }, lte() { return q; }, or() { return q; }, neq() { return q; },
      is() { return q; }, not() { return q; }, ilike() { return q; },
      range(a, z) { if (Array.isArray(datos)) datos = datos.slice(a, z + 1); return q; },
      maybeSingle() { unica = true; return q; }, single() { unica = true; return q; },
      then(res, rej) {
        let d = datos;
        if (Array.isArray(d) && unica) d = d.length ? d[0] : null;
        return Promise.resolve({ data: error ? null : d, error: error || null, count: Array.isArray(d) ? d.length : 0 }).then(res, rej);
      },
    };
    return q;
  }
  window.sb = {
    auth: {
      getSession: () => Promise.resolve({ data: { session: CFG.yo ? { user: { id: CFG.yo }, access_token: "t" } : null } }),
      getUser: () => Promise.resolve({ data: { user: CFG.yo ? { id: CFG.yo } : null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: (c) => { window.__login.push(c); if (window.__registrarEntrada) window.__registrarEntrada(c); return Promise.resolve({ data: {}, error: CFG.loginFalla ? { message: "x" } : null }); },
      signOut: () => Promise.resolve({}),
    },
    from: (t) => b(TABLAS[t] || []),
    rpc: (n, args) => {
      window.__rpc.push({ n, args: args || null });
      const r = (CFG.rpc || {})[n];
      return b(r === undefined ? null : r);
    },
    functions: {
      invoke: (n, o) => {
        window.__fn.push({ n, body: (o && o.body) || null });
        const r = (CFG.funciones || {})[n];
        if (!r) return Promise.resolve({ data: null, error: { context: { json: () => Promise.resolve({ error: "sin función" }) } } });
        const [status, body] = r;
        return Promise.resolve(status >= 400
          ? { data: null, error: { context: { json: () => Promise.resolve(body) } } }
          : { data: body, error: null });
      },
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; }, track() { return Promise.resolve(); }, presenceState: () => ({}) }),
    removeChannel: () => {},
  };
})();
`;
}

async function abrir(browser, pagina, cfg, funcion) {
  const page = await browser.newPage();
  const errores = [];
  const pedidos = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: clienteFalso(cfg) }));
  await page.route("https://falso.supabase.co/functions/v1/prueba-gratis", (r) => {
    pedidos.push({ body: JSON.parse(r.request().postData() || "{}"), auth: r.request().headers()["authorization"] || null });
    const [status, body] = funcion || [200, {}];
    r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(BASE + "/" + pagina, { waitUntil: "networkidle" });
  return { page, errores, pedidos };
}
const vis = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);

async function pruebaPagina(browser) {
  console.log("\n=== prueba-gratis.html ===");
  const VENCE = "2026-09-28T02:23:54.354561+00:00";
  {
    const { page, errores, pedidos } = await abrir(browser, "prueba-gratis.html", {});
    igual("sin sesión: se ve el alta de autoservicio y NO el botón de WhatsApp ni el formulario de administración",
      [await vis(page, "#auto-form"), await vis(page, "#prueba-form"), await vis(page, "#prueba-pedir")], [true, false, false]);
    cierto("sin errores en la página", errores.length === 0 && pedidos.length === 0, errores.join(" | "));
    await page.close();
  }
  {
    const cfg = { funciones: { "prueba-autoservicio": [200, { ok: true, usuario: "ana.rojas", correo: "ana.rojas@alumno.ajedrez-integral.com", vence: VENCE }] } };
    const { page, errores } = await abrir(browser, "prueba-gratis.html", cfg);
    await page.click("#auto-enviar");
    cierto("sin nombre no se llama a la función y se dice por qué", (await page.evaluate(() => window.__fn.length)) === 0 && await vis(page, "#auto-error"));
    await page.fill("#auto-nombre", "Ana Rojas");
    await page.fill("#auto-clave", "corta");
    await page.check("#auto-acepto");
    await page.click("#auto-enviar");
    cierto("con la contraseña corta tampoco", /8 caracteres/.test(await page.textContent("#auto-error")));
    await page.fill("#auto-clave", "torrealfil42");
    await page.uncheck("#auto-acepto");
    await page.click("#auto-enviar");
    cierto("ni sin aceptar los Términos y la Política", /acepta/.test(await page.textContent("#auto-error")) && (await page.evaluate(() => window.__fn.length)) === 0);
    await page.check("#auto-acepto");
    await page.click("#auto-enviar");
    await page.waitForSelector("#auto-lista:not(.hidden)");
    const legal = await page.evaluate(() => window.LegalVersion);
    const llamada = await page.evaluate(() => window.__fn[0]);
    igual("llama a prueba-autoservicio con nombre, contraseña y las versiones legales", llamada,
      { n: "prueba-autoservicio", body: { nombre: "Ana Rojas", contrasena: "torrealfil42", privacidad_version: legal.PRIVACIDAD, terminos_version: legal.TERMINOS } });
    igual("enseña el usuario que devolvió el servidor y la contraseña",
      [(await page.textContent("#auto-usuario")).trim(), (await page.textContent("#auto-clave-lista")).trim()], ["ana.rojas", "torrealfil42"]);
    cierto("y hasta cuándo dura", (await page.textContent("#auto-vence")).trim().length > 0);
    igual("el formulario se oculta al crearla", await vis(page, "#auto-form"), false);
    const entradas = [];
    await page.exposeFunction("__registrarEntrada", (c) => entradas.push(c));
    await page.route("**/clases.html", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>clases</title>" }));
    await page.click("#auto-entrar");
    await page.waitForURL(/clases\.html/);
    igual("«Entrar a la Academia» inicia sesión con el correo y la contraseña de la cuenta y va a las clases",
      entradas[0], { email: "ana.rojas@alumno.ajedrez-integral.com", password: "torrealfil42" });
    cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
    await page.close();
  }
  {
    const cfg = { funciones: { "prueba-autoservicio": [429, { error: "Llegaron demasiados envíos seguidos desde tu conexión." }] } };
    const { page } = await abrir(browser, "prueba-gratis.html", cfg);
    await page.fill("#auto-nombre", "Ana Rojas");
    await page.check("#auto-acepto");
    await page.click("#auto-enviar");
    await page.waitForFunction(() => !document.getElementById("auto-enviar").disabled);
    cierto("el freno del servidor se enseña tal cual", /demasiados envíos/.test(await page.textContent("#auto-error")));
    await page.close();
  }
  {
    const { page } = await abrir(browser, "prueba-gratis.html", { yo: "u-ana", rpc: { soy_admin: false } });
    igual("con sesión de alumno se ve el alta de autoservicio (y no el formulario de administración)",
      [await vis(page, "#prueba-publico"), await vis(page, "#auto-form"), await vis(page, "#prueba-form")], [true, true, false]);
    await page.close();
  }
  {
    const { page, errores, pedidos } = await abrir(browser, "prueba-gratis.html", { yo: "u-admin", rpc: { soy_admin: true } },
      [200, { ok: true, usuario: "sofia.munoz2", correo: "sofia.munoz2@alumno.ajedrez-integral.com", vence: VENCE }]);
    igual("quien administra ve el formulario (y no la cara pública)", [await vis(page, "#prueba-form"), await vis(page, "#prueba-publico")], [true, false]);
    const clave = await page.inputValue("#prueba-clave");
    cierto("la contraseña ya viene armada, de 8 o más", clave.length >= 8, clave);
    const otras = new Set();
    for (let i = 0; i < 5; i++) { await page.click("#prueba-otra-clave"); otras.add(await page.inputValue("#prueba-clave")); }
    cierto("«Otra» arma contraseñas distintas", otras.size > 1, [...otras].join(" "));

    await page.click("#prueba-enviar");
    cierto("sin nombre no se manda nada y se dice por qué", pedidos.length === 0 && await vis(page, "#prueba-error"));
    await page.fill("#prueba-nombre", "Sofía Muñoz Pérez");
    await page.fill("#prueba-clave", "corta");
    await page.click("#prueba-enviar");
    cierto("con la contraseña corta tampoco", pedidos.length === 0 && /8 caracteres/.test(await page.textContent("#prueba-error")));
    await page.fill("#prueba-clave", "torrealfil42");
    await page.click("#prueba-enviar");
    cierto("ni sin marcar que la persona acepta los Términos y la Política", pedidos.length === 0 && /acepta/.test(await page.textContent("#prueba-error")));

    await page.fill("#prueba-telefono", "8888-1234");
    await page.check("#prueba-acepto");
    await page.click("#prueba-enviar");
    await page.waitForSelector("#prueba-lista:not(.hidden)");
    const legal = await page.evaluate(() => window.LegalVersion);
    igual("manda nombre, contraseña y las versiones legales", pedidos[0].body,
      { nombre: "Sofía Muñoz Pérez", contrasena: "torrealfil42", privacidad_version: legal.PRIVACIDAD, terminos_version: legal.TERMINOS });
    igual("con la sesión de quien administra", pedidos[0].auth, "Bearer t");
    igual("no inicia sesión con la cuenta nueva (quien administra sigue en la suya)", await page.evaluate(() => window.__login.length), 0);
    igual("enseña el usuario que devolvió el SERVIDOR y la contraseña",
      [(await page.textContent("#prueba-usuario")).trim(), (await page.textContent("#prueba-clave-lista")).trim()], ["sofia.munoz2", "torrealfil42"]);
    cierto("y hasta cuándo dura, en hora de Costa Rica", /27 de septiembre/.test(await page.textContent("#prueba-vence")), await page.textContent("#prueba-vence"));
    const mandar = await page.getAttribute("#prueba-mandar", "href");
    const texto = decodeURIComponent(mandar.split("?text=")[1] || "");
    cierto("«Mandarle el acceso» abre SU WhatsApp, con el 506 delante", mandar.startsWith("https://wa.me/50688881234?text="), mandar);
    cierto("con el usuario, la contraseña, el enlace para entrar y los Términos",
      texto.includes("Usuario: sofia.munoz2") && texto.includes("Contraseña: torrealfil42") &&
        texto.includes("login.html") && texto.includes("terminos.html#prueba") && texto.includes("privacidad.html"), texto);
    igual("el foco va al título", await page.evaluate(() => document.activeElement && document.activeElement.id), "prueba-lista-titulo");
    await page.click("#prueba-otra");
    igual("«Crear otra prueba» vuelve al formulario vacío", [await vis(page, "#prueba-form"), await page.inputValue("#prueba-nombre")], [true, ""]);
    cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
    await page.close();
  }
  {
    const { page, pedidos } = await abrir(browser, "prueba-gratis.html", { yo: "u-admin", rpc: { soy_admin: true } },
      [403, { error: "Solo quien administra crea pruebas gratis." }]);
    await page.fill("#prueba-nombre", "Ana Rojas");
    await page.check("#prueba-acepto");
    await page.click("#prueba-enviar");
    await page.waitForFunction(() => !document.getElementById("prueba-enviar").disabled);
    cierto("el rechazo del servidor se enseña tal cual", pedidos.length === 1 && /Solo quien administra/.test(await page.textContent("#prueba-error")));
    await page.close();
  }
  {
    const { page } = await abrir(browser, "precios.html", {});
    const enlaces = await page.evaluate(() => ["hero-prueba", "prueba-academia", "faq-prueba", "cierre-prueba"].map((id) => {
      const a = document.getElementById(id);
      return a ? { href: a.getAttribute("href"), nueva: a.target } : null;
    }));
    cierto("precios.html lleva a la prueba gratis (prueba-gratis.html) en los cuatro lugares, sin WhatsApp",
      enlaces.every((e) => e && e.href === "prueba-gratis.html" && e.nueva !== "_blank"), JSON.stringify(enlaces));
    await page.close();
  }
}

async function pruebaAviso(browser) {
  console.log("\n=== El aviso de la Academia durante y después de la prueba ===");
  const ALUMNA = { id: "u-ana", full_name: "Ana Rojas", role: "alumno", is_admin: false };
  const base = (mi) => ({
    yo: ALUMNA.id,
    tablas: { profiles: [ALUMNA], ajustes_academia: [{ clave: "whatsapp_consultas", valor: "8309-2291" }] },
    rpc: { mi_acceso: mi },
  });
  {
    const { page } = await abrir(browser, "logros.html", base({ vigente: false, motivo: "prueba_vencida", exigido: false, vence: "2026-09-20T15:00:00+00:00", horas: 0 }));
    await page.waitForTimeout(400);
    igual("con la prueba vencida se tapa la página (aunque el interruptor esté apagado)", [await vis(page, "#main-content"), await vis(page, "#acceso-aviso")], [false, true]);
    igual("el título lo dice", (await page.textContent("#acceso-aviso h1")).trim(), "Tu prueba gratis terminó");
    cierto("con la fecha en que terminó", /terminó el 20 de septiembre/.test(await page.textContent("#acceso-aviso")));
    const hrefs = await page.evaluate(() => [...document.querySelectorAll("#acceso-aviso a")].map((a) => a.getAttribute("href")));
    cierto("y las dos salidas: los precios y el WhatsApp", hrefs.includes("precios.html") && hrefs.some((h) => /^https:\/\/wa\.me\/50683092291\?text=/.test(h)), hrefs.join(" "));
    await page.close();
  }
  {
    const { page } = await abrir(browser, "logros.html", base({ vigente: true, motivo: "prueba", exigido: false, vence: "2099-01-01T00:00:00+00:00", horas: 50 }));
    await page.waitForTimeout(400);
    igual("durante la prueba, fuera del panel no se tapa ni se avisa nada", [await vis(page, "#acceso-aviso"), await vis(page, "#acceso-franja")], [false, false]);
    await page.close();
  }
  {
    const { page } = await abrir(browser, "clases.html", base({ vigente: true, motivo: "prueba", exigido: false, vence: "2099-01-01T00:00:00+00:00", horas: 50 }));
    await page.waitForSelector("#acceso-franja", { timeout: 5000 }).catch(() => {});
    const t = (await vis(page, "#acceso-franja")) ? await page.textContent("#acceso-franja") : "";
    cierto("en el panel se avisa cuánto le queda", /te quedan 2 días/.test(t), t);
    cierto("con la salida a los precios", /elige tu plan/.test(t));
    await page.close();
  }
}

(async () => {
  pruebaBase();
  pruebaFuncion();
  if (process.argv.includes("--sin-navegador")) return terminar();
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  try {
    await pruebaPagina(browser);
    await pruebaAviso(browser);
  } finally {
    await browser.close();
  }
  terminar();
})().catch((e) => { console.error(e); process.exit(1); });

function terminar() {
  console.log(fallos ? `\n✗ ${fallos} comprobaciones fallaron` : "\n✓ Todo en orden");
  process.exit(fallos ? 1 : 0);
}

/*! rev bfb5bbb0d2d82f9f */
