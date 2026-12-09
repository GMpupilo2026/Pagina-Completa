// Edge Function: cobros-recordatorios
//
// Avisa por correo cuando una mensualidad está por vencer, cuando se venció y
// cuando lleva rato sin pagarse.
//
// Cuatro acciones:
//   "vista_previa"      { student_id }  -> devuelve el HTML del estado de cuenta
//   "recordar_ahora"    { student_id }  -> lo manda en el momento a quien corresponda
//   "tanda"             {}              -> la corrida diaria
//   "tanda_programados" {}              -> los recordatorios de cobros_recordatorios_programados
//                                          que ya llegaron a su día y hora
//   "muestra"           { tipo, textos } -> cómo queda el correo con unos textos
//                                          todavía sin guardar, sobre un cobro de
//                                          ejemplo (y los textos de fábrica)
//   "recibo_ver"        { recibo_id }   -> el HTML del recibo de un pago, para
//                                          verlo, imprimirlo o guardarlo en PDF
//   "recibo_enviar"     { recibo_id, correos? } -> lo manda a la familia
//   "tanda_cuentas"     {}              -> los avisos de las cuentas de cobro
//                                          (mensualidades.html), solo si quien
//                                          administra los encendió
//
// EL RECIBO LO MANDA QUIEN SUPERVISA, no quien coordina: quien coordina
// registra el pago, y el supervisor de la academia (o administración) lo
// revisa antes de que salga. Lo pregunta puedo_corregir_cobros() con el JWT
// de quien llama; la pantalla solo esconde el botón.
//
// QUIÉN PUEDE QUÉ. Las dos primeras las llama una persona desde cobros.html con
// su sesión, y el permiso NO se comprueba aquí a mano: se leen las filas con un
// cliente que lleva su JWT, o sea pasando por la RLS. Si la RLS no le devuelve
// los cobros de ese alumno, no coordina ni administra y se acabó.
//
// "tanda" y "tanda_programados" las dispara pg_cron. Van con verify_jwt en false
// porque el disparador no trae sesión de persona; a cambio exigen el secreto que
// vive en el Vault, que esta función vuelve a leer con la service role para
// compararlo — el mismo secreto para las dos, `tanda_cobros_secreto`.
//
// "tanda_programados" NO repite el permiso de quien programó el recordatorio:
// eso ya lo hizo la RLS de `cobros_recordatorios_programados` en el momento de
// guardarlo (WITH CHECK bajo_mi_coordinacion), así que para cuando esta acción
// lo procesa, ya está autorizado. Manda con la service role, igual que "tanda".
//
// UN CORREO POR ALUMNO, NO UNO POR COBRO: a nadie le sirve recibir tres correos
// el mismo día. Se manda el estado de cuenta completo, con el tono del aviso más
// urgente que tenga.

import { createClient } from "npm:@supabase/supabase-js@2";
import { avisoHtml, asuntoDe, DE_FABRICA, type Tipo, type Textos } from "./aviso-html.ts";
import { reciboHtml, asuntoRecibo } from "./recibo-html.ts";
import { cuentaAvisoHtml, asuntoCuenta, type TipoCuenta } from "./cuenta-aviso-html.ts";
import type { Marca } from "./marca-correo.ts";
import { esCorreoInterno } from "./usuario-alumno.ts";
import { contactoDeConsultas } from "./contacto-academia.ts";
import { remitenteDe, type Remitente } from "./remitente-academia.ts";
import { cabeceraCorreo, firmaDe } from "./marca-correo.ts";
import { diaCR } from "./hora-cr.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE_URL = "https://ajedrez-integral.com";
const DE = Deno.env.get("RESEND_FROM_COBROS") || "Ajedrez Integral <informes@ajedrez-integral.com>";
const MAX_POR_TANDA = 300;

// Cuándo avisa cada tipo, contado en días respecto del vencimiento. Son los
// valores por omisión: quien coordina los puede cambiar desde la ficha
// «Morosidad» de cobros.html (tabla `ajustes_academia`, claves
// `cobros_dias_antes`/`cobros_dias_vencido`/`cobros_dias_moroso`). Si la fila
// no existe o trae algo raro, se usa el de siempre — nunca se rompe la tanda
// por un ajuste mal escrito.
const DIAS_ANTES_DE_VENCER = 3;
const DIAS_VENCIDO = 1;
const DIAS_PARA_MOROSO = 15;

type ParametrosAvisos = { diasAntes: number; diasVencido: number; diasMoroso: number };

async function parametrosAvisos(admin: { from: (t: string) => any }): Promise<ParametrosAvisos> {
  const porDefecto = { diasAntes: DIAS_ANTES_DE_VENCER, diasVencido: DIAS_VENCIDO, diasMoroso: DIAS_PARA_MOROSO };
  try {
    const { data } = await admin.from("ajustes_academia")
      .select("clave, valor")
      .in("clave", ["cobros_dias_antes", "cobros_dias_vencido", "cobros_dias_moroso"]);
    const porClave: Record<string, string> = {};
    for (const r of data ?? []) porClave[r.clave as string] = r.valor as string;

    const antes = Number(porClave.cobros_dias_antes);
    const diasAntes = Number.isFinite(antes) && antes >= 0 ? antes : porDefecto.diasAntes;

    const vencidoLeido = Number(porClave.cobros_dias_vencido);
    const diasVencido = Number.isFinite(vencidoLeido) && vencidoLeido >= 1 ? vencidoLeido : porDefecto.diasVencido;

    const moroso = Number(porClave.cobros_dias_moroso);
    const diasMoroso = Number.isFinite(moroso) && moroso > diasVencido ? moroso : porDefecto.diasMoroso;

    return { diasAntes, diasVencido, diasMoroso };
  } catch {
    // Que no se puedan leer los ajustes no puede costar la tanda entera: se
    // manda con los valores de siempre, que es lo mismo que pasa si la fila
    // nunca se llegó a escribir.
    return porDefecto;
  }
}

// Lo que dice el correo (asunto, entrada y «Cómo pagar»), si quien coordina lo
// cambió desde la ficha «Morosidad». Lo que no esté puesto sale con el texto de
// fábrica de aviso-html.ts; y si ni siquiera se pueden leer, también: igual
// que con los días, un ajuste que no se lee nunca cuesta la tanda.
const TIPOS: Tipo[] = ["proximo", "vencido", "moroso"];

async function textosCorreo(admin: { from: (t: string) => any }): Promise<Textos> {
  try {
    const claves = ["cobros_como_pagar", ...TIPOS.flatMap((t) => [`cobros_asunto_${t}`, `cobros_mensaje_${t}`])];
    const { data } = await admin.from("ajustes_academia").select("clave, valor").in("clave", claves);
    const porClave: Record<string, string | null> = {};
    for (const r of data ?? []) porClave[r.clave as string] = r.valor as string | null;
    const textos: Textos = { asunto: {}, mensaje: {}, comoPagar: porClave.cobros_como_pagar ?? null };
    for (const t of TIPOS) {
      textos.asunto![t] = porClave[`cobros_asunto_${t}`] ?? null;
      textos.mensaje![t] = porClave[`cobros_mensaje_${t}`] ?? null;
    }
    return textos;
  } catch {
    return {};
  }
}

const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_URL,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type Cobro = {
  id: string; student_id: string; consecutivo: string; concepto: string;
  monto: number; pagado: number; saldo: number; moneda: string;
  vence: string; situacion: string; dias_atraso: number;
};

// Qué aviso le toca a un cobro, o null si todavía no le toca ninguno.
function tipoDe(c: Cobro, hoy: Date, p: ParametrosAvisos): Tipo | null {
  if (Number(c.saldo) <= 0) return null;
  if (c.dias_atraso >= p.diasMoroso) return "moroso";
  if (c.dias_atraso >= p.diasVencido) return "vencido";
  // Días de calendario entre hoy EN COSTA RICA y el vencimiento: contado desde
  // el instante en UTC, el «faltan» cambiaba según la hora a la que corriera.
  const faltan = Math.round((Date.parse(c.vence + "T00:00:00Z") - Date.parse(diaCR(hoy) + "T00:00:00Z")) / 86400000);
  if (faltan >= 0 && faltan <= p.diasAntes) return "proximo";
  return null;
}

const URGENCIA: Record<Tipo, number> = { proximo: 1, vencido: 2, moroso: 3 };

// A qué correos se le avisa por un alumno.
//
// 1. EL QUE SE FIJÓ A MANO MANDA SOBRE TODO, y es el único: quien coordina lo
//    puso justamente porque los otros no servían —una letra mal escrita en el
//    correo de la mamá, un papá que es quien paga pero no recibe el informe—.
//    Si se sumara a los demás, corregir un correo equivocado seguiría
//    mandándole el aviso al equivocado.
// 2. Si no hay, sus encargados activos.
// 3. Y SOLO SI no tiene ninguno, su propia cuenta (si el correo es de verdad y
//    no un usuario interno). Antes se avisaba siempre a los dos: quien paga es
//    la persona encargada cuando la hay, y el alumno terminaba recibiendo el
//    estado de cuenta de su familia aunque no le tocara a él resolverlo.
async function destinatariosDe(studentId: string) {
  const { data: aMano } = await admin
    .from("cobros_contacto").select("nombre, email").eq("student_id", studentId).maybeSingle();
  if (aMano?.email) {
    return [{ nombre: (aMano.nombre as string) || "", email: String(aMano.email).toLowerCase() }];
  }

  const { data: encargados } = await admin
    .from("encargados").select("nombre, email").eq("student_id", studentId).eq("activo", true);
  const lista = (encargados ?? []).map((e) => ({ nombre: e.nombre as string, email: String(e.email).toLowerCase() }));
  if (lista.length) return lista;

  const { data: perfil } = await admin
    .from("profiles").select("full_name, email").eq("id", studentId).maybeSingle();
  if (perfil?.email && !esCorreoInterno(perfil.email as string)) {
    lista.push({ nombre: (perfil.full_name as string) || "", email: String(perfil.email).toLowerCase() });
  }
  return lista;
}

async function mandar(para: string, asunto: string, html: string, remite?: Remitente) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return { ok: false, error: "Falta configurar RESEND_API_KEY" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: remite?.from ?? DE, to: [para], subject: asunto, html,
      ...(remite?.replyTo.length ? { reply_to: remite.replyTo } : {}),
    }),
  });
  if (!res.ok) return { ok: false, error: `Resend respondió ${res.status}: ${await res.text()}` };
  return { ok: true };
}

// Los cobros con saldo de un alumno (o de todos), ya ordenados.
async function cobrosPendientes(cliente = admin, studentId?: string) {
  let q = cliente.from("cobros_vista")
    .select("id, student_id, consecutivo, concepto, monto, pagado, saldo, moneda, vence, situacion, dias_atraso")
    .in("situacion", ["pendiente", "vencido"])
    .order("vence", { ascending: true })
    .limit(2000);
  if (studentId) q = q.eq("student_id", studentId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as Cobro[];
}

async function nombreDe(studentId: string, cliente = admin) {
  const { data } = await cliente.from("profiles").select("full_name, email").eq("id", studentId).maybeSingle();
  return (data?.full_name as string) || (data?.email as string) || "el alumno";
}

// La marca de la academia DEL RECIBO (nombre, color y logo), o null: es la que
// lleva el número, así que es la que firma, aunque el alumno esté en dos.
async function marcaDeAcademia(academiaId: string | null): Promise<Marca | null> {
  if (!academiaId) return null;
  try {
    const { data } = await admin.from("academias").select("nombre, color, logo_path").eq("id", academiaId).maybeSingle();
    const nombre = String(data?.nombre ?? "").trim();
    if (!nombre) return null;
    const logoUrl = data?.logo_path
      ? `${SUPABASE_URL.replace(/\/$/, "")}/storage/v1/object/public/academia-marca/${String(data.logo_path).split("/").map(encodeURIComponent).join("/")}`
      : null;
    return { nombre, color: (data?.color as string) ?? null, logoUrl };
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Cuerpo JSON inválido" }, 400); }

  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const accion = body.action;

  // El número al que se le pide a la familia que mande el comprobante, y los
  // días de cada aviso, salen de `ajustes_academia` y no de una constante:
  // los pone quien coordina. Este `contacto` es el general: cada correo de un
  // alumno usa el de su academia (contactoAl); el general queda para la muestra.
  const contacto = await contactoDeConsultas(admin);
  const parametros = await parametrosAvisos(admin);
  const textos = await textosCorreo(admin);

  // -------------------------------------------------------------- la tanda
  if (accion === "tanda") {
    const { data: esperado } = await admin.rpc("secreto_tanda_cobros");
    if (!esperado || !jwt || jwt !== esperado) {
      return json({ error: "Esta acción solo la dispara el programador de tareas" }, 401);
    }
    const hoy = new Date();
    let cobros: Cobro[];
    try { cobros = await cobrosPendientes(); }
    catch (err) { return json({ error: err instanceof Error ? err.message : String(err) }, 500); }

    // Se agrupa por alumno y se queda con el aviso más urgente que tenga.
    const porAlumno = new Map<string, { tipo: Tipo; disparador: Cobro; cobros: Cobro[] }>();
    for (const c of cobros) {
      const t = tipoDe(c, hoy, parametros);
      const g = porAlumno.get(c.student_id) ?? { tipo: null as unknown as Tipo, disparador: c, cobros: [] };
      g.cobros.push(c);
      if (t && (!g.tipo || URGENCIA[t] > URGENCIA[g.tipo])) { g.tipo = t; g.disparador = c; }
      porAlumno.set(c.student_id, g);
    }

    let mandados = 0, saltados = 0;
    const fallos: string[] = [];
    let hechos = 0;
    for (const [studentId, g] of porAlumno) {
      if (!g.tipo) { saltados += 1; continue; }
      if (hechos >= MAX_POR_TANDA) break;
      const nombre = await nombreDe(studentId);
      const destinos = await destinatariosDe(studentId);
      const contactoAl = await contactoDeConsultas(admin, studentId);
      for (const d of destinos) {
        if (hechos >= MAX_POR_TANDA) break;
        // ¿Ya se le mandó este aviso por este cobro? El índice único de
        // avisos_cobro es lo que de verdad lo impide; esto solo evita el envío.
        const { data: yaFue } = await admin.from("avisos_cobro").select("id")
          .eq("cobro_id", g.disparador.id).eq("tipo", g.tipo).eq("correo", d.email).maybeSingle();
        if (yaFue) { saltados += 1; continue; }

        const remite = await remitenteDe(admin, studentId, DE);
        const html = avisoHtml({ tipo: g.tipo, alumno: nombre, destinatario: d.nombre, cobros: g.cobros, sitio: SITE_URL, contacto: contactoAl,
          textos, firma: firmaDe(remite.marca),
          cabecera: (t, c) => cabeceraCorreo(remite.marca, t, c) });
        const r = await mandar(d.email, asuntoDe(g.tipo, nombre, firmaDe(remite.marca), textos), html, remite);
        hechos += 1;
        if (!r.ok) { fallos.push(`${d.email}: ${r.error}`); continue; }
        // Se apunta DESPUÉS de que Resend lo aceptó: si falla, mañana se
        // reintenta en vez de darlo por mandado.
        await admin.from("avisos_cobro").insert({ cobro_id: g.disparador.id, tipo: g.tipo, correo: d.email });
        mandados += 1;
      }
    }
    return json({ ok: true, mandados, saltados, fallos });
  }

  // ------------------------------------------- los avisos de las cuentas
  // Cobros, versión 2 (mensualidades.html). Qué aviso le toca hoy a cada
  // cuenta lo decide la base (cuentas_para_avisar(), que no devuelve nada si
  // quien administra no encendió los avisos). Un correo por destinatario y
  // por aviso: el índice único de avisos_cuenta lo garantiza, y se apunta
  // DESPUÉS de que Resend lo acepta.
  if (accion === "tanda_cuentas") {
    const { data: esperado } = await admin.rpc("secreto_tanda_cobros");
    if (!esperado || !jwt || jwt !== esperado) {
      return json({ error: "Esta acción solo la dispara el programador de tareas" }, 401);
    }
    const { data: filas, error: errC } = await admin.rpc("cuentas_para_avisar");
    if (errC) return json({ error: errC.message }, 500);
    const { data: aj } = await admin.from("cobros_ajustes").select("sinpe_numero, sinpe_nombre").maybeSingle();
    let mandados = 0, saltados = 0, hechos = 0;
    const fallos: string[] = [];
    for (const f of (filas ?? []) as { cuenta_id: string; tipo: TipoCuenta; activo_hasta: string; apaga_el: string | null;
                                        nombre: string; monto: number; moneda: string; alumnos: string[] }[]) {
      if (!f.tipo || !f.alumnos?.length) { saltados += 1; continue; }
      if (hechos >= MAX_POR_TANDA) break;
      // A quién: lo mismo que los avisos de siempre, por cada alumno de la cuenta, sin repetir correos.
      const destinos = new Map<string, string>();
      for (const a of f.alumnos) for (const d of await destinatariosDe(a)) if (!destinos.has(d.email)) destinos.set(d.email, d.nombre);
      const remite = await remitenteDe(admin, f.alumnos[0], DE);
      // El WhatsApp sale del mismo alumno que el remitente y la marca.
      const contactoAl = await contactoDeConsultas(admin, f.alumnos[0]);
      for (const [email, nombreDest] of destinos) {
        if (hechos >= MAX_POR_TANDA) break;
        const { data: yaFue } = await admin.from("avisos_cuenta").select("id")
          .eq("cuenta_id", f.cuenta_id).eq("tipo", f.tipo).eq("activo_hasta", f.activo_hasta).eq("correo", email).maybeSingle();
        if (yaFue) { saltados += 1; continue; }
        const html = cuentaAvisoHtml({
          tipo: f.tipo, nombre: f.nombre, destinatario: nombreDest, monto: f.monto, moneda: f.moneda,
          hasta: f.activo_hasta, apagaEl: f.apaga_el, sinpe: (aj?.sinpe_numero as string) ?? null,
          sinpeNombre: (aj?.sinpe_nombre as string) ?? null, sitio: SITE_URL, contacto: contactoAl?.texto ?? null,
          cabecera: (t) => cabeceraCorreo(remite.marca, t),
        });
        const r = await mandar(email, asuntoCuenta(f.tipo, f.nombre, firmaDe(remite.marca)), html, remite);
        hechos += 1;
        if (!r.ok) { fallos.push(`${email}: ${r.error}`); continue; }
        await admin.from("avisos_cuenta").insert({ cuenta_id: f.cuenta_id, tipo: f.tipo, activo_hasta: f.activo_hasta, correo: email });
        mandados += 1;
      }
    }
    return json({ ok: true, mandados, saltados, fallos });
  }

  // ------------------------------------------- los recordatorios programados
  // Es "recordar_ahora", pero para más tarde en vez de en el momento: por eso
  // cada uno lleva SU propio tipo (calculado de los cobros pendientes de ESE
  // alumno a ESTA hora, no al programarlo) y respeta `correos` si quien lo
  // programó eligió a mano a quién avisarle.
  if (accion === "tanda_programados") {
    const { data: esperado } = await admin.rpc("secreto_tanda_cobros");
    if (!esperado || !jwt || jwt !== esperado) {
      return json({ error: "Esta acción solo la dispara el programador de tareas" }, 401);
    }

    const { data: pendientes, error: errP } = await admin
      .from("cobros_recordatorios_programados")
      .select("id, student_id, correos")
      .eq("estado", "pendiente")
      .lte("programado_para", new Date().toISOString())
      .order("programado_para", { ascending: true })
      .limit(MAX_POR_TANDA);
    if (errP) return json({ error: errP.message }, 500);

    const hoy = new Date();
    let mandados = 0, sinNada = 0;
    const fallos: string[] = [];

    for (const rec of pendientes ?? []) {
      const marcar = (nota: string) => admin.from("cobros_recordatorios_programados")
        .update({ estado: "enviado", enviado_at: new Date().toISOString(), nota }).eq("id", rec.id);

      let cobrosDelAlumno: Cobro[];
      try { cobrosDelAlumno = await cobrosPendientes(admin, rec.student_id as string); }
      catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        fallos.push(`${rec.id}: ${msg}`);
        await marcar(`No se pudo mandar: ${msg}`);
        continue;
      }

      // Puede que para cuando le toca ya no haya nada pendiente (se pagó
      // antes, o se anuló): no es un fallo, es que ya no hacía falta.
      const tipos = cobrosDelAlumno.map((c) => tipoDe(c, hoy, parametros)).filter((t): t is Tipo => t !== null);
      if (!tipos.length) {
        await marcar("No se mandó nada: ese alumno ya no tenía ningún cobro pendiente a esta hora.");
        sinNada += 1;
        continue;
      }
      let tipo: Tipo = tipos[0];
      for (const t of tipos) if (URGENCIA[t] > URGENCIA[tipo]) tipo = t;
      const disparador = cobrosDelAlumno.find((c) => tipoDe(c, hoy, parametros) === tipo) ?? cobrosDelAlumno[0];

      // `correos` es lo que eligió a mano quien lo programó; sin eso, los
      // mismos destinos de siempre (el fijado a mano, si hay; si no sus
      // encargados; si no, su propia cuenta).
      const correosAMano = Array.isArray(rec.correos) ? (rec.correos as string[]).filter(Boolean) : [];
      const destinos = correosAMano.length
        ? correosAMano.map((email) => ({ nombre: "", email: String(email).toLowerCase() }))
        : await destinatariosDe(rec.student_id as string);
      if (!destinos.length) {
        await marcar("No se mandó nada: ese alumno no tiene ningún correo al que avisarle.");
        sinNada += 1;
        continue;
      }

      const nombre = await nombreDe(rec.student_id as string);
      const contactoAl = await contactoDeConsultas(admin, rec.student_id as string);
      const enviadosA: string[] = [];
      for (const d of destinos) {
        const remite = await remitenteDe(admin, rec.student_id as string, DE);
        const html = avisoHtml({ tipo, alumno: nombre, destinatario: d.nombre, cobros: cobrosDelAlumno, sitio: SITE_URL, contacto: contactoAl,
          textos, firma: firmaDe(remite.marca),
          cabecera: (t, c) => cabeceraCorreo(remite.marca, t, c) });
        const r = await mandar(d.email, asuntoDe(tipo, nombre, firmaDe(remite.marca), textos), html, remite);
        if (!r.ok) { fallos.push(`${rec.id} -> ${d.email}: ${r.error}`); continue; }
        // upsert a mano: si ya había un aviso de este tipo (por la tanda diaria
        // o por «Recordar ahora»), no se manda dos veces el mismo día por dos
        // caminos distintos.
        await admin.from("avisos_cobro")
          .upsert({ cobro_id: disparador.id, tipo, correo: d.email }, { onConflict: "cobro_id,tipo,correo" });
        enviadosA.push(d.email);
      }

      if (enviadosA.length) {
        await marcar(`Mandado a: ${enviadosA.join(", ")}`);
        mandados += 1;
      } else {
        await marcar(`No se pudo mandar: ${fallos[fallos.length - 1] || "error desconocido"}`);
      }
    }
    return json({ ok: true, mandados, sinNada, fallos });
  }

  // --------------------------------------------- lo que pide una persona
  if (!jwt) return json({ error: "Falta token de autorización" }, 401);
  // Este cliente lleva el JWT de quien llama: TODO lo que lea pasa por la RLS.
  const comoQuienLlama = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: userData, error: userError } = await comoQuienLlama.auth.getUser(jwt);
  if (userError || !userData?.user) return json({ error: "Token inválido" }, 401);

  // ------------------------------------------------------------ el recibo
  // Lo puede ver quien la RLS de recibos_vista deje: quien coordina a ese
  // alumno y el propio alumno (su «Mis pagos»). Mandarlo, solo quien corrige.
  if (accion === "recibo_ver" || accion === "recibo_enviar") {
    const reciboId = typeof body.recibo_id === "string" ? body.recibo_id : "";
    if (!reciboId) return json({ error: "Falta el recibo" }, 400);
    const { data: rec } = await comoQuienLlama.from("recibos_vista").select("*").eq("id", reciboId).maybeSingle();
    if (!rec) return json({ error: "Ese recibo no existe o no es tuyo" }, 404);

    const nombre = await nombreDe(rec.student_id as string, comoQuienLlama);
    const marca = await marcaDeAcademia(rec.academia_id as string | null);
    const firma = firmaDe(marca);
    const datos = {
      numero: rec.numero as string, fecha: rec.fecha as string, alumno: nombre,
      metodo: rec.metodo as string, referencia: rec.referencia as string | null, nota: rec.nota as string | null,
      moneda: (rec.moneda as string) || "CRC",
      lineas: ((rec.detalle as { concepto: string; consecutivo: string; monto: number }[]) || []),
      anulado: rec.estado === "anulado", anuladoMotivo: rec.anulado_motivo as string | null,
      firma, sitio: SITE_URL, cabecera: (t: string, c?: string) => cabeceraCorreo(marca, t, c),
    };

    const { data: corrige } = await comoQuienLlama.rpc("puedo_corregir_cobros", { p_alumno: rec.student_id });
    if (accion === "recibo_ver") {
      // A dónde saldría, solo para quien lo puede mandar: al alumno no se le
      // enseñan los correos de su familia.
      const correos = corrige === true ? (await destinatariosDe(rec.student_id as string)).map((d) => d.email) : undefined;
      return json({ ok: true, numero: rec.numero, asunto: asuntoRecibo(rec.numero as string, nombre, firma),
                    html: reciboHtml(datos), correos });
    }

    if (corrige !== true) {
      return json({ error: "El recibo lo manda quien supervisa la academia, después de revisarlo." }, 403);
    }
    if (rec.estado === "anulado") return json({ error: "Ese recibo está anulado: no se manda." }, 400);
    const pedidos = Array.isArray(body.correos) ? (body.correos as unknown[]).map((c) => String(c).trim().toLowerCase()).filter(Boolean) : [];
    if (pedidos.some((c) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) || esCorreoInterno(c))) {
      return json({ error: "Alguno de esos correos no sirve para mandar el recibo." }, 400);
    }
    const destinos = pedidos.length
      ? pedidos.map((email) => ({ nombre: "", email }))
      : await destinatariosDe(rec.student_id as string);
    if (!destinos.length) return json({ error: "Ese alumno no tiene ningún correo al que mandarle el recibo" }, 400);

    const remite = await remitenteDe(admin, rec.student_id as string, DE);
    // El nombre de quien manda es el de la academia DEL RECIBO, que puede no
    // ser la única del alumno.
    if (marca) {
      const direccion = (DE.match(/<([^>]+)>/)?.[1] ?? DE).trim();
      remite.from = `${marca.nombre.replace(/["<>\r\n]/g, "").slice(0, 80).trim()} <${direccion}>`;
    }
    const enviados: string[] = [];
    const fallos: string[] = [];
    for (const d of destinos) {
      const r = await mandar(d.email, asuntoRecibo(rec.numero as string, nombre, firma),
        reciboHtml({ ...datos, destinatario: d.nombre }), remite);
      if (r.ok) enviados.push(d.email); else fallos.push(`${d.email}: ${r.error}`);
    }
    if (!enviados.length) return json({ error: fallos.join(" | ") || "No se pudo mandar" }, 502);
    const antes = Array.isArray(rec.enviado_a) ? rec.enviado_a as string[] : [];
    await admin.from("recibos").update({
      entrega: "correo", enviado_at: new Date().toISOString(), enviado_a: [...new Set([...antes, ...enviados])],
    }).eq("id", reciboId);
    return json({ ok: true, correos: enviados, fallos });
  }

  // Ver a dónde sale el aviso y mandarlo es de coordinación. Que la RLS de
  // cobros_vista devuelva filas no alcanza: al alumno le devuelve SUS cobros, y
  // con eso veía los correos de sus encargados y podía mandarle a su familia
  // avisos de morosidad cuantas veces quisiera. Misma regla que correos-alumno.
  const { data: coordina } = await comoQuienLlama.rpc("coordinador_puede", { p_funcion: "cobros" });
  if (coordina !== true) return json({ error: "Los cobros no están entre tus funciones de coordinación" }, 403);

  // Cómo queda el correo con los textos que quien coordina está escribiendo,
  // ANTES de guardarlos: sobre un cobro de ejemplo, no el de nadie, así que no
  // hace falta elegir un alumno con deudas para verlo. Es el mismo avisoHtml()
  // que sale de verdad; una vista previa armada aparte en la página se iría
  // separando del correo.
  if (accion === "muestra") {
    const tipo: Tipo = TIPOS.includes(body.tipo as Tipo) ? body.tipo as Tipo : "proximo";
    const pedidos = (body.textos && typeof body.textos === "object" ? body.textos : {}) as Textos;
    const alumno = "María Pérez";
    // El día del ejemplo, contado desde hoy en Costa Rica.
    const vence = diaCR(new Date(Date.now() + (tipo === "proximo" ? 2 : tipo === "vencido" ? -3 : -20) * 86400000));
    const atraso = tipo === "proximo" ? 0 : tipo === "vencido" ? 3 : 20;
    const ejemplo = [{ consecutivo: "AI-0000-000000", concepto: "Mensualidad (ejemplo)", monto: 25000, pagado: 0,
      saldo: 25000, moneda: "CRC", vence, situacion: atraso ? "vencido" : "pendiente", dias_atraso: atraso }];
    return json({
      ok: true, de_fabrica: DE_FABRICA,
      asunto: asuntoDe(tipo, alumno, firmaDe(null), pedidos),
      html: avisoHtml({ tipo, alumno, destinatario: "Ana Pérez", cobros: ejemplo, sitio: SITE_URL, contacto,
        textos: pedidos, firma: firmaDe(null), cabecera: (t, c) => cabeceraCorreo(null, t, c) }),
    });
  }

  const studentId = typeof body.student_id === "string" ? body.student_id : "";
  if (!studentId) return json({ error: "student_id es requerido" }, 400);

  let cobros: Cobro[];
  try { cobros = await cobrosPendientes(comoQuienLlama, studentId); }
  catch { return json({ error: "No se pudieron leer los cobros de ese alumno" }, 403); }
  if (!cobros.length) return json({ error: "Ese alumno no tiene nada pendiente" }, 400);

  const hoy = new Date();
  let tipo: Tipo = "proximo";
  for (const c of cobros) {
    const t = tipoDe(c, hoy, parametros);
    if (t && URGENCIA[t] > URGENCIA[tipo]) tipo = t;
  }
  const nombre = await nombreDe(studentId, comoQuienLlama);
  // El WhatsApp de la academia de este alumno: se pide DESPUÉS de comprobar,
  // con la sesión de quien llama, que puede ver sus cobros.
  const contactoAl = await contactoDeConsultas(admin, studentId);

  if (accion === "vista_previa") {
    // A dónde SALDRÍA, para que quien lo está por mandar lo vea antes y no
    // después: es el mismo dato que hace falta para corregirlo si está mal.
    const destinos = await destinatariosDe(studentId);
    const remitePrevia = await remitenteDe(admin, studentId, DE);
    return json({
      ok: true, alumno: nombre,
      correos: destinos.map((d) => d.email),
      html: avisoHtml({ tipo, alumno: nombre, destinatario: "", cobros, sitio: SITE_URL, contacto: contactoAl,
        textos, firma: firmaDe(remitePrevia.marca),
        cabecera: (t, c) => cabeceraCorreo(remitePrevia.marca, t, c) }),
    });
  }

  if (accion === "recordar_ahora") {
    const destinos = await destinatariosDe(studentId);
    if (!destinos.length) return json({ error: "Ese alumno no tiene ningún correo al que avisarle" }, 400);
    const disparador = cobros.find((c) => tipoDe(c, hoy, parametros) === tipo) ?? cobros[0];
    let mandados = 0;
    const fallos: string[] = [];
    for (const d of destinos) {
      const remite = await remitenteDe(admin, studentId, DE);
      const html = avisoHtml({ tipo, alumno: nombre, destinatario: d.nombre, cobros, sitio: SITE_URL, contacto: contactoAl,
        textos, firma: firmaDe(remite.marca),
        cabecera: (t, c) => cabeceraCorreo(remite.marca, t, c) });
      const r = await mandar(d.email, asuntoDe(tipo, nombre, firmaDe(remite.marca), textos), html, remite);
      if (!r.ok) { fallos.push(`${d.email}: ${r.error}`); continue; }
      // upsert a mano: si ya había un aviso de este tipo, no se duplica la fila.
      await admin.from("avisos_cobro")
        .upsert({ cobro_id: disparador.id, tipo, correo: d.email }, { onConflict: "cobro_id,tipo,correo" });
      mandados += 1;
    }
    if (!mandados) return json({ error: fallos.join(" | ") || "No se pudo mandar" }, 502);
    return json({ ok: true, mandados, correos: destinos.map((d) => d.email), fallos });
  }

  return json({ error: "Acción desconocida" }, 400);
});
