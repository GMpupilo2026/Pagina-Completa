/* El código de metropolitano-2026.html: toda la información del XLVII Torneo
 * Internacional Metropolitano 2026 en una página, como la del Centroamericano,
 * en español, inglés y francés.
 *
 * Todo lo que es del torneo (categorías, ritmos, horarios, premios, costos)
 * sale de js/metropolitano-reglas.js, la misma copia que usa la inscripción:
 * si la FCA cambia una cifra, se cambia ahí y cambia en las dos.
 *
 * El idioma: lo escrito en el HTML lo cambia js/idioma-pagina.js con los mapas
 * de js/metropolitano-en.js y js/metropolitano-fr.js. Lo que se arma aquí con
 * datos (las tablas, las fechas, la cuenta regresiva) va marcado
 * `data-no-traducir` y se vuelve a pintar en el idioma nuevo con sus textos
 * (`TX`: el español aquí; el inglés y el francés en `dinamico` de esos dos
 * archivos), y las fechas con el formato de cada idioma.
 *
 * Los resultados (chess-results) y las partidas en vivo (Lichess) salen de la
 * ficha del torneo en «Torneos» (tabla salas_torneo, clave
 * «metropolitano-2026», que edita quien administra en admin.html#torneos):
 * mientras no tenga esos enlaces, resultados dice «Pronto» y partidas queda en
 * «¡Se viene lo mejor!», con su candado, como «Muy pronto». Las partidas se
 * encienden también con las salas que «Pareo para DGT» crea solas (una por
 * categoría), desde que empieza la ronda 1 de cada una.
 *
 * Ver «La página del Metropolitano 2026» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const H = window.HoraCR;
  const CLAVE_SALA = "metropolitano-2026";
  const LUGAR = "Estadio Nacional de Costa Rica, La Sabana, San José";
  const LOCALES = { es: "es-CR", en: "en-US", fr: "fr-FR" };
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
  const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* ===================== Los textos que se arman con datos ===================== */
  const TX = {
    es: {
      plazo: { cerro: "La inscripción ya cerró.", clasicos: "Los clásicos ya cerraron; el blitz se recibe hasta el 26 de diciembre.",
        recargo: "Inscripción tardía, con el 30 % de recargo en los clásicos, hasta el 20 de diciembre.",
        regular: "La inscripción regular cierra el 16 de diciembre; del 17 al 20, con el 30 % de recargo.", boton: "La inscripción cerró" },
      quien: { A: "1900 o más de Elo FIDE estándar", B: "menos de 1900 de Elo FIDE estándar, o sin Elo", U14: "nacidos desde el 1 de enero de 2012", BLITZ: "abierto a todos (30 de diciembre, 16:00)" },
      ritmo: "Ritmo: ", quienJuega: (q) => "Quién juega: " + q + ".",
      columnas: ["Ronda", "Día", "Hora"], horarioDel: (n) => "Horario del " + n,
      ronda: (n) => "Ronda " + n, blitz: "Blitz", todo: "Todo el torneo",
      congresillo: { titulo: "Congresillo técnico", texto: "Para jugadores y acompañantes: virtual, por Google Meet.", enlace: "Conectarme al congresillo →" },
      ics: { resumen: (t, r) => t + ": " + r, descripcion: (ritmo, blitz) => "XLVII Torneo Internacional Metropolitano 2026 (FCA). Ritmo: " + ritmo + ". Tiempo de espera: " + (blitz ? "3 minutos." : "30 minutos."),
        congresillo: "Metropolitano 2026: congresillo técnico", congresilloTexto: (url) => "XLVII Torneo Internacional Metropolitano 2026 (FCA). Congresillo técnico, virtual, por Google Meet: " + url },
      hoy: { casillas: ["días", "horas", "min", "seg"], termino: "El Metropolitano 2026 terminó. ¡Gracias por jugar!", terminoCorto: "El torneo terminó.",
        nombreRonda: (r, T) => (r.torneo === "BLITZ" ? "el Metropolitano Blitz" : "la ronda " + r.numero + " del " + T.corto), y: " y ",
        proximo: (n, cuando) => "Lo próximo: " + n + " — " + cuando + ".",
        congresillo: "el congresillo técnico, virtual, por Google Meet", ahora: (n) => "Ahora: " + n + ".", meet: "Conectarme al congresillo (Google Meet)",
        faltan: (d, h, m) => "Faltan " + (d ? d + (d === 1 ? " día, " : " días, ") : "") + h + (h === 1 ? " hora y " : " horas y ") + m + (m === 1 ? " minuto." : " minutos.") },
      costos: { columnas: ["Torneo", "Transferencia o SINPE", "En colones", "PayPal", "Del 17 al 20 de diciembre"], sinRecargo: "Igual: el blitz no lleva recargo",
        notas: (R) => [
          "La inscripción regular cierra el 16 de diciembre. Del 17 al 20, los clásicos llevan el 30 % de recargo; el blitz se recibe hasta el 26.",
          "Los mayores de " + R.EDAD_SENIOR + " (nacidos en " + (R.ANIO_TORNEO - R.EDAD_SENIOR) + " o antes) tienen un 10 % de descuento en los clásicos. No aplica en el blitz.",
          "Los GM, IM y WGM no pagan inscripción (tampoco el blitz) y reciben hospedaje y alimentación.",
          "En colones, al tipo de cambio de venta del Banco Central de hoy (₡" + R.TIPO_CAMBIO + " por dólar); la licencia y el parqueo, exactos en colones. La comisión de la transferencia o de PayPal la cubre quien se inscribe.",
          "Con factura electrónica se suma el 13 % de IVA, que asume quien se inscribe.",
          "Los entrenadores, acompañantes y delegados se inscriben sin costo; el hospedaje se pide en la inscripción y la organización confirma su costo. La alimentación la ofrece Angie por aparte: se le pide y se le paga directamente a ella.",
        ],
        moneda: { CRC: " (colones)", USD: " (dólares)" } },
      metodos: {}, datos: {},
      premiosDel: (n) => "Premios del " + n, premios: {},
      vivo: { resultados: "Resultados en vivo", textoRes: "Emparejamientos, resultados y clasificación de cada ronda en chess-results.",
        textoResPronto: "Los emparejamientos y la clasificación de cada ronda, en chess-results.", abrirRes: "Abrir chess-results →", elegir: "Elegir la categoría →",
        pronto: "Pronto: se publican cuando la FCA cree los torneos",
        partidas: "Partidas en vivo", textoPartidas: "La transmisión de los tableros en directo, jugada a jugada, en Lichess.", verPartidas: "Ver las partidas →",
        textoPartidasPendiente: "La transmisión de los tableros en directo, jugada a jugada, para seguir las partidas desde aquí.",
        pendiente: "Muy pronto", todavia: "Se habilita durante el torneo", cerrar: "Cerrar" },
    },
  };
  TX.en = Object.assign({}, TX.es, (window.MetropolitanoEN && window.MetropolitanoEN.dinamico) || {});
  TX.fr = Object.assign({}, TX.es, (window.MetropolitanoFR && window.MetropolitanoFR.dinamico) || {});

  let idioma = "es";
  const t = () => TX[idioma] || TX.es;
  // Las fechas, en hora de Costa Rica y con el formato del idioma de la página.
  const fechaLarga = (iso) => (idioma === "es" ? H.fecha(iso, { weekday: "long", day: "numeric", month: "long" })
    : new Date(iso).toLocaleDateString(LOCALES[idioma], { weekday: "long", day: "numeric", month: "long", timeZone: "America/Costa_Rica" }));
  const horaDe = (iso) => (idioma === "es" ? H.hora(iso, { hour: "numeric", minute: "2-digit" })
    : new Date(iso).toLocaleTimeString(LOCALES[idioma], { hour: "numeric", minute: "2-digit", timeZone: "America/Costa_Rica" }));
  const nombreRonda = (r) => (r.torneo === "BLITZ" ? t().blitz : t().ronda(r.numero));
  // Lo que se pinta aquí no lo toca el traductor del HTML.
  const DINAMICOS = ["plazo", "categorias-lista", "calendario-tablas", "cal-torneo", "hoy-principal", "hoy-cifras", "hoy-texto", "hoy-meet",
    "costos-tabla", "costos-notas", "costos-metodos", "premios-tablas", "ficha-resultados", "ficha-partidas", "ficha-mi-ronda", "ficha-hospedaje", "ficha-alimentacion", "ficha-quien-viene", "ficha-compartir", "paseos-lista", "paseos-agenda"];
  DINAMICOS.forEach((id) => { const e = $(id); if (e) e.setAttribute("data-no-traducir", ""); });

  /* ===================== Las ventanas (con su dirección #) ===================== */
  // Abrir una ventana deja una entrada en el historial: el botón «Atrás» del
  // celular la cierra, en vez de sacar a la persona de la página.
  function abrir(id) {
    const d = $(id);
    if (!d || d.tagName !== "DIALOG") return false;
    if (!d.open) d.showModal();
    return true;
  }
  document.addEventListener("click", (ev) => {
    const a = ev.target.closest('a[href^="#"]');
    // «Mi ronda y mi mesa» se arma al tocar su ficha: el botón de la portada y
    // el profe Oscar la tocan por la persona.
    if (a && a.getAttribute("href") === "#mi-ronda" && !a.closest("#ficha-mi-ronda")) {
      const f = document.querySelector("#ficha-mi-ronda a");
      if (f) { ev.preventDefault(); f.click(); }
      return;
    }
    if (a && abrir(a.getAttribute("href").slice(1))) {
      ev.preventDefault();
      const id = a.getAttribute("href").slice(1);
      if (!(history.state && history.state.metroVentana === id)) history.pushState({ metroVentana: id }, "", "#" + id);
    }
    const c = ev.target.closest("[data-cerrar]");
    if (c) c.closest("dialog").close();
  });
  function alCerrar(d) {
    if (history.state && history.state.metroVentana === d.id) history.back();
    else if (location.hash === "#" + d.id) history.replaceState(null, "", location.pathname + location.search);
  }
  document.addEventListener("close", (ev) => { const d = ev.target; if (d.tagName === "DIALOG" && d.classList.contains("metro-ventana")) alCerrar(d); }, true);
  document.addEventListener("click", (ev) => { const d = ev.target; if (d.tagName === "DIALOG" && d.classList.contains("metro-ventana") && d.open) d.close(); });
  window.addEventListener("popstate", () => {
    const quedan = history.state && history.state.metroVentana;
    document.querySelectorAll("dialog.metro-ventana[open]").forEach((d) => { if (d.id !== quedan) d.close(); });
  });

  /* ===================== El plazo de inscripción ===================== */
  const plazo = R.abierto(H.hoy());
  function pintarPlazo() {
    const P = t().plazo;
    $("plazo").textContent = !plazo.blitz ? P.cerro : !plazo.clasicos ? P.clasicos : plazo.recargo ? P.recargo : P.regular;
    if (!plazo.blitz) {
      const b = $("boton-inscribirme");
      b.removeAttribute("href"); b.setAttribute("aria-disabled", "true"); b.setAttribute("data-no-traducir", ""); b.textContent = P.boton;
    }
  }

  /* ===================== Categorías ===================== */
  function pintarCategorias() {
    const caja = $("categorias-lista"); caja.textContent = "";
    for (const [k, T] of Object.entries(R.TORNEOS)) {
      const c = el("div", "metro-caja");
      c.style.borderLeft = ".4rem solid " + T.color;
      c.append(el("h3", "", T.nombre), el("p", "font-semibold", t().ritmo + T.ritmo), el("p", "", t().quienJuega(t().quien[k] || T.quien)));
      caja.append(c);
    }
  }

  /* ===================== Calendario ===================== */
  const todas = Object.keys(R.TORNEOS).flatMap((k) => R.rondas(k));
  function pintarCalendario() {
    const caja = $("calendario-tablas"); caja.textContent = "";
    const C = t().congresillo, cg = el("div", "metro-caja md:col-span-2");
    const enlace = el("a", "metro-boton inline-block mt-2", C.enlace);
    enlace.href = R.CONGRESILLO.meet; enlace.target = "_blank"; enlace.rel = "noopener";
    cg.append(el("h3", "", C.titulo), el("p", "font-semibold", mayuscula(fechaLarga(R.CONGRESILLO.inicio)) + ", " + horaDe(R.CONGRESILLO.inicio)), el("p", "", C.texto), enlace);
    caja.append(cg);
    for (const [k, T] of Object.entries(R.TORNEOS)) {
      const c = el("div", "metro-caja");
      c.append(el("h3", "", T.nombre));
      const tabla = el("table", "w-full text-sm");
      tabla.append(el("caption", "sr-only", t().horarioDel(T.nombre)));
      const cab = el("tr"); t().columnas.forEach((x) => { const th = el("th", "text-left py-1 pr-2", x); th.scope = "col"; cab.append(th); });
      const thead = el("thead"); thead.append(cab); tabla.append(thead);
      const tb = el("tbody");
      R.rondas(k).forEach((r) => {
        const tr = el("tr", "border-t border-brand-100 dark:border-brand-800");
        const th = el("th", "text-left py-1 pr-2 font-semibold whitespace-nowrap", nombreRonda(r)); th.scope = "row";
        tr.append(th, el("td", "py-1 pr-2", fechaLarga(r.inicio)), el("td", "py-1 whitespace-nowrap", horaDe(r.inicio)));
        tb.append(tr);
      });
      tabla.append(tb); c.append(tabla);
      caja.append(c);
    }
    const sel = $("cal-torneo"), antes = sel.value;
    sel.textContent = "";
    [["", t().todo], ...Object.entries(R.TORNEOS).map(([k, T]) => [k, T.nombre])].forEach(([v, x]) => { const o = el("option", "", x); o.value = v; sel.append(o); });
    sel.value = antes || "";
  }
  function bajarCalendario(torneo) {
    const lista = torneo ? R.rondas(torneo) : todas;
    const I = t().ics;
    const eventos = lista.map((r) => ({
      uid: "metropolitano-2026-" + r.torneo.toLowerCase() + "-" + r.numero + "@ajedrez-integral.com",
      inicio: r.inicio, fin: r.fin, resumen: I.resumen(R.TORNEOS[r.torneo].nombre, nombreRonda(r)), lugar: LUGAR,
      url: "https://ajedrez-integral.com/metropolitano-2026.html", aviso: "-PT30M",
      descripcion: I.descripcion(R.TORNEOS[r.torneo].ritmo, r.torneo === "BLITZ"),
    }));
    // El congresillo es de jugadores y acompañantes: va en cualquier calendario.
    eventos.unshift({ uid: "metropolitano-2026-congresillo@ajedrez-integral.com", inicio: R.CONGRESILLO.inicio, fin: R.CONGRESILLO.fin,
      resumen: I.congresillo, lugar: R.CONGRESILLO.meet, url: R.CONGRESILLO.meet, aviso: "-PT30M", descripcion: I.congresilloTexto(R.CONGRESILLO.meet) });
    const { texto } = window.CalendarioIcs.armarHoras({ nombre: "Metropolitano 2026" + (torneo ? " · " + R.TORNEOS[torneo].nombre : ""), eventos });
    window.CalendarioIcs.bajar(texto, "metropolitano-2026" + (torneo ? "-" + torneo.toLowerCase() : "") + ".ics");
  }
  $("cal-bajar").addEventListener("click", () => bajarCalendario($("cal-torneo").value));
  $("hoy-ics").addEventListener("click", () => bajarCalendario(""));

  /* ===================== Hoy en el torneo: la cuenta regresiva ===================== */
  const porInicio = [...todas].sort((a, b) => a.inicio.localeCompare(b.inicio));
  function proxima(ahora) {
    const ms = ahora.getTime();
    // Antes de la ronda 1, lo próximo es el congresillo técnico (el 25, por Meet).
    if (ms < new Date(R.CONGRESILLO.inicio).getTime()) return { inicio: R.CONGRESILLO.inicio, congresillo: true };
    const sig = porInicio.find((r) => new Date(r.inicio).getTime() > ms);
    if (!sig) return null;
    // Las rondas que empiezan a la misma hora van juntas («la ronda 1 del A y del U14»).
    return { inicio: sig.inicio, rondas: porInicio.filter((r) => r.inicio === sig.inicio) };
  }
  const cifras = $("hoy-cifras");
  let casillas = [];
  function armarCifras() {
    cifras.textContent = "";
    casillas = t().hoy.casillas.map((n) => { const c = el("div", "metro-cifra"); const b = el("b", "", "0"); c.append(b, el("span", "", n)); cifras.append(c); return b; });
  }
  let ultimoMinuto = null;
  function pintarHoy() {
    const ahora = new Date();
    const p = proxima(ahora);
    const T = t().hoy;
    if (!p) {
      $("hoy-principal").textContent = T.termino;
      cifras.hidden = true; $("hoy-texto").textContent = T.terminoCorto;
      return;
    }
    const nombres = p.congresillo ? T.congresillo : p.rondas.map((r) => T.nombreRonda(r, R.TORNEOS[r.torneo])).join(T.y);
    const cuando = fechaLarga(p.inicio) + ", " + horaDe(p.inicio);
    // Mientras dura el congresillo, arriba dice que es ahora; el reloj ya cuenta hacia la ronda 1.
    const msAhora = ahora.getTime(), enCongresillo = msAhora >= new Date(R.CONGRESILLO.inicio).getTime() && msAhora < new Date(R.CONGRESILLO.fin).getTime();
    $("hoy-principal").textContent = enCongresillo ? T.ahora(mayuscula(T.congresillo)) : T.proximo(mayuscula(nombres), cuando.replace(/\.$/, ""));
    // El enlace a Meet se ve hasta que termina el congresillo.
    const meet = $("hoy-meet"); meet.hidden = msAhora >= new Date(R.CONGRESILLO.fin).getTime(); meet.textContent = T.meet;
    let s = Math.max(0, Math.floor((new Date(p.inicio) - ahora) / 1000));
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    [d, h, m, s].forEach((v, i) => { casillas[i].textContent = String(v).padStart(i ? 2 : 1, "0"); });
    // El lector de pantalla oye una frase por minuto, no cada segundo.
    const minuto = idioma + "-" + d + "-" + h + "-" + m;
    if (minuto !== ultimoMinuto) { ultimoMinuto = minuto; $("hoy-texto").textContent = T.faltan(d, h, m); }
  }

  /* ===================== Costos y pago ===================== */
  function pintarCostos() {
    const C = t().costos;
    const tabla = $("costos-tabla"); tabla.textContent = "";
    const cab = el("tr");
    C.columnas.forEach((x) => { const th = el("th", "py-2 pr-3 align-bottom", x); th.scope = "col"; cab.append(th); });
    const thead = el("thead"); thead.append(cab); tabla.append(thead);
    const tb = el("tbody");
    for (const T of Object.values(R.TORNEOS)) {
      const tr = el("tr", "border-t border-brand-100 dark:border-brand-800");
      const th = el("th", "py-2 pr-3 font-semibold", T.nombre); th.scope = "row";
      const tarde = T.clasico ? R.dinero(Math.round(T.usd * (1 + R.RECARGO) * 100) / 100) + " (PayPal " + R.dinero(Math.round(T.paypal * (1 + R.RECARGO) * 100) / 100) + ")" : C.sinRecargo;
      tr.append(th, el("td", "py-2 pr-3", R.dinero(T.usd)), el("td", "py-2 pr-3", R.colones(Math.round(T.usd * R.TIPO_CAMBIO))), el("td", "py-2 pr-3", R.dinero(T.paypal)), el("td", "py-2", tarde));
      tb.append(tr);
    }
    tabla.append(tb);
    const notas = $("costos-notas"); notas.textContent = "";
    C.notas(R).forEach((x) => notas.append(el("li", "", x)));
    const metodos = $("costos-metodos"); metodos.textContent = "";
    for (const [k, M] of Object.entries(R.METODOS)) {
      if (M.soloGrupoNacional) continue;   // SICOP se ofrece solo en el formulario de grupo
      const c = el("div", "metro-caja");
      c.append(el("h3", "", (t().metodos[k] || M.nombre) + C.moneda[M.moneda]));
      // Las etiquetas («Cuenta:», «A nombre de:») en el idioma; los números, tal cual.
      const ul = el("ul", "space-y-0.5");
      M.datos.forEach((x) => {
        let y = x;
        for (const [es, otro] of Object.entries(t().datos)) if (y.indexOf(es) === 0) { y = otro + y.slice(es.length); break; }
        ul.append(el("li", "", y));
      });
      c.append(ul);
      metodos.append(c);
    }
  }

  /* ===================== Premios ===================== */
  function pintarPremios() {
    const caja = $("premios-tablas"); caja.textContent = "";
    for (const [k, lista] of Object.entries(R.PREMIOS)) {
      const c = el("div", "metro-caja");
      c.style.borderLeft = ".4rem solid " + R.TORNEOS[k].color;
      c.append(el("h3", "", R.TORNEOS[k].nombre));
      const tabla = el("table", "w-full text-sm");
      tabla.append(el("caption", "sr-only", t().premiosDel(R.TORNEOS[k].nombre)));
      const tb = el("tbody");
      lista.forEach(([n, usd]) => {
        const tr = el("tr", "border-t border-brand-100 dark:border-brand-800");
        const th = el("th", "text-left py-1 pr-2 font-normal", t().premios[n] || n); th.scope = "row";
        tr.append(th, el("td", "py-1 text-right font-semibold", R.dinero(usd)));
        tb.append(tr);
      });
      tabla.append(tb); c.append(tabla);
      caja.append(c);
    }
  }

  /* ===================== Resultados y partidas en vivo (de «Torneos») ===================== */
  // Lo de afuera (chess-results, Lichess) se abre en la ventanita de
  // js/visor-documento.js, encima de esta página: nadie se va de aquí.
  function ficha(caja, { href, titulo, texto, accion, emoji, tono, visor, pendiente }) {
    caja.textContent = "";
    const a = el(href ? "a" : "div", "metro-ficha");
    a.dataset.tono = tono;
    if (href) { a.href = href; if (visor) a.dataset.visor = visor; }
    else { a.tabIndex = 0; a.setAttribute("aria-disabled", "true"); }
    if (pendiente) {
      const p = el("span", "metro-ficha-pendiente"); const c = el("span", "", "🔒"); c.setAttribute("aria-hidden", "true");
      p.append(c, " " + t().vivo.pendiente); a.append(p);
    }
    const e = el("span", "metro-ficha-emoji", emoji); e.setAttribute("aria-hidden", "true");
    a.append(e, el("span", "metro-ficha-titulo", titulo), el("span", "metro-ficha-texto", texto), el("span", "metro-ficha-accion", accion));
    caja.append(a);
  }
  let enlaces = [], salas = [];
  /* Las transmisiones de Lichess: los enlaces de la sala del Metropolitano y las
     salas que «Pareo para DGT» crea al transmitir, que se reconocen por el
     número de chess-results de su pizarra (igual que en
     herramientas/metropolitano-ejercicios.js). Estas se crean antes del torneo,
     para ensayar: no se muestran hasta la hora de la ronda 1 de su categoría. */
  function transmisiones() {
    const out = [], ids = new Set();
    const poner = (url, texto) => {
      const l = window.SalasTorneo.idDeLichess(url), id = l ? l.id : url;
      if (!ids.has(id)) { ids.add(id); out.push({ url, texto }); }
    };
    enlaces.filter((e) => /lichess\.org\/broadcast/i.test(e.url)).forEach((e) => poner(e.url, e.texto));
    Object.keys(R.TORNEOS).forEach((c) => {
      const primera = R.rondas(c)[0];
      if (!primera || Date.now() < Date.parse(primera.inicio)) return;
      const suya = new RegExp("tnr" + R.TORNEOS[c].chessResults + "\\b");
      salas.filter((s) => s.tipo === "lichess" && s.lichess_id && s.visible !== false
        && (Array.isArray(s.pizarras) ? s.pizarras : []).some((p) => suya.test(String((p && p.url) || ""))))
        .forEach((s) => {
          const directo = (Array.isArray(s.enlaces) ? s.enlaces : []).find((e) => e && /lichess\.org\/broadcast/i.test(e.url));
          poner(directo ? directo.url : "https://lichess.org/broadcast/-/" + s.lichess_id, R.TORNEOS[c].nombre);
        });
    });
    return out;
  }
  // Varias categorías: una ventana para elegir (#resultados, #partidas).
  function ventanaElegir(id, titulo, lista, visor) {
    let d = $(id);
    if (!d) {
      d = el("dialog", "metro-ventana"); d.id = id; d.setAttribute("aria-labelledby", id + "-titulo"); d.setAttribute("data-no-traducir", "");
      const cab = el("div", "metro-ventana-cabeza"); const h2 = el("h2"); h2.id = id + "-titulo";
      const b = el("button", "metro-boton"); b.type = "button"; b.dataset.cerrar = ""; b.id = id + "-cerrar";
      cab.append(h2, b);
      const cu = el("div", "metro-ventana-cuerpo"); const ul = el("ul", "grid sm:grid-cols-2 gap-2"); ul.id = id + "-lista"; cu.append(ul);
      d.append(cab, cu); document.querySelector("main").append(d);
    }
    $(id + "-titulo").textContent = titulo;
    $(id + "-cerrar").textContent = t().vivo.cerrar;
    const ul = $(id + "-lista"); ul.textContent = "";
    lista.forEach((e) => { const li = el("li"); const a = el("a", "metro-boton block", e.texto || e.url); a.href = e.url; a.dataset.visor = e.texto || visor; li.append(a); ul.append(li); });
  }
  let pintado = "";
  function pintarEnVivo() {
    const V = t().vivo;
    const res = enlaces.filter((e) => /chess-results\.com/i.test(e.url));
    const vivo = transmisiones();
    // Se vuelve a leer cada pocos minutos: si no cambió nada, no se toca (quien
    // tenía el foco ahí no lo pierde).
    const clave = JSON.stringify([idioma, res, vivo]);
    if (clave === pintado) return;
    pintado = clave;
    ficha($("ficha-resultados"), res.length
      ? { href: res.length === 1 ? res[0].url : "#resultados", visor: res.length === 1 ? (res[0].texto || V.resultados) : "", titulo: V.resultados, emoji: "📊", tono: 3,
        texto: V.textoRes, accion: res.length === 1 ? V.abrirRes : V.elegir }
      : { titulo: V.resultados, emoji: "📊", tono: 3, texto: V.textoResPronto, accion: V.pronto });
    ficha($("ficha-partidas"), vivo.length
      ? { href: vivo.length === 1 ? vivo[0].url : "#partidas", visor: vivo.length === 1 ? V.partidas : "", titulo: V.partidas, emoji: "📺", tono: 5,
        texto: V.textoPartidas, accion: vivo.length === 1 ? V.verPartidas : V.elegir }
      : { titulo: V.partidas, emoji: "📺", tono: 5, texto: V.textoPartidasPendiente, accion: V.todavia, pendiente: true });
    if (res.length > 1) ventanaElegir("resultados", "📊 " + V.resultados, res, V.resultados);
    if (vivo.length > 1) ventanaElegir("partidas", "📺 " + V.partidas, vivo, V.partidas);
  }

  /* ===================== Todo, en el idioma de la página ===================== */
  /* El tipo de cambio de venta del BCCR de hoy (el mismo que usa la inscripción):
     al llegar, se vuelven a pintar los costos en colones. */
  if (window.sb) (async () => window.sb.rpc("metropolitano_tipo_cambio"))().then((r) => {
    const { data, error } = r || {};
    if (error || !data || typeof data !== "object") return;
    R.fijarTipoCambio(data.venta, data.fecha);
    pintarCostos();
  }).catch(() => { /* sin la base, el de las bases */ });

  function pintarTodo() {
    pintarPlazo(); pintarCategorias(); pintarCalendario(); armarCifras(); ultimoMinuto = null; pintarHoy();
    pintarCostos(); pintarPremios(); pintarEnVivo();
    if (window.PaseosSabana && $("paseos-lista")) { window.PaseosSabana.pintarAgenda($("paseos-agenda"), idioma); window.PaseosSabana.pintar($("paseos-lista"), idioma); }
    if (window.MetroMiRonda) window.MetroMiRonda.pintar(idioma, $("ficha-mi-ronda"));
    if (window.MetropolitanoHospedaje) window.MetropolitanoHospedaje.pintarPagina(idioma, $("ficha-hospedaje"));
    if (window.MetropolitanoAlimentacion) window.MetropolitanoAlimentacion.pintarPagina(idioma, $("ficha-alimentacion"));
    if (window.MetroQuienViene) window.MetroQuienViene.pintarPagina(idioma, $("ficha-quien-viene"));
    if (window.MetroProfe) window.MetroProfe.pintar(idioma);
    if (window.MetroEjercicios) window.MetroEjercicios.pintar(idioma);
    if (window.MetroCompartir) window.MetroCompartir.pintarPagina(idioma, $("ficha-compartir"));
  }
  const idiomas = window.IdiomaPagina.iniciar({
    mapas: { en: (window.MetropolitanoEN && window.MetropolitanoEN.textos) || {}, fr: (window.MetropolitanoFR && window.MetropolitanoFR.textos) || {} },
    titulos: { en: window.MetropolitanoEN && window.MetropolitanoEN.titulo, fr: window.MetropolitanoFR && window.MetropolitanoFR.titulo },
    clave: "metro_idioma_v1", boton: "metro-idioma", menu: "metro-idiomas",
    alCambiar: (nuevo) => { idioma = nuevo; pintarTodo(); },
  });
  idioma = idiomas.idioma();
  pintarTodo();
  setInterval(pintarHoy, 1000);

  async function leerSalas() {
    try {
      salas = await window.SalasTorneo.listar();
      const sala = salas.find((s) => s.clave === CLAVE_SALA);
      enlaces = ((sala && Array.isArray(sala.enlaces)) ? sala.enlaces : []).filter((e) => e && typeof e.url === "string");
    } catch (e) { /* sin la base, queda lo que había (o «Pronto») */ }
    pintarEnVivo();
  }
  // Quien dejó la página abierta ve encenderse las partidas sin recargar.
  setInterval(() => { if (!document.hidden) leerSalas(); }, 5 * 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) leerSalas(); });

  (async () => {
    await leerSalas();
    if (location.hash) abrirPorDireccion(location.hash.slice(1));
  })();

  // Desde la tarjeta de «Torneos» (js/salas-torneo.js, PORTADAS) se llega con
  // #bases o #resultados: se abren encima, como con su ficha.
  // Y el QR del gafete, con #mi-ronda=<nombre> (js/metropolitano-mi-ronda.js).
  function abrirPorDireccion(id) {
    if (window.MetroMiRonda && window.MetroMiRonda.deDireccion(id)) return;
    // El QR del gafete de quien no juega ni tiene parqueo (#gafete=<nombre>&c=…):
    // abre la página tal cual, sin el nombre en la dirección.
    if (/^gafete=/.test(id)) { history.replaceState(null, "", location.pathname + location.search); return; }
    if (abrir(id)) return;
    if (id === "bases") { const a = document.querySelector("#fichas a[data-visor][href$='.pdf']"); if (a) a.click(); }
    else if (id === "resultados") { const a = document.querySelector("#ficha-resultados a"); if (a) a.click(); }
  }
})();

/*! rev bfb5bbb0d2d82f9f */
