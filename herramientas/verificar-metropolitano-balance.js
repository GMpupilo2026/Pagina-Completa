#!/usr/bin/env node
/* El balance del Metropolitano en metropolitano-inscritos.html: ingresos,
 * gastos, el saldo y los gastos e ingresos anotados a mano.
 *
 * Con un doble de la base: tres inscripciones (dos verificadas, una con el IVA,
 * y una por revisar), el tipo de cambio en ₡500 y la tabla
 * metropolitano_movimientos en memoria. Comprueba:
 *   - lo automático: lo cobrado y verificado entra; los premios de los cuatro
 *     torneos y el IVA salen; los árbitros salen con sus honorarios (₡180 000
 *     el nacional, $250 el extranjero) y las comidas de Angie (el almuerzo a
 *     todos; desayuno y cena a los extranjeros), Jean Quesada sin honorario
 *     pero con su almuerzo, el árbitro principal (por su ID FIDE) con sus
 *     ₡800 000 y las tres comidas, y el que no dice de dónde
 *     viene se juzga por el país donde vive; lo por revisar no cuenta en el saldo, solo en la
 *     línea de «si se verifican»;
 *   - el saldo en rojo con «Faltan $X» escrito, y en verde con «Cubierto»;
 *   - anotar un gasto en colones lo guarda con el tipo de cambio y lo pasa a
 *     dólares; anotar un ingreso en dólares; borrar pide confirmación;
 *   - lo escrito por la persona va como texto.
 *
 * Ver «El balance del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-balance.js   (con el sitio en BASE_URL o en el 8777)
 */
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

const ins = (o) => Object.assign({
  estado: "activa", rol: "jugador", sexo: "m", nombre: "Ana", apellidos: "Mora", documento_tipo: "cedula", documento: "1", correo: "a@b.cr",
  nacimiento: "1990-01-01", pais_residencia: "Costa Rica", nacionalidad: "Costa Rica", provincia: "San José", canton: "Escazú",
  torneos: ["B"], clasico: "B", comidas: [], condicion: [], titulo: null, elo_estandar: 1500, fide_id: null, sin_fide: true,
  monto_usd: 0, iva_usd: 0, pago_estado: "verificado", creado: "2026-12-01T15:00:00Z", foto: "f.jpg", acepta_publicidad: false,
}, o);
const INSCRIPCIONES = [
  ins({ id: "i1", numero: 1, monto_usd: 100 }),
  ins({ id: "i2", numero: 2, nombre: "Luis", torneos: ["A"], clasico: "A", monto_usd: 113, iva_usd: 13 }),
  ins({ id: "i3", numero: 3, nombre: "Eva", sexo: "f", monto_usd: 50, pago_estado: "por_revisar" }),
  ins({ id: "i4", numero: 4, nombre: "Rita", rol: "arbitro", torneos: [], clasico: null, origen: "cr" }),
  ins({ id: "i5", numero: 5, nombre: "Hugo", rol: "arbitro", torneos: [], clasico: null, origen: "fuera", pais_residencia: "Honduras" }),
  ins({ id: "i6", numero: 6, nombre: "Iris", rol: "arbitro", torneos: [], clasico: null, pais_residencia: "Panamá" }),
  // Jean Carlo Quesada entra sin cobrar: sin honorario, con el almuerzo.
  ins({ id: "8a92d189-a688-41a8-846d-342fdf1131e4", numero: 7, nombre: "Jean Carlo", apellidos: "Quesada Arauz", rol: "arbitro", torneos: [], clasico: null, origen: "cr" }),
  // El árbitro principal (por su ID FIDE): ₡800 000 y las tres comidas de cada día.
  ins({ id: "i8", numero: 8, nombre: "Oscar", apellidos: "Angulo Cubero", rol: "arbitro", torneos: [], clasico: null, origen: "cr", fide_id: "6501435", sin_fide: false }),
];
// Los árbitros a ₡500 el dólar: 1 nacional que cobra (₡180 000 = $360), 1 que
// no cobra (Jean), 2 extranjeros ($500) y el principal (₡800 000 = $1600); 5 × 5 almuerzos × ₡3000 = $150;
// a los 2 extranjeros y al principal, 5 desayunos × ₡2500 y 4 cenas × ₡3000 = $147.
const ARBITROS = 360 + 500 + 1600 + 150 + 147;
// Los premios de las bases: A 2200, B 1350, U14 610, Blitz 900.
const PREMIOS = 2200 + 1350 + 610 + 900;
const FIJOS = PREMIOS + ARBITROS;

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const json = (r, cuerpo, status) => r.fulfill({ status: status || 200, contentType: "application/json", body: JSON.stringify(cuerpo) });
    const p = await ctx.newPage();
    const errores = []; p.on("pageerror", (e) => errores.push(e.message));
    const movs = []; let sig = 1; const insertados = [];
    await p.route("**/rest/v1/**", (r) => json(r, []));
    await p.route("**/rest/v1/profiles**", (r) => json(r, { is_admin: true }));
    await p.route("**/rest/v1/metropolitano_inscripciones**", (r) => json(r, INSCRIPCIONES));
    await p.route("**/rest/v1/rpc/metropolitano_tipo_cambio", (r) => json(r, { venta: 500, fecha: "2026-12-10" }));
    await p.route("**/rest/v1/metropolitano_movimientos**", (r) => {
      const q = r.request();
      if (q.method() === "POST") {
        const fila = JSON.parse(q.postData()); insertados.push(fila);
        movs.push(Object.assign({ id: sig++ }, fila)); return json(r, [], 201);
      }
      if (q.method() === "DELETE") {
        const id = Number((/id=eq\.(\d+)/.exec(q.url()) || [])[1]);
        const i = movs.findIndex((m) => m.id === id); if (i >= 0) movs.splice(i, 1);
        return r.fulfill({ status: 204, body: "" });
      }
      return json(r, movs);
    });
    await p.goto(BASE + "/metropolitano-inscritos.html");
    await p.locator("#balance [data-balance]").waitFor({ timeout: 15000 });
    const saldo = () => p.locator("#balance [data-balance]");
    const txt = async () => (await p.textContent("#balance")).replace(/\s+/g, " ");

    console.log("   Lo automático");
    let t = await txt();
    cierto("ingresos: lo cobrado y verificado ($213.00), sin lo por revisar", /Ingresos\$213\.00/.test(t), t);
    cierto("gastos: los premios, los árbitros y el IVA ($" + (FIJOS + 13) + ".00)", t.includes("Gastos$" + (FIJOS + 13) + ".00"), t);
    cierto("los honorarios de los árbitros, cada uno en su moneda", t.includes("1 árbitro nacional × ₡180") && t.includes("$360.00") && t.includes("2 árbitros extranjeros × $250.00") && t.includes("$500.00"), t);
    cierto("los almuerzos de Angie para todos los árbitros", t.includes("Almuerzos de Angie para 5 árbitros: 5 días × ₡3") && t.includes("$150.00"), t);
    cierto("Jean Quesada no cobra honorario y se dice", t.includes("Sin cobrar (solo las comidas): Jean Carlo Quesada Arauz"), t);
    cierto("el árbitro principal, con su honorario propio y no como nacional", t.includes("Árbitro principal (Oscar Angulo Cubero) × ₡800") && t.includes("$1600.00") && t.includes("1 árbitro nacional ×"), t);
    cierto("desayunos y cenas para los extranjeros y el principal", t.includes("Desayunos y cenas de Angie para 2 árbitros extranjeros y el árbitro principal: 5 desayunos × ₡2") && t.includes("4 cenas") && t.includes("$147.00"), t);
    const falta = FIJOS + 13 - 213;
    igual("el saldo, en rojo", await saldo().getAttribute("data-balance"), "faltan");
    cierto("y dice cuánto falta, escrito", t.includes("Faltan $" + falta + ".00 para cubrirlo todo"), t);
    cierto("lo por revisar se dice aparte", t.includes("Si se verifica el pago por revisar ($50.00 sin el IVA), el saldo quedaría en −$" + (falta - 50) + ".00"), t);
    const rojo = await saldo().evaluate((e) => getComputedStyle(e).backgroundColor);
    cierto("el fondo del saldo es rojo de verdad", /rgb\(254, 226, 226\)/.test(rojo), rojo);

    console.log("   Anotar a mano");
    await p.selectOption("#bal-tipo", "gasto");
    await p.fill("#bal-concepto", "Albergue <b>Estadio</b>");
    await p.fill("#bal-monto", "50000");
    await p.selectOption("#bal-moneda", "CRC");
    cierto("en colones avisa el tipo de cambio de hoy", /₡500 por dólar/.test(await txt()));
    await p.click("#balance button[type=submit]");
    await p.waitForFunction((g) => document.getElementById("balance").textContent.replace(/\s+/g, " ").includes(g), "Gastos$" + (FIJOS + 113) + ".00", { timeout: 5000 }).catch(() => {});
    igual("se guarda con la moneda y el tipo de cambio", insertados.map((f) => [f.tipo, f.monto, f.moneda, f.tipo_cambio]), [["gasto", 50000, "CRC", 500]]);
    t = await txt();
    cierto("₡50 000 a ₡500 suman $100 a los gastos", t.includes("Gastos$" + (FIJOS + 113) + ".00"), t);
    cierto("lo escrito va como texto", (await p.locator("#balance b").count()) === 0 && t.includes("Albergue <b>Estadio</b>"));

    await p.selectOption("#bal-tipo", "ingreso");
    cierto("el botón dice lo que hace", (await p.textContent("#balance button[type=submit]")).trim() === "Anotar el ingreso");
    await p.fill("#bal-concepto", "Patrocinio");
    await p.fill("#bal-monto", "8000");
    await p.selectOption("#bal-moneda", "USD");
    await p.click("#balance button[type=submit]");
    await p.waitForFunction(() => document.querySelector("#balance [data-balance]").dataset.balance === "cubierto", null, { timeout: 5000 }).catch(() => {});
    igual("con el patrocinio, el saldo en verde", await saldo().getAttribute("data-balance"), "cubierto");
    const sobra = 8213 - (FIJOS + 113);
    t = await txt();
    cierto("y dice «Cubierto» con lo que sobra", t.includes("✓ Cubierto: sobran $" + sobra + ".00"), t);
    igual("el ingreso en dólares va sin tipo de cambio", insertados[1].tipo_cambio, null);

    console.log("   Borrar");
    await p.click("#balance summary");
    await p.click('#balance button[aria-label="Borrar «Patrocinio»"]');
    await p.locator("dialog [data-avisos-aceptar]").click();
    await p.waitForFunction(() => document.querySelector("#balance [data-balance]").dataset.balance === "faltan", null, { timeout: 5000 }).catch(() => {});
    igual("borrar pide confirmación y lo quita", movs.map((m) => m.concepto), ["Albergue <b>Estadio</b>"]);
    igual("sin errores en la página", errores, []);
  } finally { await nav.close(); }
  if (fallas) { console.log("\n✗ " + fallas + " fallas"); process.exit(1); }
  console.log("\n✓ El balance del Metropolitano está bien");
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
