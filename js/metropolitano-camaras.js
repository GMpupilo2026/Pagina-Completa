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
 * Administración, además, decide qué sale al público (una cámara, varias en
 * pantalla dividida o ninguna) y con cuánto retraso (de 0 a 60 minutos), y LA
 * COMPUTADORA QUE PONE LA CÁMARA AL AIRE ES LA QUE LA GRABA: con MediaRecorder, en pedazos de unos 4
 * segundos (cada pedazo es un archivo entero, que se puede reproducir solo),
 * que sube a la Edge Function y esta guarda en R2. Si otra computadora tiene
 * la sala abierta, no graba (la base anota un solo grabador por tramo); puede
 * tomar la grabación con «Grabar desde esta computadora». La página pública
 * (metropolitano-en-vivo.html) solo recibe lo que ya es más viejo que el
 * retraso, y eso lo recorta el worker, no esta página. El equipo de la
 * organización ve las cámaras y lo que está al aire, sin los botones.
 *
 * PANTALLA DIVIDIDA: con varias cámaras al aire (metropolitano_transmision.
 * camaras), la grabadora las dibuja en un lienzo de 1280 × 720 repartido en
 * cuadros (2: lado a lado; hasta 4: 2 × 2; hasta 6: 3 × 2; hasta 9: 3 × 3),
 * cada una con su nombre, y graba el lienzo. Lo demás (los pedazos, la Edge
 * Function, el worker, la página pública) no se entera: recibe un video. El
 * ritmo del dibujo lo marca un Web Worker (js/metropolitano-mosaico-reloj.js),
 * que no se frena con la pestaña detrás de otra.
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
  let transmision = { camara: null, camaras: null, retraso_s: 900, grabador: null };
  const marcadas = new Set();       // las elegidas para la pantalla dividida (en esta pestaña)
  // Las cámaras al aire, en orden: la lista, o la de antes (una sola).
  const alAire = () => (Array.isArray(transmision.camaras) && transmision.camaras.length
    ? transmision.camaras : (transmision.camara ? [transmision.camara] : []));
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
      b.addEventListener("click", () => ponerAlAire([c.id], b));
      const marca = document.createElement("label");
      marca.className = "flex items-center gap-2 text-sm font-semibold cursor-pointer";
      const caja = document.createElement("input");
      caja.type = "checkbox";
      caja.className = "dividir w-4 h-4 accent-brand-800";
      caja.addEventListener("change", () => { if (caja.checked) marcadas.add(c.id); else marcadas.delete(c.id); pintarMarcadas(); });
      marca.append(caja, document.createTextNode("En la pantalla dividida"));
      const botones = document.createElement("div");
      botones.className = "flex flex-wrap items-center gap-3";
      botones.append(b, marca);
      pie.append(botones);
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
      const ids = alAire();
      const esta = ids.includes(c.id);
      t.aire.classList.toggle("hidden", !esta);
      t.li.classList.toggle("ring-4", esta);
      t.li.classList.toggle("ring-red-700", esta);
      const b = t.li.querySelector("button.poner");
      if (b) {
        const sola = esta && ids.length === 1;
        b.textContent = sola ? "Está al aire" : "📺 Poner al aire sola";
        b.disabled = sola;
      }
    }
    for (const [id, t] of tarjetas) {
      if (!camaras.some((c) => c.id === id)) { t.li.remove(); tarjetas.delete(id); }
    }
    for (const id of [...marcadas]) if (!camaras.some((c) => c.id === id)) marcadas.delete(id);
    pintarMarcadas();
    const n = camaras.length;
    $("vacio").classList.toggle("hidden", n > 0);
    $("cuantas").textContent = n ? (n === 1 ? "1 cámara conectada" : n + " cámaras conectadas") : "";
    pintarAire();
  }

  function pintarMarcadas() {
    for (const [id, t] of tarjetas) { const caja = t.li.querySelector("input.dividir"); if (caja) caja.checked = marcadas.has(id); }
    const b = $("poner-varias");
    if (!b) return;
    const n = marcadas.size;
    b.disabled = n < 2 || n > 9;
    $("varias-texto").textContent = n < 2
      ? "Marca «En la pantalla dividida» en dos o más cámaras (hasta 9) para que el público las vea a la vez."
      : n > 9 ? "Caben hasta 9 cámaras a la vez: desmarca " + (n - 9) + "."
        : n + " cámaras marcadas: el público las ve a la vez, con la pantalla repartida.";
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

  const soyGrabadora = () => rol === "organiza" && alAire().length > 0 && transmision.grabador === miGrabador;

  function pintarAire() {
    const ids = alAire();
    const id = ids[0] || null;
    const nombres = ids.map((x) => { const c = camaras.find((y) => y.id === x); return c ? nombreDe(c) : "una cámara que ahora no está conectada"; });
    const texto = $("aire-texto");
    if (!id) {
      texto.textContent = "Ahora no hay ninguna cámara al aire: el público ve el aviso de que no hay transmisión.";
    } else if (ids.length === 1) {
      texto.textContent = "Al aire: " + nombres[0] + ", con " + minutos(transmision.retraso_s) + ".";
    } else {
      texto.textContent = "Al aire, en pantalla dividida (" + ids.length + " cámaras): " + nombres.join(", ") + "; con " + minutos(transmision.retraso_s) + ".";
    }
    $("aire-caida").classList.toggle("hidden", !ids.some((x) => !camaras.some((c) => c.id === x)));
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
    const { data, error } = await window.sb.from("metropolitano_transmision").select("camara, camaras, retraso_s, grabador, cambiado_en").maybeSingle();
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

  // lista: las cámaras al aire, en orden (una sola, varias o ninguna: null).
  async function poner(lista, retraso) {
    const camara = lista && lista.length ? lista[0] : null;
    const datos = {
      p_camara: camara, p_retraso_s: retraso,
      p_prefijo: camara ? carpetaNueva() : null, p_grabador: camara ? miGrabador : null,
    };
    if (lista && lista.length > 1) datos.p_camaras = lista;
    const { data, error } = await window.sb.rpc("metropolitano_transmision_poner", datos);
    if (error) throw new Error(error.message);
    if (data && data.ok === false) throw new Error(data.error || "No se pudo.");
  }

  async function ponerAlAire(lista, boton) {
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
      await poner(lista, retraso);
      estado("Listo. Esta computadora la graba, y el público la empieza a ver dentro de " + (retraso ? minutos(retraso).replace(" de retraso", "") : "unos segundos") + ".");
    } catch (e) {
      estado(e.message, true);
      window.Avisos.avisar(e.message, { tipo: "error" });
    }
    await leerTransmision();
  }

  async function tomarGrabacion() {
    if (!alAire().length) return;
    if (!formato()) { window.Avisos.avisar("Este navegador no puede grabar video. Abre la sala de control en Chrome o Edge de una computadora.", { tipo: "error" }); return; }
    const sigue = await window.Avisos.confirmar("La otra computadora deja de grabar y graba esta. El público puede ver un salto de unos segundos.", { titulo: "¿Grabar desde esta computadora?", aceptar: "Grabar desde aquí" });
    if (!sigue) return;
    try {
      await poner(alAire(), transmision.retraso_s);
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

  let grabando = null;   // { id, track, rec, formato }  (id: la cámara, o «mosaico»)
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
    const ids = soyGrabadora() ? alAire() : [];
    let id = null, track = null, viva = false;
    if (ids.length > 1) {
      // Pantalla dividida: se graba el lienzo, mientras alguna de las cámaras tenga video.
      const m = mosaico(ids);
      id = "mosaico";
      track = m.track;
      viva = ids.some((x) => { const p = pistas.get(x); return p && p.readyState === "live"; });
    } else {
      pararMosaico();
      id = ids[0] || null;
      track = id ? pistas.get(id) : null;
      viva = !!track && track.readyState === "live";
    }
    if (grabando && (!viva || grabando.id !== id || grabando.track !== track)) pararGrabacion();
    if (!grabando && viva) {
      const f = formato();
      if (!f) { estado("Este navegador no puede grabar video: la transmisión pública no recibe nada. Abre la sala de control en Chrome o Edge de una computadora.", true); return; }
      const g = { id, track, formato: f, rec: null };
      grabando = g;
      g.rec = trozo(g);
    }
  }

  // ------------------------------------------------------------- la pantalla dividida

  const LIENZO = { w: 1280, h: 720, cuadros: 24 };
  let lienzo = null;   // { canvas, x, track, ids, reloj }

  // Cuántas columnas y filas para n cámaras.
  function reparto(n) {
    if (n <= 1) return [1, 1];
    if (n === 2) return [2, 1];
    if (n <= 4) return [2, 2];
    if (n <= 6) return [3, 2];
    return [3, 3];
  }

  function mosaico(ids) {
    if (!lienzo) {
      const canvas = document.createElement("canvas");
      canvas.width = LIENZO.w;
      canvas.height = LIENZO.h;
      canvas.className = "w-full max-w-3xl aspect-video rounded-xl bg-black";
      canvas.setAttribute("role", "img");
      const x = canvas.getContext("2d");
      x.fillStyle = "#000";
      x.fillRect(0, 0, LIENZO.w, LIENZO.h);
      const track = canvas.captureStream(LIENZO.cuadros).getVideoTracks()[0];
      lienzo = { canvas, x, track, ids, reloj: null };
      let reloj = null;
      try { reloj = new Worker("js/metropolitano-mosaico-reloj.js"); } catch (e) { reloj = null; }
      if (reloj) {
        reloj.onmessage = dibujar;
        reloj.postMessage({ cada: Math.round(1000 / LIENZO.cuadros) });
        lienzo.reloj = { parar: () => { reloj.postMessage({ cada: 0 }); reloj.terminate(); } };
      } else {
        const t = setInterval(dibujar, Math.round(1000 / LIENZO.cuadros));
        lienzo.reloj = { parar: () => clearInterval(t) };
      }
      $("mosaico").append(canvas);
    }
    lienzo.ids = ids;
    const nombres = ids.map((x) => { const c = camaras.find((y) => y.id === x); return c ? nombreDe(c) : "sin señal"; });
    lienzo.canvas.setAttribute("aria-label", "Lo que ve el público: la pantalla dividida con " + nombres.join(", "));
    $("mosaico").classList.remove("hidden");
    dibujar();
    return lienzo;
  }

  function pararMosaico() {
    if (!lienzo) return;
    lienzo.reloj.parar();
    lienzo.track.stop();
    lienzo.canvas.remove();
    lienzo = null;
    $("mosaico").classList.add("hidden");
  }

  function dibujar() {
    if (!lienzo) return;
    const { x, ids } = lienzo;
    const [cols, filas] = reparto(ids.length);
    const cw = LIENZO.w / cols, ch = LIENZO.h / filas;
    x.fillStyle = "#000";
    x.fillRect(0, 0, LIENZO.w, LIENZO.h);
    ids.forEach((id, i) => {
      const cx = (i % cols) * cw, cy = Math.floor(i / cols) * ch;
      const c = camaras.find((y) => y.id === id);
      const t = tarjetas.get(id);
      const v = t && t.video;
      const conVideo = v && v.readyState >= 2 && v.videoWidth > 0;
      if (conVideo) {
        // Entera dentro de su cuadro (sin recortar), centrada.
        const k = Math.min(cw / v.videoWidth, ch / v.videoHeight);
        const w = v.videoWidth * k, h = v.videoHeight * k;
        x.drawImage(v, cx + (cw - w) / 2, cy + (ch - h) / 2, w, h);
      } else {
        x.fillStyle = "#1f2937";
        x.fillRect(cx + 2, cy + 2, cw - 4, ch - 4);
      }
      const rotulo = (c ? "Cámara " + c.numero : "Cámara") + (conVideo ? "" : " · sin señal");
      x.font = "bold 22px system-ui, sans-serif";
      const ancho = x.measureText(rotulo).width;
      x.fillStyle = "rgba(0,0,0,0.65)";
      x.fillRect(cx + 10, cy + ch - 46, ancho + 20, 34);
      x.fillStyle = "#fff";
      x.fillText(rotulo, cx + 20, cy + ch - 21);
    });
    // Las rayas entre cuadros, para que se note dónde termina cada cámara.
    x.fillStyle = "#000";
    for (let k = 1; k < cols; k++) x.fillRect(k * cw - 2, 0, 4, LIENZO.h);
    for (let k = 1; k < filas; k++) x.fillRect(0, k * ch - 2, LIENZO.w, 4);
  }

  async function ponerVarias() {
    const lista = camaras.map((c) => c.id).filter((id) => marcadas.has(id));
    if (lista.length < 2 || lista.length > 9) return;
    await ponerAlAire(lista, $("poner-varias"));
    pintarMarcadas();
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
      $("poner-varias").addEventListener("click", ponerVarias);
    }
    await leerTransmision();
    enCola(revisarCamaras);
    setInterval(() => { if (!cerrando) enCola(revisarCamaras); }, 6000);
    setInterval(() => { if (!cerrando) leerTransmision(); }, 15000);
    window.addEventListener("pagehide", () => { cerrando = true; pararGrabacion(); pararMosaico(); reiniciar(); });
  }

  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
