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
 *   - lo escrito por la persona va como texto;
 *   - cada ficha dice, en pequeño, el dinero de su área (pedido del dueño,
 *     19/12/2026): lo invertido en árbitros, lo recaudado en parqueo, lo
 *     cobrado por cada torneo, lo por revisar…;
 *   - las fichas «Proveedores» y «Limpieza» (metropolitano_proveedores en
 *     memoria): agregar uno lo guarda con su área, su moneda y su tipo de
 *     cambio; el puesto pagado entra al balance como ingreso y la limpieza sale
 *     como gasto; marcarla pagada lo guarda;
 *   - «Limpieza, control y orden»: las horas y el pago por hora de cada
 *     persona dan el monto, y el rol de cada día se arma de esas horas.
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
  ins({ id: "i1", numero: 1, monto_usd: 100, parqueo: true, parqueo_usd: 6, tipo_cambio: 500, placa: "ABC123", parqueo_dias: ["2026-12-26", "2026-12-27"] }),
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
// Un monto en colones como lo escribe la página, con el espacio normal.
const mil = (n) => n.toLocaleString("es-CR").replace(/\s/g, " ");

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
    const provs = []; let sigProv = 1; const provInsertados = []; const provCambios = [];
    await p.route("**/rest/v1/metropolitano_proveedores**", (r) => {
      const q = r.request();
      if (q.method() === "POST") { const fila = JSON.parse(q.postData()); provInsertados.push(fila); provs.push(Object.assign({ id: sigProv++ }, fila)); return json(r, [], 201); }
      const id = Number((/id=eq\.(\d+)/.exec(q.url()) || [])[1]);
      if (q.method() === "PATCH") { const cambio = JSON.parse(q.postData()); provCambios.push([id, cambio]); Object.assign(provs.find((f) => f.id === id) || {}, cambio); return r.fulfill({ status: 204, body: "" }); }
      if (q.method() === "DELETE") { const i = provs.findIndex((f) => f.id === id); if (i >= 0) provs.splice(i, 1); return r.fulfill({ status: 204, body: "" }); }
      return json(r, provs);
    });
    await p.goto(BASE + "/metropolitano-inscritos.html");
    await p.locator("#balance [data-balance]").waitFor({ timeout: 15000 });
    const saldo = () => p.locator("#balance [data-balance]");
    const txt = async () => (await p.textContent("#balance")).replace(/\s+/g, " ");

    console.log("   Lo automático");
    let t = await txt();
    cierto("ingresos: lo cobrado y verificado ($213.00), sin lo por revisar", /Ingresos\$213\.00/.test(t), t);
    cierto("las tres cifras, también en colones", t.includes("Ingresos$213.00₡106 500") && t.includes("Gastos$" + (FIJOS + 13) + ".00₡" + mil((FIJOS + 13) * 500)) && t.includes("Saldo−$" + (FIJOS - 200) + ".00−₡" + mil((FIJOS - 200) * 500)), t);
    cierto("gastos: los premios, los árbitros y el IVA ($" + (FIJOS + 13) + ".00)", t.includes("Gastos$" + (FIJOS + 13) + ".00"), t);
    cierto("los honorarios de los árbitros, cada uno en su moneda", t.includes("1 árbitro nacional × ₡180") && t.includes("$360.00") && t.includes("2 árbitros extranjeros × $250.00") && t.includes("$500.00"), t);
    cierto("los almuerzos de Angie para todos los árbitros", t.includes("Almuerzos de Angie para 5 árbitros: 5 días × ₡3") && t.includes("$150.00"), t);
    cierto("Jean Quesada no cobra honorario y se dice", t.includes("Sin cobrar (solo las comidas): Jean Carlo Quesada Arauz"), t);
    cierto("el árbitro principal, con su honorario propio y no como nacional", t.includes("Árbitro principal (Oscar Angulo Cubero) × ₡800") && t.includes("$1600.00") && t.includes("1 árbitro nacional ×"), t);
    cierto("desayunos y cenas para los extranjeros y el principal", t.includes("Desayunos y cenas de Angie para 2 árbitros extranjeros y el árbitro principal: 5 desayunos × ₡2") && t.includes("4 cenas") && t.includes("$147.00"), t);
    const falta = FIJOS + 13 - 213;
    igual("el saldo, en rojo", await saldo().getAttribute("data-balance"), "faltan");
    cierto("y dice cuánto falta, escrito", t.includes("Faltan $" + falta + ".00 (₡" + mil(falta * 500) + ") para cubrirlo todo"), t);
    cierto("lo por revisar se dice aparte", t.includes("Si se verifica el pago por revisar: $50.00 (₡25 000) sin el IVA, el saldo quedaría en −$" + (falta - 50) + ".00 (−₡" + mil((falta - 50) * 500) + ")"), t);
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
    cierto("y dice «Cubierto» con lo que sobra", t.includes("✓ Cubierto: sobran $" + sobra + ".00 (₡" + mil(sobra * 500) + ")"), t);
    igual("el ingreso en dólares va sin tipo de cambio", insertados[1].tipo_cambio, null);

    console.log("   Borrar");
    await p.click("#balance summary");
    await p.click('#balance button[aria-label="Borrar «Patrocinio»"]');
    await p.locator("dialog [data-avisos-aceptar]").click();
    await p.waitForFunction(() => document.querySelector("#balance [data-balance]").dataset.balance === "faltan", null, { timeout: 5000 }).catch(() => {});
    igual("borrar pide confirmación y lo quita", movs.map((m) => m.concepto), ["Albergue <b>Estadio</b>"]);

    console.log("   El dinero de cada ficha");
    const plata = async (k) => (await p.textContent('#cifras [data-plata="' + k + '"]')).replace(/\s/g, " ");
    igual("árbitros: lo invertido (honorarios y comidas, lo mismo que el balance)", await plata("Árbitros"), "Invertido $" + ARBITROS + ".00 (₡" + mil(ARBITROS * 500) + ") (honorarios y comidas)");
    igual("parqueo: el monto en colones es ₡3 000", await plata("Con parqueo"), "Recaudado en parqueo $6.00 (₡3 000)");
    igual("pagos por revisar: cuánto falta revisar", await plata("Pagos por revisar"), "Por revisar $50.00 (₡25 000)");
    igual("cobrado y verificado: el IVA que trae y lo por revisar", await plata("Cobrado y verificado"), "Incluye $13.00 (₡6 500) de IVA (de Hacienda) · por revisar $50.00 (₡25 000)");
    igual("y su cifra grande, también en colones", (await p.textContent('#cifras [data-crc="Cobrado y verificado"]')).replace(/\s/g, " "), "₡106 500");
    igual("cada torneo: lo cobrado por sus inscripciones (sin el parqueo) y lo por revisar", [await plata("Metropolitano A"), await plata("Metropolitano B")],
      ["Inscripciones cobradas $100.00 (₡50 000)", "Inscripciones cobradas $94.00 (₡47 000) · por revisar $50.00 (₡25 000)"]);
    igual("inscritos: lo cobrado y lo por revisar", await plata("Inscritos"), "Cobrado $213.00 (₡106 500) · por revisar $50.00 (₡25 000)");
    igual("sin ID FIDE: solo los jugadores, no los árbitros sin ID", await p.textContent('#cifras [data-ficha="Jugadores sin ID FIDE"] p:nth-of-type(2)'), "3");
    igual("lo que no mueve dinero no dice monto", await p.locator('#cifras [data-plata="Pidieron su enlace"]').count(), 0);

    console.log("   Proveedores y limpieza");
    await p.click('#cifras [data-abre-ventana="proveedores"]');
    await p.locator("#proveedores-form").waitFor({ state: "visible", timeout: 5000 });
    cierto("la ficha «Proveedores» abre su ventana", await p.evaluate(() => document.getElementById("proveedores-ventana").matches(":modal")));
    await p.fill("#proveedores-nombre", "Café <i>Rey</i>");
    await p.fill("#proveedores-detalle", "Café y repostería");
    await p.fill("#proveedores-monto", "20000");
    await p.selectOption("#proveedores-moneda", "CRC");
    await p.check("#proveedores-pagado");
    await p.click("#proveedores-agregar");
    await p.waitForFunction(() => document.querySelectorAll("#proveedores-filas tr[data-proveedor]").length === 1, null, { timeout: 5000 });
    igual("agregar el proveedor guarda su área, lo que vende, el monto en colones con el tipo de cambio y si pagó",
      provInsertados.map((f) => [f.area, f.nombre, f.detalle, f.monto, f.moneda, f.tipo_cambio, f.pagado]), [["proveedor", "Café <i>Rey</i>", "Café y repostería", 20000, "CRC", 500, true]]);
    cierto("lo escrito va como texto", (await p.locator("#proveedores i").count()) === 0 && (await p.textContent("#proveedores-filas")).includes("Café <i>Rey</i>"));
    cierto("la lista dice el monto en colones y en dólares", /₡20\s000 \(\$40\.00\)/.test(await p.textContent("#proveedores-filas")), await p.textContent("#proveedores-filas"));
    await p.click("#proveedores-cerrar");
    await p.waitForFunction(() => document.getElementById("balance").textContent.replace(/\s+/g, " ").includes("Ingresos$253.00"), null, { timeout: 5000 }).catch(() => {});
    t = await txt();
    cierto("el puesto pagado entra al balance como ingreso ($213 + $40)", t.includes("Ingresos$253.00"), t);
    igual("y la ficha dice lo cobrado por los puestos", await plata("Proveedores"), "Puestos: cobrado $40.00 (₡20 000)");

    await p.click('#cifras [data-abre-ventana="limpieza"]');
    await p.locator("#limpieza-form").waitFor({ state: "visible", timeout: 5000 });
    igual("la ventana se llama «Limpieza, control y orden»", (await p.textContent("#limpieza-titulo")).replace("🧹", "").trim(), "Limpieza, control y orden");
    await p.fill("#limpieza-nombre", "Limpiezas Sol");
    await p.fill("#limpieza-detalle", "La sala y los baños");
    await p.fill("#limpieza-monto", "10");
    await p.selectOption("#limpieza-moneda", "USD");
    await p.click("#limpieza-agregar");
    await p.waitForFunction(() => document.querySelectorAll("#limpieza-filas tr[data-proveedor]").length === 1, null, { timeout: 5000 });
    igual("la persona se guarda en su área con lo que gana por hora, todavía sin horas", provInsertados.slice(1).map((f) => [f.area, f.monto, f.tarifa_hora, f.moneda, f.tipo_cambio, f.pagado]), [["limpieza", 0, 10, "USD", null, false]]);

    console.log("   Horas y pago");
    await p.click("#prov-horas-2");
    igual("el foco va al pago por hora, con lo que ya tenía", [await p.evaluate(() => document.activeElement.id), await p.inputValue("#prov-horas-2-tarifa")], ["prov-horas-2-tarifa", "10"]);
    cierto("un día que no trabaja no deja poner horas", await p.isDisabled("#prov-horas-2-de-2"));
    await p.check("#prov-horas-2-trabaja-2");
    await p.fill("#prov-horas-2-de-2", "08:00");
    await p.click("#prov-horas-2-form button[type=submit]");
    await p.waitForTimeout(200);
    igual("sin la hora de salida no guarda", provCambios, []);
    await p.fill("#prov-horas-2-a-2", "07:00");
    await p.click("#prov-horas-2-form button[type=submit]");
    await p.waitForTimeout(200);
    igual("con la salida antes de la entrada, tampoco", provCambios, []);
    await p.fill("#prov-horas-2-a-2", "17:30");
    await p.check("#prov-horas-2-almuerzo-2");
    await p.check("#prov-horas-2-trabaja-3");
    await p.fill("#prov-horas-2-de-3", "13:00"); await p.fill("#prov-horas-2-a-3", "13:30");
    await p.selectOption("#prov-horas-2-puesto-3", "control");
    await p.check("#prov-horas-2-trabaja-4"); await p.selectOption("#prov-horas-2-puesto-4", "control");
    igual("la cuenta se ve antes de guardar", (await p.textContent("#prov-horas-2-total")).replace(/\s/g, " "), "10 horas × $10.00 = $100.00");
    await p.click("#prov-horas-2-form button[type=submit]");
    await p.locator("#prov-horas-2-form").waitFor({ state: "detached", timeout: 5000 });
    igual("guarda los turnos, la tarifa y el monto juntos", provCambios.splice(0), [[2, { turnos: [
      { dia: "2026-12-26", de: "08:00", a: "17:30", puesto: "limpieza", almuerzo: true }, { dia: "2026-12-27", de: "13:00", a: "13:30", puesto: "control", almuerzo: false },
      { dia: "2026-12-28", de: null, a: null, puesto: "control", almuerzo: false }], tarifa_hora: 10, monto: 100 }]]);
    await p.waitForFunction(() => /falta pagar \$100\.00/.test(document.querySelector('#cifras [data-plata="Limpieza, control y orden"]').textContent), null, { timeout: 5000 }).catch(() => {});
    igual("la ficha de limpieza dice lo invertido y lo que falta pagar", await plata("Limpieza, control y orden"), "Invertido $100.00 (₡50 000) · falta pagar $100.00 (₡50 000)");
    t = await txt();
    cierto("la limpieza sale del balance como gasto, aunque no esté pagada", t.includes("Gastos$" + (FIJOS + 213) + ".00"), t);
    await p.check("#limpieza-filas input[type=checkbox]");
    await p.waitForFunction(() => document.querySelector('#cifras [data-plata="Limpieza, control y orden"]').textContent.replace(/\s/g, " ") === "Invertido $100.00 (₡50 000)", null, { timeout: 5000 }).catch(() => {});
    igual("marcarla pagada lo guarda", provCambios, [[2, { pagado: true }]]);
    igual("y la ficha ya no dice que falte pagar", await plata("Limpieza, control y orden"), "Invertido $100.00 (₡50 000)");
    cierto("el rol del personal se arma de los turnos", /3 turnos en 3 días/.test(await p.textContent("#limpieza-rol summary")), await p.textContent("#limpieza-rol summary"));
    const celdas = (dia) => p.locator('#limpieza-rol tr[data-dia="' + dia + '"] td').allTextContents();
    igual("cada día dice quién, dónde, a qué horas y los almuerzos", [await celdas("2026-12-25"), await celdas("2026-12-26"), await celdas("2026-12-27"), await celdas("2026-12-28")], [
      ["—", "—", "—", "0", "0"], ["—", "Limpiezas Sol8:00 a.m. – 5:30 p.m.", "—", "1", "1"],
      ["—", "—", "Limpiezas Sol1:00 p.m. – 1:30 p.m.", "1", "0"], ["—", "—", "Limpiezas Solhoras por definir", "1", "0"]]);
    igual("con pago por hora no hay «Cambiar monto»: sale de las horas", await p.locator("#limpieza-filas button[id^=prov-monto-]").count(), 0);
    await p.click("#prov-horas-2");
    await p.fill("#prov-horas-2-tarifa", "");
    await p.click("#prov-horas-2-form button[type=submit]");
    await p.locator("#prov-horas-2-form").waitFor({ state: "detached", timeout: 5000 });
    const sinTarifa = provCambios.pop()[1];
    igual("quitar el pago por hora deja el monto como estaba", [sinTarifa.tarifa_hora, "monto" in sinTarifa, sinTarifa.turnos.length], [null, false, 3]);
    await p.click("#limpieza-filas button[id^=prov-monto-]");
    await p.locator("dialog input[name=valor]").fill("120");
    await p.locator("dialog [data-avisos-aceptar]").click();
    await p.waitForFunction(() => document.querySelector('#cifras [data-plata="Limpieza, control y orden"]').textContent.replace(/\s/g, " ") === "Invertido $120.00 (₡60 000)", null, { timeout: 5000 }).catch(() => {});
    igual("«Cambiar monto» guarda el monto nuevo", provCambios.slice(1), [[2, { monto: 120 }]]);
    igual("y la ficha y el balance lo usan", [await plata("Limpieza, control y orden"), (await txt()).includes("Gastos$" + (FIJOS + 213 + 20) + ".00")], ["Invertido $120.00 (₡60 000)", true]);
    await p.click("#limpieza-cerrar");

    console.log("   Patrocinadores");
    await p.click('#cifras [data-abre-ventana="patrocinadores"]');
    await p.locator("#patrocinadores-form").waitFor({ state: "visible", timeout: 5000 });
    cierto("la ficha «Patrocinadores» abre su ventana", await p.evaluate(() => document.getElementById("patrocinadores-ventana").matches(":modal")));
    await p.fill("#patrocinadores-nombre", "Ferretería Central");
    await p.fill("#patrocinadores-detalle", "Logo en la camiseta");
    await p.fill("#patrocinadores-monto", "150");
    await p.selectOption("#patrocinadores-moneda", "USD");
    await p.click("#patrocinadores-agregar");
    await p.waitForFunction(() => document.querySelectorAll("#patrocinadores-filas tr[data-proveedor]").length === 1, null, { timeout: 5000 });
    igual("el patrocinador se guarda en su área, sin pagar todavía", provInsertados.slice(2).map((f) => [f.area, f.nombre, f.detalle, f.monto, f.moneda, f.pagado]), [["patrocinador", "Ferretería Central", "Logo en la camiseta", 150, "USD", false]]);
    cierto("las otras ventanas no lo muestran", (await p.textContent("#proveedores-filas")).indexOf("Ferretería") < 0 && (await p.textContent("#limpieza-filas")).indexOf("Ferretería") < 0);
    await p.waitForFunction(() => /falta cobrar \$150\.00/.test(document.querySelector('#cifras [data-plata="Patrocinadores"]').textContent), null, { timeout: 5000 }).catch(() => {});
    igual("la ficha dice lo que falta cobrar", await plata("Patrocinadores"), "Aportes: cobrado $0.00 (₡0) · falta cobrar $150.00 (₡75 000)");
    t = await txt();
    cierto("sin pagar, no entra al balance", t.includes("Ingresos$253.00"), t);
    await p.check("#patrocinadores-filas input[type=checkbox]");
    await p.waitForFunction(() => document.getElementById("balance").textContent.replace(/\s+/g, " ").includes("Ingresos$403.00"), null, { timeout: 5000 }).catch(() => {});
    t = await txt();
    cierto("pagado, entra al balance como ingreso ($253 + $150)", t.includes("Ingresos$403.00"), t);
    igual("y la ficha dice lo cobrado", await plata("Patrocinadores"), "Aportes: cobrado $150.00 (₡75 000)");
    await p.click("#patrocinadores-cerrar");
    igual("sin errores en la página", errores, []);
  } finally { await nav.close(); }
  if (fallas) { console.log("\n✗ " + fallas + " fallas"); process.exit(1); }
  console.log("\n✓ El balance del Metropolitano está bien");
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
