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
  const SEG = 15000, POR_PAGINA = 14, FILAS_CLASIF = 12;
  const CODIGO = /^[a-hjkmnp-z2-9]{8}$/;
  let torneos = [], camaras = [], diapos = [], i = -1, timer = null;

  function el(tag, cls, texto) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texto != null) n.textContent = texto;
    return n;
  }
  const corto = (t) => String(t.texto || "").replace(/^.*JDN CCDRPZ\s*[–-]?\s*/i, "") || t.texto;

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
  function mesas(t, desde) {
    const c = el("div");
    c.append(el("p", "ph-subtitulo", "Blancas · Resultado · Negras"));
    const col = el("div", "ph-columnas");
    const pts = new Map(t.jugadores.map((j) => [j.no, j.puntos]));
    t.pareo.mesas.slice(desde, desde + POR_PAGINA).forEach((m) => {
      const f = el("div", "ph-mesa");
      const lado = (p, color, gana) => {
        const d = el("div", gana ? "gana" : "");
        d.append(el("span", "ph-color " + color), nombre(p));
        if (p) d.append(" ", el("span", "pts", "(" + (pts.get(p.no) || "0") + ")"));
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

  function clasificacion(t, grupo, lista) {
    const c = el("div");
    const tabla = el("table", "ph-tabla");
    const cab = el("tr");
    [t.ronda > 0 ? "Puesto" : "N.º", "Jugador", "Elo", "Puntos"].forEach((h) => { const th = el("th", null, h); th.scope = "col"; cab.append(th); });
    const thead = el("thead"); thead.append(cab); tabla.append(thead);
    const cuerpo = el("tbody");
    lista.forEach((j, k) => {
      const tr = el("tr", k < 3 && t.ronda > 0 ? "podio" : "");
      tr.append(el("td", "num", String(k + 1)), el("td", null, nombre(j)), el("td", null, j.elo ? String(j.elo) : "—"), el("td", "num", j.puntos));
      cuerpo.append(tr);
    });
    tabla.append(cuerpo);
    c.append(el("p", "ph-subtitulo", t.ronda > 0 ? "Tras " + t.ronda + (t.ronda === 1 ? " ronda" : " rondas") : "Orden inicial"), tabla);
    return c;
  }

  function armar() {
    const d = [{ titulo: "Bienvenidos", pintar: bienvenida }];
    torneos.forEach((t) => {
      if (t.pareo) for (let k = 0; k < t.pareo.mesas.length; k += POR_PAGINA) {
        const desde = k;
        d.push({ titulo: corto(t) + " · Ronda " + t.pareo.ronda, pintar: () => mesas(t, desde) });
      }
      const orden = (window.TorneoPagina && window.TorneoPagina.ordenGrupos) || [];
      const grupos = [...new Set(t.jugadores.map((j) => j.grupo))].sort((a, b) => orden.indexOf(a) - orden.indexOf(b));
      grupos.forEach((g) => {
        const lista = t.jugadores.filter((j) => j.grupo === g).sort((a, b) => a.puesto - b.puesto);
        for (let k = 0; k < lista.length; k += FILAS_CLASIF) {
          const parte = lista.slice(k, k + FILAS_CLASIF).map((j) => j);
          const base = k;
          d.push({ titulo: "Clasificación · " + g, pintar: () => { const n = clasificacion(t, g, parte); n.querySelectorAll("td.num:first-child").forEach((td, x) => { td.textContent = String(base + x + 1); }); return n; } });
        }
      });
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
      const url = "tablero-vivo.html#" + s.vivo.codigo + "&t=" + encodeURIComponent(s.vivo.torneo);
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
