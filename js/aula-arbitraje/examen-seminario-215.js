/* El examen del 215.º Seminario en línea para norma de Árbitro FIDE (CCA),
   del 9 al 12 de enero de 2026, de las lectoras IA/FI/WIM Carolina Muñoz Solís
   (CRC) y IA/FI/OA Oscar Angulo Cubero (CRC), para contestarlo en el Aula de
   Arbitraje con la nota al entregar.

   Son las mismas 37 preguntas y los mismos 100 puntos del examen en papel
   (el PDF «examen en español con RESPUESTAS» de la carpeta del seminario).
   Cada pregunta abierta se partió en ítems que se corrigen solos, uno por
   cada punto de la rúbrica de las autoras: lo que la rúbrica premiaba («se
   pausa el reloj, se explica…: 1 punto») es lo que pregunta cada ítem, con
   distractores que tientan (la sanción equivocada, el artículo viejo, el
   error típico del árbitro), no opciones absurdas.

   Las posiciones son las de los diagramas del PDF, pasadas a FEN y
   comprobadas con chess.js por herramientas/verificar-aula-examen.js (que
   también rehace las cuentas de Elo, normas y desempates y repite las series
   que terminan en mate). Lo que se corrigió de la clave original va escrito
   en la explicación del ítem y en «El examen del seminario de árbitros»
   (docs/decisiones/juegos-y-torneos.md).

   Este archivo trae las respuestas: el worker lo entrega solo con la licencia
   del Aula (CODIGO_CON_LICENCIA en worker.js). */
(function (raiz) {
    "use strict";
    const OPC_RESULTADO = ["Ganan las blancas (1-0)", "Tablas (½-½)", "Ganan las negras (0-1)"];
    const OPC_RITMO = ["Relámpago (blitz)", "Rápida", "Estándar (clásica)"];
    const VF = ["Verdadero", "Falso"];

    const examen = {
        id: "seminario-215",
        titulo: "Examen del 215.º Seminario para norma de Árbitro FIDE",
        subtitulo: "Seminario en línea (CCA), del 9 al 12 de enero de 2026",
        autores: "Examen de las lectoras IA/FI/WIM Carolina Muñoz Solís (CRC), asistida por IA/FI/OA Oscar Angulo Cubero (CRC).",
        aprobar: 80,
        condiciones: [
            "Salvo que la pregunta diga otra cosa, todas las partidas se juegan con 90 minutos para cada jugador más 30 segundos por jugada, en tableros normales, sin tableros electrónicos ni cámaras.",
            "Cada pregunta tiene su puntaje, como en el examen en papel. Las preguntas largas se dividen en partes, y cada parte vale lo que valía ese punto en la corrección.",
            "Puedes cambiar tus respuestas hasta que entregues. Al entregar recibes la nota de inmediato, con la respuesta correcta y la explicación de cada parte.",
        ],
        preguntas: [
            {
                n: "P-1", puntos: 7, fen: "r2q1rk1/ppp2ppp/1bnpbn2/4p3/4P3/1BNPBN2/PPPQ1PPP/R3K2R w KQ - 0 10", pie: "Juegan las blancas.",
                enunciado: "En la posición del diagrama, considera los siguientes escenarios.",
                items: [
                    {
                        id: "p1-1a", tipo: "opcion", puntos: 1,
                        escenario: "Escenario 1. Las blancas se enrocan corto y, antes de que pulsen el reloj, las negras juegan 1…Cg4. Las blancas llaman al árbitro y reclaman jugada ilegal.",
                        texto: "¿Qué le explica el árbitro a las blancas?",
                        opciones: [
                            "Que 1…Cg4 es ilegal: las negras no pueden jugar hasta que las blancas pulsen el reloj.",
                            "Que las negras tienen la jugada desde que el enroque quedó hecho en el tablero, así que pueden jugar 1…Cg4 aunque el reloj no se haya pulsado.",
                            "Que el enroque no vale porque las blancas no pulsaron el reloj, y deben volver a hacerlo.",
                            "Que las negras deben retirar 1…Cg4 y esperar a que el reloj de las blancas se detenga.",
                        ],
                        correcta: 1,
                        explicacion: "Un jugador «tiene la jugada» cuando la jugada del rival quedó hecha en el tablero (art. 1.3). El enroque estaba completo, así que las negras podían responder. Pulsar el reloj completa la jugada para el tiempo (art. 6.2), pero no le quita el turno al rival.",
                    },
                    {
                        id: "p1-1b", tipo: "opcion", puntos: 1,
                        texto: "¿Cómo sigue la partida?",
                        opciones: [
                            "Sin sanción para nadie: la partida sigue con el turno de las blancas.",
                            "Se suman 2 minutos al reloj de las blancas y la partida sigue.",
                            "Se amonesta a las negras por jugar en el tiempo del rival y se retira 1…Cg4.",
                            "Se restablece la posición anterior a 1…Cg4 y las negras juegan otra vez cuando las blancas pulsen el reloj.",
                        ],
                        correcta: 0,
                        explicacion: "No hay jugada ilegal ni sanción. El árbitro pausa el reloj, explica y la partida sigue con el turno de las blancas.",
                    },
                    {
                        id: "p1-2a", tipo: "opcion", puntos: 1,
                        escenario: "Escenario 2. Las blancas toman el rey de e1, lo ponen en g1 y, antes de que pulsen el reloj, las negras responden 1…Cg4. Las blancas llaman al árbitro y reclaman jugada ilegal.",
                        texto: "¿Qué le explica el árbitro al jugador de las negras?",
                        opciones: [
                            "Que 1…Cg4 es una jugada ilegal y se sanciona con 2 minutos para las blancas.",
                            "Que podía jugar, porque el rey blanco ya estaba en g1.",
                            "Que las blancas todavía no terminaron su jugada (falta mover la torre del enroque), y que jugar en ese momento es molestar y distraer al rival.",
                            "Que el enroque de las blancas es ilegal porque movieron primero el rey.",
                        ],
                        correcta: 2,
                        explicacion: "El enroque se hace moviendo primero el rey y después la torre (art. 3.8.2): con el rey solo en g1, la jugada de las blancas no está hecha y las negras no tienen la jugada. Jugar así no es una jugada ilegal, pero sí molestar al rival (art. 11.5).",
                    },
                    {
                        id: "p1-2b", tipo: "opcion", puntos: 1,
                        texto: "¿Qué sanción corresponde?",
                        opciones: [
                            "Ninguna: fue un malentendido.",
                            "2 minutos más para las blancas, como en una jugada ilegal (art. 7.5.5).",
                            "Las negras pierden la partida.",
                            "Una sanción a las negras, por ejemplo una llamada de atención (art. 12.9).",
                        ],
                        correcta: 3,
                        explicacion: "El árbitro sanciona a las negras con una de las sanciones del art. 12.9 (por ejemplo, una llamada de atención). No es jugada ilegal, así que no corresponden los 2 minutos del art. 7.5.5.",
                    },
                    {
                        id: "p1-2c", tipo: "opcion", puntos: 1,
                        texto: "¿Cómo sigue la partida?",
                        opciones: [
                            "Las blancas terminan su jugada: deben completar el enroque corto (0-0).",
                            "Las blancas pueden hacer cualquier jugada de rey.",
                            "Queda 1…Cg4 en el tablero y juegan las blancas.",
                            "Las blancas pueden devolver el rey a e1 y mover otra pieza.",
                        ],
                        correcta: 0,
                        explicacion: "Las blancas llevaron el rey dos casillas hacia la torre: su jugada es el enroque corto y deben completarlo (pieza tocada, art. 4.3, y el enroque, art. 3.8.2).",
                    },
                    {
                        id: "p1-3a", tipo: "opcion", puntos: 1,
                        escenario: "Escenario 3. Las blancas toman el rey de e1, lo ponen en g1 y pulsan el reloj, sin mover la torre. Las negras llaman al árbitro y le explican que hubo una jugada ilegal.",
                        texto: "¿Qué decide el árbitro?",
                        opciones: [
                            "No es ilegal: el rey en g1 ya cuenta como enroque.",
                            "Es ilegal, pero sin sanción, porque las blancas solo olvidaron la torre.",
                            "Es una jugada ilegal: suma 2 minutos al reloj de las negras y advierte a las blancas que la segunda jugada ilegal pierde la partida.",
                            "Es ilegal y las blancas pierden de inmediato.",
                        ],
                        correcta: 2,
                        explicacion: "El enroque incompleto con el reloj pulsado es una jugada ilegal completada (art. 7.5.1). Es la primera: 2 minutos para el rival y la advertencia de que la segunda pierde (art. 7.5.5).",
                    },
                    {
                        id: "p1-3b", tipo: "opcion", puntos: 1,
                        texto: "¿Cómo sigue la partida?",
                        opciones: [
                            "Las blancas eligen otra jugada cualquiera.",
                            "Las blancas deben terminar la jugada: el enroque corto (0-0).",
                            "Las blancas deben jugar otra jugada de rey, pero ya no pueden enrocar.",
                            "Juegan las negras, con el rey blanco en g1 y la torre en h1.",
                        ],
                        correcta: 1,
                        explicacion: "Después de la jugada ilegal se restablece la posición y vale la pieza tocada (art. 7.5.1 con el 4.3): el rey fue llevado dos casillas hacia la torre, así que las blancas completan el enroque corto.",
                    },
                ],
            },
            {
                n: "P-2", puntos: 2, fen: "r1b1kbnr/pppp1ppp/5q2/8/3QP3/2N5/PPP2PPP/R1B1KB1R b KQkq - 1 6", pie: "Después de 6.Cc3: juegan las negras.",
                enunciado: "Las blancas jugaron 6.Cc3, olvidaron pulsar el reloj y se levantaron de la mesa (por ejemplo, para ir al baño). Al volver ven su reloj en marcha y, creyendo que las negras ya jugaron, juegan 7.Ae3 y pulsan el reloj. Las negras reclaman jugada ilegal.",
                items: [
                    {
                        id: "p2-a", tipo: "opcion", puntos: 1,
                        texto: "Según la corrección de las autoras, ¿qué le explica el árbitro a las negras?",
                        opciones: [
                            "Que 7.Ae3 es una jugada ilegal: se suman 2 minutos a las negras.",
                            "Que jugar en el turno del rival no es una jugada ilegal, pero sí molesta y distrae al rival.",
                            "Que no pasó nada: como el reloj de las blancas estaba en marcha, podían jugar.",
                            "Que las negras perdieron su turno por no haber jugado a tiempo.",
                        ],
                        correcta: 1,
                        explicacion: "La clave de las autoras: jugar en el turno del otro no se trata como jugada ilegal, sino como molestar al rival (art. 11.5).",
                    },
                    {
                        id: "p2-b", tipo: "opcion", puntos: 1,
                        texto: "¿Qué hace el árbitro después?",
                        opciones: [
                            "Deja 7.Ae3 en el tablero y la partida sigue con el turno de las negras.",
                            "Restablece la posición del diagrama, sin sanción, y juegan las blancas.",
                            "Declara perdida la partida de las blancas por jugar dos veces seguidas.",
                            "Sanciona a las blancas (por ejemplo, con una llamada de atención), restablece la posición del diagrama y la partida sigue con el turno de las negras.",
                        ],
                        correcta: 3,
                        explicacion: "Se sanciona a las blancas (art. 12.9), se vuelve a la posición del diagrama y juegan las negras, que eran las que tenían la jugada.",
                    },
                ],
            },
            {
                n: "P-3", puntos: 2,
                enunciado: "En una partida a 90 minutos más 30 segundos de incremento, después de 11 jugadas un jugador llama al árbitro y le dice que no está recibiendo el incremento después de cada jugada. Su rival tampoco lo recibe.",
                items: [
                    {
                        id: "p3-a", tipo: "opcion", puntos: 1,
                        texto: "¿Qué hace el árbitro?",
                        opciones: [
                            "Deja seguir la partida: los jugadores aceptaron el reloj al empezar.",
                            "Detiene el reloj, anota los tiempos que marca y revisa la configuración; si está mal, la corrige y suma el incremento de las jugadas ya hechas.",
                            "Corrige la configuración, pero sin sumar los incrementos que faltaron.",
                            "Reinicia el reloj con 90 minutos para cada uno.",
                        ],
                        correcta: 1,
                        explicacion: "Conviene anotar los tiempos antes de tocar el reloj. Si la configuración está mal, se corrige y se suma el incremento que correspondía a las jugadas hechas (art. 6.10).",
                    },
                    {
                        id: "p3-b", tipo: "opcion", puntos: 1,
                        texto: "¿Y si el árbitro revisa y la configuración está bien?",
                        opciones: [
                            "La partida sigue, y el árbitro decide si sanciona o no al jugador que reclamó.",
                            "Le suma 2 minutos al rival del que reclamó, como en un reclamo de tablas incorrecto.",
                            "Cambia el reloj por otro, aunque esté bien configurado.",
                            "Declara tablas porque el reloj no es confiable.",
                        ],
                        correcta: 0,
                        explicacion: "Si el reloj estaba bien, la partida continúa; queda a criterio del árbitro sancionar al que reclamó (art. 12.9).",
                    },
                ],
            },
            {
                n: "P-4", puntos: 3, fen: "r2q1rk1/pp2npbp/2npp1p1/2p5/4P1b1/2NPB1P1/PPPQNPBP/R4RK1 w - - 0 9", pie: "Juegan las blancas.",
                enunciado: "Las blancas toman el caballo de c3 y, por error, lo llevan a a5 como si fuera un alfil. Antes de pulsar el reloj lo devuelven a c3, juegan 9.Ae3-h6 y pulsan el reloj. Las negras reclaman la jugada ilegal 9.Cc3-a5.",
                items: [
                    {
                        id: "p4-a", tipo: "opcion", puntos: 1,
                        texto: "¿Se sanciona 9.Cc3-a5 como jugada ilegal?",
                        opciones: [
                            "Sí: 2 minutos para las negras, porque el caballo se soltó en a5.",
                            "Sí, y como movió dos piezas, las blancas pierden.",
                            "No: es un movimiento ilegal, pero no se sanciona como jugada ilegal porque las blancas no pulsaron el reloj con él.",
                            "No, porque las negras reclamaron después de que las blancas pulsaran el reloj.",
                        ],
                        correcta: 2,
                        explicacion: "Una jugada ilegal queda completada cuando el jugador pulsa el reloj (art. 7.5.1). Las blancas pulsaron después de 9.Ah6, no con el caballo en a5.",
                    },
                    {
                        id: "p4-b", tipo: "opcion", puntos: 1,
                        texto: "¿Vale 9.Ae3-h6?",
                        opciones: [
                            "Sí: es una jugada legal y el reloj se pulsó.",
                            "Sí, porque el caballo volvió a su casilla antes de pulsar el reloj.",
                            "No, porque el alfil no puede llegar a h6.",
                            "No: las blancas tocaron primero el caballo, así que están obligadas a mover el caballo.",
                        ],
                        correcta: 3,
                        explicacion: "Pieza tocada (art. 4.3): quien toca deliberadamente una pieza propia debe moverla si tiene alguna jugada legal, y el caballo de c3 la tiene.",
                    },
                    {
                        id: "p4-c", tipo: "opcion", puntos: 1,
                        texto: "¿Cómo sigue la partida?",
                        opciones: [
                            "Se restablece la posición del diagrama y juegan las blancas, que deben mover el caballo de c3.",
                            "Se restablece la posición del diagrama y las blancas mueven cualquier pieza.",
                            "Queda 9.Ah6 y juegan las negras.",
                            "Se restablece la posición, se suman 2 minutos a las negras y las blancas mueven el caballo.",
                        ],
                        correcta: 0,
                        explicacion: "Se vuelve a la posición del diagrama, sin los 2 minutos (no hubo jugada ilegal completada), y las blancas mueven el caballo.",
                    },
                ],
            },
            {
                n: "P-5", puntos: 3,
                enunciado: "En un abierto por sistema suizo, al terminar una ronda, el árbitro principal descubre que en tres partidas los jugadores jugaron con los colores contrarios a los que les tocaban.",
                items: [
                    {
                        id: "p5-a", tipo: "opcion", puntos: 1,
                        texto: "¿Qué pasa con los resultados de esas tres partidas?",
                        opciones: ["Se anulan y las partidas se vuelven a jugar.", "Se mantienen tal como se jugaron.", "Se anulan y se dan tablas.", "Quedan como incomparecencia de los dos jugadores."],
                        correcta: 1,
                        explicacion: "Los resultados no se tocan: las partidas se jugaron y terminaron.",
                    },
                    {
                        id: "p5-b", tipo: "opcion", puntos: 1,
                        texto: "¿Qué hace en el programa de pareo?",
                        opciones: [
                            "Nada: el pareo sigue con los colores que se asignaron.",
                            "Deja los colores asignados, pero les da la preferencia de color contraria en la próxima ronda.",
                            "Registra los colores con que realmente jugaron, para las rondas siguientes.",
                            "Retira a esos jugadores del torneo.",
                        ],
                        correcta: 2,
                        explicacion: "Para las rondas futuras cuenta el color con que se jugó de verdad: se cambia en el programa de pareo.",
                    },
                    {
                        id: "p5-c", tipo: "opcion", puntos: 1,
                        texto: "¿Qué conviene hacer para que no vuelva a pasar?",
                        opciones: [
                            "Sancionar a los seis jugadores.",
                            "Publicar el pareo sin colores.",
                            "Nada más: es responsabilidad de los jugadores.",
                            "Pedir a los árbitros de sector que revisen, al empezar cada ronda, que cada jugador esté sentado con su color.",
                        ],
                        correcta: 3,
                        explicacion: "Es recomendable que los árbitros de sector revisen que los jugadores estén bien sentados antes de empezar.",
                    },
                ],
            },
            {
                n: "P-6", puntos: 3, fen: "2kr4/pppr2pp/2n2pq1/8/1b1P4/4P1P1/PPNQ3P/1K2RR2 w - - 0 42", pie: "Juegan las blancas.",
                enunciado: "Las blancas juegan 42.Cxb4 y pulsan el reloj. Ningún árbitro había intervenido antes en la partida, pero tú lo viste.",
                items: [
                    {
                        id: "p6-a", tipo: "opcion", puntos: 1,
                        texto: "¿Es legal 42.Cxb4?",
                        opciones: [
                            "Sí: el caballo captura el alfil.",
                            "Sí, porque el rey blanco no está en jaque ahora.",
                            "No: el caballo no puede ir de c2 a b4.",
                            "No: el caballo de c2 está clavado; al moverlo, la dama negra de g6 da jaque al rey blanco de b1.",
                        ],
                        correcta: 3,
                        explicacion: "La dama negra de g6 apunta por la diagonal g6-b1, y el caballo de c2 la tapa: moverlo deja al rey blanco en jaque. (La clave original decía «la dama blanca en g6»; es la dama negra).",
                    },
                    {
                        id: "p6-b", tipo: "opcion", puntos: 1,
                        texto: "¿Qué haces?",
                        opciones: [
                            "No intervengo: solo el rival puede reclamar una jugada ilegal.",
                            "Detengo el reloj, explico que es una jugada ilegal, restablezco la posición y sumo 2 minutos a las negras.",
                            "Detengo el reloj y sumo 2 minutos a las blancas.",
                            "Detengo el reloj y declaro perdida la partida de las blancas.",
                        ],
                        correcta: 1,
                        explicacion: "El árbitro que ve una jugada ilegal completada interviene (art. 7.5.1): restablece la posición y, por ser la primera, suma 2 minutos al rival (art. 7.5.5).",
                    },
                    {
                        id: "p6-c", tipo: "opcion", puntos: 1,
                        texto: "¿Con qué jugada sigue la partida?",
                        opciones: [
                            "Con cualquier jugada de las blancas.",
                            "Con una jugada de caballo, la pieza que tocaron primero.",
                            "Con 42.Dxb4: las blancas tocaron el alfil de b4 y deben capturarlo, y el caballo no puede hacerlo.",
                            "Juegan las negras, porque las blancas ya usaron su turno.",
                        ],
                        correcta: 2,
                        explicacion: "Pieza tocada (art. 4.3.3): tocaron su caballo y el alfil rival. El caballo no puede capturar (está clavado y no tiene jugadas legales), así que deben capturar el alfil con otra pieza: la única es 42.Dxb4.",
                    },
                ],
            },
            {
                n: "P-7", puntos: 2,
                enunciado: "Ritmo de 40 jugadas en 120 minutos más 30 segundos por jugada desde la primera. En la jugada 25, las blancas tienen 3 minutos y las negras 54. Las blancas hacen su jugada 25 y no la anotan. Las negras hacen su jugada 25 y las blancas hacen de inmediato la 26. Las negras detienen el reloj y se quejan de que las blancas no anotan.",
                items: [
                    {
                        id: "p7-a", tipo: "opcion", puntos: 1,
                        texto: "¿Qué le dice el árbitro a las blancas?",
                        opciones: [
                            "Que con menos de 5 minutos ya no están obligadas a anotar.",
                            "Que deben anotar las dos jugadas de inmediato, la suya y la del rival, o pierden.",
                            "Que antes de responder deben anotar su propia jugada pendiente; la del rival la pueden anotar antes de su próxima jugada.",
                            "Que pierden la partida por no anotar.",
                        ],
                        correcta: 2,
                        explicacion: "Art. 8.1.2: hay que anotar la jugada propia antes de hacer otra; la del rival se puede anotar antes de la jugada siguiente. La excepción de los 5 minutos (art. 8.4) no vale cuando hay un incremento de 30 segundos o más.",
                    },
                    {
                        id: "p7-b", tipo: "opcion", puntos: 1,
                        texto: "¿Y después?",
                        opciones: [
                            "La partida sigue; si la conducta se repite, el árbitro puede aplicar otras sanciones.",
                            "Se suman 2 minutos a las negras de inmediato.",
                            "Se restablece la posición de la jugada 25.",
                            "La partida sigue y las blancas ya no tienen que anotar.",
                        ],
                        correcta: 0,
                        explicacion: "La partida continúa; si la falta se repite, el árbitro puede sancionar (art. 12.9).",
                    },
                ],
            },
            {
                n: "P-8", puntos: 2, fen: "8/P6k/6p1/4B2p/6NR/3B4/1PP5/1K6 w - - 0 1", pie: "Juegan las blancas.",
                enunciado: "Las blancas llevan el peón de a7 a a8 y tocan una dama, pero no la ponen en el tablero porque se dan cuenta de que ahogaría al rey negro. Toman un caballo, cambian el peón de a8 por el caballo y pulsan el reloj.",
                items: [
                    {
                        id: "p8-a", tipo: "opcion", puntos: 1,
                        texto: "¿Vale la coronación en caballo?",
                        opciones: [
                            "No: al tocar la dama, deben coronar en dama.",
                            "No: deben coronar en dama y se suman 2 minutos a las negras.",
                            "Sí: es válida y el árbitro no interviene.",
                            "Sí, pero se amonesta a las blancas por cambiar de idea.",
                        ],
                        correcta: 2,
                        explicacion: "La coronación en caballo es válida y el árbitro no tiene nada que hacer.",
                    },
                    {
                        id: "p8-b", tipo: "opcion", puntos: 1,
                        texto: "¿Por qué?",
                        opciones: [
                            "Porque la elección de la pieza solo queda fija cuando la pieza nueva toca la casilla de coronación.",
                            "Porque coronar en dama ahogaría, y eso no se permite.",
                            "Porque la pieza se elige al pulsar el reloj.",
                            "Porque las negras no reclamaron.",
                        ],
                        correcta: 0,
                        explicacion: "Art. 4.6: la elección no es definitiva hasta que la pieza elegida toca la casilla de coronación. Tocar la dama fuera del tablero no obliga. (Con 1.a8=D, el peón de g6 queda clavado por el alfil de d3 y el rey negro no tiene casillas: sí sería ahogado).",
                    },
                ],
            },
            {
                n: "P-9", puntos: 2,
                enunciado: "Las negras hacen su jugada y, antes de pulsar el reloj, desplazan varias piezas; algunas caen al suelo. Como les quedan 3 segundos, pulsan el reloj sin reponer la posición. Tú, el árbitro, estás presente.",
                items: [
                    {
                        id: "p9-a", tipo: "opcion", puntos: 1,
                        texto: "¿Qué haces?",
                        opciones: [
                            "Nada: las negras ya pulsaron el reloj.",
                            "Repongo yo mismo las piezas, sin tocar los relojes.",
                            "Intervengo: el jugador debe reponer las piezas en su propio tiempo, y puedo sancionarlo.",
                            "Declaro perdida la partida de las negras.",
                        ],
                        correcta: 2,
                        explicacion: "Quien desplaza piezas debe reponerlas en su propio tiempo (art. 7.4), y el árbitro puede sancionarlo (art. 12.9).",
                    },
                    {
                        id: "p9-b", tipo: "opcion", puntos: 1,
                        texto: "Si para reponer las piezas hace falta ayuda, ¿qué se puede hacer?",
                        opciones: [
                            "Nada: tiene que arreglárselas en su tiempo.",
                            "Detener el reloj y llamar al árbitro, que decide cómo quedan los relojes.",
                            "Pedir que el rival las reponga en su tiempo.",
                            "Pedir tablas por la situación.",
                        ],
                        correcta: 1,
                        explicacion: "Se puede detener el reloj para pedir la ayuda del árbitro, que decide el tiempo de los relojes.",
                    },
                ],
            },
            {
                n: "P-10", puntos: 2, fen: "5r1k/7p/4P3/1Rq1p3/2P1P2P/p1Q5/K7/8 b - - 0 1", pie: "Juegan las negras.",
                enunciado: "Partida de ritmo clásico. Las negras juegan 1…Tf1. Sin pulsar el reloj, vuelven a tocar la torre, la llevan a f2 (1…Tf2+) y pulsan. Las blancas no reclaman y juegan enseguida 2.Ra1. El árbitro está presente.",
                items: [
                    {
                        id: "p10-a", tipo: "opcion", puntos: 1,
                        texto: "¿Qué jugada de las negras vale?",
                        opciones: [
                            "1…Tf2+: la que se completó al pulsar el reloj.",
                            "1…Tf1: la jugada quedó hecha al soltar la torre en f1.",
                            "Ninguna: hay que repetir la jugada.",
                            "1…Tf2+, porque las blancas no reclamaron.",
                        ],
                        correcta: 1,
                        explicacion: "Art. 4.7: cuando se soltó una pieza en una casilla con una jugada legal, ya no se puede llevar a otra. La jugada es 1…Tf1.",
                    },
                    {
                        id: "p10-b", tipo: "opcion", puntos: 1,
                        texto: "¿Cómo sigue la partida?",
                        opciones: [
                            "Sigue desde 2.Ra1, porque las blancas lo aceptaron.",
                            "Se restablece la posición después de 1…Tf1 y se suman 2 minutos a las blancas.",
                            "Se restablece la posición del diagrama y las negras juegan otra vez.",
                            "El árbitro restablece la posición después de 1…Tf1, ajusta los relojes y juegan las blancas.",
                        ],
                        correcta: 3,
                        explicacion: "Se vuelve a la posición después de 1…Tf1, se ajustan los relojes y juegan las blancas.",
                    },
                ],
            },
            {
                n: "P-11", puntos: 4, fen: "4k3/8/7p/2KQ3P/1B6/8/8/8 w - - 0 50", pie: "Juegan las blancas.",
                enunciado: "En la posición del diagrama, considera los dos escenarios.",
                items: [
                    {
                        id: "p11-a1", tipo: "opcion", puntos: 1,
                        escenario: "Escenario a. Ritmo de 90 minutos para 40 jugadas y 30 minutos para el resto, con 30 segundos por jugada desde la primera. Las blancas juegan 50.Rc6 y pulsan el reloj. Enseguida, las negras dicen que abandonan. El árbitro estaba presente.",
                        texto: "¿Vale el abandono?",
                        opciones: [
                            "Sí: el abandono termina la partida.",
                            "No: 50.Rc6 ahoga al rey negro; la partida terminó con esa jugada y el abandono llegó tarde.",
                            "Sí, porque las negras no tienen jugadas buenas.",
                            "No: un abandono solo vale firmado en la planilla.",
                        ],
                        correcta: 1,
                        explicacion: "Después de 50.Rc6 el rey negro no tiene casillas y el peón de h6 está bloqueado: ahogado. El ahogado termina la partida en ese instante (art. 5.2.1).",
                    },
                    {
                        id: "p11-a2", tipo: "opcion", puntos: 1,
                        texto: "¿Cuál es el resultado?",
                        opciones: OPC_RESULTADO, correcta: 1,
                        explicacion: "Tablas por ahogado.",
                    },
                    {
                        id: "p11-b1", tipo: "opcion", puntos: 1,
                        escenario: "Escenario b. Ritmo de 5 minutos con 2 segundos por jugada desde la primera. Las blancas juegan 50.Rc6 y pulsan. La partida sigue 50…Rf7, y las blancas contestan enseguida 51.De5 Rg8 52.De6+ Rg7. Se les acaba el tiempo a las blancas y las negras reclaman la caída de bandera. El árbitro estaba presente.",
                        texto: "¿Qué efecto tienen 50…Rf7 y las jugadas que siguieron?",
                        opciones: [
                            "Ninguno: 50.Rc6 ahogó al rey negro y eso terminó la partida en ese instante; lo que se jugó después no cuenta.",
                            "Las blancas convalidaron la jugada ilegal 50…Rf7 al responder 51.De5, así que la partida siguió de forma válida.",
                            "50…Rf7 es la primera ilegal de las negras: 1 minuto para las blancas y se sigue.",
                            "50…Rf7 es ilegal y en relámpago la primera ilegal pierde.",
                        ],
                        correcta: 0,
                        explicacion: "El ahogado termina la partida en ese instante (art. 5.2.1), igual en relámpago que en estándar. Las jugadas que se hicieron después no existen para el resultado. (La clave original daba ganadas a las negras porque las blancas convalidaron 50…Rf7; se corrigió: la partida ya había terminado).",
                    },
                    {
                        id: "p11-b2", tipo: "opcion", puntos: 1,
                        texto: "¿Cuál es el resultado?",
                        opciones: OPC_RESULTADO, correcta: 1,
                        explicacion: "Tablas: la partida terminó ahogada con 50.Rc6, antes de la caída de bandera.",
                    },
                ],
            },
            {
                n: "P-12", puntos: 2, fen: "bkq4r/3p1p1p/P2Pn1p1/N3p3/5P2/4Q1P1/2P3BP/3R2K1 w - - 0 1", pie: "Juegan las blancas.",
                enunciado: "Las blancas tocan el peón de a6 con la intención de moverlo y, antes de hacer la jugada, se les termina el tiempo. El árbitro está presente. Las negras reclaman que ganaron la partida.",
                items: [
                    {
                        id: "p12-a", tipo: "opcion", puntos: 1,
                        texto: "¿Qué decide el árbitro?",
                        opciones: [
                            "Ganan las negras (0-1) por tiempo.",
                            "Ganan las blancas, porque tocaron el peón antes de que cayera la bandera.",
                            "La partida sigue: las blancas deben jugar el peón.",
                            "Tablas (½-½).",
                        ],
                        correcta: 3,
                        explicacion: "La partida es tablas, según la clave de las autoras.",
                    },
                    {
                        id: "p12-b", tipo: "opcion", puntos: 1,
                        texto: "¿Por qué?",
                        opciones: [
                            "Porque las blancas estaban obligadas a jugar 1.a7, que es mate; desde ahí las negras no pueden dar mate con ninguna serie de jugadas legales.",
                            "Porque las negras no reclamaron antes de que cayera la bandera.",
                            "Porque las blancas tienen más material.",
                            "Porque tocar una pieza detiene el reloj.",
                        ],
                        correcta: 0,
                        explicacion: "El peón tocado solo puede ir a a7, y 1.a7 es mate (el rey negro no puede tomar en a7 por la dama de e3, b7 lo cubren el caballo y el alfil, y c7 el peón de d6). Con esa obligación, las negras no pueden dar mate con ninguna serie legal (art. 6.9).",
                    },
                ],
            },
            {
                n: "P-13", puntos: 1,
                enunciado: "Sobre los desempates de un torneo, marca la afirmación correcta.",
                items: [
                    {
                        id: "p13", tipo: "opcion", puntos: 1, texto: "¿Cuál es correcta?",
                        opciones: [
                            "El árbitro principal puede cambiarlos al final del torneo si considera que «es más justo».",
                            "Pueden modificarse durante el torneo si todos los jugadores empatados están de acuerdo.",
                            "Deben estar establecidos y anunciados antes del inicio del torneo; no deben modificarse durante el evento.",
                            "Solo se fijan después de la última ronda, cuando se conocen los empates.",
                        ],
                        correcta: 2,
                        explicacion: "Los desempates se fijan y se anuncian antes de empezar, y no se cambian durante el torneo (Reglamento de desempates C.07).",
                    },
                ],
            },
            {
                n: "P-14", puntos: 5, fen: "2b5/6k1/4p1p1/1p1pP1Pp/1P1P3P/4K3/1P6/8 w - h6 0 2", pie: "Las negras acaban de jugar 1…h7-h5: juegan las blancas.",
                enunciado: "En la posición del diagrama, considera los siguientes escenarios.",
                items: [
                    {
                        id: "p14-1a", tipo: "opcion", puntos: 1,
                        escenario: "Escenario 1. Las negras ya habían hecho una jugada ilegal antes. Acaban de jugar 1…h7-h5: movieron con la mano derecha y pulsaron el reloj con la izquierda. Las blancas reclaman jugada ilegal.",
                        texto: "¿Es una jugada ilegal?",
                        opciones: [
                            "Sí, y como es la segunda, las negras pierden.",
                            "No: mover con una mano y pulsar el reloj con la otra se sanciona (por ejemplo, con una llamada de atención), pero no es una jugada ilegal.",
                            "Sí: 2 minutos para las blancas.",
                            "No, y no merece ninguna sanción.",
                        ],
                        correcta: 1,
                        explicacion: "Pulsar el reloj con la misma mano con que se movió es una obligación del art. 6.2, y su falta se sanciona por el art. 12.9, no como jugada ilegal. Distinto es usar las dos manos para hacer una sola jugada (art. 7.5.4), que sí se sanciona como ilegal.",
                    },
                    {
                        id: "p14-1b", tipo: "opcion", puntos: 1,
                        texto: "¿Cómo sigue la partida?",
                        opciones: ["Las negras pierden.", "Se restablece la posición anterior y juegan las negras.", "La partida sigue y juegan las blancas.", "Se suman 2 minutos a las blancas y juegan las blancas."],
                        correcta: 2,
                        explicacion: "La jugada vale; la partida continúa con el turno de las blancas.",
                    },
                    {
                        id: "p14-2a", tipo: "opcion", puntos: 1,
                        escenario: "Escenario 2. Después de 1…h7-h5, las blancas reclaman tablas por posición muerta.",
                        texto: "¿Qué hace el árbitro?",
                        opciones: [
                            "Declara tablas de inmediato: los peones están bloqueados.",
                            "Rechaza el reclamo: hay peones en el tablero.",
                            "Le pide a las blancas que hagan su próxima jugada: si no es 2.gxh6 (captura al paso), declara tablas; si es 2.gxh6, la partida sigue.",
                            "Rechaza el reclamo y suma 2 minutos a las negras.",
                        ],
                        correcta: 2,
                        explicacion: "Mientras exista la captura al paso, la posición no es muerta. Si las blancas juegan otra cosa, se pierde para siempre y la posición queda muerta.",
                    },
                    {
                        id: "p14-2b", tipo: "opcion", puntos: 1,
                        texto: "¿Por qué la posición todavía no es muerta?",
                        opciones: [
                            "Porque las negras tienen un alfil.",
                            "Porque las blancas tienen más peones.",
                            "Porque el rey blanco puede entrar por f4.",
                            "Porque las blancas pueden capturar al paso en h6, y esa captura abre el juego.",
                        ],
                        correcta: 3,
                        explicacion: "La única razón para seguir jugando es la captura 2.gxh6 al paso, que rompe el bloqueo.",
                    },
                    {
                        id: "p14-3", tipo: "opcion", puntos: 1,
                        escenario: "Escenario 3. El árbitro sigue mirando la partida. Las blancas juegan 2.b2-b3.",
                        texto: "¿Qué decide el árbitro?",
                        opciones: [
                            "Deja seguir: las blancas todavía pueden mover el rey.",
                            "Declara tablas: ahora sí se llegó a una posición muerta.",
                            "Deja seguir hasta que algún jugador reclame.",
                            "Declara tablas solo si se repite la posición tres veces.",
                        ],
                        correcta: 1,
                        explicacion: "Sin la captura al paso, ningún bando puede dar mate con ninguna serie de jugadas legales: posición muerta, que termina la partida de inmediato (art. 5.2.2). Comprobado recorriendo todas las posiciones alcanzables.",
                    },
                ],
            },
            {
                n: "P-15", puntos: 2, fen: "8/1b2q2k/p5pp/8/2PP2P1/2Q2N1P/1P2r3/5RK1 b - - 0 1", pie: "Juegan las negras.",
                enunciado: "Partida relámpago (blitz). El árbitro ve que el tiempo de las blancas se terminó. Los jugadores no se dan cuenta y, cuando el árbitro va a intervenir, las negras juegan 1…a6-a4. Las blancas señalan la jugada ilegal (la primera de las negras) y las negras reclaman que ya ganaron por tiempo.",
                items: [
                    {
                        id: "p15-a", tipo: "opcion", puntos: 1,
                        texto: "¿Cuál es el resultado?",
                        opciones: ["Ganan las blancas, por la jugada ilegal.", "Tablas.", "Se suma 1 minuto a las blancas y se sigue.", "Ganan las negras (0-1) por caída de bandera."],
                        correcta: 3,
                        explicacion: "Ganan las negras por caída de bandera.",
                    },
                    {
                        id: "p15-b", tipo: "opcion", puntos: 1,
                        texto: "¿Por qué?",
                        opciones: [
                            "Porque la bandera de las blancas cayó antes de la jugada ilegal: el árbitro ya la había visto, y la bandera cuenta como caída cuando el árbitro lo observa (art. 6.8).",
                            "Porque en relámpago las jugadas ilegales no se sancionan.",
                            "Porque las blancas no detuvieron el reloj.",
                            "Porque las negras tienen más material.",
                        ],
                        correcta: 0,
                        explicacion: "El árbitro vio la bandera caída y estaba por declararlo antes de 1…a6-a4 (una jugada ilegal: el peón ya no puede avanzar dos casillas). La caída es anterior a la ilegal, y las negras tienen material de sobra para dar mate.",
                    },
                ],
            },
            {
                n: "P-16", puntos: 2, fen: "7r/pp1bkpp1/8/2n1B1Pp/7P/5P2/PP6/R3K2R w KQ - 0 41", pie: "La posición después de 40…Ce6-c5.",
                enunciado: "Ritmo de 90 minutos para 40 jugadas y 30 minutos para el resto, con 30 segundos por jugada desde la primera. Las negras hicieron su jugada 40…Ce6-c5, pero antes de que pudieran pulsar el reloj cayó su bandera. El árbitro estaba presente.",
                items: [
                    {
                        id: "p16-a", tipo: "opcion", puntos: 1,
                        texto: "¿Cuál es el resultado?",
                        opciones: [
                            "Sigue la partida: las negras ya habían movido y llegaron al control.",
                            "Ganan las blancas (1-0): tienen material para dar mate.",
                            "Tablas.",
                            "Sigue la partida, con 30 minutos más para cada uno.",
                        ],
                        correcta: 1,
                        explicacion: "Pierden las negras por tiempo, porque las blancas pueden dar mate (art. 6.9). Si no pudieran, serían tablas.",
                    },
                    {
                        id: "p16-b", tipo: "opcion", puntos: 1,
                        texto: "¿Por qué?",
                        opciones: [
                            "Porque el árbitro no puede ver la bandera.",
                            "Porque la jugada 40 no cuenta para el control.",
                            "Porque la jugada 40 se completa al pulsar el reloj, y las negras debían completarla antes de que se acabara su tiempo.",
                            "Porque las blancas lo reclamaron.",
                        ],
                        correcta: 2,
                        explicacion: "Para el control cuenta la jugada completada, y se completa al pulsar el reloj (art. 6.2).",
                    },
                ],
            },
            {
                n: "P-17", puntos: 5, fen: "rn3rk1/5p2/2p5/p5pQ/Pp1qn1P1/7P/BP1p2K1/2N1RR2 b - - 0 35", pie: "Juegan las negras.",
                enunciado: "En la posición del diagrama, considera los dos escenarios.",
                items: [
                    {
                        id: "p17-a1", tipo: "opcion", puntos: 1,
                        escenario: "Escenario A. Ritmo de 90 minutos para toda la partida, con 30 segundos por jugada desde la primera. Las negras toman con la mano derecha la torre de e1 y con la izquierda el peón de d2, juegan 35…dxe1 y pulsan el reloj sin cambiar el peón por otra pieza. El árbitro estaba presente, mirando la partida.",
                        texto: "¿Qué sanciona el árbitro?",
                        opciones: [
                            "Dos jugadas ilegales (dejar el peón sin coronar y usar las dos manos): las negras pierden.",
                            "Nada: las blancas tienen que reclamar.",
                            "Una sola jugada ilegal, aunque hubo dos faltas (dejar el peón sin coronar y usar las dos manos).",
                            "Solo una amonestación por usar las dos manos.",
                        ],
                        correcta: 2,
                        explicacion: "Las dos faltas son de la misma jugada: se sanciona una sola jugada ilegal (arts. 7.5.2 y 7.5.4).",
                    },
                    {
                        id: "p17-a2", tipo: "opcion", puntos: 1,
                        texto: "¿Qué pasa con el peón de e1?",
                        opciones: ["Las negras eligen la pieza.", "Se cambia por una dama negra.", "Se vuelve a la posición anterior y las negras juegan otra cosa.", "Queda como peón en e1."],
                        correcta: 1,
                        explicacion: "Un peón que llegó a la última fila y se pulsó el reloj sin cambiarlo se reemplaza por una dama de su color (art. 7.5.2).",
                    },
                    {
                        id: "p17-a3", tipo: "opcion", puntos: 1,
                        texto: "¿Y los relojes?",
                        opciones: [
                            "Se suman 2 minutos a las blancas y la partida sigue con el turno de las blancas.",
                            "Se suman 4 minutos a las blancas.",
                            "Se suman 2 minutos a las negras.",
                            "No hay sanción de tiempo.",
                        ],
                        correcta: 0,
                        explicacion: "Primera jugada ilegal: 2 minutos para el rival (art. 7.5.5). Juegan las blancas.",
                    },
                    {
                        id: "p17-b1", tipo: "opcion", puntos: 1,
                        escenario: "Escenario B. La partida sigue cinco jugadas más. Los dos jugadores están apurados de tiempo. Las negras pulsan el reloj sin hacer ninguna jugada; enseguida las blancas hacen su jugada y pulsan. El árbitro está presente, mirando.",
                        texto: "¿Qué pasa con las negras?",
                        opciones: [
                            "Nada, porque las blancas ya jugaron.",
                            "Se suman 2 minutos a las blancas y la partida sigue.",
                            "Se les quita 1 minuto.",
                            "Pierden: pulsar el reloj sin mover se sanciona como jugada ilegal, y es la segunda.",
                        ],
                        correcta: 3,
                        explicacion: "Pulsar el reloj sin hacer una jugada se sanciona como jugada ilegal (art. 7.5.3). Es la segunda de las negras: pierden (art. 7.5.5).",
                    },
                    {
                        id: "p17-b2", tipo: "opcion", puntos: 1,
                        texto: "¿Cuál es el resultado?",
                        opciones: OPC_RESULTADO, correcta: 0,
                        explicacion: "Ganan las blancas, que tienen material para dar mate.",
                    },
                ],
            },
            {
                n: "P-18", puntos: 4, fen: "2r1kb1r/np2pppp/1n6/1q2Nb2/5B2/1BPp4/PP3PPP/R2Q1RK1 w k - 0 15", pie: "Juegan las blancas. Las negras conservan el derecho a enrocar corto.",
                enunciado: "Ritmo de 90 minutos para 40 jugadas y 30 para el resto, con 30 segundos por jugada desde la primera. Desde la posición del diagrama se jugó 15.Axf7+ Rd8 16.Ab3 Re8 17.Af7+ Rd8 18.Ab3 Re8 19.Af7+. Entonces las negras detienen los relojes, llaman al árbitro y reclaman tablas porque 19.Af7+ produjo la triple repetición de la posición.",
                items: [
                    {
                        id: "p18-1a", tipo: "opcion", puntos: 1,
                        texto: "Si no hay ninguna regla que limite las tablas, ¿qué hace primero el árbitro?",
                        opciones: [
                            "Declara tablas, porque las negras lo reclamaron.",
                            "Le dice a las blancas que el reclamo también es una oferta de tablas y les pregunta si la aceptan.",
                            "Revisa las planillas sin decirles nada a las blancas.",
                            "Rechaza el reclamo porque las negras no tienen el turno.",
                        ],
                        correcta: 1,
                        explicacion: "Un reclamo de tablas es también una oferta de tablas (art. 9.1.2.3). Si las blancas aceptan, la partida termina ahí.",
                    },
                    {
                        id: "p18-1b", tipo: "opcion", puntos: 1,
                        texto: "Si las blancas no aceptan, ¿cómo sigue?",
                        opciones: [
                            "Si el reclamo no procede, se suman 2 minutos a las negras.",
                            "Si el reclamo no procede, las negras pierden.",
                            "El árbitro revisa el reclamo con los dos jugadores (por ejemplo, en un tablero aparte): si procede, tablas; si no, suma 2 minutos a las blancas y la partida sigue.",
                            "Si el reclamo no procede, la partida sigue sin cambiar los relojes.",
                        ],
                        correcta: 2,
                        explicacion: "Si el reclamo es incorrecto, se suman 2 minutos al reloj del rival (art. 9.5.3) y la partida continúa.",
                    },
                    {
                        id: "p18-2", tipo: "opcion", puntos: 1,
                        texto: "¿Es correcto el reclamo?",
                        opciones: [
                            "Sí: la misma posición aparece después de 15, 17 y 19.",
                            "No: las posiciones con jaque no cuentan para la repetición.",
                            "No: la posición después de 19.Af7+ se dio solo dos veces, porque después de 15.Axf7+ las negras todavía tenían el derecho a enrocar.",
                            "Sí, porque las blancas repitieron jugadas a propósito.",
                        ],
                        correcta: 2,
                        explicacion: "Dos posiciones son la misma solo si las jugadas posibles son las mismas, incluido el derecho a enrocar (art. 9.2.3). Después de 15.Axf7+ las negras aún podían enrocar corto más adelante; lo perdieron con 15…Rd8. Las posiciones de 17 y 19 son iguales entre sí, pero distintas de la de 15: van dos.",
                    },
                    {
                        id: "p18-3", tipo: "opcion", puntos: 1,
                        texto: "¿Y si quien reclama la triple repetición es el jugador de las blancas, que no tiene el turno?",
                        opciones: [
                            "Lo revisa igual, porque la repetición ya se produjo.",
                            "Lo acepta como oferta de tablas y las negras no pueden rechazarla.",
                            "Suma 2 minutos a las negras sin revisar nada.",
                            "Lo rechaza: solo se puede reclamar en el propio turno.",
                        ],
                        correcta: 3,
                        explicacion: "La repetición se reclama teniendo la jugada (art. 9.2.1). Las blancas ya jugaron 19.Af7+: no es su turno.",
                    },
                ],
            },
            {
                n: "P-19", puntos: 2, fen: "rn1q1r2/pp2k3/2p1p2p/8/3PBbQP/2P5/PP3P2/R1B1K2R b KQ - 0 18", pie: "Juegan las negras.",
                enunciado: "Las negras juegan 18…Axc1. Las blancas retiran del tablero el alfil negro de c1, juegan 19.0-0-0 «capturando» el alfil y pulsan el reloj.",
                items: [
                    {
                        id: "p19-a", tipo: "opcion", puntos: 1,
                        texto: "¿Qué haces como árbitro?",
                        opciones: [
                            "Nada: el enroque largo es legal si la casilla c1 quedó libre.",
                            "Es una jugada ilegal (no se puede enrocar capturando): restablezco la posición anterior a 19.0-0-0 y sumo 2 minutos a las negras.",
                            "Es ilegal y las blancas pierden.",
                            "Es ilegal, pero sin sanción, porque el alfil ya estaba fuera del tablero.",
                        ],
                        correcta: 1,
                        explicacion: "El enroque no puede capturar: 19.0-0-0 es una jugada ilegal (art. 3.8.2). Se restablece la posición y se suman 2 minutos a las negras (art. 7.5.5).",
                    },
                    {
                        id: "p19-b", tipo: "opcion", puntos: 1,
                        texto: "¿Qué jugada deben hacer las blancas?",
                        opciones: [
                            "Cualquier jugada legal.",
                            "El enroque corto, porque tocaron el rey.",
                            "Deben capturar el alfil de c1, porque fue la primera pieza que tocaron.",
                            "Deben enrocar largo después de capturar.",
                        ],
                        correcta: 2,
                        explicacion: "Tocaron primero el alfil rival de c1: deben capturarlo si se puede (art. 4.3.2), y se puede, con 19.Txc1.",
                    },
                ],
            },
            {
                n: "P-20", puntos: 2,
                enunciado: "Las blancas juegan 1.Th6 y se les termina el tiempo. Indica el resultado en cada una de las cuatro posiciones (los diagramas son después de 1.Th6).",
                items: [
                    {
                        id: "p20-a", tipo: "opcion", puntos: 0.5, fen: "8/8/2k4R/Q2p4/3K4/8/8/8 b - - 0 1", pie: "Posición A.",
                        texto: "Posición A: ¿resultado?", opciones: OPC_RESULTADO, correcta: 2,
                        explicacion: "1.Th6+ es jaque, no mate. Las negras tienen un peón: existe una serie de jugadas legales que termina en mate, así que ganan por tiempo (art. 6.9).",
                        mate: { bando: "b", serie: "1...Rb7 2.Tc6 Rxc6 3.Db6+ Rxb6 4.Rc3 Rb5 5.Rb2 Rb4 6.Ra1 Rb3 7.Rb1 d4 8.Ra1 d3 9.Rb1 d2 10.Ra1 d1=D#" },
                    },
                    {
                        id: "p20-b", tipo: "opcion", puntos: 0.5, fen: "2K5/8/2kp3R/Q7/8/8/8/8 b - - 0 1", pie: "Posición B.",
                        texto: "Posición B: ¿resultado?", opciones: OPC_RESULTADO, correcta: 1,
                        explicacion: "1.Th6 ahoga: el peón de d6 está clavado por la torre y el rey negro no tiene casillas. El ahogado termina la partida antes de que cuente el tiempo: tablas (art. 5.2.1).",
                    },
                    {
                        id: "p20-c", tipo: "opcion", puntos: 0.5, fen: "8/8/2k4R/Q7/3K4/8/8/8 b - - 0 1", pie: "Posición C.",
                        texto: "Posición C: ¿resultado?", opciones: OPC_RESULTADO, correcta: 1,
                        explicacion: "Las negras tienen el rey solo: no pueden dar mate con ninguna serie de jugadas legales. La caída de bandera da tablas (art. 6.9).",
                        sinMate: "b",
                    },
                    {
                        id: "p20-d", tipo: "opcion", puntos: 0.5, fen: "2K5/8/2k4R/Q2p4/8/8/8/8 b - - 0 1", pie: "Posición D.",
                        texto: "Posición D: ¿resultado?", opciones: OPC_RESULTADO, correcta: 0,
                        explicacion: "1.Th6 es mate: la partida terminó con el mate, antes de que contara el tiempo (art. 5.1.1).",
                    },
                ],
            },
            {
                n: "P-21", puntos: 2,
                enunciado: "Eres el árbitro principal del Torneo de Candidatas, un todos contra todos de 8 jugadoras. Tres de ellas son de la India, y hay que sortear de modo que se enfrenten entre sí en las primeras rondas.",
                items: [
                    {
                        id: "p21-a", tipo: "opcion", puntos: 1, texto: "¿Con qué se limita el sorteo?",
                        opciones: ["Con las tablas Berger, sin ninguna restricción.", "Con el sistema suizo holandés.", "Con un sorteo libre y después se cambian los números a mano.", "Con las tablas Varma."],
                        correcta: 3,
                        explicacion: "Las tablas Varma (Reglamento C.05, anexo) agrupan los números para que las jugadoras de una misma federación se enfrenten al principio.",
                    },
                    {
                        id: "p21-b", tipo: "opcion", puntos: 1, texto: "Según la corrección de las autoras, ¿cómo se decide el orden en que las jugadoras de la India eligen su sobre?",
                        opciones: ["Por Elo, de mayor a menor.", "Por orden alfabético de sus nombres.", "Por sorteo entre ellas.", "Las elige el árbitro principal."],
                        correcta: 1,
                        explicacion: "La clave de las autoras: por el orden alfabético de sus nombres.",
                    },
                ],
            },
            {
                n: "P-22", puntos: 2,
                enunciado: "En la quinta ronda de un torneo por equipos, antes de que empiece la partida, un capitán le grita y ofende a un jugador del equipo contrario. El árbitro está presente.",
                items: [
                    {
                        id: "p22-a", tipo: "opcion", puntos: 1, texto: "¿Qué hace el árbitro con el capitán?",
                        opciones: [
                            "Le da una advertencia verbal y lo deja quedarse.",
                            "Lo retira de la sala de juego por alterar el orden, e informa al árbitro principal para que valore con el organizador si lo expulsa del torneo.",
                            "Declara perdido el encuentro para el equipo del capitán.",
                            "Pospone el inicio del encuentro hasta que el capitán se calme.",
                        ],
                        correcta: 1,
                        explicacion: "Gritar y ofender altera el orden del encuentro y del torneo: el capitán sale de la sala, y el árbitro principal valora con el organizador si lo expulsa.",
                    },
                    {
                        id: "p22-b", tipo: "opcion", puntos: 1, texto: "¿Qué más hace?",
                        opciones: [
                            "Nada más: ya lo retiró de la sala.",
                            "Le quita puntos de encuentro al equipo.",
                            "Lo anota en su informe, para que se valore abrir un procedimiento disciplinario contra el capitán.",
                            "Le pide al jugador ofendido que acepte una disculpa.",
                        ],
                        correcta: 2,
                        explicacion: "El hecho va en el informe del árbitro, para que se valore un procedimiento disciplinario.",
                    },
                ],
            },
            {
                n: "P-23", puntos: 3,
                enunciado: "En el Campeonato de España por Equipos de 2024, el GM Kirill Shevchenko fue expulsado por presuntas trampas, por usar un teléfono en el baño durante sus partidas.",
                items: [
                    {
                        id: "p23-a", tipo: "opcion", puntos: 1, texto: "¿Cómo investiga el árbitro una acusación de trampa?",
                        opciones: [
                            "Reúne pruebas: el registro de las salidas del jugador y los testimonios, y comprueba que el dispositivo hallado sea del acusado o esté vinculado a él; en casos graves, consulta con el organizador para asegurar la imparcialidad.",
                            "Expulsa de inmediato al acusado, sin reunir pruebas.",
                            "Revisa las partidas con un motor y decide por el resultado del análisis.",
                            "Le pide el celular al acusado y, si no lo entrega, no puede hacer nada más.",
                        ],
                        correcta: 0,
                        explicacion: "La decisión se apoya en pruebas: ausencias, testimonios y la relación del dispositivo con el acusado.",
                    },
                    {
                        id: "p23-b", tipo: "opcion", puntos: 1, texto: "¿Qué hace después de investigar?",
                        opciones: [
                            "Deja la decisión a los capitanes.",
                            "Solo lo comenta con el organizador; no va en el informe.",
                            "Publica el caso en las redes del torneo.",
                            "Toma la decisión, la incluye en su informe arbitral y, si hace falta, informa el caso a la Comisión de Juego Limpio (Fair Play) de la FIDE.",
                        ],
                        correcta: 3,
                        explicacion: "La decisión va en el informe arbitral y, si corresponde, a la Comisión de Juego Limpio de la FIDE.",
                    },
                    {
                        id: "p23-c", tipo: "opcion", puntos: 1, texto: "¿Qué sanciones prevé la FIDE si se confirma el uso de un dispositivo no autorizado?",
                        opciones: [
                            "Solo una multa.",
                            "Expulsión del torneo, anulación de los resultados y, en casos graves, suspensión para torneos futuros, según la gravedad.",
                            "Solo perder la partida en curso.",
                            "Una amonestación verbal.",
                        ],
                        correcta: 1,
                        explicacion: "Según la gravedad: expulsión, anulación de resultados y, en casos extremos, suspensión.",
                    },
                ],
            },
            {
                n: "P-24", puntos: 5,
                enunciado: "El MI Faustino Oro (ARG) jugó un todos contra todos de 10 jugadores a una vuelta. Sus resultados:",
                tabla: {
                    cabecera: ["Rd.", "Nombre", "Elo", "Fed.", "Pts.", "Color", "Res."],
                    filas: [
                        ["1", "IM Schnaider, Ilan", "2402", "ARG", "3", "B", "1"],
                        ["2", "Darcyl, Tomas", "1837", "ARG", "2", "N", "1"],
                        ["3", "GM Tari, Aryan", "2636", "NOR", "6", "B", "½"],
                        ["4", "GM Shirov, Alexei", "2610", "ESP", "5,5", "B", "½"],
                        ["5", "GM Slipak, Sergio", "2374", "ARG", "3", "N", "1"],
                        ["6", "GM Mareco, Sandro", "2555", "ARG", "4", "B", "½"],
                        ["7", "GM Cheparinov, Ivan", "2625", "BUL", "6", "N", "½"],
                        ["8", "GM Granda Zúñiga, Julio E.", "2624", "PER", "4", "B", "½"],
                        ["9", "GM Flores, Diego", "2567", "ARG", "5,5", "N", "½"],
                    ],
                },
                nota: "¿Logró una norma de GM? Revisa cada requisito con los números.",
                items: [
                    { id: "p24-a", tipo: "numero", puntos: 0.5, texto: "¿Cuántos de sus rivales tienen título?", correcta: 8, explicacion: "Todos menos Darcyl: 8 titulados (hacen falta al menos la mitad, 5)." },
                    { id: "p24-b", tipo: "numero", puntos: 0.5, texto: "¿Cuántos rivales son de su propia federación (ARG)?", correcta: 5, explicacion: "Schnaider, Darcyl, Slipak, Mareco y Flores: 5, dentro del máximo de 3/5 de las partidas (5 de 9)." },
                    { id: "p24-c", tipo: "numero", puntos: 0.5, texto: "¿Cuántos rivales son de federaciones extranjeras?", correcta: 4, explicacion: "NOR, ESP, BUL y PER: 4 rivales de 4 federaciones distintas (hacen falta al menos 2 federaciones)." },
                    { id: "p24-d", tipo: "numero", puntos: 0.5, texto: "¿Cuántos rivales son GM?", correcta: 7, explicacion: "7 GM (hace falta un tercio, con un mínimo de 3)." },
                    { id: "p24-e", tipo: "numero", puntos: 0.5, texto: "Promedio de Elo de los rivales sin ningún ajuste (redondeado al entero):", correcta: 2470, explicacion: "22 230 ÷ 9 = 2470 (cumple el mínimo de 2380)." },
                    { id: "p24-f", tipo: "numero", puntos: 0.5, texto: "Con 6 de 9, ¿qué promedio mínimo de rivales pide la norma de GM?", correcta: 2475, explicacion: "6 de 9 es el 67 %, dp = +125: hace falta un promedio de 2600 − 125 = 2475. Con 2470 no alcanzaría." },
                    { id: "p24-g", tipo: "numero", puntos: 0.5, texto: "¿Con qué Elo cuenta Tomas Darcyl para la norma?", correcta: 2200, explicacion: "Es el rival de menos Elo y está por debajo del piso de la norma de GM: sube a 2200 (B.01, 1.4.6)." },
                    { id: "p24-h", tipo: "numero", puntos: 0.5, texto: "Promedio de los rivales con ese ajuste (redondeado al entero):", correcta: 2510, explicacion: "22 593 ÷ 9 = 2510,3 → 2510." },
                    { id: "p24-i", tipo: "opcion", puntos: 1, texto: "¿Logró la norma de GM?", opciones: ["Sí", "No"], correcta: 0, explicacion: "Sí: 2510 + 125 = 2635, por encima de 2600, y se cumplen todos los demás requisitos." },
                ],
            },
            {
                n: "P-25", puntos: 3,
                enunciado: "Una jugadora busca una norma de GM en un torneo de 9 rondas. Se jugaron 7 rondas y ya está hecho el pareo de la 8. Tiene 4,5 puntos. El promedio actual de sus rivales (incluida la ronda 8) es 2523. Si empata las partidas 8 y 9 y llega a 5,5 de 9, ¿qué Elo mínimo debe tener la rival de la ronda 9 para lograr la norma?",
                items: [
                    { id: "p25-a", tipo: "numero", puntos: 1, texto: "Con 5,5 de 9, ¿qué promedio de rivales pide la norma de GM?", correcta: 2520, explicacion: "5,5 de 9 es el 61 %, dp = +80: hace falta 2600 − 80 = 2520 (la tabla de las regulaciones de títulos)." },
                    { id: "p25-b", tipo: "numero", puntos: 1, texto: "¿Cuánto suman hoy los Elo de sus 8 rivales?", correcta: 20184, explicacion: "2523 × 8 = 20 184." },
                    {
                        id: "p25-c", tipo: "numero", puntos: 1, texto: "¿Qué Elo mínimo necesita la rival de la ronda 9?", correcta: 2492,
                        explicacion: "El promedio se redondea al entero, con 0,5 hacia arriba (B.01, 1.4.7): con 2492 suman 22 676 y el promedio da 2519,56 → 2520; con 2491 daría 2519,44 → 2519. (La clave original decía 2496, porque pedía una suma de 22 680 sin contar el redondeo; 2496 alcanza, pero no es el mínimo).",
                    },
                ],
            },
            {
                n: "P-26", puntos: 2,
                enunciado: "Un árbitro nacional tiene tres normas para el título de Árbitro FIDE: fue árbitro en dos torneos internacionales por sistema suizo de 9 rondas (con 50 y 80 participantes) y aprobó el examen de un seminario de Árbitro FIDE. Busca un torneo para la próxima norma.",
                items: [
                    {
                        id: "p26-a", tipo: "opcion", puntos: 1, texto: "Como sus dos torneos fueron suizos, ¿qué tipo de torneo le sirve?",
                        opciones: ["Otro suizo internacional de 9 rondas, de cualquier tamaño.", "Cualquier torneo nacional con Elo.", "Un torneo de otro tipo: un todos contra todos o un torneo por equipos.", "Un torneo de partidas rápidas."],
                        correcta: 2,
                        explicacion: "Las normas no pueden ser todas del mismo tipo de torneo: le falta uno de otro tipo (todos contra todos o por equipos).",
                    },
                    {
                        id: "p26-b", tipo: "opcion", puntos: 1, texto: "¿Qué otro torneo le serviría, aunque sea suizo?",
                        opciones: [
                            "Uno con 50 jugadores y 9 rondas.",
                            "Cualquier abierto con al menos 5 rondas.",
                            "Uno de partidas rápidas con 100 jugadores.",
                            "Un evento internacional con Elo FIDE de al menos 100 jugadores, de al menos tres federaciones, con al menos el 30 % de jugadores con Elo y al menos 7 rondas.",
                        ],
                        correcta: 3,
                        explicacion: "Reglamento de árbitros (B.06): un evento internacional con Elo FIDE de al menos 100 jugadores de al menos tres federaciones, 30 % con Elo y 7 rondas (máximo una norma). (La clave original decía «dos federaciones»; el Manual del Árbitro 2025 dice tres).",
                    },
                ],
            },
            {
                n: "P-27", puntos: 2,
                enunciado: "Un suizo de 7 rondas tiene 35 jugadores, de los que 3 no tienen Elo, de 3 federaciones distintas. El árbitro principal es Árbitro FIDE (AF).",
                items: [
                    { id: "p27-a", tipo: "numero", puntos: 1, texto: "¿Cuántos árbitros pueden recibir norma de Árbitro FIDE en este torneo?", correcta: 2, explicacion: "Dos árbitros." },
                    {
                        id: "p27-b", tipo: "opcion", puntos: 1, texto: "¿Por qué?",
                        opciones: [
                            "Porque se da una norma por cada 50 jugadores, y siempre una más para el adjunto.",
                            "Porque el torneo cumple las rondas, los jugadores con Elo, las federaciones y el título del árbitro principal, y en un suizo se da una norma por cada 25 jugadores o fracción.",
                            "Porque solo pueden recibirla el árbitro principal y su adjunto.",
                            "Porque los 3 jugadores sin Elo no cuentan para el número de normas.",
                        ],
                        correcta: 1,
                        explicacion: "Cumple los requisitos del torneo y, con 35 jugadores, caben dos normas (una por cada 25 jugadores o fracción), según la clave de las autoras.",
                    },
                ],
            },
            {
                n: "P-28", puntos: 3,
                enunciado: "Match a 10 partidas entre la GM Bibisara Assaubayeva (Elo 2428) y la MI Eline Roebers (Elo 2377, su Elo más alto como jugadora). Después de 9 partidas, Roebers gana 5-4; gana también la última y se lleva el match 6-4. Si son sus únicas partidas del periodo, calcula el nuevo Elo publicado de Roebers.",
                items: [
                    { id: "p28-a", tipo: "numero", puntos: 0.5, texto: "Diferencia de Elo (d):", correcta: 51, explicacion: "2428 − 2377 = 51." },
                    { id: "p28-b", tipo: "numero", puntos: 0.5, texto: "Puntuación esperada de Roebers por partida (PD), con dos decimales:", correcta: 0.43, explicacion: "Con d = 51, la tabla de FIDE da 0,57 para la de más Elo y 0,43 para la de menos." },
                    { id: "p28-c", tipo: "numero", puntos: 0.5, texto: "Puntos esperados de Roebers en el match (We):", correcta: 4.3, explicacion: "10 × 0,43 = 4,3." },
                    { id: "p28-d", tipo: "numero", puntos: 0.5, texto: "W − We:", correcta: 1.7, explicacion: "6 − 4,3 = 1,7." },
                    { id: "p28-e", tipo: "numero", puntos: 0.5, texto: "Factor K de Roebers:", correcta: 20, explicacion: "K = 20: nunca llegó a 2400. Variación: 20 × 1,7 = +34." },
                    { id: "p28-f", tipo: "numero", puntos: 0.5, texto: "Nuevo Elo publicado de Roebers:", correcta: 2411, explicacion: "2377 + 34 = 2411." },
                ],
            },
            {
                n: "P-29", puntos: 3,
                enunciado: "Estas 11 jugadoras participan en un torneo suizo:",
                tabla: {
                    cabecera: ["Título", "Nombre", "Elo"],
                    filas: [
                        ["WCM", "Al-Khulaifi, Ghada", "1663"], ["WCM", "Alsemairi, Dalia", "1692"], ["IM", "Cori T., Deysi", "2267"], ["", "Echcharbiny, Wissal", "1736"],
                        ["WFM", "Fawaz, Nadia", "1802"], ["WGM", "Francisco Guecamburu, Candela Be", "2298"], ["IM", "Krush, Irina", "2267"], ["", "Lau, Chloe Hailey", "1611"],
                        ["WIM", "Miranda Rodriguez, Tania", "2070"], ["IM", "Yip, Carissa", "2313"], ["WGM", "Yu, Jennifer", "2260"],
                    ],
                },
                items: [
                    {
                        id: "p29-a", tipo: "orden", puntos: 2, paso: 0.5,
                        texto: "Ordena a las jugadoras para la lista de clasificación inicial (elige quién va en cada puesto).",
                        elementos: ["Al-Khulaifi, Ghada (WCM, 1663)", "Alsemairi, Dalia (WCM, 1692)", "Cori T., Deysi (IM, 2267)", "Echcharbiny, Wissal (1736)", "Fawaz, Nadia (WFM, 1802)", "Francisco Guecamburu, Candela Be (WGM, 2298)", "Krush, Irina (IM, 2267)", "Lau, Chloe Hailey (1611)", "Miranda Rodriguez, Tania (WIM, 2070)", "Yip, Carissa (IM, 2313)", "Yu, Jennifer (WGM, 2260)"],
                        correcto: [9, 5, 2, 6, 10, 8, 4, 3, 1, 0, 7],
                        explicacion: "Por Elo de mayor a menor; con el mismo Elo, por título y después por orden alfabético: Cori va antes que Krush (las dos IM con 2267). Vale la parte de los puestos bien puestos (2 puntos con los 11).",
                    },
                    {
                        id: "p29-b", tipo: "pareo", puntos: 1, conColor: true, mesas: 5, conBye: true,
                        texto: "Escribe el pareo de la primera ronda. La número 1 de la lista juega con negras en la primera ronda.",
                        jugadores: ["Al-Khulaifi, Ghada", "Alsemairi, Dalia", "Cori T., Deysi", "Echcharbiny, Wissal", "Fawaz, Nadia", "Francisco Guecamburu, Candela Be", "Krush, Irina", "Lau, Chloe Hailey", "Miranda Rodriguez, Tania", "Yip, Carissa", "Yu, Jennifer"],
                        grupos: [{ pares: [[8, 9], [5, 4], [3, 2], [6, 1], [0, 10]], bye: 7, puntos: 1 }],
                        explicacion: "Con 11 jugadoras, la mitad de arriba (1 a 5) contra la de abajo (6 a 10), alternando colores desde la mesa 1, y la 11 queda libre (bye): 6–1, 2–7, 8–3, 4–9, 10–5. Es decir: Miranda–Yip, Francisco–Fawaz, Echcharbiny–Cori, Krush–Alsemairi, Al-Khulaifi–Yu, y Lau con bye.",
                    },
                ],
            },
            {
                n: "P-30", puntos: 4,
                enunciado: "Observa la tabla de jugadores y los detalles de sus emparejamientos (B = blancas, N = negras, v = flotante descendente, ^ = flotante ascendente). Haz los emparejamientos de la ronda 3.",
                tabla: {
                    cabecera: ["N.º", "Rival R1", "Rival R2", "Flot. R1", "Flot. R2", "Color R1", "Color R2", "Puntos"],
                    filas: [
                        ["2", "8", "3", "", "", "B", "N", "2"], ["4", "10", "1", "", "", "B", "N", "2"], ["6", "12", "5", "", "v", "B", "N", "2"],
                        ["1", "7", "4", "", "", "N", "B", "1"], ["3", "9", "2", "", "", "N", "B", "1"], ["7", "1", "10", "", "", "B", "N", "1"],
                        ["8", "2", "11", "", "^", "N", "B", "1"], ["9", "3", "12", "", "", "B", "N", "1"], ["5", "11", "6", "", "^", "N", "B", "0,5"],
                        ["11", "5", "8", "", "v", "B", "N", "0,5"], ["10", "4", "7", "", "", "N", "B", "0"], ["12", "6", "9", "", "", "N", "B", "0"],
                    ],
                },
                items: [
                    {
                        id: "p30", tipo: "pareo", puntos: 4, conColor: false, mesas: 6,
                        texto: "Escribe las 6 mesas de la ronda 3 (el color no se corrige en esta pregunta).",
                        jugadores: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"],
                        grupos: [
                            { nombre: "Grupo de 2 puntos (2–6)", pares: [[1, 5]], puntos: 1 },
                            { nombre: "Flotante correcto (4–3)", pares: [[3, 2]], puntos: 1 },
                            { nombre: "Grupo de 1 punto (9–1 y 7–8)", pares: [[8, 0], [6, 7]], puntos: 1 },
                            { nombre: "Grupo de 0,5 puntos (10–5)", pares: [[9, 4]], puntos: 0.5 },
                            { nombre: "Grupo de 0 puntos (11–12)", pares: [[10, 11]], puntos: 0.5 },
                        ],
                        explicacion: "Grupo de 2 puntos: 2–6, y baja el 4 (el 6 ya bajó en la ronda 2). Flotante: 4–3. Grupo de 1 punto: 9–1 y 7–8 (con 1–8 los dos querrían negras). El 5 y el 11 ya jugaron entre sí: 10–5 y 11–12. Cada grupo vale lo que en la corrección: 1, 1, 1, 0,5 y 0,5.",
                    },
                ],
            },
            {
                n: "P-31", puntos: 3,
                enunciado: "Eres el árbitro principal de un todos contra todos internacional de 9 jugadores.",
                items: [
                    {
                        id: "p31-a", tipo: "opcion", puntos: 1, texto: "¿Cómo se determinan los emparejamientos y los números de los jugadores?",
                        opciones: ["Por Elo: el número 1 es el de más Elo.", "Con el sistema suizo holandés, ronda por ronda.", "Por sorteo de los números, y los emparejamientos salen de las tablas Berger.", "El árbitro los elige para equilibrar los colores."],
                        correcta: 2,
                        explicacion: "Se sortean los números y se usan las tablas Berger.",
                    },
                    {
                        id: "p31-b", tipo: "opcion", puntos: 1, texto: "¿Quién descansa (bye) en cada ronda?",
                        opciones: ["El de menos puntos en ese momento.", "El jugador al que le toca jugar contra el número 10 en la tabla Berger.", "El de menos Elo.", "Siempre el número 9."],
                        correcta: 1,
                        explicacion: "Con 9 jugadores se usa la tabla de 10: el rival del número 10 descansa esa ronda.",
                    },
                    {
                        id: "p31-c", tipo: "opcion", puntos: 1, texto: "¿Por qué podrías usar las tablas Varma?",
                        opciones: ["Para equilibrar los colores.", "Para evitar los byes.", "Para que los de más Elo jueguen entre sí al final.", "Para hacer un sorteo restringido: que los jugadores de una misma federación se enfrenten en las primeras rondas."],
                        correcta: 3,
                        explicacion: "Las tablas Varma sirven para un sorteo restringido por federaciones.",
                    },
                ],
            },
            {
                n: "P-32", puntos: 2,
                enunciado: "La Liga Nacional de Ajedrez de Costa Rica es un todos contra todos de 10 equipos. El ganador se decide por puntos de encuentro. El organizador te pide que recomiendes dos desempates.",
                items: [
                    {
                        id: "p32-a", tipo: "multiple", puntos: 1, elegir: 2, porAcierto: 0.5,
                        texto: "Marca los dos desempates que recomendarías (0,5 por cada uno que sirva; si marcas más de dos, vale 0).",
                        opciones: ["Buchholz", "Encuentro directo", "Buchholz corte 1", "Puntos de tablero (las partidas ganadas por el equipo)", "Buchholz mediano", "Sonneborn-Berger", "Promedio de Elo de los rivales"],
                        correctas: [1, 3, 5, 6],
                        explicacion: "Sirven el encuentro directo, los puntos de tablero, el Sonneborn-Berger y el promedio de Elo de los rivales. Ningún Buchholz sirve en un todos contra todos.",
                    },
                    {
                        id: "p32-b", tipo: "opcion", puntos: 1, texto: "¿Por qué no se recomienda el Buchholz en este torneo?",
                        opciones: [
                            "Porque solo sirve para torneos individuales.",
                            "Porque en un todos contra todos cada equipo enfrenta a todos los demás, así que el Buchholz casi no distingue: depende sobre todo de los propios puntos.",
                            "Porque favorece a los equipos con más jugadores.",
                            "Porque la FIDE lo prohibió.",
                        ],
                        correcta: 1,
                        explicacion: "Todos tienen casi los mismos rivales; el Buchholz de cada uno es el total del torneo menos sus propios puntos, así que no aporta nada nuevo.",
                    },
                ],
            },
            {
                n: "P-33", puntos: 1,
                enunciado: "Sin ninguna regla que limite las tablas, las negras ofrecen tablas en su turno. Las blancas les piden que primero hagan su jugada. Las negras juegan. Después de pensar 5 minutos, las blancas aceptan las tablas, pero las negras dicen que la oferta ya no vale. Las blancas detienen el reloj y te llaman.",
                items: [
                    {
                        id: "p33", tipo: "opcion", puntos: 1, texto: "¿Qué haces?",
                        opciones: [
                            "La partida sigue: la oferta venció cuando las negras hicieron su jugada.",
                            "La partida sigue: una oferta hecha en el propio turno no vale.",
                            "Después de confirmar la versión con los dos jugadores, declaro tablas: la oferta seguía en pie porque las blancas no la habían rechazado.",
                            "La partida sigue y sumo 2 minutos a las negras.",
                        ],
                        correcta: 2,
                        explicacion: "Una oferta de tablas no se puede retirar, y sigue en pie hasta que el rival la acepte o la rechace (art. 9.1.2).",
                    },
                ],
            },
            {
                n: "P-34", puntos: 3,
                enunciado: "La WGM Candela Francisco Guecamburu juega un suizo. Sus resultados:",
                tabla: {
                    cabecera: ["Rd.", "Nombre", "Elo", "Fed.", "Pts.", "Color", "Res."],
                    filas: [
                        ["1", "Li, Xueyi", "2076", "CHN", "5,5", "B", "1"], ["2", "Kirtadze, Anastasia", "2119", "GEO", "6,5", "N", "1"], ["3", "Lagno, Kateryna", "2448", "FID", "9,5", "B", "0"],
                        ["4", "Jarocka, Liwia", "2134", "POL", "7", "N", "1"], ["5", "Zhapova, Yana", "2139", "FID", "8", "B", "1"], ["6", "Garifullina, Leya", "2407", "FID", "10", "N", "1"],
                        ["7", "Danielian, Elina", "2373", "ARM", "8,5", "B", "1"], ["8", "Omonova, Umida", "2278", "UZB", "10", "N", "0"], ["9", "Lei, Tingjie", "2478", "CHN", "8", "B", "1"],
                    ],
                },
                items: [
                    {
                        id: "p34-a1", tipo: "opcion", puntos: 0.5, texto: "Para el Buchholz corte 1, ¿qué resultado se excluye?",
                        opciones: ["El de Lagno (9,5), una derrota.", "El de Li (5,5), la rival con menos puntos.", "El de Omonova (10), la otra derrota.", "Ninguno: el corte solo se aplica con rondas no jugadas."],
                        correcta: 1,
                        explicacion: "El corte 1 quita a la rival con menos puntos: Li, con 5,5.",
                    },
                    { id: "p34-a2", tipo: "numero", puntos: 1, texto: "Buchholz corte 1 de Candela:", correcta: 67.5, explicacion: "6,5 + 9,5 + 7 + 8 + 10 + 8,5 + 10 + 8 = 67,5." },
                    { id: "p34-b", tipo: "numero", puntos: 1.5, texto: "Sonneborn-Berger de Candela:", correcta: 53.5, explicacion: "La suma de los puntos de las rivales a las que les ganó (no hubo tablas): 5,5 + 6,5 + 7 + 8 + 10 + 8,5 + 8 = 53,5." },
                ],
            },
            {
                n: "P-35", puntos: 2,
                enunciado: "Indica si cada ritmo es relámpago, rápido o estándar (todos los incrementos son desde la jugada 1).",
                items: [
                    { id: "p35-a", tipo: "opcion", puntos: 0.5, texto: "a) Toda la partida: 50 minutos + 10 segundos por jugada.", opciones: OPC_RITMO, correcta: 2, explicacion: "50 + 60 × 10 s = 60 minutos: estándar (60 minutos o más)." },
                    { id: "p35-b", tipo: "opcion", puntos: 0.5, texto: "b) Toda la partida: 3 minutos + 2 segundos por jugada.", opciones: OPC_RITMO, correcta: 0, explicacion: "3 + 60 × 2 s = 5 minutos: relámpago (10 minutos o menos)." },
                    { id: "p35-c", tipo: "opcion", puntos: 0.5, texto: "c) Toda la partida: 40 minutos + 10 segundos por jugada.", opciones: OPC_RITMO, correcta: 1, explicacion: "40 + 60 × 10 s = 50 minutos: rápida (más de 10 y menos de 60)." },
                    { id: "p35-d", tipo: "opcion", puntos: 0.5, texto: "d) Toda la partida: 30 minutos + 30 segundos por jugada.", opciones: OPC_RITMO, correcta: 2, explicacion: "30 + 60 × 30 s = 60 minutos: estándar." },
                ],
            },
            {
                n: "P-36", puntos: 2,
                enunciado: "Indica si cada afirmación es verdadera o falsa.",
                items: [
                    { id: "p36-a", tipo: "opcion", puntos: 0.5, texto: "Pulsar el reloj antes de hacer la jugada es una jugada ilegal.", opciones: VF, correcta: 0, explicacion: "Verdadero: pulsar el reloj sin haber hecho la jugada se sanciona como jugada ilegal (art. 7.5.3)." },
                    { id: "p36-b", tipo: "opcion", puntos: 0.5, texto: "Mover con una mano y pulsar el reloj con la otra es una jugada ilegal.", opciones: VF, correcta: 1, explicacion: "Falso: es una falta del art. 6.2, que se sanciona por el art. 12.9, pero no es una jugada ilegal." },
                    { id: "p36-c", tipo: "opcion", puntos: 0.5, texto: "Tocar una torre que sí tiene jugadas legales sin decir «compongo», mover el caballo y pulsar el reloj es una jugada ilegal.", opciones: VF, correcta: 1, explicacion: "Falso: es una falta a la regla de la pieza tocada (art. 4.3), no una jugada ilegal." },
                    { id: "p36-d", tipo: "opcion", puntos: 0.5, texto: "Si el jugador A hace su jugada, que su rival juegue enseguida, en el tiempo de A, es una irregularidad.", opciones: VF, correcta: 1, explicacion: "Falso: con la jugada de A ya hecha en el tablero, el rival tiene la jugada (art. 1.3), aunque A no haya pulsado el reloj." },
                ],
            },
            {
                n: "P-37", puntos: 1,
                enunciado: "Marca la respuesta correcta.",
                items: [
                    {
                        id: "p37", tipo: "opcion", puntos: 1, texto: "¿Qué requisitos hacen que una apelación sea válida para que la considere el Comité de Apelaciones?",
                        opciones: [
                            "Presentarla de palabra al árbitro principal, aunque sea fuera de plazo.",
                            "Presentarla por escrito y pagar la cuota, sin importar el plazo.",
                            "Presentarla por escrito, dentro del plazo fijado en las bases, y pagar la cuota de apelación dentro del plazo.",
                            "Presentarla por escrito; no se paga cuota si la decisión fue «controvertida».",
                        ],
                        correcta: 2,
                        explicacion: "Por escrito, en plazo y con la cuota pagada en plazo.",
                    },
                ],
            },
        ],
    };

    if (typeof module === "object" && module.exports) module.exports = examen;
    else raiz.AULA_EXAMENES = (raiz.AULA_EXAMENES || []).concat([examen]);
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
