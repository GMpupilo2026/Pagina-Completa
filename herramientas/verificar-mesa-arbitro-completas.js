/* La tablet del árbitro (centroamericano-arbitro.html, js/centroamericano-arbitro.js): quién puso el resultado de cada
   mesa y la mesa completa que se oculta sola. Con el doble de la Edge Function `centroamericano-mesa`
   (herramientas/lib/doble-centroamericano-arbitro.js), que manda `por` en cada mesa como `porDe` de
   supabase/functions/centroamericano-mesa/index.ts.

   Lo que comprueba:
   - debajo del resultado dice quién lo puso: el principal (sin línea en el registro), otro árbitro por su nombre, o «tú»
     después de guardarlo; una mesa sin resultado no dice nada;
   - una mesa con resultado y foto de las planillas sigue a la vista 15 s (para ver el «Guardado» y corregir) y después se
     oculta sola, y debajo de la lista se dice cuál se ocultó;
   - «Mostrarlas» las trae de vuelta (aria-expanded) y vuelve a ocultarlas; «Ir a la mesa» trae la pedida;
   - la que ya estaba completa al abrir se oculta de una; con resultado y sin foto, no se oculta;
   - nada se ve medio: se mide con checkVisibility(), no con la clase.

   Ver «Quién puso el resultado, en la tablet» y «La mesa completa se oculta sola» en docs/decisiones/juegos-y-torneos.md.

       node herramientas/verificar-todo.js mesa-arbitro-completas      */
"use strict";
const { chromium } = require("./lib/playwright-con-sesion");
const { TOKEN, dobleArbitro } = require("./lib/doble-centroamericano-arbitro");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallos = 0;
function igual(nombre, hallado, esperado) {
    const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
    if (a === b) console.log("  ✓ " + nombre);
    else { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
}

// La foto de las planillas de la mesa 3, como la guarda la función (lado «blancas» es la hoja 1).
const FOTO_MESA_3 = { mesa: 3, lado: "blancas", subida: "2026-11-02T15:40:00Z", drive_ok: true };

async function abrir(browser, { fotoDesdeElPrincipio = false } = {}) {
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 800 } });
    let doble = dobleArbitro();
    if (fotoDesdeElPrincipio) {
        const antes = doble;
        doble = doble.replace("window.__planillas = [];", "window.__planillas = [" + JSON.stringify(FOTO_MESA_3) + "];");
        if (doble === antes) throw new Error("El doble cambió: no encuentro dónde poner la foto de la mesa 3.");
    }
    await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: doble }));
    await ctx.route("**/js/vendor/supabase.js", (r) => r.fulfill({ contentType: "application/javascript", body: "" }));
    await ctx.route(/supabase\.co|sentry|googletagmanager/, (r) => r.abort());
    const p = await ctx.newPage();
    const errores = [];
    p.on("pageerror", (x) => errores.push(x.message));
    await p.goto(BASE + "/centroamericano-arbitro.html#" + TOKEN, { waitUntil: "load" });
    await p.waitForSelector("#app:not([hidden]) .cam-mesa");
    return { ctx, p, errores };
}

// Qué mesas se VEN (checkVisibility, no la clase) y qué dice cada una sobre quién puso el resultado.
const seVen = (p) => p.evaluate(() => [...document.querySelectorAll(".cam-mesa")].filter((c) => c.checkVisibility()).map((c) => Number(c.dataset.mesa)));
const quien = (p, mesa) => p.evaluate((n) => { const q = document.querySelector('#mesa-' + n + ' .cam-resultado-quien'); return q && q.checkVisibility() ? [q.dataset.quien, q.textContent] : null; }, mesa);
const caja = (p) => p.evaluate(() => { const c = document.getElementById("completas-ocultas"), b = document.getElementById("completas-ver");
    return c.checkVisibility() ? [document.getElementById("completas-texto").textContent, b.textContent, b.getAttribute("aria-expanded")] : null; });
const releer = async (p) => {
    const n = await p.evaluate(() => window.__llamadas.filter((l) => l.body.action === "leer").length);
    await p.click("#actualizar");
    await p.waitForFunction((k) => window.__llamadas.filter((l) => l.body.action === "leer").length > k, n);
    await p.waitForTimeout(300);
};

(async () => {
    const browser = await chromium.launch();
    try {
        console.log("\n=== Quién puso el resultado ===");
        let { ctx, p, errores } = await abrir(browser);
        igual("la mesa 3 (½-½, sin línea en el registro) dice que lo puso el principal; las que no tienen resultado no dicen nada",
            [await quien(p, 3), await quien(p, 1), await quien(p, 2)], [["principal", "Lo puso el árbitro principal (no se anotó desde una tablet)."], null, null]);

        // Otro árbitro anotó la mesa 3 desde su tablet.
        await p.evaluate(() => { window.__porOtro = { 3: "Beto Rojas" }; });
        await releer(p);
        igual("la que anotó otro árbitro lleva su nombre", await quien(p, 3), ["otro", "Lo anotó Beto Rojas."]);

        // Este árbitro guarda el resultado de la mesa 1 (antes, la revisión previa de la ronda).
        await p.evaluate(() => { window.__lista = ["relojes", "tableros"]; });
        await releer(p);
        await p.selectOption("#res-1", "1", { force: true });
        await p.locator('#mesa-1 [data-accion="guardar"]').filter({ visible: true }).first().click();
        await p.waitForFunction(() => window.__llamadas.some((l) => l.body.action === "guardar"));
        await p.waitForFunction(() => { const q = document.querySelector("#mesa-1 .cam-resultado-quien"); return q && q.dataset.quien === "tuyo"; }, null, { timeout: 5000 }).catch(() => {});
        igual("al guardarla dice «Lo anotaste tú» sin esperar la lectura siguiente", await quien(p, 1), ["tuyo", "Lo anotaste tú."]);
        await releer(p);
        igual("y la lectura siguiente (el registro) dice lo mismo", await quien(p, 1), ["tuyo", "Lo anotaste tú."]);

        console.log("\n=== La mesa completa se oculta sola ===");
        igual("con resultado y SIN foto de las planillas no se oculta ninguna", [await seVen(p), await caja(p)], [[1, 2, 3], null]);

        // Llega la foto de las planillas de la mesa 3: queda completa.
        await p.evaluate((f) => { window.__planillas = [f]; }, FOTO_MESA_3);
        await releer(p);
        igual("recién completa sigue a la vista (para ver el «Guardado» y poder corregir)", [await seVen(p), await caja(p)], [[1, 2, 3], null]);
        await p.waitForFunction(() => { const c = document.getElementById("mesa-3"); return !c || !c.checkVisibility(); }, null, { timeout: 20000 }).catch(() => {});
        igual("a los 15 s se oculta sola y debajo de la lista dice cuál", [await seVen(p), await caja(p)],
            [[1, 2], ["La mesa 3 está completa (con resultado y foto de las planillas) y se ocultó.", "Mostrarlas", "false"]]);

        await p.click("#completas-ver");
        igual("«Mostrarlas» la trae de vuelta y dice que está abierto", [await seVen(p), await caja(p)],
            [[1, 2, 3], ["Se ven también las mesas completas (con resultado y foto de las planillas): 3.", "Ocultar las completas", "true"]]);
        igual("el foco se queda en el botón", await p.evaluate(() => document.activeElement && document.activeElement.id), "completas-ver");
        await p.click("#completas-ver");
        igual("«Ocultar las completas» la vuelve a ocultar", [await seVen(p), (await caja(p) || [])[2]], [[1, 2], "false"]);

        await p.fill("#ir-mesa", "3");
        await p.press("#ir-mesa", "Enter");
        await p.waitForTimeout(300);
        igual("«Ir a la mesa» 3 la trae aunque esté completa", await seVen(p), [1, 2, 3]);
        igual("sin errores en la página", errores, []);
        await ctx.close();

        // La tablet que abre la ronda con la mesa 3 ya completa: se oculta de una, sin esperar.
        ({ ctx, p, errores } = await abrir(browser, { fotoDesdeElPrincipio: true }));
        igual("al abrir, la que ya estaba completa no aparece y se dice", [await seVen(p), (await caja(p) || [])[0]],
            [[1, 2], "La mesa 3 está completa (con resultado y foto de las planillas) y se ocultó."]);
        igual("sin errores en la página (al abrir)", errores, []);
        await ctx.close();
    } finally {
        await browser.close();
    }
    if (fallos) { console.log("\n✗ " + fallos + " comprobación(es) fallaron."); process.exit(1); }
    console.log("\n✓ Todo bien.");
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
