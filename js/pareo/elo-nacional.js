/* ===== Pareo Integral — buscar en las listas de Elo =====
 *
 * Las dos búsquedas de Pareo Integral en las listas de Elo, que pasan por
 * nuestro servidor porque ni ajedrezcostarica.com ni ratings.fide.com mandan
 * CORS y el navegador no las puede leer directo:
 *   - buscar(nombres): el Elo Nacional de quien no tiene (ver «Buscar Elo
 *     Nacional» en docs/decisiones/juegos-y-torneos.md). Manda los NOMBRES
 *     de los jugadores, nada más, a la Edge Function `pareo-elo-nacional`.
 *   - buscarEnLista(lista, q): «Agregar desde una lista de Elo» (ver
 *     «Pareo Integral: agregar jugadores desde las listas de Elo»). Manda la
 *     lista («fide» o «nacional») y lo escrito en el buscador, nada más, a
 *     `pareo-listas-elo`.
 *
 * No carga js/supabase-client.js: no hace falta el cliente entero de
 * Supabase (ni su sesión, ni Realtime) para un solo POST sin cuenta. Es un
 * fetch liviano, con la misma URL y la misma clave anónima que ya están en
 * el repositorio en js/supabase-client.js —la clave es pública por diseño,
 * lo que decide qué se puede hacer con ella es la base—.
 */
window.PareoEloNacional = (function () {
  "use strict";
  const FUNCIONES = "https://bgtijpimpcokxatxxbki.supabase.co/functions/v1/";
  const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJndGlqcGltcGNva3hhdHh4YmtpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5ODczMjksImV4cCI6MjEwNDU2MzMyOX0.h-AcAEQNaYMVo5UVtdWqUCTYgiSLFKDgXsn3lnbAhmQ";

  /* { nombres: string[] } -> { ok: true, resultados: [{nombre, estado,
     nacional, fideEstandar, fideId}] } o { ok: false, error }. Nunca lanza:
     un problema de red o de la función vuelve como { ok: false }. */
  async function buscar(nombres) {
    return pedir("pareo-elo-nacional", { nombres: nombres });
  }

  /* ("fide" | "nacional", texto) -> { ok: true, filas: [{ fideId, nombre,
     titulo, fed, sexo, nacimiento, club, nacional, estandar, rapido, blitz }],
     total, hayMas, periodo } o { ok: false, error }. Las tres listas de FIDE
     vienen en la misma fila: quien llama elige cuál usa. Nunca lanza. */
  async function buscarEnLista(lista, q, maxRegiones) {
    // Primero la región que contestó la última vez; si FIDE no contesta ahí, la siguiente.
    const guardada = leerRegion();
    const orden = (REGIONES_FIDE.includes(guardada) ? [guardada, ...REGIONES_FIDE.filter((r) => r !== guardada)] : REGIONES_FIDE).slice(0, maxRegiones || REGIONES_FIDE.length);
    let r;
    for (const region of orden) {
      r = await pedir("pareo-listas-elo?forceFunctionRegion=" + region, { lista: lista, q: q });
      if (r && r.ok) { guardarRegion(region); return r; }
      if (!callado(r)) return r;   // otro error (el freno, lo escrito): no lo arregla otra región
    }
    return r;
  }

  /* Buscar a una persona en FIDE para una inscripción, con respaldo: si FIDE no
     contesta (en dos regiones, para no dejar esperando más de ~16 s), se busca
     en la lista nacional de Costa Rica (ajedrezcostarica.com), que trae el mismo
     ID FIDE y el Elo FIDE de cada jugador de aquí, por nombre («Apellidos,
     Nombre») o por el número. Lo encontrado así viene con `respaldo: "nacional"`
     y sin año de nacimiento: quien llama dice de dónde salió. Si tampoco ahí
     aparece nadie, vuelve el error de FIDE. NO es para Pareo Integral, donde
     «la lista de FIDE» tiene que ser la de FIDE (pedido del dueño, 5/12/2026;
     ver «Si FIDE no contesta, la lista nacional» en
     docs/decisiones/juegos-y-torneos.md). */
  async function buscarFide(q) {
    /* Primero, la lista de FIDE del mes que guarda la base (public.fide_buscar, la
       carga .github/workflows/fide-lista.yml): contesta en un instante, sin
       esperar a ratings.fide.com (pedido del dueño, 5/12/2026; ver «La lista de
       FIDE en la base»). Se le pregunta a FIDE solo si la base no tiene lista, no
       contesta, o se buscó un número que no está (un ID dado de alta este mes). */
    const l = await pedirRpc("fide_buscar", { p_q: q });
    if (l && l.periodo && Array.isArray(l.filas) && (l.filas.length || !/^\d+$/.test(String(q).trim()))) {
      return { ok: true, lista: "fide", filas: l.filas, hayMas: !!l.hayMas, total: null, periodo: l.periodo, local: true };
    }
    const r = await buscarEnLista("fide", q, 2);
    if ((r && r.ok) || !callado(r)) return r;
    const n = await buscarEnLista("nacional", q, 2);
    if (!n || !n.ok || !n.filas || !n.filas.length) return r;
    return Object.assign({}, n, { respaldo: "nacional", hayMas: n.hayMas || (n.total != null && n.total > n.filas.length) });
  }

  /* ratings.fide.com NO le contesta a la Edge Function desde algunas regiones:
     se queda callado y la función devuelve «FIDE no contestó». Y cuáles cambia:
     el 4/11/2026 contestaba us-west-1 y no us-east-1 (la que Supabase elige
     para quien entra desde Costa Rica); el 5/12/2026 us-west-1 dejó de
     contestar (por eso falló la carga desde Excel del Metropolitano) y
     contestaban us-west-2, eu-central-2 y ap-southeast-1; el 16/12/2026 las
     dos primeras dejaron de contestar (y con dos intentos, la inscripción no
     llegaba a la tercera) y contestaban ap-southeast-1 y ap-northeast-2. Por eso no se fija
     una sola: se prueban en orden, se recuerda en el navegador la que contestó
     y la función se rinde a los 8 s, no a los 15. La región va en el parámetro
     de la dirección (no en la cabecera x-region, que el CORS de la función no
     deja pasar). Ver «El buscador de FIDE prueba varias regiones» en
     docs/decisiones/juegos-y-torneos.md. */
  const REGIONES_FIDE = ["ap-southeast-1", "ap-northeast-2", "us-west-2", "eu-central-2"];
  const CLAVE_REGION = "fide_region_v1";
  function leerRegion() { try { return localStorage.getItem(CLAVE_REGION); } catch { return null; } }
  function guardarRegion(r) { try { localStorage.setItem(CLAVE_REGION, r); } catch { /* sin almacenamiento: se prueba cada vez */ } }
  // FIDE no contestó (502 de la función) o la red falló: vale la pena otra región.
  const callado = (r) => !r || r.error === null || r.error === undefined || /no contestó/.test(r.error);

  /* Una función de la base por PostgREST, con la clave anónima. Con tope de 6 s:
     si la base tarda, se sigue con FIDE. Nunca lanza: un problema vuelve null. */
  async function pedirRpc(funcion, cuerpo) {
    try {
      const res = await fetch(FUNCIONES.replace("/functions/v1/", "/rest/v1/rpc/") + funcion, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + ANON, apikey: ANON },
        body: JSON.stringify(cuerpo),
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined,
      });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  async function pedir(funcion, cuerpo) {
    let res;
    try {
      res = await fetch(FUNCIONES + funcion, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + ANON, apikey: ANON },
        body: JSON.stringify(cuerpo),
      });
    } catch {
      return { ok: false, error: null };
    }
    let datos;
    try { datos = await res.json(); } catch { return { ok: false, error: null }; }
    return datos && typeof datos === "object" ? datos : { ok: false, error: null };
  }

  /* (ids FIDE) -> { ok: true, fecha: "AAAA-MM-DD" | null, licencias: { [id]:
     { activo, carnet } } } o { ok: false, error }. Si la licencia de la
     Federación Costarricense está al día (columna ACTIVO de su lista oficial,
     Edge Function `licencia-fca`). Quien no aparece en la lista no viene en
     `licencias`. Se mandan los ID FIDE, nada más; de a 400 por pedido.
     Nunca lanza. Ver «La licencia de la Federación». */
  async function licencias(ids) {
    const unicos = [...new Set((ids || []).map(limpioId).filter((x) => x.length >= 3))];
    const salida = { ok: true, fecha: null, licencias: {} };
    for (let i = 0; i < unicos.length; i += 400) {
      const r = await pedir("licencia-fca", { ids: unicos.slice(i, i + 400) });
      if (!r || !r.ok) return { ok: false, error: (r && r.error) || null };
      salida.fecha = r.fecha || salida.fecha;
      Object.assign(salida.licencias, r.licencias || {});
    }
    return salida;
  }
  const limpioId = (x) => String(x || "").replace(/\D+/g, "").replace(/^0+/, "");

  /* El texto de una licencia, igual en todas las páginas. */
  function textoLicencia(r, id) {
    if (!r || !r.ok) return "La lista de la FCA no contestó: la licencia no se pudo revisar ahora.";
    const x = r.licencias[limpioId(id)];
    if (!x) return "No aparece en la lista de la FCA con este ID FIDE.";
    const carne = x.carnet ? " (carné " + x.carnet + ")" : "";
    return x.activo ? "✓ Licencia FCA al día" + carne : "⚠ Licencia FCA no activa" + carne + ": según la lista de la Federación, la anualidad no está pagada.";
  }

  return { buscar: buscar, buscarEnLista: buscarEnLista, buscarFide: buscarFide, licencias: licencias, textoLicencia: textoLicencia };
})();

/*! rev bfb5bbb0d2d82f9f */
