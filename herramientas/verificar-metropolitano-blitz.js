/* Agregar el Blitz desde el formulario a quien ya está inscrito
 * (js/metropolitano-sumar-blitz.js en inscripcion-metropolitano.html).
 *
 *   node herramientas/verificar-todo.js metropolitano-blitz
 *
 * Comprueba que quien vuelve a llenar el formulario se reconoce ANTES de pagar,
 * que solo se le cobra el Blitz, que no se manda sin comprobante, lo que recibe
 * la base y lo que pide la migración (dos datos, no uno).
 * Con un doble de la base: nunca llama a la real. */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");
let fallos = 0;
const cierto = (que, ok, detalle) => { console.log((ok ? "  ✓ " : "  ✗ ") + que + (ok || detalle === undefined ? "" : " → " + JSON.stringify(detalle))); if (!ok) fallos++; };

const MIG = path.join(RAIZ, "supabase", "migraciones");
const sql = fs.readFileSync(path.join(MIG, fs.readdirSync(MIG).filter((f) => /blitz_desde_formulario/.test(f)).sort().pop()), "utf8");
cierto("la base pide la fecha de nacimiento además del ID", /m\.nacimiento = p_nacimiento/.test(sql));
cierto("las dos funciones públicas pasan por el freno", (sql.match(/:= interno\.frenar_envio_publico\(/g) || []).length === 2);
cierto("el precio no se escribe otra vez: sale de metropolitano_torneos_cambio", !/12\.78/.test(sql) && (sql.match(/:= interno\.metropolitano_torneos_cambio\(/g) || []).length === 2);

const YA = { ok: true, encontrado: true, codigo: "MET-0123", torneos: ["B"], ya_blitz: false, metodo: "sinpe", usd: 12, crc: 5338 };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

(async () => {
  const nav = await chromium.launch();
  try {
    async function abrir(respuesta, { dia = "2026-12-22", q = "?todo=1", ancho = 420 } = {}) {
      const ctx = await nav.newContext({ viewport: { width: ancho, height: 900 }, serviceWorkers: "block" });
      const p = await ctx.newPage(), a = { ver: [], agregar: [], subidos: [], errores: [] };
      p.on("pageerror", (e) => a.errores.push(e.message));
      await p.addInitScript((d) => { const R = Date, c = new R(d + "T10:00:00-06:00").getTime() - R.now(); window.Date = class extends R { constructor(...x) { if (x.length) super(...x); else super(R.now() + c); } static now() { return R.now() + c; } }; }, dia);
      const json = (r, x) => r.fulfill({ contentType: "application/json", body: JSON.stringify(x) });
      // Lo que no tiene su doble contesta vacío: ningún pedido llega a la base real.
      await p.route(/supabase\.co\//, (r) => json(r, null));
      await p.route("**/storage/v1/object/**", (r) => { a.subidos.push(r.request().url()); json(r, { Key: "x" }); });
      await p.route("**/rest/v1/rpc/metropolitano_blitz_ver", (r) => { const b = JSON.parse(r.request().postData()); a.ver.push(b); json(r, b.p_nacimiento === "1990-07-07" ? respuesta : { ok: true, encontrado: false }); });
      await p.route("**/rest/v1/rpc/metropolitano_blitz_agregar", (r) => { a.agregar.push(JSON.parse(r.request().postData()).p); json(r, { ok: true, codigo: "MET-0123", torneos: ["B", "BLITZ"], usd: respuesta.usd, crc: respuesta.crc, sicop: respuesta.metodo === "sicop" }); });
      await p.goto(BASE + "/inscripcion-metropolitano.html" + q);
      return { p, a, ctx };
    }
    const buscar = async (p, nac = "1990-07-07") => { await p.click("#sb-detalle > summary"); await p.fill("#sb-id", "1-2345-6789"); await p.fill("#sb-nacimiento", nac); await p.click("#sb-buscar-boton"); };

    console.log("1. Desde la caja «¿Ya estás inscrito?»");
    let { p, a, ctx } = await abrir(YA);
    await buscar(p, "1991-01-01");
    await p.waitForFunction(() => /No encontramos/.test(document.getElementById("sb-buscar-msg").textContent));
    cierto("con otra fecha no aparece, y el formulario sigue ahí", await p.isVisible("#formulario"));
    await p.fill("#sb-nacimiento", "1990-07-07"); await p.click("#sb-buscar-boton");
    await p.waitForSelector("#sb-encontrada", { state: "visible" });
    cierto("dice el código y el torneo", /MET-0123, en Metropolitano B\./.test(await p.textContent("#sb-quien")), await p.textContent("#sb-quien"));
    cierto("el formulario se esconde: no paga lo que ya pagó", !(await p.isVisible("#formulario")));
    cierto("cobra solo el Blitz", /\$12\.00 \(₡5\s338\)/.test(await p.textContent("#sb-costo")) && /₡5\s338 por SINPE/.test(await p.textContent("#sb-datos-metodo")), await p.textContent("#sb-pago"));
    cierto("sin PayPal para quien no se inscribió con PayPal", (await p.locator('input[name="sb-metodo"][value="paypal"]').count()) === 0);
    await p.click("#sb-enviar");
    cierto("sin comprobante no se manda", /Falta el comprobante/.test(await p.textContent("#sb-msg")) && a.agregar.length === 0);
    await p.setInputFiles("#sb-comprobante", { name: "pago.png", mimeType: "image/png", buffer: PNG });
    await p.fill("#sb-referencia", "REF-9");
    if (process.env.CAPTURA) await p.screenshot({ path: process.env.CAPTURA + "-caja.png", fullPage: true });
    await p.click("#sb-enviar");
    await p.waitForSelector("#sb-listo", { state: "visible" });
    const e = a.agregar[0];
    cierto("manda los dos datos, el pago y el comprobante", e.id === "1-2345-6789" && e.nacimiento === "1990-07-07" && e.metodo === "sinpe" && e.referencia === "REF-9" && e.fecha === "2026-12-22"
      && e.comprobantes.length === 1 && /^comprobante\/[a-z0-9-]{8,64}\/[A-Za-z0-9._-]{1,70}\.(jpg|png|webp|pdf)$/.test(e.comprobantes[0]) && a.subidos.length === 1, e);
    cierto("y dice con qué queda", /MET-0123 ahora juega Metropolitano B \+ Metropolitano Blitz\./.test(await p.textContent("#sb-listo-texto")));
    cierto("sin errores en la página", a.errores.length === 0, a.errores);
    await ctx.close();

    console.log("2. Volviendo a llenar el formulario");
    ({ p, a, ctx } = await abrir(YA));
    const t = p.locator("#personas > section").first();
    await t.locator('input[type="radio"][name$="-fide"][value="no"]').evaluate((r) => r.click());
    await t.locator('[data-c="documento"]').fill("1-2345-6789"); await t.locator('[data-c="documento"]').dispatchEvent("change");
    cierto("con un solo dato no se consulta nada", a.ver.length === 0);
    await t.locator('[data-c="nacimiento"]').fill("1990-07-07"); await t.locator('[data-c="nacimiento"]').dispatchEvent("change");
    await p.waitForSelector("#sb-encontrada", { state: "visible", timeout: 8000 });
    cierto("se lo reconoce antes de pagar", !(await p.isVisible("#formulario")) && a.ver.length === 1, a.ver);
    await p.click("#sb-volver");
    cierto("«No es mi inscripción» vuelve al formulario con lo escrito", await p.isVisible("#formulario") && (await t.locator('[data-c="documento"]').inputValue()) === "1-2345-6789");
    await t.locator('[data-c="nacimiento"]').dispatchEvent("change"); await p.waitForTimeout(1000);
    cierto("y no insiste", a.ver.length === 1 && await p.isVisible("#formulario"));
    cierto("sin errores en la página (formulario)", a.errores.length === 0, a.errores);
    await ctx.close();

    console.log("3. Los otros casos");
    ({ p, a, ctx } = await abrir(Object.assign({}, YA, { torneos: ["B", "BLITZ"], ya_blitz: true, usd: 0, crc: 0 })));
    await buscar(p); await p.waitForSelector("#sb-encontrada", { state: "visible" });
    cierto("a quien ya juega el Blitz no se le cobra nada", await p.isVisible("#sb-ya") && !(await p.isVisible("#sb-agregar")));
    await ctx.close();
    ({ p, a, ctx } = await abrir(Object.assign({}, YA, { metodo: "paypal", usd: 12.78, crc: 5685 })));
    await buscar(p); await p.waitForSelector("#sb-encontrada", { state: "visible" });
    cierto("con PayPal, su precio y solo PayPal", /\$12\.78 por PayPal/.test(await p.textContent("#sb-datos-metodo")) && (await p.locator('input[name="sb-metodo"]').count()) === 1);
    await ctx.close();
    for (const [que, d] of [["sin costo", { metodo: null, usd: 0, crc: 0 }], ["por SICOP", { metodo: "sicop" }]]) {
      ({ p, a, ctx } = await abrir(Object.assign({}, YA, d)));
      await buscar(p); await p.waitForSelector("#sb-encontrada", { state: "visible" });
      const pide = await p.isVisible("#sb-pago");
      await p.click("#sb-enviar"); await p.waitForSelector("#sb-listo", { state: "visible" });
      cierto(que + ", no pide comprobante", !pide && a.agregar.length === 1 && a.agregar[0].comprobantes.length === 0);
      await ctx.close();
    }
    ({ p, a, ctx } = await abrir(YA, { dia: "2026-12-27" }));
    cierto("cerrado el Blitz (27/12), la caja no sale", !(await p.isVisible("#sumar-blitz")) && await p.isVisible("#cerrado"));
    await ctx.close();
    for (const l of ["en", "fr"]) {
      ({ p, a, ctx } = await abrir(YA, { q: "?lang=" + l, ancho: 1200 }));
      await p.waitForFunction((x) => document.documentElement.lang === x, l);
      await buscar(p); await p.waitForSelector("#sb-encontrada", { state: "visible" }); await p.waitForTimeout(200);
      const txt = await p.evaluate(() => document.getElementById("sumar-blitz").innerText);
      cierto("todo traducido (" + l + ")", !/inscrit[oa]\b|Agregar|pagaste|Fecha|comprobante|volver|cuesta|Elegir|colones \(₡|Cuenta/i.test(txt) && /MET-0123/.test(txt), txt);
      if (process.env.CAPTURA) await p.screenshot({ path: process.env.CAPTURA + "-" + l + ".png" });
      await ctx.close();
    }
  } finally { await nav.close(); }
  console.log(fallos ? `\n${fallos} comprobación(es) fallaron.` : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
