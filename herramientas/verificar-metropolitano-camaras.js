#!/usr/bin/env node
/* Verifica las cámaras del Metropolitano 2026: los celulares con la función
 * «camara» (metropolitano-camara.html), la sala de control
 * (metropolitano-camaras.html), la transmisión pública
 * (metropolitano-en-vivo.html) y el retraso, que lo pone el worker
 * (worker.js, /en-vivo/…). Desde el 9/12/2026 van por Cloudflare Realtime y la
 * grabación la hace la sala de control (antes, LiveKit).
 *
 * Sin navegador:
 *   - las migraciones: «camara» en la tabla y en metropolitano_dispositivo_cambiar;
 *     quién es quién, la señal de cada cámara, poner al aire y quién graba
 *     preguntan la base (soy_admin, el permiso del celular con la sesión viva,
 *     el equipo), con coalesce; lo público lo puede llamar anon y no dice nada
 *     de los celulares; nadie escribe las tablas desde afuera;
 *   - la Edge Function: el secreto de Realtime no sale del servidor, la cámara
 *     publica SOLO video (una oferta con audio se rechaza) y no ve a las
 *     demás, los pedazos solo los sube administración y el grabador anotado,
 *     con la hora del servidor y letras al azar en el nombre; todo con el
 *     token de quien llama; está en el armado y en las desplegadas;
 *   - el worker, con dobles de Supabase y de R2 (nunca los de verdad): solo da
 *     pedazos más viejos que el retraso, un pedazo más nuevo contesta 404
 *     aunque exista (y uno viejo, 200), con retraso 0 llega el último, al
 *     cambiar de cámara se ve el tramo que estaba al aire hace «retraso»
 *     segundos, un nombre raro es 404; los pedidos a R2 van firmados (AWS4) y
 *     la lista pide solo desde un poco antes del corte; sin los secretos
 *     contesta 503; la ruta está en run_worker_first.
 * Con navegador, con dobles de Supabase, de la Edge Function y de
 * RTCPeerConnection (el video es de verdad: un lienzo que se mueve):
 *   - la página pública dice con palabras si no hay nada al aire o si está por
 *     empezar (y con cuánto retraso) y, lista, pega pedazos grabados de verdad
 *     (MediaRecorder) en un video que avanza; al cambiar de cámara arma el
 *     reproductor de nuevo;
 *   - la sala de control: pide la lista y el video de cada cámara y responde
 *     la oferta; cada cámara con su nombre (como texto); «Poner al aire»
 *     anota la cámara, el retraso, una carpeta nueva y su grabador; con
 *     retraso 0 pregunta antes; si es la grabadora, graba y sube pedazos con
 *     la cabecera x-pedazo; si graba otra, no sube nada y ofrece tomarla; si
 *     la cámara al aire se cayó, avisa; el equipo mira sin los botones;
 *     «➕ Sumar al aire» y «➖ Sacar del aire» cambian la lista sin tocar las
 *     demás, «Poner todas» las pone; lo grabado lleva el marco del torneo
 *     (las hojas arriba, la franja azul abajo), también con una sola cámara;
 *     cada tarjeta dice la batería y si el celular se puede bloquear;
 *   - partidas, rondas y clasificación para el público: la sala de control
 *     (solo administración) llena lo publicado, «Revisar» trae las mesas de
 *     Lichess, «Publicar» manda los cuatro torneos con su número de
 *     chess-results, y una forma mala no se manda; la página pública incrusta
 *     solo las mesas elegidas (o la ronda entera), pinta las rondas
 *     publicadas y la clasificación como texto, y sin nada publicado no
 *     muestra la sección;
 *   - el celular cámara: con el permiso dado arranca solo, publica solo video
 *     y dice qué cámara es; la guarda de su tarea no lo saca de la página;
 *     dice la batería y, si la pantalla se puede apagar, ofrece «Evitar que
 *     se bloquee» y los pasos si Chrome no lo deja.
 *
 * Ver «Las cámaras del torneo» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-camaras.js   (con el sitio en BASE_URL o en el 8777)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), "utf8");
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });
const funcionSql = (m, nombre) => (new RegExp("function public\\." + nombre + "\\([\\s\\S]*?\\$function\\$;").exec(m) || [""])[0];

/* ---------------------------------------------------------------- sin navegador */
console.log("=== La base ===");
{
  const pm = leer("supabase/migraciones/20261210172403_metropolitano_transmision_publico.sql");
  const ponerPub = funcionSql(pm, "metropolitano_transmision_publico_poner");
  cierto("lo publicado lo escribe solo administración (con coalesce) y no anon", /if not coalesce\(\(select public\.soy_admin\(\)\), false\) then/.test(ponerPub) && /revoke execute on function public\.metropolitano_transmision_publico_poner\(jsonb\) from public, anon;/.test(pm));
  cierto("valida torneo, claves, Lichess, mesas (hasta 12), rondas (1 a 11), clasificación y chess-results", ["'A', 'B', 'U14', 'BLITZ'", "'lichess', 'mesas', 'rondas', 'clasificacion', 'chess'", "[A-Za-z0-9]{8}", "<= 12", "between 1 and 11", "'boolean'", "[1-9][0-9]{0,8}"].every((x) => ponerPub.includes(x)));
  cierto("lo publicado lo lee cualquiera (es lo que ya está a la vista)", /grant execute on function public\.metropolitano_transmision_publico\(\) to anon, authenticated;/.test(pm));
  cierto("y la bitácora lo anota", /interno\.auditar\('camara', 'camaras', 'retraso_s', 'publico'\)/.test(pm));
  const fn = leer("supabase/functions/metropolitano-chess-results/index.ts");
  cierto("la función lee lo publicado de la base, no de la página (el número sale de «chess»)", /rpc\("metropolitano_transmision_publico"\)/.test(fn) && /Number\(o && o\.chess\)/.test(fn) && !/cuerpo\.(chess|tnr\b|rondas)/.test(fn));
  cierto("y solo pide la clasificación (art=1) y el pareo (art=2)", /art: 1 \| 2/.test(fn) && /art=\$\{art\}/.test(fn));
  cierto("los lectores de chess-results son una sola copia (_compartido), también para sala-jugadores", /from "\.\/chess-results-tablas\.ts"/.test(fn) && /from "\.\/chess-results-tablas\.ts"/.test(leer("supabase/functions/sala-jugadores/index.ts")) && !/^function tablaCRs1/m.test(leer("supabase/functions/sala-jugadores/index.ts")) && /"metropolitano-chess-results": \["chess-results-tablas\.ts"\]/.test(leer("herramientas/funciones-armar.js")));
}
{
  // Las escenas (la sala de control como un OBS).
  const em = leer("supabase/migraciones/20261211030628_metropolitano_transmision_escenas.sql");
  const fnDe = (nombre) => (new RegExp("function " + nombre.replace(/\./g, "\\.") + "\\([\\s\\S]*?\\n\\$\\$;").exec(em) || [""])[0];
  const guardar = fnDe("public.metropolitano_transmision_escenas_guardar");
  const ponerE = fnDe("public.metropolitano_transmision_escena_poner");
  const valida = fnDe("interno.metropolitano_escena_error");
  cierto("escenas: guardar y poner al aire, solo administración (con coalesce) y no anon", [guardar, ponerE].every((f) => /if not coalesce\(\(select public\.soy_admin\(\)\), false\) then/.test(f) && /security definer/.test(f) && /set search_path = ''/.test(f))
    && /revoke execute on function public\.metropolitano_transmision_escenas_guardar\(jsonb, jsonb\) from public, anon;/.test(em) && /revoke execute on function public\.metropolitano_transmision_escena_poner\(jsonb\) from public, anon;/.test(em));
  cierto("la forma de cada escena la valida la base, al guardar y al poner al aire", /interno\.metropolitano_escena_error\(v_e, false\)/.test(guardar) && /interno\.metropolitano_escena_error\(p_escena, true\)/.test(ponerE));
  cierto("el validador: claves por tipo, rangos, colores, torneos y transición", ["when 'camara' then array['numero', 'ajuste', 'rotulo']", "when 'tabla' then array['torneo', 'que', 'ronda', 'filas', 'desde']", "^#[0-9a-f]{6}$", "'A', 'B', 'U14', 'BLITZ'", "'corte'", "'fundido'", "between 8 and 2560"].every((x) => valida.includes(x)) && /revoke execute on function interno\.metropolitano_escena_error\(jsonb, boolean\) from public, anon;/.test(em));
  cierto("las imágenes: hasta 16, solo PNG, JPG o WebP en data URL, 8 MB juntas", /> 16/.test(guardar) && guardar.includes("^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$") && /> 8000000/.test(guardar));
  cierto("la bitácora anota la escena al aire y la biblioteca, no las imágenes", /interno\.auditar\('camara', 'camaras', 'retraso_s', 'publico', 'escena', 'escenas'\)/.test(em));
  const fn = leer("supabase/functions/metropolitano-chess-results/index.ts");
  const ae = (/if \(cuerpo\.accion === "escenas"\) \{[\s\S]*?\n {2}\}/.exec(fn) || [""])[0];
  cierto("la función: las tablas de las escenas, solo para administración y el equipo (con el token de quien llama)", /rpc\("metropolitano_pareo_enlace_estado"\)/.test(ae) && /Authorization: autorizacion/.test(ae) && /TORNEOS_PUBLICOS\.includes\(t\)/.test(ae) && !/SERVICE_ROLE/.test(fn), ae.slice(0, 200));
  const motor = leer("js/metropolitano-escenas-motor.js");
  cierto("el marco tiene una sola copia: el motor (la sala de control ya no lo dibuja por su cuenta)", /function dibujarMarco/.test(motor) && !/function dibujarMarco|hojas-arriba\.jpg/.test(leer("js/metropolitano-camaras.js")));
  cierto("las piezas, con el selector de texto (no como emoji)", /\\uFE0E/.test(motor));
  cierto("la evaluación del motor en las escenas, solo con 15 min o más de retraso del video", /MetroEscenasDatos\.evaluar\(Number\(transmision\.retraso_s\) >= EVAL_MIN_S\)/.test(leer("js/metropolitano-camaras.js")) && /const EVAL_MIN_S = 15 \* 60;/.test(leer("js/metropolitano-camaras.js")));
  cierto("y es la de los tableros DGT (una sola copia)", /js\/pareo-dgt-evaluacion\.js/.test(leer("metropolitano-camaras.html")) && !/new Worker/.test(motor + leer("js/metropolitano-escenas-datos.js")));
}
{
  const m = leer("supabase/migraciones/20261208223924_metropolitano_camaras.sql");
  const c = leer("supabase/migraciones/20261209015510_metropolitano_camaras_cloudflare.sql");
  cierto("«camara» entra en la lista de la tabla", /check \(funcion in \('guarda', 'acreditacion', 'porton', 'camara'\)\)/.test(m));
  cierto("y en metropolitano_dispositivo_cambiar (reemplaza solo esa línea, una vez)", /v_nuevo constant text := 'p_funcion not in \(''guarda'', ''acreditacion'', ''porton'', ''camara''\)'/.test(m) && /if v_veces <> 1 then/.test(m));
  cierto("la cámara es un celular con esa función y la sesión viva (metropolitano_dispositivo_puede)", /metropolitano_camaras_quien\(\)[\s\S]*?interno\.metropolitano_dispositivo_puede\('camara'\)/.test(m));
  cierto("quién es quién solo con sesión", /revoke execute on function public\.metropolitano_camaras_quien\(\) from public, anon;/.test(m));
  cierto("las tablas sin política de escritura (solo «ver», del equipo)", !/create policy \w+ on public\.metropolitano_\w+\s+for (insert|update|delete|all)/.test(m + c)
    && /create policy metropolitano_transmision_ver on public\.metropolitano_transmision\s+for select to authenticated using \(\(select interno\.metropolitano_en_equipo\(\)\)\)/.test(m));
  cierto("lo que está al aire lleva su bitácora", /create trigger auditar after update on public\.metropolitano_transmision\s+for each row execute function interno\.auditar\('camara', 'retraso_s'\)/.test(m));
  const pub = funcionSql(m, "metropolitano_transmision_publica");
  cierto("lo público lo puede llamar anon y no nombra ningún celular ni quién graba", /grant execute on function public\.metropolitano_transmision_publica\(\) to anon, authenticated;/.test(m) && pub && !/metropolitano_dispositivos|numero|nombre|egress|grabador/.test(pub), pub.slice(0, 200));

  const senal = funcionSql(c, "metropolitano_camara_senal");
  cierto("la señal la anota solo el celular cámara con la sesión viva (con coalesce)", /if not coalesce\(\(select interno\.metropolitano_dispositivo_puede\('camara'\)\), false\) then/.test(senal), senal.slice(0, 300));
  cierto("la tabla de la señal: con RLS, sin políticas y sin permisos para nadie", /alter table public\.metropolitano_camaras_senal enable row level security;\s*revoke all on public\.metropolitano_camaras_senal from public, anon, authenticated;/.test(c) && !/create policy[^;]*metropolitano_camaras_senal/.test(c));
  const senales = funcionSql(c, "metropolitano_camaras_senales");
  cierto("la lista de señales: una cámara no la ve, y solo administración o el equipo", /metropolitano_dispositivo_puede\('camara'\)\), false\)\s*or not coalesce\(\(select public\.soy_admin\(\)\) or \(select interno\.metropolitano_en_equipo\(\)\), false\) then/.test(senales), senales.slice(0, 400));
  cierto("y solo las que renovaron hace menos de 75 segundos", /s\.al_dia > now\(\) - interval '75 seconds'/.test(senales));
  const poner = funcionSql(c, "metropolitano_transmision_poner");
  cierto("poner al aire: solo administración, con coalesce, y exige quién graba", /if not coalesce\(\(select public\.soy_admin\(\)\), false\) then/.test(poner) && /p_grabador !~ '\^\[a-z0-9\]\{16,40\}\$'/.test(poner), poner.slice(0, 300));
  cierto("quién graba: solo administración y solo el grabador del tramo abierto", /coalesce\(\(select public\.soy_admin\(\)\), false\)\s*and x\.termino is null[\s\S]*?x\.grabador = p_grabador/.test(funcionSql(c, "metropolitano_transmision_grabando")));
  for (const f of ["metropolitano_camara_senal(text)", "metropolitano_camaras_senales()", "metropolitano_transmision_poner(uuid, int, text, text, boolean)", "metropolitano_transmision_grabando(text)"]) {
    cierto(f + ": revocada de public y anon", c.includes("revoke execute on function public." + f + " from public, anon;"));
  }
  const mos = leer("supabase/migraciones/20261209220804_metropolitano_camaras_mosaico.sql");
  const ponerV = funcionSql(mos, "metropolitano_transmision_poner");
  cierto("pantalla dividida: la lista de cámaras al aire, de 1 a 9, que se puede leer", /add column camaras uuid\[\] check \(camaras is null or cardinality\(camaras\) between 1 and 9\)/.test(mos) && /grant select \(camaras\) on public\.metropolitano_transmision to authenticated;/.test(mos));
  cierto("poner al aire con varias: solo administración, sin repetidas, hasta 9 y todas cámaras", /if not coalesce\(\(select public\.soy_admin\(\)\), false\) then/.test(ponerV) && /cardinality\(v_lista\) > 9/.test(ponerV) && /count\(distinct x\)/.test(ponerV) && /d\.id = any \(v_lista\) and d\.funcion = 'camara'\) <> cardinality\(v_lista\)/.test(ponerV), ponerV.slice(0, 300));
  cierto("y la primera sigue en «camara» (lo que mira lo público)", /set camara = v_lista\[1\], camaras = v_lista/.test(ponerV));
  cierto("la versión nueva revocada de public y anon", mos.includes("revoke execute on function public.metropolitano_transmision_poner(uuid, int, text, text, boolean, uuid[]) from public, anon;"));
  cierto("la bitácora anota también la lista", /create trigger auditar after update on public\.metropolitano_transmision\s+for each row execute function interno\.auditar\('camara', 'camaras', 'retraso_s'\)/.test(mos));
  const gra = leer("supabase/migraciones/20261209225611_metropolitano_grabaciones.sql");
  const lista = funcionSql(gra, "metropolitano_grabaciones");
  cierto("revisar la grabación: la lista de tramos solo para administración (y con dos pasos, por PostgREST)", /security definer/.test(lista) && /if not coalesce\(\(select public\.soy_admin\(\)\), false\) then\s+raise exception '[^']+' using errcode = '42501'/.test(lista), lista.slice(0, 300));
  cierto("revocada de public y anon", gra.includes("revoke execute on function public.metropolitano_grabaciones() from public, anon;"));
  cierto("el tramo guarda qué cámaras se veían (pantalla dividida incluida)", /add column numeros int\[\]/.test(gra) && /numeros/.test(funcionSql(gra, "metropolitano_transmision_poner")));
  cierto("las tablas no se dejan leer enteras (sin la carpeta)", /grant select \(id, camara, retraso_s, cambiado_en\) on public\.metropolitano_transmision to authenticated/.test(m) && /grant select \(id, camara, numero, empezo, termino\) on public\.metropolitano_transmision_tramos to authenticated/.test(m));
}

console.log("\n=== La Edge Function y las páginas ===");
{
  const ef = leer("supabase/functions/metropolitano-camaras/index.ts");
  cierto("ya no habla con LiveKit", !/livekit|twirp|egress/i.test(ef.replace(/^\/\/.*$/gm, "")));
  cierto("el secreto de Realtime va solo en la cabecera hacia Cloudflare", /Authorization: "Bearer " \+ CF_SECRETO/.test(ef) && (ef.match(/CF_SECRETO/g) || []).length === 3);
  cierto("quién es quién se lo pregunta a la base con el token de quien llama", /comoQuienLlama\.rpc\("metropolitano_camaras_quien"\)/.test(ef) && !/SERVICE_ROLE/.test(ef));
  const publicar = (/if \(accion === "publicar"\) \{[\s\S]*?\n {2}\}/.exec(ef) || [""])[0];
  cierto("publicar: solo la cámara, solo video (rechaza una oferta con audio)", /if \(q\.rol !== "camara"\)/.test(publicar) && /if \(\/\^m=audio \/m\.test\(sdp\)\)/.test(publicar) && /location: "local", mid, trackName: PISTA/.test(publicar), publicar.slice(0, 300));
  cierto("y anota la sesión con el token de la cámara", /comoQuienLlama\.rpc\("metropolitano_camara_senal", \{ p_sesion: sesion \}\)/.test(publicar));
  cierto("una cámara no pide la lista ni el video de las demás", ef.indexOf('if (q.rol === "camara") return json({ error: "Una cámara no mira a las demás." }, 403);') > ef.indexOf('if (accion === "publicar")') && ef.indexOf('if (q.rol === "camara") return json') < ef.indexOf('if (accion === "lista")'));
  const pedazo = (/if \(cabecera !== null\) \{[\s\S]*?\n {2}\}/.exec(ef) || [""])[0];
  cierto("los pedazos: solo administración y el grabador anotado", /if \(q\.rol !== "organiza"\)/.test(pedazo) && /comoQuienLlama\.rpc\("metropolitano_transmision_grabando", \{ p_grabador: grabador \}\)/.test(pedazo) && /if \(!prefijo\) return json/.test(pedazo));
  cierto("con la hora del servidor y 12 letras al azar en el nombre", /const clave = `\$\{prefijo\}\/\$\{Date\.now\(\)\}-\$\{dur\}-\$\{codec\}-\$\{aleatorio\(12\)\}\.\$\{ext\}`/.test(pedazo));
  cierto("la cabecera x-pedazo está permitida en CORS", /"Access-Control-Allow-Headers": "[^"]*x-pedazo"/.test(ef));
  cierto("está en el armado de funciones", /"metropolitano-camaras": \[\]/.test(leer("herramientas/funciones-armar.js")));
  cierto("y en las desplegadas, con verify_jwt en true", /^metropolitano-camaras\s+true\s/m.test(leer("supabase/esquema/funciones-desplegadas.txt")));
  cierto("la Edge Function de los celulares acepta crear una cámara", /const FUNCIONES = \["guarda", "acreditacion", "porton", "camara"\];/.test(leer("supabase/functions/metropolitano-dispositivos/index.ts")));
  const d = leer("js/metropolitano-dispositivo.js");
  cierto("el celular cámara va a su página", /camara: "metropolitano-camara\.html"/.test(d) && /camara: "Cámara"/.test(d));
  const fuera = (/FUERA_DE_LA_ACADEMIA = new Set\(\[([^\]]*)\]/.exec(leer("js/acceso-vigente.js")) || [])[1] || "";
  cierto("acceso-vigente.js deja la cámara y la sala de control fuera del panel de arbitraje", fuera.includes('"metropolitano-camara.html"') && fuera.includes('"metropolitano-camaras.html"') && fuera.includes('"metropolitano-grabacion.html"'), fuera);
  cierto("/en-vivo/ está en run_worker_first (sin eso el worker no corre ahí)", /"\/en-vivo\/\*"/.test(leer("wrangler.jsonc")));
  for (const f of ["metropolitano-camara.html", "metropolitano-camaras.html"]) {
    const h = leer(f);
    cierto(f + ": carga js/metropolitano-webrtc.js y ya no LiveKit", h.includes('<script src="js/metropolitano-webrtc.js"></script>') && !/livekit/i.test(h));
  }
  cierto("la página pública ya no carga hls.js", !/hls/i.test(leer("metropolitano-en-vivo.html")));
  {
    // Sin su regla en _headers, la de /* (camera=()) le niega la cámara al
    // celular aunque haya dado el permiso: los dobles no lo ven, el celular sí.
    const h = leer("_headers");
    for (const ruta of ["/metropolitano-camara", "/metropolitano-camara.html"]) {
      const bloque = (new RegExp("^" + ruta.replace(/\./g, "\\.") + "\\n((?:  .*\\n)+)", "m").exec(h) || [])[1] || "";
      cierto("_headers deja usar la cámara en " + ruta + " (quita la regla de /* y pone camera=(self))", /! Permissions-Policy/.test(bloque) && /Permissions-Policy: [^\n]*camera=\(self\)/.test(bloque) && /microphone=\(\)/.test(bloque), bloque);
    }
  }
  cierto("la cámara no pide el micrófono", /audio: false/.test(leer("js/metropolitano-camara.js")) && !/audio: true/.test(leer("js/metropolitano-camara.js")));
}

/* ---------------------------------------------------------------- el worker */
const R2_ENV = { ASSETS: { fetch: () => new Response("archivo") }, R2_ENDPOINT: "https://cuenta.r2.cloudflarestorage.com", R2_BUCKET: "camaras", R2_ACCESS_KEY_ID: "llave", R2_SECRET_ACCESS_KEY: "secreto" };
let cargas = 0;
async function workerNuevo() {
  // Una copia nueva cada vez: el worker guarda la respuesta de la base 5 s.
  const fuente = leer("worker.js") + "\n// copia " + (++cargas);
  return (await import("data:text/javascript;base64," + Buffer.from(fuente).toString("base64"))).default;
}
const nombre = (fin, i) => fin + "-4000-avc1-" + ("p" + String(i).padStart(11, "0")) + ".mp4";
// El doble del mundo de afuera: la base y R2 (que lista y da archivos).
function mundo({ retraso, tramos, archivos }) {
  const pedidos = { r2: [], listas: [], firmados: true };
  globalThis.fetch = async (url, op) => {
    const u = new URL(String(url));
    if (u.hostname.endsWith("supabase.co")) {
      return new Response(JSON.stringify({ retraso_s: retraso, al_aire: true, tramos }), { headers: { "Content-Type": "application/json" } });
    }
    if (u.hostname === "cuenta.r2.cloudflarestorage.com") {
      const auth = (op && op.headers && op.headers.Authorization) || "";
      if (!/^AWS4-HMAC-SHA256 Credential=llave\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/.test(auth)) pedidos.firmados = false;
      if (u.pathname === "/camaras" && u.searchParams.get("list-type") === "2") {
        const prefijo = u.searchParams.get("prefix");
        const desde = u.searchParams.get("start-after") || "";
        pedidos.listas.push({ prefijo, desde });
        const claves = Object.keys(archivos).filter((k) => k.startsWith(prefijo) && k > desde).sort();
        return new Response("<ListBucketResult>" + claves.map((k) => "<Contents><Key>" + k + "</Key></Contents>").join("") + "</ListBucketResult>", { headers: { "Content-Type": "application/xml" } });
      }
      const clave = decodeURIComponent(u.pathname.replace(/^\/camaras\//, ""));
      pedidos.r2.push(clave);
      if (archivos[clave] !== undefined) return new Response("video de " + clave);
      return new Response("no", { status: 404 });
    }
    throw new Error("pedido inesperado a " + url);
  };
  return pedidos;
}
const pedir = async (w, ruta, env) => w.fetch(new Request("https://ajedrez-integral.com" + ruta), env || R2_ENV);

(async () => {
  console.log("\n=== El worker: el retraso ===");
  const fetchDeVerdad = globalThis.fetch;
  try {
    const ahora = Date.now();
    const P1 = "metropolitano/20261208-100000-aaaaaa", P2 = "metropolitano/20261208-101500-bbbbbb";
    // Tramo 1: pedazos que terminan cada 4 s, desde hace 200 s hasta ahora.
    const fines = []; for (let t = ahora - 200000; t <= ahora; t += 4000) fines.push(t);
    const archivos1 = Object.fromEntries(fines.map((f, i) => [P1 + "/" + nombre(f, i), true]));
    const unTramo = [{ id: 1, prefijo: P1, empezo: new Date(ahora - 205000).toISOString(), termino: null }];
    {
      const ped = mundo({ retraso: 60, tramos: unTramo, archivos: archivos1 });
      const w = await workerNuevo();
      const j = await (await pedir(w, "/en-vivo/metropolitano.json")).json();
      cierto("con 60 s de retraso: al aire, el tramo 1, listo, en MP4", j.al_aire === true && j.retraso_s === 60 && j.tramo === 1 && j.listo === true && /^video\/mp4; codecs="avc1/.test(j.tipo), j);
      cierto("trae los últimos 6 pedazos que ya se pueden ver", j.pedazos.length === 6 && j.pedazos.every((p) => p.u.startsWith("/en-vivo/p/1/") && p.d === 4000), j.pedazos);
      cierto("y ninguno más nuevo que el retraso", j.pedazos.every((p) => p.fin <= Date.now() - 60000), j.pedazos.map((p) => Math.round((Date.now() - p.fin) / 1000)));
      cierto("el último es el más nuevo que ya se puede ver", j.pedazos[5].fin > Date.now() - 64000 - 2000, Math.round((Date.now() - j.pedazos[5].fin) / 1000));
      const l = ped.listas[0] || {};
      cierto("a R2 le pide la lista de la carpeta del tramo, desde un poco antes del corte", l.prefijo === P1 + "/" && Number(l.desde.slice(P1.length + 1)) > ahora - 60000 - 100000 && Number(l.desde.slice(P1.length + 1)) < ahora - 60000, l);
      const nuevo = nombre(fines[fines.length - 2], fines.length - 2);   // terminó hace ~4 s
      const viejo = nombre(fines[fines.length - 30], fines.length - 30); // hace ~116 s
      const rn = await pedir(w, "/en-vivo/p/1/" + nuevo);
      cierto("un pedazo más nuevo que el retraso contesta 404 aunque exista en R2", rn.status === 404 && !ped.r2.includes(P1 + "/" + nuevo), { estado: rn.status });
      const rv = await pedir(w, "/en-vivo/p/1/" + viejo);
      cierto("uno más viejo, 200 con el video de R2 y como MP4", rv.status === 200 && rv.headers.get("content-type") === "video/mp4" && (await rv.text()) === "video de " + P1 + "/" + viejo);
      cierto("un pedazo de un tramo que no existe, 404", (await pedir(w, "/en-vivo/p/9/" + viejo)).status === 404);
      cierto("un nombre que no es de pedazo, 404 (sin ir a R2)", (await pedir(w, "/en-vivo/p/1/" + viejo.replace(".mp4", ".webm"))).status === 404 && (await pedir(w, "/en-vivo/p/1/lista-de-cosas-varias.m3u8")).status === 404);
      cierto("cada pedido a R2 va firmado (AWS4, a la cubeta)", ped.firmados && ped.r2.length > 0 && ped.listas.length > 0, ped.r2);
    }
    {
      mundo({ retraso: 0, tramos: unTramo, archivos: archivos1 });
      const w = await workerNuevo();
      const j = await (await pedir(w, "/en-vivo/metropolitano.json")).json();
      cierto("con retraso 0 llega el último pedazo", j.pedazos.length && j.pedazos[j.pedazos.length - 1].fin === fines[fines.length - 1], j.pedazos.slice(-1));
    }
    {
      mundo({ retraso: 3600, tramos: unTramo, archivos: archivos1 });
      const w = await workerNuevo();
      igual("con una hora de retraso y la cámara al aire hace 3 minutos: todavía nada", await (await pedir(w, "/en-vivo/metropolitano.json")).json(), { al_aire: false, retraso_s: 3600, tramo: null, listo: false, tipo: null, pedazos: [] });
    }
    {
      // Cambio de cámara hace 100 s: con 60 s se ve el tramo 2; con 150 s, todavía el 1.
      const dos = [
        { id: 1, prefijo: P1, empezo: new Date(ahora - 205000).toISOString(), termino: new Date(ahora - 100000).toISOString() },
        { id: 2, prefijo: P2, empezo: new Date(ahora - 100000).toISOString(), termino: null },
      ];
      const archivos = {};
      fines.forEach((f, i) => { archivos[(f <= ahora - 100000 ? P1 : P2) + "/" + nombre(f, i)] = true; });
      mundo({ retraso: 60, tramos: dos, archivos });
      let w = await workerNuevo();
      igual("cambio de cámara: con 60 s de retraso ya se ve la nueva (tramo 2)", (await (await pedir(w, "/en-vivo/metropolitano.json")).json()).tramo, 2);
      mundo({ retraso: 150, tramos: dos, archivos });
      w = await workerNuevo();
      const j = await (await pedir(w, "/en-vivo/metropolitano.json")).json();
      cierto("con 150 s, todavía la de antes (tramo 1), con sus pedazos", j.tramo === 1 && j.pedazos.length > 0 && j.pedazos.every((p) => p.u.startsWith("/en-vivo/p/1/")), j);
    }
    console.log("\n=== El worker: revisar la grabación ===");
    {
      const C = "20261209-154612-abc123", P = "metropolitano/" + C;
      const claves = []; for (let i = 0; i < 7; i++) claves.push(P + "/" + nombre(ahora - (7 - i) * 4000, i));
      claves.push(P + "/" + nombre(ahora - 500, 7));   // terminó hace medio segundo: sin retraso, también se ve
      const base = [];
      globalThis.fetch = async (url, op) => {
        const u = new URL(String(url));
        if (u.hostname.endsWith("supabase.co")) {
          const auth = op.headers.Authorization;
          base.push({ ruta: u.pathname, auth, apikey: op.headers.apikey });
          if (auth === "Bearer token.de.administracion.0123456789") {
            return new Response(JSON.stringify([{ id: 7, prefijo: P, numeros: [1, 3], empezo: new Date(ahora - 30000).toISOString(), termino: null },
              { id: 6, prefijo: "metropolitano/../../otra", numeros: [2], empezo: new Date(ahora - 90000).toISOString(), termino: null }]), { headers: { "Content-Type": "application/json" } });
          }
          return new Response(JSON.stringify({ code: "42501", message: "Solo administración revisa la grabación." }), { status: 403, headers: { "Content-Type": "application/json" } });
        }
        if (u.hostname === "cuenta.r2.cloudflarestorage.com") {
          if (u.pathname === "/camaras" && u.searchParams.get("list-type") === "2") {
            // De a 3, con la ficha para seguir (como R2 con más de mil).
            const desde = u.searchParams.get("continuation-token") || "";
            const todas = claves.filter((k) => k.startsWith(u.searchParams.get("prefix")) && k > desde);
            const estas = todas.slice(0, 3);
            const mas = todas.length > 3;
            return new Response("<ListBucketResult>" + estas.map((k) => "<Contents><Key>" + k + "</Key></Contents>").join("")
              + "<IsTruncated>" + mas + "</IsTruncated>" + (mas ? "<NextContinuationToken>" + estas[2].replace(/&/g, "&amp;") + "</NextContinuationToken>" : "") + "</ListBucketResult>");
          }
          const clave = decodeURIComponent(u.pathname.replace(/^\/camaras\//, ""));
          return claves.includes(clave) ? new Response("video de " + clave) : new Response("no", { status: 404 });
        }
        throw new Error("pedido inesperado a " + url);
      };
      const w = await workerNuevo();
      const conToken = (t) => w.fetch(new Request("https://ajedrez-integral.com/en-vivo/revisar.json", { headers: t ? { Authorization: "Bearer " + t } : {} }), R2_ENV);
      cierto("sin sesión, 401", (await conToken(null)).status === 401);
      const r403 = await conToken("token.de.otra.persona.0123456789");
      cierto("con la sesión de alguien que no es administración, la base dice que no: 403 con su mensaje", r403.status === 403 && /Solo administración/.test((await r403.json()).error));
      const lista = await (await conToken("token.de.administracion.0123456789")).json();
      cierto("a la base le pregunta con EL TOKEN DE QUIEN PIDE (no con el anónimo)", base.length === 2 && base[1].ruta === "/rest/v1/rpc/metropolitano_grabaciones" && base[1].auth === "Bearer token.de.administracion.0123456789", base);
      const t = (lista.tramos || [])[0] || {};
      cierto("administración recibe los tramos con su carpeta, sus cámaras y una llave", lista.tramos.length === 1 && t.id === 7 && t.carpeta === C && JSON.stringify(t.numeros) === "[1,3]" && /^\d{10}\.[0-9a-f]{64}$/.test(t.k), lista);
      cierto("una carpeta rara de la base no pasa", !lista.tramos.some((x) => x.id === 6));
      const jp = await (await pedir(w, "/en-vivo/revisar/" + C + ".json?k=" + encodeURIComponent(t.k))).json();
      cierto("con la llave, todos los pedazos del tramo (aunque R2 los dé de a 3), en orden", jp.pedazos && jp.pedazos.length === 8 && jp.pedazos.every((p, i) => i === 0 || p.fin > jp.pedazos[i - 1].fin) && jp.pedazos.every((p) => p.u.startsWith("/en-vivo/revisar/" + C + "/") && p.u.includes("?k=") && /^video\/mp4/.test(p.tipo)), jp);
      const ultimo = jp.pedazos[7];
      const rp = await pedir(w, ultimo.u);
      cierto("un pedazo, sin retraso (el de hace medio segundo también), como MP4", rp.status === 200 && rp.headers.get("content-type") === "video/mp4" && (await rp.text()) === "video de " + claves[7]);
      const archivo = claves[0].split("/").pop();
      cierto("sin llave, o con la llave cambiada, 403", (await pedir(w, "/en-vivo/revisar/" + C + "/" + archivo)).status === 403 && (await pedir(w, "/en-vivo/revisar/" + C + "/" + archivo + "?k=" + t.k.slice(0, -1) + (t.k.endsWith("0") ? "1" : "0"))).status === 403);
      cierto("la llave de una carpeta no abre otra", (await pedir(w, "/en-vivo/revisar/20261209-160000-zzzzzz.json?k=" + encodeURIComponent(t.k))).status === 403);
      const crypto = require("crypto");
      const vencida = String(Math.floor(Date.now() / 1000) - 60);
      const kVencida = vencida + "." + crypto.createHmac("sha256", "revisar-grabacion|secreto").update(C + "|" + vencida).digest("hex");
      const kBuena = String(Math.floor(Date.now() / 1000) + 600);
      cierto("la llave se firma como dice el worker (una hecha aparte con su secreto, sirve)", (await pedir(w, "/en-vivo/revisar/" + C + ".json?k=" + kBuena + "." + crypto.createHmac("sha256", "revisar-grabacion|secreto").update(C + "|" + kBuena).digest("hex"))).status === 200);
      cierto("y una llave vencida, aunque esté bien firmada, 403", (await pedir(w, "/en-vivo/revisar/" + C + ".json?k=" + kVencida)).status === 403);
      cierto("un nombre que no es de pedazo, 404", (await pedir(w, "/en-vivo/revisar/" + C + "/cualquier-cosa-de-mas-de-veinte.txt?k=" + encodeURIComponent(t.k))).status === 404);
    }
    {
      const w = await workerNuevo();
      const r = await pedir(w, "/en-vivo/metropolitano.json", { ASSETS: R2_ENV.ASSETS });
      cierto("sin los secretos de R2 contesta 503 y lo dice", r.status === 503 && (await r.json()).sin_configurar === true);
      cierto("una ruta rara de /en-vivo/ es 404", (await pedir(w, "/en-vivo/otra.json")).status === 404 && (await pedir(w, "/en-vivo/metropolitano.m3u8")).status === 404);
    }
  } finally {
    globalThis.fetch = fetchDeVerdad;
  }

  /* -------------------------------------------------------------- con navegador */
  const CAM = "11111111-2222-4333-8444-555555555555";
  const CAM2 = "66666666-7777-4888-8999-aaaaaaaaaaaa";
  const MIO = "grabadoradeprueba0000001";      // 24 letras: el grabador de esta pestaña
  const json = (r, body, status) => r.fulfill({ status: status || 200, contentType: "application/json", body: JSON.stringify(body) });

  // El doble de RTCPeerConnection: no sale a internet. Al recibir una oferta de
  // Cloudflare, da una pista de video DE VERDAD (un lienzo que se mueve) por
  // cada «m=video» con su mid, para que MediaRecorder tenga qué grabar.
  const RTC_DOBLE = () => {
    window.__rtc = [];
    function lienzo() {
      const c = document.createElement("canvas"); c.width = 320; c.height = 180;
      const x = c.getContext("2d"); let n = 0;
      setInterval(() => { x.fillStyle = "hsl(" + (n++ * 9) + ",70%,50%)"; x.fillRect(0, 0, 320, 180); }, 40);
      return c.captureStream(25).getVideoTracks()[0];
    }
    class PC extends EventTarget {
      constructor(cfg) { super(); this.cfg = cfg; this.transceivers = []; this.iceGatheringState = "complete"; this.connectionState = "connected"; this.localDescription = null; window.__rtc.push(this); }
      addTransceiver(track, op) { const t = { mid: String(this.transceivers.length), direction: op && op.direction, track, sender: { track, getParameters: () => ({ encodings: [{}] }), setParameters: async () => {}, replaceTrack: async () => {} } }; this.transceivers.push(t); return t; }
      getSenders() { return this.transceivers.map((t) => t.sender); }
      async createOffer() { return { type: "offer", sdp: "v=0\r\n" + this.transceivers.map((t) => "m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=mid:" + t.mid + "\r\n").join("") }; }
      async createAnswer() { return { type: "answer", sdp: "v=0\r\nrespuesta" }; }
      async setLocalDescription(d) { this.localDescription = d; }
      async setRemoteDescription(d) {
        this.remota = d;
        if (d.type === "offer") {
          for (const m of d.sdp.matchAll(/a=mid:(\S+)/g)) {
            const ev = new Event("track"); ev.track = lienzo(); ev.transceiver = { mid: m[1] };
            setTimeout(() => this.dispatchEvent(ev), 10);
          }
        }
      }
      close() { this.cerrada = true; }
    }
    window.RTCPeerConnection = PC;
  };

  const nav = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });

    /* ----- Pedazos de video de verdad, grabados como los graba la sala de control ----- */
    let pedazos = [];
    {
      const p = await ctx.newPage();
      await p.setContent("<canvas id=c width=320 height=180></canvas>");
      pedazos = await p.evaluate(async () => {
        const c = document.getElementById("c"), x = c.getContext("2d"); let n = 0;
        setInterval(() => { x.fillStyle = "hsl(" + (n++ * 9) + ",70%,50%)"; x.fillRect(0, 0, 320, 180); }, 40);
        const track = c.captureStream(25).getVideoTracks()[0];
        const fmt = MediaRecorder.isTypeSupported("video/webm;codecs=vp8") ? "video/webm;codecs=vp8" : "video/mp4;codecs=avc1";
        const salen = [];
        await new Promise((listo) => {
          let cuenta = 0;
          (function trozo() {
            const rec = new MediaRecorder(new MediaStream([track]), { mimeType: fmt }); const partes = []; let primero = true;
            rec.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); if (primero && rec.state === "recording") { primero = false; if (++cuenta < 5) trozo(); rec.stop(); } };
            rec.onstop = async () => { const b = new Uint8Array(await new Blob(partes).arrayBuffer()); let s = ""; for (const x of b) s += String.fromCharCode(x); salen.push(btoa(s)); if (salen.length === 5) listo(); };
            rec.start(1000);
          })();
        });
        return { fmt, datos: salen };
      });
      await p.close();
    }

    /* ----- La página pública ----- */
    console.log("\n=== La transmisión pública ===");
    {
      const p = await ctx.newPage();
      const errores = []; p.on("pageerror", (e) => errores.push(e.message));
      const tipo = pedazos.fmt.startsWith("video/webm") ? 'video/webm; codecs="vp8"' : 'video/mp4; codecs="avc1.42E01F"';
      const lista = (tramo, n) => pedazos.datos.slice(0, n).map((_, i) => ({ u: "/en-vivo/p/" + tramo + "/" + i, d: 1000, fin: 1000 + i }));
      let estado = { al_aire: false, retraso_s: 900, tramo: null, listo: false, tipo: null, pedazos: [] };
      const traidos = [];
      await p.route("**/en-vivo/metropolitano.json", (r) => json(r, estado));
      await p.route("**/rest/v1/rpc/metropolitano_transmision_publico", (r) => json(r, {}));
      await p.route("**/en-vivo/p/**", (r) => { const i = Number(r.request().url().split("/").pop()); traidos.push(r.request().url().replace(/^.*\/en-vivo\//, "")); return r.fulfill({ contentType: "video/webm", body: Buffer.from(pedazos.datos[i], "base64") }); });
      await p.addInitScript(() => { const MS = window.MediaSource; window.__fuentes = 0; window.MediaSource = class extends MS { constructor() { super(); window.__fuentes++; } }; });
      await p.goto(BASE + "/metropolitano-en-vivo.html");
      await p.waitForFunction(() => /Ahora no hay transmisión/.test(document.getElementById("aviso-titulo").textContent));
      cierto("sin nada al aire, lo dice con palabras", true);
      const otraVez = () => p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      estado = { al_aire: true, retraso_s: 900, tramo: 3, listo: false, tipo: null, pedazos: [] };
      await otraVez();
      await p.waitForFunction(() => /por empezar/.test(document.getElementById("aviso-titulo").textContent));
      cierto("al aire pero sin video todavía: está por empezar, con el retraso", /15 minutos de retraso/.test(await p.textContent("#aviso-texto")), await p.textContent("#aviso-texto"));
      estado = { al_aire: true, retraso_s: 900, tramo: 3, listo: true, tipo, pedazos: lista(3, 3) };
      await otraVez();
      await p.waitForFunction(() => window.__fuentes === 1 && document.getElementById("video").currentTime > 0.3, null, { timeout: 15000 }).catch(() => {});
      igual("lista: trae solo los dos últimos pedazos para empezar", traidos.slice(), ["p/3/1", "p/3/2"]);
      cierto("y el video avanza (los pedazos se pegan de verdad)", await p.evaluate(() => document.getElementById("video").currentTime > 0.3 && !document.getElementById("video").error), await p.evaluate(() => [document.getElementById("video").currentTime, document.getElementById("video").error && document.getElementById("video").error.message]));
      cierto("el video se ve y el aviso no", await p.locator("#video").isVisible() && !(await p.locator("#aviso").isVisible()));
      cierto("y dice el retraso", /15 minutos de retraso, para que nadie pueda pasarle jugadas/.test(await p.textContent("#retraso")));
      estado = { al_aire: true, retraso_s: 900, tramo: 3, listo: true, tipo, pedazos: lista(3, 4) };
      await otraVez();
      await p.waitForFunction(() => true);
      await p.waitForTimeout(800);
      igual("en la vuelta siguiente trae solo el pedazo nuevo, en el mismo reproductor", [traidos.slice(2), await p.evaluate(() => window.__fuentes)], [["p/3/3"], 1]);
      const sinHuecos = await p.evaluate(() => { const b = document.getElementById("video").buffered; return b.length === 1; });
      cierto("lo pegado es un solo tramo continuo, sin huecos", sinHuecos);
      estado = { al_aire: true, retraso_s: 900, tramo: 4, listo: true, tipo, pedazos: lista(4, 2) };
      await otraVez();
      // Las dos cosas: el reproductor nuevo y el pedazo del tramo nuevo (llega después).
      for (const hasta = Date.now() + 10000; Date.now() < hasta;) {
        if (traidos.includes("p/4/1") && await p.evaluate(() => window.__fuentes) === 2) break;
        await p.waitForTimeout(200);
      }
      cierto("otra cámara (otro tramo): arma el reproductor de nuevo", await p.evaluate(() => window.__fuentes) === 2 && traidos.includes("p/4/1"));
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }

    /* ----- La sala de control ----- */
    console.log("\n=== Revisar la grabación (administración) ===");
    {
      const p = await ctx.newPage();
      const errores = []; p.on("pageerror", (e) => errores.push(e.message));
      const C = "20261209-154612-abc123";
      const tipo = pedazos.fmt.startsWith("video/webm") ? "video/webm" : "video/mp4";
      // Cinco pedazos, uno por minuto (así «Ir a la hora», que va por minutos, cae en uno distinto).
      const T0 = Math.floor(Date.now() / 60000) * 60000 - 10 * 60000;
      const lista = pedazos.datos.map((_, i) => ({ u: "/en-vivo/revisar/" + C + "/" + i + "?k=llave", d: 1000, fin: T0 + i * 60000 + 1000, tipo }));
      const traidos = [], conToken = [];
      await p.route("**/en-vivo/revisar.json", (r) => {
        conToken.push(r.request().headers()["authorization"] || "");
        return json(r, { tramos: [
          { id: 9, numeros: [1, 3, 5], empezo: new Date(T0).toISOString(), termino: null, carpeta: C, k: "llave" },
          { id: 8, numeros: [2], empezo: new Date(T0 - 86400000).toISOString(), termino: new Date(T0 - 86400000 + 600000).toISOString(), carpeta: "20261208-154612-zzz999", k: "llave2" },
        ] });
      });
      await p.route("**/en-vivo/revisar/" + C + ".json*", (r) => json(r, { pedazos: lista }));
      await p.route("**/en-vivo/revisar/" + C + "/*", (r) => { const i = Number(new URL(r.request().url()).pathname.split("/").pop()); traidos.push(i); return r.fulfill({ contentType: tipo, body: Buffer.from(pedazos.datos[i], "base64") }); });
      await p.goto(BASE + "/metropolitano-grabacion.html");
      await p.locator("#app").waitFor({ state: "visible", timeout: 10000 });
      cierto("pide los tramos con el token de la sesión", /^Bearer .{10,}/.test(conToken[0] || ""), conToken);
      cierto("un grupo por día, con su fecha escrita", (await p.locator("#tramos section").count()) === 2 && /^\S+,? \d{1,2} de [a-z]+$/.test(await p.locator("#tramos section h3").first().textContent()), await p.locator("#tramos section h3").allTextContents());
      const b = p.locator('#tramos button[data-tramo="9"]');
      cierto("la pantalla dividida dice qué cámaras se veían", /Pantalla dividida: cámaras 1, 3 y 5/.test(await b.textContent()) && /sigue al aire/.test(await b.textContent()), await b.textContent());
      cierto("y un tramo de una sola cámara, la suya", /Cámara 2/.test(await p.locator('#tramos button[data-tramo="8"]').textContent()));
      cierto("antes de elegir, el reproductor no está", !(await p.locator("#ver").isVisible()) && await p.locator("#ver-vacio").isVisible());
      await b.click();
      await p.waitForFunction(() => document.getElementById("video").currentTime > 0.2, null, { timeout: 15000 }).catch(() => {});
      cierto("al elegir un tramo, el video se ve y avanza", await p.locator("#video").isVisible() && await p.evaluate(() => document.getElementById("video").currentTime > 0.2 && !document.getElementById("video").error));
      cierto("el botón elegido lo dice (aria-pressed)", await b.getAttribute("aria-pressed") === "true");
      cierto("dice la hora de lo que se ve y en qué pedazo va", /Hora de lo que se ve: .+ \(pedazo [12] de 5\)/.test(await p.textContent("#hora-video")), await p.textContent("#hora-video"));
      cierto("y cuánto video hay", /5 pedazos/.test(await p.textContent("#estado")), await p.textContent("#estado"));
      cierto("trae el siguiente de antemano", traidos.includes(0) && traidos.includes(1), traidos);
      const bajar = await p.evaluate(() => [document.getElementById("bajar").getAttribute("href"), document.getElementById("bajar").download]);
      cierto("se puede bajar el pedazo que se ve", /^\/en-vivo\/revisar\/20261209-154612-abc123\/\d\?k=llave$/.test(bajar[0]) && /^metropolitano-20261209-154612-abc123-000\d\.(mp4|webm)$/.test(bajar[1]), bajar);
      await p.waitForFunction(() => /pedazo [3-5] de 5/.test(document.getElementById("hora-video").textContent), null, { timeout: 15000 }).catch(() => {});
      cierto("al terminar un pedazo sigue solo con el siguiente", /pedazo [3-5] de 5/.test(await p.textContent("#hora-video")), await p.textContent("#hora-video"));
      await p.evaluate((ms) => { document.getElementById("ir-hora").value = window.HoraCR.paraCampo(ms); }, T0 + 3 * 60000 + 100);
      await p.click('#form-ir button[type="submit"]');
      await p.waitForFunction(() => /pedazo 4 de 5/.test(document.getElementById("hora-video").textContent), null, { timeout: 8000 }).catch(() => {});
      cierto("«Ir a la hora» (en hora de Costa Rica) busca el pedazo de esa hora", /pedazo 4 de 5/.test(await p.textContent("#hora-video")), await p.textContent("#hora-video"));
      await p.click("#despues");
      await p.waitForFunction(() => /pedazo 5 de 5/.test(document.getElementById("hora-video").textContent), null, { timeout: 8000 }).catch(() => {});
      cierto("en el último, «siguiente» se apaga y «anterior» no", await p.locator("#despues").isDisabled() && !(await p.locator("#antes").isDisabled()));
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }
    {
      const p = await ctx.newPage();
      await p.route("**/en-vivo/revisar.json", (r) => json(r, { error: "Solo administración revisa la grabación." }, 403));
      await p.goto(BASE + "/metropolitano-grabacion.html");
      await p.locator("#denegado").waitFor({ state: "visible", timeout: 10000 });
      cierto("sin permiso, lo dice con el mensaje de la base y no muestra nada más", /Solo administración revisa la grabación/.test(await p.textContent("#denegado")) && !(await p.locator("#app").isVisible()));
      await p.close();
    }

    async function salaDeControl(rol, transmision, camaras, aparatos) {
      const p = await ctx.newPage();
      const errores = []; p.on("pageerror", (e) => errores.push(e.message));
      const pedidos = [], subidos = [];
      await p.addInitScript(RTC_DOBLE);
      await p.addInitScript((g) => sessionStorage.setItem("metropolitano_grabador", g), MIO);
      await p.route("**/rest/v1/**", (r) => json(r, []));
      await p.route("**/rest/v1/profiles**", (r) => json(r, { is_admin: rol === "organiza" }));
      await p.route("**/rest/v1/rpc/metropolitano_camaras_quien", (r) => json(r, { rol, yo: "u1" }));
      await p.route("**/rest/v1/metropolitano_transmision**", (r) => json(r, transmision));
      await p.route("**/rest/v1/metropolitano_dispositivos**", (r) => { pedidos.push({ aparatos: r.request().url() }); return json(r, aparatos || []); });
      await p.route("**/rest/v1/rpc/metropolitano_transmision_poner", (r) => { pedidos.push({ rpc: JSON.parse(r.request().postData()) }); return json(r, { ok: true }); });
      await p.route("**/functions/v1/metropolitano-camaras", (r) => {
        const cab = r.request().headers()["x-pedazo"];
        if (cab) { subidos.push({ cab: JSON.parse(cab), tam: (r.request().postDataBuffer() || Buffer.alloc(0)).length, tipo: r.request().headers()["content-type"] }); return json(r, { ok: true }); }
        const q = JSON.parse(r.request().postData()); pedidos.push(q);
        if (q.accion === "lista") return json(r, { camaras });
        if (q.accion === "mirar") return json(r, { sesion: "sesionsala0001", oferta: "v=0\r\n" + q.camaras.map((_, i) => "m=video 9 x 96\r\na=mid:" + i + "\r\n").join(""), pistas: q.camaras.map((id, i) => ({ id, mid: String(i), error: null })) });
        return json(r, { ok: true });
      });
      await p.goto(BASE + "/metropolitano-camaras.html");
      await p.locator("#app").waitFor({ state: "visible", timeout: 10000 });
      return { p, pedidos, subidos, errores };
    }
    const UNA = [{ id: CAM, numero: 3, nombre: "Mesa <b>1</b>", sesion: "sesioncamara03" }];

    console.log("\n=== La sala de control (administración) ===");
    {
      const { p, pedidos, subidos, errores } = await salaDeControl("organiza", { camara: null, retraso_s: 900, grabador: null }, UNA);
      await p.waitForFunction(() => { const v = document.querySelector("#camaras li video"); return v && v.srcObject; }, null, { timeout: 10000 });
      cierto("pide la lista y el video de la cámara, y responde la oferta", pedidos.some((x) => x.accion === "lista") && pedidos.some((x) => x.accion === "mirar" && x.camaras[0] === CAM) && pedidos.some((x) => x.accion === "responder" && x.sesion === "sesionsala0001" && /^v=0/.test(x.sdp)), pedidos);
      const li = p.locator("#camaras li").first();
      igual("cada cámara con su nombre, como texto", await li.locator("h3").textContent(), "Cámara 3 · Mesa <b>1</b>");
      cierto("el nombre no se vuelve HTML", (await li.locator("h3 b").count()) === 0);
      cierto("y su video en la tarjeta, con la pista que llegó por su mid", await li.locator("video").getAttribute("data-pista") === "0");
      cierto("sin nada al aire, lo dice", /no hay ninguna cámara al aire/.test(await p.textContent("#aire-texto")));
      igual("el retraso guardado en minutos", await p.inputValue("#retraso"), "15");
      cierto("sin nada al aire, nadie graba ni sube", subidos.length === 0);
      await li.locator("button.poner").click();
      await p.waitForFunction(() => /Listo/.test(document.getElementById("estado").textContent));
      const puesto = (pedidos.find((x) => x.rpc) || {}).rpc || {};
      cierto("«Poner al aire» anota la cámara, el retraso, una carpeta nueva y esta grabadora",
        puesto.p_camara === CAM && puesto.p_retraso_s === 900 && /^metropolitano\/\d{8}-\d{6}-[a-z0-9]{6}$/.test(puesto.p_prefijo || "") && puesto.p_grabador === MIO, puesto);

      await p.fill("#retraso", "0");
      const antes = pedidos.length;
      await li.locator("button.poner").click();
      const dialogo = p.locator("dialog.avisos-dialogo");
      await dialogo.waitFor({ state: "visible" });
      cierto("con retraso 0, pregunta antes y lo explica", /pasarle jugadas/.test(await dialogo.textContent()) && await dialogo.locator("button", { hasText: "Poner al aire sin retraso" }).count() === 1);
      await dialogo.locator("button", { hasText: "Cancelar" }).click();
      await p.waitForTimeout(300);
      cierto("y si se cancela, no pone nada", !pedidos.slice(antes).some((x) => x.rpc));
      await p.fill("#retraso", "2,5");
      await p.click('#form-retraso button[type="submit"]');
      await p.waitForFunction(() => /Retraso guardado/.test(document.getElementById("estado").textContent));
      igual("«Guardar el retraso» acepta la coma y lo guarda en segundos", pedidos.filter((x) => x.rpc).pop().rpc, { p_camara: null, p_retraso_s: 150, p_solo_retraso: true });
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }
    {
      const ahora = new Date().toISOString();
      const { p, pedidos, subidos, errores } = await salaDeControl("organiza", { camara: CAM, retraso_s: 900, grabador: MIO }, UNA, [{ id: CAM, ultimo_uso: ahora, aparato: { app: true, despierto: false, bateria: 15, cargando: false } }]);
      await p.waitForFunction(() => /Al aire:/.test(document.getElementById("aire-texto").textContent));
      await p.waitForFunction(() => /Batería 15 %/.test((document.querySelector("#camaras li p.aparato") || {}).textContent || ""), null, { timeout: 10000 }).catch(() => {});
      const ap = await p.textContent("#camaras li p.aparato");
      cierto("la tarjeta dice la batería con palabras y avisa si está baja y sin cargar", /🪫 Batería 15 %, sin cargar: conéctalo pronto/.test(ap), ap);
      cierto("y avisa que el celular se puede bloquear", /se puede bloquear solo[\s\S]*Evitar que se bloquee/.test(ap) && await p.locator("#camaras li p.aparato").evaluate((e) => e.checkVisibility()), ap);
      cierto("la batería la pide solo de los celulares cámara", pedidos.some((x) => x.aparatos && /funcion=eq\.camara/.test(x.aparatos)), pedidos.filter((x) => x.aparatos));
      await p.locator("#mosaico canvas").waitFor({ state: "visible", timeout: 10000 });
      const marco = await p.evaluate(() => new Promise((listo) => setTimeout(() => {
        const x = document.querySelector("#mosaico canvas").getContext("2d");
        const px = (a, b) => Array.from(x.getImageData(a, b, 1, 1).data.slice(0, 3));
        listo({ centro: px(640, 336), franja: px(640, 717), lado: px(40, 336) });
      }, 1500)));
      cierto("con una sola cámara también sale el marco: la cámara al centro, la franja azul abajo", marco.centro.some((v) => v > 40) && JSON.stringify(marco.franja) === "[29,19,77]", marco);
      cierto("lo que está al aire se dice con palabras", /Al aire: Cámara 3 · Mesa <b>1<\/b>, con 15 minutos de retraso\./.test(await p.textContent("#aire-texto")), await p.textContent("#aire-texto"));
      cierto("y la tarjeta lo dice escrito, no solo con el color", await p.locator("#camaras li span", { hasText: "AL AIRE" }).isVisible());
      cierto("si esta computadora es la grabadora, lo dice y pide no cerrarla", /Esta computadora está grabando[\s\S]*No la cierres/.test(await p.textContent("#grabacion-texto")) && !(await p.locator("#tomar").isVisible()));
      await p.waitForFunction(() => true);
      const t0 = Date.now();
      while (subidos.length < 2 && Date.now() - t0 < 20000) await p.waitForTimeout(300);
      cierto("graba y sube pedazos, cada uno con la cabecera x-pedazo", subidos.length >= 2 && subidos.every((s) => s.cab.grabador === MIO && s.cab.dur_ms >= 500 && ["avc1", "vp8", "vp9"].includes(s.cab.codec) && s.tam > 100), subidos);
      cierto("cada pedazo es un archivo entero que se reproduce solo (el doble no se nota: MediaRecorder de verdad)", subidos.length >= 2 && subidos.every((s) => /^video\/(mp4|webm)/.test(s.tipo || "")), subidos.map((s) => s.tipo));
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }
    {
      const { p, subidos, errores } = await salaDeControl("organiza", { camara: CAM, retraso_s: 900, grabador: "otragrabadora00000000000" }, UNA);
      await p.waitForFunction(() => /Otra computadora/.test(document.getElementById("grabacion-texto").textContent));
      cierto("si graba otra computadora, lo dice y ofrece tomar la grabación", await p.locator("#tomar").isVisible());
      await p.waitForTimeout(5000);
      cierto("y no sube nada", subidos.length === 0, subidos.length);
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }
    {
      const { p, errores } = await salaDeControl("organiza", { camara: CAM, retraso_s: 900, grabador: MIO }, []);
      await p.waitForFunction(() => /Al aire:/.test(document.getElementById("aire-texto").textContent));
      cierto("si la cámara al aire no tiene señal, avisa", await p.locator("#aire-caida").isVisible() && /una cámara que ahora no está conectada/.test(await p.textContent("#aire-texto")));
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }
    console.log("\n=== La sala de control: pantalla dividida ===");
    const DOS = [UNA[0], { id: CAM2, numero: 5, nombre: "Mesa 2", sesion: "sesioncamara05" }];
    {
      const { p, pedidos, errores } = await salaDeControl("organiza", { camara: null, camaras: null, retraso_s: 900, grabador: null }, DOS);
      await p.waitForFunction(() => document.querySelectorAll("#camaras li video").length === 2 && [...document.querySelectorAll("#camaras li video")].every((v) => v.srcObject), null, { timeout: 10000 });
      cierto("sin nada al aire no ofrece «Sumar» (sería lo mismo que «Poner al aire sola»)", (await p.locator("button.sumar").filter({ visible: true }).count()) === 0);
      cierto("«Poner todas al aire» está con dos cámaras conectadas", !(await p.locator("#poner-todas").isDisabled()));
      await p.click("#poner-todas");
      await p.waitForFunction(() => /Listo/.test(document.getElementById("estado").textContent));
      const puesto = (pedidos.find((x) => x.rpc) || {}).rpc || {};
      igual("pone al aire la lista, en orden, con la primera también en p_camara", [puesto.p_camara, puesto.p_camaras, puesto.p_grabador], [CAM, [CAM, CAM2], MIO]);
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }
    {
      const { p, pedidos, subidos, errores } = await salaDeControl("organiza", { camara: CAM, camaras: [CAM, CAM2], retraso_s: 900, grabador: MIO }, DOS);
      await p.waitForFunction(() => /pantalla dividida/.test(document.getElementById("aire-texto").textContent));
      cierto("lo que está al aire dice las dos cámaras", /Al aire, en pantalla dividida \(2 cámaras\): Cámara 3 · Mesa <b>1<\/b>, Cámara 5 · Mesa 2; con 15 minutos de retraso\./.test(await p.textContent("#aire-texto")), await p.textContent("#aire-texto"));
      cierto("y las dos tarjetas dicen AL AIRE", (await p.locator("#camaras li span", { hasText: "AL AIRE" }).filter({ visible: true }).count()) === 2);
      await p.locator("#mosaico canvas").waitFor({ state: "visible", timeout: 10000 });
      cierto("en pantalla dividida, cada tarjeta ofrece «Sacar del aire» y «Dejar solo esta»", (await p.locator("button.sumar", { hasText: "Sacar del aire" }).filter({ visible: true }).count()) === 2 && (await p.locator("button.poner", { hasText: "Dejar solo esta" }).count()) === 2);
      cierto("«Poner todas» no hace falta: ya están todas", await p.locator("#poner-todas").isDisabled() && /Ya están todas/.test(await p.textContent("#varias-texto")));
      const t0 = Date.now();
      while (subidos.length < 2 && Date.now() - t0 < 20000) await p.waitForTimeout(300);
      cierto("la grabadora muestra la pantalla dividida y la graba en pedazos", subidos.length >= 2 && subidos.every((s) => s.cab.grabador === MIO && s.tam > 100), subidos.length);
      const colores = await p.evaluate(() => {
        const c = document.querySelector("#mosaico canvas"); const x = c.getContext("2d");
        const px = (a, b) => Array.from(x.getImageData(a, b, 1, 1).data.slice(0, 3));
        return { izq: px(320, 336), der: px(960, 336), medio: px(640, 336), franja: px(640, 717), w: c.width, h: c.height };
      });
      cierto("el lienzo es de 1280 × 720, con una cámara a cada lado y la raya en medio", colores.w === 1280 && colores.h === 720 && colores.izq.some((v) => v > 40) && colores.der.some((v) => v > 40) && colores.medio.every((v) => v < 20), colores);
      igual("abajo, la franja azul del Metropolitano (#1d134d)", colores.franja, [29, 19, 77]);
      await p.locator("#camaras li").nth(1).locator("button.sumar").click();
      await p.waitForFunction(() => /Listo/.test(document.getElementById("estado").textContent));
      const sacado = (pedidos.filter((x) => x.rpc).pop() || {}).rpc || {};
      igual("«Sacar del aire» en la segunda deja solo la primera (sin lista: una sola)", [sacado.p_camara, sacado.p_camaras], [CAM, undefined]);
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }

    /* ----- Partidas, rondas y clasificación para el público ----- */
    const TOUR = "TourAbc1", RONDA = "RondaAb2";
    const PGN = [1, 2, 3].map((m) => '[Event "Metropolitano A"]\n[White "Blancas ' + m + (m === 2 ? ' <b>x</b>' : "") + '"]\n[Black "Negras ' + m + '"]' + (m === 1 ? '\n[WhiteFed "PAN"]\n[WhiteElo "2105"]' : "") + '\n[Result "*"]\n[Board "' + m + '"]\n[GameURL "https://lichess.org/broadcast/metro-a/ronda-2/' + RONDA + '/Juego00' + m + '"]\n\n1. e4 { [%clk 1:29:50] } 1... e5 { [%clk 1:29:40] } 2. Nf3 { [%clk 1:29:00] } *').join("\n\n\n");
    // Lo que contesta Lichess (se cambia para probar que solo se vuelve a jugar la partida que cambió).
    let PGN_AHORA = PGN;
    const LICHESS = async (p) => {
      const pedidos = [];
      await p.route("https://lichess.org/**", (r) => {
        const u = new URL(r.request().url());
        pedidos.push(u.pathname);
        if (u.pathname === "/api/broadcast/" + TOUR) return json(r, { tour: { id: TOUR }, defaultRoundId: RONDA, rounds: [{ id: RONDA, name: "Ronda 2", url: "https://lichess.org/broadcast/metro-a/ronda-2/" + RONDA, ongoing: true }] });
        if (u.pathname === "/api/broadcast/-/-/" + RONDA) return json(r, { tour: { id: TOUR }, round: { id: RONDA } });
        if (u.pathname === "/api/broadcast/round/" + RONDA + ".pgn") return r.fulfill({ contentType: "application/x-chess-pgn", body: PGN_AHORA });
        if (u.pathname.startsWith("/embed/")) return r.fulfill({ contentType: "text/html", body: "<!doctype html><title>partida</title>" });
        return r.fulfill({ status: 404, body: "" });
      });
      return pedidos;
    };
    const PUBLICADO = { A: { chess: 1559854, lichess: TOUR, mesas: [1, 3], rondas: [1], clasificacion: true } };

    console.log("\n=== Partidas, rondas y clasificación: la sala de control ===");
    {
      const { p, pedidos, errores } = await salaDeControl("organiza", { camara: null, retraso_s: 900, grabador: null }, UNA);
      await p.route("**/rest/v1/rpc/metropolitano_transmision_publico", (r) => json(r, PUBLICADO));
      await p.route("**/rest/v1/rpc/metropolitano_transmision_publico_poner", (r) => { pedidos.push({ publicar: JSON.parse(r.request().postData()) }); return json(r, { ok: true }); });
      const lichess = await LICHESS(p);
      await p.reload();
      await p.locator("#publico fieldset[data-torneo='A']").waitFor({ state: "visible", timeout: 10000 });
      igual("hay una caja por torneo (A, B, U14 y Blitz)", await p.locator("#publico fieldset").evaluateAll((f) => f.map((x) => x.dataset.torneo)), ["A", "B", "U14", "BLITZ"]);
      const A = p.locator("#publico fieldset[data-torneo='A']");
      await p.waitForFunction(() => document.getElementById("pub-mesas-A").value === "1, 3");
      cierto("llena lo publicado: Lichess, «solo estas mesas» 1 y 3, la ronda 1 y la clasificación", /TourAbc1$/.test(await p.inputValue("#pub-lichess-A")) && await A.locator("input[value='estas']").isChecked() && await A.locator("input.ronda[value='1']").isChecked() && !(await A.locator("input.ronda[value='2']").isChecked()) && await A.locator("input.clasif").isChecked());
      igual("los clásicos ofrecen 9 rondas", await A.locator("input.ronda").count(), 9);
      await A.locator("button.revisar").click();
      await A.locator("ul li").first().waitFor({ timeout: 10000 });
      const filas = await A.locator("ul li").allTextContents();
      cierto("«Revisar» trae las partidas de la ronda en curso, por mesa, como texto", filas.length === 3 && /^Mesa 2 · Blancas 2 <b>x<\/b> – Negras 2$/.test(filas[1]) && (await A.locator("ul li b").count()) === 0, filas);
      cierto("y marca las que ya estaban elegidas", await A.locator("ul li input").evaluateAll((xs) => xs.map((x) => x.checked).join()) === "true,false,true");
      await A.locator("ul li").nth(1).locator("input").check();
      igual("marcar una mesa la suma a la lista", await p.inputValue("#pub-mesas-A"), "1, 2, 3");
      await A.locator("input.ronda[value='2']").check();
      await p.click("#publico-guardar");
      await p.waitForFunction(() => /Listo/.test(document.getElementById("publico-estado").textContent));
      const pub = (pedidos.find((x) => x.publicar) || {}).publicar || {};
      igual("«Publicar» manda los cuatro torneos, cada uno con su número de chess-results", Object.keys(pub.p || {}).map((t) => t + ":" + pub.p[t].chess), ["A:1559854", "B:1559860", "U14:1559863", "BLITZ:1559867"]);
      igual("y lo de A tal cual quedó", pub.p && pub.p.A, { chess: 1559854, lichess: TOUR, mesas: [1, 2, 3], rondas: [1, 2], clasificacion: true });
      igual("lo que no se tocó va vacío (la base lo deja exactamente así)", pub.p && pub.p.B, { chess: 1559860, mesas: [], rondas: [], clasificacion: false });
      cierto("las partidas se piden a la transmisión pública de Lichess", lichess.includes("/api/broadcast/" + TOUR) && lichess.includes("/api/broadcast/round/" + RONDA + ".pgn"));
      const antes = pedidos.length;
      await p.locator("#publico fieldset[data-torneo='B'] input[value='estas']").check();
      await p.fill("#pub-mesas-B", "1, dos");
      await p.click("#publico-guardar");
      await p.waitForTimeout(800);
      cierto("unas mesas mal escritas no se mandan, y se dice por qué", !pedidos.slice(antes).some((x) => x.publicar) && /escribe las mesas/.test(await p.textContent("body")));
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }
    {
      const { p, errores } = await salaDeControl("mira", { camara: null, retraso_s: 900, grabador: null }, UNA);
      await p.waitForTimeout(800);
      cierto("al equipo no se le muestra lo de publicar", !(await p.locator("#publico").isVisible()));
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }

    console.log("\n=== Escenas: la sala de control como un OBS ===");
    {
      // Una escena guardada: la cámara 3 a la izquierda, el tablero de la mesa 1
      // de A a la derecha y el marco encima.
      const GUARDADA = { id: "escena0001", nombre: "Cámara y tablero", fuentes: [
        { id: "c1", tipo: "camara", x: 0, y: 56, w: 800, h: 560, oculto: false, numero: 3, ajuste: "contener", rotulo: false },
        { id: "t1", tipo: "tablero", x: 820, y: 64, w: 440, h: 544, oculto: false, torneo: "A", mesa: 1, nombres: true, girar: false },
        { id: "m1", tipo: "marco", x: 0, y: 0, w: 1280, h: 720, oculto: false },
      ] };
      const T = { camara: null, camaras: null, retraso_s: 900, grabador: null, escena: null, escenas: [GUARDADA], imagenes: {}, escenas_en: "2026-12-10T20:00:00+00:00" };
      const { p, pedidos, subidos, errores } = await salaDeControl("organiza", T, UNA);
      const orden = [];
      await p.route("**/rest/v1/rpc/metropolitano_transmision_publico", (r) => json(r, PUBLICADO));
      await p.route("**/rest/v1/rpc/metropolitano_transmision_escenas_guardar", (r) => { const q = JSON.parse(r.request().postData()); pedidos.push({ guardar: q }); T.escenas = q.p_escenas; T.escenas_en = "2026-12-10T21:00:00+00:00"; return json(r, { ok: true }); });
      await p.route("**/rest/v1/rpc/metropolitano_transmision_escena_poner", (r) => { const q = JSON.parse(r.request().postData()); pedidos.push({ escena: q }); orden.push("escena"); T.escena = q.p_escena; return json(r, { ok: true }); });
      await p.route("**/rest/v1/rpc/metropolitano_transmision_poner", (r) => { const q = JSON.parse(r.request().postData()); pedidos.push({ rpc: q }); orden.push("poner"); T.camara = q.p_camara; T.camaras = q.p_camaras || null; T.grabador = q.p_grabador || null; return json(r, { ok: true }); });
      const crs = [];
      await p.route("**/functions/v1/metropolitano-chess-results", (r) => {
        const q = JSON.parse(r.request().postData()); crs.push(q);
        return json(r, { ok: true, torneos: { A: { clasificacion: { ronda: 2, jugadores: [{ puesto: 1, no: 4, titulo: "FM", nombre: "Pérez <b>Ana</b>", fed: "CRC", elo: 2210, puntos: "2" }, { puesto: 2, no: 7, titulo: "", nombre: "1, Negras", fed: "GUA", elo: 1900, puntos: "1" }] }, rondas: [{ ronda: 2, mesas: [{ mesa: 1, blancas: { no: 1, titulo: "", nombre: "Uno" }, negras: { no: 2, titulo: "", nombre: "Dos" }, resultado: "" }] }] } } });
      });
      const lichess = await LICHESS(p);
      await p.reload();
      await p.locator("#escenas").waitFor({ state: "visible", timeout: 10000 });
      await p.waitForFunction(() => document.querySelectorAll("#escenas-lista li").length === 1);
      cierto("la escena guardada aparece en la lista, elegida", /Cámara y tablero/.test(await p.textContent("#escenas-lista")) && await p.locator("#escenas-lista button").getAttribute("aria-pressed") === "true");
      igual("sus fuentes, con la de encima arriba (como en OBS)", await p.locator("#escenas-fuentes li button[aria-pressed]").allTextContents(), ["Marco del torneo", "Tablero A · mesa 1", "Cámara 3"]);
      // El tablero, dibujado con la partida de Lichess (1. e4): a8 clara y a5 oscura y vacía.
      await p.waitForFunction(() => {
        const x = document.getElementById("escenas-previa").getContext("2d");
        const px = Array.from(x.getImageData(866, 295, 1, 1).data.slice(0, 3));
        return px.join() === "181,136,99";
      }, null, { timeout: 15000 }).catch(() => {});
      const casillas = await p.evaluate(() => {
        const x = document.getElementById("escenas-previa").getContext("2d");
        const px = (a, b) => Array.from(x.getImageData(a, b, 1, 1).data.slice(0, 3));
        return { a8: px(842, 114), a5: px(866, 295), g1: px(1160, 485), franja: px(640, 717) };
      });
      igual("la vista previa dibuja el tablero de la partida de Lichess, con sus casillas", [casillas.a8, casillas.a5], [[240, 217, 181], [181, 136, 99]]);
      igual("y el marco del torneo", casillas.franja, [29, 19, 77]);
      // Los relojes, de los [%clk] de Lichess: le toca a negras (tras 2. Nf3).
      const reloj = await p.evaluate(() => window.MetroEscenasDatos.partida("A", 1));
      cierto("los relojes salen del PGN: a blancas le quedaban 1:29:00, y a negras 1:29:40 (corriendo)", reloj.relojes.blancas === 5340 && reloj.relojes.negras <= 5380 && reloj.relojes.negras > 5300 && reloj.turno === "negras", reloj);
      const chip = await p.evaluate(() => Array.from(document.getElementById("escenas-previa").getContext("2d").getImageData(1255, 94, 1, 1).data.slice(0, 3)));
      igual("el reloj del que piensa (negras, arriba) va resaltado en amarillo", chip, [240, 180, 41]);
      const otro = await p.evaluate(() => Array.from(document.getElementById("escenas-previa").getContext("2d").getImageData(1255, 549, 1, 1).data.slice(0, 3)));
      cierto("y el de blancas, no", otro.join() !== "240,180,41", otro);
      igual("la última jugada, en notación española y con su número", reloj.ultima, { desde: "g1", hasta: "f3", numero: 2, texto: "2. Cf3" });
      cierto("y sus casillas marcadas en el tablero (g1 ya no es la casilla oscura de siempre)", casillas.g1.join() !== "181,136,99" && casillas.g1.join() !== "240,217,181", casillas.g1);
      // La evaluación del motor: con 15 min de retraso del video, sí (Stockfish
      // de verdad, el de js/vendor/stockfish).
      await p.waitForFunction(() => { const q = window.MetroEscenasDatos.partida("A", 1); return q && q.evaluacion; }, null, { timeout: 60000 }).catch(() => {});
      const ev = await p.evaluate(() => window.MetroEscenasDatos.partida("A", 1));
      cierto("con 15 min de retraso, Stockfish evalúa la posición del tablero", ev.conEval === true && ev.evaluacion && (typeof ev.evaluacion.cp === "number" || typeof ev.evaluacion.mate === "number"), ev.evaluacion);
      await p.waitForTimeout(300);
      const barra = await p.evaluate(() => { const x = document.getElementById("escenas-previa").getContext("2d"); const px = (a, b) => Array.from(x.getImageData(a, b, 1, 1).data.slice(0, 3)).join(); return { arriba: px(827, 116), abajo: px(827, 527) }; });
      igual("y la barra va al costado: negro arriba, blanco abajo (las blancas abajo)", barra, { arriba: "49,46,43", abajo: "255,255,255" });
      await p.evaluate(() => window.MetroEscenasDatos.evaluar(false));
      await p.waitForTimeout(300);
      const sinEval = await p.evaluate(() => ({ q: window.MetroEscenasDatos.partida("A", 1), px: Array.from(document.getElementById("escenas-previa").getContext("2d").getImageData(827, 527, 1, 1).data.slice(0, 3)).join() }));
      cierto("con menos retraso, ni evaluación ni barra", sinEval.q.conEval === false && sinEval.q.evaluacion === null && sinEval.px !== "255,255,255", sinEval);
      await p.evaluate(() => window.MetroEscenasDatos.evaluar(true));
      // La plantilla de los dos jugadores: cámara, tablero, cámara y el marco.
      const dos = await p.evaluate(() => window.MetroEscenasMotor.plantillas([3, 5]).find((e) => e.nombre === "Dos jugadores y su tablero"));
      igual("la plantilla «Dos jugadores y su tablero»: una cámara a cada lado y la partida en medio", dos && dos.fuentes.map((f) => f.tipo + (f.numero ? f.numero : "") + "@" + f.x), ["camara3@0", "tablero@408", "camara5@880", "texto@0", "texto@880", "marco@0"]);
      igual("y debajo de cada cámara, el nombre de su jugador (de Lichess, no escrito a mano)", dos.fuentes.filter((f) => f.tipo === "texto").map((f) => f.texto), ["{blancas A 1}", "{negras A 1}"]);
      const nombres = await p.evaluate(() => { const M = window.MetroEscenasMotor, D = window.MetroEscenasDatos; return [M.conJugadores("{blancas A 1} contra {negras A 1}", { partida: D.partida }), M.conJugadores("{negras A 7}", { partida: D.partida })]; });
      igual("«{blancas A 1}» se cambia por el nombre de la partida; una mesa sin partida da una raya", nombres, ["Blancas 1 contra Negras 1", "—"]);
      cierto("y sale en la lista de plantillas", (await p.locator("#escenas-plantilla option").allTextContents()).includes("Dos jugadores y su tablero"));
      // La cuenta regresiva: del horario de las bases (hora de Costa Rica).
      const cuenta = await p.evaluate(() => {
        const M = window.MetroEscenasMotor, D = window.MetroEscenasDatos;
        const en = (iso) => ({ siguiente: (t) => D.siguiente(t, Date.parse(iso)) });
        return {
          a: D.siguiente("A", Date.parse("2026-12-27T08:59:00-06:00")),
          todos: M.conJugadores("{cuenta}", en("2026-12-26T09:47:26-06:00")),
          hora: M.conJugadores("Faltan: {cuenta A}", en("2026-12-27T07:57:55-06:00")),
          dias: M.conJugadores("{cuenta A}", en("2026-12-25T07:58:59-06:00")),
          blitz: M.conJugadores("{cuenta blitz}", en("2026-12-30T15:59:30-06:00")),
          fin: M.conJugadores("{cuenta A}", en("2026-12-30T09:00:01-06:00")),
        };
      });
      igual("la siguiente ronda de A, del horario: la 3, el 27/12 a las 9:00 (falta 1 min)", cuenta.a, { torneo: "A", torneoNombre: "Metropolitano A", nombre: "Ronda 3", numero: 3, faltan: 60 });
      igual("«{cuenta}» es la más próxima de todos los torneos, con su nombre", cuenta.todos, "Metropolitano B · Ronda 1 en 12:34");
      igual("con horas", cuenta.hora, "Faltan: Ronda 3 en 1:02:05");
      igual("con días", cuenta.dias, "Ronda 1 en 1 día y 1:01:01");
      igual("el Blitz se llama «Blitz» (y el torneo, en minúscula, vale)", cuenta.blitz, "Blitz en 0:30");
      igual("después de la última ronda, lo dice", cuenta.fin, "Sin más rondas");
      cierto("y la plantilla «Cuenta regresiva» está en la lista", (await p.locator("#escenas-plantilla option").allTextContents()).includes("Cuenta regresiva"));
      // Las banderas: blancas del PGN ([WhiteFed]), negras de la clasificación por su nombre.
      await p.waitForFunction(() => { const q = window.MetroEscenasDatos.partida("A", 1); return q && q.banderas.negras; }, null, { timeout: 70000 }).catch(() => {});
      igual("la bandera de cada jugador: del PGN si viene, si no de chess-results por su nombre («1, Negras» es «Negras 1»)", (await p.evaluate(() => window.MetroEscenasDatos.partida("A", 1))).banderas, { blancas: "pa", negras: "gt" });
      igual("el Elo de cada uno: del PGN si viene, si no de chess-results por su nombre", (await p.evaluate(() => window.MetroEscenasDatos.partida("A", 1))).elos, { blancas: 2105, negras: 1900 });
      igual("y sin Elo en ninguno de los dos, no se escribe", (await p.evaluate(() => window.MetroEscenasDatos.partida("A", 3))).elos, { blancas: null, negras: null });
      // Fluidez: cada 10 s llega la ronda entera, pero solo se vuelve a jugar
      // con chess.js la partida que cambió (jugarlas todas frenaba el lienzo).
      await p.evaluate(() => { const C0 = window.Chess; window.__jugadas = 0; window.Chess = function (...a) { window.__jugadas++; return new C0(...a); }; });
      const pgnAntes = lichess.filter((x) => x.endsWith(".pgn")).length;
      { const t1 = Date.now(); while (lichess.filter((x) => x.endsWith(".pgn")).length <= pgnAntes && Date.now() - t1 < 15000) await p.waitForTimeout(200); }
      await p.waitForTimeout(500);
      igual("la misma ronda otra vez: no se vuelve a jugar ninguna partida", await p.evaluate(() => window.__jugadas), 0);
      PGN_AHORA = PGN.replace("2. Nf3 { [%clk 1:29:00] } *", "2. Nf3 { [%clk 1:29:00] } 2... Nc6 { [%clk 1:28:55] } *");
      await p.waitForFunction(() => { const q = window.MetroEscenasDatos.partida("A", 1); return q && q.ultima && /Cc6/.test(q.ultima.texto); }, null, { timeout: 15000 }).catch(() => {});
      const cambio = await p.evaluate(() => ({ jugadas: window.__jugadas, ultima: window.MetroEscenasDatos.partida("A", 1).ultima.texto, otra: window.MetroEscenasDatos.partida("A", 2).ultima.texto }));
      igual("con una jugada nueva en la mesa 1, solo esa se vuelve a jugar (las otras, como estaban)", cambio, { jugadas: 1, ultima: "2… Cc6", otra: "2. Cf3" });
      PGN_AHORA = PGN;
      await p.waitForTimeout(500);
      const azul = await p.evaluate(() => { const d = document.getElementById("escenas-previa").getContext("2d").getImageData(845, 82, 80, 24).data; for (let i = 0; i < d.length; i += 4) if (d[i] < 120 && d[i + 2] > 150) return true; return false; });
      cierto("y se dibuja en la franja, junto al nombre (el celeste de Guatemala)", azul);
      cierto("sin nada al aire, el programa lo dice", /Nada al aire/.test(await p.textContent("#escenas-programa-texto")));

      // Una escena nueva desde la plantilla «Pausa».
      await p.selectOption("#escenas-plantilla", { label: "Pausa" });
      await p.click("#escenas-nueva");
      await p.waitForFunction(() => document.querySelectorAll("#escenas-lista li").length === 2);
      cierto("crear una escena la elige y avisa que hay cambios sin guardar", /Pausa/.test(await p.locator("#escenas-lista button[aria-pressed='true']").textContent()) && await p.locator("#escenas-sucio").isVisible() && !(await p.locator("#escenas-guardar").isDisabled()));
      const caja = p.locator("#escenas-cajas [data-fuente]").first();
      await caja.click();
      const xAntes = Number(await p.inputValue("#escenas-propiedades input >> nth=0"));
      const b = await caja.boundingBox();
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 + 30, { steps: 5 });
      await p.mouse.up();
      const xDespues = Number(await p.inputValue("#escenas-propiedades input >> nth=0"));
      cierto("arrastrar la caja la mueve (y la posición queda escrita, en pasos de 8 px)", xDespues > xAntes && xDespues % 8 === 0, { xAntes, xDespues });
      await p.locator("#escenas-cajas [data-fuente]").first().focus();
      await p.keyboard.press("ArrowRight");
      igual("con el teclado: la flecha la corre 8 px", Number(await p.inputValue("#escenas-propiedades input >> nth=0")), xDespues + 8);
      const anchoAntes = Number(await p.inputValue("#escenas-propiedades input >> nth=2"));
      await p.locator("#escenas-cajas [data-fuente]").first().focus();
      await p.keyboard.press("Shift+ArrowRight");
      igual("y con Mayúscula la estira", Number(await p.inputValue("#escenas-propiedades input >> nth=2")), anchoAntes + 8);

      await p.click("#escenas-guardar");
      await p.waitForFunction(() => /Escenas guardadas/.test(document.getElementById("escenas-estado").textContent));
      const g = (pedidos.find((x) => x.guardar) || {}).guardar || {};
      igual("«Guardar» manda las dos escenas y ninguna imagen", [(g.p_escenas || []).map((e) => e.nombre), g.p_imagenes], [["Cámara y tablero", "Pausa"], {}]);

      // Pasar al aire sin nada al aire: primero la escena, después la transmisión.
      await p.selectOption("#escenas-transicion", "fundido");
      await p.click("#escenas-aire");
      await p.waitForFunction(() => /está al aire|empezó/.test(document.getElementById("escenas-estado").textContent + document.getElementById("estado").textContent), null, { timeout: 10000 });
      const ep = (pedidos.find((x) => x.escena) || {}).escena || {};
      cierto("«Pasar al aire» manda la escena con su transición", ep.p_escena && ep.p_escena.nombre === "Pausa" && ep.p_escena.transicion === "fundido", ep);
      const pu = (pedidos.find((x) => x.rpc) || {}).rpc || {};
      cierto("sin transmisión, la empieza con una cámara conectada y esta grabadora, DESPUÉS de poner la escena", orden.join() === "escena,poner" && pu.p_camara === CAM && pu.p_grabador === MIO, { orden, pu });
      await p.waitForFunction(() => /Al aire: «Pausa»/.test(document.getElementById("escenas-programa-texto").textContent), null, { timeout: 10000 });
      cierto("el programa dice qué escena está al aire, y la lista la marca", /entró con fundido/.test(await p.textContent("#escenas-programa-texto")) && /al aire/.test(await p.locator("#escenas-lista li").nth(1).textContent()));
      cierto("«Lo que ve el público» nombra la escena", /la escena «Pausa»/.test(await p.textContent("#aire-texto")), await p.textContent("#aire-texto"));
      const t0 = Date.now();
      while (subidos.length < 1 && Date.now() - t0 < 20000) await p.waitForTimeout(300);
      cierto("la grabadora graba la escena (aunque no lleve cámaras)", subidos.length >= 1);
      await p.waitForTimeout(900);
      const lienzo = await p.evaluate(() => {
        const x = document.querySelector("#mosaico canvas").getContext("2d");
        const px = (a, b) => Array.from(x.getImageData(a, b, 1, 1).data.slice(0, 3));
        return { fondo: px(60, 300), franja: px(640, 717) };
      });
      igual("y lo que graba es la escena: el fondo del torneo y el marco", [lienzo.fondo, lienzo.franja], [[16, 10, 46], [29, 19, 77]]);
      // Fluidez: el «Programa» del editor copia el lienzo que se graba, no
      // vuelve a dibujar la escena.
      const copias = await p.evaluate(async () => {
        const ctx = document.getElementById("escenas-programa").getContext("2d");
        const aire = document.querySelector("#mosaico canvas");
        const orig = ctx.drawImage;
        let n = 0;
        ctx.drawImage = function (img, ...r) { if (img === aire) n++; return orig.call(this, img, ...r); };
        await new Promise((ok) => setTimeout(ok, 600));
        ctx.drawImage = orig;
        return n;
      });
      cierto("el «Programa» del editor copia el lienzo que se graba (no dibuja la escena dos veces)", copias >= 3, copias);

      // Con la transmisión ya en marcha, cambiar de escena NO crea un tramo nuevo.
      const ponerAntes = pedidos.filter((x) => x.rpc).length;
      await p.locator("#escenas-lista button").first().click();
      await p.selectOption("#escenas-transicion", "corte");
      await p.click("#escenas-aire");
      await p.waitForFunction(() => /Al aire: «Cámara y tablero»/.test(document.getElementById("escenas-programa-texto").textContent), null, { timeout: 10000 });
      cierto("con la transmisión en marcha, cambiar de escena no la vuelve a poner (no hay salto)", pedidos.filter((x) => x.rpc).length === ponerAntes);
      cierto("la tarjeta de la cámara de la escena dice AL AIRE", (await p.locator("#camaras li span", { hasText: "AL AIRE" }).filter({ visible: true }).count()) === 1);
      await p.click("#escenas-auto");
      await p.waitForFunction(() => /mosaico automático/.test(document.getElementById("escenas-programa-texto").textContent), null, { timeout: 10000 });
      igual("«Volver al mosaico automático» quita la escena", (pedidos.filter((x) => x.escena).pop() || {}).escena, { p_escena: null });

      // Una tabla de chess-results: la pide con el número de chess-results del torneo.
      await p.selectOption("#escenas-tipo", "tabla");
      await p.click("#escenas-agregar");
      await p.waitForFunction(() => /Clasificación de A/.test(document.getElementById("escenas-fuentes").textContent));
      const t1 = Date.now();
      while (!crs.length && Date.now() - t1 < 5000) await p.waitForTimeout(200);
      igual("una tabla en la escena pide a chess-results lo del torneo, por la Edge Function", crs[0], { accion: "escenas", torneos: { A: 1559854 } });
      cierto("sin errores en la página", !errores.length, errores);
      if (process.env.FOTO_ESCENAS) { await p.waitForTimeout(1200); await p.locator("#escenas").screenshot({ path: process.env.FOTO_ESCENAS }).catch(() => {}); }
      await p.close();
    }

    console.log("\n=== Partidas, rondas y clasificación: la página pública ===");
    {
      const p = await ctx.newPage();
      const errores = []; p.on("pageerror", (e) => errores.push(e.message));
      let publicado = PUBLICADO;
      const pedidosCr = [];
      await p.route("**/en-vivo/metropolitano.json", (r) => json(r, { al_aire: false, retraso_s: 900, tramo: null, listo: false, tipo: null, pedazos: [] }));
      await p.route("**/rest/v1/rpc/metropolitano_transmision_publico", (r) => json(r, publicado));
      await p.route("**/functions/v1/metropolitano-chess-results", (r) => {
        pedidosCr.push(JSON.parse(r.request().postData()));
        return json(r, { ok: true, leido: new Date().toISOString(), torneos: { A: {
          rondas: [{ ronda: 1, mesas: [{ mesa: 1, blancas: { no: 1, titulo: "GM", nombre: "Uno <i>Alfa</i>" }, negras: { no: 9, titulo: "", nombre: "Nueve, Beta" }, resultado: "1 - 0" }, { mesa: 2, blancas: { no: 10, titulo: "", nombre: "Diez" }, negras: null, resultado: "bye" }] }],
          clasificacion: { ronda: 1, jugadores: [{ puesto: 1, no: 1, titulo: "GM", nombre: "Uno <i>Alfa</i>", fed: "CRC", elo: 2500, puntos: "1" }, { puesto: 2, no: 10, titulo: "", nombre: "Diez", fed: "CRC", elo: 0, puntos: "1" }] },
        } } });
      });
      await LICHESS(p);
      await p.goto(BASE + "/metropolitano-en-vivo.html");
      await p.locator("#publico").waitFor({ state: "visible", timeout: 10000 });
      await p.waitForFunction(() => document.querySelectorAll("#publico-panel iframe").length === 2, null, { timeout: 10000 }).catch(() => {});
      igual("incrusta solo las mesas elegidas (1 y 3), de la transmisión pública de Lichess", await p.locator("#publico-panel iframe").evaluateAll((f) => f.map((x) => x.getAttribute("src"))), ["https://lichess.org/embed/broadcast/metro-a/ronda-2/" + RONDA + "/Juego001", "https://lichess.org/embed/broadcast/metro-a/ronda-2/" + RONDA + "/Juego003"]);
      cierto("cada partida dice su mesa y sus jugadores", /Mesa 1 · Blancas 1 – Negras 1/.test(await p.textContent("#publico-panel")));
      cierto("la función de chess-results se llama sin decirle qué leer", pedidosCr.length >= 1 && pedidosCr.every((x) => JSON.stringify(x) === '{"accion":"publico"}'), pedidosCr);
      const textoPanel = await p.textContent("#publico-panel");
      cierto("pinta la ronda publicada: mesa, jugadores con título, resultado y el bye", /Rondas/.test(textoPanel) && /GM Uno <i>Alfa<\/i>/.test(textoPanel) && /1 - 0/.test(textoPanel) && /\(bye\)/.test(textoPanel), textoPanel.slice(0, 400));
      cierto("y la clasificación, después de la ronda 1", /Clasificación/.test(textoPanel) && /Después de la ronda 1\./.test(textoPanel) && /2500/.test(textoPanel));
      cierto("lo que viene de afuera no se vuelve HTML", (await p.locator("#publico-panel i").count()) === 0);
      cierto("con un solo torneo publicado no hay botones de torneo", !(await p.locator("#publico-torneos").isVisible()));
      // La pantalla completa: el video y, al lado, las partidas (sin recargarlas).
      const srcs = () => p.locator("#escenario-partidas iframe").evaluateAll((f) => f.map((x) => x.getAttribute("src")));
      cierto("el video no ofrece su propia pantalla completa (sería sin los tableros)", /nofullscreen/.test(await p.getAttribute("#video", "controlslist") || ""));
      cierto("fuera de la pantalla completa, el lugar de al lado del video no se ve", !(await p.locator("#escenario-partidas").isVisible()) && !(await p.locator("#salir-pantalla").isVisible()));
      await p.click("#pantalla-completa");
      await p.waitForFunction(() => document.fullscreenElement && document.fullscreenElement.id === "escenario", null, { timeout: 5000 }).catch(() => {});
      cierto("«Pantalla completa con los tableros» pone en pantalla completa el cuadro entero, no el video", await p.evaluate(() => !!document.fullscreenElement && document.fullscreenElement.id === "escenario"));
      igual("y las partidas pasan al lado del video", await srcs(), ["https://lichess.org/embed/broadcast/metro-a/ronda-2/" + RONDA + "/Juego001", "https://lichess.org/embed/broadcast/metro-a/ronda-2/" + RONDA + "/Juego003"]);
      const lado = await p.evaluate(() => { const v = document.querySelector(".metro-escenario-video").getBoundingClientRect(); const t = document.getElementById("escenario-partidas").getBoundingClientRect(); return { video: v.right <= t.left + 1, tableros: t.width > 200 && t.height > 200, visto: document.getElementById("escenario-partidas").checkVisibility() }; });
      cierto("se ven uno junto al otro: el video a la izquierda, los tableros a la derecha", lado.video && lado.tableros && lado.visto, lado);
      cierto("con el botón para salir a la vista", await p.locator("#salir-pantalla").isVisible());
      await p.click("#salir-pantalla");
      await p.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 }).catch(() => {});
      cierto("al salir, las partidas vuelven a su sección, primero", await p.evaluate(() => !document.fullscreenElement && document.querySelector("#publico-panel > [data-partidas]") === document.getElementById("publico-panel").firstElementChild && document.querySelectorAll("#publico-panel iframe").length === 2));
      // La ronda entera.
      publicado = { A: { chess: 1559854, lichess: TOUR, mesas: "todas", rondas: [], clasificacion: false } };
      await p.reload();
      await p.waitForFunction(() => document.querySelectorAll("#publico-panel iframe").length === 1, null, { timeout: 10000 }).catch(() => {});
      igual("«todas las mesas» incrusta la ronda entera", await p.locator("#publico-panel iframe").evaluateAll((f) => f.map((x) => x.getAttribute("src"))), ["https://lichess.org/embed/broadcast/metro-a/ronda-2/" + RONDA]);
      // Nada publicado.
      publicado = { A: { chess: 1559854, mesas: [], rondas: [], clasificacion: false } };
      await p.reload();
      await p.waitForTimeout(1500);
      cierto("sin nada publicado, la sección no se muestra", !(await p.locator("#publico").isVisible()));
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }

    console.log("\n=== La sala de control (el equipo) ===");
    {
      const { p, errores } = await salaDeControl("mira", { camara: null, retraso_s: 900, grabador: null }, UNA);
      await p.waitForSelector("#camaras li");
      cierto("quien es del equipo mira las cámaras", (await p.locator("#camaras li").count()) === 1);
      cierto("sin el retraso ni los botones de poner al aire", !(await p.locator("#mandos").isVisible()) && (await p.locator("button.poner").count()) === 0);
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }

    /* ----- El celular cámara ----- */
    console.log("\n=== El celular cámara ===");
    {
      const c = await nav.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: "block" });
      await c.grantPermissions(["camera"], { origin: BASE });
      const p = await c.newPage();
      const errores = []; p.on("pageerror", (e) => errores.push(e.message));
      const pedidos = [];
      await p.addInitScript(RTC_DOBLE);
      // Como con el ahorro de batería: Chrome no deja mantener la pantalla encendida.
      await p.addInitScript(() => {
        Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: () => Promise.reject(new DOMException("no", "NotAllowedError")) } });
        navigator.getBattery = () => Promise.resolve({ level: 0.42, charging: false });
      });
      await p.route("**/rest/v1/**", (r) => json(r, []));
      await p.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => json(r, { numero: 3, nombre: "Mesa 1", funcion: "camara", activo: true, bloqueado: false, sesion: true }));
      await p.route("**/rest/v1/rpc/metropolitano_camaras_quien", (r) => json(r, { rol: "camara", yo: "u3", id: CAM, numero: 3, nombre: "Mesa 1" }));
      await p.route("**/functions/v1/metropolitano-camaras", (r) => { const q = JSON.parse(r.request().postData()); pedidos.push(q); return json(r, { sesion: "sesioncamara03", sdp: "v=0\r\nrespuesta" }); });
      await p.goto(BASE + "/metropolitano-camara.html");
      await p.waitForFunction(() => /Mandando video/.test(document.getElementById("senal").textContent), null, { timeout: 10000 });
      const pub = pedidos[0] || {};
      cierto("con el permiso dado arranca solo y publica con su oferta y su mid", pub.accion === "publicar" && /^v=0/.test(pub.sdp) && pub.mid === "0", pub);
      igual("publica solo video, de ida", await p.evaluate(() => window.__rtc[0].transceivers.map((t) => [t.track.kind, t.direction])), [["video", "sendonly"]]);
      cierto("y aplica la respuesta de Cloudflare", await p.evaluate(() => window.__rtc[0].remota && window.__rtc[0].remota.type === "answer"));
      igual("dice qué cámara es", await p.textContent("#numero"), "Cámara 3");
      await p.waitForFunction(() => document.getElementById("vista").videoWidth > 0, null, { timeout: 10000 });
      cierto("con el video acostado no avisa de «vertical»", !(await p.locator("#vertical").isVisible()) && await p.evaluate(() => { const v = document.getElementById("vista"); return v.videoWidth > v.videoHeight; }));
      cierto("fuera de pantalla completa ofrece «Fijar de lado»", await p.locator("#acostar").isVisible());
      // Un video parado (como sale con el celular vertical): avisa, con palabras.
      await p.evaluate(() => {
        const c = document.createElement("canvas"); c.width = 180; c.height = 320;
        const x = c.getContext("2d"); setInterval(() => { x.fillStyle = "#3a7"; x.fillRect(0, 0, 180, 320); }, 40);
        document.getElementById("vista").srcObject = c.captureStream(25);
      });
      await p.waitForFunction(() => document.getElementById("vista").videoHeight > document.getElementById("vista").videoWidth, null, { timeout: 10000 });
      await p.locator("#vertical").waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
      cierto("con el video parado avisa que sale vertical y cómo arreglarlo", await p.locator("#vertical").isVisible() && /vertical[\s\S]*Fijar de lado/.test(await p.textContent("#vertical")));
      await p.waitForFunction(() => /Batería/.test(document.getElementById("bateria").textContent), null, { timeout: 10000 }).catch(() => {});
      cierto("dice la batería con palabras", /🔋 Batería 42 %, sin cargar/.test(await p.textContent("#bateria")), await p.textContent("#bateria"));
      cierto("si la pantalla se puede apagar, lo avisa y ofrece «Evitar que se bloquee»", /se puede apagar sola[\s\S]*congela/.test(await p.textContent("#bloqueo")) && await p.locator("#evitar-bloqueo").isVisible());
      await p.click("#evitar-bloqueo");
      await p.waitForFunction(() => /no dejó mantener la pantalla/.test(document.getElementById("estado").textContent), null, { timeout: 5000 }).catch(() => {});
      cierto("si Chrome no lo deja, lo dice y muestra los pasos (el ahorro de batería)", /NotAllowedError/.test(await p.textContent("#estado")) && await p.locator("#bloqueo-pasos").isVisible() && /ahorro de batería/.test(await p.textContent("#bloqueo-pasos")));
      cierto("la guarda de su tarea lo deja en su página", new URL(p.url()).pathname.endsWith("/metropolitano-camara.html"), p.url());
      cierto("sin errores en la página", !errores.length, errores);
      await c.close();
    }
  } finally {
    await nav.close();
  }

  console.log(fallas ? `\n✗ ${fallas} falla(s)` : "\n✓ Todo bien");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
