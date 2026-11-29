/* El certificado de participación del Metropolitano 2026 (pedido del dueño,
 * 28/11/2026): uno por jugador, desde que termina el torneo, para bajarlo en
 * PDF desde «Mi inscripción» (js/metropolitano-mi-inscripcion.js).
 *
 * Se dibuja cada vez que alguien lo baja (no se guarda): el nombre y los
 * torneos de su inscripción, el logo de Ajedrez Integral al pie y su marca de
 * agua (TablaImagen.marcar, la misma copia de todas las imágenes del sitio).
 * El PDF lo arma ReportePDF.deImagen, como el diploma del Centroamericano.
 *
 * Ver «El correo del día antes, el certificado y la encuesta» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroCertificado = (function () {
  "use strict";
  const R = window.MetropolitanoReglas;
  // Desde el último día del torneo (el 30 de diciembre se juegan la ronda 9 y el blitz).
  const DESDE = "2026-12-30";
  const disponible = () => window.HoraCR.hoy() >= DESDE;

  function cargar(src) {
    return new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  }
  // Un texto que no cabe se achica hasta caber.
  function ajustar(ctx, texto, max, tam, peso, letra) {
    let t = tam;
    do { ctx.font = peso + " " + t + "px " + letra; t -= 4; } while (ctx.measureText(texto).width > max && t > 24);
  }

  async function dibujar(x) {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const letra = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const W = 2339, H = 1654, cx = W / 2;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    // El azul del sitio, en diagonal, con un marco dorado doble.
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#102a43"); g.addColorStop(1, "#243b53");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#f0b429"; ctx.lineWidth = 14; ctx.strokeRect(60, 60, W - 120, H - 120);
    ctx.lineWidth = 4; ctx.strokeRect(92, 92, W - 184, H - 184);
    ctx.textAlign = "center"; ctx.fillStyle = "#f0b429";
    ctx.font = "700 46px " + letra; ctx.fillText("FEDERACIÓN COSTARRICENSE DE AJEDREZ", cx, 230);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 120px " + letra; ctx.fillText("Certificado de participación", cx, 400);
    ctx.font = "400 54px " + letra; ctx.fillStyle = "#d9e2ec"; ctx.fillText("Se otorga a", cx, 540);
    const nombre = ((x.titulo ? x.titulo + " " : "") + x.nombre + " " + x.apellidos).trim();
    ctx.fillStyle = "#ffffff"; ajustar(ctx, nombre, W - 420, 130, "800", letra); ctx.fillText(nombre, cx, 700);
    ctx.fillStyle = "#f0b429"; ctx.fillRect(cx - 420, 740, 840, 6);
    const torneos = (x.torneos || []).map((t) => (R.TORNEOS[t] || { nombre: t }).nombre);
    const por = "por su participación en " + (torneos.length ? (torneos.length > 1 ? torneos.slice(0, -1).join(", ") + " y " + torneos[torneos.length - 1] : torneos[0]) : "el torneo");
    ctx.fillStyle = "#d9e2ec"; ajustar(ctx, por, W - 420, 56, "400", letra); ctx.fillText(por, cx, 850);
    ctx.fillStyle = "#ffffff"; ctx.font = "700 66px " + letra; ctx.fillText("XLVII Torneo Internacional Metropolitano 2026", cx, 970);
    ctx.fillStyle = "#d9e2ec"; ctx.font = "400 50px " + letra;
    ctx.fillText("Del 26 al 30 de diciembre de 2026 · Estadio Nacional de Costa Rica", cx, 1050);
    ctx.font = "400 40px " + letra; ctx.fillText(x.codigo || "", cx, 1130);
    // El logo de Ajedrez Integral al pie, con su nombre al lado (como todos los certificados de torneo).
    const logo = await cargar("img/logo-marca.png");
    ctx.textAlign = "left"; ctx.font = "700 44px " + letra; ctx.fillStyle = "#ffffff";
    const ancho = ctx.measureText("Ajedrez Integral").width, alto = 72, lw = logo ? Math.round(alto * logo.width / logo.height) : 0;
    const x0 = cx - (lw + 18 + ancho) / 2, y0 = H - 270;
    if (logo) ctx.drawImage(logo, x0, y0, lw, alto);
    ctx.fillText("Ajedrez Integral", x0 + lw + 18, y0 + alto * 0.68);
    if (window.TablaImagen && window.TablaImagen.marcar) await window.TablaImagen.marcar(c);
    return c;
  }

  async function bajar(x, boton) {
    if (boton) boton.disabled = true;
    try {
      const c = await dibujar(x);
      const jpeg = await new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/jpeg", 0.92));
      const blob = window.ReportePDF.deImagen({ jpeg: new Uint8Array(await jpeg.arrayBuffer()), ancho: c.width, alto: c.height, horizontal: true,
        titulo: "Certificado de participación · " + x.nombre + " " + x.apellidos + " · Metropolitano 2026", autor: "Ajedrez Integral" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = "Metropolitano 2026 - certificado - " + (window.Adjuntos ? window.Adjuntos.nombreSeguro(x.nombre + " " + x.apellidos) : x.codigo) + ".pdf";
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      return true;
    } finally { if (boton) boton.disabled = false; }
  }

  return { DESDE, disponible, dibujar, bajar };
})();

/*! rev bfb5bbb0d2d82f9f */
