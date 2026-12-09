/* El código de metropolitano-en-vivo.html: la transmisión pública de las
 * cámaras del Metropolitano 2026.
 *
 * Pregunta cada 3 segundos al worker (/en-vivo/metropolitano.json) si hay
 * algo al aire, con cuánto retraso y cuáles son los últimos pedazos de video
 * que ya se pueden ver. Cada pedazo es un archivo entero (MP4 o WebM, de unos
 * 4 segundos, grabado por la sala de control) y esta página los va pegando
 * uno detrás de otro en el mismo video con MediaSource (ManagedMediaSource en
 * el iPhone), en modo «sequence»: cada archivo empieza su reloj en cero y el
 * navegador lo pone a continuación del anterior.
 *
 * El retraso no lo pone esta página: el worker solo entrega los pedazos que
 * ya son más viejos que el retraso que eligió la organización, así que no hay
 * forma de adelantarse desde el navegador.
 *
 * Cada vez que la organización cambia de cámara empieza un tramo nuevo (otra
 * grabación): al cambiar el tramo, el reproductor se arma de nuevo.
 *
 * Ver «Las cámaras del torneo» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const CADA = 3000;
  const Fuente = window.ManagedMediaSource || window.MediaSource;
  let rep = null;        // { tramo, tipo, ms, sb, ultimo, url }
  let trabajando = false;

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
    const v = $("video");
    if (rep && rep.url) URL.revokeObjectURL(rep.url);
    rep = null;
    v.removeAttribute("src");
    v.load();
  }

  function armar(tramo, tipo) {
    soltar();
    const v = $("video");
    if (!Fuente || !Fuente.isTypeSupported(tipo)) {
      aviso("Este navegador no puede mostrar la transmisión", "Ábrela en Chrome, Edge, Firefox o Safari actualizados.");
      return null;
    }
    const ms = new Fuente();
    const nuevo = { tramo, tipo, ms, sb: null, ultimo: null, url: URL.createObjectURL(ms) };
    rep = nuevo;
    v.disableRemotePlayback = true;   // lo pide ManagedMediaSource
    v.src = nuevo.url;
    return new Promise((listo) => {
      ms.addEventListener("sourceopen", () => {
        if (rep !== nuevo) return listo(null);
        nuevo.sb = ms.addSourceBuffer(tipo);
        nuevo.sb.mode = "sequence";
        listo(nuevo);
      }, { once: true });
    });
  }

  function anexar(r, datos) {
    return new Promise((listo, falla) => {
      const sb = r.sb;
      const fin = () => { sb.removeEventListener("updateend", fin); sb.removeEventListener("error", mal); listo(); };
      const mal = () => { sb.removeEventListener("updateend", fin); sb.removeEventListener("error", mal); falla(new Error("el navegador no aceptó el pedazo")); };
      sb.addEventListener("updateend", fin);
      sb.addEventListener("error", mal);
      sb.appendBuffer(datos);
    });
  }

  // Lo ya visto se borra (la memoria no crece en una tarde entera) y, si se
  // quedó muy atrás (la pestaña estuvo escondida), salta cerca del final.
  async function ordenar(r) {
    const v = $("video");
    const b = r.sb.buffered;
    if (!b.length) return;
    const fin = b.end(b.length - 1);
    if (fin - v.currentTime > 15 || v.currentTime < b.start(0)) v.currentTime = Math.max(b.start(b.length - 1), fin - 4);
    if (v.currentTime - b.start(0) > 40 && !r.sb.updating) {
      await new Promise((listo) => { r.sb.addEventListener("updateend", listo, { once: true }); r.sb.remove(0, v.currentTime - 30); });
    }
    if (v.paused) v.play().catch(() => { /* sin el toque, se queda con el botón de reproducir */ });
  }

  async function traer(r, pedazos) {
    // La primera vez, solo los dos últimos: así arranca cerca de «ahora menos el retraso».
    const nuevos = r.ultimo == null ? pedazos.slice(-2) : pedazos.filter((p) => p.fin > r.ultimo);
    for (const p of nuevos) {
      if (rep !== r) return;
      const res = await fetch(p.u);
      if (!res.ok) throw new Error("el pedazo contestó " + res.status);
      const datos = await res.arrayBuffer();
      if (rep !== r) return;
      await anexar(r, datos);
      r.ultimo = p.fin;
    }
    if (nuevos.length) await ordenar(r);
  }

  async function revisar() {
    if (trabajando) return;
    trabajando = true;
    try {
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
        soltar();
        aviso(e.error ? "No se pudo revisar la transmisión" : "Ahora no hay transmisión",
          e.error ? "Se vuelve a intentar sola en unos segundos." : "Cuando la organización ponga una cámara al aire, aparece aquí sola. Puedes dejar esta página abierta.");
        return;
      }
      if (!e.listo || !e.pedazos || !e.pedazos.length) {
        soltar();
        aviso("La transmisión está por empezar", retraso
          ? "Va con " + retraso + " de retraso: el video aparece aquí solo cuando se cumpla ese tiempo."
          : "El video aparece aquí solo en unos segundos.");
        return;
      }
      let r = rep;
      if (!r || r.tramo !== e.tramo || r.tipo !== e.tipo) {
        r = await armar(e.tramo, e.tipo);
        if (!r) return;
      }
      $("aviso").classList.add("hidden");
      $("reproductor").classList.remove("hidden");
      try {
        await traer(r, e.pedazos);
      } catch (err) {
        // Un pedazo que no llegó o no entró: se arma de nuevo en la próxima vuelta.
        if (rep === r) soltar();
      }
    } finally {
      trabajando = false;
    }
  }

  revisar();
  setInterval(() => { if (!document.hidden) revisar(); }, CADA);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) revisar(); });
})();

/*! rev bfb5bbb0d2d82f9f */
