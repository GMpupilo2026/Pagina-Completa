/* El código de metropolitano-camara.html: el celular de la organización que
 * hace de cámara en el Metropolitano 2026.
 *
 * Publica SOLO su video (ni sonido ni pantalla) en Cloudflare Realtime, de
 * donde lo toma la sala de control (metropolitano-camaras.html).
 * Administración elige allá cuál sale al público y con cuánto retraso; el
 * celular no decide nada de eso. La sesión la abre la Edge Function
 * metropolitano-camaras, que le pregunta a la base si esta cuenta es una
 * cámara encendida con la sesión viva, y la anota; después el celular
 * renueva la señal cada 20 segundos (metropolitano_camara_senal): si deja de
 * hacerlo, la sala de control lo da por desconectado.
 *
 * Si se corta (el wifi de la sede, la conexión que se cae), vuelve a
 * publicar solo, cada vez un poco más espaciado. La pantalla se queda
 * encendida (js/metropolitano-dispositivo.js) y Android la deja fija
 * («Fijar apps»).
 *
 * Ver «Las cámaras del torneo» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const W = window.MetropolitanoWebrtc;
  const BITS = 1500000;      // 1,5 Mbps: 720p nítido para una sala quieta
  let pc = null;
  let video = null;          // la pista de la cámara
  let sesion = null;
  let quiere = false;
  let intentos = 0;
  let reintento = null;
  let latido = null;
  let caida = null;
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

  // El video sale con la forma de la pantalla: con el celular parado, vertical
  // (y el público lo ve angosto, con franjas negras). Pantalla completa y la
  // orientación fijada de lado lo dejan horizontal aunque la rotación
  // automática esté apagada. Chrome solo deja fijarla en pantalla completa y
  // después de un toque; si no se puede (iPhone), queda el aviso.
  const PUEDE_FIJAR = !!(screen.orientation && screen.orientation.lock && document.documentElement.requestFullscreen);
  async function fijarDeLado() {
    if (!PUEDE_FIJAR) return;
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      await screen.orientation.lock("landscape");
    } catch (e) { /* el aviso de «vertical» sigue diciendo qué hacer */ }
  }

  function revisarForma() {
    const v = $("vista");
    const vertical = !!video && v.videoHeight > v.videoWidth;
    $("vertical").classList.toggle("hidden", !vertical);
    $("acostar").classList.toggle("hidden", !(PUEDE_FIJAR && video && (vertical || !document.fullscreenElement)));
  }

  function capturar() {
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: trasera ? "environment" : "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } },
    });
  }

  function mostrarPropio() {
    const v = $("vista");
    v.srcObject = video ? new MediaStream([video]) : null;
    v.classList.toggle("hidden", !video);
    revisarForma();
  }

  function soltar() {
    clearInterval(latido);
    clearTimeout(caida);
    if (pc) { try { pc.close(); } catch (e) { /* nada */ } }
    pc = null;
    sesion = null;
  }

  async function entrar() {
    if (pc) return;
    quiere = true;
    clearTimeout(reintento);
    $("empezar").disabled = true;
    decir("Conectando con la sala de control…");
    try {
      if (!video || video.readyState === "ended") video = (await capturar()).getVideoTracks()[0];
      mostrarPropio();
      const nueva = W.conexion();
      pc = nueva;
      const tr = nueva.addTransceiver(video, { direction: "sendonly" });
      try {
        const p = tr.sender.getParameters();
        p.encodings = (p.encodings && p.encodings.length ? p.encodings : [{}]).map((e) => Object.assign(e, { maxBitrate: BITS }));
        await tr.sender.setParameters(p);
      } catch (e) { /* el navegador elige */ }
      nueva.addEventListener("connectionstatechange", () => {
        if (pc !== nueva) return;
        const s = nueva.connectionState;
        if (s === "connected") { clearTimeout(caida); return; }
        // «disconnected» a veces se arregla solo; si en 8 s no volvió, se rehace.
        if (s === "disconnected") { clearTimeout(caida); caida = setTimeout(() => { if (pc === nueva && nueva.connectionState !== "connected") cortada(); }, 8000); }
        if (s === "failed" || s === "closed") cortada();
      });
      await nueva.setLocalDescription(await nueva.createOffer());
      await W.candidatos(nueva);
      const r = await W.funcion({ accion: "publicar", sdp: nueva.localDescription.sdp, mid: tr.mid });
      if (pc !== nueva) return;
      sesion = r.sesion;
      await nueva.setRemoteDescription({ type: "answer", sdp: r.sdp });
      latido = setInterval(renovar, 20000);
      intentos = 0;
      marcar(true);
      decir("Listo: la sala de control ya ve esta cámara. Deja el celular quieto, apuntando a lo que se quiere mostrar.");
    } catch (e) {
      soltar();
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

  async function renovar() {
    if (!sesion) return;
    const { data, error } = await window.sb.rpc("metropolitano_camara_senal", { p_sesion: sesion });
    if (error || (data && data.ok === false)) decir("No se pudo avisar a la sala de control que esta cámara sigue: " + (error ? error.message : data.error), true);
  }

  function cortada() {
    soltar();
    marcar(false);
    if (quiere) volverLuego("Se cortó la conexión.");
  }

  function volverLuego(motivo) {
    intentos += 1;
    const s = Math.min(60, 3 * intentos);
    decir(motivo + " Se vuelve a intentar en " + s + " segundos.", true);
    clearTimeout(reintento);
    reintento = setTimeout(() => { if (quiere && !pc) entrar(); }, s * 1000);
  }

  function detener() {
    quiere = false;
    clearTimeout(reintento);
    soltar();
    if (video) { video.stop(); video = null; }
    mostrarPropio();
    marcar(false);
    decir("Esta cámara dejó de mandar video. Si estaba al aire, el público deja de verla.");
    $("empezar").focus();
  }

  async function girar() {
    if (!pc) return;
    trasera = !trasera;
    try {
      const nueva = (await capturar()).getVideoTracks()[0];
      const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
      if (sender) await sender.replaceTrack(nueva);
      if (video) video.stop();
      video = nueva;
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
    const { data: q } = await window.sb.rpc("metropolitano_camaras_quien");
    if (q && q.rol === "camara") $("numero").textContent = "Cámara " + q.numero;
    $("empezar").addEventListener("click", () => { fijarDeLado(); entrar(); });
    $("acostar").addEventListener("click", fijarDeLado);
    $("vista").addEventListener("resize", revisarForma);
    $("vista").addEventListener("loadedmetadata", revisarForma);
    document.addEventListener("fullscreenchange", revisarForma);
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
