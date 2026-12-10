/* Los materiales del Metropolitano 2026: metropolitano-materiales.html (el
 * equipo), metropolitano-materiales-ver.html (solo mirar, con enlace), la
 * cuenta de js/metropolitano-materiales-calculo.js y la migración
 * 20261209162048_metropolitano_materiales.sql.
 *
 * Lo que se rompe acá no da ningún error: las mesas sumadas de los cuatro
 * torneos en vez de las que se juegan a la vez (el doble de relojes), los GM
 * sin mesa, una lista que solo administración puede cambiar, un enlace de solo
 * mirar con un botón que cambia algo o que sigue mostrando todo después de
 * apagarlo, o la sesión de quien mira viajando en el pedido. Cuatro partes:
 *
 *   1. La base, leída de la migración.
 *   2. La cuenta, en Node, con el horario de las bases.
 *   3. La página del equipo, en un navegador, con la base doblada.
 *   4. La vista de solo mirar, con la red doblada.
 *
 * Ver «Los materiales del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 *
 * Uso:  node herramientas/verificar-todo.js metropolitano-materiales
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const MIGRACION = "supabase/migraciones/20261209162048_metropolitano_materiales.sql";
// La que le sumó las cantidades de más, a mano (y volvió a definir los datos).
const MIGRACION_EXTRAS = fs.readdirSync(path.join(__dirname, "..", "supabase/migraciones")).find((f) => /_metropolitano_materiales_extras\.sql$/.test(f));
const TOKEN = "ab".repeat(32);
const KARINA = "00000000-0000-4000-8000-00000000000a";
const ADMIN = "00000000-0000-4000-8000-00000000000b";
const AJENO = "00000000-0000-4000-8000-00000000000c";
const XSS = "Banderas <img src=x onerror=\"window.__inyectado=1\">";

let fallos = 0;
const mal = (m, d) => { console.log("  ✗ " + m + (d ? "\n      " + String(d).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, d) => (c ? bien(m) : mal(m, d));

function laBase() {
  console.log("=== La base ===");
  const sql = fs.readFileSync(path.join(RAIZ, MIGRACION), "utf8");
  const cuerpo = (n) => { const a = sql.indexOf("function " + n + "("); return a < 0 ? "" : sql.slice(a, sql.indexOf("$$;", a)); };
  ok(/alter table public\.metropolitano_materiales enable row level security/.test(sql), "la lista tiene RLS");
  const pols = [...sql.matchAll(/create policy (\w+) on public\.metropolitano_materiales\s+for (\w+)[^;]*;/g)];
  ok(pols.map((p) => p[2]).sort().join() === "delete,insert,select,update" && pols.every((p) => /\(select interno\.metropolitano_en_equipo\(\)\)/.test(p[0])),
    "ver, agregar, cambiar y quitar: cualquiera del equipo, preguntado una vez por consulta", pols.map((p) => p[1]).join());
  ok(!/\bnecesita\b|\bfaltan\b/.test(sql.split("create table public.metropolitano_materiales (")[1].split(");")[0]), "la tabla no guarda cuántas hacen falta (se calcula)");
  ok(/create trigger sellar before insert or update on public\.metropolitano_materiales/.test(sql) && /new\.editado_por := \(select auth\.uid\(\)\)/.test(sql), "quién la tocó lo pone un trigger");
  const semilla = (sql.match(/insert into public\.metropolitano_materiales \([^)]*\) values([\s\S]*?);/) || [])[1] || "";
  ok(["Mesas", "Sillas", "Tableros", "Juegos de piezas", "Relojes", "Manteles", "Numeración de las mesas"].every((n) => semilla.includes("'" + n + "'")) && /'Sillas', [^\n]*'por_mesa', 2,/.test(semilla),
    "arranca con mesas, sillas (2 por mesa), tableros, piezas, relojes, manteles y numeración");
  ok(/alter table public\.metropolitano_materiales_enlaces enable row level security/.test(sql) && !/create policy \w+ on public\.metropolitano_materiales_enlaces/.test(sql)
    && /revoke all on public\.metropolitano_materiales_enlaces from public, anon, authenticated/.test(sql), "los enlaces: RLS, ningún permiso, ninguna política");
  ok(/create trigger auditar after insert or delete on public\.metropolitano_materiales_enlaces[^;]*interno\.auditar\(\)/.test(sql), "y auditoría al crear y al apagar");
  const vig = fs.readFileSync(path.join(RAIZ, "herramientas/verificar-auditoria.js"), "utf8");
  ok(/"metropolitano_materiales_enlaces"/.test(vig), "y está en VIGILADAS de verificar-auditoria.js");
  const paraAnon = [...sql.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to anon/g)].map((m) => m[1]);
  ok(paraAnon.join() === "metropolitano_materiales_ver", "sin cuenta solo se puede llamar metropolitano_materiales_ver", paraAnon.join());
  for (const f of ["metropolitano_materiales_enlace_crear", "metropolitano_materiales_enlace_apagar", "metropolitano_materiales_enlaces_ver"]) {
    ok(new RegExp("revoke execute on function public\\." + f + "\\([^)]*\\) from public, anon").test(sql) && /coalesce\(\(select interno\.metropolitano_coordina\(\)\), false\)/.test(cuerpo("public." + f)),
      f + "(): solo quien coordina, con el permiso envuelto en coalesce");
  }
  ok(/revoke execute on function public\.metropolitano_materiales_equipo\(\) from public, anon/.test(sql) && /coalesce\(\(select interno\.metropolitano_en_equipo\(\)\), false\)/.test(cuerpo("public.metropolitano_materiales_equipo")),
    "metropolitano_materiales_equipo(): solo el equipo");
  ok(/revoke execute on function interno\.metropolitano_materiales_datos\(\) from public, anon, authenticated/.test(sql), "la función que arma los datos no se llama desde afuera");
  const datos = cuerpo("interno.metropolitano_materiales_datos");
  ok(!/full_name|correo|email|telefono|documento|nombre_completo|\btitulo\b/.test(datos) && /count\(\*\)/.test(datos), "los datos traen cuántos jugadores, sin un nombre ni un título (cuentan también los GM)");
  ok(/'BLITZ'/.test(datos) && /i\.estado = 'activa' and i\.rol = 'jugador'/.test(datos), "las inscripciones activas de jugadores de los cuatro torneos");
  ok(!/'token'/.test(cuerpo("public.metropolitano_materiales_ver")) && /visitas = visitas \+ 1/.test(sql), "la vista no devuelve el token y cuenta las visitas");
  const sqlx = MIGRACION_EXTRAS ? fs.readFileSync(path.join(RAIZ, "supabase/migraciones", MIGRACION_EXTRAS), "utf8") : "";
  ok(/add column extras jsonb not null default '\[\]'::jsonb/.test(sqlx) && /jsonb_array_length\(extras\) <= 20/.test(sqlx) && /@\.cantidad != @\.cantidad\.floor\(\)/.test(sqlx) && /like_regex "\^\.\{1,60\}\$"/.test(sqlx),
    "las cantidades de más: una lista de hasta 20, cada una con su motivo (1 a 60 letras) y una cantidad entera", MIGRACION_EXTRAS);
  const datosx = sqlx.slice(sqlx.indexOf("function interno.metropolitano_materiales_datos("));
  ok(/'extras', m\.extras/.test(datosx) && !/full_name|correo|email|telefono/.test(datosx) && /revoke execute on function interno\.metropolitano_materiales_datos\(\) from public, anon, authenticated/.test(sqlx) && !/to anon/.test(sqlx),
    "y los datos las traen, sin abrirle nada nuevo a nadie");
}

function laCuenta() {
  console.log("\n=== La cuenta ===");
  const R = require(path.join(RAIZ, "js/metropolitano-reglas.js"));
  const M = require(path.join(RAIZ, "js/metropolitano-materiales-calculo.js"));
  let c = M.mesas({ A: 40, B: 61, U14: 22, BLITZ: 90 }, R);
  ok(c.porTorneo.A === 10 && c.porTorneo.B === 16 && c.porTorneo.U14 === 6 && c.porTorneo.BLITZ === 23, "una mesa por cada cuatro jugadores (dos partidas), redondeado hacia arriba (61 → 16)", JSON.stringify(c.porTorneo));
  ok(c.partidas.B === 31 && c.partidas.BLITZ === 45 && M.JUGADORES_POR_MESA === 4, "y una partida por cada dos (61 → 31)", JSON.stringify(c.partidas));
  ok(c.aLaVez === 32 && c.juntos.join() === "A,B,U14", "a la vez: el A, el B y el U14 juntos (32), no la suma de los cuatro (55)", JSON.stringify(c));
  c = M.mesas({ A: 40, B: 61, U14: 22, BLITZ: 300 }, R);
  ok(c.aLaVez === 75 && c.juntos.join() === "BLITZ" && /^2026-12-30T16:00/.test(c.cuando), "el Blitz se juega solo: si pide más, cuenta él (300 jugadores → 75)", JSON.stringify(c));
  c = M.mesas({ A: 10, B: 10, U14: 0, BLITZ: 0 }, R);
  ok(c.aLaVez === 6, "cada torneo en sus mesas: 10 + 10 jugadores son 3 + 3 mesas, no 5", c.aLaVez);
  ok(M.mesas({}, R).aLaVez === 0, "sin inscritos, ninguna mesa");
  ok(M.necesita({ calculo: "por_mesa", por_mesa: 1, repuesto: 5 }, 62) === 66 && M.necesita({ calculo: "por_mesa", por_mesa: 2, repuesto: 0 }, 62) === 124
    && M.necesita({ calculo: "por_mesa", por_mesa: 0.5, repuesto: 0 }, 61) === 31 && M.necesita({ calculo: "por_mesa", por_mesa: 1, repuesto: 5 }, 20) === 21,
    "por mesa: con el repuesto y redondeado hacia arriba (62 × 1,05 → 66; 20 × 1,05 → 21, sin error de coma)");
  ok(M.necesita({ calculo: "fijo", cantidad: 12, repuesto: 0, por_mesa: 1 }, 500) === 12, "fijo: no depende de las mesas");
  const sillas = { calculo: "por_mesa", por_mesa: 4, repuesto: 10, extras: [{ para: "Arbitraje", cantidad: 12 }, { para: "Público", cantidad: 50 }] };
  ok(M.necesita(sillas, 27) === 181 && M.comoSeCuenta(sillas) === "4 por mesa + 10 % de repuesto + 12 para Arbitraje + 50 para Público",
    "las cantidades de más se suman tal cual, sin repuesto (27 × 4 × 1,1 → 119, + 12 + 50 = 181), y se dicen", M.necesita(sillas, 27) + " / " + M.comoSeCuenta(sillas));
  const f = M.filas([{ calculo: "fijo", cantidad: 10, tenemos: 4, repuesto: 0 }, { calculo: "fijo", cantidad: 10, tenemos: 14, repuesto: 0 }], 0);
  ok(f[0].faltan === 6 && f[1].faltan === 0 && f[1].sobran === 4, "faltan nunca es negativo; lo de más se dice aparte");
}

function cliente(yo) {
  return `(() => {
  const YO = ${JSON.stringify(yo)};
  const equipo = { "${KARINA}": false };
  const admin = (id) => id === "${ADMIN}";
  const enEquipo = (id) => admin(id) || id in equipo;
  const coordina = (id) => admin(id) || equipo[id] === true;
  let nid = 100;
  const materiales = [
    { id: 1, nombre: "Mesas", detalle: "Cuatro jugadores por mesa.", calculo: "por_mesa", por_mesa: 1, cantidad: 0, repuesto: 0, tenemos: 70, orden: 10 },
    { id: 2, nombre: "Sillas", detalle: null, calculo: "por_mesa", por_mesa: 4, cantidad: 0, repuesto: 0, tenemos: 0, orden: 20 },
    { id: 3, nombre: "Relojes", detalle: null, calculo: "por_mesa", por_mesa: 2, cantidad: 0, repuesto: 5, tenemos: 30, orden: 50 },
  ];
  const enlaces = [];
  window.__llamadas = [];
  const mal = (m) => Promise.resolve({ data: null, error: { message: m } });
  const bien = (d) => Promise.resolve({ data: d, error: null });
  const funciones = {
    metropolitano_materiales_equipo() {
      if (!enEquipo(YO)) return bien({ ok: false });
      return bien({ ok: true, coordina: coordina(YO), al_dia: new Date().toISOString(), inscritos: { A: 40, B: 61, U14: 22, BLITZ: 90 }, materiales: materiales.slice().sort((a, b) => a.orden - b.orden || a.id - b.id) });
    },
    metropolitano_materiales_enlaces_ver() { return bien(coordina(YO) ? enlaces : []); },
    metropolitano_materiales_enlace_crear({ p_para }) {
      if (!coordina(YO)) return mal("Solo quien coordina comparte los materiales del Metropolitano.");
      const token = "${TOKEN}"; enlaces.push({ token, para: p_para, creado: new Date().toISOString(), visitas: 0 }); return bien(token);
    },
    metropolitano_materiales_enlace_apagar({ p_token }) { const i = enlaces.findIndex((e) => e.token === p_token); if (i >= 0) enlaces.splice(i, 1); return bien(null); },
  };
  // El doble apunta los filtros y los resuelve al final (como PostgREST).
  function tabla(nombre) {
    const q = { op: null, fila: null, filtros: [] };
    const b = {
      insert(f) { q.op = "insert"; q.fila = f; return b; },
      update(f) { q.op = "update"; q.fila = f; return b; },
      delete() { q.op = "delete"; return b; },
      eq(c, v) { q.filtros.push([c, v]); return b; },
      then(res, rej) {
        window.__llamadas.push({ tabla: nombre, op: q.op, fila: q.fila, filtros: q.filtros });
        if (nombre !== "metropolitano_materiales" || !enEquipo(YO)) return mal("new row violates row-level security policy").then(res, rej);
        const pasa = (m) => q.filtros.every(([c, v]) => m[c] === v);
        if (q.op === "insert") materiales.push(Object.assign({ id: nid++ }, q.fila));
        if (q.op === "update") materiales.filter(pasa).forEach((m) => Object.assign(m, q.fila));
        if (q.op === "delete") for (let i = materiales.length - 1; i >= 0; i--) if (pasa(materiales[i])) materiales.splice(i, 1);
        return bien(null).then(res, rej);
      },
    };
    return b;
  }
  window.SUPABASE_URL = "https://doble.supabase.co"; window.SUPABASE_ANON_KEY = "clave-publica";
  window.sb = {
    auth: { getSession: async () => ({ data: { session: YO ? { user: { id: YO } } : null } }), getUser: async () => ({ data: { user: YO ? { id: YO } : null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    rpc(fn, args) { window.__llamadas.push({ rpc: fn, args }); return funciones[fn] ? funciones[fn](args || {}) : bien(null); },
    from: tabla,
    channel() { const c = { on: () => c, subscribe: () => c, unsubscribe() {} }; return c; },
    removeChannel() {},
  };
})();`;
}

const vis = (page, sel) => page.$eval(sel, (n) => n.checkVisibility()).catch(() => false);
const filas = (page) => page.$$eval("#tabla tbody tr", (t) => t.map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim())));

async function abrirEquipo(browser, yo, viewport) {
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: viewport || { width: 1280, height: 1000 } });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: cliente(yo) }));
  await page.goto(BASE + "/metropolitano-materiales.html", { waitUntil: "networkidle" });
  return { ctx, page, errores };
}

async function laPaginaDelEquipo(browser) {
  console.log("\n=== La página del equipo ===");
  let x = await abrirEquipo(browser, AJENO);
  ok(await vis(x.page, "#denegado") && !(await vis(x.page, "#app")), "quien no es del equipo ve el candado");
  await x.ctx.close();

  x = await abrirEquipo(browser, KARINA);
  const { page } = x;
  ok(await vis(page, "#app"), "Karina (del equipo, no coordina) ve la página");
  const barra = await page.$$eval("#metro-paginas li", (l) => l.map((e) => e.textContent.trim()));
  ok(barra.some((t) => /Materiales/.test(t)) && (await page.$eval('#metro-paginas [aria-current="page"]', (n) => n.textContent)).includes("Materiales"), "la barra del Metropolitano trae «Materiales», marcada como la página de hoy");
  const cifras = await page.textContent("#cifras");
  ok(/10\s*mesas del Metropolitano A · 40 jugadores, 20 partidas/.test(cifras) && /16\s*mesas del Metropolitano B · 61 jugadores, 31 partidas/.test(cifras) && /32\s*mesas a la vez, de 4 jugadores cada una/.test(cifras), "las cifras: mesas y partidas de cada torneo y 32 mesas a la vez, de 4 jugadores", cifras);
  ok(/se juegan juntos el Metropolitano A, Metropolitano B y U14/.test(await page.textContent("#cuando")), "dice cuándo es el momento con más mesas");
  let t = await filas(page);
  ok(t.length === 3 && t[0][0].startsWith("Mesas") && t[0][2] === "32" && t[0][3] === "70" && /Completo \(38 de más\)/.test(t[0][4]), "Mesas: hacen falta 32, hay 70, completo con 38 de más", JSON.stringify(t[0]));
  ok(t[1][2] === "128" && /Faltan 128/.test(t[1][4]) && t[2][2] === "68" && /Faltan 38/.test(t[2][4]) && /2 por mesa \+ 5 % de repuesto/.test(t[2][1]), "Sillas 128 (4 por mesa) y Relojes 68 (2 por mesa, con el repuesto), y lo que falta escrito", JSON.stringify(t.slice(1)));
  const colores = await page.$$eval("#tabla .mo-chip", (n) => n.map((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]));
  ok(colores.every(([c, b]) => c !== b), "los estados se ven (letra distinta del fondo)");
  ok(!(await vis(page, "#compartir")), "Karina no coordina: no ve «Compartir solo para mirar»");

  // Agregar uno fijo, con un nombre que trae código.
  await page.click("#nuevo");
  ok((await page.getAttribute("#nuevo", "aria-expanded")) === "true" && await vis(page, "#form-material"), "«+ Agregar un material» abre el formulario y lo dice");
  await page.fill("#mat-nombre", XSS);
  await page.check('input[name="mat-calculo"][value="fijo"]');
  ok(await vis(page, "#mat-cantidad") && !(await vis(page, "#mat-por-mesa")), "con «Una cantidad fija» se pide cuántos, no cuántos por mesa");
  await page.fill("#mat-cantidad", "-3");
  await page.click("#mat-guardar");
  ok(/Cuántos: un número entero/.test(await page.textContent("#mat-msg")), "una cantidad negativa no se guarda y se dice por qué");
  await page.fill("#mat-cantidad", "12");
  await page.fill("#mat-tenemos", "5");
  await page.click("#mat-guardar");
  await page.waitForTimeout(200);
  t = await filas(page);
  const nueva = t.find((r) => r[0].startsWith("Banderas"));
  ok(nueva && nueva[2] === "12" && /Faltan 7/.test(nueva[4]) && /Cantidad fija/.test(nueva[1]) && !(await vis(page, "#form-material")), "se agregó: 12 fijas, hay 5, faltan 7, y el formulario se cerró", JSON.stringify(nueva));
  ok(!(await page.evaluate("window.__inyectado")) && (await page.$$("#tabla img")).length === 0, "un nombre con código se pinta como texto");
  const ins = (await page.evaluate("window.__llamadas")).find((l) => l.op === "insert");
  ok(ins && ins.fila.calculo === "fijo" && ins.fila.cantidad === 12 && ins.fila.orden === 60 && !("editado_por" in ins.fila), "va a la tabla con el orden al final y sin decir quién (lo pone la base)", JSON.stringify(ins));

  // Cambiar cuántas sillas hay.
  await page.click('button[aria-label="Editar Sillas"]');
  ok((await page.inputValue("#mat-por-mesa")) === "4" && /Cambiar «Sillas»/.test(await page.textContent("#form-titulo")), "«Editar» abre el formulario con lo que ya tenía");
  await page.fill("#mat-tenemos", "130");
  await page.click("#mat-guardar");
  await page.waitForTimeout(200);
  t = await filas(page);
  ok(/Completo \(2 de más\)/.test(t[1][4]), "con 130 sillas, completo con 2 de más", JSON.stringify(t[1]));
  const up = (await page.evaluate("window.__llamadas")).find((l) => l.op === "update");
  ok(up && JSON.stringify(up.filtros) === '[["id",2]]', "el cambio va solo a esa fila", JSON.stringify(up));

  // Sillas de más, a mano: arbitraje y público.
  await page.click('button[aria-label="Editar Sillas"]');
  await page.click("#extra-nuevo");
  ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("mo-extra-para")), "«+ Agregar una cantidad de más» pone un renglón y lleva el foco al motivo");
  await page.fill(".mo-extra:nth-child(1) .mo-extra-cantidad", "12");
  await page.click("#mat-guardar");
  ok(/Escribe para qué son las 12 de más/.test(await page.textContent("#mat-msg")), "una cantidad sin motivo no se guarda y se dice por qué");
  await page.fill(".mo-extra:nth-child(1) .mo-extra-para", "Arbitraje");
  await page.click("#extra-nuevo");
  await page.fill(".mo-extra:nth-child(2) .mo-extra-para", "Público");
  await page.fill(".mo-extra:nth-child(2) .mo-extra-cantidad", "50");
  await page.click("#extra-nuevo");   // un renglón vacío no cuenta
  await page.click("#mat-guardar");
  await page.waitForTimeout(200);
  t = await filas(page);
  ok(t[1][2] === "190" && /4 por mesa \+ 12 para Arbitraje \+ 50 para Público/.test(t[1][1]) && /Faltan 60/.test(t[1][4]), "Sillas: 128 por las mesas + 12 de arbitraje + 50 del público = 190; hay 130, faltan 60", JSON.stringify(t[1]));
  const up2 = (await page.evaluate("window.__llamadas")).filter((l) => l.op === "update").pop();
  ok(up2 && JSON.stringify(up2.fila.extras) === JSON.stringify([{ para: "Arbitraje", cantidad: 12 }, { para: "Público", cantidad: 50 }]), "van a la tabla como lista, sin el renglón vacío", JSON.stringify(up2 && up2.fila.extras));
  await page.click('button[aria-label="Editar Sillas"]');
  ok((await page.$$eval(".mo-extra-para", (n) => n.map((e) => e.value))).join() === "Arbitraje,Público", "al volver a editar, las cantidades de más están ahí");
  await page.click('.mo-extra:nth-child(2) button[aria-label="Quitar esta cantidad de más"]');
  ok((await page.$$(".mo-extra")).length === 1, "y se quitan de a una");
  await page.click("#mat-cancelar");

  // Quitar, con confirmación.
  await page.click('button[aria-label="Quitar Relojes"]');
  await page.waitForTimeout(150);
  const confirmar = await page.$('button:has-text("Quitar «Relojes»")');
  ok(!!confirmar, "quitar pregunta antes, con un botón que dice lo que hace");
  if (confirmar) await confirmar.click();
  await page.waitForTimeout(200);
  t = await filas(page);
  ok(!t.some((r) => r[0].startsWith("Relojes")) && t.length === 3, "y se quitó", JSON.stringify(t.map((r) => r[0])));
  ok(!x.errores.length, "sin errores de JavaScript", x.errores.join(" | "));
  if (process.env.FOTOS) await page.screenshot({ path: path.join(process.env.FOTOS, "metropolitano-materiales.png"), fullPage: true });
  await x.ctx.close();

  x = await abrirEquipo(browser, ADMIN);
  ok(await vis(x.page, "#compartir"), "quien administra (coordina) ve «Compartir solo para mirar»");
  await x.page.fill("#enlace-para", "Federación <b>Central</b>");
  await x.page.click('#form-enlace button[type="submit"]');
  await x.page.waitForTimeout(200);
  const url = await x.page.inputValue("#enlaces .mo-url").catch(() => "");
  ok(url.endsWith("/metropolitano-materiales-ver.html#k=" + TOKEN) && !(await x.page.$("#enlaces b")), "crea el enlace a la vista de solo mirar, con el nombre como texto", url);
  await x.ctx.close();

  x = await abrirEquipo(browser, KARINA, { width: 375, height: 800 });
  const ancho = await x.page.evaluate(() => document.documentElement.scrollWidth);
  ok(ancho <= 375, "en el celular la página no desborda (la tabla se desliza en su caja) (" + ancho + " px)");
  await x.ctx.close();
}

const DATOS = () => ({
  ok: true, para: "Estadio <b>Nacional</b>", al_dia: new Date().toISOString(), inscritos: { A: 40, B: 61, U14: 22, BLITZ: 90 },
  materiales: [{ id: 1, nombre: "Tableros", detalle: null, calculo: "por_mesa", por_mesa: 2, cantidad: 0, repuesto: 5, tenemos: 10, orden: 30 }],
});

async function abrirVista(browser, o) {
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
    const resp = fn === "rpc/metropolitano_materiales_ver" && cuerpo.p_token === TOKEN && !estado.apagado ? DATOS() : { ok: false };
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(resp) });
  });
  if (o.conSesion) {
    await page.addInitScript(() => {
      const s = { access_token: "TOKEN-DE-ALGUIEN", refresh_token: "x", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated" } };
      try { localStorage.setItem("sb-bgtijpimpcokxatxxbki-auth-token", JSON.stringify(s)); } catch (e) {}
    });
  }
  await page.clock.install();
  await page.goto(BASE + "/metropolitano-materiales-ver.html" + (o.hash == null ? "#k=" + TOKEN : o.hash), { waitUntil: "networkidle" });
  return { ctx, page, errores, pedidos, estado };
}

async function laVista(browser) {
  console.log("\n=== La vista de solo mirar ===");
  const html = fs.readFileSync(path.join(RAIZ, "metropolitano-materiales-ver.html"), "utf8");
  const js = fs.readFileSync(path.join(RAIZ, "js/metropolitano-materiales-ver.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  ok(/<meta name="robots" content="noindex">/.test(html) && !/setAttribute\('data-academia'/.test(html), "la página no se indexa y no exige sesión");
  ok(!/window\.sb\b|\bsb\.rpc\(/.test(js) && [...js.matchAll(/rest\/v1\/rpc\/(\w+)/g)].map((m) => m[1]).join() === "metropolitano_materiales_ver", "solo llama a la función de mirar, con fetch");
  let x = await abrirVista(browser, { hash: "" });
  ok(await vis(x.page, "#denegado") && !x.pedidos.some((p) => /metropolitano/.test(p.fn)), "sin enlace no pide los materiales y dice que el enlace no sirve", JSON.stringify(x.pedidos));
  await x.ctx.close();
  x = await abrirVista(browser, { apagado: true });
  ok(await vis(x.page, "#denegado") && !(await vis(x.page, "#app")), "con un enlace apagado no muestra nada");
  await x.ctx.close();

  x = await abrirVista(browser, { conSesion: true });
  const { page } = x;
  const p0 = x.pedidos.find((p) => p.fn === "rpc/metropolitano_materiales_ver");
  ok(p0 && p0.auth === "Bearer " + p0.apikey && !/TOKEN-DE-ALGUIEN/.test(p0.auth), "aunque quien mira tenga sesión, el pedido va con la clave pública");
  ok(/Enlace para: Estadio <b>Nacional<\/b>\./.test(await page.textContent("#para-quien")), "para quién es el enlace, como texto");
  const t = await filas(page);
  ok(t.length === 1 && t[0][2] === "68" && /Faltan 58/.test(t[0][4]) && t[0].length === 5, "la misma cuenta que el equipo (68 tableros, faltan 58) y sin columna para cambiar", JSON.stringify(t));
  const controles = await page.$$eval("#app input, #app select, #app textarea, #app button, #app form", (n) => n.map((e) => e.outerHTML.slice(0, 80)));
  ok(!controles.length, "no hay un solo control que cambie algo", controles.join(" | "));
  x.estado.apagado = true;
  await page.clock.runFor(61000);
  await page.waitForTimeout(300);
  ok(await vis(page, "#denegado") && !(await vis(page, "#app")), "si apagan el enlace con la página abierta, al minuto deja de mostrarse");
  ok(!x.errores.length, "sin errores de JavaScript", x.errores.join(" | "));
  await x.ctx.close();

  x = await abrirVista(browser, { viewport: { width: 375, height: 800 } });
  const ancho = await x.page.evaluate(() => document.documentElement.scrollWidth);
  ok(ancho <= 375, "en el celular no desborda (" + ancho + " px)");
  await x.ctx.close();
}

(async () => {
  laBase();
  laCuenta();
  if (process.argv.includes("--sin-navegador")) { console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\n✓ todo bien (sin navegador)"); process.exit(fallos ? 1 : 0); }
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  try { await laPaginaDelEquipo(browser); await laVista(browser); } catch (e) { mal("la prueba se cayó", e.stack); }
  await browser.close();
  console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\n✓ todo bien");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
