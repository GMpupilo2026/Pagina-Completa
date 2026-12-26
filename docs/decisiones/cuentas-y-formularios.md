# Cuentas, altas y formularios

Notas de diseño para Claude, sacadas del CLAUDE.md de la raíz: coordinación, formularios de inscripción, el alumno sin correo y la invitación.
El índice de todos los temas y las reglas que valen para todo el sitio
están en `CLAUDE.md`.

## Coordinación: el rol nuevo y los formularios de inscripción

**Coordinar es una marca encima de "profesor", no un tercer valor de `role`**, y
eso es a propósito: hay 23 comprobaciones de `role === "profesor"` en el
navegador y 13 en la base, y con un tercer valor olvidar una sola le quitaría en
silencio un permiso de profesor a quien coordina — sin dar error, simplemente no
le aparece el botón. Con `profiles.es_coordinador` encima del rol, "todos los
permisos de profesor" queda garantizado por construcción. Es el mismo camino que
ya seguía `is_admin`.

- Un CHECK impide que la marca vaya sola: `not es_coordinador or role =
  'profesor'`.
- La pone y la quita `public.marcar_coordinador()`, que exige `is_admin`. Nadie
  se la puede dar a sí mismo: el trigger de identidad revierte `es_coordinador`
  igual que `role`, `email` e `is_admin`.
- **Ese mismo trigger le dio el tropiezo de siempre**: también deshacía el
  cambio legítimo de quien administra, y *sin ruido* — el UPDATE "funcionaba" y
  el trigger revertía el valor después, así que la función devolvía "listo" con
  la marca en `false`. Es literalmente el fallo que ya había tenido el contador
  de invitaciones. Se arregló igual, con la marca local
  `ajedrez.nombrando_coordinador` que el trigger respeta **solo** para esa
  columna — **y además la función vuelve a leer la fila y falla si no quedó**,
  para que no pueda mentir otra vez.
- `public.soy_coordinador()` (`es_coordinador or is_admin`) es lo que preguntan
  las políticas nuevas para saber QUIÉN entra. **Sobre quién lo dice
  `bajo_mi_coordinacion()`** — ver «Coordinar es un alcance, no una llave
  maestra»: coordinar dejó de abrir la Academia entera.

### Los formularios

`formularios.html` (armador, solo para quien coordina) y `formulario.html?f=…`
(el enlace público que se comparte). Es lo que `inscripcion.html` hace hoy
escrito a mano para un solo torneo, pero generado: el formulario es **datos**
—el campo `campos` de la tabla—, así que armar el siguiente no es copiar 400
líneas de HTML.

- Dos tablas: `formularios` (slug, título, equipo, `campos`, abierto, cierre) y
  `formulario_respuestas`. Cada quien maneja los suyos (`creado_por`); quien
  administra, todos.
- **El enlace da acceso al formulario, nunca a las respuestas.** El público no
  toca las tablas: lee con `public.formulario_publico(slug)` —que solo devuelve
  los abiertos, y ni quién lo creó ni cuándo— y escribe con
  `public.responder_formulario()`, las dos `SECURITY DEFINER`. Mismo patrón que
  `registrar_arbitraje_publico()`.
- **`responder_formulario()` recorre los campos del formulario, no lo que le
  mandaron**: una clave inventada no se guarda (está comprobado: un
  `"es_admin": true` de regalo se descarta), un obligatorio que falte se dice
  con su nombre, y hay techos de tamaño.
- **A `anon` se le quitaron los permisos de tabla** sobre `formularios`,
  `formulario_respuestas` y `profile_teachers`. Supabase se los da por omisión a
  todo lo nuevo de `public` y confía en la RLS; acá la RLS lo paraba igual, pero
  de mala manera —sus políticas llaman a `my_profile()`, que `anon` no puede
  ejecutar, así que leer daba un error de permisos en vez de "0 filas"—. Como el
  público no tiene nada que hacer en esas tablas, se le quita de raíz: una
  puerta menos que dependa de que la política esté bien escrita.
- **El `id` de cada pregunta se calcula una sola vez, al crearla**, y después no
  se mueve: es la clave con la que queda guardada cada respuesta, así que
  corregirle una tilde a la etiqueta no puede cambiarlo.
- El CSV sale con **punto y coma y BOM**: es lo que Excel en español abre de un
  doble clic. Con coma, Excel mete la fila entera en la columna A.
- `formulario.html` lleva `noindex`: es el formulario de una actividad puntual,
  con su enlace propio.
- **El enlace que copia el armador se arma desde la CARPETA de la página, no
  cortándole el `.html` al final.** Cloudflare sirve la misma página en dos
  direcciones —`/formularios` y `/formularios.html`—, así que con el corte, a
  quien la abría sin la extensión el botón le copiaba
  `/formulariosformulario.html?f=…`: los dos nombres pegados, o sea un 404. Y no
  daba ningún error en el armador — el enlace se copiaba igual y la página que
  no era la veía quien lo recibía, que es el único que no puede arreglarlo.
- **Al tocar esto, correr `node herramientas/verificar-formularios.js`** (con el
  sitio en localhost:8777 y playwright). Comprueba en un navegador de verdad qué
  manda el armador a guardar, qué enlace copia **con `.html` y sin él**, que
  compartir un formulario mande lo correcto (ver abajo), qué manda el
  formulario público al contestar y el alta de abajo — qué dedujo de cada
  etiqueta, qué sale puesto en el diálogo y qué cuerpo se manda de verdad.

### Cerrar un formulario (03/12/2026)

Pedido del dueño: «poder cerrar el formulario para que ya las personas no se
puedan inscribir y que se den cuenta, como que ya se venció el plazo».

Cerrar ya se podía —la casilla «Recibiendo inscripciones» (`abierto`) y la
fecha de cierre (`cierra_el`), que `responder_formulario()` respeta—, pero
**quien abría el enlace de un formulario cerrado veía «Este formulario no
está recibiendo respuestas… o el enlace no es el correcto»**: el mismo cartel
que un enlace mal copiado. `formulario_publico()` no devuelve los cerrados, y
la página no tenía cómo distinguir.

- **`public.formulario_cerrado(slug)`** (`SECURITY DEFINER`, para `anon`)
  devuelve una fila **solo si el formulario existe y está cerrado**, con lo
  justo para avisar: título, equipo, fecha, `motivo` (`'fecha'` si venció,
  `'cerrado'` si lo cerró quien organiza), la nota y la marca de la academia.
  Ni las preguntas ni quién lo creó: el enlace de uno cerrado no enseña más que
  el de uno abierto. La regla de «cerrado» es la negación exacta de la de
  `formulario_publico()`, así que un slug cae siempre en una de las dos (o en
  ninguna, si no existe).
- `formulario.html` pide `formulario_publico()`; si no trae nada, pregunta a
  `formulario_cerrado()` y pinta la tarjeta «🔒 Las inscripciones ya cerraron»
  con «El plazo para inscribirse venció el 4 de octubre de 2026» (en hora de
  Costa Rica) o «Quien organiza cerró el formulario». Solo si tampoco existe
  cerrado sale el «no está». **Si lo cierran mientras alguien lo llena**, al
  mandar `responder_formulario()` rechaza y la página muestra la misma tarjeta,
  no solo un error rojo.
- **`formularios.mensaje_cierre`**: una nota opcional para quien llegue tarde
  («Si quedan cupos, escríbenos al WhatsApp»), hasta 600 caracteres (CHECK en
  la base). Va por `textContent`.
- En la lista del armador, **«Cerrar inscripciones» / «Reabrir inscripciones»
  de un toque**, con confirmación. La insignia dice «abierto», «cerrado» o
  «venció el 3 oct». **Reabrir uno que cerró su FECHA le quita también la
  fecha**: con solo `abierto = true` seguiría cerrado para todo el mundo y el
  botón «funcionaría» sin cambiar nada.
- **El coordinador con quien se compartió también puede cerrar y reabrir**
  (pedido del mismo día, con la captura de la cuenta «Campeones», que lleva el
  torneo que armó administración y no veía el botón). Compartir sigue sin dar
  «editar» —las preguntas, el título y borrar son de quien lo creó—, así que no
  se abrió la política de UPDATE (dejaría cambiar cualquier columna): el botón
  llama a **`public.formulario_fijar_abierto(formulario, abierto)`**, que
  valida (administración, quien lo creó o con quien se compartió, siempre con
  la función «formularios»), toca solo `abierto` y, al reabrir uno vencido,
  `cierra_el`, y vuelve a leer la fila. Comprobado impersonando en SQL: la
  cuenta compartida cierra; otro coordinador de la misma academia y un alumno
  reciben «No puedes abrir ni cerrar este formulario». La lista sabe que se lo
  compartieron porque trae `formulario_compartidos(coordinador_id)`: la RLS le
  deja ver a cada quien su propia fila.
- `verificar-formularios.js` lo comprueba: qué manda cerrar y reabrir (y a qué
  formulario), que el compartido tenga «Cerrar» pero no «Editar» ni «Borrar»,
  que se guarde la nota, y las tres pantallas públicas (venció, lo
  cerraron, no existe) midiendo `checkVisibility()`.

### «Sí o no» son dos botones, Sí y No (01/12/2026)

Era UNA casilla «Sí»: sin marcar contaba como «sin contestar» (`vacio()`
trataba `false` como vacío), así que en una pregunta obligatoria nadie podía
contestar que no. Ahora son dos radios en un `fieldset`; sin elegir es `null`,
«No» es `false` y se manda (la base ya aceptaba el booleano).

### Las respuestas en cuatro pestañas, con gráficos (01/12/2026)

Como en Google Forms: arriba el total y las pestañas **Resumen** (gráficos),
**Por pregunta**, **Individual** (una respuesta entera, con anterior y
siguiente) y **Tabla** (la de siempre). El buscador vale para las cuatro;
se pinta solo la pestaña abierta, y la elegida se recuerda en
`localStorage`. Los gráficos los arma `js/formulario-resumen.js`:

- Se grafican «Una opción», «Sí o no» y «Varias opciones», y un texto corto
  solo si las respuestas se repiten (≤ 12 distintas y alguna dicha dos veces),
  agrupando sin tildes ni mayúsculas: así no salen nombres, cédulas ni placas.
- Las de una respuesta van en **pastel** con leyenda; **«Varias opciones» va
  en barras**, porque ahí una persona cuenta en varias y un pastel diría que
  suman el todo. Más de ocho porciones: las siete mayores y «Otras (n)»;
  nunca un noveno color.
- Los ocho colores (`--serie-1…8` en `css/styles.css`) pasaron el validador
  de paletas (daltonismo ΔE ≥ 8 entre vecinos), los claros contra blanco y
  los oscuros contra brand-900. Cuatro claros quedan bajo 3:1 contra el
  blanco: por eso cada porción lleva en la leyenda nombre, cuántos y
  porcentaje escritos. El porcentaje es sobre quienes contestaron esa
  pregunta.
- **Una de «Varias opciones» donde nadie marcó más de una va en pastel**:
  el formulario de la actividad presencial tenía sus preguntas de sí o no
  armadas así (Sí y No como varias opciones) y salían en barras. Si alguien
  marcó dos, siguen las barras.
- **El porcentaje va escrito dentro de cada porción del 15 % o más**, como el
  «92 %» de Google Forms. Es texto grande en negrita (~19 px), así que pide
  3:1; la tinta (blanco u oscura) se elige midiendo contra el color real de
  la porción, y si ninguna llega se queda sin rótulo (el dato está en la
  leyenda). Las porciones más chicas no lo llevan: el número no cabe.
- **«Copiar gráfico»** en cada tarjeta, como en Google Forms: dibuja la
  tarjeta en un `<canvas>` (a dos por uno, 1440 px de ancho) con los colores
  leídos de la tarjeta tal como se ve, le pone la marca de agua con
  `TablaImagen.marcar()` y copia el PNG al portapapeles. Si el navegador no
  deja copiar imágenes, se baja como `grafico-<pregunta>.png`. La promesa
  del PNG va directo al `ClipboardItem`: Safari exige pedir la copia dentro
  del mismo clic.

### Un pedido de comida se lee por persona (21/12/2026)

En la tabla, el pedido de alimentación del Metropolitano salía con tres
personas y cinco días en una sola celda: no se entendía. El dueño pidió la
lista «separado de todos». Si el formulario tiene `desayunos_detalle`,
`almuerzos_detalle` y `cenas_detalle`, las respuestas abren en una pestaña
más, **«Por persona»** (`js/formulario-comidas.js`): una ficha por persona en
orden alfabético, con una fila por día y una columna por comida, sus alergias
y quién pide; y abajo, cuántos platos de cada uno por día.

- **Se arma leyendo los renglones ya guardados** («Ana — sáb 26: …; dom 27:
  …»), sin cambiar lo que se guarda. Si cambia esa forma en
  `js/metropolitano-pedido-comida.js`, se cambia también acá. Un renglón que no
  calza no se bota: sale tal cual en la ficha.
- El buscador, que deja pedidos enteros, acá se afina a la persona.
- «Bajar la lista por persona» da un CSV con una fila por persona y día.
- La pestaña no se recuerda en `localStorage`: en los demás no existe.
- En cualquier formulario, las listas de un párrafo salen en pantalla una
  debajo de la otra, no pegadas con comas (el CSV de siempre no cambió).

### Archivos adjuntos: se suben, se ven y se descargan

Los formularios que arma la coordinación (`formulario.html`) reciben archivos
—la foto de la cédula, el carné del colegio, un comprobante en PDF—. El del
torneo en línea (`inscripcion.html`) también los recibía, **y se le quitó**:
no hacían falta (ver «El torneo en línea» abajo). Hasta 5 por
pregunta: foto, PDF, Word o Excel, de 10 MB como máximo. Lo difícil no es el
`<input type="file">`, es que quien sube **no tiene cuenta** y lo que sube son
documentos de menores.

**`js/adjuntos.js` es la única copia** de cómo se elige, se prepara, se sube y
se enseña un archivo, y lo usan las pantallas que reciben (`formulario.html`) y
las dos que muestran (`formularios.html`, `inscripciones.html`). Escrito cuatro
veces, una aceptaría un `.docx` que la otra no sabe enseñar.

- **La ruta es `<carpeta>/<id al azar>/<nombre-saneado>.<ext>`**: el nombre
  original viaja DENTRO de la ruta, así que no hay que guardarlo aparte y quien
  descarga recibe «Comprobante-SINPE.pdf» y no un uuid.
- **La foto se achica en el navegador** (1600 px, JPEG): la del celular pesa
  4-8 MB, y así sale en un formato que abre cualquiera. Un documento va tal cual.
- **Se sube al ENVIAR**, no al elegirlo —un archivo descartado no queda subido
  por nada— y la ruta se recuerda, así reintentar un envío que falló (una cédula
  ya inscrita, por ejemplo) no lo vuelve a subir.
- **Un formato que no se recibe se dice ANTES**, con el nombre del archivo. El
  bucket lo rechazaría igual, pero con un error en inglés que nadie entiende.
- **Se enseñan como `blob:`**, que es lo que la CSP ya deja pintar: una URL de
  Supabase en un `<img>` la bloquearía `img-src`. Cada archivo trae «Abrir» y
  «⬇ Descargar», y el nombre de descarga dice **de quién es** (el alumno, la
  pregunta y el nombre original). Uno que no se pudo bajar **lo dice**.
- En el CSV se **cuentan** («2 archivos adjuntos»), no se pega la ruta.

### La prueba de nivel inicial de un formulario

Para un curso que no sabe si arranca desde cero: el tipo de pregunta «¿Sabe
jugar ajedrez? (con prueba)» (`nivel_ajedrez`) y la plantilla «Inscripción a
un curso (¿sabe jugar?)» de `formularios.html`. Todo vive en
`js/prueba-nivel-inicial.js`, que usan el armador y `formulario.html`.

- **Primero se pregunta qué sabe**, en cuatro respuestas (nunca jugó / conoce
  las piezas / sabe mover / juega partidas). Solo a quien dice que sabe mover
  se le abre la prueba: **siete preguntas de reglas, cada una con su tablero**
  (la posición inicial, el caballo, el peón, quién captura, el jaque, el
  enroque y el mate). Opción múltiple: se contesta con el teclado, y los
  tableros son los de `js/tablero-pregunta.js` en modo «mirar», que se
  recorren con las flechas.
- **Se guarda UNA línea de texto**, que empieza por la recomendación:
  «Empezar desde lo básico», «Sabe mover, pero conviene repasar las reglas»
  (4 o 5 de 7) o «Puede empezar con base» (6 o 7), con lo que dijo y los temas
  que falló. Así se lee en la tabla de respuestas y en el CSV sin tocar nada
  de allá, y `responder_formulario()` la acepta como cualquier texto (no hizo
  falta migración: la base no restringe los tipos de pregunta).
- **Se califica en el navegador, a propósito.** Es para acomodar a la persona
  en el curso, no un examen: quien la falsea solo se manda a un grupo que no
  es el suyo. Si algún día decide algo que importe, la calificación se muda a
  la base.
- **La prueba se contesta entera**: una pregunta en blanco contaría como
  fallada y mandaría a lo básico a quien solo se la saltó, así que no deja
  mandar y lleva el foco a la que falta.
- A quien contesta se le dice cómo le fue **sin las respuestas buenas**: el
  enlace es el mismo para todos.
- **Ninguna posición se puso a ojo**: `verificar-prueba-nivel-inicial.js`
  comprueba con chess.js que la opción buena es la única buena de cada
  pregunta (el enroque: que no es legal, que no es por jaque ni por piezas en
  medio, y que sin el alfil que ataca f1 sí lo sería). Rompiéndolo a propósito
  —marcar otra opción como buena, abrirle una salida al rey del mate— salta.

#### Los formularios de la coordinación (proyecto de la Academia)

Tipos de pregunta «Imagen (foto)» y «Archivo (PDF, Word, Excel o foto)».

- **El bucket `formulario-adjuntos` es PRIVADO**, con tope y tipos puestos en
  el propio bucket. Una URL pública sería repartir la cédula de un niño a
  cualquiera que tenga el enlace.
- **Subir (anon) lo decide `formulario_acepta_adjuntos(carpeta)`**, `SECURITY
  DEFINER`: solo dentro de la carpeta `<id del formulario>/` de uno **abierto
  que tenga una pregunta de adjunto**. `anon` no tiene permiso de tabla sobre
  `formularios` (se le quitó a propósito), así que la política no puede
  consultarla directo: por eso la función. Sin select para `anon`: sube y no ve
  nada, ni lo suyo.
- **Leer lo decide la RLS de `formularios`**: quien ve el formulario, que es
  exactamente quien ve sus respuestas. Comprobado impersonando: un alumno ve
  **0** archivos, el dueño los ve. Se bajan con `storage.download()`.
- **`formulario_publico()` devuelve el `id`**: es el nombre de la carpeta.
- **`responder_formulario()` valida cada ruta**: de la carpeta de ESE
  formulario, con la forma que arma la página, con una extensión que la pregunta
  admita (una de imagen no acepta un PDF) y que **exista** en Storage. Sin eso
  una respuesta podría apuntar al archivo de otro formulario —y quien coordina
  ese otro vería una cédula ajena en sus respuestas—.
- **Borrar un formulario borra antes sus archivos**, sacando las rutas de sus
  respuestas: después, la política de Storage ya no encuentra de quién eran.

#### El torneo en línea (proyecto «Base de Colegios»)

**`inscripcion.html` ya no pide adjuntos**: se quitó el campo, `js/adjuntos.js`
y la subida, porque para inscribirse no hacía falta ningún documento. Lo de
abajo sigue en pie para las inscripciones viejas que sí los traen:
`inscripciones.html` los enseña igual, y `smart-function` sigue aceptando un
`adjuntos` que no llega (es opcional). `verificar-inscripcion-adjuntos.js`
comprueba ahora lo contrario: que no haya campo de archivo, que no se suba nada
a Storage y que a la función no viaje `adjuntos`.

- **El bucket `inscripcion-adjuntos` es PRIVADO** y `anon` solo puede escribir
  en `pendientes/`, **sin ninguna política de lectura**: el formulario es
  público y su clave está en el HTML.
- **A `smart-function` viajan solo las rutas**, y ella —ya pasado Turnstile—
  comprueba la forma de cada una y que el archivo **exista** antes de guardarlas
  en `inscripciones.adjuntos` (jsonb).
- **Los ve `inscripciones-torneo`**, que después de preguntarle a la Academia si
  quien mira coordina, **firma cada ruta por una hora** y las devuelve en
  `firmas`. La página las baja con `fetch` —`connect-src` ya incluye ese
  proyecto— y las pinta como `blob:`. Si una firma no llega, ese archivo dice
  «No se pudo abrir» y la lista sale igual.
- **Las dos funciones viven ahora en el repositorio**, en
  `supabase/functions-colegios/`: antes existían solo desplegadas.
- El CSS de `inscripcion.html` se compila aparte. Mientras tuvo el selector,
  `css-construir.js` leía también `js/adjuntos.js` para esa hoja; si algún día
  vuelve, esa línea vuelve con él, o el selector sale sin forma y sin error.

**Al tocar `js/adjuntos.js` o cualquiera de estas pantallas, correr**
`node herramientas/verificar-formularios.js`, `node
herramientas/verificar-admin.js` y `node
herramientas/verificar-inscripcion-adjuntos.js` (con el sitio en
localhost:8777 y playwright). Los dos primeros comprueban qué se sube y adónde (la carpeta, el
nombre, el tipo, sin `upsert`), que viajen **exactamente** las rutas que se
subieron, que un `.exe` no se suba, que reintentar no suba dos veces, y del
otro lado que la foto **se vea de verdad** (`naturalWidth`), el nombre de
descarga, y que uno que no se pudo bajar lo diga.

### Elegir un plan pide sesión, la de quien pidió entrar

A quien se le rechaza la solicitud de la Academia gratuita (`unirse.html` →
`solicitudes.html`) le llega un correo con `elegir-plan.html?s=<id>` para
escoger un plan pago. Hasta `elegir_plan_con_sesion` bastaba el enlace; ahora,
por decisión del dueño del sitio, **elegir va con la cuenta** —elegir un plan es
contratar— y **ver los planes es público**.

- **La base lo exige.** `solicitud_para_elegir_plan()` y `elegir_plan()` ya no
  las puede llamar `anon`, y las dos comparan **el correo de la solicitud con
  el de la cuenta** (`auth.users.email`, sin distinguir mayúsculas). Solo
  exigir sesión dejaba que cualquiera con el enlace eligiera por otra persona.
  Con otra cuenta, la solicitud no aparece: la página no dice de quién es un
  enlace. Comprobado impersonando `anon`, otra cuenta y la dueña, en una
  transacción que se deshizo: `42501`, 0 filas y «Inicia sesión con la
  cuenta…», y la dueña elige una vez (la segunda se rechaza).
- **Sin sesión la página enseña los planes**, los mismos tres con sus precios,
  sin botón de elegir ni casilla de términos, y dos salidas: «Inicia sesión para
  elegir tu plan» (solo si vino con el enlace) y WhatsApp. **Sin el enlace del
  correo** también los enseña, así la página sirve para mostrarlos.
- **El login solo sabe volver a un `.html` sin parámetros**, así que la
  solicitud se guarda en la pestaña (`sessionStorage`,
  `elegir_plan_solicitud`) antes de ir y se recupera al volver; se borra al
  elegir.
- **Quien no tiene cuenta** —la mayoría de los rechazados— sigue por WhatsApp:
  la página lo dice y lo ofrece. El correo del rechazo (`sendInvitacionPlan`
  en `admin-manage-users`) dice los mismos dos caminos: con cuenta, iniciar
  sesión con la de ese correo y elegir; sin cuenta, WhatsApp. **No lleva
  precios**: los tenía escritos a mano y se habían quedado viejos (el acceso a
  la plataforma decía ₡6.900); los dice la página, que los saca de
  `js/precios-acceso.js`. El nombre de quien pidió entrar va escapado en los
  dos correos del archivo: lo escribió esa persona en `unirse.html`.
- `verificar-legal.js` lo prueba en el navegador: sin sesión se ven los tres
  planes sin botones, con login y WhatsApp, y no se llama a la base; con sesión
  y de vuelta del login (la solicitud en la pestaña, no en la dirección), se
  elige como antes, con la solicitud correcta.

### Los envíos sin cuenta pasan por un freno

Cuatro funciones las puede llamar cualquiera con la clave pública del HTML, y
cada llamada es una fila nueva: `responder_formulario` (`formulario.html`),
`registrar_arbitraje_publico` (`nivel-de-arbitraje.html`), `responder_encuesta_curso`
(`encuesta-curso.html`) y
`solicitar_academia` (`unirse.html`). Hasta la migración
`freno_envios_publicos` nada paraba a un script: podía llenar miles de
respuestas o solicitudes en un minuto, y no daba ningún error, simplemente
aparecían.

- **El freno va en la base**, en `interno.frenar_envio_publico(tipo, ámbito,
  correo)`, porque la página se salta desde la consola. Las tres la llaman
  **después de validar y antes del insert**: una respuesta que rebota por un
  campo vacío no gasta cupo. Devuelve NULL si pasa (y lo anota en
  `interno.envios_publicos`) o el mensaje que ve quien envía. `anon` y
  `authenticated` no pueden llamarla ni leer la tabla (comprobado
  impersonando `anon`).
- **Tres topes**, contados en la última hora salvo donde se dice:

  | Envío | Por IP | Por correo | Total |
  |---|---|---|---|
  | Formulario | 40 | — | 300 por formulario |
  | Arbitraje | 40 | 10 | 200 |
  | Solicitud de academia | 5 | 3 por día | 30 |
  | Encuesta anónima de un curso | 40 | — | 300 por encuesta |
  | Quiniela de una sala de torneo | 40 | 5 por día | 500 por sala |
  | Ficha de los JDN 2027 (`jdn_frenar`, sobre el de formularios) | 15 (y los 40 de formularios) | 8 por día | 60 |

  **El de IP es generoso a propósito**: un colegio entero sale a internet por
  UNA IP, y una clase haciendo el examen de arbitraje o una reunión de padres
  llenando la inscripción son muchos envíos legítimos seguidos. El pico real,
  al ponerlo, era 12 respuestas en una hora en un mismo formulario. El total
  del formulario es **por formulario**: uno inundado no frena a los demás.
- **La IP sale de `request.headers`** (`cf-connecting-ip`, `x-real-ip` o el
  primero de `x-forwarded-for`). **Si no llega ninguna, no se cuenta por IP**:
  juntar a todo el mundo en un cupo de «desconocida» frenaría a las personas.
  Los otros dos topes siguen valiendo. El primero de `x-forwarded-for` lo
  puede inventar quien llama; por eso el tope total existe.
- Las filas de más de dos días se borran en cada envío: ya no cuentan para
  ningún tope.
- **Turnstile no está**, y no por olvido: comprobar el token exige su clave
  secreta en el servidor. La tiene el proyecto de Colegios (`smart-function`),
  no el de la Academia; ponerlo en el HTML sin comprobarlo en el servidor no
  frena a nadie. Si algún día se agrega, va en una Edge Function que valide el
  token y llame a estas funciones, con `TURNSTILE_SECRET_KEY` cargada en el
  proyecto de la Academia.

**Al volver a crear cualquiera de las tres, correr**
`node herramientas/verificar-envios-publicos.js` (sin red ni base: lee
`supabase/migraciones/`). Mira la última migración que define cada una y
comprueba que llame al freno antes del insert y haga caso de lo que devuelve.
Se pierde callado: basta con copiar la versión vieja de la función.

### El lector de planilla tiene tope diario

`ocr-scoresheet` le manda cada foto a Google Vision, y cada foto se paga. La
podía usar cualquier cuenta con sesión sin ningún límite: un script con la
sesión de un alumno gastaba lo que quisiera. Desde `20261001143746`, antes de
llamar a Google la función gasta un uso de `public.lector_planilla_gastar()`,
que cuenta en `interno.lector_planilla_uso` por persona y por día de Costa
Rica:

- **30 fotos por persona al día.** Una planilla es una foto: alcanza para pasar
  en limpio una ronda entera de un torneo. Quien administra no tiene tope
  personal.
- **500 en total al día**, para quien administra también: es el techo si
  alguien reparte el gasto entre muchas cuentas.
- **El tope por persona lo garantiza el upsert, no un `if`**: solo suma si
  todavía no llegó, así que dos fotos mandadas a la vez no se cuelan. El total
  es un techo blando (se mira antes de sumar); para lo que cuida, alcanza.
- Se llama con el token de quien sube la foto (pasa por PostgREST y por la
  verificación en dos pasos). **Si la base no contesta, la foto no se manda**:
  sin cuenta no hay tope, y aquí lo que se pierde es dinero, no material.
- Comprobado impersonando roles en SQL: el uso 31 de un alumno se frena con
  el mensaje, quien administra pasa de 30, el techo total frena a todos y
  `anon` no tiene `execute`.
- **Para un torneo grande, desde `20261119061009`** (lo pidió el dueño el
  18/11, para la Eliminatoria Cantonal JDN del CCDRPZ, con las fotos leídas
  por varios árbitros con «📷 Planilla» de Pareo): el techo total sube a
  **2000** al día (unos 3 dólares de Google Vision), y quien tiene la
  licencia de Pareo Integral o de la Mesa del árbitro llega a **250** por
  día; las demás cuentas siguen en 30. Lo decide `tengo_herramienta()`, que
  ya sabe de licencias dadas por un organizador, vencidas y anuladas: si al
  organizador se le apaga la suya, sus árbitros vuelven a 30. Comprobado
  impersonando roles (19/11, en una transacción que se deshizo): una cuenta
  común con 30 usos se frena en la 31; una con licencia de Pareo pasa de 30 y
  se frena en la 251.

La subida de la foto vive en `js/planilla-ocr.js` (`leerFoto`), una sola
copia para el Lector de planilla, «Anota tu partida» de «Tus propios errores»
(ver «Mis partidas de torneo» en entrenamiento.md), el Centroamericano y
Pareo Integral: todos gastan del mismo tope. El Lector de planilla y «Anota tu
partida» arman la partida con `js/planilla-reconstruir.js` (ver «El Lector de
planilla lee por columnas» en juegos-y-torneos.md).

Para cambiar los topes, una migración nueva que vuelva a crear la función con
otros números. `node herramientas/verificar-lector-planilla.js` (sin red ni
base) comprueba que la Edge Function gaste el uso antes de llamar a Google y
que la última versión de la función siga contando con el upsert.

### Compartir un formulario con otro coordinador

Un formulario ya lo veía quien lo coordinaba (`bajo_mi_coordinacion(creado_por)`,
ver «Coordinar es un alcance, no una llave maestra»), pero eso deja un hueco:
`bajo_mi_coordinacion()` nunca es cierto para la cuenta master, porque
administrar no es "estar bajo" ningún coordinador. Un formulario que arma quien
administra queda invisible para todo el equipo de coordinación, sin que nada lo
avise — y aunque lo hubiera armado otra coordinadora, no había forma de dárselo
a UNA colega puntual, solo a quien ya la coordinaba a ella.

La salida es la misma que ya se usó para los planes de clase: el dueño elige,
uno por uno, con qué coordinador comparte el formulario. **Sigue siendo DE
quien lo armó** — compartirlo da ver el formulario, leer sus respuestas y dar
de alta las cuentas desde ellas (es lo mismo que ya hace `inscribir-alumno`:
lee la respuesta con el JWT de quien llama, así que a quien se le comparte
puede usar "Crear cuenta" igual que el dueño), pero **no** editarlo ni
borrarlo, y tampoco borrar sus respuestas — eso sigue siendo del dueño o de
quien administra.

- `public.formulario_compartidos (formulario_id, coordinador_id)` es la tabla
  puente, igual que `plan_compartidos`. **No hay política de update**: una fila
  de "compartido" se pone o se quita.
- **Las dos preguntas de siempre van en funciones `SECURITY DEFINER`**
  (`soy_dueno_del_formulario()`, `formulario_compartido_conmigo()`), por lo de
  siempre: la política de `formularios` mira `formulario_compartidos` y la de
  `formulario_compartidos` mira `formularios` — una RLS llamando a la otra es
  recursión infinita.
- **Solo se puede compartir con alguien que YA coordina** (`es_coordinador_de()`
  exige `es_coordinador` o `is_admin` en la cuenta destino): sin eso nada
  impediría poner ahí el id de un profesor cualquiera o de un alumno, y
  `formulario_respuestas` trae cédulas y fechas de nacimiento de menores.
- **`coordinadores_disponibles()`** es la que llena el selector, con nombre —
  hace falta una función porque la RLS de `profiles` no le deja a un
  coordinador ver a sus colegas (solo a sus alumnos y a sí mismo), igual que
  `equipo_docente()` para los planes.
- **Las cuatro funciones nacen con EXECUTE de PUBLIC**, como toda función
  nueva de Postgres, y revocarlo solo de `anon` no alcanza: `anon` lo hereda
  igual de PUBLIC si no se le revoca a PUBLIC directamente. Comprobado con
  datos reales antes de escribir la migración de cierre: `bajo_mi_coordinacion()`
  y `equipo_docente()` —que solo revocan de `anon`— siguen dando
  `has_function_privilege('anon', …) = true` hoy; `soy_coordinador()` —que
  revoca de `public, anon`— da `false`. Las cuatro funciones nuevas se
  revocaron de PUBLIC y se les volvió a dar el execute a `authenticated`, que
  es quien de verdad las necesita para las políticas de RLS.
- **En `formularios.html`, "Compartir con otro coordinador" solo aparece en un
  formulario propio y YA GUARDADO** (uno nuevo todavía no tiene id con qué
  compartir): la sección vive dentro del editor y se destapa en `abrirEditor()`
  solo cuando `esDueno(form)`. El selector **excluye a quien ya lo tiene**, la
  misma regla que "O con quien elijas" de los planes.
- Comprobado impersonando cuentas reales en SQL, revertido: antes de
  compartir, otra coordinadora no lo ve (0 filas); al compartirlo, la cuenta
  elegida lo ve y puede leer sus respuestas, pero un intento de editarlo,
  borrarlo o volver a compartirlo con un tercero queda rechazado; una TERCERA
  coordinadora, sin compartir, sigue sin verlo.

### De la respuesta a la cuenta, en un botón

Cada respuesta tiene su botón **"Crear cuenta"**: crea la cuenta del alumno con
su invitación por correo, lo deja asignado a quien aprieta el botón, le pone el
equipo del formulario y **apunta a la persona encargada con su correo**, que es
lo que después usa "📧 Informes a la casa" de `informes.html`. Antes eso era
copiar cuatro datos a mano de una pantalla a otra, dos veces por alumno.

- **Es UNA Edge Function (`inscribir-alumno`), no dos llamadas del navegador.**
  Invitar al alumno y apuntar a su encargado son un solo acto: "dar de alta a
  esta familia". Partido en dos, si la segunda mitad falla queda un alumno con
  cuenta y sin encargado, y eso **no da ningún error** — simplemente nunca le
  llega el informe a la casa y nadie se entera hasta que alguien pregunta.
- **Se puede apretar dos veces sin romper nada.** Si ya hay cuenta con ese
  correo se reusa y **no se gasta otra invitación del cupo**; la asignación de
  profesor y la persona encargada son upsert (`profile_teachers` y el
  `UNIQUE (student_id, email)` de `encargados`). Así un doble clic, o reintentar
  después de un fallo a mitad de camino, termina el alta en vez de enredarla.
- **La marca de "ya se creó" vive en la base**, en la propia respuesta
  (`cuenta_id`, `cuenta_creada_at`, `cuenta_creada_por`), no en una variable de
  la pantalla: al volver mañana, la fila muestra ✅ en vez de ofrecer una
  segunda invitación al mismo correo. Se escribe **al final**, cuando todo lo
  demás salió bien. No confundir `cuenta_id` con `alumno_id`, que ya existía y
  es otra cosa: quién *contestó* el formulario (casi siempre nulo, porque el
  formulario es público).
  `formulario_respuestas` **sigue sin política de update**: una respuesta
  enviada no se toca desde el navegador, así que esas tres columnas solo las
  escribe la función con la service role.
- **La marca se comprueba**: si el `update` final de la respuesta falla, la
  función lo dice (500 con el `alumno_id`) en vez de devolver `ok`. Sin la
  marca, volver a apretar «Crear cuenta» armaba otra cuenta y gastaba otra
  invitación.
- **El permiso no se comprueba a mano**: la fila de la respuesta se lee con el
  JWT de quien llama, o sea pasando por la RLS. Comprobado impersonando roles en
  SQL — quien administra coordina y ve la respuesta; una coordinadora que no
  creó ese formulario recibe **cero filas** y se lleva un 403; un alumno no
  coordina. Es la misma regla que ya usa `informes-encargados`.
- **Qué pregunta es cuál se declara, y si no, se deduce.** Cada pregunta lleva
  un `papel` (`alumno_nombre`, `alumno_correo`, `encargado_nombre`,
  `encargado_correo`) que se elige al armarla, y la plantilla ya viene con los
  cuatro puestos. Los formularios que ya existen no lo traen, así que
  `papelesDe()` lo deduce de la etiqueta — "correo encargado" es de la casa,
  "correo electrónico" es del alumno.
- **Pero deducir no es saber, y por eso el botón NO manda de una.** Abre el
  diálogo con los cuatro datos ya puestos y editables. Mandarle la invitación al
  correo de la mamá en vez de al del alumno no da ningún error: simplemente
  entra al sitio la persona que no era, y el correo ya salió. Lo que se enseña
  antes de mandar es exactamente lo que se va a mandar.
- El cupo sigue siendo el de siempre (`profiles.invitaciones_max`): quien
  administra no tiene tope, un profesor sin invitaciones asignadas recibe el
  mismo aviso que en la Academia.
- **Quien administra da de alta aunque su rol no sea `profesor`.**
  `consumir_invitacion()` pedía `role = 'profesor'` antes de mirar `is_admin`,
  y la cuenta de administración tiene `role = 'admin'`: el botón estaba en
  pantalla y la respuesta era «Solo el profesor puede invitar alumnos», en las
  dos puertas (`inscribir-alumno` y `create-student`). Ahora `is_admin` pasa
  sin tope, con cualquier rol. El supervisor ya pasaba —es una marca encima de
  `role = 'profesor'`— y gasta su cupo como cualquiera.
- **Pero quien administra no da clase**, así que a esa cuenta no se le asigna
  el alumno en `profile_teachers`: queda sin profesor, las dos funciones lo
  dicen con `asignado: false`, el diálogo no promete «queda asignado a tu
  clase» y el aviso final dice que falta asignárselo en Administración (que ya
  avisa de los alumnos sin profesor). El supervisor sí queda asignado: es por
  esa asignación que el alumno entra a su academia
  (`profile_teachers_suma_a_la_academia`) y él lo alcanza.
- **Quien administra o supervisa elige el profesor** en el mismo diálogo
  («Profesor del alumno»). La lista sale de `mi_gente(p_rol => 'profesor')`,
  pedida de a 200 hasta el final (es el tope por página de `mi_gente`); la
  primera opción es «Yo (…)» para el supervisor y «— Sin profesor por ahora —»
  para administración. `profesor_id` solo viaja si se eligió a alguien.
  Lo decide `_compartido/profesor-elegido.ts`, que usan las dos funciones:
  elegir pide `is_admin` o `es_supervisor`, y el elegido tiene que ser
  `role = 'profesor'` y dar `bajo_mi_coordinacion()` con el JWT de quien pide
  (administración, a todos; el supervisor, a los suyos). Se rechaza **antes**
  de gastar el cupo. El cupo que se gasta sigue siendo el de quien da de alta.
  Comprobado impersonando a un supervisor en SQL: su profesor da `true`, uno
  de otra academia `false`.

### La encuesta de satisfacción con el profesor

Quien administra quería saber si sus profesores lo están haciendo bien y si el
alumnado está contento o se va. Una vez al mes, cada alumno contesta, **por
cada uno de sus profesores**, seis preguntas del 1 al 5 —si le entiende, si ha
aprendido, si las clases son claras o confusas, si son creativas, si le ayuda
a resolver, si le gustan—, si piensa seguir (sí, no sé, no) y un comentario
opcional. Contesta en `encuesta-profesor.html` (tarjeta «¿Cómo van tus
clases?» en su panel, o el enlace que se copia desde los resultados); los
resultados están en `satisfaccion.html`.

- **No es un formulario del armador** (`formularios`): esos se contestan sin
  cuenta y el profesor se escribiría a mano, así que una respuesta podría
  bajarle el promedio a quien no era. Acá la respuesta queda pegada al
  profesor de verdad: la tabla es `encuestas_profesor` y la escribe **solo**
  `responder_encuesta_profesor()` (`SECURITY DEFINER`, sin política de
  escritura), que exige `es_mi_profesor()` —envuelto en `coalesce`—, las seis
  notas del 1 al 5 y pone ella el mes en hora de Costa Rica.
- **Una por alumno, profesor y mes**, con índice único. Contestar otra vez en
  el mismo mes la corrige (`on conflict do update`), y la pantalla le enseña al
  alumno lo que ya mandó: si no, cree que no quedó.
- **Quién lee**: el alumno lo suyo; `soy_admin()`, todo; quien supervisa, lo de
  `interno.supervisados_por_mi()` (el conjunto se arma una vez). **El profesor
  calificado no ve nada**, y la encuesta se lo dice al alumno: sin eso no
  contesta con sinceridad. Comprobado impersonando en SQL (en una transacción
  que se deshizo): la alumna califica a su profesor y corrige; a quien no es su
  profesor, «Solo puedes calificar a tus propios profesores»; una nota 9 se
  rechaza; el insert directo da `permission denied`; el profesor calificado y
  otro alumno ven 0 filas; administración, todas; un supervisor ve las de su
  profesor y 0 de uno ajeno; `anon` no lee ni contesta.
- **Las cuentas las hace la base**: `resumen_satisfaccion()` y
  `respuestas_satisfaccion()` son `SECURITY INVOKER`, así que cuentan solo lo
  que la RLS le deja ver a quien pregunta. La lista de quienes se van y el CSV
  se piden con `range()`, de mil en mil.
- **Todas las preguntas van en el mismo sentido** (1 lo peor, 5 lo mejor),
  también la de «claras o confusas»: así un promedio bajo siempre dice lo
  mismo. Las preguntas viven en `js/encuesta-preguntas.js`, la única copia que
  leen las dos pantallas; la `clave` de cada una es la columna y no se cambia.
- **Nada va solo en color**: cada opción lleva su número escrito («1 · Muy
  confusas»), y el estado de cada profesor va en palabras («⚠️ A revisar» si el
  promedio es menor que 3 o alguien dice que se va).
- Al tocar esto, correr `node herramientas/verificar-encuesta-profesor.js`.

### La encuesta anónima de un curso

Para cursos de gente que empezó sabiendo 0 de ajedrez —el primero, de
personas ciegas—. Quien administra crea una encuesta por curso en
`encuestas-curso.html` y comparte su enlace, `encuesta-curso.html?e=<slug>`.
Pregunta si siguen yendo o lo dejaron (y por qué), cómo enseñó el profesor
(si empezó de lo más básico, si describía el tablero con palabras, el ritmo,
si resolvía dudas, si guió paso a paso, si el material funcionó con el lector
de pantalla), hasta dónde aprendieron, si fue lo bastante básico, si lo
recomendarían y qué esperaban frente a lo que encontraron.

- **Sin iniciar sesión**, como `formulario.html`: el público no toca las
  tablas; lee con `encuesta_curso_publica()` (solo el curso, el nombre del
  profesor y si está abierta) y escribe con `responder_encuesta_curso()`, las
  dos `SECURITY DEFINER`. Pasa por el freno (tipo `encuesta`) y exige la
  versión de la Política de privacidad, como las otras tres.
- **Anónima de verdad, en la base**: la fila no tiene columna de persona, la
  función no guarda `auth.uid()` aunque haya sesión (comprobado impersonando a
  una alumna con sesión), y de la fecha solo queda el **día**: la hora exacta
  ayudaría a adivinar quién fue en un grupo chico. La IP la ve solo el freno,
  que la borra a los dos días y nunca la junta con la respuesta.
- **Las lee solo quien administra** (`soy_admin()`); las cuentas las hace
  `resumen_encuesta_curso()` (INVOKER). Comprobado impersonando: `anon` y una
  alumna no leen nada, una alumna no puede crear encuestas, una encuesta
  cerrada rechaza respuestas, y una nota 7, un motivo inventado o una pregunta
  sin contestar se rechazan con su nombre.
- **«No sé o no llegué a verlo»** en cada frase sobre la forma de enseñar:
  quien dejó el curso al principio no vio el ritmo de todo el curso, y sin esa
  salida contestaría cualquier cosa. Viaja como `null` y no entra en el
  promedio; la tabla dice cuántos contestaron cada frase.
- **Hecha para lector de pantalla**, y comprobado en el navegador
  (`verificar-encuesta-curso.js`):
  - cada pregunta de opciones es un `<fieldset>` cuya `<legend>` dice el número
    y la pregunta entera («Pregunta 3 de 14. …»), y cada parte lleva su `<h2>`
    para saltar con la tecla H;
  - las opciones son radios y casillas de verdad con su texto completo, y la
    escala dice número y palabra («1, Nada de acuerdo»);
  - si falta algo al enviar, un resumen **recibe el foco y se lleva a la
    vista** (con el desplazamiento suave del sitio, `focus()` solo lo dejaba
    fuera de la pantalla), dice cuántas faltan y trae un enlace a cada una; la
    leyenda de la pregunta que falta también lo dice, porque es lo que se lee
    al llegar a ella;
  - al terminar, el foco va al «¡Gracias!»: sin eso, quien no ve la pantalla no
    se entera de que el envío salió;
  - no tiene encabezado ni pie: se llega directo al título, sin paradas de Tab
    antes de la primera pregunta.
- **Sin la marca del sitio.** Se pidió así: la encuesta se manda fuera de la
  Academia. La página no lleva encabezado, pie ni «Ajedrez Integral» en el
  título, y el enlace que copia `encuestas-curso.html` usa la dirección de
  Cloudflare del mismo worker, `https://orange-water-b162.gmpupilo.workers.dev/`
  (constante `DIRECCION_SIN_MARCA` de `js/encuestas-curso.js`), que sirve los
  mismos archivos que ajedrez-integral.com. **Si se apaga el subdominio
  workers.dev en Cloudflare, esos enlaces dejan de abrir sin ningún error en
  el sitio.** La marca solo aparece si alguien abre la Política de privacidad
  desde la casilla de aceptar, que tiene que estar (Ley 8968).
  `verificar-encuesta-curso.js` comprueba que no haya encabezado, pie ni la
  marca en la página y en el título, y el enlace que se copia.
- Las preguntas viven en `js/encuesta-curso-preguntas.js`, la única copia que
  leen las dos pantallas; cada `clave` y cada `valor` es lo que valida la base.
- Al tocar esto, correr `node herramientas/verificar-encuesta-curso.js`,
  `verificar-envios-publicos.js` (que ahora comprueba también que el freno
  conozca el tipo de cada envío: uno desconocido tumba el envío entero) y
  `verificar-legal.js`.

## El alumno que no tiene correo propio

Una familia con dos hijos pequeños tiene **un solo correo** —el de la mamá o el
papá— y quiere inscribir a los dos con él. No se puede, y no es una regla del
sitio que se pueda aflojar: el correo es la llave con la que se inicia sesión y
Supabase Auth lo exige único (`users_email_partial_key`). Repetirlo sería que
los dos hermanos entren a la misma cuenta.

La salida no es darle un buzón a un niño de siete años, es **dejar de
pedírselo**: entra con un **usuario** del dominio `alumno.ajedrez-integral.com`,
que no recibe correo, y todo lo que el sitio le escribe a esa familia va al
correo de la persona encargada. Así los dos hermanos tienen cuentas separadas
—con su progreso, sus tareas y sus cobros aparte— y la mamá recibe las dos
bienvenidas y los dos informes en su único correo.

Eso separa dos cosas que hasta ahora el sitio confundía en una sola columna:

- **con qué entra el alumno** → `profiles.email`, que puede ser un usuario;
- **a dónde se le escribe** → `public.correo_de_contacto()`, de aquí en adelante.

### Antes de esto, el segundo hermano se comía al primero

`inscribir-alumno` decidía si reusar una cuenta **buscando el correo en
`profiles`**, no mirando la respuesta que se estaba dando de alta. Así que
inscribir a un segundo alumno con un correo ya usado encontraba la cuenta del
primero, la reusaba, y más abajo le escribía encima el nombre y el equipo: **el
primer hijo dejaba de existir**, con su progreso, su asistencia y sus tareas
adentro de la cuenta del segundo. Y la pantalla decía ✅ "cuenta creada", sin un
solo error.

El reuso existe por una razón buena —apretar el botón dos veces, o reintentar un
alta que falló a mitad de camino, no debe costar otra invitación del cupo— pero
"otra vez" y "otro alumno" no son lo mismo. Ahora se decide por
**`respuesta.cuenta_id`**: esta respuesta, esta cuenta. Un correo que ya es de
otra cuenta se rechaza con un 409 que dice qué hacer en vez de pisarla.

### La regla de a dónde se le escribe vive en la base

**El peligro de todo esto es mandarle correo a ese buzón que no existe**, y no
daría ningún error: Resend acepta el envío, el correo rebota y la reputación del
dominio se va deteriorando sin que nadie mire. Por eso la pregunta se hace en un
solo lugar:

- `public.es_correo_interno(text)` — si eso es un usuario y no una dirección.
- `public.correo_de_contacto(alumno)` — el correo de su cuenta si es de verdad,
  y si no el de su encargado activo. **NULL quiere decir "no hay forma de
  escribirle"**, y quien llame tiene que decirlo, no callarlo. Es
  `SECURITY INVOKER` como las de informes: quién puede preguntar por quién lo
  sigue decidiendo la RLS.
- `cobros_morosos()` devolvía `p.email` tal cual, así que le habría mandado el
  aviso de morosidad a la dirección muerta. Ahora devuelve `correo_de_contacto()`.
- `profiles` ganó un índice único sobre `lower(email)`: `auth.users` ya lo
  impedía para las cuentas, pero era sobre `profiles` que el alta buscaba a quién
  reusar.

Comprobado con los datos reales antes y después: en los 93 perfiles de hoy
—ninguno con usuario interno— `correo_de_contacto()` devuelve **exactamente** el
mismo correo que antes, 93 de 93. Y en una transacción revertida, dos hermanos
con usuario interno y el mismo encargado resuelven los dos a ese correo, y un
alumno sin encargado da NULL en vez de inventar un destino.

### El dominio está escrito tres veces, a la fuerza

En `js/usuario-alumno.js` (el navegador), en
`supabase/functions/_compartido/usuario-alumno.ts` (las Edge Functions) y en
`public.es_correo_interno()` (la base). Son tres tiempos de ejecución que no
pueden leerse entre sí, así que no hay forma de tener una sola copia — lo que sí
hay es una comprobación que falla si se separan. Separadas, el sitio crearía
usuarios en un dominio que la base no reconoce como interno y volvería a
mandarles correo a la nada.

**Y no es el dominio del sitio a propósito.** `alumno.ajedrez-integral.com` no
tiene MX y no debe tenerlo: su razón de ser es que nada le llegue nunca. Un
usuario en el dominio raíz recibiría correo de verdad y se perdería la
separación entera.

### El usuario se propone, se enseña y se puede corregir

`baseDeUsuario()` arma `nombre.apellido` sin tildes ni eñes —"Sofía Muñoz Pérez"
es `sofia.munoz`—, y **cuál pedazo es el apellido se adivina**: acá se nombra
completo (Nombre1 [Nombre2] Apellido1 Apellido2), así que con cuatro pedazos el
apellido es el tercero y con dos o tres es el segundo. Acierta casi siempre y
falla con "María José Vargas", que da `maria.jose`.

Por eso **las dos pantallas de alta lo muestran y dejan corregirlo antes de
crear la cuenta**, con la misma regla que ya usa el diálogo de inscripción:
deducir no es saber. El usuario es lo que el niño va a escribir todos los días y
después no se cambia solo.

- El choque se resuelve **numerando** (`jose.rodriguez2`, `jose.rodriguez3`) y no
  con un id al azar: `jose.rodriguez.a7f3` no se lo aprende nadie. Dos "José
  Rodríguez" en la misma academia no son ninguna rareza.
- El desempate lo hace **siempre el servidor**, aunque el usuario venga propuesto
  desde la pantalla: entre que se propuso y que se apretó el botón pudo entrar
  otro alumno con ese nombre. **Lo que la pantalla enseña al final es el usuario
  que devolvió el servidor**, no el que ella propuso — enseñar el propuesto
  dejaría a la familia intentando entrar con uno que no es.
- El plural de las tildes se quita del USUARIO, no del nombre: el nombre se
  guarda como la familia lo escribió. Un usuario con tilde se puede escribir de
  dos formas y el niño no sabría cuál le toca.

### El niño escribe `sofia.munoz`, no el correo entero

`login.html` acepta el usuario pelado y le pega el dominio
(`UsuarioAlumno.completar()`). Pedirle a un niño que escriba
`sofia.munoz@alumno.ajedrez-integral.com` cada vez que entra es pedirle justo lo
que esto vino a evitar — y dictárselo por teléfono a la mamá, peor. Escribirlo
entero sigue funcionando, porque es lo que dice el correo que recibió la casa.

- **El campo pasó a `type="text"`.** Con `type="email"` el navegador rechaza
  `sofia.munoz` con SU aviso, en su idioma, antes de que la página pueda decir
  nada: el usuario no se podría ni mandar. Misma razón por la que el formulario
  de `bienvenida.html` va con `novalidate`.
- `autocapitalize="none"` y `autocorrect="off"`: en el celular, "Sofia.Munoz" no
  entra.
- En `bienvenida.html`, donde la página dice "tu correo" dice **"tu usuario"**
  cuando lo es. Si no, los cuatro pasos del ingreso le explican a un niño cómo
  entrar con algo que no tiene. Y se le enseña el usuario **sin el dominio**:
  enseñárselo entero debajo de la palabra "Tu correo" es decirle que le escriban
  ahí, y ahí no llega nada.

### La pista del ingreso

Lo que más se repite en un ingreso fallido no es la contraseña: es **no saber
con qué se entra**. El 23/11/2026 una alumna probó nueve veces con un usuario
que no existe (su cuenta es el correo de su mamá) y siete con la contraseña
mala, antes de pedir una nueva. En los registros de Supabase se distinguen
porque el rechazo de una cuenta que no existe tarda ~1 ms y el de una
contraseña mala ~90 ms (Supabase no guarda qué se escribió). El mensaje
«Correo, usuario o contraseña incorrectos» no la orientaba.

- **`UsuarioAlumno.pista()` (`js/usuario-alumno.js`) da la pista, y sale de lo
  que se ESCRIBIÓ, nunca de si la cuenta existe.** «Ese usuario no existe» le
  diría a cualquiera qué cuentas hay. La misma entrada da siempre la misma
  pista:
  - sin @ → «si tu cuenta es con un correo, escríbelo completo»;
  - un correo con un dominio mal escrito (`gmial.com`, `hotmail.con`, cualquier
    `.con`) → «¿Quisiste decir …@gmail.com?»;
  - un correo cualquiera → «si te dieron un usuario, escríbelo sin la @»;
  - un espacio en medio → se dice;
  - el usuario entero de la Academia → que revise el usuario y la contraseña.
- **No todo rechazo es «contraseña incorrecta»** (`mostrarError()` de
  `js/login.js`). El freno por muchos intentos (429) dice que espere. Una red
  caída dice que revise el internet. Antes, las dos decían «incorrectos», y la
  persona seguía cambiando una contraseña que estaba bien.
- El mensaje lleva `role="alert"` para el lector de pantalla, y lo escrito vuelve
  como texto (`textContent`), nunca como HTML.
- Lo prueba `verificar-alumno-sin-correo.js` («La pista del ingreso sale de lo
  que se escribió» y, en la página, «Se entra escribiendo el usuario»).

### El olvido de contraseña, que es donde esto se podía romper callado

`sb.auth.resetPasswordForEmail()` manda el enlace **a la dirección de la
cuenta**. Para un alumno con usuario esa dirección no existe: el correo sale, no
llega a ninguna parte, y la página dice igual "si esa cuenta existe, ya salió el
correo". El niño se queda fuera para siempre y nadie se entera. Dejar eso abierto
habría sido cambiar un agujero por otro.

La Edge Function **`recuperar-acceso`** atiende ese caso: genera el enlace con la
service role y lo manda a donde de verdad se le puede escribir a esa familia,
que lo dice `correo_de_contacto()` — la misma regla de los informes a la casa y
los avisos de cobro.

- **Desde el 3 de octubre también los correos de verdad van por acá** (antes
  seguían por `resetPasswordForEmail`): ver «El correo para una contraseña
  nueva», abajo.
- `verify_jwt` va en **false**, porque quien olvidó su contraseña no tiene
  sesión. A cambio **no dice nunca si la cuenta existe**: contesta lo mismo en
  todos los casos, exista o no, salga el correo o no, y hasta si algo falla.
  Decir "ese usuario no está registrado" le contaría a cualquiera quién tiene
  cuenta acá, y son menores de edad. **Tampoco dice a qué correo lo mandó**: ese
  dato es de la familia.

### El correo para una contraseña nueva

**Lo que pasaba.** Una familia escribió que «al reenviar el correo de
restablecer contraseña, no llega». Llegaba: Resend los marcaba entregados, y
los registros de Auth mostraban a la persona abriendo el enlace a los 40-100
segundos de pedirlo, desde su propia IP, y recibiendo cada vez `One-time token
not found`. El token del último correo seguía **sin usar** en la base. La
persona abría un correo viejo: cada enlace nuevo anula los anteriores, y la
plantilla de Supabase («Reset your password», en inglés, igual siempre) hacía
que Gmail juntara todos en UNA conversación. La página le decía «el enlace no
sirve, pide otro», pedía otro y lo anulaba también: once en una hora, ninguno
le funcionó.

**Lo que se cambió.**

- **Todo «olvidé mi contraseña» va por `recuperar-acceso`**, también con un
  correo de verdad (al propio correo; con usuario de la Academia, a
  `correo_de_contacto()`). Sale nuestro correo, en español, de
  `_compartido/recuperacion-email.ts`, el mismo que usa `reenviar-acceso`.
  El «Reenviar acceso» de `admin.html` también va por `reenviar-acceso` con
  cualquier cuenta que no sea la que administra (esa sigue por
  `admin-manage-users`).
- **El asunto lleva la hora del pedido** (`asuntoRecuperacion()`): cada correo
  va en su propia conversación y el más nuevo queda arriba. El correo dice
  que si pidió más de uno, sirve solo el último, y la página, al pedirlo, dice
  la hora y que los de antes ya no sirven.
- **El enlace apunta al sitio**: `bienvenida.html?token_hash=…&type=recovery`
  (`enlaceRecuperacion()`), y la página lo canjea con `verifyOtp()`. El
  `action_link` de Supabase gasta el token con solo abrirse, y los filtros de
  correo lo abren antes que la persona (se vio a una IP de Google haciéndolo);
  un enlace a supabase.co en un correo que pide una contraseña es, además, lo
  que castigan los filtros de spam. La página saca el token de la barra antes
  de canjearlo: recargar no lo vuelve a gastar, y si al recargar la sesión ya
  estaba, no es un error.
- **Un enlace por minuto y por cuenta.** `resetPasswordForEmail` traía ese
  freno; `generateLink` no trae ninguno, así que la función mira
  `recovery_sent_at` y, si salió uno hace menos de un minuto, no crea otro:
  ese sigue sirviendo. Se vio a alguien tocar el botón cinco veces en dos
  segundos. La respuesta sigue siendo la misma en todos los casos.
- **Cuando un enlace no sirve, la página lo explica primero**: «si pediste más
  de uno, abre el más reciente», y solo después ofrece pedir otro. Supabase
  contesta `otp_expired` tanto si se venció como si lo anuló uno nuevo; no se
  pueden distinguir, así que se dicen los dos.
- El correo de la persona se busca con `ilike` y los comodines escapados: un
  `%` escrito en el campo encontraría la cuenta de otra.

- **Un correo que Resend descartó ya no pasa por «enviado».** Resend acepta
  el envío aunque la dirección esté en su lista de bloqueo (entra ahí la
  primera vez que rebota) y lo descarta después: `suppressed`. Así se
  perdieron los dos enlaces de una cuenta de prueba cuya bienvenida había
  rebotado una semana antes. `_compartido/envio-resend.ts` pregunta en qué
  terminó (`GET /emails/{id}`, unas pocas veces en ~5 s) y
  `reenviar-acceso` se lo dice a quien lo mandó, con la dirección y qué
  revisar. `recuperar-acceso` no puede contar nada (contesta siempre lo
  mismo): lo deja en los registros, revisado después de contestar. Sacar una
  dirección de la lista es a mano, en Resend, y solo si se sabe que está bien:
  volver a mandarle a una que rebota daña la reputación del dominio. Lo
  revisa `verificar-envio-resend.js`.

Lo revisan `verificar-bienvenida.js` (el canje del token, el aviso del enlace
anulado, que el pedido vaya a la función y diga la hora) y
`verificar-alumno-sin-correo.js` (que los dos casos vayan por la función y
contesten lo mismo). Las invitaciones de alta no van por acá: llevan una
contraseña provisional (ver «La contraseña provisional»).

### La contraseña también se le puede asignar

Con lo de arriba el niño tiene usuario, pero la contraseña la crea quien abre el
enlace que salió al correo de la casa. Con los más pequeños eso no pasa: la
mamá no lo abre, o lo abre y no sabe qué poner, y el niño llega a la clase sin
poder entrar. Así que sale **«Su contraseña»** en dos lugares: la ficha de
`coordinacion.html` (también para quien administra) y la tarjeta «Acceso a la
cuenta» de `informes.html`, que es por donde **su profesor** mira a cada alumno.
Quien lo tiene en la clase se la pone y se la da junto con su usuario. El
control es uno solo, `js/contrasena-alumno.js`, y lo usan las dos páginas.

- **Solo aparece si entra con usuario de la Academia**, y la acción
  `contrasena` de `correos-alumno` lo vuelve a comprobar: la contraseña de quien
  tiene correo propio es de esa persona, y para olvidos ya tiene su enlace. La
  sección aparece en cuanto se le da el usuario, sin cerrar la ficha.
- Lo puede **su profesor** (`soy_profesor_de()`) o quien tiene la función de
  **«cuentas»**; la de cobros no: a `correos-alumno` también entra la ficha de
  contacto de Cobros, y eso no es para abrir cuentas ajenas. El resto de
  `correos-alumno` sigue siendo solo de coordinación.
- En `informes.html`, un profesor que no coordina ve de «Acceso a la cuenta»
  solo la contraseña, y solo con un alumno que entra con usuario: «Reenviar
  enlace» es de coordinación (`reenviar-acceso` pide la función «acceso») y se
  le vería y fallaría.
- **Ocho caracteres como mínimo**, lo mismo que pide `bienvenida.html`.
  «Proponer una fácil» arma una palabra del ajedrez y tres números
  (`caballo482`), que un niño puede escribir y recordar; los números salen de
  `crypto`.
- Se pone con `email_confirm: true`: una cuenta invitada que nunca abrió su
  enlace está sin confirmar, y así GoTrue no la deja entrar ni con la contraseña
  buena.
- El campo es de texto, no de contraseña, a propósito: es para dictársela al
  alumno. El aviso del final dice el usuario **sin el dominio** y la contraseña.

De paso: el «Reenviar acceso» de `admin.html` iba por `resetPasswordForEmail`,
que con un usuario de la Academia manda el enlace a la dirección muerta y la
pantalla decía «enviado». Ahora esas cuentas van por `reenviar-acceso` (al
correo de la casa), y `admin-manage-users` rechaza el caso por si alguien lo
llama directo.

### «Usuario y contraseña» en las Cuentas de administración

Quien administra también le pone la contraseña desde **Cuentas** de
`admin.html`, sin pasar por la ficha de coordinación: cada alumno trae en
Acciones **«Usuario y contraseña»**, que abre un panel debajo de su fila (dice
si está abierto con `aria-expanded`, y sigue abierto cuando la tabla se
repinta). Ahí:

- **Si entra con su correo, se le puede dar un usuario de la Academia** (o
  cambiarle el que tiene): la acción `cuenta` de `correos-alumno` con
  `sin_correo`, la misma de la ficha. El usuario se puede escribir o dejar
  vacío para que se arme con su nombre; el desempate lo hace el servidor y lo
  que se enseña es lo que devolvió. Antes de quitarle el correo se pregunta,
  porque desde ese momento ya no entra con él. Hace falta tener apuntado a su
  encargado: el servidor lo exige para que la cuenta no quede muda.
- **La contraseña es `js/contrasena-alumno.js`**, el mismo control de
  coordinación e informes, y aparece en cuanto tiene usuario. Con correo propio
  no se ofrece: esa contraseña es de la persona y el servidor la rechaza.

No hay regla nueva ni función que desplegar: todo va por `correos-alumno`, que
ya acepta a quien administra. Lo revisa `verificar-admin.js`
(«Usuario y contraseña de un alumno, desde Cuentas»).

### La contraseña se puede poner al crear la cuenta

Con «Su contraseña» el niño ya podía entrar sin abrir ningún correo, pero
llegaba en dos pasos: crear la cuenta (que exigía el correo de la casa para
mandar el enlace) y después ir a la ficha a ponerle la contraseña. Y hay
familias que **no tienen ningún correo**: con eso, la cuenta no se podía ni
crear. Así que las dos puertas de alta traen, junto al usuario, el campo
**«Contraseña (si se la pones tú)»**, con su «Proponer una fácil»:

- **Con la contraseña puesta la cuenta se crea con ella y confirmada**
  (`crearConContrasena()` de `_compartido/usuario-alumno.ts`, con
  `email_confirm: true`) y **no sale ningún correo**: el enlace para crearla
  sobraría, y a la casa le llegaría uno que pide hacer algo ya hecho. Por eso
  ahí **el correo de la casa pasa a ser opcional**; si viene, se guarda igual
  para los informes. Sin contraseña todo sigue como antes: la casa es
  obligatoria, que es a donde va el enlace.
- **La regla de la contraseña es una sola**, `problemaDeContrasena()`: ocho
  como mínimo, 72 bytes como máximo (bcrypt corta callado) y sin espacios en
  las puntas. La usan `create-student`, `inscribir-alumno` y la acción
  `contrasena` de `correos-alumno`. La pantalla la repite solo para avisar
  antes; quien decide es el servidor.
- **Solo con usuario de la Academia.** Con correo propio el servidor la
  rechaza: esa contraseña es de la persona, y la crea con su enlace.
- La respuesta trae `con_contrasena: true` (y `correo_enviado: null`), y el
  aviso del final enseña **el usuario sin el dominio y la contraseña**, y dice
  que no salió ningún correo: quien dio de alta es quien se los da al alumno.
- En `inscribir-alumno`, un reintento sobre una cuenta ya creada **no le toca
  la contraseña** y contesta `con_contrasena: false`: la pantalla no puede
  decir «entra con esta» sin saber que es la que tiene.
- El botón dice lo que hace: «Crear la cuenta» con la contraseña puesta,
  «Enviar invitación» / «Crear la cuenta y enviar la invitación» sin ella.
- Al abrir otra alta el campo se vacía: la contraseña de un alumno no se le
  queda puesta al siguiente.

`create-student` (v16), `inscribir-alumno` (v9) y `correos-alumno` (v6) ya
están desplegadas con esto, armadas con `node herramientas/funciones-armar.js`
y con `verify_jwt` en true como antes. Si alguna vuelve a quedar atrás, el
servidor viejo ignora la contraseña: con correo de la casa manda el enlace
como siempre, y sin él contesta que falta, sin crear nada.

### Crear una cuenta con usuario y contraseña, y con fecha de cierre

El dueño pidió poder crear desde «Crear cuenta nueva» de `admin.html` una
cuenta **sin mandar ningún correo**: la crea con usuario y contraseña, se la da
él a la persona, y ahí mismo le pone **cuánto tiempo vale**. El formulario
trae «Cómo entra» (con su correo / usuario y contraseña que le doy yo) y
«Válida por» (sin fecha, 1 semana, 1, 3 o 6 meses, 1 año o hasta una fecha).

- **Va por la acción `create` de `admin-manage-users`**, con `usuario`,
  `contrasena`, `valida_hasta` y `detalle`. No es una puerta nueva: con la
  contraseña hace lo mismo que `create-student` con «No tiene correo propio» y
  la contraseña puesta (`usuarioLibre()` desempata, `crearConContrasena()` la
  deja confirmada, **no es provisional**: se la dio en la mano) y no sale
  correo. Sin cupo de invitaciones: quien administra no tiene tope.
- **Solo para estudiantes**, y lo decide el servidor: el usuario es del
  dominio sin buzón (todo lo que se le escribe va a la casa) y el corte de una
  cuenta temporal no alcanza a quien da clase. A un profesor la pantalla ni lo
  ofrece. Con usuario y contraseña **no se manda correo**: si viniera uno, la
  contraseña sería de esa persona y le llega provisional por la invitación.
- **El usuario se puede escribir o dejar vacío** (sale del nombre con
  `UsuarioAlumno.base()`, la misma regla del servidor, que ahora es la única
  copia del navegador: antes vivía también dentro de `alta-alumno.js`). **Lo
  que se enseña al final es el usuario que devolvió el servidor**, sin el
  dominio, con la contraseña y un botón para copiar los dos.
- **La fecha es el último día que entra** («AAAA-MM-DD» de Costa Rica), y el
  servidor la convierte en el cierre: la medianoche de Costa Rica del día
  siguiente, como ya se guardaban las cuentas temporales. La pantalla lo dice
  antes de crear: «Podrá entrar hasta el sábado 9 de enero de 2027 inclusive».
  Un mes es el mismo día del mes que viene, o el último si ese mes es más
  corto. Pide «Para qué es», que es el `detalle` que la persona lee al cerrarse.
- **La fecha se pone en la misma llamada**, con `cuentas_temporales_fijar` y la
  sesión de quien llama (que la anota como suya y la bitácora la registra).
  Partido en dos pedidos del navegador, una cuenta que debía cerrarse podía
  quedar abierta para siempre. Si fijarla falla y no salió correo, la cuenta se
  borra y se dice; si ya salió la invitación, queda y la pantalla lo dice en
  rojo (`temporal_error`).

Lo revisa `verificar-admin.js` («Crear cuenta con usuario y contraseña»). La
función hay que desplegarla armada con `node herramientas/funciones-armar.js`:
si queda la vieja, ignora la contraseña y pide el correo («email es
requerido»), sin crear nada.

### Las dos puertas de alta

`formularios.html` (el diálogo "Crear cuenta") trae la casilla **"No tiene
correo propio"** (la otra puerta, «Invitar» en la clase en vivo, se quitó: ver
«La clase en vivo, reordenada» en clase-en-vivo.md):

- el campo del correo del alumno se **apaga**, no se esconde: así se ve que
  sigue ahí y que lo que cambió es que ya no hace falta;
- el **correo de la persona encargada pasa a ser obligatorio** — es la única
  forma de mandar el enlace, y sin él la cuenta queda creada y muda;
- en el formulario, la casilla **arranca marcada cuando la respuesta no trajo
  correo del alumno**, que es lo que de verdad pasa con los pequeños: la familia
  escribe el suyo y deja ese campo vacío. Se propone, no se decide;
- **`create-student` rechaza con un 409 un correo que ya es de una cuenta**,
  igual que `inscribir-alumno`. GoTrue solo rechaza a un usuario YA
  CONFIRMADO: con uno invitado que todavía no abrió su correo devuelve ese
  mismo usuario, y más abajo quedaba asignado a quien llamaba — un profesor se
  quedaba con el alumno que otra profesora acababa de invitar. Y acepta a quien
  administra (`is_admin`), que desde `role = 'admin'` recibía «Solo el profesor
  puede invitar alumnos».
- `create-student` apunta al encargado **en la misma llamada**, no en una
  segunda del navegador: partido en dos, si la segunda mitad falla queda una
  cuenta a la que nunca se le puede escribir. Es la decisión que ya tomaba
  `inscribir-alumno`;
- el aviso del final **enseña el usuario y dice a qué bandeja salió el correo**.
  Con un alumno sin buzón no salió a la suya, y quien dio de alta tiene que
  poder decírselo a la familia: ese dato no lo adivina nadie.

**Esto pide desplegar tres Edge Functions**, que no se suben solas al mergear:
`create-student`, `inscribir-alumno` y la nueva `recuperar-acceso` —esta última
con **`verify_jwt` en false**, como los informes a la casa—. Se arman con `node
herramientas/funciones-armar.js`. La migración de la base ya está aplicada. Si
las funciones quedan sin subir, la casilla «No tiene correo propio» contesta que
el correo del alumno no parece un correo: se ve el error, no se pierde nada.

**Al tocar cualquiera de estas piezas, correr `node
herramientas/verificar-alumno-sin-correo.js`** (con el sitio en localhost:8777 y
playwright). Todo lo que se rompe acá se rompe callado, así que se mira desde
afuera: que el dominio diga lo mismo en sus tres copias, que la regla del usuario
de la pantalla dé lo mismo que la del servidor (si se separan, lo enseñado no es
lo guardado), que el login le pegue el dominio, que el olvido de un usuario NO
pase por `resetPasswordForEmail` y que los dos caminos contesten **exactamente**
lo mismo, y que dar de alta a dos hermanos con un solo correo mande dos usuarios
distintos con el mismo correo de la casa.

## La invitación pide la contraseña y explica cómo se entra

Las dos puertas de alta —el formulario de inscripción (`inscribir-alumno`) y la
alta directa desde `formularios.html` (`create-student`)—
mandan **el mismo correo**, y ese correo hace dos cosas que antes no hacía:
pedirle al alumno que **cree su contraseña** y explicarle **cómo entra a partir
de ahora**.

Antes no era así, y fallaba callado: Supabase mandaba su correo de invitación,
el alumno abría el enlace, entraba **ya autenticado** y su contraseña quedaba
sin poner. Al día siguiente no tenía con qué volver — el enlace se usa una sola
vez— y nada en el sitio le había dicho que existía un botón "Contraseña" dentro
del panel. No daba ningún error: simplemente ese alumno no volvía, y quien lo
invitó se enteraba cuando preguntaba por qué nunca entró.

- **`bienvenida.html` es a donde lleva el enlace** (`redirectTo` de las dos
  funciones). Lo primero y único que pide es la contraseña, con el correo del
  alumno a la vista —de solo lectura: es el dato con el que va a entrar— y los
  dos campos para escribirla y repetirla.
- **La explicación de cómo se entra va desde el primer momento, no al final.**
  Quien pone su contraseña se va de la página enseguida; si los cuatro pasos
  aparecieran recién después de guardarla, no los leería nadie. Están arriba
  del pliegue desde que la página abre, y siguen ahí después.
- **"Ver la contraseña" destapa los DOS campos a la vez**, porque el error que
  evita es justamente que no coincidan.
- **El formulario va con `novalidate`.** Sin eso el navegador corta el envío
  con SU propio aviso, en el idioma del navegador y no en el de la página, y el
  aviso en español no sale nunca. `required` y `minlength` se quedan puestos:
  los anuncia el lector de pantalla al entrar al campo.
- **La misma página atiende el enlace vencido y el "se me olvidó".** Los dos
  piden lo mismo —un enlace nuevo—, así que el formulario está escrito una sola
  vez y lo que cambia es el encabezado. `login.html` manda ahí con
  `?recuperar=1`, y ese enlace **tiene que existir**: la explicación de la
  página lo nombra, y una explicación que manda a un botón que no está es peor
  que no explicar.
- Ese aviso de "si esa cuenta existe, ya salió el correo" es a propósito: decir
  "ese correo no está registrado" le contaría a cualquiera quién tiene cuenta.

### El correo lo manda el sitio, no Supabase

- **Sale UNO solo, no dos.** Antes salían el de Supabase (con el enlace, sin
  explicar nada) y otro nuestro con el PDF de instrucciones adaptadas. Ahora el
  enlace lo genera `generateLink` —que crea la cuenta pero **no** manda ningún
  correo— y viaja dentro del correo nuestro, junto con los cuatro pasos del
  ingreso y el PDF adjunto.
- **`supabase/functions/_compartido/invitacion-email.ts` es la única copia de
  ese texto.** Cada Edge Function se despliega con SUS archivos y no puede
  importar de una carpeta hermana, así que `node herramientas/funciones-armar.js`
  copia el compartido dentro de cada función al armar el despliegue: se escribe
  en un lugar y se genera en los que hagan falta, como el resto de
  `herramientas/`. Escrito dos veces, se iría separando a la primera corrección
  y la mitad de las familias recibiría la versión vieja sin que nada falle.
- **Sin `RESEND_API_KEY` no se usa `generateLink`**: se invita como siempre con
  `inviteUserByEmail` y el correo lo manda Supabase. Un proyecto sin Resend
  configurado tiene que seguir dando de alta alumnos, no crear cuentas a las que
  no les llega nada.
- **Si la cuenta queda creada y el correo NO sale, se dice.** `correo_enviado:
  false` sube hasta la pantalla de quien invitó —en la clase en vivo y en el
  armador de formularios—, con qué hacer ("que entre con «¿Olvidaste tu
  contraseña?»"). Es el fallo callado de siempre: una cuenta muda de la que
  nadie se entera hasta que alguien pregunta.
- **El alumno del formulario ahora también recibe el PDF de instrucciones
  adaptadas.** Antes solo lo recibía el invitado por el profesor: esa puerta no
  mandaba ningún correo propio.
- Los estilos del correo van **a mano en cada etiqueta**, no en una hoja
  aparte: Gmail descarta el `<style>` del `<head>`. Misma decisión que
  `informe-html.ts`.

### La contraseña provisional

**Desde el 3 de octubre la invitación ya no lleva un enlace para crear la
contraseña: lleva el usuario y una contraseña provisional.** El enlace fallaba
callado por las mismas razones que el de recuperar (ver «El correo para una
contraseña nueva»): se usa una sola vez, se vence, y los filtros de correo lo
abren antes que la persona. La familia lo abría tarde y el alumno llegaba a la
clase sin poder entrar.

- **La cuenta se crea confirmada y con la contraseña puesta**
  (`crearConContrasena(..., provisional = true)`), igual que cuando quien da
  clase pone la contraseña al crear la cuenta, y el correo nuestro trae los dos
  datos grandes y aparte, con un botón a `login.html`. Vale para las dos
  puertas de alta, que comparten `invitacion-email.ts`, y para el alumno sin
  correo (los datos le llegan a la casa).
- **También para las cuentas que crea administración** («Crear cuenta» de
  `admin.html` y aprobar una solicitud de `unirse.html`): `admin-manage-users`
  se quedó un día con `inviteUserByEmail` —el enlace de Supabase, sin
  contraseña— y quien creaba una cuenta desde ahí no recibía la contraseña
  provisional. Desde el 4 de octubre usa el mismo `invitarConBienvenida()` (en
  `funciones-armar.js` lleva `invitacion-email.ts`) y devuelve
  `correo_enviado`: si el correo no salió, la pantalla lo dice en rojo y manda
  a «Reenviar acceso» en vez de decir «Invitación enviada». El PDF de
  instrucciones adaptadas ya viene adjunto en ese correo: el segundo correo
  aparte que mandaba esta función se quitó.
- **`contrasenaProvisional()`** (en `_compartido/usuario-alumno.ts`) arma dos
  palabras del ajedrez y cuatro números (`torre-alfil-4821`): se dicta y se
  escribe en un celular, y son cuatro millones de combinaciones y no las diez
  mil de «caballo482», porque esta viaja por correo y nadie la eligió. Los
  números salen de `crypto`.
- **La cuenta queda marcada**: `contrasena_provisional: true` en la
  `user_metadata`. Al iniciar sesión, `login.js` (`irAlDestino()`) manda a
  quien la tiene a `bienvenida.html?provisional=1&next=…`, que pide la
  contraseña nueva. **Puede decir «Ahora no: seguir con la provisional»** y
  sigue a donde iba; se le vuelve a ofrecer la próxima vez que entre. El
  `next` pasa por la misma regla de `login.js`: solo una página del sitio.
- **Cualquier cambio de contraseña quita la marca**: `bienvenida.html` y el
  botón «Contraseña» de `clases.html`, `configuracion.html` y `sesion.html`
  mandan `data: { contrasena_provisional: false }` junto con la contraseña, y
  la acción `contrasena` de `correos-alumno` (la que pone quien le da clase)
  también la quita: esa se la dio en la mano y no es provisional. La marca está
  en la `user_metadata`, que la persona puede escribir: lo peor que puede hacer
  es quitarse el aviso, que es suyo.
- **La que pone quien da clase al crear la cuenta no es provisional** y no
  sale correo, como antes (ver «La contraseña se puede poner al crear la
  cuenta»).
- **Sin `RESEND_API_KEY` todo sigue como antes**: invita Supabase con su
  enlace. No hay forma de mandar la contraseña sin el correo nuestro, y crear
  una cuenta con una contraseña que no le llega a nadie sería peor.
- Si el correo no sale, la cuenta queda creada con una contraseña que nadie
  conoce: es el mismo `correo_enviado: false` de siempre, y la salida es la
  misma («¿Olvidaste tu contraseña?», o «Su contraseña» desde la ficha).
- **«Reenviar acceso» a una cuenta nueva manda otra contraseña provisional, no
  un enlace** (desde el 5 de octubre). Hasta entonces `reenviar-acceso`
  mandaba siempre el enlace para crear la contraseña: justo lo que se había
  quitado de la invitación, y justo a quien no le había llegado la
  bienvenida. Ahora, si la cuenta **no tiene una contraseña suya**
  (`sinContrasenaPropia()` en `_compartido/usuario-alumno.ts`: sigue marcada
  con `contrasena_provisional`, o la invitó Supabase con su enlace
  —`invited_at`, las de antes del 3 de octubre— y nunca entró), le pone una
  provisional nueva, confirmada y marcada, y le llega el **mismo correo de
  bienvenida** (`mandarBienvenida(..., { reenvio: true })`), al propio correo
  o al de la casa. A la que ya entró con su contraseña le sigue llegando el
  enlace: esa contraseña es suya y no se le cambia por correo. Tampoco a la
  que le puso quien da clase sin que haya entrado todavía (no tiene ni la
  marca ni `invited_at`): se la dio en la mano, y cambiársela la dejaría sin
  servir.
  - **El asunto del reenvío lleva la hora** y el correo avisa que la
    contraseña de antes ya no sirve: cada correo trae OTRA contraseña, y con el
    asunto igual Gmail los junta y la familia copia la del primero (lo mismo
    que pasó con los enlaces, ver «El correo para una contraseña nueva»).
  - **La contraseña se cambia solo si hay con qué mandar el correo**
    (`RESEND_API_KEY`): sin eso, se dice y no se toca nada.
  - La función contesta `modo: "provisional" | "enlace"`, y `admin.html`,
    `coordinacion.html` e `informes.html` dicen cuál de los dos salió. El
    botón de `informes.html` dice ahora «Reenviar el acceso».
  - Lo revisa `verificar-reenviar-provisional.js` (la regla con cada tipo de
    cuenta, el correo del reenvío, el orden en la función y las tres
    pantallas). `reenviar-acceso` se despliega ahora con `invitacion-email.ts`
    y `marca-correo.ts`.

Esto pide desplegar `create-student`, `inscribir-alumno`, `correos-alumno`, `admin-manage-users` y `reenviar-acceso`
(armadas con `node herramientas/funciones-armar.js`). Lo revisa
`verificar-bienvenida.js` («La contraseña provisional»: que `login.html` mande
a cambiarla sin perder a dónde iba, que con una contraseña propia entre
directo, que guardar quite la marca, que «Ahora no» siga a donde iba y que un
`next` de otro sitio no sirva de redirección).

**Al tocar `bienvenida.html`, `login.html` o cualquiera de las dos funciones,
correr `node herramientas/verificar-bienvenida.js`** (con el sitio en
localhost:8777 y playwright). Existe porque esta página vive **detrás de un
correo**: no se llega a ella desde ningún enlace del sitio, así que
`verificar-css.js` no la abre nunca. Comprueba que lo que manda a guardar sea
la contraseña que se escribió y no otra cosa, que una corta o dos distintas no
manden nada y lo digan, que los cuatro pasos del ingreso **se vean de verdad**
(se mide con `checkVisibility()`, no con la clase — la lección que dejó
`verificar-pwa.js`) ya antes de guardar, que el enlace vencido ofrezca otro y
que `login.html` tenga de verdad el «¿Olvidaste tu contraseña?» que la página
promete.

## La ficha de los JDN 2027

`jdn.html` (pública: la llena la familia; para quien administra, la tarjeta «Ficha JDN 2027» del grupo
Administración del panel de la Academia) llena la **ficha de inscripción y
consentimiento informado de los Juegos Deportivos y Paradeportivos Nacionales
2027** del ICODER, la del atleta o la del entrenador, y la guarda en el Drive
ordenada por comité: `JDN 2027 / <comité> / <Atletas|Entrenadores> /
<Mujeres|Hombres> / <persona>`, con la ficha, la fotografía y la cédula por los
dos lados (o la certificación de nacimiento, si es menor de 12), y una fila en
la hoja «Resumen - <comité>» de la carpeta del comité. Verificador:
`node herramientas/verificar-todo.js jdn`.

- **La ficha es la plantilla del ICODER, no una imitación.**
  `documentos/jdn/consentimiento-jdn-2027.docx` es el `CONSENTIMIENTO.docx` de la
  carpeta del Drive, byte a byte, y `consentimiento-entrenador-jdn-2027.docx` el
  «Consentimiento Entrenador». `js/jdn-consentimiento.js` abre el ZIP (el
  lector de `js/reporte-excel.js`), escribe en `word/document.xml` y lo vuelve a
  empaquetar (el `Zip` de `js/reporte-docx.js`); las demás partes —el logo, la
  letra Arial Black incrustada— no se tocan. Un formulario «parecido» lo puede
  rechazar el Comité Cantonal.
  - Cada dato va en un trozo **subrayado** después del texto de la pregunta, y
    las opciones se marcan cambiando «( )» por «(X)». El recuadro de las pruebas
    es un cuadro de texto de la plantilla (`w:txbxContent`): escribir en el
    párrafo de abajo quedaba TAPADO por el recuadro, que tiene fondo blanco.
  - Entre «( )» y la opción puede haber cambios de run («( )», « »,
    «Deterioro en el rango…» van en tres; en la del entrenador, Word partió
    hasta «(» y «)» en runs distintos): la marca se busca en el TEXTO del
    párrafo, juntando todos sus `<w:t>`, y la «X» se escribe en el run donde
    está el «(». Buscarla en el XML fallaba con cada plantilla nueva.
  - **La fotografía va en el punto 3**, centrada debajo de la pregunta, en un
    marco de 3,5 × 4,5 cm como máximo y sin deformarse (es la misma foto en
    JPEG que se guarda aparte). Se agrega como imagen en línea
    (`word/media/foto-jdn.jpeg`, relación `rIdFotoJdn` y el tipo `jpeg` en
    `[Content_Types].xml`); los párrafos vacíos que la plantilla dejaba ahí
    para pegarla a mano se sacan, para que la hoja no se corra.
  - **La fecha y las firmas quedan en blanco.** Se firma en papel, a mano; la
    misma ficha dice que una firma pegada como imagen no vale.
  - **La plantilla y el puente viven en `documentos/jdn/`, no en
    `material/`.** Todo `material/` lo cierra el worker (`run_worker_first`):
    es lo que se vende, y solo lo baja quien lo compró o tiene la Academia
    vigente. Con la plantilla ahí, a una familia sin cuenta le salía «No se
    pudo leer la plantilla de la ficha». `verificar-jdn.js` no lo veía porque
    sirve el sitio sin worker; ahora comprueba que nada de lo que baja la
    página caiga bajo una ruta de `run_worker_first`.
  - Si el ICODER cambia el formulario, se reemplaza el .docx y el llenado
    **falla diciendo qué texto ya no encuentra**, en vez de llenar a medias.
- **La categoría sale del AÑO de nacimiento**, con la tabla de ajedrez de la
  convocatoria: U-12 (2015 a 2020), U-16 (2011 a 2014), U-20 (2007 a 2010). Es
  lo que mira el ICODER; la edad de hoy no sirve (un nacido en diciembre de
  2010 tiene 15 años y es U-20). Fuera de esos años no se puede guardar.
  - La **edad de hoy** (en hora de Costa Rica) decide otras dos cosas: menor de
    18 abre los datos del tutor y el entrenador al que autoriza; menor
    de 12 pide la certificación de nacimiento en vez de la cédula, como dice la
    nota de la pregunta 3.
  - **El comité que representa sí se pregunta** (lo pidió el dueño del
    sitio, después de haberlo quitado): va en la pregunta 2 y en «Nombre del
    equipo» de la 20, y decide la carpeta del Drive. La rama no se pregunta,
    y el recuadro de las pruebas dice solo «Clásico, Rápido, Relámpago.», sin
    la categoría (la categoría ya está en su renglón).
    Ese renglón, «Categoría Deportiva», lleva solo la categoría («U-16»), sin
    «Individual» ni «Ajedrez» (lo pidió el dueño del sitio).
  - El comité se elige de la lista de los 84 comités cantonales («CCDR
    <cantón>») o se escribe (un Concejo de Distrito, por ejemplo), y el puente
    busca la carpeta **sin mirar mayúsculas ni tildes**.
- **Provincia → cantón → distrito, en cascada**: solo se puede elegir un
  cantón de la provincia elegida y un distrito de ese cantón; cambiar de
  provincia borra los dos. La lista es la **División Territorial Electoral del
  TSE** (Decreto 2-2025), el PDF «Provincias, Cantones, Distritos, Barrios»
  que el dueño del sitio subió a «JDN 2027»: 7 provincias, 84 cantones, 492
  distritos.
  - `herramientas/division-territorial-extraer.py <PDF>` la saca a
    `herramientas/division-territorial-tse.json`, tal cual la escribe el TSE,
    y se comprueba sola: los distritos de cada cantón, contados por sus
    encabezados, tienen que dar lo mismo que contados por los códigos de
    poblado. El PDF escribe «Xl» y «Xll» con ele: sin aceptarla se perdían
    dos distritos de Turrialba. El texto que da el Drive del mismo PDF viene
    cortado (llega hasta Alajuela): hay que leer el PDF.
  - `herramientas/division-territorial-generar.js` escribe
    `js/division-territorial.js` (no se edita a mano). El TSE escribe todo en
    mayúsculas y sin tildes: el generador pasa a mayúscula inicial y pone las
    tildes con su tabla `TILDES`, palabra por palabra; una palabra de la tabla
    que no está en la lista del TSE lo hace fallar. «de», «del» y «o» van en
    minúscula, y el artículo solo detrás de «de» («San José de la Montaña»,
    pero «Valle La Estrella» y «San Isidro de El General»).
  - Cuando el TSE publique otra división: bajar el PDF nuevo, correr los dos
    scripts y `verificar-jdn` (que cuenta 7, 84 y 492: se cambian ahí si
    cambió de verdad).
- **Atleta o entrenador.** El formulario pregunta primero qué es, y cada uno
  llena su consentimiento. Al entrenador no se le pide condición
  (atleta/paratleta), categoría, tutor ni certificación de nacimiento, y su
  fecha de nacimiento no se limita a 2007–2020. En su ficha se marca
  «ENTRENADOR(A)» como función, el deporte es Ajedrez y «Deportes de
  conjunto» dice «No aplica (ajedrez)».
- **El CCDR Pérez Zeledón tiene sus reglas** (lo pidió el dueño del sitio):
  no pide la fotografía (el campo no se ve, no se manda y la ficha sale sin
  foto) y, si es menor de edad, el tutor autoriza a **Juan Pablo Camacho
  Navarro (delegado)**, ya puesto y sin poder cambiarlo. Viven en
  `COMITES_PROPIOS` de `js/jdn-consentimiento.js` (`reglasDelComite()`, el
  comité escrito sin mirar tildes ni mayúsculas): otro comité con reglas
  propias es una línea más ahí. Al cambiar a otro comité, la foto vuelve a
  pedirse y el campo del entrenador queda en blanco.
  - **El CCDR San José también autoriza a su delegado**, **Reynaldo Fernandez
    Santana (delegado)**, fijo (lo pidió el dueño del sitio, el 30/10/2026),
    y su renglón «Categoría Deportiva» lleva el deporte además de la
    categoría: «Ajedrez U-16», siempre sin «Individual» ni «Equipo»
    (`deporteEnCategoria`). San José sí pide la fotografía. Los demás
    comités siguen con solo la categoría. Las fichas que ya estaban en el
    Drive se hicieron antes de esta regla.
- **La foto y la cédula llevan su ejemplo al lado** (`img/jdn/`, la cara
  pixelada y una cédula sin datos): bien recortadas, solo la tarjeta o de los
  hombros hacia arriba, sin mesa ni dedos alrededor. El Comité Cantonal
  rechaza las que no vienen así, y explicarlo con palabras no alcanzaba.
- **A quien es menor de 12 se le dice dónde comprar la certificación de
  nacimiento**: el enlace al sitio de certificaciones del TSE
  (`consulta.tse.go.cr/appcdi`) va en la ayuda del campo, que solo aparece
  con esa edad.
- **El beneficiario de la póliza es otra persona**: con la misma cédula
  (aunque cambien los guiones) o el mismo nombre (sin mirar tildes ni
  mayúsculas) que quien se inscribe, la ficha no se arma.
- **El teléfono son 8 números exactos**: el campo quita lo que no es número
  mientras se escribe o se pega. Sin `maxlength`: cortaba «8888-1234» pegado
  en «8888-123» antes de quitarle el guion.
- **El correo se comprueba contra el DNS** en la Edge Function, además de su
  forma: el dominio tiene que tener MX (o al menos una dirección, como dice el
  RFC 5321), y el MX nulo «0 .» dice que no recibe. Se pregunta a
  `dns.google` con 4 segundos de tope; si no contesta, se deja pasar (un DNS
  caído no frena una inscripción). Frena «gmial.com» o «hotmail.co», no un
  buzón que no existe: eso solo se sabe mandando un correo, y la ficha no
  manda ninguno. El dominio de los alumnos sin correo
  (`alumno.ajedrez-integral.com`) no vale.
  - **A quien autoriza el tutor es el entrenador**: la plantilla dice
    «(definir si delegado – subdelegado –)» y la ficha pone «(entrenador)».
    «Que es» trae solo esa opción, y el nombre lleva de ejemplo «Oscar Angulo
    Cubero».
- **La página es pública: la llena la familia, sin cuenta** (lo pidió el
  dueño del sitio). `jdn.html` no está en `academia-cabecera.py`: lleva la
  cabecera de los formularios públicos, como `formulario.html`. Quien
  administra ve además «El Drive» (conectar el puente).
  - **Al terminar, solo se puede descargar la ficha** (o llenar otra), también
    quien administra: lo pidió el dueño del sitio. La función ya no devuelve
    los enlaces de la carpeta ni del PDF a nadie; quien administra entra al
    Drive por su cuenta.
  - Por eso `jdn-drive` va con **`verify_jwt` en false**: una página sin
    sesión no trae JWT de persona. «estado», «conectar» y el «guardar» con
    `modo: "admin"` siguen exigiendo sesión, `aal2` e `is_admin`; el
    «guardar» sin cuenta pasa antes por **`jdn_frenar()`** (por IP, por correo
    y en total, y después el freno de los formularios, que anota el envío),
    y exige UNA ficha.
  - **Un envío sin cuenta nunca reemplaza nada**: sus archivos llevan «(enviada
    AAAA-MM-DD HH.MM)» en el nombre. El puente manda a la papelera los que se
    llaman igual, y sin eso cualquiera con el nombre de otra persona podía
    borrarle la ficha.
  - **El freno no le agrega un tipo a `interno.frenar_envio_publico`**: usa el
    de `'formulario'` con su ámbito (`jdn-2027`) y le suma sus topes. Volver a
    crear esa función compartida obliga a reescribir su `delete` de limpieza,
    y la herramienta de migraciones de Supabase pide confirmar a mano todo SQL
    con `delete`: la petición se quedaba esperando una confirmación que nunca
    llegaba, y vencía sin aplicar nada.
- **El Drive lo toca un Apps Script de la dueña del Drive**
  (`documentos/jdn/puente-drive.gs`, publicado como aplicación web «ejecutar
  como yo»). Una cuenta de servicio de Google no tiene espacio en «Mi unidad», y
  una llave de Google Cloud en Supabase sería una credencial más que cuidar.
  - La Edge Function `jdn-drive` es la única que le habla, con un secreto. La
    URL y el secreto viven en la bóveda (`jdn_drive_leer()` y
    `jdn_drive_guardar()`, cerradas a todos menos la service role) y los pone
    administración desde la página, con «Conectar con Drive»: **se prueban
    antes de guardarlos**. El secreto lo genera `configurar()` en el Apps
    Script; no está escrito en ningún archivo.
  - La función comprueba la sesión, el `aal2` y `is_admin` **antes** de leer la
    bóveda: son cédulas de menores de edad.
  - **La hoja «Resumen - <comité>»** (una hoja de cálculo de Google en la
    carpeta del comité, que se descarga como Excel) tiene una fila por
    persona: cuándo, nombre, si es atleta, paratleta o entrenador, sexo,
    categoría, identificación, nacimiento, teléfono, correo, cantón, cómo
    llegó y el enlace a su carpeta. Si la persona vuelve a mandar la ficha,
    se cambia su fila (por la identificación), no se agrega otra. Lo que
    empieza con «=», «+», «-» o «@» se escribe con un apóstrofo delante: en
    una hoja de cálculo eso sería una fórmula. Si la hoja falla, los archivos
    ya quedaron guardados.
  - Al cambiar el puente, se pega el código nuevo y se publica como «Nueva
    versión» de la misma implementación (la URL no cambia). La primera vez con
    la hoja, Google pide el permiso de las hojas de cálculo.
  - Volver a mandar la ficha de la misma persona usa **la misma carpeta** y
    manda a la papelera los archivos con el mismo nombre: nunca quedan dos
    fichas distintas. El `LockService` evita dos carpetas si se manda dos veces
    seguidas.
  - Con el servicio avanzado «Drive API» agregado al Apps Script, también se
    guarda la ficha **en PDF** (convertida a Documento de Google y exportada),
    lista para imprimir. Sin él, queda solo el .docx, que se imprime igual.
- **Las imágenes se guardan en JPEG** (las pide así el ICODER), pasadas por un
  `<canvas>` en el navegador y achicadas a 2000 px por lado: la foto de un
  celular baja de varios MB a unos cientos de KB y el envío cabe holgado.
- **No se guarda nada en la base**: la carpeta del Drive es el registro. La
  descripción de la carpeta dice quién la guardó, cuándo y qué versión de la
  Política de privacidad aceptó la familia (la casilla de la página; Google
  Drive está en la lista de proveedores).

## La inscripción del Metropolitano 2026

`inscripcion-metropolitano.html` (pública, sin cuenta) inscribe al **XLVII
Torneo Internacional Metropolitano 2026** de la FCA (del 26 al 30 de
diciembre, en el Estadio Nacional), con las reglas de sus bases
(`fcacostarica.com/wp-content/uploads/2026/08/Bases-Metropolitano-2026-2.pdf`).
Quien administra ve lo que llega en `metropolitano-inscritos.html` (en la
lista de `js/paginas-admin.js`, zona Contenido). Verificador:
`node herramientas/verificar-todo.js metropolitano`.

- **El ID FIDE se busca mientras se escribe.** El nombre (o el ID) va a la
  Edge Function `pareo-listas-elo`, la misma de Pareo Integral, porque
  ratings.fide.com no deja leerse desde el navegador; se espera 650 ms sin
  teclear y lo ya buscado no se vuelve a pedir (el freno de esa función es de
  60 búsquedas por IP en una hora). La persona **toca su nombre**: eso llena el
  ID, la federación, el título y los tres Elo, y el nombre y los apellidos
  (FIDE escribe «Apellido, Nombre»). Si la fecha de nacimiento no cuadra con el
  año que dice FIDE, se avisa. Sin ID FIDE se piden el nombre completo, el
  documento, la fecha de nacimiento y el correo, que es lo que la FCA necesita
  para tramitarlo; a quien es de otro país se le dice que el ID lo pide su
  federación.
- **En qué puede jugar sale del Elo FIDE estándar y del año de nacimiento**:
  A con 1900 o más, B con menos o sin Elo, U14 nacidos desde el 1/1/2012, y el
  blitz abierto. A, B y U14 se juegan a la vez: se elige uno (o ninguno, solo
  el blitz). Los que no puede jugar se ven, apagados y con el porqué. Si solo
  puede uno, se marca solo.
- **El monto sale solo y lo vuelve a calcular la base**: A $75, B $45, U14 $35,
  blitz $12 (PayPal: 79,88, 47,93, 37,28 y 12,78, que ya traen su comisión);
  del 17 al 20 de diciembre, +30 % en los clásicos; mayores de 65 al 26 de
  diciembre, −10 % en los clásicos; GM, IM y WGM, gratis (y sin pedirles
  comprobante). En colones, a ₡460 por dólar. Los clásicos cierran el 20 y el
  blitz el 26 (hora de Costa Rica).
  - **Lo que las bases no dejan claro y se decidió así** (para confirmarlo con
    la FCA): el recargo no se cobra en el blitz (cierra aparte); «mayores de 65»
    se leyó como 65 cumplidos; a los titulados no se les cobra tampoco el
    blitz.
- **Las reglas están escritas dos veces, a la fuerza**: `js/metropolitano-reglas.js`
  (la cortesía de la página) y `public.metropolitano_inscribir()` (la que
  decide). `verificar-metropolitano.js` lee la última migración que define la
  función y comprueba que cada precio, fecha, tope y porcentaje sea el mismo de
  la página. Se rompió a propósito el precio del A y el tope de Elo solo en la
  página, y saltaron. Si la FCA cambia una cifra, se cambian las dos.
- **Sin recargo para quien se apuntó a tiempo por otro lado** (pedido del
  dueño, 17/12/2026: «habían inscrito pero no llenado el formulario», y luego
  «poder modificarlo manualmente en caso de que pase de nuevo»). Los ID FIDE de
  `public.metropolitano_sin_recargo` no pagan el 30 % de la tardía.
  Administración los agrega y quita en `metropolitano-inscritos.html` («Sin
  recargo por inscripción tardía»), que dice además si ya se inscribió y con
  cuánto. La tabla no se escribe desde afuera: la escriben
  `metropolitano_sin_recargo_poner()` y `_quitar()` (solo `soy_admin()`), y
  la anota la bitácora. La base cobra con la tabla:
  `interno.metropolitano_persona()` y `interno.metropolitano_torneos_cambio()`
  (lo que se agrega y lo que se quita). El formulario pregunta
  `metropolitano_sin_recargo_es(p_fide)` (abierta a `anon`, solo dice sí o
  no de un ID, como `fca_licencia_estado`) al elegir el nombre en FIDE, y le
  pasa `sinRecargo` a `precio()`. Va por ID FIDE porque es lo que identifica a
  cada jugador y no se inscribe dos veces. **La lista vale para lo que se
  inscribe después de agregar a alguien**: a quien ya se inscribió con el
  recargo se le corrige el monto en tesorería («Corregir los datos del
  cobro»); así se hizo con Juan Marvez (MET-0442) y Carlos Murillo (MET-0444),
  con el motivo en `cobro_a_mano`. La primera versión (migración
  20261218000147) tenía la lista escrita en la función y en la página; la
  reemplazó la tabla (20261218001250) la misma noche.
- **Cuánto se recaudó por el recargo** (pedido del dueño, 19/12/2026): la
  casilla «Recargo por inscripción tardía» de las cifras de
  `metropolitano-inscritos.html`. La base no guarda el recargo aparte, así que
  se saca de lo que quedó en cada fila (`R.recargoTardia()`): jugadores que se
  inscribieron del 17 al 20 (día de Costa Rica) en un clásico; el 30 % de cada
  clásico con el −10 % senior, al precio de PayPal si pagó por PayPal, con el
  código de la inscripción y el IVA que se le cobró. Lo que pagó por los
  torneos sale del desglose; si se parece más al precio sin recargo (estaba en
  la lista o tesorería corrigió el monto), da 0. El número grande es lo de los
  pagos verificados; debajo, lo que falta revisar; al tocarla, quiénes son.
  Con los datos del 19/12: 11 de 21 jugadores tardíos lo pagaron.
- **Todos los montos de `metropolitano-inscritos.html`, también en colones**
  (pedido del dueño, 19/12/2026): las cifras, sus listas, proveedores y
  limpieza, el balance y el resumen por delegación, con `R.ambos(usd, crc)`
  («$50.00 (₡25 000)»). Los colones de lo cobrado no salen del tipo de cambio
  de hoy: son el `monto_crc` guardado o, para una parte (IVA, comidas,
  parqueo, recargo), el tipo de cambio de esa inscripción (`R.crcDe()`). Solo
  lo fijado en dólares (premios, árbitros, lo anotado en dólares) va al de hoy.
- **Los códigos de descuento, en su ventana** (pedido del dueño, 19/12/2026),
  igual que «Títulos y normas» y el resumen por delegación: la ficha «Códigos
  de descuento» abre `<dialog id="codigos-ventana">`.
- **La persona valida su información en el gafete, antes de mandar.** «Revisar
  mi inscripción» esconde el formulario y enseña «Bienvenido/a al Torneo
  Metropolitano 2026» con su gafete (frente y dorso) y el resumen de todo lo
  que llenó. Sin marcar «Revisé mi información y está correcta» no se manda, y
  la base exige `validado` y guarda `validado_en`. Recién al confirmar se suben
  los archivos: un formulario abandonado no deja fotos subidas.
- **El gafete es el de `gafetes.html`** (el del Centroamericano): lo dibuja
  `js/gafetes-dibujo.js`, la misma función para la pantalla y para el PDF.
  `js/metropolitano-gafete.js` solo tiene el diseño del Metropolitano (título,
  un color por torneo, el horario de su categoría en el dorso, el QR a las
  bases, el código MET-0001 abajo) y pasa una inscripción a la fila del dibujo.
  Para este gafete el dibujo aprendió dos cosas, que `gafetes.html` no usa:
  la **foto** de la persona (`g.foto`, en un marco de pasaporte donde iba la
  mascota; su fondo no se comparte con nadie) y `fondoJpeg()`, que antes vivía
  en `js/gafetes.js`. Después de enviar, la persona lo descarga en PDF (300
  dpi, letras en curvas); administración lo vuelve a armar desde la lista.
- **El gafete del Metropolitano mide 5,5 × 9 cm, vertical** (pedido del
  dueño, 29/11; antes era de 10 × 14, como el del Centroamericano). Es el
  mismo diseño: `medidas()` de `js/gafetes-dibujo.js` lo lleva a esa medida,
  y todo cabe (el horario más largo, 12 renglones, y nombres de dos
  apellidos). El QR va con `qrEscala: 1.25`, como el de 5,5 × 9,5 de la PZ:
  a la escala del ancho quedaba de 14 mm y costaba leerlo con el celular.
  Primero se armó acostado (9 × 5,5) por un malentendido; el dueño aclaró
  que es vertical.
- **La base decide todo.** El público no toca la tabla
  (`metropolitano_inscripciones`, sin permisos para `anon`, RLS de lectura
  solo para `soy_admin()`); escribe con `metropolitano_inscribir(p jsonb)`, que
  valida cada campo, recalcula torneo y monto, exige que la foto y el
  comprobante existan en el bucket, pasa por el freno de los formularios
  (`frenar_envio_publico('formulario', 'metropolitano-2026', correo)`) y suma
  uno propio de 8 inscripciones por correo al día (una familia inscribe a
  varios con el mismo). **Un ID FIDE o un documento no se inscribe dos veces**:
  lo garantizan dos índices únicos (sobre las activas), y una anulada lo
  libera. El monto que se le dijo es acta: se guarda.
- **La foto de cada persona y el comprobante van al bucket privado `metropolitano-2026`**: el
  público solo sube (a `foto/` o `comprobante/`, y mientras se recibe,
  `metropolitano_recibe()`), y solo administración lee.
- **Revisar un pago** (por revisar, verificado, rechazado, sin costo) o anular
  una inscripción es `metropolitano_revisar()`, solo administración, y queda
  en la bitácora: la tabla lleva `interno.auditar('pago_estado', 'estado',
  'monto_usd', 'torneos')` y está en `VIGILADAS`.
- **Lo que se pide, además de lo que pidió el dueño del sitio**: nacionalidad y
  país donde vive (vienen de otros países), tipo de documento (cédula, DIMEX,
  pasaporte), teléfono con código de país, club, sexo (los premios de mejor
  femenina), la persona responsable si es menor, un contacto de emergencia, la
  llegada y la salida con el vuelo y si necesita traslado, el tipo de
  habitación y los acompañantes, la dieta o alergias, la condición de atleta
  sordo o ciego (los premios de las bases, con los contactos de las
  asociaciones que validan) o silla de ruedas, la factura a otro nombre, la
  referencia y la fecha del pago, y tres casillas: las bases, el uso de la
  imagen que anuncian las bases y los datos (con la política de privacidad).
- **Se inscriben jugadores, entrenadores, acompañantes y delegados** (`rol`;
  lo pidió el dueño del sitio). Solo el jugador elige torneo y paga; el
  entrenador pone su ID FIDE si tiene (va en el gafete) y el acompañante ni lo
  ve. Todos llevan foto, gafete, contacto de emergencia y logística. El color
  del gafete y su franja dicen el torneo del jugador o el rol de los demás.
- **La inscripción de grupo, con su delegado.** «Un grupo o delegación» abre
  el nombre de la delegación y la tarjeta del delegado (que puede no jugar,
  jugar o ser también entrenador: `es_delegado`), y los botones «+ Jugador»,
  «+ Entrenador» y «+ Acompañante», hasta 80 personas. A cada persona nueva se
  le copia del delegado la nacionalidad, el viaje, el hospedaje y las comidas,
  y la emergencia la atiende el delegado; todo se puede cambiar en su tarjeta.
  El correo y el teléfono de los integrantes son opcionales: se le escribe al
  delegado. Hay un solo pago, por el total; si se pagó en partes, se suben
  todos los comprobantes (hasta 10; ver «Un envío puede tener varios
  comprobantes»).
  - **Todo el grupo o nadie.** `metropolitano_inscribir()` recibe `personas`
    (una en la individual) y valida a cada una con
    `interno.metropolitano_persona()` antes de guardar a ninguna; si una falla,
    el mensaje dice cuál («Persona 3 (Ana Mora): falta la foto»). Un mismo ID
    FIDE dos veces en el grupo choca con el índice único y tampoco se guarda
    nadie. Los integrantes comparten `grupo` y `delegacion`.
  - El freno cuenta el grupo como UN envío; el tope de 8 por correo al día es
    solo para las inscripciones sueltas (una familia con varios hijos).
  - **Cómo se aplicó** (para quien restaure): `20261104064500_metropolitano_grupos_roles`
    se corrió a mano en el SQL Editor, porque el servidor de Supabase pedía
    confirmar el `drop trigger` del primer borrador y nadie contestó; en
    `schema_migrations` quedó anotada con una nota y su texto está en el
    archivo. Su nombre se adelantó a 064500 para que quede ANTES de
    `20261104065139_metropolitano_sin_modo`, que se aplicó después y la
    corrige (un envío sin `modo` dejaba `es_delegado` en NULL; lo encontró la
    prueba impersonando a `anon`). Esa corrección nombra a la primera por su
    nombre de borrador, 20261104070000: es la misma.
- **El permiso de publicidad va en cada tarjeta y no es obligatorio**
  (`acepta_publicidad`): autoriza que la FCA use el nombre de esa persona y la
  foto que se adjunta en el formulario en la publicidad del torneo (desde el
  1/12/2026 el texto no nombra a Ajedrez Integral, pedido del dueño, y dice
  que es esa foto y no otra). Es distinto del aviso
  de las bases sobre las fotos del evento (que sí se acepta para inscribirse):
  un permiso que hay que dar para poder inscribirse no es un permiso. En la
  lista de inscritos se filtra por él, para saber de quién se puede usar la
  foto.
- **La página lleva el diseño de las bases**: las hojas de arriba y de abajo,
  el logo «Metropolitano · International Tournament» con el Estadio Nacional y
  su azul marino (`img/metropolitano-2026/`, sacados del PDF de las bases con
  `pdfimages`, las hojas compuestas sobre blanco), y los colores de sus hojas
  en cada torneo y cada rol, todos con 4,5:1 o más contra el blanco. El gafete
  lleva el logo del Metropolitano y el de la FCA arriba, la foto en un marco de
  pasaporte de 3,3 × 4,2 cm, y las hojas en la tira de abajo del frente
  (`imagenes.cintaFrente` del dibujo, que el del Centroamericano no usa).
- **Escribir el nombre carga el ID FIDE** (lo pidió el dueño del sitio): con
  el nombre y los apellidos llenos, se busca solo en FIDE como «Apellidos,
  Nombre», sin tildes (lo que mejor encuentra su buscador: «Angulo Cubero,
  Oscar» da uno; «Oscar Angulo», 2696). Si hay una sola persona se carga sola
  y se dice debajo de los nombres; si hay varias, salen ahí para tocar la
  correcta. El nombre queda como lo escribió la persona: FIDE no lleva tildes.
  El buscador de arriba sigue para buscar por el ID o por un solo apellido.
  Antes de esto la búsqueda no encontraba a nadie desde Costa Rica: ver «El
  buscador de FIDE se fija en us-west-1» en `juegos-y-torneos.md`.
- **La factura electrónica pide los datos del receptor de Hacienda**: tipo de
  identificación (física de 9 dígitos, jurídica de 10, DIMEX de 11 o 12, NITE
  de 10 o extranjero no domiciliado), el número sin guiones, nombre o razón
  social, nombre comercial, el correo para recibirla y uno de copia, teléfono,
  el código de actividad económica si lo tiene, y provincia, cantón, distrito
  (la división del TSE de `js/division-territorial.js`, en cascada) y otras
  señas, que no se piden al extranjero. Los valida también la base,
  `interno.metropolitano_factura()`, y el error dice «Factura electrónica: …».
- **Con factura, el IVA del 13 % lo asume quien se inscribe** (lo decidió la
  FCA): se suma persona por persona, redondeado a céntimos, en la página
  (`IVA` de `js/metropolitano-reglas.js`) y en la base, y el verificador
  compara las dos. `monto_usd` es el total con IVA y `iva_usd` cuánto de eso es
  IVA. Sin nada que cobrar (un titulado, un grupo sin jugadores) no se ofrece
  la factura.
- **Las descargas de administración**: el CSV entero (punto y coma y BOM) y
  una «lista para gafetes y Pareo» con las columnas que entienden
  `gafetes.html` y la carga de jugadores de Pareo Integral.

### El seguro, la exoneración y el ID FIDE según de dónde viene

Pedido del dueño (4/11):

- **Una cuarta casilla obligatoria, «Seguro y responsabilidad»**: quien
  inscribe declara que cada persona tiene su póliza de gastos médicos y de
  accidentes (y, si viene de otro país, su seguro de viaje), que su costo no
  es de la organización, que cada una asume los riesgos de la competencia, el
  viaje y la estadía, y exime a la FCA, a la organización, al cuerpo arbitral
  y a Ajedrez Integral de toda responsabilidad por accidentes, lesiones,
  pérdidas o daños, renunciando a cobrarles gastos o a demandarlos **salvo en
  lo que la ley no permita renunciar**. Esa salvedad va a propósito: en Costa
  Rica una cláusula que exime de todo (también del dolo o la culpa grave) se
  cae entera; con ella, vale lo demás. Es un borrador para que lo revise el
  comisionado de asuntos jurídicos de la FCA.
- **La base la exige** (`acepta_seguro` en `metropolitano_inscribir()`,
  migración 20261104170602) y guarda qué texto se aceptó
  (`exoneracion_version = 'metropolitano-2026-v1'`). **Si el texto cambia, se
  sube la versión** en la función: así se sabe qué firmó cada quien. La página
  del torneo lo dice en «Lo esencial del reglamento».
- **El ID FIDE según de dónde viene** (la pregunta «¿De dónde viene?» de cada
  tarjeta): de Costa Rica casi nadie sabe su ID, así que se escribe el nombre y
  el ID se busca y se carga solo; el buscador aparece de respaldo solo si por
  el nombre no se encontró. De otro país, primero el ID FIDE (solo el número,
  y solo vale la coincidencia exacta), y el nombre se llena con el de FIDE y
  queda **bloqueado** (`readOnly`), para que salga el nombre real.
- **El bloqueo es de la página, no un candado**: la base no tiene la lista de
  FIDE para comprobarlo. Por eso guarda `nombre_fide` (el nombre que trajo la
  búsqueda), y la lista de inscritos avisa con «⚠ En FIDE se llama …» cuando
  el inscrito no coincide, con el enlace a su perfil de FIDE para confirmarlo.
- **«¿De dónde viene?» va arriba de cada tarjeta, para todos los roles**
  (también acompañantes y delegados, que no tienen ID FIDE). De Costa Rica no
  se pide el viaje (llegada, salida, vuelo, traslado): se pide la **provincia
  y el cantón** donde vive, de la División Territorial del TSE
  (`js/division-territorial.js`), para las estadísticas; la base los guarda
  en `provincia` y `canton` (migración 20261104172333) y no guarda viaje de
  quien vive aquí. La lista de inscritos los cuenta por provincia y los saca
  en el CSV. A las personas que agrega el delegado se les copia de dónde
  viene, como el hospedaje.
- **No hay habitaciones individuales.** Con hospedaje, la tarjeta dice que
  las habitaciones son compartidas, se elige con quién se prefiere
  (`organizacion`: con quien asigne la organización; `compartida`: con su
  familia, su delegación o sus acompañantes) y hay que marcar
  `acepta_compartir`. **Cada acompañante que viene con la persona** (el número
  de «Acompañantes que vienen con esta persona») lleva sus datos: nombre
  completo, documento, fecha de nacimiento y parentesco
  (`acompanantes_detalle`). La base rechaza la habitación individual, la
  falta de la aceptación y los acompañantes sin sus datos (migración
  20261104172925).
- **La exoneración cambia según de dónde vienen**: a los nacionales se les
  pide solo la póliza que cubre el evento; si en la inscripción viene alguien
  de otro país, además su seguro de viaje. El texto lo arma `pintarSeguro()`
  y cubre también a los acompañantes y al hospedaje; la base guarda cuál se
  aceptó (`exoneracion_version`: `metropolitano-2026-v2-nacionales` o
  `metropolitano-2026-v2-con-extranjeros`, según el `origen` de cada
  persona). Desde el 17/12 la póliza se recomienda (ver abajo) y la versión
  es `v3`.

### La póliza se recomienda, no se exige (17/12/2026)

Un jugador inscrito escribió que no tenía la póliza de gastos médicos y de
accidentes, que no quería que su declaración valiera, y señaló que se exigía
un seguro sin ofrecer cómo conseguirlo ni verificarlo. La organización lo
dejó jugar sin ella, y el dueño eligió, para tratar a todos igual,
**recomendarla en vez de exigirla** (de tres opciones: recomendarla, que la
organización contrate una póliza colectiva del INS, o exigirla y pedir el
número de póliza).

- **La póliza de gastos médicos y de accidentes se recomienda** y no es
  obligatoria. En Costa Rica la emergencia la atiende la CCSS, y una casilla
  sin verificación era una declaración, no un requisito.
- **El seguro de viaje de quien viene de otro país sigue siendo obligatorio**:
  quien inscribe declara que lo tiene.
- **La casilla «Seguro y responsabilidad» sigue siendo obligatoria**: ahora
  es sobre todo la exoneración, con su «salvo en lo que la ley no permita
  renunciar», que es lo que la sostiene (una cláusula que exime también del
  dolo o la culpa grave no vale).
- Cambió el texto, así que la base guarda `metropolitano-2026-v3-nacionales`
  o `-v3-con-extranjeros` (migración 20261217193207). Las inscripciones
  anteriores conservan su `v2`. La página del torneo (preguntas, reglamento,
  «Para el torneo») dice lo mismo en los tres idiomas.
- El texto final sigue pendiente de revisión por el comisionado de asuntos
  jurídicos de la FCA.

### Un formulario más amigable: pasos, errores en su campo, borrador e idiomas

Pedido del dueño: «¿cómo podemos hacer el formulario más amigable?», y las seis
mejoras de una vez. Era una sola página larguísima que, al fallar, decía solo
el primer error «(y 12 cosas más)» y llevaba hasta él; una delegación de
quince personas perdía todo si se cerraba la pestaña, y la inscripción la
llenan delegaciones de afuera que no leen español.

- **Por pasos** (1 Quién se inscribe, 2 Torneos, 3 Viaje y estadía, 4 Pago y
  confirmar; eran cinco hasta «Más corto», abajo), con la barra de avance arriba y, abajo y siempre a la vista
  (`#barra`, `position: sticky`), el total y «Atrás / Siguiente». No hay un
  formulario por paso: cada bloque lleva `data-paso="N"` (la tarjeta de una
  persona, `"1 2 3"`, y adentro cada parte el suyo) y el CSS
  (`.metro-pasos[data-paso-actual]`) esconde lo que no es del paso. Por eso
  «Ver todo en una página» es solo quitar el atributo: se recuerda en el
  aparato (`metro_todo_v1`), y `?todo=1` lo abre así sin recordarlo (lo usa
  el verificador para las pruebas de antes, que llenan todo de corrido).
- **«Siguiente» revisa solo los pasos que quedan atrás**, con las mismas
  reglas de siempre (`recogerErrores()`, que junta lo de `armar()` de cada
  persona, el parqueo y el pago); el paso de cada error es el del bloque
  donde está su campo (`pasoDe`). Avanzar tocando un paso de arriba revisa
  igual. «Revisar la inscripción» revisa todo y lleva al paso del primero.
- **Lo que falta, todo junto y en su campo**: arriba, la lista entera
  (`#errores`, cada cosa un botón que lleva a su paso, abre su tarjeta y lo
  plegado y le pone el foco); y debajo de cada campo su frase
  (`p.metro-error`), con `aria-invalid` y en su `aria-describedby`. Al
  corregirlo, la frase se va de los dos lados. `#msg` junto al botón sigue
  diciendo lo mismo de antes («… (y N cosas más)»).
- **En una delegación, cada tarjeta se pliega** («Plegar / Abrir», con
  `aria-expanded`) y su título dice «✓ Completa» o «Faltan N datos». Al
  agregar a alguien, las demás se pliegan solas.
- **Lo opcional, plegado**: la alimentación y «Condición y accesibilidad» son
  un `<details>` que dice en su título qué tiene («(no requiere)»,
  «(desayuno, cena)») y se abre solo si ya tiene algo o si adentro hay un
  error. El seguro y la responsabilidad: una frase corta en la casilla y el
  texto entero en «Leer el texto completo» (`#acepta-seguro-texto`, el mismo
  que arma `pintarSeguro()` y cuya versión guarda la base).
- **El borrador, en el aparato** (`localStorage`, `metro_borrador_v1`): todo
  lo escrito de cada persona (`estado()` / `restaurar()` de su tarjeta), la
  delegación y el pago, **sin las fotos, los documentos ni el comprobante**
  (no caben y no deben quedar ahí) **ni las casillas de aceptar**, que se
  vuelven a marcar. Se guarda al escribir y al cerrar la página; al volver,
  «Tienes una inscripción a medio llenar» ofrece «Seguir donde quedé» o
  «Empezar de nuevo» (mientras no se elige, no se pisa). Se borra al
  mandarla; uno de más de 60 días se ignora. No hay aviso del navegador al
  cerrar (`beforeunload`): con el borrador no se pierde nada, y el sitio no
  usa los diálogos del navegador. La política de privacidad lo dice.
- **En el celular**: el correo y el teléfono con su `autocomplete` y su
  teclado; el nombre sigue con `autocomplete="off"` porque abajo sale la
  lista de FIDE.
- **En inglés y en francés**, con el mismo botón de idioma de la página del
  torneo (`js/idioma-pagina.js`, la misma clave `metro_idioma_v1`: quien lo
  eligió allá llega con su idioma). Los textos están en
  `js/inscripcion-metropolitano-en.js` y `-fr.js`, más el encabezado y el pie
  de `js/metropolitano-en.js` y `-fr.js`. Lo que se arma con datos («Faltan
  3 datos», «1. Ana Mora: Falta el sexo.», «Paga ₡14 950 por SINPE Móvil:»,
  las fechas del resumen) se traduce con **patrones**, nuevos en
  `idioma-pagina.js`: si un texto no está en el mapa, una RegExp que calza
  con el texto entero arma su traducción, y una función puede traducir un
  pedazo con `t()`. Para eso cada frase que se junta con otra va en su propio
  `<span>` (los avisos del total, las frases de un mismo campo). Las fechas y
  los nombres de los países (`Intl.DisplayNames`) se pintan en el idioma de
  ahora; las provincias y los cantones son nombres propios
  (`data-no-traducir`); las condiciones del hospedaje las pinta en cada
  idioma `js/metropolitano-hospedaje.js`.
- **Lo que se manda y se acepta sigue en español**: la base guarda las
  claves de siempre (`B`, `sinpe`…) y la versión del texto en español; el
  inglés del seguro dice que es una traducción para entenderlo.
- **El traductor no se traduce a sí mismo**: su propio cambio vuelve por el
  `MutationObserver`, y un patrón calzaba con el texto ya traducido (salía
  «personne sans nom  :», con dos espacios, y al volver al español quedaba
  el francés como «original»). Ahora recuerda lo que puso (`puestos`) y no lo
  toca otra vez. También anota lo que queda igual en los dos idiomas
  («PayPal», «Total: $45.00»), y `IdiomaPagina.actual.traducidos()` le dice
  al verificador qué nodos ya están en el idioma.
- `verificar-metropolitano.js` llena una inscripción entera **en inglés y por
  pasos** (Siguiente que no avanza y dice todo, la frase en el campo que se
  va al corregir, el resumen y la confirmación), revisa en cada paso que nada
  quede en español (un nodo que el idioma no tocó y no está en el mapa; los
  datos de prueba no cuentan), prueba el borrador en un aparato aparte y un
  grupo a medias en francés con el aviso de quitar a alguien. Se rompió a
  propósito el mapa (una entrada menos) y el guardado del borrador, y saltó.

### Más corto: no se pide lo que ya se sabe (24/11/2026)

Pedido del dueño: «hazlo más corto y fácil de llenar para que no sea tan
tedioso», y enseguida «pero que pida toda la información necesaria». Así que
**no se quitó ningún dato que guarde la base**: se dejó de preguntar lo que ya
se sabe o lo que se escribía dos veces. Todo es de la página
(`js/inscripcion-metropolitano.js`); la base y lo que se manda no cambian.

- **«País donde vive» solo para quien viene de otro país** (desde el
  29/11/2026 no se pregunta a nadie: ver «Los de otro país en un grupo»). Quien marca «De
  Costa Rica» vive en Costa Rica: el campo se esconde (`[data-caja-pais]`) y
  se manda «Costa Rica». La nacionalidad sí se sigue preguntando (hay
  extranjeros que viven acá).
- **Lo que dice FIDE se llena solo, si está vacío**: un título femenino
  (WGM, WIM, WFM, WCM) pone el sexo en femenino, y a quien viene de afuera, su
  federación pone la nacionalidad. Lo que escribió la persona manda. (La
  búsqueda de FIDE no trae el sexo: ver `leer-listas.ts`.)
- **Al menor, «Es la misma persona responsable de arriba»** en el contacto de
  emergencia (`emer_es_resp`), marcado en la inscripción de una persona: los
  campos de la emergencia se esconden y se manda la emergencia con el nombre,
  el parentesco y el teléfono del responsable. En un grupo viene sin marcar,
  porque la emergencia de cada integrante ya es el delegado (`copiarDe`).
- **Pago y confirmar en un solo paso**: cuatro pasos en vez de cinco.
- **Las bases y las fotos del torneo, en una casilla**: las dos eran «lo que
  dicen las bases». `#acepta-reglamento` manda `acepta_reglamento` y
  `acepta_imagen`, que la base sigue exigiendo por separado. Los datos
  personales (con su enlace a la política de privacidad) y el seguro siguen
  en su propia casilla: son otra cosa y se aceptan aparte. El permiso de
  publicidad sigue opcional y en la tarjeta de cada persona.
- **Lo opcional de la factura, plegado** («Más datos de la factura
  (opcionales)», `#fac_mas`): nombre comercial, correo de copia, teléfono y
  código de actividad. Se abre solo con un error adentro o si el borrador ya
  traía algo.
- La entrada del paso 1, de dos párrafos a uno.

`verificar-metropolitano.js` lo prueba (el país que no se pregunta, el sexo
de la WCM, la emergencia que se manda con los datos del responsable, las dos
aceptaciones de una casilla, la factura plegada y «Step 4 of 4: Payment and
confirmation»). Se rompió a propósito la emergencia del menor, y saltó.

#### El responsable de un menor en un grupo es el delegado (5/12/2026)

Pedido del dueño: al subir un grupo de menores, cada tarjeta pedía «nombre y
teléfono de la persona responsable»; en un grupo, de los menores responde el
delegado o encargado, igual que en una emergencia.

- A quien no es el delegado, la caja del responsable dice que es el delegado
  o encargado (`[data-resp-delegado]`) y sus campos pierden el asterisco
  (`[data-ast-resp]`). **Vacía** no da error y se manda `responsable` con el
  nombre y el teléfono del delegado y el parentesco «Delegado o encargado del
  grupo»; **a medias** (nombre sin teléfono) sí se pide completar.
- La base no exigía el responsable: el cambio es solo del formulario.

`verificar-metropolitano.js` lo comprueba en la jugadora del grupo.

**Después, el mismo día (5/12/2026), ni la caja:** pedido del dueño, «que en
el formulario grupal no pida esto, para eso es el delegado». En un grupo:

- **A quien no es el delegado, `[data-caja-responsable]` ya no sale**, aunque
  sea menor, y siempre se manda `responsable` con los datos del delegado y el
  parentesco «Delegado o encargado del grupo» (lo que hubiera quedado escrito
  en los campos escondidos se ignora). Se quitó `[data-resp-delegado]`. Al
  delegado menor de edad sí se le sigue pidiendo su responsable.
- **La caja de la emergencia (`[data-caja-emergencia]`) no sale a nadie del
  grupo**, tampoco al delegado: la emergencia ya era el delegado. Se quitó el
  párrafo `[data-emer-delegado]` que lo explicaba (la entrada del modo grupo
  ya lo dice).

#### Al acompañante no se le pide foto (5/12/2026)

Pedido del dueño: «que el acompañante no le pida foto a ninguno». La foto ya
era opcional para el entrenador y el acompañante; ahora al acompañante ni se le
muestra: `[data-caja-foto]` se esconde con el rol `acompanante`, no se sube
aunque se hubiera elegido antes de cambiar el rol, y su gafete sale sin foto.
En «Mi inscripción» tampoco se le ofrece cambiarla. Al entrenador se le sigue
ofreciendo, opcional. La base ya la aceptaba vacía. `verificar-metropolitano.js`
lo comprueba.

#### Los nacionales, en colones, y el tipo de cambio del BCCR (5/12/2026)

Pedido del dueño: «a los nacionales aplicar en colones, no hacer conversión de
dólares. La licencia es 5000 colones y el parqueo 1500 colones por día, nada de
convertir a dólares para no fallar. El tipo de cambio de los dólares, cuando se
aplique, hacerlo al tipo de cambio del banco central».

- **El tipo de cambio ya no es ₡460 fijo**: es el de referencia de **venta**
  del BCCR del día, como lo publica Hacienda
  (`api.hacienda.go.cr/indicadores/tc/dolar`). La base lo guarda en
  `metropolitano_tipo_cambio` con el cron `metropolitano-tipo-cambio` (cada
  hora, por pg_net; si Hacienda no contesta, se queda el último) y lo da
  `interno.metropolitano_tc()` (sin ninguno, ₡460). `metropolitano_inscribir()`
  e `interno.metropolitano_parqueo_usd()` lo usan en lugar de 460, y cada
  inscripción guarda el suyo en `tipo_cambio` (tesorería lo muestra y lo usa al
  corregir un cobro). Migraciones `20261206011239_metropolitano_tipo_cambio_bccr`
  y `20261206011456_metropolitano_tesoreria_tipo_cambio`.
- **La página lo lee de la base** (`metropolitano_tipo_cambio()`) y lo fija con
  `R.fijarTipoCambio()`; `R.TIPO_CAMBIO` es un getter. Mientras no llega (o sin
  base), ₡460. La página pública de costos lo lee igual y vuelve a pintar.
- **`R.precio()` da cada línea también en colones (`l.crc`) y `ivaCrc`**: el
  parqueo y la licencia exactos (₡1 500 por día, ₡5 000), sin pasar por
  dólares; los torneos, las comidas, el código y el IVA, al tipo de cambio. El
  redondeo se reparte (a la línea en dólares más grande) para que las líneas
  sumen justo `crc`, el mismo total que guarda la base.
- **Quien es de Costa Rica (o paga en colones) ve todo en colones**
  (`enColonesAhora()`): cada línea, el IVA, el total y la barra, sin el «($…)»;
  el plato, sin su precio en dólares; y una nota dice a qué tipo de cambio se
  pasó lo que las bases ponen en dólares. Quien paga en dólares lo ve en
  dólares.

`verificar-metropolitano.js` lo prueba: el doble contesta
`metropolitano_tipo_cambio` con ₡460 (así las cuentas de siempre siguen
iguales) y las comprobaciones esperan colones; y con ₡445,26, las líneas
(₡15 584, ₡5 343, ₡3 000 y ₡5 000) suman justo el total, también con recargo,
senior, código e IVA.

#### El pago por SICOP (5/12/2026)

Pedido del dueño: «agregar la opción de que se hará por SICOP, eso sí si el
delegado es nacional. Si es por SICOP, que no pida muchos datos, ya que el
tesorero se encargará de todo el proceso».

- **`sicop` es un método más de `R.METODOS`** (`soloGrupoNacional: true`), en
  colones. El formulario lo muestra solo con `sicopPosible()`: grupo, no solo
  parqueo, y el delegado marcó «De Costa Rica» (al agregar personas a un grupo
  ya enviado, `AGREGAR.delegado.origen === "cr"`; por eso
  `metropolitano_mi_inscripcion` ahora manda el `origen` del delegado). Si deja
  de cumplirse con SICOP elegido, `totales()` lo quita.
- **Por SICOP solo se pide la institución que paga** (`#sicop_institucion`,
  va en `pago_referencia`). `#caja-comprobante` (referencia, fecha, hora y
  comprobantes) y `#caja-factura-todo` se esconden; no se suben comprobantes y
  se mandan `pago_fecha`/`pago_hora` nulos. `quiereFactura()` da falso con
  SICOP, así que **el total no lleva el IVA de la factura**: la factura la
  hace el tesorero en SICOP.
- La página pública de costos no lista SICOP (es solo del formulario de
  grupo). Tesorería, inscritos, «Mi inscripción» y el PDF lo nombran «SICOP
  (institución pública)» por `R.METODOS`.
- **La base lo exige igual** (migración `20261206003312_metropolitano_pago_sicop`):
  el `check` de `pago_metodo` acepta `sicop`; `metropolitano_inscribir()` lo
  rechaza fuera de un grupo o si el delegado no es de origen `cr`, pide la
  institución (3 letras o más), no pide comprobante ni fecha y no guarda la
  factura; `metropolitano_tesoreria_cobro` lo acepta al corregir el cobro. La
  inscripción queda `por_revisar` hasta que tesorería la marque pagada.

`verificar-metropolitano.js` lo comprueba: SICOP aparece en el grupo con
delegado de Costa Rica (y esconde comprobante, fecha y factura), y no aparece
a una persona sola ni al agregar a un grupo cuyo delegado no se sabe de Costa
Rica.

#### Menos preguntas para el que llena solo (6/12/2026)

Pedido del dueño, después de contar los campos que ve una persona de Costa Rica
que juega y no se hospeda (eran 46): cinco cambios, todos de la página
(`js/inscripcion-metropolitano.js`); la base no cambió.

- **La alimentación solo se exige con hospedaje.** Desde que la comida es de
  Angie, por aparte, lo que se marca no compra nada. Sin hospedaje la pregunta
  dice «(opcional)», no lleva asterisco (`[data-ast-alim]`) y, sin responder,
  se manda `alimentacion: "no"` como siempre. Con hospedaje se sigue pidiendo.
- **Al jugador de Costa Rica no se le pregunta «¿Tiene ID FIDE?»**
  (`[data-fide-radios]` escondido). Escribe el nombre, el ID se busca solo, y
  si no tiene toca el botón «No tiene ID FIDE» (`[data-boton-sin-fide]`); para
  volver, «Sí tiene ID FIDE: buscarlo» (`[data-boton-con-fide]`). Los radios
  siguen siendo el dato (`sinFide()`). A quien viene de afuera, al árbitro y
  al entrenador se les sigue preguntando como antes.
- **«Ningún clásico» ya no arranca marcado**: con `clasico` vacío no había
  ninguna elección, pero se veía como si eligió solo el blitz. Se marca si la
  persona lo toca; si lo elegido deja de poder jugarse, queda sin elegir.
  «Condición y accesibilidad» se quedó arriba: el dueño la pidió ahí el 27/11.
- **En el pago, la hora es opcional y la fecha arranca en hoy.** El
  comprobante ya trae la hora. **Sin hora, el envío no trae `pago_hora`**: la
  base exige fecha y hora juntas solo si el campo viene
  (`metropolitano_inscribir`, la regla del formulario viejo guardado en un
  celular), así que no hizo falta migración. La fecha la sigue exigiendo la
  página.
- **El código de descuento va plegado** (`[data-plegable-codigo]`, «¿Tiene un
  código de descuento?»): casi nadie tiene uno. Se abre solo si ya tiene algo
  escrito o aplicado, o si adentro hay un error. **La provincia y el cantón son
  opcionales** (eran solo para las estadísticas). Con la provincia se pide el
  cantón; la base ya los aceptaba vacíos.

`verificar-metropolitano.js` lo prueba: la pregunta escondida y el botón que
lleva y trae, el código plegado, que la estadía sin provincia ni alimentación
avanza y con hospedaje no, que con provincia y sin cantón no avanza, y el envío
sin `pago_hora`. Se rompieron a propósito el botón, el código plegado y la
alimentación obligatoria, y saltaron.

#### El grupo: lo que es igual al delegado no se repite (6/12/2026)

Pedido del dueño: «ahora simplifica el formulario de grupo». Cada integrante
veía 25 campos, y casi la mitad era lo mismo que ya había llenado el delegado
(a la persona nueva ya se le copiaba con `copiarDe`, pero se veía y se podía
desordenar). Todo es de la página; la base y lo que se manda no cambian.

- **«Igual que el delegado: …»** (`[data-igual-grupo]`, en los pasos 1 y 3 de
  cada integrante). De dónde viene, la nacionalidad, el tipo de documento, el
  club, la provincia y el cantón, y el viaje (llegada, salida, cómo llega y
  vuelo) de quien viene de afuera, no se preguntan: se resumen en una línea y
  **siguen al delegado** (`traerDelDelegado()` en cada `recalcular()`, y la
  tarjeta del delegado vuelve a calcular las demás al cambiar). Los campos
  siguen en la tarjeta con su valor, escondidos con el atributo `hidden`
  (`[data-igual-oculto]`, `[data-igual-viaje]`), que no choca con las clases
  que ya los muestran o esconden.
- **«Cambiar para esta persona»** los abre con lo del delegado y desde ahí la
  tarjeta va por su cuenta; **«Usar lo mismo que el delegado»** la vuelve a
  resumir. El hospedaje, la alimentación, el documento y la foto siguen siendo
  de cada persona: cambian de una a otra y llevan sus propias aceptaciones.
- **Lo escondido no se reclama en el integrante** (`falta()` lo salta): si
  falta algo, lo reclama la tarjeta del delegado, que es donde se corrige.
- Al titulado no se le resume el viaje (lleva su tiquete y sus días). No
  aplica al agregar personas a un grupo ya enviado (`AGREGAR`: no está la
  tarjeta del delegado) ni a quien tiene tarjeta sencilla (entrenador,
  acompañante).
- **El correo y el teléfono del integrante** (opcionales en un grupo) van
  plegados tras «+ Agregar su correo y teléfono (opcional)»
  (`[data-contacto-opcional]`) mientras estén vacíos.
- El borrador guarda `igual` y `verContacto`. **Un borrador de antes trae
  `igual` sin definir y se toma como «no»**: sus tarjetas se llenaron aparte, y
  resumirlas les pisaría lo escrito con lo del delegado.

`verificar-metropolitano.js` lo prueba: el resumen y los campos escondidos,
que el club que cambia el delegado cambie en el integrante, «Cambiar para esta
persona» y «Usar lo mismo», el viaje del grupo de afuera y el botón del correo.
Se rompieron a propósito el resumen y el seguir al delegado, y saltaron.

#### Sin documento a quien tiene ID FIDE, y el ID FIDE primero (7/12/2026)

Pedido del dueño: «permitir a los nacionales poder inscribir por ID FIDE; si
lo coloca primero, que se llene el nombre y apellido. No pedir el número de
documento». Al preguntarle a quién no se le pide el documento, contestó: «a
quien tiene ID FIDE».

- **El ID FIDE primero, también para Costa Rica.** El buscador
  (`[data-caja-buscar]`) se ve siempre. Para el de Costa Rica dice «ID FIDE,
  si lo sabe (o el primer apellido)», sin asterisco (`[data-ast-buscar]` solo
  sale para el de afuera). Si escribe solo números, `buscar()` busca la
  coincidencia exacta de ese ID. Al elegirlo, `elegir()` llena el nombre y
  los apellidos con los de FIDE. Quien no sabe el número sigue como antes:
  escribe el nombre y los apellidos, y el ID se busca y se carga solo.
- **Sin documento al jugador con su ID FIDE elegido**, sea que se inscriba
  solo o en un grupo, si no es el delegado (`sinNumeroDoc()`). Lo
  identifica FIDE, y un ID no se inscribe dos veces (lo garantiza su índice
  único). Las cajas del tipo y del número (`[data-doc-fide]`) se esconden, la
  nota `[data-nota-fide-doc]` dice por qué, y se manda `documento` y
  `documento_tipo` vacíos. Se sigue pidiendo a quien no tiene ID FIDE (la
  FCA necesita su cédula para tramitárselo), al delegado, al entrenador, al
  árbitro y al acompañante.
- **La base hace lo mismo** (migración `20261207012542`):
  `interno.metropolitano_persona()` ya no exige el documento al jugador con
  `fide_id` que no trae `es_delegado`. Se probó en una transacción deshecha:
  el jugador solo con ID FIDE pasa; al delegado con ID FIDE, a quien no tiene
  ID FIDE y al entrenador se les sigue pidiendo.
- El verificador lo prueba: el nacional que escribe 6400000 y se le llenan
  el nombre y los apellidos, la tarjeta sin documento con la nota, y el envío
  con el documento vacío. La prueba del formato de la cédula pasó al
  acompañante, que sigue dando documento.

#### Los de otro país en un grupo (29/11/2026)

Pedido del dueño: «eliminar lo de país donde vive» y, «a los de otro país, a
los jugadores que agrega [el delegado], eliminar el colocar lo de documento
de identidad, número de documento, correo electrónico, teléfono, ya que el
responsable de ellos para todo será el delegado».

- **«País donde vive» ya no se pregunta a nadie.** `[data-caja-pais]` queda
  siempre escondida y se manda `pais_residencia` calculado: «Costa Rica» para
  quien marca «De Costa Rica» y, para quien viene de otro país, el de su
  nacionalidad (el caso del extranjero que vive en otro país distinto al suyo
  no le importa a la organización). El resumen dice solo «Nacionalidad». A
  quien marca «De otro país», el tipo de documento pasa solo a pasaporte.
- **En un grupo, quien viene de otro país y no es el delegado no da
  documento, correo ni teléfono** (`sinContactoPropio()`: grupo, no
  delegado, no acompañante sencillo, de afuera). Sus cuatro cajas llevan
  `data-contacto-propio` y se esconden; en su lugar sale
  `[data-nota-extranjero]`, que dice que de todo responde el delegado. La
  página no reclama esos datos y los manda vacíos (la base los guarda NULL).
  El delegado de otro país sí los da: es el único contacto del grupo. Su
  contacto de emergencia ya era el delegado (ver arriba, `copiarDe`).
- **La base lo acepta** (migración `20261129172944_metropolitano_extranjeros_grupo`):
  `interno.metropolitano_persona()` deja pasar sin documento a quien trae
  `origen = fuera` y no es la persona 1 del envío (en un grupo, la 1 es el
  delegado), y `metropolitano_inscribir()` ya no exige correo y teléfono al
  titulado invitado de otro país que viene en un grupo (su viaje lo coordina
  el delegado; el vuelo, el tiquete y el pasaporte se siguen pidiendo). El
  correo de los integrantes ya era opcional. Se probó en una transacción
  deshecha: el grupo con un jugador de Guatemala sin documento ni correo
  entra, y el delegado sin documento sigue rechazado.

`verificar-metropolitano.js` lo prueba: las cajas escondidas al jugador de
afuera y visibles a su delegado, la nota, que al revisar no se le reclame el
documento y que vuelvan si resulta que es de Costa Rica. Se rompió a
propósito `sinContactoPropio()` y saltaron dos comprobaciones.

### La foto con la cámara

Pedido del dueño: «que se puedan tomar la foto con la cámara del celular o
dispositivo que estén llenando, no solo adjuntarla». La foto tamaño pasaporte
lleva dos botones: **«📸 Tomar la foto con la cámara»** y «📷 Elegir una foto
guardada». En «Corregir mi inscripción» (`metropolitano-mi-inscripcion.html`)
también, con el mismo módulo.

- **La cámara se abre dentro de la página** (`js/camara-foto.js`, estilos en
  `css/camara-foto.css`, igual que la de las planillas del árbitro): sirve en
  el celular, en la tableta y en la computadora con cámara, que con un simple
  `<input type="file">` solo dejaría elegir un archivo. Un marco vertical 3:4
  con el óvalo de la cara (y lo dice escrito, no solo el dibujo), la cámara de
  adelante al abrir y «🔄 Cambiar de cámara» si el aparato tiene más de una
  (para tomársela a otra persona). Se toma, se **revisa** («Usar esta foto» o
  «Repetir la foto») y se guarda solo lo de adentro del marco, a 1200 px de
  alto como máximo. La vista previa de la cámara de adelante es un espejo,
  como uno de verdad; la foto se guarda derecha.
- Es una ventanita con nombre (`role="dialog"`, `aria-modal`): el foco entra y
  no se sale con Tab, Escape la cierra sin tocar la foto que ya había y el foco
  vuelve al botón. Al cerrarse, **la cámara se apaga**.
- **Nunca deja a nadie sin foto**: si el aparato no da la cámara en la página
  (sin permiso, sin cámara, un navegador que no la ofrece), lo dice y abre la
  cámara del aparato (`<input type="file" accept="image/*" capture="user">`,
  que en una computadora es elegir el archivo).
- **La cámara la apaga `_headers` en todo el sitio**: estas dos páginas van con
  `camera=(self)` (las dos rutas, con y sin `.html`), y
  `verificar-camara-tablero.js` lleva la lista de las únicas páginas que la
  tienen. La foto no sale del aparato hasta que se manda la inscripción, como
  la que se adjunta: no hay servicio nuevo que recibirla.

`verificar-metropolitano.js` lo prueba con la cámara de mentira de Chromium
(se abre, el marco es 3:4, se revisa, se repite, la foto queda recortada 3:4,
Escape, y sin permiso se abre la del aparato con `capture`). Se rompió a
propósito el recorte, y saltó.

### Lo que necesita la organización: árbitros, camas, logística, Swiss-Manager, la entrada, el pago y corregir

Pedido del dueño: «hazlos todos de una vez» (las siete mejoras propuestas) y
«agregar la opción de árbitro también, para saber si necesita hospedaje».
Migraciones 20261105044741 a 20261105045527.

#### El árbitro

- **Se inscribe como el entrenador**: el ID FIDE si tiene (se busca igual por
  el nombre), no elige torneo ni paga, y pide hospedaje, alimentación y
  parqueo como cualquiera. En una delegación, «+ Árbitro», y el delegado puede
  ser «Delegado y árbitro».
- La base lo acepta en `rol` (`arbitro`) y en `interno.metropolitano_persona`.
  En el gafete lleva su franja propia (negra, `#000000`, blanco encima a 21 a 1; antes marrón), en
  el Drive su carpeta «Árbitros» (fuera de una delegación), en la lista de
  inscritos su filtro y su cifra, y en los correos «Árbitro» o «Árbitra».

#### El cupo del hospedaje

- **Las camas se cuentan noche por noche**, no por persona: quien se queda dos
  noches y quien se queda seis ocupan lo mismo la noche en que coinciden.
  `interno.metropolitano_noches()` cuenta del 20 de diciembre al 2 de enero a
  quien pidió hospedaje (más sus acompañantes) y a los titulados invitados (del
  día de llegada al de salida); una inscripción anulada o con el pago
  rechazado no ocupa cama, igual que en el parqueo.
- **Administración pone las camas** (`metropolitano_hospedaje`, una fila con
  su bitácora; `metropolitano_hospedaje_configurar`); vacío es sin tope, que es
  como estaba. No se pueden poner menos que las ya ocupadas en alguna noche.
- **La base no deja pasar una noche llena**: `metropolitano_inscribir` bloquea
  la fila de las camas y suma lo de todo el envío; el mensaje dice qué noche y
  cuántas quedan. A los titulados invitados no se les niega (los invita la
  organización), pero ocupan su cama.
- **La página** lee `metropolitano_hospedaje_ver()` (sin cuenta): cuántas
  quedan cada noche, y si las noches del torneo (del 25 al 29) están todas
  llenas. Llenas, deja de ofrecer el hospedaje y lo dice; si no, avisa antes de
  mandar cuando las fechas elegidas tocan una noche sin camas.

#### Los cupos a la vista y la lista de espera (29/11/2026)

Pedido del dueño: los cupos a la vista y una lista de espera cuando se
llene. El dueño pidió además mostrar «quedan 30 espacios» aunque hubiera más,
para que la gente corriera a inscribirse; **no se hizo así**: una escasez
inventada es publicidad engañosa (Ley 7472 de Protección al Consumidor) y, si
alguien lo nota, cuesta más que lo que gana. Se hizo con la cifra real, que da
el mismo apuro cuando de verdad quedan pocos:

- **El hospedaje** (`[data-hosp-cupo]`): con más de `CUPO_A_LA_VISTA` (30)
  camas, solo «Hay camas en el hospedaje del Estadio Nacional.», sin cifra;
  con 30 o menos, «Quedan N camas…», con N la noche del torneo (del 25 al 29,
  como el «lleno» de la base) con menos camas (`camasQuedan()`). Sin tope, no
  dice nada. Al invitado titulado no se le dice (no ocupa el cupo que se
  ofrece).
- **El parqueo**: cada día dice «(quedan N)» desde 30, igual que las camas
  (antes desde 20).
- **Lleno, la lista de espera** (`[data-hosp-espera]`): «Anotarme en la lista
  de espera del hospedaje…». Se manda `hospedaje_espera` y la base lo guarda
  solo si no pide hospedaje (migración
  `20261129184127_metropolitano_hospedaje_espera`). **No aparta cama**: no
  entra en `interno.metropolitano_noches()`. En `metropolitano-inscritos.html`
  sale en la ficha («En la lista de espera»), en las cifras, en el filtro de
  seguimiento «En la lista de espera del hospedaje» y en el Excel, para
  escribirles si se libera una cama.
- Los torneos no tienen cupo: no hay nada que mostrar.

`verificar-metropolitano.js` lo prueba (sin cifra con 31, «Quedan 27» con
27, el parqueo desde 30 y la lista de espera con el hospedaje lleno). Se
rompieron a propósito el tope de 30 y el «Hay camas», y saltaron.

#### El hospedaje, cerrado para los jugadores nuevos (19/12/2026)

Pedido del dueño: «inscripciones nuevas de jugadores, ya no permita más
hospedaje, si necesita que se contacte conmigo por WhatsApp para ver si lo
puedo acomodar pero ya estamos full».

- **No se usó el tope de camas** porque cierra a todos: ese mismo día se les
  pidió a los papás de los menores que venían solos inscribir a un acompañante
  con hospedaje. Es aparte: `metropolitano_hospedaje.jugadores_cerrado`, que
  `metropolitano_hospedaje_ver()` le dice al formulario.
- **Cierra solo el rol `jugador`** (también el delegado que juega y el que se
  agrega a un grupo). El acompañante, el delegado, el entrenador y el árbitro
  lo siguen pidiendo, y el GM, IM o WGM invitado no cambia.
- El jugador ve `[data-hosp-cerrado]`: que puede inscribirse sin hospedaje y el
  enlace de WhatsApp. No ve la lista de espera: se quería que escribiera.
- **La base también lo rechaza** (`metropolitano_inscribir()`), por la página
  que quedó abierta desde antes. Las inscripciones ya hechas no se tocan.
- A quien el dueño sí acomode se le marca el hospedaje en su inscripción ya
  hecha. Para volver a abrirlo, `jugadores_cerrado = false`.

#### El menor que se hospeda dice con quién se queda (20/12/2026)

Pedido del dueño: «si una persona es menor de edad y solicita hospedaje, que sea
obligatorio que coloquen con quien se va a quedar».

- Con menos de 18 años al 26 de diciembre y hospedaje pedido (o un GM, IM o WGM
  invitado que se queda en el Estadio), sale `[data-caja-hosp-con]`: el nombre y
  los apellidos de la persona adulta. Con una sola palabra no avanza.
- Es aparte de la persona responsable: en un grupo esa es el delegado, que no
  siempre duerme ahí. No se llena solo, para que de verdad lo respondan.
- Se guarda en `hospedaje_con` y lo exige también `metropolitano_inscribir()`.
  Se ve en la ficha de Inscritos («Menor de edad: se queda con») y en su Excel.
- Al entrenador y al acompañante no se les pide el nacimiento, así que no se les
  pregunta. Las inscripciones de antes quedan sin el dato.


#### La inscripción en PDF (29/11/2026)

Pedido del dueño: al terminar, el delegado baja un documento con todos sus
jugadores, para su federación o su club. «⬇ Descargar la inscripción (PDF)»
(`#bajar-inscripcion`, también en una inscripción de una persona) lo arma con
`js/metropolitano-inscripcion-pdf.js` (`MetroInscripcionPDF`): una tabla
con el código, el nombre, el rol, los torneos, el hospedaje (fechas, «De la
organización», «Lista de espera» o «No») y el monto de cada persona; el
total, el método y el estado del pago («por revisar»); el detalle de los
cobros y una nota de cómo corregir. Lo dibuja `js/reporte-pdf.js` con la
marca de agua (`MarcaAgua.preparar()`). **No lleva el enlace para corregir**:
es un secreto y este PDF se comparte; la nota manda al correo. Sale en
español en las tres versiones de la página (lo leen la organización y la
federación).

`verificar-metropolitano.js` baja el PDF del grupo y comprueba la
delegación, los códigos, el total, la marca (`/SMask`), el nombre del
archivo y que no traiga `#t=`. Se quitó a propósito la delegación del
subtítulo, y saltó.

#### Agregar personas a un grupo ya enviado (29/11/2026)

Pedido del dueño: un jugador que se suma tarde entra al mismo grupo, con el
mismo delegado y el pago aparte, en vez de una inscripción suelta.

- **Por dónde**: en «Mi inscripción» de un grupo, «➕ Agregar personas a la
  delegación» (`#agregar-caja`) abre `inscripcion-metropolitano.html#agregar=<token>`
  (el secreto, detrás del #, como el de corregir). Ahí mismo se ven los ya
  agregados, con el estado de su pago (`agregados` de
  `metropolitano_mi_inscripcion()`).
- **El formulario** (`AGREGAR`, `iniciarAgregar()`): lee el grupo con
  `metropolitano_mi_inscripcion`, queda en grupo sin dejar elegir el modo
  (`#modo-opciones` escondido), con la delegación fija (solo lectura), sin
  tarjeta de delegado (la primera es un jugador) y con un aviso que dice a qué
  delegación se agrega. La emergencia de cada uno es la del delegado de antes
  (`d.delegado`), basta una persona, no guarda borrador y manda `agregar_a`.
  Con el enlace de una persona sola, o ya cerrada la inscripción, lo dice y
  el formulario queda como siempre.
- **La base lo hace un envío aparte** (migración
  `20261129190821_metropolitano_agregar_al_grupo`): con `agregar_a`,
  `metropolitano_inscribir()` toma la delegación y el grupo del enlace (no lo
  que diga la página), no pide delegado, no le exige correo a la primera
  persona y le pone el teléfono del delegado de antes a quien no da el suyo.
  Las filas nuevas llevan **su propio `grupo`** y `agregado_a` = el grupo de
  antes (el de la raíz si se agrega desde el enlace de otro agregado). **No van
  en el mismo grupo** porque `metropolitano_revisar()` aplica el estado del
  pago a todo el grupo: rechazar el comprobante nuevo rechazaría también a
  quienes ya estaban pagados. El envío nuevo tiene su propio enlace para
  corregir.
- **Los correos** (`metropolitano-correo`): un envío agregado no trae
  delegado, así que `conDelegado()` le cuelga el del grupo de antes y
  `correosDeEnvio()`/`principalDe()` le escriben a él («recibimos a las
  personas que agregaste… en una inscripción aparte con su propio pago»);
  cada agregado con correo recibe el suyo.
- **Inscritos**: la delegación cuenta una vez (`agregado_a || grupo`) y la
  ficha dice «agregado después: envío aparte, con su propio pago».

`verificar-metropolitano.js` lo prueba (el aviso, la delegación fija, sin
delegado, lo que se manda con `agregar_a` y la emergencia del delegado, el
mensaje final, el enlace de una persona sola, el botón y los agregados en «Mi
inscripción», y el correo al delegado de antes). En la base se probó en una
transacción deshecha (delegación forzada, sin delegado, grupo aparte, teléfono
del delegado, encadenado a la raíz, enlace falso rechazado). Se rompieron a
propósito el `agregar_a` y el correo al delegado, y saltaron.

#### El grupo desde una hoja de Excel (29/11/2026)

**Se quitó el 5/12/2026**: ver «Se quitó la carga desde Excel» más abajo. Lo que sigue queda como historia.

Pedido del dueño: para el delegado con 10 o 15 personas, bajar una plantilla,
llenarla y subirla, y que el formulario arme las tarjetas solo y busque a
cada uno en FIDE.

- En la caja «Agregar a la delegación» (`#caja-plantilla`): «⬇ Bajar la
  plantilla (Excel)» la escribe `js/tabla-excel.js` con
  `MetroPlantilla.hojas()` (la hoja «Personas», con los encabezados, y «Cómo
  llenarla»); «📄 Subir la hoja llena» la lee `js/reporte-excel.js` (.xlsx o
  .csv, sin librería) y `MetroPlantilla.leerFilas()` la convierte
  (`js/metropolitano-plantilla.js`, una sola copia, sin tocar la página: se
  prueba en Node). Las columnas se reconocen por el nombre (sin tildes ni
  mayúsculas), no por el orden.
- Cada fila es una tarjeta (`agregar(rol)` y `yo.llenarDesde()`): copia del
  delegado lo de viaje, hospedaje y alimentación, como al agregar a mano, y
  pone lo de la hoja encima. Con ID FIDE se carga esa persona exacta
  (`buscarId`); sin él, se busca por el nombre como siempre. El clásico de la
  hoja se aplica en cuanto se puede (`yo.clasicoHoja`, cuando ya llegó el Elo
  de FIDE): si no le corresponde, queda sin elegir y la tarjeta lo dice.
- **La foto no va en la hoja**: se agrega en cada tarjeta. Lo que no se
  entiende se dice por fila («Fila 4 (Luis X): la fecha de nacimiento…»), y la
  persona se carga igual para corregirla en su tarjeta. Nunca pasa de
  `MAX_GRUPO`.

`verificar-metropolitano.js` baja la plantilla y sube un CSV de tres
personas (una con ID FIDE y torneos, un entrenador, una fila con errores). Se
rompió a propósito el clásico de la hoja, y saltó.

**El 4/12, las fechas llegaron como «41135».** Un delegado subió la hoja de su grupo
(15 jugadores) y las 15 filas dijeron «la fecha de nacimiento «41135» no
se entiende»; sin la fecha, el U14 quedaba apagado, el B era lo único posible
y la página lo marcaba sola: las tarjetas decían «B + Blitz» a niños del U14.
Tres arreglos:

- `js/reporte-excel.js` leía mal las etiquetas: con los atributos
  codiciosos, un `<xf …/>` seguido de un `<xf …><alignment/></xf>` (lo normal
  en un `styles.xml` de Excel) se tomaba como UNA etiqueta abierta hasta el
  `</xf>` del vecino. Los estilos quedaban corridos y la celda de fecha no se
  reconocía como fecha: llegaba el número de serie. La misma falla unía una
  celda vacía `<c …/>` con la siguiente. Los atributos van perezosos.
- `MetroPlantilla.fecha()` acepta además el número de serie (cinco cifras) por
  si una hoja llega sin el formato de fecha.
- El clásico se marca solo **únicamente si se sabe cuándo nació**: sin la
  fecha, el U14 está apagado por falta del dato, no porque no le toque.

`verificar-metropolitano-plantilla.js` (sin navegador) arma un .xlsx con
estilos mezclados y una celda vacía con estilo; sin el arreglo fallan 6 de 8.

#### La hoja para elegir, el delegado y la revisión al cargarla (5/12/2026)

**Se quitó el 5/12/2026**: ver «Se quitó la carga desde Excel» más abajo. Lo que sigue queda como historia.

Pedido del dueño: que en el Excel no se escriba sino que se elija (sexo,
torneo, blitz «No» por defecto), que al cargarlo se revise a cada persona (el
ID FIDE es de ese nombre, el Elo o la edad le permiten el torneo, la licencia
de la FCA de quien juega por Costa Rica), que en un grupo no se pidan datos de
emergencia, y un delegado obligatorio en la hoja al que, al cargarla, se le
pregunta si además juega, entrena o arbitra.

- **Listas desplegables**: `TablaExcel` escribe `<dataValidations>` con
  `listas` (`MetroPlantilla.LISTAS`: Rol, Sexo «Mujer/Hombre», Torneo clásico
  «A/B/U14/Ninguno», Blitz y Hospedaje «Sí/No»). La lista va en la fórmula,
  separada por comas, que es como la guarda el archivo en cualquier idioma de
  Excel. La plantilla trae 80 filas (`MAX_GRUPO`): la 2 dice «Delegado», las
  demás «Jugador», y todas el Blitz en «No». **Una fila sin nombre, apellidos,
  ID FIDE, fecha ni documento se salta**: si no, cada fila de fábrica («Jugador»,
  «No») sería una persona sin nombre.
- **El delegado**: `leerFilas` lo devuelve aparte (`delegado`), con teléfono
  y correo obligatorios. Al armar un grupo, sin su fila no se carga nada; con
  ella, `Avisos.formulario` pregunta qué más hace (sugiere «También juega» si
  su fila trae torneos) y se llena su tarjeta. Al agregar a un grupo ya
  enviado (`AGREGAR`), su fila no se usa y se dice.
- **La revisión**: `yo.llenarDesde()` devuelve una promesa que espera la
  búsqueda en FIDE (`buscarId`, o por el nombre sin la espera de escribir) y
  la consulta de la licencia (`LIC_PEDIDO`), con tope de tiempo, y contesta
  `yo.revisar()`: el nombre de FIDE debe traer el primer nombre y el primer
  apellido de la hoja; el torneo pedido se compara con `R.elegibles` y se dice
  la razón (su Elo o su año); la licencia, con las mismas reglas que el total.
  `#plantilla-revision` pone primero a quien tiene algo que revisar (⚠, en
  rojo y escrito) y pliega a los demás, y suma las licencias que se cobran.
  Cada pedazo de una línea va en su propio texto para que el inglés y el
  francés lo traduzcan con sus patrones.
- **La emergencia en un grupo es siempre el delegado**, también la del
  delegado mismo: `[data-emer-delegado]` a todos y `emergencia` con su nombre
  y su teléfono.

`verificar-metropolitano-plantilla.js` (hoy `verificar-reporte-excel.js`, sin navegador) probaba las listas, las
filas de fábrica y el delegado (se quitaron las listas a propósito, y saltó);
`verificar-metropolitano.js` sube una hoja sin delegado, otra con él, contesta
la pregunta y lee la revisión.

#### Se quitó la carga desde Excel (5/12/2026)

El mismo día de la hoja para elegir, el dueño pidió: «no funcionó el cargar el
excel, mejor eliminar esa opción». Lo que no funcionaba no era la hoja: FIDE
había dejado de contestarle a la región fija del buscador (ver «El buscador de
FIDE prueba varias regiones» en juegos-y-torneos.md), así que cada fila salía
sin ID FIDE y la revisión llena de avisos. Igual se quitó, como pidió:

- Fuera la caja «¿Son muchas personas?», `js/metropolitano-plantilla.js`,
  `yo.llenarDesde`, `yo.revisar`, `buscarId`, `LIC_PEDIDO`, `clasicoHoja`,
  `pintarRevision` y sus traducciones, y la parte de `verificar-metropolitano.js`
  que subía la hoja.
- **Se quedan** el arreglo del lector (`js/reporte-excel.js`, que leía mal los
  estilos y las celdas vacías: lo usan otras páginas) y las listas para elegir
  de `js/tabla-excel.js`. Los prueba `verificar-reporte-excel.js` (antes
  `verificar-metropolitano-plantilla.js`).
- **Se queda** lo que no era de la hoja: la emergencia de un grupo es siempre
  la del delegado, y el responsable de un menor es el delegado por omisión.

#### El jugador de un grupo con ID FIDE: sin nacionalidad ni documento (5/12/2026)

Pedido del dueño: «para el jugador en grupal, eliminar el tema de
nacionalidad, documento de identidad, ya que son cosas que carga FIDE».

- **Solo con el ID FIDE elegido** (`sinDocPorFide()`: grupo, no es el
  delegado, rol jugador, `yo.elegido` y no marcó «No tiene ID FIDE»). Sin ID
  FIDE se siguen pidiendo: la FCA necesita la cédula para tramitárselo.
- Se esconden la nacionalidad, el tipo y el número de documento
  (`[data-sin-doc-fide]`) y aparece `[data-nota-fide-grupo]`, que dice por
  qué. La nacionalidad se manda igual: sale de la federación de FIDE al
  elegirlo (`GafetesBanderas.FIDE` + `Intl.DisplayNames`, como ya pasaba).
- `documento` y `documento_tipo` van vacíos. **`documento_tipo` tiene que ir
  vacío**: con `cedula` la base revisa el largo de la cédula.
- La base acepta lo mismo: `interno.metropolitano_persona()` ya no exige el
  documento al jugador con `fide_id` que no es la primera persona del envío
  (migración `20261205034551_metropolitano_jugador_grupo_sin_documento`). El
  delegado y quien no juega siguen dando el suyo. En la página, la caja del
  documento también la esconde `[data-contacto-propio]` (de otro país): queda
  escondida si le toca por cualquiera de las dos reglas, sin que una pise a la otra.

#### Dónde se queda la gente (29/11/2026)

Pedido del dueño: contar en qué paso se abandona el formulario, sin datos
personales, para saber qué simplificar después.

- **Lo que se guarda** (`public.metropolitano_embudo`, migración
  `20261129193833_metropolitano_embudo`): el número de la visita, el paso
  (1 a 4; 5 = enviada), la forma (una persona, grupo o solo parqueo), el
  idioma y la hora. **Nada de la persona**: ni nombre, ni correo, ni IP, ni el
  navegador. El número es `crypto.randomUUID()` en `sessionStorage`
  (`metro_embudo_v1`): dura lo que la pestaña, sin cookies. La política de
  privacidad lo dice (en el párrafo del Metropolitano y en lo que se guarda en
  el aparato).
- **Quién anota**: la página (`anotarPaso`) al abrir (1), al cambiar de paso
  (`irA`) y al enviar (5), con `metropolitano_embudo_anotar()` (sin cuenta,
  `SECURITY DEFINER`). La base calla ante lo inválido, no cuenta dos veces el
  mismo paso de una visita (índice único), deja de anotar con más de 3000 filas
  en 10 minutos y cierra con la inscripción. **Un navegador manejado por un
  programa (`navigator.webdriver`) no anota**: así las pruebas del CI no llenan
  la tabla real (y `verificar-metropolitano.js` además la intercepta).
- **Quién ve**: solo administración, en `metropolitano-inscritos.html`
  («🧭 Dónde se queda la gente en el formulario»), con
  `metropolitano_embudo_ver()`: lo cuenta la base (nunca bajándose la tabla),
  por forma (la de la última fila de cada visita, que es la que eligió), con
  cuántas llegaron a cada paso y el % sobre las que abrieron. Quien usa «Ver
  todo en una página» no pasa por los pasos: cuenta al abrir y al enviar.
- La tabla no tiene políticas ni permisos (`revoke all`): nadie la lee ni la
  escribe directo. Se probó impersonando `anon`: no la lee ni ve el embudo.

`verificar-metropolitano.js` lo prueba (las pruebas no anotan; una visita
anota el paso 1 con la forma y el idioma, solo esas cuatro cosas, y la misma
pestaña es la misma visita; la tabla de inscritos con sus %). Se quitó a
propósito el freno de `navigator.webdriver`, y saltó.

#### La logística en números

- `metropolitano_logistica()` (solo administración) cuenta **en la base**
  (nunca bajándose la tabla para sumar en el navegador): quién duerme cada
  noche (inscritos, acompañantes y titulados), los desayunos, almuerzos y cenas
  de cada día (los titulados invitados, todos los días de su estadía), las
  dietas, la condición y accesibilidad, los traslados del aeropuerto con su
  vuelo y las llegadas de otro país por día. En la lista de inscritos, en
  tablas y en un Excel con una hoja por tabla (`js/tabla-excel.js`).
- Los acompañantes que no se inscriben aparte duermen, pero sus comidas no se
  piden: la página lo dice.

#### Swiss-Manager / chess-results

- «Jugadores para Swiss-Manager»: un Excel con una hoja por torneo (A, B, U14
  y Blitz), las columnas que importa Swiss-Manager (No., Name, FIDE-ID, Fed,
  Title, Rtg, Sex, Birth, Club) y, aparte, el código MET-… y el estado del
  pago. El nombre es el de FIDE si lo tiene; el Elo, el estándar en los
  clásicos y el de blitz en el blitz; el sexo con la «w» de FIDE; ordenado por
  Elo. Solo las activas con el pago no rechazado.

#### Pasar de una página del Metropolitano a otra

Pedido del dueño (6/12/2026), sobre los botones de arriba de la lista de
inscritos: «que desde cualquiera de esas se pueda pasar a otra». Antes cada
página enlazaba a unas pocas, a mano, y no siempre de vuelta.

- **Una barra común, `js/metropolitano-paginas.js`**, la única copia de la
  lista: Inscritos, Acreditación, Tesorería, Guarda de dispositivos, Acceso
  vehicular, Albergue, Inscritos para el pareo y Organización. Cada una de esas
  ocho páginas solo carga el script (en el `<head>`, con `defer`); la barra se
  pone al principio de `<main>`, debajo de las migas.
- La página de hoy va marcada (`aria-current="page"`), sin enlace. Usa los
  botones `.metro-boton` del Metropolitano: azul marino en claro y, en oscuro,
  dorado (`#1d134d` sobre `#f0b429`, 9,0:1), porque el azul marino no se
  distinguía del fondo.
- **Se ve aunque la página diga que no tienes permiso**: así quien es del
  equipo y no administra puede ir a la que sí le toca. Qué ve cada uno lo sigue
  decidiendo la base.
- Reemplaza la fila de botones de la lista de inscritos y los enlaces de la
  franja de la organización. Una página nueva de la organización va en
  `GRUPOS` del script y lo carga; `verificar-metropolitano-paginas.js`
  comprueba que la lista y las páginas que lo cargan coincidan, y que en cada
  una salga la barra con la de hoy marcada.
- **Por grupos y con las públicas** (9/12/2026, pedido del dueño: «que yo
  pueda ver todos los enlaces, de forma ordenada, desde acá»). La barra se
  ordena en Inscripciones, El día del torneo, Organización y Páginas públicas;
  el título de cada grupo es un `<p>` (no un encabezado: iría antes del `<h1>`
  de la página). Las públicas (la página del torneo, el formulario de
  inscripción, la transmisión en vivo, el avance y la alimentación) solo se
  enlazan: no cargan la barra, que es de la organización.
- No van las páginas públicas (la del torneo, «Mi inscripción», la
  alimentación) ni la vista de solo lectura para la federación.


Pedido del dueño (6/12/2026), con un Excel de muestra: «haz otra página donde
el de pareo pueda descargar la lista de inscritos, que sea en este formato y
por torneo». El formato es el de la lista de Elo de la FCA para Swiss-Manager
(el archivo de muestra es una copia vacía del «Escalafón de Elo nacional en
línea» de la FCA): una hoja **«EloCR»** con **ID_No, Name, Sex, Fed,
Clubnumber, ClubName, Birthday, Rtg_Nat, Fide_No, Rtg_Int, Title y K**.

- **`metropolitano-pareo.html`** (`js/metropolitano-pareo.js`): un Excel por
  torneo (A, B, U14 y Blitz) con su botón, la cuenta de jugadores, cuántos
  tienen el pago sin verificar y la lista para mirarla antes de bajarla. La
  casilla «Solo los que tienen el pago verificado» deja fuera los que no.
- **Quién entra**: administración y el equipo organizador
  (`interno.metropolitano_en_equipo()`), como la guarda y el portón: quien
  hace el pareo no tiene por qué administrar el sitio. Se le agrega al equipo
  desde la organización del Metropolitano.
- **Lo que ve el equipo** sale de `metropolitano_pareo_lista()` (migración
  `metropolitano_pareo_lista`), no de la tabla: de cada jugador con la
  inscripción activa y el pago no rechazado, el código, el nombre (y el de
  FIDE), el sexo, el **año** de nacimiento, la federación, el ID FIDE, el
  título, el Elo estándar y el de blitz, la delegación o el club, los torneos y
  si el pago está al día (sí o no). Ni el documento, ni los contactos, ni la
  fecha entera.
- **Cada columna**:
  - **ID_No**: el carné de la FCA (`CARNET` de su lista oficial, por el ID
    FIDE), como texto para que no pierda los ceros de adelante («0001»). Al
    principio iba el número de 1 en adelante, como el archivo de muestra; el
    mismo día el dueño pidió el carné. Sin ID FIDE, o si no está en la lista
    de la FCA, va vacío, y la página dice cuántos de cada torneo quedaron sin
    carné.
  - **Name**: el de FIDE si lo tiene, si no «Apellidos, Nombre».
  - **Sex**: «m» o «f», como la lista de la FCA (no la «w» de FIDE del otro
    Excel).
  - **Birthday**: el año, como la lista de la FCA.
  - **ClubName**: la delegación o el club; **Clubnumber**, vacío.
  - **Rtg_Int**: el Elo FIDE estándar en los clásicos y el de blitz en el
    Blitz. La hoja va ordenada por él (a igual Elo, por nombre).
  - **Rtg_Nat y K**: el Elo nacional (`RATING`) y su factor K (`FACTOR_K`) de
    la lista oficial de la FCA, por el ID FIDE. Los da la Edge Function
    `licencia-fca`, la misma de la licencia y del carné: su lector (`lista.ts`)
    los lee además del carné, y son opcionales (si la FCA quita esas columnas, la
    licencia se sigue leyendo). Sin ID FIDE, o si la FCA no contesta, van
    vacíos, y la página dice cuántos de cada torneo quedaron sin Elo nacional.
- Es un `.xlsx` (`js/tabla-excel.js`), no el `.xls` viejo de la muestra.
- Lo prueba `verificar-metropolitano-pareo.js` (el candado, la lista que sale
  de la función y no de la tabla, las columnas y el orden de cada hoja, el
  Elo nacional de la FCA y la casilla del pago).

#### El enlace sin cuenta de la lista para el pareo

Pedido del dueño (9/12/2026), sobre `metropolitano-pareo.html`: «crear un
acceso privado para este espacio». La página ya era privada (cuenta y equipo
organizador); de las opciones (enlace sin cuenta, dar acceso a una cuenta,
cerrarla más, una clave aparte) eligió **un enlace secreto sin cuenta**, para
que quien hace el pareo baje la lista aunque no tenga cuenta. Migración
`20261209150822_metropolitano_pareo_enlace`; el mismo patrón de la página de
la familia y de la vista de la federación.

- **`metropolitano-pareo-enlace.html#t=<64 hex>`**: la misma página y el
  mismo `js/metropolitano-pareo.js`, con `<body data-enlace>`. Sin la guardia
  de sesión, sin migas ni la barra de la organización, y sin la caja del
  enlace. El secreto va detrás del `#`: no viaja al servidor ni queda en sus
  registros.
- **Un solo enlace** (`metropolitano_pareo_enlaces`, una fila con `id = 1`):
  sin políticas, nadie la lee desde afuera, y lleva el trigger de auditoría
  porque reparte acceso (está en `VIGILADAS`).
- **Lo maneja solo administración** (`soy_admin()`): la caja «Enlace sin
  cuenta» de `metropolitano-pareo.html` enciende y copia
  (`metropolitano_pareo_enlace()`), cambia (`p_renovar`: el anterior deja de
  servir) o apaga (`metropolitano_pareo_enlace_apagar()`). El resto del equipo
  ve si está encendido, desde cuándo y cuándo se abrió por última vez
  (`metropolitano_pareo_enlace_estado()`, sin el token): sacar la lista a
  gente sin cuenta lo decide quien administra.
- **Con el enlace se ve lo mismo que con cuenta**: el cuerpo de la lista está
  de una sola copia en `interno.metropolitano_pareo_filas()`, que llaman
  `metropolitano_pareo_lista()` (el equipo) y
  `metropolitano_pareo_lista_enlace(token)` (para `anon`). Con un token que no
  es el vigente contesta `{ok:false}` y la página dice que el enlace no sirve.
- **Los pedidos van sin sesión** (`fetch` con la clave pública), como en la
  página de la familia: quien lo abre con su cuenta en ese navegador no manda
  su identidad, y la base no le pide los dos pasos.
- Probado en la base impersonando roles en una transacción que se deshizo:
  `anon` con el token bueno ve los 74 jugadores, con otro no ve nada; no lee
  la tabla ni enciende el enlace; una cuenta que no administra recibe 42501.
  Lo repite `verificar-metropolitano-pareo.js` en la página.

#### La lista para el pareo, contra chess-results

Pedido del dueño (9/12/2026), sobre `metropolitano-pareo.html`: «agregar el
enlace de cada torneo, también poder revisar quiénes ya están en
chess-results para que sea más fácil la actualización».

- **El número de cada torneo en chess-results** (`tnr`) vive en
  `MetropolitanoReglas.TORNEOS[t].chessResults` (A 1559854, B 1559860, U14
  1559863, Blitz 1559867, cargados por la FCA): su única copia. Se sacaron de
  `torneos_externos`, que ya los había leído del buscador de chess-results.
  Cada tarjeta lleva el enlace a su página (en otra pestaña).
- **La lista inicial (art=0) la lee la Edge Function
  `metropolitano-chess-results`** (chess-results no manda CORS). Pregunta el
  permiso con el token de quien llama: con cuenta,
  `metropolitano_pareo_enlace_estado()` (42501 a quien no es del equipo ni
  administra); con el enlace sin cuenta,
  `metropolitano_pareo_lista_enlace(token)`. Solo pide art=0 de
  chess-results.com, de hasta 8 números, y guarda lo leído un minuto en su
  memoria. No hizo falta migración.
- **Todas las filas, no las primeras 150** (lo notó el dueño, 19/12/2026):
  chess-results muestra 150 filas y pide tocar «Mostrar todo» para el resto.
  La función pedía la página sin `zeilen`, así que del jugador 151 en
  adelante salían como «Falta» aunque ya estuvieran cargados, y no aparecían
  en «En chess-results pero no en nuestro sistema». Ahora cada pedido
  (art=0, y art=1 y art=2 de lo público y las escenas) lleva
  `zeilen=99999`, como `pareo-dgt`, `sala-jugadores` y `pizarra-torneo`.
  `verificar-metropolitano-chess-results.js` exige las direcciones exactas.
  El mismo día se revisó todo lo que lee chess-results y cortaban cinco
  más: las banderas del Centroamericano (`_compartido/inscritos-fed.ts`
  pedía `zeilen=0`, que **también corta en 150**: comprobado con la lista
  del Centroamericano, tnr1494141), la lista y los pareos de
  `centroamericano-fair-play`, los pareos de `pareo-dgt` y `sala-jugadores`
  y `_compartido/pareos-publicos.ts`. Desde entonces
  `verificar-chess-results-filas.js` lee las Edge Functions y
  `herramientas/` y exige `zeilen=99999` en cada pedido de una lista
  (no en la ficha de un jugador, art=9, ni en los enlaces que solo se
  muestran). Los buscadores (`combo_anzahl_zeilen`) piden 250 o 1000
  resultados a propósito y no cuentan.
- **Las columnas se leen por el encabezado** (`lista-inicial.ts`, sin Deno al
  cargarse para probarlo con node): cada torneo pone las suyas.
- **El cruce lo hace la página**, en tres pasadas y sin usar dos veces a nadie
  de chess-results: el mismo ID FIDE; si no, el mismo nombre (sin tildes,
  mayúsculas, comas ni orden: el de FIDE o «Apellidos, Nombre»); si no, un
  nombre que contenga al otro (dos palabras o más) y sea el único así.
  Probado el 9/12 con los inscritos reales: los tres sin ID FIDE se
  reconocieron por el nombre y ninguno se cruzó mal.
- **El cruce va con todos los inscritos del torneo, no solo los de la casilla
  «pago verificado»**: alguien con el pago sin verificar ya cargado no
  aparece como que «sobra» en chess-results. Lo que falta sí sigue la casilla.
- Lo que muestra: cuántos hay cargados, cuántos faltan de la lista y cuántos
  están allá sin estar aquí (con su lista: suelen ser invitados, gente sin
  inscripción activa o cargada en otro torneo); en la tabla, la columna «En
  chess-results» va **primera** (a la derecha quedaba cortada) con el número
  inicial o «Falta»; y **«Bajar solo los que faltan»**, el mismo Excel con
  solo esos, para importarlos en Swiss-Manager sin repetir a nadie (sale solo
  si ya hay alguien cargado y falta alguno; si no, es el Excel completo).
- **La lista aparte «En chess-results pero no en nuestro sistema»** (pedido
  del dueño, el mismo 9/12), al final de la página: los que «sobran» en cada
  torneo, de los cuatro juntos, con su Excel («No inscritos»). A cada uno se
  le busca en TODOS los inscritos con las mismas tres pruebas del cruce: si
  aparece, dice en qué torneo está inscrito y su código (lo cargaron en el
  torneo que no es); si no, «No está», y esos van primero. «Nuestro sistema»
  son los de la lista para el pareo: inscripción activa y pago no rechazado.
  El 9/12 eran 27, todos sin inscripción (5 del A, 8 del B, 14 del U14).
- Si la función o un torneo no contestan, la página lo dice y los enlaces y
  los Excel siguen. «Volver a revisar chess-results» pide otra vez.
- Verificadores: `verificar-metropolitano-pareo.js` (la página, con un doble
  de la función) y `verificar-metropolitano-chess-results.js` (el lector con
  una lista copiada de la real y los candados de la función).

#### Los cambios para el pareo

Pedido del dueño (22/12/2026), al dejar a un jugador del B solo como delegado:
«poner la nota para que el de pareo lo vea y pueda hacer el cambio». Quien
dejaba de jugar salía de la lista sin decir nada, y quien hace el pareo entra
con el enlace sin cuenta: no ve la checklist ni las notas de la organización.

- **`metropolitano_inscripciones.nota_pareo`** (hasta 300 letras) y
  `nota_pareo_en`, migración `20261222194312_metropolitano_pareo_nota`. La lee
  cualquiera con el enlace: **ahí no va nada de pagos, contactos ni salud**;
  eso va en `nota_organizacion`, que es solo de administración.
- `interno.metropolitano_pareo_filas()` trae además a quien lleva nota aunque
  ya no juegue, con `juega: false` y **los torneos vacíos**, así no entra en
  ninguna tabla ni en ningún Excel.
- El cuadro «Cambios para el pareo» sale arriba de los torneos, con y sin
  cuenta, solo si hay notas: el nombre, la nota, el código, cuándo se anotó y
  en qué torneos de chess-results aparece todavía. Así se ve si el cambio ya
  se hizo. Solo dice que no aparece si se pudieron leer los cuatro torneos.
- **La nota se escribe en la lista de inscritos** («agregar un campo para
  escribir yo las notas», el mismo día): en la columna de revisión de cada
  inscrito, «Nota para el pareo», debajo de la nota de la organización y
  aparte de ella. La guarda `metropolitano_pareo_nota_poner(p_id, p_nota)`
  (migración `metropolitano_pareo_nota_poner`), solo administración; vacía, la
  quita, y guardar la misma no le cambia la fecha. Sirve también con quien ya
  no juega o tiene la inscripción anulada. No le avisa a nadie.
- Lo prueban `verificar-metropolitano-pareo.js` (el cuadro) y
  `verificar-metropolitano.js` (el campo).

#### La acreditación

- `metropolitano-acreditacion.html` (solo administración, en el celular de la
  entrada): se escanea el QR del gafete con la cámara —`BarcodeDetector`, el
  lector del navegador; el de un jugador lleva su nombre como en FIDE y se
  busca por él— o se busca a cualquiera por su nombre, su código MET-…, su
  documento o la placa. La tarjeta dice si el pago está verificado (en grande
  si no), el hospedaje, el parqueo, el responsable de un menor y la
  accesibilidad; «Llegó» lo anota la base (`metropolitano_acreditar`, con
  quién y a qué hora) y se puede deshacer.
- La lista se vuelve a leer cada 30 segundos: varios celulares en la entrada
  ven lo mismo. Abajo, «Quién falta por llegar», por torneo y por rol.
- Es la cuarta página con la cámara encendida en `_headers` (y
  `verificar-camara-tablero.js` lo sabe). Sin `BarcodeDetector` (Safari en
  iPhone, por ahora), se busca a mano.

#### La guarda de dispositivos

Pedido del dueño (29/11/2026): en la sala de juego no se entra con celulares
ni otros aparatos, y una persona con una mesa y una bodega los guarda. «¿Cómo
podríamos hacer para que salga bien y que no se pierda nada?» → «Sí, arma
todo». `metropolitano-guarda.html` es la mesa:

- **El sistema es el del guardarropa**: todo lo de una persona va en UNA bolsa
  numerada, con una ficha partida en dos (una mitad pegada a la bolsa y la
  otra para la persona). Las fichas las baja la misma página en PDF: A4, 16
  por página, con el número dos veces, el borde para recortar y la línea
  punteada para partir; cada mitad lleva su marca de agua
  (`TablaImagen.marcar` sobre cada mitad, no sobre la página, para que la
  lleve también recortada). De a 400 como mucho por PDF.
- **La usan administración y el equipo organizador**
  (`interno.metropolitano_en_equipo()`, el mismo de la checklist): quien
  atiende la mesa no tiene por qué administrar el sitio. Por eso la página no
  lee `metropolitano_inscripciones` (que es solo de administración) sino
  `metropolitano_guarda_personas()`, que da lo justo para la mesa: el nombre,
  el código, el rol, la delegación, la foto, si es menor y el nombre y el
  teléfono de su responsable, y del documento **solo los últimos 4 dígitos**
  (para comparar con la identificación de quien perdió el gafete y la
  ficha). Ni el pago, ni el hospedaje, ni los contactos de los adultos. La
  foto la baja de Storage si la cuenta puede; si no, sale el recuadro vacío.
- **Entregar** (`metropolitano_guarda_entregar`): se escanea el QR del gafete
  o se busca por el nombre o el código MET-…, y se anota el número de bolsa
  (la página sugiere la más chica libre) y qué deja, con botones rápidos
  («+ Celular», «+ Reloj inteligente»…). Quien no tiene inscripción (un papá,
  el público) se anota con su nombre y su teléfono. **Dos índices únicos, no
  dos if**: una bolsa no puede estar guardada dos veces a la vez, ni una
  persona inscrita tener dos bolsas (lo nuevo va en la misma). Si otro celular
  de la mesa ganó la bolsa en el mismo instante, la base lo dice y la página
  sugiere la siguiente libre.
- **Devolver** (`metropolitano_guarda_devolver`): se busca por el QR, el
  nombre o el número de la bolsa (un número solo busca la bolsa Y el código
  MET-… con ese número), la tarjeta dice en grande qué bolsa buscar y qué
  había adentro, y se anota **cómo se comprobó que era su dueño**: el gafete
  (marcado si se llegó por el QR), la ficha (marcada si se llegó por el
  número) o una identificación, que exige una nota (cuál mostró y cómo
  describió lo que había). Quien no tiene inscripción no tiene «gafete» para
  elegir. Si la retira otra persona (el responsable de un menor), se anota su
  nombre. Antes de anotar, un aviso pide que se revise que está todo.
- **Deshacer** (`metropolitano_guarda_deshacer`): una devolución marcada por
  error vuelve a «guardado», salvo que ese número ya se le haya dado a otra
  persona (lo dice el índice único); una entrega anotada por error queda
  «anulada», no se borra. Cada fila dice quién la entregó, quién la devolvió y
  cuándo. No reparte permisos, accesos ni dinero: no va a la bitácora de
  auditoría.
- La lista se vuelve a leer cada 20 segundos (no mientras alguien escribe en
  un formulario de la tarjeta: se le borraría lo escrito), y se pide solo lo
  guardado más lo de hoy, de mil en mil. «Lo que sigue guardado» va por número
  de bolsa, como los estantes, para revisarlo antes de cerrar la bodega.
- **La mesa la puede atender un voluntario** (pedido del dueño, 30/11/2026:
  «Es un voluntario, amplía el buscador»). El buscador para agregar a alguien
  al equipo (`metropolitano_equipo_buscar`, solo de administración) encuentra
  cualquier cuenta —alumno, árbitro, profesor— por su nombre o su correo, y
  muestra el rol y el correo para no confundir a dos personas con el mismo
  nombre. Antes solo encontraba cuentas de profesor. Como un voluntario puede
  tener cuenta de alumno y sin paquete, `js/acceso-vigente.js` no tapa ni la
  guarda ni la organización (`FUERA_DE_LA_ACADEMIA`, como la tesorería): quién
  entra lo decide la base (`metropolitano_en_equipo()`). Estar en el equipo
  deja ver la checklist de la organización y la guarda, nada más de la
  Academia: el resto de las páginas se le sigue tapando sin paquete.
- **El QR se lee con `js/metropolitano-lector-qr.js`**, la misma copia que usa
  la acreditación (antes estaba dentro de `js/metropolitano-acreditacion.js`):
  el día que cambie el QR del gafete, las dos mesas siguen encontrando a la
  gente. Es la quinta página con la cámara en `_headers`.

`verificar-metropolitano-guarda.js` lo prueba con un doble que lleva la guarda
en memoria y contesta como la base. En la base se probó, dentro de una
transacción que se deshizo, impersonando a alguien de afuera, a anon y a una
persona del equipo que no administra: afuera no ve ni anota nada (42501) ni
lee filas, anon no tiene execute, nadie escribe directo en la tabla, la misma
persona no puede tener dos bolsas, una bolsa ocupada no se vuelve a dar, con
identificación y sin nota no se devuelve, devolver dos veces no pasa, y
deshacer una devolución cuyo número ya se reusó no pasa.

#### Las llaves de las habitaciones

Pedido del dueño (24/12/2026): «Agregar al guarda de dispositivos un espacio
donde pueda anotar quién tiene la llave de habitaciones o si la tenemos
nosotros». Es el botón «Llaves de habitaciones» de `metropolitano-guarda.html`
(`js/metropolitano-llaves.js`; migración `20261224143629_metropolitano_llaves`):

- **Las habitaciones salen del albergue** (`metropolitano_albergue_cuartos`),
  solo las que se nos prestan: sin la 312, la 313 ni los espacios con
  colchonetas.
- **Tres estados, no dos**: la tenemos nosotros, la tiene alguien, o **sin
  anotar**. Dar por nuestra una llave que nadie anotó sería inventar. Para no
  tocar 56 botones al recibir el juego, uno solo pasa todas las que están sin
  anotar a «la tenemos nosotros» (`metropolitano_llaves_recibir`).
- **Cada cambio es una fila nueva** de `metropolitano_llaves`; quién la tiene
  es la última. Las anteriores salen en «Antes», y un error se corrige
  anotando de nuevo. Cada fila guarda quién la anotó.
- Quien se la lleva se elige de los inscritos (por el código MET-… o el nombre
  completo) o se escribe, si es un acompañante o alguien sin inscripción.
- **Dos celulares a la vez**: se manda el último movimiento que se vio
  (`p_visto`) y la base rechaza si ya hay otro.
- **No muestra quién duerme en cada habitación**: la guarda la atienden
  voluntarios, y la asignación no se le dice a nadie hasta que el dueño la
  confirma.
- El permiso es el de la guarda (`interno.metropolitano_puede('guarda')`). Se
  probó en la base, en una transacción que se deshizo: alguien de afuera y anon
  reciben 42501 y no leen filas, y ni administración escribe directo en la tabla.

- **También se ve y se anota en el albergue** (pedido del dueño, 25/12/2026:
  «Agregar de que ya la llave se entregó»). En `metropolitano-albergue.html`,
  cada tarjeta y la habitación abierta dicen si la llave se entregó, a quién y
  cuándo; «Entregar la llave» propone al encargado de esa noche, y se puede
  elegir a otro de la habitación o escribir un nombre. En el mapa sale 🔑.
  Son **los mismos movimientos** de la guarda, no otra tabla: lo que se anota
  en una página sale en la otra. La llave es de **ahora**, no de la noche que
  se mira. Aquí «sin anotar» y «la tenemos nosotros» se leen igual: «sin
  entregar». Si las llaves no se pudieron leer, se dice eso y no «sin entregar».

Lo prueban `verificar-metropolitano-guarda.js` y
`verificar-metropolitano-albergue.js`.

#### Los celulares de la organización

Pedido del dueño (8/12/2026): consiguió 17 celulares (Moto G Play 2024, Android
14) para el torneo y quiere «tener control de los 17»: que cada uno haga
**únicamente lo que se le asigne** —la guarda de dispositivos, la acreditación,
el portón del parqueo— y, después, «que solo se bloquee mientras yo decida,
como el modo concentración en la mesa del árbitro». `metropolitano-dispositivos.html`
es su página (solo administración); `metropolitano-dispositivo.html`, la que
abre el celular.

- **Hay dos candados distintos y los dos hacen falta.** El del sitio: cada
  celular tiene su propia cuenta con UNA tarea, y la base solo le deja usar
  esa (`metropolitano_dispositivos`). El del aparato: que no se pueda salir a
  otras apps. **Una página no puede bloquear un aparato** (ver «El modo
  concentración de las tablets»): lo hace Android, con **«Fijar apps»** y su
  PIN para soltarla.
- **Primero se armó con Fully Kiosk, y se quitó el mismo día.** La primera
  versión encendía y apagaba el bloqueo desde esta página con la interfaz de
  JavaScript de Fully (`fully.lockKiosk()`, licencia PLUS). El dueño decidió
  no usar Fully (8/12/2026), así que se quitó todo: el botón «Bloquear», los
  avisos de «Sin Fully» y el lector de QR de Fully. Lo que queda en la base de
  aquella versión —la columna `bloqueado` y `metropolitano_dispositivo_bloquear()`—
  no lo usa ninguna página; se dejó porque ya estaba aplicado y no abre nada
  (solo administración la llama). Si algún día vuelve una app de quiosco que
  se deje mandar desde una página, está ahí.
- **Fijado, Chrome igual deja escribir otra dirección**: por eso el celular
  se instala como **su propia app**, «Celular Metropolitano»
  (`manifest-metropolitano-celular.json`, en `PROPIAS` de
  `herramientas/pwa-cabecera.py`; los íconos, el caballo de la marca en dorado
  sobre el petróleo, los arma `herramientas/metropolitano-celular-iconos.py`).
  Instalada se abre sin barra de direcciones y arranca en la página de
  vincular, que la manda a su tarea; lo que se fija es esa app. La página de
  vincular, abierta en el navegador, no sigue de largo: muestra el botón
  Instalar «Celular Metropolitano» (escucha ella misma `beforeinstallprompt`:
  el cartel de `js/pwa.js` sale una sola vez, y aquí instalarla es un paso de
  la puesta a punto) o, si Chrome no lo ofrece, los pasos del menú. La tarjeta
  de cada celular dice si está «Abierto como app» o «Abierto en el navegador»
  (`display-mode: standalone`): que esté fijado no lo puede saber una página.
- Mientras el celular está en su tarea, la pantalla no se apaga (Screen Wake
  Lock, que el navegador suelta al esconderse la página y se vuelve a pedir
  al volver), y la batería sale de `navigator.getBattery()`.
- **La cuenta de un celular no es la de una persona del equipo.** Ponerla en
  `metropolitano_equipo` le abría la checklist, la guarda, el portón y la
  acreditación juntos. La crea la Edge Function `metropolitano-dispositivos`
  (`crear`, solo administración, con `soy_admin()` y el token de quien llama):
  un correo de `alumno.ajedrez-integral.com` (el dominio sin buzón), una
  contraseña al azar que nadie conoce y el rol `'arbitro'`, que ya no es de la
  Academia (no sale en ninguna lista de alumnos y `acceso_vigente()` le dice
  que no). Por ese rol, `js/acceso-vigente.js` mandaría la cuenta al panel de
  arbitraje: sus tres páginas van en `FUERA_DE_LA_ACADEMIA`. Nace entera o no
  nace: si falla el perfil o la fila, se borra.
- **El permiso mira la sesión, no solo la cuenta.**
  `interno.metropolitano_dispositivo_puede(tarea)` dice que sí solo si la
  cuenta es un celular encendido con esa tarea **y** el `session_id` del token
  sigue en `auth.sessions`. Desvincular (`metropolitano_dispositivo_desvincular`)
  y vincular otro aparato en su lugar borran las sesiones de la cuenta: el
  aparato viejo (uno perdido, uno robado) queda afuera **en el acto**, aunque
  su token todavía no venza. `interno.metropolitano_puede(tarea)` junta las dos
  vías: la de siempre (el equipo para la guarda y el portón, administración
  para la acreditación) o el celular de esa tarea. Las seis funciones de la
  guarda y del portón, y las políticas de `metropolitano_guarda` y
  `metropolitano_parqueo_entradas`, preguntan eso ahora; anotar una entrada al
  parqueo también la puede el celular de la acreditación, que tiene el botón
  «Entra con la placa». El cambio de las seis se hizo en un bloque que
  reemplaza SOLO la línea del permiso y se detiene si no la encuentra
  exactamente una vez: el resto de cada función quedó como estaba.
- **La acreditación en un celular lee lo justo.** La página leía
  `metropolitano_inscripciones` entera (solo administración: pagos,
  contactos, documentos). Administración la sigue leyendo así; el celular usa
  `metropolitano_acreditacion_personas()`: lo que se mira en la entrada, del
  documento solo los últimos 4 (se busca por ellos) y de la edad solo si es
  menor. «Llegó» pasa a `metropolitano_acreditar_llegada()`, que devuelve solo
  la llegada (la vieja `metropolitano_acreditar` devolvía la fila entera, y
  sigue ahí, solo para administración).
- **Vincular sin contraseñas.** «Vincular» pide un código
  (`metropolitano_dispositivo_codigo`: 64 hex, 15 minutos, una sola vez; en la
  base queda su sha256) y lo muestra en QR:
  `metropolitano-dispositivo.html#v=<código>`, detrás del `#` para que no viaje
  al servidor. El celular lo escanea con su cámara (abre Chrome en esa
  dirección) o desde esa página (con `BarcodeDetector`);
  la Edge Function (`vincular`, sin sesión, por eso `verify_jwt` en false) lo
  canjea con `metropolitano_dispositivo_canjear()` —que solo puede llamar la
  clave de servicio y borra las sesiones viejas—, arma un enlace de ingreso
  con `generateLink` (no manda correo: el dominio no tiene buzón) y le
  devuelve al celular solo el `token_hash`, que la página canjea con
  `verifyOtp`. Si el navegador tenía otra cuenta abierta, pregunta antes de
  cerrarla.
- **El celular le pregunta a la base cada 10 segundos** en sus páginas
  (`metropolitano_dispositivo_yo`, que además anota cuándo se vio, a lo sumo
  cada 15 s, y cómo está el aparato: si está como app, si la pantalla se queda
  encendida, la batería) y obedece. `js/metropolitano-dispositivo.js`
  es la única copia: lleva al celular a la página de su tarea si abre otra,
  esconde la barra del Metropolitano y las migas (`.metro-celular`), pone la
  franja con su número y su tarea, y si lo apagaron o lo desvincularon tapa la
  página (`alertdialog`, lo de abajo `inert`). Con una respuesta que no es la
  de un celular (otra cuenta, o el «[]» de los dobles) no toca nada.
- **La tarjeta de cada celular dice con palabras** si está en línea (se vio
  hace menos de un minuto), si está abierto como app o todavía en el
  navegador, si la pantalla se queda encendida y la batería. Apagar corta en el acto;
  borrar borra la cuenta (lo que anotó se queda, con `entregado_por` nulo: por
  eso la página recomienda apagar).
- **Los árbitros no necesitan cuenta de celular**: entran a sus mesas con el
  código de 8 letras de Pareo Integral (`pareo.html#codigo=…`, ver «Pareo
  Integral: entrar con el código en el celular del adjunto»). Su celular se
  fija igual, con Chrome en esa dirección; esta página no lo ve, porque Pareo
  Integral no carga `js/metropolitano-dispositivo.js`.
- **El portón del parqueo no tenía la cámara.** `metropolitano-parqueo.html`
  ofrecía «Escanear el QR del gafete», pero `_headers` no le daba
  `camera=(self)`: el navegador la negaba en silencio. Se le dio, y también a
  `metropolitano-dispositivo.html` (su código).
- La tabla lleva la bitácora de auditoría solo en las columnas que dan o
  quitan algo (`interno.auditar('numero', 'nombre', 'funcion', 'persona_id',
  'activo', 'bloqueado', 'vinculado_en')`): ni el pulso de cada 15 s ni el
  código. Está en `VIGILADAS`.

La migración es `metropolitano_dispositivos` (aplicada el 8/12/2026,
`20261208180458`). En la base se probó, dentro de una transacción que se
deshizo e impersonando a la cuenta de un celular de la guarda: usa la guarda y
nada más (ni el portón, ni la acreditación, ni la checklist: 42501), no lee
ninguna tabla directa; con un `session_id` que ya no existe o sin él, no puede
nada; apagado, tampoco; con la tarea cambiada a la acreditación, lee la lista
justa (sin documento ni nacimiento) y no la guarda; no bloquea, no canjea;
anon no tiene execute; el canje con la clave de servicio sirve una sola vez y
borra las sesiones. Lo prueba `verificar-metropolitano-dispositivos.js`
(también roto a propósito: sin esconder la barra o con Fully otra vez, salta).

#### Las cámaras del torneo

Pedido del dueño (8/12/2026): «usar celulares como cámaras, transmitir lo que
pasa dentro del torneo y tirar la señal a una página de la organización».
Eligió **las dos cosas**: una sala de control para la organización con todas
las cámaras, y una al aire para el público, **con el retraso que elija la
organización, que puede ser 0**. Lo pensó para 4 a 8 cámaras.

**Primero se hizo con LiveKit y el 9/12 se pasó a Cloudflare Realtime.** El
plan gratis de LiveKit graba 60 minutos al mes (el torneo pide unos 1500: una
cámara al aire 5 horas los 5 días) y conecta 5000 minutos (8 cámaras 25 horas
son unos 12 000). Alcanzaba pagando el plan de 50 dólares más unos 18 de
grabación extra en diciembre; el dueño eligió no pagarlo. Cloudflare Realtime
(el SFU de Cloudflare) regala 1000 GB al mes y lo que se publica no cuenta: el
torneo gasta unos 150. **No graba**, así que la grabación la hace la
computadora de la sala de control (abajo). LiveKit sigue siendo el de la
llamada de la clase en vivo; las cámaras ya no lo usan.

- **La cámara es un celular de la organización más**, con la función
  `camara` (`metropolitano_dispositivos`): se agrega, se vincula, se apaga y
  se desvincula igual que los otros, y Android lo deja fijo en su página
  (`metropolitano-camara.html`). Publica **solo video**: ni micrófono (en la
  sala de juego se guarda silencio, y hay menores) ni pantalla. La página no
  pide el micrófono y la Edge Function rechaza una oferta con audio.
- **Cada cámara publica en su propia sesión de Cloudflare**, que abre la Edge
  Function `metropolitano-camaras` (el secreto de la app de Realtime no sale
  del servidor) y anota en `metropolitano_camaras_senal` con el token de la
  cámara. El celular renueva la señal cada 20 s directo con la base
  (`metropolitano_camara_senal`); **la que no renovó en 75 s no aparece**. Si
  se corta, vuelve a publicar sola con otra sesión.
- **La sala de control** (`metropolitano-camaras.html`) pregunta cada 6 s qué
  cámaras tienen señal (`metropolitano_camaras_senales()`: solo
  administración y el equipo; una cámara no ve a las demás) y pide el video de
  las que todavía no tiene, o que volvieron con otra sesión, **en una sola
  conexión** (`tracks/new` con pistas remotas y la renegociación que pide
  Cloudflare). Las ve con uno o dos segundos de atraso. La ven administración
  y el equipo (`metropolitano_en_equipo()`); **solo administración** pone una
  cámara al aire, la quita y cambia el retraso. Quién es quién lo dice
  `metropolitano_camaras_quien()`, con el token de quien llama.
- **La computadora que pone la cámara al aire es la que la graba**: con
  MediaRecorder, en pedazos de unos 4 s, **cada uno un archivo entero** (un
  MediaRecorder nuevo por pedazo, que se puede reproducir solo), MP4 si el
  navegador lo graba (lo reproduce también el iPhone) y si no WebM. El cambio
  de un pedazo al siguiente lo marca el primer `dataavailable` del grabador
  (`start(4000)`), no un `setInterval`: con la ventana minimizada, Chrome
  demora los relojes de la página hasta un minuto. Los sube a la Edge
  Function, que los guarda en una **cubeta privada de Cloudflare R2**, una
  carpeta por tramo (cada vez que se pone una cámara al aire).
- **Un solo grabador por tramo**: cada pestaña de la sala de control inventa su
  número (`sessionStorage`), `metropolitano_transmision_poner()` lo anota en
  el tramo y la Edge Function solo acepta pedazos de ese
  (`metropolitano_transmision_grabando()`). Con dos computadoras abiertas no
  suben las dos; la otra dice que no graba y ofrece «Grabar desde esta
  computadora» (un tramo nuevo con ella de grabadora). **Esa computadora no se
  cierra mientras haya transmisión**, y la página lo dice.
- **El nombre de cada pedazo dice cuándo terminó** (la hora del servidor de la
  Edge Function, no la de la computadora), cuánto dura, con qué se grabó y 12
  letras al azar: `<carpeta>/<fin ms>-<dura ms>-<avc1|vp8|vp9>-<azar>.<mp4|webm>`.
- **El retraso lo pone el servidor, nunca la página.** Si el público recibiera
  el video en vivo y el reproductor lo atrasara, cualquiera lo adelantaría
  desde la consola y le pasaría jugadas a un jugador. El worker (`/en-vivo/…`,
  en `worker.js`) es el único que lee la cubeta: lista los pedazos del tramo
  (ListObjectsV2, desde un poco antes del corte), le da al público solo los que
  terminaron antes de «ahora menos el retraso», y **un pedazo más nuevo
  contesta 404 aunque exista** (la hora va en el nombre; sin las letras al
  azar, nadie adivina el nombre de uno). Con retraso 0 el público queda unos
  10 segundos detrás (un pedazo, la subida y la vuelta de la página); la sala
  de control sigue en vivo.
- **La página pública pega los pedazos con MediaSource** (ManagedMediaSource
  en el iPhone), en modo `sequence`: cada archivo empieza su reloj en cero y el
  navegador lo pone a continuación del anterior. Arranca con los dos últimos,
  borra lo ya visto y salta cerca del final si se quedó atrás. Antes era HLS
  con hls.js (la lista la escribía LiveKit); se quitó.
- **Al cambiar de cámara no se corta lo que va con retraso**: el worker busca
  el tramo que estaba al aire hace «retraso» segundos
  (`metropolitano_transmision_publica()` le da los tramos que todavía pueden
  verse), y la página arma el reproductor de nuevo cuando cambia el tramo. Al
  quitar del aire, el público sigue viendo hasta llegar a ese momento.
- **R2 se lee por la API de S3 firmada en el worker (AWS4) y no con un binding
  de R2**, a propósito: un binding a una cubeta que todavía no existe hace
  fallar el despliegue del sitio entero. Sin los secretos, `/en-vivo/` contesta
  503 y la página pública dice que no hay transmisión.
- **Lo escribe la base**: `metropolitano_transmision` (una fila: qué cámara,
  con cuánto retraso y quién graba; con bitácora),
  `metropolitano_transmision_tramos` y `metropolitano_camaras_senal` no tienen
  política de escritura; las escriben `metropolitano_transmision_poner()`
  (solo `soy_admin()`, que la sala de control llama directo) y
  `metropolitano_camara_senal()` (solo el celular cámara con la sesión viva).
- **Lo que se gasta**: cada cámara sube 1,5 Mbps a 720p. Cloudflare Realtime
  cobra lo que sale hacia quien mira, después de 1000 GB al mes; R2 no cobra lo
  que se baja, así que el público no suma costo de ancho de banda. La
  computadora de la sala de control baja todas las cámaras y sube la que está
  al aire: necesita buen internet. **La cubeta lleva una regla de ciclo de vida
  que borra lo de más de 3 días**: la política de privacidad promete que el
  video «se borra a los pocos días».
- **Las bases del torneo ya lo cubren**: «La FCA puede usar fotos y videos del
  torneo, de participantes y acompañantes, en sus canales oficiales»
  (`metropolitano-2026.html`). En la política de privacidad, Cloudflare dice
  ahora lo de las cámaras (Realtime y R2).
- **Para encenderla** (una vez): crear una app de **Realtime SFU** en el panel
  de Cloudflare (secretos de Supabase de la función: `CF_REALTIME_APP_ID` y
  `CF_REALTIME_APP_SECRET`); la cubeta en Cloudflare R2 y dos tokens de R2, uno
  que escriba (secretos de Supabase: `R2_ENDPOINT`, `R2_BUCKET`,
  `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`) y otro que solo lea (los mismos
  nombres, como secretos del worker en Cloudflare). Y la regla de ciclo de vida
  de 3 días.

Lo prueba `verificar-metropolitano-camaras.js` (roto a propósito, dejando
pasar todos los pedazos sin mirar el retraso, salta). Impersonando roles en
SQL: una cuenta cualquiera no ve las tablas, ni la señal de las cámaras, ni
puede poner nada al aire (42501); administración sí; anon solo llama a lo
público.

- **La página del celular cámara necesita su regla en `_headers`.** La de
  `/*` apaga la cámara en todo el sitio (`camera=()`); sin la regla de
  `/metropolitano-camara` (y su `.html`), Chrome le niega la cámara aunque el
  celular haya dado el permiso, y la página dice «no dio permiso». Pasó en la
  primera prueba con un Moto G Play (9/12/2026): los verificadores abren las
  páginas sin esas cabeceras y no lo veían. Ahora
  `verificar-metropolitano-camaras.js` mira que estén las dos.
- **El video sale acostado porque la página se fija de lado.** El video de un
  celular tiene la forma de su pantalla: parado, sale vertical, y el público
  lo ve angosto, con franjas negras (pasó en la primera prueba). Al tocar
  «Empezar a mandar video» la página se pone en pantalla completa y fija la
  orientación de lado (`screen.orientation.lock("landscape")`, que Chrome solo
  deja en pantalla completa y después de un toque), así sale horizontal aunque
  la rotación automática esté apagada. Si el video igual sale parado, un
  aviso lo dice con palabras y ofrece «Fijar de lado». La pantalla no se
  apaga sola (el candado de `js/metropolitano-dispositivo.js` pide el
  `wakeLock`), pero si alguien bloquea el celular o se cambia de app, Android
  pausa la página y la cámara se cae de la sala de control; al volver al
  frente se reconecta sola.
- **Varias cámaras a la vez: pantalla dividida, grabada como UN video.**
  Administración marca «En la pantalla dividida» en dos o más cámaras (hasta
  9) y las pone al aire juntas. La base guarda la lista
  (`metropolitano_transmision.camaras`, migración
  `metropolitano_camaras_mosaico`; la primera sigue en `camara`, que es lo que
  mira lo público) y la computadora que graba las dibuja en un lienzo de
  1280 × 720 repartido en cuadros (2 lado a lado, hasta 4 en 2 × 2, hasta 6 en
  3 × 2, hasta 9 en 3 × 3), cada una entera en su cuadro, con su nombre y
  «sin señal» si se cae, y graba el lienzo. Por eso no cambian ni la Edge
  Function, ni el worker, ni la página pública. El ritmo del dibujo lo marca
  un Web Worker (`js/metropolitano-mosaico-reloj.js`): los relojes de la página
  se frenan con la pestaña detrás de otra, y la transmisión saldría congelada.
  Aun así, la página pide dejar esa pestaña a la vista.
- **Sumar y sacar cámaras desde su tarjeta, y el marco del torneo** (pedido
  del dueño, 10/12/2026: «solo me deja poner en vivo 1, la idea es poder
  poner todas»; la pantalla dividida existía, pero con casillas en las
  tarjetas y el botón que la ponía arriba, lejos: no se encontraba). Ahora
  cada tarjeta tiene «📺 Poner al aire sola» (o «Dejar solo esta») y, si ya
  hay otra al aire, «➕ Sumar al aire» / «➖ Sacar del aire», que cambian la
  lista sin tocar las demás; arriba, «Poner todas al aire» (las primeras 9).
  Las casillas se quitaron. Y **lo que se graba lleva siempre el marco del
  Metropolitano, también con una sola cámara**: las hojas del torneo arriba
  (`hojas-arriba.jpg`) y una franja `#1d134d` abajo con el logo blanco,
  «XLVII Torneo Internacional 2026», las fechas y la sede, el día (en hora de
  Costa Rica), qué cámaras se ven y la marca de agua de Ajedrez Integral (en
  blanco, para que se lea sobre el azul). Va dentro del video, no alrededor
  en la página pública: así lo lleva también la pantalla completa y la
  grabación. Blanco sobre `#1d134d` da 16,8:1 y `#d6e2f5`, 12,8:1. Por eso
  la grabadora graba siempre el lienzo, y con una sola cámara también pide
  dejar la pestaña a la vista.
- **La batería y el bloqueo de cada celular cámara** (pedido del mismo día:
  «que muestre la batería y la opción de evitar que se bloquee el
  dispositivo para que la cámara no se trabe»). Si el celular se bloquea,
  Android pausa la página y la cámara se congela. El celular ya le contaba a
  la base cada 10 s su batería y si la pantalla se queda encendida
  (`aparato` de `metropolitano_dispositivos`): la sala de control lo lee
  (solo administración, por la RLS de esa tabla) y lo dice en cada tarjeta,
  en rojo y con palabras si la batería está en 20 % o menos sin cargar o si
  se puede bloquear. En el celular, la página dice la batería y si la
  pantalla se queda encendida y ofrece «🔆 Evitar que se bloquee» (vuelve a
  pedir el Wake Lock, con el toque; también al tocar «Empezar a mandar
  video», y otra vez si Android lo suelta). Si Chrome no lo deja —casi
  siempre por el ahorro de batería—, lo dice con el nombre del error y
  muestra los pasos: apagar el ahorro de batería y subir el tiempo de
  pantalla. Una página no puede impedir que alguien apriete el botón de
  encendido; la página lo advierte.
- **Partidas, rondas y clasificación junto con las cámaras** (pedido del
  10/12/2026: «poder elegir qué partidas se pueden ver en ese lugar, poder
  publicar alguna ronda o todas, clasificación»). En la sala de control,
  solo administración, una caja por torneo: el enlace de la transmisión
  pública de Lichess que arma Pareo para DGT, qué mesas se ven (ninguna,
  todas o hasta 12 por número de mesa, para que la elección siga valiendo en
  la ronda siguiente; «Revisar las partidas» trae la ronda en curso para
  marcarlas), qué rondas se publican y si la clasificación. «Publicar» manda
  los cuatro torneos y `metropolitano_transmision_publico_poner()` (solo
  `soy_admin()`, valida cada clave) lo deja exactamente así en
  `metropolitano_transmision.publico`, anotado en la bitácora. Lo lee
  cualquiera con `metropolitano_transmision_publico()`: es lo que ya está a
  la vista. Debajo del video, `metropolitano-en-vivo.html` incrusta las
  partidas de Lichess (la ronda entera si son todas; una por mesa si no).
  Lichess es la transmisión **pública**, que ya lleva su retraso: las
  partidas nunca van más adelante que eso, aunque el video tenga otro
  retraso. chess-results no deja incrustar sus páginas (`X-Frame-Options:
  DENY`, visto el 10/12/2026), así que las rondas y la clasificación las lee
  `metropolitano-chess-results` con `accion: "publico"`: el número de cada
  torneo (`chess`, que la sala pone de `MetropolitanoReglas.TORNEOS`) y qué
  rondas salen de la base, nunca de la página, y solo pide art=2 (todas las
  rondas pareadas en una página) y art=1. Los lectores de esas tablas son
  los de `sala-jugadores`, en una sola copia
  (`_compartido/chess-results-tablas.ts`). Todo lo de afuera va por
  `textContent`. Lo comprueba `verificar-metropolitano-camaras.js`.
- **La pantalla completa lleva los tableros al lado** (pedido del 10/12/2026:
  «que los tableros se vean en la pantalla de las cámaras, junto a ellas, para
  cuando le doy toda la pantalla se vea todo»). Las partidas de Lichess no se
  pueden pintar dentro del lienzo que graba la sala de control (son iframes de
  otro sitio), así que la pantalla completa de `metropolitano-en-vivo.html` no
  es la del video sino la de `#escenario`: el video a la izquierda y las
  partidas a la derecha, sobre el azul del torneo. El video lleva
  `controlslist="nofullscreen"` para que su botón propio no deje los tableros
  afuera; doble clic en el video hace lo mismo que el botón. Al entrar, las
  partidas se mudan de su sección al escenario y al salir vuelven, con
  `moveBefore` donde existe para que Lichess no se recargue. En el iPhone no
  hay pantalla completa de un elemento: ahí el botón da la del video solo.
  Lo comprueba `verificar-metropolitano-camaras.js`.
- **La sala de control como un OBS: escenas** (pedido del 10/12/2026: «un
  control tipo OBS en la web donde podamos elegir diferentes escenas y
  opciones, y acomodar todo a gusto»). Solo administración, en
  `metropolitano-camaras.html`. Una escena junta fuentes: cámaras (por
  número), el marco del torneo, textos, imágenes, tableros (torneo y mesa) y
  la clasificación o el pareo de una ronda. Se acomodan arrastrando y
  estirando su caja sobre la **vista previa** (con el teclado: Tab llega a
  cada caja, las flechas la mueven de a 8 px y Mayúscula + flechas la
  estiran; la posición también va escrita en el panel). «Pasar al aire»
  (corte o fundido de 700 ms) la manda al **programa**. Decisiones:
  - **Todo en la fila única** de `metropolitano_transmision`: `escenas` (la
    biblioteca), `imagenes` (`{id: data URL}`, achicadas en el navegador a
    1280 × 720 y pasadas a WebP; hasta 16, 1 MB cada una, 8 MB juntas),
    `escena` (la del aire; null = el mosaico automático de siempre) y
    `escenas_en`. La forma la valida la base
    (`interno.metropolitano_escena_error`: claves permitidas por tipo,
    rangos, colores, torneos), porque lo que se guarda lo dibuja la
    computadora que graba y lo ve todo el mundo. Escriben solo
    `metropolitano_transmision_escenas_guardar()` y
    `metropolitano_transmision_escena_poner()`, con `soy_admin()`. La
    bitácora anota `escena` y `escenas`, no las imágenes (serían megas).
  - **Cambiar de escena no crea un tramo**: el lienzo es el mismo y solo
    cambia lo que se dibuja, así que el público no ve el salto que da cambiar
    de cámara. Si no había nada al aire, «Pasar al aire» pone primero la
    escena y después la transmisión (con las cámaras de la escena, o una
    conectada si no lleva), para que la grabación empiece ya con ella. Los
    botones de las tarjetas («Poner al aire sola», «Quitar del aire») vuelven
    al mosaico automático. Administración lee la transmisión cada 4 s (antes
    15) para que una escena puesta desde otra computadora llegue pronto a la
    que graba.
  - **Se puede poner al aire una escena sin guardarla**: `escena_poner`
    recibe la escena entera, no un id. La lista avisa «Hay cambios sin
    guardar»; si otra computadora guarda, esta vuelve a leer solo si no tiene
    nada sin guardar.
  - **Un solo motor** (`js/metropolitano-escenas-motor.js`) dibuja la vista
    previa, el programa y lo que se graba; ahí vive también el marco, que
    salió de `metropolitano-camaras.js`. Los datos (tableros y tablas) los
    trae `js/metropolitano-escenas-datos.js`, solo para las escenas que se
    miran.
  - **Tableros**: de la transmisión pública de Lichess del torneo (la de
    «Partidas, rondas y clasificación», `publico[t].lichess`), la ronda que
    Lichess muestra, cada 10 s; la posición la saca chess.js del PGN (nada se
    inventa). Las piezas son las letras de ajedrez de Unicode con el
    selector de texto `U+FE0E`, para que no salgan como emoji. **Al aire van
    con dos retrasos**: el de Lichess y, encima, el del video.
  - **El reloj de cada jugador** (pedido del 10/12/2026) va a la derecha de
    su nombre, en la franja del tablero. Sale de los `[%clk h:mm:ss]` que
    Lichess pone en cada jugada (DGT los manda desde el reloj): el último de
    cada color es lo que le quedaba al jugar. Al que le toca se le descuenta
    el tiempo desde que la sala vio esa posición, así que corre como un reloj
    aunque no sea exacto (Lichess ya va con retraso y se pregunta cada 10 s);
    se corrige solo con la jugada siguiente. El del que piensa va en
    amarillo (`#f0b429` con `#1d134d` encima, 9:1); terminada la partida no
    corre. Sin `[%clk]` en el PGN, no se dibuja reloj.
  - **La última jugada** (pedido del 10/12/2026): sus dos casillas van
    marcadas con el verde de Lichess (`rgba(155,199,0,0.41)`) y, debajo del
    nombre de abajo, una franja azul dice «Jugada 8 · última: 7… d6» (el
    número es el de la jugada que se está jugando; la última, en notación
    española: R, D, T, A, C). Las da chess.js (`history({ verbose: true })`)
    al jugar el PGN, y el número sale de la FEN. Va con los nombres: un
    tablero sin nombres no lleva la franja, pero sí las casillas marcadas.
  - **La evaluación del motor** (pedido del 10/12/2026): una barra al
    costado de cada tablero (lo blanco es de las blancas) y el número
    escrito en la franja de la jugada («Motor: +0,4»; la barra sola no dice
    cuánto). Es la de los tableros DGT, `js/pareo-dgt-evaluacion.js`
    (Stockfish en la computadora que dibuja, una posición a la vez y
    guardada por FEN), sin otra copia, y **con su misma regla: solo con 15
    minutos o más de retraso del video**. En vivo, alguien con el celular en
    la sala podría ver la transmisión y soplársela a un jugador. La sala la
    enciende o la apaga al leer `retraso_s` (`MetroEscenasDatos.evaluar`); sin
    permiso no se analiza nada. La evaluación no sale del PGN de Lichess
    porque DGT no la trae.
  - **Plantilla «Dos jugadores y su tablero»** (pedido del 10/12/2026): una
    cámara a cada lado (las dos primeras, recortadas con «cubrir» para que
    se vea al jugador) y la partida en medio. Qué cámara es de quién lo
    decide quien la arma: la plantilla no lo sabe.
  - **El nombre de cada jugador debajo de su cámara** (pedido del
    10/12/2026): en cualquier texto, `{blancas A 1}` o `{negras A 1}` se
    cambia al dibujar por el nombre de ese jugador (torneo y mesa) de la
    partida de Lichess, así cambia solo con cada ronda; sin partida, una
    raya. La plantilla de dos jugadores trae los dos textos (izquierda
    blancas, derecha negras: si las cámaras están al revés, se cambia el
    texto). No hizo falta migración: es una fuente de texto como cualquier
    otra, y un texto con nombres también hace que se pida esa partida.
  - **La bandera de cada jugador** (pedido del 10/12/2026): en la franja del
    tablero, después de ♔/♚, y delante del nombre cuando un texto es solo
    `{blancas A 1}`. La federación sale de `[WhiteFed]`/`[BlackFed]` del PGN
    si Lichess la trae y, si no, de la clasificación de chess-results,
    buscando al jugador por su nombre sin tildes, comas ni orden («Pérez,
    Ana» es «Ana Perez»); por eso un tablero también pide la clasificación de
    su torneo. FIDE («CRC») → ISO («cr») y el dibujo son los de los gafetes
    (`js/gafetes-banderas.js`, `img/banderas/`), sin otra copia. Sin dato,
    sin bandera: no se adivina el país.
  - **El Elo de cada jugador** (pedido del 10/12/2026): « · 2310» después
    del nombre, en la franja del tablero y en el nombre de debajo de cada
    cámara. Sale como la bandera: `[WhiteElo]`/`[BlackElo]` del PGN y, si no
    viene o es 0, el de la clasificación de chess-results buscando por el
    nombre. Sin Elo, no se escribe nada (ni «0» ni «sin Elo»).
  - **La cuenta regresiva para la siguiente ronda** (pedido del 11/12/2026).
    En cualquier texto, `{cuenta A}` se cambia por «Ronda 3 en 12:34» (con
    horas, «1:02:05»; con días, «1 día y 1:01:01») y `{cuenta}` por la ronda
    más próxima de cualquier torneo, con su nombre («Metropolitano A · Ronda
    2 en 12:19»); después de la última, «Sin más rondas». Sale del horario de
    las bases (`MetropolitanoReglas.rondas()`, el mismo de la cuenta
    regresiva de la página del torneo), con la hora de Costa Rica ya escrita
    como instante: no depende de la zona de la computadora. Es la hora
    anunciada: si una ronda se atrasa, la cuenta llega a cero y pasa a la
    siguiente (no se adivina el atraso). Corre sola porque la escena se
    dibuja en cada cuadro. Plantilla «Cuenta regresiva» para entre rondas.
    Sin migración: es un texto como cualquier otro.
  - **Fluidez: nada pesado en el hilo que dibuja** (11/12/2026, «¿qué
    podemos mejorar para mayor velocidad y fluidez?»). Se midió: una escena
    con dos cámaras, tablero, nombres y marco se dibuja en ~1,8 ms (de 41 ms
    que tiene cada cuadro a 24 por segundo); lo caro era otra cosa. Cada
    10 s llega la ronda entera de Lichess y se volvía a jugar cada partida
    con chess.js (~3,5 ms cada una): con 60 tableros, ~200 ms sin dibujar,
    unos cinco cuadros perdidos en la grabación, un tirón cada 10 s. Ahora
    una partida con el mismo PGN que la vez anterior se queda como estaba, y
    solo se juega la que trae algo nuevo. Además, el «Programa» del editor
    copia el lienzo que se graba (`lienzoAlAire`) en vez de dibujar la
    escena otra vez; solo la dibuja si esta computadora no es la que graba.
  - **Tablas**: `metropolitano-chess-results` con `accion: "escenas"` y el
    número de chess-results de cada torneo (de `MetropolitanoReglas`), para
    administración y el equipo (`metropolitano_pareo_enlace_estado()` con el
    token de quien llama); trae la clasificación y todas las rondas con la
    misma caché de un minuto. Pueden ir en una escena aunque no estén
    publicadas debajo del video.
  - **El marco ocupa toda la pantalla**, así que su caja deja pasar el ratón
    a lo de abajo (`pointer-events-none`): sin eso no se podía agarrar nada
    debajo del marco. Se elige en la lista o con Tab.
  Lo comprueba `verificar-metropolitano-camaras.js` (la base, la función, el
  dibujo del tablero por sus casillas, arrastrar y el teclado, guardar,
  pasar al aire sin tramo nuevo).
- **Dónde queda la grabación**: solo lo que sale al aire, en la cubeta privada
  de R2, una carpeta por tramo (`metropolitano/<fecha>-<hora de Costa
  Rica>-<letras>/`) con pedazos de unos 4 segundos que se reproducen solos.
  Se borra a los 3 días por la regla de ciclo de vida; lo que haya que guardar
  se baja antes (con «Bajar este pedazo» en la página de revisión, o desde el
  panel de Cloudflare, R2 › la cubeta).
- **Revisar la grabación** (`metropolitano-grabacion.html`, solo
  administración): la lista de tramos de los últimos días, agrupados por día,
  cada uno con las cámaras que se veían (el tramo guarda `numeros`, así que
  una pantalla dividida dice «cámaras 1, 3 y 5»), y un reproductor que pone
  los pedazos uno tras otro, con «Ir a la hora» en hora de Costa Rica.
  - **Quién puede lo decide la base, no el worker**: el worker llama
    `metropolitano_grabaciones()` con el token DE QUIEN PIDE (no con la clave
    anónima), así que pasan la RLS y los dos pasos de PostgREST; si la base
    dice que no, el worker contesta 403 con el mensaje de la base.
  - **La cubeta la lee solo el worker**, y un `<video>` no manda el token.
    Por eso cada tramo llega con una llave: `vence.HMAC(carpeta|vence)` firmada
    con un secreto derivado del de R2, que vence a las 3 horas y no abre otra
    carpeta. La lista de pedazos se pide con la llave y pagina el ListObjects
    de R2 (más de mil pedazos en un tramo de una hora y pico).
  - **Sin MediaSource**: cada pedazo es un archivo entero, así que se cargan
    en el mismo `<video>` de a uno (el siguiente se trae de antemano). Moverse
    por la grabación es buscar el pedazo de esa hora, sin cuentas de buffer.
    La página de revisión **no tiene retraso**: el retraso es para el público.

#### Los correos del pago

- **Un envío se paga una sola vez**: verificar o rechazar el pago de alguien de
  una delegación lo hace para todos los que pagan en ella
  (`metropolitano_revisar`), con la misma nota.
- **A quien mandó el envío le llega un correo** cuando el pago queda
  verificado, o rechazado con el motivo (la nota de la organización) y el
  botón para subir otro comprobante. Uno por estado: si se rechaza, se corrige
  y se verifica, llegan los dos. El trigger `metropolitano_pago_avisa` llama a
  la Edge Function enseguida (y pg_cron reintenta cada 10 minutos); la función
  toma lo pendiente con `metropolitano_avisos_tomar()`, en un solo update, para
  que nunca salga dos veces. Las columnas `pago_aviso_*` dicen qué se avisó y
  si falló; en la lista de inscritos, «Correo del pago».

#### Corregir la inscripción

- **Cada envío tiene un enlace secreto** (`metropolitano_enlaces`: 64 hex, en
  una tabla que nadie lee desde afuera, ni administración por la RLS). Sale al
  terminar la inscripción («Guarda este enlace») y en los correos de quien la
  mandó. El secreto va detrás del `#` (`metropolitano-mi-inscripcion.html#t=…`):
  no viaja al servidor ni queda en sus registros.
- **Con él se corrige lo que no cambia el precio ni el torneo**
  (`metropolitano_corregir`): el correo y el teléfono, la emergencia, el viaje,
  las fechas del hospedaje (con las camas vueltas a contar) y de la
  alimentación, la dieta, la foto del gafete, la placa, y se suben otros
  comprobantes, hasta 5 por vez, que se SUMAN a los que ya había (el pago
  vuelve a «por revisar» y se le vuelve a avisar). Todo o nada. El nombre, el ID FIDE y el rol, con la organización; el torneo, ver «Cambiar los torneos de un inscrito».
- **Sin el enlace**, se pide con el código MET-… y el correo de quien mandó el
  envío (`metropolitano_pedir_enlace`, con el freno de las solicitudes): la
  respuesta es la misma coincida o no, para no decir qué correos existen, y el
  enlace llega por correo.
- Hasta el 26 de diciembre, cuando cierra la inscripción (después, el bucket
  ya no recibe archivos). La página va en español.

#### Cambiar los torneos de un inscrito (6/12/2026)

Pedido del dueño: MET-0098, inscrito en grupo solo en el blitz, también
quería jugar el clásico, y la encargada del grupo no tenía cómo agregarlo:
«que ella y nosotros podamos hacer modificaciones manuales». Hasta entonces
el torneo solo se cambiaba con SQL. Migración
`20261207012926_metropolitano_cambiar_torneos`; el control es uno solo,
`js/metropolitano-torneos-cambio.js`, para las dos pantallas.

- **Administración** (`metropolitano-inscritos.html`, «Cambiar los torneos»
  en la columna del rol de cada jugador activo): agrega, quita o cambia de
  clásico, **con un motivo obligatorio**, también después del cierre
  (`metropolitano_cambiar_torneos`, solo `soy_admin()`).
- **Quien mandó la inscripción** («➕ Agregar un torneo» en cada jugador de
  «Mi inscripción», con el enlace secreto): **solo agrega**, a alguien de su
  mismo envío, y mientras ese torneo se reciba (los clásicos hasta el 20, el
  blitz hasta el 26). Quitar un torneo es devolver dinero, y cambiar de
  clásico también: con la organización (`metropolitano_cambiar_torneos_enlace`).
- **Las mismas reglas que la inscripción**: un solo clásico, el A con 1900 o
  más, el B con menos, el U14 nacidos desde 2012. La pantalla apaga lo que no
  se puede y dice por qué (`MetropolitanoReglas.elegibles` y `.abierto`); para
  eso `metropolitano_mi_inscripcion()` devuelve ahora el Elo estándar y la
  fecha de nacimiento de cada jugador. La que decide es la base.
- **La base recalcula el monto**: lo que se agrega, con las reglas de HOY
  (el recargo del 17 al 20, el senior, gratis GM, IM y WGM, PayPal con su
  comisión); lo que se quita, con las del día en que se inscribió y su código
  de descuento. Con factura, la diferencia lleva su IVA (con la exoneración).
  **La licencia FCA no cambia**: es una por persona, como al inscribirse. La
  diferencia en colones va al tipo de cambio del BCCR de ese día.
- **Si el monto sube, el pago vuelve a «por revisar»** (ese estado no manda
  correo), y en «Mi inscripción» aparece la caja para subir el comprobante de
  lo que falta (por SICOP no se pide). Si baja, el monto baja y tesorería
  decide si se devuelve o queda a favor.
- **Queda anotado**: en `cobro_a_mano` (quién, cuándo, y «Torneos: Blitz →
  Blitz + U14 (+$35.00). <motivo>»), que tesorería ya enseña, y en la bitácora
  de auditoría (`torneos`, `monto_usd`, `monto_crc`, `pago_estado`).
- **Los precios están escritos tres veces, a la fuerza**: la página, la
  inscripción (`interno.metropolitano_persona`) y el cambio
  (`interno.metropolitano_torneos_cambio`), con las mismas líneas.
  `verificar-metropolitano.js` compara las del cambio con
  `js/metropolitano-reglas.js` igual que las de la inscripción; se rompió a
  propósito el precio del A solo en el cambio y saltó.
- **`metropolitano_mi_inscripcion` se cambió reemplazando un pedazo exacto** de
  su definición vigente (si no estaba tal cual, la migración se detenía), como
  `metropolitano_inscribir` en «Los menús de la alimentación».

En la base se probó con MET-0098, en un bloque que se deshizo: el A sin Elo, quitar con el enlace
y un enlace falso se rechazan; agregar el U14 suma $35,00 (₡15 584), deja el pago por revisar
y lo anota; sin cuenta de administración no se cambia nada.

`verificar-metropolitano.js` lo prueba en las dos pantallas: lo marcado y lo
apagado con su porqué, un solo clásico, el motivo obligatorio, lo que se
manda a cada función, el aviso de cuánto cambió el monto (y el de SICOP, sin
pedir comprobante) y que después del 20 los clásicos ya no se agregan.

#### Agregar el Blitz desde el formulario (22/12/2026)

Pedido del dueño: «si un jugador ya inscrito en el torneo desea participar en
el Blitz, puede volver a llenar el formulario o agregar su inscripción por ese
medio». Hasta entonces el formulario lo rechazaba («ya hay una inscripción…»)
y solo servía el enlace de «Mi inscripción», que sigue igual. Migración
`20261222204607_metropolitano_blitz_desde_formulario`; la pantalla es
`js/metropolitano-sumar-blitz.js` (la caja `#sumar-blitz`, arriba del
formulario).

- **Dos entradas**: «¿Ya estás inscrito? Agrega el Blitz aquí», y volver a
  llenar el formulario: en cuanto una persona sola da su ID FIDE (o documento)
  y su fecha de nacimiento, se la reconoce y la caja **reemplaza al
  formulario antes de que pague** lo que ya pagó. En un grupo no se reconoce
  sola (gastaría el freno de los envíos): el rechazo dice dónde está la caja.
- **Hacen falta los dos datos**: el ID FIDE es público. La respuesta trae el
  código, los torneos y el monto, nunca el nombre.
- **El precio no se escribe otra vez**: `metropolitano_blitz_ver()` hace el
  cambio con `interno.metropolitano_torneos_cambio` y lo deshace.
- **Conserva su código y sus datos**. Se suma solo el Blitz, el comprobante se
  agrega a los del envío y el pago vuelve a «por revisar». La forma de pago del
  envío no cambia: con qué se pagó el Blitz queda en la nota de tesorería.
  Quien se inscribió con PayPal paga con PayPal (su precio lleva la comisión).
  Sin costo o por SICOP no se pide comprobante.
- Solo suma el Blitz, hasta el 26. Un clásico, en «Mi inscripción» o con la
  organización.

En la base se probó en un bloque que se deshizo, con una inscripción de cada
forma de pago: otra fecha no encuentra a nadie, sin comprobante o con uno falso
no cambia nada, y dos veces no se puede. `verificar-metropolitano-blitz.js`
prueba la pantalla.

#### Las delegaciones, juntas y con su resumen (16/12/2026)

Pedido del dueño: «a todos los que se inscriben por delegación, hacerlos en
grupos para poder identificarlos más fácil y hacerme un resumen total por
delegación con montos, hospedajes, parqueos». En `metropolitano-inscritos.html`;
la cuenta es una sola, `js/metropolitano-delegaciones.js`.

- **Una delegación es su envío y los que se le agregaron después**: la clave es
  `agregado_a || grupo`, la misma de la cifra «Delegaciones». Cuentan las
  inscripciones activas. El nombre y el delegado salen del envío original.
- **«Resumen por delegación»** (la sección `#delegaciones`): una fila por delegación, por nombre, con el delegado (código y
  teléfono), las personas por rol y por torneo, el total en dólares y colones
  (el `monto_usd`/`monto_crc` que ya quedó en cada fila: con la licencia, el
  parqueo, la alimentación, el IVA y cualquier corrección a mano de tesorería),
  lo verificado, lo por revisar y lo rechazado, si tesorería dio el visto bueno,
  las licencias FCA (`licencia_crc`), el hospedaje en camas y noches-cama (cada
  persona más sus `acompanantes`, por las noches entre `hospedaje_desde` y
  `hospedaje_hasta`), la alimentación y el parqueo (vehículos, días, colones y
  placas), y una fila de totales. **Nada se vuelve a calcular**: solo se suma
  lo de las filas. El parqueo en colones es `parqueo_usd × tipo_cambio` de la
  fila redondeado a ₡50 (se cobró exacto en colones, de ₡50 en ₡50; sin
  redondear, la ida y vuelta por dólares daba ₡7 498 en vez de ₡7 500). «⬇ Resumen por delegación
  (CSV)» trae lo mismo, cada cifra en su columna. **Va en su ventana**, igual
  que «Títulos y normas» (pedido del dueño, 19/12/2026: «la lista por
  delegación que sea igual en una ficha»): la ficha «Resumen por delegación»,
  al lado de «Delegaciones», abre `<dialog id="delegaciones-ventana">`, y
  «Ver en la lista» la cierra antes de llevar el foco a la lista.
- **«Agrupar la lista: Por delegación»**, al lado del conteo de la lista: un
  título por delegación con sus personas, el delegado, el total y cómo va el
  pago (de la delegación entera; si un filtro esconde a alguien, lo dice); el
  delegado primero y después por rol y apellidos. Las inscripciones sueltas van
  al final, plegadas. «Ver en la lista», en el resumen, agrupa y lleva el foco
  al título de esa delegación.
- Verificador: `verificar-metropolitano-delegaciones.js` (con un doble: una
  delegación con un agregado y una anulada, otra con un delegado que no juega
  y una suelta). Se rompió a propósito contando las anuladas, y saltó.

#### ¿Quién viene?

- Una ficha en la página del torneo con los jugadores de cada torneo, por Elo,
  con su título, su federación y su delegación o club
  (`metropolitano_quien_viene()`, sin cuenta). **Con su nombre, solo quienes
  dieron el permiso de publicidad**; los demás solo se cuentan («y 3 más que
  no autorizaron publicar su nombre»). Nada de contactos, documentos ni
  fotos. En español, inglés y francés (`js/metropolitano-quien-viene.js`, que
  se pinta solo en cada idioma).
- La política de privacidad dice lo que se publica, el enlace para corregir y
  la hora de llegada que se anota en la entrada.

`verificar-metropolitano.js` prueba cada una: el árbitro de punta a punta, la
noche sin camas y el hospedaje lleno, el enlace al terminar, corregir (lo que
se manda, el comprobante subido, el pago por revisar) y pedir el enlace, la
acreditación con un lector de QR de prueba, «¿Quién viene?» en español y en
inglés, las camas, la logística y el Excel de Swiss-Manager en la lista de
inscritos, y los correos del pago y del enlace con el mismo código de la Edge
Function. En la base se probó, dentro de transacciones que se deshacen, que una
noche llena no deja pasar, que el árbitro entra con su enlace, que corregir
rechaza un correo malo y un comprobante que no existe, y que pedir el enlace
solo marca el envío cuando el correo coincide.

#### La imagen para compartir en redes

Pedido del dueño el 22/12/2026: la gente publicaba el frente del gafete. «📣 Imagen para compartir en redes» arma una imagen de 1080 × 1350 con la foto, el nombre, el torneo o el rol, las fechas y la marca de Ajedrez Integral en grande (`js/metropolitano-imagen-redes.js`).

- **Está en dos partes**: en «Mi inscripción» (el enlace del correo, un botón por persona), porque casi todos ya estaban inscritos, y al terminar una inscripción. Quien queda por aceptar (fuera de plazo) no la ve, ni quien solo compra parqueo. El que solo juega el Blitz sí.
- **No lleva lo que no se publica**: ni el código, ni el albergue, ni el parqueo, ni el QR.
- **La foto no se sube a ningún lado.** «Mi inscripción» no recibe la foto del gafete a propósito (el enlace secreto no da fotos ni documentos), así que ahí se elige una; al terminar de inscribirse ya sale puesta la del formulario. Sin foto, la marca ocupa su lugar.
- **La marca va al lado de la foto y a su altura**, no abajo: así no se va si alguien recorta la imagen.
- **La imagen se arma antes del toque**: el celular solo abre su menú de compartir si se llama en el mismo toque. Donde no se pueden compartir archivos, queda solo «Descargar».
- Está en español, inglés y francés (el francés, en `js/metropolitano-fr.js`). «Mi inscripción» es solo en español.

Lo revisa `verificar-metropolitano-imagen-redes.js`.

#### Comparte el torneo

Pedido del dueño el 29/11/2026, para que más personas se inscriban: al 29/11
no había ninguna inscripción real (solo dos anuladas), y cubrir los premios
pide unos 30 jugadores que paguen en el A, 30 en el B, 18 en el U14 y 75 en el
blitz (el XLVI tuvo 41). Lo que más trae gente es que cada uno invite a sus
grupos, así que se le dejó listo:

- **Una ficha «Comparte el torneo»** en «Todo el torneo», con su ventana
  (`#compartir`, `js/metropolitano-compartir.js`, que se pinta solo en
  español, inglés y francés): el mensaje para WhatsApp (`wa.me/?text=…`, que
  deja elegir a quién), «Copiar el mensaje» (dice que se copió en un
  `role="status"`), el botón de compartir del celular donde existe
  (`navigator.share`), y la historia, la publicación y el afiche para bajar.
- **El mensaje dice lo que vale HOY**, en hora de Costa Rica
  (`MetropolitanoReglas.abierto()`): precio regular hasta el 16, «últimos
  días» del 17 al 20 (nunca promete el precio regular con recargo), solo el
  blitz hasta el 26, y del 27 en adelante la ficha se esconde: no hay a qué
  invitar. Las cifras salen de `js/metropolitano-reglas.js`. El enlace lleva
  el idioma de la página (`?lang=en`) para que quien lo recibe la abra en el
  mismo. La página ya trae su `og:image`, así que WhatsApp muestra la vista
  previa con el logo.
- **Las imágenes y el afiche los genera `herramientas/metropolitano-difusion.js`**
  y no se editan a mano: `img/metropolitano-2026/historia.jpg` (1080 × 1920,
  historias y estados; lo de arriba y abajo deja libre lo que tapan los
  botones de Instagram), `img/metropolitano-2026/publicacion.jpg`
  (1080 × 1350, el 4:5 que no se recorta en el muro) y
  `documentos/metropolitano-2026/afiche-metropolitano-2026.pdf` (carta, con
  el primer premio de cada categoría y el QR grande). Los tres llevan el QR a
  `ajedrez-integral.com/metropolitano-2026` (de `js/vendor/qrcode.js`) y la
  marca de agua; el afiche está en `LIBROS` de `verificar-marca-agua.js`.
  Los precios, los premios y los plazos salen de las reglas: **si la FCA
  cambia una cifra, se vuelve a correr el generador**. Nada dice «quedan N
  días»: lo impreso no se puede corregir. Si un texto crece y no cabe, el
  generador se detiene en vez de cortarlo.

Lo revisa `verificar-metropolitano-compartir.js`: el tamaño de cada imagen y su
QR leído con jsQR, el afiche tamaño carta, y en la página, con el reloj puesto
en cada etapa (1, 18, 24 y 27 de diciembre), el mensaje y su plazo, WhatsApp
con el mensaje entero, copiar, las descargas servidas, el inglés con
`?lang=en`, 360 px sin desbordar y la ficha escondida al cerrar todo. Se
comprobó que salta si el mensaje promete el precio regular durante el recargo.

### El balance del Metropolitano

Pedido del dueño (10/12/2026), sobre las cifras de `metropolitano-inscritos.html`:
«hacerme una suma total de los ingresos y de los gastos para saber cuándo las
inscripciones van cubriendo todo y cuánto falta; poder agregar manual gastos e
ingresos». Debajo de las cifras, la sección «Balance: ingresos y gastos»
(`js/metropolitano-balance.js`): ingresos, gastos y el saldo, en rojo con
«Faltan $X para cubrirlo todo» o en verde con «✓ Cubierto: sobran $X» (el
color nunca va solo), la barra de cuánto de los gastos cubren los ingresos, el
detalle línea por línea y el formulario para anotar.

- **Lo que la página ya sabe se suma solo**: el ingreso de lo cobrado y
  verificado de las inscripciones activas (la misma cuenta que la ficha
  «Cobrado y verificado»), y como gastos los premios de los cuatro torneos
  (`MetropolitanoReglas.PREMIOS`, de las bases) y el IVA de lo cobrado, que es
  de Hacienda y no de la organización. Así nadie tiene que anotar los premios
  a mano (y si los anota, se cuentan dos veces: no anotarlos).
- **Los árbitros también se suman solos** (pedido del dueño, 10/12/2026): cada
  inscripción activa con rol `arbitro` cuesta ₡180 000 si es nacional y $250
  si es extranjera (`origen = 'fuera'`; si no lo dice, el país donde vive). A
  todos se les da el almuerzo de Angie de cada día del menú, y a los
  extranjeros además el desayuno y la cena. Los precios y los días salen de
  `MetropolitanoAlimentacion` (una sola copia del menú; del desayuno, la
  opción más cara, para no quedarse corto). Lo que va en colones se pasa a
  dólares al tipo de cambio de hoy y no se guarda: la cuenta cambia con cada
  árbitro que se inscribe. Tampoco se anotan a mano. Jean Carlo Quesada
  (inscripción n.º 155) entra sin cobrar: está en `SIN_HONORARIO`, por el id
  de su inscripción, y solo se le cuentan las comidas; la línea «Sin cobrar»
  lo dice con su nombre.
- **El árbitro principal es distinto** (pedido del dueño, 16/12/2026: «al ser
  el principal es diferente»): Oscar Angulo Cubero cobra **₡800 000**, que le
  paga la federación, y la organización le da **las tres comidas de cada
  día**, como a un extranjero. Va en `ARBITRO_PRINCIPAL` **por su ID FIDE**
  (6501435) y no por el id de su inscripción, porque se escribió antes de
  inscribirlo. Sale en su propia línea («Árbitro principal (…) × ₡800 000»),
  no se cuenta entre los nacionales de ₡180 000, y entra en la línea de
  desayunos y cenas («… y el árbitro principal»).
- **Los pagos por revisar no cuentan en el saldo** hasta verificarlos: se dice
  aparte cuánto quedaría si se verifican (sin su IVA).
- **Lo demás se anota a mano** en `public.metropolitano_movimientos`
  (migración `20261210150815_metropolitano_movimientos`): tipo, concepto,
  monto, moneda, fecha y nota. Solo administración la lee y la escribe (RLS con
  `soy_admin()`), y como es dinero lleva su trigger `auditar` (está en
  `VIGILADAS`). Borrar pide confirmación.
- **Un monto en colones se guarda con el tipo de cambio de venta del día en
  que se anota** (`metropolitano_tipo_cambio`, el mismo de la inscripción), y
  la base exige que lo traiga: el balance no se mueve cuando cambia el dólar.

- **Las comidas de los árbitros se pasan a dólares con el tipo de cambio del
  día**, y ese llega después de pintar las cifras: al fijarlo, el balance
  avisa con el evento `metropolitano-tipo-cambio` y las cifras se vuelven a
  pintar. Sin eso, la ficha «Árbitros» decía un monto con el tipo de cambio
  de las bases (₡460) y el balance otro.

Verificador: `metropolitano-balance`.

### El dinero de cada ficha del Metropolitano

Pedido del dueño (19/12/2026): «agregar en todas las fichas, en pequeño, los
montos de esa área, ejemplo en parqueo, lo recaudado en parqueo, en
arbitraje, lo invertido en arbitraje, y así con todas». Cada ficha de
`cifras()` (`js/metropolitano-inscritos.js`) lleva debajo una línea chica
(`[data-plata]`) con el dinero de su área:

- **Lo cobrado sale de lo verificado**, y lo que espera revisión va aparte
  («Cobrado $X · por revisar $Y»), igual que en el balance: un pago por
  revisar no es plata todavía. Si no hay nada, «Sin cobros».
- **Árbitros dice lo invertido** (honorarios y comidas), con la misma cuenta
  del balance (`MetropolitanoBalance.gastoArbitros`), no una copia.
- **Cada torneo dice lo cobrado por SUS inscripciones**: el pago de una
  persona inscrita en dos torneos se reparte según el precio de lista de cada
  uno (`parteDelTorneo`), y el parqueo, la alimentación y el IVA no cuentan.
- **Parqueo, alimentación e IVA dicen lo recaudado en lo suyo**; el parqueo en
  colones y en dólares, con el tipo de cambio guardado en cada inscripción.
- **Lo que no mueve dinero no lleva línea** (`plata: null`): títulos y normas,
  autorizan publicidad, el recargo (su número ya es el monto), el hospedaje
  (no se cobra), «aún no saben», sin correo y pidieron su enlace.
- **«Jugadores sin ID FIDE» cuenta solo a los jugadores** (19/12/2026): quien
  no juega (acompañantes, parqueo, delegados, entrenadores) también se guarda
  con `sin_fide`, y la ficha decía 49 cuando los jugadores eran 5, con el
  dinero de los parqueos mezclado.

### Proveedores y limpieza del Metropolitano

Mismo pedido: «agrega una ficha que se llame proveedores, que podamos agregar
el proveedor, lo que vende, lo que pagan por el puesto, y otras de limpieza
similar». Dos fichas que abren su ventana (`proveedores-ventana`,
`limpieza-ventana`), pintadas por `js/metropolitano-proveedores.js`, sobre la
tabla `public.metropolitano_proveedores` (migración
`20261219183305_metropolitano_proveedores`), con una columna `area`.

- **Proveedor es un ingreso; limpieza, un gasto.** «Limpieza similar» se
  entendió como quién limpia, qué hace y cuánto se le paga.
- **Un puesto entra al balance solo cuando está pagado; la limpieza entra
  siempre** (pagada o no), como los premios: es plata que hay que pagar. Se
  suman solos: no se anotan también a mano en el balance.
- **Solo administración la lee y la escribe** (RLS con `soy_admin()`), y como
  es dinero lleva `auditar` y está en `VIGILADAS`. Borrar pide confirmación.
- **En colones se guarda el tipo de cambio de ese día**, como en los
  movimientos del balance: lo exige la base.
- Al agregar, marcar pagado o borrar, la página emite
  `metropolitano-proveedores` y el balance y las cifras se vuelven a pintar.

- **Patrocinadores, igual que proveedores** (pedido del dueño, 19/12/2026:
  «agrega una ficha de patrocinadores igual que proveedores»): una tercera
  área, `patrocinador`, en la misma tabla (migración
  `20261219212303_metropolitano_patrocinadores`, que solo amplía el `check`
  de `area`). Es un ingreso como el puesto de un proveedor: entra al balance
  cuando está pagado («Patrocinio de …»), y su ficha dice «Aportes: cobrado
  $X · falta cobrar $Y». Un aporte en especie se anota con monto 0. Lo que
  cambia de un área a otra (textos, concepto del balance, si es ingreso o
  gasto) vive en `AREAS` de `js/metropolitano-proveedores.js`: un área nueva
  es una entrada más ahí, su `<dialog>` y su ficha en `cifras()`.

#### Las horas y el pago por hora

Pedido del dueño (23/12/2026): «que se llame limpieza y control y orden»,
«que se puedan modificar las horas y a cada uno ponerle cuanto va a ganar por
hora», y agregar a Sebastián Mora y Aaron Barrantes como control y orden. La
ficha y su ventana se llaman **«Limpieza, control y orden»**; en la base el
área sigue siendo `limpieza`. Migración `*_metropolitano_personal_horas_y_tarifa`.

- **Cada persona tiene su `tarifa_hora` y sus `turnos`** (el día, desde,
  hasta, el puesto y si lleva almuerzo), que se cambian con «Horas y pago» en
  su fila. Un turno puede ir sin horas («horas por definir»): se sabe que
  viene ese día y que almuerza, pero no a qué hora. O van las dos o ninguna.
- **El monto son las horas por la tarifa** y se guarda en el mismo cambio que
  los turnos, para que el balance y la bitácora digan lo mismo. Con tarifa no
  sale «Cambiar monto»; sin tarifa, el monto se pone a mano, como antes.
- **El rol del personal se arma de los turnos** (`rolApoyo()`). Antes estaba
  escrito en el código (`ROL_APOYO`, del 19/12/2026) y no cuadraba con lo que
  se pagaba: decía 2 personas de limpieza el 24, el 25 y el 26, y las horas
  acordadas eran de 3. Una sola fuente no puede contradecirse.
- El almuerzo solo se cuenta: no suma al balance.

Verificador: `metropolitano-balance` (con un doble de la tabla en memoria).

### Titulados y normas del Metropolitano

Pedido del dueño (9/12/2026), sobre las cifras de `metropolitano-inscritos.html`:
«la cantidad de titulados para revisar los requisitos de los torneos, qué
normas da cada uno y si se logra aplicar como categoría C». Debajo de las
cifras, una casilla «Titulados» (la lista con título, federación y Elo) y la
sección «Titulados y normas»: una tarjeta por clásico (A, B, U14) y otra del
festival (los tres juntos).

- **Va en su ventana, no en la página** (pedido del dueño, 19/12/2026: «mete
  esto en una ficha ahí mismo, que diga títulos y normas… así no le queda
  todo ahí»). Entre las cifras hay una ficha «Títulos y normas» que abre el
  `<dialog id="normas-ventana">` con todo lo de abajo; `#normas` vive adentro
  y lo sigue pintando `normas()`. Cerrada, la sección no ocupa nada.

- **«Categoría C» es la de la clasificación de árbitros** (FIDE B.06.3,
  vigente desde el 1/7/2026), no la categoría de Elo de un torneo de normas.
  Un torneo C (1.3.3.2c) tiene 9 rondas o más, **más de 150 participantes,
  75 % con Elo y 20 titulados (GM, WGM, IM, WIM, FM o WFM) de al menos 3
  federaciones**, valorado para Elo estándar, **solo o como festival** (varios
  torneos a la vez). Por eso la tarjeta del festival suma A, B y U14; el blitz
  no cuenta (no es estándar). Un torneo D tiene las condiciones de una norma
  de AI (1.3.4). Para pasar de D a C (5.4): dos torneos C como principal o
  adjunto principal, o uno C y tres D, en cinco años.
- **Las normas de jugador son las POSIBLES con ese campo**, no la norma: se
  cuenta sobre el campo entero (cota por arriba), así que si dice «no», nadie
  puede; si dice «posible en teoría», depende del pareo y los resultados. Las
  femeninas piden alguna jugadora que la pueda buscar.
- **El ritmo, con la resolución del Consejo de FIDE del 13/11/2026** (FC
  6030/2026; rige ya, y la Asamblea extraordinaria del 27/12 puede cambiarla).
  B.01 1.1.3 pedía 2 horas por jugador con 60 jugadas; desde la resolución,
  el **60 + 30 (90 minutos) es ritmo estándar y da normas**, y el 45 + 30 (75)
  también si no juega nadie de 2400 o más, con 2 rondas por día como mucho, pero
  **de esos torneos vale una sola norma por título, también de árbitro**: el
  estado es «una» con el texto «una sola de este ritmo por título». El A
  (90 + 30 = 120) da normas sin restricción; el B (60 + 30) con esa
  restricción; el U14 (30 + 30 = 60) no da normas de jugador. La primera
  versión de la sección (PR #1682) exigía 120 minutos y decía que el B no
  podía por el ritmo; el dueño avisó de la actualización el mismo 9/12.
- **El Elo de cada partida** (reglamento de Elo, 1.1, vigente desde el
  1/3/2024): con 60 minutos solo se valoran las partidas entre jugadores de
  menos de **1800** (no 1600, como se dijo primero de memoria); con 90, si
  nadie tiene 2400. El 60 + 30 y el 45 + 30 se valoran para todos por la
  resolución. La tarjeta avisa cuántos inscritos quedan sin valorar (en el
  U14, el que tenga 1800 o más), y el U14 igual cuenta como valorado para
  estándar, así que suma al festival de la categoría C.
- **Unir los torneos en festival no da más normas de árbitro** (B.06.1, 2.10):
  cada árbitro saca una sola de un mismo festival, y sus normas no pueden ser
  de torneos con fechas que se solapan. Lo que da más certificados es que cada
  torneo tenga más jugadores: uno por cada 25 (2.7.1), y la tarjeta dice
  cuántos. El festival solo sirve para la categoría C, y ahí el U14 suma
  participantes pero baja el porcentaje con Elo (pregunta del dueño, 9/12).
- **La norma de AI** sale por 4.8.3 (internacional donde un jugador podría
  hacer una norma) o por 4.9.1 (100 jugadores, 3 federaciones, 30 % con Elo:
  vale una vez por solicitud); la de AF, con 20 jugadores con Elo en un suizo.
- **Las reglas van en `js/normas-torneo.js`** (navegador y Node, sin pantalla),
  con los umbrales de B.01 copiados de `js/normas-titulo.js`: ese es código
  con licencia (`CODIGO_CON_LICENCIA`) y la página de inscritos no lo puede
  cargar (lo detectó `verificar-worker.js`); `verificar-normas-torneo.js`
  comprueba que las dos copias sean idénticas. Las de árbitro repiten la lectura de
  `herramientas/normas_arbitro.py` (Python, para torneos ya jugados en FIDE):
  esa no sabe el ritmo y esta sí. **Si cambia B.06.1, cambiar las dos.**
- Cuentan los jugadores activos sin el pago rechazado, con el título, la
  federación y el Elo estándar que trajo FIDE al inscribirse.
- Lo prueba `verificar-normas-torneo.js`, una regla por caso en la punta (150
  participantes no, 151 sí; 19 titulados no; 120 minutos sin restricción, 90 y
  75 sin nadie de 2400 una sola por título, 74 no; 9 inscritos no
  alcanzan para 9 rivales…); se comprobó que salta cambiando el «más de 150»
  y el mínimo de jugadores de fuera. La pantalla, `verificar-metropolitano.js`.

#### El festival de A + B, cuántas normas da cada torneo y sus FA1 e IA1

Pedidos del dueño del 16/12/2026, uno tras otro:

- **El festival de A + B, con el U14 aparte** (PR #1771): una quinta tarjeta.
  Con los inscritos de ese día (38 + 115), A + B daba la categoría C con 153
  participantes, 85 % con Elo y 26 titulados, mientras que el de los tres no:
  el U14 bajaba el porcentaje con Elo al 68 %. Sale de la misma función que
  la del festival de los tres (`tarjetaFestival`). Lo frágil: 3 bajas lo
  dejan en 150, y si la Asamblea del 27/12 deja de contar el 60 + 30 como
  estándar, el B no suma.
- **Cuántas normas de árbitro da cada torneo, en la línea misma**: «✓ Norma de
  AF: sí, hasta 2 normas», en lugar del párrafo aparte «Hasta N
  certificados». Las normas de jugador no llevan cifra: dependen del pareo.
- **Cómo se reparten** (PR #1772): una sola vez por torneo, debajo de las
  líneas de AF y AI. **El tope es del torneo, no de cada título**: el 2.7 del
  B.06.1 de 2026 dice «a limit to the number of norm certificates that can be
  issued in one event», y un FA1 y un IA1 son los dos certificados de norma.
  Así que con 2 se puede dar 1 de AI y 1 de AF, o las 2 de AI, pero cada una
  de AI es una menos de AF. Y una de AI vale para pedir el AF (3.12). El
  artículo no dice «entre AF y AI juntas» con esas palabras: es la lectura de
  «norm certificates» sin distinguir título. Si FIDE contesta otra cosa, se
  cambia este texto.
- **A quién se le da cada norma, y su FA1 o IA1 lleno** (PR siguiente). En cada
  torneo que da normas, la lista de árbitros inscritos (`rol = "arbitro"`)
  con «Sin norma», «Norma de AF (FA1)» o «Norma de AI (IA1)», según lo que dé
  el torneo. Cuida el tope (2.7.1) y **una sola por árbitro en todo el
  Metropolitano**: A, B y U14 se juegan en las mismas fechas (2.10). Lo
  elegido, el principal, quien autentica y los códigos FRS (los da FIDE al
  registrar cada torneo; no son los de chess-results) se guardan en
  `localStorage`: es una ayuda para llenar el formulario, no un registro. El
  certificado vale cuando lo firman el principal y la federación (2.8). Si
  hiciera falta que lo vean dos computadoras, va a una tabla con su índice
  único.
- **El formulario es el del Anexo 1 del B.06.1 de 2026**
  (`handbook.fide.com/files/handbook/FA1_2026.pdf` e `IA1_2026.pdf`, iguales
  a los de 2024). `js/norma-arbitro-fide.js` lo dibuja entero en un lienzo,
  con los rótulos en inglés tal cual, los datos en azul y la marca de agua,
  y lo pasa a PDF con `ReportePDF.deImagen`. No se rellena el PDF de FIDE: no
  trae campos para llenar, y escribir encima pedía una librería de PDF que el
  sitio no usa. Las firmas y sus fechas quedan en blanco. Las cifras
  (jugadores, con Elo, federaciones, titulados) son las de los inscritos de
  ese momento: se baja otra vez al terminar el torneo.
- **El festival es A + B y el U14 va aparte** (decisión del dueño, 16/12/2026,
  para que el festival le sirva de torneo C para subir de categoría D a C de
  AI, B.06.3 5.4: ahí tiene que ser principal o adjunto principal). Queda una
  sola tarjeta de festival (`FESTIVAL = ["A", "B"]`); la de los tres se quitó.
  El festival es **un evento** para FIDE: el FA1 o el IA1 de un árbitro del A
  o del B lleva los dos códigos FRS («A: …; B: …»), las fechas de las dos, los
  dos ritmos y las cifras sumadas del festival, como pide FIDE para los
  eventos de varios torneos (aviso de la Comisión de Árbitros del 6/10/2024).
  El U14 tiene los suyos. **La página cuida dos topes a la vez** (pedido del
  dueño, 16/12/2026): el de cada torneo y el del festival entero. El B.06.1
  de 2026 no define «evento» ni dice cómo cuenta un festival, y el 2.7 limita
  los certificados «in one event»: si FIDE toma A + B como un solo evento, da
  uno por cada 25 de todos sus jugadores, que puede ser menos que la suma de
  los dos por separado (con 169 inscritos: 7, contra 2 + 6 = 8). Con los dos
  topes, lo que se da vale con cualquiera de las dos lecturas. Lo que no se
  hizo es la otra cara: medir las condiciones de una norma (3.8, 4.8) con el
  festival entero, que a un árbitro del B le daría la de AI por el 4.8.3; el
  reglamento no lo dice, y se mide con el torneo de cada uno.
- **A un AF no se le ofrece la de AF, y a un AI ninguna** (pedido del dueño,
  16/12/2026; las de AI se logran después del AF, 4.12). El título sale de
  `arbitros_cr_fide`, la lista de FIDE que guarda la herramienta Árbitros de
  Costa Rica (administración la puede leer: su política es
  `tengo_herramienta('arbitros-cr')`, que incluye a `soy_admin()`), y se puede
  corregir a mano en cada árbitro, porque la lista se lee cada tanto y no trae
  a los de otras federaciones. Lo corregido se guarda con lo demás, en
  `datos.tituloArb`; si con el título nuevo la norma que tenía ya no le sirve,
  se le quita.
  Los que la lista no trae y el dueño dijo van en `TITULOS_CONOCIDOS`
  (Miguel Ángel Zometa, FIDE 6701590, es AF: 16/12/2026).
- **Desde la tarjeta del festival también se dan** (pedido del dueño,
  17/12/2026). Se guardan con `torneo: "festival"`: cuentan para el tope del
  festival y para la regla de una por árbitro (2.10), no para el tope de A ni
  de B, y lo que se puede dar se mide con el festival entero (la lectura de un
  solo evento, que el B.06.1 no dice ni prohíbe; la tarjeta lo avisa). El FA1
  o el IA1 sale como del festival, y la tarjeta trae los IT3 de los dos
  torneos; el árbitro con norma del festival va en los dos.
- **En el nombre del evento no va «Festival (Metropolitano A + Metropolitano
  B)»** (pedido del dueño, 21/12/2026): el FA1, el IA1 y el IA3 del festival
  dicen solo «XLVII Torneo Internacional Metropolitano 2026», y qué torneos
  abarca lo dicen los dos códigos FRS («A: 505560; B: 505561»). Los códigos
  vienen puestos: son el «FIDE-Event-ID» que muestra chess-results en cada
  torneo (A 505560, B 505561, U14 505562, leídos el 21/12/2026), guardados
  como `fide` en `R.TORNEOS`. Antes la página decía que los FRS «no son los
  de chess-results», y no era cierto.
- **El principal y quien autentica vienen puestos** (dichos por el dueño,
  17/12/2026, con los datos de ratings.fide.com): Oscar Angulo Cubero, IA,
  FIDE 6501435, y Luis Eduardo Quirós Rojas, presidente de la FCA, FIDE
  6500293 (`PRINCIPAL` y `AUTENTICA`). Se pueden cambiar; si se dejan vacíos,
  vuelven a estos.
- **El IA3 del principal, para subir de la categoría D a la C** (pedido del
  dueño, 17/12/2026): la tarjeta del festival trae «Tu IA3», que baja la
  solicitud de FIDE (`handbook.fide.com/files/handbook/IA3_2026.pdf`, Anexo del
  B.06.3 vigente desde el 1/7/2026) dibujada igual que el FA1 (`dibujarIA3`).
  Sale con Oscar (`CANDIDATO`), «D to C», la opción de 1 torneo C + 3 D, el
  festival como torneo C de principal con los códigos FRS y el alcance
  («Chief Arbiter of both tournaments», como pide la nota del formulario para
  un evento de varios torneos), y como funcionario de la federación quien
  autentica, sin el FIDE ID. **Los tres torneos D no se inventan**: los
  escribe el dueño (nombre, códigos FRS y si fue principal o adjunto), junto
  con la fecha de su categoría D, y se guardan en `datos.ia3`; contar como
  tres D los tres torneos de un mismo festival es dudoso, y solo él sabe
  cuáles empezaron después de su categoría (7.3). La tarjeta dice si hoy el
  festival cumple la categoría C (1.3.3) y qué le falta. Lo presenta la FCA a
  la Comisión de Árbitros y paga la cuota (7.2 y 7.4); la firma y la fecha de
  la federación van a mano.
- **El IT3 también** (lo pidió el dueño aunque el B.06.1 de 2026 no lo nombra:
  el FA1 viejo decía que se adjuntaba, y el pie del IT3 dice que el
  organizador se lo da «to each arbiter who has achieved a norm»). Es el
  formulario de B.01 (`handbook.fide.com/files/handbook/norm_report_form_it3.pdf`),
  dibujado igual que el FA1 (`dibujarIT3`), y **es de cada torneo**: cada uno
  tiene su registro. Lleva el organizador y su correo, rondas por día, el ritmo,
  «Dutch System (FIDE C.04.3)», el programa de pareo (casilla «Computerized»;
  vacío, «Manual»), la tabla de jugadores por Elo y título (`tablaIT3`:
  cuántos, de cuántas federaciones, de CRC y de las demás), el principal con su
  correo, el adjunto y los árbitros. Si no se escriben los árbitros del torneo,
  pone a los que se les dio norma ahí.
- Lo prueban `verificar-norma-arbitro-fide.js` (los textos, los rótulos y que
  no quede nada inventado) y `verificar-metropolitano.js` (con 26 jugadores con
  Elo en el A y en el B y tres árbitros: el tope, la regla de las mismas
  fechas, la descarga y lo guardado).

### La alimentación es de Angie

Pedido del dueño (2/12/2026), con el PDF «Menú Navideño – Torneo
Metropolitano»: que se vea el menú y el contacto de la cocinera, Angie
(8863-6822), y que **la organización solo le ayude a darlo a conocer, sin
tener nada que ver con la alimentación**: se le pide y se le paga
directamente a ella. Y su decisión, entre quitar la pregunta del formulario
o dejarla: **las dos cosas**, cada quien con lo suyo. Los titulados ven lo
que van a comer, los árbitros saben que el almuerzo de ese menú es el que
les da la organización y todos los demás contactan a Angie por aparte.

- **El menú, en una sola copia** (`js/metropolitano-alimentacion.js`, en
  español, inglés y francés, pintado en el idioma de la página con
  `data-no-traducir`, como `js/metropolitano-hospedaje.js`): los dos
  desayunos (iguales los cinco días) y el almuerzo y la cena de cada día, del
  26 al 30 de diciembre (el 30 no hay cena), con su precio en colones escrito
  al lado de cada plato. Se copió del PDF tal cual; si Angie lo cambia, se
  cambia ahí.
- **La página del torneo**: la ficha «Alimentación» abre su ventana con el
  aviso (se le pide y se le paga a Angie; la organización no la vende ni la
  cobra), su teléfono y su WhatsApp, quién recibe qué de la organización y el
  menú. La nota de costos ya no dice que la organización confirma el costo de
  la alimentación.
- **La inscripción** sigue preguntando «¿Va a necesitar alimentación?», pero
  **lo marcado no compra nada: es para planificar** (cuántas personas comen,
  qué días). El contacto de Angie dice que la ofrece por aparte, y debajo va
  su menú, plegado. Al titulado le dice que lo que va a comer está en ese
  menú; al árbitro, que su almuerzo es el del menú y que desayunos y cenas
  se los pide y paga a ella.
- **El correo de confirmación** dice «Marcada para planificar» en vez de
  «Solicitada», con el teléfono de Angie, y «Aún no lo sabe» manda a Angie,
  no a la organización.
- La maquinaria de los menús cobrados (abajo) **queda, pero sin platos**: al
  2/12 no había ningún plato cargado ni nadie había pagado comida (8 «Sí» y
  7 «Aún no lo sé», todos sin costo). Cargar platos ahí volvería a cobrar la
  comida con la inscripción, que es justo lo que el dueño no quiere.

`verificar-metropolitano.js` lo prueba: el aviso y el contacto en el
formulario, el menú plegado y al abrirlo los 11 platos de los 5 días con su
precio, el aviso del titulado, la ficha y su ventana en la página del torneo
(con quién recibe qué), la nota de costos, el menú en inglés y francés y los
textos nuevos del correo.

### Los menús de la alimentación

Antes la alimentación era tres casillas (desayuno, almuerzo, cena) y una
solicitud: la organización confirmaba el costo por correo. Ahora administración
arma el menú de cada comida y quien se inscribe elige y paga con la
inscripción. Migración `20261105162311_metropolitano_menus`.

- **«¿Va a necesitar alimentación durante el torneo?»: Sí, Aún no lo sé o No**
  (`alimentacion`), y se responde siempre (a los GM, IM y WGM invitados no se
  les pregunta: la organización se la da).
  - **Sí**: marca las comidas y los días, y de cada comida que tiene menú
    elige **el plato y quién se lo prepara**. Se cobra por día con la
    inscripción.
  - **Aún no lo sé**: se le pregunta si quiere ver las opciones y sus precios;
    con «Sí, quiero verlas» se muestran los menús **solo para mirar**, con
    «Por ahora no» se sigue. Marca las comidas y los días que **podría**
    necesitar (`tal_vez`), sin pagar ni reservar nada: es lo que alimenta la
    estimación de los platos de más.
  - **No**: no se despliega nada.
- **Quién prepara**: las cocinas (`metropolitano_menu_cocinas`: la soda X, la
  cocinera Y) las agrega administración. Cada plato (`metropolitano_menu`) es
  de una cocina (sin cocina, «La organización») y tiene su nombre, su
  descripción, su foto y su **precio por día**. El mismo plato de dos cocinas
  son dos filas, cada una con su precio: la inscripción las junta por nombre en
  una tarjeta y se elige quién lo prepara (`js/metropolitano-menu.js`, una sola
  copia, en español, inglés y francés como `js/metropolitano-hospedaje.js`).
- **El costo lo recalcula la base** (`interno.metropolitano_menu_costo`): el
  plato por los días, del primero al último incluidos, con el precio que tiene
  la base, nunca el que mandó la página. Se suma después del código de
  descuento (que es de la inscripción, como el parqueo) y antes del IVA. Se
  guarda lo elegido **con el precio de ese momento** (`menu`, `comidas_usd`):
  un precio nuevo vale para las inscripciones que vienen. Una comida sin
  platos sigue como antes, una solicitud sin costo. Las mismas cuentas en
  `MetropolitanoReglas.precio()` (líneas `COMIDA`) para el total de la página.
- **`metropolitano_inscribir` se cambió leyendo su definición vigente** y
  reemplazando cuatro pedazos exactos (si alguno no estaba tal cual, la
  migración se detenía sin cambiar nada), en vez de copiar sus 400 líneas a
  mano: copiar a mano es donde se cuela un cambio sin querer. La definición
  entera queda en el retrato del esquema.
- **Las fotos van en el bucket público `metropolitano-menu`** (las ve quien se
  inscribe sin cuenta; 1 MB, solo JPG, PNG o WebP: un SVG puede llevar
  código). Las sube, cambia y borra solo administración; una foto de más de 1
  MB se achica en el navegador antes de subirla.
- **Un plato que alguien ya eligió no se borra**: deja de ofrecerse (su
  inscripción lo nombra). Tampoco una cocina con platos. Las dos tablas tienen
  su bitácora (`auditar`): los precios son dinero.
- **«Corregir la inscripción» no cambia una alimentación con costo**, ni agrega
  una comida cuyo menú se cobra: cambiaría el monto ya pagado. Lo hace cumplir
  un trigger (`metropolitano_menu_fijo`), que compara las comidas como
  conjunto, y el mensaje manda a escribir a la organización.
- **La estimación**, en la lista de inscritos (`js/metropolitano-menu-admin.js`
  con `metropolitano_menu_admin()`): por día y comida, los platos ya pagados
  de cada cocina, cuántas personas dijeron «Aún no lo sé» y, con el porcentaje
  que se elija de ellas (50 % de entrada), los platos de más sugeridos y el
  total a preparar; también en Excel. Cuenta las inscripciones activas con el
  pago no rechazado.
- El correo de confirmación dice cada plato con quién lo prepara, los días y lo
  que cuesta, lo pedido sin menú como solicitud y «Aún no lo sabe» con a quién
  escribir (Edge Function `metropolitano-correo`, versión 3).

`verificar-metropolitano.js` lo prueba: las tres respuestas, ver los menús sin
elegir con «Aún no lo sé», el mismo plato de dos cocinas en una tarjeta con su
foto, el plato que falta elegir, el total por los días (y que cambia con los
días), el resumen, lo que se manda en cada caso, el menú en inglés, la
administración (platos, cocinas, la estimación con dos porcentajes) y el
correo. Rompiendo a propósito la cuenta de los días, saltan tres
comprobaciones. En la base se probó, en transacciones que se deshacen, cada
camino de la inscripción (sin plato, con plato, «aún no lo sé» con y sin
comidas, «sí» sin comidas) y el trigger de corregir en seis casos.

### La página del Metropolitano 2026

`metropolitano-2026.html` (pública, se indexa) junta todo el torneo, como la
del Centroamericano: la portada con el diseño de las bases, «Hoy en el torneo»
con la cuenta regresiva a la próxima ronda (los números cambian cada segundo y
no se leen; la frase del lector de pantalla cambia cada minuto) y las fichas:
inscripción, bases, categorías y ritmos, calendario, costos y pago, premios,
lo esencial del reglamento, resultados en vivo, partidas en vivo, la sede, el
grupo de WhatsApp y el contacto. Cada ventana es un `<dialog>` que se abre
también con su dirección (`#calendario`, `#premios`…). Verificador:
`node herramientas/verificar-todo.js metropolitano`.

- **Todo lo del torneo sale de `js/metropolitano-reglas.js`**, la misma copia
  que usa la inscripción: categorías, ritmos, horarios, costos, métodos de
  pago y premios (`PREMIOS`). `rondas()` da el día y la hora de verdad de cada
  ronda (UTC−6), para la cuenta regresiva y para «Agregar a mi calendario»
  (`js/calendario-ics.js`, `armarHoras`, con un aviso 30 minutos antes; todo
  el torneo o una categoría).
- **El congresillo técnico es lo primero del torneo** (pedido del dueño,
  17/12/2026): viernes 25 de diciembre a las 19:00, virtual, por Google Meet,
  para jugadores y acompañantes (los acompañantes, desde el 23/12/2026). Sale de `CONGRESILLO` en
  `js/metropolitano-reglas.js` (inicio, fin y el enlace de Meet). Antes de esa
  hora, «Hoy en el torneo» dice que lo próximo es el congresillo y cuenta
  hacia él, con el enlace a Meet a la vista; mientras dura, dice «Ahora: el
  congresillo» y el reloj ya cuenta hacia la ronda 1; al terminar, el enlace
  se esconde. Encabeza el calendario y va en todo archivo de «Agregar a mi
  calendario», sea de todo el torneo o de una categoría. El correo de la
  inscripción lo dice con su propia copia (`metropolitano-correo/correo.ts`,
  Deno): si cambia la hora o el enlace, se cambia en los dos. Antes la página
  decía que la reunión técnica era «solo si el A se juega todos contra
  todos»; ya no es condicional.
- **Los resultados y las partidas en vivo salen de su tarjeta en «Torneos»**
  (`salas_torneo`, clave `metropolitano-2026`, tipo «enlaces»): cuando
  administración le agrega en `admin.html#torneos` los enlaces de chess-results
  y la transmisión de Lichess, sus fichas se encienden solas; mientras tanto
  dicen «Pronto». Con varias categorías en chess-results, la ficha abre una
  ventana para elegir. La misma tarjeta es la que sale en
  `torneos-en-vivo.html`, con la información, la inscripción y las bases.
- **Lo que las bases no traen no se inventa**: no hay hoteles (los del
  Centroamericano eran los oficiales de ese torneo, con sus precios) ni
  horarios de la sede. La imagen para compartir es la del logo y las hojas de
  las bases (`img/metropolitano-2026/compartir.jpg`, en `IMAGEN_PROPIA` de
  `verificar-metadatos.py`).

#### En inglés y en francés, con los paseos y los juegos del Centroamericano

Pedido del dueño: la página del Metropolitano también en inglés y francés, con
«Qué hacer en el tiempo libre» y «Mientras esperas» como en el
Centroamericano, y lo que todavía no existe a la vista pero bloqueado.

- **El idioma lo cambia `js/idioma-pagina.js`**, el motor del Centroamericano
  sacado aparte: un mapa de cada texto del HTML en español a su traducción
  (`js/metropolitano-en.js`, `js/metropolitano-fr.js`, en `textos`), el botón
  que dice el idioma de ahora y `?lang=en` o `?lang=fr` para compartir el
  enlace ya traducido. Lo que arma `js/metropolitano-2026.js` con datos (las
  tablas, las fechas, la cuenta regresiva, los costos) va `data-no-traducir`
  y se vuelve a pintar con sus textos (`dinamico` de los mismos archivos, con
  las claves de `TX.es`) y las fechas con el formato de cada idioma, siempre
  en hora de Costa Rica. La ventanita de documentos toma el idioma de
  `<html lang>`.
- **El Centroamericano todavía tiene su copia del motor**
  (`js/centroamericano.js`): se está jugando del 1 al 9 de noviembre y no se
  toca su página en pleno torneo. Pasado el 9, se pasa a `idioma-pagina.js` y
  sus paseos a `js/paseos-sabana.js`: así queda una sola copia de cada cosa.
- **Los paseos son los del Centroamericano** (los dos torneos se juegan en La
  Sabana), con sus traducciones, en `js/paseos-sabana.js`: lista, filtros y
  enlaces al mapa en los tres idiomas. Sin hoteles: los del Centroamericano
  eran los oficiales de ese torneo, y las bases del Metropolitano no traen
  ninguno. El aviso de volver a tiempo dice el tiempo de espera de estas
  bases (30 minutos los clásicos, 3 el blitz).
- **«Mientras esperas», los mismos juegos**, abiertos encima. Batalla naval y
  «Aprende a jugar» se abren como invitado con `?invitado=metropolitano` solo
  del 23 al 31 de diciembre (antes, del 26 al 30; lo amplió el dueño el
  23/12/2026; `EVENTOS` de `js/invitado-centroamericano.js`,
  sin la cuenta gratis de 5 días, que es del Centroamericano). Los
  «Ejercicios de la ronda» no van ahí: tienen su ficha en «¡Se viene lo mejor!».
- **Lo que viene, a la vista y bloqueado** (desde el 23/12/2026, en «¡Se viene
  lo mejor!»; ver «El orden de la página y el profe Oscar»): «Partidas en
  vivo» y «Ejercicios de la ronda», cada una con su candado y «Muy pronto», sin `href` pero alcanzable con Tab. «Partidas en vivo» se
  enciende sola cuando administración agrega la transmisión de Lichess en
  «Torneos», y los ejercicios, con los primeros que se publiquen (ver «Los del
  Metropolitano 2026» en `juegos-y-torneos.md`).
- **También se enciende con las salas que crea «Pareo para DGT»** (26/12/2026):
  una por categoría, reconocidas por el número de chess-results de su pizarra,
  como hace el buscador de ejercicios. Antes solo miraba los enlaces de la sala
  `metropolitano-2026`: la noche antes de la ronda 1 las transmisiones del A y
  del B ya existían y la ficha seguía con su candado. Como esas salas se crean
  antes, para ensayar, cada una sale **desde la hora de su ronda 1**. Con más de
  una se elige la categoría en una ventana (`#partidas`), y la página vuelve a
  leer las salas cada cinco minutos.
- `herramientas/verificar-metropolitano.js` cambia la página a inglés y a
  francés y falla si queda un solo texto en español fuera de lo que se pinta
  con datos (se rompió a propósito quitando una traducción: salta).

#### La agenda de estos días en «Qué hacer en el tiempo libre»

Pedido del dueño el 23/12/2026: agregar la Villa Navideña, el tope, los
conciertos y lo demás que haya en esas fechas.

- Es la `AGENDA` de `js/paseos-sabana.js`, arriba de los paseos. A diferencia de
  los paseos, **sí lleva fechas y horas**, porque cada una sale de una nota de
  diciembre de 2026 enlazada en su «Más información». Lo que no se pudo
  confirmar no está: el Avenidazo y la noche del 31 (solo aparecían notas de
  años anteriores), y los días de cada artista en Zapote.
- **Cada actividad desaparece al pasar su último día** (`hasta`, en hora de
  Costa Rica), y el bloque entero cuando no queda ninguna.
- **La Villa Navideña dice que está agotada**: así lo ponía su página de
  reservas el 23/12. Sin ese dato, una familia iría para nada.
- **El aviso de calles cerradas** (26 de diciembre, 6:00 a. m. a 9:00 p. m.) va
  primero: el tope termina en La Sabana el mismo día de la ronda 1.
- Verificador: `metropolitano` (con el reloj puesto en el 23, el 27, el 28 y el 4 de
  enero) y `centroamericano-esperas` (los juegos sin cuenta, del 23 al 31).

#### El orden de la página y el profe Oscar

Pedido del dueño el 23/12/2026, a tres días de la ronda 1: reacomodar la
página con lo más importante primero, poner las partidas en vivo y los
ejercicios de la ronda «donde se vea bastante para que la gente lo espere con
ansias», y agregar el avatar del profe Oscar para ayudar.

- **El orden**: la portada (el botón dorado pasó a «Mi ronda y mi mesa»;
  «Inscribirme» va al lado, porque los clásicos ya cerraron), «Hoy en el
  torneo», «¡Se viene lo mejor!» (`#estelares`) y las 21 fichas, que antes iban
  en una sola lista, en cuatro grupos: «Para jugar tu ronda», «Inscripción,
  reglas y premios», «Comida, hospedaje y viaje» y «Actividades y más». Ninguna
  ficha se quitó y las direcciones (`#calendario`, `#mi-ronda=`…) son las mismas.
- **El profe Oscar** (`js/metropolitano-profe.js`): el botón «¿Te ayudo?»
  abajo a la derecha, en los tres idiomas. El botón y el panel son los de
  `js/profe-ayuda.js`, que ahora los arma con `armar()` para la Academia y para
  esta página. Lo que cambia con los días (qué sigue, el plazo) lo lee de la
  página al contestar. Respuestas fijas, sin inteligencia artificial. Sale
  siempre Oscar, aunque quien mira sea de una academia con su propio profe.
- Verificador: `metropolitano` (el orden, los destinos, el foco y los idiomas) y
  `profe-ayuda`.

#### La tarjeta en «Torneos», con el diseño de las bases

Pedido del dueño: que la tarjeta del Metropolitano en `torneos-en-vivo.html`
(y en la vista previa de `admin.html#torneos`) lleve el diseño del torneo,
como la del Centroamericano. Es una portada más en `PORTADAS` de
`js/salas-torneo.js` (`metro-sala` en `css/styles.css`, que cargan las dos
páginas): las hojas de las bases arriba y abajo, el logo con el Estadio
Nacional, el azul de su letra y la marca de agua suave. Siempre blanca, también
en el modo oscuro, como las bases. Sus botones no sacan a nadie del sitio: las
bases llevan a `metropolitano-2026.html#bases` y chess-results a
`#resultados`, que la página abre encima.

#### Los titulados: hospedaje y alimentación de la organización

Pedido del dueño: a los grandes maestros no se les pregunta el hospedaje ni la
alimentación, que les da la organización. Vale para los tres títulos que las
bases dejan sin pagar y con hospedaje y alimentación: **GM, IM y WGM**
(`TITULOS_GRATIS`). En cuanto el ID FIDE elegido trae uno de esos títulos (y
juega), la tarjeta:

- **esconde el hospedaje y la alimentación** («Invitado titulado»: la
  organización se los da según las fechas de su vuelo) y manda `hospedaje`
  falso y ninguna comida;
- **si viene de otro país, pide solo su viaje**: el día de llegada y el de
  salida como en el tiquete, el número de vuelo, si necesita transporte del
  aeropuerto al Estadio Nacional, la foto del tiquete aéreo (carpeta
  `documento/` del bucket privado), y su correo y teléfono aunque venga en
  un grupo. La foto del pasaporte se ofrece, pero **es opcional** (ver
  abajo);
- **si es de Costa Rica, pide el día en que llega al Estadio Nacional y el día
  en que sale** (con eso la organización le reserva el hospedaje y la
  alimentación), sin vuelo, traslado, tiquete ni pasaporte; la provincia y el
  cantón, como a todo el que viene de Costa Rica.

La foto tamaño pasaporte se le pide a todos, titulados o no, de afuera o de
Costa Rica: toda inscripción lleva gafete con su foto, y la base no acepta una
persona sin ella.

La base lo exige a los titulados de afuera (migración
`metropolitano_titulados`): sin vuelo, tiquete o contacto, no entra. Al de Costa Rica, sin los dos días (diciembre de 2026 o enero de 2027,
la salida después de la llegada), tampoco (`metropolitano_titulados_nacionales`). El título lo trae la búsqueda en FIDE; la lista de inscritos lo
muestra con el enlace a su perfil para confirmarlo, y el tiquete y el
pasaporte (si lo mandó) junto a la foto.

**La foto del pasaporte dejó de ser obligatoria** (pedido del dueño,
30/11/2026, migración `metropolitano_pasaporte_opcional`): a algunos
invitados —los GM de Cuba, sobre todo— se les piden los datos por WhatsApp y
el dueño llena el formulario por ellos, sin esa foto. La tarjeta la sigue
ofreciendo, con «(opcional)» y sin asterisco; la base ya no rechaza al
titulado sin ella. Si llega, se sigue comprobando que la ruta tenga la forma
de `documento/…` y que el archivo exista en el bucket (si no, «la foto del
pasaporte no se subió bien»), para que no se guarde cualquier texto; sin
ella, la columna queda en NULL.

#### Las inscripciones en el Drive

Pedido del dueño: todo lo que se sube (fotos y documentos) se va guardando en
un Drive, ordenado por torneo y, si es una delegación, en su carpeta:

    Inscripciones Metropolitano 2026 / Torneo A | Torneo B | Torneo U14 | Torneo Blitz /
        MET-0012 - Mora Solís, Ana / Foto.jpg · Comprobante de pago.pdf · Ficha de inscripción.txt
    Inscripciones Metropolitano 2026 / Delegación - Club Ajedrez Heredia /
        Comprobante de pago.pdf
        MET-0013 - Rojas Vega, Carlos (Delegado) / …
        MET-0014 - Mora, Andrea (Torneo B) / …
    Inscripciones Metropolitano 2026 / Entrenadores, acompañantes y delegados / …

- **El número MET-… va delante**: en el Drive, ordenadas por nombre, quedan
  en el orden en que se inscribieron. Un jugador va en la carpeta de su
  clásico (o en «Torneo Blitz» si solo juega el blitz). El comprobante de una
  delegación es uno solo y va a la carpeta de la delegación. Cada persona
  lleva su foto, su tiquete y su pasaporte (los titulados de afuera) y una
  ficha en texto con todos sus datos.
- **El mismo camino que los JDN y el Centroamericano**: el Drive lo toca un
  Apps Script de la dueña del Drive (`documentos/metropolitano-2026/puente-drive.gs`),
  que se instala una vez; su dirección y su secreto se pegan en
  `metropolitano-inscritos.html` («Inscripciones en el Drive» → «Conectar con
  Drive»), se prueban y van a la bóveda (`metropolitano_drive_*`, solo
  `service_role`). Los archivos los baja del bucket privado la Edge Function
  `metropolitano-drive` (con la clave de servicio) y se los pasa al puente.
- **Cada 10 minutos, sola** (pg_cron `metropolitano-drive` →
  `interno.metropolitano_drive_tocar()`, que llama a la función con pg_net y
  el aviso de la bóveda) si el Drive está conectado y falta alguna. Y a pedido:
  «Mandar al Drive las que faltan». La fila guarda `drive_en` o el
  `drive_error`; lo que falló se reintenta, después de las que nunca se
  intentaron.
- **La copia buena es la base**: los archivos siguen en el bucket privado; el
  Drive es la copia ordenada para la organización. Una inscripción anulada no
  se manda. La política de privacidad lo dice.
- La forma de las carpetas la decide la función (`carpetasDe`), y
  `verificar-metropolitano.js` la prueba con el mismo código.

#### Los correos de confirmación

Pedido del dueño: al inscribirse, un correo de confirmación.

**Desde el 12/12/2026 solo sale solo la confirmación, al inscribirse; el resto
sigue a mano.** Desde el 10/12/2026 ningún correo del Metropolitano salía solo. Pedido del
dueño: «bloquea a todos los correos, dame un botón de enviar correo y yo decido
cuándo y a quién». Pasó con la delegación del CCDR Escazú: alguien marcó el
pago como verificado sin tenerlo y el aviso del pago salió solo, y a veces
conviene activar algo en el sistema (aceptar con un pendiente, una inscripción
hecha a mano) sin que la persona se entere todavía.

- `interno.metropolitano_correo_tocar()` mira primero el interruptor
  `interno.metropolitano_correo_ajuste.automatico`, **apagado**: ni el trigger
  de cada inscripción o pago ni el reloj de 10 minutos llaman a la función
  (migración `20261210160000_metropolitano_correos_a_mano.sql`). Con él apagado
  tampoco salen los avisos de pago, los enlaces pedidos con el código y el
  correo, los recordatorios de lo pendiente, el correo del día antes, la
  encuesta ni el aviso de la licencia. Volver a encenderlo es un `update` de esa
  fila.
- **La confirmación sí sale sola** (desde el 12/12/2026, pedido del dueño: que la
  persona reciba el resumen apenas se inscribe y pueda pedir un cambio): el
  interruptor `interno.metropolitano_correo_ajuste.confirmacion_automatica` está
  encendido, y `tocar()` llama a la función con `solo: "confirmacion"`, que manda
  solo las confirmaciones pendientes y no toca avisos, recordatorios, previo,
  encuesta ni licencia. `automatico` sigue apagado y controla todo lo demás.
- **«Todo listo»** (desde el 12/12/2026): el correo que manda quien administra
  cuando ya no falta nada. `correoListo()` (en `correo.ts`) solo lo arma si todas
  las personas del envío están aceptadas y sin pendientes (`faltaDe` vacío); si
  no, la función contesta 400 y no manda nada. Dice que la inscripción está
  completa, con cada código, los torneos, la primera ronda y «Mi ronda y mi mesa»,
  y el enlace para ver la inscripción. Lo marca `listo_en` (la lista lo muestra
  en la ficha). Es la opción «Todo listo» de «✉️ Enviar correo».
  La primera ronda que dice es **la que empieza antes**, no la primera de la
  lista (22/12/2026): los torneos vienen en orden alfabético y a los 61 jugadores
  con `{BLITZ,U14}` les decía el blitz del 30 en vez del U14 del 27. Se vio en una
  vista previa, antes de que le llegara a nadie.
  Hay dos botones para mandarlo a varios, los dos de uno en uno y con el mismo tope
  de 80 por día (`mandarLote()` en `js/metropolitano-inscritos.js`): «a los
  completos», que respeta los filtros de la lista, y **«a una lista de códigos»**
  (22/12/2026: el dueño tenía que mandar 31 y dejar afuera otros que también
  estaban completos). En el segundo se pegan los códigos, se muestra a quiénes les
  llega y a cuáles no y por qué (ya lo recibió, le falta algo, anulado, no existe),
  y se confirma una vez. **Si en lo pegado hay algo que no es un código, no se
  manda nada**: en una frase como «no envíes 0284», ese número entraría en la
  lista. Antes de clasificar se vuelven a leer las inscripciones, para no repetir
  lo que ya salió desde otra pestaña.
- Los demás correos se mandan con **«✉️ Enviar correo»** en la ficha de cada
  inscripción de la lista de inscritos (la acción `mandar` de
  `metropolitano-correo`, con la sesión de quien administra): se elige cuál
  (confirmación, pago verificado o rechazado, lo que falta, la licencia de la
  FCA o el enlace para corregir) y a quién: solo quien mandó la inscripción,
  además los integrantes con correo propio (solo la confirmación) o **una vista
  previa a otro correo**, que lleva «[Vista previa]» en el asunto y no anota
  nada. Lo que sale de verdad se anota igual que antes (`confirmacion_en`,
  `pago_aviso_*`, `pendientes_aviso_en`, `enlace_enviado_en`).
- Aceptar con algo pendiente ya no manda el aviso de lo que falta, y los
  textos de la página («Guardado…», tesorería, la confirmación del formulario y
  el pedido del enlace) ya no prometen que el correo «llega en un momento».
- La lista suma dos cifras: «Sin el correo de confirmación» y «Pidieron su
  enlace» (lo pidieron con el código y el correo y todavía no se les mandó).
- `verificar-metropolitano.js` prueba el botón y que aceptar con un pendiente
  no llama a la función.

- **Quién lo recibe**: el correo del envío (la persona sola, o quien inscribe
  la delegación) recibe uno con todas las personas, el código MET-… de cada
  una y el total; cada integrante que dejó un correo suyo, distinto, recibe el
  suyo («… te inscribió»). Una dirección nunca recibe dos del mismo envío. Lo
  arma `supabase/functions/metropolitano-correo/correo.ts`, sin red, y el
  verificador lo prueba con el mismo código.
- **Qué dice**: el rol, los torneos y el ID FIDE, el monto (con el IVA si pidió
  factura) y que el pago está por revisar, el hospedaje (de la organización
  para los titulados) con lo esencial de sus condiciones —la puerta a las
  10:30 p.m. y la ropa de cama— y el enlace a todas, el parqueo con su placa,
  «Mi ronda y mi mesa» de cada jugador (el mismo enlace del QR del gafete), la
  página del torneo, el grupo de WhatsApp y a quién escribir para corregir.
  Lleva la franja de Ajedrez Integral (`marca-correo.ts`, dentro de su tabla:
  una fila suelta la botan muchos programas de correo). Sale de
  `informes@ajedrez-integral.com` con el nombre «Metropolitano 2026», y
  contestarlo le escribe a `metropolitano@fcacostarica.com`.
- **Cómo sale**: la Edge Function `metropolitano-correo` (verify_jwt en false).
  La base la llama apenas se guarda una inscripción: el trigger
  `metropolitano_correo_avisa`, por sentencia y una sola vez por transacción
  (una marca con `set_config`), encola el pedido en pg_net, que sale solo si la
  inscripción se guardó. Cada 10 minutos pg_cron vuelve a llamarla para lo que
  no salió, hasta 3 intentos. Trae el secreto `metropolitano_correo_aviso` de
  la bóveda.
- **Nunca dos veces**: la función de inscribir mete a cada persona de una
  delegación con su propio insert, y dos llamadas (el trigger y pg_cron)
  pueden coincidir. Por eso la función «toma» lo pendiente en un solo update
  (`confirmacion_tomado`) antes de mandar: otra llamada que corra a la vez ya
  no ve esas filas. Una tomada hace más de 5 minutos se puede volver a tomar.
- **Si no sale**: queda `confirmacion_error` con el motivo (también si Resend
  lo descartó porque la dirección rebotó antes, `envioFallido`) y se reintenta.
  Si sale el del envío, se marca toda la delegación (`confirmacion_en`); el
  correo propio de un integrante que falla se anota y no se reintenta.
- **En la lista de inscritos**: cada inscripción dice cómo va su correo
  («Por mandar», «Enviado el …» o el error), las cifras cuentan los que no
  salieron, y «✉ Reenviar el correo de confirmación» lo vuelve a mandar (a la
  delegación entera, si es de una), solo para administración.
- El mensaje final de la inscripción avisa que el correo llega en un momento y
  que se revise el correo no deseado.
- Probado: sin sesión ni secreto, la función contesta 401; llamada por la base
  con el secreto, 200 sin nada pendiente.

#### Las condiciones del hospedaje

Pedido del dueño: el hospedaje es dentro del Estadio Nacional, una
instalación pública, y tiene condiciones estrictas que la persona tiene que
saber antes, para que después no diga que no sabía (si llega después de las
10:30 p.m., no entra a dormir).

- **El texto vive en un solo lugar**, `js/metropolitano-hospedaje.js`, en
  español, inglés y francés: lo usan la inscripción y la página del torneo.
  Cambiar una condición sube `VERSION`.
- **Las condiciones del dueño**: la puerta se cierra a las 10:30 p.m. y
  después nadie entra ni sale; silencio; no se camina alrededor del estadio;
  no se entra a la cancha; se da solo el espacio y la cama, sin ropa de cama
  ni cortinas (hay que traer sábanas, almohada, cobija o saco de dormir y
  toalla). **Tampoco a los invitados especiales (GM, IM y WGM)**: la
  organización les da el hospedaje y la alimentación, pero no la ropa de cama,
  y todas las demás condiciones les aplican igual. Al principio la página, la
  casilla del titulado, el correo y la lista de inscritos decían que a ellos sí
  se la daba; el 28/11/2026 el dueño lo corrigió («la organización no da la
  ropa de cama») y se cambió en todos lados. `VERSION` se quedó en `v1`: la
  base la escribe fija en `metropolitano_inscribir()`, y las condiciones que
  aceptaron los demás no cambiaron.
- **Las que se agregaron para la convivencia**, propuestas y a confirmar con
  la organización:
  - no se fuma ni se vapea en el estadio (Ley 9028), ni alcohol ni drogas;
  - no se cocina ni se usan aparatos de calor en los dormitorios, y nada se
    pega en las paredes;
  - la basura va a los basureros, y lo dañado lo paga quien lo dañó;
  - no hay visitas ni mascotas;
  - los menores van siempre con su responsable o con su delegado;
  - las pertenencias son de cada quien;
  - se siguen las indicaciones de la organización y de la seguridad;
  - quien no cumpla puede perder el hospedaje sin devolución.
- **En la inscripción** se muestran, en un cuadro que se desliza, a quien pide
  hospedaje y al titulado invitado (que duerme ahí aunque no lo pida), con la
  casilla obligatoria «Leí y acepto…», persona por persona. El resumen lo
  repite.
- **La base lo exige** (migración `metropolitano_condiciones_hospedaje`):
  sin `acepta_hospedaje`, a quien pide hospedaje o al GM, IM o WGM no los
  deja pasar, y guarda `acepta_hospedaje` y `hospedaje_version`. Probado con
  un pedido anónimo: un IM sin aceptar se rechaza y aceptando entra con la
  versión.
- **En la página del torneo**, la ficha «Hospedaje en el Estadio Nacional»
  abre las mismas condiciones encima, para leerlas antes de decidir.
- La lista de inscritos dice en cada uno si las aceptó (y en el CSV).
- **El 5/12/2026 la lista pasó a la redacción oficial** de la organización
  («Al aceptar el hospedaje, cada participante y su responsable se comprometen
  a cumplir…»), con un título por norma («Horario de ingreso y salida:»,
  «Silencio y respeto:»…), revisada antes de ponerla: «las **demás** áreas del
  estadio» (el hospedaje está dentro del estadio), «el delegado de su
  **equipo**» (no «de su delegación»), «pérdidas ni robos» (sin «extravíos»),
  «monto **pagado**» (no «cancelado», que quien viene de afuera lee como
  «anulado»). Son las mismas 14 condiciones con otras palabras, así que
  `VERSION` no sube; lo de traer la ropa de cama sigue en su recuadro, debajo
  de la lista. En inglés y francés se tradujo la misma redacción, y las
  palabras francesas que `verificar-voseo.py` confundía con voseo («hébergé»,
  «causé») van en su `BLANCA`.

#### El parqueo

Pedido del dueño: en la inscripción, «¿Necesita parqueo?», con el precio que
pone administración y la placa del vehículo, que es la que entra; y que
administración decida cuántos espacios hay, y que al llenarse la oferta
desaparezca.

- **Lo configura administración** en `metropolitano-inscritos.html`, sección
  «🚗 Parqueo»: el precio por vehículo (en dólares), los espacios y si se
  ofrece. Va en `metropolitano_parqueo`, una sola fila que nadie escribe desde
  afuera: la escribe `metropolitano_parqueo_configurar()` (solo
  administración), con su bitácora (`interno.auditar`, en `VIGILADAS`). Los
  espacios no pueden quedar por debajo de los ya tomados.
- **La página de inscripción** pregunta al cargar a
  `metropolitano_parqueo_ver()` (sin cuenta): si se ofrece, su precio y
  cuántos quedan. Si no se ofrece, se llenó o la base no contesta, la casilla
  no aparece. Con 20 espacios o menos, dice cuántos quedan. La placa se pide
  al marcarla y se guarda como la guarda la base: sin espacios ni guiones, en
  mayúscula (`bcd-123` → `BCD123`).
- **Se paga con la inscripción**: el precio se suma a lo de esa persona
  después del código de descuento (el código es de la inscripción, no del
  parqueo) y antes del IVA, en `MetropolitanoReglas.precio()` (`parqueo`,
  `placa`) y en `metropolitano_inscribir()` con las mismas cuentas. Lo puede
  pedir cualquiera: jugador, entrenador, acompañante o delegado; a un titulado
  que no paga la inscripción, el parqueo sí se le cobra. Salvo al jugador GM,
  IM o WGM invitado y, desde el 16/12/2026, al árbitro (ver «El parqueo del
  árbitro, sin costo»).
- **Una placa es un espacio**: no puede ir dos veces en un envío (la página
  y la base lo dicen) ni en dos inscripciones activas
  (`metropolitano_una_placa`, índice único; anular la inscripción libera la
  placa). Si vienen juntos, lo pide una sola persona.
- **El cupo lo hace cumplir la base**: los espacios tomados son los de las
  inscripciones activas con el pago no rechazado
  (`interno.metropolitano_parqueo_usados()`), y `metropolitano_inscribir()`
  bloquea la fila del parqueo (`for update`) antes de contar, así que dos
  envíos a la vez no se pasan. Lleno, la base rechaza el envío con «Ya no
  quedan espacios de parqueo» y la página deja de ofrecerlo.
- **Para la entrada**: «Lista de placas para la entrada (CSV)» baja las
  placas de las inscripciones activas, ordenadas, con su código, su nombre,
  su teléfono y el estado del pago. La placa sale también en el detalle de
  cada inscripción, en el CSV completo y en las cifras («Con parqueo»).
- Probado en la base con un pedido anónimo y como administración, en una
  transacción que se deshace: sin placa no entra; con 1 espacio, la primera
  entra con los $5 sumados y la segunda recibe «Ya no quedan espacios»; lleno,
  `metropolitano_parqueo_ver()` da `disponible: false`; sin cuenta no se
  puede ver el estado ni configurarlo. La política de privacidad dice para
  qué se guarda la placa.

#### Mi ronda y mi mesa: el QR del gafete

Pedido del dueño: el QR del gafete lleva a la ronda y la mesa del jugador, que
cambian en cada ronda. **El QR no cambia nunca**: se imprime una vez con el
nombre de la persona, y lo que cambia lo lee la página al abrirse.

- **El QR de un jugador** lleva a
  `metropolitano-2026#mi-ronda=<Apellidos, Nombre>`, con el nombre como en
  FIDE (`nombre_fide`), que es como lo carga el árbitro en Swiss-Manager; sin
  ID FIDE, el de la inscripción. Va sin tildes, para que el QR quede más corto
  y se lea mejor (`qrDe()` en `js/metropolitano-gafete.js`). El de quien no
  juega sigue llevando a la página del torneo. El nombre ya está impreso en
  el gafete: el QR no publica nada que el gafete no diga.
- **La página** (`js/metropolitano-mi-ronda.js`, ventanita «Mi ronda y mi
  mesa» y su ficha en «Todo el torneo») le pide a la Edge Function
  `sala-jugadores` —la misma del «Busca a tu jugador» del Centroamericano—
  los torneos de la sala `metropolitano-2026` en cada modalidad (los
  clásicos y el blitz): la lista de jugadores y la ronda emparejada más
  reciente, leídas de chess-results. Busca a la persona por el nombre, sin
  tildes, mayúsculas ni el orden de las palabras, y muestra en cada torneo
  donde juega la ronda y la mesa en grande, el color, el rival con su Elo, la
  hora de la ronda (de `MetropolitanoReglas.rondas()`), su puesto y el
  enlace a la ronda en chess-results, que se abre encima. Con dos nombres
  parecidos («Mora Solis» → Ana y Andrea) pregunta cuál; si no aparece, se
  escribe otro nombre. Mientras está abierta se vuelve a leer cada minuto.
- **Sin torneos en la sala** (antes de que administración agregue los
  enlaces de chess-results en `admin.html#torneos`), dice que los
  emparejamientos salen ahí en cuanto el árbitro publique la ronda 1. No hace
  falta nada más: con los enlaces puestos, funciona sola.
- **Con la fecha de SU torneo** (pedido del dueño, 28/11): el aviso general
  decía «el 26 de diciembre; el U14, el 27», y a quien solo juega el Blitz
  (30/12) lo confundía. Desde entonces el QR y el enlace del correo llevan
  también sus torneos, el clásico primero: `#mi-ronda=<nombre>&t=A,BLITZ`
  (`qrDe()` y `enlaceRonda()` en `metropolitano-correo/correo.ts`). La
  página dice «El Metropolitano Blitz empieza el miércoles, 30 de diciembre a
  las 4:00 p. m.» con la hora de `MetropolitanoReglas.rondas()`, y lo dice
  también cuando ya hay otros torneos en chess-results pero el suyo no
  (antes salía «No encontramos a…», como si el nombre estuviera mal). Si
  juega dos y uno ya está, sale su mesa de ese y, aparte, la fecha del otro.
  Los torneos se guardan con el nombre en el aparato y se olvidan si se
  escribe otro nombre. Un QR impreso antes, sin `&t=`, sigue sirviendo con
  el aviso general; el lector de la acreditación lee el nombre hasta el `&`.
- **Los enlaces hay que ponerlos** (26/12/2026): el primer día la ventanita
  decía «salen en cuanto el árbitro publique la ronda 1» con la ronda ya
  jugada, porque «Pareo para DGT» crea sus propias salas y la sala
  `metropolitano-2026` seguía sin ningún enlace de chess-results. Se le
  agregaron los cuatro («Metropolitano A», «B», «U14» y «Blitz»).
- **El tablero electrónico y las rondas anteriores** (pedido del dueño,
  26/12/2026): la tarjeta dice si la mesa tiene tablero electrónico, con el
  enlace a SU partida. Lo sabe por la transmisión de Lichess (la sala se
  reconoce por el número de chess-results de su pizarra), si la partida **trae
  jugadas o reloj**: estar en la lista no basta, porque ese día Lichess tenía
  las 84 partidas del B y solo hasta la mesa 24 había tableros; las demás
  llevan solo el resultado. Por eso aparece con la primera jugada, no antes.
  Si Lichess no contesta, no se dice nada. Las rondas anteriores salen del cuadro cruzado (`r` de
  cada jugador, `leerCasilla()`).
- **La columna del Elo se llama «FIDE» en este torneo**: el lector buscaba
  «Elo» y todos los rivales salían «sin Elo». `leerClasificacion()` la acepta
  si no hay otra, y solo con números de menos de 4000 (nunca un ID FIDE).
- **Llegar por el QR no deja una entrada en el historial**: el nombre se
  quita de la dirección (`#mi-ronda`) y cerrar la ventanita no saca a nadie
  de la página. El nombre se recuerda en el aparato, solo como comodidad.
- **El dorso de cada gafete es de esa persona** (`js/gafetes-dibujo.js`,
  `g.qr`): su clave lleva el QR y cuántas filas tiene el horario. Antes la
  clave del dorso era solo el color, y en el PDF de una delegación un
  jugador del A + Blitz se quedaba con el fondo del dorso de uno del A solo
  (otro alto de tabla).
- El verificador lee el QR del dorso dibujado con un lector de verdad
  (`jsQR`) y comprueba que lleve a la ronda; con el QR general, falla.

#### El gafete dice a quién acompaña, quién entra a la sala y quién duerme en el albergue

Pedido del dueño el 5/12/2026. Hay tres cambios en `filaDe()` de `js/metropolitano-gafete.js`:

- **El acompañante** lleva «Acompaña a …» en la primera línea de detalles, la que va del color de la franja. El nombre sale de `visita`, lo que la persona escribió en «¿A qué jugador acompaña?». Si viene todo en mayúsculas, se pasa a nombre propio.
- **El delegado** lleva un ícono de una torre de ajedrez en la franja. Es su permiso para entrar a la sala de juego sin jugar. Lo lleva quien tiene `rol = 'delegado'`, o `es_delegado` sin ser jugador: el jugador ya entra a la sala.
- **Quien se hospeda en el albergue** (`hospedaje = true`) lleva un ícono de una cama, con cualquier rol. Quien está en lista de espera (`hospedaje_espera` sin `hospedaje`) no lo lleva.

Los íconos son el mecanismo `iconos` que ya tenía el dibujo: van en un recuadro blanco en las esquinas de la franja. Las columnas son `Sala` y `Hospedaje`, y los dibujos, `torre` y `cama`, viven en `ICONOS` de `js/gafetes-dibujo.js`.

Con `iconosFijos`, cada ícono tiene su esquina y no se mueve aunque el otro falte: la torre siempre va a la izquierda y la cama siempre a la derecha. La letra de la franja deja libres las dos esquinas, aunque el gafete no lleve ningún ícono, para que todas las franjas salgan del mismo tamaño.

El mismo día el dueño pidió además:

- **El club o la delegación** va abajo y centrado, entre la foto y la franja: es el `pie` del dibujo, con la columna `Pie`. Ya no va en los detalles.
- **El país** se pone solo con sus siglas de FIDE. Si la persona no tiene federación, se usan las del país de su nacionalidad: «Costa Rica» pasa a «CRC». Lo hace `GafetesBanderas.fide()`.
- **El estadio** se llama oficialmente **INS Estadio** desde el 13/10/2025, por el patrocinio del INS que anunciaron el ICODER y la Junta Administradora. El título del gafete dice «INS ESTADIO, COSTA RICA». El resto del sitio sigue diciendo «Estadio Nacional», que es como lo conoce la gente.
- **Los colores:**
  - El B pasa a verde oliva (`#5f6604`, el que antes era del acompañante).
  - El U14 pasa al **rojo Pantone 032 C** (`#ef3340`, su equivalente en pantalla). Ese mismo día pasó antes por dos rojos, dos naranjas y un café.
  - El Blitz solo pasa a celeste (`#29b6f6`).
  - El acompañante pasa a amarillo (`#ffd100`).
  - El árbitro pasa a negro.
- **El rojo 032 C, el celeste y el amarillo son claros**: la letra blanca encima no se lee. Por eso el dibujo los reconoce con `esClaro()` (menos de 4,5 a 1 contra el blanco) y les pone letra negra en la franja, en el encabezado del horario y en el código del dorso. Donde el color va como letra sobre el blanco (el nombre, la primera línea de detalles, el rol de lado en el dorso), usa el mismo tono oscurecido hasta 4,5 a 1 (`oscurecer()`).
- **En la hoja carta con colores vivos**, `vivo()` no oscurece un color claro: lo satura con la misma claridad. Oscurecerlo lo volvería mostaza o azul. Se reimprime el gafete de quien cambia de hospedaje después de imprimir.

#### El nombre y el horario del dorso, más grandes

Pedido del dueño el 6/12/2026, después de la primera prueba de impresión: «que se vea más grande el calendario y el nombre». Son dos opciones nuevas del dibujo (`js/gafetes-dibujo.js`), que solo usa el Metropolitano:

- **`nombre.escala: 1.3`**: el nombre del frente sale 1,3 veces más grande. La línea de abajo se queda donde estaba, sobre la foto, y la de arriba sube en la misma proporción para que no se toquen. Un nombre largo se sigue achicando para caber a lo ancho.
- **`dorso.tablaAncha`**: el horario ocupa todo el ancho que deja el texto de lado, del borde izquierdo al derecho, y termina 2,5 arriba del QR. La letra va 1,6 veces más grande y las columnas quedan centradas.
  - Con los 12 renglones del A, del B o del U14, el alto de cada renglón lo limita lo que queda antes del QR.
  - Con los 3 renglones del Blitz, cada renglón llega al tope.

#### La marca de Ajedrez Integral, en el frente

Pedido del dueño el 22/12/2026: la gente comparte el gafete en sus redes, pero solo el frente, y ahí no salía Ajedrez Integral (estaba solo en el dorso, dentro del QR). Ahora el frente lleva tres logos: **Ajedrez Integral a la izquierda, el Metropolitano al centro y la FCA a la derecha**.

- Es la imagen `marcaFrente` del diseño (`js/metropolitano-gafete.js`), que `js/gafetes-dibujo.js` dibuja con los otros dos en `tresLogos()`. Un diseño sin `marcaFrente` (los de `gafetes.html`) sale igual que antes, y el dorso no cambia.
- **El blanco a los dos lados del logo del Metropolitano es el mismo** (pedido del dueño): se mide de tinta a tinta, sin el margen que trae cada archivo. Por eso ese logo no está en el centro exacto del gafete: el de Ajedrez Integral es más ancho que el de la FCA.
- Es la marca de agua de siempre, pintada del color del título: el gris del archivo se vería apagado en papel.
- Se descartaron la marca grande de fondo (ensuciaba la foto y no se nota en papel) y la de la esquina de la foto (tapaba parte de la cara en un gafete que identifica).
- Los gafetes que ya se habían descargado, mandado o impreso no cambian.

Lo revisa `verificar-metropolitano.js`, midiendo la tinta de arriba y los dos huecos entre logos.

#### Todos los gafetes llevan QR propio; el del acompañante abre la ronda de su jugador

Pedido del dueño el 5/12/2026. Antes, solo el jugador (y quien tenía parqueo) llevaba un QR con su nombre. Los demás llevaban el QR general del torneo, y la guarda de dispositivos no podía reconocerlos al escanear. Ahora el QR funciona así (`qrDe()` en `js/metropolitano-gafete.js`):

- **Todos llevan el número de su inscripción**: `&c=12` es el de MET-0012. Con eso los encuentran `MetroLectorQr.buscar()` y las tres mesas que lo usan: la acreditación, la guarda y el parqueo. Si el número no calza con nadie, se busca por el nombre, como antes.
  - El número va sin «MET-» porque la página de la ronda solo acepta letras, números y comas en los parámetros. Con un guion, `deDireccion()` descartaría el QR entero.
- **Quien no juega ni tiene parqueo** lleva `#gafete=<nombre>&c=…`. La página del torneo abre la información de siempre y limpia la dirección.
- **El acompañante que sigue a un jugador** lleva la ronda y la mesa de ese jugador: `#mi-ronda=<el jugador>&t=<sus torneos>&s=1&c=<el número del acompañante>`. La ventanita le dice «Acompañas a …».
  - En la guarda y en la acreditación, al escanear ese QR sale el acompañante, encontrado por su número. Con `s=1`, el lector nunca prueba con el nombre: encontraría al jugador.
- **A qué jugador sigue** lo decide `seguidoDe(x, filas)`. Busca lo que el acompañante escribió en «¿A qué jugador acompaña?» entre los jugadores inscritos: tienen que estar todas las palabras, sin tildes ni orden. Si calzan varios, gana el de su misma delegación. Si queda más de uno, o ninguno, el QR es el general (mejor eso que la ronda de otro).
  - La lista de inscritos lo calcula al armar los gafetes y avisa, en la confirmación, qué acompañantes no calzaron con nadie.
  - El gafete que la persona ve en su inscripción no sabe de los demás inscritos, así que lleva el QR general. El que vale es el impreso.

Lo revisa `verificar-metropolitano.js`.

#### Los gafetes en hoja carta, con colores vivos

Pedido del dueño (5/12/2026): «los gafetes del Metropolitano para imprimir la
primera tanda, que los colores sean bien brillantes para que la impresión
salga con mucho color». En `metropolitano-inscritos.html`, «Gafetes para
imprimir (PDF, hoja carta)» arma en un solo PDF los de la lista que se ve con
los filtros, **solo las inscripciones aceptadas y activas** (la tanda la
deciden los filtros: «Pago: verificado», un torneo, una delegación…). Avisa
antes quién no tiene foto (sale con el marco vacío).

- **La hoja es la de la Eliminatoria JDN de PZ en 5,5 × 9,5**, ya medida en la
  Brother DCP-T530DW del dueño: carta acostada, 8 por hoja (4 × 2), los dorsos
  en espejo detrás, volteando por el borde corto; `dorsoX` −2,5 (desde el
  25/12/2026, 0: ver «El dorso del Metropolitano, sin correr»), calle de
  8 mm con sangrado y líneas de corte de lado a lado (`SALIDA_CASA` en
  `js/metropolitano-gafete.js`). `hojaCarta` se mudó de `js/gafetes.js` a
  `js/gafetes-pdf.js` para que la usen las dos páginas (una sola copia).
- **Los colores vivos se calculan, no se eligen a ojo** (`vivo()`): el mismo
  tono de las bases, a saturación plena y un poco más claro (×1,25), y se
  oscurece solo lo justo para que el blanco de la franja quede en **4,6:1 o
  más**. Dan: A `#004299` (9,4:1), B `#008820` (4,6), U14 `#e8004d` (4,6),
  Blitz `#0072d7` (4,8), entrenador `#00818d` (4,6), acompañante `#737b00`
  (4,6), delegado `#150078`, árbitro `#aa3200` (6,6). El A sigue más oscuro
  que el Blitz y se distinguen. La cinta de hojas de abajo se pinta con
  `saturate(1.6)`. La foto de la persona y el QR no se tocan.
- El gafete que la persona vio y descarga sigue con los colores de las bases:
  lo vivo es solo para la impresión en casa.

#### El gafete de quien solo juega el Blitz: solo digital, de recuerdo

Pedido del dueño (23/12/2026): «al blitz pide foto y solo haremos el gafete
digital para el recuerdo». Desde el 18/12 quien solo juega el Blitz no tenía
gafete. La foto ya era obligatoria (el formulario y la base); ahora:

- En `js/metropolitano-reglas.js`, `llevaGafete(x)` es el **digital** (todos
  menos quien compra solo el parqueo) y `gafeteImpreso(x)` el que se imprime y
  se entrega en la acreditación (tampoco quien solo juega el Blitz).
- Lo ve y lo descarga al inscribirse, le llega en «Todo listo» y administración
  lo baja con «⬇ Gafete (PDF)». «Gafetes para imprimir» lo deja por fuera.
- El formulario y el correo dicen que no se entrega impreso. El correo sigue sin
  pedirle pasar por la credencial (`llevaCredencial` en `correo.ts`).

#### El QR del gafete dice si tiene parqueo

Pedido del dueño (29/11): que el QR diga también si la persona compró
parqueo, y que la página que abre lo enseñe bien visible.

- **El QR lleva las placas y los días** (`qrDe()` en
  `js/metropolitano-gafete.js`): al de un jugador se le suma
  `&p=ABC123,MOT456&d=26,27` (las placas sin guiones y los días solo con el
  día del mes: todos son de diciembre de 2026). Quien no juega no tenía QR
  propio (el suyo llevaba a la página del torneo); con parqueo lleva uno,
  `#parqueo=<Apellidos, Nombre>&p=…&d=…`. Sin parqueo, el QR queda igual que
  antes. Con parqueo el QR es más largo: el verificador lo lee con jsQR en el
  gafete de 5,5 × 9 para asegurar que se sigue leyendo.
- **La página lo enseña en grande** (`js/metropolitano-mi-ronda.js`): un
  recuadro verde arriba de «Mi ronda y mi mesa» con «✓ SÍ TIENE PARQUEO», la
  placa en letra grande, sus días y, durante el torneo, si hoy es uno de
  ellos. El de quien no juega abre su propia ventanita, solo con su nombre y
  ese recuadro. El color se midió (8,3:1 en claro, 13,6:1 en oscuro) y el
  «sí» va escrito. En español, inglés y francés.
- **Lo que vale es la base, no el QR.** El QR se puede copiar o inventar, así
  que la página lo dice («la entrada se anota en la acreditación») y la
  acreditación (`js/metropolitano-acreditacion.js`) lee el QR solo para
  encontrar a la persona: las placas, los días y la entrada salen de la
  inscripción y de `metropolitano_parqueo_entrada`. Ahí el parqueo también va
  en el recuadro verde, y el `#parqueo=` de quien no juega la encuentra igual
  que el `#mi-ronda=` de un jugador.
- Un gafete impreso antes de que cambie el parqueo (otro día, otra placa)
  queda con el QR viejo: se vuelve a imprimir desde la lista de inscritos.

#### Los códigos de descuento

Pedido del dueño: la FCA dona inscripciones (en una rifa, en un evento) o da
descuentos del 10 o del 20 %; quien lo ganó recibe un código y lo canjea en la
inscripción.

- **Solo administración los genera**, en `metropolitano-inscritos.html`
  («Códigos de descuento»): el porcentaje (100 % es gratis), cuántos (de 1 a
  100) y para qué o para quién, que queda anotado. Los arma la base
  (`metropolitano_codigos_crear()`, `MET-XXXX-XXXX` al azar, sin letras que se
  confunden) y la tabla `metropolitano_codigos` solo la lee quien administra:
  nadie la escribe desde afuera (sin permisos de escritura ni `TRUNCATE`, que
  se salta la RLS; migración 20261104180724). Se pueden anular mientras no se
  usen. Está en `VIGILADAS` de la auditoría.
- **Vale una sola vez**: lo garantiza el índice único de
  `metropolitano_inscripciones.codigo_descuento` y la función lo deja gastado
  con la inscripción que lo usó (`usado_por`); si dos envíos lo usan a la vez,
  el segundo se deshace entero. La lista dice quién usó cada código.
- **En el formulario**, la tarjeta de cada persona (desde el 28/11, de cualquier rol: ver «Los códigos de descuento para la alimentación y el parqueo») trae «¿Tiene un código de
  descuento?»: `metropolitano_codigo_ver()` dice si sirve y de cuánto (nada
  más), y el total baja. La cuenta es la misma en la página
  (`MetropolitanoReglas.precio`, `descuento`) y en la base: el porcentaje
  sobre lo de esa persona, antes del IVA. Con 100 % no se pide pago. No
  aparece para los GM, IM y WGM (ya no pagan) ni para quien no juega.

#### Si vienes de otro país

Pedido del dueño: una ficha con recomendaciones para entrar a Costa Rica, que
diga que **no es información oficial** y que cada persona averigua y confirma
lo suyo. La ventana `#ingreso` de `metropolitano-2026.html`:

- **Sale de las fuentes oficiales**, leídas el 4/11/2026: los requisitos del
  art. 42 de la Ley 8764 tal como los publica Visit Costa Rica (ICT) —pasaporte
  legible por máquina, visa si corresponde, boleto de salida, 100 dólares por
  mes o fracción, sin impedimento—, la página de visas de Migración (la
  excepción por visa o residencia de Estados Unidos, Canadá, el Reino Unido,
  la Unión Europea y Schengen), sus contactos (1311 solo desde Costa Rica,
  `visascr@migracion.go.cr`) y la fiebre amarilla del Ministerio de Salud.
- **No dice qué países piden visa ni cuántos días se quedan**: esa lista la
  cambia un decreto (las fuentes ya no coinciden entre sí: 90 o 180 días para
  el primer grupo). La ficha manda a revisarlo en Migración.
- Los enlaces de afuera son de sitios del gobierno (`.go.cr`) o del ICT y se
  abren en otra pestaña: no se puede saber si se dejan mostrar en un marco.
- La carta de invitación se le pide a la organización
  (`metropolitano@fcacostarica.com`).

#### Los documentos se abren encima

Pedido del dueño: **ningún jugador sale nunca de la página para leer un
documento**, ni tiene problemas para volver a donde está toda la información.
En el celular, un PDF en otra pestaña es otra app (el lector de PDF, el
navegador del WhatsApp) y volver es justo lo que no se sabe hacer. Por eso
todo enlace con `data-visor="Título"` se abre en una ventanita encima de la
página (`js/visor-documento.js`, que sirve para cualquier página):

- **Las bases son una copia en el sitio**
  (`documentos/metropolitano-2026/bases-metropolitano-2026.pdf`, bajada tal
  cual de fcacostarica.com; es el documento de la FCA, así que no lleva
  nuestra marca de agua). Un PDF de otro dominio no se puede leer desde la
  página (CORS), y si la FCA lo cambia, se vuelve a bajar.
- **El PDF lo pinta pdf.js**, página por página, del ancho de la ventana y
  solo lo que está cerca de verse, con «−» y «+» para agrandar. El visor de
  PDF del navegador en un marco no sirve: Chrome en Android no lo tiene y
  Safari en el iPhone muestra solo la primera hoja. El texto de cada página
  va también escrito, para el lector de pantalla.
- **chess-results y la privacidad, en un marco**; Lichess, con su versión
  para incrustar (`lichess.org/embed/broadcast/…`). Arriba queda siempre
  «Bajar» o «Abrir aparte», por si un sitio no se deja mostrar.
- **«Atrás» cierra la ventanita, no la página.** Abrirla deja una entrada en
  el historial, y las ventanas de la página del torneo (`#costos`,
  `#premios`…) también: antes cambiaban la dirección con `replaceState`, y
  el «Atrás» del celular sacaba a la persona del sitio.
- **Ctrl/⌘ + clic sigue abriendo otra pestaña**, para quien la quiere.
- El QR del dorso del gafete lleva a la página del torneo, no al PDF.
- En la inscripción, la privacidad, las bases y «toda la información del
  torneo» también se abren encima: nadie pierde lo que llevaba escrito.

### La organización del Metropolitano 2026

Pedido del dueño (24/11/2026): «una página de organización del Metropolitano
para compartir la checklist con mis colaboradores… a ellos les daré un usuario
para saber quién le dio check y quién ha estado trabajando en cada tema, y así
poder asignar tareas a cada uno». Nombró a Karina Rojas, Jean Quesada y María
Herrera. `metropolitano-organizacion.html` (Academia, con sesión; en la lista
de `js/paginas-admin.js` y colgada del panel en las migas, porque la usan
profesores que no administran). Migración
`20261124190038_metropolitano_organizacion`. Verificador:
`node herramientas/verificar-todo.js metropolitano-organizacion`.

- **No se crearon cuentas nuevas: ya las tenían.** Los tres eran profesores
  del sitio y habían entrado antes; se agregaron al equipo con sus cuentas de
  siempre. Una cuenta aparte por persona habría sido otra contraseña que
  olvidar, y el «quién marcó» habría quedado a nombre de una cuenta que no es
  la suya de todos los días. Para alguien sin cuenta, primero se le da de alta
  como siempre y después se agrega al equipo.
- **Tesorería cambia el estado del pago** (pedido del dueño, 29/11/2026, que
  corrige la decisión del 28/11). Cada tarjeta trae «Estado del pago» (por
  revisar, verificado o rechazado) y `metropolitano_tesoreria_pago()` lo deja
  **para todo el envío**, como `metropolitano_revisar()`: la fila y las activas
  de su delegación que se cobran. **Rechazar exige el motivo**, que se guarda
  en `nota_organizacion` porque es lo que le llega a la persona en el correo
  del rechazo; en los otros estados la nota de administración no se toca. El
  correo sale igual que desde administración (el trigger
  `metropolitano_pago_avisa`, con el aviso reiniciado) y la auditoría anota
  `pago_estado`. Siguen siendo solo de administración «Sin costo»
  (`no_aplica`: decidir que no se cobra no es revisar un pago) y anular o
  reactivar una inscripción. El visto bueno queda aparte: dice que lo encontró
  en el estado de cuenta.
- **Quién entra lo decide la base**: `metropolitano_equipo` (con su bitácora
  `interno.auditar` y en `VIGILADAS`: reparte un permiso) más administración.
  `interno.metropolitano_en_equipo()` y `interno.metropolitano_coordina()`
  no dependen de la fila, así que las políticas las preguntan una vez por
  consulta. Quien no es del equipo ve el candado de la página, y la base le
  devuelve cero filas.
- **Nadie escribe las tablas desde afuera**; todo cambio es una función que
  valida y deja su línea en `metropolitano_tareas_historial` (quién, qué,
  cuándo):
  - `metropolitano_tarea_marcar`: cualquiera del equipo. Guarda `hecho_por`
    y `hecho_en`, que es el «quién le dio check».
  - `metropolitano_tarea_nota`: cualquiera; el texto de la nota queda en el
    historial.
  - `metropolitano_tarea_asignar`: quien coordina asigna a cualquiera del
    equipo; los demás solo «Me encargo yo» (una sin responsable) o «Soltar
    esta tarea» (la suya). Así nadie le tira trabajo a otro, y nadie le quita
    una tarea a otra persona.
  - `metropolitano_tarea_guardar`: quien coordina crea, edita o archiva
    (archivar no borra: el historial se queda).
  - `metropolitano_equipo_fijar` / `_quitar` / `_buscar`: solo
    administración. Quitar a alguien suelta sus tareas sin hacer y deja lo
    que marcó.
  - `metropolitano_equipo_ver` da los nombres del equipo: pueden ser de
    academias distintas y no leerse en `profiles`.
- **El aspecto es el del Metropolitano, como la primera checklist** (pedido del dueño, 24/11: «así no se veía la página cuando me la enseñó al inicio»): la franja azul marino de las bases con las cifras y la barra de avance, los títulos en League Spartan (la de los gafetes: el sitio solo carga fuentes propias, así que no la letra angosta del artefacto) y los chips por urgencia. Va en `css/metropolitano-organizacion.css`, todo dentro de `.metro-org` y con sus clases `mo-*`, debajo del encabezado del sitio, que no se toca. Cada color se midió contra su fondo (claro y oscuro, todos 5,1:1 o más). Ojo: `.hidden` de Tailwind pesa menos que esas reglas, y la hoja lo vuelve a decir con `!important`; sin eso, los formularios de tarea nueva y del equipo se veían aunque la página los escondiera.
- **«Le corresponde a»: los encargados de afuera** (pedido del dueño, 24/11: «ellos no entrarán a modificar nada, pero nos recordará a nosotros a quién le corresponde algo, al igual que las fechas»). Cada tarea puede decir que le toca a **Tesorería, Elo, el Administrador FCA u Otros** (con el nombre escrito: «ICODER»). Es solo un registro: esas áreas no tienen cuenta ni entran. Va **aparte del responsable del equipo**, no en su lugar: le corresponde a Tesorería y Karina le da seguimiento. Lo pone quien coordina (`metropolitano_tarea_externo`, migración `20261124220749_metropolitano_encargados_externos`; la base exige el nombre de «Otros» y lo anota en el historial con la acción `externo`). La página lo enseña en el chip morado de la tarea, en «De quién» (para filtrar lo de Tesorería) y en el recuadro **«Fuera del equipo»**, que recuerda a cada encargado sus tareas pendientes con la fecha más próxima arriba.
- **«Coordina»** lo da administración a quien quiera (además de ella misma):
  asigna y crea tareas sin administrar el sitio.
- **La checklist de partida son las 113 tareas** del artefacto del 24/11
  (bases 2025 y 2026, Reglamento de Elo de FIDE, Decreto 43432-S de Salud y
  lo ya construido en la plataforma), con fechas sugeridas hacia atrás desde
  el 26/12. Ese mismo día se agregó a mano la de la ambulancia
  (`leg-ambulancia`), después de que el dueño preguntó si era obligatoria:
  depende del Área Rectora de Salud según cuánta gente esté al mismo tiempo.
- **La lista se vuelve a leer cada minuto**, salvo si alguien está
  escribiendo (una nota, una tarea nueva): no hace falta Realtime, y una
  tabla en Realtime pide su política de dos pasos.
- Probado en la base, impersonando roles en una transacción que se deshizo:
  Karina ve las 113, marca y toma una tarea; no asigna a otro, no arma el
  equipo, no crea tareas ni hace un `update` directo; una cuenta ajena ve
  cero y no marca; `anon` no lee. El verificador lo repite en la página con
  un doble que aplica las mismas reglas, y se rompió a propósito (la
  colaboradora con el selector de asignar y sin «La marcó…») y saltó.

#### La vista de la federación: un enlace para solo mirar

El 24/11/2026 el dueño pidió darle a la Federación Central de Ajedrez una vista
general del avance «que no pueda tocar ni mover nada». Es
`metropolitano-avance.html#k=<64 hex>`: se abre sin cuenta, con un enlace
secreto que crea y apaga la administración desde el recuadro «Compartir solo
para mirar» de `metropolitano-organizacion.html`
(`20261125040856_metropolitano_vista_federacion.sql`).

- **Un enlace y no una cuenta.** Quien mira desde la federación no es del
  equipo, y una cuenta para mirar es una puerta a todo lo demás de la
  Academia. El enlace abre solo esta vista, dice para quién es («Federación
  Central de Ajedrez») y se apaga cuando se quiera; cada enlace cuenta sus
  visitas y la última, para saber si lo abrieron. El secreto va detrás del
  `#`, que no viaja al servidor ni queda en sus registros (como la página de
  la familia).
- **La tabla es `metropolitano_org_enlaces`, no `metropolitano_enlaces`**: ese
  nombre ya era de los enlaces para corregir una inscripción. La primera
  migración chocó con él y se le cambió el nombre antes de aplicarla.
- **Qué ve la federación lo decide `metropolitano_org_avance(token)`**, la
  única función para `anon`: las tareas activas, su fecha, si están hechas,
  cuándo y quién la marcó, el responsable y a quién de afuera le corresponde,
  y las últimas cumplidas, sacadas de las tareas mismas. **No** las notas
  internas ni el historial (que trae las notas): lo que el equipo se dice
  entre sí no sale de la página del equipo.
- **La página no tiene un solo control que cambie algo**: en lugar de la
  casilla, un sello que no se toca, con «Hecha:» o «Pendiente:» escrito para
  el lector de pantalla; solo los filtros y el buscador. Los pedidos van con
  `fetch` y la clave pública, sin la sesión de quien mira. Se vuelve a leer
  cada minuto, y si apagan el enlace con la página abierta deja de mostrar el
  avance en la lectura siguiente.
- El trigger de auditoría anota al crear y al apagar, no en cada visita: la
  visita actualiza `visto_at` y `visitas`, y anotarla llenaría la bitácora
  sin repartir nada.
- Probado en la base: `anon` con un token falso recibe `{ok:false}`; con uno
  verdadero, las 114 tareas sin la llave `nota`; Karina (colaboradora, no
  administra) no crea enlaces ni ve los que hay. Lo repite
  `verificar-metropolitano-avance.js`.

#### Administración entra siempre

Pedido del dueño (23/12/2026), sobre la barra del Metropolitano: «que admin
tenga acceso a todo siempre». Las páginas internas ya le abrían (la base
pregunta `soy_admin()`, directo o dentro de `metropolitano_en_equipo()` y
compañía). Las que no, eran públicas: «Avance de la organización» pide un
enlace secreto y el botón de la barra llega sin él, y la alimentación y las
conferencias se cierran por fecha.

- **Lo decide la base** (`20261223211437_administracion_entra_siempre.sql`):
  `responder_formulario()` y `formulario_acepta_adjuntos()` le reciben a quien
  administra un formulario ya cerrado (vale para todos los formularios), y
  `metropolitano_org_avance(null)` le contesta sin enlace. Para los demás, nada
  cambia.
- **Las páginas** preguntan con `js/admin-siempre.js`, que sin sesión contesta
  que no sin pedir nada. La alimentación avisa que ya cerró para el público.
- Con un enlace en la dirección, el avance sigue pidiéndose sin la sesión.
- **La inscripción al torneo también, y sin el 30 %** (el dueño lo confirmó ese
  mismo día: «Sí, sin recargo»; `metropolitano_administracion_inscribe_siempre`).
  A administración se le abren los clásicos (cerraron el 20) y, desde el 27, el
  formulario entero, con sus archivos y códigos. Elo y edad se siguen pidiendo.
  - Un día de reapertura con recargo (el del A, el 23) no se lo cobra a
    administración: la base lo excluye con `soy_admin()` y la página con
    `esAdmin` en `yo.sinRecargo`. `abrirAdmin()` también quita `soloClasicos`.
  - El clásico que inscribe administración entra **aceptado**, con «la inscribió
    administración… sin recargo» en la nota: si no, el correo le diría al
    jugador que está pendiente de aprobación.
  - Con los clásicos cerrados el formulario marca el blitz solo; al abrírselos a
    administración se suelta (`blitzSolo`), para no cobrar uno que nadie eligió.
  - Lo revisa `verificar-metropolitano-inscribe-admin.js`.

Impersonando en una transacción que se deshace: administración entra a los
tres; un profesor y alguien sin cuenta, a ninguno. Lo revisan
`verificar-metropolitano-avance.js`, `-alimentacion.js` y `-conferencias.js`.

#### Las redes de internet del Estadio

Pedido del dueño (18/12/2026): tener a mano las tres redes del ICODER. Van en
la vista «Internet» de `metropolitano-organizacion.html` (`#internet`, con su
botón en la barra de páginas del Metropolitano): el QR para la cámara, la clave
escrita y «Copiar la clave».

- **Las claves no están en el repositorio**, ni en la migración: viven en
  `metropolitano_redes`, que solo lee el equipo (`interno.metropolitano_en_equipo()`).
  No hay pantalla para cambiarlas: se cargan directo en la base.
- El QR se arma de nombre y clave (`WIFI:T:WPA;…`), con `\ ; , : "` escapados:
  sin eso, una clave con «;» se corta y el celular solo dice que no conecta.
- Lo revisa `verificar-metropolitano-organizacion.js`, con redes inventadas.

#### Los materiales del Metropolitano

- **La checklist de lo que lleva el equipo** (12/12/2026) es otra tabla,
  `metropolitano_equipo_checklist` (migración
  `20261212120000_metropolitano_checklist_equipo.sql`), en la misma página
  debajo de la tabla de materiales. No se cuenta: cada fila tiene cuántas
  (texto libre, «4», «17») y si ya está lista. La escribe el equipo con las
  mismas políticas (`metropolitano_en_equipo()`) y el mismo sello que los
  materiales. No la calcula ninguna función ni la muestra la página de solo mirar.

El 9/12/2026 el dueño pidió, en la barra del Metropolitano, «materiales a
necesitar»: que tableros, relojes, mesas, sillas, manteles y numeración «se
vayan actualizando automáticamente», poder agregar y quitar cosas, y un acceso
privado para solo ver. Es `metropolitano-materiales.html` (el equipo) y
`metropolitano-materiales-ver.html#k=<64 hex>` (solo mirar, sin cuenta), con
la migración `20261209162048_metropolitano_materiales.sql`.

- **Lo que hace falta no se guarda: se calcula.** La tabla
  `metropolitano_materiales` guarda CÓMO se cuenta cada cosa («por mesa»,
  con cuántas por mesa, o una cantidad fija), el repuesto en porcentaje y
  cuántas hay ya. Cuántas hacen falta depende de los inscritos, así que lo
  cuenta `js/metropolitano-materiales-calculo.js` cada vez que se abre la
  página y cada minuto. Esa es la única copia de la cuenta: la usan las dos
  páginas y el verificador.
- **Las mesas que cuentan son las que se juegan A LA VEZ**, no la suma de
  los cuatro torneos: con el horario de `MetropolitanoReglas.rondas()` (y lo
  que dura cada ronda) se busca el momento con más mesas ocupadas. En 2026 el
  A, el B y el U14 coinciden del 27 al 30; el Blitz (30/12, 16:00) se juega
  solo, cuando ya terminaron los clásicos, así que gana el mayor de los dos.
  Si cambia el horario de las bases, la cuenta lo sigue sola.
- **En cada mesa caben 4 jugadores: dos partidas** (dato del dueño,
  10/12/2026; la primera versión contaba una mesa por partida y el dueño
  tuvo que poner «Mesas: 2 por mesa» para compensar). Mesas de un torneo =
  jugadores / 4, redondeado hacia arriba, y cada torneo en sus propias mesas:
  10 + 10 jugadores de dos torneos son 3 + 3 mesas, no 5. Cuentan TODOS los
  jugadores, también los GM, IM y WGM (no pagan, pero ocupan lugar). Por eso
  los números no son los del recuadro «Inscritos» de la checklist, que cuenta
  a los que pagan. `JUGADORES_POR_MESA` está en el módulo de la cuenta.
- «Por mesa» es por mesa de verdad: 2 juegos, 2 relojes, 4 sillas, 1 mantel.
  La migración sembró la lista con la regla vieja (sillas 2 por mesa,
  tableros 1…); al cambiar la regla se corrigió en la base la fila «Mesas»
  (de 2 a 1 por mesa), y lo demás ya lo había puesto el dueño a mano. El
  equipo cambia cuántas por mesa, agrega lo que quiera y quita lo que sobre.
- **«Además, a mano»** (10/12/2026, pedido del dueño: «agregar más sillas
  manual… para arbitraje, público»): cada material lleva una lista de
  cantidades de más con su motivo, en la columna `extras` (jsonb, hasta 20,
  motivo de 1 a 60 letras y cantidad entera; lo valida un CHECK con jsonpath,
  porque un CHECK no admite subconsultas). Se suman tal cual a lo calculado,
  sin repuesto, y la columna «Cómo se cuenta» las dice («4 por mesa + 12 para
  Arbitraje + 50 para Público»). Es una columna y no filas aparte («Sillas de
  arbitraje») para que el total de sillas, lo que hay y lo que falta se lean
  en un renglón. Migración `*_metropolitano_materiales_extras.sql`.
- **La escribe cualquiera del equipo**, con políticas sobre
  `interno.metropolitano_en_equipo()` (una vez por consulta). No reparte
  acceso ni dinero: no lleva auditoría. Quién la tocó y cuándo lo pone un
  trigger, no el navegador.
- **El enlace de solo mirar es aparte del de la federación**
  (`metropolitano_materiales_enlaces`, no `metropolitano_org_enlaces`): a quien
  presta los relojes no hay por qué mostrarle el avance de la checklist, ni al
  revés. Lo crea y lo apaga quien coordina (no solo administración: los
  materiales los consigue el equipo). Lleva auditoría al crear y al apagar,
  como el otro. `metropolitano_materiales_ver(token)` es la única función para
  `anon`, y trae solo cuántos jugadores hay por torneo, sin un nombre.
- Lo que pintan las dos páginas sale de una sola función,
  `interno.metropolitano_materiales_datos()`, que llaman
  `metropolitano_materiales_equipo()` y `metropolitano_materiales_ver()`.
- El estado de cada fila va escrito («Faltan 12», «Completo»), no solo en
  color, con los colores de los chips de la checklist (ya medidos).
- Lo revisa `verificar-metropolitano-materiales.js`.

#### Los ayudantes de los materiales

El 18/12/2026 el dueño pidió «hacer usuarios para que puedan llevar el
control del check list» de `metropolitano-materiales.html`. Eligió que vean
**solo los materiales** (no la organización, el albergue ni la tesorería) y
que la cuenta la cree **quien coordina desde la misma página**, sin correo.
Migración `*_metropolitano_materiales_ayudantes.sql` y Edge Function
`metropolitano-materiales-usuario`.

- **Un rol aparte, no el equipo.** `metropolitano_materiales_ayudantes`
  (sin políticas, con auditoría y en VIGILADAS) dice quién ayuda;
  `interno.metropolitano_materiales_ayuda()` es «el equipo o un ayudante».
  Meterlos en `metropolitano_equipo` les habría abierto todo lo que mira
  `metropolitano_en_equipo()`: la checklist de organización, el albergue…
- **Marcar y anotar van por funciones de una columna**:
  `metropolitano_materiales_marcar(id, listo)` y
  `metropolitano_materiales_hay(id, tenemos)`. Las políticas de escritura de
  las dos tablas siguen siendo solo del equipo, así que un ayudante no puede
  renombrar, cambiar la cuenta ni quitar nada desde la consola. Al ayudante
  solo se le abrió VER la checklist del equipo (la política de select). El
  equipo también marca por la función: una sola vía.
- `metropolitano_materiales_equipo()` abre para quien ayuda y devuelve
  `edita` (solo el equipo): sin él la página esconde «Agregar un material»,
  «Editar», «Quitar», agregar a la checklist y la barra de las páginas del
  Metropolitano (le llevaría a candados en todas).
- **La cuenta**: usuario `nombre.apellido` en el dominio sin buzón (con el
  desempate de `usuarioLibre`) y contraseña provisional
  («torre-alfil-4821»), devuelta UNA vez a quien coordina junto con un
  mensaje para pegar en el WhatsApp. Al entrar, el sitio le pide cambiarla.
  Si no se puede agregar a la lista, la función borra la cuenta recién
  creada. «Nueva contraseña» le pone otra, solo a un ayudante con usuario sin
  correo que no sea del equipo ni de administración. El permiso se pregunta
  con `metropolitano_materiales_equipo()` (`coordina`) con el JWT de quien
  llama, que pasa por la verificación en dos pasos.
- La página ya estaba en `FUERA_DE_LA_ACADEMIA`: una cuenta sin paquete entra.
- Lo revisa `verificar-metropolitano-materiales.js` (la base, la Edge
  Function y la página como ayudante y como quien coordina).

#### La lista de limpieza y las observaciones

El 18/12/2026 el dueño pidió «una lista de limpieza separado más abajo»
(escobas, detergente, papel higiénico, trapeador), sumar a lo que lleva el
equipo trípodes, una laptop, un reloj grande para la sala, cinta y cuerda de
precaución y el botiquín, y «que se puedan colocar observaciones en cada uno
para comunicar detalles». Migración `*_metropolitano_lista_limpieza.sql`.

- **La limpieza es una columna, no una tabla**: `lista` ('equipo' o
  'limpieza') en `metropolitano_equipo_checklist`. Así las políticas, el
  sello, lo que ven los ayudantes y `metropolitano_materiales_marcar()` valen
  igual para las dos, sin una segunda copia. La página pinta las dos con el
  mismo código (`LISTAS` en `js/metropolitano-materiales.js`), cada una con su
  cuenta y su formulario.
- **Las observaciones** son la columna `nota` (hasta 300 letras; vacía es
  null). Las escriben el equipo y los ayudantes con
  `metropolitano_materiales_nota()`, que toca solo esa columna. Se ven debajo
  de su cosa, como texto, para todos.
- Lo revisa `verificar-metropolitano-materiales.js`.

#### La lista de Fair Play

El 19/12/2026 el dueño pasó la solicitud de los dos árbitros de Juego Limpio
(detectores, radios, una sala de revisiones, tablets, guantes, una persona
voluntaria, una reunión…) y pidió sumarla a los materiales «con su espacio para
Fair Play». Migración `*_metropolitano_lista_fair_play.sql`.

- **Es un valor más de `lista`** (`fair_play`), como la limpieza: solo cambió
  el CHECK, y en la página una entrada más en `LISTAS` con su sección.
- Va todo lo que pidieron, también lo que no es un material (la reunión, el
  contacto del edificio, el registro de entrenadores): así ellos y el equipo
  ven en un solo lugar qué falta. El detalle de cada cosa va en su observación.
- Las 2 tablets de Fair Play son aparte de las «Tabletas» que lleva el equipo:
  no se suman ni se descuentan entre sí.
- La página de solo mirar no la muestra, igual que a las otras dos listas.
- Lo revisa `verificar-metropolitano-materiales.js`.

#### Las listas, al instante

El 18/12/2026 el dueño pidió que «lo que se apunte en una se vea en todas», y
al instante (antes, cada pantalla volvía a leer una vez por minuto). Migración
`*_metropolitano_materiales_al_instante.sql`.

- `metropolitano_materiales` y `metropolitano_equipo_checklist` están en
  Realtime, cada una con su restrictiva `verificacion_en_dos_pasos`. Van sin
  filtro (anotadas en `verificar-realtime-filtros.js`): la lista se ve entera
  y la abren pocas personas.
- **La página no usa la fila que llega**: se entera de que algo cambió y
  vuelve a leer por la vía de siempre. Los avisos seguidos se juntan en una
  lectura, y al conectarse o volver a la pestaña se lee una vez, porque lo que
  pasó durante un corte no llega. Queda la lectura de cada minuto, de respaldo
  y para los inscritos nuevos, que no van por Realtime.
- **Ver `metropolitano_materiales` se abrió a los ayudantes**: Realtime solo le
  avisa a quien puede leer la fila. Son los mismos datos que ya les daba
  `metropolitano_materiales_equipo()`.
- **Repintar no mueve el foco** (`sinPerderElFoco`) y espera si hay un recuadro
  abierto: si no, cada marca de otra persona sacaba de su lugar a quien va con
  teclado o lector de pantalla.

#### Adjuntos de las tareas y los inscritos que cubren los premios

El 26/11/2026 el dueño pidió tres cosas para la organización
(`20261126164226_metropolitano_adjuntos_y_minimos.sql`):

- **Adjuntar fotos o documentos a cada tarea** (la cotización, el contrato
  firmado, la foto de la sala). Van al bucket **privado**
  `metropolitano-organizacion`, en `<tarea>/<id al azar>/<nombre>`, con
  `js/adjuntos.js` (la foto del celular se achica; foto, PDF, Word o Excel de
  hasta 10 MB) y se enseñan como `blob:`. Cada archivo tiene su fila en
  `metropolitano_tareas_adjuntos`, que escribe
  `metropolitano_adjunto_agregar()`: solo anota una ruta de esa tarea que
  **ya está en el bucket y es de quien llama**, así no queda una fila que
  apunta a nada. Lo ve y lo sube el equipo; lo quita quien lo subió o quien
  coordina (`metropolitano_adjunto_quitar()` borra la fila y devuelve la
  ruta, y la página borra el archivo: desde SQL no se puede borrar de
  Storage). Agregar y quitar quedan en el historial de la tarea.
- **Cuántos jugadores hacen falta para cubrir los premios**, en rojo hasta
  llegar y en verde desde ahí, con su barra. La cuenta tiene una sola copia,
  `MetropolitanoReglas.coberturaPremios()` en `js/metropolitano-reglas.js`: lo
  que reparte cada torneo entre su inscripción normal, hacia arriba (A 30,
  B 30, U14 18, Blitz 75). **Cuentan los que pagan: los GM, IM y WGM juegan
  gratis** y no ayudan a cubrir nada. Sale en las casillas de cada torneo de
  `metropolitano-inscritos.html` y en el recuadro «Inscritos» de la
  checklist. El color nunca va solo: «Faltan N» o «Premios cubiertos» va
  escrito, y la barra es un `progressbar` con su valor.
- **Cada ficha de las cifras de arriba abre a quiénes cuenta** (pedido del
  dueño, 29/11/2026): es un botón (`aria-haspopup="dialog"`) que abre una
  ventana con esas personas, su código, rol y torneos, el pago y el dato de la
  ficha (las placas y los días que pagó en «Con parqueo» —«pagó 2 días: sáb.
  26 dic. y dom. 27 dic.», pedido del 29/11/2026—, lo que falta en «Aceptadas con algo
  pendiente», el monto en «Cobrado y verificado»…), con «Todos los datos» como
  en la tabla. El filtro va al lado de la cifra, en la misma entrada de
  `cifras()`: la cuenta y la lista no pueden decir cosas distintas. Esc, «Cerrar»
  o un toque afuera la cierran y el foco vuelve a la ficha. Lo revisa
  `verificar-metropolitano.js` («La lista de inscritos»).
- **Un acceso directo a los inscritos desde la checklist.** La lista con
  nombres sigue siendo solo de administración (trae documentos, correos y
  teléfonos): el enlace lo ve quien administra. El resto del equipo ve los
  números por torneo que da `metropolitano_org_inscritos()`, sin un solo
  nombre (jugadores, los que pagan y, de esos, con el pago verificado).

Probado en la base: el equipo recibe los cuatro torneos y una cuenta ajena,
nada. `verificar-metropolitano-organizacion.js` sube y quita un PDF y mira
el rojo y el verde medidos; se rompió a propósito (todo en rojo, sin
«Quitar») y saltó. `verificar-metropolitano.js` revisa las casillas de la
lista de inscritos.

#### La checklist del 29/11: esperas, dependencias, documentos, montos, agenda y plantillas

El 29/11/2026 la checklist tenía 125 tareas, 10 hechas, 110 sin responsable
y dos personas activas en la semana. El dueño eligió, de una lista de mejoras,
estas ocho (`20261129060043_metropolitano_checklist_seguimiento.sql`):

- **El ritmo, debajo de la barra**: «Faltan 115 tareas en 27 días: hay que
  cerrar 4,3 por día. En los últimos 7 días se cerraron 10 (1,4 por día): a
  ese ritmo, el día de la ronda 1 quedarían 77 sin hacer». Lo cuenta
  `MetropolitanoChecklist.ritmo()` (`js/metropolitano-checklist.js`), **una
  sola copia** para la checklist y la vista de la federación: si cada página
  contara a su manera, la federación vería un número y el equipo otro. Cuenta
  las tareas hechas con su `hecho_en` (en días de Costa Rica), no el
  historial: una que se marcó y desmarcó no cuenta. Si no alcanza, una raya
  amarilla al costado, que es decorativa: el estado va escrito.
- **«Esperando respuesta»** (`espera_de`, `espera_volver`): casi todo depende
  del Estadio, la FCA o el ICODER, y antes una tarea solo podía estar hecha o
  sin hacer. La anota cualquiera del equipo (`metropolitano_tarea_esperar`),
  con la fecha para volver a preguntar; ese día el chip se pone en amarillo y
  dice «toca volver a preguntar». Marcarla como hecha borra la espera (lo
  hace `metropolitano_tarea_marcar`). Filtro «Esperando respuesta».
- **Dependencias** (`metropolitano_tareas_dependencias`): las escribe quien
  coordina, en «Editar» (`metropolitano_tarea_dependencias`, que deja la
  lista **exacta** que llega y no deja armar un círculo, ni directo ni con
  pasos en el medio). La tarea dice «🔒 Bloqueada por: …» mientras la otra no
  esté hecha, y la otra dice cuántas la esperan. **No impide marcar**: lo que
  pasó en la realidad manda; la página pide confirmación («Marcarla igual»).
  Filtro «Bloqueadas».
- **Pide el documento** (`pide_adjunto`): el contrato, la póliza, el permiso.
  Una tarea así no se marca como hecha sin un archivo, y el último archivo de
  una tarea hecha que lo pide no se quita. **Lo exige la base**
  (`metropolitano_tarea_marcar`, `metropolitano_adjunto_quitar`); la página
  además abre «Archivos» y lo avisa. Lo pone quien coordina al editar; si
  `metropolitano_tarea_guardar` no recibe la llave (archivar), se queda como
  estaba.
- **Montos en colones** (`monto_estimado`, `monto_real`): los pone quien
  coordina o el responsable de la tarea (`metropolitano_tarea_montos`); el
  recuadro «Presupuesto» suma por sección y dice cuántas tareas tienen monto.
  **La federación no los ve** (`metropolitano_org_avance` sigue sin montos,
  notas ni historial; sí ve las esperas y qué tarea bloquea a cuál). Si el
  dueño quiere mostrárselos, es una línea en esa función.
- **La agenda de los días del torneo** (`metropolitano_agenda`), del montaje
  (22/12) a la entrega del Estadio (4/01): hora, qué, dónde, el encargado del
  equipo y los voluntarios del turno (texto: muchos no tienen cuenta). Es otra
  vista de la misma página («Checklist / Agenda de los días del torneo»,
  `#agenda` en la dirección), con los mismos permisos: la ve el equipo, la
  arma quien coordina (`metropolitano_agenda_guardar` / `_quitar`).
- **PDF con la marca de agua**: «Bajar la checklist en PDF» (cómo va, el
  ritmo, cada sección con fecha, responsable y estado, y el presupuesto, sin
  las notas) y «Bajar la agenda en PDF», con `js/reporte-pdf.js`. El ₡ no
  tiene dibujo en Helvetica: en el PDF va «¢», como se escribe a mano.
- **Plantilla para el próximo año** (`metropolitano_plantillas`): quien
  coordina guarda la foto de la checklist y la agenda con cada fecha en **días
  antes de la ronda 1** (y la agenda en días desde la ronda 1), las
  dependencias, a quién le corresponde, si pide el documento y los montos. Es
  un acta: se guarda tal cual y no se recalcula. Se baja para Excel (CSV con
  BOM y punto y coma). Aplicarla a 2027 queda para cuando exista la edición
  siguiente: hoy las tablas son de un solo torneo.

Probado en la base, impersonando roles en una transacción que se deshizo (18
pruebas): una colaboradora anota una espera, no pone montos en una tarea
ajena pero sí en la suya, no escribe dependencias, ni la agenda, ni la
plantilla, ni hace un `update` directo; un círculo de dos y de tres pasos se
rechaza; marcar sin el documento se rechaza y con él pasa (y borra la
espera); el último archivo no se quita; una cuenta ajena ve cero filas y
`anon` no lee; la vista de la federación trae los bloqueos y ningún monto.
`verificar-metropolitano-organizacion.js` lo repite en la página con el doble
(se rompió a propósito quitándole a la página el freno del documento, y
saltó); `verificar-metropolitano-avance.js`, el ritmo, los chips y los
filtros de la federación.

#### El widget del escritorio

El 26/11/2026 el dueño pidió «un widget para mi escritorio con todos los
pendientes». Es la misma página en modo widget,
`metropolitano-organizacion?widget`: solo lo que falta, lo que vence primero
arriba (sin fecha al final), con su fecha y urgencia, el responsable y a quién
de afuera le corresponde, y la casilla para marcarla. Los filtros se reducen a
Pendientes, Mis tareas y Urgentes; el encabezado del sitio, las migas, el pie
y la columna del equipo se esconden con CSS (`html.mo-widget`). Se pone al día
cada minuto, como la página entera, y lleva un enlace a la organización
completa.

No es una página aparte: los datos, los permisos y el marcar son los mismos, y
una segunda copia se habría quedado atrás. En la computadora se abre con un
acceso directo que lanza el navegador en modo aplicación
(`--app=…?widget --window-size=400,760`): una ventana propia, sin barra, del
tamaño de un widget. La primera vez pide iniciar sesión en ese navegador; la
guardia de sesión devuelve a la página sin el `?widget`, así que hay que volver
a abrir el acceso directo. `verificar-metropolitano-organizacion.js` lo abre a
380 px: sin encabezado ni columna (medido), el orden por fecha y marcar una.

#### El oficio del INS Estadio: el albergue, las camas y el parqueo

El 27/11/2026 el dueño compartió el oficio **ENCR-GG-377-2026** del INS
Estadio (23/11/2026, con el aval del ICODER ICODER-DN-2699-11-2026) y pidió
«ajustar todo a ese comunicado, ya que es el oficial». Dice:

- Las instalaciones se **entregan el 24/12 a las 8:00 y se devuelven a más
  tardar el 4/01/27 a las 8:00**. El torneo es del 26 al 30, de 8:00 a 19:00,
  hasta 480 personas, con **165 parqueos** (Puesto 1 y frente a Producción;
  se entra por el puesto Hilton, con staff siempre).
- **Albergue «del 26 al 31.12.26» para 370 personas** (110 mujeres y 260
  hombres), con solo **159 colchonetas**: las demás las pone la organización.
- La organización trae mobiliario, menaje, insumos de limpieza e internet;
  limpia durante y después; lleva la basura al centro de acopio; delimita con
  carrileras; supervisa a los menores; en el albergue, carné visible, sin
  visitas y nada en las ventanas. Si no se cumple, el Estadio pide el desalojo.

Lo que cambió en la plataforma (`20261127191452`, `20261127191529` y
`20261127191707`):

- **El hospedaje se pide del 25/12 (noche de llegada) al 3/01 (salida)** y
  la alimentación, del 26 al 3. Antes era del 20/12 al 3/01. El dueño decidió
  recibir desde el 25 y hasta el 3, dentro del préstamo, aunque el oficio diga
  «del 26 al 31»: la checklist lleva la tarea de que el Estadio lo confirme
  por escrito. Lo validan las funciones de la base (`metropolitano_persona`,
  `metropolitano_corregir`, `metropolitano_tal_vez`) y los formularios
  (`inscripcion-metropolitano` y `metropolitano-mi-inscripcion`); las camas
  se cuentan de la noche del 25 a la del 2.
- **Esas migraciones no copian las funciones enteras**: toman su definición
  de la base (`pg_get_functiondef`) y reemplazan solo las fechas, y cada
  reemplazo tiene que encontrar su texto o la migración falla. Copiar a mano
  diez mil caracteres para cambiar cuatro fechas es la forma segura de
  cambiar algo más sin querer.
- **El tope de camas quedó en 370** y el parqueo en **165 espacios**
  (todavía apagado y sin precio: lo decide la administración).
- **Las condiciones del hospedaje pasaron a la versión 2**
  (`js/metropolitano-hospedaje.js`): el gafete visible siempre y nada colgado
  en las ventanas ni cosas personales en las zonas comunes. La base anota la
  versión aceptada; las inscripciones viejas conservan la suya.
- En la checklist: «Contrato o convenio con el Estadio», el parqueo y las
  camas, marcados; lo que dice el oficio, en la nota de cada tarea que toca; y
  tareas nuevas: confirmar el albergue del 25 al 3 y el horario del 30/12 (el
  blitz y la clausura pasan de las 19:00), las carrileras, las colchonetas
  que faltan y el staff del puesto Hilton.

#### Cómo llega quien viene de afuera (y no hay transporte)

El 27/11/2026 el dueño preguntó si el formulario dejaba poner transporte
terrestre además del vuelo, y aclaró que **no hay servicio de transporte del
aeropuerto**. Antes había un solo campo, «Vuelo o medio de llegada», con el
ejemplo de un vuelo, y la casilla «Necesita transporte del aeropuerto al
Estadio Nacional»; y a un GM, IM o WGM de afuera la base le exigía la foto del
**tiquete aéreo**: uno que viniera en bus desde Nicaragua o Panamá no podía
inscribirse (`20261128003711_metropolitano_medio_de_llegada.sql`).

- **«¿Cómo llega?»**: en avión, en bus internacional, en carro o de otra forma
  (`viaje.medio`, la lista en `MetropolitanoReglas.MEDIOS`). Lo de al lado
  cambia con el medio: aerolínea, vuelo y hora; empresa de bus y hora de
  llegada; o la placa (sigue en `viaje.vuelo`).
- **El tiquete (de avión o de bus)** se pide a los titulados de afuera solo si
  llegan en avión o en bus; en carro, no. Lo exige igual la base.
- **No se ofrece transporte en ningún lado** (lo pidió el dueño el
  28/11/2026): la casilla salió del formulario y de la corrección, y tampoco
  se menciona que no lo hay (ni en el formulario ni en la checklist, donde se
  quitó de los detalles de las tareas); la base guarda `traslado` siempre en
  `false`. La logística lista las **llegadas de
  otro país** con cómo llega cada quien, en lugar de los «traslados del
  aeropuerto».
- En la checklist, «Traslados del aeropuerto» quedó archivada con su porqué, y
  «Llegadas de afuera» ahora dice cuándo y cómo llega cada quien.

`verificar-metropolitano.js` mira que en carro se pida la placa y no el
tiquete, que en bus se pida la empresa y el tiquete, que no haya casilla de
transporte (ni al corregir) y lo que se manda; se rompió a propósito (el
tiquete siempre) y saltó.

#### El parqueo por día, con dos placas y la entrada anotada

Pedido del dueño (27/11/2026): «permitir poder agregar al menos 2 placas de
vehículo en caso de ir con un carro diferente, pero que cuando se ingrese con
una en el sistema salga que ya ingresó ese cupo»; «el precio por vehículo es
de 1500 colones por día, aplica para moto y carro»; «que indique qué días
exactamente ocupa el espacio y así le queda apartado ese día, la cantidad de
espacios es por día». Cambia lo de «El parqueo», arriba
(`20261128033739_metropolitano_parqueo_por_dia.sql`):

- **El precio es en colones por día** (`metropolitano_parqueo.precio_crc_dia`,
  ₡1 500, carro o moto). Lo demás se cuenta en dólares, así que lo de una
  persona es `round(días × colones / 460, 2)`: `R.parqueoUsd()` en la página e
  `interno.metropolitano_parqueo_usd()` en la base, la misma cuenta. Al pagar
  en colones puede quedar un colón o dos de diferencia por el redondeo a
  céntimos; `precio_usd` queda sin uso.
- **Se marcan los días** (`parqueo_dias`), de los del torneo: del 26 al 30 de
  diciembre (`R.DIAS_PARQUEO` y `interno.metropolitano_parqueo_dias()`, la
  misma lista). **Los espacios son por día**: cada día se llena por su lado,
  con las inscripciones activas con el pago verificado que lo apartaron
  (`interno.metropolitano_parqueo_por_dia()`). Un día lleno sale bloqueado y
  dice «(lleno)»; con 20 o menos, «(quedan N)». La base vuelve a contar día
  por día con la fila del parqueo bloqueada, y los espacios que configura
  administración no pueden bajar del día más lleno. Administración ve cuántos
  hay apartados cada día en «🚗 Parqueo».
- **Dos placas** (`placa` y `placa2`, opcional, `R.MAX_PLACAS`): un mismo
  espacio por día, entra un vehículo a la vez. Ninguna placa puede estar en dos
  inscripciones activas en ninguna de las dos columnas: un índice único por
  columna y el cruce lo revisan inscribir y corregir con la fila del parqueo
  bloqueada. Al corregir se cambian las placas, no los días (cambiarían el
  precio).
- **La entrada al parqueo** se anota en `metropolitano-acreditacion.html`: la
  tarjeta de quien tiene parqueo dice sus placas y sus días (con «hoy») y,
  si hoy lo apartó, un botón «Entra con la placa …» por placa. Lo decide la
  base (`metropolitano_parqueo_entrada`), que guarda una fila por inscripción
  y día en `metropolitano_parqueo_entradas` (la clave primaria es la que
  impide dos entradas el mismo día): la primera placa entra; la misma placa
  otra vez es el mismo vehículo que vuelve; **la otra placa recibe «Ya ingresó
  ese cupo hoy, con la placa …»** y no se anota. Si en la búsqueda se escribió
  la otra placa, la tarjeta ya lo dice en rojo; si otro celular de la entrada
  lo dejó pasar y este no se había enterado, la base contesta igual y sale un
  aviso que hay que cerrar. Con el pago sin verificar o en un día que no
  apartó, no entra.
- El correo de confirmación dice las placas y los días; la lista de placas
  para la entrada trae una fila por placa, con cuál comparte el espacio y sus
  días. La política de privacidad dice que se guardan las dos placas, los días
  y a qué hora entra.
- **La migración va ANTES del merge**: `metropolitano-correo` se despliega sola
  al entrar a `main` y pide `placa2` y `parqueo_dias`; sin las columnas, los
  correos de confirmación fallarían.

En el mismo cambio, **«Condición y accesibilidad» pasó al principio del paso
1** (justo después de «¿De dónde viene?»): lo pidió el dueño, para que quien
la necesita la diga antes de todo lo demás.

`verificar-metropolitano.js` prueba los días (el lleno bloqueado, lo que
queda), las dos placas, el precio por día, lo que se manda, el resumen, el
correo, corregir, la lista y el estado de administración y la entrada (entra,
la otra placa «ya ingresó ese cupo», el aviso de la base, el día no
apartado). La migración se probó en la base dentro de una transacción
deshecha: con un espacio por día, el 27 y el 28 se llenaron y los demás no;
la primera placa entró, la misma volvió a entrar y la otra recibió «Ya ingresó
ese cupo hoy». Se rompió a propósito el bloqueo del día lleno, y saltó.

#### El control de acceso vehicular

Pedido del dueño (29/11/2026), desde los inscritos del Metropolitano: «crear
otra página para control de acceso vehicular, que se pueda ver rápidamente
quiénes tienen derecho a ingresar y seleccionar para saber que no ingresa 2
veces». En la acreditación ya se podía anotar la entrada al parqueo, pero
buscando a una persona a la vez: en el portón hace falta la LISTA del día.

- `metropolitano-parqueo.html` (`js/metropolitano-parqueo.js`), para
  administración y el equipo organizador (`interno.metropolitano_en_equipo()`,
  como la guarda de dispositivos; pedido del dueño del mismo 29/11: «que
  también la pueda usar el equipo organizador»). La migración
  `metropolitano_parqueo_equipo` abrió al equipo la lectura de
  `metropolitano_parqueo_entradas` y `metropolitano_parqueo_entrada`, y le da
  la lista con `metropolitano_parqueo_lista`: el equipo no lee las
  inscripciones, así que la función devuelve solo lo del portón (nombre,
  código, rol, delegación, placas, días y si el pago está verificado, sí o
  no; ni el estado del pago ni el monto). Quién entra a la página lo dice esa
  función (42501 → el candado), no `is_admin`. Elegir OTRO día al anotar
  (`p_dia`, para probar) sigue siendo solo de administración: el equipo anota
  siempre hoy. Cuelga de la organización (las migas y el enlace de
  `metropolitano-organizacion.html`), no de los inscritos, que el equipo no
  abre.
- **Tiene derecho** quien apartó ese día y tiene el pago verificado: la misma
  regla de la base. La pantalla solo la pinta; quien decide al anotar es la
  base.
- La lista del día elegido va ordenada por placa, con «Faltan» (por defecto),
  «Ya entraron» y «Todos». «Entra» va por placa (dos placas, un espacio): la
  base no anota dos veces el mismo espacio el mismo día (la clave primaria) y,
  si ya entró con la otra placa, contesta «ya ingresó ese cupo».
- Lo que se busca y NO tiene derecho (pago por revisar, otro día, placa sin
  parqueo) sale arriba y en rojo, con el motivo escrito: que no se le pase al
  portón.
- La base anota siempre en el día de hoy (hora de Costa Rica): los otros días
  se miran, sin botones.
- Los inscritos llevan a esta página y a la guarda de dispositivos.

Verificador: `verificar-metropolitano-parqueo.js` (con el reloj de la página
puesto el 27/12/2026).

#### El portón: la placa y sí o no

Pedido del dueño (18/12/2026): «una página para que el encargado del portón
pueda solo escribir la placa y que le diga si tiene acceso o no, que sea algo
rápido y eficiente». La lista del acceso vehicular sirve para ver y buscar,
pero con cifras, días y filtros: con un carro esperando, eso estorba.
`metropolitano-porton.html` (`js/metropolitano-porton.js`) hace una sola
pregunta. Sin migración: usa las mismas funciones de la lista.

- **Contesta sola**: con la placa completa, la pantalla se pone verde («SÍ
  TIENE ACCESO») o roja («NO TIENE ACCESO», con el motivo), sin tocar nada. La
  lista está en la memoria del celular y se pone al día cada 20 segundos, así
  que la respuesta es inmediata y sigue saliendo si el internet se cae; la
  pantalla dice entonces de qué hora es la lista.
- **Nunca dice «no» sin saber**: sin lista, lo dice; con la placa a medias
  ofrece las que coinciden; y un «no» vuelve a leer la lista, porque el pago se
  pudo verificar hace un momento. Una placa con un carácter distinto de otra
  registrada es «no», pero ofrece la parecida.
- **Contestar y anotar son dos cosas**: la tecla de revisar nunca anota.
  «Anotar que entró» es un toque aparte, lo guarda la base y deja lista la
  siguiente placa.
- **La regla es una sola** (`js/metropolitano-placa.js`), la misma de la lista
  completa; al anotar decide la base.
- **No lleva la barra de páginas del Metropolitano**, que en un celular
  empujaba la placa fuera de la pantalla; la barra sí enlaza a ella. Desde aquí
  se pasa a la lista completa, que tiene la cámara para el QR.
- **Es la página de los celulares con la tarea «Portón del parqueo»** (antes,
  la lista): esa tarea puede abrir las dos (`TAMBIEN` en
  `js/metropolitano-dispositivo.js`).
- Un día sin parqueo contesta por el próximo, lo avisa y no deja anotar: sirve
  para practicar antes del torneo.

Verificador: `verificar-metropolitano-porton.js`.

#### El portón, con usuarios y de forma horizontal

Pedido del dueño (22/12/2026), con una foto del portón en su celular: «crear
usuarios que la puedan usar oficialmente», «que la persona la vea en todo el
celular de forma horizontal aprovechando toda la pantalla», «que se pueda
descargar como app» y «si alguien llega y no tiene acceso, poder agregar la
placa y el nombre manual y el celular para ponerse en contacto y cobrarle
luego, así todo va más rápido y no se atrasa el ingreso».

- **Un usuario es una fila de `metropolitano_dispositivos` con `usuario`**, no
  una lista nueva: ya existía la cuenta con una sola tarea, con su permiso, su
  apagado en el acto y su bitácora. Lo único distinto es cómo se entra: con
  usuario y contraseña desde el celular de la persona, no con el QR (que dura
  15 minutos y obliga a tenerla al lado). Se crean en
  `metropolitano-dispositivos.html` y la contraseña se muestra **una vez**, en
  un mensaje listo para WhatsApp. No es la provisional de la bienvenida: no se
  le pide cambiarla, porque en el portón eso estorba. «Contraseña nueva» cierra
  también sus sesiones.
- **El teclado es de la página** (`inputmode="none"` en los campos): de forma
  horizontal el del celular tapa la pantalla entera y no se ve la respuesta. Un
  teclado de verdad también escribe.
- **La pantalla se gira de dos maneras**: instalada
  (`manifest-metropolitano-porton.json`: `orientation: landscape` y
  `display_override: fullscreen`) se abre ya horizontal; en el navegador, el
  botón «Pantalla completa» la pone y la gira, porque una página solo puede
  girar la pantalla estando completa. **El iPhone no deja ninguna de las dos**:
  se instala, pero la gira la persona. En vertical también funciona, con la
  respuesta en medio. Como app en pantalla completa ya no contesta que sí a
  `display-mode: standalone`: `MetroDispositivo.comoApp()` mira los dos.
- **La pantalla es clara, siempre** (23/12/2026: el dueño dijo que la primera,
  oscura, no le gustaba, y entre cuatro diseños eligió «Claro y limpio»). Fondo
  claro con el azul y el logo del Metropolitano, el campo con forma de placa y
  la respuesta en un bloque entero verde o rojo. No sigue el tema oscuro de la
  plataforma: se usa al aire libre, y bajo el sol lo oscuro no se lee. «Anotar
  que entró» no es verde: junto al bloque verde parecía parte de la respuesta.
- **«Dejar pasar y cobrarle después»** sale con cualquier «no». El nombre de
  quien está inscrito ya viene escrito. Lleva la casilla del consentimiento,
  como todo formulario con datos personales. Va a
  `metropolitano_parqueo_manual`, con el precio por día de ese momento
  (`metropolitano_parqueo.precio_crc_dia`): una placa, una vez por día (índice
  único). La base no la acepta si esa placa sí tiene el espacio libre hoy, ni
  un día sin parqueo; la pantalla deja practicar ese día y no guarda nada.
- **Las placas que no pagan** (23/12/2026: «Placas de Proveedores […] ellos no
  pagan») van en `metropolitano_parqueo_libre`: la placa y de quién es. Un
  proveedor no se inscribe, e inventarle una inscripción pagada habría
  ensuciado los inscritos, los cupos y el balance. Entran todos los días de
  parqueo; `metropolitano_parqueo_lista` las da con `libre` y con sus entradas,
  que van aparte (`metropolitano_parqueo_libre_entradas`: una por placa y por
  día), porque las otras cuelgan de una inscripción. La base no deja anotarlas
  para cobrarles. Si la placa está también en una inscripción, manda la
  inscripción. No hay pantalla para agregarlas: se agregan en la base, y las
  placas reales no van al repositorio.
- **El portón no ve los celulares de la gente**: su función
  (`metropolitano_parqueo_manual_porton`) da la placa, el nombre, el día y si
  pagó. La lista con el celular (`metropolitano_parqueo_por_cobrar`) es de
  administración, el equipo organizador y tesorería, y sale en el acceso
  vehicular y en la tesorería (`js/metropolitano-por-cobrar.js`, una copia).
  «Ya pagó» y «Quitar», solo administración y tesorería.
- **Estos cobros no entran al balance ni a lo recaudado en parqueo** de los
  inscritos, que salen de las inscripciones, ni ocupan un espacio de los cupos.

La migración es `metropolitano_porton_usuarios_y_manual`
(`20261222183434`). Se probó en la base, en una transacción que se deshizo e
impersonando: el usuario del portón anota y no ve los celulares, no quita ni
marca pagos y no lee la tabla; con la sesión cerrada, un alumno o sin cuenta,
42501; la misma placa dos veces el mismo día queda una vez.

Verificadores: `verificar-metropolitano-porton.js` (la pantalla en 740×320 y
844×390), `verificar-metropolitano-parqueo.js` (por cobrar) y
`verificar-metropolitano-dispositivos.js` (los usuarios).

#### El portón: entrar con un código QR

Pedido del dueño (26/12/2026), desde «Más» del portón: «crear usuario con QR
para esto». Los usuarios del portón entraban solo con usuario y contraseña.

- **Es el mismo código de los celulares**: 15 minutos, una sola vez, y en la
  base solo su sha256. `metropolitano_dispositivo_codigo` y el canje nunca
  miraron si la cuenta tiene `usuario`, así que no hubo migración ni cambio en
  la Edge Function. No es un QR fijo para imprimir: quien le tomara una foto
  entraría como esa persona.
- **Sale solo al crear el usuario**, en el mismo cuadro de la contraseña, y
  después con «Entrar con QR» en su tarjeta. Si el código no sale, la
  contraseña se muestra igual: es lo que no se puede volver a ver.
- **La contraseña sigue haciendo falta** para quien no está al lado y en el
  iPhone, donde la app instalada no comparte la sesión con Safari.
- **Entrar con otro QR cierra la sesión del celular anterior** (lo hace el
  canje): un usuario, un celular. El cuadro lo dice.
- `metropolitano-dispositivo.html` saluda a la persona por su nombre y la lleva
  al portón, sin los pasos de instalar «Celular Metropolitano» y fijarlo, que
  son de los celulares de la organización.

Verificador: `verificar-metropolitano-dispositivos.js`.

#### El portón, sin internet

Pedido del dueño (24/12/2026): «en el dispositivo de las personas encargadas
del portón, que se puedan descargar los datos para que lo pueda usar sin
internet». Antes, sin señal seguía contestando solo mientras la página no se
cerrara, y no se podía anotar nada. Ahora (`js/metropolitano-porton-sin-red.js`):

- **Se descarga sola** al abrirla con internet: la página entera en
  `ajedrez-integral-sin-red` (todo o nada, para no mezclar versiones) y la
  lista en `localStorage`, que se renueva con cada lectura. Arriba dice «✓ sirve
  sin internet»; en «Más» está cuántas placas hay, de qué hora, y «Descargar
  los datos ahora».
- **Abre sin esperar a la sesión.** El token dura una hora: sin señal y ya
  vencido, `getSession()` tarda medio minuto y contesta «sin sesión», y la
  página mandaba al login, que sin internet no sirve. Si la sesión guardada
  sigue ahí, se abre con lo descargado. Quien nunca entró, o cerró la sesión,
  sí necesita internet: por eso «Más» pide no cerrarla.
- **Lo que se anota sin señal queda en una cola del celular** y se manda solo,
  en orden, al volver. Con mala señal tampoco se espera: a los 6 segundos pasa
  a la cola y sigue la fila. Cuenta de una vez: la otra placa de ese espacio ya
  sale en rojo. Repetir un envío no repite nada (claves únicas).
- **Con la hora en que pasó**: las dos funciones que anotan aceptan `p_entro`
  (migración `metropolitano_porton_sin_internet`). Sin eso, una entrada de las 7
  enviada a las 11 quedaba de las 11, y una de anoche, en otro día. La base no
  acepta una hora del futuro ni de hace más de 7 días.
- **Dos celulares sin señal no se ven entre sí**: podrían dejar pasar las dos
  placas de un mismo espacio. Al enviarse, la base rechaza la segunda y el
  portón lo dice («1 por revisar en «Más»», con el motivo) hasta que alguien
  toque «Ya lo vi». Un carro por cobrar al que le verificaron el pago mientras
  tanto no queda debiendo: se anota su entrada.
- **Qué queda en el aparato**: la placa, el nombre, la delegación, los días y si
  pagó; no el número de inscripción, el sexo ni los celulares. El celular de un
  carro por cobrar está solo hasta que se envía. La lista se borra al cerrar la
  sesión, si la base dice que esa cuenta ya no puede, con otra cuenta y al pasar
  el último día de parqueo. Un celular apagado por la organización **mientras no
  tiene señal** sigue contestando con lo descargado hasta que se conecte.

Verificador: `verificar-metropolitano-porton.js` (con el service worker de
verdad, sin red y con el token vencido).

#### El albergue, habitación por habitación

Pedido del dueño (2/12/2026), desde los inscritos: «agrega una página
adicional donde se vaya asignando un espacio para las personas, y que yo pueda
modificar manualmente; no se le dice a nadie a dónde va sino hasta que yo le
dé confirmar, pero sí me interesa ir viendo gráficamente cómo se puede ir
llenando el albergue». Antes había preguntado por los planos del albergue: el
mapa sale de ahí.

- **De dónde salen las habitaciones.** El albergue es el hotel deportivo del
  3.er y 4.º piso de la gradería este. El Estadio dio un Excel
  («Habitaciones Albergue Estadio Nacional») con las camas de cada número:
  301–308 de 4 individuales, 309, 310, 321 y 322 con una king, el resto del
  3.er piso con dos matrimoniales (la 312 y la 313 no se prestan),
  y en el 4.º 22 habitaciones de 6 individuales y seis de 12 (401, 408, 409,
  420, 421 y 428): 276 personas en 56 habitaciones. El área (1800 m² y
  1513 m²; 20–22, 25, 50, 24 y 44–52 m² por tipo) sale de unas láminas de
  2010 con los planos, que se encontraron en Flickr (todos los derechos
  reservados: no se copian, se usaron para medir). **Los números no salen en
  los planos**: el orden se dedujo cruzando el Excel con las láminas (de
  norte a sur, 8 dormitorios de atletas, 2 suites, 10 VIP, 2 suites y 8 VIP,
  igual que la secuencia del Excel). Al principio los ascensores iban al
  centro del arco, por suposición (los agregaron después de 2010).
- **Lo que se vio en el sitio (8/12/2026).** El dueño filmó y fotografió los
  dos pisos y el lobby. Los ascensores son dos, frente a frente, con un paso
  entre ellos que lleva al pasillo; al salir **no hay ninguna habitación de
  frente** (en el 3.er piso, una puerta de servicio sin número). En el 3.er
  piso, a la izquierda queda la **311** y a la derecha la **312**; en el 4.º,
  la primera puerta a la derecha es la **410** y siguen 411, 412… Saliendo de
  cara a la fachada, la derecha es el sur: el orden de norte a sur del Excel
  se confirma. **Frente a la 414 y la 415**, del lado de la gradería, están
  las puertas de la **salida de emergencia por las gradas**. El mapa pone el
  paso de los ascensores entre la 311 y la 312 y entre la 409 y la 410
  (`VESTIBULO` en `js/metropolitano-albergue.js`), y la salida frente a la 414
  y la 415 (`SALIDA`). **En el 3.er piso la salida no se dibuja** hasta que se
  vea dónde queda: no se pone por analogía. Los números de las habitaciones
  no cambiaron, así que la base no se tocó.
- **Las camas de abajo y de arriba** (8/12/2026). Con las fotos de las
  habitaciones se vio que todas las camas «individuales» (las de 4, 6 y 12)
  son camarotes: la mitad de las camas están arriba. Pedido del dueño: «arma
  lo de las camas de arriba y abajo». Cada persona asignada a una habitación
  con camarotes lleva su cama (`metropolitano_albergue.cama`: abajo, arriba o
  sin decidir; migración `20261208155004_metropolitano_albergue_camas`). Las
  de abajo son la mitad de la capacidad redondeada hacia arriba y las de
  arriba hacia abajo; se cuentan **noche por noche**, como el cupo, y la base
  no deja poner a alguien de un lado que ya está lleno alguna de sus noches
  (`metropolitano_albergue_cama`, con la habitación bloqueada). Mover a
  alguien de habitación le borra la cama. Tienen camarotes las habitaciones
  cuyas camas dicen «individuales»; las matrimoniales, la king y las
  colchonetas, no. En la habitación abierta se ve cuántas camas de cada lado
  hay ocupadas esa noche, y junto a los niños menores de 12 años y las
  personas de 60 o más sale «Le conviene la de abajo»: es una sugerencia
  (`EDAD_ABAJO` en `js/metropolitano-albergue.js`), quien asigna decide. Si
  después se baja la capacidad y ya no caben de un lado, lo avisa. La cama
  **no se le dice a nadie**: «Mi inscripción» sigue diciendo solo la
  habitación. Las fotos mostraron también que las «2 matrimoniales» parecen
  camas sencillas (lo realista son 2 personas) y que varias habitaciones de 6
  y 12 tenían los colchones sin acomodar.
- **La propuesta automática** (8/12/2026). Pedido del dueño: «que se le dé
  prioridad a las familias y a las personas de no compartir […] le damos una
  habitación aunque sea grande pero primero que esté sola […] Una vez que
  estén llenas es donde ahí empezamos a hacer que compartan. Siempre
  manteniendo algún tipo de equidad», y las de 2 camas para los titulados,
  «porque ellos van a ir completamente solos». El botón «Proponer
  asignación» arma una propuesta (`js/metropolitano-albergue-propuesta.js`,
  sin pantalla, para poder probarla sola) con estas reglas, en orden: quien
  ya tiene a alguien de su inscripción asignado va con esa persona; los
  titulados que vienen solos, una de 2 camas vacía para cada uno; las king,
  solo para parejas (primero un titulado con su acompañante, después esposos
  o novios); cada inscripción que queda, **su propia habitación mientras
  haya vacías**, la más pequeña en la que caben, los grupos más grandes
  primero; y ya sin vacías, comparten: solo mujeres con solo mujeres, solo
  hombres con solo hombres, mixto con mixto, de preferencia la misma
  composición (dos mujeres con dos mujeres: la equidad que pidió) y la misma
  delegación, y donde sobre menos espacio. Quien pidió «compartida» comparte
  primero; quien pidió «individual», de último. Lo que no cabe en
  habitaciones va a las colchonetas con las mismas reglas, y lo que tampoco,
  sale «sin lugar». **Un menor de edad nunca comparte con adultos de otra
  inscripción** (solo con otros menores del mismo sexo y la misma
  delegación). El cupo se cuenta noche por noche y **lo ya asignado no se
  toca**. Las recomendaciones que el dueño aprobó: deducir el sexo y poder
  corregirlo, los menores nunca con adultos ajenos, «compartida» comparte
  primero, juntar por delegación al compartir y las king para parejas.
  **El sexo de los acompañantes** no lo pide la inscripción: se deduce del
  parentesco («madre» → mujer, «papá» → hombre) y se corrige a mano en «Por
  asignar» (`metropolitano_albergue_sexo`, `metropolitano_albergue_sexo_poner`;
  migración `20261208173605_metropolitano_albergue_propuesta`); sin dato,
  cuenta como grupo mixto y la propuesta lo avisa. La propuesta se ve por
  habitación, con el porqué de cada lugar, y se vuelve a armar sola si cambia
  algo mientras está a la vista. **Aplicarla** pregunta antes y manda todo en
  una llamada (`metropolitano_albergue_asignar_varios`): la base asigna una
  por una con `metropolitano_albergue_asignar` (el mismo cupo y el mismo
  bloqueo) y, si una falla o alguien ya tiene habitación, no asigna a nadie.
  Lo aplicado queda **sin confirmar**: el dueño lo revisa y confirma como
  siempre.
- **Las habitaciones que comparten baño** (9/12/2026). Pedido del dueño:
  «marcar las habitaciones que comparten baño para tener una mejor guía de
  cómo acomodar a la gente». Son pares: 301-302, 303-304, 305-306 y 307-308, y
  en el 4.º piso las de 6 camas de dos en dos (402-403 … 426-427, sin las de
  12). Sale del Excel del Estadio, que cuenta a las personas por par, y de la
  lámina 9 de los planos de 2010 (un bloque de baño entre dos habitaciones);
  **no se ha visto en el sitio**: si se ve otra cosa, se corrige la columna
  `bano` de `metropolitano_albergue_cuartos` (ver abajo; al principio era la
  lista `BANO_COMPARTIDO` en `js/metropolitano-albergue.js`). El mapa pone una línea
  azul por fuera sobre cada par; si esa noche las dos habitaciones tienen gente
  y entre las dos hay hombres y mujeres, la línea va **roja, punteada y con ⚠**
  (una familia sola en su habitación, con la de al lado vacía, no cuenta). Lo
  dice también el `aria-label` de la habitación, la habitación abierta («⚠
  Comparte baño con la 302: 1 persona esa noche (hombres)…») y la lista para
  elegir habitación («baño con la 302 (hombres)»). Es una guía: la base no lo
  impide; la propuesta automática sí lo toma en cuenta (abajo). Las listas
  para elegir llevan `max-w-full`: con el texto más largo se salían del ancho
  del celular.
- **Habitaciones reservadas para la organización** (8/12/2026). Pedido del
  dueño: «agregarme a mí a la habitación 321 y 322. Oscar Angulo Cubero,
  Organizador del evento». El albergue solo asigna a personas inscritas con
  hospedaje, y el organizador no está inscrito: en vez de inventarle una
  inscripción, la habitación queda **reservada a su nombre**
  (`metropolitano_albergue_cuartos.reservada_para`; migración
  `20261208174844_metropolitano_albergue_reservadas`, que deja reservadas la
  321 y la 322). Una reservada no se le asigna a nadie (lo frena
  `metropolitano_albergue_asignar`), no cuenta en las camas para los
  participantes, la propuesta no la usa y el mapa la pinta «reservada». Se
  reserva o se quita la reserva desde la habitación abierta
  (`metropolitano_albergue_reservar`); no se reserva una habitación con
  gente asignada.
- **El baño compartido, en la base y en la propuesta** (10/12/2026). El
  dueño confirmó los pares con el Excel del Estadio (la columna «Cantidad de
  personas» combinada de a dos: «Acá se ve cuáles comparten baño»). Desde la
  migración `20261210054227_metropolitano_albergue_banos` el dato vive en
  `metropolitano_albergue_cuartos.bano` (las que tienen el mismo valor lo
  comparten; sin valor, baño propio), y de ahí lo leen el mapa y la
  propuesta: una sola copia. La propuesta automática trata el baño como si
  fuera la misma habitación para decidir quién puede ir con quién (mismo
  grupo de sexo, los menores nunca con adultos ajenos), aunque el cupo sigue
  siendo de cada habitación; para dar habitación propia prefiere la que tiene
  vacía la del baño de al lado, y si la única libre comparte baño con alguien
  incompatible, el grupo queda sin lugar antes que juntarlos. El porqué de
  cada lugar lo dice («· baño compartido con la 301 (MET-0301)»).
- **Las fotos de cada tipo de habitación** (10/12/2026). El dueño mandó fotos
  sacadas el 8/12 («Las fotos de cada tipo de habitación hay forma de
  ponerlas… aunque no sea la del número sino por tipo»). Van en
  `img/albergue/`, achicadas a 1280 px y **sin los datos EXIF** (las
  originales traían la ubicación GPS); en la del espejo de la king se borroneó
  el reflejo de la persona que sacó la foto. La ficha de cada habitación las
  muestra en un desplegable cerrado («Fotos de este tipo de habitación (N)»),
  elegidas por las camas (king, matrimoniales o camarotes) y con el baño que
  le toca: baño propio con tina para las de dos camas, baños con cubículos
  para las de camarotes. Dice que son de referencia, no de esa habitación, y
  en las de camarotes que **todavía no se sabe cuáles fotos son de 4, de 6 o
  de 12 camas**: no se adivina. Los espacios de colchonetas no traen fotos.
- **El oficio del INS Estadio habla de 370 personas** (con 159 colchonetas):
  más que las 276 camas de las habitaciones; el resto duerme en colchonetas en
  otros espacios del Estadio. **Cuáles espacios y para cuántas personas no lo
  dice el oficio, así que no se inventa** (pedido del dueño del mismo 2/12:
  «agrega también las colchonetas fuera de las habitaciones»): administración
  crea cada espacio con su nombre y su capacidad («Salón de prensa, 40») en
  «Colchonetas fuera de las habitaciones», y se asigna como una habitación
  (migración `20261202191737_metropolitano_albergue_colchonetas`). Es una fila
  más de `metropolitano_albergue_cuartos` con `tipo = 'colchonetas'`, número
  C1, C2… (lo pone `metropolitano_albergue_espacio_crear`, bajo un candado),
  su nombre (único) y sin piso, hasta 400 personas: así le sirven sin cambios
  el cupo noche por noche, la confirmación y «Mi inscripción» («colchoneta en
  «Salón de prensa»»). Vacío, se quita (`metropolitano_albergue_espacio_quitar`;
  las habitaciones no se borran). La cifra «Faltan lugares» cuenta las
  personas de la noche más llena que no caben ni en las habitaciones ni en las
  colchonetas.
- **Las tablas** (`20261202185201_metropolitano_albergue`):
  `metropolitano_albergue_cuartos` (el catálogo, con la capacidad que se
  puede cambiar: dos matrimoniales pueden ser 2 o 4 personas) y
  `metropolitano_albergue` (una fila por persona: la inscripción, `persona`
  —0 quien se inscribió, 1, 2… sus acompañantes en el orden de
  `acompanantes_detalle`— y la habitación para toda su estadía). Las dos sin
  políticas: **nadie las lee fuera de administración**. Todo pasa por
  funciones `SECURITY DEFINER` que piden `soy_admin()`.
- **Quién duerme ahí** (`interno.metropolitano_albergue_estadias()`): las
  inscripciones activas con hospedaje y sus acompañantes, y los titulados
  invitados que se hospedan (con sus fechas de viaje), recortado del 25/12 al
  3/01. **A diferencia del cupo** (`interno.metropolitano_noches()`, que solo
  cuenta pagos verificados), entran también los pagos por revisar: el dueño
  quiere ver cómo se llena desde ya. Las anuladas y los pagos rechazados, no.
- **El cupo de cada habitación se cuenta noche por noche**, como el del
  hospedaje: dos personas que no coinciden ninguna noche usan la misma cama.
  `metropolitano_albergue_asignar` bloquea la fila de la habitación y no deja
  asignar si alguna noche ya está llena (dice cuál). Si alguien cambia sus
  fechas después, la base no lo frena: la página pinta la habitación en
  «Sobrecupo». La capacidad no se puede bajar por debajo de lo asignado, ni
  dejar de prestar una habitación con gente.
- **Confirmar es decírselo.** Solo lo confirmado le llega a la persona:
  `metropolitano_mi_inscripcion` devuelve en cada persona su `albergue`
  (habitación y piso, suya y de sus acompañantes) con `confirmada_en` puesto,
  y «Mi inscripción» lo muestra. **Mover a alguien le quita la confirmación**
  (lo confirmado es lo que ya se le dijo): la página avisa antes. La migración
  no copia `metropolitano_mi_inscripcion` entera: toma su definición de la
  base y reemplaza solo el pedazo, que tiene que aparecer una vez, como las
  del oficio del INS Estadio.
- **La página** (`metropolitano-albergue.html`, `js/metropolitano-albergue.js`,
  solo administración, enlazada desde los inscritos): las cifras (camas,
  personas, por asignar, asignadas, sin confirmar, camas que faltan), el
  mapa de los dos pisos para una noche (al abrir, la de más gente), cada
  habitación con su cuenta escrita («2/2 ✓») además del color, M/H/X si esa
  noche hay solo mujeres, solo hombres o mixta, y su `aria-label` completo;
  las habitaciones son botones del SVG (Tab, Enter). Al abrir una: quién
  está, confirmar o sacar a cada quien, la capacidad, y «Asignar aquí» con
  solo quienes caben todas sus noches. «Por asignar» busca por nombre,
  código o delegación y filtra por sexo; asigna junto a quien viene en la
  misma inscripción (una llamada por persona), y las habitaciones llenas
  alguna noche no se pueden elegir. «Asignadas» deja mover y confirmar; las
  asignaciones que quedaron sueltas (alguien anuló o quitó el hospedaje)
  salen arriba, en rojo, para liberarlas.
- No reparte permisos, accesos ni dinero: no va a la bitácora de auditoría.

Verificador: `verificar-metropolitano-albergue.js` (y la habitación
confirmada en «Mi inscripción», en `verificar-metropolitano.js`).

#### Quién duerme en cada habitación y quién queda a cargo

Pedido del dueño (16/12/2026), con una captura de la fila de una persona y otra
del mapa: «que acá se vea qué habitación tiene y en la otra que se vea la
lista de los que están en cada habitación, la persona encargada con una foto».

- **La habitación en la fila.** En la habitación abierta, cada fila lleva un
  rótulo «🛏️ Habitación 310 · 3.er piso» (o «Colchoneta: <espacio>») junto al
  nombre. En «Asignadas» no hace falta: el número ya va grande a la izquierda.
- **Debajo del mapa de cada piso**, una tarjeta por habitación con gente la
  noche elegida (y las reservadas, con para quién): el encargado con su foto,
  la lista de los demás (rol, edad y cama) y un botón para abrirla. Las
  tarjetas usan `data-ocupantes-cuarto`, no `data-cuarto`: ese lo cuentan las
  pruebas del mapa (58 habitaciones).
- **El encargado lo calcula la pantalla, no se guarda** (`encargadoDe` en
  `js/metropolitano-albergue.js`): primero los adultos (sin fecha de
  nacimiento cuenta como adulto); entre ellos entrenador, delegado, árbitro,
  quien se inscribió como acompañante, los acompañantes de otra inscripción y
  por último los jugadores; a igual rol, el que tiene foto y luego el de más
  edad. Si solo hay menores, el mayor de ellos. Cambia con la noche, porque
  cambia quién duerme. Dice por qué quedó a cargo.
- **Elegirlo a mano** (pedido del mismo día: «que se pueda elegir el encargado
  a mano»). En la habitación abierta, «Elegir el encargado» trae a todos los
  asignados ahí y «Automático (por la regla)». Se guarda en la habitación
  (`metropolitano_albergue_cuartos.encargado_inscripcion` y
  `encargado_persona`, con `metropolitano_albergue_encargado_poner`, que solo
  deja elegir a alguien asignado a esa habitación; migración
  `20261217010850_metropolitano_albergue_encargado`). `_ver` no cambió: ya devolvía la fila
  entera. El elegido manda sobre la regla las noches que duerme ahí («elegida
  a mano»); las demás noches manda la regla y lo dice («esa noche, porque X
  (elegido a mano) no duerme ahí»). Si sale o lo mueven de habitación, no se
  borra en la base: la página lo ignora y avisa que manda la regla.
- **La foto** es la de la inscripción (la del gafete), que solo tiene quien se
  inscribió (persona 0), nunca sus acompañantes. Se pide `id,foto` de
  `metropolitano_inscripciones` (de cien en cien, solo de quienes tienen
  habitación) y un enlace firmado de una hora del bucket privado
  `metropolitano-2026` (`createSignedUrls`); no detiene la página y, sin foto,
  sale la inicial (texto #1a1a1a sobre #e5e7eb).

#### Buscar una persona y ver su habitación

Pedido del dueño (25/12/2026): «poder buscar una persona y saber cuál
habitación está». El «Buscar» que había solo filtraba «Por asignar», o sea a
quienes justamente no tienen habitación.

- Arriba de la página del albergue, «¿En qué habitación está?»: por nombre,
  código, delegación o a quién acompaña, sin tildes y con las palabras en
  cualquier orden (`coincide()` en `js/metropolitano-albergue.js`, la misma
  que usa ahora «Por asignar»). Salen hasta 20, con la habitación en grande, las
  fechas, la cama y si está confirmada.
- «Abrir la habitación» pasa a la primera noche de esa persona si no duerme
  ahí la noche que se está mirando. A quien no tiene, «Asignarle habitación»
  lleva a su fila en «Por asignar».

#### Los invitados especiales y la lista para limpieza

Pedido del dueño (16/12/2026): «poder también marcar si son invitados
especiales, a ellos nosotros les pondremos toda la ropa de cama entonces para
que las de limpieza sepan cuáles darles más prioridad».

- **La marca** vive en `metropolitano_albergue_especial` (una fila por
  persona, inscripción y `persona`, como `metropolitano_albergue_sexo`; aparte
  de `metropolitano_albergue` porque se marca aunque no tenga habitación). Sin
  políticas: la escribe `metropolitano_albergue_especial_poner` (solo
  administración) y `metropolitano_albergue_ver` devuelve `especial`
  (migración `20261216220957_metropolitano_albergue_especiales`). No reparte permisos ni
  dinero: no va en la auditoría.
- **GM, IM y WGM lo son siempre**, por su título, sin casilla: las
  condiciones del hospedaje ya les dan ropa de cama. No se guardan en la tabla.
  Al principio contaba cualquier título, y la 329 salía con «★ Ropa de cama: 2»
  por un FM y un CM; el dueño (17/12/2026): «los invitados son solo los IM, GM,
  WGM». CM, FM y los demás títulos llevan la casilla como cualquiera
  (`TITULOS_INVITADOS` en `js/metropolitano-albergue.js`).
- Cada fila (por asignar, asignadas y la habitación abierta) lleva la casilla
  «★ Invitado especial (ropa de cama)». El mapa pone una ★ dentro de la
  habitación que esa noche tiene uno (y lo dice el `aria-label`), y la
  tarjeta de ocupantes, «★ Ropa de cama: N».
- **«Para limpieza»**, debajo del mapa: la noche elegida, primero las
  habitaciones con invitados especiales (cuántos juegos de ropa de cama y para
  quién) y después las demás con gente, con cuántas personas llegan esa noche
  (lo que hay que dejar listo antes de que entren). Solo se nombran los
  especiales.

#### «Piden hospedaje» dice la habitación que ya tiene

Pedido del dueño (17/12/2026): «que al agregarles habitación les salga acá
también para saber que ya fue asignado».

- La ficha «Piden hospedaje» de `metropolitano-inscritos.html` lleva, debajo
  de las fechas, la habitación de cada persona de la inscripción («Quien se
  inscribió: Habitación 315 · ✓ confirmada», «Luis: sin habitación
  todavía»), o una sola línea si todos están en la misma y en el mismo estado.
  Escrito, no solo con color.
- La lee `metropolitano_albergue_ver` (la misma de los gafetes,
  `leerHabitaciones`) **cada vez que se abre la lista**: la habitación se
  asigna en otra página y la lista no se queda con lo de cuando cargó. Sin
  permiso o sin red, solo salen las fechas.

#### Las cifras del hospedaje cuentan personas y se ponen al día solas

Pedido del dueño (17/12/2026): «irme actualizando esto» (las fichas «Piden
hospedaje» y «En espera del hospedaje») y «darme vista, si voy a agregar a una
persona, si trae acompañantes».

- **Una inscripción no es una cama.** Debajo del número, las dos fichas dicen
  cuántas personas son contando a los acompañantes («145 personas en total:
  110 inscritos y 35 acompañantes (de 26 inscripciones)»). La lista de «Piden
  hospedaje» pone primero a quienes traen más acompañantes y dice «👥 Trae 2
  acompañantes: Ana (madre), Luis (hermano)».
- **Las cifras se ponen al día solas cada minuto** (`refrescarCifras`), y al
  volver a la pestaña. Solo las cifras: la tabla y sus filtros no se vuelven a
  pintar, para no mover lo que se está escribiendo o mirando. No corre con la
  pestaña escondida, con una ventana abierta ni con el foco en una ficha (se
  perdería el foco). Debajo dice la hora de la última vez.
- **En el albergue, al agregar a alguien a mano** a una habitación, la lista ya
  dice «· trae 1 acompañante» o «· acompañante de Ana», y al elegirlo sale el
  recuadro con quiénes vienen en su inscripción, sus noches y si ya tienen
  habitación. Con la casilla «Asignar también aquí…» (marcada si caben todas
  sus noches, apagada si no) van juntos. En «Agregar a alguien de más» sale el
  mismo recuadro, sin casilla.
- Lo revisan `verificar-metropolitano.js` y
  `verificar-metropolitano-albergue.js`.

#### Gente de más: colchón extra o compartiendo cama

Pedido del dueño (17/12/2026): «permitirme agregar alguien más a las
habitaciones (pueden colocar colchones extra o familias de 3 en una de 2,
comparten cama)».

- **La capacidad sigue diciendo cuántas camas hay.** Quien va de más se marca
  en `metropolitano_albergue.extra`: `colchon` (un colchón extra) o
  `comparte` (comparte cama: la familia de 3 en una de 2). No cuenta contra la
  capacidad, en la base (`metropolitano_albergue_asignar` y
  `metropolitano_albergue_cuarto` saltan los extras) ni en la página
  (`ocupadasLaNoche` cuenta solo camas). No se subió la capacidad para esto
  porque la capacidad también reparte los camarotes (abajo y arriba) y las
  camas del total.
- Lo escribe `metropolitano_albergue_asignar_extra` (solo administración, solo
  en habitaciones: en un espacio con colchonetas se sube la capacidad). Tope:
  6 de más la misma noche en una habitación, para que un error de dedo no meta
  a 40. Asignar a alguien de la manera normal lo pasa a una cama (`extra`
  null); un extra no elige cama de camarote (migración
  `20261217143937_metropolitano_albergue_extra`).
- En la habitación abierta, «Agregar a alguien de más» ofrece a todas las
  personas sin habitación, primero (con ★) las de las inscripciones que ya
  están ahí, la familia. La fila dice «De más: comparte cama» y trae el
  selector para cambiar a colchón o pasarla a una cama.
- Se ve escrito en todas partes: «2 de 2 + 1 de más» en la habitación y en la
  tarjeta de ocupantes, «2/2+1» en el mapa (y el `aria-label` lo dice), y la
  lista para limpieza dice cuántos colchones extra preparar. «Faltan lugares»
  ya no cuenta a quien está de más. La propuesta automática tampoco los cuenta
  como camas ocupadas.

#### El QR del gafete dice en qué habitación duerme

Pedido del dueño (16/12/2026): «y que sus gafetes, en el QR se le indique qué
habitación están también».

- `qrDe` (`js/metropolitano-gafete.js`) agrega `&h=310` (o `&h=C1`, un
  espacio de colchonetas) si la fila trae `habitacion`. La pone la lista de
  inscritos al armar el gafete o la hoja de gafetes, con
  `metropolitano_albergue_ver` (solo administración; sin permiso, los gafetes
  salen sin habitación) y **solo si la habitación está confirmada**: lo que no
  se le ha dicho a la persona no se imprime. Es la de quien se inscribió
  (persona 0), que es de quien es el gafete.
- La página del torneo (`js/metropolitano-mi-ronda.js`) la enseña al abrir el
  QR: arriba de su ronda (`#mi-ronda=…&h=`), en la ventanita del parqueo
  (`#parqueo=…&h=`) y, para quien no juega ni tiene parqueo, en su propia
  ventanita (`#gafete=…&h=`; sin `h` válido, `#gafete=` sigue sin abrir nada).
  En español, inglés y francés. Dice que, si la cambian, vale «Mi
  inscripción»: **el QR impreso no cambia**, así que un gafete impreso antes de
  mover a alguien queda con la habitación vieja; hay que reimprimirlo.
- Cualquiera que escanee el gafete ve la habitación (como ya ve el parqueo):
  es lo que pidió el dueño. Los lectores de la entrada
  (`js/metropolitano-lector-qr.js`) buscan por `&c=` y no se enteran de `h`.

#### La factura de quien está exonerado del IVA

Pedido del dueño (27/11/2026): «en la factura electrónica, agregar que si está
exonerado debe adjuntar la exoneración según la ley». Y su decisión: con la
exoneración adjunta **no se cobra el IVA** (o solo la parte que no cubre), y
administración revisa el documento al verificar el pago; si no vale, rechaza
el pago como siempre (`20261128040536_metropolitano_factura_exoneracion.sql`).

- En los datos de la factura, «Estoy exonerado del IVA» abre lo que lleva una
  factura exonerada: el número del documento de exoneración, la institución
  que la emitió, la ley o norma que la autoriza, la fecha de emisión (no en el
  futuro), el porcentaje exonerado (de 1 a 100; 100 por defecto) y **el
  documento mismo** (PDF o foto). Sin el documento no avanza ni la página ni la
  base (`interno.metropolitano_factura`, que comprueba que el archivo exista).
- El documento se sube al mandar a `documento/…` del bucket privado (la
  carpeta que ya recibe los tiquetes y pasaportes: no hizo falta tocar los
  permisos del almacenamiento) y queda en `factura.exoneracion`, con sus datos.
- **El IVA baja en el porcentaje**: `round(base × 0,13 × (100 − %) / 100, 2)`,
  persona por persona, igual en `R.precio()` (`exoneracion`) y en
  `metropolitano_inscribir()`. En la página la cuenta va **en céntimos
  enteros**: en coma flotante, 75 × 0,13 × 50 % = 4,875 redondeaba a 4,87 y la
  base (decimal exacto) a 4,88. El total dice «IVA: exonerado (100 %)» o el
  IVA que queda con su porcentaje.
- Administración ve la exoneración en la ficha («⚠ Revisar antes de verificar
  el pago»), el documento en la columna de archivos y sus datos en el Excel.
  La política de privacidad dice que se guardan los datos y el documento.
- El borrador guarda los datos de la exoneración, no el documento (como las
  fotos).

`verificar-metropolitano.js` prueba las cuentas (100 %, 50 %, sin
exoneración), que los campos aparezcan al marcarla, que sin datos ni
documento no avance y diga cada cosa, el total sin IVA, el resumen y lo que se
manda (con el documento ya subido). La migración se probó en la base dentro
de una transacción deshecha: sin datos, sin documento o con el 150 %, la base
no la acepta. Se rompió a propósito la exigencia del documento, y saltó.

#### El grupo de WhatsApp, el spam y la nacionalidad de FIDE

Pedidos del dueño (27/11/2026), sin tocar la base:

- **Al mandar la inscripción**, «¡Quedó la inscripción!» invita de una vez al
  grupo de WhatsApp del torneo (`#listo-whatsapp`, el mismo enlace de
  `metropolitano-2026.html`) y dice, aparte y bien visible (`#listo-spam`), que
  el correo de confirmación puede llegar a la bandeja de spam o de correo no
  deseado.
- **El correo de confirmación abre con el grupo de WhatsApp**: un recuadro con
  su botón antes que todo lo demás, y en el texto plano la primera línea
  (`metropolitano-correo/correo.ts`, `WHATSAPP`).
- **La nacionalidad de quien viene de otro país con ID FIDE no se cambia**: al
  elegir el ID se llena con el país de su federación en FIDE y queda bloqueada
  como el nombre, con su frase («Es la de su federación en FIDE, como la
  bandera del gafete»). La bandera del gafete ya salía de la federación de
  FIDE (`js/metropolitano-gafete.js`), que no se escribe a mano.

`verificar-metropolitano.js` mira el botón del grupo y el aviso del spam al
mandar, que el correo empiece con el grupo y la nacionalidad bloqueada (la de
Costa Rica y la del GM de Guatemala). Se rompió a propósito el bloqueo de la
nacionalidad, y saltó.

#### El acompañante y el entrenador, solo lo necesario

Pedido del dueño (27/11/2026): «al acompañante y entrenador solo solicitarle
el nombre completo, número de cédula, correo, teléfono, luego si ocupa
parqueo en caso de tener espacio, más todas las autorizaciones; opcional para
el acompañante decir a qué jugador va a visitar». Y sus decisiones: **la foto,
opcional**; **el hospedaje y la alimentación, solo si viene con una delegación
o acompaña a un atleta que se hospeda** en el Estadio
(`20261128043242_metropolitano_acompanante_entrenador.sql`, renombrada con la
versión que le dio la base).

- En su tarjeta (rol entrenador o acompañante) se esconde todo lo marcado con
  `data-no-simple` (`.metro-persona[data-simple="si"]` en `css/styles.css`):
  de dónde viene, condición y accesibilidad, ID FIDE (ya no se le pide al
  entrenador), nacimiento, sexo, nacionalidad, país, tipo de documento (se
  deduce: cédula si lo parece, si no pasaporte), club, emergencia y el viaje.
  Queda el nombre, «Número de cédula o pasaporte», el correo, el teléfono, el
  parqueo, la foto «(opcional)», el permiso de publicidad y las casillas del
  final.
- El acompañante dice, si quiere, a qué jugador acompaña (`visita`) y si ese
  jugador se hospeda en el Estadio (`visita_hospeda`): solo entonces se le
  ofrecen el hospedaje y la alimentación (en una delegación se ofrecen
  siempre, copiados del delegado). La base lo exige en
  `metropolitano_inscribir()`.
- En la base dejaron de ser obligatorias las columnas sexo, nacimiento,
  nacionalidad, país donde vive, emergencia y foto; para jugadores, árbitros y
  delegados las sigue exigiendo `interno.metropolitano_persona()`. Al corregir,
  su emergencia es opcional. El gafete sale sin foto si no la subió; la ficha
  del Drive no dice «Masculino» ni la nacionalidad si no se pidieron, y dice a
  quién acompaña; la acreditación y administración no intentan bajar una foto
  que no hay.

En el mismo cambio, **al terminar la inscripción** «¡Quedó la inscripción!»
lleva también a la página del torneo (`#listo-pagina`), junto al grupo de
WhatsApp.

`verificar-metropolitano.js` llena una inscripción entera de una acompañante
solo con lo mínimo y sin foto (lo que se ve y lo que no, el hospedaje que
aparece al acompañar a quien se hospeda, el resumen y lo que se manda), mira
que al entrenador de un grupo no se le pidan FIDE, nacimiento, sexo ni
emergencia, y el botón a la página del torneo. La migración se probó en la
base dentro de una transacción deshecha (la acompañante sin foto ni
nacimiento pasa; el árbitro sin foto, no). Se rompió a propósito la regla del
entrenador y el acompañante, y saltó.

#### La alimentación día por día

Pedido del dueño (27/11/2026): «en la alimentación también marcar el día y el
tiempo de comida que va a adquirir». Y su decisión: **el plato y quién lo
prepara se eligen cada día por separado**
(`20261128045912_metropolitano_comidas_por_dia.sql`, renombrada con la
versión que le dio la base).

- Con «Sí», una cuadrícula: una fila por día (del 26 de diciembre al 3 de
  enero, `MetroMenu.DIAS`) con sus tres tiempos. Al marcar un tiempo de una
  comida con menú aparece su lista de platos de ese día (plato, quién lo
  prepara y precio); los menús con foto se siguen viendo abajo, solo para
  mirar. «Aún no lo sé» sigue como antes (comidas y del primer al último día,
  sin costo).
- Se cobra el plato de cada celda (`MetroMenu.costoDias`, en céntimos enteros;
  `interno.metropolitano_menu_dias` en la base, la misma cuenta). Sin plato
  elegido en una comida con menú no avanza, y dice qué día falta.
- Se manda y se guarda `comidas_dias` ([{ dia, comida, menu }]); las comidas y
  del primer al último día se siguen guardando y la base comprueba que
  cuadren. `menu` guarda un plato por celda, con su día. Sin `comidas_dias`
  (la forma de antes), todo sigue como antes.
- La logística cuenta los platos de cada día por celda
  (`interno.metropolitano_come`); el correo dice cada plato con su día y lo sin
  menú con sus días; la ficha de administración, los días de cada comida. Al
  corregir (solo lo sin costo), cambiar las comidas o sus días borra
  `comidas_dias` y vuelve a valer el rango.

`verificar-metropolitano.js` marca días sueltos (27 casillas, el resumen por
día y lo que se manda), elige platos distintos cada día con el menú de prueba
(el total por plato y por día, quitar un día baja el total), el plato que
falta, el menú en inglés y el correo día por día. La migración se probó en la
base dentro de una transacción deshecha, con un plato de prueba (dos almuerzos
a $5,25 = $10,50; sin plato, un día repetido o lo que no cuadra, no pasa; la
logística cuenta por celda). Se rompió a propósito la exigencia del plato de
cada día, y saltó.

#### Comprar solo el parqueo, el código del país y el total en colones

Pedido del dueño (28/11/2026): «que la gente pueda acceder únicamente a
comprar espacios de vehículo, sin que se le pida tanto, que sea más directo,
nombre, número, correo y las placas, que pague y se le guarde el campo». Sus
decisiones: el número es el teléfono (sin cédula) y solo se acepta la casilla
de los datos. Y en la misma tanda: «para los nacionales, no pedir el código de
país; para los extranjeros, que puedan buscar el código de país y luego
agregar su número», y «que a los nacionales les salga el total en colones
mientras va cargando los montos, a los extranjeros en dólares»
(`20261128152059_metropolitano_solo_parqueo.sql`, renombrada con la versión
que le dio la base).

- **Solo el parqueo** es un tercer modo («🚗 Solo el parqueo», aparece cuando
  el parqueo está abierto). Una sola persona de rol `parqueo`: nombre,
  teléfono, correo, días y placas; sin pasos, sin documento, sin foto, sin
  hospedaje ni alimentación, y solo la casilla de los datos. Lo que no le toca
  lleva `data-no-parqueo` y lo esconde la CSS con `data-modo="parqueo"` en el
  formulario; `#bajar-gafete` está fuera del formulario y lo esconde el JS.
  Sin gafete: la revisión no dibuja lienzos y el correo cambia la línea del
  gafete por la de la placa.
- En la base: el rol `parqueo` solo existe en el modo `parqueo` (y ese modo es
  de una persona que pide el parqueo); documento y documento_tipo dejan de ser
  obligatorios; las bases, las fotos y el seguro se guardan como **no
  aceptados** (no se le pidieron), así que los checks de `acepta_imagen` y
  `acepta_reglamento` valen para todos salvo ese rol. El espacio se aparta como
  el de todos: cuando administración verifica el pago.
- **El teléfono**: a quien es de Costa Rica no se le pide el código (se le pone
  +506 al mandarlo). A quien viene de afuera, y al acompañante, entrenador o
  quien compra solo el parqueo, una caja «Código del país» con lista para
  buscar por nombre (`js/codigos-telefono.js`, una sola copia: 213 países);
  con un ID FIDE de afuera se pone sola por la federación. Si el número ya
  empieza con «+», se respeta tal cual.
- **El total**: si quien se inscribe es nacional y no hay método de pago
  elegido, «Total: ₡X ($Y)» y la barra «Total: ₡X»; si viene de afuera, en
  dólares como antes. El parqueo cuenta exacto en colones (2 días son ₡3 000,
  no los ₡2 999 de pasar por $6,52): `precio()` y `monto_crc` en la base
  llevan esa diferencia (`parqueo_crc`).

`verificar-metropolitano.js` compra solo el parqueo de punta a punta (lo que
se ve y lo que no, lo que se manda, sin gafete, el texto del final), el correo
del rol `parqueo`, la caja del código con más de 200 países para quien viene
de afuera, y el total en colones y en dólares. La migración se probó en la
base dentro de una transacción deshecha (la compra pasó con las otras
casillas en falso). Se rompió a propósito el esconder `#bajar-gafete`, y
saltó.

#### Los códigos de descuento para la alimentación y el parqueo

Pedido del dueño (28/11/2026): «agregar los códigos de descuento a los otros
para que puedan exonerar comidas o parqueo» y «al que tenga código de 100 % de
descuento, no preguntar sobre el pago»
(`20261128154024_metropolitano_codigos_alcance.sql`, renombrada con la versión
que le dio la base).

- **Cada código dice para qué sirve** (`metropolitano_codigos.aplica`): la
  inscripción, la alimentación, el parqueo o varias. Administración lo marca
  al generarlos («Sirve para», con la inscripción marcada de entrada;
  `metropolitano_codigos_crear` tiene ahora un cuarto parámetro, `p_aplica`,
  y se borró la de tres para que no queden dos). Los códigos de antes son de
  la inscripción, como siempre. La lista dice para qué es cada uno.
- **La casilla del código se ve para todos los roles** (al final del paso 3),
  también el entrenador, el acompañante y quien compra solo el parqueo: no
  pagan inscripción, pero sí comidas o parqueo.
- **La cuenta** (`MetropolitanoReglas.precio`, `descuentoAplica`, y
  `metropolitano_inscribir()`, la misma): el código se aplica al final, con lo
  de la persona ya sumado, y baja su porcentaje en cada cosa que cubre, cada
  una redondeada a céntimos, antes del IVA. El parqueo descontado baja también
  en colones, exacto en el mismo porcentaje (2 días a ₡1 500 con 50 % son
  ₡1 500). Un código que no le baja nada a lo que pide la persona no se acepta
  y lo dice. Se guarda para qué servía (`descuento_aplica`) y la ficha lo
  muestra.
- **Sin nada que cobrar no se pregunta nada del pago**: ya se escondían el
  método, el comprobante y la factura con el total en cero; ahora además el
  paso se llama «Confirmar» y el título dice «Confirmar: no hay nada que
  pagar». La base, con el total en cero, ya no pedía método ni comprobante.

`verificar-metropolitano.js` compra solo el parqueo con tres códigos (uno de
la inscripción que no le sirve, uno del 50 % del parqueo que da ₡1 500 y uno
del 100 % que deja el total en cero sin preguntar el pago y se manda sin
método ni comprobante) y en administración genera códigos con «Sirve para».
La migración se probó en la base dentro de una transacción deshecha con esos
tres casos. Se rompió a propósito el descuento del parqueo, y saltó.

#### Un porcentaje para cada cosa en el mismo código

Pedido del dueño (17/12/2026): poder dar «30 % en inscripción y 100 % en
parqueo», y «que al generar el código me permita agregar varias cosas y al
cargarlo aplique a todo»: **un solo código** que lleva un porcentaje distinto
para cada cosa (`20261217190738_metropolitano_codigos_porcentaje_por_cosa.sql`).

- **`metropolitano_codigos.porcentajes`** (jsonb): `{"inscripcion": 30,
  "parqueo": 100}`. Los códigos de antes quedaron con su porcentaje en cada
  cosa de `aplica`, así que descuentan lo mismo que antes. `aplica` y
  `porcentaje` se siguen guardando porque los leen las listas, la tesorería y
  el Drive: `aplica` son las cosas de `porcentajes` y `porcentaje` el mayor.
  Que cuadren lo garantiza un check (`interno.metropolitano_porcentajes_ok`),
  no un if.
- **Generar**: en «Códigos de descuento» de `metropolitano-inscritos.html`
  cada cosa tiene su casilla y su porcentaje (el porcentaje se apaga si la
  cosa no va). Llama a `metropolitano_codigos_crear(p_porcentajes, p_cantidad,
  p_nota)`. La forma vieja, de un porcentaje y `p_aplica`, sigue sirviendo
  (arma el jsonb y llama a la nueva). La lista dice «Inscripción 30 % ·
  Parqueo 100 % (gratis)».
- **La cuenta** (`MetropolitanoReglas.precio`, `descuentoPorcentajes`, y
  `metropolitano_inscribir()`, la misma): cada cosa baja **su** porcentaje,
  redondeado a céntimos. El parqueo en colones baja en el porcentaje del
  parqueo. `R.porcentajesCodigo(pct, aplica, porcentajes)` es la única copia
  de «cuánto en cada cosa» en las páginas. El código atado a torneos
  (`torneos`) sigue valiendo para la parte de la inscripción.
- **El acta**: la inscripción guarda lo que usó en
  `metropolitano_inscripciones.descuento_porcentajes`. Cambiar de torneo
  (`interno.metropolitano_torneos_cambio`) usa el porcentaje de la
  inscripción, no el mayor del código.
- **El texto**: con porcentajes distintos, `R.textoCodigo` dice «sin costo en
  el parqueo y 30 % de descuento en la inscripción» (agrupado por porcentaje,
  del mayor al menor). Se usa en la tarjeta, el resumen, la línea del total,
  la ficha, la tesorería y, en la ficha del Drive, «inscripción 30 % ·
  parqueo 100 %». Con el mismo porcentaje en todo, los textos quedan como
  antes («−20 %»). El inglés y el francés traducen el texto mezclado entero
  (`mezcla` en `js/inscripcion-metropolitano-en.js` y `-fr.js`).

`verificar-metropolitano.js` lo prueba en las reglas (B con 30 % y el parqueo
con 100 %: $31,50 y ₡14 490; la alimentación que no cubre no baja), en el
texto, en inglés y en francés, en la ficha del Drive, en el navegador (un
código de 30 % en la inscripción y 40 % en el parqueo deja 2 días de parqueo
en ₡1 800) y en administración (genera con un porcentaje por cosa). Se rompió
a propósito el porcentaje del parqueo, y saltó.

#### El código de lo ya pagado cubre solo esos torneos

Pedido del dueño (29/11/2026): «que el código solo exonere lo que ya pagaron,
si agregan algo más deben cancelarlo, por ejemplo si no tenían el blitz pago y
lo agregan, que les salga la diferencia, al igual que el parqueo»
(`20261129185135_metropolitano_codigo_torneos.sql`). Los 18 códigos del 100 %
eran de quienes pagaron por el formulario de Google, para que no volvieran a
subir el comprobante; pero el descuento era de toda la inscripción, así que
quien pagó el B y sumaba el Blitz se lo llevaba gratis.

- **Un código puede decir qué torneos cubre** (`metropolitano_codigos.torneos`;
  `NULL` = toda la inscripción, como los códigos de antes). A los 18 se les
  puso lo que pagó cada quien en el formulario de Google.
- **La cuenta** (`MetropolitanoReglas.precio`, `descuentoTorneos`, y
  `metropolitano_inscribir()`, la misma): el porcentaje se aplica solo a las
  líneas de esos torneos. Para eso `interno.metropolitano_persona` devuelve
  también `montos`, lo de cada torneo. Otro torneo que se agregue se paga; el
  parqueo y la alimentación ya se pagaban, porque esos códigos son de la
  inscripción (`aplica` = {inscripcion}). Si el código no cubre ninguno de los
  torneos elegidos (pagó el B y ahora solo pone el Blitz), no se acepta y lo
  dice.
- **El formulario lo dice al aplicarlo**: «inscripción sin costo solo en
  Metropolitano B + Metropolitano Blitz. Otro torneo que se agregue se paga.»
  (también en inglés y en francés), y el resumen, igual.

En la base se probó dentro de una transacción deshecha: B pagado con B + Blitz
da $12; B + Blitz pagados, $0; B pagado con 2 días de parqueo, $6,52; B
pagado con solo el Blitz, el error. `verificar-metropolitano.js` lo prueba en
las reglas y en el navegador (suma el Blitz y aparecen los $12 y el pago). Se
rompió a propósito la cuenta, y saltó.

#### El parqueo del árbitro, sin costo

Pedido del dueño (16/12/2026): «que el parqueo sea gratis para los árbitros».
Antes el árbitro no pagaba inscripción pero sí el parqueo.

- **El árbitro aparta su espacio como cualquiera** (sus días, su placa, el
  cupo de cada día), pero no lo paga: `monto`, `parqueo_usd` y
  `parqueo_crc` en cero, como los del jugador GM, IM o WGM invitado. Vale
  también para «Delegado y árbitro», que va con `rol = 'arbitro'`, y para el
  árbitro con título.
- **Las mismas cuentas en los dos lados**: `MetropolitanoReglas.precio()`
  (`sinCostoParqueo`) y `metropolitano_inscribir()` (migración
  `metropolitano_parqueo_arbitro_gratis`, que cambia solo el bloque del
  parqueo y se detiene si no lo encuentra una vez; `v_tit` no se toca porque
  la alimentación lo vuelve a calcular a su manera). En el total sale
  «Parqueo, N días (placa …) (sin costo para árbitros)», y la casilla dice
  «(sin costo para árbitros)» en vez del precio por día. En inglés y francés,
  «free for arbiters» y «gratuit pour les arbitres».
- **Los que ya estaban inscritos**: había 3 árbitros con parqueo, con el total
  ya en cero y el pago verificado, pero con `parqueo_usd` guardado. Tesorería
  y Delegaciones suman `parqueo_usd` como ingreso, así que contaban dinero que
  nadie pagó; `metropolitano_parqueo_arbitro_inscritos` lo pone en cero
  (solo a los que tienen el total en cero).
- Probado en la base dentro de una transacción deshecha (el bloque se
  encuentra una vez y la función compila) antes de aplicar.
  `verificar-metropolitano.js` revisa el precio del árbitro (con y sin
  título) y la línea del total.

#### Las condiciones del parqueo y los invitados que no se hospedan

Tres pedidos del dueño del 28/11/2026, en la misma tanda (migración
`metropolitano_parqueo_condiciones`):

- **Quien compra solo el parqueo acepta sus condiciones** («que salga lo de
  cuidar sus pertenencias, y aceptar las políticas de que no nos hacemos
  responsables por pérdidas»). Es una casilla obligatoria (`#acepta-parqueo`)
  con su texto completo plegado: la organización aparta el espacio pero no
  custodia el vehículo, se deja cerrado y sin objetos de valor, y se exime a la
  FCA, a la organización y a Ajedrez Integral de robos, pérdidas, daños y
  golpes. No tiene columna propia: es la exoneración de quien solo parquea, así
  que va en `acepta_seguro` con `exoneracion_version =
  'metropolitano-2026-parqueo-v1'`. **Si el texto cambia, se sube esa versión
  en `metropolitano_inscribir()`.** Sin la casilla, la base no inscribe.
- **En un grupo, la emergencia es el delegado o encargado** («al de grupo o
  delegación, que no se pida contacto para emergencia»). A quien no es el
  delegado no se le muestran los campos: un aviso dice que se llama a quien
  inscribe, y se manda `emergencia` con su nombre y su teléfono (la base sigue
  exigiendo el contacto, y lo recibe). Al delegado sí se le pide el suyo. El
  grupo ahora es «Un grupo, delegación o familia»: un familiar puede inscribir a
  sus hijos o a su familia (el nombre de la delegación es el de la familia).
- **Al invitado (jugador GM, IM o WGM) se le pregunta si necesita hospedaje**
  («algunos puede que se queden en otro lado; si no ocupa, que no le aparezcan
  los datos»), y **no paga ni el parqueo ni la alimentación**. Con «No, se
  queda en otro lado», el de Costa Rica no da sus días en el Estadio y nadie
  acepta las condiciones del hospedaje; el de afuera sigue dando su viaje. Se
  manda `tit_hospedaje`; sin el dato (los envíos de antes) la base entiende que
  se hospeda. Queda guardado en `hospedaje_version`: el invitado que se hospeda
  la tiene y el que no, no. Así lo leen el cupo de camas
  (`interno.metropolitano_noches()`), la logística, la ficha de administración,
  el correo (por `acepta_hospedaje`) y «Mi inscripción». El parqueo del invitado
  aparta su espacio (cuenta en el cupo del día) con `parqueo_usd` y
  `parqueo_crc` en cero; en el total sale «(sin costo por título GM)». El IM que
  viene de árbitro tampoco lo paga desde el 16/12/2026, pero por ser árbitro,
  no por su título (ver «El parqueo del árbitro, sin costo»).

`verificar-metropolitano.js` lo cubre: las dos casillas de quien solo parquea
(y que sin la nueva no avanza), la emergencia del grupo con los datos del
delegado, el GM de afuera que responde «Sí», el IM de Costa Rica que responde
«No» y se inscribe sin días ni condiciones, el parqueo del invitado en cero y
el del árbitro sin costo, y el correo de los dos invitados. La prueba del parqueo
con inscripción ahora la hace un entrenador (al IM ya no se le cobra). La
migración se probó en la base dentro de una transacción deshecha: el parqueo
sin la casilla (rechazado) y con ella, el GM sin hospedaje (inscrito en cero,
sin cama) y el GM sin decir nada (le pide sus días, como antes).

#### El almuerzo de los árbitros

Pedido del dueño (28/11/2026): «a los árbitros la organización les dará el
almuerzo, entonces avisarles cuando llenen el formulario, pero consultarles si
desean apartar para desayunos y cenas y qué días», «y que pongan si tienen
alguna alergia o vegetariana o cosas así».

- **En la tarjeta del árbitro** sale un aviso («Al árbitro, el almuerzo se lo da
  la organización todos los días del torneo, sin costo») y la pregunta cambia a
  «¿Quiere apartar desayunos o cenas?». En la cuadrícula día por día y en «Aún
  no lo sé» no aparece el almuerzo (si cambia de rol a árbitro, lo que tenía
  marcado del almuerzo se borra). Los desayunos y las cenas se apartan y se
  pagan como los de cualquiera.
- **La dieta o las alergias se le piden siempre**, aunque no aparte nada: el
  almuerzo lo come con la organización. Por eso `data-caja-dieta` salió de la
  caja de las comidas (que solo se abre con «Sí» o «Aún no lo sé»). A los demás
  se les sigue pidiendo solo con «Sí».
- **La base no deja apartar almuerzos al árbitro** (ni día por día ni en «aún no
  lo sé»: lo dice y no inscribe), y `metropolitano_logistica()` suma un
  almuerzo por árbitro activo cada día del torneo (26 al 30 de diciembre). El
  resumen y el correo dicen «Almuerzo: lo da la organización».

`verificar-metropolitano.js`: el árbitro ve el aviso y la pregunta nueva, no ve
el almuerzo en la cuadrícula, manda su dieta con «No» y el resumen y el correo
dicen lo del almuerzo. La prueba de los menús, que hacía un árbitro con un
almuerzo con menú, ahora usa una cena con menú. La migración se probó en una
transacción deshecha: el árbitro con almuerzo se rechaza, con desayuno pasa y
su dieta se guarda.

#### Aceptar con pendientes

Pedido del dueño (28/11/2026): «que se pueda aceptar para que pueda verse en
lista, pero que tenga algún pendiente, por ejemplo una foto o el pago: que se
acepte, pero con la indicación de que está pendiente de algo».

- **Dos columnas**: `aceptada` (administración la aceptó) y `pendientes` (lo que
  administración marca que falta: `foto`, `documento`, `datos`, `licencia` (la
  licencia de la FCA, sumada el 5/12/2026) u `otro`; un check no deja otra cosa). **El pago pendiente no se guarda**: se deduce de
  `pago_estado` (todo lo que no sea `verificado` ni `no_aplica`), así no queda
  un «pendiente de pago» viejo después de verificarlo.
- **`metropolitano_aceptar(p_id, p_aceptada, p_pendientes)`**: solo
  administración, deja los pendientes exactamente como llegan y devuelve la fila
  vuelta a leer. En `metropolitano-inscritos.html`, la columna de revisión trae
  «Aceptada (sale en la lista)» y las casillas de lo pendiente, y el mismo
  «Guardar» guarda el pago y, si cambió, la aceptación. La fila dice «Aceptada»
  y «Pendiente: pago, foto»; la ficha también, y las cuentas de arriba suman
  «Aceptadas con algo pendiente».
- **«¿Quién viene?»** (`metropolitano_quien_viene()`) lista a los jugadores con
  el pago verificado **o aceptados**, y debajo del nombre de cada aceptado sale
  lo que le falta, en el idioma de la página. Los cupos (camas, parqueo) siguen
  contando solo los pagos verificados: aceptar es para la lista, no aparta nada.

`verificar-metropolitano.js`: en administración, aceptar con la foto pendiente
llama a `metropolitano_aceptar` con las casillas tal cual y la fila dice
«Pendiente: pago, foto»; en «¿Quién viene?» la jugadora aceptada sale con lo que
le falta. Se rompió a propósito la línea de lo pendiente de la lista, y saltó.
La migración se probó en una transacción deshecha: la aceptada con el pago por
revisar aparece en la lista con «foto» y «pago», y un pendiente que no existe se
rechaza.

**La lista, en grupos** (pedido del dueño, 5/12/2026: «hacer columnas o una
separación entre los verificados y aceptados, los pendientes y los que no son
jugadores»). La tabla de `metropolitano-inscritos.html` va en secciones, cada
una con su fila de título (un `<th colspan="6" scope="colgroup">`, con cuántas
trae): **Jugadores verificados y aceptados** (aceptados y sin nada pendiente, ni
el pago), **Jugadores con algo pendiente** (el resto de los jugadores, también
el que tiene el pago verificado pero no está aceptado), **No juegan**
(delegados, entrenadores, acompañantes, árbitros y solo parqueo; el delegado
que juega va con los jugadores) y, si se ven, **Anuladas**. Una sección vacía
no sale. Las filas de título no llevan `<td>`: los verificadores cuentan
personas con `#filas tr:has(td)`.

En la columna «Pago», debajo de los dólares va **el monto en colones**
(`monto_crc`, el que quedó al inscribirse; pedido del dueño, 5/12/2026). Si no
paga nada, solo «Sin costo».

#### La página de tesorería

**Más de 50 campos en un `jsonb_build_object`** (18/12/2026). La página le
mostró el candado a todo el mundo, administración incluida, desde el 17/12:
la migración `20261217190738` sumó un campo a `metropolitano_tesoreria_pagos()`
y la llamada pasó de 100 argumentos, que es el tope de Postgres. La función se
creó sin error (plpgsql no revisa la consulta hasta que corre) y contestaba
54023; la página trataba cualquier error como falta de permiso. Ahora la fila
son dos objetos unidos con `||`, y **el candado sale solo con 42501**: lo demás
se dice como error, con su detalle y «Volver a intentar». El doble del
verificador no puede ver una función rota, así que **después de una migración
que cambia una función se la llama de verdad**, impersonando a quien la usa.

**La revisión de pagos en Excel** (pedido del dueño, 20/12/2026: «subamos esto
a tesorería para que pueda ser descargado»). Es un archivo que se arma fuera del
sitio: qué pagos hay que revisar y por qué, el desglose de cada persona con su
foto y sus comprobantes, y una hoja por delegación. Va en el bucket **privado**
`metropolitano-tesoreria` (40 MB, solo .xlsx), aparte de `metropolitano-2026`,
que recibe archivos de cualquiera que se inscribe y corta a los 10 MB. Lo baja
quien ya ve los pagos (`interno.metropolitano_soy_tesoreria()`) y lo sube solo
administración. Ojo: trae las fotos, que tesorería no ve en la página; el dueño
pidió subirlo así. **Es una foto de un momento**: el nombre lleva de cuándo son
los datos, en hora de Costa Rica (`revision-de-pagos_2026-12-18_2220.xlsx`), la
página lo dice y ofrece la más nueva; sin archivo, la sección no se ve.

Pedidos del dueño (28/11/2026): «una página aparte para que el tesorero de la
federación pueda ir revisando también la información de pagos, donde se vea la
información de la persona detallada y que le quede fácil descargar y verificar
todo», y «que podamos agregar la fecha del depósito y la hora para ayudarle al
de tesorería a buscar el pago». Decidió que **tesorería ve y descarga todo y
deja su visto bueno o una nota, sin cambiar el estado del pago ni mandar
correos**: verificar o rechazar sigue siendo de administración. **Lo corrigió
el 29/11/2026** («que tesorería pueda cambiar el estado del pago»): ver
«Tesorería cambia el estado del pago», abajo.

- **`metropolitano-tesoreria.html`** (página de la Academia, cuelga de
  `clases.html` en las migas: el tesorero no siempre administra). Los pagos van
  **por envío**, porque un comprobante paga a toda una delegación: cada tarjeta
  dice los códigos, quién pagó, el monto en dólares y colones (y el IVA), el
  método, la referencia, **la fecha y la hora del depósito** (en hora de Costa
  Rica), los códigos de descuento, la nota de administración, el comprobante y
  el documento de exoneración (ver y descargar, con `js/adjuntos.js`), la
  factura electrónica y, plegado, el detalle de cada persona (documento,
  correo, teléfono, lo que pidió y su monto). Filtros: buscar (nombre, código,
  documento, correo, referencia), estado del pago, método, con o sin visto
  bueno, y mostrar las anuladas. Descargas: un **Excel** con una fila por
  persona y un **.zip con todos los comprobantes**, cada uno con el código y el
  nombre (los dos, de lo que se ve con los filtros).
- **El aspecto es el del Metropolitano** (pedido del dueño, 30/11/2026, que lo
  vio antes en una vista previa): la misma hoja de Organización
  (`css/metropolitano-organizacion.css`, todo dentro de `.metro-org`), con la
  franja azul marino, el título en League Spartan y las cifras de los pagos
  dentro de la franja (`mo-cifra`: el número y debajo lo que cuenta). Lo propio
  de la tesorería (las cifras en cuadrícula de 4 columnas, 2 en el celular, y
  el título de cada envío) va en `css/metropolitano-tesoreria.css`; los colores
  son los ya medidos del tema, y los chips de estado siguen siendo los de
  siempre. Ojo al probar: en una máquina sin configuración regional UTF-8
  (`LANG` vacío), Chromium baja el Excel como «download» porque el nombre lleva
  tilde; con `LANG=C.UTF-8` sale bien: no es la página.
- **«Debe calzar con el comprobante»** (pedido del dueño, 29/11/2026: «que
  indique qué está pagando para verificar si calza los montos»). Cada tarjeta
  abre con un recuadro junto al comprobante: el monto **en la moneda del
  método** (colones con transferencia en colones o SINPE, dólares con
  transferencia en dólares o PayPal), la fecha y la hora y la referencia, y una
  tabla de qué paga cada persona: cada torneo a su precio de lista (el de PayPal
  dice que trae la comisión: $47.93 = $45 + comisión), el parqueo, la
  alimentación y el IVA, como quedaron guardados. **El total es siempre el
  monto guardado**: lo que el precio de lista no explica (un código de
  descuento, el recargo del 30 %, el 10 % senior) sale en su propia línea con
  la diferencia, nombrado por lo que se sabe de la fila (el código si hay uno;
  el recargo si se inscribió entre el 17 y el 20 de diciembre). No se vuelve a
  calcular el precio con `precio()`: la fila no trae la fecha de nacimiento, y
  un desglose recalculado que no sume el monto guardado confundiría al tesorero.
- **Todo desglosado** (pedido del dueño, 21/12/2026: «que desglose todo lo que
  está pagando»). La **licencia FCA de un torneo** (₡5 000 = $10.87 a 460)
  caía en la línea de la diferencia, y en un cobro corregido a mano esa línea
  llevaba el motivo de la corrección («Se quitó el código de descuento…»): el
  tesorero veía $10.87 explicados con algo que no tenía nada que ver. Ahora la
  licencia, el 10 % senior y el recargo del 30 % tienen su línea, y cada comida
  sale con su plato y sus días si la fila trae `menu`. Desde la migración
  `20261221192217_metropolitano_tesoreria_pagos_licencia`,
  `metropolitano_tesoreria_pagos()` devuelve `licencia_crc`, `nacimiento` y
  `menu`; antes no, y por eso la página, sin el dato, **los nombra solo si su
  cuenta calza al céntimo** con lo guardado: la licencia solo puede valer ₡0 o
  ₡5 000 (lo exige la base), y si lo que falta es justo ₡5 000 al tipo de
  cambio de la fila, es ella; igual el senior (−10 % de los clásicos) y el
  recargo. Si la fila trae el dato (`licencia_crc`, `nacimiento`), se usa ese.
  Lo que no calza con nada sigue en su línea de diferencia, y el motivo de una
  corrección a mano va **solo en la nota de abajo**, una por cada persona
  corregida del envío. Lo revisa el escenario «Desglose completo» de
  `verificar-metropolitano-tesoreria.js`.
- **El comprobante se abre encima de la página** (pedido del dueño, 29/11/2026:
  «que se abra por delante y se pueda cerrar esa ventana sin salir de la
  página»): `Adjuntos.celda(…, { ventana: true })` abre `Adjuntos.verEnVentana()`,
  un `<dialog>` con `showModal()` que se cierra con «Cerrar», Esc o un clic
  afuera, con «Ver en tamaño real» para leer la referencia, «Abrir en otra
  pestaña» y «Descargar». Ctrl+clic sigue abriendo la pestaña. Un PDF no se
  enseña adentro: la CSP no deja enmarcar `blob:` (`frame-src`) ni usar
  `<object>`, y no se abre ese hueco por esto; la ventana lo dice y ofrece la
  pestaña. Lo comprueba `verificar-metropolitano-tesoreria.js`.
- **El comprobante se adjunta a mano** (pedido del dueño, 29/11/2026: «poder
  adjuntar comprobante a mano»; el pago llegó por otro lado o por WhatsApp).
  Un envío sin comprobante trae «Adjuntar comprobante»: el archivo se sube a
  `comprobante/` del bucket igual que desde el formulario (la política
  `metropolitano_subir` ya lo deja) y `metropolitano_tesoreria_comprobante()`
  lo pone en **todas las filas del envío**. La función exige ser de tesorería,
  que el archivo exista, lo haya subido quien llama (`owner_id`) y no sea de
  otra inscripción. **Si el envío ya tiene comprobante, solo administración lo
  cambia** («Cambiar el comprobante»): tesorería no reemplaza la prueba de un
  pago. Queda quién y cuándo (`comprobante_a_mano_por/_en`, la tarjeta lo dice)
  y la auditoría anota la columna `comprobante`. No cambia el estado del pago
  ni manda correos.
- **Un envío puede tener varios comprobantes** (pedido del dueño, 29/11/2026:
  «que se puedan agregar varios comprobantes», en tesorería y en la lista de
  inscritos, «por si pagan por separado»). El primero sigue en `comprobante`
  (todo lo que ya leía esa columna no cambia) y los demás van en
  `comprobantes_extra`, una lista jsonb de `{ruta, por, en}`: cada uno dice
  quién lo agregó y cuándo. `metropolitano_tesoreria_comprobante(p_id, p_ruta,
  p_reemplazar)` pone el primero si no hay, y si ya hay **agrega** (tesorería
  puede); cambiar el primero es `p_reemplazar = true`, solo de administración
  («Cambiar el primer comprobante»). Hasta 10 extras.
  `metropolitano_tesoreria_comprobante_quitar()` saca uno agregado: quien lo
  agregó o administración; el primero no se quita. El archivo quitado queda en
  el bucket, pero tesorería ya no lo puede bajar:
  `interno.metropolitano_archivo_de_pago()` reconoce solo los que están en una
  fila. El botón, la lista de quién agregó qué y el «Quitar» viven en
  `js/metropolitano-comprobante.js`, una sola copia para las dos páginas; el
  .zip de tesorería trae todos («comprobante 1», «comprobante 2»…). La
  auditoría anota también `comprobantes_extra`.
- **La persona también manda varios, y ninguno se pierde** (pedido del dueño,
  2/12/2026: «que se muestren en el sistema todos los comprobantes adjuntos y
  permitir a las personas agregar varios comprobantes»). En el formulario se
  eligen hasta 10 (de una vez o de a uno, cada uno con «Quitar»): el primero va
  en `comprobante` y los demás en `comprobantes_extra`, con `origen:
  "formulario"` y `por` vacío (no hay cuenta). Con el enlace de «Mi
  inscripción» se suben hasta 5 por vez y **se agregan** (`origen:
  "correccion"`): antes el nuevo reemplazaba al anterior, y la organización
  dejaba de ver el comprobante que había rechazado. La página dice cuántos
  tiene ya la organización (`comprobantes` de `metropolitano_mi_inscripcion`).
  Tesorería y la lista de inscritos dicen de dónde vino cada uno («mandado por
  la persona al inscribirse / con su enlace»); esos solo los quita
  administración. El Drive (`metropolitano-drive`) copia todos: «Comprobante
  de pago», «Comprobante de pago 2»… Un comprobante que agrega tesorería a
  mano no vuelve a mandar el envío al Drive; uno que manda la persona con su
  enlace, sí. `verificar-metropolitano.js` y
  `verificar-metropolitano-tesoreria.js` lo prueban; en la base se probó,
  dentro de una transacción que se deshizo, que se rechaza uno que no existe,
  uno repetido y uno nuevo sobre un pago ya verificado.
- **El .zip trae los días de parqueo** (pedido del dueño, 29/11/2026): además de
  los comprobantes, va «Parqueo - días pagados.txt», con una línea por cada
  persona con parqueo de los envíos que se ven: su código, el del envío, qué
  días pagó y cuánto. Así se cotejan los días con el comprobante sin abrir la
  página. El Excel de pagos trae lo mismo en la columna «Días de parqueo»
  (el texto sale de una sola función, `textoDias()`). Al lado, «Placas» (la primera y la segunda,
  que comparten un espacio): `metropolitano_tesoreria_pagos()` devuelve
  `placa` y `placa2` desde el 30/11.
- **Tesorería corrige a mano los datos del cobro** (pedido del dueño,
  29/11/2026: «que pueda cambiar manual datos de cobros»). El caso: un envío
  con un código del 100 % («Sin costo», $0.00) que igual pagó por SINPE, o un
  depósito con la fecha, la hora, la referencia o el método mal puestos. Cada
  tarjeta trae «Corregir los datos del cobro», plegado dentro del cuadro que
  debe calzar. `metropolitano_tesoreria_cobro()` (tesorería o administración)
  pone el método, la referencia, la fecha y la hora del depósito en todo el
  envío, y el monto en dólares y colones por persona (solo personas activas
  del envío). El motivo es obligatorio. Los colones se proponen al tipo de
  cambio de las bases y se pueden cambiar (el parqueo va exacto en colones).
  Si una persona «sin costo» pasa a deber algo, su pago queda «por revisar»,
  que no manda correo. La última corrección queda en `cobro_a_mano`
  (`{por, en, motivo}`): la tarjeta dice quién la hizo, cuándo y por qué, y la
  diferencia con el precio de lista sale como «Corregido a mano: motivo», no
  como el código de descuento. El historial completo está en la auditoría, que
  anota también el monto en colones, el método, la referencia, la fecha, la
  hora y `cobro_a_mano`.
- **Tesorería suma días de parqueo** (pedido del dueño, 17/12/2026: «agrega el
  botón para sumar días de parqueo»). El caso: Junior Sandoval tenía parqueo
  del 27 al 30, pagó el 26 por SINPE, tesorería subió el comprobante y no
  había ninguna pantalla que cambiara `parqueo_dias` después de inscribirse
  (se arregló con SQL, migración `20261217193253`). Ahora la tarjeta trae
  «Sumar días de parqueo», plegado dentro del cuadro que debe calzar, si
  alguien del envío tiene parqueo y le faltan días. Ofrece solo los días que
  le faltan, con cuántos espacios quedan (`metropolitano_parqueo_ver`), y el
  día lleno no se puede marcar. `metropolitano_tesoreria_parqueo(p_id, p_dias,
  p_motivo)` (tesorería o administración) **solo suma**: a una persona activa
  que ya tiene parqueo (quien no lo tiene lo compra con «Solo el parqueo»),
  días del 26 al 30 que no tenía, con el cupo revisado con la fila del parqueo
  bloqueada. Cobra con las reglas de `metropolitano_inscribir`: sin costo si
  su parqueo era sin costo (invitado GM, IM o WGM, o árbitro: `parqueo_usd` en
  0); si no, `precio_crc_dia` por día, exacto en colones y en dólares al
  `tipo_cambio` de su inscripción, menos el porcentaje del código para el
  parqueo. Sube `parqueo_usd` (el precio de lista, como al inscribirse),
  `monto_usd` y `monto_crc`. **El IVA no se suma**: si lleva factura con IVA,
  la pantalla lo avisa y se corrige con «Corregir los datos del cobro». El
  estado del pago no cambia (no sale correo), salvo que fuera «sin costo» y
  ahora deba algo («por revisar»). El motivo es obligatorio y queda en
  `cobro_a_mano` («Parqueo: se sumó el 26/12. …»). La auditoría anota también
  `parqueo_dias` y `parqueo_usd`. El monto que muestra la pantalla es una
  estimación; el que vale lo calcula la base y lo dice el aviso al terminar.
- **Quién entra lo decide la base**: `metropolitano_tesoreria` (la lista; sin
  escritura desde afuera, con auditoría y en `VIGILADAS`; solo `SELECT` para
  `authenticated`, como `metropolitano_equipo`, porque nació con los permisos
  por omisión, TRUNCATE incluido, y una segunda migración los quitó) e
  `interno.metropolitano_soy_tesoreria()` (administración o alguien de la
  lista). Tesorería **no lee la tabla de inscripciones**: todo le llega por
  `metropolitano_tesoreria_pagos()`, un solo jsonb (sin el corte de mil filas).
  En el storage, una política le deja bajar **solo los comprobantes y los
  documentos de exoneración** (`interno.metropolitano_archivo_de_pago()`), no
  las fotos, los pasaportes ni los tiquetes.
- **El visto bueno** (`metropolitano_tesoreria_revisar`) se guarda en
  `tesoreria_revisado_en`/`_por` y `tesoreria_nota`, para todo el envío, y
  vuelve a leer las filas.
- **La lista la arma administración en la misma página** («Quién es de
  tesorería», que la base solo le contesta a administración), **por el correo
  de la cuenta**: el tesorero no suele ser profesor, así que el buscador por
  nombre del equipo no lo encuentra. En `metropolitano-inscritos.html` hay un
  botón a la página.
- **Un correo sin cuenta también se agrega, y le llega una invitación** (pedido
  del dueño, 28/11/2026: «que pueda agregar correos sin cuentas, que le llegue
  una invitación al correo para ingresar directo»). Lo hace la Edge Function
  `metropolitano-tesoreria-invitar` (solo administración: `soy_admin()` por
  PostgREST con el JWT de quien llama, así que pasa por los dos pasos). Si el
  correo no tiene cuenta se la crea confirmada, de rol «alumno», con una
  **contraseña provisional**; la agrega con `metropolitano_tesoreria_agregar()`
  con la sesión de quien llama (la bitácora anota quién), y le manda el correo
  con el botón **«Entrar a la tesorería»**, su usuario y la contraseña
  provisional. **No es un enlace mágico**, a propósito: se usan una vez, se
  vencen y los filtros de correo los abren antes que la persona (lo que llevó a
  quitarlos de la invitación de la Academia; ver `reenviar-acceso`). Al entrar,
  el login la pasa por `bienvenida.html` a cambiar la contraseña y la devuelve
  a la tesorería con el `next`. Si ya tenía cuenta, el correo solo trae el
  botón (o una contraseña provisional nueva, si nunca había entrado). Cada
  persona de la lista tiene «Reenviar la invitación».
- **La tesorería no la tapa el candado de la Academia**: la cuenta nueva de
  rol «alumno» no tiene paquete, y con «exigir el acceso» encendido
  `js/acceso-vigente.js` tapaba la página. Está en `FUERA_DE_LA_ACADEMIA`, como
  `seminario.html`: su acceso lo decide su tabla (`metropolitano_tesoreria`) y
  la base, no el paquete. El resto de la Academia sigue cerrada para esa cuenta.
- **La fecha y la hora del depósito**: el formulario las pide (obligatorias si
  hay algo que pagar) con la nota de que así tesorería encuentra el pago, y la
  base las exige **cuando el envío trae el campo `pago_hora`** (el formulario
  nuevo siempre lo manda, vacío si no se llenó): un formulario viejo guardado
  en un celular no lo trae y sigue inscribiendo. Columna nueva `pago_hora`.
  «Mi inscripción», al subir otro comprobante, todavía no las pide.

`verificar-metropolitano-tesoreria.js` (nuevo): sin permiso, el candado; con
permiso, los envíos agrupados, la fecha y la hora del depósito, el comprobante,
la factura, el detalle, los filtros, el visto bueno, el Excel y el .zip; la
lista de tesorería solo para administración, y agregar por correo. Se rompió a
propósito la hora del depósito en la tarjeta, y saltó. `verificar-metropolitano.js`
llena la fecha y la hora en cada pago y comprueba que sin la hora no avanza. La
migración se probó en una transacción deshecha, con una cuenta de tesorería que
no administra: ve los pagos por la función pero no la tabla, baja el
comprobante y no la foto, no puede agregar a nadie, y el envío sin la hora se
rechaza.

#### Los teléfonos de Costa Rica, de 8 números

Pedido del dueño (28/11/2026): «que los números de teléfono nacionales sean de
8 números». En el formulario del Metropolitano, un teléfono de Costa Rica
tiene que tener exactamente 8 números, si no, no avanza y lo dice: el de la
persona cuando su código es +506 (el de Costa Rica, que es el que se supone si
no elige otro), y el de la persona responsable y el de emergencia de quien es
de Costa Rica. Si el número trae «+» delante manda el código que trae: con
+506, 8 números después; con otro código no se cuenta. Es una cortesía del
formulario (la base sigue pidiendo al menos 7 números): no cambia lo ya
inscrito. `verificar-metropolitano.js` prueba que 7 números no pasan; se
rompió a propósito la regla, y saltó.

Desde la migración `metropolitano_cedula_telefono` **también la base lo exige**
(`interno.metropolitano_tel_cr_mal()`, en `metropolitano_persona()`): el
teléfono que viene con +506, y el del responsable y el de emergencia de quien
es de Costa Rica. Y **la cédula de Costa Rica tiene 9 números (1-2345-6789) y
el DIMEX, 11 o 12**, en el formulario y en la base (para quien no es de los
roles simples). Los acompañantes que se anotan en el hospedaje no dan
teléfono, así que no les toca. Probada en una transacción deshecha: la cédula
de 8, el DIMEX de 9 y los teléfonos de 7 se rechazan; el número extranjero
pasa.

#### Mejoras del 28/11: lo pendiente, el visto bueno de tesorería y los datos de quien solo parquea

- **Al aceptar con algo pendiente se le avisa a quien mandó la inscripción**:
  `metropolitano-inscritos.html`, después de `metropolitano_aceptar`, llama a
  `metropolitano-correo` con la acción nueva `pendientes` (solo
  administración, con los dos pasos). El correo (`correoPendientes()` de
  correo.ts) dice que la inscripción ya sale en la lista, qué le falta a cada
  persona aceptada (lo marcado y el pago si no está verificado, el mismo
  cálculo que la lista) y trae el botón «Completar mi inscripción» con su
  enlace secreto. Sin nada pendiente no se manda.
- **El visto bueno de tesorería se ve en inscritos**: la columna de revisión
  dice «✓ Tesorería: visto bueno · nota» (o la nota sola, sin visto bueno), y
  la ficha trae la fecha del visto bueno y la fecha y la hora del depósito.
- **La casilla de los datos de quien solo compra el parqueo** ya no habla del
  ID FIDE: dice que su nombre, su teléfono, su correo y las placas se usan para
  apartar su espacio, dejarlo entrar los días que pagó y avisarle lo necesario.

`verificar-metropolitano.js` lo cubre: el correo de lo pendiente (y que sin
nada no sale), el aviso al aceptar, el visto bueno en la fila, la cédula de 8
números y el texto de los datos de quien solo parquea. Se rompieron a
propósito el aviso, el visto bueno y la cédula, y saltaron.

#### El recordatorio de lo pendiente y la misma persona dos veces

Más pedidos del dueño del 28/11/2026, para el seguimiento de diciembre:

- **El recordatorio de lo pendiente**: a quien se le avisó (a mano, desde
  inscritos) que su inscripción quedó aceptada con algo pendiente, si a los 3
  días sigue faltando, le vuelve a llegar el aviso solo, con «Recordatorio:» en
  el asunto, **hasta 3 veces y solo antes del 26 de diciembre**. Columnas en la
  fila de quien mandó el envío: `pendientes_aviso_en` (el último aviso; el
  aviso a mano la pone y deja `pendientes_recordatorios` en cero) y
  `pendientes_recordatorios`. `metropolitano_pendientes_tomar()` toma los que
  tocan en un solo update (como los otros avisos; solo la llama la Edge
  Function con la clave de servicio) y `metropolitano-correo` los manda en su
  vuelta de cada 10 minutos. Si ya no falta nada, no sale.
- **Filtros de seguimiento en inscritos** («Seguimiento»): aceptadas con algo
  pendiente; con pago y sin visto bueno de tesorería; pago por revisar hace
  más de 3 días.
- **WhatsApp con un toque** en la ficha: a la persona, a su responsable y a su
  contacto de emergencia (`wa.me`, con el +506 si el número no trae código;
  avisa que se abre en otra pestaña).
- **La misma persona dos veces**: `metropolitano_inscribir()` compara el
  documento sin guiones ni espacios (con la nacionalidad) y dice con qué
  inscripción choca («ya hay una inscripción con el documento … (MET-0045)»), o
  que está dos veces en el mismo envío. El índice único
  `metropolitano_un_documento_normal` compara igual (reemplazó a
  `metropolitano_un_documento`, que comparaba el texto tal cual y dejaba pasar
  «1-1111-1111» y «111111111»), para que dos envíos a la vez tampoco pasen.
- **Accesibilidad**: un barrido en el navegador por los cuatro modos del
  formulario (una persona, árbitro con comidas, grupo y solo el parqueo) no
  encontró controles visibles sin nombre (solo el de la cámara, que está
  escondido del lector a propósito: lo reemplaza su botón); las casillas y
  preguntas nuevas van con su `fieldset`/`legend` o su etiqueta.

`verificar-metropolitano.js`: el recordatorio en el asunto, los tres filtros y
el WhatsApp de la ficha (se rompieron a propósito el filtro de los pagos viejos
y el WhatsApp, y saltaron). La migración se probó en una transacción deshecha:
el documento escrito distinto choca con su inscripción, el repetido en un grupo
se rechaza y el recordatorio se toma una sola vez.

#### El correo del día antes, el certificado y la encuesta

Pedidos del dueño (28/11/2026): un correo de «nos vemos mañana», un
certificado de participación y una encuesta de satisfacción.

- **El correo del día antes**: desde el **24 de diciembre a las 8:00** hasta que
  empieza el torneo, a quien mandó cada envío activo (sin el pago rechazado):
  la primera ronda de cada torneo de cada persona con su día y su hora, su
  hospedaje, su parqueo (placas y días) y lo que hay que llevar (el gafete,
  llegar con tiempo por el tiempo de espera de las bases, la ropa de cama, la
  placa en la entrada del parqueo). `metropolitano_previo_tomar()` decide
  cuándo y marca `previo_enviado_en` (de a 20); `metropolitano-correo` lo
  manda en su vuelta de cada 10 minutos (`correoPrevio()` de correo.ts). **El
  horario es una sola copia**: el de `js/metropolitano-reglas.js` (`HORARIOS`);
  la Edge Function no puede leer `js/`, así que
  `herramientas/metropolitano-horarios-ts.js` lo copia a
  `_compartido/metropolitano-horarios.ts` (no se edita a mano;
  `verificar-metropolitano.js` lo vuelve a armar y lo compara). Si cambia el
  horario, se corre ese script.
- **El certificado de participación**: desde el **30 de diciembre**, en «Mi
  inscripción», cada jugador con el pago verificado (o sin costo) tiene
  «Certificado de participación (PDF)». Lo dibuja `js/metropolitano-certificado.js`
  cada vez que se baja (no se guarda): su nombre, sus torneos, el torneo y la
  sede, el logo de Ajedrez Integral al pie y la marca de agua
  (`TablaImagen.marcar`); el PDF, `ReportePDF.deImagen`, como el diploma del
  Centroamericano (que no sirve tal cual: depende de los datos de
  chess-results y de la configuración de su página).
- **La encuesta**: desde el 30 de diciembre, en «Mi inscripción» (el enlace
  secreto del envío): la organización (obligatoria), la sede, el arbitraje,
  los horarios, el hospedaje y la alimentación (si los usó), de 1 a 5, si
  volvería y un comentario. Una respuesta por envío (`metropolitano_encuesta`,
  sin acceso directo: la escriben `metropolitano_encuesta_responder()`, que
  valida el enlace y cada respuesta, y se puede cambiar hasta el 15 de enero, y
  la lee `metropolitano_encuesta_mia()`). La invitación sale sola el **30 de
  diciembre desde las 18:00** (`metropolitano_encuesta_tomar()`,
  `correoEncuesta()`), con el botón que abre la encuesta y la mención del
  certificado. Administración ve los promedios, cuántos volverían y los
  comentarios en `metropolitano-inscritos.html` («Encuesta de satisfacción»,
  `metropolitano_encuesta_resultados()`).

`verificar-metropolitano.js`: el horario generado igual al de las reglas, el
correo del día antes (primera ronda con su día, hospedaje, parqueo, qué
llevar), el de la encuesta, y «Mi inscripción» el 30 de diciembre (el
certificado baja un PDF; la encuesta pide la organización y se manda con el
enlace) y antes del 30 (sin certificado ni encuesta). El reloj de Playwright es
del contexto entero, así que esas pruebas van en su propio contexto (si no,
corre la fecha de las pruebas que siguen). Se rompieron a propósito la fecha
del certificado y el hospedaje del correo, y saltaron. La migración se probó en
una transacción deshecha (responder, cambiar la respuesta, los resultados).

#### El invitado elige sus comidas

Pedidos del dueño (28/11/2026): «que a todos los titulados que las bases dicen
que son invitados automáticamente les salga en 0; igual en la alimentación,
decirle que no debe pagarla pero que sí debe seleccionar las que va a
requerir», y «si el titulado elige hospedaje se le dan las 3 comidas; si elige
sin hospedaje, solo el almuerzo y la cena».

- **Quiénes son invitados**: las bases (punto 10.b, «Condiciones para Grandes
  Maestros») dicen GM, IM y WGM, que es `R.TITULOS_GRATIS`. No cambió la lista.
  Su inscripción y su parqueo ya iban en 0; la alimentación también, y ahora
  **la elige**.
- **En la tarjeta del invitado** vuelve la caja «Alimentación» (sin la pregunta
  del hospedaje de los demás, que el invitado responde en su propia caja) con
  el aviso «Como invitado, la alimentación no la paga» y la pregunta de
  siempre, que responde y marca día por día (y el plato, si hay menú). Con
  hospedaje se le ofrecen el desayuno, el almuerzo y la cena; **sin hospedaje,
  solo el almuerzo y la cena**: el desayuno no aparece y el aviso lo dice (se
  esconde como el almuerzo del árbitro, con `comidaFuera()`). El total sigue en
  cero (`precio()` recibe sus comidas vacías) y el resumen dice «Sin costo, la
  da la organización · …» con lo que marcó.
- **La base**: con «sí» el invitado tiene que marcar algo, sin hospedaje no
  puede apartar desayunos, y sus comidas se guardan con su menú y sus días como
  las de cualquiera, con `comidas_usd = 0` y sin sumarse al monto. La
  logística cuenta sus comidas por lo que marcó; el invitado de antes, sin
  comidas marcadas, se sigue contando todos los días de su estadía. El correo
  lista sus comidas «sin costo» y sin «la organización confirma el costo».

`verificar-metropolitano.js`: el GM de afuera ve el aviso, marca dos cenas y se
mandan; el IM que no se hospeda ve el almuerzo y la cena pero no el desayuno, y
manda su almuerzo; el correo del invitado con comidas. Se rompió a propósito el
desayuno del invitado sin hospedaje (quedaba a la vista), y saltó. La migración
se probó en transacciones deshechas: el GM con comidas queda en 0 con sus
comidas y su dieta, con «sí» y nada marcado se rechaza, y sin hospedaje el
desayuno se rechaza y el almuerzo pasa.

## La inscripción configurable por evento

Pedido del dueño (20/11/2026): cada evento tenía su formulario escrito a
mano —`inscripcion-metropolitano.html`, `inscripcion-jde.html`, la ventana
de `jdn-pz-2026.html` (`js/jdn-pz-inscripcion.js`), `inscripcion.html` y el
de `torneos-pareo.html`— y todos repetían lo mismo con variaciones: la
categoría por el año de nacimiento y a qué torneo va, el cierre con su
hora, qué campos se piden y cuáles son obligatorios, los valores por
defecto y los textos. Ahora hay **un solo módulo**,
`js/inscripcion-evento.js` (`window.InscripcionEvento`), que arma el
formulario con una configuración y manda con `PareoPublicar.inscribir`
(`js/pareo/publicar.js`) a la Edge Function `pareo-publicar`: queda en
`pareo_preinscripciones` hasta que quien organiza la acepta en Pareo
Integral, como antes.

- **La configuración**: `torneo` (el id publicado al que va por omisión),
  `abierta` y `hasta` (un día que entra completo), `cierre`
  (`"AAAA-MM-DDTHH:MM"`, hora de Costa Rica: desde ese minuto, cerrada),
  `categorias` (`{ nombre, desde, hasta, torneo, juegaEn }`, por AÑO de
  nacimiento; `torneo` es un id o una clave de `torneos`, que la página
  puede llenar después de buscar sus torneos), `ramaEnCategoria` («U16
  Femenino»), `campos` (`nombre.forma` `"uno"` o `"apellidos"` →
  «Apellidos, Nombre»; `nacimiento`, `sexo`, `categoria`, `institucion`
  con `defecto`, `elo`, `fide` con `buscar` y `federacion`, `nota`; cada uno
  con `pedir` y `obligatorio`), `declaraciones` (casillas obligatorias cuya
  `nota` viaja en la nota, como «afiliado a la ADAPZ»), `notaFija`,
  `conservar` (lo que se queda al inscribir al siguiente), `idioma` (`es`
  o `en`), `textos` (cualquier texto del formulario) y `privacidad` (el
  enlace del consentimiento, siempre a una página `.html` del sitio; por
  omisión `privacidad.html#torneos`). Sin nada, es el formulario de siempre
  de `torneos-pareo.html`. Con categorías por año, la fecha se pide y es
  obligatoria y la categoría ya no se elige a mano.
- **Incrustarla en una página de evento** son pocas líneas:
  `<script src="js/pareo/publicar.js">`, `js/pareo/elo-nacional.js` (si se
  busca el ID FIDE), `js/inscripcion-evento.js` y
  `InscripcionEvento.montar(contenedor, { … })` desde el archivo de `js/` de
  la página (nunca en un `<script>` escrito dentro: CSP). `prefijo` decide
  los ids (`<prefijo>-nombre`…) para que dos formularios convivan.
- **Dónde vive la configuración de un torneo, sin migración**: en
  `pareo_publicados.datos.inscripcion` (jsonb), junto a `{ abierta, hasta }`.
  Pareo la manda desde `t.inscripcionEvento` (aparte de `t.inscripcion`,
  porque la casilla «Recibir inscripciones» de `js/pareo/pagina.js` vuelve
  a escribir `t.inscripcion` entero y la borraría); `datosPublicos` solo
  pasa las claves conocidas y, sin configuración, publica `{ abierta, hasta }`
  igual que siempre. `torneos-pareo.html` la lee con
  `InscripcionEvento.desdePublicado()`.
- **La función no le cree al navegador**: `supabase/functions/pareo-publicar/inscripcion.ts`
  limpia la configuración campo por campo al publicar (`limpiarInscripcion`:
  solo claves conocidas, categorías con los años en orden y torneos que son
  un id) y, al inscribir, vuelve a comprobar el cierre con su hora
  (`cerrada`), lo obligatorio y la categoría por el año (`revisar`: la
  categoría la pone el año, de lo que llega solo se respeta la rama; una
  categoría que juega en otro torneo se rechaza). Un torneo sin
  configuración acepta exactamente lo mismo que antes. La función se
  despliega sola al entrar a `main`: hasta entonces, la de producción guarda
  solo `{ abierta, hasta }` y la página usa el formulario de siempre.
- **Se configura desde Pareo Integral** (ficha Archivos, «Inscripción
  antes del torneo» → «Configurar el formulario»; `js/pareo/inscripcion-config.js`,
  con una sola línea de enganche en `cajaInscripcion` de
  `js/pareo/pagina-publicar.js`). Ahí se pone el cierre con hora, las
  categorías por año (con «juega junto con»), si la rama va en la
  categoría, qué se pide y qué es obligatorio, la escuela ya escrita, la
  búsqueda del ID FIDE, el aviso de arriba y el idioma. Solo se guarda lo
  que se aparta del formulario de siempre (`armar()`): sin nada distinto,
  `t.inscripcionEvento` no existe y se publica `{ abierta, hasta }`.
  «Volver al formulario de siempre» la borra entera.
  - **Cada cambio se publica sin redibujar la ficha**
    (`publicarConfigInscripcion`). Con `actualizarPublicado`, la respuesta
    redibujaba la ficha y movía la caja: si llegaba mientras alguien
    escribía un año, se perdían teclas y la categoría quedaba a medias
    (la prueba lo vio fallar una de cada dos veces). Además salen de a uno:
    si llega otro cambio mientras uno va en camino, se manda una vez más
    con lo último, para que uno viejo no pise a uno nuevo. Si falla, se
    deja al camino de siempre.
  - **La caja sobrevive a los redibujos de la ficha** (abrir o cerrar la
    inscripción, por ejemplo): se recuerda por torneo publicado, con lo que
    se estaba escribiendo (una categoría sin año todavía no entra en la
    configuración, pero no se borra), abierta o cerrada y con el foco donde
    estaba.
  - **La vista previa es el formulario de verdad**
    (`InscripcionEvento.montar`), siempre abierto para ver los campos, y
    **nunca manda nada**: el envío se ataja antes de llegar al formulario.
  - Lo prueba `verificar-pareo-configurar-inscripcion.js` (con `CAPTURA=`
    guarda una imagen de la caja).
- **El ID FIDE solo** es el de la Eliminatoria JDN de Pérez Zeledón,
  generalizado (`coincideFide`, con la federación del evento). La copia de
  `js/jdn-pz-inscripcion.js` se borra cuando esa página pase al módulo.

### Migrar por edición, nunca a medio evento

**Un formulario vivo no se cambia mientras su evento recibe inscripciones.**
Cada uno pasa al módulo nuevo en su **próxima edición**, cuando se arma la
página del evento siguiente: cambiarlo a medio evento arriesga perder
inscripciones de gente que ya está llenando, y lo que se rompe en un
formulario no da ningún error. Este cambio (20/11/2026) no tocó ninguno:

- **Eliminatoria JDN de Pérez Zeledón** (`jdn-pz-2026.html`,
  `js/jdn-pz-inscripcion.js`; la eliminatoria es el domingo 22/11). En la
  próxima edición: la página busca sus torneos como hoy
  (`buscarTorneos`), llena `torneos: { U12, U20 }` y monta con
  `categorias` (U12 2015-2020 → U12; U16 2011-2014 y U20 2007-2010 → U20,
  con `juegaEn`), `ramaEnCategoria`, `cierre`, `nombre.forma: "apellidos"`,
  `sexo` obligatorio, institución «ADAPZ» por defecto, `fide.buscar` y la
  declaración de afiliado. Se borra el formulario del HTML y lo propio de
  `js/jdn-pz-inscripcion.js` (queda `buscarTorneos`, que usan los gafetes).
- **Metropolitano** (`inscripcion-metropolitano.html` y sus `js/`): no es una
  inscripción a Pareo sino a su propia base, con pago, hospedaje, delegación
  y factura. Lo que pasa al módulo en la próxima edición es lo común
  —categoría por año, cierre, ID FIDE, textos en `en`— usando las cuentas de
  `InscripcionEvento` (`categoriaDe`, `estado`, `coincideFide`); el envío
  sigue siendo el suyo hasta que Pareo reciba esos datos.
- **JDE** (`inscripcion-jde.html`, `js/inscripcion-jde*.js`): igual, sus
  reglas de categorías y modalidades se pasan a la configuración en la
  próxima edición; el resto (el Excel para Pareo) queda.
- **`inscripcion.html`** (`js/inscripcion.js`): en su próxima edición, si
  inscribe a un torneo de Pareo, se cambia por `montar()`.

Al migrar uno, su verificador sigue pasando con los mismos ids (el
`prefijo` del módulo los reproduce, como `tp-i` en `torneos-pareo.html`), y
`verificar-inscripcion-evento.js` cubre lo común.

`herramientas/verificar-inscripcion-evento.js` lo prueba con dobles de la
tabla (filtra por id), de la función y de la búsqueda de FIDE: la categoría
por el año y sus límites, el torneo de cada categoría (también desde otro
torneo), el cierre en hora de Costa Rica (un minuto antes, en el minuto, el
día «hasta» que en UTC ya es el siguiente, y el cierre que llega con la
página abierta), lo obligatorio, los valores por defecto que vuelven al
inscribir al siguiente, lo que llega a `PareoPublicar.inscribir`, la
configuración que viaja en lo publicado sin cambiar lo de antes, la función
(`inscripcion.ts`, cargada con Node) y la caja incrustada en inglés.
Rompiendo a propósito el límite de la categoría, el cierre (en UTC), la rama
obligatoria, el valor por defecto, el torneo de la categoría, el cierre en la
función o la configuración en lo publicado, salta.

## La ayuda de la Academia, una parte por rol

`ayuda.html` (tarjeta «❓ Ayuda» al final de «Tu cuenta» en los paneles del
alumno, del equipo docente, del adaptado y de quien supervisa; «Ayuda de la
Academia» en «Revisar el contenido» de administración) cuenta en pasos cortos
lo que puede hacer cada rol: **alumno, familia, profesor, coordinación y
supervisión**, y en cada uno tareas, clase en vivo, informes a la casa, puntos
y premios, torneos y cobros. Se hizo porque casi todo lo que hace el sitio
estaba escrito para Claude (estas notas) y no para la gente que lo usa, y
llegaban consultas que una guía evita.

- **No duplica la guía del profesor; la amplía.** La guía (ver «La guía del
  profesor» en `cursos-y-material.md`) sigue siendo el detalle del equipo
  docente. Las partes de profesor, coordinación y supervisión de la ayuda son
  el resumen y terminan en «Más detalle en la guía: «…»». Alumno y familia
  son nuevas: la guía no les hablaba.
- **Los enlaces a la guía van por el `id` del capítulo**
  (`<a data-capitulo="tareas" …>`), y el `#cap-N` lo escribe
  `academia-cabecera.py` (`poner_capitulos()`) con la misma cuenta que el «?»
  del encabezado. Reordenar la guía no deja un enlace en el capítulo de al
  lado; un `id` que no existe hace fallar el script.
- **La familia no tiene cuenta propia** (le llega todo al correo), y la página
  exige sesión como el resto de la Academia: su parte está escrita para leerse
  con la cuenta del alumno, o para que el profe se la explique. A quien entra
  como alumno, `js/ayuda.js` le ofrece arriba las dos partes.
- **El texto entero va en el HTML**; `js/ayuda.js` solo agrega «Empieza por
  tu parte: …» según el perfil (quien coordina: Coordinación y Profesor;
  administración «como» un rol: la de ese rol; administración a secas: nada,
  lo ve todo). Si falla, la ayuda se lee igual y no queda nunca en
  «Cargando…».
- **Cobros va con el sistema de ahora** (`mensualidades.html`, ver «Cobros,
  versión 2» en `cobros-acceso-y-tienda.md`). El apartado de cobros de la
  guía del profesor todavía describe el de antes; corregirlo es rehacer sus
  PDF.
- **Cada paso sale de lo que el sitio hace**: los nombres entre comillas son
  los de las tarjetas y botones (`js/clases.js`, `js/paginas-supervisor.js`,
  las páginas). Al cambiar el nombre de una tarjeta o un botón que la ayuda
  nombra, corregir también la ayuda.

Lo revisa `node herramientas/verificar-ayuda.js` (sin navegador): las cinco
partes con sus temas y pasos cortos, encabezados sin saltos, el índice y cada
ancla, que cada enlace a la guía apunte al capítulo que dice su texto, a qué
parte manda `js/ayuda.js` a cada rol y que la tarjeta esté en el panel de
todos. Probado que falla: con un `#cap-` corrido, un tema quitado y quien
coordina sin la parte de profesor.

## La confirmación del torneo de cierre de Campeones Colegiales

`campeones-cierre.html` (pública, con `noindex`): los estudiantes de Campeones
Colegiales 2026 confirman si van al II Torneo Campeones Colegiales, el martes
15 de diciembre de 2026 en el albergue del Estadio Nacional (lo convoca la FCA;
las bases las firma la coordinadora del proyecto). Verificador:
`node herramientas/verificar-todo.js campeones-cierre`.

- **Página propia, guardado del sistema de formularios.** El armador no sabe de
  ramas ni de buscar a alguien en una lista, así que la página es a mano; pero
  manda a `responder_formulario('campeones-colegiales-cierre-2026', …)`, la
  fila de `public.formularios` se insertó a mano (grupo «Campeones
  Colegiales», de Administrador) y las respuestas se ven, se cierran y se bajan
  en CSV en `formularios.html`, como cualquier otro. Se gana el freno de envíos
  públicos y la aceptación de la privacidad guardada sin una migración.
- **Las claves que manda la página son los `id` de esa fila**, y una clave que
  no esté ahí la base la descarta sin decir nada. Están en `CAMPOS` de
  `js/campeones-cierre.js` y copiadas en `herramientas/campeones-cierre-campos.json`;
  el verificador comprueba que coincidan y que cada envío mande solo esas.
  Cambiar una pregunta es cambiar las tres cosas (la fila, el JSON y la página).
- **La lista sale de «Información Total.xlsx» del Drive y lleva solo nombre,
  apellidos, DR y colegio** (`js/campeones-cierre-lista.js`): la hoja trae
  también correos, cédulas, usuarios y contraseñas, y esta lista está en una
  página pública. Va en orden alfabético por nombre, con un buscador que no
  mira tildes y un filtro por Dirección Regional (solo las DR que tienen a
  alguien en la lista; se combina con el buscador, y si la persona elegida
  queda fuera del filtro su selección se quita). Elegirse llena la DR y el colegio (se pueden corregir), y «No
  estoy en la lista» pide el nombre y la DR de las 27 del MEP, o escrita.
- **Pueden venir todos los inscritos, también los que se dieron de baja**: se
  pregunta si sigue en las clases y a quien se dio de baja se le dice que igual
  puede venir.
- **Tres caminos.** «Sí»: hospedaje la noche del 14 (con el adulto que se queda
  con el estudiante, obligatorio, y cuántas personas), parqueo con la placa
  (sin placa no se manda: sin ella el carro no entra), alergias y aceptar las
  bases con el uso de imagen; al final, el enlace al grupo de WhatsApp. La
  cena del 14 y el desayuno del 15 son solo para quienes se quedan en el
  albergue desde el lunes; el almuerzo del 15, para todos. Al elegir el
  hospedaje se avisa que traigan su ropa de cama: el albergue da solo la
  cama y el colchón, sin sábanas, cobijas ni almohadas. «Tal
  vez»: qué necesitaría para venir; al final, el WhatsApp de María (la
  encargada, +506 8652 1516) con el mensaje ya escrito. «No»: la razón; a las
  que pueden tener arreglo (transporte, acompañante, costo, permiso) se les
  ofrece escribirle a María.
- **El aspecto es el del afiche** (`css/campeones-cierre.css`, solo en modo
  claro): celeste, amarillo y tarjetas blancas con letra azul marino, sin el
  dibujo ni el logo. El celeste del afiche con letra blanca daba 4,10, por eso
  el encabezado usa dos azules más oscuros; los contrastes medidos están en la
  cabecera del archivo.
- El formulario no tiene fecha de cierre: se cierra en `formularios.html`.

#### La licencia de un torneo

Pedido del dueño (1/12/2026): «identificar si la persona tiene la licencia
activa; si no la tiene, debe pagar 5 mil colones adicionales que equivale a la
licencia de 1 solo torneo». El **«Procedimiento para el cobro de licencias a
los jugadores» de la FCA** (Junta Directiva, acta 262, 3/3/2025; en
fcacostarica.com, «Procedimientos») lo respalda: la licencia federativa es
obligatoria en los campeonatos oficiales y en los torneos valederos para Elo
(art. 4.1), el organizador no puede inscribir a quien no la tiene y responde
solidariamente por su pago (4.2), la anual cuesta ₡13 000 (₡10 000 antes del
15 de enero, art. 7) y vale del 1 de enero al 31 de diciembre (art. 8.a), y
para **un único torneo hay una cuota de ₡5 000 netos** (art. 8.b). Lo que
decidió el dueño:

- **Solo se ofrece la de un torneo.** La anual de 2026 pagada ahora vencería
  cinco días después del Metropolitano.
- **Quién la paga:** quien **juega por Costa Rica** (federación CRC, o sin
  federación y viene de Costa Rica) y la lista de la FCA no lo muestra activo
  (ACTIVO = NO, o su ID FIDE no aparece). **Quien juega por Costa Rica sin ID
  FIDE también la paga**: no hay cómo comprobarla.
- **Quién no:** los titulados invitados (GM, IM, WGM, que no pagan nada) y los
  **mayores de 65**, contados por año como el descuento senior (el reglamento
  los exonera, art. 7.d; para el dueño basta la fecha de nacimiento, aunque no
  hayan mandado el formulario a la FCA). Tampoco los de otra federación ni
  quien no juega.
- **No lleva IVA ni la bajan los códigos de descuento**: va aparte, después
  del IVA, y en colones va exacta (₡5 000 = $10,87 a ₡460; el monto en colones
  se ajusta como el del parqueo).

**Una sola fuente, y la que cobra es la base.** La lista oficial de la FCA
(ver «La licencia de la Federación» en juegos-y-torneos.md) se guarda en
`interno.fca_licencias` (y su fecha en `interno.fca_lista`): la carga la Edge
Function `licencia-fca` con `public.fca_licencias_cargar()` cada vez que baja
una lista nueva, y una tarea de pg_cron («licencia-fca», cada hora) le pide que
la sincronice. Una lista de menos de mil jugadores se rechaza (lista rota, no
una federación vacía). Con esa tabla:

- `metropolitano_inscribir()` decide por persona con
  `interno.metropolitano_licencia_crc()` (sin lista cargada, a quien tiene ID
  FIDE no se le cobra: no se adivina), suma `round(5000 / 460, 2)` a
  `monto_usd` y 5000 exactos a `monto_crc` después del IVA, pide el
  comprobante aunque lo demás sea gratis, y guarda `licencia_crc` y el estado
  (`licencia_fca`: `con`, `sin`, `no_aparece`);
- el **formulario** pregunta el estado con `fca_licencia_estado()` (la misma
  tabla, así que la página y la base no se contradicen), lo cobra con
  `MetropolitanoReglas.licenciaCrc()` (las mismas reglas) en su propia línea
  del total («Licencia FCA de un torneo (₡5 000)») y lo dice debajo del ID
  FIDE elegido: activa, «se suma la licencia de un torneo», «no aparece», o
  que el invitado o el mayor de 65 no la paga. Quien no tiene ID FIDE ve el
  aviso en la caja de «sin ID FIDE». **No deja mandar mientras no sabe**
  (revisando o sin conexión): la base cobraría distinto que la página;
- la **lista de inscritos** lee `licencia_fca` y `licencia_crc` de cada fila
  (ya no llama a la Edge Function): el borde y la etiqueta, el filtro y «incluye
  la licencia FCA de un torneo (₡5 000)» en el pago. **Quien no la paga no
  sale en rojo** (pedido del dueño, 21/12/2026: MET-0509, nacido en 1960 y sin
  ID FIDE, salía «⚠ Sin ID FIDE: licencia sin comprobar» y en el filtro de
  «sin licencia», aunque la base le cobró ₡0): `licenciaDe()` le pregunta a
  `R.licenciaCrc()` —las mismas reglas que cobran— como si no tuviera la
  licencia activa, y si así tampoco paga es `exento`: «✓ No paga licencia FCA
  (mayor de 65 o titulado invitado)», en verde, tenga o no ID FIDE. Lo prueba
  `verificar-licencia-fca.js` corriendo la función de la página;
- el **correo de confirmación** dice en «Licencia FCA» que el monto la incluye
  y por qué.

**El estado se pone al día, el cobro no.** Cada carga de la lista cambia
`licencia_fca` de los inscritos; el cobro se decide al inscribirse. Si alguien
paga la anualidad después (o la lista iba atrasada), tesorería le quita el
cobro a mano.

**Los ya inscritos (migración 20261201223348).** Se les sumó la licencia con
las mismas reglas: el 1/12/2026 fueron MET-0053, 0054 y 0055 (sin la licencia
activa) y MET-0082 y 0083 (sin ID FIDE); la que tenía el pago verificado
(0055) volvió a «por revisar», y cada una lleva la nota. `licencia_avisar`
deja el correo pendiente: `metropolitano_avisos_hay()` despierta a
`metropolitano-correo`, que toma un envío a la vez con
`metropolitano_licencia_aviso_tomar()` y manda `correoLicencia` (cuánto se
sumó, el reglamento, y que pague por el mismo medio y responda con el
comprobante, o con el de la anualidad si ya la tenía).

**Reemplaza la revisión por ajedrezcostarica.com** de la migración
20261201050554 (de otra sesión, que nunca llegó a `main`): leía la licencia
en la Edge Function `metropolitano-correo`, jugador por jugador, y por eso
`metropolitano_avisos_hay()` despertaba al correo cada 10 minutos sin que la
función publicada supiera revisarla. Se quitaron sus funciones
(`metropolitano_licencias_tomar`, `metropolitano_licencia_toca`) y se dejaron
sus columnas, que ahora llena la carga de la lista.

Lo prueban `verificar-licencia-fca.js` (las reglas en Node: quién paga y quién
no, sin IVA, sin descuento y exacta en colones; la migración, la función, el
formulario, la lista y el correo leídos del código) y `verificar-metropolitano.js`
(la jugadora activa que no paga, la que no la tiene y ve el aviso y la línea
del total, el IM que no la paga, el de otra federación, el sin ID FIDE de
Costa Rica y el de Panamá, y la fila de la lista). `metropolitano_inscribir()`
se probó en la base en una transacción deshecha con dos inscripciones iguales,
una sin la licencia y otra con ella: $97,87 / ₡45 020 y $87,00 / ₡40 020,
lo mismo que calcula la página. Se rompieron a propósito la regla del sin ID
FIDE y el aviso del formulario, y saltaron.
#### El contacto de la alimentación

Pedido del dueño (1/12/2026): en la caja «Alimentación» del formulario va el
contacto de la encargada, **Angie (8863-6822)**, con un enlace para llamarla
(`tel:`) y otro para escribirle por WhatsApp (avisa que abre otra pestaña), y
la aclaración de que lo que se marca **es para planificar**: dice cuántas
comidas preparar y cuáles necesita cada persona, porque a algunas se las da la
organización. Va fuera de la pregunta, así que lo ven todos los roles (también
el invitado titulado y el árbitro). `verificar-metropolitano.js` lo revisa (el
número de los dos enlaces y que en inglés no quede nada en español); se
rompieron a propósito el número del WhatsApp y una traducción, y saltaron.

## El pedido de alimentación del Metropolitano

Pedido del dueño (2/12/2026): un formulario para contratar la comida del
Metropolitano 2026 con el menú y los precios que mandó la soda, que sirva para
una persona sola o para que una madre o un padre pida lo de cada hijo.
`metropolitano-alimentacion.html` (pública, con `noindex`),
`js/metropolitano-pedido-comida.js` y `css/metropolitano-alimentacion.css`.
Verificador: `node herramientas/verificar-todo.js metropolitano-alimentacion`.

- **Es otra cosa que el menú de Angie** (ver «La alimentación es de Angie»):
  son dos proveedores distintos y van los dos (lo confirmó el dueño el
  2/12/2026). El de Angie se le pide y se le paga a ella por aparte; este se
  pide en esta página. El menú de Angie es `js/metropolitano-alimentacion.js`
  (`window.MetropolitanoAlimentacion`), y por eso el módulo de esta página se
  llama `js/metropolitano-pedido-comida.js` (`window.MetropolitanoPedidoComida`):
  los dos PR crearon el mismo archivo el mismo día.
- **Va aparte de los menús de la inscripción** (ver «Los menús de la
  alimentación»): aquellos se pagan en dólares con la inscripción; este se
  contrata después, en colones y con la soda. El menú, los precios y los días
  están en `MENU`, `PRECIO` y `DIAS` del módulo: cambiar un plato o un precio
  es cambiarlo ahí (y en las tres tarjetas de arriba de la página).
- **El menú**: desayuno (₡1 800) todos los días, tico —pinto con maduros y
  pan, con **exactamente 2** acompañamientos de cinco— o sándwich de jamón y
  queso, con café o refresco; almuerzo (₡2 800), uno de los dos casados del
  día; cena (₡2 800) del 26 al 29 —el 30 no hay—, el plato del día (cualquiera
  de los dos casados del almuerzo), hamburguesa con papas o nachos de pollo.
  **El desayuno se elige una vez por persona** y vale para los días que
  marque (decisión del dueño: no varía por día).
- **Una tarjeta por persona**, con su nombre, **sus alergias (Sí o No, y con
  «Sí» a qué: se responde siempre)**, sus comidas y su subtotal. «Copiar el
  pedido de…» trae las comidas de la tarjeta de arriba, nunca el nombre ni las
  alergias. Cada comida lleva su precio al lado del título y abajo va el
  total a cancelar.
- **Al enviar se enseña el «Recibo del pedido»** (así lo quiso el dueño: no es
  un recibo de pago, todavía no se ha pagado): cada persona con sus alergias,
  cantidad, precio y monto de cada comida, su subtotal y el total. Se imprime
  o se guarda en PDF con `window.print()`: al imprimir sale solo el recibo, con
  la marca de agua de Ajedrez Integral detrás.
- **Guarda en el sistema de formularios**, como `campeones-cierre.html`: manda
  a `responder_formulario('metropolitano-2026-alimentacion', …)`; la fila se
  insertó a mano (grupo «Metropolitano 2026», de Administrador) y los pedidos
  se ven y se bajan en CSV en `formularios.html`. Las claves están en `CAMPOS`
  y copiadas en `herramientas/metropolitano-alimentacion-campos.json`.
- **Cada lista lleva un renglón por persona** (`alergias`,
  `desayunos_detalle`, `almuerzos_detalle`, `cenas_detalle`), y no un solo
  texto con todo: `responder_formulario` corta un texto a 2000 letras y un
  pedido de cinco hijos no cabía. Una lista aguanta 30 renglones de 300 letras
  y la respuesta entera 20 KB: por eso el nombre va a 60 letras y **un pedido
  lleva a lo sumo 15 personas** (el más grande posible mide 270 letras por
  renglón y 14,7 KB; el verificador lo arma). Una delegación más grande manda
  dos pedidos.
- **El total lo calcula la página y se guarda como llegó**: el sistema de
  formularios no sabe de precios. Lo que manda es el detalle; el monto se
  puede volver a sacar de las tres cantidades (`desayunos`, `almuerzos`,
  `cenas`), que también se guardan.
- **Fecha límite: el domingo 20 de diciembre, completo, en hora de Costa
  Rica.** La página deja de enseñar el formulario desde el 21 a las 00:00
  (`CIERRE`, también si estaba abierta) y la base cierra en el mismo minuto
  (`cierra_el` de la fila). Cambiar la fecha es cambiar las dos.
- **Se paga por SINPE Móvil al 8455 4870, a nombre de Itzel Karina Rojas**
  (lo dio el dueño el 2/12/2026): va
  escrito junto al total, en la pantalla de «Pedido recibido» y en el recibo,
  que pide poner en el detalle del SINPE el nombre de quien hizo el pedido,
  para saber de quién es cada pago. No se sube comprobante: el pago se revisa
  contra la lista de pedidos.

Rompiendo a propósito el precio de la cena, el cierre (en UTC en vez de hora
de Costa Rica) y el tope de dos acompañamientos, saltaron nueve
comprobaciones. En la base se probó un envío en una transacción que se
deshace: guardó las listas y descartó una clave inventada.

#### La reapertura de los clásicos el 21 de diciembre

Pedido del dueño (21/12/2026): «abrir hoy el formulario de inscripción hasta
las 4pm hora tica, que les llegue el aviso que la inscripción cerró ayer y que
está pendiente de aprobación».

- **La base decide la hora**: `interno.metropolitano_persona()` (migración
  `20261221150234_metropolitano_clasicos_reapertura`) rechaza un clásico después
  del 20 solo desde `2026-12-21 16:00-06`. El 21 lleva el **30 % de recargo**
  de la inscripción tardía, como del 17 al 20: abrir un día después no podía
  salir más barato que inscribirse a tiempo con recargo. La lista sin recargo
  vale igual. Cambiar los torneos con el enlace (`metropolitano_torneos_cambio`)
  no se reabrió: agregar un clásico desde ahí sigue cerrado desde el 20.
- **Pendiente de aprobación**: el trigger `metropolitano_fuera_de_plazo`
  (BEFORE INSERT) deja sin aceptar toda inscripción con clásico que entra
  después del 20 y le antepone a `nota_organizacion` «Fuera de plazo: se
  inscribió el 21/12 a las HH:MM… Pendiente de aprobación». Administración la
  acepta con «Aceptada» en `metropolitano-inscritos.html` (o la anula).
- **El aviso a quien se inscribe**: `js/metropolitano-reglas.js` tiene
  `REAPERTURA` y `REAPERTURA_HASTA`; `abierto(hoy, ahora)` da `fueraDePlazo`
  solo con la hora (sin ella, el 21 los clásicos siguen cerrados, para las
  demás páginas). El formulario lo dice arriba (`#aviso-plazo`) y en la
  pantalla final (`#listo-tardia`), en los tres idiomas. El correo de
  confirmación (`metropolitano-correo`, `fueraDePlazo()`) lo deduce de
  `creado` y de `aceptada`, sin guardarlo: deja de decirlo cuando ya se aceptó.

`verificar-metropolitano.js`: el plazo a las 3:59 y a las 4:00 p. m., el 30 %
del 21, la hora y el recargo en la migración, y el aviso del correo (no sale si
ya se aceptó, si se inscribió el 20 en hora de Costa Rica o si es solo blitz).
La migración se probó en una transacción deshecha: el clásico del 21 pasa el
plazo, la fila queda sin aceptar con la nota, y la de solo blitz no se toca.

#### La reapertura del A el 23 de diciembre

Pedido del dueño (23/12/2026): «abrir el formulario para inscripción del metro
A por hoy». Solo el **A**, hasta la medianoche de Costa Rica; el B y el U14
siguen cerrados. Con las reglas del 21: 30 % de recargo y pendiente de
aprobación, con los mismos avisos.

- La base decide: `interno.metropolitano_persona()` (migración
  `20261223214317_metropolitano_reapertura_a_23_dic`). Lo que inscribe administración sigue sin
  recargo, también ese día.
- En `js/metropolitano-reglas.js`, `REAPERTURA_A` y `REAPERTURA_A_HASTA`;
  `abierto(hoy, ahora)` da `soloClasicos: ["A"]` (null los demás días) y el
  formulario pregunta por cada clásico con `recibe(t)`, no con `plazo.clasicos`.
- **El B, el mismo día hasta las 10:00 p. m.** (pedido del dueño, esa tarde: «abre
  el b con el recargo y lo cierras hoy a las 10pm»): migración
  `20261224000212_metropolitano_reapertura_b_23_dic` y `REAPERTURA_B_HASTA`; hasta esa hora
  `soloClasicos` es `["A", "B"]`. Con el U14 cerrado, el formulario no marca el B
  solo a quien también podría jugar el U14: lo elige la persona.
- **El 24, otra vez solo el A, hasta las 11:00 p. m.** (pedido del dueño,
  24/12/2026: «habilitar únicamente el torneo metropolitano categoría A […] hasta
  las 11 de la noche»), con las mismas reglas: migración
  `20261225004525_metropolitano_reapertura_a_24_dic` y `REAPERTURA_A2` /
  `REAPERTURA_A2_HASTA`. El blitz no cambia: se recibe hasta el 26.
- Agregar el A o el B desde «Mi inscripción» (quien ya está en el blitz) sigue
  cerrado, como el 21.

## El descanso pedido

La persona de pareo ve y marca estos descansos desde la Mesa del árbitro (ver «El
encargado de pareo» en `juegos-y-torneos.md`).

Pedido del dueño (21/12/2026): un formulario para pedir que a un jugador no se
le empareje en una ronda del Metropolitano 2026, que garantice que lo pide la
persona misma. Las reglas son las que fijó el dueño el 22/12/2026: **suma 0
puntos, en cualquier ronda del A, el B y el U14, las veces que se quiera, hasta
1 hora antes de la ronda y nunca si su emparejamiento ya salió**.

El primer día salió con medio punto, como mucho 2 y solo de la ronda 1 a la 7,
como «reglas comunes de FIDE»: no lo eran. Las bases del torneo no dicen nada
del descanso pedido, y sin nada en las bases vale cero (C.04.2, art. 3.3, citado
en la revista de arbitraje n.º 13). Una regla que las bases no traen se pregunta,
no se supone.

**El mínimo de 4 inscritos y 6 partidas jugadas es solo de dos premios: atleta
sordo y atleta ciego o de baja visión, en el B** (aclarado por el dueño,
22/12/2026). En las bases la frase está dentro del recuadro de los asteriscos;
leída en el texto extraído del PDF, sin el recuadro, parecía de todos los
premios, y así estuvo en la página del torneo, en el congresillo de los árbitros
y un día en el formulario de descanso. Los demás premios no tienen mínimo de
partidas. Lo revisa `verificar-metropolitano-descanso.js`.

Piezas: `metropolitano-descanso.html` con `js/metropolitano-descanso.js`;
la sección «🛌 Descansos pedidos» de `metropolitano-inscritos.html` con
`js/metropolitano-descansos-admin.js`; los plazos en `js/metropolitano-reglas.js`
(`corteDescanso`); el correo
`correoDescanso()` de `metropolitano-correo/correo.ts`; y las migraciones
`20261221203548_metropolitano_descanso_pedido.sql`,
`20261221203656_metropolitano_descanso_codigo_con_espacio.sql` y
`20261222202202_metropolitano_descanso_cero_y_sin_maximo.sql` (las reglas de
ahora) y `20261223032826_metropolitano_descanso_quien.sql` (de quién es un código),
`20261223152622_metropolitano_descanso_con_id_fide.sql` (el ID FIDE) y
`20261223163235_metropolitano_descanso_quien_con_torneo.sql` (su torneo).
Verificador: `node herramientas/verificar-todo.js metropolitano-descanso`.

- **El formulario solo empieza la solicitud: cuenta cuando se confirma desde
  el correo.** Se pide el código MET y la fecha de nacimiento del jugador (la
  tienen los 351; el documento, solo 47). Si coinciden, la base guarda la
  solicitud con un secreto de 64 caracteres y le manda un enlace
  (`metropolitano-descanso.html#c=…`) al correo de la inscripción: el del
  jugador si es mayor de edad y lo dio; si no, el de quien hizo su inscripción
  (`interno.metropolitano_principal()`). El código y la fecha están en el
  gafete y en manos de otros; el correo, no.
- **La página contesta lo mismo si el código no existe o la fecha no
  coincide** («Si los datos coinciden, te llega un correo…»). Y pasa por el freno de los envíos públicos
  (`interno.frenar_envio_publico('descanso', …)`: 40 por IP por hora, 5 por
  código al día, 200 en total por hora), para que nadie le llene el correo a
  una familia.
- **Al escribir el código sale de quién es** (pedido del dueño, 22/12/2026:
  «así saben si lo pusieron bien»): `metropolitano_descanso_quien()` da el
  nombre y **solo las iniciales de los apellidos** («✅ Es el código de Ana M.
  S.»). El completo no: los códigos van en orden y muchos son menores, y en
  «¿Quién viene?» sale completo solo quien lo aceptó. Un código que no es de un
  jugador (un árbitro, un acompañante) sale como «no hay ningún jugador», y quien
  está solo en el Blitz se entera ahí. Tiene su propio freno
  (`descanso_nombre`: 60 por IP por hora, 600 en total). Es una ayuda: si no se
  puede leer, no dice nada y la solicitud se manda igual.
- **En el mismo cuadro sirve el ID FIDE** (decisión del dueño, 23/12/2026).
  Pidió la cédula, pero de los 331 jugadores del A, el B y el U14 solo 46 dieron
  un documento: desde el 6/12 no se le pide a quien elige su ID FIDE. El ID FIDE
  lo tienen 324; los otros 7 entran con el código. Con la cédula sola, a la
  mayoría le saldría «no hay ningún jugador» escribiéndola bien, así que quedó
  «solo el ID FIDE». Lo resuelve `interno.metropolitano_descanso_numero()`:
  cinco cifras o más sin «MET» son un ID FIDE. El tope de cinco solicitudes al
  día se cuenta por jugador, se escriba uno u otro.
- **Reconocido el jugador, su torneo se elige solo** (pedido del dueño,
  23/12/2026: «para que no se equivoque seleccionando otro torneo»):
  `_quien()` da también `torneo`, los otros dos no se ofrecen y salen solo sus
  rondas con su hora. Antes, con el torneo equivocado la página contestaba «Si
  los datos coinciden…» y el correo no llegaba nunca. Si no se reconoce a nadie
  (o no se pudo leer), se elige a mano. Una ronda marcada en un torneo ya no
  pasa marcada al otro: la misma ronda tiene otra hora.
- **Abrir el enlace no confirma nada**: muestra la solicitud y confirma con el
  botón. Los antivirus y las vistas previas del correo abren los enlaces solos.
  El enlace vence a las 24 h (después hay que pedirlo otra vez) y sirve
  también para cancelar, ronda por ronda, mientras no cierre su plazo.
- **La cierra el encargado de pareo, desde su herramienta** (pedido del dueño,
  23/12/2026): «Cerrar los descansos de la ronda N», arriba, para la que sigue
  y antes de publicarla. Si publica primero, la herramienta ya pasó a la otra
  ronda: por eso la que sale se cierra sola, con lo que esa función anota en
  `centroamericano_ep_rondas` (migración `20261223164107`). «La ronda ya salió»
  de Inscritos queda de respaldo.
- **Que una ronda «ya salió» se sabe, además, por dos vías**
  (`interno.metropolitano_ronda_salio()`): administración la marca en Inscritos
  con «La ronda ya salió» (`metropolitano_descanso_cierres`), o la mesa del
  árbitro ya la leyó de chess-results (`centroamericano_lecturas`). La segunda es
  un respaldo: solo se lee cuando alguien abre la mesa, así que lo seguro es el
  botón. La lectura guarda la última ronda y sus mesas SIN resultado: con la
  lista vacía no cuenta como salida (puede ser que todavía no haya pareo, y si
  es porque terminó, la hora ya la cerró). Cerrada, no se pide, ni se confirma,
  ni se cancela; se mira al confirmar también, no solo al pedir.
- **«Una sola vez» lo garantiza la base**: un índice único de los confirmados
  sin cancelar por `(inscripcion, ronda)`, y al confirmar se bloquea la
  inscripción (`for update`). Lo que ya estaba confirmado en otra solicitud se
  deja como está.
- **El correo sale aunque los correos del Metropolitano estén frenados a
  mano** (ver «Los correos de confirmación»): lo pide la persona misma,
  y sin él no hay forma de confirmar. `interno.metropolitano_descanso_tocar()`
  llama a la función con `solo: "descansos"`, que manda únicamente estos y no
  mira el interruptor. El secreto nunca sale de la base salvo en ese correo:
  las tablas no tienen permisos para nadie y la lista del árbitro no lo trae.
- **La base no carga nada en Swiss-Manager.** El árbitro ve los confirmados en
  Inscritos, los carga a mano como bye de 0 puntos y marca «Cargado en
  Swiss-Manager». Ahí mismo anota los que se piden en la mesa (con la
  identificación a la vista: van confirmados y sin mirar el
  plazo) y anula los que haga falta.
- Los plazos están dos veces —en la base (`interno.metropolitano_descanso_corte`)
  y en `js/metropolitano-reglas.js`, para apagar las rondas cerradas en la
  pantalla—, así que el verificador los compara ronda por ronda. Si cambia el
  horario, se cambian los dos. La página va solo en español.
- Las columnas de quién anotó, anuló o cargó un descanso ponen null al borrar
  esa cuenta, y el descanso se borra con su inscripción
  (`20261221211856_metropolitano_descanso_claves_al_borrar.sql`): la primera
  migración las dejó sin `on delete` y lo atajó `verificar-borrar-cuenta.js`.

## Pareos y partidas del Metropolitano

`metropolitano-pareos.html` (pública) enseña los pareos por ronda, la
clasificación y las partidas, con las hojas y los colores de las bases.
`metropolitano-publicar.html` (solo administración) decide qué se ve ahí.

- **Nada sale hasta que administración lo elige.** Por torneo: todas las rondas
  (las nuevas salen solas), solo las marcadas o ninguna; y aparte resultados,
  Elo, federación y clasificación. Vive en `metropolitano_pareos.publico`,
  separado de `metropolitano_transmision.publico`, que es lo que se ve debajo de
  las cámaras: son dos decisiones distintas.
- **Lo apagado no sale del servidor.** La página pide `accion: "pareos"` a
  `metropolitano-chess-results`, y la función lee de la base qué está publicado
  (no hace caso a lo que diga el navegador) y omite el dato. El ID FIDE nunca
  sale. Los pareos se leen de chess-results: no se copian a mano, y si
  chess-results no contesta, la página lo dice y las partidas siguen.
- **Las partidas** (`metropolitano_partidas`) se pegan en PGN, se abren de un
  archivo o se traen, terminadas, de la transmisión de Lichess. Se comprueban
  con chess.js en la página y la base vuelve a revisar su forma. Se
  guardan **ocultas** y se muestran una por una o todas las del filtro. Hay una
  sola por torneo, ronda y mesa (índice único): volver a guardarla la corrige y
  conserva si estaba a la vista.
- **Son 55 tableros en transmisión** (dato del dueño, 25/12/2026). La vista de
  partidas enseña una ronda a la vez (todas juntas eran 95 000 px en el
  celular); el buscador sí busca en todas. Guardar acepta 200 de una vez, y
  las 9 rondas completas pesan unos 71 KB comprimidos.
- **Pantalla completa** (pedido del 25/12/2026, para proyectar): un botón en la
  página y otro en la ventana de la partida. La clase `.mp-completa` en `<html>`
  quita encabezado, portada y pie y pone las mesas en columnas; aparte se le
  pide la pantalla al navegador para la PÁGINA entera, no para un pedazo. Con
  una partida abierta, la página entra a la capa de arriba después que la
  ventana y la taparía: por eso, al cambiar, se vuelve a abrir. El iPhone no da
  pantalla completa: ahí llena la ventana, y se sale con el botón.
- **En pantalla completa el pareo entero cabe sin bajar** (pedido del
  26/12/2026). `ajustar()` prueba de 1 a 5 columnas y deja la letra más grande
  con la que todo entra, midiendo la página de verdad; se repite al cambiar de
  ronda, al buscar, al llegar datos nuevos y al cambiar el tamaño. Si la letra
  baja de 15 px, quita la federación y el Elo para que el nombre se lea. Cada
  mesa va en un solo renglón, todas del mismo alto, con el título, el nombre y
  el Elo en su columna: con los nombres partidos en tres renglones se veía
  desordenado (foto del dueño, 26/12/2026, 23 mesas en una portátil). En una
  pantalla donde ni a 9 px cabe (un celular), queda la lista que se baja.
- **Reloj gigante** (pedido del 26/12/2026): un botón que llena la pantalla con
  la hora de Costa Rica, la fecha y cuándo empieza la ronda que se estaba viendo.
  La hora se compara con la del servidor (cabecera `Date`) y se corrige si la de
  la computadora se aparta más de un segundo. «Volver a los pareos» sigue en
  pantalla completa; Escape sale de las dos cosas.
- La tabla de partidas no la lee el público: `metropolitano_pareos_publico()`
  devuelve solo las visibles.
- El tablero es `js/visor-linea.js` y lo que dibujan las dos páginas está en
  `js/metropolitano-pareos-dibujo.js`. La ficha de arriba de la partida usa las
  piezas de una mesa: en el celular hay que quitarle las columnas de la lista, o
  el resultado se sale (pasó).
- Están solo en español; las fichas en inglés y francés de
  `metropolitano-2026.html` lo avisan.

Verificador: `verificar-metropolitano-pareos.js`.

## Las conferencias del Metropolitano

Pedido del dueño (22/12/2026), con los afiches: una página con su ficha en la
del Metropolitano y un formulario para inscribirse a las conferencias
magistrales. `metropolitano-conferencias.html` (pública, con `noindex`) y
`js/metropolitano-conferencias.js`. Verificador:
`node herramientas/verificar-todo.js metropolitano-conferencias`.

- **Son tres, presenciales** (afiches nuevos, 22/12/2026; antes eran dos, y la
  2 era la del 31 a las 9:00): la 1, el viernes 25 a las 3:00 p. m., «Leyendo
  las intenciones del rival», del Maestro FIDE David Girón; la 2, el domingo 27
  a las 3:30 p. m., «Cómo acompañar a tu hijo ajedrecista», para padres de
  familia, de la WIM Tania Hernández; la 3, el jueves 31 a las 10:00 a. m.,
  «Puntos críticos de la partida», del Maestro Internacional Jorge Girón
  Rendón. El afiche de la 2 no dice el lugar: se dejó el Estadio Nacional, como
  la portada. Si cambia algo: el afiche, los textos de la página, la ficha en
  los tres idiomas, `CONFERENCIAS` y la fila (`campos` y `cierra_el`).
- **Lo que no han dicho no se inventa**: ni el salón, ni el cupo, ni cuánto
  duran (en el calendario se aparta una hora).
- **Por persona: ₡7 500 la 1 y la 3, ₡5 000 la 2, y ₡10 000 la 1 y la 3
  juntas** (los precios los dio el dueño, 22/12/2026). La promoción la dio
  cuando solo existían las del 25 y el 31, así que quedó para esas dos y la de
  Tania se suma aparte: las tres, ₡15 000. Es una lectura nuestra; si dice otra
  cosa, `PROMOCION` en el módulo y los textos de la página. El total lo calcula
  la página y se guarda como llegó (`total_crc`).
- **Se le paga a Unlimited Chess** (SINPE o IBAN, a nombre de Pamela Maria
  Salas Torres), no a la FCA ni a la academia. La imagen que mandaron trae
  también la cédula: no se publica, porque para pagar no hace falta.
- **El comprobante es obligatorio** y va con `js/adjuntos.js` al bucket
  `formulario-adjuntos`, en la carpeta del `id` de la fila (`FORMULARIO`).
- **El formulario no se ve en la página: se abre en una ventana encima**
  (pedido del dueño, 22/12/2026), con «Inscribirme», con el botón de cada
  conferencia (que la deja marcada) o con `#inscribirme`. «Atrás» del celular
  la cierra sin salir de la página; un clic afuera no, para no perder de vista
  un formulario a medio llenar. Lo escrito queda al volver a abrirla.
- **Las patrocina Unlimited Chess Costa Rica** (pedido del dueño, 22/12/2026):
  su logo va en la portada de la página, que es siempre blanca, así el rojo se
  lee también en modo oscuro (`img/metropolitano-2026/unlimited-chess.png`,
  recortado del que mandaron, sin cambiarle nada más).
- **Guarda en el sistema de formularios**, como la alimentación: el slug es
  `metropolitano-2026-conferencias`, la fila se insertó a mano y las
  respuestas se ven y se bajan en `formularios.html`. Las claves están en
  `CAMPOS` y copiadas en `herramientas/metropolitano-conferencias-campos.json`.
- **Una inscripción dice cuántas personas van** (de 1 a 10): para apartar los
  campos hay que sumar esa columna, no contar respuestas.
- **Cada conferencia se cierra en la página a la hora en que empieza**; la base
  cierra el formulario entero con la segunda (`cierra_el`).
- No manda correo de confirmación, y la pantalla final lo dice; ofrece el
  archivo para el calendario.

#### El QR del gafete, limpio y en vectores

Pedido del dueño el 25/12/2026: el QR del gafete del Metropolitano «no se
leía bien al imprimir». Era el QR de `gafetes.html`: corrección H, la marca
blanca al centro, puntos redondeados y unidos, 17 mm de lado, y en el PDF
iba **dentro del JPEG del fondo, a 300 dpi**. Con direcciones de 109
caracteres de mediana y hasta 153 (con parqueo), salían 49 a 65 cuadritos:
cada uno de 0,24 a 0,31 mm, tres píxeles con la compresión JPEG encima, y la
tinta de casa los juntaba.

- **`dorso.qrLimpio`** (`js/gafetes-dibujo.js`, `trazosQr()`): cuadritos
  rectos, sin marca ni marco, con el margen blanco de **cuatro cuadritos**
  que pide el estándar, y en los **trazos**, como las letras: en el PDF va en
  vectores, nítido en cualquier impresora; en el fondo queda solo su blanco.
  La pantalla, la imagen del correo y el PDF lo dibujan igual (los trazos se
  pintan en las tres).
- **`dorso.qrNivel: "M"`**: 37 a 53 cuadritos. Con L serían 33 a 45, pero M
  aguanta una mancha o el reflejo del portagafete; en la prueba, L solo
  ganaba un caso.
- **`qrEscala` 1,6** (antes 1,25): unos 22 mm de lado; el horario se achica
  lo justo y se sigue leyendo.
- **Se midió, no se miró**: el dorso del PDF a 600 dpi, emborronado (0 a
  0,20 mm, la tinta que se corre) y achicado (8, 5 y 4 píxeles por mm, el
  celular de lejos), leído con jsQR. El viejo se leyó en 1 de 24 casos; el
  nuevo, en 20 de 24 (todos los típicos salvo el peor; el de parqueo, el
  más largo, falla solo con borrón fuerte).
- Los otros gafetes (`gafetes.html`, PZ) no cambian: sin `qrLimpio` siguen
  con el de antes.
- `verificar-metropolitano.js` comprueba que el QR va en los trazos y no en
  el fondo, y que se sigue leyendo.

#### El dorso del Metropolitano, sin correr

El mismo día el dueño imprimió la hoja del B y la miró a contraluz: el
dorso caía 2 a 3 mm a la derecha del frente (las líneas de corte del dorso,
2 mm; la franja del horario, 3 mm), y de alto calzaba. Los −2,5 de
`dorsoX` eran la medida de la PZ en 5,5 × 9,5; en el del Metropolitano
sobraban. `SALIDA_CASA` queda con `dorsoX` 0. Si otra impresora lo corre,
se vuelve a medir con una hoja a contraluz: `dorsoX` positivo corre el
dorso a la izquierda visto de frente.

