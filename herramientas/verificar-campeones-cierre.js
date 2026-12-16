#!/usr/bin/env node
/* La confirmación del torneo de cierre de Campeones Colegiales 2026
   (campeones-cierre.html), en un navegador, con un doble de Supabase.

   · las claves que manda la página son las de la fila del formulario en la
     base (herramientas/campeones-cierre-campos.json): una que no esté ahí, la
     base la descarta sin avisar;
   · la lista trae a los 100 estudiantes en orden alfabético, el buscador
     encuentra sin tildes y elegir a alguien llena su DR y su colegio;
   · cada camino pide lo suyo y manda solo lo suyo: «Sí» (hospedaje con un
     adulto, placa si hay parqueo, las bases), «Tal vez» (qué necesita) y
     «No» (la razón);
   · al terminar: «Sí» lleva al grupo de WhatsApp y «Tal vez» al WhatsApp de
     María con el mensaje escrito;
   · sin la casilla de privacidad no se manda nada.
   Ver «La confirmación del torneo de cierre de Campeones Colegiales» en
   docs/decisiones/cuentas-y-formularios.md.

   Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
         node herramientas/verificar-campeones-cierre.js            */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

let fallos = 0;
function ok(cond, msg, detalle) {
  if (cond) console.log("  ✓ " + msg);
  else { fallos += 1; console.log("  ✗ " + msg + (detalle !== undefined ? "  →  " + JSON.stringify(detalle) : "")); }
}

const DEF = JSON.parse(fs.readFileSync(path.join(__dirname, "campeones-cierre-campos.json"), "utf8"));

const DOBLE = `window.__rpc = [];
window.sb = {
  rpc: (n, a) => { window.__rpc.push({ n: n, a: a }); return Promise.resolve({ data: { ok: true }, error: null }); },
  auth: { getSession: () => Promise.resolve({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
};`;

async function abrir(ctx) {
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/vendor/supabase.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: DOBLE }));
  await page.goto(BASE + "/campeones-cierre.html", { waitUntil: "networkidle" });
  return { page, errores };
}

const visible = (page, id) => page.evaluate((i) => document.getElementById(i).checkVisibility(), id);

// Elige a alguien de la lista y llena lo común.
async function datosComunes(page, buscar) {
  await page.fill("#buscar", buscar);
  const primero = await page.$eval("#estudiante", (s) => s.options[0].value);
  await page.selectOption("#estudiante", primero);
  await page.check('input[name="estado"][value="Sigo en las clases"]');
  await page.fill("#encargado", "Persona Encargada");
  await page.fill("#telefono", "8888 1234");
}

async function enviar(page) {
  await page.click("#enviar");
  await page.waitForTimeout(150);
  return page.evaluate(() => ({ rpc: window.__rpc.slice(), msg: document.getElementById("msg").textContent }));
}

(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  const ctx = await browser.newContext({ serviceWorkers: "block" });

  console.log("=== La lista y las claves ===");
  {
    const { page, errores } = await abrir(ctx);
    const info = await page.evaluate(() => ({
      campos: window.CampeonesCierre.CAMPOS, slug: window.CampeonesCierre.SLUG,
      nombres: window.CampeonesCierreLista.ESTUDIANTES.map((e) => e.nombre),
      opciones: document.getElementById("estudiante").options.length,
    }));
    ok(JSON.stringify(info.campos) === JSON.stringify(DEF.ids), "CAMPOS de la página = los id del formulario en la base", { pagina: info.campos, base: DEF.ids });
    ok(info.slug === DEF.slug, "manda al formulario " + DEF.slug);
    ok(info.nombres.length === 100, "la lista trae a los 100 estudiantes", info.nombres.length);
    const ordenada = info.nombres.slice().sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));
    ok(JSON.stringify(ordenada) === JSON.stringify(info.nombres), "en orden alfabético");
    ok(info.opciones === 101, "y al final «No estoy en la lista»", info.opciones);
    // Sin tildes: «angel» encuentra a Ángel.
    await page.fill("#buscar", "angel cascante");
    const hallados = await page.$$eval("#estudiante option", (os) => os.map((o) => o.textContent));
    ok(hallados[0] === "Ángel Cascante Araya" && hallados.length === 2, "el buscador encuentra sin tildes", hallados);
    ok(!(await visible(page, "caja-asistencia")), "la pregunta de asistencia espera a que se elija a alguien");
    await page.selectOption("#estudiante", { label: "Ángel Cascante Araya" });
    ok((await page.inputValue("#dr")) === "Turrialba" && (await page.inputValue("#colegio")) === "Liceo Santa Teresita",
      "elegirse llena la DR y el colegio");
    ok(await visible(page, "caja-asistencia"), "y abre la pregunta de asistencia");
    await page.check('input[name="estado"][value="Me di de baja"]');
    ok(await visible(page, "nota-baja"), "a quien se dio de baja se le dice que igual puede venir");
    await page.selectOption("#estudiante", "__otro__");
    ok(await visible(page, "caja-manual") && (await page.inputValue("#dr")) === "", "«No estoy en la lista» pide el nombre y deja la DR por elegir");
    await page.selectOption("#dr", "__otro__");
    ok(await visible(page, "caja-dr-otra"), "y la DR se puede escribir si no está");
    ok(errores.length === 0, "sin errores en la página", errores);
    await page.close();
  }

  console.log("\n=== El filtro por Dirección Regional ===");
  {
    const { page, errores } = await abrir(ctx);
    const drs = await page.$$eval("#filtro-dr option", (os) => os.map((o) => o.value));
    const conAlguien = await page.evaluate(() => [...new Set(window.CampeonesCierreLista.ESTUDIANTES.map((e) => e.dr))]);
    ok(drs[0] === "" && drs.slice(1).length === conAlguien.length && conAlguien.every((d) => drs.includes(d)),
      "trae las DR que tienen a alguien, con «todas» primero", drs);
    await page.selectOption("#filtro-dr", "Turrialba");
    const esperados = await page.evaluate(() => window.CampeonesCierreLista.ESTUDIANTES.filter((e) => e.dr === "Turrialba").map((e) => e.nombre));
    const enLista = await page.$$eval("#estudiante option", (os) => os.filter((o) => o.value !== "__otro__").map((o) => o.textContent));
    ok(esperados.length > 0 && JSON.stringify(enLista) === JSON.stringify(esperados), "elegir una DR deja solo a sus estudiantes", enLista);
    ok(/en Turrialba/.test(await page.textContent("#estudiante-cuantos")), "y el contador dice en qué DR");
    ok(await page.$eval("#estudiante option[value='__otro__']", (o) => !!o), "«No estoy en la lista» sigue al final");
    await page.fill("#buscar", "angel");
    const combinada = await page.$$eval("#estudiante option", (os) => os.filter((o) => o.value !== "__otro__").map((o) => o.textContent));
    ok(JSON.stringify(combinada) === JSON.stringify(["Ángel Cascante Araya"]), "se combina con el buscador", combinada);
    await page.fill("#buscar", "");
    await page.selectOption("#estudiante", { label: "Ángel Cascante Araya" });
    ok(await visible(page, "caja-datos"), "elegir a alguien de esa DR abre sus datos");
    await page.selectOption("#filtro-dr", "Coto");
    ok(!(await visible(page, "caja-datos")) && (await page.inputValue("#estudiante")) === "",
      "cambiar la DR a una que no es la suya quita la selección y esconde sus datos");
    await page.selectOption("#filtro-dr", "");
    const todos = await page.$$eval("#estudiante option", (os) => os.length);
    ok(todos === 101, "«Todas» vuelve a traer la lista completa", todos);
    ok(errores.length === 0, "sin errores en la página", errores);
    await page.close();
  }

  console.log("\n=== «Sí» ===");
  {
    const { page } = await abrir(ctx);
    await datosComunes(page, "alana");
    await page.check('input[name="asistencia"][value="Sí"]');
    ok(await visible(page, "caja-si") && !(await visible(page, "caja-talvez")) && !(await visible(page, "caja-no")), "muestra solo lo de «Sí»");
    await page.check('input[name="hospedaje"][value="Sí"]');
    ok(await visible(page, "caja-hospedaje"), "hospedaje abre los datos del adulto");
    ok(await visible(page, "aviso-ropa-cama"), "y avisa que traigan sábanas, cobijas y almohada");
    await page.check('input[name="parqueo"][value="Sí"]');
    ok(await visible(page, "caja-placa"), "parqueo abre la placa");
    await page.check("#acepto-datos");
    let r = await enviar(page);
    ok(r.rpc.length === 0 && /persona mayor de edad/.test(r.msg), "sin el adulto no se manda", r.msg);
    await page.fill("#adulto-nombre", "Adulta Responsable");
    await page.fill("#adulto-parentesco", "Madre");
    await page.fill("#adulto-telefono", "8777 1234");
    r = await enviar(page);
    ok(r.rpc.length === 0 && /placa/.test(r.msg), "sin la placa no se manda", r.msg);
    await page.fill("#placa", "bcd 123");
    r = await enviar(page);
    ok(r.rpc.length === 0 && /bases/.test(r.msg), "sin aceptar las bases no se manda", r.msg);
    await page.check("#acepto-bases");
    await page.uncheck("#acepto-datos");
    r = await enviar(page);
    ok(r.rpc.length === 0 && /privacidad/i.test(r.msg), "sin la casilla de privacidad no se manda", r.msg);
    await page.check("#acepto-datos");
    r = await enviar(page);
    const env = r.rpc[0] || { a: {} };
    const resp = env.a.p_respuestas || {};
    ok(env.n === "responder_formulario" && env.a.p_slug === DEF.slug && !!env.a.p_version_privacidad, "manda a responder_formulario con la versión de privacidad");
    ok(Object.keys(resp).every((k) => DEF.ids.includes(k)), "solo claves del formulario", Object.keys(resp));
    ok(DEF.requeridos.every((k) => resp[k] !== undefined && resp[k] !== ""), "con todos los obligatorios");
    ok(resp.estudiante === "Alana Castro Campos" && resp.dr === "San José Norte" && resp.en_lista === "Sí", "el estudiante de la lista, con su DR", resp);
    ok(resp.placa === "BCD123" && resp.personas_hospedaje === 2 && resp.acepta_bases === true, "la placa en mayúscula y sin espacios, las personas como número", resp);
    ok(resp.necesita === undefined && resp.razon_no === undefined, "y nada de los otros caminos");
    ok(await visible(page, "listo"), "dice que quedó confirmado");
    ok((await page.getAttribute("#listo-boton", "href")) === "https://chat.whatsapp.com/FGSfxMCsM239iN5oBR3Grs", "y da el enlace al grupo de WhatsApp");
    await page.close();
  }

  console.log("\n=== «Tal vez» ===");
  {
    const { page } = await abrir(ctx);
    await datosComunes(page, "yasir");
    await page.check('input[name="asistencia"][value="Tal vez"]');
    await page.check("#acepto-datos");
    let r = await enviar(page);
    ok(r.rpc.length === 0 && /necesitarías/.test(r.msg), "sin decir qué necesita no se manda", r.msg);
    await page.check('input[name="necesita"][value="Ayuda con el costo del pasaje"]');
    r = await enviar(page);
    const resp = (r.rpc[0] || { a: {} }).a.p_respuestas || {};
    ok(JSON.stringify(resp.necesita) === JSON.stringify(["Ayuda con el costo del pasaje"]) && resp.hospedaje === undefined, "manda lo que necesita, y nada de «Sí»", resp);
    const href = await page.getAttribute("#listo-boton", "href");
    ok(href.startsWith("https://wa.me/50686521516?text=") && decodeURIComponent(href).includes("Yasir Arias Pérez") && decodeURIComponent(href).includes("costo del pasaje"),
      "lleva al WhatsApp de María con el nombre y lo que necesita", href);
    await page.close();
  }

  console.log("\n=== «No» ===");
  {
    const { page } = await abrir(ctx);
    await datosComunes(page, "jorge");
    await page.check('input[name="asistencia"][value="No"]');
    await page.check("#acepto-datos");
    let r = await enviar(page);
    ok(r.rpc.length === 0 && /por qué/.test(r.msg), "sin la razón no se manda", r.msg);
    await page.check('input[name="razon_no"][value="No tengo cómo llegar (transporte)"]');
    ok(await visible(page, "nota-no-ayuda"), "a una razón con arreglo se le ofrece hablar con María");
    await page.check('input[name="razon_no"][value="Otra razón"]');
    ok(!(await visible(page, "nota-no-ayuda")), "a «Otra razón» no");
    r = await enviar(page);
    ok(r.rpc.length === 0 && /razón/.test(r.msg), "«Otra razón» pide contarla", r.msg);
    await page.fill("#detalle-no", "Tengo un examen.");
    r = await enviar(page);
    const resp = (r.rpc[0] || { a: {} }).a.p_respuestas || {};
    ok(resp.razon_no === "Otra razón" && resp.detalle_no === "Tengo un examen." && resp.asistencia === "No", "manda la razón y el detalle", resp);
    await page.close();
  }

  await browser.close();
  console.log(fallos ? `\n${fallos} fallo(s).` : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
