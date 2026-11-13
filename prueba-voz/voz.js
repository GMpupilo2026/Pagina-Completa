/* ===== Prueba de la llamada de voz propia — la página (fase 0) =====
 *
 * Lo que se quiere averiguar con esta prueba, antes de tocar el sitio:
 *   1. si la voz se oye bien con mala conexión (Opus con DTX y RED);
 *   2. si los atajos (Alt + letra) chocan con NVDA, JAWS, VoiceOver o el
 *      navegador;
 *   3. si el anuncio de una jugada y la voz del profe se pisan, y si bajar el
 *      volumen de la llamada mientras se anuncia lo arregla;
 *   4. cuánto consume una clase (para el costo).
 *
 * Reglas que vienen del sitio y que valen igual acá: todo lo que pasa se dice
 * en UNA región viva; lo que escribe una persona (los nombres) va por
 * textContent; nada solo se ve (cada botón dice su estado con aria-pressed y
 * con su texto); todo se puede hacer escribiendo.
 */
(function () {
  "use strict";
  const LK = window.LivekitClient;
  const $ = (id) => document.getElementById(id);

  let sala = null;          // la Room de LiveKit
  let nombreSala = "";
  let claveProfe = null;    // solo la tiene el profe
  let soyProfe = false;
  let bytesAntes = { env: 0, rec: 0, t: 0 };
  let relojCalidad = null;

  /* ---------- Anuncios y sonidos ---------- */

  function anunciar(texto) {
    const region = $("anuncios");
    // Vaciar y volver a escribir hace que el lector repita un mismo texto
    // («Ana levantó la mano» dos veces seguidas).
    region.textContent = "";
    setTimeout(() => { region.textContent = texto; }, 50);
    if ($("decir").checked && "speechSynthesis" in window) hablar(texto, false);
  }

  let audioCtx = null;
  function sonido(notas) {
    if (!$("sonidos").checked) return;
    try {
      audioCtx = audioCtx || new AudioContext();
      let t = audioCtx.currentTime;
      for (const f of notas) {
        const osc = audioCtx.createOscillator();
        const gan = audioCtx.createGain();
        osc.frequency.value = f;
        gan.gain.setValueAtTime(0.0001, t);
        gan.gain.exponentialRampToValueAtTime(0.15, t + 0.02);
        gan.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        osc.connect(gan).connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.15);
        t += 0.12;
      }
    } catch (_) { /* sin audio: el anuncio escrito basta */ }
  }
  const SON = {
    entra: [523, 784],       // sube
    sale: [784, 523],        // baja
    mano: [988],
    palabra: [659, 784, 988],
  };

  /* ---------- Bajar la llamada mientras se anuncia una jugada ---------- */

  function volumenLlamada(v) {
    if (!sala) return;
    for (const p of sala.remoteParticipants.values()) {
      for (const pub of p.audioTrackPublications.values()) {
        if (pub.track) pub.track.setVolume(v);
      }
    }
  }

  function hablar(texto, bajarLlamada) {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = "es-CR";
    if (bajarLlamada) {
      volumenLlamada(0.25);
      const volver = () => volumenLlamada(1);
      u.onend = volver;
      u.onerror = volver;
    }
    speechSynthesis.speak(u);
  }

  /* ---------- Estado de los botones ---------- */

  const puedoHablar = () => Boolean(sala && sala.localParticipant.permissions?.canPublish);
  const micEncendido = () => Boolean(sala && sala.localParticipant.isMicrophoneEnabled);
  const manoArriba = () => Boolean(sala && sala.localParticipant.attributes?.mano === "1");

  function pintarBotones() {
    const mic = $("btn-mic");
    mic.setAttribute("aria-pressed", String(micEncendido()));
    mic.textContent = micEncendido() ? "Micrófono encendido" : "Micrófono apagado";
    const mano = $("btn-mano");
    mano.setAttribute("aria-pressed", String(manoArriba()));
    mano.textContent = manoArriba() ? "Bajar la mano" : "Levantar la mano";
    // El profe no levanta la mano.
    mano.hidden = soyProfe;
    if (soyProfe) pintarPanelProfe();
  }

  const nombreDe = (p) => p.name || p.identity;
  const esProfe = (p) => p.attributes?.rol === "profe";

  /* ---------- Acciones ---------- */

  async function alternarMic() {
    if (!sala) return;
    if (!micEncendido() && !puedoHablar()) {
      anunciar("Todavía no tienes la palabra. Levanta la mano con Alt Y.");
      return;
    }
    try {
      await sala.localParticipant.setMicrophoneEnabled(!micEncendido());
      anunciar(micEncendido() ? "Micrófono encendido." : "Micrófono apagado.");
    } catch (e) {
      anunciar("No se pudo usar el micrófono: " + (e.message || e) + ".");
    }
    pintarBotones();
  }

  async function alternarMano() {
    if (!sala || soyProfe) return;
    const subir = !manoArriba();
    try {
      await sala.localParticipant.setAttributes({ mano: subir ? "1" : "" });
      anunciar(subir ? "Levantaste la mano." : "Bajaste la mano.");
      if (subir) sonido(SON.mano);
    } catch (e) {
      anunciar("No se pudo levantar la mano: " + (e.message || e) + ".");
    }
    pintarBotones();
  }

  function quienEsta() {
    if (!sala) return;
    const otros = [...sala.remoteParticipants.values()];
    if (!otros.length) return anunciar("Estás solo en la llamada.");
    const partes = otros.map((p) => {
      const extra = [];
      if (esProfe(p)) extra.push("profe");
      if (p.attributes?.mano === "1") extra.push("con la mano levantada");
      else if (!esProfe(p) && p.permissions?.canPublish) extra.push("con la palabra");
      return nombreDe(p) + (extra.length ? ", " + extra.join(", ") : "");
    });
    anunciar(`Están ${otros.length + 1} contándote: ${partes.join("; ")}.`);
  }

  function quienHabla() {
    if (!sala) return;
    const hablan = sala.activeSpeakers.filter((p) => p.isSpeaking);
    if (!hablan.length) return anunciar("Nadie está hablando.");
    anunciar("Está hablando " + hablan.map((p) =>
      p === sala.localParticipant ? "tú" : nombreDe(p)).join(" y ") + ".");
  }

  async function darPalabra(identidad, dar) {
    const r = await fetch("/palabra", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ claveProfe, sala: nombreSala, identidad, dar }),
    });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) return anunciar(datos.error || "No se pudo cambiar la palabra.");
    if (identidad === "*") anunciar(`Les quitaste la palabra a ${datos.cuantos}.`);
  }

  /* ---------- Panel del profe ---------- */

  function pintarPanelProfe() {
    const lista = $("lista-alumnos");
    lista.textContent = "";
    const alumnos = [...sala.remoteParticipants.values()].filter((p) => !esProfe(p));
    if (!alumnos.length) {
      const li = document.createElement("li");
      li.textContent = "Todavía no hay alumnos.";
      lista.appendChild(li);
      return;
    }
    // Primero los que levantaron la mano.
    alumnos.sort((a, b) => (b.attributes?.mano === "1") - (a.attributes?.mano === "1"));
    for (const p of alumnos) {
      const li = document.createElement("li");
      const tiene = Boolean(p.permissions?.canPublish);
      const estado = p.attributes?.mano === "1" ? "levantó la mano"
        : tiene ? "tiene la palabra" : "escuchando";
      const texto = document.createElement("span");
      texto.textContent = `${nombreDe(p)}: ${estado}. `;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = tiene ? `Quitarle la palabra a ${nombreDe(p)}` : `Darle la palabra a ${nombreDe(p)}`;
      btn.addEventListener("click", () => darPalabra(p.identity, !tiene));
      li.append(texto, btn);
      lista.appendChild(li);
    }
  }

  /* ---------- Calidad y consumo ---------- */

  async function medir() {
    if (!sala) return;
    let env = 0, rec = 0;
    for (const pub of sala.localParticipant.audioTrackPublications.values()) {
      const s = pub.track && await pub.track.getSenderStats();
      if (s?.bytesSent) env += s.bytesSent;
    }
    for (const p of sala.remoteParticipants.values()) {
      for (const pub of p.audioTrackPublications.values()) {
        const s = pub.track && await pub.track.getReceiverStats();
        if (s?.bytesReceived) rec += s.bytesReceived;
      }
    }
    const ahora = performance.now();
    const seg = bytesAntes.t ? (ahora - bytesAntes.t) / 1000 : 0;
    const kbps = (a, b) => seg ? Math.max(0, Math.round(((a - b) * 8) / 1000 / seg)) : 0;
    const mb = ((env + rec) / 1e6).toLocaleString("es-CR", { maximumFractionDigits: 2 });
    const calidad = { excellent: "excelente", good: "buena", poor: "mala", lost: "perdida" }[
      sala.localParticipant.connectionQuality] || "sin medir";
    $("calidad").textContent =
      `Conexión ${calidad}. Envías ${kbps(env, bytesAntes.env)} kbps y recibes ` +
      `${kbps(rec, bytesAntes.rec)} kbps. En esta llamada van ${mb} MB.`;
    bytesAntes = { env, rec, t: ahora };
  }

  /* ---------- Entrar y salir ---------- */

  async function entrar(ev) {
    ev.preventDefault();
    const nombre = $("nombre").value.trim();
    const rol = document.querySelector('input[name="rol"]:checked').value;
    if (!nombre) return anunciar("Escribe tu nombre.");
    const btn = $("btn-entrar");
    btn.disabled = true;
    btn.textContent = "Entrando…";
    try {
      const r = await fetch("/pase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre, rol, sala: $("sala").value }),
      });
      const pase = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(pase.error || "El servidor no dio el pase.");

      soyProfe = rol === "profe";
      claveProfe = pase.claveProfe || null;
      nombreSala = pase.sala;
      sala = new LK.Room({
        adaptiveStream: true,
        dynacast: true,
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        // DTX: no manda nada en los silencios. RED: repite cada paquete en el
        // siguiente, para que una conexión mala no corte palabras.
        publishDefaults: { dtx: true, red: true },
      });
      escuchar(sala);
      await sala.connect(pase.url, pase.token);
      await sala.startAudio(); // el clic de «Entrar» deja sonar el audio
      $("entrar").hidden = true;
      $("llamada").hidden = false;
      $("panel-profe").hidden = !soyProfe;
      sonido(SON.entra);
      const otros = sala.remoteParticipants.size;
      anunciar(`Entraste a la llamada${otros ? `; hay ${otros} más` : "; todavía estás solo"}. ` +
        (soyProfe ? "Enciende el micrófono con Alt M." : "Para hablar, levanta la mano con Alt Y."));
      pintarBotones();
      relojCalidad = setInterval(medir, 5000);
      $("btn-mic").focus();
    } catch (e) {
      anunciar("No se pudo entrar: " + (e.message || e));
      sala = null;
    } finally {
      btn.disabled = false;
      btn.textContent = "Entrar a la llamada";
    }
  }

  async function salir() {
    if (!sala) return;
    await sala.disconnect(); // el evento Disconnected limpia lo demás
  }

  function limpiarAlSalir() {
    clearInterval(relojCalidad);
    $("audios").textContent = "";
    sala = null;
    bytesAntes = { env: 0, rec: 0, t: 0 };
    $("llamada").hidden = true;
    $("entrar").hidden = false;
    $("btn-entrar").focus();
  }

  function escuchar(room) {
    const E = LK.RoomEvent;
    room
      .on(E.ParticipantConnected, (p) => {
        sonido(SON.entra);
        anunciar(`Entró ${nombreDe(p)}${esProfe(p) ? ", el profe" : ""}.`);
        pintarBotones();
      })
      .on(E.ParticipantDisconnected, (p) => {
        sonido(SON.sale);
        anunciar(`Salió ${nombreDe(p)}.`);
        pintarBotones();
      })
      .on(E.TrackSubscribed, (track) => {
        if (track.kind === "audio") $("audios").appendChild(track.attach());
      })
      .on(E.TrackUnsubscribed, (track) => {
        track.detach().forEach((el) => el.remove());
      })
      .on(E.ParticipantAttributesChanged, (cambios, p) => {
        if ("mano" in cambios && p !== room.localParticipant && soyProfe && cambios.mano === "1") {
          sonido(SON.mano);
          anunciar(`${nombreDe(p)} levantó la mano.`);
        }
        pintarBotones();
      })
      .on(E.ParticipantPermissionsChanged, (antes, p) => {
        const ahora = Boolean(p.permissions?.canPublish);
        const tenia = Boolean(antes?.canPublish);
        if (p === room.localParticipant && ahora !== tenia) {
          if (ahora) {
            sonido(SON.palabra);
            // El micrófono no se enciende solo: quien recibe la palabra decide.
            anunciar("El profe te dio la palabra. Enciende el micrófono con Alt M.");
          } else {
            anunciar("El profe te quitó la palabra. Tu micrófono se apagó.");
          }
        }
        pintarBotones();
      })
      .on(E.LocalTrackUnpublished, () => pintarBotones())
      .on(E.ConnectionQualityChanged, (calidad, p) => {
        if (p === room.localParticipant && calidad === LK.ConnectionQuality.Poor) {
          anunciar("Tu conexión está mala; puede que se corte la voz.");
        }
      })
      .on(E.Reconnecting, () => anunciar("Se cortó la conexión. Reconectando…"))
      .on(E.Reconnected, () => anunciar("Volviste a la llamada."))
      .on(E.Disconnected, () => {
        sonido(SON.sale);
        anunciar("Saliste de la llamada.");
        limpiarAlSalir();
      });
  }

  /* ---------- Teclado y comandos escritos ---------- */

  // e.code (no e.key): la tecla física, igual en teclado español o inglés.
  // Alt sin Ctrl: Ctrl+Alt es AltGr en el teclado español (Ctrl+Alt+Q da «@»).
  // Alt+Mayúsculas tampoco: en Windows cambia el idioma del teclado.
  const ATAJOS = {
    KeyM: alternarMic,
    KeyY: alternarMano,
    KeyQ: quienEsta,
    KeyW: quienHabla,
    KeyX: salir,
  };
  document.addEventListener("keydown", (e) => {
    if (!sala || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const accion = ATAJOS[e.code];
    if (!accion) return;
    e.preventDefault();
    accion();
  });

  const COMANDOS = [
    [/^(micro|micr[oó]fono|mic)$/, alternarMic],
    [/^mano$/, alternarMano],
    [/^qui[eé]n est[aá]$/, quienEsta],
    [/^qui[eé]n habla$/, quienHabla],
    [/^salir$/, salir],
  ];
  $("comando").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const texto = e.target.value.trim().toLowerCase();
    const hallado = COMANDOS.find(([re]) => re.test(texto));
    if (hallado) { hallado[1](); e.target.value = ""; }
    else anunciar("No entendí ese comando. Prueba con micrófono, mano, quién está, quién habla o salir.");
  });

  /* ---------- Botones ---------- */

  $("form-entrar").addEventListener("submit", entrar);
  $("btn-mic").addEventListener("click", alternarMic);
  $("btn-mano").addEventListener("click", alternarMano);
  $("btn-quien").addEventListener("click", quienEsta);
  $("btn-habla").addEventListener("click", quienHabla);
  $("btn-salir").addEventListener("click", salir);
  $("btn-silenciar-todos").addEventListener("click", () => darPalabra("*", false));
  $("btn-jugada").addEventListener("click", () => hablar($("jugada").value, $("bajar").checked));

  fetch("/estado").then((r) => r.json()).then((s) => {
    if (!s.configurado) anunciar("Falta la clave de LiveKit en prueba-voz/.env: la página abre, pero todavía no conecta.");
  }).catch(() => {});
})();

/*! rev bfb5bbb0d2d82f9f */
