// Edge Function: metropolitano-correo
//
// El correo de confirmación de cada inscripción al Metropolitano 2026: al
// correo del envío (la persona sola o el delegado, con toda la delegación) y,
// aparte, a cada integrante que dejó un correo suyo. Qué dice y a quién lo
// arma correo.ts. Ver «Los correos de confirmación» en
// docs/decisiones/cuentas-y-formularios.md.
//
// QUIÉN LA LLAMA (verify_jwt en false)
// - La base, apenas se guarda una inscripción (el trigger
//   metropolitano_correo_avisa, por pg_net, que sale cuando la transacción
//   termina bien) y cada 10 minutos para reintentar (pg_cron
//   metropolitano-correo). No trae sesión de persona: trae en `x-aviso` el
//   secreto `metropolitano_correo_aviso` de la bóveda y con él solo puede
//   «enviar» lo pendiente.
// - Quien administra, con su sesión (aal2 e is_admin), para «reenviar» el
//   correo de una inscripción (y de su delegación) desde la lista de inscritos.
//
// DESDE EL 12/12/2026, SOLO LA CONFIRMACIÓN SALE SOLA
// La base llama con `solo: "confirmacion"` si el interruptor
// interno.metropolitano_correo_ajuste.confirmacion_automatica está encendido: al
// inscribirse, para que la persona pueda corregir algo. Con `automatico` (el
// interruptor general) apagado, todo lo demás no sale solo (pedido del dueño: a
// veces se activa algo en el sistema sin que la persona deba enterarse todavía).
// Los demás correos los manda quien administra con «mandar» (qué correo, a quién
// o una vista previa a otra dirección) desde «✉️ Enviar correo» de la lista de
// inscritos, incluido «todo listo» (listo_en), que solo sale si ya no falta nada.
//
// LO PENDIENTE
// Una inscripción activa sin `confirmacion_en`, con menos de 3 intentos. Antes
// de mandar, la función la «toma» (confirmacion_tomado, en un solo update): si
// otra llamada corre a la vez, ya no la ve, y nadie recibe el correo dos veces.
// Una tomada hace más de 5 minutos (la llamada se cayó) se puede volver a tomar. Si el
// correo del envío sale, se marca toda la delegación; si no, se anota el error
// y el intento, y se reintenta en la vuelta siguiente. Lo que Resend descarta
// (una dirección que rebotó antes) se pregunta con envioFallido y cuenta como
// error, con su motivo.
//
// LOS AVISOS (en la misma vuelta)
// Después de las confirmaciones, la base le da lo pendiente con
// metropolitano_avisos_tomar(): los pagos que administración verificó o
// rechazó (un correo por estado, a quien mandó el envío, con el motivo y el
// enlace para subir otro comprobante) y los enlaces para corregir pedidos
// otra vez con el código y el correo. El enlace secreto lo lee de
// metropolitano_enlaces, que nadie más lee. Ver «Los correos del pago».
//
// EL DESCANSO PEDIDO (desde el 21/12/2026)
// Con `solo: "descansos"`, la base (interno.metropolitano_descanso_tocar, al pedirse uno en
// metropolitano-descanso.html) pide el correo para confirmarlo. Sale aunque el interruptor
// general esté apagado. Ver «El descanso pedido».

import { createClient } from "npm:@supabase/supabase-js@2";
import { envioFallido, motivoNoLlego } from "./envio-resend.ts";
import { CONTACTO, codigoDe, correoDescanso, correoEncuesta, correoEnlace, correoListo, correoLicencia, correoPago, correoPendientes, correoPrevio, correosDeEnvio, porEnvio, type Correo, type Descanso, type Envio, type Fila } from "./correo.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DE = "Metropolitano 2026 <informes@ajedrez-integral.com>";
const MAX_INTENTOS = 3;
const POR_VUELTA = 15;   // cada correo espera unos segundos a saber si Resend lo descartó

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function sesionAMedias(factores: { status: string }[] | undefined, jwt: string): boolean {
  if (!(factores ?? []).some((f) => f.status === "verified")) return false;
  try {
    const b = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b + "=".repeat((4 - (b.length % 4)) % 4))).aal !== "aal2";
  } catch {
    return true;
  }
}
function mismoSecreto(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const COLUMNAS = "id, numero, grupo, agregado_a, delegacion, es_delegado, aceptada, pendientes, rol, sexo, nombre, apellidos, correo, fide_id, nombre_fide, titulo, torneos, monto_usd, iva_usd, licencia_crc, licencia_avisar, pago_estado, pago_metodo, hospedaje, hospedaje_desde, hospedaje_hasta, acepta_hospedaje, parqueo, placa, placa2, parqueo_dias, comidas, comidas_desde, comidas_hasta, comidas_dias, alimentacion, menu, tal_vez, viaje, confirmacion_intentos, nota_organizacion, pago_aviso_intentos, acompanantes_detalle, creado";

// Manda un correo; null si salió, o por qué no.
async function mandar(apiKey: string, c: Correo): Promise<string | null> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: DE, to: [c.para], reply_to: CONTACTO, subject: c.asunto, html: c.html, text: c.texto, ...(c.adjuntos && c.adjuntos.length ? { attachments: c.adjuntos } : {}) }),
    });
    const r = await res.json().catch(() => ({}));
    if (!res.ok) return "Resend no lo aceptó (" + res.status + "): " + String(r?.message ?? "").slice(0, 160);
    const fallo = await envioFallido(apiKey, r?.id);
    return fallo ? motivoNoLlego(fallo, c.para) : null;
  } catch (e) {
    return "No se pudo conectar con el servicio de correo: " + String((e as Error)?.message ?? e).slice(0, 120);
  }
}

// El enlace secreto para corregir el envío (en la fila de quien lo mandó).
async function tokenDe(admin: ReturnType<typeof createClient>, filas: Fila[]) {
  const ids = filas.map((x) => x.id);
  const { data } = await admin.from("metropolitano_enlaces").select("token").in("inscripcion", ids).limit(1);
  return (data && data[0] && data[0].token) || null;
}

/* Un envío agregado a un grupo ya enviado (agregado_a; desde el 29/11/2026) no
   trae delegado: sus correos van al delegado del grupo de antes. */
async function conDelegado(admin: ReturnType<typeof createClient>, filas: Fila[]): Promise<Envio> {
  const envio = filas as Envio;
  const raiz = filas.find((x) => x.agregado_a)?.agregado_a;
  if (raiz && !filas.some((x) => x.es_delegado)) {
    const { data } = await admin.from("metropolitano_inscripciones").select(COLUMNAS).eq("grupo", raiz).eq("es_delegado", true).limit(1);
    envio.delegado = data && data[0] ? (data[0] as unknown as Fila) : null;
  }
  return envio;
}

// Las filas de un envío, a partir de la de quien lo mandó.
async function filasDelEnvio(admin: ReturnType<typeof createClient>, id: string) {
  const { data: una } = await admin.from("metropolitano_inscripciones").select(COLUMNAS).eq("id", id).maybeSingle();
  if (!una) return [];
  if (!una.grupo) return await conAlbergue(admin, [una as Fila]);
  const { data } = await admin.from("metropolitano_inscripciones").select(COLUMNAS).eq("grupo", una.grupo).eq("estado", "activa").order("numero");
  return await conAlbergue(admin, await conDelegado(admin, (data ?? [una]) as Fila[]));
}

/* La habitación del albergue (pedido del dueño, 20/12/2026): solo la ya confirmada por
   administración (confirmada_en), como la del QR del gafete, y solo de quien sigue con
   hospedaje. Persona 0 es quien se inscribió; 1, 2… sus acompañantes (acompanantes_detalle).
   Sin red o sin filas, el correo sale igual, sin habitación. */
async function conAlbergue(admin: ReturnType<typeof createClient>, filas: Fila[]) {
  const con = filas.filter((x) => x.hospedaje || x.acepta_hospedaje);
  if (!con.length) return filas;
  try {
    const { data: asig } = await admin.from("metropolitano_albergue").select("inscripcion, persona, cuarto, cama, confirmada_en")
      .in("inscripcion", con.map((x) => x.id)).not("confirmada_en", "is", null);
    if (!asig || !asig.length) return filas;
    const { data: cuartos } = await admin.from("metropolitano_albergue_cuartos").select("numero, tipo, nombre")
      .in("numero", [...new Set(asig.map((a) => String(a.cuarto)))]);
    const cuarto = new Map((cuartos ?? []).map((c) => [String(c.numero), c]));
    for (const x of con) {
      const det = (x as Fila & { acompanantes_detalle?: { nombre?: string }[] | null }).acompanantes_detalle || [];
      x.albergue = asig.filter((a) => a.inscripcion === x.id && a.cuarto).map((a) => {
        const p = Number(a.persona) || 0, c = cuarto.get(String(a.cuarto));
        const nombre = p === 0 ? (x.nombre + " " + x.apellidos).trim() : ((det[p - 1] && det[p - 1].nombre) || "Acompañante " + p).trim();
        return { persona: p, nombre, cuarto: String(a.cuarto), tipo: c ? c.tipo : null, espacio: c ? c.nombre : null, cama: a.cama ?? null };
      });
    }
  } catch (_) { /* sin habitación */ }
  return filas;
}

// Los recordatorios de lo pendiente (desde el 28/11/2026): a los 3 días del último aviso, si
// sigue faltando algo, hasta 3 veces y antes del torneo. La base los toma (ya quedan contados).
async function mandarRecordatorios(admin: ReturnType<typeof createClient>, apiKey: string) {
  const { data: ids, error } = await admin.rpc("metropolitano_pendientes_tomar");
  if (error || !Array.isArray(ids)) return { enviados: 0, errores: 0 };
  let enviados = 0, errores = 0;
  for (const id of ids as string[]) {
    const filas = await filasDelEnvio(admin, id);
    const c = filas.length ? correoPendientes(filas, await tokenDe(admin, filas), true) : null;
    if (!c) continue;
    if (await mandar(apiKey, c)) errores++; else enviados++;
  }
  return { enviados, errores };
}

// Lo que una función *_tomar de la base devuelve (ya marcado como enviado): un correo por envío.
async function mandarTomados(admin: ReturnType<typeof createClient>, apiKey: string, rpc: string,
  armar: (filas: Fila[], token?: string | null) => Correo | null) {
  const { data: ids, error } = await admin.rpc(rpc);
  if (error || !Array.isArray(ids)) return { enviados: 0, errores: 0 };
  let enviados = 0, errores = 0;
  for (const id of ids as string[]) {
    const filas = await filasDelEnvio(admin, id);
    const c = filas.length ? armar(filas, await tokenDe(admin, filas)) : null;
    if (!c) continue;
    if (await mandar(apiKey, c)) errores++; else enviados++;
  }
  return { enviados, errores };
}

// Los avisos pendientes: los del pago y los enlaces pedidos otra vez.
async function mandarAvisos(admin: ReturnType<typeof createClient>, apiKey: string) {
  const { data: pend, error } = await admin.rpc("metropolitano_avisos_tomar");
  if (error || !pend) return { pagos: 0, enlaces: 0, errores: 0 };
  let pagos = 0, enlaces = 0, errores = 0;
  for (const a of (pend.pagos ?? []) as { id: string; estado: "verificado" | "rechazado" }[]) {
    const filas = await filasDelEnvio(admin, a.id);
    const nota = (filas.find((x) => x.pago_estado === "rechazado") as Fila & { nota_organizacion?: string | null })?.nota_organizacion ?? null;
    const c = filas.length ? correoPago(filas, a.estado, nota, await tokenDe(admin, filas)) : null;
    const err = c ? await mandar(apiKey, c) : "Sin un correo válido al que escribir.";
    const fila = filas.find((x) => x.id === a.id);
    if (err) {
      errores++;
      await admin.from("metropolitano_inscripciones").update({ pago_aviso_error: err, pago_aviso_intentos: (Number((fila as { pago_aviso_intentos?: number })?.pago_aviso_intentos) || 0) + 1, pago_aviso_tomado: null }).eq("id", a.id);
    } else {
      pagos++;
      await admin.from("metropolitano_inscripciones").update({ pago_aviso_estado: a.estado, pago_aviso_en: new Date().toISOString(), pago_aviso_error: null, pago_aviso_tomado: null }).eq("id", a.id);
    }
  }
  for (const id of (pend.enlaces ?? []) as string[]) {
    const filas = await filasDelEnvio(admin, id);
    const token = filas.length ? await tokenDe(admin, filas) : null;
    const c = token ? correoEnlace(filas, token) : null;
    const err = c ? await mandar(apiKey, c) : "Sin enlace o sin correo.";
    if (err) errores++; else enlaces++;
    // Se marca enviado también si falló: no se reintenta solo (se puede volver a pedir).
    await admin.from("metropolitano_inscripciones").update({ enlace_enviado_en: new Date().toISOString(), enlace_error: err, enlace_tomado: null }).eq("id", id);
  }
  return { pagos, enlaces, errores };
}

// Los correos para confirmar un descanso pedido (desde el 21/12/2026): la base los toma
// (metropolitano_descansos_tomar) y aquí salen. Sin interruptor: los pide la persona misma, y
// sin el correo el descanso no se puede confirmar. Si uno falla, se anota y se suelta para
// reintentarlo (hasta 3 veces, en la próxima solicitud o vuelta).
async function mandarDescansos(admin: ReturnType<typeof createClient>, apiKey: string) {
  const { data, error } = await admin.rpc("metropolitano_descansos_tomar");
  if (error || !Array.isArray(data)) return { enviados: 0, errores: 0 };
  let enviados = 0, errores = 0;
  for (const d of data as (Descanso & { intentos?: number })[]) {
    const c = correoDescanso(d);
    const err = c ? await mandar(apiKey, c) : "Sin un correo válido al que escribir.";
    if (err) {
      errores++;
      await admin.from("metropolitano_descanso_solicitudes").update({ correo_error: err, correo_intentos: (Number(d.intentos) || 0) + 1, correo_tomado: null }).eq("id", d.id);
    } else {
      enviados++;
      await admin.from("metropolitano_descanso_solicitudes").update({ correo_en: new Date().toISOString(), correo_error: null, correo_tomado: null }).eq("id", d.id);
    }
  }
  return { enviados, errores };
}

// Manda los correos de un envío; true si salió el principal (el primero).
async function mandarEnvio(admin: ReturnType<typeof createClient>, apiKey: string, filas: Fila[]) {
  filas = await conDelegado(admin, filas);
  const correos = correosDeEnvio(filas, await tokenDe(admin, filas));
  const todos = filas.map((x) => x.id);
  if (!correos.length) {
    await admin.from("metropolitano_inscripciones").update({ confirmacion_en: new Date().toISOString(), confirmacion_error: "Sin un correo válido al que escribir." }).in("id", todos);
    return false;
  }
  let principalOk = false;
  for (let i = 0; i < correos.length; i++) {
    const c = correos[i];
    const error = await mandar(apiKey, c);
    if (i === 0) {
      principalOk = !error;
      if (error) {
        const intentos = Math.max(...filas.map((x) => Number(x.confirmacion_intentos) || 0)) + 1;
        await admin.from("metropolitano_inscripciones").update({ confirmacion_error: error, confirmacion_intentos: intentos }).in("id", todos);
        return false;
      }
      await admin.from("metropolitano_inscripciones").update({ confirmacion_en: new Date().toISOString(), confirmacion_error: null }).in("id", todos);
    } else if (error) {
      // El correo propio de un integrante: el del envío ya salió; se anota y no se reintenta.
      await admin.from("metropolitano_inscripciones").update({ confirmacion_error: "Su correo propio: " + error }).in("id", c.ids);
    }
  }
  return principalOk;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Solo POST." }, 405);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: "Cuerpo JSON inválido" }, 400); }
  const accion = String(body.accion ?? "");
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const apiKey = Deno.env.get("RESEND_API_KEY") ?? "";
  if (!apiKey) return json({ error: "Falta configurar RESEND_API_KEY" }, 500);

  const aviso = req.headers.get("x-aviso") ?? "";
  const { data: guardado } = await admin.rpc("metropolitano_correo_aviso");
  const esLaBase = !!aviso && mismoSecreto(aviso, String(guardado ?? ""));
  if (!esLaBase) {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Falta la sesión." }, 401);
    const { data: usuario, error } = await admin.auth.getUser(jwt);
    if (error || !usuario?.user) return json({ error: "La sesión no es válida." }, 401);
    if (sesionAMedias(usuario.user.factors, jwt)) return json({ error: "Falta el segundo paso de la verificación: vuelve a entrar y escribe el código de tu app." }, 401);
    const { data: perfil } = await admin.from("profiles").select("is_admin").eq("id", usuario.user.id).maybeSingle();
    if (!perfil?.is_admin) return json({ error: "Solo quien administra reenvía los correos de confirmación." }, 403);
    // Lo pendiente de una inscripción aceptada (desde el 28/11/2026): a quien mandó el envío, con el enlace para completarla.
    if (accion === "pendientes") {
      const idp = String(body.id ?? "");
      if (!/^[0-9a-f-]{36}$/.test(idp)) return json({ error: "Falta la inscripción." }, 400);
      const filasP = await filasDelEnvio(admin, idp);
      if (!filasP.length) return json({ error: "Esa inscripción no existe." }, 404);
      const c = correoPendientes(filasP, await tokenDe(admin, filasP));
      if (!c) return json({ ok: false, error: "No hay nada pendiente que avisar, o el envío no tiene un correo válido." }, 400);
      const problema = await mandar(apiKey, c);
      if (problema) return json({ ok: false, error: problema }, 502);
      // Desde este aviso se cuentan los 3 días del recordatorio (metropolitano_pendientes_tomar).
      await admin.from("metropolitano_inscripciones").update({ pendientes_aviso_en: new Date().toISOString(), pendientes_recordatorios: 0 }).eq("id", c.ids[0]);
      return json({ ok: true, para: c.para });
    }
    // Mandar un correo a mano (desde el 10/12/2026, pedido del dueño): la base ya no manda
    // nada sola (interno.metropolitano_correo_ajuste) y quien administra decide qué correo,
    // cuándo y a quién, con «✉️ Enviar correo» de la lista de inscritos. `a`: «envio» (solo
    // quien mandó la inscripción), «todos» (además cada integrante con su correo propio, solo
    // en la confirmación) u «otro» (una vista previa a otra dirección: no se anota nada).
    if (accion === "mandar") {
      const idm = String(body.id ?? "");
      const tipo = String(body.tipo ?? "");
      const a = String(body.a ?? "envio");
      const otro = String(body.otro ?? "").trim().toLowerCase();
      if (!/^[0-9a-f-]{36}$/.test(idm)) return json({ error: "Falta la inscripción." }, 400);
      if (!["envio", "todos", "otro"].includes(a)) return json({ error: "¿A quién se manda?" }, 400);
      if (a === "otro" && (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(otro) || otro.length > 120)) return json({ error: "Revisa el correo de la vista previa." }, 400);
      const filasM = await conDelegado(admin, await filasDelEnvio(admin, idm));
      if (!filasM.length) return json({ error: "Esa inscripción no existe." }, 404);
      const token = await tokenDe(admin, filasM);
      let correos: Correo[] = [];
      let estadoPago: "verificado" | "rechazado" | null = null;
      if (tipo === "confirmacion") correos = correosDeEnvio(filasM, token);
      else if (tipo === "pago") {
        const p = filasM.find((x) => x.pago_estado === "rechazado") || filasM.find((x) => x.pago_estado === "verificado");
        if (!p || filasM.some((x) => x.pago_estado === "por_revisar")) return json({ ok: false, error: "El pago está por revisar: el correo del pago solo se manda verificado o rechazado." }, 400);
        estadoPago = p.pago_estado as "verificado" | "rechazado";
        const nota = estadoPago === "rechazado" ? ((p as Fila & { nota_organizacion?: string | null }).nota_organizacion ?? null) : null;
        const c = correoPago(filasM, estadoPago, nota, token);
        if (c) correos = [c];
      } else if (tipo === "listo") {
        // «Todo listo» (desde el 12/12/2026): solo si ya no falta nada en ninguna persona del envío.
        // Los gafetes digitales (desde el 16/12/2026): los arma la lista de inscritos y llegan en
        // base64, uno por persona del envío. Solo se aceptan PDF de personas de ESTE envío.
        const gaf = Array.isArray(body.gafetes) ? body.gafetes.slice(0, 80) : [];
        const adjuntos: { filename: string; content: string; content_id?: string }[] = [];
        // La imagen del gafete (frente y dorso, JPEG) va en línea, dentro de la tarjeta de cada
        // persona (desde el 20/12/2026): se ve sin descargar nada. Opcional: sin ella, solo el PDF.
        const imagenes: Record<string, string> = {};
        let total = 0;
        for (const g of gaf) {
          const x = filasM.find((y) => y.id === String(g?.id ?? ""));
          const pdf = String(g?.pdf ?? "");
          if (!x || !pdf.startsWith("JVBER") || !/^[A-Za-z0-9+/]+=*$/.test(pdf)) return json({ ok: false, error: "Un gafete adjunto no es válido." }, 400);
          total += pdf.length;
          if (total > 35_000_000) return json({ ok: false, error: "Los gafetes pesan demasiado para un solo correo." }, 400);
          const nombre = (x.nombre + " " + x.apellidos).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .-]+/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
          adjuntos.push({ filename: "Gafete " + codigoDe(x) + " - " + nombre + ".pdf", content: pdf });
          const img = String(g?.img ?? "");
          if (img) {
            if (!img.startsWith("/9j/") || !/^[A-Za-z0-9+/]+=*$/.test(img)) return json({ ok: false, error: "La imagen de un gafete no es válida." }, 400);
            total += img.length;
            if (total > 35_000_000) return json({ ok: false, error: "Los gafetes pesan demasiado para un solo correo." }, 400);
            const cid = "gafete-" + codigoDe(x).toLowerCase();
            imagenes[x.id] = cid;
            adjuntos.push({ filename: "Gafete " + codigoDe(x) + ".jpg", content: img, content_id: cid });
          }
        }
        const c = correoListo(filasM, token, adjuntos.filter((a) => !a.content_id).length, imagenes);
        if (c) correos = [{ ...c, adjuntos }];
        else return json({ ok: false, error: "Todavía falta algo en esta inscripción: no se puede mandar «todo listo»." }, 400);
      } else if (tipo === "pendientes") { const c = correoPendientes(filasM, token); if (c) correos = [c]; }
      else if (tipo === "enlace") { const c = token ? correoEnlace(filasM, token) : null; if (c) correos = [c]; }
      else if (tipo === "licencia") {
        const c = correoLicencia(filasM.map((x) => ({ ...x, licencia_avisar: Number(x.licencia_crc) > 0 })), token);
        if (c) correos = [c];
      } else return json({ error: "¿Qué correo se manda?" }, 400);
      if (!correos.length) return json({ ok: false, error: "Ese correo no aplica a esta inscripción (no hay nada que avisar) o el envío no tiene un correo válido." }, 400);
      if (a !== "todos") correos = correos.slice(0, 1);
      if (a === "otro") {
        const c = correos[0];
        const problema = await mandar(apiKey, { ...c, para: otro, asunto: "[Vista previa] " + c.asunto });
        if (problema) return json({ ok: false, error: problema }, 502);
        return json({ ok: true, para: [otro], prueba: true });
      }
      const para: string[] = [];
      for (let i = 0; i < correos.length; i++) {
        const c = correos[i];
        const problema = await mandar(apiKey, c);
        if (problema && i === 0) return json({ ok: false, error: problema }, 502);
        if (problema) continue;
        para.push(c.para);
      }
      // Se anota lo que salió, para que la lista diga qué recibió cada envío.
      const ahora = new Date().toISOString();
      const ids = filasM.map((x) => x.id);
      if (tipo === "confirmacion") await admin.from("metropolitano_inscripciones").update({ confirmacion_en: ahora, confirmacion_error: null }).in("id", ids);
      if (tipo === "pago") await admin.from("metropolitano_inscripciones").update({ pago_aviso_estado: estadoPago, pago_aviso_en: ahora, pago_aviso_error: null }).in("id", correos[0].ids);
      if (tipo === "pendientes") await admin.from("metropolitano_inscripciones").update({ pendientes_aviso_en: ahora, pendientes_recordatorios: 0 }).eq("id", correos[0].ids[0]);
      if (tipo === "enlace") await admin.from("metropolitano_inscripciones").update({ enlace_enviado_en: ahora, enlace_error: null }).eq("id", correos[0].ids[0]);
      if (tipo === "licencia") await admin.from("metropolitano_inscripciones").update({ licencia_avisar: false }).in("id", ids);
      if (tipo === "listo") await admin.from("metropolitano_inscripciones").update({ listo_en: ahora }).in("id", ids);
      return json({ ok: true, para });
    }
    if (accion !== "reenviar") return json({ error: "Acción desconocida." }, 400);
    const id = String(body.id ?? "");
    if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "Falta la inscripción." }, 400);
    const { data: una } = await admin.from("metropolitano_inscripciones").select(COLUMNAS).eq("id", id).maybeSingle();
    if (!una) return json({ error: "Esa inscripción no existe." }, 404);
    const { data: filas } = una.grupo
      ? await admin.from("metropolitano_inscripciones").select(COLUMNAS).eq("grupo", una.grupo).eq("estado", "activa").order("numero")
      : { data: [una] };
    const ok = await mandarEnvio(admin, apiKey, (filas ?? [una]) as Fila[]);
    if (!ok) {
      const { data: x } = await admin.from("metropolitano_inscripciones").select("confirmacion_error").eq("id", id).maybeSingle();
      return json({ ok: false, error: x?.confirmacion_error || "No se pudo mandar." }, 502);
    }
    return json({ ok: true, para: correosDeEnvio((filas ?? [una]) as Fila[]).map((c) => c.para) });
  }

  if (accion !== "enviar") return json({ error: "La base solo puede mandar lo pendiente." }, 403);
  const solo = String(body.solo ?? "");
  if (solo === "descansos") return json({ ok: true, descansos: await mandarDescansos(admin, apiKey) });
  if (solo && solo !== "confirmacion") return json({ error: "Eso no se manda solo." }, 400);
  // Tomar lo pendiente en un solo update: dos llamadas a la vez no se reparten la misma fila.
  const ahora = new Date();
  const { data: tomadas, error } = await admin.from("metropolitano_inscripciones")
    .update({ confirmacion_tomado: ahora.toISOString() })
    .is("confirmacion_en", null).eq("estado", "activa").lt("confirmacion_intentos", MAX_INTENTOS)
    .or("confirmacion_tomado.is.null,confirmacion_tomado.lt." + new Date(ahora.getTime() - 5 * 60000).toISOString())
    .select(COLUMNAS);
  if (error) return json({ error: "No se pudieron leer las inscripciones." }, 500);
  const envios = porEnvio(((tomadas ?? []) as Fila[]).sort((a, b) => a.numero - b.numero)).slice(0, POR_VUELTA);
  let enviados = 0, errores = 0;
  for (const filas of envios) {
    if (await mandarEnvio(admin, apiKey, filas)) enviados++; else errores++;
  }
  // Desde el 12/12/2026 la base puede pedir solo la confirmación (`solo: "confirmacion"`, el
  // envío automático al inscribirse). Lo demás sale solo si el interruptor `automatico` está encendido.
  if (solo === "confirmacion") return json({ ok: true, enviados, errores });
  const avisos = await mandarAvisos(admin, apiKey);
  const recordatorios = await mandarRecordatorios(admin, apiKey);
  // El correo del día antes y la invitación a la encuesta: la base decide cuándo (sus funciones *_tomar).
  const previos = await mandarTomados(admin, apiKey, "metropolitano_previo_tomar", correoPrevio);
  const encuestas = await mandarTomados(admin, apiKey, "metropolitano_encuesta_tomar", correoEncuesta);
  // El aviso de la licencia de un torneo sumada a quien ya estaba inscrito (desde el 1/12/2026).
  const licencias = await mandarTomados(admin, apiKey, "metropolitano_licencia_aviso_tomar", correoLicencia);
  return json({ ok: true, enviados, errores, avisos, recordatorios, previos, encuestas, licencias });
});
