#!/usr/bin/env node
/* Los latidos de presencia escriben una vez por minuto, no cada 20 s, y el
 * tiempo contado no cambia.
 *
 * Cada toque de class_presence_log (la clase en vivo) y platform_activity_log
 * (ejercicios y entrenamiento) es una escritura que Realtime tiene que leer, y
 * eran de lo que más se escribía en la base. Desde el 21/11/2026 se escribe
 * una vez por minuto. Lo que se rompe callado si alguien lo toca:
 *   · que vuelva a escribir cada 20 s (nadie lo nota, solo la base);
 *   · que el PRIMER toque deje de llegar a los 20 s: minutos_por_tramos() le
 *     da 20 s a la fila que nunca se tocó, y una fila de 50 s sin tocar
 *     contaría 20;
 *   · que al quedar inactiva o al ocultarse la pestaña no se cierre la fila
 *     con un último toque: se perdería hasta un minuto en cada tramo.
 *
 * Corre js/tiempo-plataforma.js con un reloj de mentira y cuenta lo que manda.
 * No necesita navegador ni red. */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const RAIZ = path.resolve(__dirname, "..");
let fallos = 0;
function cierto(txt, ok, detalle) {
  console.log((ok ? "  ✓ " : "  ✗ ") + txt + (detalle !== undefined ? ": " + JSON.stringify(detalle) : ""));
  if (!ok) fallos += 1;
}

/* Arma la página de mentira: reloj que avanza a mano, el setInterval que se
   llama a mano y un sb que anota lo que se escribe (con la hora del reloj). */
function montar() {
  let ahora = 1_000_000;
  const escrituras = [];
  const oyentes = {};
  const intervalos = [];
  const doc = {
    readyState: "complete", visibilityState: "visible",
    currentScript: { getAttribute: () => "mates" },
    addEventListener: (ev, fn) => { (oyentes[ev] = oyentes[ev] || []).push(fn); },
  };
  const FakeDate = class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(ahora); }
    static now() { return ahora; }
  };
  const sb = {
    auth: { getSession: async () => ({ data: { session: { user: { id: "u-1" } } } }) },
    from: () => ({
      insert: () => { escrituras.push({ t: ahora, que: "abre" }); return { select: () => ({ single: async () => ({ data: { id: "r" + escrituras.length }, error: null }) }) }; },
      update: () => ({ eq: async (_c, id) => { escrituras.push({ t: ahora, que: "toca", id }); return { error: null }; } }),
    }),
  };
  vm.runInNewContext(fs.readFileSync(path.join(RAIZ, "js/tiempo-plataforma.js"), "utf8"), {
    document: doc, window: { location: { pathname: "/entreno/mates.html" } }, sb, Date: FakeDate,
    setInterval: (fn, ms) => { intervalos.push({ fn, ms }); return intervalos.length; },
  });
  const esperar = () => new Promise((r) => setTimeout(r, 5));
  return {
    escrituras, intervalos, doc, esperar,
    async avanzar(ms) { // corre el reloj y dispara el intervalo cada vez que le toca
      const paso = intervalos[0].ms;
      for (let t = 0; t < ms; t += paso) { ahora += paso; await intervalos[0].fn(); await esperar(); }
    },
    tocarPagina() { (oyentes.mousemove || []).forEach((fn) => fn()); },
    async ocultar() { doc.visibilityState = "hidden"; for (const fn of oyentes.visibilitychange || []) await fn(); await esperar(); },
    get ahora() { return ahora; },
  };
}

(async () => {
  console.log("-- Ejercicios (js/tiempo-plataforma.js)");

  // 1) Cinco minutos activa, tocando la página todo el tiempo.
  let p = montar();
  await p.esperar(); await p.esperar();
  cierto("mira cada 20 s", p.intervalos.length === 1 && p.intervalos[0].ms === 20000, p.intervalos.map((i) => i.ms));
  const inicio = p.ahora;
  for (let i = 0; i < 15; i++) { p.tocarPagina(); await p.avanzar(20000); }
  const toques = p.escrituras.filter((e) => e.que === "toca").map((e) => (e.t - inicio) / 1000);
  cierto("abre la fila una sola vez", p.escrituras.filter((e) => e.que === "abre").length === 1);
  cierto("el primer toque llega a los 20 s (minutos_por_tramos le da 20 s a la fila sin tocar)", toques[0] === 20, toques);
  cierto("después, uno por minuto: 5 escrituras en 5 minutos, no 15", toques.length === 5 && toques.every((t, i) => i === 0 || t - toques[i - 1] === 60), toques);

  // 2) Deja de tocar la página: la fila se cierra con un último toque y ya no se escribe más.
  p = montar();
  await p.esperar(); await p.esperar();
  const ini2 = p.ahora;
  p.tocarPagina();
  await p.avanzar(200000);
  const t2 = p.escrituras.filter((e) => e.que === "toca").map((e) => (e.t - ini2) / 1000);
  const ultimo = t2[t2.length - 1];
  cierto("al quedar inactiva se cierra con un último toque, a menos de 20 s del corte (60 s sin tocar)", ultimo >= 60 && ultimo < 80 + 0.001, t2);
  cierto("y después no se escribe nada más", p.escrituras.filter((e) => e.t > ini2 + 80000).length === 0, p.escrituras.length);

  // 3) Oculta la pestaña: un último toque en ese momento.
  p = montar();
  await p.esperar(); await p.esperar();
  p.tocarPagina(); await p.avanzar(40000);
  const antes = p.escrituras.length;
  await p.ocultar();
  const ult = p.escrituras[p.escrituras.length - 1];
  cierto("al ocultar la pestaña, la fila se cierra con un toque en ese momento", p.escrituras.length === antes + 1 && ult.que === "toca" && ult.t === p.ahora, p.escrituras.slice(antes));

  console.log("-- La clase en vivo (js/sesion.js)");
  const ses = fs.readFileSync(path.join(RAIZ, "js/sesion.js"), "utf8");
  cierto("el latido de la clase es uno por minuto", /PRESENCIA_LATIDO_MS\s*=\s*60000/.test(ses) && /setInterval\(touchPresenceLog,\s*PRESENCIA_LATIDO_MS\)/.test(ses));
  cierto("con el primero a los 20 s", /PRESENCIA_PRIMER_LATIDO_MS\s*=\s*20000/.test(ses) && /setTimeout\(touchPresenceLog,\s*PRESENCIA_PRIMER_LATIDO_MS\)/.test(ses));
  cierto("y un último toque al cerrar la pestaña", /addEventListener\("pagehide",[\s\S]{0,40}touchPresenceLog/.test(ses));
  cierto("ya no queda el latido de 20 s", !/setInterval\(touchPresenceLog,\s*20000\)/.test(ses));

  console.log("-- La base cuenta 20 s para la fila sin tocar");
  const migs = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).filter((f) => f.endsWith(".sql")).sort();
  const conFuncion = migs.filter((f) => /function\s+public\.minutos_por_tramos/i.test(fs.readFileSync(path.join(RAIZ, "supabase/migraciones", f), "utf8")));
  const ultimaMig = conFuncion.length ? fs.readFileSync(path.join(RAIZ, "supabase/migraciones", conFuncion[conFuncion.length - 1]), "utf8") : "";
  cierto("minutos_por_tramos() sigue dándole 20 s (si cambia, cambia el primer toque también)", /joined_at \+ interval '20 seconds'/.test(ultimaMig), conFuncion[conFuncion.length - 1]);

  console.log(fallos ? `\n${fallos} fallo(s)` : "\nTodo bien: los latidos escriben una vez por minuto y el tiempo contado no cambia.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
