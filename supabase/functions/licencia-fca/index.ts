// Edge Function: licencia-fca (verify_jwt en false)
//
// Pedido del dueño (1/12/2026): saber si una persona tiene la licencia de la
// Federación Costarricense de Ajedrez al día. La Federación lo publica en su
// lista oficial (fcacostarica.com/sistema/EloCR_CSV.php, columna ACTIVO), que
// el navegador no puede leer directo (no manda CORS). Esta función la baja,
// la guarda en memoria una hora y contesta, por ID FIDE, si está activa.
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
// Ver «La licencia de la Federación» en docs/decisiones/juegos-y-torneos.md.

import { fechaDe, leerLista, type Licencia } from "./lista.ts";

const SITE_URL = "https://ajedrez-integral.com";
const LISTA = "https://fcacostarica.com/sistema/EloCR_CSV.php";
const MAX_IDS = 400;               // techo de cordura por pedido
const VIGENCIA = 60 * 60 * 1000;   // una hora en memoria
const TOLERANCIA = 24 * VIGENCIA;  // si la Federación no contesta, la de hasta un día antes

const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_URL,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

let guardada: { en: number; mapa: Map<string, Licencia>; fecha: string | null } | null = null;

async function lista() {
  if (guardada && Date.now() - guardada.en < VIGENCIA) return guardada;
  try {
    const res = await fetch(LISTA, {
      headers: { "User-Agent": "AjedrezIntegral/1.0 (+https://ajedrez-integral.com)", "Accept": "text/csv,*/*" },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) {
      const mapa = leerLista(await res.text());
      if (mapa) guardada = { en: Date.now(), mapa, fecha: fechaDe(res.headers.get("content-disposition")) };
    }
  } catch { /* queda la anterior, si hay */ }
  return guardada && Date.now() - guardada.en < TOLERANCIA ? guardada : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "Método no permitido" }, 405);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ ok: false, error: "Cuerpo JSON inválido" }, 400); }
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
