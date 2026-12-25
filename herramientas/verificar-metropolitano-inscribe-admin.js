#!/usr/bin/env node
/* Administración inscribe en el Metropolitano 2026 después del cierre, sin el
   30 % de recargo (pedido del dueño, 23/12/2026). Que se rompa no da ningún
   error: el formulario le diría «ya cerró» solo a quien administra, o le
   abriría los clásicos a todo el mundo.

   1. La migración: el plazo se abre SOLO con soy_admin(), envuelto en coalesce.
   2. La página, con la base doblada por la red, entre el 23 y el 27 de diciembre:
      sin sesión y con una cuenta cualquiera sigue cerrada; a administración se
      le abre, con el precio de siempre y sin un blitz que no eligió.
   Ver «Administración entra siempre» en docs/decisiones/cuentas-y-formularios.md.

   Uso:  node herramientas/verificar-todo.js metropolitano-inscribe-admin     */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallos = 0;
const cierto = (n, x, d) => { if (x) console.log("  ✓ " + n); else { fallos += 1; console.log("  ✗ " + n + (d === undefined ? "" : "  →  " + JSON.stringify(d))); } };

console.log("1. La base");
const MIG = path.join(__dirname, "..", "supabase", "migraciones");
const archivo = fs.readdirSync(MIG).find((f) => /_metropolitano_administracion_inscribe_siempre\.sql$/.test(f));
const sql = archivo ? fs.readFileSync(path.join(MIG, archivo), "utf8").replace(/\r/g, "") : "";
const ADM = "coalesce\\(\\(select public\\.soy_admin\\(\\)\\), false\\)";
cierto("los clásicos: cerrados salvo para administración", new RegExp("timestamptz '2026-12-21 16:00:00-06'\\s+and not " + ADM + " then").test(sql));
cierto("el formulario entero: igual, desde el 27", new RegExp("hoy > date '2026-12-26' and not " + ADM + " then").test(sql));
cierto("los archivos y los códigos (metropolitano_recibe): igual", new RegExp("<= date '2026-12-26'\\s+or " + ADM + ";").test(sql));
cierto("lo que inscribe administración entra aceptado; lo de los demás, no", new RegExp("if " + ADM + " then\\s+new\\.aceptada := true;[\\s\\S]*else\\s+new\\.aceptada := false;").test(sql));

const SOFIA = { fideId: "6400777", nombre: "Vargas Mena, Sofia", titulo: "", fed: "GUA", sexo: "w", nacimiento: 1995, estandar: 1500, rapido: null, blitz: null };
(async () => {
  console.log("2. La página");
  const nav = await chromium.launch();
  try {
    async function abrir(dia, quien, q = "?todo=1", elo = SOFIA.estandar) {
      const ctx = await nav.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" });
      const p = await ctx.newPage(), errores = [];
      p.on("pageerror", (e) => errores.push(e.message));
      await p.addInitScript(([d, conSesion]) => {
        const R = Date, c = new R(d + "T10:00:00-06:00").getTime() - R.now();
        window.Date = class extends R { constructor(...x) { if (x.length) super(...x); else super(R.now() + c); } static now() { return R.now() + c; } };
        if (conSesion) localStorage.setItem("sb-bgtijpimpcokxatxxbki-auth-token", JSON.stringify({ access_token: "x", refresh_token: "x", token_type: "bearer", expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated" } }));
      }, [dia, !!quien]);
      const json = (r, x) => r.fulfill({ contentType: "application/json", body: JSON.stringify(x) });
      // Lo que no tiene su doble contesta vacío: ningún pedido llega a la base real.
      await p.route(/supabase\.co\//, (r) => json(r, null));
      await p.route("**/rest/v1/rpc/soy_admin", (r) => json(r, quien === "admin"));
      await p.route("**/rest/v1/rpc/fide_buscar", (r) => json(r, { periodo: "2026-12", filas: [{ ...SOFIA, estandar: elo }], hayMas: false }));
      await p.route("**/rest/v1/rpc/metropolitano_menu_ver", (r) => json(r, []));
      // El servidor de prueba rechaza conexiones si se le llena la cola: sin un script, se vuelve a cargar.
      let sinScript = false;
      p.on("requestfailed", (r) => { if (/\.js(\?|$)/.test(r.url()) && /REFUSED|RESET/.test((r.failure() || {}).errorText || "")) sinScript = true; });
      for (let i = 0; i < 4; i += 1) {
        sinScript = false; errores.length = 0;
        await p.goto(BASE + "/inscripcion-metropolitano.html" + q);
        await p.waitForLoadState("networkidle");
        if (!sinScript) break;
      }
      return { p, ctx, errores };
    }
    const clasicos = (p) => p.locator('[name="p1-clasico"]').evaluateAll((rs) => rs.map((r) => (r.value || "-") + (r.disabled ? "×" : "")).join(" "));
    const elegirSofia = async (p) => {
      await p.locator('input[name="p1-origen"][value="fuera"]').check();
      await p.locator("[data-buscar]").first().fill("6400777");
      await p.locator("[data-elegido]:not(.hidden)").first().waitFor({ timeout: 8000 });
    };
    // Cada caso es una página aparte: de a dos a la vez, para no saturar el servidor de prueba.
    const casos = [
      async () => {
        const { p, ctx } = await abrir("2026-12-27", null);
        cierto("el 27, sin sesión: cerrado", await p.isVisible("#cerrado") && !(await p.isVisible("#formulario"))); await ctx.close();
      },
      async () => {
        const { p, ctx } = await abrir("2026-12-27", "alumno");
        cierto("el 27, con una cuenta que no administra: cerrado", await p.isVisible("#cerrado") && !(await p.isVisible("#formulario"))); await ctx.close();
      },
      async () => {
        const { p, ctx } = await abrir("2026-12-25", "alumno");
        await elegirSofia(p);
        cierto("el 25, sin administrar: solo el blitz", (await clasicos(p)) === "A× B× U14× -" && await p.isChecked("[data-blitz]"), await clasicos(p)); await ctx.close();
      },
      async () => {
        const { p, ctx } = await abrir("2026-12-24", "alumno", "?todo=1", 2000);
        const aviso = await p.textContent("#aviso-plazo");
        cierto("el 24, sin administrar: el aviso dice que solo el A, hasta las 11:00 p. m.", /24 de diciembre.*Metropolitano A, hasta las 11:00 p\. m\..*El B y el U14 ya cerraron/.test(aviso), aviso);
        await elegirSofia(p);
        cierto("y con 2000 de Elo se puede elegir el A, y nada más", (await clasicos(p)) === "A B× U14× -", await clasicos(p));
        await p.locator('[name="p1-clasico"][value="A"]').check();
        const texto = await p.locator("#total").innerText();
        cierto("con el 30 %: $97.50", /\$97\.50/.test(texto), texto);
        await ctx.close();
      },
      ...["2026-12-23", "2026-12-27"].map((dia) => async () => {
        const { p, ctx, errores } = await abrir(dia, "admin");
        await p.waitForFunction(() => /porque administras/.test(document.getElementById("aviso-plazo").textContent), null, { timeout: 8000 }).catch(() => {});
        cierto(dia + ", administración: abierto, y dice por qué", await p.isVisible("#formulario") && !(await p.isVisible("#cerrado")) && /sin el recargo/.test(await p.textContent("#aviso-plazo")), await p.textContent("#aviso-plazo"));
        cierto(dia + ": hay una sola tarjeta", (await p.locator("#personas > section").count()) === 1);
        await elegirSofia(p);
        cierto(dia + ": el B se puede elegir; el A sigue pidiendo su Elo", /^A× B U14× -$/.test(await clasicos(p)), await clasicos(p));
        cierto(dia + ": el blitz no queda marcado sin elegirlo", !(await p.isChecked("[data-blitz]")));
        await p.locator('[name="p1-clasico"][value="B"]').check();
        const texto = await p.locator("#total").innerText();
        cierto(dia + ": el B a $45, sin el 30 %", /\$45\.00/.test(texto) && !/\$58\.50|tardía/.test(texto), texto);
        cierto(dia + ": sin errores de JavaScript", !errores.length, errores);
        if (process.env.FOTOS) await p.screenshot({ path: path.join(process.env.FOTOS, "inscribe-admin-" + dia + ".png"), fullPage: true });
        await ctx.close();
      }),
      ...["en", "fr"].map((l) => async () => {
        const { p, ctx } = await abrir("2026-12-27", "admin", "?todo=1&lang=" + l);
        await p.waitForFunction((x) => document.documentElement.lang === x, l).catch(() => {});
        await p.waitForTimeout(300);
        cierto("el aviso, traducido (" + l + ")", /30 %/.test(await p.textContent("#aviso-plazo")) && !/plazos/.test(await p.textContent("#aviso-plazo")), await p.textContent("#aviso-plazo"));
        await ctx.close();
      }),
    ];
    const turno = async () => { while (casos.length) await casos.shift()(); };
    await Promise.all([turno(), turno()]);
  } finally { await nav.close(); }
  console.log(fallos ? `\n${fallos} comprobación(es) fallaron.` : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
