#!/usr/bin/env node
/* Verifica las cámaras del Metropolitano 2026: los celulares con la función
 * «camara» (metropolitano-camara.html), la sala de control
 * (metropolitano-camaras.html), la transmisión pública
 * (metropolitano-en-vivo.html) y el retraso, que lo pone el worker
 * (worker.js, /en-vivo/…).
 *
 * Sin navegador:
 *   - la migración: «camara» en la tabla y en metropolitano_dispositivo_cambiar,
 *     quién es quién y poner al aire preguntan la base (soy_admin, el permiso
 *     del celular con la sesión viva), lo público lo puede llamar anon y no
 *     dice nada de los celulares, nadie escribe las tablas desde afuera;
 *   - la Edge Function: la cámara publica SOLO su cámara (ni micrófono ni
 *     pantalla) y no mira nada; la sala de control entra oculta y sin
 *     publicar; lo anota con el token de quien llama y, si la base no lo
 *     acepta, detiene la grabación nueva; está en el armado y en las desplegadas;
 *   - el worker, con dobles de Supabase y de R2 (nunca los de verdad): la
 *     lista solo trae pedazos más viejos que el retraso, un pedazo más nuevo
 *     contesta 404 aunque exista (y uno viejo, 200), con retraso 0 llega el
 *     último, al cambiar de cámara se ve el tramo que estaba al aire hace
 *     «retraso» segundos, la hora de cada pedazo sale de la lista o, sin ella,
 *     de cuándo se subió; los pedidos a R2 van firmados (AWS4); sin los
 *     secretos contesta 503; la ruta está en run_worker_first.
 * Con navegador, con dobles de Supabase y de LiveKit:
 *   - la página pública dice con palabras si no hay nada al aire, si está por
 *     empezar (y con cuánto retraso) y, lista, reproduce la lista del tramo;
 *     al cambiar de cámara arma el reproductor de nuevo;
 *   - la sala de control: cada cámara conectada con su nombre (como texto),
 *     «Poner al aire» llama a la Edge Function con la cámara y el retraso;
 *     con retraso 0 pregunta antes; lo que está al aire se dice con palabras y
 *     si la cámara al aire se cayó, se avisa; el equipo (que no administra)
 *     mira sin los botones;
 *   - el celular cámara: con el permiso dado arranca solo, pide el pase y
 *     publica su cámara; la guarda de su tarea no lo saca de la página.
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

/* ---------------------------------------------------------------- sin navegador */
console.log("=== La base y la Edge Function ===");
{
  const m = leer("supabase/migraciones/20261208223924_metropolitano_camaras.sql");
  cierto("«camara» entra en la lista de la tabla", /check \(funcion in \('guarda', 'acreditacion', 'porton', 'camara'\)\)/.test(m));
  cierto("y en metropolitano_dispositivo_cambiar (reemplaza solo esa línea, una vez)", /v_nuevo constant text := 'p_funcion not in \(''guarda'', ''acreditacion'', ''porton'', ''camara''\)'/.test(m) && /if v_veces <> 1 then/.test(m));
  cierto("la cámara es un celular con esa función y la sesión viva (metropolitano_dispositivo_puede)", /metropolitano_camaras_quien\(\)[\s\S]*?interno\.metropolitano_dispositivo_puede\('camara'\)/.test(m));
  cierto("quién es quién solo con sesión", /revoke execute on function public\.metropolitano_camaras_quien\(\) from public, anon;/.test(m));
  cierto("poner al aire: solo administración, con coalesce", /metropolitano_transmision_poner\([\s\S]*?if not coalesce\(\(select public\.soy_admin\(\)\), false\) then/.test(m)
    && /revoke execute on function public\.metropolitano_transmision_poner\(uuid, int, text, text, boolean\) from public, anon;/.test(m));
  cierto("las dos tablas sin política de escritura (solo «ver», del equipo)", !/create policy \w+ on public\.metropolitano_transmision(_tramos)?\s+for (insert|update|delete|all)/.test(m)
    && /create policy metropolitano_transmision_ver on public\.metropolitano_transmision\s+for select to authenticated using \(\(select interno\.metropolitano_en_equipo\(\)\)\)/.test(m));
  cierto("lo que está al aire lleva su bitácora", /create trigger auditar after update on public\.metropolitano_transmision\s+for each row execute function interno\.auditar\('camara', 'retraso_s'\)/.test(m));
  const pub = (/function public\.metropolitano_transmision_publica\(\)[\s\S]*?\$function\$;/.exec(m) || [""])[0];
  cierto("lo público lo puede llamar anon y no nombra ningún celular", /grant execute on function public\.metropolitano_transmision_publica\(\) to anon, authenticated;/.test(m) && pub && !/metropolitano_dispositivos|numero|nombre|egress/.test(pub), pub.slice(0, 200));
  cierto("las tablas no se dejan leer enteras (sin el egress ni la carpeta)", /grant select \(id, camara, retraso_s, cambiado_en\) on public\.metropolitano_transmision to authenticated/.test(m) && /grant select \(id, camara, numero, empezo, termino\) on public\.metropolitano_transmision_tramos to authenticated/.test(m));

  const ef = leer("supabase/functions/metropolitano-camaras/index.ts");
  const paseCamara = (/if \(q\.rol === "camara"\) \{[\s\S]*?return json/.exec(ef) || [""])[0];
  cierto("la cámara publica SOLO su cámara, no se suscribe a nada", /canPublishSources: \["camera"\]/.test(paseCamara) && /canSubscribe: false/.test(paseCamara) && !/microphone|screen/i.test(paseCamara), paseCamara);
  cierto("la sala de control entra oculta y sin publicar", /canPublish: false, canSubscribe: true, canPublishData: false, hidden: true/.test(ef));
  cierto("quién es quién se lo pregunta a la base con el token de quien llama", /comoQuienLlama\.rpc\("metropolitano_camaras_quien"\)/.test(ef) && !/SERVICE_ROLE/.test(ef));
  cierto("lo anota metropolitano_transmision_poner con ese mismo token, y si no lo acepta detiene la grabación nueva",
    /comoQuienLlama\.rpc\("metropolitano_transmision_poner"/.test(ef) && /if \(nueva\) await servidor\("Egress", "StopEgress", \{ egress_id: nueva \}\)/.test(ef));
  cierto("la grabación va a R2 en HLS, una carpeta por tramo", /protocol: "HLS_PROTOCOL"/.test(ef) && /playlist_name: carpeta \+ "\/lista\.m3u8"/.test(ef) && /force_path_style: true/.test(ef));
  cierto("está en el armado de funciones", /"metropolitano-camaras": \[\]/.test(leer("herramientas/funciones-armar.js")));
  cierto("y en las desplegadas, con verify_jwt en true", /^metropolitano-camaras\s+true\s/m.test(leer("supabase/esquema/funciones-desplegadas.txt")));
  cierto("la Edge Function de los celulares acepta crear una cámara", /const FUNCIONES = \["guarda", "acreditacion", "porton", "camara"\];/.test(leer("supabase/functions/metropolitano-dispositivos/index.ts")));
  const d = leer("js/metropolitano-dispositivo.js");
  cierto("el celular cámara va a su página", /camara: "metropolitano-camara\.html"/.test(d) && /camara: "Cámara"/.test(d));
  const fuera = (/FUERA_DE_LA_ACADEMIA = new Set\(\[([^\]]*)\]/.exec(leer("js/acceso-vigente.js")) || [])[1] || "";
  cierto("acceso-vigente.js deja la cámara y la sala de control fuera del panel de arbitraje", fuera.includes('"metropolitano-camara.html"') && fuera.includes('"metropolitano-camaras.html"'), fuera);
  cierto("/en-vivo/ está en run_worker_first (sin eso el worker no corre ahí)", /"\/en-vivo\/\*"/.test(leer("wrangler.jsonc")));
  cierto("la página pública usa hls.js desde js/vendor (no un CDN)", leer("metropolitano-en-vivo.html").includes('<script src="js/vendor/hls.light.min.js"></script>'));
}

/* ---------------------------------------------------------------- el worker */
const R2_ENV = { ASSETS: { fetch: () => new Response("archivo") }, R2_ENDPOINT: "https://cuenta.r2.cloudflarestorage.com", R2_BUCKET: "camaras", R2_ACCESS_KEY_ID: "llave", R2_SECRET_ACCESS_KEY: "secreto" };
let cargas = 0;
async function workerNuevo() {
  // Una copia nueva cada vez: el worker guarda la respuesta de la base 5 s.
  const fuente = leer("worker.js") + "\n// copia " + (++cargas);
  return (await import("data:text/javascript;base64," + Buffer.from(fuente).toString("base64"))).default;
}
// Una lista de LiveKit: pedazos de 4 s que terminan en los instantes dados (ms).
function lista(fines, conHora) {
  const l = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-TARGETDURATION:4", "#EXT-X-MEDIA-SEQUENCE:0"];
  fines.forEach((fin, i) => {
    if (conHora) l.push("#EXT-X-PROGRAM-DATE-TIME:" + new Date(fin - 4000).toISOString());
    l.push("#EXTINF:4.000,", "seg_" + String(i).padStart(5, "0") + ".ts");
  });
  return l.join("\n") + "\n";
}
// El doble del mundo de afuera: la base y R2.
function mundo({ retraso, tramos, listas, subidas }) {
  const pedidos = { r2: [], firmados: true };
  globalThis.fetch = async (url, op) => {
    const u = new URL(String(url));
    if (u.hostname.endsWith("supabase.co")) {
      return new Response(JSON.stringify({ retraso_s: retraso, al_aire: true, tramos }), { headers: { "Content-Type": "application/json" } });
    }
    if (u.hostname === "cuenta.r2.cloudflarestorage.com") {
      const auth = (op && op.headers && op.headers.Authorization) || "";
      if (!/^AWS4-HMAC-SHA256 Credential=llave\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/.test(auth)) pedidos.firmados = false;
      const clave = decodeURIComponent(u.pathname.replace(/^\/camaras\//, ""));
      pedidos.r2.push(clave);
      if (listas[clave] !== undefined) return new Response(listas[clave], { headers: { "Last-Modified": new Date(subidas[clave] || Date.now()).toUTCString() } });
      if (/\.ts$/.test(clave)) return new Response("video de " + clave, { headers: { "Content-Type": "video/mp2t" } });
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
    const unTramo = [{ id: 1, prefijo: P1, empezo: new Date(ahora - 205000).toISOString(), termino: null }];
    {
      const ped = mundo({ retraso: 60, tramos: unTramo, listas: { [P1 + "/lista.m3u8"]: lista(fines, true) }, subidas: {} });
      const w = await workerNuevo();
      const j = await (await pedir(w, "/en-vivo/metropolitano.json")).json();
      igual("con 60 s de retraso: al aire, el tramo 1, listo", j, { al_aire: true, retraso_s: 60, tramo: 1, listo: true });
      const r = await pedir(w, "/en-vivo/metropolitano.m3u8");
      const m3u8 = await r.text();
      const archivos = m3u8.split("\n").filter((l) => l.startsWith("/en-vivo/"));
      const fin = (a) => fines[Number(/seg_(\d+)\.ts$/.exec(a)[1])];
      cierto("la lista trae los últimos 6 pedazos que ya se pueden ver", r.status === 200 && archivos.length === 6 && archivos.every((a) => a.startsWith("/en-vivo/s/1/seg_")), m3u8);
      cierto("y ninguno más nuevo que el retraso", archivos.every((a) => fin(a) <= Date.now() - 60000), archivos.map((a) => Math.round((Date.now() - fin(a)) / 1000)));
      cierto("el último de la lista es el más nuevo que ya se puede ver", fin(archivos[5]) > Date.now() - 64000 - 2000, Math.round((Date.now() - fin(archivos[5])) / 1000));
      cierto("con la secuencia de HLS bien puesta", new RegExp("#EXT-X-MEDIA-SEQUENCE:" + /seg_(\d+)/.exec(archivos[0])[1].replace(/^0+(?=\d)/, "") + "\\n").test(m3u8), m3u8.split("\n").slice(0, 4));
      const nuevo = "seg_" + String(fines.length - 2).padStart(5, "0") + ".ts";   // terminó hace ~4 s
      const viejo = "seg_" + String(fines.length - 30).padStart(5, "0") + ".ts";  // hace ~116 s
      const rn = await pedir(w, "/en-vivo/s/1/" + nuevo);
      cierto("un pedazo más nuevo que el retraso contesta 404 aunque exista en R2", rn.status === 404 && !ped.r2.includes(P1 + "/" + nuevo), { estado: rn.status });
      const rv = await pedir(w, "/en-vivo/s/1/" + viejo);
      cierto("uno más viejo, 200 con el video de R2", rv.status === 200 && (await rv.text()) === "video de " + P1 + "/" + viejo);
      cierto("un pedazo de un tramo que no existe, 404", (await pedir(w, "/en-vivo/s/9/" + viejo)).status === 404);
      cierto("cada pedido a R2 va firmado (AWS4, a la cubeta)", ped.firmados && ped.r2.length > 0, ped.r2);
    }
    {
      mundo({ retraso: 0, tramos: unTramo, listas: { [P1 + "/lista.m3u8"]: lista(fines, true) }, subidas: {} });
      const w = await workerNuevo();
      const m3u8 = await (await pedir(w, "/en-vivo/metropolitano.m3u8")).text();
      cierto("con retraso 0 llega el último pedazo", m3u8.includes("/en-vivo/s/1/seg_" + String(fines.length - 1).padStart(5, "0") + ".ts"), m3u8);
    }
    {
      mundo({ retraso: 3600, tramos: unTramo, listas: { [P1 + "/lista.m3u8"]: lista(fines, true) }, subidas: {} });
      const w = await workerNuevo();
      igual("con una hora de retraso y la cámara al aire hace 3 minutos: todavía nada", await (await pedir(w, "/en-vivo/metropolitano.json")).json(), { al_aire: false, retraso_s: 3600, tramo: null, listo: false });
      cierto("y la lista contesta 404", (await pedir(w, "/en-vivo/metropolitano.m3u8")).status === 404);
    }
    {
      // Sin la hora en la lista: el último pedazo termina cuando se subió la lista.
      mundo({ retraso: 60, tramos: unTramo, listas: { [P1 + "/lista.m3u8"]: lista(fines, false) }, subidas: { [P1 + "/lista.m3u8"]: ahora } });
      const w = await workerNuevo();
      const archivos = (await (await pedir(w, "/en-vivo/metropolitano.m3u8")).text()).split("\n").filter((l) => l.startsWith("/en-vivo/"));
      const ultimo = Number(/seg_(\d+)/.exec(archivos[archivos.length - 1])[1]);
      cierto("sin la hora en la lista, cuenta hacia atrás desde que se subió", Math.abs(ultimo - (fines.length - 1 - 15)) <= 1, { ultimo, esperado: fines.length - 1 - 15 });
    }
    {
      // Cambio de cámara hace 100 s: con 60 s se ve el tramo 2; con 150 s, todavía el 1.
      const fines2 = fines.filter((t) => t > ahora - 96000);
      const dos = [
        { id: 1, prefijo: P1, empezo: new Date(ahora - 205000).toISOString(), termino: new Date(ahora - 100000).toISOString() },
        { id: 2, prefijo: P2, empezo: new Date(ahora - 100000).toISOString(), termino: null },
      ];
      const listas = { [P1 + "/lista.m3u8"]: lista(fines.filter((t) => t <= ahora - 100000), true), [P2 + "/lista.m3u8"]: lista(fines2, true) };
      mundo({ retraso: 60, tramos: dos, listas, subidas: {} });
      let w = await workerNuevo();
      igual("cambio de cámara: con 60 s de retraso ya se ve la nueva (tramo 2)", (await (await pedir(w, "/en-vivo/metropolitano.json")).json()).tramo, 2);
      mundo({ retraso: 150, tramos: dos, listas, subidas: {} });
      w = await workerNuevo();
      const j = await (await pedir(w, "/en-vivo/metropolitano.json")).json();
      igual("con 150 s, todavía la de antes (tramo 1)", j.tramo, 1);
      cierto("y la lista es del tramo 1", (await (await pedir(w, "/en-vivo/metropolitano.m3u8")).text()).includes("/en-vivo/s/1/"));
    }
    {
      const w = await workerNuevo();
      const r = await pedir(w, "/en-vivo/metropolitano.json", { ASSETS: R2_ENV.ASSETS });
      cierto("sin los secretos de R2 contesta 503 y lo dice", r.status === 503 && (await r.json()).sin_configurar === true);
      cierto("una ruta rara de /en-vivo/ es 404", (await pedir(w, "/en-vivo/otra.json")).status === 404 && (await pedir(w, "/en-vivo/s/1/lista.m3u8")).status === 404);
    }
  } finally {
    globalThis.fetch = fetchDeVerdad;
  }

  /* -------------------------------------------------------------- con navegador */
  const CAM = "11111111-2222-4333-8444-555555555555";
  // El doble de LiveKit: una sala que, al conectarse, ya tiene una cámara.
  const LIVEKIT_DOBLE = `
    (function () {
      const RoomEvent = { TrackSubscribed: "ts", ParticipantConnected: "pc", ParticipantDisconnected: "pd", ParticipantAttributesChanged: "pa", Disconnected: "d", Reconnecting: "rg", Reconnected: "rd" };
      class Room {
        constructor(op) { this.op = op; this.oyentes = {}; this.remoteParticipants = new Map(); this.publicadas = []; window.__salas = (window.__salas || []).concat(this);
          const sala = this;
          this.localParticipant = {
            async setCameraEnabled(si) { sala.publicadas.push(si ? "camara" : "sin camara"); },
            getTrackPublication() { return { track: { attach(el) { el.dataset.propia = "si"; }, async restartTrack() {} } }; },
          };
        }
        on(ev, f) { (this.oyentes[ev] = this.oyentes[ev] || []).push(f); return this; }
        emitir(ev, ...a) { (this.oyentes[ev] || []).forEach((f) => f(...a)); }
        async connect(url, token) {
          this.conectada = { url, token };
          if (window.__camaras) for (const c of window.__camaras) {
            this.remoteParticipants.set(c.identity, c);
            this.emitir(RoomEvent.ParticipantConnected, c);
            this.emitir(RoomEvent.TrackSubscribed, { kind: "video", attach(el) { el.dataset.pista = c.identity; } }, {}, c);
          }
        }
        async disconnect() {}
      }
      window.LivekitClient = { Room, RoomEvent, Track: { Source: { Camera: "camera" } }, VideoPresets: { h180: {}, h360: {}, h720: { resolution: {}, encoding: {} } } };
    })();`;
  const json = (r, body, status) => r.fulfill({ status: status || 200, contentType: "application/json", body: JSON.stringify(body) });

  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });

    /* ----- La página pública ----- */
    console.log("\n=== La transmisión pública ===");
    {
      const p = await ctx.newPage();
      const errores = []; p.on("pageerror", (e) => errores.push(e.message));
      let estado = { al_aire: false, retraso_s: 900, tramo: null, listo: false };
      await p.route("**/en-vivo/metropolitano.json", (r) => json(r, estado));
      await p.route("**/js/vendor/hls.light.min.js", (r) => r.fulfill({ contentType: "text/javascript", body:
        "window.Hls = class { static isSupported() { return true; } constructor() { window.__hls = (window.__hls || []); } loadSource(u) { window.__hls.push(u); } attachMedia() {} on() {} destroy() {} }; window.Hls.Events = { ERROR: 'e' };" }));
      await p.addInitScript(() => { HTMLMediaElement.prototype.canPlayType = () => ""; HTMLMediaElement.prototype.play = () => Promise.resolve(); });
      await p.goto(BASE + "/metropolitano-en-vivo.html");
      await p.waitForFunction(() => /Ahora no hay transmisión/.test(document.getElementById("aviso-titulo").textContent));
      cierto("sin nada al aire, lo dice con palabras", true);
      const otraVez = () => p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      estado = { al_aire: true, retraso_s: 900, tramo: 3, listo: false };
      await otraVez();
      await p.waitForFunction(() => /por empezar/.test(document.getElementById("aviso-titulo").textContent));
      cierto("al aire pero sin video todavía: está por empezar, con el retraso", /15 minutos de retraso/.test(await p.textContent("#aviso-texto")), await p.textContent("#aviso-texto"));
      estado = { al_aire: true, retraso_s: 900, tramo: 3, listo: true };
      await otraVez();
      await p.waitForFunction(() => window.__hls && window.__hls.length === 1);
      igual("lista: reproduce la lista del tramo", await p.evaluate(() => window.__hls), ["/en-vivo/metropolitano.m3u8?t=3"]);
      cierto("el video se ve y el aviso no", await p.locator("#video").isVisible() && !(await p.locator("#aviso").isVisible()));
      cierto("y dice el retraso", /15 minutos de retraso, para que nadie pueda pasarle jugadas/.test(await p.textContent("#retraso")));
      estado = { al_aire: true, retraso_s: 900, tramo: 4, listo: true };
      await otraVez();
      await p.waitForFunction(() => window.__hls.length === 2);
      igual("otra cámara (otro tramo): arma el reproductor de nuevo", await p.evaluate(() => window.__hls[1]), "/en-vivo/metropolitano.m3u8?t=4");
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }

    /* ----- La sala de control ----- */
    async function salaDeControl(rol, transmision, grabando) {
      const p = await ctx.newPage();
      const errores = []; p.on("pageerror", (e) => errores.push(e.message));
      const pedidos = [];
      await p.route("**/rest/v1/**", (r) => json(r, []));
      await p.route("**/rest/v1/profiles**", (r) => json(r, { is_admin: rol === "organiza" }));
      await p.route("**/rest/v1/rpc/metropolitano_camaras_quien", (r) => json(r, { rol, yo: "u1" }));
      await p.route("**/rest/v1/metropolitano_transmision**", (r) => json(r, transmision));
      await p.route("**/rest/v1/rpc/metropolitano_transmision_poner", (r) => { pedidos.push({ rpc: JSON.parse(r.request().postData()) }); return json(r, { ok: true }); });
      await p.route("**/functions/v1/metropolitano-camaras", (r) => {
        const q = JSON.parse(r.request().postData()); pedidos.push(q);
        if (q.accion === "pase") return json(r, { url: "wss://sala", token: "pase", sala: "metropolitano-camaras", rol, identidad: "mira-u1" });
        if (q.accion === "estado") return json(r, { grabando });
        return json(r, { ok: true });
      });
      await p.route("**/js/vendor/livekit-client.js", (r) => r.fulfill({ contentType: "text/javascript", body: LIVEKIT_DOBLE }));
      await p.addInitScript((cam) => { window.__camaras = [{ identity: "camara-" + cam, name: "Cámara 3", attributes: { numero: "3", nombre: "Mesa <b>1</b>" } }]; }, CAM);
      await p.goto(BASE + "/metropolitano-camaras.html");
      await p.locator("#app").waitFor({ state: "visible", timeout: 10000 });
      await p.waitForSelector("#camaras li[data-identidad]");
      return { p, pedidos, errores };
    }

    console.log("\n=== La sala de control (administración) ===");
    {
      const { p, pedidos, errores } = await salaDeControl("organiza", { camara: null, retraso_s: 900 }, []);
      cierto("pide el pase a la Edge Function y entra a la sala", pedidos.some((x) => x.accion === "pase") && await p.evaluate(() => window.__salas[0].conectada.token === "pase"));
      const li = p.locator("#camaras li").first();
      igual("cada cámara con su nombre, como texto", await li.locator("h3").textContent(), "Cámara 3 · Mesa <b>1</b>");
      cierto("el nombre no se vuelve HTML", (await li.locator("h3 b").count()) === 0);
      cierto("y su video en la tarjeta", await li.locator("video").getAttribute("data-pista") === "camara-" + CAM);
      cierto("sin nada al aire, lo dice", /no hay ninguna cámara al aire/.test(await p.textContent("#aire-texto")));
      igual("el retraso guardado en minutos", await p.inputValue("#retraso"), "15");
      await li.locator("button.poner").click();
      await p.waitForFunction(() => /Listo/.test(document.getElementById("estado").textContent));
      igual("«Poner al aire» llama a la Edge Function con la cámara y el retraso", pedidos.find((x) => x.accion === "aire"), { accion: "aire", camara: CAM, retraso_s: 900 });

      await p.fill("#retraso", "0");
      const antes = pedidos.length;
      await li.locator("button.poner").click();
      const dialogo = p.locator("dialog.avisos-dialogo");
      await dialogo.waitFor({ state: "visible" });
      cierto("con retraso 0, pregunta antes y lo explica", /pasarle jugadas/.test(await dialogo.textContent()) && await dialogo.locator("button", { hasText: "Poner al aire sin retraso" }).count() === 1);
      await dialogo.locator("button", { hasText: "Cancelar" }).click();
      await p.waitForTimeout(300);
      cierto("y si se cancela, no pone nada", !pedidos.slice(antes).some((x) => x.accion === "aire"));
      await p.fill("#retraso", "2,5");
      await p.click('#form-retraso button[type="submit"]');
      await p.waitForFunction(() => /Retraso guardado/.test(document.getElementById("estado").textContent));
      igual("«Guardar el retraso» acepta la coma y lo guarda en segundos", pedidos.find((x) => x.rpc).rpc, { p_camara: null, p_retraso_s: 150, p_solo_retraso: true });
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }
    {
      const { p, errores } = await salaDeControl("organiza", { camara: CAM, retraso_s: 900 }, []);
      await p.waitForFunction(() => /Al aire:/.test(document.getElementById("aire-texto").textContent));
      cierto("lo que está al aire se dice con palabras", /Al aire: Cámara 3 · Mesa <b>1<\/b>, con 15 minutos de retraso\./.test(await p.textContent("#aire-texto")), await p.textContent("#aire-texto"));
      cierto("y la tarjeta lo dice escrito, no solo con el color", await p.locator("#camaras li span", { hasText: "AL AIRE" }).isVisible());
      cierto("si la grabación de la cámara al aire terminó, avisa", await p.locator("#aire-caida").isVisible());
      cierto("sin errores en la página", !errores.length, errores);
      await p.close();
    }
    console.log("\n=== La sala de control (el equipo) ===");
    {
      const { p, errores } = await salaDeControl("mira", { camara: null, retraso_s: 900 }, []);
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
      await p.route("**/rest/v1/**", (r) => json(r, []));
      await p.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => json(r, { numero: 3, nombre: "Mesa 1", funcion: "camara", activo: true, bloqueado: false, sesion: true }));
      await p.route("**/functions/v1/metropolitano-camaras", (r) => { const q = JSON.parse(r.request().postData()); pedidos.push(q); return json(r, { url: "wss://sala", token: "pase-camara", sala: "metropolitano-camaras", rol: "camara", identidad: "camara-" + CAM, numero: 3 }); });
      await p.route("**/js/vendor/livekit-client.js", (r) => r.fulfill({ contentType: "text/javascript", body: LIVEKIT_DOBLE }));
      await p.goto(BASE + "/metropolitano-camara.html");
      await p.waitForFunction(() => /Mandando video/.test(document.getElementById("senal").textContent), null, { timeout: 10000 });
      cierto("con el permiso dado arranca solo y pide el pase", pedidos.length >= 1 && pedidos[0].accion === "pase");
      igual("publica su cámara", await p.evaluate(() => window.__salas[0].publicadas), ["camara"]);
      igual("y dice qué cámara es", await p.textContent("#numero"), "Cámara 3");
      await p.waitForTimeout(1500);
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
