/* Las herramientas de arbitraje, en UNA sola lista.

   La usan herramientas-arbitraje.html (la vitrina pública: qué hace cada una,
   con su candado) y licencias.html (administración: para qué herramienta es
   cada licencia). El `id` es el que guarda la base en
   licencias_herramientas.herramienta y el que pregunta tengo_herramienta();
   «todas» es la licencia que abre cualquiera.

   `disponible: false` es una herramienta anunciada que todavía no se puede
   usar: sale en la vitrina como «Próximamente», sin enlace. `gratis: true` es
   una que no lleva licencia: sale abierta para todos y no se ofrece en
   licencias.html. Desde que el dueño pidió licencia para todas las
   herramientas, solo la llevan las páginas que son lo que ve el público
   (los torneos de Costa Rica, las de cada torneo universitario); las que
   trabajan en el navegador se cierran con js/candado-herramienta.js. `licencia` es la de
   otra herramienta que también abre esta (el catálogo de torneos
   universitarios va con la de «universidades»): la vitrina pregunta por esa
   y licencias.html no la ofrece aparte. `imagen` (opcional) es la foto de
   la tarjeta, con su `alt` y su tamaño para que la página no salte al
   cargarla; sale arriba del título. `oculta: true` saca la herramienta de la
   vitrina y de licencias.html sin borrar su ficha (la página sigue
   existiendo, solo no se anuncia). `tema` es la ficha
   de la vitrina donde sale (uno de TEMAS); la lista se ordena por tema, y
   dentro de cada uno queda en el orden en que está escrita. Ver «Herramientas
   de arbitraje» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    if (window.HerramientasArbitraje) return;

    /* Las fichas de la vitrina, en el orden en que salen. */
    const TEMAS = [
        { id: "arbitraje", emoji: "⚖️", nombre: "Arbitraje", resumen: "Para dirigir un torneo: emparejar, desempatar y encontrar a los árbitros del país, con sus torneos y sus normas." },
        { id: "jde", emoji: "🏫", nombre: "JDE", largo: "Juegos Deportivos Estudiantiles", resumen: "Los Juegos Deportivos Estudiantiles del MEP: la participación año por año, cada estudiante y cada colegio, y la selección CODICADER." },
        { id: "jdn", emoji: "🏆", nombre: "JDN", largo: "Juegos Deportivos Nacionales", resumen: "Los Juegos Deportivos Nacionales del ICODER: los resultados de cada comité de deportes y quién está inscrito para la próxima eliminatoria." },
        { id: "universitarios", emoji: "🎓", nombre: "Universitarios", resumen: "Los torneos universitarios de Costa Rica: los resultados por universidad (también los JUDUCA), el catálogo de todos los torneos y la página de cada uno." },
        { id: "clubes", emoji: "♟️", nombre: "Clubes y federados", resumen: "Para clubes, entrenadores y jugadores federados: la ficha de cada jugador con su historial de torneos, su rendimiento y su Elo." },
    ];

    const LISTA = [
        {
            id: "pareo",
            tema: "arbitraje",
            emoji: "♟️",
            nombre: "Pareo Integral: emparejamientos con el Sistema Holandés de FIDE",
            corto: "Pareo Integral",
            href: "pareo.html",
            manual: "pareo-manual.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/pareo-integral.jpg", ancho: 1200, alto: 675,
                alt: "Una organizadora sonríe en la mesa de organización de un torneo: en su laptop, Pareo Integral muestra el pareo de la ronda 3 con los resultados y un bye, las pestañas de jugadores, clasificación y TRF, y el botón para emparejar la ronda 4; al fondo, el salón de juego.",
            },
            resumen: "Empareja tu torneo suizo o todos contra todos, anota los resultados y saca la clasificación con los desempates de FIDE, la tabla cruzada y el TRF para el Elo. Con tu licencia, en tu computadora.",
            puntos: [
                "El Sistema Holandés vigente (C.04.3, 2026), calculado con bbpPairings, el motor que usan programas avalados por FIDE.",
                "Byes pedidos, retiros, inscripciones tardías e incomparecencias; aceleración Baku; puntos a elegir.",
                "Los 26 desempates del C.07 (versión 2026) en el orden que elijas, con las rondas no jugadas como dice el reglamento.",
                "Abre el TRF de Swiss-Manager o de Vega para seguir emparejando, y trae el comprobador de emparejamientos y el generador de torneos al azar.",
                "En español y en inglés, con su manual y una versión de línea de comandos. Todavía sin el aval de FIDE.",
            ],
        },
        {
            id: "torneos-costa-rica",
            tema: "arbitraje",
            emoji: "📅",
            nombre: "Torneos de Costa Rica: los de ajedrezcostarica.com",
            corto: "Torneos de Costa Rica",
            href: "torneos-pareo.html#tambien",
            disponible: true,
            imagen: {
                src: "img/herramientas/torneos-costa-rica.jpg", ancho: 1200, alto: 675,
                alt: "Un joven ajedrecista en la banca de un parque mira en su celular los Torneos de Costa Rica: tarjetas con la fecha, el ritmo, si valen para Elo, el costo y los botones para inscribirse y agregarlos a su calendario, con los filtros de ritmo, Elo y provincia.",
            },
            gratis: true,
            resumen: "Los torneos que se anuncian en ajedrezcostarica.com y los que ya están cargados en chess-results, juntos en una lista, con la fecha, el ritmo, si valen para Elo y el enlace a su ficha para inscribirse. Gratis y sin cuenta.",
            puntos: [
                "Se pone al día sola una vez al día, sin repetir un torneo que está en las dos fuentes o que ya se publicó con Pareo Integral.",
                "Cada torneo con su día en hora de Costa Rica, el ritmo con su tiempo, si es válido para Elo FIDE o Nacional y el costo.",
                "Los mismos filtros que los torneos de Pareo Integral, y «Agregar a mi calendario» con todos los que se ven.",
                "En la misma página, los torneos publicados con Pareo Integral: rondas, clasificación y cada jugador con sus rivales.",
            ],
        },
        {
            id: "arbitros",
            tema: "arbitraje",
            emoji: "🧑‍⚖️",
            nombre: "Árbitros de Costa Rica: la lista y a quién contratar",
            corto: "Lista de árbitros",
            href: "arbitros.html",
            disponible: true,
            oculta: true,
            resumen: "La lista de árbitros de la Federación con su título, su categoría nacional y su último torneo, y qué categoría pide tu torneo según el Reglamento para Árbitros.",
            puntos: [
                "Dices si tu torneo es de Elo nacional, de FIDE o sin Elo, de qué división son los jugadores y cuántos son.",
                "Te dice qué categoría pide (arts. 11, 13 y 15) y quiénes la tienen, primero quienes arbitraron hace poco.",
                "Con el título de FIDE, si está activo y el enlace a su perfil.",
            ],
        },
        {
            id: "seleccion-codicader",
            tema: "jde",
            emoji: "🏅",
            nombre: "Selección por parámetros (CODICADER y JDE)",
            corto: "Selección CODICADER",
            href: "seleccion-codicader.html",
            disponible: true,
            resumen: "Pega los enlaces de chess-results de la Etapa Nacional y la herramienta calcula la selección con el método del ICODER: posición, rendimiento, ranking nacional y ranking FIDE.",
            puntos: [
                "Lee de chess-results la clasificación, el Elo nacional y FIDE, el año de nacimiento y cada partida de cada estudiante: clásico y blitz, individual y por equipos.",
                "Aplica los cuatro parámetros (A, B, C y D) con su prorrateo de empates, el 40 % de rondas en equipos y el desempate por ranking nacional y edad.",
                "Las mujeres que juegan en un absoluto se calculan solo en la rama femenina.",
                "Admite estudiantes de otra final que cumplen la edad (la final B en la selección de la C).",
                "Avisa lo que falta —un año de nacimiento, un nombre que no coincide entre torneos— para corregirlo en chess-results y volver a cargar.",
                "En vivo: se actualiza ronda a ronda, marca quién entra y quién sale y cuántos puntos le faltan a cada estudiante.",
            ],
        },
        {
            id: "jdn-comites",
            tema: "jdn",
            emoji: "🏆",
            nombre: "Resultados JDN por comité",
            corto: "Resultados JDN",
            href: "jdn-comites.html",
            disponible: true,
            resumen: "Todos los torneos de ajedrez de los Juegos Deportivos Nacionales que están en chess-results, eliminatorias y finales desde 2018, ordenados por comité de deportes.",
            puntos: [
                "El medallero de las finales, de todas juntas o de una edición, con individual y equipos.",
                "La ficha de cada comité: sus jugadores y equipos edición por edición, con el puesto, los puntos y la medalla.",
                "En una eliminatoria, quién jugó después la final de ese ciclo.",
                "Junta las variantes de un mismo comité («Goico», «CCDR Goicochea») y deduce el comité de quien no lo trae.",
            ],
        },
        {
            id: "universidades",
            tema: "universitarios",
            emoji: "🎓",
            nombre: "Resultados universitarios por universidad",
            corto: "Resultados universitarios",
            href: "universidades.html",
            disponible: true,
            resumen: "Todos los torneos universitarios de ajedrez de Costa Rica que están en chess-results —los JUNCOS, el torneo CONARE, la FEDEU, la FECUNDE— y los JUDUCA centroamericanos, desde 2010, ordenados por universidad.",
            puntos: [
                "El medallero de todos los torneos o de uno, con individual y equipos, y las medallas de cada universidad torneo por torneo.",
                "La ficha de cada universidad: sus jugadores, sus equipos y quién jugó en cada uno, edición por edición, con el puesto, los puntos y la medalla.",
                "El rendimiento contra el Elo, los enfrentamientos entre universidades, la copa de puntos por puesto y cada tabla en Excel, imagen o PDF.",
                "Junta las sedes y las variantes de una misma universidad («ITCR», «TEC Alajuela») y deduce la de quien no la trae.",
                "Con la misma licencia se abre «Torneos universitarios de Costa Rica», el catálogo de todos los torneos.",
            ],
        },
        {
            id: "torneos-universitarios",
            tema: "universitarios",
            licencia: "universidades",
            emoji: "📚",
            nombre: "Torneos universitarios de Costa Rica",
            corto: "Torneos universitarios",
            href: "torneos-universitarios.html",
            disponible: true,
            resumen: "El catálogo de todos los torneos universitarios de ajedrez de Costa Rica que están en chess-results, los que se juegan entre universidades y los que organiza cada una, con su fecha, quién lo organizó, cuántos jugaron y su podio. Va con la licencia de «Resultados universitarios por universidad».",
            puntos: [
                "Más de 170 torneos: los JUNCOS, CONARE, FEDEU, FECUNDE y JUDUCA, y los de cada universidad (los Blitz del club de la UCR, el interno del TEC, el Desafío Mentes Maestras de CENFOTEC…).",
                "Dice de qué tipo es cada uno: entre universidades o de una universidad, con su ritmo y el enlace a chess-results para comprobarlo.",
                "La ficha de cada jugador con todos sus torneos universitarios, su clasificación, sus podios y su año a año.",
                "Quién más ganó: los podios de los torneos individuales, jugador por jugador.",
            ],
        },
        {
            id: "cenfotec-2026",
            tema: "universitarios",
            emoji: "🧠",
            nombre: "Desafío Mentes Maestras CENFOTEC 2026",
            corto: "Mentes Maestras 2026",
            href: "cenfotec-2026.html",
            disponible: true,
            gratis: true,
            resumen: "El torneo de la Universidad CENFOTEC: el podio, la clasificación final, las rondas y el rendimiento de cada jugador, las partidas, el video de la transmisión y la comparación con la edición 2025.",
            puntos: [],
        },
        {
            id: "utn-2026",
            tema: "universitarios",
            emoji: "🏛️",
            nombre: "Torneo Universitario UTN-CONARE 2026",
            corto: "UTN-CONARE 2026",
            href: "utn-2026.html",
            disponible: true,
            gratis: true,
            resumen: "El II Torneo Universitario de Ajedrez UTN-CONARE, femenino y masculino: el podio de cada rama, la clasificación final, las rondas y el rendimiento de cada jugador, las partidas y la comparación con la primera edición.",
            puntos: [],
        },
        {
            id: "comparador-jdn",
            tema: "jdn",
            emoji: "⚖️",
            nombre: "Comparador de comités JDN",
            corto: "Comparador de comités",
            href: "jdn-comites.html#comparar",
            licencia: "jdn-comites",
            disponible: true,
            resumen: "Dos o tres comités de deportes lado a lado en los Juegos Deportivos Nacionales: medallas final por final, la copa, cuántos pasaron de la eliminatoria a la final, el rendimiento contra el Elo y lo que jugaron entre ellos. Viene con la licencia de los resultados JDN por comité.",
            puntos: [
                "Las medallas de cada final en una gráfica, con su tabla.",
                "Lado a lado: el puesto en el medallero, las medallas por tipo, los puntos de la copa, la participación y el rendimiento contra el Elo.",
                "Entre ellos: las partidas que jugaron sus jugadores, ganadas, tablas y perdidas, y los encuentros de equipo.",
                "Con los filtros de la página (categoría, rama, ritmo, años) y cada tabla en Excel, imagen o PDF.",
            ],
        },
        {
            id: "jdn-proyeccion",
            tema: "jdn",
            emoji: "📋",
            nombre: "Proyección JDN por comité",
            corto: "Proyección JDN",
            href: "jdn-proyeccion.html",
            disponible: true,
            resumen: "Quién está inscrito en la próxima eliminatoria de los JDN(P) por comité de deportes, con su cédula, su fecha de nacimiento, su categoría y en qué paso del trámite del ICODER va, cruzado con su actividad reciente en los torneos estudiantiles de chess-results.",
            puntos: [
                "Por comité: cuántos atletas en U-12, U-16 y U-20, cuántos con el trámite registrado, en trámite o no convocados.",
                "La ficha de cada comité: cada atleta con su cédula, su fecha de nacimiento, su categoría y el estado de su inscripción.",
                "«Activos 2026»: a quién se le encontró un torneo estudiantil de chess-results este año, con el enlace a su historial.",
                "Se carga a mano con cada export nuevo del sistema de inscripciones del ICODER (no es un dato público de chess-results).",
            ],
        },
        {
            id: "arbitros-cr",
            tema: "arbitraje",
            emoji: "🧑‍⚖️",
            nombre: "Árbitros de Costa Rica",
            corto: "Árbitros de Costa Rica",
            href: "arbitros-cr.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/arbitros-cr.jpg", ancho: 1200, alto: 675,
                alt: "El avatar del profe Oscar señala una pantalla con la lista de árbitros de Costa Rica: el título de cada uno (AI, AF, AN), sus torneos con el cargo y sus normas, y al lado el detalle de las normas de uno de ellos.",
            },
            resumen: "Los torneos de cada árbitro de Costa Rica en FIDE y en chess-results, con su cargo, y cuáles de los de FIDE cumplen las condiciones de un torneo para una norma de Árbitro FIDE y de Árbitro Internacional según el reglamento vigente.",
            puntos: [
                "Todos los torneos de Costa Rica en FIDE desde 2002, con quién fue principal, adjunto o árbitro, y todos los de la federación en chess-results desde 2007, con el director y el organizador.",
                "Por torneo, si vale para una norma de AF y de AI (B.06.1, 2026) y por qué: jugadores con Elo que cuentan, rondas, federaciones, ritmo y sistema.",
                "La lista de árbitros con sus torneos y normas, por años y por título; la ficha de cada uno, para bajar en Excel.",
                "Los títulos de los jugadores salen de la lista de FIDE, para saber si un internacional permitía una norma de jugador.",
            ],
        },
        {
            id: "ajedrez-estudiantil",
            tema: "jde",
            emoji: "📊",
            nombre: "Ajedrez estudiantil en Costa Rica",
            corto: "Ajedrez estudiantil",
            href: "ajedrez-estudiantil.html",
            disponible: true,
            resumen: "La participación en los Juegos Deportivos Estudiantiles año por año, por etapa, región y categoría, con todos los torneos estudiantiles de Costa Rica publicados en chess-results.",
            puntos: [
                "Las etapas institucional o circuital, regional, interregional y nacional, y la internacional (CODICADER).",
                "Filtros por región y por categoría (A a E) que cambian toda la página; el enlace guarda la vista para compartirla.",
                "La lista de los torneos con su enlace a chess-results, con buscador.",
                "Se pone al día sola: revisa chess-results cada seis horas y suma los torneos nuevos.",
            ],
        },
        {
            id: "historial-jugador",
            tema: "jde",
            emoji: "👤",
            nombre: "Historial de un jugador en los juegos estudiantiles",
            corto: "Historial de un jugador",
            href: "historial-jugador.html",
            disponible: true,
            resumen: "Busca a un estudiante por su nombre y mira todos sus torneos de los JDE y los estudiantiles internacionales en chess-results: la etapa a la que llegó cada año, su colegio, su puesto y sus puntos.",
            puntos: [
                "Su camino por las etapas, año por año: institucional, regional, interregional y nacional.",
                "Cada torneo con su categoría, su institución, el puesto entre cuántos, los puntos y el Elo publicado, con el enlace a chess-results.",
                "El enlace guarda al jugador, para mandárselo a la familia o al profesor.",
                "Se pone al día sola con cada torneo nuevo que se publica.",
            ],
        },
        {
            id: "estadisticas-colegios",
            tema: "jde",
            emoji: "🏫",
            nombre: "Estadísticas por colegio y región",
            corto: "Estadísticas por colegio",
            href: "estadisticas-colegios.html",
            disponible: true,
            resumen: "Los colegios y escuelas en los JDE: cuántos estudiantes llevó cada uno, sus podios regionales y nacionales, individuales y por equipos, y cuántos llegaron a la final, también región por región.",
            puntos: [
                "Filtros por región, categoría y año; la tabla se ordena por cualquier columna.",
                "El detalle de cada institución: año por año, sus estudiantes que llegaron más lejos y sus podios.",
                "La comparación de las regiones: instituciones, estudiantes, finalistas y podios nacionales.",
                "Sale de las clasificaciones publicadas en chess-results y se pone al día sola.",
            ],
        },
        {
            id: "ranking-estudiantil",
            tema: "jde",
            emoji: "🥇",
            nombre: "Ranking estudiantil por categoría",
            corto: "Ranking por categoría",
            href: "ranking-estudiantil.html",
            disponible: true,
            resumen: "El ranking de los JDE de un año, una categoría y una rama: hasta qué etapa llegó cada estudiante y con qué resultado, de los torneos publicados en chess-results.",
            puntos: [
                "Primero la etapa más alta (llegar a la final pesa más que ganar la regional), después el mejor puesto en esa etapa y los puntos.",
                "Por región, para ver a los mejores de una Dirección Regional, y con buscador por nombre o colegio.",
                "Cada estudiante lleva a su historial completo, y la lista se baja en Excel.",
                "El enlace guarda los filtros, para mandarlo al colegio o a la familia.",
            ],
        },
        {
            id: "inscripcion-jde",
            tema: "jde",
            emoji: "📝",
            nombre: "Inscripción de ajedrez para los JDE",
            corto: "Inscripción JDE",
            href: "inscripcion-jde.html",
            disponible: true,
            resumen: "Prepara la inscripción de tu centro educativo en el torneo de ajedrez de los Juegos Deportivos Estudiantiles: escoges tu colegio del banco, la categoría sale de la fecha de nacimiento y todo se revisa contra la Normativa 2026 mientras llenas.",
            puntos: [
                "El colegio se busca en el banco de más de mil centros que ya jugaron los JDE, y propone su Dirección Regional (de las 27), su interregional y cuántos clasifican.",
                "Trae a los estudiantes que jugaron antes con tu colegio, o pega una lista desde Excel: la herramienta pide solo lo que falta (fecha de nacimiento, sexo, documento).",
                "Calcula la categoría A a E por el año de nacimiento (art. 17), el ascenso en equipos (art. 18), la unión de centros (art. 19) y las categorías que juegan en cada etapa (art. 53).",
                "Revisa el art. 66: una sola modalidad por estudiante, dos individuales por categoría y torneo, equipos de 3 a 5 con su suplente, mujeres en el torneo de Mujeres o el Abierto.",
                "Revisa también lo de los arts. 59 y 60: el correo del MEP, el documento de cada estudiante y la jefatura y el cuerpo técnico con una persona del mismo sexo.",
                "Baja un Excel con las columnas del reporte del MEP, que Pareo Integral abre directo para armar los torneos, y la nómina en PDF para firmar. Nada sale de tu computadora.",
            ],
        },
        {
            id: "desempates",
            tema: "arbitraje",
            emoji: "⚖️",
            nombre: "Desempates explicados",
            href: "desempates.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/desempates.jpg", ancho: 1200, alto: 675,
                alt: "Una árbitra explica a dos jugadores empatados por qué uno queda arriba: en la laptop, «¿Por qué Ana queda arriba de Luis?», con los mismos puntos, tablas entre ellos y el Buchholz corte 1 que los distingue, desglosado ronda por ronda; al lado, la clasificación impresa con los dos empatados marcados.",
            },
            resumen: "Pega las bases del torneo (el orden de desempates) y el enlace de chess-results: la herramienta recalcula la clasificación desde las partidas y explica, paso a paso, por qué cada persona queda arriba de la otra.",
            puntos: [
                "Los 26 desempates del C.07 (versión 2026) en el orden que elijas, calculados con el mismo motor que Pareo Integral.",
                "El Buchholz (y sus variantes), el Sonneborn-Berger, el encuentro directo, el rendimiento y los demás, desglosados ronda por ronda: contra quién, con qué resultado y cuánto aportó cada partida.",
                "«¿Por qué fulano queda arriba de mengano?»: se compara a dos personas y se muestra el primer desempate que las distingue, con el detalle de los dos.",
                "Lee la clasificación y las partidas de cada jugador directo de chess-results; byes e incomparecencias quedan en su categoría del artículo 16.",
                "Si el puntaje que se reconstruye no coincide con el oficial de chess-results, lo avisa en vez de mostrar un número sin más: una ronda rara no se adivina.",
                "Solo torneos individuales por ahora (suizo o todos contra todos); uno por equipos reparte el Buchholz de otra forma.",
            ],
        },
        {
            id: "pareo-dgt",
            tema: "arbitraje",
            emoji: "📡",
            nombre: "Pareo para DGT: transmitir directo desde los tableros, sin LiveChess",
            corto: "Pareo para DGT",
            href: "pareo-dgt.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/pareo-dgt.jpg", ancho: 1200, alto: 675,
                alt: "Dos jugadores frente a frente en la mesa 1 de un torneo, con el tablero electrónico entre los dos; detrás del reloj, una laptop dice «Ronda 5 — mesas 1 y 2, pareo listo, transmitiendo», y al fondo una pantalla grande muestra la partida en vivo.",
            },
            resumen: "Para transmitir un torneo con tableros electrónicos DGT. Ya no se necesita LiveChess: los tableros se conectan directo a la página y todo queda automático. Subes la ronda a chess-results como siempre, y los nombres, las jugadas, los relojes y los resultados llegan solos a Lichess.",
            puntos: [
                "Sin LiveChess ni Lichess Broadcaster: los tableros DGT, por USB o en cadena, se conectan directo a la página, con Chrome o Edge en la computadora.",
                "Se configura una vez: cada tablero con su categoría y su mesa. Después, cada ronda que sale en chess-results llega sola a los tableros, con los jugadores de cada mesa.",
                "Las jugadas y el reloj de cada tablero se suben solos a Lichess. Si se va internet, se guardan en la computadora y se mandan al volver.",
                "Solo las mesas que se transmiten: de 100 mesas, las 2 que tienen tablero electrónico (o las que elijas, como «1, 5, 12»).",
                "Varios torneos a la vez, por ejemplo uno por categoría, cada uno con sus mesas.",
                "Crea el torneo y cada ronda en Lichess con los nombres, el Elo y el ID FIDE del pareo, con tu propia cuenta de Lichess.",
                "Si el pareo se corrige en chess-results, se actualiza y te avisa. Ninguna ronda se crea dos veces.",
                "Si prefieres seguir con LiveChess, también puedes: cada ronda deja su archivo PGN listo para importar.",
            ],
        },
        {
            id: "notara",
            tema: "arbitraje",
            emoji: "📷",
            nombre: "Notara: la cámara que lee el tablero",
            corto: "Notara",
            href: "camara-tablero.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/notara.jpg", ancho: 1200, alto: 675,
                alt: "Dos jugadores en un torneo escolar; encima de su tablero, un celular en un soporte muestra Notara: el tablero que lee la cámara, las jugadas anotadas, el reloj de la mesa, «En vivo» y el VAR grabando.",
            },
            resumen: "Un celular encima de la mesa anota la partida sola, la transmite en vivo y guarda el VAR de los últimos minutos para el árbitro. Sirve igual en un torneo de FIDE que en uno de la escuela. En prueba.",
            puntos: [
                "Encuentra el tablero en la imagen, lee las 64 casillas y anota cada jugada con las reglas del ajedrez; si duda, pregunta.",
                "Transmite la partida en vivo, sin cuenta para quien mira, y le manda cada mesa a Pareo Integral, que deja el resultado para confirmar.",
                "El VAR: los últimos 10 minutos de video, solo en el celular, para revisar un reclamo en pausa, más lento o cuadro a cuadro.",
                "Avisa de una posible jugada ilegal, de la triple repetición y de las 50 jugadas, y lee el reloj de la mesa.",
                "Un QR por mesa abre la cámara en su mesa sin cuenta, y «Probar esta mesa» dice en dos minutos si todo funciona.",
            ],
        },
        {
            id: "variacion-elo",
            tema: "arbitraje",
            emoji: "📈",
            nombre: "Variación de Elo del torneo",
            corto: "Variación de Elo",
            href: "variacion-elo.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/variacion-elo.jpg", ancho: 1200, alto: 675,
                alt: "Una jugadora sonríe frente a la laptop al terminar un torneo: Variación de Elo muestra su Elo FIDE de 1650 con K 40 y, ronda por ronda, el Elo del rival, lo esperado, el resultado y cuánto aportó cada partida, con el total de +42,4 que la deja en 1692.",
            },
            resumen: "Pega el enlace de chess-results y te dice cuánto sube o baja el Elo FIDE y nacional de cada participante, partida por partida, antes de que salga la lista oficial.",
            puntos: [
                "Con las reglas de FIDE (B.02): solo partidas jugadas entre dos con Elo, el tope de 400 puntos, la tabla de lo esperado y el K de cada uno (40 para los menores de 18, 10 desde 2400).",
                "El FIDE y el nacional lado a lado, con el rendimiento (Rp) de cada jugador.",
                "Partida por partida: el rival, su Elo, lo esperado, el resultado y cuánto aportó cada una.",
                "Al lado, el «FIDE elo +/-» que calcula chess-results: si no coincide, dice con qué K lo calculó (casi siempre, un jugador nuevo).",
                "Avisa si a alguien le falta una ronda por leer, en vez de mostrar un número sin más.",
            ],
        },
        {
            id: "normas-titulo",
            tema: "arbitraje",
            emoji: "🎖️",
            nombre: "Normas de título",
            corto: "Normas de título",
            href: "normas-titulo.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/normas-titulo.jpg", ancho: 1200, alto: 675,
                alt: "Al final de un torneo, una laptop con Normas de título: a un jugador le sale la norma de GM, a otra la de IM y a una tercera le faltó medio punto, con el promedio de Elo y el rendimiento de cada uno; al lado, la clasificación final impresa con un nombre resaltado y un trofeo, y al fondo dos jugadores se dan la mano.",
            },
            resumen: "Pega el enlace de chess-results y te dice quién hizo norma de GM, IM, WGM o WIM en el torneo, y a quién le faltó poco, artículo por artículo del Reglamento de Títulos de FIDE.",
            puntos: [
                "Con el Reglamento de Títulos de FIDE (B.01, 2024): las partidas, las federaciones, los rivales con título, el piso de Elo de los rivales, el promedio y el rendimiento.",
                "Prueba también sin las primeras o las últimas rondas, y sin una partida ganada, como deja el reglamento: la norma no se pierde por contar de más.",
                "«Por qué»: cada artículo con ✓ o ✗ y el número que lo decide; a quien no le alcanzó, cuántos puntos le faltaron.",
                "Solo busca las normas de los títulos que la persona todavía no tiene.",
                "Lo que no se ve en los resultados (el ritmo, las horas de juego, si el torneo está registrado en FIDE) queda en una lista para revisar.",
            ],
        },
        {
            id: "reclamos-tablas",
            tema: "arbitraje",
            emoji: "🔁",
            nombre: "Reclamos de tablas desde el PGN",
            corto: "Reclamos de tablas",
            href: "reclamos-tablas.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/reclamos-tablas.jpg", ancho: 1200, alto: 675,
                alt: "Un árbitro revisa en la laptop una partida pegada en PGN: la herramienta marca la triple repetición en las jugadas 52, 54 y 56, De8+ Rh7, y lleva la cuenta de la regla de las 50 jugadas; al lado, las Leyes del Ajedrez de la FIDE, el reloj y la planilla con las mismas jugadas.",
            },
            resumen: "Pega la partida y te dice si hubo triple repetición o 50 jugadas sin mover un peón ni capturar: en qué jugada, quién podía reclamar las tablas y si un reclamo procedía. Con tu licencia, en tu computadora.",
            puntos: [
                "La misma posición como la define el art. 9.2.2: las mismas piezas, el mismo turno, los mismos enroques y la captura al paso solo si de verdad se puede hacer.",
                "Quién podía reclamar y cuándo: quien iba a hacer la jugada, anotándola antes, o el rival, en su turno, apenas apareció la posición.",
                "Las tablas sin reclamo del art. 9.6: la misma posición cinco veces o 75 jugadas de cada uno sin peón ni captura.",
                "«¿Procedía el reclamo?»: dices la jugada y quién reclamó, y te dice por qué sí o por qué no.",
                "Lee el PGN en algebraica española o inglesa, con varias partidas en un mismo archivo.",
            ],
        },
        {
            id: "bases-torneo",
            tema: "arbitraje",
            emoji: "📜",
            nombre: "Generador de bases del torneo",
            corto: "Bases del torneo",
            href: "bases-torneo.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/bases-torneo.jpg", ancho: 1200, alto: 675,
                alt: "El escritorio de quien organiza: una laptop con el generador de bases, el formulario del torneo a la izquierda y la vista previa de las bases a la derecha, con los botones para bajarlas en PDF y en Word; al lado, las bases impresas con el calendario de rondas y la línea para la firma, unas piezas y un reloj de ajedrez.",
            },
            resumen: "Llena los datos de tu torneo y baja las bases en PDF o en Word, listas para publicar. Con tu licencia, en tu computadora.",
            puntos: [
                "El ritmo con su modalidad (clásico, rápido o relámpago, como dicen las Leyes del Ajedrez) y si vale para el Elo FIDE clásico según el Elo de los jugadores (B.02).",
                "El calendario de rondas armado solo, con las rondas por día, la hora de inicio y el descanso.",
                "Los desempates con los nombres del reglamento de FIDE (C.07), en el orden que elijas, con los de Pareo Integral ya propuestos.",
                "La tolerancia, los byes de medio punto, los celulares, los premios y las apelaciones, escritos como los piden las Leyes del Ajedrez.",
                "«Antes de bajar» dice lo que falta o no cuadra. El Word se puede seguir editando, y los dos llevan la marca de agua de Ajedrez Integral.",
            ],
        },
        {
            id: "mesa-arbitro",
            tema: "arbitraje",
            emoji: "♟️",
            nombre: "Mesa del árbitro: resultados y bitácora",
            corto: "Mesa del árbitro",
            href: "mesa-arbitro.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/mesa-arbitro.jpg", ancho: 1200, alto: 675,
                alt: "Las manos de un árbitro con su gafete sostienen una tablet con la Mesa del árbitro: las mesas de la ronda 5 con sus resultados y una pendiente, la bitácora con la hora de cada hecho (un resultado, una corrección y una jugada ilegal con el art. 7.5), el espacio para la firma y «Guardado»; al fondo, el salón del torneo.",
            },
            resumen: "Para dirigir un torneo de Pareo Integral o de chess-results: das a cada árbitro sus mesas con un QR o un código, y anotan en su tablet los resultados, las ilegales, las irregularidades y el reloj. Si diriges solo, abres tu propia tablet con todas las mesas.",
            puntos: [
                "Eliges sobre qué trabajas: un torneo de Pareo Integral (lo que anotan tus árbitros le llega a tu Pareo, que lo acepta) o uno de chess-results (con su clave, una sola vez).",
                "Cada árbitro recibe un enlace con su QR o un código de 8 letras, sin cuenta: ve solo sus mesas. «Soy el único árbitro» te abre la tuya con todas.",
                "Con chess-results comprueba que sea la misma ronda y los mismos jugadores antes de guardar, y vuelve a leer: solo dice «guardado» si el resultado quedó ahí.",
                "Cada árbitro lleva su bitácora, con la hora de cada cosa: resultados y correcciones, ilegales, irregularidades, controles de tiempos y fotos de las planillas. Sale en PDF o en Word, con la marca de agua de Ajedrez Integral y el espacio para la firma.",
                "«Consultar»: si un reloj no sumó el segundo período, no tenía el incremento, se programó mal o se apagó, te dice qué tiempos poner con las cuentas y el artículo de las Leyes (6.10). También lo que dice el reglamento de cada irregularidad.",
                "Funciona con la señal débil: lo que se anota sin internet queda en la tablet y se manda solo cuando vuelve.",
            ],
        },
        {
            id: "aula-arbitraje",
            tema: "arbitraje",
            emoji: "🎓",
            nombre: "Aula de Arbitraje: estudiar el reglamento y practicarlo",
            corto: "Aula de Arbitraje",
            href: "aula-arbitraje.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/aula-arbitraje.jpg", ancho: 1200, alto: 675,
                alt: "Una árbitra estudia de noche con el Aula de Arbitraje: en la laptop, la ficha del artículo 7.5 (jugada ilegal) y al lado un caso de sala con la respuesta correcta marcada; sobre el escritorio, la revista Arbitraje de Ajedrez, sus apuntes, un reloj digital y una pila de revistas con una planilla encima.",
            },
            resumen: "Fichas de estudio del reglamento de FIDE vigente y, al lado, la práctica: preguntas, ejercicios al azar, casos de sala con su decisión y un reloj de ajedrez que se detiene y se ajusta como en el torneo. Con tu licencia, en tu computadora.",
            puntos: [
                "Fichas por tema con lo que dice la norma, las ideas clave y los errores frecuentes; con los 18 números de la revista Arbitraje de Ajedrez actualizados a 2026 y tres números especiales: la guía de Pareo Integral y la mesa del árbitro, el manual completo de la mesa del árbitro del Centroamericano y el Seminario de Árbitro FIDE completo, con su práctica y un examen simulado. Más de 100 fichas y 750 preguntas.",
                "Ejercicios que nunca se acaban: ajustes de reloj después de una jugada ilegal (con y sin incremento), desempates de todos los sistemas, Koya y normas de título, generados al azar y corregidos paso a paso.",
                "Taller del árbitro: casos de triple repetición, de bandera y segunda jugada ilegal con el tablero y la serie que termina en mate, de desempates y de normas de MI y GM, de sencillos a complejos.",
                "Calculadoras de desempates (C.07), normas (B.01) y rendimiento, con la fórmula a la vista; y el PDF de cada revista al completarla.",
                "Posiciones idénticas recorriendo la partida en el tablero, con la tabla de turno, enroques y captura al paso; también con una partida propia.",
                "Casos de sala: la decisión y el reloj como debe quedar, con la solución recomendada, las válidas y por qué.",
                "Un reloj digital con periodos, incremento, contador de jugadas y sanciones, y la calculadora del método proporcional que le manda el resultado.",
            ],
        },
        {
            id: "acta-jde",
            tema: "jde",
            emoji: "📝",
            nombre: "Acta e informe arbitral JDE",
            corto: "Acta e informe JDE",
            href: "acta-jde.html",
            disponible: true,
            imagen: {
                src: "img/herramientas/acta-jde.jpg", ancho: 1200, alto: 675,
                alt: "La mesa del árbitro al final de una etapa de los Juegos Deportivos Estudiantiles: la laptop con el informe arbitral, el medallero por centro educativo y los clasificados a la etapa nacional; al lado, el acta impresa con las firmas del árbitro principal y del adjunto, y tres medallas; al fondo, estudiantes celebrando.",
            },
            resumen: "Para una etapa de los JDE dirigida con Swiss-Manager: pega los enlaces de chess-results y baja el informe oficial de participación y resultados, listo para firmar, con los clasificados a la etapa siguiente.",
            puntos: [
                "El mismo informe oficial de Pareo Integral: la participación por centro educativo, la clasificación oficial de chess-results, el cuadro cruzado, las ausencias, el medallero por centro, las incidencias y las firmas.",
                "Los clasificados a la etapa siguiente según el art. 66.1, también en el Excel que se sube tal cual en Pareo Integral para armar esa etapa.",
                "Todos los torneos de la etapa (cada categoría y rama) en un solo informe, en PDF o en Word.",
                "Recalcula la clasificación con los desempates que dice chess-results y avisa si alguien queda en otro puesto, o si una ronda no se pudo leer.",
            ],
        },
        {
            id: "ficha-federado",
            tema: "clubes",
            emoji: "🔎",
            nombre: "Ficha del jugador federado",
            corto: "Ficha del jugador",
            href: "admin-jugador.html",
            disponible: true,
            resumen: "Busca a un jugador por su nombre y trae todos sus torneos de chess-results, agrupados por su Código FIDE, con su rendimiento, su tendencia y su Elo nacional y FIDE de la lista de la Federación.",
            puntos: [
                "Todos sus torneos en chess-results, con los homónimos separados por el Código FIDE.",
                "Torneo por torneo: su Elo, su rendimiento, su puesto y las partidas ronda a ronda.",
                "El análisis de su rendimiento en el tiempo (todo, por año o por mes, con el Elo nacional o el FIDE), su tendencia y hacia dónde va.",
                "Su Elo nacional y FIDE estándar de la lista de la Federación (ajedrezcostarica.com), solo si el Código FIDE coincide.",
                "Todo en un CSV para seguir trabajando.",
            ],
        },
    ];

    const ordenTema = new Map(TEMAS.map((t, i) => [t.id, i]));
    LISTA.sort((a, b) => ordenTema.get(a.tema) - ordenTema.get(b.tema));

    for (let i = LISTA.length - 1; i >= 0; i--) if (LISTA[i].oculta) LISTA.splice(i, 1);

    const porId = new Map(LISTA.map((h) => [h.id, h]));
    function nombre(id) {
        if (id === "todas") return "Todas las herramientas";
        const h = porId.get(id);
        return h ? h.nombre : id;
    }

    /* Las que se reparten con su propia licencia (las que se le pueden dar a
       una cuenta de árbitro): ni las gratis ni las que se abren con la
       licencia de otra. Las usan mis-arbitros.html y arbitro.html. */
    function conLicenciaPropia() {
        return LISTA.filter((h) => !h.gratis && !h.licencia && h.disponible !== false);
    }
    /* ¿Esta herramienta la abre esa lista de licencias (la de mis_herramientas())? */
    function abre(ids, h) {
        const lista = ids || [];
        return lista.includes("todas") || lista.includes(h.licencia || h.id);
    }

    /* Las que el panel de arbitraje enseña siempre, con candado si falta la
       licencia: las de arbitraje. Las demás (JDE, universidades…) salen
       cerradas solo si el organizador las puso a la vista. */
    function siempreALaVista(h) { return h.tema === "arbitraje"; }

    window.HerramientasArbitraje = { TEMAS, LISTA, porId, nombre, conLicenciaPropia, abre, siempreALaVista };
})();

/*! rev bfb5bbb0d2d82f9f */
