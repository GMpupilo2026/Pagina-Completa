#!/usr/bin/env node
/* Verifica el descanso pedido del Metropolitano 2026 (bye de medio punto):
 * metropolitano-descanso.html (js/metropolitano-descanso.js), la sección
 * «Descansos pedidos» de metropolitano-inscritos.html
 * (js/metropolitano-descansos-admin.js), el correo para confirmarlo
 * (correoDescanso de metropolitano-correo/correo.ts) y la base.
 *
 * Sin navegador:
 *   - los plazos de js/metropolitano-reglas.js (corteDescanso) son los mismos
 *     de la base (interno.metropolitano_descanso_corte), ronda por ronda;
 *   - la base: máximo 2, rondas 1 a 7, la misma ronda confirmada una sola vez
 *     (índice único), el secreto en una tabla que nadie lee, qué funciones
 *     puede llamar quien no tiene cuenta y cuáles solo administración;
 *   - el correo: va al correo dado, lleva el enlace #c=, las rondas con su
 *     plazo en hora de Costa Rica, y dice qué hacer si no lo pidió.
 * Con navegador (y un doble de Supabase; nunca la base real), con el reloj el
 * 26/12/2026 a las 3:00 p. m. de Costa Rica:
 *   - el formulario: las rondas del torneo elegido, las ya cerradas apagadas,
 *     como mucho 2, lo que se manda, y el aviso sin decir si el código existe;
 *   - el enlace del correo NO confirma al abrirse (los antivirus abren los
 *     enlaces): confirma con el botón; cancelar pregunta antes; un nombre con
 *     HTML se ve como texto;
 *   - la sección del árbitro: solo los confirmados (o todos), marcar cargado
 *     en Swiss-Manager, anotar uno en la mesa y anular con su pregunta.
 *
 * Ver «El descanso pedido» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-descanso.js   (con el sitio en BASE_URL o en el 8777)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const RAIZ = path.join(__dirname, "..");
const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

/* ===================== 1. Las reglas: la página y la base, iguales ===================== */
console.log("1. Los plazos y las reglas, en la página y en la base");
const R = require(path.join(RAIZ, "js", "metropolitano-reglas.js"));
const MIG = path.join(RAIZ, "supabase", "migraciones");
const migraciones = fs.readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
const definida = (re) => migraciones.slice().reverse().find((f) => re.test(fs.readFileSync(path.join(MIG, f), "utf8")));
const leerMig = (f) => (f ? fs.readFileSync(path.join(MIG, f), "utf8") : "");
const migCorte = definida(/create or replace function interno\.metropolitano_descanso_corte/);
cierto("hay una migración que define interno.metropolitano_descanso_corte()", !!migCorte);
{
  const sql = leerMig(migCorte);
  const cuerpo = (sql.split("create or replace function interno.metropolitano_descanso_corte")[1] || "").split("$$;")[0];
  // La tabla de horarios de la base: (torneo, ronda, inicio, horas).
  const filas = [...cuerpo.matchAll(/\('(A|B|U14)', (\d+), timestamptz '([^']+)', (\d+)\)/g)].map((m) => ({ t: m[1], r: Number(m[2]), inicio: Date.parse(m[3].replace(" ", "T").replace(/-06$/, "-06:00")), h: Number(m[4]) }));
  const r1 = {};
  const m1 = /when 'U14' then timestamptz '([^']+)' else timestamptz '([^']+)'/.exec(cuerpo);
  if (m1) { r1.U14 = Date.parse(m1[1].replace(" ", "T").replace(/-06$/, "-06:00")); r1.A = r1.B = Date.parse(m1[2].replace(" ", "T").replace(/-06$/, "-06:00")); }
  const deLaBase = (t, r) => {
    if (r === 1) return r1[t];
    const f = filas.find((x) => x.t === t && x.r === r - 1);
    return f ? f.inicio + f.h * 3600000 : null;
  };
  const distintas = [];
  ["A", "B", "U14"].forEach((t) => { for (let r = 1; r <= 7; r++) { const js = Date.parse(R.corteDescanso(t, r)); if (js !== deLaBase(t, r)) distintas.push([t, r, R.corteDescanso(t, r), deLaBase(t, r) && new Date(deLaBase(t, r)).toISOString()]); } });
  cierto("los plazos de las 21 rondas (A, B y U14, de la 1 a la 7) son los mismos en js/metropolitano-reglas.js y en la base", filas.length === 18 && !!m1 && !distintas.length, distintas);
  igual("la ronda 1 del A cierra a las 8:00 p. m. de la víspera (25/12, hora de Costa Rica)", R.corteDescanso("A", 1), "2026-12-26T02:00:00.000Z");
  igual("la ronda 2 del B cierra cuando termina la 1 (10:00 + 4 h)", R.corteDescanso("B", 2), "2026-12-26T20:00:00.000Z");
  igual("las rondas 8 y 9 y el Blitz no llevan descanso", [R.corteDescanso("A", 8), R.corteDescanso("U14", 9), R.corteDescanso("BLITZ", 1)], [null, null, null]);
  igual("como mucho 2, hasta la ronda 7", [R.MAX_DESCANSOS, R.ULTIMA_RONDA_DESCANSO], [2, 7]);
}
{
  const sql = migraciones.filter((f) => /descanso/.test(f)).map(leerMig).join("\n");
  cierto("la base no deja confirmar la misma ronda dos veces (índice único de los confirmados sin cancelar)",
    /create unique index metropolitano_descansos_una_vez on public\.metropolitano_descansos \(inscripcion, ronda\)\s+where confirmado_en is not null and cancelado_en is null/.test(sql));
  cierto("la base solo guarda rondas de la 1 a la 7", /ronda\s+int not null check \(ronda between 1 and 7\)/.test(sql));
  cierto("la base no pasa de 2 al confirmar (y bloquea al jugador para que dos confirmaciones juntas no se cuelen)",
    /v_ya \+ cardinality\(v_nuevas\) > 2/.test(sql) && /from public\.metropolitano_inscripciones where id = v_s\.inscripcion for update/.test(sql));
  cierto("las dos tablas no se leen desde afuera (sin permisos para anon ni authenticated)",
    /revoke all on public\.metropolitano_descanso_solicitudes from anon, authenticated/.test(sql) && /revoke all on public\.metropolitano_descansos from anon, authenticated/.test(sql));
  const sinCuenta = [...sql.matchAll(/grant execute on function public\.(metropolitano_descans\w+)\([^)]*\) to anon, authenticated/g)].map((m) => m[1]).sort();
  igual("sin cuenta solo se pide, se ve, se confirma y se cancela", sinCuenta, ["metropolitano_descanso_cancelar", "metropolitano_descanso_confirmar", "metropolitano_descanso_pedir", "metropolitano_descanso_ver"]);
  cierto("lo que se manda por correo solo lo toma la clave de servicio", /grant execute on function public\.metropolitano_descansos_tomar\(\) to service_role/.test(sql)
    && /revoke execute on function public\.metropolitano_descansos_tomar\(\) from public, anon, authenticated/.test(sql));
  ["metropolitano_descansos_lista", "metropolitano_descanso_cargar", "metropolitano_descanso_anular", "metropolitano_descanso_anotar"].forEach((f) => {
    const c = (sql.split("create or replace function public." + f)[1] || "").split("$$;")[0];
    cierto(f + "() es solo de administración, con el coalesce del permiso", /if not coalesce\(\(select public\.soy_admin\(\)\), false\) then/.test(c));
  });
  const lista = (sql.split("create or replace function public.metropolitano_descansos_lista")[1] || "").split("$$;")[0];
  cierto("la lista del árbitro no trae el secreto del correo", !!lista && !/'token'/.test(lista));
  const pedir = (sql.split("create or replace function public.metropolitano_descanso_pedir")[1] || "").split("$$;")[0];
  cierto("pedir contesta lo mismo si el código no coincide (no dice quién está inscrito)", /if not found then\s+return jsonb_build_object\('ok', true\);/.test(pedir));
  cierto("pedir pasa por el freno de los envíos públicos, por código", /interno\.frenar_envio_publico\('descanso', 'metropolitano-descanso', 'met-' \|\| v_num\)/.test(pedir));
  cierto("el correo va al del jugador si es mayor de edad; si no, al de quien lo inscribió", /v_p\.nacimiento <= date '2008-12-26' and coalesce\(v_p\.correo/.test(pedir) && /interno\.metropolitano_principal\(v_p\.id\)/.test(pedir));
  cierto("el código se acepta con guion, con espacio o sin MET", /'\^\(MET\[-\\s\]\*\)\?\[0-9\]\{1,6\}\$'/.test(sql));
}

/* ===================== 2. El correo ===================== */
console.log("2. El correo para confirmar");
{
  const leer = (...p) => fs.readFileSync(path.join(RAIZ, "supabase", "functions", ...p), "utf8");
  const fuente = leer("_compartido", "marca-correo.ts") + "\n" + leer("_compartido", "metropolitano-horarios.ts") + "\n" + leer("metropolitano-correo", "correo.ts").replace(/^import .*$/mg, "");
  const m = { exports: {} };
  new Function("module", "exports", require("esbuild").transformSync(fuente, { loader: "ts", format: "cjs" }).code)(m, m.exports);
  const C = m.exports;
  const TOK = "ab".repeat(32);
  const d = { id: "s1", token: TOK, para: "Mama@Ejemplo.com ", torneo: "U14", motivo: "Cita médica <b>urgente</b>", codigo: "MET-0042", nombre: "Ana", apellidos: "Mora <i>Solís</i>", menor: true,
    rondas: [{ ronda: 3, corte: "2026-12-27T17:00:00+00:00" }, { ronda: 5, corte: "2026-12-28T17:00:00+00:00" }] };
  const c = C.correoDescanso(d);
  cierto("se arma", !!c);
  if (c) {
    igual("va al correo dado, en minúscula", c.para, "mama@ejemplo.com");
    cierto("el asunto dice de quién es", /Confirma el descanso de Ana Mora <i>Solís<\/i> · Metropolitano 2026/.test(c.asunto));
    cierto("lleva el enlace para confirmar, con el secreto detrás del #", c.html.includes("https://ajedrez-integral.com/metropolitano-descanso.html#c=" + TOK) && c.texto.includes("#c=" + TOK));
    cierto("dice las rondas y su plazo en hora de Costa Rica (11:00 a. m. del 27, no la hora de UTC)", /las rondas 3 y 5 del Metropolitano U14/.test(c.texto) && /Ronda 3: hasta el (domingo, )?27 de diciembre(,| a las)? 11:00/.test(c.texto), c.texto);
    cierto("a un menor le escribe a quien hizo su inscripción", /eres quien hizo su inscripción/.test(c.texto));
    cierto("dice qué hacer si no lo pidió, y que sin confirmar no pasa nada", /Si no lo pediste tú, no hagas nada/.test(c.texto));
    cierto("lo que escribió la gente va escapado en el HTML", !/<b>urgente<\/b>/.test(c.html) && !/<i>Solís<\/i>/.test(c.html) && /&lt;b&gt;urgente/.test(c.html));
    cierto("vale medio punto, como mucho 2", /medio punto/.test(c.texto) && /como mucho 2/.test(c.texto));
  }
  igual("sin un correo válido o sin el secreto, no se arma", [C.correoDescanso(Object.assign({}, d, { para: "nada" })), C.correoDescanso(Object.assign({}, d, { token: "x" }))], [null, null]);
  const idx = leer("metropolitano-correo", "index.ts");
  cierto("la función manda los descansos con solo: «descansos», sin el interruptor general", /if \(solo === "descansos"\) return json\(\{ ok: true, descansos: await mandarDescansos\(admin, apiKey\) \}\);/.test(idx)
    && idx.indexOf('solo === "descansos"') < idx.indexOf("Tomar lo pendiente en un solo update"));
}

/* ===================== 3. Las páginas ===================== */
const json = (r, cuerpo) => r.fulfill({ contentType: "application/json", body: JSON.stringify(cuerpo) });
const AHORA = "2026-12-26T15:00:00-06:00";
const TOK = "cd".repeat(32);

async function formulario(ctx) {
  console.log("3. El formulario");
  const p = await ctx.newPage();
  const errores = []; p.on("pageerror", (e) => errores.push(e.message));
  await p.clock.install({ time: new Date(AHORA) });
  const pedidos = [];
  let respuesta = { ok: true };
  await p.route("**/rest/v1/**", (r) => json(r, []));
  await p.route("**/rest/v1/rpc/metropolitano_descanso_pedir", (r) => { pedidos.push(JSON.parse(r.request().postData())); json(r, respuesta); });
  await p.goto(BASE + "/metropolitano-descanso.html");
  cierto("sin enlace, se ve el formulario y no la confirmación", await p.isVisible("#pedir") && !(await p.isVisible("#confirmar")));
  cierto("sin torneo, no hay rondas", (await p.$$('input[name="ronda"]')).length === 0 && await p.isVisible("#rondas-vacio"));
  await p.check('input[name="torneo"][value="A"]');
  const rondas = () => p.$$eval('input[name="ronda"]', (l) => l.map((x) => ({ n: Number(x.value), off: x.disabled })));
  let rs = await rondas();
  igual("el A muestra de la ronda 1 a la 7", rs.map((x) => x.n), [1, 2, 3, 4, 5, 6, 7]);
  igual("a las 3:00 p. m. del 26, la 1 y la 2 ya cerraron (y se dice)", rs.filter((x) => x.off).map((x) => x.n), [1, 2]);
  cierto("la cerrada lo dice escrito", /Ya cerró el plazo/.test(await p.textContent("#rondas")));
  cierto("la hora ya trae su punto: ninguna frase termina en «p. m..»", !/\.\./.test(await p.textContent("#rondas")));
  await p.check('input[name="ronda"][value="3"]'); await p.check('input[name="ronda"][value="5"]');
  rs = await rondas();
  igual("con dos marcadas, las demás se apagan (como mucho 2)", rs.filter((x) => !x.off).map((x) => x.n), [3, 5]);
  await p.uncheck('input[name="ronda"][value="5"]');
  igual("al quitar una, vuelven", (await rondas()).filter((x) => !x.off).map((x) => x.n), [3, 4, 5, 6, 7]);
  await p.check('input[name="ronda"][value="5"]');
  await p.fill("#codigo", "met 0042"); await p.fill("#nacimiento", "2013-05-04"); await p.fill("#motivo", "Viaje");
  await p.click("#pedir-boton");
  cierto("sin la casilla de los datos personales no se manda", pedidos.length === 0 && /casilla/.test(await p.textContent("#pedir-msg")));
  await p.check("#acepta");
  await p.click("#pedir-boton");
  await p.waitForSelector(".aviso-dialogo, dialog[open]", { timeout: 5000 }).catch(() => {});
  igual("se manda lo escrito", pedidos[0], { p_codigo: "met 0042", p_nacimiento: "2013-05-04", p_torneo: "A", p_rondas: [3, 5], p_motivo: "Viaje", p_acepta: true });
  const aviso = await p.evaluate(() => { const d = document.querySelector("dialog[open]"); return d ? d.textContent : ""; });
  cierto("el aviso no dice si el código existe, y dice que cuenta solo al confirmar", /Si los datos coinciden/.test(aviso) && /cuenta solo cuando se confirma/.test(aviso), aviso);
  await p.keyboard.press("Escape");
  respuesta = { ok: false, error: "La ronda 3 ya no se puede pedir." };
  await p.check('input[name="torneo"][value="B"]'); await p.check('input[name="ronda"][value="3"]'); await p.check("#acepta");
  await p.fill("#codigo", "MET-0042"); await p.fill("#nacimiento", "2013-05-04");
  await p.click("#pedir-boton");
  await p.waitForFunction(() => /ya no se puede pedir/.test(document.getElementById("pedir-msg").textContent), null, { timeout: 5000 }).catch(() => {});
  cierto("si la base dice que no, se ve su motivo", /ya no se puede pedir/.test(await p.textContent("#pedir-msg")));
  igual("sin errores en la página", errores, []);
  await p.close();
}

async function confirmacion(ctx) {
  console.log("4. El enlace del correo");
  const p = await ctx.newPage();
  const errores = []; p.on("pageerror", (e) => errores.push(e.message));
  await p.clock.install({ time: new Date(AHORA) });
  const llamadas = [];
  const m = { confirmado: false, cancelada: null };
  const ver = () => ({ ok: true, codigo: "MET-0042", nombre: "Ana <img src=x onerror=alert(1)> Mora", torneo: "U14", motivo: "Viaje", pedido_en: "2026-12-26T20:00:00Z", vencida: false, maximo: 2,
    confirmados: (m.confirmado ? [3, 5] : []).filter((n) => n !== m.cancelada).concat([1]).sort(),
    rondas: [3, 5].map((n) => ({ ronda: n, corte: "2026-12-27T" + (n === 3 ? "21" : "23") + ":00:00Z", abierta: true, confirmado_en: m.confirmado ? "2026-12-26T21:00:00Z" : null,
      cancelado_en: m.cancelada === n ? "2026-12-26T21:05:00Z" : null, cancelado_por: m.cancelada === n ? "persona" : null, ya_confirmada: false })) });
  await p.route("**/rest/v1/**", (r) => json(r, []));
  await p.route("**/rest/v1/rpc/metropolitano_descanso_*", (r) => {
    const nombre = r.request().url().split("/rpc/")[1].split("?")[0];
    const q = JSON.parse(r.request().postData() || "{}");
    llamadas.push([nombre, q]);
    if (nombre === "metropolitano_descanso_ver") return json(r, q.p_token === TOK ? ver() : { ok: false, error: "Este enlace no sirve." });
    if (nombre === "metropolitano_descanso_confirmar") { m.confirmado = true; return json(r, { ok: true, rondas: [3, 5] }); }
    if (nombre === "metropolitano_descanso_cancelar") { m.cancelada = q.p_ronda; return json(r, { ok: true, canceladas: 1 }); }
    json(r, {});
  });
  await p.goto(BASE + "/metropolitano-descanso.html#c=" + TOK);
  await p.waitForSelector("#confirmar:not(.hidden)", { timeout: 8000 }).catch(() => {});
  cierto("con el enlace se ve la solicitud y no el formulario", await p.isVisible("#confirmar") && !(await p.isVisible("#pedir")));
  igual("abrir el enlace NO confirma (solo lee): los antivirus abren los enlaces solos", llamadas.map((x) => x[0]), ["metropolitano_descanso_ver"]);
  igual("el secreto va a la base tal cual", llamadas[0][1], { p_token: TOK });
  cierto("un nombre con HTML se ve como texto", (await p.textContent("#confirmar-quien")).includes("<img src=x") && !(await p.$("#confirmar-quien img")));
  cierto("dice que ya tiene otro confirmado (la ronda 1)", /la ronda 1/.test(await p.textContent("#confirmar-otros")) && await p.isVisible("#confirmar-otros"));
  cierto("«Confirmar el descanso» se ve", await p.isVisible("#confirmar-boton"));
  await p.click("#confirmar-boton");
  await p.waitForFunction(() => /Listo: descanso confirmado/.test(document.getElementById("confirmar-msg").textContent), null, { timeout: 5000 }).catch(() => {});
  cierto("confirma con el botón, y lo dice", llamadas.some((x) => x[0] === "metropolitano_descanso_confirmar") && /Listo: descanso confirmado en las rondas 3 y 5/.test(await p.textContent("#confirmar-msg")));
  await p.waitForFunction(() => document.getElementById("confirmar-boton").classList.contains("hidden"), null, { timeout: 5000 }).catch(() => {});
  cierto("confirmado, el botón se va y cada ronda dice su estado", !(await p.isVisible("#confirmar-boton")) && /Ronda 3: confirmada/.test(await p.textContent("#confirmar-rondas")));
  const cancelar = p.locator("#confirmar-rondas button", { hasText: "ronda 5" });
  await cancelar.click();
  const dialogo = p.locator("dialog[open]");
  await dialogo.waitFor({ timeout: 5000 }).catch(() => {});
  cierto("cancelar pregunta antes, con un botón que dice lo que hace", /Cancelar el descanso de la ronda 5|¿Cancelar el descanso de la ronda 5\?/.test(await dialogo.textContent().catch(() => "")) && await dialogo.locator("button", { hasText: "Sí, cancelar el descanso" }).count() === 1);
  cierto("todavía no canceló nada", !llamadas.some((x) => x[0] === "metropolitano_descanso_cancelar"));
  await dialogo.locator("button", { hasText: "Sí, cancelar el descanso" }).click();
  await p.waitForFunction(() => /Ronda 5: cancelada/.test(document.getElementById("confirmar-rondas").textContent), null, { timeout: 5000 }).catch(() => {});
  igual("cancela solo esa ronda", llamadas.filter((x) => x[0] === "metropolitano_descanso_cancelar").map((x) => x[1]), [{ p_token: TOK, p_ronda: 5 }]);
  cierto("y queda escrito", /Ronda 5: cancelada/.test(await p.textContent("#confirmar-rondas")));
  igual("sin errores en la página", errores, []);
  await p.close();

  const q = await ctx.newPage();
  await q.route("**/rest/v1/**", (r) => json(r, []));
  await q.route("**/rest/v1/rpc/metropolitano_descanso_ver", (r) => json(r, { ok: false, error: "Este enlace no sirve." }));
  await q.goto(BASE + "/metropolitano-descanso.html#c=" + "ef".repeat(32));
  await q.waitForFunction(() => /no sirve/.test(document.getElementById("estado").textContent), null, { timeout: 5000 }).catch(() => {});
  cierto("un enlace que no sirve lo dice, y deja el formulario para pedirlo otra vez", /no sirve/.test(await q.textContent("#estado")) && await q.isVisible("#pedir"));
  await q.close();
}

async function arbitro(ctx) {
  console.log("5. La sección del árbitro en Inscritos");
  // La sección tal cual está en metropolitano-inscritos.html, con su módulo, en una página aparte:
  // la lista de inscritos entera pide sesión y decenas de lecturas que aquí no importan.
  const html = fs.readFileSync(path.join(RAIZ, "metropolitano-inscritos.html"), "utf8");
  const seccion = (/<section class="mt-10" aria-labelledby="descansos-titulo">[\s\S]*?<\/section>/.exec(html) || [""])[0];
  cierto("Inscritos trae la sección y su módulo", !!seccion && html.includes('<script src="js/metropolitano-descansos-admin.js"></script>'));
  const p = await ctx.newPage();
  const errores = []; p.on("pageerror", (e) => errores.push(e.message));
  await p.clock.install({ time: new Date(AHORA) });
  await p.route(BASE + "/__prueba-descansos.html", (r) => r.fulfill({ contentType: "text/html", body:
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><link rel="stylesheet" href="css/tailwind.css"></head><body><main>${seccion}</main>
     <script>window.llamadas=[];window.m={lista:[]};const R=(d)=>Promise.resolve({data:d,error:null});
     window.sb={rpc(n,q){window.llamadas.push([n,q||{}]);
       if(n==="metropolitano_descansos_lista")return R(window.m.lista);
       if(n==="metropolitano_descanso_cargar"){const d=window.m.lista.find(x=>x.id===q.p_id);d.cargado_en=q.p_cargado?"2026-12-26T21:00:00Z":null;d.cargado_por=q.p_cargado?"Oscar":null;return R({ok:true});}
       if(n==="metropolitano_descanso_anular"){const d=window.m.lista.find(x=>x.id===q.p_id);d.cancelado_en="2026-12-26T21:00:00Z";d.cancelado_por="organizacion";d.cancelado_quien="Oscar";return R({ok:true});}
       if(n==="metropolitano_descanso_anotar"){window.m.lista.push({id:"d9",ronda:q.p_ronda,torneo:"B",codigo:"MET-0077",nombre:"Leo Mata",origen:"mesa",anotado_por:"Oscar",confirmado_en:"2026-12-26T21:00:00Z"});return R({ok:true,torneo:"B",nombre:"Leo Mata"});}
       return R(null);}};</script>
     <script src="js/hora-cr.js"></script><script src="js/avisos.js"></script><script src="js/metropolitano-reglas.js"></script><script src="js/tabla-excel.js"></script>
     <script>window.m.lista=[
       {id:"d1",ronda:3,torneo:"A",codigo:"MET-0042",nombre:"Ana <b>Mora</b>",fide_id:"6400000",origen:"formulario",para:"ana@ejemplo.com",pedido_en:"2026-12-26T18:00:00Z",correo_en:"2026-12-26T18:01:00Z",confirmado_en:"2026-12-26T18:10:00Z",motivo:"Viaje"},
       {id:"d2",ronda:4,torneo:"A",codigo:"MET-0043",nombre:"Juan Solís",origen:"formulario",para:"j@ejemplo.com",pedido_en:"2026-12-26T18:00:00Z",correo_en:"2026-12-26T18:01:00Z",confirmado_en:null},
       {id:"d3",ronda:5,torneo:"U14",codigo:"MET-0044",nombre:"Eva Ríos",origen:"formulario",para:"e@ejemplo.com",pedido_en:"2026-12-26T18:00:00Z",confirmado_en:"2026-12-26T18:10:00Z",cancelado_en:"2026-12-26T19:00:00Z",cancelado_por:"persona"}];</script>
     <script src="js/metropolitano-descansos-admin.js"></script></body></html>` }));
  await p.route("**/rest/v1/**", (r) => json(r, []));
  await p.goto(BASE + "/__prueba-descansos.html");
  await p.waitForFunction(() => document.querySelectorAll("#desc-filas tr").length > 0, null, { timeout: 5000 }).catch(() => {});
  const filas = () => p.$$eval("#desc-filas tr", (l) => l.map((t) => t.textContent.replace(/\s+/g, " ").trim()));
  let f = await filas();
  cierto("solo se ven los confirmados", f.length === 1 && /MET-0042/.test(f[0]) && /Confirmado/.test(f[0]), f);
  cierto("un nombre con HTML se ve como texto", /Ana <b>Mora<\/b>/.test(f[0]) && !(await p.$("#desc-filas b")));
  cierto("la cuenta dice cuántos faltan por cargar", /1 confirmados · 1 por cargar en Swiss-Manager/.test(await p.textContent("#desc-cuenta")));
  await p.check("#desc-todos");
  f = await filas();
  cierto("con «ver también», salen el sin confirmar y el cancelado, con su estado escrito", f.length === 3 && f.some((x) => /MET-0043.*Sin confirmar/.test(x)) && f.some((x) => /MET-0044.*Cancelado por la persona/.test(x)), f);
  await p.uncheck("#desc-todos");
  await p.check("#desc-filas input[type=checkbox]");
  await p.waitForFunction(() => /Cargado por Oscar/.test(document.getElementById("desc-filas").textContent), null, { timeout: 5000 }).catch(() => {});
  cierto("marcarlo cargado en Swiss-Manager lo anota, con quién", /Cargado por Oscar/.test(await p.textContent("#desc-filas")) && /0 por cargar/.test(await p.textContent("#desc-cuenta")));
  await p.fill("#desc-codigo", "MET-0077"); await p.selectOption("#desc-ronda", "6"); await p.fill("#desc-motivo", "En la mesa, con cédula");
  await p.click("#desc-anotar");
  await p.waitForFunction(() => /Listo: Leo Mata descansa en la ronda 6/.test(document.getElementById("desc-msg").textContent), null, { timeout: 5000 }).catch(() => {});
  const anotar = await p.evaluate(() => window.llamadas.find((x) => x[0] === "metropolitano_descanso_anotar"));
  igual("anotar en la mesa manda el código, la ronda y el motivo", anotar && anotar[1], { p_codigo: "MET-0077", p_ronda: 6, p_motivo: "En la mesa, con cédula" });
  cierto("y sale en la lista, como de la mesa", /MET-0077.*En la mesa, lo anotó Oscar/.test((await filas()).join("|")));
  await p.locator("#desc-filas button", { hasText: "Anular" }).first().click();
  const dialogo = p.locator("dialog[open]");
  await dialogo.waitFor({ timeout: 5000 }).catch(() => {});
  cierto("anular pregunta antes", await dialogo.locator("button", { hasText: "Anular el descanso" }).count() === 1);
  await dialogo.locator("button", { hasText: "Anular el descanso" }).click();
  await p.waitForFunction(() => /Listo: anulado/.test(document.getElementById("desc-msg").textContent), null, { timeout: 5000 }).catch(() => {});
  cierto("anulado, deja de contar", /Listo: anulado/.test(await p.textContent("#desc-msg")) && !(await filas()).some((x) => /MET-0042/.test(x)));
  igual("sin errores en la página", errores, []);
  await p.close();
}

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 390, height: 840 }, serviceWorkers: "block", timezoneId: "UTC", locale: "es-CR" });
    await formulario(ctx);
    await confirmacion(ctx);
    await arbitro(ctx);
  } finally { await nav.close(); }
  console.log(fallas ? `\n✗ ${fallas} comprobaciones fallaron.` : "\nEl descanso pedido está como se pidió.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
