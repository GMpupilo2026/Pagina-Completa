/* ===== Pareo Integral — el evento de los JDE: acta, informe y clasificados =====
 *
 * Un «evento» es lo que se arma de una sola vez desde la inscripción de los
 * JDE con la configuración de los JDE: todos los torneos de una etapa en un
 * lugar («JDE 2026 · Etapa Regional · DRE Alajuela»). Cada torneo guarda una
 * copia de su evento (`evento`: id, nombre, jde, fecha y las decisiones que
 * tomó el árbitro en la sugerencia), así que los papeles se arman con lo que
 * hay en el navegador, aunque se pidan días después:
 *
 *   - el acta del congresillo técnico (art. 33 y 34 de la normativa: lo que
 *     se acuerda «debe quedar necesariamente por escrito en un Acta
 *     Oficial»), con las decisiones y el orden de tableros de cada equipo;
 *   - el informe oficial de participación y resultados, que la normativa
 *     pide remitir a la Comisión Ejecutiva;
 *   - los clasificados a la etapa siguiente (art. 66.1), y su lista en el
 *     mismo formato de la inscripción, para subirla en la etapa siguiente.
 *
 * Funciones puras, sin DOM: arman el «documento neutral» de js/reporte-pdf.js
 * y las filas del Excel; las usa js/pareo/pagina.js y las prueba
 * herramientas/verificar-pareo-evento.js. Los papeles van en español: son
 * documentos oficiales del MEP.
 */
(function (raiz) {
  "use strict";

  const enNode = typeof module !== "undefined" && module.exports;
  const T = enNode ? require("./torneo.js") : raiz.PareoTorneo;
  const E = enNode ? require("./equipos.js") : raiz.PareoEquipos;
  const G = enNode ? require("./grupos.js") : raiz.PareoGrupos;
  const P = enNode ? require("./premios.js") : raiz.PareoPremios;

  const SIGUIENTE = { institucional: "regional", regional: "interregional", interregional: "nacional" };
  const NOMBRE_ETAPA = { institucional: "Institucional", regional: "Regional", interregional: "Interregional", nacional: "Nacional" };

  // Cuántos clasifican de cada torneo a la etapa siguiente (art. 66.1):
  // de la Institucional, dos (f y g); de la Regional, tres si la
  // interregional cruza dos Direcciones Regionales y dos si cruza tres (i y
  // j); de la Interregional, el primero (k).
  function cupo(jde) {
    if (!jde) return 0;
    if (jde.etapa === "institucional") return 2;
    if (jde.etapa === "interregional") return 1;
    if (jde.etapa === "regional") {
      const inter = G.JDE_INTERREGIONALES.find((x) => x.regiones.includes(jde.lugar));
      return inter && inter.regiones.length >= 3 ? 2 : 3;
    }
    return 0;
  }

  const rondasCompletas = (t) => {
    let k = 0;
    while (k < t.rondas.length && T.rondaCompleta(t.rondas[k])) k++;
    return k;
  };
  const totalRondas = (t) => T.rondasDelTorneo(t);
  const terminado = (t) => t.jugadores.length > 1 && rondasCompletas(t) >= totalRondas(t);
  const clasificacionDe = (t) => (t.ordenOficial ? conOrdenOficial(t) : aplicarDesempate(t, E.clasificacion(Object.assign({}, t, { rondas: t.rondas.slice(0, rondasCompletas(t)) }), t.desempates)));

  // Un torneo dirigido en otro programa y leído de chess-results (el Acta e
  // informe arbitral JDE, js/acta-jde.js) trae su orden oficial,
  // `t.ordenOficial` = { id: puesto }: ese es el que firmó el árbitro y el
  // que va al informe, no uno recalculado acá. Sin desempates en las
  // columnas, porque los números serían los de acá y no los de ese orden.
  function conOrdenOficial(t) {
    const base = E.clasificacion(Object.assign({}, t, { rondas: t.rondas.slice(0, rondasCompletas(t)) }), []);
    const p = t.ordenOficial;
    const con = base.filter((f) => p[f.id] != null).sort((a, b) => p[a.id] - p[b.id]).map((f) => Object.assign({}, f, { puesto: p[f.id] }));
    return con.concat(base.filter((f) => p[f.id] == null));
  }

  // El desempate rápido que jugó el árbitro (un blitz, un Armagedón) para
  // un empate que los desempates no resolvieron: `t.desempateCorte` = {
  // formato, orden: [ids] }. Ordena a esos jugadores, y solo si siguen
  // empatados entre ellos (si una ronda corregida deshizo el empate, el
  // desempate ya no aplica y se ignora).
  function aplicarDesempate(t, filas) {
    const d = t.desempateCorte;
    if (!d || !Array.isArray(d.orden) || d.orden.length < 2) return filas;
    const pos = filas.map((f, i) => (d.orden.includes(f.id) ? i : -1)).filter((i) => i >= 0);
    if (pos.length !== d.orden.length || new Set(pos.map((i) => filas[i].puesto)).size !== 1) return filas;
    const base = filas[pos[0]].puesto;
    const copia = filas.slice();
    d.orden.forEach((id, k) => { copia[pos[k]] = Object.assign({}, filas.find((f) => f.id === id), { puesto: base + k, porDesempate: true }); });
    return copia;
  }

  // El desempate jugado en Pareo Integral (en vez de anotarlo después):
  // `t.desempateCorte` = { formato, vivo: true, partidas: [{ b, n, r, grupo,
  // intento, arm }], orden }. Cada grupo de empatados juega primero un todos
  // contra todos rápido (dos partidas con los colores cambiados si son dos);
  // si siguen empatados, dos juegan un Armagedón (las tablas las gana el de
  // negras: siempre hay ganador) y tres o más vuelven a jugar entre ellos. Si
  // el todos contra todos separa a algunos, los que quedan empatados juegan
  // el suyo. Muta `d`: agrega las partidas que tocan y, cuando ya no queda
  // nadie empatado, pone `d.orden`. Devuelve el orden (o null mientras falte).
  function resolverDesempate(d, empatados) {
    if (!d || !Array.isArray(empatados) || empatados.length < 2) return null;
    d.partidas = Array.isArray(d.partidas) ? d.partidas : [];
    const clave = (ids) => ids.slice().sort().join("|");
    let falta = false;
    const usados = new Set();
    const ordenar = (ids, intento) => {
      const grupo = clave(ids);
      usados.add(grupo + "#" + intento);
      let P = d.partidas.filter((p) => p.grupo === grupo && p.intento === intento);
      if (!P.length) {
        if (intento > 0 && ids.length === 2) {
          d.partidas.push({ b: ids[0], n: ids[1], r: null, grupo, intento, arm: true });
        } else if (ids.length === 2) {
          d.partidas.push({ b: ids[0], n: ids[1], r: null, grupo, intento }, { b: ids[1], n: ids[0], r: null, grupo, intento });
        } else {
          const n = ids.length % 2 ? ids.length + 1 : ids.length;
          for (let r = 1; r < n; r++) for (const [a, b] of T.berger(n, r)) {
            if (ids[a - 1] !== undefined && ids[b - 1] !== undefined) d.partidas.push({ b: ids[a - 1], n: ids[b - 1], r: null, grupo, intento });
          }
        }
        falta = true;
        return ids.slice();
      }
      if (P.some((p) => !p.r)) { falta = true; return ids.slice(); }
      const pts = new Map(ids.map((id) => [id, 0]));
      for (const p of P) {
        // En el Armagedón las tablas las gana el de negras.
        const r = p.arm && p.r === "=" ? "0-1" : p.r;
        if (r === "1-0") pts.set(p.b, pts.get(p.b) + 1);
        else if (r === "0-1") pts.set(p.n, pts.get(p.n) + 1);
        else { pts.set(p.b, pts.get(p.b) + 0.5); pts.set(p.n, pts.get(p.n) + 0.5); }
      }
      const porPuntos = ids.slice().sort((a, b) => pts.get(b) - pts.get(a) || ids.indexOf(a) - ids.indexOf(b));
      const out = [];
      for (let i = 0; i < porPuntos.length;) {
        let j = i;
        while (j < porPuntos.length && pts.get(porPuntos[j]) === pts.get(porPuntos[i])) j++;
        const g = porPuntos.slice(i, j);
        if (g.length === 1) out.push(g[0]);
        else if (g.length === ids.length) out.push(...ordenar(ids, intento + 1));
        else out.push(...ordenar(g, 0));
        i = j;
      }
      return out;
    };
    const orden = ordenar(empatados.slice(), 0);
    // Lo que quedó suelto (una partida corregida cambió quién seguía
    // empatado) ya no se juega.
    d.partidas = d.partidas.filter((p) => usados.has(p.grupo + "#" + p.intento));
    d.orden = falta ? null : orden;
    return d.orden;
  }

  // Quiénes están empatados en el último lugar que clasifica (para armar el
  // desempate), o [] si no hay empate en el corte.
  function empatadosEnCorte(t, n) {
    if (!rondasCompletas(t) || !n) return [];
    const filas = clasificacionDe(t);
    if (filas.length <= n || filas[n].puesto !== filas[n - 1].puesto) return [];
    return filas.filter((f) => f.puesto === filas[n - 1].puesto).map((f) => f.id);
  }
  const participante = (t, id) => t.jugadores.find((j) => j.id === id);
  const puntosTexto = (x) => {
    const n = Math.floor(x), m = x - n;
    return (n || !m ? String(n) : "") + (Math.abs(m - 0.5) < 1e-9 ? "½" : "");
  };

  // Los que clasifican de un torneo: los primeros `cupo` de la clasificación
  // (con las rondas completas), y si en el último lugar que clasifica hay un
  // empate que los desempates no resolvieron, se avisa: lo decide el árbitro
  // (un desempate rápido o un sorteo), nunca el orden de la lista.
  function clasificados(t, n) {
    // La «Categoría Amistoso» (los que se quedaron sin rivales) no clasifica.
    if (t.amistoso) n = 0;
    // Sin ninguna ronda completa no hay clasificación: todos estarían
    // «empatados» en cero.
    const filas = rondasCompletas(t) ? clasificacionDe(t) : [];
    const dentro = filas.slice(0, n);
    const ultimo = dentro[dentro.length - 1];
    const empate = !!ultimo && filas.length > n && filas[n].puesto === ultimo.puesto;
    return { filas: dentro, empate, terminado: terminado(t), rondas: rondasCompletas(t), total: totalRondas(t) };
  }

  const fechaTexto = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
    return m ? Number(m[3]) + " de " + meses[Number(m[2]) - 1] + " de " + m[1] : "";
  };
  const sistemaTexto = (t) => (t.sistema === "simultanea" ? "simultánea" : t.sistema === "todos" ? "todos contra todos" : t.sistema === "scheveningen" ? "Scheveningen" : t.sistema === "eliminacion" ? (t.dobleEliminacion ? "doble eliminación" : "eliminación directa") : t.sistema === "keizer" ? "Keizer de " + (Number(t.rondasTotales) || 0) + " rondas" : "suizo de " + (Number(t.rondasTotales) || 0) + " rondas");
  // Para las tablas, más corto: en una columna angosta lo largo se corta.
  const sistemaCorto = (t) => (t.sistema === "simultanea" ? "Simultánea" : t.sistema === "todos" ? "Todos c. todos" : t.sistema === "scheveningen" ? "Scheveningen" : t.sistema === "eliminacion" ? (t.dobleEliminacion ? "doble eliminación" : "eliminación directa") : t.sistema === "keizer" ? "Keizer, " + (Number(t.rondasTotales) || 0) + " rondas" : "Suizo, " + (Number(t.rondasTotales) || 0) + " rondas");
  const nombreTorneo = (t) => t.grupo || t.nombre;
  const linea = (s) => "______________________________   " + s;

  // ---------- La configuración de un torneo, para el acta ----------
  // Lo que fija «Aplicar la configuración de los JDE» y que después solo se
  // cambia con un motivo (js/pareo/pagina.js): `t.cambiosConfig` = [{ hora,
  // motivo, antes }], con lo que había antes de cada cambio.
  function configuracionDe(t) {
    return { ritmo: t.ritmo || "", sistema: t.sistema, rondasTotales: t.rondasTotales, puntos: Object.assign({}, t.puntos), desempates: (t.desempates || []).slice() };
  }
  function textoConfiguracion(c) {
    const p = c.puntos || {};
    return [c.ritmo ? "ritmo " + c.ritmo : "sin ritmo", c.sistema === "simultanea" ? "simultánea" : c.sistema === "todos" ? "todos contra todos" : c.sistema === "scheveningen" ? "Scheveningen" : c.sistema === "eliminacion" ? (c.dobleEliminacion ? "doble eliminación" : "eliminación directa") : c.sistema === "keizer" ? "Keizer de " + (Number(c.rondasTotales) || 0) + " rondas" : "suizo de " + (Number(c.rondasTotales) || 0) + " rondas",
      "puntos " + [p.victoria, p.tablas, p.derrota].map(puntosTexto).join(" · ") + ", bye " + puntosTexto(p.bye || 0),
      "desempates " + ((c.desempates || []).join(", ") || "ninguno")].join("; ");
  }
  function cambiosDeConfiguracion(torneos) {
    return torneos.flatMap((t) => (t.cambiosConfig || []).map((x, i, l) => nombreTorneo(t) + ", a las " + horaTexto(x.hora) + ": «" + x.motivo + "». Antes: " +
      textoConfiguracion(x.antes) + ". Después: " + textoConfiguracion(i + 1 < l.length ? l[i + 1].antes : configuracionDe(t)) + "."));
  }

  // ---------- El acta del congresillo ----------
  // Quién firma el acta, en ese orden.
  const CARGOS_FIRMA = { principal: "Árbitro principal", comite: "Representante del Comité Organizador", delegado: "Representante de las delegaciones" };
  const deBase64 = (b64) => (typeof atob === "function"
    ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    : Uint8Array.from(Buffer.from(b64, "base64")));

  function acta(evento, torneos) {
    const d = (evento && evento.decisiones) || {};
    const primero = torneos[0] || {};
    const b = [];
    b.push({ tipo: "parrafo", texto: [
      "Fecha: " + (fechaTexto(primero.fechaInicio) || fechaTexto(evento.creado)),
      primero.ciudad ? "Sede: " + primero.ciudad : "",
      primero.arbitro ? "Árbitro principal: " + primero.arbitro : "",
      primero.arbitroAdjunto ? "Árbitro adjunto: " + primero.arbitroAdjunto : "",
    ].filter(Boolean).join(" · ") });
    b.push({ tipo: "parrafo", texto: "En el congresillo técnico de Ajedrez se acordó lo siguiente, según la Normativa de los Juegos Deportivos Estudiantiles " + (evento.jde ? evento.jde.anio : "") + "." });

    b.push({ tipo: "titulo", texto: "1. Torneos" });
    // El ritmo suele ser el mismo en todos: va una vez, no en una columna
    // (en la tabla se cortaba).
    const ritmos = [...new Set(torneos.map((t) => t.ritmo || "").filter(Boolean))];
    if (ritmos.length) b.push({ tipo: "parrafo", texto: "Ritmo de juego: " + ritmos.join("; ") + "." });
    b.push({ tipo: "tabla", encabezados: ["Torneo", "Particip.", "Sistema", "Desempates"], anchos: [3.4, 1, 1.6, 2],
      filas: torneos.map((t) => [nombreTorneo(t), String(t.jugadores.length) + (E.esDeEquipos(t) ? " eq." : ""), sistemaCorto(t), (t.desempates || []).join(" ")]) });

    const seccion = (titulo, items, vacio) => {
      b.push({ tipo: "titulo", texto: titulo });
      if (items.length) b.push({ tipo: "lista", items });
      else b.push({ tipo: "nota", texto: vacio });
    };
    let n = 1;
    seccion((++n) + ". Inscripciones repetidas", (d.repetidos || []).map((x) => x.nombre + " (" + x.institucion + "): aparece " + x.veces + " veces en la inscripción; se dejó una sola."), "No hubo.");
    seccion((++n) + ". Inscritos en más de una modalidad (art. 66.1.h)", (d.dosModalidades || []).map((x) => x.nombre + " (" + x.institucion + "): " + x.inscripciones + ". " + (x.queda ? "Queda en " + x.queda + "." : "Sin decidir: queda en las dos.")), "No hubo.");
    seccion((++n) + ". Mujeres de equipos que pasan al abierto (art. 66.1.g)", (d.pase || []).map((x) => x.institucion + ", categoría " + x.categoria + ": " + x.nombres + "."), "No hubo.");
    seccion((++n) + ". Descartados por los topes por centro (art. 66.1.f y g)", (d.descartados || []).map((x) => x.nombre + " (" + x.institucion + ", " + x.grupo + ")."), "No hubo.");
    seccion((++n) + ". Equipos con menos de 3 (art. 66.1.g)", (d.cortos || []).map((x) => x.institucion + ", " + x.grupo + ": " + x.cuantos + " (" + x.nombres + ")."), "No hubo.");
    seccion((++n) + ". Categoría según el año de nacimiento (art. 17 y 18)", (d.categorias || []), "Todos en la categoría de su año de nacimiento.");
    if ((d.variosOrigenes || []).length) seccion((++n) + ". Inscritos en más de una Dirección Regional", d.variosOrigenes.map((x) => x.nombre + " (" + x.institucion + "): viene en " + x.origenes + "."), "");
    if ((d.hombresEnMujeres || []).length) seccion((++n) + ". Anotados como hombres en un torneo de mujeres", d.hombresEnMujeres, "");

    // Lo que se cambió después de crear los torneos (en el congresillo):
    // cada torneo guarda lo suyo.
    const movimientos = torneos.flatMap((t) => (t.movimientos || []).map((x) => x.nombre + " (" + (x.institucion || "—") + "): de " + x.desde + " a " + nombreTorneo(t) + "."));
    if (movimientos.length) seccion((++n) + ". Cambios de torneo", movimientos, "");
    const reemplazos = torneos.flatMap((t) => (t.reemplazos || []).map((x) => x.equipo + ", " + nombreTorneo(t) + ": sale " + x.sale + " y entra " + x.entra + "."));
    if (reemplazos.length) seccion((++n) + ". Reemplazos en los equipos", reemplazos, "");
    const bajas = torneos.flatMap((t) => (t.bajasEquipo || []).map((x) => x.equipo + ", " + nombreTorneo(t) + ": sale " + x.nombre + " (no se presentó)."));
    if (bajas.length) seccion((++n) + ". Bajas en los equipos", bajas, "");
    const ausentes = torneos.flatMap((t) => (t.noSePresentaron || []).map((x) => x + " (" + nombreTorneo(t) + ")."));
    if (ausentes.length) seccion((++n) + ". No se presentaron a la ronda 1", ausentes, "");
    const comparacion = d.comparacion || { noClasificaron: [], faltan: [] };
    if (comparacion.noClasificaron.length || comparacion.faltan.length) {
      seccion((++n) + ". Inscritos que no venían en los clasificados de la etapa anterior", comparacion.noClasificaron.map((x) => x + "."), "No hubo.");
      seccion((++n) + ". Clasificados de la etapa anterior que no vienen en la inscripción", comparacion.faltan.map((x) => x + "."), "No hubo.");
    }

    const deEquipos = torneos.filter((t) => E.esDeEquipos(t));
    if (deEquipos.length) {
      b.push({ tipo: "titulo", texto: (++n) + ". Orden de tableros (art. 66.2.h)" });
      // Un párrafo por equipo, con los nombres enteros: en una tabla de
      // seis columnas se cortaban.
      for (const t of deEquipos) {
        b.push({ tipo: "subtitulo", texto: nombreTorneo(t) });
        b.push({ tipo: "lista", items: T.ordenInicial(t).map((id) => {
          const e = participante(t, id);
          return e.nombre + ": " + e.integrantes.map((j, k) => (k < E.TABLEROS ? "Tablero " + (k + 1) : "Suplente") + ": " + j.nombre).join(" · ");
        }) });
      }
    }

    // Los sorteos hechos en el congresillo (en el proyector o con el botón):
    // los números de salida o el color del n.º 1 en la ronda 1, con la hora.
    const sorteos = torneos.filter((t) => t.sorteo && t.sorteo.hora).map((t) => {
      const x = t.sorteo;
      const nombre = (id) => (participante(t, id) || {}).nombre || "?";
      if (x.tipo === "color") return nombreTorneo(t) + ", a las " + horaTexto(x.hora) + ": el n.º 1 (" + nombre(T.ordenInicial(t)[0]) + ") empieza con " + (x.color === "b" ? "negras" : "blancas") + " en la ronda 1.";
      return nombreTorneo(t) + ", a las " + horaTexto(x.hora) + ": " + (x.orden || []).map((id, i) => (i + 1) + ". " + nombre(id)).join(", ") + ".";
    });
    if (sorteos.length) seccion((++n) + ". Sorteos", sorteos, "");

    const cambios = cambiosDeConfiguracion(torneos);
    if (cambios.length) seccion((++n) + ". Cambios a la configuración de los JDE", cambios, "");

    const tardios = torneos.flatMap((t) => (t.tardios || []).map((x) => x.nombre + " (" + (x.institucion || "—") + "), " + nombreTorneo(t) + ": entró en la ronda " + x.ronda + "." + (x.aviso ? " " + x.aviso : "")));
    if (tardios.length) seccion((++n) + ". Inscripciones el día del torneo", tardios, "");

    // Las firmas: la que se hizo en la pantalla (evento.firmas) va como
    // imagen, con el nombre y la hora; si no, la línea para firmar a mano.
    b.push({ tipo: "titulo", texto: "Firmas" });
    const fotos = [];
    for (const [cargo, etiqueta] of Object.entries(CARGOS_FIRMA)) {
      const suyas = (evento.firmas || []).filter((f) => f.cargo === cargo && f.jpeg);
      if (!suyas.length) {
        b.push({ tipo: "parrafo", texto: linea(etiqueta + (cargo === "principal" && primero.arbitro ? ": " + primero.arbitro : "")) });
        continue;
      }
      for (const f of suyas) {
        const foto = { jpeg: deBase64(f.jpeg), ancho: f.ancho, alto: f.alto };
        fotos.push(foto);
        b.push({ tipo: "foto", foto, anchoMax: 180, pie: etiqueta + ": " + f.nombre + (f.hora ? " · firmó a las " + horaTexto(f.hora) : "") });
      }
    }
    return { titulo: "Acta del congresillo técnico — Ajedrez", subtitulo: evento.nombre, pie: "Pareo Integral · ajedrez-integral.com", bloques: b, fotos };
  }

  // ---------- La tabla cruzada ----------
  // Una casilla: el número del rival, el color y el resultado. La misma en
  // la ficha Tabla cruzada, en su PDF y en el informe oficial. `letra` trae
  // el color en el idioma ({ w, b, bye }); `ascii`, para el PDF: WinAnsi no
  // tiene el signo menos «−» ni la raya «—», y se perderían sin avisar (el
  // «½» sí lo tiene).
  function celdaCruzada(t, r, id, num, letra, ascii) {
    const s = T.situacion(t, r, id);
    if (s.tipo === "bye") return letra.bye + " " + puntosTexto(s.puntos);
    if (s.tipo === "ausente") return (s.codigo === "Z" ? (ascii ? "-" : "—") : letra.bye) + (s.puntos ? " " + puntosTexto(s.puntos) : "");
    if (s.tipo === "pendiente") return num.get(s.rival) + letra[s.color] + " *";
    const sim = s.codigo === "=" ? "½" : s.codigo === "-" && !ascii ? "−" : s.codigo;
    return num.get(s.rival) + letra[s.color] + " " + sim;
  }
  const LETRA_ES = { w: "b", b: "n", bye: "Libre" };

  // ---------- Ausencias e incomparecencias ----------
  // Ronda por ronda, quién faltó: el que perdió por incomparecencia en su
  // mesa («+-», «-+», «--»), el que el árbitro marcó «no viene» antes de
  // emparejar (Z) y el que pidió bye (H o F: avisó). Si justificó lo anota
  // el árbitro en la ficha Archivos (`t.justificaciones`, por «ronda|id»:
  // true o false); sin anotar, el que avisó cuenta como justificado y los
  // demás quedan «sin decidir». En todos contra todos, quien no se presentó
  // a la ronda 1 se sacó del torneo: queda solo su nombre (noSePresentaron).
  const TIPO_AUSENCIA = { incomparecencia: "Perdió por incomparecencia", noViene: "No se presentó", sinAcreditar: "No se acreditó", bye: "Pidió bye (avisó)", sacado: "No se presentó (sacado)" };
  function ausenciasDe(t) {
    const just = t.justificaciones || {};
    const out = [];
    const agregar = (r, id, tipo, nombre, institucion) => {
      const clave = r + "|" + id;
      const p = participante(t, id) || {};
      const anotada = Object.prototype.hasOwnProperty.call(just, clave);
      out.push({ ronda: r + 1, id, clave, tipo, nombre: nombre || p.nombre || "?", institucion: institucion != null ? institucion : p.institucion || "",
        justificada: anotada ? !!just[clave] : tipo === "bye" ? true : null, anotada,
        // Quedó fuera por esa incomparecencia (js/pareo/torneo.js) o el árbitro lo devolvió.
        fuera: tipo === "incomparecencia" && p.retiroAuto === r + 1 && p.retiradoDespuesDe === r + 1,
        volvio: tipo === "incomparecencia" && p.vuelveTras === r });
    };
    const enLista = new Set(t.jugadores.map((j) => j.nombre));
    (t.noSePresentaron || []).filter((n) => !enLista.has(n)).forEach((n) => agregar(0, "nombre:" + n, "sacado", n, ""));
    t.rondas.forEach((R, r) => {
      for (const m of R.mesas) {
        if (m.n == null) continue;
        if (m.r === "-+" || m.r === "--") agregar(r, m.b, "incomparecencia");
        if (m.r === "+-" || m.r === "--") agregar(r, m.n, "incomparecencia");
      }
      const sinAcreditar = new Set(R.sinAcreditar || []);
      for (const [id, a] of Object.entries(R.ausencias || {})) agregar(r, id, a !== "Z" ? "bye" : sinAcreditar.has(id) ? "sinAcreditar" : "noViene");
    });
    return out;
  }
  const justificadaTexto = (x) => (x.justificada === true ? "Sí" : x.justificada === false ? "No" : "Sin decidir");

  const numTexto = (x) => (x == null || Number.isNaN(Number(x)) ? "" : String(Math.round(Number(x) * 100) / 100).replace(".", ","));

  // ---------- El informe oficial de participación y resultados ----------
  function informe(evento, torneos) {
    const n = cupo(evento.jde);
    const siguiente = evento.jde ? NOMBRE_ETAPA[SIGUIENTE[evento.jde.etapa]] : "";
    const primero = torneos[0] || {};
    const b = [];
    b.push({ tipo: "parrafo", texto: [
      "Fecha: " + (fechaTexto(primero.fechaInicio) || fechaTexto(evento.creado)),
      primero.ciudad ? "Sede: " + primero.ciudad : "",
      primero.arbitro ? "Árbitro principal: " + primero.arbitro : "",
    ].filter(Boolean).join(" · ") });

    // La participación: cuántos estudiantes de cada centro, en total.
    const porCentro = new Map();
    let estudiantes = 0;
    for (const t of torneos) {
      const personas = E.esDeEquipos(t) ? t.jugadores.flatMap((e) => e.integrantes) : t.jugadores;
      for (const p of personas) {
        estudiantes++;
        const c = String(p.institucion || "—").trim();
        porCentro.set(c, (porCentro.get(c) || 0) + 1);
      }
    }
    b.push({ tipo: "titulo", texto: "Participación" });
    b.push({ tipo: "parrafo", texto: torneos.length + " torneos, " + estudiantes + " participaciones de estudiantes de " + porCentro.size + " centros educativos." });
    b.push({ tipo: "tabla", encabezados: ["Centro educativo", "Estudiantes"], anchos: [4, 1],
      filas: [...porCentro.entries()].sort((a, c) => c[1] - a[1] || a[0].localeCompare(c[0], "es")).map(([c, k]) => [c, String(k)]) });

    b.push({ tipo: "titulo", texto: "Resultados" + (siguiente && n ? " y clasificados a la Etapa " + siguiente : "") });
    for (const t of torneos) {
      const cl = clasificados(t, Math.max(n, 3));
      b.push({ tipo: "subtitulo", texto: nombreTorneo(t) });
      b.push({ tipo: "nota", texto: sistemaTexto(t) + " · " + t.jugadores.length + (E.esDeEquipos(t) ? " equipos" : " jugadores") + " · " +
        (cl.terminado ? "terminado" : "provisional: " + cl.rondas + " de " + cl.total + " rondas") });
      if (!cl.filas.length) { b.push({ tipo: "nota", texto: "Sin rondas jugadas." }); continue; }
      // La clasificación entera, con sus desempates (no solo los que clasifican).
      const todas = clasificacionDe(t);
      const des = t.desempates || [];
      const dentro = new Set(cl.filas.slice(0, n).map((f) => f.id));
      b.push({ tipo: "subtitulo", texto: "Clasificación tras la ronda " + cl.rondas });
      // (El PDF no parte las celdas: lo largo se corta. Los anchos están
      // medidos para que quepan los encabezados y cinco desempates.)
      b.push({ tipo: "tabla", encabezados: ["Pto.", "Nombre", "Centro", "Pts."].concat(des, n ? ["Clasifica"] : []),
        anchos: [0.7, 2.3, 1.9, 0.7].concat(des.map(() => 0.9), n ? [1.2] : []),
        filas: todas.map((f) => {
          const p = participante(t, f.id);
          return [String(f.puesto), p.nombre, E.esDeEquipos(t) ? "" : p.institucion || "", puntosTexto(f.puntos)]
            .concat(des.map((c) => (c === "TB" ? E.textoTableros(f.valores[c], t.tableros) : numTexto(f.valores[c]))), n ? [dentro.has(f.id) ? "Sí" : ""] : []);
        }) });
      if (des.length) b.push({ tipo: "nota", texto: "Desempates, en orden: " + des.join(", ") + "." });
      if (cl.empate && n) b.push({ tipo: "nota", texto: "Empate en el último lugar que clasifica: lo resuelve el árbitro principal." });
      if (t.desempateCorte && cl.filas.some((f) => f.porDesempate)) b.push({ tipo: "nota", texto: "Desempate del corte (" + (t.desempateCorte.formato || "desempate rápido") + "): " +
        t.desempateCorte.orden.map((id, k) => (k + 1) + ". " + ((participante(t, id) || {}).nombre || "?")).join(", ") + "." });
      const tableros = podio(t).tableros;
      if (tableros.length) b.push({ tipo: "lista", items: tableros.map((x) => "Mejor tablero " + x.tablero + ": " +
        (x.filas.length ? x.filas.map((f) => f.nombre + " (" + f.institucion + ", " + porcentajeTexto(f.porcentaje) + ")").join("; ") : "sin datos") + ".") });

      // El cuadro cruzado de enfrentamientos: en el orden de la clasificación,
      // cada ronda con el número de salida del rival, el color y el resultado.
      const num = T.numeros(t);
      b.push({ tipo: "subtitulo", texto: "Cuadro cruzado de enfrentamientos" });
      b.push({ tipo: "tabla", encabezados: ["Puesto", "N.º", "Nombre"].concat(t.rondas.map((_, r) => "R" + (r + 1)), ["Puntos"]),
        anchos: [0.7, 0.6, 2.4].concat(t.rondas.map(() => 0.9), [0.8]),
        filas: todas.map((f) => [String(f.puesto), String(num.get(f.id)), participante(t, f.id).nombre]
          .concat(t.rondas.map((_, r) => celdaCruzada(t, r, f.id, num, LETRA_ES, true)), [puntosTexto(T.puntos(t, f.id))])) });
      b.push({ tipo: "nota", texto: "En cada ronda: el número de salida del rival, el color (b blancas, n negras) y el resultado. «+» y «-» son partidas no jugadas; «Libre», el bye." });
    }

    // Los clasificados de todos los torneos, juntos.
    if (siguiente && n) {
      b.push({ tipo: "titulo", texto: "Clasificados a la Etapa " + siguiente });
      for (const t of torneos) {
        const filas = clasificados(t, n).filas.map((f) => {
          const p = participante(t, f.id);
          return [String(f.puesto), E.esDeEquipos(t) ? p.nombre + " (" + p.integrantes.map((j) => j.nombre).join(", ") + ")" : p.nombre, p.institucion || ""];
        });
        b.push({ tipo: "subtitulo", texto: nombreTorneo(t) });
        if (filas.length) b.push({ tipo: "tabla", encabezados: ["Puesto", "Nombre", "Centro educativo"], anchos: [1, 3.6, 2.6], filas });
        else b.push({ tipo: "nota", texto: "Todavía no hay rondas completas." });
      }
    }

    // Las ausencias y las incomparecencias, con si justificó.
    b.push({ tipo: "titulo", texto: "Ausencias e incomparecencias" });
    let hubo = false;
    for (const t of torneos) {
      const aus = ausenciasDe(t);
      if (!aus.length) continue;
      hubo = true;
      b.push({ tipo: "subtitulo", texto: nombreTorneo(t) });
      b.push({ tipo: "tabla", encabezados: ["Ronda", "Nombre", "Centro", "Qué pasó", "Justificó", "Quedó fuera"], anchos: [0.9, 2.3, 1.4, 3, 1.3, 1.9],
        filas: aus.map((x) => [String(x.ronda), x.nombre, x.institucion, TIPO_AUSENCIA[x.tipo], justificadaTexto(x),
          x.fuera ? "Desde la ronda " + (x.ronda + 1) : x.volvio ? "No: volvió" : x.tipo === "sacado" ? "Del torneo" : ""]) });
    }
    if (hubo) b.push({ tipo: "nota", texto: "Quien pierde por incomparecencia queda fuera de las rondas siguientes, salvo que el árbitro lo devuelva. Si justificó, lo anota el árbitro; quien pidió bye avisó." });
    else b.push({ tipo: "nota", texto: "No hubo ausencias ni incomparecencias." });

    const med = medallero(torneos);
    if (med.length) {
      b.push({ tipo: "titulo", texto: "Medallero por centro educativo" });
      b.push({ tipo: "tabla", encabezados: ["Centro educativo", "Oro", "Plata", "Bronce", "Total"], anchos: [4, 0.8, 0.8, 0.8, 0.8],
        filas: med.map((x) => [x.centro, String(x.oro), String(x.plata), String(x.bronce), String(x.total)]) });
    }

    const regiones = porDireccion(torneos, n);
    if (regiones.length > 1) {
      b.push({ tipo: "titulo", texto: "Por Dirección Regional" });
      b.push({ tipo: "tabla", encabezados: ["Dirección Regional", "Estudiantes", "Oro", "Plata", "Bronce", "Clasifican"], anchos: [3, 1, 0.7, 0.7, 0.7, 1],
        filas: regiones.map((x) => [x.region, String(x.estudiantes), String(x.oro), String(x.plata), String(x.bronce), String(x.clasifican)]) });
    }

    const inc = torneos.flatMap((t) => incidenciasDe(t).map((x) => nombreTorneo(t) + " · " + x));
    b.push({ tipo: "titulo", texto: "Incidencias" });
    if (inc.length) b.push({ tipo: "lista", items: inc });
    else b.push({ tipo: "nota", texto: "No se anotaron incidencias." });

    b.push({ tipo: "titulo", texto: "Firmas" });
    b.push({ tipo: "parrafo", texto: linea("Árbitro principal" + (primero.arbitro ? ": " + primero.arbitro : "")) });
    b.push({ tipo: "parrafo", texto: linea("Comité Organizador") });
    return { titulo: "Informe oficial de participación y resultados — Ajedrez", subtitulo: evento.nombre, pie: "Pareo Integral · ajedrez-integral.com", bloques: b, fotos: [] };
  }

  // ---------- Los clasificados, en el formato de la inscripción ----------
  // Las mismas columnas que lee «Subir una lista» (js/pareo/pagina-listas.js), más
  // «Torneo» (Mujeres o Abierto), que la inscripción del MEP no trae: así la
  // etapa siguiente sabe dónde juega cada una sin suponerlo.
  // «Etapa» y «Lugar» dicen de dónde salió la lista: al subirla, la página
  // ofrece armar la etapa que sigue (siguienteDe).
  const ENCABEZADOS = ["Nombre", "Sexo", "FDN", "Nombre de Centro Educativo", "Dirección Regional", "Categoría", "Equipo/Ind", "Torneo", "Elo", "ID FIDE", "Puesto", "Etapa", "Lugar"];
  function filasClasificados(evento, torneos) {
    const n = cupo(evento.jde);
    const region = evento.jde && evento.jde.etapa === "regional" ? evento.jde.lugar : "";
    const etapa = evento.jde ? NOMBRE_ETAPA[evento.jde.etapa] || "" : "";
    const lugar = lugarTexto(evento.jde);
    const filas = [];
    for (const t of torneos) {
      const torneo = /Mujeres/.test(t.grupo || t.nombre) ? "Mujeres" : "Abierto";
      const categoria = (/Categoría (\S+)/.exec(t.grupo || "") || [])[1] || "";
      for (const f of clasificados(t, n).filas) {
        const p = participante(t, f.id);
        const personas = E.esDeEquipos(t) ? p.integrantes : [p];
        for (const j of personas) {
          filas.push([j.nombre, j.sexo === "w" ? "MUJER" : j.sexo === "m" ? "HOMBRE" : "", j.nacimiento || "", j.institucion || p.institucion || "",
            j.region || region, j.categoria || categoria, E.esDeEquipos(t) ? "Equipo" : "Individual", torneo,
            Number(j.elo) > 0 ? String(j.elo) : "", j.fideId || "", String(f.puesto), etapa, lugar]);
        }
      }
    }
    return filas;
  }

  // El lugar de una etapa, escrito: la Dirección Regional, la interregional
  // con sus regiones o el centro educativo.
  function lugarTexto(jde) {
    if (!jde) return "";
    if (jde.etapa === "regional") return jde.lugar ? "DRE " + jde.lugar : "";
    if (jde.etapa === "interregional") {
      const x = G.JDE_INTERREGIONALES.find((i) => i.numero === jde.lugar);
      return x ? G.nombreInterregional(x) : "";
    }
    return String(jde.lugar || "").trim();
  }

  // De una lista de clasificados subida de nuevo: si todos vienen de la
  // misma etapa, la que sigue (la Nacional no se arma acá: la organiza el
  // MEP con otra normativa). null si la lista no dice de dónde viene o
  // mezcla etapas.
  function siguienteDe(etapas) {
    const distintas = [...new Set(etapas.filter(Boolean))];
    if (distintas.length !== 1 || etapas.some((e) => !e)) return null;
    const siguiente = SIGUIENTE[distintas[0]];
    return siguiente && G.JDE_ETAPAS[siguiente] ? { desde: distintas[0], etapa: siguiente } : null;
  }

  // ---------- La premiación ----------
  const MEDALLA = { 1: "Oro", 2: "Plata", 3: "Bronce" };
  const LUGAR = { 1: "Primer lugar", 2: "Segundo lugar", 3: "Tercer lugar" };

  // Los tres primeros de un torneo (con los empates que los desempates no
  // resolvieron, todos con su medalla) y, en uno por equipos, el mejor de
  // cada tablero. Con las rondas completas: si no terminó, es provisional.
  function podio(t) {
    const k = rondasCompletas(t);
    const filas = k ? clasificacionDe(t).filter((f) => f.puesto <= 3) : [];
    const tableros = E.esDeEquipos(t) && k ? E.mejoresTableros(t, k).map((x) => ({ tablero: x.tablero, filas: x.filas.filter((f) => f.puesto === 1) })) : [];
    return {
      filas: filas.map((f) => Object.assign({ medalla: MEDALLA[f.puesto] }, f, { participante: participante(t, f.id) })),
      tableros, terminado: terminado(t), rondas: k, total: totalRondas(t),
    };
  }

  // Los premios especiales del torneo (js/pareo/premios.js), con la misma
  // clasificación que el podio: nadie se lleva dos premios.
  function especialesDe(t) {
    if (E.esDeEquipos(t) || !(t.premiosEspeciales || []).length || !rondasCompletas(t)) return [];
    return P.asignar(t, clasificacionDe(t), (id) => participante(t, id)).especiales;
  }

  // El dinero de la clasificación general (js/pareo/premios.js), con la misma clasificación.
  function dineroDe(t) {
    if (E.esDeEquipos(t) || !t.premiosDinero || !rondasCompletas(t)) return [];
    return P.repartirDinero(t, clasificacionDe(t));
  }

  const porcentajeTexto = (x) => Math.round(x * 100) + " %";

  function premiacion(evento, torneos) {
    const b = [];
    b.push({ tipo: "parrafo", texto: "Para leer en el acto de premiación, torneo por torneo: del tercer lugar al primero." });
    for (const t of torneos) {
      const p = podio(t);
      b.push({ tipo: "subtitulo", texto: nombreTorneo(t) });
      if (!p.filas.length) { b.push({ tipo: "nota", texto: "Sin rondas jugadas." }); continue; }
      if (!p.terminado) b.push({ tipo: "nota", texto: "Provisional: " + p.rondas + " de " + p.total + " rondas." });
      // En tablas, del tercer lugar al primero (el orden en que se leen).
      b.push({ tipo: "tabla", encabezados: ["Medalla", "Lugar", E.esDeEquipos(t) ? "Equipo" : "Nombre", E.esDeEquipos(t) ? "Integrantes" : "Centro educativo", "Puntos"], anchos: [0.9, 1.2, 2.6, 2.8, 0.8],
        filas: p.filas.slice().reverse().map((f) => {
          const x = f.participante;
          return [f.medalla, LUGAR[f.puesto], x.nombre, E.esDeEquipos(t) ? x.integrantes.map((j) => j.nombre).join(", ") : x.institucion || "—", puntosTexto(f.puntos)];
        }) });
      if (p.filas.filter((f) => f.puesto === 1).length > 1) b.push({ tipo: "nota", texto: "Empate en el primer lugar que los desempates no resolvieron: lo decide el árbitro principal." });
      const esp = especialesDe(t);
      if (esp.length) b.push({ tipo: "tabla", encabezados: ["Premio especial", "Lugar", "Nombre", "Centro educativo", "Puntos"], anchos: [2, 0.8, 2.4, 2.3, 0.8],
        filas: esp.flatMap((x) => (x.ganadores.length
          ? x.ganadores.map((g) => { const j = participante(t, g.id) || {}; return [P.etiqueta(x.premio, "es"), String(g.lugar), j.nombre, j.institucion || "—", puntosTexto(g.puntos)]; })
          : [[P.etiqueta(x.premio, "es"), "", "Desierto", "", ""]])) });
      const din = dineroDe(t);
      const moneda = (P.normalizarDinero(t.premiosDinero) || {}).moneda;
      if (din.length) b.push({ tipo: "tabla", encabezados: ["Premio en dinero", "Nombre", "Centro educativo", "Puntos", "Monto"], anchos: [1.2, 2.6, 2.4, 0.8, 1.4],
        filas: din.map((x) => { const j = participante(t, x.id) || {}; return [LUGAR[x.puesto] || x.puesto + ".º lugar", j.nombre, j.institucion || "—", puntosTexto(x.puntos), P.textoMonto(x.monto, moneda)]; }) });
      const conMonto = esp.flatMap((x) => x.ganadores.filter((g) => g.monto).map((g) => [P.etiqueta(x.premio, "es") + (x.premio.cuantos > 1 ? " (" + g.lugar + ")" : ""), (participante(t, g.id) || {}).nombre, P.textoMonto(g.monto, moneda)]));
      if (conMonto.length) b.push({ tipo: "tabla", encabezados: ["Premio especial", "Nombre", "Monto"], anchos: [2.6, 3, 1.4], filas: conMonto });
      if (p.tableros.length) {
        b.push({ tipo: "tabla", encabezados: ["Mejor tablero", "Nombre", "Centro educativo", "Puntos", "%"], anchos: [1.2, 2.6, 2.6, 1, 0.8],
          filas: p.tableros.flatMap((x) => (x.filas.length
            ? x.filas.map((f) => ["Tablero " + x.tablero, f.nombre, f.institucion, puntosTexto(f.puntos) + " de " + f.jugadas, porcentajeTexto(f.porcentaje)])
            : [["Tablero " + x.tablero, "Nadie jugó ahí la mitad de las rondas", "", "", ""]])) });
      }
    }
    const med = medallero(torneos);
    if (med.length) {
      b.push({ tipo: "titulo", texto: "Medallero por centro educativo" });
      b.push({ tipo: "tabla", encabezados: ["Centro educativo", "Oro", "Plata", "Bronce", "Total"], anchos: [4, 0.8, 0.8, 0.8, 0.8],
        filas: med.map((x) => [x.centro, String(x.oro), String(x.plata), String(x.bronce), String(x.total)]) });
    }
    b.push({ tipo: "nota", texto: "Mejor tablero: el mejor porcentaje entre quienes jugaron en ese tablero al menos la mitad de las rondas, sin contar las partidas no jugadas." });
    return { titulo: "Premiación — Ajedrez", subtitulo: evento.nombre, pie: "Pareo Integral · ajedrez-integral.com", bloques: b, fotos: [] };
  }

  // Un diploma por persona premiada: cada integrante de un equipo lleva el
  // suyo, con el nombre del equipo.
  function diplomas(evento, torneos) {
    const out = [];
    for (const t of torneos) {
      const p = podio(t);
      for (const f of p.filas) {
        const x = f.participante;
        const personas = E.esDeEquipos(t) ? x.integrantes : [x];
        for (const j of personas) out.push({ nombre: j.nombre, institucion: j.institucion || x.institucion || "", lugar: LUGAR[f.puesto], torneo: nombreTorneo(t), evento: evento.nombre, equipo: E.esDeEquipos(t) ? x.nombre : "" });
      }
      for (const x of especialesDe(t)) for (const g of x.ganadores) {
        const j = participante(t, g.id) || {};
        out.push({ nombre: j.nombre, institucion: j.institucion || "", lugar: "Premio especial: " + P.etiqueta(x.premio, "es") + (x.premio.cuantos > 1 ? ", " + LUGAR[g.lugar].toLowerCase() : ""), torneo: nombreTorneo(t), evento: evento.nombre, equipo: "" });
      }
      for (const x of p.tableros) for (const f of x.filas) out.push({ nombre: f.nombre, institucion: f.institucion, lugar: "Mejor tablero " + x.tablero, torneo: nombreTorneo(t), evento: evento.nombre, equipo: f.institucion });
    }
    return out;
  }

  // Lo que dice cada diploma, en español (es un documento del MEP).
  function textoDiploma(d) {
    return {
      encabezado: d.evento,
      otorga: "Se otorga el presente reconocimiento a",
      nombre: d.nombre,
      centro: d.institucion ? "del centro educativo " + d.institucion : "",
      // «Primer lugar» se obtiene; «Mejor tablero 1» se es.
      motivo: /^Premio especial: /.test(d.lugar) ? "por obtener el premio especial «" + d.lugar.slice(17) + "» en " + d.torneo + "." : (/^Mejor tablero/.test(d.lugar) ? "por ser el " : "por obtener el ") + d.lugar.charAt(0).toLowerCase() + d.lugar.slice(1) +
        (d.equipo ? " con el equipo de " + d.equipo : "") + " en " + d.torneo + ".",
    };
  }

  // ---------- Antes de la ronda 1 ----------
  // Lo que quedó para revisar de la inscripción (decisiones.revisar, lo arma
  // la página al crear el evento: { tipo, personas, vars }), solo lo de este
  // torneo: lo que nombra a alguien que juega acá (en un equipo corto, a sus
  // integrantes).
  const clave = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  function pendientes(t) {
    const todos = (t.evento && t.evento.decisiones && t.evento.decisiones.revisar) || [];
    const personas = E.esDeEquipos(t) ? t.jugadores.flatMap((e) => e.integrantes) : t.jugadores;
    const nombres = new Set(personas.map((j) => clave(j.nombre)));
    return todos.filter((x) => (x.personas || []).some((n) => nombres.has(clave(n))));
  }

  // ---------- El respaldo de todo el evento ----------
  // Un solo archivo con todos los torneos, para seguir en otra computadora.
  const FORMATO_RESPALDO = "pareo-integral-evento";
  function respaldo(evento, torneos) { return { formato: FORMATO_RESPALDO, version: 1, evento, torneos }; }
  function esRespaldo(d) {
    return !!d && d.formato === FORMATO_RESPALDO && Array.isArray(d.torneos) && d.torneos.length > 0 &&
      d.torneos.every((x) => x && x.formato === 1 && Array.isArray(x.jugadores) && Array.isArray(x.rondas));
  }

  // ---------- Cuánto duró cada ronda ----------
  // R.emparejada (cuando se emparejó), R.inicio (cuando se echó a andar el
  // reloj, si se usó) y R.fin (cuando se anotó la última mesa). Lo anota la
  // página al guardar (marcarTiempos). La duración se cuenta desde que
  // empezó el reloj o, sin reloj, desde que se emparejó.
  function marcarTiempos(t, ahora) {
    const n = t.rondas.length;
    if (!n) return;
    const R = t.rondas[n - 1];
    const algunResultado = R.mesas.some((m) => m.n != null && m.r);
    if (!R.emparejada && !algunResultado) R.emparejada = ahora;
    const completa = T.rondaCompleta(R);
    // (Sin la hora de emparejar, es una ronda de antes de esto: no se inventa su fin.)
    if (completa && !R.fin && R.emparejada) R.fin = ahora;
    else if (!completa && R.fin) delete R.fin;
  }
  function duraciones(torneos) {
    const out = [];
    for (const t of torneos) t.rondas.forEach((R, k) => {
      const desde = R.inicio || R.emparejada || null;
      out.push({ torneo: nombreTorneo(t), ronda: k + 1, emparejada: R.emparejada || null, inicio: R.inicio || null, fin: R.fin || null,
        minutos: desde && R.fin ? Math.round((R.fin - desde) / 60000) : null });
    });
    return out;
  }

  // ---------- Las mesas de la sala ----------
  // Con varias categorías en la misma sala, cada torneo tiene su rango de
  // mesas físicas (t.mesaInicial: la primera): la mesa i (desde 0) de la
  // ronda es la mesaInicial + i. Sin rango, la de siempre (1, 2, 3…). Solo
  // cambia el número que se muestra e imprime: por dentro, cada mesa sigue
  // siendo su posición en la ronda (lo que mandan los adjuntos, por ejemplo).
  const mesaFisica = (t, i) => (Number(t.mesaInicial) > 1 ? Math.floor(Number(t.mesaInicial)) : 1) + i;
  // Las mesas que necesita un torneo: la mitad de sus jugadores (o equipos),
  // redondeada para arriba.
  const mesasQueNecesita = (t) => Math.max(1, Math.ceil(t.jugadores.length / 2));
  // Numerar toda la sala: cada torneo, en el orden de la lista, empieza
  // donde terminó el anterior. Devuelve [{ torneo, desde, hasta }].
  function numerarSala(torneos) {
    let siguiente = 1;
    return torneos.map((t) => {
      const desde = siguiente;
      siguiente += mesasQueNecesita(t);
      return { t, desde, hasta: siguiente - 1 };
    });
  }

  // ---------- Lo que se ve desde el celular: todo el evento ----------
  // En equipos, cada tablero de un encuentro con quién juega con cada color
  // y su resultado: así quien busca a una integrante encuentra su tablero, y
  // quien toca un equipo ve cómo va quedando tablero a tablero. Vacío si no
  // es de equipos o el encuentro todavía no tiene alineación.
  function tablerosVista(t, m) {
    if (!E.esDeEquipos(t) || m.n == null || !m.alineacion) return {};
    const de = (idE, idJ) => { const e = participante(t, idE); const j = e && idJ && e.integrantes.find((y) => y.id === idJ); return j ? j.nombre : null; };
    return { tableros: E.tablerosDe(t, m).map((x) => ({ t: x.k + 1, b: de(x.bBlancas ? m.b : m.n, x.blancas), n: de(x.bBlancas ? m.n : m.b, x.negras), r: x.r || null })) };
  }

  // La última ronda y la clasificación de cada torneo, con los nombres ya
  // puestos (el que mira no tiene el torneo).
  function vistaTorneo(t) {
    const nombre = (id) => (participante(t, id) || {}).nombre || "?";
    const R = t.rondas[t.rondas.length - 1];
    const k = rondasCompletas(t);
    const mesasDe = (RR) => RR.mesas.map((m, i) => ({ m: i + 1, b: nombre(m.b), n: m.n == null ? null : nombre(m.n), r: m.r || null }));
    return {
      nombre: nombreTorneo(t),
      // Si está publicado en «Torneos en Pareo Integral»: su id público (no
      // la clave), para enlazarlo desde el celular.
      pub: t.publicado && t.publicado.id ? t.publicado.id : undefined,
      // Las rondas anteriores, sin los tableros: para el historial.
      anteriores: t.rondas.slice(0, -1).map((RR, k) => ({ n: k + 1, mesas: mesasDe(RR) })),
      ronda: R ? { n: t.rondas.length, inicio: R.inicio || null, mesas: R.mesas.map((m, i) => Object.assign({ m: i + 1, f: mesaFisica(t, i), b: nombre(m.b), n: m.n == null ? null : nombre(m.n), r: m.r || null },
        tablerosVista(t, m))) } : null,
      clasificacion: k ? clasificacionDe(t).map((f) => ({ p: f.puesto, n: nombre(f.id), pts: f.puntos,
        // El centro educativo, para «Mi centro» en el celular.
        i: String((participante(t, f.id) || {}).institucion || "").trim(),
        // Los primeros desempates, para la ficha del jugador en el celular.
        d: (t.desempates || []).filter((c) => c !== "TB").slice(0, 3).map((c) => ({ c, v: Math.round((f.valores[c] || 0) * 100) / 100 })),
        // En equipos, los puntos de tablero (el primer desempate).
        ...(E.esDeEquipos(t) ? { pt: E.puntosTablero(t, f.id, k) } : {}) })) : [],
      ...mejoresVista(t, k),
      ...inscritosVista(t),
      // Terminado: el podio, para la pantalla de premiación del proyector.
      ...(k && terminado(t) ? { terminado: true, podio: podio(t).filas.map((f) => ({ p: f.puesto, n: nombre(f.id), i: String((f.participante || {}).institucion || "").trim() })) } : {}),
    };
  }
  // Antes de la ronda 1: quiénes están inscritos (nombre, centro y Elo), en
  // orden alfabético, para que el enlace en vivo no quede vacío mientras se
  // inscribe. Con la primera ronda ya no van: las mesas los muestran.
  function inscritosVista(t) {
    if ((t.rondas || []).length) return {};
    const inscritos = (t.jugadores || []).map((j) => {
      const x = { n: String(j.nombre || "").trim() };
      const i = String(j.institucion || "").trim();
      if (i && i !== x.n) x.i = i;
      if (Number(j.elo) > 0) x.e = Number(j.elo);
      return x;
    }).filter((x) => x.n).sort((a, b) => a.n.localeCompare(b.n, "es"));
    return { inscritos };
  }
  // En equipos, los mejores de cada tablero hasta ahora (los tres primeros),
  // para el celular: { mejores: [{ t, filas: [{ p, n, e, pts, j }] }] }.
  function mejoresVista(t, k) {
    if (!E.esDeEquipos(t) || !k) return {};
    const mejores = E.mejoresTableros(t, k).filter((x) => x.filas.length).map((x) => ({ t: x.tablero,
      filas: x.filas.filter((f) => f.puesto <= 3).slice(0, 5).map((f) => ({ p: f.puesto, n: f.nombre, e: f.institucion, pts: f.puntos, j: f.jugadas })) }));
    return mejores.length ? { mejores } : {};
  }
  // `horario` (opcional, de horario()): las horas de cada ronda, para la
  // cuenta regresiva del enlace del evento y del proyector.
  function vistaEvento(evento, torneos, horario) {
    return { v: 2, nombre: evento.nombre, torneos: torneos.map((t, i) => {
      const x = vistaTorneo(t);
      const h = horario && horario[i];
      if (h && h.rondas.length) x.horas = h.rondas.map((rr) => rr.hora);
      return x;
    }) };
  }

  // ---------- El medallero por centro educativo ----------
  // Las medallas de todos los torneos del evento sumadas por centro: un
  // equipo cuenta una medalla para su centro, no una por integrante. Por oro,
  // después plata y después bronce, como un medallero olímpico.
  function medallero(torneos) {
    const porCentro = new Map();
    for (const t of torneos.filter((x) => !x.amistoso)) {
      for (const f of podio(t).filas) {
        const x = f.participante;
        const centro = String((E.esDeEquipos(t) ? x.institucion || x.nombre : x.institucion) || "—").trim();
        const k = clave(centro);
        if (!porCentro.has(k)) porCentro.set(k, { centro, oro: 0, plata: 0, bronce: 0, total: 0 });
        const c = porCentro.get(k);
        c[{ 1: "oro", 2: "plata", 3: "bronce" }[f.puesto]]++;
        c.total++;
      }
    }
    return [...porCentro.values()].sort((a, b) => b.oro - a.oro || b.plata - a.plata || b.bronce - a.bronce || a.centro.localeCompare(b.centro, "es"));
  }

  // ---------- Las estadísticas para el MEP ----------
  // Cuántas participaciones por torneo, por categoría y por centro, con
  // mujeres y hombres aparte: las hojas del Excel (js/tabla-excel.js).
  function estadisticas(evento, torneos) {
    const sexo = (j) => (j.sexo === "w" ? "w" : j.sexo === "m" ? "m" : "");
    const contar = (lista) => ({ w: lista.filter((j) => sexo(j) === "w").length, m: lista.filter((j) => sexo(j) === "m").length, total: lista.length });
    const personasDe = (t) => (E.esDeEquipos(t) ? t.jugadores.flatMap((e) => e.integrantes.map((j) => Object.assign({ institucion: e.institucion }, j))) : t.jugadores);
    const categoriaDe = (t, j) => String(j.categoria || (/Categoría (\S+)/.exec(t.grupo || "") || [])[1] || "—").trim();
    const porTorneo = [["Torneo", "Modalidad", "Participantes", "Mujeres", "Hombres", "Total de estudiantes"]];
    const cat = new Map(), centro = new Map();
    for (const t of torneos) {
      const personas = personasDe(t);
      const c = contar(personas);
      porTorneo.push([nombreTorneo(t), E.esDeEquipos(t) ? "Equipos" : "Individual", String(t.jugadores.length), String(c.w), String(c.m), String(c.total)]);
      for (const j of personas) {
        const kc = categoriaDe(t, j) + "|" + (E.esDeEquipos(t) ? "Equipos" : "Individual");
        if (!cat.has(kc)) cat.set(kc, []);
        cat.get(kc).push(j);
        const ce = String(j.institucion || "—").trim();
        if (!centro.has(clave(ce))) centro.set(clave(ce), { nombre: ce, personas: [] });
        centro.get(clave(ce)).personas.push(j);
      }
    }
    const porCategoria = [["Categoría", "Modalidad", "Mujeres", "Hombres", "Total"]].concat([...cat.entries()].sort((a, b) => a[0].localeCompare(b[0], "es")).map(([k, l]) => {
      const [c, m] = k.split("|"); const x = contar(l);
      return [c, m, String(x.w), String(x.m), String(x.total)];
    }));
    const porCentro = [["Centro educativo", "Mujeres", "Hombres", "Total"]].concat([...centro.values()].sort((a, b) => b.personas.length - a.personas.length || a.nombre.localeCompare(b.nombre, "es")).map((x) => {
      const c = contar(x.personas);
      return [x.nombre, String(c.w), String(c.m), String(c.total)];
    }));
    return [
      { nombre: "Por torneo", filas: [[evento.nombre]].concat([[]], porTorneo) },
      { nombre: "Por categoría", filas: porCategoria },
      { nombre: "Por centro", filas: porCentro },
    ];
  }

  // ---------- Comparar con la etapa anterior ----------
  // La inscripción de una etapa contra los clasificados de la anterior: quién
  // se inscribió sin haber clasificado y quién clasificó y no viene. Por
  // nombre (sin tildes ni mayúsculas): la fecha de nacimiento a veces viene
  // escrita distinto en cada sistema.
  function compararEtapa(inscripcion, clasificados) {
    const k = (j) => clave(j.nombre);
    const enClasificados = new Set(clasificados.map(k));
    const enInscripcion = new Set(inscripcion.map(k));
    const unicos = (l) => [...new Map(l.map((j) => [k(j), j])).values()];
    return {
      noClasificaron: unicos(inscripcion.filter((j) => !enClasificados.has(k(j)))),
      faltan: unicos(clasificados.filter((j) => !enInscripcion.has(k(j)))),
    };
  }

  // ---------- El retraso ----------
  // En ajedrez, quien no llega pierde cuando su reloj cae a cero (art. 30 de
  // la normativa): el tiempo base del ritmo («10 min + 2 s» → 10).
  function minutosBase(ritmo) {
    // Lo de antes del «+» (el incremento no cuenta): «1 h 30 min», «90'», «10».
    const base = String(ritmo || "").split("+")[0];
    const num = (re) => { const m = re.exec(base); return m ? Number(m[1].replace(",", ".")) : null; };
    const horas = num(/(\d+(?:[.,]\d+)?)\s*(?:h|horas?)\b/i);
    const minutos = num(/(\d+)\s*(?:min|minutos?|')/i);
    if (horas == null && minutos == null) { const x = num(/(\d+(?:[.,]\d+)?)/); return x == null ? 0 : Math.round(x); }
    return Math.round((horas || 0) * 60 + (minutos || 0));
  }

  // Cómo va alguien que no había llegado al empezar la ronda: { minutos,
  // llego, vencido }. `ahora` en milisegundos.
  function estadoRetraso(R, id, ahora, base) {
    const x = (R.tarde || {})[id];
    if (!x || R.inicio == null) return null;
    const fin = x.llego || ahora;
    const minutos = Math.max(0, Math.floor((fin - R.inicio) / 60000));
    return { minutos, llego: !!x.llego, vencido: !x.llego && base > 0 && minutos >= base };
  }

  // ---------- Las incidencias ----------
  // Lo que más se reclama en una sala, con su artículo de las Leyes del
  // Ajedrez de la FIDE (las vigentes desde 2023): el informe lo lleva al lado.
  const ARTICULOS = {
    tocar: ["4.3", "pieza tocada"],
    bandera: ["6.9", "se le acabó el tiempo"],
    tarde: ["6.7", "llegó tarde"],
    ilegal: ["7.5", "jugada ilegal"],
    acuerdo: ["9.1", "tablas por acuerdo"],
    repeticion: ["9.2", "triple repetición"],
    cincuenta: ["9.3", "regla de las 50 jugadas"],
    automaticas: ["9.6", "tablas automáticas: quíntuple repetición o 75 jugadas"],
    celular: ["11.3.2", "aparato electrónico en la sala"],
    molestar: ["11.5", "molestar al rival"],
    sancion: ["12.9", "sanción del árbitro"],
  };
  const articuloTexto = (k) => (ARTICULOS[k] ? "art. " + ARTICULOS[k][0] + ", " + ARTICULOS[k][1] : "");
  const NOMBRE_INCIDENCIA = { reclamo: "Reclamo", sancion: "Sanción", decision: "Decisión del árbitro", apelacion: "Apelación", correccion: "Corrección de un resultado", adjunto: "Nota de un árbitro adjunto", otra: "Otra" };
  const horaTexto = (ms) => {
    try { return new Date(ms).toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", timeZone: "America/Costa_Rica" }); }
    catch (e) { return ""; }
  };
  function incidenciasDe(t) {
    const out = [];
    t.rondas.forEach((R, r) => (R.incidencias || []).forEach((x) => out.push("Ronda " + (r + 1) + (x.mesa ? ", mesa " + x.mesa : "") +
      (x.hora ? ", " + horaTexto(x.hora) : "") + " · " + (NOMBRE_INCIDENCIA[x.tipo] || NOMBRE_INCIDENCIA.otra) +
      (ARTICULOS[x.articulo] ? " (" + articuloTexto(x.articulo) + ")" : "") + (x.autor ? " Lo anota " + x.autor + "." : "") + ": " + x.texto +
      (x.presenta ? " Presenta: " + x.presenta + "." : "") + (x.tipo === "apelacion" ? " Resolución: " + (x.resolucion || "pendiente") + "." : ""))));
    return out;
  }

  // ---------- El horario del día ----------
  // Cuánto dura una ronda con un ritmo: el tiempo base de los dos jugadores
  // más el incremento de 40 jugadas para cada uno, redondeado a 5 minutos.
  function segundosIncremento(ritmo) {
    const m = /\+\s*(\d+)\s*(s|seg|segundos?|''|")?/i.exec(String(ritmo || ""));
    return m ? Number(m[1]) : 0;
  }
  function duracionRonda(ritmo) {
    const base = minutosBase(ritmo);
    if (!base) return 0;
    const min = 2 * base + (2 * 40 * segundosIncremento(ritmo)) / 60;
    return Math.ceil(min / 5) * 5;
  }
  // Las horas de cada ronda de cada torneo: desde `inicio` («08:30»), una
  // ronda detrás de otra con `descanso` minutos entre ellas.
  function horario(torneos, inicio, descanso) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(inicio || "").trim());
    if (!m) return [];
    const desde = Number(m[1]) * 60 + Number(m[2]);
    const hhmm = (x) => String(Math.floor(x / 60) % 24).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0");
    return torneos.map((t) => {
      const dura = duracionRonda(t.ritmo);
      const n = totalRondas(t);
      const rondas = [];
      for (let k = 0; k < n && dura; k++) rondas.push({ n: k + 1, hora: hhmm(desde + k * (dura + (Number(descanso) || 0))) });
      return { torneo: nombreTorneo(t), dura, rondas };
    });
  }

  // ---------- Por Dirección Regional ----------
  // En la Interregional (o cuando la lista trae varias): cuántos estudiantes
  // trajo cada Dirección Regional, sus medallas y cuántos clasifican.
  function porDireccion(torneos, n) {
    const mapa = new Map();
    const de = (r) => {
      const k = String(r || "—").trim() || "—";
      if (!mapa.has(k)) mapa.set(k, { region: k, estudiantes: 0, oro: 0, plata: 0, bronce: 0, clasifican: 0 });
      return mapa.get(k);
    };
    const regionDe = (t, p) => (E.esDeEquipos(t) ? (p.integrantes[0] || {}).region : p.region);
    for (const t of torneos) {
      for (const p of E.esDeEquipos(t) ? t.jugadores.flatMap((e) => e.integrantes) : t.jugadores) de(p.region).estudiantes++;
      for (const f of podio(t).filas) de(regionDe(t, f.participante))[{ 1: "oro", 2: "plata", 3: "bronce" }[f.puesto]]++;
      for (const f of clasificados(t, n).filas) de(regionDe(t, participante(t, f.id))).clasifican++;
    }
    return [...mapa.values()].sort((a, b) => b.oro - a.oro || b.plata - a.plata || b.bronce - a.bronce || a.region.localeCompare(b.region, "es"));
  }

  // ---------- Las constancias de participación ----------
  // Una por estudiante que jugó, haya ganado o no (para su expediente).
  function constancias(evento, torneos) {
    const out = [];
    for (const t of torneos) {
      if (!t.rondas.length) continue;
      const personas = E.esDeEquipos(t) ? t.jugadores.flatMap((e) => e.integrantes.map((j) => Object.assign({ equipo: e.nombre }, j))) : t.jugadores;
      for (const j of personas) out.push({ nombre: j.nombre, institucion: j.institucion || "", torneo: nombreTorneo(t), evento: evento.nombre, equipo: j.equipo || "", fecha: t.fechaInicio || evento.creado || "" });
    }
    return out;
  }
  function textoConstancia(c) {
    return {
      encabezado: c.evento,
      titulo: "Constancia de participación",
      otorga: "Se hace constar que",
      nombre: c.nombre,
      centro: c.institucion ? "del centro educativo " + c.institucion : "",
      motivo: "participó en " + c.torneo + (c.equipo ? ", con el equipo de " + c.equipo : "") + (fechaTexto(c.fecha) ? ", el " + fechaTexto(c.fecha) : "") + ".",
    };
  }

  // ---------- El cierre del evento ----------
  // Lo que falta antes de dar el evento por terminado, torneo por torneo
  // ({ clave, vars } de js/pareo/textos.js): rondas sin jugar o sin
  // resultado, un empate en el corte sin desempate y apelaciones sin
  // resolver. Vacío: se puede cerrar.
  function revisarCierre(evento, torneos) {
    const n = cupo(evento.jde);
    return torneos.map((t) => {
      const problemas = [];
      const k = rondasCompletas(t), total = totalRondas(t);
      if (t.jugadores.length < 2) problemas.push({ clave: "cierreSinJugadores", vars: {} });
      else if (k < total) problemas.push({ clave: "cierreRondas", vars: { r: k, t: total } });
      if (n && clasificados(t, n).empate) problemas.push({ clave: "cierreEmpate", vars: {} });
      const apelaciones = t.rondas.flatMap((R) => R.incidencias || []).filter((x) => x.tipo === "apelacion" && !x.resolucion).length;
      if (apelaciones) problemas.push({ clave: "cierreApelaciones", vars: { n: apelaciones } });
      return { torneo: nombreTorneo(t), problemas };
    });
  }

  // ---------- Comparado con el año anterior ----------
  // Los torneos de la misma etapa y el mismo lugar del año anterior, de
  // data/ajedrez-estudiantil.json (los de chess-results que publica
  // «Ajedrez estudiantil en Costa Rica»), contra los de este evento, por
  // categoría, modalidad y rama. Se cuentan participantes como allá: en
  // individual, jugadores; en equipos, equipos. Solo el ritmo clásico.
  const ETAPA_CR = { regional: "Regional", interregional: "Interregional" };
  function compararAnioAnterior(evento, torneos, datos) {
    const jde = evento.jde || {};
    const anio = Number(jde.anio) - 1;
    const col = (datos.columnas || []).reduce((a, c, i) => Object.assign(a, { [c]: i }), {});
    const inter = jde.etapa === "interregional" && G.JDE_INTERREGIONALES.find((x) => x.numero === jde.lugar);
    const delLugar = (region) => (jde.etapa === "regional" ? clave(region) === clave(jde.lugar) : !!inter && inter.regiones.some((d) => clave(d) === clave(region)));
    const antes = (datos.torneos || []).filter((x) => x[col.anio] === anio && x[col.etapa] === ETAPA_CR[jde.etapa] && x[col.ritmo] === "Clásico" && delLugar(x[col.region]));
    const grupoDe = (categoria, modalidad, rama) => [categoria || "—", modalidad, rama].join(" · ");
    const mapa = new Map();
    const sumar = (k, que, n) => { if (!mapa.has(k)) mapa.set(k, { grupo: k, antes: null, ahora: null }); const f = mapa.get(k); f[que] = (f[que] || 0) + n; };
    for (const x of antes) sumar(grupoDe(x[col.categoria], x[col.modalidad] === "Equipos" ? "Equipos" : "Individual", x[col.rama] === "Femenina" ? "Mujeres" : "Abierto"), "antes", Number(x[col.jugadores]) || 0);
    for (const t of torneos) {
      const categoria = (/Categoría (\S+)/.exec(t.grupo || "") || [])[1] || (t.jugadores[0] && (t.jugadores[0].categoria || (t.jugadores[0].integrantes || [{}])[0].categoria)) || "";
      sumar(grupoDe(String(categoria).trim(), E.esDeEquipos(t) ? "Equipos" : "Individual", /Mujeres/.test(t.grupo || t.nombre) ? "Mujeres" : "Abierto"), "ahora", t.jugadores.length);
    }
    const filas = [...mapa.values()].sort((a, b) => a.grupo.localeCompare(b.grupo, "es"));
    return { anio, torneosAntes: antes.length, filas,
      totalAntes: filas.reduce((a, f) => a + (f.antes || 0), 0), totalAhora: filas.reduce((a, f) => a + (f.ahora || 0), 0) };
  }


  // ---------- Los resultados que conviene confirmar ----------
  // En una ronda: quien tiene 400 puntos de Elo (o más) por debajo le gana
  // a su rival. No se rechaza nada: es una sorpresa posible, pero también
  // el error más común al anotar (el resultado al revés).
  const DIFERENCIA_SORPRESA = 400;
  function sorpresas(t, r) {
    const R = t.rondas[r];
    if (!R || E.esDeEquipos(t)) return [];
    const out = [];
    R.mesas.forEach((m, i) => {
      if (m.n == null || (m.r !== "1-0" && m.r !== "0-1")) return;
      const b = participante(t, m.b), n = participante(t, m.n);
      const eb = Number(b && b.elo) || 0, en = Number(n && n.elo) || 0;
      if (!eb || !en) return;
      const [gana, pierde, eg, ep] = m.r === "1-0" ? [b, n, eb, en] : [n, b, en, eb];
      if (ep - eg >= DIFERENCIA_SORPRESA) out.push({ mesa: i, r: m.r, gana: gana.nombre, pierde: pierde.nombre, dif: ep - eg });
    });
    return out;
  }

  // ---------- La próxima ronda, con el horario del día ----------
  // De las horas de un torneo («08:00», «10:10»…), la primera que todavía no
  // pasó a `ahora` (minutos desde la medianoche, en hora de Costa Rica).
  function proximaRonda(horas, ahora) {
    for (let k = 0; k < (horas || []).length; k++) {
      const m = /^(\d{1,2}):(\d{2})$/.exec(horas[k]);
      if (!m) continue;
      const min = Number(m[1]) * 60 + Number(m[2]);
      if (min >= ahora) return { n: k + 1, hora: horas[k], faltan: min - ahora };
    }
    return null;
  }

  // ---------- El informe para la prensa ----------
  // Un texto corto, para pegar en un comunicado o en redes: los campeones y
  // subcampeones de cada torneo, los mejores tableros y un par de datos
  // (cuántos jugaron, de cuántos centros, el más joven en un podio).
  function edadEn(nacimiento, fecha) {
    const a = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(nacimiento || "")), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha || ""));
    if (!a || !b) return null;
    let e = Number(b[1]) - Number(a[1]);
    if (b[2] + b[3] < a[2] + a[3]) e--;
    return e;
  }
  function informePrensa(evento, torneos, hoy) {
    const lineas = [];
    const personas = torneos.flatMap((t) => (E.esDeEquipos(t) ? t.jugadores.flatMap((e) => e.integrantes) : t.jugadores));
    const centros = new Set(personas.map((p) => clave(p.institucion)).filter(Boolean));
    lineas.push(evento.nombre || "Torneo de ajedrez");
    lineas.push("");
    lineas.push(personas.length + " estudiantes de " + centros.size + " centros educativos jugaron " + torneos.length + " torneos.");
    let joven = null;
    for (const t of torneos) {
      const p = podio(t);
      if (!p.filas.length) continue;
      lineas.push("");
      lineas.push(nombreTorneo(t) + (p.terminado ? "" : " (provisional, " + p.rondas + " de " + p.total + " rondas)"));
      for (const f of p.filas.filter((x) => x.puesto <= 2)) {
        const x = f.participante;
        // En un torneo de mujeres, «Campeona» (un equipo es «el campeón»).
        const a = !E.esDeEquipos(t) && /Mujeres/.test(nombreTorneo(t)) ? "a" : "";
        lineas.push((f.puesto === 1 ? "Campeón" : "Subcampeón").replace(/ón$/, a ? "ona" : "ón") + ": " + x.nombre + (E.esDeEquipos(t) ? "" : " (" + (x.institucion || "—") + ")") + ", " + puntosTexto(f.puntos) + " puntos.");
      }
      for (const x of p.tableros) if (x.filas.length) lineas.push("Mejor tablero " + x.tablero + ": " + x.filas.map((f) => f.nombre + " (" + f.institucion + ")").join(", ") + ".");
      for (const f of p.filas) {
        const gente = E.esDeEquipos(t) ? f.participante.integrantes : [f.participante];
        for (const g of gente) {
          const e = edadEn(g.nacimiento, hoy);
          if (e != null && (!joven || e < joven.edad)) joven = { edad: e, nombre: g.nombre, torneo: nombreTorneo(t) };
        }
      }
    }
    if (joven) { lineas.push(""); lineas.push("La edad más joven en un podio: " + joven.nombre + ", con " + joven.edad + " años (" + joven.torneo + ")."); }
    return lineas.join("\n");
  }

  // ---------- Su historial en los JDE de años anteriores ----------
  // El jugador de data/ajedrez-estudiantil-jugadores.json (JdeDatos) que es
  // esta persona: el mismo nombre sin tildes ni mayúsculas, o, si no, el
  // único cuyos nombres están todos en el de la inscripción (o al revés),
  // con al menos tres. Dos que podrían ser: ninguno (no se adivina).
  function buscarEnHistorial(nombre, jugadores, normalizar) {
    const k = normalizar(nombre);
    const exacto = jugadores.find((j) => j.clave === k);
    if (exacto) return exacto;
    const mios = k.split(" ").filter(Boolean);
    if (mios.length < 3) return null;
    const dentro = (a, b) => a.every((x) => b.includes(x));
    const posibles = jugadores.filter((j) => {
      const suyos = j.clave.split(" ").filter(Boolean);
      return suyos.length >= 3 && (dentro(suyos, mios) || dentro(mios, suyos));
    });
    return posibles.length === 1 ? posibles[0] : null;
  }


  // ---------- Revisar el pareo de una ronda ----------
  // Lo que conviene mirar antes de anunciar una ronda (no lo prohíbe el
  // Sistema Holandés, y nada se cambia solo): dos del mismo centro educativo
  // en una mesa, alguien con el mismo color tres rondas seguidas, y una mesa
  // con más de un punto de diferencia (en un suizo).
  function revisarPareo(t, r) {
    const R = t.rondas[r];
    if (!R || E.esDeEquipos(t)) return [];
    const out = [];
    const color = (id, k) => (T.situacion(t, k, id) || {}).color;
    R.mesas.forEach((m, i) => {
      if (m.n == null) return;
      const b = participante(t, m.b), n = participante(t, m.n);
      const ib = clave(b && b.institucion), inn = clave(n && n.institucion);
      if (ib && ib === inn) out.push({ tipo: "centro", mesa: i, centro: String(b.institucion).trim(), b: b.nombre, n: n.nombre });
      for (const [id, x] of [[m.b, b], [m.n, n]]) {
        if (r < 2) continue;
        const c = [color(id, r - 2), color(id, r - 1), color(id, r)];
        if (c[0] && c.every((y) => y === c[0])) out.push({ tipo: "colores", mesa: i, nombre: x.nombre, color: c[0] });
      }
      if (!T.fijo(t) && r > 0) {
        const pb = T.puntosHasta(t, m.b, r), pn = T.puntosHasta(t, m.n, r);
        if (Math.abs(pb - pn) > 1) out.push({ tipo: "puntos", mesa: i, b: b.nombre, n: n.nombre, pb, pn });
      }
    });
    return out;
  }

  // ---------- La mesa fija ----------
  // Quien necesita siempre la misma mesa (una silla de ruedas, una necesidad
  // especial): después de emparejar, su mesa se cambia de lugar con la que
  // está en ese número. No toca quién juega con quién ni los colores.
  function aplicarMesasFijas(t, R) {
    const movidas = [];
    if (!R || E.esDeEquipos(t)) return movidas;
    for (const j of t.jugadores) {
      const k = Number(j.mesaFija) - 1;
      if (!(k >= 0) || k >= R.mesas.length) continue;
      const i = R.mesas.findIndex((m) => m.b === j.id || m.n === j.id);
      if (i < 0 || i === k) continue;
      // Si la mesa de destino ya es fija de otro, no se le quita.
      const otro = R.mesas[k];
      const fija = (id) => { const y = participante(t, id); return y && Number(y.mesaFija) === k + 1; };
      if (fija(otro.b) || (otro.n != null && fija(otro.n))) continue;
      [R.mesas[i], R.mesas[k]] = [R.mesas[k], R.mesas[i]];
      movidas.push({ nombre: j.nombre, mesa: k + 1 });
    }
    return movidas;
  }

  // ---------- Modificar la ronda ya emparejada ----------
  // El árbitro cambia la ronda en juego sin deshacerla: cambia a dos
  // jugadores de lugar (también a uno que no juega por uno que sí, que es
  // como entra quien llegó tarde), invierte los colores de una mesa, saca a
  // alguien, arma una mesa con dos que no juegan o sube o baja una mesa en la
  // lista. Cada mesa tocada queda con `aMano` (el asterisco de las listas). Solo la última ronda, solo
  // en un suizo individual y solo en mesas sin resultado ni partida anotada:
  // lo que ya se jugó no se toca. Lo que apunta a una mesa por su número
  // (incidencias, discrepancias, lo de las cámaras, lo confirmado) se corre
  // cuando una mesa se va. Devuelve { ok, repetidas, sinRival } o { error }.
  function sePuedeModificar(t, r) {
    return !!t && !E.esDeEquipos(t) && t.sistema !== "todos" && t.sistema !== "scheveningen" && t.sistema !== "eliminacion" && t.sistema !== "keizer" && t.sistema !== "simultanea" &&
      r === t.rondas.length - 1 && r >= 0;
  }
  function dondeJuega(R, id) {
    for (let i = 0; i < R.mesas.length; i++) {
      const m = R.mesas[i];
      if (m.b === id) return { i, lado: "b" };
      if (m.n === id) return { i, lado: "n" };
    }
    return null;
  }
  const mesaTocada = (m) => !!(m && (m.r || m.pgn || m.porAdjunto));
  // Lo que apunta a la mesa i (de 0) se corre `d` (+1 al meter una antes, −1
  // al sacarla); lo de la mesa que se va, se borra (salvo las incidencias,
  // que quedan sin número de mesa: lo que pasó, pasó).
  function correrMesas(R, i, d) {
    const correr = (lista, borrar) => (lista || []).filter((x) => !(borrar && d < 0 && x.mesa === i + 1)).map((x) => {
      if (d < 0 && x.mesa === i + 1) { const y = Object.assign({}, x); delete y.mesa; return y; }
      return x.mesa > i + (d > 0 ? 0 : 1) ? Object.assign({}, x, { mesa: x.mesa + d }) : x;
    });
    if (R.incidencias) R.incidencias = correr(R.incidencias, false);
    if (R.discrepancias) R.discrepancias = correr(R.discrepancias, true);
    if (R.deCamaras) R.deCamaras = correr(R.deCamaras, true);
    if (R.confirmadas) R.confirmadas = R.confirmadas.map((k) => {
      const [m, res] = String(k).split("|");
      const n = Number(m);
      if (d < 0 && n === i) return null;
      return (n >= i + (d > 0 ? 0 : 1) ? n + d : n) + "|" + res;
    }).filter(Boolean);
  }
  function quitarMesa(R, i) { R.mesas.splice(i, 1); correrMesas(R, i, -1); }
  function meterMesa(R, m) {
    // El bye del pareo va siempre al final.
    const k = m.n === null ? R.mesas.length : (R.mesas.findIndex((x) => x.n === null) + 1 || R.mesas.length + 1) - 1;
    correrMesas(R, k, +1);
    R.mesas.splice(k, 0, m);
    return k;
  }
  // ¿Ya jugaron entre sí en una ronda anterior?
  function yaJugaron(t, r, a, b) {
    for (let k = 0; k < r; k++) for (const m of t.rondas[k].mesas) if ((m.b === a && m.n === b) || (m.b === b && m.n === a)) return k;
    return -1;
  }
  const activo = (t, r, id) => { const j = (t.jugadores || []).find((x) => x.id === id); return !!j && !(j.retiradoDespuesDe != null && r >= j.retiradoDespuesDe); };
  function repetidasDe(t, r, mesas) {
    const out = [];
    for (const m of mesas) if (m && m.n != null) { const k = yaJugaron(t, r, m.b, m.n); if (k >= 0) out.push({ b: m.b, n: m.n, ronda: k + 1 }); }
    return out;
  }
  function entra(R, id) { if (R.ausencias) delete R.ausencias[id]; }
  function sale(R, id) { if (R.ausencias) delete R.ausencias[id]; if (R.tarde) delete R.tarde[id]; }
  function modificarRonda(t, r, op) {
    if (!sePuedeModificar(t, r)) return { error: "noSePuede" };
    const R = t.rondas[r];
    if (op.tipo === "colores") {
      const m = R.mesas[op.mesa];
      if (!m || m.n == null) return { error: "sinRival" };
      if (mesaTocada(m)) return { error: "conResultado", mesa: op.mesa };
      [m.b, m.n] = [m.n, m.b];
      m.aMano = true;
      return { ok: true, repetidas: [] };
    }
    if (op.tipo === "intercambiar") {
      const { a, b } = op;
      if (!a || !b || a === b) return { error: "mismo" };
      if (!activo(t, r, a) || !activo(t, r, b)) return { error: "retirado" };
      const pa = dondeJuega(R, a), pb = dondeJuega(R, b);
      if (!pa && !pb) return { error: "ningunoJuega" };
      for (const p of [pa, pb]) if (p && mesaTocada(R.mesas[p.i])) return { error: "conResultado", mesa: p.i };
      if (pa && pb && pa.i === pb.i) return modificarRonda(t, r, { tipo: "colores", mesa: pa.i });
      if (pa) { R.mesas[pa.i][pa.lado] = b; R.mesas[pa.i].aMano = true; }
      if (pb) { R.mesas[pb.i][pb.lado] = a; R.mesas[pb.i].aMano = true; }
      if (!pa) { entra(R, a); sale(R, b); }
      if (!pb) { entra(R, b); sale(R, a); }
      return { ok: true, repetidas: repetidasDe(t, r, [pa && R.mesas[pa.i], pb && R.mesas[pb.i]]) };
    }
    if (op.tipo === "sacar") {
      const p = dondeJuega(R, op.id);
      if (!p) return { error: "noJuega" };
      const m = R.mesas[p.i];
      if (mesaTocada(m)) return { error: "conResultado", mesa: p.i };
      const rival = m.n == null ? null : p.lado === "b" ? m.n : m.b;
      quitarMesa(R, p.i);
      sale(R, op.id);
      if (rival) sale(R, rival);
      return { ok: true, repetidas: [], sinRival: rival };
    }
    if (op.tipo === "mesa") {
      const { b } = op, n = op.n == null ? null : op.n;
      if (!b || b === n) return { error: "mismo" };
      for (const id of [b, n]) {
        if (id == null) continue;
        if (!activo(t, r, id)) return { error: "retirado" };
        if (dondeJuega(R, id)) return { error: "yaJuega" };
      }
      if (n === null && R.mesas.some((x) => x.n === null)) return { error: "yaHayBye" };
      const nueva = { b, n, r: null, aMano: true };
      entra(R, b);
      if (n) entra(R, n);
      const k = meterMesa(R, nueva);
      return { ok: true, mesa: k, repetidas: repetidasDe(t, r, [nueva]) };
    }
    if (op.tipo === "mover") {
      // Subir o bajar una mesa en la lista (el «fila −1 / fila +1» de
      // Swiss-Manager). El bye del pareo no se mueve y nada pasa debajo de él.
      const i = op.mesa, j = op.mesa + (op.d < 0 ? -1 : 1);
      const a = R.mesas[i], b = R.mesas[j];
      if (!a || !b || a.n == null || b.n == null) return { error: "noSeMueve" };
      R.mesas[i] = b; R.mesas[j] = a;
      cambiarMesasDeLugar(R, i, j);
      a.aMano = true; b.aMano = true;
      return { ok: true, mesa: j, repetidas: [] };
    }
    return { error: "noSePuede" };
  }
  // Lo que apunta a las mesas i y j (de 0) se cambia de una a la otra, como
  // las mesas mismas.
  function cambiarMesasDeLugar(R, i, j) {
    const cambia = (n1) => (n1 === i + 1 ? j + 1 : n1 === j + 1 ? i + 1 : n1);
    const correr = (lista) => (lista || []).map((x) => (x.mesa === i + 1 || x.mesa === j + 1 ? Object.assign({}, x, { mesa: cambia(x.mesa) }) : x));
    if (R.incidencias) R.incidencias = correr(R.incidencias);
    if (R.discrepancias) R.discrepancias = correr(R.discrepancias);
    if (R.deCamaras) R.deCamaras = correr(R.deCamaras);
    if (R.confirmadas) R.confirmadas = R.confirmadas.map((k) => {
      const [m, res] = String(k).split("|");
      const n = Number(m);
      return (n === i ? j : n === j ? i : n) + "|" + res;
    });
  }
  // Quienes pueden entrar a la ronda: los que siguen en el torneo y no
  // tienen mesa.
  function sinMesa(t, r) {
    const R = t.rondas[r];
    return (t.jugadores || []).filter((j) => activo(t, r, j.id) && !dondeJuega(R, j.id)).map((j) => j.id);
  }

  // ---------- Los certificados de los árbitros ----------
  // Uno por persona que arbitró algún torneo del evento, con sus cargos.
  function certificadosArbitro(evento, torneos) {
    const porNombre = new Map();
    const sumar = (nombre, cargo, t) => {
      const n = String(nombre || "").trim();
      if (!n) return;
      const k = clave(n);
      if (!porNombre.has(k)) porNombre.set(k, { nombre: n, evento: evento.nombre, cargos: [], fecha: t.fechaInicio || evento.creado || "", rondas: 0 });
      const x = porNombre.get(k);
      x.cargos.push({ cargo, torneo: nombreTorneo(t), rondas: t.rondas.length });
      x.rondas = Math.max(x.rondas, t.rondas.length);
    };
    for (const t of torneos) {
      sumar(t.arbitro, "Árbitro principal", t);
      for (const a of String(t.arbitroAdjunto || "").split(/[;,]/)) sumar(a, "Árbitro adjunto", t);
    }
    return [...porNombre.values()];
  }
  function textoCertificadoArbitro(c) {
    const porCargo = new Map();
    for (const x of c.cargos) { if (!porCargo.has(x.cargo)) porCargo.set(x.cargo, []); porCargo.get(x.cargo).push(x.torneo + " (" + x.rondas + " rondas)"); }
    return {
      encabezado: c.evento,
      titulo: "Certificado de arbitraje",
      otorga: "Se hace constar que",
      nombre: c.nombre,
      motivo: [...porCargo].map(([cargo, ts]) => "fue " + cargo.toLowerCase() + " de " + ts.join(", ")).join("; y ") + (fechaTexto(c.fecha) ? ", el " + fechaTexto(c.fecha) : "") + ".",
    };
  }

  // ---------- Mi centro, en el enlace del evento ----------
  // Los de un centro educativo en todos los torneos (de la vista del evento:
  // la clasificación ya trae el centro de cada fila).
  function delCentro(vista, centro) {
    const k = clave(centro);
    if (!k) return [];
    return (vista.torneos || []).map((x) => ({ torneo: x.nombre, filas: (x.clasificacion || []).filter((f) => clave(f.i) === k) })).filter((x) => x.filas.length);
  }
  function centrosDeVista(vista) {
    const m = new Map();
    for (const x of vista.torneos || []) for (const f of x.clasificacion || []) if (f.i && !m.has(clave(f.i))) m.set(clave(f.i), f.i);
    return [...m.values()].sort((a, b) => a.localeCompare(b, "es"));
  }

  // ---------- Las marcas de las incidencias en el pareo ----------
  // Lo que se anotó contra un jugador en esta ronda (es decir, en esta
  // partida): «i» por cada jugada ilegal (art. 7.5) y «!» por cada otra
  // irregularidad. La segunda ilegal pierde la partida (art. 7.5.5): por eso
  // se cuentan por ronda, no en todo el torneo. Las correcciones de un
  // resultado y las apelaciones no marcan a nadie.
  const NO_MARCA = new Set(["correccion", "apelacion"]);
  function marcasIncidencias(R) {
    const out = new Map();
    for (const x of (R && R.incidencias) || []) {
      if (!x.jugador || NO_MARCA.has(x.tipo)) continue;
      const m = out.get(x.jugador) || { ilegales: 0, irregularidades: 0, items: [] };
      if (x.articulo === "ilegal") m.ilegales++; else m.irregularidades++;
      m.items.push(x);
      out.set(x.jugador, m);
    }
    return out;
  }
  const textoMarca = (m) => (m ? "i".repeat(m.ilegales) + "!".repeat(m.irregularidades) : "");

  const api = {
    marcasIncidencias, textoMarca,
    ARTICULOS, articuloTexto, revisarPareo, aplicarMesasFijas, sePuedeModificar, modificarRonda, sinMesa, dondeJuega,certificadosArbitro, textoCertificadoArbitro, delCentro, centrosDeVista, CARGOS_FIRMA,
    configuracionDe, textoConfiguracion, cambiosDeConfiguracion,
    celdaCruzada, ausenciasDe, TIPO_AUSENCIA, justificadaTexto,
    sorpresas, proximaRonda, informePrensa, buscarEnHistorial, DIFERENCIA_SORPRESA,
    compararAnioAnterior,
    revisarCierre,
    aplicarDesempate, resolverDesempate, empatadosEnCorte, segundosIncremento, duracionRonda, horario, porDireccion, constancias, textoConstancia,
    medallero, estadisticas, compararEtapa, minutosBase, estadoRetraso, incidenciasDe, NOMBRE_INCIDENCIA,
    SIGUIENTE, NOMBRE_ETAPA, ENCABEZADOS, FORMATO_RESPALDO, cupo, clasificados, terminado, acta, informe, filasClasificados,
    lugarTexto, siguienteDe, podio, especialesDe, premiacion, diplomas, textoDiploma, pendientes, respaldo, esRespaldo, vistaTorneo, vistaEvento, inscritosVista, tablerosVista, mejoresVista, marcarTiempos, duraciones, mesaFisica, mesasQueNecesita, numerarSala, rondasCompletas, totalRondas, nombreTorneo,
  };
  if (enNode) module.exports = api;
  else raiz.PareoEvento = api;
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */
