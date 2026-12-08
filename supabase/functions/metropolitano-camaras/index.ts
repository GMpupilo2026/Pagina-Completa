// Edge Function: metropolitano-camaras
//
// Las cámaras del Metropolitano 2026: celulares de la organización con la
// función «camara» que mandan su video a una sala de LiveKit, la sala de
// control de la organización que las mira todas, y la transmisión pública,
// que es UNA de ellas grabada por LiveKit en Cloudflare R2 y servida por el
// worker con el retraso que elige administración. Ver «Las cámaras del
// torneo» en docs/decisiones/cuentas-y-formularios.md y la migración
// metropolitano_camaras.
//
// Acciones (POST, JSON, siempre con sesión):
//   "pase"   {}                         → { url, token, sala, rol, identidad }
//            La cámara entra pudiendo publicar SOLO su cámara (ni micrófono
//            ni pantalla: el torneo no se oye, y en la sala hay menores); no
//            se suscribe a nada. Administración y el equipo entran solo a
//            mirar, ocultos (las cámaras no los ven).
//   "aire"   { camara: id | null, retraso_s }  → { ok }      (administración)
//            Detiene la grabación que hubiera y, con cámara, arranca otra de
//            esa cámara (ParticipantEgress, HLS en segmentos a R2) en una
//            carpeta nueva; después lo anota con metropolitano_transmision_
//            poner() CON EL TOKEN DE QUIEN PIDE (así la bitácora sabe quién
//            fue). Si la base no lo acepta, la grabación nueva se detiene.
//   "estado" {}                         → { grabando: [{ egress_id, identidad, estado }] }
//            Para que la sala de control avise si la cámara al aire se cayó
//            (la grabación termina sola cuando el celular sale de la sala).
//
// QUIÉN ES QUIÉN LO DICE LA BASE: metropolitano_camaras_quien(), con el token
// de quien llama (clave anónima + su Authorization), nunca con la clave de
// servicio: pasa por la RLS y por antes_de_cada_pedido() (dos pasos). La
// cámara es un celular encendido con la función «camara» y la sesión viva:
// al desvincularlo, el próximo pase ya no sale.
//
// LiveKit sin librería, como clase-llamada: el pase es un JWT HS256 firmado
// con Web Crypto y las llamadas al servidor son POST de Twirp con JSON.
//
// Secretos (Supabase › Edge Functions › Secrets):
//   LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET (los mismos de la
//   llamada de la clase) y, para la transmisión pública, la cubeta de R2
//   donde graba LiveKit: R2_ENDPOINT (https://<cuenta>.r2.cloudflarestorage.com),
//   R2_BUCKET, R2_ACCESS_KEY_ID y R2_SECRET_ACCESS_KEY (un token de R2 que
//   pueda escribir en esa cubeta). Sin LiveKit contesta 503; sin R2, «aire»
//   contesta 503 y la sala de control funciona igual.
//
// verify_jwt en true: solo con sesión.

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const LK_URL = Deno.env.get("LIVEKIT_URL") ?? "";
const LK_KEY = Deno.env.get("LIVEKIT_API_KEY") ?? "";
const LK_SECRETO = Deno.env.get("LIVEKIT_API_SECRET") ?? "";
const LK_HTTP = LK_URL.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/+$/, "");
const R2 = {
  endpoint: Deno.env.get("R2_ENDPOINT") ?? "",
  bucket: Deno.env.get("R2_BUCKET") ?? "",
  llave: Deno.env.get("R2_ACCESS_KEY_ID") ?? "",
  secreto: Deno.env.get("R2_SECRET_ACCESS_KEY") ?? "",
};

const SALA = "metropolitano-camaras";
const DURA_EL_PASE_S = 14 * 60 * 60; // un día entero de torneo
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

// ------------------------------------------------------------- el JWT de LiveKit

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const texto64 = (s: string) => b64url(new TextEncoder().encode(s));

async function firmar(claims: Record<string, unknown>, dura = DURA_EL_PASE_S): Promise<string> {
  const ahora = Math.floor(Date.now() / 1000);
  const cuerpo = { iss: LK_KEY, nbf: ahora - 10, exp: ahora + dura, ...claims };
  const datos = texto64(JSON.stringify({ alg: "HS256", typ: "JWT" })) + "." + texto64(JSON.stringify(cuerpo));
  const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(LK_SECRETO), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = new Uint8Array(await crypto.subtle.sign("HMAC", llave, new TextEncoder().encode(datos)));
  return datos + "." + b64url(firma);
}

async function servidor(servicio: "RoomService" | "Egress", metodo: string, cuerpo: Record<string, unknown>) {
  const token = await firmar({ sub: "metropolitano-camaras", video: { roomAdmin: true, roomRecord: true, room: SALA } }, 60);
  const r = await fetch(`${LK_HTTP}/twirp/livekit.${servicio}/${metodo}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  const datos = await r.json().catch(() => ({}));
  return { ok: r.ok, datos };
}

// Las grabaciones que siguen andando en la sala. El estado llega como nombre
// del enum («EGRESS_ACTIVE») o como número (1); 0 = arrancando, 1 = activa.
type Egress = { egress_id?: string; egressId?: string; status?: string | number; participant?: { identity?: string } };
async function grabaciones() {
  const r = await servidor("Egress", "ListEgress", { room_name: SALA, active: true });
  const lista = ((r.datos.items || []) as Egress[]).map((e) => ({
    egress_id: String(e.egress_id || e.egressId || ""),
    identidad: String(e.participant?.identity || ""),
    estado: String(e.status ?? ""),
  })).filter((e) => e.egress_id);
  return { ok: r.ok, lista };
}

const aleatorio = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => (x % 36).toString(36)).join("");

// La carpeta de cada tramo: la hora de Costa Rica (para reconocerla en R2) y
// un pedazo al azar. Tiene que cumplir el check de la tabla:
// ^metropolitano/[a-z0-9-]{8,80}$.
function carpetaNueva(): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `metropolitano/${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}-${aleatorio(6)}`;
}

// ------------------------------------------------------------- la función

type Quien = { rol: "camara" | "organiza" | "mira"; yo: string; id?: string; numero?: number; nombre?: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Solo POST." }, 405);
  if (!LK_URL || !LK_KEY || !LK_SECRETO) {
    return json({ error: "Las cámaras todavía no están disponibles: falta configurar LiveKit.", sin_configurar: true }, 503);
  }
  const autorizacion = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(autorizacion)) return json({ error: "Inicia sesión." }, 401);

  let accion = "", camara: string | null = null, retraso = -1;
  try {
    const cuerpo = await req.json();
    accion = String(cuerpo.accion || "");
    camara = cuerpo.camara ? String(cuerpo.camara) : null;
    const r = Number(cuerpo.retraso_s);
    retraso = Number.isInteger(r) ? r : -1;
  } catch { /* abajo se rechaza */ }
  if (!["pase", "aire", "estado"].includes(accion) || (camara !== null && !UUID.test(camara))) {
    return json({ error: "Pedido incompleto." }, 400);
  }

  const comoQuienLlama = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false },
    global: { headers: { Authorization: autorizacion } },
  });
  const { data, error } = await comoQuienLlama.rpc("metropolitano_camaras_quien");
  if (error) return json({ error: "No se pudo comprobar tu cuenta: " + error.message }, 403);
  const q = data as Quien | null;
  if (!q) return json({ error: "Esta cuenta no es de la organización del Metropolitano." }, 403);

  if (accion === "pase") {
    if (q.rol === "camara") {
      const identidad = "camara-" + q.id;
      const token = await firmar({
        sub: identidad,
        name: "Cámara " + q.numero,
        attributes: { numero: String(q.numero), nombre: String(q.nombre || "") },
        video: {
          room: SALA, roomJoin: true,
          canPublish: true, canPublishSources: ["camera"],
          canSubscribe: false, canPublishData: false, canUpdateOwnMetadata: false,
        },
      });
      return json({ url: LK_URL, token, sala: SALA, rol: q.rol, identidad, numero: q.numero });
    }
    const identidad = "mira-" + q.yo + "-" + aleatorio(4);
    const token = await firmar({
      sub: identidad,
      video: { room: SALA, roomJoin: true, canPublish: false, canSubscribe: true, canPublishData: false, hidden: true },
    });
    return json({ url: LK_URL, token, sala: SALA, rol: q.rol, identidad });
  }

  if (q.rol === "camara") return json({ error: "Una cámara no maneja la transmisión." }, 403);

  if (accion === "estado") {
    const g = await grabaciones();
    return json({ grabando: g.lista, livekit: g.ok });
  }

  // "aire": solo administración. La base lo vuelve a preguntar al anotarlo.
  if (q.rol !== "organiza") return json({ error: "Solo administración decide qué sale al aire." }, 403);
  if (retraso < 0 || retraso > 3600) return json({ error: "El retraso va de 0 a 60 minutos." }, 400);
  if (camara && (!R2.endpoint || !R2.bucket || !R2.llave || !R2.secreto)) {
    return json({ error: "La transmisión pública todavía no está disponible: falta configurar la cubeta de Cloudflare R2.", sin_configurar: true }, 503);
  }

  let nueva = "", carpeta: string | null = null;
  if (camara) {
    const identidad = "camara-" + camara;
    const lista = await servidor("RoomService", "ListParticipants", { room: SALA });
    const esta = lista.ok && ((lista.datos.participants || []) as Array<{ identity: string }>).some((p) => p.identity === identidad);
    if (!esta) return json({ error: "Esa cámara no está mandando video ahora: revisa que el celular esté en su página." }, 409);
    carpeta = carpetaNueva();
    const r = await servidor("Egress", "StartParticipantEgress", {
      room_name: SALA,
      identity: identidad,
      screen_share: false,
      preset: "H264_720P_30",
      segment_outputs: [{
        protocol: "HLS_PROTOCOL",
        filename_prefix: carpeta + "/seg",
        playlist_name: carpeta + "/lista.m3u8",
        segment_duration: 4,
        s3: { access_key: R2.llave, secret: R2.secreto, region: "auto", endpoint: R2.endpoint, bucket: R2.bucket, force_path_style: true },
      }],
    });
    nueva = String(r.datos.egress_id || r.datos.egressId || "");
    if (!r.ok || !nueva) {
      return json({ error: "LiveKit no pudo empezar a grabar esa cámara: " + String(r.datos.msg || r.datos.message || "sin detalle") }, 502);
    }
  }

  const { data: puesto, error: e2 } = await comoQuienLlama.rpc("metropolitano_transmision_poner", {
    p_camara: camara, p_retraso_s: retraso, p_prefijo: carpeta, p_egress: nueva || null,
  });
  const res = puesto as { ok?: boolean; error?: string } | null;
  if (e2 || !res || !res.ok) {
    if (nueva) await servidor("Egress", "StopEgress", { egress_id: nueva });
    return json({ error: e2 ? e2.message : (res && res.error) || "No se pudo anotar." }, e2 ? 403 : 400);
  }

  // Ya anotado: se detienen las grabaciones viejas (todas menos la nueva).
  const g = await grabaciones();
  for (const e of g.lista) {
    if (e.egress_id !== nueva) await servidor("Egress", "StopEgress", { egress_id: e.egress_id });
  }
  return json({ ok: true, egress_id: nueva || null });
});
