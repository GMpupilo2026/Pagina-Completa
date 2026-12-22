/* Ajedrez Integral — la imagen de una persona del Metropolitano 2026 para
 * compartir en sus redes («¡Voy a jugar!»).
 *
 * El gafete no es para publicarlo: lleva el código de la inscripción, el
 * ícono del albergue y el QR. Esta imagen (1080 × 1350) lleva solo la foto,
 * el nombre, el torneo o el rol, las fechas, y grande la marca de Ajedrez
 * Integral, pegada a la foto para que no se vaya al recortar.
 *
 * La abren metropolitano-mi-inscripcion.html (un botón por persona) y
 * inscripcion-metropolitano.html al terminar. TODO se arma en el navegador:
 * la foto que se elige aquí no se sube a ningún lado. «Mi inscripción» no
 * recibe la foto del gafete a propósito, así que ahí se elige una.
 *
 *     MetroImagenRedes.puede(x)              -> ¿esta persona tiene imagen? (no, quien solo compra parqueo)
 *     MetroImagenRedes.abrir([{ x, foto }], idioma)   x: la inscripción; foto: Image o null
 *     MetroImagenRedes.dibujar(lienzo, x, foto, idioma)
 *
 * Ver «La imagen para compartir en redes» en docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroImagenRedes = (function () {
  "use strict";
  const R = () => window.MetropolitanoReglas;
  const D = () => window.GafetesDibujo;
  const W = 1080, H = 1350, TINTA = "#1d134d", LETRA = "Inter, system-ui, sans-serif";
  const PAGINA = "ajedrez-integral.com/metropolitano-2026";
  const TX = {
    es: { titulo: "Imagen para tus redes", cerrar: "Cerrar", quien: "¿De quién es la imagen?", elegir: "📷 Elegir la foto", cambiar: "📷 Cambiar la foto", quitar: "Quitar la foto",
      nota: "La imagen se arma en tu aparato: la foto que elijas aquí no se sube a ningún lado. No lleva tu código ni tu hospedaje.",
      menor: "Si es menor de edad, compártela solo con el permiso de su familia.",
      compartir: "📣 Compartir", bajar: "⬇ Descargar la imagen", lista: "Imagen descargada. Ya la puedes publicar.", mala: "Esa foto no se pudo abrir: prueba con una JPG o PNG.",
      error: "No se pudo armar la imagen. Revisa la conexión e intenta de nuevo.",
      juego: "¡Voy a jugar!", voy: "¡Ahí estaré!", fechas: "Del 26 al 30 de diciembre", blitz: "30 de diciembre", lugar: "Estadio Nacional, Costa Rica", archivo: "Voy al Metropolitano 2026",
      texto: (j) => (j ? "¡Voy a jugar el Metropolitano 2026!" : "¡Voy al Metropolitano 2026!"), rol: (x) => R().rolDe(x.rol, x.sexo), alt: "Imagen para redes de " },
    en: { titulo: "Image for your social media", cerrar: "Close", quien: "Whose image is it?", elegir: "📷 Choose the photo", cambiar: "📷 Change the photo", quitar: "Remove the photo",
      nota: "The image is made on your device: the photo you choose here is not uploaded anywhere. It does not show your code or your lodging.",
      menor: "If the person is a minor, share it only with their family's permission.",
      compartir: "📣 Share", bajar: "⬇ Download the image", lista: "Image downloaded. You can post it now.", mala: "That photo could not be opened: try a JPG or PNG.",
      error: "The image could not be made. Check the connection and try again.",
      juego: "I'm playing!", voy: "I'll be there!", fechas: "December 26 to 30", blitz: "December 30", lugar: "Estadio Nacional, Costa Rica", archivo: "Metropolitano 2026",
      texto: (j) => (j ? "I'm playing the Metropolitano 2026!" : "I'll be at the Metropolitano 2026!"), alt: "Social media image of ",
      rol: (x) => ({ entrenador: "Coach", acompanante: "Companion", delegado: "Head of delegation", arbitro: "Arbiter" }[x.rol] || "") },
    // El francés vive en js/metropolitano-fr.js (`redes`): verificar-voseo.py no lee ese archivo.
    fr: (window.MetropolitanoFR && window.MetropolitanoFR.redes) || null,
  };
  const T = (idioma) => TX[idioma] || TX.es;
  const rolDe = (x) => x.rol || "jugador";
  const puede = (x) => !!x && rolDe(x) !== "parqueo";

  let recursos = null;
  function cargar() {
    if (!recursos) recursos = Promise.all([
      D().cargarImagen("img/metropolitano-2026/hojas-arriba.jpg"), D().cargarImagen("img/metropolitano-2026/hojas-abajo.jpg"),
      D().cargarImagen("img/metropolitano-2026/logo.png"), D().cargarImagen("img/fca-logo.png"), D().marcaDe(TINTA),
      document.fonts.load("800 80px Inter", "Año ¡"), document.fonts.load("600 40px Inter", "Año ¡"),
    ]).then(([arriba, abajo, metro, fca, marca]) => ({ arriba, abajo, metro, fca, marca })).catch((e) => { recursos = null; throw e; });
    return recursos;
  }

  function que(x) {
    const juega = rolDe(x) === "jugador", ts = juega ? (x.torneos || []).filter((k) => R().TORNEOS[k]) : [];
    const clasico = ts.find((k) => k !== "BLITZ");
    const color = juega ? R().TORNEOS[clasico || "BLITZ"].color : (R().ROLES[rolDe(x)] || {}).color || TINTA;
    return { juega, clasico, color, franja: clasico ? R().TORNEOS[clasico].nombre + (ts.includes("BLITZ") ? " + Blitz" : "") : R().TORNEOS.BLITZ.nombre };
  }

  async function dibujar(lienzo, x, foto, idioma) {
    const t = T(idioma), r = await cargar(), q = que(x);
    const nombre = D().nombrePropio([x.nombre, x.apellidos].filter(Boolean).join(" ").replace(/\s+/g, " ").trim());
    // La letra viene partida por alfabetos: la de un nombre como «Łukasz» se pide aparte.
    await document.fonts.load("800 76px Inter", nombre).catch(() => {});
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const medida = (im) => [im.naturalWidth || im.width, im.naturalHeight || im.height];
    const cabe = (im, x0, y0, w, h) => { const [a, b] = medida(im), k = Math.min(w / a, h / b); ctx.drawImage(im, x0 + (w - a * k) / 2, y0 + (h - b * k) / 2, a * k, b * k); };
    // Un renglón centrado en `cx`, achicado si no cabe en `max`.
    const linea = (texto, cx, y, tam, max, peso, color) => {
      ctx.font = peso + " " + tam + "px " + LETRA;
      const w = ctx.measureText(texto).width;
      if (w > max) ctx.font = peso + " " + Math.floor(tam * max / w) + "px " + LETRA;
      ctx.fillStyle = color; ctx.textAlign = "center"; ctx.fillText(texto, cx, y);
    };
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    const hojas = (im, y, h, abajo) => { const [a, b] = medida(im), al = b * W / a; ctx.save(); ctx.beginPath(); ctx.rect(0, y, W, h); ctx.clip(); ctx.drawImage(im, 0, abajo ? y + h - al : y, W, al); ctx.restore(); };
    hojas(r.arriba, 0, 110, false);
    hojas(r.abajo, H - 120, 120, true);
    cabe(r.metro, 90, 135, 400, 170);
    linea(q.juega ? t.juego : t.voy, 765, 250, 80, 490, 800, TINTA);

    // La foto a la izquierda y la marca grande a su derecha, a la misma
    // altura: quien recorta la foto con el nombre se lleva también la marca.
    const F = { x: 70, y: 335, w: 450, h: 560 };
    if (foto) {
      const [a, b] = medida(foto), k = Math.max(F.w / a, F.h / b), w = a * k, h = b * k;
      ctx.save(); ctx.beginPath(); ctx.roundRect(F.x, F.y, F.w, F.h, 28); ctx.clip();
      // Si sobra alto se recorta más de abajo que de arriba, para no cortar la cabeza.
      ctx.drawImage(foto, F.x + (F.w - w) / 2, F.y + (F.h - h) * 0.3, w, h); ctx.restore();
      ctx.strokeStyle = q.color; ctx.lineWidth = 10; ctx.beginPath(); ctx.roundRect(F.x, F.y, F.w, F.h, 28); ctx.stroke();
      cabe(r.marca, 560, 335, 450, 330);
    } else cabe(r.marca, 240, 335, 600, 330);
    const cx = foto ? 785 : W / 2, max = foto ? 450 : 900;
    linea(q.juega && !q.clasico ? t.blitz : t.fechas, cx, 765, 36, max, 700, TINTA);
    linea(t.lugar, cx, 815, 32, max, 600, TINTA);

    linea(nombre, W / 2, 985, 76, 940, 800, TINTA);
    ctx.fillStyle = q.color; ctx.beginPath(); ctx.roundRect(70, 1020, 940, 84, 20); ctx.fill();
    linea((q.juega ? q.franja : t.rol(x)).toUpperCase(), W / 2, 1077, 44, 880, 800, D().contraste(q.color, "#ffffff") < 4.5 ? "#111111" : "#ffffff");
    cabe(r.fca, 130, 1122, 80, 92);
    linea(PAGINA, 590, 1180, 34, 720, 700, TINTA);

    lienzo.width = W; lienzo.height = H;
    lienzo.getContext("2d").drawImage(c, 0, 0);
    lienzo.setAttribute("role", "img");
    lienzo.setAttribute("aria-label", t.alt + nombre + ": " + (q.juega ? t.juego + " " + q.franja : t.voy + " " + t.rol(x)) + ". Ajedrez Integral.");
    return nombre;
  }

  function el(tag, clase, texto) { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }

  function abrir(lista, idioma) {
    lista = lista.filter((p) => puede(p.x)).map((p) => ({ x: p.x, foto: p.foto || null }));
    if (!lista.length) return;
    const t = T(idioma), previo = document.activeElement;
    let i = 0, blob = null, turno = 0;
    const d = el("dialog", "metro-ventana"); d.id = "imagen-redes"; d.setAttribute("aria-labelledby", "redes-titulo"); d.setAttribute("data-no-traducir", "");
    const cab = el("div", "metro-ventana-cabeza"), h2 = el("h2", "", t.titulo); h2.id = "redes-titulo";
    const cerrar = el("button", "metro-boton", t.cerrar); cerrar.type = "button";
    cab.append(h2, cerrar);
    const cu = el("div", "metro-ventana-cuerpo space-y-4");
    if (lista.length > 1) {
      const l = el("label", "block text-sm font-semibold", t.quien); l.htmlFor = "redes-quien";
      const s = el("select", "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm"); s.id = "redes-quien";
      lista.forEach((p, k) => { const o = el("option", "", p.x.nombre + " " + p.x.apellidos); o.value = String(k); s.append(o); });
      s.addEventListener("change", () => { i = Number(s.value); estado.textContent = ""; pintar(); });
      cu.append(l, s);
    }
    const lienzo = el("canvas", "block w-full mx-auto rounded-lg border border-brand-200"); lienzo.style.maxWidth = "22rem"; lienzo.id = "redes-lienzo";
    const fila = () => el("div", "flex flex-wrap gap-2 justify-center");
    const deFoto = fila(), deSalida = fila();
    const archivo = el("input", "sr-only"); archivo.type = "file"; archivo.accept = "image/*"; archivo.id = "redes-foto"; archivo.tabIndex = -1; archivo.setAttribute("aria-hidden", "true");
    const elegir = el("button", "metro-boton"), quitar = el("button", "metro-boton", t.quitar), compartir = el("button", "metro-boton", t.compartir), bajar = el("button", "metro-boton", t.bajar);
    elegir.id = "redes-elegir"; quitar.id = "redes-quitar"; compartir.id = "redes-compartir"; bajar.id = "redes-bajar";
    [elegir, quitar, compartir, bajar].forEach((b) => { b.type = "button"; });
    const estado = el("p", "text-sm font-semibold text-center"); estado.id = "redes-estado"; estado.setAttribute("role", "status");
    deFoto.append(elegir, quitar, archivo); deSalida.append(compartir, bajar);
    cu.append(lienzo, deFoto, deSalida, estado, el("p", "text-sm", t.nota), el("p", "text-sm", t.menor));
    d.append(cab, cu);
    document.body.append(d);

    const nombreArchivo = () => (t.archivo + " - " + lista[i].x.nombre + " " + lista[i].x.apellidos).replace(/[\\/:*?"<>|]+/g, " ") + ".jpg";
    const comoArchivo = () => new File([blob], nombreArchivo(), { type: "image/jpeg" });
    // La imagen queda lista de una vez: el menú de compartir del celular solo
    // se abre si se llama en el mismo toque, sin esperar nada antes.
    async function pintar() {
      const mio = ++turno, p = lista[i];
      blob = null; compartir.disabled = bajar.disabled = true;
      elegir.textContent = p.foto ? t.cambiar : t.elegir; quitar.hidden = !p.foto;
      try {
        const c = document.createElement("canvas");
        await dibujar(c, p.x, p.foto, idioma);
        const b = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92));
        if (mio !== turno) return;
        if (!b) throw new Error("sin imagen");
        lienzo.width = W; lienzo.height = H; lienzo.getContext("2d").drawImage(c, 0, 0);
        lienzo.setAttribute("role", "img"); lienzo.setAttribute("aria-label", c.getAttribute("aria-label"));
        blob = b;
        compartir.hidden = !(navigator.canShare && navigator.canShare({ files: [comoArchivo()] }));
        compartir.disabled = bajar.disabled = false;
      } catch (e) { if (mio === turno) estado.textContent = t.error; }
    }
    elegir.addEventListener("click", () => archivo.click());
    quitar.addEventListener("click", () => { lista[i].foto = null; estado.textContent = ""; pintar(); elegir.focus(); });
    archivo.addEventListener("change", async () => {
      const a = archivo.files[0], p = lista[i]; archivo.value = "";
      if (!a) return;
      const url = URL.createObjectURL(a);
      try { p.foto = await D().cargarImagen(url); estado.textContent = ""; pintar(); }
      catch (e) { estado.textContent = t.mala; }
      finally { URL.revokeObjectURL(url); }
    });
    compartir.addEventListener("click", () => {
      navigator.share({ files: [comoArchivo()], text: t.texto(que(lista[i].x).juega) + " ♟️ https://" + PAGINA })
        .catch((e) => { if (e && e.name !== "AbortError") estado.textContent = t.error; });
    });
    bajar.addEventListener("click", () => {
      const a = document.createElement("a"), url = URL.createObjectURL(blob);
      a.href = url; a.download = nombreArchivo(); d.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      estado.textContent = t.lista;
    });
    cerrar.addEventListener("click", () => d.close());
    d.addEventListener("close", () => { turno++; d.remove(); if (previo && previo.focus) previo.focus(); });
    d.showModal();
    pintar();
  }

  return { puede, abrir, dibujar };
})();

/*! rev bfb5bbb0d2d82f9f */
