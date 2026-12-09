// Edge Function: metropolitano-camaras
//
// Las cámaras del Metropolitano 2026: celulares de la organización con la
// función «camara» que publican su video en Cloudflare Realtime (el SFU de
// Cloudflare, gratis hasta 1000 GB al mes), la sala de control de la
// organización que las mira todas, y la transmisión pública: la sala de
// control graba la cámara que está al aire en pedazos de unos 4 segundos y
// esta función los guarda en la cubeta PRIVADA de Cloudflare R2, de donde el
// worker los sirve con el retraso que eligió administración. Antes era
// LiveKit, y su plan gratis no alcanzaba para el torneo. Ver «Las cámaras del
// torneo» en docs/decisiones/cuentas-y-formularios.md y las migraciones
// metropolitano_camaras y metropolitano_camaras_cloudflare.
//
// Acciones (POST, JSON, siempre con sesión):
//   "publicar"  { sdp, mid }             → { sesion, sdp }          (la cámara)
//               Crea su sesión en Cloudflare, publica SOLO su video (la
//               página no pide micrófono: el torneo no se oye, y en la sala hay
//               menores) y anota la sesión en la base con el token de la
//               cámara (metropolitano_camara_senal). El celular la renueva
//               después cada 20 segundos, directo con la base.
//   "lista"     {}                       → { camaras: [{ id, numero, nombre, sesion }] }
//               Las cámaras con señal (metropolitano_camaras_senales: solo
//               administración y el equipo).
//   "mirar"     { sesion?, camaras: [id] } → { sesion, oferta?, pistas: [{ id, mid, error }] }
//               Pide el video de esas cámaras en la sesión de quien mira (la
//               crea si no la trae). Cloudflare contesta con una oferta que el
//               navegador responde con "responder".
//   "responder" { sesion, sdp }          → { ok }
//   Y los pedazos de la grabación: el cuerpo es el video y la cabecera
//   x-pedazo dice { grabador, dur_ms, codec }. Solo administración, y solo el
//   navegador anotado como grabador del tramo al aire
//   (metropolitano_transmision_grabando): si hay dos computadoras con la sala
//   de control abierta, sube una sola. El nombre del archivo lleva cuándo
//   terminó el pedazo (la hora de ESTE servidor, no la de la computadora), lo
//   que dura y unas letras al azar: el worker no da un pedazo más nuevo que el
//   retraso, y sin las letras nadie adivina el nombre de uno.
//
// QUIÉN ES QUIÉN LO DICE LA BASE: metropolitano_camaras_quien(), con el token
// de quien llama (clave anónima + su Authorization), nunca con la clave de
// servicio: pasa por la RLS y por antes_de_cada_pedido() (dos pasos). La
// cámara es un celular encendido con la función «camara» y la sesión viva.
// Poner una cámara al aire no pasa por acá: la sala de control llama a
// metropolitano_transmision_poner() directo, y la base lo valida.
//
// Secretos (Supabase › Edge Functions › Secrets):
//   CF_REALTIME_APP_ID y CF_REALTIME_APP_SECRET (la app de Realtime SFU del
//   panel de Cloudflare) y, para la transmisión pública, R2_ENDPOINT
//   (https://<cuenta>.r2.cloudflarestorage.com), R2_BUCKET, R2_ACCESS_KEY_ID y
//   R2_SECRET_ACCESS_KEY (un token de R2 que pueda escribir en esa cubeta).
//   Sin Realtime contesta 503; sin R2, los pedazos contestan 503 y la sala de
//   control funciona igual.
//
// verify_jwt en true: solo con sesión.

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const CF_APP = Deno.env.get("CF_REALTIME_APP_ID") ?? "";
const CF_SECRETO = Deno.env.get("CF_REALTIME_APP_SECRET") ?? "";
const CF_API = "https://rtc.live.cloudflare.com/v1/apps/" + CF_APP;
const R2 = {
  endpoint: (Deno.env.get("R2_ENDPOINT") ?? "").replace(/\/+$/, ""),
  bucket: Deno.env.get("R2_BUCKET") ?? "",
  llave: Deno.env.get("R2_ACCESS_KEY_ID") ?? "",
  secreto: Deno.env.get("R2_SECRET_ACCESS_KEY") ?? "",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESION = /^[A-Za-z0-9_-]{8,120}$/;
const GRABADOR = /^[a-z0-9]{16,40}$/;
const CODECS: Record<string, string> = { "avc1": "mp4", "vp8": "webm", "vp9": "webm" };
const PEDAZO_MAX = 8 * 1024 * 1024;   // 4 s de video a 1,5 Mbps son menos de 1 MB
const PISTA = "camara";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-pedazo",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

// ------------------------------------------------------------- Cloudflare Realtime

type Pista = { mid?: string; trackName?: string; sessionId?: string; errorCode?: string; errorDescription?: string };
type RespuestaCF = {
  sessionId?: string;
  sessionDescription?: { type: string; sdp: string };
  requiresImmediateRenegotiation?: boolean;
  tracks?: Pista[];
  errorCode?: string;
  errorDescription?: string;
};

async function cf(metodo: "GET" | "POST" | "PUT", ruta: string, cuerpo?: unknown): Promise<{ ok: boolean; datos: RespuestaCF }> {
  const r = await fetch(CF_API + ruta, {
    method: metodo,
    headers: { Authorization: "Bearer " + CF_SECRETO, "Content-Type": "application/json" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(10000),
  });
  const datos = (await r.json().catch(() => ({}))) as RespuestaCF;
  return { ok: r.ok && !datos.errorCode, datos };
}

const errorCF = (d: RespuestaCF | Pista) => d.errorDescription || d.errorCode || "sin detalle";

// ------------------------------------------------------------- R2 (escribir)

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
async function hmac(llave: string | ArrayBuffer, texto: string) {
  const k = await crypto.subtle.importKey("raw", typeof llave === "string" ? new TextEncoder().encode(llave) : llave,
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto));
}
const codificar = (p: string) => encodeURIComponent(p).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

// Un PUT a la API de S3 de R2, con la firma AWS4 (SigV4) y el hash del cuerpo.
async function r2Subir(clave: string, cuerpo: ArrayBuffer, tipo: string) {
  const base = new URL(R2.endpoint);
  const ruta = "/" + R2.bucket + "/" + clave.split("/").map(codificar).join("/");
  const fecha = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const dia = fecha.slice(0, 8);
  const alcance = dia + "/auto/s3/aws4_request";
  const hash = hex(await crypto.subtle.digest("SHA-256", cuerpo));
  const canonico = ["PUT", ruta, "", "host:" + base.host, "x-amz-content-sha256:" + hash, "x-amz-date:" + fecha, "",
    "host;x-amz-content-sha256;x-amz-date", hash].join("\n");
  const aFirmar = ["AWS4-HMAC-SHA256", fecha, alcance, hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonico)))].join("\n");
  let llave = await hmac("AWS4" + R2.secreto, dia);
  for (const parte of ["auto", "s3", "aws4_request"]) llave = await hmac(llave, parte);
  const firma = hex(await hmac(llave, aFirmar));
  return fetch(base.origin + ruta, {
    method: "PUT",
    headers: {
      "Content-Type": tipo,
      "x-amz-date": fecha,
      "x-amz-content-sha256": hash,
      Authorization: "AWS4-HMAC-SHA256 Credential=" + R2.llave + "/" + alcance + ", SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=" + firma,
    },
    body: cuerpo,
    signal: AbortSignal.timeout(15000),
  });
}

const aleatorio = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => (x % 36).toString(36)).join("");

// ------------------------------------------------------------- la función

type Quien = { rol: "camara" | "organiza" | "mira"; yo: string; id?: string; numero?: number; nombre?: string };
type Senal = { id: string; numero: number; nombre: string; sesion: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Solo POST." }, 405);
  if (!CF_APP || !CF_SECRETO) {
    return json({ error: "Las cámaras todavía no están disponibles: falta configurar Cloudflare Realtime.", sin_configurar: true }, 503);
  }
  const autorizacion = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(autorizacion)) return json({ error: "Inicia sesión." }, 401);

  const comoQuienLlama = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false },
    global: { headers: { Authorization: autorizacion } },
  });
  const { data, error } = await comoQuienLlama.rpc("metropolitano_camaras_quien");
  if (error) return json({ error: "No se pudo comprobar tu cuenta: " + error.message }, 403);
  const q = data as Quien | null;
  if (!q) return json({ error: "Esta cuenta no es de la organización del Metropolitano." }, 403);

  // ---- un pedazo de la grabación
  const cabecera = req.headers.get("x-pedazo");
  if (cabecera !== null) {
    if (q.rol !== "organiza") return json({ error: "Solo administración graba la transmisión." }, 403);
    if (!R2.endpoint || !R2.bucket || !R2.llave || !R2.secreto) {
      return json({ error: "La transmisión pública todavía no está disponible: falta configurar la cubeta de Cloudflare R2.", sin_configurar: true }, 503);
    }
    let p: { grabador?: unknown; dur_ms?: unknown; codec?: unknown } = {};
    try { p = JSON.parse(cabecera); } catch { /* abajo */ }
    const grabador = String(p.grabador || "");
    const dur = Number(p.dur_ms);
    const codec = String(p.codec || "");
    if (!GRABADOR.test(grabador) || !Number.isInteger(dur) || dur < 500 || dur > 30000 || !CODECS[codec]) {
      return json({ error: "Pedazo incompleto." }, 400);
    }
    const { data: prefijo, error: e1 } = await comoQuienLlama.rpc("metropolitano_transmision_grabando", { p_grabador: grabador });
    if (e1) return json({ error: e1.message }, 403);
    if (!prefijo) return json({ error: "Esta computadora ya no es la que graba lo que está al aire.", no_graba: true }, 409);
    const video = await req.arrayBuffer();
    if (video.byteLength < 100 || video.byteLength > PEDAZO_MAX) return json({ error: "Pedazo vacío o demasiado grande." }, 400);
    const ext = CODECS[codec];
    const clave = `${prefijo}/${Date.now()}-${dur}-${codec}-${aleatorio(12)}.${ext}`;
    const r = await r2Subir(clave, video, ext === "mp4" ? "video/mp4" : "video/webm");
    if (!r.ok) return json({ error: "R2 no guardó el pedazo (" + r.status + ")." }, 502);
    return json({ ok: true });
  }

  let cuerpo: Record<string, unknown> = {};
  try { cuerpo = await req.json(); } catch { /* abajo se rechaza */ }
  const accion = String(cuerpo.accion || "");

  // ---- la cámara publica su video
  if (accion === "publicar") {
    if (q.rol !== "camara") return json({ error: "Solo un celular cámara publica video." }, 403);
    const sdp = String(cuerpo.sdp || "");
    const mid = String(cuerpo.mid ?? "");
    if (!sdp.startsWith("v=0") || !/^[A-Za-z0-9_-]{1,16}$/.test(mid)) return json({ error: "Pedido incompleto." }, 400);
    // Solo video: si la oferta trae una línea de audio, no se publica.
    if (/^m=audio /m.test(sdp)) return json({ error: "La cámara no manda sonido." }, 400);
    const nueva = await cf("POST", "/sessions/new");
    const sesion = String(nueva.datos.sessionId || "");
    if (!nueva.ok || !SESION.test(sesion)) return json({ error: "Cloudflare no abrió la sesión: " + errorCF(nueva.datos) }, 502);
    const r = await cf("POST", `/sessions/${sesion}/tracks/new`, {
      sessionDescription: { type: "offer", sdp },
      tracks: [{ location: "local", mid, trackName: PISTA }],
    });
    const pista = (r.datos.tracks || [])[0];
    if (!r.ok || !r.datos.sessionDescription || (pista && pista.errorCode)) {
      return json({ error: "Cloudflare no aceptó el video: " + errorCF(pista && pista.errorCode ? pista : r.datos) }, 502);
    }
    const { data: anotada, error: e2 } = await comoQuienLlama.rpc("metropolitano_camara_senal", { p_sesion: sesion });
    const res = anotada as { ok?: boolean; error?: string } | null;
    if (e2 || !res || !res.ok) return json({ error: e2 ? e2.message : (res && res.error) || "No se pudo anotar la cámara." }, 403);
    return json({ sesion, sdp: r.datos.sessionDescription.sdp });
  }

  if (q.rol === "camara") return json({ error: "Una cámara no mira a las demás." }, 403);

  // ---- las cámaras con señal
  if (accion === "lista") {
    const { data: lista, error: e3 } = await comoQuienLlama.rpc("metropolitano_camaras_senales");
    if (e3) return json({ error: e3.message }, 403);
    return json({ camaras: (lista as Senal[]) || [] });
  }

  // ---- pedir el video de unas cámaras
  if (accion === "mirar") {
    const ids = Array.isArray(cuerpo.camaras) ? (cuerpo.camaras as unknown[]).map(String).filter((x) => UUID.test(x)) : [];
    let sesion = cuerpo.sesion ? String(cuerpo.sesion) : "";
    if (!ids.length || ids.length > 20 || (sesion && !SESION.test(sesion))) return json({ error: "Pedido incompleto." }, 400);
    const { data: lista, error: e4 } = await comoQuienLlama.rpc("metropolitano_camaras_senales");
    if (e4) return json({ error: e4.message }, 403);
    const elegidas = ((lista as Senal[]) || []).filter((c) => ids.includes(c.id) && SESION.test(c.sesion));
    if (!elegidas.length) return json({ error: "Esas cámaras no tienen señal ahora." }, 409);
    if (!sesion) {
      const nueva = await cf("POST", "/sessions/new");
      sesion = String(nueva.datos.sessionId || "");
      if (!nueva.ok || !SESION.test(sesion)) return json({ error: "Cloudflare no abrió la sesión: " + errorCF(nueva.datos) }, 502);
    }
    const r = await cf("POST", `/sessions/${sesion}/tracks/new`, {
      tracks: elegidas.map((c) => ({ location: "remote", sessionId: c.sesion, trackName: PISTA })),
    });
    if (!r.ok && !r.datos.tracks) return json({ error: "Cloudflare no dio el video: " + errorCF(r.datos), sesion_perdida: true }, 502);
    const pistas = (r.datos.tracks || []).map((t, i) => ({
      id: elegidas[i] ? elegidas[i].id : null,
      mid: t.mid ?? null,
      error: t.errorCode ? errorCF(t) : null,
    }));
    const oferta = r.datos.requiresImmediateRenegotiation && r.datos.sessionDescription ? r.datos.sessionDescription.sdp : null;
    return json({ sesion, oferta, pistas });
  }

  if (accion === "responder") {
    const sesion = String(cuerpo.sesion || "");
    const sdp = String(cuerpo.sdp || "");
    if (!SESION.test(sesion) || !sdp.startsWith("v=0")) return json({ error: "Pedido incompleto." }, 400);
    const r = await cf("PUT", `/sessions/${sesion}/renegotiate`, { sessionDescription: { type: "answer", sdp } });
    if (!r.ok) return json({ error: "Cloudflare no aceptó la respuesta: " + errorCF(r.datos), sesion_perdida: true }, 502);
    return json({ ok: true });
  }

  return json({ error: "Pedido incompleto." }, 400);
});
