/* «Descansos pedidos» de metropolitano-inscritos.html (solo administración;
 * pedido del dueño, 21/12/2026): una fila por ronda pedida, de un jugador,
 * con su estado. Del formulario (metropolitano-descanso.html) solo valen los
 * confirmados desde el correo registrado; los de la mesa los anota el árbitro
 * ya confirmados (metropolitano_descanso_anotar, con quién los anotó).
 *
 * El árbitro los carga a mano en Swiss-Manager y los marca aquí
 * (metropolitano_descanso_cargar, con quién y cuándo). «Anular» los deja
 * cancelados por la organización (metropolitano_descanso_anular): nada se
 * borra. Todo lo decide la base; esto solo pinta y llama.
 *
 * «La ronda ya salió» (metropolitano_descanso_cerrar_ronda) cierra una ronda
 * antes de su hora: nadie más la pide, confirma ni cancela. Las que la mesa del
 * árbitro leyó de chess-results salen solas, y esas no se reabren aquí.
 *
 * Ver «El descanso pedido» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  if (!$("desc-filas")) return;
  const R = window.MetropolitanoReglas;
  let lista = [];
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
  const cuando = (iso) => (iso ? window.HoraCR.fechaHora(iso, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
  const torneo = (t) => (R.TORNEOS[t] ? R.TORNEOS[t].corto : t);
  const BOTON = "text-xs underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";

  // El estado, escrito (el color nunca va solo).
  function estado(d) {
    if (d.cancelado_en) return d.cancelado_por === "organizacion" ? "Anulado" + (d.cancelado_quien ? " por " + d.cancelado_quien : "") : "Cancelado por la persona";
    if (d.confirmado_en) return "Confirmado";
    if (d.vencida) return "Vencido sin confirmar";
    return "Sin confirmar (esperando el correo)";
  }
  const vale = (d) => !!d.confirmado_en && !d.cancelado_en;

  async function cargar() {
    const { data, error } = await window.sb.rpc("metropolitano_descansos_lista");
    if (error) { $("desc-msg").textContent = "No se pudo leer la lista de descansos: " + error.message; return; }
    lista = Array.isArray(data) ? data : [];
    pintar();
  }

  function pintar() {
    const todos = $("desc-todos").checked;
    const ver = lista.filter((d) => todos || vale(d));
    const sinCargar = lista.filter((d) => vale(d) && !d.cargado_en).length;
    $("desc-cuenta").textContent = lista.filter(vale).length + " confirmados · " + sinCargar + " por cargar en Swiss-Manager";
    const tb = $("desc-filas");
    tb.textContent = "";
    if (!ver.length) {
      const tr = el("tr"); const td = el("td", "p-4 text-brand-500 dark:text-brand-300", todos ? "Nadie ha pedido un descanso." : "Ningún descanso confirmado todavía.");
      td.colSpan = 6; tr.append(td); tb.append(tr); return;
    }
    ver.forEach((d) => {
      const tr = el("tr", "border-b border-brand-100 dark:border-brand-800 align-top");
      tr.append(el("td", "p-3 font-semibold whitespace-nowrap", torneo(d.torneo) + " · ronda " + d.ronda));
      const j = el("td", "p-3");
      j.append(el("span", "font-semibold", d.codigo + " · " + d.nombre));
      if (d.nombre_fide || d.fide_id) j.append(el("span", "block text-xs", [d.nombre_fide, d.fide_id ? "FIDE " + d.fide_id : ""].filter(Boolean).join(" · ")));
      if (d.delegacion) j.append(el("span", "block text-xs", "Delegación " + d.delegacion));
      tr.append(j);
      const e = el("td", "p-3");
      e.append(el("span", "font-semibold" + (vale(d) ? " text-green-800 dark:text-green-300" : ""), estado(d)));
      if (d.confirmado_en) e.append(el("span", "block text-xs", "Confirmado el " + cuando(d.confirmado_en)));
      if (d.cancelado_en) e.append(el("span", "block text-xs", "El " + cuando(d.cancelado_en)));
      if (d.motivo) e.append(el("span", "block text-xs", "Motivo: " + d.motivo));
      tr.append(e);
      const c = el("td", "p-3 text-xs");
      if (d.origen === "mesa") c.append(el("span", "block", "En la mesa" + (d.anotado_por ? ", lo anotó " + d.anotado_por : "")));
      else {
        c.append(el("span", "block", "Formulario, el " + cuando(d.pedido_en)));
        c.append(el("span", "block", d.correo_en ? "Correo a " + d.para : d.correo_error ? "El correo a " + d.para + " no salió: " + d.correo_error : "Correo a " + d.para + " por salir"));
      }
      tr.append(c);
      const s = el("td", "p-3");
      if (vale(d)) {
        const l = el("label", "flex items-center gap-2 text-xs");
        const x = el("input"); x.type = "checkbox"; x.checked = !!d.cargado_en;
        x.setAttribute("aria-label", "Cargado en Swiss-Manager: " + d.nombre + ", ronda " + d.ronda);
        x.addEventListener("change", () => cargado(d, x));
        l.append(x, el("span", "", d.cargado_en ? "Cargado" + (d.cargado_por ? " por " + d.cargado_por : "") + " el " + cuando(d.cargado_en) : "Por cargar"));
        s.append(l);
      } else s.append(el("span", "text-xs text-brand-500 dark:text-brand-300", "—"));
      tr.append(s);
      const a = el("td", "p-3");
      if (!d.cancelado_en) {
        const b = el("button", BOTON + " text-red-700 dark:text-red-400", "Anular");
        b.type = "button"; b.setAttribute("aria-label", "Anular el descanso de " + d.nombre + ", ronda " + d.ronda);
        b.addEventListener("click", () => anular(d));
        a.append(b);
      }
      tr.append(a);
      tb.append(tr);
    });
  }

  async function cargado(d, x) {
    x.disabled = true;
    const { data, error } = await window.sb.rpc("metropolitano_descanso_cargar", { p_id: d.id, p_cargado: x.checked });
    x.disabled = false;
    if (error || !data || !data.ok) { $("desc-msg").textContent = "No se pudo marcar: " + (error ? error.message : (data && data.error) || ""); x.checked = !x.checked; return; }
    await cargar();
  }

  async function anular(d) {
    const ok = await window.Avisos.confirmar("El descanso de " + d.nombre + " (" + d.codigo + ") en la ronda " + d.ronda + " del " + torneo(d.torneo) + " queda anulado: se le empareja como siempre. Si ya estaba en Swiss-Manager, quítalo allí también.",
      { titulo: "¿Anular el descanso?", aceptar: "Anular el descanso", cancelar: "No, dejarlo", peligro: true });
    if (!ok) return;
    const { data, error } = await window.sb.rpc("metropolitano_descanso_anular", { p_id: d.id });
    $("desc-msg").textContent = error ? "No se pudo anular: " + error.message : data && data.ok ? "Listo: anulado." : (data && data.error) || "";
    await cargar();
  }

  $("desc-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const cod = $("desc-codigo").value.trim();
    if (!cod) { $("desc-msg").textContent = "Escribe el código del gafete (MET-…)."; $("desc-codigo").focus(); return; }
    $("desc-anotar").disabled = true; $("desc-msg").textContent = "Anotando…";
    const { data, error } = await window.sb.rpc("metropolitano_descanso_anotar", { p_codigo: cod, p_ronda: Number($("desc-ronda").value), p_motivo: $("desc-motivo").value.trim() });
    $("desc-anotar").disabled = false;
    if (error || !data) { $("desc-msg").textContent = "No se pudo anotar: " + (error ? error.message : ""); return; }
    if (!data.ok) { $("desc-msg").textContent = data.error; return; }
    $("desc-msg").textContent = "Listo: " + data.nombre + " descansa en la ronda " + $("desc-ronda").value + " del " + torneo(data.torneo) + ". Cárgalo en Swiss-Manager.";
    $("desc-codigo").value = ""; $("desc-motivo").value = "";
    await cargar();
  });
  /* ---------- las rondas que ya salieron ---------- */
  async function cargarSalidas() {
    const { data, error } = await window.sb.rpc("metropolitano_descanso_salidas");
    if (error) { $("desc-cierre-msg").textContent = "No se pudo leer qué rondas ya salieron: " + error.message; return; }
    const ul = $("desc-salidas");
    ul.replaceChildren();
    if (!(data || []).length) { ul.append(el("li", "text-brand-600 dark:text-brand-300", "Ninguna ronda cerrada antes de su hora.")); return; }
    data.forEach((s) => {
      const nombre = torneo(s.torneo) + " · ronda " + s.ronda;
      const li = el("li", "", nombre + ": ya salió" + (s.a_mano ? " " : " (leída de chess-results)"));
      if (s.a_mano) {
        const b = el("button", BOTON, "Reabrir");
        b.type = "button"; b.setAttribute("aria-label", "Reabrir " + nombre);
        b.addEventListener("click", () => cerrar(s.torneo, s.ronda, false));
        li.append(b);
      }
      ul.append(li);
    });
  }
  async function cerrar(t, ronda, salio) {
    const { data, error } = await window.sb.rpc("metropolitano_descanso_cerrar_ronda", { p_torneo: t, p_ronda: ronda, p_salio: salio });
    if (error || !data || !data.ok) { $("desc-cierre-msg").textContent = "No se pudo cambiar: " + (error ? error.message : (data && data.error) || ""); return; }
    await cargar();
    const faltan = lista.filter((d) => vale(d) && !d.cargado_en && d.torneo === t && d.ronda === ronda).length;
    $("desc-cierre-msg").textContent = "Listo: la ronda " + ronda + " del " + torneo(t) + (salio
      ? " quedó cerrada. " + (faltan ? "Descansos confirmados por cargar en Swiss-Manager: " + faltan + "." : "No tiene descansos por cargar.")
      : data.salio ? " sigue cerrada: chess-results ya la muestra." : " se puede pedir otra vez, hasta 1 hora antes.");
    await cargarSalidas();
  }
  $("desc-cierre").addEventListener("submit", (ev) => {
    ev.preventDefault();
    cerrar($("desc-cierre-torneo").value, Number($("desc-cierre-ronda").value), true);
  });

  $("desc-todos").addEventListener("change", pintar);
  $("desc-actualizar").addEventListener("click", () => { cargar(); cargarSalidas(); });
  $("desc-excel").addEventListener("click", () => {
    window.TablaExcel.bajar("Metropolitano 2026 - descansos pedidos.xlsx", [{ nombre: "Descansos", filas: [
      ["Torneo", "Ronda", "Código", "Jugador", "Nombre FIDE", "ID FIDE", "Delegación", "Estado", "Confirmado", "Cómo se pidió", "Motivo", "Cargado en Swiss-Manager"],
      ...lista.map((d) => [torneo(d.torneo), d.ronda, d.codigo, d.nombre, d.nombre_fide || "", d.fide_id || "", d.delegacion || "", estado(d), cuando(d.confirmado_en),
        d.origen === "mesa" ? "En la mesa" + (d.anotado_por ? " (" + d.anotado_por + ")" : "") : "Formulario", d.motivo || "", d.cargado_en ? cuando(d.cargado_en) : ""])] }]);
  });

  cargar();
  cargarSalidas();
})();

/*! rev bfb5bbb0d2d82f9f */
