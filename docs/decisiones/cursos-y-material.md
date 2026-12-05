# Cursos y material

Notas de diseño para Claude, sacadas del CLAUDE.md de la raíz: cursos, su material de estudio, el catálogo, la guía del profesor y el video.
El índice de todos los temas y las reglas que valen para todo el sitio
están en `CLAUDE.md`.

## Cursos

Decisión vigente: el **temario es público** (portada, descripción y lista de
lecciones de `cursos/<curso>.html`, visibles sin sesión) pero el **contenido
completo de las lecciones y su material solo lo baja una cuenta de la Academia
con el acceso vigente**, a propósito, para motivar la inscripción.

- `cursos/<curso>.html`: portada y temario del curso — público, enlazado desde
  el menú del sitio y el pie de página.
- `cursos/protegido/<curso>.html` (y `protegido/data/`): el fragmento con las
  lecciones completas y los datos de sus tableros.
- `cursos/recursos/<curso>/`: cuadernillos, presentaciones y material
  accesible.

### El candado de los cursos está en el servidor, y no depende de ningún secreto

**Hasta septiembre de 2026 no había candado**: `js/curso-acceso.js` decidía en
el navegador si pedir el fragmento, y eso decide qué se **pinta**, no qué se
puede bajar. Cualquiera con la dirección exacta se llevaba el curso entero y
los 75 MB de material.

**El primer candado se abandonó** y conviene saber por qué: `worker.js` exigía
una cookie firmada con una variable de entorno de Cloudflare
(`COURSE_PASSWORD`), canjeada por la sesión vía `/api/curso-auth-session`.
Cuando la variable se perdió, dejó afuera a **todos**, incluido el profesor.

**El de ahora no guarda nada en Cloudflare**:

- `js/supabase-client.js` (`window.SesionCursos`) copia el token de acceso de
  la sesión a la cookie `ai_sesion_cursos`, con `SameSite=Lax` y **una copia
  por carpeta que cuida el worker** (`Path=/cursos/` y `Path=/material/`, la
  lista `RUTAS`): el navegador la manda solo ahí. Con solo `/cursos/`, todo lo
  de `material/` (los libros y las fichas, comprados o canjeados por puntos)
  contestaba «Hace falta iniciar sesión» a quien lo tenía pagado, y ningún
  verificador lo vio porque ponían la cookie a mano; `verificar-worker.js` ahora
  comprueba que cada carpeta de `PROTEGIDO` caiga bajo una ruta de la cookie. Es el mismo token que ya está
  en `localStorage`, así que no expone nada nuevo. Se escribe al cargar, en cada
  cambio de sesión y **justo antes de pedir un fragmento** (`curso-acceso.js`,
  `curso-academia.js` y `sesion.html` llaman a `SesionCursos.guardar()`), para
  no depender del orden en que supabase-js avisa que renovó el token.
- `worker.js` le pregunta a Supabase `acceso_vigente()` con ese token y la
  clave pública (la misma de `supabase-client.js`; el verificador comprueba que
  no se separen). PostgREST rechaza un token vencido, mal firmado o de otro
  proyecto, y la función respeta el interruptor de acceso pagado (ver «El
  candado de verdad: políticas RESTRICTIVAS»): es **la misma pregunta que ya
  cierra la base**. La respuesta se recuerda 5 minutos por token para no
  preguntar por cada archivo de una lección.
- **Sin sesión: 401. Sin acceso vigente: 403.** Si era una página (abrir un PDF
  desde un enlace), se explica en una página propia que ofrece iniciar sesión y
  vuelve a la **portada del curso**: el login solo acepta volver a un `.html`.
  Esa página la arma el worker, así que `_headers` no le pone nada: lleva sus
  propias cabeceras de seguridad.
- **Si Supabase no contesta (red, 5xx), se deja pasar**, la misma regla que
  `acceso-vigente.js`: una caída no puede dejar sin su material a todos los que
  pagaron. En ese caso solo pasa un token de este proyecto, sin vencer y **con
  su firma comprobada en el worker** (`firmaValida()`, con la clave pública ES256
  de Supabase escrita en `CLAVES_PUBLICAS`). **Cuando Supabase contesta, decide
  solo Supabase**: si el formato del token cambiara algún día, el worker no
  puede repetir el error del candado anterior y dejar afuera a todo el mundo.
- **Hasta el 10/11/2026 la firma no se miraba**: con Supabase caído o lento
  (más de 4 s), un JSON escrito a mano con el `iss` del proyecto, `role`
  y `exp` abría `cursos/protegido/`, `material/` y el código con licencia. La
  clave pública va escrita en el worker y no se pide al `jwks.json` porque el
  caso que importa es Supabase caído, y ahí tampoco contestaría. Comprobado en
  los registros de Supabase: los 44 476 pedidos con sesión de un día venían
  firmados con ES256 y esa clave. **Si Supabase rota la clave**, se copia la
  nueva de `/auth/v1/.well-known/jwks.json` a `CLAVES_PUBLICAS`; mientras no,
  con Supabase arriba no cambia nada, y caído un token con la clave nueva no
  pasa (queda anotado en el registro del worker). `verificar-worker.js` firma
  tokens de verdad con una clave de prueba y comprueba que uno inventado, uno
  alterado o uno con otra clave no pasen.
- **`run_worker_first` en `wrangler.jsonc` es la mitad del candado.** Con
  Workers Assets, un archivo que existe se sirve directo, **sin pasar por el
  worker**: sin esa línea el código está perfecto y el candado no existe, sin
  ningún error. Nombra esas carpetas y `material/`; el resto del sitio se sirve
  como siempre.
- `cursos/recursos/<curso>/` abre con el acceso vigente **o** con la compra de
  ese material, y los libros sueltos viven en `material/<producto>/` y abren
  solo con su compra (ver «La tienda con permiso por producto» en
  cobros-acceso-y-tienda.md).
- Lo que queda abierto a propósito: la portada y el temario,
  `guia-del-profesor-accesible.html` (la ayuda «?») e
  `instrucciones-adaptadas.pdf` (va en el correo de bienvenida).

**Al tocar `worker.js`, `wrangler.jsonc` o `SesionCursos`, correr
`node herramientas/verificar-worker.js`** (sin red: cambia `fetch` por un
Supabase de mentira). Comprueba sin cookie, con un token vencido o inventado,
con acceso y sin él, con Supabase caído, que la portada siga pública, que la
URL, la clave y el nombre de la cookie sean los del sitio, y que
`run_worker_first` nombre las dos carpetas. Para verlo con el runtime de
Cloudflare: `npx wrangler dev` **desde una copia** del sitio sin
`node_modules` — en la carpeta del repositorio se queda recargando en bucle,
porque vigila `./` entero y escribe su estado en `.wrangler/`.

Para armar un curso nuevo del tipo "clásico" (lecciones de texto con su
presentación y su PDF de ejercicios) está `herramientas/curso-generar.py`: se
escribe el contenido en `herramientas/cursos/<slug>.json` (bloques, lecciones,
párrafos y la tarea de cada una) y el script genera la portada, el fragmento
protegido y los 2 archivos por lección en `cursos/recursos/<slug>/`. La portada
se clona de un curso existente, así que el encabezado, el menú y el pie siguen
siendo los mismos en todos. Necesita `pip install python-pptx reportlab`. Lo
único que queda a mano es la tarjeta en `cursos.html` y los enlaces de "curso
anterior / siguiente" de los dos cursos vecinos, porque el orden es una
decisión editorial.

Los cursos con tablero interactivo tienen además su JSON de posiciones en
`cursos/protegido/data/<slug>.json` y cargan el visor correspondiente
(`js/finales-100.js` para posiciones sueltas, `js/curso-partidas.js` para
partidas comentadas).

`js/finales-100.js` **ya no es solo de "Los 100 finales"**: elige su archivo de
datos según el `data-course` de `#course-content-body`, así que el mismo visor
—tablero, línea jugada a jugada y práctica contra Stockfish— sirve para
cualquier curso. Para sumarle posiciones a un curso generado: se escriben en el
campo `diagramas` de la lección (FEN, turno, resultado, pregunta, comentario y
la línea en notación inglesa) y `herramientas/curso-posiciones.js` las expande
al archivo de datos, verificando de paso que la FEN cargue, que la posición sea
legal y que cada jugada exista. La portada suma sola el CSS y los scripts del
visor cuando el curso trae posiciones.

**El resultado que promete cada posición se verifica con motor, no a ojo**:
`herramientas/verificador-motor.html` expone el Stockfish del sitio para
analizar desde un script (ver `herramientas/README-verificacion.md`). Hay que
evaluar la posición inicial **y la final de la línea**: así se descubrió que una
posición de Lucena del curso "Estrategia en el final" tenía el rey negro
demasiado cerca y la técnica del puente no ganaba, aunque todas las jugadas
fueran legales.

### Los adjuntos de un curso van en un bucket privado

`curso-adjuntos` (migración `20261001021252`) nació **público**, y en un bucket
público el archivo se baja con su enlace (`/storage/v1/object/public/…`) sin
pasar por ninguna política: las de `storage.objects`, que lo dejaban solo a
administración, no contaban. Lo que se adjunta a un curso es lo que se vende,
así que con el enlace cualquiera se saltaba el candado de arriba. Se hizo
privado antes de que tuviera un solo archivo (`20261001142925`): cada bajada
pasa por `curso_adjuntos_archivos_select` y por la verificación en dos pasos de
`storage.objects`. **Quien deba verlo después (un alumno con el acceso
vigente) lo abre con un enlace firmado de pocos minutos**, nunca haciendo
público el bucket, y la política que lo permita pregunta lo mismo que el
worker (`puede_bajar()`).

### Los cursos escondidos

Seis cursos están **escondidos a alumnos y profesores** (octubre de 2026, a
pedido del dueño): Fundamentos del Ajedrez, Aperturas y Defensas, Cálculo y
Visualización, Finales Prácticos, Estrategia y Táctica y Preparación para
Torneos. Siguen en el repositorio y quien administra los sigue abriendo, para
revisarlos o terminarlos. La lista vive en **dos lugares que tienen que decir
lo mismo** (`verificar-worker.js` lo comprueba):

- `js/cursos-ocultos.js` decide qué se **pinta**: «Mis cursos» les quita la
  tarjeta (vienen con `hidden` en el HTML para que no se asomen mientras se
  pregunta quién mira; a administración se le muestran con «Escondido a
  alumnos y profesores»), la página del curso dice que no está disponible sin
  pedir el contenido, y los enlaces «curso anterior / siguiente» que llevan a
  uno escondido se van. Tampoco se ofrecen en el material de la clase
  (`sesion.js`), en tareas y exámenes (`MaterialPlataforma.cursos()`), ni en
  «Sigue con tu curso» o el «Continuar» de Informes. En la clase, tareas y
  exámenes se esconden **también para administración**: quien administra no da
  clase. Con «Ver como: profesor» o «alumno» `AccesoAdmin.esAdmin()` dice que
  no, así que los ve escondidos como ellos.
- `worker.js` (`OCULTOS`) decide qué se **baja**: para esos cursos,
  `cursos/protegido/` y `cursos/recursos/` preguntan
  `puede_bajar(curso, false)`: el acceso a la Academia no basta, pasan
  administración y quien compró ese material en la tienda (pagó por él). La
  página de 403 dice «Este curso no está disponible».
- Los recursos de esos cursos se sacaron del plan de entrenamiento
  (`js/plan-entrenamiento.js`): mandaban a una portada de un curso que el
  alumno no puede abrir. Si un curso se vuelve a abrir, se quita de las dos
  listas y se le devuelve su renglón al plan.
- **Lo que queda igual a propósito**: las portadas públicas (`cursos/<curso>.html`,
  el catálogo `cursos.html`) y la tienda no se tocaron, y el avance que un
  alumno ya tenía en esos cursos sigue en sus informes: es historia, no se
  borra.

`node herramientas/verificar-todo.js cursos-ocultos worker` lo comprueba.

### «Marcar lección como estudiada» nunca guardó nada

`curso-academia.js` guarda cada lección estudiada en `training_progress` con
`activity = 'curso'`, pero `'curso'` no estaba en
`training_progress_activity_check`: la base rechazaba cada fila y el alumno
veía «No se pudo guardar el avance. Revisa tu conexión…», que culpaba a la red.
No había ni una fila de `'curso'` en la base. Se agregó en
`20260929213024_training_progress_curso.sql`, y `verificar-finales.js` («La base
acepta cada actividad que se registra») ahora mira también los `insert`
directos a `training_progress`, no solo `EntrenoProgress.log()`: fue por ahí que
se escapó.

### Los cursos, recorridos con lector de pantalla

`js/curso-adaptado.js` retoca el fragmento del curso después de que
`curso-academia.js` lo inyecta (se engancha al evento `curso:contenido`). Hace
tres cosas, y **una de ellas no depende del Modo Adaptado a propósito**.

**1. Los encabezados, SIEMPRE.** El curso no se podía recorrer: el título de cada
lección era un `<summary>` —que se anuncia como botón, no como encabezado— y los
títulos de bloque eran `<h4>` colgando de un `<h2>`, saltándose el h3. Quien usa
lector de pantalla se mueve saltando de encabezado en encabezado, así que para
llegar a la lección 14 había que tabular por las trece anteriores con todos sus
enlaces de material. El remapeo encaja con lo que ya estaba escrito:

    h2 "Tus lecciones"  →  h3 Bloque  →  h4 Lección  →  h5 secciones

Los `h5` de dentro de las lecciones ya venían así, o sea que solo hubo que bajar
el bloque y subir la lección. **Va siempre y no solo en Modo Adaptado**: ese modo
se enciende a mano o se adivina (por el contraste del sistema o por el primer
Tab), así que puede estar apagado para alguien que usa lector de pantalla — la
accesibilidad de verdad es de la semántica, no de un modo visual, como dice la
cabecera de `js/adaptive-mode.js`. Y a quien ve la página no le cambia nada: el
encabezado va `inline` dentro del summary, con su mismo estilo.

- El encabezado va **dentro** del `<summary>` (el HTML lo permite): así se
  anuncia como las dos cosas, encabezado para saltar y botón para abrir.
- La marca de ✔/🔒 que pone `curso-academia.js` queda **fuera** del encabezado,
  así que saltando de encabezado en encabezado se oye el título limpio. El
  `aria-label` que explica por qué está bloqueada sigue en el summary.

**2. Solo el material adaptado, en Modo Adaptado.** Cada lección ofrece el
cuadernillo en PDF, el mismo material en HTML accesible, la presentación y la
hoja de ejercicios. El PDF y la presentación son diagramas con marca de agua —
para un lector de pantalla son lo peor que se le puede dar, que es justamente
por lo que existe la versión accesible. Se esconden. **El video se queda**: un
video es audio, y eso sí se oye. Y va un aviso arriba explicando qué falta y por
qué: si no, parecería que a las lecciones les faltan cosas.

**3. La posición escrita, junto al cuadro de comandos.** Los tres visores
(`finales-100.js`, `curso-partidas.js`) ya contaban la posición en palabras y ya
dejaban escribir la jugada en vez de arrastrarla — pero lo contado vivía en un
párrafo `sr-only` al final del visor, lejísimos del cuadro donde se escribe. Ese
párrafo se mueve justo encima del cuadro y, en Modo Adaptado, se hace visible:
leer la posición y contestarla son el mismo gesto. **Ya no es región viva**:
releer las treinta y dos piezas con cada jugada tapaba todo lo demás. Lo que
se anuncia es la JUGADA, en palabras, en `.f100-anuncio` / `.cp-anuncio`
(«Jugaste: …», «El motor jugó: el caballo negro va de gustav 8 a felix 6. Te
toca.»; antes solo decía «Te toca»), y la posición se pide con «posición».

**4. El recuadro es el común** (`CuadroComandos`, con `.cc-input`): entiende
jugadas, las preguntas al tablero («caballos», «qué ataca e4»…), recorrer
escribiendo («siguiente», «jugada 5»), «practicar», «girar», «terminar» y, en
las partidas, «adivinar», «pista», «seguir» y «solución». Las páginas de
`cursos/academia/` están escritas a mano y no cargaban esas piezas:
`CursoAdaptado.piezas(cb)` las trae en orden, con ruta relativa, solo las que
falten. La vista pública (`cursos/*.html`, sin `curso-adaptado.js`) se queda
con un recuadro sencillo que solo entiende jugadas.

**5. En Modo Adaptado, el tablero es de casillas y no un dibujo.** El SVG no
tiene casillas que se recorran (los `<rect>` no tienen `.click()` y el foco no
se ve): `CursoAdaptado.tablero(host, fen, opts)` dibuja las 64 con
`EjercicioTablero.dibujar` y monta `TableroAccesible` (una parada de Tab,
flechas, o/z/m/x, Intro para elegir la pieza y el destino donde el curso pide
una jugada). El estado de cada casilla va escrito en `data-estado` («puedes
capturar ahí», «tu jugada, correcta»…). Las casillas cuentan la posición
DIBUJADA, no la partida del visor: al adivinar, la partida se queda en la
pregunta mientras el tablero ya muestra la jugada. Fuera del Modo Adaptado sigue
el SVG de siempre, y al cambiar el modo en caliente se repinta. `sesion.html` no
carga `curso-adaptado.js`: ahí los visores siguen con el SVG.

**6. Los diagramas avanzan sin escribir, y de uno se pasa al siguiente.** La
queja de los alumnos ciegos era «los diagramas no avanzan», y eran tres cosas,
ninguna con un error en pantalla:

- **Con el recuadro vacío, Intro no hacía nada.** En «Repasar mis clases» y en
  el tablero de Estudio, Intro o → avanzan una jugada (`recorrer` de
  `js/cuadro-comandos.js`); en los cursos había que escribir «siguiente» en
  cada jugada, y quien venía de allá apretaba Intro y el recuadro se quedaba
  callado. Ahora los tres visores (diagrama, partida y ejercicio) llevan su
  `recorrer`: Intro o →, la siguiente; ←, la anterior; Inicio y Fin, las
  puntas. Va por las mismas palabras que se escriben (`pasoVacio`), así dice
  lo mismo: que la solución está tapada, que ya es la última. Al adivinar las
  jugadas clave, Intro es «seguir» cuando toca.
- **Al terminar la línea no había cómo seguir.** «siguiente» contestaba «Ya
  estás en la última jugada» y para llegar al otro diagrama había que salir del
  recuadro y buscarlo con el lector. **«diagrama siguiente» / «diagrama
  anterior»** (también «ejercicio», «partida») llevan el foco al recuadro del
  otro visor de la MISMA lección y dicen cuál es: «Diagrama 2 de 14: Final 1 ·
  diagrama 2: El cuadrado dibujado. Ganan blancas.». El nombre sale de lo que
  la lección escribe justo encima del visor. Y el aviso de la última jugada
  dice cómo seguir. Está una vez, en `CursoAdaptado.otroVisor()`, para los dos
  módulos; a mitad de una práctica contesta que primero se termine.
- **La tecla H saltaba por encima de los diagramas.** Una lección trae hasta
  veinticuatro, y el único encabezado era el de la lección. El rótulo de cada
  visor («Final 1 · diagrama 2», «Jálifman – Svéshnikov») lleva ahora
  `role="heading"`, un nivel por debajo del encabezado de la lección que lo
  precede (sin contar los de otro visor: la ayuda del recuadro trae sus `h3`).
  Con `role` y no cambiando la etiqueta: a quien ve la página no le cambia nada.

Para poner la posición en un tablero de verdad está «dictar» (ver «El dictado:
la posición pieza por pieza, y la voz más lenta»).

**6. Los diagramas fijos también dicen su posición.** Al revisar, el 24/11/2026,
si en todos los cursos se puede leer de qué posición se habla, quedaban los
diagramas FIJOS (`.cp-static`: un dibujo con su pie, sin línea que recorrer;
hoy los trece de «Desequilibrios de material»). No tienen visor, así que nadie
contaba su posición: el SVG era una imagen sin nombre y el pie habla de ella
(«Dama y alfil contra dos alfiles…») sin decir dónde está nada. Era lo único de
esas lecciones que en Modo Adaptado no se podía leer, y no daba ningún error.
Ahora `curso-adaptado.js` le pone la misma `.curso-posicion` que a los visores,
contada con el MISMO `describe()` de `curso-partidas.js` (que por eso se exporta
en `CursoPartidas.describe`) a partir del `data-fen-actual` que el diagrama ya
traía escrito para el botón de `sesion.js`. Va en la columna del pie, encima de
él (primero qué hay, después qué significa), y el SVG queda `aria-hidden`: lo
que cuenta la posición es el párrafo. Todos los demás cursos con posiciones
pasan por los dos visores, que ya la contaban; los cursos solo de texto no
hablan de ninguna posición concreta.

**Lo que decide qué se ve es el CSS** (`html.adaptive-mode` en `css/styles.css`),
no el JavaScript: así encender y apagar el modo surte efecto al instante, sin
volver a recorrer el contenido del curso.

#### "alfils" y "peónes" no son palabras

El plural de las piezas se calculaba sumando una letra —`alfil`+`s`,
`peón`+`es`— y el lector de pantalla las decía tal cual. Estuvo así en **61
materiales accesibles y en el libro del diagnóstico**, o sea justo en lo único
que esas personas pueden leer, y nunca dio un error: solo se oía mal.

Ahora el plural va **escrito**, en dos tablas que son la misma: `PIECE_PLURAL` de
`js/blind-notation.js` (el navegador, vía `BlindNotation.pieceLabel()`) y
`PLURAL_PIEZA` de `herramientas/lib/describir-fen.js` (los generadores). Los
archivos que ya estaban generados se corrigieron con las dos únicas palabras que
salían mal; las otras cuatro (damas, torres, caballos, reyes) ya salían bien.

**Al tocar los cursos de Academia, `curso-adaptado.js` o los visores, correr
`node herramientas/verificar-curso-adaptado.js`** (con el sitio en
localhost:8777, playwright y `npm install chess.js@0.10.3`). Los cursos están
detrás del login, así que `verificar-css.js` no ve nada de esto. Comprueba el
árbol de encabezados (un solo h1, ningún nivel saltado, una lección = un
encabezado, y que el summary siga abriendo), qué material se ofrece en cada modo,
que la posición escrita esté pegada al cuadro de comandos y **se vea de verdad**
en Modo Adaptado (se mide el `position` que calcula el navegador, no la clase), y
que no quede ningún plural inventado ni en los generadores ni en los archivos ya
generados, que ningún fragmento de curso vuelva a traer un enlace de video y que
ninguna página de curso de la Academia vuelva a repetir el temario. Y «Avanzar
con Intro y pasar de un diagrama al siguiente»: Intro, las flechas, Inicio y
Fin en un diagrama y en una partida, «diagrama siguiente» y «anterior» (se mira
dónde quedó el foco y qué dice el aviso) y que cada diagrama sea un encabezado.

### Los cursos ya no ofrecen video, y dentro de la plataforma no repiten el temario

Dos cosas que se quitaron de los cursos, por razones distintas:

- **Los 86 enlaces a video, fuera.** Vivían en seis de los diez fragmentos de
  `cursos/protegido/`, apuntando a YouTube. Con ellos se fueron las frases que
  los prometían —"Video, ejercicios interactivos…", "con su video explicativo",
  "lecciones en video"— en `cursos.html`, en las diez portadas públicas y en las
  diez páginas de la Academia: una promesa que la lección ya no cumple es peor
  que no hacerla. Lo que **no** se tocó es `tv.html`, que es la TV en vivo y no
  tiene nada que ver, ni las frases de la portada que contrastan las clases en
  vivo con "videos grabados", que siguen siendo ciertas. El campo `video` de
  `herramientas/lib/leer-curso.js` se fue también: no lo leía nadie y sugería
  que aún los hay.
- **El temario introductorio de `cursos/academia/*.html`, fuera.** Ahí abajo
  viene el contenido completo, lección por lección: el índice de arriba decía lo
  mismo dos veces. Y para quien salta de encabezado en encabezado no era solo
  repetición — había que recorrer el índice entero antes de llegar a la primera
  lección de verdad. **Las portadas públicas de `cursos/` lo conservan**: ahí el
  temario es lo único que hay, y es lo que se mira antes de inscribirse.

## Para quien administra, el contenido está todo abierto

El sitio abre su contenido de a poco: la lección siguiente cuando la anterior
queda estudiada, el nivel siguiente cuando el anterior queda resuelto. Para el
alumno eso es el camino; para quien administra es un estorbo — no puede revisar
ni preparar material que todavía no resolvió. Así que `js/acceso-admin.js`
responde una sola pregunta, una vez por carga de página
(`await AccesoAdmin.init()` y después `AccesoAdmin.esAdmin()` ya sin esperar), y
los cuatro candados del sitio la consultan:

- `js/curso-academia.js` → `estado()` — las lecciones de los cursos de Academia.
- `entreno/aprender.html` → `isUnlocked()` — las lecciones de Aprende.
- `concentracion.html` → `nivelDesbloqueado()` — los niveles.
- `ilumina-tablero.html` → `nivelDesbloqueado()` — los niveles.

**Es solo `is_admin`, no el rol de profesor.** Al profesor esto no le cambia
nada a propósito: lo suyo es "Desbloquear hasta el tema" de `informes.html`, que
le abre el curso **a un alumno concreto** (tabla `course_unlocks`) y deja
rastro. Abrirle todo a todo profesor sería otra decisión, y no es la que se
pidió.

Sin sesión, sin red o si la consulta falla, responde que **no**: el peor caso es
que quien administra vea la página como la ve un alumno, nunca al revés.

Como todo filtro del sitio, esto decide qué se **pinta**, no qué se puede leer:
`cursos/protegido/<curso>.html` ya viaja entero a cualquier cuenta con el
acceso vigente, así que abrirlo acá no destapa nada que estuviera bajo llave.

**Al tocar cualquiera de los cuatro candados, correr `node
herramientas/verificar-contenido-admin.js`** (con el sitio en localhost:8777 y
playwright). Abre las cuatro páginas en un navegador de verdad, tres veces cada
una —alumno, profesor y administración, con el mismo progreso: ninguno— y
cuenta cuántas lecciones o niveles quedaron abiertos: todos para administración,
solo el primero para los otros dos.

## El material de estudio de cada lección

Cada una de las **186 lecciones** de los diez cursos tiene dos archivos de
estudio, enlazados desde la propia lección:

- `cursos/recursos/<curso>/NN-<leccion>-material.pdf` — el cuadernillo: de qué
  trata la lección, los conceptos que toca con su error frecuente, ejemplos con
  diagrama, ejercicios, preguntas con su respuesta y las fuentes.
- `cursos/recursos/<curso>/NN-<leccion>-material-accesible.html` — el **mismo**
  contenido para quien usa lector de pantalla.

**La versión accesible no es un PDF, a propósito.** Un PDF con diagramas, marca
de agua y cifrado es lo peor que se le puede dar a un lector de pantalla. En el
HTML cada posición va descrita pieza por pieza ("Rey blanco en e4; peón blanco
en d3"), con la línea escrita y la FEN por si se quiere cargar en un programa,
así que no hace falta ver ninguna imagen — y no hay ninguna: el verificador
falla si aparece un `<img>`.

**Lleva de vuelta al curso, arriba y en el pie.** El material se abre en su
propia pestaña desde la lección, y sin esos enlaces quedaba en un callejón sin
salida: no tiene el encabezado del sitio ni el menú, así que lo único que
quedaba era el botón "atrás" del navegador, que con lector de pantalla no
siempre está a mano. Arriba va como región de navegación con su nombre; abajo,
dentro del pie, como párrafo — dos `<nav>` con el mismo nombre se anuncian como
dos regiones iguales y no se sabe cuál es cuál. Va en los dos extremos porque el
documento es largo: quien termina de leerlo no tendría que subir de nuevo para
salir.

**Lo mismo en todas las demás versiones accesibles** (los libros de
`material/`, el libro del diagnóstico, las fichas de estudio, los cuentos de
Peonita y los doce tomos de «Una clase al día»): la posición iba en un párrafo
(`<p class="posicion">… Piezas blancas: rey en g1; torres en a1, f1…`). Ahora
es un bloque con una pieza por renglón, escrito por **una sola función**,
`posicionHtml()` de `herramientas/lib/posicion-accesible.js`, que usan los doce
generadores (y `piezasHtml()`, la de las lecciones). Ahí el rótulo «Piezas
blancas: 14» va en negrita y no como encabezado: cada libro ya tiene su árbol
de encabezados. Las casillas sueltas de la prosa también van dichas. Los PDF,
los Word y los EPUB no se tocaron.

**Y las líneas de jugadas de los libros, igual.** «Solución. 32… torre eva 1,
33. dama captura eva 1, …» iba en un párrafo; ahora cada jugada es un renglón
(«32. Negras: torre eva 1.») bajo «Solución: 5 jugadas». Lo escribe
`lineaHtml()` del mismo módulo, que parte la línea ya dicha
(`jugadasDeLinea()`, la que también usan las lecciones). Una línea de UNA
jugada se queda en su renglón de texto («Solución. 10, negras: alfil bella 4
jaque mate.»), y lo que no tiene forma de línea no se parte: mejor corrida que
mal partida. En los tomos de «Una clase al día», las **partidas comentadas**
van con una jugada por renglón y su comentario al lado (`<ul class="jugadas">`),
y las soluciones de los ejercicios también.

`verificar-posicion-accesible.js` recorre **todos** los «-accesible» del sitio
(434 archivos, más de 8000 posiciones y casi 9000 líneas): ninguno trae la
posición corrida; en cada bloque con su FEN hay un renglón por cada pieza; y
ninguna línea de varias jugadas ni partida comentada sigue en un párrafo. Un
generador nuevo que vuelva a escribirlas corridas salta ahí. Probado que falla
con una pieza de menos y con la línea de un libro devuelta a su párrafo.

### De dónde sale el contenido (y por qué importa)

Nada de esto se inventa, y esa es la regla:

- El texto de cada lección sale de `cursos/protegido/<curso>.html`, que es de
  Oscar Angulo Cubero. Al extraerlo **hay que cortar antes de los visores**
  (`f100-`, `cp-`, `ac-`): sin eso el material se lleva el aviso de "Activa
  JavaScript…" y, peor, la respuesta del diagrama, que se repite más abajo.
- En `partidas-modelo` la lección **es** el visor de una partida y no tiene
  texto propio: el resumen, la teoría y lo que deja cada partida salen del
  archivo de datos, y los ejemplos son sus propias jugadas comentadas.
- Los conceptos, preguntas y ejercicios viven en
  `herramientas/material/conceptos.json` — 33 conceptos, 132 preguntas y 66
  ejercicios escritos para esto— y se emparejan con cada lección por palabras
  clave, con el área del curso como desempate.
- **Las posiciones no se inventan nunca.** Salen del fondo de 1.178 posiciones
  ya verificadas con motor que tienen los cuatro cursos con archivo de datos.
  Los otros seis cursos **las piden prestadas**, y la posición prestada va
  rotulada con el curso del que viene. Inventar una posición es exactamente el
  error que este repositorio ya cometió una vez, con una "Lucena" que no era
  Lucena.

### Las fuentes, y por qué están separadas en dos listas

Cada cuadernillo termina con **Fuentes** —de dónde sale de verdad lo que
dice— y, aparte, **Para seguir leyendo**. Están separadas a propósito: poner una
bibliografía de libros famosos al pie de un texto que no salió de ellos es
atribución falsa, que es justo lo contrario de lo que una sección de fuentes
tiene que evitar. Por eso la segunda lista dice con todas las letras que el
cuadernillo **no reproduce texto de esas obras**.

`herramientas/material/lecturas.json` guarda esa lectura recomendada por área.
Si algún día se cita algo literal, la cita va con página y comillas dentro del
texto, no en esa lista.

### Firma y protección

- **Oscar Angulo Cubero** va en la portada, en el pie de cada página, en la
  sección de fuentes, en el aviso de uso docente y en los datos del archivo.
- **Marca de agua en todas las páginas**, estampada con `pypdf` y no con CSS
  (misma lección que `herramientas/arbitraje-pdf.js`: con `position: fixed`,
  al paginar Chromium no respeta el centrado y la marca sale corrida).
  Después de estampar hay que **recomprimir y clonar**, o el archivo se va a
  megabytes.
- **El PDF se abre sin contraseña pero no se puede imprimir, copiar ni
  editar.** La contraseña de propietario es `material-ai-2026`, en
  `CLAVE_PROPIETARIO`. **La extracción de texto queda habilitada a propósito**:
  bloquearla dejaría el material fuera del alcance de quien lo lee con lector de
  pantalla, que es justamente a quien esta tanda quiere incluir. Bloquear la
  impresión y la extracción a la vez sería contradecir la mitad del encargo.
- Es protección del formato PDF, no una caja fuerte: con una herramienta se le
  pueden quitar las restricciones. La puerta es otra: `cursos/recursos/` solo
  lo baja una cuenta con el acceso vigente (ver «El candado de los cursos está
  en el servidor»), y `robots.txt` lo deja además fuera de los buscadores.

### Cómo se regenera

    npm install playwright && pip install pypdf
    node herramientas/curso-material-generar.js      # los 372 archivos, ~2 min
    node herramientas/curso-material-enlazar.js      # pone los enlaces

**`--solo-accesible` rehace únicamente los 186 HTML** y no toca ningún PDF (ni
necesita playwright ni pypdf). El cuadernillo sale distinto byte por byte en
cada corrida —lleva la fecha adentro—, así que retocar una línea del HTML no
tiene por qué mover 186 archivos binarios. Sin esa puerta, la tentación es
editar los HTML a mano y que el generador y lo generado se vayan separando.

El enlazador **se puede correr todas las veces que se quiera**: reconoce lo que
puso una corrida anterior por las marcas `<!-- material: inicio -->` y lo
reemplaza en vez de duplicarlo. Eso importa porque el nombre del archivo sale
del título de la lección: corregirle una tilde a un título dejaría el enlace
viejo apuntando a un archivo que ya no existe.

`herramientas/lib/tablero-svg.js` dibuja los diagramas y lo comparten este
generador y el de las tarjetas de `cursos.html`: una segunda copia de los mismos
dibujos se iría separando de la primera a la primera corrección. **Lee las
piezas de `js/chess-piece-svg.js`**, que es donde viven hoy; estuvieron dentro
de `js/finales-100.js` y al mudarse nadie tocó esta línea, así que los dos
generadores morían al arrancar con "No se encontraron las piezas". No se notó
en meses porque no rompe el sitio: solo rompe regenerar.

**Al tocar cualquiera de estas piezas, correr
`python3 herramientas/verificar-material.py`** (necesita `pypdf`). Comprueba
archivo por archivo que cada lección tenga sus dos enlaces y que apunten a algo
que existe, que cada PDF esté cifrado y se abra sin contraseña, que NO deje
imprimir, copiar ni modificar pero SÍ extraer texto, que lleve al autor en los
datos y en el texto, que tenga marca de agua en **todas** las páginas, y que la
versión accesible no dependa de ninguna imagen, tenga los encabezados en orden
y describa en palabras el diagrama que el PDF dibuja. Lo que se rompe acá no da
error en pantalla: un PDF sin proteger se baja igual y un enlace roto solo lo ve
el alumno.

### Las jugadas: en español, y dichas en lo accesible

Regla del dueño: **todo lo que se escribe va en algebraica española** (R rey,
D dama, T torre, A alfil, C caballo: «Cf3», «Axc6», «Txe8+», «e8=D», «O-O»), y
**en lo hecho para quien no ve —todo archivo «-accesible»— la jugada va dicha**
en el formato de ajedrez para ciegos: «caballo felix 3», «alfil captura cesar 6
jaque», «eva 8 corona dama», «Enroque corto». «Cf3» el lector de pantalla lo
deletrea y no se entiende.

- Los archivos de datos (`cursos/protegido/data/*.json`, el banco del
  diagnóstico) guardan el SAN inglés que lee chess.js y **no se tocan**: se
  convierte al escribir, con `herramientas/lib/notacion.js`. El formato dicho
  no se escribe a mano: lo da `BlindNotation.sanSpoken` de
  `js/blind-notation.js`, cargado con `vm`, que es lo mismo que oye el alumno
  en el sitio.
- **La R es el problema**: en inglés es la torre y en español el rey. Por eso
  el generador no adivina cuando sabe: `linea` es inglesa y `linea_es`
  española (`lib/leer-curso.js` devuelve `lineaOrigen`), y el título de una
  jugada comentada sale de `m.san` (`tituloOrigen: "ingles"`). En un texto
  libre decide por las letras que no dejan duda (N, B, Q, K inglesas; C, A, D,
  T españolas); si trae de las dos y además una R, avisa en vez de elegir.
- Lo que **enseña a anotar** se deja escrito también en lo accesible: el
  concepto «La notación y la planilla», la lección de notación de Fundamentos
  y las preguntas `*notacion*` del diagnóstico. Van con
  `data-notacion="escrita"`, que el verificador respeta.
- `node herramientas/verificar-notacion-espanola.js` (sin navegador) recorre
  `articulos/`, `cursos/` y `material/` y falla con una jugada inglesa en el
  texto visible de una página, o con una jugada escrita en un «-accesible». No
  mira atributos ni `<script>`: ahí va el SAN de chess.js. No puede ver una
  línea inglesa hecha solo de jugadas de torre y de peón («1.Rd1 e5»), que es
  igual a una de rey en español: por eso el origen se dice, no se adivina.
- Las presentaciones `.pptx` de las lecciones no tienen generador en el
  repositorio; se corrigieron editando el texto de sus diapositivas. Los
  cuadernillos PDF sí: el generador ya los escribe en español, pero hace falta
  `pypdf` para volver a imprimirlos.

### Lo que queda por hacer

De las 186 lecciones, **92 traen posiciones de ejemplo**. Las que no son sobre
todo de `calculo-y-visualizacion`, `preparacion-para-torneos`,
`estrategia-y-tactica` y `aperturas-y-defensas`: el fondo de posiciones
verificadas es casi todo de finales y de desequilibrios, y no hay de dónde
prestarles. Cuando esos cursos tengan su archivo de posiciones, la corrida se
repite y las toman solas.

## La guía del profesor

`herramientas/guia-profesores.js` arma, desde UN solo contenido
(`herramientas/guia/contenido.json`), tres archivos que dicen exactamente lo
mismo:

| archivo | para qué |
|---|---|
| `material/guia-del-profesor/guia-del-profesor-presentacion.pdf` | diapositivas 16:9, para proyectar en una capacitación |
| `material/guia-del-profesor/guia-del-profesor.pdf` | manual A4, para leer y tener al lado del teclado |
| `guia-del-profesor-accesible.html` | el mismo contenido sin una sola imagen |

Son tres salidas y **no tres documentos**: escritas aparte se irían separando a
la primera corrección y media capacitación quedaría explicando algo que el
manual ya no dice. Es la misma decisión de `js/reporte-armar.js` (una estructura
neutral, tres generadores) y del `informe-html.ts` del correo a la casa. El
generador **exporta sus tres maquetas** (`module.exports` detrás de
`require.main`) para que el verificador las arme él mismo: comprobar una copia
de la maqueta no comprobaría nada.

- **La puerta de entrada es la versión accesible, no el PDF.** La tarjeta
  «📘 Guía del profesor» del panel (grupo Herramientas, solo equipo docente,
  junto a «Planes de clase») apunta ahí: es una página que abre en cualquier
  aparato, trae el contenido completo y desde ella se bajan el manual y la
  presentación. Con el PDF de destino, quien entra desde el celular se baja un
  archivo para leer lo que podía leer ahí mismo, y la versión accesible quedaría
  de repuesto en vez de ser la puerta. Lleva el enlace de vuelta al panel arriba
  **y** en el pie, como el material de estudio: el documento es largo y quien
  termina de leerlo no tendría que subir de nuevo para salir.
- **La marca de agua es la MISMA de los libros** (el logo de Oscar Angulo
  Cubero, rotado y al 11%), estampada con pypdf y no con CSS, por la razón de
  siempre: con `position: fixed` Chromium la repite pero al paginar no respeta
  el centrado. **Cada formato lleva su propia hoja de sello**, del tamaño exacto
  de SU página — una hoja A4 estampada sobre una diapositiva apaisada dejaría la
  marca en una esquina. Después de estampar hay que recomprimir y clonar, o el
  archivo se va a megabytes.
- **Acá SÍ se puede imprimir, al revés que los tres libros.** Aquellos bloquean
  la impresión porque traen las respuestas de una prueba y cuanto menos
  circulen, mejor. Esta guía es lo contrario: es material de trabajo que se
  lleva en papel y se proyecta. Lo que queda bloqueado es **modificarla** y
  reordenarle las páginas. La extracción de texto se deja habilitada por lo de
  siempre: sin ella el archivo queda fuera del alcance de quien lo lee con
  lector de pantalla. `CLAVE_PROPIETARIO` es `guia-profesores-ai-2026`.
- **Cuánto texto lleva una diapositiva decide su tamaño de letra**
  (`densidad()`: holgada, justa, apretada). Sin eso, la lámina con seis pasos y
  tres advertencias se sale de la página, y el desborde **no da ningún error**:
  se imprime cortada y de eso se entera quien está proyectando, delante de todo
  el equipo.
- `--solo-accesible` rehace únicamente el HTML y no toca ningún PDF (ni necesita
  playwright ni pypdf): los PDF salen distintos byte por byte en cada corrida
  porque llevan la fecha adentro. Sin esa puerta, la tentación es editar el HTML
  a mano y que el generador y lo generado se vayan separando — la misma decisión
  de `curso-material-generar.js`.
- **La guía accesible está en las dos listas de páginas exceptuadas de la app**,
  `verificar-pwa.js` y `pwa-cabecera.py`, junto a
  `libro-de-diagnostico-accesible.html`: es un documento que se abre suelto,
  hasta por correo y sin red, así que declarar un `manifest` que no va a poder
  cargar es peor que no declararlo. **Las dos listas tienen que decir lo mismo**
  — ya pasó una vez que no lo decían y el generador le ponía la cabecera en cada
  corrida sin que el verificador se quejara.

### Las capturas de pantalla

`herramientas/guia-capturas.js` fotografía 27 páginas de la plataforma y deja
los archivos en `img/guia/<slug>.jpg`. Cada apartado del contenido puede
declarar `"captura": "<slug>"`, y entonces:

- en la **presentación** se agrega una diapositiva propia con la pantalla en
  grande, justo después del apartado. No va metida al lado del texto a
  propósito: al proyectar, lo que sirve es verla grande —los botones de los que
  habla el apartado tienen que leerse desde el fondo del aula— y apretujada en
  media lámina no se lee ninguna de las dos cosas;
- en el **manual** va debajo del apartado, a ancho de columna;
- en la **versión accesible** no va ninguna, y se dice una vez arriba por qué:
  una captura es una imagen, esa página no depende de ninguna y lo que las
  fotos enseñan está contado paso a paso en cada apartado.

**Casi todas esas páginas están detrás del login**, así que no se pueden abrir y
fotografiar sin más: sin sesión redirigen a `login.html` y la foto saldría del
formulario de acceso una y otra vez, sin que nada fallara. Se usa el mismo truco
que los verificadores: se intercepta `js/supabase-client.js` y se sirve un
cliente de mentira con sesión de profesora y datos de demostración.

- **Los datos son inventados, y eso no es un detalle.** Ahí no puede salir el
  nombre de un alumno real, ni su correo, ni su progreso: la guía se imprime, se
  proyecta delante de todo el equipo y se manda por correo. Las cuentas de
  mentira viven todas en `DEMO`, en un solo lugar, para que se vea de un vistazo
  que ninguna es de verdad.
- **Los nombres de los campos de `DEMO` son los que lee cada página, uno por
  uno.** Con otro nombre la pantalla se pinta igual y escribe «undefined» en su
  lugar: así salió la primera captura de Informes, con tres tarjetas diciendo
  undefined, y la de Tareas con «undefined/undefined». Por eso el capturador
  **rechaza la foto si encuentra `undefined`, `NaN` o `[object Object]` en la
  pantalla** —en todo el texto, no en el principio—, además de rechazar el gate
  («Comprobando tu sesión…»), los avisos de acceso denegado y la página que se
  fue al login.
- **Una captura rechazada borra la que hubiera de antes.** Dejarla sería lo peor
  de los dos mundos: la corrida avisa de que falló y el generador encuentra el
  archivo igual, así que la guía sale con la pantalla vieja —la que tenía el
  undefined— y nadie se entera.
- **`reporte_actividades()` devuelve un OBJETO y no filas**, así que va en
  `rpcObjeto` y no en `rpc`: pasado por el mismo camino que los demás llegaría
  como arreglo y el informe saldría «del undefined al undefined». Su periodo se
  calcula desde HOY y no está escrito: con una fecha fija la captura envejece
  sola, que es el problema de almanaque que ya tuvo `verificar-panel.js`.
- **chess.js se sirve DE VERDAD desde `node_modules`**, y su ruta se registra
  DESPUÉS de las de los CDN: playwright resuelve la última que se registró, así
  que puesta antes la tapaba la de cdnjs y la clase en vivo se quedaba en
  «Cargando…» para siempre, sin dar ningún error.
- Algunas páginas necesitan un gesto antes de la foto (`antes`): Reportes abre
  con la vista previa vacía, así que se le aprieta «Traer los datos» — una
  captura del formulario en blanco no enseña lo que el apartado cuenta.
- La foto va en **16:9, la misma proporción que la diapositiva** que la va a
  enseñar: con otra forma entra por el lado que le sobra y deja dos franjas en
  blanco a los costados.
- Se corre con el sitio en localhost:8777 y playwright:
  `node herramientas/guia-capturas.js`, o `SOLO=panel,tareas` para rehacer unas
  pocas. Las 25 pesan 2,6 MB y **se commitean**, como `img/cursos/`.

El verificador comprueba las dos direcciones —que cada captura declarada tenga
su archivo y que no sobre ninguna en `img/guia/`—, que haya una diapositiva de
pantalla por cada una, que lleven texto alternativo, que vayan incrustadas y que
**ninguna se salga de su diapositiva ni quede aplastada** (se miden los dos
rectángulos en el navegador). El de Python cuenta, dentro de cada PDF, las
páginas con más de una imagen: desde que hay capturas, «¿tiene alguna imagen?»
ya no distingue si la marca de agua se estampó — lo que distingue es el número.

**Al tocar el contenido o el generador, correr las dos comprobaciones**:

    node herramientas/guia-capturas.js                # las pantallas (sitio en localhost:8777)
    node herramientas/guia-profesores.js
    node herramientas/verificar-guia-profesores.js    # las maquetas, en un navegador
    python3 herramientas/verificar-guia-profesores.py # los dos PDF, con pypdf

La primera necesita playwright y mide **el desborde de cada diapositiva en un
navegador de verdad** —no se fía del cálculo de densidad, que es justamente lo
que hay que comprobar—, que los 78 apartados estén en las tres salidas, que la
portada tenga fondo propio (si no, sería letra blanca sobre blanco, invisible y
sin ningún error) y que la versión accesible no dependa de ninguna imagen, no
salte ningún nivel de encabezado y no tenga anclas rotas en su índice. La
segunda necesita pypdf y mira lo que no se ve: que los dos PDF abran sin
contraseña pero estén cifrados, que SÍ dejen imprimir y extraer texto y NO
modificar, que lleven al autor, y que tengan **marca de agua en todas las
páginas del cuerpo** —el error clásico es estamparla solo en la portada—.

- **Dos trampas que esa comprobación ya se comió**, las dos del verificador y no
  de los archivos: `merge_page` no pega la imagen al primer nivel de los
  recursos de la página, la envuelve en un XObject de tipo `/Form`, así que
  buscarla solo arriba daba «no hay marca» sobre un archivo que sí la tiene; y
  `user_access_permissions` es un `IntFlag`, donde `permisos.MODIFY` devuelve
  **siempre** el miembro del enum —que es truthy— en vez de decir si ese bit
  está puesto: preguntado así, las cuatro líneas de permisos daban lo mismo para
  cualquier archivo y la comprobación se veía perfecta sin comprobar nada. Se
  pregunta con `in`. Está probado que discrimina de verdad: sobre el PDF sin
  sellar da 0 de 39 páginas con marca, y sobre el sellado, 39 de 39.

### Las capturas de la guía, con la cuenta de quien la lee

Cuando la guía se abrió al equipo docente (ver «El «?» de la guía, para el
equipo docente»), las capturas se rehicieron enteras. Tres cosas:

- **La profesora de mentira ya no administra.** Con `is_admin` el panel es el
  de administración, y `panel.jpg` enseñaba tarjetas que el profesor no tiene.
  `PROFE` da clase y coordina; las páginas que hoy son solo de administración
  (`admin`, `arbitraje`, `lector-planilla`, `reportes`) llevan `quien: "admin"`
  y se fotografían con `ADMIN`, otra cuenta inventada. La guía dice en cada una
  que es de administración.
- **El navegador lleva una sesión guardada** (`sembrar()` de
  `lib/playwright-con-sesion.js`): sin ella, la guardia del `<head>` (ver «Sin
  sesión, al login antes de bajar nada») recargaba la página una y otra vez y
  ninguna captura llegaba a sacarse; las 21 con sesión fallaban por tiempo y se
  borraban. El login no la lleva: se fotografía como lo ve quien no entró.
  El recorrido del profesor nuevo se da por visto, para que no tape el panel.
- **`DEMO` se puso al día con lo que leen las páginas**, que es el fallo
  callado de siempre: el resumen de Informes trae `id` (no `student_id`), y
  con el nombre viejo el selector de alumnos tenía seis opciones «undefined»
  y `?alumno=` no elegía a nadie; los cursos traen `hechos` y `titulo`
  («undefined/20 · NaN%»); y faltaban `mis_funciones_coordinacion` (Cobros y
  Formularios salían diciendo «no está entre tus funciones») y
  `entreno_mi_mes` (Logros decía «No se pudo cargar este mes»).
- Se sumaron dos: `informe-alumno` (el informe de Sofía, con «Con este
  alumno») y `clase-buscar` (la clase con «¿Qué quieres hacer?» buscando).
- Al rehacerlas, el panel enseñó un texto viejo: «la clase se abre sola…, en
  cuanto llegue un alumno», cuando eso dejó de pasar (ver «La sesión en vivo
  se abre cuando el profesor la abre»). Se corrigió en `js/clases.js` y lo
  cuida `verificar-panel.js`. Mirar las capturas es también revisar el sitio.

## El video promocional

`node herramientas/video-promo.js` arma el video que se manda por enlace (un
minuto escaso, 1080p, unos 5 MB). El texto vive en
`herramientas/video/guion.json` y el generador solo lo monta, así que corregir
una frase es corregir una línea y volver a correrlo — la misma decisión que el
catálogo de cursos y la guía del profesor. Solo pide `ffmpeg`: ni el sitio
servido, ni red, ni navegador.

**Las pantallas salen de `img/guia/`, y eso NO es por comodidad.** Esas
capturas las hace `guia-capturas.js` contra un Supabase de mentira, con cuentas
inventadas. Grabar la pantalla de verdad —con el celular, con OBS, o abriendo
la sesión de quien da clase— metería en un video que va a circular por WhatsApp
los nombres, los correos y el progreso de **menores de edad**, y eso no se
arregla después: el video ya salió. Por eso el generador **no sabe abrir el
sitio**; solo sabe leer esa carpeta.

**`img/guia/` se publica a propósito** (3,6 MB, 28 JPG) aunque ninguna página
la pida con un `<img>`: la usa la pantalla «Archivos» de administración (por
`data/archivos.json`), además de los generadores. No va a `.assetsignore`:
confirmado con el dueño el 10/11/2026, en una revisión que la había marcado
como peso que nadie pide.

- **La salida no se commitea.** `promo/` está en `.gitignore` **y** en
  `.assetsignore`: el worker sirve todo el directorio, así que un mp4 suelto
  quedaría publicado en el sitio sin que nadie lo pidiera. Es el mismo par de
  candados que `respaldos/`, y por la misma razón — de git no se borra nada.
- **Falla si le falta algo, en vez de apañarse.** Sin Inter usaría la fuente
  que hubiera en la máquina: el video saldría con otra letra, se vería perfecto
  y se vería de otra empresa. Sin una captura, dejaría una escena en negro que
  nadie mira hasta que está publicada. Por eso la tipografía **está en el
  repositorio** (`herramientas/video/fuentes/`, con su licencia SIL OFL) y el
  generador se planta si no la encuentra — lo mismo que hace `arbitraje-pdf.js`
  cuando le falta pypdf.
- **El texto va sobre el fondo de marca y la captura debajo, nunca encima de
  ella.** Con el texto sobre la pantalla habría que garantizar el contraste
  contra una imagen que cambia en cada escena, y la mitad de las capturas
  tienen fondo claro: se lee en el monitor de quien lo montó y no se lee en un
  teléfono. Es la misma regla que el resto del sitio — el color no se elige a
  ojo.
- **Nada de Ken Burns.** El zoom continuo de `zoompan` se calcula en enteros y
  da un temblor que a 1080p se nota; sobre una imagen fija, además, delata el
  pixelado. Lo que hay es una entrada de seis píxeles en el primer medio
  segundo y un encadenado limpio entre escenas.
- **El guion no promete lo que la pantalla no enseña.** La primera versión
  decía «cada alumno sabe qué le toca hoy» sobre el panel de la **profesora**
  (el doble entra como docente, a propósito, para que la guía enseñe todo) y
  «se puede estudiar sin ver la pantalla» sobre una captura donde no se ve nada
  de eso. No falla nada: se ve muy bien y dice algo que no es. Lo que no tiene
  captura que lo respalde —hoy, la accesibilidad— va en una placa de texto, que
  no promete ilustrar nada.

**Las capturas envejecen y eso es lo que se rompe callado.** Se hicieron en el
PR #294 y `sesion.html` cambió en el #310, así que el primer montaje enseñaba
una pestaña «Controles» que ya no existe: el video se ve perfecto y promociona
una pantalla que nadie va a encontrar. **Antes de armar el video, rehacer las
capturas** (`node herramientas/guia-capturas.js`, con el sitio en
localhost:8777 y playwright) y después **mirarlas**, que es lo único que
descubre un desajuste entre lo que el texto dice y lo que la pantalla enseña.
Y correr `node herramientas/verificar-guia-profesores.js`: esas mismas 25
capturas son las de la guía, que se imprime y se proyecta.

Lo que este camino **no** da es locución ni música: la voz hay que grabarla
—vale más la del profesor para una academia que vende «un profesor real»— y la
música tiene que ser de librería con licencia.

## El catálogo de cursos

Las tarjetas de `cursos.html` **no se editan a mano**: salen de
`herramientas/cursos/catalogo.json` y las escribe
`python3 herramientas/cursos-catalogo.py` entre las marcas
`<!-- catálogo: inicio -->` y `<!-- catálogo: fin -->`. Antes eran el mismo
bloque de HTML copiado diez veces, así que cambiar el diseño de una tarjeta
eran diez ediciones y era cuestión de tiempo que una quedara distinta.

- **Se genera, no se arma con JavaScript.** Es la página que más tiene que
  encontrar Google; si el catálogo solo existiera al ejecutar un script, sin
  JavaScript la página se vería vacía. El filtro por nivel sí es JavaScript, y
  por eso su barra arranca con `hidden` y se muestra desde el script: sin
  JavaScript no aparece un control que no haría nada, y se ven los diez cursos.
- **Los niveles son un conjunto cerrado de cuatro** (Principiante, Intermedio,
  Avanzado, Competición). Antes convivían seis etiquetas —"Todos los niveles",
  "Intermedio · Avanzado", "Competitivo"— para lo que en realidad son cuatro
  escalones, y con eso no se puede filtrar. El orden de las tarjetas es por
  nivel.
- **El degradado va en el nivel, no en el curso**: azul más oscuro cuanto más
  avanzado, ámbar para competición. Antes cuatro cursos compartían el mismo por
  casualidad y dos naranjas quedaban pegados.
- **Un solo enlace por tarjeta.** El título es el enlace y su `::after` estira
  el área de clic sobre toda la tarjeta, así quien usa lector de pantalla no
  escucha el mismo destino dos veces ("Ver temario →" es `aria-hidden`). La
  grilla es `<ul>`/`<li>` de verdad, para que se anuncie cuántos cursos hay.
- `precio`, `duracion` y `modalidad` están en el JSON **vacíos a propósito**. La
  tarjeta no muestra esa línea mientras estén en blanco y los datos
  estructurados no los declaran: antes que inventar un precio, no decir nada.

### Los diagramas de las tarjetas

Cada tarjeta lleva una posición real en `img/cursos/<slug>.svg`, que genera
`node herramientas/cursos-diagramas.js` (necesita chess.js). Antes eran emojis
gigantes: dos cursos compartían el 🏁, los emojis se dibujan distinto en cada
sistema y no decían nada del curso.

- **Las posiciones no se inventan.** Las de los cursos con tablero salen de su
  propio archivo de datos (`cursos/protegido/data/<slug>.json`), que ya está
  verificado con motor; las demás van escritas en el generador y **se
  comprueban con chess.js antes de dibujar**: que la FEN cargue, que la
  posición sea legal, que haya jugadas y que la jugada clave exista y dé mate
  si se prometió mate. Así se descartó una posición de Lucena inventada que no
  era Lucena, que es exactamente el error que ya había pasado antes.
- Los dibujos de las piezas se leen de `js/finales-100.js`, donde ya estaban,
  en vez de tener una segunda copia que se pueda ir separando. Cada SVG
  incluye solo las piezas que aparecen: un final de peones no carga el dibujo
  de la dama.
- El `alt` de cada diagrama **dice qué se ve**, no "diagrama de ajedrez": es
  información del curso, no decoración.

## Los certificados de curso

El alumno termina **todas** las lecciones de un curso y su profesor (o
administración) le da el certificado desde Informes. Lleva el logo de la
academia del alumno y la marca de Ajedrez Integral, y un código para que
cualquiera compruebe, sin cuenta, que es auténtico.

- **Por qué hace falta el profesor**: el avance de un curso son filas que el
  alumno escribe en `training_progress` (`activity = 'curso'`) y la base no
  valida. El certificado es la palabra de la academia de que lo hizo, así que
  hacen falta las dos cosas: el curso completo **y** el profe que lo confirma.
- **La base sabe cuántas lecciones tiene cada curso**:
  `interno.curso_lecciones`, contadas como las cuenta `js/curso-academia.js`
  (un `<details>` de primer nivel por lección en `cursos/protegido/<slug>.html`).
  El catálogo no sirve: en tres cursos su número no coincide con el real.
  `verificar-certificados.js` compara la tabla de la migración con cada página;
  si un curso suma una lección, hay que corregir la tabla con una migración
  nueva, o nadie podría completarlo para la base (o se completaría antes).
- **`certificados` es un acta**: guarda el nombre del alumno, el curso, quién lo
  dio y la academia (nombre y logo) tal como eran ese día. No se reescribe ni
  se borra: `anular_certificado` lo marca, y el mismo enlace lo dice («fue
  anulado y ya no vale», cruzado encima y sin «Imprimir»). Uno vigente por
  alumno y curso: lo garantiza el índice `certificados_uno_vigente`, y dar dos
  veces devuelve el mismo código. Va en la bitácora de auditoría.
- **Quién**: `emitir_certificado` y `anular_certificado` (SECURITY DEFINER)
  piden `soy_profesor_de(alumno) or soy_admin()` envuelto en `coalesce`; la
  tabla no tiene política de escritura. La leen el alumno, sus profesores y
  administración (el conjunto de alumnos se arma una vez). La academia del
  certificado es la del alumno; si es de varias, la que comparte con quien lo da.
- **Comprobarlo sin cuenta**: `certificado.html?c=<código>`. El código son 10
  caracteres al azar (como el enlace del diagnóstico); uno con otra forma ni se
  le pregunta a la base. `certificado_publico(código)` devuelve solo lo que va
  en el papel: ni el id del alumno ni su correo. Quien tenga el enlace ve el
  nombre del alumno, igual que en un certificado impreso.
- **La página es un papel**: blanco también en modo oscuro, apaisado, con un QR
  que lleva al mismo enlace. «Imprimir o guardar en PDF» saca solo el papel, en
  una hoja A4 apaisada (`@page certificado`, una página con nombre, para no
  cambiar cómo se imprime el resto del sitio). La marca de Ajedrez Integral va
  como en el encabezado (el caballo y el nombre sobre el azul): el caballo es
  claro y sobre el papel blanco no se vería. `logo-completo-*.png` es la marca
  personal de Oscar, no la del sitio.
- **El diploma de un rango** usa esta misma página y este mismo código, pero
  con otro papel (ver «El diploma de rango» en `puntos-y-premios.md`).
- **En Informes** (`cursoCertificado` en `js/informes.js`): con el curso
  completo, el profe ve «🎓 Dar certificado» (con confirmación) y, si ya lo dio,
  «Ver certificado» y «Anular». El alumno ve el suyo, o «Cuando tu profe lo
  confirme, aquí sale tu certificado».
- Lo prueban `verificar-certificados.js` (las lecciones de cada curso y la
  página) y `pruebaCertificados` en `verificar-informes.js`. Probado también en
  la base, impersonando roles y deshaciendo todo al final: anon no puede dar ni
  leer la tabla; el alumno no se lo da a sí mismo; un profe ajeno, tampoco; con
  el curso a medias, «lleva 1 de 20 lecciones»; completo, sale; otro alumno no
  lo ve; anon lo comprueba con el código; queda en la bitácora; anulado, lo dice.

## El libro «Ponte a prueba»

Un libro de examen de Oscar Angulo Cubero: 180 posiciones en seis pruebas de
30 para medirse uno mismo, con soluciones, planilla de puntos, tablas que pasan
los puntos a una fuerza en Elo —total y por categoría— y una guía de qué
entrenar según lo que salga flojo. Lo arman dos scripts:

- `herramientas/libro-examen-generar.js` escribe el banco,
  `material/ponte-a-prueba/banco.js` (no se edita a mano);
- `herramientas/libro-examen-pdf.js` escribe
  `material/ponte-a-prueba/ponte-a-prueba.pdf` y su versión accesible.

Lo revisa `verificar-libro-examen.js`.

### Tomado de un libro ajeno como referencia, no copiado

El dueño pidió un libro «basado» en *Chess Exam and Training Guide* y *Chess
Exam: Tactics*, de Igor Khmelnitsky, «como si lo hiciera yo». Traducir esos
libros y ponerles otra firma es publicar la obra de otro con nuestro nombre,
y eso no se hace. Se tomó el **método**, que no es de nadie:

- dos preguntas por posición: cómo queda y cuál es la jugada. Encontrar la
  jugada sin saber adónde lleva vale menos que encontrarla entendiéndola;
- crédito parcial y negativo, para que adivinar no sume;
- cada posición suma a varias categorías, y la comparación entre categorías
  es lo que dice qué entrenar;
- una guía de entrenamiento por categoría.

Las posiciones, los textos, las categorías, los puntos y las tablas son
propios. Ninguna posición sale de esos libros.

### Las posiciones y los puntos los decide el motor

- Salen de la base abierta de Lichess (CC0), con los mismos filtros de calidad
  que el diagnóstico, y pasan por el MISMO análisis de Stockfish
  (`analizar()` de `diagnostico-lichess.js`, que ahora se exporta): una sola
  jugada buena y tres opciones que tientan y fallan. Ninguna repite un
  ejercicio del diagnóstico: el mismo ejercicio en las dos pruebas mediría
  memoria.
- La pregunta 1 tiene cuatro respuestas fijas: mate a la fuerza, más de 4
  peones, de 2 a 4, menos de 2. Primero se probó «ganan / ventaja / igualdad /
  negras mejor», y en un banco de ejercicios 154 de 180 tenían la misma
  respuesta: contestar siempre «ganan» sacaba casi todo sin leer nada. Con
  los cortes nuevos la más repetida queda en 74. Cerca de un corte la vecina
  vale 2 y no 1: ahí dos lecturas son razonables.
- En la pregunta 2 la buena vale 5, una que deja a las blancas mejor 1, una que
  deja escapar la ventaja 0 y una que pierde −1, según lo que dice el motor de
  cada una.
- La dificultad es el rating de Lichess menos 710: el descuento de las
  preguntas de opción con tablero más el corrimiento que midió la calibración
  del diagnóstico.

### Las seis pruebas son parejas

Cada grupo de origen (apertura, táctica, ataque, cálculo, defensa, finales)
aporta 30 posiciones de cinco tramos de dificultad, y se reparten de a una por
prueba. Así cada prueba trae 5 de cada grupo de todas las dificultades y sirve
sola como examen corto, con su propia tabla. Las seis juntas dan la fuerza por
categoría.

### Las tablas salen de la curva del Elo, no de un muestreo

No hay todavía gente que haya hecho el libro, así que la tabla de puntos a
fuerza se calcula: para una fuerza R, cada posición se acierta con probabilidad
0,25 + 0,75 / (1 + 10^((elo − R)/400)), y al fallar se cobra el promedio de las
otras opciones. Cuando se junten resultados reales conviene recalibrar como
se hizo con el diagnóstico.

### En la plataforma

El banco es la fuente «Libro “Ponte a prueba”» de `examenes.html`
(`ExamenBanco.armar({ fuente: "libro", prueba })`), entera o prueba por prueba.
Se toma la pregunta de la jugada como `opcion_tablero` y vale la buena: el
examen de la plataforma califica bien o mal, sin crédito parcial. La pregunta
de la evaluación queda guardada en el banco por si un día se quiere usar.

**El banco vive en `material/ponte-a-prueba/banco.js`, no en `js/`.** Trae
las respuestas: en `js/` lo bajaba cualquiera, y «elegir con quién se
comparte» no habría significado nada. Detrás del candado de `material/` el
worker solo se lo sirve a quien puede bajar el material; a los demás les
contesta 403, el script no carga y `examenes.js` no ofrece la fuente.

### El PDF

Lleva tapa, marca de agua con el logo, firma del autor y protección, como el
libro del diagnóstico, con el código compartido en `herramientas/lib/pdf-armar.js`.
A diferencia de aquel, **se deja imprimir**: es un examen que se contesta en
papel. Vive en `material/ponte-a-prueba/`, detrás del candado del worker:
lo baja administración y aquellos con quienes se comparte (ver «Los
materiales de clase»). Para venderlo suelto falta darlo de alta como producto
de la tienda.

## El banco de ejercicios «Mide tu fuerza»

Un libro de tests tácticos de Oscar Angulo Cubero, en diez volúmenes de 360
posiciones en 45 tests de 8 cada uno; cada test de **un solo tema** (ataque doble, ataque a la descubierta,
jaque doble, clavada, enfilada, desviación, atracción, interferencia, despeje,
eliminación del defensor, rayos X, jugada intermedia, pieza atrapada, jugada
tranquila y el peón avanzado), en tres niveles. Lo arman dos scripts, como
«Ponte a prueba»: `herramientas/mide-tu-fuerza-generar.js` (el banco,
`material/mide-tu-fuerza/banco.js`, que no se edita a mano) y
`herramientas/mide-tu-fuerza-pdf.js` (el PDF y la versión accesible). Lo
comprueban `verificar-mide-tu-fuerza.js` (el banco y lo accesible) y
`verificar-mide-tu-fuerza-pdf.py` (protección, autor, marca de agua en cada
página y que estén los 45 tests).

### Los volúmenes

Cada volumen tiene **la misma forma** (los mismos 15 temas, los tres niveles,
los tiempos y los puntos) y **posiciones distintas**: el volumen 2 sirve para
seguir entrenando y para volver a medir sin que la memoria cuente (y los
siguientes, una vez más cada uno). El 1 vive
en `material/mide-tu-fuerza/` y cada siguiente en su propia carpeta
(`material/mide-tu-fuerza-2/`), que es también **su propio material**: se
comparte aparte en `admin.html#materiales`, y `puede_bajar()` lo decide por
carpeta como cualquier otro. Los dos scripts y los dos verificadores reciben el
volumen (`node herramientas/mide-tu-fuerza-generar.js 2`,
`node herramientas/mide-tu-fuerza-pdf.js 2`) y los verificadores recorren todos
los que tengan banco. Un volumen nuevo es: sus candidatas, correr los dos
scripts con su número y agregarlo en `MATERIALES` de `js/admin-materiales.js`
(y su accesible en las listas de `verificar-pwa.js` y `pwa-cabecera.py`). Su
PDF nuevo entra también en la sección «Archivos»: después de generarlo se
corre `node herramientas/archivos-catalogo.js`, o `verificar-archivos-catalogo`
falla en el CI (pasó con el volumen 6).

Las candidatas del 2 son las 20 siguientes de cada tema y nivel en la misma
consulta (`k between 21 and 40`). El generador descarta además las que ya están
en otro volumen. Los rayos X y los jaques dobles difíciles casi no existen en
la base (16 y 22 en total): al 2 se le agregaron las candidatas de esos temas
que el 1 no usó, y lo que aún falta lo completa el nivel vecino. Las del 3 son
las 20 siguientes (`k between 41 and 60`); ahí los rayos X y jaques dobles
difíciles ya se agotaron, y esos tests se completan con el nivel vecino.

Para el 4 (`k between 61 and 80`) los temas raros ya no daban 20 con los
filtros de siempre. Ahí, **y solo ahí**, se completa hasta 20 con un filtro
algo más ancho (Popularity ≥ 80, NbPlays ≥ 400, RatingDeviation ≤ 90): son
ejercicios igual de comprobados por Stockfish, con un rating medido con menos
intentos.

El 5 toma, de cada tema y nivel, las 20 siguientes que no tomó ningún volumen
anterior, **en orden de calidad**: primero lo que queda con el filtro de
siempre, después el del 4 y, solo donde todavía faltan (los temas raros), un
tercero (Popularity ≥ 75, NbPlays ≥ 200, RatingDeviation ≤ 100). La consulta
cuenta lo que tomó cada volumen anterior, y el archivo de candidatas lo
confirma: ninguna repetida. Con eso los rayos X difíciles quedan en 16 y el
resto lo completa el nivel vecino.

El 6 se armó igual que el 5, pero eligiendo los identificadores aquí: se
bajaron, por tema y nivel, los primeros 150 en orden de calidad y se
descartaron los que ya eran candidatas de los volúmenes 1 a 5. Hizo falta un
**cuarto filtro** (Popularity ≥ 70, NbPlays ≥ 100, RatingDeviation ≤ 110), y
solo en los temas raros: de 891 candidatas, 720 son del filtro de siempre y
49 del cuarto (jaque doble, rayos X e interferencia). Ahí la base ya está
prácticamente agotada: un séptimo volumen igual no se podía hacer sin bajar
todavía más la calidad de esos temas.

Por eso el **7 cambia tres temas** (lo decidió el dueño del repo): jaque doble,
rayos X e interferencia se cambian por **mate en dos, mate en tres y
sacrificio** (`CAMBIOS_DESDE_7` y `temasDe()` en el generador; cada uno entra
en el lugar del que sale). Los tres tienen cientos de posiciones con el filtro
de siempre. El sacrificio se toma solo si no tiene mate ni ninguno de los
otros temas del libro, para que no se cruce con los demás tests; los mates no
se habían usado nunca, porque los otros temas excluyen las posiciones con
mate. En los otros doce temas siguen las 20 siguientes; solo cuatro casilleros
del tercer nivel (eliminación del defensor, enfilada, jugada intermedia y
pieza atrapada) se completaron con los filtros más anchos: 66 de 900. Cada
banco guarda sus propios temas y el verificador comprueba que sean los de su
volumen.

El 8 lleva los temas del 7 y las 20 siguientes de cada casillero en orden de
calidad: 820 del filtro de siempre y 80 de los cuatro casilleros agotados del
tercer nivel (jugada intermedia, enfilada y pieza atrapada con el filtro 2;
eliminación del defensor con el 3). El 9 se armó igual, con la misma
proporción (820 y 80). El 10 ya necesitó un quinto casillero con filtro ancho
(despeje del tercer nivel): 800 del filtro de siempre, 78 del 2, 19 del 3 y 3
del 4, todas del tercer nivel. Un undécimo volumen con estos temas tendría el
tercer nivel cada vez más lleno de posiciones de los filtros 3 y 4: lo sano
sería cambiar otros temas, como se hizo en el 7.

Cada tapa lleva «Volumen N» y su propio color (verde, vino, azul, morado, café,
gris pizarra, ciruela, oliva, petróleo y óxido; el contraste del texto se midió
contra el más claro de cada degradado: 5,7 o más, AA).

### Tomado de un libro ajeno como referencia, no copiado

La referencia fueron los tomos de *Mida su fuerza ajedrecística*, de Livshitz
(tests temáticos de ocho posiciones, tiempo fijo por test, 5 puntos por
posición, premio o castigo por el tiempo y la suma pasada a Elo). De ahí se
tomó **el método y nada más**: ni una posición, ni un texto, ni una tabla.
Las posiciones salen de la base abierta de Lichess (CC0); las explicaciones de
cada tema, las pistas, las reglas de los puntos parciales (5, 3, 1, 0) y los
tiempos son propios; y la tabla de fuerza se calcula, no se copia (ver abajo).
El título tampoco es el del libro: «Mide tu fuerza», en tuteo.

### Las posiciones: una sola jugada que gana

Las candidatas (`herramientas/datos/mide-tu-fuerza-candidatas.txt`, la
consulta está en la cabecera del generador) pasan por el **mismo** `analizar()`
del diagnóstico: solo quedan las que tienen una sola jugada buena. Además se
exige que **gane** (+3 o mate): el test promete que hay una combinación, y si
la posición solo empata quien busca el golpe busca algo que no está. El tema
de cada posición es el que le puso Lichess; si tiene varios manda el más raro
(un jaque doble casi siempre es también un ataque a la descubierta). Ninguna
repite una pregunta del diagnóstico ni de «Ponte a prueba». Si un nivel queda
corto en un tema (los rayos X difíciles casi no existen en la base), lo
completa el nivel vecino con el rating más cercano.

A diferencia de «Ponte a prueba», juegan blancas **o negras**, como en una
partida: el tablero se ve siempre desde las blancas y cada diagrama dice
arriba, en un recuadro blanco o negro y con palabras, quién juega.

### La dificultad y las tablas

`elo` = rating de Lichess − 780: el descuento de las preguntas de mover del
diagnóstico (400) más el corrimiento que midió su calibración (380), porque
acá también se contesta sin opciones. La tabla de fuerza sale de la curva del
Elo, igual que en «Ponte a prueba» pero sin acierto al azar: para una fuerza
R, cada posición se resuelve con probabilidad 1 / (1 + 10^((elo − R)/400)) y
vale 5. Hay una tabla por nivel (para quien hace uno solo) y una del total.

El tiempo de cada test es el de su nivel (30, 40 y 50 minutos: 4, 5 y 6 por
posición) y vive en el banco, para que el libro y quien lo use en clase digan
lo mismo.

### El PDF

Igual que «Ponte a prueba»: tapa, marca de agua con el logo en cada página del
cuerpo, el nombre del autor en la tapa, el pie de cada página y los datos del
archivo, y protección (`herramientas/lib/pdf-armar.js`). **Se deja
imprimir**: es un cuaderno de trabajo. Vive en `material/mide-tu-fuerza/`,
detrás del candado del worker, y se comparte desde `admin.html#materiales`.

### La fuerza en Elo de «Mide tu fuerza»

**Un test hecho en la plataforma da la fuerza en Elo con la tabla del libro**,
en Exámenes y en la clase en vivo. Lo pidió el dueño del repo el 04/12/2026
(«pasa la nota a Elo con la tabla del libro»; «que lo pueda aplicar en clase,
todas las preguntas, registre las respuestas y las notas y el elo final»).

- **Una sola copia de la cuenta: `js/mtf-fuerza.js`.** Antes vivía solo en
  `herramientas/mide-tu-fuerza-pdf.js`; ahora el generador del PDF usa el
  mismo módulo, para que el libro y la plataforma nunca den números
  distintos (el HTML accesible regenerado salió idéntico).
- **La regla es la del libro**: cada posición se resuelve, para una fuerza R,
  con probabilidad 1 / (1 + 10^((elo − R)/400)) y vale 5 puntos; las fuerzas
  van de 200 a 2800 de cien en cien, entran las que esperan entre el 5 % y el
  95 % de los puntos, y cada una corresponde desde los puntos esperados en el
  punto medio con la de abajo. La primera es «R o menos» y la última «R o
  más». **Lo único que cambia es el conjunto de posiciones**: el libro trae la
  tabla de cada nivel y la del libro entero; la plataforma arma la de las
  posiciones que se hicieron, que es como el libro arma las suyas.
- **Los puntos son sin el ajuste del tiempo** (como dice el libro) y **5 o 0
  por posición**: la plataforma no corrige la línea, así que no hay 3 ni 1.
  Lo que no contestó vale 0, como una en blanco en el libro.
- **El margen va al lado, al 95 %** (dos veces el error de la estimación). Con
  una sola vez, un test de 8 daba ± 130, casi los «unos 100» que el libro dice
  para un nivel de 120: parecía que 8 posiciones medían casi tan bien como 120.
  Al 95 % da unos ± 250 con un test y unos ± 70 con un nivel entero.
- **En Exámenes, la dificultad va en la clave** (`clave.elo`), que el alumno
  no lee: en `visible` le diría cuáles son las difíciles. Antes de este cambio
  no había ningún examen de «Mide tu fuerza» en producción (la fuente entró el
  mismo día), así que no hizo falta leer los viejos de otra forma. **El Elo no
  se guarda: se calcula** de lo guardado (las respuestas y la clave, que son el
  acta), como manda la regla de lo derivado. Sin migración: quien dio el
  examen ya lee `examen_items` y `examen_respuestas` por la RLS, y
  `examen_informe()` ya le da la clave.
  - La tarjeta de cada examen entregado dice «Elo 1300 (± 250)» debajo de la
    nota, y el informe, «Fuerza estimada…» con los puntos del libro y la
    jugada que hizo en cada pregunta.
  - **«Ver el grupo»**: los que recibieron ese examen a la vez (mismo título y
    mismo `created_at`, porque `crear_examen()` los inserta en una sola
    transacción), en una tabla con la jugada de cada uno en cada posición
    (✅ ❌ ⬜, con su palabra para el lector de pantalla), los puntos, la nota y
    el Elo, ordenados por fuerza. Es lo que se mira al terminar una clase en la
    que todos lo hicieron cada uno en su computadora. Se imprime con el mismo
    botón del informe; «Mandarlo a la casa» se esconde (es de un alumno).
  - **El alumno no ve su Elo**: su informe no trae la clave. Queda para otra
    vez, igual que llevarlo al informe que se manda a la casa
    (`informe-examen`, que arma su propio HTML).
- **Las jugadas se ven como en el libro** (Txf5), con
  `ComandosTablero.jugadaParaMostrar()`, la regla de todo el sitio: dichas para
  quien no ve. `examenes.html` carga `js/comandos-tablero.js` por eso.

**Al tocarlo, correr `node herramientas/verificar-todo.js
mide-tu-fuerza-examen examenes clase-ronda`.** El primero comprueba, en las 40
tablas de los diez volúmenes (cada nivel y el libro entero), que los puntos de
cada renglón dan la fuerza de ese renglón, sin huecos ni cruces, y que el
generador del PDF usa el módulo y no una copia (se rompió a propósito leyendo
mal el borde del renglón y escribiendo un `acierto()` en el generador: saltaron
los dos). Encontró además que `Number(null)` es 0: una posición sin dificultad
contaba como de Elo 0.

### «Mide tu fuerza» en Exámenes

**Para que los alumnos lo contesten en la plataforma, el libro es una fuente
de Exámenes**, no un cuestionario ni un material compartido con ellos. Lo
pidió el dueño del repo el 04/12/2026 («si se lo asigno a los estudiantes, lo
pueden contestar directamente en la plataforma?»). Antes la respuesta era que
no: compartirlo le daba al alumno el PDF y la versión accesible, que traen las
soluciones detrás de cada test.

- **Por qué Exámenes y no un cuestionario.** El cuestionario (Kahoot y tarea)
  solo tiene preguntas de opciones, y el libro se contesta **con la jugada**:
  con cuatro opciones se acierta una de cada cuatro por azar, y la tabla de
  fuerza del libro se calculó sin azar. Exámenes ya tiene lo que pide el
  método: pregunta de jugada en el tablero, **reloj del servidor**, una sola
  oportunidad por posición, la nota ponderada por dificultad y el informe por
  área. Y califica la jugada por casillas sin migración, como la táctica de
  Entrenamiento (`js/examen-banco.js`, `deMideTuFuerza()`).
- **Qué se elige**: el volumen entero, un nivel entero o **un test** (el valor
  del selector es «3», «3:n2» o «3:17»). Un test sale con sus 8 posiciones
  **en el orden del libro** —es el test, no un sorteo— y con **el tiempo del
  libro**: cada pregunta lleva `segundos_libro` (el tiempo del test de su
  nivel repartido entre sus 8) y `minutosRecomendados()` lo usa en vez del
  cálculo general. Un test del primer nivel propone 30 minutos; uno del
  tercero, 50. Lo más ancho se sortea por dificultad como las demás fuentes.
- **Cada pregunta**: el enunciado dice el tema (como el título del test en el
  libro), la última jugada del rival y quién juega; la clave es la jugada del
  libro y además **cualquier mate**. La dificultad (1 a 5) sale del rating de
  Lichess con los mismos tramos que la táctica. El área del informe es el tema,
  así que el desglose dice tema por tema cómo le fue. La solución y la línea
  van en la explicación, que solo ve el profesor en el informe.
- **Solo los volúmenes que puede bajar.** Al abrir `examenes.html` se le
  pregunta a la base `puede_bajar()` por cada volumen (cada uno es su propio
  material) y la fuente aparece si hay alguno. Los bancos (250 KB cada uno) se
  bajan **recién al elegir la fuente**, de a uno: los diez usan el mismo
  nombre global y, cargados juntos, uno pisaría al otro. El worker le niega
  el banco a quien no lo tiene, así que la pregunta a la base es solo para no
  ofrecer lo que no va a llegar.
- **Lo que NO trae** de lo que tiene el libro: los puntos parciales
  (5, 3, 1, 0 por la línea). El examen califica bien o mal la primera jugada
  y da su nota de 0 a 10, y además la fuerza en Elo con la tabla del libro
  (abajo, «La fuerza en Elo de "Mide tu fuerza"»).
- **La explicación ya no le llega al alumno** (migración
  `examen_para_alumno_sin_explica`): `examen_para_alumno()` mandaba
  `visible` entero, y la explicación —con «La solución: …» en las 4170
  preguntas de táctica de los exámenes de rango— viajaba en la red con el reloj
  corriendo. Ver «Lo que NO puede pasar, y dónde se impide» en
  `seguimiento-del-alumno.md`.
- En `admin.html#materiales` cada volumen dice cómo mandárselo a los alumnos
  (`examen: true` en `MATERIALES`), con el enlace a Exámenes.

**Al tocarlo, correr `node herramientas/verificar-todo.js
mide-tu-fuerza-examen examenes admin`.** El primero, sin navegador, pasa a
pregunta las 3600 posiciones de los diez volúmenes: la clave es la jugada del
libro y es legal, todo mate vale, lo visible no la delata, el área es el tema
del test, un test sale entero y en orden con el tiempo de su nivel, y la
última `examen_para_alumno()` le quita la explicación al alumno. Está probado
que falla de verdad: con la casilla de llegada cambiada en la clave, con el
test sorteado en vez de en orden y con la migración mandando `visible`
entero. `verificar-examenes` comprueba en el navegador que sin ningún volumen
la fuente no aparezca (falla si se quita el filtro), que con el 1 y el 7 baje
solo esos dos bancos y que el test 5 dé 8 jugadas de la enfilada en 30
minutos.

## Los cuentos de Peonita, para los más pequeños

*Peonita y el reino de las 64 casillas*, de Oscar Angulo Cubero: un cuento
ilustrado para que niñas y niños de 4 a 8 años aprendan a jugar. Peonita, un
peón blanco, sale de noche de la caja de ajedrez de una escuela tica, y Don
Lento, un perezoso del guarumo de la ventana, le enseña a mover cada pieza.
Quince capítulos (el tablero y el nombre de las casillas, las piezas una por
una, el valor, jaque, mate, ahogado, enroque y captura al paso, tres consejos
de apertura y las reglas del buen jugador), cada uno con su ilustración, «Lo
que aprendí» y una página de «¡A jugar!»; al final, el diploma y las
soluciones.

- Cada cuento es un módulo de `herramientas/libro-ninos/` (`peonita.js`,
  `trucos.js`, `rey.js`; la lista está en `libros.js`) con el cuento, los ejercicios y
  **sus respuestas escritas a mano**, la tapa, el final, el diploma y sus
  secretos. `dibujos.js` tiene los personajes y las escenas, y
  `herramientas/libro-ninos-pdf.js` los pone en papel **con una sola
  maqueta**: `material/<slug>/<slug>.pdf`, `<slug>-accesible.html`,
  `<slug>-adaptado.pdf`, `.docx` y `.epub` (ver «El PDF adaptado: letra
  grande y lector de pantalla», «El adaptado también en Word» y «Para quien no
  ve: los ejercicios con las manos y el EPUB»).
- Los revisa `verificar-libro-ninos.js`, todos. Un cuento nuevo se suma a
  `libros.js` y entra solo al generador y al verificador.

### Tomado de un libro ajeno como referencia, no copiado

El dueño lo pidió «como» *El maravilloso mundo del ajedrez escolar*, de Carlos
Salgado Allaria (un cuento con una peona que aprende con su profe, y
actividades entre capítulo y capítulo). Ese libro tiene licencia Creative
Commons **sin obra derivada**: adaptarlo, aunque se cambien los nombres, es
justo lo que la licencia no deja. Se tomó el **tipo de libro**, que no es de
nadie (cuento + idea principal + actividades, para leer acompañado), y todo lo
demás es propio: la historia, los personajes, los textos, los dibujos y los
ejercicios. Ninguno sale de ahí.

### Las respuestas se escriben a mano y las comprueba chess.js

Cada ejercicio trae su `respuesta` escrita en el contenido, y el verificador
la **vuelve a calcular desde la posición** sin usar nada del generador: cuántas
casillas alcanza la pieza, cuál es la única que puede comer, si el rey está en
jaque, cuál es la única forma de salir del jaque (huir, tapar o comer), que el
mate en una sea UNO solo y el escrito, mate/ahogado/ninguno, si el enroque
corto es legal, los saltos del caballo, los puntos de cada grupo. Si el
generador calculara las respuestas, el verificador estaría comprobando el
cálculo contra sí mismo. Una posición con los dos reyes además tiene que ser
legal (el rey del que no mueve, fuera de jaque).

Las posiciones para aprender a mover una pieza llevan esa pieza sola, sin
reyes (como en cualquier libro de iniciación). chess.js 0.10.3 las carga y les
cuenta las jugadas igual; los puntos de «puede ir» los saca el generador de
chess.js, nunca se dibujan a mano.

### Los dibujos son SVG escritos en el repositorio

Sin imágenes de afuera: el libro se vuelve a generar igual en cualquier
máquina, nadie tiene que pedir permiso por una ilustración, y cada personaje se
ve igual en todos los capítulos. Las piezas son personajes (ojos, cachetes,
el moño de Peonita, la bufanda de Tizón) pero con la **silueta de la pieza de
verdad**: el niño tiene que reconocer la torre cuando la vea en un tablero.
Cada escena lleva su descripción (`alt`), que es también lo que dice la versión
accesible en lugar del dibujo.

### Cada cuento lleva un secreto para Alessandro

Pedido del autor, **para este cuento y todos los que vengan**: cada libro
infantil esconde una dedicatoria o un guiño para su hijo Alessandro. Va
escondido, nunca anunciado en el libro: se descubre. En el de Peonita hay dos:

- **La dedicatoria es un acróstico**: la primera letra de cada uno de sus diez
  versos, de arriba hacia abajo, dice ALESSANDRO. Sin negritas ni nada que lo
  delate.
- **El alfil se llama Don Saleras**, que tiene exactamente las mismas letras
  que Alessandro (y suena a «salero», tener gracia). Antes era «Don Picudo».

**Lo que ya está decidido para los próximos cuentos** (pedido del autor; el
libro 3 ya trae los tres primeros):

- **Un personaje que se llama Sandro** (en el libro 3, un osito panda viajero).
- **Un mensaje en las soluciones**: en un capítulo, las primeras letras de
  las respuestas, leídas en orden, forman ALE.
- **El sol que crece con él**: en el libro 2 el sol de una escena es
  Alessandro de bebé; en cada libro nuevo, un sol lo muestra un poco más
  grande (en el 3, con dientitos y saludando; después, dando sus primeros
  pasos…). Uno solo por libro, a la mitad del cuento.
- Y cada libro, además, su secreto propio. El verificador comprueba todos.

Para los próximos cuentos sirven además las mismas ideas u otras parecidas: un
personaje con su nombre en anagrama o escondido a plena vista («Al…fil
Sandro»), las iniciales de los capítulos, un acróstico en un poema, una
posición cuyas piezas dibujan una A. Antes de elegir, se le proponen las
opciones al autor.

**El verificador del libro comprueba el secreto** (`SECRETO`, `DEDICATORIA` y
`SECRETOS` de cada libro): corregir una palabra del poema o el nombre
del personaje lo rompería sin dar ningún error, y nadie lo notaría justo
porque está escondido. Este archivo y `herramientas/` no se publican
(`.assetsignore`), así que contarlo acá no lo delata.

### Lo que lo distingue de los otros libros

- **Se deja imprimir**: las páginas de «¡A jugar!» se pintan y se escriben.
- **La marca de agua va al 7 %, no al 11 %**: va encima de ilustraciones de
  colores y a la opacidad de los otros libros ensuciaba los dibujos.
- Los diagramas son de madera y no azules (`colores` de `lib/tablero-svg.js`),
  con dos marcas nuevas: un punto donde la pieza puede ir y un aro donde puede
  comer. **Los colores se midieron** contra las dos casillas: el primer verde
  daba 1,7:1 en la casilla oscura y el punto casi no se veía en la mitad de
  las casillas; el de ahora da 4,1:1 (el aro, 3,9:1). Y el pie de cada
  diagrama dice qué son los puntos.
- Con un solo diagrama, el diagrama y «Lo que aprendí» van lado a lado: si no,
  el recuadro quedaba solo en una página casi vacía.
- **El diploma** lleva la firma de los personajes arriba de la línea, como
  hecha a mano («Peonita ♥ Don Lento»), y su nombre impreso abajo. El autor va
  aparte, abajo al centro y en pequeño, junto al logo gris de la marca de agua
  (el crema no se ve sobre el fondo crema). Es el mismo diseño de los diplomas
  que se le hacen a mano a quien termina un libro.
- Comparte con «Ponte a prueba» el cierre (`lib/pdf-armar.js`) y el
  `describir()` de la versión accesible. Va en `admin.html#materiales` y se
  comparte igual; sin pruebas como cuestionario, esa sección no aparece.

### El PDF adaptado: letra grande y lector de pantalla

El dueño pidió el libro de Peonita «adaptado al 100 %» y en PDF. La versión
accesible en HTML ya estaba, pero un PDF es lo que se imprime, se manda por
WhatsApp y se abre con la lupa del celular. Sale del mismo generador
(`adaptado()` de `libro-ninos-pdf.js`), para los tres cuentos:
`material/<slug>/<slug>-adaptado.pdf`; `--solo-adaptado` rehace solo esos.

- **Para quien ve poco:** Atkinson Hyperlegible (la letra hecha para baja
  visión) a 20 pt, interlineado 1,5, negro sobre blanco y títulos azul oscuro
  (13,4:1), sin justificar ni cortar palabras. Un tablero grande por página
  (150 mm en los diagramas, 108 mm en los ejercicios para que la pregunta y la
  raya de la respuesta quepan en la misma hoja), con la casilla oscura más
  oscura que la madera del libro. Sin marca de agua.
- **Para quien no ve:** el PDF va **etiquetado** (`tagged` de Chromium:
  títulos H1–H4, párrafos y listas), con marcadores por capítulo, `/Lang
  es-CR` y el título a la vista (`DisplayDocTitle`), **sin cifrar**: el
  cifrado y los permisos estorban a más de un lector de pantalla.
- **Los dibujos y los tableros van con `aria-hidden`**, y al lado va escrito
  lo que muestran (el dibujo contado, la posición pieza por pieza, adónde
  puede ir). Con texto alternativo además, el lector lo diría dos veces.
- Las jugadas van como en la versión accesible («torre anna 8»), y la portada
  explica los nombres de las letras. Las promesas y los consejos del último
  capítulo van en lista, no pegados a la pregunta.
- **Cumple PDF/UA-1, validado con veraPDF** (1.28.2, `-f ua1`: 0 reglas
  fallidas en los tres cuentos). Lo que Chromium deja a medias lo arregla
  `herramientas/lib/pdf-adaptado.py` (lo llama `datosAdaptado()` de
  `lib/pdf-armar.js`). veraPDF encontró dos fallos y los dos callados:
  - **11 001 trozos de contenido sin marcar** (7.1-3): Chromium etiqueta lo
    que está en el árbol de accesibilidad, pero lo que va con `aria-hidden`
    (dibujos y tableros) y el número de página quedaban ni etiquetados ni
    como Artifact. El script envuelve en `/Artifact BMC … EMC` todo lo que se
    pinta fuera de una secuencia marcada, sin partir un trazado ni un texto a
    la mitad y sin tocar lo etiquetado (los MCID quedan iguales).
  - **Faltaba el XMP** (7.1-8): se pone con `pdfuaid:part` 1, el título, el
    autor y el idioma.
- **Los datos del PDF se ponen con `clone_from`**, no copiando página por
  página como en `proteger()`: así se pierde el árbol de etiquetas sin ningún
  error.
- `verificar-libro-ninos.js` lo lee con pypdf: que esté etiquetado, sin
  cifrar, en español, con su título, marcadores y el XMP de PDF/UA, **sin
  ningún trazo ni texto fuera de una secuencia marcada** (lo mismo que
  rechaza veraPDF, para no tener que bajar Java en el CI), y con cada
  capítulo, cada dibujo contado y las soluciones. Se rompió a propósito dos
  veces (el PDF cifrado en su lugar; el script sin marcar los Artifact ni el
  XMP) y saltó las dos.
- Para volver a validarlo con veraPDF: Maven Central sí se alcanza desde el
  contenedor (la página de veraPDF no). Un `pom.xml` con la dependencia
  `org.verapdf.apps:greenfield-apps:1.28.2`, `mvn dependency:copy-dependencies
  -DoutputDirectory=lib` y `java -cp "lib/*"
  org.verapdf.apps.GreenfieldCliWrapper -f ua1 --format xml <pdf>`: tiene que
  dar `isCompliant="true"`. Las advertencias «Invalid glyph code» de las
  fuentes no son fallos.

### El adaptado también en Word

Después del PDF, el dueño lo pidió **en Word**: un .docx se agranda, se
cambia de letra o de color y se lee con el lector de pantalla que cada quien
ya usa. Sale del mismo generador: `material/<slug>/<slug>-adaptado.docx`, con
`--solo-adaptado` igual que el PDF.

- **Una sola copia del contenido.** `bloquesAdaptado()` arma el libro una vez
  como lista de bloques (título, párrafo, recuadro, lista, imagen, raya para
  la respuesta, grupo) y de ahí salen los dos: `adaptadoHTML()` para el PDF y
  `adaptadoDocx()` para el Word (librería `docx` del `package.json`). Si cada
  formato armara su texto, el primer arreglo en uno dejaría al otro atrás.
- **Lo accesible en Word:** títulos con los estilos Título 1–4 de Word (el
  panel de navegación y el lector saltan por ellos), listas con numeración de
  verdad, idioma español (Costa Rica) en el estilo base, el título en las
  propiedades del documento y **cada imagen marcada como decorativa** (la
  extensión `adec:decorative` que pone «Marcar como decorativa»; la librería
  no la trae y se agrega al final). Al lado de cada imagen va escrito lo que
  muestra, como en el PDF.
- **Verdana a 18 pt, no Atkinson Hyperlegible**: una letra que la computadora
  no tiene, Word la cambia por otra sin avisar, y Atkinson no viene en Windows
  ni en Mac. Verdana está en todas y es de las que se recomiendan para baja
  visión. Las imágenes se sacan de los mismos SVG con Chromium, a unos
  290 ppp.
- **Tres cosas que fallaban calladas** y que ahora revisa el verificador:
  - **El interlineado sin `lineRule`**: Word lo toma como automático, pero
    LibreOffice como exacto, y recortaba cada tablero a la altura de un
    renglón (solo se veía la fila de letras) y encimaba los títulos de dos
    renglones. Va `lineRule: auto` en todos.
  - **Los títulos con `paragraphStyles`** dejaban dos estilos «Heading1», el
    de la librería y el propio: van en `styles.default.heading1…`.
  - **El Word salía con el cuento equivocado**: el paso del Word corre
    después de recorrer todos los libros y leía `L`, que había quedado en el
    último. Los tres .docx tenían el cuento del rey escondido. Se fija `L`
    antes de armarlo, y el verificador comprueba que cada Word sea de su libro.
- Además, `docx` 9.7.1 escribe los bordes de un párrafo en un orden que el
  esquema de Word no acepta (top, bottom, left, right): Word lo abre igual,
  pero el archivo no valida. Se reordenan al final.
- «Lo que aprendí» va sin recuadro en el Word: Word solo une los bordes de
  párrafos con la misma sangría, y el título y la lista quedaban en dos
  recuadros.
- `verificar-libro-ninos.js` lo lee con python-docx: título del documento,
  idioma, un solo Título 1 y un solo estilo «Heading1», cada capítulo en
  Título 2, cada dibujo contado, todas las imágenes decorativas, ningún
  interlineado exacto o sin regla, listas con numeración y las soluciones.
  Los tres validan contra el esquema de Office.

### Para quien no ve: los ejercicios con las manos y el EPUB

El dueño preguntó qué era lo mejor para un niño ciego y eligió dos cosas: los
ejercicios con las manos y el libro en EPUB.

**Con las manos.** Un niño ciego de 4 a 8 años no hace los ejercicios con
un lector de pantalla: los hace en un tablero táctil (las casillas oscuras
más altas, las piezas negras con una puntita arriba) y contesta en voz alta
a quien le lee. Las versiones para quien no ve decían todavía «la casilla
amarilla», «la estrella», «marca con una ✗», «pinta», «mira».

- `tactil(e)` de `libro-ninos-pdf.js` da, para cada tipo de ejercicio, **qué
  armar y qué tocar** («Con las manos.») y la pregunta sin nada que solo se
  ve. La estrella es una **ficha** (un botón o una moneda) que se pone en la
  casilla; en el ejercicio de nombrar la casilla, la pone el adulto sin
  decir cuál, porque encontrarla es el ejercicio. «Pintar» pasa a tocar las
  casillas altas; «unir» a reconocer cada pieza por su forma (las pistas de
  cómo se siente cada una).
- `solucionTactil(e)` hace lo mismo con las soluciones, y `manosMuestra(m)`
  con los diagramas del cuento («pon el dedo en la torre de d4 y recorre sus
  caminos: puede ir a…»).
- **Para leer con las manos** (`MANOS_ADULTOS`): una página para la persona
  adulta (qué es un tablero táctil, las fichas, cómo se nombran las
  casillas, armar la posición CON el niño y no por él, recorrer el tablero
  antes de empezar).
- Va en la versión accesible, el PDF, el Word y el EPUB, que salen del mismo
  contenido; el libro con dibujos no cambia.
- Con el recuadro nuevo, el ejercicio ya no cabía en su hoja: la raya de la
  respuesta (y a veces el «Con las manos») se pasaba sola a la siguiente. El
  tablero de un ejercicio quedó en 90 mm (72 si tiene más de 12 piezas), el
  de un diagrama en 120 (95), los diagramas no se parten y en los adaptados
  ya no se repite «puede ir a» en «La posición». Ninguna hoja de los tres
  libros queda casi vacía.

**El EPUB** (`adaptadoEpub()`, `material/<slug>/<slug>-adaptado.epub`): el
formato de los libros accesibles. El texto se acomoda a la pantalla y a la
letra que elige quien lee, y se lee con VoiceOver, TalkBack o un lector de
libros saltando por capítulos.

- Una página XHTML por parte del libro, con sus títulos; índice (nav) con
  los capítulos y su «¡A jugar!» (sin «Diagrama» ni «Lo que aprendí», que se
  repiten en cada capítulo y leídos en fila no dicen nada); idioma es-CR;
  los metadatos de EPUB Accessibility 1.1 (accessMode, accessModeSufficient
  textual, accessibilityFeature, hazard, resumen, conformsTo); imágenes con
  `alt=""` porque al lado va escrito lo que muestran; sin colores ni tamaños
  de letra fijos. La raya de la respuesta no va: en la pantalla se contesta
  en voz alta. El identificador sale del slug: vuelto a generar, sigue
  siendo el mismo libro para la biblioteca del lector.
- **Validado** en los tres cuentos con **EPUBCheck 5.4.0** (0 errores, 0
  advertencias) y **Ace by DAISY** (pass, sin ningún problema). EPUBCheck se
  baja de Maven Central (`org.w3c:epubcheck`) como veraPDF; Ace con `npm
  install @daisy/ace` en una carpeta aparte y `ace-puppeteer` con
  `PUPPETEER_EXECUTABLE_PATH` apuntando al Chromium de Playwright (`ace` a
  secas usa Electron, que como root no arranca).
- `verificar-libro-ninos.js` comprueba sin Java ni navegador: el mimetype
  primero y sin comprimir (si no, un lector no lo reconoce), idioma,
  metadatos de accesibilidad, índice, cada página XML bien formado y con su
  idioma, cada imagen con alt, que sea de este libro, y el «Con las manos».
  En la versión accesible: que cada ejercicio con posición diga «Con las
  manos» y que ni los ejercicios ni las soluciones pidan algo que solo se ve.
  Se rompió a propósito («la casilla amarilla» en un ejercicio; el EPUB con el
  mimetype comprimido) y saltó.

### El guion del audiolibro con voces

El dueño quiere una versión en audio con voces. En este entorno no hay
ninguna voz (las de Piper se bajan de huggingface.co, que la red bloquea, y
Google Text-to-Speech pide una clave que no está), así que primero quedó
listo el **guion**: `guionAudio()` de `libro-ninos-pdf.js` lo escribe, con
`--solo-accesible` igual que la versión accesible, en
`herramientas/libro-ninos/guion/<slug>.json` (para el programa que genere
las voces) y `<slug>.md` (para leerlo y revisarlo). No se publica.

- **Una pista por parte:** la presentación (la cuenta Peonita, en primera
  persona), cada capítulo (el dibujo contado, el cuento, los diagramas con
  las manos y «Lo que aprendí»), su «¡A jugar!» (la posición, qué armar, la
  pregunta, **8 segundos para que el niño conteste** y la respuesta; al
  empezar se le dice que puede pausar el audio), el final, el diploma y, al
  final y aparte, lo que es para la persona adulta.
- **Una voz por personaje**, la misma en los tres libros: `PERSONAJES` de
  `herramientas/libro-ninos/voces.js` describe cada una (tipo de voz,
  velocidad y cómo suena: Don Lento a 0,8, porque es un perezoso) para quien
  elija las voces de verdad.
- **Quién dice cada diálogo** sale del inciso: el primer personaje que
  nombra, buscando el nombre más largo en el mismo lugar y con los apodos del
  cuento («el alfil» es Don Saleras; «el rey negro», el Rey Carbón). Si el
  diálogo viene tras dos puntos dentro del párrafo, habla el sujeto de esa
  oración. La raya en medio de la narración es un paréntesis («bajó de su
  rama —solo un poquito— y…»), no un diálogo. Lo que el texto no dice
  («—Fácil. Mira la esquina…») está escrito a mano en `HABLA`, decidido
  leyendo el contexto (58 diálogos en los tres libros). Si un diálogo no
  tiene dueño, el generador se detiene y dice cuál.
- Se revisaron a mano todas las líneas de diálogo de los tres libros, con el inciso al lado.
- `verificar-libro-ninos.js` comprueba que cada clave de `HABLA` empiece
  exactamente un párrafo del cuento (si se corrige el párrafo, la línea iría
  a quien no es, sin ningún error), que toda voz esté descrita, que estén
  todos los párrafos del cuento (el guion no quedó viejo), cada capítulo y
  las pausas para contestar. Se rompió a propósito (una clave vieja, un
  párrafo borrado) y saltó.
- **Falta generar el audio**: con Google Text-to-Speech (una clave en la
  configuración del entorno, `GOOGLE_TTS_API_KEY`) o con Piper (agregar
  `huggingface.co` a los dominios permitidos). Con eso, el siguiente paso es
  un MP3 por pista y el EPUB con el audio sincronizado.

### Las voces las graban personas

El dueño prefirió voces de personas a una voz de computadora. Doce voces
(la narración es el 85 % del texto, unos 130 minutos de lectura; los
personajes, de unos segundos a 8 minutos), y a cada persona le sirve solo lo
suyo: `herramientas/audiolibro-grabar.js` lee el guion y arma en
`herramientas/libro-ninos/guion/grabar/` un Word por voz y la autorización
para firmar. No se publica (está bajo `herramientas/`).

- **Un Word por voz, de los tres cuentos**, porque cada personaje es la misma
  persona en toda la colección. Arriba: cómo es el personaje y su velocidad
  en palabras («bastante más despacio que una conversación normal», no
  «0,8»), cómo grabar con un celular, cómo nombrar y dónde subir; después,
  pista por pista, cada línea con su número y en gris lo que se dice justo
  antes, para entrar a tiempo.
- **El número de la línea es su lugar en la pista contando todas las voces**,
  no 1, 2, 3 dentro de cada guion: los números saltan, pero cada toma dice
  sola dónde va. Quien graba **dice el número en voz alta** antes de cada
  línea y, si se equivoca, lo repite y vuelve a leer: vale la última. Sin el
  número, cortar 1211 líneas de la narración con repeticiones en medio sería
  adivinar.
- **Un archivo por persona y por pista**, `<libro>_pista<NN>_<voz>.wav`, en
  la carpeta de Google Drive «Audiolibro Peonita», una subcarpeta por cuento.
  Las pausas, los 8 segundos para pensar y el volumen se ponen al armar: nadie
  graba silencios.
- **La autorización** (`cesion-de-voz.docx`): una voz grabada que se publica
  es un dato personal (Ley 8968) y una interpretación (Ley 6683). Dice para
  qué se usa y para qué no —nunca para hacer una voz artificial ni entrenar
  una—, el crédito y el pago a elegir, que se puede retirar (30 días para
  dejar de publicarla) y cuánto se guarda cada cosa. Si la voz es de una
  persona menor, firma quien tiene su representación, y se marca que se le
  explicó y está de acuerdo. Es un modelo: no lo revisó un abogado.
- `privacidad.html` dice que en Google Drive se guardan también las
  grabaciones de quien presta su voz.
- `verificar-libro-ninos.js` comprueba que estén todos los Word, que cada uno
  traiga cada línea de su voz **con su número** y el nombre de archivo de cada
  pista (si el guion cambia y el Word no, la persona graba líneas viejas o
  corridas), y que la autorización traiga la parte de la persona menor. Se
  rompió a propósito (el Word del coro en lugar del de Tizón) y saltó.
- **Para quien graba un solo cuento:** `audiolibro-grabar.js --libro
  <slug> --salida <carpeta>` arma el Word de cada voz y la autorización solo
  con ese cuento (la autorización, en singular: «del audiolibro del cuento…»),
  en otra carpeta para no pisar los de la colección entera. La numeración y
  los nombres de archivo son los mismos: cada línea sigue siendo su lugar en
  la pista. El primero fue el de Peonita del libro 1, para una niña.
- Al cambiar un cuento: `libro-ninos-pdf.js --solo-accesible` y después
  `audiolibro-grabar.js`. Si alguien ya grabó, ver qué líneas cambiaron
  antes de volver a mandarle el guion.

### Los diplomas se coleccionan

Cada cuento cierra con su diploma, y los diplomas forman una colección:
cada uno lleva su número y su nombre (n.º 1 «Explorador del reino», n.º 2
«Detective de trucos», n.º 3 «Cazador de reyes»…) y su medalla (`medalla()`
de `dibujos.js`: una torre, una lupa, una corona…). La medalla del libro va grande sobre el dibujo, y abajo hay una
fila «Mi colección» con las medallas de todos los libros de `libros.js` (la
de ese diploma, resaltada) y un «?» para el próximo, para que el niño vea lo
que tiene y lo que le falta. El número sale de `DIPLOMA.numero` y el
verificador comprueba que sea el lugar del libro en `libros.js` y que no se
repita ninguna medalla. Un libro nuevo lleva su número, su nombre y su
medalla, y los diplomas de los anteriores lo suman solos al regenerarse.

### El segundo cuento: los trucos del bosque

*Peonita, Tizón y los trucos del bosque*: los primeros trucos de la táctica
para quien ya sabe mover las piezas (la pieza sin cuidar, el tenedor del
caballo, el ataque doble de la dama, el tenedor de peón, la clavada, la
enfilada, el mate del pasillo, el ataque a la descubierta, mirar qué quiere
el otro y un repaso). La historia: en una excursión, Don Pillo, un mapache
travieso, se lleva las piezas que nadie cuida; Peonita y Tizón aprenden un
truco por capítulo, le ganan el torneo y se vuelve su amigo. Vuelve Don
Saleras, el alfil, a enseñar la clavada.

**Los secretos para Alessandro**: las iniciales de los diez títulos, leídas
de arriba hacia abajo en el índice, dicen ALESSANDRO. Y en el capítulo 1, en
el tronco del árbol donde Peonita se esconde para espiar a Don Pillo, hay un
corazoncito grabado con «ALE» adentro (`guarumo(…, { grabado })` de
`dibujos.js`). Impreso mide unos 2 mm: se encuentra con lupa, como buscan los
trucos Peonita y Tizón. La descripción del dibujo dice que hay un corazón
grabado, pero no qué dice. El verificador comprueba que el árbol siga
teniéndolo (`data-grabado`).

A la mitad del libro, en el capítulo 5, **el sol es Alessandro de bebé**: una
carita con su gorrito tejido de orejitas, dibujada a partir de una foto que
mandó el autor (`solBebe()` de `dibujos.js`, que sale con `sol: "bebe"` en la
escena). Es el único sol así de los dos libros: el autor lo quiso en uno solo
y no en todos. Se dibujó en vez de pegar la foto, para que tenga el estilo del
libro y porque la foto de un niño no debe ir dentro de un PDF que se comparte
y se descarga. La foto no está en el repositorio. El verificador comprueba que
haya exactamente un sol de bebé y que sea de día.

### El tercer cuento: el rey escondido

*Peonita y el rey escondido*: los primeros jaques mate (la torre en la
orilla, la escalera de las dos torres, la caja y el beso de la dama, la torre
con su rey), el ahogado como el error de quien va ganando y los primeros
mates en dos. La historia: en un paseo al volcán, el Rey Carbón, el rey negro,
se cansa de que lo persigan y se esconde; solo vuelve si lo atrapan con un
jaque mate. Lo buscan con Sandro, un osito panda viajero con mochila y mapa
(un mapa con cuadritos, como un tablero). Diploma n.º 3, «Cazador de reyes»,
con una corona.

**Los secretos para Alessandro**, los tres que se habían decidido:

- **Sandro**, el osito panda (`panda()` de `dibujos.js`). Primero se dibujó
  un oso grande; el autor lo quiso más chiquito y quedó un cachorro, cabezón
  y de cuerpo pequeño. El verificador comprueba que el nombre sea el final de
  ALESSANDRO y que siga en el cuento (`personaje`).
- **ALE en las soluciones** del capítulo 6, «El beso de la dama»: las tres
  respuestas empiezan con «Al lado…», «La dama…» y «En e7…». Esas frases van
  escritas a mano (`solucion` del ejercicio) y el verificador comprueba las
  iniciales y que cada frase nombre la jugada de la respuesta
  (`acrostico-soluciones`).
- **El sol del capítulo 5** es Alessandro un poco más grande que en el libro
  2: la misma carita con dos dientitos y las manitas saludando (`solGatea()`,
  con `sol: "gatea"`). El verificador comprueba que sea el único sol distinto
  del libro y que sea de día.

**Y tres secretos para Karina**, la esposa del autor (pedido suyo; en
`SECRETOS` llevan `para: "KARINA"` y el verificador los compara con ese
nombre en lugar de `SECRETO`). Se le mostraron cuatro opciones dibujadas y
eligió estas; el grabado lo pidió «más disimulado» que un corazón grande con
letras blancas:

- **La dedicatoria es un acróstico**: sus seis versos («Kilómetros de casillas
  te esperan…») dicen KARINA y hablan del libro, encerrar al rey sin ahogarlo.
  Reemplazó la dedicatoria de cuatro versos (`acrostico-dedicatoria`).
- **Una K en el cielo** del capítulo 6, el del beso de la dama: cinco
  estrellitas unidas con líneas tenues (`data-constelacion="K"`). El
  verificador exige que siga ahí y que la escena siga siendo de noche
  (`constelacion`).
- **«K+O» tallado en una piedra** del capítulo 7, donde la torre y el rey
  caminan de la mano: un corazoncito del color de la piedra, tan chiquito como
  el «ALE» del guarumo del libro 2 (`piedra()` de `dibujos.js`, `grabado`).

**Dos tipos de ejercicio nuevos**, comprobados con chess.js (sin el buscador
de material, que acá no hace falta: es mate o no es):

- `mate2`: la respuesta es la **única** primera jugada que, conteste lo que
  conteste el negro, deja un mate en una, y no hay ningún mate en una desde
  el principio. Las posiciones salieron de una búsqueda al azar con esa misma
  regla (pocas piezas, el rey negro en la orilla) y se eligieron a mano las
  que se explican bien: la mitad empieza con una jugada tranquila del rey,
  que es justo lo que enseña el capítulo de la torre con su rey.
- `elige`: dos jugadas, una que da mate y otra que ahoga; `opciones` dice qué
  deja cada una y el verificador lo comprueba.

Los mates en una también se buscaron así, porque a ojo es fácil dejar dos:
con la dama en la orilla, casi siempre hay otro mate por la otra columna o
por la diagonal.

### En un libro de trucos, la respuesta tiene que ser LA jugada

Un ejercicio de táctica promete que hay un truco y que es ese. El CI no tiene
Stockfish, así que `herramientas/lib/tactica.js` es un buscador chiquito con
chess.js: negamax con poda alfa-beta a cuatro medias jugadas, contando
material, y al final solo capturas hasta que la posición se calma (si no,
contaría como ganada una pieza que se pierde enseguida). Alcanza para
posiciones de iniciación, que es lo que trae un cuento. Con él se comprueba:

- `gana`: la jugada de la respuesta es la **única** que gana al menos
  `minimo` puntos;
- `amenaza`: con el turno de las negras, la jugada que dice la respuesta es
  la única de Tizón que gana `minimo` (la posición con ese turno también tiene
  que ser legal);
- `defensa`: cada jugada que propone la solución deja a las negras sin nada
  que gane `minimo`.

Rompió cuatro posiciones que parecían buenas a ojo. La torre que se come un
caballo sin cuidar también amenazaba mate del pasillo, así que había dos
respuestas. En dos tenedores de peón, la pieza atacada se salvaba **dando
jaque**, y después se salvaba la otra. Y en una descubierta, la dama negra
tapaba el jaque dando jaque a su vez. Además, el buscador tenía un error
propio: chess.js da tablas con rey y caballo contra rey, y entonces la torre
que se comía el tenedor «valía 0». Para contar material, solo el ahogado
es tablas.

Las flechas de los diagramas (`flechas` en `lib/tablero-svg.js`) son azules
#123e7c: 8,6:1 contra la casilla clara y 4,1:1 contra la oscura.

## El curso y el libro «Rompe el estancamiento»

Un curso (36 lecciones en ocho bloques) y su libro, de Oscar Angulo Cubero,
para el jugador de 1400 a 2100 que lleva meses en el mismo Elo: las siete
familias de errores que lo frenan (jugar sin plan, usar mal los conceptos,
leer la posición a medias, cambiar sin preguntarse qué cambia, calcular con
agujeros, olvidarse del rival y la cabeza que juega en contra) y un método
para encontrar los propios con una ficha de errores.

### Tomado de un libro ajeno como referencia, no copiado

El dueño pidió un curso «similar» a *Blinda tu ajedrez* (Herraiz y Muñoz,
2020), con un libro nuevo en PDF. Ese libro tiene derechos de autor y prohíbe
reproducirlo, así que se tomó **la idea y nada más**: ordenar por familias los
errores que repiten los jugadores estancados y corregirlos de a uno, con la
partida propia como fuente. Ni el texto, ni los ejemplos, ni los ejercicios,
ni los títulos salen de ahí; el título tampoco es el suyo. Las lecciones están
escritas para esto, en tuteo.

### Las posiciones: de Lichess, comprobadas con Stockfish

`herramientas/rompe-el-estancamiento-generar.js` hace lo mismo que el de «Mide
tu fuerza»: candidatas de la base abierta de Lichess
(`herramientas/datos/rompe-el-estancamiento-candidatas.txt`, la consulta está
en su cabecera), el MISMO `analizar()` del diagnóstico (una sola jugada
buena), y ninguna repetida del diagnóstico, «Ponte a prueba» ni «Mide tu
fuerza». Cada familia pide los temas de Lichess que la muestran
(`TEMAS_CAPITULO`: la jugada intermedia para el cálculo, la jugada defensiva
para pensar por el rival, el final de peones para los cambios…).

- **Lo que la lección dice de su ejemplo se comprueba en la posición**, no
  solo en la etiqueta de Lichess (`cumple()`): las etiquetas miran la solución
  entera y la lección habla de la primera jugada. La jugada «tranquila» no da
  jaque ni captura, la que «entrega material» deja la pieza al alcance del
  rival, el «final de peones» no tiene piezas.
- Casi todas las de «jugada defensiva» resultaron **conservar una ventaja**,
  no salvar una partida perdida: el texto de esas lecciones dice «solo una
  jugada conserva la ventaja», que es lo que el motor comprobó, y no «todo lo
  demás pierde».
- **El ejemplo de cada lección es la misma posición en el curso y en el
  libro**: el generador escribe el banco del libro
  (`material/rompe-el-estancamiento/banco.js`) y el campo `diagramas` de
  `herramientas/cursos/rompe-el-estancamiento.json` en la misma corrida. El
  resto de ese JSON (el texto, y `tema`, `pregunta` y `enlace` de cada lección)
  es a mano.

### Cómo se regenera

    STOCKFISH=/usr/games/stockfish node herramientas/rompe-el-estancamiento-generar.js
    node herramientas/curso-posiciones.js rompe-el-estancamiento
    python3 herramientas/curso-generar.py rompe-el-estancamiento
    CHROME_PATH=… node herramientas/curso-material-generar.js rompe-el-estancamiento
    node herramientas/curso-material-enlazar.js
    node herramientas/rompe-el-estancamiento-pdf.js

**`curso-generar.py` reescribe el fragmento protegido sin los enlaces del
material de estudio**: después de correrlo hay que volver a correr el
enlazador, o las 36 lecciones se quedan sin su cuadernillo sin que nada falle
en pantalla. `curso-generar.py` además se puso al día con los colores de
contraste que ya tenían las portadas (`dark:text-brand-300`,
`text-brand-450 dark:text-brand-350`, `text-accent-700 dark:text-accent-400`):
generaba los viejos.

Lo comprueban `verificar-rompe-el-estancamiento.js` (el banco, que el ejemplo
del curso sea el del libro y que lo que dice la lección sea cierto en la
posición, y la versión accesible) y `verificar-rompe-el-estancamiento-pdf.py`
(protección, autor, marca de agua en cada página, los ocho capítulos, las 36
lecciones, los 80 ejercicios y la ficha de errores).

### Dónde quedó dado de alta

En el catálogo (nivel Avanzado, entre «Desequilibrios de material» y
«Cálculo y Visualización», con su diagrama), en «Mis cursos» de la Academia, en
el material de la clase en vivo, en exámenes por curso, en el plan de
entrenamiento del área de estrategia y en `interno.curso_lecciones` para su
certificado (`20261006222049_curso_rompe_el_estancamiento.sql`). El libro está
en `admin.html#materiales` (se comparte como los otros dos) y en «Archivos».

- **No está en la tienda**: venderlo, y en qué módulo del sistema completo,
  es una decisión de precio del dueño.
- **El correo a la casa lo nombra sin tocar la Edge Function**:
  `informes-encargados` nombra un curso que no está en su `TITULOS_CURSOS`
  desde el slug, y «rompe-el-estancamiento» da justo «Rompe el estancamiento».
  Sumarlo a la tabla obligaba a redesplegar la función solo para escribir lo
  mismo. `verificar-tiempo-secciones.js` ya no exige que la tabla tenga todos
  los cursos: comprueba el nombre que el correo **muestra** para cada curso del
  catálogo, y que lo que la tabla sí nombra coincida con el catálogo.

## El libro «Coachess en resumen»

El dueño pidió, desde una carpeta de su Drive («Desarrollo personal»), un
resumen de lo más importante de *Coachess: inteligencia del ajedrez para tu
desarrollo personal y profesional* (Daniel Muñoz Sánchez, 2022) y un libro con
ese resumen. Quedó como material de clase, en
`material/coachess-resumen/`: el PDF (30 páginas, se puede imprimir) y su
versión accesible.

### Un resumen atribuido, no una copia

El original tiene derechos de autor y prohíbe reproducirlo. A diferencia de
«Rompe el estancamiento» o «Mide tu fuerza», que tomaron solo la idea y
llevan otro título, este libro **es** un resumen y lo dice: el autor del
original va en la tapa, en el pie de cada página, en los datos del archivo, en
la versión accesible y en «Sobre este resumen». Lo que no se toma es el texto:
ningún párrafo está copiado, todo está escrito aparte y en tuteo, y las citas
textuales se limitan a los epígrafes breves de jugadores y escritores.

- **Los estudios van como el autor los cuenta**, sin volver a comprobarlos, y
  el libro lo avisa en «Antes de empezar». Lo que el original dice de
  suplementos y dosis no se pasó: se nombra el tema y se manda al médico.
- **Las partidas se describen, no se dibujan.** Los ejemplos (Ivanchuk–Shirov
  1996, Van Wely–Kamsky 1996, Aronian–Navara 2008…) van contados como en el
  libro, sin diagrama: un diagrama sería una posición que habría que sacar de
  la partida y comprobar, y el resumen no lo necesita.
- No lleva el secreto para Alessandro: no es un cuento ni un libro infantil.

### Cómo se regenera

El texto vive en `herramientas/libros/coachess-resumen.js` (el mismo para el
PDF y la versión accesible) y lo pone en papel:

    node herramientas/coachess-resumen-pdf.js

Se cierra como los otros libros (`herramientas/lib/pdf-armar.js`: tapa, marca
de agua en cada página, PDF protegido). Lo revisa
`verificar-coachess-resumen.py`: protección, quién resumió y de quién es el
original (en los datos del archivo, en la tapa y en el texto), la marca de
agua, los veinte capítulos y los veinte consejos en el PDF y en la versión
accesible, y que esta no traiga imágenes ni scripts.

Está en `admin.html#materiales` (se comparte como los demás) y en «Archivos».
No está en la tienda: venderlo sería vender un resumen de un libro ajeno.

## El curso y el libro «Ganar con poco»

Un curso (44 lecciones en ocho bloques) y su libro, de Oscar Angulo Cubero,
sobre cómo se ganan las partidas que parecen tablas: ver las ventajas
pequeñas (una pieza mejor, una casilla, un peón débil, un peón pasado, una
torre activa, el rey más cerca, un tiempo), no regalarlas, sumarlas sin apuro
y cobrarlas en el final. Seis capítulos —ver lo que no se ve, piezas buenas y
malas, los peones, cambiar para ganar, la técnica en el final, paciencia y
defensa—, un séptimo con las dieciocho partidas del libro de Leyva y un octavo
con el método: el cuaderno de ventajas.

### Tomado de un libro ajeno como referencia, no copiado

El dueño pidió «un libro y un curso» con *Ventajas microscópicas* (Héctor
Leyva Paneque, 2004; edición electrónica de 2014), que dejó en una carpeta de
su Drive. Ese libro tiene derechos de autor y prohíbe reproducirlo o tratarlo
informáticamente, así que se hizo lo mismo que con «Rompe el estancamiento»:
se tomó **la idea y nada más** —ganar sumando ventajas pequeñas, casi
invisibles, en vez de esperar una combinación—, que además es de toda la
tradición del ajedrez posicional. Ni el texto, ni las partidas comentadas que
trae ese libro, ni su selección, ni los ejemplos, ni el título salen de ahí.
Las lecciones están escritas para esto, en tuteo.

Después el dueño pidió «usa las partidas del libro» y dijo que tiene permiso
sobre él. Con eso se agregó el capítulo 7, **las dieciocho partidas** que
comenta Leyva (Andersson–Potkin, Petrosian–Botvinnik, Capablanca–Yates…), y
aun así se tomaron solo las **jugadas**, que son los hechos de cada partida:
los comentarios, los títulos de las lecciones y los momentos clave son
propios.

### Las partidas del libro (capítulo 7)

- **Las jugadas salen del PDF y se comprueban una por una con chess.js**
  (`herramientas/datos/ganar-con-poco-partidas.pgn`). En el libro la línea
  principal va en renglones propios («12. Cf3  Cc6», «12 ... Cc6») y las
  variantes, pegadas dentro del comentario («12.Cf3»): así se separan. Una
  jugada falta en el texto porque va en un diagrama: la 12 de Kárpov–Krámnik.
  Se probaron todas las parejas de jugadas posibles y **12.Axe4 h6 es la única
  que deja legal el resto de la partida**; la lección lo dice.
- **Los momentos clave los elige el motor, no el libro**
  (`herramientas/ganar-con-poco-partidas.js`): una jugada del bando que ganó,
  la mejor a profundidad 16 y al menos medio peón mejor que la segunda. Si el
  texto pide un momento que no cumple, el script no escribe nada.
  Kaspárov–X3D Fritz se quedó sin ninguno —su mejor jugada saca 0,48 de
  ventaja a la segunda— y la lección explica que esa partida se gana con muchas
  jugadas buenas y ninguna única.
- Lo que dice cada comentario se miró en la posición (qué pieza ataca, qué
  casilla queda sin peón que la cuide, si el peón queda pasado). Dos frases del
  primer borrador no lo eran —«los peones en un solo flanco» en Kárpov–Krámnik y
  «con las damas en el tablero» en Andersson–Potkin— y se corrigieron.
- El curso las muestra con el visor de «Desequilibrios de material»
  (`js/curso-partidas.js`): `curso-generar.py` pone un `cp-partida` en la
  lección que trae `"partida"`, y la página de la Academia carga el visor. El
  libro trae cada partida entera con sus momentos clave en diagrama.

### Las posiciones: de Lichess, comprobadas con Stockfish

`herramientas/ganar-con-poco-generar.js` es el generador de «Rompe el
estancamiento» con otros temas: los de la **técnica**, no los de la táctica
(finales de torres, alfiles, caballos, damas y peones, la jugada tranquila,
el peón avanzado, la coronación, la pieza atrapada, el zugzwang y la jugada
defensiva). Las candidatas están en
`herramientas/datos/ganar-con-poco-candidatas.txt` (la consulta, en su
cabecera); pasan por el MISMO `analizar()` del diagnóstico (una sola jugada
buena) y ninguna repite una del diagnóstico ni de **ningún** banco de
`material/`: se leen todos, cada uno aparte. La primera versión tenía la
lista escrita a mano y, al mezclar `main`, doce posiciones resultaron estar
también en los volúmenes 2 a 10 de «Mide tu fuerza», que llegaron en paralelo
(y además usan el mismo nombre de variable, así que leídos juntos uno pisa al
otro).

- **Lo que la lección dice de su ejemplo se comprueba en la posición**
  (`cumple()`, que el verificador vuelve a usar): el «final de torres» no tiene
  más que torres, reyes y peones, y hay torre de los dos lados (lo mismo con
  alfiles, caballos y damas); la jugada «tranquila» no da jaque ni captura; el
  zugzwang de «pasar el turno» empieza sin capturar. La primera corrida, sin
  esa última regla, le dio a la lección del zugzwang un ejemplo cuya solución
  era comerse una torre: la etiqueta de Lichess miraba la línea entera.
- Los ejemplos de Lichess son a veces más tácticos de lo que la lección
  promete (un final de damas que se gana cambiando las damas). Por eso el
  `enlace` de las lecciones de finales dice lo que el motor comprobó —que la
  jugada es la única que conserva la ventaja— y no cómo se gana.
- **El ejemplo de cada lección es la misma posición en el curso y en el
  libro**, como en «Rompe el estancamiento».

### Cómo se regenera

    STOCKFISH=/usr/games/stockfish node herramientas/ganar-con-poco-generar.js
    node herramientas/curso-posiciones.js ganar-con-poco
    STOCKFISH=/usr/games/stockfish node herramientas/ganar-con-poco-partidas.js --analizar
    node herramientas/ganar-con-poco-partidas.js      # DESPUÉS de curso-posiciones.js
    python3 herramientas/curso-generar.py ganar-con-poco
    CHROME_PATH=… node herramientas/curso-material-generar.js ganar-con-poco
    node herramientas/curso-material-enlazar.js
    CHROMIUM=… node herramientas/ganar-con-poco-pdf.js

`curso-posiciones.js` reescribe el archivo de datos entero: si se corre y no se
vuelve a correr `ganar-con-poco-partidas.js`, el capítulo 7 queda sin partidas
(el verificador lo dice).

Lo comprueban `verificar-ganar-con-poco.js` (el banco, que el ejemplo del
curso sea el del libro y que lo que dice la lección sea cierto en la
posición; que el curso y el libro traigan las jugadas del PGN y los mismos
momentos clave, del bando que ganó; y la versión accesible) y
`verificar-ganar-con-poco-pdf.py` (protección, autor, marca de agua en cada
página, los ocho capítulos, las 44 lecciones, los 72 ejercicios y el cuaderno
de ventajas).

### Dónde quedó dado de alta

En el catálogo (nivel Avanzado, después de «Rompe el estancamiento», con su
diagrama), en «Mis cursos» de la Academia, en el material de la clase en vivo,
en exámenes por curso (estrategia y finales), en el plan de entrenamiento del
área de estrategia y en `interno.curso_lecciones` para su certificado
(`20261007032207_curso_ganar_con_poco.sql`, y
`20261007042932_curso_ganar_con_poco_partidas.sql` al sumar las 18 partidas:
44 lecciones). El libro está en
`admin.html#materiales` (se comparte como los otros) y en «Archivos». Como
«Rompe el estancamiento», no está en la tienda, y el correo a la casa lo
nombra desde el slug.

## El curso y el libro «Cambiar o no cambiar»

Un curso (23 lecciones en cinco bloques) y su libro, de Oscar Angulo Cubero,
sobre el cambio de piezas en la estrategia: las bases (qué cambia cuando
cambias, cambiar la mejor pieza del rival, dejarle la mala, la táctica al
servicio del cambio, el espacio), alfiles y caballos, damas y torres, los
cambios paradójicos y la técnica moderna, y un bloque con 22 ejercicios.

### Sobre el libro de Diego Valerga: las partidas y los ejercicios, no el texto

El dueño pidió el curso y el libro «de este contenido», con «los ejercicios
del libro»: el cuadernillo *El cambio de piezas. Transformaciones en la
estrategia de la partida* (MI Diego Valerga, Álvarez Castillo Editor, 2005),
que tiene derechos de autor. Se tomó de ahí **lo que son hechos**: las
jugadas de las partidas modelo y las posiciones de los 22 ejercicios (la
posición de una partida no es de nadie), además del orden general de los
temas. **El texto, las explicaciones, las preguntas y las pistas son
propios**; los comentarios y las soluciones de Valerga no se copian. El libro
se cita como fuente en el curso, en el PDF y en la versión accesible.

- **Las 33 partidas** (`herramientas/datos/cambiar-o-no-cambiar-partidas.json`)
  se pasaron del texto escaneado del PDF (OCR con muchos errores: S por 5,
  l por 1, la e y la c confundidas) a SAN, mirando la imagen de la página
  cuando el texto no alcanzaba, y se jugaron enteras con chess.js. Cada
  diagrama del libro se comparó pieza por pieza con la posición de chess.js en
  su jugada. Las que el libro empieza desde un diagrama traen su
  `fen_inicial`, leída casilla por casilla.
- **Malakhov–Markowski (Aeroflot 2004) quedó afuera**: su diagrama impreso
  pone los caballos donde las jugadas siguientes no se pueden hacer, y elegir
  otra posición sería inventarla. **Khalifman–Meister se corta antes de la
  jugada 38**: el libro imprime 38.Rc3, que hace ilegal lo que sigue.
- **Los 22 ejercicios** (`herramientas/datos/cambiar-o-no-cambiar-ejercicios.json`)
  se leyeron de sus diagramas (recortes a 300 ppp). Lo que confirma que se
  leyeron bien es que **la línea de la partida se juega entera desde la
  FEN**: entre 5 y 25 medias jugadas legales por ejercicio. Por eso
  `verificar-cambiar-o-no-cambiar.js` exige al menos tres.

### Lo que dice el motor, escrito aunque no le dé la razón a la partida

Son posiciones de estrategia: no tienen una sola jugada que gana, y el curso
no puede prometer «ganan blancas». Por eso:

- en el visor del curso van con resultado **«*»** (`js/finales-100.js` lo
  muestra como «Juegan blancas/negras» y la práctica contra el motor no
  espera un final teórico: dice si ganaste, empataste o perdiste);
- el generador pasa cada ejemplo y cada ejercicio por Stockfish (a
  profundidad 22) y **escribe al pie lo que opina el motor de la jugada de la
  partida**: si es la que elige, si está entre las mejores o si prefiere otra,
  y cómo quedan las jugadas que el ejercicio compara (`comparar`). Casi todas
  son la primera o muy cerca; en tres el motor de hoy no está de acuerdo con
  el comentario clásico (ejercicios 4, 6 y 8) y el texto lo dice: en el 6,
  por ejemplo, la simplificación que se jugó es justamente la que prefiere el
  motor, y la «mejor» que se recomendaba sale bastante peor.
- En el ejercicio 12 la solución es la jugada buena (17.Axf6) y no la de la
  partida (17.Axd5?); lo que siguió en la partida va aparte (`partida_siguio`).

### Cómo se regenera

    STOCKFISH=/usr/games/stockfish node herramientas/cambiar-o-no-cambiar-generar.js
    node herramientas/curso-posiciones.js cambiar-o-no-cambiar
    python3 herramientas/curso-generar.py cambiar-o-no-cambiar
    CHROME_PATH=… node herramientas/curso-material-generar.js cambiar-o-no-cambiar
    node herramientas/curso-material-enlazar.js
    CHROMIUM=… node herramientas/cambiar-o-no-cambiar-pdf.js

El texto del curso (`herramientas/cursos/cambiar-o-no-cambiar.json`) es a
mano; cada lección dice qué momento de qué partida usa (`ejemplos`: partida,
ply, cuántas medias jugadas mostrar) y el bloque 5 qué ejercicios lleva. El
generador escribe el campo `diagramas` de ese JSON y el banco del libro
(`material/cambiar-o-no-cambiar/banco.js`) en la misma corrida: el ejemplo de
cada lección es la misma posición en el curso y en el libro. Lo comprueban
`verificar-cambiar-o-no-cambiar.js` (las partidas jugada por jugada, los 22
ejercicios, que cada ejemplo salga de su partida en ese momento y sea el mismo
en el curso y en el libro, el «*» y la nota del motor, la versión accesible) y
`verificar-cambiar-o-no-cambiar-pdf.py` (protección, autor, la cita de
Valerga, marca de agua en cada página, capítulos, lecciones, ejercicios y
partidas).

### Hubo otro curso del mismo tema a la vez

La misma tarea se pidió en dos sesiones. La otra armó «¿Cambio o no cambio?»
(rama `claude/busy-albattani-m90ezd`, sin mergear) con posiciones de Lichess,
porque no pudo bajar el PDF y dejó pendientes los 22 ejercicios. El dueño
eligió publicar solo este, que sigue el libro de cerca. Esa otra sesión
también dejó en la base la fila `cambio-o-no-cambio` de
`interno.curso_lecciones` (migración `curso_cambio_o_no_cambio`); no tiene
página ni certificado que la use. La migración se guardó después en
`supabase/` tal cual se aplicó (sin ella, la huella del punto de restauración
no coincidía con la base), y `verificar-certificados.js` tiene esa fila en
`SIN_CURSO`: la base la conoce y el catálogo no. Borrarla es una línea
(`delete from interno.curso_lecciones where slug = 'cambio-o-no-cambio'`);
si se borra, su migración se guarda y la fila sale de `SIN_CURSO`.

Siete migraciones del mismo día (de «Ganar con poco» a «Las mil y una
lecciones») estaban guardadas con un salto de línea final que la base no
tiene: la huella se calcula sobre el texto exacto, así que se guardan sin él.

### Dónde quedó dado de alta

En el catálogo (Avanzado, entre «Ganar con poco» y «Cálculo y
Visualización», con el diagrama de Rubinstein–Salwe), en «Mis cursos» de la
Academia, en el material de la clase en vivo, en exámenes por curso
(estrategia y material), en el plan de entrenamiento del área de estrategia y
en `interno.curso_lecciones` para su certificado
(`20261007041806_curso_cambiar_o_no_cambiar.sql`). El libro está en
`admin.html#materiales` (se comparte como los otros) y en «Archivos». Como
«Rompe el estancamiento», no está en la tienda, y el correo a la casa lo
nombra desde su slug («cambiar-o-no-cambiar» → «Cambiar o no cambiar»).
## El curso y el libro «Los cimientos del ajedrez»

Un curso de 72 lecciones en tres niveles de 24 y su libro, de Oscar Angulo
Cubero, para el jugador de club que todavía está armando sus bases (hasta unos
1500 de Elo): táctica, finales, juego posicional, estrategia, cálculo y
aperturas, alternados como en un entrenamiento de verdad. Cada lección trae su
idea, uno o dos ejemplos de partidas reales, una tarea y cuatro ejercicios; el
libro suma un repaso de doce posiciones al final de cada nivel.

### Tomado de un libro ajeno como referencia: el temario y las partidas

El dueño pidió un curso y un libro «con esta información»: los cuatro tomos de
*El método Yusupov — Fundamentos* (Artur Yusupov, La Casa del Ajedrez), en una
carpeta de su Drive, y después «toma las partidas del libro». Esos libros
tienen derechos de autor y prohíben reproducirlos, así que se tomaron dos
cosas y nada más:

- **El orden de los temas**: los 72 capítulos de los tomos 1 a 3 (el 4 es solo
  ejercicios de repaso de los mismos temas). Los títulos de las lecciones son
  los nombres de los temas («La clavada», «La oposición»), no los del libro.
- **Las partidas que cita**, que son hechos: quién jugó contra quién, dónde,
  cuándo y qué jugadas. Ni el texto, ni los comentarios, ni los diagramas, ni
  los estudios compuestos (esos sí son obra de su autor) salen de ahí.

El texto de las lecciones es propio, en tuteo. El libro lo dice en su página
final: el orden de los temas y buena parte de las partidas siguen el programa
de *El método Yusupov*, que se tomó como referencia. El título tampoco es el
suyo.

### Las partidas del método: buscadas en una base pública, no copiadas

**La herramienta de Drive solo entrega el texto de las primeras ~80 páginas de
cada PDF**, sin los diagramas (son imágenes): los capítulos 1 a 8 de cada
tomo. Bajar el PDF entero no se pudo (el mensaje es demasiado grande para la
herramienta y el contenedor no llega a Drive directo). Por eso:

- De ese texto, que es OCR con las piezas destrozadas («tlf3» es Cf3, «Wh2» es
  Dh2), se sacó para cada partida citada: los jugadores, el lugar, el año y la
  jugada que muestra, con las siguientes como confirmación. Lo hicieron tres
  agentes, uno por tomo, sin copiar ni una frase del libro.
- Cada partida se buscó por jugadores y año —o por lugar, año y jugadas, si el
  OCR se comió los nombres— en una base pública de PGN (la colección
  `rozim/ChessData` de GitHub: PgnMentor, ChessNostalgia, Bundesliga; 1,29
  millones de partidas). La posición es la de esa partida justo antes de la
  jugada que el libro muestra, y solo se acepta si la jugada de la partida es
  la que dice el libro (y, cuando la numeración del libro no es la de la
  partida, si coinciden también las siguientes).
- Las partidas que el libro da completas desde la jugada 1 se arman con
  chess.js, y Stockfish elige el momento clave: la primera jugada que castiga
  un error del rival.
- Una «partida» sin ningún jugador es una línea de muestra del libro, no una
  partida jugada: no entra.
- De 283 citas se ubicaron 95 (las demás no están en la base o el OCR no dejó
  leerlas): quedaron en `herramientas/datos/los-cimientos-partidas.json`. Las
  que pasan el motor son 42 posiciones del libro: 30 ejemplos, en 19 lecciones
  (hasta dos por lección), y 12 ejercicios.
  **Los capítulos 9 a 24 de cada tomo no tienen partidas del método** porque
  su texto no llegó; si el dueño sube los tomos partidos en PDF más chicos,
  se pueden sumar con el mismo camino.

### Las otras posiciones: Lichess y más partidas reales

- La base abierta de ejercicios de Lichess (CC0), con los filtros de calidad de
  siempre. Cada lección pide lo que la muestra (`herramientas/datos/los-cimientos-temario.py`
  arma la consulta, una por nivel) y lo que el temario promete se comprueba en
  la posición (`FILTRO` del generador: la pieza que mueve, el sacrificio, la
  torre a la séptima…), antes de gastar motor.
- **Lichess no tiene ni un ejercicio de tablas** en la tabla (ningún
  `equality`), y casi ninguno de los finales teóricos. Para el ahogado, el
  jaque perpetuo, dama contra peón, dama contra torre, alfil y caballo,
  caballo contra peón, alfil contra peones y el alfil equivocado, se minaron
  partidas reales de la misma base de PGN: las que terminaron en ahogado o en
  jaque perpetuo, y la primera vez que aparece cada material. Están en
  `herramientas/datos/los-cimientos-base.json`.

### Lo que decide el motor

Todo pasa por Stockfish 16 a profundidad 18 (`herramientas/lib/motor-uci.js`):

- **Un ejemplo** queda si la jugada de la partida es la mejor o vale lo mismo
  (60 centipeones de tolerancia): es para entender la idea, no tiene por qué
  ser la única.
- **Un ejercicio** queda si tiene UNA sola jugada buena: si gana, la segunda no
  gana; en las lecciones de tablas, la solución salva y la segunda pierde. La
  de ahogado, además, termina en ahogado en la partida.
- **Las fortalezas** (lección 30) no tienen de dónde salir como tablas: ni
  Lichess ni el minado traen fortalezas. Sus ejercicios son «la única que
  aguanta» (`AGUANTAR`): la solución no pierde y cualquier otra jugada empeora
  mucho. Es lo que el motor comprueba, y lo que la lección pide.
- **En los finales teóricos de la base** (dama contra peón, el alfil
  equivocado…) vale ganar o, si en la posición no hay cómo, la única jugada que
  salva: la dama contra peón de alfil en séptima es justamente eso.
- **El material que promete el título se comprueba en la posición que se ve**:
  Lichess filtra por la de antes de la jugada del rival, y esa jugada a veces
  corona (el «dama contra peón» quedaba dama contra dama).
- Ninguna repite una posición del diagnóstico, «Ponte a prueba», los diez
  volúmenes de «Mide tu fuerza» ni «Rompe el estancamiento» (los volúmenes de
  «Mide tu fuerza» usan el mismo nombre global: se cargan cada uno en su
  propia ventana, o uno pisaría al otro).
- Los ejemplos de cada lección son los mismos en el curso y en el libro: el
  generador escribe el banco y el campo `diagramas` del curso en la misma
  corrida.

### Cómo se regenera

    STOCKFISH=/usr/games/stockfish node herramientas/los-cimientos-generar.js
    node herramientas/curso-posiciones.js los-cimientos-del-ajedrez
    python3 herramientas/curso-generar.py los-cimientos-del-ajedrez
    CHROME_PATH=… node herramientas/curso-material-generar.js los-cimientos-del-ajedrez
    node herramientas/curso-material-enlazar.js
    node herramientas/los-cimientos-pdf.js

Las candidatas de partidas ya están en el repositorio; el camino desde el texto
de los tomos hasta ellas (los agentes, el buscador en la base de PGN y el
minado) fue de una vez y no vive en `herramientas/`, porque depende de un PDF
y de una base de 850 MB que no están en el repositorio. Lo comprueban
`verificar-los-cimientos.js` (el banco, que cada posición de partida sea de
verdad la de su partida, que los ejemplos del curso sean los del libro, que lo
que promete cada lección sea cierto en la posición, y la versión accesible) y
`verificar-los-cimientos-pdf.py` (protección, autor, marca de agua en cada
página, los tres niveles, las 72 lecciones, el repaso, todos los ejercicios y
de dónde salen las posiciones).

### Dónde quedó dado de alta

En el catálogo (nivel Intermedio, entre «Fundamentos del Ajedrez» y
«Aperturas y Defensas», con su diagrama), en «Mis cursos» de la Academia, en el
material de la clase en vivo, en exámenes por curso, en el plan de
entrenamiento del área de táctica y en `interno.curso_lecciones` para su
certificado (`20261007043501_curso_los_cimientos_del_ajedrez.sql`). El libro
está en `admin.html#materiales` (se comparte como los otros) y en «Archivos».
No está en la tienda: venderlo es una decisión de precio del dueño.

### La práctica en el curso: ejercicios, preguntas, repaso, cuestionarios y planes

Pedido del 21/11/2026: que cada tema se pueda **ver, preguntar, practicar,
dejar de tarea y repasar**, a partir de los cuatro tomos de *El método Yusupov
— Fundamentos*. El cuarto tomo es el repaso de los tres primeros. No se copió
nada de los libros (siguen con derechos vigentes), y tampoco hizo falta escribir
lecciones nuevas: el temario ya era este curso. Lo que faltaba se armó con lo
que ya estaba comprobado:

- **Los ejercicios para resolver** son los 288 del libro (4 por lección) y los
  36 de repaso (12 por nivel), que ya estaban en `material/…/banco.js`
  comprobados con Stockfish. `herramientas/los-cimientos-practica.js` los pasa
  al campo `ejercicios` de cada lección y al `repaso` de cada bloque del
  JSON del curso: son las mismas posiciones, con la línea traducida al inglés
  y jugada con chess.js. Ninguna posición se eligió de nuevo.
- **Las preguntas de cada tema** (4 por lección, 288) están escritas a mano en
  `herramientas/cursos/los-cimientos-preguntas-{1,2,3}.json`, una tanda por
  nivel y por la `clave` de cada lección. Cada una contesta algo que la
  lección dice, con la correcta aparte. El script le reparte el lugar parejo
  entre A, B, C y D según la huella del texto, así que correrlo dos veces da lo
  mismo (72 de cada letra). Ninguna opción pasa los 75 caracteres que admite
  el editor de cuestionarios.
- **En la página** salen con el visor de `js/curso-partidas.js`: los huecos
  `.cp-ejercicio` y `.cp-quiz` los escribe `curso-generar.py` (antes solo
  escribía `f100-diag` y `cp-partida`) y los datos los expande
  `curso-posiciones.js` en `ejercicios` y `quizzes`. Lo hace solo para los
  cursos que los traen, así que el archivo de los demás no cambia. Una lección
  con preguntas no se marca estudiada hasta contestarlas
  (`cuestionarioHecho()` de `curso-academia.js`), y por eso «Estudiar la lección
  N» en Tareas ya incluye las preguntas.
- **El repaso de cada nivel va fuera de los `<details>`**: la Academia cuenta
  cada `<details>` de primer nivel como una lección. Con el repaso adentro
  habría una lección 25, 50 y 75 y se correría el número de todas las tareas.
  El cuadro de comandos de cada ejercicio del repaso trae su propio
  `<details>` de ayuda. Hoy la Academia cuenta las lecciones antes de que
  `curso-partidas.js` arme los visores, pero eso depende del orden de carga:
  `leccionesDe()` de `curso-academia.js` y `detallesDeLeccion()` de
  `sesion.js` descartan lo que está dentro de `.cp-repaso`.
- **`curso-generar.py --solo-html`** reescribe solo la portada y el fragmento.
  Las 72 presentaciones y los 72 PDF de ejercicios saldrían iguales por dentro
  y distintos byte a byte. La portada que escribe, además, trae el JSON-LD del
  molde (`datos-estructurados.py` lo corrige después): si el cambio no toca la
  portada, se vuelve a la versión de `main`.
- **Los cuestionarios listos** (`herramientas/los-cimientos-cuestionarios.js`)
  son 75: uno por lección y un «Repaso del nivel N» con dos preguntas de cada
  lección (48). Llevan `material = 'los-cimientos-del-ajedrez'`, así que los
  ven administración y quien tenga el libro compartido, y salen agrupados en
  `cuestionarios.html` y en la clase en vivo (`CQ_MATERIALES`). Se mandan de
  tarea como cualquier cuestionario y la nota la pone el servidor. El SQL
  (`herramientas/cuestionarios/los-cimientos-del-ajedrez.sql`, no se commitea)
  actualiza por título y no borra.
- **Los planes** (`herramientas/los-cimientos-planes.js`, a
  `herramientas/planes/los-cimientos.sql`) son 78 planes de clase del profesor
  de la semilla:
  - uno por lección: la idea, la lección del curso (renglón `leccion`,
    numerado desde 0), los ejemplos, los 4 ejercicios con la solución como
    chuleta, las preguntas con su respuesta y qué mandar de tarea;
  - uno de repaso por nivel;
  - un **plan de entrenamiento de 13 semanas** por nivel: dos temas por semana
    y el repaso al final.

  Se borran y se vuelven a sembrar por la marca « · LC», que no choca con la
  « · AI» de `planes-semilla.js`.

Lo revisa `verificar-los-cimientos-practica.js`:

- que los ejercicios sean exactamente los del libro y cada jugada lleve número
  y color (sin eso la lista del visor decía «undefined…Tf8+»);
- el reparto de la correcta, los topes, el grupo en `CQ_MATERIALES` y que cada
  plan abra su lección;
- en la página: 72 lecciones con sus 4 tableros y sus preguntas armados, tres
  repasos de 12, y que resolver y contestar funcionen.

Para regenerar todo esto, después de `los-cimientos-generar.js`:

    node herramientas/los-cimientos-practica.js
    node herramientas/curso-posiciones.js los-cimientos-del-ajedrez
    python3 herramientas/curso-generar.py los-cimientos-del-ajedrez --solo-html
    node herramientas/curso-material-enlazar.js
    node herramientas/los-cimientos-cuestionarios.js   # y aplicar su SQL
    node herramientas/los-cimientos-planes.js          # y aplicar su SQL

## El curso y el libro «Ideas que ganan partidas»

Un curso (36 lecciones en seis capítulos) y su libro, de Oscar Angulo Cubero,
para el jugador que ya sabe jugar y quiere reconocer qué idea funciona en la
posición que tiene delante: el ataque al rey enrocado, el rey en el centro y
los enroques opuestos, las piezas en su sitio, los peones, la táctica que
sostiene el plan y los finales que hay que saber. La última lección es el plan
de estudio y no lleva ejemplo.

### Tomado de una colección ajena como referencia, no copiado

El dueño pidió «crear libro y curso» desde una carpeta de Drive con *Las mil
y una lecciones de ajedrez* (MI Ángel Martín, ebooks de EDAMI): 360 lecciones
de medio juego y finales, con derechos de autor. Se tomó **el temario y nada
más**: qué ideas de medio juego y de final vale la pena enseñar (el sacrificio
en h7, la demolición del enroque, la séptima fila, el sacrificio de calidad,
los peones pasados, los finales de torre, alfil contra caballo…), que no son
de nadie. Ni el texto, ni las partidas, ni los ejercicios, ni los títulos
salen de ahí; el título del curso tampoco es el suyo. El PDF no se guarda en
el repositorio.

### Cada lección pide una idea, y la idea se comprueba en la posición

`herramientas/ideas-que-ganan-partidas-generar.js` sigue el camino de «Rompe
el estancamiento» (candidatas de Lichess, el MISMO `analizar()` del
diagnóstico, una sola jugada buena, ninguna repetida del diagnóstico ni de ningún banco de `material/`),
con una diferencia: cada lección no pide un tema de Lichess sino una **idea**
(`CRITERIOS`), y la idea se mira en la posición y en la primera jugada, no en
la etiqueta. El «sacrificio del alfil en h7» es un alfil que toma en h7 (h2)
con jaque; la «demolición», una pieza que toma un peón de g7 o h6 donde el
rival la puede capturar; la «torre en la séptima», una torre que llega ahí;
el final de «alfil contra caballo», uno donde no hay otra pieza. Las
etiquetas de Lichess miran la solución entera y la lección habla de la
primera jugada: con la etiqueta sola, el ejemplo de «el caballo y la doble
amenaza» podía empezar con una jugada de torre.

- **Las candidatas no se bajaron de nuevo**: salen de las que ya estaban en
  `herramientas/datos/*-candidatas.txt` (las de los otros libros que no se
  usaron) más las de mate en la última fila, que ahí casi no había (la
  consulta está en la cabecera del generador). `--armar` las vuelve a juntar
  en `herramientas/datos/ideas-que-ganan-partidas-candidatas.txt`: de cada
  idea y cada nivel, las 18 primeras que cumplen el criterio.
- **Los textos dicen solo lo que se comprobó.** Donde la idea es una
  etiqueta de Lichess que no se puede mirar en la primera jugada (la
  desviación, la clavada, los mates de patrón), la lección dice «la línea
  termina en…» o «la idea es…», no «esta jugada desvía…». Las de defensa
  dicen «solo una jugada es buena», que es lo que el motor comprobó, y no
  «todo lo demás pierde».
- **El ejemplo de cada lección es la misma posición en el curso y en el
  libro**, como en «Rompe el estancamiento»: el generador escribe el banco y
  el campo `diagramas` del JSON del curso en la misma corrida.

### Cómo se regenera

    node herramientas/ideas-que-ganan-partidas-generar.js --armar    # solo si cambian las fuentes
    STOCKFISH=/usr/games/stockfish node herramientas/ideas-que-ganan-partidas-generar.js
    node herramientas/curso-posiciones.js ideas-que-ganan-partidas
    python3 herramientas/curso-generar.py ideas-que-ganan-partidas
    CHROME_PATH=… node herramientas/curso-material-generar.js ideas-que-ganan-partidas
    node herramientas/curso-material-enlazar.js
    node herramientas/ideas-que-ganan-partidas-pdf.js

Igual que con «Rompe el estancamiento», después de `curso-generar.py` hay que
volver a correr el enlazador.

Lo comprueban `verificar-ideas-que-ganan-partidas.js` (el banco, que la idea
de cada posición se vea en la posición con el mismo `CRITERIOS` del
generador, que el ejemplo del curso sea el del libro y la versión accesible)
y `verificar-ideas-que-ganan-partidas-pdf.py` (protección, autor, marca de
agua en cada página, los seis capítulos, las 36 lecciones, los 72 ejercicios
y la planilla de repaso).

### Dónde quedó dado de alta

En el catálogo (nivel Avanzado, después de «Cambiar o no cambiar», con
su diagrama), en la cadena de cursos (entre «Cambiar o no cambiar» y «Cálculo y
Visualización»), en «Mis cursos» de la Academia, en el material de la clase en
vivo, en exámenes por curso (estrategia, táctica y finales), en el plan de
entrenamiento del área de estrategia y en `interno.curso_lecciones` para su
certificado (`20261007043228_curso_ideas_que_ganan_partidas.sql`). El libro
está en `admin.html#materiales` y en «Archivos». No está en la tienda, por lo
mismo que «Rompe el estancamiento»; y el correo a la casa lo nombra desde el
slug sin tocar la Edge Function.

## El curso y el libro «Una clase al día»

Se publicó primero como «Las mil y una lecciones de ajedrez», el título del
libro original, y el dueño pidió **un nombre propio de la Academia, sin el del
autor, que invite a estudiar**: «Una clase al día» (360 clases, un año con una
por día). El nombre, las descripciones, la tienda y la portada de los tomos
hablan del hábito; **el crédito no se quitó**: el autor y el libro original
siguen al pie del temario público y de las lecciones, en «Sobre este libro», en la última página y el pie de cada tomo, y en
los datos del PDF (`verificar-mil-lecciones-pdf.py` lo exige). Publicar el
texto de alguien con permiso no es hacerlo pasar por propio. Los programas
siguen llamándose `mil-lecciones` porque leen ese libro.

Las 360 clases que el MI Ángel Martín escribió para la escuela EDAMI entre 2000
y 2007, reunidas en «Las Mil y una Lecciones de Ajedrez» (EDAMI, 2011; un PDF
de 2170 páginas). **El dueño tiene permiso para publicarlas**, así que aquí sí
va el texto del autor y sus partidas, a diferencia de «Rompe el estancamiento»
o «Mide tu fuerza», que tomaron solo la idea. El crédito va en la portada, en
cada tomo y al pie de la página del curso. Lo único cambiado del texto: el
vocabulario de España que choca en Costa Rica («ordenador» → «computadora»), y
el enroque escrito con letra O, como en el resto del sitio.

Son un curso (nivel Avanzado, 360 lecciones en doce bloques por tema) y un
libro en doce tomos, uno por bloque, con su versión accesible.

### De dónde sale cada cosa

Todo lo hace `herramientas/mil-lecciones/` (su `LEEME.md` dice el orden) desde
el PDF original, que **no está en el repositorio**. Lo que sale son los datos
del curso, y esos sí son la única copia: el libro se arma de ellos, no del PDF.

- **El texto del PDF viene revuelto.** `pdftotext` mezcla las dos columnas y
  los recuadros. PyMuPDF da cada bloque con su lugar en la página; ordenado por
  columna y altura queda en orden de lectura, con una marca donde va cada
  diagrama.
- **Las partidas no se copian: se juegan.** El texto mezcla la línea principal,
  las variantes entre corchetes —que a veces el original abre y no cierra— y
  jugadas citadas en la prosa («se había jugado 9.0-0-0 d6 10.Dg3…», sin
  corchetes). El lector busca la lectura que junta más jugadas de la línea
  principal **y llega al resultado**: una variante que se cuela se atasca
  antes del «1-0». Cada jugada pasa por python-chess; la que no es legal no
  entra. Así salieron 1989 partidas (146 857 jugadas) y el 96 % llega a su
  resultado; las demás se cortan donde el texto deja de dar jugadas legales.
- **Los diagramas son imágenes, y se reconocen.** Los que caen dentro de una
  partida ya leída dicen qué posición muestran: con 1700 de ellos se aprendió
  cómo se ve cada pieza (99,7 % de casillas bien). Una partida que empieza en un
  diagrama (un final desde la jugada 28) o un ejercicio **solo se acepta si sus
  jugadas son legales desde la posición reconocida**: un error del
  reconocedor casi siempre deja alguna jugada imposible.
- **Los momentos para adivinar los eligió el autor y los confirmó Stockfish.**
  Son las jugadas con «!» de la línea principal que Stockfish 16 deja a 0,3
  peones de la mejor o menos (4999); las que empatan con ella valen como
  alternativa. La pista no se inventa: dice qué pieza mueve y si captura o da
  jaque.
- **Los ejercicios**: las clases a partir de la 250 traen tres de táctica y un
  «Repaso y práctica», con la solución en la clase siguiente. Quedaron 411 de
  510: el de táctica tiene que ganar (+1,5 o más según Stockfish) y su solución
  no puede quedar a más de medio peón de la mejor jugada. Los que no cumplían
  —el diagrama mal reconocido, o una solución que el motor refuta— no se
  muestran.
- **Los bloques salen del título de cada clase** (`temas.py`): el libro las
  ordena por fecha, y el curso por tema. Dentro de cada bloque van en el orden
  del libro, y cada lección dice de qué clase viene.

### Un curso que no cabe en un archivo

`js/curso-partidas.js` bajaba un solo JSON con todas las partidas del curso.
Este pesa 29 MB. Ahora `cursos/protegido/data/una-clase-al-dia.json` es un
índice de 76 KB con `trozos` —de qué archivo sale cada partida o ejercicio— y
el visor baja `data/una-clase-al-dia/lNNN.json` recién cuando se abre esa
lección (`cargarTrozos`). Los cursos de un solo archivo siguen igual: sin
`trozos`, no cambia nada. El worker protege esa carpeta como el resto de
`protegido/data/`: su expresión ya toma el primer nombre después de `data/`
como el curso.

La página protegida (las 360 lecciones con su texto) pesa 2,4 MB, 440 KB
comprimida: es la que monta `curso-academia.js` de una vez.

### El libro, en doce tomos

`herramientas/mil-lecciones-pdf.js` arma `cursos/recursos/una-clase-al-dia/tomo-NN.pdf`
y `tomo-NN-accesible.html`: un tomo por bloque, porque un solo PDF pasaría de
2000 páginas y el tomo es lo que se lleva a la clase. Van en `cursos/recursos/`
y no en `material/` **a propósito**: son el material del curso, y los baja quien
tiene el curso; en `material/` solo los bajaría la persona con quien
administración compartió el libro. Cada lección enlaza su tomo y su lección en
el accesible (`#leccion-N`).

- Antes de imprimir, cada partida se vuelve a jugar entera con chess.js y cada
  FEN guardada tiene que ser la que sale (sin la casilla al paso: python-chess
  solo la escribe si la captura es posible).
- Los diagramas se dibujan de nuevo con `lib/tablero-svg.js` **en las mismas
  jugadas donde el libro original ponía los suyos**.
- Se cierra como los demás libros (tapa, marca de agua en cada página, PDF
  protegido que deja imprimir); el autor del archivo es el MI Ángel Martín.

Lo comprueban `verificar-mil-lecciones.js` (sin navegador: las 1989 partidas se
juegan enteras, cada momento clave y cada ejercicio, que la página monte
exactamente lo que hay en los datos y que cada tomo tenga sus lecciones) y
`verificar-mil-lecciones-pdf.py` (protección, autor, permiso, marca de agua en
todas las páginas y todas las lecciones de cada tomo).

### Los diagramas de la teoría (24/11/2026)

`armar.py` solo guardaba los diagramas que caen **dentro de una partida o un
ejercicio**: ahí la posición sale de las jugadas. Los de la prosa («la
estructura del diagrama siguiente:», «la posición del diagrama corresponde a
una partida Martín – García Palermo…») se perdían al partir el texto en
párrafos, y diecisiete lecciones hablaban de un diagrama que no estaba, para
todos y no solo en Modo Adaptado. No daba ningún error: el texto se leía bien
hasta los dos puntos.

- Se recuperaron del PDF con la misma canalización (`extraer.py`,
  `detectar_todos.py`, `procesar.py`, `etiquetar.py`, `reconocer.py`: 1696
  diagramas etiquetados y 99,7 % de casillas bien, como la primera vez) y
  **cada FEN se comparó a ojo con su imagen**. La de la lección 204 el
  reconocedor la leyó mal (confianza 0,5, la rejilla corrida) y se copió de
  la imagen ampliada.
- Son veinte, y los pone `herramientas/mil-lecciones/diagramas_teoria.py`
  como items `{"tipo": "diagrama", "fen", "pie", "libro"}` de la lección
  (`libro` es la imagen del PDF de la que salió). Es idempotente y, con
  `ext/reconocidos.json` como segundo argumento, comprueba que cada FEN sea la
  que se reconoció. **Las que son de partida se comprueban con sus jugadas**:
  la de Martín – García Palermo con el 17.Ah6!! gxh6 del texto, la de
  Rubinstein con sus diez jugadas de rey y la de la lección 213 jugando desde
  el principio las doce jugadas que da el texto.
- **Las estructuras van tal cual el libro**: solo los peones (a veces con los
  reyes), y el pie lo dice («Solo los peones, como en el libro»). No son
  posiciones legales y no se les inventan piezas; `sesion.js` ya explica por
  qué una así no se puede llevar al tablero de la clase
  (`motivoPosicionInvalida`).
- En la página son un diagrama fijo (`.cp-static` con su `data-fen-actual`),
  dibujado con el mismo `lib/tablero-svg.js` de los tomos: lo cuenta en
  palabras `js/curso-adaptado.js` en Modo Adaptado y tiene su botón «Al
  tablero de la clase». En el tomo es una figura más, y en el accesible su
  posición contada pieza por pieza.
- En la lección 155 (clase 14) la teoría que nombra sus dos diagramas se le
  había colado a «Qué verás en esta clase» (`separar()` sigue en ese modo
  hasta el primer item que no es texto): volvió al cuerpo de la lección.
- `verificar-mil-lecciones.js` exige que **toda lección cuyo texto dice
  «diagrama» traiga uno**, salvo las cuatro en que el diagrama nombrado es el
  de una partida (`DIAGRAMA_EN_PARTIDA`: 246, 260, 296 y 351), que cada
  diagrama tenga una FEN válida y pie, que la página monte exactamente los de
  los datos y que «Qué verás» no hable de ningún diagrama.

Queda aparte, y no es de diagramas: unas cuantas partidas de fragmento que el
lector no logró jugar quedaron como texto suelto («Aquí se realiza la otra
ruptura. 18.d5!…» en la lección 152, los dos Andersson – Hübner de la 351),
sin su posición.

### Dónde quedó dado de alta

En el catálogo (Avanzado, después de «Rompe el estancamiento», con su
diagrama: el 13.Axe5! de Browne – Quinteros), entre «Rompe el estancamiento» y
«Cálculo y Visualización» en la navegación entre cursos, en «Mis cursos», en el
material de la clase en vivo, en exámenes por curso, en el plan de
entrenamiento del área de estrategia, en «Archivos» y en
`interno.curso_lecciones` para su certificado
(`20261007110911_curso_mil_y_una_lecciones.sql` y
`20261007114143_curso_las_mil_y_una_lecciones_slug.sql`).

- **El slug sigue al nombre**: `una-clase-al-dia` (antes
  `mil-y-una-lecciones` y `las-mil-y-una-lecciones-de-ajedrez`, con una
  migración `update … set slug` cada vez, que `verificar-certificados.js` lee).
  El correo a la casa (`informes-encargados`) nombra desde el slug un curso que
  no está en su `TITULOS_CURSOS`, y desde este saldría «Una clase al dia», sin
  tilde: por eso va en la tabla y la función se volvió a desplegar
  (`verificar-tiempo-secciones.js` lo atrapa).
- **En la tienda vale ₡36.000**: el precio de doce materiales (sus doce
  bloques) con el descuento del paquete. Ver «Un material con su propio
  precio: «Una clase al día»» en `cobros-acceso-y-tienda.md`.

## Los materiales de clase

`admin.html#materiales` («Materiales de clases») junta los materiales para dar
clase —hoy, «Ponte a prueba», los diez volúmenes del banco de ejercicios «Mide
tu fuerza», los libros «Rompe el estancamiento», «Ganar con poco», «Cambiar o no cambiar» e «Ideas que ganan partidas», los cuentos de Peonita, «Coachess en resumen» y los
Programas de Estudio de Ajedrez de 1.° a 11.° (ver «Los programas de estudio de
Ajedrez»)— y dice **con quién se comparte cada uno**: una
persona, una academia entera o todos los profesores. Lo pinta
`js/admin-materiales.js`; lo prueba `verificar-admin.js`.

### Quién lo ve lo decide la base

- `material_compartido` guarda con quién: una fila por persona, academia o
  «todos los profesores» (una sola de las tres, por `check`), con índices
  únicos parciales para no repetir. Solo la lee administración y no tiene
  política de escritura: la escribe `material_compartir()`, que exige
  `soy_admin()`. Reparte accesos, así que lleva `interno.auditar` y va en
  `VIGILADAS` de `verificar-auditoria.js`.
- `interno.material_compartido_conmigo(producto)` contesta por quien llama:
  la persona, un miembro de la academia o quien la supervisa, o un profesor
  si se compartió con todos.
- `puede_bajar()` —la que pregunta el worker para `material/<producto>/`— lo
  suma. Así el PDF, la versión accesible y el banco quedan detrás del mismo
  candado. El worker guarda la respuesta 5 minutos: dejar de compartir tarda
  eso en cerrarse del todo.
- Compartir con una academia incluye a sus alumnos (pueden bajar el libro y
  hacerlo en papel); con «todos los profesores», no.

### Las pruebas como cuestionario, en tres versiones

`herramientas/libro-examen-cuestionarios.js` arma, para cada una de las seis
pruebas, tres versiones (A, B y C) de 20 preguntas: las 30 posiciones se
reparten en tres tandas de 10 que **no se repiten**, cada una con la misma
mezcla de dificultad, y cada posición trae sus dos preguntas (cuánto ganan y
cuál es la jugada). Las opciones de la jugada se barajan distinto en cada
versión. Así un grupo no recibe el mismo examen que otro.

Son cuestionarios **listos** (sin dueño) con `material = 'ponte-a-prueba'`. La
política de `cuestionarios` deja leer un listo con material solo a quien
`puede_bajar()` ese material; los listos de siempre (`material` nulo) siguen
igual. El SQL actualiza por título y no borra, para no dejar colgadas las
tareas que apuntan a una versión; y la semilla de los listos de la Academia
(`cuestionarios-listos.js`) borra solo `where listo and material is null`.

### Las versiones en papel

`herramientas/libro-examen-versiones-pdf.js` pone las mismas 18 versiones en
papel, en `material/ponte-a-prueba/versiones/`:

- un cuadernillo por versión para el ALUMNO (`prueba-<p>-version-<x>.pdf`):
  las 10 posiciones con sus dos preguntas, los datos de quien la rinde y la
  hoja de respuestas. Sin soluciones: se reparte;
- `claves-de-correccion.pdf` para el PROFE: la respuesta y los puntos de cada
  opción de las 18 versiones, una por página para imprimir solo la que se va
  a usar, con la línea de la solución y su tabla de puntos a fuerza;
- `ponte-a-prueba-versiones-accesible.html`, lo mismo sin imágenes.

Las versiones salen de `cuestionarios()` de `libro-examen-cuestionarios.js`,
con las opciones en el MISMO orden que el cuestionario de la plataforma: una
clave sirve para el papel y para la pantalla, y un grupo puede hacer la A en
papel mientras otro hace la B en la plataforma. Los puntos de cada opción se
buscan en el banco por el texto de la opción, no por su lugar. La tabla de
fuerza es la del libro (`lib/libro-examen-comun.js`, que comparten los dos
PDF), pero de a 200 puntos: con diez posiciones no se puede prometer más.

Los cuadernillos no tienen tapa, así que la marca de agua va en todas las
páginas (`unir(null, …)` en `lib/pdf-armar.js`), y el logo crema va en su
recuadro azul: sobre el blanco del papel casi no se veía. En
`admin.html#materiales` cada versión tiene su «🖨️ PDF», y las claves y la
versión accesible van junto al libro. Lo revisa `verificar-libro-examen.js`
(que cada prueba tenga tres versiones de 10 sin repetir, que la buena sea la
solución y valga 5, y que estén los 19 PDF).

### Cada alumno, su orden

En `cuestionario-tarea.html` las preguntas y las opciones se ven en un orden
propio de cada alumno —y otro cada vez que lo vuelve a contestar—, sacado de
una semilla (renglón, alumno, intento). Así no se pasan las respuestas por letra
y repetirlo para practicar no es repetir de memoria. La base no se entera: se
manda cada respuesta con el número ORIGINAL de la opción, en el orden
original, y se califica igual que siempre. No se barajan las opciones de dos
(«Verdadero / Falso») ni las que dicen «todas», «ninguna», «ambas» o
«anterior», ni el orden de las preguntas si alguna habla de la «anterior»: ahí
el lugar es parte de la pregunta. Lo prueba `verificar-cuestionario-tarea.js`
(«Cada alumno, su orden»), contestando por el texto de la opción.

### Cómo se aplicó

La sesión que lo armó no podía escribir en la base, así que la migración y la
semilla se aplicaron en el editor SQL, en una transacción, anotando la
migración en `supabase_migrations.schema_migrations` con el mismo texto del
archivo: así el punto de restauración coincide igual que si la hubiera
aplicado el CLI.

## La ficha Asesores

`admin.html#asesores` (grupo Contenido) junta todo el curso «Formación Ajedrez»
—el taller para asesores regionales del MEP— para prepararlo **sesión por
sesión**. Lo pinta `js/admin-asesores.js`.

- **Las sesiones** salen de `cursos/recursos/formacion-ajedrez/sesiones.json`,
  que arma `herramientas/curso-generar-formacion.py` con el curso: título,
  resumen, archivos (la misma lista que los botones de la página del curso,
  `archivos_de()`: se escribe una vez) y su presentación para la clase en vivo
  si la tiene. `verificar-formacion.js` falla si no está al día.
- **El estado** («En preparación» / «Lista») y una nota por sesión viven en
  `preparacion_sesiones` (clave curso + sesión). Es cosa de administración: la
  RLS solo deja leer y escribir a `soy_admin()`, y quién y cuándo lo pone un
  trigger, no la pantalla. La página pinta lo que devuelve la base.
- **El diagnóstico del curso** (`diagnostico-asesores.html`) va en la última
  columna de la tabla del grupo, «Diag.», con la última vez de cada uno y las
  clases que le conviene repasar; arriba, dónde falla más el grupo. Lo corrige
  y lo guarda la base (ver «El diagnóstico del curso, junto al reloj» en
  `clase-en-vivo.md`).
- **La presentación** se mira ahí mismo con `VistaPrevia` (las imágenes de
  `presentaciones/clase-NN/`).
- **El cuestionario al estilo Kahoot** de cada sesión: la fuente es
  `herramientas/cursos/formacion-ajedrez-kahoot.json` (correcta aparte y tres
  distractores, sin publicar: `.assetsignore`), y
  `herramientas/formacion-cuestionarios.js` reparte el lugar de la correcta
  parejo entre A, B, C y D y escribe el SQL. Son cuestionarios **listos** con
  `material = 'formacion-ajedrez'`, que se llaman «Formación Ajedrez · Sesión
  N: …» (así los encuentra la ficha). `verificar-formacion.js` los pasa por el
  armador y comprueba sus posiciones con chess.js.
  **No tienen nivel**, y la clase en vivo y `cuestionarios.html` agrupaban los
  listos solo por nivel: no salían en ningún grupo, aunque la base sí se los
  daba. Ahora van en su propio grupo, «Listos · Asesores» en la clase y
  «⚖️ Asesores» en Cuestionarios (`CQ_MATERIALES` en
  `js/cuestionario-editor.js`: un material nuevo con cuestionarios sin nivel
  es una línea más ahí). Lo prueban `verificar-clase-cuestionario.js` y
  `verificar-cuestionarios-pagina.js`.
  Hay **uno por sesión, de la 1 a la 7** (153 preguntas; la 3 junta las dos que eran la 3 y la 4). Salen de lo que
  enseña cada sesión —su quiz, sus casos y sus temas, con el artículo en
  `fuente`— y las reglas, del banco ya revisado de `js/arbitraje-items.js`:
  ninguna se inventa. El de la Sesión 7 es un repaso para el torneo real
  (ritmo 10 + 5, supervisión, desempates del día) y **no repite** ninguna
  pregunta de la prueba final teórica, que se toma esa misma mañana. Los
  distractores tientan (el ritmo justo en el límite, el castigo del otro
  ritmo, el orden cambiado) y se cuidó que la correcta **no sea siempre la
  opción más larga**: en un Kahoot eso se aprende rápido y se contesta sin
  leer.
- **Las tareas de nivel inicial** van en el mismo archivo, en `tareas` (hoy de
  la Sesión 1 a la 5: 14, 12, 12, 12 y 12 preguntas; las de la 3, 4 y 5, de
  solo texto, se mandaron el 16/11/2026 a los 30 asesores con fecha límite el
  1 de diciembre): más simples que el Kahoot,
  para mandar a la casa a quien recién empieza con el reglamento, y **ninguna
  repite una pregunta del Kahoot** (`verificar-formacion.js` lo revisa). Se
  llaman «Formación Ajedrez · Tarea inicial de la Sesión N: …», y la ficha las
  encuentra por ese título junto al Kahoot de su sesión, con su «📨 Mandarlo
  como tarea» (el Kahoot se busca por «· Sesión N:», que no la confunde).
  Traen posiciones: las que son un final de partida se comprueban como las del
  Kahoot (mate, jaque —la correcta empieza con «Jaque:»—, ahogado, tablas en el
  acto); las que no, con su campo `comprobar`, que no va a la base: `legal` e
  `ilegal` (jugadas que se pueden o no hacer, como el enroque por una casilla
  atacada o la captura al paso), `sin_jugadas` (una pieza que no puede moverse:
  el caballo clavado de pieza tocada) y `solo_rey` (el bando al que solo le
  queda el rey, para la bandera que cae). Todas, del lado que juega y sin
  jaque.
- **El grupo**: una tabla con cada asesor (las cuentas temporales abiertas del
  taller), la última vez que entró, sus clases en la plataforma y la nota de
  la primera vez en el cuestionario de cada sesión, con cuántas veces lo hizo.
  Arriba dice cuántos ya entraron y cuántos nunca; «Nunca entró» va escrito,
  no solo en rojo. La arma la base, `asesores_tablero(p_detalle)`
  (`SECURITY INVOKER`): las cuentas se hacen allá y no en el navegador, porque
  el registro de actividad crece y PostgREST corta a ~1000 filas. «La última
  vez» es la página o la clase más reciente que abrió: el último inicio de
  sesión vive en `auth.users`, que no se le abre a nadie. No dice cuántos días
  le quedan a cada cuenta: lo pidió así el dueño. Comprobado impersonando
  roles: administración ve los 30; un asesor, solo su fila; `anon` no puede
  llamarla.
  Después de las sesiones (S1 a S7, el Kahoot de cada una) van **las tareas
  iniciales** (T1, T2…, solo las sesiones que la tienen), con la nota de la
  primera vez que la contestó, y arriba cuántos la contestaron. No hace falta
  nada en la base: `asesores_tablero()` ya junta los intentos por
  cuestionario, y el de una tarea guarda el id de su cuestionario; antes la
  nota existía y no se pintaba.
  Al final van **las grabaciones** (▶ I, ▶ II…, en orden de la sesión): cuánto
  vio cada uno de cada una aquí en la plataforma, sin contar lo que repitió ni
  lo que adelantó, en porcentaje y en tiempo («50 %» y debajo «1 h 36 min»;
  «No la vio» escrito), y arriba cuántos empezaron a ver cada una. Lo arma
  `asesores_grabaciones(p_detalle)`; si falla, la tabla sale sin esas
  columnas. Cómo se mide, en «Cuánto vio cada uno» de `paneles.md`.
- **Practicar entre sesión y sesión**: cada sesión con cuestionario trae
  «📨 Mandarlo como tarea a las N personas del taller», que abre Tareas con
  ese cuestionario en el renglón y los asesores ya marcados
  (`tareas.html?material=cuestionario&recorte=<id>&temporales=<detalle>`).
  Lo contestan en su casa, sin reloj, con la nota de la primera vez (ver «El
  cuestionario como tarea»). Los asesores no tienen profe asignado: son
  cuentas temporales, y la tarea la manda quien administra, que la RLS de
  `tareas` ya deja mandar a cualquier alumno. Quiénes son lo lee la base de
  `cuentas_temporales` (solo las de ese taller que siguen abiertas: una
  cuenta cerrada no podría entrar a hacerla); en la dirección viaja solo el
  nombre del taller. Con dos talleres abiertos a la vez sale un botón por
  taller, con su nombre.
- **Con quién se comparte** es el mismo bloque de «Materiales de clases»
  (`AdminMateriales.montarCompartir`) con el producto `formacion-ajedrez`. A
  quien se lo compartes le aparecen los cuestionarios del curso y, en el panel
  «📊 Presentación» de la clase en vivo, las presentaciones del curso: el panel
  pregunta `puede_bajar(curso, false)`, que dice que sí a administración, a quien
  lo compró y a quien se lo compartieron.

- **Las prácticas, en la clase en vivo**: en «Preguntar», «📝 Prácticas de
  Formación Ajedrez» manda a los alumnos las láminas de los ejercicios de una
  sesión (sin las de respuestas), y cada uno las pasa a su ritmo y marca las que
  terminó, y contesta (opciones, texto o la planilla de un dictado); el profe ve
  quién va por dónde y qué contestó cada uno (ver «Las prácticas de Formación
  Ajedrez en la clase» en `clase-en-vivo.md`). La lista sale de las mismas
  presentaciones (`herramientas/formacion-practicas.js`); la Sesión 1 tiene la
  suya (`presentaciones/practica-01/`, dibujada con `formacion-laminas.js`).

- **Los ejercicios de un tema**: una sesión puede traer, además de su
  presentación, presentaciones cortas de ejercicios (`presentaciones/ejercicio-*/`,
  con `"sesion": N` en su `diapositivas.json`), que `sesiones.json` lista en
  `ejercicios` y la ficha ofrece con «🧩». Hoy, el del tablero mal colocado en
  la Sesión 1 (ver «El ejercicio del tablero mal colocado» en
  `clase-en-vivo.md`).

El curso en sí **no** se esconde: se vende en la tienda y el proyecto Campeones
Colegiales usa dos de sus lecciones. Lo que se reparte es el kit del taller
(las presentaciones para la clase y los cuestionarios). Los archivos de
`cursos/recursos/formacion-ajedrez/` los sigue sirviendo el worker a quien
tiene acceso a la Academia, así que a los alumnos de la clase les llegan las
diapositivas que el profe muestra.

### El fondo para grabar el curso con OBS

Para grabar las clases de Formación Ajedrez (la pantalla de la clase, como en
los videos de YouTube del curso) sin que el video flote sobre negro,
`node herramientas/obs-fondo.js` dibuja en `img/obs/` un fondo de 1920 × 1080
con la paleta del sitio y la marca de Ajedrez Integral (la copia única de
`herramientas/lib/marca-agua.js`, en blanco):

- `formacion-ajedrez-fondo.png` va como la capa de abajo en OBS, y la pantalla
  encima, en el recuadro: **X = 200, Y = 136, 1520 × 855** (16:9 exacto).
- `formacion-ajedrez-marco.png` es opcional y va arriba de todo: la misma
  imagen con el recuadro transparente, que le redondea las esquinas al video y
  tapa el borde si no calza al píxel.

Se dibuja con un script y no a mano por lo mismo que `og-imagen.js`: si cambia
la paleta o el recuadro (`RECUADRO`), se vuelve a correr y sale igual.

**A las grabaciones que ya se subieron sin él** (las sesiones 1, 2 y 3) se lo
pone `node herramientas/video-con-fondo.js <grabación> [salida.mp4]`, en la
computadora del dueño: desde el contenedor no se llega a YouTube (ni bajar ni
subir) y los originales de Teams pesan varios GB. Solo pide ffmpeg.

- **El video es la entrada principal y el marco va encima**: el marco ya es el
  fondo entero con el recuadro transparente. Con las imágenes en bucle como
  entrada principal (fondo, video, marco), ffmpeg no escribía ni un cuadro.
- **La duración no cambia, a propósito**, y el script la compara al terminar.
  Los capítulos (`herramientas/datos/formacion-grabaciones.json`) son segundos
  del video, y lo que vio cada asesor (`grabaciones_vistas`) se guarda por
  clase (horario + fecha), no por id de video: con la misma duración siguen
  valiendo los dos. Probado con un video 16:9 con audio y uno 4:3 sin audio:
  la misma duración al milésimo, los mismos cuadros por segundo, y el 4:3 con
  franjas del azul del recuadro, no negras.
- **Para cambiar el video de una sesión**: YouTube no deja reemplazar el
  archivo de un video, así que el nuevo se sube aparte («No listado», con
  «Permitir inserción») y se pone con `grabacion_clase_poner()` con el enlace
  nuevo. Esa función hace `on conflict … do update` y no borra la fila, así
  que lo visto se conserva; **nunca mandar antes el enlace vacío**: eso borra
  la grabación y, en cascada, lo que vio cada uno. Después se cambia el
  `youtube_id` en `formacion-grabaciones.json` y se corre
  `node herramientas/formacion-grabaciones.js`. El video viejo se puede dejar
  como privado.

## La sección Archivos

`admin.html#archivos` junta **todos** los PDF, Word, Excel, presentaciones,
versiones accesibles e imágenes del sitio para que quien administra los abra o
los baje sin ir curso por curso. Va **una ficha por tipo** (pestañas PDF, Word,
Excel, Presentaciones, Versiones accesibles e Imágenes, con cuántos hay en cada
una; se pasa de una a otra también con las flechas del teclado).

Cada ficha es un **explorador**: a la izquierda las carpetas, agrupadas (los
libros, uno por carpeta; los cursos por nivel, en el orden del catálogo; lo
suelto al final), cada una con cuántos archivos trae; a la derecha lo de la
carpeta elegida, lección por lección, con «Bajar los N» de la carpeta. Primero
era una sola lista larguísima con todos los cursos plegados uno debajo de otro:
para llegar a una lección había que bajar, abrir y volver a bajar. En el
celular las carpetas son un selector. El buscador busca en **toda la ficha**
(no solo en la carpeta elegida) y muestra lo que coincide carpeta por carpeta;
elegir una carpeta lo limpia.

Los PDF (hoy 433) van en tres grupos: **Libros y material**
(`material/<carpeta>/`, un bloque por libro con el nombre de `LIBROS`), **Cursos** (`cursos/recursos/<curso>/`, por nivel y en
el orden del catálogo, cada curso plegado y adentro lección por lección con su
material de estudio y sus ejercicios) y **Otros PDF del sitio** (lo que queda
fuera, como `instrucciones-adaptadas.pdf`). Hay un buscador sin tildes, un
filtro por tipo y «Bajar los N» por grupo y por curso: baja uno detrás de otro,
porque el sitio no tiene con qué armar un .zip y la CSP no deja traer una
librería para eso. Con más de 40 se avisa antes, porque el navegador pregunta
si deja bajar varios.

Las presentaciones (`.pptx`, `.ppt`, `.odp`; hoy 203, una por lección) se
ordenan igual que los PDF —por nivel, curso y lección, leídas de la misma
página del curso— y solo se bajan.

Las versiones accesibles (`*-accesible.html`: el mismo material en una página
sin imágenes, para lector de pantalla; hoy 192) también se ordenan como los
PDF. Fuera de los cursos, su nombre sale del `<title>` de la página, sin el
«— versión accesible» final (en su ficha todas lo son). Llevan «Abrir» como
los PDF, y en la vista previa se ven en un marco con `sandbox` sin
`allow-scripts`: no traen programas y para leerlas no hacen falta.

Las imágenes (`.png`, `.jpg`, `.gif`, `.webp`, `.avif`, `.svg`, `.ico`; hoy
615) van por carpeta, en dos grupos: los ejercicios de Entrenamiento por nivel
y lo del sitio (portadas de los cursos, capturas de la guía, logos, íconos de
la app, ejemplos del formulario de los JDN). Cada fila lleva su miniatura
(`loading="lazy"`: se pide recién cuando se ve; `alt=""` porque el nombre ya
está escrito al lado), y la vista previa la muestra entera sobre un damero,
para que un logo blanco o transparente se note. Lo que `.assetsignore` deja
fuera del despliegue (como `img/redes`) no se ofrece: el generador lee ese
archivo y salta sus rutas sin comodines, porque un enlace a algo que no se
publica da 404.

Los Word (`.docx`, `.doc`, `.odt`) y los Excel (`.xlsx`, `.xlsm`, `.xls`,
`.ods`) son pocos y sueltos: van por carpeta, con el nombre de `CARPETAS` en el
generador, y solo se bajan (el navegador no los abre). Hoy hay dos Word (los
consentimientos de los JDN 2027) y **un solo Excel guardado**: el simulador
de logística de la Sesión 5 de Formación Ajedrez, que arma
`herramientas/formacion-simulador-logistica.py`. Los demás Excel de la
plataforma (el mes de cada profesor en Supervisión, los reportes) se arman en
el navegador con los datos del momento, así que no son archivos del sitio. Sin
ningún Excel, la ficha lo dice en vez de quedar vacía.

### La vista previa

Cada archivo trae **«👁 Vista previa»**: una ventana encima de la página
(`<dialog>` con `showModal()`, que encierra el foco; Esc la cierra y el foco
vuelve al botón), con «Anterior» y «Siguiente» para recorrer la carpeta (o lo
encontrado) sin cerrarla. La pinta `js/vista-previa.js`:

- **PDF**: el visor del navegador en un marco. Es del mismo sitio, así que
  `frame-src 'self'` y `X-Frame-Options: SAMEORIGIN` lo dejan; se probó en
  Chrome con las cabeceras de `_headers` puestas (también `object-src 'none'`)
  y el visor se muestra.
- **Presentación, Word y Excel**: son un `.zip` con XML adentro, y no se
  pueden mandar a un visor de afuera (Office en línea pide una dirección
  pública, y estos archivos están detrás del candado del worker). Se abren en
  el navegador mismo: un lector de `.zip` de cincuenta líneas con
  `DecompressionStream("deflate-raw")` —sin librerías: la CSP no deja traerlas— y
  `DOMParser` para el XML. La presentación se arma **diapositiva por
  diapositiva**, con su fondo, cada texto e imagen en su lugar y tamaño (las
  medidas en EMU pasadas a porcentajes, la letra en `cqw` para que escale con
  la lámina); el Word, con su texto, negritas, tablas e imágenes; el Excel, hoja
  por hoja (las primeras 300 filas). Lo viejo (`.ppt`, `.doc`, `.xls`) se dice y
  se ofrece bajar.
- Todo texto del archivo entra por `textContent`, y las imágenes van como
  `blob:` (que `img-src` permite) y se sueltan al cerrar.

- **La lista no se escribe a mano.** La arma `herramientas/archivos-catalogo.js`
  leyendo el disco y la deja en `data/archivos.json`; la pantalla
  (`js/admin-archivos.js`) solo la pinta. Un archivo nuevo entra **solo** al
  volver a correr el generador, y si nadie lo corre,
  `verificar-archivos-catalogo.js` falla en el CI y dice cuál falta: así se
  cumple «los nuevos aparecen solos» sin depender de que alguien se acuerde.
  El peso (`kb`) no se compara, porque volver a generar un archivo lo mueve
  unos bytes y no por eso la lista queda mal. Un tipo nuevo de archivo es una
  línea más en `TIPOS` y su ficha.
- **El nombre de cada lección sale de la página del curso**
  (`cursos/protegido/<curso>.html`): cada lección abre con un
  `<summary class="cursor-pointer…">`, y los PDF que enlaza hasta la siguiente
  son suyos. No se agrupa por el número del archivo porque no siempre coincide
  (en «El mapa de los finales» el examen de diagnóstico es `01-…-material` y
  `00-…-ejercicios`). Lo que la página no enlaza va en «Otros archivos del
  curso»; nunca se pierde.
- Los libros de `material/`, los PDF sueltos y los Word y Excel toman su nombre
  de `TITULOS` en el generador, y una serie (las 18 versiones de «Ponte a
  prueba») de un patrón en `PATRONES`. Uno nuevo sin entrada aparece igual, con el
  nombre del archivo, sin tildes: conviene sumarle su título ahí.
- Bajar no pasa por esta pantalla: `cursos/recursos/` y `material/` los sirve el
  worker, que deja pasar a quien administra; `documentos/` es público. Por eso esta lista puede ser un
  archivo público: dice qué existe, no da acceso.
- Lo comprueba `verificar-admin.js` (están todos, cada tipo en su ficha y en su
  lugar, buscar y filtrar esconden de verdad, «Bajar los N» baja N, las
  flechas pasan de ficha) y `verificar-archivos-catalogo.js` (la lista al día
  con el disco).

## Los programas de estudio de Ajedrez

Once programas de estudio, uno por año escolar (1.° a 11.°), con la estructura
de los programas del MEP —presentación, fundamentación, enfoque, habilidades del
marco de «Educar para una nueva ciudadanía», ejes transversales, perfil de
salida, orientaciones metodológicas y de evaluación, malla curricular con
aprendizajes esperados, indicadores y niveles de desempeño, proyectos,
instrumentos, glosario y referencias— y el planeamiento de las **200 lecciones**
de cada año (40 semanas de 5 lecciones de 40 minutos), cada una con los cuatro
momentos de la mediación (focalización, exploración, contrastación y
aplicación), su evaluación y sus materiales. Son 89 documentos de Word: por año,
el programa en dos partes y el planeamiento en un documento por unidad, más el
«Alcance y secuencia» de la serie. Autor: Oscar Angulo Cubero.

- **Se bajan desde `admin.html#materiales`**, como un material más
  (`producto: "programas-de-estudio"` en `js/admin-materiales.js`): el .zip con
  todos, el «Alcance y secuencia» y un desplegable por año con sus ocho
  documentos. Viven en `material/programas-de-estudio/`, detrás del candado del
  worker: los baja administración y a quien se le comparta desde esa misma
  ficha. **No se venden**: no están en `js/tienda-catalogo.js`.
- **No se editan a mano.** El contenido está en
  `herramientas/programas-estudio/datos/grado-N.json`; `generar.py` arma los
  .docx, el .zip y `js/programas-estudio-lista.js` (la lista que pinta el
  panel). `datos/GUIA.md` dice cómo se escribe un año (tuteo, nada de rayas
  largas ni frases de relleno, ninguna posición con resultado inventado: las
  partidas y ejercicios citados salen de los manuales de referencia, resumidos
  en `datos/fuentes.md`), y `datos/secuencia.md` qué va en cada año. Al tocar un
  JSON: `python3 herramientas/programas-estudio/generar.py`,
  `node herramientas/archivos-catalogo.js` y el verificador.
- **La marca de agua va en el encabezado**, detrás del texto (el logo de
  `marca.png`, tenue), así sale en todas las páginas; el autor va en la portada,
  en el pie y en los datos del archivo, y `docbase.limpiar_metadatos()` borra los
  rastros de la librería que arma el Word.
- **El calendario es por semana y día, no por fecha**: el del MEP para 2027 no
  estaba publicado (se iba a recortar). La fecha queda en blanco en cada lección
  y unas diez lecciones por año van marcadas como «flexibles» (refuerzo o
  ampliación), las primeras que se saltan si el año trae menos días lectivos.
- La carpeta del generador va en `.assetsignore`: los JSON son el contenido
  entero, y no deben quedar publicados al lado del candado.
- `verificar-programas-estudio.py` revisa los once JSON (`datos/validar.py`: 200
  lecciones, unidades sin huecos, sin voseo ni rayas), que la lista del panel y
  los archivos coincidan, que cada .docx tenga marca de agua y autor y ningún
  rastro de la herramienta, que la carpeta esté bajo el candado y fuera de la
  tienda. `verificar-admin.js` mira la ficha en el panel.


## La historia del ajedrez

Pedido del dueño el 21/11/2026: el contenido de la carpeta de Drive «Mis
geniales predecesores» (los cuatro tomos de Kasparov en PDF) hecho fácil de
leer, en orden, resumido, para aprender la historia del ajedrez y **con las
partidas tal como vienen en el libro**; que se llame «La historia del
ajedrez», que el profe Oscar lo tenga con la opción de compartirlo a sus
alumnos y que esté también en administración.

`historia-ajedrez.html` (Academia, con sesión) lo pinta `js/historia-ajedrez.js`:
la línea de los once campeones, el índice, una introducción (de dónde viene el
juego) y los cuatro tomos en quince capítulos —uno por campeón o figura, en el
orden del libro—, cada uno con su resumen corto, «Para recordar» y «Las
partidas del capítulo», agrupadas por las secciones del libro. Cada partida se
pasa en el tablero de `js/visor-linea.js` (botones, teclado, lector de pantalla
y escribiendo). En la computadora el tablero queda fijo al costado; en el
celular se pone debajo de la partida elegida.

### De dónde sale cada cosa

- **Los PDF son escaneos** (no traen texto). En el disco G: de la Biblioteca
  están los mismos cuatro tomos en PGN, de la edición de Everyman («My Great
  Predecessors», parte 1 a 4). De ahí salen las partidas.
- **Solo los hechos, nunca el texto de Kasparov**: de cada partida se toman los
  jugadores, el lugar, el año, el resultado y la línea principal. Los
  comentarios y las variantes son su obra y se tiran. Los PGN no van al
  repositorio por lo mismo.
- **Solo las partidas numeradas**, con su número del libro (489: 148 + 149 +
  85 + 107). Lo que el libro trae sin número son fragmentos de teoría o de
  análisis. 45 empiezan a mitad de partida desde la posición del libro (FEN), y
  la página lo dice.
- **El texto es un resumen propio** (`herramientas/historia-ajedrez/textos.js`):
  hechos de la historia (quién, cuándo, qué ganó) en frases cortas, tuteo, sin
  traducir a Kasparov. Los títulos de las secciones van en español y los
  lugares también (tabla `LUGARES`).

### Cómo se regenera

```
node herramientas/historia-ajedrez/generar.js <carpeta con mgp1.pgn … mgp4.pgn>
```

Escribe `material/historia-del-ajedrez/historia.json`. **Se detiene** si una
jugada no es legal con chess.js, si la numeración salta, si falta el texto de
un capítulo o la traducción de una sección. Después: `node
herramientas/sello-estampar.js` y `verificar-historia-ajedrez.js`.

### Quién la ve lo decide la base

- El contenido está en `material/historia-del-ajedrez/`, detrás del candado del
  worker: `puede_bajar('historia-del-ajedrez')`. La página lo pide con el
  token de la sesión (como `clase-presentacion.js`); sin permiso el worker
  contesta 403 y la página dice que se abre cuando el profe la comparte.
- Se comparte con la tabla de siempre, `material_compartido` (con su
  auditoría). La migración `20261122043644_historia_del_ajedrez.sql` se la da
  a la cuenta «Profe Oscar» y crea `material_compartir_alumno()`: un
  profesor se la pasa a **sus** alumnos solo si él la puede bajar y es su
  profesor (`soy_profesor_de`), y solo este material —los libros de
  Materiales de clase los sigue repartiendo administración—. Un profesor solo
  quita lo que dio él. `material_mis_alumnos()` le dice a cuáles de sus
  alumnos ya se les compartió, sin abrirle la tabla.
- La tarjeta «📜 La historia del ajedrez» aparece en «Aprender» (panel del
  alumno, docente y adaptado) solo si `puede_bajar()` contesta que sí;
  mirando el panel de otra persona, si a ESA persona se le compartió.
- Administración la tiene en `admin.html#materiales`, donde la comparte con
  una persona, una academia o todos los profesores como cualquier material.

Lo revisa `verificar-historia-ajedrez.js` (el contenido entero con chess.js,
que no haya texto en inglés, la migración y las puertas).
