#!/usr/bin/env node
/* Verifica el descanso pedido del Metropolitano 2026 (cero puntos):
 * metropolitano-descanso.html (js/metropolitano-descanso.js), la sección
 * «Descansos pedidos» de metropolitano-inscritos.html
 * (js/metropolitano-descansos-admin.js), el correo para confirmarlo
 * (correoDescanso de metropolitano-correo/correo.ts) y la base.
 *
 * Sin navegador:
 *   - los plazos de js/metropolitano-reglas.js (corteDescanso) son los mismos
 *     de la base (interno.metropolitano_descanso_corte), ronda por ronda;
 *   - la base: rondas 1 a 9 y sin máximo, cerradas 1 hora antes o al salir
 *     su emparejamiento (al pedir, confirmar y cancelar), la misma ronda confirmada una sola vez
 *     (índice único), el secreto en una tabla que nadie lee, qué funciones
 *     puede llamar quien no tiene cuenta y cuáles solo administración;
 *   - el correo: va al correo dado, lleva el enlace #c=, las rondas con su
 *     plazo en hora de Costa Rica, y dice qué hacer si no lo pidió.
 * Con navegador (y un doble de Supabase; nunca la base real), con el reloj el
 * 26/12/2026 a las 3:00 p. m. de Costa Rica:
 *   - el formulario: el nombre al escribir el código o el ID FIDE, las rondas del torneo elegido, las ya cerradas apagadas,
 *     la que ya salió apagada aunque falte más de una hora, todas las que se
 *     quieran, lo que se manda, y el aviso sin decir si el código existe;
 *   - el enlace del correo NO confirma al abrirse (los antivirus abren los
 *     enlaces): confirma con el botón; cancelar pregunta antes; un nombre con
 *     HTML se ve como texto;
 *   - la sección del árbitro: solo los confirmados (o todos), marcar cargado
 *     en Swiss-Manager, «La ronda ya salió» y reabrirla, anotar uno en la mesa y anular con su pregunta.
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

/* El mínimo de 4 inscritos y 6 partidas es SOLO de los premios de atleta sordo
   y de atleta ciego (aclarado por el dueño, 22/12/2026): donde se diga, la
   misma frase nombra a los dos. Y el formulario de descanso no lo dice. */
console.log("0. El mínimo de partidas, solo para los dos premios que lo llevan");
{
  const leer = (f) => fs.readFileSync(path.join(RAIZ, f), "utf8");
  const casos = [
    ["metropolitano-2026.html", /[^.<>]*6 partidas/g, /sordo.*ciego/, 2],
    ["js/arbitro-seminario/metropolitano.js", /[^."]*6 partidas/g, /sordo.*ciego/, 1],
    ["js/metropolitano-en.js", /[^."]*(?:6 partidas|6 games)/g, /sordo.*ciego|deaf.*blind/, 4],
    ["js/metropolitano-fr.js", /[^."]*(?:6 partidas|6 parties)/g, /sordo.*ciego|sourd.*aveugle/, 4],
  ];
  casos.forEach(([f, re, quienes, n]) => {
    const frases = leer(f).match(re) || [];
    cierto(f + ": cada vez que dice el mínimo, es el de atleta sordo y atleta ciego (" + n + ")", frases.length === n && frases.every((x) => quienes.test(x)), frases);
  });
  cierto("el formulario de descanso no pone un mínimo de partidas para los premios", !/6 partidas/.test(leer("metropolitano-descanso.html")));
}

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
  // La tabla de horarios de la base: (torneo, ronda, inicio); el plazo es una hora menos.
  const filas = [...cuerpo.matchAll(/\('(A|B|U14)', (\d+), timestamptz '([^']+)'\)/g)].map((m) => ({ t: m[1], r: Number(m[2]), inicio: Date.parse(m[3].replace(" ", "T").replace(/-06$/, "-06:00")) }));
  cierto("la base cierra 1 hora antes del inicio", /select h\.inicio - interval '1 hour'/.test(cuerpo));
  const distintas = [];
  ["A", "B", "U14"].forEach((t) => { for (let r = 1; r <= 9; r++) { const f = filas.find((x) => x.t === t && x.r === r); const js = Date.parse(R.corteDescanso(t, r)); if (!f || js !== f.inicio - 3600000) distintas.push([t, r, R.corteDescanso(t, r)]); } });
  cierto("los plazos de las 27 rondas (A, B y U14, de la 1 a la 9) son los mismos en js/metropolitano-reglas.js y en la base", filas.length === 27 && !distintas.length, distintas);
  igual("la ronda 1 del A cierra a las 8:00 a. m. del 26 (hora de Costa Rica)", R.corteDescanso("A", 1), "2026-12-26T14:00:00.000Z");
  igual("la ronda 9 del U14 cierra a las 8:00 a. m. del 30", R.corteDescanso("U14", 9), "2026-12-30T14:00:00.000Z");
  igual("el Blitz no lleva descanso, ni hay ronda 10", [R.corteDescanso("BLITZ", 1), R.corteDescanso("A", 10)], [null, null]);
}
{
  const sql = migraciones.filter((f) => /descanso/.test(f)).map(leerMig).join("\n");
  cierto("la base no deja confirmar la misma ronda dos veces (índice único de los confirmados sin cancelar)",
    /create unique index metropolitano_descansos_una_vez on public\.metropolitano_descansos \(inscripcion, ronda\)\s+where confirmado_en is not null and cancelado_en is null/.test(sql));
  // El cuerpo VIGENTE de una función: el de la última migración que la define.
  const vigente = (esquema, n) => { const f = definida(new RegExp("create or replace function " + esquema + "\\." + n + "\\(")); return (leerMig(f).split("create or replace function " + esquema + "." + n + "(")[1] || "").split("$$;")[0]; };
  cierto("la base guarda rondas de la 1 a la 9", /metropolitano_descansos_ronda_check check \(ronda between 1 and 9\)/.test(sql));
  const pub = (n) => vigente("public", n);
  cierto("sin máximo: ni al pedir, ni al confirmar, ni en la mesa", ["pedir", "confirmar", "anotar"].every((n) => { const c = pub("metropolitano_descanso_" + n); return c && !/v_ya|> 2 then|como mucho 2/.test(c); }));
  cierto("al confirmar se bloquea al jugador, para que dos confirmaciones juntas no choquen", /from public\.metropolitano_inscripciones where id = v_s\.inscripcion for update/.test(pub("metropolitano_descanso_confirmar")));
  cierto("confirmar y cancelar piden la ronda abierta (plazo y emparejamiento)", ["confirmar", "cancelar"].every((n) => /and interno\.metropolitano_descanso_abierta\(d\.torneo, d\.ronda\)/.test(pub("metropolitano_descanso_" + n))));
  cierto("pedir rechaza la que ya salió y la que cerró por hora", /if interno\.metropolitano_ronda_salio\(v_torneo, r\) then/.test(pub("metropolitano_descanso_pedir")) && /if interno\.metropolitano_descanso_corte\(v_torneo, r\) <= now\(\) then/.test(pub("metropolitano_descanso_pedir")));
  cierto("abierta = falta más de una hora Y no ha salido", /metropolitano_descanso_corte\(p_torneo, p_ronda\) > now\(\), false\)\s+and not interno\.metropolitano_ronda_salio\(p_torneo, p_ronda\)/.test(vigente("interno", "metropolitano_descanso_abierta")));
  const salio = vigente("interno", "metropolitano_ronda_salio");
  cierto("ya salió: la que marcó administración o la que se leyó de chess-results (la última, solo si trae mesas)", /metropolitano_descanso_cierres/.test(salio) && /centroamericano_lecturas/.test(salio) && /l\.ronda > p_ronda/.test(salio) && /jsonb_array_length\(l\.mesas\) > 0/.test(salio));
  cierto("ya salió también: la que vio publicada la herramienta del encargado de pareo, y las anteriores", /centroamericano_ep_rondas e where e\.tnr = t\.tnr and e\.ronda >= p_ronda/.test(salio), salio);
  cierto("los cierres tampoco se leen desde afuera", /revoke all on public\.metropolitano_descanso_cierres from anon, authenticated/.test(sql));
  cierto("las dos tablas no se leen desde afuera (sin permisos para anon ni authenticated)",
    /revoke all on public\.metropolitano_descanso_solicitudes from anon, authenticated/.test(sql) && /revoke all on public\.metropolitano_descansos from anon, authenticated/.test(sql));
  const sinCuenta = [...new Set([...sql.matchAll(/grant execute on function public\.(metropolitano_descans\w+)\([^)]*\) to anon, authenticated/g)].map((m) => m[1]))].sort();
  igual("sin cuenta solo se pide, se ve, se confirma, se cancela, se lee qué rondas salieron y de quién es un código", sinCuenta, ["metropolitano_descanso_cancelar", "metropolitano_descanso_confirmar", "metropolitano_descanso_pedir", "metropolitano_descanso_quien", "metropolitano_descanso_salidas", "metropolitano_descanso_ver"]);
  cierto("lo que se manda por correo solo lo toma la clave de servicio", /grant execute on function public\.metropolitano_descansos_tomar\(\) to service_role/.test(sql)
    && /revoke execute on function public\.metropolitano_descansos_tomar\(\) from public, anon, authenticated/.test(sql));
  ["metropolitano_descansos_lista", "metropolitano_descanso_cargar", "metropolitano_descanso_anular", "metropolitano_descanso_anotar", "metropolitano_descanso_cerrar_ronda"].forEach((f) => {
    const c = pub(f);
    cierto(f + "() es solo de administración, con el coalesce del permiso", /if not coalesce\(\(select public\.soy_admin\(\)\), false\) then/.test(c));
  });
  const lista = pub("metropolitano_descansos_lista");
  cierto("la lista del árbitro no trae el secreto del correo", !!lista && !/'token'/.test(lista));
  const quien = pub("metropolitano_descanso_quien");
  cierto("de quién es un código: el nombre y solo las iniciales de los apellidos, nada más", /string_agg\(upper\(left\(x\.palabra, 1\)\) \|\| '\.'/.test(quien)
    && [...quien.matchAll(/v_p\.(\w+)/g)].map((m) => m[1]).sort().join() === "apellidos,nombre,torneos", quien);
  cierto("y con su propio freno, para que no se prueben los códigos uno por uno", /frenar_envio_publico\('descanso_nombre'/.test(quien) && quien.indexOf("frenar_envio_publico") < quien.indexOf("from public.metropolitano_inscripciones"));
  const pedir = pub("metropolitano_descanso_pedir");
  cierto("pedir contesta lo mismo si el código no coincide (no dice quién está inscrito)", /if not found then\s+return jsonb_build_object\('ok', true\);/.test(pedir));
  cierto("pedir pasa por el freno de los envíos públicos, por código", /interno\.frenar_envio_publico\('descanso', 'metropolitano-descanso',\s+case when v_num = 0 then 'fide-' \|\| regexp_replace\(p_codigo, '\[\^0-9\]', '', 'g'\) else 'met-' \|\| v_num end\)/.test(pedir));
  const numero = vigente("interno", "metropolitano_descanso_numero");
  cierto("sirve el ID FIDE: cinco cifras o más sin MET, de una inscripción activa; si no está, 0 (no «mal escrito»)", /FIDE\[-:\\s\]\*\)\?\[0-9\]\{5,10\}\$'/.test(numero) && /p\.fide_id = regexp_replace\(p_texto, '\[\^0-9\]', '', 'g'\) and p\.estado = 'activa'\), 0\)/.test(numero), numero);
  cierto("y las dos funciones de la página lo usan", [quien, pedir].every((c) => /v_num int := interno\.metropolitano_descanso_numero\(p_codigo\)/.test(c)));
  cierto("nadie llama a esa función desde afuera", /revoke execute on function interno\.metropolitano_descanso_numero\(text\) from public/.test(sql));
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
    cierto("dice que suma 0 puntos y que cierra 1 hora antes o al salir el emparejamiento", /suma 0 puntos/.test(c.texto) && /hasta 1 hora antes/.test(c.texto) && /emparejamiento de la ronda sale antes/.test(c.texto) && !/medio punto|como mucho/.test(c.texto + c.html));
    cierto("con tres rondas las nombra bien", /las rondas 3, 5 y 9 del/.test(C.correoDescanso(Object.assign({}, d, { rondas: d.rondas.concat([{ ronda: 9, corte: "2026-12-30T14:00:00+00:00" }]) })).texto));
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
  const preguntas = [];
  await p.route("**/rest/v1/rpc/metropolitano_descanso_quien", (r) => {
    const c = JSON.parse(r.request().postData()).p_codigo; preguntas.push(c);
    const n = Number(c.replace(/\D/g, ""));
    json(r, !/^((MET[-\s]*)?\d{1,6}|(FIDE )?\d{5,10})$/.test(c) ? { ok: false, motivo: "forma" } : n === 42 || n === 6400000 ? { ok: true, nombre: "Ana <b>x</b> M. S.", torneo: "U14", solo_blitz: false } : n === 50 ? { ok: true, nombre: "Luis P.", torneo: null, solo_blitz: true } : n === 77 ? { ok: false, motivo: "freno" } : { ok: false, motivo: "no_hay" });
  });
  await p.route("**/rest/v1/rpc/metropolitano_descanso_salidas", (r) => json(r, [{ torneo: "A", ronda: 4, a_mano: true }]));
  await p.goto(BASE + "/metropolitano-descanso.html");
  cierto("sin enlace, se ve el formulario y no la confirmación", await p.isVisible("#pedir") && !(await p.isVisible("#confirmar")));
  cierto("sin torneo, no hay rondas", (await p.$$('input[name="ronda"]')).length === 0 && await p.isVisible("#rondas-vacio"));
  /* Al escribir el código sale de quién es. */
  const quien = async (texto, re, salir) => {
    await p.fill("#codigo", ""); await p.locator("#codigo").pressSequentially(texto);
    await p.clock.runFor(500);
    if (salir) await p.press("#codigo", "Tab");
    await p.waitForFunction((r) => new RegExp(r).test(document.getElementById("codigo-quien").textContent), re.source, { timeout: 5000 }).catch(() => {});
    const t = await p.textContent("#codigo-quien");
    cierto("con «" + texto + "»" + (salir ? " al salir del cuadro" : "") + " dice: " + re.source, re.test(t) && await p.locator("#codigo-quien").evaluate((e) => e.checkVisibility()), t);
  };
  await quien("met-0042", /Es el código de Ana <b>x<\/b> M\. S\. Juega en el Metropolitano U14\. Si no es, revísalo\./);
  /* Reconocido, su torneo queda puesto y salen solo sus rondas, con su hora. */
  const torneos = () => p.evaluate(() => ({ puesto: (document.querySelector('input[name="torneo"]:checked') || {}).value || "", opciones: document.getElementById("torneo-opciones").checkVisibility(), suyo: document.getElementById("torneo-suyo").checkVisibility() ? document.getElementById("torneo-suyo").textContent : "", rondas: [...document.querySelectorAll('input[name="ronda"]')].map((x) => x.dataset.torneo + x.value) }));
  const conU14 = await torneos();
  igual("reconocido el jugador, su torneo se elige solo, los otros no se ofrecen y salen sus 9 rondas", [conU14.puesto, conU14.opciones, conU14.rondas], ["U14", false, [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => "U14" + n)]);
  cierto("y dice cuál es", /Metropolitano U14, donde está inscrito/.test(conU14.suyo), conU14.suyo);
  const hora = (iso) => new Date(iso).toLocaleString("es-CR", { timeZone: "America/Costa_Rica", hour: "numeric", minute: "2-digit" }).replace(/\s/g, " ");
  const filasRonda = await p.$$eval("#rondas label", (l) => l.map((x) => x.textContent.replace(/\s/g, " ")));
  cierto("cada ronda trae la hora de su torneo (la del U14)", R.rondas("U14").every((r, i) => filasRonda[i].includes("Ronda " + r.numero + " ·") && filasRonda[i].includes(hora(r.inicio))), filasRonda);
  igual("con el código completo pregunta una sola vez, no por cada letra", preguntas, ["MET-0042"]);
  await p.press("#codigo", "Backspace");
  igual("al cambiar el código, el nombre anterior se quita", await p.textContent("#codigo-quien"), "");
  igual("y el torneo vuelve a quedar sin elegir, con las tres opciones", await torneos(), { puesto: "", opciones: true, suyo: "", rondas: [] });
  await quien("MET-9999", /No hay ningún jugador inscrito con ese código/);
  await quien("50", /Luis P\. está solo en el Blitz/, true);
  await quien("hola", /se escribe así: MET-0012/, true);
  preguntas.length = 0;
  /* Un torneo marcado a mano por error, y una ronda: al reconocerlo manda el suyo. */
  await p.fill("#codigo", ""); await p.check('input[name="torneo"][value="B"]'); await p.check('input[name="ronda"][value="5"]');
  await quien("6400000", /Es el ID FIDE de Ana <b>x<\/b> M\. S\. Juega en el Metropolitano U14\. Si no es, revísalo\./);
  igual("el ID FIDE se pregunta una sola vez, entero", preguntas, ["6400000"]);
  igual("si había marcado otro torneo, queda el suyo y sin la ronda del otro", [(await torneos()).puesto, await p.$$eval('input[name="ronda"]:checked', (l) => l.length)], ["U14", 0]);
  await quien("fide 6400000", /Es el ID FIDE de Ana/);
  await quien("9999999", /No hay ningún jugador inscrito con ese ID FIDE.*MET-0012/);
  await quien("MET-0077", /^$/);
  cierto("el nombre se lee con el cuadro (aria-describedby) y se anuncia", await p.evaluate(() => document.getElementById("codigo").getAttribute("aria-describedby").split(" ").includes("codigo-quien") && document.getElementById("codigo-quien").getAttribute("aria-live") === "polite"));
  await p.check('input[name="torneo"][value="A"]');
  const rondas = () => p.$$eval('input[name="ronda"]', (l) => l.map((x) => ({ n: Number(x.value), off: x.disabled })));
  let rs = await rondas();
  igual("el A muestra las 9 rondas", rs.map((x) => x.n), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  await p.waitForFunction(() => /ya salió/.test(document.getElementById("rondas").textContent), null, { timeout: 5000 }).catch(() => {});
  rs = await rondas();
  igual("a las 3:00 p. m. del 26, la 1 y la 2 (falta 1 hora justa) cerraron por hora, y la 4 porque ya salió", rs.filter((x) => x.off).map((x) => x.n), [1, 2, 4]);
  cierto("la que ya salió dice por qué", /Ronda 4[^R]*el emparejamiento ya salió/.test(await p.textContent("#rondas")));
  cierto("la cerrada lo dice escrito", /Ya cerró el plazo/.test(await p.textContent("#rondas")));
  cierto("la hora ya trae su punto: ninguna frase termina en «p. m..»", !/\.\./.test(await p.textContent("#rondas")));
  await p.check('input[name="ronda"][value="3"]'); await p.check('input[name="ronda"][value="5"]');
  rs = await rondas();
  await p.check('input[name="ronda"][value="9"]');
  igual("con tres marcadas, las demás siguen abiertas (sin máximo)", (await rondas()).filter((x) => !x.off).map((x) => x.n), [3, 5, 6, 7, 8, 9]);
  // MET-0077: el nombre no se puede leer (freno), y el torneo elegido a mano vale.
  await p.fill("#codigo", "met 0077"); await p.fill("#nacimiento", "2013-05-04"); await p.fill("#motivo", "Viaje");
  await p.click("#pedir-boton");
  cierto("sin la casilla de los datos personales no se manda", pedidos.length === 0 && /casilla/.test(await p.textContent("#pedir-msg")));
  await p.check("#acepta");
  await p.click("#pedir-boton");
  await p.waitForSelector(".aviso-dialogo, dialog[open]", { timeout: 5000 }).catch(() => {});
  igual("se manda lo escrito", pedidos[0], { p_codigo: "met 0077", p_nacimiento: "2013-05-04", p_torneo: "A", p_rondas: [3, 5, 9], p_motivo: "Viaje", p_acepta: true });
  const aviso = await p.evaluate(() => { const d = document.querySelector("dialog[open]"); return d ? d.textContent : ""; });
  cierto("el aviso no dice si el código existe, y dice que cuenta solo al confirmar", /Si los datos coinciden/.test(aviso) && /cuenta solo cuando se confirma/.test(aviso), aviso);
  igual("al mandarla, el nombre también se borra", await p.textContent("#codigo-quien"), "");
  await p.keyboard.press("Escape");
  respuesta = { ok: false, error: "La ronda 3 ya no se puede pedir." };
  await quien("MET-0042", /Juega en el Metropolitano U14/);
  await p.check('input[name="ronda"][value="5"]'); await p.check("#acepta"); await p.fill("#nacimiento", "2013-05-04");
  await p.click("#pedir-boton");
  await p.waitForFunction(() => /ya no se puede pedir/.test(document.getElementById("pedir-msg").textContent), null, { timeout: 5000 }).catch(() => {});
  igual("reconocido, se manda con su torneo", [pedidos[1].p_torneo, pedidos[1].p_rondas], ["U14", [5]]);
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
  const ver = () => ({ ok: true, codigo: "MET-0042", nombre: "Ana <img src=x onerror=alert(1)> Mora", torneo: "U14", motivo: "Viaje", pedido_en: "2026-12-26T20:00:00Z", vencida: false,
    confirmados: (m.confirmado ? [3, 5] : []).filter((n) => n !== m.cancelada).concat([1]).sort(),
    rondas: [3, 5].map((n) => ({ ronda: n, corte: "2026-12-27T" + (n === 3 ? "21" : "23") + ":00:00Z", abierta: true, confirmado_en: m.confirmado ? "2026-12-26T21:00:00Z" : null,
      cancelado_en: m.cancelada === n ? "2026-12-26T21:05:00Z" : null, cancelado_por: m.cancelada === n ? "persona" : null, ya_confirmada: false })) });
  await p.route("**/rest/v1/**", (r) => json(r, []));
  await p.route("**/rest/v1/rpc/metropolitano_descanso_*", (r) => {
    const nombre = r.request().url().split("/rpc/")[1].split("?")[0];
    const q = JSON.parse(r.request().postData() || "{}");
    llamadas.push([nombre, q]);
    if (nombre === "metropolitano_descanso_salidas") { llamadas.pop(); return json(r, []); }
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
  cierto("confirmado, el botón se va y cada ronda dice su estado", !(await p.isVisible("#confirmar-boton")) && /Ronda 3: confirmada: no se te empareja y suma 0 puntos/.test(await p.textContent("#confirmar-rondas")));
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
     <script>window.llamadas=[];window.m={lista:[],salidas:[{torneo:"U14",ronda:1,a_mano:false}]};const R=(d)=>Promise.resolve({data:d,error:null});
     window.sb={rpc(n,q){window.llamadas.push([n,q||{}]);
       if(n==="metropolitano_descansos_lista")return R(window.m.lista);
       if(n==="metropolitano_descanso_salidas")return R(window.m.salidas);
       if(n==="metropolitano_descanso_cerrar_ronda"){window.m.salidas=window.m.salidas.filter(x=>!(x.torneo===q.p_torneo&&x.ronda===q.p_ronda));if(q.p_salio)window.m.salidas.push({torneo:q.p_torneo,ronda:q.p_ronda,a_mano:true});return R({ok:true,salio:q.p_salio});}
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
  cierto("la leída de chess-results sale cerrada, sin «Reabrir»", /U14 · ronda 1: ya salió \(leída de chess-results\)/.test(await p.textContent("#desc-salidas")) && await p.locator("#desc-salidas button").count() === 0);
  await p.selectOption("#desc-cierre-torneo", "A"); await p.selectOption("#desc-cierre-ronda", "3"); await p.click("#desc-cerrar");
  await p.waitForFunction(() => /A · ronda 3/.test(document.getElementById("desc-salidas").textContent), null, { timeout: 5000 }).catch(() => {});
  igual("«La ronda ya salió» manda el torneo y la ronda", await p.evaluate(() => (window.llamadas.find((x) => x[0] === "metropolitano_descanso_cerrar_ronda") || [])[1]), { p_torneo: "A", p_ronda: 3, p_salio: true });
  cierto("y avisa cuántos descansos faltan por cargar en esa ronda", /quedó cerrada\. Descansos confirmados por cargar en Swiss-Manager: 1\./.test(await p.textContent("#desc-cierre-msg")), await p.textContent("#desc-cierre-msg"));
  await p.locator("#desc-salidas button", { hasText: "Reabrir" }).click();
  await p.waitForFunction(() => !/A · ronda 3/.test(document.getElementById("desc-salidas").textContent), null, { timeout: 5000 }).catch(() => {});
  cierto("«Reabrir» la vuelve a abrir", /se puede pedir otra vez/.test(await p.textContent("#desc-cierre-msg")) && !/A · ronda 3/.test(await p.textContent("#desc-salidas")));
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
