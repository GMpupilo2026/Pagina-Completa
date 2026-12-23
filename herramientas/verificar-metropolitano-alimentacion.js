#!/usr/bin/env node
/* El pedido de alimentación del Metropolitano 2026
   (metropolitano-alimentacion.html), en un navegador, con un doble de Supabase.

   · las claves que manda la página son las de la fila del formulario en la
     base (herramientas/metropolitano-alimentacion-campos.json): una que no
     esté ahí, la base la descarta sin avisar;
   · el menú es el de la soda: dos casados por día, cena del 26 al 29 (el 30
     no hay), desayuno tico con exactamente 2 acompañamientos o sándwich;
   · cada comida enseña su precio, y el subtotal, el total y el recibo salen de
     lo elegido (₡1 800 el desayuno, ₡2 800 el almuerzo y la cena);
   · una familia: se agrega a otra persona, se copia el pedido de la de arriba
     (no su nombre ni sus alergias) y cada una va en su renglón;
   · no se manda sin nombre, sin decir de las alergias, con un desayuno a
     medias, sin ninguna comida ni sin la casilla de privacidad;
   · el pedido más grande posible (15 personas, todo marcado) cabe en los topes
     de `responder_formulario` (30 renglones de 300 letras, 20 KB);
   · el recibo dice cómo se paga (SINPE Móvil), lleva la marca de agua y, al imprimir, solo se ve el recibo;
   · el domingo 20 de diciembre todavía se puede pedir y desde el 21, en hora
     de Costa Rica, no.
   Ver «El pedido de alimentación del Metropolitano» en
   docs/decisiones/cuentas-y-formularios.md.

   Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
         node herramientas/verificar-metropolitano-alimentacion.js            */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const BASE = process.env.BASE_URL || "http://localhost:8777";

let fallos = 0;
function ok(cond, msg, detalle) {
  if (cond) console.log("  ✓ " + msg);
  else { fallos += 1; console.log("  ✗ " + msg + (detalle !== undefined ? "  →  " + JSON.stringify(detalle) : "")); }
}

const DEF = JSON.parse(fs.readFileSync(path.join(__dirname, "metropolitano-alimentacion-campos.json"), "utf8"));

const DOBLE = `window.__rpc = [];
window.sb = {
  rpc: (n, a) => { window.__rpc.push({ n: n, a: a }); return Promise.resolve({ data: { ok: true }, error: null }); },
  auth: { getSession: () => Promise.resolve({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
};`;

// `ahora`: la hora que cree el navegador (para probar la fecha límite).
const ADMIN = (si) => `window.sb.auth.getSession = () => Promise.resolve({ data: { session: { user: { id: "x" } } } });
{ const rpc = window.sb.rpc; window.sb.rpc = (n, a) => n === "soy_admin" ? Promise.resolve({ data: ${si}, error: null }) : rpc(n, a); }`;
async function abrir(navegador, ahora, admin) {
  const ctx = await navegador.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.clock.install({ time: new Date(ahora || "2026-12-05T10:00:00-06:00") });
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/vendor/supabase.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: DOBLE + (admin == null ? "" : "\n" + ADMIN(admin)) }));
  await page.goto(BASE + "/metropolitano-alimentacion.html", { waitUntil: "networkidle" });
  return { ctx, page, errores };
}

const visible = (page, sel) => page.evaluate((s) => document.querySelector(s).checkVisibility(), sel);
const texto = (page, sel) => page.evaluate((s) => document.querySelector(s).textContent.replace(/ /g, " ").trim(), sel);
const enviar = async (page) => { await page.click("#enviar"); await page.waitForTimeout(150); };
const mandados = (page) => page.evaluate(() => window.__rpc.length);

(async () => {
  const navegador = await chromium.launch();
  try {
    console.log("\nLas claves y el menú");
    let { ctx, page, errores } = await abrir(navegador);
    const M = await page.evaluate(() => { const m = window.MetropolitanoPedidoComida; return { SLUG: m.SLUG, CAMPOS: m.CAMPOS, CIERRE: m.CIERRE, MAX: m.MAX_PERSONAS, PRECIO: m.PRECIO, DIAS: m.DIAS, MENU: m.MENU }; });
    ok(M.SLUG === DEF.slug, "el slug es el de la fila", M.SLUG);
    ok(JSON.stringify(M.CAMPOS) === JSON.stringify(DEF.campos.map((c) => c.id)), "CAMPOS son los id de la fila, en orden", M.CAMPOS);
    ok(M.PRECIO.desayuno === 1800 && M.PRECIO.almuerzo === 2800 && M.PRECIO.cena === 2800, "los precios: 1800, 2800 y 2800", M.PRECIO);
    ok(M.DIAS.length === 5 && M.DIAS.every((d) => d.casados.length === 2) && M.DIAS[0].casados[0] === "Casado con tortas de carne" && M.DIAS[4].casados[1] === "Casado con pollo en salsa de hongos", "cinco días con dos casados cada uno");
    ok(M.DIAS.filter((d) => d.cena).map((d) => d.id).join() === "2026-12-26,2026-12-27,2026-12-28,2026-12-29", "hay cena del 26 al 29 y el 30 no");
    ok(M.MENU.acompanamientos.join() === "Huevo,Salchichón,Salchicha,Natilla,Queso" && M.MENU.desayunos.map((d) => d.nombre).join() === "Desayuno tico,Sándwich de jamón y queso", "los desayunos: tico (cinco acompañamientos) y sándwich de jamón y queso");
    const p1 = page.locator("[data-persona]").nth(0);
    ok(await p1.locator("select[data-comida='almuerzo']").count() === 5 && await p1.locator("select[data-comida='cena']").count() === 4, "la tarjeta: 5 almuerzos y 4 cenas");
    const opcionesCena = await p1.locator("select[data-k='cena-2026-12-26'] option").allTextContents();
    ok(opcionesCena.join("|") === "No quiero cena|Plato del día: casado con tortas de carne|Plato del día: casado con fajitas de pollo|Hamburguesa con papas|Nachos de pollo", "la cena del 26: el plato del día (los dos casados), hamburguesa o nachos", opcionesCena);
    const precios = await p1.locator(".ma-precio").allTextContents();
    ok(precios.map((t) => t.replace(/ /g, " ")).join("|") === "₡1 800 cada uno|₡2 800 cada uno|₡2 800 cada uno", "cada comida enseña su precio", precios);
    ok(await visible(page, "#aviso-limite") && /hasta el domingo 20 de diciembre/.test(await texto(page, "#aviso-limite")), "se avisa la fecha límite");

    console.log("\nLo que no se deja mandar");
    await enviar(page);
    ok(/nombre de quien hace el pedido/.test(await texto(page, "#msg")), "sin el nombre de quien pide");
    await page.fill("#responsable", "  María   Rojas ");
    await page.fill("#telefono", "8888 1234");
    await enviar(page);
    ok(/nombre completo de cada persona/.test(await texto(page, "#msg")), "sin el nombre de quien come");
    await p1.locator("[data-nombre]").fill("Sofía Mora");
    await enviar(page);
    ok(/alergia/.test(await texto(page, "#msg")), "sin decir de las alergias");
    await p1.getByText("Sí", { exact: true }).click();
    ok(await visible(page, "[data-caja-alergia]"), "con «Sí» se pregunta a qué");
    await enviar(page);
    ok(/a qué es alérgico/.test(await texto(page, "#msg")), "con alergia, sin decir a qué");
    await p1.locator("[data-alergia-cual]").fill("Maní");
    await enviar(page);
    ok(/no tiene ninguna comida/.test(await texto(page, "#msg")), "sin ninguna comida");
    ok(!(await visible(page, "[data-caja-desayuno]")), "sin días de desayuno no se pregunta qué desayuno");
    await p1.getByRole("button", { name: "Marcar los 5 días" }).click();
    ok(await visible(page, "[data-caja-desayuno]") && /Subtotal: ₡9 000/.test(await texto(page, "[data-subtotal]")), "cinco desayunos: ₡9 000");
    await enviar(page);
    ok(/qué desayuno/.test(await texto(page, "#msg")), "con días, sin elegir el desayuno");
    await p1.getByText("Desayuno tico").click();
    ok(await visible(page, "[data-caja-acomp]"), "el tico pide los acompañamientos");
    await p1.getByText("Huevo", { exact: true }).click();
    await p1.getByText("Refresco", { exact: true }).click();
    await enviar(page);
    ok(/elige los 2/.test(await texto(page, "#msg")), "el tico con un solo acompañamiento");
    await p1.getByText("Queso", { exact: true }).click();
    ok(await p1.locator("input[data-k='des-acomp-Natilla']").isDisabled() && !(await p1.locator("input[data-k='des-acomp-Huevo']").isDisabled()), "con dos elegidos no se puede marcar un tercero");
    await p1.locator("select[data-k='almuerzo-2026-12-26']").selectOption("Casado con fajitas de pollo");
    await p1.locator("select[data-k='cena-2026-12-27']").selectOption("Nachos de pollo");
    await enviar(page);
    ok(/aceptar el uso de los datos/.test(await texto(page, "#msg")) && await mandados(page) === 0, "sin la casilla de privacidad no se manda nada");

    console.log("\nUna familia");
    await page.click("#agregar");
    const p2 = page.locator("[data-persona]").nth(1);
    await p2.locator("[data-nombre]").fill("Sofía Mora");
    await p2.getByText("No", { exact: true }).click();
    await p2.locator("[data-copiar]").click();
    ok(await p2.locator("select[data-k='cena-2026-12-27']").inputValue() === "Nachos de pollo" && await p2.locator("input[data-k='des-acomp-Queso']").isChecked(), "«Copiar el pedido» trae las comidas de la persona de arriba");
    ok(await p2.locator("[data-alergia-cual]").inputValue() === "" && await p2.locator("[data-nombre]").inputValue() === "Sofía Mora", "y no copia el nombre ni las alergias");
    await page.check("#acepto-datos");
    await enviar(page);
    ok(/dos veces/.test(await texto(page, "#msg")) && await mandados(page) === 0, "la misma persona dos veces no pasa");
    await p2.locator("[data-nombre]").fill("Daniel Mora");
    await p2.getByText("Sándwich de jamón y queso").click();
    ok(!(await visible(page, "[data-persona]:nth-of-type(2) [data-caja-acomp]")), "el sándwich no pide acompañamientos");
    await p2.getByText("Café", { exact: true }).click();
    await p2.locator("input[data-k='des-dia-2026-12-30']").uncheck();
    ok(await texto(page, "#total-monto") === "₡27 400", "el total: 9 desayunos, 2 almuerzos y 2 cenas son ₡27 400", await texto(page, "#total-monto"));
    await enviar(page);
    const rpc = await page.evaluate(() => window.__rpc);
    const r = rpc[0] && rpc[0].a.p_respuestas;
    ok(rpc.length === 1 && rpc[0].n === "responder_formulario" && rpc[0].a.p_slug === DEF.slug && !!rpc[0].a.p_version_privacidad, "se manda una vez, al formulario, con la versión de la privacidad");
    ok(r && Object.keys(r).every((k) => M.CAMPOS.includes(k)), "solo claves de la fila", r && Object.keys(r));
    ok(r && DEF.campos.filter((c) => c.requerido).every((c) => r[c.id] !== undefined && r[c.id] !== ""), "con todo lo obligatorio");
    ok(r && r.responsable === "María Rojas" && r.personas === 2 && r.desayunos === 9 && r.almuerzos === 2 && r.cenas === 2 && r.total_crc === 27400, "las cuentas del pedido", r);
    ok(r && r.alergias.length === 1 && r.alergias[0] === "Sofía Mora — Maní", "las alergias, de quien las tiene", r && r.alergias);
    ok(r && r.desayunos_detalle[0] === "Sofía Mora — sáb 26 · dom 27 · lun 28 · mar 29 · mié 30: Desayuno tico con huevo y queso, y refresco"
      && r.desayunos_detalle[1] === "Daniel Mora — sáb 26 · dom 27 · lun 28 · mar 29: Sándwich de jamón y queso, y café", "los desayunos, un renglón por persona", r && r.desayunos_detalle);
    ok(r && r.almuerzos_detalle[0] === "Sofía Mora — sáb 26: Casado con fajitas de pollo" && r.cenas_detalle[1] === "Daniel Mora — dom 27: Nachos de pollo", "los almuerzos y las cenas, con su día");

    console.log("\nEl recibo");
    ok(await visible(page, "#recibo") && !(await visible(page, "#formulario")), "al enviar se ve el recibo y ya no el formulario");
    ok(await texto(page, "#recibo-total") === "₡27 400" && /Recibo del pedido de alimentación/.test(await texto(page, "#recibo")), "el recibo dice el total a cancelar");
    const recibo = await texto(page, "#recibo-personas");
    ok(/Sofía Mora/.test(recibo) && /Alergias o restricciones: Maní/.test(recibo) && /Daniel Mora/.test(recibo) && /Subtotal₡14 600/.test(recibo) && /Subtotal₡12 800/.test(recibo), "cada persona con sus alergias y su subtotal", recibo.slice(0, 200));
    ok(/SINPE Móvil al 8455 4870, a nombre de Itzel Karina Rojas\./.test(await texto(page, "#recibo-pago")) && await visible(page, "#recibo-pago"), "y cómo se paga: SINPE Móvil al 8455 4870, a nombre de Itzel Karina Rojas");
    ok(/5 de diciembre de 2026/.test(await texto(page, "#recibo-fecha")), "con la fecha del pedido, en hora de Costa Rica", await texto(page, "#recibo-fecha"));
    ok(await page.evaluate(() => { const i = document.querySelector("#recibo img.ma-marca"); return i.complete && i.naturalWidth > 0 && /marca-agua-ajedrez-integral\.png$/.test(i.src); }), "lleva la marca de agua de Ajedrez Integral");
    await page.emulateMedia({ media: "print" });
    ok(await visible(page, "#recibo") && !(await visible(page, "#header")) && !(await visible(page, "#imprimir")) && !(await visible(page, "footer")), "al imprimir sale solo el recibo");
    ok(errores.length === 0, "sin errores de la página", errores);
    await ctx.close();

    console.log("\nEl pedido más grande cabe en la base");
    ({ ctx, page, errores } = await abrir(navegador));
    const grande = await page.evaluate(() => {
      const m = window.MetropolitanoPedidoComida;
      document.getElementById("responsable").value = "R".repeat(120);
      document.getElementById("telefono").value = "8".repeat(20);
      for (let i = 1; i < m.MAX_PERSONAS; i++) document.getElementById("agregar").click();
      document.querySelectorAll("[data-persona]").forEach((t, i) => {
        const p = t.dataset.persona;
        t.querySelector("[data-nombre]").value = String(i).padStart(2, "0") + "N".repeat(58);
        t.querySelector('input[name="' + p + '-alergia"][value="Sí"]').checked = true;
        t.querySelector("[data-alergia-cual]").value = "A".repeat(200);
        t.querySelectorAll('input[name="' + p + '-des-dia"]').forEach((c) => { c.checked = true; });
        t.querySelector("input[data-k='des-tipo-tico']").checked = true;
        t.querySelector("input[data-k='des-acomp-Salchichón']").checked = true;
        t.querySelector("input[data-k='des-acomp-Salchicha']").checked = true;
        t.querySelector("input[data-k='des-bebida-Refresco']").checked = true;
        // La opción más larga de cada día.
        t.querySelectorAll("select[data-comida]").forEach((s) => { s.value = [...s.options].map((o) => o.value).sort((a, b) => b.length - a.length)[0]; });
      });
      document.getElementById("acepto-datos").checked = true;
      const r = m.respuestas(m.armar());
      const listas = ["alergias", "desayunos_detalle", "almuerzos_detalle", "cenas_detalle"].map((k) => r[k]);
      return { personas: r.personas, total: r.total_crc, renglones: Math.max(...listas.map((l) => l.length)), largo: Math.max(...listas.flat().map((t) => t.length)), bytes: JSON.stringify(r).length,
        agregar: document.getElementById("agregar").checkVisibility(), tope: document.getElementById("agregar-tope").checkVisibility() };
    });
    ok(grande.personas === 15 && grande.total === 15 * (5 * 1800 + 5 * 2800 + 4 * 2800), "15 personas con todo: " + grande.total + " colones", grande);
    ok(grande.renglones <= 30 && grande.largo <= 300 && grande.bytes <= 20000, "cabe: " + grande.renglones + " renglones, el más largo de " + grande.largo + " letras, " + grande.bytes + " en total", grande);
    ok(!grande.agregar && grande.tope, "con 15 ya no se ofrece agregar, y se dice por qué");
    await ctx.close();

    console.log("\nLa fecha límite, en hora de Costa Rica");
    // Las 11:30 p. m. del 20 en Costa Rica: en UTC ya es el 21.
    ({ ctx, page } = await abrir(navegador, "2026-12-20T23:30:00-06:00"));
    ok(await visible(page, "#formulario") && !(await visible(page, "#cerrado")), "el domingo 20 a las 11:30 p. m. todavía se puede pedir");
    await page.clock.runFor(31 * 60 * 1000);
    ok(!(await visible(page, "#formulario")) && await visible(page, "#cerrado"), "y se cierra a la medianoche, con la página abierta");
    await ctx.close();
    ({ ctx, page } = await abrir(navegador, "2026-12-21T00:01:00-06:00"));
    ok(!(await visible(page, "#formulario")) && await visible(page, "#cerrado") && !(await visible(page, "#aviso-limite")), "el 21 ya no hay formulario: «Los pedidos ya cerraron»");
    await ctx.close();
    ({ ctx, page } = await abrir(navegador, "2026-12-23T10:00:00-06:00", false));
    await page.waitForTimeout(200);
    ok(!(await visible(page, "#formulario")) && !(await visible(page, "#aviso-admin")), "con sesión pero sin administrar, cerrado igual");
    await ctx.close();
    ({ ctx, page } = await abrir(navegador, "2026-12-23T10:00:00-06:00", true));
    await page.waitForFunction(() => document.getElementById("formulario").checkVisibility()).catch(() => {});
    await page.clock.runFor(61000);
    ok(await visible(page, "#formulario") && !(await visible(page, "#cerrado")) && await visible(page, "#aviso-admin"), "administración sí puede pedir, con el aviso de que ya cerró");
    if (process.env.FOTOS) await page.screenshot({ path: require("path").join(process.env.FOTOS, "alimentacion-admin.png") });
    await ctx.close();
  } finally {
    await navegador.close();
  }
  console.log(fallos ? "\n" + fallos + " comprobación(es) fallaron." : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
