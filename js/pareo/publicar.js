/* ===== Pareo Integral — publicar un torneo en «Torneos en Pareo Integral» =====
 *
 * Quien organiza un torneo lo publica, sin cuenta, para que cualquiera lo
 * siga en torneos-pareo.html: todas las rondas, cada jugador con sus rivales
 * y la tabla de posiciones. La escritura va por la Edge Function
 * `pareo-publicar` (supabase/functions/pareo-publicar/), que guarda solo el
 * sha256 de la clave secreta que le devuelve a quien publica: esa clave queda
 * en el torneo (`t.publicado = { id, clave, hora }`) y es lo único que deja
 * ponerlo al día o quitarlo. Ver «Torneos en Pareo Integral: el espacio
 * público» en docs/decisiones/juegos-y-torneos.md.
 *
 * Como js/pareo/elo-nacional.js, no carga el cliente de Supabase: un fetch
 * liviano con la misma URL y la clave anónima (pública por diseño).
 *
 * `datosPublicos(t)` elige campo por campo lo que viaja: nombres, centros,
 * Elo, título, federación, categoría, rondas, resultados y partidas (PGN),
 * el anuncio, si recibe inscripciones y el resumen de cada jugador (su
 * puesto, sus puntos y su rendimiento, que usan el ranking y la ficha del
 * colegio). Nunca la fecha de nacimiento, el sexo, las firmas ni las notas
 * del árbitro. El ID FIDE viaja solo a la función, que NO lo guarda: guarda
 * una huella (`ident`) para reconocer al mismo jugador en otros torneos (ver
 * «Torneos en Pareo Integral: el mismo jugador en todos sus torneos»). La
 * función vuelve a limpiar lo que llega (no se le cree al navegador).
 */
(function (raiz) {
  "use strict";
  const URL_FUNCION = "https://bgtijpimpcokxatxxbki.supabase.co/functions/v1/pareo-publicar";
  const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJndGlqcGltcGNva3hhdHh4YmtpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5ODczMjksImV4cCI6MjEwNDU2MzMyOX0.h-AcAEQNaYMVo5UVtdWqUCTYgiSLFKDgXsn3lnbAhmQ";

  const persona = (j) => {
    const x = { id: j.id, nombre: j.nombre, institucion: j.institucion || "", elo: Number(j.elo) || 0, titulo: j.titulo || "", fed: j.fed || "", categoria: j.categoria || "",
      retiradoDespuesDe: j.retiradoDespuesDe == null ? null : j.retiradoDespuesDe };
    // Solo para la huella: la función lo cambia por `ident` y no lo guarda.
    if (/^[0-9]{1,12}$/.test(String(j.fideId || "").trim())) x.fideId = String(j.fideId).trim();
    if (Array.isArray(j.integrantes)) x.integrantes = j.integrantes.map(persona);
    return x;
  };
  const mesa = (m) => {
    const x = { b: m.b, n: m.n == null ? null : m.n, r: m.r || null };
    // En equipos, cada tablero con su resultado y su partida, si la hay (sin la marca interna de la cámara).
    if (Array.isArray(m.partidas)) x.partidas = m.partidas.map((p) => Object.assign({ r: (p && p.r) || null }, p && p.pgn ? { pgn: String(p.pgn) } : {}));
    if (m.alineacion) x.alineacion = { b: (m.alineacion.b || []).slice(), n: (m.alineacion.n || []).slice() };
    if (m.pgn) x.pgn = String(m.pgn);
    // La eliminación directa: el lugar en el cuadro y, si fue tablas, quién pasó y cómo.
    if (m.ko) { x.ko = true; x.slot = m.slot; if (m.pasa) { x.pasa = m.pasa; x.desempate = String(m.desempate || ""); } }
    // La doble eliminación (la llave, su fase y quién llegó a la final desde
    // perdedores) y el partido por el tercer puesto.
    if (m.ko && m.llave) { x.llave = m.llave; x.fase = m.fase; if (m.deP) x.deP = m.deP; }
    if (m.ko && m.tercer) x.tercer = true;
    return x;
  };

  // El ritmo (clásico, rápido, relámpago) leído del control de tiempo, con la
  // única copia de esa cuenta: la lista pública filtra por él en la base.
  const Ritmo = raiz.RitmoControl || (typeof require === "function" ? require("../ritmo-control.js") : null);
  const ritmoTipo = (t) => (Ritmo && Ritmo.deducir(t.ritmo || "", t.nombre || "")) || "";

  // El resumen de cada jugador tras las rondas completas: el puesto con los
  // desempates del torneo, los puntos, las partidas jugadas (ganadas, tablas,
  // perdidas) y, con Elo, el rendimiento y el ± Elo de FIDE. Lo calcula quien
  // publica con los mismos módulos que la clasificación; el ranking y la
  // ficha del colegio lo suman en la base. Solo torneos individuales.
  const modulo = (nombre, archivo) => raiz[nombre] || (typeof require === "function" ? require(archivo) : null);
  const PROVINCIAS = ["San José", "Alajuela", "Cartago", "Heredia", "Guanacaste", "Puntarenas", "Limón"];
  function resumenJugadores(t) {
    const T = modulo("PareoTorneo", "./torneo.js"), E = modulo("PareoEquipos", "./equipos.js"), V = modulo("PareoEvento", "./evento.js"), Elo = modulo("PareoElo", "./elo.js");
    if (!T || !E || !V || t.tipo === "equipos") return [];
    const k = V.rondasCompletas(t);
    if (!k) return [];
    const filas = V.aplicarDesempate(t, E.clasificacion(Object.assign({}, t, { rondas: t.rondas.slice(0, k) }), t.desempates));
    const elo = Elo ? Elo.calcular(t, k) : new Map();
    return filas.map((f) => {
      let g = 0, e = 0, p = 0;
      for (let r = 0; r < k; r++) {
        const s = T.situacion(t, r, f.id);
        if (s.tipo !== "partida") continue;
        if (s.codigo === "1") g++; else if (s.codigo === "=") e++; else if (s.codigo === "0") p++;
      }
      const x = elo.get(f.id) || {};
      return { id: f.id, puesto: f.puesto, puntos: f.puntos, rondas: k, g, e, p,
        pe: x.partidas || 0, rp: x.rp == null ? null : x.rp, cambio: x.cambio == null ? null : x.cambio };
    });
  }

  // Lo que viaja de la configuración de la inscripción: solo sus claves
  // conocidas (sin la configuración, nada: lo publicado queda como antes).
  const CLAVES_INSCRIPCION = ["cierre", "categorias", "ramaEnCategoria", "campos", "declaraciones", "notaFija", "idioma", "textos"];
  function configInscripcion(c) {
    const x = {};
    if (!c || typeof c !== "object") return x;
    for (const k of CLAVES_INSCRIPCION) if (c[k] !== undefined) x[k] = JSON.parse(JSON.stringify(c[k]));
    return x;
  }

  // `extra.codigoEvento`: el código del enlace en vivo del evento (vive en el
  // navegador, no en el torneo).
  function datosPublicos(t, extra) {
    const e = extra || {};
    // La ronda en revisión no viaja: se publica cuando quien organiza toca
    // «Publicar» (PareoTorneo.publico).
    t = modulo("PareoTorneo", "./torneo.js").publico(t);
    return {
      nombre: t.nombre || "", grupo: t.grupo || "", ciudad: t.ciudad || "", provincia: PROVINCIAS.includes(t.provincia) ? t.provincia : "", federacion: t.federacion || "",
      fechaInicio: t.fechaInicio || "", fechaFin: t.fechaFin || "", arbitro: t.arbitro || "", arbitroAdjunto: t.arbitroAdjunto || "", ritmo: t.ritmo || "", ritmoTipo: ritmoTipo(t), validoElo: t.validoElo || "",
      sistema: t.sistema, dobleVuelta: !!t.dobleVuelta, dobleEliminacion: t.sistema === "eliminacion" && !!t.dobleEliminacion, tercerPuesto: t.sistema === "eliminacion" && !t.dobleEliminacion && !!t.tercerPuesto, rondasTotales: t.sistema === "scheveningen" || t.sistema === "eliminacion" ? modulo("PareoTorneo", "./torneo.js").rondasDelTorneo(t) : t.rondasTotales, tipo: t.tipo, tableros: t.tableros,
      puntos: t.puntos, desempates: (t.desempates || []).slice(), mesaInicial: t.mesaInicial,
      // La sala (dónde está cada mesa, js/pareo/sala.js): para el plano del QR del gafete. La función la vuelve a limpiar.
      sala: t.sala ? { filas: t.sala.filas, porFila: t.sala.porFila, derecha: t.sala.derecha, zigzag: t.sala.zigzag, frente: t.sala.frente, fondo: t.sala.fondo, foto: t.sala.foto } : undefined,
      evento: t.evento ? { nombre: t.evento.nombre || "" } : null,
      jugadores: (t.jugadores || []).map(persona),
      numeracion: t.numeracion ? t.numeracion.slice() : null,
      rondas: (t.rondas || []).map((R) => ({ mesas: R.mesas.map(mesa), ausencias: Object.assign({}, R.ausencias || {}), inicio: R.inicio, fin: R.fin, emparejada: R.emparejada })),
      desempateCorte: t.desempateCorte ? { formato: t.desempateCorte.formato || "", orden: (t.desempateCorte.orden || []).slice() } : undefined,
      // El anuncio (un torneo que todavía no empieza) y la inscripción previa.
      anuncio: t.anuncio ? { hora: t.anuncio.hora || "", contacto: t.anuncio.contacto || "", texto: t.anuncio.texto || "" } : undefined,
      // Con la configuración del evento (`t.inscripcionEvento`, aparte de
      // `t.inscripcion` para que abrirla o cerrarla no la borre): el cierre
      // con hora, las categorías por año, los campos y los textos del
      // formulario de js/inscripcion-evento.js. La función la vuelve a limpiar.
      inscripcion: t.inscripcion ? Object.assign({ abierta: !!t.inscripcion.abierta, hasta: t.inscripcion.hasta || "" }, configInscripcion(t.inscripcionEvento)) : undefined,
      // Los códigos de los enlaces en vivo: un enlace que ya nadie transmite
      // lleva desde ellos al torneo publicado (js/pareo/ver.js).
      vivo: t.liveCodigo || undefined, codigoEvento: e.codigoEvento || undefined,
      // El código de las cámaras de Notara (ya va en el QR de cada mesa): con
      // él, la página del torneo lleva a «Partidas en vivo» (tablero-vivo.html).
      camaras: t.camaras && t.camaras.activo && t.camaras.codigo ? t.camaras.codigo : undefined,
      resumen: resumenJugadores(t),
    };
  }

  /* Nunca lanza: un problema de red o de la función vuelve como
     { ok: false, error } (error null si no hubo respuesta). */
  async function llamar(cuerpo) {
    let res;
    try {
      res = await fetch(URL_FUNCION, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + ANON, apikey: ANON },
        body: JSON.stringify(cuerpo),
      });
    } catch (e) {
      return { ok: false, error: null };
    }
    let datos;
    try { datos = await res.json(); } catch (e) { return { ok: false, error: null }; }
    return datos && typeof datos === "object" ? datos : { ok: false, error: null };
  }

  // `extra.organizador`: { id, clave } de la organización de este navegador
  // (guardarOrganizador): el torneo queda a su nombre.
  const conOrganizador = (cuerpo, extra) => (extra && extra.organizador && extra.organizador.id
    ? Object.assign(cuerpo, { organizador: { id: extra.organizador.id, clave: extra.organizador.clave } }) : cuerpo);
  // Los enlaces de los árbitros adjuntos viajan aparte del torneo (no son
  // públicos): la función los guarda en pareo_adjuntos para que cada adjunto
  // anote con su código aunque esta pestaña esté cerrada.
  const listaAdjuntos = (t) => (t.adjuntos || []).map((a) => ({ codigo: a.codigo, rango: a.rango, nombre: a.nombre || "", activo: !!a.activo }));
  const crear = (t, extra) => llamar(conOrganizador({ accion: "crear", torneo: datosPublicos(t, extra), adjuntos: listaAdjuntos(t) }, extra));
  const actualizar = (t, extra) => llamar(conOrganizador({ accion: "actualizar", id: t.publicado.id, clave: t.publicado.clave, torneo: datosPublicos(t, extra), adjuntos: listaAdjuntos(t) }, extra));
  // La organización: { nombre, logo } nueva, o con { id, clave } para
  // cambiarla. `logo` en null la quita; sin `logo`, se queda la que tenía.
  // `correo` en "" lo quita; un correo nuevo va con su `consentimiento`.
  const guardarOrganizador = (o) => {
    const cuerpo = { accion: "organizador", nombre: o.nombre };
    if (o.id) Object.assign(cuerpo, { id: o.id, clave: o.clave });
    if (o.logo !== undefined) cuerpo.logo = o.logo;
    if (o.correo !== undefined) Object.assign(cuerpo, { correo: o.correo, consentimiento: !!o.consentimiento });
    return llamar(cuerpo);
  };
  // Lo que la organización ve de sí misma: el sello, su correo (tapado) y si
  // pidió el sello. Confirmar el correo, recuperarla y pedir el sello.
  const estadoOrganizador = (o) => llamar({ accion: "organizador_estado", id: o.id, clave: o.clave });
  const confirmarCorreo = (id, token) => llamar({ accion: "confirmar_correo", id, token });
  const recuperarOrganizador = (correo) => llamar({ accion: "recuperar", correo });
  const recuperarConfirmar = (id, token) => llamar({ accion: "recuperar_confirmar", id, token });
  const pedirSello = (o, datos) => llamar(Object.assign({ accion: "pedir_sello", id: o.id, clave: o.clave, consentimiento: true }, datos));
  // «Reportar este torneo» (la página pública, sin clave).
  const reportar = (id, motivo, detalle) => llamar({ accion: "reportar", id, motivo, detalle: detalle || "" });
  const borrar = (p) => llamar({ accion: "borrar", id: p.id, clave: p.clave });
  // La inscripción previa: mandarla (la página pública, sin clave), leerlas
  // y marcarlas (quien organiza, con la clave de su torneo), con un
  // comentario que le llega por correo a quien inscribió si dejó un correo.
  const inscribir = (id, inscripcion) => llamar({ accion: "inscribir", id, inscripcion, consentimiento: true });
  const inscripciones = (p) => llamar({ accion: "inscripciones", id: p.id, clave: p.clave });
  const marcar = (p, ids, estado, comentario, correo) => llamar(Object.assign({ accion: "marcar", id: p.id, clave: p.clave, ids, estado, comentario: comentario || "" }, correo ? { correo } : {}));
  // Seguir a un jugador por correo (la página pública, sin cuenta): pedirlo,
  // confirmarlo y darse de baja con los enlaces que llegan por correo.
  const seguirCorreo = (nombre, ident, correo) => llamar({ accion: "seguir_correo", nombre, ident: ident || "", correo, consentimiento: true });
  const seguirConfirmar = (id, token) => llamar({ accion: "seguir_confirmar", id, token });
  const seguirBaja = (id, token) => llamar({ accion: "seguir_baja", id, token });
  // Los mismos avisos en este aparato (push): la llave pública del sitio, y
  // seguir o dejar de seguir con la suscripción que da el navegador.
  const pushLlave = () => llamar({ accion: "push_llave" });
  const seguirPush = (nombre, ident, suscripcion) => llamar({ accion: "seguir_push", nombre, ident: ident || "", suscripcion });
  const seguirPushBaja = (nombre, ident, suscripcion) => llamar({ accion: "seguir_push_baja", nombre, ident: ident || "", suscripcion });
  // Los árbitros adjuntos (ver «Pareo Integral: lo que anotan los adjuntos
  // queda en la base»). El principal, con la clave: su lista de enlaces, lo
  // que mandaron y borrar lo que ya pasó a su torneo.
  const adjuntos = (t) => llamar({ accion: "adjuntos", id: t.publicado.id, clave: t.publicado.clave, adjuntos: listaAdjuntos(t) });
  // `mesa: true`: este Pareo entiende las filas de la Mesa del árbitro (sin
  // código, con asignacion_id). Sin eso, la función ni las da ni las deja
  // borrar: un Pareo viejo las borraba sin anotarlas.
  const cola = (p) => llamar({ accion: "cola", id: p.id, clave: p.clave, mesa: true, partidas: true });
  const colaBorrar = (p, hasta) => llamar({ accion: "cola_borrar", id: p.id, clave: p.clave, hasta, mesa: true, partidas: true });
  // El adjunto, con el código de su enlace: entrar y anotar.
  const entrarAdjunto = (codigo) => llamar({ accion: "adjunto_entrar", codigo });
  const anotarAdjunto = (codigo, evento, ronda, datos) => llamar({ accion: "adjunto_anotar", codigo, evento, ronda, datos });
  // Mandar un resultado o una incidencia desde el celular del adjunto: primero
  // a la base (queda guardado aunque el principal no esté conectado) y un
  // toque por el canal para que lo lea ya; si la base no lo toma (sin
  // internet hacia la función, un torneo sin publicar, un Pareo viejo del
  // principal que todavía no mandó la lista), por el canal en vivo como
  // antes. Devuelve "base" o "canal". Lo que la base rechaza por una regla
  // (otra ronda, una mesa que no es suya, el enlace apagado) no se manda.
  const RECHAZOS = new Set(["ronda", "mesa", "apagado", "forma"]);
  // `ronda`: la que el adjunto tiene en pantalla (sin ella, solo el canal).
  async function mandarAdjunto(canal, codigo, evento, ronda, payload) {
    const datos = Object.assign({}, payload);
    delete datos.ronda;
    const r = ronda > 0 ? await anotarAdjunto(codigo, evento, ronda, datos) : { ok: false };
    if (r.ok) { canal.send({ type: "broadcast", event: "cola", payload: {} }); return "base"; }
    if (RECHAZOS.has(r.motivo)) return { rechazo: r.motivo, error: r.error || "" };
    canal.send({ type: "broadcast", event: evento, payload });
    return "canal";
  }
  // La dirección pública de un torneo publicado (desde la página que llama).
  const enlace = (id) => new URL("torneos-pareo.html#t=" + encodeURIComponent(id), location.href).href;

  const api = { datosPublicos, crear, actualizar, guardarOrganizador, estadoOrganizador, confirmarCorreo, recuperarOrganizador, recuperarConfirmar, pedirSello, reportar, borrar, inscribir, inscripciones, marcar, seguirCorreo, seguirConfirmar, seguirBaja, pushLlave, seguirPush, seguirPushBaja, enlace, adjuntos, cola, colaBorrar, entrarAdjunto, anotarAdjunto, mandarAdjunto, URL_FUNCION };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.PareoPublicar = api;
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */
