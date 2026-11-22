/* Aula de Arbitraje — casos reales: incidentes de torneos de verdad,
   documentados en la prensa o por FIDE, para decidir «¿qué harías tú?» con
   las Leyes del Ajedrez vigentes (las de 2023, en vigor desde el 1 de enero
   de 2023: https://handbook.fide.com/chapter/E012023).

   Se suma a AULA_CONTENIDO como «reales». Cada caso: id, título, tema,
   evento, lugar, fecha (AAAA, AAAA-MM o AAAA-MM-DD), ritmo (Clásico, Rápido
   o Blitz), la escena hasta el momento de decidir, la decisión (opciones,
   correcta y explicación con el artículo), lo que pasó de verdad, «hoy» si
   hoy se resolvería distinto, y de 1 a 3 fuentes que se leyeron. Todo es
   texto plano: la página lo escapa.

   Nada se inventa: lo que ninguna fuente dice no se cuenta (por eso hay casos
   sin día exacto). Un caso del que no se pudieron leer las fuentes no entra.
   Lo revisa herramientas/verificar-aula-arbitraje.js. Ver «Los casos reales
   del Aula» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";
    const C = raiz.AULA_CONTENIDO;
    if (!C) return;
    C.reales = [
        {
            id: "kasparov-polgar-caballo-soltado",
            titulo: "El caballo que se soltó un instante",
            tema: "Pieza tocada",
            evento: "Torneo de Linares 1994, ronda 5: Judit Polgar (blancas) contra Garry Kasparov (negras)",
            lugar: "Linares, España",
            fecha: "1994",
            ritmo: "Clásico",
            escena: "Judit Polgar juega con blancas contra el campeón del mundo. En la jugada 36, Kasparov levanta su caballo de d7 y lo pone en c5. Polgar está segura de que lo soltó un instante en c5. Kasparov vuelve a tomar el caballo y lo juega a f8, porque 36...Cc5 perdía por 37.Ac6. Supón que Polgar detiene el reloj en ese momento, antes de tocar ninguna pieza, y te reclama a ti, que eres el árbitro.",
            decision: {
                texto: "Compruebas que el caballo sí se soltó en c5. ¿Qué decides?",
                opciones: [
                    "Kasparov tocó el caballo, así que debe moverlo, pero puede llevarlo a la casilla que quiera, también a f8.",
                    "Kasparov todavía no había apretado el reloj: la jugada no estaba terminada y vale 36...Cf8.",
                    "La jugada 36...Cc5 ya está hecha: el caballo vuelve a c5 y la partida sigue desde ahí.",
                    "No se puede comprobar nada: rechazas la reclamación y sancionas a Polgar por distraer al rival."
                ],
                correcta: 2,
                explicacion: "Art. 4.7: cuando una pieza se suelta en una casilla como jugada legal, no se puede mover a otra casilla en esa jugada. Para eso no hace falta apretar el reloj: el reloj cuenta para dar por completada una jugada ilegal (art. 7.5.1), no para que una jugada legal quede hecha. Lo de mover la pieza tocada adonde se quiera (art. 4.3.1) vale mientras la pieza sigue en la mano; ya soltada, manda el 4.7. Y el derecho a reclamar tiene un límite: se pierde en cuanto el jugador toca una pieza con intención de moverla (art. 4.8). Por eso Polgar tenía que reclamar antes de jugar."
            },
            realidad: "Polgar no reclamó durante la partida: siguió jugando y perdió en 46 jugadas. Una cámara de televisión que grababa la mesa mostró después que Kasparov había soltado el caballo una fracción de segundo. Polgar se lo reprochó al terminar el torneo, y estuvieron tres años sin hablarse.",
            hoy: "Se resolvería igual: el principio de la pieza soltada no cambió. La lección es para el jugador: hay que reclamar en el momento, antes de tocar una pieza propia.",
            fuentes: [
                { titulo: "The touch-move controversy between Judit Polgar and Garry Kasparov (ChessBase)", url: "https://en.chessbase.com/post/touch-move-polgar-kasparov-controversy" },
                { titulo: "The touch-to-move incident between Polgar and Kasparov (ChessBase India)", url: "https://chessbase.in/news/the-touch-to-move-incident-between-polgar-and-kasparov" }
            ]
        },
        {
            id: "carlsen-inarkiev-jaque-ilegal-blitz",
            titulo: "Un jaque ilegal que nadie reclamó a tiempo",
            tema: "Jugada ilegal",
            evento: "Campeonato Mundial de Blitz 2017, ronda 1: Magnus Carlsen (blancas) contra Ernesto Inarkiev (negras)",
            lugar: "Riad, Arabia Saudita",
            fecha: "2017-12-29",
            ritmo: "Blitz",
            escena: "Carlsen da jaque con 27.Txb7+. Inarkiev no sale del jaque: juega 27...Ce3+, un jaque «de respuesta» que deja a su propio rey en jaque, y aprieta el reloj. El árbitro no estaba mirando ese tablero. Carlsen no reclama y responde 28.Rd3. Entonces Inarkiev detiene el reloj, llama al árbitro y reclama que 28.Rd3 es ilegal, porque Carlsen tendría que haber salido del jaque.",
            decision: {
                texto: "Llegas después de 28.Rd3. El torneo es de blitz sin un árbitro por partida (art. B.3). ¿Qué decides, según las Leyes vigentes?",
                opciones: [
                    "Gana Inarkiev: Carlsen jugó con su rival en jaque, o sea, sobre una posición ilegal.",
                    "Gana Carlsen: Inarkiev hizo una jugada ilegal.",
                    "Vuelves a la posición después de 27.Txb7+, Inarkiev hace una jugada legal y Carlsen recibe un minuto más.",
                    "La partida sigue desde la posición después de 28.Rd3: la jugada ilegal 27...Ce3+ ya no se puede corregir."
                ],
                correcta: 3,
                explicacion: "Art. A.5.2 (que vale para el blitz por el B.3): si el árbitro no interviene, el rival puede reclamar mientras no haya hecho su jugada siguiente; si no reclama, la jugada ilegal queda y la partida sigue. 28.Rd3 es legal, y después de ella ya no hay una posición ilegal en el tablero (art. A.5.4). Volver atrás con un minuto para el rival (arts. 7.5.1, 7.5.5 y A.3) sería lo correcto si Carlsen hubiera reclamado antes de jugar 28.Rd3. «Gana Carlsen» era la regla de 2017, cuando una sola jugada ilegal perdía en blitz, y además había que reclamarla a tiempo. Una reclamación sin fundamento puede sancionarse por el art. 11.5."
            },
            realidad: "El árbitro de la mesa le dio la partida a Inarkiev. El árbitro principal revocó esa decisión y ordenó seguir desde la posición después de 28.Rd3. Inarkiev apeló, y el Comité de Apelaciones rechazó la apelación: la jugada ilegal tenía que quedar y la partida debía seguir. Inarkiev se negó a seguir jugando y la partida se le dio a Carlsen.",
            hoy: "La decisión sería la misma: la partida sigue. Lo que cambió es qué habría pasado si Carlsen reclamaba a tiempo: en 2017 ganaba; hoy, con la primera jugada ilegal, se vuelve atrás y él recibe un minuto. Desde 2018 también en rápidas y blitz pierde la segunda jugada ilegal.",
            fuentes: [
                { titulo: "The Carlsen - Inarkiev controversy (ChessBase India)", url: "https://chessbase.in/news/Carlsen_Inarkiev_controversy" },
                { titulo: "CHESS Magazine: Changing the Rules (ChessBase)", url: "https://en.chessbase.com/post/chess-magazine-changing-the-rules" }
            ]
        },
        {
            id: "wesley-so-notas-planilla",
            titulo: "«Usa tu tiempo»: las notas que costaron una partida",
            tema: "Notas durante la partida",
            evento: "Campeonato de Estados Unidos 2015, ronda 9: Varuzhan Akobian contra Wesley So",
            lugar: "San Luis, Misuri, Estados Unidos",
            fecha: "2015-04-10",
            ritmo: "Clásico",
            escena: "Wesley So acostumbra escribirse frases de ánimo durante la partida. En la ronda 2 un rival se quejó de las notas que tenía en la planilla, y So aceptó tacharlas. En la ronda 3 el árbitro principal le dio una segunda advertencia y le dijo que la tercera vez perdería la partida. En la ronda 9, hacia la sexta jugada, Akobian te llama: So tiene debajo de la planilla otra hoja con frases como «Double check and triple check» y «use your time». Akobian dice que eso lo distrae.",
            decision: {
                texto: "Eres el árbitro principal. ¿Qué decides?",
                opciones: [
                    "Nada: son frases de ánimo, no información de ajedrez, y eso no lo prohíben las Leyes.",
                    "Declarar perdida la partida de So: usa notas durante la partida y ya tenía dos advertencias.",
                    "Retirarle la hoja y darle una tercera advertencia, porque perder la partida es desproporcionado.",
                    "Quitarle tiempo a So, sumárselo a Akobian y que la partida siga."
                ],
                correcta: 1,
                explicacion: "Art. 11.3.1: durante la partida está prohibido usar cualquier nota, fuente de información o consejo. Dice «cualquier nota»: no exige que sea de ajedrez. Art. 8.1.4: la planilla solo se usa para anotar las jugadas, los tiempos, las ofertas de tablas y los datos de una reclamación. Art. 11.7: negarse con persistencia a cumplir las Leyes se castiga con la pérdida de la partida. Después de dos advertencias, con el aviso explícito de la consecuencia, una advertencia más o quitar tiempo (art. 12.9) ya no corresponden. La queja de Akobian toca además el art. 11.5: distraer o molestar al rival."
            },
            realidad: "El árbitro principal, Tony Rich, declaró perdida la partida de So. So apeló solo para que la partida no contara para el Elo FIDE, y el comité de apelaciones lo rechazó por unanimidad. So escribió: «I accept that I lost». En mayo de 2015, la Comisión de Árbitros y la Comisión de Reglas de FIDE declararon que el árbitro tenía derecho a tomar esa decisión.",
            hoy: "Se resolvería igual. Solo cambiaron los números: el 8.1b de entonces es el 8.1.4 y el 11.3a es el 11.3.1.",
            fuentes: [
                { titulo: "BREAKING: Wesley So Forfeited In U.S. Championship Round 9 (Chess.com)", url: "https://www.chess.com/news/view/breaking-wesley-so-forfeited-in-round-9-9186" },
                { titulo: "Statement of Arbiters' Commission and Rules Commission (FIDE, 27 de mayo de 2015)", url: "https://old.fide.com/component/content/article/1-fide-news/8765-statement-of-arbiters-commission-and-rules-commission.html" }
            ]
        },
        {
            id: "rausis-telefono-en-el-bano",
            titulo: "El teléfono en el baño",
            tema: "Aparatos electrónicos",
            evento: "Open de Estrasburgo 2019: Igors Rausis, GM de 58 años y 2686 de Elo",
            lugar: "Estrasburgo, Francia",
            fecha: "2019-07",
            ritmo: "Clásico",
            escena: "La Comisión de Juego Limpio de FIDE lleva meses vigilando a un jugador: su Elo subió de unos 2518 a 2686, casi siempre ganándoles a rivales mucho más débiles. Durante una partida del Open, el jugador va al baño. En el baño que acaba de usar aparece un teléfono, y circula una foto de él sentado mirando el celular. El jugador firma una declaración en la que reconoce que el teléfono es suyo y que lo usó durante la partida.",
            decision: {
                texto: "Eres el árbitro principal y la partida no ha terminado. ¿Qué haces?",
                opciones: [
                    "Dejar seguir la partida: el teléfono estaba en el baño, no encima del jugador.",
                    "Advertirlo, quedarte con el teléfono y quitarle tiempo del reloj.",
                    "Suspender la partida y repetirla otro día con otro rival.",
                    "Declarar perdida la partida del jugador, darle la victoria al rival y pasar el caso a FIDE (Juego Limpio y Ética)."
                ],
                correcta: 3,
                explicacion: "Art. 11.3.2: durante la partida está prohibido tener en el recinto de juego cualquier aparato electrónico que el árbitro no haya autorizado, y el recinto incluye los baños (art. 11.2.1). Si es evidente que el jugador lo tiene, pierde la partida y gana el rival (art. 11.3.2.2). Además, usarlo para consultar es usar una fuente de información (art. 11.3.1). La trampa es pensar que el baño queda fuera: es parte del recinto, y el jugador reconoció el teléfono como suyo. Para comprobarlo, el art. 11.3.3 permite revisar ropa y bolsos en privado."
            },
            realidad: "Las fuentes no coinciden en qué pasó en el torneo: el secretario de la Comisión de Juego Limpio dijo que Rausis se retiró, y el director general de FIDE escribió que fue suspendido. No se encontró qué resultado se anotó en esa partida. En diciembre de 2019, la Comisión de Ética de FIDE lo sancionó con seis años sin jugar torneos FIDE presenciales y le quitó el título de GM. Rausis confesó haber hecho trampa cuatro veces entre 2015 y 2019.",
            hoy: "",
            fuentes: [
                { titulo: "GM Igors Rausis Under Cheating Investigation (Chess.com)", url: "https://www.chess.com/news/view/igors-rausis-58-under-investigation-of-cheating" },
                { titulo: "FIDE Ethics Commission announces the sanctions against Igor Rausis (FIDE, 5 de diciembre de 2019)", url: "https://www.fide.com/fide-ethics-commission-announces-the-sanctions-against-igor-rausis" }
            ]
        },
        {
            id: "carlsen-jeans-codigo-vestimenta",
            titulo: "Los jeans del campeón",
            tema: "Código de vestimenta",
            evento: "Campeonato Mundial de Rápidas 2024 de FIDE",
            lugar: "Nueva York, Estados Unidos",
            fecha: "2024-12-27",
            ritmo: "Rápido",
            escena: "El reglamento del Mundial incluye un código de vestimenta: traje formal, y no se permiten tenis, jeans, camisetas ni ropa rota. Ese mismo día ya multaron a otro jugador por jugar con zapatos deportivos; se cambió y siguió. Ahora ves que Magnus Carlsen juega con jeans. Él dice que no se dio cuenta y que se cambiará al día siguiente.",
            decision: {
                texto: "Eres el árbitro principal. ¿Qué norma aplicas y qué decides?",
                opciones: [
                    "Las Leyes del Ajedrez no regulan la ropa, así que no puedes sancionarlo.",
                    "Art. 11.1, desprestigio del ajedrez: das por perdida la partida que está jugando.",
                    "La del reglamento del torneo: multa por ser la primera infracción y le pides que se cambie; si no lo hace, no lo emparejas en la ronda siguiente.",
                    "Lo expulsas del torneo de inmediato."
                ],
                correcta: 2,
                explicacion: "Las Leyes no tienen un código de vestimenta: lo pone el reglamento de cada torneo, y obliga igual. Lo que sí dan las Leyes son las sanciones, siempre que el reglamento las anuncie: una multa anunciada de antemano (art. 12.9.7) y la exclusión de una o más rondas (art. 12.9.8). El código de 2024 decía que la primera infracción se multaba con 200 y que el jugador podía terminar la ronda; las siguientes, con la exclusión del emparejamiento de la ronda siguiente. Dar por perdida la partida o expulsarlo son sanciones que ese reglamento no preveía."
            },
            realidad: "Según el comunicado de FIDE, el árbitro principal le avisó de la infracción, le puso una multa de 200 dólares y le pidió que se cambiara. Carlsen se negó, no fue emparejado en la ronda 9 y se retiró del Mundial de Rápidas. Dos días después, el presidente de FIDE anunció más flexibilidad para el Mundial de Blitz, con jeans apropiados que combinen con el saco.",
            hoy: "Se resolvería distinto: el código de 2025 permite jeans clásicos sin roturas y tenis de un solo color. Lo que no cambia es el principio: la ropa la regula el reglamento del torneo, y el árbitro aplica las sanciones que ese reglamento anuncia.",
            fuentes: [
                { titulo: "FIDE statement regarding Magnus Carlsen's dress code breach (FIDE)", url: "https://worldrapidandblitz2024.fide.com/2024/12/28/fide-statement-regarding-magnus-carlsens-dress-code-breach/" },
                { titulo: "Official Dress Code Guidelines, FIDE World Rapid & Blitz 2024 (FIDE, PDF)", url: "https://doc.fide.com/docs/2024_WRBC/wrbc2024_dress_code.pdf" },
                { titulo: "Statement by FIDE President on dress-code rules for Rapid and Blitz Championships (FIDE)", url: "https://worldrapidandblitz2024.fide.com/?p=1384" }
            ]
        },
        {
            id: "hou-yifan-tiempo-de-espera",
            titulo: "En la sala, pero no en la silla",
            tema: "Tiempo de espera",
            evento: "Campeonato Individual de China 2009, ronda 8: Liang Chong contra Hou Yifan",
            lugar: "Xinghua, China",
            fecha: "2009",
            ritmo: "Clásico",
            escena: "El campeonato aplica la regla de «tolerancia cero»: quien no está ante el tablero al empezar la ronda, pierde. La ronda 8 empieza a las 14:00:00. Hou Yifan, de 15 años, está en la sala: ya llenó los datos de su planilla y espera el inicio, pero en el momento de empezar no está sentada frente a su tablero.",
            decision: {
                texto: "Eres el árbitro. El reglamento fija el tiempo de espera en cero. ¿Qué decides?",
                opciones: [
                    "Declarar perdida la partida de Hou Yifan: no estaba en el tablero a la hora de inicio y el tiempo de espera es cero.",
                    "Dejarla jugar sin penalización: estaba en la sala de juego y ya había llenado la planilla.",
                    "Dejarla jugar, pero descontarle de su reloj el tiempo que tardó en sentarse.",
                    "Esperar 15 minutos, que es lo que se usa en la mayoría de los torneos."
                ],
                correcta: 0,
                explicacion: "Art. 6.7.1: el reglamento fija de antemano el tiempo de espera; si no lo fija, es cero. Quien llega al tablero después de ese tiempo pierde la partida, salvo que el árbitro decida otra cosa. La regla habla de llegar al tablero, no a la sala. Esperar 15 minutos solo valdría si el reglamento lo dijera. Hoy, «salvo que el árbitro decida otra cosa» le da al árbitro un margen de criterio que la tolerancia cero de 2009 no le daba; aun así, con tiempo de espera cero, la decisión de base es la pérdida."
            },
            realidad: "Hou Yifan perdió por incomparecencia. En la última ronda del mismo campeonato, el rival de Ding Liren no se había sentado al empezar la partida, y el árbitro le dio la victoria a Ding, que así fue campeón de China a los 16 años sin hacer una jugada.",
            hoy: "Con tiempo de espera cero, el resultado sería el mismo, pero el art. 6.7.1 permite al árbitro decidir otra cosa. Por eso conviene que las bases del torneo digan cuál es el tiempo de espera.",
            fuentes: [
                { titulo: "Chinese Championship: decision by default (ChessBase, 9 de junio de 2009)", url: "https://en.chessbase.com/post/chinese-championship-decision-by-default" },
                { titulo: "Ding Liren (16) new Chinese Champion after surreal finish (Chess.com)", url: "https://www.chess.com/news/view/ding-liren-16-new-chinese-champion-after-surreal-finish" }
            ]
        }
    ];
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
