/* El motor de las escenas de la sala de control de las cámaras del
 * Metropolitano 2026 (metropolitano-camaras.html): dibuja en un lienzo de
 * 1280 × 720 una escena armada a gusto, como en OBS. Una sola copia para la
 * grabadora (lo que sale al aire, js/metropolitano-camaras.js) y el editor
 * (la vista previa y el programa, js/metropolitano-escenas.js). Aquí vive
 * también EL MARCO del torneo (las hojas arriba y la franja azul abajo), que
 * usa además el mosaico automático.
 *
 * Una escena: { id, nombre, fuentes: [fuente] }, y al aire, además,
 * transicion: "corte" | "fundido". Cada fuente tiene id, tipo, x, y, w, h (en
 * los píxeles del lienzo) y oculto, y según su tipo:
 *   camara  numero, ajuste ("contener" | "cubrir"), rotulo
 *   marco   (nada: las hojas y la franja, estiradas a su caja)
 *   texto   texto, tam, color, fondo ("" = sin fondo), alinear, negrita
 *   imagen  imagen (el id de la imagen guardada), ajuste
 *   tablero torneo, mesa, nombres, girar
 *   tabla   torneo, que ("clasificacion" | "ronda"), ronda (0 = la última),
 *           filas, desde
 * La forma la valida también la base (interno.metropolitano_escena_error):
 * lo que no valga allá no se guarda.
 *
 *   MetroEscenasMotor.dibujar(x, escena, datos)  datos: {
 *       video(numero) → <video> o null, imagen(id) → imagen o null,
 *       partida(torneo, mesa) → { fen, blancas, negras, resultado,
 *         relojes: { blancas, negras } (segundos) o null, turno,
 *         ultima: { desde, hasta, numero, texto } o null } o null,
 *       tabla(torneo, que, ronda) → { titulo, columnas, filas } o null }
 *   MetroEscenasMotor.dibujarMarco(x, textoDerecha)
 *   MetroEscenasMotor.plantillas(numeros) → [{ nombre, fuentes }]
 *   MetroEscenasMotor.conJugadores(texto, datos) → el texto con cada
 *     «{blancas A 1}» / «{negras A 1}» cambiado por el nombre del jugador,
 *     y cada «{cuenta A}» (o «{cuenta}», la ronda más próxima de cualquier
 *     torneo) por la cuenta regresiva: «Ronda 3 en 12:34»
 *
 * Las piezas se dibujan con las letras de ajedrez de Unicode (♚♛♜♝♞♟, con
 * el selector de texto para que no salgan como emoji): el sitio no tiene
 * imágenes de piezas. Ninguna posición se inventa: el tablero dibuja lo que
 * trae Lichess, leído con chess.js (js/metropolitano-escenas-datos.js).
 *
 * Ver «La sala de control como un OBS: escenas» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroEscenasMotor = (function () {
  "use strict";
  const LIENZO = { w: 1280, h: 720, cuadros: 24 };
  // Los colores son los de la imagen del torneo (img/metropolitano-2026/compartir.jpg):
  // blanco sobre #1d134d da 16,8:1 y #d6e2f5 sobre #1d134d, 12,8:1 (WCAG AA).
  const MARCO = {
    arriba: 56, abajo: 104,
    azul: "#1d134d", fondo: "#100a2e", claro: "#d6e2f5",
    titulo: "XLVII Torneo Internacional 2026",
    lugar: "26 al 30 de diciembre · Estadio Nacional, La Sabana, Costa Rica",
    letra: '"League Spartan", "Arial Narrow", system-ui, sans-serif',
  };
  const TIPOS = {
    camara: "Cámara", marco: "Marco del torneo", texto: "Texto", imagen: "Imagen",
    tablero: "Tablero", tabla: "Clasificación o ronda",
  };

  // ------------------------------------------------------------- el marco

  const imagenes = {};
  function cargarImagen(nombre, src, listo) {
    const img = new Image();
    img.onload = () => { imagenes[nombre] = listo ? listo(img) : img; };
    img.src = src;
  }
  // La marca de agua es gris: se pasa a blanco para que se lea sobre el azul.
  function enBlanco(img) {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = "#fff";
    x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  function prepararMarco() {
    if (imagenes.pedidas) return;
    imagenes.pedidas = true;
    cargarImagen("hojas", "img/metropolitano-2026/hojas-arriba.jpg");
    cargarImagen("logo", "img/metropolitano-2026/logo-blanco.png");
    cargarImagen("marca", "img/marca-agua-ajedrez-integral.png", enBlanco);
    if (window.FontFace && document.fonts) {
      new FontFace("League Spartan", "url(fonts/gafetes/league-spartan-700.ttf)", { weight: "700" })
        .load().then((f) => document.fonts.add(f)).catch(() => { /* queda la letra del sistema */ });
    }
  }
  const hoyCR = () => new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", weekday: "long", day: "numeric", month: "long" }).format(new Date());

  // El marco sobre todo el lienzo; derecha: lo que va debajo del día (qué cámaras, o la escena).
  function dibujarMarco(x, derecha) {
    prepararMarco();
    const W_ = LIENZO.w, H_ = LIENZO.h;
    const h = imagenes.hojas;
    if (h) x.drawImage(h, 0, 0, h.naturalWidth, h.naturalWidth * MARCO.arriba / W_, 0, 0, W_, MARCO.arriba);
    else { x.fillStyle = MARCO.azul; x.fillRect(0, 0, W_, MARCO.arriba); }
    const y0 = H_ - MARCO.abajo;
    x.fillStyle = MARCO.azul;
    x.fillRect(0, y0, W_, MARCO.abajo);
    let izq = 28;
    const logo = imagenes.logo;
    if (logo) {
      const lh = 76, lw = logo.naturalWidth * lh / logo.naturalHeight;
      x.drawImage(logo, izq, y0 + (MARCO.abajo - lh) / 2, lw, lh);
      izq += lw + 26;
    }
    let der = W_ - 28;
    const marca = imagenes.marca;
    if (marca) {
      const mh = 70, mw = marca.width * mh / marca.height;
      x.globalAlpha = 0.9;
      x.drawImage(marca, der - mw, y0 + (MARCO.abajo - mh) / 2, mw, mh);
      x.globalAlpha = 1;
      der -= mw + 24;
    }
    const dia = hoyCR().replace(/^./, (l) => l.toUpperCase());
    const cuales = String(derecha || "");
    x.textAlign = "right";
    x.fillStyle = MARCO.claro;
    x.font = "600 20px system-ui, sans-serif";
    x.fillText(cuales, der, y0 + 76);
    let anchoDer = x.measureText(cuales).width;
    x.fillStyle = "#fff";
    x.font = "700 24px " + MARCO.letra;
    x.fillText(dia, der, y0 + 44);
    anchoDer = Math.max(anchoDer, x.measureText(dia).width);
    x.textAlign = "left";
    const cabe = der - anchoDer - 24 - izq;
    x.fillStyle = "#fff";
    let t = 34;
    do { x.font = "700 " + t + "px " + MARCO.letra; t -= 2; } while (t > 18 && x.measureText(MARCO.titulo).width > cabe);
    x.fillText(MARCO.titulo, izq, y0 + 48, cabe);
    x.fillStyle = MARCO.claro;
    t = 20;
    do { x.font = "600 " + t + "px system-ui, sans-serif"; t -= 1; } while (t > 13 && x.measureText(MARCO.lugar).width > cabe);
    x.fillText(MARCO.lugar, izq, y0 + 80, cabe);
  }

  // ------------------------------------------------------------- las fuentes

  // Una imagen (o un video) dentro de su caja: entera ("contener") o llenándola ("cubrir").
  function encajar(x, img, iw, ih, f, ajuste) {
    if (!iw || !ih) return null;
    const k = ajuste === "cubrir" ? Math.max(f.w / iw, f.h / ih) : Math.min(f.w / iw, f.h / ih);
    const w = iw * k, h = ih * k;
    const r = { x: f.x + (f.w - w) / 2, y: f.y + (f.h - h) / 2, w, h };
    x.save();
    x.beginPath();
    x.rect(f.x, f.y, f.w, f.h);
    x.clip();
    x.drawImage(img, r.x, r.y, w, h);
    x.restore();
    return r;
  }

  function rotulo(x, texto, izq, abajo) {
    x.font = "bold 22px system-ui, sans-serif";
    x.textAlign = "left";
    x.textBaseline = "alphabetic";
    const ancho = x.measureText(texto).width;
    x.fillStyle = "rgba(0,0,0,0.65)";
    x.fillRect(izq + 10, abajo - 46, ancho + 20, 34);
    x.fillStyle = "#fff";
    x.fillText(texto, izq + 20, abajo - 21);
  }

  function aviso(x, f, texto) {
    x.fillStyle = "#1f2937";
    x.fillRect(f.x, f.y, f.w, f.h);
    x.fillStyle = "#e5e7eb";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = "600 " + Math.max(12, Math.min(24, f.h / 8)) + "px system-ui, sans-serif";
    x.fillText(texto, f.x + f.w / 2, f.y + f.h / 2, f.w - 16);
    x.textBaseline = "alphabetic";
  }

  function camara(x, f, d) {
    const v = d.video && d.video(f.numero);
    const hay = v && v.readyState >= 2 && v.videoWidth > 0;
    if (!hay) { aviso(x, f, "Cámara " + f.numero + " · sin señal"); return; }
    const r = encajar(x, v, v.videoWidth, v.videoHeight, f, f.ajuste);
    if (f.rotulo) rotulo(x, "Cámara " + f.numero, Math.max(f.x, r.x), Math.min(f.y + f.h, r.y + r.h));
  }

  // Parte el texto en renglones que quepan en ancho.
  function renglones(x, texto, ancho) {
    const out = [];
    for (const parrafo of String(texto).split("\n")) {
      let linea = "";
      for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
        const prueba = linea ? linea + " " + palabra : palabra;
        if (linea && x.measureText(prueba).width > ancho) { out.push(linea); linea = palabra; } else linea = prueba;
      }
      out.push(linea);
    }
    return out;
  }

  // En un texto, «{blancas A 1}» o «{negras A 1}» es el nombre del jugador de
  // esa mesa, de la partida de Lichess: cambia solo con cada ronda. Sin
  // partida, una raya (nada se inventa).
  const JUGADOR = /\{(blancas|negras)\s+([A-Za-z0-9]+)\s+(\d+)\}/g;
  // «{cuenta A}»: cuánto falta para la siguiente ronda del torneo A, según el
  // horario de las bases; «{cuenta}», la más próxima de todos (con el nombre
  // del torneo). Se dibuja en cada cuadro, así que corre sola.
  const CUENTA = /\{cuenta(?:\s+([A-Za-z0-9]+))?\}/gi;
  const dos = (v) => String(v).padStart(2, "0");
  function cuanto(s) {
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    if (d) return d + (d === 1 ? " día y " : " días y ") + h + ":" + dos(m) + ":" + dos(x);
    return (h ? h + ":" + dos(m) : String(m)) + ":" + dos(x);
  }
  function cuentaRegresiva(torneo, d) {
    const r = d && d.siguiente && d.siguiente(torneo || null);
    if (!r) return "Sin más rondas";
    return (torneo ? "" : r.torneoNombre + " · ") + r.nombre + " en " + cuanto(r.faltan);
  }
  function conJugadores(t, d) {
    return String(t || "").replace(JUGADOR, (_, color, torneo, mesa) => {
      const p = d && d.partida && d.partida(torneo, Number(mesa));
      return (p && p[color]) || "—";
    }).replace(CUENTA, (_, torneo) => cuentaRegresiva(torneo, d));
  }

  function texto(x, f, d) {
    if (f.fondo) { x.fillStyle = f.fondo; x.fillRect(f.x, f.y, f.w, f.h); }
    const tam = f.tam || 40;
    x.font = (f.negrita ? "700 " : "500 ") + tam + "px " + MARCO.letra;
    const pad = Math.round(tam * 0.3);
    const solo = /^\s*\{(blancas|negras)\s+([A-Za-z0-9]+)\s+(\d+)\}\s*$/.exec(f.texto || "");
    if (solo) {
      // Un nombre solo («{blancas A 1}»): con su bandera delante, en un renglón.
      const p = d && d.partida && d.partida(solo[2], Number(solo[3]));
      const nombre = p && p[solo[1]] ? p[solo[1]] + conElo(p, solo[1]) : "—";
      const iso = p && p.banderas && p.banderas[solo[1]];
      const bh = Math.round(tam * 0.8), bw = iso ? Math.round(bh * 4 / 3) + Math.round(tam * 0.3) : 0;
      const tw = Math.min(x.measureText(nombre).width, f.w - 2 * pad - bw);
      const total = bw + tw;
      const x0 = f.alinear === "izquierda" ? f.x + pad : f.alinear === "derecha" ? f.x + f.w - pad - total : f.x + (f.w - total) / 2;
      const yb = f.y + (f.h - tam * 1.2) / 2 + tam * 0.95;
      x.save();
      x.beginPath(); x.rect(f.x, f.y, f.w, f.h); x.clip();
      if (iso) dibujarBandera(x, iso, x0, yb - tam * 0.78, bh);
      x.textAlign = "left";
      x.fillStyle = f.color || "#ffffff";
      x.fillText(nombre, x0 + bw, yb, Math.max(10, f.w - 2 * pad - bw));
      x.restore();
      return;
    }
    const lineas = renglones(x, conJugadores(f.texto, d), f.w - 2 * pad);
    const alto = tam * 1.2;
    let y = f.y + (f.h - lineas.length * alto) / 2 + tam * 0.95;
    const al = f.alinear === "izquierda" ? "left" : f.alinear === "derecha" ? "right" : "center";
    const px = al === "left" ? f.x + pad : al === "right" ? f.x + f.w - pad : f.x + f.w / 2;
    x.textAlign = al;
    x.fillStyle = f.color || "#ffffff";
    x.save();
    x.beginPath(); x.rect(f.x, f.y, f.w, f.h); x.clip();
    for (const l of lineas) { x.fillText(l, px, y, f.w - 2 * pad); y += alto; }
    x.restore();
    x.textAlign = "left";
  }

  function imagen(x, f, d) {
    const img = d.imagen && d.imagen(f.imagen);
    if (!img) { aviso(x, f, "Imagen sin cargar"); return; }
    encajar(x, img, img.naturalWidth || img.width, img.naturalHeight || img.height, f, f.ajuste);
  }

  // Las piezas, con el selector de texto (U+FE0E) para que no salgan como emoji.
  const PIEZA = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  const CLARA = "#f0d9b5", OSCURA = "#b58863";
  const ULTIMA = "rgba(155,199,0,0.41)";   // el verde de la última jugada en Lichess

  function filasDeFen(fen) {
    const tablero = String(fen || "").split(" ")[0].split("/");
    if (tablero.length !== 8) return null;
    return tablero.map((fila) => {
      const out = [];
      for (const ch of fila) {
        if (/[1-8]/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push(null);
        else out.push(ch);
      }
      return out.length === 8 ? out : null;
    });
  }

  function tablero(x, f, d) {
    const p = d.partida && d.partida(f.torneo, f.mesa);
    const conNombres = f.nombres !== false;
    const franja = conNombres ? Math.max(18, Math.min(34, f.h * 0.07)) : 0;
    // Debajo de los nombres, la franja de la jugada («Jugada 7 · última: 7… d6»).
    const franjaJ = conNombres ? Math.round(franja * 0.85) : 0;
    // A la izquierda, la barra de la evaluación (solo si se permite: ver
    // js/metropolitano-escenas-datos.js, con 15 min o más de retraso).
    const barra = p && p.conEval ? Math.max(8, Math.round(Math.min(f.w, f.h) * 0.035)) : 0;
    const hueco = barra ? 4 : 0;
    const lado = Math.max(8, Math.min(f.w - barra - hueco, f.h - 2 * franja - franjaJ));
    const bx = f.x + (f.w - lado - barra - hueco) / 2 + barra + hueco, by = f.y + (f.h - lado - 2 * franja - franjaJ) / 2 + franja;
    const filas = p && filasDeFen(p.fen);
    if (!filas) {
      aviso(x, { x: bx, y: by, w: lado, h: lado }, "Mesa " + f.mesa + " · " + f.torneo + ": sin partida");
      return;
    }
    if (barra) barraEvaluacion(x, p.evaluacion, bx - hueco - barra, by, barra, lado, f.girar);
    const c = lado / 8;
    x.textAlign = "center";
    x.textBaseline = "middle";
    for (let fi = 0; fi < 8; fi++) {
      for (let co = 0; co < 8; co++) {
        const rf = f.girar ? 7 - fi : fi, rc = f.girar ? 7 - co : co;
        x.fillStyle = (fi + co) % 2 ? OSCURA : CLARA;
        x.fillRect(bx + co * c, by + fi * c, c + 0.5, c + 0.5);
        // La última jugada: sus dos casillas, como en Lichess.
        const casilla = "abcdefgh"[rc] + (8 - rf);
        if (p.ultima && (casilla === p.ultima.desde || casilla === p.ultima.hasta)) {
          x.fillStyle = ULTIMA;
          x.fillRect(bx + co * c, by + fi * c, c + 0.5, c + 0.5);
        }
        const pieza = filas[rf][rc];
        if (!pieza) continue;
        const blanca = pieza === pieza.toUpperCase();
        x.font = Math.round(c * 0.82) + 'px "Segoe UI Symbol", "DejaVu Sans", "Noto Sans Symbols 2", serif';
        const letra = PIEZA[pieza.toLowerCase()] + "\uFE0E";
        const px = bx + co * c + c / 2, py = by + fi * c + c * 0.54;
        x.lineWidth = Math.max(1.5, c * 0.05);
        x.strokeStyle = blanca ? "#111827" : "#f9fafb";
        x.strokeText(letra, px, py);
        x.fillStyle = blanca ? "#ffffff" : "#111827";
        x.fillText(letra, px, py);
      }
    }
    x.textBaseline = "alphabetic";
    if (conNombres) {
      const res = p.resultado && p.resultado !== "*" ? "  " + p.resultado.replace("1/2-1/2", "½-½") : "";
      const arriba = f.girar ? "blancas" : "negras", abajo = f.girar ? "negras" : "blancas";
      franjaJugador(x, p, arriba, bx, by - franja, lado, franja, "");
      franjaJugador(x, p, abajo, bx, by + lado, lado, franja, res);
      // La jugada: blanco sobre el azul del torneo (16,8:1).
      const yj = by + lado + franja;
      x.fillStyle = MARCO.azul;
      x.fillRect(bx, yj, lado, franjaJ);
      x.fillStyle = "#ffffff";
      x.font = "600 " + Math.round(franjaJ * 0.66) + "px system-ui, sans-serif";
      x.textAlign = "center";
      const u = p.ultima;
      const jugada = !u ? "Sin jugadas todavía"
        : (p.turno ? "Jugada " + (p.turno === "blancas" ? u.numero + 1 : u.numero) + " · " : "") + "última: " + u.texto;
      // La evaluación va también escrita: la barra sola no dice cuánto.
      const ev = !p.conEval ? "" : " · Motor: " + (p.evaluacion ? textoEvaluacion(p.evaluacion) : "calculando…");
      x.fillText(jugada + ev, bx + lado / 2, yj + franjaJ * 0.7, lado - 12);
      x.textAlign = "left";
    }
  }

  // La evaluación, como en js/pareo-dgt-evaluacion.js (su única copia, si está).
  const EV = () => window.PareoDGTEvaluacion;
  const textoEvaluacion = (v) => (EV() ? EV().texto(v) : "");

  // La barra: lo blanco es de las blancas (abajo, salvo con el tablero
  // girado); sin evaluación todavía, mitad y mitad.
  function barraEvaluacion(x, v, bxb, by, ancho, alto, girar) {
    const parte = v && EV() ? EV().blancas(v) / 100 : 0.5;
    const hb = Math.round(alto * parte);
    x.fillStyle = "#312e2b";
    x.fillRect(bxb, by, ancho, alto);
    x.fillStyle = "#ffffff";
    if (girar) x.fillRect(bxb, by, ancho, hb);
    else x.fillRect(bxb, by + alto - hb, ancho, hb);
    x.strokeStyle = "rgba(0,0,0,0.6)";
    x.lineWidth = 1;
    x.strokeRect(bxb + 0.5, by + 0.5, ancho - 1, alto - 1);
  }

  // « · 2310» después del nombre, si se sabe su Elo.
  const conElo = (p, color) => (p && p.elos && p.elos[color] ? " · " + p.elos[color] : "");

  // Las banderas (img/banderas/, las de los gafetes), cargadas una vez.
  // Devuelve el ancho dibujado (0 si no hay bandera o todavía no cargó).
  const banderas = new Map();
  function dibujarBandera(x, iso, bx, by, alto) {
    const B = window.GafetesBanderas;
    if (!iso || !B) return 0;
    let img = banderas.get(iso);
    if (!img) { img = new Image(); img.src = B.ruta(iso); banderas.set(iso, img); }
    if (!img.complete || !img.naturalWidth) return 0;
    const ancho = Math.round(alto * 4 / 3);
    x.drawImage(img, bx, by, ancho, alto);
    x.strokeStyle = "rgba(255,255,255,0.5)";
    x.lineWidth = 1;
    x.strokeRect(bx + 0.5, by + 0.5, ancho - 1, alto - 1);
    return ancho;
  }

  // «1:29:50» o «4:05» (sin horas si no hacen falta).
  function relojTexto(seg) {
    const s = Math.max(0, Math.floor(seg));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    const dos = (n) => String(n).padStart(2, "0");
    return h ? h + ":" + dos(m) + ":" + dos(r) : m + ":" + dos(r);
  }

  // La franja de un jugador: su color, su nombre y, a la derecha, su reloj. El
  // reloj del que está pensando va en amarillo (#f0b429, con #1d134d encima:
  // 8,9:1) y corre; el otro, en blanco sobre negro.
  function franjaJugador(x, p, color, bx, y, lado, franja, despues) {
    x.fillStyle = "rgba(0,0,0,0.7)";
    x.fillRect(bx, y, lado, franja);
    const tam = Math.round(franja * 0.7);
    const base = y + franja * 0.72;
    let finNombre = bx + lado - 6;
    const seg = p.relojes ? p.relojes[color] : null;
    if (seg != null) {
      x.font = "700 " + tam + 'px ui-monospace, "Cascadia Mono", Consolas, monospace';
      const texto = relojTexto(seg);
      const ancho = x.measureText(texto).width + 12;
      const juega = p.turno === color;
      const cx = bx + lado - ancho - 2;
      x.fillStyle = juega ? "#f0b429" : "rgba(255,255,255,0.12)";
      x.fillRect(cx, y + 2, ancho, franja - 4);
      x.fillStyle = juega ? MARCO.azul : "#ffffff";
      x.textAlign = "left";
      x.fillText(texto, cx + 6, base);
      finNombre = cx - 8;
    }
    x.font = "600 " + tam + "px system-ui, sans-serif";
    x.textAlign = "left";
    x.fillStyle = "#fff";
    const pieza = color === "blancas" ? "♔ " : "♚ ";
    x.fillText(pieza, bx + 6, base);
    let xn = bx + 6 + x.measureText(pieza).width;
    const bw = dibujarBandera(x, p.banderas && p.banderas[color], xn, y + franja * 0.2, franja * 0.6);
    if (bw) xn += bw + 6;
    x.fillStyle = "#fff";
    x.fillText((p[color] || "") + conElo(p, color) + despues, xn, base, Math.max(10, finNombre - xn));
  }

  function tabla(x, f, d) {
    const t = d.tabla && d.tabla(f.torneo, f.que, f.ronda || 0);
    x.fillStyle = "rgba(16,10,46,0.88)";
    x.fillRect(f.x, f.y, f.w, f.h);
    if (!t) { aviso(x, f, (f.que === "ronda" ? "Ronda" : "Clasificación") + " de " + f.torneo + ": sin datos todavía"); return; }
    const desde = Math.max(1, f.desde || 1) - 1;
    const filas = t.filas.slice(desde, desde + (f.filas || 10));
    const n = filas.length + 1.6;
    const alto = Math.min(48, f.h / Math.max(n, 4));
    const tam = Math.max(10, Math.min(30, alto * 0.62));
    const pad = tam * 0.6;
    x.textBaseline = "middle";
    x.fillStyle = "#f0b429";
    x.font = "700 " + Math.round(tam * 1.05) + "px " + MARCO.letra;
    x.textAlign = "left";
    x.fillText(t.titulo, f.x + pad, f.y + alto * 0.8, f.w - 2 * pad);
    // Anchos: las columnas con «*» al final del nombre se estiran; las demás, a su medida.
    const cols = t.columnas;
    x.font = "600 " + Math.round(tam) + "px system-ui, sans-serif";
    const medida = cols.map((c, i) => c.ancho ? 0 : Math.max(x.measureText(c.nombre).width, ...filas.map((fl) => x.measureText(String(fl[i] || "")).width)) + pad);
    const fijo = medida.reduce((a, b) => a + b, 0);
    const libres = cols.filter((c) => c.ancho).length || 1;
    const resto = Math.max(40, (f.w - 2 * pad - fijo) / libres);
    const anchos = cols.map((c, i) => (c.ancho ? resto : medida[i]));
    let y = f.y + alto * 1.6 + alto / 2;
    x.save();
    x.beginPath(); x.rect(f.x, f.y, f.w, f.h); x.clip();
    filas.forEach((fl, k) => {
      if (k % 2 === 0) { x.fillStyle = "rgba(255,255,255,0.07)"; x.fillRect(f.x, y - alto / 2, f.w, alto); }
      let px = f.x + pad;
      cols.forEach((c, i) => {
        x.fillStyle = c.claro ? MARCO.claro : "#ffffff";
        x.textAlign = c.derecha ? "right" : "left";
        x.fillText(String(fl[i] == null ? "" : fl[i]), c.derecha ? px + anchos[i] - pad / 2 : px, y, anchos[i] - pad / 2);
        px += anchos[i];
      });
      y += alto;
    });
    x.restore();
    x.textBaseline = "alphabetic";
    x.textAlign = "left";
  }

  const DIBUJO = { camara, marco: null, texto, imagen, tablero, tabla };

  function dibujar(x, escena, datos) {
    const d = datos || {};
    x.globalAlpha = 1;
    x.fillStyle = MARCO.fondo;
    x.fillRect(0, 0, LIENZO.w, LIENZO.h);
    for (const f of (escena && escena.fuentes) || []) {
      if (f.oculto) continue;
      if (f.tipo === "marco") {
        x.save();
        x.translate(f.x, f.y);
        x.scale(f.w / LIENZO.w, f.h / LIENZO.h);
        dibujarMarco(x, escena.nombre);
        x.restore();
        continue;
      }
      const fn = DIBUJO[f.tipo];
      if (fn) { x.save(); fn(x, f, d); x.restore(); }
    }
  }

  // ------------------------------------------------------------- plantillas

  let cuenta = 0;
  const nuevoId = (largo) => Array.from(crypto.getRandomValues(new Uint8Array(largo || 10)), (b) => (b % 36).toString(36)).join("");
  const idFuente = () => (++cuenta).toString(36) + nuevoId(4);

  // Las fuentes nuevas, con sus valores de entrada.
  function fuenteNueva(tipo, extra) {
    const base = { id: idFuente(), tipo, x: 340, y: 160, w: 600, h: 340, oculto: false };
    const porTipo = {
      camara: { numero: 1, ajuste: "contener", rotulo: false },
      marco: { x: 0, y: 0, w: LIENZO.w, h: LIENZO.h },
      texto: { texto: "Texto nuevo", tam: 48, color: "#ffffff", fondo: "#1d134d", alinear: "centro", negrita: true, h: 120 },
      imagen: { imagen: "", ajuste: "contener" },
      tablero: { torneo: "A", mesa: 1, nombres: true, girar: false, x: 440, y: 80, w: 400, h: 520 },
      tabla: { torneo: "A", que: "clasificacion", ronda: 0, filas: 10, desde: 1, x: 760, y: 70, w: 500, h: 530 },
    };
    return Object.assign(base, porTipo[tipo] || {}, extra || {});
  }

  // El área de las cámaras dentro del marco, repartida en cuadros.
  function reparto(n) {
    if (n <= 1) return [1, 1];
    if (n === 2) return [2, 1];
    if (n <= 4) return [2, 2];
    if (n <= 6) return [3, 2];
    return [3, 3];
  }
  const AREA = { x: 0, y: MARCO.arriba, w: LIENZO.w, h: LIENZO.h - MARCO.arriba - MARCO.abajo };

  function plantillas(numeros) {
    const ns = numeros && numeros.length ? numeros.slice(0, 9) : [1];
    const n1 = ns[0];
    const marco = () => fuenteNueva("marco");
    const cam = (numero, caja, extra) => fuenteNueva("camara", Object.assign({ numero }, caja, extra || {}));
    const [cols, filas] = reparto(ns.length);
    const cw = AREA.w / cols, ch = AREA.h / filas;
    return [
      { nombre: "Una cámara con el marco", fuentes: [cam(n1, AREA), marco()] },
      { nombre: "Cámara y tablero", fuentes: [cam(n1, { x: 0, y: AREA.y, w: 800, h: AREA.h }), fuenteNueva("tablero", { x: 820, y: AREA.y + 8, w: 440, h: AREA.h - 16 }), marco()] },
      // Los dos jugadores, cada uno con su cámara, y su partida en medio.
      { nombre: "Dos jugadores y su tablero", fuentes: [
        cam(n1, { x: 0, y: AREA.y + 40, w: 400, h: AREA.h - 80 }, { ajuste: "cubrir" }),
        fuenteNueva("tablero", { x: 408, y: AREA.y + 8, w: 464, h: AREA.h - 16 }),
        cam(ns[1] || n1, { x: 880, y: AREA.y + 40, w: 400, h: AREA.h - 80 }, { ajuste: "cubrir" }),
        // El nombre de cada uno, debajo de su cámara (el de la izquierda, el
        // de blancas; si las cámaras están al revés, se cambia el texto).
        fuenteNueva("texto", { texto: "{blancas A 1}", tam: 26, x: 0, y: AREA.y + AREA.h - 92, w: 400, h: 48 }),
        fuenteNueva("texto", { texto: "{negras A 1}", tam: 26, x: 880, y: AREA.y + AREA.h - 92, w: 400, h: 48 }),
        marco(),
      ] },
      { nombre: "Cámara y clasificación", fuentes: [cam(n1, { x: 0, y: AREA.y, w: 760, h: AREA.h }), fuenteNueva("tabla", { x: 770, y: AREA.y + 8, w: 500, h: AREA.h - 16 }), marco()] },
      { nombre: "Cuatro tableros", fuentes: [1, 2, 3, 4].map((m, i) => fuenteNueva("tablero", { mesa: m, x: (i % 2) * 640 + 120, y: AREA.y + Math.floor(i / 2) * (AREA.h / 2), w: 400, h: AREA.h / 2 })).concat(marco()) },
      { nombre: "Pantalla dividida", fuentes: ns.map((n, i) => cam(n, { x: (i % cols) * cw, y: AREA.y + Math.floor(i / cols) * ch, w: cw, h: ch }, { rotulo: ns.length > 1 })).concat(marco()) },
      // Entre rondas: cuánto falta para la siguiente (la de cualquier torneo;
      // para uno solo, «{cuenta A}»).
      { nombre: "Cuenta regresiva", fuentes: [
        fuenteNueva("texto", { texto: "La siguiente ronda empieza pronto", tam: 40, negrita: false, fondo: "", x: 140, y: 200, w: 1000, h: 80 }),
        fuenteNueva("texto", { texto: "{cuenta}", tam: 64, negrita: true, fondo: "", x: 60, y: 290, w: 1160, h: 140 }),
        marco(),
      ] },
      { nombre: "Pausa", fuentes: [fuenteNueva("texto", { texto: "Volvemos en unos minutos", tam: 72, fondo: "", x: 140, y: 240, w: 1000, h: 220 }), marco()] },
    ];
  }

  // Las cámaras que usa una escena (sus números, sin repetir).
  const numerosDe = (escena) => [...new Set(((escena && escena.fuentes) || []).filter((f) => f.tipo === "camara" && !f.oculto).map((f) => f.numero))];

  return { LIENZO, MARCO, TIPOS, prepararMarco, dibujarMarco, dibujar, plantillas, fuenteNueva, nuevoId, reparto, numerosDe, filasDeFen, conJugadores };
})();

/*! rev bfb5bbb0d2d82f9f */
