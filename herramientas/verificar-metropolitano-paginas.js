#!/usr/bin/env node
/* Verifica la barra para pasar de una página del Metropolitano 2026 a otra
 * (js/metropolitano-paginas.js):
 *   - cada página de la lista carga el script, y ninguna se queda fuera;
 *   - en cada una, con un doble de Supabase que no da permiso (la barra se ve
 *     igual), sale la barra con las veintitrés (las catorce internas, el portón —que no lleva la barra: ahí solo se escribe la placa—, el atajo a las redes de internet y las siete públicas, por grupos), la de hoy marcada con aria-current y
 *     sin enlace, y las otras veintidós como enlace;
 *   - se ve de verdad (getComputedStyle / checkVisibility), arriba de la página;
 *   - en el celular no deja barra de desplazamiento de lado.
 *
 * Ver «Pasar de una página del Metropolitano a otra» en
 * docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-paginas.js   (con el sitio en BASE_URL o en el 8777)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };

const modulo = fs.readFileSync(path.join(RAIZ, "js/metropolitano-paginas.js"), "utf8");
// Todas las de la barra, en su orden; las internas son las que la cargan
// (las públicas solo se enlazan, al final, en su grupo).
const TODAS = [...modulo.matchAll(/\["([a-z0-9-]+\.html(?:#[a-z]+)?)", "/g)].map((m) => m[1]);
const carga = (f) => fs.existsSync(path.join(RAIZ, f)) && fs.readFileSync(path.join(RAIZ, f), "utf8").includes('<script src="js/metropolitano-paginas.js" defer></script>');
const PAGINAS = TODAS.filter(carga);
// Un atajo a una vista de una página que ya está en la lista (…html#internet).
const ATAJOS = TODAS.filter((f) => f.includes("#"));
// Interna, pero sin la barra a propósito: en el portón la placa va primero.
const SIN_BARRA = ["metropolitano-porton.html"];
const PUBLICAS = TODAS.filter((f) => !carga(f) && !f.includes("#") && !SIN_BARRA.includes(f));
const GRUPOS = [...modulo.matchAll(/^ {4}\["([^"]+)", \[$/gm)].map((m) => m[1]);

console.log("\n=== La lista ===");
cierto("la barra lista las catorce páginas internas", PAGINAS.length === 14, PAGINAS);
cierto("el atajo a las redes de internet va a una página interna", ATAJOS.join() === "metropolitano-organizacion.html#internet" && PAGINAS.includes(ATAJOS[0].split("#")[0]), ATAJOS);
cierto("y al final las siete públicas, que existen y no llevan la barra", JSON.stringify(PUBLICAS) === JSON.stringify(["metropolitano-2026.html", "inscripcion-metropolitano.html", "metropolitano-pareos.html", "metropolitano-en-vivo.html", "metropolitano-avance.html", "metropolitano-alimentacion.html", "metropolitano-conferencias.html"]) && TODAS.slice(-7).join() === PUBLICAS.join() && PUBLICAS.every((f) => fs.existsSync(path.join(RAIZ, f))), PUBLICAS);
cierto("el portón está en la lista y no lleva la barra", SIN_BARRA.every((f) => TODAS.includes(f) && fs.existsSync(path.join(RAIZ, f)) && !carga(f)));
cierto("por grupos, en orden", JSON.stringify(GRUPOS) === JSON.stringify(["Inscripciones", "El día del torneo", "Organización", "Páginas públicas"]), GRUPOS);
const cargan = fs.readdirSync(RAIZ).filter((f) => f.endsWith(".html") && fs.readFileSync(path.join(RAIZ, f), "utf8").includes("js/metropolitano-paginas.js"));
cierto("y ninguna página que la carga falta en la lista", cargan.every((f) => PAGINAS.includes(f)), cargan);

(async () => {
  const nav = await chromium.launch();
  try {
    console.log("\n=== En cada página ===");
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    for (const pagina of PAGINAS) {
      const p = await ctx.newPage();
      await p.route("**/rest/v1/**", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "Sin permiso." }) }));
      await p.route("**/functions/v1/**", (r) => r.fulfill({ status: 403, contentType: "application/json", body: "{}" }));
      await p.goto(BASE + "/" + pagina);
      await p.locator("#metro-paginas").waitFor({ timeout: 10000 });
      const x = await p.evaluate(() => {
        const n = document.getElementById("metro-paginas");
        const items = [...n.querySelectorAll("li > *")];
        return {
          primero: document.getElementById("main-content").firstElementChild === n,
          visible: n.checkVisibility() && getComputedStyle(n).display !== "none",
          n: items.length,
          actual: items.filter((e) => e.getAttribute("aria-current") === "page").map((e) => [e.tagName, e.textContent.trim(), e.hasAttribute("href")]),
          enlaces: items.filter((e) => e.tagName === "A").map((e) => e.getAttribute("href")),
          grupos: [...n.querySelectorAll("section")].map((g) => [g.getAttribute("aria-labelledby") && (document.getElementById(g.getAttribute("aria-labelledby")) || {}).textContent, g.querySelectorAll("li").length]),
          fondoActual: (() => { const e = n.querySelector('[aria-current="page"]'); return e ? getComputedStyle(e).backgroundColor : ""; })(),
        };
      });
      const otras = TODAS.filter((q) => q !== pagina);
      cierto(pagina + ": la barra arriba, a la vista, con las veintitrés por grupos; la de hoy marcada y sin enlace, las otras veintidós enlazadas",
        x.primero && x.visible && x.n === 23 && x.actual.length === 1 && x.actual[0][0] === "SPAN" && !x.actual[0][2]
          && JSON.stringify(x.enlaces) === JSON.stringify(otras) && x.fondoActual === "rgb(29, 19, 77)"
          && JSON.stringify(x.grupos) === JSON.stringify([["Inscripciones", 4], ["El día del torneo", 6], ["Organización", 6], ["Páginas públicas", 7]]), x);
      await p.close();
    }
    const m = await nav.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: "block" });
    const c = await m.newPage();
    await c.route("**/rest/v1/**", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501" }) }));
    await c.goto(BASE + "/metropolitano-pareo.html");
    await c.locator("#metro-paginas").waitFor({ timeout: 10000 });
    cierto("en el celular, sin barra de desplazamiento de lado", await c.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await m.close();
  } finally {
    await nav.close();
  }
  console.log(fallas ? `\n✗ ${fallas} falla(s).` : "\n✓ Todo bien.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
