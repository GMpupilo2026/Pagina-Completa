/* Simulación del Pareo Integral nuevo. Datos inventados; nada se guarda en
 * ningún torneo. Solo recuerda (en este navegador) qué mejoras dejaste
 * prendidas. */
(function () {
  "use strict";

  // ---------- Las mejoras que se pueden prender y apagar ----------
  const MEJORAS = [
    { id: "aspecto", t: "Aspecto nuevo, como el panel de la Academia", d: "Barra lateral oscura en vez de pestañas, y una portada del torneo con tarjetas de colores y «Lo que viene».", ver: "inicio" },
    { id: "siguiente", t: "«Lo siguiente» arriba", d: "Un recuadro que dice qué toca ahora según el momento del torneo (revisar inscripciones, anotar lo que falta, emparejar, cerrar) con el botón que lo hace.", ver: "inicio" },
    { id: "botones", t: "Botones de Rondas agrupados", d: "En vez de 11 botones iguales: Imprimir ▾ y Compartir ▾, y «Deshacer el emparejamiento» aparte, en ⋯ Más, con confirmación.", ver: "rondas" },
    { id: "orden", t: "Cada ficha empieza por lo que se usa", d: "Jugadores abre con la lista de inscritos (y «Agregar» como botón). Torneo, ya emparejada la ronda 1, abre con los datos y pliega «Subir la lista» y lo de los JDE.", ver: "jugadores" },
    { id: "archivos", t: "Archivos partido y menú Herramientas", d: "Archivos queda con lo de este torneo y una zona de peligro aparte. El comprobador, el generador, abrir otro torneo y los créditos pasan a Herramientas.", ver: "archivos" },
    { id: "explicaciones", t: "Explicaciones plegadas y sin repetir", d: "Los párrafos largos pasan a un «¿Cómo funciona?» que se abre si hace falta, y el enlace en vivo queda en un solo lugar.", ver: "rondas" },
    { id: "estado", t: "Fichas con su estado", d: "Cada ficha dice si hay algo pendiente sin entrar: «Rondas 4/7 · faltan 4», «Jugadores 38 · 6 por revisar».", ver: "rondas" },
    { id: "barra", t: "Barra de arriba más corta", d: "Las dos líneas de «sin internet» y «guardado en este navegador» pasan a la barra de estado de abajo.", ver: "inicio" },
  ];

  const LLAVE = "sim_pareo_mejoras_v1";
  const estado = { vista: "inicio", etapa: "jugando", ronda: null, mejoras: {}, agregarAbierto: false };
  MEJORAS.forEach((m) => { estado.mejoras[m.id] = true; });
  try {
    const g = JSON.parse(localStorage.getItem(LLAVE) || "null");
    if (g && g.mejoras) Object.assign(estado.mejoras, g.mejoras);
    if (g && g.etapa) estado.etapa = g.etapa;
  } catch (e) { /* sin almacenamiento, empieza todo nuevo */ }
  const guardar = () => { try { localStorage.setItem(LLAVE, JSON.stringify({ mejoras: estado.mejoras, etapa: estado.etapa })); } catch (e) { } };
  const M = (id) => !!estado.mejoras[id];

  // ---------- Datos inventados ----------
  function azar(semilla) {
    let a = semilla >>> 0;
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const NOMBRES = ["Valeria", "Mateo", "Sofía", "Santiago", "Camila", "Sebastián", "Isabella", "Daniel", "Mariana", "Gabriel", "Lucía", "Diego", "Ximena", "Andrés", "Emilia", "Joaquín", "Natalia", "Tomás", "Fernanda", "Adrián"];
  const APELLIDOS = ["Mora", "Rojas", "Jiménez", "Vargas", "Solís", "Quesada", "Castro", "Araya", "Chaves", "Brenes", "Campos", "Ulate", "Villalobos", "Salas", "Méndez", "Zúñiga"];
  const INSTITUCIONES = ["Escuela Central", "Liceo del Sur", "Colegio Montaña", "Club Peón Pasado", "Academia Ajedrez Integral", "Escuela Los Robles"];
  const CATEGORIAS = ["Sub-10", "Sub-12", "Sub-14", "Libre"];
  const R0 = azar(20261119);
  const JUGADORES = Array.from({ length: 38 }, (_, i) => ({
    id: i + 1,
    nombre: APELLIDOS[Math.floor(R0() * 16)] + " " + APELLIDOS[Math.floor(R0() * 16)] + ", " + NOMBRES[Math.floor(R0() * 20)],
    inst: INSTITUCIONES[Math.floor(R0() * 6)],
    cat: CATEGORIAS[Math.floor(R0() * 4)],
    elo: R0() < 0.2 ? 0 : 1100 + Math.floor(R0() * 900),
  })).sort((a, b) => b.elo - a.elo).map((j, i) => Object.assign(j, { id: i + 1 }));
  const PREINSCRITOS = ["Brenes Salas, Emilia", "Ulate Mora, Tomás", "Castro Vargas, Lucía", "Campos Rojas, Diego", "Méndez Araya, Ximena", "Solís Chaves, Andrés"];
  const RONDAS_TOTALES = 7;
  const PENDIENTES = [2, 7, 10, 16]; // mesas 3, 8, 11 y 17
  const ETAPAS = {
    antes: { completas: 0, parcial: false },
    jugando: { completas: 3, parcial: true },
    completa: { completas: 4, parcial: false },
    terminado: { completas: 7, parcial: false },
  };
  const HORAS = ["8:30", "9:40", "10:50", "13:00", "14:10", "15:20", "16:30"];

  function simular(etapa) {
    const cfg = ETAPAS[etapa];
    const R = azar(77);
    const js = JUGADORES.map((j) => Object.assign({}, j, { pts: 0, hist: [] }));
    const porId = new Map(js.map((j) => [j.id, j]));
    const rondas = [];
    const total = cfg.completas + (cfg.parcial ? 1 : 0);
    for (let r = 0; r < total; r++) {
      const orden = [...js].sort((a, b) => b.pts - a.pts || b.elo - a.elo);
      const mesas = [];
      for (let i = 0; i < orden.length; i += 2) {
        let b = orden[i], n = orden[i + 1];
        if (((i / 2) + r) % 2) [b, n] = [n, b];
        const p = 1 / (1 + Math.pow(10, ((n.elo || 1200) - (b.elo || 1200)) / 400));
        const u = R();
        let res = Math.abs(u - p) < 0.12 ? "½-½" : (u < p ? "1-0" : "0-1");
        const enJuego = cfg.parcial && r === total - 1;
        if (enJuego && PENDIENTES.includes(i / 2)) res = null;
        mesas.push({ mesa: i / 2 + 1, b: b.id, n: n.id, pb: b.pts, pn: n.pts, res });
      }
      for (const m of mesas) {
        const b = porId.get(m.b), n = porId.get(m.n);
        if (m.res) { b.pts += m.res === "1-0" ? 1 : m.res === "½-½" ? 0.5 : 0; n.pts += m.res === "0-1" ? 1 : m.res === "½-½" ? 0.5 : 0; }
        b.hist.push({ op: n.id, col: "b", res: m.res ? (m.res === "1-0" ? "1" : m.res === "0-1" ? "0" : "½") : "·" });
        n.hist.push({ op: b.id, col: "n", res: m.res ? (m.res === "0-1" ? "1" : m.res === "1-0" ? "0" : "½") : "·" });
      }
      rondas.push(mesas);
    }
    js.forEach((j) => { j.bh = j.hist.reduce((s, h) => s + porId.get(h.op).pts, 0); });
    const clas = [...js].sort((a, b) => b.pts - a.pts || b.bh - a.bh || b.elo - a.elo);
    return { rondas, clas, porId, total, cfg };
  }

  // ---------- Utilidades ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pts = (x) => (x % 1 ? Math.floor(x) + "½" : String(x)).replace(/^0½$/, "½");
  const $ = (s, r) => (r || document).querySelector(s);
  let temporizador;
  function avisar(t) { const a = $("#aviso"); a.textContent = t; a.classList.add("ver"); clearTimeout(temporizador); temporizador = setTimeout(() => a.classList.remove("ver"), 2600); }
  function preguntar(titulo, texto, si, no) {
    return new Promise((ok) => {
      const d = $("#dialogo");
      $("#dialogo-titulo").textContent = titulo; $("#dialogo-texto").textContent = texto;
      $("#dialogo-si").textContent = si; $("#dialogo-no").textContent = no;
      const fin = (v) => { d.close(); ok(v); };
      $("#dialogo-si").onclick = () => fin(true); $("#dialogo-no").onclick = () => fin(false);
      d.showModal(); $("#dialogo-no").focus();
    });
  }
  const explicacion = (texto) => M("explicaciones")
    ? `<details class="como"><summary>¿Cómo funciona?</summary><p>${texto}</p></details>`
    : `<p class="explica">${texto}</p>`;

  // ---------- Lo que toca ahora ----------
  function loSiguiente(s) {
    const e = estado.etapa;
    if (e === "antes") return { chips: ["Antes de la ronda 1", "38 inscritos"], titulo: "Revisa las 6 preinscripciones y empareja la ronda 1", texto: "Llegaron 6 inscripciones por el formulario. Cuando las aceptes o rechaces, el torneo está listo para la primera ronda.", botones: [["Revisar preinscripciones", "ir:jugadores"], ["Emparejar la ronda 1", "simula:Emparejar la ronda 1"]] };
    if (e === "jugando") return { chips: ["Ronda 4 de 7 en juego", "Empezó a las " + HORAS[3]], titulo: "Faltan 4 resultados de la ronda 4", texto: "Mesas 3, 8, 11 y 17. Cuando estén, puedes emparejar la ronda 5 (a las " + HORAS[4] + ").", botones: [["Anotar los que faltan", "ir:rondas"], ["Ver la clasificación", "ir:clasificacion"]] };
    if (e === "completa") return { chips: ["Ronda 4 de 7 completa", "19 de 19 resultados"], titulo: "Ronda 4 completa: empareja la ronda 5", texto: "Todos los resultados están anotados. La ronda 5 está programada a las " + HORAS[4] + ".", botones: [["Emparejar la ronda 5", "simula:Emparejar la ronda 5"], ["Imprimir la clasificación", "simula:Imprimir la clasificación"]] };
    return { chips: ["Torneo terminado", "7 de 7 rondas"], titulo: "Ganó " + s.clas[0].nombre.split(", ").reverse().join(" ") + ": toca la premiación", texto: "Revisa los premios especiales, baja el TRF para FIDE y manda el informe.", botones: [["Ver la premiación", "ir:clasificacion"], ["Bajar el TRF para FIDE", "ir:archivos"]] };
  }

  function insignias(s) {
    const e = estado.etapa;
    return {
      jugadores: e === "antes" ? { t: "38 · 6 por revisar", alerta: true } : { t: "38" },
      rondas: e === "antes" ? { t: "sin empezar" } : e === "jugando" ? { t: "4/7 · faltan 4", alerta: true } : e === "completa" ? { t: "4/7 ✓" } : { t: "7/7 ✓" },
      clasificacion: e === "antes" ? null : { t: "tras R" + (e === "jugando" ? 3 : s.cfg.completas) },
    };
  }

  // ---------- Las vistas ----------
  const VISTAS = [
    { id: "inicio", t: "Portada", ico: "🏠", soloNuevo: true },
    { id: "torneo", t: "Torneo", ico: "📋" },
    { id: "jugadores", t: "Jugadores", ico: "👥" },
    { id: "rondas", t: "Rondas", ico: "♟️" },
    { id: "clasificacion", t: "Clasificación", ico: "🏆" },
    { id: "cruzada", t: "Tabla cruzada", ico: "▦" },
    { id: "archivos", t: "Archivos", tViejo: "Archivos y comprobador", ico: "💾" },
    { id: "herramientas", t: "Herramientas", ico: "🧰", soloArchivos: true },
  ];
  const visible = (v) => (!v.soloNuevo || M("aspecto")) && (!v.soloArchivos || M("archivos"));

  function vistaInicio(s) {
    const sig = loSiguiente(s);
    const e = estado.etapa;
    const anotados = e === "jugando" ? 15 : e === "antes" ? 0 : 19;
    const lider = s.clas[0];
    const rondaTxt = e === "antes" ? "0 de 7" : e === "jugando" ? "4 de 7" : e === "completa" ? "4 de 7" : "7 de 7";
    const heroe = M("siguiente") ? `
      <section class="heroe" aria-labelledby="heroe-tit">
        ${sig.chips.map((c) => `<span class="chip">${esc(c)}</span>`).join("")}
        <h2 id="heroe-tit">${esc(sig.titulo)}</h2>
        <p>${esc(sig.texto)}</p>
        <div class="fila">${sig.botones.map((b, i) => `<button type="button" class="btn ${i ? "btn-blanco" : "btn-rosa"}" data-accion="${esc(b[1])}">${esc(b[0])}</button>`).join("")}
          <button type="button" class="btn btn-borde" data-accion="ir:jugadores">Buscar un jugador</button></div>
      </section>` : "";
    const viene = [
      ...(e === "antes" ? [["Hoy", "Cierre de inscripciones", "6 preinscripciones por revisar", true]] : []),
      ...Array.from({ length: RONDAS_TOTALES }, (_, r) => {
        const hecha = r < s.cfg.completas, ahora = s.cfg.parcial && r === s.cfg.completas;
        return [HORAS[r], "Ronda " + (r + 1), hecha ? "Completa" : ahora ? "En juego · faltan 4" : "Por emparejar", ahora, hecha];
      }).filter((x) => !x[4] || e === "terminado").slice(e === "terminado" ? 5 : 0),
      [e === "terminado" ? "Ahora" : "17:40", "Premiación", "Podio y premios especiales", e === "terminado"],
    ].slice(0, 5);
    return `
      <div class="portada">
        <div>
          ${heroe}
          <h2 class="titulo-seccion">El torneo de un vistazo</h2>
          <div class="salas">
            <button type="button" class="sala s-azul" data-accion="ir:jugadores"><span class="s-ico" aria-hidden="true">👥</span><span class="s-tit">Jugadores</span><span class="s-num">38</span><span class="s-det">${e === "antes" ? "6 preinscripciones por revisar" : "De 6 instituciones"}</span></button>
            <button type="button" class="sala s-turquesa" data-accion="ir:rondas"><span class="s-ico" aria-hidden="true">♟️</span><span class="s-tit">Ronda</span><span class="s-num">${rondaTxt}</span><span class="s-det">${e === "antes" ? "Primera a las " + HORAS[0] : e === "terminado" ? "Terminado" : "Empezó a las " + HORAS[3]}</span></button>
            <button type="button" class="sala s-${e === "jugando" ? "naranja" : "verde"}" data-accion="ir:rondas"><span class="s-ico" aria-hidden="true">✍️</span><span class="s-tit">Resultados de la ronda</span><span class="s-num">${anotados} de 19</span><span class="s-det">${e === "jugando" ? "Faltan mesas 3, 8, 11 y 17" : e === "antes" ? "Todavía no hay ronda" : "Todos anotados"}</span></button>
            <button type="button" class="sala s-rojo" data-accion="ir:clasificacion"><span class="s-ico" aria-hidden="true">🏆</span><span class="s-tit">${e === "terminado" ? "Campeón" : "Va primero"}</span><span class="s-num" style="font-size:20px">${e === "antes" ? "—" : esc(lider.nombre)}</span><span class="s-det">${e === "antes" ? "Sin rondas jugadas" : pts(lider.pts) + " puntos"}</span></button>
            <button type="button" class="sala s-morado" data-accion="ir:${M("explicaciones") ? "rondas" : "torneo"}"><span class="s-ico" aria-hidden="true">📱</span><span class="s-tit">En vivo</span><span class="s-num" style="font-size:22px">${e === "antes" ? "Apagado" : "Publicado"}</span><span class="s-det">${e === "antes" ? "Se publica al emparejar la R1" : "Enlace y QR para el público"}</span></button>
            <button type="button" class="sala s-verde" data-accion="ir:rondas"><span class="s-ico" aria-hidden="true">🧑‍⚖️</span><span class="s-tit">Árbitros adjuntos</span><span class="s-num">2</span><span class="s-det">Mesas 1–10 y 11–19</span></button>
          </div>
          <div class="doble">
            <section class="tarjeta"><h2>Avance del torneo</h2><p class="sub">Rondas jugadas de ${RONDAS_TOTALES}</p>
              <div class="barra-avance" role="img" aria-label="${s.cfg.completas} de ${RONDAS_TOTALES} rondas"><span style="width:${(s.cfg.completas / RONDAS_TOTALES) * 100}%"></span></div>
              <dl class="datos"><dt>Rondas completas</dt><dd>${s.cfg.completas} de ${RONDAS_TOTALES}</dd><dt>Partidas anotadas</dt><dd>${s.cfg.completas * 19 + (s.cfg.parcial ? 15 : 0)}</dd><dt>Incidencias</dt><dd>${e === "antes" ? 0 : 2}</dd></dl></section>
            <section class="tarjeta"><h2>Por institución</h2><p class="sub">Cuántos juegan de cada una</p>
              <dl class="datos">${INSTITUCIONES.map((i) => `<dt>${esc(i)}</dt><dd>${JUGADORES.filter((j) => j.inst === i).length}</dd>`).join("")}</dl></section>
          </div>
        </div>
        <aside class="viene" aria-labelledby="viene-tit"><h2 id="viene-tit">Lo que viene</h2><ol>
          ${viene.map((v) => `<li class="${v[3] ? "ahora" : ""}"><div class="cuando">${esc(v[0])}</div><div class="que">${esc(v[1])}</div><div class="det">${esc(v[2])}</div></li>`).join("")}
        </ol></aside>
      </div>`;
  }

  function vistaTorneo() {
    const empezado = estado.etapa !== "antes";
    const subir = `<div class="${M("orden") ? "caja-gris" : "caja-naranja"}"><h3>Subir la lista de jugadores (Word o Excel)</h3>
      ${explicacion("Un .xlsx, .csv o .docx con una fila o un párrafo por jugador. Si una de las primeras filas dice «Nombre», «Institución», «Elo»… se usa esa columna; si no, se lee en el mismo orden de arriba. Si trae sexo, categoría o equipo/individual, te sugiere separarla en un torneo por grupo.")}
      <button type="button" class="btn btn-pri btn-chico" data-accion="simula:Elegir el archivo">Elegir el archivo</button></div>
      <div class="caja-gris"><button type="button" class="btn btn-sec btn-chico" data-accion="simula:Aplicar la configuración de los JDE">Aplicar la configuración de los JDE</button>
      ${explicacion("Deja el sistema según cuántos juegan (todos contra todos con 8 o menos, suizo de al menos 5 rondas con más), el ritmo mínimo de 10 min + 2 s, 1 · ½ · 0 con el bye en 1 y los desempates de FIDE. Solo antes de la ronda 1.")}</div>`;
    const vivo = M("explicaciones") ? "" : `<div class="caja-gris"><h3>Enlace en vivo</h3><p class="explica">Un enlace y un código QR para ver este torneo desde el celular. Es el mismo de «Ver desde el celular», en Rondas.</p><button type="button" class="btn btn-pri btn-chico" data-accion="simula:Prender el enlace en vivo">Prender el enlace en vivo</button></div>`;
    const aviso = `<p class="explica">Todo torneo de Pareo Integral se publica en Torneos en Pareo Integral al emparejar la ronda 1 (nunca la fecha de nacimiento, el sexo ni el ID FIDE). <a href="../privacidad.html" target="_blank" rel="noopener">Política de privacidad</a>.</p>`;
    const datos = `<h2 style="margin:6px 0 12px">Datos del torneo</h2>
      <div class="campos">
        <div class="campo"><label for="c-nom">Nombre del torneo</label><input id="c-nom" value="Torneo Infantil de Noviembre"></div>
        <div class="campo"><label for="c-ciu">Ciudad</label><input id="c-ciu" value="San Isidro de El General"></div>
        <div class="campo"><label for="c-fi">Fecha de inicio</label><input id="c-fi" type="date" value="2026-11-21"></div>
        <div class="campo"><label for="c-ar">Árbitro principal</label><input id="c-ar" value="Oscar Angulo"></div>
        <div class="campo"><label for="c-ri">Ritmo de juego</label><input id="c-ri" value="15 min + 5 s"></div>
        <div class="campo"><label for="c-ro">Número de rondas</label><input id="c-ro" type="number" value="7"></div>
        <div class="campo"><label for="c-si">Sistema</label><select id="c-si"><option>Suizo (Sistema Holandés de FIDE)</option><option>Todos contra todos</option><option>Scheveningen</option><option>Eliminación directa</option></select></div>
        <div class="campo"><label for="c-el">Válido para Elo</label><select id="c-el"><option>Sin decir</option><option>FIDE y Nacional</option><option>Solo Nacional</option></select></div>
      </div>
      <h3 style="margin:18px 0 6px">Desempates, en orden</h3>
      <ol class="explica"><li>Buchholz sin el peor</li><li>Buchholz</li><li>Sonneborn-Berger</li><li>Encuentro directo</li></ol>`;
    if (M("orden") && empezado) {
      return datos + aviso + vivo + `<details class="plegada"><summary>Antes de la ronda 1: subir la lista y configuración de los JDE</summary><p class="explica">Ya se emparejó la ronda 1: esto ya no hace falta, por eso va plegado.</p>${subir}</details>`;
    }
    return `<h2 style="margin-bottom:12px">Datos del torneo</h2>` + subir + aviso + vivo + datos.replace(/<h2[^>]*>Datos del torneo<\/h2>/, "");
  }

  function vistaJugadores(s) {
    const antes = estado.etapa === "antes";
    const pre = antes ? `<section class="caja-naranja"><div class="fila-entre"><h3>Preinscripciones por revisar (6)</h3><button type="button" class="btn btn-pri btn-chico" data-accion="simula:Aceptar las 6">Aceptar las 6</button></div>
      <ul class="explica">${PREINSCRITOS.map((p) => `<li>${esc(p)} · <button type="button" class="btn btn-sec btn-chico" data-accion="simula:Aceptar">Aceptar</button> <button type="button" class="btn btn-sec btn-chico" data-accion="simula:Rechazar">Rechazar</button></li>`).join("")}</ul></section>` : "";
    const abierto = antes || estado.agregarAbierto;
    const formulario = `<div class="campos">
        <div class="campo"><label for="j-nom">Apellidos, nombre</label><input id="j-nom"></div>
        <div class="campo"><label for="j-ins">Institución</label><input id="j-ins"></div>
        <div class="campo"><label for="j-cat">Categoría</label><input id="j-cat"></div>
        <div class="campo"><label for="j-elo">Elo FIDE</label><input id="j-elo" type="number"></div>
      </div><div class="fila" style="margin-top:10px"><button type="button" class="btn btn-pri btn-chico" data-accion="simula:Agregar el jugador">Agregar</button>
      <button type="button" class="btn btn-sec btn-chico" data-accion="simula:Pegar una lista">Pegar una lista</button>
      <button type="button" class="btn btn-sec btn-chico" data-accion="simula:Buscar en la lista de Elo">Buscar en la lista de Elo (FIDE o Nacional)</button></div>`;
    const lista = `<div class="fila-entre" style="margin-bottom:10px"><h2>Inscritos (38)</h2>
        <div class="fila"><input class="buscador" type="search" aria-label="Buscar un jugador" placeholder="Buscar por nombre o institución">
        ${M("orden") ? `<button type="button" class="btn btn-pri btn-chico" data-accion="agregar" aria-expanded="${abierto}">＋ Agregar jugador</button>` : ""}</div></div>
      ${M("orden") && abierto ? `<div class="caja-gris">${formulario}</div>` : ""}
      <div class="tabla-caja"><table class="${M("aspecto") ? "" : "tabla-antigua"}"><thead><tr><th class="num">N.º</th><th>Nombre</th><th>Institución</th><th>Categoría</th><th class="num">Elo</th><th>${M("orden") ? '<span class="sr">Acciones</span>' : "Acciones"}</th></tr></thead><tbody>
      ${JUGADORES.map((j) => `<tr><td class="num">${j.id}</td><td>${esc(j.nombre)}</td><td>${esc(j.inst)}</td><td>${j.cat}</td><td class="num">${j.elo || "—"}</td><td>${M("orden")
        ? `<button type="button" class="btn btn-sec btn-chico btn-cuadrado" data-accion="simula:Editar, retirar o dar bye" aria-label="Más acciones para ${esc(j.nombre)}">⋯</button>`
        : `<button type="button" class="btn btn-sec btn-chico btn-cuadrado" data-accion="simula:Editar">Editar</button> <button type="button" class="btn btn-sec btn-chico btn-cuadrado" data-accion="simula:Retirar">Retirar</button>`}</td></tr>`).join("")}
      </tbody></table></div>`;
    if (M("orden")) return pre + lista;
    return `<h2 style="margin-bottom:10px">Agregar un jugador</h2>${formulario}
      <p class="explica">¿Tienes la lista en Word o Excel? <button type="button" class="btn btn-sec btn-chico" data-accion="ir:torneo">Súbela en la ficha Torneo</button></p>
      <hr style="border:0;border-top:1px solid var(--borde);margin:18px 0">${pre}${lista}`;
  }

  function vistaRondas(s) {
    if (!s.total) return `<h2>Todavía no hay rondas</h2><p class="explica">Al emparejar la ronda 1 el torneo se publica solo en Torneos en Pareo Integral.</p><button type="button" class="btn btn-pri" data-accion="simula:Emparejar la ronda 1">Emparejar la ronda 1</button>`;
    const r = Math.min(estado.ronda == null ? s.total : estado.ronda, s.total);
    const mesas = s.rondas[r - 1];
    const enJuego = s.cfg.parcial && r === s.total;
    const faltan = mesas.filter((m) => !m.res).length;
    const sel = `<div class="rondas-sel" role="group" aria-label="Elegir la ronda">${s.rondas.map((_, i) => `<button type="button" aria-pressed="${i + 1 === r}" data-accion="ronda:${i + 1}" class="${s.cfg.parcial && i + 1 === s.total ? "pend" : ""}">Ronda ${i + 1}</button>`).join("")}</div>`;
    const siguienteBtn = enJuego
      ? `<button type="button" class="btn btn-pri" data-accion="pendiente">Ir a la primera que falta (${faltan})</button>`
      : (s.total < RONDAS_TOTALES ? `<button type="button" class="btn btn-pri" data-accion="simula:Emparejar la ronda ${s.total + 1}">Emparejar la ronda ${s.total + 1}</button>` : "");
    const barra = M("botones") ? `<div class="fila" style="margin-bottom:12px">${siguienteBtn}
        <div class="menu"><button type="button" class="btn btn-sec" data-menu aria-expanded="false">🖨️ Imprimir ▾</button><div class="menu-lista" hidden>
          <button type="button" data-accion="simula:Imprimir la ronda">La ronda (hoja simple)</button><button type="button" data-accion="simula:Plantilla para la pared">Para la pared</button><button type="button" data-accion="simula:Planillas para firmar">Planillas para firmar</button><button type="button" data-accion="simula:Planillas de anotación">Planillas de anotación</button><button type="button" data-accion="simula:Todo para imprimir">Todo junto</button></div></div>
        <div class="menu"><button type="button" class="btn btn-sec" data-menu aria-expanded="false">📲 Compartir ▾</button><div class="menu-lista" hidden>
          <button type="button" data-accion="simula:Ver desde el celular (enlace y QR)">Ver desde el celular (enlace y QR)</button><button type="button" data-accion="simula:Compartir por WhatsApp">Por WhatsApp</button><button type="button" data-accion="simula:Enlace para un árbitro adjunto">Enlace para un árbitro adjunto</button><button type="button" data-accion="simula:Recibir de las cámaras">Recibir de las cámaras</button></div></div>
        <div class="menu menu-derecha" style="margin-left:auto"><button type="button" class="btn btn-sec" data-menu aria-expanded="false" aria-label="Más acciones de la ronda">⋯ Más</button><div class="menu-lista" hidden>
          <button type="button" data-accion="simula:Reimprimir una mesa">Reimprimir una mesa</button><button type="button" class="peligro" data-accion="deshacer:${r}">Deshacer el emparejamiento…</button></div></div>
      </div>` : `<div class="barra-plana">${["Imprimir", "Plantilla para la pared", "Planillas para firmar", "Ver desde el celular", "Compartir por WhatsApp", "Enlace para un árbitro adjunto", "Recibir de las cámaras", "Planillas de anotación", "Todo para imprimir"].map((b) => `<button type="button" class="btn btn-sec" data-accion="simula:${b}">${b}</button>`).join("")}
        <button type="button" class="btn btn-peligro" data-accion="deshacer-ya:${r}">Deshacer el emparejamiento</button></div>`;
    const filas = mesas.map((m) => {
      const b = s.porId.get(m.b), n = s.porId.get(m.n);
      return `<tr class="${!m.res ? "falta" : ""}" id="mesa-${m.mesa}"><td class="num">${m.mesa}</td><td>${esc(b.nombre)}</td><td class="num">${pts(m.pb)}</td>
        <td><select aria-label="Resultado de la mesa ${m.mesa}"><option value="">—</option>${["1-0", "½-½", "0-1"].map((o) => `<option ${o === m.res ? "selected" : ""}>${o}</option>`).join("")}</select> ${!m.res ? '<span class="etq-falta">Falta</span>' : ""}</td>
        <td class="num">${pts(m.pn)}</td><td>${esc(n.nombre)}</td></tr>`;
    }).join("");
    return `${sel}
      <div class="fila-entre" style="margin-bottom:10px"><h2>Ronda ${r} <span class="explica" style="font-weight:400">· ${enJuego ? "faltan " + faltan + " de 19" : "19 de 19 resultados"}</span></h2></div>
      ${barra}
      <div class="fila" style="margin-bottom:6px"><input class="buscador" type="search" aria-label="Buscar una mesa por el nombre" placeholder="Buscar una mesa por el nombre"></div>
      ${explicacion("En cada resultado: 1 gana blancas, 0 gana negras, = tablas; salta solo a la siguiente. Enter en el buscador va a la primera mesa que coincide.")}
      <div class="tabla-caja"><table class="${M("aspecto") ? "" : "tabla-antigua"}"><thead><tr><th class="num">Mesa</th><th>Blancas</th><th class="num">Pts</th><th>Resultado</th><th class="num">Pts</th><th>Negras</th></tr></thead><tbody>${filas}</tbody></table></div>
      ${M("explicaciones")
        ? `<details class="plegada"><summary>Quién no ha llegado e incidencias de la ronda</summary><p class="explica">Anotar la hora en que empezó la ronda, las ausencias y los reclamos o sanciones (salen en el informe oficial).</p><div class="fila"><button type="button" class="btn btn-sec btn-chico" data-accion="simula:Empezó la ronda">Empezó la ronda: anotar la hora</button><button type="button" class="btn btn-sec btn-chico" data-accion="simula:Anotar una incidencia">Anotar una incidencia</button></div></details>`
        : `<div class="caja-gris" style="margin-top:16px"><h3>Quién no ha llegado</h3><p class="explica">Escribe el ritmo en la ficha Torneo para saber cuándo cae el reloj.</p><button type="button" class="btn btn-sec btn-chico" data-accion="simula:Empezó la ronda">Empezó la ronda: anotar la hora</button></div>
           <div class="caja-gris"><h3>Incidencias de la ronda</h3><p class="explica">Reclamos, sanciones y decisiones del árbitro, con su hora y su mesa. Salen en el informe oficial.</p><textarea rows="2" aria-label="Incidencia"></textarea><button type="button" class="btn btn-sec btn-chico" style="margin-top:8px" data-accion="simula:Anotar la incidencia">Anotar la incidencia</button></div>`}`;
  }

  function vistaClasificacion(s) {
    if (estado.etapa === "antes") return `<h2>Clasificación</h2><p class="explica">Aparece cuando se juegue la primera ronda.</p>`;
    const tras = s.cfg.parcial ? s.cfg.completas : s.total;
    const acciones = M("botones")
      ? `<div class="fila"><button type="button" class="btn btn-pri btn-chico" data-accion="simula:Bajar PDF">Bajar PDF</button><div class="menu menu-derecha"><button type="button" class="btn btn-sec btn-chico" data-menu aria-expanded="false">Más ▾</button><div class="menu-lista" hidden><button type="button" data-accion="simula:Imprimir">Imprimir</button><button type="button" data-accion="simula:Para la pared (A3)">Para la pared (A3)</button><button type="button" data-accion="simula:Compartir por WhatsApp">Compartir por WhatsApp</button></div></div></div>`
      : `<div class="fila">${["Bajar PDF", "Imprimir", "Para la pared (A3)", "Compartir por WhatsApp"].map((b) => `<button type="button" class="btn btn-sec btn-chico btn-cuadrado" data-accion="simula:${b}">${b}</button>`).join("")}</div>`;
    return `<div class="fila-entre" style="margin-bottom:12px"><h2>Clasificación tras la ronda ${tras}</h2>${acciones}</div>
      <div class="tabla-caja"><table class="${M("aspecto") ? "" : "tabla-antigua"}"><thead><tr><th class="num">Puesto</th><th>Nombre</th><th>Institución</th><th class="num">Elo</th><th class="num">Pts</th><th class="num">BH</th></tr></thead><tbody>
      ${s.clas.map((j, i) => `<tr><td class="num">${i + 1}</td><td>${esc(j.nombre)}</td><td>${esc(j.inst)}</td><td class="num">${j.elo || "—"}</td><td class="num"><b>${pts(j.pts)}</b></td><td class="num">${pts(j.bh)}</td></tr>`).join("")}
      </tbody></table></div>
      ${explicacion("BH: Buchholz, la suma de los puntos de los rivales. Los desempates van en el orden que pusiste en la ficha Torneo.")}`;
  }

  function vistaCruzada(s) {
    if (estado.etapa === "antes") return `<h2>Tabla cruzada</h2><p class="explica">Aparece cuando se juegue la primera ronda.</p>`;
    const puesto = new Map(s.clas.map((j, i) => [j.id, i + 1]));
    return `<div class="fila-entre" style="margin-bottom:12px"><h2>Tabla cruzada</h2><button type="button" class="btn btn-sec btn-chico" data-accion="simula:Bajar PDF">Bajar PDF</button></div>
      <div class="tabla-caja"><table class="${M("aspecto") ? "" : "tabla-antigua"}"><thead><tr><th class="num">Puesto</th><th>Nombre</th>${s.rondas.map((_, i) => `<th class="num">R${i + 1}</th>`).join("")}<th class="num">Pts</th></tr></thead><tbody>
      ${s.clas.map((j, i) => `<tr><td class="num">${i + 1}</td><td>${esc(j.nombre)}</td>${j.hist.map((h) => `<td class="num">${puesto.get(h.op)}${h.col}${h.res}</td>`).join("")}<td class="num"><b>${pts(j.pts)}</b></td></tr>`).join("")}
      </tbody></table></div>`;
  }

  function vistaArchivos() {
    const este = `<section class="tarjeta"><h2>Este torneo</h2><p class="sub">Lo que se baja o se manda de este torneo.</p>
      <div class="fila"><button type="button" class="btn btn-pri" data-accion="simula:Bajar el TRF para FIDE">Bajar el TRF para FIDE</button><button type="button" class="btn btn-sec" data-accion="simula:Bajar una copia (.json)">Bajar una copia (.json)</button><button type="button" class="btn btn-sec" data-accion="simula:Exportar jugadores (.csv)">Exportar jugadores (.csv)</button>${M("archivos") ? "" : `<button type="button" class="btn btn-peligro" data-accion="borrar">Borrar este torneo</button>`}</div></section>
      <section class="tarjeta"><h2>Publicado en «Torneos en Pareo Integral»</h2>${explicacion("Se publica solo al emparejar la ronda 1 y se pone al día con cada cambio. Sin internet, vuelve a intentar con el próximo cambio.")}<p>${estado.etapa === "antes" ? "Todavía no se publica." : "✓ Publicado y al día."}</p></section>
      <section class="tarjeta"><h2>Historial de cambios</h2><p class="explica">12 cambios hoy. El último: resultado de la mesa 5, a las 11:36.</p></section>`;
    const herramientas = `<section class="tarjeta"><h2>Tu organización</h2><p class="explica">El nombre y el logo que salen en los documentos.</p></section>
      <section class="tarjeta"><h2>Abrir un torneo</h2><p class="explica">Un archivo .json o TRF de otra computadora.</p><button type="button" class="btn btn-sec btn-chico" data-accion="simula:Abrir un torneo">Elegir el archivo</button></section>
      <section class="tarjeta"><h2>Comprobador de emparejamientos</h2><p class="explica">Revisa que un TRF cumpla las reglas del Sistema Holandés de FIDE.</p><div class="fila"><button type="button" class="btn btn-sec btn-chico" data-accion="simula:Comprobar">Comprobar</button><button type="button" class="btn btn-sec btn-chico" data-accion="simula:Comprobar este torneo">Comprobar este torneo</button></div></section>
      <section class="tarjeta"><h2>Generador de torneos al azar</h2><p class="explica">Para practicar o probar.</p><button type="button" class="btn btn-sec btn-chico" data-accion="simula:Generar">Generar y abrirlo acá</button></section>
      <section class="tarjeta"><h2>Con qué está hecho</h2><p class="explica">bbpPairings, chess.js y otras librerías libres.</p></section>`;
    if (!M("archivos")) return este + herramientas;
    return este + `<section class="zona-peligro"><h3>Zona de peligro</h3><p class="explica">Borra el torneo de esta computadora. No se puede deshacer: baja una copia antes.</p><button type="button" class="btn btn-peligro" data-accion="borrar">Borrar este torneo…</button></section>`;
  }

  function vistaHerramientas() {
    return `<h2 style="margin-bottom:6px">Herramientas</h2><p class="explica">Lo que no es de este torneo en particular.</p>` + vistaArchivosHerramientas();
  }
  const vistaArchivosHerramientas = () => {
    const html = (() => { const m = estado.mejoras.archivos; estado.mejoras.archivos = false; const h = vistaArchivos(); estado.mejoras.archivos = m; return h; })();
    return html.slice(html.indexOf('<section class="tarjeta"><h2>Tu organización'));
  };

  // ---------- Pintar ----------
  function pintar() {
    const s = simular(estado.etapa);
    if (!M("aspecto") && estado.vista === "inicio") estado.vista = "rondas";
    if (!M("archivos") && estado.vista === "herramientas") estado.vista = "archivos";
    const ins = M("estado") ? insignias(s) : {};
    const vistas = VISTAS.filter(visible);
    const nombreVista = (v) => (!M("aspecto") && v.tViejo) ? v.tViejo : v.t;
    const etqIns = (v) => ins[v.id] ? `<span class="insignia ${ins[v.id].alerta ? "alerta" : ""}">${esc(ins[v.id].t)}</span>` : "";

    const lateral = M("aspecto") ? `<nav class="lateral" aria-label="Partes del torneo"><ul>
      ${vistas.map((v, i) => `${v.id === "herramientas" ? '<li class="separa" aria-hidden="true"></li>' : ""}<li><button type="button" data-accion="ir:${v.id}" ${estado.vista === v.id ? 'aria-current="page"' : ""}><span class="icono" aria-hidden="true">${v.ico}</span>${esc(nombreVista(v))}${etqIns(v)}</button></li>`).join("")}
      </ul></nav>` : "";

    const herrMenu = M("archivos") && !M("aspecto") ? `<button type="button" class="btn btn-sec" data-accion="ir:herramientas">🧰 Herramientas</button>` : "";
    const cabecera = `<div class="cabecera">
        <div class="avatar" aria-hidden="true">♞</div>
        <div><h1>Torneo Infantil de Noviembre</h1><div class="sub">Suizo · 7 rondas · 15 min + 5 s · San Isidro de El General</div></div>
        <div class="acciones"><label class="sr" for="cambiar">Torneo abierto</label><select id="cambiar"><option>Torneo Infantil de Noviembre</option><option>Abierto de Pérez Zeledón</option><option>Liga escolar · Fecha 3</option></select>
        <button type="button" class="btn btn-pri" data-accion="simula:Nuevo torneo">Nuevo torneo</button>${herrMenu}
        ${M("barra") ? "" : `<button type="button" class="btn btn-sec" data-accion="simula:Archivar torneos">Archivar torneos</button>`}</div>
      </div>
      ${M("barra") ? "" : `<p class="avisos-barra"><label><input type="checkbox"> Solo lo de los JDE</label> &nbsp; <label><input type="checkbox"> Sonido al completar una ronda</label><br>Listo para usar sin internet: se abre, empareja e imprime sin conexión. Lo en vivo, el Elo Nacional y pasar el evento a otra computadora necesitan conexión.<br>Lo que escribes queda guardado solo en este navegador. Para pasarlo a otra computadora o tener una copia, baja el archivo del torneo en «Archivos».</p>`}`;

    const sig = loSiguiente(s);
    const tira = M("siguiente") && estado.vista !== "inicio" ? `<div class="siguiente-tira" role="note"><span aria-hidden="true">👉</span><span><span class="sr">Lo siguiente: </span><b>${esc(sig.titulo)}</b></span><button type="button" class="btn btn-chico" data-accion="${esc(sig.botones[0][1])}">${esc(sig.botones[0][0])}</button></div>` : "";

    const cuerpo = { inicio: vistaInicio, torneo: vistaTorneo, jugadores: vistaJugadores, rondas: vistaRondas, clasificacion: vistaClasificacion, cruzada: vistaCruzada, archivos: vistaArchivos, herramientas: vistaHerramientas }[estado.vista](s);
    const enTarjeta = estado.vista === "inicio" ? cuerpo : (estado.vista === "archivos" || estado.vista === "herramientas") && M("aspecto") ? cuerpo : `<section class="tarjeta">${cuerpo}</section>`;

    const pestanas = M("aspecto") ? "" : `<div class="pestanas" role="tablist" aria-label="Partes del torneo">${vistas.map((v) => `<button type="button" role="tab" aria-selected="${estado.vista === v.id}" data-accion="ir:${v.id}">${esc(nombreVista(v))}${etqIns(v)}</button>`).join("")}</div>`;
    const principal = M("aspecto")
      ? `<main id="principal">${cabecera}${tira}${enTarjeta}</main>`
      : `<main id="principal">${cabecera}${tira}${pestanas}<div class="panel-pestana" role="tabpanel">${cuerpo}</div></main>`;

    const app = $("#app");
    app.className = "app" + (M("aspecto") ? "" : " sin-lateral");
    app.innerHTML = lateral + principal;

    const ronda = s.total ? (s.cfg.parcial ? `Ronda ${s.total} de ${RONDAS_TOTALES} · faltan 4` : `Ronda ${s.total} de ${RONDAS_TOTALES}`) : "Sin empezar";
    let barra = $("#estado");
    if (!barra) { barra = document.createElement("footer"); barra.id = "estado"; barra.className = "estado"; document.body.appendChild(barra); }
    barra.innerHTML = `<div class="estado-in"><span>Torneo Infantil de Noviembre</span><span>38 jugadores</span><span>${ronda}</span>${M("barra") ? `<span title="Se abre, empareja e imprime sin conexión">✓ Funciona sin internet</span><span>Guardado en esta computadora</span>` : ""}<span class="derecha">Guardado a las 11:36 a. m.</span></div>`;

    pintarDecisiones();
  }

  function pintarDecisiones() {
    const prendidas = MEJORAS.filter((m) => M(m.id));
    $("#cuenta-mejoras").textContent = prendidas.length + " de " + MEJORAS.length;
    document.querySelectorAll('input[name="etapa"]').forEach((r) => { r.checked = r.value === estado.etapa; });
    const lista = $("#lista-mejoras");
    if (!lista.childElementCount) {
      lista.innerHTML = MEJORAS.map((m) => `<li data-id="${m.id}"><label><input type="checkbox" data-mejora="${m.id}"> ${esc(m.t)}</label><p>${esc(m.d)}</p><button type="button" class="btn btn-sec btn-chico ver" data-ver="${m.id}">Ver dónde</button></li>`).join("");
    }
    lista.querySelectorAll("li").forEach((li) => {
      const on = M(li.dataset.id);
      li.classList.toggle("prendida", on);
      li.querySelector("input").checked = on;
    });
    $("#resumen-eleccion").textContent = prendidas.length
      ? "Aplicar: " + MEJORAS.map((m, i) => M(m.id) ? (i + 1) : null).filter(Boolean).join(", ") + (prendidas.length < MEJORAS.length ? ". Dejar como está: " + MEJORAS.map((m, i) => M(m.id) ? null : (i + 1)).filter(Boolean).join(", ") + "." : " (todas).")
      : "Ninguna: dejar Pareo como está.";
  }

  function textoEleccion() {
    return "Mi elección para Pareo Integral:\n" + MEJORAS.map((m, i) => (M(m.id) ? "✓ " : "✗ ") + (i + 1) + ". " + m.t).join("\n");
  }

  // ---------- Acciones ----------
  function cerrarMenus(excepto) {
    document.querySelectorAll("[data-menu]").forEach((b) => { if (b !== excepto) { b.setAttribute("aria-expanded", "false"); b.nextElementSibling.hidden = true; } });
  }
  function irA(vista) {
    estado.vista = vista; estado.ronda = null;
    pintar();
    const p = $("#principal"); if (p) p.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  document.addEventListener("click", async (ev) => {
    const menu = ev.target.closest("[data-menu]");
    if (menu) {
      const abierto = menu.getAttribute("aria-expanded") === "true";
      cerrarMenus(menu);
      menu.setAttribute("aria-expanded", String(!abierto));
      menu.nextElementSibling.hidden = abierto;
      if (!abierto) { const p = menu.nextElementSibling.querySelector("button"); if (p) p.focus(); }
      return;
    }
    if (!ev.target.closest(".menu-lista")) cerrarMenus();
    const b = ev.target.closest("[data-accion]");
    if (!b) return;
    cerrarMenus();
    const [tipo, ...resto] = b.dataset.accion.split(":");
    const arg = resto.join(":");
    if (tipo === "ir") irA(arg);
    else if (tipo === "ronda") { estado.ronda = Number(arg); pintar(); }
    else if (tipo === "simula") avisar("Simulación: «" + arg + "» no hace nada todavía.");
    else if (tipo === "agregar") { estado.agregarAbierto = !estado.agregarAbierto; pintar(); const c = $("#j-nom"); if (c) c.focus(); }
    else if (tipo === "pendiente") { const f = document.querySelector("tr.falta"); if (f) { f.scrollIntoView({ behavior: "smooth", block: "center" }); f.querySelector("select").focus(); } }
    else if (tipo === "deshacer") {
      const si = await preguntar("¿Deshacer el emparejamiento de la ronda " + arg + "?", "Se borran los emparejamientos y los resultados ya anotados de esa ronda. Las planillas impresas dejan de servir.", "Sí, deshacerlo", "Dejarlo como está");
      avisar(si ? "Simulación: no se borró nada." : "Quedó como estaba.");
    } else if (tipo === "deshacer-ya") avisar("Como hoy: este botón está junto a «Imprimir» y no queda aparte.");
    else if (tipo === "borrar") {
      const si = await preguntar("¿Borrar «Torneo Infantil de Noviembre»?", "Se borra de esta computadora y no se puede deshacer. Baja una copia antes si la quieres.", "Sí, borrarlo", "No borrar");
      avisar(si ? "Simulación: no se borró nada." : "No se borró.");
    }
  });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { cerrarMenus(); if (!$("#decisiones").hidden) cerrarPanel(); } });

  // Panel de decisiones
  const abrirBtn = $("#abrir-decisiones");
  function abrirPanel() { $("#decisiones").hidden = false; abrirBtn.setAttribute("aria-expanded", "true"); $("#cerrar-decisiones").focus(); }
  function cerrarPanel() { $("#decisiones").hidden = true; abrirBtn.setAttribute("aria-expanded", "false"); abrirBtn.focus(); }
  abrirBtn.addEventListener("click", () => ($("#decisiones").hidden ? abrirPanel() : cerrarPanel()));
  $("#cerrar-decisiones").addEventListener("click", cerrarPanel);
  $("#decisiones").addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.dataset.mejora) { estado.mejoras[t.dataset.mejora] = t.checked; guardar(); pintar(); }
    if (t.name === "etapa") { estado.etapa = t.value; estado.ronda = null; guardar(); pintar(); }
  });
  $("#decisiones").addEventListener("click", async (ev) => {
    const ver = ev.target.closest("[data-ver]");
    if (ver) {
      const m = MEJORAS.find((x) => x.id === ver.dataset.ver);
      if (!M(m.id)) { estado.mejoras[m.id] = true; guardar(); }
      irA(m.ver === "inicio" && !M("aspecto") ? "rondas" : m.ver);
      const p = $("#principal"); if (p) { p.classList.remove("destello"); void p.offsetWidth; p.classList.add("destello"); }
      if (window.innerWidth < 820) cerrarPanel();
      return;
    }
    if (ev.target.id === "todo-nuevo" || ev.target.id === "todo-hoy") {
      const v = ev.target.id === "todo-nuevo";
      MEJORAS.forEach((m) => { estado.mejoras[m.id] = v; }); guardar(); pintar();
    }
    if (ev.target.id === "copiar-eleccion") {
      try { await navigator.clipboard.writeText(textoEleccion()); avisar("Copiada. Pégala en el chat para que la aplique."); }
      catch (e) { avisar("No se pudo copiar: dime los números de la lista."); }
    }
  });

  pintar();
})();
