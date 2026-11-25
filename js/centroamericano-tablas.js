/* Lo que se arma con los datos de chess-results en centroamericano-2026.html,
 * además del buscador y el medallero (js/centroamericano-vivo.js):
 *
 * - La clasificación completa de cada categoría (#clasificacion), con el
 *   rendimiento de cada jugador.
 * - La tabla por país (#delegaciones): puntos, porcentaje y ronda a ronda.
 * - El pareo para proyectar (#proyector): letra grande, pasa solo por el pareo
 *   y la clasificación de cada categoría cada 15 segundos (o solo uno de los
 *   dos), con la hora, cómo va la ronda y un QR a la página; con el torneo
 *   terminado, empieza por los podios. Para una pantalla en la sala.
 * - Las sorpresas (el de menos Elo que puntúa contra el de más) y los invictos (#sorpresas).
 * - Cara a cara (#cara-a-cara): dos jugadores lado a lado y su partida.
 * - El certificado de cada jugador al terminar el torneo, en imagen y en PDF.
 * - La hoja de la delegación en PDF: sus jugadores en la ronda, con mesa,
 *   color y rival (js/reporte-pdf.js).
 * - La imagen para compartir a un jugador (con su puesto ronda a ronda), la
 *   del resumen de una delegación y «Así terminó el día» (los líderes, la
 *   sorpresa del día y la delegación elegida), con la marca de agua de Ajedrez
 *   Integral (js/tabla-imagen.js, la misma copia).
 *
 * Los datos, las rondas de cada jugador y los textos comunes salen de
 * window.CentroamericanoVivo: una sola copia. Todo lo de afuera (nombres) va
 * por textContent o al lienzo, nunca como HTML.
 *
 * Otra página de torneo (la de CENFOTEC) pone en window.TorneoPagina el
 * nombre, la dirección y la cara de su imagen para compartir; sin eso, es la
 * del Centroamericano. Con el torneo terminado (ver normalizar() en
 * js/centroamericano-vivo.js), el proyector pasa los podios y la
 * clasificación final, no un pareo.
 *
 * Ver «La clasificación, la tabla por país y el pareo para proyectar» en
 * docs/decisiones/juegos-y-torneos.md.
 */
(function () {
  "use strict";

  const V = window.CentroamericanoVivo;
  if (!V) return;
  const $ = (id) => document.getElementById(id);
  const el = V.el;
  const SEGUNDOS_PROYECTOR = 15;
  const MESAS_POR_PAGINA = 12;
  const CONFIG = window.TorneoPagina || {};
  const URL_PAGINA = CONFIG.url || "ajedrez-integral.com/centroamericano-2026.html";
  const NOMBRE_CORTO = CONFIG.nombreCorto || "Centroamericano 2026";
  // La cara de la imagen para compartir: la banda de arriba, su dibujo (redondo
  // como el pizote o ancho como un logo) y las franjas de abajo.
  const CARA = Object.assign({
    banda: "#40478f", tinta: "#1e2453", acento: "#40478f", suave: "#f4f4fb",
    dibujo: "img/centroamericano-2026/mascota.jpg", redondo: true, archivo: "centroamericano-2026",
    franjas: [["#1e4c8a", 1040], ["#ffffff", 1050], ["#ce1328", 1058], ["#ffffff", 1066], ["#1e4c8a", 1072]],
  }, CONFIG.imagen || {});

  const TEXTOS = {
    es: {
      cargando: "Buscando en chess-results…",
      error: "No pudimos leer chess-results ahora mismo. Vuelve a intentarlo en un rato.",
      antes: "Lista inicial: el torneo todavía no empieza.",
      despues: (r) => "Después de la ronda " + r + ".",
      final: (r) => "Clasificación final, después de la ronda " + r + ".",
      colPuesto: "Puesto", colJugador: "Jugador", colFed: "FED", colElo: "Elo", colPuntos: "Puntos", colRend: "Rend.",
      colPais: "País", colJugadores: "Jugadores", colDe: "De", colPorc: "%",
      colRonda: (r) => "R" + r,
      nadie: "Nadie con ese nombre en esta categoría.",
      sinResultados: "Los puntos aparecen cuando termine la ronda 1. Mientras, cuántos jugadores trae cada país:",
      notaPaises: "«De» son los puntos posibles: un punto por cada ronda con resultado (los byes cuentan). Ordenada por el porcentaje.",
      proyTitulo: (r, cat, pag, de) => "Ronda " + r + " · " + cat + (de > 1 ? " · " + pag + "/" + de : ""),
      proySinPareo: "El pareo de la ronda todavía no está publicado.",
      proyMesa: "Mesa", proyBlancas: "Blancas", proyNegras: "Negras", proyResultado: "Resultado",
      proyBye: "bye (descansa)",
      pausa: "Pausa", seguir: "Seguir",
      imgSub: "XXI Festival Centroamericano y del Caribe de la Juventud · Costa Rica",
      imgPuesto: (p, de) => "Puesto " + p + " de " + de,
      imgPuntos: (pts, r) => pts + (pts === "1" ? " punto" : " puntos") + " tras la ronda " + r,
      imgFinal: (pts, r) => pts + (pts === "1" ? " punto" : " puntos") + " en " + r + " rondas",
      imgInicial: (n) => "Número inicial " + n,
      imgAntes: "El torneo empieza el 2 de noviembre",
      imgRonda: (r, que, rival) => "Ronda " + r + ": " + que + (rival ? " " + rival : ""),
      compartirTexto: (n) => n + " en el Centroamericano 2026:",
      // «Así terminó mi torneo» (imagenFinal).
      finTitulo: "Así terminó mi torneo",
      finPuesto: (p, de) => "Puesto " + p + " de " + de,
      finPuntos: "Puntos", finDe: (r) => "de " + r,
      finRend: "Rendimiento", finElo: "Elo FIDE", finEloSin: "sin Elo FIDE",
      finGanadas: "Ganadas", finTablas: "Tablas · Perdidas",
      finColores: "Blancas · Negras",
      finRondas: "Ronda a ronda",
      finMejor: (r, rival, n) => "Mejor victoria: " + rival + ", ronda " + n + ".",
      finTexto: (n) => "Así terminó el Centroamericano 2026 para " + n + ":",
      imagenLista: "Listo: la imagen se bajó a tu aparato.",
      imagenError: "No se pudo armar la imagen. Intenta de nuevo.",
      sorpresa: (r, cat, yo, gano, rival, dif) => "Ronda " + r + " · " + cat + ": " + yo + (gano ? " le ganó a " : " hizo tablas con ") + rival + ", " + dif + " puntos de Elo más.",
      sorpresasRonda: (r) => "Las sorpresas de la ronda " + r,
      sorpresasTorneo: "Las sorpresas del torneo",
      ningunaSorpresa: "Ninguna todavía: hasta ahora ganó siempre el de más Elo.",
      sinSorpresas: "Las sorpresas aparecen cuando termine la ronda 1.",
      invictos: "Invictos de cada categoría",
      nadieInvicto: "Nadie va invicto.",
      puntosCortos: (p) => p + (p === "1" ? " punto" : " puntos"),
      modoTodo: "Pareo y clasificación", modoPareo: "Solo el pareo", modoClasif: "Solo la clasificación", modoVivo: "Solo las partidas en vivo", catTodas: "Todas las categorías",
      proyVivo: (pag, de) => "Partidas en vivo" + (de > 1 ? " · " + pag + "/" + de : ""),
      proyClasif: (r, cat, pag, de) => "Clasificación · " + cat + " · tras la ronda " + r + (de > 1 ? " · " + pag + "/" + de : ""),
      proyPodios: "Los podios",
      dipTodos: "Todos los certificados (PDF)",
      dipArmando: (n, de) => "Armando los certificados: " + n + " de " + de + "…",
      dipTodosListo: (n) => "Listo: " + (n === 1 ? "el certificado se bajó" : "los " + n + " certificados se bajaron") + " a tu aparato, una hoja por jugador.",
      dipTodosTitulo: (pais) => "Certificados · " + pais,
      dipNinguno: "Todavía no terminó ninguna categoría donde juega este país.",
      numTitulo: "El festival en números",
      numEstado: (final, r) => (final ? "Cuando terminó el festival." : "Hasta la ronda " + r + ": se pone al día con cada ronda."),
      numJugadores: "jugadores", numPaises: "países", numCategorias: "categorías", numPartidas: "partidas jugadas",
      numColores: (b, t, n) => "Ganaron las blancas el " + b + " · tablas el " + t + " · ganaron las negras el " + n + ".",
      numSorpresa: "La sorpresa más grande",
      numRemontada: "La mejor remontada",
      remontada: (quien, cat, peor, rPeor, final) => quien + ", " + cat + ": del " + peor + " tras la ronda " + rPeor + " al " + final + ".",
      numMedallas: "El país con más medallas",
      medallas: (pais, o, p, b, final) => pais + ": " + [o ? o + " de oro" : "", p ? p + " de plata" : "", b ? b + " de bronce" : ""].filter(Boolean).join(", ") + (final ? "." : " (si terminara hoy)."),
      numNinguna: "Todavía ninguna.",
      numAntes: "Todavía no se jugó ninguna ronda.",
      numBoton: "Compartir como imagen",
      numTexto: "El Centroamericano 2026 en números:",
      imgResumenSub: "Centroamericano 2026 · Costa Rica",
      imgMas: (n) => "y " + n + " más",
      imgPuestos: (lista) => "Puesto ronda a ronda: " + lista,
      diaBoton: "Imagen del día para compartir",
      diaTermino: "Así terminó el día", diaVa: "Así va el día",
      diaFecha: (fecha, rondas) => fecha.charAt(0).toUpperCase() + fecha.slice(1).replace(",", "") + " · " + (rondas.length === 1 ? "ronda " + rondas[0] : "rondas " + rondas.join(" y ")),
      diaLideres: "Los líderes de cada categoría",
      diaLider: (cat, nombre, pts, mas) => cat + ": " + nombre + " · " + pts + (mas ? " (empatado con " + mas + (mas === 1 ? " más)" : " más)") : ""),
      diaSorpresa: "La sorpresa del día",
      diaSinSorpresa: "Hoy ganó siempre el de más Elo.",
      diaDeleg: (pais, pts, de, g, e, p) => {
        const cuenta = [[g, g === 1 ? " ganada" : " ganadas"], [e, " en tablas"], [p, p === 1 ? " perdida" : " perdidas"]].filter(([n]) => n).map(([n, s]) => n + s).join(", ");
        return pais + " hoy: " + pts + " de " + de + " puntos" + (cuenta ? " (" + cuenta + ")" : "");
      },
      diaAntes: "La imagen del día sale cuando termine la ronda 1.",
      diaTexto: (titulo) => titulo + " en el Centroamericano 2026:",
      caraElige: "Escribe el apellido de cada uno y elígelo de la lista.",
      caraMismo: "Elige dos jugadores distintos.",
      caraVarios: (n) => "Hay " + n + " jugadores con ese nombre: elige uno de la lista.",
      caraNadie: "No encontramos a nadie con ese nombre.",
      caraDistintas: "Juegan en categorías distintas: no se pueden enfrentar en este torneo.",
      caraNoJugaron: "Todavía no se han enfrentado.",
      caraJugaron: (r, a, color, res, b) => "Se enfrentaron en la ronda " + r + ": " + a + " (con " + color + ") " + (res === 1 ? "le ganó a " + b : res === 0.5 ? "hizo tablas con " + b : "perdió con " + b) + ".",
      caraJuegan: (r, a, color, b) => "Se enfrentan en la ronda " + r + ": " + a + " juega con " + color + " contra " + b + ".",
      caraFilas: ["Categoría", "País", "Elo", "Puesto", "Puntos", "Rendimiento"],
      caraRonda: "Ronda",
      dipEvento: "XXI Festival Centroamericano y del Caribe de la Juventud",
      dipTitulo: "Certificado",
      dipOtorga: "Se otorga a",
      dipPodio: (p, cat) => "por obtener el " + (p === 1 ? "1.er" : p === 3 ? "3.er" : p + ".º") + " lugar (" + ["oro", "plata", "bronce"][p - 1] + ") en la categoría " + cat,
      dipParticipa: (cat) => "por su participación en la categoría " + cat,
      dipDetalle: (pts, rondas, p, de) => pts + (pts === "1" ? " punto" : " puntos") + (rondas ? " en " + rondas + " rondas" : "") + " · puesto " + p + " de " + de,
      dipLugar: "Gimnasio Nacional, La Sabana · San José, Costa Rica · del 1 al 8 de noviembre de 2026",
      dipPie: "Según la clasificación final publicada en chess-results",
      dipListo: "Listo: el certificado se bajó a tu aparato.",
      dipCompartir: (n) => "El certificado de " + n + " en el " + NOMBRE_CORTO + ":",
      pdfTitulo: (pais, r) => pais + (r ? " · Ronda " + r : " · Lista inicial"),
      pdfSub: "XXI Festival Centroamericano y del Caribe de la Juventud · Costa Rica 2026 · Hoja de la delegación",
      pdfResumen: (n, r) => (n === 1 ? "1 jugador" : n + " jugadores") + (r ? " · pareo de la ronda " + r : " · el pareo de la ronda 1 todavía no está publicado"),
      pdfColPts: "Pts.", pdfColMesa: "Mesa", pdfColColor: "Color", pdfColRival: "Rival", pdfColRes: "Res.",
      pdfNoAparece: "no aparece en el pareo",
      pdfNota: (leido) => (leido ? leido + " " : "") + "Lo oficial es lo que publica el árbitro en chess-results.",
      pdfPie: "Ajedrez Integral · ajedrez-integral.com/centroamericano-2026.html",
      pdfPagina: (n, total) => "Página " + n + " de " + total,
      pdfLista: "Listo: la hoja se bajó a tu aparato.",
      pdfError: "No se pudo armar la hoja. Intenta de nuevo.",
      infTitulo: (pais) => pais + " · Informe de la delegación",
      infSub: "XXI Festival Centroamericano y del Caribe de la Juventud · Costa Rica 2026 · Informe para la federación",
      infEstado: (final, r) => (final ? "Resultados finales del torneo." : "Provisional: así va después de la ronda " + r + "."),
      infResumen: (n, pts, de) => (n === 1 ? "1 jugador" : n + " jugadores") + " · " + pts + " de " + de + " puntos en sus partidas.",
      infMedallas: (o, p, b, final) => (o + p + b ? "Medallas" + (final ? "" : " (si terminara hoy)") + ": " + [o ? o + " de oro" : "", p ? p + " de plata" : "", b ? b + " de bronce" : ""].filter(Boolean).join(", ") + "." : "Sin medallas" + (final ? "." : " por ahora.")),
      infElo: (suma, n) => "Elo FIDE de la delegación: " + suma + " entre " + (n === 1 ? "1 jugador" : n + " jugadores") + " con Elo (una cuenta de este torneo; lo oficial lo publica FIDE).",
      infColCat: "Categoría", infColPuesto: "Puesto", infColRp: "Rend.", infColElo: "Elo", infColBlancas: "Blancas", infColNegras: "Negras",
      infMedalla: ["oro", "plata", "bronce"],
      infBoton: "Informe de la delegación (PDF)",
      infLista: "Listo: el informe se bajó a tu aparato.",
      resElige: "Elige la categoría: su torneo de chess-results se abre aquí mismo, sin salir de la página.",
      resEdad: (n) => "Sub-" + n,
      resAbsoluto: "Absoluto",
      resFemenino: "Femenino",
      resOtros: "Otros torneos",
      resGeneral: "Lista general",
      resUno: "Por ahora es un solo torneo con todas las categorías.",
      resVer: "Ver los resultados",
      resVentana: (c) => "Resultados · " + c,
      // La ventana de cada categoría (#categoria): su pareo y su clasificación.
      catElige: "Elige la categoría: su pareo y su clasificación se abren aquí mismo.",
      catPareo: "Pareo", catClasif: "Clasificación", catGrupo: "Qué mostrar",
      catVivo: "📺 Ver sus partidas en vivo",
      catRonda: (r, h, t) => "Ronda " + r + " · " + h + " de " + t + (t === 1 ? " partida terminada" : " partidas terminadas") + ".",
      catSinPareo: (r) => "El pareo de la ronda " + (r || 1) + " todavía no está publicado.",
      catTermino: "El torneo terminó: esta es la clasificación final.",
      catBuscar: "Buscar en la categoría",
      catColMesa: "Mesa", catColBlancas: "Blancas", catColRes: "Resultado", catColNegras: "Negras",
      catToca: "Toca un jugador para ver sus rondas.",
      catVer: (n) => "Ver las rondas de " + n,
      catSinRes: "sin resultado todavía",
      hjTitulo: (dias) => (dias === 0 ? "¡Hoy juega!" : dias === 1 ? "¡Mañana juega!" : "¡A jugar!"),
      hjRonda: (r, m) => "Ronda " + r + " · Mesa " + m,
      hjColor: (blancas) => (blancas ? "Con blancas contra" : "Con negras contra"),
      hjHoy: (h) => "Hoy, " + h, hjManana: (h) => "Mañana, " + h, hjDia: (d, h) => d.charAt(0).toUpperCase() + d.slice(1) + ", " + h,
      hjRondaSola: (r) => "Ronda " + r,
      hjLugar: "Gimnasio Nacional, La Sabana",
      hjSeguir: (n) => "Sigue a " + n + " en vivo",
      hjSeguirTexto: "Escanea el código: su mesa, su rival, sus resultados y su partida, ronda a ronda.",
      hjMensaje: (n, r, m, cuando, dias) => "📣 ¡" + (dias === 0 ? "Hoy juega " : dias === 1 ? "Mañana juega " : "Juega ") + n + "! Ronda " + r + ", mesa " + m + (cuando ? ", " + cuando.charAt(0).toLowerCase() + cuando.slice(1) : "") + ", en el Centroamericano 2026.",
      hjMensajeEnlace: "Sigue su partida en vivo:",
      locale: "es-CR",
    },
    en: {
      cargando: "Searching chess-results…",
      error: "We couldn't read chess-results right now. Please try again in a while.",
      antes: "Starting list: the tournament hasn't started yet.",
      despues: (r) => "After round " + r + ".",
      final: (r) => "Final standings, after round " + r + ".",
      colPuesto: "Place", colJugador: "Player", colFed: "FED", colElo: "Rating", colPuntos: "Points", colRend: "Perf.",
      colPais: "Country", colJugadores: "Players", colDe: "Of", colPorc: "%",
      colRonda: (r) => "R" + r,
      nadie: "Nobody with that name in this section.",
      sinResultados: "Points show up once round 1 is over. Meanwhile, how many players each country brings:",
      notaPaises: "“Of” is the possible points: one per round with a result (byes count). Sorted by percentage.",
      proyTitulo: (r, cat, pag, de) => "Round " + r + " · " + cat + (de > 1 ? " · " + pag + "/" + de : ""),
      proySinPareo: "The pairings of the round are not published yet.",
      proyMesa: "Board", proyBlancas: "White", proyNegras: "Black", proyResultado: "Result",
      proyBye: "bye (rests)",
      pausa: "Pause", seguir: "Resume",
      imgSub: "21st Central American and Caribbean Youth Festival · Costa Rica",
      imgPuesto: (p, de) => "Place " + p + " of " + de,
      imgPuntos: (pts, r) => pts + (pts === "1" ? " point" : " points") + " after round " + r,
      imgFinal: (pts, r) => pts + (pts === "1" ? " point" : " points") + " in " + r + " rounds",
      imgInicial: (n) => "Starting number " + n,
      imgAntes: "The tournament starts on November 2",
      imgRonda: (r, que, rival) => "Round " + r + ": " + que + (rival ? " " + rival : ""),
      compartirTexto: (n) => n + " at the Centroamericano 2026:",
      finTitulo: "How my tournament ended",
      finPuesto: (p, de) => "Place " + p + " of " + de,
      finPuntos: "Points", finDe: (r) => "of " + r,
      finRend: "Performance", finGanadas: "Wins", finTablas: "Draws · Losses", finElo: "FIDE rating", finEloSin: "no FIDE rating",
      finColores: "White · Black",
      finRondas: "Round by round",
      finMejor: (r, rival, n) => "Best win: " + rival + ", round " + n + ".",
      finTexto: (n) => "How the Centroamericano 2026 ended for " + n + ":",
      imagenLista: "Done: the image was saved to your device.",
      imagenError: "We couldn't make the image. Please try again.",
      sorpresa: (r, cat, yo, gano, rival, dif) => "Round " + r + " · " + cat + ": " + yo + (gano ? " beat " : " drew with ") + rival + ", rated " + dif + " points higher.",
      sorpresasRonda: (r) => "The upsets of round " + r,
      sorpresasTorneo: "The upsets of the tournament",
      ningunaSorpresa: "None yet: so far the higher-rated player always won.",
      sinSorpresas: "Upsets show up once round 1 is over.",
      invictos: "Unbeaten players in each section",
      nadieInvicto: "Nobody is unbeaten.",
      puntosCortos: (p) => p + (p === "1" ? " point" : " points"),
      modoTodo: "Pairings and standings", modoPareo: "Pairings only", modoClasif: "Standings only", modoVivo: "Live games only", catTodas: "All sections",
      proyVivo: (pag, de) => "Live games" + (de > 1 ? " · " + pag + "/" + de : ""),
      proyClasif: (r, cat, pag, de) => "Standings · " + cat + " · after round " + r + (de > 1 ? " · " + pag + "/" + de : ""),
      proyPodios: "The podiums",
      dipTodos: "All the certificates (PDF)",
      dipArmando: (n, de) => "Making the certificates: " + n + " of " + de + "…",
      dipTodosListo: (n) => "Done: " + (n === 1 ? "the certificate was" : "the " + n + " certificates were") + " saved to your device, one page per player.",
      dipTodosTitulo: (pais) => "Certificates · " + pais,
      dipNinguno: "None of this country's sections has finished yet.",
      numTitulo: "The festival in numbers",
      numEstado: (final, r) => (final ? "When the festival ended." : "Up to round " + r + ": it updates with every round."),
      numJugadores: "players", numPaises: "countries", numCategorias: "sections", numPartidas: "games played",
      numColores: (b, t, n) => "White won " + b + " · draws " + t + " · black won " + n + ".",
      numSorpresa: "The biggest upset",
      numRemontada: "The best comeback",
      remontada: (quien, cat, peor, rPeor, final) => quien + ", " + cat + ": from " + peor + " after round " + rPeor + " to " + final + ".",
      numMedallas: "The country with the most medals",
      medallas: (pais, o, p, b, final) => pais + ": " + [o ? o + " gold" : "", p ? p + " silver" : "", b ? b + " bronze" : ""].filter(Boolean).join(", ") + (final ? "." : " (if it ended today)."),
      numNinguna: "None yet.",
      numAntes: "No round has been played yet.",
      numBoton: "Share as an image",
      numTexto: "The Centroamericano 2026 in numbers:",
      imgResumenSub: "Centroamericano 2026 · Costa Rica",
      imgMas: (n) => "and " + n + " more",
      imgPuestos: (lista) => "Place round by round: " + lista,
      diaBoton: "Today's image to share",
      diaTermino: "How the day ended", diaVa: "How the day is going",
      diaFecha: (fecha, rondas) => fecha + " · " + (rondas.length === 1 ? "round " + rondas[0] : "rounds " + rondas.join(" and ")),
      diaLideres: "The leaders of each section",
      diaLider: (cat, nombre, pts, mas) => cat + ": " + nombre + " · " + pts + (mas ? " (tied with " + mas + " more)" : ""),
      diaSorpresa: "The upset of the day",
      diaSinSorpresa: "Today the higher-rated player always won.",
      diaDeleg: (pais, pts, de, g, e, p) => {
        const cuenta = [[g, g === 1 ? " win" : " wins"], [e, e === 1 ? " draw" : " draws"], [p, p === 1 ? " loss" : " losses"]].filter(([n]) => n).map(([n, s]) => n + s).join(", ");
        return pais + " today: " + pts + " of " + de + " points" + (cuenta ? " (" + cuenta + ")" : "");
      },
      diaAntes: "Today's image is ready once round 1 is over.",
      diaTexto: (titulo) => titulo + " at the Centroamericano 2026:",
      caraElige: "Type each one's last name and choose them from the list.",
      caraMismo: "Choose two different players.",
      caraVarios: (n) => n + " players match that name: choose one from the list.",
      caraNadie: "We couldn't find anyone with that name.",
      caraDistintas: "They play in different sections: they can't meet in this tournament.",
      caraNoJugaron: "They haven't met yet.",
      caraJugaron: (r, a, color, res, b) => "They met in round " + r + ": " + a + " (" + color + ") " + (res === 1 ? "beat " + b : res === 0.5 ? "drew with " + b : "lost to " + b) + ".",
      caraJuegan: (r, a, color, b) => "They meet in round " + r + ": " + a + " plays " + color + " against " + b + ".",
      caraFilas: ["Section", "Country", "Rating", "Place", "Points", "Performance"],
      caraRonda: "Round",
      dipEvento: "21st Central American and Caribbean Youth Festival",
      dipTitulo: "Certificate",
      dipOtorga: "Awarded to",
      dipPodio: (p, cat) => "for " + ["1st", "2nd", "3rd"][p - 1] + " place (" + ["gold", "silver", "bronze"][p - 1] + ") in the " + cat + " section",
      dipParticipa: (cat) => "for taking part in the " + cat + " section",
      dipDetalle: (pts, rondas, p, de) => pts + (pts === "1" ? " point" : " points") + (rondas ? " in " + rondas + " rounds" : "") + " · place " + p + " of " + de,
      dipLugar: "National Gymnasium, La Sabana · San José, Costa Rica · November 1–8, 2026",
      dipPie: "According to the final standings published on chess-results",
      dipListo: "Done: the certificate was saved to your device.",
      dipCompartir: (n) => n + "'s certificate at the " + NOMBRE_CORTO + ":",
      pdfTitulo: (pais, r) => pais + (r ? " · Round " + r : " · Starting list"),
      pdfSub: "21st Central American and Caribbean Youth Festival · Costa Rica 2026 · Delegation sheet",
      pdfResumen: (n, r) => (n === 1 ? "1 player" : n + " players") + (r ? " · pairings of round " + r : " · the pairings of round 1 are not published yet"),
      pdfColPts: "Pts.", pdfColMesa: "Board", pdfColColor: "Color", pdfColRival: "Opponent", pdfColRes: "Res.",
      pdfNoAparece: "not in the pairings",
      pdfNota: (leido) => (leido ? leido + " " : "") + "The official pairings and results are the ones the arbiter publishes on chess-results.",
      pdfPie: "Ajedrez Integral · ajedrez-integral.com/centroamericano-2026.html",
      pdfPagina: (n, total) => "Page " + n + " of " + total,
      pdfLista: "Done: the sheet was saved to your device.",
      pdfError: "We couldn't make the sheet. Please try again.",
      infTitulo: (pais) => pais + " · Delegation report",
      infSub: "21st Central American and Caribbean Youth Festival · Costa Rica 2026 · Report for the federation",
      infEstado: (final, r) => (final ? "Final results of the tournament." : "Provisional: where it stands after round " + r + "."),
      infResumen: (n, pts, de) => (n === 1 ? "1 player" : n + " players") + " · " + pts + " of " + de + " points in their games.",
      infMedallas: (o, p, b, final) => (o + p + b ? "Medals" + (final ? "" : " (if it ended today)") + ": " + [o ? o + " gold" : "", p ? p + " silver" : "", b ? b + " bronze" : ""].filter(Boolean).join(", ") + "." : "No medals" + (final ? "." : " so far.")),
      infElo: (suma, n) => "Delegation FIDE rating: " + suma + " across " + (n === 1 ? "1 rated player" : n + " rated players") + " (this tournament's count; FIDE publishes the official one).",
      infColCat: "Section", infColPuesto: "Place", infColRp: "Perf.", infColElo: "Rating", infColBlancas: "White", infColNegras: "Black",
      infMedalla: ["gold", "silver", "bronze"],
      infBoton: "Delegation report (PDF)",
      infLista: "Done: the report was saved to your device.",
      resElige: "Choose the category: its chess-results tournament opens right here, without leaving the page.",
      resEdad: (n) => "U" + n,
      resAbsoluto: "Open",
      resFemenino: "Girls",
      resOtros: "Other tournaments",
      resGeneral: "Overall list",
      resUno: "For now it is a single tournament with every category.",
      resVer: "See the results",
      resVentana: (c) => "Results · " + c,
      catElige: "Choose the category: its pairings and standings open right here.",
      catPareo: "Pairings", catClasif: "Standings", catGrupo: "What to show",
      catVivo: "📺 Watch its live games",
      catRonda: (r, h, t) => "Round " + r + " · " + h + " of " + t + (t === 1 ? " game finished" : " games finished") + ".",
      catSinPareo: (r) => "The pairings of round " + (r || 1) + " are not published yet.",
      catTermino: "The tournament is over: these are the final standings.",
      catBuscar: "Search in the category",
      catColMesa: "Board", catColBlancas: "White", catColRes: "Result", catColNegras: "Black",
      catToca: "Tap a player to see their rounds.",
      catVer: (n) => "See the rounds of " + n,
      catSinRes: "no result yet",
      hjTitulo: (dias) => (dias === 0 ? "Playing today!" : dias === 1 ? "Playing tomorrow!" : "Game on!"),
      hjRonda: (r, m) => "Round " + r + " · Board " + m,
      hjColor: (blancas) => (blancas ? "With white against" : "With black against"),
      hjHoy: (h) => "Today, " + h, hjManana: (h) => "Tomorrow, " + h, hjDia: (d, h) => d + ", " + h,
      hjRondaSola: (r) => "Round " + r,
      hjLugar: "Gimnasio Nacional, La Sabana",
      hjSeguir: (n) => "Follow " + n + " live",
      hjSeguirTexto: "Scan the code: their board, opponent, results and game, round by round.",
      hjMensaje: (n, r, m, cuando, dias) => "📣 " + n + (dias === 0 ? " plays today!" : dias === 1 ? " plays tomorrow!" : " plays!") + " Round " + r + ", board " + m + (cuando ? ", " + cuando.charAt(0).toLowerCase() + cuando.slice(1) : "") + ", at the Centroamericano 2026.",
      hjMensajeEnlace: "Follow the game live:",
      locale: "en-US",
    },
    // El francés está en js/centroamericano-fr.js (sin él, esta página va en español).
    fr: window.CentroamericanoFR ? window.CentroamericanoFR.tablas({ NOMBRE_CORTO }) : null,
  };
  // Con los datos de Pareo Integral, «Pareo Integral» donde dice «chess-results».
  if (CONFIG.fuenteNombre && V.cambiarFuente) ["es", "en"].forEach((k) => V.cambiarFuente(TEXTOS[k], CONFIG.fuenteNombre));
  // Los textos propios de otra página (`textos`, en español): sin esto, el
  // certificado o «Así terminó mi torneo» decían el Centroamericano.
  if (CONFIG.textos) Object.keys(CONFIG.textos).forEach((k) => { if (k in TEXTOS.es) TEXTOS.es[k] = CONFIG.textos[k]; });
  const T = () => TEXTOS[V.idioma()] || TEXTOS.es;
  const decir = (nodo, s) => { nodo.textContent = String(s).replace(/\.\./g, "."); };
  const nombreCompleto = (j) => (j.titulo ? j.titulo + " " : "") + j.nombre;

  const anunciar = V.anunciar;

  // `iFila` es la columna que nombra la fila (el jugador, el país): va en <th scope="row">.
  function tabla(cabeceras, filas, numericas, iFila) {
    const envoltura = el("div", "cac-tabla-envoltura");
    const t = el("table", "cac-tabla");
    const thead = el("thead"), tr = el("tr");
    cabeceras.forEach((c, i) => { const th = el("th", numericas.includes(i) ? "num" : "", c); th.scope = "col"; tr.appendChild(th); });
    thead.appendChild(tr);
    const tbody = el("tbody");
    filas.forEach((f) => {
      const fila = el("tr");
      f.forEach((c, i) => {
        // Una celda puede ser texto o un nodo (el botón de un jugador).
        const celda = el(i === iFila ? "th" : "td", numericas.includes(i) ? "num" : "", typeof c === "string" ? c : null);
        if (c && typeof c !== "string") celda.appendChild(c);
        if (i === iFila) celda.scope = "row";
        fila.appendChild(celda);
      });
      tbody.appendChild(fila);
    });
    t.append(thead, tbody);
    envoltura.appendChild(t);
    return envoltura;
  }

  const rondaActual = () => Math.max(0, ...((V.datos() || { torneos: [] }).torneos.map((t) => t.ronda || 0)));
  const terminado = () => { const d = V.datos(); return !!(d && d.torneos.length && d.torneos.every((t) => t.terminado)); };
  const comoVa = (r) => (terminado() ? T().final(r) : T().despues(r));

  /* ---------------- la clasificación completa ---------------- */
  let categoriaElegida = "";
  function pintarClasificacion() {
    const caja = $("clasificacion-contenido"), sel = $("clasificacion-categoria"), q = $("clasificacion-buscar");
    if (!caja) return;
    const tx = T();
    if (!V.datos()) { caja.replaceChildren(el("p", "", tx.cargando)); return; }
    const todos = V.jugadores();
    const grupos = [...new Set(todos.map((x) => x.j.grupo || "—"))].sort((a, b) => V.ordenGrupo(a) - V.ordenGrupo(b) || a.localeCompare(b));
    const firma = V.idioma() + ":" + grupos.join(",");
    if (sel.dataset.firma !== firma) {
      sel.dataset.firma = firma;
      sel.replaceChildren(...grupos.map((g) => { const o = el("option", "", V.categoria(g)); o.value = g; return o; }));
      // Con una sola categoría (un torneo sin grupos) no hay nada que elegir.
      const etiqueta = sel.closest("label");
      if (etiqueta) etiqueta.hidden = grupos.length < 2;
    }
    if (!grupos.includes(categoriaElegida)) categoriaElegida = grupos[0] || "";
    sel.value = categoriaElegida;
    clasificacionEn(caja, categoriaElegida, q.value);
  }

  // La clasificación de una categoría dentro de una caja: la de la ventana
  // «Clasificación completa» y la de la ventana de cada categoría. Con
  // `alTocar`, el nombre de cada jugador es un botón (sus rondas).
  function clasificacionEn(caja, grupo, texto, alTocar) {
    const tx = T();
    const lista = V.jugadores().filter((x) => (x.j.grupo || "—") === grupo).sort((a, b) => a.j.puesto - b.j.puesto);
    const ronda = rondaActual();
    const palabras = V.plano(texto).split(" ").filter(Boolean);
    const filas = [];
    lista.forEach((x, i) => {
      if (palabras.length && !palabras.every((p) => V.plano(x.j.nombre).includes(p))) return;
      const rend = ronda ? V.rendimiento(x) : null;
      filas.push([String(ronda ? i + 1 : "—"), alTocar ? botonJugador(x, alTocar) : nombreCompleto(x.j), x.j.fed || "", x.j.elo ? String(x.j.elo) : "—", ronda ? x.j.puntos || "0" : "—", rend ? String(rend.rp) : "—"]);
    });
    const estado = el("p", "font-semibold");
    decir(estado, (ronda ? comoVa(ronda) : tx.antes) + V.cuandoSeLeyo());
    caja.replaceChildren(estado);
    if (!filas.length) { caja.appendChild(el("p", "mt-3", tx.nadie)); return; }
    // Una columna que saldría vacía en todos no va: sin federación en nadie
    // (un torneo de un solo país, como los de Pareo Integral en Costa Rica),
    // sin «FED»; sin Elo en nadie, sin «Elo» ni «Rend.» (el rendimiento sale
    // del Elo de los rivales).
    const cabeceras = [tx.colPuesto, tx.colJugador, tx.colFed, tx.colElo, tx.colPuntos, tx.colRend];
    const vacia = (i) => filas.every((f) => f[i] === "" || f[i] === "—");
    const quitar = [2, 3, 5].filter((i) => (i === 2 ? !lista.some((x) => x.j.fed) : vacia(i)));
    const quedan = cabeceras.map((c, i) => i).filter((i) => !quitar.includes(i));
    const numericas = quedan.map((i, k) => ([0, 3, 4, 5].includes(i) ? k : -1)).filter((k) => k >= 0);
    caja.appendChild(tabla(quedan.map((i) => cabeceras[i]), filas.map((f) => quedan.map((i) => f[i])), numericas, 1));
  }

  function botonJugador(x, alTocar) {
    const b = el("button", "cac-cat-jugador", nombreCompleto(x.j));
    b.type = "button";
    b.setAttribute("aria-label", T().catVer(nombreCompleto(x.j)));
    b.addEventListener("click", () => alTocar(x));
    return b;
  }

  /* ---------------- la ventana de cada categoría ---------------- */
  // «Resultados en vivo» abre aquí cada categoría, con el diseño de la página
  // y sin chess-results a la vista: su pareo (la ronda de ahora, mesa por mesa)
  // y su clasificación, con un buscador; tocar un jugador lleva a sus rondas
  // («Busca a tu jugador», por su enlace directo), y si Lichess transmite la
  // categoría, un botón abre sus partidas en vivo. Ver «Resultados en vivo,
  // sin salir de la página» en docs/decisiones/juegos-y-torneos.md.
  const cat = { grupo: "", vista: "pareo", texto: "" };

  function abrirCategoria(grupo, desde) {
    const d = $("categoria");
    if (!d) return;
    cat.grupo = grupo; cat.texto = ""; cat.vista = "pareo";
    // Se abre encima de «Resultados en vivo»: al cerrarla se vuelve a la
    // elección, con el foco en el botón de la categoría.
    if (!d.open) { if (window.VentanaEnlace) window.VentanaEnlace.abrirDialogo(d, desde); else d.showModal(); }
    pintarCategoria(true);
  }

  // Sus rondas: se cierra la ventana y se abre su tarjeta en «Busca a tu
  // jugador», con «Sus rondas» desplegado (el mismo enlace directo de siempre).
  const cerrarCategoria = () => ["categoria", "resultados"].forEach((id) => { const d = $(id); if (d && d.open) d.close(); });
  function verRondas(x) {
    cerrarCategoria();
    location.hash = "jugador=" + x.torneo.tnr + "-" + x.j.no + "-" + V.slugDe(x.j.nombre);
  }

  function pintarCategoria(nueva) {
    const d = $("categoria"), caja = $("categoria-contenido");
    if (!d || !caja || !d.open) return;
    const tx = T();
    if (!cat.grupo) {
      const g = porCategoria()[0];
      cat.grupo = g ? g.categoria : "";
    }
    $("categoria-titulo").textContent = V.conModalidad(V.categoria(cat.grupo) || tx.resVer);
    if (!V.datos()) { caja.replaceChildren(el("p", "", tx.cargando)); return; }
    const lista = V.jugadores().filter((x) => (x.j.grupo || "—") === cat.grupo);
    const pareo = pareoDe(lista);
    const termino = lista.length && lista.every((x) => x.torneo.terminado);

    // Lo de arriba se arma una vez; al ponerse al día solo cambia la tabla.
    let arriba = caja.querySelector("[data-cat-arriba]");
    if (!arriba || nueva) {
      // Sin pareo (antes de la ronda 1, o terminado), empieza en la clasificación.
      cat.vista = termino || !pareo.filas.length ? "clasificacion" : "pareo";
      arriba = el("div", "cac-cat-arriba");
      arriba.dataset.catArriba = "";
      const estado = el("p", "font-bold");
      estado.dataset.catEstado = "";
      estado.setAttribute("role", "status");
      const grupo = el("div", "cac-modalidad mt-3");
      grupo.setAttribute("role", "group");
      grupo.setAttribute("aria-label", tx.catGrupo);
      [["pareo", tx.catPareo], ["clasificacion", tx.catClasif]].forEach(([v, texto]) => {
        const b = el("button", "cac-modalidad-boton", texto);
        b.type = "button";
        b.dataset.catVista = v;
        b.addEventListener("click", () => { cat.vista = v; pintarCategoria(false); b.focus(); });
        grupo.appendChild(b);
      });
      const vivo = el("button", "cac-jugador-boton cac-jugador-vivo mt-3");
      vivo.type = "button";
      vivo.dataset.catVivo = "";
      vivo.hidden = true;
      vivo.textContent = tx.catVivo;
      vivo.addEventListener("click", () => {
        cerrarCategoria();
        if (window.CentroamericanoPartidas) window.CentroamericanoPartidas.abrirLista({ categoria: cat.grupo });
      });
      const l = el("label", "block text-sm font-bold mt-3", tx.catBuscar);
      const q = el("input", "cac-buscador-campo !mt-1");
      q.type = "search"; q.autocomplete = "off"; q.spellcheck = false;
      q.dataset.catBuscar = "";
      q.addEventListener("input", () => { cat.texto = q.value; pintarCategoria(false); });
      l.appendChild(q);
      const cuerpo = el("div", "mt-4");
      cuerpo.dataset.catCuerpo = "";
      arriba.append(estado, grupo, vivo, l);
      caja.replaceChildren(arriba, cuerpo, el("p", "text-sm mt-3 text-brand-600 dark:text-brand-300", tx.catToca));
      // Si Lichess transmite esta categoría, el botón de sus partidas.
      if (window.CentroamericanoPartidas) {
        window.CentroamericanoPartidas.transmiteCategoria(cat.grupo).then((si) => { vivo.hidden = !si; }, () => {});
      }
    }
    caja.querySelectorAll("[data-cat-vista]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.catVista === cat.vista)));
    const estado = caja.querySelector("[data-cat-estado]");
    decir(estado, termino ? tx.catTermino : pareo.ronda ? tx.catRonda(pareo.ronda, pareo.hechas, pareo.total) : tx.catSinPareo(rondaActual() + 1));
    const cuerpo = caja.querySelector("[data-cat-cuerpo]");
    if (cat.vista === "clasificacion") { clasificacionEn(cuerpo, cat.grupo, cat.texto, verRondas); return; }
    if (!pareo.filas.length) { cuerpo.replaceChildren(el("p", "font-semibold", termino ? tx.catTermino : tx.catSinPareo(rondaActual() + 1))); return; }
    const palabras = V.plano(cat.texto).split(" ").filter(Boolean);
    const coincide = (j) => !!j && palabras.every((p) => V.plano(j.nombre).includes(p));
    // Una tarjeta por mesa (no una tabla: en el celular las negras quedaban
    // fuera de la pantalla): las blancas, el resultado y las negras.
    const lado = (x, j, color) => {
      const c = el("div", "cac-cat-lado");
      c.appendChild(el("span", "sr-only", (color === "w" ? tx.catColBlancas : tx.catColNegras) + ": "));
      const fila = el("span", "cac-cat-nombre");
      fila.appendChild(el("span", "cac-partida-color", color === "w" ? "♔" : "♚")).setAttribute("aria-hidden", "true");
      fila.appendChild(x ? botonJugador(x, verRondas) : el("span", "font-bold", nombreCompleto(j)));
      c.appendChild(fila);
      c.appendChild(el("span", "cac-cat-sub", [j.fed, j.elo ? String(j.elo) : "", tx.puntosCortos(j.puntos || "0")].filter(Boolean).join(" · ")));
      return c;
    };
    const mesas = pareo.filas.filter((f) => !palabras.length || coincide(f.b) || coincide(f.n));
    if (!mesas.length) { cuerpo.replaceChildren(el("p", "", tx.nadie)); return; }
    const ol = el("ol", "cac-cat-pareo");
    mesas.forEach((f) => {
      const li = el("li", "cac-cat-mesa");
      li.appendChild(el("p", "cac-cat-num", tx.catColMesa + " " + f.m.mesa));
      const par = el("div", "cac-cat-par");
      const res = f.m.negras ? (f.m.resultado || "—") : "bye";
      const celdaRes = el("span", "cac-cat-res", res);
      if (res === "—") { celdaRes.setAttribute("aria-hidden", "true"); par.appendChild(el("span", "sr-only", tx.catSinRes)); }
      par.append(lado(f.xb, f.b, "w"), celdaRes);
      if (f.m.negras) par.appendChild(lado(f.xn, f.n, "b"));
      li.appendChild(par);
      ol.appendChild(li);
    });
    cuerpo.replaceChildren(ol);
  }

  // Las mesas de la ronda emparejada en que juega la categoría, con cada
  // jugador y cuántas terminaron. Un torneo ya terminado no cuenta.
  function pareoDe(lista) {
    const porClave = new Map(lista.map((x) => [x.torneo.tnr + "-" + x.j.no, x]));
    const out = { ronda: 0, filas: [], total: 0, hechas: 0 };
    [...new Set(lista.map((x) => x.torneo))].forEach((tor) => {
      if (tor.terminado || !tor.pareo || !Array.isArray(tor.pareo.mesas)) return;
      const porNo = new Map((tor.jugadores || []).map((j) => [j.no, j]));
      tor.pareo.mesas.forEach((m) => {
        const xb = porClave.get(tor.tnr + "-" + m.blancas.no), xn = m.negras ? porClave.get(tor.tnr + "-" + m.negras.no) : null;
        if (!xb && !xn) return;
        out.ronda = Math.max(out.ronda, tor.pareo.ronda);
        out.filas.push({ m, xb, xn, b: porNo.get(m.blancas.no) || m.blancas, n: m.negras ? porNo.get(m.negras.no) || m.negras : null });
        if (m.negras) { out.total++; if (/\d|½|\+/.test(m.resultado || "")) out.hechas++; }
      });
    });
    out.filas.sort((a, b) => a.m.mesa - b.m.mesa);
    return out;
  }

  /* ---------------- la tabla por país ---------------- */
  function pintarDelegaciones() {
    const caja = $("delegaciones-contenido");
    if (!caja) return;
    const tx = T();
    if (!V.datos()) { caja.replaceChildren(el("p", "", tx.cargando)); return; }
    const porFed = {};
    let rondas = 0;
    V.jugadores().forEach((x) => {
      const f = x.j.fed || "—";
      const d = porFed[f] || (porFed[f] = { f, jugadores: 0, puntos: 0, de: 0, porRonda: [] });
      d.jugadores++;
      V.rondasDe(x).forEach((o) => {
        if (o.puntos === null) return;
        d.puntos += o.puntos; d.de += 1;
        d.porRonda[o.ronda - 1] = (d.porRonda[o.ronda - 1] || 0) + o.puntos;
        rondas = Math.max(rondas, o.ronda);
      });
    });
    const lista = Object.values(porFed);
    caja.replaceChildren();
    if (!rondas) {
      caja.appendChild(el("p", "font-semibold", tx.sinResultados));
      lista.sort((a, b) => b.jugadores - a.jugadores || V.pais(a.f).localeCompare(V.pais(b.f), tx.locale));
      caja.appendChild(tabla([tx.colPais, tx.colJugadores], lista.map((d) => [V.pais(d.f), String(d.jugadores)]), [1], 0));
      return;
    }
    const estado = el("p", "font-semibold");
    decir(estado, comoVa(rondaActual() || rondas) + V.cuandoSeLeyo());
    caja.appendChild(estado);
    lista.sort((a, b) => (b.de ? b.puntos / b.de : 0) - (a.de ? a.puntos / a.de : 0) || b.puntos - a.puntos || a.f.localeCompare(b.f));
    const cab = ["#", tx.colPais, tx.colJugadores, tx.colPuntos, tx.colDe, tx.colPorc];
    for (let r = 1; r <= rondas; r++) cab.push(tx.colRonda(r));
    const filas = lista.map((d, i) => {
      const f = [String(i + 1), V.pais(d.f), String(d.jugadores), V.fmtPuntos(d.puntos), String(d.de), d.de ? Math.round((100 * d.puntos) / d.de) + " %" : "—"];
      for (let r = 0; r < rondas; r++) f.push(d.porRonda[r] === undefined ? "—" : V.fmtPuntos(d.porRonda[r]));
      return f;
    });
    caja.appendChild(tabla(cab, filas, cab.map((_, i) => i).filter((i) => i !== 1), 1));
    caja.appendChild(el("p", "mt-3 text-sm text-brand-600 dark:text-brand-300", tx.notaPaises));
  }

  /* ---------------- sorpresas e invictos ---------------- */
  // Una partida es sorpresa cuando el de menos Elo puntúa contra el de más (los
  // dos con Elo, jugada en el tablero). Las tablas cuentan la mitad.
  function sorpresas() {
    const lista = [];
    V.jugadores().forEach((x) => {
      if (!x.j.elo) return;
      V.rondasDe(x).forEach((o) => {
        if (o.bye || o.incomparecencia || !o.puntos || !o.rival || !o.rival.elo || o.rival.elo <= x.j.elo) return;
        const dif = o.rival.elo - x.j.elo;
        lista.push({ x, o, dif, peso: dif * o.puntos });
      });
    });
    return lista.sort((a, b) => b.peso - a.peso || b.dif - a.dif);
  }
  function invictos() {
    const porGrupo = {};
    V.jugadores().forEach((x) => {
      const jugadas = V.rondasDe(x).filter((o) => !o.bye && o.puntos !== null);
      if (!jugadas.length || jugadas.some((o) => o.puntos === 0)) return;
      (porGrupo[x.j.grupo || "—"] = porGrupo[x.j.grupo || "—"] || []).push(x);
    });
    return porGrupo;
  }
  function lineaSorpresa(s, tx) {
    const yo = nombreCompleto(s.x.j) + " (" + [s.x.j.fed, s.x.j.elo].filter(Boolean).join(", ") + ")";
    const rival = nombreCompleto(s.o.rival) + " (" + [s.o.rival.fed, s.o.rival.elo].filter(Boolean).join(", ") + ")";
    return tx.sorpresa(s.o.ronda, V.categoria(s.x.j.grupo), yo, s.o.puntos === 1, rival, s.dif);
  }
  function pintarSorpresas() {
    const caja = $("sorpresas-contenido");
    if (!caja) return;
    const tx = T();
    if (!V.datos()) { caja.replaceChildren(el("p", "", tx.cargando)); return; }
    const todas = sorpresas();
    caja.replaceChildren();
    const ronda = Math.max(0, ...V.jugadores().flatMap((x) => V.rondasDe(x).filter((o) => o.puntos !== null).map((o) => o.ronda)));
    if (!ronda) { caja.appendChild(el("p", "font-semibold", tx.sinSorpresas)); return; }
    const seccion = (titulo, items, vacio) => {
      caja.appendChild(el("h3", "mt-4 font-bold text-lg", titulo));
      if (!items.length) { caja.appendChild(el("p", "mt-1", vacio)); return; }
      const ol = el("ol", "cac-sorpresas mt-2");
      items.forEach((s) => ol.appendChild(el("li", "", lineaSorpresa(s, tx))));
      caja.appendChild(ol);
    };
    seccion(tx.sorpresasRonda(ronda), todas.filter((s) => s.o.ronda === ronda).slice(0, 8), tx.ningunaSorpresa);
    seccion(tx.sorpresasTorneo, todas.slice(0, 8), tx.ningunaSorpresa);
    const inv = invictos();
    caja.appendChild(el("h3", "mt-6 font-bold text-lg", tx.invictos));
    const grupos = Object.keys(inv).sort((a, b) => V.ordenGrupo(a) - V.ordenGrupo(b) || a.localeCompare(b));
    if (!grupos.length) { caja.appendChild(el("p", "mt-1", tx.nadieInvicto)); return; }
    const rejilla = el("div", "cac-podios mt-2");
    grupos.forEach((g) => {
      const c = el("section", "cac-podio");
      c.appendChild(el("h4", "font-bold", V.categoria(g)));
      const ul = el("ul", "mt-1 text-sm");
      inv[g].sort((a, b) => a.j.puesto - b.j.puesto).forEach((x) => ul.appendChild(el("li", "", nombreCompleto(x.j) + (x.j.fed ? " (" + x.j.fed + ")" : "") + " · " + tx.puntosCortos(x.j.puntos || "0"))));
      c.appendChild(ul);
      rejilla.appendChild(c);
    });
    caja.appendChild(rejilla);
  }

  /* ---------------- el pareo para proyectar ---------------- */
  // Tres modos: el pareo y la clasificación de cada categoría seguidos (el de
  // siempre), solo el pareo o solo la clasificación. Con el torneo terminado,
  // empieza por los podios. Lo elegido queda en este aparato (la pantalla de la sala).
  const CLAVE_MODO = "cac_proyector_modo_v1";
  const FILAS_CLASIF = 12;
  const PARTIDAS_POR_PAGINA = 6;
  // Las partidas en vivo para el proyector: se piden con el resto, solo si la
  // sala tiene la transmisión de Lichess.
  let vivoProy = [];
  async function traerVivoProyector() {
    const P = window.CentroamericanoPartidas;
    if (!P || !P.enJuego) { vivoProy = []; return; }
    try { vivoProy = await P.enJuego(); } catch (e) { /* sin Lichess: el proyector sigue con lo suyo */ }
  }
  let modo = (() => { try { const m = localStorage.getItem(CLAVE_MODO); return ["todo", "pareo", "clasif", "vivo"].includes(m) ? m : "todo"; } catch (e) { return "todo"; } })();
  // Una sola categoría, para la pantalla de su sala (con un torneo por
  // categoría, cada sala tiene la suya). Vacía: todas, una tras otra.
  const CLAVE_CAT = "cac_proyector_categoria_v1";
  let catProyector = (() => { try { return (localStorage.getItem(CLAVE_CAT) || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 6); } catch (e) { return ""; } })();
  let paginas = [], pagina = 0, pausado = false, reloj = null, refresco = null, segundos = 0;

  function armarPaginas() {
    const salida = [];
    const datos = V.datos();
    if (!datos) return salida;
    const todos = V.jugadores();
    const ronda = rondaActual();
    const porGrupoJug = {};
    todos.forEach((x) => { (porGrupoJug[x.j.grupo || "—"] = porGrupoJug[x.j.grupo || "—"] || []).push(x); });
    const orden = (a, b) => V.ordenGrupo(a) - V.ordenGrupo(b) || a.localeCompare(b);
    // Con una categoría elegida (y que exista), solo esa.
    const sola = catProyector && porGrupoJug[catProyector] ? catProyector : "";
    if (sola) Object.keys(porGrupoJug).forEach((g) => { if (g !== sola) delete porGrupoJug[g]; });
    // Terminado: la clasificación ya es la de la última ronda. Con un torneo
    // por categoría, cada una a su paso: solo los podios de las que terminaron.
    const termino = (t) => t.terminado || (t.rondas && t.ronda >= t.rondas);
    const conPodio = Object.keys(porGrupoJug).filter((g) => porGrupoJug[g].every((x) => termino(x.torneo))).sort(orden);
    if (conPodio.length) {
      const grupos = conPodio;
      const de = Math.ceil(grupos.length / 3);
      for (let i = 0; i < de; i++) salida.push({ tipo: "podios", grupos: grupos.slice(i * 3, i * 3 + 3), porGrupo: porGrupoJug, pag: i + 1, de });
    }
    // Las partidas transmitidas que se están jugando, seis por pantalla, antes
    // que el pareo (las trae js/centroamericano-partidas.js; ver vivoProy).
    if (modo === "todo" || modo === "vivo") {
      const vivas = vivoProy.filter((x) => !sola || x.t.categoria === sola);
      const de = Math.ceil(vivas.length / PARTIDAS_POR_PAGINA);
      for (let i = 0; i < de; i++) salida.push({ tipo: "vivo", pag: i + 1, de, partidas: vivas.slice(i * PARTIDAS_POR_PAGINA, (i + 1) * PARTIDAS_POR_PAGINA) });
      if (modo === "vivo") return salida;
    }
    const pareoDe = {};
    datos.torneos.forEach((tor) => {
      const pareo = tor.pareo;
      if (!pareo || !pareo.ronda || !Array.isArray(pareo.mesas) || !pareo.mesas.length) return;
      const porNo = new Map((tor.jugadores || []).map((j) => [j.no, j]));
      pareo.mesas.slice().sort((a, b) => a.mesa - b.mesa).forEach((m) => {
        const g = (porNo.get(m.blancas.no) || {}).grupo || "—";
        if (sola && g !== sola) return;
        (pareoDe[g] = pareoDe[g] || { ronda: pareo.ronda, porNo, mesas: [] }).mesas.push(m);
      });
    });
    const grupos = [...new Set(Object.keys(pareoDe).concat(ronda ? Object.keys(porGrupoJug) : []))].sort(orden);
    grupos.forEach((g) => {
      const p = pareoDe[g];
      if (p && modo !== "clasif") {
        const de = Math.ceil(p.mesas.length / MESAS_POR_PAGINA);
        for (let i = 0; i < de; i++) salida.push({ tipo: "pareo", ronda: p.ronda, grupo: g, pag: i + 1, de, mesas: p.mesas.slice(i * MESAS_POR_PAGINA, (i + 1) * MESAS_POR_PAGINA), porNo: p.porNo });
      }
      if (ronda && porGrupoJug[g] && modo !== "pareo") {
        const lista = porGrupoJug[g].slice().sort((a, b) => a.j.puesto - b.j.puesto);
        const de = Math.ceil(lista.length / FILAS_CLASIF);
        for (let i = 0; i < de; i++) salida.push({ tipo: "clasif", ronda, grupo: g, pag: i + 1, de, desde: i * FILAS_CLASIF, filas: lista.slice(i * FILAS_CLASIF, (i + 1) * FILAS_CLASIF) });
      }
    });
    return salida;
  }

  function tablaProyector(cabeceras, filas, clases) {
    const t = el("table", "cac-proyector-tabla");
    const cab = el("tr");
    cabeceras.forEach((c) => { const th = el("th", "", c); th.scope = "col"; cab.appendChild(th); });
    const thead = el("thead"); thead.appendChild(cab);
    const tbody = el("tbody");
    filas.forEach((f) => { const tr = el("tr"); f.forEach((c, i) => tr.appendChild(el("td", clases[i] || "", c))); tbody.appendChild(tr); });
    t.append(thead, tbody);
    return t;
  }

  function pintarProyector() {
    const caja = $("proyector-contenido"), titulo = $("proyector-titulo");
    if (!caja) return;
    const tx = T();
    $("proyector-pausa").textContent = pausado ? tx.seguir : tx.pausa;
    $("proyector-pausa").setAttribute("aria-pressed", pausado ? "true" : "false");
    const sel = $("proyector-modo");
    if (sel && sel.dataset.idioma !== V.idioma() + (vivoProy.length ? "+vivo" : "")) {
      sel.dataset.idioma = V.idioma() + (vivoProy.length ? "+vivo" : "");
      sel.replaceChildren(...[["todo", tx.modoTodo], ["pareo", tx.modoPareo], ["clasif", tx.modoClasif]].concat(vivoProy.length || modo === "vivo" ? [["vivo", tx.modoVivo]] : []).map(([v, t]) => { const o = el("option", "", t); o.value = v; return o; }));
    }
    if (sel) sel.value = modo;
    // Las categorías que hay en los datos (se rearma si cambian o cambia el idioma).
    const selCat = $("proyector-categoria");
    if (selCat) {
      const cats = [...new Set(V.jugadores().map((x) => x.j.grupo).filter((g) => g && g !== "—"))].sort((a, b) => V.ordenGrupo(a) - V.ordenGrupo(b) || a.localeCompare(b));
      selCat.hidden = cats.length < 2;
      const firma = V.idioma() + ":" + cats.join(",");
      if (selCat.dataset.firma !== firma) {
        selCat.dataset.firma = firma;
        selCat.replaceChildren(...[["", tx.catTodas]].concat(cats.map((g) => [g, V.categoria(g)])).map(([v, t]) => { const o = el("option", "", t); o.value = v; return o; }));
      }
      selCat.value = cats.includes(catProyector) ? catProyector : "";
    }
    const prog = V.progresoRonda(), linea = $("proyector-progreso");
    linea.hidden = !prog;
    if (prog) linea.textContent = prog.hechas === prog.total ? V.textos().rondaTerminada(prog.ronda) : V.textos().progreso(prog.ronda, prog.hechas, prog.total);
    if (!paginas.length) {
      titulo.textContent = NOMBRE_CORTO;
      caja.replaceChildren(el("p", "cac-proyector-vacio", V.datos() ? tx.proySinPareo : tx.cargando));
      return;
    }
    if (pagina >= paginas.length) pagina = 0;
    const p = paginas[pagina];
    const conFed = (j, n) => nombreCompleto(n || j) + (j && j.fed ? " (" + j.fed + ")" : "");
    if (p.tipo === "vivo") {
      titulo.textContent = tx.proyVivo(p.pag, p.de);
      const rejilla = el("div", "cac-proyector-vivo");
      p.partidas.forEach((x) => rejilla.appendChild(window.CentroamericanoPartidas.tarjetaGrande(x)));
      caja.replaceChildren(rejilla);
    } else if (p.tipo === "pareo") {
      titulo.textContent = tx.proyTitulo(p.ronda, V.conModalidad(V.categoria(p.grupo)), p.pag, p.de);
      const quien = (n) => (n ? conFed(p.porNo.get(n.no), n) : "");
      caja.replaceChildren(tablaProyector([tx.proyMesa, tx.proyBlancas, tx.proyResultado, tx.proyNegras], p.mesas.map((m) => [
        String(m.mesa), quien(m.blancas), m.negras ? (/\d|½|\+/.test(m.resultado || "") ? m.resultado : "–") : "", m.negras ? quien(m.negras) : tx.proyBye]), ["mesa", "", "res", ""]));
    } else if (p.tipo === "clasif") {
      titulo.textContent = tx.proyClasif(p.ronda, V.conModalidad(V.categoria(p.grupo)), p.pag, p.de);
      const filasP = p.filas.map((x, i) => {
        const r = V.rendimiento(x);
        return [String(p.desde + i + 1), conFed(x.j), x.j.puntos || "0", r ? String(r.rp) : "—"];
      });
      // Sin Elo en nadie (un torneo escolar), el rendimiento no existe: sin esa columna.
      const conRend = filasP.some((f) => f[3] !== "—");
      caja.replaceChildren(conRend
        ? tablaProyector([tx.colPuesto, tx.colJugador, tx.colPuntos, tx.colRend], filasP, ["mesa", "", "res", "res"])
        : tablaProyector([tx.colPuesto, tx.colJugador, tx.colPuntos], filasP.map((f) => f.slice(0, 3)), ["mesa", "", "res"]));
    } else {
      titulo.textContent = tx.proyPodios + (p.de > 1 ? " · " + p.pag + "/" + p.de : "");
      const rejilla = el("div", "cac-proyector-podios");
      p.grupos.forEach((g) => {
        const c = el("section", "");
        c.appendChild(el("h3", "", V.categoria(g)));
        const ol = el("ol", "");
        p.porGrupo[g].slice().sort((a, b) => a.j.puesto - b.j.puesto).slice(0, 3).forEach((x, i) => {
          const li = el("li", "");
          const m = el("span", "", ["🥇", "🥈", "🥉"][i] + " ");
          m.setAttribute("aria-hidden", "true");
          li.append(m, document.createTextNode((i + 1) + ". " + conFed(x.j) + " · " + tx.puntosCortos(x.j.puntos || "0")));
          ol.appendChild(li);
        });
        c.appendChild(ol);
        rejilla.appendChild(c);
      });
      caja.replaceChildren(rejilla);
    }
  }

  function ponerReloj() {
    const r = $("proyector-reloj");
    if (r) r.textContent = new Date().toLocaleTimeString(T().locale, { hour: "numeric", minute: "2-digit", timeZone: V.ZONA });
  }

  function avanzar(paso) {
    segundos = 0;
    if (!paginas.length) return;
    pagina = (pagina + paso + paginas.length) % paginas.length;
    pintarProyector();
  }

  function abrirProyector() {
    paginas = armarPaginas();
    pintarProyector();
    ponerReloj();
    const qr = $("proyector-qr");
    if (qr && !qr.firstChild && window.QrSvg) {
      const svg = window.QrSvg.dibujar("https://" + URL_PAGINA, "QR");
      if (svg) qr.appendChild(svg);
    }
    clearInterval(reloj);
    segundos = 0;
    reloj = setInterval(() => {
      ponerReloj();
      if (pausado) return;
      if (++segundos >= SEGUNDOS_PROYECTOR) { segundos = 0; avanzar(1); }
    }, 1000);
    clearInterval(refresco);
    const traer = () => Promise.all([V.pedir(), traerVivoProyector()]).then(() => { paginas = armarPaginas(); pintarProyector(); }, () => pintarProyector());
    traer();
    // Con partidas en vivo, más seguido: cada 20 segundos.
    refresco = setInterval(traer, 20000);
  }
  function cerrarProyector() {
    clearInterval(reloj); clearInterval(refresco);
    reloj = refresco = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  /* ---------------- la imagen para compartir ---------------- */
  function cargarImagen(src) {
    return new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  }
  function renglones(ctx, texto, ancho, max) {
    const salida = [];
    let linea = "";
    for (const p of String(texto).split(/\s+/).filter(Boolean)) {
      const prueba = linea ? linea + " " + p : p;
      if (ctx.measureText(prueba).width <= ancho || !linea) linea = prueba;
      else { salida.push(linea); linea = p; }
    }
    if (linea) salida.push(linea);
    if (salida.length > max) { salida.length = max; salida[max - 1] = salida[max - 1].replace(/\s*\S*$/, "") + "…"; }
    return salida;
  }

  // 1080 × 1080, como un estado de WhatsApp cuadrado. Colores medidos sobre su
  // fondo real (WCAG AA): blanco sobre #40478F 8,35; #1E2453 sobre blanco 14,7 y
  // sobre #F4F4FB 13,4; #40478F sobre blanco 8,35; #1F2937 sobre blanco 14,7.
  async function imagenJugador(x) {
    const tx = T();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const letra = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 1080;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 1080, 1080);
    // La banda de arriba, con el pizote (o el logo de la página).
    ctx.fillStyle = CARA.banda; ctx.fillRect(0, 0, 1080, 250);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 66px " + letra; ctx.textBaseline = "alphabetic";
    ctx.fillText(NOMBRE_CORTO, 60, 120);
    ctx.font = "500 28px " + letra;
    renglones(ctx, CONFIG.imgSub || tx.imgSub, CARA.redondo ? 760 : 600, 2).forEach((l, i) => ctx.fillText(l, 60, 172 + i * 36));
    const dibujo = await cargarImagen(CARA.dibujo);
    if (dibujo && CARA.redondo) {
      ctx.save(); ctx.beginPath(); ctx.arc(950, 125, 95, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
      const lado = Math.min(dibujo.width, dibujo.height);
      ctx.drawImage(dibujo, (dibujo.width - lado) / 2, (dibujo.height - lado) / 2, lado, lado, 855, 30, 190, 190);
      ctx.restore();
      ctx.lineWidth = 6; ctx.strokeStyle = "#ffffff"; ctx.beginPath(); ctx.arc(950, 125, 95, 0, Math.PI * 2); ctx.stroke();
    } else if (dibujo) {
      // Un logo, a la derecha de la banda y sin recortar: hasta 330 de ancho
      // y 190 de alto (el de la UTN es casi cuadrado).
      const ancho = Math.round(Math.min(330, (190 * dibujo.width) / dibujo.height)), alto = Math.round((ancho * dibujo.height) / dibujo.width);
      ctx.drawImage(dibujo, 1080 - 60 - ancho, Math.round((250 - alto) / 2), ancho, alto);
    }
    // El nombre y su categoría.
    ctx.fillStyle = CARA.tinta; ctx.font = "800 72px " + letra;
    let y = 360;
    renglones(ctx, nombreCompleto(x.j), 960, 2).forEach((l) => { ctx.fillText(l, 60, y); y += 84; });
    ctx.fillStyle = CARA.acento; ctx.font = "700 40px " + letra;
    ctx.fillText([V.conModalidad(V.categoria(x.j.grupo)), x.j.fed, x.j.elo ? "Elo " + x.j.elo : ""].filter(Boolean).join(" · "), 60, y + 10);
    y += 60;
    // El recuadro de cómo va (un poco más bajo si abajo va su puesto ronda a ronda).
    const puestos = V.puestosDe(x);
    const bajo = puestos.length > 0;
    ctx.fillStyle = CARA.suave;
    const r = 36, cx = 60, cy = y, cw = 960, ch = bajo ? 200 : 220;
    ctx.beginPath(); ctx.moveTo(cx + r, cy); ctx.arcTo(cx + cw, cy, cx + cw, cy + ch, r); ctx.arcTo(cx + cw, cy + ch, cx, cy + ch, r);
    ctx.arcTo(cx, cy + ch, cx, cy, r); ctx.arcTo(cx, cy, cx + cw, cy, r); ctx.closePath(); ctx.fill();
    ctx.fillStyle = CARA.acento; ctx.fillRect(cx, cy + 30, 12, ch - 60);
    ctx.fillStyle = CARA.tinta;
    const ronda = x.torneo.ronda || 0;
    ctx.font = "800 84px " + letra;
    ctx.fillText(ronda && x.j._puestoGrupo ? tx.imgPuesto(x.j._puestoGrupo, x.j._deGrupo) : tx.imgInicial(x.j.no), cx + 50, cy + (bajo ? 100 : 110));
    ctx.font = "600 42px " + letra;
    ctx.fillText(ronda ? (x.torneo.terminado ? tx.imgFinal(x.j.puntos || "0", ronda) : tx.imgPuntos(x.j.puntos || "0", ronda)) : tx.imgAntes, cx + 50, cy + (bajo ? 165 : 180));
    y = cy + ch + (bajo ? 56 : 62);
    // La última ronda (o la de hoy, si todavía no tiene resultado) y, abajo, su
    // puesto después de cada ronda. Todo cabe antes de la dirección (y = 1010).
    const rondas = V.rondasDe(x);
    const ultima = rondas[rondas.length - 1];
    if (ultima) {
      const q = V.queHizo(ultima, V.textos());
      ctx.fillStyle = "#1f2937";
      // Con la línea del puesto debajo, la ronda va un poco más chica.
      const paso = puestos.length ? 46 : 50;
      ctx.font = "500 " + (puestos.length ? 36 : 38) + "px " + letra;
      renglones(ctx, tx.imgRonda(ultima.ronda, q.que, q.rival), 960, puestos.length ? (y + 2 * paso <= 940 ? 2 : 1) : 3).forEach((l) => { ctx.fillText(l, 60, y); y += paso; });
    }
    if (puestos.length && y <= 940) {
      ctx.fillStyle = CARA.acento; ctx.font = "600 32px " + letra;
      const texto = tx.imgPuestos(puestos.map((p) => V.puestoTexto(p)).join(" → "));
      renglones(ctx, texto, 960, y <= 890 ? 2 : 1).forEach((l) => { ctx.fillText(l, 60, y + 4); y += 42; });
    }
    // Abajo: la dirección y las franjas (la bandera, en el Centroamericano).
    ctx.fillStyle = CARA.acento; ctx.font = "700 32px " + letra;
    ctx.fillText(URL_PAGINA, 60, 1010);
    CARA.franjas.forEach(([color, yy], i, arr) => {
      ctx.fillStyle = color; ctx.fillRect(0, yy, 1080, (arr[i + 1] ? arr[i + 1][1] : 1080) - yy);
    });
    if (window.TablaImagen && window.TablaImagen.marcar) await window.TablaImagen.marcar(c);
    return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/png"));
  }

  // Lo manda con el menú de compartir del celular o, si no hay, lo baja.
  async function compartirBlob(blob, nombre, texto) {
    const archivo = new File([blob], nombre, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      try { await navigator.share({ files: [archivo], text: texto }); } catch (e) { if (e && e.name !== "AbortError") throw e; }
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    anunciar(T().imagenLista);
  }

  // El resumen de la ronda de una delegación, para un estado o las redes: 1080
  // de ancho y el alto que pidan sus jugadores (hasta 14, y «y N más»). Mismos
  // colores medidos que la imagen de un jugador.
  async function imagenResumen(d) {
    const tx = T();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const letra = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const MAX = 14;
    const lineas = d.lineas.slice(0, MAX);
    const alto = Math.max(1080, 560 + lineas.length * 54 + (d.lineas.length > MAX ? 54 : 0) + 140);
    const c = document.createElement("canvas");
    c.width = 1080; c.height = alto;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 1080, alto);
    ctx.fillStyle = "#40478f"; ctx.fillRect(0, 0, 1080, 230);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 64px " + letra;
    ctx.fillText(renglones(ctx, d.pais, 760, 1)[0], 60, 115);
    ctx.font = "600 34px " + letra;
    ctx.fillText(tx.imgResumenSub, 60, 175);
    const mascota = await cargarImagen("img/centroamericano-2026/mascota.jpg");
    if (mascota) {
      ctx.save(); ctx.beginPath(); ctx.arc(950, 115, 90, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
      const lado = Math.min(mascota.width, mascota.height);
      ctx.drawImage(mascota, (mascota.width - lado) / 2, (mascota.height - lado) / 2, lado, lado, 860, 25, 180, 180);
      ctx.restore();
      ctx.lineWidth = 6; ctx.strokeStyle = "#ffffff"; ctx.beginPath(); ctx.arc(950, 115, 90, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = "#1e2453"; ctx.font = "800 52px " + letra;
    let y = 320;
    renglones(ctx, d.resumen, 960, 2).forEach((l) => { ctx.fillText(l, 60, y); y += 62; });
    ctx.fillStyle = "#40478f"; ctx.font = "700 38px " + letra;
    ctx.fillText(d.puntos, 60, y + 4);
    y += 80;
    ctx.fillStyle = "#1f2937"; ctx.font = "500 32px " + letra;
    lineas.forEach((l) => { ctx.fillText(renglones(ctx, l, 960, 1)[0], 60, y); y += 54; });
    if (d.lineas.length > MAX) { ctx.fillText(tx.imgMas(d.lineas.length - MAX), 60, y); y += 54; }
    ctx.fillStyle = "#40478f"; ctx.font = "700 32px " + letra;
    ctx.fillText(URL_PAGINA, 60, alto - 70);
    [["#1e4c8a", alto - 40], ["#ffffff", alto - 30], ["#ce1328", alto - 22], ["#ffffff", alto - 14], ["#1e4c8a", alto - 8]].forEach(([color, yy], i, arr) => {
      ctx.fillStyle = color; ctx.fillRect(0, yy, 1080, (arr[i + 1] ? arr[i + 1][1] : alto) - yy);
    });
    if (window.TablaImagen && window.TablaImagen.marcar) await window.TablaImagen.marcar(c);
    return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/png"));
  }

  async function compartirResumen(d, boton) {
    if (boton) boton.disabled = true;
    try {
      const blob = await imagenResumen(d);
      await compartirBlob(blob, "centroamericano-2026-" + V.plano(d.pais).replace(/ /g, "-") + "-ronda-" + d.ronda + ".png", d.pais + " · " + d.resumen + " https://" + URL_PAGINA);
    } catch (e) {
      anunciar(T().imagenError);
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  /* ---------------- «Así terminó mi torneo» ---------------- */
  // 1080 × 1920, para el estado de WhatsApp: arriba y abajo quedan 190 px sin
  // texto (ahí WhatsApp pone el nombre y el «Responder»). Su puesto final (con
  // la medalla si llegó al podio), los puntos, el rendimiento, el Elo que ganó,
  // cómo le fue con cada color, cada ronda y su mejor victoria. Con la marca de
  // agua. Colores medidos (WCAG AA): blanco sobre #40478F 8,35; #1E2453 sobre
  // blanco 14,7 y sobre #F4F4FB 13,4; #40478F sobre #F4F4FB 7,62. El resultado de
  // cada ronda va escrito (1, ½, 0), no solo con su color.
  async function imagenFinal(x) {
    const tx = T();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const letra = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 1920;
    const ctx = c.getContext("2d");
    const caja = (x0, y0, w, h, r, color) => {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x0 + r, y0); ctx.arcTo(x0 + w, y0, x0 + w, y0 + h, r); ctx.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
      ctx.arcTo(x0, y0 + h, x0, y0, r); ctx.arcTo(x0, y0, x0 + w, y0, r); ctx.closePath(); ctx.fill();
    };
    ctx.fillStyle = CARA.banda; ctx.fillRect(0, 0, 1080, 1920);
    // La cabeza: el título, el nombre del torneo y el dibujo.
    ctx.fillStyle = "#ffffff"; ctx.textBaseline = "alphabetic";
    ctx.font = "800 60px " + letra; ctx.fillText(tx.finTitulo, 60, 290);
    ctx.font = "500 34px " + letra; ctx.fillText(NOMBRE_CORTO, 60, 345);
    const dibujo = await cargarImagen(CARA.dibujo);
    if (dibujo && CARA.redondo) {
      ctx.save(); ctx.beginPath(); ctx.arc(945, 290, 80, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
      const lado = Math.min(dibujo.width, dibujo.height);
      ctx.drawImage(dibujo, (dibujo.width - lado) / 2, (dibujo.height - lado) / 2, lado, lado, 865, 210, 160, 160);
      ctx.restore();
      ctx.lineWidth = 6; ctx.strokeStyle = "#ffffff"; ctx.beginPath(); ctx.arc(945, 290, 80, 0, Math.PI * 2); ctx.stroke();
    } else if (dibujo) {
      // Un logo o una mascota de cuerpo entero, a la derecha y sin recortar.
      const alto = Math.round(Math.min(210, (260 * dibujo.height) / dibujo.width)), ancho = Math.round((alto * dibujo.width) / dibujo.height);
      ctx.drawImage(dibujo, 1080 - 60 - ancho, 380 - alto, ancho, alto);
    }
    // La tarjeta blanca.
    caja(40, 410, 1000, 1290, 44, "#ffffff");
    ctx.fillStyle = CARA.tinta; ctx.font = "800 70px " + letra;
    let y = 520;
    renglones(ctx, nombreAlDerecho(x.j), 920, 2).forEach((l) => { ctx.fillText(l, 80, y); y += 80; });
    ctx.fillStyle = CARA.acento; ctx.font = "700 38px " + letra;
    ctx.fillText([V.conModalidad(V.categoria(x.j.grupo)), x.j.fed ? V.pais(x.j.fed) : ""].filter(Boolean).join(" · "), 80, y + 4);
    y += 50;
    // El puesto, con su medalla si llegó al podio.
    const p = x.j._puestoGrupo || x.j.puesto || 0, de = x.j._deGrupo || 0;
    caja(80, y, 920, 200, 34, CARA.suave);
    const conMedalla = p >= 1 && p <= 3;
    if (conMedalla) medalla(ctx, 185, y + 100, 62, p, letra);
    ctx.textAlign = "start";   // la medalla escribe su número centrado
    ctx.fillStyle = CARA.tinta; ctx.font = "800 84px " + letra;
    ctx.fillText(tx.finPuesto(p, de), conMedalla ? 290 : 120, y + 130);
    y += 250;
    // Cuatro datos: puntos, rendimiento, Elo y colores.
    const rondas = V.rondasDe(x);
    const jugadas = x.torneo.ronda || x.torneo.rondas || rondas.length;
    const rend = V.rendimiento(x), elo = V.eloDe(x), col = V.porColor(rondas);
    // Sin Elo en el torneo (ni el suyo ni el de sus rivales: un torneo
    // escolar), en vez del rendimiento y el Elo van sus ganadas y sus tablas.
    const sinElo = !rend && !elo && !Number(x.j.elo) && !rondas.some((o) => o.rival && o.rival.elo > 0);
    const cuenta = (pts) => String(rondas.filter((o) => !o.bye && o.rival && o.puntos === pts).length);
    const datos = [
      [tx.finPuntos, (x.j.puntos || "0") + " " + tx.finDe(jugadas)],
      sinElo ? [tx.finGanadas, cuenta(1)] : [tx.finRend, rend ? String(rend.rp) : "—"],
      sinElo ? [tx.finTablas, cuenta(0.5) + " · " + cuenta(0)] : [tx.finElo, elo ? V.textoElo(elo.cambio) : tx.finEloSin],
      [tx.finColores, V.fmtPuntos(col.blancas.pts) + "/" + col.blancas.n + " · " + V.fmtPuntos(col.negras.pts) + "/" + col.negras.n],
    ];
    datos.forEach(([titulo, valor], i) => {
      const cx = 80 + (i % 2) * 470, cy = y + Math.floor(i / 2) * 190;
      caja(cx, cy, 450, 170, 30, CARA.suave);
      ctx.fillStyle = CARA.acento; ctx.font = "700 30px " + letra; ctx.fillText(titulo, cx + 32, cy + 58);
      ctx.fillStyle = CARA.tinta; ctx.font = "800 " + (valor.length > 12 ? 46 : 58) + "px " + letra; ctx.fillText(valor, cx + 32, cy + 130);
    });
    y += 400;
    // Ronda a ronda: un círculo por ronda con lo que hizo escrito adentro.
    ctx.fillStyle = CARA.acento; ctx.font = "700 32px " + letra; ctx.fillText(tx.finRondas, 80, y + 20);
    y += 50;
    const n = Math.max(1, rondas.length), paso = Math.min(100, 920 / n), radio = Math.min(40, paso / 2 - 6);
    rondas.forEach((o, i) => {
      const cx = 80 + paso * i + paso / 2, cy = y + 50;
      const t = o.bye ? "B" : o.puntos === 1 ? "1" : o.puntos === 0.5 ? "½" : o.puntos === 0 ? "0" : "·";
      ctx.fillStyle = o.puntos === 1 ? "#1f774c" : o.puntos === 0.5 ? "#40478f" : o.puntos === 0 ? "#ce1328" : "#9ca3af";
      ctx.beginPath(); ctx.arc(cx, cy, radio, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.font = "800 " + Math.round(radio * 0.95) + "px " + letra; ctx.textAlign = "center";
      ctx.fillText(t, cx, cy + radio * 0.34);
      ctx.fillStyle = CARA.tinta; ctx.font = "600 22px " + letra; ctx.fillText("R" + o.ronda, cx, cy + radio + 30);
      ctx.textAlign = "start";
    });
    y += 200;
    // Su mejor victoria: contra el rival con más Elo al que le ganó.
    const victorias = rondas.filter((o) => o.puntos === 1 && !o.bye && !o.incomparecencia && o.rival);
    const mejor = victorias.sort((a, b) => (b.rival.elo || 0) - (a.rival.elo || 0))[0];
    if (mejor) {
      const r = mejor.rival;
      const quien = nombreAlDerecho({ titulo: r.titulo || "", nombre: r.nombre || "" }) + (r.fed || r.elo ? " (" + [r.fed, r.elo || ""].filter(Boolean).join(", ") + ")" : "");
      ctx.fillStyle = "#1f2937"; ctx.font = "600 36px " + letra;
      renglones(ctx, tx.finMejor(mejor, quien, mejor.ronda), 920, 2).forEach((l) => { ctx.fillText(l, 80, y); y += 48; });
    }
    // Abajo: la dirección y las franjas.
    ctx.fillStyle = CARA.acento; ctx.font = "700 32px " + letra;
    ctx.fillText(URL_PAGINA, 80, 1655);
    const base = 1700 - CARA.franjas[0][1];
    CARA.franjas.forEach(([color, yy], i, arr) => {
      ctx.fillStyle = color; ctx.fillRect(0, yy + base, 1080, ((arr[i + 1] ? arr[i + 1][1] : 1080) - yy));
    });
    if (window.TablaImagen && window.TablaImagen.marcar) await window.TablaImagen.marcar(c);
    return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/png"));
  }

  async function compartirFinal(x, boton) {
    const tx = T();
    if (boton) boton.disabled = true;
    try {
      const blob = await imagenFinal(x);
      await compartirBlob(blob, CARA.archivo + "-asi-termino-" + V.plano(x.j.nombre).replace(/ /g, "-") + ".png", tx.finTexto(x.j.nombre) + " https://" + URL_PAGINA);
    } catch (e) {
      anunciar(tx.imagenError);
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  /* ---------------- «¡Hoy juega!» ---------------- */
  // La tarjeta de antes de la ronda, para el estado de WhatsApp (1080 × 1920,
  // con 190 px sin texto arriba y abajo, como «Así terminó mi torneo»): su
  // nombre, la ronda y la mesa, el color y el rival, la hora y el lugar, el QR
  // de su enlace directo (#jugador=…) para seguirlo en la página y el logo. Sin
  // su puesto (lo pidió el dueño). Al compartirla va también el mensaje con el
  // enlace, que en un chat sí se toca: dentro de una imagen nada se toca.
  // Colores medidos (WCAG AA): blanco sobre #40478F 8,35 y sobre la caja
  // translúcida (≈ #5A5FA3) 5,83; #1E2453 sobre blanco 14,7; #40478F sobre
  // blanco 8,35; blanco sobre #102A43 14,3. Ver «La tarjeta «¡Hoy juega!»».
  function horaDeRonda(r) {
    const tr = document.querySelector('#calendario tr[data-ronda="' + r + '"][data-inicio]');
    const d = tr ? new Date(tr.dataset.inicio + ":00-06:00") : null;   // Costa Rica no tiene horario de verano
    return d && !isNaN(d) ? d : null;
  }
  // Cuántos días faltan (en hora de Costa Rica) y «Hoy, 3:00 p. m.» o «domingo 1 de noviembre, 3:00 p. m.».
  function cuandoJuega(d, tx) {
    const dia = (x) => x.toLocaleDateString("en-CA", { timeZone: V.ZONA });
    const dias = Math.round((Date.parse(dia(d)) - Date.parse(dia(new Date()))) / 86400000);
    const h = d.toLocaleTimeString(tx.locale, { hour: "numeric", minute: "2-digit", timeZone: V.ZONA });
    const fecha = d.toLocaleDateString(tx.locale, { weekday: "long", day: "numeric", month: "long", timeZone: V.ZONA }).replace(/,/g, "");
    return { dias, texto: dias === 0 ? tx.hjHoy(h) : dias === 1 ? tx.hjManana(h) : tx.hjDia(fecha, h) };
  }
  // El código QR dibujado en el lienzo (la misma librería que js/qr-svg.js).
  function qrEnLienzo(ctx, texto, x0, y0, lado) {
    if (!window.qrcode) return false;
    const q = window.qrcode(0, "M");
    q.addData(texto);
    q.make();
    const n = q.getModuleCount(), m = lado / (n + 2);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(x0, y0, lado, lado);
    ctx.fillStyle = "#000000";
    for (let f = 0; f < n; f++) for (let k = 0; k < n; k++) if (q.isDark(f, k)) ctx.fillRect(x0 + (k + 1) * m, y0 + (f + 1) * m, Math.ceil(m), Math.ceil(m));
    return true;
  }
  const primerNombre = (j) => V.nombreCorto(j).split(" ")[0] || j.nombre;

  async function imagenHoyJuega(x) {
    const tx = T();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const letra = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 1920;
    const ctx = c.getContext("2d");
    const caja = (x0, y0, w, h, r, color) => {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x0 + r, y0); ctx.arcTo(x0 + w, y0, x0 + w, y0 + h, r); ctx.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
      ctx.arcTo(x0, y0 + h, x0, y0, r); ctx.arcTo(x0, y0, x0 + w, y0, r); ctx.closePath(); ctx.fill();
    };
    ctx.fillStyle = CARA.banda; ctx.fillRect(0, 0, 1080, 1920);
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "start";
    // La píldora con el evento.
    ctx.font = "800 30px " + letra;
    const evento = NOMBRE_CORTO.toUpperCase();
    caja(60, 205, Math.min(960, ctx.measureText(evento).width + 48), 64, 16, "#ce1328");
    ctx.fillStyle = "#ffffff"; ctx.fillText(evento, 84, 248);
    // El título y el nombre.
    const r = x.ronda, cuando = horaDeRonda(r) ? cuandoJuega(horaDeRonda(r), tx) : null;
    ctx.font = "900 92px " + letra;
    ctx.fillText(tx.hjTitulo(cuando ? cuando.dias : 0).toUpperCase(), 60, 380);
    let y = 460;
    ctx.font = "800 60px " + letra;
    renglones(ctx, V.nombreCorto(x.j), 960, 2).forEach((l) => { ctx.fillText(l, 60, y); y += 70; });
    ctx.font = "500 36px " + letra;
    ctx.fillText([V.conModalidad(V.categoria(x.j.grupo)), x.j.fed ? V.pais(x.j.fed) : ""].filter(Boolean).join(" · "), 60, y);
    y += 50;
    // La ronda, la mesa, el color y el rival.
    const rival = x.partida.rival, rd = (x.rivalDe && x.rivalDe(rival.no)) || {};
    ctx.font = "700 46px " + letra;
    const lineasRival = renglones(ctx, nombreAlDerecho({ titulo: rival.titulo || "", nombre: rival.nombre || "" }), 880, 2);
    const altoRival = 206 + (lineasRival.length - 1) * 56 + (rd.fed || rd.elo ? 56 : 0) + 40;
    caja(60, y, 960, altoRival, 34, "rgba(255,255,255,0.14)");
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 72px " + letra; ctx.fillText(tx.hjRonda(r, x.partida.mesa), 100, y + 90);
    ctx.font = "500 38px " + letra; ctx.fillText(tx.hjColor(x.partida.color === "blancas"), 100, y + 150);
    let yr = y + 206;
    ctx.font = "700 46px " + letra;
    lineasRival.forEach((l) => { ctx.fillText(l, 100, yr); yr += 56; });
    if (rd.fed || rd.elo) { ctx.font = "500 36px " + letra; ctx.fillText([rd.fed ? V.pais(rd.fed) : "", rd.elo || ""].filter(Boolean).join(" · "), 100, yr); }
    y += altoRival + 30;
    // La hora y el lugar, con el dibujo al lado.
    caja(60, y, 640, 300, 34, "rgba(255,255,255,0.14)");
    ctx.fillStyle = "#ffffff";
    let yh = y + 90;
    ctx.font = "800 48px " + letra;
    renglones(ctx, cuando ? cuando.texto : tx.hjRondaSola(r), 560, 2).forEach((l) => { ctx.fillText(l, 100, yh); yh += 58; });
    ctx.font = "500 36px " + letra;
    renglones(ctx, tx.hjLugar, 560, 2).forEach((l) => { ctx.fillText(l, 100, yh + 10); yh += 46; });
    const dibujo = await cargarImagen(CARA.dibujo);
    if (dibujo) {
      ctx.save(); caja(730, y, 290, 300, 34, "#ffffff"); ctx.clip();
      // Redondo (el pizote), llena el recuadro; un logo o una mascota de cuerpo
      // entero (Tacho), entra completo, con un margen, sin cortarle la cabeza.
      const escala = CARA.redondo ? Math.max(290 / dibujo.width, 300 / dibujo.height) : Math.min(260 / dibujo.width, 270 / dibujo.height), w = dibujo.width * escala, h = dibujo.height * escala;
      ctx.drawImage(dibujo, 730 + (290 - w) / 2, y + (300 - h) / 2, w, h);
      ctx.restore();
    }
    // El recuadro para seguirlo: el QR de su enlace directo.
    const yq = Math.min(1330, y + 340);   // debajo de la hora, sin pasar a la franja del logo
    caja(60, yq, 960, 300, 34, "#ffffff");
    qrEnLienzo(ctx, V.enlaceDe(x), 90, yq + 30, 240);
    ctx.fillStyle = CARA.tinta; ctx.font = "800 46px " + letra;
    let ys = yq + 82;
    renglones(ctx, tx.hjSeguir(primerNombre(x.j)), 640, 2).forEach((l) => { ctx.fillText(l, 360, ys); ys += 54; });
    ctx.font = "500 30px " + letra;
    renglones(ctx, tx.hjSeguirTexto, 630, 3).forEach((l) => { ctx.fillText(l, 360, ys + 4); ys += 38; });
    ctx.fillStyle = CARA.acento; ctx.font = "700 26px " + letra;
    ctx.fillText(URL_PAGINA.replace(/\.html$/, ""), 360, Math.min(ys + 30, yq + 280));
    // Abajo, el logo de la página.
    ctx.fillStyle = "#102a43"; ctx.fillRect(0, 1650, 1080, 80);
    const logo = await cargarImagen("img/logo-marca.png");
    ctx.font = "800 36px " + letra;
    const anchoNombre = ctx.measureText("Ajedrez Integral").width, anchoLogo = logo ? 56 * logo.width / logo.height : 0;
    const x0 = (1080 - anchoLogo - (logo ? 18 : 0) - anchoNombre) / 2;
    if (logo) ctx.drawImage(logo, x0, 1662, anchoLogo, 56);
    ctx.fillStyle = "#ffffff"; ctx.fillText("Ajedrez Integral", x0 + anchoLogo + (logo ? 18 : 0), 1702);
    if (window.TablaImagen && window.TablaImagen.marcar) await window.TablaImagen.marcar(c);
    return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/png"));
  }

  // El mensaje que va con la imagen: en un chat, el enlace sí se toca.
  function mensajeHoyJuega(x) {
    const tx = T(), d = horaDeRonda(x.ronda), cuando = d ? cuandoJuega(d, tx) : null;
    return tx.hjMensaje(primerNombre(x.j), x.ronda, x.partida.mesa, cuando ? cuando.texto : "", cuando ? cuando.dias : 0) + "\n\n" + tx.hjMensajeEnlace + " " + V.enlaceDe(x);
  }

  async function compartirHoyJuega(x, boton) {
    const tx = T();
    if (boton) boton.disabled = true;
    try {
      const blob = await imagenHoyJuega(x);
      await compartirBlob(blob, CARA.archivo + "-hoy-juega-" + V.plano(x.j.nombre).replace(/ /g, "-") + ".png", mensajeHoyJuega(x));
    } catch (e) {
      anunciar(tx.imagenError);
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  async function compartirJugador(x, boton) {
    const tx = T();
    if (boton) boton.disabled = true;
    try {
      const blob = await imagenJugador(x);
      const nombre = CARA.archivo + "-" + V.plano(x.j.nombre).replace(/ /g, "-") + ".png";
      await compartirBlob(blob, nombre, (CONFIG.compartirTexto ? CONFIG.compartirTexto(x.j.nombre) : tx.compartirTexto(x.j.nombre)) + " https://" + URL_PAGINA);
    } catch (e) {
      anunciar(tx.imagenError);
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  /* ---------------- «Así terminó el día» ---------------- */
  // Las rondas del calendario de la página con su día (hora de Costa Rica):
  // <tr data-ronda="N" data-inicio="AAAA-MM-DDTHH:MM">. Una sola copia de las horas.
  function rondasDelCalendario() {
    return [...document.querySelectorAll("#calendario tr[data-ronda][data-inicio]")]
      .map((tr) => ({ ronda: Number(tr.dataset.ronda), dia: tr.dataset.inicio.slice(0, 10) }));
  }
  // La última ronda con todas sus partidas terminadas, en todos los torneos.
  function rondaCerrada() {
    const p = V.progresoRonda();
    return p ? p.cerrada : 0;
  }
  // Lo del día de la última ronda cerrada: sus rondas, los líderes de cada
  // categoría después de ella, la sorpresa más grande y cómo le fue a la
  // delegación elegida en este aparato.
  function resumenDelDia() {
    const R = rondaCerrada();
    if (R < 1) return null;
    const tx = T();
    const cal = rondasDelCalendario();
    const dia = (cal.find((c) => c.ronda === R) || {}).dia;
    const rondas = dia ? cal.filter((c) => c.dia === dia && c.ronda <= R).map((c) => c.ronda).sort((a, b) => a - b) : [R];
    const termino = !dia || !cal.some((c) => c.dia === dia && c.ronda > R);
    const porGrupo = {};
    V.jugadores().forEach((x) => { (porGrupo[x.j.grupo || "—"] = porGrupo[x.j.grupo || "—"] || []).push(x); });
    const lideres = Object.keys(porGrupo).sort((a, b) => V.ordenGrupo(a) - V.ordenGrupo(b) || a.localeCompare(b)).map((g) => {
      const lista = porGrupo[g];
      const pts = V.puntosTras(lista.map((x) => x.j), R);
      const max = Math.max(...pts);
      const arriba = lista.filter((x, i) => pts[i] === max).sort((a, b) => a.j.puesto - b.j.puesto);
      return tx.diaLider(V.categoria(g), nombreCompleto(arriba[0].j) + (arriba[0].j.fed ? " (" + arriba[0].j.fed + ")" : ""), tx.puntosCortos(V.fmtPuntos(max)), arriba.length - 1);
    });
    const s = sorpresas().find((y) => rondas.includes(y.o.ronda));
    let delegacion = "";
    const fed = V.delegacionGuardada();
    if (fed) {
      let pts = 0, de = 0, g = 0, e = 0, p = 0;
      V.jugadores().filter((x) => x.j.fed === fed).forEach((x) => V.rondasDe(x).forEach((o) => {
        if (!rondas.includes(o.ronda) || o.puntos === null) return;
        de++; pts += o.puntos;
        if (!o.bye) { if (o.puntos === 1) g++; else if (o.puntos === 0.5) e++; else p++; }
      }));
      if (de) delegacion = tx.diaDeleg(V.pais(fed), V.fmtPuntos(pts), de, g, e, p);
    }
    const fecha = dia ? new Date(dia + "T12:00:00-06:00").toLocaleDateString(tx.locale, { weekday: "long", day: "numeric", month: "long", timeZone: V.ZONA }) : "";
    return {
      titulo: termino ? tx.diaTermino : tx.diaVa,
      fecha: fecha ? tx.diaFecha(fecha, rondas) : "",
      lideres, sorpresa: s ? lineaSorpresa(s, tx) : "", delegacion, dia: dia || "ronda-" + R,
    };
  }

  // 1080 de ancho y el alto que pidan las categorías. Los mismos colores
  // medidos que las otras imágenes, y la marca de agua.
  async function imagenDia(d) {
    const tx = T();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const letra = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const medir = document.createElement("canvas").getContext("2d");
    medir.font = "500 32px " + letra;
    // Cada líder en hasta dos renglones: sus puntos no se cortan nunca.
    const lideres = d.lideres.map((l) => renglones(medir, l, 930, 2));
    const renglonesLideres = lideres.reduce((a, l) => a + l.length, 0);
    medir.font = "500 34px " + letra;
    const sorpresa = d.sorpresa ? renglones(medir, d.sorpresa, 960, 3) : [tx.diaSinSorpresa];
    const deleg = d.delegacion ? renglones(medir, d.delegacion, 960, 2) : [];
    const alto = Math.max(1080, 400 + 70 + renglonesLideres * 42 + lideres.length * 8 + 90 + sorpresa.length * 46 + (deleg.length ? 30 + deleg.length * 46 : 0) + 160);
    const c = document.createElement("canvas");
    c.width = 1080; c.height = alto;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 1080, alto);
    ctx.fillStyle = "#40478f"; ctx.fillRect(0, 0, 1080, 230);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 64px " + letra;
    ctx.fillText(d.titulo, 60, 115);
    ctx.font = "600 34px " + letra;
    ctx.fillText(tx.imgResumenSub, 60, 175);
    const mascota = await cargarImagen("img/centroamericano-2026/mascota.jpg");
    if (mascota) {
      ctx.save(); ctx.beginPath(); ctx.arc(950, 115, 90, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
      const lado = Math.min(mascota.width, mascota.height);
      ctx.drawImage(mascota, (mascota.width - lado) / 2, (mascota.height - lado) / 2, lado, lado, 860, 25, 180, 180);
      ctx.restore();
      ctx.lineWidth = 6; ctx.strokeStyle = "#ffffff"; ctx.beginPath(); ctx.arc(950, 115, 90, 0, Math.PI * 2); ctx.stroke();
    }
    let y = 310;
    if (d.fecha) { ctx.fillStyle = "#40478f"; ctx.font = "700 40px " + letra; ctx.fillText(renglones(ctx, d.fecha, 960, 1)[0], 60, y); }
    y += 90;
    ctx.fillStyle = "#1e2453"; ctx.font = "800 44px " + letra;
    ctx.fillText(tx.diaLideres, 60, y);
    y += 62;
    ctx.fillStyle = "#1f2937"; ctx.font = "500 32px " + letra;
    lideres.forEach((renglon) => {
      renglon.forEach((l, i) => { ctx.fillText(l, i ? 90 : 60, y); y += 42; });
      y += 8;
    });
    y += 40;
    ctx.fillStyle = "#1e2453"; ctx.font = "800 44px " + letra;
    ctx.fillText(tx.diaSorpresa, 60, y);
    y += 58;
    ctx.fillStyle = "#1f2937"; ctx.font = "500 34px " + letra;
    sorpresa.forEach((l) => { ctx.fillText(l, 60, y); y += 46; });
    if (deleg.length) {
      y += 30;
      ctx.fillStyle = "#40478f"; ctx.font = "700 34px " + letra;
      deleg.forEach((l) => { ctx.fillText(l, 60, y); y += 46; });
    }
    ctx.fillStyle = "#40478f"; ctx.font = "700 32px " + letra;
    ctx.fillText(URL_PAGINA, 60, alto - 70);
    [["#1e4c8a", alto - 40], ["#ffffff", alto - 30], ["#ce1328", alto - 22], ["#ffffff", alto - 14], ["#1e4c8a", alto - 8]].forEach(([color, yy], i, arr) => {
      ctx.fillStyle = color; ctx.fillRect(0, yy, 1080, (arr[i + 1] ? arr[i + 1][1] : alto) - yy);
    });
    if (window.TablaImagen && window.TablaImagen.marcar) await window.TablaImagen.marcar(c);
    return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/png"));
  }

  async function compartirDia(boton) {
    const estado = $("imagen-dia-estado");
    if (boton) boton.disabled = true;
    if (estado) estado.textContent = "";
    try {
      await V.pedir();
      const d = resumenDelDia();
      if (!d) { if (estado) estado.textContent = T().diaAntes; return; }
      const blob = await imagenDia(d);
      await compartirBlob(blob, "centroamericano-2026-" + d.dia + ".png", T().diaTexto(d.titulo) + " https://" + URL_PAGINA);
    } catch (e) {
      if (estado) estado.textContent = V.datos() ? T().imagenError : T().error;
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  /* ---------------- cara a cara ---------------- */
  // Dos jugadores lado a lado: sus datos, su partida si se enfrentaron y cada
  // ronda con lo que hizo y su puesto después (por puntos, como en «Sus rondas»).
  const etiqueta = (x) => nombreCompleto(x.j) + " · " + [x.j.fed, V.categoria(x.j.grupo)].filter(Boolean).join(" · ");
  function elegido(campo, todos, tx) {
    const q = campo.value.trim();
    if (!q) return { x: null };
    const exacto = todos.find((x) => etiqueta(x) === q);
    if (exacto) return { x: exacto };
    const palabras = V.plano(q).split(" ").filter(Boolean);
    const hallados = todos.filter((x) => palabras.every((p) => V.plano(x.j.nombre).includes(p)));
    if (hallados.length === 1) return { x: hallados[0] };
    return { x: null, aviso: hallados.length ? tx.caraVarios(hallados.length) : tx.caraNadie };
  }
  function pintarCaraACara() {
    const caja = $("cara-a-cara-contenido"), campoA = $("cara-a"), campoB = $("cara-b"), lista = $("cara-lista");
    if (!caja) return;
    const tx = T(), vx = V.textos();
    if (!V.datos()) { caja.replaceChildren(el("p", "", tx.cargando)); return; }
    const todos = V.jugadores();
    const firma = V.idioma() + ":" + todos.length;
    if (lista.dataset.firma !== firma) {
      lista.dataset.firma = firma;
      lista.replaceChildren(...todos.map((x) => { const o = document.createElement("option"); o.value = etiqueta(x); return o; }));
    }
    const a = elegido(campoA, todos, tx), b = elegido(campoB, todos, tx);
    caja.replaceChildren();
    if (!a.x || !b.x) { caja.appendChild(el("p", "font-semibold", a.aviso || b.aviso || tx.caraElige)); return; }
    if (a.x.j === b.x.j) { caja.appendChild(el("p", "font-semibold", tx.caraMismo)); return; }
    const jugo = (x) => x.torneo.ronda > 0;
    // Dos fichas lado a lado (una debajo de la otra en el celular): una tabla
    // de tres columnas obligaba a correrla de lado y no se comparaba nada.
    const fichas = el("div", "cac-cara mt-2");
    [a.x, b.x].forEach((x) => {
      const rend = V.rendimiento(x);
      const ficha = el("section", "cac-podio");
      ficha.appendChild(el("h3", "", nombreCompleto(x.j)));
      const dl = el("dl", "cac-cara-datos");
      [[0, V.categoria(x.j.grupo)], [1, x.j.fed ? V.pais(x.j.fed) : "—"], [2, x.j.elo ? String(x.j.elo) : "—"],
        [3, jugo(x) && x.j._puestoGrupo ? x.j._puestoGrupo + " / " + x.j._deGrupo : "—"], [4, jugo(x) ? x.j.puntos || "0" : "—"],
        [5, rend ? String(rend.rp) : "—"]].forEach(([i, v]) => { dl.append(el("dt", "", tx.caraFilas[i]), el("dd", "", v)); });
      ficha.appendChild(dl);
      fichas.appendChild(ficha);
    });
    caja.appendChild(fichas);
    // La partida entre los dos (si están en la misma categoría del mismo torneo).
    const mismaCategoria = a.x.torneo === b.x.torneo && a.x.j.grupo === b.x.j.grupo;
    const entreEllos = mismaCategoria ? V.rondasDe(a.x).find((o) => o.rival === b.x.j) : null;
    const color = (o) => (o.color === "blancas" ? vx.blancas : o.color === "negras" ? vx.negras : "");
    const frase = !mismaCategoria ? tx.caraDistintas : !entreEllos ? tx.caraNoJugaron
      : entreEllos.puntos === null ? tx.caraJuegan(entreEllos.ronda, nombreCompleto(a.x.j), color(entreEllos), nombreCompleto(b.x.j))
      : tx.caraJugaron(entreEllos.ronda, nombreCompleto(a.x.j), color(entreEllos), entreEllos.puntos, nombreCompleto(b.x.j));
    caja.appendChild(el("p", "mt-4 font-bold", frase));
    // Ronda a ronda: cada ronda con una línea por jugador (su apellido adelante).
    const rondasA = V.rondasDe(a.x), rondasB = V.rondasDe(b.x);
    const puestosA = V.puestosDe(a.x), puestosB = V.puestosDe(b.x);
    const n = Math.max(0, ...rondasA.map((o) => o.ronda), ...rondasB.map((o) => o.ronda));
    if (!n) return;
    const linea = (x, rondas, puestos, r) => {
      const o = rondas.find((y) => y.ronda === r);
      const quien = String(x.j.nombre).split(",")[0] + ": ";
      if (!o) return quien + "—";
      const q = V.queHizo(o, vx);
      const p = puestos.find((y) => y.ronda === r);
      return quien + q.que + (q.rival ? " " + q.rival : "") + (p ? " · " + V.puestoTexto(p) : "");
    };
    const ol = el("ol", "cac-cara-rondas mt-3");
    for (let r = 1; r <= n; r++) {
      const li = el("li", "");
      li.appendChild(el("p", "font-bold", tx.caraRonda + " " + r));
      const ul = el("ul", "");
      ul.append(el("li", "", linea(a.x, rondasA, puestosA, r)), el("li", "", linea(b.x, rondasB, puestosB, r)));
      li.appendChild(ul);
      ol.appendChild(li);
    }
    caja.appendChild(ol);
  }

  /* ---------------- el diploma ---------------- */
  // Un A4 apaisado a 200 puntos por pulgada (2339 × 1654), con la clasificación
  // final de chess-results: el puesto, los puntos y la categoría. Con la cara
  // de las bases (la misma de la portada de la página): el morado degradado
  // (#40478F a #5A5FA3), las hojas en las esquinas, la letra blanca en
  // mayúsculas con su sombra y la píldora roja con el evento. Al podio le dice
  // el lugar y la medalla (escrita, no solo el color del círculo). Contraste
  // medido: blanco sobre #40478F 8,35 y sobre #5A5FA3 5,83 (el más claro del
  // degradado), blanco sobre el rojo #CE1328 5,6; el número de la medalla,
  // en medalla(). El evento, el lugar, el dibujo y los colores los puede cambiar otra
  // página (window.TorneoPagina.diploma). Lleva la marca de agua de Ajedrez Integral.
  // Cada metal en tres tonos: el brillo, el color y el borde. El número va en
  // #1E2453 sobre el tono del medio: 8,0 en el oro, 9,1 en la plata y 4,4 en el
  // bronce (letra grande: pide 3).
  const MEDALLAS = [["#fff3b0", "#e0b43a", "#8f6a10"], ["#ffffff", "#c4c6cc", "#6f727a"], ["#f6d0a8", "#c27a3e", "#6e3d1a"]];
  // La medalla con su corona de laureles (la opción B que eligió el dueño): el
  // disco con su brillo de metal, un anillo hundido, el número en relieve, dos
  // ramas de laurel alrededor y una estrella del mismo metal arriba. Los
  // laureles son adorno: ningún dato va encima de ellos.
  const LAURELES = ["#7fbf6a", "#4e9a43"];
  function medalla(ctx, x, y, r, p, letra) {
    const [luz, color, borde] = MEDALLAS[p - 1];
    // Las dos ramas: ocho hojas por lado, de abajo hacia arriba.
    [-1, 1].forEach((lado) => {
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 2 + lado * (0.35 + i * 0.32), rr = r * 1.39;
        ctx.save(); ctx.translate(x + rr * Math.cos(a), y + rr * Math.sin(a)); ctx.rotate(a + lado * 1.2);
        ctx.fillStyle = LAURELES[i % 2]; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.28, r * 0.107, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    });
    // La sombra y el disco con su brillo arriba a la izquierda.
    ctx.fillStyle = "rgba(0, 0, 0, 0.22)"; ctx.beginPath(); ctx.arc(x + 5, y + 8, r, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, luz); g.addColorStop(0.55, color); g.addColorStop(1, borde);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = borde; ctx.stroke();
    // El anillo de adentro, con el metal al revés (hundido).
    const g2 = ctx.createRadialGradient(x + r * 0.25, y + r * 0.3, r * 0.05, x, y, r * 0.74);
    g2.addColorStop(0, luz); g2.addColorStop(1, color);
    ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(x, y, r * 0.74, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = borde; ctx.stroke();
    // La estrella de arriba, del mismo metal.
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.15 : r * 0.37;
      ctx.lineTo(x + rr * Math.cos(a), y - r * 1.52 + rr * Math.sin(a));
    }
    ctx.closePath(); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = borde; ctx.stroke();
    // El número en relieve: una luz corrida hacia arriba y el número encima.
    ctx.textAlign = "center";
    ctx.font = "800 " + Math.round(r * 1.05) + "px " + letra;
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)"; ctx.fillText(String(p), x - 2, y + r * 0.36 - 3);
    ctx.fillStyle = "#1e2453"; ctx.fillText(String(p), x, y + r * 0.36);
  }
  // chess-results escribe «Apellidos, Nombre»; en el diploma va al derecho,
  // con el título adelante: «WIM Sofia Mayorga Araya».
  function nombreAlDerecho(j) {
    const partes = String(j.nombre || "").split(",").map((t) => t.trim()).filter(Boolean);
    const nombre = partes.length === 2 ? partes[1] + " " + partes[0] : partes.join(" ");
    return (j.titulo ? j.titulo + " " : "") + nombre;
  }
  const NOMBRE_AI = "Ajedrez Integral";
  async function diploma(x) {
    const tx = T();
    const D = Object.assign({
      evento: tx.dipEvento, lugar: tx.dipLugar, fondo: ["#40478f", "#5a5fa3"], pildora: "#ce1328",
      dibujo: "img/centroamericano-2026/mascota-trofeo.png", hojas: "img/centroamericano-2026/hojas.png",
      sombra: "rgba(30, 36, 83, 0.45)", marco: null, escudo: null, escudoDerecha: null,
    }, CONFIG.diploma || {});
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const letra = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const W = 2339, H = 1654, cx = W / 2;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    // El morado de las bases, en diagonal (165°, como la portada).
    const fondo = ctx.createLinearGradient(W * 0.37, 0, W * 0.63, H);
    fondo.addColorStop(0, D.fondo[0]); fondo.addColorStop(1, D.fondo[1]);
    ctx.fillStyle = fondo; ctx.fillRect(0, 0, W, H);
    // Las hojas en las cuatro esquinas, tenues como en la portada.
    const hojas = D.hojas ? await cargarImagen(D.hojas) : null;
    if (hojas) {
      const ah = 560, alh = Math.round((ah * hojas.height) / hojas.width);
      ctx.save(); ctx.globalAlpha = 0.55;
      [[1, 1, 0, 0], [-1, 1, W, 0], [1, -1, 0, H], [-1, -1, W, H]].forEach(([sx, sy, tx0, ty0]) => {
        ctx.save(); ctx.translate(tx0, ty0); ctx.scale(sx, sy); ctx.drawImage(hojas, -8, -8, ah, alh); ctx.restore();
      });
      ctx.restore();
    }
    // El marco de otra página (en Tacho Chess 2, las franjas roja y blanca del afiche).
    if (D.marco) D.marco.forEach(([color, grosor, margen]) => {
      ctx.lineWidth = grosor; ctx.strokeStyle = color; ctx.beginPath(); ctx.roundRect(margen, margen, W - 2 * margen, H - 2 * margen, 36); ctx.stroke();
    });
    // El escudo de quien organiza, arriba a la izquierda (redondo, sobre blanco).
    const escudo = D.escudo ? await cargarImagen(D.escudo) : null;
    if (escudo) {
      ctx.save(); ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(250, 250, 128, 0, Math.PI * 2); ctx.fill(); ctx.clip();
      ctx.drawImage(escudo, 130, 130, 240, 240); ctx.restore();
    }
    // Un segundo escudo, arriba a la derecha (en Pérez Zeledón, el del CCDR).
    const escudo2 = D.escudoDerecha ? await cargarImagen(D.escudoDerecha) : null;
    if (escudo2) {
      ctx.save(); ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(W - 250, 250, 128, 0, Math.PI * 2); ctx.fill(); ctx.clip();
      ctx.drawImage(escudo2, W - 370, 130, 240, 240); ctx.restore();
    }
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    // Letra blanca con la sombra de las bases (#1E2453 al 45 %, corrida hacia abajo).
    const conSombra = (pintar, corrida) => {
      ctx.save(); ctx.fillStyle = D.sombra; ctx.translate(0, corrida); pintar(); ctx.restore();
      ctx.fillStyle = "#ffffff"; pintar();
    };
    const centrado = (texto, y, fuente, ancho, corrida) => {
      ctx.font = fuente;
      let t = String(texto);
      while (ctx.measureText(t).width > (ancho || 1700) && t.length > 4) t = t.slice(0, -2).replace(/\s*\S*$/, "") + "…";
      conSombra(() => ctx.fillText(t, cx, y), corrida || 0);
    };
    // Arriba, el pizote del trofeo (o el dibujo de la página).
    const dibujo = D.dibujo ? await cargarImagen(D.dibujo) : null;
    if (dibujo) {
      const alto = 300, ancho = Math.round((alto * dibujo.width) / dibujo.height);
      ctx.drawImage(dibujo, cx - ancho / 2, 90, ancho, alto);
    }
    centrado(tx.dipTitulo.toUpperCase(), 560, "800 150px " + letra, 1700, 7);
    // La píldora roja con el nombre del evento, como «XXI CAMPEONATO» en las bases.
    ctx.font = "800 44px " + letra;
    const evento = D.evento.toUpperCase();
    const anchoP = Math.min(1800, ctx.measureText(evento).width + 90);
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)"; ctx.beginPath(); ctx.roundRect(cx - anchoP / 2, 615, anchoP, 82, 22); ctx.fill();
    ctx.fillStyle = D.pildora; ctx.beginPath(); ctx.roundRect(cx - anchoP / 2, 607, anchoP, 82, 22); ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.fillText(evento, cx, 664);
    const p = x.j._puestoGrupo || x.j.puesto, de = x.j._deGrupo || 0;
    const podio = p >= 1 && p <= 3;
    centrado(tx.dipOtorga.toUpperCase(), 800, "700 44px " + letra);
    // El nombre, en una línea: si no cabe, la letra se achica (nunca se corta).
    let tam = 120;
    const nombre = nombreAlDerecho(x.j).toUpperCase();
    ctx.font = "800 " + tam + "px " + letra;
    while (ctx.measureText(nombre).width > (podio ? 1440 : 1800) && tam > 60) { tam -= 4; ctx.font = "800 " + tam + "px " + letra; }
    conSombra(() => ctx.fillText(nombre, cx, 945), 6);
    // La medalla a cada lado del nombre, con el número del puesto.
    if (podio) [cx - 930, cx + 930].forEach((mx) => medalla(ctx, mx, 930, 92, p, letra));
    if (x.j.fed) centrado(V.pais(x.j.fed).toUpperCase(), 1030, "700 46px " + letra);
    const cat = V.conModalidad(V.categoria(x.j.grupo));
    centrado(podio ? tx.dipPodio(p, cat) : tx.dipParticipa(cat), 1150, "700 54px " + letra, 1700, 3);
    if (de) centrado(tx.dipDetalle(x.j.puntos || "0", x.torneo.ronda || x.torneo.rondas || 0, p, de), 1230, "600 42px " + letra);
    centrado(D.lugar, 1368, "600 34px " + letra, 1650);
    centrado(tx.dipPie + " · " + URL_PAGINA, 1432, "500 28px " + letra, 1500);
    // Abajo, el logo de Ajedrez Integral con su nombre, a la vista (pedido del
    // dueño: todo certificado de torneo lo lleva). La marca de agua sola no
    // alcanza: es oscura y sobre estos fondos casi no se ve. Blanco sobre el
    // fondo, ya medido arriba; el nombre va escrito, no solo el dibujo.
    const logoAI = await cargarImagen("img/logo-marca.png");
    ctx.textAlign = "start"; ctx.font = "800 44px " + letra;
    const altoAI = 70, anchoAI = logoAI ? Math.round((altoAI * logoAI.width) / logoAI.height) : 0, sepAI = logoAI ? 20 : 0;
    const xAI = cx - (anchoAI + sepAI + ctx.measureText(NOMBRE_AI).width) / 2;
    if (logoAI) ctx.drawImage(logoAI, xAI, 1476, anchoAI, altoAI);
    conSombra(() => ctx.fillText(NOMBRE_AI, xAI + anchoAI + sepAI, 1527), 3);
    if (window.TablaImagen && window.TablaImagen.marcar) await window.TablaImagen.marcar(c);
    return c;
  }


  // El diploma en las dos formas: la imagen (para WhatsApp, con el menú de
  // compartir del celular) y el PDF de una página para imprimir
  // (ReportePDF.deImagen, la misma copia de los PDF del sitio).
  async function descargarDiploma(x, formato, boton) {
    const tx = T();
    if (boton) boton.disabled = true;
    try {
      const c = await diploma(x);
      const archivo = CARA.archivo + "-certificado-" + V.plano(x.j.nombre).replace(/ /g, "-");
      if (formato === "pdf") {
        const jpeg = await new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/jpeg", 0.92));
        const blob = window.ReportePDF.deImagen({ jpeg: new Uint8Array(await jpeg.arrayBuffer()), ancho: c.width, alto: c.height,
          horizontal: true, titulo: tx.dipTitulo + " · " + nombreAlDerecho(x.j), autor: "Ajedrez Integral" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = archivo + ".pdf";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        anunciar(tx.dipListo);
      } else {
        const png = await new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/png"));
        await compartirBlob(png, archivo + ".png", tx.dipCompartir(nombreAlDerecho(x.j)) + " https://" + URL_PAGINA);
      }
    } catch (e) {
      anunciar(tx.imagenError);
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  // Todos los diplomas de un país en un PDF, una hoja por jugador, para el
  // jefe de la delegación: los de las categorías que ya terminaron, en el
  // orden de «Mi delegación» (de la categoría menor a la mayor, por puesto).
  // Cada uno es el mismo diploma(x) de arriba, con su marca de agua.
  const terminoTorneo = (t) => t.terminado || (t.rondas && t.ronda >= t.rondas);
  const conDiploma = (fed) => V.jugadores().filter((x) => x.j.fed === fed && terminoTorneo(x.torneo))
    .sort((a, b) => V.ordenGrupo(a.j.grupo) - V.ordenGrupo(b.j.grupo) || a.j.puesto - b.j.puesto);
  async function diplomasDelegacion(fed, boton, estado) {
    const tx = T();
    if (boton) boton.disabled = true;
    if (estado) estado.textContent = "";
    try {
      await V.pedir();
      const suyos = conDiploma(fed);
      if (!suyos.length) { if (estado) estado.textContent = tx.dipNinguno; return; }
      const paginas = [];
      for (const x of suyos) {
        if (estado) estado.textContent = tx.dipArmando(paginas.length + 1, suyos.length);
        const c = await diploma(x);
        const jpeg = await new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/jpeg", 0.88));
        paginas.push({ jpeg: new Uint8Array(await jpeg.arrayBuffer()), ancho: c.width, alto: c.height });
      }
      const blob = window.ReportePDF.deImagen({ paginas, horizontal: true, titulo: tx.dipTodosTitulo(V.pais(fed)), autor: "Ajedrez Integral" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = CARA.archivo + "-" + fed.toLowerCase() + "-certificados.pdf";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      if (estado) estado.textContent = tx.dipTodosListo(paginas.length);
    } catch (e) {
      if (estado) estado.textContent = V.datos() ? tx.imagenError : tx.error;
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  /* ---------------- la hoja de la delegación (PDF) ---------------- */
  // Lo que el entrenador lleva en la mano en la sala: todos sus jugadores en la
  // ronda emparejada, por categoría, con mesa, color, rival y resultado. Es el
  // documento neutral de js/reporte-pdf.js (una sola copia), que le pone la
  // marca de agua de Ajedrez Integral (js/marca-agua.js).
  function documentoDelegacion(fed) {
    const tx = T();
    const suyos = V.jugadores().filter((x) => x.j.fed === fed);
    const ronda = Math.max(0, ...suyos.map((x) => x.ronda || 0));
    const porGrupo = {};
    suyos.forEach((x) => { (porGrupo[x.j.grupo || "—"] = porGrupo[x.j.grupo || "—"] || []).push(x); });
    const bloques = [{ tipo: "parrafo", texto: tx.pdfResumen(suyos.length, ronda) }];
    Object.keys(porGrupo).sort((a, b) => V.ordenGrupo(a) - V.ordenGrupo(b) || a.localeCompare(b)).forEach((g) => {
      bloques.push({ tipo: "titulo", texto: V.categoria(g) });
      const filas = porGrupo[g].sort((a, b) => a.j.puesto - b.j.puesto).map((x) => {
        const p = x.partida;
        const jugo = x.torneo.ronda > 0;
        let rival = tx.pdfNoAparece, mesa = "—", color = "—", res = "";
        if (p && !p.rival) rival = tx.proyBye;
        else if (p) {
          mesa = String(p.mesa);
          color = p.color === "blancas" ? tx.proyBlancas : tx.proyNegras;
          rival = V.rivalTexto(x.rivalDe(p.rival.no) || p.rival);
          res = /\d|½/.test(String(p.resultado || "")) ? String(p.resultado) : "";
        }
        return [mesa, nombreCompleto(x.j), jugo ? x.j.puntos || "0" : "—", color, rival, res];
      });
      // En una A4 de pie no caben más columnas sin cortar el nombre del rival,
      // que es lo que el entrenador busca en la sala.
      bloques.push({ tipo: "tabla", encabezados: [tx.pdfColMesa, tx.colJugador, tx.pdfColPts, tx.pdfColColor, tx.pdfColRival, tx.pdfColRes],
        filas, anchos: [8, 26, 6, 10, 42, 8] });
    });
    const leido = V.cuandoSeLeyo().trim().replace(/\.+$/, ".");
    bloques.push({ tipo: "nota", texto: tx.pdfNota(leido) });
    return { titulo: tx.pdfTitulo(V.pais(fed), ronda), subtitulo: tx.pdfSub, autor: "Ajedrez Integral", color: "#40478f",
      pie: tx.pdfPie, pagina: tx.pdfPagina, bloques, ronda };
  }

  // El informe de la delegación para su federación: cómo le fue a cada
  // jugador (puesto en su categoría, puntos, rendimiento, Elo y lo que hizo
  // con cada color) y el país entero (puntos, medallas, colores y Elo).
  // Provisional hasta que terminan todas las categorías donde juega.
  function documentoInforme(fed) {
    const tx = T(), vx = V.textos();
    const suyos = V.jugadores().filter((x) => x.j.fed === fed);
    const termino = (tor) => tor.terminado || (tor.rondas && tor.ronda >= tor.rondas);
    const final = suyos.length > 0 && suyos.every((x) => termino(x.torneo));
    const ronda = Math.max(0, ...suyos.map((x) => x.torneo.ronda || 0));
    let pts = 0, de = 0, sumaElo = 0, conElo = 0;
    const medallas = [0, 0, 0];
    const todas = [];
    const porGrupo = {};
    suyos.forEach((x) => { (porGrupo[x.j.grupo || "—"] = porGrupo[x.j.grupo || "—"] || []).push(x); });
    const filas = [];
    Object.keys(porGrupo).sort((a, b) => V.ordenGrupo(a) - V.ordenGrupo(b) || a.localeCompare(b)).forEach((g) => {
      porGrupo[g].sort((a, b) => a.j.puesto - b.j.puesto).forEach((x) => {
        const rondas = V.rondasDe(x);
        todas.push(...rondas);
        rondas.forEach((o) => { if (o.puntos !== null) { pts += o.puntos; de += 1; } });
        const c = V.porColor(rondas), rend = V.rendimiento(x), elo = V.eloDe(x);
        if (elo) { sumaElo += elo.cambio; conElo++; }
        const lugar = x.torneo.ronda > 0 ? x.j._puestoGrupo : 0;
        if (lugar >= 1 && lugar <= 3) medallas[lugar - 1]++;
        filas.push([V.categoria(g), nombreCompleto(x.j), x.torneo.ronda > 0 ? x.j.puntos || "0" : "—",
          lugar ? lugar + ({ en: "", fr: lugar === 1 ? "er" : "e" }[V.idioma()] ?? ".º") + (lugar <= 3 ? " · " + tx.infMedalla[lugar - 1] : "") : "—",
          rend ? String(rend.rp) : "—", elo ? V.textoElo(elo.cambio) : "—",
          c.blancas.n ? V.fmtPuntos(c.blancas.pts) + "/" + c.blancas.n : "—", c.negras.n ? V.fmtPuntos(c.negras.pts) + "/" + c.negras.n : "—"]);
      });
    });
    const bloques = [
      { tipo: "parrafo", texto: tx.infEstado(final, ronda) },
      { tipo: "parrafo", texto: tx.infResumen(suyos.length, V.fmtPuntos(pts), de) },
      { tipo: "parrafo", texto: tx.infMedallas(medallas[0], medallas[1], medallas[2], final) },
    ];
    const colores = V.porColor(todas);
    if (colores.blancas.n || colores.negras.n) bloques.push({ tipo: "parrafo", texto: vx.coloresPais(colores) });
    if (conElo) bloques.push({ tipo: "parrafo", texto: tx.infElo(V.textoElo(Math.round(sumaElo * 10) / 10), conElo) });
    bloques.push({ tipo: "tabla", encabezados: [tx.infColCat, tx.colJugador, tx.pdfColPts, tx.infColPuesto, tx.infColRp, tx.infColElo, tx.infColBlancas, tx.infColNegras],
      filas, anchos: [19, 27, 6, 11, 8, 8, 10, 11] });
    const leido = V.cuandoSeLeyo().trim().replace(/\.+$/, ".");
    bloques.push({ tipo: "nota", texto: tx.pdfNota(leido) });
    return { titulo: tx.infTitulo(V.pais(fed)), subtitulo: tx.infSub, autor: "Ajedrez Integral", color: "#40478f",
      pie: tx.pdfPie, pagina: tx.pdfPagina, bloques, final, ronda };
  }

  async function informeDelegacion(fed, boton, estado) {
    const tx = T();
    if (boton) boton.disabled = true;
    if (estado) estado.textContent = "";
    try {
      await V.pedir();
      const d = documentoInforme(fed);
      const blob = await window.ReportePDF.generar(d);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "centroamericano-2026-" + fed.toLowerCase() + "-informe" + (d.final ? "-final" : "-ronda-" + d.ronda) + ".pdf";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      if (estado) estado.textContent = tx.infLista;
    } catch (e) {
      if (estado) estado.textContent = V.datos() ? tx.pdfError : tx.error;
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  async function hojaDelegacion(fed, boton, estado) {
    const tx = T();
    if (boton) boton.disabled = true;
    if (estado) estado.textContent = "";
    try {
      await V.pedir();
      const d = documentoDelegacion(fed);
      const blob = await window.ReportePDF.generar(d);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "centroamericano-2026-" + fed.toLowerCase() + (d.ronda ? "-ronda-" + d.ronda : "") + ".pdf";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      if (estado) estado.textContent = tx.pdfLista;
    } catch (e) {
      if (estado) estado.textContent = V.datos() ? tx.pdfError : tx.error;
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  /* ---------------- arranque ---------------- */
  const botonDia = $("imagen-dia");
  if (botonDia) {
    const rotular = () => {
      const emoji = el("span", "", "📸 ");
      emoji.setAttribute("aria-hidden", "true");
      botonDia.replaceChildren(emoji, document.createTextNode(T().diaBoton));
    };
    rotular();
    document.addEventListener("cac-idioma", rotular);
    botonDia.addEventListener("click", () => compartirDia(botonDia));
  }
  /* ---------------- «El festival en números» ----------------
     Para la prensa y el cierre: cuántos juegan, cuántas partidas, cómo les fue
     a las blancas, la sorpresa más grande (la misma de «Sorpresas»), la mejor
     remontada (de su peor puesto a su puesto de hoy, con el puesto por puntos
     del cuadro cruzado, V.puestosDe) y el país con más medallas. Todo con los
     datos que ya están: nada se pide aparte. Ver «El festival en números». */
  const pct = (n, de) => (de ? Math.round((100 * n) / de) : 0).toLocaleString(T().locale) + " %";
  function numerosDelFestival() {
    const tx = T();
    const todos = V.jugadores();
    const ronda = Math.max(0, ...todos.flatMap((x) => V.rondasDe(x).filter((o) => o.puntos !== null).map((o) => o.ronda)));
    if (!ronda) return null;
    const termino = (t) => t.terminado || (t.rondas && t.ronda >= t.rondas);
    const final = todos.length > 0 && todos.every((x) => termino(x.torneo));
    // Cada partida una vez: desde las blancas.
    let partidas = 0, blancas = 0, negras = 0, tablas = 0;
    todos.forEach((x) => V.rondasDe(x).forEach((o) => {
      if (o.bye || o.incomparecencia || o.puntos === null || o.color !== "blancas") return;
      partidas++;
      if (o.puntos === 1) blancas++; else if (o.puntos === 0.5) tablas++; else negras++;
    }));
    const s = sorpresas()[0];
    // La mejor remontada: la mayor subida desde su peor puesto (antes de la
    // última ronda) hasta el de hoy; empatados, el que quedó más arriba.
    let mejor = null;
    todos.forEach((x) => {
      const ps = V.puestosDe(x);
      if (ps.length < 2) return;
      const ultimo = ps[ps.length - 1];
      const peor = ps.slice(0, -1).reduce((a, p) => (p.desde > a.desde ? p : a));
      const sube = peor.desde - ultimo.desde;
      if (sube < 2) return;
      if (!mejor || sube > mejor.sube || (sube === mejor.sube && ultimo.desde < mejor.ultimo.desde)) mejor = { x, peor, ultimo, sube };
    });
    // Las medallas: los tres primeros de cada categoría, por país.
    const porGrupo = {};
    todos.forEach((x) => { (porGrupo[x.j.grupo || "—"] = porGrupo[x.j.grupo || "—"] || []).push(x); });
    const medallas = {};
    Object.values(porGrupo).forEach((lista) => lista.slice().sort((a, b) => a.j.puesto - b.j.puesto).slice(0, 3).forEach((x, i) => {
      const f = x.j.fed || "—";
      (medallas[f] = medallas[f] || [0, 0, 0])[i]++;
    }));
    const top = Object.entries(medallas).sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1] || b[1][2] - a[1][2] || a[0].localeCompare(b[0]))[0];
    return {
      ronda, final,
      cifras: [[todos.length, tx.numJugadores], [new Set(todos.map((x) => x.j.fed).filter(Boolean)).size, tx.numPaises],
        [new Set(todos.map((x) => x.j.grupo).filter(Boolean)).size, tx.numCategorias], [partidas, tx.numPartidas]],
      colores: partidas ? tx.numColores(pct(blancas, partidas), pct(tablas, partidas), pct(negras, partidas)) : "",
      sorpresa: s ? lineaSorpresa(s, tx) : tx.numNinguna,
      remontada: mejor ? tx.remontada(nombreCompleto(mejor.x.j) + (mejor.x.j.fed ? " (" + mejor.x.j.fed + ")" : ""), V.categoria(mejor.x.j.grupo),
        V.puestoTexto(mejor.peor), mejor.peor.ronda, V.puestoTexto(mejor.ultimo)) : tx.numNinguna,
      medallas: top ? tx.medallas(V.pais(top[0]), top[1][0], top[1][1], top[1][2], final) : tx.numNinguna,
    };
  }
  function pintarNumeros() {
    const caja = $("numeros-contenido");
    if (!caja) return;
    const tx = T();
    if (!V.datos()) { caja.replaceChildren(el("p", "", tx.cargando)); return; }
    const n = numerosDelFestival();
    caja.replaceChildren();
    if (!n) { caja.appendChild(el("p", "font-semibold", tx.numAntes)); return; }
    caja.appendChild(el("p", "text-sm text-brand-600 dark:text-brand-300", tx.numEstado(n.final, n.ronda)));
    const cifras = el("dl", "cac-numeros");
    n.cifras.forEach(([valor, que]) => {
      const d = el("div", "cac-numero");
      d.append(el("dt", "", que), el("dd", "", Number(valor).toLocaleString(tx.locale)));
      cifras.appendChild(d);
    });
    caja.appendChild(cifras);
    if (n.colores) caja.appendChild(el("p", "mt-3 font-semibold", n.colores));
    [[tx.numSorpresa, n.sorpresa], [tx.numRemontada, n.remontada], [tx.numMedallas, n.medallas]].forEach(([t, v]) => {
      caja.appendChild(el("h3", "mt-5 font-bold text-lg", t));
      caja.appendChild(el("p", "mt-1", v));
    });
    const boton = el("button", "cac-boton mt-5", "");
    boton.type = "button";
    boton.id = "numeros-imagen";
    const ico = el("span", "", "📸 ");
    ico.setAttribute("aria-hidden", "true");
    boton.append(ico, document.createTextNode(tx.numBoton));
    const estado = el("p", "mt-2 text-sm font-semibold");
    estado.setAttribute("role", "status");
    boton.addEventListener("click", () => compartirNumeros(boton, estado));
    caja.append(boton, estado);
  }
  async function imagenNumeros(n) {
    const tx = T();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const letra = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const medir = document.createElement("canvas").getContext("2d");
    medir.font = "500 32px " + letra;
    const bloques = [[tx.numSorpresa, n.sorpresa], [tx.numRemontada, n.remontada], [tx.numMedallas, n.medallas]].map(([t, v]) => [t, renglones(medir, v, 960, 3)]);
    const colores = n.colores ? renglones(medir, n.colores, 960, 2) : [];
    const alto = 330 + 2 * 170 + colores.length * 44 + 40 + bloques.reduce((a, [, l]) => a + 70 + l.length * 42 + 30, 0) + 150;
    const c = document.createElement("canvas");
    c.width = 1080; c.height = alto;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 1080, alto);
    ctx.fillStyle = "#40478f"; ctx.fillRect(0, 0, 1080, 230);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 60px " + letra;
    ctx.fillText(renglones(ctx, tx.numTitulo, 760, 1)[0], 60, 115);
    ctx.font = "600 32px " + letra;
    ctx.fillText(renglones(ctx, tx.imgResumenSub + " · " + tx.numEstado(n.final, n.ronda).split(":")[0], 760, 1)[0], 60, 175);
    const mascota = await cargarImagen("img/centroamericano-2026/mascota.jpg");
    if (mascota) {
      ctx.save(); ctx.beginPath(); ctx.arc(950, 115, 90, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
      const lado = Math.min(mascota.width, mascota.height);
      ctx.drawImage(mascota, (mascota.width - lado) / 2, (mascota.height - lado) / 2, lado, lado, 860, 25, 180, 180);
      ctx.restore();
      ctx.lineWidth = 6; ctx.strokeStyle = "#ffffff"; ctx.beginPath(); ctx.arc(950, 115, 90, 0, Math.PI * 2); ctx.stroke();
    }
    // Las cuatro cifras, de a dos.
    n.cifras.forEach(([valor, que], i) => {
      const x = 60 + (i % 2) * 490, y = 290 + Math.floor(i / 2) * 170;
      ctx.fillStyle = "#eef0fb"; ctx.fillRect(x, y, 470, 150);
      ctx.fillStyle = "#1e2453"; ctx.font = "800 72px " + letra;
      ctx.fillText(Number(valor).toLocaleString(tx.locale), x + 30, y + 85);
      ctx.fillStyle = "#40478f"; ctx.font = "700 30px " + letra;
      ctx.fillText(que, x + 30, y + 128);
    });
    let y = 290 + 2 * 170 + 30;
    ctx.fillStyle = "#1f2937"; ctx.font = "600 32px " + letra;
    colores.forEach((l) => { ctx.fillText(l, 60, y); y += 44; });
    y += 30;
    bloques.forEach(([t, lineas]) => {
      ctx.fillStyle = "#ce1328"; ctx.font = "800 38px " + letra;
      ctx.fillText(t, 60, y); y += 52;
      ctx.fillStyle = "#1f2937"; ctx.font = "500 32px " + letra;
      lineas.forEach((l) => { ctx.fillText(l, 60, y); y += 42; });
      y += 30;
    });
    ctx.fillStyle = "#40478f"; ctx.font = "700 32px " + letra;
    ctx.fillText(URL_PAGINA, 60, alto - 70);
    [["#1e4c8a", alto - 40], ["#ffffff", alto - 30], ["#ce1328", alto - 22], ["#ffffff", alto - 14], ["#1e4c8a", alto - 8]].forEach(([color, yy], i, arr) => {
      ctx.fillStyle = color; ctx.fillRect(0, yy, 1080, (arr[i + 1] ? arr[i + 1][1] : alto) - yy);
    });
    if (window.TablaImagen && window.TablaImagen.marcar) await window.TablaImagen.marcar(c);
    return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/png"));
  }
  // La Copa de naciones en imagen (js/centroamericano-vivo.js la calcula): el
  // podio de los tres países y los que siguen, con la marca de agua de Ajedrez
  // Integral. filas: [{fed, puntos, lugares}], final: si ya terminaron todas.
  async function imagenCopa(filas, final, ronda) {
    const tx = T(), tv = V.textos();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const letra = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const resto = filas.slice(3, 10);
    const alto = 1080 + Math.max(0, resto.length - 4) * 52;
    const c = document.createElement("canvas");
    c.width = 1080; c.height = alto;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 1080, alto);
    ctx.fillStyle = "#40478f"; ctx.fillRect(0, 0, 1080, 230);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 64px " + letra;
    ctx.fillText("🏆 " + tv.copa, 60, 100);
    ctx.font = "600 30px " + letra;
    ctx.fillText(renglones(ctx, tx.imgResumenSub, 760, 1)[0], 60, 155);
    ctx.fillText(renglones(ctx, final ? tv.podioFinal : tv.podioProvisional(ronda), 760, 1)[0], 60, 197);
    const mascota = await cargarImagen("img/centroamericano-2026/mascota.jpg");
    if (mascota) {
      ctx.save(); ctx.beginPath(); ctx.arc(950, 115, 90, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
      const lado = Math.min(mascota.width, mascota.height);
      ctx.drawImage(mascota, (mascota.width - lado) / 2, (mascota.height - lado) / 2, lado, lado, 860, 25, 180, 180);
      ctx.restore();
      ctx.lineWidth = 6; ctx.strokeStyle = "#ffffff"; ctx.beginPath(); ctx.arc(950, 115, 90, 0, Math.PI * 2); ctx.stroke();
    }
    // El podio: el 2.° a la izquierda, el 1.° en el medio y más alto, el 3.° a la derecha.
    const base = 735, ancho = 300;
    [[1, 60, 230], [0, 390, 300], [2, 720, 180]].forEach(([i, x, h]) => {
      const f = filas[i];
      if (!f) return;
      ctx.fillStyle = i === 0 ? "#fdf3dc" : "#eef0fb"; ctx.fillRect(x, base - h, ancho, h);
      ctx.lineWidth = i === 0 ? 6 : 2; ctx.strokeStyle = i === 0 ? "#b7791f" : "#c9cbee"; ctx.strokeRect(x, base - h, ancho, h);
      ctx.textAlign = "center";
      ctx.fillStyle = "#1e2453"; ctx.font = "800 90px " + letra;
      ctx.fillText(String(i + 1), x + ancho / 2, base - h + 100);
      ctx.font = "800 40px " + letra;
      const nombre = renglones(ctx, V.pais(f.fed), ancho - 30, 2);
      nombre.forEach((l, k) => ctx.fillText(l, x + ancho / 2, base - h - 30 - (nombre.length - 1 - k) * 46 - 64));
      ctx.fillStyle = "#40478f"; ctx.font = "700 36px " + letra;
      ctx.fillText(tv.copaPuntos(f.puntos), x + ancho / 2, base - h - 34);
      ctx.textAlign = "left";
    });
    // Los que siguen.
    let y = base + 80;
    ctx.fillStyle = "#1f2937"; ctx.font = "600 34px " + letra;
    resto.forEach((f, k) => {
      ctx.fillText((k + 4) + ". " + V.pais(f.fed), 60, y);
      ctx.textAlign = "right"; ctx.fillText(tv.copaPuntos(f.puntos), 1020, y); ctx.textAlign = "left";
      y += 52;
    });
    ctx.fillStyle = "#40478f"; ctx.font = "700 32px " + letra;
    ctx.fillText(URL_PAGINA, 60, alto - 70);
    [["#1e4c8a", alto - 40], ["#ffffff", alto - 30], ["#ce1328", alto - 22], ["#ffffff", alto - 14], ["#1e4c8a", alto - 8]].forEach(([color, yy], i, arr) => {
      ctx.fillStyle = color; ctx.fillRect(0, yy, 1080, (arr[i + 1] ? arr[i + 1][1] : alto) - yy);
    });
    if (window.TablaImagen && window.TablaImagen.marcar) await window.TablaImagen.marcar(c);
    return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/png"));
  }
  async function compartirCopa(filas, final, ronda, boton, estado) {
    if (boton) boton.disabled = true;
    if (estado) estado.textContent = "";
    try {
      const blob = await imagenCopa(filas, final, ronda);
      await compartirBlob(blob, "centroamericano-2026-copa-de-naciones" + (final ? "" : "-ronda-" + ronda) + ".png", V.textos().copa + " · https://" + URL_PAGINA);
    } catch (e) {
      if (estado) estado.textContent = T().imagenError;
    } finally {
      if (boton) boton.disabled = false;
    }
  }
  async function compartirNumeros(boton, estado) {
    if (boton) boton.disabled = true;
    if (estado) estado.textContent = "";
    try {
      await V.pedir();
      const n = numerosDelFestival();
      if (!n) { if (estado) estado.textContent = T().numAntes; return; }
      const blob = await imagenNumeros(n);
      await compartirBlob(blob, "centroamericano-2026-en-numeros" + (n.final ? "" : "-ronda-" + n.ronda) + ".png", T().numTexto + " https://" + URL_PAGINA);
    } catch (e) {
      if (estado) estado.textContent = V.datos() ? T().imagenError : T().error;
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  /* ---------------- «Resultados en vivo»: una categoría, un torneo ----------------
     Con el torneo partido en uno por categoría, la ficha abre primero esta
     ventana: cada edad en su fila, Absoluto y Femenino lado a lado, y cada
     botón abre su torneo de chess-results encima (a[data-ventana]), sin salir
     del sitio. Con un solo torneo, la ficha lo abre directo como siempre. Ver
     «Un torneo por categoría» en docs/decisiones/juegos-y-torneos.md. */
  // La portada del torneo en chess-results (la función manda la de la clasificación).
  const portadaCR = (tor) => String(tor.url || "").replace(/&art=1$/, "");
  const porCategoria = () => ((V.datos() || { torneos: [] }).torneos || []).filter((tor) => tor.categoria);
  function botonTorneo(tor, texto, nombre) {
    // En la página del Centroamericano, la categoría se abre en su ventana
    // propia; en las otras (sin #categoria), su torneo de chess-results.
    if ($("categoria") && tor.categoria) {
      const b = el("button", "cac-categoria", texto);
      b.type = "button";
      if (nombre !== texto) b.setAttribute("aria-label", nombre);
      b.dataset.categoria = tor.categoria;
      b.addEventListener("click", () => abrirCategoria(tor.categoria, b));
      return b;
    }
    const a = el("a", "cac-categoria", texto);
    a.href = portadaCR(tor);
    a.target = "_blank";
    a.rel = "noopener";
    a.dataset.ventana = T().resVentana(nombre);
    if (nombre !== texto) a.setAttribute("aria-label", nombre);
    return a;
  }
  function pintarResultados() {
    const caja = $("resultados-contenido");
    if (!caja) return;
    const tx = T(), d = V.datos();
    if (!d) { caja.replaceChildren(el("p", "", tx.cargando)); return; }
    caja.replaceChildren();
    const cats = porCategoria();
    if (!cats.length) {
      caja.appendChild(el("p", "", tx.resUno));
      (d.torneos || []).slice(0, 1).forEach((tor) => {
        const a = botonTorneo(tor, tx.resVer, tx.resVer);
        a.classList.add("cac-categoria-sola");
        caja.appendChild(a);
      });
      return;
    }
    caja.appendChild(el("p", "", $("categoria") ? tx.catElige : tx.resElige));
    const edades = [...new Set(cats.map((tor) => Number(tor.categoria.match(/\d+/)[0])))].sort((a, b) => a - b);
    const ul = el("ul", "cac-categorias");
    edades.forEach((n) => {
      const li = el("li");
      li.appendChild(el("span", "cac-categoria-edad", tx.resEdad(n)));
      [["", tx.resAbsoluto], ["F", tx.resFemenino]].forEach(([f, rama]) => {
        const tor = cats.find((x) => x.categoria === "U" + String(n).padStart(2, "0") + f);
        // Sin ese torneo (todavía no lo publicaron), un hueco: la fila no se corre.
        li.appendChild(tor ? botonTorneo(tor, rama, V.categoria(tor.categoria)) : el("span", "cac-categoria-falta"));
      });
      ul.appendChild(li);
    });
    caja.appendChild(ul);
    // Lo que no es de una categoría (la lista general) es solo de chess-results:
    // en la página que no se sale, no va.
    const otros = $("categoria") ? [] : d.otros || [];
    if (otros.length) {
      caja.appendChild(el("h3", "mt-5 font-bold", tx.resOtros));
      const ol = el("ul", "cac-otros");
      otros.forEach((tor) => { const li = el("li"); const nombre = tor.texto || tx.resGeneral; li.appendChild(botonTorneo(tor, nombre, nombre)); ol.appendChild(li); });
      caja.appendChild(ol);
    }
  }
  // La ficha: con torneos por categoría (o sin saber todavía), la ventana de
  // arriba; con uno solo, su enlace de siempre (js/ventana-enlace.js).
  const fichaResultados = $("ficha-resultados"), dialogoResultados = $("resultados");
  if (fichaResultados && dialogoResultados && window.VentanaEnlace) {
    fichaResultados.addEventListener("click", (ev) => {
      if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
      const d = V.datos();
      if (d && !porCategoria().length) return;
      ev.preventDefault();
      window.VentanaEnlace.abrirDialogo(dialogoResultados, fichaResultados);
    });
  }

  // Cada ventana se llena al abrirse (js/ventana-enlace.js las abre con su
  // enlace o con la dirección) y se pone al día con los datos nuevos.
  function alAbrir(id, pintar, alCerrar) {
    const d = $(id);
    if (!d) return;
    const cargar = () => { pintar(); V.pedir().then(pintar, () => { const c = $(id + "-contenido"); if (c && !V.datos()) c.replaceChildren(el("p", "font-semibold", T().error)); }); };
    new MutationObserver(() => { if (d.open) cargar(); else if (alCerrar) alCerrar(); }).observe(d, { attributes: true, attributeFilter: ["open"] });
    if (d.open) cargar();
  }
  alAbrir("clasificacion", pintarClasificacion);
  alAbrir("delegaciones", pintarDelegaciones);
  alAbrir("sorpresas", pintarSorpresas);
  alAbrir("cara-a-cara", pintarCaraACara);
  alAbrir("resultados", pintarResultados);
  alAbrir("numeros", pintarNumeros);
  // La de cada categoría la abre «Resultados en vivo» (abrirCategoria); al
  // cerrarse se vacía, para que la próxima arranque de cero.
  const dCat = $("categoria");
  if (dCat) {
    new MutationObserver(() => {
      if (dCat.open) { pintarCategoria(false); V.pedir().then(() => pintarCategoria(false), () => {}); }
      else { const c = $("categoria-contenido"); if (c) c.replaceChildren(); }
    }).observe(dCat, { attributes: true, attributeFilter: ["open"] });
  }
  ["cara-a", "cara-b"].forEach((id) => { const c = $(id); if (c) c.addEventListener("input", pintarCaraACara); });
  const proy = $("proyector");
  if (proy) {
    new MutationObserver(() => { if (proy.open) abrirProyector(); else cerrarProyector(); }).observe(proy, { attributes: true, attributeFilter: ["open"] });
    if (proy.open) abrirProyector();
    $("proyector-anterior").addEventListener("click", () => avanzar(-1));
    $("proyector-siguiente").addEventListener("click", () => avanzar(1));
    $("proyector-pausa").addEventListener("click", () => { pausado = !pausado; pintarProyector(); });
    $("proyector-modo").addEventListener("change", (e) => {
      modo = e.target.value;
      try { localStorage.setItem(CLAVE_MODO, modo); } catch (err) {}
      paginas = armarPaginas(); pagina = 0; segundos = 0; pintarProyector();
    });
    // Las páginas universitarias (otra plantilla) no traen el de la categoría.
    const selCat = $("proyector-categoria");
    if (selCat) selCat.addEventListener("change", (e) => {
      catProyector = e.target.value;
      try { if (catProyector) localStorage.setItem(CLAVE_CAT, catProyector); else localStorage.removeItem(CLAVE_CAT); } catch (err) {}
      paginas = armarPaginas(); pagina = 0; segundos = 0; pintarProyector();
    });
    $("proyector-completa").addEventListener("click", () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (proy.requestFullscreen) proy.requestFullscreen().catch(() => {});
    });
    proy.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { avanzar(1); e.preventDefault(); }
      if (e.key === "ArrowLeft") { avanzar(-1); e.preventDefault(); }
    });
  }
  const sel = $("clasificacion-categoria"), buscar = $("clasificacion-buscar");
  if (sel) sel.addEventListener("change", () => { categoriaElegida = sel.value; pintarClasificacion(); });
  if (buscar) buscar.addEventListener("input", pintarClasificacion);

  const repintar = () => {
    if ($("clasificacion") && $("clasificacion").open) pintarClasificacion();
    if ($("delegaciones") && $("delegaciones").open) pintarDelegaciones();
    if ($("sorpresas") && $("sorpresas").open) pintarSorpresas();
    if ($("cara-a-cara") && $("cara-a-cara").open) pintarCaraACara();
    if ($("resultados") && $("resultados").open) pintarResultados();
    if ($("numeros") && $("numeros").open) pintarNumeros();
    if ($("categoria") && $("categoria").open) pintarCategoria(false);
    if (proy && proy.open) { paginas = armarPaginas(); pintarProyector(); }
  };
  document.addEventListener("cac-datos", repintar);
  document.addEventListener("cac-idioma", repintar);

  window.CentroamericanoTablas = { imagenCopa, compartirCopa, compartirJugador, imagenJugador, imagenFinal, compartirFinal, imagenHoyJuega, compartirHoyJuega, mensajeHoyJuega, compartirResumen, imagenResumen, resumenDelDia, imagenDia, compartirDia, documentoDelegacion, hojaDelegacion, documentoInforme, informeDelegacion, numerosDelFestival, imagenNumeros, diplomasDelegacion, conDiploma, textosTablas: T, diploma, descargarDiploma, nombreAlDerecho };
})();

/*! rev bfb5bbb0d2d82f9f */
