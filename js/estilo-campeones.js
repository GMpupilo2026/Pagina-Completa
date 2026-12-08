/* ===== Ajedrez Integral — ¿Qué campeón mundial juega como tú? (estilo-campeon.html) =====
 *
 * Un test de 30 preguntas para hacer en clase: situaciones de partida y
 * gustos, sin tablero, y al final el estilo de juego y la campeona o el
 * campeón mundial que más se le parece.
 *
 * No reemplaza a la prueba de estilo de la Academia (entreno/estilo.html),
 * que mide con posiciones de verdad y dos jugadas que Stockfish valora igual.
 * Este test pregunta lo que la persona DICE que haría: sirve para abrir la
 * charla en clase y para que cada uno se reconozca en un campeón. Por eso no
 * lleva ninguna posición: «Ninguna posición de ajedrez se inventa», y una
 * situación descrita en palabras no promete una evaluación.
 *
 * CÓMO SE MIDE (lo que lo hace preciso):
 *   - Cinco ejes, seis preguntas cada uno; cada eje con un polo + y uno −.
 *   - Cada pregunta tiene cuatro respuestas: dos hacia cada polo, una fuerte
 *     (±2) y una suave (±1). Así no solo cuenta hacia dónde va, también
 *     cuánto. Algunas respuestas suman además ±1 a otro eje (pedir un mate
 *     con sacrificios dice algo de atacar Y de dar material).
 *   - El orden de las cuatro respuestas cambia de pregunta en pregunta: la
 *     más atrevida no está siempre arriba (se elegiría por posición).
 *   - La nota de un eje es la suma de lo elegido entre lo máximo que suman
 *     sus seis preguntas (12), recortada a −1..+1. Lo máximo sale de los
 *     datos, no se escribe.
 *   - El campeón es el más cercano en los cinco ejes (distancia euclídea);
 *     la afinidad es esa distancia en porcentaje (100 = idéntico). Se
 *     muestran también el segundo y el tercero, y la campeona y el campeón
 *     más cercanos, para que nadie se quede sin uno de su lado.
 *
 * Los perfiles de los campeones resumen cómo describen su juego los libros
 * de historia del ajedrez; son una caricatura de cinco números, no una
 * medición de sus partidas. Van todos los campeones mundiales indiscutidos y
 * las campeonas de estilo más conocido (no todas: de algunas hay poco escrito
 * sobre su juego, y un perfil inventado sería peor que ninguno).
 *
 *   EstiloCampeones.VERSION, .PREGUNTAS, .EJES, .CAMPEONES
 *   EstiloCampeones.medir(respuestas)   → { ejes: {eje: -1..1}, lista }
 *       respuestas: un índice de respuesta (0..3) por pregunta, en orden
 *   EstiloCampeones.parecidos(perfil)   → campeones de más a menos parecido,
 *       cada uno con { distancia, afinidad }
 *   EstiloCampeones.estilo(perfil)      → { nombre, resumen, rasgos[] }
 *   EstiloCampeones.resultado(respuestas) → todo lo anterior junto
 *
 * Ver «¿Qué campeón mundial juega como tú?» en docs/decisiones/entrenamiento.md.
 * Lo comprueba herramientas/verificar-estilo-campeon.js.
 */
(function (raiz) {
  "use strict";

  /* Sube si cambian las preguntas, sus pesos o un perfil: las filas
   * guardadas en public.estilo_campeon llevan su versión, y una vieja no se
   * vuelve a leer con la regla nueva (como el diagnóstico). */
  const VERSION = 1;

  const EJES = {
    ataque:   { nombre: "Ataque al rey",       mas: "Atacar al rey",                 menos: "Maniobrar con calma" },
    riesgo:   { nombre: "Riesgo",              mas: "Complicar y arriesgar",         menos: "Jugar seguro" },
    apertura: { nombre: "Tipo de posición",    mas: "Abrir el juego",                menos: "Mantenerlo cerrado" },
    cambios:  { nombre: "Cambios",             mas: "Cambiar piezas y ir al final",  menos: "Mantener las piezas" },
    material: { nombre: "Material",            mas: "Dar material por la iniciativa", menos: "Quedarse con el material" },
  };
  const LISTA = Object.keys(EJES);

  /* Cada respuesta: [texto, { eje: peso, ... }]. La primera clave es su eje. */
  const PREGUNTAS = [
    // ---------- 1 a 6 ----------
    { eje: "ataque", texto: "Tu rival enrocó corto y sus piezas están lejos de su rey. ¿Qué haces?", respuestas: [
      ["Mejoro primero mi pieza peor colocada y espero el momento.", { ataque: -1 }],
      ["Llevo mis piezas hacia su rey y preparo un ataque directo.", { ataque: 2 }],
      ["Busco una debilidad en el otro flanco y juego allá.", { ataque: -2 }],
      ["Adelanto los peones de ese lado para abrirle el enroque.", { ataque: 1, riesgo: 1 }],
    ] },
    { eje: "riesgo", texto: "Puedes elegir entre una jugada segura que deja la partida igualada y otra que lleva a una posición muy complicada que no alcanzas a calcular hasta el final. ¿Cuál juegas?", respuestas: [
      ["La complicada, sin dudarlo: ahí es donde se ganan las partidas.", { riesgo: 2 }],
      ["La segura: no me gusta jugar a ciegas.", { riesgo: -2 }],
      ["La complicada, si veo que mi rival tiene poco tiempo en el reloj.", { riesgo: 1 }],
      ["La segura, salvo que esté obligado a ganar.", { riesgo: -1 }],
    ] },
    { eje: "apertura", texto: "Con las piezas blancas, ¿cómo te gusta empezar la partida?", respuestas: [
      ["1.d4, buscando una partida de maniobras.", { apertura: -1 }],
      ["1.e4 y, si puedo, un gambito para abrir líneas cuanto antes.", { apertura: 2, material: 1 }],
      ["1.c4 o 1.Cf3, sin mostrar mis planes todavía.", { apertura: -2, riesgo: -1 }],
      ["1.e4, buscando piezas activas y juego abierto.", { apertura: 1 }],
    ] },
    { eje: "cambios", texto: "Tu rival te ofrece cambiar las damas en una posición igualada. ¿Qué haces?", respuestas: [
      ["La evito si puedo: con damas pasan más cosas.", { cambios: -1 }],
      ["La acepto si me deja con algo un poco mejor en el final.", { cambios: 1 }],
      ["Nunca: la dama es mi mejor pieza para atacar.", { cambios: -2, ataque: 1 }],
      ["La acepto con gusto: me encantan los finales.", { cambios: 2 }],
    ] },
    { eje: "material", texto: "Puedes sacrificar un caballo y el rey rival queda al descubierto, pero no puedes calcular si el ataque gana. ¿Lo haces?", respuestas: [
      ["Sí: un rey desnudo vale más que un caballo.", { material: 2, riesgo: 1 }],
      ["No: sin estar seguro, no regalo una pieza.", { material: -2 }],
      ["Solo si tengo varias piezas listas para seguir el ataque.", { material: 1 }],
      ["Prefiero buscar otra forma de atacar sin entregar nada.", { material: -1 }],
    ] },
    { eje: "ataque", texto: "Cuando miras una partida de grandes maestros, ¿qué te emociona más?", respuestas: [
      ["Una maniobra larga que va ahogando poco a poco al rival.", { ataque: -2 }],
      ["Un ataque bien preparado que termina rompiendo el enroque.", { ataque: 1 }],
      ["Una jugada tranquila que lo deja todo listo para el final.", { ataque: -1, cambios: 1 }],
      ["Un mate con sacrificios espectaculares.", { ataque: 2, material: 1 }],
    ] },
    // ---------- 7 a 12 ----------
    { eje: "riesgo", texto: "Vas ganando por un peón y te quedan pocos minutos en el reloj. ¿Qué haces?", respuestas: [
      ["Cambio piezas para llegar a un final seguro.", { riesgo: -2, cambios: 1 }],
      ["Complico todo: que mi rival también sufra con el reloj.", { riesgo: 2 }],
      ["Sigo con calma, jugada a jugada, sin buscar nada raro.", { riesgo: -1 }],
      ["Busco rematar la partida ya, aunque deje algo atrás.", { riesgo: 1, ataque: 1 }],
    ] },
    { eje: "apertura", texto: "Hay una cadena de peones bloqueada en el centro. ¿Qué te gusta hacer?", respuestas: [
      ["Romperla con un golpe de peón aunque cueste algo, para abrir columnas.", { apertura: 2 }],
      ["Maniobrar mis piezas detrás de la cadena hacia las mejores casillas.", { apertura: -2 }],
      ["Prepararlo todo con calma y romperla cuando me convenga.", { apertura: 1 }],
      ["Dejarla así y buscar mi juego en un flanco.", { apertura: -1 }],
    ] },
    { eje: "cambios", texto: "Vas un peón arriba en el medio juego. ¿Cuál es tu plan?", respuestas: [
      ["Cambiar todas las piezas que pueda: el final es mío.", { cambios: 2 }],
      ["Mantener las piezas y seguir presionando para ganar más.", { cambios: -2 }],
      ["Cambiar alguna pieza si eso calma el juego del rival.", { cambios: 1, riesgo: -1 }],
      ["No cambiar por cambiar: solo si me queda mejor.", { cambios: -1 }],
    ] },
    { eje: "material", texto: "Tu rival te ofrece un gambito: un peón gratis a cambio de que él se desarrolle más rápido. ¿Qué haces?", respuestas: [
      ["Lo tomo y lo devuelvo cuando me convenga.", { material: -1 }],
      ["No lo tomo: prefiero desarrollarme yo también.", { material: 1, riesgo: -1 }],
      ["Lo tomo y me defiendo: un peón es un peón.", { material: -2 }],
      ["No lo tomo y busco un contragolpe que también cueste material.", { material: 2, riesgo: 1 }],
    ] },
    { eje: "ataque", texto: "Tienes un alfil y la dama apuntando al enroque de tu rival. ¿Qué haces?", respuestas: [
      ["Sumo más piezas al ataque antes de dar el golpe.", { ataque: 1 }],
      ["Uso esa presión para ganar ventajas en otra parte del tablero.", { ataque: -2 }],
      ["Lanzo ya el ataque, con todo lo que tengo.", { ataque: 2, riesgo: 1 }],
      ["Mantengo la presión, pero sigo mejorando el resto de mis piezas.", { ataque: -1 }],
    ] },
    { eje: "riesgo", texto: "En la última ronda de un torneo, te basta un empate para quedar campeón. ¿Cómo juegas?", respuestas: [
      ["Juego a ganar igual: es como mejor juego.", { riesgo: 2 }],
      ["Juego tranquilo, sin buscar complicaciones.", { riesgo: -1 }],
      ["Elijo la apertura más sólida que conozco y no me arriesgo en nada.", { riesgo: -2 }],
      ["Juego normal, y si mi rival se arriesga, lo castigo.", { riesgo: 1 }],
    ] },
    // ---------- 13 a 18 ----------
    { eje: "apertura", texto: "¿Qué pareja de piezas menores prefieres tener?", respuestas: [
      ["Dos caballos: saltan bien en posiciones trabadas.", { apertura: -2 }],
      ["La pareja de alfiles, en un tablero abierto.", { apertura: 2 }],
      ["Un caballo bien apoyado en una casilla fuerte.", { apertura: -1 }],
      ["Un alfil largo apuntando por una diagonal abierta.", { apertura: 1, ataque: 1 }],
    ] },
    { eje: "cambios", texto: "¿Qué parte de la partida disfrutas más?", respuestas: [
      ["El medio juego, cuando hay muchas piezas y todo está en tensión.", { cambios: -2 }],
      ["La apertura, cuando preparo mis trampas y planes.", { cambios: -1 }],
      ["El final, cuando cada peón cuenta y hay que pensar con precisión.", { cambios: 2 }],
      ["El paso del medio juego al final, cuando decido qué cambiar.", { cambios: 1 }],
    ] },
    { eje: "material", texto: "Puedes entregar una torre por un alfil (perder «la calidad») y quedarte con una posición que domina todo el tablero. ¿Lo haces?", respuestas: [
      ["Sí, sin pensarlo mucho: la posición manda.", { material: 2 }],
      ["Lo pienso bien, pero si las casillas son mías, sí.", { material: 1 }],
      ["Solo si no tengo otra forma de mejorar.", { material: -1 }],
      ["No: la torre vale más, y la posición se arregla después.", { material: -2 }],
    ] },
    { eje: "ataque", texto: "El rey de tu rival se quedó en el centro y no puede enrocar. ¿Qué haces?", respuestas: [
      ["Abro el centro como sea para atacarlo allí.", { ataque: 2, apertura: 1 }],
      ["Lo aprovecho para ganar espacio y mejorar mis piezas.", { ataque: -1 }],
      ["Llevo mis torres al centro y preparo el ataque.", { ataque: 1 }],
      ["Busco cambiar piezas: con menos piezas, su rey en el centro me favorece en el final.", { ataque: -2, cambios: 1 }],
    ] },
    { eje: "riesgo", texto: "¿Cómo te sientes en una posición caótica, con piezas atacadas por todo el tablero?", respuestas: [
      ["Incómodo: prefiero ordenar todo antes de seguir.", { riesgo: -2 }],
      ["Bien, si lo he calculado lo suficiente.", { riesgo: 1 }],
      ["Un poco nervioso, pero puedo jugarla.", { riesgo: -1 }],
      ["Feliz: es mi posición favorita.", { riesgo: 2 }],
    ] },
    { eje: "apertura", texto: "Si puedes cambiar un peón central para abrir columnas, ¿lo haces?", respuestas: [
      ["Sí, siempre que mis piezas estén mejor desarrolladas.", { apertura: 1 }],
      ["No: prefiero mantener la tensión en el centro.", { apertura: -1 }],
      ["No: un centro cerrado me deja maniobrar con calma.", { apertura: -2 }],
      ["Sí: con columnas abiertas mis piezas cobran vida.", { apertura: 2 }],
    ] },
    // ---------- 19 a 24 ----------
    { eje: "cambios", texto: "Tu rival tiene poco espacio y sus piezas se estorban. ¿Cambias piezas?", respuestas: [
      ["Algunas, para entrar con ventaja en el final.", { cambios: 1 }],
      ["Sí: lo simplifico todo y gano el final con calma.", { cambios: 2 }],
      ["No: con menos espacio, cuantas más piezas tenga, peor estará.", { cambios: -2 }],
      ["Lo menos posible: dejo que se ahogue solo.", { cambios: -1, riesgo: -1 }],
    ] },
    { eje: "material", texto: "¿Qué vale más para ti: un peón de más o tener la iniciativa?", respuestas: [
      ["El peón: con el tiempo, la iniciativa se acaba y el peón queda.", { material: -2 }],
      ["Depende, pero casi siempre la iniciativa.", { material: 1 }],
      ["La iniciativa: obliga al rival a defenderse todo el tiempo.", { material: 2 }],
      ["Depende, pero casi siempre el peón.", { material: -1 }],
    ] },
    { eje: "ataque", texto: "¿Dónde te gusta poner tus torres?", respuestas: [
      ["En una columna abierta, controlando el tablero.", { ataque: -1 }],
      ["Levantadas por la tercera fila, rumbo al rey rival.", { ataque: 2 }],
      ["Dobladas en el flanco de dama, presionando un peón débil.", { ataque: -2 }],
      ["Detrás de mis peones, que avanzan contra el enroque.", { ataque: 1, riesgo: 1 }],
    ] },
    { eje: "riesgo", texto: "Te toca jugar con un rival claramente más fuerte que tú. ¿Qué eliges?", respuestas: [
      ["Una posición sólida, para que tenga que arriesgar él.", { riesgo: -1 }],
      ["Cambiar piezas y buscar el empate.", { riesgo: -2, cambios: 1 }],
      ["Complicar el juego: en el caos, cualquiera se equivoca.", { riesgo: 2 }],
      ["Jugar con energía y buscar mis oportunidades.", { riesgo: 1 }],
    ] },
    { eje: "apertura", texto: "Con negras, ante 1.e4, ¿qué te gusta jugar?", respuestas: [
      ["La Francesa (1...e6): cadena de peones y juego cerrado.", { apertura: -2 }],
      ["1...e5 con juego abierto y piezas activas.", { apertura: 1 }],
      ["La Caro-Kann (1...c6): sólida y sin riesgos.", { apertura: -1, riesgo: -1 }],
      ["La Siciliana (1...c5): desequilibrio y pelea desde el inicio.", { apertura: 2, riesgo: 1 }],
    ] },
    { eje: "cambios", texto: "Tu posición es solo un poco mejor. ¿Qué haces?", respuestas: [
      ["Mantengo las piezas y aumento la presión.", { cambios: -1 }],
      ["Busco un ataque para convertirla en algo más grande.", { cambios: -2, ataque: 1 }],
      ["Paso a un final con esa pequeña ventaja y lo exprimo durante horas.", { cambios: 2 }],
      ["Cambio una pieza clave del rival y sigo mejorando.", { cambios: 1 }],
    ] },
    // ---------- 25 a 30 ----------
    { eje: "material", texto: "Tu rival deja un peón que se puede comer, pero tu dama quedaría lejos de la acción. ¿Lo comes?", respuestas: [
      ["Sí: lo como, y después busco cómo traer de vuelta mi dama.", { material: -2, riesgo: 1 }],
      ["No: dejo el peón y sigo con mi desarrollo y mi ataque.", { material: 2 }],
      ["Solo si calculo que mi dama vuelve a tiempo.", { material: -1 }],
      ["Prefiero no comerlo y buscar algo más activo.", { material: 1 }],
    ] },
    { eje: "ataque", texto: "Los enroques están en lados opuestos (cada rey en un flanco). ¿Qué haces?", respuestas: [
      ["Me lanzo con mis peones contra su rey: el que llegue primero gana.", { ataque: 2, riesgo: 1 }],
      ["Primero me defiendo bien y después contraataco.", { ataque: -1 }],
      ["Ataco, pero sin descuidar mi propio rey.", { ataque: 1 }],
      ["Prefiero evitar ese tipo de posiciones.", { ataque: -2, riesgo: -1 }],
    ] },
    { eje: "riesgo", texto: "¿Qué tanto cuidas a tu propio rey?", respuestas: [
      ["Bastante, pero me animo a moverle peones si el ataque lo pide.", { riesgo: 1 }],
      ["Muchísimo: un rey seguro es lo primero.", { riesgo: -2 }],
      ["Lo justo: si el ataque vale la pena, mi rey puede esperar.", { riesgo: 2 }],
      ["Mucho: casi nunca muevo los peones de mi enroque.", { riesgo: -1 }],
    ] },
    { eje: "apertura", texto: "¿Qué tipo de partida te gusta jugar?", respuestas: [
      ["Una partida cerrada, de planes largos y maniobras.", { apertura: -2 }],
      ["Una con algunas líneas abiertas y espacio para mis piezas.", { apertura: 1 }],
      ["Una partida abierta, con piezas rápidas y golpes tácticos.", { apertura: 2 }],
      ["Una con estructura fija, donde sé dónde va cada pieza.", { apertura: -1 }],
    ] },
    { eje: "cambios", texto: "¿Te gustan los finales de torres y peones?", respuestas: [
      ["Sí, los estudio: ahí se ganan muchos puntos.", { cambios: 2 }],
      ["No mucho: prefiero que la partida se decida antes.", { cambios: -2 }],
      ["Me defiendo bien en ellos, aunque no los busco.", { cambios: -1 }],
      ["Me gustan si tengo un poco de ventaja.", { cambios: 1 }],
    ] },
    { eje: "material", texto: "Vas ganando una pieza, pero tu rival te está atacando el rey. ¿Qué haces?", respuestas: [
      ["Me defiendo con todo y me quedo con la pieza.", { material: -2 }],
      ["Devuelvo la pieza para cortar el ataque y paso al contraataque.", { material: 2 }],
      ["Devuelvo algo de material si así quedo más tranquilo.", { material: 1, riesgo: -1 }],
      ["Aguanto y devuelvo solo si no hay otra salida.", { material: -1 }],
    ] },
  ];

  /* Los perfiles: [ataque, riesgo, apertura, cambios, material], de -1 a 1.
   * `genero`: "f" campeona, "m" campeón. `anios`: los años de su título. */
  const CAMPEONES = [
    { id: "steinitz", nombre: "Wilhelm Steinitz", genero: "m", anios: "1886–1894", pais: "Austria y Estados Unidos",
      perfil: [-0.5, 0.2, -0.3, 0.1, -0.8],
      estilo: "El primer campeón mundial oficial y el padre de la escuela posicional: juntaba ventajas pequeñas, aceptaba el material que le ofrecían y se defendía con una terquedad enorme.",
      dato: "Antes de él se creía que el ataque lo era todo; él demostró que un buen ataque solo funciona si la posición lo merece." },
    { id: "lasker", nombre: "Emanuel Lasker", genero: "m", anios: "1894–1921", pais: "Alemania",
      perfil: [0.1, 0.5, 0.2, 0.1, -0.2],
      estilo: "Un luchador práctico y psicológico: buscaba la jugada más incómoda para su rival, aunque no fuera la más bonita, y era un defensor formidable.",
      dato: "Fue campeón durante 27 años, el reinado más largo de la historia." },
    { id: "capablanca", nombre: "José Raúl Capablanca", genero: "m", anios: "1921–1927", pais: "Cuba",
      perfil: [-0.5, -0.8, 0.1, 0.9, -0.3],
      estilo: "Claridad absoluta: jugadas sencillas, posiciones limpias y una técnica de finales que parecía no costarle ningún esfuerzo.",
      dato: "Lo llamaban «la máquina de ajedrez» por lo pocas veces que se equivocaba." },
    { id: "alekhine", nombre: "Alexander Alekhine", genero: "m", anios: "1927–1935 y 1937–1946", pais: "Rusia y Francia",
      perfil: [0.9, 0.7, 0.4, -0.7, 0.8],
      estilo: "Un atacante de imaginación enorme: complicaba las posiciones a propósito y preparaba combinaciones que empezaban muchas jugadas antes.",
      dato: "Es el único campeón mundial que murió con el título." },
    { id: "euwe", nombre: "Max Euwe", genero: "m", anios: "1935–1937", pais: "Países Bajos",
      perfil: [0.3, 0.0, 0.6, 0.3, 0.1],
      estilo: "Lógico y estudioso: conocía muy bien las aperturas y le gustaban las posiciones abiertas donde las piezas se mueven con libertad.",
      dato: "Era profesor de matemáticas y después fue presidente de la FIDE." },
    { id: "botvinnik", nombre: "Mikhail Botvinnik", genero: "m", anios: "1948–1957, 1958–1960 y 1961–1963", pais: "Unión Soviética",
      perfil: [0.3, 0.0, -0.4, 0.0, 0.2],
      estilo: "El patriarca de la escuela soviética: preparación científica, estructuras de peones bien estudiadas y planes profundos que llevaban al ataque cuando la posición estaba lista.",
      dato: "Fue maestro de Karpov, Kasparov y Kramnik en su famosa escuela." },
    { id: "smyslov", nombre: "Vasily Smyslov", genero: "m", anios: "1957–1958", pais: "Unión Soviética",
      perfil: [-0.4, -0.6, 0.0, 0.6, -0.2],
      estilo: "Armonía: sus piezas siempre parecían estar en la casilla justa, y era un maestro de los finales.",
      dato: "Además de ajedrecista era cantante de ópera, con voz de barítono." },
    { id: "tal", nombre: "Mikhail Tal", genero: "m", anios: "1960–1961", pais: "Unión Soviética (Letonia)",
      perfil: [1.0, 1.0, 0.7, -0.9, 1.0],
      estilo: "El ataque en estado puro: sacrificaba piezas para llevar la partida a un bosque oscuro donde él se orientaba mejor que nadie.",
      dato: "Lo llamaban «el mago de Riga»." },
    { id: "petrosian", nombre: "Tigran Petrosian", genero: "m", anios: "1963–1969", pais: "Unión Soviética (Armenia)",
      perfil: [-1.0, -0.9, -0.8, 0.0, 0.3],
      estilo: "El rey de la profilaxis: adivinaba los planes de su rival y los cortaba antes de que empezaran. Le gustaban las posiciones cerradas y entregar la calidad por el dominio de las casillas.",
      dato: "Era tan difícil de vencer que lo apodaban «Tigran de hierro»." },
    { id: "spassky", nombre: "Boris Spassky", genero: "m", anios: "1969–1972", pais: "Unión Soviética",
      perfil: [0.5, 0.3, 0.3, 0.0, 0.4],
      estilo: "Un jugador universal: igual de cómodo atacando que defendiendo, con un gusto especial por el juego activo y el Gambito de Rey.",
      dato: "Perdió el título con Fischer en Reikiavik 1972, el match más famoso de la historia." },
    { id: "fischer", nombre: "Bobby Fischer", genero: "m", anios: "1972–1975", pais: "Estados Unidos",
      perfil: [0.4, 0.0, 0.7, 0.5, -0.5],
      estilo: "Precisión y claridad: posiciones abiertas, piezas activas, y no le temía a comerse un peón si lo había calculado. Convertía las ventajas pequeñas en finales ganados.",
      dato: "Decía que 1.e4 era «la mejor jugada, comprobado en la práctica»." },
    { id: "karpov", nombre: "Anatoly Karpov", genero: "m", anios: "1975–1985", pais: "Unión Soviética",
      perfil: [-0.6, -0.9, -0.3, 0.5, -0.6],
      estilo: "La boa constrictora: quitaba espacio, cortaba cada idea del rival y lo iba ahogando con ventajas mínimas, sin darle nunca una oportunidad.",
      dato: "Ganó más de 160 torneos, más que cualquier otro campeón." },
    { id: "kasparov", nombre: "Garry Kasparov", genero: "m", anios: "1985–2000", pais: "Unión Soviética y Rusia",
      perfil: [1.0, 0.7, 0.8, -0.6, 0.7],
      estilo: "Dinamismo e iniciativa: preparación profundísima, ataques llenos de energía y la voluntad de llevar siempre la partida a donde él quería.",
      dato: "Fue el número uno del mundo durante casi 20 años." },
    { id: "kramnik", nombre: "Vladimir Kramnik", genero: "m", anios: "2000–2007", pais: "Rusia",
      perfil: [-0.5, -0.8, -0.3, 0.9, -0.2],
      estilo: "Solidez y profundidad: posiciones bien construidas, muy pocos errores y una técnica de finales que exprimía cualquier ventaja.",
      dato: "Le quitó el título a Kasparov con la Defensa Berlinesa, que desde entonces se llama «el muro de Berlín»." },
    { id: "anand", nombre: "Viswanathan Anand", genero: "m", anios: "2007–2013", pais: "India",
      perfil: [0.4, 0.3, 0.8, -0.1, 0.3],
      estilo: "Velocidad y posiciones abiertas: ve las jugadas muy rápido, le encanta el juego activo y es un gran conocedor de las aperturas.",
      dato: "Lo llaman «el tigre de Madrás» y fue el primer gran maestro de la India." },
    { id: "carlsen", nombre: "Magnus Carlsen", genero: "m", anios: "2013–2023", pais: "Noruega",
      perfil: [-0.3, -0.2, 0.0, 0.9, -0.1],
      estilo: "Exprime posiciones que parecen iguales: cambia piezas, llega al final y sigue jugando durante horas hasta que su rival se equivoca.",
      dato: "Llegó a 2882 de Elo, el más alto de la historia." },
    { id: "ding", nombre: "Ding Liren", genero: "m", anios: "2023–2024", pais: "China",
      perfil: [0.0, -0.4, -0.4, 0.1, 0.1],
      estilo: "Sólido y profundo: posiciones bien construidas y un cálculo muy fino, capaz de pasar al ataque cuando aparece la oportunidad.",
      dato: "Llegó a estar 100 partidas seguidas sin perder en el ajedrez clásico." },
    { id: "gukesh", nombre: "Gukesh Dommaraju", genero: "m", anios: "2024–", pais: "India",
      perfil: [0.6, 0.6, 0.3, -0.5, 0.4],
      estilo: "Combativo y calculador: juega para ganar con los dos colores y no le teme a las posiciones complicadas.",
      dato: "Es el campeón mundial más joven de la historia: ganó el título con 18 años." },

    { id: "menchik", nombre: "Vera Menchik", genero: "f", anios: "1927–1944", pais: "Rusia y Reino Unido",
      perfil: [-0.5, -0.6, -0.4, 0.4, -0.4],
      estilo: "La primera campeona mundial, con un juego posicional y sólido: planes claros, posiciones cerradas y muy pocos regalos.",
      dato: "Fue campeona durante 17 años, hasta el final de su vida." },
    { id: "gaprindashvili", nombre: "Nona Gaprindashvili", genero: "f", anios: "1962–1978", pais: "Unión Soviética (Georgia)",
      perfil: [0.9, 0.8, 0.5, -0.6, 0.8],
      estilo: "Agresiva y valiente: buscaba el ataque, aceptaba los riesgos y no le temía a sacrificar material.",
      dato: "Fue la primera mujer en recibir el título de gran maestro absoluto." },
    { id: "chiburdanidze", nombre: "Maia Chiburdanidze", genero: "f", anios: "1978–1991", pais: "Unión Soviética (Georgia)",
      perfil: [0.6, 0.4, 0.3, -0.4, 0.5],
      estilo: "Dinámica y luchadora: juego activo, posiciones con iniciativa y mucha energía para atacar.",
      dato: "Ganó el título con solo 17 años y lo mantuvo 13." },
    { id: "xiejun", nombre: "Xie Jun", genero: "f", anios: "1991–1996 y 1999–2001", pais: "China",
      perfil: [0.4, 0.6, 0.8, -0.2, 0.3],
      estilo: "Táctica y abierta: le gustaban las posiciones con líneas abiertas, las complicaciones y los golpes tácticos.",
      dato: "Fue la primera campeona mundial de China." },
    { id: "susanpolgar", nombre: "Susan Polgar", genero: "f", anios: "1996–1999", pais: "Hungría y Estados Unidos",
      perfil: [0.2, -0.1, 0.4, 0.4, 0.0],
      estilo: "Universal y bien preparada: equilibrada entre el ataque y la técnica, con una gran comprensión de los finales.",
      dato: "Es la mayor de las tres hermanas Polgar, todas grandes jugadoras." },
    { id: "houyifan", nombre: "Hou Yifan", genero: "f", anios: "2010–2012, 2013–2015 y 2016–2017", pais: "China",
      perfil: [-0.1, -0.2, 0.2, 0.6, 0.0],
      estilo: "Equilibrio y técnica: juega con naturalidad todo tipo de posiciones y sabe convertir una ventaja pequeña en un final ganado.",
      dato: "Fue campeona mundial con solo 16 años." },
    { id: "juwenjun", nombre: "Ju Wenjun", genero: "f", anios: "2018–", pais: "China",
      perfil: [0.3, 0.5, 0.0, -0.3, 0.2],
      estilo: "Luchadora y ambiciosa: no se conforma con el empate, busca posiciones con juego y aguanta muy bien la tensión.",
      dato: "Ha ganado el campeonato mundial femenino varias veces seguidas." },
  ];

  /* ---------------- La medición ---------------- */

  /* Lo máximo que suman hacia cada polo las seis preguntas de un eje (12). Los
   * pesos de otro eje (±1) son pistas de más: empujan, y la nota se recorta a
   * -1..1. Si contaran en el máximo, quien contesta todo hacia un polo no
   * llegaría nunca al extremo (el riesgo quedaba en 0,68). */
  function maximos() {
    const out = {};
    for (const e of LISTA) out[e] = { mas: 0, menos: 0 };
    for (const p of PREGUNTAS) {
      for (const e of [p.eje]) {
        const pesos = p.respuestas.map((r) => r[1][e] || 0);
        out[e].mas += Math.max(0, ...pesos);
        out[e].menos += Math.max(0, ...pesos.map((x) => -x));
      }
    }
    return out;
  }
  const MAXIMOS = maximos();

  function medir(respuestas) {
    const suma = {};
    for (const e of LISTA) suma[e] = 0;
    PREGUNTAS.forEach((p, i) => {
      const k = respuestas[i];
      if (k == null || !p.respuestas[k]) return;
      const pesos = p.respuestas[k][1];
      for (const e in pesos) suma[e] += pesos[e];
    });
    const ejes = {};
    for (const e of LISTA) {
      const m = suma[e] >= 0 ? MAXIMOS[e].mas : MAXIMOS[e].menos;   // lo de sus 6 preguntas
      ejes[e] = m ? Math.max(-1, Math.min(1, suma[e] / m)) : 0;
    }
    return { ejes, lista: LISTA.slice() };
  }

  const MAX_DIST = Math.sqrt(LISTA.length);   // a esa distancia la afinidad es 0

  function parecidos(perfil) {
    const v = LISTA.map((e) => perfil.ejes[e]);
    return CAMPEONES.map((c) => {
      const d = Math.sqrt(c.perfil.reduce((s, x, i) => s + (x - v[i]) ** 2, 0));
      return Object.assign({}, c, { distancia: d, afinidad: Math.max(0, Math.round(100 * (1 - d / MAX_DIST))) });
    }).sort((a, b) => a.distancia - b.distancia || (a.id < b.id ? -1 : 1));
  }

  /* El nombre del estilo: cuánto de dinámico tiene (atacar, arriesgar, abrir,
   * mantener las piezas y dar material empujan hacia el mismo lado). */
  function estilo(perfil) {
    const x = perfil.ejes;
    const dinamismo = (x.ataque + x.riesgo + x.apertura - x.cambios + x.material) / 5;
    let nombre, resumen;
    if (dinamismo >= 0.45) { nombre = "Atacante"; resumen = "Te gustan las partidas con fuego: ataque al rey, complicaciones y sacrificios. Juegas para ganar con iniciativa."; }
    else if (dinamismo >= 0.15) { nombre = "Dinámico"; resumen = "Buscas el juego activo y la iniciativa, pero sin lanzarte a ciegas: atacas cuando la posición lo pide."; }
    else if (dinamismo > -0.15) { nombre = "Universal"; resumen = "Te adaptas a la posición: puedes atacar o maniobrar según lo que pida la partida. Es el estilo más completo, y también el que más hay que estudiar."; }
    else if (dinamismo > -0.45) { nombre = "Estratega"; resumen = "Prefieres los planes claros y las ventajas que duran: piensas a largo plazo y te sientes cómodo en posiciones tranquilas."; }
    else { nombre = "Posicional sólido"; resumen = "Tu fuerza es la seguridad: posiciones firmes, pocos riesgos y una técnica que exprime cada ventaja hasta el final."; }
    const rasgos = LISTA.map((e) => {
      const v = x[e], a = Math.abs(v);
      const polo = v >= 0 ? EJES[e].mas : EJES[e].menos;
      const grado = a >= 0.6 ? "fuerte" : a >= 0.25 ? "tendencia" : "equilibrio";
      const frase = grado === "fuerte" ? "Claramente: " + polo.toLowerCase()
        : grado === "tendencia" ? "Tiendes a: " + polo.toLowerCase()
        : "Equilibrado entre «" + EJES[e].mas.toLowerCase() + "» y «" + EJES[e].menos.toLowerCase() + "»";
      return { eje: e, valor: v, grado, frase };
    });
    return { nombre, resumen, dinamismo, rasgos };
  }

  function resultado(respuestas) {
    const perfil = medir(respuestas);
    const orden = parecidos(perfil);
    return {
      perfil,
      estilo: estilo(perfil),
      campeon: orden[0],
      parecidos: orden.slice(1, 3),
      campeona: orden.find((c) => c.genero === "f"),
      campeonHombre: orden.find((c) => c.genero === "m"),
      orden,
    };
  }

  const api = { VERSION, EJES, LISTA, PREGUNTAS, CAMPEONES, MAXIMOS, medir, parecidos, estilo, resultado };
  raiz.EstiloCampeones = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
