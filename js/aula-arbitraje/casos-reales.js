/* ===== Ajedrez Integral — Casos reales de arbitraje =====
 *
 * Incidentes que de verdad pasaron, para la parte «Casos reales» del Aula de
 * Arbitraje (aula-arbitraje.html, #reales y #real-<id>). Ningún caso se
 * inventa: cada dato de `hechos` y `desenlace` sale de una de las `fuentes`
 * del caso, y lo que no se pudo comprobar no se cuenta (el ritmo de juego de
 * Linares 1994, por ejemplo, no aparece en ninguna fuente leída, y por eso el
 * caso no lo dice).
 *
 * Cada caso:
 *   id         minúsculas y guiones: es la dirección #real-<id> del Aula.
 *   titulo, tema, partida, torneo, fecha, ritmo (si se sabe), resumen.
 *   hechos     párrafos, hasta el momento en que el árbitro tiene que actuar:
 *              sin contar qué decidió (eso va en `desenlace`).
 *   video      { id, titulo, canal, momento, inicio } de YouTube. El id se
 *              comprobó con el oEmbed de YouTube (que el video existe y es ese
 *              título y ese canal). `inicio` (segundos) solo si una fuente dice
 *              en qué minuto está el momento. Si no hay video, no va.
 *   pasos      tres preguntas en orden: qué compruebas, qué decides, qué haces
 *              después. Cuatro opciones, `correcta` (0-3), `explicacion` y
 *              `fuente` con el documento y su código del Handbook, como en el
 *              examen de arbitraje. Las respuestas siguen las Leyes VIGENTES
 *              (edición 2023, Handbook E.I.01); si entonces regía otra regla,
 *              lo dice `hoy`.
 *   desenlace  qué pasó de verdad.
 *   hoy        (opcional) en qué cambió el reglamento desde entonces.
 *   fuentes    [{ texto, url }]: de dónde sale cada dato.
 *
 * Lo revisa herramientas/verificar-aula-casos-reales.js. Ver «Los casos reales,
 * con video» en docs/decisiones/juegos-y-torneos.md.
 */
window.AULA_CASOS_REALES = [

  {
    id: "kasparov-polgar-1994",
    titulo: "El caballo que Kasparov soltó",
    tema: "Pieza tocada y pieza soltada",
    partida: "Judit Polgar – Garry Kasparov",
    torneo: "Linares 1994, ronda 5",
    fecha: "1 de marzo de 1994",
    resumen: "El campeón del mundo suelta un caballo en una casilla, lo vuelve a tomar y lo juega a otra. Su rival, de 17 años, mira al árbitro.",
    hechos: [
      "Linares, España, ronda 5. Judit Polgar, de 17 años, juega con blancas contra el campeón del mundo, Garry Kasparov. Es una siciliana Najdorf y los dos andan apurados de tiempo.",
      "Polgar acaba de jugar Cb3-d2. Kasparov toma su caballo de d7, lo lleva a c5 y lo suelta un instante. Entonces ve que el alfil blanco puede ir a c6 y atacar a la vez su dama y su torre. Vuelve a tomar el caballo, lo regresa y juega 36...Cf8.",
      "Una cámara de televisión que estaba encendida lo grabó todo: en cámara lenta se ve que los dedos de Kasparov se separan del caballo en c5 por una fracción de segundo.",
      "Polgar no dice nada. Busca con la mirada al árbitro, Carlos Falcón. Supongamos que en ese momento Polgar te llama a ti, antes de tocar ninguna de sus piezas, y te dice: «Soltó el caballo en c5 y después lo cambió»."
    ],
    video: {
      id: "aw4g3iDrsNk",
      titulo: "Ajedrez: incidente entre Judit Polgar y Garry Kasparov en Linares (1994)",
      canal: "MemorANDA",
      momento: "Es la nota del informativo «Diario 2» de Canal Sur del 15 de marzo de 1994: el momento en cámara lenta y las declaraciones del árbitro. Dura menos de dos minutos."
    },
    pasos: [
      {
        pregunta: "Polgar reclama antes de tocar una pieza. ¿Qué tienes que comprobar?",
        opciones: [
          "Si Kasparov soltó el caballo en c5 con una jugada legal, y que Polgar no haya tocado todavía ninguna pieza para jugar.",
          "Si Kasparov tocó el caballo con intención de moverlo, porque en ese caso estaba obligado a jugarlo a la casilla que prefiriera.",
          "Si hay una grabación del momento: sin el video no puedes decidir nada y la partida tiene que quedar detenida hasta verlo.",
          "Si Kasparov reconoce que soltó el caballo: la palabra del jugador acusado es lo que decide un reclamo de pieza soltada."
        ],
        correcta: 0,
        explicacion: "Tocar el caballo solo obliga a mover el caballo (4.3.1): podía elegir otra casilla mientras no lo soltara. Lo que prohíbe cambiar de casilla es haberlo soltado en una con una jugada legal (4.7). Y el reclamo vale solo si Polgar no ha tocado todavía una pieza con intención de moverla (4.8). Ningún artículo de las Leyes prevé detener la partida para mirar un video, y el que decide es el árbitro, no el acusado.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 4.3.1, 4.7 y 4.8"
      },
      {
        pregunta: "Compruebas que Kasparov soltó el caballo en c5. ¿Qué decides?",
        opciones: [
          "La jugada es 36...Cc5: el caballo vuelve a c5 y la partida sigue desde ahí, con el reloj como estaba.",
          "La jugada es 36...Cf8, porque fue la que terminó jugando, y a Kasparov le corresponde una advertencia.",
          "Kasparov pierde la partida: cambiar de casilla una pieza soltada se sanciona como una jugada ilegal.",
          "Kasparov debe jugar el caballo, pero puede llevarlo a la casilla que quiera porque todavía no apretó el reloj."
        ],
        correcta: 0,
        explicacion: "Una pieza soltada en una casilla como jugada legal «no puede moverse a otra casilla en esa jugada» (4.7). La jugada válida es Cc5 y se restituye. No es una jugada ilegal que se castigue con la partida: se corrige. Que no haya apretado el reloj no importa: la jugada quedó hecha al soltar la pieza. Una sanción adicional solo entraría si además hubiera mala conducta (12.9).",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 4.7 y 12.9"
      },
      {
        pregunta: "Supón que Polgar no reclama, juega su jugada y, terminada la partida, llega con el video. ¿Qué haces?",
        opciones: [
          "El reclamo ya no procede: perdió el derecho al tocar una pieza para jugar. El resultado se queda, y le dices que puede apelar.",
          "Con el video la prueba es clara: anulas la partida y la mandas a repetir con el mismo color y el mismo ritmo.",
          "Le das la partida a Polgar, porque el video demuestra que la jugada válida era Cc5 y desde ahí ella estaba mejor.",
          "Corriges el resultado si tú también lo viste en el momento: lo que ve el árbitro se puede corregir cuando sea."
        ],
        correcta: 0,
        explicacion: "Quien toca una pieza con intención de moverla pierde el derecho a reclamar por los artículos 4.1 a 4.7 (4.8). Ninguna Ley contempla repetir una partida ni cambiar un resultado ya dado por lo que muestre un video. El árbitro tiene que actuar en el momento, por eso vigila sobre todo cuando hay apuro de tiempo (12.3). Las decisiones del árbitro se pueden apelar, salvo que el reglamento del torneo diga otra cosa (11.10).",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 4.8, 12.3 y 11.10"
      }
    ],
    desenlace: [
      "Polgar no reclamó. Después contó que no quiso causarle un mal rato al campeón en su primera invitación a Linares, y que temía que, si su reclamo era rechazado, la castigaran con tiempo en pleno apuro.",
      "El árbitro no intervino durante la partida. Kasparov ganó en 46 jugadas. Cuando le mostraron la grabación, el árbitro no cambió el resultado, y no hubo apelación.",
      "Kasparov dijo que tenía la conciencia tranquila porque no se había dado cuenta de que soltó la pieza. Polgar lo confrontó después de la partida. Estuvieron tres años sin hablarse; con el tiempo se hicieron amigos."
    ],
    hoy: "La regla de fondo ya existía en 1994: la jugada termina cuando la mano suelta la pieza. Y el temor de Polgar no tiene base en las Leyes de hoy: no hay una penalización de tiempo fija por un reclamo de pieza tocada rechazado (la que existe, de 9.5.3, es para los reclamos de tablas). Un reclamo sin fundamento solo se sanciona si molesta al rival (11.5).",
    fuentes: [
      { texto: "ChessBase en español: la polémica de la pieza tocada Polgar–Kasparov (2026)", url: "https://es.chessbase.com/post/polgar-kasparov-polemica-tocada-movida" },
      { texto: "ChessBase en inglés: Touch-move, the Polgar–Kasparov controversy (2026)", url: "https://en.chessbase.com/post/touch-move-polgar-kasparov-controversy" },
      { texto: "Wikipedia: Judit Polgár, con las citas de prensa de 1994", url: "https://en.wikipedia.org/wiki/Judit_Polg%C3%A1r" },
      { texto: "Leyes del Ajedrez de la FIDE, edición 2023 (Handbook E.I.01)", url: "https://handbook.fide.com/chapter/E012023" }
    ]
  },

  {
    id: "wesley-so-notas-2015",
    titulo: "Las notas de Wesley So",
    tema: "Notas, planilla y advertencias",
    partida: "Wesley So – Varuzhan Akobian",
    torneo: "Campeonato de Estados Unidos 2015, ronda 9",
    fecha: "10 de abril de 2015",
    ritmo: "Clásicas: 90 minutos para 40 jugadas y 30 más, con 30 segundos por jugada",
    resumen: "Un gran maestro de élite escribe frases de ánimo en un papel junto a la planilla. Ya lo habían advertido dos veces.",
    hechos: [
      "Saint Louis, Campeonato de Estados Unidos. Wesley So, uno de los mejores del mundo, tiene la costumbre de escribirse frases de ánimo mientras juega: «Use your time you have a lot of it» («Usa tu tiempo, tienes mucho»).",
      "En la ronda 1 lo escribió en la planilla y nadie se quejó. En la ronda 2 escribió «Sit down for the entire game. Never get up» («Siéntate toda la partida, nunca te levantes»); su rival, Sam Shankland, se quejó y So tachó las notas. En la ronda 3 el árbitro principal, Tony Rich, le dio una segunda advertencia, ya oficial, y le dijo que la próxima vez perdería la partida.",
      "Ronda 9, contra Varuzhan Akobian. Hacia la sexta jugada, Akobian se acerca al árbitro: So tiene una hoja aparte, debajo de su planilla, con frases como «Double check and triple check» («revisa dos y tres veces») y «use your time». No son jugadas ni análisis."
    ],
    pasos: [
      {
        pregunta: "Akobian te muestra la hoja de So. ¿Qué tienes que comprobar?",
        opciones: [
          "Qué tiene escrito, dónde lo tiene y si So ya fue advertido antes en el torneo por lo mismo.",
          "Si lo escrito son jugadas o análisis: unas frases de ánimo no cuentan como notas durante la partida.",
          "Si la hoja está aparte de la planilla: lo que no está escrito en la planilla no lo regulan las Leyes.",
          "Nada: la planilla y lo que el jugador tenga junto a ella son suyos, y el árbitro no los puede revisar."
        ],
        correcta: 0,
        explicacion: "Durante la partida está prohibido usar «cualquier nota, fuente de información o consejo» (11.3.1): no solo jugadas. La planilla es solo para anotar las jugadas, los tiempos, las ofertas de tablas y lo de un reclamo (8.1.4), y tiene que estar a la vista del árbitro (8.2). Las advertencias anteriores importan para decidir la sanción.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 8.1.4, 8.2 y 11.3.1"
      },
      {
        pregunta: "Es la tercera vez, y en la segunda le advertiste oficialmente que la próxima perdería. ¿Qué decides?",
        opciones: [
          "Partida perdida para So, por negarse de forma persistente a cumplir las Leyes, y decides el resultado de Akobian.",
          "Una advertencia más, porque las frases de ánimo no le dan ninguna ventaja sobre el tablero a quien las escribe.",
          "Le descuentas tiempo del reloj y le quitas la hoja: perder la partida es demasiado por unas notas de ánimo.",
          "Le quitas la hoja y la partida sigue sin sanción, porque fue Akobian y no el árbitro quien se dio cuenta."
        ],
        correcta: 0,
        explicacion: "La negativa persistente a cumplir las Leyes se castiga con la pérdida de la partida, y el árbitro decide el resultado del rival (11.7). Entre las sanciones de 12.9 están la advertencia, el descuento de tiempo y, como la más grave, declarar la partida perdida (12.9.6). Descontar tiempo puede servir para una primera vez, pero aquí las advertencias ya se habían dado, con aviso de lo que vendría.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 11.7 y 12.9"
      },
      {
        pregunta: "Declarada la partida perdida, ¿qué más te toca hacer?",
        opciones: [
          "Guardar la hoja como prueba, escribir el informe con las advertencias anteriores y decirle que puede apelar.",
          "Borrar la partida de los resultados del torneo, como si no se hubiera jugado, para que no cuente para el Elo.",
          "Nada más: con la partida perdida el caso está cerrado y no hay que dejar constancia de las advertencias.",
          "Formar el comité de apelación con Akobian adentro, porque es el rival y conoce lo que pasó en la mesa."
        ],
        correcta: 0,
        explicacion: "Las decisiones del árbitro se pueden apelar (11.10), y una sanción por reincidencia se sostiene en una apelación solo si las advertencias anteriores quedaron registradas. La partida no se borra: se registra con su resultado. Y quien es parte del caso no decide la apelación.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 11.7 y 11.10"
      }
    ],
    desenlace: [
      "Tony Rich declaró la partida perdida para So. Antes de decidir consultó por teléfono a otro árbitro internacional, Franc Guadalupe. Citó los artículos de las Leyes de entonces sobre la planilla (8.1b), las notas (11.3a), molestar al rival (11.5) y la negativa persistente (11.7).",
      "So aceptó haber perdido y apeló solo que la partida contara para su rating. El comité de apelación, del que Akobian se apartó, rechazó la apelación por unanimidad.",
      "En mayo de 2015, la Comisión de Árbitros y la Comisión de Reglas de la FIDE declararon que Rich tenía derecho a tomar esa decisión."
    ],
    hoy: "Cambió la numeración: lo que entonces era el 8.1b hoy es el 8.1.4, y el 11.3a es el 11.3.1. La regla de fondo es la misma.",
    fuentes: [
      { texto: "Chess.com: Wesley So forfeited in round 9 (2015)", url: "https://www.chess.com/news/view/breaking-wesley-so-forfeited-in-round-9-9186" },
      { texto: "ChessBase: US Championship, ronda 9, la pérdida por las notas (2015)", url: "https://en.chessbase.com/post/us-champ-r9-forfeit" },
      { texto: "FIDE: declaración de la Comisión de Árbitros y la Comisión de Reglas (27/05/2015)", url: "https://old.fide.com/component/content/article/1-fide-news/8765-statement-of-arbiters-commission-and-rules-commission.html" },
      { texto: "Leyes del Ajedrez de la FIDE, edición 2023 (Handbook E.I.01)", url: "https://handbook.fide.com/chapter/E012023" }
    ]
  },

  {
    id: "carlsen-inarkiev-2017",
    titulo: "El jaque que nadie vio",
    tema: "Jugada ilegal en relámpago",
    partida: "Magnus Carlsen – Ernesto Inarkiev",
    torneo: "Mundial de Relámpago 2017, Riad, ronda 1",
    fecha: "29 de diciembre de 2017",
    ritmo: "Relámpago: 3 minutos y 2 segundos por jugada",
    resumen: "Una jugada ilegal que el rival no reclama, y después el que la hizo reclama la victoria. Dos árbitros, dos decisiones.",
    hechos: [
      "Riad, primera ronda del Mundial de Relámpago. Carlsen juega con blancas y acaba de dar jaque con 27.Txb7+: el rey negro está en b6 y las negras solo tienen cuatro jugadas legales para salir del jaque.",
      "Inarkiev juega 27...Ce3+, una jugada ilegal: su rey sigue en jaque. Carlsen no se da cuenta, no reclama y contesta 28.Rd3, saliendo del jaque del caballo.",
      "Entonces Inarkiev no hace ninguna jugada: para el reloj, te llama y reclama la victoria, diciendo que 28.Rd3 es ilegal porque Carlsen dejó pasar su jaque sin atender la posición."
    ],
    video: {
      id: "HVQvClUQwEQ",
      titulo: "Carlsen loses but then wins back with an illegal move | World Blitz Championship",
      canal: "Remote Chess Academy",
      momento: "Explica la partida y el incidente, en inglés."
    },
    pasos: [
      {
        pregunta: "Inarkiev reclama la victoria. ¿Qué compruebas primero?",
        opciones: [
          "Cuál fue la jugada ilegal y quién la hizo: 27...Ce3+ dejó al rey negro en jaque, y 28.Rd3 es una jugada legal.",
          "Si Carlsen dejó pasar la ilegal sin reclamar, porque quien no reclama hace ilegal su propia jugada siguiente.",
          "Si los dos reyes quedaron en jaque a la vez, porque entonces la partida termina en tablas en ese mismo momento.",
          "Cuál era la posición antes de 27...Ce3+, para reponerla y que la partida se juegue de nuevo desde ese punto."
        ],
        correcta: 0,
        explicacion: "La única jugada ilegal fue la de Inarkiev. 28.Rd3 cumple el artículo 3: el rey blanco sale del jaque. En rápidas y relámpago, si el rival no reclama y el árbitro no interviene antes de que el rival haga su jugada, «la jugada ilegal se mantiene y la partida continúa» (A.5.2). Ya no se repone la posición: eso es solo cuando se reclama a tiempo. Y lo de los dos reyes en jaque (A.5.4) no aplica: después de 28.Rd3 solo está en jaque el bando que mueve.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 3 y apéndices A.5.2, A.5.4 y B.3"
      },
      {
        pregunta: "¿Qué decides sobre el reclamo de Inarkiev?",
        opciones: [
          "Lo rechazas: la ilegal se mantiene, la partida sigue y las negras, que están en jaque, tienen que salir de él.",
          "Le das la victoria a Inarkiev, porque 28.Rd3 se jugó sobre una posición que no salió de una jugada legal.",
          "Declaras tablas, porque las dos jugadas seguidas dejaron sobre el tablero posiciones que no eran legales.",
          "Le das la victoria a Carlsen en el acto, porque fue Inarkiev quien hizo la primera jugada ilegal de la partida."
        ],
        correcta: 0,
        explicacion: "Reclamar una jugada ilegal es un derecho del rival, no una obligación: si no lo ejerce a tiempo, la jugada se queda (A.5.2) y la posición después de 28.Rd3 es legal. Las negras siguen y tienen que salir del jaque. Ni la victoria para uno ni las tablas tienen apoyo en las Leyes.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), apéndices A.5.2 y B.3"
      },
      {
        pregunta: "Con las Leyes de hoy, ¿qué habría pasado si Carlsen reclamaba justo después de 27...Ce3+, antes de mover?",
        opciones: [
          "Se repone la posición antes de 27...Ce3+, Carlsen recibe un minuto más e Inarkiev hace una jugada legal.",
          "Carlsen gana la partida: en relámpago, una jugada ilegal completada y reclamada a tiempo pierde la partida.",
          "Se repone la posición antes de 27...Ce3+, Carlsen recibe dos minutos más e Inarkiev hace una jugada legal.",
          "Se repone la posición sin tocar el reloj y a Inarkiev solo se le advierte, porque es su primera ilegal."
        ],
        correcta: 0,
        explicacion: "Se vuelve a la posición de justo antes de la irregularidad (7.5.1). Por la primera jugada ilegal, el rival recibe tiempo extra y la segunda del mismo jugador pierde la partida (7.5.5). En rápidas son un minuto en vez de dos (A.3), y el relámpago lo hereda por B.3. Que la primera ilegal pierda era la regla de 2017; dejó de valer el 1 de enero de 2018.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 7.5.1 y 7.5.5, y apéndices A.3 y B.3"
      }
    ],
    desenlace: [
      "El árbitro de la mesa aceptó el reclamo de Inarkiev y Carlsen firmó la derrota.",
      "El árbitro principal, Takis Nikolopoulos, revirtió la decisión: 28.Rd3 era legal, la ilegal era la de Inarkiev y, como Carlsen no la había reclamado, se mantenía. La partida tenía que reanudarse. Inarkiev se negó a seguir jugando y la partida se le dio a Carlsen.",
      "Inarkiev apeló y el Comité de Apelación rechazó la apelación. Reconoció que esa secuencia exacta (que el autor de la ilegal reclame) no estaba prevista en el reglamento, y le devolvió la cuota de apelación porque el reclamo no era frívolo."
    ],
    hoy: "En diciembre de 2017, en rápidas y relámpago una jugada ilegal reclamada a tiempo perdía la partida (apéndice A.4.2 de entonces). Desde el 1 de enero de 2018 la primera jugada ilegal le da tiempo al rival y solo la segunda pierde. Lo que no cambió es lo central de este caso: si nadie la reclama a tiempo, la ilegal se queda.",
    fuentes: [
      { texto: "ChessBase India: la polémica Carlsen–Inarkiev, con el acta de la apelación (2017)", url: "https://chessbase.in/news/Carlsen_Inarkiev_controversy" },
      { texto: "Chess.com: Karjakin leads World Blitz halfway (2017)", url: "https://www.chess.com/news/view/karjakin-leads-world-blitz-halfway-carlsen-2-points-behind" },
      { texto: "The Guardian: la polémica Carlsen–Inarkiev (2018)", url: "https://www.theguardian.com/sport/2018/jan/05/magnus-carlsen-ernesto-inarkiev-controversy" },
      { texto: "Leyes del Ajedrez de la FIDE vigentes en 2017 (Handbook E.I.01, 2017)", url: "https://handbook.fide.com/chapter/E012017" },
      { texto: "Leyes del Ajedrez de la FIDE, edición 2023 (Handbook E.I.01)", url: "https://handbook.fide.com/chapter/E012023" }
    ]
  },

  {
    id: "harika-divya-2026",
    titulo: "El minuto que faltó",
    tema: "Reclamo de tablas incorrecto",
    partida: "Harika Dronavalli – Divya Deshmukh",
    torneo: "Tata Steel Chess India 2026, Relámpago Femenino, ronda 15",
    fecha: "11 de enero de 2026",
    ritmo: "Relámpago: 3 minutos y 2 segundos por jugada",
    resumen: "Un reclamo de triple repetición que no era. La partida se reanuda y a la rival le quedan tres segundos.",
    hechos: [
      "Kolkata, India, relámpago femenino a doble vuelta. Ronda 15: Harika Dronavalli, con blancas, contra Divya Deshmukh. Es un final largo y las dos juegan con muy poco tiempo; a Divya le quedan unos segundos.",
      "Harika pausa el reloj y te llama: reclama tablas por triple repetición.",
      "Revisas la partida y la posición no se repitió tres veces. (Lo comprobamos con la partida completa: ninguna posición aparece tres veces en toda la partida; las que más se repiten salen dos veces.)"
    ],
    videoEnlace: {
      sitio: "X",
      texto: "Chess.com News (antes chess24) publicó en X un video de 58 segundos del momento.",
      url: "https://x.com/chess24com/status/2010321486834491817"
    },
    pasos: [
      {
        pregunta: "Antes de decidir, ¿qué compruebas en un reclamo de triple repetición?",
        opciones: [
          "Que le toque jugar a quien reclama y que la misma posición aparezca por tercera vez, con el mismo turno y los mismos derechos.",
          "Que las mismas jugadas se hayan hecho tres veces seguidas, sin importar qué posición quedó después de cada una de ellas.",
          "Que la rival esté de acuerdo con las tablas: si las acepta, el reclamo es correcto y ya no hace falta revisar la partida.",
          "Que quien reclama haya llevado la planilla al día, porque en relámpago sin planilla no se puede reclamar una repetición."
        ],
        correcta: 0,
        explicacion: "Lo que se repite son posiciones, no jugadas: la misma posición, con el mismo bando al turno, las mismas piezas en las mismas casillas y los mismos derechos de enroque y de captura al paso (9.2.3). Reclama quien tiene el turno (9.2). Si la rival acepta, eso ya es un acuerdo de tablas, no un reclamo. Y en rápidas y relámpago no hace falta anotar: no anotar no hace perder el derecho a reclamar (A.2).",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 9.2 y apéndice A.2"
      },
      {
        pregunta: "El reclamo es incorrecto. ¿Qué decides?",
        opciones: [
          "La partida sigue y Divya recibe un minuto más en su reloj, antes de volver a ponerlo en marcha.",
          "La partida sigue y Divya recibe dos minutos más en su reloj, antes de volver a ponerlo en marcha.",
          "La partida sigue y a Harika se le resta un minuto de su reloj, por haberla detenido sin razón.",
          "La partida sigue sin cambios en el reloj, y a Harika se le hace una advertencia por el reclamo."
        ],
        correcta: 0,
        explicacion: "Si el reclamo es incorrecto, se le suma tiempo a la rival y la partida continúa (9.5.3). En rápidas son un minuto en vez de dos (A.3), y el relámpago lo hereda por B.3. La compensación no queda a criterio del árbitro, y se suma a la rival: no se le quita a quien reclamó. Si el torneo juega con las Reglas de Competición (B.2), hay que mirar lo que anunció su reglamento. Además, si Harika reclamó declarando una jugada, tiene que hacerla.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 9.5.3 y apéndices A.3 y B.3"
      },
      {
        pregunta: "¿Qué haces antes de reanudar la partida?",
        opciones: [
          "Sumas el minuto al reloj de Divya, compruebas que la posición sea la correcta y entonces pones el reloj en marcha.",
          "Pones el reloj en marcha enseguida: a Divya le quedan tres segundos y cada segundo con el reloj parado la perjudica.",
          "Pones el reloj en marcha y le sumas el minuto a Divya cuando termine la partida, para no interrumpirla otra vez.",
          "Le preguntas a Divya si quiere el minuto o si prefiere seguir sin él, para no enfriar el ritmo que llevaba la partida."
        ],
        correcta: 0,
        explicacion: "El tiempo se ajusta antes de reanudar, y es el árbitro quien decide cuándo se reanuda (6.11.3). Con el reloj parado nadie pierde tiempo, así que no hay apuro que justifique saltarse el ajuste. Y si la partida termina sin que se haya corregido, ese minuto ya no se puede devolver.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 9.5.3 y 6.11.3"
      }
    ],
    desenlace: [
      "La partida se reanudó sin el tiempo extra: a Divya le quedaban unos tres segundos. Terminó en tablas en la jugada 67.",
      "Después de la partida, Divya fue a los árbitros a señalar que no le habían dado el tiempo que le correspondía. Las crónicas del torneo que revisamos no cuentan qué le respondieron."
    ],
    fuentes: [
      { texto: "El video en X, de Chess.com News (antes chess24), 11/01/2026", url: "https://x.com/chess24com/status/2010321486834491817" },
      { texto: "The Week in Chess: Tata Steel India Rapid & Blitz 2026, con las partidas", url: "https://theweekinchess.com/chessnews/events/tata-steel-india-rapid-blitz-2026" },
      { texto: "ChessBase India: crónica de las rondas 10 a 18 del relámpago", url: "https://chessbase.in/news/Tata-Steel-Blitz-2026-Round-10-18-report" },
      { texto: "Leyes del Ajedrez de la FIDE, edición 2023 (Handbook E.I.01)", url: "https://handbook.fide.com/chapter/E012023" }
    ]
  },

  {
    id: "dubov-nepomniachtchi-2023",
    titulo: "El baile de los caballos",
    tema: "Tablas pactadas y desprestigio",
    partida: "Daniil Dubov – Ian Nepomniachtchi",
    torneo: "Mundial de Relámpago 2023, Samarcanda, ronda 11",
    fecha: "29 de diciembre de 2023",
    ritmo: "Relámpago: 3 minutos y 2 segundos por jugada",
    resumen: "Trece jugadas moviendo solo los caballos, de ida y vuelta, y tablas. En ese torneo las tablas cortas estaban permitidas.",
    hechos: [
      "Samarcanda, Uzbekistán, ronda 11 del Mundial de Relámpago. En este torneo las tablas cortas no están prohibidas: el reglamento no limita cuándo se pueden acordar.",
      "Dubov y Nepomniachtchi juegan: 1.Cf3 Cf6 2.Cd4 Cd5 3.Cb3 Cb6 4.Cc3 Cc6 5.Ce4 Ce5 6.Cg5 Cg4 7.Cf3 Cf6 8.Cg1 Cg8 9.Cc5 Cc4 10.Ca4 Ca5 11.Cc3 Cc6 12.Cb1 Cb8 13.Cf3, y acuerdan tablas. Solo movieron los caballos, y los devolvieron varias veces a sus casillas de salida.",
      "Firman la planilla. Eres el árbitro principal."
    ],
    video: {
      id: "NFCHcUkkZvU",
      titulo: "El Baile de los Caballos 🐴",
      canal: "Chess.com ES",
      momento: "Es un video corto con la partida entera."
    },
    pasos: [
      {
        pregunta: "¿Qué compruebas antes de decidir si hay algo que sancionar?",
        opciones: [
          "Si el reglamento del torneo limita las tablas y si hay indicios de que el resultado se pactó antes de jugar.",
          "Cuántas jugadas duró: unas tablas antes de la jugada 30 son una infracción en cualquier torneo de la FIDE.",
          "Nada más: firmaron la planilla de común acuerdo y el resultado ya no es un asunto que le toque al árbitro.",
          "Si las tablas se ofrecieron como se debe: después de hacer la jugada y antes de apretar el reloj de ajedrez."
        ],
        correcta: 0,
        explicacion: "Acordar tablas durante la partida es legal (5.2.3), y es el reglamento del torneo el que puede prohibirlo o limitarlo (9.1.1). Lo que no se puede es un resultado pactado de antemano que desprestigie el ajedrez (11.1). La forma de ofrecer las tablas no es lo que está en juego aquí, y la planilla firmada no le quita al árbitro el deber de actuar en el interés de la competición (12.2.2).",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 5.2.3, 9.1.1, 11.1 y 12.2.2"
      },
      {
        pregunta: "Te convences de que el resultado estaba pactado de antemano. ¿Qué decides?",
        opciones: [
          "Aplicas el 11.1 a los dos jugadores y les reduces a cero los puntos que sacaron en esa partida.",
          "Mandas a repetir la partida en ese mismo momento, esta vez con el compromiso de jugarla en serio.",
          "Le das la victoria al jugador con blancas, porque fue el primero en mover un caballo de ida y vuelta.",
          "Expulsas a los dos del torneo, porque un resultado pactado es lo más grave que puede hacer un jugador."
        ],
        correcta: 0,
        explicacion: "Desprestigiar el ajedrez está prohibido (11.1), y entre las sanciones del árbitro está reducir los puntos del infractor en esa partida (12.9.5). Si los dos son responsables, la sanción es para los dos: 0–0. Repetir la partida no está entre las sanciones posibles, darle el punto a uno castiga solo a uno, y la expulsión (12.9.9) es desproporcionada para este caso.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 11.1 y 12.9"
      },
      {
        pregunta: "Decidiste el 0–0. ¿Qué más te toca hacer?",
        opciones: [
          "Comunicarlo cuanto antes, por escrito y con los artículos en que te basas, y decirles que pueden apelar.",
          "Esperar a que termine la jornada para anunciarlo, y así no interrumpir las demás partidas del torneo.",
          "No admitir ninguna apelación, porque los dos firmaron la planilla con el resultado de tablas acordado.",
          "Anunciarlo en voz alta en la sala sin citar artículos, porque en un relámpago no da tiempo para más."
        ],
        correcta: 0,
        explicacion: "Cualquier decisión del árbitro se puede apelar, aunque los jugadores hayan firmado la planilla, salvo que el reglamento del torneo diga otra cosa (11.10). Para poder revisarla, la decisión tiene que decir en qué se basa. Y conviene tomarla pronto: en este caso, el Comité de Apelación dijo que habría sido mejor decidir antes.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 11.10"
      }
    ],
    desenlace: [
      "El árbitro principal, Ivan Syrový, les dejó la partida en 0–0 a los dos. Dijo que, a su juicio, ambos eran responsables y habían pactado el resultado, y que su opinión se basaba en las jugadas que hicieron. Se apoyó en los artículos 11.1 y 12.9.5.",
      "Los dos apelaron por separado. El Comité de Apelación rechazó las dos apelaciones. Explicó que en ese torneo las tablas cortas no estaban prohibidas y no se consideraban desprestigio, pero las claramente pactadas sí: se veía a los jugadores en un video hablando del resultado antes de empezar. Lo comparó con un partido de fútbol en el que ningún equipo cruza la mitad de la cancha.",
      "El Comité agregó que las Leyes no definen «desprestigio», así que la decisión queda en manos del árbitro principal, y que habría sido mejor tomarla antes."
    ],
    fuentes: [
      { texto: "FIDE: arranca el Mundial de Relámpago 2023, con la decisión del árbitro", url: "https://www.fide.com/world-blitz-championship-2023-starts-in-samarkand/" },
      { texto: "FIDE: informe del Comité de Apelación (PDF)", url: "https://www.fide.com/docs/decisions-resolutions/AC%20report.pdf" },
      { texto: "ChessBase: World Rapid & Blitz 2023, día 4", url: "https://en.chessbase.com/post/world-rapid-blitz-2023-d4" },
      { texto: "Leyes del Ajedrez de la FIDE, edición 2023 (Handbook E.I.01)", url: "https://handbook.fide.com/chapter/E012023" }
    ]
  },

  {
    id: "carlsen-jeans-2024",
    titulo: "Los jeans del campeón",
    tema: "Código de vestimenta y reglamento del torneo",
    partida: "Magnus Carlsen",
    torneo: "Mundial de Rápidas 2024, Nueva York",
    fecha: "27 de diciembre de 2024",
    ritmo: "Rápidas",
    resumen: "El número uno del mundo llega a jugar en jeans, que el código de vestimenta del torneo prohíbe. No es una regla de las Leyes del Ajedrez.",
    hechos: [
      "Nueva York, segundo día del Mundial de Rápidas. El reglamento del torneo tiene un código de vestimenta, y los jeans están prohibidos de forma explícita. Ese mismo día, a Ian Nepomniachtchi ya lo multaron por llevar zapatos deportivos: se cambió y siguió jugando.",
      "Magnus Carlsen, el número uno del mundo, está jugando con jeans. Después de la ronda 7 te toca hablar con él."
    ],
    video: {
      id: "FOpwHFlevMY",
      titulo: "Magnus Carlsen's Jeans Gambit | The Complete Story",
      canal: "ChessBase India",
      momento: "Cuenta la historia completa, en inglés."
    },
    pasos: [
      {
        pregunta: "Antes de hablar con Carlsen, ¿qué compruebas?",
        opciones: [
          "Que el código de vestimenta y su sanción estén en el reglamento publicado antes, y quién decide si hay disputa.",
          "Qué artículo de las Leyes del Ajedrez prohíbe los jeans y cuánto tiempo hay que descontarle por la infracción.",
          "Si su rival se siente molesto por la ropa, porque solo entonces la vestimenta es una falta que se sanciona.",
          "Cuánto le vas a cobrar según lo que te parezca justo, porque el monto de una multa lo fija el árbitro en sala."
        ],
        correcta: 0,
        explicacion: "Las Leyes del Ajedrez no regulan la ropa (lo más cercano, el 11.3.3, es revisarla en busca de aparatos electrónicos): el código de vestimenta es del reglamento del torneo. Una multa solo se puede poner si se anunció de antemano (12.9.7). Y el reglamento de este torneo decía quién decide en caso de disputa sobre la ropa: el Delegado Técnico de la FIDE (art. 4.10.1.4).",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 12.9.7, y reglamento del torneo, art. 4.10.1"
      },
      {
        pregunta: "Le pones la multa y le pides que se cambie. Se niega. ¿Qué decides?",
        opciones: [
          "Lo dejas fuera del emparejamiento de la ronda siguiente, como prevé el reglamento, sin expulsarlo del torneo.",
          "Le das por perdida la partida que está jugando, porque negarse a cambiarse es una negativa persistente.",
          "Lo expulsas del torneo, porque desobedecer una orden del árbitro principal es la falta más grave que hay.",
          "Lo dejas seguir así porque es el campeón del mundo, y sin él el torneo perdería mucho de su interés."
        ],
        correcta: 0,
        explicacion: "Entre las sanciones del árbitro está excluir a un jugador de una o más rondas (12.9.8), y fue lo que previó el reglamento. Declarar perdida una partida castigaría una falta de vestimenta como si fuera de juego, y la expulsión (12.9.9) es desproporcionada. Y la regla vale igual para todos: a Nepomniachtchi le aplicaron la misma ese día.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 12.9.8, y reglamento del torneo, art. 4.10"
      },
      {
        pregunta: "Carlsen se retira del torneo. ¿Qué te toca hacer?",
        opciones: [
          "Dejar por escrito los hechos y la norma aplicada, decirle que puede apelar y avisar a la organización.",
          "Nada más: si el jugador se retira, en el informe del torneo ya no queda nada que anotar sobre el caso.",
          "Cambiar la regla para el día siguiente, para que no le vuelva a pasar lo mismo a ningún otro jugador.",
          "Discutirlo con él frente a todos en la sala, para que se vea que la regla es igual para cualquiera."
        ],
        correcta: 0,
        explicacion: "Las decisiones del árbitro se pueden apelar (11.10); en este torneo, cada protesta llevaba un depósito (art. 4.13.2 del reglamento). El retiro de un jugador tiene consecuencias y se registra. Y cambiar el reglamento no le toca al árbitro: en este caso lo hizo la FIDE.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 11.10, y reglamento del torneo, art. 4.13.2"
      }
    ],
    desenlace: [
      "El árbitro principal, Alex Holowczak, contó que después de la ronda 7 le pusieron a Carlsen una multa de 200 dólares y le dieron a elegir: cambiarse antes de la ronda 9 o no ser emparejado en ella. Carlsen respondió que se cambiaría al día siguiente, pero le exigieron hacerlo en ese momento. No lo emparejaron en la ronda 9; no lo expulsaron: podía volver en la ronda 10.",
      "Carlsen se retiró de las rápidas y anunció que tampoco jugaría el relámpago. La FIDE dijo que la regla se había aplicado de forma imparcial y por igual a todos los jugadores.",
      "Dos días después, el presidente de la FIDE, Arkady Dvorkovich, dijo que la aplicación había sido legal y coherente, pero que se había percibido como desproporcionada, y dio más margen a los oficiales para el relámpago: se permitían pequeñas desviaciones elegantes, como jeans que combinen con la chaqueta. Carlsen volvió, jugó el relámpago con jeans y terminó como cocampeón junto a Nepomniachtchi."
    ],
    hoy: "Para el Mundial de 2025 la FIDE cambió el código: se permiten jeans clásicos sin roturas, y las faltas se dividen en menores y mayores. En una falta menor, la primera vez se paga el 5 % del premio (mínimo 300 euros) y se puede terminar el día sin cambiarse.",
    fuentes: [
      { texto: "FIDE: comunicado sobre la infracción del código de vestimenta (27/12/2024)", url: "https://www.fide.com/fide-statement-regarding-magnus-carlsens-dress-code-breach/" },
      { texto: "Chess.com: Mundial de Rápidas 2024, día 2, con lo que explicó el árbitro principal", url: "https://www.chess.com/news/view/2024-fide-world-rapid-chess-championship-day-2" },
      { texto: "FIDE: declaración del presidente sobre el código de vestimenta (29/12/2024)", url: "https://www.fide.com/statement-by-fide-president-on-dress-code-rules-for-rapid-and-blitz-championships/" },
      { texto: "Reglamento del Mundial de Rápidas y Relámpago 2024 (PDF)", url: "https://handbook.fide.com/files/handbook/wrbc_regulations_2024_open.pdf" },
      { texto: "Chess.com: Carlsen confirma que juega el Mundial de Relámpago", url: "https://www.chess.com/news/view/breaking-magnus-carlsen-makes-u-turn-confirms-world-blitz-championship-participation" },
      { texto: "FIDE: el código de vestimenta del Mundial de Rápidas y Relámpago 2025", url: "https://www.fide.com/fide-world-rapid-and-blitz-championship-dress-code-requirements/" }
    ]
  },

  {
    id: "rausis-telefono-2019",
    titulo: "El teléfono en el baño",
    tema: "Aparatos electrónicos y juego limpio",
    partida: "Una partida de Igors Rausis (las fuentes no dicen contra quién)",
    torneo: "Open de Estrasburgo 2019",
    fecha: "julio de 2019",
    resumen: "Un gran maestro de 58 años sube de 2518 a 2686 de Elo. En pleno torneo, en el baño que acaba de usar aparece un teléfono.",
    hechos: [
      "La Comisión de Juego Limpio de la FIDE lleva meses vigilando a Igors Rausis: a los 58 años su Elo subió de unos 2518 a 2686, casi siempre ganándoles a rivales mucho más débiles.",
      "Durante una partida del Open de Estrasburgo, Rausis va al baño. En el baño que acaba de usar aparece un teléfono, y circula una foto de él sentado allí mirando un celular.",
      "Supongamos que eres el árbitro principal, que la partida todavía no ha terminado y que te traen el teléfono."
    ],
    pasos: [
      {
        pregunta: "Te traen el teléfono encontrado en el baño. ¿Qué tienes que comprobar?",
        opciones: [
          "Si el teléfono es del jugador: el baño es parte del recinto de juego, y puedes revisar su ropa y sus bolsos en privado.",
          "Si el jugador lo usó en el tablero: lo que tenga guardado en el baño queda fuera del recinto de juego y no cuenta.",
          "Si el teléfono estaba encendido: un aparato apagado se puede tener en cualquier lugar sin que el árbitro lo autorice.",
          "Nada: la persona que encontró el teléfono tiene que presentar el reclamo por escrito, y solo entonces lo revisas."
        ],
        correcta: 0,
        explicacion: "El recinto de juego incluye los baños (11.2.1), y en él está prohibido tener cualquier aparato electrónico que el árbitro no haya autorizado (11.3.2). Para comprobarlo, el árbitro puede revisar en privado la ropa, los bolsos y demás objetos del jugador (11.3.3). Que el aparato esté apagado no cambia la regla, y el árbitro no necesita un reclamo para actuar.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 11.2.1, 11.3.2 y 11.3.3"
      },
      {
        pregunta: "El jugador firma una declaración: el teléfono es suyo y lo usó durante la partida. ¿Qué decides?",
        opciones: [
          "Partida perdida para el jugador y ganada para su rival: tenía un aparato en el recinto y lo usó para consultar.",
          "Le quitas el teléfono y le descuentas tiempo del reloj, porque es su primera falta en el torneo y no hay otra.",
          "Suspendes la partida y la mandas a repetir otro día, con otro rival y con un control a la entrada del recinto.",
          "La partida sigue: el teléfono estaba en el baño y no encima del jugador, así que no hay ninguna falta que sancionar."
        ],
        correcta: 0,
        explicacion: "Si es evidente que un jugador tiene un aparato así en el recinto, pierde la partida y su rival gana (11.3.2.2). Además, usarlo para consultar es usar una fuente de información prohibida (11.3.1). Descontarle tiempo o repetir la partida no son la sanción que fija la Ley para este caso.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 11.3.1 y 11.3.2.2"
      },
      {
        pregunta: "Ya resolviste la partida. ¿Qué te toca hacer después?",
        opciones: [
          "Dejar por escrito los hechos, guardar la declaración y pasar el caso a la FIDE, que decide la sanción de fondo.",
          "Suspenderlo seis años de todos los torneos FIDE: es la sanción que corresponde por hacer trampa con un teléfono.",
          "Quitarle el título de gran maestro en ese mismo momento, antes de que pueda jugar la ronda siguiente del torneo.",
          "Nada más: con la partida perdida el caso queda cerrado, y lo que pase después ya no le importa a la FIDE."
        ],
        correcta: 0,
        explicacion: "Lo más que puede hacer el árbitro dentro de un torneo es expulsar al jugador de la competición (12.9.9). Una suspensión por años o quitar un título no le tocan al árbitro: los decide la FIDE, por eso el árbitro documenta los hechos y le pasa el caso.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 12.9"
      }
    ],
    desenlace: [
      "Rausis firmó una declaración en la que reconoció que el teléfono era suyo y que lo usó durante la partida. Las fuentes no coinciden en qué pasó en el torneo: una dice que se retiró y otra que lo suspendieron, y no se encontró qué resultado se anotó en esa partida.",
      "En diciembre de 2019, la Comisión de Ética de la FIDE lo sancionó con seis años sin jugar torneos FIDE presenciales y le quitó el título de gran maestro. Rausis confesó haber hecho trampa cuatro veces entre 2015 y 2019."
    ],
    fuentes: [
      { texto: "Chess.com: GM Igors Rausis Under Cheating Investigation (2019)", url: "https://www.chess.com/news/view/igors-rausis-58-under-investigation-of-cheating" },
      { texto: "FIDE: la Comisión de Ética anuncia las sanciones contra Igor Rausis (5/12/2019)", url: "https://www.fide.com/fide-ethics-commission-announces-the-sanctions-against-igor-rausis" },
      { texto: "Leyes del Ajedrez de la FIDE, edición 2023 (Handbook E.I.01)", url: "https://handbook.fide.com/chapter/E012023" }
    ]
  },

  {
    id: "hou-yifan-espera-2009",
    titulo: "En la sala, pero no en la silla",
    tema: "Tiempo de espera",
    partida: "Liang Chong – Hou Yifan",
    torneo: "Campeonato Individual de China 2009, ronda 8",
    fecha: "2009",
    ritmo: "Clásicas",
    resumen: "Una jugadora de 15 años está en la sala con la planilla llena. Pero cuando empieza la ronda no está sentada ante su tablero.",
    hechos: [
      "Xinghua, Campeonato Individual de China. El reglamento aplica la «tolerancia cero»: quien no está ante su tablero cuando empieza la ronda, pierde.",
      "La ronda 8 empieza a las 14:00:00. Hou Yifan, de 15 años, está en la sala de juego: ya llenó los datos de su planilla y espera el inicio. Pero en el momento de empezar no está sentada frente a su tablero."
    ],
    pasos: [
      {
        pregunta: "Empieza la ronda y Hou Yifan no está en su silla. ¿Qué tienes que comprobar?",
        opciones: [
          "Qué tiempo de espera fija el reglamento del torneo y si ella estaba ante su tablero a la hora de inicio.",
          "Si está dentro de la sala de juego: quien ya entró al recinto cuenta como presente aunque no esté sentado.",
          "Si ya llenó su planilla: con los datos anotados, la jugadora queda inscrita como presente en esa partida.",
          "Si su rival ya hizo la primera jugada, porque el tiempo de espera empieza a contar desde ese momento."
        ],
        correcta: 0,
        explicacion: "El reglamento del torneo fija el tiempo de espera de antemano; si no lo fija, es cero (6.7.1). Y la Ley habla de llegar al tablero, no a la sala: estar en el recinto o tener la planilla llena no cuenta como haber llegado.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 6.7.1"
      },
      {
        pregunta: "El tiempo de espera es cero y ella llegó al tablero después de la hora. ¿Qué decides?",
        opciones: [
          "Partida perdida para Hou Yifan: llegó al tablero después del tiempo de espera, que en este torneo era cero.",
          "Que juegue sin penalización: estaba en la sala de juego y su planilla ya tenía todos los datos anotados.",
          "Que juegue, pero con el tiempo que tardó en sentarse descontado de su reloj, como si hubiera llegado tarde.",
          "Esperarla 15 minutos, porque es el tiempo de espera que se usa en la mayoría de los torneos del mundo."
        ],
        correcta: 0,
        explicacion: "Quien llega al tablero después del tiempo de espera pierde la partida (6.7.1). Hoy la Ley agrega «salvo que el árbitro decida otra cosa», un margen que la tolerancia cero de 2009 no daba; aun así, con tiempo de espera cero la decisión de base es la pérdida. Esperar 15 minutos solo valdría si el reglamento lo dijera.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 6.7.1"
      },
      {
        pregunta: "Hou Yifan protesta: estaba en la sala desde antes. ¿Qué haces?",
        opciones: [
          "Mantienes la decisión, anotas la partida como ganada por incomparecencia y le dices que puede apelar.",
          "Cambias la decisión y los pones a jugar, porque una protesta de la jugadora te obliga a revisar el caso.",
          "Anotas tablas para no perjudicar a ninguna de las dos, porque la jugadora sí estaba dentro del recinto.",
          "Mandas a jugar la partida otro día, después de la última ronda, con el mismo color y el mismo ritmo."
        ],
        correcta: 0,
        explicacion: "Las decisiones del árbitro se pueden apelar, salvo que el reglamento del torneo diga otra cosa (11.10). Ninguna Ley prevé anotar tablas ni aplazar la partida por una incomparecencia.",
        fuente: "Leyes del Ajedrez 2023 (Handbook E.I.01), art. 6.7.1 y 11.10"
      }
    ],
    desenlace: [
      "Hou Yifan perdió la partida por incomparecencia.",
      "En la última ronda del mismo campeonato pasó lo mismo al rival de Ding Liren: no estaba sentado al empezar la partida, y el árbitro le dio la victoria a Ding, que así fue campeón de China a los 16 años sin hacer una jugada."
    ],
    hoy: "Con tiempo de espera cero el resultado sería el mismo, pero hoy el art. 6.7.1 le permite al árbitro decidir otra cosa. Por eso conviene que las bases del torneo digan cuál es el tiempo de espera.",
    fuentes: [
      { texto: "ChessBase: Chinese Championship, decision by default (9/6/2009)", url: "https://en.chessbase.com/post/chinese-championship-decision-by-default" },
      { texto: "Chess.com: Ding Liren (16) new Chinese Champion after surreal finish", url: "https://www.chess.com/news/view/ding-liren-16-new-chinese-champion-after-surreal-finish" },
      { texto: "Leyes del Ajedrez de la FIDE, edición 2023 (Handbook E.I.01)", url: "https://handbook.fide.com/chapter/E012023" }
    ]
  }

];

/*! rev bfb5bbb0d2d82f9f */
