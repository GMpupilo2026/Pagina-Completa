/* El código de metropolitano-porton.html: el portón del parqueo del
 * Metropolitano 2026, con una sola pregunta: ¿esta placa entra?
 *
 * Se escribe la placa y, sin tocar nada más, la pantalla se pone verde («SÍ
 * TIENE ACCESO») o roja («NO TIENE ACCESO», con el motivo). La lista de placas
 * de hoy se baja una vez y se pone al día cada 20 segundos: la respuesta sale
 * de la memoria del celular, así que es inmediata y sigue saliendo si el
 * internet se cae un rato (la pantalla dice de qué hora es la lista).
 *
 *   - Nunca dice «no» sin tener la lista: si no se pudo leer, lo dice.
 *   - Con la placa a medias no contesta: ofrece las que coinciden, para
 *     tocarlas. Dice que no en cuanto ninguna puede coincidir (desde 3
 *     caracteres), o al tocar «Revisar».
 *   - Antes de dejar un «no» en firme vuelve a leer la lista: el pago se pudo
 *     verificar hace un momento.
 *   - «Anotar que entró» lo guarda la base (metropolitano_parqueo_entrada),
 *     siempre con el día de hoy: si el espacio ya entró con la otra placa, lo
 *     dice ella aunque esta pantalla no se hubiera enterado.
 *
 * La regla es la de js/metropolitano-placa.js, la misma de la lista completa
 * (metropolitano-parqueo.html). Quién puede usarla lo decide la base
 * (metropolitano_parqueo_lista contesta 42501 a los demás).
 *
 * Ver «El portón: la placa y sí o no» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const P = window.MetroPlaca;
  const CADA = 20000;
  const MINIMO = 3;          // desde cuántos caracteres puede decir que no

  let filas = null;          // las inscripciones con parqueo; null = todavía no hay lista
  let entradas = new Map();  // id de la inscripción → su entrada del día
  let leida = null;          // cuándo se leyó la lista por última vez (ms)
  let fallo = false;         // la última lectura falló
  let vuelta = 0;            // sube al anotar: una lectura que empezó antes ya no vale
  let revisada = "";         // la placa que se pidió revisar aunque esté a medias
  let confirmada = "";       // la placa en rojo por la que ya se volvió a leer la lista
  let anotando = false;
  let dia = P.diaDeParqueo(window.HoraCR.hoy());

  const esHoy = () => dia === window.HoraCR.hoy();
  const escrita = () => P.limpia($("placa").value);
  const hora = (t) => window.HoraCR.hora(t);

  function el(etiqueta, clase, texto) {
    const e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  async function cargar() {
    const esta = vuelta;
    const d = P.diaDeParqueo(window.HoraCR.hoy());
    let lista, ent;
    try {
      [lista, ent] = await Promise.all([
        window.sb.rpc("metropolitano_parqueo_lista"),
        window.sb.from("metropolitano_parqueo_entradas").select("*").eq("dia", d).range(0, 999),
      ]);
    } catch (e) { lista = { error: e }; ent = {}; }
    if (lista.error && lista.error.code === "42501") return "denegado";
    if (lista.error || ent.error || !Array.isArray(lista.data)) { fallo = true; pintar(); return "fallo"; }
    if (esta !== vuelta) return cargar();   // se anotó una entrada mientras se leía
    dia = d;
    filas = lista.data;
    entradas = new Map((ent.data || []).map((e) => [e.inscripcion, e]));
    leida = Date.now(); fallo = false;
    pintar();
  }

  /* ---------- lo que se pinta ---------- */

  function pintarLista() {
    const p = $("lista-estado");
    const mal = fallo || !filas;
    p.className = "text-sm mt-3 text-center " + (mal ? "font-bold text-red-800 dark:text-red-300" : "text-brand-600 dark:text-brand-300");
    const texto = !filas ? (fallo ? "⚠ No se pudo leer la lista de placas. Se vuelve a intentar sola." : "Leyendo la lista de placas…")
      : fallo ? "⚠ Sin conexión: se responde con la lista de las " + hora(leida) + "."
      : filas.length ? "Lista al día · con acceso " + (esHoy() ? "hoy" : "ese día") + ": " + filas.filter((x) => P.derecho(x, dia)).length
      : "La lista está vacía: todavía nadie tiene parqueo.";
    if (p.textContent !== texto) p.textContent = texto;
    const aviso = $("otro-dia");
    aviso.classList.toggle("hidden", esHoy());
    aviso.textContent = esHoy() ? "" : "Hoy no hay parqueo del torneo. Para practicar, las respuestas son las del " + window.HoraCR.fecha(dia, { weekday: "long", day: "numeric", month: "long" }) + " y no se anota nada.";
  }

  const COLOR = {
    si: "bg-green-800 text-white",
    no: "bg-red-800 text-white",
    nada: "bg-white dark:bg-brand-900 text-brand-800 dark:text-brand-100 shadow-md",
  };

  function botonPlaca(placa) {
    const b = el("button", "bg-white text-brand-900 border border-brand-300 font-mono text-2xl font-bold tracking-wider px-4 py-3 rounded-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-accent-400", placa);
    b.type = "button"; b.dataset.placa = placa;
    b.setAttribute("aria-label", "Revisar la placa " + placa.split("").join(" "));
    b.addEventListener("click", () => { $("placa").value = placa; revisada = placa; pintar(); $("placa").blur(); });
    return b;
  }

  function opciones(titulo, lista) {
    const caja = el("div", "mt-4");
    const fila = el("div", "flex flex-wrap justify-center gap-2 mt-2");
    lista.slice(0, 6).forEach((p) => fila.append(botonPlaca(p)));
    caja.append(el("p", "font-semibold", titulo), fila);
    if (lista.length > 6) caja.append(el("p", "text-sm mt-2", "Y " + (lista.length - 6) + " más: escribe otro carácter."));
    return caja;
  }

  // Lo que toca mostrar con lo que está escrito.
  function respuesta() {
    const q = escrita();
    if (!q) return { tipo: "nada", titulo: "Escribe la placa", detalle: "La respuesta sale sola." };
    if (!filas) return { tipo: "nada", titulo: "Todavía no hay lista", detalle: "Sin la lista de placas no se puede saber. Espera un momento." };
    const r = P.revisar(q, filas, entradas, dia);
    const quien = r.x ? r.x.nombre + " " + r.x.apellidos + (r.x.delegacion ? " · " + r.x.delegacion : "") : "";
    if (r.estado === "entra") return { tipo: "si", placa: q, quien, anotar: esHoy() };
    if (r.estado === "misma_placa") return { tipo: "si", placa: q, quien, detalle: "Ya había entrado hoy a las " + hora(r.entrada.entro) + "." };
    if (r.estado === "ya_ingreso") return { tipo: "no", placa: q, quien, detalle: "Ese espacio ya se usó hoy: entró la placa " + r.entrada.placa + " a las " + hora(r.entrada.entro) + "." };
    if (r.x) return { tipo: "no", placa: q, quien, detalle: P.motivo(r.x, dia) };
    const todas = filas.flatMap(P.placas).map(P.limpia);
    // «CL123456» cuando se registró 123456: también se ofrece.
    const coinciden = todas.filter((p) => p.includes(q) || (p.length >= 5 && q.includes(p))).sort((a, b) => (b.startsWith(q) - a.startsWith(q)) || a.localeCompare(b));
    if (revisada !== q && (coinciden.length || q.length < MINIMO)) {
      return { tipo: "nada", titulo: coinciden.length ? "¿Es una de estas?" : "Sigue escribiendo…", lista: coinciden };
    }
    return { tipo: "no", placa: q, detalle: "Esta placa no está en la lista de parqueo.", parecidas: coinciden.length ? coinciden : P.parecidas(q, filas) };
  }

  let pintado = "";
  function pintar() {
    pintarLista();
    const r = respuesta();
    // Si nada cambió no se toca: el lector de pantalla lo volvería a leer cada 20 segundos.
    const firma = JSON.stringify(r);
    if (firma !== pintado) {
      pintado = firma;
      const caja = $("respuesta"); caja.textContent = "";
      caja.className = "rounded-3xl p-5 mt-4 text-center " + COLOR[r.tipo];
      caja.dataset.tipo = r.tipo;
      if (r.tipo === "nada") {
        caja.append(el("p", "text-xl font-bold", r.titulo));
        if (r.detalle) caja.append(el("p", "mt-1", r.detalle));
        if (r.lista && r.lista.length) caja.append(opciones("Toca la placa del carro:", r.lista));
      } else {
        const t = el("p", "text-3xl sm:text-5xl font-extrabold leading-tight");
        const ico = el("span", "", r.tipo === "si" ? "✅ " : "⛔ "); ico.setAttribute("aria-hidden", "true");
        t.append(ico, r.tipo === "si" ? "SÍ TIENE ACCESO" : "NO TIENE ACCESO");
        caja.append(t, el("p", "font-mono text-3xl font-bold tracking-widest mt-2", r.placa));
        if (r.detalle) caja.append(el("p", "text-lg font-semibold mt-2", r.detalle));
        if (r.quien) caja.append(el("p", "mt-1", r.quien));
        if (r.parecidas && r.parecidas.length) caja.append(opciones("Revisa si la escribiste bien. Parecidas:", r.parecidas));
      }
      $("anotar").classList.toggle("hidden", !r.anotar);
    }
    $("anotar").disabled = anotando;
    $("limpiar").classList.toggle("hidden", !escrita());
    // Un «no» se confirma con la lista recién leída, una vez por placa.
    if (r.tipo === "no" && confirmada !== r.placa) {
      confirmada = r.placa;
      if (Date.now() - leida > 3000) cargar();
    }
  }

  function siguiente() {
    $("placa").value = ""; revisada = ""; confirmada = "";
    pintar();
    $("placa").focus();
  }

  async function anotar() {
    const placa = escrita();
    if (!placa || anotando) return;
    anotando = true; pintar();
    let data, error;
    try { ({ data, error } = await window.sb.rpc("metropolitano_parqueo_entrada", { p_placa: placa })); } catch (e) { error = e; }
    anotando = false; vuelta++;
    if (error || !data) {
      pintar();
      window.Avisos.avisar("No se pudo anotar la entrada de " + placa + ": revisa el internet y toca otra vez.", { tipo: "error" });
      return;
    }
    if (data.entro) entradas.set(data.id, { inscripcion: data.id, dia: data.dia, placa: data.entro_placa, entro: data.entro });
    if (data.estado === "entra" || data.estado === "misma_placa") {
      $("anotado").textContent = "✓ Anotada la entrada de " + placa + " a las " + hora(data.entro) + ".";
      // Si mientras tanto ya escribieron otra placa, no se borra.
      if (escrita() === placa) siguiente(); else pintar();
      return;
    }
    // La base dijo que no (otra placa del mismo espacio, o cambió algo): se vuelve a leer y se pinta.
    window.Avisos.avisar(data.error || "La entrada no se anotó.", { tipo: "error" });
    pintar();
    await cargar();
  }

  $("placa").addEventListener("input", () => { revisada = ""; confirmada = ""; $("anotado").textContent = ""; pintar(); });
  // «Revisar» (o la tecla de listo): contesta con lo escrito y baja el teclado.
  // No anota la entrada: eso es siempre un toque aparte.
  $("formulario").addEventListener("submit", (ev) => { ev.preventDefault(); revisada = escrita(); pintar(); if (revisada) $("placa").blur(); });
  $("anotar").addEventListener("click", anotar);
  $("limpiar").addEventListener("click", () => { $("anotado").textContent = ""; siguiente(); });

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html?next=metropolitano-porton.html"; return; }
    const res = await cargar();
    $("loading").classList.add("hidden");
    if (res === "denegado") { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    pintar();
    setInterval(() => { if (!document.hidden) cargar(); }, CADA);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) cargar(); });
    window.addEventListener("online", () => cargar());
    $("placa").focus();
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
