/* El código de metropolitano-inscritos.html: las inscripciones al Torneo
 * Metropolitano 2026, para quien administra.
 *
 * Lee public.metropolitano_inscripciones (su RLS deja leer solo a quien
 * administra) de mil en mil —PostgREST corta en ~1000 sin avisar— y cambia el
 * estado de un pago con public.metropolitano_revisar(), que lo anota en la
 * bitácora. La foto y el comprobante viven en el bucket privado
 * «metropolitano-2026» y se enseñan como blob: (js/adjuntos.js). El gafete es
 * el mismo que la persona vio y validó (js/metropolitano-gafete.js).
 *
 * Aquí también: las camas del hospedaje por noche, la logística en números
 * (metropolitano_logistica: noches, comidas, dietas, accesibilidad y
 * traslados) y los jugadores de cada torneo en Excel para Swiss-Manager. La
 * acreditación en la entrada es metropolitano-acreditacion.html.
 *
 * Ver «La inscripción del Metropolitano 2026» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const BUCKET = "metropolitano-2026";
  const PAGO = {
    por_revisar: { texto: "Por revisar", clase: "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100" },
    verificado: { texto: "Verificado", clase: "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100" },
    rechazado: { texto: "Rechazado", clase: "bg-red-100 text-red-900 dark:bg-red-900 dark:text-red-100" },
    no_aplica: { texto: "Sin costo", clase: "bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100" },
  };
  // Lo que puede quedar pendiente al aceptar una inscripción (el pago se deduce de su estado).
  const PENDIENTE = { pago: "pago", foto: "foto", documento: "documento", datos: "datos", licencia: "licencia FCA", otro: "otro trámite" };
  const pendientesDe = (x) => (x.pendientes || []).concat(x.pago_estado === "verificado" || x.pago_estado === "no_aplica" ? [] : ["pago"])
    .sort((a, b) => Object.keys(PENDIENTE).indexOf(a) - Object.keys(PENDIENTE).indexOf(b));
  const textoPendientes = (x) => pendientesDe(x).map((k) => PENDIENTE[k]).join(", ");
  // El número para wa.me: solo cifras, con el código del país (sin código y de 8 cifras, es de Costa Rica).
  const numeroWhatsApp = (tel) => {
    const t = String(tel || "").trim(), d = t.replace(/\D/g, "");
    if (d.length < 8) return null;
    return t.startsWith("+") || d.length > 8 ? d : "506" + d;
  };
  let filas = [];
  let yo = null;

  const codigo = (x) => "MET-" + String(x.numero).padStart(4, "0");
  const bajar = async (ruta) => { const { data, error } = await window.sb.storage.from(BUCKET).download(ruta); if (error) throw error; return data; };

  async function cargar() {
    $("estado").textContent = "Cargando las inscripciones…";
    const todas = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await window.sb.from("metropolitano_inscripciones").select("*").order("numero").range(desde, desde + 999);
      if (error) { $("estado").textContent = "No se pudieron leer las inscripciones: " + error.message; return; }
      todas.push(...data);
      if (data.length < 1000) break;
    }
    filas = todas;
    pintar();
    return true;
  }

  /* Las cifras de arriba se ponen al día solas cada minuto, sin recargar
     (pedido del dueño, 17/12/2026: «irme actualizando esto»). Solo las cifras:
     la tabla y sus filtros no se vuelven a pintar, para no mover lo que se está
     escribiendo o mirando. No corre con la pestaña escondida, con una ventana
     abierta ni con el foco en una ficha (se perdería el foco). */
  const CADA = 60 * 1000;
  let refrescando = false;
  async function refrescarCifras() {
    if (refrescando || document.hidden || document.querySelector("dialog[open]") || $("cifras").contains(document.activeElement)) return;
    refrescando = true;
    try {
      const todas = [];
      for (let desde = 0; ; desde += 1000) {
        const { data, error } = await window.sb.from("metropolitano_inscripciones").select("*").order("numero").range(desde, desde + 999);
        if (error) return;
        todas.push(...data);
        if (data.length < 1000) break;
      }
      if (document.querySelector("dialog[open]") || $("cifras").contains(document.activeElement)) return;
      filas = todas;
      cifras();
    } finally { refrescando = false; }
  }
  function marcarHora() {
    let p = $("cifras-al-dia");
    if (!p) {
      p = document.createElement("p"); p.id = "cifras-al-dia"; p.className = "text-xs text-brand-600 dark:text-brand-300 mb-6"; p.style.marginTop = "-1rem";
      $("cifras").after(p);
    }
    p.textContent = "Las cifras se ponen al día solas cada minuto. Última vez: " + window.HoraCR.hora(new Date()) + ".";
  }

  /* ===================== La licencia de la Federación =====================
     Pedido del dueño (1/12/2026): si cada jugador de Costa Rica tiene la licencia
     de la FCA al día, según la columna ACTIVO de la lista oficial de
     fcacostarica.com. La base guarda la lista (interno.fca_licencias, la carga la
     Edge Function licencia-fca) y pone en cada inscripción su estado
     (licencia_fca: «con», «sin», «no_aparece») y lo que paga de licencia de un
     torneo (licencia_crc). Solo a quien juega por Costa Rica. Ver «La licencia
     de un torneo» en docs/decisiones/cuentas-y-formularios.md. */
  // "al_dia" | "no_activa" | "no_aparece" | "sin_fide" | "exento" | "" (no le toca, o la lista no se ha cargado)
  function licenciaDe(x) {
    if (!R.juegaPorCR(x)) return "";
    /* Los mayores de 65 (por año) y los titulados invitados no pagan la licencia
       (pedido del dueño, 21/12/2026: MET-0509, nacido en 1960 y sin ID FIDE, salía en
       rojo «licencia sin comprobar» y en el filtro de «sin licencia», con licencia_crc 0).
       Se pregunta con las mismas reglas que cobran, R.licenciaCrc, como si no la tuviera
       activa: si así tampoco paga, está exento, tenga o no ID FIDE. */
    if (R.licenciaCrc({ rol: x.rol, federacion: x.federacion, origen: x.origen, titulo: x.titulo, nacimiento: x.nacimiento, fideId: x.fide_id, estado: "sin" }) === 0) return "exento";
    if (!x.fide_id) return "sin_fide";
    return { con: "al_dia", sin: "no_activa", no_aparece: "no_aparece" }[x.licencia_fca] || "";
  }
  const TEXTO_LICENCIA = { al_dia: "✓ Licencia FCA activa", no_activa: "⚠ Sin licencia FCA activa", no_aparece: "⚠ No aparece en la lista de la FCA", sin_fide: "⚠ Sin ID FIDE: licencia sin comprobar", exento: "✓ No paga licencia FCA (mayor de 65 o titulado invitado)" };
  /* Pedido del dueño (1/12/2026): la fila lleva un borde rojo si no tiene la licencia y
     verde si la tiene, y el aviso escrito en una etiqueta (el color nunca va solo).
     Contraste medido contra el fondo real: herramientas/verificar-licencia-fca.js. */
  const ROJO_LIC = "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200", VERDE_LIC = "bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200";
  const ETIQUETA_LICENCIA = { al_dia: VERDE_LIC, no_activa: ROJO_LIC, no_aparece: ROJO_LIC, sin_fide: ROJO_LIC, exento: VERDE_LIC };
  const BORDE_LICENCIA = { al_dia: ["border-l-4", "border-l-green-600", "dark:border-l-green-400"], no_activa: ["border-l-4", "border-l-red-600", "dark:border-l-red-400"], no_aparece: ["border-l-4", "border-l-red-600", "dark:border-l-red-400"], sin_fide: ["border-l-4", "border-l-red-600", "dark:border-l-red-400"], exento: ["border-l-4", "border-l-green-600", "dark:border-l-green-400"] };
  function etiquetaLicencia(lic) {
    const s = document.createElement("span");
    s.dataset.licencia = lic;
    if (!TEXTO_LICENCIA[lic]) { s.className = "hidden"; return s; }
    s.className = "inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-semibold " + ETIQUETA_LICENCIA[lic];
    s.textContent = TEXTO_LICENCIA[lic];
    return s;
  }


  function visibles() {
    const q = $("f-texto").value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    const t = $("f-torneo").value, p = $("f-pago").value, anuladas = $("f-anuladas").checked;
    const rol = $("f-rol").value, pub = $("f-publicidad").value, llegada = $("f-llegada").value, seg = $("f-seguimiento").value;
    const hace3 = Date.now() - 3 * 86400000;
    return filas.filter((x) => {
      if (!anuladas && x.estado === "anulada") return false;
      if (t && !x.torneos.includes(t)) return false;
      if (p && x.pago_estado !== p) return false;
      if (rol && (rol === "delegado" ? !x.es_delegado && x.rol !== "delegado" : x.rol !== rol)) return false;
      if (pub && (pub === "si") !== !!x.acepta_publicidad) return false;
      if (llegada && (llegada === "si") !== !!x.acreditado_en) return false;
      // El seguimiento: lo aceptado con algo pendiente, lo pagado sin el visto bueno de tesorería y los pagos que esperan.
      if (seg === "pendientes" && !(x.aceptada && pendientesDe(x).length)) return false;
      if (seg === "sin_tesoreria" && !(Number(x.monto_usd) > 0 && x.pago_estado !== "rechazado" && x.pago_estado !== "no_aplica" && !x.tesoreria_revisado_en)) return false;
      if (seg === "viejos" && !(x.pago_estado === "por_revisar" && Date.parse(x.creado) < hace3)) return false;
      if (seg === "espera_hospedaje" && !(x.hospedaje_espera && !x.hospedaje)) return false;
      if (seg === "sin_licencia" && !["no_activa", "no_aparece", "sin_fide"].includes(licenciaDe(x))) return false;
      if (!q) return true;
      return [x.nombre, x.apellidos, x.fide_id, x.documento, x.correo, codigo(x), x.club, x.delegacion].join(" ")
        .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(q);
    });
  }

  /* Las cifras de arriba. Cada ficha es un botón: al tocarla se abre una
     ventana con las personas que cuenta (pedido del dueño, 29/11/2026). Cada
     una lleva su filtro (f) y, si hace falta, el dato que la explica (det). */
  function cifras() {
    const act = filas.filter((x) => x.estado === "activa");
    const n = (f) => act.filter(f).length;
    const esCR = (x) => /^costa rica$/i.test(x.pais_residencia);
    const deTorneo = (t) => (x) => x.rol === "jugador" && x.torneos.includes(t);
    const gratis = (x) => R.TITULOS_GRATIS.includes(String(x.titulo || "").toUpperCase());
    /* El dinero de cada ficha, en pequeño (pedido del dueño, 19/12/2026: «en
       todas las fichas, en pequeño, los montos de esa área»). Por omisión, lo
       cobrado y verificado de esas inscripciones y lo que falta revisar; las de
       un área con su propia plata dicen la suya (`plata`), y las que no mueven
       dinero no dicen nada (`plata: null`). */
    const red = (v) => Math.round(v * 100) / 100;
    const verificadas = (l) => l.filter((x) => x.pago_estado === "verificado");
    const porRevisar = (l) => l.filter((x) => x.pago_estado === "por_revisar");
    const suma = (l, campo) => red(l.reduce((t, x) => t + (Number(x[campo]) || 0), 0));
    // Cada monto va en dólares y en colones (19/12/2026): los colones, los de cada inscripción con su tipo de cambio.
    const sumaCrc = (l, campo) => l.reduce((t, x) => t + R.crcDe(x, campo), 0);
    const monto = (l, campo) => R.ambos(suma(l, campo), sumaCrc(l, campo));
    const conRevisar = (texto, l, campo) => {
      const v = verificadas(l), r = porRevisar(l);
      return !suma(v, campo) && !suma(r, campo) ? "" : texto + " " + monto(v, campo) + (suma(r, campo) ? " · por revisar " + monto(r, campo) : "");
    };
    const cobradoDe = (l) => conRevisar("Cobrado", l, "monto_usd") || "Sin cobros";
    const puestos = window.MetropolitanoProveedores;
    const plataArea = (area) => {
      if (!puestos) return "";
      const r = puestos.resumen(area);
      if (!r.leido) return "Leyendo…";
      if (area === "proveedor" || area === "patrocinador")
        return (area === "proveedor" ? "Puestos" : "Aportes") + ": cobrado " + R.ambos(r.pagado, r.pagadoCrc) + (r.pendiente > 0 ? " · falta cobrar " + R.ambos(r.pendiente, r.pendienteCrc) : "");
      return "Invertido " + R.ambos(r.total, r.totalCrc) + (r.pendiente > 0 ? " · falta pagar " + R.ambos(r.pendiente, r.pendienteCrc) : "");
    };
    const datos = [
      { k: "Inscritos", f: () => true },
      { k: "Jugadores", f: (x) => x.rol === "jugador", det: (x) => "Elo " + (x.elo_estandar || "—"),
        plata: (l) => cobradoDe(l) + (suma(verificadas(l), "licencia_crc") ? " · licencias FCA " + R.colones(suma(verificadas(l), "licencia_crc")) : "") },
      { k: "Entrenadores", f: (x) => x.rol === "entrenador" },
      // Lo que se invierte en los árbitros: honorarios y comidas de Angie, la cuenta del balance.
      { k: "Árbitros", f: (x) => x.rol === "arbitro",
        plata: () => (window.MetropolitanoBalance ? "Invertido " + R.ambos(window.MetropolitanoBalance.gastoArbitros(act)) + " (honorarios y comidas)" : "") },
      { k: "Acompañantes", f: (x) => x.rol === "acompanante", det: (x) => (x.visita ? "Acompaña a " + x.visita : "") },
      { k: "Delegaciones", v: new Set(act.filter((x) => x.grupo).map((x) => x.agregado_a || x.grupo)).size, f: (x) => !!x.grupo,
        det: (x) => (x.delegacion || "Sin nombre") + (x.es_delegado ? " (delegado)" : ""), orden: (x) => (x.delegacion || "") + " " + (x.es_delegado ? 0 : 1) },
      // El resumen por delegación, en su ventana (pedido del dueño, 19/12/2026).
      { k: "Resumen por delegación", ventana: "delegaciones", sub: "Personas, pagos, hospedaje y más de cada una", plata: () => cobradoDe(act.filter((x) => !!x.grupo)) },
      { k: "Autorizan publicidad", f: (x) => x.acepta_publicidad, plata: null },
      { k: "Metropolitano A", torneo: "A" }, { k: "Metropolitano B", torneo: "B" }, { k: "U14", torneo: "U14" }, { k: "Blitz", torneo: "BLITZ" },
      { k: "Titulados", f: (x) => x.rol === "jugador" && window.NormasTorneo.TITULOS.includes(String(x.titulo || "").toUpperCase()),
        det: (x) => String(x.titulo).toUpperCase() + " · " + (x.federacion || "—") + " · Elo " + (x.elo_estandar || "—"),
        orden: (x) => String(window.NormasTorneo.TITULOS.indexOf(String(x.titulo).toUpperCase())) + (x.apellidos || "") },
      // La ficha que abre la ventana de Títulos y normas (pedido del dueño, 19/12/2026).
      { k: "Títulos y normas", ventana: "normas", sub: "Qué da cada torneo y a quién", plata: null },
      // Los códigos de descuento, en su ventana (pedido del dueño, 19/12/2026).
      { k: "Códigos de descuento", ventana: "codigos", sub: "Generar, ver quién usó cada uno y anular",
        plata: () => { const l = act.filter((x) => x.codigo_descuento); return l.length ? (l.length === 1 ? "1 usado" : l.length + " usados") + " · " + cobradoDe(l).toLowerCase() : "Ninguno usado todavía"; } },
      // Proveedores (pagan por su puesto), patrocinadores (aportan) y limpieza (se le paga):
      // js/metropolitano-proveedores.js (19/12/2026).
      { k: "Proveedores", ventana: "proveedores", sub: "Quién vende, qué y cuánto paga por el puesto", plata: () => plataArea("proveedor") },
      { k: "Patrocinadores", ventana: "patrocinadores", sub: "Quién patrocina y cuánto aporta", plata: () => plataArea("patrocinador") },
      { k: "Limpieza, control y orden", ventana: "limpieza", sub: "Quién trabaja, sus horas y cuánto gana por hora", plata: () => plataArea("limpieza") },
      { k: "Pagos por revisar", f: (x) => x.pago_estado === "por_revisar", plata: (l) => "Por revisar " + monto(l, "monto_usd"), det: (x) => monto([x], "monto_usd") + " · se inscribió el " + window.HoraCR.fecha(x.creado) },
      { k: "Pagos rechazados", f: (x) => x.pago_estado === "rechazado", plata: (l) => "Rechazado " + monto(l, "monto_usd"), det: (x) => x.nota_organizacion || "" },
      { k: "Aceptadas con algo pendiente", f: (x) => x.aceptada && pendientesDe(x).length > 0, det: (x) => "Falta: " + textoPendientes(x) },
      { k: "Ya llegaron (acreditados)", f: (x) => !!x.acreditado_en, det: (x) => "Llegó " + window.HoraCR.fechaHora(x.acreditado_en) },
      // Lo recaudado por el 30 % de recargo de quien se inscribió del 17 al 20 (pedido del dueño,
      // 19/12/2026): el número grande es lo de los pagos verificados; debajo, lo que falta revisar.
      { k: "Recargo por inscripción tardía", v: R.dinero(sumaRecargo(verificadas(act))), crc: sumaRecargoCrc(verificadas(act)),
        f: (x) => x.pago_estado !== "rechazado" && recargoDe(x) > 0, sub: textoRecargo, plata: null,
        det: (x) => "Recargo " + R.ambos(recargoDe(x), sumaRecargoCrc([x])) + " · " + PAGO[x.pago_estado].texto + " · se inscribió el " + window.HoraCR.fecha(x.creado) },
      { k: "Cobrado y verificado", v: R.dinero(suma(verificadas(act), "monto_usd")), crc: sumaCrc(verificadas(act), "monto_usd"), f: (x) => x.pago_estado === "verificado", det: (x) => monto([x], "monto_usd"),
        plata: (l) => (suma(l, "iva_usd") ? "Incluye " + monto(l, "iva_usd") + " de IVA (de Hacienda)" : "Sin IVA") + " · por revisar " + monto(porRevisar(act), "monto_usd") },
      { k: "Piden factura", f: (x) => !!x.factura, plata: (l) => conRevisar("IVA cobrado", l, "iva_usd") || "Sin IVA cobrado", det: (x) => x.factura.nombre + (x.factura.exoneracion ? " · con exoneración del IVA" : "") },
      // Solo los jugadores: un acompañante o quien solo paga parqueo también viene con
      // sin_fide y no necesita el ID (pedido del dueño, 19/12/2026: salían 49 y eran 5).
      { k: "Jugadores sin ID FIDE", f: (x) => x.rol === "jugador" && !x.fide_id },
      // Con la habitación que ya tiene en el albergue (pedido del dueño, 17/12/2026): se
      // vuelve a leer al abrir la lista, por si se asignó en otra pestaña.
      // Las inscripciones no son las camas: debajo, cuántas personas duermen
      // contando a los acompañantes (pedido del dueño, 17/12/2026).
      { k: "Piden hospedaje", f: (x) => x.hospedaje, antes: leerHabitaciones, sub: personasHospedaje, plata: null,
        orden: (x) => String(9 - Math.min(9, Number(x.acompanantes) || 0)) + (x.apellidos || ""),
        det: (x) => detalleHospedaje(x, x.hospedaje_desde + " a " + x.hospedaje_hasta) },
      { k: "En espera del hospedaje", f: (x) => x.hospedaje_espera && !x.hospedaje, sub: personasHospedaje, plata: null,
        det: (x) => textoAcompanantes(x) || "Sin acompañantes" },
      { k: "Piden alimentación", f: (x) => x.comidas.length > 0,
        plata: (l) => conRevisar("Recaudado en alimentación", l, "comidas_usd") || "Nada recaudado todavía", det: (x) => x.comidas.join(", ") + (x.dieta ? " · dieta: " + x.dieta : "") },
      { k: "Aún no saben si comerán", f: (x) => x.alimentacion === "tal_vez", plata: null },
      { k: "Con parqueo", f: (x) => x.parqueo,
        plata: (l) => conRevisar("Recaudado en parqueo", l, "parqueo_usd") || "Nada recaudado todavía", det: (x) => "Placa " + x.placa + (x.placa2 ? " o " + x.placa2 : "") + " · " + diasParqueo(x) },
      { k: "Sin el correo de confirmación", f: (x) => !x.confirmacion_en, plata: null, det: (x) => x.confirmacion_error || "Sale sola al inscribirse; si no salió, «✉️ Enviar correo»" },
      // Pidieron su enlace con el código y el correo: desde el 10/12/2026 se manda a mano («El enlace para corregir»).
      { k: "Pidieron su enlace", plata: null, f: (x) => !!x.enlace_pedido_en && (!x.enlace_enviado_en || x.enlace_pedido_en > x.enlace_enviado_en), det: (x) => "Lo pidió " + window.HoraCR.fechaHora(x.enlace_pedido_en) },
      { k: "De otro país", f: (x) => !esCR(x), det: (x) => x.pais_residencia },
      { k: "Menores de edad", f: (x) => R.edad(x.nacimiento, R.INICIO) < 18, det: (x) => R.edad(x.nacimiento, R.INICIO) + " años" },
    ];
    const caja = $("cifras"); caja.textContent = "";
    datos.forEach((c) => {
      if (c.torneo) {
        // Los jugadores de un torneo que pagan (los GM, IM y WGM juegan gratis).
        const f = deTorneo(c.torneo);
        const b = casillaPremios(c.k, c.torneo, n((x) => f(x) && !gratis(x)), n(f));
        // Lo cobrado por las inscripciones de este torneo (de cada pago, la parte de este torneo).
        const deEste = (l) => l.filter(f).map((x) => parteDelTorneo(x, c.torneo)).reduce((t, p) => ({ usd: t.usd + p.usd, crc: t.crc + p.crc }), { usd: 0, crc: 0 });
        const cob = deEste(verificadas(act)), rev = deEste(porRevisar(act));
        b.append(lineaPlata(red(cob.usd) || red(rev.usd)
          ? "Inscripciones cobradas " + R.ambos(red(cob.usd), cob.crc) + (red(rev.usd) ? " · por revisar " + R.ambos(red(rev.usd), rev.crc) : "") : "Nada cobrado todavía", c.k));
        ficha(b, c.k, act.filter(f), (x) => "Elo " + (x.elo_estandar || "—") + (gratis(x) ? " · " + x.titulo + ", juega gratis" : ""));
        caja.append(b); return;
      }
      if (c.ventana) { const v = fichaVentana(c.k, c.sub, c.ventana); if (c.plata) v.append(lineaPlata(c.plata(), c.k)); caja.append(v); return; }
      const d = document.createElement("button"); d.className = "bg-white dark:bg-brand-900 rounded-xl shadow p-3";
      const a = document.createElement("p"); a.className = "text-xs text-brand-500 dark:text-brand-300"; a.textContent = c.k;
      const b = document.createElement("p"); b.className = "text-xl font-bold text-brand-800 dark:text-white"; b.textContent = c.v !== undefined ? c.v : n(c.f);
      d.append(a, b);
      if (c.crc !== undefined) { const e = document.createElement("p"); e.className = "text-sm font-semibold text-brand-800 dark:text-white"; e.dataset.crc = c.k; e.textContent = R.colones(c.crc); d.append(e); }
      let lista = act.filter(c.f);
      if (c.sub) { const s = document.createElement("p"); s.className = "text-xs text-brand-600 dark:text-brand-200 mt-1"; s.dataset.sub = c.k; s.textContent = c.sub(lista); d.append(s); }
      if (c.plata !== null) d.append(lineaPlata(c.plata ? c.plata(lista) : cobradoDe(lista), c.k));
      if (c.orden) lista = lista.slice().sort((p, q) => c.orden(p).localeCompare(c.orden(q), "es"));
      ficha(d, c.k, lista, c.det, c.antes);
      caja.append(d);
    });
    // De dónde vienen los de Costa Rica, por provincia (para las estadísticas).
    const porProv = {};
    act.forEach((x) => { if (x.provincia) porProv[x.provincia] = (porProv[x.provincia] || 0) + 1; });
    const prov = Object.entries(porProv).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (prov.length) {
      const d = document.createElement("button"); d.className = "bg-white dark:bg-brand-900 rounded-xl shadow p-3 col-span-full";
      const a = document.createElement("p"); a.className = "text-xs text-brand-500 dark:text-brand-300"; a.textContent = "De Costa Rica, por provincia";
      const b = document.createElement("p"); b.className = "text-sm font-semibold text-brand-800 dark:text-white"; b.textContent = prov.map(([p, k]) => p + " " + k).join(" · ");
      d.append(a, b);
      const orden = prov.map(([p]) => p);
      ficha(d, "De Costa Rica, por provincia", act.filter((x) => x.provincia).sort((p, q) => orden.indexOf(p.provincia) - orden.indexOf(q.provincia)),
        (x) => [x.canton, x.provincia].filter(Boolean).join(", "));
      caja.append(d);
    }
    normas(act, esCR);
    if (puestos) puestos.iniciar();
    if (window.MetropolitanoBalance) window.MetropolitanoBalance.inscripciones(act);
    marcarHora();
  }

  // La línea de dinero de una ficha, en pequeño, debajo de su cifra (19/12/2026).
  function lineaPlata(texto, k) {
    const p = document.createElement("p"); p.className = "text-xs mt-1 opacity-90"; p.dataset.plata = k;
    p.textContent = texto || "";
    return p;
  }
  /* De lo que pagó una inscripción por sus torneos (el desglose), la parte de un
     torneo, en dólares y en colones: repartido según el precio de lista de cada uno. */
  function parteDelTorneo(x, t) {
    const linea = desglose(x).find((l) => l.resto);
    if (!linea || !R.TORNEOS[t]) return { usd: 0, crc: 0 };
    const clave = x.pago_metodo === "paypal" ? "paypal" : "usd";
    const total = (x.torneos || []).reduce((s, u) => s + (R.TORNEOS[u] ? R.TORNEOS[u][clave] : 0), 0);
    const parte = total ? R.TORNEOS[t][clave] / total : 0;
    return { usd: linea.usd * parte, crc: (linea.crc !== undefined ? linea.crc : linea.usd * R.tipoCambioDe(x)) * parte };
  }
  // Cuando cambian los proveedores, los patrocinadores o la limpieza, las cifras dicen lo nuevo.
  window.addEventListener("metropolitano-proveedores", () => { if ($("cifras")) cifras(); });
  // Y cuando llega el tipo de cambio del día: lo invertido en árbitros incluye comidas en colones.
  window.addEventListener("metropolitano-tipo-cambio", () => { if ($("cifras")) cifras(); });

  /* El recargo por inscripción tardía de una inscripción (las reglas, en
     R.recargoTardia): lo que pagó por los torneos sale del desglose, y el IVA,
     el que se le cobró. */
  function recargoDe(x) {
    if (x.rol !== "jugador" || !Number(x.monto_usd)) return 0;
    const linea = desglose(x).find((l) => l.resto);
    const total = Number(x.monto_usd) || 0, iva = Number(x.iva_usd) || 0, totalCrc = Number(x.monto_crc) || 0;
    const tc = Number(x.tipo_cambio) || (totalCrc ? totalCrc / total : 0);
    const base = total - iva - (tc ? (Number(x.licencia_crc) || 0) / tc : 0);
    return R.recargoTardia({ rol: x.rol, dia: window.HoraCR.dia(x.creado), torneos: x.torneos, titulo: x.titulo, nacimiento: x.nacimiento, metodo: x.pago_metodo,
      pctInscripcion: x.codigo_descuento ? R.porcentajesCodigo(x.descuento_pct, x.descuento_aplica, x.descuento_porcentajes).inscripcion : 0,
      torneosUsd: linea ? linea.usd : 0, ivaTasa: iva && base > 0 ? iva / base : 0 });
  }
  const sumaRecargo = (lista) => Math.round(lista.reduce((s, x) => s + recargoDe(x), 0) * 100) / 100;
  const sumaRecargoCrc = (lista) => Math.round(lista.reduce((s, x) => s + recargoDe(x) * R.tipoCambioDe(x), 0));
  function textoRecargo(lista) {
    const porRevisar = lista.filter((x) => x.pago_estado === "por_revisar");
    return (lista.length === 1 ? "1 inscripción" : lista.length + " inscripciones") + " del 17 al 20 de diciembre (el monto es lo de los pagos verificados)"
      + (porRevisar.length ? " · falta revisar " + R.ambos(sumaRecargo(porRevisar), sumaRecargoCrc(porRevisar)) : "");
  }

  /* Las fichas que abren una ventana con una sección entera, que así no ocupa la
     página: «Títulos y normas» (normas()) y «Resumen por delegación»
     (MetropolitanoDelegaciones.pintar), pedidos del dueño del 19/12/2026. Cada
     ventana es un <dialog id="<cual>-ventana"> del HTML, con su «Cerrar». */
  function fichaVentana(titulo, sub, cual) {
    const d = document.createElement("button"); d.type = "button";
    d.className = "bg-white dark:bg-brand-900 rounded-xl shadow p-3 text-left w-full cursor-pointer hover:ring-2 hover:ring-accent-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    d.dataset.abreVentana = cual;
    d.setAttribute("aria-haspopup", "dialog");
    const a = document.createElement("p"); a.className = "text-xs text-brand-500 dark:text-brand-300"; a.textContent = titulo;
    const b = document.createElement("p"); b.className = "text-sm font-semibold text-brand-800 dark:text-white mt-1"; b.textContent = sub;
    d.append(a, b);
    d.addEventListener("click", () => { const v = $(cual + "-ventana"); if (v && !v.open) v.showModal(); });
    return d;
  }
  ["normas", "delegaciones", "codigos", "proveedores", "patrocinadores", "limpieza"].forEach((cual) => { const b = $(cual + "-cerrar"); if (b) b.addEventListener("click", () => $(cual + "-ventana").close()); });

  /* Titulados y normas (pedido del dueño, 9/12/2026: «la cantidad de titulados
     para revisar los requisitos de los torneos, qué normas da cada uno y si se
     logra aplicar como categoría C»). Las reglas están en js/normas-torneo.js;
     aquí solo se arma cada torneo con sus inscritos y se pinta. Cuentan los
     jugadores activos sin el pago rechazado, con el título, la federación y el
     Elo estándar que trajo FIDE al inscribirse. */
  const ORDEN_TITULOS = window.NormasTorneo.TITULOS;
  function normas(act, esCR) {
    const caja = $("normas"); if (!caja) return;
    caja.textContent = "";
    repintarNormas = () => normas(act, esCR);
    arbitrosNormas = act.filter((x) => x.rol === "arbitro" && x.pago_estado !== "rechazado")
      .sort((p, q) => (p.apellidos + p.nombre).localeCompare(q.apellidos + q.nombre, "es"));
    pedirTitulos();
    const juega = (t) => (x) => x.rol === "jugador" && x.torneos.includes(t) && x.pago_estado !== "rechazado";
    const comoJugador = (x) => ({ titulo: x.titulo, fed: x.federacion || (esCR(x) ? "CRC" : ""), elo: x.elo_estandar, sexo: x.sexo === "f" ? "f" : "m" });
    // El ritmo «90 min + 30 s» → minutos por jugador contando 60 jugadas (B.01, 1.1.3).
    const minutos = (ritmo) => { const m = /(\d+)\s*min(?:\s*\+\s*(\d+)\s*s)?/.exec(ritmo || ""); return m ? Number(m[1]) + Number(m[2] || 0) : 0; };
    const porDia = (t) => Math.max(0, ...Object.values(R.rondas(t).reduce((o, r) => { const d = r.inicio.slice(0, 10); o[d] = (o[d] || 0) + 1; return o; }, {})));
    const clasicos = Object.keys(R.TORNEOS).filter((t) => R.TORNEOS[t].clasico);

    const intro = document.createElement("p"); intro.className = "text-xs text-brand-500 dark:text-brand-300 mb-3 max-w-3xl";
    intro.textContent = "Con los inscritos de hoy (sin los pagos rechazados), qué puede dar cada torneo. Las normas de jugador dicen si el campo las hace posibles en teoría: después dependen del pareo y los resultados. Las de árbitro y las categorías de torneo son las de FIDE B.06.1 y B.06.3.";
    const grilla = document.createElement("div"); grilla.className = "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3";
    caja.append(intro, datosCertificados(), grilla);

    // El festival es A + B, y el U14 va aparte (decisión del dueño, 16/12/2026):
    // con el U14, sus jugadores sin Elo bajaban el porcentaje con Elo de la
    // categoría C (B.06.3, 1.3.3.2c), que es lo que el festival tiene que dar.
    // Se calcula antes que las tarjetas porque el FA1 y el IA1 de un árbitro del
    // A o del B llevan las cifras del festival entero.
    const listaFestival = act.filter((x) => FESTIVAL.some((t) => juega(t)(x)));
    festivalNormas = { lista: listaFestival, ev: window.NormasTorneo.evaluar(listaFestival.map(comoJugador), { rondas: Math.min(...FESTIVAL.map((t) => R.rondas(t).length)), estandar: true }) };
    clasicos.forEach((t) => {
      const lista = act.filter(juega(t));
      jugadoresNormas[t] = lista.map(comoJugador);
      const ev = window.NormasTorneo.evaluar(jugadoresNormas[t], { rondas: R.rondas(t).length, minutos: minutos(R.TORNEOS[t].ritmo), porDia: porDia(t), estandar: true });
      topesTorneo[t] = ev.certificados;
      grilla.append(tarjetaNormas(R.TORNEOS[t].nombre, R.TORNEOS[t].ritmo + ", " + R.rondas(t).length + " rondas" + (FESTIVAL.includes(t) ? " · en el festival" : " · aparte"), ev, lista, t));
    });
    grilla.append(tarjetaNormas("Festival (" + FESTIVAL.map((t) => R.TORNEOS[t].corto).join(" + ") + ")",
      "el evento del Metropolitano: " + FESTIVAL.map((t) => R.TORNEOS[t].corto).join(" y ") + " juntos, el U14 aparte; para la categoría C", festivalNormas.ev, listaFestival, null));

    const notas = document.createElement("ul"); notas.className = "list-disc pl-5 text-xs text-brand-600 dark:text-brand-300 mt-3 space-y-1 max-w-4xl";
    [
      "Categoría C (B.06.3, 1.3.3.2c): 9 rondas o más, más de 150 participantes, 75 % con Elo y 20 titulados (GM, WGM, IM, WIM, FM o WFM) de al menos 3 federaciones, valorado para Elo estándar; vale un torneo solo o el festival entero. El blitz no cuenta. El festival del Metropolitano es A + B, y el U14 va aparte: el U14 también se valora para Elo estándar, pero sus jugadores sin Elo bajaban el porcentaje con Elo del festival. Si la Asamblea del 27/12 deja de contar el 60 + 30 como estándar, el B ya no suma y el festival se queda en el A solo.",
      "El festival es un solo evento para FIDE: el FA1 o el IA1 de un árbitro del A o del B lleva los códigos FRS de los dos torneos y las cifras sumadas (jugadores, con Elo, federaciones y titulados), como pide FIDE para los eventos de varios torneos. El U14 tiene los suyos. El IT3 es de cada torneo.",
      "Categoría D (1.3.4): las mismas condiciones que una norma de Árbitro Internacional.",
      "Ritmos cortos (resolución del Consejo de FIDE del 13/11/2026, vigente; la Asamblea extraordinaria del 27/12 puede cambiarla): el 60 + 30 cuenta como ritmo estándar para el Elo y da normas, y el 45 + 30 también si no juega nadie de 2400 o más; para dar normas, 2 rondas por día como mucho, y de esos torneos vale una sola norma por título, también de árbitro.",
      "Normas de árbitro (B.06.1, 2.10): cada árbitro saca una sola norma de un mismo festival, y sus normas no pueden ser de torneos con fechas que se solapan. Unir los torneos en festival no da más normas: solo sirve para la categoría C, y si FIDE lo toma como un solo evento puede dar menos (una por cada 25 del festival entero), así que la página cuida los dos topes. Lo que da más certificados es que cada torneo tenga más jugadores (uno por cada 25).",
      "Para que un AI pase de categoría D a C (5.4): un año con el título, activo, y haber sido árbitro principal o adjunto principal, con evaluación positiva, en dos torneos C, o en uno C y tres D, en los últimos cinco años. Los torneos no pueden haberse usado antes para otra categoría o título (7.3).",
      "Para las normas de jugador, además (B.01, 1.1): el torneo registrado en FIDE 30 días antes de empezar, el árbitro principal AI o AF y siempre uno de ellos en la sala, y los Elo de la lista vigente al empezar.",
    ].forEach((x) => { const li = document.createElement("li"); li.textContent = x; notas.append(li); });
    caja.append(notas);
  }

  const ESTADO = {
    si: { marca: "✓", clase: "text-green-800 dark:text-green-300" },
    una: { marca: "◐", clase: "text-amber-800 dark:text-amber-300" },
    no: { marca: "✗", clase: "text-red-800 dark:text-red-300" },
  };
  const listaTextos = (textos) => {
    const u = document.createElement("ul"); u.className = "list-disc pl-5 text-xs text-brand-600 dark:text-brand-300";
    textos.forEach((x) => { const i = document.createElement("li"); i.textContent = x; u.append(i); });
    return u;
  };
  // Lo que falta, plegado: «Qué falta» se abre al tocarlo (las normas de jugador
  // repiten casi lo mismo y alargaban la tarjeta sin decir nada nuevo).
  const plegado = (titulo, hijos) => {
    const d = document.createElement("details"); d.className = "text-xs";
    const s = document.createElement("summary"); s.className = "underline cursor-pointer text-brand-600 dark:text-brand-300"; s.textContent = titulo;
    d.append(s, ...hijos); return d;
  };
  // Una línea «✓ Norma de AF: sí»: la marca y la palabra siempre van escritas.
  function lineaNorma(nombre, r, siTexto, clave, plegar) {
    const e = ESTADO[r.estado] || ESTADO.no;
    const li = document.createElement("li"); li.dataset.norma = clave; li.dataset.estado = r.estado;
    const p = document.createElement("p"); p.className = "font-semibold " + e.clase;
    p.textContent = e.marca + " " + nombre + ": " + (r.estado === "si" ? siTexto : r.estado === "una" ? (r.una || "sí, una vez por solicitud") : "no");
    li.append(p);
    const det = r.estado === "no" ? r.faltan : (r.via ? [r.via] : []);
    if (det.length) li.append(plegar && r.estado === "no" ? plegado("Qué falta", [listaTextos(det)]) : listaTextos(det));
    return li;
  }

  function tarjetaNormas(nombre, sub, ev, lista, torneo) {
    const c = ev.cuentas;
    const d = document.createElement("section"); d.className = "bg-white dark:bg-brand-900 rounded-xl shadow p-3 text-sm";
    d.dataset.normasTorneo = torneo || "festival";
    const h = document.createElement("h3"); h.className = "font-semibold text-brand-800 dark:text-white"; h.textContent = nombre;
    const s = document.createElement("p"); s.className = "text-xs text-brand-500 dark:text-brand-300 mb-2"; s.textContent = sub;
    // Los titulados: un botón que abre quiénes son, como las cifras de arriba.
    const tit = document.createElement("button"); tit.className = "bg-brand-50 dark:bg-brand-950 rounded-lg p-2 mb-2";
    const ta = document.createElement("p"); ta.className = "text-xs text-brand-500 dark:text-brand-300"; ta.textContent = "Titulados";
    const tb = document.createElement("p"); tb.className = "text-xl font-bold text-brand-800 dark:text-white"; tb.textContent = c.titulados;
    tb.dataset.titulados = String(c.titulados);
    const tc = document.createElement("p"); tc.className = "text-xs text-brand-700 dark:text-brand-200";
    tc.textContent = c.titulados ? ORDEN_TITULOS.filter((k) => c.porTitulo[k]).map((k) => k + " " + c.porTitulo[k]).join(" · ") + (c.titulados !== c.tituladosNorma ? " (" + c.tituladosNorma + " sin CM ni WCM)" : "") : "Ningún titulado";
    tit.append(ta, tb, tc);
    const conTitulo = lista.filter((x) => ORDEN_TITULOS.includes(String(x.titulo || "").toUpperCase()))
      .sort((p, q) => ORDEN_TITULOS.indexOf(String(p.titulo).toUpperCase()) - ORDEN_TITULOS.indexOf(String(q.titulo).toUpperCase()) || (Number(q.elo_estandar) || 0) - (Number(p.elo_estandar) || 0));
    ficha(tit, "Titulados · " + nombre, conTitulo, (x) => String(x.titulo).toUpperCase() + " · " + (x.federacion || "—") + " · Elo " + (x.elo_estandar || "—"));
    const datos = document.createElement("p"); datos.className = "text-xs text-brand-700 dark:text-brand-200 mb-2";
    datos.textContent = c.n + " jugadores · " + c.conElo + " con Elo (" + c.pctElo + " %) · " + c.federaciones.length + " federaciones" + (c.federaciones.length ? " (" + c.federaciones.slice(0, 6).map((f) => f.fed + " " + f.jugadores).join(", ") + (c.federaciones.length > 6 ? "…" : "") + ")" : "");
    const extra = [], extraFinal = [];
    // Quién no se valora para Elo con este ritmo (reglamento de Elo 1.1).
    if (ev.elo.aviso) { const w = document.createElement("p"); w.className = "text-xs font-semibold mb-2 " + ESTADO.una.clase; w.dataset.eloAviso = String(ev.elo.noSeValoran); w.textContent = "⚠ " + ev.elo.aviso; extra.push(w); }
    const ul = document.createElement("ul"); ul.className = "space-y-2";
    // Cuántas normas de árbitro da, escrito en la línea misma (pedido del dueño,
    // 16/12/2026): «sí, hasta 2», no un «sí» con la cuenta en otro párrafo.
    const cuantas = ev.certificados === 1 ? "1 norma" : ev.certificados + " normas";
    const lineaArbitro = (nombre, r, clave) => {
      const li = lineaNorma(nombre, r, "sí, " + cuantas, clave);
      if (r.estado === "no") return li;
      li.dataset.certificados = String(ev.certificados);
      if (r.estado === "una") { const p = li.querySelector("p"); p.textContent += "; en el torneo, hasta " + cuantas; }
      return li;
    };
    // Cómo se reparten (pedido del dueño, 16/12/2026): el tope es del torneo, no de
    // cada título, así que AF y AI salen del mismo montón.
    const reparto = () => {
      const af = ev.af.estado !== "no", ai = ev.ai.estado !== "no", n = ev.certificados;
      if (!af && !ai) return null;
      const t = ["Cómo se reparten: " + (n === 1 ? "la norma es" : "las " + n + " son") + " del torneo, entre AF y AI juntas: una por cada 25 jugadores o fracción (B.06.1, 2.7.1)."];
      if (af && ai) t.push(n === 1 ? "Es una sola: o de AI o de AF."
        : "Se dan como quieras, por ejemplo 1 de AI y " + (n - 1) + " de AF, o las " + n + " de AI; pero cada una de AI es una menos de AF.");
      else t.push(af ? "Este torneo no da normas de AI: " + (n === 1 ? "es de AF." : "las " + n + " son de AF.") : "Este torneo no da normas de AF: " + (n === 1 ? "es de AI." : "las " + n + " son de AI."));
      t.push("Cada árbitro recibe una sola. Compiten por ellas los árbitros de la lista que todavía no son AI, sin el principal, que las firma (2.8), ni el asistente (2.4.4).");
      if (ai) t.push("Una norma de AI vale también para pedir el AF (3.12): si alguien todavía no es AF, darle una de AI le sirve para los dos.");
      const li = document.createElement("li"); li.dataset.reparto = String(n);
      li.append(listaTextos(t));
      return li;
    };
    if (torneo) {
      const claves = Object.keys(ev.jugador);
      if (claves.some((k) => ev.jugador[k].estado !== "no")) claves.forEach((k) => ul.append(lineaNorma("Norma de " + k, ev.jugador[k], "posible en teoría", k, true)));
      else {
        // Ninguna: una sola línea, con lo que falta de cada una plegado.
        const li = document.createElement("li"); li.dataset.norma = "jugador"; li.dataset.estado = "no";
        const p = document.createElement("p"); p.className = "font-semibold " + ESTADO.no.clase; p.textContent = ESTADO.no.marca + " Normas de jugador (" + claves.join(", ") + "): ninguna";
        li.append(p, plegado("Qué falta en cada una", claves.flatMap((k) => {
          const h4 = document.createElement("p"); h4.className = "font-semibold mt-1"; h4.textContent = k;
          return [h4, listaTextos(ev.jugador[k].faltan)];
        })));
        ul.append(li);
      }
      ul.append(lineaArbitro("Norma de AF", ev.af, "af"));
      ul.append(lineaArbitro("Norma de AI (categoría D)", ev.ai, "ai"));
      const rep = reparto(); if (rep) ul.append(rep);
      if (ev.af.estado !== "no" || ev.ai.estado !== "no") extraFinal.push(darNormas(torneo, ev));
    } else {
      // El festival no da normas propias: salen de cada torneo (B.06.1, 2.10).
      const k = document.createElement("p"); k.className = "text-xs text-brand-700 dark:text-brand-200 mb-2"; k.dataset.festivalNormas = "";
      // El tope del festival (pedido del dueño, 16/12/2026): si FIDE lo cuenta
      // como un solo evento, da una norma por cada 25 de todos sus jugadores
      // (2.7.1), que puede ser menos que la suma de A y B por separado. La
      // página cuida los dos topes, el de cada torneo y este.
      const fe = estadoNormas(), dadasF = dadasEnFestival(fe), suma = FESTIVAL.reduce((s, t) => s + (topesTorneo[t] || 0), 0);
      k.dataset.festivalTope = String(ev.certificados); k.dataset.festivalDadas = String(dadasF);
      k.textContent = "Normas de árbitro: hasta " + ev.certificados + " en total entre " + FESTIVAL.map((t) => R.TORNEOS[t].corto).join(" y ")
        + " (una por cada 25 de sus " + ev.cuentas.n + " jugadores, B.06.1 2.7.1, si FIDE toma el festival como un solo evento)"
        + (suma > ev.certificados ? ", aunque por separado sumen " + suma : "") + ". Dadas: " + dadasF + " de " + ev.certificados
        + ". Cada árbitro saca una sola de todo el festival (2.10).";
      extra.push(k);
      if (ev.af.estado !== "no" || ev.ai.estado !== "no") extraFinal.push(darNormas("festival", ev));
      extraFinal.push(subirCategoria(ev));
    }
    ul.append(lineaNorma("Categoría C", ev.catC, "sí", "catC"));
    d.append(h, s, tit, datos, ...extra, ul, ...extraFinal);
    return d;
  }

  /* A quién se le da cada norma de árbitro y su FA1 o IA1 lleno (pedido del
     dueño, 16/12/2026). Lo elegido y los datos comunes (el principal, quien
     autentica, los códigos FRS) se guardan en esta computadora: son una
     ayuda para llenar los formularios, no un registro; el certificado vale
     cuando lo firman el principal y la federación (B.06.1, 2.8). Las reglas
     que se cuidan: el tope del torneo (2.7.1) y una sola norma por árbitro
     en todo el Metropolitano, porque los torneos se juegan en las mismas
     fechas (2.10). */
  const CLAVE_NORMAS = "metropolitano-normas-arbitro-v1";
  const FESTIVAL = ["A", "B"];
  let repintarNormas = () => {}, arbitrosNormas = [], festivalNormas = null;
  const jugadoresNormas = {};
  const topesTorneo = {};
  // Las normas dadas en el A o el B, a árbitros que siguen inscritos.
  // «festival»: la norma dada desde la tarjeta del festival, como un solo evento (pedido del dueño, 17/12/2026).
  const enFestival = (t) => t === "festival" || FESTIVAL.includes(t);
  const nombreTorneo = (t) => (t === "festival" ? "Festival (" + FESTIVAL.map((x) => R.TORNEOS[x].corto).join(" + ") + ")" : R.TORNEOS[t].nombre);
  const dadasEnFestival = (e, sin) => Object.keys(e.dadas).filter((k) => k !== sin && enFestival(e.dadas[k].torneo) && arbitrosNormas.some((b) => String(b.id) === k)).length;

  /* El título de árbitro de cada uno (pedido del dueño, 16/12/2026: «si un
     árbitro es AF no necesita la de AF»). Sale de la lista de árbitros de FIDE
     que guarda la herramienta Árbitros de Costa Rica (arbitros_cr_fide, que
     administración puede leer) y se puede corregir a mano en la tarjeta: la
     lista es de noviembre y no trae a los de otras federaciones. Un AF solo
     puede recibir la de AI; un AI no necesita ninguna (B.06.1, 4.12: las de
     AI se logran después de tener el AF). */
  // Los que la lista de FIDE guardada no trae, dichos por el dueño: Miguel Ángel
  // Zometa es AF (16/12/2026) y no aparece en arbitros_cr_fide. Lo corregido a
  // mano en la tarjeta manda sobre esto.
  const TITULOS_CONOCIDOS = { "6701590": "FA" };
  const titulosFide = Object.assign({}, TITULOS_CONOCIDOS);
  let titulosPedidos = "";
  async function pedirTitulos() {
    const ids = arbitrosNormas.map((a) => Number(a.fide_id)).filter((x) => x > 0);
    const clave = ids.slice().sort().join(",");
    if (!ids.length || clave === titulosPedidos) return;
    titulosPedidos = clave;
    let r;
    try { r = await window.sb.from("arbitros_cr_fide").select("fide_id,titulo").in("fide_id", ids); } catch (_) { return; }
    const data = r && r.data;
    if (!r || r.error || !Array.isArray(data)) return;
    data.forEach((r) => { if (!TITULOS_CONOCIDOS[String(r.fide_id)]) titulosFide[String(r.fide_id)] = String(r.titulo || "").toUpperCase(); });
    repintarNormas();
  }
  const tituloDe = (a, e) => (e.datos.tituloArb[String(a.id)] || titulosFide[String(a.fide_id)] || "");
  // Las normas que puede recibir con su título, dentro de las que da el torneo.
  function normasPara(a, e, ev) {
    const t = tituloDe(a, e);
    if (t === "IA") return [];
    const da = [];
    if (t !== "FA" && ev.af.estado !== "no") da.push("af");
    if (ev.ai.estado !== "no") da.push("ai");
    return da;
  }
  const PRINCIPAL = "Oscar Angulo Cubero, IA (FIDE ID 6501435)";
  const AUTENTICA = "Luis Eduardo Quirós Rojas, Presidente, Federación Costarricense de Ajedrez (FIDE ID 6500293)";
  function estadoNormas() {
    let e = null;
    try { e = JSON.parse(localStorage.getItem(CLAVE_NORMAS)); } catch (_) { e = null; }
    e = e && typeof e === "object" ? e : {};
    e.datos = Object.assign({ principal: "", fedPrincipal: "CRC", correoPrincipal: "", autentica: "", frs: {},
      organizador: "Federación Costarricense de Ajedrez", contacto: "metropolitano@fcacostarica.com", programa: "Swiss-Manager",
      adjunto: {}, arbitros: {}, tituloArb: {}, ia3: {} }, e.datos || {});
    ["frs", "adjunto", "arbitros", "tituloArb", "ia3"].forEach((k) => { if (!e.datos[k] || typeof e.datos[k] !== "object") e.datos[k] = {}; });
    // El principal y quien autentica, dichos por el dueño (17/12/2026), con sus
    // datos de ratings.fide.com. Se pueden cambiar; vacíos, vuelven a estos.
    if (!e.datos.principal) e.datos.principal = PRINCIPAL;
    if (!e.datos.autentica) e.datos.autentica = AUTENTICA;
    // El código FRS de cada torneo, el FIDE-Event-ID de chess-results (pedido
    // del dueño, 21/12/2026). Se puede cambiar; vacío, vuelve a este.
    Object.keys(R.TORNEOS).forEach((t) => { if (!e.datos.frs[t] && R.TORNEOS[t].fide) e.datos.frs[t] = String(R.TORNEOS[t].fide); });
    e.dadas = e.dadas && typeof e.dadas === "object" ? e.dadas : {};
    return e;
  }
  function guardarNormas(e) { try { localStorage.setItem(CLAVE_NORMAS, JSON.stringify(e)); } catch (_) { /* sin almacenamiento: sigue en pantalla */ } }

  // Los datos que llevan todos los certificados, una sola vez arriba de las tarjetas.
  function datosCertificados() {
    const e = estadoNormas();
    const d = document.createElement("details"); d.className = "bg-white dark:bg-brand-900 rounded-xl shadow p-3 mb-3 text-sm max-w-4xl"; d.dataset.datosCertificados = "";
    const s = document.createElement("summary"); s.className = "cursor-pointer font-semibold text-brand-800 dark:text-white";
    s.textContent = "Datos para los formularios de FIDE (FA1, IA1 e IT3)";
    const p = document.createElement("p"); p.className = "text-xs text-brand-600 dark:text-brand-300 mt-2 mb-2";
    p.textContent = "Van en todos los formularios. Se guardan en esta computadora. Los códigos FRS son los que da FIDE al registrar cada torneo: chess-results los muestra como «FIDE-Event-ID». Si dejas vacíos los árbitros de un torneo, el IT3 pone a los que les diste norma ahí.";
    const g = document.createElement("div"); g.className = "grid grid-cols-1 sm:grid-cols-2 gap-2";
    const campo = (etiqueta, valor, guardar, id) => {
      const l = document.createElement("label"); l.className = "text-xs text-brand-700 dark:text-brand-200"; l.htmlFor = id; l.textContent = etiqueta;
      const i = document.createElement("input"); i.id = id; i.type = "text"; i.value = valor || "";
      i.className = "mt-1 w-full rounded border border-brand-300 dark:border-brand-600 bg-white dark:bg-brand-950 px-2 py-1 text-sm text-brand-900 dark:text-white";
      i.addEventListener("input", () => { const x = estadoNormas(); guardar(x, i.value.trim()); guardarNormas(x); });
      const envoltura = document.createElement("div"); envoltura.append(l, i); g.append(envoltura);
    };
    campo("Árbitro principal (nombre como va en FIDE)", e.datos.principal, (x, v) => { x.datos.principal = v; }, "cert-principal");
    campo("Federación del principal", e.datos.fedPrincipal, (x, v) => { x.datos.fedPrincipal = v; }, "cert-fed-principal");
    campo("Correo del principal (para el IT3)", e.datos.correoPrincipal, (x, v) => { x.datos.correoPrincipal = v; }, "cert-correo-principal");
    campo("Quien autentica por la federación (nombre y cargo)", e.datos.autentica, (x, v) => { x.datos.autentica = v; }, "cert-autentica");
    campo("Organizador (para el IT3)", e.datos.organizador, (x, v) => { x.datos.organizador = v; }, "cert-organizador");
    campo("Correo de contacto del organizador (para el IT3)", e.datos.contacto, (x, v) => { x.datos.contacto = v; }, "cert-contacto");
    campo("Programa de pareo (para el IT3; vacío si es a mano)", e.datos.programa, (x, v) => { x.datos.programa = v; }, "cert-programa");
    Object.keys(R.TORNEOS).filter((t) => R.TORNEOS[t].clasico).forEach((t) => {
      const k = t.toLowerCase(), nom = R.TORNEOS[t].nombre;
      campo("Código FRS del " + nom, e.datos.frs[t], (x, v) => { x.datos.frs[t] = v; }, "cert-frs-" + k);
      campo("Adjunto principal del " + nom + " (para el IT3)", e.datos.adjunto[t], (x, v) => { x.datos.adjunto[t] = v; }, "cert-adjunto-" + k);
      campo("Árbitros del " + nom + ", separados por coma (para el IT3)", e.datos.arbitros[t], (x, v) => { x.datos.arbitros[t] = v; }, "cert-arbitros-" + k);
    });
    d.append(s, p, g);
    return d;
  }

  // «90 min + 30 s» → como lo escribe FIDE.
  function ritmoEnIngles(ritmo) {
    const m = /(\d+)\s*min(?:\s*\+\s*(\d+)\s*s)?/.exec(ritmo || "");
    return m ? m[1] + " minutes" + (m[2] ? " + " + m[2] + " seconds increment per move, starting from move 1" : "") : (ritmo || "");
  }
  const diaFide = (iso) => { const [a, m, d] = String(iso || "").slice(0, 10).split("-"); return d ? d + "/" + m + "/" + a : ""; };

  const EVENTO = "XLVII Torneo Internacional Metropolitano 2026";
  // El FA1 o el IA1. Un torneo del festival es parte de un evento de varios
  // torneos: FIDE pide todos los códigos FRS y las cifras sumadas
  // (arbiters.fide.com, «New Certificates (FA1, IA1)», 6/10/2024).
  function datosFormulario(arb, torneo, ev) {
    const e = estadoNormas();
    const torneos = enFestival(torneo) && festivalNormas ? FESTIVAL : [torneo];
    const c = torneos.length > 1 ? festivalNormas.ev.cuentas : ev.cuentas;
    const dias = torneos.flatMap((t) => R.rondas(t).map((r) => r.inicio.slice(0, 10))).sort();
    const varios = torneos.length > 1;
    return {
      apellidos: arb.apellidos, nombre: arb.nombre, fideId: arb.fide_id || "", federacion: arb.federacion || "",
      // El festival va con el nombre del evento solo (pedido del dueño, 21/12/2026):
      // qué torneos abarca lo dicen los dos códigos FRS.
      evento: varios ? EVENTO : EVENTO + " - " + R.TORNEOS[torneo].nombre,
      frs: torneos.map((t) => e.datos.frs[t] ? (varios ? R.TORNEOS[t].corto + ": " : "") + e.datos.frs[t] : "").filter(Boolean).join("; "),
      fedEvento: "CRC", sede: "Estadio Nacional, San José",
      primera: diaFide(dias[0]), ultima: diaFide(dias[dias.length - 1]),
      sistema: "Swiss", rondas: String(Math.min(...torneos.map((t) => R.rondas(t).length))), jugadores: String(c.n), conElo: String(c.conElo),
      federaciones: String(c.federaciones.length), titulados: String(c.titulados),
      ritmo: varios ? torneos.map((t) => R.TORNEOS[t].corto + ": " + R.TORNEOS[t].ritmo).join("; ") + " (increment per move from move 1)" : ritmoEnIngles(R.TORNEOS[torneo].ritmo),
      principal: { nombre: e.datos.principal, cargo: "Chief Arbiter", federacion: e.datos.fedPrincipal },
      autentica: e.datos.autentica,
    };
  }

  // El IT3: es de cada torneo (cada uno tiene su registro en FIDE).
  function datosIT3(torneo) {
    const e = estadoNormas(), T = R.TORNEOS[torneo], rs = R.rondas(torneo);
    const porDia = []; rs.forEach((r) => { const d = r.inicio.slice(0, 10); const u = porDia[porDia.length - 1]; if (u && u.d === d) u.n += 1; else porDia.push({ d, n: 1 }); });
    const escritos = String(e.datos.arbitros[torneo] || "").split(",").map((x) => x.trim()).filter(Boolean);
    const conNorma = arbitrosNormas.filter((a) => e.dadas[String(a.id)] && [torneo, FESTIVAL.includes(torneo) ? "festival" : torneo].includes(e.dadas[String(a.id)].torneo))
      .map((a) => a.nombre + " " + a.apellidos + (a.fide_id ? " (FIDE " + a.fide_id + ")" : ""));
    return {
      federacion: "CRC", torneo: EVENTO + " - " + T.nombre + (e.datos.frs[torneo] ? " (FRS " + e.datos.frs[torneo] + ")" : ""),
      lugar: "Costa Rica, San José (Estadio Nacional)", inicio: rs.length ? diaFide(rs[0].inicio) : "", fin: rs.length ? diaFide(rs[rs.length - 1].inicio) : "",
      organizador: e.datos.organizador, contacto: e.datos.contacto, rondas: String(rs.length), porDia: porDia.map((x) => x.n).join(", "),
      ritmo: ritmoEnIngles(T.ritmo), tipo: "Individual Swiss", sistemaSuizo: "Dutch System (FIDE C.04.3)", programa: e.datos.programa, observaciones: "",
      tabla: window.NormaArbitroFIDE.tablaIT3(jugadoresNormas[torneo] || [], "CRC"),
      principal: e.datos.principal, contactoPrincipal: e.datos.correoPrincipal, adjunto: e.datos.adjunto[torneo] || "",
      arbitros: escritos.length ? escritos : conNorma,
    };
  }

  /* El IA3 del principal (pedido del dueño, 17/12/2026): la solicitud para
     subir de la categoría D a la C de Árbitro Internacional, con el festival
     A + B como el torneo de categoría C. La presenta la federación a la
     Comisión de Árbitros (B.06.3, 7.2) y paga la cuota (7.4). Se pide con 1
     torneo C y 3 D, o 2 C, de los últimos 5 años, como principal o adjunto
     con evaluación positiva (5.4), empezados después de la última subida de
     categoría (7.3). Los tres D no se inventan: los escribe el dueño, porque
     solo él sabe cuáles le valen; contar como tres los tres torneos de un
     mismo festival es dudoso. */
  const CANDIDATO = { apellidos: "Angulo Cubero", nombre: "Oscar", fideId: "6501435", federacion: "CRC" };
  function datosIA3() {
    const e = estadoNormas(), x = e.datos.ia3, actuales = Array.isArray(x.actuales) ? x.actuales : [];
    return Object.assign({ federacionSolicita: "Costa Rican", subida: "DC", fechaCategoria: x.fechaCategoria || "", opcion: "1+3",
      objetivo: [{
        // El alcance va con los códigos, como pide la nota del formulario para un evento de varios torneos.
        evento: EVENTO,
        frs: FESTIVAL.map((t) => e.datos.frs[t] ? R.TORNEOS[t].corto + ": " + e.datos.frs[t] : "").filter(Boolean).join("; ") + " (Chief Arbiter of both tournaments)",
        categoria: "C", rol: "Chief" }],
      actual: [0, 1, 2].map((i) => { const a = actuales[i] || {}; return { evento: a.evento || "", frs: a.frs || "", categoria: a.evento ? "D" : "", rol: a.evento ? (a.rol || "Chief") : "" }; }),
      oficial: String(e.datos.autentica || "").replace(/\s*\(FIDE ID[^)]*\)\s*$/, "") }, CANDIDATO);
  }
  function subirCategoria(ev) {
    const e = estadoNormas(), x = e.datos.ia3;
    const sec = document.createElement("div"); sec.className = "mt-3 border-t border-brand-200 dark:border-brand-700 pt-2"; sec.dataset.subirCategoria = "";
    const h = document.createElement("h4"); h.className = "font-semibold text-brand-800 dark:text-white text-sm"; h.textContent = "Tu IA3: subir de la categoría D a la C";
    const cumple = ev.catC.estado === "si";
    const est = document.createElement("p"); est.className = "text-xs font-semibold mb-1 " + (cumple ? ESTADO.si.clase : ESTADO.no.clase); est.dataset.ia3CatC = cumple ? "si" : "no";
    est.textContent = cumple ? "Hoy el festival cumple la categoría C (B.06.3, 1.3.3)."
      : "Hoy el festival todavía no cumple la categoría C (B.06.3, 1.3.3)" + (ev.catC.faltan.length ? ": " + ev.catC.faltan.join("; ") : "") + ". Las cifras cambian con las inscripciones: descárgalo cuando termine el torneo.";
    const p = document.createElement("p"); p.className = "text-xs text-brand-600 dark:text-brand-300 mb-2";
    p.textContent = "Sale lleno con tus datos (" + CANDIDATO.nombre + " " + CANDIDATO.apellidos + ", FIDE " + CANDIDATO.fideId + "), el festival como tu torneo C de principal y, como el que lo presenta por la federación, quien autentica en «Datos para los formularios». Lo presenta la FCA a la Comisión de Árbitros de FIDE y paga la cuota (7.2 y 7.4). Hacen falta además 3 torneos D (o un segundo C) de los últimos 5 años, como principal o adjunto, empezados después de tu categoría D (5.4 y 7.3): escríbelos aquí. La firma y la fecha de la federación van a mano.";
    const g = document.createElement("div"); g.className = "grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2";
    const clase = "mt-1 w-full rounded border border-brand-300 dark:border-brand-600 bg-white dark:bg-brand-950 px-2 py-1 text-sm text-brand-900 dark:text-white";
    const campo = (etiqueta, valor, guardar, id, ancho) => {
      const l = document.createElement("label"); l.className = "text-xs text-brand-700 dark:text-brand-200" + (ancho ? " sm:col-span-2" : ""); l.htmlFor = id; l.textContent = etiqueta;
      const i = document.createElement("input"); i.id = id; i.type = "text"; i.value = valor || ""; i.className = clase;
      i.addEventListener("input", () => { const y = estadoNormas(); guardar(y.datos.ia3, i.value.trim()); guardarNormas(y); });
      l.append(i); g.append(l);
    };
    const actual = (y, k) => { if (!Array.isArray(y.actuales)) y.actuales = []; while (y.actuales.length < 3) y.actuales.push({}); return y.actuales[k]; };
    campo("Fecha en que te dieron la categoría D (como la dice FIDE, DD/MM/AAAA)", x.fechaCategoria, (y, v) => { y.fechaCategoria = v; }, "ia3-fecha", true);
    [0, 1, 2].forEach((k) => {
      const a = (Array.isArray(x.actuales) && x.actuales[k]) || {};
      campo("Torneo D " + (k + 1) + ": nombre", a.evento, (y, v) => { actual(y, k).evento = v; }, "ia3-evento-" + (k + 1));
      campo("Torneo D " + (k + 1) + ": códigos FRS", a.frs, (y, v) => { actual(y, k).frs = v; }, "ia3-frs-" + (k + 1));
      const l = document.createElement("label"); l.className = "text-xs text-brand-700 dark:text-brand-200 sm:col-span-2"; l.htmlFor = "ia3-rol-" + (k + 1); l.textContent = "Torneo D " + (k + 1) + ": fuiste";
      const s = document.createElement("select"); s.id = "ia3-rol-" + (k + 1); s.className = clase;
      [["Chief", "Árbitro principal"], ["Deputy", "Adjunto principal"]].forEach(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; s.append(o); });
      s.value = a.rol === "Deputy" ? "Deputy" : "Chief";
      s.addEventListener("change", () => { const y = estadoNormas(); actual(y.datos.ia3, k).rol = s.value; guardarNormas(y); });
      l.append(s); g.append(l);
    });
    const b = document.createElement("button"); b.type = "button"; b.dataset.descargarIa3 = "";
    b.className = "text-xs font-semibold rounded bg-brand-700 text-white px-3 py-1 hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-accent-500";
    b.textContent = "Descargar el IA3 (de D a C)";
    b.addEventListener("click", async () => {
      b.disabled = true;
      try { descargar(await window.NormaArbitroFIDE.pdfIA3(datosIA3()), "IA3 - " + (CANDIDATO.nombre + " " + CANDIDATO.apellidos).replace(/\s+/g, "-") + " - D a C.pdf"); }
      catch (err) { window.Avisos.avisar("No se pudo armar el IA3: " + ((err && err.message) || "error desconocido"), { tipo: "error" }); }
      finally { b.disabled = false; }
    });
    sec.append(h, est, p, g, b);
    return sec;
  }

  function darNormas(torneo, ev) {
    const e = estadoNormas(), n = ev.certificados;
    const sec = document.createElement("div"); sec.className = "mt-3 border-t border-brand-200 dark:border-brand-700 pt-2"; sec.dataset.darNormas = torneo;
    const h = document.createElement("h4"); h.className = "font-semibold text-brand-800 dark:text-white text-sm"; h.textContent = "A quién se las das";
    const dadasAqui = Object.keys(e.dadas).filter((id) => e.dadas[id].torneo === torneo && arbitrosNormas.some((a) => String(a.id) === id));
    const cuenta = document.createElement("p"); cuenta.className = "text-xs text-brand-600 dark:text-brand-300 mb-1"; cuenta.dataset.normasDadas = String(dadasAqui.length);
    cuenta.textContent = torneo === "festival"
      ? "Dadas desde aquí: " + dadasAqui.length + "; entre A y B, con las de sus tarjetas: " + dadasEnFestival(e) + " de " + n + ". El FA1 o el IA1 sale como del festival: los dos códigos FRS y las cifras sumadas. Las cifras son las de hoy: descárgalo otra vez al terminar."
      : "Dadas: " + dadasAqui.length + " de " + n + ". Las cifras del formulario son las de hoy: descárgalo otra vez al terminar el torneo."
      + (FESTIVAL.includes(torneo) && festivalNormas ? " Del festival (" + FESTIVAL.map((t) => R.TORNEOS[t].corto).join(" + ") + "): " + dadasEnFestival(e) + " de " + festivalNormas.ev.certificados
        + " entre los dos. El FA1 o el IA1 sale como del festival: los dos códigos FRS y las cifras sumadas." : "");
    // El IT3 del torneo, para adjuntar a cada norma (lo da el organizador, dice el formulario).
    // El festival tiene dos: uno por torneo.
    sec.append(h, cuenta);
    if (torneo === "festival") {
      const av = document.createElement("p"); av.className = "text-xs text-brand-600 dark:text-brand-300 mb-1"; av.dataset.festivalLectura = "";
      av.textContent = "Darla desde aquí es contar A + B como un solo evento: lo que da se mide con el festival entero. El B.06.1 no lo dice ni lo prohíbe; si el árbitro trabajó en un solo torneo y ese torneo la da, lo más seguro es darla desde su tarjeta.";
      sec.append(av);
    }
    const fila3 = document.createElement("div"); fila3.className = "flex flex-wrap gap-x-3 mb-2";
    (torneo === "festival" ? FESTIVAL : [torneo]).forEach((t) => {
      const it3 = document.createElement("button"); it3.type = "button"; it3.dataset.descargarIt3 = t;
      it3.className = "text-xs underline text-brand-700 dark:text-brand-200";
      it3.textContent = "Descargar el IT3 del " + R.TORNEOS[t].nombre;
      it3.addEventListener("click", async () => {
        it3.disabled = true;
        try { descargar(await window.NormaArbitroFIDE.pdfIT3(datosIT3(t)), "IT3 - " + R.TORNEOS[t].nombre + ".pdf"); }
        catch (err) { window.Avisos.avisar("No se pudo armar el IT3: " + ((err && err.message) || "error desconocido"), { tipo: "error" }); }
        finally { it3.disabled = false; }
      });
      fila3.append(it3);
    });
    sec.append(fila3);
    if (!arbitrosNormas.length) {
      const v = document.createElement("p"); v.className = "text-xs text-brand-600 dark:text-brand-300"; v.textContent = "Todavía no hay árbitros inscritos.";
      sec.append(v); return sec;
    }
    const lista = document.createElement("ul"); lista.className = "space-y-2";
    arbitrosNormas.forEach((a) => {
      const id = String(a.id), suya = e.dadas[id];
      const li = document.createElement("li"); li.dataset.arbitro = id;
      const sel = document.createElement("select"); sel.id = "norma-" + torneo.toLowerCase() + "-" + id;
      sel.className = "rounded border border-brand-300 dark:border-brand-600 bg-white dark:bg-brand-950 px-1 py-0.5 text-xs text-brand-900 dark:text-white";
      const opcion = (v, t) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.append(o); };
      opcion("", "Sin norma");
      const puede = normasPara(a, e, ev);
      if (puede.includes("af")) opcion("af", "Norma de AF (FA1)");
      if (puede.includes("ai")) opcion("ai", "Norma de AI (IA1)");
      const l = document.createElement("label"); l.htmlFor = sel.id; l.className = "block text-xs text-brand-800 dark:text-brand-100";
      l.textContent = a.nombre + " " + a.apellidos + (a.fide_id ? " · FIDE " + a.fide_id : " · sin ID FIDE");
      li.append(l);
      const fila = document.createElement("div"); fila.className = "flex flex-wrap items-center gap-2 mt-0.5";
      // Su título: de la lista de FIDE, corregible aquí (la lista es de noviembre).
      const tit = document.createElement("select"); tit.id = "titulo-" + torneo.toLowerCase() + "-" + id; tit.dataset.tituloArbitro = id;
      tit.className = sel.className; tit.setAttribute("aria-label", "Título de árbitro de " + a.nombre + " " + a.apellidos);
      [["", "Sin título FIDE"], ["FA", "Es AF"], ["IA", "Es AI"]].forEach(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; tit.append(o); });
      const titulo = tituloDe(a, e); tit.value = ["FA", "IA"].includes(titulo) ? titulo : "";
      tit.addEventListener("change", () => {
        const x = estadoNormas(); x.datos.tituloArb[id] = tit.value || "NA";
        // Si con el título nuevo ya no le sirve la norma que tenía, se la quita.
        const d = x.dadas[id]; if (d && ((tit.value === "IA") || (tit.value === "FA" && d.tipo === "af"))) delete x.dadas[id];
        guardarNormas(x); repintarNormas();
      });
      fila.append(tit);
      if (titulo === "IA") {
        const nota = document.createElement("span"); nota.className = "text-xs text-brand-600 dark:text-brand-300"; nota.dataset.sinNorma = "IA";
        nota.textContent = "Ya es Árbitro Internacional: no necesita norma.";
        fila.append(nota); li.append(fila); lista.append(li); return;
      }
      if (suya && suya.torneo !== torneo && (R.TORNEOS[suya.torneo] || suya.torneo === "festival")) {
        sel.disabled = true;
        const nota = document.createElement("span"); nota.className = "text-xs text-brand-600 dark:text-brand-300";
        nota.textContent = "Ya recibe la del " + nombreTorneo(suya.torneo) + ": una sola por árbitro, porque los torneos van en las mismas fechas (2.10).";
        fila.append(sel, nota); li.append(fila); lista.append(li); return;
      }
      sel.value = suya && suya.torneo === torneo && [...sel.options].some((o) => o.value === suya.tipo) ? suya.tipo : "";
      sel.addEventListener("change", () => {
        const x = estadoNormas();
        const otras = Object.keys(x.dadas).filter((k) => k !== id && x.dadas[k].torneo === torneo && arbitrosNormas.some((b) => String(b.id) === k)).length;
        if (sel.value && otras + 1 > n) {
          sel.value = x.dadas[id] && x.dadas[id].torneo === torneo ? x.dadas[id].tipo : "";
          window.Avisos.avisar("Este torneo da hasta " + (n === 1 ? "1 norma" : n + " normas") + " de árbitro, entre AF y AI (B.06.1, 2.7.1): quítale la suya a alguien antes de dársela a otro.");
          return;
        }
        const topeF = enFestival(torneo) && festivalNormas ? festivalNormas.ev.certificados : Infinity;
        if (sel.value && dadasEnFestival(x, id) + 1 > topeF) {
          sel.value = x.dadas[id] && x.dadas[id].torneo === torneo ? x.dadas[id].tipo : "";
          window.Avisos.avisar("El festival (" + FESTIVAL.map((t) => R.TORNEOS[t].corto).join(" + ") + ") da hasta " + topeF + " normas de árbitro en total, una por cada 25 de sus "
            + festivalNormas.ev.cuentas.n + " jugadores (B.06.1, 2.7.1), si FIDE lo toma como un solo evento: quítale la suya a alguien del " + FESTIVAL.map((t) => R.TORNEOS[t].corto).join(" o del ") + " antes de dársela a otro.");
          return;
        }
        if (sel.value) x.dadas[id] = { torneo, tipo: sel.value }; else delete x.dadas[id];
        guardarNormas(x); repintarNormas();
      });
      fila.append(sel);
      if (sel.value) {
        const T = window.NormaArbitroFIDE.TEXTOS[sel.value];
        const b = document.createElement("button"); b.type = "button"; b.dataset.descargarNorma = sel.value;
        b.className = "text-xs underline text-brand-700 dark:text-brand-200";
        b.textContent = "Descargar el " + T.codigo + " lleno";
        b.addEventListener("click", async () => {
          b.disabled = true;
          try {
            const blob = await window.NormaArbitroFIDE.pdf(sel.value, datosFormulario(a, torneo, ev));
            descargar(blob, T.codigo + " - " + (a.nombre + " " + a.apellidos).trim().replace(/\s+/g, "-") +  " - " + nombreTorneo(torneo) + ".pdf");
          } catch (err) {
            window.Avisos.avisar("No se pudo armar el " + T.codigo + ": " + ((err && err.message) || "error desconocido"), { tipo: "error" });
          } finally { b.disabled = false; }
        });
        fila.append(b);
        if (!a.fide_id) { const w = document.createElement("span"); w.className = "text-xs font-semibold " + ESTADO.una.clase; w.textContent = "⚠ Sin ID FIDE: FIDE lo pide en el formulario."; fila.append(w); }
      }
      li.append(fila); lista.append(li);
    });
    sec.append(lista);
    return sec;
  }

  // Vuelve botón una ficha: se alcanza con Tab, se ve el foco y dice que abre una ventana.
  function ficha(el, titulo, lista, det, antes) {
    if (el.tagName === "BUTTON") el.type = "button";
    else { el.setAttribute("role", "button"); el.tabIndex = 0; el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.click(); } }); }
    el.classList.add("text-left", "w-full", "cursor-pointer", "hover:ring-2", "hover:ring-accent-400", "focus:outline-none", "focus-visible:ring-2", "focus-visible:ring-accent-400");
    el.setAttribute("aria-haspopup", "dialog");
    el.dataset.ficha = titulo;
    el.title = "Ver quiénes son";
    el.addEventListener("click", async () => { if (antes) await antes(); ventanaFicha(titulo, lista, det, el); });
  }

  /* La ventana de una ficha: quiénes son, con su código, rol, torneos, pago y
     el dato de la ficha; «Todos los datos» abre lo mismo que la tabla. Todo
     por textContent (nombres y notas los escribe la gente). */
  function ventanaFicha(titulo, lista, det, origen) {
    const vieja = $("ventana-ficha"); if (vieja) vieja.remove();
    const dlg = document.createElement("dialog"); dlg.id = "ventana-ficha";
    dlg.className = "w-[calc(100%-2rem)] max-w-4xl max-h-[85vh] rounded-2xl shadow-2xl p-0 bg-white dark:bg-brand-900 text-brand-800 dark:text-white backdrop:bg-black/50";
    dlg.setAttribute("aria-labelledby", "ventana-ficha-titulo");
    const cab = document.createElement("div"); cab.className = "flex items-start justify-between gap-3 p-4 border-b border-brand-100 dark:border-brand-800 sticky top-0 bg-white dark:bg-brand-900";
    const h = document.createElement("h2"); h.id = "ventana-ficha-titulo"; h.className = "font-serif text-xl font-bold";
    h.textContent = titulo + " · " + (lista.length === 1 ? "1 persona" : lista.length + " personas");
    const cerrar = document.createElement("button"); cerrar.type = "button"; cerrar.textContent = "Cerrar";
    cerrar.className = "shrink-0 border border-brand-300 dark:border-brand-600 font-semibold px-3 py-1 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    cerrar.addEventListener("click", () => dlg.close());
    cab.append(h, cerrar); dlg.append(cab);
    const cuerpo = document.createElement("div"); cuerpo.className = "p-4 overflow-x-auto";
    if (!lista.length) {
      cuerpo.append(texto("Nadie por ahora.", "text-sm text-brand-600 dark:text-brand-300"));
    } else {
      const tabla = document.createElement("table"); tabla.className = "w-full text-sm";
      const th = document.createElement("thead"); const trh = document.createElement("tr"); trh.className = "text-left text-xs text-brand-500 dark:text-brand-300 border-b border-brand-100 dark:border-brand-800";
      ["Código", "Nombre", "Rol y torneos", "Pago"].concat(det ? ["Detalle"] : []).forEach((t) => { const c = document.createElement("th"); c.scope = "col"; c.className = "p-2"; c.textContent = t; trh.append(c); });
      th.append(trh); tabla.append(th);
      const tb = document.createElement("tbody");
      lista.forEach((x) => {
        const tr = document.createElement("tr"); tr.className = "border-b border-brand-100 dark:border-brand-800 align-top";
        const td = (hijos) => { const c = document.createElement("td"); c.className = "p-2"; hijos.forEach((k) => c.append(k)); tr.append(c); };
        td([texto(codigo(x), "font-mono font-semibold")]);
        td([texto(x.nombre + " " + x.apellidos, "font-semibold"), texto(x.delegacion || x.club || "", "text-xs text-brand-500 dark:text-brand-300"), detalles(x)]);
        td([texto(R.rolDe(x.rol, x.sexo) + (x.es_delegado && x.rol !== "delegado" ? " y delegado" : "")), texto(x.torneos.map((t) => (R.TORNEOS[t] || { corto: t }).corto).join(" + "), "text-xs")]);
        const pg = PAGO[x.pago_estado] || { texto: x.pago_estado || "—", clase: "" };
        const et = document.createElement("span"); et.className = "inline-block text-xs font-semibold px-2 py-0.5 rounded-full " + pg.clase; et.textContent = pg.texto;
        td([et]);
        if (det) { const v = det(x); td([v instanceof Node ? v : texto(v || "—", "text-xs")]); }
        tb.append(tr);
      });
      tabla.append(tb); cuerpo.append(tabla);
    }
    dlg.append(cuerpo);
    // Un toque afuera de la ventana (en el fondo oscuro) también la cierra.
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("close", () => { dlg.remove(); if (origen && origen.isConnected) origen.focus(); });
    document.body.append(dlg);
    dlg.showModal();
    cerrar.focus();
  }

  /* La casilla de un torneo: en rojo hasta tener los jugadores que pagan sus
     premios (R.coberturaPremios) y en verde desde ahí, con su barra. El color
     nunca va solo: «Faltan N» o «Premios cubiertos» va escrito. */
  function casillaPremios(titulo, torneo, pagan, todos) {
    const c = R.coberturaPremios(torneo, pagan);
    const d = document.createElement("div");
    d.className = "rounded-xl shadow p-3 border-2 " + (c.cubierto
      ? "bg-green-100 border-green-700 text-green-900 dark:bg-green-900 dark:border-green-400 dark:text-green-100"
      : "bg-red-100 border-red-700 text-red-900 dark:bg-red-900 dark:border-red-400 dark:text-red-100");
    d.dataset.premios = c.cubierto ? "cubiertos" : "faltan";
    d.dataset.torneo = torneo;
    const a = document.createElement("p"); a.className = "text-xs font-semibold"; a.textContent = titulo;
    const b = document.createElement("p"); b.className = "text-xl font-bold"; b.textContent = todos;
    const m = document.createElement("p"); m.className = "text-xs";
    m.textContent = (todos !== pagan ? pagan + " pagan · " : "") + "mínimo " + c.minimo + " para los premios (" + R.dinero(c.premios).replace(".00", "") + ", " + R.colones(Math.round(c.premios * R.TIPO_CAMBIO)) + ")";
    const barra = document.createElement("div"); barra.className = "h-2 rounded-full bg-white/70 dark:bg-black/30 overflow-hidden my-1";
    barra.setAttribute("role", "progressbar"); barra.setAttribute("aria-valuemin", "0"); barra.setAttribute("aria-valuemax", String(c.minimo)); barra.setAttribute("aria-valuenow", String(Math.min(pagan, c.minimo)));
    barra.setAttribute("aria-label", titulo + ": " + pagan + " de " + c.minimo + " jugadores que pagan");
    const lleno = document.createElement("i"); lleno.className = "block h-full " + (c.cubierto ? "bg-green-700 dark:bg-green-300" : "bg-red-700 dark:bg-red-300"); lleno.style.width = c.pct + "%";
    barra.append(lleno);
    const e = document.createElement("p"); e.className = "text-xs font-bold";
    e.textContent = c.cubierto ? "✓ Premios cubiertos" : "Faltan " + c.faltan + (c.faltan === 1 ? " jugador" : " jugadores");
    d.append(a, b, barra, m, e);
    return d;
  }

  function celda(tr, hijos, clase) { const td = document.createElement("td"); td.className = "p-3 align-top " + (clase || ""); hijos.forEach((h) => td.append(h)); tr.append(td); return td; }
  const HABITACION = { organizacion: "con quien asigne la organización", compartida: "con su familia, delegación o acompañantes", doble: "doble", individual: "individual" };
  const acompananteTexto = (a) => [a.nombre, a.parentesco, a.documento, a.nacimiento && "nació el " + a.nacimiento].filter(Boolean).join(", ");
  /* Qué paga, línea por línea (pedido del dueño, 16/12/2026): con lo que quedó
     guardado al inscribirse (las comidas de `menu`, el parqueo, el código, el
     IVA, la licencia y el tipo de cambio de ese día). Los torneos son lo que
     queda: así ya traen el recargo, el −10 % senior o el código que les tocó, y
     las líneas suman justo el total, en dólares y en colones. Las cuentas, las
     de R.precio(). */
  function desglose(x) {
    const red = (n) => Math.round(n * 100) / 100;
    const total = Number(x.monto_usd) || 0, totalCrc = Number(x.monto_crc) || 0;
    if (!total) return [];
    const tc = Number(x.tipo_cambio) || (totalCrc ? totalCrc / total : 0);
    // El porcentaje de cada cosa (descuento_porcentajes, desde el 17/12/2026; antes, el mismo en todo).
    const pcts = x.codigo_descuento ? R.porcentajesCodigo(x.descuento_pct, x.descuento_aplica, x.descuento_porcentajes) : { inscripcion: 0, alimentacion: 0, parqueo: 0 };
    const de = (n, pct) => red(n * pct / 100);
    const lineas = [];
    const comidas = (Array.isArray(x.menu) ? x.menu : []).filter((m) => Number(m.usd) > 0);
    const comidasUsd = red(comidas.reduce((s, m) => s + Number(m.usd), 0));
    const parqueo = red(Number(x.parqueo_usd) || 0);
    const iva = red(Number(x.iva_usd) || 0);
    const licCrc = Number(x.licencia_crc) || 0, licUsd = tc ? red(licCrc / tc) : 0;
    // El código de descuento sobre las comidas y el parqueo; el de la inscripción ya va en los torneos.
    const descOtros = red(de(comidasUsd, pcts.alimentacion) + de(parqueo, pcts.parqueo));
    const torneosUsd = red(total - iva - licUsd - comidasUsd - parqueo + descOtros);
    const nombres = (x.torneos || []).filter((t) => R.TORNEOS[t]).map((t) => R.TORNEOS[t].corto);
    const notas = [];
    if (pcts.inscripcion) notas.push("con el código de −" + pcts.inscripcion + " %");
    if (nombres.length || torneosUsd) lineas.push({ texto: (nombres.length > 1 ? "Torneos " : "Torneo ") + (nombres.join(" + ") || "—") + (notas.length ? " (" + notas.join(", ") + ")" : ""), usd: torneosUsd, resto: true });
    comidas.forEach((m) => lineas.push({ texto: m.comida + (m.dia ? " del " + diaCorto(m.dia) : "") + " (" + m.dias + (Number(m.dias) === 1 ? " día" : " días") + ")", usd: red(Number(m.usd)) }));
    if (parqueo) lineas.push({ texto: "Parqueo" + ((x.parqueo_dias || []).length ? ", " + x.parqueo_dias.length + (x.parqueo_dias.length === 1 ? " día" : " días") : ""), usd: parqueo });
    if (descOtros) lineas.push({ texto: "Código de descuento (" + (pcts.alimentacion && pcts.parqueo && pcts.alimentacion !== pcts.parqueo
      ? R.textoCodigo(0, null, null, { alimentacion: pcts.alimentacion, parqueo: pcts.parqueo }) : "−" + Math.max(pcts.alimentacion, pcts.parqueo) + " %") + ")", usd: -descOtros });
    if (iva) lineas.push({ texto: "IVA 13 % (factura)", usd: iva });
    if (licCrc) lineas.push({ texto: "Licencia FCA de un torneo", usd: licUsd, crc: licCrc });
    // En colones: la licencia exacta, lo demás al tipo de cambio, y el redondeo a los torneos.
    if (totalCrc && tc) {
      lineas.forEach((l) => { if (l.crc === undefined) l.crc = Math.round(l.usd * tc); });
      const resto = totalCrc - lineas.reduce((s, l) => s + l.crc, 0);
      const base = lineas.find((l) => l.resto) || lineas[0];
      if (base) base.crc += resto;
    }
    return lineas;
  }

  // El desglose, plegado bajo el monto: se abre con un clic o con Enter.
  function cajaDesglose(x) {
    const lineas = desglose(x);
    if (lineas.length < 2) return texto("");
    const det = document.createElement("details"); det.className = "text-xs mt-1"; det.dataset.desglose = "";
    const sum = document.createElement("summary"); sum.className = "cursor-pointer underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
    sum.textContent = "Desglose";
    const ul = document.createElement("ul"); ul.className = "mt-1 space-y-0.5";
    lineas.forEach((l) => {
      const li = document.createElement("li"); li.className = "flex justify-between gap-3";
      const a = document.createElement("span"); a.textContent = l.texto;
      const b = document.createElement("span"); b.className = "whitespace-nowrap text-right font-mono";
      b.textContent = R.dinero(l.usd) + (l.crc !== undefined ? " · " + R.colones(l.crc) : "");
      li.append(a, b); ul.append(li);
    });
    const li = document.createElement("li"); li.className = "flex justify-between gap-3 border-t border-brand-200 dark:border-brand-700 pt-0.5 font-semibold";
    const a = document.createElement("span"); a.textContent = "Total";
    const b = document.createElement("span"); b.className = "whitespace-nowrap text-right font-mono";
    b.textContent = R.dinero(Number(x.monto_usd)) + (Number(x.monto_crc) ? " · " + R.colones(Number(x.monto_crc)) : "");
    li.append(a, b); ul.append(li);
    det.append(sum, ul);
    return det;
  }

  function texto(t, clase, datos) { const s = document.createElement("span"); s.className = "block " + (clase || ""); s.textContent = t; Object.assign(s.dataset, datos || {}); return s; }

  // La ficha completa, en secciones (pedido del dueño, 9/12/2026: «me cuesta encontrar la
  // información importante»). Arriba lo que se busca más: cómo contactarlo y su pago; abajo
  // los trámites (permisos, Drive, correos).
  function detalles(x) {
    const d = document.createElement("details"); d.className = "mt-1";
    const s = document.createElement("summary"); s.className = "text-xs underline cursor-pointer"; s.textContent = "Todos los datos"; d.append(s);
    const doc = { cedula: "Cédula", dimex: "DIMEX", pasaporte: "Pasaporte", otro: "Documento" }[x.documento_tipo];
    const titulado = x.rol === "jugador" && R.TITULOS_GRATIS.includes(x.titulo || "");
    const secciones = [
      // Los torneos en que juega, arriba de todo (pedido del dueño, 9/12/2026); se pintan aparte, abajo.
      ["♟️", "Torneos", []],
      // El pago, lo primero (pedido del dueño, 9/12/2026): arriba lleva su estado en grande, el monto y el método.
      ["💳", "Pago", [
        ["Método", x.pago_metodo ? R.METODOS[x.pago_metodo].nombre : ""],
        ["Fecha y hora del depósito", x.pago_fecha ? window.HoraCR.fecha(x.pago_fecha) + (x.pago_hora ? ", " + window.HoraCR.hora(x.pago_fecha + "T" + String(x.pago_hora).slice(0, 5) + ":00-06:00") : "") : ""],
        ["Referencia del pago", [x.pago_referencia, x.pago_fecha].filter(Boolean).join(" · ")],
        ["Código de descuento", x.codigo_descuento && x.codigo_descuento + " (" + R.textoCodigo(x.descuento_pct, x.descuento_aplica, null, x.descuento_porcentajes) + ")"],
        ["Tesorería", x.tesoreria_revisado_en ? "Visto bueno el " + window.HoraCR.fechaHora(x.tesoreria_revisado_en) + (x.tesoreria_nota ? " · " + x.tesoreria_nota : "") : x.tesoreria_nota ? "Sin visto bueno · " + x.tesoreria_nota : ""],
        ["Aceptada", x.aceptada ? "Sí: sale en la lista de jugadores" + (pendientesDe(x).length ? ", con pendiente: " + textoPendientes(x) : "") : ""],
        ["Factura electrónica", x.factura && [x.factura.nombre, x.factura.comercial, (R.FACTURA_TIPOS[x.factura.tipo] || {}).nombre + " " + x.factura.identificacion,
          x.factura.correo, x.factura.correo_copia, x.factura.telefono, x.factura.actividad && "actividad " + x.factura.actividad,
          [x.factura.distrito, x.factura.canton, x.factura.provincia].filter(Boolean).join(", "), x.factura.senas].filter(Boolean).join(" · ")],
        // La exoneración del IVA: revisarla (el documento está en la columna de archivos) antes de verificar el pago.
        ["Exoneración del IVA", x.factura && x.factura.exoneracion && "⚠ Revisar antes de verificar el pago: " + x.factura.exoneracion.porcentaje + " % · documento " + x.factura.exoneracion.numero
          + " · " + x.factura.exoneracion.institucion + " · " + x.factura.exoneracion.ley + " · emitida el " + window.HoraCR.fecha(x.factura.exoneracion.fecha)],
      ]],
      ["📞", "Contacto", [
        ["Teléfono", x.telefono], ["Correo", x.correo],
        ["Responsable", x.responsable && [x.responsable.nombre, x.responsable.parentesco, x.responsable.documento, x.responsable.telefono, x.responsable.correo].filter(Boolean).join(" · ")],
        ["Emergencias", x.emergencia && [x.emergencia.nombre, x.emergencia.parentesco, x.emergencia.telefono].filter(Boolean).join(" · ")],
      ]],
      ["🪪", "Datos personales", [
        [doc, x.documento], ["Nacimiento", x.nacimiento + " (" + R.edad(x.nacimiento, R.INICIO) + " años)"], ["Sexo", x.sexo === "f" ? "Femenino" : "Masculino"],
        ["Nombre en FIDE", x.nombre_fide], ["Club", x.club],
        ["Delegación", x.delegacion && x.delegacion + (x.es_delegado ? " (es el delegado)" : x.agregado_a ? " (agregado después: envío aparte, con su propio pago)" : "")],
        ["Acompaña a", x.visita && x.visita + (x.visita_hospeda ? " (se hospeda en el Estadio)" : "")],
        ["Viene de", x.provincia && [x.canton, x.provincia].filter(Boolean).join(", ")],
        ["Nacionalidad / vive en", x.nacionalidad + " / " + x.pais_residencia],
        ["Condición", x.condicion.join(", ")], ["Accesibilidad", x.accesibilidad],
      ]],
      // Hospedaje, comidas y parqueo, cada uno en su recuadro (pedido del dueño, 9/12/2026):
      // de un vistazo se ve qué ocupa. Siempre salen, aunque sea para decir «No».
      ["🛏️", "Hospedaje", [
        ["Invitado titulado", titulado && !x.hospedaje_version ? "No se hospeda en el Estadio Nacional (se queda en otro lado); la alimentación y el parqueo, sin costo"
          + (x.viaje && x.viaje.llegada ? "; viaja del " + x.viaje.llegada + " al " + x.viaje.salida : "")
          : titulado ? "Hospedaje y alimentación de la organización" + (x.viaje && x.viaje.llegada ? ", del " + x.viaje.llegada + " al " + x.viaje.salida + (x.origen === "fuera" ? " según su vuelo" : " en el Estadio Nacional") : "") : ""],
        ["¿Ocupa hospedaje?", x.hospedaje ? "Sí: del " + x.hospedaje_desde + " al " + x.hospedaje_hasta + ", compartida " + (HABITACION[x.habitacion] || x.habitacion)
          + (x.acepta_compartir ? " (aceptó compartir)" : "") + (x.acompanantes ? ", " + x.acompanantes + " acompañantes" : "") : x.hospedaje_espera ? "En la lista de espera (estaba lleno)" : "No"],
        // Un acompañante por renglón: en una sola tira no se distinguía dónde terminaba uno.
        ["Acompañantes", (x.acompanantes_detalle || []).map(acompananteTexto)],
        ["Menor de edad: se queda con", x.hospedaje_con],
        ["Condiciones del hospedaje", x.acepta_hospedaje ? "Aceptadas (" + (x.hospedaje_version || "") + "): puerta a las 10:30 p.m.; trae su ropa de cama" : (x.hospedaje ? "No las aceptó" : "")],
      ]],
      ["🍽️", "Comidas", [
        // Día por día (comidas_dias); si no hay, del primer al último día, como antes.
        ["¿Ocupa comidas?", x.comidas.length ? "Sí: " + (Array.isArray(x.comidas_dias) && x.comidas_dias.length
          ? [...new Set(x.comidas_dias.map((e) => e.dia))].map((d) => diaCorto(d) + ": " + x.comidas_dias.filter((e) => e.dia === d).map((e) => e.comida).join(", ")).join(" · ")
          : x.comidas.join(", ") + " del " + x.comidas_desde + " al " + x.comidas_hasta)
          : x.alimentacion === "tal_vez" && x.tal_vez ? "Aún no lo sabe (podría: " + x.tal_vez.comidas.join(", ") + " del " + x.tal_vez.desde + " al " + x.tal_vez.hasta + ")" : "No"],
        ["Platos", (Array.isArray(x.menu) ? x.menu : []).map((m) => m.comida + (m.dia ? " del " + diaCorto(m.dia) : "") + ": " + m.nombre + " de " + (m.cocina || "la organización") + ", " + R.dinero(Number(m.precio_usd)) + " × " + m.dias + " días = " + R.ambos(Number(m.usd), Number(m.usd) * R.tipoCambioDe(x)))],
        ["Dieta", x.dieta],
      ]],
      ["🚗", "Parqueo", [
        ["¿Ocupa parqueo?", x.parqueo ? "Sí: " + (x.placa2 ? "Placas " + x.placa + " o " + x.placa2 + " (un espacio)" : "Placa " + x.placa) + " · " + (x.parqueo_dias || []).map(diaCorto).join(", ") + " · " + R.ambos(Number(x.parqueo_usd || 0), R.crcDe(x, "parqueo_usd")) : "No"],
      ]],
      ["✈️", "Viaje", [
        ["Viaje", x.viaje && [x.viaje.llegada && "llega " + x.viaje.llegada, x.viaje.salida && "sale " + x.viaje.salida, R.MEDIOS[x.viaje.medio], x.viaje.vuelo].filter(Boolean).join(" · ")],
      ]],
      ["📋", "Trámites", [
        ["Publicidad", x.acepta_publicidad ? "Autoriza el uso de su nombre y su foto" : "No autoriza el uso de su nombre ni de su foto"],
        ["Seguro y exoneración", x.acepta_seguro ? "Declaró su póliza y eximió a la FCA (texto " + (x.exoneracion_version || "—") + ")" : ""],
        ["Se inscribió", window.HoraCR.fechaHora(x.creado)],
        ["Corrigió su inscripción", x.corregido_en ? window.HoraCR.fechaHora(x.corregido_en) : ""],
        ["En el Drive", x.drive_en ? "Sí, desde " + window.HoraCR.fechaHora(x.drive_en) : x.drive_error ? "Todavía no: " + x.drive_error : "Todavía no (se manda sola)"],
        ["Correo de confirmación", estadoCorreo(x)],
        ["Correo «todo listo»", x.listo_en ? "Enviado el " + window.HoraCR.fechaHora(x.listo_en) : "No se ha mandado"],
        ["Correo del pago", x.pago_aviso_en ? "Enviado el " + window.HoraCR.fechaHora(x.pago_aviso_en) + " (" + (PAGO[x.pago_aviso_estado] || {}).texto + ")" : x.pago_aviso_error ? "No salió: " + x.pago_aviso_error : ""],
        ["Llegó", x.acreditado_en ? window.HoraCR.fechaHora(x.acreditado_en) : ""],
      ]],
    ];
    const SIEMPRE = ["Torneos", "Pago", "Contacto", "Hospedaje", "Comidas", "Parqueo", "Trámites"];
    const cajas = {};
    secciones.forEach(([icono, nombre, datos]) => {
      const llenos = datos.filter(([, v]) => (Array.isArray(v) ? v.length : v));
      if (!llenos.length && !SIEMPRE.includes(nombre)) return;
      const caja = document.createElement("section"); caja.className = "mt-2 rounded-lg border border-brand-200 dark:border-brand-700 p-2";
      const h = document.createElement("h2"); h.className = "text-xs font-bold uppercase tracking-wide mb-1";
      const ic = document.createElement("span"); ic.setAttribute("aria-hidden", "true"); ic.textContent = icono + " ";
      h.append(ic, document.createTextNode(nombre));
      const dl = document.createElement("dl"); dl.className = "text-xs space-y-1";
      llenos.forEach(([k, v]) => {
        const p = document.createElement("div");
        const dt = document.createElement("dt"); dt.className = "font-semibold inline"; dt.textContent = k + (k.endsWith("?") ? " " : ": ");
        p.append(dt);
        if (Array.isArray(v)) {
          // Una lista (acompañantes, platos): cada uno en su renglón, con su viñeta.
          v.forEach((t) => { const dd = document.createElement("dd"); dd.className = "pl-3"; dd.textContent = "• " + t; p.append(dd); });
        } else { const dd = document.createElement("dd"); dd.className = "inline"; dd.textContent = v; p.append(dd); }
        dl.append(p);
      });
      caja.append(h, dl); d.append(caja); cajas[nombre] = caja;
    });
    // Cada torneo en su renglón, en grande: el nombre escrito y una franja de su color (el color nunca va solo).
    const queEs = x.es_delegado ? "Delegado" + (x.rol === "delegado" ? "" : " y " + R.rolDe(x.rol, x.sexo).toLowerCase()) : R.rolDe(x.rol, x.sexo);
    const lt = document.createElement("ul"); lt.className = "space-y-1";
    x.torneos.filter((t) => R.TORNEOS[t]).forEach((t) => {
      const li = document.createElement("li"); li.className = "text-sm font-bold pl-2 border-l-8"; li.style.borderLeftColor = R.TORNEOS[t].color;
      li.dataset.torneo = t; li.textContent = R.TORNEOS[t].nombre;
      const r = document.createElement("span"); r.className = "font-normal text-xs"; r.textContent = " · " + R.TORNEOS[t].ritmo; li.append(r);
      lt.append(li);
    });
    if (!lt.children.length) lt.append(texto("No juega ningún torneo", "text-sm font-bold"));
    cajas.Torneos.querySelector("dl").before(texto(queEs, "text-xs mb-1"), lt);
    // El estado del pago en grande, con su color y escrito (el color nunca va solo), y cuánto es.
    const est = PAGO[x.pago_estado] || PAGO.por_revisar;
    const cab = document.createElement("div"); cab.className = "flex flex-wrap items-center gap-2 mb-2";
    cab.append(texto(est.texto, "inline-block rounded px-2 py-1 text-sm font-bold " + est.clase, { pagoEstado: x.pago_estado }));
    const monto = Number(x.monto_usd)
      ? (Number(x.monto_crc) ? R.colones(Number(x.monto_crc)) + " (" + R.dinero(Number(x.monto_usd)) + ")" : R.dinero(Number(x.monto_usd)))
        + (Number(x.iva_usd) ? " · incluye IVA " + R.ambos(Number(x.iva_usd), R.crcDe(x, "iva_usd")) : "")
      : "Sin costo";
    cab.append(texto(monto, "inline text-sm font-bold"));
    cajas.Pago.querySelector("h2").after(cab);
    // WhatsApp con un toque (pedido del dueño, 28/11/2026), dentro de Contacto. Un número de Costa Rica sin código lleva el +506.
    const wa = [["a la persona", x.telefono], ["a su responsable", x.responsable && x.responsable.telefono], ["a su contacto de emergencia", x.emergencia && x.emergencia.telefono]]
      .map(([quien, tel]) => [quien, tel, numeroWhatsApp(tel)]).filter(([, , n]) => n);
    if (wa.length) {
      const pw = document.createElement("p"); pw.className = "flex flex-wrap gap-x-4 gap-y-1 text-xs mt-2";
      wa.forEach(([quien, tel, n]) => {
        const a = document.createElement("a"); a.href = "https://wa.me/" + n; a.target = "_blank"; a.rel = "noopener";
        a.className = "underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
        const ic = document.createElement("span"); ic.setAttribute("aria-hidden", "true"); ic.textContent = "💬 ";
        a.setAttribute("aria-label", "WhatsApp " + quien + ", " + tel + " (se abre en otra pestaña)");
        a.append(ic, document.createTextNode("WhatsApp " + quien + " (" + tel + ")")); pw.append(a);
      });
      cajas.Contacto.append(pw);
    }
    // Desde el 10/12/2026 no sale ningún correo solo: quien administra elige cuál, cuándo y a quién.
    const re = document.createElement("button"); re.type = "button";
    re.className = "metro-boton mt-2 block";
    re.textContent = "✉️ Enviar correo" + (x.grupo ? " (a la delegación)" : "");
    re.addEventListener("click", () => enviarCorreo(x, re));
    cajas["Trámites"].append(re);
    return d;
  }

  // El correo de confirmación: sale solo al inscribirse (desde el 12/12/2026); si no salió, «✉️ Enviar correo».
  function estadoCorreo(x) {
    if (x.confirmacion_en) return "Enviado el " + window.HoraCR.fechaHora(x.confirmacion_en) + (x.confirmacion_error ? " · " + x.confirmacion_error : "");
    if (x.confirmacion_error) return "Sin mandar · " + x.confirmacion_error;
    return "Sin mandar (si no salió solo, «✉️ Enviar correo»)";
  }
  // «✉️ Enviar correo» (pedido del dueño, 10/12/2026): la base ya no manda nada sola.
  // Se elige qué correo y a quién; «Una vista previa» lo manda a otra dirección
  // (la propia) sin anotar nada, para leerlo antes de mandarlo de verdad.
  const TIPOS_CORREO = [
    ["confirmacion", "Confirmación de la inscripción (el resumen)"],
    ["pago", "El pago: verificado o rechazado"],
    ["pendientes", "Lo que le falta (aceptada con pendientes)"],
    ["licencia", "La licencia de la FCA que falta pagar"],
    ["enlace", "El enlace para corregir la inscripción"],
    ["listo", "Todo listo: ya no falta nada, con el gafete digital adjunto (solo si toda la inscripción está aceptada y completa)"],
  ];
  async function enviarCorreo(x, boton) {
    const delEnvio = x.grupo ? filas.filter((y) => y.grupo === x.grupo && y.estado === "activa") : [x];
    const principal = delEnvio.find((y) => y.es_delegado) || delEnvio.slice().sort((a, b) => a.numero - b.numero)[0] || x;
    const propios = delEnvio.filter((y) => y !== principal && y.correo && String(y.correo).toLowerCase() !== String(principal.correo || "").toLowerCase()).length;
    const opcionesA = [["envio", "Solo a " + (principal.correo || "quien mandó la inscripción") + (x.grupo ? " (" + (principal.es_delegado ? "delegado" : "quien la mandó") + ")" : "")]];
    if (propios) opcionesA.push(["todos", "Además a " + (propios === 1 ? "1 integrante" : propios + " integrantes") + " con correo propio (solo en la confirmación)"]);
    opcionesA.push(["otro", "Una vista previa a otro correo (no le llega a nadie más)"]);
    const r = await window.Avisos.formulario({
      titulo: "Enviar correo · " + (x.grupo && x.delegacion ? "delegación " + x.delegacion : codigo(x)),
      texto: "Solo la confirmación sale sola al inscribirse. Los demás los mandas tú, una vez, a quien elijas.",
      campos: [
        { nombre: "tipo", etiqueta: "Qué correo", tipo: "select", opciones: TIPOS_CORREO, valor: x.confirmacion_en ? "pago" : "confirmacion" },
        { nombre: "a", etiqueta: "A quién", tipo: "select", opciones: opcionesA, valor: "envio" },
        { nombre: "otro", etiqueta: "Correo de la vista previa (solo con «Una vista previa»)", tipo: "text", inputmode: "email", max: 120 },
      ],
      aceptar: "Enviar el correo",
    });
    if (!r) return;
    boton.disabled = true;
    try {
      // «Todo listo» lleva adjunto el gafete digital de cada persona del envío (pedido del dueño,
      // 16/12/2026): se arma acá, igual que «🪪 Gafete», y la función lo adjunta. Quien compra
      // solo el parqueo no lleva; a quien solo juega el Blitz también le llega, de recuerdo.
      const gafetes = r.tipo === "listo" ? await gafetesDe(delEnvio, (t) => { $("estado").textContent = t; }) : [];
      $("estado").textContent = "";
      const { data, motivo } = await pedirCorreo({ accion: "mandar", id: x.id, tipo: r.tipo, a: r.a, otro: r.otro || "", gafetes });
      if (motivo) { window.Avisos.avisar("No se mandó: " + motivo, { tipo: "error" }); return; }
      window.Avisos.avisar((data.prueba ? "Vista previa enviada a " : "Listo: le llegó a ") + data.para.join(", ") + ".");
      if (!data.prueba) await cargar();
    } finally { boton.disabled = false; }
  }

  // Los gafetes digitales de un envío, para «Todo listo»: el PDF para guardarlo y la imagen
  // para verlo dentro del correo, sin descargar nada (20/12/2026). Sin gafete: quien compra
  // solo el parqueo (R.llevaGafete).
  async function gafetesDe(delEnvio, avance) {
    const gafetes = [];
    const conGafete = delEnvio.filter(R.llevaGafete);
    if (conGafete.length) await leerHabitaciones();
    for (const [i, y] of conGafete.entries()) {
      avance("Armando los gafetes del correo: " + (i + 1) + " de " + conGafete.length + "…");
      let foto = null;
      if (y.foto) try { const blob = await bajar(y.foto); const img = new Image(); img.src = URL.createObjectURL(blob); await img.decode(); foto = img; } catch (e) { /* sin foto */ }
      gafetes.push({ id: y.id, pdf: aBase64(await window.MetropolitanoGafete.pdf(paraGafete(y), foto)), img: await window.MetropolitanoGafete.imagen(paraGafete(y), foto) });
    }
    return gafetes;
  }
  // Le pide un correo a la función; { data } si salió, { motivo } si no.
  async function pedirCorreo(body) {
    const { data, error } = await window.sb.functions.invoke("metropolitano-correo", { body });
    if (!error && data && data.ok) return { data };
    let motivo = data && data.error;
    try { if (!motivo && error && error.context) motivo = (await error.context.json()).error; } catch (e) { /* sin detalle */ }
    return { motivo: motivo || (error && error.message) || "error desconocido" };
  }

  /* «Todo listo» a todos los completos, de una vez (pedido del dueño, 20/12/2026:
     «que sean 80 por día»). Cada envío (la delegación o la inscripción suelta) en que
     todas las personas están aceptadas y sin nada pendiente, y que todavía no lo
     recibió. Como mucho LISTO_POR_DIA al día en hora de Costa Rica, contando también los
     que se mandaron uno por uno: el plan de Resend da 100 diarios y quedan libres para
     las confirmaciones y los avisos de pago. Va de uno en uno; al volver a tocarlo (o al
     otro día) sigue con los que faltan, porque listo_en dice cuáles ya salieron.
     Respeta los filtros de la lista (pedido del dueño, 21/12/2026: «empecemos con los
     del B»): entra el envío que tiene al menos una persona a la vista; el correo va
     igual con todas sus personas. El tope del día cuenta todos, con filtro o sin él. */
  const LISTO_POR_DIA = 80;
  let loteListo = null; // { parar: bool } mientras corre
  const BOTONES_LISTO = ["listo-lote", "listo-codigos"];
  const pl = (k) => (k === 1 ? "1 envío" : k + " envíos");
  const recibioListo = (e) => e.some((y) => y.listo_en);
  const envioCompleto = (e) => e.every((y) => y.aceptada && !pendientesDe(y).length);
  function enviosDe(lista) {
    const envios = new Map();
    lista.filter((y) => y.estado === "activa").forEach((y) => { const k = y.grupo || y.id; if (!envios.has(k)) envios.set(k, []); envios.get(k).push(y); });
    return [...envios.values()];
  }
  function listosHoy(envios) {
    const hoy = window.HoraCR.hoy();
    return envios.filter((e) => e.some((y) => y.listo_en && window.HoraCR.dia(y.listo_en) === hoy)).length;
  }
  function estadoLoteListo() {
    const envios = enviosDe(filas);
    const hoyYa = listosHoy(envios);
    const vistas = new Set(visibles().map((y) => y.id));
    const filtrado = vistas.size < filas.filter((y) => y.estado === "activa").length;
    const faltan = envios.filter((e) => e.some((y) => vistas.has(y.id)) && !recibioListo(e) && envioCompleto(e))
      .sort((a, b) => Math.min(...a.map((y) => y.numero)) - Math.min(...b.map((y) => y.numero)));
    return { hoyYa, faltan, filtrado, cupo: Math.max(0, LISTO_POR_DIA - hoyYa) };
  }
  function pararLote(boton) { loteListo.parar = true; boton.disabled = true; boton.textContent = "Deteniendo…"; }
  // Manda los envíos de `van` de uno en uno. El botón que lo pidió pasa a detenerlo.
  async function mandarLote(van, boton) {
    loteListo = { parar: false };
    BOTONES_LISTO.forEach((id) => { if ($(id) !== boton) $(id).disabled = true; });
    const antes = [...boton.childNodes];
    boton.textContent = "⏹ Detener el envío"; boton.setAttribute("aria-pressed", "true");
    const fallos = [];
    let salieron = 0, seguidos = 0, corte = "";
    try {
      for (const [i, envio] of van.entries()) {
        if (loteListo.parar) { corte = "Lo detuviste."; break; }
        const quien = envio.find((y) => y.grupo && y.delegacion) ? "delegación " + envio.find((y) => y.delegacion).delegacion : codigo(envio[0]);
        const avance = (t) => { $("estado").textContent = "«Todo listo» " + (i + 1) + " de " + van.length + " (" + quien + ")" + (t ? ": " + t : "…"); };
        avance("");
        let r;
        try { r = await pedirCorreo({ accion: "mandar", id: envio[0].id, tipo: "listo", a: "envio", otro: "", gafetes: await gafetesDe(envio, avance) }); }
        catch (e) { r = { motivo: e.message || String(e) }; }
        if (!r.motivo) { salieron++; seguidos = 0; const ahora = new Date().toISOString(); envio.forEach((y) => { y.listo_en = ahora; }); continue; }
        fallos.push(quien + ": " + r.motivo);
        // El cupo de Resend o una caída: no tiene sentido seguir quemando intentos.
        if (/limit|quota|cuota|429|too many/i.test(r.motivo)) { corte = "Resend no deja mandar más por hoy."; break; }
        if (++seguidos >= 3) { corte = "Fallaron 3 seguidos."; break; }
      }
    } finally {
      loteListo = null;
      BOTONES_LISTO.forEach((id) => { $(id).disabled = false; });
      boton.replaceChildren(...antes); boton.removeAttribute("aria-pressed");
      $("estado").textContent = "";
    }
    return { salieron, fallos, corte };
  }
  async function mandarListoATodos() {
    const boton = $("listo-lote");
    if (loteListo) { pararLote(boton); return; }
    const { hoyYa, faltan, cupo, filtrado } = estadoLoteListo();
    const conFiltros = filtrado ? " con los filtros de la lista" : "";
    if (!faltan.length) { window.Avisos.avisar("No hay ningún envío completo esperando «Todo listo»" + conFiltros + ": todos los que ya no deben nada lo recibieron."); return; }
    if (!cupo) { window.Avisos.avisar("Hoy ya salieron " + hoyYa + " correos «Todo listo», el tope de " + LISTO_POR_DIA + " por día. Quedan " + faltan.length + ": mañana sigue con ellos.", { tipo: "error" }); return; }
    const van = faltan.slice(0, cupo);
    if (!(await window.Avisos.confirmar(pl(faltan.length) + (faltan.length === 1 ? " completo" : " completos") + conFiltros + " (todas sus personas aceptadas y sin nada pendiente) no han recibido «Todo listo». "
      + "Hoy " + (hoyYa ? "ya salieron " + hoyYa + " y " : "") + "salen " + pl(van.length) + (faltan.length > van.length ? "; los otros " + (faltan.length - van.length) + ", mañana o cuando lo vuelvas a tocar" : "") + " (tope de " + LISTO_POR_DIA + " por día). "
      + "Cada uno lleva el gafete digital de sus personas y va a quien mandó la inscripción o al delegado"
      + (filtrado ? "; una delegación va completa, también con quienes no se ven con el filtro." : "."),
      { titulo: "¿Mandar «Todo listo» a los completos?", aceptar: "Mandar " + pl(van.length) }))) return;
    const { salieron, fallos, corte } = await mandarLote(van, boton);
    const { faltan: quedanLista, filtrado: aunFiltrado } = estadoLoteListo();
    const quedan = quedanLista.length;
    window.Avisos.avisar((salieron === 1 ? "Salió 1 correo «Todo listo»." : "Salieron " + salieron + " correos «Todo listo».")
      + (corte ? " " + corte : "") + (fallos.length ? " No salieron: " + fallos.join(" · ") + "." : "")
      + (quedan ? " Quedan " + pl(quedan) + (quedan === 1 ? " completo" : " completos") + " por mandar" + (aunFiltrado ? " con estos filtros." : ".") : " Ya no queda ninguno" + (aunFiltrado ? " con estos filtros." : ".")), { tipo: fallos.length || corte ? "error" : "ok" });
    await cargar();
  }
  $("listo-lote").addEventListener("click", mandarListoATodos);

  /* «Todo listo» solo a una lista de códigos pegada (pedido del dueño, 22/12/2026: había que
     mandar 31 envíos y dejar afuera otros que también estaban completos, y de a uno no
     salían). No mira los filtros. Lo que no se entiende detiene todo: si se pega una frase
     como «no envíes 0284», ese número no puede terminar en la lista. */
  function leerCodigos(pegado) {
    const numeros = [], raros = [];
    // «MET-0125», «MET 0125», «0125» y «125», separados por comas, espacios o renglones.
    pegado.replace(/\bMET[\s\-\u2010-\u2015]*(?=\d)/gi, "").split(/[\s,;]+/).map((t) => t.replace(/\.$/, "")).filter(Boolean).forEach((t) => {
      if (/^y$/i.test(t)) return;
      if (!/^\d{1,5}$/.test(t)) { raros.push(t); return; }
      if (!numeros.includes(Number(t))) numeros.push(Number(t));
    });
    return { numeros, raros };
  }
  function clasificarCodigos(numeros) {
    const envios = enviosDe(filas);
    const van = [], no = [];
    numeros.forEach((n) => {
      const cod = codigo({ numero: n });
      const envio = envios.find((e) => e.some((y) => y.numero === n));
      if (!envio) no.push(cod + (filas.some((y) => y.numero === n) ? ": está anulado" : ": no existe"));
      else if (recibioListo(envio)) no.push(cod + ": ya lo recibió");
      else if (!envioCompleto(envio)) no.push(cod + ": le falta algo");
      else if (!van.includes(envio)) van.push(envio);
    });
    return { van, no, hoyYa: listosHoy(envios) };
  }
  // «MET-0091 (delegación Club Uno, 24 personas)»; una suelta, con su nombre.
  function nombreEnvio(envio) {
    const deleg = envio.find((y) => y.grupo && y.delegacion);
    return codigo(envio[0]) + " (" + (deleg ? "delegación " + deleg.delegacion : envio[0].nombre + " " + envio[0].apellidos) + (envio.length > 1 ? ", " + envio.length + " personas" : "") + ")";
  }
  async function mandarListoACodigos() {
    const boton = $("listo-codigos");
    if (loteListo) { pararLote(boton); return; }
    const r = await window.Avisos.formulario({
      titulo: "«Todo listo» a una lista de códigos",
      texto: "Pega solo los códigos a los que se les manda. Antes de mandar, se muestra a quiénes les llega.",
      campos: [{ nombre: "codigos", etiqueta: "Códigos", tipo: "textarea", max: 5000, ayuda: "Por ejemplo: MET-0054, 0065, 0078. Con el código de una persona de una delegación, va la delegación completa." }],
      aceptar: "Revisar la lista",
    });
    if (!r) return;
    const { numeros, raros } = leerCodigos(r.codigos);
    if (raros.length) { window.Avisos.avisar("No se mandó nada. En la lista hay algo que no es un código: " + raros.slice(0, 8).join(", ") + (raros.length > 8 ? "…" : "") + ". Pega solo los códigos a los que se les manda.", { tipo: "error" }); return; }
    if (!numeros.length) { window.Avisos.avisar("No se mandó nada: la lista está vacía.", { tipo: "error" }); return; }
    // Se vuelve a leer: otra pestaña pudo mandar alguno, y nadie lo recibe dos veces.
    boton.disabled = true;
    let leido = false;
    try { leido = await cargar(); } finally { boton.disabled = false; }
    if (!leido) { window.Avisos.avisar("No se mandó nada: no se pudieron leer las inscripciones. Inténtalo otra vez.", { tipo: "error" }); return; }
    const { van: todos, no, hoyYa } = clasificarCodigos(numeros);
    const van = todos.slice(0, Math.max(0, LISTO_POR_DIA - hoyYa)), despues = todos.slice(van.length);
    const noVan = (no.length ? "No se les manda: " + no.join("; ") + "." : "")
      + (despues.length ? (no.length ? "\n\n" : "") + "Pasan del tope de " + LISTO_POR_DIA + " por día (hoy ya salieron " + hoyYa + "); quedan para mañana: " + despues.map((e) => codigo(e[0])).join(", ") + "." : "");
    if (!van.length) { window.Avisos.avisar("No se mandó nada. " + noVan, { tipo: "error" }); return; }
    if (!(await window.Avisos.confirmar((noVan ? noVan + "\n\n" : "") + "Se les manda, con el gafete digital de sus personas: " + van.map(nombreEnvio).join("; ") + ".",
      { titulo: "¿Mandar «Todo listo» a " + pl(van.length) + "?", aceptar: "Mandar " + pl(van.length) }))) return;
    const { salieron, fallos, corte } = await mandarLote(van, boton);
    const faltaron = van.filter((e) => !recibioListo(e)).map((e) => codigo(e[0]));
    window.Avisos.avisar((salieron === 1 ? "Salió 1 correo «Todo listo»" : "Salieron " + salieron + " correos «Todo listo»") + " de " + van.length + "."
      + (corte ? " " + corte : "") + (fallos.length ? " No salieron: " + fallos.join(" · ") + "." : "")
      + (faltaron.length ? " Quedan sin mandar: " + faltaron.join(", ") + "." : ""), { tipo: faltaron.length ? "error" : "ok", duracion: 0 });
    await cargar();
  }
  $("listo-codigos").addEventListener("click", mandarListoACodigos);

  function pintar() {
    cifras();
    window.MetropolitanoDelegaciones.pintar($("delegaciones"), filas, { csv, verEnLista: verDelegacionEnLista });
    const lista = visibles();
    const n = (k) => (k === 1 ? "1 inscripción" : k + " inscripciones");
    $("estado").textContent = lista.length === filas.length ? n(lista.length) + "." : lista.length + " de " + n(filas.length) + ".";
    const tb = $("filas"); tb.textContent = "";
    // Con «Agrupar la lista: Por delegación», cada delegación junta bajo su título.
    if ($("f-vista").value === "delegacion") { pintarPorDelegacion(lista, tb); return; }
    // Separadas en grupos, cada uno con su título (pedido del dueño, 5/12/2026):
    // los jugadores listos, los que tienen algo pendiente y los que no juegan.
    SECCIONES.forEach((sec) => {
      const suyas = lista.filter((x) => seccionDe(x) === sec.k);
      if (!suyas.length) return;
      const cab = document.createElement("tr"); cab.dataset.seccion = sec.k;
      const th = document.createElement("th"); th.colSpan = 6; th.scope = "colgroup";
      th.className = "px-3 py-2 text-left text-sm font-bold bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100";
      th.textContent = sec.titulo + " (" + suyas.length + ")";
      cab.append(th); tb.append(cab);
      // Los grupos escondidos (pedido del dueño, 12/12/2026) se muestran solo si se piden.
      if (sec.oculta) {
        const abierta = abiertas.has(sec.k);
        const b = document.createElement("button"); b.type = "button";
        b.className = "ml-3 text-xs font-semibold underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
        b.setAttribute("aria-expanded", abierta ? "true" : "false");
        b.setAttribute("aria-label", (abierta ? "Ocultar " : "Mostrar ") + sec.titulo.toLowerCase());
        b.textContent = abierta ? "Ocultar" : "Mostrar";
        b.addEventListener("click", () => { if (abiertas.has(sec.k)) abiertas.delete(sec.k); else abiertas.add(sec.k); pintar(); });
        th.append(b);
        if (!abierta) return;
      }
      suyas.forEach((x) => filaDe(x, tb));
    });
  }

  /* La lista por delegación (pedido del dueño, 16/12/2026: «hacerlos en grupos
     para poder identificarlos más fácil»). Cada delegación lleva un título con
     sus personas, su delegado, su total y cómo va su pago (de la delegación
     entera, aunque un filtro esconda a alguien); adentro, el delegado primero y
     después por rol y apellidos. Las inscripciones sueltas van al final,
     plegadas. La cuenta es la de js/metropolitano-delegaciones.js. */
  const ORDEN_ROL = ["jugador", "entrenador", "delegado", "arbitro", "acompanante"];
  function pintarPorDelegacion(lista, tb) {
    const D = window.MetropolitanoDelegaciones;
    const resumen = new Map(D.resumir(filas).map((r) => [r.clave, r]));
    const grupos = new Map();
    lista.forEach((x) => { const k = D.clave(x) || ""; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(x); });
    const nombre = (k) => (resumen.get(k) || {}).nombre || (grupos.get(k).find((x) => x.delegacion) || {}).delegacion || "Sin nombre";
    const claves = [...grupos.keys()].filter(Boolean).sort((a, b) => nombre(a).localeCompare(nombre(b), "es", { sensitivity: "base" }));
    const orden = (x) => (x.es_delegado ? "0" : "1") + String(ORDEN_ROL.indexOf(x.rol) + 1) + (x.apellidos || "") + " " + (x.nombre || "");
    const titulo = (texto, datos, clase) => {
      const cab = document.createElement("tr"); Object.assign(cab.dataset, datos);
      const th = document.createElement("th"); th.colSpan = 6; th.scope = "colgroup"; th.tabIndex = -1;
      th.className = "px-3 py-2 text-left text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 " + clase;
      th.textContent = texto; cab.append(th); tb.append(cab); return th;
    };
    claves.forEach((k) => {
      const r = resumen.get(k), suyas = grupos.get(k).slice().sort((a, b) => orden(a).localeCompare(orden(b), "es"));
      const th = titulo(r ? D.tituloLista(r) : nombre(k) + " (" + suyas.length + ")", { delegacion: k },
        "bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100 border-t-4 border-brand-300 dark:border-brand-600");
      th.id = "delegacion-" + k;
      if (r && suyas.length < r.personas) {
        const s = document.createElement("span"); s.className = "block text-xs font-normal";
        s.textContent = "Se ven " + suyas.length + " de " + r.personas + " por los filtros."; th.append(s);
      }
      suyas.forEach((x) => filaDe(x, tb));
    });
    const sueltas = grupos.get("") || [];
    if (sueltas.length) {
      const abierta = abiertas.has("sueltas");
      const th = titulo("Inscripciones sueltas, sin delegación (" + sueltas.length + ")", { seccion: "sueltas" }, "bg-brand-50 text-brand-800 dark:bg-brand-950 dark:text-brand-100");
      const b = document.createElement("button"); b.type = "button";
      b.className = "ml-3 text-xs font-semibold underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
      b.setAttribute("aria-expanded", abierta ? "true" : "false");
      b.setAttribute("aria-label", (abierta ? "Ocultar" : "Mostrar") + " las inscripciones sueltas");
      b.textContent = abierta ? "Ocultar" : "Mostrar";
      b.addEventListener("click", () => { if (abiertas.has("sueltas")) abiertas.delete("sueltas"); else abiertas.add("sueltas"); pintar(); });
      th.append(b);
      if (abierta) sueltas.slice().sort((a, b) => a.numero - b.numero).forEach((x) => filaDe(x, tb));
    }
  }
  // «Ver en la lista», desde el resumen: agrupa por delegación y lleva a su título.
  function verDelegacionEnLista(r) {
    // Primero se cierra la ventana del resumen: al cerrarse devuelve el foco a su ficha.
    const v = $("delegaciones-ventana"); if (v && v.open) v.close();
    $("f-vista").value = "delegacion";
    pintar();
    const th = document.getElementById("delegacion-" + r.clave);
    if (!th) { window.Avisos.avisar("Los filtros de la lista esconden a toda la delegación " + r.nombre + "."); return; }
    th.scrollIntoView({ block: "center" }); th.focus({ preventScroll: true });
  }

  const abiertas = new Set();
  const SECCIONES = [
    { k: "listos", titulo: "Jugadores verificados y aceptados", oculta: true },
    { k: "pendientes", titulo: "Jugadores con algo pendiente" },
    { k: "arbitro", titulo: "Árbitros", oculta: true },
    { k: "entrenador", titulo: "Entrenadores", oculta: true },
    { k: "delegado", titulo: "Delegados", oculta: true },
    { k: "acompanante", titulo: "Acompañantes", oculta: true },
    { k: "parqueo", titulo: "Solo parqueo", oculta: true },
    { k: "anuladas", titulo: "Anuladas" },
  ];
  // Juega quien se inscribió como jugador (también el delegado que juega).
  // Listo es el aceptado sin nada pendiente (ni el pago).
  function seccionDe(x) {
    if (x.estado === "anulada") return "anuladas";
    if (x.rol !== "jugador") return x.rol;
    return x.aceptada && !pendientesDe(x).length ? "listos" : "pendientes";
  }

  function filaDe(x, tb) {
      const tr = document.createElement("tr");
      tr.className = "border-b border-brand-100 dark:border-brand-800" + (x.estado === "anulada" ? " opacity-60" : "");
      celda(tr, [texto(codigo(x), "font-mono font-semibold"), texto(x.estado === "anulada" ? "Anulada" : "", "text-xs text-red-700 dark:text-red-400")]);
      const fide = document.createElement("a");
      if (x.fide_id) { fide.href = "https://ratings.fide.com/profile/" + encodeURIComponent(x.fide_id); fide.target = "_blank"; fide.rel = "noopener"; fide.className = "text-xs underline"; fide.textContent = "FIDE " + x.fide_id + (x.federacion ? " · " + x.federacion : "") + " · Std " + (x.elo_estandar || "—"); }
      // El nombre que trajo FIDE: si no es el inscrito, se avisa (el perfil, en el enlace, dice el real).
      const sinTildes = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]+/gi, " ").trim().toLowerCase();
      const distinto = x.fide_id && x.nombre_fide && sinTildes(x.nombre_fide.replace(",", " ")).split(" ").sort().join(" ") !== sinTildes(x.apellidos + " " + x.nombre).split(" ").sort().join(" ");
      celda(tr, [texto((x.titulo ? x.titulo + " " : "") + x.apellidos + ", " + x.nombre, "font-semibold"), x.fide_id ? fide : texto("Sin ID FIDE: tramitarlo", "text-xs text-amber-800 dark:text-amber-300"),
        distinto ? texto("⚠ En FIDE se llama «" + x.nombre_fide + "»: revisa el perfil.", "text-xs font-semibold text-amber-800 dark:text-amber-300") : texto(""),
        etiquetaLicencia(licenciaDe(x)), detalles(x)], "min-w-[14rem]");
      // El borde de la licencia, a lo alto de la fila (en su primera celda).
      if (BORDE_LICENCIA[licenciaDe(x)]) { tr.firstChild.classList.add(...BORDE_LICENCIA[licenciaDe(x)]); tr.dataset.licencia = licenciaDe(x); }
      const queEs = x.es_delegado ? "Delegado" + (x.rol === "delegado" ? "" : " y " + R.rolDe(x.rol, x.sexo).toLowerCase()) : R.rolDe(x.rol, x.sexo);
      celda(tr, [texto(queEs, "font-semibold"), texto(x.torneos.map((t) => R.TORNEOS[t].corto).join(" + "), "text-xs"),
        texto(x.delegacion || "", "text-xs text-brand-500 dark:text-brand-300"), texto(x.acepta_publicidad ? "📣 Autoriza publicidad" : "", "text-xs"),
        ...(x.rol === "jugador" && x.estado === "activa" ? [cambiarTorneos(x)] : [])]);
      // También en colones (pedido del dueño, 5/12/2026): el monto_crc que quedó al inscribirse.
      celda(tr, [texto(Number(x.monto_usd) ? R.dinero(Number(x.monto_usd)) : "Sin costo", "font-semibold"),
        texto(Number(x.monto_usd) && Number(x.monto_crc) ? R.colones(Number(x.monto_crc)) : "", "font-semibold", { colones: "" }),
        texto(Number(x.iva_usd) ? "incluye IVA " + R.ambos(Number(x.iva_usd), R.crcDe(x, "iva_usd")) + " · factura" : "", "text-xs"),
        texto(Number(x.licencia_crc) ? "incluye la licencia FCA de un torneo (" + R.colones(Number(x.licencia_crc)) + ")" : "", "text-xs font-semibold", { licenciaCobro: String(x.licencia_crc || 0) }),
        texto(x.pago_metodo ? R.METODOS[x.pago_metodo].nombre : "", "text-xs"), cajaDesglose(x)]);
      const archivos = document.createElement("div"); archivos.className = "flex gap-2";
      archivos.append(window.Adjuntos.celda([x.foto], bajar, x.nombre + " " + x.apellidos, "foto"));
      // Todos los comprobantes (si pagaron por separado, son varios) y el botón para agregar otro.
      const comp = window.MetropolitanoComprobante, rutasComp = comp.rutas(x);
      if (rutasComp.length) archivos.append(window.Adjuntos.celda(rutasComp, bajar, x.nombre + " " + x.apellidos, "comprobante"));
      // Los titulados de afuera: la foto del tiquete aéreo y la del pasaporte.
      if (x.tiquete) archivos.append(window.Adjuntos.celda([x.tiquete], bajar, x.nombre + " " + x.apellidos, "tiquete"));
      if (x.pasaporte) archivos.append(window.Adjuntos.celda([x.pasaporte], bajar, x.nombre + " " + x.apellidos, "pasaporte"));
      // El documento de la exoneración del IVA (va con la factura, en quien mandó la inscripción).
      if (x.factura && x.factura.exoneracion && x.factura.exoneracion.documento) archivos.append(window.Adjuntos.celda([x.factura.exoneracion.documento], bajar, x.nombre + " " + x.apellidos, "exoneración"));
      const gaf = document.createElement("button"); gaf.type = "button"; gaf.className = "text-xs underline mt-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
      gaf.textContent = "⬇ Gafete (PDF)"; gaf.addEventListener("click", () => gafete(x, gaf));
      const masComp = [];
      if (x.estado !== "anulada") {
        const o = { id: x.id, clave: x.id, etiqueta: codigo(x), yo, admin: true, hayOtro: !!rutasComp.length,
          listo: (data) => { data.forEach((d) => { const y = filas.find((z) => z.id === d.id); if (y) Object.assign(y, d); }); pintar(); } };
        if (comp.extras(x).length || x.comprobante_a_mano_en) masComp.push(comp.detalle(x, o));
        masComp.push(comp.boton(Object.assign({ texto: rutasComp.length ? "+ Otro comprobante" : "+ Comprobante" }, o)));
      }
      celda(tr, [archivos, ...masComp, ...(R.llevaGafete(x) ? [gaf] : [])]);
      celda(tr, [revision(x)], "min-w-[13rem]");
      tb.append(tr);
  }

  /* Cambiar los torneos de un jugador (pedido del dueño, 6/12/2026: un jugador
     inscrito solo en el blitz que también quiere el clásico). La base valida y
     recalcula el monto (metropolitano_cambiar_torneos); si sube, el pago vuelve a
     «Por revisar». Ver «Cambiar los torneos de un inscrito». */
  function cambiarTorneos(x) {
    return window.MetropolitanoTorneosCambio.armar({
      persona: x, soloAgregar: false, conMotivo: true, hoy: window.HoraCR.hoy(),
      guardar: async (torneos, motivo) => {
        const antes = Number(x.monto_usd) || 0, antesCrc = Number(x.monto_crc) || 0;
        const { data, error } = await window.sb.rpc("metropolitano_cambiar_torneos", { p_id: x.id, p_torneos: torneos, p_motivo: motivo });
        if (error) throw new Error("No se pudo cambiar: " + error.message);
        Object.assign(x, data);
        const aviso = codigo(x) + ": ahora juega " + x.torneos.map((t) => R.TORNEOS[t].nombre).join(" + ") + ". "
          + window.MetropolitanoTorneosCambio.textoDelta(Number(x.monto_usd) - antes, Number(x.monto_crc) - antesCrc)
          + (x.pago_estado === "por_revisar" && Number(x.monto_usd) > antes ? "; el pago quedó por revisar." : ".");
        window.Avisos.avisar(aviso);
        pintar();
        return aviso;
      },
    });
  }

  function revision(x) {
    const caja = document.createElement("div"); caja.className = "space-y-1";
    const insignia = texto(PAGO[x.pago_estado].texto, "inline-block rounded px-2 py-0.5 text-xs font-semibold " + PAGO[x.pago_estado].clase);
    const sel = document.createElement("select"); sel.className = "block w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded px-2 py-1 text-xs";
    sel.setAttribute("aria-label", "Estado del pago de " + x.nombre + " " + x.apellidos);
    Object.entries(PAGO).forEach(([k, v]) => { const o = document.createElement("option"); o.value = k; o.textContent = v.texto; o.selected = k === x.pago_estado; sel.append(o); });
    // Aceptar con algo pendiente (pedido del dueño, 28/11/2026): sale en la lista y se dice qué falta.
    const acep = document.createElement("fieldset"); acep.className = "text-xs space-y-1";
    const ley = document.createElement("legend"); ley.className = "sr-only"; ley.textContent = "Aceptar la inscripción de " + x.nombre + " " + x.apellidos; acep.append(ley);
    const casilla = (texto, marcada, datoPend) => {
      const l = document.createElement("label"); l.className = "flex items-center gap-1";
      const c = document.createElement("input"); c.type = "checkbox"; c.checked = marcada; if (datoPend) c.dataset.pendiente = datoPend; else c.dataset.aceptada = "";
      l.append(c, document.createTextNode(" " + texto)); return l;
    };
    acep.append(casilla("Aceptada (sale en la lista)", !!x.aceptada));
    const pend = document.createElement("div"); pend.className = "flex flex-wrap gap-x-3"; pend.append(document.createTextNode("Pendiente:"));
    ["foto", "documento", "datos", "licencia", "otro"].forEach((k) => pend.append(casilla(PENDIENTE[k], (x.pendientes || []).includes(k), k)));
    acep.append(pend);
    const nota = document.createElement("input"); nota.className = sel.className; nota.placeholder = "Nota (opcional)"; nota.value = x.nota_organizacion || ""; nota.maxLength = 500;
    nota.setAttribute("aria-label", "Nota de la organización sobre " + x.nombre + " " + x.apellidos);
    const fila = document.createElement("div"); fila.className = "flex gap-2";
    const guardar = document.createElement("button"); guardar.type = "button"; guardar.textContent = "Guardar";
    guardar.className = "bg-accent-500 hover:bg-accent-600 text-brand-900 text-xs font-semibold px-3 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    const anular = document.createElement("button"); anular.type = "button"; anular.textContent = x.estado === "anulada" ? "Reactivar" : "Anular";
    anular.className = "border border-brand-300 dark:border-brand-600 text-xs font-semibold px-3 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    const aceptacion = () => ({ aceptada: acep.querySelector("[data-aceptada]").checked, pendientes: [...acep.querySelectorAll("[data-pendiente]:checked")].map((c) => c.dataset.pendiente) });
    guardar.addEventListener("click", () => revisar(x, sel.value, x.estado, nota.value, aceptacion()));
    anular.addEventListener("click", async () => {
      const a = x.estado === "anulada" ? "activa" : "anulada";
      if (a === "anulada" && !(await window.Avisos.confirmar("La inscripción de " + x.nombre + " " + x.apellidos + " queda anulada: deja de contar y su ID FIDE se puede volver a inscribir.", { titulo: "¿Anular la inscripción?", aceptar: "Anular la inscripción", peligro: true }))) return;
      revisar(x, sel.value, a, nota.value);
    });
    fila.append(guardar, anular);
    caja.append(insignia);
    if (x.aceptada) caja.append(texto("Aceptada", "inline-block ml-1 rounded px-2 py-0.5 text-xs font-semibold bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100"));
    // El visto bueno de tesorería (metropolitano-tesoreria.html): lo encontró en el estado de cuenta.
    if (x.tesoreria_revisado_en) caja.append(texto("✓ Tesorería: visto bueno" + (x.tesoreria_nota ? " · " + x.tesoreria_nota : ""), "block text-xs font-semibold text-green-800 dark:text-green-300"));
    else if (x.tesoreria_nota) caja.append(texto("Tesorería: " + x.tesoreria_nota, "block text-xs font-semibold text-amber-800 dark:text-amber-300"));
    if (x.aceptada && pendientesDe(x).length) caja.append(texto("Pendiente: " + textoPendientes(x), "block text-xs font-semibold text-amber-800 dark:text-amber-300"));
    caja.append(sel, acep, nota, fila, notaPareo(x));
    return caja;
  }

  /* La nota para quien hace el pareo (pedido del dueño, 22/12/2026): sale en
     «Cambios para el pareo» de metropolitano-pareo.html y de su enlace sin
     cuenta. Va aparte de la nota de la organización, que esa gente no ve. */
  function notaPareo(x) {
    const quien = x.nombre + " " + x.apellidos;
    const det = document.createElement("details"); det.dataset.notaPareo = ""; det.open = !!x.nota_pareo;
    const sum = document.createElement("summary"); sum.className = "cursor-pointer text-xs font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    sum.textContent = x.nota_pareo ? "Nota para el pareo (puesta)" : "Nota para el pareo";
    const area = document.createElement("textarea"); area.rows = 3; area.maxLength = 300; area.value = x.nota_pareo || "";
    area.className = "block w-full mt-1 bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded px-2 py-1 text-xs";
    area.placeholder = "Ej.: Sacar del B: ya no juega.";
    area.setAttribute("aria-label", "Nota para el pareo sobre " + quien);
    const ayuda = texto("La lee quien tenga el enlace de la lista para el pareo: sin pagos, teléfonos ni datos de salud.", "text-xs text-brand-500 dark:text-brand-300");
    const fila = document.createElement("div"); fila.className = "flex gap-2 mt-1";
    const boton = (rotulo, aria, hacer) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = rotulo; b.setAttribute("aria-label", aria);
      b.className = "border border-brand-300 dark:border-brand-600 text-xs font-semibold px-3 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
      b.addEventListener("click", hacer); fila.append(b);
    };
    const poner = async (nota) => {
      const { data, error } = await window.sb.rpc("metropolitano_pareo_nota_poner", { p_id: x.id, p_nota: nota });
      if (error) { window.Avisos.avisar("No se pudo guardar la nota para el pareo: " + error.message, { tipo: "error" }); return; }
      Object.assign(x, data);
      window.Avisos.avisar(codigo(x) + ": " + (x.nota_pareo ? "la nota ya sale en «Cambios para el pareo». No se le avisa a nadie." : "se quitó la nota para el pareo."));
      pintar();
    };
    boton(x.nota_pareo ? "Cambiar la nota" : "Poner la nota", (x.nota_pareo ? "Cambiar" : "Poner") + " la nota para el pareo de " + quien, () => {
      if (!area.value.trim()) { window.Avisos.avisar(x.nota_pareo ? "La nota está vacía: para borrarla, usa «Quitar la nota»." : "Escribe primero la nota para el pareo."); area.focus(); return; }
      poner(area.value);
    });
    if (x.nota_pareo) boton("Quitar la nota", "Quitar la nota para el pareo de " + quien, () => poner(""));
    det.append(sum, area, ayuda, fila);
    return det;
  }

  async function revisar(x, pago, est, nota, ac) {
    const { data, error } = await window.sb.rpc("metropolitano_revisar", { p_id: x.id, p_pago_estado: pago, p_estado: est, p_nota: nota });
    if (error) { window.Avisos.avisar("No se pudo guardar: " + error.message, { tipo: "error" }); return; }
    Object.assign(x, data);
    // La aceptación va aparte (la deja exactamente como está en las casillas).
    if (ac && (ac.aceptada !== !!x.aceptada || ac.pendientes.slice().sort().join() !== (x.pendientes || []).slice().sort().join())) {
      const r = await window.sb.rpc("metropolitano_aceptar", { p_id: x.id, p_aceptada: ac.aceptada, p_pendientes: ac.pendientes });
      if (r.error) { window.Avisos.avisar("Se guardó el pago, pero no la aceptación: " + r.error.message, { tipo: "error" }); return; }
      Object.assign(x, r.data);
      // Aceptada con algo pendiente: el aviso de lo que falta ya no sale solo (10/12/2026):
      // se manda con «✉️ Enviar correo» → «Lo que le falta», cuando quien administra decida.
    }
    const aviso = x.estado === "activa" ? " No se mandó ningún correo: si quieres avisarle, usa «✉️ Enviar correo»." : "";
    window.Avisos.avisar("Guardado: " + codigo(x) + ", pago " + PAGO[x.pago_estado].texto.toLowerCase() + (x.estado === "anulada" ? ", anulada" : "")
      + (x.aceptada ? ", aceptada" + (pendientesDe(x).length ? " con pendiente: " + textoPendientes(x) : "") : "") + (x.grupo ? " (para toda la delegación)" : "") + "." + aviso);
    // En una delegación cambió el pago de todos: se vuelve a leer.
    if (x.grupo) await cargar(); else pintar();
  }

  // El gafete lleva el código y, si es un acompañante, el jugador que sigue:
  // su QR abre la ronda y la mesa de ese jugador (js/metropolitano-gafete.js).
  // Y la habitación del albergue, si ya está confirmada: el QR la dice (ver
  // «El QR del gafete dice en qué habitación duerme»).
  const paraGafete = (x) => Object.assign({}, x, { codigo: codigo(x), seguido: window.MetropolitanoGafete.seguidoDe(x, filas), habitacion: habitaciones.get(x.id) || null });
  // id de la inscripción → la habitación confirmada de quien se inscribió
  // (persona 0). La lee metropolitano_albergue_ver, que solo contesta a
  // administración: sin permiso o sin red, los gafetes salen sin habitación.
  let habitaciones = new Map();
  // id de la inscripción → cada persona que duerme en el albergue (quien se
  // inscribió y sus acompañantes), con su habitación si ya tiene. null: no se pudo leer.
  let albergue = null;
  async function leerHabitaciones() {
    try {
      const { data, error } = await window.sb.rpc("metropolitano_albergue_ver");
      if (error || !data || !Array.isArray(data.personas)) return;
      habitaciones = new Map(data.personas.filter((p) => p.persona === 0 && p.cuarto && p.confirmada_en).map((p) => [p.inscripcion, p.cuarto]));
      albergue = new Map();
      data.personas.forEach((p) => { if (!albergue.has(p.inscripcion)) albergue.set(p.inscripcion, []); albergue.get(p.inscripcion).push(p); });
      const nombres = new Map((data.cuartos || []).map((c) => [c.numero, c.tipo === "colchonetas" ? "colchonetas en «" + c.nombre + "»" : "Habitación " + c.numero]));
      lugarAlbergue = (num) => nombres.get(num) || "Habitación " + num;
    } catch (e) { /* sin habitaciones */ }
  }
  let lugarAlbergue = (num) => "Habitación " + num;
  // «👥 Trae 2 acompañantes: Ana (madre), Luis (hermano)», o "" si viene solo.
  function textoAcompanantes(x) {
    const n = Number(x.acompanantes) || 0;
    if (!n) return "";
    const nombres = (x.acompanantes_detalle || []).map((a) => [a.nombre, a.parentesco && "(" + a.parentesco + ")"].filter(Boolean).join(" ")).filter(Boolean);
    return "👥 Trae " + n + (n === 1 ? " acompañante" : " acompañantes") + (nombres.length ? ": " + nombres.join(", ") : "");
  }
  // «145 personas en total: 110 inscritos y 35 acompañantes (de 26 inscripciones)»
  function personasHospedaje(lista) {
    const ac = lista.reduce((t, x) => t + (Number(x.acompanantes) || 0), 0);
    const con = lista.filter((x) => Number(x.acompanantes) > 0).length;
    if (!ac) return lista.length === 1 ? "1 persona, sin acompañantes" : lista.length + " personas, sin acompañantes";
    const pl = (k, uno, varios) => k + " " + (k === 1 ? uno : varios);
    return pl(lista.length + ac, "persona", "personas") + " en total: " + pl(lista.length, "inscrito", "inscritos") + " y " + pl(ac, "acompañante", "acompañantes") + " (de " + pl(con, "inscripción", "inscripciones") + ")";
  }
  // El detalle de «Piden hospedaje»: las fechas y, debajo, la habitación de cada
  // persona de la inscripción (o que todavía no tiene), escrita y no solo con color.
  function detalleHospedaje(x, fechas) {
    const caja = document.createElement("div"); caja.className = "text-xs space-y-1";
    caja.append(texto(fechas, "text-xs"));
    const acomp = textoAcompanantes(x);
    if (acomp) { const t = texto(acomp, "text-xs font-semibold"); t.dataset.acompanantes = String(x.acompanantes); caja.append(t); }
    if (!albergue) return caja;
    const gente = albergue.get(x.id) || [];
    if (!gente.length) return caja;
    const con = gente.filter((p) => p.cuarto);
    const linea = (t, asignada) => {
      const s = document.createElement("span"); s.textContent = t;
      s.className = "inline-block rounded-full px-2 py-0.5 text-xs font-semibold" + (asignada ? "" : " border border-amber-700 text-amber-900 dark:text-amber-200");
      if (asignada) { s.style.background = "#fff1d6"; s.style.color = "#1a1a1a"; }
      s.dataset.habitacionInscrito = asignada ? "si" : "no";
      return s;
    };
    const estado = (p) => (p.confirmada_en ? " · ✓ confirmada" : " · sin confirmar") + (p.extra ? " · de más (" + (p.extra === "colchon" ? "colchón extra" : "comparte cama") + ")" : "");
    if (!con.length) { caja.append(linea(gente.length > 1 ? "Sin habitación todavía (ninguno de los " + gente.length + ")" : "Sin habitación todavía", false)); return caja; }
    // Todos en la misma habitación y en el mismo estado: una sola línea.
    const mismos = con.length === gente.length && con.every((p) => p.cuarto === con[0].cuarto && !!p.confirmada_en === !!con[0].confirmada_en && !p.extra);
    if (mismos) { caja.append(linea("🛏️ " + lugarAlbergue(con[0].cuarto) + (gente.length > 1 ? " (los " + gente.length + ")" : "") + estado(con[0]), true)); return caja; }
    gente.forEach((p) => {
      const quien = p.persona === 0 ? "Quien se inscribió" : (p.nombre || "Acompañante " + p.persona);
      const d = document.createElement("div");
      d.append(linea(p.cuarto ? "🛏️ " + quien + ": " + lugarAlbergue(p.cuarto) + estado(p) : quien + ": sin habitación todavía", !!p.cuarto));
      caja.append(d);
    });
    return caja;
  }

  async function gafete(x, boton) {
    boton.disabled = true;
    try {
      let foto = null;
      if (x.foto) try { const blob = await bajar(x.foto); const img = new Image(); img.src = URL.createObjectURL(blob); await img.decode(); foto = img; } catch (e) { /* sin foto */ }
      await leerHabitaciones();
      const bytes = await window.MetropolitanoGafete.pdf(paraGafete(x), foto);
      descargar(new Blob([bytes], { type: "application/pdf" }), "Gafete " + codigo(x) + " - " + window.Adjuntos.nombreSeguro(x.nombre + " " + x.apellidos) + ".pdf");
    } catch (e) {
      window.Avisos.avisar("No se pudo armar el gafete: " + (e.message || e), { tipo: "error" });
    } finally { boton.disabled = false; }
  }

  // Los bytes de un PDF en base64, de a pedazos (String.fromCharCode con todo junto se pasa de la pila).
  function aBase64(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let t = "";
    for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(t);
  }

  function descargar(blob, nombre) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // Los datos de la factura electrónica, una columna por cada uno (los del receptor de Hacienda).
  const FACTURA_CSV = ["Factura: tipo de identificación", "Factura: identificación", "Factura: nombre o razón social", "Factura: nombre comercial",
    "Factura: correo", "Factura: correo de copia", "Factura: teléfono", "Factura: actividad económica", "Factura: provincia", "Factura: cantón", "Factura: distrito", "Factura: otras señas",
    "Exoneración: porcentaje", "Exoneración: número", "Exoneración: institución", "Exoneración: ley o norma", "Exoneración: fecha de emisión"];
  const facturaCsv = (f) => { const e = (f && f.exoneracion) || {}; return !f ? FACTURA_CSV.map(() => "")
    : [(R.FACTURA_TIPOS[f.tipo] || {}).nombre || f.tipo, f.identificacion, f.nombre, f.comercial, f.correo, f.correo_copia, f.telefono, f.actividad, f.provincia, f.canton, f.distrito, f.senas,
      e.porcentaje, e.numero, e.institucion, e.ley, e.fecha]; };

  // CSV con punto y coma y BOM: lo que Excel en español abre de un doble clic.
  function csv(cabeza, cuerpo, nombre) {
    const c = (v) => { const t = v == null ? "" : String(v); return /[";\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const texto = [cabeza, ...cuerpo].map((f) => f.map(c).join(";")).join("\r\n");
    descargar(new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" }), nombre);
  }

  $("bajar-csv").addEventListener("click", () => {
    const l = visibles();
    csv(["Código", "Estado", "Rol", "Es el delegado", "Delegación", "Autoriza publicidad", "Apellidos", "Nombre", "ID FIDE", "Sin ID FIDE", "Título", "Federación", "Elo estándar", "Elo rápido", "Elo blitz", "Torneos",
      "Sexo", "Nacimiento", "Edad al 26/12", "Nacionalidad", "Vive en", "Documento", "Número", "Correo", "Teléfono", "Club",
      "Responsable", "Teléfono responsable", "Emergencia", "Teléfono emergencia",
      "Hospedaje desde", "Hospedaje hasta", "Habitación", "Acompañantes", "Alimentación", "Comidas", "Comidas desde", "Comidas hasta", "Platos", "Alimentación USD", "Podría comer", "Dieta",
      "Llegada", "Salida", "Cómo llega", "Vuelo, bus o placa", "Condición", "Accesibilidad",
      "Monto USD", "Monto CRC", "Método", "Referencia", "Fecha de pago", "Estado del pago", "IVA USD", ...FACTURA_CSV, "Nombre en FIDE", "Licencia FCA", "Seguro y exoneración", "Provincia", "Cantón", "Código de descuento", "Descuento %", "Parqueo (placa)", "Otra placa", "Días del parqueo", "Parqueo USD", "Condiciones del hospedaje", "Acepta compartir habitación", "Lista de espera del hospedaje", "Acompañantes (datos)", "Menor: se queda con", "Nota", "Se inscribió"],
    l.map((x) => [codigo(x), x.estado, R.rolDe(x.rol, x.sexo), x.es_delegado ? "Sí" : "", x.delegacion, x.acepta_publicidad ? "Sí" : "No", x.apellidos, x.nombre, x.fide_id, x.sin_fide ? "Sí" : "", x.titulo, x.federacion, x.elo_estandar, x.elo_rapido, x.elo_blitz,
      x.torneos.map((t) => R.TORNEOS[t].nombre).join(" + "), x.sexo === "f" ? "F" : "M", x.nacimiento, R.edad(x.nacimiento, R.INICIO), x.nacionalidad, x.pais_residencia,
      x.documento_tipo, x.documento, x.correo, x.telefono, x.club,
      x.responsable && x.responsable.nombre, x.responsable && x.responsable.telefono, x.emergencia && x.emergencia.nombre, x.emergencia && x.emergencia.telefono,
      x.hospedaje_desde, x.hospedaje_hasta, x.habitacion, x.hospedaje ? x.acompanantes : "", { si: "Sí", tal_vez: "Aún no lo sabe", no: "No" }[x.alimentacion] || "", x.comidas.join(", "), x.comidas_desde, x.comidas_hasta,
      (Array.isArray(x.menu) ? x.menu : []).map((m) => m.comida + ": " + m.nombre + " (" + (m.cocina || "la organización") + ")").join(" | "), x.comidas_usd,
      x.tal_vez ? x.tal_vez.comidas.join(", ") + " del " + x.tal_vez.desde + " al " + x.tal_vez.hasta : "", x.dieta,
      x.viaje && x.viaje.llegada, x.viaje && x.viaje.salida, x.viaje && R.MEDIOS[x.viaje.medio] || "", x.viaje && x.viaje.vuelo, x.condicion.join(", "), x.accesibilidad,
      x.monto_usd, x.monto_crc, x.pago_metodo && R.METODOS[x.pago_metodo].nombre, x.pago_referencia, x.pago_fecha, PAGO[x.pago_estado].texto,
      x.iva_usd, ...facturaCsv(x.factura), x.nombre_fide, { al_dia: "Al día", no_activa: "No activa", no_aparece: "No aparece en la lista", sin_fide: "Sin ID FIDE", exento: "No paga (mayor de 65 o titulado invitado)" }[licenciaDe(x)] || "", x.acepta_seguro ? "Aceptó (" + (x.exoneracion_version || "") + ")" : "No", x.provincia, x.canton, x.codigo_descuento, x.descuento_pct, x.parqueo ? x.placa : "", x.parqueo ? x.placa2 || "" : "", x.parqueo ? (x.parqueo_dias || []).join(", ") : "", x.parqueo ? x.parqueo_usd : "", x.acepta_hospedaje ? "Aceptó (" + (x.hospedaje_version || "") + ")" : "", x.hospedaje ? (x.acepta_compartir ? "Sí" : "No") : "", x.hospedaje_espera && !x.hospedaje ? "Sí" : "", (x.acompanantes_detalle || []).map(acompananteTexto).join(" | "), x.hospedaje_con, x.nota_organizacion, window.HoraCR.fechaHora(x.creado)]),
    "Metropolitano 2026 - inscritos.csv");
  });

  /* Los gafetes para imprimir en casa (pedido del dueño, 5/12/2026: «la
     primera tanda», con colores bien brillantes): los de la lista que se ve
     con los filtros, solo las inscripciones aceptadas y activas, en hojas
     carta de 8, frente y dorso (js/metropolitano-gafete.js, cartaDe). Quien
     no tiene foto sale con el marco vacío: se avisa cuántos y quiénes. */
  $("imprimir-gafetes").addEventListener("click", async () => {
    const boton = $("imprimir-gafetes");
    // No se imprime el de quien solo juega el Blitz (solo digital, de recuerdo): R.gafeteImpreso.
    const l = visibles().filter((x) => x.estado === "activa" && x.aceptada && R.gafeteImpreso(x));
    if (!l.length) { window.Avisos.avisar("Con estos filtros no hay ninguna inscripción aceptada que lleve gafete impreso (el de quien solo juega el Blitz es solo digital).", { tipo: "error" }); return; }
    const sinFoto = l.filter((x) => !x.foto);
    const sinSeguido = l.filter((x) => x.rol === "acompanante" && !window.MetropolitanoGafete.seguidoDe(x, filas));
    if (!(await window.Avisos.confirmar(l.length + (l.length === 1 ? " gafete" : " gafetes") + " de las inscripciones aceptadas que se ven con estos filtros, en hojas carta acostadas de 8, frente y dorso, con los colores vivos."
      + (sinFoto.length ? " " + sinFoto.length + " no " + (sinFoto.length === 1 ? "tiene" : "tienen") + " foto y " + (sinFoto.length === 1 ? "sale" : "salen") + " con el marco vacío: " + sinFoto.map((x) => x.nombre + " " + x.apellidos).join(", ") + "." : "")
      + (sinSeguido.length ? " " + (sinSeguido.length === 1 ? "Un acompañante no tiene" : sinSeguido.length + " acompañantes no tienen") + " un jugador inscrito que calce con «¿A qué jugador acompaña?», y su QR abre la información del torneo en lugar de la ronda del jugador: " + sinSeguido.map((x) => x.nombre + " " + x.apellidos + (x.visita ? " (escribió «" + x.visita + "»)" : " (no escribió ninguno)")).join(", ") + "." : ""),
      { titulo: "¿Armar los gafetes para imprimir?", aceptar: "Armar el PDF" }))) return;
    boton.disabled = true;
    try {
      const lista = [];
      await leerHabitaciones();
      for (const [i, x] of l.entries()) {
        $("estado").textContent = "Bajando las fotos: " + (i + 1) + " de " + l.length + "…";
        let foto = null;
        if (x.foto) try { const blob = await bajar(x.foto); const img = new Image(); img.src = URL.createObjectURL(blob); await img.decode(); foto = img; } catch (e) { /* sin foto */ }
        lista.push({ x: paraGafete(x), foto });
      }
      const r = await window.MetropolitanoGafete.cartaDe(lista, (n, t) => { $("estado").textContent = "Armando los gafetes: " + n + " de " + t + "…"; });
      descargar(new Blob([r.bytes], { type: "application/pdf" }), "Metropolitano 2026 - gafetes para imprimir (" + l.length + ").pdf");
      $("estado").textContent = l.length + " gafetes en " + r.hojas + (r.hojas === 1 ? " hoja carta" : " hojas carta") + " (" + r.porHoja + " por hoja), frente y dorso. Se imprime por ambos lados volteando por el borde corto.";
    } catch (e) {
      window.Avisos.avisar("No se pudieron armar los gafetes: " + (e.message || e), { tipo: "error" });
      $("estado").textContent = "";
    } finally { boton.disabled = false; }
  });

  // Las columnas que entienden gafetes.html y la carga de una lista en Pareo Integral.
  $("bajar-gafetes").addEventListener("click", () => {
    const l = visibles().filter((x) => x.estado === "activa");
    csv(["Código", "Apellidos", "Nombre", "FIDE ID", "Federación", "Elo", "Sexo", "Nacimiento", "Institución", "Categoría", "Rol"],
      l.map((x) => { const f = window.MetropolitanoGafete.filaDe(x); return [codigo(x), x.apellidos, x.nombre, x.fide_id, f["Federación"], x.elo_estandar, x.sexo === "f" ? "F" : "M", x.nacimiento, x.delegacion || x.club, x.rol !== "jugador" ? "" : (x.clasico ? R.TORNEOS[x.clasico].nombre : "Blitz"), f.Rol]; }),
      "Metropolitano 2026 - lista para gafetes y Pareo.csv");
  });

  /* Los filtros se pueden ocultar (cerrados por defecto). Un filtro cerrado sigue
     aplicado, por eso el botón dice cuántos hay activos. */
  const IDS_FILTROS = ["f-texto", "f-torneo", "f-pago", "f-seguimiento", "f-anuladas", "f-rol", "f-publicidad", "f-llegada"];
  const cuentaFiltros = () => {
    const n = IDS_FILTROS.filter((id) => (id === "f-anuladas" ? $(id).checked : $(id).value !== "")).length;
    $("filtros-cuenta").textContent = n ? "(" + n + (n === 1 ? " activo)" : " activos)") : "";
  };
  const ponerFiltros = (abrir) => {
    $("filtros-caja").classList.toggle("hidden", !abrir);
    $("filtros-boton").setAttribute("aria-expanded", abrir ? "true" : "false");
  };
  $("filtros-boton").addEventListener("click", () => ponerFiltros($("filtros-caja").classList.contains("hidden")));
  IDS_FILTROS.forEach((id) => $(id).addEventListener("input", () => { pintar(); cuentaFiltros(); }));
  $("f-vista").addEventListener("input", () => pintar());
  cuentaFiltros();

  /* ===================== Para Swiss-Manager / chess-results ===================== */
  // Un Excel con una hoja por torneo: lo que importa Swiss-Manager (nombre como
  // «Apellidos, Nombre», ID FIDE, federación, título, Elo, sexo, nacimiento,
  // club). El nombre es el de FIDE si lo tiene, que es como lo busca el árbitro.
  // Solo las inscripciones activas con el pago no rechazado.
  $("bajar-chess-results").addEventListener("click", () => {
    const fecha = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || "")); return m ? m[3] + "/" + m[2] + "/" + m[1] : ""; };
    const hojas = Object.keys(R.TORNEOS).map((t) => {
      const l = filas.filter((x) => x.estado === "activa" && x.pago_estado !== "rechazado" && x.rol === "jugador" && x.torneos.includes(t))
        .map((x) => Object.assign({}, x, { elo: t === "BLITZ" ? x.elo_blitz : x.elo_estandar }))
        .sort((a, b) => (Number(b.elo) || 0) - (Number(a.elo) || 0) || String(a.apellidos).localeCompare(String(b.apellidos), "es"));
      return { nombre: R.TORNEOS[t].nombre, filas: [["No.", "Name", "FIDE-ID", "Fed", "Title", "Rtg", "Sex", "Birth", "Club", "Code", "Payment"],
        ...l.map((x, i) => [i + 1, x.nombre_fide || x.apellidos + ", " + x.nombre, x.fide_id || "", x.federacion || (x.origen === "cr" ? "CRC" : ""), x.titulo || "",
          x.elo || "", x.sexo === "f" ? "w" : "m", fecha(x.nacimiento), x.delegacion || x.club || "", codigo(x), PAGO[x.pago_estado].texto])] };
    });
    window.TablaExcel.bajar("Metropolitano 2026 - jugadores para Swiss-Manager.xlsx", hojas);
  });

  /* ===================== El Drive ===================== */
  // La Edge Function metropolitano-drive: estado, conectar y mandar lo que falta.
  async function alDrive(cuerpo) {
    const { data, error } = await window.sb.functions.invoke("metropolitano-drive", { body: cuerpo });
    if (error) {
      let msg = "No se pudo hablar con el Drive.";
      try { const d = await error.context.json(); if (d && d.error) msg = d.error; } catch (e) { /* sin cuerpo */ }
      return { error: msg };
    }
    return data || {};
  }
  function pintarDrive(d) {
    const faltan = d.pendientes || 0;
    $("drive-estado").textContent = d.error && d.conectado === undefined ? d.error
      : (d.conectado ? "✓ Conectado a «" + (d.carpeta || "Inscripciones Metropolitano 2026") + "»." : "Todavía no está conectado: usa «Conectar con Drive».")
        + " " + (faltan === 0 ? "No falta ninguna inscripción por mandar." : (faltan === 1 ? "Falta 1 inscripción" : "Faltan " + faltan + " inscripciones") + " por mandar"
        + (d.con_error ? " (" + d.con_error + " con error: se reintentan)" : "") + ".");
    $("drive-enviar").disabled = !d.conectado || faltan === 0;
  }
  async function estadoDrive() { pintarDrive(await alDrive({ accion: "estado" })); }
  $("drive-abrir-conectar").addEventListener("click", () => {
    const abierto = $("drive-conectar").classList.toggle("hidden") === false;
    $("drive-abrir-conectar").setAttribute("aria-expanded", abierto ? "true" : "false");
    if (abierto) $("drive-url").focus();
  });
  $("drive-conectar").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    $("drive-guardar").disabled = true; $("drive-msg").textContent = "Probando la conexión…";
    const d = await alDrive({ accion: "conectar", url: $("drive-url").value.trim(), secreto: $("drive-secreto").value.trim() });
    $("drive-guardar").disabled = false;
    if (d.error) { $("drive-msg").textContent = d.error; return; }
    $("drive-msg").textContent = "Listo: el Drive quedó conectado.";
    $("drive-secreto").value = "";
    $("drive-conectar").classList.add("hidden"); $("drive-abrir-conectar").setAttribute("aria-expanded", "false");
    pintarDrive(d);
  });
  $("drive-enviar").addEventListener("click", async () => {
    $("drive-enviar").disabled = true; $("drive-msg").textContent = "Mandando al Drive…";
    const d = await alDrive({ accion: "enviar" });
    if (d.error) { $("drive-msg").textContent = d.error; $("drive-enviar").disabled = false; return; }
    $("drive-msg").textContent = (d.enviados === 1 ? "1 inscripción mandada" : d.enviados + " inscripciones mandadas") + (d.errores ? ", " + d.errores + " con error" : "")
      + (d.quedan ? ". Quedan " + d.quedan + ": vuelve a tocar el botón o espera, que se mandan solas cada 10 minutos." : ".");
    await cargar();
    await estadoDrive();
  });

  /* ===================== Los códigos de descuento ===================== */
  // Los genera la base (metropolitano_codigos_crear, solo administración) y
  // cada uno vale una vez: la inscripción que lo usa queda atada a él.
  let codigos = [];
  async function cargarCodigos() {
    codigos = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await window.sb.from("metropolitano_codigos").select("*").order("creado", { ascending: false }).range(desde, desde + 999);
      if (error) { $("cod-msg").textContent = "No se pudieron leer los códigos."; return; }
      codigos = codigos.concat(data || []);
      if (!data || data.length < 1000) break;
    }
    pintarCodigos();
  }
  function pintarCodigos() {
    const tb = $("codigos-filas"); tb.textContent = "";
    if (!codigos.length) {
      const tr = document.createElement("tr"); const td = document.createElement("td"); td.colSpan = 5; td.className = "p-4 text-brand-500 dark:text-brand-300";
      td.textContent = "Todavía no hay códigos. Genera el primero arriba."; tr.append(td); tb.append(tr); return;
    }
    const porId = new Map(filas.map((x) => [x.id, x]));
    codigos.forEach((c) => {
      const tr = document.createElement("tr"); tr.className = "border-b border-brand-100 dark:border-brand-800";
      const usado = c.usado_por && porId.get(c.usado_por);
      const estado = c.anulado ? "Anulado" : c.usado_por ? "Usado" + (usado ? " por " + codigo(usado) + " — " + usado.nombre + " " + usado.apellidos : "") + (c.usado_en ? " (" + window.HoraCR.fechaHora(c.usado_en) + ")" : "") : "Libre: sin usar";
      celda(tr, [texto(c.codigo, "font-mono font-semibold")]);
      // Cada cosa con su porcentaje: «Inscripción 30 % · Parqueo 100 % (gratis)».
      const pcs = R.porcentajesCodigo(c.porcentaje, c.aplica, c.porcentajes);
      celda(tr, [texto(Object.keys(pcs).filter((k) => pcs[k]).map((k) => NOMBRE_COSA[k] + " " + (pcs[k] === 100 ? "100 % (gratis)" : pcs[k] + " %")).join(" · "))]);
      celda(tr, [texto(c.nota || "—", "text-xs")]);
      celda(tr, [texto(estado, "text-xs font-semibold")]);
      const acc = document.createElement("div"); acc.className = "flex gap-2";
      const copiar = document.createElement("button"); copiar.type = "button"; copiar.className = "text-xs underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
      copiar.textContent = "Copiar"; copiar.setAttribute("aria-label", "Copiar el código " + c.codigo);
      copiar.addEventListener("click", async () => { try { await navigator.clipboard.writeText(c.codigo); copiar.textContent = "Copiado"; } catch (e) { copiar.textContent = "No se pudo copiar"; } });
      acc.append(copiar);
      if (!c.anulado && !c.usado_por) {
        const anular = document.createElement("button"); anular.type = "button"; anular.className = "text-xs underline text-red-700 dark:text-red-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
        anular.textContent = "Anular"; anular.setAttribute("aria-label", "Anular el código " + c.codigo);
        anular.addEventListener("click", async () => {
          if (!(await window.Avisos.confirmar("El código " + c.codigo + " deja de servir y no se puede volver a activar.", { titulo: "¿Anular el código?", aceptar: "Anular el código", peligro: true }))) return;
          const { error } = await window.sb.rpc("metropolitano_codigo_anular", { p_codigo: c.codigo });
          if (error) { $("cod-msg").textContent = "No se pudo anular: " + error.message; return; }
          await cargarCodigos();
        });
        acc.append(anular);
      }
      celda(tr, [acc]);
      tb.append(tr);
    });
  }
  const NOMBRE_COSA = { inscripcion: "Inscripción", alimentacion: "Alimentación", parqueo: "Parqueo" };
  // Cada cosa con su casilla y su porcentaje: el porcentaje se apaga si la cosa no va.
  document.querySelectorAll('input[name="cod-aplica"]').forEach((ch) => {
    const pct = $("cod-pct-" + ch.value);
    const sinc = () => { pct.disabled = !ch.checked; };
    ch.addEventListener("change", sinc); sinc();
  });
  $("codigos-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const cantidad = Number($("cod-cantidad").value);
    // Para qué sirve y con cuánto: un porcentaje para cada cosa marcada (al menos una).
    const porcentajes = {};
    for (const ch of document.querySelectorAll('input[name="cod-aplica"]:checked')) {
      const pct = Number($("cod-pct-" + ch.value).value);
      if (!(Number.isInteger(pct) && pct >= 1 && pct <= 100)) { $("cod-msg").textContent = "El descuento de " + NOMBRE_COSA[ch.value].toLowerCase() + " va de 1 a 100 %, sin decimales."; $("cod-pct-" + ch.value).focus(); return; }
      porcentajes[ch.value] = pct;
    }
    if (!Object.keys(porcentajes).length) { $("cod-msg").textContent = "Marca para qué sirve el código: la inscripción, la alimentación o el parqueo."; return; }
    if (!(cantidad >= 1 && cantidad <= 100)) { $("cod-msg").textContent = "Se generan de 1 a 100 códigos de una vez."; return; }
    $("cod-generar").disabled = true; $("cod-msg").textContent = "Generando…";
    const { data, error } = await window.sb.rpc("metropolitano_codigos_crear", { p_porcentajes: porcentajes, p_cantidad: cantidad, p_nota: $("cod-nota").value.trim() });
    $("cod-generar").disabled = false;
    if (error) { $("cod-msg").textContent = "No se pudieron generar: " + error.message; return; }
    $("cod-msg").textContent = (data.length === 1 ? "Listo: 1 código nuevo, " : "Listo: " + data.length + " códigos nuevos, ") + "arriba de la lista. Entrégalo a quien lo ganó: vale una sola vez.";
    $("cod-nota").value = "";
    await cargarCodigos();
  });

  /* ===================== Sin recargo por inscripción tardía ===================== */
  // Los ID FIDE de metropolitano_sin_recargo (pedido del dueño, 17/12/2026): quien se apuntó a
  // tiempo por otro lado no paga el 30 % de la tardía. La escriben metropolitano_sin_recargo_poner
  // y _quitar (solo administración); la base cobra con la misma tabla.
  let sinRecargo = [];
  async function cargarSinRecargo() {
    const { data, error } = await window.sb.from("metropolitano_sin_recargo").select("*").order("creado", { ascending: false }).range(0, 999);
    if (error) { $("sinrec-msg").textContent = "No se pudo leer la lista."; return; }
    sinRecargo = data || [];
    pintarSinRecargo();
  }
  function pintarSinRecargo() {
    const tb = $("sinrec-filas"); tb.textContent = "";
    if (!sinRecargo.length) {
      const tr = document.createElement("tr"); const td = document.createElement("td"); td.colSpan = 5; td.className = "p-4 text-brand-500 dark:text-brand-300";
      td.textContent = "Nadie en la lista: todos pagan el recargo del 17 al 20."; tr.append(td); tb.append(tr); return;
    }
    sinRecargo.forEach((s) => {
      const tr = document.createElement("tr"); tr.className = "border-b border-brand-100 dark:border-brand-800";
      // Si ya se inscribió (activa), con su código y su monto.
      const ins = filas.find((x) => x.fide_id === s.fide_id && x.estado === "activa");
      celda(tr, [texto(s.fide_id, "font-mono font-semibold")]);
      celda(tr, [texto(s.nombre || "—")]);
      celda(tr, [texto(s.nota || "—", "text-xs")]);
      celda(tr, [texto(ins ? codigo(ins) + " · " + R.ambos(Number(ins.monto_usd) || 0, R.crcDe(ins, "monto_usd")) : "Todavía no se inscribe", "text-xs font-semibold")]);
      const quitar = document.createElement("button"); quitar.type = "button"; quitar.className = "text-xs underline text-red-700 dark:text-red-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
      quitar.textContent = "Quitar"; quitar.setAttribute("aria-label", "Quitar de la lista sin recargo el ID FIDE " + s.fide_id);
      quitar.addEventListener("click", async () => {
        if (!(await window.Avisos.confirmar("El ID FIDE " + s.fide_id + (s.nombre ? " (" + s.nombre + ")" : "") + " vuelve a pagar el recargo si se inscribe del 17 al 20. Lo que ya pagó no cambia.", { titulo: "¿Quitar de la lista?", aceptar: "Quitar de la lista", peligro: true }))) return;
        const { error } = await window.sb.rpc("metropolitano_sin_recargo_quitar", { p_fide: s.fide_id });
        if (error) { $("sinrec-msg").textContent = "No se pudo quitar: " + error.message; return; }
        $("sinrec-msg").textContent = "Listo: quitado.";
        await cargarSinRecargo();
      });
      celda(tr, [quitar]);
      tb.append(tr);
    });
  }
  $("sinrec-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const fide = $("sinrec-fide").value.trim();
    if (!/^[0-9]{4,10}$/.test(fide)) { $("sinrec-msg").textContent = "El ID FIDE son de 4 a 10 números."; $("sinrec-fide").focus(); return; }
    $("sinrec-agregar").disabled = true; $("sinrec-msg").textContent = "Guardando…";
    const { error } = await window.sb.rpc("metropolitano_sin_recargo_poner", { p_fide: fide, p_nombre: $("sinrec-nombre").value.trim(), p_nota: $("sinrec-nota").value.trim() });
    $("sinrec-agregar").disabled = false;
    if (error) { $("sinrec-msg").textContent = "No se pudo agregar: " + error.message; return; }
    const ya = filas.find((x) => x.fide_id === fide && x.estado === "activa");
    $("sinrec-msg").textContent = "Listo: el ID FIDE " + fide + " ya no paga el recargo." + (ya ? " Ojo: ya se inscribió (" + codigo(ya) + "); su monto se corrige en tesorería." : "");
    $("sinrec-fide").value = ""; $("sinrec-nombre").value = ""; $("sinrec-nota").value = "";
    await cargarSinRecargo();
  });

  /* ===================== El parqueo ===================== */
  // Lo configura la base (metropolitano_parqueo_configurar, solo
  // administración): el precio por día en colones, los espacios POR DÍA y si
  // se ofrece; cuenta los apartados de cada día (inscripciones activas con el
  // pago verificado). Un día lleno deja de ofrecerse; los otros siguen.
  function pintarParqueo(d) {
    $("parq-precio").value = Number(d.precio_crc_dia || 0);
    $("parq-cupos").value = d.cupos || 0;
    $("parq-activo").checked = !!d.activo;
    const dias = d.por_dia || [], cupos = d.cupos || 0;
    const llenos = dias.filter((x) => x.usados >= cupos).length;
    $("parq-estado").textContent = (!d.activo ? "No se ofrece en la inscripción."
      : llenos === dias.length && dias.length ? "Lleno todos los días: la inscripción ya no lo ofrece."
      : "Se ofrece a " + R.colones(Number(d.precio_crc_dia)) + " por día (" + R.dinero(R.parqueoUsd(1, d.precio_crc_dia)) + "), carro o moto; " + cupos + " espacios por día.")
      + " Cuentan las inscripciones con el pago verificado.";
    const ul = $("parq-dias"); ul.textContent = "";
    dias.forEach((x) => {
      const li = document.createElement("li"); li.className = "rounded-lg bg-brand-50 dark:bg-brand-950 p-2";
      const a = document.createElement("span"); a.className = "block text-xs"; a.textContent = diaCorto(x.dia);
      const b = document.createElement("span"); b.className = "block font-semibold";
      b.textContent = x.usados + " de " + cupos + (x.usados >= cupos ? " · lleno" : " · quedan " + (cupos - x.usados));
      li.append(a, b); ul.append(li);
    });
  }
  async function cargarParqueo() {
    const { data, error } = await window.sb.rpc("metropolitano_parqueo_estado");
    if (error || !data || typeof data.cupos !== "number") { $("parq-estado").textContent = "No se pudo leer el parqueo."; return; }
    pintarParqueo(data);
  }
  $("parqueo-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const precio = Number($("parq-precio").value), cupos = Number($("parq-cupos").value);
    if (!(Number.isInteger(precio) && precio >= 0 && precio <= 20000)) { $("parq-msg").textContent = "El precio por día va de ₡0 a ₡20 000, en colones enteros."; return; }
    if (!(Number.isInteger(cupos) && cupos >= 0 && cupos <= 5000)) { $("parq-msg").textContent = "Los espacios van de 0 a 5000, en número entero."; return; }
    $("parq-guardar").disabled = true; $("parq-msg").textContent = "Guardando…";
    const { data, error } = await window.sb.rpc("metropolitano_parqueo_configurar", { p_precio_crc: precio, p_cupos: cupos, p_activo: $("parq-activo").checked });
    $("parq-guardar").disabled = false;
    if (error) { $("parq-msg").textContent = "No se pudo guardar: " + error.message; return; }
    $("parq-msg").textContent = "Listo: guardado.";
    pintarParqueo(data);
  });
  // Para quien cuida la entrada: las placas de las inscripciones activas.
  $("parq-placas").addEventListener("click", () => {
    const l = filas.filter((x) => x.parqueo && x.estado === "activa").sort((a, b) => String(a.placa).localeCompare(String(b.placa)));
    // Una fila por placa (la otra placa también), con los días: es el mismo espacio.
    const filasPlacas = [];
    l.forEach((x) => [x.placa, x.placa2].filter(Boolean).forEach((pl) => filasPlacas.push([pl, x.placa2 ? (pl === x.placa ? x.placa2 : x.placa) : "", (x.parqueo_dias || []).map(diaCorto).join(", "),
      codigo(x), x.apellidos, x.nombre, R.rolDe(x.rol, x.sexo), x.delegacion, x.telefono, PAGO[x.pago_estado].texto])));
    filasPlacas.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    csv(["Placa", "Comparte el espacio con la placa", "Días", "Código", "Apellidos", "Nombre", "Rol", "Delegación", "Teléfono", "Estado del pago"],
      filasPlacas,
      "Metropolitano 2026 - placas del parqueo.csv");
  });

  /* ===================== El hospedaje: camas por noche ===================== */
  const diaCorto = (d) => window.HoraCR.fecha(d, { day: "numeric", month: "short", weekday: "short" });
  // Los días de parqueo que pagó, para el cuadro «Con parqueo» (pedido del dueño, 29/11/2026).
  const diasParqueo = (x) => { const d = x.parqueo_dias || []; return !d.length ? "sin días pagados"
    : "pagó " + (d.length === 1 ? "1 día: " : d.length + " días: ") + new Intl.ListFormat("es", { type: "conjunction" }).format(d.slice().sort().map(diaCorto)); };
  function pintarHospedaje(d) {
    $("hosp-camas").value = d.camas == null ? "" : d.camas;
    const noches = (d.noches || []).filter((n) => n.ocupadas > 0 || (n.noche >= "2026-12-25" && n.noche <= "2026-12-29"));
    const max = (d.noches || []).reduce((m, n) => Math.max(m, n.ocupadas), 0);
    $("hosp-estado").textContent = (d.camas == null ? "Sin tope de camas. " : d.camas + " camas por noche. ")
      + (noches.length ? "Ocupadas: " + noches.map((n) => diaCorto(n.noche) + " " + n.ocupadas + (d.camas != null ? "/" + d.camas : "")).join(" · ") + "." : "")
      + (d.camas != null && max >= d.camas ? " Hay noches llenas." : "");
  }
  async function cargarHospedaje() {
    const { data, error } = await window.sb.rpc("metropolitano_hospedaje_estado");
    if (error || !data) { $("hosp-estado").textContent = "No se pudo leer el hospedaje."; return; }
    pintarHospedaje(data);
  }
  $("hosp-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const t = $("hosp-camas").value.trim(), camas = t === "" ? null : Number(t);
    if (camas !== null && !(Number.isInteger(camas) && camas >= 0 && camas <= 5000)) { $("hosp-msg").textContent = "Las camas van de 0 a 5000, en número entero (vacío: sin tope)."; return; }
    $("hosp-guardar").disabled = true; $("hosp-msg").textContent = "Guardando…";
    const { data, error } = await window.sb.rpc("metropolitano_hospedaje_configurar", { p_camas: camas });
    $("hosp-guardar").disabled = false;
    if (error) { $("hosp-msg").textContent = "No se pudo guardar: " + error.message; return; }
    $("hosp-msg").textContent = "Listo: guardado.";
    pintarHospedaje(data);
  });

  /* ===================== La logística en números ===================== */
  let logistica = null;
  const COMIDA = { desayuno: "desayuno", almuerzo: "almuerzo", cena: "cena" };
  // Las tablas de la logística: [título, encabezado, filas], para la pantalla y para el Excel.
  function tablasLogistica(d) {
    const noches = (d.noches || []).filter((n) => n.inscritos + n.acompanantes + n.titulados > 0);
    const comidas = (d.comidas || []).filter((c) => c.desayuno + c.almuerzo + c.cena > 0);
    return [
      ["Quién duerme cada noche", ["Noche", "Inscritos", "Acompañantes", "Titulados invitados", "Total"],
        noches.map((n) => [diaCorto(n.noche), n.inscritos, n.acompanantes, n.titulados, n.inscritos + n.acompanantes + n.titulados])],
      ["Comidas por día", ["Día", "Desayunos", "Almuerzos", "Cenas"], comidas.map((c) => [diaCorto(c.dia), c.desayuno, c.almuerzo, c.cena])],
      ["Dietas especiales y alergias", ["Código", "Persona", "Delegación", "Dieta", "Comidas"],
        (d.dietas || []).map((x) => [x.codigo, x.quien, x.delegacion || "", x.dieta, x.titulado ? "todas (titulado invitado)" : (x.comidas || []).map((c) => COMIDA[c] || c).join(", ") + (x.desde ? " del " + x.desde + " al " + x.hasta : "")])],
      ["Condición y accesibilidad", ["Código", "Persona", "Delegación", "Condición", "Necesita", "Hospedaje"],
        (d.accesibilidad || []).map((x) => [x.codigo, x.quien, x.delegacion || "", (x.condicion || []).map((c) => ({ sordo: "sordo", ciego: "ciego o baja visión", silla: "silla de ruedas" })[c] || c).join(", "), x.accesibilidad || "", x.hospedaje ? "Sí" : "No"])],
      // Quién llega de otro país y cómo (la organización no da transporte).
      ["Llegadas de otro país", ["Llega", "Sale", "Cómo llega", "Vuelo, bus o placa", "Código", "Persona", "Delegación", "Teléfono"],
        (d.traslados || []).map((x) => [x.llegada || "", x.salida || "", R.MEDIOS[x.medio] || "", x.vuelo || "", x.codigo, x.quien + (x.titulado ? " (titulado invitado)" : ""), x.delegacion || "", x.telefono || ""])],
      ["Llegadas de otro país, por día", ["Día", "Personas"], (d.llegadas || []).map((x) => [diaCorto(x.dia), x.personas])],
    ];
  }
  function pintarLogistica() {
    const caja = $("logistica"); caja.textContent = "";
    if (!logistica) return;
    tablasLogistica(logistica).forEach(([titulo, cabeza, cuerpo]) => {
      const d = document.createElement("div"); d.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 overflow-x-auto";
      const h = document.createElement("h3"); h.className = "font-semibold text-brand-800 dark:text-white mb-2"; h.textContent = titulo;
      d.append(h);
      if (!cuerpo.length) { const p = document.createElement("p"); p.className = "text-sm text-brand-500 dark:text-brand-300"; p.textContent = "Todavía nada."; d.append(p); caja.append(d); return; }
      const t = document.createElement("table"); t.className = "w-full text-sm";
      const cap = document.createElement("caption"); cap.className = "sr-only"; cap.textContent = titulo; t.append(cap);
      const th = document.createElement("thead"); const trh = document.createElement("tr");
      cabeza.forEach((c) => { const e = document.createElement("th"); e.scope = "col"; e.className = "text-left text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300 p-1"; e.textContent = c; trh.append(e); });
      th.append(trh); t.append(th);
      const tb = document.createElement("tbody");
      cuerpo.forEach((f) => { const tr = document.createElement("tr"); tr.className = "border-t border-brand-100 dark:border-brand-800"; f.forEach((v) => { const td = document.createElement("td"); td.className = "p-1 align-top"; td.textContent = v; tr.append(td); }); tb.append(tr); });
      t.append(tb); d.append(t); caja.append(d);
    });
  }
  async function cargarLogistica() {
    $("logistica-estado").textContent = "Contando…";
    const { data, error } = await window.sb.rpc("metropolitano_logistica");
    if (error || !data) { $("logistica-estado").textContent = "No se pudo leer la logística" + (error ? ": " + error.message : "."); return; }
    logistica = data;
    $("logistica-estado").textContent = "Al " + window.HoraCR.fechaHora(new Date()) + ".";
    pintarLogistica();
  }
  $("logistica-actualizar").addEventListener("click", cargarLogistica);

  /* ===================== Dónde se queda la gente en el formulario ===================== */
  const FORMA = { individual: "Una persona", grupo: "Grupo o familia", parqueo: "Solo el parqueo" };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + " %" : "—");
  // [encabezado, filas]: cada forma con cuántas visitas pasaron de cada paso; el % es sobre las que abrieron.
  function tablaEmbudo(d) {
    const cab = ["Forma", "Abrieron el formulario", "Llegaron a «Torneos»", "Llegaron a «Viaje y estadía»", "Llegaron a «Pago y confirmar»", "Enviaron la inscripción"];
    const filas = (d.modos || []).map((m) => [FORMA[m.modo] || m.modo, String(m.visitas), m.p2 + " (" + pct(m.p2, m.visitas) + ")", m.p3 + " (" + pct(m.p3, m.visitas) + ")",
      m.p4 + " (" + pct(m.p4, m.visitas) + ")", m.enviadas + " (" + pct(m.enviadas, m.visitas) + ")"]);
    return [cab, filas];
  }
  async function cargarEmbudo() {
    $("embudo-estado").textContent = "Contando…";
    const { data, error } = await window.sb.rpc("metropolitano_embudo_ver");
    const caja = $("embudo"); caja.textContent = "";
    if (error || !data) { $("embudo-estado").textContent = "No se pudo leer el embudo" + (error ? ": " + error.message : "."); return; }
    $("embudo-estado").textContent = "Al " + window.HoraCR.fechaHora(new Date()) + (data.desde ? ". Cuenta desde el " + window.HoraCR.fechaHora(data.desde) + "; " + data.ultimos7 + " visitas en los últimos 7 días." : ".");
    const [cab, filas] = tablaEmbudo(data);
    if (!filas.length) { const p = document.createElement("p"); p.className = "text-sm text-brand-500 dark:text-brand-300"; p.textContent = "Todavía nadie abrió el formulario."; caja.append(p); return; }
    const t = document.createElement("table"); t.className = "w-full text-sm";
    const cap = document.createElement("caption"); cap.className = "sr-only"; cap.textContent = "Dónde se queda la gente en el formulario"; t.append(cap);
    const th = document.createElement("thead"); const trh = document.createElement("tr");
    cab.forEach((c) => { const e = document.createElement("th"); e.scope = "col"; e.className = "text-left text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300 p-1"; e.textContent = c; trh.append(e); });
    th.append(trh); t.append(th);
    const tb = document.createElement("tbody");
    filas.forEach((f) => { const tr = document.createElement("tr"); tr.className = "border-t border-brand-100 dark:border-brand-800"; f.forEach((v, i) => { const td = document.createElement(i ? "td" : "th"); if (!i) td.scope = "row"; td.className = "p-1 align-top text-left"; td.textContent = v; tr.append(td); }); tb.append(tr); });
    t.append(tb); caja.append(t);
  }
  $("embudo-actualizar").addEventListener("click", cargarEmbudo);
  // Los resultados de la encuesta: el promedio de cada pregunta, si volverían y los comentarios.
  const PREGUNTA = { organizacion: "La organización", sede: "La sede y las salas", arbitraje: "El arbitraje", horarios: "Los horarios", hospedaje: "El hospedaje", alimentacion: "La alimentación" };
  $("encuesta-ver").addEventListener("click", async () => {
    const caja = $("encuesta-resultados"); caja.textContent = "Leyendo…";
    const { data, error } = await window.sb.rpc("metropolitano_encuesta_resultados");
    caja.textContent = "";
    if (error || !data) { caja.textContent = "No se pudo leer la encuesta" + (error ? ": " + error.message : "."); return; }
    const p = document.createElement("p"); p.className = "font-semibold mb-2"; p.textContent = data.respuestas === 1 ? "1 respuesta." : data.respuestas + " respuestas."; caja.append(p);
    if (!data.respuestas) return;
    const ul = document.createElement("ul"); ul.className = "space-y-1 mb-3";
    Object.keys(PREGUNTA).filter((k) => data.promedios[k]).forEach((k) => {
      const li = document.createElement("li"); li.textContent = PREGUNTA[k] + ": " + String(data.promedios[k].promedio).replace(".", ",") + " de 5 (" + data.promedios[k].n + ")"; ul.append(li);
    });
    const v = data.volveria || {};
    if (Object.keys(v).length) { const li = document.createElement("li"); li.textContent = "¿Volverían? Sí: " + (v.si || 0) + " · Tal vez: " + (v.tal_vez || 0) + " · No: " + (v.no || 0); ul.append(li); }
    caja.append(ul);
    (data.comentarios || []).forEach((c) => {
      const b = document.createElement("blockquote"); b.className = "border-l-4 border-brand-300 dark:border-brand-600 pl-3 mb-2";
      const t = document.createElement("p"); t.textContent = c.comentario;
      const q = document.createElement("p"); q.className = "text-xs text-brand-500 dark:text-brand-300"; q.textContent = c.codigo + " · " + c.quien + " · " + window.HoraCR.fechaHora(c.cambiado);
      b.append(t, q); caja.append(b);
    });
  });
  $("logistica-excel").addEventListener("click", () => {
    if (!logistica) return;
    window.TablaExcel.bajar("Metropolitano 2026 - logística.xlsx", tablasLogistica(logistica).map(([titulo, cabeza, cuerpo]) => ({ nombre: titulo, filas: [cabeza, ...cuerpo] })));
  });

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    const session = data.session;
    if (!session) { window.location.href = "login.html"; return; }
    yo = session.user.id;
    const { data: perfil } = await window.sb.from("profiles").select("is_admin").eq("id", session.user.id).maybeSingle();
    $("loading").classList.add("hidden");
    if (!perfil || !perfil.is_admin) { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    await cargar();
    setInterval(refrescarCifras, CADA);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refrescarCifras(); });
    await cargarCodigos();
    await cargarSinRecargo();
    cargarParqueo();
    cargarHospedaje();
    cargarLogistica();
    cargarEmbudo();
    estadoDrive();
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
