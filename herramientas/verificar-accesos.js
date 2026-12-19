/* Comprueba los precios y el acceso por paquetes: el módulo de precios, la
 * página de precios, la de paquetes (accesos.html) y el control de acceso que
 * va en cada página de la Academia (js/acceso-vigente.js).
 *
 * Todo lo que se rompe acá se rompe callado, y lo descubre quien paga:
 *
 *  - Un precio escrito a mano en una página que ya no coincide con el módulo:
 *    la familia ve uno en precios.html y le cobran otro.
 *  - Un salto en la tabla: 9 alumnos costando más que 10. Nadie hace la cuenta,
 *    y se le cobra de más a quien no la hizo.
 *  - Sumar un grupo a un paquete mandando SOLO el grupo: la base deja la lista
 *    exactamente como llega, así que los de antes perderían el acceso.
 *  - Un paquete que se pasa del cupo: se ve perfecto y se regaló una cuenta.
 *  - El interruptor de «exigir el acceso» encendido de un toque: deja fuera a
 *    todos los que todavía no están en un paquete.
 *  - Y el control de acceso tapando la página cuando la consulta FALLA: una red
 *    caída no puede dejar fuera a quien sí pagó.
 *
 * Lo que decide la base (cupos, quién puede qué, el cálculo de vigencia) se
 * comprobó impersonando roles en SQL; acá se mira lo que manda y pinta la
 * pantalla.
 *
 *   python3 -m http.server 8777     (desde la raíz del sitio)
 *   node herramientas/verificar-accesos.js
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

/* El módulo se carga DEL ARCHIVO QUE USAN LAS PÁGINAS. */
const w = {};
new Function("window", fs.readFileSync(path.join(RAIZ, "js/precios-acceso.js"), "utf8"))(w);
const P = w.PreciosAcceso;

/* ==================================================================
   1. Los precios, sin navegador
   ================================================================== */
function pruebaModulo() {
  console.log("\n=== El módulo de precios ===");
  igual("una cuenta cuesta lo mismo que el primer tramo", P.TRAMOS[0].precio, P.INDIVIDUAL);

  let saltos = [], subidas = [];
  let antes = P.cotizar(1);
  for (let n = 2; n <= 1000; n++) {
    const c = P.cotizar(n);
    if (c.total < antes.total) saltos.push(`${n - 1}→${n}: ${antes.total} > ${c.total}`);
    if (c.porAlumno > antes.porAlumno) subidas.push(n);
    antes = c;
  }
  cierto("comprar un alumno más nunca sale más barato (de 1 a 1000)", saltos.length === 0, saltos.slice(0, 5).join(", "));
  cierto("y el precio por alumno nunca sube al comprar más", subidas.length === 0, subidas.slice(0, 5).join(", "));
  igual("con 9 alumnos se cobra el paquete de 10, que sale más barato", P.cotizar(9).cobrados, 10);
  igual("con 25, el paquete 25 exacto", [P.cotizar(25).tramo.id, P.cotizar(25).total], ["p25", 25 * 2100]);
  igual("el ciclo lectivo son los meses cobrados", P.cotizar(10).ciclo, P.cotizar(10).total * P.MESES_COBRADOS_CICLO);
  igual("el año de una cuenta sale de su precio mensual", P.anual(P.INDIVIDUAL), P.INDIVIDUAL * P.MESES_COBRADOS_CICLO);
  igual("el año por alumno del paquete 25", P.cotizar(25).porAlumnoAnual, 2100 * P.MESES_COBRADOS_CICLO);
  igual("el formato es el de acá, con punto de miles", P.formato(122500), "₡122.500");

  const desdes = P.TRAMOS.map((t) => t.desde);
  cierto("los tramos van de menos a más alumnos", desdes.every((d, i) => i === 0 || d > desdes[i - 1]));

  // Ningún precio escrito a mano en las páginas nuevas.
  for (const f of ["precios.html", "accesos.html"]) {
    const s = require("./lib/codigo-de-pagina").leer(f);
    cierto(`${f} no tiene ni un «₡» escrito: todos salen del módulo`, !s.includes("₡"));
  }
  const ep = fs.readFileSync(path.join(RAIZ, "elegir-plan.html"), "utf8");
  const m = ep.match(/id="precio-plataforma">([^<]*)</);
  igual("el precio de respaldo de elegir-plan.html dice lo mismo que el módulo", m && m[1], P.formato(P.INDIVIDUAL));
}

/* El control de acceso tiene que estar donde tiene que estar. La lista se le
   pide al generador, no se vuelve a escribir acá. */
function pruebaCabeceras() {
  console.log("\n=== El control de acceso en las páginas de la Academia ===");
  const py = fs.readFileSync(path.join(RAIZ, "herramientas/academia-cabecera.py"), "utf8");
  const lista = py.match(/PAGINAS = \[([\s\S]*?)\]/)[1].match(/"([^"]+)"/g).map((x) => x.slice(1, -1));
  const sin = py.match(/SIN_ACCESO = \{([^}]*)\}/)[1].match(/"([^"]+)"/g).map((x) => x.slice(1, -1));
  const faltan = [], sobran = [], rotas = [];
  for (const r of lista) {
    const s = fs.readFileSync(path.join(RAIZ, r), "utf8");
    const m = s.match(/<script src="([^"]*acceso-vigente\.js)"/);
    if (sin.includes(r)) { if (m) sobran.push(r); continue; }
    if (!m) { faltan.push(r); continue; }
    if (!fs.existsSync(path.join(RAIZ, path.dirname(r), m[1]))) rotas.push(r + " → " + m[1]);
  }
  cierto(`las ${lista.length - sin.length} páginas lo llevan`, faltan.length === 0, faltan.join(", "));
  cierto(`y las que tienen que quedar abiertas (${sin.join(", ")}) no`, sobran.length === 0, sobran.join(", "));
  cierto("con una ruta que llega de verdad al archivo", rotas.length === 0, rotas.join(", "));
}

/* ==================================================================
   2. En un navegador
   ================================================================== */
function clienteFalso(cfg) {
  return `
window.__rpc = [];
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
      order() { return q; }, limit() { return q; }, gte() { return q; }, or() { return q; },
      range(a, z) { if (Array.isArray(datos)) datos = datos.slice(a, z + 1); return q; },
      maybeSingle() { unica = true; return q; }, single() { unica = true; return q; },
      then(res, rej) {
        let d = datos;
        if (Array.isArray(d) && unica) d = d.length ? d[0] : null;
        return Promise.resolve({ data: error ? null : d, error: error || null }).then(res, rej);
      },
    };
    return q;
  }
  window.sb = {
    auth: {
      getSession: () => Promise.resolve({ data: { session: CFG.yo ? { user: { id: CFG.yo }, access_token: "t" } : null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: () => Promise.resolve({}),
    },
    from: (t) => b(TABLAS[t] || []),
    rpc: (n, args) => {
      window.__rpc.push({ n, args: args || null });
      const r = (CFG.rpc || {})[n];
      if (r && r.__error) return b(null, { message: r.__error });
      return b(r === undefined ? null : r);
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; }, track() { return Promise.resolve(); }, presenceState: () => ({}) }),
    removeChannel: () => {},
  };
})();
`;
}

async function abrir(browser, pagina, cfg) {
  // Sin service worker: al volver a cargar en la misma pestaña (lo que se
  // recuerda del acceso) sería él quien sirve js/supabase-client.js, y no el doble.
  const page = await browser.newPage({ serviceWorkers: "block" });
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: clienteFalso(cfg) }));
  await page.goto(BASE + "/" + pagina, { waitUntil: "networkidle" });
  return { page, errores };
}
const rpcs = (page, n) => page.evaluate((n) => window.__rpc.filter((c) => c.n === n), n);

async function pruebaPrecios(browser) {
  console.log("\n=== precios.html ===");
  const { page, errores } = await abrir(browser, "precios.html", {});
  igual("una fila por tramo, sacada del módulo",
    await page.evaluate(() => [...document.querySelectorAll("#tabla-tramos tr")].map((t) => t.dataset.tramo)),
    P.TRAMOS.map((t) => t.id));
  igual("el precio de una cuenta", await page.textContent("#precio-individual"), P.formato(P.INDIVIDUAL));
  await page.fill("#calc-n", "9");
  const res = await page.textContent("#calc-res");
  cierto("la calculadora con 9 alumnos dice el total del paquete de 10 y lo explica",
    res.includes(P.formato(P.cotizar(9).total)) && res.includes("pagar 10"), res);

  // El botón de pagar: abre el WhatsApp de Oscar con lo que la calculadora
  // enseña ya escrito. Un mensaje con otro total, o sin el número del país,
  // no da ningún error: el chat se abre igual y dice otra cosa.
  await page.fill("#calc-n", "25");
  const pagar = await page.evaluate(() => {
    const a = document.getElementById("calc-pagar");
    const o = document.getElementById("calc-pagar-opciones");
    return a && {
      href: a.getAttribute("href"), texto: a.textContent.trim(), nueva: a.target,
      seVe: a.checkVisibility(), opciones: o ? o.textContent : "",
      enRegionViva: !!a.closest("[aria-live]"),
    };
  }) || {};
  const c25 = P.cotizar(25);
  cierto("hay un botón «Pagar» y se ve", pagar.seVe && /Pagar/.test(pagar.texto), JSON.stringify(pagar));
  cierto("abre el WhatsApp de Oscar con el código de país, en otra pestaña",
    /^https:\/\/wa\.me\/506\d{8}\?text=/.test(pagar.href || "") && pagar.nueva === "_blank", pagar.href);
  const msj = decodeURIComponent(String(pagar.href || "").split("?text=")[1] || "");
  cierto("el mensaje lleva los alumnos, el paquete y los dos totales de la pantalla",
    msj.includes("25 alumnos") && msj.includes(c25.tramo.nombre) && msj.includes(P.formato(c25.total)) && msj.includes(P.formato(c25.ciclo)), msj);
  cierto("debajo dice las formas de pago", /SINPE/.test(pagar.opciones) && /transferencia/.test(pagar.opciones), pagar.opciones);
  cierto("el botón no está dentro de la región viva (no se relee en cada tecla)", pagar.enRegionViva === false);
  // «Quiero mi cuenta» (la tarjeta y el cierre): el WhatsApp de Oscar con la
  // cuenta sola y sus dos precios, que salen del módulo.
  const cuenta = await page.evaluate(() => ["cuenta-pagar", "cierre-pagar"].map((id) => {
    const a = document.getElementById(id);
    return a && { href: a.getAttribute("href"), nueva: a.target, seVe: a.checkVisibility() };
  }));
  cuenta.forEach((c, i) => {
    const m = decodeURIComponent(String((c && c.href) || "").split("?text=")[1] || "");
    cierto(`«Quiero mi cuenta» ${i ? "del cierre" : "de la tarjeta"} abre el WhatsApp con la cuenta sola`,
      c && c.seVe && c.nueva === "_blank" && /^https:\/\/wa\.me\/506\d{8}\?text=/.test(c.href) &&
        m.includes(P.formato(P.INDIVIDUAL)) && m.includes(P.formato(P.anual(P.INDIVIDUAL))), JSON.stringify(c) + " " + m);
  });
  igual("lo que cuesta al día sale del precio mensual", await page.textContent("#precio-individual-dia"), P.formato(Math.round(P.INDIVIDUAL / 30)));
  igual("la portada y el cierre dicen el precio del módulo",
    await page.evaluate(() => [document.getElementById("precio-hero").textContent, document.getElementById("precio-cierre").textContent]),
    [P.formato(P.INDIVIDUAL), P.formato(P.INDIVIDUAL)]);
  await page.fill("#calc-n", "");
  cierto("sin cantidad no queda un botón con el total viejo",
    await page.evaluate(() => !document.getElementById("calc-pagar")));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await page.close();
}

const ADMIN = { id: "u-admin", full_name: "Oscar Angulo", role: "admin", is_admin: true };
const PROFE = { id: "u-kari", full_name: "Karina Rojas", role: "profesor", is_admin: false };
const ALUMNA = { id: "u-ana", full_name: "Ana Rojas", role: "alumno", is_admin: false };
const ALUMNOS = [
  { id: "a1", full_name: "Ana Rojas", email: "ana@x.com", grupo: "SJ", role: "alumno" },
  { id: "a2", full_name: "Bruno Mena", email: "bruno@x.com", grupo: "7B", role: "alumno" },
  { id: "a3", full_name: "Carla Solís", email: "carla@x.com", grupo: "7B", role: "alumno" },
  { id: "a4", full_name: "Diego Mora", email: "diego@x.com", grupo: "8A", role: "alumno" },
  { id: "a5", full_name: "Elena Vargas", email: "elena@x.com", grupo: "8A", role: "alumno" },
];
const HOY = new Date().toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
const PAQ = {
  id: "pk1", nombre: "Colegio Prueba", titular_id: "u-kari", titular_nombre: "Karina Rojas", cupos: 3, usados: 1,
  vigente_desde: HOY, vigente_hasta: "2099-12-31", precio_mensual: 16500, moneda: "CRC", notas: null,
};

async function pruebaAccesos(browser) {
  console.log("\n=== accesos.html ===");

  // Sin paquete y sin administrar, no hay nada que ver.
  {
    const { page } = await abrir(browser, "accesos.html", {
      yo: ALUMNA.id, tablas: { profiles: [ALUMNA] }, rpc: { paquetes_con_uso: [], mi_acceso: { vigente: true } },
    });
    igual("a una alumna se le dice que no es para su cuenta",
      await page.evaluate(() => document.getElementById("denegado").checkVisibility()), true);
    igual("y no se le pinta la página", await page.evaluate(() => document.getElementById("app").checkVisibility()), false);
    await page.close();
  }

  const cfgAdmin = {
    yo: ADMIN.id,
    tablas: {
      profiles: [ADMIN, PROFE, ...ALUMNOS],
      paquete_alumnos: [{ paquete_id: "pk1", alumno_id: "a1" }],
      ajustes_academia: [],
      academias: [{ id: "acad1", nombre: "Academia Norte", supervisor_id: "u-sup" }],
    },
    rpc: {
      paquetes_con_uso: [PAQ],
      acceso_resumen: { alumnos: 5, con_acceso: 1, vencidos: 0, sin_paquete: 4, exigido: false },
      paquete_guardar: "pk-nuevo",
      paquete_set_alumnos: { ok: true, total: 3, cupos: 3 },
      acceso_set_exigido: true,
      mi_acceso: { vigente: true, motivo: "equipo" },
    },
  };
  const { page, errores } = await abrir(browser, "accesos.html", cfgAdmin);
  await page.waitForSelector("#app:not(.hidden)");

  // --- crear un paquete
  await page.fill("#f-nombre", "Academia Norte");
  await page.selectOption("#f-titular", "p:u-kari");
  await page.fill("#f-cupos", "25");
  igual("con 25 cupos propone el precio del módulo", await page.inputValue("#f-precio"), String(P.cotizar(25).total));
  await page.click("#f-guardar");
  await page.waitForTimeout(200);
  const g = (await rpcs(page, "paquete_guardar"))[0];
  igual("crear manda nombre, titular, cupos y precio",
    g && [g.args.p_id, g.args.p_nombre, g.args.p_titular, g.args.p_academia, g.args.p_cupos, g.args.p_precio],
    [null, "Academia Norte", "u-kari", null, 25, P.cotizar(25).total]);

  // --- un paquete cuyo titular es una academia: viaja el id de la academia y
  // NINGÚN profesor (la base rechaza los dos a la vez).
  await page.fill("#f-nombre", "Cupos Norte");
  await page.selectOption("#f-titular", "a:acad1");
  await page.click("#f-guardar");
  await page.waitForTimeout(200);
  const ga = (await rpcs(page, "paquete_guardar"))[1];
  igual("con una academia de titular manda la academia y no un profesor",
    ga && [ga.args.p_academia, ga.args.p_titular], ["acad1", null]);

  // --- una fecha al revés no viaja
  await page.fill("#f-nombre", "Al revés");
  await page.fill("#f-desde", "2026-12-01");
  await page.fill("#f-hasta", "2026-01-01");
  await page.click("#f-guardar");
  await page.waitForTimeout(100);
  igual("una fecha final anterior a la de inicio no se manda", (await rpcs(page, "paquete_guardar")).length, 2);

  await page.close();

  // --- sumar un grupo que no cabe: el paquete tiene 3 cupos y ya están Ana,
  // Bruno y Carla; los dos de 8A dejarían 5.
  const card = 'li[data-paquete="pk1"]';
  cfgAdmin.tablas.paquete_alumnos.push({ paquete_id: "pk1", alumno_id: "a2" }, { paquete_id: "pk1", alumno_id: "a3" });

  {
    const { page } = await abrir(browser, "accesos.html", cfgAdmin);
    await page.waitForSelector("#app:not(.hidden)");
    await page.click(card + " summary");
    await page.selectOption("#grupo-pk1", "8A");
    await page.click(card + " [data-grupo]");
    await page.waitForTimeout(150);
    igual("un grupo que no cabe en los cupos no se manda", (await rpcs(page, "paquete_set_alumnos")).length, 0);
    const msg = await page.textContent(card + " [data-msg]");
    cierto("y se dice cuántos quedarían", msg.includes("3 cupos") && msg.includes("5"), msg);
    await page.close();
  }

  // --- sumar un grupo que sí cabe: se manda la UNIÓN
  cfgAdmin.tablas.paquete_alumnos = [{ paquete_id: "pk1", alumno_id: "a1" }];
  {
    const { page } = await abrir(browser, "accesos.html", cfgAdmin);
    await page.waitForSelector("#app:not(.hidden)");
    await page.click(card + " summary");
    await page.selectOption("#grupo-pk1", "7B");
    await page.click(card + " [data-grupo]");
    await page.waitForTimeout(250);
    const s = (await rpcs(page, "paquete_set_alumnos"))[0];
    igual("sumar un grupo manda el que ya estaba MÁS el grupo", s && [s.args.p_id, [...s.args.p_alumnos].sort()], ["pk1", ["a1", "a2", "a3"]]);
    const msg = await page.textContent(card + " [data-msg]");
    cierto("y el aviso se lee en la tarjeta repintada", msg.includes("Entraron 2 de 7B"), msg);

    // --- quitar a una
    await page.evaluate(() => { window.__rpc = []; });
    const x = await page.$(card + ' button[aria-label="Quitar a Ana Rojas del paquete"]');
    cierto("cada alumno trae su botón para quitarlo, con su nombre", !!x);
    if (x) {
      await x.click();
      await page.waitForTimeout(200);
      const q = (await rpcs(page, "paquete_set_alumnos"))[0];
      igual("quitarla manda la lista SIN ella", q && q.args.p_alumnos, []);
    }

    // --- el interruptor pide dos toques
    await page.evaluate(() => { window.__rpc = []; });
    await page.click("#exigir-btn");
    igual("el primer toque no enciende nada", (await rpcs(page, "acceso_set_exigido")).length, 0);
    const t = await page.textContent("#exigir-btn");
    cierto("y dice cuántos quedarían fuera", t.includes("4 alumnos"), t);
    await page.click("#exigir-btn");
    await page.waitForTimeout(150);
    const e = (await rpcs(page, "acceso_set_exigido"))[0];
    igual("el segundo lo enciende", e && e.args.p_exigido, true);
    await page.close();
  }
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));

  // --- el titular (profesor) ve su paquete pero no el formulario ni el interruptor
  {
    const { page } = await abrir(browser, "accesos.html", {
      yo: PROFE.id,
      tablas: { profiles: [PROFE, ...ALUMNOS.slice(0, 3)], paquete_alumnos: [{ paquete_id: "pk1", alumno_id: "a1" }] },
      rpc: { paquetes_con_uso: [PAQ], mi_acceso: { vigente: true, motivo: "equipo" } },
    });
    await page.waitForSelector("#app:not(.hidden)");
    igual("el titular ve su paquete", await page.$$eval("#lista > li", (l) => l.length), 1);
    igual("pero no el formulario ni el interruptor",
      await page.evaluate(() => [document.getElementById("zona-form").checkVisibility(), document.getElementById("zona-exigir").checkVisibility()]),
      [false, false]);
    igual("y no pide el resumen de administración", (await rpcs(page, "acceso_resumen")).length, 0);
    await page.close();
  }
}

/* El supervisor reparte los cupos de SU academia, y solo entre sus miembros.
   Ve más alumnos que esos (la RLS le deja ver también a otros bajo su
   coordinación), así que el selector tiene que recortar: si no, le ofrecería a
   alguien que la base va a rechazar. */
async function pruebaAcademia(browser) {
  console.log("\n=== accesos.html · un paquete de academia ===");
  const SUP = { id: "u-sup", full_name: "Sara Supervisora", role: "profesor", is_admin: false, es_supervisor: true };
  const PAQA = {
    id: "pka", nombre: "Academia Norte 2026", titular_id: null, titular_nombre: null,
    academia_id: "acad1", academia_nombre: "Academia Norte", academia_supervisor_id: "u-sup",
    academia_supervisor_nombre: "Sara Supervisora", cupos: 10, usados: 1,
    vigente_desde: HOY, vigente_hasta: "2099-12-31", precio_mensual: null, moneda: "CRC", notas: null,
  };
  const { page, errores } = await abrir(browser, "accesos.html", {
    yo: SUP.id,
    tablas: {
      profiles: [SUP, ...ALUMNOS],
      paquete_alumnos: [{ paquete_id: "pka", alumno_id: "a1" }],
      // Miembros: Ana, Bruno y Diego. Carla (7B) y Elena (8A) no.
      academia_miembros: ["a1", "a2", "a4"].map((id) => ({ academia_id: "acad1", persona_id: id })),
    },
    rpc: { paquetes_con_uso: [PAQA], paquete_set_alumnos: { ok: true, total: 2, cupos: 10 }, mi_acceso: { vigente: true, motivo: "equipo" } },
  });
  await page.waitForSelector("#app:not(.hidden)");
  const card = 'li[data-paquete="pka"]';
  const t = await page.textContent(card);
  cierto("la tarjeta dice de qué academia es y quién la reparte", t.includes("Academia Norte") && t.includes("Sara Supervisora"), t);
  igual("no se le pinta el formulario de administración", await page.evaluate(() => document.getElementById("zona-form").checkVisibility()), false);
  await page.click(card + " summary");
  const ofrecidos = await page.$$eval(card + " select[aria-label='Alumno para sumar'] option", (os) => os.map((o) => o.value).filter(Boolean));
  igual("para sumar solo le ofrece a los miembros que faltan", ofrecidos.sort(), ["a2", "a4"]);
  await page.selectOption("#grupo-pka", "7B");
  await page.click(card + " [data-grupo]");
  await page.waitForTimeout(250);
  const s = (await rpcs(page, "paquete_set_alumnos"))[0];
  igual("sumar 7B manda la unión con SOLO el miembro de ese grupo (Carla no es de la academia)",
    s && [...s.args.p_alumnos].sort(), ["a1", "a2"]);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await page.close();
}

async function pruebaControl(browser) {
  console.log("\n=== El control de acceso, en una página de la Academia (logros.html) ===");
  const base = (mi) => ({
    yo: ALUMNA.id,
    tablas: { profiles: [ALUMNA], ajustes_academia: [{ clave: "whatsapp_consultas", valor: "8309-2291" }] },
    rpc: { mi_acceso: mi },
  });
  const vis = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);

  {
    const { page } = await abrir(browser, "logros.html", base({ vigente: false, motivo: "vencido", exigido: true, hasta: "2026-09-01" }));
    await page.waitForTimeout(400);
    igual("con el acceso vencido se tapa la página", await vis(page, "#main-content"), false);
    igual("y se ve el aviso", await vis(page, "#acceso-aviso"), true);
    const t = await page.textContent("#acceso-aviso");
    cierto("que dice cuándo venció", t.includes("venció el"), t);
    const wa = await page.getAttribute("#acceso-aviso a[href*='wa.me']", "href");
    cierto("y a dónde escribir, con el 506 delante", !!wa && wa.startsWith("https://wa.me/50683092291"), wa);
    igual("el foco va al título del aviso", await page.evaluate(() => document.activeElement && document.activeElement.tagName), "H1");
    await page.close();
  }
  {
    /* El 8/12 un alumno de CCDR San José veía el WhatsApp general (el de
       ADAPZ) aunque su academia tenía el suyo: manda el de SU academia,
       que contesta mi_whatsapp_de_contacto(). */
    const cfg = base({ vigente: false, motivo: "vencido", exigido: true, hasta: "2026-09-01" });
    cfg.rpc.mi_whatsapp_de_contacto = "50684554870";
    const { page } = await abrir(browser, "logros.html", cfg);
    await page.waitForTimeout(400);
    const wa = await page.getAttribute("#acceso-aviso a[href*='wa.me']", "href");
    cierto("con número de su academia, se escribe a ese y no al general", !!wa && wa.startsWith("https://wa.me/50684554870"), wa);
    const t = await page.textContent("#acceso-aviso");
    cierto("y fuera de los paquetes con costo no sale el costo ni el SINPE", !t.includes("SINPE") && !t.includes("₡"), t);
    await page.close();
  }
  {
    /* El 16/12 se vencieron los 51 de CCDR San José (y UNED, Campeones
       Colegiales, particulares) y cada uno tenía que preguntar cuánto era y
       cómo pagar: el aviso lo dice, solo a los de PAQUETES_CON_COSTO. El
       comprobante va al número del SINPE aunque su academia tenga otro. */
    const cfg = base({ vigente: false, motivo: "vencido", exigido: true, hasta: "2026-12-15", paquete: "UNED 2026" });
    cfg.rpc.mi_whatsapp_de_contacto = "50687253635";
    const { page } = await abrir(browser, "logros.html", cfg);
    await page.waitForTimeout(400);
    const t = await page.textContent("#acceso-aviso");
    cierto("a un paquete con costo el aviso le dice el costo al año y por mes", t.includes("₡20.000 al año") && t.includes("₡3.000 por mes"), t);
    cierto("adónde pagar por SINPE Móvil", t.includes("SINPE Móvil al 8309-2291"), t);
    cierto("y que el comprobante va a ese mismo número", t.includes("envía el comprobante por WhatsApp a ese mismo número") && t.includes("habilitar tu cuenta"), t);
    const wa = await page.getAttribute("#acceso-aviso a[href*='wa.me']", "href");
    cierto("con el enlace al WhatsApp del comprobante", !!wa && wa.startsWith("https://wa.me/50683092291?text=") && decodeURIComponent(wa).includes("comprobante"), wa);
    await page.close();
  }
  {
    // La franja del panel, ya vencido y cuando está por vencer: lo mismo.
    const cfg = base({ vigente: false, motivo: "vencido", exigido: true, hasta: "2026-12-15", paquete: "CCDR San José 2026" });
    const { page } = await abrir(browser, "clases.html", cfg);
    await page.waitForTimeout(600);
    const t = (await page.textContent("#acceso-franja").catch(() => "")) || "";
    cierto("en el panel, la franja de vencido dice el costo y el SINPE", t.includes("₡20.000") && t.includes("8309-2291"), t);
    await page.close();
  }
  {
    const cfg = base({ vigente: true, motivo: "paquete", exigido: true, hasta: "2099-01-01", dias: 3, paquete: "Campeones Colegiales Finales 2026" });
    const { page } = await abrir(browser, "clases.html", cfg);
    await page.waitForTimeout(600);
    const t = (await page.textContent("#acceso-franja").catch(() => "")) || "";
    cierto("y la de «vence pronto» también", t.includes("vence") && t.includes("₡3.000 por mes"), t);
    await page.close();
  }
  {
    /* Quien no ve: la franja nacía como región viva ya llena y el lector no
       la leía; los alumnos ciegos de ADAES no se enteraban de que se les
       acabó el plan. Con la cuenta ciega el foco va al título del aviso. */
    const cfg = base({ vigente: false, motivo: "vencido", exigido: true, hasta: "2027-02-15", paquete: "ADAES 2026" });
    cfg.tablas.vision_personas = [{ persona_id: ALUMNA.id, vision: "ciego" }];
    const { page } = await abrir(browser, "clases.html", cfg);
    await page.waitForTimeout(900);
    const foco = await page.evaluate(() => {
      const e = document.activeElement;
      return { id: e && e.id, tag: e && e.tagName, texto: e && e.textContent, ciego: document.documentElement.classList.contains("modo-ciego") };
    });
    igual("con la cuenta ciega, el panel es el adaptado", foco.ciego, true);
    igual("y el foco va al título del aviso de acceso", [foco.tag, foco.id], ["H2", "acceso-franja-titulo"]);
    cierto("que dice entero que el acceso venció", (foco.texto || "").includes("venció el 15 de febrero de 2027"), foco.texto);
    igual("la franja es una sección nombrada por ese título (se llega con la H)",
      await page.evaluate(() => { const f = document.getElementById("acceso-franja"); return f && f.tagName + "|" + f.getAttribute("aria-labelledby"); }),
      "SECTION|acceso-franja-titulo");
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(900);
    igual("un acceso vencido se lee cada vez que vuelve al panel",
      await page.evaluate(() => document.activeElement && document.activeElement.id), "acceso-franja-titulo");
    await page.close();
  }
  {
    // «Vence pronto», con la cuenta ciega: una vez al día, no cada vez.
    const cfg = base({ vigente: true, motivo: "paquete", exigido: true, hasta: "2027-02-15", dias: 3, paquete: "ADAES 2026" });
    cfg.tablas.vision_personas = [{ persona_id: ALUMNA.id, vision: "ciego" }];
    const { page } = await abrir(browser, "clases.html", cfg);
    await page.waitForTimeout(900);
    igual("con la cuenta ciega, el «vence pronto» se lee al abrir el panel",
      await page.evaluate(() => document.activeElement && document.activeElement.id), "acceso-franja-titulo");
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(900);
    const otraVez = await page.evaluate(() => ({ foco: document.activeElement && document.activeElement.id, franja: !!document.getElementById("acceso-franja") }));
    igual("y al volver el mismo día la franja sigue, pero no le quita el foco otra vez", [otraVez.franja, otraVez.foco === "acceso-franja-titulo"], [true, false]);
    await page.close();
  }
  {
    // Sin la cuenta ciega, la franja no mueve el foco.
    const cfg = base({ vigente: false, motivo: "vencido", exigido: true, hasta: "2027-02-15", paquete: "ADAES 2026" });
    const { page } = await abrir(browser, "clases.html", cfg);
    await page.waitForTimeout(900);
    const r = await page.evaluate(() => ({ franja: !!document.getElementById("acceso-franja"), foco: document.activeElement && document.activeElement.id }));
    igual("sin la cuenta ciega se pinta la franja y el foco no se mueve", [r.franja, r.foco === "acceso-franja-titulo"], [true, false]);
    await page.close();
  }
  {
    // Otro paquete (aunque sea de San José, como la extensión) no lo ve.
    const cfg = base({ vigente: true, motivo: "paquete", exigido: true, hasta: "2099-01-01", dias: 3, paquete: "CCDR San José 2026 · extensión" });
    cfg.rpc.mi_whatsapp_de_contacto = "50683092291";
    const { page } = await abrir(browser, "clases.html", cfg);
    await page.waitForTimeout(600);
    const t = (await page.textContent("#acceso-franja").catch(() => "")) || "";
    cierto("un paquete que no está en la lista se queda con el «escríbenos»", t.includes("vence") && !t.includes("₡") && !t.includes("SINPE"), t);
    await page.close();
  }
  {
    const { page } = await abrir(browser, "logros.html", base({ vigente: true, motivo: "paquete", exigido: true, hasta: "2099-01-01", dias: 3 }));
    await page.waitForTimeout(400);
    igual("con acceso vigente no se tapa nada", await vis(page, "#acceso-aviso"), false);
    igual("y fuera del panel tampoco se pinta la franja de «vence pronto»", await vis(page, "#acceso-franja"), false);
    await page.close();
  }
  {
    const { page } = await abrir(browser, "logros.html", base({ __error: "function mi_acceso() does not exist" }));
    await page.waitForTimeout(400);
    igual("si la consulta falla, NO se tapa (no se deja fuera a quien pagó)", await vis(page, "#acceso-aviso"), false);
    await page.close();
  }
  {
    /* Lo que se recuerda (ver «Lo que cada página pedía de nuevo» en
       docs/decisiones/sitio-e-infraestructura.md): la pregunta iba en cada
       página, unas 500 veces por hora en la hora pico en que la base se
       saturó. Un «sí» vale 5 minutos en esta pestaña; un «no», nunca. */
    const { page } = await abrir(browser, "logros.html", base({ vigente: true, motivo: "equipo" }));
    await page.waitForTimeout(300);
    igual("la primera página pregunta el acceso", (await rpcs(page, "mi_acceso")).length, 1);
    await page.goto(BASE + "/logros.html", { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    igual("con un «sí», la página siguiente de la misma pestaña no vuelve a preguntar", (await rpcs(page, "mi_acceso")).length, 0);
    igual("y deja AccesoVigente igual que si hubiera preguntado", await page.evaluate(() => window.AccesoVigente && window.AccesoVigente.vigente), true);
    await page.evaluate(() => {
      const g = JSON.parse(sessionStorage.getItem("acceso_vigente_v1"));
      g.t = Date.now() - 6 * 60 * 1000;
      sessionStorage.setItem("acceso_vigente_v1", JSON.stringify(g));
    });
    await page.goto(BASE + "/logros.html", { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    igual("pasados cinco minutos, vuelve a preguntar", (await rpcs(page, "mi_acceso")).length, 1);
    await page.evaluate(() => {
      const g = JSON.parse(sessionStorage.getItem("acceso_vigente_v1"));
      g.uid = "otra-cuenta";
      sessionStorage.setItem("acceso_vigente_v1", JSON.stringify(g));
    });
    await page.goto(BASE + "/logros.html", { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    igual("y el «sí» de otra cuenta no sirve", (await rpcs(page, "mi_acceso")).length, 1);
    await page.close();
  }
  {
    const { page } = await abrir(browser, "logros.html", base({ vigente: false, motivo: "vencido", exigido: true, hasta: "2026-09-01" }));
    await page.waitForTimeout(300);
    await page.goto(BASE + "/logros.html", { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    igual("un «no» no se recuerda: la página siguiente vuelve a preguntar (quien acaba de pagar entra enseguida)",
      (await rpcs(page, "mi_acceso")).length, 1);
    await page.close();
  }
  {
    // Una respuesta sin la forma esperada (un doble de otra prueba devuelve
    // un arreglo vacío) tampoco es un «no»: así fue como se encontró.
    const { page } = await abrir(browser, "logros.html", base([]));
    await page.waitForTimeout(400);
    igual("una respuesta sin `vigente` tampoco tapa", await vis(page, "#acceso-aviso"), false);
    await page.close();
  }
}

(async () => {
  pruebaModulo();
  pruebaCabeceras();
  if (process.argv.includes("--sin-navegador")) return terminar();
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  try {
    await pruebaPrecios(browser);
    await pruebaAccesos(browser);
    await pruebaAcademia(browser);
    await pruebaControl(browser);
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
