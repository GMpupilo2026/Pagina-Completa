// Edge Function: fide-lista-zip (verify_jwt en false)
//
// Pasa tal cual el archivo de la lista completa de FIDE
// (https://ratings.fide.com/download/players_list.zip, ~45 MB) a
// herramientas/fide-lista-cargar.js, que lo carga en la base una vez al mes.
//
// Por qué existe: ratings.fide.com no le contesta a algunas máquinas de la
// nube. El 5/12/2026 la carga desde GitHub (.github/workflows/fide-lista.yml)
// se quedó sin conexión en los 6 intentos («fetch failed» a los 10 s, cinco
// minutos seguidos), mientras desde Costa Rica contestaba en menos de un
// segundo y desde la región us-west-2 de Supabase también (la que ya usa el
// buscador de FIDE, ver «El buscador de FIDE prueba varias regiones»). El
// cargador prueba primero directo y, si FIDE no contesta, pide el archivo por
// aquí con ?forceFunctionRegion=us-west-2.
//
// No guarda nada ni lee la base: solo pide el archivo y lo pasa mientras llega
// (no lo tiene entero en memoria). Para no ser un proxy abierto que cualquiera
// usa para bajar 45 MB a nuestra cuenta, contesta solo a quien trae una clave
// de administración de Supabase con permiso sobre ESTE proyecto (la del
// secreto SUPABASE_TOKEN_BASE del cargador): se comprueba con un `select 1`
// por la API de administración. No es un JWT, por eso verify_jwt va en false.
//
// Ver «La lista de FIDE en la base» en docs/decisiones/juegos-y-torneos.md.

const LISTA = "https://ratings.fide.com/download/players_list.zip";
const PROYECTO = (Deno.env.get("SUPABASE_URL") ?? "").match(/^https:\/\/([a-z0-9]+)\./)?.[1] ?? "";

const texto = (cuerpo: string, status: number) =>
  new Response(cuerpo, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

// ¿La clave sirve para la base de este proyecto? Un select 1 por la API de administración.
async function claveValida(clave: string): Promise<boolean> {
  if (!PROYECTO || !/^sbp_[A-Za-z0-9_]+$/.test(clave)) return false;
  try {
    const r = await fetch("https://api.supabase.com/v1/projects/" + PROYECTO + "/database/query", {
      method: "POST",
      headers: { Authorization: "Bearer " + clave, "Content-Type": "application/json" },
      body: JSON.stringify({ query: "select 1" }),
      signal: AbortSignal.timeout(15_000),
    });
    await r.body?.cancel();
    return r.ok;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return texto("Solo GET o HEAD.", 405);
  const clave = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!(await claveValida(clave))) return texto("Falta una clave de administración válida para este proyecto.", 401);

  let fide: Response;
  try {
    fide = await fetch(LISTA, { method: req.method, signal: AbortSignal.timeout(req.method === "HEAD" ? 20_000 : 300_000) });
  } catch (e) {
    return texto("FIDE no contestó desde esta región: " + String((e as Error)?.message ?? e), 502);
  }
  const cabeceras = new Headers({ "Content-Type": "application/zip", "Cache-Control": "no-store" });
  for (const h of ["last-modified", "content-length"]) {
    const v = fide.headers.get(h);
    if (v) cabeceras.set(h, v);
  }
  return new Response(req.method === "HEAD" ? null : fide.body, { status: fide.status, headers: cabeceras });
});
