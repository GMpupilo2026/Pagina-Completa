/* El diagnóstico del curso de los asesores (diagnostico-asesores.html,
 * js/diagnostico-asesores.js): cinco preguntas básicas de cada una de las seis
 * clases de Formación Ajedrez, en «Para practicar» junto al reloj.
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - el banco: seis clases de cinco preguntas, cada una con cuatro opciones
 *     distintas, la buena una sola vez y su porqué;
 *   - la buena cae PAREJA entre A, B, C y D (si no, se aprende «es la C»);
 *   - la corrección: todo bien da 30 de 30; lo que no contestó cuenta mal;
 *   - en la página: las 30 preguntas con sus cuatro opciones, la cuenta de
 *     contestadas, el aviso si faltan (de la página, no del navegador), el
 *     resultado por clase escrito y, en cada pregunta, la buena con su porqué;
 *     el último resultado queda al volver, «Hacerlo de nuevo» empieza de cero;
 *   - sin sesión manda a iniciar sesión y vuelve; cabe en el celular.
 * La tarjeta que lleva hasta acá (clases.html, panel de taller) la prueba
 * verificar-panel-taller.js.
 *
 * Ver «El diagnóstico del curso, junto al reloj» en docs/decisiones/clase-en-vivo.md.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-diagnostico-asesores.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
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

// La parte pura, sin navegador: el archivo entero en un contexto con un window y sin página.
function cargarPura() {
  const ctx = { window: {}, document: { getElementById: () => null } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(RAIZ, "js", "diagnostico-asesores.js"), "utf8"), ctx);
  return ctx.window.DiagnosticoAsesores;
}

function sinNavegador() {
  const D = cargarPura();
  console.log("\n=== El banco: cinco preguntas de cada clase ===");
  igual("seis clases, de la 1 a la 6", D.CLASES.map((c) => c.n), [1, 2, 3, 4, 5, 6]);
  igual("cinco preguntas en cada una", D.CLASES.map((c) => c.preguntas.length), [5, 5, 5, 5, 5, 5]);
  const todas = D.CLASES.flatMap((c) => c.preguntas);
  cierto("cada una: pregunta, la buena, tres que tientan (distintas entre sí y de la buena) y su porqué",
    todas.every((q) => q.texto && q.texto.endsWith("?") && q.buena && q.otras.length === 3 && new Set([q.buena, ...q.otras]).size === 4 && q.porque && q.porque.length > 20),
    todas.filter((q) => !(q.texto && q.otras.length === 3 && new Set([q.buena, ...q.otras]).size === 4 && q.porque)).map((q) => q.texto).join(" | "));
  cierto("ninguna pregunta repetida", new Set(todas.map((q) => q.texto)).size === todas.length);
  cierto("nada de «todas las anteriores» ni «ninguna de las anteriores»", !todas.some((q) => [q.buena, ...q.otras].some((t) => /anteriores/i.test(t))));

  console.log("\n=== La buena, pareja entre A, B, C y D ===");
  const armadas = D.armar();
  const lugares = armadas.flatMap((c) => c.preguntas.map((q) => q.buena));
  const cuenta = [0, 1, 2, 3].map((k) => lugares.filter((x) => x === k).length);
  cierto("cada letra es la buena 7 u 8 veces de 30", cuenta.every((n) => n === 7 || n === 8), JSON.stringify(cuenta));
  cierto("nunca la misma letra tres veces seguidas", lugares.every((x, i) => i < 2 || !(x === lugares[i - 1] && x === lugares[i - 2])), lugares.join(""));
  cierto("la buena está donde dice, y las opciones son las cuatro del banco",
    armadas.every((c, ci) => c.preguntas.every((q, k) => {
      const b = D.CLASES[ci].preguntas[k];
      return q.opciones[q.buena] === b.buena && q.opciones.length === 4 && q.opciones.slice().sort().join("|") === [b.buena, ...b.otras].sort().join("|");
    })));
  igual("armarlo dos veces da lo mismo", JSON.stringify(D.armar()), JSON.stringify(armadas));
  cierto("cada pregunta con su id, sin repetir", new Set(armadas.flatMap((c) => c.preguntas.map((q) => q.id))).size === 30);

  console.log("\n=== La corrección ===");
  const bien = {};
  armadas.forEach((c) => c.preguntas.forEach((q) => { bien[q.id] = q.buena; }));
  const r = D.corregir(armadas, bien);
  igual("todo bien: 30 de 30, cinco de cada clase", [r.aciertos, r.total, r.contestadas, r.porClase.map((c) => c.aciertos)], [30, 30, 30, [5, 5, 5, 5, 5, 5]]);
  const algo = Object.assign({}, bien);
  delete algo.c1p1; algo.c2p1 = (bien.c2p1 + 1) % 4;
  const r2 = D.corregir(armadas, algo);
  igual("una sin contestar y una mala cuentan como no acertadas", [r2.aciertos, r2.contestadas, r2.porClase.map((c) => c.aciertos)], [28, 29, [4, 4, 5, 5, 5, 5]]);
  igual("la nota de cada clase va escrita", [5, 4, 3, 2, 0].map((a) => D.notaDeClase({ aciertos: a, total: 5 })),
    ["Dominada", "Bien", "Para repasar", "Para estudiar de nuevo", "Para estudiar de nuevo"]);

  console.log("\n=== La página ===");
  const html = fs.readFileSync(path.join(RAIZ, "diagnostico-asesores.html"), "utf8");
  cierto("carga js/diagnostico-asesores.js, sin código escrito adentro", html.includes('<script src="js/diagnostico-asesores.js"></script>'));
  cierto("está en la cabecera de la Academia y en las migas, colgando de clases.html",
    /"diagnostico-asesores\.html": \("Diagnóstico del curso", "clases\.html"\)/.test(fs.readFileSync(path.join(__dirname, "academia-cabecera.py"), "utf8")));
  cierto("la tarjeta está en «Para practicar», junto al reloj", (() => {
    const c = fs.readFileSync(path.join(RAIZ, "clases.html"), "utf8");
    const s = c.slice(c.indexOf('id="practicas-taller"'));
    const a = s.indexOf('href="reloj-practica.html"'), b = s.indexOf('href="diagnostico-asesores.html"');
    return a > 0 && b > a && b < s.indexOf("</section>");
  })());
  const js = fs.readFileSync(path.join(RAIZ, "js", "diagnostico-asesores.js"), "utf8");
  cierto("ni alert, ni confirm, ni innerHTML", !/\b(alert|confirm|prompt)\(|innerHTML/.test(js.replace(/Avisos\.confirmar\(/g, "")));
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

async function abrir(ctx) {
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.goto(BASE + "/diagnostico-asesores.html", { waitUntil: "domcontentloaded" });
  return { page, errores };
}

async function contexto(browser, conSesion, viewport) {
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: viewport || { width: 1200, height: 900 } });
  await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: clienteFalso(conSesion) }));
  await ctx.route("**/login.html*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>login</title>" }));
  return ctx;
}

const listo = (page) => page.waitForFunction(() => document.querySelectorAll("#diagnostico-host fieldset").length > 0);
const seVe = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!(e && e.checkVisibility()); }, sel);

async function conNavegador() {
  const D = cargarPura();
  const armadas = D.armar();
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    console.log("\n=== Con sesión: las 30 preguntas ===");
    const ctx = await contexto(browser, true);
    const { page, errores } = await abrir(ctx);
    await listo(page);
    const forma = await page.evaluate(() => ({
      app: document.getElementById("app").checkVisibility(),
      clases: [...document.querySelectorAll("#diagnostico-host section h2")].map((h) => h.textContent),
      preguntas: [...document.querySelectorAll("#diagnostico-host fieldset")].map((f) => [f.querySelector("legend").textContent.length > 10, f.querySelectorAll('input[type="radio"]').length]),
      cuenta: document.getElementById("diagnostico-cuenta").textContent,
    }));
    cierto("se ve la página", forma.app);
    igual("una sección por clase, con su título", forma.clases, armadas.map((c) => c.titulo));
    igual("30 preguntas, cada una con su enunciado y cuatro opciones", forma.preguntas, Array(30).fill([true, 4]));
    igual("la cuenta arranca en cero", forma.cuenta, "Llevas 0 de 30 contestadas.");
    igual("el resultado no se ve todavía", await seVe(page, "#diagnostico-resultado"), false);

    // Con el teclado: Tab hasta la primera opción y Espacio la elige.
    await page.focus('input[name="c1p1"]');
    await page.keyboard.press("Space");
    igual("se contesta con el teclado, y la cuenta sube", [await page.isChecked('input[name="c1p1"][value="0"]'), await page.textContent("#diagnostico-cuenta")], [true, "Llevas 1 de 30 contestadas."]);

    console.log("\n=== Si faltan preguntas, la página avisa ===");
    await page.click("#diagnostico-ver");
    const seguir = page.getByRole("button", { name: "Seguir contestando" });
    await seguir.waitFor({ timeout: 4000 });
    cierto("el aviso dice cuántas faltan", await page.getByText("Te faltan 29 preguntas por contestar", { exact: false }).isVisible());
    await seguir.click();
    await page.waitForTimeout(200);
    igual("«Seguir contestando» no muestra el resultado", await seVe(page, "#diagnostico-resultado"), false);

    console.log("\n=== Contesta todo: dos mal, una sin contestar ===");
    // Todas bien, menos la 2.1 (mal) y la 4.3 (mal); la 6.5 queda sin contestar.
    const elegir = {};
    armadas.forEach((c) => c.preguntas.forEach((q) => { elegir[q.id] = q.buena; }));
    elegir.c2p1 = (elegir.c2p1 + 1) % 4;
    elegir.c4p3 = (elegir.c4p3 + 2) % 4;
    delete elegir.c6p5;
    for (const [id, v] of Object.entries(elegir)) await page.check('input[name="' + id + '"][value="' + v + '"]');
    igual("la cuenta dice 29", await page.textContent("#diagnostico-cuenta"), "Llevas 29 de 30 contestadas.");
    await page.click("#diagnostico-ver");
    await page.getByRole("button", { name: "Ver el resultado igual" }).click();
    await page.waitForFunction(() => document.getElementById("diagnostico-resultado").checkVisibility());
    const res = await page.evaluate(() => ({
      titulo: document.querySelector("#diagnostico-resultado h2").textContent,
      foco: document.activeElement && document.activeElement.id,
      filas: [...document.querySelectorAll("#diagnostico-resultado tr")].map((tr) => [...tr.children].map((c) => c.textContent)),
      fb: Object.fromEntries(["c1p1", "c2p1", "c6p5"].map((id) => [id, document.querySelector("#q-" + id + " .diagnostico-fb").innerText])),
      bloqueadas: [...document.querySelectorAll("#diagnostico-host input")].every((i) => i.disabled),
      otra: document.getElementById("diagnostico-otra").checkVisibility(),
      ver: document.getElementById("diagnostico-ver").checkVisibility(),
    }));
    igual("27 de 30", res.titulo, "Tu resultado: 27 de 30");
    igual("el foco va al resultado", res.foco, "diagnostico-resultado-titulo");
    igual("por clase, con la nota escrita", res.filas, armadas.map((c) => {
      const a = { 2: 4, 4: 4, 6: 4 }[c.n] || 5;
      return [c.titulo, a + " de 5", a === 5 ? "Dominada" : "Bien"];
    }));
    const q21 = armadas[1].preguntas[0], q65 = armadas[5].preguntas[4];
    cierto("la buena dice «✓ Correcta.» y su porqué", res.fb.c1p1.startsWith("✓ Correcta.") && res.fb.c1p1.includes(armadas[0].preguntas[0].porque), res.fb.c1p1);
    cierto("la mala dice cuál eligió, cuál era y por qué", res.fb.c2p1.startsWith("✗ Elegiste la " + "ABCD"[elegir.c2p1] + ". Era la " + "ABCD"[q21.buena] + ": " + q21.opciones[q21.buena]) && res.fb.c2p1.includes(q21.porque), res.fb.c2p1);
    cierto("la que no contestó lo dice", res.fb.c6p5.startsWith("— No la contestaste. Era la " + "ABCD"[q65.buena]), res.fb.c6p5);
    cierto("ya no se puede cambiar una respuesta", res.bloqueadas);
    igual("en lugar de «Ver mi resultado», «Hacerlo de nuevo»", [res.ver, res.otra], [false, true]);
    cierto("sin errores en la página", !errores.length, errores.join(" | "));

    console.log("\n=== Al volver, el último resultado; «Hacerlo de nuevo» empieza de cero ===");
    await page.reload({ waitUntil: "domcontentloaded" });
    await listo(page);
    const ultimo = await page.evaluate(() => { const p = document.getElementById("diagnostico-ultimo"); return [p.checkVisibility(), p.textContent]; });
    cierto("dice cuándo fue y cuántas acertó", ultimo[0] && /^La última vez que lo hiciste \(\d{1,2} de [a-z]+ de \d{4}\) acertaste 27 de 30\.$/.test(ultimo[1]), JSON.stringify(ultimo));
    igual("y las preguntas, sin contestar", await page.evaluate(() => document.querySelectorAll("#diagnostico-host input:checked").length), 0);
    await page.check('input[name="c3p2"][value="1"]');
    await page.click("#diagnostico-ver");
    await page.getByRole("button", { name: "Ver el resultado igual" }).click();
    await page.waitForFunction(() => document.getElementById("diagnostico-resultado").checkVisibility());
    await page.click("#diagnostico-otra");
    igual("«Hacerlo de nuevo»: sin resultado, sin respuestas y se puede contestar",
      [await seVe(page, "#diagnostico-resultado"), await page.evaluate(() => [document.querySelectorAll("#diagnostico-host input:checked").length, document.querySelectorAll("#diagnostico-host input:disabled").length]), await seVe(page, "#diagnostico-ver")],
      [false, [0, 0], true]);
    await ctx.close();

    console.log("\n=== En el celular ===");
    const cctx = await contexto(browser, true, { width: 375, height: 812 });
    const cel = await abrir(cctx);
    await listo(cel.page);
    igual("no se corre de lado", await cel.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
    await cctx.close();

    console.log("\n=== Sin sesión ===");
    const sctx = await contexto(browser, false);
    const sin = await abrir(sctx);
    await sin.page.waitForURL(/login\.html/, { timeout: 8000 }).catch(() => {});
    igual("manda a iniciar sesión y vuelve al diagnóstico", decodeURIComponent(new URL(sin.page.url()).searchParams.get("next") || ""), "diagnostico-asesores.html");
    await sctx.close();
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
