/* El código de metropolitano-grabacion.html: revisar la grabación de las
 * cámaras del Metropolitano 2026 (solo administración).
 *
 * Lo que sale al aire lo graba la sala de control en pedazos de unos 4
 * segundos (cada uno un archivo entero, MP4 o WebM) que quedan en la cubeta
 * privada de R2, una carpeta por tramo, y se borran a los 3 días. La cubeta
 * solo la lee el worker:
 *   - /en-vivo/revisar.json, con el token de la sesión: el worker le pregunta
 *     a la base (metropolitano_grabaciones, solo administración) y devuelve
 *     los tramos, cada uno con una llave que vence a las 3 horas;
 *   - /en-vivo/revisar/<carpeta>.json?k=… : los pedazos de un tramo;
 *   - /en-vivo/revisar/<carpeta>/<archivo>?k=… : un pedazo.
 *
 * Los pedazos se ven uno detrás de otro en el mismo <video> (al terminar uno
 * se carga el siguiente, que ya se trajo antes); sin MediaSource, para que
 * moverse por la grabación sea simple: «Ir a la hora» busca el pedazo de esa
 * hora. El nombre de cada pedazo dice cuándo terminó y cuánto dura, así que
 * la hora de lo que se ve se sabe sin adivinar.
 *
 * Ver «Las cámaras del torneo» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const H = window.HoraCR;
  let tramos = [];
  let actual = null;      // { tramo, pedazos, i, url, siguiente: { i, url } }
  let botonActual = null;

  function estado(texto, error) {
    const e = $("estado");
    e.textContent = texto || "";
    e.classList.toggle("text-red-800", !!error);
    e.classList.toggle("dark:text-red-300", !!error);
  }

  const camarasDe = (t) => !t.numeros.length ? "Cámara sin número"
    : t.numeros.length === 1 ? "Cámara " + t.numeros[0]
      : "Pantalla dividida: cámaras " + t.numeros.slice(0, -1).join(", ") + " y " + t.numeros[t.numeros.length - 1];
  const conSegundos = (ms) => H.hora(ms, { hour: "numeric", minute: "2-digit", second: "2-digit" });
  const tituloDe = (t) => camarasDe(t) + ", de " + H.hora(t.empezo) + " a " + (t.termino ? H.hora(t.termino) : "ahora (sigue al aire)");

  // ------------------------------------------------------------- la lista

  function pintarLista() {
    const caja = $("tramos");
    caja.textContent = "";
    $("sin-tramos").classList.toggle("hidden", tramos.length > 0);
    const porDia = new Map();
    for (const t of tramos) {
      const d = H.dia(t.empezo);
      if (!porDia.has(d)) porDia.set(d, []);
      porDia.get(d).push(t);
    }
    for (const [d, lista] of porDia) {
      const grupo = document.createElement("section");
      const h = document.createElement("h3");
      h.className = "text-xs font-bold uppercase tracking-wide mb-1 text-brand-600 dark:text-brand-300";
      h.textContent = H.fecha(d, { weekday: "long", day: "numeric", month: "long" });
      const ul = document.createElement("ul");
      ul.className = "space-y-1";
      for (const t of lista) {
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.className = "w-full text-left rounded-lg px-3 py-2 border border-brand-200 dark:border-brand-700 hover:bg-brand-50 dark:hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        b.dataset.tramo = String(t.id);
        b.setAttribute("aria-pressed", "false");
        const linea1 = document.createElement("span");
        linea1.className = "block font-semibold";
        linea1.textContent = H.hora(t.empezo) + " – " + (t.termino ? H.hora(t.termino) : "sigue al aire");
        const linea2 = document.createElement("span");
        linea2.className = "block text-sm text-brand-600 dark:text-brand-300";
        linea2.textContent = camarasDe(t);
        b.append(linea1, linea2);
        b.addEventListener("click", () => abrir(t, b));
        li.append(b);
        ul.append(li);
      }
      grupo.append(h, ul);
      caja.append(grupo);
    }
  }

  // ------------------------------------------------------------- ver un tramo

  async function traer(p) {
    const r = await fetch(p.u, { cache: "force-cache" });
    if (r.status === 403) throw new Error("La llave de la grabación venció: recarga la página.");
    if (!r.ok) throw new Error("Ese pedazo ya no está (la grabación se borra a los 3 días).");
    return URL.createObjectURL(await r.blob());
  }

  function soltar() {
    if (!actual) return;
    if (actual.url) URL.revokeObjectURL(actual.url);
    if (actual.siguiente && actual.siguiente.url) URL.revokeObjectURL(actual.siguiente.url);
    actual = null;
  }

  async function abrir(t, boton) {
    soltar();
    if (botonActual) { botonActual.setAttribute("aria-pressed", "false"); botonActual.classList.remove("ring-2", "ring-brand-800"); }
    botonActual = boton;
    boton.setAttribute("aria-pressed", "true");
    boton.classList.add("ring-2", "ring-brand-800");
    $("ver-titulo").textContent = tituloDe(t);
    $("ver-vacio").classList.add("hidden");
    $("ver").classList.add("hidden");
    estado("Trayendo la grabación…");
    let datos;
    try {
      const r = await fetch("/en-vivo/revisar/" + t.carpeta + ".json?k=" + encodeURIComponent(t.k), { cache: "no-store" });
      if (r.status === 403) throw new Error("La llave de la grabación venció: recarga la página.");
      datos = await r.json();
      if (!r.ok) throw new Error(datos.error || "No se pudo traer la grabación.");
    } catch (e) {
      estado(e.message, true);
      return;
    }
    const pedazos = datos.pedazos || [];
    if (!pedazos.length) { estado("Esa grabación no tiene video: ya se borró (pasaron 3 días) o nadie llegó a grabarla.", true); return; }
    const v = $("video");
    if (!v.canPlayType(pedazos[0].tipo.split(";")[0])) { estado("Este navegador no puede mostrar esta grabación: ábrela en Chrome o Edge.", true); return; }
    actual = { tramo: t, pedazos, i: -1, url: null, siguiente: null };
    $("ir-hora").value = H.paraCampo(pedazos[0].fin - pedazos[0].d);
    $("ir-hora").min = H.paraCampo(pedazos[0].fin - pedazos[0].d);
    $("ir-hora").max = H.paraCampo(pedazos[pedazos.length - 1].fin);
    $("ver").classList.remove("hidden");
    const dura = pedazos.reduce((s, p) => s + p.d, 0) / 1000;
    estado(pedazos.length + " pedazos, " + H.duracion(dura) + " de video, de " + conSegundos(pedazos[0].fin - pedazos[0].d) + " a " + conSegundos(pedazos[pedazos.length - 1].fin) + ".");
    await ir(0, 0);
  }

  // Pone el pedazo i (desde «seg» segundos adentro) y trae el siguiente de antemano.
  async function ir(i, seg) {
    const a = actual;
    if (!a || i < 0 || i >= a.pedazos.length) return;
    let url;
    try {
      url = a.siguiente && a.siguiente.i === i ? a.siguiente.url : await traer(a.pedazos[i]);
    } catch (e) { estado(e.message, true); return; }
    if (actual !== a) { URL.revokeObjectURL(url); return; }
    if (a.url && a.url !== url) URL.revokeObjectURL(a.url);
    if (a.siguiente && a.siguiente.url !== url && a.siguiente.url) URL.revokeObjectURL(a.siguiente.url);
    a.siguiente = null;
    a.i = i;
    a.url = url;
    const v = $("video");
    const seguia = !v.paused || i === 0;
    v.src = url;
    v.playbackRate = Number($("velocidad").value) || 1;
    if (seg > 0) v.addEventListener("loadedmetadata", () => { v.currentTime = Math.min(seg, Math.max(0, (v.duration || seg) - 0.1)); }, { once: true });
    if (seguia) v.play().catch(() => { /* sin el toque, queda con el botón de reproducir */ });
    $("bajar").href = a.pedazos[i].u;
    $("bajar").download = "metropolitano-" + a.tramo.carpeta + "-" + String(i + 1).padStart(4, "0") + (a.pedazos[i].tipo.startsWith("video/mp4") ? ".mp4" : ".webm");
    $("antes").disabled = i === 0;
    $("despues").disabled = i === a.pedazos.length - 1;
    pintarHora();
    if (i + 1 < a.pedazos.length) {
      try {
        const sig = await traer(a.pedazos[i + 1]);
        if (actual === a && a.i === i) a.siguiente = { i: i + 1, url: sig };
        else URL.revokeObjectURL(sig);
      } catch (e) { /* se vuelve a pedir al llegar */ }
    }
  }

  function pintarHora() {
    const a = actual;
    if (!a || a.i < 0) return;
    const p = a.pedazos[a.i];
    const ms = p.fin - p.d + Math.round(($("video").currentTime || 0) * 1000);
    $("hora-video").textContent = "Hora de lo que se ve: " + conSegundos(ms) + " (pedazo " + (a.i + 1) + " de " + a.pedazos.length + ")";
  }

  function irALaHora(ev) {
    ev.preventDefault();
    const a = actual;
    if (!a) return;
    const ms = H.desdeCampo($("ir-hora").value).getTime();
    if (isNaN(ms)) { estado("Escribe el día y la hora.", true); return; }
    let i = a.pedazos.findIndex((p) => p.fin > ms);
    if (i < 0) { estado("A esa hora ya no se estaba grabando: va al final.", true); i = a.pedazos.length - 1; }
    const p = a.pedazos[i];
    const seg = Math.max(0, (ms - (p.fin - p.d)) / 1000);
    if (ms < a.pedazos[0].fin - a.pedazos[0].d) estado("Esa hora es antes de que empezara esta grabación: va al principio.", true);
    else estado("");
    ir(i, seg);
  }

  // ------------------------------------------------------------- arranque

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html?next=metropolitano-grabacion.html"; return; }
    let r, datos;
    try {
      r = await fetch("/en-vivo/revisar.json", { headers: { Authorization: "Bearer " + data.session.access_token }, cache: "no-store" });
      datos = await r.json();
    } catch (e) {
      r = { ok: false, status: 0 };
      datos = { error: "No se pudo buscar la grabación. Revisa el internet y recarga la página." };
    }
    $("loading").classList.add("hidden");
    if (!r.ok) {
      if (r.status === 403 || r.status === 401) $("denegado-texto").textContent = datos.error || "La grabación de las cámaras solo la revisa administración.";
      else $("denegado-texto").textContent = datos.error || "No se pudo buscar la grabación.";
      $("denegado").classList.remove("hidden");
      return;
    }
    tramos = datos.tramos || [];
    $("app").classList.remove("hidden");
    pintarLista();
    const v = $("video");
    v.addEventListener("timeupdate", pintarHora);
    v.addEventListener("ended", () => { if (actual && actual.i + 1 < actual.pedazos.length) { ir(actual.i + 1, 0).then(() => v.play().catch(() => {})); } });
    $("velocidad").addEventListener("change", () => { v.playbackRate = Number($("velocidad").value) || 1; });
    $("antes").addEventListener("click", () => { if (actual) ir(actual.i - 1, 0); });
    $("despues").addEventListener("click", () => { if (actual) ir(actual.i + 1, 0); });
    $("form-ir").addEventListener("submit", irALaHora);
  }

  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
