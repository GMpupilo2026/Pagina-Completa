// Edge Function: jdn-2027-diario
//
// Pone al día, cada hora de 8 a. m. a 5 p. m. de Costa Rica, a los confirmados
// de 2027 de la «Proyección JDN por comité» (jdn-proyeccion.html): lee el
// informe de inscripciones de ajedrez de la eliminatoria 2027 del visor de
// reportes del ICODER y deja en jdn_trayectoria el comité, la categoría y el
// estado de 2027 de cada atleta. Ver «Los confirmados 2027 se ponen al día
// solos» en docs/decisiones/juegos-y-torneos.md.
//
// - Quien ya estaba: si cambió el comité, la categoría o el estado, se cambia.
// - Quien es nuevo: se agrega con su nombre y su nacimiento, y con su código
//   FIDE y su Elo nacional y FIDE si la lista nacional
//   (ajedrezcostarica.com) trae a UNA sola persona que sea él (esElMismo()
//   en cambios.ts: mismos apellidos y el primer nombre o su inicial).
// - Los confirmados que siguen sin Elo (quien se inscribió en esta revisión
//   y, en la de las 8 a. m., todos los demás) se vuelven a buscar en la lista
//   nacional con la misma regla: la lista cambia y un nombre se escribe de
//   muchas formas.
// - Quien ya no sale: se le quita la inscripción de 2027 (no se borra: sigue
//   con lo de 2025 y 2026). Salvo que el informe traiga muchos menos atletas
//   de los que había: ver planear() en cambios.ts.
// - Cada corrida deja su fila en jdn_actualizaciones (lo nuevo, lo cambiado,
//   lo quitado o el error), que la página muestra.
// - Si hay inscritos nuevos, le escribe a quien administra (cada cuenta con
//   is_admin, como alerta-base) la lista. Una hora sin inscritos nuevos no
//   escribe; un error o un informe corto, solo en la revisión de las 5 p. m.
//
// El informe sale de la API del visor (Telerik Reporting) que usa la página
// del ICODER: se piden los parámetros (la edición «ICODER 2027», ajedrez, la
// etapa eliminatoria y todas las agrupaciones), se arma el informe y se baja
// en CSV, en memoria. Nada se guarda fuera de la base.
//
// verify_jwt en FALSE porque la llama la base (pg_cron jdn-2027-diario,
// public.disparar_jdn_2027()), sin sesión de persona; a cambio exige el
// secreto `jdn_2027_secreto` de la bóveda, que vuelve a leer con la service
// role.

import { createClient } from "npm:@supabase/supabase-js@2";
import { atletasDelInforme, aviso, elegirFila, esCodigoFide, leerCsv, normalizar, planear } from "./cambios.ts";
import { busquedasPorNombre, leerListaNacional } from "./ajedrezcostarica.ts";
import { cabeceraCorreo } from "./marca-correo.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const REPORTES = "https://deportereports.azurewebsites.net/api/reports";
const INFORME = "InscriptionIBasic.trdp";
const AJEDREZ = "8b82b3e6-6b0f-a42d-930b-3a0315cf2af4";
const ELIMINATORIA = 1;
const NACIONAL = "https://ajedrezcostarica.com/es/national-rating";
const DE = "Ajedrez Integral <informes@ajedrez-integral.com>";
const PAGINA = "https://ajedrez-integral.com/jdn-proyeccion.html";
const CORREO = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

const escapar = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

// La última revisión del día: la de las 5 p. m. de Costa Rica (23:00 UTC).
const esLaUltima = () => new Date().getUTCHours() === 23;

/* El aviso a quien administra: solo si hay inscritos nuevos (o, en la última
   revisión del día, si falló o el informe vino corto); aviso() devuelve null
   si no. Un correo que no sale no deshace la puesta al día: se anota en la
   respuesta y listo. */
async function avisar(resumen: Record<string, unknown>) {
  const a = aviso(resumen, esLaUltima());
  if (!a) return "sin inscritos nuevos: no se escribió";
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return "falta RESEND_API_KEY";
  const { data: admins, error } = await admin.from("profiles").select("email").eq("is_admin", true);
  if (error) return "no se leyó a quién escribir: " + error.message;
  const para = [...new Set((admins ?? []).map((x: { email: string | null }) => (x.email ?? "").trim()).filter((e) => CORREO.test(e)))];
  if (!para.length) return "no hay a quién escribir";
  const cuerpo = a.secciones.map((s: { titulo: string; lineas: string[] }) =>
    `<h2 style="font:bold 16px Arial,sans-serif;color:#102a43;margin:20px 0 6px">${escapar(s.titulo)}</h2>` +
    `<ul style="font:14px Arial,sans-serif;color:#243b53;margin:0;padding-left:20px">${s.lineas.map((l) => `<li style="margin:4px 0">${escapar(l)}</li>`).join("")}</ul>`).join("");
  const html = `<div style="max-width:600px;margin:0 auto">${cabeceraCorreo(null, "Confirmados JDN 2027")}` +
    `<div style="padding:16px 20px">${cuerpo}` +
    `<p style="font:14px Arial,sans-serif;color:#243b53;margin-top:24px"><a href="${PAGINA}" style="color:#102a43">Abrir la Proyección JDN</a></p>` +
    `<p style="font:12px Arial,sans-serif;color:#627d98">Se revisa sola cada hora de 8 a. m. a 5 p. m. con el informe de inscripciones del ICODER. Este correo llega solo cuando hay inscritos nuevos.</p></div></div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: DE, to: para, subject: a.asunto, html }),
  });
  return res.ok ? `avisado a ${para.length}` : `Resend contestó ${res.status}`;
}

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

async function pedir(url: string, cuerpo?: unknown) {
  const res = await fetch(url, {
    method: cuerpo === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`El visor de reportes contestó ${res.status} a ${url.replace(REPORTES, "")}`);
  return res;
}

// El informe completo en CSV.
async function bajarInforme(): Promise<string> {
  const cliente = await (await pedir(REPORTES + "/clients", {})).json();
  const base = REPORTES + "/clients/" + cliente.clientId;
  const parametros = async (valores: Record<string, unknown>) =>
    (await pedir(base + "/parameters", { report: INFORME, parameterValues: valores })).json();
  // La primera pregunta va sin valores. Hasta el 15/12/2026 se mandaba
  // PSportsGroupId: "", y desde ese día el visor contesta 500 («Conversion
  // failed … to uniqueidentifier»): el ICODER cambió ese parámetro a un id.
  let p = await parametros({});
  const ediciones = (p.find((x: { id: string }) => x.id === "EditionId")?.availableValues ?? []) as Array<{ name: string; value: unknown }>;
  const edicion = ediciones.find((v) => /ICODER 2027/.test(v.name));
  if (!edicion) throw new Error("El visor ya no ofrece la edición «ICODER 2027»");
  const valores = { EditionId: edicion.value, SportId: [AJEDREZ], PhaseId: ELIMINATORIA };
  p = await parametros(valores);
  const grupos = ((p.find((x: { id: string }) => x.id === "SportGroupId")?.availableValues ?? []) as Array<{ value: unknown }>).map((v) => v.value);
  if (!grupos.length) throw new Error("El visor no devolvió ninguna agrupación para ajedrez 2027");
  const instancia = await (await pedir(base + "/instances", { report: INFORME, parameterValues: { ...valores, SportGroupId: grupos, SexId: [0, 1], AcreditationId: 2 } })).json();
  const doc = await (await pedir(`${base}/instances/${instancia.instanceId}/documents`, { format: "CSV", deviceInfo: {} })).json();
  for (let i = 0; i < 60; i++) {
    const info = await (await pedir(`${base}/instances/${instancia.instanceId}/documents/${doc.documentId}/info`)).json();
    if (info.documentReady) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return await (await pedir(`${base}/instances/${instancia.instanceId}/documents/${doc.documentId}`)).text();
}

type Fila = { identificacion: string; nombre: string; nacimiento: string | null; comite_2025: string | null; comite_2026: string | null; comite_2027: string | null; categoria_2027: string | null; estado_2027: string | null };

async function leerBase(): Promise<Fila[]> {
  const filas: Fila[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await admin.from("jdn_trayectoria")
      .select("identificacion,nombre,nacimiento,comite_2025,comite_2026,comite_2027,categoria_2027,estado_2027")
      .order("identificacion").range(desde, desde + 999);
    if (error) throw error;
    filas.push(...(data as Fila[]));
    if (!data || data.length < 1000) return filas;
  }
}

/* El Elo de una persona: en la lista nacional, buscando por sus apellidos
   (las dos últimas palabras del nombre del ICODER) y luego por el primero, la
   fila que sea ella según esElMismo(). Si no hay una sola, se queda sin Elo:
   nunca se adivina. */
async function eloDe(nombre: string) {
  const palabras = normalizar(nombre).split(" ").filter(Boolean);
  if (palabras.length < 2) return null;
  const apellidos = palabras.slice(-2).join(" ");
  for (const q of busquedasPorNombre(apellidos)) {
    try {
      const res = await fetch(`${NACIONAL}?name=${encodeURIComponent(q)}`, {
        headers: { "User-Agent": "AjedrezIntegral/1.0 (+https://ajedrez-integral.com)", "Accept": "text/html" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) return null;
      const fila = elegirFila(nombre, leerListaNacional(await res.text()));
      if (fila) return fila;
    } catch {
      return null;
    }
  }
  return null;
}

// La primera revisión del día: la de las 8 a. m. de Costa Rica (14:00 UTC).
const esLaPrimera = () => new Date().getUTCHours() === 14;
const TIEMPO_ELOS_MS = 60_000;   // la función tiene ~150 s; el informe ya gastó parte

/* Vuelve a buscar el Elo de los confirmados que no lo tienen: los que se
   inscribieron en esta revisión y, en la de las 8 a. m., todos. Devuelve a
   quién se le encontró. Con techo de tiempo: lo que no alcance, mañana. */
async function reintentarElos(soloEstos: Set<string> | null) {
  const { data, error } = await admin.from("jdn_trayectoria")
    .select("identificacion,nombre,fide_id").not("comite_2027", "is", null).is("elo_nacional", null).limit(200);
  if (error || !data) return [];
  const lista = mesDeLista(), hasta = Date.now() + TIEMPO_ELOS_MS, hallados = [];
  for (const p of data as Array<{ identificacion: string; nombre: string; fide_id: string | null }>) {
    if (soloEstos && !soloEstos.has(p.identificacion)) continue;
    if (Date.now() > hasta) break;
    const f = await eloDe(p.nombre);
    if (!f || !f.nacional) continue;
    const { error: e } = await admin.from("jdn_trayectoria").update({
      elo_nacional: f.nacional, fide_estandar: f.fideEstandar ?? null, elo_lista: lista,
      fide_id: p.fide_id ?? (esCodigoFide(f.fideId) ? f.fideId : null),
    }).eq("identificacion", p.identificacion).is("elo_nacional", null);
    if (!e) hallados.push({ nombre: p.nombre, elo: f.nacional });
  }
  return hallados;
}

// «noviembre de 2026», el mes de la lista, en hora de Costa Rica.
const mesDeLista = () => new Intl.DateTimeFormat("es-CR", { month: "long", year: "numeric", timeZone: "America/Costa_Rica" }).format(new Date());

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const secreto = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: esperado } = await admin.rpc("secreto_jdn_2027");
  if (!esperado || !secreto || secreto !== esperado) return json({ error: "Esta puesta al día solo la dispara la base" }, 401);

  const registro = async (fila: Record<string, unknown>) => { await admin.from("jdn_actualizaciones").insert(fila); };
  try {
    const informe = atletasDelInforme(leerCsv(await bajarInforme()));
    if (!informe.length) throw new Error("El informe no trajo ningún atleta (¿cambió su formato?): no se tocó nada");
    const base = await leerBase();
    const conocidos = [...new Set(base.flatMap((b) => [b.comite_2025, b.comite_2026, b.comite_2027]).filter(Boolean) as string[])];
    const plan = planear({ informe, base, comitesConocidos: conocidos });

    for (const c of plan.actualizar) {
      const { error } = await admin.from("jdn_trayectoria")
        .update({ comite_2027: c.comite_2027, categoria_2027: c.categoria_2027, estado_2027: c.estado_2027 })
        .eq("identificacion", c.identificacion);
      if (error) throw error;
    }
    const lista = mesDeLista();
    const nuevos = [];
    for (const n of plan.nuevos) {
      const elo = await eloDe(n.nombre);
      const fila = { ...n, fide_id: elo && esCodigoFide(elo.fideId) ? elo.fideId : null, elo_nacional: elo?.nacional ?? null, fide_estandar: elo?.fideEstandar ?? null, elo_lista: elo ? lista : null };
      const { error } = await admin.from("jdn_trayectoria").insert(fila);
      if (error) throw error;
      nuevos.push({ nombre: n.nombre, comite: n.comite_2027, categoria: n.categoria_2027, elo: fila.elo_nacional });
    }
    for (const q of plan.quitar) {
      const { error } = await admin.from("jdn_trayectoria")
        .update({ comite_2027: null, categoria_2027: null, estado_2027: null })
        .eq("identificacion", q.identificacion);
      if (error) throw error;
    }
    // Quien se inscribió en esta revisión y ya estaba en la herramienta (los
    // nuevos ya se buscaron arriba); a las 8 a. m., todos los que no tienen Elo.
    const inscritos = new Set(plan.actualizar.filter((c) => !c.antes.comite).map((c) => c.identificacion));
    const elos = esLaPrimera() ? await reintentarElos(null) : inscritos.size ? await reintentarElos(inscritos) : [];
    const resumen = {
      atletas: informe.length,
      nuevos,
      cambios: plan.actualizar.map((c) => ({ nombre: c.nombre, antes: c.antes, ahora: { comite: c.comite_2027, categoria: c.categoria_2027, estado: c.estado_2027 } })),
      quitados: plan.quitar.map((q) => ({ nombre: q.nombre, comite: q.comite })),
      sin_quitar: plan.sinQuitar,
    };
    await registro(resumen);
    const correo = await avisar(resumen).catch((e) => "no se avisó: " + (e instanceof Error ? e.message : String(e)));
    return json({ ok: true, ...resumen, elos, correo });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await registro({ error: error.slice(0, 1000) });
    await avisar({ error }).catch(() => { /* el error ya quedó en la bitácora */ });
    return json({ ok: false, error }, 500);
  }
});
