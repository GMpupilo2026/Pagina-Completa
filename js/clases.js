/* El código de clases.html.

   Vivía escrito dentro de la página, en un <script> de 136 KB. Se mudó acá
   tal cual, sin tocar una línea (herramientas/mudar-script.py): así el
   navegador lo guarda en caché aparte, y es un paso hacia sacar
   'unsafe-inline' de la CSP. Es un script clásico cargado en el mismo lugar
   donde estaba el bloque: corre en el mismo orden y sus let/const de arriba
   siguen siendo globales. Ver «El código de las páginas sale del HTML» en
   docs/decisiones/sitio-e-infraestructura.md. */

        let session = null, profile = null, isTeacher = false, openSession = null;
        // A qué profesor pertenece la clase que se muestra aquí: uno mismo si es
        // profesor, o el profesor asignado si es alumno — cada profesor tiene su
        // propio registro de clases, completamente aparte del de cualquier otro.
        let boardOwnerId = null;

        // ---------- Grilla de accesos: agrupada por secciones para que se ubique todo
        // más rápido de un vistazo (antes eran 14 accesos sueltos en una sola grilla,
        // sin ningún criterio de orden). Un solo lugar para agregar o mover destinos:
        // basta con cambiar de grupo el objeto del tile, el resto se acomoda solo. ----------
        // ¿Juega contra la profe Pame? Lo decide js/avatar-profe-oscar.js (solo CCDR POCOCI).
        const CONTRA_PAME = !!(window.AvatarProfeOscar && window.AvatarProfeOscar.PROFE === "pame");
        /* La ayuda de la Academia (ayuda.html): una parte por rol, para todos.
           Una sola tarjeta, que el panel de cada rol pone al final de «Tu
           cuenta». Ver «La ayuda de la Academia, una parte por rol» en
           docs/decisiones/cuentas-y-formularios.md. */
        const TILE_AYUDA = { emoji: "❓", label: "Ayuda", desc: "Qué puedes hacer en la Academia, paso a paso según tu rol", href: "ayuda.html" };
        const TILE_GROUPS = [
            /* "Sesión en vivo" va sola y de primera: es lo único del panel que
               pasa AHORA MISMO, y mezclada entre Juegos y Torneos costaba
               encontrarla justo cuando hay clase. Su grupo lleva `destacado`,
               que la pinta ancha y en una línea en vez de como un cuadrito
               más. */
            /* Y al lado va la VIDEOLLAMADA, porque el tablero es la pizarra y
               no la clase: la voz va por Meet, Zoom o Teams, y ese enlace
               viajaba por WhatsApp cada vez. `videollamada: true` es lo único
               que lo pide — el botón lo arma renderTiles() al lado de la
               tarjeta, y NO dentro: un enlace dentro de otro enlace no es HTML
               válido, y el lector de pantalla anunciaría dos destinos donde se
               ve uno. */
            { title: "Clase en vivo", destacado: true, tiles: [
                { emoji: "♟️", label: "Sesión en vivo", desc: "Tablero en vivo con tu profesor", descProfe: "El tablero que ve tu clase, en vivo", href: "sesion.html", primary: true, videollamada: true },
            ] },
            /* Lo segundo que se ve, y antes de cualquier lugar a donde ir: lo
               que OTRA PERSONA te puso, con fecha. Tareas vivía en "Aprender" y
               Exámenes en "Evaluaciones", o sea que lo único del panel que
               tiene fecha estaba partido en dos grupos y cada mitad enterrada
               entre cosas que se hacen cuando uno quiere. La franja de arriba
               solo aparece cuando hay tareas pendientes —y nunca por un
               examen—, así que fuera de ese momento no había dónde mirar.

               El rótulo NO repite los nombres de las dos tarjetas: dice lo que
               las dos tienen en común y que no se deduce de ellas —que te las
               pone alguien más—. El diagnóstico también: no se hace cuando a
               uno le parece, lo pide el profesor para ubicarte. A quien da
               clase este grupo no le llega así: su panel se reordena entero en
               PANEL_DOCENTE, y Tareas y Exámenes van en «Tus alumnos». */
            { title: "Lo que te pone tu profesor", tiles: [
                { emoji: "📋", label: "Tareas", desc: "Con fecha límite, y se llenan solas con lo que entrenas", descProfe: "Pide cantidades y la tarea se llena sola con lo que entrenan", href: "tareas.html" },
                { emoji: "📝", label: "Exámenes", desc: "Con nota y reloj: una sola oportunidad por pregunta", descProfe: "Con nota y reloj, y el informe pregunta por pregunta de cada uno", href: "examenes.html" },
                /* Lo que tiene fecha, junto en un mes: las clases, las tareas y
                   los exámenes, con un plan para llegar a tiempo. A quien da
                   clase le va en «Tus clases» (PANEL_DOCENTE). Ver «Mi
                   calendario» en docs/decisiones/paneles.md. */
                { emoji: "📅", label: "Mi calendario", desc: "Tus clases, tareas y exámenes en el mes, con un plan para llegar a tiempo", descProfe: "Tu horario y las entregas de tus alumnos, con qué recordar y revisar en cada clase", href: "calendario.html" },
                /* El diagnóstico entra acá y no en un grupo propio: no se
                   practica, se APLICA —es tu profesor quien te lo pide para
                   ubicarte—, y lo que sale de él es el plan que te arma. Es
                   SOLO del alumnado: a quien da clase esta tarjeta lo llevaba
                   a informes.html?tema=diagnostico, una segunda puerta a
                   Informes, que ya tiene su tarjeta y su selector de tema. El
                   de arbitraje sigue siendo solo de administración. */
                { emoji: "🧭", label: "Diagnóstico de nivel", desc: "La prueba que ubica tu nivel y arma tu plan de entrenamiento", href: "entreno/diagnostico.html", soloAlumno: true },
                /* El test de 30 preguntas del estilo y el campeón mundial que
                   más se te parece va acá, como el diagnóstico, y no en
                   «Entrenamiento intermedio»: no se practica, lo pide el profe
                   (en la clase en vivo o como tarea), y es para todos los
                   niveles; en un escalón plegado, a quien no es intermedio no
                   le salía a la vista. Su profe ve qué le tocó a cada uno en
                   Informes («🏆 Campeón mundial de cada uno»). Ver «En el panel
                   del alumno» en docs/decisiones/entrenamiento.md. */
                { emoji: "🏆", label: "¿Qué campeón juega como tú?", desc: "30 preguntas: tu estilo y la campeona o el campeón mundial que más se te parece", href: "entreno/campeon.html", soloAlumno: true },
            ] },
            /* "Aprender" va antes que "Jugar y competir": esto es una academia,
               y lo primero que se ofrece al entrar es lo que se viene a hacer.
               Jugar sigue estando a un golpe de vista, justo debajo — no se
               esconde, se ordena. Mover un grupo de lugar es mover su objeto
               dentro de esta lista y nada más: todo lo que después retoca la
               grilla (administración, coordinación, el equipo docente) busca su
               grupo POR NOMBRE, nunca por la posición. */
            /* Al alumnado, lo que antes eran dos puertas (Entrenamiento y
               Estudio) se abre en el panel mismo, repartido por lo que es: lo
               que se lee y se aprende, lo que se estudia con el profe, y el
               entrenamiento por escalones —básico, intermedio, avanzado— y por
               habilidades. Lo pidió así el dueño de la Academia: con dos
               tarjetas genéricas, el alumno tenía que entrar para saber qué
               había adentro. Las fichas de Estudio abren su categoría
               (?cat=); las habilidades van juntas en una sola tarjeta.

               «Fichas de aperturas» y «Lecciones» se llaman así para no
               confundirse con sus vecinas: «Aperturas» a secas se leía igual
               que «Aperturas y celadas» (una se lee, la otra se practica), y
               «Aprende» dentro del grupo «Aprender» no decía qué era.

               Todas estas son `soloAlumno`: el panel de quien da clase se arma
               aparte (PANEL_DOCENTE) y sigue entrando por las dos puertas de
               siempre, que por eso están acá con `soloDocente`. Ver «El
               alumno ve el entrenamiento abierto» en docs/decisiones/paneles.md. */
            { title: "Aprender", plegable: true, tiles: [
                { emoji: "🏰", label: "Fichas de aperturas", desc: "Las que juegas con blancas: la idea, los planes y la posición que lo explica", href: "entreno/estudio.html?cat=apertura", soloAlumno: true },
                { emoji: "🛡️", label: "Defensas", desc: "Las fichas de las defensas que juegas con negras", href: "entreno/estudio.html?cat=defensa", soloAlumno: true },
                { emoji: "⚡", label: "Táctica", desc: "Las fichas de los motivos tácticos que se repiten", href: "entreno/estudio.html?cat=tactica", soloAlumno: true },
                { emoji: "♚", label: "Mates", desc: "Las figuras de mate que hay que conocer, del pasillo al de la Ópera", href: "entreno/estudio.html?cat=mate", soloAlumno: true },
                { emoji: "💡", label: "Conceptos", desc: "Las fichas de las ideas que deciden la partida", href: "entreno/estudio.html?cat=concepto", soloAlumno: true },
                { emoji: "🏁", label: "Finales", desc: "Las fichas de los finales: cómo se gana y cómo se salva", href: "entreno/estudio.html?cat=final", soloAlumno: true },
                { emoji: "⭐", label: "Aprende a jugar", desc: "Cómo se mueve cada pieza, el jaque, el enroque y más, juntando estrellas", href: "entreno/aprende-a-jugar.html", soloAlumno: true },
                { emoji: "🎓", label: "Lecciones", desc: "Interactivas, paso a paso", href: "entreno/aprender.html", soloAlumno: true },
                { emoji: "🧠", label: "Desafíos", desc: "Coronación, ganar material, salir del apuro y jaque mate", href: "entreno/desafios.html", soloAlumno: true },
                { emoji: "📖", label: "Artículos", desc: "Lecturas técnicas y pedagógicas", href: "articulos.html" },
                { emoji: "🏋️", label: "Entrenamiento", desc: "Ejercicios tácticos y lecciones interactivas", href: "entreno/index.html", soloDocente: true },
                { emoji: "📚", label: "Estudio", desc: "Aperturas, defensas, temas tácticos y conceptos: cada uno en una ficha de una pantalla", href: "entreno/estudio.html", soloDocente: true },
            ] },
            /* Lo que se estudia con el profe: el curso entero y lo que pasó en
               cada clase, que no se pierde al cerrarla —la partida se guarda
               sola y la ven, jugada por jugada, quienes fueron—. */
            { title: "Estudiar", plegable: true, tiles: [
                { emoji: "🏛️", label: "Cursos", desc: "Tus cursos completos, con tu línea de progreso", descProfe: "Los cursos de la Academia y el temario de cada uno", href: "cursos/academia/index.html" },
                { emoji: "🎞️", label: "Repasar mis clases", desc: "La partida de cada clase, jugada por jugada, con lo que comentó tu profe", descProfe: "Las partidas de tus clases, como las repasan tus alumnos", href: "repasar-clases.html" },
                { emoji: "🎧", label: "Audios de las clases", desc: "El audio de cada clase, para volver a escucharla, con lo que se dijo escrito", descProfe: "Sube el audio de cada clase para que tus alumnos la vuelvan a escuchar", href: "audios-clases.html" },
            ] },
            /* `escalon`: en la computadora se abre solo el del nivel del alumno
               (por su diagnóstico) y los otros dos arrancan plegados. Ver
               «Abierto, solo el entrenamiento de tu nivel» en
               docs/decisiones/paneles.md. */
            { title: "Entrenamiento básico", plegable: true, escalon: "basico", tiles: [
                { emoji: "🎯", label: "Coordenadas", desc: "Reconoce las casillas a toda velocidad", href: "entreno/coordenadas.html", soloAlumno: true },
                { emoji: "📷", label: "Memoria", desc: "Mira una posición unos segundos y reconstrúyela", href: "entreno/memoria.html", soloAlumno: true },
                { emoji: "👂", label: "De oído", desc: "Ve el tablero en tu cabeza, sin mirarlo", href: "entreno/oido.html", soloAlumno: true },
                { emoji: "♚", label: "Mates", desc: "Mate en 1, 2 o 3 jugadas", href: "entreno/mates.html", soloAlumno: true },
                { emoji: "🏆", label: "Practicar", desc: "Series de mates y tácticas, con racha y estrellas", href: "entreno/practicas.html", soloAlumno: true },
                { emoji: "🧩", label: "4×4", desc: "Ejercicios tácticos por nivel", href: "entreno/4x4.html", soloAlumno: true },
            ] },
            { title: "Entrenamiento intermedio", plegable: true, escalon: "intermedio", cerrado: true, tiles: [
                { emoji: "🗂️", label: "Ejercicios por tema", desc: "Clavadas, ataques dobles, mates, finales y táctica de ataque", href: "entreno/temas.html", soloAlumno: true },
                { emoji: "♞", label: "Aperturas y celadas", desc: "Líneas para memorizar jugándolas, con repaso espaciado", href: "entreno/aperturas.html", soloAlumno: true },
                /* La prueba de estilo va al lado de Aperturas y celadas: lo que
                   sale de ella es qué aperturas te quedan, y cada una lleva a
                   practicarla ahí. No va con el diagnóstico, en «Lo que te pone
                   tu profesor»: esta no te la pone nadie. Su profe la ve en
                   Informes, dentro de «Sus aperturas». */
                { emoji: "🎭", label: "Tu estilo de juego", desc: "Qué tipo de partida te gusta y qué aperturas te quedan", href: "entreno/estilo.html", soloAlumno: true },
                /* Las partidas de torneo que carga la academia, para analizarlas
                   (en «Mis estudios») y compartirlas con el profe. Su profe
                   las ve desde el informe de cada alumno. Ver «Mis partidas»
                   en docs/decisiones/entrenamiento.md. */
                { emoji: "♟️", label: "Mis partidas", desc: "Tus partidas de torneo, para analizarlas y compartirlas con tu profe", href: "mis-partidas.html", soloAlumno: true },
                { emoji: "🔬", label: "Mis estudios", desc: "Tus líneas con variantes y comentarios, el motor para buscar mejoras y tu repertorio", href: "entreno/mis-estudios.html", soloAlumno: true },
                { emoji: "📴", label: "Ejercicios sin internet", desc: "Guarda una tanda en el celular y resuélvela donde no hay señal", href: "entreno/sin-internet.html", soloAlumno: true },
            ] },
            { title: "Entrenamiento avanzado", plegable: true, escalon: "avanzado", cerrado: true, tiles: [
                { emoji: "👁️", label: "Visualización", desc: "Encuentra la línea sin mover ni una pieza", href: "entreno/visualizacion.html", soloAlumno: true },
                { emoji: "🧭", label: "Precisión posicional", desc: "Sin táctica inmediata: elige el plan correcto a largo plazo", href: "entreno/precision-posicional.html", soloAlumno: true },
                { emoji: "🏁", label: "Finales contra la máquina", desc: "Lucena, Philidor y los finales de libro, contra Stockfish", href: "entreno/finales.html", soloAlumno: true },
            ] },
            /* UNA tarjeta, y los veinte Tipos de entrenamiento adentro, en
               su propia página (entreno/tipos.html). Estuvieron un día cada uno
               con su tarjeta en el panel y lo alargaban el doble: en el celular
               había que bajar un buen rato para llegar a «Jugar y competir».
               Lo pidió así el dueño de la Academia. */
            { title: "Mejorar por habilidades", plegable: true, tiles: [
                { emoji: "💪", label: "Habilidades", desc: "El Detective, el Barrido, Aguanta, Salva las tablas y muchas más: cada habilidad con sus niveles", href: "entreno/tipos.html", soloAlumno: true },
            ] },
            /* Primero donde se juega de verdad contra otra persona, después el
               torneo, y al final el bot. «TV en vivo» y «Logros» ya no viven
               acá: están en «Tu cuenta» (ver el grupo, más abajo).

               «Racha táctica» se fue de acá porque ya es lo PRIMERO que hay
               dentro de juegos.html, en una franja ámbar a todo el ancho. Un
               mismo destino dos veces en el panel es el error que ya se cometió
               con «Torneos», y cuesta lo mismo: el segundo camino no se usa y
               de paso ensancha la grilla. Sigue enlazada desde Juegos, que es
               donde se la busca.

               Y por eso mismo «Torneos de la Academia» pudo volver a llamarse
               «Torneos» a secas: el nombre estaba largo para distinguirlo de la
               otra tarjeta que se llamaba igual, y esa otra es hoy «TV en
               vivo». Si algún día vuelve a haber dos «Torneos», el que se
               renombra es el nuevo.

               «Competir» va segunda, justo después de Juegos: es de donde se
               mudaron «En línea ahora» (retar), «Partidas en curso» y
               «Partidas terminadas». Juegos quedó para conocer las modalidades
               y armar partidas; Competir, para jugar contra otra persona y
               seguir esas partidas.

               «Torneos» y «TV en vivo» ya no tienen tarjeta propia: se entra desde Competir,
               que es donde vive todo lo de jugar contra otra persona. Un
               destino, un camino (ver «Racha táctica» arriba). */
            { title: "Jugar y competir", tiles: [
                { emoji: "🎲", label: "Juegos", desc: "Crazyhouse y otras modalidades — tu profesor te asigna el rival", descProfe: "Crazyhouse y otras modalidades — arma las partidas de tus alumnos", href: "juegos.html" },
                { emoji: "⚔️", label: "Competir", desc: "Torneos, TV en vivo, retos a quien esté en línea y tus partidas", descProfe: "Torneos para tus alumnos, TV en vivo, retos a quien esté en línea y sus partidas", href: "competir.html" },
                /* Quien es de CCDR POCOCI juega contra la profe Pame (su cara del
                   avatar y su nombre): ver «El bot de la profe Pame» en
                   docs/decisiones/juegos-y-torneos.md. */
                CONTRA_PAME
                    ? { photo: window.AvatarProfeOscar.ruta("cara"), label: "Juega contra mí", desc: "Practica contra la profe Pame", href: "tablero.html" }
                    : { photo: "img/oscar-avatar.jpg", label: "Juega contra mí", desc: "Practica contra Oscar, nuestro motor", href: "tablero.html" },
                /* Los mismos 5 ejercicios para dos compañeros, cada uno cuando
                   puede. Solo del alumnado: se reta a un compañero de clase.
                   Ver «Retos de ejercicios entre compañeros» en
                   docs/decisiones/juegos-y-torneos.md. */
                { emoji: "🆚", label: "Retos de ejercicios", desc: "Reta a un compañero a los mismos 5 ejercicios y mira quién resuelve más", href: "reto-ejercicios.html", soloAlumno: true },
            ] },
            /* «Mide tu nivel» (los dos diagnósticos) ya no existe: el de
               nivel está en «Lo que te pone tu profesor» y el de arbitraje
               es solo de administración. Las tarjetas que eran
               solo de administración —lector de planilla, tienda,
               actualizaciones, guía del profesor— ya no viven acá: quien
               administra tiene su propio panel (ADMIN_GROUPS) y las encuentra
               ahí. Al equipo docente y al alumnado nunca se les pintaban. */
            { title: "Herramientas", tiles: [
                { emoji: "📂", label: "Archivos", desc: "Sube tus PGN completos y revisa las partidas guardadas en clase — llévalos al tablero en vivo", href: "partidas.html", mantenimientoAlumno: true },
            ] },
            /* Para quien arbitra los torneos de sus alumnos: Pareo Integral
               (gratis, sin licencia) y la vitrina de las herramientas de
               arbitraje, que es donde están las de licencia. Al alumnado no se
               le pinta: el grupo queda vacío y no sale. Ver «Herramientas de
               arbitraje» y «Pareo Integral» en docs/decisiones/juegos-y-torneos.md. */
            { title: "Herramientas de arbitraje", tiles: [
                { emoji: "♟️", label: "Pareo Integral", desc: "Empareja un torneo con el Sistema Holandés de FIDE: rondas, resultados, desempates y el TRF. Con licencia", href: "pareo.html", soloDocente: true },
                { emoji: "🧰", label: "Todas las herramientas", desc: "La vitrina: la selección CODICADER por parámetros y las que vienen, con su licencia", href: "herramientas-arbitraje.html", soloDocente: true },
            ] },
            /* El orden lo pidió el dueño de la Academia: Configuración,
               Informes, Logros y, al alumnado, «¿Cómo van tus clases?» de
               última (se agrega más abajo, solo a su panel). «TV en vivo» ya
               no va acá: se entra desde Competir, con los torneos. */
            { title: "Tu cuenta", tiles: [
                { emoji: "⚙️", label: "Configuración", desc: "Tu perfil y contraseña", href: "configuracion.html" },
                { emoji: "📊", label: "Informes", desc: "Tu progreso y estadísticas", descProfe: "El progreso de tus alumnos y los informes a la casa", href: "informes.html" },
                { emoji: "🏅", label: "Logros", desc: "Tu racha de días entrenando y las medallas que has ganado", descProfe: "El catálogo de medallas y cómo se gana la racha de días", href: "logros.html" },
                /* La guía es del equipo docente (también el «?» de cada
                   página, js/ayuda-guia.js): al alumnado se le quita. */
                { emoji: "📘", label: "Guía del profesor", desc: "Todo lo que la plataforma deja hacer y cómo se hace", href: "guia-del-profesor-accesible.html", soloDocente: true },
                /* Lo que el alumno guarda y anota él (la bitácora es del
                   profe). Solo del alumnado: el profe ve lo que le comparten
                   desde el informe de cada alumno. Ver «Mi cuaderno» en
                   docs/decisiones/seguimiento-del-alumno.md. */
                { emoji: "📓", label: "Mi cuaderno", desc: "Las posiciones que guardaste, con tus notas", href: "cuaderno.html", soloAlumno: true },
                /* Al equipo docente, desde acá (PANEL_DOCENTE la ubica); al
                   alumnado se le suma al final, después de la encuesta. */
                Object.assign({ soloDocente: true }, TILE_AYUDA),
            ] },
        ];

        /* ---------- El panel de quien SUPERVISA ----------
           No entrena, no juega y no da clase: lo suyo es administrativo. Por
           eso no se le recorta el panel de siempre —quitarle tarjetas una por
           una deja la mitad olvidada a la vista—, sino que se le pinta OTRO,
           escrito entero acá.

           Arriba va «Lo urgente» (cargarUrgenteSupervisor) y debajo sus
           números. En la grilla, CADA DESTINO UNA SOLA VEZ: antes quince
           tarjetas abrían informes.html, cada una con otro ?tema=, cuando la
           página ya trae el selector de tema; ahora Informes es una tarjeta.
           Ver «El panel de quien supervisa, sin caminos repetidos» en
           docs/decisiones/paneles.md. */
        /* La lista vive en js/paginas-supervisor.js: supervisor.html reparte
           las mismas páginas en sus pestañas. */
        const SUPERVISOR_GROUPS = window.PaginasSupervisor.GRUPOS;

        /* ---------- El panel de quien ADMINISTRA ----------
           Quien administra NO DA CLASE: se encarga de que toda la empresa vaya
           bien y funcione bien. Antes le salía el panel de un profesor —iniciar
           clase, «Tu semana» con sus tareas, el registro de clases, la sesión en
           vivo, planes, asistencia presencial, informe mensual, subgrupos—,
           todo sobre una cuenta que no tiene alumnos propios. Como a quien
           supervisa, no se le recorta el panel de siempre tarjeta por tarjeta:
           se le pinta el suyo, entero, acá.

           Lo de dar clase lo sigue pudiendo MIRAR: «Ver como: profesor» (js/
           modo-vista.js) le pinta el panel de un profesor, que es para lo que
           existe ese selector. Y lo que ya veía de los profesores lo sigue
           viendo: Informes, Supervisión y el Tablero por academia muestran a
           todos, con el alcance que le da la base.

           «Revisar el contenido» está porque su trabajo es que todo funcione:
           son las páginas que el alumnado usa, para abrirlas y comprobarlas. */
        /* UNA sola puerta para cada cosa. Quien administra tiene dos
           pantallas y cada una hace lo suyo:
           - acá, en el panel de la Academia, están TODAS las páginas
             (informes, cobros, formularios, resultados…);
           - en admin.html, lo que se maneja adentro de esa página: lo urgente,
             las cuentas, supervisores, profesores y coordinadores, equipos.
           admin.html tenía además «Herramientas», una segunda lista de casi
           las mismas páginas, y este panel repetía «Lo urgente» y una tarjeta
           a una de sus secciones. Ahora cada destino está una sola vez. Lo que
           solo estaba en Herramientas (precios, prueba gratis, jugadores de
           chess-results, el arbitraje del público) vino para acá. Ver «Una
           sola puerta para cada cosa» en docs/decisiones/paneles.md. */
        /* La lista vive en js/paginas-admin.js: admin.html reparte las mismas
           páginas en sus secciones, y dos copias se irían separando. */
        const ADMIN_GROUPS = window.PaginasAdmin.GRUPOS;

        /* La vuelta al panel de arbitraje (arbitro.html). Quien instruye entra
           por ahí y con «Ir a la Academia» llega acá: sin este botón no tenía
           cómo volver. Es la misma pregunta del login (panelDeEntrada() de
           js/login.js): quién puede dar herramientas. Mirando con «Ver como»
           no sale: no es del panel que se está mirando. No frena el resto del
           panel, y si la pregunta falla, no se ofrece. Ver «El panel de
           arbitraje» en docs/decisiones/permisos-y-roles.md. */
        async function ofrecerArbitraje(real) {
            if (profile._persona || !!profile.is_admin !== !!real.is_admin) return;
            let instruye = real.is_admin === true;
            if (!instruye) {
                try {
                    const { data, error } = await sb.rpc("arbitros_puedo_dar");
                    instruye = !error && Array.isArray(data) && data.length > 0;
                } catch (_) { }
            }
            document.getElementById("ir-arbitraje").hidden = !instruye;
        }

        /* El resumen de arriba, el de toda la plataforma: los mismos tres números
           que ve quien supervisa (estudiantes, profesores, sin entrenar), pero de
           todos. Se cuentan en la base: mi_gente() trae el total en cada fila y
           informes_inactivos() se cuenta con `head` —sin bajarse la lista—,
           porque PostgREST corta a mil filas sin avisar. */
        async function cargarPanelAdmin() {
            document.getElementById("progreso-supervisor-titulo").textContent = "Toda la plataforma";
            const conteo = async (rol) => {
                const { data, error } = await sb.rpc("mi_gente", { p_busqueda: null, p_rol: rol, p_limite: 1, p_desde: 0 });
                if (error) return null;   // «—», no «0»: un cero se lee como dato
                return data && data.length ? Number(data[0].total) : 0;
            };
            const [nAlumnos, nProfes, inacRes] = await Promise.all([
                conteo("alumno"), conteo("profesor"),
                sb.rpc("informes_inactivos", { p_dias: 4 }, { count: "exact", head: true }),
            ]);
            document.getElementById("sup-alumnos").textContent = nAlumnos === null ? "—" : String(nAlumnos);
            document.getElementById("sup-profes").textContent = nProfes === null ? "—" : String(nProfes);
            const inac = document.getElementById("sup-inactivos");
            const inactivos = inacRes.error ? null : Number(inacRes.count || 0);
            inac.textContent = inactivos === null ? "—" : String(inactivos);
            inac.className = "text-2xl font-bold " + (inactivos > 0 ? "text-red-600 dark:text-red-400" : "text-brand-800 dark:text-white");
        }

        /* «Lo urgente», arriba de los números: el de quien supervisa (a quien
           da clase le va en la campana, cargarCampanaDocente()). Lo cuenta
           js/pendientes.js (el mismo de admin.html) y la base lo acota a su
           gente. Los que llevan días sin entrenar y las tareas vencidas NO van
           acá: ya son números de la tarjeta de abajo, y dos veces el mismo
           dato hace pensar que son dos cosas. Un conteo que falla dice que no
           se pudo revisar, nunca cero. */
        const URGENTE_SUPERVISOR = window.Pendientes ? Pendientes.DE_SUPERVISOR : [];
        /* La tarjeta la arma js/pendientes.js (Pendientes.pintar): la misma
           que usa la página de supervisión (supervisor.html). */
        async function cargarUrgente(claves, opciones) {
            if (!window.Pendientes) return;
            await Pendientes.pintar(sb, claves, Object.assign({ yo: profile.id, prefijo: "urgente-panel" }, opciones || {}));
        }

        /* Quien supervisa y nada más: si además administra, manda su panel de
           administración (salvo que esté mirando "como supervisor"). */
        function esSupervisorSolo() { return !!(profile && profile.es_supervisor && !profile.is_admin); }

        /* Mirando el panel de otra persona («Panel de:», js/modo-vista.js):
           qué es —profesor, coordinador, supervisor o estudiante— y, en el
           panel del estudiante, de quién son los datos. `profile.id` sigue
           siendo el de quien mira (lo que se escriba va a su nombre); lo que
           se LEE del estudiante se pide con su id. */
        function tipoPersona() { return profile && profile._persona ? ModoVista.tipoDe(profile._persona) : null; }
        function alumnoDelPanel() { return profile._persona ? profile._persona.id : profile.id; }

        async function cargarPanelSupervisor() {
            /* El panel de UN supervisor, mirado por quien administra: sus tres
               números los cuenta la base sobre lo que ÉL supervisa
               (panel_supervisor_de). mi_gente y mis_supervisados contestarían
               con los de quien mira. */
            if (profile._persona) {
                const { data, error } = await sb.rpc("panel_supervisor_de", { p_supervisor: profile._persona.id });
                const f = !error && data && data[0];
                document.getElementById("sup-alumnos").textContent = f ? String(f.alumnos) : "—";
                document.getElementById("sup-profes").textContent = f ? String(f.profesores) : "—";
                const inac = document.getElementById("sup-inactivos");
                inac.textContent = f ? String(f.inactivos) : "—";
                inac.className = "text-2xl font-bold " + (f && f.inactivos > 0 ? "text-red-600 dark:text-red-400" : "text-brand-800 dark:text-white");
                return;
            }
            // Lo cuenta js/pendientes.js, igual que en supervisor.html.
            const n = await Pendientes.aCargo(sb);
            const nAlumnos = n.alumnos || 0, nProfes = n.profesores || 0, inactivos = n.inactivos;
            document.getElementById("sup-alumnos").textContent = String(nAlumnos);
            document.getElementById("sup-profes").textContent = String(nProfes);
            const inac = document.getElementById("sup-inactivos");
            inac.textContent = inactivos === null ? "—" : String(inactivos);
            inac.className = "text-2xl font-bold " + (inactivos > 0 ? "text-red-600 dark:text-red-400" : "text-brand-800 dark:text-white");
            const aviso = document.getElementById("sup-aviso");
            if (profile._admin_real && !profile._persona) {
                aviso.textContent = "Estás mirando como supervisor desde la cuenta que administra: los números son los de esa cuenta, que no tiene ninguna asignada. Así se ve el panel; los datos los ve cada supervisor.";
                aviso.hidden = false;
            } else if (!nAlumnos && !nProfes) {
                aviso.textContent = "Todavía no tienes ninguna cuenta a tu cargo. Quien administra te las asigna desde el panel de Administración › Supervisores.";
                aviso.hidden = false;
            }
        }

        /* Un acceso "en mantenimiento" se apaga SOLO para el alumnado: el equipo
           docente lo sigue necesitando. Se apaga acá, en un solo lugar y sobre
           la lista ya armada, en vez de escribir `disabled` a mano en cada
           tile — así prender de nuevo un acceso es borrar una línea. Como todo
           filtro del sitio, esto decide qué se PINTA: la dirección sigue
           existiendo y quien la conozca entra igual. */
        /* Quien da clase y quien administra ven lo mismo: la regla permanente
           de que todo lo que se hace para los profesores vale también para
           quien administra, con el alcance que ya le da la base. Las tres
           funciones que reparten el panel entre sus dos públicos preguntan por
           acá, en vez de repetir el `||` y que a la cuarta se le olvide la
           mitad. */
        function esEquipoDocente() { return isTeacher || profile.is_admin; }

        function apagarEnMantenimiento() {
            if (esEquipoDocente()) return;
            TILE_GROUPS.forEach((g) => g.tiles.forEach((t) => {
                if (!t.mantenimientoAlumno) return;
                t.disabled = true;
                t.nota = "En mantenimiento";
                delete t.href;
            }));
        }

        /* El panel estaba escrito para el alumno de punta a punta, y a quien da
           clase le decía cosas que no son: que "tu profesor te asigna el rival"
           (lo asigna ella), que los torneos "los arma tu profesor" (los arma
           ella), que Informes es "tu progreso" (es el de sus 29 alumnos) o que
           la sesión en vivo es "el tablero con tu profesor". Tareas tenía el
           defecto al revés: su texto era el del profesor, así que al alumno le
           ofrecía asignarle material a unos alumnos que no tiene.

           No rompía nada —por eso nunca saltó—, que es justamente por lo que
           conviene que lo mire una prueba. El texto de cada rol vive junto al
           tile (`desc` y `descProfe`) y no repartido en `if`s por init(): así
           se ven los dos de un vistazo al leer la lista, y un tile nuevo que
           solo sirva para uno de los dos se nota enseguida.

           Se aplica sobre la lista ya armada y en un solo lugar, igual que
           apagarEnMantenimiento(). Vale para quien administra, como todo lo
           que se hace para los profesores. */
        function textosDelEquipoDocente() {
            if (!esEquipoDocente()) return;
            TILE_GROUPS.forEach((g) => g.tiles.forEach((t) => {
                if (t.descProfe) t.desc = t.descProfe;
                if (t.hrefProfe) t.href = t.hrefProfe;
            }));
        }

        /* ---------- El panel de quien da clase, por lo que hace ----------
           El panel del equipo docente era el del alumno con cosas encima: sus
           herramientas caían todas en «Herramientas» —preparar la clase,
           pasar lista, las justificaciones, el informe mensual, los
           subgrupos, y si coordina, cobros y solicitudes—, Informes vivía en
           «Tu cuenta» aunque es de sus alumnos, y el diagnóstico era una
           segunda puerta a Informes. Ahora, sobre la lista YA armada (así
           respeta lo que cada quien tiene: la preparación de rivales si se la
           activaron, lo de coordinación que no le apagaron), las tarjetas se
           reparten por lo que se viene a hacer. Se buscan por destino: una
           tarjeta nueva que no esté acá cae en «Otras», y
           verificar-panel.js pide que ese grupo no exista.
           Ver «El panel de quien da clase» en docs/decisiones/paneles.md. */
        const PANEL_DOCENTE = [
            { title: "Clase en vivo", id: "grupo-clase-en-vivo", destacado: true, hrefs: ["sesion.html"] },
            { title: "Tus alumnos", id: "grupo-tus-alumnos", hrefs: ["alumno-nuevo.html", "tareas.html", "examenes.html", "informes.html", "justificaciones.html", "libreta-torneos.html", "mis-partidas.html", "subgrupos.html"] },
            { title: "Tus clases", hrefs: ["proyecto.html", "calendario.html", "planes.html", "cuestionarios.html", "asistencia.html", "repasar-clases.html", "audios-clases.html", "partidas.html", "preparacion-rivales.html", "informe-mensual.html"] },
            { title: "Coordinación", hrefs: ["coordinacion.html", "solicitudes.html", "formularios.html", "mensualidades.html", "cobros.html"] },
            { title: "Aprender", hrefs: ["entreno/index.html", "entreno/estudio.html", "cursos/academia/index.html", "articulos.html", "historia-ajedrez.html"] },
            { title: "Jugar y competir", hrefs: ["juegos.html", "competir.html", "tablero.html"] },
            { title: "Herramientas", hrefs: ["pareo.html", "herramientas-arbitraje.html"] },
            { title: "Tu cuenta", hrefs: ["configuracion.html", "guia-del-profesor-accesible.html", "logros.html", "ayuda.html"] },
        ];
        function ordenarPanelDocente() {
            /* Al alumnado se le quitan las dos puertas del equipo docente
               (Entrenamiento y Estudio): lo que hay detrás ya está abierto en
               su panel, tarjeta por tarjeta. Se QUITAN, no se esconden: un
               enlace invisible sigue siendo una parada de tabulador. */
            if (!esEquipoDocente()) {
                TILE_GROUPS.forEach((g) => { g.tiles = g.tiles.filter((t) => !t.soloDocente); });
                /* «Tu cuenta» (Configuración, Informes, Logros, justificar
                   una ausencia y la encuesta) no se usa todos los días: va en
                   tarjetas chicas, de a dos por fila en el celular. Con las
                   grandes eran tres filas de casi una pantalla al final del
                   panel. Ver «El final del panel, en tarjetas chicas» en
                   docs/decisiones/paneles.md. */
                const cuenta = TILE_GROUPS.find((g) => g.title === "Tu cuenta");
                if (cuenta) cuenta.compacto = true;
                return;
            }
            const todas = TILE_GROUPS.flatMap((g) => g.tiles).filter((t) => !t.soloAlumno);
            const usadas = new Set();
            /* Con la misma mano que el del alumno: en el celular los grupos
               arrancan plegados (y se recuerda lo que cada quien abre), y «Tu
               cuenta» va en tarjetas chicas. La clase en vivo, que es lo del
               día, no se pliega. Ver «El panel del profe, con la misma mano»
               en docs/decisiones/paneles.md. */
            /* «Aprender» y «Jugar y competir» no son para dar clase: arrancan
               cerrados también en la computadora, y así lo de sus alumnos y sus
               clases queda junto, sin tener que bajar. Ver «El panel del profe,
               más corto» en docs/decisiones/paneles.md. */
            const grupos = PANEL_DOCENTE.map((g) => ({
                title: g.title, id: g.id, destacado: !!g.destacado,
                plegable: !g.destacado && g.title !== "Tu cuenta",
                cerrado: g.title === "Aprender" || g.title === "Jugar y competir" || g.title === "Herramientas",
                compacto: g.title === "Tu cuenta",
                tiles: g.hrefs.map((h) => todas.find((t) => t.href === h)).filter((t) => t && usadas.add(t)),
            })).filter((g) => g.tiles.length);
            const sueltas = todas.filter((t) => !usadas.has(t));
            if (sueltas.length) grupos.push({ title: "Otras", plegable: true, tiles: sueltas });
            TILE_GROUPS.splice(0, TILE_GROUPS.length, ...grupos);
        }

        /* ---------- El panel ADAPTADO: el alumno que no ve ----------
           Quien administra marca en admin.html que una persona es ciega
           (public.vision_personas). A ese alumno no se le recorta el panel de
           siempre —esconder tarjetas una por una deja la mitad a la vista—:
           se le arma OTRO, como a quien supervisa, solo con lo que se usa con
           lector de pantalla (tableros que se recorren con el teclado, con su
           recuadro de comandos y la posición dicha). Lo demás no se ofrece.
           Las tarjetas son las mismas de TILE_GROUPS, buscadas por destino, así
           que el mantenimiento y los textos valen igual; las de juegos hechos
           para jugar sin ver se suman acá. Una página que se adapte se agrega
           a su grupo. Ver «La visión de la persona la marca administración»
           en docs/decisiones/accesibilidad.md. */
        const PANEL_ADAPTADO = [
            { title: "Clase en vivo", destacado: true, hrefs: ["sesion.html"] },
            { title: "Lo que te pone tu profesor", id: "tareas", hrefs: ["tareas.html", "examenes.html", "entreno/diagnostico.html", "entreno/campeon.html"] },
            { title: "Aprender y estudiar", id: "aprender", hrefs: ["entreno/aprender.html", "entreno/estudio.html", "cursos/academia/index.html", "repasar-clases.html", "audios-clases.html", "articulos.html", "historia-ajedrez.html"] },
            { title: "Entrenar", id: "entrenar", hrefs: ["entreno/coordenadas.html", "entreno/mates.html", "entreno/practicas.html", "entreno/desafios.html", "entreno/4x4.html", "entreno/temas.html", "entreno/aperturas.html", "mis-partidas.html", "entreno/mis-estudios.html", "entreno/sin-internet.html", "entreno/visualizacion.html", "entreno/precision-posicional.html", "entreno/finales.html", "entreno/tipos.html"] },
            { title: "Jugar", id: "jugar", hrefs: ["te-reto.html", "tablero.html", "juegos.html", "competir.html", "reto-ejercicios.html"] },
            { title: "Tu cuenta", id: "cuenta", hrefs: ["ciegos.html", "configuracion.html", "informes.html", "logros.html", "cuaderno.html", "justificaciones.html", "encuesta-profesor.html", "ayuda.html"] },
        ];
        /* El Sonar, la Batalla naval y Memoria ya no van: la Academia pidió
           esconderlas a las cuentas ciegas (están en NO_ADAPTADAS de
           js/vision-cuenta.js; ver «Lo que no se puede hacer sin ver, no se
           ofrece» en docs/decisiones/accesibilidad.md). Coordenadas volvió:
           para quien no ve, el juego ES decir de qué color es la casilla. */
        const TILES_SOLO_ADAPTADO = [
            /* ¡Te reto! está adaptado (la jugada se escribe, el reloj se pide con
               «tiempo») y en el panel de siempre se llega desde Juegos; acá va
               a la mano, como el Sonar: la alumna ciega no lo encontraba. */
            { emoji: "🏆", label: "¡Te reto!", desc: "Encuentra la jugada en 10 segundos escribiéndola y encadena tu racha; «tiempo» dice cuánto te queda", href: "te-reto.html" },
            { emoji: "🦯", label: "Cómo se usa el modo adaptado", desc: "Cómo se dicen las casillas, los atajos del teclado y qué está adaptado", href: "ciegos.html" },
        ];
        /* Lo que en el panel de siempre dice otra cosa: acá se dice qué se
           encuentra adentro con lector de pantalla. */
        const DESC_ADAPTADO = {
            "juegos.html": "Ajedrez estándar y Niebla de guerra contra otro alumno, escribiendo la jugada: las demás modalidades todavía no están adaptadas",
            "competir.html": "Retos a quien esté en línea y los torneos; la partida se juega escribiendo la jugada",
            "tablero.html": "Juega contra Oscar, nuestro motor, escribiendo la jugada y oyendo la suya",
            "entreno/coordenadas.html": "Se dice una casilla y escribes si es blanca o negra, contra el reloj",
            "entreno/estudio.html": "Las fichas de aperturas, defensas, táctica, mates, conceptos y finales, con la posición dicha y la línea que se recorre escribiendo",
        };
        function armarPanelAdaptado() {
            const todas = TILE_GROUPS.flatMap((g) => g.tiles).concat(TILES_SOLO_ADAPTADO);
            const grupos = PANEL_ADAPTADO.map((g) => ({
                title: g.title, id: g.id, destacado: !!g.destacado, adaptado: true,
                tiles: g.hrefs.map((h) => todas.find((t) => t.href === h))
                    .filter(Boolean)
                    .map((t) => (DESC_ADAPTADO[t.href] ? { ...t, desc: DESC_ADAPTADO[t.href] } : t)),
            })).filter((g) => g.tiles.length);
            TILE_GROUPS.splice(0, TILE_GROUPS.length, ...grupos);
        }
        /* ---------- El panel para los más pequeños ----------
           Para alumnos de 5 a 8 años: pocas puertas, dibujos grandes, el nombre
           corto y sin descripciones, y un botón que lee en voz alta lo que hay.
           Lo enciende el alumno (o su familia) en Configuración, en ESTE
           aparato (`panel_pequenos_v1`), como el Modo Adaptado: suele ser la
           tableta de la casa. Las tarjetas son las mismas de TILE_GROUPS,
           buscadas por destino (así el mantenimiento y las marcas valen igual),
           con el nombre que entiende un niño. Ver «El panel para los más
           pequeños» en docs/decisiones/paneles.md. */
        const CLAVE_PEQUENOS = "panel_pequenos_v1";
        const PANEL_PEQUENOS = [
            { title: "Mi clase", destacado: true, hrefs: ["sesion.html"] },
            { title: "Lo que me pidió mi profe", hrefs: ["tareas.html"] },
            { title: "A entrenar", hrefs: ["entreno/mates.html", "entreno/4x4.html", "entreno/coordenadas.html", "entreno/aprender.html"] },
            { title: "A jugar", hrefs: ["tablero.html", "juegos.html"] },
            { title: "Mis premios", hrefs: ["logros.html"] },
        ];
        const NOMBRE_PEQUENOS = {
            "tareas.html": "Mis tareas",
            "entreno/coordenadas.html": "Las casillas",
            "entreno/aprender.html": "Aprender",
            "tablero.html": "Juega con Oscar",
            "juegos.html": "Juegos",
            "logros.html": "Mis medallas",
        };
        function quierePanelPequenos() {
            if (esEquipoDocente() || profile._persona || profile.role !== "alumno") return false;
            try { return localStorage.getItem(CLAVE_PEQUENOS) === "1"; } catch (e) { return false; }
        }
        function armarPanelPequenos() {
            const todas = TILE_GROUPS.flatMap((g) => g.tiles);
            const grupos = PANEL_PEQUENOS.map((g) => ({
                title: g.title, destacado: !!g.destacado, grande: true,
                tiles: g.hrefs.map((h) => todas.find((t) => t.href === h)).filter(Boolean)
                    .map((t) => ({ ...t, label: NOMBRE_PEQUENOS[t.href] || t.label })),
            })).filter((g) => g.tiles.length);
            TILE_GROUPS.splice(0, TILE_GROUPS.length, ...grupos);
            document.documentElement.classList.add("panel-pequenos");
            pintarBarraPequenos();
        }
        /* Arriba: «Escúchame» lee lo que hay (con la voz del navegador, la
           misma de «Activar voz») y «Volver al panel de siempre» lo apaga. */
        function pintarBarraPequenos() {
            if (document.getElementById("pequenos-barra")) return;
            const barra = document.createElement("div");
            barra.id = "pequenos-barra";
            barra.className = "mt-3 flex flex-wrap gap-3";
            const BTN = "rounded-2xl px-5 py-3 text-lg font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 focus-visible:ring-offset-2";
            const oir = document.createElement("button");
            oir.type = "button";
            oir.id = "pequenos-escuchar";
            oir.className = BTN + " bg-accent-500 text-brand-900 hover:bg-accent-400";
            const ic = document.createElement("span");
            ic.setAttribute("aria-hidden", "true");
            ic.textContent = "🔊 ";
            oir.append(ic, document.createTextNode("Escúchame"));
            oir.addEventListener("click", () => decirEnVoz(textoParaOir()));
            const volver = document.createElement("button");
            volver.type = "button";
            volver.id = "pequenos-volver";
            volver.className = "rounded-xl px-3 py-2 text-sm font-semibold border border-brand-200 dark:border-brand-700 text-brand-700 dark:text-brand-200 hover:bg-brand-50 dark:hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 self-center";
            volver.textContent = "Volver al panel de siempre";
            volver.addEventListener("click", () => {
                try { localStorage.removeItem(CLAVE_PEQUENOS); } catch (e) { /* nada */ }
                location.reload();
            });
            barra.append(oir, volver);
            document.getElementById("panel-subtitulo").after(barra);
        }
        function textoParaOir() {
            const nombre = (document.getElementById("welcome-name") || {}).textContent || "";
            const puertas = TILE_GROUPS.flatMap((g) => g.tiles).filter((t) => !t.disabled).map((t) => t.label);
            return "Hola " + nombre + ". Toca un dibujo para entrar: " + puertas.join(", ") + ".";
        }
        function decirEnVoz(texto) {
            try {
                if (window.BlindNotation && BlindNotation.speak) { BlindNotation.speak(texto); return; }
                if (!window.speechSynthesis) return;
                window.speechSynthesis.cancel();
                const u = new SpeechSynthesisUtterance(texto);
                u.lang = "es-CR";
                window.speechSynthesis.speak(u);
            } catch (e) { /* sin voz en este navegador */ }
        }

        /* ¿Es ciego el alumno de este panel? Lo dice la base; si tarda (la base
           saturada), vale lo último que se supo en este aparato. Mirando el
           panel de otra persona se pregunta por ESA persona. */
        async function alumnoCiego() {
            const id = profile._persona ? profile._persona.id : profile.id;
            const guardado = !profile._persona && document.documentElement.classList.contains("modo-ciego");
            try {
                const consulta = sb.from("vision_personas").select("vision").eq("persona_id", id).maybeSingle();
                const tope = new Promise((listo) => setTimeout(() => listo(null), 4000));
                const r = await Promise.race([consulta, tope]);
                if (r && !r.error) return !!(r.data && r.data.vision === "ciego");
            } catch (e) { console.error(e); }
            return guardado;
        }

        /* Los avisos de quien da clase (su campana): lo que se resuelve en una tarjeta que
           SÍ tiene. A quien no coordina no se le cuentan solicitudes ni
           cobros; sería decirle «al día» sobre algo que no puede ver. Su
           informe mensual va siempre (la base mira si tiene supervisión). */
        function tieneTarjeta(h) {
            return TILE_GROUPS.some((g) => g.tiles.some((t) => t.href === h));
        }
        function clavesUrgenteDocente() {
            const tiene = tieneTarjeta;
            return ["justificaciones", "examenesCongelados", "informePropio", "solicitudes", "examenesEntregados", "partidasTorneo", "estiloSeguimiento", "pagosPorConfirmar", "morosos"].filter((c) =>
                c === "informePropio" ? tiene("informe-mensual.html")
                : c === "estiloSeguimiento" ? tiene("informes.html")
                : c === "justificaciones" ? tiene("justificaciones.html")
                : c === "examenesCongelados" || c === "examenesEntregados" ? tiene("examenes.html")
                : c === "partidasTorneo" ? tiene("libreta-torneos.html")
                : c === "solicitudes" ? tiene("solicitudes.html")
                : tiene("mensualidades.html"));
        }

        function renderTileCard(t, destacado, compacto, grande) {
            const base = compacto
                ? "group flex flex-row items-center text-left gap-3 rounded-xl p-3 shadow-sm transition-all duration-200"
                : "group flex flex-col items-center text-center gap-2 rounded-2xl p-5 shadow-md transition-all duration-200"
                + (destacado ? " sm:flex-row sm:items-center sm:text-left sm:gap-5" : "");
            let el;
            if (t.disabled) {
                // Ni <a> ni <button>: un acceso apagado no debe recibir el foco
                // del teclado ni prometer un destino que no va a abrir. La
                // razón va escrita en la tarjeta (t.nota) — un cuadro gris sin
                // explicación se lee como una página rota.
                el = document.createElement("div");
                /* Se puede ENFOCAR aunque no lleve a ninguna parte: con Tab,
                   quien usa lector de pantalla se saltaba la tarjeta entera y
                   no se enteraba de que «Sesión en vivo» existe ni de por qué
                   está cerrada. Con role="link" y aria-disabled se anuncia
                   como «enlace, no disponible» y se lee su razón; sigue sin
                   `href`, así que no promete ningún destino. */
                el.tabIndex = 0;
                el.setAttribute("role", "link");
                /* `apagado` es para el candado que SÍ se va a abrir hoy —la
                   sesión en vivo mientras el profe no empieza—: ahí la nota
                   explica el candado, y con `opacity` sobre el blanco de la
                   tarjeta de al lado esa nota queda casi ilegible. Es la misma
                   pinta que ya usa el botón de la videollamada, que va pegado. */
                el.className = base + " cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 "
                    + (t.apagado ? t.apagado.clases : "bg-white/60 dark:bg-brand-900/60 opacity-60");
                el.setAttribute("aria-disabled", "true");
                /* Una ficha apagada que tiene algo que decir además de su
                   nota (la de «Crear cuenta de alumno» sin invitaciones lleva
                   a los planes): con clic o Enter, como cualquier enlace. */
                if (t.alPulsar) {
                    el.addEventListener("click", t.alPulsar);
                    el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); t.alPulsar(); } });
                }
            } else {
                el = document.createElement("a");
                el.href = t.href;
                el.className = base + " bg-white dark:bg-brand-900 hover:shadow-xl hover:-translate-y-0.5" + ((t.primary || t.pedido) ? " ring-2 ring-accent-500" : "");
            }
            /* Lo que el profe te pidió y todavía no hiciste se ILUMINA: el
               mismo anillo que «Sesión en vivo» y un punto que late en la
               esquina. El punto es adorno (`aria-hidden`) y se queda quieto
               con «reducir movimiento»: lo que dice va escrito en la
               etiqueta de abajo, que es lo que lee el lector de pantalla. */
            if (t.pedido && !t.disabled) {
                el.classList.add("relative");
                el.dataset.pedido = "1";
                const punto = document.createElement("span");
                punto.className = "absolute top-3 right-3 flex w-3 h-3";
                punto.setAttribute("aria-hidden", "true");
                punto.innerHTML = '<span class="absolute inline-flex w-full h-full rounded-full bg-accent-500 opacity-75 animate-ping motion-reduce:animate-none"></span>'
                    + '<span class="relative inline-flex w-3 h-3 rounded-full bg-accent-500"></span>';
                el.appendChild(punto);
            }
            const iconWrap = document.createElement("div");
            iconWrap.className = (compacto ? "w-10 h-10 rounded-lg text-xl " : grande ? "w-20 h-20 rounded-2xl text-5xl " : "w-14 h-14 rounded-xl text-3xl ") + "flex items-center justify-center overflow-hidden shrink-0 " + (t.primary ? "bg-accent-500/20" : "bg-brand-50 dark:bg-brand-800") + " group-hover:scale-105 transition-transform";
            if (t.photo) {
                // Foto real de Oscar en vez de un emoji genérico, igual que en tablero.html
                // ("Juega contra Oscar"): la etiqueta de al lado ya dice de qué se trata,
                // así que la imagen es puramente decorativa.
                const img = document.createElement("img");
                img.src = t.photo;
                img.alt = "";
                img.className = "w-full h-full object-cover";
                iconWrap.appendChild(img);
            } else {
                iconWrap.textContent = t.emoji;
                // El emoji es adorno: el nombre del acceso va escrito al lado. Sin
                // esconderlo, el lector de pantalla dice "persona levantando pesas,
                // Entrenamiento" en cada tarjeta del panel.
                iconWrap.setAttribute("aria-hidden", "true");
            }
            const texto = document.createElement("span");
            texto.className = "flex flex-col gap-1 " + (compacto ? "items-start min-w-0" : "items-center" + (destacado ? " sm:items-start" : ""));
            const label = document.createElement("span");
            label.className = "font-semibold " + (grande ? "text-lg " : "text-sm ") + ((t.apagado && t.apagado.tituloClases) || "text-brand-800 dark:text-white");
            label.textContent = t.label;
            const desc = document.createElement("span");
            /* En una tarjeta compacta la descripción va solo desde la
               tableta: en el celular el nombre («Configuración», «Logros»)
               ya dice a dónde lleva, y así caben dos por fila. */
            desc.className = "text-xs " + (compacto ? "hidden sm:block " : "") + ((t.apagado && t.apagado.notaClases) || "text-brand-450 dark:text-brand-350");
            desc.textContent = t.desc;
            // En el panel de los más pequeños no hay descripciones: el dibujo y
            // el nombre dicen a dónde lleva.
            if (grande) texto.append(label); else texto.append(label, desc);
            if (t.pedido && !t.disabled) {
                // Mismo par de colores que la llamada a la acción de la franja
                // de arriba, sobre el mismo fondo de tarjeta.
                const pedido = document.createElement("span");
                pedido.className = "text-[11px] font-semibold px-2 py-0.5 rounded-full border border-accent-500 text-accent-700 dark:text-accent-400";
                pedido.textContent = t.pedido;
                texto.appendChild(pedido);
            }
            if (t.aviso && !t.disabled) {
                const aviso = document.createElement("span");
                aviso.className = "text-[11px] font-semibold px-2 py-0.5 rounded-full bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200";
                aviso.textContent = t.aviso;
                texto.appendChild(aviso);
            }
            if (t.nota) {
                const nota = document.createElement("span");
                nota.className = "text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-brand-100 dark:bg-brand-800 text-brand-500 dark:text-brand-300";
                nota.textContent = t.nota;
                texto.appendChild(nota);
            }
            el.append(iconWrap, texto);
            return el;
        }

        /* ---------- «Crear cuenta de alumno» y el cupo de invitaciones ----------
           El profesor crea la cuenta de un alumno nuevo desde su panel
           (alumno-nuevo.html), gastando una del cupo que le fijó quien
           administra. Mientras le queden, la ficha dice cuántas; sin ninguna
           se apaga —sin `href`, pero se alcanza con Tab— y dice por qué y qué
           hacer: adquirir un plan mayor. Al pulsarla lo dice en un aviso con
           el botón a los planes, que es lo único que una ficha apagada no
           puede llevar escrito como enlace. El candado de verdad es la base
           (consumir_invitacion); esto solo lo enseña.
           Ver «La ficha Crear cuenta de alumno» en docs/decisiones/paneles.md. */
        function tarjetaAlumnoNuevo() {
            const t = { emoji: "🧑‍🎓", label: "Crear cuenta de alumno", href: "alumno-nuevo.html" };
            /* Mirando el panel de otra persona: la cuenta se crearía a nombre
               de quien mira, y el cupo que se ve sería el suyo. */
            if (profile._persona) {
                return Object.assign(t, { disabled: true, apagado: VLL_APAGADO, nota: "Desde su cuenta",
                    desc: "Las cuentas de sus alumnos las crea desde su propio panel" });
            }
            const c = CupoInvitaciones.de(profile);
            if (c.ilimitado) return Object.assign(t, { desc: "Invita a un alumno nuevo: le llega su acceso por correo o entra con un usuario", aviso: "Sin tope" });
            if (c.restantes > 0) {
                return Object.assign(t, { desc: "Invita a un alumno nuevo a tu clase: le llega su acceso por correo o entra con un usuario",
                    aviso: c.restantes === 1 ? "Te queda 1 invitación" : "Te quedan " + c.restantes + " invitaciones" });
            }
            return Object.assign(t, { disabled: true, apagado: VLL_APAGADO, nota: "Sin invitaciones",
                desc: CupoInvitaciones.textoSinCupo(c.max),
                alPulsar: async () => {
                    const ir = await Avisos.confirmar(CupoInvitaciones.textoSinCupo(c.max), {
                        titulo: "No te quedan invitaciones", aceptar: "Ver los planes", cancelar: "Ahora no",
                    });
                    if (ir) location.href = CupoInvitaciones.PLANES;
                } });
        }

        /* ---------- La videollamada de la clase ----------
           El botón que va al lado de «Sesión en vivo». Está SIEMPRE y arranca
           con candado: así el alumno sabe que existe antes de necesitarlo, en
           vez de descubrirlo el día que alguien se acuerda de mandarle el
           enlace. Se abre cuando alguno de sus profes tiene clase abierta.

           QUIÉN VE EL ENLACE NO LO DECIDE ESTA PÁGINA. La RLS de
           `profesor_videollamada` solo se lo entrega al alumno mientras ese
           profesor tenga una clase abierta, así que sin clase la columna
           `videollamada` de mis_clases() llega en null y acá no hay nada que
           esconder. El candado que se dibuja es el mismo que ya hizo cumplir
           la base — no una pantalla que tape un dato que igual viajó. */
        /* La pinta del botón apagado, en un solo lugar: se usa en los tres
           estados en que no hay a dónde entrar. Va con fondo gris y borde y no
           con `opacity`, que al lado del blanco de la tarjeta dejaba la nota
           casi ilegible — y esa nota es justamente la que explica el candado. */
        const VLL_APAGADO = {
            clases: "bg-brand-100 dark:bg-brand-900 border border-brand-200 dark:border-brand-700",
            tituloClases: "text-brand-700 dark:text-brand-200",
            notaClases: "text-brand-600 dark:text-brand-300",
        };

        let misClases = [];          // lo que devolvió mis_clases(): un renglón por profesor
        let misSalas = [];           // las salas propias, para el equipo docente: una por grupo
        let videollamadaLista = false;

        function cajaVideollamada(boton) {
            const el = document.createElement(boton.href ? "a" : "div");
            el.className = "group flex flex-1 flex-col items-center justify-center text-center gap-1 rounded-2xl p-4 shadow-md transition-all duration-200 sm:min-w-[13rem] "
                + boton.clases;
            if (boton.href) {
                el.href = boton.href;
                if (boton.fuera) { el.target = "_blank"; el.rel = "noopener noreferrer"; }
            } else {
                // Igual que un acceso apagado: sin `href`, así que no promete
                // un destino, pero se puede enfocar para leer por qué está
                // cerrado (ver renderTileCard()).
                el.tabIndex = 0;
                el.setAttribute("role", "link");
                el.setAttribute("aria-disabled", "true");
                el.classList.add("focus:outline-none", "focus-visible:ring-2", "focus-visible:ring-accent-400");
            }
            const icono = document.createElement("span");
            icono.className = "text-2xl leading-none";
            icono.setAttribute("aria-hidden", "true");
            icono.textContent = boton.emoji;
            const titulo = document.createElement("span");
            titulo.className = "font-semibold text-sm " + (boton.tituloClases || "text-brand-800 dark:text-white");
            titulo.textContent = boton.titulo;
            const nota = document.createElement("span");
            nota.className = "text-xs " + (boton.notaClases || "text-brand-450 dark:text-brand-350");
            nota.textContent = boton.nota;
            el.append(icono, titulo, nota);
            return el;
        }

        function botonVideollamadaAlumno() {
            if (!videollamadaLista) {
                return cajaVideollamada({ emoji: "📹", titulo: "Videollamada", nota: "Viendo si hay clase…",
                    ...VLL_APAGADO });
            }
            const clase = Videollamada.claseConLlamada(misClases, boardOwnerId);
            /* Tres estados, y los tres dicen POR QUÉ. Un candado sin
               explicación se lee como una página rota, y "hay clase pero tu
               profe no puso el enlace" es lo único que separa un botón que
               todavía no toca de uno que nunca va a funcionar. */
            if (!clase) {
                return cajaVideollamada({ emoji: "🔒", titulo: "Videollamada",
                    nota: "Se abre cuando tu profe empiece la clase",
                    ...VLL_APAGADO, clases: VLL_APAGADO.clases + " cursor-not-allowed" });
            }
            if (!Videollamada.esSeguro(clase.videollamada)) {
                return cajaVideollamada({ emoji: "🔒", titulo: "Videollamada",
                    nota: "Hay clase, pero tu profe todavía no puso el enlace",
                    ...VLL_APAGADO, clases: VLL_APAGADO.clases + " cursor-not-allowed" });
            }
            return cajaVideollamada({ emoji: "📹", titulo: Videollamada.etiqueta(clase.videollamada),
                // De quién es la llamada va escrito: con varios profesores, el
                // botón podría llevar a la clase de otro y eso no se adivina.
                nota: "Con " + (clase.profesor || "tu profe"),
                href: clase.videollamada, fuera: true,
                clases: "bg-accent-500 hover:bg-accent-600 hover:shadow-xl hover:-translate-y-0.5",
                tituloClases: "text-brand-900", notaClases: "text-brand-900/80" });
        }

        /* El equipo docente puede tener VARIAS salas —una por sede— así que
           se pinta una por sala y no un botón con menú: con dos o tres, verlas
           todas de un vistazo es más rápido que desplegar nada, y el nombre
           del grupo va escrito en cada una. A las tres de la tarde, quien va a
           dar clase en SJ tiene que poder apretar «SJ» sin pensarlo. */
        function botonesVideollamadaProfesor() {
            if (!videollamadaLista) {
                return [cajaVideollamada({ emoji: "📹", titulo: "Videollamada", nota: "Cargando…", ...VLL_APAGADO })];
            }
            /* Al profesor NO se le bloquea: él entra a la llamada ANTES de que
               haya clase abierta —es él quien la abre—, así que un candado ahí
               le cerraría la puerta por la que tiene que entrar primero. El
               candado es del alumno, que es quien no debe entrar a una llamada
               que no está pasando. */
            const salas = misSalas.filter((x) => Videollamada.esSeguro(x.enlace));
            if (!salas.length) {
                return [cajaVideollamada({ emoji: "📹", titulo: "Pon tu videollamada",
                    nota: "Tus alumnos la verán cuando abras la clase",
                    href: "configuracion.html#videollamada",
                    clases: "bg-white dark:bg-brand-900 border-2 border-dashed border-accent-400 hover:shadow-xl hover:-translate-y-0.5" })];
            }
            // Los grupos primero y la general al final, como en Configuración:
            // la general es el respaldo, no la que manda.
            salas.sort((a, b) => (a.grupo ? 0 : 1) - (b.grupo ? 0 : 1) || String(a.grupo).localeCompare(b.grupo, "es"));
            return salas.map((sala) => cajaVideollamada({
                emoji: "📹",
                titulo: Videollamada.etiqueta(sala.enlace),
                // Con varias salas, cuál es cuál no se adivina por el enlace.
                nota: sala.grupo ? "Clase de " + sala.grupo : (salas.length > 1 ? "Los demás grupos" : "Tu sala"),
                href: sala.enlace, fuera: true,
                clases: "bg-accent-500 hover:bg-accent-600 hover:shadow-xl hover:-translate-y-0.5",
                tituloClases: "text-brand-900", notaClases: "text-brand-900/80" }));
        }

        /* La tarjeta «Sesión en vivo» se abre con la clase, igual que el botón
           de la videollamada que va a su lado — y por la misma razón de fondo:
           el candado NO lo pone esta pantalla. Sin clase abierta la RLS no le
           entrega al alumno el tablero, así que entrar solo le pintaría una
           pantalla vacía. Lo que se dibuja acá es ese mismo candado, dicho
           antes de tocar, para que «hay clase» se pueda saber de un vistazo.

           Al equipo docente no se le bloquea nada: la clase la abre él, así que
           un candado ahí le cerraría la puerta por la que tiene que entrar
           primero. */
        let tileSesion = null;

        const CLASE_DE_OTRA_PERSONA = "Su clase en vivo se ve solo desde su cuenta";
        function tarjetaSesionEnVivo() {
            const t = tileSesion;
            if (!t) return null;
            const apagada = (desc, nota) => renderTileCard(
                Object.assign({}, t, { disabled: true, desc, nota, apagado: VLL_APAGADO }), true);
            if (esEquipoDocente()) return renderTileCard(t, true);
            if (!videollamadaLista) return apagada(t.desc, "Viendo si hay clase…");
            /* Mirando el panel de un estudiante no se sabe si tiene clase
               (mis_clases() es de quien mira), y decir «pide que te asignen un
               profesor» sería inventarle un problema. */
            if (profile._persona) return apagada(CLASE_DE_OTRA_PERSONA, "Desde su cuenta");
            // Sin ningún profesor no hay clase que esperar, y el panel ya se lo
            // dice con todas las letras: acá se nombra el motivo de verdad en
            // vez de un candado que parecería que se va a abrir solo.
            if (!misClases.length) return apagada("Pide que te asignen un profesor", "Sin profesor");
            if (!misClases.some((c) => c.clase_abierta)) {
                return apagada("Se abre cuando tu profe empiece la clase", "Todavía no hay clase");
            }
            return renderTileCard(t, true);
        }

        /* Que la clase se abra lo trae Realtime y la tarjeta se destapa sola:
           quien ve la pantalla lo nota, quien no la ve no se enteraba hasta
           volver a pasar por ahí. Se dice en una región viva, y solo en el
           CAMBIO: al cargar, la tarjeta ya lo dice y anunciarlo sería ruido. */
        let claseAbiertaAntes = null;
        function avisarCambioDeClase() {
            if (esEquipoDocente() || !videollamadaLista) return;
            const abierta = misClases.some((c) => c.clase_abierta);
            if (claseAbiertaAntes !== null && abierta !== claseAbiertaAntes) {
                const clase = misClases.find((c) => c.clase_abierta);
                document.getElementById("aviso-clase").textContent = abierta
                    ? `${(clase && clase.profesor) || "Tu profe"} abrió la clase: ya puedes entrar a la sesión en vivo.`
                    : "La clase en vivo terminó.";
            }
            claseAbiertaAntes = abierta;
        }

        function pintarClaseEnVivo() {
            avisarCambioDeClase();
            const wrap = document.getElementById("sesion-wrap");
            if (wrap) {
                wrap.innerHTML = "";
                const tarjeta = tarjetaSesionEnVivo();
                if (tarjeta) wrap.appendChild(tarjeta);
            }
            pintarVideollamada();
            CalendarioTaller.ponerEntrada(document.getElementById("calendario-taller"), entradaTaller());
            claseCompacta();
        }

        /* ---------- Sin clase, la clase en vivo ocupa una línea ----------
           Al alumno, «Sesión en vivo» y «Videollamada» con candado ocupaban
           casi una pantalla del celular la mayor parte del día, cuando no hay
           clase. No se esconden del todo —está decidido que el alumno sepa que
           existen antes de necesitarlas (ver «La videollamada de la clase»)—:
           se quedan en UNA línea que dice lo mismo que el candado, y que sigue
           alcanzándose con Tab y anunciándose como enlace no disponible. Cuando
           el profe abre la clase, Realtime repinta y vuelven las dos tarjetas
           grandes, solas. A quien da clase no le toca: la abre él. */
        /* ---------- Tu próxima clase ----------
           La línea de la clase en vivo, sin clase abierta, decía «Se abre
           cuando tu profe empiece la clase», pero no CUÁNDO. Si su profe tiene
           el horario puesto (asistencia.html → «Tu horario»), ahora lo dice:
           «Tu próxima clase: mañana a las 4:00 p. m., presencial».

           El horario del profe no se le abre al alumno —vería los de todos
           sus grupos—: mi_proxima_clase() le contesta solo la SUYA, con la
           misma regla con que se pasa lista (su subgrupo o su grupo). Sin
           horario no contesta nada y la línea dice lo de siempre. No se
           espera: llega y se repinta la línea. Ver «Tu próxima clase» en
           docs/decisiones/paneles.md. */
        let proximaClase = null;
        async function cargarProximaClase() {
            try {
                const { data, error } = await sb.rpc("mi_proxima_clase");
                if (error || !Array.isArray(data) || !data.length || !data[0].inicio) return;
                proximaClase = data[0];
                claseCompacta();
            } catch (e) { /* sin horario, la línea dice lo de siempre */ }
        }
        const FORMATO_DIA_CR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" });
        const FORMATO_HORA_CR = new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", hour: "numeric", minute: "2-digit" });
        const FORMATO_SEMANA_CR = new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", weekday: "long" });
        function textoProximaClase(c, ahora) {
            ahora = ahora || new Date();
            const inicio = new Date(c.inicio), fin = new Date(c.fin);
            const donde = c.modalidad === "en_linea" ? "en línea" : "presencial";
            const que = c.titulo ? " («" + c.titulo + "»)" : "";
            if (inicio <= ahora && ahora < fin) {
                return "Tu clase" + que + " es ahora, hasta las " + FORMATO_HORA_CR.format(fin) + ", " + donde + ". Se abre cuando tu profe la empiece";
            }
            const dia = FORMATO_DIA_CR.format(inicio);
            const hoy = FORMATO_DIA_CR.format(ahora);
            const manana = FORMATO_DIA_CR.format(new Date(ahora.getTime() + 86400000));
            const cuando = dia === hoy ? "hoy" : dia === manana ? "mañana" : "el " + FORMATO_SEMANA_CR.format(inicio);
            return "Tu próxima clase" + que + " es " + cuando + " a las " + FORMATO_HORA_CR.format(inicio) + ", " + donde;
        }

        function claseCompacta() {
            const wrap = document.getElementById("sesion-wrap");
            const grilla = wrap && wrap.parentElement;
            const seccion = grilla && grilla.closest("section");
            if (!seccion) return;
            const compacta = !esEquipoDocente() && !misClases.some((c) => c.clase_abierta);
            let linea = seccion.querySelector("[data-clase-compacta]");
            if (!linea) {
                linea = document.createElement("div");
                linea.dataset.claseCompacta = "1";
                linea.tabIndex = 0;
                linea.setAttribute("role", "link");
                linea.setAttribute("aria-disabled", "true");
                linea.className = "items-center gap-3 rounded-xl px-4 py-3 bg-brand-50 dark:bg-brand-800 text-sm text-brand-600 dark:text-brand-200 cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                seccion.appendChild(linea);
            }
            const motivo = !videollamadaLista ? "Viendo si hay clase…"
                : profile._persona ? CLASE_DE_OTRA_PERSONA
                : !misClases.length ? "Pide que te asignen un profesor"
                : proximaClase ? textoProximaClase(proximaClase)
                : "Se abre cuando tu profe empiece la clase";
            linea.replaceChildren();
            const candado = document.createElement("span");
            candado.setAttribute("aria-hidden", "true");
            candado.textContent = "🔒";
            const texto = document.createElement("span");
            const quien = document.createElement("strong");
            quien.className = "font-semibold text-brand-800 dark:text-white";
            quien.textContent = "Sesión en vivo y videollamada";
            texto.append(quien, document.createTextNode(": " + motivo));
            linea.append(candado, texto);
            // style.display y no `hidden`: la clase `flex`/`grid` de Tailwind le gana a ese atributo.
            linea.style.display = compacta ? "flex" : "none";
            grilla.style.display = compacta ? "none" : "";
            seccion.dataset.compacta = compacta ? "1" : "";
            botonCalendario();
        }

        /* ---------- Agregar a mi calendario ----------
           Las clases de las próximas cuatro semanas (mis_clases_proximas, la
           misma regla de «Tu próxima clase»), las tareas y los exámenes con
           fecha, en un .ics que abre el calendario del celular. Es una foto:
           si el profe cambia el horario, se vuelve a bajar (los UID no
           cambian, así que se actualiza en vez de duplicarse). Solo al alumno
           con profesor: sin profe no hay clase que agendar. Ver «Agregar a mi
           calendario» en docs/decisiones/paneles.md. */
        function botonCalendario() {
            const caja = document.getElementById("calendario-alumno");
            if (!caja) return;
            const ve = !esEquipoDocente() && !profile._persona && videollamadaLista && misClases.length > 0;
            if (ve && !caja.dataset.armado) {
                caja.dataset.armado = "1";
                const boton = document.getElementById("agregar-calendario");
                boton.addEventListener("click", () => bajarCalendario(boton, document.getElementById("agregar-calendario-estado")));
            }
            caja.hidden = !ve;
            ajustarTusClases();
        }

        /* ---------- El panel de taller ----------
           Un taller (el de los asesores del MEP) son unas pocas sesiones con
           fecha, no una clase de todas las semanas, y quien lo sigue no viene a
           entrenar todos los días: «Hoy te toca» y la racha le hablaban de
           otra cosa. En una academia con panel de taller (academias.panel_taller,
           lo enciende administración) esa tarjeta no se ve: en su lugar va el
           calendario de clases, y el subtítulo dice la próxima sesión. Las
           sesiones son las del horario de su profe (mis_clases_proximas, la
           misma regla de «Tu próxima clase» y del .ics). Ver «El panel de
           taller» en docs/decisiones/paneles.md. */
        async function esPanelTaller() {
            try {
                const { data, error } = await sb.rpc("mi_panel_taller");
                return !error && data === true;
            } catch (e) {
                return false;   // sin respuesta, el panel de siempre
            }
        }

        async function pintarPanelTaller(tallerP) {
            if (!(await tallerP)) return;
            document.getElementById("progreso-alumno").hidden = true;
            // Lo que practican solos: el reloj de la clase, el diagnóstico del curso y el torneo de práctica de Pareo.
            document.getElementById("practicas-taller").hidden = false;
            // Las grabaciones van aparte: si esa consulta falla, el calendario sale igual.
            // Las sesiones del curso dicen qué presentación va con cada grabación;
            // el worker las da solo a quien tiene acceso (si no, sin presentaciones).
            // mis_grabaciones() ya trae lo que lleva visto (sin los tramos sin clase).
            const [proximas, grabadas, curso] = await Promise.all([
                sb.rpc("mis_clases_proximas", { p_dias: 90 }).then((r) => r, () => ({})),
                sb.rpc("mis_grabaciones").then((r) => r, () => ({})),
                fetch("cursos/recursos/formacion-ajedrez/sesiones.json", { credentials: "same-origin" })
                    .then((r) => (r.ok ? r.json() : null)).catch(() => null),
            ]);
            const sesiones = !proximas.error && Array.isArray(proximas.data) ? proximas.data : [];
            const grabaciones = !grabadas.error && Array.isArray(grabadas.data) ? grabadas.data : [];
            const quedan = CalendarioTaller.pintar(document.getElementById("calendario-taller"), sesiones, {
                alBajar: (boton, estado) => bajarCalendario(boton, estado, 90),
                entrada: entradaTaller(),
                grabaciones,
                alVer: anotarYRecontar,
                presentaciones: curso && Array.isArray(curso.sesiones) ? curso.sesiones : [],
                responder: responderPreguntaVideo,
                respuestas: misRespuestasVideo,
            });
            pintarHorasTaller(grabaciones);
            if (!panelAdaptado && quedan) {
                const s = sesiones.find((x) => new Date(x.fin) > new Date());
                const T = CalendarioTaller;
                document.getElementById("panel-subtitulo").textContent = T.conPunto(new Date(s.inicio) <= new Date()
                    ? "Tu sesión es ahora, hasta las " + T.hora(s.fin)
                    : "Tu próxima sesión es el " + T.dia(s.inicio).toLowerCase() + " a las " + T.hora(s.inicio));
            }
        }

        /* Las preguntas dentro del video: la base corrige (la correcta solo
           la sabe ella) y anota la primera vez; devuelve la correcta, lo que
           contestó esa primera vez y si se anotó. Lo que ya contestó de una
           grabación se lee de grabacion_respuestas (sus filas: la RLS le da
           las suyas, y al profe que también es alumno, las de sus clases). Ver
           «Las preguntas dentro del video» en docs/decisiones/paneles.md. */
        async function responderPreguntaVideo(g, n, opcion) {
            const { data, error } = await sb.rpc("grabacion_pregunta_responder", { p_horario: g.horario_id, p_fecha: g.fecha, p_n: n, p_opcion: opcion, p_parte: g.parte || 1 });
            if (error) throw error;
            return data;
        }
        async function misRespuestasVideo(g) {
            const { data, error } = await sb.from("grabacion_respuestas").select("n, elegida, acerto")
                .eq("horario_id", g.horario_id).eq("fecha", g.fecha).eq("parte", g.parte || 1).eq("persona_id", profile.id).range(0, 99);
            if (error) throw error;
            return data || [];
        }

        /* Lo que vio de una grabación: la base lo junta con lo de antes y
           devuelve el total. Lo que rechaza (22023, 42501) no se vuelve a
           mandar; si no hubo red, se manda con lo que venga después. Ver
           «Cuánto vio cada uno» en docs/decisiones/paneles.md. */
        /* «Tus horas del taller»: lo que lleva de las horas del taller, contado
           por la base (taller_horas: clase en vivo + grabación, cada sesión
           hasta lo que dura; la presencial, con la práctica aprobada), y la
           práctica que sube de esa sesión. Si la base no contesta, la tarjeta
           no sale. Ver «Las horas del taller» en docs/decisiones/paneles.md. */
        let grabacionesTaller = [];
        async function pintarHorasTaller(grabaciones) {
            if (grabaciones) grabacionesTaller = grabaciones;
            const caja = document.getElementById("horas-taller");
            const [h, p] = await Promise.all([
                sb.rpc("taller_horas", { p_persona: profile.id }).then((r) => r, () => ({ error: true })),
                sb.from("taller_practicas").select("horario_id, estado, nota_revision, enviada_en")
                    .eq("persona_id", profile.id).range(0, 49).then((r) => r, () => ({ error: true })),
            ]);
            if (h.error || !Array.isArray(h.data)) { caja.hidden = true; return; }
            HorasTaller.pintar(caja, h.data, {
                practicas: !p.error && Array.isArray(p.data) ? p.data : [],
                grabaciones: grabacionesTaller,
                enviarPractica: enviarPracticaTaller,
                alCambiar: () => pintarHorasTaller(),
            });
        }
        async function enviarPracticaTaller(horarioId, selector, comentario, avisar) {
            const rutas = await selector.subirTodo(sb.storage.from("taller-practicas"), profile.id, avisar);
            avisar("Guardando…");
            const { error } = await sb.rpc("taller_practica_enviar", { p_horario: horarioId, p_archivos: rutas, p_comentario: comentario });
            if (error) throw new Error(error.message || "la base no la recibió");
        }
        // Lo que ve de una grabación repone horas: al anotarlo, se vuelve a
        // contar (a lo sumo una vez cada 20 s, que se anota cada 30).
        let recontarEn = 0;
        async function anotarYRecontar(g, tramos) {
            const total = await anotarLoVisto(g, tramos);
            if (Date.now() > recontarEn) {
                recontarEn = Date.now() + 20000;
                pintarHorasTaller().catch(() => {});
            }
            return total;
        }

        async function anotarLoVisto(g, tramos) {
            const { data, error } = await sb.rpc("grabacion_vista_anotar", { p_horario: g.horario_id, p_fecha: g.fecha, p_tramos: tramos, p_parte: g.parte || 1 });
            if (error) throw Object.assign(new Error(error.message || "No se pudo anotar"), { descartar: error.code === "22023" || error.code === "42501" });
            return data;
        }

        /* Si se puede entrar a la clase desde el renglón de hoy del
           calendario: la misma regla que la tarjeta «Sesión en vivo» y el
           botón de la videollamada (mis_clases(), que trae Realtime). */
        function entradaTaller() {
            if (!videollamadaLista || profile._persona) return null;
            const clase = Videollamada.claseConLlamada(misClases, boardOwnerId);
            const seguro = clase && Videollamada.esSeguro(clase.videollamada);
            return {
                abierta: !!clase,
                videollamada: seguro ? { href: clase.videollamada, etiqueta: Videollamada.etiqueta(clase.videollamada) } : null,
            };
        }

        async function bajarCalendario(boton, estado, dias = 28) {
            boton.disabled = true;
            estado.textContent = "Armando tu calendario…";
            try {
                const [c, t, x] = await Promise.all([
                    sb.rpc("mis_clases_proximas", { p_dias: dias }),
                    sb.rpc("tareas_con_avance", { p_alumno: profile.id, p_pendientes: true, p_limite: 50 }),
                    sb.rpc("examenes_con_nota", { p_alumno: profile.id, p_limite: 50 }),
                ]);
                if (c.error && t.error && x.error) throw c.error;
                const { texto, eventos } = CalendarioIcs.armar({
                    clases: c.error ? [] : c.data,
                    tareas: t.error ? [] : t.data,
                    examenes: x.error ? [] : x.data,
                });
                if (!eventos) {
                    estado.textContent = "Todavía no hay clases en el horario de tu profe ni tareas o exámenes con fecha. Cuando los haya, vuelve a tocar el botón.";
                    return;
                }
                CalendarioIcs.bajar(texto, "ajedrez-integral.ics");
                estado.textContent = "Listo: se bajó «ajedrez-integral.ics» con " + eventos
                    + (eventos === 1 ? " fecha" : " fechas")
                    + ". Ábrelo para agregarlas a tu calendario. Si tu profe cambia el horario, vuelve a bajarlo.";
            } catch (e) {
                estado.textContent = "";
                Avisos.avisar("No se pudo armar tu calendario. Revisa tu conexión y vuelve a intentarlo.", { tipo: "error" });
            } finally {
                boton.disabled = false;
            }
        }

        function pintarVideollamada() {
            const caja = document.getElementById("videollamada-wrap");
            if (!caja) return;
            caja.innerHTML = "";
            /* A un alumno sin ningún profesor no se le pinta: no hay clase que
               esperar, y el panel ya le dice con todas las letras que pida que
               le asignen uno. Un candado más ahí sería una promesa de algo que
               no va a llegar solo. */
            if (!esEquipoDocente() && videollamadaLista && !misClases.length) return;
            // Al alumno le toca UNA: la que la base ya eligió por su grupo.
            const botones = esEquipoDocente() ? botonesVideollamadaProfesor() : [botonVideollamadaAlumno()];
            botones.forEach((b) => caja.appendChild(b));
            /* Con una sola sala, el botón se estira hasta la altura de la
               tarjeta de al lado y la fila queda pareja. Con tres, estirar la
               tarjeta para acompañarlos la deja con media pantalla en blanco:
               ahí cada uno se queda con su alto. */
            if (caja.parentElement) caja.parentElement.classList.toggle("sm:items-start", botones.length > 1);
        }

        /* Se vuelve a preguntar entera en vez de mirar solo el evento que
           llegó: el alumno puede tener varios profesores y la clase la puede
           abrir cualquiera de ellos. */
        async function refrescarVideollamada() {
            /* Si la consulta falla se queda lo que ya había: vaciarlo ponía
               el candado en el botón de la videollamada en plena clase, por un
               refresco de Realtime que no llegó. */
            if (esEquipoDocente()) {
                const { data, error } = await sb.from("profesor_videollamada").select("grupo, enlace").eq("profesor_id", profile.id);
                if (!error) misSalas = data || [];
            } else {
                const { data, error } = await sb.rpc("mis_clases");
                if (!error) misClases = data || [];
            }
            videollamadaLista = true;
            pintarClaseEnVivo();
        }

        function renderTiles() {
            /* Quien puede buscar gente lo ve escrito en el campo. «Cobros»
               solo a quien tiene la tarjeta: a un profesor que no coordina
               se le sugería buscar algo que no puede ver. */
            if (buscaPersonas()) campoBusqueda.placeholder = tieneTarjeta("mensualidades.html")
                ? "Cobros, tareas, el nombre de un alumno…"
                : "Tareas, informes, el nombre de un alumno…";
            const grid = document.getElementById("tile-grid");
            /* Si el foco estaba en el título de un grupo (se llegó con
               #entrenar), repintar la grilla lo tiraba al <body>: vuelve al
               título del mismo grupo. */
            const conFoco = document.activeElement && grid.contains(document.activeElement)
                && document.activeElement.closest("h2") ? document.activeElement.closest("section") : null;
            const grupoConFoco = conFoco && conFoco.id;
            grid.innerHTML = "";
            TILE_GROUPS.forEach((group) => {
                /* Un grupo del que no queda ni un acceso utilizable no se
                   pinta. A la alumna, "Herramientas" le salía como un
                   encabezado y dos cuadros grises —sus dos accesos están en
                   mantenimiento—: una sección entera de la página que no lleva
                   a ninguna parte, que es la misma razón por la que se fue el
                   "Próximamente" sin fecha. Un acceso apagado ENTRE otros que
                   funcionan sí se queda, y con su razón escrita: ahí uno vino
                   por otra cosa y de paso se entera de que eso vuelve. */
                if (group.tiles.length === 0 || group.tiles.every((t) => t.disabled)) return;
                const section = document.createElement("section");
                // Para llegar directo desde los accesos rápidos (clases.html#entrenar).
                if (group.id) section.id = group.id;
                const heading = document.createElement("h2");
                heading.className = "font-serif text-lg font-bold text-brand-800 dark:text-white mb-3";
                /* El rótulo tiene los mismos dos públicos que la descripción de
                   un tile: "Lo que te pone tu profesor" es, del otro lado del
                   escritorio, lo que ELLA le pone a sus alumnos. Pero al revés
                   que `descProfe`, se ELIGE al pintar y no se escribe encima de
                   `group.title`: todo lo que retoca la grilla busca su grupo por
                   ese nombre, y un título mutado dejaría esas búsquedas sin
                   encontrarlo. Al alumnado no le fallaría nunca —el rótulo solo
                   cambia para el equipo docente—, así que se descubriría en el
                   panel de otra persona. */
                heading.textContent = (esEquipoDocente() && group.titleProfe) || group.title;
                // Lo que se busca: el rótulo que se VE, no el de la lista.
                section.dataset.buscar = textoBuscable(heading.textContent);
                const tilesGrid = document.createElement("div");
                // Un grupo destacado lleva un solo acceso: en la grilla de cuatro
                // columnas quedaría un cuadrito perdido a la izquierda, así que
                // ocupa el ancho entero.
                // Un grupo destacado lleva la tarjeta ancha y, a su derecha, el
                // botón de la videollamada: 1fr para la tarjeta y lo que pida el
                // botón. En el celular se apilan, que es donde un botón al lado
                // dejaría las dos cosas ilegibles.
                /* En el panel adaptado, dos columnas como mucho: quien ve
                   poco y acompaña a quien no ve lee la tarjeta entera. */
                tilesGrid.className = group.destacado
                    ? "grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-4 md:gap-5"
                    : group.grande
                    ? "grid grid-cols-2 sm:grid-cols-4 gap-4 md:gap-5"
                    : group.compacto
                    ? "grid grid-cols-2 lg:grid-cols-3 gap-3"
                    : group.adaptado
                    ? "grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-5"
                    : "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-5";
                group.tiles.forEach((t) => {
                    if (!t.videollamada) {
                        const tarjeta = renderTileCard(t, !!group.destacado, !!group.compacto, !!group.grande);
                        tarjeta.dataset.buscar = buscableDeTile(t);
                        tilesGrid.appendChild(tarjeta);
                        return;
                    }
                    /* La tarjeta de la clase en vivo va dentro de un envoltorio
                       para poder repintarla sola cuando se abre o se cierra una
                       clase — repintar la grilla entera cerraría cualquier cosa
                       que estuviera abierta debajo. Va con `contents`, así que
                       para el grid la celda sigue siendo la tarjeta: sin eso, el
                       envoltorio se comería el `sm:items-start` y la tarjeta
                       dejaría de estirarse. */
                    tileSesion = t;
                    const envoltorio = document.createElement("div");
                    envoltorio.id = "sesion-wrap";
                    envoltorio.className = "contents";
                    // La tarjeta de adentro se repinta sola; el texto que se
                    // busca vive en el envoltorio, que no se repinta.
                    envoltorio.dataset.buscar = buscableDeTile(t);
                    tilesGrid.appendChild(envoltorio);
                    const caja = document.createElement("div");
                    caja.id = "videollamada-wrap";
                    // Una celda del grid que apila lo que lleve dentro: con
                    // una sala se ve como un botón, con tres son tres.
                    caja.className = "flex flex-col gap-3";
                    tilesGrid.appendChild(caja);
                });
                if (group.plegable) armarPlegable(section, heading, tilesGrid, group);
                else section.append(heading, tilesGrid);
                grid.appendChild(section);
            });
            pintarClaseEnVivo();
            aplicarBusqueda();
            if (grupoConFoco && (!document.activeElement || document.activeElement === document.body)) enfocarGrupo(grupoConFoco);
        }

        /* ---------- Los grupos de entrenamiento se pliegan ----------
           Con el entrenamiento abierto tarjeta por tarjeta, el panel del alumno
           medía en el celular unas nueve pantallas, y «Jugar y competir»
           quedaba a seis de distancia. Los seis grupos de entrenamiento
           (`plegable`) llevan su título como botón, con cuántos accesos tiene
           cada uno al lado: en el celular arrancan CERRADOS y en la computadora
           abiertos, que ahí sí caben. Lo que cada quien abre o cierra se
           recuerda en este aparato.

           El título sigue siendo un <h2> —se salta de grupo en grupo con lector
           de pantalla— y adentro va el botón con `aria-expanded`, que es lo que
           dice si está abierto. La grilla se esconde con `style.display` y no
           con `hidden`: la clase `grid` de Tailwind le gana a ese atributo.
           Mientras se busca, los grupos se abren solos (aplicarBusqueda): un
           resultado dentro de un grupo cerrado no se vería. Ver «Los grupos de
           entrenamiento se pliegan en el celular» en docs/decisiones/paneles.md. */
        const CLAVE_GRUPOS = "panel_grupos_abiertos_v1";
        /* El escalón de entrenamiento que le toca al alumno («basico»,
           «intermedio» o «avanzado»), sacado del nivel de su último
           diagnóstico (abrirMiEscalon). Null mientras no se sepa. */
        let miEscalon = null;
        // Si salió de un diagnóstico de verdad: solo entonces se dice «tu nivel».
        let nivelSabido = false;
        function gruposGuardados() {
            try { const o = JSON.parse(localStorage.getItem(CLAVE_GRUPOS) || "{}"); return o && typeof o === "object" ? o : {}; }
            catch (e) { return {}; }
        }
        const enCelular = () => !!(window.matchMedia && window.matchMedia("(max-width: 639px)").matches);
        let plegables = 0;
        function armarPlegable(section, heading, tilesGrid, group) {
            const id = "grupo-plegable-" + (++plegables);
            tilesGrid.id = id;
            const titulo = heading.textContent;
            heading.textContent = "";
            heading.dataset.titulo = titulo;
            heading.className = "font-serif text-lg font-bold text-brand-800 dark:text-white";
            const boton = document.createElement("button");
            boton.type = "button";
            boton.setAttribute("aria-controls", id);
            boton.className = "flex items-center gap-2 text-left rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            const flecha = document.createElement("span");
            flecha.setAttribute("aria-hidden", "true");
            flecha.className = "inline-flex transition-transform";
            flecha.innerHTML = '<svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor"><path d="M7 4l7 6-7 6z"/></svg>';
            const nombre = document.createElement("span");
            nombre.textContent = titulo;
            boton.append(flecha, nombre);
            heading.appendChild(boton);

            // Cuántos accesos tiene, y (si toca) que ahí está lo último que hizo.
            const n = group.tiles.length;
            const cuenta = document.createElement("span");
            cuenta.className = "text-xs text-brand-500 dark:text-brand-300";
            cuenta.textContent = n === 1 ? "1 acceso" : n + " accesos";
            const ultimo = document.createElement("span");
            ultimo.dataset.ultimo = "1";
            ultimo.className = "text-xs font-semibold text-brand-700 dark:text-brand-200";
            ultimo.hidden = true;
            ultimo.textContent = "· aquí está lo último que hiciste";
            /* «tu nivel», al lado del grupo de entrenamiento que le toca. */
            const suNivel = document.createElement("span");
            suNivel.dataset.tuNivel = "1";
            suNivel.className = "text-[11px] font-semibold px-2 py-0.5 rounded-full bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200";
            suNivel.textContent = "tu nivel";
            suNivel.hidden = !(group.escalon && group.escalon === miEscalon && nivelSabido);
            const cabeza = document.createElement("div");
            cabeza.className = "flex items-baseline flex-wrap gap-x-2 gap-y-1 mb-3";
            cabeza.append(heading, cuenta, suNivel, ultimo);

            const guardado = gruposGuardados()[group.title];
            const poner = (abierto) => {
                boton.setAttribute("aria-expanded", abierto ? "true" : "false");
                section.dataset.abierto = abierto ? "1" : "";
                flecha.style.transform = abierto ? "rotate(90deg)" : "";
                tilesGrid.style.display = abierto || campoBusqueda.value.trim() ? "" : "none";
            };
            section.dataset.plegable = "1";
            if (group.escalon) section.dataset.escalon = group.escalon;
            section._abrirPorNivel = () => {
                suNivel.hidden = !nivelSabido || group.escalon !== miEscalon;
                if (gruposGuardados()[group.title] === undefined && !enCelular()) poner(group.escalon === miEscalon);
            };
            const cerradoDeEntrada = group.escalon && miEscalon ? group.escalon !== miEscalon : group.cerrado;
            poner(guardado !== undefined ? !!guardado : !(enCelular() || cerradoDeEntrada));
            boton.addEventListener("click", () => {
                const abierto = section.dataset.abierto !== "1";
                poner(abierto);
                try { const o = gruposGuardados(); o[group.title] = abierto; localStorage.setItem(CLAVE_GRUPOS, JSON.stringify(o)); } catch (e) {}
            });
            section.append(cabeza, tilesGrid);
        }

        /* ---------- El buscador de accesos ----------
           Filtra la grilla que YA está pintada: lo que el rol de cada quien no
           tiene no está en la grilla, así que tampoco aparece al buscar. No
           hay una segunda lista de destinos que se pueda desordenar de la
           primera; lo único propio es CLAVES_BUSQUEDA, las palabras con que la
           gente pide una cosa que se llama distinto («pagos» es Cobros,
           «contraseña» es Configuración). Van por destino (el href sin su
           ?tema=), así que valen igual en el panel de quien supervisa. Cada
           clave tiene que ser cierta: está porque ESA página lo tiene. */
        const CLAVES_BUSQUEDA = {
            "sesion.html": "clase en vivo tablero videollamada meet zoom teams pizarra",
            "tareas.html": "deberes asignaciones pendientes fecha limite",
            "examenes.html": "prueba pruebas evaluacion evaluaciones nota notas",
            "entreno/index.html": "ejercicios practicar tactica mates coordenadas lecciones problemas",
            "entreno/estudio.html": "fichas aperturas defensas repasar conceptos",
            "entreno/estudio.html?cat=apertura": "fichas blancas italiana espanola",
            "entreno/estudio.html?cat=defensa": "fichas negras siciliana francesa caro kann",
            "entreno/estudio.html?cat=tactica": "fichas clavada tenedor ataque doble motivos",
            "entreno/estudio.html?cat=mate": "fichas mates mate pasillo coz anastasia boden morphy opera",
            "entreno/estudio.html?cat=concepto": "fichas estrategia plan peon pasado",
            "entreno/estudio.html?cat=final": "fichas finales lucena philidor oposicion torre dama",
            "entreno/aprender.html": "aprende aprender interactivas",
            "entreno/tipos.html": "tipos de entrenamiento detective barrido aguanta tablas maestro",
            "entreno/mates.html": "mate jaque mate en uno en dos",
            "entreno/coordenadas.html": "casillas letras numeros",
            "entreno/practicas.html": "series racha estrellas tactica",
            "entreno/temas.html": "tactica clavadas ataque doble finales",
            "entreno/aperturas.html": "celadas trampas lineas repertorio",
            "mis-partidas.html": "partidas torneo torneos planilla pgn analizar analisis compartir profe rondas",
            "entreno/mis-estudios.html": "estudio estudios lichess pgn analisis analizar variantes motor stockfish mejoras repertorio capitulos",
            "entreno/sin-internet.html": "offline sin señal sin conexion sin datos bus viaje descargar",
            "entreno/finales.html": "motor stockfish lucena philidor",
            "cursos/academia/index.html": "curso temario lecciones",
            "articulos.html": "leer lecturas blog",
            "historia-ajedrez.html": "historia campeones kasparov predecesores partidas clasicas steinitz lasker capablanca alekhine fischer",
            "juegos.html": "partidas jugar rival crazyhouse niebla variantes modalidades",
            "competir.html": "retar reto en linea conectados partidas en curso terminadas rival torneo torneos competencia rondas tabla tv ver partidas en directo transmision",
            "tablero.html": "bot motor oscar jugar contra la computadora",
            "logros.html": "medallas racha premios",
            "cuaderno.html": "notas apuntes posiciones guardadas favoritas",
            "calendario.html": "agenda horario fechas mes semana plan entregas vence cuando",
            "reto-ejercicios.html": "retar companero duelo ejercicios competir quien resuelve mas",
            "entreno/diagnostico.html": "nivel examen de nivel prueba de nivel",
            "entreno/estilo.html": "estilo de juego aperturas defensas repertorio que apertura jugar atacar posicional",
            "entreno/campeon.html": "campeon mundial campeona test estilo de juego tal kasparov carlsen a quien me parezco",
            "nivel-de-arbitraje.html": "arbitro reglamento fide",
            "arbitraje.html": "arbitro reglamento fide revisar",
            "pareo.html": "pareo emparejar emparejamientos suizo holandes fide desempates buchholz sonneborn arbitro arbitraje torneo rondas trf swiss manager",
            "arbitro.html": "arbitraje arbitros seminario seminarios sala en vivo instructor herramientas",
            "herramientas-arbitraje.html": "herramientas arbitraje licencia seleccion codicader jde vitrina",
            "partidas.html": "pgn partidas guardadas carpetas subir",
            "informes.html": "progreso estadisticas notas reportes asistencia alumnos informe a la casa encargados padres sin entrenar inactivos diagnostico nivel cursos mates tactica coordenadas concentracion",
            "informes.html?tema=diagnostico-publico": "visitantes enlace publico sin cuenta contactos",
            "configuracion.html": "contrasena clave perfil cuenta tema colores tablero piezas avisos notificaciones videollamada voz",
            "admin.html": "cuentas usuarios roles crear cuenta urgente pendientes supervisores coordinadores equipos sin profesor",
            "supervision.html": "profesores informe mensual actividad",
            "academias.html": "academia supervisor",
            "prospectos.html": "prospectos interesados clientes familias llamar seguimiento",
            "premios-academia.html": "premios recompensas canjes entregar academia puntos",
            "tablero-academias.html": "cifras numeros del mes",
            "planes.html": "planificar preparar clase posiciones",
            "cuestionarios.html": "kahoot preguntas opciones quiz concurso juego de preguntas trivia",
            "asistencia.html": "pasar lista presencial aula",
            "justificaciones.html": "justificar ausencia falta faltas falte excusa constancia medica dictamen incapacidad permiso",
            "libreta-torneos.html": "libreta torneo torneos planilla partida partidas tablero ronda errores comentarios",
            "informe-mensual.html": "informe del mes supervision",
            "subgrupos.html": "listas grupos de alumnos",
            "alumno-nuevo.html": "crear cuenta nueva alumno nuevo estudiante invitar invitacion invitaciones inscribir alta matricular",
            "guia-del-profesor-accesible.html": "ayuda manual como se hace",
            "ayuda.html": "ayuda como se hace pasos dudas instrucciones familia padres encargados",
            "coordinacion.html": "cuentas usuarios profesores alumnos",
            "solicitudes.html": "aprobar nuevos unirse inscripciones",
            "formularios.html": "inscripcion inscripciones enlace respuestas alta crear cuenta alumno nuevo",
            "satisfaccion.html": "encuesta satisfaccion opinion calificar profesores alumnos contentos se van",
            "encuesta-profesor.html": "encuesta opinion calificar profesor",
            "encuestas-curso.html": "encuesta anonima curso ciegos accesible desercion expectativas",
            "mensualidades.html": "pagos pago mensualidad mensualidades dinero morosos morosidad recibos",
            "reportes.html": "word pdf actividades periodo",
            "accesos.html": "cupos paquetes acceso",
        };

        // Sin tildes y en minúscula: «contraseña», «contrasena» y «CONTRASEÑA»
        // encuentran lo mismo, como el buscador de admin.html.
        // Y solo letras y números, separados por un espacio (con uno al
        // principio): así cada palabra buscada se compara con el COMIENZO de
        // una palabra. «mari» encuentra a María, no la tarjeta de Cursos por
        // decir «temario».
        function textoBuscable(t) {
            return " " + String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
                .replace(/[^a-z0-9]+/g, " ").trim();
        }
        function buscableDeTile(t) {
            const destino = String(t.href || "").split("?")[0];
            // Primero la dirección completa: un tema de Informes con tarjeta
            // propia no hereda las palabras de toda la página.
            const claves = CLAVES_BUSQUEDA[t.href] !== undefined ? CLAVES_BUSQUEDA[t.href] : (CLAVES_BUSQUEDA[destino] || "");
            return textoBuscable([t.label, t.desc, t.nota || "", claves].join(" "));
        }

        const campoBusqueda = document.getElementById("buscar-panel-campo");
        const estadoBusqueda = document.getElementById("buscar-panel-estado");
        let primeroDeLaBusqueda = null;
        let anuncioBusqueda = null;
        let accesosEncontrados = 0, personasEncontradas = 0;

        /* ---------- Buscar personas ----------
           Además de las tarjetas, el buscador encuentra a la GENTE: «María»
           lleva al informe de María. Lo que se puede encontrar lo decide la
           base, no esta página: mi_gente() devuelve solo a quien cada uno
           alcanza (sus alumnos si da clase; sus profesores y los alumnos de
           ellos si coordina o supervisa; todos si administra), filtra sin
           tildes y corta. Al alumnado no se le busca gente: no la tiene. */
        const PERSONAS_A_LA_VEZ = 6;
        let busquedaDePersonas = 0, esperaDePersonas = null;

        function buscaPersonas() {
            return !!profile && (esEquipoDocente() || profile.es_supervisor || profile.es_coordinador);
        }
        function ofreceCoordinacion() {
            return !!profile && (profile.is_admin || profile.es_coordinador || profile.es_supervisor);
        }
        // A dónde lleva cada persona: el alumno, a su informe; quien da clase,
        // a Coordinación con su nombre puesto (si quien busca puede entrar ahí).
        function destinoDePersona(p) {
            if (p.role === "alumno") return { href: "informes.html?alumno=" + encodeURIComponent(p.id), que: "Ver su informe" };
            if (ofreceCoordinacion()) return { href: "coordinacion.html?buscar=" + encodeURIComponent(p.full_name || p.email || ""), que: "Verlo en Coordinación" };
            return null;
        }

        function pintarPersonas(filas, total) {
            const caja = document.getElementById("buscar-personas");
            const lista = document.getElementById("buscar-personas-lista");
            const mas = document.getElementById("buscar-personas-mas");
            lista.innerHTML = "";
            mas.textContent = "";
            let pintadas = 0;
            filas.forEach((p) => {
                const destino = destinoDePersona(p);
                if (!destino || (session && p.id === session.user.id)) return;
                const li = document.createElement("li");
                const a = document.createElement("a");
                a.href = destino.href;
                a.className = "flex items-center justify-between gap-3 rounded-xl bg-white dark:bg-brand-900 shadow-md px-4 py-3 hover:shadow-lg transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                const quien = document.createElement("span");
                quien.className = "min-w-0";
                const nombre = document.createElement("span");
                nombre.className = "block font-semibold text-sm text-brand-800 dark:text-white truncate";
                nombre.textContent = p.full_name || p.email || "Sin nombre";
                const dato = document.createElement("span");
                dato.className = "block text-xs text-brand-500 dark:text-brand-300 truncate";
                dato.textContent = [p.role === "alumno" ? "Alumno" : (p.is_admin ? "Administración" : "Profesor"), p.grupo].filter(Boolean).join(" · ");
                quien.append(nombre, dato);
                const que = document.createElement("span");
                que.className = "shrink-0 text-xs font-semibold text-accent-700 dark:text-accent-400";
                que.textContent = destino.que + " →";
                a.append(quien, que);
                li.appendChild(a);
                /* Y su panel, como lo ve él: para guiarlo sin pedirle que
                   comparta la pantalla (clases.html?ver_como=; el panel
                   vuelve a preguntar si es suyo). Ver «El profe ve el panel de
                   su alumno» en docs/decisiones/permisos-y-roles.md. */
                if (p.role === "alumno" && (profile.role === "profesor" || profile.is_admin) && !profile._persona) {
                    li.className = "flex items-stretch gap-2";
                    a.classList.add("flex-1", "min-w-0");
                    const panelDe = document.createElement("a");
                    panelDe.href = "clases.html?ver_como=" + encodeURIComponent(p.id);
                    panelDe.className = "shrink-0 flex items-center rounded-xl bg-white dark:bg-brand-900 shadow-md px-3 text-xs font-semibold text-accent-700 dark:text-accent-400 hover:shadow-lg transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                    panelDe.innerHTML = '<span aria-hidden="true">👁&nbsp;</span>Su panel<span class="sr-only"></span>';
                    // El nombre, solo para el lector de pantalla: «Su panel de Ana Rojas».
                    panelDe.querySelector(".sr-only").textContent = " de " + (p.full_name || p.email || "este alumno");
                    li.appendChild(panelDe);
                }
                lista.appendChild(li);
                pintadas += 1;
            });
            if (total > filas.length) {
                mas.textContent = `Hay ${total} en total. Escribe más para acotar`
                    + (ofreceCoordinacion() ? ", o búscalos a todos en Coordinación." : ".");
            }
            caja.hidden = pintadas === 0;
            personasEncontradas = pintadas;
            return pintadas;
        }

        function buscarPersonas(escrito) {
            clearTimeout(esperaDePersonas);
            const mia = ++busquedaDePersonas;
            if (!buscaPersonas() || escrito.length < 2) { pintarPersonas([], 0); return; }
            // Se espera a que se deje de escribir: una consulta por palabra, no por letra.
            esperaDePersonas = setTimeout(async () => {
                const { data, error } = await sb.rpc("mi_gente",
                    { p_busqueda: escrito, p_rol: null, p_limite: PERSONAS_A_LA_VEZ, p_desde: 0 });
                if (mia !== busquedaDePersonas) return;   // llegó tarde: ya se escribió otra cosa
                const filas = error ? [] : (data || []);
                pintarPersonas(filas, filas.length ? Number(filas[0].total) : 0);
                anunciarBusqueda();
            }, 300);
        }

        /* El resultado se anuncia (role="status"), pero no a cada tecla: con
           un lector de pantalla, «tres accesos» dicho por cada letra tapa lo
           que se está escribiendo. Junta las tarjetas y las personas. */
        function anunciarBusqueda() {
            clearTimeout(anuncioBusqueda);
            const escrito = campoBusqueda.value.trim();
            if (!escrito) { estadoBusqueda.textContent = ""; return; }
            anuncioBusqueda = setTimeout(() => {
                if (!accesosEncontrados && !personasEncontradas) {
                    estadoBusqueda.textContent = `Nada con «${escrito}». Prueba con otra palabra: ${tieneTarjeta("mensualidades.html") ? "cobros" : "informes"}, tareas, contraseña…`;
                    return;
                }
                const partes = [];
                if (accesosEncontrados) partes.push(`${accesosEncontrados} ${accesosEncontrados === 1 ? "acceso" : "accesos"}`);
                if (personasEncontradas) partes.push(`${personasEncontradas} ${personasEncontradas === 1 ? "persona" : "personas"}`);
                const primero = primerResultado();
                const nombre = primero ? (primero.querySelector("span > span") || primero).textContent : "";
                estadoBusqueda.textContent = `${partes.join(" y ")} con «${escrito}».` + (nombre ? ` Enter abre «${nombre}».` : "");
            }, 350);
        }

        // Enter abre la primera tarjeta; si no quedó ninguna, la primera persona.
        function primerResultado() {
            return primeroDeLaBusqueda || document.querySelector("#buscar-personas:not([hidden]) a[href]");
        }

        function aplicarBusqueda() {
            const escrito = campoBusqueda.value.trim();
            const palabras = textoBuscable(escrito).split(" ").filter(Boolean);
            let total = 0;
            primeroDeLaBusqueda = null;
            const buscandoAlgo = palabras.length > 0;
            document.querySelectorAll("#tile-grid > section").forEach((sec) => {
                // Un grupo plegado se abre mientras se busca, y vuelve a como estaba al borrar.
                if (sec.dataset.plegable) {
                    const g = sec.querySelector(".grid");
                    if (g) g.style.display = buscandoAlgo || sec.dataset.abierto === "1" ? "" : "none";
                }
                let visibles = 0, sesionVisible = true;
                sec.querySelectorAll(".grid > [data-buscar]").forEach((celda) => {
                    // Todas las palabras tienen que estar, en la tarjeta o en
                    // el rótulo de su grupo: «cobros academia» encuentra una.
                    const ok = palabras.every((p) => (celda.dataset.buscar + sec.dataset.buscar).includes(" " + p));
                    celda.style.display = ok ? "" : "none";
                    if (celda.id === "sesion-wrap") sesionVisible = ok;
                    if (!ok) return;
                    visibles += 1;
                    const enlace = celda.matches("a[href]") ? celda : celda.querySelector("a[href]");
                    if (!primeroDeLaBusqueda && enlace) primeroDeLaBusqueda = enlace;
                });
                // El botón de la videollamada va con su tarjeta.
                const video = sec.querySelector("#videollamada-wrap");
                if (video) video.style.display = sesionVisible ? "" : "none";
                sec.style.display = visibles ? "" : "none";
                total += visibles;
            });

            /* Mientras se busca, todo lo que va debajo del buscador y no es la
               grilla (la clase en curso, la semana, el progreso, el registro de
               clases) se hace a un lado. El buscador va arriba de todo: sin
               esto los resultados quedaban una pantalla más abajo, y debajo de
               ellos el registro decía «Ninguna clase coincide con el filtro»,
               como si le contestara a la búsqueda. Es `style.display` y no
               `hidden`, porque ese atributo ya lo maneja el código de cada
               bloque y borrar lo escrito tiene que dejarlos como estaban. */
            const buscando = palabras.length > 0;
            for (let el = document.getElementById("buscar-panel").nextElementSibling; el; el = el.nextElementSibling) {
                if (el.id !== "tile-grid" && el.id !== "buscar-personas") el.style.display = buscando ? "none" : "";
            }
            accesosEncontrados = total;
            anunciarBusqueda();
        }

        campoBusqueda.addEventListener("input", () => {
            aplicarBusqueda();
            buscarPersonas(campoBusqueda.value.trim());
        });
        document.getElementById("buscar-panel").addEventListener("submit", (e) => {
            e.preventDefault();
            aplicarBusqueda();
            const primero = primerResultado();
            if (primero && campoBusqueda.value.trim()) window.location.href = primero.href;
        });
        campoBusqueda.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && campoBusqueda.value) { e.preventDefault(); campoBusqueda.value = ""; aplicarBusqueda(); buscarPersonas(""); }
        });
        /* Ctrl + K (⌘ + K en Mac) o «/» llevan al buscador desde cualquier
           parte del panel. «/» solo cuando no se está escribiendo en otro
           campo: ahí es una barra, no un atajo. */
        /* clases.html?buscar=… es a donde manda el Ctrl + K de las demás páginas
           de la Academia (js/atajo-buscar.js): el panel abre con el foco en el
           buscador y, si venía un texto (lo que estaba seleccionado), ya
           buscándolo. Se llama al final de init(), con el panel ya pintado. */
        function abrirBusquedaPedida() {
            const params = new URLSearchParams(location.search);
            if (!params.has("buscar")) return;
            const texto = (params.get("buscar") || "").slice(0, 80);
            campoBusqueda.value = texto;
            if (texto) { aplicarBusqueda(); buscarPersonas(texto); }
            campoBusqueda.focus();
            campoBusqueda.select();
            // La dirección queda limpia: recargar no vuelve a buscar.
            params.delete("buscar");
            history.replaceState(null, "", location.pathname + (params.toString() ? "?" + params : "") + location.hash);
        }

        document.addEventListener("keydown", (e) => {
            const escribiendo = e.target.closest && e.target.closest("input, textarea, select, [contenteditable]");
            const atajo = ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k")
                || (e.key === "/" && !escribiendo && !e.ctrlKey && !e.metaKey && !e.altKey);
            if (!atajo || document.getElementById("app").classList.contains("hidden")) return;
            e.preventDefault();
            campoBusqueda.focus();
            campoBusqueda.select();
            campoBusqueda.scrollIntoView({ block: "center", behavior: "smooth" });
        });

        async function doLogout() {
            await sb.auth.signOut();
            window.location.href = "index.html";
        }
        document.getElementById("logout-btn").addEventListener("click", doLogout);

        // ---------- Estado de la clase (class_sessions) ----------
        function fmtTime(iso) {
            return new Date(iso).toLocaleTimeString("es-CR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Costa_Rica" });
        }
        function fmtDate(iso) {
            return new Date(iso).toLocaleDateString("es-CR", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Costa_Rica" });
        }
        function fmtDuration(startIso, endIso) {
            const mins = Math.max(0, Math.round((new Date(endIso) - new Date(startIso)) / 60000));
            const h = Math.floor(mins / 60), m = mins % 60;
            return h > 0 ? `${h} h ${m} min` : `${m} min`;
        }

        /* ---------- Un profesor que también es alumno ----------
           Ronaldo y Sebastián dan clase a los suyos y estudian con Oscar. Su
           panel sigue siendo el de un profesor; esta tarjeta le suma la puerta
           a la clase de su profesor —entra como un alumno más— y a sus tareas y
           exámenes. Sale solo si mis_clases() trae alguien: la lista la da la
           base (profesores_de), no el rol. Ver «Un profesor también puede ser
           alumno de otro» en docs/decisiones/permisos-y-roles.md. */
        async function cargarLadoAlumno() {
            const { data, error } = await sb.rpc("mis_clases");
            const clases = !error && Array.isArray(data) ? data : [];
            const card = document.getElementById("lado-alumno-card");
            card.hidden = !clases.length;
            if (!clases.length) return;
            const lista = document.getElementById("lado-alumno-lista");
            lista.textContent = "";
            clases.forEach((c) => {
                const li = document.createElement("li");
                li.className = "flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-50 dark:bg-brand-950 px-3 py-2";
                const quien = document.createElement("span");
                quien.className = "text-sm text-brand-800 dark:text-white";
                quien.textContent = c.profesor || "Tu profesor";
                if (c.clase_abierta) {
                    const abierta = document.createElement("span");
                    abierta.className = "ml-2 text-xs font-semibold text-green-700 dark:text-green-400";
                    abierta.textContent = "Clase abierta" + (c.titulo_clase ? " · " + c.titulo_clase : "");
                    quien.appendChild(abierta);
                }
                const entrar = document.createElement("a");
                entrar.href = "sesion.html?como_alumno=1&profe=" + encodeURIComponent(c.profesor_id);
                entrar.className = "text-sm font-semibold text-accent-700 dark:text-accent-400 underline underline-offset-2 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                entrar.textContent = "Entrar a su clase como alumno";
                li.append(quien, entrar);
                lista.appendChild(li);
            });
        }

        async function refreshSessionStatus() {
            if (!boardOwnerId) { openSession = null; return; }
            const { data } = await sb.from("class_sessions").select("*").eq("created_by", boardOwnerId).is("ended_at", null).order("started_at", { ascending: false }).limit(1);
            openSession = (data && data[0]) || null;

            document.getElementById("session-status-open").classList.toggle("hidden", !openSession);
            document.getElementById("session-status-closed").classList.toggle("hidden", !!openSession);
            document.getElementById("closed-status-hint").textContent = isTeacher
                /* La clase ya no se abre sola cuando llega un alumno: la abre
                   el profe (ver «La sesión en vivo se abre cuando el profesor
                   la abre»). Este texto decía lo contrario. */
                ? "Hasta que la abras, tus alumnos no pueden entrar. Con «Iniciar clase» eliges quién entra y la abres: solo los de la lista pueden entrar."
                : "";

            /* La tarjeta entera solo aparece cuando tiene algo que decir: hay
               clase en curso —eso lo ve todo el mundo— o quien mira da clase y
               puede iniciar una. A un alumno fuera del horario, que es casi
               siempre, le ocupaba el primer lugar de la página para avisarle de
               que NO pasa nada, empujando hacia abajo sus tareas.

               Se esconde la TARJETA y no solo sus dos mitades: con las dos
               ocultas quedaba la caja blanca vacía con su relleno, que se lee
               como algo que no cargó. Es la misma condición que ya decide el
               botón de iniciar clase, así que no se le esconde a nadie un
               control que sí podría usar. */
            document.getElementById("session-status-card").hidden = !openSession && !isTeacher;

            if (openSession) {
                document.getElementById("open-session-title").textContent = openSession.title ? `— ${openSession.title}` : "";
                document.getElementById("open-session-time").textContent = fmtTime(openSession.started_at);
                document.getElementById("close-session-controls").classList.toggle("hidden", !isTeacher);
            } else {
                document.getElementById("closed-status-text").textContent = isTeacher
                    ? "No hay ninguna clase en curso. Inicia una para que quede registrada."
                    : "No hay ninguna clase en curso ahora mismo.";
                document.getElementById("start-session-controls").classList.toggle("hidden", !isTeacher);
            }
            pintarProximaDelProfe();
        }

        /* ---------- Tu próxima clase, también para el profe ----------
           El alumno ve cuándo es su próxima clase; el profe, que es quien
           puso el horario, no lo veía en ningún lado de su panel. Ahora la
           tarjeta de «Iniciar clase» lo dice («Tu próxima clase: Grupo 7B,
           mañana a las 4:00 p. m.») y, a la hora de la clase, deja el título
           ya escrito: abrirla es un solo toque. Sin horario, lo invita a
           ponerlo. Su horario lo lee él mismo (la RLS de horario_clases), así
           que no hace falta ninguna función nueva. Solo a quien da clase, en
           su propio panel: quien administra no da clase, y mirando a otra
           persona no es su horario. */
        let horarioProfe = null;
        const ANTES_DE_LA_CLASE_MS = 15 * 60000;
        function proximaDelHorario(filas, ahora) {
            const hoy = HoraCR.hoy();
            let mejor = null;
            for (let d = 0; d <= 7; d++) {
                const dia = HoraCR.sumarDias(hoy, d);
                const dow = new Date(dia + "T12:00:00Z").getUTCDay();
                filas.forEach((h) => {
                    if (h.dia_semana !== dow || (h.desde && h.desde > dia) || (h.hasta && h.hasta < dia)) return;
                    // Costa Rica no tiene horario de verano: siempre es UTC−6.
                    const inicio = new Date(dia + "T" + String(h.hora).slice(0, 5) + ":00-06:00");
                    const fin = new Date(inicio.getTime() + (h.duracion_min || 60) * 60000);
                    if (fin > ahora && (!mejor || inicio < mejor.inicio)) mejor = { h: h, inicio: inicio, fin: fin };
                });
            }
            return mejor;
        }
        async function pintarProximaDelProfe() {
            const linea = document.getElementById("profe-proxima");
            if (!linea) return;
            if (openSession || profile.role !== "profesor" || profile._persona || profile._modo_vista) { linea.hidden = true; return; }
            if (!horarioProfe) {
                try {
                    const { data, error } = await sb.from("horario_clases")
                        .select("id, dia_semana, hora, duracion_min, grupo, subgrupo_id, titulo, modalidad, desde, hasta")
                        .eq("profesor_id", profile.id);
                    if (error) return;
                    horarioProfe = { filas: data || [], subgrupos: {} };
                    if (horarioProfe.filas.some((h) => h.subgrupo_id && !h.titulo)) {
                        const { data: sg } = await sb.rpc("mis_subgrupos");
                        (sg || []).forEach((x) => { horarioProfe.subgrupos[x.id] = x.nombre; });
                    }
                } catch (e) { return; }
            }
            const ahora = new Date();
            const prox = proximaDelHorario(horarioProfe.filas, ahora);
            const enlace = (texto) => {
                const a = document.createElement("a");
                a.href = "asistencia.html#horario";
                a.className = "font-semibold text-accent-700 dark:text-accent-400 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                a.textContent = texto;
                return a;
            };
            const icono = (e) => { const s = document.createElement("span"); s.setAttribute("aria-hidden", "true"); s.textContent = e + " "; return s; };
            linea.replaceChildren();
            if (!horarioProfe.filas.length) {
                linea.append(icono("🗓️"), "¿Das clase en días fijos? Ponlos en tu horario y aquí te decimos cuándo te toca. ", enlace("Poner mi horario"));
                linea.hidden = false;
                return;
            }
            if (!prox) { linea.hidden = true; return; }
            const h = prox.h;
            const nombre = (h.titulo && h.titulo.trim())
                || (h.subgrupo_id && horarioProfe.subgrupos[h.subgrupo_id])
                || (h.grupo ? "Grupo " + h.grupo : "");
            const donde = h.modalidad === "en_linea" ? "en línea" : "presencial";
            const fuerte = document.createElement("strong");
            fuerte.className = "font-semibold text-brand-800 dark:text-white";
            if (prox.inicio.getTime() - ANTES_DE_LA_CLASE_MS <= ahora.getTime()) {
                fuerte.textContent = "Te toca clase ahora" + (nombre ? ": " + nombre : "");
                linea.append(icono("🔔"), fuerte, ", " + (prox.inicio <= ahora ? "hasta las " + FORMATO_HORA_CR.format(prox.fin) : "a las " + FORMATO_HORA_CR.format(prox.inicio)) + ", " + donde + ". Toca «Iniciar clase» y tus alumnos ya pueden entrar.");
                // El título ya escrito, si no escribió otro: abrirla es un toque.
                const titulo = document.getElementById("new-session-title");
                if (titulo && !titulo.value.trim() && nombre) titulo.value = nombre;
            } else {
                const dia = FORMATO_DIA_CR.format(prox.inicio);
                const cuando = dia === FORMATO_DIA_CR.format(ahora) ? "hoy"
                    : dia === HoraCR.sumarDias(HoraCR.hoy(), 1) ? "mañana"
                    : "el " + FORMATO_SEMANA_CR.format(prox.inicio);
                fuerte.textContent = "Tu próxima clase" + (nombre ? ": " + nombre : "");
                linea.append(icono("🗓️"), fuerte, ", " + cuando + " a las " + FORMATO_HORA_CR.format(prox.inicio) + ", " + donde + ". ", enlace("Ver tu horario"));
            }
            linea.hidden = false;
        }

        // ---------- Logro: récord de "Racha táctica" (puzzle_rush_scores) ----------
        // Para un alumno, este récord se compara solo dentro de su propio grupo
        // (profiles.grupo) — no debe ver ni comparar contra la racha de alumnos
        // de otro grupo. El profesor sigue viendo el récord general de toda la
        // academia, igual que en Informes. profiles!inner es necesario para
        // poder filtrar por una columna de la tabla relacionada.
        async function loadTacticsRecord() {
            const el = document.getElementById("tactics-record-text");
            const scopedToGroup = !isTeacher && profile.grupo;
            document.getElementById("tactics-record-title").textContent = scopedToGroup
                ? `Racha táctica del grupo ${profile.grupo}`
                : "Racha táctica de la clase";
            let query = sb.from("puzzle_rush_scores")
                .select("best_streak, profiles!inner(full_name, email, grupo)")
                .order("best_streak", { ascending: false })
                .limit(1);
            if (scopedToGroup) query = query.eq("profiles.grupo", profile.grupo);
            const { data, error } = await query.maybeSingle();
            if (error) { el.textContent = "encuentra la jugada correcta en 10 segundos."; return; }
            if (!data || !data.best_streak) { el.textContent = "todavía nadie tiene una racha registrada. ¡Sé el primero!"; return; }
            const name = (data.profiles && (data.profiles.full_name || data.profiles.email)) || "?";
            el.textContent = name + " lleva el récord con " + data.best_streak + " aciertos seguidos.";
        }

        /* ---------- Lo último que hiciste ----------
           Con treinta tarjetas, volver a lo que uno estaba haciendo era
           buscarlo. Se pide a la base UNA fila —el último ejercicio que el
           alumno registró en training_progress, que la RLS solo le deja leer a
           él—, y la tarjeta de esa página lleva escrito «Lo último que
           hiciste». Qué página es cada actividad lo dice
           js/material-plataforma.js (`actividades`), la misma tabla de Tareas:
           no hay una segunda lista que se pueda separar. Si el grupo de esa
           tarjeta está plegado, su título también lo dice. */
        async function marcarLoUltimo() {
            let fila = null;
            try {
                const { data, error } = await sb.from("training_progress").select("activity, created_at")
                    .eq("student_id", alumnoDelPanel()).order("created_at", { ascending: false }).limit(1).maybeSingle();
                if (error) return;
                fila = data;
            } catch (e) { return; }
            if (!fila || !fila.activity) return;
            try { await traerScript("js/material-plataforma.js"); } catch (e) { return; }
            const MP = window.MaterialPlataforma;
            if (!MP || !Array.isArray(MP.HERRAMIENTAS)) return;
            const tarjeta = MP.HERRAMIENTAS
                .filter((h) => (h.actividades || []).includes(fila.activity))
                .map((h) => Array.from(document.querySelectorAll("#tile-grid a[href]")).find((a) => a.getAttribute("href") === h.href))
                .find(Boolean);
            if (!tarjeta) return;
            const marca = document.createElement("span");
            marca.dataset.loUltimo = "1";
            marca.className = "text-[11px] font-semibold px-2 py-0.5 rounded-full bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200";
            marca.textContent = "Lo último que hiciste";
            (tarjeta.lastElementChild || tarjeta).appendChild(marca);
            const aviso = tarjeta.closest("section") && tarjeta.closest("section").querySelector("[data-ultimo]");
            if (aviso) aviso.hidden = false;
        }

        /* ---------- Lo que más usas, y cuánto llevas en cada tarjeta ----------
           Con los grupos plegados en el celular, llegar a Mates era abrir
           «Entrenamiento básico» primero. Arriba de la grilla van las cuatro
           tarjetas donde más tiempo pasó en los últimos 30 días, y en cada
           tarjeta de la grilla, cuánto lleva desde siempre («Llevas 120
           mates»), para que se vea lo que tiene a medias.

           Las dos cosas salen de tiempo_por_seccion(), la misma cuenta de
           Informes (SECURITY INVOKER: la RLS le da solo lo suyo), con los
           mismos nombres y unidades (TiempoSecciones.SECCIONES). Nada se
           cuenta en el navegador. No se espera: llega y se pinta. Ver «Lo que
           más usas y cuánto llevas» en docs/decisiones/paneles.md. */
        // La sección de tiempo_por_seccion() → la tarjeta del panel. Las que
        // no están acá son entreno/<sección>.html.
        const TARJETA_DE_SECCION = {
            "practicar": "entreno/practicas.html",
            "partidas": "juegos.html",
            "torneos": "competir.html",
            "logros": "logros.html",
            "curso": "cursos/academia/index.html",
        };
        // Destinos que no son costumbre: se cuentan, pero no van en «lo que más usas».
        const NO_ES_COSTUMBRE = new Set(["entreno/diagnostico.html", "logros.html"]);
        function tarjetaDeSeccion(seccion) {
            const clave = String(seccion || "").startsWith("curso:") ? "curso" : String(seccion || "");
            if (!clave || clave === "clase" || clave === "estudio") return null;
            return TARJETA_DE_SECCION[clave] || "entreno/" + clave + ".html";
        }
        function tarjetaEnPanel(href) {
            return Array.from(document.querySelectorAll("#tile-grid a[href]")).find((a) => a.getAttribute("href") === href) || null;
        }
        function tileDe(href) {
            for (const g of TILE_GROUPS) for (const t of g.tiles) if (t.href === href) return t;
            return null;
        }
        // Suma las filas por tarjeta (los cursos son varias secciones y una tarjeta).
        function porTarjeta(filas) {
            const m = new Map();
            (filas || []).forEach((f) => {
                const href = tarjetaDeSeccion(f.seccion);
                if (!href) return;
                const x = m.get(href) || { href, secciones: [], minutos: 0, ejercicios: 0 };
                x.secciones.push(f.seccion);
                x.minutos += Number(f.minutos) || 0;
                x.ejercicios += Number(f.ejercicios) || 0;
                m.set(href, x);
            });
            return Array.from(m.values());
        }
        async function cargarLoQueMasUsas() {
            try { await traerScript("js/tiempo-secciones.js"); } catch (e) { return; }
            const TS = window.TiempoSecciones;
            if (!TS) return;
            const hace30 = new Date(Date.now() - 30 * 86400000).toISOString();
            let siempre, mes;
            try {
                [siempre, mes] = await Promise.all([
                    sb.rpc("tiempo_por_seccion", { p_alumno: alumnoDelPanel() }),
                    sb.rpc("tiempo_por_seccion", { p_alumno: alumnoDelPanel(), p_desde: hace30 }),
                ]);
            } catch (e) { return; }
            if (siempre && !siempre.error) pintarAvanceDeTarjetas(TS, siempre.data || []);
            if (mes && !mes.error) pintarLoQueMasUsas(mes.data || []);
        }
        function pintarAvanceDeTarjetas(TS, filas) {
            porTarjeta(filas).forEach((x) => {
                if (x.href === "cursos/academia/index.html") return; // lo dice «Sigue con tu curso»
                const a = tarjetaEnPanel(x.href);
                if (!a || a.querySelector("[data-avance]")) return;
                const d = x.secciones.length === 1 && TS.SECCIONES[x.secciones[0]];
                let texto = "";
                if (d && d.unidad && x.ejercicios > 0) texto = "Llevas " + x.ejercicios + " " + (x.ejercicios === 1 ? d.unidad[0] : d.unidad[1]);
                else if (x.minutos >= 5) texto = "Llevas " + TS.duracion(x.minutos);
                if (!texto) return;
                const linea = document.createElement("span");
                linea.dataset.avance = "1";
                linea.className = "text-[11px] font-semibold text-brand-600 dark:text-brand-300";
                linea.textContent = texto;
                (a.lastElementChild || a).appendChild(linea);
            });
        }
        function pintarLoQueMasUsas(filas) {
            const caja = document.getElementById("mas-usado");
            const lista = document.getElementById("mas-usado-lista");
            if (!caja || !lista) return;
            filasDelMes = filas;
            // Las favoritas son de quien usa ESTE aparato: mirando el panel de otra persona no cuentan.
            const favs = new Set(profile._persona ? [] : favoritasGuardadas());
            const top = porTarjeta(filas)
                .filter((x) => x.minutos >= 3 && !NO_ES_COSTUMBRE.has(x.href) && !favs.has(x.href) && tarjetaEnPanel(x.href))
                .sort((a, b) => b.minutos - a.minutos)
                .slice(0, 4);
            // Con una sola no hay «lo que más usas»: es lo único que usa, y ya está en la grilla.
            if (top.length < 2) { caja.hidden = true; return; }
            lista.replaceChildren();
            top.forEach((x) => { const li = chipDeTarjeta(x.href); if (li) lista.appendChild(li); });
            caja.hidden = false;
        }
        // Un acceso chico a una tarjeta del panel (lo que más usa, sus favoritas).
        function chipDeTarjeta(href) {
            const t = tileDe(href);
            if (!t) return null;
            const li = document.createElement("li");
            const a = document.createElement("a");
            a.href = href;
            a.className = "flex items-center gap-2 rounded-xl p-3 h-full bg-white dark:bg-brand-900 shadow-sm hover:shadow-md transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            const icono = document.createElement("span");
            icono.setAttribute("aria-hidden", "true");
            icono.className = "text-xl shrink-0";
            icono.textContent = t.emoji || "♟️";
            const nombre = document.createElement("span");
            nombre.className = "font-semibold text-sm text-brand-800 dark:text-white";
            nombre.textContent = t.label;
            a.append(icono, nombre);
            li.appendChild(a);
            return li;
        }

        /* ---------- Lo que más usas, en el panel del profe ----------
           Al alumno se le sacan de tiempo_por_seccion(), pero lo que hace
           quien da clase (tareas, informes, pasar lista) no se mide por
           sección. Se cuentan sus toques en las tarjetas de ESTE aparato
           (panel_usos_v1): es una comodidad del aparato, no un dato de nadie.
           Desde tres toques; las cuatro más tocadas. */
        const CLAVE_USOS = "panel_usos_v1";
        function usosGuardados() {
            try { const o = JSON.parse(localStorage.getItem(CLAVE_USOS) || "{}"); return o && typeof o === "object" ? o : {}; }
            catch (e) { return {}; }
        }
        function contarUsosDelPanel() {
            const grilla = document.getElementById("tile-grid");
            if (!grilla || grilla.dataset.cuentaUsos) return;
            grilla.dataset.cuentaUsos = "1";
            grilla.addEventListener("click", (ev) => {
                const a = ev.target.closest && ev.target.closest("a[href]");
                if (!a) return;
                const o = usosGuardados();
                const h = a.getAttribute("href");
                o[h] = (Number(o[h]) || 0) + 1;
                try { localStorage.setItem(CLAVE_USOS, JSON.stringify(o)); } catch (e) {}
            });
            const o = usosGuardados();
            const top = Object.keys(o).filter((h) => Number(o[h]) >= 3 && tarjetaEnPanel(h) && h !== "sesion.html")
                .sort((a, b) => o[b] - o[a]).slice(0, 4);
            if (top.length < 2) return;
            const lista = document.getElementById("mas-usado-lista");
            lista.replaceChildren();
            top.forEach((h) => { const li = chipDeTarjeta(h); if (li) lista.appendChild(li); });
            document.getElementById("mas-usado").hidden = false;
        }

        /* ---------- Tus favoritas ----------
           Además de «Lo que más usas» (automático), el alumno fija las que
           quiera, hasta ocho, y salen primero. Se eligen en una ventana con
           casillas —una estrella dentro de cada tarjeta sería un botón dentro
           de un enlace, que el lector de pantalla no sabe decir—, y se guardan
           con su cuenta (js/progreso-usuario.js, `panel_favoritas_v1`): las
           elige una vez y le salen en el celular y en la computadora. Lo que
           ya es favorita no se repite en «Lo que más usas». Ver «Tus
           favoritas» en docs/decisiones/paneles.md. */
        const CLAVE_FAVORITAS = "panel_favoritas_v1";
        const MAX_FAVORITAS = 8;
        let filasDelMes = null;
        function favoritasGuardadas() {
            try {
                const a = JSON.parse(localStorage.getItem(CLAVE_FAVORITAS) || "[]");
                return Array.isArray(a) ? a.filter((h) => typeof h === "string") : [];
            } catch (e) { return []; }
        }
        let favoritasArmadas = false;
        function pintarFavoritas() {
            const caja = document.getElementById("favoritas");
            if (!caja || panelAdaptado) return;
            const lista = document.getElementById("favoritas-lista");
            const favs = favoritasGuardadas().filter((h) => tileDe(h) && tarjetaEnPanel(h));
            lista.replaceChildren();
            favs.forEach((h) => { const li = chipDeTarjeta(h); if (li) lista.appendChild(li); });
            // style.display y no `hidden`: la clase `grid` de Tailwind le gana a ese atributo.
            lista.style.display = favs.length ? "" : "none";
            /* Sin ninguna, un solo renglón: el título y la explicación ocupaban
               un bloque entero para decir que ahí no hay nada. El botón dice
               solo para qué es. Ver «El panel del alumno, cada cosa una vez». */
            document.getElementById("favoritas-vacio").hidden = true;
            document.getElementById("favoritas-titulo").hidden = !favs.length;
            caja.classList.toggle("mb-8", !!favs.length);
            caja.classList.toggle("mb-4", !favs.length);
            const boton = document.getElementById("favoritas-elegir");
            if (favs.length) boton.textContent = "Cambiar favoritas";
            else {
                const ic = document.createElement("span");
                ic.setAttribute("aria-hidden", "true");
                ic.textContent = "⭐ ";
                boton.replaceChildren(ic, "Elegir favoritas: las páginas que más usas, arriba del panel");
            }
            if (!favoritasArmadas) { favoritasArmadas = true; boton.addEventListener("click", elegirFavoritas); }
            caja.hidden = false;
            if (filasDelMes) pintarLoQueMasUsas(filasDelMes);
        }
        function elegirFavoritas() {
            const elegidas = new Set(favoritasGuardadas());
            const antes = document.activeElement;
            const d = document.createElement("dialog");
            d.className = "w-[calc(100%-2rem)] max-w-lg max-h-[85vh] rounded-2xl shadow-2xl p-0 bg-white dark:bg-brand-900 text-brand-800 dark:text-white backdrop:bg-black/50";
            d.dataset.favoritas = "";
            d.setAttribute("aria-labelledby", "favoritas-dialogo-titulo");
            const form = document.createElement("form");
            form.method = "dialog";
            form.className = "p-6";
            const h = document.createElement("h2");
            h.id = "favoritas-dialogo-titulo";
            h.className = "font-serif text-lg font-bold";
            h.textContent = "Elige tus favoritas";
            const ayuda = document.createElement("p");
            ayuda.className = "text-sm text-brand-600 dark:text-brand-300 mt-1";
            ayuda.setAttribute("role", "status");
            const decirCuantas = () => { ayuda.textContent = "Llevas " + elegidas.size + " de " + MAX_FAVORITAS + ". Salen arriba del panel, en este orden."; };
            decirCuantas();
            form.append(h, ayuda);
            const casillas = [];
            TILE_GROUPS.forEach((g) => {
                const tiles = g.tiles.filter((t) => t.href && !t.disabled && !t.videollamada);
                if (!tiles.length) return;
                const fs = document.createElement("fieldset");
                fs.className = "mt-4";
                const lg = document.createElement("legend");
                lg.className = "text-sm font-semibold mb-1";
                lg.textContent = g.title;
                fs.appendChild(lg);
                tiles.forEach((t) => {
                    const lab = document.createElement("label");
                    lab.className = "flex items-center gap-2 py-1 text-sm cursor-pointer";
                    const c = document.createElement("input");
                    c.type = "checkbox";
                    c.value = t.href;
                    c.checked = elegidas.has(t.href);
                    c.className = "w-4 h-4";
                    c.addEventListener("change", () => {
                        if (c.checked) elegidas.add(t.href); else elegidas.delete(t.href);
                        const lleno = elegidas.size >= MAX_FAVORITAS;
                        casillas.forEach((x) => { x.disabled = lleno && !x.checked; });
                        decirCuantas();
                    });
                    casillas.push(c);
                    const ic = document.createElement("span");
                    ic.setAttribute("aria-hidden", "true");
                    ic.textContent = t.emoji || "♟️";
                    lab.append(c, ic, document.createTextNode(t.label));
                    fs.appendChild(lab);
                });
                form.appendChild(fs);
            });
            casillas.forEach((x) => { x.disabled = elegidas.size >= MAX_FAVORITAS && !x.checked; });
            const botones = document.createElement("div");
            botones.className = "mt-6 flex flex-wrap justify-end gap-2";
            const cancelar = document.createElement("button");
            cancelar.type = "button";
            cancelar.className = "rounded-lg px-4 py-2 text-sm font-semibold border border-brand-200 dark:border-brand-700 text-brand-700 dark:text-brand-200 hover:border-accent-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            cancelar.textContent = "Cancelar";
            cancelar.addEventListener("click", () => d.close("cancelar"));
            const guardar = document.createElement("button");
            guardar.type = "submit";
            guardar.value = "guardar";
            guardar.dataset.favoritasGuardar = "";
            guardar.className = "rounded-lg px-4 py-2 text-sm font-semibold bg-accent-500 hover:bg-accent-600 text-brand-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            guardar.textContent = "Guardar favoritas";
            botones.append(cancelar, guardar);
            form.appendChild(botones);
            d.appendChild(form);
            d.addEventListener("close", () => {
                if (d.returnValue === "guardar") {
                    // En el orden del panel, que es el que ya conoce.
                    const orden = casillas.filter((x) => x.checked).map((x) => x.value).slice(0, MAX_FAVORITAS);
                    try { localStorage.setItem(CLAVE_FAVORITAS, JSON.stringify(orden)); } catch (e) {}
                    pintarFavoritas();
                }
                d.remove();
                if (antes && typeof antes.focus === "function" && document.contains(antes)) antes.focus();
            });
            document.body.appendChild(d);
            d.returnValue = "";
            d.showModal();
            (casillas.find((x) => !x.disabled) || guardar).focus();
        }

        /* ---------- «Competir» avisa lo que lo espera ----------
           Un reto de alguien en línea o un torneo de su profe no se veían
           hasta entrar a Competir. Ahora la tarjeta lo dice:
           - «Te retaron: 1 reto sin contestar» (los de los últimos dos días:
             un reto no vence solo y uno de la semana pasada ya no espera a
             nadie; los viejos siguen en Competir);
           - «Juegas «X»: va en curso» si está inscrito en un torneo en curso;
           - «Inscripción abierta: «X»» si hay uno de su profe esperando
             jugadores y no se inscribió (de las últimas dos semanas).
           Lo que ve lo decide la RLS de siempre (desafios_select,
           tournaments_select: los torneos de SUS profes). Contar va con
           `head`, sin traer filas. Ver «Competir avisa lo que lo espera» en
           docs/decisiones/paneles.md. */
        async function avisosDeCompetir() {
            const a = tarjetaEnPanel("competir.html");
            // Sin la tarjeta igual se pregunta si el panel jornada está armado:
            // su sala «Competir» alumbra con lo mismo (ver el final).
            if (!a && !document.querySelector('.jornada-sala[data-sala="competir"]')) return;
            const hace2 = new Date(Date.now() - 2 * 86400000).toISOString();
            const hace14 = new Date(Date.now() - 14 * 86400000).toISOString();
            let retos = 0, torneo = null;
            try {
                const [r, t] = await Promise.all([
                    sb.from("desafios").select("id", { count: "exact", head: true })
                        .eq("para_id", alumnoDelPanel()).eq("estado", "pendiente").gte("created_at", hace2),
                    sb.from("tournaments").select("id, name, status")
                        .in("status", ["registration", "in_progress"]).gte("created_at", hace14)
                        .order("created_at", { ascending: false }).limit(5),
                ]);
                if (r && !r.error) retos = r.count || 0;
                const lista = (t && !t.error && t.data) || [];
                if (lista.length) {
                    const { data: ins } = await sb.from("tournament_registrations").select("tournament_id")
                        .eq("player_id", alumnoDelPanel()).in("tournament_id", lista.map((x) => x.id));
                    const inscrito = new Set((ins || []).map((x) => x.tournament_id));
                    torneo = lista.find((x) => x.status === "in_progress" && inscrito.has(x.id))
                        || lista.find((x) => x.status === "registration" && !inscrito.has(x.id)) || null;
                    if (torneo) torneo = { ...torneo, inscrito: inscrito.has(torneo.id) };
                }
            } catch (e) { return; }
            // Sin uno de su profe, el de Pareo Integral (ver torneoPareoAbierto).
            if (!torneo) torneo = await torneoPareoAbierto();
            /* Lo mismo, para la sala «Competir» del panel jornada
               (js/panel-jornada.js, marcarCompetir): una sola consulta para
               las dos. Se deja guardado además de avisar, porque el panel
               jornada puede armarse antes o después de que esto conteste. */
            window.AvisoCompetir = { retos, torneo };
            document.dispatchEvent(new CustomEvent("competir:aviso", { detail: window.AvisoCompetir }));
            if (!a) return;
            const texto = a.lastElementChild || a;
            texto.querySelectorAll("[data-competir]").forEach((x) => x.remove());
            const chip = (clave, frase, fuerte) => {
                const c = document.createElement("span");
                c.dataset.competir = clave;
                c.className = "text-[11px] font-semibold px-2 py-0.5 rounded-full "
                    + (fuerte ? "border border-accent-500 text-accent-700 dark:text-accent-400" : "bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200");
                c.textContent = frase;
                texto.appendChild(c);
            };
            if (retos) chip("retos", "Te retaron: " + retos + (retos === 1 ? " reto sin contestar" : " retos sin contestar"), true);
            if (torneo) {
                const nombre = String(torneo.name || "").trim() || "un torneo";
                chip("torneo", torneo.inscrito ? "Juegas «" + nombre + "»: va en curso"
                    : "Inscripción abierta" + (torneo.pareo ? " en Pareo Integral" : "") + ": «" + nombre + "»", false);
            }
            // Un torneo esperando que se inscriba también enciende el borde: la
            // frase sola, entre las demás tarjetas, se pasaba de largo.
            if (retos || (torneo && !torneo.inscrito)) a.classList.add("ring-2", "ring-accent-500");
        }

        /* Un torneo de Pareo Integral con la inscripción abierta, de un
           organizador VERIFICADO (lo eligió Óscar el 21/11/2026: los de Pareo
           son públicos para todo el país, y con todos la sala alumbraría
           siempre y dejaría de decir nada). La lista la arma la base, igual
           que en torneos-pareo.html (pareo_lista con p_abierta y
           p_verificado), y la hora de cierre la mira InscripcionEvento.estado,
           el mismo módulo de esa página: se carga solo si hay alguno, para no
           sumarle 36 KB al panel de todos. La inscripción de Pareo no pide
           cuenta, así que no hay forma de saber si ya se inscribió: alumbra
           mientras esté abierta. Si algo falla, null: sin aviso, nunca un
           error en el panel. */
        async function torneoPareoAbierto() {
            try {
                const { data, error } = await sb.rpc("pareo_lista", { p_parte: "proximos", p_desde: 0, p_cuantos: 10, p_abierta: true, p_verificado: true });
                const filas = (!error && data && Array.isArray(data.filas)) ? data.filas.filter((x) => x && x.id && x.inscripcion) : [];
                if (!filas.length) return null;
                if (!window.InscripcionEvento) {
                    await new Promise((listo, mal) => {
                        const s = document.createElement("script");
                        s.src = "js/inscripcion-evento.js";
                        s.onload = listo; s.onerror = mal;
                        document.head.appendChild(s);
                    });
                }
                const IE = window.InscripcionEvento;
                const x = filas.find((f) => IE.estado(IE.desdePublicado(f.inscripcion)).abierta);
                if (!x) return null;
                return { id: x.id, name: String(x.nombre || x.evento || "").trim(), pareo: true, inscrito: false,
                         href: "torneos-pareo.html#t=" + encodeURIComponent(x.id) };
            } catch (e) { return null; }
        }

        /* ---------- Los retos de ejercicios que esperan ----------
           Un compañero te retó y no te enteras si no entras a mirar. La
           tarjeta dice cuántos te toca jugar, con la misma cuenta de la página
           (mis_retos_de_ejercicios y RetoEjercicios.estado). Mirando el panel
           de otra persona no se pide: la función contesta con quien mira. */
        async function avisoRetosEjercicios() {
            const a = tarjetaEnPanel("reto-ejercicios.html");
            if (!a || profile._persona || !window.RetoEjercicios) return;
            let filas = [];
            try {
                const { data, error } = await sb.rpc("mis_retos_de_ejercicios");
                if (error) return;
                filas = data || [];
            } catch (e) { return; }
            const ahora = new Date();
            const toca = filas.filter((f) => RetoEjercicios.estado(f, ahora).tipo === "jugar").length;
            const texto = a.lastElementChild || a;
            texto.querySelectorAll("[data-retos-ejercicios]").forEach((x) => x.remove());
            if (!toca) return;
            const c = document.createElement("span");
            c.dataset.retosEjercicios = "";
            c.className = "text-[11px] font-semibold px-2 py-0.5 rounded-full border border-accent-500 text-accent-700 dark:text-accent-400";
            c.textContent = "Te toca jugar: " + toca + (toca === 1 ? " reto" : " retos");
            texto.appendChild(c);
            a.classList.add("ring-2", "ring-accent-500");
        }

        /* ---------- La marca «Nuevo» ----------
           Un artículo, un curso, una lección de Aprender o una ficha de
           Estudio que se agregan no se enteraba nadie. data/contenido-panel.json
           (lo arma herramientas/contenido-panel.js) dice qué hay detrás de
           cada una de esas tarjetas, y este aparato recuerda qué había la
           última vez: lo que no estaba lleva «Nuevo» hasta que abre la
           tarjeta. La primera vez no se marca nada —todo sería nuevo, que es
           lo mismo que nada—.

           Es una comodidad de este aparato y nada más: en otro celular, o sin
           almacenamiento, arranca de cero y no marca nada. Ver «La marca
           «Nuevo»» en docs/decisiones/paneles.md. */
        const CLAVE_VISTO = "panel_contenido_visto_v1";
        async function marcarContenidoNuevo() {
            let contenido;
            try {
                const r = await fetch("data/contenido-panel.json", { cache: "no-cache" });
                if (!r.ok) return;
                contenido = await r.json();
            } catch (e) { return; }
            if (!contenido || typeof contenido !== "object") return;
            let visto = {};
            try { visto = JSON.parse(localStorage.getItem(CLAVE_VISTO) || "{}") || {}; } catch (e) { visto = {}; }
            const guardar = () => { try { localStorage.setItem(CLAVE_VISTO, JSON.stringify(visto)); } catch (e) {} };
            let cambio = false;
            Object.entries(contenido).forEach(([href, ids]) => {
                if (!Array.isArray(ids)) return;
                if (!Array.isArray(visto[href])) { visto[href] = ids; cambio = true; return; }
                const antes = new Set(visto[href]);
                const nuevos = ids.filter((id) => !antes.has(id)).length;
                const a = nuevos && tarjetaEnPanel(href);
                if (!a || a.querySelector("[data-nuevo]")) return;
                const marca = document.createElement("span");
                marca.dataset.nuevo = String(nuevos);
                marca.className = "text-[11px] font-semibold px-2 py-0.5 rounded-full border border-accent-500 text-accent-700 dark:text-accent-400";
                marca.textContent = nuevos === 1 ? "Nuevo" : "Nuevo (" + nuevos + ")";
                (a.lastElementChild || a).appendChild(marca);
                a.addEventListener("click", () => { visto[href] = ids; guardar(); }, { once: true });
            });
            if (cambio) guardar();
        }

        /* ---------- Aviso a tus alumnos (quien da clase) ----------
           El profe escribe un aviso para todos sus alumnos, un grupo o uno de
           sus subgrupos; al alumno le sale en una ventana que no puede cerrar
           hasta marcarlo como leído (js/aviso-profe.js), y acá se ve cuántos
           lo leyeron y quiénes. Todo lo decide la base: enviar_aviso() arma
           la lista de destinatarios con SUS alumnos, mis_avisos_enviados()
           cuenta y lectores_de_aviso() dice quién (solo de un aviso propio).
           A quien mira el panel de otra persona no se le ofrece: mandaría el
           aviso a su propio nombre. Ver «El aviso del profe» en
           docs/decisiones/paneles.md. */
        const FECHA_AVISO = new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
        let avisoArmado = false;
        async function pintarAvisoAlumnos() {
            const caja = document.getElementById("aviso-alumnos");
            if (!caja || profile._persona || profile._modo_vista) return;
            caja.hidden = false;
            const sel = document.getElementById("aviso-para");
            const texto = document.getElementById("aviso-texto");
            const cuenta = document.getElementById("aviso-cuenta");
            const estado = document.getElementById("aviso-estado");
            const boton = document.getElementById("aviso-mandar");
            if (!avisoArmado) {
                avisoArmado = true;
                /* El formulario va plegado: se abre con «Escribir un aviso», que
                   dice si está abierto, y el foco va directo a escribir. */
                const abrir = document.getElementById("aviso-abrir");
                abrir.addEventListener("click", () => {
                    const abierto = abrir.getAttribute("aria-expanded") !== "true";
                    abrir.setAttribute("aria-expanded", String(abierto));
                    abrir.textContent = abierto ? "Cerrar" : "Escribir un aviso";
                    document.getElementById("aviso-form").hidden = !abierto;
                    if (abierto) texto.focus();
                });
                try {
                    const [g, sg] = await Promise.all([sb.rpc("grupos_de_mis_alumnos"), sb.rpc("mis_subgrupos")]);
                    const grupos = ((g && g.data) || []).filter((x) => x.grupo);
                    const subgrupos = (sg && sg.data) || [];
                    const agregar = (etiqueta, filas, valor, texto) => {
                        if (!filas.length) return;
                        const og = document.createElement("optgroup");
                        og.label = etiqueta;
                        filas.forEach((x) => { const o = document.createElement("option"); o.value = valor(x); o.textContent = texto(x); og.appendChild(o); });
                        sel.appendChild(og);
                    };
                    agregar("Grupos", grupos, (x) => "g:" + x.grupo, (x) => "Grupo " + x.grupo + " (" + x.alumnos + ")");
                    agregar("Subgrupos", subgrupos, (x) => "s:" + x.id, (x) => x.nombre + " (" + (x.cuantos || 0) + ")");
                } catch (e) { /* sin grupos: solo «Todos tus alumnos» */ }
                texto.addEventListener("input", () => { cuenta.textContent = texto.value.length + " de 1000 caracteres"; });
                document.getElementById("aviso-form").addEventListener("submit", async (ev) => {
                    ev.preventDefault();
                    const t = texto.value.trim();
                    if (!t) { estado.textContent = "Escribe el aviso antes de mandarlo."; texto.focus(); return; }
                    const para = sel.value;
                    const nombrePara = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : "tus alumnos";
                    const ok = await Avisos.confirmar("Le va a salir en una ventana que no puede cerrar hasta marcarlo como leído.",
                        { titulo: "¿Mandar el aviso a " + nombrePara + "?", aceptar: "Mandar aviso" });
                    if (!ok) return;
                    boton.disabled = true;
                    estado.textContent = "Mandando…";
                    const { error } = await sb.rpc("enviar_aviso", {
                        p_texto: t,
                        p_grupo: para.startsWith("g:") ? para.slice(2) : null,
                        p_subgrupo: para.startsWith("s:") ? para.slice(2) : null,
                    });
                    boton.disabled = false;
                    if (error) { estado.textContent = "No se pudo mandar: " + (error.message || "intenta de nuevo."); return; }
                    texto.value = "";
                    cuenta.textContent = "0 de 1000 caracteres";
                    estado.textContent = "Listo: se lo mandaste a " + nombrePara + ".";
                    pintarAvisosEnviados();
                });
            }
            await pintarAvisosEnviados();
        }
        async function pintarAvisosEnviados() {
            const zona = document.getElementById("aviso-enviados");
            const lista = document.getElementById("aviso-lista");
            let filas = [];
            try {
                const { data, error } = await sb.rpc("mis_avisos_enviados", { p_limite: 5 });
                if (error) return;
                filas = data || [];
            } catch (e) { return; }
            lista.replaceChildren();
            zona.hidden = !filas.length;
            filas.forEach((a) => {
                const li = document.createElement("li");
                li.className = "rounded-xl bg-brand-50 dark:bg-brand-800 p-3";
                li.dataset.aviso = a.id;
                const t = document.createElement("p");
                t.className = "text-sm text-brand-800 dark:text-white whitespace-pre-line break-words line-clamp-3";
                t.textContent = a.texto;
                const meta = document.createElement("p");
                meta.className = "text-xs text-brand-600 dark:text-brand-300 mt-1";
                meta.textContent = a.para + " · " + FECHA_AVISO.format(new Date(a.created_at)) + " · ";
                const leidos = document.createElement("strong");
                leidos.dataset.leidos = "";
                leidos.className = "font-semibold text-brand-800 dark:text-white";
                leidos.textContent = a.leidos + " de " + a.total + " lo " + (a.total === 1 ? "leyó" : "leyeron");
                meta.appendChild(leidos);
                const ver = document.createElement("button");
                ver.type = "button";
                ver.className = "mt-2 text-xs font-semibold text-accent-700 dark:text-accent-400 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                ver.textContent = "Ver quiénes";
                ver.setAttribute("aria-expanded", "false");
                const quienes = document.createElement("ul");
                quienes.className = "mt-2 space-y-1 text-xs";
                quienes.id = "aviso-quienes-" + a.id;
                quienes.hidden = true;
                ver.setAttribute("aria-controls", quienes.id);
                ver.addEventListener("click", async () => {
                    const abrir = ver.getAttribute("aria-expanded") !== "true";
                    ver.setAttribute("aria-expanded", String(abrir));
                    ver.textContent = abrir ? "Ocultar la lista" : "Ver quiénes";
                    quienes.hidden = !abrir;
                    if (!abrir || quienes.dataset.cargado) return;
                    quienes.dataset.cargado = "1";
                    const { data, error } = await sb.rpc("lectores_de_aviso", { p_aviso: a.id });
                    if (error) { quienes.textContent = "No se pudo cargar la lista."; return; }
                    (data || []).forEach((x) => {
                        const q = document.createElement("li");
                        q.className = x.leido_at ? "text-brand-800 dark:text-white" : "text-brand-600 dark:text-brand-300";
                        q.textContent = (x.leido_at ? "✓ " : "○ ") + x.nombre + (x.leido_at ? " — lo leyó el " + FECHA_AVISO.format(new Date(x.leido_at)) : " — sin leer");
                        quienes.appendChild(q);
                    });
                });
                li.append(t, meta, ver, quienes);
                lista.appendChild(li);
            });
        }

        /* ---------- La campana: lo último que te pasó ----------
           Lo que le llega al celular como aviso (tarea nueva, examen, un reto,
           el aviso del profe) no quedaba en ninguna parte: si lo perdía, no
           había dónde volver a verlo. La campana junta lo último de cada cosa
           —cinco de cada una, lo que la RLS ya le deja leer, sin nada que
           guardar aparte— y marca como nuevo lo que llegó desde la última vez
           que la abrió en este aparato. Ver «La campana del alumno» en
           docs/decisiones/paneles.md. */
        const CLAVE_CAMPANA = "panel_campana_vista_v1";
        const FECHA_CAMPANA = new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", weekday: "short", day: "numeric", month: "short" });
        async function cargarCampana() {
            const boton = document.getElementById("campana");
            const panelC = document.getElementById("campana-panel");
            if (!boton || !panelC) return;
            const hace30 = new Date(Date.now() - 30 * 86400000).toISOString();
            const ahora = new Date().toISOString();
            const pedir = (q) => q.then((r) => (r && !r.error && r.data) || []).catch(() => []);
            const [tareas, examenes, retos, avisos, notas, regalos, estilo] = await Promise.all([
                pedir(sb.from("tareas").select("id, titulo, disponible_desde").eq("alumno_id", profile.id)
                    .gte("disponible_desde", hace30).lte("disponible_desde", ahora).order("disponible_desde", { ascending: false }).limit(5)),
                pedir(sb.from("examenes").select("id, titulo, disponible_desde").eq("alumno_id", profile.id)
                    .gte("disponible_desde", hace30).lte("disponible_desde", ahora).order("disponible_desde", { ascending: false }).limit(5)),
                pedir(sb.from("desafios").select("id, created_at, estado").eq("para_id", profile.id)
                    .gte("created_at", hace30).order("created_at", { ascending: false }).limit(5)),
                pedir(sb.from("avisos_profesor").select("id, texto, created_at")
                    .gte("created_at", hace30).order("created_at", { ascending: false }).limit(5)),
                pedir(sb.from("notas_alumno").select("id, texto, created_at").eq("alumno_id", profile.id).eq("compartida", true)
                    .gte("created_at", hace30).order("created_at", { ascending: false }).limit(5)),
                // Lo que le mandó un compañero con sus Puntos Ajedrez (ver
                // «Retos, marcador, regalos y bromas» en docs/decisiones/puntos-y-premios.md).
                pedir(sb.rpc("regalos_y_bromas_recientes", { p_desde: hace30 })),
                // La prueba de estilo, a los tres meses (estiloParaRepetir).
                estiloParaRepetir().catch(() => null),
            ]);
            const corto = (t) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > 90 ? t.slice(0, 89) + "…" : t; };
            const cosas = [].concat(
                tareas.map((x) => ({ icono: "📋", texto: "Tarea nueva: «" + corto(x.titulo) + "»", fecha: x.disponible_desde, href: "tareas.html" })),
                examenes.map((x) => ({ icono: "📝", texto: "Examen asignado: «" + corto(x.titulo) + "»", fecha: x.disponible_desde, href: "examenes.html" })),
                retos.map((x) => ({ icono: "⚔️", texto: x.estado === "pendiente" ? "Te retaron a una partida" : "Te retaron a una partida (ya " + (x.estado === "aceptado" ? "la aceptaste" : "no está") + ")", fecha: x.created_at, href: "competir.html" })),
                avisos.map((x) => ({ icono: "📣", texto: "Aviso de tu profe: «" + corto(x.texto) + "»", fecha: x.created_at, href: null })),
                notas.map((x) => ({ icono: "✏️", texto: "Tu profe anotó: «" + corto(x.texto) + "»", fecha: x.created_at, href: "informes.html" })),
                regalos.map((x) => ({
                    icono: x.emoji || (x.tipo === "broma" ? "🃏" : "🎁"),
                    texto: x.de_nombre + (x.tipo === "broma" ? " te mandó una broma: " : " te regaló ") + corto(x.que) + (x.frase ? " — «" + corto(x.frase) + "»" : ""),
                    fecha: x.fecha, href: "puntos-tienda.html",
                })),
                estilo && estilo >= hace30 ? [{ icono: "🎭", texto: "Ya pasaron tres meses: repite la prueba de estilo", fecha: estilo, href: "entreno/estilo.html" }] : [],
            ).filter((c) => c.fecha).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 10);
            if (!cosas.length) return;
            let vista = null;
            try { vista = localStorage.getItem(CLAVE_CAMPANA); } catch (e) { vista = null; }
            // La primera vez, «nuevo» es lo de la última semana.
            const desde = vista || new Date(Date.now() - 7 * 86400000).toISOString();
            const nuevas = cosas.filter((c) => String(c.fecha) > desde).length;
            const lista = document.getElementById("campana-lista");
            lista.replaceChildren();
            cosas.forEach((c) => {
                const li = document.createElement("li");
                const cont = document.createElement(c.href ? "a" : "div");
                if (c.href) cont.href = c.href;
                cont.className = "flex items-start gap-3 rounded-xl px-3 py-2 bg-brand-50 dark:bg-brand-800 text-sm text-brand-800 dark:text-white"
                    + (c.href ? " hover:text-accent-700 dark:hover:text-accent-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400" : "");
                const ic = document.createElement("span");
                ic.setAttribute("aria-hidden", "true");
                ic.textContent = c.icono;
                const cuerpo = document.createElement("span");
                cuerpo.className = "flex-1 min-w-0 break-words";
                cuerpo.textContent = c.texto;
                const meta = document.createElement("span");
                meta.className = "block text-xs text-brand-600 dark:text-brand-300";
                meta.textContent = FECHA_CAMPANA.format(new Date(c.fecha));
                if (String(c.fecha) > desde) {
                    const nuevo = document.createElement("strong");
                    nuevo.className = "ml-2 text-accent-700 dark:text-accent-400";
                    nuevo.textContent = "Nuevo";
                    meta.appendChild(nuevo);
                }
                cuerpo.appendChild(meta);
                cont.append(ic, cuerpo);
                li.appendChild(cont);
                lista.appendChild(li);
            });
            const n = document.getElementById("campana-n");
            n.textContent = nuevas === 1 ? "1 nueva" : nuevas + " nuevas";
            n.hidden = !nuevas;
            boton.hidden = false;
            boton.addEventListener("click", () => {
                const abrir = boton.getAttribute("aria-expanded") !== "true";
                boton.setAttribute("aria-expanded", String(abrir));
                panelC.hidden = !abrir;
                if (abrir) {
                    // Abrirla es haberlas visto: el número se va, el «Nuevo» de
                    // cada una se queda hasta la próxima vez.
                    try { localStorage.setItem(CLAVE_CAMPANA, new Date().toISOString()); } catch (e) {}
                    n.hidden = true;
                    panelC.scrollIntoView({ behavior: "smooth", block: "nearest" });
                }
            });
        }

        /* ---------- La campana de quien da clase ----------
           Sus avisos en un solo lugar: lo que antes era la tarjeta «Lo
           urgente» (justificaciones, exámenes congelados, su informe mensual,
           solicitudes, partidas de torneo, saldos…), contado en la base por
           js/pendientes.js. La campana está siempre —es el lugar donde se
           mira—, y el número dice cuántas cosas tienen algo. Abrirla no los da
           por vistos: se van cuando se resuelven, no cuando se miran. Ver «El
           panel del profe, con pocas cosas a la vista» en
           docs/decisiones/paneles.md. */
        async function cargarCampanaDocente() {
            const boton = document.getElementById("campana");
            const panelC = document.getElementById("campana-panel");
            if (!boton || !panelC || !window.Pendientes) return;
            document.getElementById("campana-texto").textContent = "Avisos";
            document.getElementById("campana-titulo").textContent = "Tus avisos";
            document.getElementById("campana-lista").hidden = true;
            document.getElementById("campana-profe").hidden = false;
            boton.hidden = false;
            boton.addEventListener("click", () => {
                const abrir = boton.getAttribute("aria-expanded") !== "true";
                boton.setAttribute("aria-expanded", String(abrir));
                panelC.hidden = !abrir;
                if (abrir) panelC.scrollIntoView({ behavior: "smooth", block: "nearest" });
            });
            const r = await Pendientes.pintar(sb, clavesUrgenteDocente(), { yo: profile.id, prefijo: "campana-profe" });
            const n = document.getElementById("campana-n");
            const conAlgo = r ? Object.values(r.conteos).filter((v) => v !== 0).length : 0;
            n.textContent = String(conAlgo);
            n.hidden = !conAlgo;
            // El número suelto no dice qué es: el nombre del botón lo completa.
            boton.setAttribute("aria-label", conAlgo === 0 ? "Avisos: nada esperando"
                : conAlgo === 1 ? "Avisos: 1 cosa por mirar" : "Avisos: " + conAlgo + " cosas por mirar");
        }

        /* ---------- Tus clases: la última y los puntos del mes ----------
           Van juntos en un <details> que en el celular arranca cerrado y en la
           computadora abierto; lo que cada quien abre o cierra se recuerda en
           este aparato, igual que los grupos plegables. Sin ninguna de las dos
           cosas no se pinta. Ver «Tus clases, en un bloque que se pliega» en
           docs/decisiones/paneles.md. */
        function ajustarTusClases() {
            const caja = document.getElementById("tus-clases");
            if (!caja) return;
            const hay = ["calendario-alumno", "ultima-clase", "puntos-mes", "puntos-ajedrez"].some((id) => !document.getElementById(id).hidden);
            if (!caja.dataset.armado) {
                caja.dataset.armado = "1";
                const guardado = gruposGuardados()["Tus clases"];
                caja.open = guardado !== undefined ? !!guardado : !enCelular();
                caja.addEventListener("toggle", () => {
                    try { const o = gruposGuardados(); o["Tus clases"] = caja.open; localStorage.setItem(CLAVE_GRUPOS, JSON.stringify(o)); } catch (e) {}
                });
            }
            caja.hidden = !hay;
        }

        /* ---------- El saludo del alumno dice su racha ----------
           «Este es tu panel de Clases. Elige a dónde quieres ir» no le decía
           nada. Ahora dice cuántos días seguidos lleva, o cuánto le falta hoy
           para empezar una racha: la misma cuenta que Logros y la meta del día
           (js/logros.js, progreso_dias_y_racha), con la promesa que ya se pidió
           para lo demás. Si no contesta, se queda el texto de siempre.

           Ver «Hoy te toca y tu progreso, en una sola tarjeta» en
           docs/decisiones/paneles.md. */
        // ---------- Los tres totales de «Tu progreso» ----------
        // Los números NO se cuentan acá. Esta página se bajaba training_progress
        // ENTERA (select * where student_id = …) y sumaba en el navegador, y eso
        // tenía el techo invisible de siempre: PostgREST corta la respuesta a
        // partir de cierta cantidad de filas y no da ningún error, así que a un
        // alumno con bastante entrenamiento encima el panel le pintaba un número
        // que ya no subía. Los cuenta la base: mi_entreno_resumen(), SECURITY
        // INVOKER, con las mismas tres cuentas de informes_resumen_alumnos()
        // (verificar-mi-entreno.js revisa que no se separen).
        /* La cifra que falta: el guion se ve, pero dicho suelto era «— Lecciones»
           (el lector lo calla o lo dice «raya»). Se oye «Todavía sin datos». Es
           lo mismo que trae clases.html antes de cargar. */
        const SIN_DATOS = '<span aria-hidden="true">—</span><span class="sr-only">Todavía sin datos:</span>';
        async function loadEntrenoProgress() {
            const { data, error } = await sb.rpc("mi_entreno_resumen", { p_alumno: alumnoDelPanel() });
            if (error) return;   // deja los guiones en vez de romper el resto del panel
            const fila = (data || [])[0];
            if (!fila) return;
            document.getElementById("entreno-puzzles").textContent = String(fila.puzzles || 0);
            document.getElementById("entreno-lessons").textContent = String(fila.lecciones || 0);
            const coord = document.getElementById("entreno-coord");
            if (fila.mejor_coord) coord.textContent = fila.mejor_coord;
            else coord.innerHTML = SIN_DATOS;
        }

        /* El panel adaptado (quien administración marcó como ciega) trae su
           propio subtítulo —que es el panel adaptado y cómo oír los atajos—, y
           ese le gana: la racha llega después y lo pisaba. */
        let panelAdaptado = false;
        async function pintarSaludoAlumno(rachaP, tallerP) {
            let r = null;
            try { r = await rachaP; } catch (e) { return; }
            // En el panel de taller el subtítulo dice la próxima sesión (pintarPanelTaller), no la racha.
            if (await tallerP) return;
            // Mirando el de otra persona se queda el subtítulo que dice de quién es.
            if (!r || r.error || !r.stats || panelAdaptado || profile._persona) return;
            const racha = r.stats.racha_actual || 0;
            const hoy = r.stats.hoy_ejercicios || 0;
            const meta = window.Logros ? Logros.META_DIARIA : 5;
            const dias = (n) => (n === 1 ? "1 día" : n + " días");
            /* Cuántos ejercicios le faltan hoy lo dice «Hoy te toca», con su
               barra, justo abajo: el saludo dice solo la racha. Ver «El panel
               del alumno, cada cosa una vez» en docs/decisiones/paneles.md. */
            document.getElementById("panel-subtitulo").textContent = racha
                ? (hoy >= meta ? "Llevas " + dias(racha) + " seguidos entrenando, y hoy ya cuenta. 🔥"
                               : "Llevas " + dias(racha) + " seguidos entrenando. 🔥")
                : "Hoy es buen día para empezar una racha: bastan " + meta + " ejercicios.";
        }

        /* ---------- Lo que te toca: tareas Y exámenes ----------
           La fecha límite ya vivía en `tareas.vence_at` y en `examenes.vence_at`;
           lo que faltaba era decirla en el panel. Un alumno abría esto, no veía
           nada que hacer, y la entrega vencía sin que nada avisara — del examen
           el único aviso es el push del momento en que se lo asignan, así que
           quien no lo vio no se entera nunca.

           Ninguna de las dos cuentas se hace acá:
           - `tareas_con_avance()` es la misma función que pinta `tareas.html`
             (desde que una tarea tiene renglones con cantidad, lo pendiente NO
             es una columna: `tareas.estado` quedó sin uso);
           - `examenes_con_nota()` es la misma que pinta la lista del alumno en
             `examenes.html`.
           Dos pantallas que cuenten lo mismo por su cuenta terminan diciendo
           cosas distintas del mismo alumno. */

        /* Un examen NO es una tarea vencida, y confundirlos sería mentirle.
           `iniciar_examen()` rechaza con "Se pasó la fecha para hacer este
           examen" el que sigue en `asignado` después de su `vence_at`: ahí se
           acabó, mientras que una tarea vencida se sigue pudiendo hacer. Y un
           `congelado` solo lo reabre el profesor. Así que de los cuatro estados
           solo dos son "puedes hacer algo ahora". */
        function estadoDeExamen(e, ahora) {
            if (e.estado === "entregado") return "hecho";
            if (e.estado === "congelado") return "congelado";
            if (e.estado === "en_curso") {
                // Volver a entrar no reinicia el reloj, así que un en_curso con
                // su termina_at pasado ya no da para nada.
                return new Date(e.termina_at) > ahora ? "corriendo" : "sin_tiempo";
            }
            return new Date(e.vence_at) > ahora ? "por_hacer" : "perdido";
        }

        /* El diagnóstico propio se pide UNA vez y lo comparten la franja «Por
           dónde empezar» y la tarjeta del diagnóstico. SECURITY INVOKER: a un
           alumno la RLS le devuelve solo su renglón. */
        let miDiagnosticoP = null;
        function miDiagnostico() {
            if (!miDiagnosticoP) miDiagnosticoP = Promise.resolve(sb.rpc("informes_diagnosticos_alumnos")).catch((e) => ({ data: null, error: e }));
            return miDiagnosticoP;
        }

        /* ---------- La tarjeta del diagnóstico solo cuando hace falta ----------
           Se veía igual lo hubiera hecho o no. Ahora:
           - si el profe se lo pidió, se ve iluminada (marcarDiagnosticoPedido);
           - si nunca lo hizo, como siempre;
           - si lo hizo hace menos de cuatro semanas, NO se ve: no hay nada que
             hacer ahí, y el resultado está en Informes;
           - a las cuatro semanas vuelve, diciendo «Toca repetirlo» (es lo que
             pide la última semana del plan, la misma cuenta de «Hoy te toca»).
           Si la base no contesta, se queda como siempre: callar es mejor que
           esconder algo que sí hacía falta. */
        const DIAS_PARA_REPETIR = 28;
        async function estadoDelDiagnostico(pedido) {
            if (pedido) return;
            const { data, error } = await miDiagnostico();
            if (error) return;
            const mio = (data || []).find((f) => f.student_id === alumnoDelPanel());
            const fecha = mio && Date.parse(mio.fecha || "");
            if (!fecha) return;
            const grupo = TILE_GROUPS.find((g) => g.tiles.some((t) => t.href === "entreno/diagnostico.html"));
            const tile = grupo && grupo.tiles.find((t) => t.href === "entreno/diagnostico.html");
            const viejo = document.querySelector('#tile-grid a[href="entreno/diagnostico.html"]');
            if (!tile) return;
            if (Date.now() - fecha < DIAS_PARA_REPETIR * 86400000) {
                grupo.tiles.splice(grupo.tiles.indexOf(tile), 1);
                if (viejo) viejo.remove();
                return;
            }
            tile.aviso = "Toca repetirlo: ya pasaron cuatro semanas";
            if (viejo) {
                const nuevo = renderTileCard(tile, false);
                nuevo.dataset.buscar = viejo.dataset.buscar;
                viejo.replaceWith(nuevo);
            }
        }

        /* ---------- La prueba de estilo, a los tres meses ----------
           El estilo también cambia: a los tres meses de su última prueba, la
           tarjeta dice «Toca repetirla» y la campana lo avisa (con la fecha
           de ese día, así el «Nuevo» sale una vez). No se guarda nada: sale de
           la fecha de su última prueba, que la RLS ya le deja leer. Si nunca
           la hizo o la base no contesta, no se dice nada. Ver «El seguimiento,
           a los meses» en docs/decisiones/entrenamiento.md. */
        const DIAS_REPETIR_ESTILO = 90;
        let miEstiloP = null;
        function miUltimoEstilo() {
            if (!miEstiloP) {
                miEstiloP = Promise.resolve(sb.from("estilo_pruebas").select("created_at").eq("alumno_id", alumnoDelPanel())
                    .order("created_at", { ascending: false }).limit(1))
                    .then((r) => (r && !r.error && r.data && r.data[0] ? r.data[0].created_at : null)).catch(() => null);
            }
            return miEstiloP;
        }
        /* La fecha en que toca repetirla, si ya llegó; si no, null. */
        async function estiloParaRepetir() {
            const f = Date.parse((await miUltimoEstilo()) || "");
            if (!f) return null;
            const toca = f + DIAS_REPETIR_ESTILO * 86400000;
            return Date.now() >= toca ? new Date(toca).toISOString() : null;
        }
        async function estadoDelEstilo() {
            if (!(await estiloParaRepetir())) return;
            const grupo = TILE_GROUPS.find((g) => g.tiles.some((t) => t.href === "entreno/estilo.html"));
            const tile = grupo && grupo.tiles.find((t) => t.href === "entreno/estilo.html");
            if (!tile) return;
            tile.aviso = "Toca repetirla: ya pasaron tres meses";
            const viejo = document.querySelector('#tile-grid a[href="entreno/estilo.html"]');
            if (viejo) {
                const nuevo = renderTileCard(tile, false);
                nuevo.dataset.buscar = viejo.dataset.buscar;
                viejo.replaceWith(nuevo);
            }
        }

        /* ---------- Abierto, solo el entrenamiento de tu nivel ----------
           Con los tres grupos de entrenamiento abiertos, el panel del alumno
           medía cuatro pantallas y media en la computadora. Ahora se abre el
           de su nivel —el de su último diagnóstico— y los otros dos quedan
           plegados, con su nombre y cuántos accesos tienen, a un clic. Sin
           diagnóstico (o uno viejo, sin `nivel`), el básico. Lo que la persona
           abrió o cerró a mano se respeta (panel_grupos_abiertos_v1), y en el
           celular siguen todos plegados, como antes. Ver «Abierto, solo el
           entrenamiento de tu nivel» en docs/decisiones/paneles.md. */
        const ESCALON_DE_NIVEL = { principiante: "basico", basico: "basico", intermedio: "intermedio", avanzado: "avanzado", muy_avanzado: "avanzado" };
        async function abrirMiEscalon() {
            const { data, error } = await miDiagnostico();
            if (error) return;
            const mio = (data || []).find((f) => f.student_id === alumnoDelPanel());
            const nivel = mio && mio.detalle && mio.detalle.nivel;
            nivelSabido = !!ESCALON_DE_NIVEL[nivel];
            miEscalon = ESCALON_DE_NIVEL[nivel] || "basico";
            document.querySelectorAll("#tile-grid section[data-escalon]").forEach((s) => s._abrirPorNivel && s._abrirPorNivel());
        }

        /* ---------- El diagnóstico que pidió el profe ----------
           El profe lo asigna como un renglón de una tarea (Tareas → «Diagnóstico
           de nivel»), y mientras ese renglón no esté cumplido la tarjeta del
           diagnóstico se ilumina y lleva a la prueba con `?tarea=`, así la
           franja de la tarea aparece dentro. Quién lo tiene pendiente no lo
           decide esta página: `cumplido` sale de tareas_con_avance(), que solo
           cuenta el diagnóstico rendido DESPUÉS de asignarlo. Una tarea
           programada todavía no se le muestra, así que tampoco ilumina nada.
           Se repinta SOLO esa tarjeta: repintar la grilla cerraría lo que
           estuviera abierto debajo. */
        function marcarDiagnosticoPedido(tareas) {
            let hallado = null;
            for (const t of tareas) {
                if (t.situacion !== "pendiente" && t.situacion !== "vencida") continue;
                const r = (t.items || []).find((i) => i.material_slug === "diagnostico" && !i.cumplido);
                if (r) { hallado = { tarea: t, renglon: r }; break; }
            }
            const tile = TILE_GROUPS.flatMap((g) => g.tiles).find((x) => x.href === "entreno/diagnostico.html");
            if (!hallado || !tile) return null;
            const href = "entreno/diagnostico.html?tarea=" + encodeURIComponent(hallado.tarea.id);
            const viejo = document.querySelector('#tile-grid a[href="entreno/diagnostico.html"]');
            tile.href = href;
            tile.pedido = hallado.tarea.situacion === "vencida"
                ? "Te lo pidió tu profe · se pasó la fecha"
                : `Te lo pidió tu profe · vence ${venceEnPalabras(hallado.tarea.vence_at)}`;
            if (viejo) {
                const nuevo = renderTileCard(tile, false);
                nuevo.dataset.buscar = viejo.dataset.buscar;
                viejo.replaceWith(nuevo);
            }
            return { ...hallado, href };
        }

        /* ---------- Cuántas tiene, en la tarjeta misma ----------
           «Tareas» y «Exámenes» decían lo mismo con tres pendientes que con
           ninguna: el número estaba solo en la franja de arriba, que habla de
           UNA cosa. Ahora la tarjeta dice cuántas («3 pendientes», «1 por
           hacer»), escrito y no con un color. Las cuentas son las mismas de la
           franja (tareas_con_avance y examenes_con_nota). Ver «El panel del
           alumno, cada cosa una vez» en docs/decisiones/paneles.md. */
        function contarEnTarjeta(href, n, uno, varios) {
            const grupo = TILE_GROUPS.find((g) => g.tiles.some((t) => t.href === href));
            const tile = grupo && grupo.tiles.find((t) => t.href === href);
            // El panel de los más pequeños lleva solo el nombre: la franja ya lo dice.
            if (!tile || tile.disabled || grupo.grande) return;
            tile.aviso = n ? n + " " + (n === 1 ? uno : varios) : undefined;
            const viejo = document.querySelector('#tile-grid a[href="' + href + '"]');
            if (!viejo) return;
            const nuevo = renderTileCard(tile, !!grupo.destacado, !!grupo.compacto);
            nuevo.dataset.buscar = viejo.dataset.buscar;
            viejo.replaceWith(nuevo);
        }

        async function cargarPendientes(rachaP, tallerP) {
            const [t, x] = await Promise.all([
                sb.rpc("tareas_con_avance", { p_alumno: alumnoDelPanel(), p_pendientes: true, p_limite: 50 }),
                sb.rpc("examenes_con_nota", { p_alumno: alumnoDelPanel(), p_limite: 50 }),
            ]);
            const tareas = (t.error ? [] : t.data) || [];
            const diagnosticoPedido = marcarDiagnosticoPedido(tareas);
            estadoDelDiagnostico(diagnosticoPedido);
            estadoDelEstilo();
            abrirMiEscalon();
            /* Si los exámenes no llegan se siguen mostrando las tareas: quedarse
               sin franja por la mitad que falló sería perder también la que sí
               se pudo leer. */
            const examenes = (x.error ? [] : x.data) || [];

            const ahora = new Date();
            const conEstado = examenes.map((e) => ({ ...e, situacion: estadoDeExamen(e, ahora) }));
            const porHacer   = conEstado.filter((e) => e.situacion === "por_hacer")
                                        .sort((a, b) => new Date(a.vence_at) - new Date(b.vence_at));
            const corriendo  = conEstado.filter((e) => e.situacion === "corriendo");
            const perdidos   = conEstado.filter((e) => e.situacion === "perdido" || e.situacion === "sin_tiempo");
            const congelados = conEstado.filter((e) => e.situacion === "congelado");
            const vencidas   = tareas.filter((t) => t.situacion === "vencida");

            // Los que se le pasaron se cuentan como cosas que decir, no como
            // pendientes: ya no se pueden hacer, así que sumarlos al "tienes N
            // pendientes" le ofrecería algo que no va a poder abrir.
            const hacibles = tareas.length + porHacer.length + corriendo.length;
            contarEnTarjeta("tareas.html", tareas.length, "pendiente", "pendientes");
            contarEnTarjeta("examenes.html", porHacer.length + corriendo.length, "por hacer", "por hacer");
            /* Sin nada que vence, la franja NO se queda vacía: la ocupa el
               siguiente paso de quien todavía no arrancó (ver abajo). Lo que
               vence manda siempre —una fecha le gana a una sugerencia—, así que
               el primer paso solo llega hasta acá. */
            if (!hacibles && !perdidos.length && !congelados.length) return mostrarPrimerPaso(rachaP, tallerP);

            /* EL ORDEN DE LAS REGLAS IMPORTA Y ESTÁ ESCRITO, como el del informe
               a la casa: el texto se queda con UNA cosa, la que pide actuar
               antes. Primero lo que corre ahora mismo, después lo que ya se
               perdió, y al final lo que viene. */
            let msg, destino = "tareas.html", cta = "Ver tus tareas →";
            /* El icono acompaña a la LÍNEA, no a la franja: si el texto habla
               de un examen, el 📋 de la tarjeta Tareas estaría señalando otra
               cosa. Es decorativo (`aria-hidden`), así que lo que dice va
               escrito igual. */
            let icono = "📋";
            const urgente = !!(corriendo.length || perdidos.length || vencidas.length || congelados.length);

            if (corriendo.length) {
                const e = corriendo[0];
                /* NO se dicen los minutos que quedan. El reloj del examen sale
                   de la hora del SERVIDOR (`termina_at` contra `now()`), y acá
                   solo está la del navegador: un número calculado con el reloj
                   de la computadora podría decirle que le quedan diez minutos
                   cuando ya se le acabaron. Que el número lo dé `examen.html`,
                   que lo pide a la base. Decidir "corre o no corre" con el reloj
                   local sí es tolerable: en el peor caso lo manda a la pantalla
                   del examen, que le dice la verdad. */
                msg = `El examen «${e.titulo}» lo tienes a medias y el reloj corre. Entra a terminarlo.`;
                destino = `examen.html?id=${encodeURIComponent(e.id)}`;   // directo a rendirlo, como el aviso al celular
                cta = "Seguir el examen →"; icono = "⏰";
            } else if (perdidos.length) {
                const e = perdidos[0];
                // Acá NO se dice "todavía puedes": no puede, y prometérselo es
                // peor que no decir nada.
                msg = perdidos.length === 1
                    ? `Se te pasó la fecha del examen «${e.titulo}» y ya no se puede rendir. Habla con tu profe.`
                    : `Se te pasó la fecha de ${perdidos.length} exámenes y ya no se pueden rendir. Habla con tu profe.`;
                destino = "examenes.html"; cta = "Ver tus exámenes →"; icono = "⏰";
            } else if (vencidas.length) {
                // Una tarea vencida sí se sigue pudiendo hacer, y se dice.
                msg = vencidas.length === 1
                    ? `Se te pasó la fecha de «${vencidas[0].titulo}». Todavía puedes hacerla.`
                    : `Se te pasó la fecha de ${vencidas.length} de ellas. Todavía puedes hacerlas.`;
                icono = "⏰";
            } else if (congelados.length) {
                const e = congelados[0];
                msg = `El examen «${e.titulo}» quedó congelado a la mitad. Tu profe tiene que volver a abrirlo.`;
                destino = "examenes.html"; cta = "Ver tus exámenes →"; icono = "📝";
            } else {
                /* Nada urgente: se nombra lo que vence antes, sea tarea o
                   examen. Un examen tiene reloj y una sola oportunidad, así que
                   cuando los dos caen el mismo día manda el examen. */
                const t0 = tareas[0], e0 = porHacer[0];
                const antesElExamen = e0 && (!t0 || new Date(e0.vence_at) <= new Date(t0.vence_at));
                if (antesElExamen) {
                    msg = `El examen «${e0.titulo}» vence ${venceEnPalabras(e0.vence_at)}`
                        + ` · ${e0.preguntas} preguntas en ${e0.minutos} minutos.`;
                    destino = `examen.html?id=${encodeURIComponent(e0.id)}`;
                    cta = "Empezar el examen →"; icono = "📝";
                } else if (diagnosticoPedido && diagnosticoPedido.tarea.id === t0.id) {
                    /* Si lo más próximo es el diagnóstico que le pidió el
                       profe, la franja lo dice con su nombre y lo lleva
                       directo a la prueba, no a la lista de tareas. */
                    msg = `Tu profe te pidió el diagnóstico de nivel. Vence ${venceEnPalabras(t0.vence_at)}.`;
                    destino = diagnosticoPedido.href;
                    cta = "Hacer el diagnóstico →"; icono = "🧭";
                } else {
                    // Cuánto lleva de la más próxima: con renglones, "2 de 5"
                    // dice mucho más que el título solo.
                    const avance = t0.renglones > 1 ? ` Llevas ${t0.cumplidos} de ${t0.renglones}.` : "";
                    msg = `La más próxima es «${t0.titulo}», vence ${venceEnPalabras(t0.vence_at)}.${avance}`;
                }
            }

            pintarFranja({
                titulo: tituloPendientes(tareas.length, porHacer.length + corriendo.length),
                texto: msg, destino, cta, icono, urgente,
                // El diagnóstico pedido ya tiene su tarjeta iluminada: acá, lo demás.
                tareas: tareas.filter((t) => !(diagnosticoPedido && diagnosticoPedido.tarea.id === t.id)),
            });
        }

        /* La franja se pinta en UN solo lugar porque la usan dos cosas: lo que
           vence (arriba) y el primer paso de quien todavía no tiene nada (abajo).
           Con dos pintados, el que se olvidara de quitar el rojo dejaría una
           sugerencia con pinta de entrega vencida — y no daría ningún error. */
        /* Cuánto lleva de una tarea, de sus renglones (`items` de
           tareas_con_avance): cada renglón pesa lo mismo, y dentro de él lo
           hecho contra lo pedido (una meta «completar» es 0 o 1). Con un solo
           renglón se dice «4 de 10»; con varios, cuántos renglones cumplió. */
        function avanceDeTarea(t) {
            const items = Array.isArray(t.items) ? t.items : [];
            if (!items.length) return null;
            const parte = (i) => i.meta_tipo === "completar" ? (Number(i.hecho) >= 1 ? 1 : 0)
                : Math.min(1, (Number(i.hecho) || 0) / Math.max(1, Number(i.meta_cantidad) || 1));
            const pct = Math.round(100 * items.reduce((n, i) => n + parte(i), 0) / items.length);
            let texto;
            if (items.length === 1 && items[0].meta_tipo !== "completar") {
                const meta = Number(items[0].meta_cantidad) || 0;
                texto = Math.min(Number(items[0].hecho) || 0, meta) + " de " + meta + (items[0].meta_tipo === "minutos" ? " min" : "");
            } else if (items.length === 1) {
                texto = pct === 100 ? "hecha" : "por hacer";
            } else {
                texto = (Number(t.cumplidos) || 0) + " de " + items.length + " partes";
            }
            return { pct, texto };
        }

        function pintarAvanceDeTareas(tareas, urgente) {
            const lista = document.getElementById("pendientes-aviso-tareas");
            if (!lista) return;
            lista.replaceChildren();
            (tareas || []).slice(0, 3).forEach((t) => {
                const av = avanceDeTarea(t);
                if (!av) return;
                const li = document.createElement("li");
                const fila = document.createElement("div");
                fila.className = "flex items-baseline justify-between gap-3 text-xs " + (urgente ? "text-red-700 dark:text-red-300" : "text-brand-600 dark:text-brand-200");
                const nombre = document.createElement("span");
                nombre.className = "truncate";
                nombre.textContent = t.titulo || "Tarea";
                const num = document.createElement("span");
                num.className = "font-semibold whitespace-nowrap";
                num.textContent = av.texto;
                fila.append(nombre, num);
                const barra = document.createElement("div");
                barra.setAttribute("aria-hidden", "true");
                barra.className = "mt-1 h-1.5 w-full rounded-full bg-brand-100 dark:bg-brand-800 overflow-hidden";
                const relleno = document.createElement("div");
                relleno.className = "h-full rounded-full bg-accent-500";
                relleno.style.width = av.pct + "%";
                barra.appendChild(relleno);
                li.append(fila, barra);
                lista.appendChild(li);
            });
            lista.hidden = !lista.children.length;
        }

        function pintarFranja({ titulo: tit, texto: msg, destino, cta, icono, urgente, tareas }) {
            pintarAvanceDeTareas(tareas, urgente);
            const caja = document.getElementById("pendientes-aviso");
            const titulo = document.getElementById("pendientes-aviso-titulo");
            const texto = document.getElementById("pendientes-aviso-texto");

            /* Hay un caso en que la franja NO lleva a ninguna parte: a un
               profesor sin alumnos no hay página que ofrecerle —asignárselos es
               cosa de quien administra—. Se le quita el href de verdad y no se
               deja uno que no haga nada: un <a> sin href no recibe el foco ni
               se anuncia como enlace, y un enlace que no lleva a ningún lado es
               peor que ninguno. */
            if (destino) caja.href = destino;
            else caja.removeAttribute("href");
            caja.className = "mb-6 rounded-2xl shadow-md p-5 md:p-6 flex items-center gap-4 flex-wrap hover:shadow-lg transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 "
                + (urgente
                    ? "bg-red-50 dark:bg-red-950/40 ring-2 ring-red-500"
                    : "bg-white dark:bg-brand-900");
            document.getElementById("pendientes-aviso-emoji").textContent = urgente && icono === "📋" ? "⏰" : icono;
            titulo.className = "font-serif text-lg font-bold " + (urgente ? "text-red-700 dark:text-red-300" : "text-brand-800 dark:text-white");
            texto.className = "text-sm " + (urgente ? "text-red-700 dark:text-red-300" : "text-brand-500 dark:text-brand-300");
            const cajaCta = document.getElementById("pendientes-aviso-cta");
            cajaCta.textContent = cta || "";
            cajaCta.hidden = !cta;
            cajaCta.className = "text-sm font-semibold whitespace-nowrap "
                + (urgente ? "text-red-700 dark:text-red-300" : "text-accent-700 dark:text-accent-400");

            titulo.textContent = tit;
            texto.textContent = msg;
            caja.hidden = false;
        }

        /* ---------- Por dónde empezar: el siguiente paso ----------
           Un alumno recién invitado abre esto, no tiene ninguna tarea ni ningún
           examen —nadie se los puso todavía— y se encuentra un directorio de
           veintitantos lugares sin ninguna pista de por cuál empezar. En los
           datos se ve exactamente así: de los que entraron alguna vez, buena
           parte no ha resuelto ni un ejercicio.

           No es UN primer paso, es EL SIGUIENTE, y son tres peldaños que se
           calculan de lo que ya hay. El panel pinta el primero que no esté
           cumplido y se apaga solo: al resolver el primer ejercicio, el peldaño
           deja de cumplirse. No hay nada que marcar ni ningún "ya lo vi" en
           localStorage que se pueda quedar desincronizado.

           Y NO se pinta "no tienes nada que hacer" cuando ya arrancó: un cartel
           que se repite deja de leerse, la misma lección del aviso de instalar
           la app. */
        async function mostrarPrimerPaso(rachaP, tallerP) {
            /* En el panel de taller no se sugiere el diagnóstico ni el plan de
               entrenamiento: quien sigue un taller no viene a eso. Lo que le
               pida su profe (una tarea, también el diagnóstico) sí sale: eso
               se pinta antes de llegar acá. Ver «El panel de taller». */
            if (await tallerP) return;
            let stats;
            try {
                const r = await rachaP;
                if (!r || r.error) return;   // no se pudo leer: callar es mejor que adivinar
                stats = r.stats || {};
            } catch (e) { return; }

            /* El diagnóstico TAMBIÉN es una fila de training_progress, así que
               "no ha hecho un solo ejercicio" no es `total_ejercicios === 0`:
               hay que descontarlo. Sin eso, a quien acaba de rendir el
               diagnóstico el panel lo daría por arrancado y no le diría nunca
               qué hacer con el resultado — que es justo el caso que más
               abunda. */
            const porActividad = stats.por_actividad || {};
            const ejercicios = Object.keys(porActividad)
                .filter((a) => a !== "diagnostico")
                .reduce((n, a) => n + (porActividad[a] || 0), 0);

            const { data, error } = await miDiagnostico();
            if (error) return;
            // SECURITY INVOKER: a un alumno la RLS le devuelve solo su renglón,
            // pero se busca el suyo igual, por precaución.
            const mio = (data || []).find((f) => f.student_id === alumnoDelPanel()) || null;

            // 0. Ya arrancó: lo que sigue guiando es la semana de su plan.
            if (ejercicios > 0) return mostrarSemanaDelPlan(mio);

            // 1. Ya lo rindió: lo que falta es qué hacer con el resultado.
            if (mio && mio.detalle) {
                const paso = await areaParaEmpezar(mio.detalle);
                if (paso) {
                    pintarFranja({
                        titulo: "Por dónde empezar",
                        texto: `Tu diagnóstico señala un hueco en ${paso.area.nombre.toLowerCase()}`
                             + ` (${paso.area.porcentaje}%). Empieza por ahí.`,
                        // El botón dice A DÓNDE VA y no "Ir a X": con los
                        // nombres del plan puestos ("Ejercicios de final de
                        // peones") el verbo delante no se lee.
                        destino: paso.href, cta: `${paso.label} →`,
                        icono: paso.emoji, urgente: false,
                    });
                } else {
                    // Diagnóstico sin ningún hueco marcado: no se le inventa
                    // uno. Tampoco se lo manda al hub de Entrenamiento: es un
                    // segundo menú con las mismas tarjetas de este panel. Se
                    // le da un lugar concreto, el que mezcla mates y táctica.
                    pintarFranja({
                        titulo: "Por dónde empezar",
                        texto: "Ya sabes en qué nivel estás. Lo que falta es entrenar: una serie de mates y táctica es buen comienzo.",
                        destino: "entreno/practicas.html", cta: "Practicar →",
                        icono: "🎯", urgente: false,
                    });
                }
                return;
            }

            // 2. Lo empezó y lo dejó. NO se le promete que se retoma donde iba:
            //    una prueba de una versión anterior se descarta a propósito (ver
            //    VERSION en entreno/diagnostico.html), así que prometerlo sería
            //    mentir justo a quien vuelve confiando en eso.
            if (mio && mio.a_medias_pregunta) {
                pintarFranja({
                    titulo: "Tienes el diagnóstico a medias",
                    texto: `Lo dejaste en la pregunta ${mio.a_medias_pregunta}. Terminarlo es lo que le dice a tu profe qué ponerte.`,
                    destino: "entreno/diagnostico.html", cta: "Seguir el diagnóstico →",
                    icono: "🧭", urgente: false,
                });
                return;
            }

            // 3. No lo empezó nunca: es lo primero que conviene hacer.
            pintarFranja({
                titulo: "Empieza por acá",
                texto: "El diagnóstico dice en qué estás bien y en qué no, y con eso tu profe sabe qué ponerte. No hay que estudiar nada antes.",
                destino: "entreno/diagnostico.html", cta: "Hacer el diagnóstico →",
                icono: "🧭", urgente: false,
            });
        }

        /* La semana del plan, para quien ya arrancó.

           Los tres peldaños de arriba se apagan con el primer ejercicio, y
           ahí el panel se quedaba callado. En los datos, ese es justo el
           punto donde se corta el camino: de los alumnos que hicieron el
           diagnóstico, un tercio no volvió a entrenar y otro tercio lo dejó a
           los uno o dos días. El plan de cuatro semanas decía qué hacer, pero
           vivía solo en la página del diagnóstico.

           No es un cartel que se repite igual: cambia de semana en semana y
           el número de «hechos» sube con lo que hace. Se apaga solo cuando el
           plan termina (ahí «Hoy te toca» pide repetir el diagnóstico). La
           cuenta es PlanEntrenamiento.hoyDelPlan(), la misma de «Hoy te toca»,
           y respeta el plan que el profesor compartió desde Informes. */
        async function mostrarSemanaDelPlan(mio) {
            if (!mio || !mio.detalle) return;
            try { await traerScript("js/plan-entrenamiento.js"); } catch (e) { return; }
            const PE = window.PlanEntrenamiento;
            if (!PE || !PE.hoyDelPlan) return;
            const detalle = mio.detalle.fecha ? mio.detalle : Object.assign({}, mio.detalle, { fecha: mio.fecha });
            let hoy = null;
            try { hoy = await PE.hoyDelPlan(sb, alumnoDelPanel(), detalle); } catch (e) { return; }
            if (!hoy) return;
            const avance = hoy.hechos === null ? ""
                : hoy.hechos ? ` Llevas ${hoy.hechos} ${hoy.hechos === 1 ? "hecho" : "hechos"} ahí desde el diagnóstico.`
                : " Todavía no has hecho nada ahí: empieza hoy.";
            pintarFranja({
                titulo: `Tu plan · semana ${hoy.numero} de ${hoy.total}`,
                texto: `Esta semana toca ${hoy.foco}${hoy.delProfesor ? ", en el plan que te compartió tu profe" : ""}.${avance}`,
                destino: hoy.recurso.href, cta: `${hoy.recurso.texto} →`,
                icono: "📅", urgente: false,
            });
        }

        /* Qué área se le ofrece, y a dónde se le manda.

           Las dos cosas salen de donde ya viven y no se escriben otra vez: las
           áreas flojas las calcula `PlanEntrenamiento.resumir()` —la misma que
           pinta Informes y el resultado del diagnóstico— y a dónde va cada área
           está en su propio `recursos`, que ya estaba escrito y hasta ahora no
           lo leía el panel.

           Dos decisiones que no son de estilo:

           - EL DESTINO TIENE QUE SER UNA PÁGINA CUYO TRABAJO CUENTE, o sea una
             que ofrezca la meta `cantidad` en el catálogo de Tareas — que es lo
             mismo que decir "escribe en training_progress". Cinco de las nueve
             áreas tienen como primer recurso la PORTADA de un curso, que es un
             temario: mandarlo ahí lo deja leyendo un índice, y mañana el panel
             le diría exactamente lo mismo porque el peldaño no se apagaría
             nunca. Eso no da ningún error y no lo ve nadie.
           - POR ESO EL TEXTO NO DICE "LO MÁS FLOJO". Se ofrece la más floja de
             las que tienen dónde practicar, que no siempre es la peor de todas;
             "señala un hueco en X" es cierto para cualquiera por debajo del
             60%, y el superlativo sería mentira. */
        async function areaParaEmpezar(detalle) {
            try {
                await Promise.all([
                    traerScript("js/plan-entrenamiento.js"),
                    traerScript("js/material-plataforma.js"),
                ]);
            } catch (e) { return null; }
            const PE = window.PlanEntrenamiento, MP = window.MaterialPlataforma;
            if (!PE || !MP) return null;

            /* La cuenta vive en PlanEntrenamiento.paraPracticar(): la misma
               que usa la sugerencia de «Hoy te toca». Acá va la primera: el
               área más floja que tenga dónde practicarla. */
            return PE.paraPracticar(detalle, MP.HERRAMIENTAS)[0] || null;
        }

        /* Los dos archivos de arriba se bajan CUANDO hacen falta y no en cada
           carga del panel: son 39 KB que solo usa quien ya tiene un diagnóstico
           rendido, y por acá entra todo el mundo —incluidos los que todavía no
           lo hicieron, que son justamente los que más van a ver esta franja—.
           Mismo criterio que el libro de aperturas del bot. */
        const scriptsPedidos = {};
        /* «Hoy te toca», el mismo del hub de Entrenamiento (js/hoy-te-toca.js):
           la meta del día y los repasos que vencieron. Sus scripts se piden
           recién acá, y en orden —unos usan a los otros—: al equipo docente no
           le hacen falta. Antes de contar, ProgresoUsuario baja a este aparato
           el progreso de la cuenta, igual que en el hub; sin eso, los repasos
           de lo entrenado en el celular no se verían en la computadora. La
           racha es la misma promesa que usa «Tu progreso». */
        const SCRIPTS_HOY = ["js/repaso-espaciado.js", "js/repaso-fallados.js", "js/tema-flojo.js",
            "js/tipos-catalogo.js", "js/tipo-flojo.js", "js/tiempo-secciones.js",
            "js/errores-propios.js", "js/material-plataforma.js", "js/plan-entrenamiento.js",
            "js/progreso-usuario.js", "js/tu-mes.js", "js/hoy-te-toca.js"];
        async function cargarHoyTeToca(rachaP) {
            try {
                /* Todos a la vez y en orden: se bajan en paralelo y corren en
                   el orden de la lista (`async = false`). Uno detrás de otro,
                   con una red lenta (3G), «Hoy te toca» tardaba ~16 s en
                   aparecer: diez viajes seguidos. */
                await Promise.all(SCRIPTS_HOY.map((src) => traerScript(src, true)));
                await ProgresoUsuario.init();
            } catch (e) { return; }
            // Lo que trajo de la cuenta pudo cambiar sus favoritas.
            pintarFavoritas();
            await HoyTeToca.pintar(document.getElementById("hoy"), {
                alumnoId: profile.id, arriba: "", entreno: "entreno/", enPanel: true, logros: rachaP,
            });
        }

        function traerScript(src, enOrden) {
            if (!scriptsPedidos[src]) {
                scriptsPedidos[src] = new Promise((listo, falla) => {
                    const s = document.createElement("script");
                    s.src = src;
                    // Un script agregado por código corre apenas llega; con
                    // async = false, corre en el orden en que se agregó.
                    if (enOrden) s.async = false;
                    s.onload = listo;
                    s.onerror = () => falla(new Error("No se pudo cargar " + src));
                    document.head.appendChild(s);
                });
            }
            return scriptsPedidos[src];
        }

        /* "Tienes 3 tareas y 1 examen pendientes". Con una sola clase de cosa se
           dice solo esa: nombrar las dos siempre obligaría a escribir "y 0
           exámenes", que es ruido. */
        function tituloPendientes(nTareas, nExamenes) {
            const trozo = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
            if (nTareas && nExamenes) {
                return `Tienes ${trozo(nTareas, "tarea", "tareas")} y ${trozo(nExamenes, "examen", "exámenes")} pendientes`;
            }
            if (nExamenes) return `Tienes ${trozo(nExamenes, "examen pendiente", "exámenes pendientes")}`;
            if (nTareas)  return `Tienes ${trozo(nTareas, "tarea pendiente", "tareas pendientes")}`;
            // Sin nada que hacer pero con algo que decir (se le pasó uno, o le
            // quedó congelado): el título no puede prometer pendientes.
            return "Hay algo que tienes que saber";
        }

        // "vence hoy" / "vence mañana" se entienden de un vistazo; una fecha
        // hay que compararla con el almanaque. Se cuenta por días de calendario
        // y no por horas: una tarea de mañana a las 8 a. m. vence mañana,
        // aunque falten menos de 24 horas.
        function venceEnPalabras(iso) {
            const dia = (d) => Date.parse(d.toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" }));   // el día en Costa Rica
            const dias = Math.round((dia(new Date(iso)) - dia(new Date())) / 86400000);
            if (dias <= 0) return "hoy";
            if (dias === 1) return "mañana";
            if (dias < 7) return `en ${dias} días`;
            return "el " + fmtDate(iso);
        }

        // ---------- Lo que te toca: continúa donde ibas ----------
        // El curso a medias cuya última lección marcada es la más reciente. Los
        // datos ya los cuenta informes_cursos_alumnos() (un renglón por alumno y
        // curso empezado, con el total, lo hecho y el último tema): acá solo se
        // elige cuál mostrar.
        async function cargarSeguirCurso() {
            const { data, error } = await sb.rpc("informes_cursos_alumnos");
            if (error || !data || !data.length) return;
            const mios = data.filter((c) => (!c.student_id || c.student_id === alumnoDelPanel()) && c.hechos > 0 && c.hechos < c.total
                && !(window.CursosOcultos && CursosOcultos.es(c.slug)));   // uno escondido no se puede retomar
            if (!mios.length) return;   // sin ningún curso a medias no hay nada que retomar
            mios.sort((a, b) => new Date(b.ultima_fecha || 0) - new Date(a.ultima_fecha || 0));
            const c = mios[0];

            document.getElementById("seguir-curso").href = `cursos/academia/${c.slug}.html`;
            document.getElementById("seguir-curso-texto").textContent =
                `${c.titulo} — ${c.hechos} de ${c.total} temas`
                + (c.ultimo_titulo ? `. Lo último: ${c.ultimo_titulo}.` : ".");
            const pct = Math.round((c.hechos / c.total) * 100);
            document.getElementById("seguir-curso-barra").style.width = pct + "%";
            // El ancho solo se VE: el lector de pantalla lee el valor.
            const progreso = document.getElementById("seguir-curso-progreso");
            progreso.setAttribute("aria-valuenow", String(pct));
            progreso.setAttribute("aria-valuetext", `${pct} % (${c.hechos} de ${c.total} temas)`);
            document.getElementById("seguir-curso").hidden = false;
        }

        // ---------- Tu semana (equipo docente) ----------
        // Los cinco números los cuenta public.panel_profesor(), que es
        // SECURITY INVOKER: quién es alumno de quién lo decide la RLS y no hay
        // ni un filtro de profesor escrito acá ni allá. Contar "alumnos
        // distintos que entrenaron" desde el navegador pediría bajarse
        // training_progress y cruzar el techo de PostgREST en silencio.
        async function cargarPanelProfe() {
            /* Mirando a otra persona («Ver como», js/modo-vista.js), los de
               ella: panel_profesor_de() pregunta antes si quien llama la
               supervisa. */
            const { data, error } = profile._persona
                ? await sb.rpc("panel_profesor_de", { p_profesor: profile._persona.id })
                : await sb.rpc("panel_profesor");
            const fila = (data && data[0]) || null;
            if (error || !fila) return;   // deja los guiones puestos

            const alumnos = fila.alumnos || 0;
            const inactivos = Math.max(0, alumnos - (fila.activos_7d || 0));
            document.getElementById("profe-alumnos").textContent = String(alumnos);
            document.getElementById("profe-tareas").textContent = String(fila.tareas_pendientes || 0);

            // Los dos números que piden hacer algo se pintan en rojo solo cuando
            // no son cero: en rojo permanente se dejan de ver.
            const inact = document.getElementById("profe-inactivos");
            inact.textContent = String(inactivos);
            inact.className = "text-2xl font-bold " + (inactivos > 0 ? "text-red-600 dark:text-red-400" : "text-brand-800 dark:text-white");
            const venc = document.getElementById("profe-vencidas");
            venc.textContent = String(fila.tareas_vencidas || 0);
            venc.className = "text-2xl font-bold " + (fila.tareas_vencidas > 0 ? "text-red-600 dark:text-red-400" : "text-brand-800 dark:text-white");

            const clases = fila.clases_30d || 0;
            const lleva = profile._persona ? "Lleva" : "Llevas";
            document.getElementById("profe-clases").textContent = clases === 1
                ? `${lleva} 1 clase dada en los últimos 30 días.`
                : `${lleva} ${clases} clases dadas en los últimos 30 días.`;

            // El primer paso le habla al profesor («asigna tu primera tarea»):
            // a quien lo está revisando no le toca hacerlo.
            if (!profile._persona) primerPasoDelProfesor(fila);
            // Lo que más le costó a su clase: las preguntas son de quien entra
            // (auth.uid()), así que mirando a otra persona no se muestra.
            if (!profile._persona) LoQueCosto.pintar(sb, document.getElementById("lo-que-costo"), profile.id).catch((e) => console.error(e));
            // Quiénes se caen: la RLS responde con la gente de quien MIRA, así
            // que mirando a otra persona no se pinta (serían los de uno).
            if (!profile._persona) cargarSeCaen();
            // Y quiénes entrenaron hoy: igual, la RLS responde con los de quien mira.
            if (!profile._persona) cargarHoyEntrenaron();
        }

        /* Quiénes entrenaron hoy, cuánto y cuántos limpios (sin error ni
           pista, de lo que dice cómo salió), de más a menos, con su informe a
           un clic. La lista la arma public.entreno_hoy_de_mis_alumnos()
           (SECURITY INVOKER: la RLS decide de quién). */
        const HOY_VISIBLES = 6;
        async function cargarHoyEntrenaron() {
            const caja = document.getElementById("profe-hoy");
            if (!caja) return;
            const { data, error } = await sb.rpc("entreno_hoy_de_mis_alumnos");
            if (error || !data || !data.length) { caja.hidden = true; return; }
            cuantosQuienes.hoy = data.length;
            const lista = document.getElementById("profe-hoy-lista");
            lista.replaceChildren();
            data.slice(0, HOY_VISIBLES).forEach((a) => {
                const li = document.createElement("li");
                const enlace = document.createElement("a");
                enlace.href = "informes.html?alumno=" + encodeURIComponent(a.student_id);
                enlace.className = "flex items-baseline justify-between gap-3 py-2 rounded hover:bg-brand-50 dark:hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                const nombre = document.createElement("span");
                nombre.className = "min-w-0 text-sm font-medium text-brand-800 dark:text-white";
                nombre.textContent = a.nombre || "Sin nombre";
                const cuanto = document.createElement("span");
                cuanto.className = "shrink-0 text-xs text-brand-500 dark:text-brand-300";
                cuanto.textContent = (a.ejercicios === 1 ? "1 ejercicio" : a.ejercicios + " ejercicios") +
                    (a.con_como_salio ? ` · ${a.limpios} de ${a.con_como_salio} limpios` : "");
                enlace.append(nombre, cuanto);
                li.appendChild(enlace);
                lista.appendChild(li);
            });
            const resto = data.length - HOY_VISIBLES;
            const mas = document.getElementById("profe-hoy-mas");
            mas.hidden = resto <= 0;
            mas.textContent = resto === 1 ? "Y 1 alumno más." : "Y " + resto + " alumnos más.";
            caja.hidden = false;
            pintarQuienes();
        }

        /* Las dos listas de nombres de «Tu semana» van plegadas en «Ver
           quiénes», que dice cuántos hay en cada una sin abrirlo. Sin nadie
           en ninguna, no se pinta. */
        const cuantosQuienes = { caen: 0, hoy: 0 };
        function pintarQuienes(cual, n) {
            if (cual) cuantosQuienes[cual] = n;
            const d = document.getElementById("profe-quienes");
            if (!d) return;
            const partes = [];
            if (cuantosQuienes.caen) partes.push(cuantosQuienes.caen === 1 ? "1 se está cayendo del plan" : cuantosQuienes.caen + " se están cayendo del plan");
            if (cuantosQuienes.hoy) partes.push(cuantosQuienes.hoy === 1 ? "1 entrenó hoy" : cuantosQuienes.hoy + " entrenaron hoy");
            d.hidden = !partes.length;
            document.getElementById("profe-quienes-texto").textContent = "Ver quiénes: " + partes.join(" · ");
        }

        /* Los alumnos con plan que llevan días sin entrenar, por nombre, con
           su informe a un clic. La lista la arma public.se_caen_del_plan()
           (SECURITY INVOKER: la RLS decide de quién). Los que acaban de
           caerse van primero: son los que todavía se recuperan con un
           mensaje. */
        const SE_CAEN_VISIBLES = 6;
        async function cargarSeCaen() {
            const caja = document.getElementById("profe-caen");
            if (!caja) return;
            const { data, error } = await sb.rpc("se_caen_del_plan", { p_dias: 3 });
            if (error || !data || !data.length) { caja.hidden = true; return; }
            const lista = document.getElementById("profe-caen-lista");
            lista.replaceChildren();
            const hoy = Date.now();
            data.slice(0, SE_CAEN_VISIBLES).forEach((a) => {
                const ref = Math.max(new Date(a.ultima || 0).getTime(), new Date(a.desde).getTime());
                const dias = Math.max(1, Math.floor((hoy - ref) / 86400000));
                const li = document.createElement("li");
                const enlace = document.createElement("a");
                enlace.href = "informes.html?alumno=" + encodeURIComponent(a.id);
                enlace.className = "flex items-baseline justify-between gap-3 py-2 rounded hover:bg-brand-50 dark:hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                const nombre = document.createElement("span");
                nombre.className = "min-w-0 text-sm font-medium text-brand-800 dark:text-white";
                nombre.textContent = a.nombre || "Sin nombre";
                const cuanto = document.createElement("span");
                cuanto.className = "shrink-0 text-xs text-brand-500 dark:text-brand-300";
                cuanto.textContent = a.entreno_con_plan
                    ? (dias === 1 ? "1 día sin entrenar" : dias + " días sin entrenar")
                    : "no empezó el plan (" + (dias === 1 ? "hace 1 día" : "hace " + dias + " días") + ")";
                enlace.append(nombre, cuanto);
                li.appendChild(enlace);
                lista.appendChild(li);
            });
            const resto = data.length - SE_CAEN_VISIBLES;
            const mas = document.getElementById("profe-caen-mas");
            mas.hidden = resto <= 0;
            mas.textContent = resto === 1 ? "Y 1 más en Informes →" : "Y " + resto + " más en Informes →";
            caja.hidden = false;
            pintarQuienes("caen", data.length);
        }

        /* ---------- Por dónde empezar, del lado del que da clase ----------

           Es el mismo problema que el del alumno y la misma solución, con los
           peldaños del otro lado del escritorio: un entrenador nuevo abre esto,
           ve cuatro números en cero y un directorio de accesos, y no hay nada
           que le diga cuál es el siguiente paso. En los datos se ve igual — el
           profesor con más alumnos lleva decenas de entradas y ni una tarea, ni
           una clase, ni un plan.

           Son peldaños que se calculan de lo que ya hay y se apagan solos: al
           mandar la primera tarea, ese peldaño deja de cumplirse. No hay nada
           que marcar ni ningún "ya lo vi" en localStorage que se pueda quedar
           desincronizado.

           El ORDEN es el del trabajo, y por eso se dice UNA sola cosa —la que
           toca antes—: sin alumnos no hay nada que hacer; sin diagnóstico no
           hay plan que armar; un plan sin compartir no lo ve ni el alumno ni su
           casa, o sea que cuenta como que no existe; y recién entonces la
           tarea y la clase. Con todo al día no se dice nada: un cartel que se
           repite deja de leerse, la misma lección del aviso de instalar la app.

           Va en la MISMA franja que lo del alumno (#pendientes-aviso) y no en
           una nueva: contesta la misma pregunta —"¿qué hago ahora?"— y dos
           franjas peleando por el primer lugar es el problema que este panel ya
           tuvo con "Estado de la clase". */
        function primerPasoDelProfesor(fila) {
            const alumnos = fila.alumnos || 0;
            const conDiagnostico = fila.con_diagnostico || 0;
            const conPlan = fila.con_plan || 0;

            // 1. Sin alumnos asignados no funciona NADA de lo suyo, y hoy eso
            //    se ve como cuatro ceros sin explicación: Informes vacío,
            //    Tareas sin a quién mandarle y un subgrupo que no se puede
            //    llenar (su insert exige soy_profesor_de()). Parece roto y no
            //    lo está.
            if (!alumnos) {
                const suyo = profile.is_admin;
                pintarFranja({
                    titulo: "Todavía no tienes alumnos",
                    texto: "Mientras no te asignen ninguno, Informes, Tareas y los subgrupos te van a salir vacíos — no es que estén rotos."
                         + (suyo ? " Se asignan en el panel de Administración."
                                 : " Quien administra la Academia te los asigna desde el panel de Administración."),
                    // A un profesor no se le ofrece una página que la base le va
                    // a negar: asignar alumnos es de quien administra.
                    destino: suyo ? "admin.html" : null,
                    cta: suyo ? "Asignar alumnos →" : null,
                    icono: "👥", urgente: false,
                });
                return;
            }

            // 2. Sin diagnóstico no hay plan que armar, ni qué ponerles, ni qué
            //    contarle a la casa: es el primer cuello de verdad.
            if (!conDiagnostico) {
                pintarFranja({
                    titulo: "Empieza por el diagnóstico",
                    texto: `Ninguno de tus ${alumnos} alumnos lo ha hecho todavía. De ahí sale solo el plan de entrenamiento de cada uno`
                         + " — sin eso no hay qué ponerles ni qué contarle a la casa.",
                    destino: "tareas.html", cta: "Mandarlo como tarea →",
                    icono: "🧭", urgente: false,
                });
                return;
            }

            // 3. El plan se genera solo desde el diagnóstico, pero sin
            //    compartir no lo ve ni el alumno ni su casa. Estuvo en CERO
            //    desde que la tabla existe, y nada avisaba.
            if (conPlan < conDiagnostico) {
                const faltan = conDiagnostico - conPlan;
                pintarFranja({
                    titulo: "Hay planes sin compartir",
                    texto: `${conPlan} de los ${conDiagnostico} que hicieron el diagnóstico tienen su plan compartido.`
                         + ` A ${faltan === 1 ? "el otro no lo ve" : `los otros ${faltan} no los ven`} ni ellos ni su casa —`
                         + " el plan sale solo del diagnóstico y se comparte en Informes, todos de una vez.",
                    destino: "informes.html", cta: "Compartir los planes →",
                    icono: "🧭", urgente: false,
                });
                return;
            }

            // 4. Se mira `tareas_puestas` y no las pendientes: con todas hechas
            //    las pendientes son cero igual que si no hubiera puesto
            //    ninguna, y son dos situaciones muy distintas.
            if (!(fila.tareas_puestas || 0)) {
                pintarFranja({
                    titulo: "Ponles la primera tarea",
                    texto: "Una tarea se llena sola con lo que entrenan —«20 ejercicios de ataque doble» va subiendo sin que nadie marque nada—"
                         + " y al asignarla le llega el aviso al celular.",
                    destino: "tareas.html", cta: "Armar una tarea →",
                    icono: "📋", urgente: false,
                });
                return;
            }

            // 5. `clases_dadas` es desde siempre, no de los últimos 30 días:
            //    ese número no distingue "nunca" de "este mes no".
            if (!(fila.clases_dadas || 0)) {
                pintarFranja({
                    titulo: "Todavía no has dado ninguna clase",
                    texto: "La clase en vivo se abre sola en cuanto entre un alumno o mandes una posición al tablero, y desde ahí queda registrada la asistencia y el tiempo de cada uno.",
                    destino: "sesion.html", cta: "Abrir el tablero de la clase →",
                    icono: "🎬", urgente: false,
                });
                return;
            }

            // 6. Lo que queda es el goteo: los que faltan por diagnosticar. Va
            //    al final porque ya está todo lo demás andando.
            if (conDiagnostico < alumnos) {
                const faltan = alumnos - conDiagnostico;
                pintarFranja({
                    titulo: "Faltan diagnósticos",
                    texto: `Los ${conDiagnostico} que lo hicieron ya tienen su plan.`
                         + ` ${faltan === 1 ? "Falta 1 alumno" : `Faltan ${faltan} alumnos`} por hacerlo, y sin diagnóstico no hay plan que armarles.`,
                    destino: "tareas.html", cta: "Mandarlo como tarea →",
                    icono: "🧭", urgente: false,
                });
            }
            // Todo al día: no se dice nada.
        }

        // ---------- Registro de clases ----------
        // Con 100 clases, bajarlas todas y pintarlas de corrido no sirve de
        // nada: no se encuentra ninguna. Así que el filtro y el corte los hace
        // la BASE — `.gte()` por periodo, `.ilike()` por texto y `.range()` por
        // página— y acá solo se pinta. La cuenta total viene con
        // `count: "exact"`, así que "Mostrando 20 de 143" dice la verdad
        // aunque solo hayan llegado 20 filas.
        const SESIONES_POR_PAGINA = 20;
        let sesionesCargadas = [];
        let sesionesTotal = 0;
        let sesionesBusqueda = "";
        let sesionesPeriodo = 90;           // días; 0 = todas
        let sesionesPeticion = 0;           // descarta respuestas que llegan tarde
        // Qué meses dejó abiertos o cerrados quien mira, para que repintar no
        // los vuelva a cerrar todos. Lo que no está acá toma el valor por
        // omisión: abierto el más reciente, cerrados los de atrás.
        const sesionesMeses = new Map();

        // El mes de la clase en Costa Rica (con la zona de la computadora, una clase
        // del 31 a las 7 p. m. caía en el mes siguiente en una que esté en UTC).
        function claveMes(iso) {
            return HoraCR.mes(iso);
        }
        function nombreMes(iso) {
            const t = HoraCR.fecha(iso, { month: "long", year: "numeric" });
            return t.charAt(0).toUpperCase() + t.slice(1);
        }
        function fmtMinutos(mins) {
            const h = Math.floor(mins / 60), m = mins % 60;
            if (!h) return `${m} min`;
            return m ? `${h} h ${m} min` : `${h} h`;   // "6 h", no "6 h 0 min"
        }

        // Ver js/busqueda-base.js: las comas y los paréntesis romperían el `or`.
        function limpiarBusqueda(t) { return BusquedaBase.limpiar(t); }

        function consultaSesiones() {
            let q = sb.from("class_sessions").select("*", { count: "exact" }).eq("created_by", boardOwnerId);
            if (sesionesPeriodo) {
                q = q.gte("started_at", new Date(Date.now() - sesionesPeriodo * 86400000).toISOString());
            }
            const texto = limpiarBusqueda(sesionesBusqueda);
            if (texto) q = q.or(`title.ilike.%${texto}%,notes.ilike.%${texto}%`);
            return q.order("started_at", { ascending: false });
        }

        function filaDeSesion(s) {
            const tr = document.createElement("tr");
            tr.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0";
            const tdDate = document.createElement("td"); tdDate.className = "py-2 pr-4 whitespace-nowrap"; tdDate.textContent = fmtDate(s.started_at);
            const tdStart = document.createElement("td"); tdStart.className = "py-2 pr-4 whitespace-nowrap"; tdStart.textContent = fmtTime(s.started_at);
            const tdEnd = document.createElement("td"); tdEnd.className = "py-2 pr-4 whitespace-nowrap";
            tdEnd.textContent = s.ended_at ? fmtTime(s.ended_at) : "En curso";
            const tdDur = document.createElement("td"); tdDur.className = "py-2 pr-4 whitespace-nowrap";
            tdDur.textContent = s.ended_at ? fmtDuration(s.started_at, s.ended_at) : "—";
            const tdNotes = document.createElement("td"); tdNotes.className = "py-2 pr-4 text-brand-500 dark:text-brand-300";
            /* Una clase presencial se registra desde asistencia.html y no
               abriendo el tablero, así que en este registro aparece sin que el
               profesor se acuerde de haberla abierto. Va DICHO —y escrito, no
               con un color—: si no, se lee como una clase fantasma. */
            if (s.modalidad === "presencial") {
                const etiqueta = document.createElement("span");
                etiqueta.className = "inline-block mr-2 text-xs font-semibold rounded-lg px-2 py-0.5 bg-brand-100 dark:bg-brand-800 text-brand-600 dark:text-brand-300";
                etiqueta.textContent = "Presencial";
                tdNotes.appendChild(etiqueta);
            }
            tdNotes.appendChild(document.createTextNode([s.title, s.notes].filter(Boolean).join(" · ") || "—"));
            const tdActions = document.createElement("td"); tdActions.className = "py-2 text-right whitespace-nowrap";
            /* Lo que contestó cada alumno en esa clase (js/resumen-clase.js): se
               pide al abrirlo, no con la lista — una llamada por clase para cien
               clases sería pedir cien veces algo que casi nunca se mira. */
            let filaResumen = null;
            if (s.modalidad !== "presencial") {
                const verBtn = document.createElement("button");
                verBtn.type = "button";
                verBtn.className = "text-xs text-brand-600 dark:text-brand-300 hover:underline mr-3";
                verBtn.textContent = "Qué hicieron";
                verBtn.setAttribute("aria-expanded", "false");
                verBtn.addEventListener("click", async () => {
                    if (filaResumen) {
                        filaResumen.remove();
                        filaResumen = null;
                        verBtn.setAttribute("aria-expanded", "false");
                        return;
                    }
                    filaResumen = document.createElement("tr");
                    const td = document.createElement("td");
                    td.colSpan = 6;
                    td.className = "pb-3";
                    td.textContent = "Contando…";
                    filaResumen.appendChild(td);
                    tr.after(filaResumen);
                    verBtn.setAttribute("aria-expanded", "true");
                    const { filas, error } = await ResumenClase.cargar(sb, s.id);
                    if (error) { td.textContent = "No se pudo contar: " + error.message; return; }
                    ResumenClase.pintar(td, filas, { titulo: "Lo que hizo cada alumno en la clase del " + fmtDate(s.started_at) });
                    // Lo que dijo la pregunta de salida, si la hubo: arriba de la tabla.
                    const { fila: salida } = await ResumenClase.cargarSalida(sb, s.id);
                    if (salida) {
                        const p = document.createElement("p");
                        p.className = "salida-registro text-sm text-brand-700 dark:text-brand-200 mb-2";
                        ResumenClase.pintarSalida(p, salida, "🚪 Pregunta de salida: ");
                        td.prepend(p);
                    }
                });
                tdActions.appendChild(verBtn);
            }
            if (isTeacher) {
                const delBtn = document.createElement("button");
                delBtn.type = "button";
                delBtn.className = "text-xs text-red-600 dark:text-red-400 hover:underline";
                delBtn.textContent = "Eliminar";
                delBtn.addEventListener("click", async () => {
                    if (!(await Avisos.confirmar("Esta acción no se puede deshacer.", { titulo: "¿Eliminar esta clase del registro?", aceptar: "Eliminar", peligro: true }))) return;
                    const { error: delError } = await sb.from("class_sessions").delete().eq("id", s.id);
                    if (delError) { Avisos.avisar("No se pudo eliminar: " + delError.message, { tipo: "error" }); return; }
                    refreshSessionStatus();
                    cargarSesiones();
                });
                tdActions.appendChild(delBtn);
            }
            tr.append(tdDate, tdStart, tdEnd, tdDur, tdNotes, tdActions);
            return tr;
        }

        function avisoSesiones(texto) {
            const caja = document.getElementById("sessions-log");
            caja.innerHTML = "";
            const p = document.createElement("p");
            p.className = "py-4 text-sm text-brand-450 dark:text-brand-350";
            p.textContent = texto;
            caja.appendChild(p);
        }

        // Se repinta la lista entera desde lo que se lleva cargado, en vez de ir
        // pegando filas: así un mes partido entre dos páginas queda en un solo
        // bloque y su encabezado cuenta bien. Qué mes está abierto vive en
        // `sesionesMeses`, o al repintar se cerrarían todos.
        function pintarSesiones() {
            const caja = document.getElementById("sessions-log");
            caja.innerHTML = "";
            const meses = new Map();
            sesionesCargadas.forEach((s) => {
                const k = claveMes(s.started_at);
                if (!meses.has(k)) meses.set(k, []);
                meses.get(k).push(s);
            });
            let primero = true;
            meses.forEach((filas, k) => {
                const det = document.createElement("details");
                det.className = "border border-brand-100 dark:border-brand-800 rounded-xl overflow-hidden";
                // El mes más reciente abierto y los de atrás cerrados: eso es
                // lo que hace que 100 clases se puedan mirar. Salvo que quien
                // mira haya dicho otra cosa.
                det.open = sesionesMeses.has(k) ? sesionesMeses.get(k) : primero;
                det.addEventListener("toggle", () => sesionesMeses.set(k, det.open));
                primero = false;

                const sum = document.createElement("summary");
                sum.className = "cursor-pointer select-none px-4 py-3 bg-brand-50 dark:bg-brand-800/50 text-sm font-semibold text-brand-800 dark:text-white flex items-center justify-between gap-3";
                const nombre = document.createElement("span");
                nombre.textContent = nombreMes(filas[0].started_at);
                const cuenta = document.createElement("span");
                const minutos = filas.reduce((a, s) => a + (s.ended_at
                    ? Math.max(0, Math.round((new Date(s.ended_at) - new Date(s.started_at)) / 60000)) : 0), 0);
                cuenta.className = "text-xs font-normal text-brand-450 dark:text-brand-350";
                cuenta.textContent = filas.length + (filas.length === 1 ? " clase" : " clases")
                    + (minutos ? " · " + fmtMinutos(minutos) : "");
                sum.append(nombre, cuenta);

                const envoltura = document.createElement("div");
                /* `relative` porque la tabla trae texto solo para lector de
                   pantalla (`sr-only`, que es `position: absolute`): sin un
                   ancestro posicionado ADENTRO del que se desliza, ese texto se
                   salía del desplazamiento y ensanchaba la página entera en el
                   celular (494 px en uno de 390). */
                envoltura.className = "relative overflow-x-auto px-4 pb-3";
                const tabla = document.createElement("table");
                tabla.className = "w-full text-sm";
                tabla.innerHTML = '<caption class="sr-only">Clases de ' + nombreMes(filas[0].started_at) + '</caption>'
                    + '<thead><tr class="text-left text-brand-450 dark:text-brand-350 uppercase text-xs border-b border-brand-100 dark:border-brand-800">'
                    + '<th scope="col" class="py-2 pr-4 font-semibold">Fecha</th>'
                    + '<th scope="col" class="py-2 pr-4 font-semibold">Inicio</th>'
                    + '<th scope="col" class="py-2 pr-4 font-semibold">Cierre</th>'
                    + '<th scope="col" class="py-2 pr-4 font-semibold">Duración</th>'
                    + '<th scope="col" class="py-2 pr-4 font-semibold">Notas</th>'
                    + '<th scope="col" class="py-2 font-semibold"><span class="sr-only">Acciones</span></th>'
                    + '</tr></thead>';
                const tbody = document.createElement("tbody");
                filas.forEach((s) => tbody.appendChild(filaDeSesion(s)));
                tabla.appendChild(tbody);
                envoltura.appendChild(tabla);
                det.append(sum, envoltura);
                caja.appendChild(det);
            });
        }

        function pintarResumenSesiones(error) {
            const resumen = document.getElementById("sessions-log-summary");
            const masBtn = document.getElementById("sessions-more");
            if (error) {
                // Se DICE que falló, en vez de dejar el hueco de "no hay clases":
                // un registro vacío por un error de red se lee como un registro
                // vacío de verdad.
                resumen.textContent = "No se pudo cargar el registro: " + error;
                masBtn.hidden = true;
                return;
            }
            const hayFiltro = !!limpiarBusqueda(sesionesBusqueda) || sesionesPeriodo !== 0;
            resumen.textContent = sesionesTotal === 0
                ? (hayFiltro ? "Ninguna clase coincide con el filtro." : "Todavía no hay clases registradas.")
                : "Mostrando " + sesionesCargadas.length + " de " + sesionesTotal
                  + (sesionesTotal === 1 ? " clase" : " clases") + (hayFiltro ? " en el filtro elegido." : ".");
            masBtn.hidden = sesionesCargadas.length >= sesionesTotal;
        }

        async function cargarSesiones({ mas = false } = {}) {
            /* El alumno no tiene registro de clases: lo que pasó en cada clase
               lo repasa en «Repasar mis clases», que es lo suyo. Acá veía la
               lista de clases de su profe, al final de todo, donde en el
               celular no llegaba nadie. */
            if (!esEquipoDocente()) return;
            const masBtn = document.getElementById("sessions-more");
            if (!boardOwnerId) {
                sesionesCargadas = []; sesionesTotal = 0;
                avisoSesiones("Todavía no hay clases registradas.");
                masBtn.hidden = true;
                document.getElementById("sessions-log-summary").textContent = "Todavía no hay clases registradas.";
                return;
            }
            const marca = ++sesionesPeticion;
            const desde = mas ? sesionesCargadas.length : 0;
            masBtn.disabled = true;
            const { data, error, count } = await consultaSesiones().range(desde, desde + SESIONES_POR_PAGINA - 1);
            masBtn.disabled = false;
            // Llegó tarde: mientras tanto se escribió otra búsqueda. Pintarla
            // ahora dejaría en pantalla el resultado de un filtro que ya no está.
            if (marca !== sesionesPeticion) return;
            if (error) {
                sesionesCargadas = []; sesionesTotal = 0;
                avisoSesiones("No se pudo cargar el registro de clases.");
                pintarResumenSesiones(error.message);
                return;
            }
            sesionesCargadas = mas ? sesionesCargadas.concat(data || []) : (data || []);
            sesionesTotal = typeof count === "number" ? count : sesionesCargadas.length;
            if (!sesionesCargadas.length) {
                avisoSesiones(limpiarBusqueda(sesionesBusqueda) || sesionesPeriodo
                    ? "Ninguna clase coincide con el filtro. Prueba con otro periodo."
                    : "Todavía no hay clases registradas.");
            } else {
                pintarSesiones();
            }
            pintarResumenSesiones(null);
        }

        // Los filtros: el texto con un respiro de 300 ms para no pedirle a la
        // base una consulta por tecla.
        let sesionesTimer = null;
        /* El registro de clases arranca plegado: a la vista queda su resumen
           («Mostrando 20 de 30…») y la tabla se abre con «Ver el registro».
           Lo que cada quien deja abierto se recuerda en este aparato. */
        (function () {
            const boton = document.getElementById("registro-abrir");
            const cuerpo = document.getElementById("registro-cuerpo");
            const poner = (abierto) => {
                cuerpo.hidden = !abierto;
                boton.setAttribute("aria-expanded", String(abierto));
                boton.textContent = abierto ? "Ocultar el registro" : "Ver el registro";
            };
            poner(gruposGuardados()["Registro de clases"] === true);
            boton.addEventListener("click", () => {
                const abierto = cuerpo.hidden;
                poner(abierto);
                try { const o = gruposGuardados(); o["Registro de clases"] = abierto; localStorage.setItem(CLAVE_GRUPOS, JSON.stringify(o)); } catch (e) {}
            });
        })();
        document.getElementById("sessions-search").addEventListener("input", (e) => {
            sesionesBusqueda = e.target.value;
            clearTimeout(sesionesTimer);
            sesionesTimer = setTimeout(() => cargarSesiones(), 300);
        });
        document.getElementById("sessions-period").addEventListener("change", (e) => {
            sesionesPeriodo = Number(e.target.value) || 0;
            cargarSesiones();
        });
        document.getElementById("sessions-more").addEventListener("click", () => cargarSesiones({ mas: true }));


        /* Una clase en vivo se abre CON SU LISTA (solo entran los asignados,
           ver «A la clase entran solo los asignados»), y el selector de quién
           entra vive en la Sesión en vivo: el botón lleva allá con el selector
           ya abierto y el título que se haya escrito. La base ya no deja abrir
           una en vivo con un INSERT suelto. */
        document.getElementById("start-session-btn").addEventListener("click", () => {
            const title = document.getElementById("new-session-title").value.trim().slice(0, 200);
            location.href = "sesion.html?abrir=1" + (title ? "&titulo=" + encodeURIComponent(title) : "");
        });

        document.getElementById("close-session-btn").addEventListener("click", async () => {
            if (!openSession) return;
            const btn = document.getElementById("close-session-btn");
            const notes = document.getElementById("close-session-notes").value.trim();
            btn.disabled = true;
            const { error } = await sb.from("class_sessions").update({ ended_at: new Date().toISOString(), notes: notes || null }).eq("id", openSession.id);
            btn.disabled = false;
            if (error) { Avisos.avisar("No se pudo cerrar la clase: " + error.message, { tipo: "error" }); return; }
            document.getElementById("close-session-notes").value = "";
            await refreshSessionStatus();
            await cargarSesiones();
        });

        function subscribeSessions() {
            if (!boardOwnerId) return;
            sb.channel("class_sessions_panel:" + boardOwnerId)
                .on("postgres_changes", { event: "*", schema: "public", table: "class_sessions", filter: "created_by=eq." + boardOwnerId }, () => {
                    refreshSessionStatus();
                    cargarSesiones();
                    refrescarVideollamada();
                })
                .subscribe();

            /* Y el botón de la videollamada se desbloquea con la clase de
               CUALQUIERA de sus profesores, no solo la del que está mirando:
               el canal de arriba va filtrado por `boardOwnerId`, así que a los
               demás hay que escucharlos aparte. Sin esto, a un alumno con dos
               profesores el botón se le quedaría con el candado puesto hasta
               que recargara la página, sin que nada fallara. */
            misClases.filter((c) => c.profesor_id && c.profesor_id !== boardOwnerId).forEach((c) => {
                sb.channel("videollamada_panel:" + c.profesor_id)
                    .on("postgres_changes", { event: "*", schema: "public", table: "class_sessions", filter: "created_by=eq." + c.profesor_id },
                        () => refrescarVideollamada())
                    .subscribe();
            });
        }

        // Modal de cambio de contraseña
        /* Es un diálogo de verdad: el foco entra al abrirlo, no se escapa
           con Tab mientras está abierto, Escape lo cierra y al cerrar vuelve
           al botón que lo abrió. Sin eso, quien usa lector de pantalla
           apretaba «Contraseña», no oía nada, y el formulario quedaba al final
           de la página, detrás de todo el panel. */
        const pwModal = document.getElementById("pw-modal");
        const pwAbrir = document.getElementById("change-pw-btn");
        function cerrarPw() {
            if (pwModal.classList.contains("hidden")) return;
            pwModal.classList.add("hidden");
            document.getElementById("new-password").value = "";
            document.getElementById("pw-msg").textContent = "";
            pwAbrir.focus();
        }
        pwAbrir.addEventListener("click", () => {
            pwModal.classList.remove("hidden");
            document.getElementById("new-password").focus();
        });
        document.getElementById("pw-cancel-btn").addEventListener("click", cerrarPw);
        pwModal.addEventListener("click", (e) => { if (e.target === pwModal) cerrarPw(); });
        pwModal.addEventListener("keydown", (e) => {
            if (e.key === "Escape") { e.preventDefault(); cerrarPw(); return; }
            if (e.key !== "Tab") return;
            const enfocables = pwModal.querySelectorAll("input, button");
            const primero = enfocables[0], ultimo = enfocables[enfocables.length - 1];
            if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
            else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
        });
        document.getElementById("pw-save-btn").addEventListener("click", async () => {
            const pwMsg = document.getElementById("pw-msg");
            const newPassword = document.getElementById("new-password").value;
            if (newPassword.length < 8) {
                pwMsg.textContent = "La contraseña debe tener al menos 8 caracteres.";
                pwMsg.className = "text-xs text-red-600 dark:text-red-400 mb-3";
                return;
            }
            const { error } = await sb.auth.updateUser({ password: newPassword, data: { contrasena_provisional: false } });
            if (error) {
                pwMsg.textContent = error.message;
                pwMsg.className = "text-xs text-red-600 dark:text-red-400 mb-3";
                return;
            }
            pwMsg.textContent = "Contraseña actualizada.";
            pwMsg.className = "text-xs text-green-600 dark:text-green-400 mb-3";
            setTimeout(cerrarPw, 1200);
        });

        /* ---------- La carga no se queda girando para siempre ----------
           Con la base saturada (hora pico, statement timeout) cada consulta
           tardaba hasta que la cortaban, y el panel no aparecía hasta que
           terminaba la última: «Cargando tu panel…» durante minutos. Ahora el
           panel se muestra cuando llega todo O cuando pasa el tope, lo que
           ocurra primero; lo que llegue tarde se pinta igual en su lugar, y lo
           que falle deja su guion. Un error en una parte no tumba las demás. */
        const TOPE_CARGA_MS = 6000;
        function sinEsperarDeMas(...promesas) {
            const todas = Promise.all(promesas.map((p) => Promise.resolve(p).catch((e) => console.error(e))));
            return Promise.race([todas, new Promise((r) => setTimeout(r, TOPE_CARGA_MS))]);
        }

        /* Si ni siquiera llegó lo imprescindible (la sesión, el perfil, las
           clases del alumno), se dice que está tardando y se ofrece volver a
           intentar, en vez de dejar la rueda sola. */
        let panelMostrado = false;
        function avisarCargaLenta(texto) {
            if (panelMostrado) return;
            if (texto) document.getElementById("loading-lento-texto").textContent = texto;
            document.getElementById("loading-lento").hidden = false;
        }
        const avisoLento = setTimeout(() => avisarCargaLenta(), 15000);
        document.getElementById("loading-reintentar").addEventListener("click", () => location.reload());

        function mostrarPanel() {
            if (panelMostrado) return;
            panelMostrado = true;
            clearTimeout(avisoLento);
            /* Y con el atributo `hidden`, no solo la clase: Alt + Mayúscula + M
               lleva el foco a <main> y el lector leía, además del panel,
               «Cargando tu panel… Está tardando más de lo normal…». Lo que ya
               no se muestra no queda en el árbol que se lee. */
            const carga = document.getElementById("loading");
            carga.classList.add("hidden");
            carga.hidden = true;
            document.getElementById("loading-lento").hidden = true;
            document.getElementById("app").classList.remove("hidden");
            /* «Cargando tu panel…» desaparece y, sin esto, el lector de
               pantalla no dice nada: quien no ve la página no sabe que ya
               cargó. El foco va al título —que dice de quién es el panel—,
               pero solo si nadie lo movió antes: arrancarle el foco a quien ya
               estaba navegando sería peor que el silencio. */
            if (!document.activeElement || document.activeElement === document.body) {
                if (!enfocarGrupoPedido()) document.getElementById("panel-titulo").focus({ preventScroll: true });
            }
            abrirBusquedaPedida();
        }

        /* Llegar con un grupo en la dirección (clases.html#entrenar, desde los
           accesos rápidos o el «panel» del recuadro): quien ve salta hasta ahí
           con el scroll, pero el foco se quedaba en el título del panel y a
           quien no ve le tocaba recorrer todo lo de arriba. Con la cuenta ciega
           el foco va al título de ESE grupo (al botón, si el grupo se pliega, y
           abierto). Los grupos se pintan después de cargar la página, así que el
           salto del navegador tampoco llegaba. */
        function enfocarGrupoPedido() {
            if (!document.documentElement.classList.contains("modo-ciego")) return false;
            return enfocarGrupo(decodeURIComponent((location.hash || "").slice(1)));
        }
        function enfocarGrupo(id) {
            if (!id) return false;
            const seccion = document.getElementById(id);
            if (!seccion || !seccion.closest("#tile-grid")) return false;
            const titulo = seccion.querySelector("h2");
            if (!titulo) return false;
            const boton = titulo.querySelector("button[aria-expanded]");
            if (boton && boton.getAttribute("aria-expanded") === "false") boton.click();
            const destino = boton || titulo;
            if (!boton) titulo.setAttribute("tabindex", "-1");
            destino.focus({ preventScroll: true });
            seccion.scrollIntoView({ block: "start" });
            /* Al terminar de pintar el panel, el navegador suelta el foco una
               vez (el <body> se lo queda, sin que ningún código lo mueva): si
               ahí quedó, se devuelve al mismo título. Solo si nadie lo movió. */
            setTimeout(() => {
                if (!document.activeElement || document.activeElement === document.body) {
                    const otra = document.getElementById(id);
                    const h = otra && otra.querySelector("h2");
                    const b = h && h.querySelector("button[aria-expanded]");
                    if (b) b.focus({ preventScroll: true });
                    else if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
                }
            }, 400);
            return true;
        }

        /* Con el panel YA abierto, Alt + Mayúscula + E o el enlace «Entrenar»
           cambian la dirección a #entrenar sin volver a cargar: el navegador
           salta con el scroll, pero el foco se quedaba donde estaba (o en el
           <body>, si el grupo se pinta después) y quien no ve no se enteraba de
           que había llegado. Se lleva el foco al título del grupo, que el lector
           dice al recibirlo, y se deja dicho a dónde se fue. */
        window.addEventListener("hashchange", () => {
            if (!panelMostrado) return;
            const id = decodeURIComponent((location.hash || "").slice(1));
            if (!enfocarGrupo(id)) return;
            const seccion = document.getElementById(id);
            const h = seccion && seccion.querySelector("h2");
            const nombre = h ? h.textContent.replace(/[^\p{L}\p{N}\s«»,.:-]/gu, " ").replace(/\s+/g, " ").trim() : "";
            const aviso = document.getElementById("aviso-clase");
            if (aviso && nombre) {
                aviso.textContent = "";
                setTimeout(() => { aviso.textContent = "Estás en «" + nombre + "»."; }, 60);
            }
        });

        async function init() {
            const { data } = await sb.auth.getSession();
            session = data.session;
            if (!session) { window.location.href = "login.html"; return; }

            const { data: profileData, error: profileError } = window.MiPerfil ? await window.MiPerfil.obtener(session.user.id)
                : await sb.from("profiles").select("*").eq("id", session.user.id).single();
            if (profileError || !profileData) {
                // No basta con avisar y dejar la rueda de carga dando vueltas: si el
                // perfil no carga (sesión caducada, fila borrada, error de red), se le
                // pide directamente volver a iniciar sesión en vez de quedarse
                // atascado sin explicación ni forma de salir de ahí.
                document.getElementById("loading-spinner").classList.add("hidden");
                document.getElementById("loading-error").classList.remove("hidden");
                document.getElementById("reingresar-btn").addEventListener("click", async () => {
                    try { await sb.auth.signOut(); } catch (e) {}
                    window.location.href = "login.html?next=clases.html";
                });
                return;
            }
            /* Quien administra puede mirar el panel "como estudiante", "como
               profesor" o "como supervisor" (js/modo-vista.js). Desde acá para
               abajo `profile` es el del rol que se está mirando; el selector
               sale con la cuenta real. */
            profile = window.ModoVista ? ModoVista.perfilVisto(profileData) : profileData;
            /* Y quien supervisa (o administra) puede mirar el panel de UNO de
               sus profesores o coordinadores, con sus números: «Ver como» una
               persona. La lista la da la base (personas_para_ver_como); si la
               persona guardada ya no está en ella —le quitaron esa
               supervisión—, se vuelve a la vista propia en vez de pintar un
               panel que la base se niega a llenar. */
            /* Quien da clase, además, el panel de UNO de sus alumnos, para
               verlo como lo ve él y guiarlo: entra con «👁 Ver su panel» de
               Informes o del buscador (clases.html?ver_como=<id>). A él no se
               le pone el selector arriba: con treinta alumnos sería una lista
               larga en el encabezado, y el buscador ya los encuentra por
               nombre. Ver «El profe ve el panel de su alumno» en
               docs/decisiones/permisos-y-roles.md. */
            const pideVerComo = new URLSearchParams(location.search).get("ver_como");
            if (window.ModoVista && (profileData.is_admin || profileData.es_supervisor
                    || (profileData.role === "profesor" && (pideVerComo || ModoVista.personaDe(profileData))))) {
                const wrap = document.getElementById("modo-vista-wrap");
                if (profileData.is_admin) {
                    const lbl = document.createElement("label");
                    lbl.setAttribute("for", "modo-vista-panel");
                    lbl.className = "text-xs font-semibold text-brand-500 dark:text-brand-300";
                    lbl.textContent = "Ver como:";
                    wrap.append(lbl, ModoVista.selectorModos("modo-vista-panel"));
                }
                const lista = await ModoVista.listaParaVerComo(sb, profileData);
                /* clases.html?ver_como=<id>: así entra «Ver su panel» de
                   supervision.html, de Informes y del buscador. Solo si está
                   en la lista que dio la base. */
                const deLista = pideVerComo && lista && lista.find((x) => x.id === pideVerComo);
                if (deLista) {
                    ModoVista.fijarPersona(deLista, profileData.id);
                    location.replace("clases.html");
                    return;
                }
                const guardada = ModoVista.personaDe(profileData);
                if (guardada && !(lista && lista.some((x) => x.id === guardada.id))) {
                    ModoVista.fijarPersona(null);
                    location.reload();
                    return;
                }
                const selPersona = (profileData.is_admin || profileData.es_supervisor)
                    ? ModoVista.selectorDeLista(lista, profileData.id, "ver-como-persona") : null;
                if (selPersona) {
                    const lblP = document.createElement("label");
                    lblP.setAttribute("for", "ver-como-persona");
                    lblP.className = "text-xs font-semibold text-brand-500 dark:text-brand-300";
                    lblP.textContent = profileData.is_admin ? "Panel de:" : "Ver como:";
                    wrap.append(lblP, selPersona);
                }
                wrap.hidden = !wrap.children.length;
            }
            // Novedades de la plataforma: solo para quien administra, y no
            // bloquea el resto del panel mientras se resuelve.
            if (profile.is_admin && window.ActualizacionesPopup) {
                ActualizacionesPopup.mostrarSiHayNuevas(sb, profile);
            }
            isTeacher = profile.role === "profesor" || profile.is_admin === true;
            if (isTeacher) {
                boardOwnerId = profile.id;
            } else if (profile._persona) {
                /* El panel de un estudiante, mirado por quien administra: nada
                   de entrar a su clase (mis_clases() contestaría con las de
                   quien mira). Su grupo sí hace falta: con él se pinta su
                   récord de Racha táctica. */
                boardOwnerId = null;
                misClases = [];
                videollamadaLista = true;
                const { data: suyo } = await sb.from("profiles").select("grupo").eq("id", profile._persona.id).maybeSingle();
                profile.grupo = suyo ? suyo.grupo : null;
            } else {
                // Con más de un profesor, el alumno elige a cuál clase entra.
                const { clases, elegida } = await ClaseElegida.resolver();
                boardOwnerId = elegida;
                // La misma consulta trae el enlace de la videollamada de quien
                // tenga clase abierta: se guarda en vez de volver a pedirla.
                misClases = clases;
                videollamadaLista = true;
                ClaseElegida.montarSelector(document.getElementById("selector-clase-wrap"), clases, elegida);
            }

            const displayName = profile.full_name || profile.email;
            /* «¡Hola, Ana!»: el nombre de pila y sin género. Decía «¡Bienvenido,
               Ana Rojas!», que a una alumna le habla en masculino. */
            document.getElementById("welcome-name").textContent =
                (profile.full_name || "").trim().split(/\s+/)[0] || String(profile.email || "").split("@")[0];
            document.getElementById("avatar").textContent = displayName.trim().charAt(0).toUpperCase();
            /* La foto de perfil, si la subió (Configuración), en lugar de la
               inicial; también la de la persona que se está viendo con «Ver
               como». Ver «La foto de perfil» en permisos-y-roles.md. */
            if (window.FotoPerfil) {
                const pintarAvatar = () => FotoPerfil.url(profile.id, "foto_path" in profile ? profile.foto_path : undefined)
                    .then((url) => FotoPerfil.pintar(document.getElementById("avatar"), url, displayName));
                pintarAvatar();
                window.addEventListener("foto-perfil:cambio", (e) => {
                    if (e.detail && e.detail.id === profile.id) { profile.foto_path = e.detail.ruta; pintarAvatar(); }
                });
            }
            const badge = document.getElementById("role-badge");
            badge.textContent = profile.is_admin ? "👑 Administrador"
                : profile._persona ? ({ coordinador: "👁 Coordinación", supervisor: "👁 Supervisión", alumno: "👁 Estudiante" }[tipoPersona()] || "👁 Profesor")
                : esSupervisorSolo() ? "🧭 Supervisor" : (isTeacher ? "Profesor" : "Alumno");
            if (profile._persona) {
                const quien = profile.full_name || "esta persona";
                document.getElementById("panel-subtitulo").textContent = {
                    alumno: "Así ve " + quien + " su panel: sus tareas, su progreso y por dónde seguir.",
                    supervisor: "Así ve " + quien + " su panel: lo que supervisa y sus números.",
                }[tipoPersona()] || "Así ve " + quien + " su panel: sus tarjetas y los números de su semana.";
            }
            badge.classList.add(isTeacher ? "bg-accent-500" : "bg-brand-600", isTeacher ? "text-brand-900" : "text-white");
            ofrecerArbitraje(profileData);

            // Herramientas del equipo docente: no se le muestran al alumnado
            // (y la propia página vuelve a comprobar el perfil).
            if (isTeacher || profile.is_admin) {
                /* Preparar la clase antes de darla. Es solo del equipo docente,
                   así que no lleva `desc` de alumno: se suma acá en vez de vivir
                   en la lista con un descProfe. */
                TILE_GROUPS.find((g) => g.title === "Herramientas").tiles.push(
                    { emoji: "🗒️", label: "Planes de clase", desc: "Prepara la clase antes de darla: las posiciones y las lecciones, en orden", href: "planes.html" },
                    /* Las preguntas al estilo Kahoot: se arman acá (o se toma
                       uno de los 30 listos, por nivel) y se juegan en la clase
                       en vivo. */
                    { emoji: "🎯", label: "Cuestionarios", desc: "Preguntas al estilo Kahoot para jugar en clase: arma las tuyas o usa las 30 listas, por nivel", href: "cuestionarios.html" },
                    /* La clase del aula también queda registrada. Va acá, al
                       lado de los planes, porque es el otro extremo de la misma
                       clase: uno la prepara antes y el otro la anota después.
                       Lo que se guarda no es una lista suelta — es una
                       class_sessions más, así que entra sola en Informes, en el
                       informe que llega a la casa y en el reporte de
                       actividades. */
                    { emoji: "✅", label: "Asistencia presencial", desc: "Pasa lista de la clase que diste en el aula y anota qué se trabajó", href: "asistencia.html" },
                    /* El otro lado de la lista: por qué no llegó quien faltó.
                       Las manda el alumno desde su panel y le llegan a sus
                       profesores, a su coordinación y a su supervisión. */
                    { emoji: "🩺", label: "Justificaciones de ausencia", desc: "Por qué faltaron tus alumnos, con sus documentos: acéptala o no y le llega la respuesta", href: "justificaciones.html" },
                    /* Las partidas de torneo en tablero que anotan sus alumnos:
                       los errores del motor, lo que pensaban y llevarlos a un plan
                       de clase. Ver «Mi libreta de torneos» en entrenamiento.md. */
                    { emoji: "📒", label: "Libreta de torneos", desc: "Las partidas de torneo que anotan tus alumnos: sus errores, lo que pensaban y llevarlas a la clase", href: "libreta-torneos.html" },
                    /* Los análisis de partidas de torneo que sus alumnos le
                       compartieron; y si además jugó el torneo, las suyas. Ver
                       «Mis partidas» en entrenamiento.md. */
                    { emoji: "♟️", label: "Partidas de tus alumnos", desc: "Los análisis de sus partidas de torneo que te compartieron; y tus partidas, si jugaste", href: "mis-partidas.html" },
                    /* El informe del mes para la supervisión. Los números se llenan
                       solos con lo que pasó en la plataforma; el profesor escribe
                       lo que los números no dicen. */
                    { emoji: "🗓️", label: "Informe mensual", desc: "Cuéntale a tu supervisión qué hiciste en el mes: los números salen solos", href: "informe-mensual.html" },
                    /* Tus propias listas de alumnos. No son los "equipos" de
                       Administración —esos dan permisos— ni el grupo de cada
                       alumno: son de quien las arma y solo sirven para filtrar
                       y para mandar una tarea a varios de una vez. */
                    { emoji: "👥", label: "Mis subgrupos", desc: "Arma tus propias listas de alumnos para filtrar Informes y mandarles tareas de una vez", href: "subgrupos.html" },
                    tarjetaAlumnoNuevo()
                );
                /* Preparación de rivales: solo si administración se la activó
                   (admin.html#preparacion). Mirando el panel de otra persona se
                   pregunta por ESA persona, no por quien mira. La página y la
                   RLS lo vuelven a comprobar. */
                try {
                    let puedePreparar = false;
                    if (profile._persona) {
                        const { data } = await sb.from("preparacion_rivales_profesores").select("profesor_id").eq("profesor_id", profile._persona.id);
                        puedePreparar = !!(data && data.length);
                    } else {
                        const { data } = await sb.rpc("puedo_preparar_rivales");
                        puedePreparar = data === true;
                    }
                    if (puedePreparar) {
                        TILE_GROUPS.find((g) => g.title === "Herramientas").tiles.push(
                            { emoji: "🔭", label: "Preparación de rivales", desc: "Carga un PGN de un rival y arma su FODA y qué jugarle, revisado con Stockfish", href: "preparacion-rivales.html" }
                        );
                    }
                } catch (e) { console.error(e); }
                /* Proyectos: solo si administración le asignó un grupo
                   (admin.html#proyectos). Se pregunta por el profesor del
                   panel —la persona mirada con «Ver como»—, no por quien mira;
                   la RLS de proyecto_grupos es la que de verdad decide. */
                try {
                    const quien = profile._persona ? profile._persona.id : profile.id;
                    const { count } = await sb.from("proyecto_grupos").select("id", { count: "exact", head: true }).eq("profesor_id", quien);
                    if (count > 0) {
                        TILE_GROUPS.find((g) => g.title === "Herramientas").tiles.push(
                            { emoji: "📁", label: "Proyectos", desc: "El plan completo de tu grupo: cada clase con sus ejercicios listos y las tareas de cada semana para mandar", href: "proyecto.html" }
                        );
                    }
                } catch (e) { console.error(e); }
            }

            // Coordinación: armar formularios de inscripción a torneos. La
            // página lo vuelve a comprobar, y la RLS es la que de verdad manda.
            if (profile.es_coordinador || profile.is_admin) {
                TILE_GROUPS.find((g) => g.title === "Herramientas").tiles.push(
                    /* Por dónde se entra a la gente que uno coordina. Va
                       primero del grupo de coordinación porque es la puerta:
                       desde ahí se llega a sus subgrupos, a su acceso y a su
                       rol. */
                    { emoji: "🧭", label: "Coordinación", desc: "Tus profesores y sus alumnos: quién es quién, cómo entra y cómo se ordena", href: "coordinacion.html" },
                    { emoji: "📝", label: "Solicitudes de la Academia", desc: "Quien pidió unirse desde unirse.html: aprobar crea la cuenta, rechazar invita a un plan pago", href: "solicitudes.html" },
                    { emoji: "📋", label: "Formularios de inscripción", desc: "Arma un formulario para tu equipo, compártelo por enlace y baja las respuestas", href: "formularios.html" },
                    { emoji: "💳", label: "Cobros", desc: "Mensualidades: quién está al día, registrar pagos y activar o apagar cuentas", href: "mensualidades.html" }
                );
                /* Lo que el supervisor de su academia le apagó no se ofrece: la
                   base lo rechazaría igual, pero el fallo lo descubriría quien
                   entró. Quien administra o supervisa tiene todas. */
                if (profile.es_coordinador && !profile.is_admin && !profile.es_supervisor && window.FuncionesCoordinacion) {
                    await FuncionesCoordinacion.cargar(sb, profile._persona ? profile._persona.id : null);
                    const herr = TILE_GROUPS.find((g) => g.title === "Herramientas");
                    herr.tiles = herr.tiles.filter((t) => FuncionesCoordinacion.permiteDestino(t.href));
                }
            }
            /* La encuesta de satisfacción: el alumno califica a su profesor una
               vez al mes. Solo al alumnado —el equipo docente no tiene a quién
               calificar— y la base vuelve a comprobar que sea SU profesor. */
            if (!isTeacher && profile.role === "alumno") {
                TILE_GROUPS.find((g) => g.title === "Tu cuenta").tiles.push(
                    /* Si no pudo llegar a clase, lo cuenta aquí —con un texto,
                       un documento o los dos— y le llega a sus profesores, a
                       la coordinación y a la supervisión. */
                    { emoji: "🩺", label: "Justificar una ausencia", desc: "¿No pudiste llegar a clase? Cuenta por qué o adjunta la constancia, y le llega a tus profesores", href: "justificaciones.html" },
                    { emoji: "⭐", label: "¿Cómo van tus clases?", desc: "Una encuesta corta sobre tu profesor: la lee la Academia, no tu profesor", href: "encuesta-profesor.html" },
                    TILE_AYUDA
                );
            }
            /* La historia del ajedrez: solo a quien se la compartieron
               (administración en admin.html#materiales, o su profe desde la
               misma página). Se pregunta lo mismo que el candado del worker,
               puede_bajar(); mirando el panel de otra persona, si a ESA
               persona se le compartió. Quien administra la tiene en
               Materiales de clase. Ver «La historia del ajedrez» en
               docs/decisiones/cursos-y-material.md. */
            if (!profile.is_admin) {
                try {
                    let tiene = false;
                    if (profile._persona) {
                        const { data } = await sb.from("material_compartido").select("id").eq("producto", "historia-del-ajedrez").eq("persona_id", profile._persona.id).limit(1);
                        tiene = !!(data && data.length);
                    } else {
                        const { data } = await sb.rpc("puede_bajar", { p_producto: "historia-del-ajedrez", p_basta_acceso: false });
                        tiene = data === true;
                    }
                    const grupo = TILE_GROUPS.find((g) => g.tiles.some((t) => t.href === "articulos.html"));
                    if (tiene && grupo) {
                        grupo.tiles.push({ emoji: "📜", label: "La historia del ajedrez", desc: "De Philidor a Fischer: los campeones, sus ideas y sus partidas para pasar en el tablero", descProfe: "De Philidor a Fischer, con las partidas del libro. Compártela con tus alumnos desde ahí", href: "historia-ajedrez.html" });
                    }
                } catch (e) { console.error(e); }
            }
            /* LOS COBROS NO SE LE OFRECEN A NADIE MÁS QUE A COORDINACIÓN.
               Aquí vivía «Mis pagos» para el alumnado. Se fue del panel entero,
               y no por mantenimiento: las mensualidades son cosa de la casa,
               no del alumno —a quien entra a entrenar no le toca resolver un
               pago— y a quien da clase esa tarjeta le ofrecía «lo que se te ha
               cobrado» sobre una cuenta a la que no se le cobra nada. Quien
               coordina llega por «Cobros de la Academia», en Herramientas.

               La página sigue existiendo y sigue enseñándole a cada quien sus
               propios recibos si entra por la dirección: lo que se quitó es el
               camino, no el derecho a ver lo suyo. Volver a ofrecerla es
               agregar la tarjeta otra vez acá. */

            /* Quien administra tampoco da clase: su panel es el de ADMIN_GROUPS,
               con el resumen de toda la plataforma, y nada de la clase en vivo,
               de «Tu semana» ni del registro de clases. Mirando «como profesor»
               `profile.is_admin` viene en false y cae en el panel docente, que
               es justamente lo que quiere revisar. */
            if (profile.is_admin) {
                document.getElementById("panel-subtitulo").textContent = "Todas las páginas de la plataforma. Lo urgente y las cuentas están en Administración.";
                TILE_GROUPS.splice(0, TILE_GROUPS.length, ...ADMIN_GROUPS);
                renderTiles();
                document.getElementById("registro-clases").hidden = true;
                document.getElementById("progreso-supervisor").hidden = false;
                await sinEsperarDeMas(cargarPanelAdmin());
                mostrarPanel();
                return;
            }

            /* Quien supervisa no recorre el panel del equipo docente: se le
               pinta el suyo, entero, y nada de la clase en vivo ni del
               registro de clases — no da clase. */
            if (esSupervisorSolo()) {
                /* Quien supervisa tiene su propia página, supervisor.html (ver
                   «La página de supervisión» en docs/decisiones/paneles.md): al
                   entrar a su panel va directo ahí. Con ?buscar= (el Ctrl + K
                   de otra página) llega ya buscando. Este panel de tarjetas
                   queda para quien administra cuando mira el de un supervisor. */
                if (!profile._persona && !profile._admin_real) {
                    const buscado = new URLSearchParams(location.search).get("buscar");
                    location.replace("supervisor.html" + (buscado ? "?buscar=" + encodeURIComponent(buscado) : ""));
                    return;
                }
                if (!profile._persona) document.getElementById("panel-subtitulo").textContent = "Primero lo urgente; después, tus profesores y tus estudiantes.";
                TILE_GROUPS.splice(0, TILE_GROUPS.length, ...SUPERVISOR_GROUPS);
                renderTiles();
                document.getElementById("registro-clases").hidden = true;
                document.getElementById("progreso-supervisor").hidden = false;
                /* «Lo urgente» (js/pendientes.js) lo cuenta la base para quien
                   mira: mirando el panel de un supervisor, esos números serían
                   los de administración, así que no se pinta. */
                await sinEsperarDeMas(cargarPanelSupervisor(), profile._persona ? null : cargarUrgente(URGENTE_SUPERVISOR));
                mostrarPanel();
                return;
            }

            // Después de armar la lista y antes de pintarla: apaga para el
            // alumnado lo que está en mantenimiento, sin tocar lo del equipo
            // docente.
            const ciego = !esEquipoDocente() && profile.role === "alumno" && await alumnoCiego();
            textosDelEquipoDocente();
            if (ciego) {
                panelAdaptado = true;
                armarPanelAdaptado();
                /* En un párrafo propio, debajo del subtítulo: el subtítulo lo
                   reescribe después la racha del día (pintarSaludoAlumno). */
                let nota = document.getElementById("panel-adaptado-nota");
                if (!nota) {
                    nota = document.createElement("p");
                    nota.id = "panel-adaptado-nota";
                    nota.className = "text-brand-600 dark:text-brand-300 text-sm mt-1";
                    document.getElementById("panel-subtitulo").after(nota);
                }
                nota.textContent = profile._persona
                    ? "Su panel adaptado: está marcado como ciego, así que ve solo lo que se usa con lector de pantalla."
                    : "Tu panel adaptado: solo lo que se usa con lector de pantalla. Alt + Mayúscula + D dice dónde estás y Alt + Mayúscula + H, todos los atajos.";
            } else if (quierePanelPequenos()) {
                ordenarPanelDocente();
                armarPanelPequenos();
            } else {
                ordenarPanelDocente();
            }
            apagarEnMantenimiento();
            renderTiles();

            /* Mirando el panel de otra persona: sus tarjetas y «Tu semana» con
               SUS números, y nada de la clase en vivo ni del registro de
               clases — abrir una clase desde acá la abriría a nombre de quien
               mira, que no da clase. */
            if (profile._persona && tipoPersona() !== "alumno") {
                document.querySelector("#progreso-profe h2").textContent = "Su semana";
                document.getElementById("registro-clases").hidden = true;
                document.getElementById("progreso-profe").hidden = false;
                await sinEsperarDeMas(cargarPanelProfe());
                /* Si está dando clase ahora, se puede mirar en vivo
                   (sesion.html?observar=<id>, solo lectura). */
                const { data: abierta } = await sb.from("class_sessions").select("id")
                    .eq("created_by", profile._persona.id).is("ended_at", null).limit(1);
                if (abierta && abierta.length) {
                    const vivo = document.createElement("a");
                    vivo.id = "mirar-clase";
                    vivo.href = "sesion.html?observar=" + encodeURIComponent(profile._persona.id);
                    vivo.className = "block mt-2 font-semibold text-red-700 dark:text-red-300 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                    vivo.textContent = "🔴 Está dando clase ahora: mirar la clase en vivo";
                    document.getElementById("profe-clases").appendChild(vivo);
                }
                mostrarPanel();
                return;
            }
            // El equipo docente no pasa por mis_clases() —esos son SUS
            // profesores, no sus alumnos—, así que su sala se pide aparte.
            if (esEquipoDocente()) refrescarVideollamada();
            // Si el navegador renueva la suscripción de avisos por su cuenta,
            // se vuelve a guardar sola; si no, el aparato deja de recibir sin
            // que nadie se entere.
            if (window.Notificaciones) Notificaciones.atenderRenovaciones();
            // El aviso de partida asignada (js/juego-aviso.js) se autoarranca solo
            // en todas las páginas de la Academia — ver herramientas/academia-cabecera.py.
            /* Todo lo de abajo va A LA PAR y con tope (sinEsperarDeMas): son
               consultas independientes, y en serie —como estaban— una base
               lenta sumaba el tiempo de cada una antes de mostrar nada. Lo que
               llega después del tope se pinta igual, en su lugar. */
            /* Del panel de un estudiante que se mira no se pide nada de la
               clase en vivo: sería la de quien mira. */
            const partes = profile._persona ? [] : [refreshSessionStatus(), cargarSesiones()];

            /* Dos resúmenes distintos, no uno solo con los números del alumno
               para todo el mundo. Quien da clase veía acá SUS ejercicios 4×4
               (en cero, porque no es alumno) y su racha de días; lo que
               necesita al entrar es a quién hay que perseguir. Es la misma
               decisión de "una página, dos públicos" que ya toman
               informes.html, cobros.html y tareas.html.

               Y vale igual para quien administra, como todo lo que se hace
               para los profesores. */
            if (isTeacher || profile.is_admin) {
                document.getElementById("progreso-profe").hidden = false;
                partes.push(cargarPanelProfe());
                /* Sus avisos van en la campana, no en una tarjeta. Mirando a
                   otra persona («Ver como») no: serían los de quien mira. */
                if (!profile._persona) cargarCampanaDocente().catch((e) => console.error(e));
                pintarAvisoAlumnos().catch((e) => console.error(e));
                contarUsosDelPanel();
                if (!profile.is_admin && !profile._persona) cargarLadoAlumno().catch((e) => console.error(e));
            } else {
                /* En el panel adaptado (cuenta marcada como ciega) no va
                   «Hoy te toca» ni «Tus números»: la meta del día, la racha,
                   los repasos y los totales son un montón de texto que el
                   lector de pantalla lee antes de llegar a lo que se usa, y
                   quien no ve no los necesita. Ni se piden. Ver «El panel
                   adaptado no lleva "Hoy te toca"» en accesibilidad.md. */
                document.getElementById("progreso-alumno").hidden = panelAdaptado;
                document.getElementById("registro-clases").hidden = true;
                /* La racha se pide UNA vez y la promesa se reparte: la usan
                   el número de "Tu progreso" y el primer paso, que necesita
                   saber si ya resolvió algo. Dos llamadas serían dos veces la
                   misma consulta para pintar el mismo dato. */
                const rachaP = window.Logros.cargar(profile._persona ? profile._persona.id : undefined);
                /* Mirando el panel de un estudiante quedan fuera «Tus clases» y
                   «Hoy te toca»: la primera sale de las clases que puede leer
                   quien mira, y la segunda del progreso guardado en ESTE
                   aparato. Las dos dirían lo de quien mira, no lo suyo. */
                /* ¿Es de una academia con panel de taller? Se pregunta UNA vez y
                   la respuesta la usan la tarjeta del calendario y el saludo.
                   Mirando a otra persona no se pregunta: contestaría por quien
                   mira. Ver «El panel de taller» en docs/decisiones/paneles.md. */
                const tallerP = profile._persona ? Promise.resolve(false) : esPanelTaller();
                partes.push(pintarPanelTaller(tallerP));
                if (!profile._persona) partes.push(
                    Promise.resolve(ResumenClase.pintarUltimaClaseDelAlumno(sb, document.getElementById("ultima-clase"), profile.id)).finally(ajustarTusClases),
                    Promise.resolve(PuntosClase.pintarDelMesDelAlumno(sb, document.getElementById("puntos-mes"))).finally(ajustarTusClases),
                    Promise.resolve(window.Puntos && Puntos.montarTarjetaPanel(document.getElementById("puntos-ajedrez"), { sb, alumnoId: profile.id })).finally(ajustarTusClases),
                );
                /* La meta de tiempo de la semana que le puso su profe: con «Ver
                   como», la del estudiante que se mira (la RLS deja a su profe
                   y a quien administra). Ver js/meta-semanal.js. */
                if (window.MetaSemanal) partes.push(MetaSemanal.montarAlumno({ sb, alumnoId: alumnoDelPanel(), contenedor: document.getElementById("meta-semanal") }).catch(() => null));
                partes.push(
                    cargarPendientes(rachaP, tallerP),
                    cargarSeguirCurso(),
                    pintarSaludoAlumno(rachaP, tallerP),
                );
                if (!panelAdaptado) partes.push(loadEntrenoProgress(), loadTacticsRecord());
                /* «Hoy te toca» (diez scripts, ~200 KB) y «lo último que
                   hiciste» arrancan a la vez pero el panel NO los espera: se
                   pintan en su lugar cuando llegan. Metidos en la tanda de
                   arriba, el panel esperaba por ellos hasta el tope de 6 s, y
                   con una red lenta aparecía recién a los ~14 s. */
                /* Mirando el panel de un estudiante: «Hoy te toca», «Nuevo» y
                   sus favoritas salen de ESTE aparato, y «Tu próxima clase» y la
                   campana de la cuenta de quien mira (mi_proxima_clase, lo que
                   la RLS le da), así que no se pintan; «Lo que más usas» y los
                   avisos de Competir se piden con su id. */
                if (!panelAdaptado && !profile._persona) cargarHoyTeToca(rachaP).catch((e) => console.error(e));
                if (!profile._persona) cargarProximaClase();
                if (!panelAdaptado && !profile._persona) pintarFavoritas();
                if (!panelAdaptado) cargarLoQueMasUsas().catch((e) => console.error(e));
                avisosDeCompetir().catch((e) => console.error(e));
                avisoRetosEjercicios().catch((e) => console.error(e));
                if (!profile._persona) cargarCampana().catch((e) => console.error(e));
                if (!panelAdaptado && !profile._persona) marcarContenidoNuevo().catch((e) => console.error(e));
                marcarLoUltimo().catch((e) => console.error(e));
            }
            await sinEsperarDeMas(...partes);
            if (!profile._persona) subscribeSessions();
            mostrarPanel();
            montarRecorrido();
            // La profe de la academia (Pame, Karina) contesta lo que más preguntan (js/profe-ayuda.js): solo
            // a los alumnos de su academia, en su propio panel.
            if (window.ProfeAyuda) window.ProfeAyuda.montar(profile);
        }

        /* El recorrido del profesor nuevo (js/recorrido-profe.js): a quien da
           clase, en su propio panel, la primera vez. No a quien administra (su
           panel es otro) ni mirando el de otra persona. Con `?buscar=` llegó
           a buscar algo: no se le cruza nada delante. Ver «El recorrido del
           profesor nuevo» en docs/decisiones/paneles.md. */
        // Se mira al cargar: abrirBusquedaPedida() limpia la dirección antes.
        const LLEGO_BUSCANDO = new URLSearchParams(location.search).has("buscar");
        function montarRecorrido() {
            if (!window.RecorridoProfe || profile.role !== "profesor" || profile._persona) return;
            const otraVez = document.getElementById("recorrido-otra-vez");
            if (otraVez) {
                otraVez.hidden = false;
                otraVez.addEventListener("click", () => RecorridoProfe.abrir({ uid: profile.id }));
            }
            if (LLEGO_BUSCANDO) return;
            // Un respiro: el «?» del encabezado se destapa con su propia consulta.
            setTimeout(() => RecorridoProfe.abrir({ uid: profile.id, auto: true }), 700);
        }

        init().catch((e) => {
            /* Un error que nadie atajó a mitad de la carga dejaba la rueda
               girando para siempre, sin explicación ni salida. Si ya se
               alcanzó a armar el panel, se muestra con lo que haya; si no, se
               ofrece volver a intentar. Se vuelve a lanzar para que siga
               llegando a Sentry (js/errores.js escucha los rechazos sueltos). */
            if (profile) mostrarPanel();
            else avisarCargaLenta("No se pudo cargar tu panel.");
            throw e;
        });
    
/*! rev bfb5bbb0d2d82f9f */
