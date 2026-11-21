/* La pantalla de los televisores del Hotel del Sur (pantalla-hotel.html),
 * para la Eliminatoria JDN de Pérez Zeledón 2026 (22/11/2026).
 *
 * Pasa sola por: la bienvenida (con cómo va cada torneo), el pareo de la
 * ronda de cada torneo, la clasificación de cada categoría y, si una cámara
 * de Notara transmite, las partidas en vivo (tablero-vivo.html dentro de la
 * página). Cada sección, 15 s; si no cabe, en varias páginas.
 *
 * Los torneos los lee js/torneo-pareo-datos.js con la configuración de
 * js/jdn-pz.js (los mismos de la página del torneo). Pregunta cada 15 s si
 * algo cambió (liviano) y relee entera cada 2 min. Todo texto ajeno entra por
 * textContent.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const SEG = 15000, POR_PAGINA = 12, FILAS_CLASIF = 14;
  const CODIGO = /^[a-hjkmnp-z2-9]{8}$/;
  let torneos = [], camaras = [], diapos = [], i = -1, timer = null;

  function el(tag, cls, texto) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texto != null) n.textContent = texto;
    return n;
  }
  const corto = (t) => {
    const c = String(t.texto || "").replace(/^.*JDN CCDRPZ\s*[–-]?\s*/i, "").trim() || String(t.texto || "");
    // Las categorías de menor a mayor: el torneo publicado como «U20-U16» se lee «U16-U20».
    return /^U\d+(\s*-\s*U\d+)+$/i.test(c) ? c.split(/\s*-\s*/).sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1))).join("-") : c;
  };

  function reloj() {
    $("ph-reloj").textContent = new Date().toLocaleTimeString("es-CR", { timeZone: "America/Costa_Rica", hour: "numeric", minute: "2-digit" });
  }

  function estadoDe(t) {
    if (t.terminado) return "Terminó · " + t.rondas + " rondas";
    if (!t.pareo) return t.jugadores.length + " jugadores · el pareo de la ronda 1 sale pronto";
    const hechas = t.pareo.mesas.filter((m) => m.resultado).length;
    return "Ronda " + t.pareo.ronda + " de " + t.rondas + " · " + hechas + " de " + t.pareo.mesas.length + " partidas terminadas";
  }

  function bienvenida() {
    const c = el("div", "ph-bienvenida");
    const img = el("img");
    img.src = "img/hotel-del-sur/bienvenida.webp";
    img.alt = "Hotel del Sur";
    const der = el("div");
    der.append(el("h2", null, "¡Bienvenidos al Hotel del Sur!"));
    const ul = el("ul", "ph-estado");
    if (!torneos.length) ul.append(el("li", null, "Los torneos aparecen aquí apenas el árbitro los publique."));
    torneos.forEach((t) => { const li = el("li"); li.append(el("strong", null, corto(t) + ": "), estadoDe(t)); ul.append(li); });
    der.append(ul);
    c.append(img, der);
    return c;
  }

  function nombre(p) { return p ? (p.titulo ? p.titulo + " " : "") + p.nombre : "Bye"; }
  // Una mitad de la pantalla: el pareo (blancas · resultado · negras) de un torneo.
  function mesas(t, desde) {
    const c = el("div");
    const hechas = t.pareo.mesas.filter((m) => m.resultado).length;
    c.append(el("p", "ph-subtitulo", "Ronda " + t.pareo.ronda + " de " + t.rondas + " · " + hechas + " de " + t.pareo.mesas.length + " terminadas"));
    const col = el("div", "ph-lista");
    const pts = new Map(t.jugadores.map((j) => [j.no, j.puntos]));
    const cab = el("div", "ph-mesa ph-mesa-cab");
    cab.append(el("div", "n", "Mesa"), el("div", null, "Blancas"), el("div", "r", "Res."), el("div", null, "Negras"));
    col.append(cab);
    t.pareo.mesas.slice(desde, desde + POR_PAGINA).forEach((m) => {
      const f = el("div", "ph-mesa");
      const lado = (p, color, gana) => {
        const d = el("div", gana ? "gana" : "");
        d.classList.add("ph-lado");
        if (p) d.append(el("span", "ph-color " + color));
        const nom = el("span", "ph-nombre", nombre(p));
        nom.title = nombre(p);
        d.append(nom);
        // Los puntos de antes de la ronda; en la primera son todos 0 y no se ponen.
        if (p && t.ronda > 0) d.append(el("span", "pts", "(" + (pts.get(p.no) || "0") + ")"));
        return d;
      };
      const r = m.resultado;
      const res = el("div", "r" + (r ? "" : " juega"), r === "bye" ? "bye" : r || "en juego");
      f.append(el("div", "n", String(m.mesa)), lado(m.blancas, "b", /^1 /.test(r) || r === "+ - -"), res, lado(m.negras, "n", / 1$/.test(r) || r === "- - +"));
      col.append(f);
    });
    c.append(col);
    return c;
  }

  // Una mitad: la clasificación de una categoría, desde el puesto base+1.
  function clasificacion(t, grupo, lista, base) {
    const c = el("div");
    const tabla = el("table", "ph-tabla");
    const cab = el("tr");
    [t.ronda > 0 ? "Puesto" : "N.º", "Jugador", "Elo", "Pts"].forEach((h) => { const th = el("th", null, h); th.scope = "col"; cab.append(th); });
    const thead = el("thead"); thead.append(cab); tabla.append(thead);
    const cuerpo = el("tbody");
    lista.forEach((j, k) => {
      const tr = el("tr", base + k < 3 && t.ronda > 0 ? "podio" : "");
      tr.append(el("td", "num", String(base + k + 1)), el("td", null, nombre(j)), el("td", "elo", j.elo ? String(j.elo) : "—"), el("td", "num", j.puntos));
      cuerpo.append(tr);
    });
    tabla.append(cuerpo);
    c.append(el("p", "ph-subtitulo", "Clasificación " + grupo + " · " + (t.ronda > 0 ? "tras " + t.ronda + (t.ronda === 1 ? " ronda" : " rondas") : "orden inicial")), tabla);
    return c;
  }

  // Las páginas de un torneo, para su mitad: primero el pareo, después la
  // clasificación de cada categoría.
  function paginasDe(t) {
    const pareo = [], p = [];
    if (t.pareo) for (let k = 0; k < t.pareo.mesas.length; k += POR_PAGINA) { const desde = k; pareo.push(() => mesas(t, desde)); }
    const orden = (window.TorneoPagina && window.TorneoPagina.ordenGrupos) || [];
    const grupos = [...new Set(t.jugadores.map((j) => j.grupo))].sort((a, b) => orden.indexOf(a) - orden.indexOf(b));
    grupos.forEach((g) => {
      const lista = t.jugadores.filter((j) => j.grupo === g).sort((a, b) => a.puesto - b.puesto);
      // Repartida parejo entre sus páginas: 16 jugadores son 8 y 8, no 14 y 2.
      const tam = Math.ceil(lista.length / Math.max(1, Math.ceil(lista.length / FILAS_CLASIF)));
      for (let k = 0; k < lista.length; k += tam) { const base = k, parte = lista.slice(k, k + tam); p.push(() => clasificacion(t, g, parte, base)); }
    });
    return { pareo, clasificacion: p };
  }

  // Los dos torneos a la vez, uno en cada mitad: cada mitad pasa por sus
  // páginas y vuelve a empezar; la pantalla dura lo que dure la más larga.
  function armar() {
    const d = [{ titulo: "Bienvenidos", pintar: bienvenida }];
    // Las dos mitades van a la par: primero el pareo de los dos, después las
    // clasificaciones de los dos (la mitad con menos páginas vuelve a empezar).
    const porTorneo = torneos.map((t) => ({ t, paginas: paginasDe(t) }));
    [["pareo", "Pareo de la ronda"], ["clasificacion", "Clasificación"]].forEach(([fase, nombreFase]) => {
      const n = Math.max(0, ...porTorneo.map((x) => x.paginas[fase].length));
      for (let k = 0; k < n; k++) {
        const vuelta = k;
        d.push({ titulo: nombreFase, pintar: () => {
          const c = el("div", "ph-mitades");
          porTorneo.forEach(({ t, paginas }) => {
            const m = el("section", "ph-mitad");
            m.append(el("h2", "ph-torneo", corto(t)));
            const lista = paginas[fase];
            if (lista.length) m.append(lista[vuelta % lista.length]());
            else m.append(el("p", "ph-subtitulo", fase === "pareo" ? "El pareo de la ronda 1 sale en cuanto lo publique el árbitro." : ""));
            c.append(m);
          });
          return c;
        } });
      }
    });
    camaras.forEach((c) => d.push({ titulo: "Partidas en vivo", vivo: c }));
    diapos = d;
  }

  function mostrar() {
    if (!diapos.length) armar();
    i = (i + 1) % diapos.length;
    const s = diapos[i];
    $("ph-seccion").textContent = s.titulo;
    const vivo = $("ph-vivo");
    if (s.vivo) {
      // «&pantalla»: solo las mesas que transmiten, sin el menú del sitio.
      const url = "tablero-vivo.html#" + s.vivo.codigo + "&t=" + encodeURIComponent(s.vivo.torneo) + "&pantalla";
      let f = vivo.querySelector("iframe");
      if (!f || f.dataset.url !== url) { vivo.textContent = ""; f = el("iframe"); f.title = "Partidas en vivo"; f.src = url; f.dataset.url = url; vivo.append(f); }
      vivo.hidden = false;
      $("ph-contenido").textContent = "";
    } else {
      vivo.hidden = true;
      try { $("ph-contenido").replaceChildren(s.pintar()); } catch (e) { $("ph-contenido").textContent = ""; }
    }
    const p = $("ph-puntos");
    p.style.transition = "none"; p.style.width = "0";
    requestAnimationFrame(() => { p.style.transition = "width " + SEG / 1000 + "s linear"; p.style.width = "100%"; });
    clearTimeout(timer);
    timer = setTimeout(mostrar, s.vivo ? SEG * 3 : SEG);
    // Si a los 10 s esa cámara no transmite ninguna partida, se pasa a lo
    // siguiente: no se dejan 45 s de «todavía no se transmite».
    if (s.vivo) {
      const esta = i;
      setTimeout(() => {
        const f = vivo.querySelector("iframe");
        let vacia = false;
        try { vacia = !!(f && f.contentDocument && f.contentDocument.querySelector(".tv-vacio")); } catch (e) { /* otro origen: se deja */ }
        if (vacia && i === esta && diapos[i] === s) mostrar();
      }, 10000);
    }
  }

  async function leer() {
    try {
      const r = await window.TorneoPareoDatos.leer();
      torneos = r.torneos || [];
      const ids = torneos.map((t) => t.tnr);
      camaras = [];
      if (ids.length) {
        const { data } = await window.sb.from("pareo_publicados").select("id, camaras:datos->>camaras").in("id", ids);
        camaras = (data || []).filter((x) => CODIGO.test(x.camaras || "")).map((x) => ({ codigo: x.camaras, torneo: x.id }));
      }
      armar();
      if (i >= diapos.length) i = -1;
    } catch (e) { /* sin conexión: queda lo último */ }
  }

  async function cambio() {
    try { if (await window.TorneoPareoDatos.cambio()) await leer(); } catch (e) { /* sin conexión */ }
  }

  function qr() {
    const s = window.QrSvg && window.QrSvg.dibujar("https://ajedrez-integral.com/jdn-pz-2026.html", "Código QR de la página del torneo", { marca: true });
    if (s) $("ph-qr").append(s);
  }

  reloj(); setInterval(reloj, 10000);
  qr();
  leer().then(mostrar);
  setInterval(cambio, SEG);
  setInterval(leer, 120000);
  // Doble clic o F: pantalla completa (el televisor no siempre la da sin un gesto).
  const completa = () => { if (!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); };
  document.addEventListener("dblclick", completa);
  document.addEventListener("keydown", (e) => { if (e.key === "f" || e.key === "F") completa(); if (e.key === "ArrowRight") mostrar(); });
})();

/*! rev bfb5bbb0d2d82f9f */
