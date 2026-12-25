#!/usr/bin/env node
/* Verifica el albergue del Metropolitano 2026 (metropolitano-albergue.html y
 * js/metropolitano-albergue.js).
 *
 * Con un doble de Supabase (nunca la base real):
 *   - sin ser administración (la base contesta 42501), el candado;
 *   - las cifras: 276 camas en 56 habitaciones que se prestan, cuántas personas,
 *     por asignar, asignadas, sin confirmar y las camas que faltan;
 *   - el mapa: las 58 habitaciones de los dos pisos, cada una con su cuenta de
 *     la noche elegida (la de más gente al abrir) y su estado (vacía, con
 *     gente, llena, sobrecupo, no se presta), la ✓ si todas están confirmadas y
 *     los ascensores frente al vestíbulo entre la 409 y la 410 y entre la 311
 *     y la 312 (al salir de ellos no hay ninguna habitación de frente) y la
 *     salida de emergencia
 *     por las gradas frente a la 414 y la 415;
 *   - cambiar de noche cambia la cuenta;
 *   - los camarotes (habitaciones de individuales): cuántas camas de abajo y
 *     de arriba hay ocupadas esa noche, la cama de cada persona, «le conviene
 *     la de abajo» a los niños y a las personas mayores, elegir la cama manda
 *     metropolitano_albergue_cama, y el aviso si ya no caben de un lado; las
 *     habitaciones sin camarotes no la ofrecen;
 *   - abrir una habitación (clic o teclado): quién está, solo se ofrece a quien
 *     cabe todas sus noches, «Asignar aquí» manda la persona correcta;
 *   - «Por asignar» con el filtro de sexo y la búsqueda; asignar con los
 *     compañeros de inscripción manda una llamada por persona; las habitaciones
 *     llenas alguna noche no se pueden elegir;
 *   - «Confirmar las N sin confirmar» pregunta y manda solo las sin confirmar;
 *   - las asignaciones sueltas (alguien anuló) se pueden liberar;
 *   - las colchonetas fuera de las habitaciones: el espacio sale con su cuenta,
 *     se ofrece al asignar, se crea con su nombre y capacidad, se abre como una
 *     habitación y, vacío, se quita;
 *   - el sexo de los acompañantes: deducido del parentesco («Esposo» →
 *     hombre) y corregible a mano (metropolitano_albergue_sexo_poner);
 *   - una habitación reservada (para la organización): no cuenta en las camas,
 *     sale «reservada» en el mapa, no ofrece asignar a nadie, y se reserva o
 *     se quita la reserva con metropolitano_albergue_reservar;
 *   - la propuesta automática: titulados solos en las de 2 camas, parejas en
 *     las king (saltándose la reservada), cada inscripción en su habitación
 *     mientras haya vacías (la más pequeña), y ya sin vacías, mujeres con
 *     mujeres de la misma composición y delegación; un menor nunca con
 *     adultos de otra inscripción (queda sin lugar); avisa a quién le falta el
 *     sexo; «Aplicar» pregunta y manda todo en una sola llamada
 *     (metropolitano_albergue_asignar_varios); «Descartar» la quita;
 *   - la propuesta con baños compartidos (el `bano` de cada habitación, que
 *     también dibuja las rayas del mapa): no pone hombres en una y mujeres en
 *     la otra, y para habitación propia prefiere la de al lado vacía;
 *   - quién duerme en cada habitación, debajo del mapa de cada piso: una
 *     tarjeta por habitación con gente esa noche, el encargado (el adulto a
 *     cargo; a igual rol, el de foto y luego el de más edad) con la foto de su
 *     inscripción (o su inicial) y la lista de los demás; en la habitación
 *     abierta, el encargado arriba y la habitación en la fila de cada persona;
 *     elegirlo a mano manda metropolitano_albergue_encargado_poner, el elegido
 *     manda sobre la regla («elegido a mano») y «Automático» vuelve a ella;
 *   - los invitados especiales (llevan ropa de cama): la casilla manda
 *     metropolitano_albergue_especial_poner, los titulados lo son sin casilla,
 *     la ★ en el mapa y en la tarjeta, y la lista para limpieza de la noche
 *     con las habitaciones de ropa de cama primero;
 *   - buscar una persona arriba: sin tildes y en cualquier orden, dice su
 *     habitación (o que no tiene), y desde ahí se abre o se le asigna;
 *   - la llave de cada habitación (las mismas de la guarda): se entrega al
 *     encargado, a otro de la habitación o a un nombre escrito; sale en la
 *     tarjeta, en el mapa y en la cifra; se devuelve; si otro celular la anotó
 *     antes, se ve quién la tiene; y si no se pudieron leer, se dice;
 *   - lo escrito por la gente va como texto; en el celular, sin barra de lado.
 *
 * Ver «El albergue, habitación por habitación» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-albergue.js   (con el sitio en BASE_URL o en el 8777)
 */
"use strict";
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

// Las 58 habitaciones, igual que la semilla de la migración.
const GRANDES = [401, 408, 409, 420, 421, 428], KING = [309, 310, 321, 322];
const CUARTOS = [];
for (let n = 301; n <= 330; n++) CUARTOS.push({ numero: String(n), piso: 3, orden: n - 300, capacidad: n <= 308 ? 4 : 2, camas: n <= 308 ? "4 individuales" : KING.includes(n) ? "1 king" : "2 matrimoniales", area: n <= 308 ? "20-22" : KING.includes(n) ? "50" : "25", se_presta: n !== 312 && n !== 313 });
for (let n = 401; n <= 428; n++) CUARTOS.push({ numero: String(n), piso: 4, orden: n - 400, capacidad: GRANDES.includes(n) ? 12 : 6, camas: GRANDES.includes(n) ? "12 individuales" : "6 individuales", area: GRANDES.includes(n) ? "44-52" : "24", se_presta: true });
CUARTOS.forEach((c) => { c.tipo = "habitacion"; c.nombre = null; c.bano = null; });
// Los pares que comparten baño, como en la migración 20261210054227_metropolitano_albergue_banos.
["301", "303", "305", "307", "402", "404", "406", "410", "412", "414", "416", "418", "422", "424", "426"].forEach((a) => {
  const b = String(Number(a) + 1);
  CUARTOS.filter((c) => c.numero === a || c.numero === b).forEach((c) => { c.bano = a + "-" + b; });
});
// Un espacio con colchonetas fuera de las habitaciones.
CUARTOS.push({ numero: "C1", piso: null, orden: 1, capacidad: 3, camas: "colchonetas", area: null, se_presta: true, tipo: "colchonetas", nombre: "Salón de <i>prensa</i>" });

const per = (o) => Object.assign({ persona: 0, acompanante_de: null, parentesco: null, nacimiento: "1990-05-01", rol: "jugador", delegacion: null, grupo: null, preferencia: "organizacion", pago_estado: "verificado", cuarto: null, confirmada_en: null }, o);
const PERSONAS = [
  // Ana y su acompañante (sin dato de sexo), del 26 al 30: sin habitación.
  per({ inscripcion: "i1", codigo: "MET-0001", nombre: "Ana Mora <b>Solís</b>", sexo: "f", desde: "2026-12-26", hasta: "2026-12-30", delegacion: "Heredia" }),
  per({ inscripcion: "i1", persona: 1, codigo: "MET-0001", nombre: "Luis Mora", sexo: null, acompanante_de: "Ana Mora <b>Solís</b>", parentesco: "Esposo", rol: "acompanante", desde: "2026-12-26", hasta: "2026-12-30", delegacion: "Heredia" }),
  // Beto: confirmado en la 315, del 25 al 31.
  per({ inscripcion: "i2", codigo: "MET-0002", nombre: "Beto Rojas", sexo: "m", desde: "2026-12-25", hasta: "2026-12-31", cuarto: "315", confirmada_en: "2026-12-01T15:00:00Z" }),
  // Caro: en la 315 sin confirmar, menor, pago por revisar, solo del 27 al 28.
  per({ inscripcion: "i3", codigo: "MET-0003", nombre: "Caro Vega", sexo: "f", nacimiento: "2011-03-02", desde: "2026-12-27", hasta: "2026-12-28", cuarto: "315", pago_estado: "por_revisar" }),
  // Dani: sin habitación, del 27 al 29 (la 315 está llena el 27: no se le ofrece).
  per({ inscripcion: "i4", codigo: "MET-0004", nombre: "Dani Solano", sexo: "m", desde: "2026-12-27", hasta: "2026-12-29" }),
  // Sobrecupo en la 316 (capacidad 2, tres personas la noche del 27).
  per({ inscripcion: "i5", codigo: "MET-0005", nombre: "Eva Uno", sexo: "f", desde: "2026-12-27", hasta: "2026-12-28", cuarto: "316", confirmada_en: "2026-12-01T15:00:00Z", especial: true }),
  per({ inscripcion: "i6", codigo: "MET-0006", nombre: "Flor Dos", sexo: "f", desde: "2026-12-27", hasta: "2026-12-28", cuarto: "316", confirmada_en: "2026-12-01T15:00:00Z" }),
  per({ inscripcion: "i7", codigo: "MET-0007", nombre: "Gaby Tres", sexo: "f", desde: "2026-12-26", hasta: "2026-12-28", cuarto: "316", confirmada_en: "2026-12-01T15:00:00Z" }),
];
const SUELTAS = [{ inscripcion: "i9", persona: 0, cuarto: "401", codigo: "MET-0009", nombre: "Hugo Anulado" }];

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1400, height: 1000 }, serviceWorkers: "block" });
    const json = (r, cuerpo) => r.fulfill({ contentType: "application/json", body: JSON.stringify(cuerpo) });

    /* ----- 1. Sin permiso ----- */
    console.log("   Sin permiso");
    const n = await ctx.newPage();
    const nErr = []; n.on("pageerror", (e) => nErr.push(e.message));
    await n.route("**/rest/v1/**", (r) => json(r, []));
    await n.route("**/rest/v1/rpc/metropolitano_albergue_ver", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "Solo administración asigna el albergue." }) }));
    await n.goto(BASE + "/metropolitano-albergue.html");
    await n.locator("#denegado").waitFor({ state: "visible", timeout: 10000 });
    cierto("sin permiso, el candado y nada del albergue", await n.locator("#denegado").isVisible() && !(await n.locator("#app").isVisible()));
    igual("sin errores sin permiso", nErr, []);
    await n.close();

    /* ----- 2. Administración ----- */
    console.log("   Administración");
    const p = await ctx.newPage();
    const pErr = []; p.on("pageerror", (e) => pErr.push(e.message));
    let datos = { cuartos: CUARTOS, personas: PERSONAS, sueltas: SUELTAS };
    const llamadas = [];
    await p.route("**/rest/v1/**", (r) => json(r, []));
    await p.route("**/rest/v1/rpc/metropolitano_albergue_ver", (r) => json(r, datos));
    await p.route("**/rest/v1/rpc/metropolitano_albergue_asignar", (r) => { llamadas.push(["asignar", JSON.parse(r.request().postData())]); json(r, { ok: true }); });
    await p.route("**/rest/v1/rpc/metropolitano_albergue_confirmar", (r) => { const b = JSON.parse(r.request().postData()); llamadas.push(["confirmar", b]); json(r, b.p_personas.length); });
    await p.route("**/rest/v1/rpc/metropolitano_albergue_cuarto", (r) => { llamadas.push(["cuarto", JSON.parse(r.request().postData())]); json(r, { ok: true }); });
    await p.route("**/rest/v1/rpc/metropolitano_albergue_espacio_crear", (r) => { llamadas.push(["crear", JSON.parse(r.request().postData())]); json(r, "C2"); });
    await p.route("**/rest/v1/rpc/metropolitano_albergue_asignar_extra", (r) => { llamadas.push(["extra", JSON.parse(r.request().postData())]); json(r, { ok: true }); });
    await p.route("**/rest/v1/rpc/metropolitano_albergue_cama", (r) => { llamadas.push(["cama", JSON.parse(r.request().postData())]); json(r, { ok: true }); });
    await p.route("**/rest/v1/rpc/metropolitano_albergue_espacio_quitar", (r) => { llamadas.push(["quitar", JSON.parse(r.request().postData())]); json(r, { ok: true }); });
    await p.route("**/rest/v1/rpc/metropolitano_albergue_asignar_varios", (r) => { const b = JSON.parse(r.request().postData()); llamadas.push(["varios", b]); json(r, { ok: true, asignadas: b.p_lista.length }); });
    await p.route("**/rest/v1/rpc/metropolitano_albergue_sexo_poner", (r) => { llamadas.push(["sexo", JSON.parse(r.request().postData())]); json(r, { ok: true }); });
    await p.route("**/rest/v1/rpc/metropolitano_albergue_reservar", (r) => { llamadas.push(["reservar", JSON.parse(r.request().postData())]); json(r, { ok: true }); });
    // El encargado elegido a mano: el doble lo guarda en la habitación, como la base.
    await p.route("**/rest/v1/rpc/metropolitano_albergue_encargado_poner", (r) => {
      const b = JSON.parse(r.request().postData()); llamadas.push(["encargado", b]);
      datos = Object.assign({}, datos, { cuartos: datos.cuartos.map((c) => (c.numero === b.p_cuarto ? Object.assign({}, c, { encargado_inscripcion: b.p_inscripcion, encargado_persona: b.p_persona }) : c)) });
      json(r, { ok: true });
    });
    await p.route("**/rest/v1/rpc/metropolitano_albergue_especial_poner", (r) => { llamadas.push(["especial", JSON.parse(r.request().postData())]); json(r, { ok: true }); });
    // Las llaves: el doble guarda los movimientos y rechaza un p_visto viejo, como la base.
    const movs = {}; let idMov = 0, llavesRotas = false;
    const mover = (cuarto, m) => { (movs[cuarto] = movs[cuarto] || []).unshift(Object.assign({ id: ++idMov, nosotros: false, inscripcion: null, nombre: null, nota: null, anotado: "2026-12-26T20:05:00Z" }, m)); };
    await p.route("**/rest/v1/rpc/metropolitano_llaves_ver", (r) => llavesRotas ? r.fulfill({ status: 500, contentType: "application/json", body: '{"message":"falla"}' })
      : json(r, CUARTOS.filter((c) => c.tipo === "habitacion" && c.se_presta).map((c) => ({ cuarto: c.numero, piso: c.piso, movimientos: movs[c.numero] || [] }))));
    await p.route("**/rest/v1/rpc/metropolitano_llaves_anotar", (r) => {
      const b = JSON.parse(r.request().postData()); llamadas.push(["llave", b]);
      const u = (movs[b.p_cuarto] || [])[0];
      if ((u ? u.id : null) !== b.p_visto) return json(r, { ok: false, cambio: true, error: "La llave se acaba de anotar en otro celular." });
      const x = b.p_inscripcion && PERSONAS.find((y) => y.inscripcion === b.p_inscripcion && y.persona === 0);
      mover(b.p_cuarto, { nosotros: b.p_nosotros, inscripcion: b.p_inscripcion, nombre: b.p_nosotros ? null : x ? x.nombre : b.p_nombre, nota: b.p_nota });
      json(r, { ok: true });
    });
    // La foto de la inscripción de Beto (la del gafete), para el encargado de la 315.
    const pedidasFotos = [];
    await p.route("**/rest/v1/metropolitano_inscripciones*", (r) => { pedidasFotos.push(r.request().url()); json(r, [{ id: "i2", foto: "fotos/beto.jpg" }, { id: "i3", foto: null }]); });
    const jpg = require("fs").readFileSync(require("path").join(__dirname, "..", "img", "albergue", "king-1.jpg"));
    await p.route("**/storage/v1/object/sign/**", (r) => r.request().method() === "POST"
      ? json(r, JSON.parse(r.request().postData()).paths.map((x) => ({ path: x, signedURL: "/object/sign/metropolitano-2026/" + x + "?token=prueba", error: null })))
      : r.fulfill({ contentType: "image/jpeg", body: jpg }));
    await p.goto(BASE + "/metropolitano-albergue.html");
    await p.locator("#app").waitFor({ state: "visible", timeout: 10000 });
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });

    const cifra = async (k) => (await p.locator(`[data-cifra="${k}"] p`).nth(1).textContent()).trim();
    igual("276 camas en las habitaciones que se prestan", await cifra("camas"), "276");
    igual("8 personas se hospedan (con el acompañante)", await cifra("personas"), "8");
    igual("3 por asignar", await cifra("pendientes"), "3");
    igual("5 asignadas", await cifra("asignadas"), "5");
    igual("1 sin confirmar", await cifra("sin-confirmar"), "1");
    igual("no faltan lugares", await cifra("faltan"), "0");
    igual("3 colchonetas en el espacio de afuera", await cifra("colchonetas"), "3");

    igual("el mapa trae las 58 habitaciones", await p.locator("#mapas [data-cuarto]").count(), 58);
    // Quién duerme en cada habitación, debajo de cada piso (la noche del 27).
    igual("debajo del 3.er piso, una tarjeta por habitación con gente esa noche", await p.locator('[data-ocupantes-piso="3"] [data-ocupantes-cuarto]').evaluateAll((xs) => xs.map((x) => x.dataset.ocupantesCuarto)), ["315", "316"]);
    igual("el 4.º piso, sin nadie esa noche", await p.locator('[data-ocupantes-piso="4"] [data-ocupantes-cuarto]').count(), 0);
    {
      const t315o = p.locator('[data-ocupantes-cuarto="315"]');
      igual("en la 315, el encargado es Beto y en la lista queda Caro", [await t315o.locator("[data-encargado]").getAttribute("data-encargado"), await t315o.locator("[data-ocupante]").allTextContents()], ["i2:0", ["Caro Vega · jugadora · 15 años"]]);
      await p.waitForFunction(() => { const i = document.querySelector('[data-ocupantes-cuarto="315"] [data-encargado] img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 8000 }).catch(() => {});
      cierto("con la foto de su inscripción (enlace firmado del bucket), que carga y dice de quién es",
        await t315o.locator("[data-encargado] img").evaluate((i) => i.naturalWidth > 0 && /\/storage\/v1\/object\/sign\/metropolitano-2026\/fotos\/beto\.jpg/.test(i.src) && i.alt === "Foto de Beto Rojas").catch(() => false));
      cierto("las fotos se piden solo de quienes se inscribieron y tienen habitación", pedidasFotos.length === 1 && /select=id%2Cfoto/.test(pedidasFotos[0]) && /i2/.test(pedidasFotos[0]) && !/i1/.test(pedidasFotos[0]), pedidasFotos);
      const t316o = p.locator('[data-ocupantes-cuarto="316"]');
      cierto("en la 316, tres adultas de la misma edad y sin foto: la primera por nombre, con su inicial", (await t316o.locator("[data-encargado]").getAttribute("data-encargado")) === "i5:0"
        && (await t316o.locator("[data-encargado] img").count()) === 0 && (await t316o.locator("[data-encargado] span[aria-hidden]").textContent()) === "E" && /3 de 2/.test(await t316o.textContent()), await t316o.textContent());
      // Eva es invitada especial: la ★ en su tarjeta, en el mapa y en la lista para limpieza.
      cierto("la 316 dice que lleva ropa de cama (1 invitado especial) y Eva lleva la ★", (await t316o.locator("[data-ropa-de-cama]").textContent()) === "★ Ropa de cama: 1 invitado especial" && /★ Eva Uno/.test(await t316o.textContent()));
      cierto("en el mapa, la ★ solo en la 316, y lo dice al lector de pantalla", (await p.locator("#mapas [data-especial]").evaluateAll((xs) => xs.map((x) => x.dataset.especial)).then((l) => l.join())) === "316"
        && /con invitados especiales: lleva ropa de cama/.test(await p.locator('[data-cuarto="316"]').getAttribute("aria-label")));
      igual("la lista para limpieza: primero la de ropa de cama, después las demás con gente", await p.locator("#limpieza-lista [data-limpieza]").allTextContents(),
        ["Habitación 316 (3.er piso) · 3 personas · ★ ropa de cama: 1 juego (Eva Uno) · 2 llegan esa noche", "Habitación 315 (3.er piso) · 2 personas · 1 llega esa noche"]);
      cierto("y dice cuántas habitaciones y juegos", /1 habitación lleva ropa de cama \(1 juego\): van de primeras/.test(await p.textContent("#limpieza")));
      // Marcar a Dani (por asignar) como invitado especial.
      llamadas.length = 0;
      await p.check('#pendientes [data-especial="i4:0"]');
      await p.waitForFunction(() => /Dani Solano quedó como invitado especial/.test(document.getElementById("estado").textContent));
      igual("la casilla de invitado especial manda la persona a la base", llamadas, [["especial", { p_inscripcion: "i4", p_persona: 0, p_si: true }]]);
    }
    // La llave: ya se entregó.
    {
      const ll = (n) => p.locator(`[data-llave="${n}"][data-donde="tarjeta"]`);
      const dice = (n, re) => p.waitForFunction(([k, x]) => { const e = document.querySelector(`[data-llave="${k}"][data-donde="tarjeta"]`); return e && new RegExp(x).test(e.textContent); }, [n, re], { timeout: 5000 }).then(() => true, () => false);
      cierto("sin entregar ninguna: lo dice la tarjeta, la cifra en 0 y el mapa sin 🔑", /Llave sin entregar/.test(await ll("315").textContent()) && (await cifra("llaves")) === "0" && (await p.locator("[data-llave-entregada]").count()) === 0);
      llamadas.length = 0;
      await ll("315").locator("button").click();
      cierto("se entrega al encargado: a quién y cuándo, en hora de Costa Rica", await dice("315", "Llave entregada a Beto Rojas · 26 dic.*2:05"), await ll("315").textContent());
      igual("manda su inscripción y que no había movimientos", llamadas, [["llave", { p_cuarto: "315", p_nosotros: false, p_inscripcion: "i2", p_nombre: null, p_nota: null, p_visto: null }]]);
      igual("la cifra y la 🔑 del mapa, solo en la 315", [await cifra("llaves"), await p.locator("[data-llave-entregada]").evaluateAll((xs) => xs.map((x) => x.dataset.llaveEntregada))], ["1", ["315"]]);
      cierto("y lo oye el lector de pantalla", /llave entregada a Beto Rojas/.test(await p.locator('#mapas [data-cuarto="315"]').getAttribute("aria-label")));
      if (process.env.CAPTURA) await p.locator("#mapas > div").first().screenshot({ path: process.env.CAPTURA + "/albergue-llaves.png" });
      await ll("316").locator("select").selectOption("");
      await ll("316").locator("button").click();
      cierto("otra persona sin nombre: no se anota", llamadas.length === 1 && /sin entregar/.test(await ll("316").textContent()));
      await ll("316").locator("input").fill("Rosa <b>Vega</b>");
      await ll("316").locator("button").click();
      cierto("otra persona, escrita, va como texto", await dice("316", "entregada a Rosa <b>Vega</b>") && (await ll("316").locator("b").count()) === 0);
      await ll("315").locator("button").click();
      cierto("al devolverla, vuelve a estar sin entregar", await dice("315", "sin entregar") && (await cifra("llaves")) === "1");
      mover("315", { nombre: "Otro celular" });
      await ll("315").locator("button").click();
      cierto("si otro celular la anotó antes, no se pisa y se ve quién la tiene", await dice("315", "entregada a Otro celular"));
      llavesRotas = true;
      await p.reload();
      await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
      cierto("si no se pudieron leer, lo dice y no «sin entregar»; el albergue sigue", /No se pudo leer/.test(await ll("315").textContent()) && (await cifra("llaves")) === "—");
      llavesRotas = false;
      await p.reload();
      await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
      pedidasFotos.length = 0;
    }
    const zona = p.locator('#espacios [data-cuarto="C1"]');
    cierto("el espacio con colchonetas sale aparte, con su cuenta y su nombre como texto", /Salón de <i>prensa<\/i>/.test(await zona.textContent()) && /0\/3 esta noche/.test(await zona.textContent()) && (await zona.locator("i").count()) === 0,
      await zona.textContent());
    igual("al abrir, la noche con más gente (el 27)", await p.locator('[data-noche][aria-pressed="true"]').getAttribute("data-noche"), "2026-12-27");
    const nivel = (c) => p.locator(`[data-cuarto="${c}"]`).getAttribute("data-nivel");
    igual("la 315 llena esa noche (Beto y Caro)", await nivel("315"), "llena");
    igual("la 316 en sobrecupo (3 de 2)", await nivel("316"), "sobre");
    igual("la 312 no se presta", await nivel("312"), "cerrada");
    igual("la 301 vacía", await nivel("301"), "vacia");
    const t315 = await p.locator('[data-cuarto="315"]').textContent();
    cierto("la 315 dice su cuenta escrita (2/2) y sin ✓ (Caro sin confirmar)", /2\/2/.test(t315) && !/✓/.test(t315), t315);
    cierto("la 316 lleva la ✓ (todas confirmadas)", /✓/.test(await p.locator('[data-cuarto="316"]').textContent()));
    cierto("cada habitación dice su estado al lector de pantalla", /Habitación 315: 2 de 2 esta noche, mixta, con asignaciones sin confirmar/.test(await p.locator('[data-cuarto="315"]').getAttribute("aria-label")),
      await p.locator('[data-cuarto="315"]').getAttribute("aria-label"));
    cierto("los ascensores, en los dos pisos", (await p.locator("#mapas svg text", { hasText: "ascensores" }).count()) === 2);
    {
      // Dónde quedan, medido en la pantalla: el centro de cada cosa entre los centros de dos habitaciones.
      const centro = async (loc) => { const b = await loc.boundingBox(); return b.x + b.width / 2; };
      const cuarto = (n) => centro(p.locator('[data-cuarto="' + n + '"] polygon'));
      const piso4 = p.locator("#mapas svg").nth(1);
      const asc = await centro(piso4.locator("text", { hasText: "ascensores" }));
      cierto("los ascensores, frente al vestíbulo entre la 409 y la 410 (no al centro)", asc > await cuarto("408") && asc < await cuarto("411"), asc);
      const sal = await centro(piso4.locator("text", { hasText: "salida de emergencia" }));
      cierto("la salida de emergencia, frente a la 414 y la 415", sal > await cuarto("413") && sal < await cuarto("416"), sal);
      cierto("la salida de emergencia, solo en el 4.º piso (en el 3.º no se ha visto)", (await p.locator("#mapas svg text", { hasText: "salida de emergencia" }).count()) === 1);
      const piso3 = p.locator("#mapas svg").nth(0);
      const asc3 = await centro(piso3.locator("text", { hasText: "ascensores" }));
      cierto("en el 3.er piso, los ascensores entre la 311 y la 312", asc3 > await cuarto("310") && asc3 < await cuarto("313"), asc3);
    }

    // Buscar una persona y ver en qué habitación está.
    {
      const halladas = () => p.locator("#buscar-persona-lista [data-hallada]").evaluateAll((xs) => xs.map((x) => x.dataset.hallada + "=" + x.querySelector("[data-donde]").textContent));
      igual("sin buscar, no sale nadie", await halladas(), []);
      await p.fill("#buscar-persona", "rojas BÉTO");
      igual("Beto, sin importar tildes, mayúsculas ni el orden: en la 315", await halladas(), ["i2:0=🛏️ Habitación 315 · 3.er piso"]);
      cierto("la habitación se ve y dice que está confirmada", await p.locator("#buscar-persona-lista [data-donde]").evaluate((x) => x.checkVisibility()) && /✓ confirmada/.test(await p.textContent("#buscar-persona-lista")));
      await p.fill("#buscar-persona", "solis");
      igual("«solis» encuentra a Ana y a su acompañante, sin habitación, con el nombre como texto", [await halladas(), await p.locator("#buscar-persona-lista b").count()], [["i1:0=Sin habitación todavía", "i1:1=Sin habitación todavía"], 0]);
      await p.fill("#buscar-persona", "nadie así");
      igual("si nadie coincide, lo dice", [await halladas(), await p.textContent("#buscar-persona-cuenta")], [[], "Nadie de los que se hospedan coincide con esa búsqueda."]);
      await p.fill("#buscar-persona", "MET-0004");
      await p.click("#buscar-persona-lista button");
      igual("«Asignarle habitación» lleva a su fila en «Por asignar»", [await p.locator("#pendientes [data-persona]").evaluateAll((xs) => xs.map((x) => x.dataset.persona)), await p.evaluate(() => document.activeElement.getAttribute("aria-label"))], [["i4:0"], "Habitación para Dani Solano"]);
      await p.fill("#buscar", "");
      // Caro solo duerme el 27: desde el 29, abrir su habitación pasa a su noche.
      await p.click('[data-noche="2026-12-29"]');
      await p.fill("#buscar-persona", "caro");
      await p.click("#buscar-persona-lista button");
      igual("abrir la habitación desde la búsqueda: la 315, en una noche que ella duerme ahí, con el foco puesto",
        [await p.textContent("#cuarto-titulo"), await p.locator('[data-noche][aria-pressed="true"]').getAttribute("data-noche"), await p.evaluate(() => document.activeElement.id)], ["Habitación 315", "2026-12-27", "cuarto"]);
      await p.click("#cuarto button:has-text('Cerrar')");
      await p.fill("#buscar-persona", "");
    }

    // Otra noche: el 29 la 315 tiene solo a Beto.
    await p.click('[data-noche="2026-12-29"]');
    cierto("cambiar de noche cambia la cuenta (el 29, la 315 con 1/2)", /1\/2/.test(await p.locator('[data-cuarto="315"]').textContent()) && (await nivel("315")) === "parte");
    await p.click('[data-noche="2026-12-27"]');

    // Abrir la 315 con el teclado.
    await p.locator('[data-cuarto="315"]').focus();
    await p.keyboard.press("Enter");
    await p.locator("#cuarto").waitFor({ state: "visible", timeout: 5000 });
    const caja = await p.locator("#cuarto").textContent();
    cierto("la habitación abierta dice quién está y su estado", /Beto Rojas/.test(caja) && /Caro Vega/.test(caja) && /✓ Confirmada/.test(caja) && /Sin confirmar/.test(caja) && /menor de edad \(15\)/.test(caja) && /pago por revisar/.test(caja), caja.slice(0, 400));
    // La habitación en la fila de cada persona, y el encargado arriba (Beto: el adulto; Caro es menor).
    igual("cada fila de la 315 dice su habitación", await p.locator("#cuarto [data-persona] [data-habitacion]").allTextContents(), ["🛏️ Habitación 315 · 3.er piso", "🛏️ Habitación 315 · 3.er piso"]);
    cierto("arriba, el encargado de la 315: Beto, el adulto (Caro es menor)", /Encargado de la habitación/.test(await p.textContent("#cuarto-encargado")) && (await p.locator("#cuarto-encargado [data-encargado]").getAttribute("data-encargado")) === "i2:0",
      await p.textContent("#cuarto-encargado"));
    cierto("y en su fila, la estrella de encargado", /★ Encargado/.test(await p.locator('#cuarto [data-persona="i2:0"]').textContent()));
    // Elegir el encargado a mano: Caro en vez de Beto.
    igual("la lista para elegir trae «Automático» y a los dos de la habitación", await p.locator("#cuarto-encargado-elegir option").evaluateAll((xs) => xs.map((x) => x.value + (x.selected ? "*" : ""))), ["*", "i2:0", "i3:0"]);
    llamadas.length = 0;
    await p.selectOption("#cuarto-encargado-elegir", "i3:0");
    await p.waitForFunction(() => /Caro Vega quedó como encargada de la 315/.test(document.getElementById("estado").textContent));
    igual("elegirla manda la habitación y la persona", llamadas, [["encargado", { p_cuarto: "315", p_inscripcion: "i3", p_persona: 0 }]]);
    // El aviso sale antes de que se vuelva a leer y pintar el albergue: se espera el repintado.
    await p.waitForFunction(() => { const e = document.querySelector('[data-ocupantes-cuarto="315"] [data-encargado]'); return e && e.dataset.encargado === "i3:0"; }, null, { timeout: 5000 }).catch(() => {});
    cierto("y queda de encargada, «elegida a mano», arriba y en la tarjeta del mapa", (await p.locator("#cuarto-encargado [data-encargado]").getAttribute("data-encargado")) === "i3:0"
      && /elegida a mano/.test(await p.textContent("#cuarto-encargado")) && (await p.locator('[data-ocupantes-cuarto="315"] [data-encargado]').getAttribute("data-encargado")) === "i3:0"
      && (await p.locator("#cuarto-encargado-elegir").inputValue()) === "i3:0", await p.textContent("#cuarto-encargado"));
    await p.click('[data-noche="2026-12-29"]');
    cierto("otra noche en que ella no duerme ahí, manda la regla y lo dice", (await p.locator("#cuarto-encargado [data-encargado]").getAttribute("data-encargado")) === "i2:0"
      && /porque Caro Vega \(elegida a mano\) no duerme ahí/.test(await p.textContent("#cuarto-encargado")), await p.textContent("#cuarto-encargado"));
    await p.click('[data-noche="2026-12-27"]');
    llamadas.length = 0;
    await p.selectOption("#cuarto-encargado-elegir", "");
    await p.waitForFunction(() => /La 315 vuelve al encargado automático/.test(document.getElementById("estado").textContent));
    // Igual que al elegirla: el aviso sale antes del repintado, que se espera
    // (sin esto, en el CI a veces se leía todavía a Caro).
    await p.waitForFunction(() => { const e = document.querySelector("#cuarto-encargado [data-encargado]"); return e && e.dataset.encargado === "i2:0"; }, null, { timeout: 5000 }).catch(() => {});
    igual("«Automático» lo quita en la base y vuelve Beto", [llamadas, await p.locator("#cuarto-encargado [data-encargado]").getAttribute("data-encargado")],
      [[["encargado", { p_cuarto: "315", p_inscripcion: null, p_persona: null }]], "i2:0"]);
    igual("la 315 llena el 27: a nadie por asignar se le ofrece", await p.locator("#cuarto-agregar option").allTextContents(), ["Nadie por asignar cabe aquí"]);
    // Las fotos de su tipo (2 matrimoniales y el baño propio), cerradas hasta que se abren.
    igual("las fotos del tipo, cerradas y diciendo cuántas", [await p.locator("#cuarto-fotos").evaluate((d) => d.open), (await p.textContent("#cuarto-fotos summary")).trim()], [false, "Fotos de este tipo de habitación (3)"]);
    await p.click("#cuarto-fotos summary");
    const fotos315 = p.locator("#cuarto-fotos img");
    igual("las de la 315: las dos de matrimoniales y el baño con tina", await fotos315.evaluateAll((xs) => xs.map((x) => x.getAttribute("src"))),
      ["img/albergue/matrimoniales-1.jpg", "img/albergue/matrimoniales-2.jpg", "img/albergue/bano-propio-1.jpg"]);
    await p.waitForFunction(() => [...document.querySelectorAll("#cuarto-fotos img")].every((i) => i.complete), null, { timeout: 8000 }).catch(() => {});
    cierto("las fotos cargan de verdad y dicen qué muestran", await fotos315.evaluateAll((xs) => xs.every((x) => x.naturalWidth > 300 && x.alt.length > 10)));
    cierto("aclara que son de referencia, no de esa habitación", /no necesariamente de la 315/.test(await p.textContent("#cuarto-fotos")));

    // Abrir la 301 con un clic y asignar a Dani.
    await p.locator('[data-cuarto="301"] text').first().click();
    const opciones = await p.locator("#cuarto-agregar option").allTextContents();
    cierto("en la 301 se ofrece a los tres por asignar", opciones.length === 4 && opciones.some((o) => /Dani Solano · H/.test(o)), opciones);
    // Al agregar a alguien a mano, si trae acompañantes (pedido del dueño, 17/12/2026).
    cierto("la lista ya dice quién trae acompañantes y quién es acompañante de quién",
      opciones.some((o) => /^Ana Mora.*· trae 1 acompañante$/.test(o)) && opciones.some((o) => /^Luis Mora.*· acompañante de Ana Mora/.test(o)) && opciones.some((o) => /^Dani Solano(?!.*acompa)/.test(o)), opciones);
    await p.selectOption("#cuarto-agregar", "i1:0");
    const avisoAna = await p.textContent("#cuarto-agregar-compas");
    cierto("al elegir a Ana, a la vista: trae 1 acompañante, quién es y que no tiene habitación",
      /Ana Mora <b>Solís<\/b> trae 1 acompañante: ocupan 2 camas/.test(avisoAna) && /Luis Mora \(Esposo\).*sin habitación todavía/.test(avisoAna), avisoAna);
    cierto("y la casilla para asignarlo también, marcada porque caben", await p.locator("#cuarto-agregar-juntos").evaluate((c) => c.checked && !c.disabled));
    cierto("el aviso se ve de verdad", await p.locator("[data-aviso-compas]").evaluate((d) => d.checkVisibility()));
    llamadas.length = 0;
    await p.click("#cuarto button[type=submit]:has-text('Asignar aquí')");
    await p.waitForFunction(() => /2 personas \(Ana Mora <b>Solís<\/b> y sus compañeros de inscripción\) quedaron en la 301/.test(document.getElementById("estado").textContent));
    igual("con la casilla, Ana y Luis van juntos a la 301", llamadas.splice(0),
      [["asignar", { p_inscripcion: "i1", p_persona: 0, p_cuarto: "301" }], ["asignar", { p_inscripcion: "i1", p_persona: 1, p_cuarto: "301" }]]);
    await p.selectOption("#cuarto-agregar", "i4:0");
    cierto("al elegir a Dani dice que no trae acompañantes", /Dani Solano: no trae acompañantes/.test(await p.textContent("#cuarto-agregar-compas")) && (await p.locator("#cuarto-agregar-juntos").count()) === 0);
    await p.click("#cuarto button[type=submit]:has-text('Asignar aquí')");
    await p.waitForFunction(() => /Dani Solano quedó en la 301/.test(document.getElementById("estado").textContent));
    igual("«Asignar aquí» manda a Dani a la 301", llamadas.pop(), ["asignar", { p_inscripcion: "i4", p_persona: 0, p_cuarto: "301" }]);

    // Cambiar la capacidad de la 301.
    await p.fill("#cuarto-capacidad", "3");
    await p.click("#cuarto button:has-text('Guardar la habitación')");
    await p.waitForFunction(() => /Se guardó la habitación 301/.test(document.getElementById("estado").textContent));
    igual("la capacidad la guarda la base", llamadas.pop(), ["cuarto", { p_numero: "301", p_capacidad: 3, p_se_presta: true }]);

    // Gente de más (pedido del dueño, 17/12/2026): colchón extra o compartiendo cama, sin contar en la capacidad.
    const opExtra = await p.locator("#cuarto-extra-persona option").allTextContents();
    cierto("«Agregar de más» ofrece a todos los que no tienen habitación", opExtra.length === 4 && opExtra.some((o) => /Ana Mora/.test(o)), opExtra);
    await p.selectOption("#cuarto-extra-persona", "i1:0");
    await p.selectOption("#cuarto-extra-como", "comparte");
    await p.click("#cuarto-extra button[type=submit]");
    await p.waitForFunction(() => /quedó en la 301: comparte cama/.test(document.getElementById("estado").textContent));
    igual("agregar de más manda la persona, la habitación y cómo duerme", llamadas.pop(), ["extra", { p_inscripcion: "i1", p_persona: 0, p_cuarto: "301", p_como: "comparte" }]);
    // Dani de más en la 315 (2 camas: Beto y Caro la noche del 27): no ocupa cama.
    const sinExtra = datos;
    datos = Object.assign({}, datos, { personas: PERSONAS.map((x) => (x.inscripcion === "i4" ? Object.assign({}, x, { cuarto: "315", extra: "comparte" }) : x)) });
    await p.reload();
    await p.locator('[data-noche="2026-12-27"]').click();
    await p.locator('[data-cuarto="315"] text').first().click();
    await p.locator("#cuarto-titulo", { hasText: "315" }).waitFor({ timeout: 5000 });
    cierto("la habitación dice sus camas y aparte los de más", /2 de 2 \+ 1 de más/.test(await p.textContent("#cuarto")), await p.textContent("#cuarto"));
    cierto("el mapa no la pinta en sobrecupo y escribe el de más", /2\/2\+1/.test(await p.locator('[data-cuarto="315"]').textContent()) && /más 1 de más/.test(await p.locator('[data-cuarto="315"]').getAttribute("aria-label")),
      await p.locator('[data-cuarto="315"]').getAttribute("aria-label"));
    cierto("la tarjeta de ocupantes dice que comparte cama", /Dani Solano.*comparte cama/.test(await p.locator('[data-ocupantes-cuarto="315"]').textContent()));
    cierto("su fila lo dice escrito", (await p.locator('#cuarto [data-extra-chip="comparte"]').textContent()) === "De más: comparte cama");
    await p.selectOption('#cuarto select[data-extra="i4:0"]', "colchon");
    await p.waitForFunction(() => /queda en la 315: colchón extra/.test(document.getElementById("estado").textContent));
    igual("cambiar a colchón extra lo guarda la base", llamadas.pop(), ["extra", { p_inscripcion: "i4", p_persona: 0, p_cuarto: "315", p_como: "colchon" }]);
    datos = sinExtra;
    await p.reload();
    await p.locator('[data-cuarto="301"] text').first().click();
    await p.locator("#cuarto-titulo", { hasText: "301" }).waitFor({ timeout: 5000 });

    // Por asignar: el filtro, la búsqueda y asignar con el acompañante.
    await p.selectOption("#f-sexo", "m");
    igual("el filtro «hombres» trae al acompañante (su sexo sale de «Esposo») y a Dani", (await p.locator("#pendientes li").allTextContents()).map((t) => t.split(" · ")[0]), ["Luis Mora", "Dani Solano"]);
    cierto("dice que el sexo salió del parentesco", /hombre \(por el parentesco\)/.test(await p.locator('#pendientes li[data-persona="i1:1"]').textContent()));
    await p.selectOption("#f-sexo", "-");
    igual("con el sexo deducido, nadie queda «sin dato»", await p.locator("#pendientes li").allTextContents(), ["Nadie con ese filtro."]);
    await p.selectOption("#f-sexo", "");
    await p.fill("#buscar", "heredia");
    igual("la búsqueda por delegación encuentra a Ana y a Luis", await p.locator("#pendientes li").count(), 2);
    await p.fill("#buscar", "");
    const filaAna = p.locator('#pendientes li[data-persona="i1:0"]');
    cierto("el nombre con < y > va como texto", (await filaAna.textContent()).includes("Ana Mora <b>Solís</b>") && (await filaAna.locator("b").count()) === 0);
    cierto("Ana trae la casilla para ir con Luis", /con Luis Mora/.test(await filaAna.textContent()));
    const op315 = filaAna.locator('select option[value="315"]');
    cierto("la 315 (llena el 27) no se puede elegir para Ana", await op315.evaluate((o) => o.disabled) && /llena alguna noche/.test(await op315.textContent()));
    const opC1 = filaAna.locator('select optgroup[label="Colchonetas fuera de las habitaciones"] option[value="C1"]');
    cierto("las colchonetas también se ofrecen al asignar", (await opC1.count()) === 1 && /3 libres/.test(await opC1.textContent()), await opC1.count() ? await opC1.textContent() : "no está");
    await filaAna.locator("select").selectOption("402");
    llamadas.length = 0;
    await filaAna.locator("button:has-text('Asignar')").click();
    await p.waitForFunction(() => /2 personas quedaron en la 402/.test(document.getElementById("estado").textContent));
    igual("con su acompañante: una llamada por persona", llamadas, [
      ["asignar", { p_inscripcion: "i1", p_persona: 0, p_cuarto: "402" }], ["asignar", { p_inscripcion: "i1", p_persona: 1, p_cuarto: "402" }]]);

    // Confirmar las sin confirmar: pregunta, y manda solo a Caro.
    llamadas.length = 0;
    const bTodas = p.locator("#confirmar-todas");
    igual("el botón dice cuántas faltan", (await bTodas.textContent()).trim(), "Confirmar la que falta");
    await bTodas.click();
    await p.locator(".avisos-dialogo").waitFor({ state: "visible", timeout: 5000 });
    cierto("antes de confirmar, avisa que desde ya la ven", /ve su habitación en «Mi inscripción»/.test(await p.locator(".avisos-dialogo").textContent()));
    await p.click(".avisos-dialogo button:has-text('Confirmarla')");
    await p.waitForFunction(() => /Se confirmó 1 persona/.test(document.getElementById("estado").textContent));
    igual("confirmar manda solo a la sin confirmar", llamadas, [["confirmar", { p_personas: [{ inscripcion: "i3", persona: 0 }], p_si: true }]]);

    // Las sueltas.
    cierto("la asignación suelta sale arriba, en rojo y con el motivo", await p.locator("#sueltas").isVisible() && /Hugo Anulado — habitación 401/.test(await p.locator("#sueltas").textContent()));
    llamadas.length = 0;
    await p.click("#sueltas button:has-text('Liberar')");
    await p.waitForFunction(() => /Se liberó el lugar de Hugo Anulado/.test(document.getElementById("estado").textContent));
    igual("«Liberar» quita la asignación", llamadas, [["asignar", { p_inscripcion: "i9", p_persona: 0, p_cuarto: null }]]);

    // Las colchonetas: crear un espacio, abrirlo y quitarlo.
    llamadas.length = 0;
    await p.fill("#espacio-nombre", "Gimnasio");
    await p.fill("#espacio-capacidad", "40");
    await p.click("#espacio-form button[type=submit]");
    await p.waitForFunction(() => /Se agregó el espacio «Gimnasio»/.test(document.getElementById("estado").textContent));
    igual("«Agregar el espacio» lo crea en la base con su nombre y su capacidad", llamadas, [["crear", { p_nombre: "Gimnasio", p_capacidad: 40 }]]);
    await zona.click();
    await p.locator("#cuarto").waitFor({ state: "visible", timeout: 5000 });
    cierto("el espacio se abre como una habitación", /Colchonetas: Salón de <i>prensa<\/i>/.test(await p.locator("#cuarto-titulo").textContent()) && (await p.locator("#cuarto-capacidad").getAttribute("max")) === "400");
    llamadas.length = 0;
    await p.click("#cuarto button:has-text('Quitar este espacio')");
    await p.locator(".avisos-dialogo").waitFor({ state: "visible", timeout: 5000 });
    await p.click(".avisos-dialogo button:has-text('Quitarlo')");
    await p.waitForFunction(() => /Se quitó «Salón de <i>prensa<\/i>»/.test(document.getElementById("estado").textContent));
    igual("vacío, se quita", llamadas, [["quitar", { p_numero: "C1" }]]);

    // Los camarotes: en la 402 (6 individuales) tres personas la noche del 27.
    datos = { cuartos: CUARTOS, sueltas: [], personas: PERSONAS.concat([
      // Ivo, 70 años, sin cama decidida: le conviene la de abajo.
      per({ inscripcion: "i10", codigo: "MET-0010", nombre: "Ivo Mayor", sexo: "m", nacimiento: "1956-01-10", desde: "2026-12-26", hasta: "2026-12-29", cuarto: "402" }),
      per({ inscripcion: "i11", codigo: "MET-0011", nombre: "Jose Arriba", sexo: "m", desde: "2026-12-26", hasta: "2026-12-29", cuarto: "402", cama: "arriba" }),
      per({ inscripcion: "i12", codigo: "MET-0012", nombre: "Kim Abajo", sexo: "m", desde: "2026-12-26", hasta: "2026-12-29", cuarto: "402", cama: "abajo" }),
    ]) };
    await p.reload();
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
    await p.click('[data-noche="2026-12-27"]');
    await p.locator('[data-cuarto="402"] text').first().click();
    await p.locator("#cuarto-camas").waitFor({ timeout: 5000 });
    cierto("la 402 (camarotes) trae las de camarotes y los baños con cubículos, y dice que falta saber cuál es cuál",
      /\(6\)/.test(await p.textContent("#cuarto-fotos summary")) && /no se sabe cuáles son de 4, de 6 o de 12/.test(await p.textContent("#cuarto-fotos"))
      && (await p.locator('#cuarto-fotos img[src="img/albergue/bano-cubiculos-1.jpg"]').count()) === 1);
    cierto("la 402 dice cuántas camas de cada lado hay ocupadas esa noche", /abajo 1 de 3 · arriba 1 de 3 · 1 sin cama decidida/.test(await p.locator("#cuarto-camas").textContent()),
      await p.locator("#cuarto-camas").textContent());
    const filaIvo = p.locator('#cuarto li[data-persona="i10:0"]');
    cierto("a Ivo (70 años) le conviene la de abajo", /Le conviene la de abajo \(70 años\)/.test(await filaIvo.textContent()), await filaIvo.textContent());
    cierto("a Jose (36 años) no se le sugiere nada", !/Le conviene/.test(await p.locator('#cuarto li[data-persona="i11:0"]').textContent()));
    igual("cada uno con su cama elegida", [await filaIvo.locator("select[data-cama]").inputValue(), await p.locator('select[data-cama="i11:0"]').inputValue(), await p.locator('select[data-cama="i12:0"]').inputValue()], ["", "arriba", "abajo"]);
    cierto("la cama tiene su etiqueta para el lector de pantalla", await filaIvo.locator("label:has(select[data-cama])").count() === 1);
    llamadas.length = 0;
    await filaIvo.locator("select[data-cama]").selectOption("abajo");
    await p.waitForFunction(() => /Ivo Mayor duerme abajo en la 402/.test(document.getElementById("estado").textContent));
    igual("elegir «abajo» lo guarda la base", llamadas, [["cama", { p_inscripcion: "i10", p_persona: 0, p_cama: "abajo" }]]);
    // Una habitación sin camarotes (matrimoniales) no ofrece cama.
    await p.locator('[data-cuarto="315"] text').first().click();
    await p.locator("#cuarto-titulo", { hasText: "315" }).waitFor({ timeout: 5000 });
    cierto("la 315 (matrimoniales) no tiene camarotes", (await p.locator("#cuarto-camas").count()) === 0 && (await p.locator("#cuarto select[data-cama]").count()) === 0);
    // Si bajó la capacidad y ya no caben de un lado, lo dice.
    datos = { cuartos: CUARTOS.map((c) => (c.numero === "402" ? Object.assign({}, c, { capacidad: 3 }) : c)), sueltas: [], personas: datos.personas.map((x) => (x.inscripcion === "i10" ? Object.assign({}, x, { cama: "abajo" }) : x)) };
    await p.reload();
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
    await p.click('[data-noche="2026-12-27"]');
    await p.locator('[data-cuarto="402"] text').first().click();
    await p.locator("#cuarto-camas").waitFor({ timeout: 5000 });
    cierto("con capacidad 3 (2 abajo, 1 arriba) y dos abajo cabe; avisa solo si se pasa", !/Hay más personas/.test(await p.locator("#cuarto").textContent()) && /abajo 2 de 2 · arriba 1 de 1/.test(await p.locator("#cuarto-camas").textContent()),
      await p.locator("#cuarto-camas").textContent());
    datos = { cuartos: CUARTOS.map((c) => (c.numero === "402" ? Object.assign({}, c, { capacidad: 2 }) : c)), sueltas: [], personas: datos.personas };
    await p.reload();
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
    await p.click('[data-noche="2026-12-27"]');
    await p.locator('[data-cuarto="402"] text').first().click();
    await p.locator("#cuarto-camas").waitFor({ timeout: 5000 });
    cierto("con capacidad 2 (1 abajo) y dos abajo, avisa que hay que cambiar a alguien", /Hay más personas de las que caben abajo/.test(await p.locator("#cuarto").textContent()));

    // La reserva y la propuesta automática, con otras personas.
    const pp = (o) => per(Object.assign({ desde: "2026-12-26", hasta: "2026-12-30", delegacion: "San José" }, o));
    const g = (ins, num, o, acomp) => [pp(Object.assign({ inscripcion: ins, codigo: "MET-0" + num, nombre: "Titular " + ins }, o))]
      .concat((acomp || []).map((a, k) => pp(Object.assign({ inscripcion: ins, persona: k + 1, codigo: "MET-0" + num, nombre: "Acomp " + ins + "-" + (k + 1), rol: "acompanante", acompanante_de: "Titular " + ins, sexo: null }, a))));
    const CON_RESERVA = CUARTOS.map((c) => (c.numero === "321" ? Object.assign({}, c, { reservada_para: "Oscar <b>Angulo</b>, organizador" }) : c));
    datos = { cuartos: CON_RESERVA, sueltas: [], personas: [].concat(
      g("g1", 101, { sexo: "m", titulo: "GM" }),
      g("g2", 102, { sexo: "f", titulo: "WIM" }),
      g("g3", 103, { sexo: "m", titulo: "IM" }, [{ parentesco: "Esposa" }]),
      g("g4", 104, { sexo: "m", nacimiento: "2014-04-04" }, [{ parentesco: "Mamá" }]),
      g("g5", 105, { sexo: "f" }, [{ parentesco: "Amistad" }]),
      g("g6", 106, { sexo: "m" }, [{ parentesco: "novia" }]),
      g("g7", 107, { sexo: "f" }, [{ parentesco: "Esposo" }])) };
    await p.reload();
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
    igual("la reservada no cuenta en las camas (276 − 2)", await cifra("camas"), "274");
    igual("GM, IM y WGM son invitados especiales por su título, sin casilla", [await p.locator('#pendientes [data-especial-titulado="g1:0"]').textContent(), await p.locator('#pendientes [data-especial="g1:0"]').count(), await p.locator('#pendientes [data-especial="g4:0"]').count()],
      ["★ Titulado (GM): ropa de cama", 0, 1]);
    // Pedido del dueño (17/12/2026): «los invitados son solo los IM, GM, WGM».
    igual("otro título (WIM) no lo hace invitado especial: lleva la casilla, sin marcar", [await p.locator('#pendientes [data-especial-titulado="g2:0"]').count(), await p.locator('#pendientes [data-especial="g2:0"]').count(), await p.locator('#pendientes [data-especial="g2:0"]').isChecked()],
      [0, 1, false]);
    igual("la 321 sale reservada en el mapa", await nivel("321"), "reservada");
    cierto("y lo dice escrito y al lector de pantalla", /reservada/.test(await p.locator('[data-cuarto="321"]').textContent()) && /Habitación 321: reservada para Oscar <b>Angulo<\/b>, organizador/.test(await p.locator('[data-cuarto="321"]').getAttribute("aria-label")));
    await p.locator('[data-cuarto="321"] text').first().click();
    await p.locator("#cuarto-reservada").waitFor({ timeout: 5000 });
    cierto("abierta, dice para quién (como texto) y no ofrece asignar a nadie", /Reservada para Oscar <b>Angulo<\/b>, organizador/.test(await p.locator("#cuarto-reservada").textContent())
      && (await p.locator("#cuarto-reservada b").count()) === 0 && (await p.locator("#cuarto-agregar").count()) === 0);
    llamadas.length = 0;
    await p.click("#cuarto button[data-quitar-reserva]");
    await p.waitForFunction(() => /Se quitó la reserva de la 321/.test(document.getElementById("estado").textContent));
    igual("«Quitar la reserva» la quita en la base", llamadas, [["reservar", { p_numero: "321", p_para: null }]]);
    await p.locator('[data-cuarto="330"] text').first().click();
    await p.locator("#cuarto-titulo", { hasText: "330" }).waitFor({ timeout: 5000 });
    llamadas.length = 0;
    await p.fill("#cuarto-reserva", "Árbitro principal");
    await p.click("#cuarto button[type=submit]:has-text('Reservarla')");
    await p.waitForFunction(() => /La 330 quedó reservada para Árbitro principal/.test(document.getElementById("estado").textContent));
    igual("«Reservarla» la reserva con el nombre escrito", llamadas, [["reservar", { p_numero: "330", p_para: "Árbitro principal" }]]);
    await p.click("#cuarto button:has-text('Cerrar')");
    igual("en «Por asignar», la habitación reservada no se ofrece", await p.locator('#pendientes li[data-persona="g1:0"] select option[value="321"]').count(), 0);

    // El sexo de los acompañantes.
    igual("el de la mamá se deduce del parentesco", await p.locator('select[data-sexo="g4:1"] option').first().textContent(), "deducido: mujer (de «Mamá»)");
    igual("«Amistad» no dice nada: sin dato", await p.locator('select[data-sexo="g5:1"] option').first().textContent(), "sin dato");
    llamadas.length = 0;
    await p.locator('select[data-sexo="g5:1"]').selectOption("m");
    await p.waitForFunction(() => /Acomp g5-1 quedó como hombre/.test(document.getElementById("estado").textContent));
    igual("corregirlo a mano lo guarda la base", llamadas, [["sexo", { p_inscripcion: "g5", p_persona: 1, p_sexo: "m" }]]);

    // La propuesta, con todas las habitaciones vacías.
    await p.click("#proponer");
    await p.locator("#propuesta-lista").waitFor({ timeout: 5000 });
    const enProp = async (num) => (await p.locator(`[data-propuesta-cuarto="${num}"]`).count()) ? await p.locator(`[data-propuesta-cuarto="${num}"]`).textContent() : "";
    cierto("el GM que viene solo, en una de 2 camas (la 311)", /Titular g1 · MET-0101.*Titulado \(GM\) sin acompañantes/.test(await enProp("311")), await enProp("311"));
    cierto("la WIM que viene sola, en la siguiente de 2 camas (la 314)", /Titular g2.*Titulado \(WIM\)/.test(await enProp("314")), await enProp("314"));
    cierto("el IM con su esposa, en la primera king (la 309)", /Titular g3/.test(await enProp("309")) && /Acomp g3-1/.test(await enProp("309")) && /IM con su acompañante: la king/.test(await enProp("309")), await enProp("309"));
    cierto("los novios, en la otra king (la 310)", /Titular g6/.test(await enProp("310")) && /Pareja: la king/.test(await enProp("310")), await enProp("310"));
    cierto("los esposos, en la 322: se salta la 321 reservada", /Titular g7/.test(await enProp("322")) && (await enProp("321")) === "", [await enProp("321"), await enProp("322")]);
    cierto("el niño con su mamá, en su propia habitación (la más pequeña: la 315)", /Titular g4/.test(await enProp("315")) && /Acomp g4-1/.test(await enProp("315")) && /Habitación propia para su inscripción/.test(await enProp("315")), await enProp("315"));
    cierto("avisa a quién le falta el sexo", /Acomp g5-1/.test(await p.locator("#propuesta-sin-sexo").textContent()));
    cierto("dice cuántas personas y que queda sin confirmar", /Propone lugar para 12 personas en 7 habitaciones/.test(await p.locator("#propuesta-resumen").textContent()) && /sin confirmar/.test(await p.locator("#propuesta-resumen").textContent()),
      await p.locator("#propuesta-resumen").textContent());
    await p.click("#propuesta-descartar");
    cierto("«Descartar» la quita", !(await p.locator("#propuesta").isVisible()));

    // Ya sin habitaciones vacías: comparten, con equidad, y el menor no va con adultos ajenos.
    // La 301 y la 303 (no comparten baño).
    const DOS = CUARTOS.map((c) => Object.assign({}, c, { se_presta: c.numero === "301" || c.numero === "303" }));
    datos = { cuartos: DOS, sueltas: [], personas: [].concat(
      g("a", 201, { sexo: "f", preferencia: "individual" }, [{ parentesco: "madre" }]),
      g("b", 202, { sexo: "f", preferencia: "compartida" }, [{ parentesco: "Hermana" }]),
      g("c", 203, { sexo: "m", delegacion: "Heredia" }, [{ parentesco: "Padre", delegacion: "Heredia" }]),
      g("d", 204, { sexo: "m", nacimiento: "2012-02-02", delegacion: "Cartago" })) };
    await p.reload();
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
    await p.click("#proponer");
    await p.locator("#propuesta-lista").waitFor({ timeout: 5000 });
    cierto("quien pidió «individual» tiene su habitación (la 301)", /Titular a · MET-0201.*Habitación propia/.test(await enProp("301")), await enProp("301"));
    cierto("los dos hombres, la otra (la 303)", /Titular c/.test(await enProp("303")) && !/Titular b/.test(await enProp("303")), await enProp("303"));
    cierto("las dos mujeres de «compartida» comparten con las otras dos (misma composición y delegación)", /Titular b.*Comparte con MET-0201 \(mujeres, misma composición, misma delegación\)/.test(await enProp("301")), await enProp("301"));
    cierto("el menor que viene solo no va con adultos de otra inscripción: sin lugar", /Titular d · MET-0204 · menor de edad/.test(await p.locator("#propuesta-sin-lugar").textContent()));
    llamadas.length = 0;
    await p.click("#propuesta-aplicar");
    await p.locator(".avisos-dialogo").waitFor({ state: "visible", timeout: 5000 });
    cierto("antes de aplicar, avisa que queda sin confirmar", /Se asignan 6 personas como dice la propuesta, sin confirmar/.test(await p.locator(".avisos-dialogo").textContent()));
    await p.click(".avisos-dialogo button:has-text('Asignar las 6')");
    await p.waitForFunction(() => /Se asignaron 6 personas con la propuesta/.test(document.getElementById("estado").textContent));
    igual("«Aplicar» manda todo en una sola llamada", llamadas, [["varios", { p_lista: [
      { inscripcion: "a", persona: 0, cuarto: "301" }, { inscripcion: "a", persona: 1, cuarto: "301" },
      { inscripcion: "c", persona: 0, cuarto: "303" }, { inscripcion: "c", persona: 1, cuarto: "303" },
      { inscripcion: "b", persona: 0, cuarto: "301" }, { inscripcion: "b", persona: 1, cuarto: "301" }] }]]);
    await p.locator("#propuesta").waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
    cierto("aplicada, la propuesta se cierra", !(await p.locator("#propuesta").isVisible()));

    // El baño compartido: la 301 y la 302 lo comparten; la 303 tiene el suyo con la 304, que no se presta.
    const TRES = CUARTOS.map((c) => Object.assign({}, c, { se_presta: ["301", "302", "303"].includes(c.numero) }));
    datos = { cuartos: TRES, sueltas: [], personas: [].concat(
      g("a", 301, { sexo: "f", preferencia: "individual" }, [{ parentesco: "madre" }]),
      g("c", 302, { sexo: "m" }, [{ parentesco: "Padre" }]),
      g("e", 303, { sexo: "f" }, [{ parentesco: "Tía" }])) };
    await p.reload();
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
    await p.click("#proponer");
    await p.locator("#propuesta-lista").waitFor({ timeout: 5000 });
    cierto("las mujeres que pidieron «individual», en la 301", /Titular a/.test(await enProp("301")), await enProp("301"));
    cierto("los hombres no van a la 302 (comparte baño con las mujeres de la 301): van a la 303", /Titular c/.test(await enProp("303")) && !/Titular c/.test(await enProp("302")), [await enProp("302"), await enProp("303")]);
    cierto("las otras mujeres, a la 302, y dice con quién comparten el baño", /Titular e.*Habitación propia para su inscripción · baño compartido con la 301 \(MET-0301\)/.test(await enProp("302")), await enProp("302"));
    await p.click("#propuesta-descartar");
    // Solo la 301 y la 302: los hombres no tienen dónde (la única libre comparte baño con mujeres).
    datos = { cuartos: CUARTOS.map((c) => Object.assign({}, c, { se_presta: ["301", "302"].includes(c.numero) })), sueltas: [], personas: datos.personas.filter((x) => x.inscripcion !== "e") };
    await p.reload();
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
    await p.click("#proponer");
    await p.locator("#propuesta-lista").waitFor({ timeout: 5000 });
    cierto("con solo la 301 y la 302, los hombres quedan sin lugar antes que compartir baño con mujeres", (await enProp("302")) === "" && /Titular c/.test(await p.locator("#propuesta-sin-lugar").textContent()), await enProp("302"));
    await p.click("#propuesta-descartar");

    // Sin lugares suficientes: «Faltan lugares».
    datos = { cuartos: CUARTOS.map((c) => Object.assign({}, c, { capacidad: c.numero === "301" ? 2 : 0, se_presta: c.numero === "301" })), personas: PERSONAS.map((x) => Object.assign({}, x, { cuarto: null, confirmada_en: null })), sueltas: [] };
    await p.reload();
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
    igual("con 2 camas y 8 personas la noche del 27, faltan 6", await cifra("faltan"), "6");

    // Las habitaciones que comparten baño: una mujer en la 301 y un hombre en la 302 la
    // noche del 27 (las dos comparten baño); la 303-304, con solo mujeres.
    datos = { cuartos: CUARTOS, sueltas: [], personas: [
      per({ inscripcion: "b1", codigo: "MET-0101", nombre: "Mia Baño", sexo: "f", desde: "2026-12-26", hasta: "2026-12-29", cuarto: "301" }),
      per({ inscripcion: "b2", codigo: "MET-0102", nombre: "Leo Baño", sexo: "m", desde: "2026-12-27", hasta: "2026-12-28", cuarto: "302" }),
      per({ inscripcion: "b3", codigo: "MET-0103", nombre: "Sol Baño", sexo: "f", desde: "2026-12-26", hasta: "2026-12-29", cuarto: "303" }),
      per({ inscripcion: "b4", codigo: "MET-0104", nombre: "Eva Baño", sexo: "f", desde: "2026-12-26", hasta: "2026-12-29", cuarto: "304" }),
      per({ inscripcion: "b5", codigo: "MET-0105", nombre: "Ron Baño", sexo: "m", desde: "2026-12-26", hasta: "2026-12-29" })] };
    await p.reload();
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
    await p.click('[data-noche="2026-12-27"]');
    igual("los 15 pares que comparten baño salen marcados en el mapa", await p.locator("#mapas [data-bano]").count(), 15);
    igual("la 301-302 con una mujer y un hombre esa noche: en rojo y con ⚠", [await p.locator('[data-bano="301-302"]').getAttribute("data-mixto"), await p.locator('[data-bano-aviso="301-302"]').count()], ["si", 1]);
    igual("la 303-304, solo mujeres: sin aviso", [await p.locator('[data-bano="303-304"]').getAttribute("data-mixto"), await p.locator('[data-bano-aviso="303-304"]').count()], ["no", 0]);
    cierto("el lector de pantalla oye con quién comparte baño y el aviso", /comparte baño con la 302: esa noche lo usan hombres y mujeres/.test(await p.locator('[data-cuarto="301"]').getAttribute("aria-label")),
      await p.locator('[data-cuarto="301"]').getAttribute("aria-label"));
    await p.click('[data-noche="2026-12-26"]');
    igual("la noche del 26 la 302 está vacía: sin aviso", await p.locator('[data-bano="301-302"]').getAttribute("data-mixto"), "no");
    await p.click('[data-noche="2026-12-27"]');
    await p.locator('[data-cuarto="301"] text').first().click();
    await p.locator("#cuarto-bano").waitFor({ timeout: 5000 });
    cierto("la habitación abierta dice con quién comparte baño y que lo usan hombres y mujeres", /⚠ Comparte baño con la 302: 1 persona esa noche \(hombres\)\. Ese baño lo usan hombres y mujeres\./.test(await p.textContent("#cuarto-bano")), await p.textContent("#cuarto-bano"));
    const op302 = p.locator('#pendientes li[data-persona="b5:0"] select option[value="301"]');
    cierto("al elegir habitación, se ve con quién comparte el baño", /baño con la 302 \(hombres\)/.test(await op302.textContent()), await op302.textContent());
    await p.locator('[data-cuarto="420"] text').first().click();
    igual("una de 12 camas no comparte baño con otra", await p.locator("#cuarto-bano").count(), 0);
    igual("sin errores en la página", pErr, []);

    /* ----- 3. En el celular ----- */
    console.log("   Celular");
    await p.setViewportSize({ width: 375, height: 800 });
    await p.reload();
    await p.locator("[data-cuarto]").first().waitFor({ timeout: 8000 });
    if (process.env.CAPTURA) await p.locator("[data-ocupantes-cuarto]").first().screenshot({ path: process.env.CAPTURA + "/albergue-cel.png" });
    cierto("en el celular, sin barra de desplazamiento de lado", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await p.close();
  } finally {
    await nav.close();
  }
  console.log(fallas ? "\n✗ " + fallas + " falla(s)" : "\n✓ Todo bien");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
