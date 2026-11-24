/* La pestaña «Examen» del Aula de Arbitraje (aula-arbitraje.html#examen), en
   el navegador, sin red (con la licencia destapada con
   CandadoHerramienta.liberar(), como verificar-aula-arbitraje-pagina.js).

   Lo que comprueba:
   - la pestaña y la tarjeta del examen del 215.º seminario («Empezar»);
   - el borrador: una respuesta queda guardada al recargar, y el contador
     dice cuántas partes van contestadas;
   - entregar con partes en blanco pide confirmar (Avisos, no confirm()) y,
     al aceptar, da la nota de inmediato: con una sola respuesta correcta,
     1 de 100 y «✗ No aprobado»;
   - contestado todo bien (la respuesta modelo de js/aula-arbitraje/examen.js,
     metida campo por campo como lo haría una persona): «Tu nota: 100 de 100»
     y «✓ Aprobado»; los campos quedan deshabilitados, cada parte dice
     «✓ Correcto», y la nota sigue al recargar;
   - con P-25 en 2496 (la respuesta de la clave original) y P-30 con un solo
     grupo bien: 98 de 100, la parte de P-25 dice la respuesta correcta
     (2492) y P-30 da 1 de 4, con el chip de «en parte»;
   - «Volver a hacer el examen» pide confirmar y deja el examen en blanco;
   - el contraste de las opciones corregidas (bien, mal) y de los chips, en
     claro y en oscuro (WCAG AA, 4,5:1), y que a 390 px no haya
     desplazamiento de lado; la página no da errores.
   Ver «El examen del seminario de árbitros» en docs/decisiones/juegos-y-torneos.md.

       node herramientas/verificar-todo.js aula-examen-pagina                */
"use strict";
const { chromium } = require("playwright");

const BASE = process.env.BASE_URL || "http://localhost:8777";
const URL = BASE + "/aula-arbitraje.html";
let fallos = 0;
function igual(nombre, hallado, esperado) {
    const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
    if (a === b) console.log("  ✓ " + nombre);
    else { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function abrir(ctx, hash, oscuro) {
    const p = await ctx.newPage();
    const errores = [];
    p.on("pageerror", (e) => errores.push(e.message));
    await p.addInitScript((o) => { try { localStorage.setItem("theme", o ? "dark" : "light"); } catch (e) { /* nada */ } }, !!oscuro);
    await p.goto(URL + (hash || ""), { waitUntil: "load" });
    await p.evaluate(() => window.CandadoHerramienta.liberar());
    await p.waitForFunction(() => document.getElementById("aula-vista").checkVisibility());
    return { p, errores };
}
async function recargar(p) {
    await p.reload({ waitUntil: "load" });
    await p.evaluate(() => window.CandadoHerramienta.liberar());
    await p.waitForFunction(() => document.getElementById("aula-vista").checkVisibility());
    await esperar(200);
}

/* Mete una respuesta en los campos, como una persona (por el valor de cada
   opción: en P-30 los jugadores se llaman «1», «2»…, y elegir por el texto
   tomaría otro). */
async function contestar(p, id, v) {
    const sel = '[name="ex-' + id + '"]';
    if (typeof v === "number") return p.check(sel + '[value="' + v + '"]');
    if (typeof v === "string") return p.fill(sel, v);
    const els = await p.$$(sel);
    if (Array.isArray(v)) {
        const tag = await els[0].evaluate((e) => e.tagName);
        if (tag === "SELECT") { for (let k = 0; k < els.length; k++) await els[k].selectOption({ value: String(v[k]) }); }
        else for (const i of v) await p.check(sel + '[value="' + i + '"]');
        return;
    }
    for (const e of els) {
        const d = await e.evaluate((x) => ({ m: x.dataset.m, l: x.dataset.l, bye: x.dataset.bye }));
        const y = d.bye ? v.bye : (v.mesas[Number(d.m)] || [])[Number(d.l)];
        await e.selectOption({ value: y == null ? "" : String(y) });
    }
}
async function confirmarAviso(p, texto) {
    const b = p.getByRole("button", { name: texto });
    await b.waitFor({ state: "visible", timeout: 5000 });
    await b.click();
    await esperar(300);
}

async function contrastes(p) {
    return p.evaluate(() => {
        function rgb(c) { const m = c.match(/[\d.]+/g).map(Number); return m; }
        function lum(c) { const [r, g, b] = rgb(c).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
        function razon(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        const out = {};
        [".aula-ex-op.ok", ".aula-ex-op.mal", ".aula-ex-nota-preg.ok", ".aula-ex-nota-preg.aviso", ".aula-ex-nota-preg.mal", ".aula-ex-fb .aula-fb.ok", ".aula-ex-fb .aula-fb.mal"].forEach((s) => {
            const el = document.querySelector(s);
            if (!el) { out[s] = "no está"; return; }
            const cs = getComputedStyle(el);
            let fondo = cs.backgroundColor, n = el;
            while (/rgba\(0, 0, 0, 0\)|transparent/.test(fondo) && n.parentElement) { n = n.parentElement; fondo = getComputedStyle(n).backgroundColor; }
            out[s] = razon(cs.color, fondo) >= 4.5 ? "ok" : razon(cs.color, fondo).toFixed(2);
        });
        return out;
    });
}

(async () => {
    const nav = await chromium.launch();
    const ctx = await nav.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" });

    console.log("\n=== La lista y el borrador ===");
    let { p, errores } = await abrir(ctx, "#examen");
    igual("la pestaña «Examen» está y queda marcada", await p.evaluate(() => { const a = document.querySelector('[data-aula-tab="examen"]'); return a && a.getAttribute("aria-current"); }), "page");
    igual("la tarjeta del 215.º seminario dice «Empezar»", (await p.textContent('a[href="#examen-seminario-215"]')).trim(), "Empezar");
    await p.click('a[href="#examen-seminario-215"]');
    await p.waitForSelector("#aula-ex-form");
    const modelo = await p.evaluate(() => window.AulaExamen.respuestaModelo(window.AULA_EXAMENES[0]));
    const total = Object.keys(modelo).length;
    await contestar(p, "p1-1a", modelo["p1-1a"]);
    igual("el contador cuenta la parte contestada", await p.textContent(".aula-ex-cuenta"), "Contestadas: 1 de " + total + " partes.");
    await recargar(p);
    igual("al recargar, la respuesta sigue marcada", await p.isChecked('[name="ex-p1-1a"][value="' + modelo["p1-1a"] + '"]'), true);

    console.log("\n=== Entregar con partes en blanco ===");
    await p.click("#aula-ex-entregar");
    await confirmarAviso(p, "Entregar así");
    igual("la nota sale de inmediato: 1 de 100", (await p.textContent("#aula-ex-nota-t")).trim(), "Tu nota: 1 de 100");
    igual("dice «✗ No aprobado», escrito", (await p.textContent(".aula-ex-nota .aula-chip")).trim(), "✗ No aprobado");
    igual("lo que quedó en blanco dice «Sin contestar»", (await p.textContent('[data-item="p1-1b"] .aula-fb b')).startsWith("✗ Sin contestar"), true);
    await p.click("#aula-ex-otra");
    await confirmarAviso(p, "Empezar de nuevo");
    igual("«Volver a hacer el examen» lo deja en blanco", [await p.textContent(".aula-ex-cuenta"), await p.isChecked('[name="ex-p1-1a"][value="' + modelo["p1-1a"] + '"]')], ["Contestadas: 0 de " + total + " partes.", false]);

    console.log("\n=== Todo bien ===");
    for (const [id, v] of Object.entries(modelo)) await contestar(p, id, v);
    igual("todas las partes contestadas", await p.textContent(".aula-ex-cuenta"), "Contestadas: " + total + " de " + total + " partes.");
    await p.click("#aula-ex-entregar");
    await p.waitForSelector("#aula-ex-nota-t");
    igual("«Tu nota: 100 de 100» y «✓ Aprobado»", [(await p.textContent("#aula-ex-nota-t")).trim(), (await p.textContent(".aula-ex-nota .aula-chip")).trim()], ["Tu nota: 100 de 100", "✓ Aprobado"]);
    igual("los campos quedan deshabilitados", await p.evaluate(() => [...document.querySelectorAll("#aula-ex-form input, #aula-ex-form select")].every((e) => e.disabled)), true);
    igual("cada parte dice «✓ Correcto»", await p.evaluate(() => [...document.querySelectorAll(".aula-ex-fb .aula-fb > p:first-child > b")].filter((b) => !b.textContent.startsWith("✓ Correcto")).length), 0);
    igual("la serie que termina en mate de P-20 A se ve", await p.evaluate(() => { const s = document.querySelector('[data-item="p20-a"] .aula-serie'); return !!s && s.checkVisibility(); }), true);
    await recargar(p);
    igual("al recargar, la nota sigue", (await p.textContent("#aula-ex-nota-t")).trim(), "Tu nota: 100 de 100");

    console.log("\n=== Respuestas a medias ===");
    await p.click("#aula-ex-otra");
    await confirmarAviso(p, "Empezar de nuevo");
    for (const [id, v] of Object.entries(modelo)) {
        if (id === "p25-c") await contestar(p, id, "2496");
        else if (id === "p30") await contestar(p, id, { mesas: [[1, 5], [3, 8], [2, 0], [6, 7], [9, 10], [4, 11]] });
        else await contestar(p, id, v);
    }
    await p.click("#aula-ex-entregar");
    await p.waitForSelector("#aula-ex-nota-t");
    igual("con P-25 en 2496 y P-30 con un grupo: 96 de 100", (await p.textContent("#aula-ex-nota-t")).trim(), "Tu nota: 96 de 100");
    igual("P-25 dice la respuesta correcta, 2492", (await p.textContent('[data-item="p25-c"] .aula-fb')).includes("Respuesta correcta: 2492"), true);
    igual("P-30: «Obtuviste 1 de 4», en parte", [(await p.textContent('[data-preg="P-30"] .aula-ex-nota-preg')).trim(), await p.getAttribute('[data-preg="P-30"] .aula-ex-nota-preg', "class")], ["Obtuviste 1 de 4", "aula-ex-nota-preg aula-chip aviso"]);
    // Para medir el contraste hacen falta una opción mal y una pregunta en 0: P-1 y P-37 con la equivocada.
    await p.evaluate(() => {
        const t = JSON.parse(localStorage.getItem("aula_arbitraje_examen_v1"));
        t["seminario-215"].resultado.respuestas["p1-1a"] = 0;
        t["seminario-215"].resultado.respuestas.p37 = 0;
        t["seminario-215"].resultado = Object.assign(window.AulaExamen.calificar(window.AULA_EXAMENES[0], t["seminario-215"].resultado.respuestas), { respuestas: t["seminario-215"].resultado.respuestas });
        localStorage.setItem("aula_arbitraje_examen_v1", JSON.stringify(t));
    });
    await recargar(p);
    const todoOk = (o) => Object.values(o).every((v) => v === "ok");
    const cl = await contrastes(p);
    igual("contraste en claro (opciones bien y mal, chips, recuadros)", todoOk(cl) ? "ok" : cl, "ok");
    const st = await p.evaluate(() => localStorage.getItem("aula_arbitraje_examen_v1"));
    await p.close();

    const os = await abrir(ctx, "#examen-seminario-215", true);
    await os.p.evaluate((s) => localStorage.setItem("aula_arbitraje_examen_v1", s), st);
    await recargar(os.p);
    const co = await contrastes(os.p);
    igual("contraste en oscuro", todoOk(co) ? "ok" : co, "ok");
    errores = errores.concat(os.errores);
    await os.p.close();

    console.log("\n=== Celular ===");
    const cel = await nav.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const c = await abrir(cel, "#examen-seminario-215");
    igual("a 390 px no hay desplazamiento de lado (examen sin entregar)", await c.p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await c.p.evaluate((s) => localStorage.setItem("aula_arbitraje_examen_v1", s), st);
    await recargar(c.p);
    igual("a 390 px no hay desplazamiento de lado (corregido)", await c.p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    errores = errores.concat(c.errores);

    igual("la página no da errores", errores, []);
    await nav.close();
    console.log(fallos ? "\n✗ " + fallos + " comprobación(es) fallaron." : "\n✓ La pestaña Examen del Aula funciona.");
    process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
