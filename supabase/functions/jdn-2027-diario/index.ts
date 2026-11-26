// Edge Function: jdn-2027-diario
//
// Pone al día, todos los días a las 5 p. m. de Costa Rica, a los confirmados
// de 2027 de la «Proyección JDN por comité» (jdn-proyeccion.html): lee el
// informe de inscripciones de ajedrez de la eliminatoria 2027 del visor de
// reportes del ICODER y deja en jdn_trayectoria el comité, la categoría y el
// estado de 2027 de cada atleta. Ver «Los confirmados 2027 se ponen al día
// solos» en docs/decisiones/juegos-y-torneos.md.
//
// - Quien ya estaba: si cambió el comité, la categoría o el estado, se cambia.
// - Quien es nuevo: se agrega con su nombre y su nacimiento, y con su código
//   FIDE y su Elo nacional y FIDE si la lista nacional
//   (ajedrezcostarica.com) trae a UNA sola persona con ese mismo nombre.
// - Quien ya no sale: se le quita la inscripción de 2027 (no se borra: sigue
//   con lo de 2025 y 2026). Salvo que el informe traiga muchos menos atletas
//   de los que había: ver planear() en cambios.ts.
// - Cada corrida deja su fila en jdn_actualizaciones (lo nuevo, lo cambiado,
//   lo quitado o el error), que la página muestra.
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
import { atletasDelInforme, leerCsv, normalizar, planear } from "./cambios.ts";
import { busquedasPorNombre, leerListaNacional } from "./ajedrezcostarica.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const REPORTES = "https://deportereports.azurewebsites.net/api/reports";
const INFORME = "InscriptionIBasic.trdp";
const AJEDREZ = "8b82b3e6-6b0f-a42d-930b-3a0315cf2af4";
const ELIMINATORIA = 1;
const NACIONAL = "https://ajedrezcostarica.com/es/national-rating";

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
  let p = await parametros({ PSportsGroupId: "" });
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

/* El Elo de alguien nuevo: en la lista nacional, por sus apellidos (las dos
   últimas palabras del nombre del ICODER), la fila con exactamente las mismas
   palabras. Si no hay una sola, se queda sin Elo: nunca se adivina. */
async function eloDe(nombre: string) {
  const palabras = normalizar(nombre).split(" ").filter(Boolean);
  if (palabras.length < 2) return null;
  const apellidos = palabras.slice(-2).join(" ");
  const iguales = (n: string) => {
    const w = normalizar(n).split(" ").filter(Boolean);
    return w.length === palabras.length && w.every((x) => palabras.includes(x));
  };
  for (const q of busquedasPorNombre(apellidos)) {
    try {
      const res = await fetch(`${NACIONAL}?name=${encodeURIComponent(q)}`, {
        headers: { "User-Agent": "AjedrezIntegral/1.0 (+https://ajedrez-integral.com)", "Accept": "text/html" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) return null;
      const filas = leerListaNacional(await res.text()).filter((f) => iguales(f.nombre));
      if (filas.length === 1) return filas[0];
      if (filas.length > 1) return null;
    } catch {
      return null;
    }
  }
  return null;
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
      const fila = { ...n, fide_id: elo?.fideId ?? null, elo_nacional: elo?.nacional ?? null, fide_estandar: elo?.fideEstandar ?? null, elo_lista: elo ? lista : null };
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
    const resumen = {
      atletas: informe.length,
      nuevos,
      cambios: plan.actualizar.map((c) => ({ nombre: c.nombre, antes: c.antes, ahora: { comite: c.comite_2027, categoria: c.categoria_2027, estado: c.estado_2027 } })),
      quitados: plan.quitar.map((q) => ({ nombre: q.nombre, comite: q.comite })),
      sin_quitar: plan.sinQuitar,
    };
    await registro(resumen);
    return json({ ok: true, ...resumen });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await registro({ error: error.slice(0, 1000) });
    return json({ ok: false, error }, 500);
  }
});
