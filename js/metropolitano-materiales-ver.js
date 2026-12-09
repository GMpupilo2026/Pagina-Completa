/* El código de metropolitano-materiales-ver.html: los materiales del Torneo
 * Metropolitano 2026, SOLO PARA MIRAR.
 *
 * Se abre con un enlace privado y sin cuenta (…/metropolitano-materiales-ver.
 * html#k=<64 hex>). El secreto va detrás del #, que no viaja al servidor ni
 * queda en sus registros. Los enlaces los crea y los apaga quien coordina,
 * desde metropolitano-materiales.html.
 *
 * Todo llega de public.metropolitano_materiales_ver(token): cuántos jugadores
 * hay en cada torneo (sin un solo nombre) y la lista. La cuenta es la misma del
 * equipo (js/metropolitano-materiales-calculo.js). Esta página no tiene un solo
 * control que cambie algo. Se vuelve a leer cada minuto; si apagan el enlace,
 * deja de mostrarse.
 *
 * Los pedidos van SIN sesión, con fetch y la clave pública (como la vista de
 * la federación, metropolitano-avance.html): quien lo abre en un navegador
 * donde tiene sesión de la Academia no manda su identidad.
 *
 * Ver «Los materiales del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const H = window.HoraCR;
  const M = window.MetroMateriales;
  const token = (/[#&]k=([0-9a-f]{64})/.exec(location.hash) || [])[1] || "";

  async function cargar() {
    const clave = window.SUPABASE_ANON_KEY;
    const r = await fetch(window.SUPABASE_URL + "/rest/v1/rpc/metropolitano_materiales_ver", {
      method: "POST",
      headers: { apikey: clave, Authorization: "Bearer " + clave, "Content-Type": "application/json" },
      body: JSON.stringify({ p_token: token }),
    });
    if (!r.ok) throw new Error("La base respondió " + r.status);
    const d = await r.json();
    return d && d.ok ? d : null;
  }

  function pintar(d) {
    $("cuando").textContent = M.pintarResumen($("cifras"), d).texto;
    M.pintarTabla($("tabla"), d, null);
    $("al-dia").textContent = "Al día: " + H.fechaHora(d.al_dia, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  }

  function denegar() {
    $("loading").classList.add("hidden");
    $("app").classList.add("hidden");
    $("denegado").classList.remove("hidden");
  }

  async function iniciar() {
    let d = null;
    if (token) { try { d = await cargar(); } catch (e) { d = null; } }
    if (!d) { denegar(); return; }
    $("loading").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("para-quien").textContent = "Enlace para: " + d.para + ".";
    pintar(d);
    setInterval(async () => {
      if (document.hidden) return;
      try {
        const n = await cargar();
        if (!n) { denegar(); return; }   // apagaron el enlace
        pintar(n);
      } catch (e) { /* la próxima vez */ }
    }, 60000);
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
