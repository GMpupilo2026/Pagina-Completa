#!/usr/bin/env node
/* La organización del Metropolitano 2026 (metropolitano-organizacion.html),
 * en un navegador de verdad con un Supabase de mentira que imita las reglas
 * de la base (quién marca, quién asigna, quién arma el equipo).
 *
 * Lo que se rompe acá se rompe CALLADO:
 *  - una colaboradora que ve el selector de «Asignar a» cree que asignó, y la
 *    base lo rechaza (o peor: la página no dice nada);
 *  - «quién la marcó» que no se pinta deja la lista sin saber quién trabajó;
 *  - una nota con HTML que se pinta con innerHTML ejecutaría lo que traiga;
 *  - y la página se le pintaría a quien no es del equipo.
 *
 * Ver «La organización del Metropolitano 2026» en
 * docs/decisiones/cuentas-y-formularios.md.
 *
 * Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
 *       node herramientas/verificar-metropolitano-organizacion.js
 */
const fs = require("fs");
const { chromium } = require("./lib/playwright-con-sesion");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = typeof hallado === "object" ? JSON.stringify(hallado) : String(hallado);
  const b = typeof esperado === "object" ? JSON.stringify(esperado) : String(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + a);
}

const KARINA = "k-1", JEAN = "j-1", ADMIN = "a-1", AJENO = "x-1";
const XSS = '<img src=x onerror="window.__xss=1">ojo';

/* El doble. `yo` es quien mira; las reglas son las de la base. */
function cliente(yo) {
  return `(() => {
  const YO = ${JSON.stringify(yo)};
  const perfiles = { "${KARINA}": "Karina Rojas", "${JEAN}": "Jean Quesada", "${ADMIN}": "Administrador", "${AJENO}": "Alguien de afuera" };
  const equipo = { "${KARINA}": false, "${JEAN}": false };
  const admin = (id) => id === "${ADMIN}";
  const enEquipo = (id) => admin(id) || id in equipo;
  const coordina = (id) => admin(id) || equipo[id] === true;
  const tareas = [
    { id: "sede-contrato", seccion: "Sede: Estadio Nacional", orden: 2110, titulo: "Contrato con el Estadio", detalle: "Fechas y montaje", para: "2026-11-27", plataforma: false, responsable_id: null, hecho: false, hecho_por: null, hecho_en: null, nota: ${JSON.stringify(XSS)}, activa: true },
    { id: "sede-visita", seccion: "Sede: Estadio Nacional", orden: 2130, titulo: "Visita técnica", detalle: null, para: "2026-12-20", plataforma: false, responsable_id: "${JEAN}", hecho: false, hecho_por: null, hecho_en: null, nota: null, activa: true, externo: "admin_fca", externo_detalle: null },
    { id: "insc-camas", seccion: "Inscripciones", orden: 6550, titulo: "Poner las camas", detalle: null, para: "2026-12-01", plataforma: true, responsable_id: null, hecho: false, hecho_por: null, hecho_en: null, nota: null, activa: true },
  ];
  const historial = [];
  let adjuntos = [];
  const archivos = {};   // el bucket: ruta -> dueño
  let nid = 1;
  window.__llamadas = [];
  const anotar = (tarea_id, accion, detalle) => historial.unshift({ id: nid++, tarea_id, persona_id: YO, accion, detalle: detalle || null, en: new Date().toISOString() });
  const mal = (m) => Promise.resolve({ data: null, error: { message: m } });
  const bien = (d) => Promise.resolve({ data: d, error: null });
  const funciones = {
    metropolitano_equipo_ver() {
      if (!enEquipo(YO)) return mal("Esta página es del equipo organizador del Metropolitano.");
      const ids = new Set([...Object.keys(equipo), YO, ...tareas.map((t) => t.responsable_id).filter(Boolean), ...historial.map((h) => h.persona_id)]);
      return bien([...ids].map((id) => ({ persona_id: id, nombre: perfiles[id], coordina: coordina(id), es_admin: admin(id), en_equipo: enEquipo(id), yo: id === YO })));
    },
    metropolitano_tarea_marcar({ p_id, p_hecho }) {
      if (!enEquipo(YO)) return mal("Solo el equipo organizador marca tareas.");
      const t = tareas.find((x) => x.id === p_id);
      if (t.hecho !== p_hecho) { t.hecho = p_hecho; t.hecho_por = p_hecho ? YO : null; t.hecho_en = p_hecho ? new Date().toISOString() : null; anotar(p_id, p_hecho ? "marco" : "desmarco"); }
      return bien(t);
    },
    metropolitano_tarea_nota({ p_id, p_nota }) {
      const t = tareas.find((x) => x.id === p_id); t.nota = p_nota.trim() || null; anotar(p_id, "nota", t.nota); return bien(t);
    },
    metropolitano_tarea_asignar({ p_id, p_persona }) {
      const t = tareas.find((x) => x.id === p_id);
      let que;
      if (coordina(YO)) que = p_persona === null ? "solto" : p_persona === YO ? "tomo" : "asigno";
      else if (p_persona === YO && !t.responsable_id) que = "tomo";
      else if (p_persona === null && t.responsable_id === YO) que = "solto";
      else return mal("Solo quien coordina asigna tareas a otra persona.");
      t.responsable_id = p_persona; anotar(p_id, que, que === "asigno" ? perfiles[p_persona] : null); return bien(t);
    },
    metropolitano_tarea_guardar({ p }) {
      if (!coordina(YO)) return mal("Solo quien coordina crea o cambia tareas.");
      const t = { id: "nueva-" + nid, seccion: p.seccion, orden: 9000, titulo: p.titulo, detalle: p.detalle || null, para: p.para, plataforma: p.plataforma, responsable_id: null, hecho: false, hecho_por: null, hecho_en: null, nota: null, activa: true };
      tareas.push(t); anotar(t.id, "creo", t.titulo); return bien(t);
    },
    metropolitano_equipo_buscar({ p_texto }) {
      if (!admin(YO)) return mal("Solo administración arma el equipo del Metropolitano.");
      return bien([{ persona_id: "m-1", nombre: "Maria Herrera", rol: "profesor" }].filter((x) => x.nombre.toLowerCase().includes(p_texto.toLowerCase())));
    },
    metropolitano_equipo_fijar({ p_persona, p_coordina }) {
      if (!admin(YO)) return mal("Solo administración arma el equipo del Metropolitano.");
      if (p_persona === "m-1") perfiles["m-1"] = "Maria Herrera";
      equipo[p_persona] = !!p_coordina; return bien(!!p_coordina);
    },
    metropolitano_tarea_externo({ p_id, p_externo, p_detalle }) {
      if (!coordina(YO)) return mal("Solo quien coordina dice a quién le corresponde una tarea.");
      if (p_externo === "otros" && !(p_detalle || "").trim()) return mal("Escribe a quién le corresponde (por ejemplo, ICODER).");
      const t = tareas.find((x) => x.id === p_id);
      t.externo = p_externo || null; t.externo_detalle = p_externo === "otros" ? p_detalle.trim() : null;
      const nombres = { tesoreria: "Tesorería", elo: "Elo", admin_fca: "Administrador FCA" };
      anotar(p_id, "externo", p_externo === "otros" ? t.externo_detalle : nombres[p_externo] || "(nadie de afuera)");
      return bien(t);
    },
    // «Compartir solo para mirar»: los enlaces de la vista de la federación.
    metropolitano_org_enlaces_ver() { return admin(YO) ? bien(enlaces.slice()) : bien([]); },
    metropolitano_org_enlace_crear({ p_para }) {
      if (!admin(YO)) return mal("Solo la administración comparte la organización del Metropolitano.");
      if (!(p_para || "").trim()) return mal("Escribe para quién es el enlace (hasta 80 letras).");
      const token = "ef".repeat(32);
      enlaces.unshift({ token, para: p_para.trim(), creado: new Date().toISOString(), creado_por: "Administrador", visto_at: null, visitas: 0 });
      return bien(token);
    },
    metropolitano_org_enlace_apagar({ p_token }) {
      if (!admin(YO)) return mal("Solo la administración comparte la organización del Metropolitano.");
      enlaces = enlaces.filter((e) => e.token !== p_token); return bien(null);
    },
    // Los archivos de las tareas: la fila solo si el archivo está en el bucket
    // y es de quien llama; quitar, quien lo subió o quien coordina.
    metropolitano_adjunto_agregar({ p_tarea, p_ruta, p_bytes }) {
      if (!enEquipo(YO)) return mal("Solo el equipo del Metropolitano adjunta archivos.");
      if (p_ruta.split("/")[0] !== p_tarea) return mal("Ese archivo no es de esta tarea.");
      if (archivos[p_ruta] !== YO) return mal("El archivo no terminó de subirse. Prueba otra vez.");
      const a = { id: nid++, tarea_id: p_tarea, ruta: p_ruta, nombre: p_ruta.split("/")[2], bytes: p_bytes, subido_por: YO, subido_en: new Date().toISOString() };
      adjuntos.push(a); anotar(p_tarea, "adjunto", a.nombre); return bien(a.id);
    },
    metropolitano_adjunto_quitar({ p_id }) {
      const a = adjuntos.find((x) => x.id === p_id);
      if (!a) return mal("Ese archivo ya no está.");
      if (!(enEquipo(YO) && (a.subido_por === YO || coordina(YO)))) return mal("Solo quien subió el archivo o quien coordina lo puede quitar.");
      adjuntos = adjuntos.filter((x) => x.id !== p_id); anotar(a.tarea_id, "quito_adjunto", a.nombre); return bien(a.ruta);
    },
    // Un jugador que paga en el A y el blitz, y un GM gratis en el A.
    metropolitano_org_inscritos() {
      if (!enEquipo(YO)) return bien([]);
      return bien([{ torneo: "A", jugadores: 2, pagan: 1, verificados: 1 }, { torneo: "B", jugadores: 30, pagan: 30, verificados: 12 },
        { torneo: "U14", jugadores: 0, pagan: 0, verificados: 0 }, { torneo: "BLITZ", jugadores: 1, pagan: 1, verificados: 1 }]);
    },
    metropolitano_equipo_quitar({ p_persona }) { if (!admin(YO)) return mal("no"); delete equipo[p_persona]; return bien(true); },
  };
  let enlaces = [];
  function consulta(tabla) {
    const filtros = [];
    let orden = null, asc = true;
    const q = {
      select() { return q; },
      eq(c, v) { filtros.push((f) => f[c] === v); return q; },
      order(c, o) { orden = c; asc = !o || o.ascending !== false; return q; },
      range(a, b) {
        if (!enEquipo(YO)) return bien([]);
        let filas = (tabla === "metropolitano_tareas" ? tareas : tabla === "metropolitano_tareas_historial" ? historial : tabla === "metropolitano_tareas_adjuntos" ? adjuntos : []).filter((f) => filtros.every((p) => p(f)));
        if (orden) filas = filas.slice().sort((x, y) => (x[orden] > y[orden] ? 1 : -1) * (asc ? 1 : -1));
        return bien(filas.slice(a, b + 1).map((f) => Object.assign({}, f)));
      },
    };
    return q;
  }
  window.sb = {
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: YO }, access_token: "t" } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    from: consulta,
    storage: { from: (b) => ({
      upload(ruta, blob) { window.__llamadas.push("upload:" + b); if (!enEquipo(YO)) return mal("new row violates row-level security policy"); archivos[ruta] = YO; return bien({ path: ruta }); },
      download(ruta) { return ruta in archivos ? bien(new Blob(["x"], { type: "image/png" })) : mal("not found"); },
      remove(rutas) { rutas.forEach((r) => delete archivos[r]); window.__llamadas.push("remove"); return bien([]); },
    }) },
    rpc(fn, args) { window.__llamadas.push(fn); return funciones[fn] ? funciones[fn](args || {}) : bien(null); },
    channel() { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
  };
})();`;
}

async function abrir(browser, yo, sufijo, viewport) {
  const ctx = await browser.newContext(viewport ? { serviceWorkers: "block", viewport } : { serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: cliente(yo) }));
  await page.goto(BASE + "/metropolitano-organizacion.html" + (sufijo || ""), { waitUntil: "networkidle" });
  return { ctx, page, errores };
}

const seVe = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);

(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });

  console.log("\nUna colaboradora del equipo (Karina)");
  const k = await abrir(browser, KARINA);
  let p = k.page;
  await p.waitForSelector("#lista li");
  igual("ve las tres tareas, en dos secciones", [await p.locator("#lista li").count(), await p.locator("#lista details").count()], [3, 2]);
  igual("no ve «Asignar a» ni «Agregar una tarea» ni el formulario del equipo",
    [await p.locator("#lista select").count(), await seVe(p, "#nueva"), await seVe(p, "#form-equipo")], [0, false, false]);
  igual("la nota con HTML se ve literal y no se ejecuta",
    await p.evaluate(() => [!!window.__xss, document.querySelectorAll("#lista img").length, document.getElementById("tarea-sede-contrato").textContent.includes("<img")]), [false, 0, true]);
  igual("ve a quién de afuera le corresponde la visita, en la tarea y en «Fuera del equipo»",
    await p.evaluate(() => [document.getElementById("tarea-sede-visita").textContent.includes("Le corresponde a: Administrador FCA"),
      document.getElementById("externos").textContent.includes("Administrador FCA"), document.getElementById("externos").textContent.includes("Visita técnica")]), [true, true, true]);
  igual("pero no puede cambiarlo (no hay selector de «Le corresponde a»)", await p.locator("#lista select[id^=ext-]").count(), 0);
  igual("«Inscritos»: el A en rojo (1 de 30, el GM no cuenta), el B en verde, escrito",
    await p.evaluate(() => { const li = (t) => document.querySelector('#inscritos-torneos li[data-torneo="' + t + '"]');
      return [li("A").className, /1 de 30/.test(li("A").textContent), /Faltan 29 para cubrir \$2200/.test(li("A").textContent), /1 titulado\(s\) gratis/.test(li("A").textContent),
        li("B").className, /✓ Premios cubiertos/.test(li("B").textContent), /18/.test(li("U14").textContent), /de 75/.test(li("BLITZ").textContent)]; }),
    ["mo-ins faltan", true, true, true, "mo-ins cubierto", true, true, true]);
  igual("y el rojo se distingue del verde (color medido, no la clase)",
    await p.evaluate(() => { const c = (t) => getComputedStyle(document.querySelector('#inscritos-torneos li[data-torneo="' + t + '"]')).backgroundColor; return c("A") !== c("B"); }), true);
  igual("sin el enlace a la lista de inscritos (es de administración)", await seVe(p, "#inscritos-enlace"), false);
  await p.click("#ba-sede-contrato");
  await p.setInputFiles("#adj-sede-contrato", { name: "Cotización del Estadio.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 prueba") });
  await p.waitForFunction(() => /Cotizacion-del-Estadio\.pdf/.test(document.getElementById("tarea-sede-contrato").textContent));
  igual("adjunta un PDF: sale en la tarea con quién lo subió, el chip 📎 y el historial",
    await p.evaluate(() => { const li = document.getElementById("tarea-sede-contrato"); return [/Lo subió Karina Rojas/.test(li.textContent), /📎 1 archivo/.test(li.textContent), window.__llamadas.includes("upload:metropolitano-organizacion") && window.__llamadas.includes("metropolitano_adjunto_agregar"), /adjuntó «Cotizacion-del-Estadio\.pdf»/.test(document.getElementById("actividad").textContent)]; }),
    [true, true, true, true]);
  await p.locator("#tarea-sede-contrato button", { hasText: "Quitar" }).click();
  await p.getByRole("button", { name: "Quitar el archivo", exact: true }).click();
  await p.waitForFunction(() => /Todavía no tiene archivos/.test(document.getElementById("tarea-sede-contrato").textContent));
  igual("y lo quita (con su confirmación): se borra la fila y el archivo del bucket", await p.evaluate(() => window.__llamadas.includes("metropolitano_adjunto_quitar") && window.__llamadas.includes("remove")), true);
  await p.click("#ba-sede-contrato");
  igual("ni ve «Compartir solo para mirar» (eso es de la administración)", [await seVe(p, "#compartir"), await p.evaluate(() => window.__llamadas.includes("metropolitano_org_enlaces_ver"))], [false, false]);
  igual("la tarea de Jean dice su responsable y no ofrece tomarla",
    await p.evaluate(() => { const li = document.getElementById("tarea-sede-visita"); return [li.textContent.includes("Responsable: Jean Quesada"), [...li.querySelectorAll("button")].some((b) => b.textContent === "Me encargo yo")]; }), [true, false]);

  await p.check("#c-sede-contrato");
  await p.waitForFunction(() => /La marcó Karina Rojas/.test(document.getElementById("tarea-sede-contrato").textContent));
  igual("al marcarla, la base anota quién (se pinta «La marcó Karina Rojas»)", await p.evaluate(() => window.__llamadas.includes("metropolitano_tarea_marcar")), true);
  igual("el avance sube a 1 de 3", (await p.textContent("#cifras")).includes("33 %hecho (1 de 3)"), true);
  igual("«Lo último que se hizo» lo cuenta", (await p.textContent("#actividad")).includes("Karina Rojas la marcó como hecha"), true);

  await p.locator("#tarea-insc-camas button", { hasText: "Me encargo yo" }).click();
  await p.waitForFunction(() => /Responsable: Karina Rojas \(tú\)/.test(document.getElementById("tarea-insc-camas").textContent));
  await p.click('.filtro[data-filtro="mias"]');
  igual("«Mis tareas» muestra solo la que tomó", await p.$$eval("#lista li", (l) => l.map((x) => x.id)), ["tarea-insc-camas"]);
  igual("y ahí puede soltarla", await p.locator("#tarea-insc-camas button", { hasText: "Soltar esta tarea" }).count(), 1);
  await p.click('.filtro[data-filtro="todo"]');

  await p.click("#bh-sede-contrato");
  igual("el historial de la tarea dice quién la marcó", (await p.textContent("#tarea-sede-contrato ol")).includes("Karina Rojas la marcó como hecha"), true);
  await p.click("#bn-insc-camas");
  await p.fill("#nota-insc-camas", "Hay 60 colchonetas");
  await p.locator("#tarea-insc-camas button[type=submit]").click();
  await p.waitForFunction(() => /Nota: Hay 60 colchonetas/.test(document.getElementById("tarea-insc-camas").textContent));
  igual("la nota se guarda y se pinta", true, true);
  await p.fill("#buscar", "camaras-no-existe");
  await p.waitForTimeout(300);
  igual("buscar sin coincidencias lo dice", (await p.textContent("#lista")).includes("Ninguna tarea coincide"), true);
  igual("sin errores en la consola", k.errores, []);
  await k.ctx.close();

  console.log("\nLa administración (coordina y arma el equipo)");
  const a = await abrir(browser, ADMIN);
  p = a.page;
  await p.waitForSelector("#lista li");
  igual("ve «Asignar a» en cada tarea, «Agregar una tarea» y el formulario del equipo",
    [await p.locator("#lista select[id^=resp-]").count(), await seVe(p, "#nueva"), await seVe(p, "#form-equipo")], [3, true, true]);
  igual("y «Le corresponde a» en cada tarea", await p.locator("#lista select[id^=ext-]").count(), 3);
  await p.selectOption("#ext-sede-contrato", "tesoreria");
  await p.waitForFunction(() => /Le corresponde a: Tesorería/.test(document.getElementById("tarea-sede-contrato").textContent));
  igual("Tesorería sale en «Fuera del equipo» con la fecha de la tarea", await p.evaluate(() => { const x = document.getElementById("externos").textContent; return x.includes("Tesorería") && x.includes("Contrato con el Estadio") && /27 nov/.test(x); }), true);
  igual("y queda en la actividad", (await p.textContent("#actividad")).includes("anotó que le corresponde a Tesorería"), true);
  await p.selectOption("#ext-insc-camas", "otros");
  await p.waitForSelector("#otro-insc-camas");
  await p.locator("#tarea-insc-camas form button[type=submit]").click();
  igual("«Otros» sin nombre no se guarda", await p.evaluate(() => !/Le corresponde a/.test(document.getElementById("tarea-insc-camas").querySelector(".mo-chips").textContent)), true);
  await p.fill("#otro-insc-camas", "ICODER");
  await p.locator("#tarea-insc-camas form button[type=submit]").click();
  await p.waitForFunction(() => /Le corresponde a: ICODER/.test(document.getElementById("tarea-insc-camas").textContent));
  igual("«Otros» con nombre: ICODER, en la tarea y en «Fuera del equipo»", (await p.textContent("#externos")).includes("ICODER"), true);
  await p.selectOption("#persona", "ext:tesoreria");
  igual("«De quién: Tesorería» deja solo lo de Tesorería", await p.$$eval("#lista li", (l) => l.map((x) => x.id)), ["tarea-sede-contrato"]);
  await p.selectOption("#persona", "");
  await p.selectOption("#resp-sede-contrato", KARINA);
  await p.waitForFunction(() => /Responsable: Karina Rojas/.test(document.getElementById("tarea-sede-contrato").textContent));
  igual("asignar a Karina queda en la actividad", (await p.textContent("#actividad")).includes("se la asignó a Karina Rojas"), true);
  await p.click("#nueva");
  await p.fill("#n-titulo", "Contratar ambulancia a llamado");
  await p.fill("#n-seccion", "Permisos, seguros y temas legales");
  await p.fill("#n-para", "2026-11-30");
  await p.locator("#form-nueva button[type=submit]").click();
  await p.waitForFunction(() => /Contratar ambulancia a llamado/.test(document.getElementById("lista").textContent));
  igual("la tarea nueva aparece en su sección", await p.locator("#lista details").count(), 3);
  await p.fill("#buscar-persona", "mar");
  await p.locator("#encontrados button", { hasText: "Agregar" }).click();
  await p.waitForFunction(() => /Maria Herrera/.test(document.getElementById("equipo").textContent));
  igual("agregar a María la suma al equipo", (await p.textContent("#equipo")).includes("Maria Herrera"), true);
  igual("ve el enlace a la lista de inscritos", await seVe(p, "#inscritos-enlace"), true);
  igual("ve «Compartir solo para mirar», todavía sin enlaces", [await seVe(p, "#compartir"), (await p.textContent("#enlaces")).includes("Todavía no hay ningún enlace")], [true, true]);
  await p.locator("#form-enlace button[type=submit]").click();
  igual("sin decir para quién, no crea nada", await p.evaluate(() => window.__llamadas.includes("metropolitano_org_enlace_crear")), false);
  await p.fill("#enlace-para", "Federación Central de Ajedrez");
  await p.locator("#form-enlace button[type=submit]").click();
  await p.waitForFunction(() => /Federación Central de Ajedrez/.test(document.getElementById("enlaces").textContent));
  igual("el enlace nuevo sale con su dirección de solo mirar",
    await p.evaluate(() => { const i = document.querySelector("#enlaces .mo-url"); return [i.readOnly, /\/metropolitano-avance\.html#k=(ef){32}$/.test(i.value), /Todavía nadie lo ha abierto/.test(document.getElementById("enlaces").textContent)]; }), [true, true, true]);
  await p.locator("#enlaces button", { hasText: "Apagar" }).click();
  await p.getByRole("button", { name: "Apagar el enlace", exact: true }).click();
  await p.waitForFunction(() => /Todavía no hay ningún enlace/.test(document.getElementById("enlaces").textContent));
  igual("apagarlo (con su confirmación) lo saca de la lista", await p.evaluate(() => window.__llamadas.includes("metropolitano_org_enlace_apagar")), true);
  igual("sin errores en la consola", a.errores, []);
  await a.ctx.close();

  console.log("\nEl widget del escritorio (?widget), en una ventanita");
  const w = await abrir(browser, KARINA, "?widget", { width: 380, height: 720 });
  p = w.page;
  await p.waitForSelector("#lista li");
  igual("sin el encabezado del sitio, las migas, la columna del equipo ni el pie (medido)",
    await p.evaluate(() => ["#header", "#migas", "aside", "body > footer", "#persona"].map((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); })), [false, false, false, false, false]);
  igual("solo lo pendiente, lo que vence primero arriba", await p.$$eval("#lista li", (l) => l.map((x) => x.id)), ["tarea-sede-contrato", "tarea-insc-camas", "tarea-sede-visita"]);
  igual("con la fecha, el responsable y a quién de afuera le corresponde, escritos",
    await p.evaluate(() => { const x = document.getElementById("tarea-sede-visita").textContent; return [/Para el/.test(x), /Jean/.test(x), /Administrador FCA/.test(x)]; }), [true, true, true]);
  igual("solo los filtros de lo que falta: Pendientes, Mis tareas y Urgentes",
    await p.$$eval(".filtro", (bs) => bs.filter((b) => b.checkVisibility()).map((b) => b.dataset.filtro)), ["mias", "urgentes", "pendientes"]);
  igual("el título de la ventana y el enlace a la página completa",
    [await p.title(), await p.evaluate(() => { const a = document.querySelector(".mo-widget-abrir"); return !!a && a.checkVisibility() && /metropolitano-organizacion\.html$/.test(a.getAttribute("href")); })], ["Pendientes del Metropolitano", true]);
  igual("no desborda la ventanita", await p.evaluate(() => document.documentElement.scrollWidth <= 380), true);
  await p.click("#c-insc-camas");   // click y no check: al marcarla, sale de la lista
  await p.waitForFunction(() => !document.getElementById("tarea-insc-camas"));
  igual("al marcar una, la base lo anota y sale de la lista", await p.evaluate(() => window.__llamadas.includes("metropolitano_tarea_marcar")), true);
  if (process.env.FOTOS) await p.screenshot({ path: require("path").join(process.env.FOTOS, "metropolitano-widget.png") });
  igual("sin errores en la consola", w.errores, []);
  await w.ctx.close();

  console.log("\nAlguien que no es del equipo");
  const x = await abrir(browser, AJENO);
  await x.page.waitForSelector("#denegado:not(.hidden)");
  igual("ve el aviso y no la lista", [await seVe(x.page, "#app"), await x.page.locator("#lista li").count()], [false, 0]);
  await x.ctx.close();

  await browser.close();
  console.log(fallos ? `\n✗ ${fallos} comprobaciones fallaron.` : "\nLa organización del Metropolitano está como se pidió.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
