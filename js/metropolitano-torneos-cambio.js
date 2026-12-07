/* Cambiar los torneos de un jugador ya inscrito al Metropolitano 2026.
 *
 * Una sola copia para las dos pantallas que lo hacen:
 * - metropolitano-inscritos.html (administración): agrega, quita o cambia de
 *   clásico, con un motivo que queda anotado (metropolitano_cambiar_torneos).
 * - metropolitano-mi-inscripcion.html (quien mandó la inscripción, con su
 *   enlace): solo AGREGA, mientras el torneo esté abierto
 *   (metropolitano_cambiar_torneos_enlace).
 *
 * Esta pieza solo arma el control y le dice a la persona en qué puede jugar
 * (MetropolitanoReglas.elegibles y .abierto, las mismas de la inscripción).
 * Quien decide —y recalcula el monto— es la base. Ver «Cambiar los torneos de
 * un inscrito» en docs/decisiones/cuentas-y-formularios.md.
 *
 * MetropolitanoTorneosCambio.armar({
 *   persona: { id, nombre, apellidos, torneos, elo_estandar, nacimiento, sin_fide },
 *   soloAgregar, conMotivo, hoy: "AAAA-MM-DD",
 *   guardar: async (torneos, motivo) => "mensaje de listo"   // lanza un Error si no se pudo
 * }) → <details>
 */
(function (raiz) {
  "use strict";
  const R = raiz.MetropolitanoReglas;
  let serie = 0;

  function armar(o) {
    const x = o.persona;
    const actuales = (x.torneos || []).slice();
    const clasicoActual = actuales.find((t) => R.TORNEOS[t] && R.TORNEOS[t].clasico) || null;
    const elo = x.sin_fide ? null : (Number(x.elo_estandar) || null);
    const puede = R.elegibles(elo, x.nacimiento || null);
    const plazo = R.abierto(o.hoy);
    const id = "torneos-cambio-" + (++serie);
    const quien = (x.nombre || "") + " " + (x.apellidos || "");

    const d = document.createElement("details"); d.className = "text-xs mt-1"; d.dataset.torneosCambio = "";
    const s = document.createElement("summary"); s.className = "underline cursor-pointer font-semibold";
    s.textContent = o.soloAgregar ? "➕ Agregar un torneo" : "Cambiar los torneos";
    s.setAttribute("aria-label", (o.soloAgregar ? "Agregar un torneo a " : "Cambiar los torneos de ") + quien.trim());
    d.append(s);

    const caja = document.createElement("div"); caja.className = "mt-2 space-y-2";
    const fs = document.createElement("fieldset"); fs.className = "space-y-1";
    const ley = document.createElement("legend"); ley.className = "font-semibold"; ley.textContent = "Torneos de " + quien.trim();
    fs.append(ley);
    const casillas = {};
    Object.keys(R.TORNEOS).forEach((t) => {
      const T = R.TORNEOS[t];
      const l = document.createElement("label"); l.className = "flex items-start gap-2";
      const c = document.createElement("input"); c.type = "checkbox"; c.value = t; c.dataset.torneo = t; c.checked = actuales.includes(t);
      const txt = document.createElement("span"); txt.textContent = T.nombre;
      // Por qué no se puede (va escrito, no solo apagado).
      let porque = puede.no[t] || "";
      if (!porque && o.soloAgregar) {
        if (actuales.includes(t)) porque = "Ya está inscrito.";
        else if (T.clasico && clasicoActual) porque = "Ya juega el " + R.TORNEOS[clasicoActual].nombre + ": para cambiar de clásico, escribe a metropolitano@fcacostarica.com.";
        else if (T.clasico && !plazo.clasicos) porque = "La inscripción de los clásicos cerró el 20 de diciembre.";
        else if (!T.clasico && !plazo.blitz) porque = "La inscripción del blitz cerró el 26 de diciembre.";
      }
      // Lo que ya juega se puede quitar en administración aunque hoy no le toque.
      c.disabled = !!porque && !(actuales.includes(t) && !o.soloAgregar);
      l.append(c, txt);
      if (porque) { const p = document.createElement("span"); p.className = "block"; p.textContent = "(" + porque + ")"; txt.append(p); }
      casillas[t] = c;
      fs.append(l);
      // Un solo clásico: marcar uno desmarca los otros.
      c.addEventListener("change", () => {
        if (c.checked && T.clasico) Object.keys(casillas).forEach((k) => { if (k !== t && R.TORNEOS[k].clasico && !casillas[k].disabled) casillas[k].checked = false; });
      });
    });
    caja.append(fs);

    let motivo = null;
    if (o.conMotivo) {
      motivo = document.createElement("input"); motivo.id = id + "-motivo"; motivo.maxLength = 500;
      motivo.className = "block w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded px-2 py-1 text-xs";
      const lm = document.createElement("label"); lm.htmlFor = motivo.id; lm.className = "block font-semibold"; lm.textContent = "¿Por qué? (queda anotado)";
      caja.append(lm, motivo);
    }
    const nota = document.createElement("p");
    nota.textContent = o.soloAgregar
      ? "El precio del torneo se suma a lo que hay que pagar, y la organización revisa el pago otra vez."
      : "La base recalcula el monto (lo que se agrega, con el precio de hoy) y, si sube, el pago vuelve a «Por revisar».";
    const boton = document.createElement("button"); boton.type = "button"; boton.dataset.guardarTorneos = "";
    boton.className = "bg-accent-500 hover:bg-accent-600 text-brand-900 text-xs font-semibold px-3 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    boton.textContent = o.soloAgregar ? "Agregar el torneo" : "Aplicar el cambio de torneos";
    const msg = document.createElement("p"); msg.setAttribute("role", "status"); msg.setAttribute("aria-live", "polite"); msg.dataset.torneosMsg = "";
    caja.append(nota, boton, msg);
    d.append(caja);

    boton.addEventListener("click", async () => {
      const elegidos = Object.keys(casillas).filter((t) => casillas[t].checked);
      if (!elegidos.length) { msg.textContent = "Elige al menos un torneo."; return; }
      if (elegidos.slice().sort().join() === actuales.slice().sort().join()) { msg.textContent = "No cambiaste nada."; return; }
      if (motivo && !motivo.value.trim()) { msg.textContent = "Escribe por qué cambias los torneos."; motivo.focus(); return; }
      boton.disabled = true; msg.textContent = "Guardando…";
      try {
        msg.textContent = await o.guardar(elegidos, motivo ? motivo.value.trim() : null);
      } catch (e) {
        msg.textContent = e.message || String(e);
      } finally { boton.disabled = false; }
    });
    return d;
  }

  // El aviso con lo que cambió el monto (lo que devolvió la base).
  function textoDelta(usd, crc) {
    const u = Number(usd) || 0, c = Number(crc) || 0;
    if (u > 0) return "Se suman " + R.dinero(u) + (c ? " (" + R.colones(c) + ")" : "") + " a lo que hay que pagar";
    if (u < 0) return "El monto baja " + R.dinero(-u) + (c ? " (" + R.colones(-c) + ")" : "") + ": hay que devolverlo o dejarlo a favor";
    return "El monto no cambia";
  }

  raiz.MetropolitanoTorneosCambio = { armar, textoDelta };
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
