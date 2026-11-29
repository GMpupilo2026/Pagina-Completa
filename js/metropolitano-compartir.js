/* Ajedrez Integral — «Comparte el torneo» en la página del Metropolitano 2026.
 *
 * Para que cada jugador, profesor, club o familia invite a otros con un
 * toque: el mensaje listo para WhatsApp (o para copiar y pegar donde sea),
 * el botón de compartir del celular, y las imágenes y el afiche para bajar
 * (los genera herramientas/metropolitano-difusion.js, con el QR a la página).
 *
 * El mensaje sale de js/metropolitano-reglas.js (precios, premios y plazos):
 * el plazo dice lo que vale HOY (precio regular, recargo, solo el blitz), y
 * cuando todo cerró la ficha ya no ofrece nada. El enlace lleva el idioma de
 * la página (`?lang=en`), para que quien lo recibe la abra en el mismo.
 *
 * Una ficha en «Todo el torneo» y su ventana, en español, inglés y francés
 * (lo pinta este módulo en el idioma de la página: va con data-no-traducir).
 * Ver «Comparte el torneo» en docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroCompartir = (function () {
  "use strict";
  const URL_PAGINA = "https://ajedrez-integral.com/metropolitano-2026";
  const ARCHIVOS = {
    historia: "img/metropolitano-2026/historia.jpg",
    publicacion: "img/metropolitano-2026/publicacion.jpg",
    afiche: "documentos/metropolitano-2026/afiche-metropolitano-2026.pdf",
  };
  const MESES = {
    es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
    en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  };
  // «2026-12-16» → «16 de diciembre» / «December 16» / «16 décembre» (un día de calendario: se lee como texto).
  const partes = (iso) => { const [, m, d] = iso.split("-").map(Number); return { d, m }; };
  const DIA = {
    es: (iso) => { const p = partes(iso); return p.d + " de " + MESES.es[p.m - 1]; },
    en: (iso) => { const p = partes(iso); return MESES.en[p.m - 1] + " " + p.d; },
    fr: (iso) => { const p = partes(iso); return p.d + " " + MESES.fr[p.m - 1]; },
  };
  const TX = {
    es: {
      titulo: "Comparte el torneo", ficha: "Invita a tu club, tu colegio o tu familia: el mensaje listo para WhatsApp, las imágenes para redes y el afiche con QR.",
      accion: "Compartir →", cerrar: "Cerrar",
      intro: "Entre más jugadores, mejor torneo y más premios en juego. Manda el mensaje a tus grupos o baja las imágenes y el afiche.",
      mensajeTitulo: "El mensaje", whatsapp: "Mandar por WhatsApp", copiar: "Copiar el mensaje", copiado: "Mensaje copiado. Ya lo puedes pegar.",
      noCopiado: "No se pudo copiar: selecciona el texto y cópialo.", compartir: "Compartir…",
      imagenesTitulo: "Imágenes y afiche", bajar: "Bajar",
      archivos: {
        historia: ["Historia", "Para Instagram y los estados de WhatsApp (1080 × 1920)."],
        publicacion: ["Publicación", "Para Instagram y Facebook (1080 × 1350)."],
        afiche: ["Afiche para imprimir", "Tamaño carta, con el código QR a la página. Para clubes, colegios y torneos."],
      },
      alt: { historia: "La historia del Metropolitano 2026: categorías, precios, premios y el código QR a la página.",
        publicacion: "La publicación del Metropolitano 2026: categorías, precios, premios y el código QR a la página." },
      m: {
        titulo: "XLVII Torneo Internacional Metropolitano 2026",
        cuando: "Del 26 al 30 de diciembre · Estadio Nacional, La Sabana",
        categorias: (p) => "Categorías A, B, U14 y Blitz · " + p + " en premios",
        precios: (desde, tit) => "Desde " + desde + " (blitz) · " + tit + " juegan gratis",
        regular: (dia, rec, hasta) => "Precio regular hasta el " + dia + "; después, " + rec + " % más en los clásicos (hasta el " + hasta + ").",
        recargo: (hasta) => "Últimos días para los clásicos: cierran el " + hasta + ".",
        soloBlitz: (hasta) => "Los clásicos ya cerraron; el blitz se recibe hasta el " + hasta + ".",
        enlace: "Información e inscripción:",
        titulados: (l) => l.join(", ").replace(/, ([^,]+)$/, " y $1"),
      },
    },
    en: {
      titulo: "Share the tournament", ficha: "Invite your club, your school or your family: a ready-made WhatsApp message, images for social media and a poster with a QR code.",
      accion: "Share →", cerrar: "Close",
      intro: "The more players, the better the tournament. Send the message to your groups or download the images and the poster.",
      mensajeTitulo: "The message", whatsapp: "Send by WhatsApp", copiar: "Copy the message", copiado: "Message copied. You can paste it now.",
      noCopiado: "It could not be copied: select the text and copy it.", compartir: "Share…",
      imagenesTitulo: "Images and poster", bajar: "Download",
      archivos: {
        historia: ["Story", "For Instagram and WhatsApp status (1080 × 1920)."],
        publicacion: ["Post", "For Instagram and Facebook (1080 × 1350)."],
        afiche: ["Printable poster", "Letter size, with the QR code to the page. For clubs, schools and tournaments."],
      },
      alt: { historia: "The Metropolitano 2026 story: categories, prices, prizes and the QR code to the page.",
        publicacion: "The Metropolitano 2026 post: categories, prices, prizes and the QR code to the page." },
      m: {
        titulo: "47th Metropolitano International Tournament 2026",
        cuando: "December 26 to 30 · Estadio Nacional, La Sabana, Costa Rica",
        categorias: (p) => "Sections A, B, U14 and Blitz · " + p + " in prizes",
        precios: (desde, tit) => "From " + desde + " (blitz) · " + tit + " play for free",
        regular: (dia, rec, hasta) => "Regular price until " + dia + "; after that, " + rec + "% more in the classical tournaments (until " + hasta + ").",
        recargo: (hasta) => "Last days for the classical tournaments: registration closes on " + hasta + ".",
        soloBlitz: (hasta) => "The classical tournaments are closed; blitz registration is open until " + hasta + ".",
        enlace: "Information and registration:",
        titulados: (l) => l.join(", ").replace(/, ([^,]+)$/, " and $1"),
      },
    },
    fr: {
      titulo: "Partagez le tournoi", ficha: "Invitez votre club, votre école ou votre famille : le message prêt pour WhatsApp, les images pour les réseaux et l’affiche avec QR.",
      accion: "Partager →", cerrar: "Fermer",
      intro: "Plus il y a de joueurs, meilleur est le tournoi. Envoyez le message à vos groupes ou téléchargez les images et l’affiche.",
      mensajeTitulo: "Le message", whatsapp: "Envoyer par WhatsApp", copiar: "Copier le message", copiado: "Message copié. Vous pouvez le coller.",
      noCopiado: "La copie a échoué : sélectionnez le texte et copiez-le.", compartir: "Partager…",
      imagenesTitulo: "Images et affiche", bajar: "Télécharger",
      archivos: {
        historia: ["Story", "Pour Instagram et les statuts WhatsApp (1080 × 1920)."],
        publicacion: ["Publication", "Pour Instagram et Facebook (1080 × 1350)."],
        afiche: ["Affiche à imprimer", "Format lettre, avec le code QR vers la page. Pour les clubs, les écoles et les tournois."],
      },
      alt: { historia: "La story du Metropolitano 2026 : catégories, prix, récompenses et le code QR vers la page.",
        publicacion: "La publication du Metropolitano 2026 : catégories, prix, récompenses et le code QR vers la page." },
      m: {
        titulo: "XLVIIe Tournoi International Metropolitano 2026",
        cuando: "Du 26 au 30 décembre · Estadio Nacional, La Sabana, Costa Rica",
        categorias: (p) => "Tournois A, B, U14 et Blitz · " + p + " de prix",
        precios: (desde, tit) => "À partir de " + desde + " (blitz) · " + tit + " jouent gratuitement",
        regular: (dia, rec, hasta) => "Tarif normal jusqu’au " + dia + " ; ensuite, " + rec + " % de plus dans les tournois classiques (jusqu’au " + hasta + ").",
        recargo: (hasta) => "Derniers jours pour les tournois classiques : clôture le " + hasta + ".",
        soloBlitz: (hasta) => "Les tournois classiques sont clos ; le blitz reçoit des inscriptions jusqu’au " + hasta + ".",
        enlace: "Informations et inscription :",
        titulados: (l) => l.join(", ").replace(/, ([^,]+)$/, " et $1"),
      },
    },
  };
  let idioma = "es";

  function el(tag, clase, texto) { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }
  const enlace = () => URL_PAGINA + (idioma !== "es" ? "?lang=" + idioma : "");

  /* El mensaje, con lo que vale el día de hoy (hora de Costa Rica). Null si ya
     no se recibe ninguna inscripción. Los asteriscos son la negrita de WhatsApp. */
  function mensaje(hoy) {
    const R = window.MetropolitanoReglas, T = TX[idioma] || TX.es, M = T.m, dia = DIA[idioma] || DIA.es;
    const est = R.abierto(hoy || window.HoraCR.hoy());
    if (!est.blitz) return null;
    const premios = Object.values(R.PREMIOS).flat().reduce((s, p) => s + p[1], 0);
    const plazo = !est.clasicos ? M.soloBlitz(dia(R.CIERRE_BLITZ))
      : est.recargo ? M.recargo(dia(R.CIERRE_CLASICOS))
      : M.regular(dia(R.CIERRE_REGULAR), Math.round(R.RECARGO * 100), dia(R.CIERRE_CLASICOS));
    return ["♟️ *" + M.titulo + "*", "📅 " + M.cuando, "🏆 " + M.categorias("$" + premios.toLocaleString({ es: "es-CR", en: "en-US", fr: "fr-FR" }[idioma] || "es-CR")),
      "💵 " + M.precios("$" + R.TORNEOS.BLITZ.usd, M.titulados(R.TITULOS_GRATIS)), "⏰ " + plazo, "", "📝 " + M.enlace + " " + enlace()].join("\n");
  }

  function pintarVentana() {
    const T = TX[idioma] || TX.es;
    const cu = document.getElementById("compartir-cuerpo");
    if (!cu) return;
    cu.textContent = "";
    const texto = mensaje();
    cu.append(el("p", "", T.intro));
    if (texto) {
      const caja = el("div", "metro-caja mt-4");
      caja.append(el("h3", "", T.mensajeTitulo));
      const p = el("p", "whitespace-pre-line text-sm mt-2", texto); p.id = "compartir-mensaje";
      caja.append(p);
      const botones = el("div", "flex flex-wrap gap-2 mt-4");
      const wa = el("a", "metro-boton", T.whatsapp); wa.id = "compartir-whatsapp";
      wa.href = "https://wa.me/?text=" + encodeURIComponent(texto); wa.target = "_blank"; wa.rel = "noopener";
      wa.append(el("span", "sr-only", " " + ({ es: "(se abre en otra pestaña)", en: "(opens in a new tab)", fr: "(s’ouvre dans un nouvel onglet)" }[idioma])));
      const estado = el("p", "text-sm font-semibold mt-2"); estado.setAttribute("role", "status"); estado.id = "compartir-estado";
      const copiar = el("button", "metro-boton", T.copiar); copiar.type = "button"; copiar.id = "compartir-copiar";
      copiar.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(texto); estado.textContent = T.copiado; }
        catch (e) { estado.textContent = T.noCopiado; }
      });
      botones.append(wa, copiar);
      // El botón de compartir del celular (Android, iPhone): solo donde existe.
      if (navigator.share) {
        const sh = el("button", "metro-boton", T.compartir); sh.type = "button"; sh.id = "compartir-nativo";
        sh.addEventListener("click", () => { navigator.share({ text: texto }).catch(() => {}); });
        botones.append(sh);
      }
      caja.append(botones, estado);
      cu.append(caja);
    }
    const caja = el("div", "metro-caja mt-4");
    caja.append(el("h3", "", T.imagenesTitulo));
    const ul = el("ul", "grid sm:grid-cols-3 gap-4 mt-3");
    for (const [k, ruta] of Object.entries(ARCHIVOS)) {
      const [nombre, texto2] = T.archivos[k];
      const li = el("li", "flex flex-col gap-2");
      if (T.alt[k]) {
        const img = el("img", "w-full h-40 object-contain rounded-lg"); img.src = ruta; img.alt = T.alt[k]; img.loading = "lazy";
        li.append(img);
      }
      li.append(el("strong", "", nombre), el("span", "text-sm", texto2));
      const a = el("a", "metro-boton", T.bajar + " " + nombre.toLowerCase()); a.href = ruta; a.setAttribute("download", "");
      li.append(a);
      ul.append(li);
    }
    caja.append(ul);
    cu.append(caja);
  }

  function pintarPagina(nuevo, cajaFicha) {
    idioma = TX[nuevo] ? nuevo : "es";
    const T = TX[idioma];
    let d = document.getElementById("compartir");
    if (!d) {
      d = el("dialog", "metro-ventana"); d.id = "compartir"; d.setAttribute("aria-labelledby", "compartir-titulo"); d.setAttribute("data-no-traducir", "");
      const cab = el("div", "metro-ventana-cabeza"); const h2 = el("h2"); h2.id = "compartir-titulo";
      const b = el("button", "metro-boton"); b.type = "button"; b.dataset.cerrar = ""; b.id = "compartir-cerrar";
      cab.append(h2, b);
      const cu = el("div", "metro-ventana-cuerpo"); cu.id = "compartir-cuerpo";
      d.append(cab, cu);
      document.querySelector("main").append(d);
    }
    document.getElementById("compartir-titulo").textContent = "📣 " + T.titulo;
    document.getElementById("compartir-cerrar").textContent = T.cerrar;
    pintarVentana();
    if (cajaFicha) {
      cajaFicha.textContent = "";
      // Cuando ya no se recibe ninguna inscripción, no hay a qué invitar.
      cajaFicha.hidden = !mensaje();
      if (cajaFicha.hidden) return;
      const a = el("a", "metro-ficha"); a.href = "#compartir"; a.dataset.tono = "3";
      const e = el("span", "metro-ficha-emoji", "📣"); e.setAttribute("aria-hidden", "true");
      a.append(e, el("span", "metro-ficha-titulo", T.titulo), el("span", "metro-ficha-texto", T.ficha), el("span", "metro-ficha-accion", T.accion));
      cajaFicha.append(a);
    }
  }

  return { TX, mensaje, pintarPagina };
})();

/*! rev bfb5bbb0d2d82f9f */
