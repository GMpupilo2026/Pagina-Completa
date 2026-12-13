/* La entrada de la Mesa del árbitro (mesa-arbitro.html). Desde el 19/11/2026 hay UNA sola Mesa del árbitro: la del evento,
   con su organización (centroamericano-mesas.html) y la tablet de cada árbitro (centroamericano-arbitro.html). Esta página:

   - revisa la licencia (`tengo_herramienta('mesa-arbitro')`) y muestra «¿Sobre qué vas a trabajar?»: Pareo Integral o
     chess-results, que llevan a la organización del evento;
   - «¿Te dieron mesas?»: el enlace, el QR o el código de 8 letras que dio otro árbitro principal, y abre la tablet. Los dos
     códigos tienen la misma forma (8 letras del mismo alfabeto): primero se prueba como código de la tablet
     (centroamericano-codigo) y, si no existe, como código de adjunto de Pareo Integral (pareo-publicar), que abre la
     vista del adjunto en Pareo;
   - «Consultar sin anotar»: el corrector del reloj y el reglamento (js/mesa-arbitro-consultas.js);
   - los enlaces viejos de la mesa de «Dirijo solo», retirada: #adjunto=… y #codigo=… siguen sirviendo (van a la vista del
     adjunto en Pareo, que es lo mismo que hacían) y #solo explica dónde quedó.

   Ver «Una sola Mesa del árbitro» en docs/decisiones/juegos-y-torneos.md. */
(function () {
  "use strict";

  // Lo que se pega: un enlace de la tablet, la puerta corta, un enlace de adjunto de Pareo, un token o un código.
  // Solo se arman direcciones de este sitio: de un enlace pegado se toma el dato, nunca la dirección entera.
  const ALFABETO = /^[A-HJKMNP-Z2-9]{8}$/;
  function leerEntrada(texto) {
    const t = String(texto || "").trim();
    let m;
    if ((m = /centroamericano-arbitro\.html#(?:t=)?([0-9a-f]{64})\b/i.exec(t))) return { tipo: "token", valor: m[1].toLowerCase() };
    if ((m = /^#?(?:t=)?([0-9a-f]{64})$/i.exec(t))) return { tipo: "token", valor: m[1].toLowerCase() };
    if ((m = /#adjunto=([a-z0-9]{8}(?:&[a-z]+=[0-9a-z-]+)*)/i.exec(t))) return { tipo: "adjunto", valor: m[1] };
    if ((m = /\/m\/([A-Za-z0-9 -]{8,12})\s*$/.exec(t)) || (m = /#c=([A-Za-z0-9 -]{8,12})\s*$/.exec(t))) {
      const c = m[1].toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (ALFABETO.test(c)) return { tipo: "codigo-tablet", valor: c };
    }
    const c = t.toUpperCase().replace(/[\s-]/g, "");
    if (ALFABETO.test(c)) return { tipo: "codigo", valor: c };
    return null;
  }

  // En Node (verificar-mesa-arbitro-entrada.js) solo se prueba la lectura de lo pegado.
  if (typeof module !== "undefined" && module.exports) { module.exports = { leerEntrada }; return; }
  const $ = (id) => document.getElementById(id);

  // Los enlaces de antes, antes de revisar nada: un adjunto con su enlace no necesita la licencia de la Mesa.
  const hash = location.hash || "";
  if (/^#adjunto=/.test(hash) || /^#codigo(=|$)/.test(hash)) { location.replace("pareo.html" + hash); return; }

  // El código de la tablet: lo canjea centroamericano-codigo (con su freno de intentos). null si no existe.
  async function canjearTablet(codigo) {
    const { data, error } = await window.sb.functions.invoke("centroamericano-codigo", { body: { codigo } });
    let d = data;
    if (error && error.context && typeof error.context.json === "function") { try { d = await error.context.json(); } catch (e) { /* sin cuerpo */ } }
    if (d && d.ok === true && /^[0-9a-f]{64}$/.test(String(d.token))) return d.token;
    if (error && !d) throw new Error("No hubo respuesta. Revisa tu conexión.");
    return null;
  }

  async function abrirMisMesas(ev) {
    ev.preventDefault();
    const estado = $("mm-estado"), boton = $("mm-entrar"), campo = $("mm-entrada");
    const e = leerEntrada(campo.value);
    if (!e) { estado.textContent = "No entendí eso. Pega el enlace completo o escribe el código de 8 letras (por ejemplo K7M2-9QXA)."; campo.focus(); return; }
    if (e.tipo === "token") { location.href = "centroamericano-arbitro.html#" + e.valor; return; }
    if (e.tipo === "adjunto") { location.href = "pareo.html#adjunto=" + e.valor; return; }
    if (e.tipo === "codigo-tablet") { location.href = "centroamericano-arbitro.html#c=" + e.valor; return; }
    boton.disabled = true;
    estado.textContent = "Buscando ese código…";
    try {
      const token = await canjearTablet(e.valor);
      if (token) { location.href = "centroamericano-arbitro.html#" + token; return; }
      const r = window.PareoPublicar ? await window.PareoPublicar.entrarAdjunto(e.valor.toLowerCase()) : { ok: false };
      if (r && r.ok) { location.href = "pareo.html#adjunto=" + e.valor.toLowerCase() + "&m=" + r.desde + "-" + r.hasta; return; }
      estado.textContent = "No encontramos ese código. Revísalo con quien te lo dio: puede estar vencido o apagado.";
      campo.focus();
    } catch (err) {
      estado.textContent = (err && err.message) || "No se pudo buscar el código. Revisa tu conexión.";
    } finally {
      boton.disabled = false;
    }
  }

  function pintarRitmo() {
    const r = window.MesaConsultas && window.MesaConsultas.ritmo("general");
    $("c-ritmo").textContent = "Ritmo: " + window.MesaArbitro.textoRitmo(r || window.MesaArbitro.RITMO_POR_DEFECTO) + (r ? "." : " (sin confirmar: toca «Cambiar el ritmo» si no es el de tu torneo).");
  }

  // ------------------------------------------------------------- tus eventos

  // Los eventos de esta cuenta (centroamericano_mis_eventos: los suyos y los de su equipo). Abrir uno lleva a la organización
  // con ?evento=NOMBRE: esa ventana es SOLO de ese evento y no se cambia desde ella (para otro, se vuelve aquí). Así nada de
  // un evento se mezcla con otro. Ver «Tus eventos» en docs/decisiones/juegos-y-torneos.md.
  let eventos = [];
  const destinoDe = (nombre) => "centroamericano-mesas.html?evento=" + encodeURIComponent(nombre) + "#claves";
  const texto = (tag, clase, t) => { const n = document.createElement(tag); n.className = clase; n.textContent = t; return n; };

  function pintarEventos() {
    const verArchivados = $("me-archivados").checked;
    const lista = eventos.filter((e) => verArchivados || !e.archivado);
    $("me-vacio").hidden = lista.length > 0;
    if (!lista.length) $("me-vacio").textContent = eventos.length
      ? "No hay eventos sin archivar. Marca «Mostrar los archivados» para verlos."
      : "Todavía no tienes ningún evento. Agrega uno abajo: su nombre y con qué torneos trabajas.";
    $("me-lista").replaceChildren(...lista.map((e) => {
      const partes = [e.torneos ? e.torneos + (e.torneos === 1 ? " torneo" : " torneos") : "sin torneos todavía"];
      partes.push(e.soy_dueno ? "es tuyo" : "de tu equipo" + (e.dueno ? " (" + e.dueno + ")" : ""));
      if (e.archivado) partes.push("archivado");
      const abrir = document.createElement("a");
      abrir.href = destinoDe(e.evento);
      abrir.className = "bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-3 py-1.5 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
      abrir.textContent = "Abrir";
      abrir.setAttribute("aria-label", "Abrir el evento " + e.evento);
      const info = document.createElement("div");
      info.className = "min-w-0";
      info.append(texto("p", "font-semibold break-words", e.evento + (e.archivado ? " (archivado)" : "")), texto("p", "text-xs text-brand-500 dark:text-brand-300", partes.join(" · ")));
      const li = document.createElement("li");
      li.dataset.evento = e.evento;
      li.className = "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-100 dark:border-brand-800 px-3 py-2";
      li.append(info, abrir);
      return li;
    }));
  }

  async function cargarEventos() {
    const { data, error } = await window.sb.rpc("centroamericano_mis_eventos");
    if (error) { $("me-vacio").hidden = false; $("me-vacio").textContent = "No se pudieron leer tus eventos: " + error.message; return; }
    eventos = data || [];
    pintarEventos();
  }

  // Un evento nuevo: se abre vacío en la organización (pestaña Claves), donde se pega la clave o se vinculan los torneos.
  // Si el nombre ya existe, no se crea otro: se manda a abrir el que está en la lista.
  function nuevoEvento(ev) {
    ev.preventDefault();
    const estado = $("me-nuevo-estado"), campo = $("me-nombre");
    const nombre = campo.value.replace(/\s+/g, " ").trim();
    if (!nombre) { estado.textContent = "Ponle un nombre al evento (así se juntan sus torneos y se archivan juntos)."; campo.focus(); return; }
    const igual = eventos.find((e) => e.evento.toLowerCase() === nombre.toLowerCase());
    if (igual) { estado.textContent = "Ya tienes un evento que se llama «" + igual.evento + "». Ábrelo de la lista de arriba, para no mezclar sus torneos."; return; }
    location.href = destinoDe(nombre);
  }

  async function init() {
    const { data: { session } } = await window.sb.auth.getSession();
    $("loading").classList.add("hidden");
    if (!session) { location.href = "login.html?next=mesa-arbitro.html"; return; }
    const { data: puede, error } = await window.sb.rpc("tengo_herramienta", { p_herramienta: "mesa-arbitro" });
    if (error || puede !== true) { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    const aviso = $("aviso-solo");
    if (aviso && /^#solo$/.test(location.hash)) { aviso.hidden = false; aviso.setAttribute("tabindex", "-1"); aviso.focus(); }
    $("mm-form").addEventListener("submit", abrirMisMesas);
    $("me-archivados").addEventListener("change", pintarEventos);
    $("me-nuevo-form").addEventListener("submit", nuevoEvento);
    cargarEventos();
    if (window.MesaConsultas) {
      pintarRitmo();
      $("c-reloj").addEventListener("click", () => window.MesaConsultas.reloj({ ritmo: window.MesaConsultas.ritmo("general") }));
      $("c-reglamento").addEventListener("click", () => window.MesaConsultas.reglamento({ ritmo: window.MesaConsultas.ritmo("general") }));
      $("c-ritmo-cambiar").addEventListener("click", async () => {
        const nuevo = await window.MesaConsultas.cambiarRitmo("general");
        if (nuevo) { pintarRitmo(); window.Avisos.avisar("Ritmo guardado: " + window.MesaArbitro.textoRitmo(nuevo) + "."); }
      });
    }
  }

  init().catch((e) => { $("loading").classList.add("hidden"); window.Avisos.avisar("No se pudo abrir la herramienta: " + ((e && e.message) || e), { tipo: "error" }); });
})();

/*! rev bfb5bbb0d2d82f9f */
