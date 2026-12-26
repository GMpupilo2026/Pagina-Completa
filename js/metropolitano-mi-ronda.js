/* Ajedrez Integral — «Mi ronda y mi mesa» del Metropolitano 2026.
 *
 * El QR del dorso del gafete de cada jugador trae aquí, con su nombre en la
 * dirección: metropolitano-2026.html#mi-ronda=<Apellidos, Nombre>. El QR se
 * imprime una sola vez y no cambia; lo que cambia en cada ronda lo lee esta
 * página al abrirse: la ronda emparejada más reciente de cada torneo que la
 * sala tiene en chess-results, por la Edge Function sala-jugadores (la misma
 * del «Busca a tu jugador» del Centroamericano: lee solo los torneos que
 * administración puso en la sala, y nada más).
 *
 * El nombre del QR es el de FIDE («Mora Solis, Ana»), que es como lo carga el
 * árbitro en Swiss-Manager; sin ID FIDE, el de la inscripción. Se compara sin
 * tildes, mayúsculas ni el orden de las palabras. Si hay más de uno parecido,
 * se elige de la lista; si no aparece, se puede escribir otro nombre.
 *
 * Mientras la ventanita está abierta se vuelve a leer cada minuto. El nombre
 * buscado se recuerda en este aparato (solo una comodidad: sin él, se escribe).
 *
 * La tarjeta dice también cómo le fue en las rondas anteriores (del cuadro
 * cruzado, «r» de cada jugador) y si su mesa tiene tablero electrónico: lo
 * tiene si su partida trae jugadas o reloj en la transmisión de Lichess (ahí
 * están TODAS las mesas; las que no tienen tablero llevan solo el resultado).
 * Si Lichess no contesta, no se dice nada.
 *
 * Ver «Mi ronda y mi mesa: el QR del gafete» en docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroMiRonda = (function () {
  "use strict";
  const SALA = "metropolitano-2026";
  const GUARDADO = "metro_mi_ronda_v1";
  const REFRESCO_MS = 60000;
  const R = () => window.MetropolitanoReglas;
  const LOCALES = { es: "es-CR", en: "en-US", fr: "fr-FR" };

  const TX = {
    es: {
      ficha: "Mi ronda y mi mesa", fichaTexto: "El QR de tu gafete te trae aquí: tu mesa, tu color y tu rival en cada ronda, al día con chess-results.", fichaAccion: "Buscar mi mesa →",
      titulo: "Mi ronda y mi mesa", cerrar: "Cerrar", etiqueta: "Tu nombre, como en el gafete (Apellidos, Nombre)", buscar: "Buscar",
      ayuda: "El QR de tu gafete ya trae tu nombre. Esto cambia en cada ronda: vuelve a abrirlo (o escanea el QR) cuando salga el pareo.",
      sigues: (n) => "Acompañas a " + n + ": aquí ves su mesa, su color y su rival en cada ronda. Vuelve a escanear el QR de tu gafete cuando salga el pareo.",
      buscando: "Buscando en los emparejamientos…", sinTorneos: "Los emparejamientos salen aquí en cuanto el árbitro publique la ronda 1 (el 26 de diciembre; el U14, el 27).",
      sinTorneosTuyo: "Tus emparejamientos salen aquí en cuanto el árbitro publique la ronda 1.", cuando: (n, f, h) => conPunto("El " + n + " empieza el " + f + " a las " + h),
      error: "No se pudo leer chess-results ahora mismo. Intenta de nuevo en un rato.", noEsta: (n) => "No encontramos a «" + n + "» en los torneos del Metropolitano. Revisa que esté como en chess-results: Apellidos, Nombre.",
      varios: "Hay más de un nombre parecido. ¿Cuál eres?", sinPareo: "Todavía no sale el pareo de la ronda 1.", ronda: (r) => "Ronda " + r, mesa: (m) => "Mesa " + m,
      blancas: "Juegas con blancas", negras: "Juegas con negras", bye: "Esta ronda tienes bye (descansas).", rival: "Rival", resultado: "Resultado", puesto: (p, pts) => "Vas en el puesto " + p + " con " + pts + (pts === "1" ? " punto." : " puntos."),
      dgt: "Esta mesa tiene tablero electrónico: la partida se transmite en vivo.", dgtVer: "Ver la partida en vivo →", dgtTitulo: "Partida en vivo", antes: "Rondas anteriores",
      conB: "con blancas", conN: "con negras", contra: "contra", gano: "ganó", tablas: "tablas", perdio: "perdió", sinJugar: "sin jugarse", libre: "bye", noJugo: "no jugó", punto: (n) => n + (n === "0" ? " puntos" : " punto"),
      hora: (f, h) => conPunto("Empieza el " + f + " a las " + h), actualizado: (h) => conPunto("Actualizado a las " + h) + " Se vuelve a leer cada minuto.", viejo: "chess-results no contesta: esto es lo último que se leyó.",
      verTodo: "Ver la ronda completa en chess-results →", sinElo: "sin Elo",
      pqTitulo: "Parqueo", pqSi: "✓ SÍ TIENE PARQUEO", pqPlaca: (p) => "Placa " + p, pqPlacas: (a, b) => "Placas " + a + " o " + b, pqUno: "Un solo espacio: entra un vehículo a la vez.",
      pqDias: (d) => "Días: " + d, pqHoySi: "✓ Hoy es uno de sus días de parqueo.", pqHoyNo: "⚠ Hoy no es uno de sus días de parqueo.",
      pqNota: "La entrada se anota en la acreditación, con la lista de la organización.",
      habTitulo: "Albergue", habCuarto: (n) => "Habitación " + n, habColch: (n) => "Colchoneta en el espacio " + n,
      habPiso: (p) => (p === 3 ? "3.er" : "4.º") + " piso de la gradería este del Estadio Nacional",
      habNota: "La asignó la organización. Si te cambian de habitación, vale lo que diga «Mi inscripción».",
    },
    en: {
      ficha: "My round and my board", fichaTexto: "The QR code on your badge brings you here: your board, your colour and your opponent each round, up to date with chess-results.", fichaAccion: "Find my board →",
      titulo: "My round and my board", cerrar: "Close", etiqueta: "Your name, as on the badge (Surname, Name)", buscar: "Search",
      ayuda: "The QR code on your badge already carries your name. This changes every round: open it again (or scan the QR) when the pairings are out.",
      sigues: (n) => "You are accompanying " + n + ": here you can see their board, colour and opponent in every round. Scan the QR code on your badge again when the pairings are out.",
      buscando: "Searching the pairings…", sinTorneos: "The pairings appear here as soon as the arbiter publishes round 1 (on 26 December; the U14, on the 27th).",
      sinTorneosTuyo: "Your pairings appear here as soon as the arbiter publishes round 1.", cuando: (n, f, h) => "The " + n + " starts on " + f + " at " + h + ".",
      error: "chess-results could not be read right now. Try again in a while.", noEsta: (n) => "We did not find “" + n + "” in the Metropolitano tournaments. Check it is written as in chess-results: Surname, Name.",
      varios: "There is more than one similar name. Which one are you?", sinPareo: "The pairings of round 1 are not out yet.", ronda: (r) => "Round " + r, mesa: (m) => "Board " + m,
      blancas: "You play White", negras: "You play Black", bye: "You have a bye this round (you rest).", rival: "Opponent", resultado: "Result", puesto: (p, pts) => "You are in place " + p + " with " + pts + (pts === "1" ? " point." : " points."),
      dgt: "This board is electronic: the game is broadcast live.", dgtVer: "Watch the game live →", dgtTitulo: "Live game", antes: "Previous rounds",
      conB: "with White", conN: "with Black", contra: "against", gano: "won", tablas: "draw", perdio: "lost", sinJugar: "not played", libre: "bye", noJugo: "did not play", punto: (n) => n + (n === "0" ? " points" : " point"),
      hora: (f, h) => "Starts on " + f + " at " + h + ".", actualizado: (h) => "Updated at " + h + ". It is read again every minute.", viejo: "chess-results is not answering: this is the last thing that was read.",
      verTodo: "See the whole round on chess-results →", sinElo: "unrated",
      pqTitulo: "Parking", pqSi: "✓ PARKING: YES", pqPlaca: (p) => "Plate " + p, pqPlacas: (a, b) => "Plates " + a + " or " + b, pqUno: "One space only: one vehicle at a time.",
      pqDias: (d) => "Days: " + d, pqHoySi: "✓ Today is one of their parking days.", pqHoyNo: "⚠ Today is not one of their parking days.",
      pqNota: "The entry is recorded at accreditation, with the organisers’ list.",
      habTitulo: "Lodging", habCuarto: (n) => "Room " + n, habColch: (n) => "Mattress in space " + n,
      habPiso: (p) => (p === 3 ? "3rd" : "4th") + " floor of the east stand of the National Stadium",
      habNota: "Assigned by the organisers. If your room changes, what “My registration” says is what counts.",
    },
    fr: {
      ficha: "Ma ronde et ma table", fichaTexto: "Le QR de votre badge vous amène ici : votre table, votre couleur et votre adversaire à chaque ronde, à jour avec chess-results.", fichaAccion: "Trouver ma table →",
      titulo: "Ma ronde et ma table", cerrar: "Fermer", etiqueta: "Votre nom, comme sur le badge (Nom, Prénom)", buscar: "Chercher",
      ayuda: "Le QR de votre badge contient déjà votre nom. Cela change à chaque ronde : ouvrez-le de nouveau (ou scannez le QR) quand l’appariement est publié.",
      sigues: (n) => "Vous accompagnez " + n + " : ici, vous voyez son échiquier, sa couleur et son adversaire à chaque ronde. Scannez de nouveau le QR de votre badge quand l’appariement est publié.",
      buscando: "Recherche dans les appariements…", sinTorneos: "Les appariements apparaissent ici dès que l’arbitre publie la ronde 1 (le 26 décembre ; le U14, le 27).",
      sinTorneosTuyo: "Votre appariement apparaît ici dès que l’arbitre publie la ronde 1.", cuando: (n, f, h) => "Le " + n + " commence le " + f + " à " + h + ".",
      error: "Impossible de lire chess-results pour le moment. Réessayez dans un moment.", noEsta: (n) => "Nous n’avons pas trouvé « " + n + " » dans les tournois du Metropolitano. Vérifiez qu’il est écrit comme sur chess-results : Nom, Prénom.",
      varios: "Il y a plusieurs noms semblables. Lequel êtes-vous ?", sinPareo: "L’appariement de la ronde 1 n’est pas encore publié.", ronda: (r) => "Ronde " + r, mesa: (m) => "Table " + m,
      blancas: "Vous jouez les Blancs", negras: "Vous jouez les Noirs", bye: "Vous êtes exempt cette ronde (bye).", rival: "Adversaire", resultado: "Résultat", puesto: (p, pts) => "Vous êtes à la place " + p + " avec " + pts + (pts === "1" ? " point." : " points."),
      dgt: "Cette table a un échiquier électronique : la partie est retransmise en direct.", dgtVer: "Voir la partie en direct →", dgtTitulo: "Partie en direct", antes: "Rondes précédentes",
      conB: "avec les Blancs", conN: "avec les Noirs", contra: "contre", gano: "victoire", tablas: "nulle", perdio: "défaite", sinJugar: "non jouée", libre: "exempt", noJugo: "pas de partie", punto: (n) => n + " point",
      hora: (f, h) => "Commence le " + f + " à " + h + ".", actualizado: (h) => "Mis à jour à " + h + ". Relu chaque minute.", viejo: "chess-results ne répond pas : voici la dernière lecture.",
      verTodo: "Voir toute la ronde sur chess-results →", sinElo: "sans Elo",
      pqTitulo: "Parking", pqSi: "✓ PARKING : OUI", pqPlaca: (p) => "Plaque " + p, pqPlacas: (a, b) => "Plaques " + a + " ou " + b, pqUno: "Une seule place : un véhicule à la fois.",
      pqDias: (d) => "Jours : " + d, pqHoySi: "✓ Aujourd’hui est l’un de ses jours de parking.", pqHoyNo: "⚠ Aujourd’hui n’est pas l’un de ses jours de parking.",
      pqNota: "L’entrée est enregistrée à l’accréditation, avec la liste des organisateurs.",
      habTitulo: "Hébergement", habCuarto: (n) => "Chambre " + n, habColch: (n) => "Matelas dans l’espace " + n,
      habPiso: (p) => (p === 3 ? "3e" : "4e") + " étage de la tribune est du Stade national",
      habNota: "Attribuée par les organisateurs. Si votre chambre change, c’est « Mon inscription » qui fait foi.",
    },
  };

  // «9:00 a. m.» ya termina en punto: la frase no lleva otro.
  const conPunto = (s) => (/\.$/.test(s) ? s : s + ".");
  // `suyos`: los torneos del jugador según el QR (["A", "BLITZ"]), para decirle
  // la fecha de SU ronda 1 mientras su torneo no está en chess-results.
  let idioma = "es", nombre = "", sigue = false, elegido = null, suyos = [], temporizador = null, pidiendo = 0;
  // El parqueo que trae el QR ({ placas, dias }), o null. No se guarda en el
  // aparato: lo dice el QR que se acaba de escanear, nada más.
  let parqueo = null;
  // La habitación del albergue que trae el QR («310» o «C1»), o null. Igual que
  // el parqueo: lo dice el QR, no se guarda. Ver «El QR del gafete dice en qué
  // habitación duerme».
  let habitacion = null;
  const CLAVES = ["A", "B", "U14", "BLITZ"];
  const soloClaves = (l) => [...new Set((Array.isArray(l) ? l : []).map((k) => String(k).toUpperCase()).filter((k) => CLAVES.includes(k)))];
  const t = () => TX[idioma] || TX.es;
  const $ = (id) => document.getElementById(id);
  function el(tag, clase, texto) { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }

  /* ---------- los nombres ---------- */
  // Sin tildes, mayúsculas, signos ni el orden de las palabras: «Solís, Ana
  // Mora» y «MORA SOLIS, ANA» son el mismo nombre.
  function palabras(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9ñ ]+/g, " ").split(/\s+/).filter(Boolean);
  }
  const clave = (s) => palabras(s).sort().join(" ");
  // Igual, o todas las palabras buscadas están en el nombre (le falta un segundo apellido).
  function parecido(buscado, nombre2) {
    const a = palabras(buscado), b = palabras(nombre2);
    return a.length >= 2 && a.every((w) => b.includes(w));
  }

  // El torneo de las bases que es cada torneo de chess-results, por su texto.
  function torneoDe(texto) {
    const s = String(texto || "");
    if (/blitz/i.test(s)) return "BLITZ";
    if (/(u|sub)[\s-]?14/i.test(s)) return "U14";
    if (/(^|[^A-Za-z])B([^A-Za-z]|$)/.test(s)) return "B";
    if (/(^|[^A-Za-z])A([^A-Za-z]|$)/.test(s)) return "A";
    return "";
  }

  /* ---------- lo que se le pide a chess-results ---------- */
  async function leer() {
    const una = async (modalidad) => {
      const { data, error } = await window.sb.functions.invoke("sala-jugadores", { body: { clave: SALA, modalidad } });
      if (error || !data || !Array.isArray(data.torneos)) throw error || new Error("respuesta rara");
      return data;
    };
    const primera = await una("clasico");
    const torneos = primera.modalidad === "clasico" ? primera.torneos.slice() : [];
    for (const m of (primera.modalidades || []).filter((m) => m !== "clasico")) {
      const d = m === primera.modalidad ? primera : await una(m);
      if (d.modalidad === m) torneos.push(...d.torneos);
    }
    return torneos.filter((x) => Array.isArray(x.jugadores));
  }

  // Dónde está la persona en cada torneo: [{ torneo, jugador }].
  function buscarEn(torneos, buscado) {
    const exactos = [], parecidos = [];
    for (const tor of torneos) for (const j of tor.jugadores) {
      if (elegido ? clave(j.nombre) === elegido : clave(j.nombre) === clave(buscado)) exactos.push({ torneo: tor, jugador: j });
      else if (!elegido && parecido(buscado, j.nombre)) parecidos.push({ torneo: tor, jugador: j });
    }
    return exactos.length ? exactos : parecidos;
  }

  /* ---------- las rondas anteriores ---------- */
  // Lo que chess-results pone en el cuadro cruzado: «23w1» (con el 23, blancas,
  // ganó), «9b½», «12w+» (sin jugarse), «-1» (bye de un punto), «-0» (no jugó).
  function leerCasilla(s) {
    const v = String(s || "").replace(/\s+/g, "");
    let m = /^(\d+)([wb])([10½+-])$/i.exec(v);
    if (m) return { no: Number(m[1]), blancas: m[2].toLowerCase() === "w", puntos: m[3] === "+" ? "1" : m[3] === "-" ? "0" : m[3], sinJugar: /[+-]/.test(m[3]) };
    m = /^-([10½+-])$/.exec(v);
    return m ? { no: 0, puntos: m[1] === "+" ? "1" : m[1] === "-" ? "0" : m[1] } : null;
  }
  function anteriores(tor, j, hasta) {
    const T = t();
    const filas = (Array.isArray(j.r) ? j.r : []).slice(0, Math.max(0, hasta - 1)).map((s, i) => {
      const x = leerCasilla(s);
      if (!x) return null;
      if (!x.no) return T.ronda(i + 1) + ": " + (x.puntos === "0" ? T.noJugo : T.libre + " (" + T.punto(x.puntos) + ")");
      const rival = tor.jugadores.find((y) => y.no === x.no);
      const que = x.puntos === "1" ? T.gano : x.puntos === "½" ? T.tablas : T.perdio;
      return T.ronda(i + 1) + ": " + que + " (" + x.puntos + ") " + (x.blancas ? T.conB : T.conN)
        + (rival ? " " + T.contra + " " + [rival.titulo, rival.nombre].filter(Boolean).join(" ") + (rival.elo ? " (" + rival.elo + ")" : "") : "")
        + (x.sinJugar ? ", " + T.sinJugar : "");
    }).filter(Boolean);
    if (!filas.length) return null;
    const c = el("div", "text-sm space-y-1"); c.dataset.anteriores = "";
    const ul = el("ul", "space-y-1");
    filas.forEach((f) => ul.append(el("li", "", f)));
    c.append(el("p", "font-semibold", T.antes), ul);
    return c;
  }

  /* ---------- el tablero electrónico (la transmisión de Lichess) ---------- */
  // Por torneo y ronda, lo último que se leyó: { leido, ronda, partidas }. La
  // tarjeta se pinta con eso y se completa sola cuando llega lo nuevo.
  const transmitidas = {};
  let salasLeidas = null;
  function salasDeLichess() {
    if (!salasLeidas) salasLeidas = window.SalasTorneo.listar().catch(() => { salasLeidas = null; return []; });
    return salasLeidas;
  }
  // La sala que creó «Pareo para DGT» para ese torneo: la que lo lleva en su pizarra.
  async function leerTransmision(tnr, ronda) {
    const L = window.LichessTransmision;
    if (!L || !window.SalasTorneo || !/^\d+$/.test(String(tnr))) return null;
    const suya = new RegExp("/tnr" + tnr + "\\.aspx", "i");
    const sala = (await salasDeLichess() || []).find((s) => s.tipo === "lichess" && s.lichess_id && s.visible !== false
      && (Array.isArray(s.pizarras) ? s.pizarras : []).some((p) => suya.test(String((p && p.url) || ""))));
    if (!sala) { salasLeidas = null; return null; }   // puede crearse después: la próxima vuelta la vuelve a buscar
    const r = (await L.rondas(sala.lichess_id)).rondas.find((x) => x.numero === ronda);
    return r ? { ronda: r, partidas: await L.partidas(r.id) } : null;
  }
  function partidaDe(tnr, ronda, nombre2) {
    const x = transmitidas[tnr + "|" + ronda];
    if (!x || !x.partidas) return null;
    // Sin una jugada ni el reloj es una mesa sin tablero (o que no ha empezado).
    const p = x.partidas.find((g) => (g.ultima || g.blancas.reloj != null || g.negras.reloj != null) && [g.blancas, g.negras].some((q) => clave(q.nombre) === clave(nombre2) || parecido(q.nombre, nombre2) || parecido(nombre2, q.nombre)));
    if (!p || !/^[A-Za-z0-9]{8}$/.test(p.id || "")) return null;
    const base = /^https:\/\/lichess\.org\/broadcast\//.test(x.ronda.url) ? x.ronda.url.replace(/\/$/, "") : "https://lichess.org/broadcast/-/-/" + x.ronda.id;
    return base + "/" + p.id;
  }
  function pintarTablero(caja, tor, ronda, nombre2) {
    const url = partidaDe(tor.tnr, ronda, nombre2);
    if (!url || caja.childElementCount) return;
    const T = t();
    caja.append(el("p", "font-semibold", "📡 " + T.dgt));
    const a = el("a", "metro-boton inline-block mt-1", T.dgtVer); a.href = url; a.dataset.visor = T.dgtTitulo;
    caja.append(a);
  }
  function buscarTablero(caja, tor, ronda, nombre2) {
    pintarTablero(caja, tor, ronda, nombre2);
    // Ya se sabe que se transmite: no hace falta preguntarle otra vez a Lichess.
    if (caja.childElementCount) return;
    const k = tor.tnr + "|" + ronda;
    const x = transmitidas[k] || (transmitidas[k] = { leido: 0, pedido: null });
    if (Date.now() - x.leido > REFRESCO_MS - 5000) {
      x.leido = Date.now();
      x.pedido = leerTransmision(tor.tnr, ronda).then((d) => { if (d) Object.assign(x, d); }).catch(() => { /* sin Lichess, la tarjeta queda como estaba */ });
    }
    // Si la tarjeta se volvió a pintar con el pedido en camino, le llega a la nueva.
    x.pedido.then(() => pintarTablero(caja, tor, ronda, nombre2));
  }

  /* ---------- la ventanita ---------- */
  function armar() {
    if ($("mi-ronda")) return;
    const d = el("dialog", "metro-ventana"); d.id = "mi-ronda"; d.setAttribute("aria-labelledby", "mi-ronda-titulo"); d.setAttribute("data-no-traducir", "");
    const cab = el("div", "metro-ventana-cabeza"); const h2 = el("h2"); h2.id = "mi-ronda-titulo";
    const b = el("button", "metro-boton"); b.type = "button"; b.dataset.cerrar = ""; b.id = "mi-ronda-cerrar";
    cab.append(h2, b);
    const cu = el("div", "metro-ventana-cuerpo space-y-4");
    const f = el("form", "flex flex-wrap items-end gap-2"); f.id = "mi-ronda-form";
    const caja = el("div", "flex-1 min-w-[14rem]");
    const lab = el("label", "block text-sm font-semibold mb-1"); lab.htmlFor = "mi-ronda-nombre"; lab.id = "mi-ronda-etiqueta";
    const inp = el("input", "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2.5 text-brand-800 dark:text-brand-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"); inp.id = "mi-ronda-nombre"; inp.autocomplete = "name"; inp.maxLength = 80;
    caja.append(lab, inp);
    const btn = el("button", "metro-boton"); btn.type = "submit"; btn.id = "mi-ronda-buscar";
    f.append(caja, btn);
    const ayuda = el("p", "text-sm"); ayuda.id = "mi-ronda-ayuda";
    const res = el("div", "space-y-4"); res.id = "mi-ronda-resultado"; res.setAttribute("aria-live", "polite");
    const pie = el("p", "text-xs"); pie.id = "mi-ronda-pie";
    const pq = el("div"); pq.id = "mi-ronda-parqueo";
    const hb = el("div"); hb.id = "mi-ronda-habitacion";
    cu.append(pq, hb, f, ayuda, res, pie);
    d.append(cab, cu);
    document.querySelector("main").append(d);
    f.addEventListener("submit", (ev) => { ev.preventDefault(); const otro = inp.value.trim(); if (clave(otro) !== clave(nombre)) suyos = []; nombre = otro; elegido = null; guardar(); consultar(); });
    d.addEventListener("close", () => { clearInterval(temporizador); temporizador = null; });
  }

  function guardar() { try { localStorage.setItem(GUARDADO, JSON.stringify({ nombre, elegido, suyos })); } catch (e) { /* sin almacenamiento */ } }
  function recordar() { try { const g = JSON.parse(localStorage.getItem(GUARDADO) || "null"); if (g && typeof g.nombre === "string") { nombre = g.nombre; elegido = typeof g.elegido === "string" ? g.elegido : null; suyos = soloClaves(g.suyos); } } catch (e) { /* nada */ } }

  function textosFijos() {
    $("mi-ronda-titulo").textContent = "🎯 " + t().titulo;
    $("mi-ronda-cerrar").textContent = t().cerrar;
    $("mi-ronda-etiqueta").textContent = t().etiqueta;
    $("mi-ronda-buscar").textContent = t().buscar;
    $("mi-ronda-ayuda").textContent = sigue && nombre ? t().sigues(nombre) : t().ayuda;
    $("mi-ronda-nombre").value = nombre;
  }

  /* ---------- el parqueo del QR ---------- */
  // Un recuadro verde y grande, para que quien cuida la entrada lo vea de un
  // vistazo: «SÍ TIENE PARQUEO», la placa en letra grande, sus días y si hoy
  // es uno de ellos. Ver «El QR del gafete dice si tiene parqueo».
  function cajaParqueo() {
    const T = t();
    const c = el("section", "metro-parqueo"); c.setAttribute("role", "status");
    c.append(el("p", "metro-parqueo-si", T.pqSi));
    const [a, b] = parqueo.placas;
    c.append(el("p", "metro-parqueo-placa", b ? T.pqPlacas(a, b) : T.pqPlaca(a)));
    if (b) c.append(el("p", "", T.pqUno));
    if (parqueo.dias.length) {
      c.append(el("p", "font-semibold", T.pqDias(parqueo.dias.map((d) => new Date(d + "T12:00:00-06:00").toLocaleDateString(LOCALES[idioma], { weekday: "short", day: "numeric", timeZone: "America/Costa_Rica" })).join(", "))));
      const hoy = window.HoraCR ? window.HoraCR.hoy() : "";
      if (R() && R().DIAS_PARQUEO.includes(hoy)) c.append(el("p", "metro-parqueo-hoy", parqueo.dias.includes(hoy) ? T.pqHoySi : T.pqHoyNo));
    }
    c.append(el("p", "text-sm", T.pqNota));
    return c;
  }
  function pintarParqueo() {
    for (const id of ["mi-ronda-parqueo", "mi-parqueo-cuerpo"]) {
      const caja = $(id);
      if (!caja) continue;
      caja.textContent = "";
      if (parqueo) caja.append(cajaParqueo());
    }
  }
  /* ---------- la habitación del QR ---------- */
  function cajaHabitacion(conTitulo) {
    const T = t();
    const c = el("section", "metro-caja space-y-1"); c.setAttribute("role", "status"); c.dataset.habitacion = habitacion;
    const zona = /^C/.test(habitacion);
    if (conTitulo) c.append(el("p", "text-sm font-semibold", "🛏️ " + T.habTitulo));
    c.append(el("p", "text-3xl font-bold", zona ? T.habColch(habitacion) : T.habCuarto(habitacion)));
    const piso = zona ? null : Number(habitacion.charAt(0));
    if (piso === 3 || piso === 4) c.append(el("p", "font-semibold", T.habPiso(piso)));
    c.append(el("p", "text-sm", T.habNota));
    return c;
  }
  function pintarHabitacion() {
    for (const id of ["mi-ronda-habitacion", "mi-parqueo-habitacion", "mi-habitacion-cuerpo"]) {
      const caja = $(id);
      if (!caja) continue;
      caja.textContent = "";
      if (habitacion) caja.append(cajaHabitacion(id !== "mi-habitacion-cuerpo"));
    }
  }
  const habitacionDe = (params) => { const h = String(params.h || "").toUpperCase(); return /^(\d{3}|C\d{1,3})$/.test(h) ? h : null; };
  // La ventanita del QR de quien no juega ni tiene parqueo, pero duerme en el albergue (#gafete=<nombre>&h=…).
  function abrirHabitacion(quien) {
    if (!$("mi-habitacion")) {
      const d = el("dialog", "metro-ventana"); d.id = "mi-habitacion"; d.setAttribute("aria-labelledby", "mi-habitacion-titulo"); d.setAttribute("data-no-traducir", "");
      const cab = el("div", "metro-ventana-cabeza"); const h2 = el("h2"); h2.id = "mi-habitacion-titulo";
      const b = el("button", "metro-boton"); b.type = "button"; b.dataset.cerrar = ""; b.id = "mi-habitacion-cerrar";
      cab.append(h2, b);
      const cu = el("div", "metro-ventana-cuerpo space-y-4");
      const n = el("p", "text-xl font-bold"); n.id = "mi-habitacion-nombre";
      const caja = el("div"); caja.id = "mi-habitacion-cuerpo";
      cu.append(n, caja); d.append(cab, cu);
      document.querySelector("main").append(d);
    }
    $("mi-habitacion-titulo").textContent = "🛏️ " + t().habTitulo;
    $("mi-habitacion-cerrar").textContent = t().cerrar;
    if (quien != null) $("mi-habitacion-nombre").textContent = quien;
    pintarHabitacion();
    const d = $("mi-habitacion");
    if (!d.open) d.showModal();
    history.replaceState(null, "", location.pathname + location.search);
  }

  // Lo que trae el QR: «&p=ABC123,MOT456» y «&d=26,27» (días de diciembre).
  function parqueoDe(params) {
    const placas = String(params.p || "").split(",").map((x) => x.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10)).filter(Boolean).slice(0, 2);
    if (!placas.length) return null;
    const todos = R() ? R().DIAS_PARQUEO : [];
    const dias = String(params.d || "").split(",").map((n) => todos.find((d) => Number(d.slice(8)) === Number(n))).filter(Boolean);
    return { placas, dias: [...new Set(dias)].sort() };
  }

  // La ventanita de quien no juega y trae parqueo (#parqueo=<nombre>&p=…).
  function abrirParqueo(quien) {
    if (!$("mi-parqueo")) {
      const d = el("dialog", "metro-ventana"); d.id = "mi-parqueo"; d.setAttribute("aria-labelledby", "mi-parqueo-titulo"); d.setAttribute("data-no-traducir", "");
      const cab = el("div", "metro-ventana-cabeza"); const h2 = el("h2"); h2.id = "mi-parqueo-titulo";
      const b = el("button", "metro-boton"); b.type = "button"; b.dataset.cerrar = ""; b.id = "mi-parqueo-cerrar";
      cab.append(h2, b);
      const cu = el("div", "metro-ventana-cuerpo space-y-4");
      const n = el("p", "text-xl font-bold"); n.id = "mi-parqueo-nombre";
      const caja = el("div"); caja.id = "mi-parqueo-cuerpo";
      const hb = el("div"); hb.id = "mi-parqueo-habitacion";
      cu.append(n, caja, hb); d.append(cab, cu);
      document.querySelector("main").append(d);
    }
    $("mi-parqueo-titulo").textContent = "🚗 " + t().pqTitulo;
    $("mi-parqueo-cerrar").textContent = t().cerrar;
    if (quien != null) $("mi-parqueo-nombre").textContent = quien;
    pintarParqueo();
    pintarHabitacion();
    const d = $("mi-parqueo");
    if (!d.open) d.showModal();
    history.replaceState(null, "", location.pathname + location.search);
  }

  const horaCorta = (x) => new Date(x).toLocaleTimeString(LOCALES[idioma], { hour: "numeric", minute: "2-digit", timeZone: "America/Costa_Rica" });
  const fechaLarga = (x) => new Date(x).toLocaleDateString(LOCALES[idioma], { weekday: "long", day: "numeric", month: "long", timeZone: "America/Costa_Rica" });

  // «El Metropolitano Blitz empieza el miércoles 30 de diciembre a las 4:00 p. m.»
  function cuandoEmpieza(k) {
    const r = R() ? R().rondas(k)[0] : null;
    return r ? t().cuando(R().TORNEOS[k].nombre, fechaLarga(r.inicio), horaCorta(r.inicio)) : "";
  }
  // Sus torneos (los del QR) que todavía no están en chess-results.
  const faltan = (torneos) => suyos.filter((k) => !torneos.some((x) => torneoDe(x.texto) === k));
  function avisoSinPareo(caja, ks) {
    caja.append(el("p", "", t().sinTorneosTuyo));
    ks.forEach((k) => { const s = cuandoEmpieza(k); if (s) caja.append(el("p", "font-semibold", s)); });
  }

  function tarjeta({ torneo: tor, jugador: j }) {
    const T = t();
    const c = el("section", "metro-caja space-y-2");
    c.append(el("h3", "font-bold text-lg", tor.texto || ""));
    const p = tor.pareo;
    const m = p && Array.isArray(p.mesas) ? p.mesas.find((x) => (x.blancas && x.blancas.no === j.no) || (x.negras && x.negras.no === j.no)) : null;
    if (!p || !p.ronda) c.append(el("p", "", T.sinPareo));
    else if (!m) c.append(el("p", "", T.ronda(p.ronda) + ": " + T.bye));
    else if (!m.negras) c.append(el("p", "font-semibold", T.ronda(p.ronda) + " · " + T.bye));
    else {
      const blancas = m.blancas.no === j.no;
      const rival = blancas ? m.negras : m.blancas;
      const rj = tor.jugadores.find((x) => x.no === rival.no);
      const grande = el("p", "text-2xl font-bold", T.ronda(p.ronda) + " · " + T.mesa(m.mesa));
      c.append(grande, el("p", "font-semibold", (blancas ? "♔ " : "♚ ") + (blancas ? T.blancas : T.negras)));
      c.append(el("p", "", T.rival + ": " + [rival.titulo, rival.nombre].filter(Boolean).join(" ") + " (" + (rj && rj.elo ? rj.elo : T.sinElo) + ")"));
      if (m.resultado && !/^\s*-\s*$/.test(m.resultado)) c.append(el("p", "", T.resultado + ": " + m.resultado));
      const dgt = el("div"); dgt.dataset.tableroElectronico = "";
      c.append(dgt);
      buscarTablero(dgt, tor, p.ronda, j.nombre);
      const clave2 = torneoDe(tor.texto);
      const r = clave2 && R() ? R().rondas(clave2)[p.ronda - 1] : null;
      if (r) c.append(el("p", "text-sm", T.hora(fechaLarga(r.inicio), horaCorta(r.inicio))));
    }
    if (j.puesto && j.puntos != null && j.puntos !== "") c.append(el("p", "text-sm", T.puesto(j.puesto, j.puntos)));
    const previas = p && p.ronda ? anteriores(tor, j, p.ronda) : null;
    if (previas) c.append(previas);
    if (tor.url) {
      const a = el("a", "text-sm underline font-semibold", T.verTodo);
      a.href = String(tor.url).replace(/&art=1\b/, "&art=2"); a.dataset.visor = tor.texto || T.titulo;
      c.append(a);
    }
    return c;
  }

  async function consultar() {
    const caja = $("mi-ronda-resultado"), pie = $("mi-ronda-pie");
    if (!nombre) { caja.textContent = ""; pie.textContent = ""; return; }
    const n = ++pidiendo;
    if (!caja.childElementCount) caja.textContent = t().buscando;
    let torneos;
    try { torneos = await leer(); }
    catch (e) { if (n === pidiendo) { caja.textContent = t().error; pie.textContent = ""; } return; }
    if (n !== pidiendo) return;
    caja.textContent = "";
    if (!torneos.length) { if (suyos.length) avisoSinPareo(caja, suyos); else caja.textContent = t().sinTorneos; pie.textContent = ""; return; }
    const hallados = buscarEn(torneos, nombre);
    const personas = [...new Set(hallados.map((h) => clave(h.jugador.nombre)))];
    const pendientes = faltan(torneos);
    // Aún no está en chess-results porque su torneo todavía no se cargó: no es que el nombre esté mal.
    if (!hallados.length && pendientes.length === suyos.length && suyos.length) avisoSinPareo(caja, pendientes);
    else if (!hallados.length) caja.textContent = t().noEsta(nombre);
    else if (personas.length > 1) {
      caja.append(el("p", "font-semibold", t().varios));
      const ul = el("ul", "grid sm:grid-cols-2 gap-2");
      for (const k of personas) {
        const h = hallados.find((x) => clave(x.jugador.nombre) === k);
        const li = el("li"); const b = el("button", "metro-boton w-full text-left", h.jugador.nombre + (h.jugador.fed ? " (" + h.jugador.fed + ")" : "") + " · " + (h.torneo.texto || ""));
        b.type = "button"; b.addEventListener("click", () => { elegido = k; nombre = h.jugador.nombre; $("mi-ronda-nombre").value = nombre; guardar(); consultar(); });
        li.append(b); ul.append(li);
      }
      caja.append(ul);
    } else {
      hallados.forEach((h) => caja.append(tarjeta(h)));
      // Juega dos torneos y uno todavía no está en chess-results: su fecha.
      pendientes.forEach((k) => { const c = el("section", "metro-caja space-y-2"); c.append(el("h3", "font-bold text-lg", R() ? R().TORNEOS[k].nombre : k), el("p", "", t().sinPareo), el("p", "text-sm", cuandoEmpieza(k))); caja.append(c); });
    }
    pie.textContent = t().actualizado(horaCorta(Date.now())) + (torneos.some((x) => x.viejo) ? " " + t().viejo : "");
  }

  // Abre la ventanita; con `desdeQr`, el nombre que trae el QR manda sobre el
  // guardado. Desde la ficha deja una entrada en el historial («Atrás» la
  // cierra); desde la dirección (el QR) no, para que cerrarla no saque a nadie
  // de la página: solo se limpia el nombre de la dirección.
  // `sigueQr`: el QR es el de un acompañante (`&s=1`): el nombre es el del
  // jugador que acompaña, y la ayuda lo dice.
  function abrir(desdeQr, porDireccion, torneosQr, sigueQr) {
    armar();
    if (desdeQr != null) { nombre = desdeQr; elegido = null; suyos = soloClaves(torneosQr); sigue = !!sigueQr; guardar(); }
    else { parqueo = null; habitacion = null; sigue = false; }
    textosFijos();
    pintarParqueo();
    pintarHabitacion();
    const d = $("mi-ronda");
    if (!d.open) d.showModal();
    if (porDireccion) history.replaceState(null, "", location.pathname + location.search + "#mi-ronda");
    else if (!history.state || history.state.metroVentana !== "mi-ronda") history.pushState({ metroVentana: "mi-ronda" }, "", "#mi-ronda");
    clearInterval(temporizador);
    temporizador = setInterval(() => { if (d.open) consultar(); }, REFRESCO_MS);
    $("mi-ronda-resultado").textContent = "";
    consultar();
    if (!nombre) $("mi-ronda-nombre").focus();
  }

  // La dirección del QR: «mi-ronda», «mi-ronda=<nombre>» o, desde el
  // 28/11, «mi-ronda=<nombre>&t=A,BLITZ» (sus torneos; el nombre va con
  // encodeURIComponent, así que un «&» suyo nunca corta). Desde el 29/11,
  // con parqueo, además «&p=ABC123,MOT456&d=26,27»; y quien no juega y tiene
  // parqueo, «parqueo=<nombre>&p=…&d=…».
  function deDireccion(id) {
    const m = /^(mi-ronda|parqueo|gafete)(?:=([^&]*)((?:&[a-z]=[A-Za-z0-9,]*)*))?$/.exec(id || "");
    if (!m) return false;
    let n = null;
    if (m[2] != null) { try { n = decodeURIComponent(m[2]).slice(0, 80).trim(); } catch (e) { n = null; } }
    const params = {};
    (m[3] || "").split("&").filter(Boolean).forEach((kv) => { const [k, v] = kv.split("="); params[k] = v; });
    parqueo = parqueoDe(params);
    habitacion = habitacionDe(params);
    // Desde el 16/12/2026, «&h=310»: la habitación confirmada en el albergue. El
    // QR de quien no juega ni tiene parqueo (#gafete=…) solo abre algo si la trae.
    if (m[1] === "gafete") { if (!habitacion) return false; abrirHabitacion(n); return true; }
    if (m[1] === "parqueo") { if (!parqueo) return false; abrirParqueo(n); return true; }
    abrir(n, true, params.t ? params.t.split(",") : [], params.s === "1");
    return true;
  }

  // La ficha de «Todo el torneo» y los textos, en el idioma de la página.
  function pintar(nuevo, cajaFicha) {
    idioma = TX[nuevo] ? nuevo : "es";
    if (cajaFicha) {
      cajaFicha.textContent = "";
      const a = el("a", "metro-ficha"); a.href = "#mi-ronda"; a.dataset.tono = "1";
      const e = el("span", "metro-ficha-emoji", "🎯"); e.setAttribute("aria-hidden", "true");
      a.append(e, el("span", "metro-ficha-titulo", t().ficha), el("span", "metro-ficha-texto", t().fichaTexto), el("span", "metro-ficha-accion", t().fichaAccion));
      a.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); abrir(null); });
      cajaFicha.append(a);
    }
    if ($("mi-ronda")) { textosFijos(); if ($("mi-ronda").open) consultar(); }
    if ($("mi-parqueo")) { $("mi-parqueo-titulo").textContent = "🚗 " + t().pqTitulo; $("mi-parqueo-cerrar").textContent = t().cerrar; }
    if ($("mi-habitacion")) { $("mi-habitacion-titulo").textContent = "🛏️ " + t().habTitulo; $("mi-habitacion-cerrar").textContent = t().cerrar; }
    pintarParqueo();
    pintarHabitacion();
  }

  recordar();
  return { pintar, deDireccion, abrir, clave, parecido, torneoDe, buscarEn, leerCasilla };
})();

/*! rev bfb5bbb0d2d82f9f */
