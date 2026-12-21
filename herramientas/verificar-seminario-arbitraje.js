#!/usr/bin/env node
/* La sala de seminario de arbitraje (arbitro.html). Ver «La sala de seminario
 * de arbitraje» en docs/decisiones/permisos-y-roles.md.
 *
 * Lo que se rompe acá se rompe CALLADO:
 *  - una política de escritura, o una función sin su revoke, deja que un
 *    árbitro se admita solo o se ponga la nota que quiera;
 *  - la opción buena viaja con la pregunta y cualquiera la lee antes de
 *    contestar;
 *  - una diapositiva o pregunta con una posición inventada (ilegal);
 *  - la pantalla manda la respuesta buena equivocada al barajar las opciones,
 *    o pinta el nombre de un árbitro como HTML;
 *  - la pregunta deja de tapar la diapositiva, una respuesta fija se manda al
 *    elegir, o la solución de un caso del Aula viaja con la pregunta
 *    (migración seminario_como_clase);
 *  - el examen cerrado le sigue enseñando la nota al árbitro, o la entrega
 *    guarda un detalle por pregunta que no cuadra con los aciertos, o el
 *    instructor no ve las notas por pregunta (seminario_examen_por_pregunta);
 *  - la pizarra la puede escribir cualquiera, o el árbitro ve los trazos de
 *    otra diapositiva, o no los ve (seminario_pizarra);
 *  - un árbitro dibuja sin el permiso del instructor, borra lo de otros, o en
 *    el celular los trazos caen en otro lado porque la lámina se apiló
 *    (seminario_pizarra_permiso);
 *  - la portada saca el título por arriba de la lámina (la capa de la
 *    pizarra se metía en el flujo junto al avatar).
 *
 * Primero lee las promesas en la migración y el contenido; después abre
 * arbitro.html con un Supabase de mentira, como instructor y como árbitro.
 *
 * Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
 *       node herramientas/verificar-seminario-arbitraje.js
 */
const fs = require("fs");
const path = require("path");
// El contenido es un archivo del propio repositorio: se corre en un contexto
// aparte (vm) solo para leer su objeto, como hace verificar-aula-arbitraje.js.
const vm = require("vm");
const { Chess } = require("chess.js");
const { chromium } = require("./lib/playwright-con-sesion");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");

let fallos = 0;
function ok(cond, texto) {
  console.log((cond ? "  ✓ " : "  ✗ ") + texto);
  if (!cond) fallos++;
}
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
  else console.log("  ✓ " + nombre);
}

// ---------------------------------------------------------------- la base
console.log("\nLa base (migración seminario_arbitraje)");
const mig = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).filter((f) => /_seminario_arbitraje\.sql$/.test(f));
ok(mig.length === 1, "hay una migración seminario_arbitraje");
const sql = mig.length ? leer("supabase/migraciones/" + mig[0]) : "";
const sinComentarios = sql.replace(/^\s*--.*$/gm, "");
const funcion = (nombre) => (sql.match(new RegExp("create or replace function " + nombre.replace(/\./g, "\\.") + "\\([\\s\\S]*?\\$function\\$;")) || [""])[0];
const TABLAS = ["seminario_salas", "seminario_participantes", "seminario_respuestas", "seminario_examenes"];
ok(/revoke all on public\.seminario_salas, public\.seminario_participantes,\s*public\.seminario_respuestas, public\.seminario_examenes from public, anon, authenticated;/.test(sql),
  "las cuatro tablas: nada para anon, y authenticated solo lee");
ok(!/create policy [a-z_]+ on public\.seminario_[a-z]+\s+for (insert|update|delete|all)/.test(sinComentarios), "ninguna política de escritura");
TABLAS.forEach((t) => ok(new RegExp("alter table public\\." + t + " enable row level security").test(sql), t + " tiene RLS"));
["seminario_salas", "seminario_participantes", "seminario_respuestas"].forEach((t) => {
  ok(new RegExp("create policy verificacion_en_dos_pasos on public\\." + t + " as restrictive").test(sql), t + ": verificación en dos pasos (está en Realtime)");
  ok(new RegExp("alter publication supabase_realtime add table public\\." + t).test(sql), t + " está en Realtime");
});
ok(/create trigger auditar after insert or update or delete on public\.seminario_participantes/.test(sql), "quién entra queda en la bitácora");
ok(/"seminario_participantes"/.test(leer("herramientas/verificar-auditoria.js")), "seminario_participantes está en VIGILADAS");
const preguntar = funcion("public.seminario_preguntar");
ok(/correcta = null/.test(preguntar) && !/p_correcta/.test(preguntar), "lanzar una pregunta NO manda la buena, y la borra");
ok(/pregunta_hasta = least\(pregunta_hasta, now\(\)\)/.test(funcion("public.seminario_revelar")), "mostrar la respuesta cierra la pregunta");
ok(/s\.correcta is not null/.test(funcion("public.seminario_responder")) && /seminario_admitido_en/.test(funcion("public.seminario_responder")),
  "contestar: solo admitido y solo antes de que se muestre la buena");
ok(/seminario_admitido_en/.test(funcion("public.seminario_entregar_examen")) && /do nothing;\s*if not found then raise/.test(funcion("public.seminario_entregar_examen")),
  "el examen: solo admitido y una sola vez");
ok(/c\.organizador_id = s\.instructor_id/.test(funcion("interno.seminario_puede_pedir")) && /yo\.role = 'arbitro'/.test(funcion("interno.seminario_puede_pedir")),
  "pedir entrar: solo una cuenta de árbitro, y a la sala de su organizador (o de administración)");
ok(/coalesce\(cardinality\(public\.arbitros_puedo_dar\(\)\) > 0, false\)/.test(funcion("interno.seminario_puedo_instruir")),
  "abrir una sala: quien puede dar herramientas (con coalesce)");
ok(/seminario_mia_abierta/.test(funcion("public.seminario_decidir")) && /seminario_mia_abierta/.test(funcion("public.seminario_mostrar")),
  "decidir y proyectar: solo el instructor de esa sala abierta");
ok(/revoke execute on function interno\.seminario_puede_pedir\(uuid, uuid\) from public, anon, authenticated/.test(sql), "seminario_puede_pedir no la llama nadie de afuera");
ok(/execute format\('revoke execute on function %s from public, anon', f\)/.test(sql), "las funciones públicas: revoke de public y anon");
ok(/cron\.schedule\('cerrar-seminarios-inactivos'/.test(sql), "la sala sin movimiento se cierra sola");

console.log("\nLa base (migración seminario_como_clase: la sala como una clase)");
const mig2 = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).filter((f) => /_seminario_como_clase\.sql$/.test(f));
ok(mig2.length === 1, "hay una migración seminario_como_clase");
const sql2 = mig2.length ? leer("supabase/migraciones/" + mig2[0]) : "";
const sin2 = sql2.replace(/^\s*--.*$/gm, "");
const funcion2 = (nombre) => (sql2.match(new RegExp("create or replace function " + nombre.replace(/\./g, "\\.") + "\\([\\s\\S]*?\\$function\\$;")) || [""])[0];
ok(/puede_cambiar boolean not null default false/.test(sql2), "por defecto la respuesta NO se puede cambiar");
ok(/sin_distracciones boolean not null default true/.test(sql2), "por defecto la clase va sin distracciones");
ok(/num_nonnulls\(opcion, datos\) = 1/.test(sql2), "una respuesta es una opción o unos datos, nunca las dos ni ninguna");
ok(/alter table public\.seminario_manos enable row level security/.test(sql2), "seminario_manos tiene RLS");
ok(/create policy verificacion_en_dos_pasos on public\.seminario_manos as restrictive/.test(sql2), "seminario_manos: verificación en dos pasos (está en Realtime)");
ok(/alter publication supabase_realtime add table public\.seminario_manos/.test(sql2), "seminario_manos está en Realtime");
ok(!/create policy [a-z_]+ on public\.seminario_[a-z]+\s+for (insert|update|delete|all)/.test(sin2), "ninguna política de escritura nueva");
ok(/revoke all on public\.seminario_manos from public, anon, authenticated/.test(sql2), "seminario_manos: nada para anon, y authenticated solo lee");
const lanzarF = funcion2("public.seminario_lanzar");
ok(/seminario_mia_abierta/.test(lanzarF) && /correcta = null/.test(lanzarF) && /solucion = null/.test(lanzarF), "lanzar: solo el instructor, y borra la buena y la solución anteriores");
ok(/\?\| array\['correcta', 'solucion'/.test(lanzarF), "lanzar rechaza una pregunta que traiga la respuesta");
const guardarF = funcion2("interno.seminario_guardar_respuesta");
ok(/where s\.puede_cambiar/.test(guardarF) || /s\.puede_cambiar/.test(guardarF), "cambiar la respuesta solo si el instructor lo permitió");
ok(/no se puede cambiar/.test(guardarF), "y si no, lo dice");
ok(/seminario_admitido_en/.test(funcion2("public.seminario_mano")), "levantar la mano: solo admitido");
ok(/seminario_mia_abierta/.test(funcion2("public.seminario_palabra")) && /seminario_mia_abierta/.test(funcion2("public.seminario_enfoque")), "dar la palabra y el enfoque: solo el instructor");
ok(/revoke execute on function interno\.seminario_guardar_respuesta/.test(sql2), "seminario_guardar_respuesta no la llama nadie de afuera");
["seminario_lanzar", "seminario_resolver", "seminario_enfoque", "seminario_palabra", "seminario_responder_caso", "seminario_mano", "seminario_salir"].forEach((f) =>
  ok(new RegExp("revoke execute on function public\\." + f + "\\([^)]*\\) from public, anon").test(sql2) || new RegExp("'public\\." + f + "\\(").test(sql2), f + ": revoke de public y anon"));
ok((sin2.match(/auth\.uid\(\)/g) || []).length === (sin2.match(/\(select auth\.uid\(\)\)/g) || []).length, "auth.uid() siempre envuelto en (select …)");

console.log("\nLa base (migración seminario_examen_por_pregunta)");
const mig3 = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).filter((f) => /_seminario_examen_por_pregunta\.sql$/.test(f));
ok(mig3.length === 1, "hay una migración seminario_examen_por_pregunta");
const sql3 = mig3.length ? leer("supabase/migraciones/" + mig3[0]) : "";
const sin3 = sql3.replace(/^\s*--.*$/gm, "");
ok(/drop function public\.seminario_entregar_examen\(uuid, integer, integer\);/.test(sin3), "se borra la entrega de tres argumentos (dos versiones serían ambiguas)");
ok(/p_detalle jsonb default null/.test(sin3), "la página vieja sigue entregando sin detalle");
ok(/jsonb_array_length\(p_detalle\) <> p_total/.test(sin3) && /<> p_aciertos then/.test(sin3), "el detalle tiene que cuadrar con las preguntas y los aciertos");
ok(/seminario_admitido_en/.test(sin3) && /examen_abierto/.test(sin3) && /do nothing;\s*if not found then raise/.test(sin3), "la entrega sigue siendo solo de un admitido, con el examen abierto y una vez");
ok(/coalesce\(s\.instructor_id = \(select auth\.uid\(\)\) or public\.soy_admin\(\), false\)/.test(sin3), "las notas (con el detalle) son solo del instructor o de administración");
["seminario_entregar_examen(uuid, integer, integer, jsonb)", "seminario_examenes_de(uuid)"].forEach((f) =>
  ok(sin3.includes("revoke execute on function public." + f + " from public, anon;"), f.split("(")[0] + ": revoke de public y anon"));
ok((sin3.match(/auth\.uid\(\)/g) || []).length === (sin3.match(/\(select auth\.uid\(\)\)/g) || []).length, "auth.uid() siempre envuelto en (select …)");

console.log("\nLa base (migración seminario_pizarra)");
const mig4 = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).filter((f) => /_seminario_pizarra\.sql$/.test(f));
ok(mig4.length === 1, "hay una migración seminario_pizarra");
const sin4 = (mig4.length ? leer("supabase/migraciones/" + mig4[0]) : "").replace(/^\s*--.*$/gm, "");
ok(/perform interno\.seminario_mia_abierta\(p_sala\);/.test(sin4), "la pizarra la escribe solo el instructor de la sala abierta");
ok(/octet_length\(pizarra::text\) <= 200000/.test(sin4) && /jsonb_array_length\(p_pizarra->'trazos'\) > 400/.test(sin4), "con tope de tamaño y de trazos");
ok(!/create policy/.test(sin4), "sin política de escritura nueva");
ok(sin4.includes("revoke execute on function public.seminario_pizarra(uuid, jsonb) from public, anon;"), "seminario_pizarra: revoke de public y anon");

console.log("\nLa base (migración seminario_pizarra_permiso)");
const mig5 = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).filter((f) => /_seminario_pizarra_permiso\.sql$/.test(f));
ok(mig5.length === 1, "hay una migración seminario_pizarra_permiso");
const sin5 = (mig5.length ? leer("supabase/migraciones/" + mig5[0]) : "").replace(/^\s*--.*$/gm, "");
const permisoF = (sin5.match(/create function public\.seminario_pizarra_permiso[\s\S]*?\$\$;/) || [""])[0];
const trazoF = (sin5.match(/create function public\.seminario_pizarra_trazo[\s\S]*?\$\$;/) || [""])[0];
ok(/seminario_mia_abierta/.test(permisoF) && /estado = 'admitido'/.test(permisoF), "dar la pizarra: solo el instructor, y a alguien admitido");
ok(/seminario_admitido_en/.test(trazoF) && /coalesce\(s\.pizarra_de = v_yo, false\)/.test(trazoF), "dibujar: solo el árbitro con el permiso (con coalesce)");
ok(/for update/.test(trazoF) && /\|\| jsonb_build_array/.test(trazoF), "agrega un trazo con la fila bloqueada: no reemplaza la lista");
ok(/x->>'a' = v_yo::text/.test(trazoF), "deshacer quita solo un trazo suyo");
ok(/'d', s\.diapositiva/.test(trazoF), "el trazo cae en la diapositiva que se proyecta");
["seminario_pizarra_permiso(uuid, uuid)", "seminario_pizarra_trazo(uuid, jsonb, boolean)"].forEach((f) =>
  ok(sin5.includes("revoke execute on function public." + f + " from public, anon;"), f.split("(")[0] + ": revoke de public y anon"));
ok(!/create policy/.test(sin5), "sin política de escritura nueva");
ok((sin5.match(/auth\.uid\(\)/g) || []).length === (sin5.match(/\(select auth\.uid\(\)\)/g) || []).length, "auth.uid() siempre envuelto en (select …)");

// ---------------------------------------------------------------- el contenido
console.log("\nEl contenido (js/arbitro-seminario/contenido.js)");
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(leer("js/arbitro-seminario/contenido.js"), ctx);
const C = ctx.window.SEMINARIO_CONTENIDO;
const temas = [];
C.modulos.forEach((m) => m.temas.forEach((t) => temas.push(t)));
igual("tres días con cinco temas cada uno", C.modulos.map((m) => m.temas.length), [5, 5, 5]);
const ids = temas.map((t) => t.id);
ok(ids.every((id) => /^[a-z0-9-]{1,64}$/.test(id)) && new Set(ids).size === ids.length, "los ids de los temas son únicos y caben en seminario_salas.tema");
ok(temas.every((t) => t.diapositivas.length > 0 && t.diapositivas.length <= 200), "cada tema tiene diapositivas (y menos de 200)");
const fens = [];
temas.forEach((t) => { t.diapositivas.forEach((d) => d.fen && fens.push([t.id, d.fen])); t.preguntas.forEach((q) => q.fen && fens.push([t.id, q.fen])); });
const ilegales = fens.filter(([, f]) => { const v = new Chess().validate_fen(f); if (!v.valid) return true; const g = new Chess(f); return !g.fen(); });
igual("cada posición es un FEN legal (" + fens.length + ")", ilegales, []);
// Un rey en jaque del bando que no mueve es ilegal aunque el FEN sea válido.
const reyColgado = fens.filter(([, f]) => { const g = new Chess(f); const p = f.split(" "); p[1] = p[1] === "w" ? "b" : "w"; p[3] = "-"; const h = new Chess(); return h.load(p.join(" ")) && h.in_check(); });
igual("ningún bando que no mueve está en jaque", reyColgado, []);
const malas = [];
temas.forEach((t) => t.preguntas.forEach((q, i) => { if (!(q.opciones.length >= 2 && q.opciones.length <= 6 && q.correcta >= 0 && q.correcta < q.opciones.length)) malas.push(t.id + "#" + (i + 1)); }));
C.examen.forEach((q, i) => { if (!(q.opciones.length >= 2 && q.opciones.length <= 6 && q.correcta >= 0 && q.correcta < q.opciones.length)) malas.push("examen#" + (i + 1)); });
igual("cada pregunta tiene de 2 a 6 opciones y su buena existe", malas, []);
ok(C.examen.length >= 25, "el banco del examen alcanza para 25 preguntas (" + C.examen.length + ")");
ok(!/<[a-z]/i.test(JSON.stringify(C)), "el contenido no trae HTML");

// ---------------------------------------------------------------- el congresillo del Metropolitano
console.log("\nEl congresillo del Metropolitano (js/arbitro-seminario/metropolitano.js)");
const ctxM = { window: {} };
vm.createContext(ctxM);
["js/arbitro-seminario/contenido.js", "js/arbitro-seminario/metropolitano.js"].forEach((r) => vm.runInContext(leer(r), ctxM));
const CM = ctxM.window.SEMINARIO_CONTENIDO, CONGRESILLO = CM.modulos[0];
igual("va primero, y el seminario AF y su examen quedan iguales", [CONGRESILLO.id, JSON.stringify(CM.modulos.slice(1)) === JSON.stringify(C.modulos), JSON.stringify(CM.examen) === JSON.stringify(C.examen)], ["metropolitano-2026", true, true]);
const temasM = CONGRESILLO.temas, laminas = [].concat(...temasM.map((t) => t.diapositivas.map((d) => Object.assign({ tema: t.id }, d))));
const idsM = [].concat(...CM.modulos.map((m) => m.temas.map((t) => t.id)));
ok(idsM.every((id) => /^[a-z0-9-]{1,64}$/.test(id)) && new Set(idsM).size === idsM.length, "los ids de todos los temas son únicos y caben en seminario_salas.tema");
igual("cada pregunta tiene de 2 a 6 opciones distintas, su buena y su explicación", temasM.map((t) => t.preguntas.filter((q) => !(q.opciones.length >= 2 && q.opciones.length <= 6 && new Set(q.opciones).size === q.opciones.length && q.opciones[q.correcta] && q.explicacion)).map((q) => q.texto)).flat(), []);
ok(!/<[a-z]/i.test(JSON.stringify(CONGRESILLO)), "no trae HTML");
const REGLAS = require("../js/metropolitano-reglas.js");
const lamina = (titulo) => JSON.stringify(laminas.find((d) => d.titulo === titulo) || "");
igual("los ritmos son los de las bases", ["A", "B", "U14", "BLITZ"].filter((k) => !new RegExp('"' + { A: "A", B: "B", U14: "U14", BLITZ: "Blitz" }[k] + " \\([^\"]*: " + REGLAS.TORNEOS[k].ritmo.replace("+", "\\+") + '"').test(lamina("Cuatro torneos, cuatro ritmos"))), []);
const horasDe = (k, dia) => REGLAS.HORARIOS[k].filter((r) => r[1] === dia + "/12").map((r) => r[2]);
const unir = (h) => h.slice(0, -1).join(", ") + (h.length > 1 ? " y " : "") + h[h.length - 1];
const AB = lamina("Horario: A y B"), U = lamina("Horario: U14 y Blitz");
igual("el horario es el de las bases", [
  ...["A", "B"].map((k) => ["26", "27", "28", "29"].every((d) => AB.includes('"' + k + ", del 26 al 29: " + unir(horasDe(k, d)) + '"')) && AB.includes('"' + k + ", ronda 9 (día 30): " + unir(horasDe(k, "30")) + '"')),
  ...["27", "28", "29"].map((d) => U.includes('"' + d + " de diciembre: " + unir(horasDe("U14", d)) + '"')),
  U.includes("ronda 9, a las " + unir(horasDe("U14", "30"))), U.includes('"Blitz: 30 de diciembre, a las ' + unir(horasDe("BLITZ", "30")) + '"')], Array(7).fill(true));
const conImagen = laminas.filter((d) => d.imagen);
igual("cada captura existe y dice qué muestra (" + conImagen.length + ")", conImagen.filter((d) => !fs.existsSync(path.join(RAIZ, d.imagen.archivo)) || !(d.imagen.texto || "").trim() || d.imagen.ancho < 50).map((d) => d.titulo), []);

// ---------------------------------------------------------------- en el navegador
function cliente(c) {
  return `(function(){
    const C = ${JSON.stringify(c)};
    window.__rpc = [];
    const chain = (data) => { const b = {}; ["select","eq","neq","in","is","or","order","limit","range","gte","lte","gt","lt","ilike","not","filter","contains","match"].forEach((m) => b[m] = () => b);
      b.maybeSingle = () => Promise.resolve({ data: Array.isArray(data) ? (data[0] || null) : data, error: null });
      b.single = b.maybeSingle;
      b.then = (ok, ko) => Promise.resolve({ data: Array.isArray(data) ? data : [], error: null, count: 0 }).then(ok, ko);
      b.insert = b.update = b.upsert = b.delete = () => b; return b; };
    const canal = { on() { return canal; }, subscribe() { return canal; }, send() { return Promise.resolve(); }, track() { return Promise.resolve(); }, unsubscribe() {} };
    window.SUPABASE_URL = "https://prueba.supabase.co"; window.SUPABASE_ANON_KEY = "anon";
    window.sb = {
      auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: "yo" }, access_token: "t" } } }),
              getUser: () => Promise.resolve({ data: { user: { id: "yo" } } }),
              onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
              signOut: () => Promise.resolve({ error: null }) },
      from: (t) => chain(t === "profiles" ? C.perfil : (C.tablas && C.tablas[t]) || null),
      rpc: (nombre, args) => { window.__rpc.push([nombre, args || null]);
        // Lo que una llamada cambia en la base (C.despues[nombre]), como lo cambiaría la base de verdad.
        if (C.despues && C.despues[nombre]) Object.assign(C.rpc, C.despues[nombre]);
        if (nombre === "seminario_entregar_examen") return Promise.resolve({ data: Math.round(args.p_aciertos * 10000 / args.p_total) / 100, error: null });
        return Promise.resolve({ data: nombre in C.rpc ? C.rpc[nombre] : null, error: null }); },
      channel: () => canal, removeChannel: () => {},
    };
  })();`;
}
async function abrir(browser, c) {
  const ctx2 = await browser.newContext({ serviceWorkers: "block" });
  const page = await ctx2.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/vendor/supabase.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: cliente(c) }));
  await page.route("https://prueba.supabase.co/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await page.goto(BASE + "/arbitro.html", { waitUntil: "domcontentloaded" });
  return { ctx: ctx2, page, errores };
}
const llamadas = (page, n) => page.evaluate((x) => window.__rpc.filter((r) => r[0] === x).map((r) => r[1]), n);
const NOMBRE_RARO = '<img src=x onerror="window.__xss=1">Luis';
const ARB = { full_name: "Luis Mora", role: "arbitro", is_admin: false };
const SALA = { id: "sala-1", instructor_id: "otro", titulo: "Seminario AF", cerrada_en: null, tema: "ilegal", diapositiva: 3,
  pregunta_id: null, pregunta: null, pregunta_hasta: null, correcta: null, solucion: null, examen_abierto: false, sin_distracciones: false, puede_cambiar: false };

(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });

  console.log("\narbitro.html, árbitro sin sala abierta");
  {
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: { mis_herramientas: [], mi_acceso: { vigente: false, motivo: "arbitro" }, seminario_salas_para_mi: [] } });
    await page.waitForFunction(() => !document.getElementById("seminario-caja").hidden, null, { timeout: 15000 });
    igual("ve la sección y que no hay sala", (await page.textContent("#seminario")).includes("No hay ninguna sala abierta"), true);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, árbitro con una sala abierta");
  {
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: { mis_herramientas: [], mi_acceso: { vigente: false, motivo: "arbitro" },
      seminario_salas_para_mi: [{ sala_id: "sala-1", titulo: NOMBRE_RARO, instructor: "Oscar", abierta_en: "2026-11-16T10:00:00Z", mi_estado: null }],
      seminario_pedir_entrar: "esperando" } });
    await page.waitForSelector("#seminario button:has-text('Pedir entrar')", { timeout: 15000 });
    igual("el título se pinta literal, nunca como HTML", await page.evaluate(() => [!!window.__xss, document.querySelectorAll("#seminario img").length]), [false, 0]);
    await page.click("#seminario button:has-text('Pedir entrar')");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_pedir_entrar"));
    igual("«Pedir entrar» manda la sala", await llamadas(page, "seminario_pedir_entrar"), [{ p_sala: "sala-1" }]);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  const ADMITIDO = { mis_herramientas: [], mi_acceso: { vigente: false, motivo: "arbitro" },
    seminario_salas_para_mi: [{ sala_id: "sala-1", titulo: "Seminario AF", instructor: "Oscar", abierta_en: "2026-11-16T10:00:00Z", mi_estado: "admitido" }] };
  const confirmar = (page, texto) => page.click("dialog[open] button:has-text('" + texto + "')");

  console.log("\narbitro.html, árbitro admitido: la pregunta encima de la diapositiva, sin cambiar la respuesta");
  {
    const hasta = new Date(Date.now() + 60000).toISOString();
    const sala = Object.assign({}, SALA, { pregunta_id: "ilegal#1-x", pregunta: { texto: "¿Qué decide el árbitro?", opciones: ["Uno", "Dos", "Tres"] }, pregunta_hasta: hasta, puede_cambiar: false });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: ADMITIDO, tablas: { seminario_salas: sala } });
    await page.waitForSelector(".sem-vista .sem-diapositiva .sem-diap-titulo", { timeout: 15000 });
    const titulo = C.modulos[0].temas.find((t) => t.id === "ilegal").diapositivas[3].titulo;
    igual("ve la diapositiva que proyecta el instructor", (await page.textContent(".sem-vista .sem-diap-titulo")).includes(titulo), true);
    igual("el tablero de la diapositiva se pinta", await page.evaluate(() => document.querySelectorAll(".sem-vista .example-board *").length > 20), true);
    await page.waitForSelector(".sem-capa .sem-opcion", { timeout: 10000 });
    igual("ve las tres opciones", await page.$$eval(".sem-opcion", (bs) => bs.length), 3);
    // Encima: la pregunta empieza donde empieza la diapositiva y la tapa.
    igual("la pregunta va ENCIMA de la diapositiva (misma celda) y lo tapado queda inerte", await page.evaluate(() => {
      const v = document.querySelector(".sem-vista").getBoundingClientRect(), q = document.querySelector(".sem-capa").getBoundingClientRect();
      return [q.top < v.top + 40, q.top < v.bottom, document.querySelector(".sem-vista").inert];
    }), [true, true, true]);
    await page.click(".sem-opcion >> nth=1");
    igual("elegir no manda nada todavía: hay que enviarla", (await llamadas(page, "seminario_responder")).length, 0);
    igual("la opción elegida queda marcada", await page.$$eval(".sem-opcion", (bs) => bs.map((b) => b.getAttribute("aria-pressed"))), ["false", "true", "false"]);
    await page.click(".sem-capa button:has-text('Enviar mi respuesta')");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_responder"));
    igual("«Enviar mi respuesta» manda sala, pregunta y opción", await llamadas(page, "seminario_responder"), [{ p_sala: "sala-1", p_pregunta_id: "ilegal#1-x", p_opcion: 1 }]);
    await page.waitForFunction(() => document.querySelector(".sem-opcion").disabled);
    igual("ya enviada, las opciones quedan cerradas", await page.$$eval(".sem-opcion", (bs) => bs.every((b) => b.disabled)), true);
    await page.click("button:has-text('Ver la diapositiva')");
    igual("«Ver la diapositiva» recoge la pregunta", await page.evaluate(() => [document.querySelector(".sem-capa").checkVisibility(), document.querySelector(".sem-vista").inert]), [false, false]);
    await page.click("button:has-text('Volver a la pregunta')");
    igual("y «Volver a la pregunta» la trae", await page.evaluate(() => document.querySelector(".sem-capa").checkVisibility()), true);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, árbitro admitido: si el instructor lo permite, se cambia");
  {
    const sala = Object.assign({}, SALA, { pregunta_id: "p2", pregunta: { texto: "¿Y ahora?", opciones: ["Uno", "Dos"] }, pregunta_hasta: new Date(Date.now() + 60000).toISOString(), puede_cambiar: true });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: ADMITIDO, tablas: { seminario_salas: sala } });
    await page.waitForSelector(".sem-capa .sem-opcion", { timeout: 15000 });
    await page.click(".sem-opcion >> nth=0");
    await page.waitForFunction(() => window.__rpc.filter((r) => r[0] === "seminario_responder").length === 1);
    await page.waitForFunction(() => !document.querySelector(".sem-opcion").disabled);
    await page.click(".sem-opcion >> nth=1");
    await page.waitForFunction(() => window.__rpc.filter((r) => r[0] === "seminario_responder").length === 2);
    igual("cada elección se manda sola", (await llamadas(page, "seminario_responder")).map((x) => x.p_opcion), [0, 1]);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, árbitro admitido: un caso con campos");
  {
    const pregunta = { titulo: "Ajuste de reloj", texto: "¿Cómo quedan los relojes?", campos: [
      { id: "w", grupo: "Los relojes", etiqueta: "Blancas (h:mm:ss)", tipo: "tiempo" },
      { id: "decision", grupo: "La decisión", etiqueta: "¿Qué hace el árbitro?", tipo: "elige", opciones: [{ v: "a", t: "Sigue" }, { v: "b", t: "Para" }] }] };
    const sala = Object.assign({}, SALA, { pregunta_id: "caso-1", pregunta, pregunta_hasta: new Date(Date.now() + 60000).toISOString(), puede_cambiar: false });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: ADMITIDO, tablas: { seminario_salas: sala } });
    await page.waitForSelector(".sem-capa .sem-campos", { timeout: 15000 });
    await page.fill(".sem-campos input[name=w]", "1:25:00");
    await page.selectOption(".sem-campos select[name=decision]", "b");
    await page.click(".sem-campos button:has-text('Enviar mi respuesta')");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_responder_caso"));
    igual("manda los datos del caso", await llamadas(page, "seminario_responder_caso"), [{ p_sala: "sala-1", p_pregunta_id: "caso-1", p_datos: { w: "1:25:00", decision: "b" } }]);
    igual("y los campos quedan cerrados", await page.$$eval(".sem-campos .sem-input", (xs) => xs.every((x) => x.disabled)), true);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, árbitro admitido: sin distracciones, la mano y salir");
  {
    const sala = Object.assign({}, SALA, { sin_distracciones: true });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: Object.assign({ seminario_salir: null }, ADMITIDO), tablas: { seminario_salas: sala },
      despues: { seminario_salir: { seminario_salas_para_mi: [Object.assign({}, ADMITIDO.seminario_salas_para_mi[0], { mi_estado: "salio" })] } } });
    await page.waitForSelector("#seminario-caja.sem-enfoque", { timeout: 15000 });
    igual("la sala ocupa toda la ventana y lo demás queda inerte", await page.evaluate(() => {
      const r = document.getElementById("seminario-caja").getBoundingClientRect();
      return [getComputedStyle(document.getElementById("seminario-caja")).position, r.top === 0 && Math.round(r.width) === innerWidth,
        !!document.getElementById("herramientas-caja").closest("[inert]")];
    }), ["fixed", true, true]);
    await page.click("button:has-text('Levantar la mano')");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_mano"));
    igual("«Levantar la mano» la levanta", await llamadas(page, "seminario_mano"), [{ p_sala: "sala-1", p_arriba: true }]);
    await page.click("button:has-text('Salir de la clase')");
    await confirmar(page, "Salir de la clase");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_salir"));
    igual("«Salir de la clase» pide confirmar y sale", await llamadas(page, "seminario_salir"), [{ p_sala: "sala-1" }]);
    await page.waitForFunction(() => !document.getElementById("seminario-caja").classList.contains("sem-enfoque"));
    igual("al salir, la página vuelve a estar entera", await page.evaluate(() => !document.getElementById("herramientas-caja").closest("[inert]")), true);
    await page.waitForSelector("text=Saliste de la clase");
    igual("y la lista dice que salió", (await page.textContent("#seminario")).includes("Saliste de la clase"), true);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, árbitro admitido: el examen, una pregunta a la vez y con dibujo");
  {
    const sala = Object.assign({}, SALA, { examen_abierto: true });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: ADMITIDO, tablas: { seminario_salas: sala, seminario_examenes: null } });
    await page.waitForSelector("button:has-text('Empezar el examen')", { timeout: 15000 });
    await page.click("button:has-text('Empezar el examen')");
    igual("25 preguntas", await page.$$eval(".sem-examen-preg", (f) => f.length), 25);
    igual("se ve una sola a la vez", await page.$$eval(".sem-examen-preg", (f) => f.filter((x) => x.checkVisibility()).length), 1);
    igual("cada pregunta trae su dibujo (o su tablero)", await page.$$eval(".sem-examen-preg .sem-ex-img", (xs) => xs.filter((x) => x.querySelector("svg, .example-board *")).length), 25);
    const banco = C.examen.map((q) => [q.texto, q.opciones[q.correcta]]);
    for (let n = 0; n < 25; n++) {
      await page.evaluate((b) => {
        const fs = [...document.querySelectorAll(".sem-examen-preg")].find((x) => !x.hidden);
        const buena = new Map(b).get(fs.querySelector("legend").textContent.replace(/^\d+\.\s/, ""));
        [...fs.querySelectorAll("label")].find((l) => l.querySelector(".sem-ex-op-t").textContent === buena).querySelector("input").click();
      }, banco);
      if (n < 24) await page.click(".sem-ex-nav button:has-text('Siguiente')");
    }
    igual("el mapa marca las 25 contestadas", await page.$$eval(".sem-ex-num.sem-ex-num-ya", (b) => b.length), 25);
    await page.click(".sem-ex-nav button:has-text('Entregar el examen')");
    await confirmar(page, "Entregar el examen");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_entregar_examen"));
    const ent = await llamadas(page, "seminario_entregar_examen");
    igual("todo bien: entrega 25 de 25", ent.map((x) => [x.p_sala, x.p_aciertos, x.p_total]), [["sala-1", 25, 25]]);
    const det = ent[0].p_detalle || [];
    igual("con el detalle pregunta por pregunta: enunciado, acierto y la opción del banco (sin barajar)",
      [det.length, det.every((d) => d.ok && C.examen[d.i] && C.examen[d.i].texto === d.t && d.r === C.examen[d.i].correcta), new Set(det.map((d) => d.i)).size], [25, true, 25]);
    await page.waitForSelector(".sem-nota-grande");
    igual("y enseña la nota exacta", (await page.textContent(".sem-nota-grande")).trim(), "Tu nota: 100,00 / 100");
    igual("el repaso trae las 25 con su dibujo", await page.$$eval(".sem-revision li .sem-ex-img", (xs) => xs.length), 25);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, árbitro que ya entregó: la nota solo mientras el examen está abierto");
  for (const abierto of [true, false]) {
    const sala = Object.assign({}, SALA, { examen_abierto: abierto });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: ADMITIDO, tablas: { seminario_salas: sala, seminario_examenes: { aciertos: 2, total: 25, nota: 8 } } });
    await page.waitForSelector(".sem-escenario", { timeout: 15000 });
    if (abierto) await page.waitForSelector(".sem-nota-grande", { timeout: 5000 }).catch(() => {}); else await page.waitForTimeout(800);
    const vis = await page.evaluate(() => { const n = document.querySelector(".sem-nota-grande"); return [!!(n && n.checkVisibility()), document.querySelector(".sem-examen-caja").textContent.trim() === ""]; });
    igual(abierto ? "abierto: le sale su nota" : "cerrado: ya no le sale nada del examen", vis, abierto ? [true, false] : [false, true]);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, árbitro admitido: la pizarra del instructor, solo en su diapositiva");
  for (const [d, esperados] of [[3, 2], [4, 0]]) {
    const pz = { tema: "ilegal", d, trazos: [{ c: "rojo", g: 3, p: [[100, 100], [300, 300]] }, { c: "javascript:alert(1)", g: 7, p: [[500, 500]] }] };
    const sala = Object.assign({}, SALA, { pizarra: pz });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: ADMITIDO, tablas: { seminario_salas: sala } });
    await page.waitForSelector(".sem-vista .sem-l-marco svg.sem-pizarra", { state: "attached", timeout: 15000 });
    const r = await page.evaluate(() => { const svg = document.querySelector(".sem-vista svg.sem-pizarra");
      return [svg.querySelectorAll("path").length, [...svg.querySelectorAll("path")].map((x) => x.getAttribute("stroke")), getComputedStyle(svg).pointerEvents, document.querySelector(".sem-vista .sem-sr").textContent]; });
    if (esperados) igual("trazos de esta diapositiva: se ven, un color raro sale rojo, y no se puede dibujar", r, [2, ["#dc2626", "#dc2626"], "none", "Hay 2 trazos dibujados en la pizarra sobre esta diapositiva."]);
    else igual("trazos de otra diapositiva: no se ven", [r[0], r[3]], [0, ""]);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, árbitro en el celular: con dibujos, la lámina se ve como en el proyector");
  for (const conTrazos of [true, false]) {
    const pz = { tema: "ilegal", d: 3, trazos: conTrazos ? [{ c: "azul", g: 3, p: [[480, 500], [520, 500]] }] : [] };
    const sala = Object.assign({}, SALA, { pizarra: pz });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: ADMITIDO, tablas: { seminario_salas: sala } });
    await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForSelector(".sem-vista .sem-l-marco svg.sem-pizarra", { state: "attached", timeout: 15000 });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const art = document.querySelector(".sem-vista .sem-lamina"), marco = art.querySelector(".sem-l-marco"), vista = document.querySelector(".sem-vista");
      const a = art.getBoundingClientRect(), r = marco.getBoundingClientRect(), v = vista.getBoundingClientRect();
      const path = art.querySelector("svg.sem-pizarra path"), b = path ? path.getBoundingClientRect() : null;
      const nota = document.querySelector(".sem-pizarra-nota");
      return { fija: art.classList.contains("sem-l-fija"), proporcion: Math.round(r.height / r.width * 100) / 100, cabe: a.right <= v.right + 1 && a.left >= v.left - 1,
        centro: b ? [Math.round(((b.left + b.right) / 2 - r.left) / r.width * 100), Math.round(((b.top + b.bottom) / 2 - r.top) / r.height * 100)] : null,
        nota: !!(nota && nota.checkVisibility()) };
    });
    if (conTrazos) igual("con trazos: 16:9, cabe en la pantalla, el trazo cae en el centro y lo avisa", [m.fija, m.proporcion, m.cabe, m.centro, m.nota], [true, 0.56, true, [50, 50], true]);
    else igual("sin trazos: la lámina se apila como siempre", [m.fija, m.proporcion !== 0.56, m.nota], [false, true, false]);
    if (process.env.SEMINARIO_FOTOS && conTrazos) await (await page.$(".sem-escenario")).screenshot({ path: path.join(process.env.SEMINARIO_FOTOS, "pizarra-celular.png") });
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, árbitro: la pizarra solo con el permiso del instructor");
  for (const conPermiso of [false, true]) {
    const sala = Object.assign({}, SALA, { pizarra: null, pizarra_de: conPermiso ? "yo" : "otro" });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ARB, rpc: ADMITIDO, tablas: { seminario_salas: sala } });
    await page.waitForSelector(".sem-vista .sem-l-marco svg.sem-pizarra", { state: "attached", timeout: 15000 });
    const vis = await page.evaluate(() => { const b = document.querySelector(".sem-pizarra-barra"); return !!(b && b.checkVisibility()); });
    if (!conPermiso) { igual("sin permiso: no hay barra ni se puede dibujar", [vis, await page.$eval(".sem-vista svg.sem-pizarra", (x) => getComputedStyle(x).pointerEvents)], [false, "none"]); await c.close(); continue; }
    igual("con permiso: sale la barra y el aviso", [vis, (await page.textContent("#seminario")).includes("El instructor te dio la pizarra")], [true, true]);
    await page.click(".sem-pizarra-barra button:has-text('Pizarra')");
    const caja = await page.$eval(".sem-vista svg.sem-pizarra", (x) => { x.scrollIntoView({ block: "center", behavior: "instant" }); const r = x.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    await page.mouse.move(caja[0] + caja[2] * 0.3, caja[1] + caja[3] * 0.3);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) await page.mouse.move(caja[0] + caja[2] * 0.3, caja[1] + caja[3] * (0.3 + i * 0.06));
    await page.mouse.up();
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_pizarra_trazo"), null, { timeout: 5000 });
    const t1 = (await llamadas(page, "seminario_pizarra_trazo"))[0];
    igual("su trazo va solo, sin la lista ni su autor, para agregarlo", [t1.p_sala, t1.p_quitar, Object.keys(t1.p_trazo).sort(), t1.p_trazo.p.length > 2], ["sala-1", false, ["c", "g", "p"], true]);
    igual("no puede borrar todo", await page.$$eval(".sem-pizarra-barra button", (bs) => bs.some((b) => b.textContent.includes("Borrar todo"))), false);
    await page.click(".sem-pizarra-barra button:has-text('Deshacer mi último')");
    await page.waitForFunction(() => window.__rpc.filter((r) => r[0] === "seminario_pizarra_trazo").length === 2, null, { timeout: 5000 });
    igual("«Deshacer» pide quitar el último suyo", (await llamadas(page, "seminario_pizarra_trazo"))[1], { p_sala: "sala-1", p_trazo: null, p_quitar: true });
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  const ORG = { full_name: "Oscar", role: "profesor", is_admin: false };
  // Dos entregas con el detalle (Luis falla la segunda) y una vieja sin él.
  const q0 = C.examen[0], q1 = C.examen[1], malaQ1 = q1.correcta === 0 ? 1 : 0;
  const NOTAS_CON_DETALLE = [
    { arbitro_id: "a2", nombre: "Ana", aciertos: 2, total: 2, nota: 100, entregado_en: "2026-12-20T10:00:00Z",
      detalle: [{ i: 0, t: q0.texto, ok: true, r: q0.correcta }, { i: 1, t: q1.texto, ok: true, r: q1.correcta }] },
    { arbitro_id: "a3", nombre: "Luis", aciertos: 1, total: 2, nota: 50, entregado_en: "2026-12-20T10:01:00Z",
      detalle: [{ i: 0, t: q0.texto, ok: true, r: q0.correcta }, { i: 1, t: q1.texto, ok: false, r: malaQ1 }] },
    { arbitro_id: "a4", nombre: "Vieja", aciertos: 20, total: 25, nota: 80, entregado_en: "2026-12-19T10:00:00Z", detalle: null }];
  console.log("\narbitro.html, instructor sin sala");
  {
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ORG, rpc: { mis_herramientas: [], mi_acceso: { vigente: true, motivo: "equipo" }, arbitros_puedo_dar: ["pareo"], seminario_abrir: "sala-1" } });
    await page.waitForSelector("#seminario button:has-text('Abrir la sala')", { timeout: 15000 });
    igual("dice que está cerrada", (await page.textContent("#seminario")).includes("La sala está cerrada"), true);
    await page.click("#seminario button:has-text('Abrir la sala')");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_abrir"));
    igual("«Abrir la sala» manda el nombre", await llamadas(page, "seminario_abrir"), [{ p_titulo: "Seminario de Árbitro FIDE" }]);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  console.log("\narbitro.html, instructor con la sala abierta");
  {
    const sala = Object.assign({}, SALA, { instructor_id: "yo", tema: "tocada", diapositiva: 0, sin_distracciones: true, puede_cambiar: false });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ORG,
      rpc: { mis_herramientas: [], mi_acceso: { vigente: true, motivo: "equipo" }, arbitros_puedo_dar: ["pareo"],
        seminario_participantes_de: [
          { arbitro_id: "a1", nombre: NOMBRE_RARO, estado: "esperando", pedido_en: "2026-11-16T10:01:00Z" },
          { arbitro_id: "a2", nombre: "Ana", estado: "admitido", pedido_en: "2026-11-16T10:00:00Z" }],
        seminario_examenes_de: NOTAS_CON_DETALLE },
      tablas: { seminario_salas: sala } });
    await page.waitForSelector("#seminario button:has-text('Dejar entrar')", { timeout: 15000 });
    igual("la sala de espera pinta el nombre literal", await page.evaluate(() => [!!window.__xss, document.querySelectorAll("#seminario img").length,
      [...document.querySelectorAll(".sem-persona-nombre")].some((s) => s.textContent.startsWith("<img"))]), [false, 0, true]);
    await page.click("#seminario button:has-text('Dejar entrar')");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_decidir"));
    igual("«Dejar entrar» admite a esa persona", await llamadas(page, "seminario_decidir"), [{ p_sala: "sala-1", p_arbitro: "a1", p_estado: "admitido" }]);
    await page.click("#seminario button:has-text('Siguiente')");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_mostrar"));
    igual("«Siguiente» proyecta la diapositiva 2 del tema", (await llamadas(page, "seminario_mostrar"))[0], { p_sala: "sala-1", p_tema: "tocada", p_diapositiva: 1 });
    await page.click("#seminario button:has-text('Portada')");
    await page.waitForFunction(() => window.__rpc.filter((r) => r[0] === "seminario_mostrar").length === 2);
    igual("«🏠 Portada» vuelve a la diapositiva de inicio", (await llamadas(page, "seminario_mostrar"))[1], { p_sala: "sala-1", p_tema: null, p_diapositiva: 0 });
    igual("«sin distracciones» viene marcado como está la sala", await page.isChecked("#sem-enfoque-chk"), true);
    await page.click("#sem-enfoque-chk");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_enfoque"));
    igual("desmarcarlo lo apaga para los estudiantes", await llamadas(page, "seminario_enfoque"), [{ p_sala: "sala-1", p_activo: false }]);
    igual("«dejar cambiar la respuesta» viene apagado", await page.isChecked("#sem-cambiar-chk"), false);
    await page.click("#seminario button[aria-label='Darle la pizarra a Ana']");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_pizarra_permiso"), null, { timeout: 5000 });
    igual("«Dar la pizarra» se la da a esa persona", await llamadas(page, "seminario_pizarra_permiso"), [{ p_sala: "sala-1", p_arbitro: "a2" }]);
    // La pizarra: se prende, se dibuja con el puntero y se guarda en la sala.
    await page.click(".sem-pizarra-barra button:has-text('Pizarra')");
    await page.click(".sem-pizarra-color[aria-label='Azul']");
    const caja = await page.$eval(".sem-vista svg.sem-pizarra", (x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    await page.mouse.move(caja[0] + caja[2] * 0.2, caja[1] + caja[3] * 0.5);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(caja[0] + caja[2] * (0.2 + i * 0.05), caja[1] + caja[3] * 0.5);
    await page.mouse.up();
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_pizarra"), null, { timeout: 5000 });
    const pzs = await llamadas(page, "seminario_pizarra");
    const t0 = pzs[0].p_pizarra;
    igual("dibujar guarda un trazo azul, en la diapositiva que se ve, de izquierda a derecha",
      [pzs[0].p_sala, t0.tema, t0.d, t0.trazos.length, t0.trazos[0].c, t0.trazos[0].p[0][0] < t0.trazos[0].p[t0.trazos[0].p.length - 1][0], Math.abs(t0.trazos[0].p[0][1] - 500) <= 2],
      ["sala-1", "tocada", 0, 1, "azul", true, true]);
    igual("y se ve en la lámina del instructor", await page.$$eval(".sem-vista svg.sem-pizarra path", (x) => x.length), 1);
    if (process.env.SEMINARIO_FOTOS) await page.screenshot({ path: path.join(process.env.SEMINARIO_FOTOS, "pizarra-instructor.png") });
    await page.click(".sem-pizarra-barra button:has-text('Deshacer')");
    await page.waitForFunction(() => window.__rpc.filter((r) => r[0] === "seminario_pizarra").length === 2, null, { timeout: 5000 });
    igual("«Deshacer» quita el último trazo para todos", (await llamadas(page, "seminario_pizarra"))[1].p_pizarra.trazos, []);
    await page.click(".sem-pizarra-barra button:has-text('Pizarra')");
    igual("apagada, la lámina no atrapa el puntero", await page.$eval(".sem-vista svg.sem-pizarra", (x) => getComputedStyle(x).pointerEvents), "none");
    // Lanzar la primera pregunta del tema: mismas opciones, barajadas, sin la buena.
    await page.click("details.sem-del-tema > summary");
    await page.click("details.sem-del-tema button:has-text('Lanzar') >> nth=0");
    await page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_lanzar"));
    const lanz = (await llamadas(page, "seminario_lanzar"))[0];
    const q = C.modulos[0].temas[0].preguntas[0];
    igual("lanza la pregunta con las mismas opciones (barajadas), sin la buena y sin dejar cambiar",
      [lanz.p_pregunta.texto, lanz.p_pregunta.opciones.slice().sort(), "correcta" in lanz.p_pregunta, "solucion" in lanz.p_pregunta, lanz.p_segundos, lanz.p_puede_cambiar],
      [q.texto, q.opciones.slice().sort(), false, false, 45, false]);
    const buenaBarajada = lanz.p_pregunta.opciones.indexOf(q.opciones[q.correcta]);
    igual("recuerda la buena tal como quedó al barajar", await page.evaluate(() => JSON.parse(sessionStorage.getItem("seminario_pregunta_sala-1") || "{}").buena), buenaBarajada);
    // Los casos del Aula: se bajan al abrir y se lanzan sin la respuesta.
    await page.click("details.sem-casos > summary");
    await page.waitForSelector("details.sem-casos .sem-caso button:has-text('Lanzar')", { timeout: 20000 });
    await page.selectOption("#sem-casos-tipo", "Ajuste de reloj");
    await page.click("#sem-segundos", { force: true });
    await page.selectOption("#sem-segundos", "300");
    await page.click("#sem-cambiar-chk");
    await page.click("details.sem-casos .sem-caso button:has-text('Lanzar') >> nth=0");
    await confirmar(page, "Lanzar esta").catch(() => {});
    await page.waitForFunction(() => window.__rpc.filter((r) => r[0] === "seminario_lanzar").length === 2, null, { timeout: 10000 });
    const caso = (await llamadas(page, "seminario_lanzar"))[1];
    igual("un caso de reloj se lanza con sus campos, sin la solución, con el tiempo y la regla elegidos",
      [Array.isArray(caso.p_pregunta.campos) && caso.p_pregunta.campos.length > 0, /"(correcta|solucion|valores|alternativas)"/.test(JSON.stringify(caso.p_pregunta)), caso.p_segundos, caso.p_puede_cambiar],
      [true, false, 300, true]);
    // Las notas del examen, pregunta por pregunta.
    await page.waitForSelector("details.sem-por-pregunta", { timeout: 10000 });
    const porPreg = await page.evaluate(() => {
      const d = document.querySelector("details.sem-por-pregunta");
      return [d.querySelector("summary").textContent, [...d.querySelectorAll("tr")].slice(1).map((tr) => [...tr.children].map((td) => td.textContent))];
    });
    igual("por pregunta: la más fallada arriba, con la buena, cuántos acertaron y quién la falló",
      porPreg, ["Notas por pregunta (2)", [[q1.texto + "Correcta: " + q1.opciones[q1.correcta], "1 de 2 (50 %)", "Luis"], [q0.texto + "Correcta: " + q0.opciones[q0.correcta], "2 de 2 (100 %)", "Nadie"]]]);
    ok((await page.textContent("details.sem-por-pregunta .sem-nota")).includes("los entregados antes del 20/12 no lo traen"), "avisa que las entregas viejas no traen el detalle");
    const luis = await page.evaluate(() => [...document.querySelectorAll("details.sem-por-arbitro")].map((d) => [d.querySelector("summary").textContent, [...d.querySelectorAll("li")].map((li) => li.className)]));
    igual("por árbitro: cada uno con sus aciertos y fallos (la vieja no sale)", luis,
      [["Ana: 2 de 2 · 100,00", ["sem-bien", "sem-bien"]], ["Luis: 1 de 2 · 50,00", ["sem-bien", "sem-mal"]]]);
    ok((await page.textContent("details.sem-por-arbitro >> nth=1")).includes("Contestó: " + q1.opciones[malaQ1]), "y en lo fallado, qué contestó");
    igual("sin errores en la consola", errores, []);
    await c.close();

    // Con la pregunta ya en la sala (otra apertura, con la misma pestaña recordada).
    const sala2 = Object.assign({}, sala, { pregunta_id: lanz.p_pregunta_id, pregunta: lanz.p_pregunta,
      pregunta_hasta: new Date(Date.now() + 60000).toISOString() });
    const r2 = await abrir(browser, { perfil: ORG,
      rpc: { mis_herramientas: [], mi_acceso: { vigente: true, motivo: "equipo" }, arbitros_puedo_dar: ["pareo"], seminario_participantes_de: [],
        seminario_respuestas_de: [{ arbitro_id: "a2", nombre: "Ana", opcion: buenaBarajada, datos: null, respondida_en: "2026-11-16T10:05:00Z" }], seminario_examenes_de: [] },
      tablas: { seminario_salas: sala2 } });
    await r2.page.evaluate(([id, buena]) => sessionStorage.setItem("seminario_pregunta_sala-1", JSON.stringify({ id, buena, solucion: { explicacion: "Porque sí." } })),
      [lanz.p_pregunta_id, buenaBarajada]);
    await r2.page.reload({ waitUntil: "domcontentloaded" });
    await r2.page.waitForSelector("button:has-text('Mostrar la respuesta')", { timeout: 15000 });
    igual("el conteo va encima de la diapositiva y dice cuántos contestaron", (await r2.page.textContent(".sem-capa .sem-pregunta-viva")).includes("1 persona contestó"), true);
    await r2.page.click("button:has-text('Mostrar la respuesta')");
    await r2.page.waitForFunction(() => window.__rpc.some((r) => r[0] === "seminario_resolver"));
    igual("«Mostrar la respuesta» manda la buena tal como se barajó, con su explicación", await llamadas(r2.page, "seminario_resolver"),
      [{ p_sala: "sala-1", p_correcta: buenaBarajada, p_solucion: { explicacion: "Porque sí." } }]);
    igual("sin errores en la consola", r2.errores, []);
    await r2.ctx.close();
  }

  // La portada de la sala de administración (la da «IA Oscar Angulo Cubero», con su dibujo) y un título largo: todo el
  // texto cabe en la lámina y la pizarra es una capa encima. El relative de los textos junto al avatar se le pegaba a
  // la capa de la pizarra, que entraba al flujo con el alto de la lámina, y el centrado sacaba el título por arriba.
  console.log("\narbitro.html, la portada con un título largo");
  for (const [ancho, alto] of [[1440, 900], [390, 800]]) {
    const sala = Object.assign({}, SALA, { instructor_id: "yo", titulo: "Congresillo Técnico para árbitros Metro", tema: null, diapositiva: 0, sin_distracciones: true });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: { full_name: "Oscar", role: "profesor", is_admin: true },
      rpc: { mis_herramientas: [], mi_acceso: { vigente: true, motivo: "equipo" }, arbitros_puedo_dar: ["pareo"], seminario_participantes_de: [], seminario_examenes_de: [] },
      tablas: { seminario_salas: sala } });
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForSelector(".sem-vista .sem-l-portada.sem-l-con-avatar svg.sem-pizarra", { timeout: 15000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    igual("a " + ancho + " px: el título, el subtítulo y el instructor caben enteros, y la pizarra cubre la lámina", await page.evaluate(() => {
      const marco = document.querySelector(".sem-vista .sem-l-portada .sem-l-marco"), m = marco.getBoundingClientRect();
      const fuera = [".sem-l-seccion", ".sem-l-portada-titulo", ".sem-l-portada-sub", ".sem-l-portada-instructor"].filter((q) => {
        const x = marco.querySelector(q), r = x && x.getBoundingClientRect();
        return !r || !r.height || r.top < m.top - 1 || r.bottom > m.bottom + 1 || r.left < m.left - 1 || r.right > m.right + 1;
      });
      const p = marco.querySelector("svg.sem-pizarra").getBoundingClientRect();
      return [fuera, Math.abs(p.top - m.top) <= 1 && Math.abs(p.height - m.height) <= 1, marco.querySelector(".sem-l-portada-titulo").textContent];
    }), [[], true, "Congresillo Técnico para árbitros Metro"]);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  // Todas las láminas del congresillo, pasadas con «Siguiente» como en la reunión: la captura carga con las medidas que dice
  // el módulo y nada se sale de la lámina. Con SEMINARIO_FOTOS=carpeta guarda cada una para mirarla.
  console.log("\narbitro.html, el congresillo proyectado");
  for (const [ancho, alto] of [[1440, 900], [390, 800]]) {
    const sala = Object.assign({}, SALA, { instructor_id: "yo", tema: null, diapositiva: 0 });
    const { ctx: c, page, errores } = await abrir(browser, { perfil: ORG,
      rpc: { mis_herramientas: [], mi_acceso: { vigente: true, motivo: "equipo" }, arbitros_puedo_dar: ["pareo"], seminario_participantes_de: [], seminario_examenes_de: [] },
      tablas: { seminario_salas: sala } });
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForSelector("#sem-tema", { timeout: 15000 });
    igual("a " + ancho + " px: sin nada proyectado, la lista ofrece el congresillo primero", await page.$eval("#sem-tema", (s) => s.value), temasM[0].id);
    // La sala del doble recuerda lo que se proyecta.
    await page.evaluate((inicial) => {
      const fila = inicial, rpc = window.sb.rpc, from = window.sb.from;
      window.sb.rpc = (n, a) => { if (n === "seminario_mostrar") { fila.tema = a.p_tema; fila.diapositiva = a.p_diapositiva; } return rpc(n, a); };
      window.sb.from = (t) => { const b = from(t); if (t === "seminario_salas") b.maybeSingle = () => Promise.resolve({ data: Object.assign({}, fila), error: null }); return b; };
    }, sala);
    const malas = [];
    for (const t of temasM) {
      await page.selectOption("#sem-tema", t.id);
      await page.click("button:has-text('Proyectar este tema')");
      for (let n = 0; n < t.diapositivas.length; n++) {
        if (n) await page.click("#seminario button:has-text('Siguiente')");
        await page.waitForFunction(([x, i]) => { const l = document.querySelector(".sem-vista .sem-l-cuenta"), h = document.querySelector(".sem-vista .sem-diap-titulo"); return l && h && h.textContent.includes(x) && l.textContent.startsWith(i + " /"); }, [t.diapositivas[n].titulo, n + 1]);
        const mal = await page.evaluate(async (img) => {
          const art = document.querySelector(".sem-vista .sem-lamina"), foto = art.querySelector(".sem-l-imagen img");
          if (!!foto !== !!img) return "la captura no se pinta";
          if (foto) { try { await foto.decode(); } catch (e) { return "la captura no carga"; }
            if (foto.naturalWidth !== img.ancho || foto.naturalHeight !== img.alto) return "las medidas no son las del archivo"; }
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const c = art.querySelector(".sem-l-cuerpo").getBoundingClientRect();
          const fuera = [...art.querySelectorAll(".sem-l-caja, .sem-l-clave")].some((x) => { const r = x.getBoundingClientRect(); return r.bottom > c.bottom + 1 || r.top < c.top - 1 || r.right > c.right + 1 || r.left < c.left - 1; });
          return fuera ? "se sale de la lámina" : "";
        }, t.diapositivas[n].imagen || null);
        if (mal) malas.push(t.id + " " + (n + 1) + ": " + mal);
        if (process.env.SEMINARIO_FOTOS) await page.locator(".sem-vista .sem-lamina").screenshot({ path: path.join(process.env.SEMINARIO_FOTOS, ancho + "-" + t.id + "-" + String(n + 1).padStart(2, "0") + ".png") });
      }
    }
    igual("a " + ancho + " px: las " + laminas.length + " láminas caben y sus capturas cargan", malas, []);
    igual("sin errores en la consola", errores, []);
    await c.close();
  }

  await browser.close();
  console.log(fallos ? `\n✗ ${fallos} comprobaciones fallaron.` : "\nLa sala de seminario está como se pidió.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
