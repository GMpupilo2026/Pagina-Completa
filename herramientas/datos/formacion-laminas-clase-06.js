/* Lo que se VE en cada lámina de la Clase 6 de Formación Ajedrez: un evento de
 * principio a fin, decisión por decisión con los datos reales de la Etapa
 * Regional de los JDE 2026 en la DRE Alajuela, y el simulacro en Pareo Integral
 * con el torneo de práctica (pareo.html#practica=regional-alajuela-c-abierto,
 * herramientas/formacion-practica-pareo.js).
 *
 * Una entrada por lámina, en el mismo orden que
 * cursos/recursos/formacion-ajedrez/presentaciones/clase-06/diapositivas.json.
 * El título grande de cada lámina NO está acá: sale del `titulo` de ese
 * archivo. Esta sesión no trae posiciones: no hay tableros.
 *
 * Los nombres de la práctica son inventados; las mesas, los resultados y quién
 * juega con quién salen de emparejar el torneo de práctica con el mismo motor
 * de Pareo Integral (lo comprueba verificar-formacion-practica-pareo.js).
 *
 * Una lámina dice poco a propósito (ver «Las láminas dicen poco» en
 * docs/decisiones/clase-en-vivo.md): la transcripción completa sigue en el
 * `texto` del JSON. verificar-formacion-laminas.js cuenta las palabras.
 *
 * Tonos de una marca: "si" (verde), "no" (rojo), "ojo" (ámbar), "info" (azul). El color
 * nunca va solo: la marca lleva siempre su palabra escrita.
 */
module.exports = [
  // 1
  { tipo: "portada", k: "Formación de Personas Árbitras y Asesoras · JDE",
    t: "Sesión 6", s: "Un evento de principio a fin" },
  // 2
  { tipo: "filas", k: "Al terminar la sesión podrás…", items: [
    { ic: "📊", t: "Decidir con datos", s: "qué torneos se abren y con qué sistema" },
    { ic: "🧮", t: "Calcular lo que hace falta", s: "mesas, tableros, relojes, árbitros y horario" },
    { ic: "🖥️", t: "Llevar la mesa de control", s: "en Pareo Integral: lista, pareo, resultados" },
    { ic: "📱", t: "Arbitrar una zona con el celular", s: "resultados e incidencias al instante" } ] },
  // 3
  { tipo: "crono", k: "4 horas · 240 minutos", items: [
    ["0:00", "Repaso y tarea"],
    ["0:10", "El evento de principio a fin"],
    ["0:40", "Receso", true],
    ["0:50", "Decisión por decisión: Alajuela"],
    ["2:00", "Receso", true],
    ["2:10", "Simulacro en Pareo Integral"],
    ["3:25", "Roles para la presencial"],
    ["3:45", "Quiz y cierre"] ] },
  // 4
  { tipo: "filas", k: "Ocho pasos: cada uno usa lo que decidió el anterior", items: [
    { ic: "1️⃣", t: "Los inscritos", s: "cuántos hay y qué torneos se abren" },
    { ic: "2️⃣", t: "Sistema y rondas", s: "de cada torneo" },
    { ic: "3️⃣", t: "Los materiales", s: "mesas, tableros, relojes y planillas" },
    { ic: "4️⃣", t: "El personal", s: "árbitros de sala y mesa de control" } ],
    clave: "Regional de Alajuela 2026: 310 estudiantes de 65 centros educativos." },
  // 5
  { tipo: "filas", k: "Ocho pasos: cada uno usa lo que decidió el anterior", items: [
    { ic: "5️⃣", t: "La sala y el horario", s: "del día" },
    { ic: "6️⃣", t: "Acreditación y pareo", s: "pasar lista antes de cada ronda" },
    { ic: "7️⃣", t: "Resultados e incidencias", s: "mesa por mesa" },
    { ic: "8️⃣", t: "El cierre", s: "desempates, actas y premiación" } ] },
  // 6
  { tipo: "filas", k: "Una computadora lleva los 15 torneos", items: [
    { ic: "✅", t: "Lista y acreditación", s: "pasar lista en cada torneo" },
    { ic: "🔒", t: "Ritmo, sistema y desempates, fijos", s: "cambiarlos pide un motivo, que va al acta" },
    { ic: "♟️", t: "El pareo de cada ronda", s: "para imprimir, pegar y ver con un QR" },
    { ic: "🏆", t: "Resultados y desempates", s: "y al cerrar, el acta y la premiación" } ] },
  // 7
  { tipo: "filas", k: "Cada uno con su enlace de adjunto y su rango de mesas", items: [
    { ic: "📱", t: "El resultado de cada mesa", s: "sin caminar a la mesa de control" },
    { ic: "📝", t: "Notas para el informe", s: "reclamo, sanción o decisión, con su artículo" },
    { ic: "⚠️", t: "Una «i» por cada ilegal", s: "junto al nombre del jugador" } ],
    clave: "Decide la mesa de control: su Pareo tiene que estar abierto." },
  // 8
  { tipo: "tarjetas", k: "La Categoría C Abierto: 30 inscritos", items: [
    { ic: "🔗", t: "Un enlace del curso", s: "con la sesión iniciada" },
    { ic: "🚫", t: "Nunca se publica", s: "nombres inventados, centros reales" },
    { ic: "👥", t: "En parejas", s: "mesa de control y árbitro de sala" } ],
    clave: "pareo.html#practica=regional-alajuela-c-abierto" },
  // 9
  { tipo: "receso" },
  // 10
  { tipo: "cruzado", k: "Decisión 1 · Llegan los inscritos", cuadro: {
      cab: ["Categoría", "Individual Abierto", "Individual Mujeres", "Equipos Abierto", "Equipos Mujeres"],
      filas: [
        ["A", "15", "6", "3", "1"],
        ["B", "26", "15", "10", "2"],
        ["C", "30", "18", "8", "3"],
        ["D", "33", "12", "8", "—"],
        ["E", "4", "—", "—", "—"] ] },
    nota: "En equipos, cuántos equipos. Regional de Alajuela 2026.",
    clave: "¿Qué torneos se abren y con qué sistema?" },
  // 11
  { tipo: "dos", k: "Decisión 1 · Se abren 15 torneos",
    izq: { t: "Suizo (más de 8)", items: [
      ["A, B, C y D Abierto", ""],
      ["B, C y D Mujeres", ""],
      ["Equipos B Abierto", ""] ] },
    der: { t: "Todos contra todos", items: [
      ["A Mujeres y E Abierto", ""],
      ["Equipos A Abierto, B y C Mujeres", ""],
      ["Equipos C y D Abierto", ""],
      ["Equipos A Mujeres: no se abre", "", "no"] ] },
    clave: "Suizo de al menos 5 rondas: el congresillo acordó 7." },
  // 12
  { tipo: "frase", k: "Decisión 2 · Mesas y tableros", ic: "🪑",
    t: "159 estudiantes en 9 torneos individuales y 35 equipos en 6.",
    s: "¿Cuántos tableros juegan a la vez? ¿Cuántas mesas dobles?",
    clave: "Piensa tu decisión antes de pasar." },
  // 13
  { tipo: "tabla", k: "Decisión 2 · 142 tableros a la vez", cab: ["", "Tableros", "Mesas dobles"], filas: [
    ["Individual", "", "78", "", "42"],
    ["Equipos", "", "64", "", "32"],
    ["Mesa de control", "", "—", "", "2"],
    ["Total", "", "142", "si", "76"] ] },
  // 14
  { tipo: "frase", k: "Decisión 3 · Los relojes", ic: "⏱️",
    t: "Hacen falta 157: 142 en juego y 15 de repuesto.",
    s: "La Dirección Regional consiguió 130 digitales y 20 analógicos. ¿Alcanza?",
    clave: "Piensa tu decisión antes de pasar." },
  // 15
  { tipo: "dos", k: "Decisión 3 · No alcanza",
    izq: { t: "Analógicos: no sirven", tono: "no", items: [
      ["No dan los 2 s por jugada", "66.2", "no"],
      ["El ritmo mínimo es 10 min + 2 s", ""] ] },
    der: { t: "Digitales: faltan", items: [
      ["12 para los 142 en juego", "", "ojo"],
      ["27 para tener repuesto", "", "ojo"],
      ["Prestados y probados antes", ""] ] } },
  // 16
  { tipo: "frase", k: "Decisión 4 · Los árbitros", ic: "🧑‍⚖️",
    t: "Hacen falta 9: 8 de sala y la principal.",
    s: "Confirmaron 7 personas, contándote a ti. ¿Cómo te organizas?",
    clave: "Piensa tu decisión antes de pasar." },
  // 17
  { tipo: "filas", k: "Decisión 4 · Con 7 personas", numerar: true, items: [
    { ic: "📣", t: "Se piden 2 más", tono: "ojo" },
    { ic: "🖥️", t: "La principal, en la mesa de control", s: "con Pareo Integral" },
    { ic: "👀", t: "6 de sala, unos 24 tableros cada una", s: "los torneos chicos, en una sola zona" },
    { ic: "📱", t: "Cada una anota con su enlace", s: "nadie camina con una hoja" } ] },
  // 18
  { tipo: "frase", k: "Decisión 5 · El horario", ic: "🕗",
    // Con espacios que no se parten: «p. m.» no queda solo en otra línea.
    t: "La sede está disponible de 7:30 a. m. a 4:00 p. m.",
    s: "Acreditación, congresillo, 7 rondas a 10 min + 2 s, almuerzo y premiación. ¿Cabe?",
    clave: "Piensa tu decisión antes de pasar." },
  // 19
  { tipo: "tabla", k: "Decisión 5 · Sí cabe", cab: ["Hora", "Qué", "Por qué"], filas: [
    ["Cada ronda", "", "unos 40 min", "si", "24 de juego como máximo + 15 entre rondas"],
    ["7:30", "", "Acreditación y congresillo", "", "1 hora"],
    ["8:45", "", "Rondas 1 a 4", "", "hasta las 11:25"],
    ["11:25", "", "Almuerzo", "", "45 minutos"],
    ["12:10", "", "Rondas 5 a 7", "", "hasta las 2:10"],
    ["2:30", "", "Premiación", "", "con margen hasta las 4:00"] ] },
  // 20
  { tipo: "frase", k: "Decisión 6 · La ronda 1 de la C Abierto", ic: "📋",
    t: "Llegaron 28 de 30: faltan Kevin y Mauricio.",
    s: "Pareo puso 5 rondas; el acta del congresillo dice 7. ¿Qué haces antes de emparejar?",
    clave: "Piensa tu decisión antes de pasar." },
  // 21
  { tipo: "filas", k: "Decisión 6 · Antes de emparejar", numerar: true, items: [
    { ic: "📄", t: "7 rondas, como dice el acta", s: "«Número de rondas» no queda fijo", a: "34" },
    { ic: "✅", t: "Se empareja sin esperar", s: "quien no está presente no se empareja" },
    { ic: "♟️", t: "14 partidas", s: "mesa 1: Sebastián Rojas, con blancas, contra Ignacio Hidalgo" } ] },
  // 22
  { tipo: "sala", k: "Decisión 7 · Acomodar a los estudiantes",
    control: "Mesa de control",
    tela: "Tela o cinta",
    publico: "Público",
    leyenda: "Debajo de cada fila: tableros · mesas dobles. La C Abierto juega 14 partidas en su fila de 8.",
    filas: [
      { t: "B Ab", mesas: 7, tableros: 13 },
      { t: "C Ab", mesas: 8, tableros: 14 },
      { t: "C M", mesas: 5, tableros: 9 },
      { t: "D Ab", mesas: 8, tableros: 16 },
    ] },
  // 23
  { tipo: "mesa", k: "Decisión 7 · Cada uno encuentra su lugar", items: [
    { ic: "🔢", t: "Mesa 1, junto a la mesa de control", s: "las demás en orden, con su número" },
    { ic: "🪑", t: "7 mesas dobles", s: "la octava, armada por si llegan" },
    { ic: "pieza:wK", t: "Blancas a la izquierda", s: "del árbitro; el reloj, a la derecha de las negras" },
    { ic: "📱", t: "El pareo en la entrada", s: "y en el celular con el QR" } ] },
  // 24
  { tipo: "frase", k: "Decisión 8 · Llega tarde", ic: "⏰",
    t: "9:00: llega Kevin, con la ronda 1 empezada.",
    s: "Su delegación lo acredita. Mauricio no aparece. ¿Juega Kevin?",
    clave: "Piensa tu decisión antes de pasar." },
  // 25
  { tipo: "dos", k: "Decisión 8 · Ausente no es incomparecencia",
    izq: { t: "Kevin", items: [
      ["No juega la ronda 1: no tiene mesa", "", "no"],
      ["Se marca presente", ""],
      ["Juega desde la ronda 2, con 0", ""] ] },
    der: { t: "Mauricio", items: [
      ["Sigue sin emparejarse", ""],
      ["Si avisan que no viene, se retira", ""] ] } },
  // 26
  { tipo: "frase", k: "Decisión 9 · Los resultados no coinciden", ic: "📝",
    t: "Mesa 4: el árbitro de sala anotó 1-0.",
    s: "Las dos planillas firmadas dicen tablas. ¿Qué vale y cuándo se corrige?",
    clave: "Piensa tu decisión antes de pasar." },
  // 27
  { tipo: "filas", k: "Decisión 9 · Las planillas firmadas", numerar: true, items: [
    { ic: "🗣️", t: "Se llama a los dos jugadores", s: "y se revisan las planillas" },
    { ic: "🤝", t: "Confirman tablas: ½-½", tono: "si" },
    { ic: "⏳", t: "Antes de emparejar la ronda 2", s: "Pareo pide confirmarlo", a: "8.7" },
    { ic: "📂", t: "Queda la constancia", s: "en las incidencias: el resultado de antes y el de ahora" } ] },
  // 28
  { tipo: "receso" },
  // 29
  { tipo: "tarjetas", k: "En parejas, como si fuera de verdad", numerar: true, items: [
    { ic: "🖥️", t: "Mesa de control", s: "Pareo con el torneo de práctica" },
    { ic: "📱", t: "Árbitro de sala", s: "el enlace de adjunto en el celular" },
    { ic: "🔄", t: "A la mitad, se cambian" } ],
    clave: "pareo.html#practica=regional-alajuela-c-abierto · no se publica nunca" },
  // 30
  { tipo: "filas", k: "La configuración de los JDE", numerar: true, items: [
    { ic: "🔗", t: "Abre la práctica", s: "con la sesión iniciada" },
    { ic: "⚙️", t: "Torneo → Aplicar la configuración de los JDE", s: "Etapa Regional · DRE Alajuela" },
    { ic: "❓", t: "¿Cuántas rondas deja Pareo?", s: "¿Cómo pones las 7 del congresillo?" } ] },
  // 31
  { tipo: "filas", k: "Pasar lista y emparejar", numerar: true, items: [
    { ic: "✅", t: "Rondas → pasa lista", s: "faltan Kevin Araya y Mauricio Solano" },
    { ic: "♟️", t: "Empareja la ronda 1" },
    { ic: "❓", t: "¿Cuántas mesas tiene?", s: "¿Quién juega la mesa 1 con blancas?" } ] },
  // 32
  // Un cuadro: los números de mesa son datos y no cuentan como palabras.
  { tipo: "cruzado", k: "La hoja de resultados de la ronda 1: anótala con tu enlace", cuadro: {
      cab: ["Mesa", "Resultado", "Mesa", "Resultado"],
      filas: [
        ["1", "1-0", "8", "1-0"],
        ["2", "0-1", "9", "0-1"],
        ["3", "½-½", "10", "½-½"],
        ["4", "1-0 (así la anotó)", "11", "0-1 · 2 ilegales de blancas"],
        ["5", "1-0", "12", "1-0"],
        ["6", "1-0 · ilegal de negras", "13", "0-1"],
        ["7", "0-1", "14", "1-0"] ], resaltar: [3, 5] },
    nota: "Resaltadas, las filas con algo más que anotar: la mesa 4, la 6 y la 11." },
  // 33
  { tipo: "frase", k: "Corregir un resultado", ic: "📝",
    t: "Mesa 4: anotaste 1-0 y las dos planillas firmadas dicen tablas.",
    s: "Corrígelo en Pareo. ¿Qué te pide y dónde queda?" },
  // 34
  { tipo: "filas", k: "La ronda 2", numerar: true, items: [
    { ic: "✅", t: "Kevin llegó: márcalo presente", s: "Mauricio no vino" },
    { ic: "♟️", t: "Empareja la ronda 2" },
    { ic: "❓", t: "¿Quién juega la mesa 1?", s: "¿Contra quién juega Kevin? ¿Quién queda libre?" } ] },
  // 35
  { tipo: "frase", k: "Antes de llamar a la ronda 2", ic: "🖨️",
    t: "La ronda 2 ya está emparejada.",
    s: "¿Cuántas mesas dobles de la fila usas y qué imprimes?" },
  // 36
  { tipo: "filas", k: "Compara con lo que hiciste en Pareo", items: [
    { ic: "1️⃣", t: "Deja 5: pones 7 en «Número de rondas»", s: "lo fijo es el ritmo, el sistema y los desempates" },
    { ic: "2️⃣", t: "14 mesas · mesa 1: Sebastián Rojas, blancas", s: "contra Ignacio Hidalgo; Kevin y Mauricio, «no viene»" },
    { ic: "3️⃣", t: "Mesa 6: la ilegal y 1-0", s: "mesa 11: dos ilegales («ii») y 0-1", a: "7.5.5" } ] },
  // 37
  { tipo: "filas", k: "Compara con lo que hiciste en Pareo", items: [
    { ic: "4️⃣", t: "Pide confirmarlo", s: "y deja la constancia: de 1-0 a ½-½" },
    { ic: "5️⃣", t: "Mesa 1: Pablo Pérez – Sebastián Rojas", s: "Kevin, mesa 9 contra Rodrigo Ramírez; libre: Josué Mena" },
    { ic: "6️⃣", t: "7 mesas dobles", s: "la mesa 15 es el bye; el pareo con QR y las planillas" } ] },
  // 38
  { tipo: "tarjetas", k: "Un minuto por pregunta", cols: 4, compacto: true, numerar: true, items: [
    { t: "¿Por qué no hubo Equipos A Mujeres?" },
    { t: "8 o menos en la Regional: ¿qué sistema?" },
    { t: "10 equipos: ¿cuántos tableros?" },
    { t: "¿Por qué no sirve un reloj analógico?" },
    { t: "10 min + 2 s, 60 jugadas: ¿cuánto dura?" },
    { t: "¿Y quien no se marcó presente?" },
    { t: "Primera ilegal en la Regional: ¿qué recibe el rival?" },
    { t: "¿Cuándo se corrigen los resultados?" } ] },
  // 39
  { tipo: "tarjetas", k: "Compara con lo que escribiste", cols: 4, compacto: true, numerar: true, items: [
    { t: "Un solo equipo", s: "sin rival" },
    { t: "Todos contra todos" },
    { t: "20", s: "5 encuentros × 4" },
    { t: "No da los 2 s por jugada" },
    { t: "24 minutos", s: "12 por jugador" },
    { t: "No se empareja" },
    { t: "Un minuto más" },
    { t: "Antes de emparejar la siguiente" } ] },
  // 40
  { tipo: "tarjetas", k: "Roles del 14 de diciembre", items: [
    { ic: "🧑‍⚖️", t: "Árbitro principal", s: "decide y coordina" },
    { ic: "👀", t: "Auxiliares", s: "una zona de mesas, con su enlace" },
    { ic: "🖥️", t: "Mesa de control", s: "Pareo: lista, pareo, resultados" } ],
    clave: "Tarea: confirma tu rol, sigue la práctica hasta la ronda 3 y reúne los materiales." },
];

/*! rev bfb5bbb0d2d82f9f */
