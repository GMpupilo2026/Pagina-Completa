// Edge Function: licencia-fca (verify_jwt en false)
//
// Pedido del dueño (1/12/2026): saber si una persona tiene la licencia de la
// Federación Costarricense de Ajedrez al día. La Federación lo publica en su
// lista oficial (fcacostarica.com/sistema/EloCR_CSV.php, columna ACTIVO), que
// el navegador no puede leer directo (no manda CORS). Esta función la baja,
// la guarda en memoria una hora y contesta, por ID FIDE, si está activa.
// Con cada uno va también su Elo nacional y su factor K (columnas RATING y
// FACTOR_K de la misma lista), que usa la lista para el pareo del
// Metropolitano (pedido del dueño, 6/12/2026; ver «La lista para el pareo»).
//
// Se manda SOLO una lista de ID FIDE (dato público) y se contesta lo que la
// Federación ya publica: nada de nombres, documentos ni cuentas, y no se guarda
// nada de qué se preguntó. Por eso no lleva freno por IP: por más que la
// llamen, a fcacostarica.com se le pide la lista como mucho una vez por hora
// en cada instancia.
//
// La lista la pone al día la Federación cuando quiere: quien acaba de pagar
// puede seguir «no activo» unos días. Las páginas lo dicen.
//
// Cada lista nueva se guarda también en la base (public.fca_licencias_cargar,
// con la clave de servicio): con ella cobra metropolitano_inscribir() la
// licencia de un torneo y la lee el formulario (pedido del dueño, 1/12/2026).
// Una tarea programada (pg_cron «licencia-fca») manda {"sincronizar": true}
// para que la base no se quede con una lista vieja; ese pedido baja la lista
// aunque la de memoria sea reciente, pero no más de una vez cada 10 minutos.
//
// Ver «La licencia de la Federación» en docs/decisiones/juegos-y-torneos.md.

import { createClient } from "npm:@supabase/supabase-js@2";
import { fechaDe, leerLista, type Licencia } from "./lista.ts";

const SITE_URL = "https://ajedrez-integral.com";
const LISTA = "https://fcacostarica.com/sistema/EloCR_CSV.php";
const MAX_IDS = 400;               // techo de cordura por pedido
const VIGENCIA = 60 * 60 * 1000;   // una hora en memoria
const TOLERANCIA = 24 * VIGENCIA;  // si la Federación no contesta, la de hasta un día antes
const MIN_SINCRONIZAR = 10 * 60 * 1000;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_URL,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

let guardada: { en: number; mapa: Map<string, Licencia>; fecha: string | null } | null = null;

// La lista nueva, a la base: [[fide_id, activo, carnet], ...]. Si falla, se sigue contestando igual.
async function guardarEnLaBase(mapa: Map<string, Licencia>, fecha: string | null): Promise<number | null> {
  const filas = [...mapa].map(([id, x]) => [id, x.activo, x.carnet]);
  const { data, error } = await admin.rpc("fca_licencias_cargar", { p_fecha: fecha, p_filas: filas });
  return error ? null : Number(data);
}
let cargadaEnLaBase: number | null = null;

async function lista(forzar = false) {
  if (guardada && Date.now() - guardada.en < (forzar ? MIN_SINCRONIZAR : VIGENCIA)) return guardada;
  try {
    const res = await fetch(LISTA, {
      headers: { "User-Agent": "AjedrezIntegral/1.0 (+https://ajedrez-integral.com)", "Accept": "text/csv,*/*" },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) {
      const mapa = leerLista(await res.text());
      if (mapa) {
        guardada = { en: Date.now(), mapa, fecha: fechaDe(res.headers.get("content-disposition")) };
        cargadaEnLaBase = await guardarEnLaBase(mapa, guardada.fecha);
      }
    }
  } catch { /* queda la anterior, si hay */ }
  return guardada && Date.now() - guardada.en < TOLERANCIA ? guardada : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "Método no permitido" }, 405);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ ok: false, error: "Cuerpo JSON inválido" }, 400); }
  if (body.sincronizar === true) {
    const l = await lista(true);
    return l ? json({ ok: true, fecha: l.fecha, jugadores: l.mapa.size, en_la_base: cargadaEnLaBase }) : json({ ok: false, error: "La lista de la Federación no contestó." }, 502);
  }
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : [])
    .map((x) => String(x ?? "").replace(/\D+/g, "").replace(/^0+/, "")).filter((x) => x.length >= 3 && x.length <= 12))];
  if (!ids.length) return json({ ok: false, error: "Manda al menos un ID FIDE." }, 400);
  if (ids.length > MAX_IDS) return json({ ok: false, error: `No se pueden consultar más de ${MAX_IDS} a la vez.` }, 400);

  const l = await lista();
  if (!l) return json({ ok: false, error: "La lista de la Federación no contestó. Intenta de nuevo más tarde." }, 502);
  // Quien no está en la lista no va en «licencias»: la página dice que no aparece.
  const licencias: Record<string, Licencia> = {};
  for (const id of ids) { const x = l.mapa.get(id); if (x) licencias[id] = x; }
  return json({ ok: true, fecha: l.fecha, licencias });
});
