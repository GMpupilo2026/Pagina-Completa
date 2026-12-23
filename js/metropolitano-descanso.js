/* El código de metropolitano-descanso.html: pedir un descanso (bye de cero
 * puntos) en una ronda del Metropolitano 2026, y confirmarlo desde el correo.
 *
 * Sin #c=: el formulario. Manda el código MET-… (o el ID FIDE), la fecha de nacimiento, el
 * torneo y las rondas a public.metropolitano_descanso_pedir(), que contesta
 * lo mismo coincidan o no el código, la fecha y el torneo.
 * Al escribir el código sale de quién es (metropolitano_descanso_quien): el
 * nombre y las iniciales de los apellidos, para saber si está bien puesto, y
 * su torneo, que se elige solo: se ven nada más sus rondas y no hay otro que
 * marcar por error. Si no se reconoce a nadie, el torneo se elige a mano.
 * Si coinciden, la base le pide a metropolitano-correo el correo con el
 * enlace para confirmar, al correo registrado del jugador.
 *
 * Con #c=<64 hex> (el enlace del correo; detrás del #, no viaja al
 * servidor): de quién es la solicitud y en qué quedó cada ronda, con
 * «Confirmar el descanso» (metropolitano_descanso_confirmar) y «Cancelar»
 * (metropolitano_descanso_cancelar). Se confirma con el botón, nunca al
 * abrir: los antivirus del correo abren los enlaces solos.
 *
 * Las reglas (hasta 1 hora antes, y nunca si el emparejamiento ya salió) las
 * decide la base; aquí solo se muestran, con js/metropolitano-reglas.js y las
 * rondas que ya salieron (metropolitano_descanso_salidas). Ver «El descanso pedido»
 * en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const CAMPO = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2.5 text-sm text-brand-800 dark:text-brand-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
  document.querySelectorAll("[data-campo]").forEach((x) => { x.className = CAMPO; });
  const token = (/[#&]c=([0-9a-f]{64})/.exec(location.hash) || [])[1] || "";
  const ahora = () => Date.now();
  const cuando = (iso) => window.HoraCR.fechaHora(iso, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
  // La hora ya termina en punto («8:00 p. m.»): la frase no lleva otro.
  const conPunto = (t) => (/\.$/.test(t) ? t : t + ".");
  const enLista = (l) => (l.length > 1 ? l.slice(0, -1).join(", ") + " y " + l[l.length - 1] : String(l[0]));
  const lasRondas = (l) => (l.length === 1 ? "la ronda " : "las rondas ") + enLista(l);
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };

  /* ---------- pedir ---------- */
  function torneoElegido() {
    const r = document.querySelector('input[name="torneo"]:checked');
    return r ? r.value : "";
  }
  // Las que ya salieron, según la base. Si no se pudo leer, igual las rechaza la base al pedirlas.
  let salidas = [];
  const salio = (t, n) => salidas.some((s) => s.torneo === t && s.ronda === n);
  function pintarRondas() {
    const t = torneoElegido();
    const marcadas = [...document.querySelectorAll('input[name="ronda"]:checked')].map((x) => x.dataset.torneo + x.value);
    const caja = $("rondas");
    caja.replaceChildren();
    $("rondas-vacio").classList.toggle("hidden", !!t);
    if (!t) return;
    R.rondas(t).forEach((r) => {
      const corte = R.corteDescanso(t, r.numero);
      const yaSalio = salio(t, r.numero);
      const abierta = !yaSalio && Date.parse(corte) > ahora();
      const l = el("label", "flex items-start gap-2 rounded-lg border border-brand-200 dark:border-brand-700 p-2" + (abierta ? "" : " opacity-70"));
      const c = el("input", "mt-1 h-4 w-4 shrink-0");
      c.type = "checkbox"; c.name = "ronda"; c.value = String(r.numero); c.dataset.torneo = t; c.disabled = !abierta; c.checked = abierta && marcadas.includes(t + r.numero);
      const txt = el("span");
      txt.append(el("span", "font-semibold", "Ronda " + r.numero + " · " + cuando(r.inicio)));
      txt.append(el("span", "block text-xs", abierta ? conPunto("Se pide hasta el " + cuando(corte)) : yaSalio ? "Ya no se puede: el emparejamiento ya salió." : "Ya cerró el plazo (" + cuando(corte) + ")."));
      l.append(c, txt);
      caja.append(l);
    });
  }
  async function leerSalidas() {
    const { data } = await window.sb.rpc("metropolitano_descanso_salidas");
    if (Array.isArray(data)) { salidas = data; pintarRondas(); }
  }
  document.querySelectorAll('input[name="torneo"]').forEach((x) => x.addEventListener("change", pintarRondas));

  /* De quién es el código, para saber si está bien puesto. Es solo una ayuda:
     si no se puede leer, no dice nada y la solicitud se manda igual. */
  let preguntado = "", espera = 0;
  // Reconocido el jugador, su torneo queda puesto y los otros no se ofrecen; al
  // cambiar el código, la elección vuelve a quedar abierta.
  let suyo = "";
  function ponerTorneo(t) {
    if (t === suyo) return;
    suyo = t;
    document.querySelectorAll('input[name="torneo"]').forEach((x) => { x.checked = x.value === t; });
    $("torneo-opciones").classList.toggle("hidden", !!t);
    $("torneo-suyo").classList.toggle("hidden", !t);
    $("torneo-suyo").textContent = t ? R.TORNEOS[t].nombre + ", donde está inscrito el jugador. Estas son sus rondas:" : "";
    pintarRondas();
  }
  const decirQuien = (t, torneo) => { $("codigo-quien").textContent = t; ponerTorneo(torneo || ""); };
  async function verQuien() {
    clearTimeout(espera);
    const codigo = $("codigo").value.trim().toUpperCase();
    if (codigo === preguntado) return;
    preguntado = codigo;
    decirQuien("");
    if (!codigo) return;
    const { data, error } = await window.sb.rpc("metropolitano_descanso_quien", { p_codigo: codigo });
    if (preguntado !== codigo) return; // Ya escribió otro.
    if (error || !data) { preguntado = ""; return; }
    // Cinco cifras o más sin «MET» son un ID FIDE, como en la base.
    const fide = /^((ID[-\s]*)?FIDE[-:\s]*)?\d{5,10}$/.test(codigo);
    if (data.ok) {
      const torneo = ["A", "B", "U14"].includes(data.torneo) ? data.torneo : "";
      decirQuien(data.solo_blitz
        ? "⚠️ " + data.nombre + " está solo en el Blitz, que no lleva descanso."
        : "✅ Es el " + (fide ? "ID FIDE" : "código") + " de " + conPunto(data.nombre) + (torneo ? " Juega en el " + R.TORNEOS[torneo].nombre + "." : "") + " Si no es, revísalo.", torneo);
    } else if (data.motivo === "no_hay") decirQuien(fide
      ? "⚠️ No hay ningún jugador inscrito con ese ID FIDE. Revísalo, o escribe el código (MET-0012)."
      : "⚠️ No hay ningún jugador inscrito con ese código. Revísalo.");
    else if (data.motivo === "forma") decirQuien("⚠️ El código se escribe así: MET-0012. También sirve el ID FIDE, solo los números.");
    else preguntado = "";
  }
  // Con los cuatro números del código, o los del ID FIDE (seis o más), ya está
  // completo; más corto, se pregunta al salir del cuadro.
  $("codigo").addEventListener("input", () => {
    clearTimeout(espera);
    if ($("codigo").value.trim().toUpperCase() !== preguntado) { preguntado = ""; decirQuien(""); }
    if (/^((MET[-\s]*)?\d{4}|((ID[-\s]*)?FIDE[-:\s]*)?\d{6,10})$/i.test($("codigo").value.trim())) espera = setTimeout(verQuien, 400);
  });
  $("codigo").addEventListener("change", verQuien);

  $("pedir").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const rondas = [...document.querySelectorAll('input[name="ronda"]:checked')].map((x) => Number(x.value));
    const msg = $("pedir-msg");
    if (!$("codigo").value.trim()) { msg.textContent = "Escribe el código del jugador (MET-…) o su ID FIDE."; $("codigo").focus(); return; }
    if (!$("nacimiento").value) { msg.textContent = "Escribe la fecha de nacimiento del jugador."; $("nacimiento").focus(); return; }
    if (!torneoElegido()) { msg.textContent = "Elige el torneo."; document.querySelector('input[name="torneo"]').focus(); return; }
    if (!rondas.length) { msg.textContent = "Elige la ronda (o las rondas)."; return; }
    if (!$("acepta").checked) { msg.textContent = "Marca la casilla de los datos personales."; $("acepta").focus(); return; }
    $("pedir-boton").disabled = true; msg.textContent = "Mandando…";
    const { data, error } = await window.sb.rpc("metropolitano_descanso_pedir", {
      p_codigo: $("codigo").value.trim(), p_nacimiento: $("nacimiento").value, p_torneo: torneoElegido(),
      p_rondas: rondas, p_motivo: $("motivo").value.trim(), p_acepta: true,
    });
    $("pedir-boton").disabled = false;
    if (error || !data) { msg.textContent = "No se pudo mandar la solicitud. Revisa la conexión e intenta de nuevo."; return; }
    if (!data.ok) { msg.textContent = data.error; leerSalidas(); return; }
    $("pedir").reset();
    preguntado = ""; decirQuien("");
    pintarRondas();
    msg.textContent = "";
    window.Avisos.alerta("Si los datos coinciden con un jugador inscrito, en unos minutos llega un correo para confirmar el descanso al correo de la inscripción (revisa también el correo no deseado). El descanso cuenta solo cuando se confirma desde ese correo.", { titulo: "Solicitud recibida", aceptar: "Entendido" });
  });

  /* ---------- confirmar desde el correo ---------- */
  function estadoRonda(r) {
    if (r.cancelado_en) return r.cancelado_por === "organizacion" ? "anulada por la organización" : "cancelada";
    if (r.confirmado_en) return "confirmada: no se te empareja y suma 0 puntos";
    if (r.ya_confirmada) return "ya estaba confirmada en otra solicitud";
    if (r.salio) return "ya no se puede: el emparejamiento salió antes de confirmarla";
    if (!r.abierta) return "fuera de plazo: no se confirmó a tiempo";
    return "sin confirmar todavía";
  }
  async function cargar() {
    const { data, error } = await window.sb.rpc("metropolitano_descanso_ver", { p_token: token });
    if (error || !data) { $("estado").textContent = "No se pudo leer la solicitud. Revisa la conexión y vuelve a abrir el enlace."; return; }
    if (!data.ok) { $("estado").textContent = data.error; $("pedir").classList.remove("hidden"); return; }
    $("estado").textContent = "";
    $("confirmar").classList.remove("hidden");
    const torneo = R.TORNEOS[data.torneo] ? R.TORNEOS[data.torneo].nombre : data.torneo;
    $("confirmar-quien").textContent = data.nombre + " (" + data.codigo + ") · " + torneo;
    $("confirmar-motivo").classList.toggle("hidden", !data.motivo);
    $("confirmar-motivo").textContent = data.motivo ? "Motivo: " + data.motivo : "";
    const lista = $("confirmar-rondas");
    lista.replaceChildren();
    let porConfirmar = 0, cancelables = 0;
    (data.rondas || []).forEach((r) => {
      const li = el("li", "rounded-lg border border-brand-200 dark:border-brand-700 p-3 flex flex-wrap items-center gap-3");
      const t = el("span", "flex-1");
      t.append(el("span", "font-semibold", "Ronda " + r.ronda + ": "), document.createTextNode(estadoRonda(r) + "."));
      if (r.abierta && !r.cancelado_en) t.append(el("span", "block text-xs", conPunto("Se puede cancelar hasta el " + cuando(r.corte))));
      li.append(t);
      const pendiente = !r.confirmado_en && !r.cancelado_en && !r.ya_confirmada && r.abierta && !data.vencida;
      if (pendiente) porConfirmar++;
      if (r.abierta && !r.cancelado_en) {
        cancelables++;
        if (r.confirmado_en) {
          const b = el("button", "metro-boton text-sm", "Cancelar el descanso de la ronda " + r.ronda);
          b.type = "button";
          b.addEventListener("click", () => cancelar(r.ronda));
          li.append(b);
        }
      }
      lista.append(li);
    });
    const otros = (data.confirmados || []).filter((n) => !(data.rondas || []).some((r) => r.ronda === n && r.confirmado_en));
    $("confirmar-otros").classList.toggle("hidden", !otros.length);
    $("confirmar-otros").textContent = otros.length ? "Además tiene confirmado el descanso de " + lasRondas(otros) + "." : "";
    $("confirmar-boton").classList.toggle("hidden", !porConfirmar);
    $("cancelar-boton").classList.toggle("hidden", !(porConfirmar && cancelables));
    if (data.vencida && !(data.rondas || []).some((r) => r.confirmado_en)) {
      $("confirmar-msg").textContent = "Esta solicitud venció (se confirma en las 24 horas siguientes). Si todavía lo necesitas, pídelo otra vez.";
      $("pedir").classList.remove("hidden");
    }
  }
  async function confirmar() {
    $("confirmar-boton").disabled = true; $("confirmar-msg").textContent = "Confirmando…";
    const { data, error } = await window.sb.rpc("metropolitano_descanso_confirmar", { p_token: token });
    $("confirmar-boton").disabled = false;
    if (error || !data) { $("confirmar-msg").textContent = "No se pudo confirmar. Revisa la conexión e intenta de nuevo."; return; }
    $("confirmar-msg").textContent = data.ok
      ? "Listo: descanso confirmado en " + lasRondas(data.rondas) + ". El árbitro ya lo ve."
      : data.error;
    await cargar();
  }
  async function cancelar(ronda) {
    const que = ronda ? "el descanso de la ronda " + ronda : "esta solicitud";
    const si = await window.Avisos.confirmar("¿Cancelar " + que + "? Esa ronda se te empareja como siempre.", { titulo: "Cancelar el descanso", aceptar: "Sí, cancelar " + (ronda ? "el descanso" : "la solicitud"), cancelar: "No, dejarlo", peligro: true });
    if (!si) return;
    const { data, error } = await window.sb.rpc("metropolitano_descanso_cancelar", { p_token: token, p_ronda: ronda || null });
    if (error || !data) { $("confirmar-msg").textContent = "No se pudo cancelar. Revisa la conexión e intenta de nuevo."; return; }
    $("confirmar-msg").textContent = data.ok ? "Cancelado: se te empareja como siempre." : data.error;
    await cargar();
  }
  $("confirmar-boton").addEventListener("click", confirmar);
  $("cancelar-boton").addEventListener("click", () => cancelar(null));

  if (token) {
    $("pedir").classList.add("hidden");
    $("estado").textContent = "Leyendo la solicitud…";
    cargar();
  } else {
    pintarRondas();
  }
  leerSalidas();
})();

/*! rev bfb5bbb0d2d82f9f */
