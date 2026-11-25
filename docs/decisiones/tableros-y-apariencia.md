# Tableros y apariencia

Notas de diseño para Claude, sacadas del CLAUDE.md de la raíz: colores, temas, piezas, coordenadas, contraste y el arrastre en el celular.
El índice de todos los temas y las reglas que valen para todo el sitio
están en `CLAUDE.md`.

## Coordenadas en los tableros

**Todos los tableros del sitio llevan las coordenadas por fuera**: las letras
debajo y los números a la izquierda, como un tablero de madera y como la clase
en vivo. Antes iban dentro de las casillas del borde (tapaban la pieza que
estuviera ahí) y solo en los ejercicios; los juegos, la portada, el bot, los
artículos y Partidas no tenían ninguna.

- Lo hace `js/coordenadas-tablero.js`, una sola copia: `Coordenadas.aplicar(tablero)`.
  **Lo llama cada dibujante de tablero**, no cada página (`cartas-board`,
  `crazyhouse-board`, `duelo-board`, `niebla-board`, `variantes-board`,
  `fourplayer-board`, `tablero-board`, `clases-board`, `article-example-board`
  y los de Entrenamiento), y **lo carga `herramientas/tablero-cabecera.py`** en
  toda página con tablero, junto con las preferencias de tablero: la página
  nueva entra sola. `index.html` y `tablero.html` (todo `defer`) lo llevan a
  mano, antes de `tablero-board.js`.
- **No toca el tablero.** Las etiquetas van en una capa aparte (`.coord-marco`),
  hermana del tablero, que se coloca midiendo en la pantalla dónde quedó cada
  casilla. Así ningún código que cuente las casillas o los hijos del tablero ve
  nada nuevo, y ni el arrastre ni el clic cambian. Un observador la recoloca
  cuando la página redibuja el tablero, cambia de tamaño, se esconde o cambia
  de tema.
- **Lee el nombre de la casilla, no su posición** (`data-square`, o
  `data-coordenada` si el nombre interno es otro): con el tablero girado se lee
  h…a y 1…8. En cada columna toma la casilla de más abajo y en cada fila la de
  más a la izquierda, así que sirve para el 4×4 y para el de cuatro jugadores,
  que no tiene esquinas (ahí la letra va debajo de la última casilla de su
  columna). Y escribe lo que **cambia** a lo largo del borde: visto desde un
  costado, el de cuatro lleva los números abajo y las letras al costado.
- **El color se mide, no se hereda.** Heredado, sobre la tarjeta oscura de la
  portada (dentro de una sección de texto oscuro) salía gris sobre gris. Se
  mezclan los fondos de los ancestros —un degradado cuenta como el promedio de
  sus colores— y se elige entre brand-700 y brand-100 el que más contrasta
  (8,6:1 contra blanco, 11,2:1 contra el azul noche); si ninguno llega a 4,5:1,
  negro o blanco puros.
- **Necesita aire**: a la izquierda del tablero no se toca nada (correrlo
  cambiaría la maqueta, y casi siempre ya hay relleno), y abajo se le da al
  tablero el margen que haga falta (18 px) si no lo tiene, porque las letras
  quedaban montadas sobre el borde de su tarjeta. Un tablero `absolute` no se
  toca: con margen se achataría.
- **Un tablero dentro de una lista con barra propia** (los ejercicios de la
  pestaña Entrenamientos de la clase, `max-h-96 overflow-y-auto`): la capa se
  coloca respecto de un bloque de afuera de la lista, así que la lista ni la
  recorta ni la mueve, y al desplazarla las etiquetas quedaban sueltas encima
  del panel, sobre «Así les fue» y los nombres. El ayudante busca las cajas
  con barra que hay entre el tablero y ese bloque, se recoloca cuando alguna
  se desplaza y esconde cada etiqueta cuyo centro cae fuera de lo que se ve.
  No se le pone `position: relative` a la lista: cambiaría dónde caen las
  demás capas absolutas de adentro.
- **El de cuatro jugadores se nombra a–n y 1–14** desde el lado de Rojo
  (`FourPlayerChess.nombre`). Por dentro la casilla sigue siendo `"3,0"` (es lo
  que viaja por la red); lo que se ve —las coordenadas, la lista de jugadas y
  lo que dice el lector de pantalla— dice `d1`.
- **Sin coordenadas, a propósito**: el juego de Coordenadas (la gracia es
  adivinar la casilla), las miniaturas de supervisión y de torneo
  (`ClasesBoard` con `compact`: a ese tamaño no se leen), Ilumina (no es un
  tablero de ajedrez sino una figura de casillas sueltas) y los tableros de la
  clase en vivo que ya las ponen por su cuenta (`externalCoords`). Los visores
  SVG de los cursos las dibujan dentro del propio SVG.
- `verificar-coordenadas-fuera.js` lo mide: quién carga y quién llama, que a1
  sea oscura, que cada letra quede centrada en su columna y cada número a la
  altura de su fila sin pisar ninguna casilla, girado, el de cuatro desde dos
  asientos, el contraste en la portada y en modo oscuro, y que sigan al tablero
  al redibujarse y se escondan con él.

### En la clase en vivo, cada quien elige: afuera o adentro

Las franjas de afuera le quitan al tablero de la clase una tira abajo y otra a
la izquierda (1,15em más 3 px cada una: en un tablero de 560 px, 539), y hubo
quien pidió el tablero más grande. El botón «⤢ Letras y números dentro del
tablero» de la barra del tablero (`coords-adentro-btn`) las pasa adentro, como
en Lichess: la letra en la esquina de abajo a la derecha de la fila de abajo y
el número arriba a la izquierda de la columna de la izquierda, chiquitos, para
no tapar la pieza. Afuera sigue siendo lo de siempre.

- **Es de cada navegador** (`clasesBoardCoordsAdentro_v1`), como girar, y vale
  para **todos** los tableros rotulados de la página (el principal, preguntar,
  practicar, la tanda, el calentamiento): por eso es la clase
  `html.coords-adentro`, que ponen `ClasesBoard.setCoordsAdentro()` /
  `coordsAdentro()`, y no un estado de cada tablero.
- **Cada tablero dibuja las dos** (`.coord-adentro` en las casillas del borde,
  solo si se rotula por fuera) **y la hoja muestra una**: cambiar la preferencia
  no redibuja nada. Con «🔢 el nombre en cada casilla» encendido no se dibujan
  las de adentro: se pisarían con el nombre.
- **El color se mide** contra el color real de cada casilla (el tema de
  casillas es elegible): primero el de la otra casilla, como en Lichess; si no
  llega a 4,5:1, el azul de la marca y luego negro o blanco
  (`_colorCoordsAdentro`).
- Al principio era solo de la clase. Desde el 24/11/2026 **vale en todo el
  sitio**: ver la sección siguiente.

### Afuera o adentro en toda la plataforma

Se pidió que «coordenadas adentro o afuera» no fuera solo de la clase sino de
todo el contenido. **Es la misma preferencia**, no una nueva: la misma clave
(`clasesBoardCoordsAdentro_v1`, `"1"` = adentro) y la misma clase
`html.coords-adentro`. Así el botón ⤢ de la clase y Configuración mandan sobre
lo mismo, y lo elegido en un lado se ve en el otro. Dos preferencias habrían
dejado al alumno con el tablero adentro en la clase y afuera en los ejercicios
sin entender por qué.

- **Se elige en Configuración**, tarjeta «Letras y números del tablero»
  (`#coords-lugar-grid`, al lado de los colores de casilla), con una muestra de
  la esquina de a1 en los colores elegidos. En la clase sigue el botón ⤢.
- **`js/coordenadas-tablero.js` es quien la lee y la escribe** fuera de la
  clase: `Coordenadas.lugar()` («afuera» o «adentro») y
  `Coordenadas.fijarLugar(v)`. Al cargar, cualquier página con tablero pone
  `html.coords-adentro` según la clave; y escucha el evento `storage`, así que
  cambiarla en una pestaña repinta las demás. No lleva la cuenta de los
  tableros: cada uno ya se repintaba al cambiar las clases de `<html>` (el modo
  oscuro), y eso alcanza.
- **Adentro, el ayudante usa la misma capa** (`.coord-marco`), no toca el
  tablero: solo coloca cada etiqueta en la esquina de su casilla del borde
  (`.coord-adentro`), más chica (8 a 12 px). Lee el nombre de la casilla igual
  que afuera, así que girado, el 4×4 y el de cuatro jugadores salen bien.
- **El color, contra la casilla que la lleva** (`colorAdentro`): primero el de
  la casilla vecina del mismo borde (la del otro color), como en Lichess y en la
  clase; si no llega a 4,5:1, el azul de la marca o negro o blanco.
- **El margen de abajo (18 px) solo afuera**: adentro se le devuelve al tablero
  el que tenía (`quitarAire`), para no dejar un hueco debajo.
- Los PDF y las láminas de los cursos (`herramientas/lib/tablero-svg.js`) no
  cambian: son documentos impresos, iguales para todos.
- `verificar-coordenadas-fuera.js` lo mide en la portada, a 1200 y a 390 px:
  cada letra y número dentro de su casilla, 4,5:1 contra ella, sin el margen, y
  de vuelta afuera sin recargar. Y que el ayudante y la clase usen la misma clave.

### a1 es oscura

En Tipos de entrenamiento el tablero salía con los colores al revés (a1
clara) y no fallaba nada: la cuenta era `(columna + fila) % 2 === 1 ? clara`
con la fila contada desde 1. Con la columna desde 0 y la fila desde 1, clara es
`=== 0`; con las dos desde 0, es `=== 1`. Mezclar las dos bases invierte las 64
casillas. `verificar-coordenadas-fuera.js` mira el color de a1, h1, a8, e4 y d4.

## Colores de casilla para el celular: la pieza tiene que verse sobre las DOS casillas

Los pares de alto contraste de Modo Adaptado (blanco y negro, amarillo y negro)
contrastan de sobra **entre casillas** y fallan justo donde importa: la pieza
blanca sobre la casilla casi blanca da **1:1**, y la negra sobre la casilla
negra también. Se ve el tablero y desaparecen las piezas, y con el celular al
sol o con el brillo al máximo es peor, porque los tonos pastel se aplanan.

Por eso `js/board-color-themes.js` trae dos pares «Celular» (`CELULAR`, en las
dos listas: la normal y la de Modo Adaptado): **las dos casillas en tono
medio**, ninguna casi blanca ni casi negra, y de colores opuestos.

- **El número se calculó, no se eligió a ojo**, con la fórmula de WCAG: cada
  pieza queda a **3:1 o más** contra las dos casillas (el mínimo para un objeto
  gráfico). Ámbar/azul: blanca 3.16 y 5.57, negra 6.65 y 3.77. Turquesa/vino:
  blanca 3.03 y 6.55, negra 6.93 y 3.21. El contorno de cada pieza suma encima.
- **Aclarar la casilla clara o oscurecer la oscura rompe el par**, sin ningún
  error: sube el contraste entre casillas y una de las dos piezas vuelve a
  perderse. Al tocar esos cuatro colores, volver a medir los cuatro números.
- Ámbar contra azul y turquesa contra vino se siguen distinguiendo con
  daltonismo rojo-verde, porque se separan también en claridad.

### «Todas las piezas se ven blancas»: el alto contraste del CELULAR

El «Texto de alto contraste» de Android/Samsung repinta **todo texto** en
blanco con borde negro, y la pieza de siempre (♚) es texto: con ese ajuste
encendido **las negras salen blancas** y el tablero no dice de quién es cada
pieza. No da ningún error y el sitio no lo puede detectar (no es
`forced-colors`), así que ningún color de casilla lo arregla.

La salida es el estilo de pieza **«Dibujado con aro»** (`aro` en
`js/piece-style-themes.js`): el mismo SVG de `js/chess-piece-svg.js` —que ese
ajuste no toca porque no es texto— con un aro negro alrededor de las blancas
que la separa de cualquier casilla. **Las negras van sin aro** (ver «Las piezas
negras van sin borde» más abajo).

- **Los tableros preguntan `PieceStyleThemes.esDibujado()`, nunca por el id.**
  Estaba escrito `=== "ilustrado"` en once lugares: un tercer estilo dibujado
  habría dejado a la mitad pintando el glifo sin que nada fallara.
- **El aro lo pone el CSS** (`html[data-pieza="aro"]` sobre las clases
  `pieza-w`/`pieza-b` que ahora lleva cada `<svg>`), no cada tablero: así sale
  igual en los diez sin tocar ninguno.
- **En Modo Adaptado es el estilo POR OMISIÓN**, mientras la persona no haya
  elegido otro a mano. Ese modo se enciende por baja visión, que es justo
  quien tiene encendido el alto contraste del celular, y ahí el glifo negro
  sale blanco — con el contorno blanco que el modo le pone encima, además,
  se ve brillando. Pedirle que vaya a Configuración a buscar el arreglo es
  dejarle el problema: el modo ya sabe para quién es. Lo que se eligió a mano
  se respeta siempre, y al encender o apagar el modo (`adaptivemode:change`)
  se vuelve a poner `data-pieza`.

### El estilo por omisión de la cuenta: «Clásico ilustrado»

Desde el 4/10/2026, **a todos los profesores (y a quien administra) y a los
alumnos nuevos** les queda puesto el estilo **«Clásico ilustrado»** si en ese
navegador nunca eligieron uno. Los alumnos de antes siguen con los símbolos de
siempre: a ellos no se les cambia el tablero sin que lo pidan.

- **La preferencia sigue siendo del navegador** (`piece_style_theme_v1`), así
  que la omisión se decide por cuenta y por navegador: `js/piece-style-themes.js`
  pregunta a la base (por `MiPerfil`, la única lectura de `profiles` de la
  página) al cargar y, si toca, escribe `ilustrado` en **su propia clave**,
  `piece_style_cuenta_v1`, que `getPreference()` usa solo cuando no hay nada
  elegido a mano y el Modo Adaptado está apagado. La tarjeta sale marcada en
  Configuración igual. Al principio se escribía con el mismo `setPreference()`
  de Configuración, en `piece_style_theme_v1`: desde ahí contaba como elegido a
  mano, y quien encendía después el Modo Adaptado seguía con las ilustradas en
  vez del aro. Si en el mismo navegador entra otra cuenta a la que no le toca,
  la clave se borra.
- **Alumno «nuevo» es el que tiene `profiles.created_at` desde
  `CORTE_ALUMNOS`** (medianoche del 4/10 en Costa Rica, `2026-10-04T06:00:00Z`).
- **Lo elegido a mano no se toca nunca**: con algo en `piece_style_theme_v1` no
  se pregunta nada. Y `piece_style_omision_v1` guarda para qué cuenta ya se
  decidió, así no se pregunta en cada página ni se vuelve a poner si después
  elige otro.
- **En Modo Adaptado no se escribe nada**: ahí el de omisión es el aro (ver
  arriba), que es lo que necesita quien tiene el alto contraste del celular.
  Al apagar el modo se vuelve a preguntar.
- La respuesta llega después del primer pintado, así que la PRIMERA página con
  tablero de ese navegador puede salir con símbolos; desde la siguiente jugada
  o página, dibujada. Configuración repinta su rejilla con `piecestyle:change`.
- Lo revisa `verificar-pieza-omision.js` (profesor, administración, alumno
  nuevo y de antes, quien ya eligió y Modo Adaptado).

### «Ver mejor el tablero en el celular»: lo mismo, sin Modo Adaptado

Mucha gente con baja visión usa el sitio en modo normal, y ahí lo que hacía
falta vivía repartido en CUATRO tarjetas de `configuracion.html` —tema de
piezas, estilo de pieza, colores de casilla y color de piezas— que había que
acertar todas: una sola mal puesta tapa a las demás (un tema de emojis gana
sobre el dibujo con aro, y las negras vuelven a salir blancas). No daba ningún
error: se elegía «Dibujado con aro» y el tablero seguía igual.

La tarjeta **«👓 Ver mejor el tablero en el celular»**, arriba de las del
tablero, pone las cuatro de un toque (`clasico`, `aro`, `celularturquesa`,
`clasico`) **sin encender Modo Adaptado**.

- **Guarda lo que había ANTES** (`baja_vision_antes_v1`) y «Volver a como lo
  tenía» lo repone: quien tenía Madera vuelve a Madera, no al valor de fábrica.
  Si ya estaba puesto, apretar de nuevo no pisa esa copia con el preset.
- Escribe por los mismos `setPreference()` de cada módulo y repinta las cuatro
  rejillas, así que lo que dicen las tarjetas de abajo es lo que quedó puesto.

### «Colores a tu gusto»: cada casilla y cada bando, del color que se quiera

Las listas de pares no alcanzan para todos — cada vista es distinta —, así que
`configuracion.html` trae la tarjeta **«🎨 Colores a tu gusto»** con cuatro
`<input type="color">`: casilla clara, casilla oscura, piezas blancas y piezas
negras. **Solo en modo normal**: Modo Adaptado se queda con sus pares medidos,
porque ahí un par elegido a ojo es justo lo que puede dejar las piezas sin verse.

- **Es un id más, `personalizado`, en los dos módulos**
  (`js/board-color-themes.js` y `js/piece-color-themes.js`), con los colores en
  su propia clave (`board_color_custom_v1`, `piece_color_custom_v1`). **No va
  dentro de `THEMES`** a propósito: esa tabla la leen `css-construir.js` y
  `verificar-temas-plataforma.js`, y un «tema» que cambia según el navegador no
  es una fila que se pueda compilar ni verificar. `readKey`/`writeKey` lo
  aceptan solo en la clave NORMAL.
- **Elegir un color ES elegir «A tu gusto»**: `setCustom()` guarda y deja
  puesto `personalizado` en el mismo acto. Y las dos rejillas suman al final la
  opción «A tu gusto» con esos colores, así se ve cuál está elegida y se puede
  volver a ella después de probar otro par.
- **El contorno de la pieza no se elige: se calcula** (`contornoPara()`), con la
  regla de toda la tabla — relleno claro, contorno oscuro; relleno oscuro,
  contorno claro —. Dejarlo fijo haría que una «blanca» pintada de azul marino
  perdiera el borde contra la casilla oscura, sin ningún error.
- **Se avisa, no se impide.** Si una pieza queda por debajo de 3:1 contra una
  casilla (el mínimo de WCAG para un objeto gráfico), o los dos bandos se
  parecen demasiado, la tarjeta dice cuál y con qué número; pero se guarda
  igual: es su pantalla. Es la regla de «el color no se elige a ojo» llevada a
  alguien que sí lo está eligiendo a ojo.
- «Volver a los colores de siempre» pone `auto` y `clasico` y **no borra** lo
  elegido: queda en la rejilla como «A tu gusto» por si se quiere volver.
- **La vista previa es un tablero ENTERO**, en la posición inicial, con sus
  coordenadas por fuera y el estilo de pieza que esté elegido (dibujado o de
  símbolo): un par de casillas se ve distinto de a dos que de a sesenta y
  cuatro. Va `aria-hidden` porque lo que dice ya está en los cuatro campos.
- **Cada color se elige de dos formas que dicen lo mismo**: el cuadrito de la
  paleta y el código escrito (`#f0d9b5`), sincronizados. Mientras se escribe
  solo se guarda lo que ya es un color —«#f0d» a medias no pinta nada— y acepta
  el código sin `#` y en tres cifras (`fdb` es `#ffddbb`). Lo que no es un color
  se marca con `aria-invalid` y se dice con palabras al salir del campo.
- **«Empieza desde un par»** copia cualquier par de `THEMES` a las dos casillas,
  para retocar desde ahí; no toca las piezas.
- **El aviso cuenta el CONTORNO, no solo el relleno.** La pieza blanca de
  siempre sobre la casilla clara da 1,3:1 de relleno y se lee perfecto por su
  borde oscuro: midiendo solo el relleno, el aviso salía hasta con Madera, y un
  aviso que sale siempre deja de leerse. Usa la misma regla de `contornoPara()`.

## El tablero que eligió el alumno es el mismo en TODO el sitio

Configuración deja elegir cuatro cosas del tablero —el tema de piezas
(emojis), el estilo (símbolo o dibujo), el color de las piezas y el de las
casillas— y durante mucho tiempo **cada página respetaba las que se le
ocurrió a quien la escribió**. El alumno elegía el dibujo, lo veía en la clase
en vivo, abría Mates y volvía el símbolo de siempre; elegía Madera y en el
diagnóstico las casillas salían azules. No daba ningún error: cada tablero se
veía bien, solo que no era el suyo. Eran tres fallas distintas:

- **Quince ejercicios dibujaban su propio glifo** (Mates, Temas, Aprender,
  Practicar, Desafíos, Aperturas, Visualización, el diagnóstico,
  Concentración, Racha táctica, ¡Te reto!, `js/tablero-pregunta.js` de los
  exámenes…), cada uno con su `GLYPH` y sin preguntar por el estilo. Aprender
  preguntaba, pero por el id `=== "ilustrado"`, así que el «Dibujado con aro»
  le salía como símbolo. Ahora todos pasan por **`js/pieza-preferida.js`**, la
  única respuesta a «¿cómo se pinta esta pieza?» (emoji → dibujo → glifo, el
  mismo orden de `ClasesBoard`). Los tableros compartidos —`niebla-board`,
  `duelo-board`, `cartas-board`, `crazyhouse-board`, `tablero-board`, el
  diagrama de los artículos y las fichas de Estudio— también, así que **el
  tema de emojis dejó de ser solo de la clase en vivo**. Con el módulo sin
  cargar, cada uno cae en el glifo de siempre.
- **La mitad de las páginas no cargaba los módulos de preferencias**, así que
  aunque pintaran bien no tenían qué leer. `python3
  herramientas/tablero-cabecera.py` pone los seis, en dos lugares. Los tres
  que pintan al cargar (`board-color-themes`, `piece-color-themes`,
  `piece-style-themes`) van justo después de `js/adaptive-mode.js`, en el
  `<head>`: tienen que correr ANTES de que se pinte la primera casilla. Los
  otros tres (`board-themes`, `chess-piece-svg`, `pieza-preferida`) solo los
  usa el script de la página, y van justo antes del primer script del
  `<body>`: en el `<head>` frenaban el primer pintado (ver «Supabase va al
  final del `<body>`»). Qué páginas llevan tablero lo decide leyendo el HTML,
  no una lista a mano, así que **al agregar una página con tablero basta con
  volver a correrlo**. Solo agrega los que falten y se puede correr todas las
  veces que se quiera (marcas `<!-- tablero: inicio -->` y
  `<!-- tablero-js: inicio -->`).
- **El Modo Adaptado le cambiaba los colores.** Tiene su propia lista de
  casillas y de piezas, y ese modo **se enciende solo** —con el primer Tab o
  por el contraste del sistema—, así que el tablero que alguien se había
  armado pasaba al blanco y fucsia sin que tocara nada. Ahora **la lista de
  Modo Adaptado manda solo si se eligió algo en ELLA**; si no, se queda lo de
  arriba («Igual que arriba» es la primera tarjeta de esas dos listas y lo que
  trae quien nunca eligió). Y solo si arriba tampoco se eligió nada quedan los
  colores de siempre del modo. En piezas, «no se eligió» es que no existe la
  clave en `localStorage` (`getAdaptivePreference()` devuelve `"auto"`).

Lo que **no** cambió, a propósito: las miniaturas `compact` de ClasesBoard
siguen forzando el dibujo (a 16 px no se distingue una pieza), el tablero de 4
jugadores y el 4×4 no son «blancas contra negras», y Abrazos/Camaleón pintan
piezas fusionadas con su propia lógica.

### Las piezas negras van sin borde

El símbolo negro traía un contorno claro (`text-shadow` blanco al 55 %) y el
«Dibujado con aro» un aro blanco: se veía como un halo alrededor de cada pieza
negra, y se pidió quitarlo. `--piece-black-outline` vale ahora `transparent` en
todos los temas donde la negra es oscura, en los dos modos, y el aro de las
negras lee esa misma variable.

- **Solo lo conserva una «negra» CLARA** —los tres temas invertidos, o un color
  a tu gusto claro (`contornoNegras()`)—: ahí el borde es oscuro y es lo único
  que la separa de la casilla clara. No es el halo del que se habla.
- La sombra suave de abajo se queda: no es un borde, es lo que despega la pieza
  de la casilla.
- Las fichas de los temas de emojis (`.theme-token-black`) conservan su aro: ahí
  el círculo ES la pieza.

**Al tocar cualquiera de estas piezas, correr `node
herramientas/verificar-tablero-preferido.js`** (con el sitio en localhost:8777,
playwright y `npm install chess.js@0.10.3`; `--sin-navegador` corre solo la
primera parte). Comprueba que cada página con tablero cargue los seis módulos,
que ningún archivo pinte `piece-white`/`piece-black` con su `GLYPH` sin pasar
por `PiezaPreferida`, y en un navegador que con el dibujo, Madera y Azul y rojo
elegidos las páginas los pinten, que **encender Modo Adaptado no los cambie**
(se lee la variable que calculó el navegador) y que la negra salga sin borde.
Está probado que falla de verdad: devolviéndole a ¡Te reto! su glifo propio
salta 1, y volviendo a la regla vieja del Modo Adaptado saltan las de casillas
de las tres páginas en los cuatro casos.

- **`verificar-cuadro-comandos.js` tuvo que aprender a leer la pieza
  dibujada.** Arma la FEN leyendo los glifos del tablero, y en Modo Adaptado,
  sin nada elegido, el estilo por omisión es el dibujado con aro: mientras los
  ejercicios lo ignoraban, la prueba daba verde; al respetarlo, leía un tablero
  vacío. Ahora lee también el `<use>` del dibujo. Era el doble el que estaba
  incompleto, no la página.

## El tema de toda la plataforma: "Princesas" no es un tablero rosado

Los cuatro temas que ya tenía el sitio (`js/board-themes.js`,
`js/board-color-themes.js`, `js/piece-color-themes.js`,
`js/piece-style-themes.js`) cambian **el tablero**. Este cambia **la
plataforma**: el encabezado, las tarjetas, los botones, los textos y los
enlaces de las 95 páginas, más el color de las casillas y la decoración. Se
elige en **`configuracion.html` → «Tema de la plataforma»** y hay siete:
Clásico, Princesas, Unicornios, Sirenas, Galaxia, Bosque y Dragones.

**Se pudo hacer porque la paleta dejó de estar compilada dentro de cada
clase.** `bg-brand-800` pasó de valer `#102a43` a valer
`rgb(var(--c-brand-800))`, así que un tema solo redefine esa variable y cambian
de una vez las 2.628 veces que esa clase aparece escrita en el sitio. Sin eso,
un tema nuevo sería editar las 95 páginas — o sea, no habría temas. El tema
Clásico define esas variables con **exactamente los mismos hex de siempre**,
así que para quien no elige nada no cambió ni un píxel.

- **La tabla es `js/temas-plataforma.js` y corre en los dos lados.** La lee
  `herramientas/css-construir.js` con `require` para escribir las variables de
  cada tema al final de `css/tailwind.css`, y la lee el navegador para pintar
  la rejilla de Configuración. Escrita dos veces se separarían a la primera
  corrección, y el síntoma sería de los callados: la vista previa enseñando un
  rosa y la plataforma pintando otro.
- **NINGUNA PALETA SE ELIGIÓ A OJO, y eso es lo que la hace segura.** Cada tono
  tiene la MISMA luminancia WCAG que el tono equivalente del Clásico, así que
  los 49 pares de color que el sitio usa de verdad —`text-brand-600` sobre
  blanco, `dark:text-brand-300` sobre `brand-900`, `text-brand-900` sobre
  `accent-500`— dan el mismo contraste en los ocho temas. Es la misma regla de
  «el color nunca se elige a ojo», llevada a donde más fácil se rompe: un rosa
  bonito deja el texto secundario en 3,2 y la página se ve preciosa mientras
  hay quien ya no la puede leer. Los hex van **escritos** en la tabla y no
  calculados al vuelo: el número que se verificó es el que se pinta.
- **Las variables van DENTRO de `css/tailwind.css`**, al final, y no en una hoja
  aparte: esa hoja ya la cargan las 95 páginas y un `<link>` nuevo habría que
  ponerlo en las 95 (y acordarse en la 96). Van al final y con selectores de más
  especificidad que una utilidad (`:root[data-tema="x"] .rounded-2xl` es 0,2,1
  contra 0,1,0) porque la decoración tiene que ganarle a las clases que ya están
  escritas en el HTML.

### El color de casillas lo propone el tema y lo decide el alumno

Princesas pone las casillas rosadas y Bosque verdes, pero **quien eligió Madera
sigue viendo madera**. Eso no lo resuelve ningún `if`: lo resuelve la cascada.

- El tema escribe `--sq-light`/`--sq-dark` en su bloque de CSS. Elegir un color
  a mano lo escribe como **estilo en línea** sobre `<html>`
  (`js/board-color-themes.js`), y un estilo en línea gana sobre cualquier hoja.
  Así ninguno de los dos tiene que preguntarle nada al otro — que es lo que
  hacía falta, porque ese script se carga en las páginas con tablero y la tabla
  de temas no.
- Por eso la preferencia de casillas nació con un valor nuevo, **`auto` («Como
  el tema»)**, que es el que trae quien nunca eligió: con `auto` no se escribe
  ninguna variable en línea. Y al volver a `auto` la variable se **quita**, no
  se deja de poner: sin eso, quien tenía Madera se quedaría con la madera
  escrita en línea pisando al tema para siempre, y sin ningún error a la vista.
- Con los temas entraron cuatro colores de casilla (`rosado`, `lila`,
  `turquesa`, `fuego`) y uno de Modo Adaptado (`rosadonegro`), que siguen
  pudiéndose elegir a mano con cualquier tema puesto.

### La decoración, y hasta dónde llega

«Que sea bien decorativa» es la mitad del pedido, así que los temas con
`decorado` traen además: un patrón de fondo (corazones, estrellas, burbujas,
hojas, escamas), las esquinas de las tarjetas más redondas, el encabezado y el
pie en degradado, y la letra de los **títulos** redondeada.

- **El patrón va al 9-10 % de opacidad** porque queda debajo del texto de una
  página de trabajo: un fondo que se note de más es un fondo que hay que apagar
  para poder leer. Y NUNCA lleva información — es adorno, no dato.
- **Son SVG escritos dentro del CSS**, no archivos de `img/`: son 400 bytes cada
  uno, así que una petición por tema costaría más que el CSS entero.

#### Los que VUELAN: los cohetes de Galaxia, los dragones de Dragones y los magos de Magia

Tres temas traen además figuras que **cruzan el fondo**: cohetes en Galaxia,
dragones tirando fuego en Dragones y magos en escoba lanzando hechizos en
Magia. Lo declara el campo `vuelan` de la tabla, y
el patrón de siempre (las estrellas, las escamas) se queda quieto debajo.

- **Son DOS capas y no una**, `body::before` y `body::after`, con figuras de
  distinto tamaño y distinta velocidad. Con una sola, todas se mueven igual y lo
  que se ve es un papel tapiz deslizándose; con las pequeñas despacio detrás y
  las grandes más rápido delante, el ojo lo lee como profundidad — que es lo
  único que hace que parezca que vuelan.
- **Cada vuelta recorre un mosaico exacto** (o dos a lo ancho, para que la
  diagonal quede más tendida). Así el bucle no tiene salto: al volver a cero, la
  figura de al lado está justo donde estaba la anterior. Un recorrido que no sea
  múltiplo del mosaico da un tirón cada vuelta, y eso en un fondo se nota mucho
  más que el propio movimiento.
- **El fuego va en el color de ACENTO, no en el de la silueta.** A esta opacidad
  es lo único que distingue «un dragón» de «un dragón tirando fuego», y la llama
  del cohete, de un pez.
- **El fuego tiene que ARRANCAR DENTRO de la boca.** Despegado un par de píxeles
  se lee como otro bicho volando al lado — eso se descubrió dibujándolo y
  mirándolo, no calculándolo. Lo mismo el ala del dragón, que va dibujada
  PRIMERO (o sea detrás): encima le corta el cuello y sus muescas se leen como
  agujeros en el cuerpo.
- **El hechizo del mago ARRANCA EN LA PUNTA DE LA VARITA**, por lo mismo que
  el fuego en la boca: despegado se lee como una estrella más del fondo. El
  mago va en escoba y con la capa ondeando hacia atrás, que es lo que dice que
  vuela y no que está parado. Se dibujó y se miró en grande antes de darlo por
  bueno.
- **La paleta de Magia (añil y verde esmeralda) salió de una cuenta**, no de
  elegir colores: para cada tono se buscó, con el tono y la saturación fijos,
  la luminosidad que da la MISMA luminancia WCAG que el tono del Clásico.
  Sus títulos van en Cinzel, la letra de libro antiguo.
- **Van en `z-index: -1` y `pointer-events: none`**: detrás de todo el contenido
  y sin comerse un solo clic. Una capa fija a pantalla completa por delante sería
  una página entera que no responde, y eso tampoco daría ningún error.
- **Las dos formas de pedir menos movimiento hacen cosas distintas, a
  propósito.** Modo Adaptado **se las lleva enteras** (`content: none`): apagar
  el patrón y dejar los cohetes cruzando la pantalla sería justo lo contrario de
  lo que ese modo hace. `prefers-reduced-motion` del sistema solo las **frena**
  (`animation: none`) — quien pidió menos movimiento no pidió menos tema, y
  borrárselas sería quitarle la decoración que eligió.
- Las dos reglas viven en `css/styles.css`, junto a la que apaga el patrón, y
  llevan `!important`: la regla que las enciende tiene más especificidad
  (`:root[data-tema="x"] body::before` es 0,2,2 contra 0,1,2).
- **En Modo Adaptado el patrón se apaga.** Ese modo se enciende por baja visión,
  y un fondo con figuras debajo del texto es ruido visual justo ahí — quitarlo
  de en medio es de lo poco que este modo puede hacer. Lo que se va es el
  adorno: el tema no se apaga, los colores se quedan.
- **El degradado del encabezado mezcla brand-900/700/600 y nada más.** Son los
  tres tonos que ya llevan texto blanco encima en el sitio, así que no hay
  ningún tramo del degradado donde el contraste baje.
- **Solo los títulos cambian de letra.** El cuerpo se queda en Inter a
  propósito: es el texto que hay que poder leer en una tarea de veinte minutos,
  y la fuente redondeada de un tema no se eligió por legibilidad.
- **La fuente se baja SOLO si el tema elegido la pide.** Declararla en el
  `<head>` de las 95 páginas la bajaría siempre, también a quien no eligió
  ningún tema — este sitio ya recortó las fuentes a los pesos que de verdad usa.
  Por eso el nombre de la familia se guarda también en `localStorage`: no es una
  segunda fuente de verdad, es una copia que deja `js/temas-plataforma.js` para
  que el script del `<head>` pueda pedirla sin bajarse la tabla entera.

### La letra se elige aparte del tema

En `configuracion.html`, debajo del tema, la tarjeta **«Letra»**: Como el tema,
Clásica, Redondeada, Fácil de leer (Atkinson Hyperlegible), Escolar (Comic
Neue) y Mágica (Cinzel). La tabla es `LETRAS`, en `js/temas-plataforma.js`.

- **Es otra preferencia y no otro tema** (`plataforma_letra_v1`): quien quiere
  los colores de Princesas puede querer otra letra, y quien lee con dificultad
  necesita una letra clara con cualquier tema. Con ocho temas y seis letras,
  meterlas en la tabla de temas serían 48 temas.
- **Solo «Fácil de leer» y «Escolar» cambian TODO el texto**; las demás, solo
  los títulos (`.font-serif`). Es la regla de siempre: una letra decorativa en
  una tarea de veinte minutos cansa. Las que cambian el cuerpo son las que se
  eligen para leer mejor.
- **La elegida le gana a la del tema por la cascada, no por un `if`**:
  `:root[data-letra="x"] .font-serif` tiene la misma especificidad que la regla
  del tema y va DESPUÉS en `css/tailwind.css` (`cssDeLetras()` en
  `herramientas/css-construir.js`). «Como el tema» no escribe nada, y al volver
  a ella se BORRA la clave: igual que las casillas en `auto`.
- **El `data-letra` lo pone el script del `<head>`**, antes que el del tema
  (que sale temprano con el Clásico). Puesto después, la página se pintaría con
  una letra y saltaría a la otra.
- **Las fuentes las sirve el sitio** (`herramientas/fuentes-bajar.js` las
  agrega a `fonts/` y a `css/fuentes.css`), y el navegador baja una solo si
  alguien la eligió: a quien no elige nada no le cuesta ni un byte.
- Cada tarjeta trae una muestra escrita CON esa letra, porque el nombre de una
  fuente no le dice nada a nadie. La de «Como el tema» enseña la del tema
  puesto.

`verificar-temas-plataforma.js` comprueba que cada letra tenga su `@font-face`,
su `.woff2` y su regla; que puesta desde el `<head>` cambie el cuerpo y los
títulos y **se baje de verdad**; que le gane a la del tema (Princesas con
Mágica: títulos en Cinzel, texto en Inter); y que en Configuración se ponga,
se guarde y se quite. Con la regla de una letra rota, saltan tres.

### El script del `<head>`, y por qué va en línea

`herramientas/tema-cabecera.py` pone en las 95 páginas cuatro líneas que leen la
preferencia y ponen `data-tema` en `<html>`. Va en el `<head>` por la misma
razón que el script del modo oscuro que está justo arriba: puesto después, la
página se pintaría primero azul y después rosada, en cada carga y en cada
página. Y va **en línea** porque un archivo más pedido en el `<head>` de las 95
bloquea el primer pintado de todas para cuatro líneas; la tabla entera solo la
carga `configuracion.html`, que es donde se elige.

- **La lista de páginas se le pide a `pwa-cabecera.py`**, no se vuelve a
  escribir: es la misma, y este repositorio ya se comió una vez el costo de
  tener dos listas que tenían que decir lo mismo.
- De paso ese script **corrige el `theme-color`**, que `pwa-cabecera.py` deja
  escrito con el azul de siempre: una barra azul del sistema encima de un
  encabezado rosado se ve como una app a medio pintar. El color lo lee de la
  variable que acaba de quedar puesta, no de una tabla copiada ahí.
- **Es una preferencia POR NAVEGADOR** (`localStorage`), como el modo
  claro/oscuro, el Modo Adaptado y los temas de tablero: es de dónde se está
  mirando, no de quién mira. No se sincroniza con la cuenta a propósito.
- Un id que no existe no pinta nada y la plataforma se ve como siempre, así que
  un valor raro guardado ahí no rompe nada. `inscripcion.html` queda fuera con
  su verde propio: es pública, sin sesión, y quien la abre todavía no es alumno
  de nadie.

**Al tocar la tabla de temas, la paleta, el generador de CSS o la tarjeta de
Configuración, correr `node herramientas/verificar-temas-plataforma.js`** (con
el sitio en localhost:8777 y playwright). Comprueba lo que se rompe callado, que
acá son cuatro cosas distintas: que ningún tema se olvide un tono —una variable
sin definir deja una declaración inválida y pinta el color heredado, sin ningún
error—, que ninguno pierda contraste contra el Clásico en los 49 pares, que
**`css/tailwind.css` esté al día con la tabla** —armando el bloque con la MISMA
función que lo escribió: cambiar una paleta y no recompilar deja la vista previa
diciendo una cosa y el sitio pintando otra—, y que el script esté en el `<head>`
de todas y en ninguna de las que quedan fuera. Después, en un navegador de
verdad: que tocar «Princesas» pinte el encabezado rosado **de verdad** (se mide
el color que calculó el navegador, no la clase), que el tema alcance a las otras
páginas y al modo oscuro, que la elección de casillas del alumno le gane al tema
**y que el camino de vuelta funcione**, y que con el tema puesto el texto peor
parado de la página siga llegando a su mínimo de contraste. De los que vuelan:
que las dos capas estén, que no se coman los clics, que **se muevan de verdad**
—una animación declarada que el navegador no corre se ve exactamente igual que
un fondo quieto, así que se mide el `transform` dos veces y se compara—, que un
tema sin `vuelan` no pinte ninguna, y que Modo Adaptado se las lleve mientras
`prefers-reduced-motion` solo las frene. Está probado que
falla de verdad: con un rosa elegido a ojo saltan el contraste y el compilado,
sin recompilar salta el compilado, quitándole el script a una página saltan dos,
dejando las capas encendidas en Modo Adaptado salta una, sin la regla de
«menos movimiento» otra, y con la animación declarada pero en pausa, dos.

## El dedo y el scroll: arrastrar piezas en el celular

Un navegador de celular, ante un dedo que se desliza, asume que quiere
desplazar la página: se queda con el gesto, manda `pointercancel` y el arrastre
muere a medio camino. Así que **arrastrar una pieza en el celular movía la
PÁGINA y la jugada no se hacía** — en los 16 tableros del sitio, y sin dar
ningún error: el alumno arrastraba, la pantalla se movía sola y la pieza se
quedaba donde estaba.

Se arregla con `touch-action`, en `js/board-drag.js`, que es el único lugar:
los 16 tableros lo comparten.

- **No se marca el tablero entero, y eso es la mitad del arreglo.** Poner
  `touch-action: none` en el tablero deja un cuadrado de media pantalla por el
  que no se puede desplazar la página, que en una página larga es un fastidio
  peor que el que se viene a arreglar. Se marcan **solo las casillas que en ese
  momento se pueden levantar** (las que `isDraggable` aprueba): en la posición
  inicial son las dos filas propias —16 de 64— y por las otras seis la página
  se sigue desplazando como siempre.
- Como el conjunto cambia con cada jugada, un `MutationObserver` lo recalcula
  cada vez que el tablero se vuelve a dibujar, agrupado en un cuadro de
  animación. Es el mismo patrón que ya usa `js/coordenadas-tablero.js`.
- Esto obliga a que `isDraggable` sea un **predicado puro**: ahora se lo llama
  para las 64 casillas en cada redibujado, no solo durante un gesto. Los 16 lo
  eran ya; al escribir uno nuevo, que lo siga siendo.
- **Al tocar `js/board-drag.js`, correr `node
  herramientas/verificar-arrastre-tactil.js`** (con el sitio en localhost:8777,
  playwright y chess.js). Hace el gesto de verdad con eventos de toque y
  comprueba **las dos mitades**: que arrastrar una pieza haga la jugada y no
  mueva la página, y que deslizando sobre una casilla vacía o sobre una pieza
  del rival la página sí se desplace. Comprobar solo la primera dejaría pasar
  el arreglo fácil que rompe el scroll.

**`js/variantes-board.js` no usa `enableBoardDrag`**: ahí se juega solo a
clic-clic. No es un olvido que este arreglo tape — es que ese tablero nunca
tuvo arrastre.

### La última jugada se ve y la pieza se desliza

Los tableros de partida (`js/niebla-board.js`, que también sirve a
`estandar.html`, y `js/crazyhouse-board.js`) redibujan las 64 casillas
ENTERAS en cada jugada — es lo más simple de mantener, pero de regalo la
pieza rival "aparecía" de golpe en su casilla nueva, sin ninguna marca de
cuál había sido la última jugada. Es justo lo que se nota al lado de un
tablero como el de lichess, que sí desliza y sí resalta.

- **`js/board-fluid.js` no sabe nada de ajedrez, solo lee FEN.** Compara la
  posición anterior con la nueva y deduce de qué casilla a cuál se movió la
  pieza (`diffMove`), y desliza la que quedó en la casilla de destino desde
  donde estaba (`slide`, técnica FLIP: se la coloca con un `transform` en la
  posición de "antes", sin transición, y al cuadro siguiente se suelta la
  transición hacia 0). Sirve para cualquier tablero con notación FEN de
  siempre, jugada normal, captura, enroque, al paso, coronación y — con
  `from: null`, sin deslizamiento porque no hay de dónde — una pieza suelta
  desde la reserva de Crazyhouse. Comprobado con jugadas reales de chess.js
  para los seis casos.
- **No sirve para `js/variantes-board.js`** (Abrazos, Camaleón): ahí una
  pieza puede ser la fusión de varias y no hay un solo carácter por casilla,
  así que compararlas con este método daría diffs sin sentido. Ese tablero
  ya traía su propio `lastMove`/resalte para jugadas propias (`_apply()`);
  quedó sin tocar.
- **Solo se anima la jugada del RIVAL, nunca la propia.** La propia ya se
  vio moverse arrastrando la pieza (o, si fue por toques, el usuario mismo
  la disparó) — deslizarla otra vez de "antes" a "después" encima de eso se
  vería como que la pieza rebota de vuelta al origen antes de llegar. Por
  eso `loadFen()`/`load()` (que es por donde entra la posición que llega de
  Supabase) es la única puerta con deslizamiento; `_applyMove()`/`tryMove()`
  (el clic o el arrastre propios) solo actualizan el resalte, sin animar.
- **El resalte SÍ es el mismo `bg-accent-400/30` que ya usaba
  `variantes-board.js`** para su última jugada — no una clase nueva, para
  que las dos familias de tableros se vean iguales.
- En Niebla de Guerra, el resalte de la última jugada respeta la niebla: si
  la casilla de destino queda cubierta, ni se marca ni se desliza nada ahí
  — lo contrario sería delatar dónde cayó una pieza que la niebla tendría
  que estar tapando.

### El tamaño de las casillas

El tablero de la portada tenía casillas de **36 px** en un celular de 360, y la
guía de Apple y la de Google piden 44 px para algo que se toca con el dedo. El
tablero recupera el relleno de la tarjeta con `-mx-4 sm:mx-0`: la tarjeta lo
conserva para el encabezado y los controles, pero el tablero no. Quedó en 40 px
(360), 44 px (iPhone) y 47 px (Android normal).

Al hacerlo salió otra vez la piedra de siempre: `-mx-4` **no estaba en el CSS
compilado**, así que la clase no pintaba nada y la medida no se movía. Hay que
correr `node herramientas/css-construir.js` al agregar una clase que no estaba
en ninguna parte del sitio.

## Contraste: el color nunca se elige a ojo

Todo texto llega al mínimo de WCAG AA (4.5 para texto normal, 3 para el
grande), **medido contra el fondo real, no contra blanco**: el cuerpo de la
página es `brand-50`, no `#fff`, y ahí un color puede perder medio punto.
`herramientas/` no tiene un validador propio: se mide en el navegador con la
prueba de accesibilidad, que compone las capas semitransparentes y se salta lo
que está sobre un degradado, porque contra un degradado no hay un número único.

- La paleta tiene **un tono por tema**, no uno solo para los dos: ningún color
  puede llegar a 4.5 contra blanco y contra `brand-900` a la vez (habría que
  estar por debajo de 0.18 de luminancia y por encima de 0.24 al mismo tiempo).
  Por eso se agregaron `brand-350` y `brand-450` — el par apagado— y
  `accent-700`, la versión del ámbar que se lee sobre fondo claro.
- Los pares que se usan: `text-brand-450 dark:text-brand-350` para el texto
  secundario, `text-brand-500 dark:text-brand-300` para descripciones,
  `text-brand-600 dark:text-brand-300` para texto normal y
  `text-accent-700 dark:text-accent-400` para las etiquetas ámbar.
- **Al escribir un par claro/oscuro, el número sube en uno y baja en el otro.**
  Había 38 casos de `text-brand-300 dark:text-brand-600`, que es el par al
  revés: el tono claro sobre fondo claro (1.95) y el oscuro sobre fondo oscuro
  (1.93). Los dos ilegibles, en las dos pantallas.

## Coronar: la pieza la elige quien juega

Un peón que llega a la última fila se convierte en dama, torre, alfil o
caballo, y **la elección es de quien juega, en todos los tableros**. Varios
tableros mandaban `promotion: "q"` fijo: la clase en vivo, los torneos y las
partidas (`js/clases-board.js`), el bot, el tablero del examen
(`js/tablero-pregunta.js`), Racha táctica, ¡Te reto!, el diagnóstico,
Aprender, Prácticas y Tipos de entrenamiento. El peón se volvía dama sin
preguntar. No daba ningún error: solo que la subpromoción —a veces la única
jugada que gana, o la única que no ahoga— no se podía jugar, y en los
ejercicios que la piden la respuesta correcta era imposible.

- **La pregunta es una sola**, `js/coronacion.js`: `Coronacion.pedir(color,
  alElegir)` abre un `<dialog>` modal con las cuatro piezas (dibujadas como
  las eligió el alumno, con `PiezaPreferida`, y **con el nombre escrito**: la
  figura nunca va sola). El foco arranca en la dama, las flechas pasan de una
  a otra y Enter elige; Escape o «Cancelar» devuelven `null` y la jugada no se
  hace. `Coronacion.hayQueElegir(juego, desde, hasta)` dice si hace falta
  preguntar.
- Lo pone `herramientas/tablero-cabecera.py` en toda página con tablero. Las
  que arman el tablero entero desde su `js/` (Racha táctica, ¡Te reto!, el
  diagnóstico, Aprender, Prácticas) no dejaban rastro en el HTML y el script
  no las veía: van nombradas en `TIENE_TABLERO`.
- Los tableros de las variantes (`niebla-board`, `crazyhouse-board`,
  `cartas-board`, `duelo-board`, `variantes-board`, `fourplayer-board`) ya
  preguntaban por `onPromotionNeeded`; el bot se lo pasaba contestando
  `cb("q")`. Ahora le pasa `Coronacion.pedir`.
- **Una jugada ESCRITA no pregunta**: si dice la pieza (`e8=C`) se juega esa,
  y si no la dice, dama, que es lo que se entiende al escribir `e8`
  (`js/comandos-tablero.js`).
- Donde la solución guardada corona (Racha táctica, ¡Te reto!, el diagnóstico),
  la pieza cuenta: coronar dama cuando la solución es caballo ya no es un
  acierto.

`verificar-coronacion.js` barre `js/` buscando una jugada con la dama escrita a
mano, mira que cada página con esos tableros cargue el módulo, y en el
navegador prueba el diálogo (teclado, Escape, foco, contraste en claro y
oscuro) y que el tablero del examen juegue `a8=C` cuando se elige el caballo.

## El tablero cabe en la pantalla (js/tablero-cabe.js)

En Habilidades (`entreno/tipos.html`) el tablero solo tenía un ancho máximo
(420 px), y en una pantalla baja —una laptop de 1366 × 768 con el navegador al
125 %, o con la barra de tareas— se cortaba por abajo: se veía la fila 1 y no
la 8. El alto de la pantalla no se puede adivinar con un `vh` fijo, porque lo
que hay arriba del tablero (encabezado, título, descripción, la posición A de
Siete diferencias) cambia de un ejercicio a otro.

- `js/tablero-cabe.js` mide, en cada tablero con `data-cabe`, cuánto queda
  desde su borde de arriba hasta el de abajo de la ventana y lo deja en la
  variable `--alto-cabe`. La página la usa como un tope más:
  `max-width: min(420px, var(--alto-cabe, 420px))`. El tamaño máximo lo sigue
  poniendo la página; sin el módulo, queda como antes.
- **Nunca baja de 260 px**: más chico, las piezas no se distinguen. Si para
  entrar sin bajar tendría que ser más chico, se toma el alto que entra entero
  al bajar hasta él, debajo del encabezado fijo.
- Se vuelve a medir al cambiar el tamaño de la ventana y al cambiar el alto de
  la página (`ResizeObserver` del `body`), y solo escribe si cambió: así no se
  queda dando vueltas.
- Para usarlo en otra página: el script, `data-cabe` en el tablero y el
  `min(…, var(--alto-cabe, …))` en su `max-width`.

`verificar-tablero-cabe.js` mide la pantalla de verdad en una laptop baja, una
pantalla alta (sigue de 420 px), un celular de pie (lo manda el ancho) y una
pantalla muy baja.
