#!/usr/bin/env node
/* El panel de arbitraje (arbitro.html, js/arbitro-panel.js) y la entrada a él
 * desde el login (js/login.js). Ver «El panel de arbitraje» en
 * docs/decisiones/permisos-y-roles.md.
 *
 * Lo que se rompe acá se rompe CALLADO:
 *  - el instructor (administración, un organizador) entra por «Academia» y
 *    cae en el panel de la Academia en vez del de arbitraje, o un alumno cae
 *    en el de arbitraje;
 *  - a un organizador se le ofrece lo que es solo de administración;
 *  - el movimiento esconde el contenido a quien pidió «reducir movimiento»,
 *    o lo deja escondido para siempre si algo falla.
 *
 * Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
 *       node herramientas/verificar-panel-arbitraje.js
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8").replace(/\r\n/g, "\n");

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
  else console.log("  ✓ " + nombre);
}

console.log("\nEl código");
const css = leer("css/panel-arbitraje.css");
igual("el movimiento solo con «sin preferencia» de movimiento, y esconde solo con pa-mueve puesto",
  [/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*html\.pa-mueve \.pa-revelar \{\s*opacity: 0;/.test(css), /^\s*\.pa-revelar \{[^}]*opacity: 0/m.test(css.replace(/@media[\s\S]*?\n\}\n/g, ""))], [true, false]);
igual("arbitro.html carga su hoja de estilos", leer("arbitro.html").includes('<link rel="stylesheet" href="css/panel-arbitraje.css">'), true);
const login = leer("js/login.js");
igual("el login pregunta a la base quién instruye (arbitros_puedo_dar) solo si el destino es la Academia",
  [/if \(destino !== "clases\.html" \|\| !session\) return destino;/.test(login), /sb\.rpc\("arbitros_puedo_dar"\)/.test(login)], [true, true]);

// ---------------------------------------------------------------- el doble
function cliente(c) {
  return `(function(){
    const C = ${JSON.stringify(c)};
    function chain(tabla) {
      const filtros = []; const b = {};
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
    const sesion = { user: { id: "yo", user_metadata: {} }, access_token: "t" };
    window.sb = {
      auth: { getSession: () => Promise.resolve({ data: { session: sesion } }),
              getUser: () => Promise.resolve({ data: { user: sesion.user } }),
              onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
              signOut: () => Promise.resolve({ error: null }),
              mfa: { getAuthenticatorAssuranceLevel: () => Promise.resolve({ data: { currentLevel: "aal1", nextLevel: "aal1" } }) } },
      from: (t) => chain(t),
      rpc: (n) => Promise.resolve({ data: n in C.rpc ? C.rpc[n] : null, error: null }),
      channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel: () => {},
    };
  })();`;
}
async function abrir(browser, pagina, c, opciones) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } }, opciones || {}));
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/vendor/supabase.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: cliente(c) }));
  await page.route("https://prueba.supabase.co/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await page.goto(BASE + "/" + pagina, { waitUntil: "domcontentloaded" });
  return { ctx, page, errores };
}
const visible = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);
const listo = (page) => page.waitForFunction(() => !document.getElementById("app").hidden, null, { timeout: 15000 });
const hrefs = (page, sel) => page.$$eval(sel, (as) => as.map((a) => a.getAttribute("href")));
const SEMS = [
  { id: "s1", titulo: "Seminario publicado", fecha_inicio: "2026-12-02", fecha_fin: "2026-12-03", estado: "publicado" },
  { id: "s2", titulo: "Seminario en borrador", fecha_inicio: "2026-12-10", fecha_fin: "2026-12-10", estado: "borrador" },
];
const ADMIN = { perfil: { id: "yo", full_name: "Oscar Angulo", role: "profesor", is_admin: true } };
const ORG = { perfil: { id: "yo", full_name: "Ana Rojas", role: "profesor", is_admin: false } };
const ARB = { perfil: { id: "yo", full_name: "Luis Mora", role: "arbitro", is_admin: false } };
const datos = (quien, rpc, tablas) => ({ rpc: Object.assign({ mis_herramientas: ["pareo"], mi_acceso: { vigente: true, motivo: "equipo" }, seminario_salas_para_mi: [] }, rpc),
  tablas: Object.assign({ profiles: [quien.perfil] }, tablas) });

(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });

  console.log("\narbitro.html, administración");
  {
    const { ctx, page, errores } = await abrir(browser, "arbitro.html", datos(ADMIN, { arbitros_puedo_dar: ["todas"], mis_herramientas: ["todas"] }, { seminarios: SEMS }));
    await listo(page);
    igual("lo saluda y dice su rol", [await page.textContent("#saludo"), await page.textContent("#rol")], ["Hola, Oscar", "Administración"]);
    igual("tiene la vuelta a la Academia", await visible(page, "#ir-academia"), true);
    igual("ve todos los seminarios, también el borrador, y el enlace para administrarlos",
      [await hrefs(page, "#seminarios-lista a"), await visible(page, "#seminarios-admin")], [["seminario.html#s1", "seminario.html#s2"], true]);
    igual("Gestión trae lo de administración", await hrefs(page, "#gestion a"),
      ["mis-arbitros.html", "seminarios-admin.html", "licencias.html", "herramientas-arbitraje.html", "clases.html"]);
    igual("la barra de secciones lleva a cada sección que se ve", await hrefs(page, "#secciones-lista a"), ["#seminarios-caja", "#gestion-caja", "#seminario-caja", "#herramientas-caja"]);
    // La barra queda fija arriba al bajar.
    await page.evaluate(() => window.scrollTo(0, 1200));
    await page.waitForTimeout(400);
    igual("la barra de secciones queda a la vista al bajar", await page.evaluate(() => { const r = document.getElementById("secciones").getBoundingClientRect(); return r.top >= 0 && r.top < 120; }), true);
    igual("el desplazamiento es suave", await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), "smooth");
    await page.click('#secciones-lista a[href="#gestion-caja"]');
    await page.waitForFunction(() => { const a = document.querySelector('#secciones-lista a[href="#gestion-caja"]'); return a && a.getAttribute("aria-current") === "true"; }, null, { timeout: 5000 }).catch(() => {});
    igual("la píldora de la sección leída queda marcada", await page.getAttribute('#secciones-lista a[href="#gestion-caja"]', "aria-current"), "true");
    await page.waitForFunction(() => Array.from(document.querySelectorAll("#gestion li")).every((li) => getComputedStyle(li).opacity === "1"), null, { timeout: 4000 }).catch(() => {});
    igual("al llegar, todo lo de Gestión termina de aparecer (no queda transparente)", await page.$$eval("#gestion li", (l) => l.every((li) => getComputedStyle(li).opacity === "1")), true);
    igual("sin errores en la consola", errores, []);
    await ctx.close();
  }

  console.log("\narbitro.html, un organizador");
  {
    const { ctx, page, errores } = await abrir(browser, "arbitro.html", datos(ORG, { arbitros_puedo_dar: ["pareo"] }, { seminarios: [], seminario_inscritos: [] }));
    await listo(page);
    igual("dice que instruye", await page.textContent("#rol"), "Instructor");
    igual("Gestión sin lo que es solo de administración", await hrefs(page, "#gestion a"), ["mis-arbitros.html", "herramientas-arbitraje.html", "clases.html"]);
    igual("sin seminarios, la sección no sale", await visible(page, "#seminarios-caja"), false);
    igual("sin errores en la consola", errores, []);
    await ctx.close();
  }

  console.log("\narbitro.html, una cuenta de árbitro");
  {
    const { ctx, page, errores } = await abrir(browser, "arbitro.html",
      datos(ARB, { arbitros_puedo_dar: [], mi_acceso: { vigente: false, motivo: "arbitro" } }, { seminarios: [SEMS[0]], seminario_inscritos: [{ seminario_id: "s1", persona_id: "yo" }] }));
    await listo(page);
    igual("dice que es árbitro", await page.textContent("#rol"), "Árbitro");
    igual("ni Gestión ni la vuelta a la Academia", [await visible(page, "#gestion-caja"), await visible(page, "#ir-academia")], [false, false]);
    igual("su seminario y su herramienta", [await hrefs(page, "#seminarios-lista a"), await hrefs(page, "#lista > li > a:first-child")], [["seminario.html#s1"], ["pareo.html"]]);
    igual("sin errores en la consola", errores, []);
    await ctx.close();
  }

  console.log("\nCon «reducir movimiento»");
  {
    const { ctx, page } = await abrir(browser, "arbitro.html", datos(ADMIN, { arbitros_puedo_dar: ["todas"], mis_herramientas: ["todas"] }, { seminarios: SEMS }), { reducedMotion: "reduce" });
    await listo(page);
    igual("no se esconde nada ni se anima (todo opaco, sin pa-mueve, sin desplazamiento suave)",
      await page.evaluate(() => [Array.from(document.querySelectorAll(".pa-revelar")).every((e) => getComputedStyle(e).opacity === "1"),
        document.documentElement.classList.contains("pa-mueve"), getComputedStyle(document.documentElement).scrollBehavior]), [true, false, "auto"]);
    await ctx.close();
  }

  console.log("\nEl login lleva a cada uno a su panel");
  for (const [nombre, quien, puede, destino] of [
    ["administración", ADMIN, ["todas"], "/arbitro.html"],
    ["un organizador", ORG, ["pareo"], "/arbitro.html"],
    ["una cuenta de árbitro", ARB, [], "/arbitro.html"],
    ["un profesor sin licencias", ORG, [], "/clases.html"],
  ]) {
    const { ctx, page } = await abrir(browser, "login.html?next=clases.html", datos(quien, { arbitros_puedo_dar: puede }, {}));
    await page.waitForURL((u) => !/login/.test(u.pathname), { timeout: 15000 }).catch(() => {});
    igual(nombre + ": entra por «Academia» y llega a " + destino, new URL(page.url()).pathname.replace(/\.html$/, "") + ".html", destino);
    await ctx.close();
  }
  {
    const { ctx, page } = await abrir(browser, "login.html?next=desempates.html", datos(ADMIN, { arbitros_puedo_dar: ["todas"] }, {}));
    await page.waitForURL((u) => !/login/.test(u.pathname), { timeout: 15000 }).catch(() => {});
    igual("si venía de otra página, vuelve a esa", new URL(page.url()).pathname.replace(/\.html$/, "") + ".html", "/desempates.html");
    await ctx.close();
  }

  console.log("\nLa vuelta: de la Academia al panel de arbitraje");
  for (const [nombre, quien, puede, sale, modo] of [
    ["administración", ADMIN, ["todas"], true],
    ["un organizador", ORG, ["pareo"], true],
    ["un profesor sin licencias", ORG, [], false],
    ["administración mirando «como profesor»", ADMIN, ["todas"], false, "profesor"],
  ]) {
    const { ctx, page } = await abrir(browser, "clases.html", datos(quien, { arbitros_puedo_dar: puede }, {}));
    if (modo) {
      await page.evaluate((m) => localStorage.setItem("modo_vista_admin_v1", m), modo);
      await page.reload({ waitUntil: "domcontentloaded" });
    }
    await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
    await page.waitForFunction((s) => document.getElementById("ir-arbitraje").checkVisibility() === s, sale, { timeout: 5000 }).catch(() => {});
    igual(nombre + (sale ? ": tiene" : ": no tiene") + " «Ir a arbitraje»", await visible(page, "#ir-arbitraje"), sale);
    if (sale) {
      await page.click("#ir-arbitraje");
      await page.waitForURL((u) => /arbitro/.test(u.pathname), { timeout: 15000 }).catch(() => {});
      igual(nombre + ": y lo lleva a su panel de arbitraje", /^\/arbitro(\.html)?$/.test(new URL(page.url()).pathname), true);
    }
    await ctx.close();
  }

  await browser.close();
  console.log(fallos ? "\n✗ " + fallos + " comprobación(es) fallaron." : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
