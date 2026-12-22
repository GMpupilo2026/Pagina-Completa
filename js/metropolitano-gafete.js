/* Ajedrez Integral — el gafete del Metropolitano 2026.
 *
 * Es el mismo gafete de gafetes.html (el del Centroamericano 2026): lo dibuja
 * js/gafetes-dibujo.js —la misma función para la pantalla y para el PDF de la
 * imprenta— y lo arma js/gafetes-pdf.js. Acá solo vive el DISEÑO del
 * Metropolitano (título, colores por torneo, horario del dorso) y cómo se
 * pasa una inscripción a la «fila» que el dibujo entiende. Lo usan la
 * inscripción (la persona lo ve y lo valida antes de mandar, y lo descarga
 * después) y la lista de inscritos de administración.
 *
 * Diferencia con gafetes.html: este lleva la FOTO tamaño pasaporte de la
 * persona (`g.foto`, en el marco que en el del Centroamericano ocupaba la
 * mascota).
 */
window.MetropolitanoGafete = (function () {
  "use strict";
  const R = () => window.MetropolitanoReglas;
  const D = () => window.GafetesDibujo;
  // El QR lleva a la página con toda la información del torneo, no al PDF:
  // desde ahí se abren las bases encima, sin salir del sitio.
  const INFO = "https://ajedrez-integral.com/metropolitano-2026";
  // El de un jugador lleva a SU ronda y SU mesa: el QR no cambia nunca, lo que
  // cambia lo lee la página en cada ronda (js/metropolitano-mi-ronda.js). Con
  // el nombre como en FIDE, que es como lo carga el árbitro en chess-results.
  //
  // Si compró parqueo, el QR lo dice también (pedido del dueño, 29/11): sus
  // placas y sus días (`&p=ABC123,MOT456&d=26,27`), y la página lo enseña en
  // grande para quien cuida la entrada. Quien no juega no tenía QR propio;
  // con parqueo lleva uno (`#parqueo=<nombre>&p=…&d=…`). Lo que vale es lo de
  // la base: la acreditación lo busca y anota la entrada.
  //
  // Desde el 5/12/2026 (pedido del dueño) TODOS los gafetes llevan QR propio,
  // con el número de la inscripción (`&c=12`, el de MET-0012): la guarda de
  // dispositivos, la acreditación y el parqueo encuentran a la persona por
  // ese número, sin depender del nombre. Quien no juega ni tiene parqueo
  // lleva `#gafete=<nombre>&c=…` (la página abre la información del torneo).
  // Y el acompañante que sigue a un jugador (`x.seguido`, ver seguidoDe)
  // lleva la ronda y la mesa de ESE jugador (`#mi-ronda=<el jugador>&s=1`):
  // el número sigue siendo el del acompañante, así que en la guarda sale él.
  //
  // Desde el 16/12/2026 (pedido del dueño) el QR dice también dónde duerme en
  // el albergue (`&h=310`, o `&h=C1` en un espacio de colchonetas), solo si la
  // organización ya le CONFIRMÓ la habitación (`x.habitacion`, que pone la
  // lista de inscritos). La página lo enseña al abrirse. Ver «El QR del gafete
  // dice en qué habitación duerme».
  const sinTildes = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const nombreQr = (x) => sinTildes(x.nombre_fide || [x.apellidos, x.nombre].filter(Boolean).join(", "));
  const torneosQr = (x) => (x.torneos || []).filter((k) => R().TORNEOS[k]).sort((a, b) => (a === "BLITZ") - (b === "BLITZ"));
  // Solo letras y números: «310» o «C1».
  const habitacionQr = (x) => String(x.habitacion || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  function qrDe(x) {
    const jugador = (x.rol || "jugador") === "jugador";
    const placas = x.parqueo ? [x.placa, x.placa2].map((p) => String(p || "").toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean) : [];
    // Sin tildes: la página las ignora al buscar, y el QR queda más corto
    // (menos cuadritos, se lee mejor de lejos o con un celular viejo).
    const n = nombreQr(x);
    if (!n) return "";
    const sigue = !jugador && x.seguido && nombreQr(x.seguido) ? x.seguido : null;
    // Y sus torneos (el clásico primero), para que la página le diga la fecha
    // de SU ronda 1 mientras su torneo no está en chess-results.
    const ts = jugador ? torneosQr(x) : sigue ? torneosQr(sigue) : [];
    // Los días van solo con el día del mes (todos son de diciembre de 2026).
    const dias = (x.parqueo_dias || []).filter((d) => R().DIAS_PARQUEO.includes(d)).sort().map((d) => Number(d.slice(8)));
    const num = Number(x.numero) || Number((/^MET-0*(\d+)$/i.exec(x.codigo || "") || [])[1]) || 0;
    const tipo = jugador || sigue ? "#mi-ronda=" : placas.length ? "#parqueo=" : "#gafete=";
    return INFO + tipo + encodeURIComponent(sigue ? nombreQr(sigue) : n) + (ts.length ? "&t=" + ts.join(",") : "") + (sigue ? "&s=1" : "")
      + (placas.length ? "&p=" + placas.join(",") + (dias.length ? "&d=" + dias.join(",") : "") : "")
      + (habitacionQr(x) ? "&h=" + habitacionQr(x) : "")
      + (num ? "&c=" + num : "");
  }

  /* El jugador que sigue un acompañante: el que escribió en «¿A qué jugador
     acompaña?» (`visita`), buscado entre las inscripciones (`filas`): todas
     las palabras de lo que escribió están en su nombre, sin tildes ni orden.
     Si calzan varios, gana el de su misma delegación; si sigue habiendo más
     de uno, o ninguno, no sigue a nadie (mejor la información general que la
     ronda de otro). */
  function seguidoDe(x, filas) {
    if ((x.rol || "jugador") !== "acompanante" || !String(x.visita || "").trim()) return null;
    const plano = (t) => sinTildes(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const palabras = plano(x.visita).split(" ").filter((p) => p.length > 1);
    if (!palabras.length) return null;
    const calzan = (filas || []).filter((y) => (y.rol || "jugador") === "jugador" && y.estado !== "anulada" && y.id !== x.id
      && ((p) => palabras.every((w) => p.includes(w)))(plano([y.nombre, y.apellidos, y.nombre_fide].join(" ")).split(" ")));
    const mismos = x.grupo ? calzan.filter((y) => y.grupo === x.grupo) : [];
    const l = mismos.length ? mismos : calzan;
    return l.length === 1 ? l[0] : null;
  }

  let diseno = null, recursos = null, disenoVivo = null, recursosVivo = null;

  /* Los colores VIVOS, para imprimir en una impresora de casa (pedido del
     dueño, 5/12/2026: «que los colores sean bien brillantes para que la
     impresión salga con mucho color»). La tinta en papel bond sale más
     apagada que la pantalla, así que cada color se lleva a saturación plena,
     con el mismo tono y un poco más claro (×1,25), y se oscurece solo lo
     justo para que la letra blanca de la franja siga en 4,6:1 o más. No es
     un color elegido a ojo: es el de las bases, empujado hasta donde el
     contraste medido lo deja (A sigue más oscuro que el Blitz, y se
     distinguen). Ver «Los gafetes en hoja carta, con colores vivos». */
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = (h) => { const n = parseInt(h.slice(1), 16); return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
  const contraBlanco = (h) => 1.05 / (lum(h) + 0.05);
  function hsl(h) {
    const n = parseInt(h.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2;
    if (M === m) return [0, 0, l];
    const d = M - m;
    const H = (M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    return [H, l > 0.5 ? d / (2 - M - m) : d / (M + m), l];
  }
  function deHsl(H, S, L) {
    const k = (n) => (n + H / 30) % 12, a = S * Math.min(L, 1 - L);
    const f = (n) => L - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return "#" + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
  }
  const MIN_VIVO = 4.6;
  function vivo(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return hex;
    const [H, , L] = hsl(hex);
    // Un color claro (amarillo, celeste) lleva letra negra: se satura con la
    // misma claridad, sin oscurecerlo (perdería el color que se pidió).
    if (contraBlanco(hex) < 4.5) return deHsl(H, 1, L);
    let l = Math.min(0.6, L * 1.25), c = deHsl(H, 1, l);
    while (contraBlanco(c) < MIN_VIVO && l > 0.02) { l -= 0.002; c = deHsl(H, 1, l); }
    return c;
  }
  // La cinta de hojas de abajo, con la saturación subida igual (un filtro del canvas).
  async function saturada(datos) {
    const img = new Image(); img.src = datos; await img.decode();
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext("2d"); ctx.filter = "saturate(1.6) contrast(1.05)"; ctx.drawImage(img, 0, 0);
    return c.toDataURL("image/jpeg", 0.95);
  }
  async function disenoVivoDe(base) {
    if (!disenoVivo) {
      const valores = {};
      for (const [k, v] of Object.entries(base.colores.valores)) valores[k] = vivo(v);
      const imagenes = Object.assign({}, base.imagenes);
      if (imagenes.cintaFrente) try { imagenes.cintaFrente = { nombre: imagenes.cintaFrente.nombre, datos: await saturada(imagenes.cintaFrente.datos) }; } catch (e) { /* queda la de siempre */ }
      disenoVivo = Object.assign({}, base, {
        nombreDiseno: "Metropolitano 2026 - colores vivos", imagenes,
        titulo: Object.assign({}, base.titulo, { color: vivo(base.titulo.color) }),
        colores: Object.assign({}, base.colores, { valores, omision: vivo(base.colores.omision) }),
      });
    }
    return Object.assign({}, disenoVivo, { dorso: base.dorso });
  }

  async function aDatos(ruta) {
    const blob = await (await fetch(ruta)).blob();
    return new Promise((ok, mal) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => mal(fr.error); fr.readAsDataURL(blob); });
  }

  // La marca de Ajedrez Integral (img/marca-agua-ajedrez-integral.png, gris)
  // de un solo color: el del título del gafete.
  async function marcaDe(color) {
    const img = new Image(); img.src = "img/marca-agua-ajedrez-integral.png"; await img.decode();
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext("2d"); ctx.drawImage(img, 0, 0);
    ctx.globalCompositeOperation = "source-in"; ctx.fillStyle = color; ctx.fillRect(0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  }

  function horarioDe(torneos) {
    const filas = [];
    const clasico = torneos.find((t) => t !== "BLITZ");
    if (clasico) filas.push(...R().HORARIOS[clasico]);
    if (torneos.includes("BLITZ")) filas.push(...R().HORARIOS.BLITZ);
    if (!filas.length) return [];
    // La reunión técnica no va en el gafete, solo en el correo (pedido del dueño, 17/12/2026).
    return [...filas, ["Premiación", "30/12", ""]].slice(0, 16);
  }

  // El diseño: el del Centroamericano con la marca de las bases del
  // Metropolitano (su logo, el de la FCA, las hojas abajo y sus colores).
  async function disenoDe(torneos) {
    if (!diseno) {
      const colores = {}, etiquetas = {};
      for (const [k, t] of Object.entries(R().TORNEOS)) { colores[k.toLowerCase()] = t.color; etiquetas[k.toLowerCase()] = t.nombre; }
      for (const [k, r] of Object.entries(R().ROLES)) if (r.color) { colores[k] = r.color; etiquetas[k] = r.nombre; }
      diseno = {
        version: 1, nombreDiseno: "Metropolitano 2026", aprobado: true,
        // 5,5 × 9 cm vertical (lo pidió el dueño el 29/11; antes, 10 × 14):
        // el mismo diseño, llevado a esa medida por medidas() del dibujo.
        tamano: { ancho: 55, alto: 90 },
        imagenes: {},
        titulo: { texto: "XLVII TORNEO INTERNACIONAL\nMETROPOLITANO 2026\nINS ESTADIO, COSTA RICA", color: "#1d134d" },
        // El nombre y el horario del dorso, más grandes (pedido del dueño, 6/12/2026).
        nombre: { linea1: "{Apellidos}", linea2: "{Nombre}", propio: true, escala: 1.3 },
        detalles: ["{Detalle1}", "{Detalle2}", "{Detalle3}"],
        bandera: { plantilla: "{Federación}", texto: true },
        franja: { plantilla: "{Rol}" },
        // Dos íconos en la franja (pedido del dueño, 5/12/2026): la torre a quien
        // puede entrar a la sala de juego sin jugar (el delegado) y la cama a
        // quien se hospeda en el albergue. Uno solo va a la derecha; los dos,
        // la torre a la izquierda y la cama a la derecha.
        iconosFijos: true,
        pie: { plantilla: "{Pie}" },
        iconos: [{ columna: "Sala", dibujo: "torre", imagen: null }, { columna: "Hospedaje", dibujo: "cama", imagen: null }],
        colores: { columna: "Color", valores: colores, etiquetas, omision: "#043576" },
        dorso: { vertical: "{Rol}", repetirLogos: true, qr: INFO, qrMarca: true, qrEscala: 1.25, tablaAncha: true, encabezados: ["Actividad", "Fecha", "Hora"], horario: [] },
        codigo: { plantilla: "{Código}", sinCodigoSi: "" },
        fuentes: { titulo: { id: "league-spartan" }, texto: { id: "quicksand" } },
        salida: { separarPor: "" },
      };
      for (const [id, ruta] of [["logoIzq", "img/metropolitano-2026/logo.png"], ["logoDer", "img/fca-logo.png"], ["cintaFrente", "img/metropolitano-2026/hojas-abajo.jpg"]]) {
        try { diseno.imagenes[id] = { nombre: ruta.split("/").pop(), datos: await aDatos(ruta) }; } catch (e) { /* sin esa imagen */ }
      }
      // La gente comparte solo el frente en sus redes: ahí va también la marca
      // de Ajedrez Integral, con el logo del torneo al centro (22/12/2026).
      try { diseno.imagenes.marcaFrente = { nombre: "marca-ajedrez-integral.png", datos: await marcaDe(diseno.titulo.color) }; } catch (e) { /* sin la marca */ }
    }
    return Object.assign({}, diseno, { dorso: Object.assign({}, diseno.dorso, { horario: horarioDe(torneos) }) });
  }

  // Un nombre escrito todo en mayúsculas («PAUL USSELMAN») sale como nombre.
  const nombreBonito = (t) => {
    t = String(t || "").trim().replace(/\s+/g, " ");
    return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : t;
  };

  const siglasDe = (t) => {
    t = String(t || "").trim();
    if (!t) return "";
    const B = window.GafetesBanderas;
    return (B && B.fide && B.fide(t)) || (/^[a-z]{3}$/i.test(t) ? t.toUpperCase() : t);
  };

  /* De una inscripción (como la manda la página o como la lee la base) a la
     fila del gafete. El jugador lleva su torneo en la franja; los demás, su
     rol. */
  function filaDe(x) {
    const rol = x.rol || "jugador";
    const torneos = rol === "jugador" ? (x.torneos || []) : [];
    const clasico = torneos.find((t) => t !== "BLITZ");
    let franja, color;
    if (rol === "jugador") {
      franja = clasico ? R().TORNEOS[clasico].nombre + (torneos.includes("BLITZ") ? " + Blitz" : "") : R().TORNEOS.BLITZ.nombre;
      color = (clasico || "BLITZ").toLowerCase();
    } else {
      franja = R().rolDe(rol, x.sexo);
      color = rol;
    }
    const detalles = [];
    if (x.fide_id) detalles.push("FIDE ID: " + x.fide_id);
    else if (rol === "jugador" && x.sin_fide) detalles.push("FIDE ID: en trámite");
    if (rol === "jugador") detalles.push(x.elo_estandar ? "Elo FIDE: " + x.elo_estandar : (x.sin_fide ? "" : "Elo FIDE: sin Elo"));
    else if (x.es_delegado && rol !== "delegado") detalles.push("Delegado del grupo");
    // El acompañante lleva a quién acompaña (pedido del dueño, 5/12/2026), en
    // la primera línea, la del color.
    if (rol === "acompanante" && String(x.visita || "").trim()) detalles.unshift("Acompaña a " + nombreBonito(x.visita));
    const d = detalles.filter(Boolean);
    return {
      Apellidos: x.apellidos || "", Nombre: x.nombre || "",
      "FIDE ID": x.fide_id || "",
      Elo: x.elo_estandar ? String(x.elo_estandar) : "",
      Club: x.club || "",
      Detalle1: d[0] || "", Detalle2: d[1] || "", Detalle3: d[2] || "",
      // La bandera: la federación de FIDE o, sin FIDE, la nacionalidad.
      // Solo las siglas (pedido del dueño, 5/12/2026): «CRC», nunca «Costa
      // Rica». Sin federación, las de FIDE del país de su nacionalidad.
      "Federación": siglasDe(x.federacion || x.nacionalidad),
      // El club o la delegación, abajo y centrado (entre la foto y la franja).
      Pie: x.delegacion || x.club || "",
      Rol: franja,
      Color: color,
      // El jugador ya entra a la sala; el delegado entra sin jugar.
      Sala: rol !== "jugador" && (rol === "delegado" || x.es_delegado) ? "sí" : "",
      Hospedaje: x.hospedaje ? "sí" : "",
      "Código": x.codigo || "",
    };
  }

  // En el dorso, el horario de su torneo; a quien no juega, el del A y el blitz.
  const torneosDelDorso = (x) => ((x.rol || "jugador") === "jugador" ? (x.torneos || []) : ["A", "BLITZ"]);

  async function preparar(x, foto, conVivos) {
    let d = await disenoDe(torneosDelDorso(x));
    if (conVivos) d = await disenoVivoDe(d);
    if (conVivos ? !recursosVivo : !recursos) {
      const r = await D().preparar(d);
      if (conVivos) recursosVivo = r; else recursos = r;
    }
    const g = D().gafetes(d, [filaDe(x)])[0];
    if (foto) { g.foto = foto; g.fotoClave = "foto"; }
    const qr = qrDe(x);
    if (qr) g.qr = qr;
    return { d, g, r: conVivos ? recursosVivo : recursos };
  }

  // Pinta las dos caras en dos <canvas> (la vista previa).
  // (La etiqueta del lienzo dice lo que el gafete dice, para quien no lo ve.)
  async function dibujar(x, foto, lienzoFrente, lienzoDorso) {
    const { d, g, r } = await preparar(x, foto);
    const frente = await D().cara(d, r, g, "frente");
    const dorso = await D().cara(d, r, g, "dorso");
    const css = lienzoFrente.parentElement.clientWidth || 280;
    const px = (css / d.tamano.ancho) * (window.devicePixelRatio || 1);
    D().pintar(lienzoFrente, d, frente, px);
    D().pintar(lienzoDorso, d, dorso, px);
    const quien = [x.nombre, x.apellidos].filter(Boolean).join(" ");
    lienzoFrente.setAttribute("aria-label", "Frente del gafete de " + quien + ", con su foto: " + filaDe(x).Rol + (x.fide_id ? ", FIDE ID " + x.fide_id : ""));
    lienzoDorso.setAttribute("aria-label", "Dorso del gafete: el horario de " + filaDe(x).Rol + (x.codigo ? ", código " + x.codigo : "")
      + (!qrDe(x) ? ", y el QR de la página del torneo"
        : (x.rol || "jugador") === "jugador" ? ", y el QR que lleva a su ronda y su mesa" + (x.parqueo ? " y dice que tiene parqueo" : "")
        : x.seguido ? ", y el QR que lleva a la ronda y la mesa del jugador que acompaña" + (x.parqueo ? " y dice que tiene parqueo" : "")
        : x.parqueo ? ", y el QR que dice que tiene parqueo"
        : ", y el QR de la página del torneo, que lo identifica en la guarda de dispositivos"));
    return [...new Set([...frente.avisos, ...dorso.avisos])];
  }

  /* Las dos caras lado a lado en una sola imagen JPEG (base64, sin el «data:»), para verla
     dentro del correo «Todo listo» sin descargar nada (pedido del dueño, 20/12/2026).
     `ancho`: píxeles de cada cara; 600 se ve nítido en un celular a 280 de ancho. */
  async function imagen(x, foto, ancho = 600) {
    const { d, g, r } = await preparar(x, foto);
    const px = ancho / d.tamano.ancho;
    const caras = [];
    for (const lado of ["frente", "dorso"]) {
      const cv = document.createElement("canvas");
      D().pintar(cv, d, await D().cara(d, r, g, lado), px);
      caras.push(cv);
    }
    const sep = Math.round(ancho * 0.05);
    const out = document.createElement("canvas");
    out.width = caras[0].width + caras[1].width + sep * 3;
    out.height = Math.max(caras[0].height, caras[1].height) + sep * 2;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(caras[0], sep, sep);
    ctx.drawImage(caras[1], sep * 2 + caras[0].width, sep);
    return out.toDataURL("image/jpeg", 0.88).split(",")[1];
  }

  /* El PDF de uno o varios gafetes (frente y dorso de cada uno), como el de
     la imprenta. `lista` es [{ x, foto }]; un grupo sale en un solo PDF. */
  async function pdf(x, foto) { return pdfDe([{ x, foto }], "Gafete Metropolitano 2026 - " + [x.nombre, x.apellidos].join(" ")); }
  async function pdfDe(lista, titulo) {
    let doc = null;
    for (const it of lista) {
      const { d, g, r } = await preparar(it.x, it.foto);
      if (!doc) doc = window.GafetesPdf.nuevo(d.tamano.ancho, d.tamano.alto, titulo || "Gafetes Metropolitano 2026");
      if (it.foto) g.fotoClave = "foto-" + lista.indexOf(it);
      for (const lado of ["frente", "dorso"]) {
        const c = await D().cara(d, r, g, lado);
        await doc.agregar({ clave: c.clave, ...(await D().fondoJpeg(d, c, 300)), textos: c.textos });
      }
    }
    return doc.cerrar();
  }

  /* Los gafetes para imprimir en casa: hojas carta acostadas, 8 por hoja
     (4 × 2), frente y detrás los dorsos en espejo, con los colores vivos.
     Es la salida de la Eliminatoria JDN de PZ en 5,5 × 9,5 (gafetes.html),
     medida en la Brother DCP-T530DW del dueño: con la hoja acostada se
     voltea por el borde corto y el dorso se corre a lo ANCHO (dorsoX −2,5);
     calle de 8 mm con su sangrado y líneas de corte de lado a lado.
     `avance(hechos, total)` cuenta los gafetes. → { bytes, hojas, porHoja } */
  const SALIDA_CASA = { separarPor: "", formato: "carta", horizontal: true, dorsoX: -2.5, dorsoY: 0, cortesCompletos: true, calle: 8 };
  async function cartaDe(lista, avance) {
    const base = await disenoDe(["A", "BLITZ"]);
    const H = window.GafetesPdf.hojaCarta(Object.assign({}, base, { salida: SALIDA_CASA }));
    const doc = window.GafetesPdf.nuevo(H.hoja.w, H.hoja.h, "Gafetes Metropolitano 2026 - hoja carta");
    let hojas = 0;
    for (let i = 0; i < lista.length; i += H.porHoja) {
      const frentes = [], dorsos = [];
      for (const [k, it] of lista.slice(i, i + H.porHoja).entries()) {
        const { d, g, r } = await preparar(it.x, it.foto, true);
        if (it.foto) g.fotoClave = "foto-" + (i + k);
        for (const [lado, dest, pos] of [["frente", frentes, H.frente(k)], ["dorso", dorsos, H.dorso(k)]]) {
          const c = await D().cara(d, r, g, lado);
          dest.push({ clave: c.clave, ...(await D().fondoJpeg(d, c, 300)), textos: c.textos, bordes: c.bordes || [], ...pos });
        }
        if (avance) avance(i + k + 1, lista.length);
      }
      await doc.agregarHoja(frentes, H.marcas, H.completas, H.sangrado);
      await doc.agregarHoja(dorsos, H.marcasDorso, H.completas, H.sangrado);
      hojas++;
    }
    return { bytes: doc.cerrar(), hojas, porHoja: H.porHoja };
  }

  return { filaDe, dibujar, imagen, pdf, pdfDe, cartaDe, vivo, horarioDe, qrDe, seguidoDe };
})();

/*! rev bfb5bbb0d2d82f9f */
