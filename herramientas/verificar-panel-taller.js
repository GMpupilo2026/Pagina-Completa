/* El panel de taller: en una academia con panel de taller (el taller del MEP),
 * el alumno ve el calendario de clases en lugar de «Hoy te toca» y de la
 * invitación al diagnóstico.
 *
 * Lo que se rompe acá se rompe callado:
 *
 *  - «Hoy te toca» vuelve a salir (o el calendario no sale) y el asesor ve
 *    metas de ejercicios que no son para él, sin ningún error.
 *  - El calendario sale en el panel de todos los alumnos, o «Hoy te toca»
 *    desaparece para quien no es de un taller.
 *  - Una sesión que ya pasó sigue en la lista, la hora se lee mal («12:00 p. m.»
 *    en lugar de «12:00 m. d.», «a. m..») o se parte a la mitad en el celular.
 *  - Lo que pide el profe (una tarea) deja de salir junto con el diagnóstico.
 *  - «Entrar a la sesión» del renglón de hoy lleva al tablero sin clase
 *    abierta (una pantalla vacía), o no se destapa cuando el profe la abre;
 *    o sale en las sesiones de otro día.
 *  - Cualquiera enciende el panel de taller desde la consola: solo la función
 *    lo cambia, y solo para quien administra o supervisa esa academia.
 *  - La grabación de una sesión no sale, sale para quien no es de esa clase
 *    (el id del video no listado es la llave), carga YouTube aunque nadie la
 *    pida, o sigue sonando escondida después de cerrarla.
 *  - Lo que vio de una grabación se cuenta mal: suma lo que adelantó o lo que
 *    repitió, le cree a un mensaje que no es del reproductor, se pierde si no
 *    había red, o se le muestra el avance de otra persona.
 *  - La presentación de una sesión no sale junto a su grabación, sale la de
 *    otra sesión (o la de este curso en otro taller con «Sesión II»), sale la
 *    de una sesión que todavía no se dio, o se rompe todo sin acceso al curso.
 *
 * Lo de la base se mira leyendo supabase/ (sin red ni base); se comprobó además
 * impersonando roles en SQL (ver «El panel de taller» y «Las grabaciones de
 * las sesiones» en docs/decisiones/paneles.md). En el navegador se abre clases.html con el doble.
 * La casilla de academias.html la prueba verificar-academias.js.
 *
 *   python3 -m http.server 8777     (desde la raíz del sitio)
 *   node herramientas/verificar-panel-taller.js
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = typeof hallado === "object" ? JSON.stringify(hallado) : String(hallado);
  const b = typeof esperado === "object" ? JSON.stringify(esperado) : String(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + a);
}
function cierto(nombre, cond, detalle) {
  if (cond) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + (detalle ? "\n      " + detalle : "")); fallos += 1; }
}

/* ==================================================================
   1. Sin navegador: la base y las páginas
   ================================================================== */
function pruebaBase() {
  console.log("=== La base (supabase/migraciones) ===");
  const dir = path.join(RAIZ, "supabase", "migraciones");
  const sql = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
  cierto("academias.panel_taller arranca apagado",
    /alter\s+table\s+public\.academias\s+add\s+column\s+panel_taller\s+boolean\s+not\s+null\s+default\s+false/i.test(sql));
  cierto("mi_panel_taller() contesta solo sobre quien pregunta, con auth.uid() envuelto",
    /function\s+public\.mi_panel_taller\(\)[\s\S]{0,400}security\s+definer[\s\S]{0,400}am\.persona_id\s*=\s*\(select\s+auth\.uid\(\)\)/i.test(sql));
  cierto("y se le quita el execute a public y anon",
    /revoke\s+execute\s+on\s+function\s+public\.mi_panel_taller\(\)\s+from\s+public,\s*anon/i.test(sql));
  cierto("academia_panel_taller() exige administrar o supervisar esa academia, con coalesce",
    /academia_panel_taller[\s\S]{0,600}if\s+not\s+coalesce\(\s*public\.soy_admin\(\)\s+or\s+public\.supervisa_academia\(p_id\)\s*,\s*false\s*\)/i.test(sql));
  cierto("y se le quita el execute a public y anon",
    /revoke\s+execute\s+on\s+function\s+public\.academia_panel_taller\(uuid,\s*boolean\)\s+from\s+public,\s*anon/i.test(sql));

  console.log("\n=== Las grabaciones (supabase/migraciones) ===");
  cierto("grabaciones_clase es de una ocurrencia (horario + fecha), con el id del video validado",
    /create\s+table\s+public\.grabaciones_clase[\s\S]{0,400}youtube_id\s+text\s+not\s+null\s+check\s+\(youtube_id\s+~\s+'\^\[A-Za-z0-9_-\]\{11\}\$'\)[\s\S]{0,300}primary\s+key\s+\(horario_id,\s*fecha\)/i.test(sql));
  cierto("la tabla no tiene política de escritura: la escribe la función",
    !/create\s+policy\s+\w+\s+on\s+public\.grabaciones_clase\s+for\s+(insert|update|delete|all)/i.test(sql));
  cierto("mis_grabaciones() le da al alumno solo las de sus clases, con auth.uid() envuelto",
    /function\s+public\.mis_grabaciones\(\)[\s\S]{0,900}interno\.horarios_del_alumno\(\(select\s+auth\.uid\(\)\)\)/i.test(sql));
  cierto("la regla de «a quién le toca esta clase» está una sola vez: mis_clases_proximas() y mi_proxima_clase() también la usan",
    ["mis_clases_proximas", "mi_proxima_clase"].every((f) => {
      const ultima = sql.lastIndexOf("function public." + f + "(");
      return ultima > 0 && /interno\.horarios_del_alumno\(/.test(sql.slice(ultima, ultima + 1500));
    }));
  cierto("grabacion_clase_poner() exige ser el profe de esa clase o administrar, con coalesce",
    /grabacion_clase_poner[\s\S]{0,700}if\s+not\s+coalesce\(\s*public\.soy_admin\(\)\s+or\s+\(v_profesor\s+is\s+not\s+null\s+and\s+v_profesor\s+=\s+\(select\s+auth\.uid\(\)\)\)\s*,\s*false\s*\)/i.test(sql));
  cierto("a las dos se les quita el execute a public y anon",
    /revoke\s+execute\s+on\s+function\s+public\.mis_grabaciones\(\)\s+from\s+public,\s*anon/i.test(sql)
    && /revoke\s+execute\s+on\s+function\s+public\.grabacion_clase_poner\(uuid,\s*date,\s*text,\s*text,\s*integer\)\s+from\s+public,\s*anon/i.test(sql));
  cierto("la grabación lleva su tema y su duración, y mis_grabaciones() los devuelve",
    /add\s+column\s+tema\s+text[\s\S]{0,200}add\s+column\s+duracion_seg\s+integer/i.test(sql)
    && /function\s+public\.mis_grabaciones\(\)\s+returns\s+table\([^)]*tema\s+text,\s*duracion_seg\s+integer\)/i.test(sql));
  cierto("las dos funciones viejas quedaron apartadas y sin permiso para nadie",
    /revoke\s+execute\s+on\s+function\s+public\.mis_grabaciones_apartada\(\)\s+from\s+public,\s*anon,\s*authenticated/i.test(sql)
    && /revoke\s+execute\s+on\s+function\s+public\.grabacion_clase_poner_apartada\(uuid,\s*date,\s*text\)\s+from\s+public,\s*anon,\s*authenticated/i.test(sql));
  cierto("y interno.horarios_del_alumno() no se le abre a nadie",
    /revoke\s+execute\s+on\s+function\s+interno\.horarios_del_alumno\(uuid\)\s+from\s+public,\s*anon,\s*authenticated/i.test(sql));

  console.log("\n=== Cuánto vio cada uno (supabase/migraciones) ===");
  cierto("grabaciones_vistas guarda los tramos vistos, y el total sale de ellos (columna generada)",
    /create\s+table\s+public\.grabaciones_vistas[\s\S]{0,400}vistos\s+int4multirange\s+not\s+null[\s\S]{0,120}visto_seg\s+integer\s+not\s+null\s+generated\s+always\s+as\s+\(interno\.segundos_vistos\(vistos\)\)\s+stored/i.test(sql));
  cierto("es de una grabación (se va con ella) y de una persona (se va con su cuenta)",
    /create\s+table\s+public\.grabaciones_vistas[\s\S]{0,200}persona_id\s+uuid\s+not\s+null\s+references\s+public\.profiles\(id\)\s+on\s+delete\s+cascade[\s\S]{0,500}references\s+public\.grabaciones_clase\(horario_id,\s*fecha\)\s+on\s+delete\s+cascade/i.test(sql));
  cierto("la tabla no tiene política de escritura: la escribe la función",
    !/create\s+policy\s+\w+\s+on\s+public\.grabaciones_vistas\s+for\s+(insert|update|delete|all)/i.test(sql)
    && /revoke\s+all\s+on\s+public\.grabaciones_vistas\s+from\s+public,\s*anon,\s*authenticated;\s*grant\s+select\s+on\s+public\.grabaciones_vistas\s+to\s+authenticated/i.test(sql));
  cierto("la leen la persona, quien administra y el profe de la clase, con auth.uid() envuelto",
    /create\s+policy\s+grabaciones_vistas_ver[\s\S]{0,120}persona_id\s*=\s*\(select\s+auth\.uid\(\)\)\s+or\s+\(select\s+public\.soy_admin\(\)\)\s+or\s+horario_id\s+in\s+\(select\s+h\.id\s+from\s+public\.horario_clases\s+h\s+where\s+h\.profesor_id\s*=\s*\(select\s+auth\.uid\(\)\)\)/i.test(sql));
  cierto("grabacion_vista_anotar() solo anota en una clase de quien llama, con coalesce",
    /function\s+public\.grabacion_vista_anotar[\s\S]{0,600}if\s+not\s+coalesce\(v_yo\s+is\s+not\s+null\s+and\s+p_horario\s+in\s+\(select\s+interno\.horarios_del_alumno\(v_yo\)\),\s*false\)/i.test(sql));
  cierto("y no deja anotar más video del que da el tiempo para verlo",
    /function\s+public\.grabacion_vista_anotar[\s\S]{0,3000}2\s*\*\s*extract\(epoch\s+from\s+\(now\(\)\s*-\s*v_ultima\)\)[\s\S]{0,300}más\s+video\s+del\s+que\s+da\s+el\s+tiempo/i.test(sql));
  cierto("a las dos funciones nuevas se les quita el execute a public y anon",
    /revoke\s+execute\s+on\s+function\s+public\.grabacion_vista_anotar\(uuid,\s*date,\s*jsonb\)\s+from\s+public,\s*anon/i.test(sql)
    && /revoke\s+execute\s+on\s+function\s+public\.asesores_grabaciones\(text\)\s+from\s+public,\s*anon/i.test(sql));
  cierto("asesores_grabaciones() le da todo a quien administra y a cualquier otro solo lo suyo, con coalesce",
    /function\s+public\.asesores_grabaciones[\s\S]{0,900}coalesce\(public\.soy_admin\(\)\s+or\s+ct\.persona_id\s*=\s*\(select\s+auth\.uid\(\)\),\s*false\)/i.test(sql));

  console.log("\n=== Una sesión en varias partes (supabase/migraciones) ===");
  // La última definición de cada función es la que vale.
  const ultima = (f) => {
    const todas = [...sql.matchAll(new RegExp("create\\s+(?:or\\s+replace\\s+)?function\\s+public\\." + f + "\\(", "gi"))];
    return todas.length ? sql.slice(todas[todas.length - 1].index, todas[todas.length - 1].index + 6000) : "";
  };
  cierto("la grabación lleva su parte, de 1 a 9 y 1 por omisión (lo de antes queda como la parte 1)",
    /alter\s+table\s+public\.grabaciones_clase\s+add\s+column\s+parte\s+smallint\s+not\s+null\s+default\s+1\s+check\s+\(parte\s+between\s+1\s+and\s+9\)/i.test(sql));
  cierto("la llave es (horario, fecha, parte), también en lo que vio y en lo que contestó",
    /grabaciones_clase\s+add\s+primary\s+key\s+\(horario_id,\s*fecha,\s*parte\)/i.test(sql)
    && /grabaciones_vistas\s+add\s+primary\s+key\s+\(horario_id,\s*fecha,\s*parte,\s*persona_id\)/i.test(sql)
    && /grabacion_respuestas\s+add\s+primary\s+key\s+\(horario_id,\s*fecha,\s*parte,\s*persona_id,\s*n\)/i.test(sql));
  cierto("y lo que vio y contestó se va con SU parte (llave foránea de tres columnas)",
    ["grabaciones_vistas", "grabacion_respuestas"].every((t) => new RegExp("alter\\s+table\\s+public\\." + t + "\\s+add\\s+foreign\\s+key\\s+\\(horario_id,\\s*fecha,\\s*parte\\)\\s+references\\s+public\\.grabaciones_clase\\(horario_id,\\s*fecha,\\s*parte\\)\\s+on\\s+delete\\s+cascade", "i").test(sql)));
  const APARTADAS2 = ["mis_grabaciones()", "grabacion_clase_poner(uuid, date, text, text, integer)",
    "grabacion_vista_anotar(uuid, date, jsonb)", "grabacion_pregunta_responder(uuid, date, integer, integer)", "asesores_grabaciones(text)", "asesores_preguntas_video(text)"];
  cierto("las seis de antes quedaron apartadas y sin permiso para nadie",
    APARTADAS2.every((f) => {
      const nombre = f.slice(0, f.indexOf("(")), args = f.slice(f.indexOf("("));
      const esc = (s) => s.replace(/[()]/g, "\\$&").replace(/,\s*/g, ",\\s*");
      return new RegExp("revoke\\s+execute\\s+on\\s+function\\s+public\\." + nombre + "_apartada2" + esc(args) + "\\s+from\\s+public,\\s*anon,\\s*authenticated", "i").test(sql);
    }));
  cierto("las nuevas piden la parte (1 si no viene) y se les quita el execute a public y anon",
    [["grabacion_clase_poner", "uuid, date, text, text, integer, integer"], ["grabacion_vista_anotar", "uuid, date, jsonb, integer"],
      ["grabacion_pregunta_responder", "uuid, date, integer, integer, integer"]].every(([f, args]) =>
      /p_parte\s+integer\s+default\s+1\)/i.test(ultima(f).slice(0, 300))
      && new RegExp("revoke\\s+execute\\s+on\\s+function\\s+public\\." + f + "\\(" + args.replace(/,\s*/g, ",\\s*") + "\\)\\s+from\\s+public,\\s*anon", "i").test(sql)));
  cierto("y siguen pidiendo permiso como antes, con coalesce",
    /if\s+not\s+coalesce\(\s*public\.soy_admin\(\)\s+or\s+\(v_profesor\s+is\s+not\s+null\s+and\s+v_profesor\s+=\s+\(select\s+auth\.uid\(\)\)\)\s*,\s*false\s*\)/i.test(ultima("grabacion_clase_poner"))
    && /if\s+not\s+coalesce\(v_yo\s+is\s+not\s+null\s+and\s+p_horario\s+in\s+\(select\s+interno\.horarios_del_alumno\(v_yo\)\),\s*false\)/i.test(ultima("grabacion_vista_anotar"))
    && /coalesce\(v_yo\s+is\s+not\s+null\s+and\s+p_horario\s+in\s+\(select\s+interno\.horarios_del_alumno\(v_yo\)\),\s*false\)/i.test(ultima("grabacion_pregunta_responder"))
    && ["asesores_grabaciones", "asesores_preguntas_video"].every((f) => /coalesce\(public\.soy_admin\(\)\s+or\s+ct\.persona_id\s*=\s*\(select\s+auth\.uid\(\)\),\s*false\)/i.test(ultima(f)))
    && /interno\.horarios_del_alumno\(\(select\s+auth\.uid\(\)\)\)/i.test(ultima("mis_grabaciones")));
  cierto("cada una busca SU parte, no la primera que encuentre",
    /and\s+g\.parte\s*=\s*v_parte/i.test(ultima("grabacion_clase_poner"))
    && /and\s+v\.parte\s*=\s*p_parte/i.test(ultima("grabacion_vista_anotar"))
    && /and\s+g\.parte\s*=\s*p_parte/i.test(ultima("grabacion_pregunta_responder"))
    && /v\.parte\s*=\s*gr\.parte/i.test(ultima("asesores_grabaciones"))
    && /r\.parte\s*=\s*gr\.parte/i.test(ultima("asesores_preguntas_video"))
    && /returns\s+table\([^)]*fecha\s+date,\s*parte\s+smallint/i.test(ultima("mis_grabaciones")));

  console.log("\n=== Los tramos sin clase (supabase/migraciones) ===");
  cierto("la grabación guarda sus tramos sin clase (vacío = todo es clase)",
    /alter\s+table\s+public\.grabaciones_clase\s+add\s+column\s+sin_clase\s+int4multirange\s+not\s+null\s+default\s+'\{\}'/i.test(sql));
  cierto("los pone solo quien administra o el profe de esa clase, con coalesce, y se le quita el execute a public y anon",
    /if\s+not\s+coalesce\(\s*public\.soy_admin\(\)\s+or\s+\(v_profesor\s+is\s+not\s+null\s+and\s+v_profesor\s+=\s+\(select\s+auth\.uid\(\)\)\)\s*,\s*false\s*\)/i.test(ultima("grabacion_sin_clase_poner"))
    && /revoke\s+execute\s+on\s+function\s+public\.grabacion_sin_clase_poner\(uuid,\s*date,\s*jsonb,\s*integer\)\s+from\s+public,\s*anon/i.test(sql));
  cierto("mis_grabaciones() da lo visto de QUIEN PREGUNTA, sin lo que no es clase, y lo que le falta",
    /v\.persona_id\s*=\s*\(select\s+auth\.uid\(\)\)/i.test(ultima("mis_grabaciones"))
    && /interno\.segundos_utiles\(v\.vistos,\s*g\.sin_clase/i.test(ultima("mis_grabaciones"))
    && /returns\s+table\([^)]*util_seg\s+integer,\s*visto_seg\s+integer,\s*sin_clase\s+jsonb,\s*faltan\s+jsonb\)/i.test(ultima("mis_grabaciones")));
  cierto("la ficha Asesores, lo anotado y las horas del taller cuentan igual (lo visto útil)",
    ["asesores_grabaciones", "grabacion_vista_anotar"].every((f) => /interno\.segundos_utiles\(v\.vistos,\s*g?r?\.sin_clase/i.test(ultima(f)))
    && /interno\.segundos_utiles\(v\.vistos,\s*g\.sin_clase/i.test(sql.slice(sql.search(/create\s+or\s+replace\s+function\s+interno\.taller_horas_de\((?![\s\S]*create\s+or\s+replace\s+function\s+interno\.taller_horas_de\()/i))));

  console.log("\n=== Las páginas ===");
  const html = fs.readFileSync(path.join(RAIZ, "clases.html"), "utf8");
  const cal = html.search(/<section id="calendario-taller" hidden/);
  const hoy = html.search(/<div id="progreso-alumno"/);
  cierto("clases.html tiene la tarjeta del calendario, escondida hasta saber si es un taller", cal > 0);
  cierto("y va en el lugar de «Hoy te toca»", cal > 0 && hoy > 0 && cal < hoy);
  const sCal = html.indexOf('<script src="js/calendario-taller.js"'), sClases = html.indexOf('<script src="js/clases.js"');
  cierto("carga js/calendario-taller.js antes de js/clases.js", sCal > 0 && sClases > 0 && sCal < sClases);
  const acad = fs.readFileSync(path.join(RAIZ, "academias.html"), "utf8");
  cierto("academias.html tiene la casilla del panel de taller", /<input id="panel-taller" type="checkbox"/.test(acad));
}

/* ==================================================================
   2. En un navegador
   ================================================================== */
function clienteFalso(cfg) {
  return `
window.SUPABASE_URL = "https://falso.supabase.co";
window.SUPABASE_ANON_KEY = "anon-falsa";
window.__rpc = [];
window.__tablas = [];
(function () {
  const CFG = ${JSON.stringify(cfg)};
  const TABLAS = CFG.tablas || {};
  function b(filas, error, codigo) {
    let datos = Array.isArray(filas) ? filas.slice() : filas, unica = false;
    const q = {
      select() { return q; },
      eq(c, v) { if (Array.isArray(datos)) datos = datos.filter((f) => String(f[c]) === String(v)); return q; },
      in(c, vs) { if (Array.isArray(datos)) datos = datos.filter((f) => vs.map(String).includes(String(f[c]))); return q; },
      order() { return q; }, limit() { return q; }, gte() { return q; }, lte() { return q; }, or() { return q; }, neq() { return q; },
      is() { return q; }, not() { return q; }, ilike() { return q; }, gt() { return q; }, lt() { return q; },
      range(a, z) { if (Array.isArray(datos)) datos = datos.slice(a, z + 1); return q; },
      maybeSingle() { unica = true; return q; }, single() { unica = true; return q; },
      then(res, rej) {
        if (error) return Promise.resolve({ data: null, error: { message: error, code: codigo || "" } }).then(res, rej);
        let d = datos;
        if (Array.isArray(d) && unica) d = d.length ? d[0] : null;
        return Promise.resolve({ data: d, error: null, count: Array.isArray(d) ? d.length : 0 }).then(res, rej);
      },
    };
    return q;
  }
  window.sb = {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: CFG.yo }, access_token: "t" } } }),
      getUser: () => Promise.resolve({ data: { user: { id: CFG.yo } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: () => Promise.resolve({}),
    },
    from: (t) => { window.__tablas.push(t); return b(TABLAS[t] || []); },
    rpc: (n, args) => {
      window.__rpc.push({ n: n, args: args || null });
      if ((CFG.fallan || []).includes(n)) return b(null, "falló " + n);
      if ((CFG.rechazan || {})[n]) return b(null, "rechazó " + n, CFG.rechazan[n]);
      const r = (CFG.rpc || {})[n];
      return b(r === undefined ? null : r);
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; }, track() { return Promise.resolve(); }, presenceState: () => ({}) }),
    removeChannel: () => {},
  };
})();
`;
}

async function abrir(browser, cfg, ancho, rutas) {
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: ancho || 1200, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: clienteFalso(cfg) }));
  if (rutas) await rutas(page);
  await page.goto(BASE + "/clases.html", { waitUntil: "networkidle" });
  // El panel se destapa cuando llegan sus partes; la tarjeta, cuando contesta la base.
  await page.waitForFunction(() => window.__rpc.some((r) => r.n === "mi_panel_taller"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  return { page, errores, cerrar: () => ctx.close() };
}
const vis = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);
const llamadas = (page, n) => page.evaluate((x) => window.__rpc.filter((r) => r.n === x).map((r) => r.args), n);

/* Las sesiones van RELATIVAS a hoy (Costa Rica es siempre UTC−6): el
   verificador corre también el año que viene. */
const HORA = 3600000, DIA = 24 * HORA;
const diaCR = (msDesdeHoy) => new Date(Date.now() - 6 * HORA + msDesdeHoy).toISOString().slice(0, 10);
const enCR = (dia, hhmm) => new Date(dia + "T" + hhmm + ":00-06:00").toISOString();
function sesiones() {
  const ahora = Date.now();
  const d3 = diaCR(3 * DIA), d10 = diaCR(10 * DIA), d20 = diaCR(20 * DIA);
  return [
    { horario_id: "h0", titulo: "Sesión que ya pasó", modalidad: "en_linea", profesor: "Campeones",
      inicio: new Date(ahora - 4 * HORA).toISOString(), fin: new Date(ahora - HORA).toISOString() },
    { horario_id: "h1", titulo: "Sesión I", modalidad: "en_linea", profesor: "Campeones",
      inicio: new Date(ahora - 30 * 60000).toISOString(), fin: new Date(ahora + 90 * 60000).toISOString() },
    { horario_id: "h2", titulo: "Sesión II", modalidad: "en_linea", profesor: "Campeones", inicio: enCR(d3, "08:00"), fin: enCR(d3, "12:00") },
    { horario_id: "h3", titulo: "Sesión III", modalidad: "en_linea", profesor: "Campeones", inicio: enCR(d10, "08:00"), fin: enCR(d10, "11:00") },
    { horario_id: "h4", titulo: "Sesión presencial de cierre", modalidad: "presencial", profesor: "Campeones", inicio: enCR(d20, "07:00"), fin: enCR(d20, "15:00") },
  ];
}

const YO = "u-asesor";
function cfg({ taller = true, tareas = [], fallan = [], abierta = false, videollamada = null, grabaciones, anotar, rechazan } = {}) {
  const c = {
    yo: YO,
    tablas: { profiles: [{ id: YO, full_name: "Asesora de prueba · Cartago", role: "alumno", is_admin: false, grupo: "MEP" }] },
    rpc: {
      mi_acceso: { vigente: true, motivo: "temporal", exigido: false, vence: "2030-12-20T06:00:00+00:00", detalle: "Taller", dias: 70 },
      mi_panel_taller: taller,
      mis_clases_proximas: sesiones(),
      mis_clases: [{ profesor_id: "u-profe", profesor: "Campeones", es_principal: true, clase_abierta: abierta, titulo_clase: null, videollamada }],
      tareas_con_avance: tareas,
      examenes_con_nota: [],
    },
    fallan,
  };
  if (grabaciones) c.rpc.mis_grabaciones = grabaciones;
  if (anotar !== undefined) c.rpc.grabacion_vista_anotar = anotar;
  if (rechazan) c.rechazan = rechazan;
  return c;
}

/* El contraste WCAG del texto contra el primer fondo opaco hacia arriba. Se
   corre dentro de la página. */
function contrasteEnPagina(sel) {
  const el = document.querySelector(sel);
  if (!el) return null;
  const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  let fondo = null;
  for (let n = el; n; n = n.parentElement) {
    const c = rgb(getComputedStyle(n).backgroundColor);
    if (c.length >= 3 && (c.length === 3 || c[3] === 1)) { fondo = c; break; }
  }
  if (!fondo) fondo = [255, 255, 255];
  const [a, b] = [lum(rgb(getComputedStyle(el).color)), lum(fondo)].sort((x, y) => y - x);
  return Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100;
}

/* La grabación de la sesión que ya pasó (una fila de mis_grabaciones(), con
   lo que `extra` cambie: lo visto, los tramos sin clase…) y una con un id que
   no es de YouTube, que no se pinta. */
const VIDEO = "3FzX3ksWwro";
function grabaciones(extra) {
  const ayer = diaCR(-DIA);
  return [
    Object.assign({ horario_id: "h0", fecha: ayer, titulo: "<i>Sesión</i> II", modalidad: "en_linea", youtube_id: VIDEO, inicio: enCR(ayer, "08:00"), fin: enCR(ayer, "12:00"),
      tema: "Encuadre y reglas básicas", duracion_seg: 11520 }, extra || {}),
    { horario_id: "hx", fecha: ayer, titulo: "Con un id roto", modalidad: "en_linea", youtube_id: "javascript:x", inicio: enCR(ayer, "08:00"), fin: enCR(ayer, "12:00") },
  ];
}

async function pruebaTaller(browser) {
  console.log("\n=== Una asesora de una academia con panel de taller ===");
  const { page, errores, cerrar } = await abrir(browser, cfg());
  igual("«Hoy te toca» no se ve", await vis(page, "#progreso-alumno"), false);
  igual("el calendario de clases sí", await vis(page, "#calendario-taller"), true);
  // La ficha «Para practicar»: el reloj de la clase, el diagnóstico del curso y el torneo de práctica de Pareo, para practicar solos.
  igual("la ficha «Para practicar» sí, con el reloj, el diagnóstico y el torneo de práctica", [await vis(page, "#practicas-taller"),
    await page.$$eval("#practicas-taller a", (as) => as.map((x) => [x.getAttribute("href"), x.checkVisibility()]))],
    [true, [["reloj-practica.html", true], ["diagnostico-asesores.html", true], ["pareo.html#practica=regional-alajuela-c-abierto", true]]]);
  igual("las sesiones se piden para 90 días", (await llamadas(page, "mis_clases_proximas"))[0], { p_dias: 90 });
  // Sin el ícono del principio (💻, 🏫) y con los espacios del navegador («p. m.» lleva uno que no corta) parejos.
  const filas = await page.$$eval("#calendario-taller li", (ls) => ls.map((l) => l.innerText.replace(/\s+/g, " ").replace(/^[^\p{L}]+/u, "").trim()));
  igual("la que ya pasó no está: quedan 4", filas.length, 4);
  cierto("la que pasa ahora dice «Ahora»", /^Sesión I Ahora /.test(filas[0] || ""), filas[0]);
  cierto("el día va sin coma y con mayúscula, y el mediodía es «12:00 m. d.»",
    /^Sesión II [A-ZÁÉÍÓÚ][a-záéíóú]+ \d{1,2} de [a-z]+ · 8:00 a\. m\. a 12:00 m\. d\. En línea$/.test(filas[1] || ""), filas[1]);
  cierto("la presencial lo dice", /^Sesión presencial de cierre .* 7:00 a\. m\. a 3:00 p\. m\. Presencial$/.test(filas[3] || ""), filas[3]);
  igual("el subtítulo dice la sesión de ahora, con un solo punto al final",
    await page.$eval("#panel-subtitulo", (p) => p.textContent.trim()).then((t) => /^Tu sesión es ahora, hasta las \d{1,2}:\d{2}\s[ap]\.\sm\.$/.test(t) ? "bien" : t), "bien");
  igual("y no invita a hacer el diagnóstico", await page.evaluate(() => {
    const f = document.getElementById("pendientes-aviso");
    return f.checkVisibility() ? f.innerText.replace(/\s+/g, " ").slice(0, 80) : "no se ve";
  }), "no se ve");

  const [descarga] = await Promise.all([page.waitForEvent("download"), page.click("#calendario-taller-bajar")]);
  const ics = fs.readFileSync(await descarga.path(), "utf8");
  cierto("«Agregar a mi calendario» baja las sesiones en un .ics", /BEGIN:VCALENDAR/.test(ics) && /SUMMARY:.*Sesión presencial de cierre/.test(ics));
  igual("y las pide para 90 días", (await llamadas(page, "mis_clases_proximas")).slice(-1)[0], { p_dias: 90 });
  const entrada = await page.$$eval("#calendario-taller li", (ls) => ls.map((l) => [...l.querySelectorAll("[data-entrar]")].map((e) => e.dataset.entrar + (e.getAttribute("href") ? ":" + e.getAttribute("href") : ""))));
  igual("sin clase abierta, la sesión de ahora dice el candado (sin enlace) y las otras no llevan nada", entrada, [["apagado"], [], [], []]);
  igual("y el candado se alcanza con Tab y se anuncia apagado",
    await page.$eval("[data-entrar=apagado]", (e) => [e.tabIndex, e.getAttribute("aria-disabled"), /se abre cuando tu profe empiece la clase/.test(e.textContent)]), [0, "true", true]);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await cerrar();

  console.log("\n=== Con la clase abierta ===");
  let abierta = await abrir(browser, cfg({ abierta: true, videollamada: "https://meet.google.com/abc-defg-hij" }));
  const enlaces = await abierta.page.$$eval("#calendario-taller li:first-child [data-entrar]", (es) => es.map((e) => [e.dataset.entrar, e.getAttribute("href"), e.target || "", e.checkVisibility()]));
  igual("la sesión de ahora lleva «Entrar a la sesión» y la videollamada, a la vista",
    enlaces, [["sesion", "sesion.html", "", true], ["videollamada", "https://meet.google.com/abc-defg-hij", "_blank", true]]);
  igual("el botón dice lo que hace", await abierta.page.$eval("[data-entrar=sesion]", (e) => e.textContent), "Entrar a la sesión →");
  igual("la videollamada dice el servicio, reconocido por el dominio del enlace",
    await abierta.page.$eval("[data-entrar=videollamada]", (e) => e.textContent.replace(/^\S+\s/, "")), "Entrar a Meet");
  cierto("sin errores en la página", abierta.errores.length === 0, abierta.errores.join(" | "));
  await abierta.cerrar();
  for (const [enlace, nombre] of [["https://us02web.zoom.us/j/123", "Entrar a Zoom"], ["https://teams.microsoft.com/l/meetup-join/x", "Entrar a Teams"],
      ["https://meet.jit.si/clase", "Entrar a Jitsi"], ["https://otra.example.com/sala", "Entrar a la videollamada"],
      ["http://meet.google.com/sin-https", "sin botón"]]) {
    const otra = await abrir(browser, cfg({ abierta: true, videollamada: enlace }));
    igual("con " + enlace.split("/").slice(0, 3).join("/") + (nombre === "sin botón" ? " (sin https) no sale" : " dice «" + nombre + "»"),
      await otra.page.$eval("[data-entrar=videollamada]", (e) => e.textContent.replace(/^\S+\s/, "")).catch(() => "sin botón"), nombre);
    await otra.cerrar();
  }
  abierta = await abrir(browser, cfg({ abierta: true, videollamada: "https://meet.google.com/abc-defg-hij" }));
  igual("las otras sesiones no llevan botón", await abierta.page.$$eval("#calendario-taller li:not(:first-child) [data-entrar]", (es) => es.length), 0);
  igual("en el celular no se desborda", await abierta.page.setViewportSize({ width: 390, height: 900 }).then(() => abierta.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), false);
  cierto("sin errores en la página", abierta.errores.length === 0, abierta.errores.join(" | "));
  await abierta.cerrar();

  console.log("\n=== En el celular ===");
  const cel = await abrir(browser, cfg(), 390);
  igual("no hay desborde a lo ancho", await cel.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  igual("la hora de cada sesión va junta, en un solo renglón (renglones con la hora junta, partidas)",
    await cel.page.$$eval("#calendario-taller li", (ls) => {
      const horas = ls.map((l) => [...l.querySelectorAll("span")].find((e) => /a\.\sm\.|p\.\sm\.|m\.\sd\./.test(e.textContent) && getComputedStyle(e).whiteSpace === "nowrap"));
      return [horas.filter(Boolean).length, horas.filter((e) => e && e.getClientRects().length !== 1).length];
    }), [4, 0]);
  await cel.cerrar();

  console.log("\n=== Lo que le pide su profe sigue saliendo ===");
  const tarea = { id: "t1", alumno_id: YO, situacion: "pendiente", titulo: "Leer el reglamento de la FIDE",
    vence_at: new Date(Date.now() + 2 * DIA).toISOString(), renglones: 1, cumplidos: 0 };
  const conTarea = await abrir(browser, cfg({ tareas: [tarea] }));
  igual("la franja de pendientes nombra su tarea", await conTarea.page.evaluate(() => {
    const f = document.getElementById("pendientes-aviso");
    return f.checkVisibility() && /Leer el reglamento de la FIDE/.test(f.innerText);
  }), true);
  await conTarea.cerrar();
}

async function pruebaGrabaciones(browser) {
  console.log("\n=== Las grabaciones de las sesiones ===");
  const { page, errores, cerrar } = await abrirConYoutube(browser, cfg({ grabaciones: grabaciones() }));
  igual("se piden una vez", (await llamadas(page, "mis_grabaciones")).length, 1);
  igual("la sección se ve, con su título", await page.evaluate(() => {
    const s = document.querySelector('#calendario-taller section[aria-labelledby="grabaciones-taller-titulo"]');
    return s && s.checkVisibility() ? document.getElementById("grabaciones-taller-titulo").textContent.replace(/^\S+\s/, "") : "no se ve";
  }), "Grabaciones de las sesiones");
  igual("sale la buena y no la del id roto", await page.$$eval("[data-grabacion]", (bs) => bs.map((b) => b.dataset.grabacion)), [VIDEO]);
  const tarjeta = await page.$eval("[data-grabacion]", (b) => ({
    titulo: b.querySelector(".font-semibold").textContent, comoHtml: !!b.querySelector("i"),
    texto: b.innerText.replace(/\s+/g, " ").trim(), nombre: b.textContent.replace(/\s+/g, " ").trim(),
    numero: (b.querySelector('[aria-hidden="true"].font-serif') || {}).textContent, reloj: [...b.querySelectorAll('[aria-hidden="true"]')].map((e) => e.textContent).find((t) => /^\d+:\d\d/.test(t)),
    abre: b.getAttribute("aria-haspopup") }));
  igual("el título que escribió el profe va como texto", [tarjeta.titulo, tarjeta.comoHtml], ["<i>Sesión</i> II", false]);
  cierto("la tarjeta dice el tema, el día y la duración escrita", /Encuadre y reglas básicas .*\d{1,2} de [a-z]+ · 3 h 12 min$/.test(tarjeta.texto), tarjeta.texto);
  igual("y el lector de pantalla oye qué hace (sin el número ni el reloj de la miniatura)",
    await page.getByRole("button", { name: /^Ver la grabación: <i>Sesión<\/i> II Encuadre y reglas básicas .* · 3 h 12 min$/ }).count(), 1);
  igual("la miniatura lleva el número de la sesión y la duración como en YouTube", [tarjeta.numero, tarjeta.reloj], ["II", "3:12:00"]);
  igual("y avisa que abre una ventana", tarjeta.abre, "dialog");
  const proxima = await page.$eval("[data-grabacion-proxima]", (t) => [t.tabIndex, t.getAttribute("aria-disabled"), !t.getAttribute("href"), /Su grabación sale después de la clase/.test(t.innerText)]).catch(() => "no está");
  igual("la próxima sesión va en gris: apagada, sin enlace, alcanzable con Tab y lo dice", proxima, [0, "true", true, true]);
  igual("las sesiones que vienen siguen arriba, completas", await page.$$eval('#calendario-taller ol[aria-label="Sesiones que vienen"] > li', (ls) => ls.length), 4);
  igual("cerrada: no hay reproductor ni ventana abierta", await page.evaluate(() => [document.querySelectorAll("iframe").length, !!document.querySelector("#grabacion-cine[open]")]), [0, false]);
  igual("y YouTube no se carga hasta que alguien la pide", page.__youtube.length, 0);

  await page.click("[data-grabacion]");
  await page.waitForTimeout(300);
  const cine = await page.evaluate(() => {
    const d = document.getElementById("grabacion-cine"), v = d && d.querySelector("iframe"), a = d && d.querySelector("#grabacion-cine-youtube, a[href*='youtu']");
    return { abierta: !!d && d.open && d.checkVisibility(), modal: !!d && d.matches(":modal"), titulo: d && document.getElementById("grabacion-cine-titulo").textContent,
      nombrada: d && d.getAttribute("aria-labelledby"), src: v && v.src, vtitulo: v && v.title, completa: v && v.allowFullscreen,
      seVe: !!v && v.checkVisibility() && v.getBoundingClientRect().height > 250, afuera: !!a,
      foco: document.activeElement && document.activeElement.id };
  });
  igual("al tocarla se abre en grande, como ventana sobre la página", [cine.abierta, cine.modal, cine.nombrada], [true, true, "grabacion-cine-titulo"]);
  igual("con la sesión y su tema de título", cine.titulo, "<i>Sesión</i> II · Encuadre y reglas básicas");
  igual("el reproductor es el de youtube-nocookie (el que deja la CSP), arranca solo y le contesta a esta página", cine.src,
    "https://www.youtube-nocookie.com/embed/" + VIDEO + "?rel=0&autoplay=1&enablejsapi=1&origin=" + encodeURIComponent(BASE));
  igual("con título para el lector de pantalla y pantalla completa", [cine.vtitulo, cine.completa], ["Grabación de la <i>Sesión</i> II", true]);
  igual("y se ve de verdad, grande", cine.seVe, true);
  igual("no hay enlace para verla en YouTube (allá no se mide lo visto)", cine.afuera, false);
  igual("el foco queda en «Cerrar»", cine.foco, "grabacion-cine-cerrar");
  igual("ahora sí se pidió el video", page.__youtube.length, 1);
  await page.click("#grabacion-cine-cerrar");
  await page.waitForTimeout(200);
  igual("«Cerrar» la cierra, quita el reproductor y devuelve el foco a la tarjeta", await page.evaluate(() =>
    [document.getElementById("grabacion-cine").open, document.querySelectorAll("iframe").length, !!document.activeElement && document.activeElement.hasAttribute("data-grabacion")]), [false, 0, true]);
  await page.click("[data-grabacion]");
  await page.waitForTimeout(200);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  igual("con Esc también, y no sigue sonando escondida", await page.evaluate(() => [document.getElementById("grabacion-cine").open, document.querySelectorAll("iframe").length]), [false, 0]);

  const medir = async () => [await page.evaluate(contrasteEnPagina, "[data-grabacion] .font-semibold"),
    await page.evaluate(contrasteEnPagina, "[data-grabacion] .text-sm"),
    await page.evaluate(contrasteEnPagina, "[data-grabacion] span.mt-1"),
    await page.evaluate(contrasteEnPagina, "[data-grabacion-proxima] .text-sm")];
  const claro = await medir();
  cierto(`contraste del texto de las tarjetas ≥ 4,5 (${claro.join(", ")})`, claro.every((c) => c >= 4.5));
  // La tarjeta anima el color al cambiar de tema: se mide cuando terminó.
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForTimeout(600);
  const oscuro = await medir();
  cierto(`en modo oscuro también (${oscuro.join(", ")})`, oscuro.every((c) => c >= 4.5));
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await page.click("[data-grabacion]");
  await page.waitForTimeout(200);
  const cineC = [await page.evaluate(contrasteEnPagina, "#grabacion-cine-titulo"), await page.evaluate(contrasteEnPagina, "#grabacion-cine-cerrar")];
  cierto(`contraste del modo cine ≥ 4,5 (${cineC.join(", ")})`, cineC.every((c) => c >= 4.5));
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForTimeout(200);
  igual("en el celular las tarjetas van una debajo de otra y la página no se desborda", await page.evaluate(() => {
    const ts = [...document.querySelectorAll("[data-grabacion], [data-grabacion-proxima]")].map((t) => t.getBoundingClientRect());
    return [ts.length === 2 && ts[1].top >= ts[0].bottom, document.documentElement.scrollWidth > window.innerWidth];
  }), [true, false]);
  await page.click("[data-grabacion]");
  await page.waitForTimeout(300);
  igual("y el modo cine cabe en la pantalla", await page.evaluate(() => {
    const v = document.querySelector("#grabacion-cine iframe").getBoundingClientRect();
    return [v.left >= 0 && v.right <= window.innerWidth, document.documentElement.scrollWidth > window.innerWidth];
  }), [true, false]);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await cerrar();

  console.log("\n=== Si la base no da las grabaciones ===");
  const sinGrab = await abrir(browser, cfg({ grabaciones: grabaciones(), fallan: ["mis_grabaciones"] }));
  igual("el calendario sale igual, sin la sección", [await vis(sinGrab.page, "#calendario-taller"),
    await sinGrab.page.$$eval('#calendario-taller ol[aria-label="Sesiones que vienen"] > li', (ls) => ls.length),
    await sinGrab.page.$$eval("[data-grabacion]", (bs) => bs.length)], [true, 4, 0]);
  cierto("sin errores en la página", sinGrab.errores.length === 0, sinGrab.errores.join(" | "));
  await sinGrab.cerrar();
}

/* Igual que abrir(), pero contesta lo de YouTube (el CI no sale a internet) y
   anota cada pedido, para saber si se cargó sin que nadie lo pidiera. `cuerpo`
   es la página del reproductor (por omisión, una que no dice nada). */
async function abrirConYoutube(browser, c, cuerpo) {
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1200, height: 900 } });
  const page = await ctx.newPage();
  page.__youtube = [];
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route(/youtube/, (r) => { page.__youtube.push(r.request().url()); return r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: cuerpo || "<body>video</body>" }); });
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: clienteFalso(c) }));
  await page.goto(BASE + "/clases.html", { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__rpc.some((r) => r.n === "mi_panel_taller"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  return { page, errores, cerrar: () => ctx.close() };
}

/* El reproductor falso: contesta como el de YouTube (enablejsapi=1). Cuando la
   página dice que escucha, manda lo que va pasando: corre de 0 a 10 (con un
   rato «cargando» en el 6, que no manda nada), ADELANTA
   a 600 (no cuenta), corre a 620, pausa, sigue a 630, vuelve al principio y
   repite de 0 a 5 (ya lo había visto) y termina. Visto de verdad: [0,10) y
   [600,630), 40 segundos. */
const reproductorQue = (guion) => `<body>video<script>
var pasos = [{ playerState: -1, currentTime: 0, duration: 11520, playbackRate: 1 }];
function corre(desde, hasta) { for (var x = desde; x <= hasta + 1e-9; x += 0.5) pasos.push({ playerState: 1, currentTime: x }); }
${guion}
var ya = false;
window.__ordenes = [];
addEventListener("message", function (e) {
  var d; try { d = JSON.parse(e.data); } catch (x) { return; }
  if (d && d.event === "command") window.__ordenes.push(d.func + ":" + (d.args || []).join(","));
  if (!d || d.event !== "listening" || ya) return;
  ya = true;
  window.__escucha = e.origin;
  var i = 0;
  var t = setInterval(function () {
    if (i >= pasos.length) { clearInterval(t); window.__fin = true; return; }
    parent.postMessage(JSON.stringify({ event: i ? "infoDelivery" : "initialDelivery", id: d.id, channel: "widget", info: pasos[i++] }), "*");
  }, 25);
});
</script></body>`;
const REPRODUCTOR = reproductorQue(`
corre(0, 6);
pasos.push({ playerState: 3, currentTime: 6 });
corre(6, 10);
pasos.push({ playerState: 1, currentTime: 600 });
corre(600, 620);
pasos.push({ playerState: 2, currentTime: 620 });
corre(620, 630);
pasos.push({ playerState: 1, currentTime: 0 });
corre(0, 5);
pasos.push({ playerState: 0, currentTime: 5 });`);
// Corre de 0 a 20 y sigue corriendo: nadie pausa, la ventana se cierra.
const SIGUE_CORRIENDO = reproductorQue("corre(0, 20);");

const reproductor = (page) => page.frames().find((f) => /youtube-nocookie/.test(f.url()));
// Hasta que el reproductor falso mandó todo (o 15 segundos).
async function esperarFin(page) {
  for (let i = 0; i < 150; i++) {
    const r = reproductor(page);
    if (r && await r.evaluate(() => !!window.__fin).catch(() => false)) break;
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(200);
}

async function pruebaLoVisto(browser) {
  console.log("\n=== Cuánto vio de una grabación ===");
  const ayer = diaCR(-DIA);
  // La mitad: lo trae la misma fila de mis_grabaciones() (la base cuenta solo lo de quien pregunta).
  const { page, errores, cerrar } = await abrirConYoutube(browser, cfg({ grabaciones: grabaciones({ visto_seg: 5760 }), anotar: 5800 }), REPRODUCTOR);
  const tarjeta = () => page.$eval("[data-grabacion]", (b) => {
    const t = b.querySelector("[data-visto]"), barra = b.querySelector("[data-visto-barra]");
    return { texto: t && t.checkVisibility() ? t.textContent : "no se ve", barra: barra && barra.checkVisibility() ? barra.firstElementChild.style.width : "no se ve",
      adorno: barra && barra.getAttribute("aria-hidden") };
  });
  const antes = await tarjeta();
  igual("la tarjeta dice cuánto lleva visto", antes.texto, "Viste 1 h 36 min (50 %)");
  igual("y no lo pide aparte a grabaciones_vistas (lo trae mis_grabaciones(), sin los tramos sin clase)",
    await page.evaluate(() => window.__tablas.includes("grabaciones_vistas")), false);
  igual("con la barra al pie de la miniatura, de adorno", [antes.barra, antes.adorno], ["50%", "true"]);
  igual("y el lector de pantalla lo oye con la tarjeta",
    await page.getByRole("button", { name: /^Ver la grabación: .* · 3 h 12 min Viste 1 h 36 min \(50 %\)$/ }).count(), 1);
  const claro = await page.evaluate(contrasteEnPagina, "[data-grabacion] [data-visto]");
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForTimeout(600);
  const oscuro = await page.evaluate(contrasteEnPagina, "[data-grabacion] [data-visto]");
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await page.waitForTimeout(600);
  cierto(`contraste de «Viste…» ≥ 4,5 en claro y en oscuro (${claro}, ${oscuro})`, claro >= 4.5 && oscuro >= 4.5);
  if (process.env.CAPTURAS) await page.locator('section[aria-labelledby="grabaciones-taller-titulo"]').screenshot({ path: path.join(process.env.CAPTURAS, "panel-taller-visto.png") });

  await page.click("[data-grabacion]");
  // Mensajes que NO son del reproductor: de la página misma, como si fueran de YouTube.
  await page.evaluate(async () => {
    for (let t = 5000; t < 5010; t += 0.5) {
      window.postMessage(JSON.stringify({ event: "infoDelivery", info: { playerState: 1, currentTime: t } }), "*");
      await new Promise((r) => setTimeout(r, 25));
    }
  });
  await esperarFin(page);
  igual("el reproductor oyó a la página y le contesta a su dirección", await reproductor(page).evaluate(() => window.__escucha), BASE);
  igual("y se le pide que avise cuando corre o se detiene", await reproductor(page).evaluate(() => window.__ordenes), ["addEventListener:onStateChange"]);
  await page.waitForTimeout(200);
  igual("con la ventana abierta, la tarjeta ya dice el total que devolvió la base", (await tarjeta()).texto, "Viste 1 h 37 min (50 %)");
  await page.click("#grabacion-cine-cerrar");
  await page.waitForTimeout(300);
  const envios = await llamadas(page, "grabacion_vista_anotar");
  const juntos = envios.reduce((acc, a) => acc.concat(a.p_tramos), []).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  igual("se manda a la base la grabación de ese día", [...new Set(envios.map((a) => a.p_horario + " " + a.p_fecha))], ["h0 " + ayer]);
  igual("lo visto, en tramos: ni lo que adelantó ni los mensajes ajenos", juntos.filter((t) => t[1] > 10), [[600, 620], [620, 630]]);
  igual("lo que repitió va, pero dentro de lo ya visto (la base no lo suma dos veces)", juntos.filter((t) => t[1] <= 10), [[0, 5], [0, 10]]);
  cierto("se manda al pausar y al terminar, sin esperar a cerrar", envios.length === 2, JSON.stringify(envios.map((a) => a.p_tramos)));
  igual("al cerrar no queda reproductor ni nada por mandar", [await page.evaluate(() => document.querySelectorAll("iframe").length), envios.length], [0, 2]);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await cerrar();

  console.log("\n=== Si cierra la ventana con el video corriendo ===");
  const corriendo = await abrirConYoutube(browser, cfg({ grabaciones: grabaciones(), anotar: 20 }), SIGUE_CORRIENDO);
  await corriendo.page.click("[data-grabacion]");
  await esperarFin(corriendo.page);
  const antesDeCerrar = (await llamadas(corriendo.page, "grabacion_vista_anotar")).length;
  await corriendo.page.click("#grabacion-cine-cerrar");
  await corriendo.page.waitForTimeout(300);
  igual("lo que vio se manda al cerrar", [antesDeCerrar, (await llamadas(corriendo.page, "grabacion_vista_anotar")).map((a) => a.p_tramos)], [0, [[[0, 20]]]]);
  igual("y la tarjeta lo dice", await corriendo.page.$eval("[data-grabacion] [data-visto]", (t) => t.textContent).catch(() => "no se ve"), "Viste 20 s");
  await corriendo.cerrar();

  console.log("\n=== Si no hay red al mandar lo visto ===");
  const sinRed = await abrirConYoutube(browser, cfg({ grabaciones: grabaciones(), fallan: ["grabacion_vista_anotar"] }), REPRODUCTOR);
  await sinRed.page.click("[data-grabacion]");
  await esperarFin(sinRed.page);
  await sinRed.page.click("#grabacion-cine-cerrar");
  await sinRed.page.waitForTimeout(300);
  const intentos = await llamadas(sinRed.page, "grabacion_vista_anotar");
  igual("lo que no se pudo anotar va otra vez en el envío siguiente", intentos.length ? intentos[intentos.length - 1].p_tramos : "nada", [[0, 10], [600, 630]]);
  igual("y la tarjeta no inventa un avance", await sinRed.page.$eval("[data-grabacion]", (b) => !b.querySelector("[data-visto]")), true);
  await sinRed.cerrar();

  console.log("\n=== Si la base rechaza lo que se le mandó ===");
  const rechazo = await abrirConYoutube(browser, cfg({ grabaciones: grabaciones(), rechazan: { grabacion_vista_anotar: "22023" } }), REPRODUCTOR);
  await rechazo.page.click("[data-grabacion]");
  await esperarFin(rechazo.page);
  await rechazo.page.click("#grabacion-cine-cerrar");
  await rechazo.page.waitForTimeout(300);
  const rech = await llamadas(rechazo.page, "grabacion_vista_anotar");
  igual("no se vuelve a mandar: el segundo envío trae solo lo nuevo", rech.map((a) => a.p_tramos), [[[0, 10], [600, 620]], [[0, 5], [620, 630]]]);
  await rechazo.cerrar();

  console.log("\n=== La que vio completa ===");
  const completa = await abrir(browser, cfg({ grabaciones: grabaciones({ visto_seg: 11000 }) }));
  igual("dice que la vio completa", await completa.page.$eval("[data-grabacion] [data-visto]", (t) => t.textContent).catch(() => "no se ve"), "✓ La viste completa");
  await completa.cerrar();
}

/* Los tramos sin clase (recesos, silencios) no se le exigen a nadie: el
   porcentaje sale de lo que hay que ver (util_seg), en un tramo sin clase
   aparece «Saltar», y la ventana dice lo que le falta ver, con un botón para
   ir a cada tramo; al abrir, el video sigue donde le falta. */
async function pruebaSinClase(browser) {
  console.log("\n=== Lo que no es clase no se le exige a nadie ===");
  // 11520 s de video, 600 sin clase: hay que ver 10920. Vio 5000 (46 %; del video entero serían 43 %).
  const fila = { visto_seg: 5000, util_seg: 10920, sin_clase: [[2, 12], [5000, 5594]], faltan: [[100, 400], [700, 720]] };
  // Corre de 0 a 5 (dentro del primer tramo sin clase) y pausa.
  const EN_RECESO = reproductorQue("corre(0, 5);\npasos.push({ playerState: 2, currentTime: 5 });");
  const { page, errores, cerrar } = await abrirConYoutube(browser, cfg({ grabaciones: grabaciones(fila), anotar: 5000 }), EN_RECESO);
  igual("el porcentaje es de lo que hay que ver, no del video entero", await page.$eval("[data-grabacion] [data-visto]", (t) => t.textContent), "Viste 1 h 23 min (46 %)");
  await page.click("[data-grabacion]");
  igual("al abrir, el video sigue donde le falta (el primer tramo que no vio)",
    await page.$eval("#grabacion-cine-video iframe", (f) => new URL(f.src).searchParams.get("start")), "100");
  const faltan = await page.$$eval("#grabacion-cine-faltan button", (bs) => bs.map((b) => [b.textContent, b.getAttribute("aria-label")]));
  igual("la ventana dice lo que le falta ver, un botón por tramo", faltan,
    [["1:40 a 6:40", "Ir a 1:40: falta de 1:40 a 6:40"], ["11:40 a 12:00", "Ir a 11:40: falta de 11:40 a 12:00"]]);
  cierto("y avisa que los recesos y silencios no cuentan",
    /^Te falta ver .+ \(los recesos y silencios no cuentan\):$/.test(await page.$eval("#grabacion-cine-faltan p", (p) => p.textContent)));
  await esperarFin(page);
  await page.waitForTimeout(200);
  const saltar = await page.$eval("#grabacion-cine-saltar", (b) => [b.checkVisibility(), b.textContent]);
  igual("en un tramo sin clase aparece «Saltar», con a dónde sigue", saltar, [true, "⏭ Saltar lo que no es clase (sigue en 0:12)"]);
  await page.click("#grabacion-cine-saltar");
  await page.click("#grabacion-cine-faltan button");
  await page.waitForTimeout(200);
  igual("«Saltar» lleva al final del tramo y cada tramo que falta, a su comienzo",
    (await reproductor(page).evaluate(() => window.__ordenes)).filter((o) => /^seekTo/.test(o)), ["seekTo:12,true", "seekTo:100,true"]);
  if (process.env.CAPTURAS) await page.locator("#grabacion-cine").screenshot({ path: path.join(process.env.CAPTURAS, "panel-taller-falta.png") });
  const claro = await page.evaluate(contrasteEnPagina, "#grabacion-cine-faltan p");
  cierto(`contraste de «Te falta ver» ≥ 4,5 (${claro})`, claro >= 4.5);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await cerrar();

  console.log("\n=== Lo que acaba de ver sale de lo que le falta ===");
  const VE_UN_TRAMO = reproductorQue("corre(100, 130);\npasos.push({ playerState: 2, currentTime: 130 });");
  const otra = await abrirConYoutube(browser, cfg({ grabaciones: grabaciones(fila), anotar: 5030 }), VE_UN_TRAMO);
  await otra.page.click("[data-grabacion]");
  await esperarFin(otra.page);
  await otra.page.waitForTimeout(300);
  igual("al anotarse, la lista se acorta sin volver a abrir", await otra.page.$$eval("#grabacion-cine-faltan button", (bs) => bs.map((b) => b.textContent)),
    ["2:10 a 6:40", "11:40 a 12:00"]);
  await otra.cerrar();

  console.log("\n=== Quien no ha empezado ===");
  const nueva = await abrirConYoutube(browser, cfg({ grabaciones: grabaciones({ util_seg: 10920, faltan: [[0, 10920]] }) }), REPRODUCTOR);
  await nueva.page.click("[data-grabacion]");
  igual("arranca del principio y no lista «Te falta ver» (le faltaría todo)",
    [await nueva.page.$eval("#grabacion-cine-video iframe", (f) => new URL(f.src).searchParams.get("start")), await vis(nueva.page, "#grabacion-cine-faltan")], [null, false]);
  await nueva.cerrar();
}

/* Una sesión que quedó en dos videos: UNA ficha para la sesión (la galería
   va en orden), con lo que lleva entre todas las partes y un botón por parte
   con su avance; lo que se ve de la parte 2 se anota en la parte 2. */
async function pruebaPartes(browser) {
  console.log("\n=== Una sesión en dos partes ===");
  const ayer = diaCR(-DIA);
  const parte = (n, id, seg, visto) => ({ horario_id: "h0", fecha: ayer, parte: n, titulo: "Sesión IV", modalidad: "en_linea", youtube_id: id,
    inicio: enCR(ayer, "08:00"), fin: enCR(ayer, "12:00"), tema: "Uso del reloj", duracion_seg: seg, visto_seg: visto || 0 });
  // Vio media parte 2 y nada de la 1.
  const grabadas = [parte(1, "BuN8MirmKB4", 5162), parte(2, "AbCdEfGhIj2", 6000, 3000),
    { horario_id: "h9", fecha: ayer, titulo: "Sesión III", modalidad: "en_linea", youtube_id: VIDEO, inicio: enCR(ayer, "08:00"), fin: enCR(ayer, "12:00"), tema: "Otra", duracion_seg: 11520 }];
  const { page, errores, cerrar } = await abrirConYoutube(browser, cfg({ grabaciones: grabadas, anotar: 3010 }), REPRODUCTOR);
  igual("una sola ficha para la sesión en dos partes, y la de un solo video aparte", await page.evaluate(() =>
    [...document.querySelectorAll('[aria-label="Grabaciones"] > [role=listitem]')].map((li) => li.querySelector("[data-sesion]") ? "sesión en partes" : li.querySelector("[data-grabacion]") ? li.querySelector("[data-grabacion]").dataset.grabacion : "la próxima")),
    ["sesión en partes", VIDEO, "la próxima"]);
  const ficha = await page.$eval("[data-sesion]", (f) => ({
    titulo: f.querySelector("[data-grabacion-sesion] .p-3 .font-semibold").textContent,
    dice: f.querySelector("[data-grabacion-sesion] .p-3 .text-xs").textContent,
    visto: (f.querySelector("[data-grabacion-sesion] [data-visto]") || {}).textContent || "",
    chip: [...f.querySelectorAll("[data-grabacion-sesion] [aria-hidden=true]")].map((e) => e.textContent).filter((t) => /^\d+:\d\d/.test(t))[0],
    parteEnMiniatura: [...f.querySelectorAll("[data-grabacion-sesion] [aria-hidden=true] span")].some((e) => /^Parte \d$/.test(e.textContent)),
    partes: [...f.querySelectorAll("[data-parte]")].map((b) => [b.dataset.parte, b.querySelector("[data-visto]").textContent]),
  }));
  igual("la ficha dice la sesión (sin «Parte»), cuánto duran entre todas y en cuántas partes", [ficha.titulo, ficha.chip, / · 3 h 6 min · en 2 partes$/.test(ficha.dice), ficha.parteEnMiniatura],
    ["Sesión IV", "3:06:02", true, false]);
  igual("arriba, lo que lleva entre las dos partes (3000 de 11 162 s)", ficha.visto, "Viste 50 min (27 %)");
  igual("y un botón por parte, en orden, con lo que lleva de cada una", ficha.partes, [["1", ""], ["2", "50 %"]]);
  const contrastes = async () => [await page.evaluate(contrasteEnPagina, '[data-parte="2"] [data-visto]'), await page.evaluate(contrasteEnPagina, '[data-parte="2"] .font-normal')];
  const cClaro = await contrastes();
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForTimeout(600);
  const cOscuro = await contrastes();
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await page.waitForTimeout(600);
  cierto(`contraste del avance y la duración de cada parte ≥ 4,5 en claro y en oscuro (${cClaro}, ${cOscuro})`, [...cClaro, ...cOscuro].every((c) => c >= 4.5));
  igual("el lector de pantalla oye la sesión, la parte y su avance",
    await page.getByRole("button", { name: /^Ver la grabación: Sesión IV, Parte 2 · 1 h 40 min\s*50 %$/ }).count(), 1);
  await page.click('[data-grabacion][data-parte="2"]');
  igual("la ventana dice la parte", await page.$eval("#grabacion-cine-titulo", (h) => h.textContent), "Sesión IV · Parte 2 · Uso del reloj");
  igual("y abre SU video", await page.$eval("#grabacion-cine-video iframe", (f) => /\/embed\/AbCdEfGhIj2\?/.test(f.src)), true);
  await esperarFin(page);
  await page.click("#grabacion-cine-cerrar");
  await page.waitForTimeout(300);
  const envios = await llamadas(page, "grabacion_vista_anotar");
  igual("lo visto se anota en la parte 2 de esa clase", [...new Set(envios.map((a) => a.p_horario + " " + a.p_fecha + " parte " + a.p_parte))], ["h0 " + ayer + " parte 2"]);
  igual("con la ventana cerrada, la parte y la sesión dicen lo nuevo", await page.$eval("[data-sesion]", (f) =>
    [f.querySelector('[data-parte="2"] [data-visto]').textContent, f.querySelector("[data-grabacion-sesion] [data-visto]").textContent]), ["50 %", "Viste 50 min (27 %)"]);
  igual("el foco vuelve al botón de la parte", await page.evaluate(() => document.activeElement && document.activeElement.dataset.parte), "2");
  await page.click("[data-grabacion-sesion]");
  igual("tocar la ficha abre la parte que le toca (la primera que no ha visto completa)",
    await page.$eval("#grabacion-cine-video iframe", (f) => /\/embed\/BuN8MirmKB4\?/.test(f.src)), true);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  igual("en el celular no se desborda", await page.setViewportSize({ width: 390, height: 900 }).then(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), false);
  if (process.env.CAPTURAS) await page.locator('section[aria-labelledby="grabaciones-taller-titulo"]').screenshot({ path: path.join(process.env.CAPTURAS, "panel-taller-partes.png") });
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await cerrar();
}

async function pruebaSinTaller(browser) {
  console.log("\n=== Un alumno de una academia sin panel de taller ===");
  const { page, errores, cerrar } = await abrir(browser, cfg({ taller: false }));
  igual("ve «Hoy te toca»", await vis(page, "#progreso-alumno"), true);
  igual("no ve el calendario", await vis(page, "#calendario-taller"), false);
  igual("ni la ficha «Para practicar»", await vis(page, "#practicas-taller"), false);
  igual("ni se le piden las sesiones de 90 días", (await llamadas(page, "mis_clases_proximas")).filter((a) => a && a.p_dias === 90).length, 0);
  igual("ni las grabaciones", (await llamadas(page, "mis_grabaciones")).length, 0);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await cerrar();

  console.log("\n=== Si la base no contesta si es un taller ===");
  const caida = await abrir(browser, cfg({ fallan: ["mi_panel_taller"] }));
  igual("queda el panel de siempre", [await vis(caida.page, "#progreso-alumno"), await vis(caida.page, "#calendario-taller"), await vis(caida.page, "#practicas-taller")], [true, false, false]);
  await caida.cerrar();
}

async function pruebaTarjeta(browser) {
  console.log("\n=== La tarjeta sola (CalendarioTaller.pintar) ===");
  const { page, cerrar } = await abrir(browser, cfg({ taller: false }));
  const r = await page.evaluate(() => {
    const caja = document.createElement("section");
    document.body.appendChild(caja);
    const s = (titulo, inicio, fin, modalidad) => ({ titulo, inicio, fin, modalidad: modalidad || "en_linea" });
    const ahora = new Date("2026-10-12T13:00:00Z");   // 7:00 a. m. del lunes 12 en Costa Rica
    const hoy = CalendarioTaller.pintar(caja, [
      s("<b>Sesión I</b>", "2026-10-12T14:00:00Z", "2026-10-12T18:00:00Z"),
      s("Sesión II", "2026-10-20T14:00:00Z", "2026-10-20T18:00:00Z"),
    ], { ahora });
    const etiquetas = [...caja.querySelectorAll("li")].map((l) => (l.querySelector(".rounded-full") || {}).textContent || "");
    const titulo = caja.querySelector("li .font-semibold").textContent;
    const sinBoton = !caja.querySelector("#calendario-taller-bajar");
    const manana = CalendarioTaller.pintar(caja, [s("Sesión II", "2026-10-20T14:00:00Z", "2026-10-20T18:00:00Z")], { ahora });
    const etiquetaManana = caja.querySelector("li .rounded-full").textContent;
    const abierta = { abierta: true, videollamada: { href: "https://meet.google.com/x", etiqueta: "Entrar a Meet" } };
    CalendarioTaller.pintar(caja, [s("Sesión de cierre", "2026-10-12T14:00:00Z", "2026-10-12T21:00:00Z", "presencial")], { ahora, entrada: abierta });
    const presencial = [...caja.querySelectorAll("[data-entrar]")].map((e) => e.dataset.entrar);
    CalendarioTaller.pintar(caja, [s("Sesión II", "2026-10-20T14:00:00Z", "2026-10-20T18:00:00Z")], { ahora, entrada: abierta });
    const otroDia = caja.querySelectorAll("[data-entrar]").length;
    CalendarioTaller.pintar(caja, [s("Sesión I", "2026-10-12T14:00:00Z", "2026-10-12T18:00:00Z")], { ahora, entrada: null });
    const mientras = caja.querySelector("[data-entrar]").textContent;
    caja.insertAdjacentHTML("beforeend", '<p id="dicho">Listo</p>');
    CalendarioTaller.ponerEntrada(caja, abierta);
    const despues = [[...caja.querySelectorAll("[data-entrar]")].map((e) => e.dataset.entrar), !!caja.querySelector("#dicho")];
    const sinGrab = !caja.querySelector("[data-grabacion]");
    const g = (titulo, youtube_id) => ({ titulo, youtube_id, inicio: "2026-10-05T14:00:00Z", fin: "2026-10-05T18:00:00Z" });
    CalendarioTaller.pintar(caja, [], { ahora, grabaciones: [g("Sesión 0", "3FzX3ksWwro"), g("Rota", "https://evil.example/x"), g("Sin id", null)] });
    const soloGrab = [[...caja.querySelectorAll("[data-grabacion]")].map((b) => b.dataset.grabacion), /No te quedan sesiones/.test(caja.innerText)];
    const vacia = CalendarioTaller.pintar(caja, [], { ahora });
    return { sinGrab, soloGrab, hoy, etiquetas, titulo, sinBoton, manana, etiquetaManana, presencial, otroDia, mientras, despues, vacia, textoVacio: caja.innerText.trim(), filasVacia: caja.querySelectorAll("li").length };
  });
  igual("la sesión de hoy dice «Hoy» y la siguiente no lleva etiqueta", r.etiquetas, ["Hoy", ""]);
  igual("el título que escribió el profe va como texto, no como HTML", r.titulo, "<b>Sesión I</b>");
  igual("sin «alBajar» no hay botón", r.sinBoton, true);
  igual("la primera de otro día dice «Próxima»", r.etiquetaManana, "Próxima");
  igual("en la presencial de hoy, con clase abierta, «Entrar a la sesión» sí y la videollamada no", r.presencial, ["sesion"]);
  igual("una sesión de otro día no lleva botón aunque haya clase abierta", r.otroDia, 0);
  cierto("mientras no se sabe si hay clase, lo dice", /Viendo si hay clase/.test(r.mientras), r.mientras);
  igual("cuando la clase se abre se destapan los botones sin repintar la tarjeta", r.despues, [["sesion", "videollamada"], true]);
  igual("sin sesiones lo dice y no pinta renglones", [r.vacia, r.filasVacia, /No te quedan sesiones/.test(r.textoVacio)], [0, 0, true]);
  igual("sin grabaciones no hay sección de grabaciones", r.sinGrab, true);
  igual("sin sesiones por delante, las grabaciones salen igual (y solo las de un id de YouTube)", r.soloGrab, [["3FzX3ksWwro"], true]);
  await cerrar();
}

/* Las grabaciones como están en la base (título «Sesión I», el tema de la
   sesión del curso, a veces más corto), y tres que NO llevan presentación: una
   de otro taller (mismo número, otro tema), una que no tiene tema y una de una
   sesión que todavía no termina. Las sesiones del curso son las de verdad
   (cursos/recursos/formacion-ajedrez/sesiones.json, que sirve el servidor de
   la prueba). */
function grabacionesDelCurso() {
  const f = (dias) => diaCR(dias * DIA);
  const g = (id, dia, titulo, tema, extra) => Object.assign({ horario_id: id, fecha: dia, titulo, modalidad: "en_linea", youtube_id: "AbCdEfGhIj" + id.slice(-1),
    inicio: enCR(dia, "08:00"), fin: enCR(dia, "12:00"), tema, duracion_seg: 11520 }, extra || {});
  return [
    g("p1", f(-29), "Sesión I", "Encuadre del curso y reglas básicas"),
    g("p2", f(-21), "Sesión II", "Reglas de competición"),
    g("p3", f(-12), "Sesión III", "Pareo suizo en la escuela"),
    g("p4", f(-5), "Sesión IV", null),
    g("p5", f(0), "Sesión V", "Resolución de casos en grupos", { inicio: new Date(Date.now() - HORA).toISOString(), fin: new Date(Date.now() + HORA).toISOString() }),
  ];
}

async function pruebaPresentaciones(browser) {
  console.log("\n=== La presentación junto a la grabación ===");
  const { page, errores, cerrar } = await abrir(browser, cfg({ grabaciones: grabacionesDelCurso() }));
  igual("se ven las cinco grabaciones", await page.$$eval("[data-grabacion]", (bs) => bs.length), 5);
  const decks = await page.$$eval("#calendario-taller [role=listitem]", (ls) => ls.map((l) => {
    const b = l.querySelector("[data-presentacion]");
    return (l.querySelector("[data-grabacion] .font-semibold") || {}).textContent + " → " + (b && b.checkVisibility() ? b.dataset.presentacion : "nada");
  }));
  igual("las sesiones I y II llevan su presentación; la de otro tema, la sin tema y la que no terminó, no", decks.slice(0, 5), [
    "Sesión I → formacion-ajedrez/clase-01", "Sesión II → formacion-ajedrez/clase-02",
    "Sesión III → nada", "Sesión IV → nada", "Sesión V → nada"]);
  igual("la próxima sesión (sin grabación) tampoco", await page.$$eval("[data-grabacion-proxima]", (ts) => ts.map((t) => !!t.parentElement.querySelector("[data-presentacion]"))), [false]);
  igual("el lector de pantalla oye de qué sesión es y que abre una ventana",
    [await page.getByRole("button", { name: "Ver la presentación de la Sesión II", exact: true }).count(),
      await page.$eval('[data-presentacion$="clase-02"]', (b) => b.getAttribute("aria-haspopup"))], [1, "dialog"]);
  igual("el emoji no se lee", await page.$eval('[data-presentacion$="clase-02"] span', (e) => [e.textContent, e.getAttribute("aria-hidden")]), ["📊", "true"]);

  const d2 = JSON.parse(fs.readFileSync(path.join(RAIZ, "cursos/recursos/formacion-ajedrez/presentaciones/clase-02/diapositivas.json"), "utf8")).diapositivas;
  await page.click('[data-presentacion$="clase-02"]');
  await page.waitForFunction(() => { const i = document.querySelector("#vista-previa-cuerpo img"); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 8000 }).catch(() => {});
  const vista = await page.evaluate(() => {
    const d = document.querySelector("dialog[open]"), i = d && d.querySelector("#vista-previa-cuerpo img");
    return { modal: !!d && d.matches(":modal"), titulo: (document.getElementById("vista-previa-titulo") || {}).textContent,
      src: i && i.getAttribute("src"), alt: i && i.alt,
      carga: !!i && i.naturalWidth > 0, foco: document.activeElement && document.activeElement.id, texto: d ? d.innerText : "" };
  });
  igual("al tocarla se abre la vista previa, como ventana sobre la página", [vista.modal, vista.foco], [true, "vista-previa-cerrar"]);
  igual("con la primera lámina de la Sesión II, que sí se ve", [vista.src, vista.carga], ["cursos/recursos/formacion-ajedrez/presentaciones/clase-02/" + d2[0].imagen, true]);
  igual("el título dice la sesión, el tema y la lámina", vista.titulo, "Sesión II · Reglas de competición · 1 de " + d2.length + ": " + d2[0].titulo);
  igual("la lámina lleva su texto para el lector de pantalla", vista.alt, d2[0].texto || d2[0].titulo);
  const conNotas = d2.find((x) => x.notas);
  cierto("las notas del profe no se muestran", !conNotas || !vista.texto.includes(String(conNotas.notas).slice(0, 40)));
  await page.click("#vista-previa-siguiente");
  await page.waitForTimeout(200);
  igual("«Siguiente» pasa a la lámina 2", await page.$eval("#vista-previa-cuerpo img", (i) => i.getAttribute("src")),
    "cursos/recursos/formacion-ajedrez/presentaciones/clase-02/" + d2[1].imagen);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  igual("al cerrarla el foco vuelve al botón", await page.evaluate(() => [!!document.querySelector("dialog[open]"), document.activeElement && document.activeElement.dataset.presentacion]),
    [false, "formacion-ajedrez/clase-02"]);

  const medir = () => page.evaluate(contrasteEnPagina, '[data-presentacion$="clase-02"]');
  const claro = await medir();
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForTimeout(600);
  const oscuro = await medir();
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  cierto(`contraste del botón ≥ 4,5 en claro y en oscuro (${claro}, ${oscuro})`, claro >= 4.5 && oscuro >= 4.5);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForTimeout(200);
  igual("en el celular el botón va debajo de su tarjeta y la página no se desborda", await page.evaluate(() => {
    const b = document.querySelector('[data-presentacion$="clase-01"]').getBoundingClientRect();
    const t = document.querySelector("[data-grabacion]").getBoundingClientRect();
    return [b.top >= t.bottom, b.right <= window.innerWidth, document.documentElement.scrollWidth > window.innerWidth];
  }), [true, true, false]);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await cerrar();

  console.log("\n=== Sin acceso al curso (el worker contesta 403) ===");
  const sin = await abrir(browser, cfg({ grabaciones: grabacionesDelCurso() }), 1200,
    (pg) => pg.route("**/cursos/recursos/formacion-ajedrez/sesiones.json", (r) => r.fulfill({ status: 403, contentType: "text/plain", body: "sin acceso" })));
  igual("las grabaciones salen igual, sin presentaciones", [await sin.page.$$eval("[data-grabacion]", (bs) => bs.length),
    await sin.page.$$eval("[data-presentacion]", (bs) => bs.length)], [5, 0]);
  cierto("sin errores en la página", sin.errores.length === 0, sin.errores.join(" | "));
  await sin.cerrar();
}

(async () => {
  pruebaBase();
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  try {
    await pruebaTaller(browser);
    await pruebaGrabaciones(browser);
    await pruebaPresentaciones(browser);
    await pruebaLoVisto(browser);
    await pruebaPartes(browser);
    await pruebaSinClase(browser);
    await pruebaSinTaller(browser);
    await pruebaTarjeta(browser);
  } catch (e) {
    console.log("  ✗ la prueba se cayó: " + (e.stack || e));
    fallos += 1;
  }
  await browser.close();
  console.log(fallos ? `\n${fallos} comprobación(es) fallaron.` : "\nTodo en orden.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
