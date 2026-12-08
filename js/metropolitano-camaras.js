/* El código de metropolitano-camaras.html: la sala de control de las cámaras
 * del Metropolitano 2026.
 *
 * Mira en vivo (uno o dos segundos) todas las cámaras: los celulares de la
 * organización con la función «camara» (metropolitano-camara.html). Entra a
 * la sala de LiveKit oculta y sin publicar nada; el pase lo da la Edge
 * Function metropolitano-camaras, que le pregunta a la base quién es quién.
 *
 * Administración, además, decide qué sale al público (una cámara o ninguna)
 * y con cuánto retraso (de 0 a 60 minutos): la página pública
 * (metropolitano-en-vivo.html) solo recibe lo que ya es más viejo que el
 * retraso, y eso lo recorta el worker, no esta página. El equipo de la
 * organización ve las cámaras y lo que está al aire, sin los botones.
 *
 * Ver «Las cámaras del torneo» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let LK = null;
  let sala = null;
  let rol = null;
  let quiere = true;
  let intentos = 0;
  let transmision = { camara: null, retraso_s: 900 };
  let grabando = null;     // la lista de grabaciones activas de LiveKit, o null si no se supo
  const tarjetas = new Map();   // identidad → { li, video, nombre }

  const esCamara = (identidad) => /^camara-[0-9a-f-]{36}$/i.test(identidad);
  const idDe = (identidad) => identidad.slice("camara-".length);

  function estado(texto, error) {
    const e = $("estado");
    e.textContent = texto;
    e.classList.toggle("text-red-800", !!error);
    e.classList.toggle("dark:text-red-300", !!error);
  }

  async function funcion(body) {
    const { data, error } = await window.sb.functions.invoke("metropolitano-camaras", { body });
    if (error) {
      let m = error.message;
      try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch (e) { /* sin cuerpo */ }
      throw new Error(m);
    }
    if (data && data.error) throw new Error(data.error);
    return data;
  }

  const minutos = (s) => {
    if (!s) return "sin retraso";
    const m = s / 60;
    return (Number.isInteger(m) ? m : m.toFixed(1).replace(".", ",")) + (m === 1 ? " minuto" : " minutos") + " de retraso";
  };

  function nombreDe(p) {
    const a = p.attributes || {};
    return (p.name || "Cámara") + (a.nombre && a.nombre !== p.name ? " · " + a.nombre : "");
  }

  // ------------------------------------------------------------- las tarjetas

  function tarjeta(p) {
    let t = tarjetas.get(p.identity);
    if (t) return t;
    const li = document.createElement("li");
    li.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md overflow-hidden";
    li.dataset.identidad = p.identity;
    const video = document.createElement("video");
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.className = "w-full aspect-video bg-black object-contain";
    const pie = document.createElement("div");
    pie.className = "p-3 space-y-2";
    const fila = document.createElement("div");
    fila.className = "flex flex-wrap items-center gap-2";
    const nombre = document.createElement("h3");
    nombre.className = "font-semibold";
    const aire = document.createElement("span");
    aire.className = "hidden rounded-full px-2.5 py-0.5 text-xs font-bold bg-red-700 text-white";
    aire.textContent = "🔴 AL AIRE";
    fila.append(nombre, aire);
    pie.append(fila);
    video.setAttribute("aria-label", "");
    if (rol === "organiza") {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "poner bg-brand-800 hover:bg-brand-700 text-white text-sm font-semibold px-3 py-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 disabled:opacity-60";
      b.addEventListener("click", () => ponerAlAire(idDe(p.identity), b));
      pie.append(b);
    }
    li.append(video, pie);
    $("camaras").append(li);
    t = { li, video, nombre, aire };
    tarjetas.set(p.identity, t);
    return t;
  }

  function pintarTarjeta(p) {
    const t = tarjeta(p);
    t.nombre.textContent = nombreDe(p);
    t.video.setAttribute("aria-label", "Lo que ve " + nombreDe(p));
    const alAire = transmision.camara === idDe(p.identity);
    t.aire.classList.toggle("hidden", !alAire);
    t.li.classList.toggle("ring-4", alAire);
    t.li.classList.toggle("ring-red-700", alAire);
    const b = t.li.querySelector("button.poner");
    if (b) {
      b.textContent = alAire ? "Está al aire" : "📺 Poner al aire";
      b.disabled = alAire;
    }
  }

  function quitarTarjeta(identidad) {
    const t = tarjetas.get(identidad);
    if (t) t.li.remove();
    tarjetas.delete(identidad);
  }

  function pintarTodo() {
    if (sala) sala.remoteParticipants.forEach((p) => { if (esCamara(p.identity)) pintarTarjeta(p); });
    const n = tarjetas.size;
    $("vacio").classList.toggle("hidden", n > 0);
    $("cuantas").textContent = n ? (n === 1 ? "1 cámara conectada" : n + " cámaras conectadas") : "";
    pintarAire();
  }

  // ------------------------------------------------------------- lo que está al aire

  function pintarAire() {
    const id = transmision.camara;
    const p = id && sala ? sala.remoteParticipants.get("camara-" + id) : null;
    const nombre = p ? nombreDe(p) : null;
    const texto = $("aire-texto");
    if (!id) {
      texto.textContent = "Ahora no hay ninguna cámara al aire: el público ve el aviso de que no hay transmisión.";
    } else {
      texto.textContent = "Al aire: " + (nombre || "una cámara que ahora no está conectada") + ", con " + minutos(transmision.retraso_s) + ".";
    }
    // La grabación termina sola si el celular sale de la sala: se avisa.
    const caida = id && grabando && !grabando.some((g) => g.identidad === "camara-" + id);
    $("aire-caida").classList.toggle("hidden", !caida);
    if ($("quitar")) $("quitar").disabled = !id;
    if ($("retraso") && document.activeElement !== $("retraso")) $("retraso").value = String(transmision.retraso_s / 60).replace(".", ",");
  }

  async function leerTransmision() {
    const { data, error } = await window.sb.from("metropolitano_transmision").select("camara, retraso_s, cambiado_en").maybeSingle();
    if (!error && data) transmision = data;
    if (transmision.camara) {
      try { grabando = (await funcion({ accion: "estado" })).grabando || []; } catch (e) { grabando = null; }
    } else {
      grabando = null;
    }
    pintarTodo();
  }

  function retrasoElegido() {
    const crudo = String($("retraso").value || "").trim().replace(",", ".");
    const m = Number(crudo);
    if (crudo === "" || !isFinite(m) || m < 0 || m > 60) return null;
    return Math.round(m * 60);
  }

  async function ponerAlAire(camara, boton) {
    const retraso = retrasoElegido();
    if (retraso === null) { window.Avisos.avisar("El retraso va de 0 a 60 minutos.", { tipo: "error" }); $("retraso").focus(); return; }
    if (retraso === 0) {
      const sigue = await window.Avisos.confirmar("Sin retraso, quien mire la transmisión ve los tableros casi en vivo y podría pasarle jugadas a un jugador. ¿Ponerla así?", { titulo: "¿Sin retraso?", aceptar: "Poner al aire sin retraso", peligro: true });
      if (!sigue) return;
    }
    if (boton) boton.disabled = true;
    estado("Poniendo la cámara al aire…");
    try {
      await funcion({ accion: "aire", camara, retraso_s: retraso });
      estado("Listo. El público la empieza a ver dentro de " + (retraso ? minutos(retraso).replace(" de retraso", "") : "unos segundos") + ".");
    } catch (e) {
      estado(e.message, true);
      window.Avisos.avisar(e.message, { tipo: "error" });
    }
    await leerTransmision();
  }

  async function quitarDelAire() {
    const sigue = await window.Avisos.confirmar("El público deja de ver la transmisión (lo que ya iba con retraso se corta cuando llegue a este momento).", { titulo: "¿Quitar la transmisión del aire?", aceptar: "Quitar del aire", peligro: true });
    if (!sigue) return;
    $("quitar").disabled = true;
    try {
      await funcion({ accion: "aire", camara: null, retraso_s: transmision.retraso_s });
      estado("Ya no hay ninguna cámara al aire.");
    } catch (e) {
      estado(e.message, true);
      window.Avisos.avisar(e.message, { tipo: "error" });
    }
    await leerTransmision();
  }

  async function guardarRetraso(ev) {
    ev.preventDefault();
    const retraso = retrasoElegido();
    if (retraso === null) { window.Avisos.avisar("El retraso va de 0 a 60 minutos.", { tipo: "error" }); $("retraso").focus(); return; }
    try {
      const { data, error } = await window.sb.rpc("metropolitano_transmision_poner", { p_camara: transmision.camara, p_retraso_s: retraso, p_solo_retraso: true });
      if (error) throw new Error(error.message);
      if (data && data.ok === false) throw new Error(data.error || "No se pudo.");
      estado("Retraso guardado: " + minutos(retraso) + ".");
    } catch (e) {
      window.Avisos.avisar(e.message, { tipo: "error" });
    }
    await leerTransmision();
  }

  // ------------------------------------------------------------- la sala de LiveKit

  async function entrar() {
    if (sala || !quiere) return;
    try {
      LK = LK || window.LivekitClient;
      if (!LK) throw new Error("La librería de video no cargó: recarga la página.");
      const p = await funcion({ accion: "pase" });
      const nueva = new LK.Room({ adaptiveStream: true, dynacast: true });
      nueva.on(LK.RoomEvent.TrackSubscribed, (track, pub, part) => {
        if (!esCamara(part.identity) || track.kind !== "video") return;
        const t = tarjeta(part);
        track.attach(t.video);
        pintarTodo();
      });
      nueva.on(LK.RoomEvent.ParticipantConnected, (part) => { if (esCamara(part.identity)) pintarTodo(); });
      nueva.on(LK.RoomEvent.ParticipantDisconnected, (part) => { quitarTarjeta(part.identity); pintarTodo(); });
      nueva.on(LK.RoomEvent.ParticipantAttributesChanged, () => pintarTodo());
      nueva.on(LK.RoomEvent.Disconnected, () => {
        if (sala !== nueva) return;
        sala = null;
        tarjetas.forEach((_, k) => quitarTarjeta(k));
        pintarTodo();
        if (quiere) { intentos += 1; estado("Se cortó la conexión con las cámaras: se vuelve a intentar…", true); setTimeout(entrar, Math.min(30, 3 * intentos) * 1000); }
      });
      sala = nueva;
      await nueva.connect(p.url, p.token);
      intentos = 0;
      estado("");
      pintarTodo();
    } catch (e) {
      const fallida = sala;
      sala = null;
      if (fallida) { try { await fallida.disconnect(); } catch (_) { /* nada */ } }
      estado(e.message || "No se pudo entrar a las cámaras.", true);
      intentos += 1;
      if (quiere) setTimeout(entrar, Math.min(60, 5 * intentos) * 1000);
    }
  }

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html?next=metropolitano-camaras.html"; return; }
    const { data: q, error } = await window.sb.rpc("metropolitano_camaras_quien");
    if (error || !q || q.rol === "camara") {
      $("loading").classList.add("hidden");
      $("denegado").classList.remove("hidden");
      return;
    }
    rol = q.rol;
    $("loading").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("mandos").classList.toggle("hidden", rol !== "organiza");
    if (rol === "organiza") {
      $("form-retraso").addEventListener("submit", guardarRetraso);
      $("quitar").addEventListener("click", quitarDelAire);
    }
    await leerTransmision();
    entrar();
    setInterval(() => { if (!document.hidden) leerTransmision(); }, 15000);
    window.addEventListener("pagehide", () => { quiere = false; if (sala) sala.disconnect(); });
  }

  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
