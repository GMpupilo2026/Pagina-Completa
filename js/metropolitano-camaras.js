/* El código de metropolitano-camaras.html: la sala de control de las cámaras
 * del Metropolitano 2026.
 *
 * Mira en vivo (uno o dos segundos) todas las cámaras: los celulares de la
 * organización con la función «camara» (metropolitano-camara.html), que
 * publican su video en Cloudflare Realtime. Cada pocos segundos le pregunta
 * a la Edge Function metropolitano-camaras qué cámaras tienen señal y pide el
 * video de las que todavía no tiene (o que volvieron a conectarse con otra
 * sesión), todo en UNA conexión.
 *
 * Administración, además, decide qué sale al público (una cámara o ninguna)
 * y con cuánto retraso (de 0 a 60 minutos), y LA COMPUTADORA QUE PONE LA
 * CÁMARA AL AIRE ES LA QUE LA GRABA: con MediaRecorder, en pedazos de unos 4
 * segundos (cada pedazo es un archivo entero, que se puede reproducir solo),
 * que sube a la Edge Function y esta guarda en R2. Si otra computadora tiene
 * la sala abierta, no graba (la base anota un solo grabador por tramo); puede
 * tomar la grabación con «Grabar desde esta computadora». La página pública
 * (metropolitano-en-vivo.html) solo recibe lo que ya es más viejo que el
 * retraso, y eso lo recorta el worker, no esta página. El equipo de la
 * organización ve las cámaras y lo que está al aire, sin los botones.
 *
 * Ver «Las cámaras del torneo» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const W = window.MetropolitanoWebrtc;
  const TROZO_MS = 4000;
  const BITS = 1500000;
  // Primero MP4 (lo reproduce también el iPhone); si el navegador no lo graba, WebM.
  const FORMATOS = [
    { mime: "video/mp4;codecs=avc1", codec: "avc1" },
    { mime: "video/webm;codecs=vp8", codec: "vp8" },
    { mime: "video/webm;codecs=vp9", codec: "vp9" },
  ];

  let rol = null;
  let transmision = { camara: null, retraso_s: 900, grabador: null };
  let camaras = [];                 // las que tienen señal: { id, numero, nombre, sesion }
  const tarjetas = new Map();       // id → { li, video, nombre, aire, nota }
  const pistas = new Map();         // id → MediaStreamTrack
  const pedidas = new Map();        // id → la sesión de la cámara cuyo video ya se pidió
  const mids = new Map();           // mid → id
  let pc = null;
  let sesion = null;
  let cola = Promise.resolve();     // las operaciones sobre la sesión, de a una
  let cerrando = false;

  // El número de grabador de esta pestaña: inventado una vez, guardado mientras
  // la pestaña siga abierta (al recargar sigue siendo la misma grabadora).
  const miGrabador = (() => {
    let g = sessionStorage.getItem("metropolitano_grabador");
    if (!/^[a-z0-9]{24}$/.test(g || "")) {
      g = Array.from(crypto.getRandomValues(new Uint8Array(24)), (x) => (x % 36).toString(36)).join("");
      sessionStorage.setItem("metropolitano_grabador", g);
    }
    return g;
  })();

  function estado(texto, error) {
    const e = $("estado");
    e.textContent = texto;
    e.classList.toggle("text-red-800", !!error);
    e.classList.toggle("dark:text-red-300", !!error);
  }

  const minutos = (s) => {
    if (!s) return "sin retraso";
    const m = s / 60;
    return (Number.isInteger(m) ? m : m.toFixed(1).replace(".", ",")) + (m === 1 ? " minuto" : " minutos") + " de retraso";
  };
  const nombreDe = (c) => "Cámara " + c.numero + (c.nombre && c.nombre !== "Cámara " + c.numero ? " · " + c.nombre : "");

  // ------------------------------------------------------------- las tarjetas

  function tarjeta(c) {
    let t = tarjetas.get(c.id);
    if (t) return t;
    const li = document.createElement("li");
    li.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md overflow-hidden";
    li.dataset.camara = c.id;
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
    const nota = document.createElement("p");
    nota.className = "nota hidden text-sm text-brand-600 dark:text-brand-300";
    pie.append(fila, nota);
    if (rol === "organiza") {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "poner bg-brand-800 hover:bg-brand-700 text-white text-sm font-semibold px-3 py-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 disabled:opacity-60";
      b.addEventListener("click", () => ponerAlAire(c.id, b));
      pie.append(b);
    }
    li.append(video, pie);
    $("camaras").append(li);
    t = { li, video, nombre, aire, nota };
    tarjetas.set(c.id, t);
    return t;
  }

  function pintarTodo() {
    for (const c of camaras) {
      const t = tarjeta(c);
      t.nombre.textContent = nombreDe(c);
      t.video.setAttribute("aria-label", "Lo que ve " + nombreDe(c));
      const alAire = transmision.camara === c.id;
      t.aire.classList.toggle("hidden", !alAire);
      t.li.classList.toggle("ring-4", alAire);
      t.li.classList.toggle("ring-red-700", alAire);
      const b = t.li.querySelector("button.poner");
      if (b) {
        b.textContent = alAire ? "Está al aire" : "📺 Poner al aire";
        b.disabled = alAire;
      }
    }
    for (const [id, t] of tarjetas) {
      if (!camaras.some((c) => c.id === id)) { t.li.remove(); tarjetas.delete(id); }
    }
    const n = camaras.length;
    $("vacio").classList.toggle("hidden", n > 0);
    $("cuantas").textContent = n ? (n === 1 ? "1 cámara conectada" : n + " cámaras conectadas") : "";
    pintarAire();
  }

  function notaDe(id, texto) {
    const t = tarjetas.get(id);
    if (!t) return;
    t.nota.textContent = texto || "";
    t.nota.classList.toggle("hidden", !texto);
  }

  // ------------------------------------------------------------- la conexión con Cloudflare

  function reiniciar() {
    if (pc) { try { pc.close(); } catch (e) { /* nada */ } }
    pc = null;
    sesion = null;
    pedidas.clear();
    mids.clear();
  }

  function conexionNueva() {
    const nueva = W.conexion();
    nueva.addEventListener("track", (ev) => {
      const id = mids.get(ev.transceiver.mid);
      if (!id) return;
      pistas.set(id, ev.track);
      const t = tarjetas.get(id);
      if (t) { t.video.srcObject = new MediaStream([ev.track]); t.video.dataset.pista = ev.transceiver.mid; }
      notaDe(id, "");
      revisarGrabacion();
    });
    nueva.addEventListener("connectionstatechange", () => {
      if (pc !== nueva) return;
      if (nueva.connectionState === "failed") {
        estado("Se cortó la conexión con las cámaras: se vuelve a conectar…", true);
        reiniciar();
      }
    });
    return nueva;
  }

  async function pedirVideo(ids) {
    if (!pc) pc = conexionNueva();
    const esta = pc;
    let r;
    try {
      r = await W.funcion({ accion: "mirar", sesion: sesion || undefined, camaras: ids });
    } catch (e) {
      if (e.sesion_perdida) reiniciar();
      throw e;
    }
    if (pc !== esta) return;
    sesion = r.sesion;
    for (const p of r.pistas || []) {
      const c = camaras.find((x) => x.id === p.id);
      if (!c) continue;
      if (p.error || !p.mid) { notaDe(p.id, "Sin video por ahora (" + (p.error || "no llegó") + "). Se vuelve a intentar sola."); continue; }
      mids.set(String(p.mid), p.id);
      pedidas.set(p.id, c.sesion);
    }
    if (r.oferta) {
      await esta.setRemoteDescription({ type: "offer", sdp: r.oferta });
      await esta.setLocalDescription(await esta.createAnswer());
      await W.candidatos(esta);
      try {
        await W.funcion({ accion: "responder", sesion, sdp: esta.localDescription.sdp });
      } catch (e) {
        if (e.sesion_perdida) reiniciar();
        throw e;
      }
    }
  }

  async function revisarCamaras() {
    let r;
    try { r = await W.funcion({ accion: "lista" }); } catch (e) { estado(e.message, true); return; }
    camaras = r.camaras || [];
    pintarTodo();
    const faltan = camaras.filter((c) => pedidas.get(c.id) !== c.sesion).map((c) => c.id);
    if (faltan.length) {
      try { await pedirVideo(faltan); estado(""); } catch (e) { estado("No se pudo traer el video de las cámaras: " + e.message, true); }
    }
    revisarGrabacion();
  }

  const enCola = (f) => { cola = cola.then(f, f).catch(() => {}); return cola; };

  // ------------------------------------------------------------- lo que está al aire

  const soyGrabadora = () => rol === "organiza" && !!transmision.camara && transmision.grabador === miGrabador;

  function pintarAire() {
    const id = transmision.camara;
    const c = id ? camaras.find((x) => x.id === id) : null;
    const texto = $("aire-texto");
    if (!id) {
      texto.textContent = "Ahora no hay ninguna cámara al aire: el público ve el aviso de que no hay transmisión.";
    } else {
      texto.textContent = "Al aire: " + (c ? nombreDe(c) : "una cámara que ahora no está conectada") + ", con " + minutos(transmision.retraso_s) + ".";
    }
    $("aire-caida").classList.toggle("hidden", !(id && !c));
    const g = $("grabacion");
    if (g) {
      const otra = id && rol === "organiza" && !soyGrabadora();
      g.classList.toggle("hidden", !id || rol !== "organiza");
      $("grabacion-texto").textContent = !id ? "" : soyGrabadora()
        ? "Esta computadora está grabando lo que sale al aire. No la cierres ni la apagues mientras haya transmisión, y déjala conectada a internet."
        : "Otra computadora (u otra pestaña) es la que graba lo que sale al aire. Si esa se cerró, toma la grabación desde aquí.";
      $("tomar").classList.toggle("hidden", !otra);
    }
    if ($("quitar")) $("quitar").disabled = !id;
    if ($("retraso") && document.activeElement !== $("retraso")) $("retraso").value = String(transmision.retraso_s / 60).replace(".", ",");
  }

  async function leerTransmision() {
    const { data, error } = await window.sb.from("metropolitano_transmision").select("camara, retraso_s, grabador, cambiado_en").maybeSingle();
    if (!error && data) transmision = data;
    pintarTodo();
    revisarGrabacion();
  }

  function retrasoElegido() {
    const crudo = String($("retraso").value || "").trim().replace(",", ".");
    const m = Number(crudo);
    if (crudo === "" || !isFinite(m) || m < 0 || m > 60) return null;
    return Math.round(m * 60);
  }

  // La carpeta de cada tramo: la hora de Costa Rica (para reconocerla en R2) y
  // letras al azar. Tiene que cumplir el check de la tabla: ^metropolitano/[a-z0-9-]{8,80}$.
  function carpetaNueva() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    const azar = Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => (x % 36).toString(36)).join("");
    return `metropolitano/${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}-${azar}`;
  }

  async function poner(camara, retraso) {
    const { data, error } = await window.sb.rpc("metropolitano_transmision_poner", {
      p_camara: camara, p_retraso_s: retraso,
      p_prefijo: camara ? carpetaNueva() : null, p_grabador: camara ? miGrabador : null,
    });
    if (error) throw new Error(error.message);
    if (data && data.ok === false) throw new Error(data.error || "No se pudo.");
  }

  async function ponerAlAire(camara, boton) {
    const retraso = retrasoElegido();
    if (retraso === null) { window.Avisos.avisar("El retraso va de 0 a 60 minutos.", { tipo: "error" }); $("retraso").focus(); return; }
    if (!formato()) { window.Avisos.avisar("Este navegador no puede grabar video. Abre la sala de control en Chrome o Edge de una computadora.", { tipo: "error" }); return; }
    if (retraso === 0) {
      const sigue = await window.Avisos.confirmar("Sin retraso, quien mire la transmisión ve los tableros casi en vivo y podría pasarle jugadas a un jugador. ¿Ponerla así?", { titulo: "¿Sin retraso?", aceptar: "Poner al aire sin retraso", peligro: true });
      if (!sigue) return;
    }
    if (boton) boton.disabled = true;
    estado("Poniendo la cámara al aire…");
    try {
      await poner(camara, retraso);
      estado("Listo. Esta computadora la graba, y el público la empieza a ver dentro de " + (retraso ? minutos(retraso).replace(" de retraso", "") : "unos segundos") + ".");
    } catch (e) {
      estado(e.message, true);
      window.Avisos.avisar(e.message, { tipo: "error" });
    }
    await leerTransmision();
  }

  async function tomarGrabacion() {
    if (!transmision.camara) return;
    if (!formato()) { window.Avisos.avisar("Este navegador no puede grabar video. Abre la sala de control en Chrome o Edge de una computadora.", { tipo: "error" }); return; }
    const sigue = await window.Avisos.confirmar("La otra computadora deja de grabar y graba esta. El público puede ver un salto de unos segundos.", { titulo: "¿Grabar desde esta computadora?", aceptar: "Grabar desde aquí" });
    if (!sigue) return;
    try {
      await poner(transmision.camara, transmision.retraso_s);
      estado("Ahora esta computadora graba lo que sale al aire.");
    } catch (e) {
      window.Avisos.avisar(e.message, { tipo: "error" });
    }
    await leerTransmision();
  }

  async function quitarDelAire() {
    const sigue = await window.Avisos.confirmar("El público deja de ver la transmisión (lo que ya iba con retraso se corta cuando llegue a este momento).", { titulo: "¿Quitar la transmisión del aire?", aceptar: "Quitar del aire", peligro: true });
    if (!sigue) return;
    $("quitar").disabled = true;
    try {
      await poner(null, transmision.retraso_s);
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

  // ------------------------------------------------------------- la grabación

  let grabando = null;   // { id, track, rec, formato }
  let subidas = [];      // los pedazos esperando subir: { blob, dur, codec }
  let subiendo = false;

  function formato() {
    if (!window.MediaRecorder) return null;
    return FORMATOS.find((f) => MediaRecorder.isTypeSupported(f.mime)) || null;
  }

  // Un trozo: un MediaRecorder entero (así cada pedazo es un archivo que se
  // reproduce solo). El cambio al siguiente lo marca el propio grabador con su
  // primer «dataavailable» (start con timeslice), no un setInterval: con la
  // ventana minimizada, Chrome demora los relojes de la página hasta un minuto.
  function trozo(g) {
    const rec = new MediaRecorder(new MediaStream([g.track]), { mimeType: g.formato.mime, videoBitsPerSecond: BITS });
    const partes = [];
    const inicio = performance.now();
    let primero = true;
    rec.addEventListener("dataavailable", (e) => {
      if (e.data && e.data.size) partes.push(e.data);
      if (primero && rec.state === "recording") {
        primero = false;
        if (grabando === g) g.rec = trozo(g);
        rec.stop();
      }
    });
    rec.addEventListener("stop", () => {
      const dur = Math.round(performance.now() - inicio);
      if (partes.length && dur >= 500) subir({ blob: new Blob(partes, { type: g.formato.mime }), dur: Math.min(dur, 30000), codec: g.formato.codec });
    });
    rec.start(TROZO_MS);
    return rec;
  }

  function pararGrabacion() {
    const g = grabando;
    grabando = null;
    if (g && g.rec && g.rec.state !== "inactive") { try { g.rec.stop(); } catch (e) { /* nada */ } }
  }

  function revisarGrabacion() {
    const id = soyGrabadora() ? transmision.camara : null;
    const track = id ? pistas.get(id) : null;
    const viva = track && track.readyState === "live";
    if (grabando && (!viva || grabando.id !== id || grabando.track !== track)) pararGrabacion();
    if (!grabando && viva) {
      const f = formato();
      if (!f) { estado("Este navegador no puede grabar video: la transmisión pública no recibe nada. Abre la sala de control en Chrome o Edge de una computadora.", true); return; }
      const g = { id, track, formato: f, rec: null };
      grabando = g;
      g.rec = trozo(g);
    }
  }

  function subir(p) {
    subidas.push(p);
    // Si internet no da abasto, se pierden los más viejos y no los de ahora.
    if (subidas.length > 6) { subidas = subidas.slice(-6); estado("La conexión de esta computadora no alcanza a subir el video a tiempo: el público verá saltos. Revisa el internet.", true); }
    if (!subiendo) siguienteSubida();
  }

  async function siguienteSubida() {
    subiendo = true;
    while (subidas.length) {
      const p = subidas.shift();
      try {
        await W.funcion(p.blob, { headers: { "Content-Type": p.blob.type, "x-pedazo": JSON.stringify({ grabador: miGrabador, dur_ms: p.dur, codec: p.codec }) } });
      } catch (e) {
        if (e.no_graba) { subidas = []; pararGrabacion(); leerTransmision(); break; }
        estado("No se pudo subir un pedazo del video: " + e.message, true);
      }
    }
    subiendo = false;
  }

  // ------------------------------------------------------------- arranque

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
      $("tomar").addEventListener("click", tomarGrabacion);
    }
    await leerTransmision();
    enCola(revisarCamaras);
    setInterval(() => { if (!cerrando) enCola(revisarCamaras); }, 6000);
    setInterval(() => { if (!cerrando) leerTransmision(); }, 15000);
    window.addEventListener("pagehide", () => { cerrando = true; pararGrabacion(); reiniciar(); });
  }

  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
