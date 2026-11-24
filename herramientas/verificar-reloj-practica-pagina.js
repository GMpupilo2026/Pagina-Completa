/* El reloj de práctica fuera de la clase (reloj-practica.html,
 * js/reloj-practica.js): el mismo reloj de la clase en vivo
 * (js/clase-reloj.js, RelojPractica), para que los asesores practiquen solos.
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - la página monta el reloj de la clase (no una copia) y arranca con el
 *     ritmo de la Regional de los JDE, 10 min + 2 s;
 *   - el reloj se ve y responde: la palanca lo pone en marcha;
 *   - sin sesión, manda a iniciar sesión y vuelve a la misma página;
 *   - cabe en el ancho de un celular sin moverse de lado.
 * La ficha que lleva hasta acá (clases.html, panel de taller) la prueba
 * verificar-panel-taller.js.
 *
 * Ver «El reloj de práctica, fuera de la clase» en docs/decisiones/clase-en-vivo.md.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-reloj-practica-pagina.js
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");

let fallos = 0;
const cierto = (n, ok, detalle) => { console.log((ok ? "  ✓ " : "  ✗ ") + n + (ok || !detalle ? "" : "\n      " + detalle)); if (!ok) fallos++; };
function igual(n, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  cierto(n, a === b, "esperaba: " + b + "\n      salió:    " + a);
}

// Un cliente de Supabase de mentira: con o sin sesión; lo demás contesta vacío.
function clienteFalso(conSesion) {
  return `
(function () {
  const vacio = () => { const q = new Proxy(function () {}, { get: (t, k) => (k === "then" ? (res) => res({ data: [], error: null, count: 0 }) : () => q), apply: () => q }); return q; };
  const sesion = ${conSesion ? '{ user: { id: "u-asesora", email: "asesora@ejemplo.com" }, access_token: "x", expires_at: Math.floor(Date.now() / 1000) + 3600 }' : "null"};
  window.sb = {
    auth: {
      getSession: () => Promise.resolve({ data: { session: sesion }, error: null }),
      getUser: () => Promise.resolve({ data: { user: sesion && sesion.user }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: () => Promise.resolve({}),
    },
    from: () => vacio(),
    rpc: () => Promise.resolve({ data: null, error: null }),
    channel: () => ({ on() { return this; }, subscribe() { return this; }, send() { return Promise.resolve(); }, track() { return Promise.resolve(); }, unsubscribe() { return Promise.resolve(); } }),
    removeChannel: () => Promise.resolve(),
  };
  window.SesionCursos = { guardar() {}, renovar: () => Promise.resolve(sesion), recuperarCodigo: () => "" };
})();`;
}

async function abrir(browser, conSesion, viewport) {
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: viewport || { width: 1200, height: 900 } });
  await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: clienteFalso(conSesion) }));
  await ctx.route("**/login.html*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>login</title>" }));
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.goto(BASE + "/reloj-practica.html", { waitUntil: "domcontentloaded" });
  return { page, ctx, errores };
}

function sinNavegador() {
  console.log("\n=== Una sola copia del reloj ===");
  const html = fs.readFileSync(path.join(RAIZ, "reloj-practica.html"), "utf8");
  const a = html.indexOf('<script src="js/clase-reloj.js"'), b = html.indexOf('<script src="js/reloj-practica.js"');
  cierto("la página carga js/clase-reloj.js (el reloj de la clase) antes de js/reloj-practica.js", a > 0 && b > a);
  const js = fs.readFileSync(path.join(RAIZ, "js", "reloj-practica.js"), "utf8");
  cierto("y monta RelojPractica, sin un reloj propio", /RelojPractica\.montar\(/.test(js) && !/attachShadow/.test(js));
  cierto("la página está en la cabecera de la Academia y en las migas", /"reloj-practica\.html": \("Reloj de práctica", "clases\.html"\)/.test(fs.readFileSync(path.join(__dirname, "academia-cabecera.py"), "utf8")));
}

async function conNavegador() {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    console.log("\n=== Con sesión: el reloj, listo para practicar ===");
    const { page, ctx, errores } = await abrir(browser, true);
    await page.waitForFunction(() => { const h = document.getElementById("reloj-host"); return h && h.shadowRoot && h.shadowRoot.querySelector('[data-r="lcd"]'); });
    const est = await page.evaluate(() => {
      const r = document.getElementById("reloj-host").shadowRoot;
      const t = (k) => r.querySelector('[data-r="' + k + '"]').textContent.replace(/\s+/g, " ");
      return { app: document.getElementById("app").checkVisibility(), lcd: r.querySelector('[data-r="lcd"]').checkVisibility(), lectura: t("lectura"), formula: t("formula") };
    });
    cierto("se ve el reloj", est.app && est.lcd, JSON.stringify(est));
    // Los números se dibujan en 7 segmentos: el control se lee en la pantalla
    // escrita (modo e incremento) y en la fórmula de 60 jugadas (10 + 60 × 2 s = 12 min).
    cierto("arranca con 10 + 2, el ritmo de la Regional", /Incremento Fischer \+2s/.test(est.lectura) && est.formula.includes("10 min + 60 × 2 s = 12 min"), JSON.stringify(est));
    // Las negras presionan su lado (la derecha): arranca el reloj de las blancas.
    await page.evaluate(() => document.getElementById("reloj-host").shadowRoot.querySelector('[data-r="der"]').click());
    await page.waitForTimeout(300);
    const palanca = await page.evaluate(() => document.getElementById("reloj-host").shadowRoot.querySelector('[data-r="palanca"]').className);
    cierto("la palanca lo pone en marcha (corre el reloj de las blancas)", /\bi\b/.test(palanca.replace("palanca", "")), palanca);
    cierto("sin errores en la página", !errores.length, errores.join(" | "));
    await ctx.close();

    console.log("\n=== En el celular ===");
    const cel = await abrir(browser, true, { width: 375, height: 812 });
    await cel.page.waitForFunction(() => { const h = document.getElementById("reloj-host"); return h && h.shadowRoot && h.shadowRoot.querySelector('[data-r="lcd"]'); });
    igual("no se corre de lado", await cel.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
    await cel.ctx.close();

    console.log("\n=== Sin sesión ===");
    const sin = await abrir(browser, false);
    await sin.page.waitForURL(/login\.html/, { timeout: 8000 }).catch(() => {});
    igual("manda a iniciar sesión y vuelve al reloj", decodeURIComponent(new URL(sin.page.url()).searchParams.get("next") || ""), "reloj-practica.html");
    await sin.ctx.close();
  } finally {
    await browser.close();
  }
}

(async () => {
  sinNavegador();
  await conNavegador();
  console.log(fallos ? "\n✗ " + fallos + " fallas" : "\n✓ Todo bien");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
