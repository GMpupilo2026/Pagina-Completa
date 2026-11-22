/* Casos reales de arbitraje (casos-arbitraje.html).
 *
 * Cada caso es un incidente de verdad, con sus fuentes: se cuentan los hechos
 * hasta el momento en que el árbitro tiene que actuar, se puede ver el video
 * (si lo hay) y se contestan tres preguntas en orden —qué compruebas, qué
 * decides, qué haces después—, cada una con su explicación y el artículo que la
 * sostiene. Al final, qué pasó de verdad y de dónde sale cada dato.
 *
 * El banco está en js/casos-arbitraje-banco.js (window.CASOS_ARBITRAJE) y lo
 * revisa herramientas/verificar-casos-arbitraje.js. Ver «Casos reales de
 * arbitraje» en docs/decisiones/juegos-y-torneos.md.
 *
 * - Nada se guarda en la base: es una página pública y sin cuenta. Lo que
 *   lleva cada quien (qué casos hizo y cuántas acertó) queda en su navegador,
 *   y si el navegador no deja guardar, la página funciona igual.
 * - El video NO se carga solo: hasta que la persona pulsa «Ver el video», la
 *   página no le pide nada a YouTube. Va por youtube-nocookie.com, que es lo
 *   único que la CSP deja incrustar (frame-src en _headers), y la dirección la
 *   arma js/video-embebido.js, la misma copia que usan la TV y las salas.
 * - Cada caso tiene su dirección (#caso=<id>) para mandarlo por WhatsApp.
 * - Las opciones se barajan con una semilla sacada del id del caso y del paso:
 *   la correcta no queda siempre en el mismo lugar y dos visitas la ven igual.
 */
(function () {
  "use strict";

  const CASOS = Array.isArray(window.CASOS_ARBITRAJE) ? window.CASOS_ARBITRAJE : [];
  const CLAVE = "casos_arbitraje_v1";
  const LETRAS = ["A", "B", "C", "D"];

  const $ = (id) => document.getElementById(id);

  function el(tag, clase, texto) {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto != null) n.textContent = texto;
    return n;
  }

  /* ---------- Lo que lleva cada quien, en su navegador ---------- */
  function leerAvance() {
    try {
      const v = JSON.parse(localStorage.getItem(CLAVE) || "{}");
      return v && typeof v === "object" ? v : {};
    } catch (e) { return {}; }
  }
  function guardarAvance(id, aciertos, total) {
    try {
      const v = leerAvance();
      v[id] = { aciertos, total, cuando: Date.now() };
      localStorage.setItem(CLAVE, JSON.stringify(v));
    } catch (e) { /* sin almacenamiento: no pasa nada */ }
  }

  /* ---------- Barajar con semilla (siempre igual para el mismo paso) ---------- */
  function semilla(texto) {
    let h = 2166136261;
    for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function orden(n, texto) {
    let s = semilla(texto) || 1;
    const idx = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      const j = s % (i + 1);
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    return idx;
  }

  /* ---------- Portada: la lista de casos ---------- */
  function pintarLista() {
    const lista = $("casos-lista");
    lista.replaceChildren();
    const avance = leerAvance();
    let hechos = 0;
    CASOS.forEach((c) => {
      const li = el("li");
      const a = el("a", "block h-full bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5 hover:shadow-lg transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
      a.href = "#caso=" + encodeURIComponent(c.id);
      a.appendChild(el("p", "text-xs font-semibold uppercase tracking-wide text-accent-700 dark:text-accent-400", c.tema));
      a.appendChild(el("h3", "font-serif text-lg font-bold text-brand-800 dark:text-white mt-1", c.titulo));
      a.appendChild(el("p", "text-sm text-brand-600 dark:text-brand-300 mt-1", c.partida + " · " + c.torneo));
      a.appendChild(el("p", "text-sm text-brand-500 dark:text-brand-300 mt-2", c.resumen));
      const pie = el("p", "text-xs mt-3 font-medium");
      const hecho = avance[c.id];
      if (hecho) {
        hechos++;
        pie.className += " text-green-800 dark:text-green-300";
        pie.textContent = "✓ Hecho: " + hecho.aciertos + " de " + hecho.total + " a la primera";
      } else {
        pie.className += " text-brand-500 dark:text-brand-300";
        pie.textContent = c.video ? "Con video · 3 preguntas" : "3 preguntas";
      }
      a.appendChild(pie);
      li.appendChild(a);
      lista.appendChild(li);
    });
    $("casos-cuenta").textContent = CASOS.length + (CASOS.length === 1 ? " caso" : " casos") +
      (hechos ? " · llevas " + hechos + " hecho" + (hechos === 1 ? "" : "s") : "");
  }

  /* ---------- Un caso ---------- */
  function pintarVideo(c, caja) {
    caja.replaceChildren();
    if (!c.video && !c.videoEnlace) return;
    const marco = el("div", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5 mb-6");
    marco.appendChild(el("h3", "font-serif text-lg font-bold text-brand-800 dark:text-white mb-2", "El video"));
    if (c.video) {
      const info = el("p", "text-sm text-brand-600 dark:text-brand-300 mb-3",
        "«" + c.video.titulo + "», de " + c.video.canal + "." +
        (c.video.momento ? " " + c.video.momento : ""));
      marco.appendChild(info);
      const lugar = el("div");
      const btn = el("button", "bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-5 py-2.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "▶ Ver el video");
      btn.type = "button";
      btn.id = "caso-video-btn";
      const aviso = el("p", "text-xs text-brand-500 dark:text-brand-300 mt-2",
        "Se carga desde YouTube, en su modo de privacidad mejorada, solo si lo pulsas. Los derechos del video son de quien lo publicó.");
      btn.addEventListener("click", () => {
        const v = window.VideoEmbebido && window.VideoEmbebido.leer("https://www.youtube.com/watch?v=" + c.video.id);
        if (!v || v.kind !== "youtube") return;
        const ifr = document.createElement("iframe");
        ifr.src = v.embedUrl + "?rel=0" + (c.video.inicio ? "&start=" + Number(c.video.inicio) : "");
        ifr.title = "Video: " + c.video.titulo;
        ifr.className = "w-full aspect-video rounded-xl";
        ifr.setAttribute("allow", "encrypted-media; picture-in-picture; fullscreen");
        ifr.setAttribute("allowfullscreen", "");
        ifr.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
        lugar.replaceChildren(ifr);
        ifr.focus();
      });
      lugar.append(btn, aviso);
      marco.appendChild(lugar);
      const fuera = el("a", "inline-block text-sm text-accent-700 dark:text-accent-400 underline underline-offset-2 hover:no-underline mt-3", "Abrirlo en YouTube ↗");
      fuera.href = "https://www.youtube.com/watch?v=" + encodeURIComponent(c.video.id) + (c.video.inicio ? "&t=" + Number(c.video.inicio) + "s" : "");
      fuera.target = "_blank"; fuera.rel = "noopener";
      marco.appendChild(fuera);
    } else {
      marco.appendChild(el("p", "text-sm text-brand-600 dark:text-brand-300 mb-2", c.videoEnlace.texto));
      const a = el("a", "text-sm text-accent-700 dark:text-accent-400 underline underline-offset-2 hover:no-underline", "Ver el video en " + c.videoEnlace.sitio + " ↗");
      a.href = c.videoEnlace.url; a.target = "_blank"; a.rel = "noopener";
      marco.appendChild(a);
    }
    caja.appendChild(marco);
  }

  function pintarCaso(c) {
    $("intro-view").classList.add("hidden");
    $("caso-view").classList.remove("hidden");
    document.title = c.titulo + " · Casos reales de arbitraje — Ajedrez Integral";

    $("caso-tema").textContent = c.tema;
    $("caso-titulo").textContent = c.titulo;
    $("caso-datos").textContent = [c.partida, c.torneo, c.fecha, c.ritmo].filter(Boolean).join(" · ");

    const hechos = $("caso-hechos");
    hechos.replaceChildren();
    c.hechos.forEach((p) => hechos.appendChild(el("p", "mb-3", p)));

    pintarVideo(c, $("caso-video"));

    const pasos = $("caso-pasos");
    pasos.replaceChildren();
    $("caso-desenlace").classList.add("hidden");
    const estado = { aciertos: 0, respondidos: 0 };
    pintarPaso(c, 0, estado);

    window.scrollTo(0, 0);
    $("caso-titulo").focus();
  }

  function pintarPaso(c, k, estado) {
    const paso = c.pasos[k];
    const caja = el("fieldset", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5 sm:p-6 mb-4");
    caja.id = "paso-" + k;
    /* Una sola leyenda, visible: el lector de pantalla la dice una vez al
       entrar al grupo. «float-left w-full» la deja dentro de la tarjeta (una
       leyenda normal se sienta sobre el borde del fieldset). */
    caja.appendChild(el("legend", "float-left w-full text-xs font-semibold uppercase tracking-wide text-accent-700 dark:text-accent-400", "Pregunta " + (k + 1) + " de " + c.pasos.length));
    const preg = el("p", "clear-left text-base sm:text-lg font-medium text-brand-800 dark:text-white pt-1 mb-4", paso.pregunta);
    preg.id = "paso-" + k + "-preg";
    preg.tabIndex = -1;
    caja.appendChild(preg);

    const ops = el("div", "space-y-2");
    const idx = orden(paso.opciones.length, c.id + "#" + k);
    const botones = [];
    idx.forEach((orig, pos) => {
      const b = el("button", "w-full text-left flex gap-3 items-start border-2 border-brand-100 dark:border-brand-700 rounded-xl px-4 py-3 text-brand-800 dark:text-brand-100 hover:border-accent-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
      b.type = "button";
      b.dataset.opcion = String(orig);
      const letra = el("span", "font-bold text-accent-700 dark:text-accent-400 shrink-0", LETRAS[pos] + ".");
      b.append(letra, el("span", null, paso.opciones[orig]));
      b.addEventListener("click", () => responder(c, k, orig, botones, estado));
      botones.push(b);
      ops.appendChild(b);
    });
    caja.appendChild(ops);

    const resp = el("div", "mt-4");
    resp.id = "paso-" + k + "-resp";
    resp.setAttribute("aria-live", "polite");
    caja.appendChild(resp);

    $("caso-pasos").appendChild(caja);
    if (k > 0) preg.focus();
  }

  function responder(c, k, elegida, botones, estado) {
    const paso = c.pasos[k];
    const bien = elegida === paso.correcta;
    estado.respondidos++;
    if (bien) estado.aciertos++;

    botones.forEach((b) => {
      const o = Number(b.dataset.opcion);
      b.disabled = true;
      b.classList.remove("hover:border-accent-500");
      if (o === paso.correcta) {
        b.classList.replace("border-brand-100", "border-green-600");
        b.classList.replace("dark:border-brand-700", "dark:border-green-400");
        b.appendChild(el("span", "ml-auto shrink-0 font-semibold text-green-800 dark:text-green-300", "✓ Correcta"));
      } else if (o === elegida) {
        b.classList.replace("border-brand-100", "border-red-600");
        b.classList.replace("dark:border-brand-700", "dark:border-red-400");
        b.appendChild(el("span", "ml-auto shrink-0 font-semibold text-red-700 dark:text-red-300", "✗ Tu respuesta"));
      }
    });

    const resp = $("paso-" + k + "-resp");
    const caja = el("div", "rounded-xl px-4 py-3 " + (bien
      ? "bg-green-50 dark:bg-green-900/30 text-green-900 dark:text-green-100"
      : "bg-red-50 dark:bg-red-900/30 text-red-900 dark:text-red-100"));
    caja.appendChild(el("p", "font-bold mb-1", bien ? "Bien." : "No es esa."));
    caja.appendChild(el("p", "text-sm", paso.explicacion));
    caja.appendChild(el("p", "text-xs mt-2 opacity-90", "Fuente: " + paso.fuente));
    resp.replaceChildren(caja);

    if (k + 1 < c.pasos.length) {
      const sig = el("button", "mt-4 bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-5 py-2.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Siguiente pregunta →");
      sig.type = "button";
      sig.addEventListener("click", () => { sig.remove(); pintarPaso(c, k + 1, estado); });
      resp.appendChild(sig);
    } else {
      guardarAvance(c.id, estado.aciertos, c.pasos.length);
      pintarDesenlace(c, estado);
    }
  }

  function pintarDesenlace(c, estado) {
    const caja = $("caso-desenlace");
    caja.classList.remove("hidden");
    $("caso-marcador").textContent = "Acertaste " + estado.aciertos + " de " + c.pasos.length + " a la primera.";
    const texto = $("caso-que-paso");
    texto.replaceChildren();
    c.desenlace.forEach((p) => texto.appendChild(el("p", "mb-3", p)));

    const hoy = $("caso-hoy");
    hoy.replaceChildren();
    if (c.hoy) {
      hoy.appendChild(el("h3", "font-serif text-lg font-bold text-brand-800 dark:text-white mb-2", "¿Y con el reglamento de hoy?"));
      hoy.appendChild(el("p", "text-sm text-brand-700 dark:text-brand-200", c.hoy));
    }

    const fuentes = $("caso-fuentes");
    fuentes.replaceChildren();
    c.fuentes.forEach((f) => {
      const li = el("li");
      const a = el("a", "text-accent-700 dark:text-accent-400 underline underline-offset-2 hover:no-underline", f.texto + " ↗");
      a.href = f.url; a.target = "_blank"; a.rel = "noopener";
      li.appendChild(a);
      fuentes.appendChild(li);
    });

    const i = CASOS.indexOf(c);
    const sig = CASOS[(i + 1) % CASOS.length];
    const enlace = $("caso-siguiente");
    if (sig && sig !== c) {
      enlace.href = "#caso=" + encodeURIComponent(sig.id);
      enlace.textContent = "Siguiente caso: " + sig.titulo + " →";
      enlace.classList.remove("hidden");
    } else {
      enlace.classList.add("hidden");
    }
    $("caso-desenlace-titulo").focus();
  }

  /* ---------- Rutas: #caso=<id> o la portada ---------- */
  function ruta() {
    const m = /^#caso=([a-z0-9-]+)$/.exec(window.location.hash);
    const c = m && CASOS.find((x) => x.id === m[1]);
    if (c) { pintarCaso(c); return; }
    $("caso-view").classList.add("hidden");
    $("intro-view").classList.remove("hidden");
    document.title = "Casos reales de arbitraje: ¿qué harías tú? — Ajedrez Integral";
    pintarLista();
  }

  window.addEventListener("hashchange", ruta);
  ruta();
})();

/*! rev bfb5bbb0d2d82f9f */
