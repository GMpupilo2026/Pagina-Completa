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
 *   - Quien no tiene acceso puede pasar igual: «Dejar pasar y cobrarle después»
 *     pide el nombre y el celular y lo guarda la base
 *     (metropolitano_parqueo_manual_anotar) para cobrarle luego
 *     (js/metropolitano-por-cobrar.js). Un día sin parqueo se puede practicar:
 *     no se guarda nada y lo dice.
 *
 * LA PANTALLA ocupa todo el celular, pensada de forma horizontal: a la
 * izquierda se escribe y a la derecha sale la respuesta. El teclado es propio
 * (los campos llevan inputmode="none"): de forma horizontal, el del celular
 * tapa la pantalla entera. Un teclado de verdad también escribe. Instalada
 * como app (manifest-metropolitano-porton.json) se abre ya así; en el
 * navegador, «Pantalla completa» la pone y la gira.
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
  let manuales = [];         // los carros que se dejaron pasar para cobrarles después
  let manual = null;         // la placa que se está anotando a mano, o null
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
    let lista, ent, man;
    try {
      [lista, ent, man] = await Promise.all([
        window.sb.rpc("metropolitano_parqueo_lista"),
        window.sb.from("metropolitano_parqueo_entradas").select("*").eq("dia", d).range(0, 999),
        window.sb.rpc("metropolitano_parqueo_manual_porton"),
      ]);
    } catch (e) { lista = { error: e }; ent = {}; man = {}; }
    if (lista.error && lista.error.code === "42501") return "denegado";
    if (lista.error || ent.error || !Array.isArray(lista.data)) { fallo = true; pintar(); return "fallo"; }
    if (esta !== vuelta) return cargar();   // se anotó una entrada mientras se leía
    dia = d;
    filas = lista.data;
    entradas = new Map((ent.data || []).map((e) => [e.inscripcion, e]));
    if (!man.error && Array.isArray(man.data)) manuales = man.data;
    leida = Date.now(); fallo = false;
    pintar();
  }

  /* ---------- lo que se pinta ---------- */

  function pintarLista() {
    const p = $("lista-estado");
    const mal = fallo || !filas;
    p.classList.toggle("porton-mal", mal);
    const texto = !filas ? (fallo ? "⚠ No se pudo leer la lista de placas. Se vuelve a intentar sola." : "Leyendo la lista de placas…")
      : fallo ? "⚠ Sin conexión: se responde con la lista de las " + hora(leida) + "."
      : filas.length ? "Lista al día · con acceso " + (esHoy() ? "hoy" : "ese día") + ": " + filas.filter((x) => P.derecho(x, dia)).length
      : "La lista está vacía: todavía nadie tiene parqueo.";
    if (p.textContent !== texto) p.textContent = texto;
    const aviso = $("otro-dia");
    aviso.classList.toggle("hidden", esHoy());
    aviso.textContent = esHoy() ? "" : "Hoy no hay parqueo del torneo. Para practicar, contesta por el " + window.HoraCR.fecha(dia, { weekday: "long", day: "numeric", month: "long" }) + " y no se anota nada.";
  }

  function botonPlaca(placa) {
    const b = el("button", "porton-placa", placa);
    b.type = "button"; b.dataset.placa = placa;
    b.setAttribute("aria-label", "Revisar la placa " + placa.split("").join(" "));
    b.addEventListener("click", () => { $("placa").value = placa; revisada = placa; pintar(); $("placa").focus(); });
    return b;
  }

  function opciones(titulo, lista) {
    const caja = el("div", "porton-opciones");
    const fila = el("div", "porton-placas");
    lista.slice(0, 6).forEach((p) => fila.append(botonPlaca(p)));
    caja.append(el("p", "", titulo), fila);
    if (lista.length > 6) caja.append(el("p", "", "Y " + (lista.length - 6) + " más: escribe otro carácter."));
    return caja;
  }

  // Lo que toca mostrar con lo que está escrito.
  function respuesta() {
    const q = manual || escrita();
    if (!q) return { tipo: "nada", titulo: "Escribe la placa", detalle: "La respuesta sale sola." };
    if (!filas) return { tipo: "nada", titulo: "Todavía no hay lista", detalle: "Sin la lista de placas no se puede saber. Espera un momento." };
    const r = P.revisar(q, filas, entradas, dia);
    const quien = r.x ? r.x.nombre + " " + r.x.apellidos + (r.x.delegacion ? " · " + r.x.delegacion : "") : "";
    if (r.estado === "entra") return { tipo: "si", placa: q, quien, anotar: esHoy() };
    const hoyManual = manuales.find((m) => m.placa === q && m.dia === dia);
    if (hoyManual) return { tipo: "si", placa: q, quien: hoyManual.nombre, detalle: "Ya se dejó pasar hoy a las " + hora(hoyManual.entro) + (hoyManual.cobrado ? "." : ", para cobrarle después.") };
    if (r.estado === "misma_placa") return { tipo: "si", placa: q, quien, detalle: "Ya había entrado hoy a las " + hora(r.entrada.entro) + "." };
    const debe = manuales.filter((m) => m.placa === q && !m.cobrado).map((m) => P.diaCorto(m.dia));
    const deuda = debe.length ? "Debe el parqueo de: " + debe.join(", ") + "." : "";
    const nombre = r.x ? r.x.nombre + " " + r.x.apellidos : (manuales.filter((m) => m.placa === q).pop() || {}).nombre || "";
    if (r.estado === "ya_ingreso") return { tipo: "no", placa: q, quien, nombre, deuda, detalle: "Ese espacio ya se usó hoy: entró la placa " + r.entrada.placa + " a las " + hora(r.entrada.entro) + "." };
    if (r.x) return { tipo: "no", placa: q, quien, nombre, deuda, detalle: P.motivo(r.x, dia) };
    const todas = filas.flatMap(P.placas).map(P.limpia);
    // «CL123456» cuando se registró 123456: también se ofrece.
    const coinciden = todas.filter((p) => p.includes(q) || (p.length >= 5 && q.includes(p))).sort((a, b) => (b.startsWith(q) - a.startsWith(q)) || a.localeCompare(b));
    if (!manual && revisada !== q && (coinciden.length || q.length < MINIMO)) {
      return { tipo: "nada", titulo: coinciden.length ? "¿Es una de estas?" : "Sigue escribiendo…", lista: coinciden };
    }
    return { tipo: "no", placa: q, nombre, deuda, detalle: "Esta placa no está en la lista de parqueo.", parecidas: coinciden.length ? coinciden : P.parecidas(q, filas) };
  }

  const P_VALIDA = /^[A-Z0-9]{2,10}$/;   // la misma regla de la base
  let pintado = "";
  function pintar() {
    pintarLista();
    const r = respuesta();
    // Si nada cambió no se toca: el lector de pantalla lo volvería a leer cada 20 segundos.
    const firma = JSON.stringify([r, manual]);
    if (firma !== pintado) {
      pintado = firma;
      const caja = $("respuesta"); caja.textContent = "";
      caja.dataset.tipo = r.tipo;
      $("contesta").dataset.tipo = r.tipo;
      if (r.tipo === "nada") {
        caja.append(el("p", "porton-titulo", r.titulo));
        if (r.detalle) caja.append(el("p", "porton-detalle", r.detalle));
        if (r.lista && r.lista.length) caja.append(opciones("Toca la placa del carro:", r.lista));
      } else {
        const t = el("p", "porton-veredicto");
        const ico = el("span", "porton-marca", r.tipo === "si" ? "✓" : "✕"); ico.setAttribute("aria-hidden", "true");
        t.append(ico, r.tipo === "si" ? "SÍ TIENE ACCESO" : "NO TIENE ACCESO");
        caja.append(t, el("p", "porton-la-placa", r.placa));
        if (r.detalle) caja.append(el("p", "porton-detalle", r.detalle));
        if (r.deuda) caja.append(el("p", "porton-detalle", r.deuda));
        if (r.quien) caja.append(el("p", "porton-quien", r.quien));
        if (!manual && r.parecidas && r.parecidas.length) caja.append(opciones("Revisa si la escribiste bien. Parecidas:", r.parecidas));
      }
      $("dejar").classList.toggle("hidden", r.tipo !== "no" || !P_VALIDA.test(r.placa));
      $("anotar").classList.toggle("hidden", !r.anotar);
    }
    $("anotar").disabled = anotando;
    $("limpiar").classList.toggle("hidden", !escrita());
    $("anotado").classList.toggle("hidden", !$("anotado").textContent);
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
  $("formulario").addEventListener("submit", (ev) => { ev.preventDefault(); revisada = escrita(); pintar(); });
  $("anotar").addEventListener("click", anotar);
  $("limpiar").addEventListener("click", () => { $("anotado").textContent = ""; siguiente(); });

  /* ---------- dejar pasar y cobrarle después ---------- */

  // El teclado escribe en mayúsculas: el nombre se guarda como un nombre.
  const comoNombre = (t) => t.trim().replace(/\s+/g, " ").toLocaleLowerCase("es").replace(/(^|[\s'-])(\S)/g, (m, a, b) => a + b.toLocaleUpperCase("es"));

  function abrirManual() {
    const r = respuesta();
    if (r.tipo !== "no") return;
    manual = r.placa;
    $("m-nombre").value = (r.nombre || "").toLocaleUpperCase("es"); $("m-telefono").value = ""; $("m-acepta").checked = false; errorManual("");
    pintarModo();
    (r.nombre ? $("m-telefono") : $("m-nombre")).focus();
  }

  function cerrarManual() {
    manual = null;
    pintarModo();
    $("placa").focus();
  }

  function pintarModo() {
    const si = manual !== null;
    $("formulario").classList.toggle("hidden", si); $("manual").classList.toggle("hidden", !si);
    $("acciones").classList.toggle("hidden", si); $("manual-acciones").classList.toggle("hidden", !si);
    pintar();
  }

  // Dentro del panel: un cartel encima taparía la placa y el teclado.
  function errorManual(texto) { $("m-error").textContent = texto; $("m-error").classList.toggle("hidden", !texto); }

  let guardando = false;
  async function guardarManual() {
    if (guardando || manual === null) return;
    const placa = manual, nombre = comoNombre($("m-nombre").value), telefono = $("m-telefono").value.replace(/[^0-9+]/g, "");
    const falta = (id, texto) => { errorManual(texto); $(id).focus(); };
    errorManual("");
    if (nombre.length < 2) return falta("m-nombre", "Escribe el nombre.");
    if (!/^\+?[0-9]{8,15}$/.test(telefono)) return falta("m-telefono", "Escribe el celular completo: 8 números.");
    if (!$("m-acepta").checked) return falta("m-acepta", "Pregúntale si está de acuerdo en dejar sus datos y marca la casilla.");
    const listo = (texto) => { $("anotado").textContent = texto; manual = null; pintarModo(); siguiente(); };
    if (!esHoy()) return listo("Práctica: " + placa + " habría pasado. No se guardó nada.");
    guardando = true; $("m-guardar").disabled = true;
    let data, error;
    try { ({ data, error } = await window.sb.rpc("metropolitano_parqueo_manual_anotar", { p_placa: placa, p_nombre: nombre, p_telefono: telefono })); } catch (e) { error = e; }
    guardando = false; $("m-guardar").disabled = false; vuelta++;
    if (error || !data) {
      errorManual("No se pudo guardar " + placa + ": revisa el internet y toca otra vez.");
      return;
    }
    if (!data.ok) {
      if (data.estado === "tiene_acceso") { window.Avisos.avisar(data.error, { tipo: "info" }); cerrarManual(); await cargar(); }
      else errorManual(data.error || "No se guardó.");
      return;
    }
    manuales = manuales.filter((m) => m.id !== data.fila.id).concat(data.fila);
    listo(data.estado === "ya_estaba" ? placa + " ya estaba anotada hoy, a las " + hora(data.fila.entro) + "." : "✓ " + placa + " puede pasar. Quedó anotada para cobrarle después.");
  }

  $("dejar").addEventListener("click", abrirManual);
  ["m-nombre", "m-telefono", "m-acepta"].forEach((id) => $(id).addEventListener("input", () => errorManual("")));
  $("m-cancelar").addEventListener("click", cerrarManual);
  $("manual").addEventListener("submit", (ev) => {
    ev.preventDefault();
    // Con la tecla de listo en el nombre, se pasa al celular.
    if (document.activeElement === $("m-nombre") && !$("m-telefono").value) { $("m-telefono").focus(); return; }
    guardarManual();
  });

  /* ---------- el teclado propio ---------- */

  const TECLAS = {
    placa: ["1234567890", "QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM<"],
    "m-nombre": ["QWERTYUIOP", "ASDFGHJKLÑ", "ZXCVBNM<", "ÁÉÍÓÚ_>"],
    "m-telefono": ["123", "456", "789", "+0<"],
  };
  const ESPECIAL = { "<": ["⌫", "Borrar"], _: ["espacio", "Espacio"], ">": ["Celular →", "Pasar al celular"], "+": ["+", "Más"] };
  let campo = null;

  function teclear(t) {
    const c = $(campo);
    if (t === ">") { $("m-telefono").focus(); return; }
    let a = c.selectionStart, b = c.selectionEnd;
    if (a === null) { a = b = c.value.length; }
    if (t === "<") { if (a === b) a = Math.max(0, a - 1); c.setRangeText("", a, b, "end"); }
    else if (c.value.length - (b - a) < c.maxLength) c.setRangeText(t === "_" ? " " : t, a, b, "end");
    c.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function pintarTeclado(id) {
    if (campo === id) return;
    campo = id;
    const caja = $("teclado"); caja.textContent = ""; caja.dataset.campo = id;
    TECLAS[id].forEach((f) => {
      const fila = el("div", "porton-fila");
      [...f].forEach((t) => {
        const b = el("button", "porton-tecla" + (ESPECIAL[t] && t !== "+" ? " porton-tecla-ancha" : ""), ESPECIAL[t] ? ESPECIAL[t][0] : t);
        b.type = "button"; b.dataset.tecla = t; b.tabIndex = -1;   // con teclado de verdad se escribe directo
        if (ESPECIAL[t]) b.setAttribute("aria-label", ESPECIAL[t][1]);
        // Que tocar una tecla no le quite el cursor al campo.
        b.addEventListener("pointerdown", (ev) => ev.preventDefault());
        b.addEventListener("mousedown", (ev) => ev.preventDefault());
        b.addEventListener("click", () => teclear(t));
        // Borrar sin soltar: vacía el campo.
        if (t === "<") {
          let reloj = null;
          b.addEventListener("pointerdown", () => { reloj = setTimeout(() => { const c = $(campo); c.value = ""; c.dispatchEvent(new Event("input", { bubbles: true })); }, 600); });
          ["pointerup", "pointerleave", "pointercancel"].forEach((n) => b.addEventListener(n, () => clearTimeout(reloj)));
          b.addEventListener("contextmenu", (ev) => ev.preventDefault());
        }
        fila.append(b);
      });
      caja.append(fila);
    });
  }
  Object.keys(TECLAS).forEach((id) => $(id).addEventListener("focus", () => pintarTeclado(id)));
  pintarTeclado("placa");

  /* ---------- toda la pantalla, instalar y «Más» ---------- */

  const comoApp = () => window.MetroDispositivo.comoApp();
  function pintarCompleta() {
    const ya = !!document.fullscreenElement;
    $("completa-texto").textContent = ya ? "Salir de pantalla completa" : "Pantalla completa";
    // El iPhone no la da, y como app en Android ya está así.
    $("completa").classList.toggle("hidden", !document.documentElement.requestFullscreen || (!ya && comoApp() && innerWidth > innerHeight));
  }
  $("completa").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        await document.documentElement.requestFullscreen({ navigationUI: "hide" });
        // Solo un celular o una tableta giran: en la computadora no se puede, y no importa.
        if (screen.orientation && screen.orientation.lock) await screen.orientation.lock("landscape").catch(() => {});
      }
    } catch (e) { /* el navegador no quiso: la pantalla sirve igual */ }
    $("placa").focus();
  });
  document.addEventListener("fullscreenchange", pintarCompleta);
  window.addEventListener("resize", pintarCompleta);

  let instalacion = null;
  window.addEventListener("beforeinstallprompt", (ev) => { ev.preventDefault(); instalacion = ev; $("instalar").classList.remove("hidden"); });
  window.addEventListener("appinstalled", () => { instalacion = null; $("instalar").classList.add("hidden"); window.Avisos.avisar("Instalada: ábrela desde el ícono «Portón Metro».", { tipo: "ok" }); });
  $("instalar").addEventListener("click", async () => {
    if (!instalacion) return;
    const ev = instalacion; instalacion = null; $("instalar").classList.add("hidden");
    ev.prompt();
    try { await ev.userChoice; } catch (e) { /* lo cerró */ }
  });

  $("mas").addEventListener("click", async () => {
    $("mas-dialogo").showModal();
    const { data } = await window.sb.auth.getSession();
    const e = window.MetroDispositivo.ultimo();
    const u = data.session && data.session.user;
    $("mas-quien").textContent = "Entraste como " + (e ? e.nombre : (u && u.email) || "—") + ".";
    // La cuenta del portón no puede abrir lo del equipo organizador.
    $("mas-dialogo").querySelectorAll(".porton-solo-equipo").forEach((x) => x.classList.toggle("hidden", !!e));
  });
  $("mas-cerrar").addEventListener("click", () => $("mas-dialogo").close());
  $("mas-dialogo").addEventListener("close", () => $("placa").focus());
  $("salir").addEventListener("click", async () => {
    if (!(await window.Avisos.confirmar("Para volver a usar el portón en este celular hay que entrar otra vez.", { titulo: "¿Cerrar tu sesión?", aceptar: "Cerrar mi sesión" }))) return;
    await window.sb.auth.signOut({ scope: "local" });
    location.href = "login.html?next=metropolitano-porton.html";
  });

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html?next=metropolitano-porton.html"; return; }
    const res = await cargar();
    $("loading").classList.add("hidden");
    if (res === "denegado") { $("denegado").classList.remove("hidden"); return; }
    document.documentElement.classList.add("porton-pantalla");
    $("app").classList.remove("hidden");
    pintarCompleta();
    pintar();
    setInterval(() => { if (!document.hidden) cargar(); }, CADA);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) cargar(); });
    window.addEventListener("online", () => cargar());
    $("placa").focus();
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
