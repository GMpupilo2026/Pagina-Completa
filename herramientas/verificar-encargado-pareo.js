/* El encargado de pareo de la Mesa del árbitro (ver «El encargado de pareo» en docs/decisiones/juegos-y-torneos.md):
   1. las cuentas (analisis.ts) con node, en lib/prueba-encargado-pareo.mjs;
   2. las promesas de la migración y de la Edge Function, leídas del código;
   3. la página con el QR y la pestaña «Pareo» de la organización, en el navegador, con un doble de la función que usa las
      cuentas de verdad: decidir un ausente, marcarlo en Swiss-Manager, cambiar de ronda y de filtro, el enlace apagado, y
      crear y apagar el QR.
   Deja capturas en la carpeta temporal del sistema.

       node herramientas/verificar-todo.js encargado-pareo      */
"use strict";
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const { chromium } = require("./lib/playwright-con-sesion");
const { dobleOrganizacion } = require("./lib/doble-centroamericano-organizacion");
const RAIZ = path.join(__dirname, "..");
const BASE = process.env.BASE_URL || "http://localhost:8777";
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");
// analisis.ts se importa aquí mismo: en un Node que todavía no lee .ts solo, se vuelve a arrancar con la opción.
if (!process.features.typescript && !process.env.ENCARGADO_PAREO_TS) {
    process.exit(spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", __filename], { stdio: "inherit", env: Object.assign({}, process.env, { ENCARGADO_PAREO_TS: "1" }) }).status || 0);
}
let fallos = 0;
const ok = (cond, texto) => { console.log((cond ? "  ✓ " : "  ✗ ") + texto); if (!cond) fallos++; };
const igual = (texto, hallado, esperado) => { const si = JSON.stringify(hallado) === JSON.stringify(esperado); ok(si, texto + (si ? "" : "\n      esperado: " + JSON.stringify(esperado) + "\n      hallado:  " + JSON.stringify(hallado))); };

if (spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", path.join(__dirname, "lib", "prueba-encargado-pareo.mjs")], { stdio: "inherit", cwd: RAIZ }).status !== 0) fallos++;

console.log("La migración y la función:");
const mig = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).find((f) => /_centroamericano_encargado_pareo\.sql$/.test(f));
const sql = mig ? leer("supabase/migraciones/" + mig) : "";
for (const t of ["centroamericano_ep_enlaces", "centroamericano_ep_decisiones"]) {
    ok(sql.includes("alter table public." + t + " enable row level security") && sql.includes("revoke all on public." + t + " from public, anon, authenticated"), t + ": con RLS y sin permisos de más");
}
ok(!/(grant|policy)[^;]*centroamericano_ep_decisiones/.test(sql), "las decisiones solo las toca la función");
ok(/for select to authenticated using \(evento in \(select interno\.ca_mis_eventos\(\)\)\)/.test(sql), "los QR se ven solo en los eventos propios");
ok(/^centroamericano-encargado-pareo\s+false\s/m.test(leer("supabase/esquema/funciones-desplegadas.txt")), "la función está en funciones-desplegadas.txt, sin JWT");
const fn = leer("supabase/functions/centroamericano-encargado-pareo/index.ts");
ok(/if \(e\.revocada\)/.test(fn) && /new Date\(e\.vence\)\.getTime\(\) < Date\.now\(\)/.test(fn), "un enlace apagado o vencido no entra");
ok(/persona\.rpc\("centroamericano_mis_eventos"\)/.test(fn), "la organización entra con SU sesión, no con la clave de servicio");
ok(fn.indexOf("torneos.find((x) => x.tnr ===") > 0 && fn.indexOf("torneos.find((x) => x.tnr ===") < fn.indexOf('cuerpo.action === "leer"'), "todo pasa antes por «ese torneo es de su evento»");
ok(!/select\([^)]*\b(motivo|correo|para|telefono|nacimiento|documento|nota_organizacion)\b/.test(fn), "no se pide el motivo del descanso ni datos de contacto");
ok(!/guardarYComprobar|centroamericano_acceso/.test(fn), "nunca escribe en chess-results");

const TOKEN = "a".repeat(64);
const p = (mesa, blancas, negras, resultado) => ({ mesa, blancas, negras, resultado: resultado || "" });
const HOSTIL = "Dani <img src=x onerror=window.__colado=1>";

(async () => {
    const { analizar, claveNombre } = await import(pathToFileURL(path.join(RAIZ, "supabase/functions/centroamericano-encargado-pareo/analisis.ts")).href);
    // El doble de la función: guarda lo que le mandan y contesta con las cuentas de verdad.
    const estado = () => ({ decisiones: [], cargado: null, cerradas: [], pedidos: [], apagado: false, caido: false });
    function contestar(E, b) {
        E.pedidos.push(b);
        if (E.apagado) return { status: 403, body: { error: "La organización apagó este enlace. Si todavía te toca, pídele uno nuevo." } };
        if (E.caido) return { status: 502, body: { error: "No se pudo leer la ronda 2 en chess-results." } };
        if (b.action === "torneos") return { body: { nombre: b.token ? "Eva Pareo" : "Organización", evento: b.evento || "Metropolitano 2026", torneos: [{ tnr: "1", nombre: "Torneo A" }, { tnr: "2", nombre: "Torneo B" }] } };
        if (b.action === "leer") {
            const rondas = b.tnr === "2" ? [] : [
                { ronda: 1, partidas: [p(1, "Ana", "Beto", "1 - 0"), p(2, "Caro", "Eli", "0 - 1")], libres: [{ nombre: HOSTIL, tipo: "bye" }] },
                { ronda: 2, partidas: [p(1, "Eli", "Ana", "1 - 0"), p(2, HOSTIL, "Caro", "- - +")], libres: [{ nombre: "Beto", tipo: "sin" }] }];
            const a = analizar({ rondas, total: 9, ausentes: [], decisiones: E.decisiones, registro: [{ ronda: 2, mesa: 1, resultado: "0-1", arbitro: "Ana Árbitra", ocurrio: "2026-12-26T17:00:00Z" }],
                descansos: [{ id: "11111111-1111-1111-1111-111111111111", ronda: b.tnr === "2" ? 1 : 3, codigo: "MET-0007", nombre: "Beto", nombres: ["Beto"], cargado_en: E.cargado }] });
            return { body: Object.assign(a, { notas: [{ codigo: "MET-0009", nombre: "Gus", nota: "Pasa al B" }], conDescansos: true, cerradas: E.cerradas, leido: new Date().toISOString() }) };
        }
        if (b.action === "decidir") { E.decisiones = E.decisiones.filter((d) => d.clave !== claveNombre(b.jugador));
            if (b.decision !== "quitar") E.decisiones.push({ ronda: b.ronda, clave: claveNombre(b.jugador), jugador: b.jugador, decision: b.decision, nota: b.nota, por: "Eva", decidido_en: new Date().toISOString(), hecho_en: null, hecho_por: null }); }
        if (b.action === "hecho") E.decisiones.find((d) => d.clave === claveNombre(b.jugador)).hecho_en = b.hecho ? "x" : null;
        if (b.action === "cargado") E.cargado = b.hecho ? "x" : null;
        if (b.action === "salio") E.cerradas = b.salio ? [b.ronda] : [];
        return { body: { ok: true } };
    }
    const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    try {
        console.log("La página con el QR:");
        const E = estado(), errores = [];
        const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1200, height: 1000 } });
        ctx.setDefaultTimeout(8000);
        const pg = await ctx.newPage();
        pg.on("pageerror", (e) => errores.push(e.message));
        const invocar = `invoke: async (f, o) => { const r = await window.__funcion(f, JSON.stringify(o.body)); return r.status ? { data: null, error: { context: { status: r.status, json: async () => r.body } } } : { data: r.body, error: null }; }`;
        await ctx.exposeFunction("__funcion", (f, b) => contestar(E, JSON.parse(b)));
        await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "text/javascript", body: "window.sb = { functions: { " + invocar + " }, auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } };" }));
        const URLP = BASE + "/centroamericano-encargado-pareo.html";
        await pg.goto(URLP);
        ok(await pg.locator("#sin-enlace").isVisible() && !E.pedidos.length, "sin el QR lo dice y no pide nada");
        await pg.goto("about:blank");
        await pg.goto(URLP + "#" + TOKEN);
        await pg.waitForSelector("#ep-decidir");
        ok((await pg.locator("#ep-quien").textContent()).includes("Eva Pareo · Metropolitano 2026"), "dice quién es y de qué evento");
        ok(E.pedidos.every((x) => x.token === TOKEN), "el token va en el cuerpo");
        ok(!(await pg.evaluate(() => window.__colado)) && (await pg.locator("#ep-decidir").textContent()).includes(HOSTIL), "un nombre con HTML sale como texto");
        const pasos = () => pg.locator("#ep-pasos .cam-chip").allTextContents();
        igual("lo que falta antes de emparejar", await pasos(), ["Listo", "Falta", "Falta", "Falta"]);
        igual("a quién no emparejar: quien pidió descanso", await pg.locator("#ep-fuera tbody tr strong").allTextContents(), ["Beto"]);
        ok((await pg.locator("#ep-resultados tr[data-mesa='1']").textContent()).includes("No coincide"), "un resultado distinto al del árbitro lo dice escrito");
        await pg.screenshot({ path: path.join(os.tmpdir(), "encargado-pareo.png"), fullPage: true });

        // Lo que se escribe no se pierde al ponerse al día; un nombre que no está no pasa.
        await pg.locator("#ep-decidir summary").click();
        await pg.fill("#ep-otro", "Nadie");
        await pg.click("#ep-otro-form button");
        ok(!E.pedidos.some((x) => x.action === "decidir"), "un nombre que no está en el torneo no se anota");
        await pg.click("#ep-actualizar");
        await pg.waitForFunction(() => /Leído/.test(document.getElementById("ep-estado").textContent));
        igual("al actualizar no se pierde lo que se estaba escribiendo", [await pg.inputValue("#ep-otro"), await pg.locator("#ep-otro").isVisible()], ["Nadie", true]);

        await pg.click("#ep-decidir button[data-decision='sacar']");
        await pg.waitForFunction(() => document.querySelectorAll("#ep-fuera tbody tr").length === 2);
        const ult = E.pedidos.filter((x) => x.action === "decidir").pop();
        igual("«Sacarlo» manda el jugador, para la ronda que sigue", [ult.jugador, ult.decision, ult.ronda, ult.tnr], [HOSTIL, "sacar", 3, "1"]);
        ok(await pg.locator("#ep-decidir button[data-decision='sacar'][aria-pressed='true']").count() === 1, "el botón elegido lo dice con aria-pressed");
        for (const n of [0, 1]) {
            await pg.locator("#ep-fuera input[type=checkbox]").nth(n).click();
            await pg.waitForFunction((k) => document.querySelectorAll("#ep-fuera input:checked").length === k, n + 1);
        }
        igual("marcados en Swiss-Manager, cada uno por su vía", E.pedidos.filter((x) => ["hecho", "cargado"].includes(x.action)).map((x) => x.action).sort(), ["cargado", "hecho"]);
        igual("solo queda el resultado que no coincide", await pasos(), ["Listo", "Falta", "Listo", "Listo"]);

        await pg.click("#ep-filtro-pendientes");
        igual("«Por revisar» deja solo la mesa con problema, y el foco sigue ahí", [await pg.locator("#ep-resultados tbody tr").count(), await pg.evaluate(() => document.activeElement.id)], [1, "ep-filtro-pendientes"]);
        await pg.click("#ep-filtro-todos");
        await pg.selectOption("#ep-ronda", "1");
        ok((await pg.locator("#ep-resultados").textContent()).includes("bye"), "la ronda anterior se puede revisar, con su bye");
        await pg.click("#ep-salio");
        await pg.getByRole("button", { name: "Sí, cerrarla" }).click();
        await pg.waitForFunction(() => /Volver a abrir/.test(document.getElementById("ep-salio").textContent));
        igual("«ya salió» cierra los descansos de la que sigue", E.cerradas, [3]);

        await pg.selectOption("#ep-torneo", "2");
        await pg.waitForFunction(() => /Todavía no hay emparejamientos/.test(document.getElementById("ep-cuerpo").textContent));
        ok((await pg.locator("#ep-fuera").textContent()).includes("ronda 1"), "antes de la ronda 1 ya sale a quién no emparejar");
        await pg.selectOption("#ep-torneo", "1");
        await pg.waitForSelector("#ep-decidir");
        E.caido = true;
        await pg.click("#ep-actualizar");
        await pg.waitForFunction(() => /Sigues viendo/.test(document.getElementById("ep-estado").textContent));
        ok(await pg.locator("#ep-resultados").isVisible(), "si chess-results no contesta, lo dice y deja lo último que leyó");
        E.caido = false;
        await pg.setViewportSize({ width: 390, height: 800 });
        ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "en un celular la página no se corre de lado");
        ok(await pg.evaluate(() => [...document.querySelectorAll("#ep-decidir td button, #ep-fuera td button")].every((b) => b.getBoundingClientRect().right <= innerWidth)), "y los botones de decidir se ven enteros");
        await pg.screenshot({ path: path.join(os.tmpdir(), "encargado-pareo-celular.png"), fullPage: true });
        E.apagado = true;
        await pg.click("#ep-actualizar");
        await pg.waitForSelector("#sin-enlace:visible");
        ok(!(await pg.locator("#ep-suelta").isVisible()), "con el QR apagado se quita todo");
        igual("sin errores en la página", errores, []);
        await ctx.close();

        console.log("La pestaña «Pareo» de la organización:");
        const O = estado(), erroresO = [];
        const c2 = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } });
        await c2.exposeFunction("__funcion", (f, b) => contestar(O, JSON.parse(b)));
        // El doble de la organización de siempre; lo del encargado de pareo va al doble de arriba.
        await c2.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "text/javascript", body: dobleOrganizacion(true)
            + "\n;(() => { const F = window.sb.functions, viejo = F.invoke, nuevo = { " + invocar + " }.invoke; F.invoke = (f, o) => (f === 'centroamericano-encargado-pareo' ? nuevo(f, o) : viejo(f, o)); })();" }));
        c2.setDefaultTimeout(8000);
        const po = await c2.newPage();
        po.on("pageerror", (e) => erroresO.push(e.message));
        await po.goto(BASE + "/centroamericano-mesas.html");
        await po.waitForSelector("#pest-pareo:visible");
        ok(!O.pedidos.length, "no se lee nada hasta abrir la pestaña");
        await po.click("#pest-pareo");
        await po.waitForSelector("#panel-pareo #ep-decidir");
        igual("pide lo del evento elegido, sin token", [O.pedidos[0].evento, "token" in O.pedidos[0]], ["Centroamericano 2026", false]);
        await po.locator("#ep-asignar summary").click();
        await po.fill("#ep-nombre", "Eva Pareo");
        await po.click("#ep-asignar-form button");
        await po.waitForSelector("#ep-enlaces article");
        ok((await po.locator("#ep-enlaces article").textContent()).includes("Eva Pareo") && await po.locator("#ep-enlaces svg").count() > 0, "«Crear su QR» deja el enlace con su QR");
        ok(/centroamericano-encargado-pareo\.html%23/.test(await po.locator("#ep-enlaces a").getAttribute("href")), "y se puede mandar por WhatsApp");
        await po.screenshot({ path: path.join(os.tmpdir(), "encargado-pareo-mesa.png"), fullPage: true });
        await po.locator("#ep-enlaces button", { hasText: "Apagar" }).click();
        await po.locator("dialog button, [role=dialog] button, [role=alertdialog] button").filter({ hasText: /^Apagar$/ }).click();
        await po.waitForFunction(() => !document.querySelector("#ep-enlaces article"));
        ok(true, "«Apagar» lo quita");
        igual("sin errores en la página", erroresO, []);
    } catch (e) { ok(false, "se cortó: " + e.message.split("\n").slice(0, 3).join(" ")); } finally { await browser.close(); }
    console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\n✓ el encargado de pareo: todo en orden");
    process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
