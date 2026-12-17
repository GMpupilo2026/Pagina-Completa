/* Los certificados de norma de árbitro de FIDE, llenos: el FA1 (FIDE Arbiter
 * Norm Report Form) y el IA1 (International Arbiter Norm Report Form).
 *
 * Son los del Anexo 1 del B.06.1 vigente desde el 1 de marzo de 2026
 * (handbook.fide.com/files/handbook/FA1_2026.pdf e IA1_2026.pdf, iguales a los
 * de 2024): una sola hoja con los datos del árbitro y del evento, la frase de
 * certificación, la firma del árbitro principal y la de la federación que lo
 * autentica. Los dos piden lo mismo; cambian el título y la frase.
 *
 * Se dibuja la hoja entera en un lienzo, con los rótulos en inglés tal cual los
 * imprime FIDE, y los datos encima en azul oscuro para que se distingan de lo
 * impreso. Las firmas y sus fechas quedan en blanco: se firman a mano. La marca
 * de agua de Ajedrez Integral la pone TablaImagen.marcar, como en todos los
 * documentos del sitio, y el PDF lo arma ReportePDF.deImagen.
 *
 *   NormaArbitroFIDE.dibujar(tipo, d) → canvas   (tipo: "af" o "ai")
 *   NormaArbitroFIDE.pdf(tipo, d)     → Blob
 *
 * d: { apellidos, nombre, fideId, federacion, evento, frs, fedEvento, sede,
 *      primera, ultima, sistema, rondas, jugadores, conElo, federaciones,
 *      titulados, ritmo, principal: { nombre, cargo, federacion },
 *      autentica }  — todo texto; lo que falta queda en blanco.
 */
(function (raiz) {
  "use strict";

  const W = 1240, H = 1754;            // A4 a 150 puntos por pulgada.
  const X0 = 120, X1 = 1120, MITAD = 652;
  const TINTA = "#0b2a5b";             // Los datos: azul oscuro sobre blanco (contraste 13:1).
  const SERIF = "'Times New Roman', Times, serif";
  const SANS = "Arial, Helvetica, sans-serif";

  const TEXTOS = {
    af: { titulo: "FIDE Arbiter Norm Report Form", codigo: "FA1", nivel: "a FIDE", norma: "a FIDE Arbiter norm", titulo2: "FA" },
    ai: { titulo: "International Arbiter Norm Report Form", codigo: "IA1", nivel: "an International", norma: "an International Arbiter norm", titulo2: "IA" },
  };

  // Un texto que no cabe se achica hasta caber.
  function encajar(ctx, texto, max, tam, peso, letra) {
    let t = tam;
    do { ctx.font = peso + " " + t + "px " + letra; t -= 1; } while (ctx.measureText(texto).width > max && t > 12);
  }

  // Un párrafo justificado a la izquierda, cortado por palabras.
  function parrafo(ctx, texto, x, y, ancho, salto) {
    const palabras = texto.split(" ");
    let linea = "";
    for (const p of palabras) {
      const prueba = linea ? linea + " " + p : p;
      if (ctx.measureText(prueba).width > ancho && linea) { ctx.fillText(linea, x, y); y += salto; linea = p; } else linea = prueba;
    }
    if (linea) ctx.fillText(linea, x, y);
    return y + salto;
  }

  /* Una celda: el rótulo impreso y, a su derecha, el dato. */
  function celda(ctx, x, y, ancho, alto, rotulo, dato, negrita) {
    ctx.strokeRect(x, y, ancho, alto);
    ctx.fillStyle = "#000"; ctx.font = (negrita ? "700 " : "400 ") + "25px " + SERIF;
    ctx.fillText(rotulo, x + 12, y + alto / 2 + 9);
    if (dato === undefined || dato === null || dato === "") return;
    const ini = x + 12 + ctx.measureText(rotulo).width + 12;
    ctx.fillStyle = TINTA; encajar(ctx, String(dato), x + ancho - ini - 10, 25, "600", SANS);
    ctx.fillText(String(dato), ini, y + alto / 2 + 9);
  }

  async function dibujar(tipo, d) {
    const T = TEXTOS[tipo] || TEXTOS.af;
    d = d || {};
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#000"; ctx.lineWidth = 1.5; ctx.textBaseline = "alphabetic";

    // El encabezado: el nombre del formulario y su código a la derecha.
    ctx.fillStyle = "#000"; ctx.font = "700 29px " + SERIF; ctx.textAlign = "left";
    ctx.fillText(T.titulo, X0, 150);
    ctx.textAlign = "right"; ctx.fillText(T.codigo, X1, 150); ctx.textAlign = "left";

    // Los datos del árbitro y del evento.
    const ancho = X1 - X0, izq = MITAD - X0, der = X1 - MITAD, alto = 42;
    let y = 195;
    const fila = (a, b) => { celda(ctx, X0, y, izq, alto, a[0], a[1], a[2]); celda(ctx, MITAD, y, der, alto, b[0], b[1], b[2]); y += alto; };
    const entera = (r, v) => { celda(ctx, X0, y, ancho, alto, r, v); y += alto; };
    fila(["Last Name:", d.apellidos, true], ["First Name:", d.nombre, true]);
    fila(["FIDE ID Number:", d.fideId, true], ["Federation:", d.federacion, true]);
    entera("Name of event:", d.evento);
    entera("FRS event code(s):", d.frs);
    fila(["Federation of event:", d.fedEvento], ["Venue:", d.sede]);
    fila(["Date of first round:", d.primera], ["Date of last round:", d.ultima]);
    fila(["System:", d.sistema], ["Number of rounds:", d.rondas]);
    fila(["Number of players:", d.jugadores], ["Number of FIDE rated players:", d.conElo]);
    fila(["Number of federations represented:", d.federaciones], ["Number of titled players:", d.titulados]);
    entera("Time control:", d.ritmo);

    // La frase de certificación.
    ctx.fillStyle = "#000"; ctx.font = "400 27px " + SERIF;
    y = parrafo(ctx, "I hereby confirm that the Arbiter’s performance was of the required standard for " + T.nivel + " Arbiter.", X0, y + 56, ancho, 36);

    // La firma del árbitro principal: el nombre, el cargo y la federación van
    // escritos; la firma y la fecha, a mano.
    const p = d.principal || {};
    const c1 = 560, c2 = 880;
    y += 28;
    celda(ctx, X0, y, c1 - X0, alto, "Name:", p.nombre); celda(ctx, c1, y, X1 - c1, alto, "Signature:", ""); y += alto;
    celda(ctx, X0, y, c1 - X0, alto, "Position:", p.cargo); celda(ctx, c1, y, c2 - c1, alto, "Federation:", p.federacion); celda(ctx, c2, y, X1 - c2, alto, "Date:", ""); y += alto;

    // La autenticación de la federación.
    y += 44;
    ctx.strokeRect(X0, y, ancho, 76);
    ctx.fillStyle = "#000"; ctx.font = "400 25px " + SERIF; ctx.fillText("Name and position of Authenticating Federation official:", X0 + 12, y + 32);
    if (d.autentica) { ctx.fillStyle = TINTA; encajar(ctx, d.autentica, ancho - 24, 25, "600", SANS); ctx.fillText(d.autentica, X0 + 12, y + 64); }
    y += 76;
    celda(ctx, X0, y, c2 - X0, alto, tipo === "ai" ? "Signature:" : "Signature", ""); celda(ctx, c2, y, X1 - c2, alto, tipo === "ai" ? "Date:" : "Date", ""); y += alto;

    // Lo que FIDE imprime debajo.
    ctx.fillStyle = "#000"; ctx.font = "400 27px " + SERIF;
    y = parrafo(ctx, "The organizer is responsible for providing the above certificate to each Arbiter who in the opinion of the Chief Arbiter has qualified for " + T.norma + " and who requests it before the end of the tournament. The Chief Arbiter is responsible for providing the signed certificate to the organising federation for authentication.", X0, y + 60, ancho, 36);
    y += 60;
    const yCaja = y;
    const fin = parrafo(ctx, "When applying for the " + T.titulo2 + " title, the applicant’s federation must attach a copy of any appeals decisions.", X0 + 6, y + 30, ancho - 12, 36);
    ctx.strokeRect(X0, yCaja, ancho, fin - yCaja - 18);
    ctx.fillStyle = "#c00000"; ctx.font = "400 19px " + SERIF;
    ctx.fillText("PRIVACY NOTICE: this form contains personal data, please check FIDE Privacy policy at www.fide.com/privacy", X0, fin + 30);

    if (raiz.TablaImagen && raiz.TablaImagen.marcar) await raiz.TablaImagen.marcar(c);
    return c;
  }

  async function pdf(tipo, d) {
    const c = await dibujar(tipo, d);
    const jpeg = await new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/jpeg", 0.92));
    return raiz.ReportePDF.deImagen({ jpeg: new Uint8Array(await jpeg.arrayBuffer()), ancho: c.width, alto: c.height, horizontal: false,
      titulo: (TEXTOS[tipo] || TEXTOS.af).titulo + " · " + [d.nombre, d.apellidos].filter(Boolean).join(" "), autor: "Ajedrez Integral" });
  }

  raiz.NormaArbitroFIDE = { dibujar, pdf, TEXTOS };
})(window);

/*! rev bfb5bbb0d2d82f9f */
