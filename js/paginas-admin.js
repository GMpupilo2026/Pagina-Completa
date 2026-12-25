/* Las páginas de quien administra, en UNA sola lista.

   La usan dos pantallas:
   - el panel de la Academia (ADMIN_GROUPS de js/clases.js), que las pinta
     como tarjetas por grupo, igual que siempre;
   - admin.html, que las reparte en sus secciones según `zona`: cada página
     sale en la sección de su tema (Personas, Organización, Contenido, Cobros
     y accesos, Informes). Las que no llevan `zona` no salen en admin.html:
     «Administración» es la página misma y «Configuración» es de la cuenta.

   Antes la lista estaba escrita solo en clases.js, y admin.html no llevaba a
   ninguna otra página: quien administraba tenía que ir y volver del panel de
   la Academia para todo lo que no fueran las cuentas. Ver «El panel de
   Administración en seis secciones» en docs/decisiones/paneles.md. */
(function () {
    "use strict";
    if (window.PaginasAdmin) return;

    const GRUPOS = [
        { title: "Administración", tiles: [
            { emoji: "👑", label: "Administración", desc: "Lo urgente, las cuentas, supervisores, profesores, coordinadores y equipos", href: "admin.html" },
            { emoji: "🏫", label: "Academias", desc: "Crea las academias, ponles supervisor y reparte a su gente", href: "academias.html", zona: "organizacion" },
            { emoji: "🌱", label: "Interesados", desc: "Quién preguntó por clases, en qué va cada uno y a quién toca llamar hoy", href: "prospectos.html", zona: "personas" },
            { emoji: "🎁", label: "Premios de las academias", desc: "Lo que cada academia ofrece por Puntos Ajedrez y lo que hay por entregar", href: "premios-academia.html", zona: "organizacion" },
            { emoji: "🏅", label: "Ficha JDN 2027", desc: "La inscripción a los Juegos Deportivos Nacionales: la ficha lista para firmar y su carpeta en el Drive", href: "jdn.html", zona: "personas" },
        ] },
        { title: "Supervisión y coordinación", tiles: [
            { emoji: "🧑‍🏫", label: "Supervisión de profesores", desc: "Qué hizo cada profesor en el mes —clases, tareas, exámenes— y su informe mensual", href: "supervision.html", zona: "organizacion" },
            { emoji: "🧭", label: "Coordinación", desc: "Los profesores y sus alumnos: quién es quién, cómo entra y cómo se ordena", href: "coordinacion.html", zona: "organizacion" },
            { emoji: "📊", label: "Informes", desc: "El progreso de todos los alumnos, tema por tema, y los informes a la casa", href: "informes.html", zona: "informes" },
            { emoji: "🩺", label: "Justificaciones de ausencia", desc: "Por qué faltó cada alumno a clase, con sus documentos", href: "justificaciones.html", zona: "personas" },
            { emoji: "📈", label: "Tablero por academia", desc: "Clases, alumnos, informes, gasto de IA y cobros de cada academia", href: "tablero-academias.html", zona: "informes" },
            { emoji: "📄", label: "Reportes de actividades", desc: "El informe de lo que pasó en clase en un periodo, en Word y PDF", href: "reportes.html", zona: "informes" },
        ] },
        /* Todos los formularios juntos: los que se arman, el pedido de
           ingreso y las encuestas. Las inscripciones a torneos van con
           Torneos, que es donde se las busca. */
        { title: "Formularios", tiles: [
            { emoji: "⭐", label: "Satisfacción con los profesores", desc: "Qué opina el alumnado de cada profesor y quién dice que se va", href: "satisfaccion.html", zona: "informes" },
            { emoji: "🦯", label: "Encuestas anónimas de cursos", desc: "Sin iniciar sesión y accesibles con lector de pantalla: deserción, forma de enseñar y expectativas", href: "encuestas-curso.html", zona: "informes" },
            { emoji: "📋", label: "Formularios de inscripción", desc: "Arma un formulario, compártelo por enlace y baja las respuestas", href: "formularios.html", zona: "personas" },
            { emoji: "📝", label: "Solicitudes de la Academia", desc: "Quien pidió unirse: aprobar crea la cuenta, rechazar invita a un plan pago", href: "solicitudes.html", zona: "personas" },
        ] },
        { title: "Cobros y accesos", tiles: [
            { emoji: "💳", label: "Cobros", desc: "Mensualidades: quién está al día, registrar pagos y activar o apagar cuentas", href: "mensualidades.html", zona: "cobros" },
            { emoji: "🎟️", label: "Accesos y cupos", desc: "Los paquetes de acceso y los cupos de cada academia", href: "accesos.html", zona: "cobros" },
            { emoji: "🔑", label: "Licencias de herramientas", desc: "Genera y controla las licencias de las herramientas", href: "licencias.html", zona: "cobros" },
            { emoji: "🧑‍⚖️", label: "Mis árbitros", desc: "Crea las cuentas de tus árbitros y elige qué herramientas puede usar cada uno", href: "mis-arbitros.html", zona: "cobros" },
            { emoji: "🏷️", label: "Precios", desc: "La tabla para enseñar a una academia o un colegio", href: "precios.html", zona: "cobros" },
            { emoji: "🎁", label: "Prueba gratis", desc: "Crear los 5 días de prueba (la de autoservicio se abre sola desde la página)", href: "prueba-gratis.html", zona: "cobros" },
            { emoji: "🛒", label: "Tienda de materiales", desc: "El catálogo de venta: todavía no está abierta al público", href: "tienda.html", zona: "cobros" },
        ] },
        { title: "Resultados de las pruebas", tiles: [
            { emoji: "🧭", label: "Diagnósticos de nivel", desc: "El nivel medido de cada alumno y dónde está floja cada clase", href: "informes.html?tema=diagnostico", zona: "informes" },
            { emoji: "🌐", label: "Diagnósticos del público", desc: "Quién hizo el diagnóstico sin cuenta: contactos para invitar a la Academia", href: "informes.html?tema=diagnostico-publico", zona: "informes" },
            { emoji: "⚖️", label: "Examen de arbitraje", desc: "El del equipo docente, con el detalle de cada respuesta", href: "arbitraje.html", zona: "informes" },
            { emoji: "🌐", label: "Arbitraje del público", desc: "Quiénes lo hicieron sin cuenta y a quién falta responder", href: "informes.html?tema=arbitraje", zona: "informes" },
        ] },
        { title: "Torneos", tiles: [
            { emoji: "🏅", label: "Inscripciones a torneos en línea", desc: "Las respuestas del formulario de inscripcion.html", href: "inscripciones.html", zona: "contenido" },
            { emoji: "⚔️", label: "Sala de arena", desc: "Equipos de estudiantes de las inscripciones, sus usuarios y claves, y las arenas que juegan en sala.html", href: "sala-admin.html", zona: "contenido" },
            { emoji: "🛡️", label: "Moderación de Pareo Integral", desc: "Los reportes de la lista pública de torneos, el sello «Verificado» de los organizadores y los torneos ocultos", href: "admin-pareo.html", zona: "contenido" },
            { emoji: "🎥", label: "Notara: varias cámaras en una computadora", desc: "Prueba: todas las cámaras de una computadora a la vez, cada una en su mesa del torneo", href: "camaras.html", zona: "contenido" },
            { emoji: "📷", label: "Notara: la cámara que lee el tablero", desc: "Prueba: el celular encima de un tablero de verdad lee las casillas y anota las jugadas", href: "camara-tablero.html", zona: "contenido" },
            { emoji: "🔎", label: "Ficha del jugador federado", desc: "Busca a una persona: su historial de torneos de chess-results, su rendimiento y su Elo nacional", href: "admin-jugador.html", zona: "contenido" },
            { emoji: "♟️", label: "Inscritos al Metropolitano 2026", desc: "Las inscripciones al torneo de la FCA: datos, foto, comprobante, pago verificado y gafete de cada jugador", href: "metropolitano-inscritos.html", zona: "contenido" },
            { emoji: "🎫", label: "Acreditación del Metropolitano 2026", desc: "En la entrada del torneo: escanear el QR del gafete o buscar por nombre, código o placa, y marcar quién llegó", href: "metropolitano-acreditacion.html", zona: "contenido" },
            { emoji: "🛍️", label: "Guarda de dispositivos del Metropolitano 2026", desc: "En la entrada de la sala: guardar los celulares y aparatos en bolsas numeradas con el QR del gafete, devolverlos y bajar las fichas para imprimir", href: "metropolitano-guarda.html", zona: "contenido" },
            { emoji: "🛏️", label: "Albergue del Metropolitano 2026", desc: "Repartir a quienes se hospedan en las habitaciones del Estadio Nacional, con el mapa de los dos pisos; nadie ve la suya hasta que se confirma", href: "metropolitano-albergue.html", zona: "contenido" },
            { emoji: "🚧", label: "Portón del parqueo del Metropolitano 2026", desc: "Para quien cuida el portón: se escribe la placa y la pantalla dice si tiene acceso o no", href: "metropolitano-porton.html", zona: "contenido" },
            { emoji: "🚗", label: "Acceso vehicular del Metropolitano 2026", desc: "En el portón del parqueo: quién tiene derecho a entrar cada día, buscar la placa y anotar la entrada para que un espacio no entre dos veces", href: "metropolitano-parqueo.html", zona: "contenido" },
            { emoji: "📰", label: "Publicar pareos y partidas del Metropolitano 2026", desc: "Elige qué rondas, qué datos y qué partidas se ven en la página pública del torneo", href: "metropolitano-publicar.html", zona: "contenido" },
            { emoji: "♟️", label: "Inscritos para el pareo del Metropolitano 2026", desc: "La lista de jugadores de cada torneo en Excel, con el formato de la lista de Elo de la FCA para Swiss-Manager", href: "metropolitano-pareo.html", zona: "contenido" },
            { emoji: "📋", label: "Organización del Metropolitano 2026", desc: "La checklist del equipo organizador: tareas con fecha, a quién le toca cada una, quién la marcó y el historial; aquí se arma el equipo", href: "metropolitano-organizacion.html", zona: "contenido" },
            { emoji: "📦", label: "Materiales del Metropolitano 2026", desc: "Tableros, relojes, mesas, sillas, manteles y numeración, contados solos con los inscritos; con un enlace privado para solo mirar", href: "metropolitano-materiales.html", zona: "contenido" },
            { emoji: "🪪", label: "Creación de gafetes", desc: "Los gafetes de un evento desde un Excel: diseño con vista previa y PDF listo para la imprenta", href: "gafetes.html", zona: "contenido" },
            { emoji: "🏅", label: "Selección por parámetros", desc: "La selección CODICADER desde chess-results, en vivo ronda a ronda", href: "seleccion-codicader.html", zona: "contenido" },
            { emoji: "🏆", label: "Resultados JDN por comité", desc: "Medallero y ficha de cada comité en los Juegos Deportivos Nacionales, de 2018 a hoy", href: "jdn-comites.html", zona: "contenido" },
            { emoji: "🎓", label: "Resultados universitarios por universidad", desc: "Medallero y ficha de cada universidad en los JUNCOS, CONARE, FEDEU, FECUNDE y JUDUCA, de 2010 a hoy", href: "universidades.html", zona: "contenido" },
            { emoji: "📅", label: "Torneos universitarios de Costa Rica", desc: "Todos los torneos universitarios de chess-results, entre universidades y de cada una, con su podio", href: "torneos-universitarios.html", zona: "contenido" },
            { emoji: "📋", label: "Proyección JDN por comité", desc: "Quién sigue en carrera por comité para la próxima eliminatoria, cruzado con su actividad 2026 en chess-results", href: "jdn-proyeccion.html", zona: "contenido" },
        ] },
        { title: "Herramientas", tiles: [
            { emoji: "🧑‍⚖️", label: "Panel de arbitraje", desc: "Los seminarios, la sala de seminario en vivo y todas las herramientas de arbitraje, en un solo lugar", href: "arbitro.html", zona: "contenido" },
            { emoji: "⚖️", label: "Seminarios de arbitraje", desc: "Arma un seminario con su programa y sus clases, sube las diapositivas en PDF y da acceso a los participantes", href: "seminarios-admin.html", zona: "contenido" },
            { emoji: "♟️", label: "Pareo Integral", desc: "Empareja un torneo con el Sistema Holandés de FIDE: rondas, resultados, desempates y el TRF. Con licencia", href: "pareo.html", zona: "contenido" },
            { emoji: "📡", label: "Pareo para DGT", desc: "Transmite directo desde los tableros DGT a Lichess, sin LiveChess: cada ronda de chess-results llega sola", href: "pareo-dgt.html", zona: "contenido" },
            { emoji: "⚖️", label: "Desempates explicados", desc: "Recalcula la clasificación de un torneo de chess-results y explica, paso a paso, por qué cada persona queda arriba de la otra", href: "desempates.html", zona: "contenido" },
            { emoji: "📈", label: "Variación de Elo del torneo", desc: "Cuánto sube o baja el Elo FIDE y nacional de cada participante de un torneo de chess-results, partida por partida", href: "variacion-elo.html", zona: "contenido" },
            { emoji: "🎖️", label: "Normas de título", desc: "Quién hizo norma de GM, IM, WGM o WIM en un torneo de chess-results, artículo por artículo del reglamento de FIDE", href: "normas-titulo.html", zona: "contenido" },
            { emoji: "📝", label: "Acta e informe arbitral JDE", desc: "El informe oficial de una etapa de los JDE dirigida con Swiss-Manager, desde chess-results, con los clasificados en Excel", href: "acta-jde.html", zona: "contenido" },
            { emoji: "♟️", label: "Mesa del árbitro", desc: "Las mesas de la ronda abierta de un torneo de chess-results: anota y manda los resultados con la clave del torneo, y lleva la bitácora del árbitro", href: "mesa-arbitro.html", zona: "contenido" },
            { emoji: "🦝", label: "Centroamericano: mesas de los árbitros", desc: "Carga las claves de los 12 torneos, asigna a cada árbitro sus mesas con un QR y mira lo que anotan: resultados, ilegales e irregularidades", href: "centroamericano-mesas.html", zona: "contenido" },
            { emoji: "🧰", label: "Todas las herramientas", desc: "La vitrina pública: lo que se vende con licencia y lo que viene", href: "herramientas-arbitraje.html", zona: "contenido" },
        ] },
        { title: "Revisar el contenido", tiles: [
            { emoji: "🏛️", label: "Cursos", desc: "Los cursos de la Academia y el temario de cada uno", href: "cursos/academia/index.html", zona: "contenido" },
            { emoji: "🏋️", label: "Entrenamiento", desc: "Los ejercicios y lecciones que usa el alumnado", href: "entreno/index.html", zona: "contenido" },
            { emoji: "📚", label: "Estudio", desc: "Las fichas de aperturas, defensas y temas tácticos", href: "entreno/estudio.html", zona: "contenido" },
            { emoji: "📖", label: "Artículos", desc: "Lecturas técnicas y pedagógicas", href: "articulos.html", zona: "contenido" },
            { emoji: "📺", label: "TV en vivo", desc: "Las partidas de la Academia en directo", href: "tv.html", zona: "contenido" },
            { emoji: "📘", label: "Guía del profesor", desc: "Todo lo que la plataforma deja hacer y cómo se hace", href: "guia-del-profesor-accesible.html", zona: "contenido" },
            { emoji: "❓", label: "Ayuda de la Academia", desc: "Lo que puede hacer cada rol, en pasos cortos: para mandarle a quien pregunta", href: "ayuda.html", zona: "contenido" },
            { emoji: "📝", label: "Lector de planilla", desc: "Todavía en prueba: fotografía una planilla y conviértela en PGN", href: "lector-planilla.html", zona: "contenido" },
            { emoji: "🗂️", label: "Actualizaciones", desc: "Todo lo que se le ha hecho a la plataforma desde el primer día", href: "novedades.html", zona: "contenido" },
        ] },
        { title: "Tu cuenta", tiles: [
            { emoji: "⚙️", label: "Configuración", desc: "Tu perfil y contraseña", href: "configuracion.html" },
        ] },
    ];

    // Las de una sección de admin.html, en el orden de la lista.
    function deZona(zona) {
        const fuera = [];
        GRUPOS.forEach((g) => g.tiles.forEach((t) => { if (t.zona === zona) fuera.push(t); }));
        return fuera;
    }

    window.PaginasAdmin = { GRUPOS, deZona };
})();

/*! rev bfb5bbb0d2d82f9f */
