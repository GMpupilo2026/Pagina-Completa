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
 * SIN INTERNET (js/metropolitano-porton-sin-red.js): la página y la última
 * lista quedan en el celular, así que se abre y contesta sin señal. Lo que se
 * anota queda guardado con su hora y se manda solo al volver la señal; arriba
 * dice cuántas faltan, y si la base no aceptó alguna, sale en «Más». Con mala
 * señal no se espera más de unos segundos: queda en la cola y sigue la fila.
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
  const S = window.PortonSinRed;
  const CADA = 20000;
  const ESPERA = 6000;       // cuánto se espera a la base antes de guardar en el celular
  const MINIMO = 3;          // desde cuántos caracteres puede decir que no

  let filas = null;          // las inscripciones con parqueo; null = todavía no hay lista
  let entradas = new Map();  // id de la inscripción → su entrada del día
  let crudas = [];           // las entradas como las dio la base (de armar() sale «entradas»)
  let leida = null;          // cuándo se leyó la lista por última vez (ms)
  let fallo = false;         // la última lectura falló
  let alDia = false;         // ya se leyó de la base en esta visita (si no, es la guardada)
  let vuelta = 0;            // sube al anotar: una lectura que empezó antes ya no vale
  let revisada = "";         // la placa que se pidió revisar aunque esté a medias
  let confirmada = "";       // la placa en rojo por la que ya se volvió a leer la lista
  let anotando = false;
  let manuales = [];         // los carros que se dejaron pasar para cobrarles después
  let deLaBase = [];         // esos mismos, sin los que esperan en este celular
  let bajando = false;       // se está guardando la página en el celular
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

  // Sin señal, el pedido puede quedarse colgado: pasado un rato cuenta como falla.
  function conLimite(pedido, ms) {
    return new Promise((listo) => {
      const reloj = setTimeout(() => listo({ error: { message: "sin respuesta" } }), ms);
      Promise.resolve(pedido).then((r) => { clearTimeout(reloj); listo(r); }, (e) => { clearTimeout(reloj); listo({ error: e || {} }); });
    });
  }
  // Un «no» de la base, y no una falla de la red o del servidor: no se reintenta.
  const esNo = (error) => /^(42501|P0001|22|23)/.test((error && error.code) || "");
  const sinSenal = () => navigator.onLine === false;
  const pendientes = () => S.cola().filter((x) => !x.error);

  // El día, las entradas y los carros por cobrar: lo de la base más lo que
  // espera en este celular. Si los dos dicen algo, vale lo de la base.
  function armar() {
    dia = P.diaDeParqueo(window.HoraCR.hoy());
    const cola = pendientes();
    const mias = cola.filter((x) => x.tipo === "entrada").map((x) => ({ inscripcion: x.id, dia: x.dia, placa: x.placa, entro: x.entro }));
    if (filas) entradas = P.entradas(filas, mias.concat(crudas).filter((e) => e.dia === dia), dia);
    manuales = deLaBase.concat(cola.filter((x) => x.tipo === "manual" && !deLaBase.some((m) => m.dia === x.dia && m.placa === x.placa))
      .map((x) => ({ id: x.clave, dia: x.dia, placa: x.placa, nombre: x.nombre, entro: x.entro, cobrado: false })));
  }
  let saliendo = false;      // cerrando la sesión: una lectura en camino no la vuelve a guardar
  function guardar() { if (!saliendo && filas && leida) S.guardarLista(S.cuentaGuardada(), { filas, crudas, manuales: deLaBase, leida }); }

  async function cargar() {
    if (sinSenal()) { fallo = true; armar(); pintar(); return "fallo"; }
    await enviar();
    const esta = vuelta;
    const d = P.diaDeParqueo(window.HoraCR.hoy());
    const [lista, ent, man] = await conLimite(Promise.all([
      window.sb.rpc("metropolitano_parqueo_lista"),
      window.sb.from("metropolitano_parqueo_entradas").select("*").eq("dia", d).range(0, 999),
      window.sb.rpc("metropolitano_parqueo_manual_porton"),
    ]), 15000).then((r) => (Array.isArray(r) ? r : [r, {}, {}]));
    if (lista.error && lista.error.code === "42501") { S.borrarLista(); return "denegado"; }
    if (lista.error || ent.error || !Array.isArray(lista.data)) { fallo = true; armar(); pintar(); return "fallo"; }
    if (esta !== vuelta) return cargar();   // se anotó una entrada mientras se leía
    filas = lista.data;
    crudas = ent.data || [];
    if (!man.error && Array.isArray(man.data)) deLaBase = man.data;
    leida = Date.now(); fallo = false; alDia = true;
    armar(); guardar();
    pintar();
  }

  /* ---------- lo que se anotó sin señal ---------- */

  // La entrada que contestó la base, para no esperar a la próxima lectura.
  function ponerEntrada(data) {
    if (data.entro) crudas = crudas.filter((e) => !(e.inscripcion === data.id && e.dia === data.dia)).concat({ inscripcion: data.id, dia: data.dia, placa: data.entro_placa, entro: data.entro });
  }
  function ponerManual(f) { deLaBase = deLaBase.filter((m) => m.id !== f.id).concat(f); }

  let enviando = false;
  async function enviar() {
    if (enviando || sinSenal()) return;
    enviando = true;
    try {
      for (const x of pendientes()) {
        const entrada = () => conLimite(window.sb.rpc("metropolitano_parqueo_entrada", { p_placa: x.placa, p_entro: x.entro }), 15000);
        let r = x.tipo === "entrada" ? await entrada()
          : await conLimite(window.sb.rpc("metropolitano_parqueo_manual_anotar", { p_placa: x.placa, p_nombre: x.nombre, p_telefono: x.telefono, p_entro: x.entro }), 15000);
        let comoEntrada = x.tipo === "entrada";
        // Mientras no había señal le verificaron el pago: no debe nada, entró.
        if (!comoEntrada && r.data && r.data.estado === "tiene_acceso") { comoEntrada = true; r = await entrada(); }
        // Sin permiso (lo apagaron, o es otra cuenta) se guarda: sale cuando se pueda.
        if (r.error ? !esNo(r.error) || r.error.code === "42501" : !r.data) break;
        vuelta++;
        const data = r.data || {};
        if (r.error || !data.ok) S.rechazar(x.clave, data.error || "La base no la aceptó.");
        else S.quitar(x.clave);
        if (comoEntrada) ponerEntrada(data); else if (data.fila) ponerManual(data.fila);
        armar(); pintar(); pintarMas();
      }
    } finally { enviando = false; }
  }

  /* ---------- lo que se pinta ---------- */

  // La hora de la lista, con el día si no es de hoy.
  const deCuando = () => (window.HoraCR.dia(leida) === window.HoraCR.hoy() ? "las " : P.diaCorto(window.HoraCR.dia(leida)) + " a las ") + hora(leida);

  function pintarLista() {
    const p = $("lista-estado");
    const mal = fallo || !filas;
    p.classList.toggle("porton-mal", mal);
    const n = pendientes().length, malas = S.cola().length - n;
    const cola = (n ? " · " + n + (n === 1 ? " anotada" : " anotadas") + " sin enviar" : "") + (malas ? " · ⚠ " + malas + " por revisar en «Más»" : "");
    const texto = (!filas ? (fallo ? "⚠ No se pudo leer la lista de placas. Se vuelve a intentar sola." : "Leyendo la lista de placas…")
      : fallo ? "⚠ Sin conexión: se responde con la lista de " + deCuando()
      : !alDia ? "Buscando la lista nueva: por ahora, la de " + deCuando()
      : filas.length ? "Lista al día · con acceso " + (esHoy() ? "hoy" : "ese día") + ": " + filas.filter((x) => P.derecho(x, dia)).length + (S.paginaGuardada() ? " · ✓ sirve sin internet" : "")
      : "La lista está vacía: todavía nadie tiene parqueo.") + cola;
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
    const quien = r.x ? P.nombre(r.x) + (r.x.delegacion ? " · " + r.x.delegacion : "") : "";
    if (r.estado === "entra") return { tipo: "si", placa: q, quien, anotar: esHoy() };
    const hoyManual = manuales.find((m) => m.placa === q && m.dia === dia);
    if (hoyManual) return { tipo: "si", placa: q, quien: hoyManual.nombre, detalle: "Ya se dejó pasar hoy a las " + hora(hoyManual.entro) + (hoyManual.cobrado ? "." : ", para cobrarle después.") };
    if (r.estado === "misma_placa") return { tipo: "si", placa: q, quien, detalle: "Ya había entrado hoy a las " + hora(r.entrada.entro) + "." };
    const debe = manuales.filter((m) => m.placa === q && !m.cobrado).map((m) => P.diaCorto(m.dia));
    const deuda = debe.length ? "Debe el parqueo de: " + debe.join(", ") + "." : "";
    const nombre = r.x ? P.nombre(r.x) : (manuales.filter((m) => m.placa === q).pop() || {}).nombre || "";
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
    const r = P.revisar(placa, filas, entradas, dia);
    const entro = new Date().toISOString();
    anotando = true; pintar();
    const { data, error } = sinSenal() ? { error: {} } : await conLimite(window.sb.rpc("metropolitano_parqueo_entrada", { p_placa: placa }), ESPERA);
    anotando = false; vuelta++;
    const lista = (texto) => {
      $("anotado").textContent = texto;
      // Si mientras tanto ya escribieron otra placa, no se borra.
      if (escrita() === placa) siguiente(); else pintar();
    };
    if (error || !data) {
      if (!esNo(error) && r.x && S.agregar({ tipo: "entrada", placa, id: r.x.id, dia: window.HoraCR.hoy(), entro })) {
        armar();
        lista("✓ Anotada " + placa + " a las " + hora(entro) + ", en este celular. Se envía sola al volver el internet.");
        return;
      }
      pintar();
      window.Avisos.avisar(esNo(error) ? "La base no dejó anotar a " + placa + ": " + error.message : "No se pudo anotar la entrada de " + placa + ": revisa el internet y toca otra vez.", { tipo: "error" });
      return;
    }
    ponerEntrada(data); armar(); guardar();
    if (data.estado === "entra" || data.estado === "misma_placa") { lista("✓ Anotada la entrada de " + placa + " a las " + hora(data.entro) + "."); return; }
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
    const entro = new Date().toISOString();
    const { data, error } = sinSenal() ? { error: {} } : await conLimite(window.sb.rpc("metropolitano_parqueo_manual_anotar", { p_placa: placa, p_nombre: nombre, p_telefono: telefono }), ESPERA);
    guardando = false; $("m-guardar").disabled = false; vuelta++;
    if (error || !data) {
      if (!esNo(error) && S.agregar({ tipo: "manual", placa, nombre, telefono, dia: window.HoraCR.hoy(), entro })) {
        armar();
        return listo("✓ " + placa + " puede pasar. Quedó en este celular y se envía sola al volver el internet.");
      }
      errorManual("No se pudo guardar " + placa + ": revisa el internet y toca otra vez.");
      return;
    }
    if (!data.ok) {
      if (data.estado === "tiene_acceso") { window.Avisos.avisar(data.error, { tipo: "info" }); cerrarManual(); await cargar(); }
      else errorManual(data.error || "No se guardó.");
      return;
    }
    ponerManual(data.fila); armar(); guardar();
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

  // La parte «Sin internet» de «Más».
  function pintarMas() {
    const esperan = pendientes(), n = esperan.length;
    $("sin-red-estado").textContent = bajando ? "Descargando…"
      : !leida || !S.paginaGuardada() ? "⚠ Todavía no está descargada en este celular: hace falta internet para bajarla."
      : "✓ Descargada en este celular: " + filas.flatMap(P.placas).length + " placas, con la lista de " + deCuando();
    $("sin-red-bajar").disabled = bajando;
    const ul = $("sin-red-cola"); ul.textContent = "";
    if (n) ul.append(el("li", "", "Sin enviar: " + esperan.map((x) => x.placa + " (" + hora(x.entro) + ")").join(", ") + ". Salen solas al volver el internet."));
    S.cola().filter((x) => x.error).forEach((x) => {
      const li = el("li", "porton-rechazada");
      const b = el("button", "porton-chico", "Ya lo vi"); b.type = "button";
      b.setAttribute("aria-label", "Ya lo vi: quitar el aviso de la placa " + x.placa);
      b.addEventListener("click", () => { S.quitar(x.clave); pintar(); pintarMas(); $("sin-red-bajar").focus(); });
      li.append(el("span", "", "⚠ " + x.placa + ", " + P.diaCorto(x.dia) + " a las " + hora(x.entro) + ": pasó sin internet y la base no la anotó. " + x.error), b);
      ul.append(li);
    });
  }
  async function descargar() {
    if (bajando) return;
    bajando = true; pintarMas();
    const [, pagina] = await Promise.all([cargar(), S.guardarPagina()]);
    bajando = false; pintar(); pintarMas();
    return pagina && !fallo;
  }
  $("sin-red-bajar").addEventListener("click", async () => {
    const ok = await descargar();
    if (!ok) $("sin-red-estado").textContent = "⚠ No se pudo descargar ahora: revisa el internet. " + (leida && S.paginaGuardada() ? "Sigue guardada la lista de " + deCuando() : "");
    $("sin-red-bajar").focus();
  });

  $("mas").addEventListener("click", async () => {
    pintarMas();
    $("mas-dialogo").showModal();
    $("mas-quien").textContent = "";
    const { data } = await window.sb.auth.getSession();
    const e = window.MetroDispositivo.ultimo();
    const u = data.session && data.session.user;
    $("mas-quien").textContent = "Entraste como " + (e ? e.nombre : (u && u.email) || "—") + ".";
    if (!u) { $("mas-quien").textContent = "Sin internet no se puede ver con qué cuenta entraste."; return; }
    // La cuenta del portón no puede abrir lo del equipo organizador.
    $("mas-dialogo").querySelectorAll(".porton-solo-equipo").forEach((x) => x.classList.toggle("hidden", !!e));
  });
  $("mas-cerrar").addEventListener("click", () => $("mas-dialogo").close());
  $("mas-dialogo").addEventListener("close", () => $("placa").focus());
  $("salir").addEventListener("click", async () => {
    const n = pendientes().length;
    if (!(await window.Avisos.confirmar("Para volver a usar el portón en este celular hay que entrar otra vez, con internet. La lista descargada se borra."
      + (n ? " Hay " + n + (n === 1 ? " anotada" : " anotadas") + " sin enviar: quedan en este celular y salen cuando alguien vuelva a entrar aquí al portón." : ""), { titulo: "¿Cerrar tu sesión?", aceptar: "Cerrar mi sesión" }))) return;
    saliendo = true;
    S.borrarLista();
    await window.sb.auth.signOut({ scope: "local" });
    location.href = "login.html?next=metropolitano-porton.html";
  });

  function mostrar() {
    $("loading").classList.add("hidden");
    if (!$("app").classList.contains("hidden")) return;
    document.documentElement.classList.add("porton-pantalla");
    $("app").classList.remove("hidden");
    pintarCompleta();
    pintar();
    $("placa").focus();
  }
  function denegar() {
    $("loading").classList.add("hidden"); $("app").classList.add("hidden");
    document.documentElement.classList.remove("porton-pantalla");
    $("denegado").classList.remove("hidden");
  }
  // La franja y el apagado del celular arrancan al abrir; sin señal no pudieron.
  // Y sin esa vigilancia nadie mantiene la pantalla encendida.
  function despertar() {
    if (document.hidden) return;
    if (!sinSenal() && !window.MetroDispositivo.ultimo()) window.MetroDispositivo.vigilar();
    else if (sinSenal()) window.MetroDispositivo.despertar();
  }

  async function iniciar() {
    const alLogin = () => { S.borrarLista(); window.location.href = "login.html?next=metropolitano-porton.html"; };
    const cuenta = S.cuentaGuardada();
    // Lo guardado contesta ya, sin esperar a la red ni a la sesión: sin señal y
    // con el token vencido, supabase-js tarda medio minuto en decir que no puede.
    const g = S.leerLista(cuenta);
    if (g) {
      filas = g.filas; crudas = g.crudas || []; deLaBase = g.manuales || []; leida = g.leida;
      fallo = sinSenal(); armar(); mostrar();
    }
    if (!sinSenal()) {
      const { data } = await window.sb.auth.getSession();
      // Sin sesión, pero con la guardada todavía ahí, es que no hubo señal para renovarla.
      if (!data.session && !S.cuentaGuardada()) return alLogin();
    } else if (!cuenta) return alLogin();
    if ((await cargar()) === "denegado") return denegar();
    mostrar();
    if (sinSenal()) despertar();
    else S.guardarPagina().then(() => { pintar(); });
    setInterval(() => { if (!document.hidden) cargar(); }, CADA);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { cargar(); despertar(); } });
    window.addEventListener("online", async () => { await cargar(); despertar(); if (!S.paginaGuardada()) S.guardarPagina().then(() => pintar()); });
    window.addEventListener("offline", () => { fallo = true; pintar(); despertar(); });
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
