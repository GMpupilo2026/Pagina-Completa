/* El código de metropolitano-en-vivo.html: la transmisión pública de las
 * cámaras del Metropolitano 2026.
 *
 * Pregunta cada 10 segundos al worker (/en-vivo/metropolitano.json) si hay
 * algo al aire y con cuánto retraso, y reproduce /en-vivo/metropolitano.m3u8
 * (HLS): de forma nativa donde el navegador sabe (Safari, Chrome de
 * Android) y con hls.js donde no (js/vendor/hls.light.min.js). El retraso no
 * lo pone esta página: el worker solo entrega los pedazos de video que ya son
 * más viejos que el retraso que eligió la organización, así que no hay forma
 * de adelantarse desde el navegador.
 *
 * Cada vez que la organización cambia de cámara empieza un tramo nuevo (otra
 * grabación): al cambiar el tramo, el reproductor se arma de nuevo.
 *
 * Ver «Las cámaras del torneo» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const CADA = 10000;
  let tramo = null;
  let hls = null;

  const nativo = () => !!$("video").canPlayType("application/vnd.apple.mpegurl");

  function minutos(s) {
    if (!s) return "";
    const m = Math.round(s / 60 * 10) / 10;
    return String(m).replace(".", ",") + (m === 1 ? " minuto" : " minutos");
  }

  function aviso(titulo, texto) {
    $("aviso-titulo").textContent = titulo;
    $("aviso-texto").textContent = texto;
    $("aviso").classList.remove("hidden");
    $("reproductor").classList.add("hidden");
  }

  function soltar() {
    if (hls) { hls.destroy(); hls = null; }
    const v = $("video");
    v.removeAttribute("src");
    v.load();
  }

  function reproducir(id) {
    soltar();
    const v = $("video");
    const fuente = "/en-vivo/metropolitano.m3u8?t=" + encodeURIComponent(id);
    if (nativo()) {
      v.src = fuente;
    } else if (window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls({ liveSyncDurationCount: 2, manifestLoadingMaxRetry: 6, levelLoadingMaxRetry: 6 });
      hls.loadSource(fuente);
      hls.attachMedia(v);
      hls.on(window.Hls.Events.ERROR, (_, d) => { if (d && d.fatal) { tramo = null; } });
    } else {
      aviso("Este navegador no puede mostrar la transmisión", "Ábrela en Chrome, Edge, Firefox o Safari actualizados.");
      return;
    }
    v.play().catch(() => { /* sin el toque, se queda con el botón de reproducir */ });
    $("aviso").classList.add("hidden");
    $("reproductor").classList.remove("hidden");
  }

  async function revisar() {
    let e;
    try {
      const r = await fetch("/en-vivo/metropolitano.json", { cache: "no-store" });
      e = await r.json();
    } catch (err) {
      e = { al_aire: false, error: true };
    }
    const retraso = minutos(e.retraso_s);
    $("retraso").textContent = e.al_aire && retraso
      ? "La transmisión va con " + retraso + " de retraso, para que nadie pueda pasarle jugadas a quien está jugando."
      : "";
    if (!e.al_aire) {
      tramo = null;
      soltar();
      aviso(e.error ? "No se pudo revisar la transmisión" : "Ahora no hay transmisión",
        e.error ? "Se vuelve a intentar sola en unos segundos." : "Cuando la organización ponga una cámara al aire, aparece aquí sola. Puedes dejar esta página abierta.");
      return;
    }
    if (!e.listo) {
      tramo = null;
      soltar();
      aviso("La transmisión está por empezar", retraso
        ? "Va con " + retraso + " de retraso: el video aparece aquí solo cuando se cumpla ese tiempo."
        : "El video aparece aquí solo en unos segundos.");
      return;
    }
    if (e.tramo !== tramo) {
      tramo = e.tramo;
      reproducir(e.tramo);
    }
  }

  revisar();
  setInterval(() => { if (!document.hidden) revisar(); }, CADA);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) revisar(); });
})();

/*! rev bfb5bbb0d2d82f9f */
