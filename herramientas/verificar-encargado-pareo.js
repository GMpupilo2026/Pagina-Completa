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
const mig3 = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).find((f) => /_centroamericano_ep_bitacora\.sql$/.test(f)), sql3 = mig3 ? leer("supabase/migraciones/" + mig3) : "";
ok(/centroamericano_ep_bitacora enable row level security/.test(sql3) && /revoke all on public\.centroamericano_ep_bitacora from public, anon, authenticated/.test(sql3) && !/^\s*(grant|create policy)/m.test(sql3), "la bitácora de los árbitros solo la toca la función");
{
    const claves = (t) => [...t.matchAll(/(?:^|[\s[])"?([a-z-]+)"?(?:: "|", ")/g)].map((x) => x[1]).sort();
    const base = /faltas <@ array\[([^\]]*)\]/.exec(sql3)[1].match(/[a-z-]+/g).sort(), pant = [.../const FALTAS = (\[\[[\s\S]*?\]\]);/.exec(leer("js/centroamericano-encargado-pareo.js"))[1].matchAll(/\["([a-z-]+)"/g)].map((x) => x[1]).sort();
    const func = claves(/FALTAS: Record<string, string> = \{([\s\S]*?)\};/.exec(leer("supabase/functions/centroamericano-encargado-pareo/bitacora.ts"))[1]);
    igual("lo que puede faltar es lo mismo en la base, la función y la pantalla", [pant, func], [base, base]);
}
const mig = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).find((f) => /_centroamericano_encargado_pareo\.sql$/.test(f));
const sql = mig ? leer("supabase/migraciones/" + mig) : "";
for (const t of ["centroamericano_ep_enlaces", "centroamericano_ep_decisiones"]) {
    ok(sql.includes("alter table public." + t + " enable row level security") && sql.includes("revoke all on public." + t + " from public, anon, authenticated"), t + ": con RLS y sin permisos de más");
}
const mig2 = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).find((f) => /_centroamericano_encargado_pareo_mejoras\.sql$/.test(f));
const sql2 = mig2 ? leer("supabase/migraciones/" + mig2) : "";
const nuevas = [...sql2.matchAll(/create table public\.(\w+)/g)].map((x) => x[1]);
ok(nuevas.length === 5 && nuevas.every((t) => sql2.includes("alter table public." + t + " enable row level security") && new RegExp("revoke all on [^;]*public\\." + t + "\\b[^;]*from public, anon, authenticated").test(sql2)) && !/^\s*(grant|create policy)/m.test(sql2), "las tablas de las mejoras solo las toca la función");
ok(/revoke all on function interno\.centroamericano_ep_vigilar\(\) from public, anon, authenticated/.test(sql2), "la vigilancia de la base no la puede llamar nadie");
ok(!/(grant|policy)[^;]*centroamericano_ep_decisiones/.test(sql), "las decisiones solo las toca la función");
ok(/for select to authenticated using \(evento in \(select interno\.ca_mis_eventos\(\)\)\)/.test(sql), "los QR se ven solo en los eventos propios");
ok(/^centroamericano-encargado-pareo\s+false\s/m.test(leer("supabase/esquema/funciones-desplegadas.txt")), "la función está en funciones-desplegadas.txt, sin JWT");
const fn = leer("supabase/functions/centroamericano-encargado-pareo/index.ts");
ok(/if \(e\.revocada\)/.test(fn) && /new Date\(e\.vence\)\.getTime\(\) < Date\.now\(\)/.test(fn), "un enlace apagado o vencido no entra");
ok(/persona\.rpc\("centroamericano_mis_eventos"\)/.test(fn), "la organización entra con SU sesión, no con la clave de servicio");
ok(fn.indexOf("torneos.find((x) => x.tnr ===") > 0 && fn.indexOf("torneos.find((x) => x.tnr ===") < fn.indexOf('cuerpo.action === "leer"'), "todo pasa antes por «ese torneo es de su evento»");
ok(!/select\([^)]*\b(motivo|correo|para|telefono|nacimiento|documento|nota_organizacion)\b/.test(fn), "no se pide el motivo del descanso ni datos de contacto");
ok(/if \(!toca\.length\) return;/.test(fn) && fn.indexOf("if (!toca.length) return;") < fn.indexOf('from("centroamericano_ep_enlaces").select("evento")'), "«vigilar» (sin token) no trabaja más de una vez por minuto");
ok(/return json\(\{ ok: true \}\); \}\n\s*const yo = await quien/.test(fn), "y no contesta nada de los torneos");
const push = /const servicioDePush = [\s\S]*?\n\};/.exec(fn);
const servicioDePush = push ? new Function(push[0].replace("(u: string)", "(u)") + "return servicioDePush;")() : () => null;
igual("los avisos solo salen a los servicios de los navegadores", ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/x", "https://malo.com/x", "https://fcm.googleapis.com.malo.com/x", "http://fcm.googleapis.com/x", "https://malofcm.googleapis.com/x"].map(servicioDePush), [true, true, true, false, false, false, false]);
ok(!/guardarYComprobar|centroamericano_acceso/.test(fn), "nunca escribe en chess-results");

const TOKEN = "a".repeat(64);
const p = (mesa, blancas, negras, resultado) => ({ mesa, blancas, negras, resultado: resultado || "" });
const HOSTIL = "Dani <img src=x onerror=window.__colado=1>";

(async () => {
    const { analizar, claveNombre, leerBorrador, revisarBorrador } = await import(pathToFileURL(path.join(RAIZ, "supabase/functions/centroamericano-encargado-pareo/analisis.ts")).href);
    const { arbitroDe, mensajes, mismo, porArbitro } = await import(pathToFileURL(path.join(RAIZ, "supabase/functions/centroamericano-encargado-pareo/bitacora.ts")).href);
    const TABLETS = [["t1", "Ana Árbitra", 1, 1], ["t2", "Beto Juez", 2, 5]].map(([id, arbitro, mesa_desde, mesa_hasta]) => ({ id, arbitro, mesa_desde, mesa_hasta, vence: "2099-01-01", revocada: false }));
    // El doble de la función: guarda lo que le mandan y contesta con las cuentas de verdad.
    const estado = () => ({ decisiones: [], cargado: null, cerradas: [], pedidos: [], apagado: false, caido: false, fijas: [], consultas: [], sinSegundo: false, bit: [], n: 0 });
    function contestar(E, b) {
        E.pedidos.push(b);
        if (E.apagado) return { status: 403, body: { error: "La organización apagó este enlace. Si todavía te toca, pídele uno nuevo." } };
        if (E.caido) return { status: 502, body: { error: "No se pudo leer la ronda 2 en chess-results." } };
        if (b.action === "torneos") return { body: { nombre: b.token ? "Eva Pareo" : "Organización", evento: b.evento || "Metropolitano 2026", torneos: [{ tnr: "1", nombre: "Torneo A" }, { tnr: "2", nombre: "Torneo B" }] } };
        const FILA = { actual: 0, siguiente: 1, listo: false, faltan: 0, mesas: [], noCoinciden: 0, porDecidir: 0, porSacar: 0, porVolver: 0, corregir: 0 };
        if (b.action === "resumen") return { body: { leido: new Date().toISOString(), torneos: [Object.assign({ tnr: "1", nombre: "Torneo A" }, FILA, { actual: 2, siguiente: 3, faltan: 2, mesas: [4, 9], corregir: 1 }), { tnr: "2", nombre: "Torneo B", error: "No se pudo leer la ronda 1 en chess-results." }] } };
        if (b.action === "preguntar") { E.consultas = [{ ronda: b.ronda, mesa: b.mesa, creado: new Date().toISOString(), leido_en: null, arbitro: "Ana Árbitra" }]; return { body: { ok: true } }; }
        if (b.action === "fija") { E.fijas = E.fijas.filter((x) => x.jugador !== b.jugador).concat(b.mesa ? [{ clave: claveNombre(b.jugador), jugador: b.jugador, mesa: b.mesa }] : []); return { body: { ok: true } }; }
        if (b.action === "regreso") { E.decisiones = E.decisiones.filter((d) => !(d.ronda === b.ronda && d.clave === claveNombre(b.jugador)));
            E.decisiones.push({ ronda: b.ronda, clave: claveNombre(b.jugador), jugador: b.jugador, decision: "sigue", nota: "", por: "Eva", decidido_en: new Date().toISOString(), hecho_en: b.hecho ? new Date().toISOString() : null, hecho_por: "Eva" }); return { body: { ok: true } }; }
        if (b.action === "anotar") {
            const ms = b.mesas.length ? b.mesas : [null], quien = (m) => b.arbitro || arbitroDe([], TABLETS, b.ronda, m, Date.now());
            if (ms.some((m) => !quien(m))) return { status: 409, body: { error: "No se sabe de qué árbitro es la mesa " + ms.filter((m) => !quien(m)).join(", ") + ". Elige al árbitro en el formulario." } };
            const hay = (a) => TABLETS.some((t) => mismo(t.arbitro, a)), quienes = [...new Set(ms.map(quien))], av = b.avisar;
            for (const m of ms) E.bit.push({ id: "b" + ++E.n, ronda: b.ronda, mesa: m, arbitro: quien(m), asignacion_id: null, faltas: b.faltas, nota: b.nota, por: "Eva", creada: new Date().toISOString(), avisada_en: av && hay(quien(m)) ? new Date().toISOString() : null, aviso_id: av ? "v" : null, resuelta_en: null, resuelta_por: null, leido_en: null });
            return { body: { ok: true, anotadas: ms.length, arbitros: quienes, avisados: av ? quienes.filter(hay) : [], sinTablet: av ? quienes.filter((a) => !hay(a)) : [] } };
        }
        if (b.action === "entregado") { Object.assign(E.bit.find((e) => e.id === b.id), { resuelta_en: b.hecho ? new Date().toISOString() : null, resuelta_por: "Eva" }); return { body: { ok: true } }; }
        if (b.action === "borrar") { E.bit = E.bit.filter((e) => e.id !== b.id); return { body: { ok: true } }; }
        if (b.action === "avisar") { const s = E.bit.filter((e) => e.faltas.length && !e.resuelta_en && (!b.arbitro || mismo(e.arbitro, b.arbitro))); E.mandado = mensajes(s).map((m) => m.texto); s.forEach((e) => { e.avisada_en = new Date().toISOString(); e.aviso_id = b.a_mano ? null : "v"; });
            return { body: { ok: true, avisados: [...new Set(s.map((e) => e.arbitro))], sinTablet: [] } }; }
        if (b.action === "leer" || b.action === "revisar") {
            const rondas = b.tnr === "2" ? [] : [
                { ronda: 1, partidas: [p(1, "Ana", "Beto", "1 - 0"), p(2, "Caro", "Eli", "0 - 1")], libres: [{ nombre: HOSTIL, tipo: "bye" }] },
                { ronda: 2, partidas: [p(1, "Eli", "Ana", "1 - 0"), p(2, HOSTIL, "Caro", "- - +")], libres: [{ nombre: "Beto", tipo: "sin" }] }];
            const datos = { rondas, total: 9, ausentes: [], fijas: E.fijas, decisiones: E.decisiones, registro: [{ ronda: 2, mesa: 1, resultado: "0-1", arbitro: "Ana Árbitra", ocurrio: "2026-12-26T17:00:00Z" }],
                descansos: [{ id: "11111111-1111-1111-1111-111111111111", ronda: b.tnr === "2" ? 1 : 3, codigo: "MET-0007", nombre: "Beto", nombres: ["Beto"], cargado_en: E.cargado, confirmado_en: "2026-12-26T14:00:00Z" }].filter(() => !E.sinSegundo) };
            if (b.action === "revisar") { try { return { body: revisarBorrador(datos, leerBorrador(b.texto, 3, (x) => !x || /^bye$/i.test(x))) }; } catch (e) { return { status: 400, body: { error: e.message } }; } }
            const a = analizar(datos);
            const tiempos = [{ ronda: 1, publicada_en: "2026-12-26T15:00:00Z", publicada_exacta: false, completa_en: "2026-12-26T17:00:00Z", completa_exacta: true }, { ronda: 2, publicada_en: "2026-12-26T17:12:00Z", publicada_exacta: true, completa_en: null, completa_exacta: false }];
            return { body: Object.assign(a, { decisiones: E.decisiones, fijas: E.fijas, consultas: E.consultas, arbitros: b.tnr === "2" ? [] : porArbitro(E.bit, TABLETS, [], Date.now()), fotos: [[2, 1]], tiempos: b.tnr === "2" ? [] : tiempos, notas: [{ codigo: "MET-0009", nombre: "Gus", nota: "Pasa al B" }], conDescansos: true, cerradas: E.cerradas, leido: new Date().toISOString() }) };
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
        ok(/ronda 3/.test(await pg.locator("#ep-cierre h3").textContent()) && /La ronda 2 ya está cerrada: su pareo salió/.test(await pg.locator("#ep-cierre").textContent()), "los descansos: dice qué ronda se cierra y que la que ya salió está cerrada");
        ok(await pg.evaluate(() => !!(document.getElementById("ep-pasos").compareDocumentPosition(document.getElementById("ep-cierre")) & 4) && document.getElementById("ep-pasos").nextElementSibling.id === "ep-cierre"), "y está arriba, junto a lo que falta para emparejar");
        await pg.click("#ep-salio");
        await pg.getByRole("button", { name: "Sí, cerrarlos" }).click();
        await pg.waitForFunction(() => /Volver a abrir/.test(document.getElementById("ep-salio").textContent));
        igual("cierra los descansos de la que sigue", E.cerradas, [3]);
        ok(/sale bloqueada/.test(await pg.locator("#ep-cierre").textContent()), "y dice que en el formulario sale bloqueada");
        await pg.screenshot({ path: path.join(os.tmpdir(), "encargado-pareo-cierre.png"), fullPage: true });

        await pg.selectOption("#ep-torneo", "2");
        await pg.waitForFunction(() => /Todavía no hay emparejamientos/.test(document.getElementById("ep-cuerpo").textContent));
        ok((await pg.locator("#ep-cierre h3").textContent()).includes("ronda 1"), "antes de la ronda 1 ya se pueden cerrar sus descansos");
        ok((await pg.locator("#ep-fuera").textContent()).includes("ronda 1"), "antes de la ronda 1 ya sale a quién no emparejar");
        await pg.selectOption("#ep-torneo", "1");
        await pg.waitForSelector("#ep-decidir");
        E.caido = true;
        await pg.click("#ep-actualizar");
        await pg.waitForFunction(() => /Sigues viendo/.test(document.getElementById("ep-estado").textContent));
        ok(await pg.locator("#ep-resultados").isVisible(), "si chess-results no contesta, lo dice y deja lo último que leyó");
        E.caido = false;

        // Las mejoras: el resumen, el historial, la consulta, las mesas fijas, quien vuelve, el pareo sin publicar y el acta.
        await pg.click("#ep-actualizar");
        await pg.waitForFunction(() => /Leído/.test(document.getElementById("ep-estado").textContent));
        const todos = await pg.locator("#ep-todos tbody tr").allTextContents();
        ok(/Falta/.test(todos[0]) && /mesa 4, 9/.test(todos[0]) && /Pareo por corregir: 1/.test(todos[0]), "todos los torneos: qué falta en cada uno y en qué mesas");
        ok(/No se pudo leer/.test(todos[1]), "un torneo que no se puede leer lo dice en su fila, sin tapar a los demás");
        await pg.click("#ep-todos button[data-tnr='2']");
        await pg.waitForFunction(() => /Todavía no hay emparejamientos/.test(document.getElementById("ep-cuerpo").textContent));
        igual("tocar un torneo del resumen lo abre", await pg.inputValue("#ep-torneo"), "2");
        await pg.selectOption("#ep-torneo", "1");
        await pg.waitForSelector("#ep-decidir");

        const eli = pg.locator("#ep-resultados tr[data-mesa='1'] .ep-nombre", { hasText: "Eli" });
        await eli.click();
        igual("el historial de un jugador, ronda por ronda", [await pg.locator("#ep-historial tbody tr").allTextContents(), (await pg.locator("#ep-historial p").textContent()).includes("Puntos con lo publicado: 2.")], [["12CaroNegras1", "21AnaBlancas1"], true]);
        await pg.keyboard.press("Escape");
        await pg.waitForFunction(() => !document.getElementById("ep-historial"));
        igual("al cerrarlo, el foco vuelve al nombre", await pg.evaluate(() => document.activeElement.textContent), "Eli");

        ok(await pg.locator("#ep-resultados .ep-pregunta button").count() === 1, "se puede preguntar solo por la mesa con problema");
        await pg.click("#ep-resultados .ep-pregunta button");
        await pg.waitForFunction(() => /Se le preguntó a Ana Árbitra.*todavía no lo lee/.test(document.getElementById("ep-resultados").textContent));
        igual("la consulta dice la mesa y la ronda", (({ ronda, mesa, tnr }) => [ronda, mesa, tnr])(E.pedidos.filter((x) => x.action === "preguntar").pop()), [2, 1, "1"]);

        await pg.locator("#ep-fijas summary").click();
        await pg.fill("#ep-fija-jugador", "Ana");
        await pg.fill("#ep-fija-mesa", "7");
        await pg.click("#ep-fija-form button");
        await pg.waitForFunction(() => /Ana tiene fija la mesa 7 y salió en la 1/.test(document.getElementById("ep-revision").textContent));
        ok(true, "una mesa fija que no se respetó sale en la revisión");

        E.sinSegundo = true;
        E.decisiones.push({ ronda: 2, clave: "beto", jugador: "Beto", decision: "sacar", nota: "", por: "Eva", decidido_en: "2026-12-26T17:05:00Z", hecho_en: "2026-12-26T17:06:00Z", hecho_por: "Eva" });
        await pg.click("#ep-actualizar");
        await pg.waitForSelector("#ep-regresos");
        await pg.locator("#ep-regresos input").click();
        await pg.waitForFunction(() => document.querySelector("#ep-regresos input").checked && /Incluido/.test(document.getElementById("ep-regresos").textContent));
        igual("quien vuelve se marca para la ronda que sigue", (({ ronda, jugador, hecho }) => [ronda, jugador, hecho])(E.pedidos.filter((x) => x.action === "regreso").pop()), [3, "Beto", true]);

        await pg.locator("#ep-previo summary").click();
        await pg.fill("#ep-pegado", "Mesa\tBlancas\tNegras\n1\tAna\tBeto\n2\tEli\tCaro");
        await pg.click("#ep-previo-form button");
        await pg.waitForFunction(() => /ya jugaron entre sí/.test(document.getElementById("ep-revisado").textContent));
        await pg.click("#ep-actualizar");
        await pg.waitForFunction(() => /Leído/.test(document.getElementById("ep-estado").textContent));
        ok(/Eli/.test(await pg.inputValue("#ep-pegado")) && /ya jugaron/.test(await pg.locator("#ep-revisado").textContent()), "el pareo sin publicar se revisa, y ponerse al día no lo borra");
        await pg.setInputFiles("#ep-archivo", { name: "pareo.txt", mimeType: "text/plain", buffer: Buffer.from("Mesa;Blancas;Negras\r\n1;Peña;Núñez", "latin1") });
        await pg.waitForFunction(() => /Peña;Núñez/.test(document.getElementById("ep-pegado").value));
        ok(true, "un archivo de Windows conserva las tildes y la ñ");
        await pg.click("#ep-previo-form button");
        await pg.waitForFunction(() => /otro\?/.test(document.getElementById("ep-revisado").textContent));
        ok(true, "la lista de otro torneo se rechaza");

        ok(/Hasta el pareo siguiente/i.test(await pg.locator("#ep-tiempos").textContent()) && /12 min/.test(await pg.locator("#ep-tiempos tbody tr").first().textContent()) && /a más tardar/.test(await pg.locator("#ep-tiempos tbody tr").first().textContent()), "cuánto pasó hasta el pareo siguiente, y qué hora no es exacta");
        await pg.selectOption("#ep-ronda", "2");
        const [baja] = await Promise.all([pg.waitForEvent("download"), pg.click("#ep-acta")]);
        const pdf = fs.readFileSync(await baja.path());
        ok(baja.suggestedFilename() === "acta-ronda-2-torneo-a.pdf" && pdf.subarray(0, 5).toString() === "%PDF-", "el acta de la ronda baja en PDF");
        fs.writeFileSync(path.join(os.tmpdir(), "encargado-pareo-acta.pdf"), pdf);
        const textoActa = JSON.stringify(await pg.evaluate((d) => window.EncargadoPareo.acta(d, 2, { evento: "Metropolitano 2026", torneo: "Torneo A", por: "Eva" }), contestar(E, { action: "leer", tnr: "1" }).body));
        ok(["Incomparecencias", HOSTIL, "Fuera de la ronda", "Eva, ", "Consultas a los árbitros", "0-1 (Ana Árbitra)", "Árbitro principal"].every((x) => textoActa.includes(JSON.stringify(x).slice(1, -1))), "con los ausentes, las decisiones con su autor, las consultas y las firmas");
        await pg.screenshot({ path: path.join(os.tmpdir(), "encargado-pareo-mejoras.png"), fullPage: true });

        console.log("La bitácora de los árbitros:");
        igual("«3, 5-7 y 12», «5 a 7», y lo que no se entiende", await pg.evaluate(() => ["3, 5-7 y 12", "5 a 7", "3,x", "9-2", ""].map(window.EncargadoPareo.leerMesas)), [[3, 5, 6, 7, 12], [5, 6, 7], null, null, []]);
        await pg.getByRole("button", { name: "Anotar qué faltó en la mesa 2" }).click();
        igual("«Anotar falta» abre la bitácora con la ronda y la mesa puestas", [await pg.inputValue("#ep-bt-ronda"), await pg.inputValue("#ep-bt-mesas"), await pg.evaluate(() => document.activeElement.id)], ["2", "2", "ep-bt-planilla"]);
        ok(/sin foto de las planillas: mesa 2\./.test(await pg.locator("#ep-bt-fotos").textContent()), "dice de qué mesas falta la foto");
        await pg.click("#ep-bt-avisar");
        ok(/Marca qué faltó/.test(await pg.locator("#ep-bt-decir").textContent()) && !E.pedidos.some((x) => x.action === "anotar"), "sin marcar nada no se anota");
        await pg.check("#ep-bt-planilla"); await pg.check("#ep-bt-firma-negras");
        await pg.fill("#ep-bt-mesas", "1, 2");
        await pg.click("#ep-actualizar");
        await pg.waitForFunction(() => /Leído/.test(document.getElementById("ep-estado").textContent));
        ok(await pg.isChecked("#ep-bt-planilla") && await pg.inputValue("#ep-bt-mesas") === "1, 2", "al ponerse al día no se pierde lo que se está anotando");
        await pg.click("#ep-bt-form button[type=submit]");
        await pg.waitForFunction(() => /Anotado a Ana Árbitra, Beto Juez/.test(document.getElementById("ep-bt-decir").textContent));
        igual("cada mesa queda con su árbitro", await pg.locator(".ep-arbitro").evaluateAll((xs) => xs.map((x) => [x.dataset.arbitro, /Pendientes: 1/.test(x.textContent), /Sin avisar/.test(x.textContent)])), [["Ana Árbitra", true, true], ["Beto Juez", true, true]]);
        ok(/\(2 pendientes\)/.test(await pg.locator("#ep-bitacora summary").textContent()), "y el título dice cuántos faltan");
        await pg.getByRole("button", { name: "Avisarle lo pendiente a Beto Juez" }).click();
        await pg.waitForFunction(() => /todavía no lo lee/.test(document.querySelector("[data-arbitro='Beto Juez']").textContent));
        igual("a cada árbitro le llega solo lo suyo", E.mandado, ["De pareo: ronda 2, mesa 2: falta la planilla, falta la firma de las negras. Tráelo o corrígelo en la mesa de pareo."]);
        ok(/Sin avisar/.test(await pg.locator("[data-arbitro='Ana Árbitra']").textContent()), "y a los demás no");
        await pg.fill("#ep-bt-mesas", "9"); await pg.check("#ep-bt-foto");
        await pg.click("#ep-bt-avisar");
        await pg.waitForFunction(() => /No se sabe de qué árbitro es la mesa 9/.test(document.getElementById("ep-bt-decir").textContent));
        ok(await pg.inputValue("#ep-bt-mesas") === "9", "una mesa sin árbitro lo dice y no borra lo escrito");
        await pg.fill("#ep-bt-arbitro", HOSTIL);
        await pg.click("#ep-bt-avisar");
        await pg.waitForFunction(() => /Sin tablet, avísale tú/.test(document.getElementById("ep-bt-decir").textContent));
        const suelto = pg.locator(".ep-arbitro", { hasText: "Sin tablet" });
        ok(!(await pg.evaluate(() => window.__colado)) && decodeURIComponent(await suelto.locator("a").getAttribute("href")).startsWith("https://wa.me/?text=De pareo: ronda 2, mesa 9: falta la foto"), "sin tablet, el mensaje sale listo para WhatsApp (y un nombre con HTML es texto)");
        await suelto.getByRole("button", { name: /Ya está avisado/ }).click();
        await pg.waitForFunction(() => /a mano/.test(document.getElementById("ep-bt-lista").textContent));
        ok(E.pedidos.filter((x) => x.action === "avisar").pop().a_mano === true, "«Ya está avisado» queda anotado como a mano");
        await pg.fill("#ep-bt-mesas", ""); await pg.fill("#ep-bt-arbitro", "Beto Juez"); await pg.fill("#ep-bt-nota", "Muy ordenado");
        await pg.click("#ep-bt-form button[type=submit]");
        await pg.waitForFunction(() => /Nota tuya: Muy ordenado/.test(document.getElementById("ep-bt-lista").textContent));
        ok(!decodeURIComponent(await pg.locator("[data-arbitro='Beto Juez'] a").getAttribute("href")).includes("ordenado"), "la nota privada no va en el mensaje");
        await pg.screenshot({ path: path.join(os.tmpdir(), "encargado-bitacora.png"), fullPage: true });
        await pg.locator("[data-arbitro='Ana Árbitra'] input").click();
        await pg.waitForFunction(() => /Al día/.test(document.querySelector("[data-arbitro='Ana Árbitra']").textContent));
        await pg.click("#ep-bt-todo");
        ok(/Entregado a las .*\(Eva\)/.test(await pg.locator("[data-arbitro='Ana Árbitra']").textContent()), "lo entregado se quita de pendientes y se puede volver a ver");
        const [bajaB] = await Promise.all([pg.waitForEvent("download"), pg.click("#ep-bt-pdf")]);
        fs.copyFileSync(await bajaB.path(), path.join(os.tmpdir(), "encargado-bitacora.pdf"));
        ok(bajaB.suggestedFilename() === "bitacora-arbitros-torneo-a.pdf", "la bitácora se baja en PDF");
        await pg.locator("[data-arbitro='Beto Juez']").getByRole("button", { name: /^Borrar/ }).last().click();
        await pg.getByRole("dialog").getByRole("button", { name: "Borrar", exact: true }).click();
        await pg.waitForFunction(() => !/Muy ordenado/.test(document.getElementById("ep-bt-lista").textContent));
        ok(true, "una línea se borra, con su confirmación");

        await pg.setViewportSize({ width: 390, height: 800 });
        await pg.locator("#ep-bitacora").screenshot({ path: path.join(os.tmpdir(), "encargado-bitacora-celular.png") });
        ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "en un celular la página no se corre de lado");
        ok(await pg.evaluate(() => [...document.querySelectorAll("#ep-decidir td button, #ep-fuera td button")].every((b) => b.getBoundingClientRect().right <= innerWidth)), "y los botones de decidir se ven enteros");
        await pg.screenshot({ path: path.join(os.tmpdir(), "encargado-pareo-celular.png"), fullPage: true });
        E.apagado = true;
        await pg.click("#ep-actualizar");
        await pg.waitForSelector("#sin-enlace:visible");
        ok(!(await pg.locator("#ep-suelta").isVisible()), "con el QR apagado se quita todo");
        igual("sin errores en la página", errores, []);
        await ctx.close();

        console.log("Los avisos en el celular:");
        const A = estado(), c3 = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 800 } });
        c3.setDefaultTimeout(8000);
        const LLAVE = Buffer.alloc(65, 4).toString("base64url");
        await c3.exposeFunction("__funcion", (f, b) => { const x = JSON.parse(b); if (x.action === "llave") { A.pedidos.push(x); return { body: { llave: LLAVE } }; } if (x.action === "aparato") { A.pedidos.push(x); return { body: { ok: true, llego: true } }; } return contestar(A, x); });
        await c3.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "text/javascript", body: "window.sb = { functions: { " + invocar + " }, auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } };" }));
        await c3.addInitScript(() => {
            let sus = null;
            const reg = { pushManager: { getSubscription: async () => sus, subscribe: async (o) => (sus = { endpoint: "https://fcm.googleapis.com/x", options: o, toJSON: () => ({ keys: { p256dh: "P", auth: "A" } }), unsubscribe: async () => { sus = null; } }) } };
            Object.defineProperty(navigator, "serviceWorker", { value: { getRegistration: async () => reg, ready: Promise.resolve(reg), register: async () => reg, addEventListener() {}, controller: null } });
            window.PushManager = function () {}; window.Notification = { permission: "default", requestPermission: async () => (window.Notification.permission = "granted") };
        });
        const pa = await c3.newPage();
        await pa.goto(BASE + "/centroamericano-encargado-pareo.html#" + TOKEN);
        await pa.waitForSelector("#ep-avisarme");
        ok(!A.pedidos.some((x) => x.action === "aparato"), "el permiso no se pide solo: hay que tocar el botón");
        await pa.click("#ep-avisarme");
        await pa.waitForFunction(() => /aviso de prueba/.test(document.getElementById("ep-avisos").textContent));
        igual("al encenderlos se guarda este aparato en su QR", (({ token, suscripcion }) => [token, suscripcion])(A.pedidos.find((x) => x.action === "aparato")), [TOKEN, { endpoint: "https://fcm.googleapis.com/x", p256dh: "P", auth: "A" }]);
        await pa.click("#ep-avisarme");
        await pa.waitForFunction(() => /Avisos apagados/.test(document.getElementById("ep-avisos").textContent));
        igual("y se pueden apagar", A.pedidos.filter((x) => x.action === "sin-aparato").map((x) => x.endpoint), ["https://fcm.googleapis.com/x"]);
        await c3.close();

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
        ok(await po.locator("#ep-avisos").count() === 0, "ahí no salen los avisos: son del celular de la persona de pareo");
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
