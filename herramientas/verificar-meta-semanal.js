/* Comprueba el tiempo mínimo por semana (js/meta-semanal.js): que el profesor
   le ponga y le quite la meta a sus alumnos desde tareas.html y vea quién va
   al día, y que el alumno vea cuánto lleva y cuánto le falta en tareas.html y
   en su panel (clases.html).

   Todo lo que se rompe acá se rompe CALLADO:
   - una semana contada en la hora de la computadora y no en la de Costa Rica
     le dice el domingo en la noche «quedan 7 días» (ya es lunes en UTC);
   - con dos profes, sumar o mostrar la meta más baja le dice «¡Cumpliste!» a
     quien todavía no llegó a la que le pidió el otro;
   - una tarjeta que se pinta sin meta («0 de 0, cumpliste») es ruido en cada
     visita, y una que no se pinta con meta deja al alumno sin saber nada;
   - mandar a fijar_meta_semanal() otra cosa que lo marcado le cambia la meta
     a quien no se eligió.

   Lo que NO se comprueba acá: que la base cuente bien y que nadie se ponga ni
   lea una meta ajena. Eso se comprobó impersonando roles en SQL contra el
   proyecto de verdad (ver «El tiempo mínimo por semana» en
   docs/decisiones/seguimiento-del-alumno.md). Acá se comprueba la PÁGINA, y
   que la migración (supabase/migraciones/20261202225502_tiempo_minimo_por_semana.sql)
   tenga las dos funciones con los nombres que llama el JS.

   Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
         node herramientas/verificar-meta-semanal.js                          */
const { chromium } = require("./lib/playwright-con-sesion");
const { clienteFalso: clientePanel } = require("./lib/doble-panel");
const fs = require("fs");
const path = require("path");

const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");
const MIGRACION = "supabase/migraciones/20261202225502_tiempo_minimo_por_semana.sql";

const PROFE = { id: "u-profe", role: "profesor", is_admin: false, es_coordinador: false, full_name: "Karina Rojas", email: "karina@x.cr" };
const ANA = { id: "u-ana", role: "alumno", is_admin: false, es_coordinador: false, full_name: "Ana Rojas", email: "ana@x.cr", grupo: "7B" };
const BETO = { id: "u-beto", role: "alumno", is_admin: false, es_coordinador: false, full_name: "Beto Solano", email: "beto@x.cr", grupo: "7B" };

/* Lo que devolvería metas_semanales_con_avance(): Ana tiene la meta de dos
   profes (120 de Karina y 90 de otro) y lleva 100, así que cumplió la de 90
   pero NO la de 120; Beto ya cumplió la suya. */
const FILAS = [
  { alumno_id: "u-ana", alumno_nombre: "Ana Rojas", profesor_id: "u-profe", profesor_nombre: "Karina Rojas",
    minutos_meta: 120, semana_desde: "2026-11-30", minutos_semana: 100, minutos_semana_pasada: 38, actualizada_at: "2026-11-28T15:00:00Z" },
  { alumno_id: "u-ana", alumno_nombre: "Ana Rojas", profesor_id: "u-otro", profesor_nombre: "Luis Mora",
    minutos_meta: 90, semana_desde: "2026-11-30", minutos_semana: 100, minutos_semana_pasada: 38, actualizada_at: "2026-11-28T15:00:00Z" },
  { alumno_id: "u-beto", alumno_nombre: "Beto Solano", profesor_id: "u-profe", profesor_nombre: "Karina Rojas",
    minutos_meta: 60, semana_desde: "2026-11-30", minutos_semana: 75, minutos_semana_pasada: 61, actualizada_at: "2026-11-28T15:00:00Z" },
];

let fallos = 0;
const ok = (cond, msg) => { if (cond) console.log("  ✓ " + msg); else { console.log("  ✗ " + msg); fallos++; } };

/* Un Supabase de mentira para tareas.html: perfiles, las tareas vacías y las
   dos funciones de la meta. Anota cada RPC en window.__llamadas. */
function clienteTareas(perfiles, yo, filas) {
  return `
window.__llamadas = [];
(function () {
  const PERFILES = ${JSON.stringify(perfiles)};
  let FILAS = ${JSON.stringify(filas)};
  const YO = ${JSON.stringify(yo)};
  function tabla(nombre) {
    let datos = (nombre === "profiles" ? PERFILES : []).slice();
    let unica = false;
    const b = {
      select() { return b; },
      eq(col, val) { datos = datos.filter((r) => String(r[col]) === String(val)); return b; },
      gt() { return b; }, gte() { return b; }, lt() { return b; }, in() { return b; }, is() { return b; },
      order() { return b; }, limit() { return b; },
      range(d, h) { datos = datos.slice(d, h + 1); return b; },
      single() { unica = true; return b; }, maybeSingle() { unica = true; return b; },
      then(res) { res({ data: unica ? (datos[0] || null) : datos, error: null }); },
    };
    return b;
  }
  window.sb = {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: YO } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: () => Promise.resolve({ error: null }),
    },
    from: (n) => tabla(n),
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: () => {},
    rpc(nombre, args) {
      window.__llamadas.push({ rpc: nombre, args: args || null });
      if (nombre === "metas_semanales_con_avance") {
        // Filtra de verdad, como la base con p_alumno.
        const d = FILAS.filter((f) => !(args && args.p_alumno) || f.alumno_id === args.p_alumno);
        return Promise.resolve({ data: d, error: null });
      }
      if (nombre === "fijar_meta_semanal") {
        const ids = args.p_alumnos || [];
        if (args.p_minutos == null) FILAS = FILAS.filter((f) => !(f.profesor_id === YO && ids.includes(f.alumno_id)));
        else ids.forEach((id) => {
          const f = FILAS.find((x) => x.alumno_id === id && x.profesor_id === YO);
          if (f) f.minutos_meta = args.p_minutos;
          else FILAS.push({ alumno_id: id, alumno_nombre: (PERFILES.find((p) => p.id === id) || {}).full_name, profesor_id: YO,
            profesor_nombre: "Karina Rojas", minutos_meta: args.p_minutos, semana_desde: "2026-11-30", minutos_semana: 0, minutos_semana_pasada: 0 });
        });
        return Promise.resolve({ data: ids.length, error: null });
      }
      return Promise.resolve({ data: [], error: null });
    },
  };
})();`;
}

async function abrirTareas(navegador, perfiles, yo, filas) {
  const ctx = await navegador.newContext({ serviceWorkers: "block" });
  await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.addInitScript(clienteTareas(perfiles, yo, filas));
  await page.goto(BASE + "/tareas.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 15000 });
  return { page, ctx, errores };
}

const visible = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);

async function main() {
  console.log("=== La migración y el JS hablan de lo mismo ===");
  {
    const sql = fs.readFileSync(path.join(RAIZ, MIGRACION), "utf8");
    const js = fs.readFileSync(path.join(RAIZ, "js/meta-semanal.js"), "utf8");
    ["metas_semanales_con_avance", "fijar_meta_semanal"].forEach((f) => {
      ok(sql.includes("function public." + f) && js.includes(`"${f}"`), `${f}() está en la migración y la llama js/meta-semanal.js`);
    });
    ok(/America\/Costa_Rica/.test(sql), "la semana se corta en hora de Costa Rica en la base");
    ok(/minutos_minimos_por_ejercicio/.test(sql), "aplica el mínimo por ejercicio de CENFO, como las demás cuentas de tiempo");
    ok(/revoke all on table public\.metas_tiempo_semanal from public, anon, authenticated/.test(sql)
       && !/grant (insert|update|delete)[^;]*metas_tiempo_semanal/i.test(sql), "la tabla no se escribe desde afuera, solo con la función");
    const tareasHtml = fs.readFileSync(path.join(RAIZ, "tareas.html"), "utf8");
    const clasesHtml = fs.readFileSync(path.join(RAIZ, "clases.html"), "utf8");
    const antes = (html, a, b) => html.indexOf(`src="${a}"`) > 0 && html.indexOf(`src="${a}"`) < html.indexOf(`src="${b}"`);
    ok(antes(tareasHtml, "js/meta-semanal.js", "js/tareas.js"), "tareas.html carga js/meta-semanal.js antes de js/tareas.js");
    ok(antes(clasesHtml, "js/meta-semanal.js", "js/clases.js"), "clases.html carga js/meta-semanal.js antes de js/clases.js");
  }

  const navegador = await chromium.launch();

  console.log("\n=== Las cuentas de la tarjeta (MetaSemanal) ===");
  {
    const ctx = await navegador.newContext({ serviceWorkers: "block" });
    const page = await ctx.newPage();
    await page.setContent("<!doctype html><html><body></body></html>");
    await page.addScriptTag({ path: path.join(RAIZ, "js/meta-semanal.js") });
    const r = await page.evaluate(() => {
      const M = window.MetaSemanal;
      return {
        lunes: M.diasQueQuedan(new Date("2026-11-30T12:00:00-06:00")),
        jueves: M.diasQueQuedan(new Date("2026-12-03T08:00:00-06:00")),
        // Domingo 23:30 en Costa Rica: en UTC ya es lunes.
        domingoNoche: M.diasQueQuedan(new Date("2026-12-06T23:30:00-06:00")),
        min: [M.minutos(45), M.minutos(60), M.minutos(135)],
        fraseJueves: M.frase({ meta: 120, hechos: 40, faltan: 80, cumplida: false }, new Date("2026-12-03T08:00:00-06:00")),
        fraseDomingo: M.frase({ meta: 120, hechos: 40, faltan: 80, cumplida: false }, new Date("2026-12-06T20:00:00-06:00")),
        fraseLista: M.frase({ meta: 60, hechos: 75, faltan: 0, cumplida: true }),
        sinMeta: M.resumen([], "u-nadie"),
      };
    }).catch((e) => ({ error: String(e) }));
    ok(!r.error, "js/meta-semanal.js carga sin errores" + (r.error ? ": " + r.error : ""));
    ok(r.lunes === 7 && r.jueves === 4, `quedan 7 días el lunes y 4 el jueves (salió ${r.lunes} y ${r.jueves})`);
    ok(r.domingoNoche === 1, `el domingo a las 11:30 p. m. de Costa Rica queda 1 día, no 7 (salió ${r.domingoNoche})`);
    ok(JSON.stringify(r.min) === JSON.stringify(["45 min", "1 h", "2 h 15 min"]), "los minutos se escriben «45 min», «1 h», «2 h 15 min»");
    ok(r.fraseJueves === "Llevas 40 min de 2 h esta semana. Te faltan 1 h 20 min y quedan 4 días: unos 20 min por día.",
      "el jueves dice cuánto falta y cuánto por día: " + r.fraseJueves);
    ok(/hoy es el último día/.test(r.fraseDomingo), "el domingo dice que es el último día");
    ok(/^¡Cumpliste/.test(r.fraseLista), "con la meta cumplida lo dice");
    ok(r.sinMeta === null, "sin meta no hay resumen (no se pinta una tarjeta vacía)");
    await ctx.close();
  }

  // Ana con la meta de dos profes.
  {
    const ctx = await navegador.newContext({ serviceWorkers: "block" });
    const page = await ctx.newPage();
    await page.setContent("<!doctype html><html><body></body></html>");
    await page.addScriptTag({ path: path.join(RAIZ, "js/meta-semanal.js") });
    const r = await page.evaluate((f) => window.MetaSemanal.resumen(f, "u-ana"), FILAS);
    ok(r && r.meta === 120 && !r.cumplida && r.faltan === 20,
      `con dos profes manda la meta más alta: Ana lleva 100 de 120, faltan 20 (salió ${r && r.meta}, faltan ${r && r.faltan})`);
    ok(r && r.profesores.length === 2, "y sabe que son dos profes");
    await ctx.close();
  }

  console.log("\n=== El profesor, en tareas.html ===");
  {
    const { page, ctx, errores } = await abrirTareas(navegador, [PROFE, ANA, BETO], PROFE.id, FILAS);
    await page.waitForSelector("#meta-tabla-cuerpo tr", { timeout: 10000 }).catch(() => {});
    ok(await visible(page, "#meta-semanal-profesor"), "se ve la sección «Tiempo mínimo por semana»");
    const casillas = await page.$$eval(".meta-alumno-check", (e) => e.map((c) => c.value));
    ok(casillas.length === 2, `se pueden marcar sus 2 alumnos (salieron ${casillas.length})`);
    const filas = await page.$$eval("#meta-tabla-cuerpo tr", (trs) => trs.map((tr) => tr.textContent.replace(/\s+/g, " ").trim()));
    ok(filas.length === 3, `la tabla trae las 3 metas (salieron ${filas.length})`);
    ok(filas.some((t) => /Ana Rojas/.test(t) && /faltan 20 min/.test(t) && /No cumplió/.test(t) && /Tú/.test(t)),
      "Ana: lleva 100 de 120, «faltan 20 min», la semana pasada «No cumplió», y dice que la meta es suya");
    ok(filas.some((t) => /Luis Mora/.test(t)), "la meta del colega se ve y dice de quién es");
    ok(filas.some((t) => /Beto Solano/.test(t) && /✔ Cumplida/.test(t) && /✔ Cumplió/.test(t)), "Beto: cumplida esta semana y la pasada, escrito");
    ok(await visible(page, "#meta-col-quien"), "con metas de otro profe se ve la columna «Puesta por»");
    const resumen = await page.textContent("#meta-resumen");
    ok(/ya cumplieron 1 de 2/.test(resumen) && /pasada cumplieron 1 de 2/.test(resumen), "el resumen cuenta alumnos, no metas: " + resumen);

    // Un valor fuera de rango no sale.
    await page.check(`.meta-alumno-check[value="u-beto"]`);
    await page.fill("#meta-minutos", "2");
    await page.click("#form-meta-semanal button[type=submit]");
    let llamadas = await page.evaluate(() => window.__llamadas.filter((l) => l.rpc === "fijar_meta_semanal"));
    ok(llamadas.length === 0 && /de 5 a 3000/.test(await page.textContent("#meta-estado")), "2 minutos no se manda y dice el rango");

    // Ponerle 90 a Beto: se manda exactamente lo marcado.
    await page.fill("#meta-minutos", "90");
    await page.click("#form-meta-semanal button[type=submit]");
    await page.waitForFunction(() => /Listo/.test(document.getElementById("meta-estado").textContent), null, { timeout: 5000 }).catch(() => {});
    llamadas = await page.evaluate(() => window.__llamadas.filter((l) => l.rpc === "fijar_meta_semanal"));
    ok(llamadas.length === 1 && JSON.stringify(llamadas[0].args) === JSON.stringify({ p_alumnos: ["u-beto"], p_minutos: 90 }),
      "manda fijar_meta_semanal con solo Beto y 90: " + JSON.stringify(llamadas[0] && llamadas[0].args));
    ok(/Beto Solano.*1 h 30 min/.test((await page.$$eval("#meta-tabla-cuerpo tr", (t) => t.map((x) => x.textContent.replace(/\s+/g, " ")))).join("|")),
      "la tabla se repinta con la meta nueva");
    ok(await page.$$eval(".meta-alumno-check:checked", (e) => e.length) === 0, "y desmarca a los alumnos");

    // Quitar: pide confirmar con un botón que dice lo que hace.
    await page.check(`.meta-alumno-check[value="u-beto"]`);
    await page.click("#meta-quitar");
    const boton = page.getByRole("button", { name: "Quitar la meta", exact: true });
    await boton.waitFor({ timeout: 5000 }).catch(() => {});
    ok(await boton.isVisible().catch(() => false), "quitar pide confirmar con el botón «Quitar la meta»");
    await boton.click().catch(() => {});
    await page.waitForFunction(() => window.__llamadas.filter((l) => l.rpc === "fijar_meta_semanal").length === 2, null, { timeout: 5000 }).catch(() => {});
    llamadas = await page.evaluate(() => window.__llamadas.filter((l) => l.rpc === "fijar_meta_semanal"));
    ok(llamadas.length === 2 && JSON.stringify(llamadas[1].args) === JSON.stringify({ p_alumnos: ["u-beto"], p_minutos: null }),
      "quitar manda p_minutos null con solo Beto");
    ok(errores.length === 0, "sin errores de JavaScript" + (errores.length ? ": " + errores.join(" | ") : ""));
    await ctx.close();
  }

  console.log("\n=== El alumno, en tareas.html ===");
  {
    const { page, ctx } = await abrirTareas(navegador, [PROFE, ANA], ANA.id, FILAS);
    await page.waitForSelector("#meta-semanal-alumno section", { timeout: 10000 }).catch(() => {});
    ok(await visible(page, "#meta-semanal-alumno"), "Ana ve su tarjeta de tiempo arriba de sus tareas");
    const texto = (await page.textContent("#meta-semanal-alumno")).replace(/\s+/g, " ");
    ok(/Llevas 1 h 40 min de 2 h esta semana\. Te faltan 20 min/.test(texto), "dice cuánto lleva y cuánto le falta: " + texto.slice(0, 120));
    ok(/Meta de tus profes/.test(texto), "con dos profes no nombra a uno solo");
    ok(!(await visible(page, "#meta-semanal-profesor")), "el alumno no ve la sección del profesor");
    const barra = await page.getAttribute("#meta-semanal-alumno [role=progressbar]", "aria-valuetext");
    ok(barra === "1 h 40 min de 2 h", "la barra dice su valor en palabras: " + barra);
    await ctx.close();

    const b = await abrirTareas(navegador, [PROFE, ANA], ANA.id, []);
    await b.page.waitForTimeout(300);
    ok(!(await visible(b.page, "#meta-semanal-alumno")), "sin meta no se ve ninguna tarjeta");
    await b.ctx.close();
  }

  console.log("\n=== El alumno, en su panel (clases.html) ===");
  {
    const ctx = await navegador.newContext({ serviceWorkers: "block" });
    await ctx.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
    await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
    await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
    await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript",
      body: clientePanel([ANA, PROFE], "u-ana", [], { rpc: { metas_semanales_con_avance: FILAS.filter((f) => f.alumno_id === "u-beto").map((f) => Object.assign({}, f, { alumno_id: "u-ana" })) } }) }));
    const page = await ctx.newPage();
    const errores = [];
    page.on("pageerror", (e) => errores.push(String(e)));
    await page.goto(BASE + "/clases.html", { waitUntil: "networkidle" });
    await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
    await page.waitForSelector("#meta-semanal section", { timeout: 10000 }).catch(() => {});
    ok(await visible(page, "#meta-semanal"), "la tarjeta se ve en el panel del alumno");
    const t = (await page.textContent("#meta-semanal")).replace(/\s+/g, " ");
    ok(/¡Cumpliste tu meta de la semana! Llevas 1 h 15 min de 1 h/.test(t), "con la meta cumplida lo dice en el panel: " + t.slice(0, 90));
    const pedida = await page.evaluate(() => (window.__consultas || []).find((c) => c.tabla === "metas_semanales_con_avance"));
    ok(pedida && pedida.args && pedida.args.p_alumno === "u-ana", "la pide para el alumno del panel (p_alumno)");
    ok(errores.length === 0, "sin errores de JavaScript en el panel" + (errores.length ? ": " + errores.join(" | ") : ""));
    await ctx.close();
  }

  await navegador.close();
  console.log(fallos ? `\n${fallos} comprobación(es) fallaron` : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
