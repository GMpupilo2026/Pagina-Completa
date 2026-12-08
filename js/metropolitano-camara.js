/* El código de metropolitano-camara.html: el celular de la organización que
 * hace de cámara en el Metropolitano 2026.
 *
 * Manda SOLO su video (ni sonido ni pantalla) a la sala de LiveKit de las
 * cámaras, donde lo mira la sala de control (metropolitano-camaras.html).
 * Administración elige allá cuál sale al público y con cuánto retraso; el
 * celular no decide nada de eso. El pase lo da la Edge Function
 * metropolitano-camaras, que le pregunta a la base si esta cuenta es una
 * cámara encendida con la sesión viva: al desvincular el celular, el próximo
 * pase ya no sale.
 *
 * Si se corta (el wifi de la sede, la sala que se reinicia), vuelve a entrar
 * solo, cada vez un poco más espaciado. La pantalla se queda encendida
 * (js/metropolitano-dispositivo.js) y Android la deja fija («Fijar apps»).
 *
 * Ver «Las cámaras del torneo» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let LK = null;
  let sala = null;
  let quiere = false;
  let intentos = 0;
  let reintento = null;
  let trasera = true;

  function decir(texto, error) {
    const e = $("estado");
    e.textContent = texto;
    e.classList.toggle("text-red-800", !!error);
    e.classList.toggle("dark:text-red-300", !!error);
  }

  function marcar(enVivo) {
    const s = $("senal");
    s.textContent = enVivo ? "📡 Mandando video a la sala de control" : "⏸ Sin mandar video";
    s.className = enVivo
      ? "inline-block rounded-full px-3 py-1 text-sm font-bold bg-green-700 text-white"
      : "inline-block rounded-full px-3 py-1 text-sm font-bold bg-brand-200 text-brand-900 dark:bg-brand-700 dark:text-white";
    $("empezar").classList.toggle("hidden", enVivo);
    $("girar").classList.toggle("hidden", !enVivo);
    $("detener").classList.toggle("hidden", !enVivo);
  }

  async function pase() {
    const { data, error } = await window.sb.functions.invoke("metropolitano-camaras", { body: { accion: "pase" } });
    if (error) {
      let m = error.message;
      try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch (e) { /* sin cuerpo */ }
      throw new Error(m);
    }
    if (data && data.error) throw new Error(data.error);
    if (!data || data.rol !== "camara") throw new Error("Este celular no está anotado como cámara.");
    return data;
  }

  function mostrarPropio() {
    const pub = sala && sala.localParticipant.getTrackPublication(LK.Track.Source.Camera);
    const v = $("vista");
    if (pub && pub.track) { pub.track.attach(v); v.classList.remove("hidden"); }
  }

  async function entrar() {
    if (sala) return;
    quiere = true;
    clearTimeout(reintento);
    $("empezar").disabled = true;
    decir("Conectando con la sala de control…");
    try {
      LK = LK || window.LivekitClient;
      if (!LK) throw new Error("La librería de video no cargó: recarga la página.");
      const p = await pase();
      $("numero").textContent = "Cámara " + p.numero;
      const nueva = new LK.Room({
        adaptiveStream: false,
        dynacast: true,
        videoCaptureDefaults: { facingMode: trasera ? "environment" : "user", resolution: LK.VideoPresets.h720.resolution },
        // Tres capas: la sala de control mira las chicas (muchas a la vez) y
        // la grabación para el público toma la de 720p.
        publishDefaults: { simulcast: true, videoSimulcastLayers: [LK.VideoPresets.h180, LK.VideoPresets.h360], videoEncoding: LK.VideoPresets.h720.encoding },
      });
      nueva.on(LK.RoomEvent.Disconnected, () => {
        if (sala !== nueva) return;
        sala = null;
        marcar(false);
        if (quiere) volverLuego("Se cortó la conexión.");
      });
      nueva.on(LK.RoomEvent.Reconnecting, () => decir("Se cortó un momento: reconectando…"));
      nueva.on(LK.RoomEvent.Reconnected, () => decir("Volvió la conexión."));
      sala = nueva;
      await nueva.connect(p.url, p.token);
      await nueva.localParticipant.setCameraEnabled(true);
      mostrarPropio();
      intentos = 0;
      marcar(true);
      decir("Listo: la sala de control ya ve esta cámara. Deja el celular quieto, apuntando a lo que se quiere mostrar.");
    } catch (e) {
      const fallida = sala;
      sala = null;
      if (fallida) { try { await fallida.disconnect(); } catch (_) { /* nada */ } }
      marcar(false);
      const permiso = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
      if (permiso) {
        quiere = false;
        decir("Este celular no dio permiso para usar la cámara: tócala en la barra de direcciones (o en Ajustes › Apps › Chrome › Permisos) y permite la cámara.", true);
      } else {
        volverLuego(e.message || "No se pudo conectar.");
      }
    } finally {
      $("empezar").disabled = false;
    }
  }

  function volverLuego(motivo) {
    intentos += 1;
    const s = Math.min(60, 3 * intentos);
    decir(motivo + " Se vuelve a intentar en " + s + " segundos.", true);
    clearTimeout(reintento);
    reintento = setTimeout(() => { if (quiere && !sala) entrar(); }, s * 1000);
  }

  async function detener() {
    quiere = false;
    clearTimeout(reintento);
    const s = sala;
    sala = null;
    if (s) { try { await s.disconnect(); } catch (_) { /* nada */ } }
    $("vista").classList.add("hidden");
    marcar(false);
    decir("Esta cámara dejó de mandar video. Si estaba al aire, el público deja de verla.");
    $("empezar").focus();
  }

  async function girar() {
    if (!sala) return;
    trasera = !trasera;
    const pub = sala.localParticipant.getTrackPublication(LK.Track.Source.Camera);
    try {
      if (pub && pub.track) await pub.track.restartTrack({ facingMode: trasera ? "environment" : "user" });
      mostrarPropio();
      decir(trasera ? "Usando la cámara de atrás." : "Usando la cámara de adelante (la de la pantalla).");
    } catch (e) {
      trasera = !trasera;
      decir("No se pudo cambiar de cámara: " + e.message, true);
    }
  }

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html?next=metropolitano-camara.html"; return; }
    $("empezar").addEventListener("click", entrar);
    $("detener").addEventListener("click", detener);
    $("girar").addEventListener("click", girar);
    // Con el permiso de la cámara ya dado, arranca sola (el celular se deja fijo
    // en esta página); sin él, Chrome lo pide y espera el toque.
    let dado = false;
    try { dado = (await navigator.permissions.query({ name: "camera" })).state === "granted"; } catch (e) { /* no lo dice */ }
    if (dado) entrar();
    else decir("Toca «Empezar a mandar video» y permite usar la cámara.");
  }

  marcar(false);
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
