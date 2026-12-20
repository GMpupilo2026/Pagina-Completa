/* Los materiales del Metropolitano 2026: metropolitano-materiales.html (el
 * equipo), metropolitano-materiales-ver.html (solo mirar, con enlace), la
 * cuenta de js/metropolitano-materiales-calculo.js y la migración
 * 20261209162048_metropolitano_materiales.sql.
 *
 * Lo que se rompe acá no da ningún error: las mesas sumadas de los cuatro
 * torneos en vez de las que se juegan a la vez (el doble de relojes), los GM
 * sin mesa, una lista que solo administración puede cambiar, un enlace de solo
 * mirar con un botón que cambia algo o que sigue mostrando todo después de
 * apagarlo, o la sesión de quien mira viajando en el pedido. Cuatro partes:
 *
 *   1. La base, leída de la migración.
 *   2. La cuenta, en Node, con el horario de las bases.
 *   3. La página del equipo, en un navegador, con la base doblada.
 *   4. La vista de solo mirar, con la red doblada.
 *
 * Y los ayudantes (18/12/2026): quien no es del equipo y lleva la lista. En la
 * base, que solo marquen y anoten por funciones de una columna; en la página,
 * que no vean agregar ni quitar, y que quien coordina cree su usuario y vea la
 * contraseña una vez.
 *
 * Ver «Los materiales del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 *
 * Uso:  node herramientas/verificar-todo.js metropolitano-materiales
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const MIGRACION = "supabase/migraciones/20261209162048_metropolitano_materiales.sql";
// La que le sumó las cantidades de más, a mano (y volvió a definir los datos).
const MIGRACION_EXTRAS = fs.readdirSync(path.join(__dirname, "..", "supabase/migraciones")).find((f) => /_metropolitano_materiales_extras\.sql$/.test(f));
const TOKEN = "ab".repeat(32);
const KARINA = "00000000-0000-4000-8000-00000000000a";
const ADMIN = "00000000-0000-4000-8000-00000000000b";
const AJENO = "00000000-0000-4000-8000-00000000000c";
const AYUDA = "00000000-0000-4000-8000-00000000000d";
const MIGRACION_LIMPIEZA = fs.readdirSync(path.join(__dirname, "..", "supabase/migraciones")).find((f) => /_metropolitano_lista_limpieza\.sql$/.test(f));
const MIGRACION_FAIR_PLAY = fs.readdirSync(path.join(__dirname, "..", "supabase/migraciones")).find((f) => /_metropolitano_lista_fair_play\.sql$/.test(f));
const MIGRACION_INSTANTE = fs.readdirSync(path.join(__dirname, "..", "supabase/migraciones")).find((f) => /_metropolitano_materiales_al_instante\.sql$/.test(f));
const MIGRACION_AYUDANTES = fs.readdirSync(path.join(__dirname, "..", "supabase/migraciones")).find((f) => /_metropolitano_materiales_ayudantes\.sql$/.test(f));
const XSS = "Banderas <img src=x onerror=\"window.__inyectado=1\">";

let fallos = 0;
const mal = (m, d) => { console.log("  ✗ " + m + (d ? "\n      " + String(d).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, d) => (c ? bien(m) : mal(m, d));

function laBase() {
  console.log("=== La base ===");
  const sql = fs.readFileSync(path.join(RAIZ, MIGRACION), "utf8");
  const cuerpo = (n) => { const a = sql.indexOf("function " + n + "("); return a < 0 ? "" : sql.slice(a, sql.indexOf("$$;", a)); };
  ok(/alter table public\.metropolitano_materiales enable row level security/.test(sql), "la lista tiene RLS");
  const pols = [...sql.matchAll(/create policy (\w+) on public\.metropolitano_materiales\s+for (\w+)[^;]*;/g)];
  ok(pols.map((p) => p[2]).sort().join() === "delete,insert,select,update" && pols.every((p) => /\(select interno\.metropolitano_en_equipo\(\)\)/.test(p[0])),
    "ver, agregar, cambiar y quitar: cualquiera del equipo, preguntado una vez por consulta", pols.map((p) => p[1]).join());
  ok(!/\bnecesita\b|\bfaltan\b/.test(sql.split("create table public.metropolitano_materiales (")[1].split(");")[0]), "la tabla no guarda cuántas hacen falta (se calcula)");
  ok(/create trigger sellar before insert or update on public\.metropolitano_materiales/.test(sql) && /new\.editado_por := \(select auth\.uid\(\)\)/.test(sql), "quién la tocó lo pone un trigger");
  const semilla = (sql.match(/insert into public\.metropolitano_materiales \([^)]*\) values([\s\S]*?);/) || [])[1] || "";
  ok(["Mesas", "Sillas", "Tableros", "Juegos de piezas", "Relojes", "Manteles", "Numeración de las mesas"].every((n) => semilla.includes("'" + n + "'")) && /'Sillas', [^\n]*'por_mesa', 2,/.test(semilla),
    "arranca con mesas, sillas (2 por mesa), tableros, piezas, relojes, manteles y numeración");
  ok(/alter table public\.metropolitano_materiales_enlaces enable row level security/.test(sql) && !/create policy \w+ on public\.metropolitano_materiales_enlaces/.test(sql)
    && /revoke all on public\.metropolitano_materiales_enlaces from public, anon, authenticated/.test(sql), "los enlaces: RLS, ningún permiso, ninguna política");
  ok(/create trigger auditar after insert or delete on public\.metropolitano_materiales_enlaces[^;]*interno\.auditar\(\)/.test(sql), "y auditoría al crear y al apagar");
  const vig = fs.readFileSync(path.join(RAIZ, "herramientas/verificar-auditoria.js"), "utf8");
  ok(/"metropolitano_materiales_enlaces"/.test(vig), "y está en VIGILADAS de verificar-auditoria.js");
  const paraAnon = [...sql.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to anon/g)].map((m) => m[1]);
  ok(paraAnon.join() === "metropolitano_materiales_ver", "sin cuenta solo se puede llamar metropolitano_materiales_ver", paraAnon.join());
  for (const f of ["metropolitano_materiales_enlace_crear", "metropolitano_materiales_enlace_apagar", "metropolitano_materiales_enlaces_ver"]) {
    ok(new RegExp("revoke execute on function public\\." + f + "\\([^)]*\\) from public, anon").test(sql) && /coalesce\(\(select interno\.metropolitano_coordina\(\)\), false\)/.test(cuerpo("public." + f)),
      f + "(): solo quien coordina, con el permiso envuelto en coalesce");
  }
  ok(/revoke execute on function public\.metropolitano_materiales_equipo\(\) from public, anon/.test(sql) && /coalesce\(\(select interno\.metropolitano_en_equipo\(\)\), false\)/.test(cuerpo("public.metropolitano_materiales_equipo")),
    "metropolitano_materiales_equipo(): solo el equipo");
  ok(/revoke execute on function interno\.metropolitano_materiales_datos\(\) from public, anon, authenticated/.test(sql), "la función que arma los datos no se llama desde afuera");
  const datos = cuerpo("interno.metropolitano_materiales_datos");
  ok(!/full_name|correo|email|telefono|documento|nombre_completo|\btitulo\b/.test(datos) && /count\(\*\)/.test(datos), "los datos traen cuántos jugadores, sin un nombre ni un título (cuentan también los GM)");
  ok(/'BLITZ'/.test(datos) && /i\.estado = 'activa' and i\.rol = 'jugador'/.test(datos), "las inscripciones activas de jugadores de los cuatro torneos");
  ok(!/'token'/.test(cuerpo("public.metropolitano_materiales_ver")) && /visitas = visitas \+ 1/.test(sql), "la vista no devuelve el token y cuenta las visitas");
  const sqlx = MIGRACION_EXTRAS ? fs.readFileSync(path.join(RAIZ, "supabase/migraciones", MIGRACION_EXTRAS), "utf8") : "";
  ok(/add column extras jsonb not null default '\[\]'::jsonb/.test(sqlx) && /jsonb_array_length\(extras\) <= 20/.test(sqlx) && /@\.cantidad != @\.cantidad\.floor\(\)/.test(sqlx) && /like_regex "\^\.\{1,60\}\$"/.test(sqlx),
    "las cantidades de más: una lista de hasta 20, cada una con su motivo (1 a 60 letras) y una cantidad entera", MIGRACION_EXTRAS);
  const datosx = sqlx.slice(sqlx.indexOf("function interno.metropolitano_materiales_datos("));
  ok(/'extras', m\.extras/.test(datosx) && !/full_name|correo|email|telefono/.test(datosx) && /revoke execute on function interno\.metropolitano_materiales_datos\(\) from public, anon, authenticated/.test(sqlx) && !/to anon/.test(sqlx),
    "y los datos las traen, sin abrirle nada nuevo a nadie");
}

function losAyudantes() {
  console.log("\n=== Los ayudantes, en la base ===");
  const sql = MIGRACION_AYUDANTES ? fs.readFileSync(path.join(RAIZ, "supabase/migraciones", MIGRACION_AYUDANTES), "utf8") : "";
  ok(!!sql, "está la migración de los ayudantes", MIGRACION_AYUDANTES);
  const cuerpo = (n) => { const a = sql.indexOf("function " + n + "("); return a < 0 ? "" : sql.slice(a, sql.indexOf("$$;", a)); };
  ok(/alter table public\.metropolitano_materiales_ayudantes enable row level security/.test(sql) && /revoke all on public\.metropolitano_materiales_ayudantes from public, anon, authenticated/.test(sql)
    && !/create policy \w+ on public\.metropolitano_materiales_ayudantes/.test(sql), "la lista de ayudantes: RLS, ningún permiso, ninguna política");
  ok(/create trigger auditar after insert or update or delete on public\.metropolitano_materiales_ayudantes[^;]*interno\.auditar\(\)/.test(sql)
    && /"metropolitano_materiales_ayudantes"/.test(fs.readFileSync(path.join(RAIZ, "herramientas/verificar-auditoria.js"), "utf8")), "reparte un permiso: auditoría y VIGILADAS");
  const pols = [...sql.matchAll(/create policy (\w+) on public\.(\w+)\s+for (\w+)[^;]*;/g)];
  ok(pols.length === 1 && pols[0][2] === "metropolitano_equipo_checklist" && pols[0][3] === "select" && /\(select interno\.metropolitano_materiales_ayuda\(\)\)/.test(pols[0][0]),
    "a los ayudantes solo se les abre VER la checklist; escribir directo sigue siendo del equipo", pols.map((p) => p[1] + ":" + p[3]).join());
  ok(!/on public\.metropolitano_materiales\s+for/.test(sql) && !/grant [^;]* on public\.metropolitano_materiales\b/.test(sql), "las políticas de la lista de materiales no se tocan");
  const marcar = cuerpo("public.metropolitano_materiales_marcar"), hay = cuerpo("public.metropolitano_materiales_hay");
  ok(/coalesce\(\(select interno\.metropolitano_materiales_ayuda\(\)\), false\)/.test(marcar) && /update public\.metropolitano_equipo_checklist set listo = p_listo where id = p_id/.test(marcar),
    "marcar: quien ayuda, y solo la columna «listo»");
  ok(/coalesce\(\(select interno\.metropolitano_materiales_ayuda\(\)\), false\)/.test(hay) && /update public\.metropolitano_materiales set tenemos = p_tenemos where id = p_id/.test(hay) && /not between 0 and 100000/.test(hay),
    "anotar: quien ayuda, solo «tenemos», de 0 a 100 000");
  for (const f of ["metropolitano_materiales_ayudante_agregar", "metropolitano_materiales_ayudante_quitar", "metropolitano_materiales_ayudantes_ver"]) {
    ok(new RegExp("revoke execute on function public\\." + f + "\\([^)]*\\) from public, anon").test(sql) && /coalesce\(\(select interno\.metropolitano_coordina\(\)\), false\)/.test(cuerpo("public." + f)),
      f + "(): solo quien coordina, con el permiso envuelto en coalesce");
  }
  const eq = cuerpo("public.metropolitano_materiales_equipo");
  ok(/metropolitano_materiales_ayuda\(\)/.test(eq) && /'edita', coalesce\(\(select interno\.metropolitano_en_equipo\(\)\), false\)/.test(eq), "la página abre para quien ayuda y dice si edita (solo el equipo)");
  ok(!/to anon/.test(sql), "nada nuevo para quien no tiene sesión");
  const ef = fs.readFileSync(path.join(RAIZ, "supabase/functions/metropolitano-materiales-usuario/index.ts"), "utf8");
  ok(/callerClient\.rpc\("metropolitano_materiales_equipo"\)/.test(ef) && /yo\.coordina !== true/.test(ef) && ef.indexOf("coordina !== true") < ef.indexOf("createClient(SUPABASE_URL, SERVICE_ROLE_KEY);"),
    "la Edge Function pregunta si coordina con la sesión de quien llama, antes de usar la clave de servicio sola");
  ok(/callerClient\.rpc\("metropolitano_materiales_ayudante_agregar"/.test(ef) && /deleteUser\(creada\.user\.id\)/.test(ef), "agrega con la sesión de quien coordina y, si no puede, borra la cuenta recién creada");
  ok(/usuarioLibre\(/.test(ef) && /crearConContrasena\(adminClient, usuario, clave, nombre, true\)/.test(ef), "usuario sin correo con desempate y contraseña provisional (al entrar pide cambiarla)");
  ok(/equipo \|\| perfil\.is_admin \|\| !esCorreoInterno\(perfil\.email\)/.test(ef), "una contraseña nueva solo a un ayudante sin correo, nunca a alguien del equipo ni de administración");
  ok(/"metropolitano-materiales-usuario": \["usuario-alumno\.ts"\]/.test(fs.readFileSync(path.join(RAIZ, "herramientas/funciones-armar.js"), "utf8"))
    && /^metropolitano-materiales-usuario\s+true\s/m.test(fs.readFileSync(path.join(RAIZ, "supabase/esquema/funciones-desplegadas.txt"), "utf8")), "está en el armado y en las desplegadas, con verify_jwt");
}

function laLimpiezaYLasNotas() {
  console.log("\n=== La lista de limpieza y las observaciones, en la base ===");
  const sql = MIGRACION_LIMPIEZA ? fs.readFileSync(path.join(RAIZ, "supabase/migraciones", MIGRACION_LIMPIEZA), "utf8") : "";
  ok(!!sql, "está la migración de la limpieza", MIGRACION_LIMPIEZA);
  ok(/add column lista text not null default 'equipo' check \(lista in \('equipo', 'limpieza'\)\)/.test(sql) && !/create table/.test(sql) && !/create policy|drop policy/.test(sql),
    "la limpieza es una columna de la misma tabla (con las mismas políticas), y lo que había queda en «equipo»");
  const semilla = (sql.match(/insert into public\.metropolitano_equipo_checklist \([^)]*\) values([\s\S]*?);/) || [])[1] || "";
  const en = (n, l) => semilla.split("\n").some((r) => r.includes("'" + n + "'") && r.includes("'" + l + "'"));
  ok(["Trípodes", "Laptop", "Reloj grande para la sala", "Cinta y cuerda de precaución", "Botiquín de primeros auxilios"].every((n) => en(n, "equipo"))
    && ["Escobas", "Detergente", "Papel higiénico", "Trapeador"].every((n) => en(n, "limpieza")), "las cinco cosas del equipo y las cuatro de limpieza que pidió el dueño, cada una en su lista");
  ok(/add column nota text check \(nota is null or char_length\(nota\) between 1 and 300\)/.test(sql), "la observación: hasta 300 letras, nunca en blanco (vacía es null)");
  const f = sql.slice(sql.indexOf("function public.metropolitano_materiales_nota("));
  ok(/coalesce\(\(select interno\.metropolitano_materiales_ayuda\(\)\), false\)/.test(f) && /update public\.metropolitano_equipo_checklist set nota = v_nota where id = p_id/.test(f)
    && /revoke execute on function public\.metropolitano_materiales_nota\(bigint, text\) from public, anon/.test(sql) && !/to anon/.test(sql),
    "la escribe quien ayuda (equipo o ayudante), por una función que toca solo «nota»");
}

function elFairPlay() {
  console.log("\n=== La lista de Fair Play, en la base ===");
  const sql = MIGRACION_FAIR_PLAY ? fs.readFileSync(path.join(RAIZ, "supabase/migraciones", MIGRACION_FAIR_PLAY), "utf8") : "";
  ok(/check \(lista in \('equipo', 'limpieza', 'fair_play'\)\)/.test(sql) && !/create table|create policy|drop policy|^grant /m.test(sql), "es un valor más de «lista»: misma tabla y mismas políticas", MIGRACION_FAIR_PLAY);
  const filas = sql.split("\n").filter((r) => /^\s+\('.*'fair_play', '/.test(r));
  ok(filas.length === 13 && filas.every((r) => r.match(/^\s+\('([^']*)'/)[1].length <= 80 && r.match(/'fair_play', '([^']*)'/)[1].length <= 300), "las trece cosas que pidieron los árbitros, cada una con su observación y dentro de los topes", filas.length);
  ok(["Detectores de metales Garrett', '4'", "Radios de mano', '4'", "Tablets', '2'"].every((n) => filas.some((r) => r.includes(n))), "con sus cantidades: 4 detectores, 4 radios, 2 tablets");
}

function alInstante() {
  console.log("\n=== Al instante, en la base ===");
  const sql = MIGRACION_INSTANTE ? fs.readFileSync(path.join(RAIZ, "supabase/migraciones", MIGRACION_INSTANTE), "utf8") : "";
  ok(/alter publication supabase_realtime add table public\.metropolitano_materiales, public\.metropolitano_equipo_checklist;/.test(sql), "las dos tablas están publicadas en Realtime", MIGRACION_INSTANTE);
  const dos = [...sql.matchAll(/create policy verificacion_en_dos_pasos on public\.(\w+)\s+as restrictive for all to authenticated/g)].map((m) => m[1]).sort();
  ok(dos.join() === "metropolitano_equipo_checklist,metropolitano_materiales", "cada una con su restrictiva de los dos pasos", dos.join());
  ok(/alter policy metropolitano_materiales_ver on public\.metropolitano_materiales\s+using \(\(select interno\.metropolitano_materiales_ayuda\(\)\)\)/.test(sql) && (sql.match(/alter policy/g) || []).length === 1 && !/^grant /m.test(sql),
    "a los ayudantes solo se les abre VER los materiales (sin eso Realtime no les avisa)");
}

function laCuenta() {
  console.log("\n=== La cuenta ===");
  const R = require(path.join(RAIZ, "js/metropolitano-reglas.js"));
  const M = require(path.join(RAIZ, "js/metropolitano-materiales-calculo.js"));
  let c = M.mesas({ A: 40, B: 61, U14: 22, BLITZ: 90 }, R);
  ok(c.porTorneo.A === 10 && c.porTorneo.B === 16 && c.porTorneo.U14 === 6 && c.porTorneo.BLITZ === 23, "una mesa por cada cuatro jugadores (dos partidas), redondeado hacia arriba (61 → 16)", JSON.stringify(c.porTorneo));
  ok(c.partidas.B === 31 && c.partidas.BLITZ === 45 && M.JUGADORES_POR_MESA === 4, "y una partida por cada dos (61 → 31)", JSON.stringify(c.partidas));
  ok(c.aLaVez === 32 && c.juntos.join() === "A,B,U14", "a la vez: el A, el B y el U14 juntos (32), no la suma de los cuatro (55)", JSON.stringify(c));
  c = M.mesas({ A: 40, B: 61, U14: 22, BLITZ: 300 }, R);
  ok(c.aLaVez === 75 && c.juntos.join() === "BLITZ" && /^2026-12-30T16:00/.test(c.cuando), "el Blitz se juega solo: si pide más, cuenta él (300 jugadores → 75)", JSON.stringify(c));
  c = M.mesas({ A: 10, B: 10, U14: 0, BLITZ: 0 }, R);
  ok(c.aLaVez === 6, "cada torneo en sus mesas: 10 + 10 jugadores son 3 + 3 mesas, no 5", c.aLaVez);
  ok(M.mesas({}, R).aLaVez === 0, "sin inscritos, ninguna mesa");
  ok(M.necesita({ calculo: "por_mesa", por_mesa: 1, repuesto: 5 }, 62) === 66 && M.necesita({ calculo: "por_mesa", por_mesa: 2, repuesto: 0 }, 62) === 124
    && M.necesita({ calculo: "por_mesa", por_mesa: 0.5, repuesto: 0 }, 61) === 31 && M.necesita({ calculo: "por_mesa", por_mesa: 1, repuesto: 5 }, 20) === 21,
    "por mesa: con el repuesto y redondeado hacia arriba (62 × 1,05 → 66; 20 × 1,05 → 21, sin error de coma)");
  ok(M.necesita({ calculo: "fijo", cantidad: 12, repuesto: 0, por_mesa: 1 }, 500) === 12, "fijo: no depende de las mesas");
  const sillas = { calculo: "por_mesa", por_mesa: 4, repuesto: 10, extras: [{ para: "Arbitraje", cantidad: 12 }, { para: "Público", cantidad: 50 }] };
  ok(M.necesita(sillas, 27) === 181 && M.comoSeCuenta(sillas) === "4 por mesa + 10 % de repuesto + 12 para Arbitraje + 50 para Público",
    "las cantidades de más se suman tal cual, sin repuesto (27 × 4 × 1,1 → 119, + 12 + 50 = 181), y se dicen", M.necesita(sillas, 27) + " / " + M.comoSeCuenta(sillas));
  const f = M.filas([{ calculo: "fijo", cantidad: 10, tenemos: 4, repuesto: 0 }, { calculo: "fijo", cantidad: 10, tenemos: 14, repuesto: 0 }], 0);
  ok(f[0].faltan === 6 && f[1].faltan === 0 && f[1].sobran === 4, "faltan nunca es negativo; lo de más se dice aparte");
}

function cliente(yo) {
  return `(() => {
  const YO = ${JSON.stringify(yo)};
  const equipo = { "${KARINA}": false };
  const ayudantes = [{ persona_id: "${AYUDA}", nombre: "Ana Mora", usuario: "ana.mora", agregado_en: new Date().toISOString(), entro: true }];
  const ayuda = (id) => enEquipo(id) || ayudantes.some((a) => a.persona_id === id);
  const checklist = [{ id: 1, nombre: "Impresora", cantidad: null, listo: false, orden: 10, lista: "equipo", nota: null }, { id: 2, nombre: "Tabletas", cantidad: "4", listo: true, orden: 20, lista: "equipo", nota: "Las trae Jean" },
    { id: 3, nombre: "Escobas", cantidad: null, listo: false, orden: 10, lista: "limpieza", nota: null },
    { id: 4, nombre: "Radios de mano", cantidad: "4", listo: false, orden: 10, lista: "fair_play", nota: "Con sus cargadores y audífonos." }];
  window.__invocar = [];
  const admin = (id) => id === "${ADMIN}";
  const enEquipo = (id) => admin(id) || id in equipo;
  const coordina = (id) => admin(id) || equipo[id] === true;
  let nid = 100;
  const materiales = [
    { id: 1, nombre: "Mesas", detalle: "Cuatro jugadores por mesa.", calculo: "por_mesa", por_mesa: 1, cantidad: 0, repuesto: 0, tenemos: 70, orden: 10 },
    { id: 2, nombre: "Sillas", detalle: null, calculo: "por_mesa", por_mesa: 4, cantidad: 0, repuesto: 0, tenemos: 0, orden: 20 },
    { id: 3, nombre: "Relojes", detalle: null, calculo: "por_mesa", por_mesa: 2, cantidad: 0, repuesto: 5, tenemos: 30, orden: 50 },
  ];
  const enlaces = [];
  window.__llamadas = [];
  const mal = (m) => Promise.resolve({ data: null, error: { message: m } });
  const bien = (d) => Promise.resolve({ data: d, error: null });
  const funciones = {
    metropolitano_materiales_equipo() {
      if (!ayuda(YO)) return bien({ ok: false });
      return bien({ ok: true, edita: enEquipo(YO), coordina: coordina(YO), al_dia: new Date().toISOString(), inscritos: { A: 40, B: 61, U14: 22, BLITZ: 90 }, materiales: materiales.slice().sort((a, b) => a.orden - b.orden || a.id - b.id) });
    },
    metropolitano_materiales_enlaces_ver() { return bien(coordina(YO) ? enlaces : []); },
    metropolitano_materiales_enlace_crear({ p_para }) {
      if (!coordina(YO)) return mal("Solo quien coordina comparte los materiales del Metropolitano.");
      const token = "${TOKEN}"; enlaces.push({ token, para: p_para, creado: new Date().toISOString(), visitas: 0 }); return bien(token);
    },
    metropolitano_materiales_marcar({ p_id, p_listo }) {
      if (!ayuda(YO)) return mal("Solo quien ayuda con los materiales del Metropolitano marca la lista.");
      checklist.filter((c) => c.id === p_id).forEach((c) => { c.listo = p_listo; }); return bien(null);
    },
    metropolitano_materiales_nota({ p_id, p_nota }) {
      if (!ayuda(YO)) return mal("Solo quien ayuda con los materiales del Metropolitano escribe observaciones.");
      checklist.filter((c) => c.id === p_id).forEach((c) => { c.nota = String(p_nota || "").trim() || null; }); return bien(null);
    },
    metropolitano_materiales_hay({ p_id, p_tenemos }) {
      if (!ayuda(YO)) return mal("Solo quien ayuda con los materiales del Metropolitano anota cuántos hay.");
      materiales.filter((m) => m.id === p_id).forEach((m) => { m.tenemos = p_tenemos; }); return bien(null);
    },
    metropolitano_materiales_ayudantes_ver() { return coordina(YO) ? bien(ayudantes.slice()) : mal("solo quien coordina"); },
    metropolitano_materiales_ayudante_quitar({ p_persona }) {
      if (!coordina(YO)) return mal("Solo quien coordina quita ayudantes de los materiales.");
      const i = ayudantes.findIndex((a) => a.persona_id === p_persona); if (i >= 0) ayudantes.splice(i, 1); return bien(null);
    },
    metropolitano_materiales_enlace_apagar({ p_token }) { const i = enlaces.findIndex((e) => e.token === p_token); if (i >= 0) enlaces.splice(i, 1); return bien(null); },
  };
  // El doble apunta los filtros y los resuelve al final (como PostgREST).
  function tabla(nombre) {
    const q = { op: null, fila: null, filtros: [] };
    if (nombre === "metropolitano_equipo_checklist") {
      // Leer: el equipo y quien ayuda (la política de ver). Escribir directo: solo el equipo.
      const c = {
        select() { q.op = "select"; return c; }, order() { return c; },
        insert(f) { q.op = "insert"; q.fila = f; return c; }, update(f) { q.op = "update"; q.fila = f; return c; }, delete() { q.op = "delete"; return c; },
        eq(k, v) { q.filtros.push([k, v]); return c; },
        then(res, rej) {
          window.__llamadas.push({ tabla: nombre, op: q.op, fila: q.fila, filtros: q.filtros });
          if (q.op === "select") return bien(ayuda(YO) ? checklist.map((x) => Object.assign({}, x)) : []).then(res, rej);
          if (!enEquipo(YO)) return mal("new row violates row-level security policy").then(res, rej);
          if (q.op === "insert") checklist.push(Object.assign({ id: nid++, listo: false, lista: "equipo", nota: null }, q.fila));
          if (q.op === "delete") for (let i = checklist.length - 1; i >= 0; i--) if (q.filtros.every(([k, v]) => checklist[i][k] === v)) checklist.splice(i, 1);
          return bien(null).then(res, rej);
        },
      };
      return c;
    }
    const b = {
      insert(f) { q.op = "insert"; q.fila = f; return b; },
      update(f) { q.op = "update"; q.fila = f; return b; },
      delete() { q.op = "delete"; return b; },
      eq(c, v) { q.filtros.push([c, v]); return b; },
      then(res, rej) {
        window.__llamadas.push({ tabla: nombre, op: q.op, fila: q.fila, filtros: q.filtros });
        if (nombre !== "metropolitano_materiales" || !enEquipo(YO)) return mal("new row violates row-level security policy").then(res, rej);
        const pasa = (m) => q.filtros.every(([c, v]) => m[c] === v);
        if (q.op === "insert") materiales.push(Object.assign({ id: nid++ }, q.fila));
        if (q.op === "update") materiales.filter(pasa).forEach((m) => Object.assign(m, q.fila));
        if (q.op === "delete") for (let i = materiales.length - 1; i >= 0; i--) if (pasa(materiales[i])) materiales.splice(i, 1);
        return bien(null).then(res, rej);
      },
    };
    return b;
  }
  // Otra persona cambia algo: cambia la «base» y Realtime avisa a quien escucha esa tabla.
  window.__otraPersona = (tabla, id, cambio) => {
    (tabla === "metropolitano_materiales" ? materiales : checklist).filter((x) => x.id === id).forEach((x) => Object.assign(x, cambio));
    (window.__oyentes || []).filter((o) => o.canal === "metropolitano-materiales" && o.tipo === "postgres_changes" && o.tabla === tabla).forEach((o) => o.cb({}));
  };
  window.SUPABASE_URL = "https://doble.supabase.co"; window.SUPABASE_ANON_KEY = "clave-publica";
  window.sb = {
    auth: { getSession: async () => ({ data: { session: YO ? { user: { id: YO } } : null } }), getUser: async () => ({ data: { user: YO ? { id: YO } : null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    rpc(fn, args) { window.__llamadas.push({ rpc: fn, args }); return funciones[fn] ? funciones[fn](args || {}) : bien(null); },
    from: tabla,
    functions: {
      async invoke(fn, { body }) {
        window.__invocar.push({ fn, body });
        if (!coordina(YO)) return { data: { error: "Solo quien coordina el Metropolitano crea usuarios de los materiales" }, error: null };
        if (body.accion === "crear") {
          const id = "00000000-0000-4000-8000-0000000000" + String(nid++).padStart(2, "0");
          ayudantes.push({ persona_id: id, nombre: body.nombre, usuario: "luis.vargas", agregado_en: new Date().toISOString(), entro: false });
          return { data: { ok: true, nombre: body.nombre, usuario: "luis.vargas", clave: "torre-alfil-4821" }, error: null };
        }
        if (body.accion === "clave") return { data: { ok: true, nombre: "Ana Mora", usuario: "ana.mora", clave: "dama-jaque-0007" }, error: null };
        return { data: { error: "No sé qué hacer con eso" }, error: null };
      },
    },
    channel(nombre) {
      const c = { on(tipo, o, cb) { (window.__oyentes = window.__oyentes || []).push({ canal: nombre, tipo, tabla: o && o.table, cb }); return c; }, subscribe: () => c, unsubscribe() {} };
      return c;
    },
    removeChannel() {},
  };
})();`;
}

const vis = (page, sel) => page.$eval(sel, (n) => n.checkVisibility()).catch(() => false);
const filas = (page) => page.$$eval("#tabla tbody tr", (t) => t.map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim())));

async function abrirEquipo(browser, yo, viewport) {
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: viewport || { width: 1280, height: 1000 } });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: cliente(yo) }));
  await page.goto(BASE + "/metropolitano-materiales.html", { waitUntil: "networkidle" });
  return { ctx, page, errores };
}

async function laPaginaDelEquipo(browser) {
  console.log("\n=== La página del equipo ===");
  let x = await abrirEquipo(browser, AJENO);
  ok(await vis(x.page, "#denegado") && !(await vis(x.page, "#app")), "quien no es del equipo ve el candado");
  await x.ctx.close();

  x = await abrirEquipo(browser, KARINA);
  const { page } = x;
  ok(await vis(page, "#app"), "Karina (del equipo, no coordina) ve la página");
  const barra = await page.$$eval("#metro-paginas li", (l) => l.map((e) => e.textContent.trim()));
  ok(barra.some((t) => /Materiales/.test(t)) && (await page.$eval('#metro-paginas [aria-current="page"]', (n) => n.textContent)).includes("Materiales"), "la barra del Metropolitano trae «Materiales», marcada como la página de hoy");
  const cifras = await page.textContent("#cifras");
  ok(/10\s*mesas del Metropolitano A · 40 jugadores, 20 partidas/.test(cifras) && /16\s*mesas del Metropolitano B · 61 jugadores, 31 partidas/.test(cifras) && /32\s*mesas a la vez, de 4 jugadores cada una/.test(cifras), "las cifras: mesas y partidas de cada torneo y 32 mesas a la vez, de 4 jugadores", cifras);
  ok(/se juegan juntos el Metropolitano A, Metropolitano B y U14/.test(await page.textContent("#cuando")), "dice cuándo es el momento con más mesas");
  let t = await filas(page);
  ok(t.length === 3 && t[0][0].startsWith("Mesas") && t[0][2] === "32" && t[0][3] === "70" && /Completo \(38 de más\)/.test(t[0][4]), "Mesas: hacen falta 32, hay 70, completo con 38 de más", JSON.stringify(t[0]));
  ok(t[1][2] === "128" && /Faltan 128/.test(t[1][4]) && t[2][2] === "68" && /Faltan 38/.test(t[2][4]) && /2 por mesa \+ 5 % de repuesto/.test(t[2][1]), "Sillas 128 (4 por mesa) y Relojes 68 (2 por mesa, con el repuesto), y lo que falta escrito", JSON.stringify(t.slice(1)));
  const colores = await page.$$eval("#tabla .mo-chip", (n) => n.map((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]));
  ok(colores.every(([c, b]) => c !== b), "los estados se ven (letra distinta del fondo)");
  ok(!(await vis(page, "#compartir")), "Karina no coordina: no ve «Compartir solo para mirar»");

  // Agregar uno fijo, con un nombre que trae código.
  await page.click("#nuevo");
  ok((await page.getAttribute("#nuevo", "aria-expanded")) === "true" && await vis(page, "#form-material"), "«+ Agregar un material» abre el formulario y lo dice");
  await page.fill("#mat-nombre", XSS);
  await page.check('input[name="mat-calculo"][value="fijo"]');
  ok(await vis(page, "#mat-cantidad") && !(await vis(page, "#mat-por-mesa")), "con «Una cantidad fija» se pide cuántos, no cuántos por mesa");
  await page.fill("#mat-cantidad", "-3");
  await page.click("#mat-guardar");
  ok(/Cuántos: un número entero/.test(await page.textContent("#mat-msg")), "una cantidad negativa no se guarda y se dice por qué");
  await page.fill("#mat-cantidad", "12");
  await page.fill("#mat-tenemos", "5");
  await page.click("#mat-guardar");
  await page.waitForTimeout(200);
  t = await filas(page);
  const nueva = t.find((r) => r[0].startsWith("Banderas"));
  ok(nueva && nueva[2] === "12" && /Faltan 7/.test(nueva[4]) && /Cantidad fija/.test(nueva[1]) && !(await vis(page, "#form-material")), "se agregó: 12 fijas, hay 5, faltan 7, y el formulario se cerró", JSON.stringify(nueva));
  ok(!(await page.evaluate("window.__inyectado")) && (await page.$$("#tabla img")).length === 0, "un nombre con código se pinta como texto");
  const ins = (await page.evaluate("window.__llamadas")).find((l) => l.op === "insert");
  ok(ins && ins.fila.calculo === "fijo" && ins.fila.cantidad === 12 && ins.fila.orden === 60 && !("editado_por" in ins.fila), "va a la tabla con el orden al final y sin decir quién (lo pone la base)", JSON.stringify(ins));

  // Cambiar cuántas sillas hay.
  await page.click('button[aria-label="Editar Sillas"]');
  ok((await page.inputValue("#mat-por-mesa")) === "4" && /Cambiar «Sillas»/.test(await page.textContent("#form-titulo")), "«Editar» abre el formulario con lo que ya tenía");
  await page.fill("#mat-tenemos", "130");
  await page.click("#mat-guardar");
  await page.waitForTimeout(200);
  t = await filas(page);
  ok(/Completo \(2 de más\)/.test(t[1][4]), "con 130 sillas, completo con 2 de más", JSON.stringify(t[1]));
  const up = (await page.evaluate("window.__llamadas")).find((l) => l.op === "update");
  ok(up && JSON.stringify(up.filtros) === '[["id",2]]', "el cambio va solo a esa fila", JSON.stringify(up));

  // Sillas de más, a mano: arbitraje y público.
  await page.click('button[aria-label="Editar Sillas"]');
  await page.click("#extra-nuevo");
  ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("mo-extra-para")), "«+ Agregar una cantidad de más» pone un renglón y lleva el foco al motivo");
  await page.fill(".mo-extra:nth-child(1) .mo-extra-cantidad", "12");
  await page.click("#mat-guardar");
  ok(/Escribe para qué son las 12 de más/.test(await page.textContent("#mat-msg")), "una cantidad sin motivo no se guarda y se dice por qué");
  await page.fill(".mo-extra:nth-child(1) .mo-extra-para", "Arbitraje");
  await page.click("#extra-nuevo");
  await page.fill(".mo-extra:nth-child(2) .mo-extra-para", "Público");
  await page.fill(".mo-extra:nth-child(2) .mo-extra-cantidad", "50");
  await page.click("#extra-nuevo");   // un renglón vacío no cuenta
  await page.click("#mat-guardar");
  await page.waitForTimeout(200);
  t = await filas(page);
  ok(t[1][2] === "190" && /4 por mesa \+ 12 para Arbitraje \+ 50 para Público/.test(t[1][1]) && /Faltan 60/.test(t[1][4]), "Sillas: 128 por las mesas + 12 de arbitraje + 50 del público = 190; hay 130, faltan 60", JSON.stringify(t[1]));
  const up2 = (await page.evaluate("window.__llamadas")).filter((l) => l.op === "update").pop();
  ok(up2 && JSON.stringify(up2.fila.extras) === JSON.stringify([{ para: "Arbitraje", cantidad: 12 }, { para: "Público", cantidad: 50 }]), "van a la tabla como lista, sin el renglón vacío", JSON.stringify(up2 && up2.fila.extras));
  await page.click('button[aria-label="Editar Sillas"]');
  ok((await page.$$eval(".mo-extra-para", (n) => n.map((e) => e.value))).join() === "Arbitraje,Público", "al volver a editar, las cantidades de más están ahí");
  await page.click('.mo-extra:nth-child(2) button[aria-label="Quitar esta cantidad de más"]');
  ok((await page.$$(".mo-extra")).length === 1, "y se quitan de a una");
  await page.click("#mat-cancelar");

  // Quitar, con confirmación.
  await page.click('button[aria-label="Quitar Relojes"]');
  await page.waitForTimeout(150);
  const confirmar = await page.$('button:has-text("Quitar «Relojes»")');
  ok(!!confirmar, "quitar pregunta antes, con un botón que dice lo que hace");
  if (confirmar) await confirmar.click();
  await page.waitForTimeout(200);
  t = await filas(page);
  ok(!t.some((r) => r[0].startsWith("Relojes")) && t.length === 3, "y se quitó", JSON.stringify(t.map((r) => r[0])));
  ok(!x.errores.length, "sin errores de JavaScript", x.errores.join(" | "));
  if (process.env.FOTOS) await page.screenshot({ path: path.join(process.env.FOTOS, "metropolitano-materiales.png"), fullPage: true });
  await x.ctx.close();

  x = await abrirEquipo(browser, ADMIN);
  ok(await vis(x.page, "#compartir"), "quien administra (coordina) ve «Compartir solo para mirar»");
  await x.page.fill("#enlace-para", "Federación <b>Central</b>");
  await x.page.click('#form-enlace button[type="submit"]');
  await x.page.waitForTimeout(200);
  const url = await x.page.inputValue("#enlaces .mo-url").catch(() => "");
  ok(url.endsWith("/metropolitano-materiales-ver.html#k=" + TOKEN) && !(await x.page.$("#enlaces b")), "crea el enlace a la vista de solo mirar, con el nombre como texto", url);
  await x.ctx.close();

  x = await abrirEquipo(browser, KARINA, { width: 375, height: 800 });
  const ancho = await x.page.evaluate(() => document.documentElement.scrollWidth);
  ok(ancho <= 375, "en el celular la página no desborda (la tabla se desliza en su caja) (" + ancho + " px)");
  await x.ctx.close();
}

async function losAyudantesEnLaPagina(browser) {
  console.log("\n=== Los ayudantes, en la página ===");
  let x = await abrirEquipo(browser, AYUDA);
  let page = x.page;
  ok(await vis(page, "#app"), "quien ayuda (sin ser del equipo) ve la página");
  ok(!(await vis(page, "#nuevo")) && !(await vis(page, "#form-checklist")) && !(await vis(page, "#compartir")) && !(await vis(page, "#quien-ayuda")),
    "no ve «Agregar un material», ni agregar a la lista, ni compartir, ni quién ayuda");
  ok((await page.$$('#tabla button[aria-label^="Editar"], #tabla button[aria-label^="Quitar"], .mo-checklist button[aria-label^="Quitar"]')).length === 0, "ni un «Editar» ni un «Quitar»");
  ok(/Agregar o quitar cosas de la lista lo hace el equipo/.test(await page.textContent("#checklist-ayuda")), "y se le dice qué puede hacer");
  ok(!(await page.$("#metro-paginas")), "ni la barra de las otras páginas del Metropolitano (le saldría el candado en todas)");
  ok((await page.textContent("#checklist-cuenta")).trim() === "1 de 2 listas", "ve la checklist del equipo: 1 de 2", await page.textContent("#checklist-cuenta"));
  ok(await vis(page, "#checklist-limpieza") && (await page.textContent("#limpieza-cuenta")).trim() === "0 de 1 lista" && /Escobas/.test(await page.textContent("#limpieza-lista")) && !/Escobas/.test(await page.textContent("#checklist-lista")),
    "la limpieza va aparte, más abajo: «Escobas» está en la suya y no en la del equipo", await page.textContent("#limpieza-cuenta"));
  ok(!(await vis(page, "#form-limpieza")) && /deja en «Observación»/.test(await page.textContent("#limpieza-ayuda")), "quien ayuda no agrega a la limpieza, y se le dice qué puede hacer");
  ok(await vis(page, "#checklist-fair-play") && (await page.textContent("#fair-play-cuenta")).trim() === "0 de 1 lista" && /Radios de mano · 4/.test(await page.textContent("#fair-play-lista")) && /cargadores/.test(await page.textContent("#fair-play-lista .mo-nota")) && !/Radios/.test(await page.textContent("#checklist-lista") + await page.textContent("#limpieza-lista")),
    "Fair Play va aparte, con su cuenta, su cantidad y su observación", await page.textContent("#fair-play-cuenta"));
  ok(!(await vis(page, "#form-fair-play")) && /deja en «Observación»/.test(await page.textContent("#fair-play-ayuda")), "quien ayuda tampoco agrega a Fair Play");
  ok((await page.textContent("#checklist-lista .mo-nota")).includes("Observación: Las trae Jean"), "la observación se ve debajo de su cosa, dicha como observación al lector");
  await page.click('button[aria-label="Escribir una observación para Escobas"]');
  await page.waitForTimeout(150);
  const nota = await page.$("dialog input");
  ok(!!nota, "«Observación» la pide en la página, no con prompt()");
  if (nota) { await nota.fill("Las presta el Estadio <img src=x onerror=\"window.__inyectado=1\">"); await page.click('button:has-text("Guardar la observación")'); }
  await page.waitForTimeout(250);
  const lln = await page.evaluate("window.__llamadas");
  ok(lln.some((l) => l.rpc === "metropolitano_materiales_nota" && l.args.p_id === 3 && /^Las presta el Estadio/.test(l.args.p_nota)), "quien ayuda la guarda por la función (solo «nota»)");
  ok(/Las presta el Estadio <img/.test(await page.textContent("#limpieza-lista")) && !(await page.$("#limpieza-lista img")) && !(await page.evaluate("window.__inyectado")) && await vis(page, 'button[aria-label="Cambiar la observación de Escobas"]'),
    "se ve como texto y el botón pasa a «Cambiar la observación»");
  await page.check("#chk-1");
  await page.waitForTimeout(200);
  let ll = await page.evaluate("window.__llamadas");
  ok(ll.some((l) => l.rpc === "metropolitano_materiales_marcar" && l.args.p_id === 1 && l.args.p_listo === true) && !ll.some((l) => l.tabla === "metropolitano_equipo_checklist" && l.op === "update"),
    "marcar va por la función (solo «listo»), no a la tabla");
  ok((await page.textContent("#checklist-cuenta")).trim() === "2 de 2 listas" && /Listo: «Impresora»/.test(await page.textContent("#estado")), "y queda marcado, dicho");
  await page.click('button[aria-label="Anotar cuántos Sillas hay"]');
  await page.waitForTimeout(150);
  const campo = await page.$(".avisos-dialogo input, dialog input");
  ok(!!campo, "«Anotar cuántos hay» pregunta el número en la página, no con prompt()");
  if (campo) { await campo.fill("100"); await page.click('button:has-text("Guardar")'); }
  await page.waitForTimeout(250);
  ll = await page.evaluate("window.__llamadas");
  ok(ll.some((l) => l.rpc === "metropolitano_materiales_hay" && l.args.p_id === 2 && l.args.p_tenemos === 100) && !ll.some((l) => l.tabla === "metropolitano_materiales"),
    "anotar va por la función (solo «tenemos»), no a la tabla");
  const t = await filas(page);
  ok(t[1][3] === "100" && /Faltan 28/.test(t[1][4]), "y la tabla lo pone al día: hay 100 sillas, faltan 28", JSON.stringify(t[1]));
  ok(!x.errores.length, "sin errores de JavaScript", x.errores.join(" | "));
  if (process.env.FOTOS) await page.screenshot({ path: path.join(process.env.FOTOS, "metropolitano-materiales-ayudante.png"), fullPage: true });
  await x.ctx.close();

  x = await abrirEquipo(browser, KARINA);
  ok(!(await vis(x.page, "#quien-ayuda")) && (await x.page.$$('#checklist-lista button[aria-label^="Quitar"]')).length === 2, "Karina (equipo, no coordina): quita de la checklist pero no crea usuarios");
  await x.page.fill("#limp-nombre", "Bolsas de basura");
  await x.page.fill("#limp-cantidad", "2 paquetes");
  await x.page.click('#form-limpieza button[type="submit"]');
  await x.page.waitForTimeout(250);
  const insl = (await x.page.evaluate("window.__llamadas")).find((l) => l.tabla === "metropolitano_equipo_checklist" && l.op === "insert");
  ok(insl && insl.fila.lista === "limpieza" && insl.fila.orden === 20 && /Bolsas de basura · 2 paquetes/.test(await x.page.textContent("#limpieza-lista")) && !/Bolsas/.test(await x.page.textContent("#checklist-lista")),
    "el equipo agrega a la limpieza: va con lista «limpieza», al final de la suya, y no sale en la del equipo", JSON.stringify(insl && insl.fila));
  await x.page.fill("#fp-nombre", "Bolsas para celulares");
  await x.page.click('#form-fair-play button[type="submit"]');
  await x.page.waitForTimeout(250);
  const insf = (await x.page.evaluate("window.__llamadas")).filter((l) => l.tabla === "metropolitano_equipo_checklist" && l.op === "insert").pop();
  ok(insf && insf.fila.lista === "fair_play" && insf.fila.orden === 20 && /Bolsas para celulares/.test(await x.page.textContent("#fair-play-lista")) && !/celulares/.test(await x.page.textContent("#limpieza-lista")),
    "y a Fair Play: va con lista «fair_play» y sale solo en la suya", JSON.stringify(insf && insf.fila));
  await x.ctx.close();

  x = await abrirEquipo(browser, ADMIN);
  page = x.page;
  ok(await vis(page, "#quien-ayuda"), "quien coordina ve «Quién ayuda con los materiales»");
  ok(/Ana Mora/.test(await page.textContent("#ayudantes")) && /Usuario: ana\.mora · ya entró/.test(await page.textContent("#ayudantes")), "con cada ayudante, su usuario y si ya entró");
  await page.fill("#ayudante-nombre", "Luis");
  await page.click("#ayudante-crear");
  ok(/nombre y el apellido/.test(await page.textContent("#ayudante-msg")) && !(await page.evaluate("window.__invocar.length")), "sin apellido no se crea y se dice por qué");
  await page.fill("#ayudante-nombre", "  Luis   <b>Vargas</b> ");
  await page.click("#ayudante-crear");
  await page.waitForTimeout(250);
  const inv = (await page.evaluate("window.__invocar"))[0];
  ok(inv && inv.fn === "metropolitano-materiales-usuario" && inv.body.accion === "crear" && inv.body.nombre === "Luis <b>Vargas</b>", "llama a la Edge Function con el nombre limpio de espacios", JSON.stringify(inv));
  ok(await vis(page, "#ayudante-datos") && /luis\.vargas/.test(await page.textContent("#ayudante-datos")) && /torre-alfil-4821/.test(await page.textContent("#ayudante-datos")) && !(await page.$("#ayudante-datos b")),
    "muestra el usuario y la contraseña (el nombre, como texto)");
  const msg = await page.inputValue("#ayudante-texto");
  ok(/metropolitano-materiales\.html/.test(msg) && /Usuario: luis\.vargas/.test(msg) && /Contraseña: torre-alfil-4821/.test(msg), "y el mensaje para mandarle, con la página, el usuario y la contraseña", msg);
  ok(/Luis <b>Vargas<\/b>/.test(await page.textContent("#ayudantes")) && (await page.inputValue("#ayudante-nombre")) === "", "queda en la lista y el campo se vacía");
  await page.click('button[aria-label="Nueva contraseña para Ana Mora"]');
  await page.waitForTimeout(150);
  await page.click('button:has-text("Ponerle otra contraseña")');
  await page.waitForTimeout(250);
  ok(/dama-jaque-0007/.test(await page.textContent("#ayudante-datos")) && (await page.evaluate("window.__invocar"))[1].body.accion === "clave", "«Nueva contraseña» pregunta antes y muestra la nueva");
  await page.click('button[aria-label="Quitar a Ana Mora"]');
  await page.waitForTimeout(150);
  await page.click('button:has-text("Quitar a Ana Mora")');
  await page.waitForTimeout(250);
  ok(!/Ana Mora/.test(await page.textContent("#ayudantes")), "y se quita de a uno, con confirmación");
  const colores = await page.$eval("#ayudante-datos", (n) => [getComputedStyle(n).color, getComputedStyle(n).backgroundColor]);
  ok(colores[0] !== colores[1], "el recuadro de la contraseña se lee", colores.join(" / "));
  ok(!x.errores.length, "sin errores de JavaScript", x.errores.join(" | "));
  if (process.env.FOTOS) await page.screenshot({ path: path.join(process.env.FOTOS, "metropolitano-materiales-coordina.png"), fullPage: true });
  await x.ctx.close();

  x = await abrirEquipo(browser, AYUDA, { width: 375, height: 800 });
  const ancho = await x.page.evaluate(() => document.documentElement.scrollWidth);
  ok(ancho <= 375, "en el celular de quien ayuda no desborda (" + ancho + " px)");
  await x.ctx.close();
}

async function seVeEnTodas(browser) {
  console.log("\n=== Lo que apunta otra persona, al instante ===");
  const x = await abrirEquipo(browser, AYUDA);
  const { page } = x;
  const llega = (f, arg) => page.waitForFunction(f, arg, { timeout: 5000 }).then(() => true, () => false);
  // Cada botón al lado de su cosa, y nada pegado al borde de la tarjeta.
  const lugar = await page.evaluate(() => {
    const li = document.getElementById("chk-2").closest("li"), r = (e) => e.getBoundingClientRect();
    return { hueco: r(li.querySelector("button")).left - r(li.querySelector("label").lastElementChild).right,
      borde: Math.min(...["checklist-equipo", "checklist-limpieza", "checklist-fair-play"].map((id) => r(document.querySelector("#" + id + " h2")).left - r(document.getElementById(id)).left)) };
  });
  ok(lugar.hueco >= 0 && lugar.hueco <= 24, "«Observación» va al lado del nombre, no en la otra orilla", lugar.hueco + " px");
  ok(lugar.borde >= 12, "y el contenido no va pegado al borde de la tarjeta", lugar.borde + " px");
  await page.focus("#chk-2");
  await page.evaluate(() => window.__otraPersona("metropolitano_equipo_checklist", 1, { listo: true, nota: "La trae Karina" }));
  ok(await llega(() => document.getElementById("chk-1").checked && /La trae Karina/.test(document.getElementById("checklist-lista").textContent) && document.getElementById("checklist-cuenta").textContent === "2 de 2 listas"),
    "la marca y la observación de otra persona aparecen solas, sin esperar el minuto");
  ok(await page.evaluate(() => document.activeElement.id === "chk-2"), "y quien estaba con el teclado en otra casilla sigue ahí", await page.evaluate(() => document.activeElement.outerHTML.slice(0, 100)));
  await page.focus('button[aria-label="Anotar cuántos Relojes hay"]');
  await page.evaluate(() => window.__otraPersona("metropolitano_materiales", 2, { tenemos: 90 }));
  ok(await llega(() => document.querySelector('#tabla tr[data-id="2"]').textContent.includes("Faltan 38")), "cuántos hay también: 90 sillas, faltan 38");
  ok(await page.evaluate(() => document.activeElement.getAttribute("aria-label") === "Anotar cuántos Relojes hay"), "y el foco de la tabla no se mueve");
  // Con un recuadro abierto espera: no repinta debajo.
  await page.click("#obs-2");
  await page.waitForSelector("dialog[open] input");
  await page.evaluate(() => window.__otraPersona("metropolitano_equipo_checklist", 3, { listo: true }));
  await page.waitForTimeout(900);
  ok(!(await page.isChecked("#chk-3")), "con un recuadro abierto no repinta debajo");
  await page.keyboard.press("Escape");
  ok(await llega(() => document.getElementById("chk-3").checked), "y al cerrarlo se pone al día");
  ok(!x.errores.length, "sin errores de JavaScript", x.errores.join(" | "));
  await x.ctx.close();
}

const DATOS = () => ({
  ok: true, para: "Estadio <b>Nacional</b>", al_dia: new Date().toISOString(), inscritos: { A: 40, B: 61, U14: 22, BLITZ: 90 },
  materiales: [{ id: 1, nombre: "Tableros", detalle: null, calculo: "por_mesa", por_mesa: 2, cantidad: 0, repuesto: 5, tenemos: 10, orden: 30 }],
});

async function abrirVista(browser, o) {
  o = o || {};
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: o.viewport || { width: 1280, height: 1000 } });
  const page = await ctx.newPage();
  const errores = [], pedidos = [];
  const estado = { apagado: !!o.apagado };
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/rest/v1/**", async (r) => {
    const req = r.request();
    const fn = req.url().split("/rest/v1/")[1].split("?")[0];
    const cuerpo = JSON.parse(req.postData() || "{}");
    pedidos.push({ fn, cuerpo, auth: req.headers().authorization || "", apikey: req.headers().apikey || "" });
    const resp = fn === "rpc/metropolitano_materiales_ver" && cuerpo.p_token === TOKEN && !estado.apagado ? DATOS() : { ok: false };
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(resp) });
  });
  if (o.conSesion) {
    await page.addInitScript(() => {
      const s = { access_token: "TOKEN-DE-ALGUIEN", refresh_token: "x", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated" } };
      try { localStorage.setItem("sb-bgtijpimpcokxatxxbki-auth-token", JSON.stringify(s)); } catch (e) {}
    });
  }
  await page.clock.install();
  await page.goto(BASE + "/metropolitano-materiales-ver.html" + (o.hash == null ? "#k=" + TOKEN : o.hash), { waitUntil: "networkidle" });
  return { ctx, page, errores, pedidos, estado };
}

async function laVista(browser) {
  console.log("\n=== La vista de solo mirar ===");
  const html = fs.readFileSync(path.join(RAIZ, "metropolitano-materiales-ver.html"), "utf8");
  const js = fs.readFileSync(path.join(RAIZ, "js/metropolitano-materiales-ver.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  ok(/<meta name="robots" content="noindex">/.test(html) && !/setAttribute\('data-academia'/.test(html), "la página no se indexa y no exige sesión");
  ok(!/window\.sb\b|\bsb\.rpc\(/.test(js) && [...js.matchAll(/rest\/v1\/rpc\/(\w+)/g)].map((m) => m[1]).join() === "metropolitano_materiales_ver", "solo llama a la función de mirar, con fetch");
  let x = await abrirVista(browser, { hash: "" });
  ok(await vis(x.page, "#denegado") && !x.pedidos.some((p) => /metropolitano/.test(p.fn)), "sin enlace no pide los materiales y dice que el enlace no sirve", JSON.stringify(x.pedidos));
  await x.ctx.close();
  x = await abrirVista(browser, { apagado: true });
  ok(await vis(x.page, "#denegado") && !(await vis(x.page, "#app")), "con un enlace apagado no muestra nada");
  await x.ctx.close();

  x = await abrirVista(browser, { conSesion: true });
  const { page } = x;
  const p0 = x.pedidos.find((p) => p.fn === "rpc/metropolitano_materiales_ver");
  ok(p0 && p0.auth === "Bearer " + p0.apikey && !/TOKEN-DE-ALGUIEN/.test(p0.auth), "aunque quien mira tenga sesión, el pedido va con la clave pública");
  ok(/Enlace para: Estadio <b>Nacional<\/b>\./.test(await page.textContent("#para-quien")), "para quién es el enlace, como texto");
  const t = await filas(page);
  ok(t.length === 1 && t[0][2] === "68" && /Faltan 58/.test(t[0][4]) && t[0].length === 5, "la misma cuenta que el equipo (68 tableros, faltan 58) y sin columna para cambiar", JSON.stringify(t));
  const controles = await page.$$eval("#app input, #app select, #app textarea, #app button, #app form", (n) => n.map((e) => e.outerHTML.slice(0, 80)));
  ok(!controles.length, "no hay un solo control que cambie algo", controles.join(" | "));
  x.estado.apagado = true;
  await page.clock.runFor(61000);
  await page.waitForTimeout(300);
  ok(await vis(page, "#denegado") && !(await vis(page, "#app")), "si apagan el enlace con la página abierta, al minuto deja de mostrarse");
  ok(!x.errores.length, "sin errores de JavaScript", x.errores.join(" | "));
  await x.ctx.close();

  x = await abrirVista(browser, { viewport: { width: 375, height: 800 } });
  const ancho = await x.page.evaluate(() => document.documentElement.scrollWidth);
  ok(ancho <= 375, "en el celular no desborda (" + ancho + " px)");
  await x.ctx.close();
}

(async () => {
  laBase();
  losAyudantes();
  laLimpiezaYLasNotas();
  elFairPlay();
  alInstante();
  laCuenta();
  if (process.argv.includes("--sin-navegador")) { console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\n✓ todo bien (sin navegador)"); process.exit(fallos ? 1 : 0); }
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  try { await laPaginaDelEquipo(browser); await losAyudantesEnLaPagina(browser); await seVeEnTodas(browser); await laVista(browser); } catch (e) { mal("la prueba se cayó", e.stack); }
  await browser.close();
  console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\n✓ todo bien");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
