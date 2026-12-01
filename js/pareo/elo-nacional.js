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
  async function buscarEnLista(lista, q) {
    return pedir("pareo-listas-elo" + REGION_FIDE, { lista: lista, q: q });
  }

  /* ratings.fide.com NO le contesta a la Edge Function cuando corre en
     us-east-1, que es la región que Supabase elige para quien entra desde
     Costa Rica: se queda callado y la función devuelve «FIDE no contestó» a
     los 15 s. Medido el 4/11/2026: us-east-1, sa-east-1, eu-central-1 y
     eu-west-2 fallaban siempre; us-west-1 contestaba en 1-3 s, y desde la base
     (pg_net) también. Por eso esta búsqueda se fija en us-west-1 con el
     parámetro de la dirección (no con la cabecera x-region, que el CORS de la
     función no deja pasar). Ver «El buscador de FIDE se fija en us-west-1» en
     docs/decisiones/juegos-y-torneos.md. */
  const REGION_FIDE = "?forceFunctionRegion=us-west-1";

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

  return { buscar: buscar, buscarEnLista: buscarEnLista, licencias: licencias, textoLicencia: textoLicencia };
})();

/*! rev bfb5bbb0d2d82f9f */
