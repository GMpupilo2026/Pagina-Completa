/* Los certificados de norma de árbitro de FIDE, llenos: el FA1 (FIDE Arbiter
 * Norm Report Form) y el IA1 (International Arbiter Norm Report Form); y el
 * IT3 (Tournament Report Form), el informe del torneo (más abajo).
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

  /* El IT3 (Tournament Report Form), el informe del torneo de FIDE
     (handbook.fide.com/files/handbook/norm_report_form_it3.pdf, del B.01): una
     hoja con el torneo, quién lo organiza, el ritmo, el sistema de pareo, la
     tabla de jugadores por Elo y título (cuántos, de cuántas federaciones, de
     la federación anfitriona y de las demás) y el equipo de árbitros.

       NormaArbitroFIDE.dibujarIT3(d) → canvas
       NormaArbitroFIDE.pdfIT3(d)     → Blob

     d: { federacion, torneo, lugar, inicio, fin, organizador, contacto, rondas,
          porDia, ritmo, tipo, sistemaSuizo, programa, observaciones,
          tabla: { Rated: [n, feds, local, fuera], Unrated, GM, WGM, IM, WIM, FM, WFM },
          principal, contactoPrincipal, adjunto, arbitros: [ … ] } */
  const SANS_IT3 = "Arial, Helvetica, sans-serif";
  function caja(ctx, x, y, w, h, grueso) { ctx.lineWidth = grueso ? 3 : 1.5; ctx.strokeRect(x, y, w, h); ctx.lineWidth = 1.5; }
  function rotulo(ctx, texto, x, y, tam, negrita) { ctx.fillStyle = "#000"; ctx.font = (negrita ? "700 " : "400 ") + (tam || 24) + "px " + SANS_IT3; ctx.fillText(texto, x, y); }
  function dato(ctx, texto, x, y, max, tam) {
    if (texto === undefined || texto === null || texto === "") return;
    ctx.fillStyle = TINTA; encajar(ctx, String(texto), max, tam || 24, "600", SANS); ctx.fillText(String(texto), x, y);
  }
  function linea(ctx, x0, x1, y) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
  function casilla(ctx, x, y, marcada) {
    ctx.strokeRect(x, y - 18, 18, 18);
    if (marcada) { ctx.fillStyle = TINTA; ctx.font = "700 20px " + SANS; ctx.fillText("X", x + 2, y - 1); }
  }

  async function dibujarIT3(d) {
    d = d || {};
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#000"; ctx.lineWidth = 1.5;
    const A = 105, B = 1170, ancho = B - A;

    ctx.fillStyle = "#000"; ctx.font = "700 29px " + SERIF; ctx.textAlign = "left"; ctx.fillText("Tournament Report Form", A, 120);
    ctx.textAlign = "right"; ctx.fillText("IT3", B, 120); ctx.textAlign = "left";

    let y = 145;
    // Federación y nombre.
    caja(ctx, A, y, 335, 64, true); caja(ctx, A + 335, y, ancho - 335, 64, true);
    rotulo(ctx, "Federation", A + 10, y + 26, 24, true); dato(ctx, d.federacion, A + 10, y + 56, 315);
    rotulo(ctx, "Name of Tournament", A + 345, y + 26, 24, true); dato(ctx, d.torneo, A + 345, y + 56, ancho - 355);
    y += 64;
    // Lugar y fechas.
    caja(ctx, A, y, 520, 64, true); caja(ctx, A + 520, y, 265, 64, true); caja(ctx, A + 785, y, ancho - 785, 64, true);
    rotulo(ctx, "Country and Place of Tournament", A + 10, y + 26); dato(ctx, d.lugar, A + 10, y + 56, 500);
    rotulo(ctx, "Starting date", A + 530, y + 26); dato(ctx, d.inicio, A + 530, y + 56, 245);
    rotulo(ctx, "Ending date", A + 795, y + 26); dato(ctx, d.fin, A + 795, y + 56, ancho - 805);
    y += 64;
    // Quien organiza y su contacto.
    caja(ctx, A, y, ancho, 190, true);
    rotulo(ctx, "Organizer of the Tournament", A + 10, y + 28);
    dato(ctx, d.organizador, A + 10, y + 62, ancho - 20); linea(ctx, A + 10, B - 10, y + 70);
    ctx.textAlign = "center"; rotulo(ctx, "Contact Information (E-mail) of the person responsible for information:", A + ancho / 2, y + 90, 15); ctx.textAlign = "left";
    dato(ctx, d.contacto, A + 10, y + 125, ancho - 20); linea(ctx, A + 10, B - 10, y + 133);
    linea(ctx, A + 10, B - 10, y + 170);
    y += 190;
    // Rondas, rondas por día y ritmo.
    caja(ctx, A, y, 270, 90, true); caja(ctx, A + 270, y, 400, 90, true); caja(ctx, A + 670, y, ancho - 670, 90, true);
    rotulo(ctx, "Number of Rounds", A + 10, y + 28); dato(ctx, d.rondas, A + 10, y + 70, 250);
    rotulo(ctx, "Schedule (number of rounds/day)", A + 280, y + 28); dato(ctx, d.porDia, A + 280, y + 70, 380);
    rotulo(ctx, "Rate(s) of play", A + 680, y + 28);
    // El ritmo puede ser largo: en dos renglones si no cabe en uno.
    if (d.ritmo) {
      ctx.fillStyle = TINTA; ctx.font = "600 18px " + SANS;
      parrafo(ctx, String(d.ritmo), A + 680, y + 52, ancho - 690, 20);
    }
    y += 90;
    // Tipo de torneo y sistema de pareo.
    caja(ctx, A, y, 335, 190, true); caja(ctx, A + 335, y, ancho - 335, 190, true);
    rotulo(ctx, "Tournament Type", A + 10, y + 30); dato(ctx, d.tipo, A + 10, y + 70, 315);
    const px = A + 345;
    rotulo(ctx, "Pairing System of a", px, y + 30);
    rotulo(ctx, "Swiss System Tournament", px, y + 72); dato(ctx, d.sistemaSuizo, px + 300, y + 70, B - px - 310); linea(ctx, px + 295, B - 15, y + 76);
    rotulo(ctx, "Manual", px, y + 114); casilla(ctx, px + 88, y + 114, d.programa === ""); rotulo(ctx, "Person responsible", px + 120, y + 114); linea(ctx, px + 335, B - 15, y + 118);
    rotulo(ctx, "Computerized", px, y + 156); casilla(ctx, px + 160, y + 156, !!d.programa); rotulo(ctx, "Program used", px + 195, y + 156);
    dato(ctx, d.programa, px + 360, y + 154, B - px - 375); linea(ctx, px + 355, B - 15, y + 160);
    y += 190;
    // Observaciones.
    caja(ctx, A, y, ancho, 150, true);
    rotulo(ctx, "Special Remarks (exceptions in pairing, restart option,...)", A + 10, y + 28);
    dato(ctx, d.observaciones, A + 10, y + 62, ancho - 20);
    [70, 105, 140].forEach((k) => linea(ctx, A + 10, B - 10, y + k));
    y += 150;
    // La tabla de jugadores.
    const col = ancho / 10, cab = ["Type", "Number", "Number of feds", "host fed players", "other fed players"];
    caja(ctx, A, y, ancho, 44 + 4 * 34, true);
    for (let i = 1; i < 10; i++) {
      ctx.lineWidth = i === 5 ? 3 : 1.5;
      ctx.beginPath(); ctx.moveTo(A + i * col, y); ctx.lineTo(A + i * col, y + 44 + 4 * 34); ctx.stroke();
    }
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 2; k++) cab.forEach((t, i) => {
      const x = A + (k * 5 + i) * col + 6, partes = t.split(" ");
      const dos = partes.length > 1 ? [partes.slice(0, Math.ceil(partes.length / 2)).join(" "), partes.slice(Math.ceil(partes.length / 2)).join(" ")] : [t];
      dos.forEach((r, j) => rotulo(ctx, r, x, y + 18 + j * 19, 16));
    });
    linea(ctx, A, B, y + 44);
    const filas = [["Rated", "Unrated"], ["GM", "WGM"], ["IM", "WIM"], ["FM", "WFM"]], tabla = d.tabla || {};
    filas.forEach(([izq, der], f) => {
      const yy = y + 44 + f * 34;
      if (f) linea(ctx, A, B, yy);
      [izq, der].forEach((tipo, k) => {
        rotulo(ctx, tipo, A + k * 5 * col + 6, yy + 24, 17);
        (tabla[tipo] || []).forEach((v, i) => { ctx.textAlign = "center"; dato(ctx, v, A + (k * 5 + i + 1) * col + col / 2, yy + 25, col - 10, 20); ctx.textAlign = "left"; });
      });
    });
    y += 44 + 4 * 34;
    // El principal y su contacto.
    caja(ctx, A, y, ancho, 150, true);
    rotulo(ctx, "Chief Arbiter and contact information for Chief Arbiter (Email)", A + 10, y + 30);
    dato(ctx, d.principal, A + 10, y + 66, ancho - 20); linea(ctx, A + 10, B - 10, y + 74);
    dato(ctx, d.contactoPrincipal, A + 10, y + 104, ancho - 20); linea(ctx, A + 10, B - 10, y + 112);
    linea(ctx, A + 10, B - 10, y + 142);
    y += 150;
    // Adjunto y árbitros.
    const otros = [["Deputy Chief Arbiter", d.adjunto]].concat([0, 1, 2].map((i) => ["Arbiter", (d.arbitros || [])[i]]));
    if ((d.arbitros || []).length > 3) otros[3][1] = d.arbitros.slice(2).join("; ");
    otros.forEach(([r, v]) => {
      caja(ctx, A, y, ancho, 48);
      rotulo(ctx, r, A + 10, y + 32, 20); dato(ctx, v, A + 260, y + 32, ancho - 270, 22);
      y += 48;
    });

    ctx.fillStyle = "#000"; ctx.font = "400 19px " + SERIF;
    const pie = "The organizer must provide this report form to each arbiter who has achieved a norm, his/her federation, the organizing federation and the FIDE Secretariat.";
    let yp = parrafo(ctx, pie, A, y + 40, ancho, 24);
    ctx.fillStyle = "#c00000";
    parrafo(ctx, "PRIVACY NOTICE: Chief Organizer's and Chief Arbiter's email address is required only for institutional purposes and will be displayed on FIDE website. Please, refer to FIDE Data Protection Policy published in FIDE at https://www.fide.com/privacy", A, yp, ancho, 24);

    if (raiz.TablaImagen && raiz.TablaImagen.marcar) await raiz.TablaImagen.marcar(c);
    return c;
  }

  async function pdfIT3(d) {
    const c = await dibujarIT3(d);
    const jpeg = await new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/jpeg", 0.92));
    return raiz.ReportePDF.deImagen({ jpeg: new Uint8Array(await jpeg.arrayBuffer()), ancho: c.width, alto: c.height, horizontal: false,
      titulo: "Tournament Report Form IT3 · " + (d.torneo || ""), autor: "Ajedrez Integral" });
  }

  // La tabla del IT3 con la lista de jugadores ({ titulo, fed, elo }) y la
  // federación anfitriona: por cada tipo, cuántos, de cuántas federaciones,
  // cuántos de la anfitriona y cuántos de las demás.
  function tablaIT3(jugadores, anfitriona) {
    const tipos = { Rated: (j) => Number(j.elo) > 0, Unrated: (j) => !(Number(j.elo) > 0) };
    ["GM", "WGM", "IM", "WIM", "FM", "WFM"].forEach((t) => { tipos[t] = (j) => String(j.titulo || "").toUpperCase() === t; });
    const out = {};
    Object.keys(tipos).forEach((t) => {
      const l = (jugadores || []).filter(tipos[t]);
      const feds = new Set(l.map((j) => String(j.fed || "").toUpperCase()).filter(Boolean));
      const local = l.filter((j) => String(j.fed || "").toUpperCase() === anfitriona).length;
      out[t] = [String(l.length), String(feds.size), String(local), String(l.length - local)];
    });
    return out;
  }

  raiz.NormaArbitroFIDE = { dibujar, pdf, dibujarIT3, pdfIT3, tablaIT3, TEXTOS };
})(window);

/*! rev bfb5bbb0d2d82f9f */
