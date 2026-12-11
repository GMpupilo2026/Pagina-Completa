# La clase en vivo

Notas de diseño para Claude, sacadas del CLAUDE.md de la raíz: sesion.html: el tablero, la videollamada, el registro de la clase, la ficha presencial y el chat.
El índice de todos los temas y las reglas que valen para todo el sitio
están en `CLAUDE.md`.

## La clase en vivo: el material del profesor no es el de la clase

En `sesion.html` el profesor tiene delante cosas que la clase NO ve —el PDF que
está leyendo, la lección del curso que está dando— y una sola cosa que la clase
sí recibe: **la posición del tablero**. Esa es la línea, y las dos herramientas
que traen material a la clase la respetan igual.

- **La lección del curso es suya, no de la clase.** "📚 Curso" abre una lección
  de `cursos/protegido/<curso>.html` debajo del tablero **solo en su pantalla**
  (`abrirLeccionLocal`), como el PDF. Antes se sincronizaba por
  `game_state.shown_curso`/`shown_leccion` y la veían todos: el alumno tenía
  delante el temario entero de la lección, **con las respuestas de sus
  ejercicios**, mientras el profesor apenas iba por el primer diagrama. Las dos
  columnas quedaron **sin uso** (no se borraron de la tabla: quitarlas obligaría
  a una migración para nada) y lo único que se sigue haciendo con ellas es
  **dejarlas en null la primera vez** que se abre la clase, para que a nadie con
  la página anterior cargada le quede una lección abierta de antes.
- **Lo que sí viaja es cada posición, una por una.** Cada diagrama de la lección
  —y cada partida y cada ejercicio— trae un botón **"📥 Al tablero de la clase"**
  que transmite **la posición que el profesor está viendo en ese momento**, no
  la inicial del diagrama: `js/finales-100.js` y `js/curso-partidas.js` publican
  en `data-fen-actual` la posición de cada repintado (`publicarFen`), así que
  recorrer la línea y pulsar el botón manda la jugada 12 y no la 0. Mandar
  siempre la inicial no da ningún error — se transmite una posición, solo que la
  que no era.
  - **Los diagramas FIJOS también lo llevan.** Los de «Desequilibrios de
    material» son un dibujo con su pie (`.cp-static`), sin visor que publique
    nada, así que traen la FEN escrita en el HTML en el mismo `data-fen-actual`,
    sacada del archivo de datos del curso y comprobada pieza por pieza contra el
    dibujo. Sin ella eran lo único de la lección sin botón, y eso no daba ningún
    error. El botón va debajo del pie, en su misma columna.
  - El botón se pone con un `MutationObserver`, no recorriendo la lección una
    vez: los visores del curso se construyen **cuando se ven** (los `<details>`
    cerrados esperan a abrirse), así que el que aparezca después se quedaría sin
    él. Mismo patrón que `js/coordenadas-tablero.js`.
  - Hay posiciones de curso que son **ilustraciones y no partidas** (una del
    mapa de los finales tiene un peón y un solo rey, sin rey negro): no se
    pueden poner en un tablero en vivo, y el aviso de por qué va **dentro del
    panel de la lección**, no solo en la franja de estado de arriba — para
    llegar a ese botón hay que tener la lección delante, o sea la franja fuera
    de la pantalla.
- **Las tres puertas que ponen una posición en el tablero escriben por la misma
  función**, `aplicarPosicionEnClase()`: "✅ Aplicar posición" del editor, el
  botón de cada diagrama del curso y el de Táctica. Si cada una armara su propio
  `update`, la que se olvidara de limpiar las variantes o de quitarle el control
  al alumno dejaría la clase con un resto de la posición anterior — y eso no da
  ningún error, el tablero simplemente no se comporta igual según por dónde
  entró la posición. La validación va aparte, en `motivoPosicionInvalida()`: son
  las tres posiciones que chess.js carga sin quejarse y que **rompen a Stockfish
  para el resto de la sesión** (sin rey, con peones en la primera o la última
  fila, con el rey que no le toca mover en jaque).

### La videollamada: el tablero es la pizarra, no la clase

En `sesion.html` se ve la posición, pero la voz va por Meet, Zoom o Teams, y ese
enlace viajaba por WhatsApp antes de cada clase. El panel (`clases.html`) lleva
el botón **al lado de «Sesión en vivo»**, dentro del mismo grupo «Clase en vivo»
y no dentro de la tarjeta: un `<a>` dentro de otro `<a>` no es HTML válido y el
lector de pantalla anunciaría dos destinos donde se ve uno.

- **Se probó guardarlo como una columna de `profiles` y se descartó**, así que
  no se vuelve a intentar: `profiles.enlace_llamada` existió unas horas y se
  quitó (`quitar_profiles_enlace_llamada`). La RLS es por FILA y no por
  columna, y `profiles_select` le deja al alumno ver la fila entera de
  cualquiera de sus profesores — o sea que ahí el enlace le llega SIEMPRE y el
  «solo con la clase abierta» lo dibujaría únicamente la pantalla, que se salta
  desde la consola. En una tabla aparte esa condición ES la política.
- **El enlace es del PROFESOR, no de la clase**, y eso no es comodidad:
  `class_sessions` se crea con un botón o al mandarse una posición, sin pasar
  por ningún formulario, así que un `enlace_video` por clase se quedaría en
  null casi siempre y el botón no se desbloquearía nunca.
  No daría ningún error: un candado para siempre y nadie sabría por qué. Vive en
  `public.profesor_videollamada` (una fila por profesor y grupo) y se pone una vez, en
  **`configuracion.html` → «Videollamada de tus clases»**, que es la única
  pantalla que lo escribe.
- **Una sala POR GRUPO, y una general de respaldo.** Un profesor da clase en
  varias sedes y cada una tiene la suya: con un solo enlace, el de SJ le
  llegaba también a los de CENFO y entraban a la clase que no era. La tabla
  lleva una fila por `(profesor, grupo)` y el grupo vacío es «para todas mis
  clases». El reparto lo hace `mis_clases()`: la sala del grupo del alumno si
  su profesor puso una, y si no la general.
  - **Se reparte por `profiles.grupo` y no por subgrupo**, a propósito: el
    grupo es UNO por alumno, así que no hay dos salas que puedan
    disputárselo. Un subgrupo puede tener al mismo alumno en dos listas y
    habría que inventar un desempate — y el que perdiera mandaría a alguien a
    la llamada de otro grupo sin que nada fallara.
  - **El grupo se ELIGE de una lista, no se escribe**
    (`grupos_de_mis_alumnos()`, que además dice cuántos alumnos suyos hay en
    cada uno): un enlace guardado para «Cenfo» cuando sus alumnos están en
    «CENFO» no le llega a nadie nunca, y el profesor lo ve guardado y cree que
    está.
  - **Al alumno no le llega la lista de salas de su profesor**, solo la suya y
    la general: la política lo filtra por `mi_grupo()`. Con la de otro grupo a
    la vista podría colarse en una clase que no es la suya, y no haría falta
    ni saber SQL.
  - **Quitar una sala filtra por profesor Y grupo.** Con el filtro de menos se
    borrarían las de todas sus sedes de una vez, y la pantalla se vería igual
    de bien — por eso al quitar se vuelve a LEER en vez de tachar la fila en
    pantalla.
  - En el panel, quien da clase ve **una tarjeta por sala** con el grupo
    escrito, no un botón con menú: a las tres de la tarde hay que poder
    apretar «SJ» sin pensarlo. Con más de una, la tarjeta de «Sesión en vivo»
    deja de estirarse (`sm:items-start`), o quedaría media pantalla en blanco.
- **El candado lo hace cumplir la RLS, no la pantalla.** La política de select
  solo le entrega el enlace al alumno **mientras ese profesor tenga una clase
  abierta** (`es_mi_profesor(profesor_id) and clase_abierta_de(profesor_id)`).
  Por eso `mis_clases()` pudo ganar la columna `videollamada` sin repetir la
  condición: es `SECURITY INVOKER`, así que el left join pasa por esa política y
  sin clase la columna llega en null. La regla se escribe UNA vez y no se puede
  saltar desde la consola.
- **El enlace es texto ajeno que se va a ABRIR.** Un `javascript:` en un href se
  ejecuta con la sesión de quien lo toca — la misma regla que el nombre de un
  alumno en Informes. Se comprueba en `js/videollamada.js` con `new URL()` (solo
  `https:`, sin espacios) y otra vez en el CHECK de la tabla: la del navegador
  explica qué está mal, la de la base es la que no se puede saltar. Ese módulo
  está escrito una sola vez porque lo usan las dos pantallas.
- **Los cuatro estados dicen POR QUÉ.** «Se abre cuando tu profe empiece la
  clase» y «Hay clase, pero tu profe todavía no puso el enlace» no son lo mismo:
  el primero se arregla solo y el segundo no, y decir lo mismo dejaría al alumno
  esperando algo que hoy no va a pasar. Bloqueado va sin `href` y con
  `aria-disabled`, como los accesos apagados de la grilla: no promete ningún
  destino, pero se alcanza con Tab (ver «Un acceso apagado no es un enlace
  gris»). Y va con fondo gris y borde en vez de `opacity`, que sobre
  el blanco de la tarjeta de al lado dejaba la nota casi ilegible.
- **De quién es la llamada va escrito** («Con Karina Rojas»): con varios
  profesores el botón puede llevar a la clase de otro, y eso no se adivina.
  `claseConLlamada()` prefiere **la clase que el alumno está mirando** (la del
  selector) aunque no traiga enlace — mandarlo a la llamada de otro profesor
  porque esa sí lo traía es meterlo en la clase que no era, y se ve perfecto.
- **Al profesor no se le bloquea nada**: él entra a la llamada ANTES de que la
  clase exista, así que un candado ahí le cerraría la puerta por la que tiene
  que entrar primero. Sin sala puesta, su botón lleva a Configuración.
- **El botón se desbloquea con la clase de CUALQUIERA de sus profesores**, así
  que hay un canal de Realtime por profesor: el de siempre va filtrado por
  `boardOwnerId` y con dos profesores el candado se quedaría puesto hasta
  recargar, sin que nada fallara.

**Al tocar el botón, `js/videollamada.js` o la tarjeta de Configuración, correr
las dos**: `node herramientas/verificar-panel.js` (el botón, sus cuatro estados
y que un enlace que no se debe abrir no llegue a ningún href) y `node
herramientas/verificar-videollamada.js` (que la tarjeta sea de quien da clase,
que un enlace malo no viaje y que se guarde con el id de quien guarda). Las dos
con el sitio en localhost:8777 y playwright. Está probado que fallan de verdad:
quitando la comprobación del enlace saltan tres comprobaciones en una y ocho en
la otra.

Comprobado impersonando roles en SQL: la profesora guarda su sala y se le
quitan los espacios; su alumno **no ve ninguna fila** sin clase abierta y
`mis_clases()` le da `videollamada` en null; con la clase abierta la ve; su
update sobre la sala ajena cambia **0 filas**; otro profesor que no es su
profesor recibe **0 filas**; y `javascript:`, `http://` y un enlace con espacios
los rechaza el CHECK.

### La llamada de voz de la clase

La pidió el dueño el 17/11/2026: «un Meet propio adaptado a ciegos». Para un
alumno ciego lo difícil de Meet no es Meet: es tener la llamada en una pestaña y
el tablero en otra, saltar entre las dos con el lector de pantalla —el foco se
pierde en cada salto— y que los anuncios de las dos se pisen. Ahora la voz va
**en la misma página que el tablero**, en la caja «🎧 Llamada de la clase»
(`#llamada`, `js/clase-llamada.js`), por **LiveKit** (el servidor de audio, en
la nube). El botón de Meet/Zoom de siempre se queda: es otra puerta, no se
reemplaza.

- **La llamada la abre el profe, y al terminarla se cierra para todos.** Lo
  pidió el dueño con la llamada ya en uso: «que a los estudiantes les salga
  solo si el profesor la activa» y «si el profesor la cierra, que a todos
  también». Al alumno la caja no le sale hasta que el profe toca «🎧 Abrir la
  llamada a la clase» (que además lo hace entrar); el profe no tiene «Salir»
  sino **«Terminar la llamada»**, que la cierra para todos: a cada alumno la
  caja se le esconde, sale de la sala y se le dice («Tu profe terminó la
  llamada de la clase»), en la región viva de la clase (`#clase-voz`), porque
  la de la caja se va con ella.
  - Se guarda en `game_state.llamada_sesion` (migración
    `llamada_la_abre_el_profe`): la clase en la que el profe la abrió. **Está
    abierta si es la clase abierta de ahora** (`llamadaAbierta()` en
    `sesion.js`): una clase nueva arranca con la llamada cerrada sin limpiar
    nada, también si la clase se cerró sola. Viaja con `game_state` por
    Realtime, así que al alumno la caja le aparece y desaparece al instante.
  - Solo la escribe el profe: `protect_game_state_teacher_columns()` se la
    devuelve a cualquier otro. Y no es solo la pantalla: sin la llamada abierta
    `llamada_de_la_clase()` no le da pase al alumno, y con la llamada terminada
    «sincronizar» saca de la sala a todos menos al profe.
  - Si al profe se le cierra la pestaña o se le cae la conexión, la llamada
    **sigue abierta**: solo la cierra «Terminar la llamada» (o cerrar la
    clase). Un corte no deja a la clase sin voz.
  - Comprobado impersonando roles en SQL: con la llamada cerrada el alumno
    recibe null; el profe la abre y la ve abierta; abierta, el alumno entra; el
    alumno no la puede cerrar.
- **Quién puede hablar lo elige el profe: «Con turno», «Todos» o «Nadie».**
  Lo pidió el dueño en dos mensajes seguidos: «¿se puede que hablen varios a
  la vez?» y «que el profesor pueda bloquear que los estudiantes puedan
  hablar, para tener mayor control». Son tres estados de lo mismo, así que van
  en UNA columna, `game_state.llamada_modo` (`turno`, `libre`, `bloqueada`, con
  su CHECK), y no en dos interruptores que podrían contradecirse (libre y
  bloqueado a la vez). Se probó primero un `llamada_libre` booleano
  (migración `llamada_microfono_libre`) y se reemplazó minutos después, antes
  de que lo usara ninguna página (`llamada_quien_puede_hablar`).
  - **Con turno** (siempre al abrir la llamada): habla quien tiene el turno.
    **Todos**: cualquiera de los que están. **Nadie**: ningún alumno, aunque
    tenga el turno; solo el profe. Lo hace cumplir el servidor con la misma
    regla en el pase y en «sincronizar» (`puedeHablar()` de la función).
  - Solo vale con la llamada abierta en esta clase, solo lo pone el profe
    (`protect_game_state_teacher_columns`), y abrir o terminar la llamada lo
    vuelve a «turno»: una llamada nunca arranca con todos hablando ni
    bloqueada.
  - Al alumno se le dice cada cambio («Tu profe bloqueó los micrófonos: por
    ahora solo habla el profe», «…abrió el micrófono para todos…», «…volvió
    al turno…»), y con «Nadie» Alt+M le recuerda por qué no puede. El
    micrófono no se enciende solo con «Todos»: lo enciende cada uno.
  - En la caja del profe son tres botones parejos debajo del micrófono; el
    elegido lleva `aria-pressed`, el «✓» escrito y el color de acento (el
    color acompaña, nunca va solo).
  - Comprobado impersonando roles en SQL: con la llamada cerrada el modo
    vuelve a «turno»; abierta, el alumno ve el modo que eligió el profe; un
    modo inventado lo rechaza el CHECK.
- **La caja va DEBAJO del tablero**, después del turno y del tiempo para
  pensar, no arriba con la franja de la clase: arriba empujaba el tablero y en
  el celular dejaba de entrar entero sin bajar (`verificar-clase-movil.js`
  saltó: el tablero ya arrancaba a 228 px, con el tope en 240). Con lector de
  pantalla se llega por su título, y los atajos sirven desde cualquier lado.
- **Se probó antes fuera del sitio** (fase 0, una página local con su propio
  servidor): se oyó bien, y ahí se eligieron los atajos y los anuncios.
- **Solo voz.** El pase deja publicar únicamente el micrófono
  (`canPublishSources`): ni cámara ni compartir pantalla, que a un alumno ciego
  no le sirven y en una clase de menores son un riesgo de más.
- **La palabra es el turno de la clase, no otra cola.** Puede hablar el profe y
  quien tiene `game_state.elegido`: el «🗣️ Darle la palabra» de la mano
  levantada, o el sorteo (ver «La participación oral»). La mano es la misma de
  la clase (la presencia). Una segunda cola de manos para la llamada se
  desincronizaría sin que nada fallara —la mano levantada en una y la palabra
  dada en la otra—, y el turno ya queda anotado en `clase_elegidos`. Por eso
  **no hay tabla nueva ni trigger de auditoría**: lo que reparte el permiso de
  hablar ya está protegido (`protect_game_state_teacher_columns`: solo un
  profesor cambia `elegido`, y la RLS solo en SU tablero) y anotado.
- **Quien lo hace cumplir es el servidor de LiveKit, no la página.** La Edge
  Function `clase-llamada` firma el pase con `canPublish` según el turno, y con
  «sincronizar» le cambia el permiso a cada uno en la sala (y saca de la sala a
  quien el profe sacó de la clase, `clase_sacados`). `js/sesion.js` llama a
  `llamada.sincronizar()` después de `darTurno()` y de `terminarElegido()`, y
  `js/clase-sacar.js` después de sacar a alguien: aunque el profe no esté en la
  llamada, porque un alumno puede estar esperando la palabra.
  - El permiso lo decide `public.llamada_de_la_clase(p_profesor)` (migración
    `llamada_de_la_clase`), llamada **con el token de quien pide**, nunca con
    la clave de servicio: pasa por la RLS y por `antes_de_cada_pedido()`, así
    que la verificación en dos pasos a medias corta antes. Contesta null si no
    hay clase abierta, si quien pide no es el profesor (`role = 'profesor'`:
    quien administra no da clase) ni alumno suyo, o si lo sacaron.
  - **La sala ES la clase abierta** (`clase-<id de class_sessions>`): sin clase
    no hay llamada, y el pase de la clase de ayer no entra a la de hoy.
  - Comprobado impersonando roles en SQL (en una transacción que se deshizo):
    sin clase, null; el profe, `profe` con su sala; la alumna con el turno, con
    la palabra; el otro alumno, sin ella; el alumno de otro profe, null; el
    sacado, null (y el profe lo ve en `sacados`); `anon`, sin permiso de
    ejecutarla.
  - Comprobado contra el servidor de LiveKit de verdad: el pase firmado a mano
    entra sin poder hablar; «sincronizar» le da la palabra, no repite un cambio
    que ya está, se la quita al terminar el turno y saca de la sala al sacado.
- **LiveKit CONTESTA en snake_case** (`can_publish`) aunque acepte `canPublish`
  al pedir. Leyendo solo uno, cada «sincronizar» volvía a cambiar a todos. Y la
  fuente del micrófono se escribe `microphone` en el pase y `MICROPHONE` en
  Twirp (el nombre del enum de protobuf).
- **Sin librería de LiveKit en la función**: el pase es un JWT HS256 y las
  tres llamadas (la lista, cambiar un permiso, sacar) son POST de Twirp, hechos
  con Web Crypto y `fetch`. En la página sí: `js/vendor/livekit-client.js`
  (2.23.0, en `herramientas/lib/librerias-vendor.js`), **pedida recién al tocar
  «Entrar a la llamada»**: pesa 600 kB y la mayoría de las clases no la usa.
- **El micrófono no se enciende solo** al recibir la palabra: se dice («Tu
  profe te dio la palabra: enciende el micrófono con Alt M») con un sonido, y lo
  enciende quien la recibió. Abrirle el micrófono a un menor sin que lo decida
  él no lo hace la página. Al terminar el turno el servidor lo apaga, y se dice.
- **Atajos con Alt solo y la tecla física** (`e.code`): Alt+M micrófono, Alt+Y
  la mano (alumno), Alt+Q quién está, Alt+W quién habla. Ctrl+Alt no, porque en
  el teclado español es AltGr (Ctrl+Alt+Q escribe «@»); Alt+Mayúsculas tampoco,
  que en Windows cambia el idioma del teclado; Alt+X tampoco, que el tablero
  accesible ya usa. Salir no tiene atajo, a propósito: colgar sin querer cuesta
  más que buscar el botón.
  **Probados con NVDA el 17/11/2026** en la página de prueba de la fase 0, en
  modo navegación y en modo foco: los cuatro llegan a la página y no chocan
  con el lector.
- **Quiénes están se ve en una lista, siempre en el mismo orden**: tú, el
  profe y los demás por nombre (`localeCompare` en español, sin distinguir
  mayúsculas), con «profe», «con la palabra» y «hablando» escritos al lado. En
  el orden en que fueron entrando, cada reconexión movía a alguien de lugar.
  «Quién está» (Alt+Q) lo dice en ese mismo orden. La lista NO es región viva:
  lo que cambia ya se anuncia, y repetir la lista entera a cada rato tapaba la
  clase. Los botones van con el micrófono a todo lo ancho, «Quién está» y
  «Quién habla» parejos debajo, y «Salir de la llamada» aparte: de a cuatro o
  de a dos, en el celular «Micrófono apagado» se partía en dos renglones y las
  filas quedaban disparejas. En el celular miden 44 px de alto.
- **Todo se dice en la región viva de la caja** (`#llamada-estado`): entrar y
  salir (con un sonido corto), la palabra dada o quitada, la conexión mala, la
  reconexión, «Tu profe te sacó de la llamada». «Activar voz» la lee sola.
- **Mientras la voz de la página dice una jugada** (`speechSynthesis`: «Activar
  voz», el recuadro adaptado), la llamada baja al 30 %, para que la voz del
  profe no la tape. Con lector de pantalla eso no se puede medir desde la
  página: ahí van los audífonos, y lo dirá la prueba con NVDA.
- **El micrófono solo se permite en `/sesion`** (`Permissions-Policy` en
  `_headers`, con el mismo truco de la cámara), y `*.livekit.cloud` va en
  `connect-src`. LiveKit está en la lista de proveedores de `privacidad.html`:
  la voz no se graba.
- **Quién no la tiene**: quien observa (mira, no habla), la vista previa, el
  proyector y el control remoto (otra ventana de la misma clase). Los invitados
  sin cuenta tampoco, por ahora: no tienen `auth.uid()` para el permiso.
- **Secretos de la función** (Supabase › Edge Functions › Secrets):
  `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. Sin ellos contesta
  503 y la caja dice «La llamada de la clase todavía no está disponible».

#### La grabación de la llamada

La pidió el dueño el 17/11/2026: «guardar de forma automática el audio de la
clase cuando se hace una llamada», para que los alumnos repasen. Antes de
programarla **aprobó tres cosas que cambian lo que el sitio promete**: el
permiso de cada familia, 90 días con quién escucha, y el texto de privacidad
(sin nombrar el servicio de almacenamiento ni decir para qué más la usa el
profe: lo pidió así).

- **Se graba en el navegador del profe, no en el servidor.** LiveKit cobra la
  grabación por minuto; la página del profe ya recibe todas las voces, así que
  las junta en un `AudioContext` y las graba con `MediaRecorder` (Opus, 32
  kbps: una hora pesa unos 15 MB). Costo extra: solo el almacenamiento.
  - **Por partes de 5 minutos** (`PARTE_MS`): cada parte es un archivo entero
    que se escucha solo, la siguiente arranca antes de cerrar la anterior (no
    se pierde ni un segundo entre partes), y si al profe se le cierra la
    pestaña se pierde como mucho la última. Se suben al bucket privado
    `clase-grabaciones` (`<profe>/<clase>/…`) y se anotan con
    `guardar_parte_grabacion()`, que exige que la clase sea suya (abierta, o
    cerrada hace menos de 30 minutos: la última se sube al terminar) y que el
    archivo ya esté subido. La clase viaja CON la parte: al cerrar la clase
    `currentOpenSessionId` ya está vacío cuando se sube la última.
  - **Una falla al grabar nunca tumba la llamada**: se dice, se apaga la
    grabación (y el aviso para todos) y la clase sigue con voz. Pasó en la
    prueba: la grabadora tiraba un error y sacaba al profe de la llamada.
- **Empieza sola al abrir la llamada** (`game_state.llamada_grabando`, que
  abrir pone en true y terminar en false) y el profe la puede pausar («⏸
  Pausar la grabación» / «⏺ Volver a grabar»). **Nunca se graba sin el aviso
  puesto**: primero se guarda `llamada_grabando` (lo ven todos por Realtime:
  «🔴 Se está grabando la clase», escrito), después arranca la grabadora; al
  pausar, al revés. Al alumno se le dice al entrar y en cada cambio.
  - Si al profe se le cierra la pestaña, el aviso queda puesto aunque ya no
    se grabe: es el error del lado seguro (avisar de más, nunca de menos).
    Al volver a entrar, la grabación sigue sola.
- **El permiso de cada familia** (`permisos_grabar_voz`, con la versión de la
  privacidad y la hora del servidor; lo escriben solo `dar_permiso_grabar_voz()`
  y `quitar_permiso_grabar_voz()`, cada uno sobre su cuenta; lleva la bitácora
  de auditoría y está en `VIGILADAS`). Se da en **Configuración**, «La
  grabación de tu voz en las clases» (solo alumnos, no en «Ver como»).
  **Mientras se graba, un alumno sin permiso no puede hablar**, lo diga el
  turno o «Todos»: lo hace cumplir el servidor (`puedeHablar()` de
  `clase-llamada` con `permiso_voz` / `con_permiso_voz` de
  `llamada_de_la_clase()`), así que nunca queda grabada la voz de alguien sin
  permiso. Se le dice por qué y dónde se da.
- **La escuchan el profe de la clase, los alumnos que asistieron
  (`class_attendance`) y administración**, con el acceso vigente
  (`clase_grabaciones_select` arma el conjunto una vez; el bucket lee lo que
  tiene su fila). Se escucha en **«Repasar mis clases»**, debajo del título de
  la clase: una parte detrás de otra, cada una con su reproductor y su
  etiqueta («Parte 1 de 3 · 5 minutos»). Si falla, el visor sigue igual.
- **El profe ve quién no tiene permiso de grabación** (la «5»): en la lista
  de la llamada, solo a él, «sin permiso de grabación» (y mientras se graba,
  «no puede hablar»). Lo pregunta a `permisos_grabar_voz` por los alumnos que
  están (la RLS le deja ver el de sus alumnos), al entrar y cada vez que entra
  alguien. Así sabe por qué un alumno no puede hablar y puede pausar la
  grabación para darle la palabra. Al alumno no se le muestra.
- **La grabación sigue al tablero** (la «2»). La clase NO guarda la hora de
  cada jugada (`game_state` solo lleva las jugadas en orden y `updated_at`),
  así que la anota quien graba: cada segundo la página del profe mira la
  posición que ve la clase (`op.posicion()`: la jugada que el profe muestra,
  o la última) y, si cambió, anota `{s, fen}` en la parte, que viaja con ella
  (`clase_grabaciones.marcas`, migración `grabacion_marcas_del_tablero`; la
  de 4 argumentos de `guardar_parte_grabacion` se borró: con las dos, un
  pedido con cuatro nombres no sabría a cuál llamar). En «Repasar mis clases»,
  al escuchar (y al saltar a otro minuto) el tablero va a la última marca que
  pasó: si es una posición de la partida de la clase se mira ese nodo y se
  marca en la lista; si no, se pinta igual. **Las jugadas se dicen solo si se
  marca «Decir las jugadas mientras escucho»**: con lector de pantalla se
  oirían encima de la voz del profe. Las grabaciones de antes no tienen marcas
  y se escuchan igual.
- **La grabación pasada a texto** (la «3»): «📝 Pasar a texto» en cada parte
  lo saca Whisper EN EL NAVEGADOR de quien la escucha (`js/reporte-transcribir.js`,
  el mismo de Reportes: el audio no sale de esa computadora). **Lo guarda solo
  el profe de la clase o administración** (`guardar_texto_grabacion`,
  `clase_grabaciones.texto`, migración `grabacion_texto`); a un alumno le
  queda en su pantalla: si pudiera guardarlo, podría poner un texto falso que
  leerían los demás. Se muestra plegado («Lo que se dijo en esta parte, en
  texto») y se borra con la grabación.
- **«Mantener para hablar»** (la «4»): con la casilla, el micrófono suena
  solo mientras se aprieta el botón del micrófono (dedo, ratón, o
  Espacio/Enter con el foco en él) o **Alt+P** desde cualquier parte (no la
  usan los menús de Chrome, Edge ni Firefox, ni el tablero); al soltar se
  apaga. Para alguien que no ve la pantalla es más fácil que recordar si dejó
  el micrófono encendido, y no se cuela ruido. Un toque corto al empezar y
  otro al soltar, sin que el lector hable cada vez; si la ventana pierde el
  foco con la tecla apretada (el keyup nunca llega) se calla sola. El clic
  que llega al soltar no conmuta nada. La preferencia se recuerda en el
  aparato (`localStorage`).
- **Los temas de la grabación, solos** (pedido del 18/11: «que las marcas se
  hagan automáticas cuando detecte cambios de tema»). El profe no marca nada:
  cada segundo, además de la posición, la grabadora pregunta de qué va la
  clase (`op.tema()` = `temaDeLaClase()` en `sesion.js`) y, si cambió, la
  marca lleva `tema`, el nombre del capítulo. Gana lo más puntual: una
  diapositiva («Diapositiva 3: La oposición»), la práctica, la tanda, el
  calentamiento o el tiempo para pensar tapan al tablero mientras duran; sin
  nada de eso, el tema es la posición de la que partió la partida (una
  posición nueva es un capítulo; una jugada, no). Volver a algo que ya se vio
  dice «De vuelta a: …», y la primera marca de cada parte lleva siempre su
  tema, para que cada parte diga dónde empieza. Van en las mismas
  `clase_grabaciones.marcas` (`{s, fen, tema}`, sin migración). En «Repasar
  mis clases», «Temas de esta parte»: un botón por tema con su minuto, que
  lleva el audio ahí y lo hace sonar; el que está sonando se marca con «▶» y
  `aria-current`, no solo con el color. Las grabaciones de antes no tienen
  temas y no muestran nada.
- **El alumno sabe su lugar en la fila de manos.** Sale de la misma presencia
  y con el MISMO orden que el profe ve en su lista (primero las manos, por
  `hand_at`): «lugar 2» es el segundo que ve el profe. Se dice al levantarla y
  cada vez que avanza («Avanzaste: vas en el lugar 2…», «Tu mano es la
  primera de la fila: sigues tú»), en `#clase-voz` y sin mover el foco, y va
  escrito en el botón («✋ Bajar la mano (lugar 2 de 3)»). Vale con o sin
  llamada: la mano es la de la clase. Por eso Alt+Y en la llamada ya solo dice
  «Levantaste la mano»: el lugar llega enseguida, con la presencia.
- **Los minutos hablados**: cuánto habló cada alumno. Los mide la página del profe mientras
  él está en la llamada: cada segundo, a cada alumno que LiveKit marca
  «hablando» se le suma ese segundo. El profe los ve en la lista y en Alt+Q
  («habló 3 minutos», desde el primer minuto), y cada minuto (y al salir) se
  mandan a la base: `sumar_segundos_hablados(clase, {persona: segundos})`,
  migración `llamada_minutos_hablados`, tabla `llamada_participacion`. **Es una
  tabla aparte y no una columna de `class_attendance`**: esa fila la escribe
  el mismo alumno al entrar, así que podría ponerse los minutos que quisiera;
  `llamada_participacion` no tiene ninguna política de escritura. La función
  la deja solo al profe que abrió la clase (abierta o cerrada hace menos de 30
  minutos: la última tanda llega al terminar), suma solo a quienes tienen
  asistencia en esa clase y como mucho 900 segundos por persona en cada
  pedido. Lo que no se pudo mandar vuelve a la cola de la tanda siguiente. Al
  recargar la página, el profe vuelve a ver lo que ya llevaban. En «Repasar
  mis clases», «Quién habló en la llamada»: al alumno, solo lo suyo
  («Hablaste 4 minutos»: la RLS no le da lo de los demás); al profe y a
  administración, todos, del que más habló al que menos, y quiénes estuvieron
  en la clase y no hablaron. Lo que el profe no oyó (no estaba en la llamada)
  no se cuenta. **Se guardan con la asistencia y no se borran a los 90 días**
  (lo decidió el dueño el 18/11), y privacidad.html lo dice («Minutos hablados
  en la llamada», aprobado por él). La versión de la privacidad NO cambió: es
  una fecha (`interno.version_legal_valida`) y ya era la del mismo día, y
  ninguna familia había dado el permiso de grabación con ella todavía.
- **Dos volúmenes aparte**, cada uno con su barra y su valor escrito («50 %»),
  recordados en el aparato (`localStorage`): el de la llamada (las voces de
  los demás, `setVolume` de cada pista) y el de la voz de la página que dice
  las jugadas (`u.volume` en el envoltorio de `speechSynthesis.speak`). El de
  la voz vale solo mientras se está en la llamada, que es donde está su
  barra. Mientras esa voz habla, la llamada baja al 30 % DE SU volumen (antes
  bajaba a un 30 % fijo y volvía al 100 %, pisando lo que la persona eligió).
- **Vuelve sola a la llamada si se cae.** LiveKit ya aguanta los cortes
  cortos («Reconectando…»). Si igual se cae del todo (un «Disconnected» que
  nadie pidió), la página vuelve a entrar en 2, 4, 8, 16 y 30 segundos, y si
  el aparato dice que no hay red, espera al evento `online`. No vuelve si la
  persona salió, si el profe la sacó o terminó la llamada, ni si entró con la
  misma cuenta en otra pestaña (`DUPLICATE_IDENTITY`: se pelearían). Al
  volver no mueve el foco (puede estar en el tablero); el profe, si estaba
  grabando, sigue en una parte nueva. El «Disconnected» de un intento fallido
  llega con la sala vieja y no corta los reintentos (`room !== sala`).
- **El micrófono, la señal y las voces** (pedido del 18/11, «hacerlas
  todas»). Antes de entrar se elige el micrófono (se recuerda en el aparato;
  dentro de la llamada se cambia con `switchActiveDevice`) y «Probar el
  micrófono» graba 3 segundos, dice si se oyó bien, bajo o nada, y los hace
  sonar: sin ver la pantalla cuesta darse cuenta de que el navegador tomó el
  micrófono equivocado. La prueba no sale del aparato. Dentro de la llamada se
  esconde (dos capturas del mismo micrófono hacen eco). El ruido de la casa lo
  quita el navegador: supresión de ruido, cancelación de eco y aislar la voz
  (`voiceIsolation`, donde el navegador lo sepa hacer). El filtro Krisp de
  LiveKit no se usó: es de pago. Lo que sí: **el profe apaga el micrófono de
  quien mete ruido** («Apagar su micrófono» junto a su nombre, solo si lo tiene
  encendido). Lo hace el servidor (`MutePublishedTrack` en «silenciar» de
  `clase-llamada`, solo el profe), y al alumno se le dice con su tono. No le
  quita la palabra (eso es el turno): si la tiene, lo vuelve a encender. Para no
  confundir el apagado del profe con el propio, la página anota cuándo lo
  apagó uno mismo (`yoApague`).
  **La señal:** a uno mismo se le dice cuando se pone débil (una vez por minuto
  como mucho, con tono grave) y cuando mejora; el profe ve «señal débil» en la
  lista y en Alt+Q.
  **Los tonos:** recibir la palabra ya sonaba; ahora perderla tiene el suyo
  (baja, distinto del de «alguien salió»), y en el celular vibra.
  **Quién habló último:** si nadie habla, Alt+W dice quién habló último y hace
  cuánto.
  **Cada voz en su lugar** (casilla, con audífonos): el profe al centro y los
  alumnos repartidos de izquierda a derecha, por nombre, para que cada uno
  suene siempre en el mismo lugar. Va por WebAudio (`webAudioMix` de LiveKit y
  un `StereoPannerNode` por voz), que se pide al entrar. Por eso cambiar la
  casilla dentro de la llamada vuelve a entrar sola (se muda, como con los
  grupos). Sin la casilla, la llamada no pasa por WebAudio, como antes, que es
  lo más probado en Safari.
- **Grupos en la llamada.** El profe parte la clase en grupos de voz («De a
  2/3/4» y «Armar grupos», sorteados entre los alumnos que están en la clase;
  si sobra uno, se suma al último grupo y nadie queda hablando solo). Cada
  grupo habla en su propia sala de LiveKit (`clase-<sesión>-g<n>`), y dentro
  de un grupo hablan todos, con la misma regla de la grabación. Quién va en qué
  grupo lo guarda `game_state.llamada_grupos` (migración `llamada_grupos`), y
  solo el profe la escribe (`protect_game_state_teacher_columns`). **La sala
  del alumno la decide la base** (`llamada_de_la_clase` le da la de su grupo, y
  la Edge Function firma el pase con esa): la página solo se muda cuando ve el
  cambio, sin decir «saliste». El profe pasa de un grupo a otro con un botón
  por sala, y la suya dice «✓ … (estás aquí)» con `aria-pressed`. Si está
  grabando, graba el grupo donde está, en una parte nueva. Los minutos
  hablados cuentan solo lo que él oyó. «Terminar los grupos» devuelve a todos
  a la sala grande. «Sincronizar» recorre la sala grande y las de los grupos
  (también las de grupos que ya terminaron: la página del profe se las manda en
  `viejos`) y saca de cada una a quien no es de ella. Abrir o terminar la
  llamada borra los grupos. El tablero sigue siendo uno solo para toda la
  clase: los grupos son de voz (para comentar en pareja la posición que muestra
  el profe).
- **El resumen de la clase** (en «Repasar mis clases», arriba de la
  grabación): cuánto dura, los temas en orden (cada uno lleva a su parte y
  minuto; sin los «De vuelta a») y, si las partes ya se pasaron a texto, las
  cinco frases principales. Las elige la página, sin mandar el texto a ningún
  lado y sin un modelo que escriba: son las frases que más repiten las
  palabras más dichas en la clase, sin contar las vacías («el», «que», «de»…),
  tal como se dijeron y en su orden. Así no inventa nada: lo peor que puede
  pasar es que elija una frase poco útil, nunca una que nadie dijo.
- **Reacciones y preguntas de sí o no** (pedido del 19/11, «agrega
  todas»). El alumno le dice algo al profe sin interrumpir ni esperar el
  turno: «No entendí», «Más lento», «Sí» y «No» (botones, o Alt+1 a Alt+4).
  Al profe le suena un tono corto, se le dice quién y qué, y la lista lo
  muestra un minuto. El profe puede abrir una pregunta de sí o no: cada alumno
  contesta con Sí o No (los botones dicen «(contestar)»), y el profe ve el
  conteo y quién falta («1 sí, 0 no; falta Zoe»). No es región viva: se le
  anuncia cuando contestaron todos y al cerrarla. Las respuestas no se dicen
  de a una, porque taparían la clase. **Va por la presencia de la clase**
  (`reaccion`, `respuesta` y `pregunta_si_no` en `metaDePresencia`), como la
  mano. No se guarda en ningún lado, y respeta el tope de anuncios de la
  presencia (`anunciarPresencia`). La encuesta que ya existía es otra cosa: es
  el mapa de jugadas, no sirve para un sí o no. Al recargar la página, el
  profe no vuelve a oír las reacciones de hace más de un minuto.
- **Solo oír al profe** (casilla del alumno): los compañeros quedan en
  silencio en ese aparato (`setVolume(0)`), nadie más se entera. Se recuerda.
- **«Estás hablando con el micrófono apagado»**, como Meet. Desde la primera
  vez que se enciende el micrófono en la llamada, la página escucha una COPIA
  de la pista (`mediaStreamTrack.clone()`: la de LiveKit se apaga al callarse,
  la copia no) y mide el volumen, sin grabar ni mandar nada. Un segundo y
  medio de voz con el micrófono apagado se avisa (una vez cada 30 s como
  mucho), diciendo qué hacer: Alt+M, mantener Alt+P o levantar la mano. Antes
  de encenderlo por primera vez no avisa: abrir el micrófono solo para eso
  sería abrirlo sin que la persona lo pidiera. La copia se suelta al salir.
  **El eco**, con la misma copia: si con el micrófono encendido LiveKit marca a
  la persona «hablando» en más del 60 % del tiempo en que habla otro (en
  ventanas de 20 s), es que su micrófono capta la llamada. Se le sugiere usar
  audífonos, una vez por llamada. Es una sospecha y así se dice («Parece
  que…»): la cancelación de eco del navegador casi siempre basta, y esto es
  para cuando no.
- **Marcar este momento** (Alt+K o el botón, en la llamada). Queda anotada la
  hora en `clase_marcas` (migración `clase_marcas`). La hora la pone la base
  (`marcar_momento_de_clase`), nunca la página, y solo puede marcar quien está
  en una clase abierta (su asistencia, o el profe que la abrió), con un tope de
  200 por persona y clase. Cada uno ve y borra solo las suyas. En «Repasar mis
  clases», «Tus marcas» lleva la grabación a ese momento, 5 segundos antes para
  oír la frase entera. Cada parte se guardó al terminarla (`creado_en`) y
  empezó `segundos` antes, y con eso se sabe dónde cae cada marca. Una marca de
  cuando no se grababa lo dice. La hora va en hora de Costa Rica. Está en
  privacidad.html («Marcas de la clase»).
- **Decir quién empieza a hablar** (casilla opcional, se recuerda). Cuando
  la voz pasa a otra persona, se dice su nombre («Habla Zoe Álvarez»; el profe,
  «…, el profe»). Para no hablar encima a cada rato, la persona tiene que
  seguir hablando 700 ms, y a quien ya se nombró no se lo vuelve a nombrar
  hasta que pasen 15 s sin que hable. A uno mismo no se lo nombra.
- **Siguiente mano y el tiempo de cada turno** (el profe, en «Turnos»).
  «Siguiente mano» (Alt+N) le da la palabra a la primera mano de la fila, en
  el orden que ve el profe (`hand_at`), sin la de quien ya la tenía. Sin manos
  levantadas, solo se termina el turno. «Tiempo para cada turno» (sin límite,
  30 s, 1, 2 o 3 min, recordado en el aparato) va con el turno:
  `game_state.elegido.hasta`, que solo escribe el profe. Así el alumno sabe
  cuánto le queda sin ninguna otra señal. A los 10 s del final suena un aviso
  al profe y al alumno del turno (a los demás no). Al terminar, la página del
  PROFE pasa la palabra a la siguiente mano o termina el turno: si la tiene
  cerrada, el turno no se termina solo, y está bien así. El cálculo es
  `planDelTurno` (pura, la prueba el verificador). Un turno nuevo deshace el
  reloj del anterior, y al recargar se vuelve a armar desde `hasta`.
- **Sala de espera**: el alumno que está en la sala grande sin el profe lo
  sabe («Tu profe todavía no está en la llamada: te aviso cuando entre», y
  si el profe sale, «… te aviso cuando vuelva»). Que entre ya se anunciaba. En
  un grupo no se dice: ahí lo normal es estar sin el profe.
- **La batería**: donde el navegador lo deja saber (`navigator.getBattery`:
  Chrome y Edge; Safari y Firefox no), si el aparato no está cargando, se avisa
  una vez al 15 % y otra al 5 %, para que lo conecte antes de que se corte la
  llamada.
- **La participación del mes** (informes.html, «Participación en la
  llamada»; js/participacion-llamada.js, una sola copia para la vista del
  profe y la del alumno). Para los últimos tres meses: cuántos minutos habló,
  en cuántas clases habló y en cuántas estuvo, y clase por clase. Una clase
  sin minutos puede haber sido una en la que no habló o una sin llamada (eso
  no se guarda). Por eso no se dice «no habló en 2 clases»: el profe sabe
  cuáles tuvieron llamada. Junta `llamada_participacion` y `class_attendance`
  (de a mil, con `range`), por mes en hora de Costa Rica, y la RLS decide qué
  ve cada uno. Sin minutos hablados, el bloque no se destapa.
- **Los tonos, a gusto de cada uno** (19/11): normales, más bajos, más altos o
  apagados, y la vibración del celular aparte. Se recuerdan en el aparato. Lo
  escrito y lo que dice el lector no cambian: los tonos son un extra, y un
  niño al que le molestan los puede apagar sin perder ningún aviso.
- **La guía de atajos (Alt+H** o «Atajos»). Son muchos atajos para
  recordarlos. Alt+H los dice de a un grupo, según quién eres (alumno o profe),
  y cada vez que se vuelve a apretar sigue con el siguiente. Pasados 20 s sin
  apretarla, vuelve a empezar. Al alumno no le dice los atajos del profe, ni al
  revés.
- **La primera vez**: la primera vez que alguien entra a una llamada en ese
  aparato (`llamadaPrimeraVez_v1`), se le dice lo más importante (Alt+M, y
  Alt+Y o Alt+N) y que Alt+H dice el resto. No vuelve a salir sola, ni al
  volver a entrar después de un corte. Se pidió como «recorrido», pero sale
  como un aviso corto: varios avisos seguidos se pisarían con lo que dice el
  lector al entrar.
- **La sala de práctica** («Practicar la llamada», para el alumno mientras
  no hay llamada). No hay profe ni nadie más, y no se conecta a nada: los
  atajos y los botones hacen lo mismo que en la llamada (los tonos, lo que se
  dice), pero nada sale del aparato. Ni la mano de la clase, ni las
  reacciones, ni un pedido a la Edge Function. Sirve para aprenderse los
  atajos con calma antes de la primera clase. «Probar el micrófono» sí
  funciona de verdad. Si el profe abre la llamada mientras tanto, se le
  avisa, y entra al terminar la práctica.
- **Quién no entró a la llamada y quién se cayó** (el profe). Los alumnos que
  tienen la clase abierta (la presencia) y no están en la sala del profe salen
  aparte, en «En la clase pero no en la llamada», y en Alt+Q. Solo sin grupos:
  con grupos, cada uno está en la sala de su grupo y no es que falte.
  «Avisarle» le suena un tono en su página y le dice que su profe lo espera
  (`llamar_a` en la presencia del profe). Y si un alumno sale de la llamada y
  pasa un minuto sin volver, se le dice al profe, para que no lo siga
  esperando. No con grupos ni al mudarse de sala, porque ahí salir es lo
  normal.
- **La ronda** («Ronda», el profe): la palabra pasa por todos los alumnos
  conectados, por nombre, uno tras otro, con el tiempo de cada turno si hay.
  Mientras dura, «Siguiente mano» (Alt+N) y el fin del tiempo pasan al
  siguiente de la ronda, no a las manos levantadas. Quien se desconectó se
  salta, y al terminar se dice «Terminó la ronda: hablaron todos». El turno
  queda en `clase_elegidos` con origen `profe` (lo eligió él), un valor que ya
  existía: no hizo falta migración.
- **Hablarle en privado a un alumno** («En privado», junto a cada alumno en la
  lista del profe). Usa los permisos de suscripción de LiveKit
  (`setTrackSubscriptionPermissions`), que **los hace cumplir el servidor**:
  solo ese alumno recibe la voz del profe, y la página del alumno hace lo mismo
  con la suya (solo la recibe el profe). Por la presencia (`privado`) se le
  dice a él «Tu profe te habla solo a ti», y a los demás «Tu profe está
  ayudando a un compañero». **Lo privado no se graba**: mientras dura, la
  grabación del profe queda en silencio (`acomodarFuentes` no conecta ninguna
  pista). Termina con «Volver a hablarle a todos», si el alumno sale, o si el
  profe se cae o se muda de sala.
- **Decir una jugada por voz** (Alt+J o «Decir una jugada»). Graba 3 segundos
  y los pasa a texto con Whisper EN EL APARATO, el mismo de «Pasar a texto»
  (js/reporte-transcribir.js, ahora también en sesion.html): el audio no sale
  de ahí. `jugadaDicha` (pura) junta las columnas dichas como se pronuncian y
  los números en palabras («caballo efe tres» → «caballo f3»), y eso entra al
  cuadro de comandos de la clase como si se hubiera escrito. Es el cuadro el
  que decide si es una jugada y si le toca: no hay otra puerta para mover. Sin
  el Modo Adaptado no hay cuadro, y se dice cómo encenderlo. La primera vez se
  baja el reconocedor (unos 80 MB, desde el mismo CDN que ya permite la CSP) y
  queda guardado. (Se había dicho que usaría «el dictado del cuadro de
  comandos»: ese dictado lee la posición en voz alta, no reconoce la voz.)
- **Modo concentración** (casilla del alumno, se recuerda): mientras el profe
  explica, se callan los avisos menores, como quién entra o sale (menos el
  profe) y quién empieza a hablar. Quedan la palabra, las preguntas y todo lo
  del profe.
- **Saltar entre la llamada y el tablero** (Alt+T): desde la llamada, a la
  casilla del tablero que tenía el foco; desde cualquier otra parte, a la
  llamada (el micrófono, o «Entrar»). Sin recorrer la página con el lector.
- **Se borra sola a los 90 días**: pg_cron `limpiar-grabaciones` (1:40 a.m.
  CR) llama a `clase-grabaciones-limpiar` con el secreto de la bóveda, que
  borra primero el archivo y después la fila (la base no puede borrar archivos
  desde SQL; borrar solo la fila dejaría el audio huérfano).
- **La privacidad cambió de versión (2026-11-18)** para que la grabación no
  comparta versión con el texto de la mañana, que decía «la voz no se graba».
- Comprobado impersonando roles en SQL: el permiso con versión inválida se
  rechaza; con la clase grabándose, la alumna con permiso habla y el que no lo
  tiene no; el compañero no ve el permiso de otro; el profe recibe la lista de
  los que tienen permiso; una parte sin archivo subido se rechaza; la
  grabación la ven el profe y la alumna que asistió, no el que faltó ni el de
  otro profe. Y los minutos hablados (18/11): el profe de la clase suma, con
  el tope por pedido, y a quien no tiene asistencia no se le suma nada; el
  alumno lee solo lo suyo y no inserta, no actualiza ni llama a la función;
  otro profe y `anon`, rechazados.

**Al tocar la llamada, correr `node herramientas/verificar-todo.js
clase-llamada`.** Comprueba los enganches de `sesion.js` y `clase-sacar.js`, las
cabeceras, la migración y la función, y en el navegador la caja con dobles de
LiveKit y de la función: los anuncios, el micrófono bloqueado sin la palabra, la
palabra dada y quitada, los atajos y el aviso de cuando no está configurada;
y desde el 18/11, los temas de la grabación (y sus capítulos en «Repasar mis
clases»), el lugar en la fila de manos, los minutos hablados, los dos
volúmenes y la vuelta sola a la llamada (con y sin red).

### La pantalla se ordena por QUIÉN VE CADA COSA, no por qué hace cada botón

`sesion.html` es la pantalla más cargada del sitio: catorce controles del
profesor entre la barra de arriba y las pestañas. Estaban puestos sin ningún
criterio —una rejilla de ocho botones idénticos y seis pestañas en el orden en
que se fueron escribiendo—, y eso **no da ningún error**: la pantalla se ve
bien, funciona, y quien la abre por primera vez no sabe por dónde empezar. Para
un entrenador nuevo, con la clase mirando, ese es el momento exacto en que se
pierde.

- **Los nueve botones van en dos grupos, y el rótulo dice QUIÉN LO VE**: «Tu
  material — solo lo ves tú» (Curso, Archivos, PDF, Armar posición) y «El
  tablero — lo ve toda la clase» (Reiniciar, Borrar flechas, Ocultar, Guardar
  PGN y Tiempo para pensar). No
  es una agrupación estética: es **la misma línea que ordena toda la clase en
  vivo** —el material del profesor no es el de la clase— puesta donde de verdad
  hace falta saberla, que es antes de apretar. Sin ese rótulo son ocho botones
  iguales y ninguna pista de cuál se puede tocar con la clase delante.
- **Las pestañas van en el orden de la clase**, que es el orden en que se usan:
  qué voy a dar (Mi plan) → qué le pongo delante (Táctica, Habilidades) → qué
  le pido (Preguntar, Practicar).
- **La que abre sola la primera vez es «Mi plan»**, o sea `TEACHER_TABS[0]`:
  es lo único que contesta «¿qué voy a dar?» y estaba quinta. Abría
  «Controles», cuyo contenido era **un párrafo explicando dónde estaban los
  otros ocho botones** — una pantalla que necesita explicarse es una pantalla
  mal ordenada.
- «✏️ Editar» pasó a **«✏️ Armar posición»**: lo que hace no es editar nada que
  ya exista, es poner una posición en el tablero a mano.
- Después de la primera vez **se recuerda la última pestaña abierta**, como
  antes: el orden decide dónde se entra, no dónde se vuelve. Una guardada que
  ya no existe («alumnos», «controles») abre «Mi plan».

#### La barra del tablero, de solo iconos

Lo pidió el dueño del sitio: las dos filas de botones de debajo del tablero
(girar, coordenadas, proyector, como alumno, control remoto y ◀ ▶ arriba;
Reiniciar, Borrar flechas, Ocultar y Guardar PGN en la tarjeta de abajo)
ocupaban demasiado. Ahora son **una sola fila de botones de solo icono**
(`#barra-tablero`) y cada uno dice lo que hace al pasar el ratón.

- **El texto no se fue: es el rótulo.** Cada botón lleva su
  `.boton-icono-ayuda`, escondida como `sr-only` y mostrada encima al pasar el
  ratón **o al llegar con Tab**. Es a la vez su nombre para el lector de
  pantalla (el icono va `aria-hidden`). No es `title`: no sale con el teclado
  ni en el celular, tarda en aparecer y el lector lo lee junto con el nombre.
- **Quién lo ve sigue diciéndose.** Los cuatro que tocan el tablero de la clase
  van en su grupo, `#botones-tablero`, con `aria-label="El tablero — lo ve
  toda la clase"`, y la barra separa los grupos con una raya: para todos
  (girar, coordenadas), lo que ve toda la clase, recorrer la partida, y las
  otras ventanas (proyector, como alumno, control remoto). En la tarjeta de
  abajo, con el mismo rótulo de siempre, quedan el tiempo para pensar, la
  ayuda de las flechas y sus colores.
- **«Levantar la mano» conserva su texto**: es lo único que el alumno toca
  ahí, y un 🖐️ solo no le dice a un niño qué pasa si lo aprieta.
- 44 px en el celular (para el dedo), 36 en la computadora; ◀ ▶ pasaron de 32 a
  36 para que la fila sea pareja. «👁️ Como alumno» pasó a 🎓, porque 👁️ es
  también el de «Mostrar las piezas».
- **La barra no se mueve al recorrer la partida.** «↶ Deshacer» no se
  muestra mientras se ve una jugada anterior, pero ya no se quita con
  `hidden` (display none): se queda ocupando su lugar con `invisible`
  (`visibility:hidden`, que también lo saca del Tab y del lector). Quitarlo
  reacomodaba la fila con cada ◀ y los botones de las ventanas (proyector,
  como alumno, control remoto) saltaban de sitio. `hidden` queda solo para
  quien no puede deshacer nunca (`canUndoNow()`).
- `verificar-sesion-orden.js` mide que el rótulo no se vea quieto y sí al pasar
  el ratón (cambiándolo a `:active`, salta), que sea el nombre accesible y que
  el grupo traiga sus cuatro botones en orden.

#### Tiempo para pensar, a un toque, y el tablero más arriba

Lo pidió el dueño del sitio, después de la barra de iconos: que el tablero
quedara entero a la vista, sin la tarjeta «El tablero — lo ve toda la clase».

- **Debajo de la barra solo queda «⏳ Tiempo para pensar»** (y los colores de
  las flechas). Al tocarlo se abre dónde elegir el tiempo y qué pensar
  (`aria-expanded`, el foco va al tiempo); «Empezar la cuenta» la arranca y la
  vuelve a cerrar. El rótulo «lo ve toda la clase» ya no hacía falta escrito
  ahí: los cuatro botones que tocan el tablero lo llevan en su grupo de la
  barra (`aria-label`), y el aviso del tiempo lo ve toda la clase de por sí.
- **La ayuda de las flechas es el rótulo de los colores**: con ratón sale al
  pasar por encima o al llegar con Tab (`aria-describedby` la une a los
  colores). En el celular no hay por dónde pasar el ratón, así que ahí se
  queda escrita, como antes.
- **Una sola franja arriba del tablero.** Al profesor ya no se le pone «Mueve
  el tablero: cada jugada se transmite…»: la franja de la clase (abierta o no,
  con su botón) ya dice lo que pasa. La de estado queda vacía y, vacía, sin
  alto (`#status-banner:empty`), hasta que haya algo que avisar; no se
  esconde con `display: none` porque es una región viva y el aviso que llegue
  podría no leerse. La franja de la clase quedó más baja. Con todo, en 1920 ×
  950 el tablero pasó de empezar a 352 px a 239, y su barra se ve entera.
- **«↶ Deshacer jugada» es un icono más de la barra**, al lado de ◀ ▶. Sigue
  apareciendo solo cuando se puede deshacer (`.boton-icono.hidden`).
- **«🔎 Herramientas en grande» se acortó a «🔎 En grande»** para caber en un
  renglón con «Volver al modo sencillo».
- `verificar-sesion-orden.js` mide que la franja vacía no ocupe alto y que
  debajo de la barra solo quede el botón; `verificar-clase-movil.js`, que la
  ayuda no se vea quieta y sí al pasar el ratón; `verificar-clase-pensar.js`,
  que se abra, lleve el foco y se cierre al empezar. Rompiendo las dos reglas
  de CSS, saltan.

#### La clase en vivo, reordenada

Lo pidió el dueño del sitio: lo que se usa todo el tiempo
tenía que estar a la vista sin buscarlo.

- **«El tablero — lo ve toda la clase» va DEBAJO del tablero** (sus cuatro
  botones subieron después a la barra del tablero, como iconos: ver «La barra
  del tablero, de solo iconos»)
  (`#toolbar-tablero`, en la columna del tablero, debajo de la barra de girar
  y recorrer), no en la columna de herramientas. Son los botones que tocan lo
  que la clase está mirando, y se usan a cada rato: al lado de lo que cambian
  se encuentran sin pensar. Con ellos bajaron la ayuda de las flechas y los
  colores con que se dibujan, junto a «🧹 Borrar flechas» (antes decía solo
  «Flechas», que no dice qué hace). En el proyector y el control remoto no se
  ven (no llevan `proyector-se-ve` ni `control-se-ve`).
- **El motor y los alumnos conectados se ven siempre**, arriba de la columna
  y en ese orden, con cualquier pestaña abierta. «Alumnos» dejó de ser
  pestaña: es a quién se le está dando la clase (quién llegó, quién pide la
  palabra, a quién darle el control), y escondida detrás de un clic no se
  veía quién levantaba la mano. Dentro, la lista va primero y lo demás
  (elegir al azar, puntos, equipos) debajo. El aviso de manos levantadas pasó
  de un punto rojo en la pestaña a «✋ Piden la palabra» escrito junto al
  título. Lo que antes abría esa pestaña (dar el turno desde «Llevan un rato
  sin contestar», anotar desde donde se mira, elegir al acabar el tiempo para
  pensar) ahora solo la acerca (`mostrarPanelAlumnos()`), sin cambiar la
  pestaña que el profe tenga abierta.
- **Después, lo que se busca para una actividad**: la tarjeta «Tu material» y
  las pestañas.
- **«➕ Invitar» se quitó de la clase.** Dar de alta a un alumno no se hace
  dando clase: se hace en `formularios.html` («＋ Alumno nuevo»), con el
  mismo `create-student`, la misma casilla de «No tiene correo propio» y el
  mismo cupo. El enlace para que vean la clase sin cuenta, que vivía en esa
  pestaña, quedó en «Alumnos conectados» como un desplegable cerrado: es
  sobre quién mira la clase, no sobre dar de alta a nadie.
- En el celular, los botones de debajo del tablero también miden 44 px, y los
  cinco colores de las flechas son círculos de 44 × 44 (con solo el alto
  quedaban óvalos).

**Al tocar la barra de herramientas o las pestañas, correr `node
herramientas/verificar-sesion-orden.js`** (con el sitio en localhost:8777,
playwright y `npm install chess.js@0.10.3`). Reusa el Supabase de mentira de
`verificar-clase-registrada.js` —dos copias del mismo doble se irían separando a
la primera corrección—. Comprueba que los botones estén en sus dos grupos (y
el de «El tablero» debajo del tablero, centrado con él) y
**que no quede ninguno fuera** (un botón suelto es el principio de la rejilla sin
criterio de antes), que cada rótulo diga quién lo ve, que el orden de las
pestañas sea el de la clase y que la que abre sola sea «Mi plan», que cada
pestaña apunte a **su** panel (un `aria-controls` al de al lado manda a quien usa
lector de pantalla a un sitio que no era), que abrir una herramienta propia **no
escriba en `game_state`** —que es justo lo que promete el rótulo «solo lo ves
tú»—, que el motor y los alumnos conectados se vean con cada pestaña y arriba
de la columna, que «Invitar» ya no esté, y que a la alumna no se le pinte nada
de esto.

### Los alumnos siguen lo que mira el profesor

El profesor puede devolverse en la partida y recorrer variantes sin tocarla
(`board.viewMainAt`, `viewVariantNode`; jugar desde ahí crea una variante en
`variant_nodes`). Eso quedaba **solo en su pantalla**: el profe explicaba la
jugada 12 y los alumnos seguían mirando la 20, y para enseñarles una variante
tenía que jugarla de nuevo en vivo y perder la partida. No daba ningún error:
cada tablero simplemente mostraba otra cosa.

- **Lo que mira el profesor se guarda en `game_state.vista`**: `null` es la
  posición en vivo; si no, `{path, parent, root}` —las jugadas desde el inicio,
  el nodo de `variant_nodes` donde está (o `null` en la línea principal) y la
  jugada de donde nace la variante—. Cada tablero que sigue la clase (alumnos y
  quien supervisa) la muestra con `board.showView()`.
- **Va en la base y no en un mensaje suelto de Realtime**: quien entra tarde,
  recarga o supervisa tiene que ver lo mismo que los demás, y un broadcast solo
  le llega a quien ya estaba conectado.
- **Solo el profesor la cambia**: `protect_game_state_teacher_columns` le
  devuelve la de antes a cualquier otro, igual que las flechas y el control.
  Comprobado impersonando roles: la alumna con el control cambia la fila y la
  vista queda como estaba; el profesor la cambia; una forma que no es
  `{path: [...]}` la rechaza el CHECK `game_state_vista_forma`.
- **Jugar en la partida es volver a ella**: `pushBoardState` manda `vista: null`
  (también «Jugar desde aquí») y `aplicarPosicionEnClase` también. La página
  solo manda la vista cuando cambia (`transmitirVista` recuerda la última), así
  que los ecos de Realtime no rebotan.
- **El alumno ve escrito qué es** (`#vista-profe`): «Tu profe volvió a una
  jugada anterior: 12. Nf3» o «Tu profe está mostrando una variante: 12… Nf6
  13. Bc4», y que la partida sigue guardada. Con el Modo Adaptado se le dice en
  voz. El turno que se muestra es el de la posición que ve.
- **Un alumno con el control no mueve mientras el profe muestra otra
  posición**: su jugada sería sobre la que ve y no sobre la partida. Se le dice
  que espere a que el profe vuelva.
- **◀ y ▶ dentro de una variante se quedan en ella**: ◀ va a la jugada anterior
  de la variante (y de la primera, a la línea principal de donde nace) y ▶ sigue
  por su continuación. Antes ◀ saltaba siempre a la línea principal, y para
  retomar la variante había que buscarla en la lista: justo lo que hace falta
  para ir acumulando variantes sin volver a jugar la posición.
- Al recargar, el profesor retoma su propia vista (la que quedó guardada), en
  vez de dejar a la clase mirando algo que él ya no ve.

**Al tocar la navegación de jugadas, las variantes o `applyGameStateRow`, correr
`node herramientas/verificar-clase-vista.js`.** Reusa el doble de
`verificar-clase-registrada.js`: comprueba lo que manda el profesor con ◀ ▶ ⏮ ⏭,
al crear y extender una variante y al jugar en vivo, y lo que se PINTA en el
tablero de la alumna (las casillas, por su `aria-label`), con su aviso escrito y
sin poder mover mientras el profe muestra otra cosa.

### El PGN de la clase lleva su arranque, sus variantes y sus comentarios

«💾 Guardar PGN» rehacía la línea principal desde la posición **estándar**
(`new Chess()`). Eso perdía tres cosas sin dar ningún error:

- **La posición de arranque.** Casi toda clase empieza con una posición mandada
  (Táctica, un diagrama del curso, «Armar posición»): desde la posición
  estándar chess.js rechaza la primera jugada **en silencio** y el PGN salía
  vacío, con el aviso «Partida guardada y PGN descargado». La línea que se
  archiva al «Jugar desde aquí» tenía el mismo problema, y además su
  `fen_final` salía de la posición estándar.
- **Las variantes** de `variant_nodes`, que son justo el trabajo de la clase.
- **Lo que el profe dijo de cada jugada**, que no tenía dónde guardarse.

Lo arma `js/pgn-clase.js`, una función pura (la usan igual el botón y el
verificador): `SetUp`/`FEN` cuando la posición no es la estándar, la numeración
que sigue la del FEN (una clase que arranca en la jugada 30 con negras empieza
«30… h6»), las variantes anidadas donde nacen —una raíz con `root_ply = n` es
otra jugada en lugar de la n-ésima; una que nace al FINAL de la partida es su
continuación—, el número repetido al volver de una variante o de un comentario
(«31… Kh7», como pide el estándar), los signos como NAG (`$1`…`$6`) y los
comentarios sin `}` (lo cerraría). La fecha es la de Costa Rica. El aviso dice
qué lleva: «3 jugadas, 1 jugada de variante, 1 comentario».

**Los comentarios van en `game_state.comentarios`**, con el CAMINO de jugadas
desde `start_fen` como clave (`"h6 Ra8+"`): así sirve igual para la línea
principal y para cualquier variante, sin una tabla aparte que se desfase del
árbol.

- **Solo el profe los escribe**: `protect_game_state_teacher_columns` le deja
  los de antes a cualquier otro, igual que la vista y las flechas. Comprobado
  impersonando roles: la alumna no los cambia, el profe sí. Un CHECK
  (`game_state_comentarios_forma`) exige un objeto de hasta 64 KB.
- **Se comenta la jugada que se está mirando** (la de la vista o, si no, la
  última): el editor va debajo de «Jugadas», con los seis signos como botones
  con `aria-pressed` y su nombre dicho. El cuadro solo se rellena al CAMBIAR de
  jugada: un eco de Realtime no le borra al profe lo que está escribiendo.
- **La clase lo ve debajo de su tablero** cuando mira esa jugada
  (`#comentario-profe`), con el signo dicho en palabras («31. Ra8+! (buena
  jugada): …») y por `textContent`, porque lo escribió una persona. Con el Modo
  Adaptado se le dice en voz. En la lista del profe la jugada lleva su signo y
  un 💬, y el `aria-label` dice el comentario.
- **Se vacían cuando cambia el arranque** (`aplicarPosicionEnClase`,
  «Reiniciar»): una clave de otra partida no pertenece a esta. Y al guardar uno
  se descartan los de jugadas que ya no están en el árbol, para que la columna
  no crezca con restos.

**Al tocar el PGN, los comentarios o `applyGameStateRow`, correr `node
herramientas/verificar-todo.js clase-pgn`.** Prueba el armador sin navegador
(y que chess.js 0.10.3 lea la línea principal de lo que sale) y la clase con el
doble de `verificar-clase-registrada.js`. Está probado que falla de verdad: con
la posición estándar de antes y sin variantes saltan dos comprobaciones.

### Poner otra posición archiva la partida que había

El 4/12/2026 el dueño estaba repasando en clase una partida de 60 jugadas,
abrió «✏️ Editar», tocó la posición y le dio «✅ Aplicar posición»: las
jugadas desaparecieron. No era un error —una posición armada a mano es un
arranque nuevo y las jugadas viejas no pueden seguir desde ella—, pero se
perdían sin aviso y sin vuelta: `guardarLaClaseAlCerrar()` solo guarda la
ÚLTIMA partida de la clase.

- `aplicarPosicionEnClase()`, por donde pasan todas las puertas que ponen una
  posición (editor, curso, plan, Táctica…), archiva antes la partida que va a
  reemplazar en «Partidas guardadas» (`saved_games`, con `datos` para
  «Repasar mis clases»), como ya hacía «Jugar desde aquí» con la línea que
  corta. El aviso lo dice: «La partida anterior (N jugadas) quedó en
  «Partidas guardadas»». Si no se puede guardar, la posición se aplica igual
  (la clase no se frena) y el aviso lo advierte.
- Sin jugadas no se archiva nada, y tampoco si ya se guardó tal cual con
  «💾 Guardar PGN» (`firmaGuardada`).
- **Mientras se edita, el tablero ya no es la partida**: `loadFreeModeFen` lo
  reemplaza por lo que se arma, sin historial. Por eso `js/clase-tablero.js`
  saca la foto (`fotoDeLaPartida()`) al ENTRAR al editor y «Aplicar» archiva
  esa; «Cancelar» la descarta. `datosDeLaClase()` y `pgnDeLaClase()` reciben
  la foto en vez de leer el tablero.

Lo prueba `verificar-clase-pgn.js` («Aplicar una posición del editor guarda la
partida anterior»): sin la foto al entrar al editor, no se archiva nada y salta.

### Preguntar con tiempo, con opciones y mostrar lo que contestó la clase

«¿Qué jugarías?» era la única pregunta: sin reloj, sin forma de preguntar una
opinión («¿quién está mejor?», «¿cuál es el plan?») ni de saber si la clase
entendió, y lo que contestaba el grupo lo veía solo el profe, alumno por alumno.
Lo que manda está en la base (migración
`preguntas_con_tiempo_opciones_y_resultados`), comprobado impersonando roles.

- **El tiempo para contestar lo cobra la base.** `questions.tiempo_limite`
  (10 a 900 s) y el trigger `respuesta_calificar_y_plazo` rechaza la respuesta
  que llega después, con 5 s de gracia por la red. La cuenta regresiva de la
  pantalla es solo el aviso: una que viviera solo ahí se salta desde la
  consola. Al alumno se le dice en voz a los 10 s y al terminar, desde una
  región viva aparte: el texto que cambia cada segundo no lo es, o el lector
  lo leería sin parar.
- **El reloj de las preguntas es el de la base.** `created_at` lo pone la
  base, así que la cuenta regresiva (`PreguntaClase.segundosRestantes`) resta
  `RelojServidor.ahora()`, no `Date.now()`, y `sesion.js` mide el desfase al
  entrar (`RelojServidor.iniciar`). Con la hora de cada aparato, a un alumno
  cuyo celular andaba adelantado más que el plazo le salía «Se acabó el
  tiempo: esta vez no alcanzaste a contestar» desde el primer segundo, en
  todas las preguntas (pasó en una votación contra el profe); uno atrasado
  veía tiempo de sobra y la base le rechazaba la respuesta. No daba ningún
  error. Si la medición falla, el desfase queda en cero, como antes. Lo
  revisa `verificar-pregunta-reloj.js`.
- **Una sola puerta crea las de «¿qué jugarías?»**: `crearPregunta()`. Había
  cinco inserts (el botón, Táctica, el plan, los archivos y los Tipos), y el
  tiempo elegido tenía que viajar en todos: el que se olvidara dejaría esa
  pregunta sin reloj, sin ningún error.
- **Las de opciones** (`tipo = 'opciones'`, de 2 a 6) sirven para «¿quién está
  mejor?», una pregunta con opciones propias y el termómetro «¿lo entendiste?».
  **La correcta NO va en `questions`**, que los alumnos leen: va en
  `preguntas_clave`, que solo lee quien la hizo. Con clave, la base califica
  sola; el termómetro no tiene clave. Se crean con
  `hacer_pregunta_de_opciones()` (SECURITY INVOKER), en UNA transacción: con
  dos inserts sueltos, un alumno rápido contestaría entre los dos y quedaría
  sin calificar. Las opciones propias se renumeran si queda una vacía en medio.
- **El termómetro no muestra tablero** y le dice al alumno que nadie ve quién
  eligió qué: para que conteste con sinceridad.
- **Lo que contestó el grupo, sin nombres**: `resultados_de_la_pregunta()`
  (SECURITY DEFINER, con su permiso envuelto en `coalesce`) cuenta cuántos
  eligieron cada opción o cada primera jugada. El profe lo ve siempre; sus
  alumnos, solo cuando él aprieta «📊 Mostrar las respuestas a la clase»
  (`resultados_visibles`, con `aria-pressed`). El alumno lo ve escrito
  («Bb5: 2 alumnos (67 %)») y, en una de jugada, con una flecha por respuesta
  en su tablero. Las barras acompañan: el dato va escrito al lado.
- **Refrescar los resultados no le borra la jugada al alumno.** Cada respuesta
  nueva hace que el profe «toque» la pregunta (una vez por segundo como mucho)
  y el cambio llega por Realtime; si es la MISMA pregunta sin cerrarse, solo
  se repintan los resultados. Volver a armar la tarjeta le reiniciaba el
  tablero a quien iba por la mitad de una respuesta de dos jugadas.
- **El hueco que había**: `protect_answer_grading` corre solo en UPDATE, así
  que un alumno podía INSERTAR su respuesta ya marcada como correcta —y los
  trofeos se cuentan de las correctas—. El trigger nuevo le quita la nota en
  el INSERT a quien no hizo la pregunta. Corre DESPUÉS del viejo (los
  triggers van por nombre), así que en un UPDATE aquel ya devolvió la nota de
  antes y este la recalcula si es de opciones.

**Al tocar las preguntas, correr `node herramientas/verificar-todo.js
clase-preguntas`.** Su doble (el de `verificar-clase-registrada.js`) conoce
`hacer_pregunta_de_opciones` y `resultados_de_la_pregunta`, y expone sus tablas
en `window.__tablas` para que la prueba cambie la base «desde la pantalla del
profe» y avise con `__cambioEnBase`. Está probado que falla de verdad: sin el
tiempo en `crearPregunta` saltan dos comprobaciones, y rearmando la tarjeta en
cada aviso salta la de «no se le borró lo que llevaba jugado».

- **Los dilemas de estilo** (Entrenamientos → «🎭 Dilemas de estilo»)
  usan esta misma pregunta de opciones sin correcta, como el termómetro:
  las dos jugadas de una posición de la prueba de estilo, y cada uno vota
  la que jugaría. Ver «Dilemas de estilo en la clase» en entrenamiento.md.
- **El test del campeón mundial** (Entrenamientos → «🏆 ¿Qué campeón juega
  como tú?») se abre a todos en una ventana, y debajo el profe ve qué le
  tocó a cada conectado. Ver «El test en la clase en vivo» en
  entrenamiento.md.

### Práctica con reloj, partidas entre alumnos y «a ciegas»

Tres herramientas de entrenamiento que faltaban en la clase. Lo que cuenta
está en la base (migración `partidas_y_reloj_de_la_clase`), comprobado
impersonando roles.

- **La práctica contra el motor puede llevar reloj** (30 segundos a 10 minutos, con o
  sin incremento): `practice_sessions.reloj_segundos` / `incremento_segundos`.
  El reloj es del alumno —el motor juega al instante— y **lo lleva su
  navegador**, a propósito: es entrenamiento contra una máquina, no una
  partida puntuable, y validarlo en el servidor como las de `game_rooms`
  sería mucho aparato para nada. Corre solo en su turno; al mover se le
  descuenta lo que pensó y se le suma el incremento, y lo que le queda se
  guarda en `practice_games.reloj_ms`. Al caer, la partida termina con
  `status = 'timeout'`, que el resumen cuenta como derrota. Se le dice en voz
  a los 10 s y al caer, desde una región viva aparte (el texto que cambia
  cada segundo no lo es).
- **Una sola puerta abre la práctica**, `crearPractica()`: había tres inserts
  (el botón, los archivos y «Con lo justo»), y el reloj tenía que viajar en
  todos.
- **Partidas entre alumnos**: «Emparejar a los alumnos conectados» arma al azar
  una partida por pareja, con el ritmo elegido, desde la posición inicial o
  la del tablero de la clase. Son las partidas de siempre (`game_rooms`,
  variante estándar, en `estandar.html`): mismo reloj que valida el servidor,
  misma política de quién puede armar con quién (`puedo_armar_partida_con`) y
  el mismo aviso de pareo que llega a cualquier página (`js/juego-aviso.js`)
  —salvo en la clase, donde se juega encima (ver «Las partidas entre alumnos,
  dentro de la clase», abajo). El que sobra con un número impar **se dice**,
  por su nombre: dejarlo fuera callado es dejarlo sin jugar sin que nadie se
  entere.
  - Quedan ligadas a la clase con el MISMO trigger de las preguntas
    (`ligar_a_la_clase_abierta` sobre `game_rooms`): cualquier partida que el
    profe arme con la clase abierta —también desde Juegos o un torneo— cuenta
    como de esa clase.
  - Desde una posición que no es la inicial, la triple repetición no se
    declara nunca: `js/repeticion.js` reproduce desde la posición estándar y,
    si no llega a la FEN guardada, a propósito no declara nada.
  - La lista de la pestaña dice cómo va cada una y trae «Mirar» (se abre en
    otra pestaña, y el enlace lo dice; para verlas todas a la vez, «👀 Ver
    todas las partidas», abajo). Se refresca por Realtime con el filtro
    `created_by`. Mientras está en juego, no se queda en «N jugadas»: dice
    quién va arriba y por cuánto (`PartidasClase.ventajaDeMaterial`, contado
    de la FEN que ya trae la fila — sin motor, solo piezas, así nunca se
    queda sin decir nada mientras no haya Stockfish corriendo ahí). El color
    nunca va solo: el nombre y el número se escriben siempre.
- **El resumen del cierre las cuenta**: `resumen_de_la_clase` suma partidas
  (cada una para los dos, desde su lado) y la columna «Partidas con
  compañeros» sale solo si hubo. El profe que jugó con un alumno no aparece
  como alumno de su propia clase.
- **A ciegas**: con «Ocultar» puesto, el alumno no tenía nada que seguir. Ahora
  ve la partida escrita (`#jugadas-a-ciegas`) hasta la jugada que se está
  mirando: eso es el ejercicio de visualización.
- **Ajedrez 960** (25/11/2026): «Arrancan desde» ofrece, además de la
  posición inicial y la del tablero, el 960 con una posición sorteada para
  cada pareja o la misma para todos (para comparar después). La posición sale
  de su número, 0 a 959, con la numeración de Scharnagl que usan FIDE y
  Lichess (`PartidasClase.filaDe960`; la 518 es la normal): ninguna se arma a
  mano, el verificador comprueba las 960 contra las reglas y en chess.js, y el
  profe puede nombrarla («la 734»). La lista dice «960 n.º N» leyendo
  `fen_inicial`, que fija la base.
  - **Va sin enroque, a propósito.** Es la misma sala estándar arrancando
    desde otra FEN, y tanto `estandar.html` como `partida-fin` usan chess.js
    0.10.3, que solo enroca con el rey en e1 y las torres en a1/h1. Con los
    derechos de enroque puestos en una FEN de 960 habría enroques que no son
    los del 960; sin ellos, todo lo demás se juega y se cierra igual. El
    enroque del 960 de verdad pide enseñárselo a la sala y a `partida-fin`.
    La pantalla lo dice (la nota bajo «Arrancan desde» y el mensaje al armar).

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-partidas`.**
Está probado que falla de verdad: sin descontar el reloj al mover, o sin
pintar la partida escrita, se cae.

### Las partidas entre alumnos, dentro de la clase

> «Que cuando jueguen, no salgan de la sesión sino que les salga la partida
> ahí mismo como los ejercicios, que yo pueda verlos todos y decidir cuándo
> terminar la práctica.» (1/12/2026)

Antes, «Emparejar» armaba las partidas y el aviso de pareo
(`js/juego-aviso.js`) se llevaba a cada alumno a `estandar.html` a los 4 s:
salía de la clase, y el profe solo tenía la lista con un «Mirar» por partida,
cada uno en otra pestaña. Todo vive en `js/clase-partidas.js`.

- **El alumno juega en una ventana encima de la clase** (`#partida-ventana`),
  igual que los entrenamientos: `estandar.html?room=…&en-clase=1` en un
  marco, en su modo «en clase» (`js/main.js`: sin encabezado, migas, pie ni
  lo que flota). **No se copió el juego a la clase**: es la misma partida de
  siempre, con el reloj que lleva la base, el «Estoy listo», el tablero
  accesible y la voz. Rehacerlo en `sesion.html` era otra copia del juego,
  y la del reloj es justo la que no se puede tener dos veces.
  - Se abre sola, una vez por partida, cuando llega por su canal (dos
    filtros, `white_id` y `black_id`, como el aviso) o al entrar con la
    partida ya armada. **Solo la de la clase en que está**
    (`class_session_id` = la clase abierta): una vieja que quedó en juego no
    se le abre.
  - «Volver a la clase» (o Escape) la esconde sin terminarla, y el aviso
    debajo del tablero deja volver («Volver a tu partida»).
  - **El aviso de pareo no se lo lleva**: `juego-aviso.js` pregunta a
    `window.PartidaEnLaClase.laLleva(row)` antes de avisar, y ese gancho solo
    existe en `sesion.html` (una partida con `class_session_id` la lleva la
    clase). En cualquier otra página el aviso sigue como siempre.
- **El profe las ve todas a la vez**: «👀 Ver todas las partidas» abre
  `#partidas-todas`, una grilla con un tablero chico por partida
  (`ClasesBoard` compacto, blancas abajo), quién juega con cada color, los
  dos relojes y cómo va («le toca a…»). Se pone al día con el mismo canal de
  la lista (una recarga por segundo como mucho) y los relojes corren cada
  segundo con `PartidasClase.relojDe`: corre solo el del que mueve, desde el
  `clock_updated_at` que puso la base, con la hora del servidor
  (`RelojServidor`); antes del «listo», ninguno.
- **Y decide cuándo se termina**: «⏹ Terminar la práctica de partidas» (en la
  tarjeta y en la ventana, solo si hay alguna en juego) pregunta con
  `Avisos.confirmar` y deja terminadas **sin ganador** las de ESA clase que
  siguen en juego (`status = finished`, `result` nulo: lo mismo que
  «Terminar» de Juegos, `js/competir.js`). Las que ya terminaron no se
  tocan. La política `game_rooms_update` ya deja al profe de esos alumnos
  cambiarlas; no hizo falta migración. El trigger de fin de partida no hace
  nada sin resultado (ni revisión ni robo de puntos), que es lo que
  corresponde a una partida cortada.
  - Al alumno le llega por su canal: terminada sin resultado mientras estaba
    en juego = la terminó el profe. Se le cierra la ventana, se vacía el
    marco y se le dice (en pantalla y en voz). Si en cambio terminó jugando
    (mate, tablas, tiempo), la ventana se queda, para que vea cómo terminó.
  - `estandar.js` decía «X ganó con negras» de una partida sin resultado:
    ahora dice «la terminó el profe, sin ganador».

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-partidas`.**
Está probado que falla de verdad: sin abrirle la ventana a la alumna, o
terminando también las partidas que ya habían terminado, o sin cerrarle la
ventana cuando el profe termina, se cae.

### Practicar: cuántos intentos tiene cada alumno

En «🎯 Practicar» el alumno podía reintentar la ronda sin fin: el profe veía
«intento 7» en la grilla, pero no podía decir «tienes tres». Ahora elige
**«Intentos por alumno»** al abrir la ronda (sin límite, 1, 2, 3, 5 o 10) y lo
puede cambiar con la ronda en curso —darles uno más, o cortar los reintentos—
desde el mismo selector de la práctica activa.

- **Se guarda en la ronda**, `practice_sessions.max_intentos` (null: sin
  límite, como siempre; de 1 a 20 por un `check`). Viaja por `crearPractica()`,
  la única puerta, así que vale también para Archivos, Entrenamientos y «Con lo
  justo». Cambiarlo es un UPDATE de la ronda (la política ya le deja al profe
  escribir la suya) y al alumno le llega por el Realtime que ya escucha.
- **Lo hace cumplir la base, no el botón** (migración
  `practica_intentos_por_alumno`, en el trigger que ya protegía la fila del
  alumno, `practica_ayuda_proteger`). Esconder «↻ Reintentar» no basta: desde
  la consola se podía mandar el UPDATE igual. Para el alumno:
  - reintentar es **sumar uno**: `attempts` no vuelve a 1 ni salta;
  - una partida terminada **no vuelve a «playing» sin gastar un intento** —si
    no, el tope se saltaba reiniciando la fila sin tocar el contador—;
  - no se reintenta pasado el tope ni con la ronda cerrada;
  - su fila nueva arranca en el intento 1 aunque mande otra cosa
    (`practica_intentos_al_crear`, BEFORE INSERT).
  Comprobado impersonando a una alumna en un bloque que se deshace solo: con
  tope 2, el 3.º lo rechaza («Ya usaste tus 2 intentos de esta práctica.»), y
  con el profe subiéndolo a 3, pasa. El profe y quien observa no tocan
  `attempts`: el trigger ya les devolvía la fila como estaba.
- **El alumno lo ve escrito**: «Intento 2 de 3.» debajo del estado, y al
  gastarlos «Usaste tus 3 intentos.» (con uno solo, «Esta práctica era de un
  solo intento.»). «↻ Reintentar» no se ofrece, y escribir «reintentar» en el
  cuadro de comandos contesta lo mismo en vez de no hacer nada. Si la base
  rechaza el reintento (el profe bajó el tope justo antes), se dice lo que
  contestó y la partida queda como estaba: `savePracticeGameRow()` devuelve el
  error en lugar de tragárselo.
- **La grilla del profe dice «intento 2 de 3»**, y se pone al día al cambiar el
  tope.

Se aplicó con `execute_sql` (`apply_migration` se colgó dos veces sin aplicar
nada) y se anotó a mano en `supabase_migrations.schema_migrations` con el texto
exacto del archivo (mismo md5). Para que no pidiera la confirmación aparte de
un `drop`, el trigger va con `create or replace trigger`.

**Al tocar esto, correr `node herramientas/verificar-todo.js practica-intentos`.**
Está probado que falla de verdad: sin mandar el tope en la ronda o sin
esconder «Reintentar» con los intentos gastados, salta.

### Practicar: las jugadas de cada intento, para revisarlas en clase

Reintentar reusa la fila de `practice_games` (un solo tablero por alumno en la
grilla), así que las jugadas del intento anterior se perdían. Ahora se guardan
todas, y el profe elige cuál mostrar a la clase.

- **Las guarda la base** (migración `practica_guarda_cada_intento`): el trigger
  `interno.practica_guardar_intento` (SECURITY DEFINER, AFTER UPDATE OF
  attempts) copia el intento que termina a `practice_intentos` —jugadas, cómo
  terminó y su número— en el mismo momento en que el alumno reintenta. El
  intento en curso sigue en `practice_games`; juntos son la ronda entera. Que
  lo haga un trigger y no la página quiere decir que no se saltea y que el
  alumno no lo escribe: la tabla no tiene permisos de escritura para nadie
  desde afuera. Comprobado impersonando: una alumna que reintenta dos veces
  deja sus dos intentos; no puede insertarlos, cambiarlos ni borrarlos; su
  profe los ve, otro alumno no. La lectura es la de `practice_games`, con el
  conjunto armado una vez, más la restrictiva de acceso vigente.
- **«🔁 Revisar los intentos»** en la pestaña Practicar sigue a mano después de
  «Terminar práctica»: es para repasar, no para seguir en vivo. La lista se
  pide **solo al abrirla**, sin Realtime (la práctica ya escucha bastante;
  ver «La práctica no recarga la lista en cada jugada»). Cada alumno, con sus
  intentos del primero al último y cómo terminó cada uno.
- **«📺 Mostrar»** usa la misma puerta que «Mostrar a la clase» de Preguntar,
  `mostrarJugadasALaClase()`, pero **deja todas las jugadas del intento en la
  PARTIDA de la clase** (`dejarJugadasEnLaPartida`: `game_state.moves`), no como
  variante. Una variante se pierde al volver al final o al mover algo, y el
  ejercicio ya terminó: lo que se quiere es revisarlo después, jugada a jugada,
  con la lista de siempre. La clase arranca mirando la posición del ejercicio
  (`vista` en esa jugada, con el nombre si el profe lo marcó) y el profe la
  recorre con las flechas. Si la partida tenía más jugadas después de esa
  posición, se reemplazan y se pregunta antes (y se borran sus comentarios y
  variantes); pasar de un intento a otro no pregunta, porque lo que se
  reemplaza es el intento anterior. Si el tablero ya no tiene la posición de la
  práctica, pregunta antes de mandarla de nuevo. «Decir de quién es al
  mostrarlo» arranca sin marcar, por lo mismo que allá. (La respuesta de un
  alumno a una pregunta sigue yendo como variante: ver «Mostrar la respuesta de
  un alumno a la clase».)

- **Las jugadas van escritas**, numeradas y en algebraica española («1. Rf1
  Rf8 2. Re2»), debajo de cada intento: se lee dónde se equivocó sin tener que
  mostrarlo. Una sola función arma la fila (`filaDeIntento`) para las dos
  listas.
- **También en la ventana de la partida de un alumno** («👁 Mirar y ayudar»):
  «🔁 Ver las jugadas de cada intento» trae solo los suyos (pedidos al abrir la
  lista, filtrados por alumno en la base). El intento en curso es la fila que
  ya se está mirando: crece con cada jugada sin volver a pedir nada, y si
  reintenta se vuelve a pedir la lista. «📺 Mostrar» cierra la ventana —el
  tablero de la clase queda debajo— y lo pasa como variante por la misma
  `mostrarJugadasALaClase()`, para recorrerlo jugada a jugada con la clase. Su
  casilla «Decir de quién es» es aparte y arranca sin marcar.
- **También en el informe del alumno** («🎯 Practicar en clase», ver «Las
  partidas de práctica en el informe» en `informes.md`). Lo que dice cada
  intento —cómo terminó, las jugadas numeradas, el orden— sale de
  `js/practica-intentos.js`, una sola copia para las dos páginas.

**Al tocar esto, correr `node herramientas/verificar-todo.js practica-intentos
clase-mostrar`.** Está probado que falla de verdad: sin ordenar los intentos,
mandando siempre el nombre, sin dejar las jugadas en la partida de la clase o
sin poner al día el intento en curso de la ventana, salta.

### Practicar: perder una ventaja de más de 3 resta 350 puntos

«Cada ejercicio de práctica que se coloque en la clase y que tengan ventaja de
más de 3 puntos y la pierdan, bajarles 350 puntos de clase.» Un ejercicio
ganado que se tira es justo lo que la práctica quiere corregir.

- **La ventaja es la del motor**, la evaluación que ya se guardaba en cada
  jugada para la barra del profe (`practice_games.eval_cp`, en centipeones
  desde las blancas; un mate, ±100000). Más de 3 es **más de 300 desde el
  lado del alumno**. No es el material: con un caballo de más y el rey
  colgado no hay ventaja que perder.
- **La mayor ventaja del intento la lleva la base** (migración
  `practica_ventaja_perdida`): el trigger `practica_ventaja_maxima` (BEFORE
  INSERT OR UPDATE, después de `practica_ayuda_proteger` por el orden
  alfabético) se queda con la mayor de cada `eval_cp` que llega en
  `ventaja_max_cp`; lo que mande el navegador en esa columna se pisa. Al
  reintentar vuelve a empezar, y `practica_guardar_intento` la copia con el
  intento que termina a `practice_intentos`.
- **La posición de salida también se evalúa** (`evaluarPosicionDeSalida()`,
  al abrir la práctica y al reintentar): antes la primera evaluación llegaba
  después de la primera jugada, y quien tiraba la ventaja ahí no la había
  tenido nunca.
- **«La pierdan» es terminar el intento sin ganar**: tablas, mate en contra,
  rendirse o quedarse sin tiempo. Si el profe cierra la ronda con la partida
  en juego, no cuenta: la ventaja no se perdió.
- **Una vez por ejercicio**: perderla en dos intentos de la misma ronda son
  350, no 700. No se guarda la resta: la calculan `ventajas_perdidas(p_clase)`
  y `ventajas_perdidas_del_mes(p_profesor)` (SECURITY INVOKER, con el filtro de
  quién ve qué de los puntos de Habilidades), y la página la suma como una
  regla más de `js/puntos-clase.js` (`REGLAS`, −350), con su signo en el
  desglose («−700») y en la regla escrita («resta 350 puntos»). Quien queda en
  negativo sigue en el podio con su puesto.
- **Como lo demás de `REGLAS`, no entra en Puntos Ajedrez** al cerrar la clase
  (ver «Qué fuentes de puntos se decidió cubrir» en `puntos-y-premios.md`):
  las prácticas ganadas tampoco suman ahí, y restar solo lo malo sería injusto.
- **El alumno lo ve escrito en su tarjeta** (`#practice-ventaja-aviso`):
  mientras juega con más de 3, «si no ganas, se te restan 350 puntos»; si no
  ganó, que se le restan.
- La evaluación la calcula el navegador del alumno, como el resultado de la
  partida: es la confianza que ya tenía toda la práctica contra el motor.

Comprobado impersonando a una alumna en un bloque que se deshace solo:
escribirse `ventaja_max_cp` no cambia nada; con +4,5 y después −0,2 queda en
450; jugando no resta, en tablas sí (1); al reintentar vuelve a null y el
intento guardado se lleva sus 450; perderla otra vez en la misma ronda sigue
siendo 1.

**Al tocar esto, correr `node herramientas/verificar-todo.js practica-ventaja`.**
Está probado que falla de verdad: con otra resta que no sea 350, salta.

### Antes y después de la clase: el plan marcado, la tarea de repaso y «Tu última clase»

La clase empezaba en «Mi plan» y terminaba en «Cerrar la clase», pero ninguno
de los dos lados se enteraba del otro: el plan no sabía hasta dónde se llegó,
el cierre pedía escribir de nuevo lo que se trabajó, y el alumno se iba de la
clase sin nada en la mano.

- **«☐ Ya lo di» en cada renglón del plan** (`aria-pressed`). Se guarda en
  `clase_plan_hecho` —la clase y el renglón—, y no en el plan: el mismo plan se
  da en varias clases y en cada una se llega hasta donde se llega. Es un hecho
  que el profe afirma, no algo que se pueda deducir de otras filas, así que se
  guarda. La RLS deja escribir solo a quien dio la clase (comprobado
  impersonando: otro profesor no lee ni escribe, el alumno no lee).
- **La nota del cierre se propone sola** con lo que se marcó («Del plan:
  Lucena; Philidor.»), con los títulos y sin los emojis: esa nota termina
  impresa en el reporte de actividades. Solo si está vacía: lo que el profe ya
  escribió no se pisa.
- **Al cerrar queda el enlace a la tarea de repaso**: `tareas.html?clase=<id>`
  marca a los que asistieron (lo lee de `class_attendance`) y pone «Repaso de
  la clase: …» como título. Viaja solo el id de la clase, como la bitácora
  manda solo el id de la nota. El título de la clase le gana al que se propone
  del primer renglón y queda como elegido: cambiar los renglones no lo pisa.
- **«Tu última clase» en el panel del alumno** (`clases.html`): la última clase
  en línea de las dos últimas semanas, con lo que hizo —su fila de
  `resumen_de_la_clase`, que la RLS le da solo a él— y, plegado, lo que
  contestó en cada pregunta de ESA clase, con la opción escrita y si estuvo
  bien. Si no estuvo ni hizo nada en ella, la tarjeta no sale. Lo pinta
  `js/resumen-clase.js`, la misma copia que el cierre y el registro.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-resumen
tareas panel`.** Está probado que falla de verdad: con el enlace sin el id de
la clase salta la comprobación del cierre.

### Repasar mis clases: lo que pasó en la clase no se pierde al cerrarla

La partida de la clase —con su arranque, sus variantes y lo que el profe
comentó de cada jugada— solo la veía quien la guardaba (`saved_games_select`:
`created_by = auth.uid()`), y solo si se acordaba de «💾 Guardar PGN». El
alumno que quería repasar lo que vio no tenía cómo. Ahora
(`repasar-clases.html`, tarjeta «🎞️ Repasar mis clases» en Aprender, junto a
Estudio):

- **La partida queda ligada a su clase** (`saved_games.class_session_id`). La
  pone la base con el trigger que ya usan preguntas, prácticas y partidas de
  la clase, `ligar_a_la_clase_abierta`: la clase abierta de quien guarda. Lo
  guardado fuera de clase queda sin clase y sigue siendo solo del profe.
- **La ve quien ASISTIÓ** (y, si el profe la compartió al cerrar, sus alumnos que
  faltaron: ver «La clase como lección para quien faltó»): `saved_games_select_asistentes` mira
  `class_attendance`; un compañero que no fue no la recibe. Como el resto de
  la clase, solo con el acceso vigente (`saved_games_exige_acceso_sel`,
  restrictiva). El insert solo deja ligarla a una clase propia. Comprobado
  impersonando roles en SQL (migración `20260928235055`): el profe la ve, la
  alumna que asistió la ve, el compañero que no fue no, y colgarla de la clase
  de otro profe se rechaza.
- **Al cerrar la clase se guarda sola** (`guardarLaClaseAlCerrar()`), ANTES
  de marcarla cerrada —si no, el trigger ya no la encuentra abierta—, salvo
  que no tenga jugadas o que ya se haya guardado igual con el botón
  (`firmaDeLaClase()`). Si falla, la clase se cierra igual: el registro y la
  asistencia importan más.
- **Se guarda la clase en crudo** (`saved_games.datos`: la forma de
  `js/pgn-clase.js`) al lado del PGN, en los tres guardados (el botón, la
  línea archivada al «Jugar desde aquí» y el del cierre). El visor recorre el
  MISMO árbol del que sale el PGN (`PgnClase.arbol`, que se exportó para
  esto): la línea principal, cada variante entre paréntesis donde nace, el
  comentario con el signo dicho en palabras y por `textContent`. Las partidas
  de antes (sin `datos`) muestran la línea del PGN y lo dicen.
- Se recorre con botones o con las flechas, Inicio y Fin del teclado; el
  estado («Jugada 2… Cf6 (variante)») es región viva.
- `node herramientas/verificar-todo.js repasar-clases` lo prueba en un
  navegador y comprueba que los tres inserts de `sesion.js` lleven `datos` y
  que el guardado del cierre vaya antes del `ended_at`.

#### Jugar contra el motor desde la clase

Las posiciones de la clase solo se miraban: no había cómo seguir jugándolas
contra el motor, que en la clase en vivo solo existe cuando el profe lanza
una práctica. Ahora (17/11/2026) «♟ Jugar desde aquí contra el motor», debajo
de los botones del visor (o «jugar» en su recuadro), arranca una partida
desde **lo que se ve**: la jugada de la partida o la posición aparte de una
pregunta del profe («Ver la posición», que se pinta sin moverse de la
jugada).

- **El mismo motor que la práctica de la clase**: `PracticeEngine.responder`
  (`js/practice-engine.js` sobre `js/shared-engine.js`), Stockfish por Elo
  (1500, 1800 o máxima) con plazo y jugada de respaldo, así el tablero nunca
  se queda «pensando». El alumno juega con el bando al que le toca.
- **Un tablero a la vez**: mientras se juega, el de la partida y sus botones
  se esconden (`#visor-mirar`). Dos tableros visibles eran dos paradas
  «Tablero» y quien no ve no sabía en cuál jugaba. Las flechas globales del
  visor no mueven la partida escondida.
- **Sin ver**: su propio recuadro (jugadas escritas, «otra vez», «terminar»,
  las preguntas de siempre) y su `TableroAccesible`; cada jugada, la del
  alumno y la del motor, se dice CONTADA en el renglón de estado (región viva)
  y con la voz del sitio. Con la cuenta ciega el foco va al recuadro.
- **Se vuelve a donde se estaba**: «Terminar y volver a la partida» deja el
  visor en la misma jugada (o en la misma posición de la pregunta). Una
  respuesta del motor que llega después de terminar o de empezar otra vez se
  descarta (`turnoDeJuego`). Abrir otra clase termina la práctica.
- **No se guarda en la base**: es práctica del alumno, no una entrega; el profe
  no la ve. Si algún día se quiere que la vea, irá a `practice_games` como la
  de la clase en vivo, con su política.
- `verificar-repasar-clases.js` la prueba con un motor de mentira (tocando,
  escribiendo, jugada imposible, «otra vez», «terminar», «jugar» desde el
  recuadro, la posición aparte y el mate que termina sin que el motor juegue).

### El alumno elegido al azar para responder

«🎲 Elegir a un alumno al azar», en «Alumnos conectados»: sale uno de los
conectados y al elegido le sale en grande en su pantalla, «¡Te eligieron para
responder!». El profe ve a quién eligió y ahí mismo le puede dar una insignia o
trofeos (el mismo panel de Trofeos de su renglón), elegir a otro o marcar que ya
respondió.

- **Cuántas veces le tocó a cada uno queda en la base** (`clase_elegidos`: una
  fila por elección, con su clase). El profe la ve escrita en el mismo
  recuadro, primero los que menos llevan —«todavía no», «1 vez», «2 veces»—,
  con los conectados aunque tengan cero y quien ya pasó aunque se haya ido. La
  RLS deja leer y escribir solo a quien dio la clase, y solo sobre alumnos
  suyos (comprobado impersonando: otro profe y el alumno no leen ni escriben, y
  un alumno ajeno no se puede anotar). Son pocas filas por clase, así que se
  cuentan en la página sin miedo al tope de mil.
- **El sorteo elige entre los que llevan menos**
  (`PartidasClase.elegirConMenos`), con esa misma cuenta: nadie repite hasta
  que les toque a todos, y quien se conecta tarde (con cero) entra primero.
  Antes la cuenta vivía en la memoria de la página y se perdía al recargar.
- **Va en `game_state.elegido` ({id, at, nombre}) y no en un mensaje suelto de
  Realtime**, por lo mismo que la vista: quien recarga justo en ese momento se
  entera igual. Solo el profe lo cambia (`protect_game_state_teacher_columns`;
  comprobado impersonando: la alumna con el control no se puede elegir sola) y
  un CHECK exige la forma.
- **El texto no tiene género**: «¡Te eligieron para responder!», no «Has sido
  el elegido», porque la cuenta no dice si es alumno o alumna y adivinar se
  equivoca con alguien.
- **El aviso grande sale una vez por elección**: al cerrarlo («¡Voy!») se
  recuerda en la pestaña (`sessionStorage`), así que recargar no se lo vuelve a
  poner encima; queda una franja «Te toca responder» hasta que el profe marca
  que ya respondió. Un aviso de hace más de 15 minutos no se pinta: es de otra
  pregunta. El foco va al botón y con el Modo Adaptado se dice en voz.
- **La ruleta** (los nombres girando un momento) no corre con «reducir
  movimiento», y mientras gira el nombre no es región viva: se anuncia solo el
  final.
- **Los demás ven a quién eligieron**, escrito debajo de su tablero («Tu profe
  eligió a Beto Mora para responder»), sin el aviso grande ni nada que les tape
  la pantalla. El nombre viaja en la misma elección (`elegido.nombre`, lo pone
  el profe desde la presencia): así lo ve también quien recarga antes de que le
  llegue la presencia. Con el Modo Adaptado se dice en voz, una vez por
  elección. Se va cuando el profe marca que ya respondió.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-elegido`.**
Está probado que falla de verdad: sin mostrar el aviso grande, se cae.

### La lista de alumnos conectados, un renglón por alumno

Con 20 alumnos, la lista de «Alumnos conectados» era un desorden: cada uno
traía cuatro controles (📝, 🏆, el color y «Dar control») que no cabían al lado
del nombre y caían en dos renglones más, y el selector de color solo sirve para
el que tiene el control.

- **Un renglón por alumno**: el punto, su foto, el nombre (cortado si no cabe,
  entero al pasar el puntero) y cuatro iconos: 📝 bitácora, 🏆 trofeos, 🎮
  control y 🚪 sacarlo de la clase (ver «Sacar a un alumno de la clase»). Cada uno dice qué hace y a quién (`aria-label`: «Darle el control a
  Ana Rojas»); la leyenda de arriba los explica en palabras. El título dice
  cuántos hay conectados.
- **Lo que es de uno solo va en su segundo renglón**: el color con que mueve y
  «Quitar control» al que tiene el control (se le da con ambos colores y se
  cambia ahí mismo, sin quitárselo); «Darle la palabra» y «Bajar» al que
  levantó la mano. Esos dos renglones van resaltados.
- **El control se ve al toque**: `setActivePlayer` repinta la lista apenas la
  base lo confirma, sin esperar el eco de Realtime.
- «Participación en esta clase» (que repite los 20 nombres) va cerrada de
  entrada, a un clic.
- En el celular, el CSS de la columna de herramientas lleva cada botón a 44 px
  para el dedo (ver «La clase en el celular del profe»).

**Al tocar esto, correr `node herramientas/verificar-todo.js
clase-participacion clase-elegido clase-notas trofeos foto-perfil
clase-movil`.** Está probado que falla de verdad: sin repintar al dar el
control, salta.

### Sacar a un alumno de la clase

Por si alguien entra por error (un alumno de otro grupo del mismo profe, por
ejemplo): el profe lo saca y el alumno deja de ver la clase al instante.

- **Quien decide es la base** (migración `clase_sacados`, comprobada
  impersonando). `clase_sacados` guarda un renglón por clase y alumno, sin
  política de escritura: la escriben `sacar_de_la_clase()` y
  `dejar_volver_a_la_clase()`, que solo deja usar al dueño de la clase o a
  quien administra (`interno.puedo_sacar_de()`). Mientras esté sacado, las
  políticas restrictivas `*_no_sacado` le rechazan, en ESA clase, la
  asistencia, el tiempo en clase, las respuestas a las preguntas (también
  cambiarlas) y los resultados del calentamiento. Una consola no lo salta.
- **No se borra nada.** Dejarlo volver marca `devuelto_at`; sacarlo otra vez
  lo deja en nulo. Lo que hizo antes de que lo sacaran (asistencia, lo que
  contestó) se queda: si el profe se equivocó de alumno, no pierde nada.
  También porque la base pide confirmación para un `delete` en una
  migración, y una que borraba la asistencia al sacarlo se canceló.
- **El profe**: el 🚪 de su renglón, con confirmación («Sacarlo de la
  clase»). Sale de la lista de conectados y aparece en «Sacados de esta
  clase» (cerrada, a un clic), con «↩️ Dejarlo volver». Si una pestaña vieja
  del sacado se sigue anunciando en la presencia, el profe no lo ve.
- **El alumno**: le llega el aviso `sacar` por el canal de presencia. Ese
  aviso lo puede mandar cualquiera conectado al canal, así que no se le cree:
  la página pregunta a la base (`clase_sacados`, que el alumno lee solo lo
  suyo) y solo si es verdad se va: deja de anunciarse, cierra su tiempo en
  clase, se desconecta de todos los canales y ve «🚪 Tu profe te sacó de esta
  clase», con «🔄 Intentar de nuevo» y «Volver a la Academia». El foco va al
  título, para que el lector de pantalla lo diga. Al cargar la página se
  pregunta igual (`checkOpenClassSession`), así que recargar no lo vuelve a
  meter, y no marca asistencia.
- Vale para ESA clase: en la siguiente que abra el profe entra normal.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-sacar
clase-participacion`.** Está probado que falla de verdad: sin la pregunta a
la base al cargar, salta.

### La participación oral: cómo respondió, y la cola de manos levantadas

El turno al azar decía a quién le tocaba, pero no cómo le fue; y «Levantar la
mano» ya existía, pero el profe veía las manos sin saber quién la levantó
primero. Las dos cosas terminan en el mismo registro: `clase_elegidos`, una
fila por turno de palabra (migración `participacion_oral_en_la_clase`,
comprobada impersonando).

- **Cómo respondió**: «✅ Bien», «🤔 Casi» o «Terminar sin anotar». Cualquiera
  termina el turno; los dos primeros anotan `resultado` en la fila de ESE
  turno (la que devolvió el insert, o —si el profe recargó en medio— la última
  sin anotar de ese alumno). La cuenta del recuadro lo dice escrito («2 veces:
  1 bien, 1 casi»). Solo quien dio la clase anota: el alumno lee lo suyo
  (política `clase_elegidos_select_propio`, para «Tu última clase») pero no se
  puede calificar, y otro profe no cambia nada. Un CHECK acepta solo `bien` y
  `casi`.
- **Las manos van en el orden en que se levantaron**: levantar la mano anuncia
  la hora en la presencia (`hand_at`), y la lista del profe pone primero las
  manos, ordenadas por esa hora, con el puesto ESCRITO («🖐️ 1.º»): el orden de
  la lista solo no lo dice. Sin la hora, la lista salía en el orden en que
  llegó cada presencia, que no es el orden en que pidieron la palabra.
- **«🗣️ Darle la palabra»** es un turno más, de origen `mano`, por la misma
  puerta que el sorteo (`darTurno`): le baja la mano, queda en
  `game_state.elegido` con `motivo: 'mano'` y en `clase_elegidos`. A quien la
  pidió le sale «¡Tienes la palabra!» (no «te eligieron»: la pidió él) y los
  demás leen «Tu profe le dio la palabra a …».
- **El resumen de la clase cuenta los turnos**: `resumen_de_la_clase` suma
  `turnos`, `turnos_bien` y `turnos_casi`, y la tabla del cierre, del registro
  y de «Tu última clase» trae la columna «Participación» («3 turnos: 1 bien,
  1 casi, 1 sin anotar») solo si hubo.
- La fila de acciones de cada alumno se acomoda en varias líneas: con «Darle
  la palabra» ya no cabía en un celular y el selector de colores quedaba
  cortado.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-participacion
clase-elegido clase-resumen`.** Está probado que falla de verdad: sin ordenar
por la hora de la mano, o sin guardar el resultado, salta.

### La pregunta dirigida y las respuestas en el tablero

Con alguien con el turno (al azar o por mano levantada), «❓ Preguntarle con el
tablero» le hace a ESA persona la pregunta de «¿qué jugarías?» sobre la
posición del tablero. Y cualquier pregunta de jugada (dirigida o para todos) se
ve en vivo en el tablero de cada alumno, como las partidas de Practicar.
Migración `pregunta_dirigida_y_respuestas_en_curso`, comprobada impersonando.

- **`questions.para_alumno`**: la pregunta es de una sola persona. Que los
  demás no la contesten lo pone la base, no la pantalla:
  `respuesta_calificar_y_plazo` rechaza la respuesta de cualquier otro («Esta
  pregunta es para otro alumno.»). Probado: la alumna de la pregunta contesta,
  otro alumno no, ni en `question_answers` ni en `respuestas_en_curso`.
- **Los demás ven para quién es y no se les abre nada encima**: una línea
  «Tu profe le hizo una pregunta a … Piensa tu respuesta en silencio.» (el
  nombre viaja con el turno, en `game_state.elegido`; sin él dice «un
  compañero»). A la persona le sale la pregunta con «Esta pregunta es solo para
  ti», detrás del aviso grande de que la eligieron.
- **Lo que va jugando cada uno va a `respuestas_en_curso`, no a
  `question_answers`**: los informes, los trofeos, las insignias y el tiempo
  por sección cuentan las filas de `question_answers`, y una respuesta a medias
  no es una respuesta. Una fila por alumno y pregunta (la clave primaria), que
  el alumno solo escribe en una pregunta abierta de su profe que sea para todos
  o para él; la leen él, quien hizo la pregunta y administración, no los
  compañeros. Se manda en fila (`colaEnCurso`) para que una jugada vieja no
  llegue después de una nueva, y si falla no frena al alumno.
- **«Respuestas en el tablero»**, debajo del tablero del profe (como los de
  Practicar, y por eso también en modo sencillo, que esconde la pestaña
  Preguntar): un tablero por conectado, o solo el de la persona si es
  dirigida. Dice escrito en qué va: «Todavía no mueve», «Pensando… lleva 1 de
  2 jugadas: d4 d5» (cuenta las suyas, no las del motor) o «Respondió: e4 ·
  sin calificar», y con la respuesta mandada trae «✅ Correcta» / «❌ A
  revisar» ahí mismo, por el mismo `setAnswerCorrect` de la lista. La escucha
  de Realtime va filtrada por la pregunta (`question_id=eq.…`) y se cambia al
  cambiar de pregunta. Las de opciones no se contestan moviendo: no tienen
  tableros.
- **`resumen_de_la_clase` cuenta a cada uno sus preguntas**: las de toda la
  clase y las dirigidas a él. Una pregunta dirigida a otro no le suma una «sin
  responder».

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-dirigida
clase-preguntas clase-elegido`.** Está probado que falla de verdad: sin mandar
`para_alumno`, con la pregunta abierta para todos en la pantalla de los demás,
sin mandar las jugadas en curso, o mostrando todos los tableros en una
dirigida, salta.

### Tiempo para pensar

Una cuenta regresiva que ve toda la clase, sin abrir una pregunta: «2 minutos
para analizar la posición». Está en «El tablero — lo ve toda la clase» (a la
vista también en modo sencillo): cuánto tiempo, qué pensar (opcional, hasta 140
letras) y «⏳ Tiempo para pensar». Migración `game_state_tiempo_para_pensar`,
comprobada impersonando.

- **Va en `game_state.pensar`** (`{at, segundos, texto}`), por lo mismo que la
  vista y el elegido: quien recarga o entra tarde la ve igual. Un CHECK
  acepta solo esa forma, de 5 segundos a una hora.
- **Solo el profe lo pone** (`protect_game_state_teacher_columns`: al alumno
  con el control se le devuelve lo que había).
- **La hora de arranque la pone la base**: un `at` nuevo se cambia por
  `now()`, y la pantalla del profe usa el que devuelve el `update`. «+30
  segundos» manda el mismo `at` y se conserva: solo se alarga. Como en las
  preguntas con tiempo, cada pantalla cuenta contra su propio reloj, así que
  una computadora con la hora corrida lo ve corrido por lo mismo.
- **Lo que falta se calcula, no se guarda**
  (`PreguntaClase.estadoPensar`): se termina sola, dice «⏰ ¡Se acabó el
  tiempo!» ocho segundos más y después se va. «Terminar ya» lo deja en null.
- **Al profe, cuando se acaba, le ofrece «🎲 Elegir a alguien para
  responder»**: quita el aviso y sortea igual que el botón de Alumnos.
- **El aviso lo ven todos, también el profe**, que suele compartir su
  pantalla. El reloj cambia cada segundo y por eso NO es región viva: se dice
  en voz aparte (`#pensar-voz`) al empezar, a los 10 segundos y al terminar.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-pensar
clase-elegido`.** Está probado que falla de verdad: sin pintar qué pensar, con
«+30» mandando un arranque nuevo, sin decir que se acabó, sin irse solo, o sin
leer `pensar` de la fila, salta.

### La pregunta de salida

Al cerrar la clase, junto al título y la nota, el profe puede hacer una última
pregunta sobre lo visto: «🌡️ ¿lo entendiste?» o «❓ ¿qué jugarías?» en la
posición del tablero. Lo que contestan dice si el tema quedó o hay que
repetirlo, y se lo recuerda al profe cuando abre la clase siguiente, que es
cuando lo va a usar. Migraciones `pregunta_de_salida` y
`question_answers_el_alumno_solo_la_suya`, comprobadas impersonando.

- **Es una pregunta como cualquiera, marcada `questions.de_salida`**: los
  alumnos la contestan igual, el plazo y la calificación son los mismos. El
  termómetro sale por `hacer_pregunta_de_opciones` y se marca después con un
  `update` (lo permite `questions_update` a quien la hizo); la de jugada lleva
  `de_salida` en el insert.
- **La cuenta la hace la base**: `salida_de_la_clase(clase)`, SECURITY
  INVOKER, toma la ÚLTIMA de salida de esa clase y dice cuántos asistieron,
  cuántos contestaron y cómo les fue. Del termómetro (opciones sin calificar)
  cuenta la opción: la primera es «bien», la segunda «a medias», el resto
  «mal»; de una de jugada, la calificación. Probado: el profe ve todo, otro
  profe nada, una alumna solo lo suyo.
- **El veredicto lo dice la página** (`ResumenClase.veredictoSalida`, una sola
  copia): «más o menos» vale la mitad; con 70 % o más «✅ El tema quedó», con
  40 % o más «🤔 Quedó a medias: conviene un repaso corto», y si no «🔁
  Conviene repetir el tema la próxima clase». Siempre con los números escritos
  («2 de 8 alumnos contestaron: 1 lo entendió, 1 no lo entendió»). Lo que falta
  calificar no cuenta: se dice, y si falta todo, no adivina.
- **Se ve en tres lugares**: en el cierre (cambia con cada respuesta: la
  escucha de `question_answers` lo refresca aunque la pregunta vigente no se
  haya cargado), en «Qué hicieron» del registro del panel, arriba de la tabla,
  y al profe al entrar a la clase siguiente («📌 La clase pasada («…»), la
  pregunta de salida dijo: …»). Al alumno no se le muestra: su cuenta sería
  solo la suya.
- **De paso se cerró un agujero**: desde 20260914 cualquier alumno podía LEER
  las respuestas de sus compañeros a las preguntas de su profe, con el ✅/❌
  que la pantalla promete «en privado». La política de 20260914 copió a
  `question_answers` la condición de `questions` («creada por mi profesor») y
  la de 20260915 la pasó a `es_mi_profesor()`. Ahora el alumno ve solo la
  suya, como decía la original. El conteo sin nombres que ve la clase sale de
  `resultados_de_la_pregunta()`, SECURITY DEFINER, que no depende de esto; las
  funciones de informes (INVOKER) le dan a un alumno solo lo suyo.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-salida
panel`.** Está probado que falla de verdad: sin marcar la de jugada o el
termómetro, sin el recordatorio al entrar, con «más o menos» valiendo cero, sin
refrescar al llegar respuestas, o sin la línea del registro, salta.

### Mostrar la respuesta de un alumno a la clase

En «Respuestas en el tablero», cada respuesta ya mandada trae «📺 Mostrar a la
clase»: pasa al tablero de todos para comentarla. Sin migración.

- **Va como una variante que mira el profe** (`game_state.vista`), no como
  jugadas de la partida: la partida de la clase no se toca, y al volver al
  final todos la ven de nuevo, como cualquier variante. La vista nace en la
  jugada de la partida donde está la posición de la pregunta
  (`jugadaDeLaPosicion`: compara pieza, turno, enroques y al paso) y sigue con
  las jugadas del alumno.
- **Si esa posición ya no está en el tablero** (el profe mandó otra después
  de preguntar), lo dice y pregunta antes de reemplazar la partida («Mandar la
  posición y mostrarla»). Cancelar no toca nada.
- **De quién es, solo si el profe quiere**: la vista lleva `respuesta:
  {nombre}` (null = sin nombre). La casilla «decir de quién es» arranca sin
  marcar: mostrar una respuesta equivocada con nombre puede avergonzar. La
  clase lee «📺 Así lo resolvió Ana Rojas: 1. e4 e5 2. Nf3.» o «… un
  compañero …».
- El tablero no guarda ese dato, así que la página se queda con la vista que
  llegó (`vistaRecibida`) y se lo suma a la que se ve si es la misma
  (`vistaQueSeVe`). En cuanto el profe se mueve, la vista nueva ya no lo trae
  y el cartel cambia solo.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-mostrar
clase-vista`.** Está probado que falla de verdad: con el nombre siempre, con la
variante sin la parte de la partida, reemplazando la partida aunque se
cancele, o sin pasarle el autor a lo que ve el alumno, salta.

### Repasar lo que no quedó

Si la pregunta de salida de la clase pasada dijo «🔁 repetir» o «🤔 a
medias», el recordatorio del principio dice qué se vio del plan en esa clase
(«Se vio: «♟️ Regla del cuadrado».») y ofrece «🔁 Repasarlo en Mi plan»: abre
ese plan con esos renglones arriba y marcados, escrito («🔁 Para repasar: la
pregunta de salida de la clase pasada dijo que no quedó»). Si quedó, nada.

- **No se guarda nada**: sale de la pregunta de salida
  (`salida_de_la_clase`) y de lo que se marcó como dado en esa clase
  (`clase_plan_hecho`). Si no se marcó nada del plan, solo queda el veredicto.
- El orden es un `sort` estable: lo de repasar primero y el resto como estaba.
  Si ya había un plan abierto, se vuelve a pintar.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-salida
planes`.** Está probado que falla de verdad: sin subir lo de repasar, o
proponiéndolo aunque el tema haya quedado, salta.

### Notas rápidas desde donde se mira

La bitácora en la clase ya existía (el 📝 del renglón de cada alumno), pero
había que ir a la lista de alumnos, buscarlo y escribir todo. Ahora se anota
desde donde el profe está mirando, con lo que vio. Migración
`notas_en_clase_y_clase_para_ausentes`, comprobada impersonando.

- **«📝 Anotar en su bitácora»** en cada tablero de «Respuestas en el
  tablero», en cada tablero de Practicar y en la caja de quien tiene el
  turno. Abre la bitácora de ESE alumno (la misma, `NotasAlumno.montarPanel`,
  con `enClase`) con el cursor listo para escribir.
- **La posición va marcada cuando se abre desde su tablero** («Con la
  posición de su respuesta», «… de su partida»). Desde la lista de alumnos o
  la caja del elegido se ofrece la del tablero de la clase, sin marcar: ahí no
  se sabe si la posición tiene que ver.
- **Comienzos rápidos**: «Le costó», «Lo hizo muy bien», «Hay que repasar»,
  «Se distrajo». Un toque pone el comienzo; cambiar de comienzo no lo duplica.
- **Toda nota escrita en clase queda en la clase**
  (`notas_alumno.class_session_id`). El trigger `notas_alumno_clase_propia`
  rechaza colgarla de la clase de otro profe, también al editarla; un CHECK,
  una posición con forma rara.
- La nota guardada dice «🏫 En clase» y dibuja su posición. Ver «La nota
  lleva la clase y la posición» en seguimiento-del-alumno.md.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-notas
notas informes`.** Está probado que falla de verdad: sin mandar la posición o
la clase, duplicando el comienzo, marcando la posición también desde la lista,
o sin dibujarla, salta.

### La clase como lección para quien faltó

«Repasar mis clases» era solo de quien asistió. Ahora el profe decide al
cerrar si los que faltaron también la repasan, y el repaso trae las preguntas
que se hicieron en la clase, para pensarlas antes de ver la respuesta.

- **«📤 Que la repasen también los que faltaron»**, al cerrar, sin marcar:
  `class_sessions.para_ausentes`. La política `saved_games_select_ausentes`
  le da la partida de esa clase a los alumnos del profe
  (`interno.profesores_de`), y a nadie más. Sin marcarla, sigue como antes:
  solo quien asistió. En la lista, quien no fue lee «📤 Te la perdiste: tu
  profe la compartió» (su asistencia la lee de la base).
- **Las preguntas de la clase** (`questions.class_session_id`) salen debajo
  de las jugadas, en orden. La que se hizo en una posición de la partida lleva
  a esa jugada y, al llegar ahí, un aviso dice «❓ Acá tu profe preguntó: …
  Piénsalo antes de seguir». La que salió de Táctica o de un archivo se
  muestra en el tablero aparte. Lo que el alumno contestó en clase, si estuvo,
  va escrito con su nota.
- **La respuesta del motor, solo cuando la pide** («Ver la respuesta del
  motor»). La base se la da solo de preguntas YA CERRADAS
  (`question_engine_answers_select_alumno`): con la pregunta abierta sería la
  respuesta servida. Comprobado impersonando: con la pregunta abierta no la
  lee, cerrada sí, y un alumno de otro profe nunca.
- El doble de `lib/doble-entreno.js` ahora filtra `.in()` de verdad (antes lo
  ignoraba y devolvía todo).

**Al tocar esto, correr `node herramientas/verificar-todo.js repasar-clases
clase-salida`.** Está probado que falla de verdad: sin decir que se la
perdió, con la respuesta del motor a la vista, sin el aviso en la posición, o
sin mandar `para_ausentes` al cerrar, salta.

### El mapa de jugadas, el calentamiento y el podio

Tres cosas que ve toda la clase y que, por eso, van en `game_state` como la
vista, el elegido y el tiempo para pensar: quien recarga o entra tarde las ve
igual. Solo el profe las pone: `protect_game_state_teacher_columns` le devuelve
lo que había a cualquier otro (comprobado impersonando). Sus formas las revisan
CHECK envueltos en `coalesce(…, false)`: **un CHECK que da NULL cuenta como
aprobado**, y con una clave que falta (`{"lineas": []}` sin `question_id`)
`jsonb_typeof` da NULL. Pasaba también en `elegido` y `pensar`; la migración
`game_state_formas_sin_nulos` los arregló a los cinco.

- **El mapa de jugadas** (`game_state.encuesta`). «🗺️ Pasar el mapa de jugadas
  al tablero de la clase», en la pregunta activa (solo las de jugada): las
  cinco jugadas más elegidas van como flechas al tablero de todos, por orden
  de votos (verde, azul, naranja, rojo, negro), y debajo del tablero va
  **escrito** qué jugada es cada color y cuántos la eligieron: la flecha sola
  no dice cuál es cuál. Sin nombres; los números salen de
  `resultados_de_la_pregunta()`. Si el tablero ya no tiene la posición de la
  pregunta, se pregunta antes de mandarla (con `Avisos.confirmar`, como
  «Mostrar a la clase»). Se quita con «Quitar el mapa», al borrar las flechas
  o al mandar otra posición: una leyenda sin sus flechas mentiría.
- **La posición de calentamiento** (`game_state.calentamiento`). «🔥
  Calentamiento» en cada posición del plan y en cada ejercicio de Táctica.
  Cada alumno la juega en su propio tablero, sin que cuente como pregunta ni
  quede en ningún lado. La primera jugada se compara con la solución: la de
  Táctica (viene en SAN y se guarda en UCI, que no depende de cómo se escriba)
  o, en una posición del plan, la que calcula el motor en la computadora del
  profe al mandarla. Así el alumno no carga el motor. Puede intentarlo otra vez
  o ver la solución. **Quién lo resolvió va en la presencia** (el `at` del
  calentamiento, en `metaDePresencia()`), no en una tabla: es de ese rato. El
  profe ve «1 de 2 conectados ya lo resolvieron».
  En Modo Adaptado se contesta escribiendo (`ClaseAdaptada.montar`, la misma
  puerta que el clic).
  `metaDePresencia()` junta todo lo que anuncia cada uno: antes había tres
  `track()` con tres pedazos distintos, y **cada `track()` reemplaza el
  anterior entero**: levantar la mano borraba a quién miraba el profe.
- **Los puntos de la clase y el podio** (`js/puntos-clase.js`,
  `game_state.podio`). Los puntos salen de `resumen_de_la_clase` (lo contesta
  la base, con su RLS) con una regla que se lee escrita en la pantalla. No se
  guardan: se derivan de las filas de la clase. Se ven en «🏆 Puntos de esta
  clase» (en «Alumnos conectados»), con de dónde sale cada uno, y en el cierre. Los
  empatados comparten puesto: nadie queda segundo por el orden alfabético.
  «Mostrar el podio a la clase» manda una foto a `game_state.podio`, **con o
  sin nombres**: sin nombres, cada alumno se reconoce por su id y ve igual
  «Tú: 4.º lugar con 3 puntos», aunque no esté entre los tres primeros.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-encuesta`.**
Está probado que falla de verdad: con la leyenda sin el nombre del color, sin
quitar el mapa al borrar las flechas, dando por buena cualquier jugada del
calentamiento, guardando la solución en SAN, sin el cuadro para escribir, con el podio sin nombres que los
lleva igual o con el lugar del alumno tomado de otro, salta.

### La clase juega votando

«🗳️ La clase juega» (pestaña Preguntar): la clase juega una partida contra
el motor o contra el profe desde la posición del tablero.

- **Cada turno de la clase es una pregunta de jugada con tiempo**, la de
  siempre (`crearPregunta` con su `prompt` y su `tiempo_limite`), no un
  mecanismo aparte. Por eso cuenta para los puntos, se ve en «Respuestas en
  el tablero», el motor calcula su respuesta y entra en el repaso personal.
- Al cerrarse (se cierra sola unos segundos después del plazo, porque la base
  acepta votos hasta 5 s después; o con «Jugar ya la más votada») **se juega
  la más votada, por la misma puerta que el clic** (`board.jugar`): así se
  transmite, se registra y avisa a `onMove` como cualquier otra jugada.
  **Con empate se sortea entre las empatadas y se dice** («hubo empate entre
  Ac4, Cf3 y se sorteó»): elegir siempre la primera favorecería el orden
  alfabético.
- Si nadie votó, o el tablero cambió durante la votación, no se juega nada y
  se ofrece «Seguir la partida».
- **El motor contesta desde la computadora del profe** (`PracticeEngine`, con
  la fuerza elegida); contra el profe, la partida espera su jugada en el
  tablero, y con ella se abre la votación siguiente (`despuesDeJugarEnLaPartida`,
  enganchado a `onMove`).
- El estado vive en esa página (`sessionStorage`), no en la base: es del rato
  de la clase. Al recargar, la partida queda en pausa y se sigue con un botón,
  para que una recarga no abra una votación sola.

### El repaso personal

Al cerrar la clase, «📌 Mandarle a cada uno su repaso» manda UNA tarea
(`crear_tarea`) con un renglón `completar` que abre
`repasar-clases.html?repaso=<clase>`. Cada alumno ve ahí **solo las preguntas
de jugada que a él no le salieron**.

- **La regla está una sola vez**, en `js/repaso-clase.js`
  (`RepasoClase.pendientes`), y la usan las dos pantallas: el cierre decide a
  quién mandarle la tarea y el alumno ve las suyas. Con dos copias, a alguien
  le llegaría una tarea vacía.
- Entra lo que falló (`is_correct = false`, aunque la primera jugada fuera la
  del motor), lo que no contestó y lo que contestó distinto del motor sin que
  el profe lo calificara. No entran las de opciones (el termómetro no tiene
  respuesta correcta), las abiertas (la base no le da al alumno la respuesta
  del motor mientras siguen abiertas), las dirigidas a otro ni las que no
  tienen respuesta del motor. Van a lo sumo diez, en el orden de la clase:
  una partida votada entera daría treinta.
- Solo a los que vinieron (`class_attendance`) y a quien le quedó algo. A
  quien ya tiene el repaso de esa clase (un renglón con ese enlace) no se le
  manda otro.
- El alumno lo resuelve tocando o escribiendo (`js/cuadro-comandos.js`, con
  `js/tablero-accesible.js` para el teclado). Vale la jugada del motor o
  cualquier mate. «Ver la respuesta» la muestra jugada, pero no cuenta como
  resuelta.
- **Al resolverlas todas se marca solo el renglón de SU tarea**:
  `tarea_items.completada_at`, lo único que el alumno puede escribir de una
  tarea. Se marca la tarea que lo trajo (`?tarea=`, que agrega `tareas.html`
  a cada enlace).
- El doble de `lib/doble-entreno.js` aprendió `.is()` y un `update()` que
  anota y cambia las filas de verdad (antes no hacía nada), con el filtro
  apuntado en el resolver.

#### Lo que vio la respuesta vuelve a la semana

«Ver la respuesta» deja volver a intentarla y resolverla ahí mismo, recién
vista: eso no prueba nada. Ahora esa pregunta entra a una cola de repaso
espaciado y **vuelve a los 7 días**.

- **Es la cola de Entrenamiento**, no una nueva: `RepasoFallados` con la clave
  `clase_repaso_v1`, en `CLAVES` de `js/progreso-usuario.js` con
  `srsPorLinea`. Viaja con la cuenta (`training_state`): quien la vio en el
  celular la ve volver en la computadora. `repasar-clases.html` hace
  `ProgresoUsuario.init()` antes de contarla.
- **`RepasoFallados.volverEn(clave, id, días)`** la deja para dentro de esos
  días aunque se haya resuelto. Entra como «regular» (baja la facilidad) y
  la racha de limpios empieza de cero. Resolverla después en el mismo repaso
  de la clase, aunque sea limpia, **no la adelanta**: la tiene fresca.
- **La pregunta va guardada en la ficha** (posición, jugada del motor, texto
  del profe y de qué clase era): cuando vuelve, la clase ya pasó. La jugada ya
  la había visto, así que guardarla en su aparato no le cuenta nada nuevo. El
  texto del profe se pinta con `textContent`.
- **Cuando vuelve**, `repasar-clases.html?vuelven=1` («🔁 Lo que vuelve de tus
  clases») la muestra con el mismo tablero y las mismas reglas del repaso.
  Limpia, avanza en la cola; con un error antes de la buena, vuelve hoy mismo
  (como en Entrenamiento); si otra vez mira la respuesta, otra semana. Esta
  vista no marca ninguna tarea.
- **Se avisa** arriba de «Repasar mis clases» («🔁 Te vuelven N preguntas de
  tus clases») y en el hub de Entrenamiento, junto a las otras colas.

**Al tocar esto, correr `node herramientas/verificar-todo.js
clase-repaso-personal`.** Está probado que falla de verdad:
- sin anotarla al ver la respuesta, o para el día siguiente;
- adelantándola al resolverla limpia en el repaso de la clase;
- sin contar el error cuando vuelve;
- marcando una tarea desde lo que vuelve;
- sin el aviso, sin traer la cola de la cuenta, o sin la clave en
  `ProgresoUsuario`;
- sin el aviso del hub, o sin decir de qué clase viene.

### El modo proyector

«📽️ Proyector» (junto a Girar) abre otra ventana, `sesion.html?proyector=1`,
para la tele o el proyector del aula: el tablero grande y lo que ve toda la
clase (el tiempo para pensar, el mapa de jugadas, el calentamiento, el podio,
los equipos). Sirve en la clase presencial con una segunda pantalla: la clase
se da desde la ventana de siempre.

- **Lo que se ve va por lista blanca** (`.proyector-se-ve`, reglas en
  `css/styles.css`), no por lista negra: una herramienta nueva del profe no
  aparece proyectada sin que alguien lo decida.
- **El tablero del proyector no se mueve** (`interactive` y `allowArrows` en
  false) y **sigue lo que mira el profe** (`game_state.vista`), como un
  alumno. No calcula con el motor: ese trabajo ya lo hace la otra ventana.
- El tope de 420 px del tablero en las pantallas bajas (`@media (max-height:
  800px)`) es más específico que una regla simple: el proyector lo pisa con
  `#app` en el selector. En la tele el tablero es lo único que hay.

### Los equipos

«👥 Equipos» (en «Alumnos conectados»): el profe reparte a los conectados en dos a
cuatro equipos (`PuntosClase.repartir`: al azar y parejos, a lo sumo uno de
diferencia) y puede cambiar a cualquiera de equipo con un selector. Quien se
conecta después queda «sin equipo» hasta que el profe lo pone en uno.

- Van en `game_state.equipos` (migración `game_state_equipos`), protegidos
  por el mismo trigger que el podio y con su CHECK de forma envuelto en
  `coalesce`. Comprobado impersonando: la forma mala se rechaza y un alumno no
  los cambia.
- **Los puntos de un equipo no se guardan**: son la suma de los de sus
  integrantes (`PuntosClase.puntosDeEquipos`, sobre `resumen_de_la_clase`), y
  salen en el podio con su puesto (los empatados lo comparten).
- El nombre del equipo es su color escrito («Equipo Azul»): el color nunca va
  solo. Cada alumno ve el suyo marcado («tu equipo»), también en el podio.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-juega
clase-repaso-personal`.** Está probado que fallan de verdad:
- sin decir el empate, o sin cerrar la votación;
- sin seguir la partida después de que mueve el profe;
- con los nombres de los equipos por `innerHTML`, o con el podio sin los equipos;
- con el proyector que deja mover o que muestra la barra del profe;
- con la marcada mal fuera del repaso, o con cualquier jugada dada por buena;
- marcando la tarea que no era.

### La planilla en vivo

Para enseñar cómo se anota una partida en un torneo (Formación Ajedrez, art.
8), el profe abre «📝 Planilla de torneo» en la barra del tablero y, al lado
del tablero de la clase, sale una planilla de papel que **se llena sola con
cada jugada**, en algebraica española: «Cf3», «Axf7+», «Cd5#», «O-O», «e8=D»,
«exd6 a.p.». Debajo, un cartel dice cómo se lee la última («6. Axf7+ — Alfil
(A) captura en f7 (x), jaque (+).»). Código en `js/clase-planilla.js`.

- **Las jugadas no se guardan aparte**: salen de las de la clase
  (`board.moves()` y `board.startFen`), igual que el tablero, así que la
  planilla nunca dice otra cosa que el tablero. Una clase que arranca con
  negras en la jugada 30 empieza en «30. … h6»; una jugada que chess.js no
  acepta corta la planilla en vez de inventar.
- **Lo que el profe le agrega va en `game_state.planilla`** (null = cerrada):
  los nombres de los jugadores, las ofertas de tablas —el número de la media
  jugada, que se marca «(=)» junto a ella, como pide el 9.1— y el resultado
  (1-0, 0-1, ½-½; con mate o ahogado se pone solo). Va en la base por lo mismo
  que la presentación: quien entra tarde o recarga la ve igual. La protege
  `protect_game_state_teacher_columns` y el CHECK `game_state_planilla_forma`
  (envuelto en `coalesce`, con un CASE para no llamar a `jsonb_array_length`
  sobre lo que no es un arreglo). Comprobado impersonando: la alumna la cambia
  y queda como estaba; el profe la cambia; un resultado «2-0», unas tablas que
  no son arreglo, algo que no es objeto o un nombre de 61 letras se rechazan.
  Al cerrar la clase se limpia con lo demás.
- **Al lado cuando cabe, debajo si no**: lo decide el ancho de la columna del
  tablero con una consulta de contenedor (no el de la ventana), porque con las
  tres columnas de la computadora el centro mide unos 616 px. Al lado, la
  planilla mide 15 rem y el tablero no baja de unos 340 px.
- **La hoja es de papel también en modo oscuro**: es una planilla, y así se la
  reconoce. Los nombres que escribe el profe van por `textContent`.
- La lleva también el buscador de herramientas («planilla», «anotar»).

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-planilla`.**
Prueba sin navegador cómo se escribe cada jugada (la partida del dictado de la
Clase 1, los enroques, la coronación, al paso, el arranque con negras) y en el
navegador al profe (abrirla, que vaya al lado, las jugadas, tablas, nombres con
HTML, resultado, el eco viejo, cerrarla) y a la alumna (la ve, sin lo del profe,
debajo en el celular).

### sesion.js en partes

`js/sesion.js` pasaba de 7000 líneas. Lo que tiene vida propia se mudó, tal
cual, a su archivo:

- `js/clase-votacion.js`: la clase juega votando;
- `js/clase-mapa.js`: el mapa de jugadas;
- `js/clase-calentamiento.js`: el calentamiento;
- `js/clase-puntos.js`: los puntos, el podio y los equipos.

Se comprobó que el código movido es idéntico, línea por línea sin la sangría.

- **Son scripts clásicos cargados ANTES que `sesion.js`.** Las `let`/`const`
  de arriba de un script clásico son globales para toda la página, así que
  cada lado ve lo del otro. Usan lo de `sesion.js` (`board`, `sb`, `profile`,
  `setStatus`…) **solo dentro de funciones**, que corren cuando `sesion.js` ya
  cargó. Lo de arriba de estos archivos solo engancha botones.
- **Tienen que cargar antes, no después.** `init()` de `sesion.js` arranca
  apenas carga, y su primer `await` puede resolverse antes de que el
  navegador ejecute el script siguiente: un módulo cargado después podría no
  existir todavía cuando llega el primer estado del tablero.
- **La primera línea de cada uno es `/* El código de sesion.html.`**: es lo
  que usa `herramientas/lib/codigo-de-pagina.js` para juntar el código de la
  página. Sin esa línea, un verificador que busca algo del código de la clase
  dejaría de encontrarlo, y podría pasar sin comprobar nada.

#### El 21/11: partido por herramienta

Seguía en 8600 líneas, y era lo que más se usa y lo que más miedo daba
tocar. Se partió en seis archivos más, uno por herramienta:

- `js/clase-tablero.js`: el historial con sus variantes y comentarios, la
  vista que siguen los alumnos, girar y coordenadas, el color de las flechas,
  navegar, ocultar las piezas, el editor y el modo libre, deshacer y el motor;
- `js/clase-turnos.js`: la mano y la fila de manos, el elegido, los turnos,
  la ronda de voz y el fin del turno (la llamada en sí sigue en
  `js/clase-llamada.js`) y el tiempo para pensar;
- `js/clase-proyector.js`: el proyector, «Ver como alumno» y el control remoto;
- `js/clase-preguntas.js`: preguntar, la pregunta de salida, opciones y
  resultados, las respuestas en el tablero, la referencia del motor y la
  tarjeta de la pregunta del alumno;
- `js/clase-ejercicios.js`: Táctica por tema y Habilidades;
- `js/clase-practica.js`: practicar contra el motor y entre alumnos, el
  reloj, mirar y ayudar, revisar los intentos y la tarjeta del alumno.

Presentaciones, invitados y la llamada ya tenían su archivo. En `sesion.js`
queda el estado compartido, la presencia, el plan, el chat, abrir y cerrar la
clase y el arranque.

- **Esta vez los módulos SOLO DECLARAN** (funciones y variables con un valor
  fijo), no enganchan nada arriba. Lo que `sesion.js` hacía suelto en medio
  de esas funciones (enganchar botones, un `setInterval`, una
  `const x = document.getElementById(…)`) o se quedó en `sesion.js` en su
  lugar, o va tal cual dentro de una función `conectar…()` del módulo que
  `sesion.js` llama en el mismo punto exacto (ahí queda la línea
  «→ js/clase-….js»). Así el orden en que corre todo es el de antes. Partirlo
  en pedazos seguidos habría sido más fácil y no servía: el
  `setInterval(tickRelojPractica, 250)` arrancaba en un pedazo y, con la red
  lenta, podía llamar a una función del pedazo siguiente antes de que el
  navegador lo bajara.
- **Se movió con un script (acorn) y se comprobó con otro**: quitando lo que
  pasó a los módulos y metiendo cada `conectar…()` en su llamada, la lista de
  sentencias de `sesion.js` es la de antes, una por una sin la sangría; y las
  3834 cadenas y plantillas son idénticas (las líneas de adentro de una
  plantilla no se tocaron al quitar la sangría).
- **Los verificadores ya no leen `js/sesion.js` solo**: leen
  `leerCodigo("sesion.html")` de `herramientas/lib/codigo-de-pagina.js`, que
  junta todas las partes. Los que recortaban una función hasta la llave con
  8 espacios ahora buscan la llave con la misma sangría que su `function`: en
  un módulo es ninguna, y una llave de 8 espacios es de adentro.

### Treinta alumnos a la vez: la reconexión y los anuncios de la tanda

Revisión del 3/10/2026, antes de una clase con 30 alumnos (la más grande hasta
entonces había tenido 24, el 29/9). La base, en Pro con la máquina Small, venía
sin una sola medición lenta desde el cambio. Lo que pesa con 30 es Realtime:
el plan Pro deja **500 mensajes por segundo para todo el proyecto**, y un
mensaje es cada uno que **llega a** o **sale de** un navegador. Pasado el tope,
Realtime **desconecta** a la gente (`tenant_events`) y `supabase-js` reconecta
solo cuando baja. Dos cosas se arreglaron:

- **Volver a suscribirse no trae lo que se perdió.** Un canal que se cae (el
  celular se bloquea, el wifi parpadea, o el corte de arriba) se vuelve a
  suscribir solo, pero los cambios de ese rato no se reenvían: el alumno se
  quedaba con la posición vieja hasta la jugada siguiente del profe, y con la
  pregunta de antes. Ahora `alVolverASuscribir()` (en `js/sesion.js`) relee
  `game_state` y la pregunta en curso cada vez que el canal queda suscrito,
  **salvo la primera** (ya tiene su carga). Releer el tablero es seguro porque
  `applyGameStateRow()` ya trata el eco idéntico como eco: no anuncia dos
  veces. **El profe no relee su tablero** (el proyector y el control remoto
  sí): manda él, y una lectura que vuelve antes que la jugada que todavía
  viaja se la desharía un instante.
- **La tanda hacía anunciar a los 30 en el mismo segundo.** Al empezar el
  calentamiento o la competencia, al acabarse el tiempo y al quitarla el
  profe, cada alumno hacía `track()` en el acto, y cada anuncio le llega a
  todos los conectados: 30 × 31 ≈ 900 mensajes de golpe. Ahora
  `anunciarTanda()` (`js/clase-tanda.js`) espera un rato al azar (0,3-4 s) y
  manda lo último que haya: los anuncios se reparten y varios cambios seguidos
  salen en uno. Lo que cuesta: el profe ve la cuenta y el alumno su puesto en
  la competencia hasta 4 s tarde.

Lo que se miró y queda como está, anotado para la próxima vez:

- **Los otros `track()` de la clase** (mano levantada, calentamiento de una
  posición, a quién mira el profe) los dispara una persona cada vez: no caen
  todos juntos.
- **Cada respuesta a una pregunta** le hace al profe una lectura de las
  respuestas (`loadAnswersFor`): 30 pequeñas en unos segundos, que la base
  aguanta. Si llegan desordenadas, la lista puede quedarse con una vieja hasta
  la respuesta siguiente.
- **Una clase olvidada abierta** se come la de hoy: el índice
  `class_sessions_una_abierta_por_profesor` no deja abrir otra, y la página se
  cuelga de la vieja (ver «Cerrar la clase tiene que SIGNIFICAR cerrarla»). El
  3/10 había dos abiertas desde el 29/9. La franja lo dice («Clase abierta»
  con su hora): antes de empezar, si dice abierta y no la abriste hoy,
  cerrarla y abrir otra. Desde el 4/10 se cierra sola: ver «La clase sin
  actividad se cierra sola».

`verificar-clase-reconexion.js` corta la conexión de mentira (cambia la base
sin aviso y vuelve a llamar lo que la página hace al quedar suscrita) y mira
que la alumna vea la jugada y la pregunta, y que el profe no relea.
`verificar-clase-tanda.js` comprueba que el anuncio no sale en el acto. Los
dos fallan sin el arreglo.

### La presencia tiene un tope de anuncios

El 17/10/2026 el profe vio a varios alumnos fuera de «Alumnos conectados»
estando conectados. En la base estaba la prueba: su latido de asistencia
(`class_presence_log`) seguía, y en el registro de Realtime había doce
`ClientPresenceRateLimitReached` de siete alumnos, todos durante la
competencia y el calentamiento de esa clase.

- **Realtime deja a cada uno 5 anuncios de presencia (`track` o `untrack`)
  cada 30 s por canal**, y con el sexto **cierra el canal** (no lo deja caer:
  lo cierra, y un canal cerrado `supabase-js` no lo vuelve a abrir). El alumno
  sigue viendo la clase —el tablero va por otro canal— y en su pantalla no
  pasa nada; solo deja de estar en la presencia, hasta que recarga. Es el
  límite por defecto del servidor (`client_presence_rate_limit`, en
  `presence_handler.ex` de supabase/realtime), y es aparte de los 500
  mensajes por segundo del proyecto (ver «Treinta alumnos a la vez»).
- **Lo que lo pasaba**: en la tanda cada ejercicio cerrado es un anuncio
  (`anunciarTanda`), y la espera al azar de 0,3-4 s solo junta los que caen
  dentro de ella. Ese día hubo quien cerró 10 en 30 s (fallar rápido también
  cierra). A un profe le podía pasar igual con «Mirar y ayudar», la Fotografía
  o abrir entrenamientos seguidos, y entonces el que dejaba de ver a todos era
  él.
- **Todo anuncio sale por `anunciarPresencia()`** (`js/sesion.js`), nunca con
  `track()` suelto: como mucho 4 cada 31 s (`cupoDePresencia`, uno menos y un
  segundo más que Realtime). Lo que pide anunciar de más espera su lugar y
  sale **uno solo, con lo último** (`metaDePresencia()` se arma al mandar):
  nada se pierde, solo llega más tarde. Lo que cuesta: en una competencia
  rápida el profe ve la cuenta de cada uno hasta unos 30 s atrasada.
- **El que espera vuelve a mirar el reloj al despertar.** `setTimeout` puede
  saltar un milisegundo antes de lo pedido (Date.now va redondeado), y así
  salía un quinto anuncio dentro de la ventana: lo pescó el CI una vez. Si se
  adelantó, espera lo que falta. El verificador adelanta siempre 3 ms el
  temporizador, para verlo cada vez y no una de cada tantas.
- **Un canal recién suscrito arranca con el cupo entero**
  (`reiniciarCupoDePresencia()`): en Realtime es otro proceso, con su cuenta
  en cero.
- **Si Realtime cierra el canal igual** (`CLOSED`), la página arma otro a los
  1-4 s, al azar para que no vuelvan todos juntos, y se vuelve a anunciar.
  No lo hace si al alumno lo sacaron de la clase (`meSacaron`): ahí se cierra
  a propósito.

**Al tocar esto, correr `node herramientas/verificar-todo.js
clase-presencia-tope clase-tanda clase-entrenamientos practica-ayuda`.**
`verificar-clase-presencia-tope.js` mira que no haya `track()` suelto en las
partes de la clase, que diez anuncios seguidos no pasen del tope y el que
espera salga con lo último, y que tras un `CLOSED` haya canal nuevo (y no si
lo sacaron). Está probado que falla de verdad: mandando siempre en el acto y
sin reconectar, salta. Los verificadores que prueban qué dice cada anuncio, y
no su ritmo, abren la página con `sinTopeDePresencia` (en `abrir()` de
`verificar-clase-registrada.js`).

### La clase sin actividad se cierra sola

Una clase en línea que nadie cierra se come la del día siguiente (ver «Cerrar
la clase tiene que SIGNIFICAR cerrarla»): el 29/9 quedaron dos abiertas, una
siguió recibiendo alumnos hasta el 3/10 y se cerraron a mano. Desde la
migración `20261004005032`, pg_cron corre cada 10 minutos
`interno.cerrar_clases_inactivas()`:

- **Se cierra la que lleva 1 hora sin ninguna señal de actividad**, y se
  cierra **con la hora de la última señal**, no con la de ahora: una clase de
  2 horas olvidada 4 días no puede contar 4 días en los informes. Las señales
  las junta `interno.ultima_actividad_de_clase()`: el latido de cada alumno
  conectado (`class_presence_log`, uno por minuto), el tablero del profe
  (`game_state.updated_at`), las preguntas, rondas de práctica y tandas de esa
  clase, y los invitados que la miran (`clase_espectadores.visto_at`).
- **Mientras un alumno tenga la clase abierta en su pantalla, no se cierra**:
  su latido cuenta. Es «la última conexión», que es lo que se pidió.
- **Las presenciales no entran**: nacen cerradas.
- **El profe que sigue en la página** ve la franja pasar a «no abierta» (le
  llega el cierre por Realtime), y la posición que mande después abre una
  clase nueva.
- **Solo cierra: no limpia el tablero.** El podio, los equipos, el
  calentamiento… los protege `protect_game_state_teacher_columns`, que deshace
  en silencio el cambio si `auth.uid()` no es un profesor, y bajo pg_cron no
  hay nadie. Hacerlo a nombre del profe (poniendo `request.jwt.claims`) se
  probó y se descartó. Lo que quede puesto lo quita el profe al cerrar su
  clase siguiente. Tampoco guarda la partida en «Partidas guardadas» (el PGN
  lo arma el navegador).
- Las dos funciones no se pueden llamar desde la web (`revoke` a `public`,
  `anon` y `authenticated`): solo las corre pg_cron.

Se aplicó con `execute_sql`, no con `apply_migration`, y se anotó a mano en
`supabase_migrations.schema_migrations` con el contenido exacto del archivo
(mismo md5), para que la huella del punto de restauración siga sirviendo.
Ensayada en un bloque que se deshace solo: una clase de 3 h sin actividad se
cerró a su hora de inicio, una de 30 min siguió abierta y una segunda pasada no
cerró nada. Con las dos clases del 29/9, la función da la misma hora de cierre
que se les puso a mano.

### Los latidos de presencia, uno por minuto

Desde el 21/11/2026, el latido de `class_presence_log` (la clase en vivo,
`js/sesion.js`) y el de `platform_activity_log` (ejercicios y entrenamiento,
`js/tiempo-plataforma.js`) **escriben una vez por minuto**, no cada 20 s.

- **Por qué.** La lectura de cambios de Realtime (`realtime.list_changes`) era
  lo que más tiempo de base gastaba: 97 000 s desde el 30/9, más del doble que
  todas las consultas de los usuarios juntas. Lee el registro de cambios de
  TODA la base, así que su costo crece con cuánto se escribe, se escuche o no
  esa tabla. Estos dos latidos sumaban unas 276 000 actualizaciones.
- **El primer toque sigue a los 20 s.** `minutos_por_tramos()` le da 20 s a la
  fila que nunca se tocó («se fue antes del primer latido»). Si el primer
  toque llegara al minuto, una fila de 50 s sin tocar contaría 20, y cambiar
  esa regla en la base habría inflado los informes viejos. Así no se toca la
  base ni lo ya contado.
- **Al cerrar se toca una última vez.** En la clase, al cerrar la pestaña
  (`pagehide`, si el navegador alcanza a mandarlo). En ejercicios, la
  actividad se sigue MIRANDO cada 20 s, sin escribir, y al quedar inactiva
  (60 s sin tocar nada) o al ocultarse la pestaña se cierra la fila con un
  último toque. La hora la pone el servidor (`proteger_tiempos_de_presencia`
  ignora la del navegador), así que el corte queda a menos de 20 s del de
  verdad, como antes (antes se perdían hasta 20 s; ahora se suman hasta 20 s
  de inactividad).
- **Lo que no cambia.** El cierre de clases olvidadas espera 1 hora sin señal,
  muy por encima de un minuto, y nadie usa `left_at` para decir «está
  conectado ahora» (comprobado en el JS y en las funciones de la base).
- `verificar-latidos.js` corre `tiempo-plataforma.js` con un reloj de mentira:
  5 escrituras en 5 minutos (eran 15), el primer toque a los 20 s, el toque de
  cierre al quedar inactiva o al ocultar la pestaña; revisa el latido y el
  `pagehide` de la clase, y que `minutos_por_tramos()` siga dando 20 s.

### Lo de la clase se limpia al cerrar

El mapa, el calentamiento, el podio, los equipos, el tiempo para pensar y el
turno viven en `game_state`, que es el tablero del profe, no el de una clase.
Antes quedaban puestos, y la clase del día siguiente arrancaba con el podio y
los equipos de la anterior.

- Al cerrar, `limpiarLoDeLaClase()` los quita y termina la partida votada.
- Las flechas se van solo si eran las del mapa.
- La partida del tablero no se toca: es lo que se guarda y se repasa.

### Lo que aparece se dice en voz

Una caja que aparece no se anuncia sola: con lector de pantalla, nadie se
enteraba del podio, de su equipo, del calentamiento ni del mapa. Ahora
`anunciarALaClase(tipo, clave, texto)` lo dice en `#clase-voz` (una región
viva `sr-only`, como `#pensar-voz`).

- **Se dice una vez por cambio**, según una clave (el `at`, la pregunta, su
  equipo), y no con cada eco de Realtime.
- **Lo que llega junto se dice junto**, en un solo texto. Dos cambios
  seguidos de la misma región viva se pisan, y el lector dice solo el último.
- **Al profe no se le dice**: es él quien lo pone.
- `claseAcc.decir` no sirve para esto: su región vive dentro del recuadro del
  Modo Adaptado, que fuera del modo va con `display: none`, y una región
  oculta no habla.

### Los votos quedan en la partida, y «Jugar votando» desde el plan

- **Los votos de cada jugada votada quedan como comentario de esa jugada**
  (`game_state.comentarios`, el mismo de «📝 Comentar»). Por ejemplo: «Votos
  de la clase: e5 2, c5 1 (3 votos).». Así van con la partida de la clase
  al PGN y a «Repasar mis clases», sin guardar nada aparte.
- **Los votos se juntan por la jugada, no por cómo se escribió.**
  `resultados_de_la_pregunta` agrupa por el texto de la respuesta, así que
  «e7e5» y «e5» eran dos votos distintos: partía la cuenta y hasta inventaba
  un empate. Ahora cada respuesta se pasa por chess.js y se cuenta por su
  SAN; la que no es legal no cuenta.
- **«🗳️ Jugar votando»** en cada posición del plan la manda al tablero y
  empieza la partida desde ella. La clase juega con el color que mueve en esa
  posición.

### El plan de clase: «👁 Vista previa» en cada posición

- Cada posición del plan trae **«👁 Vista previa»** (y arriba, «Ver todas las
  posiciones»): la dibuja en el panel del profe, **sin mandarla a la clase**.
  Antes, para saber cuál era una posición había que ponerla en el tablero de
  todos con «Al tablero».
- **Es el mismo mecanismo de Táctica, Archivos y Entrenamientos** (ver «Táctica
  por tema: la vista previa y su botón»): el lote `vistaPreviaPlan`
  (`crearVistaPreviaLote`, la preferencia en `localStorage`) y
  `renderTacticsPreviewBoard()`, que dibuja el tablero con
  `window.ExampleBoard` y dice de quién es la jugada. Una sola copia, no una
  más. El lote dibuja la fila cuando entra en pantalla, no todas de golpe.
- Una lección del plan no la lleva (no es una posición). Un plan sin
  posiciones no muestra «Ver todas». Al cambiar de plan se suelta el lote
  (`reiniciar()`), como al cambiar de tema en Táctica.
- **Al tocarlo, correr `node herramientas/verificar-todo.js clase-plan-vista`**:
  comprueba el botón cerrado y con su `aria-expanded`, que abrirla dibuje las 64
  casillas con las piezas de ESA posición y diga quién juega, que no escriba en
  `game_state` ni en `questions`, y el interruptor de todas.

### El control remoto

`sesion.html?control=1`, en el celular del profe con su misma cuenta.
«📱 Control remoto», junto a «Proyector», muestra la dirección para
escribirla o copiarla.

- **Qué hay en la pantalla:** el tablero chico, lo que ve la clase y botones
  grandes:
  - recorrer la partida;
  - 1 minuto para pensar;
  - elegir a alguien;
  - pasar el mapa de la pregunta;
  - mostrar el podio;
  - borrar las flechas.
- **Cada botón hace lo mismo que su botón de siempre**, y escribe en
  `game_state`: la clase y el proyector lo siguen. Lo que se esconde va por
  lista blanca, `.control-se-ve`, como el proyector.
- **Sigue lo que mira el profe en la computadora** (`game_state.vista`). Si
  no, «▶» avanzaría desde otra jugada.
- **La franja de estado no se ve en el celular:** `setStatus` escribe también
  en `#control-estado`, para que lo que pasó se lea ahí.
- **La partida votada no se maneja desde acá.** Vive en la ventana donde se
  empezó (ver «La clase juega votando»).

### Los puntos de la clase: dificultad, intentos y quién acierta primero

«Que todo en la clase tenga puntos y determine el mejor de la clase, que cada
puntaje sea proporcional a su dificultad, baje con varios intentos y premie a
los que lo hacen a la primera y de primero.» Antes cada respuesta correcta
valía 2 y cada contestada 1, fuera un mate en 1 o un mate en 3.

- **Por cada respuesta correcta** (migración `puntos_de_la_clase`):
  - **base según la dificultad**: de 10 (600 puntos Elo o menos) a 50 (2200 o
    más), en línea recta. Sin dificultad anotada (una posición armada a mano,
    un cuestionario), la de 1200: 25;
  - **intentos**: a la primera, todo; al 2.º, el 60 %; del 3.º en adelante,
    el 30 %;
  - **puesto**: el 1.º en acertar suma un 50 % más; el 2.º, un 30 %; el 3.º,
    un 15 %. El orden es el de la hora de la base de su última respuesta (la
    que acertó), no la de la computadora de nadie.
  - Lo incorrecto no suma, y contestar por contestar tampoco.
  - Lo demás, en la misma escala (una pregunta media son 25): turno de palabra
    bien 20, casi 10; práctica ganada al motor 30, tablas 15; partida ganada a
    un compañero 30, tablas 15.
  - Y una resta: perder en una práctica una ventaja de más de 3, −350 (ver
    «Practicar: perder una ventaja de más de 3 resta 350 puntos»).
- **La dificultad va en la pregunta** (`questions.dificultad`, de 400 a 3000,
  CHECK): el rating del ejercicio de Táctica, de la ronda rápida, de
  Habilidades (o el de su nivel) y de cada entrenamiento (Mates: el de su
  categoría; Precisión, Aperturas, Fichas: el de su nivel). `crearPregunta`
  la recibe en `extra.dificultad`; la de opciones la anota después en su fila
  (`hacer_pregunta_de_opciones` no la recibe).
- **Los intentos los cuenta la base** (`question_answers.intentos`): el
  trigger `respuesta_hora_de_la_base` pone 1 al contestar y suma uno cada vez
  que cambia la opción o las jugadas. Comprobado impersonando a un alumno:
  escribirse `intentos = 0` no cambia nada; cambiar la respuesta, sí suma.
- **El puesto necesita ver las respuestas de los demás**, y un alumno, por la
  RLS, solo ve las suyas. Por eso `interno.puestos_de_la_clase` es `SECURITY
  DEFINER` y devuelve solo los renglones que quien llama ya puede ver en
  `question_answers` (las mismas reglas que sus políticas de SELECT).
  Comprobado: el profe ve los 114 aciertos de sus 17 alumnos; un alumno, solo
  los suyos.
- **No se cambió `resumen_de_la_clase` ni `resumen_del_mes`**: cambiarles lo
  que devuelven obliga a borrarlas y crearlas de nuevo, y todo lo que ya las
  usa (el registro del panel, los informes) se habría enterado. Los puntos van
  en dos funciones nuevas, `puntos_de_la_clase` y `puntos_del_mes` (`SECURITY
  INVOKER`, con el mismo filtro de quién ve qué), y la página las junta por
  alumno (`PuntosClase.juntar`, `ResumenClase.cargarConPuntos`). El registro
  de clases del panel no las pide: no muestra puntos.
- **La cuenta está dos veces, a propósito y vigilada**: en la base
  (`interno.puntos_de_una_respuesta`) y en `PuntosClase.puntosDeUnaRespuesta`,
  que solo sirve para escribir la regla y para el doble de los verificadores.
  `verificar-clase-encuesta.js` comprueba los mismos seis casos que se
  probaron en la base (75, 39, 11, 10, 10, 50).
- **El calentamiento con nota y la competencia también suman**
  (`tanda_resultados`, migración `tanda_resultados`): cada ejercicio
  terminado deja un renglón, y cada uno bien vale lo de una respuesta a la
  primera con el nivel de la tanda; en la competencia, donde todos tienen los
  mismos, el 1.º, 2.º y 3.º en resolver cada ejercicio suman como en las
  preguntas (`puntos_de_tandas`, `puntos_de_tandas_del_mes`, con su
  `interno.puestos_de_tandas` igual que el de las preguntas). Ver «El
  calentamiento de 20 ejercicios».
- **Quien solo hizo el calentamiento también entra** en los puntos:
  `PuntosClase.juntar` lo agrega aunque no esté en el resumen.
- **Los ejercicios de Habilidades que el profe manda a practicar también
  suman** (`habilidad_resultados`): con la misma regla, las estrellas como
  intentos y sin puesto. Ver «Habilidades: los puntos».

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-encuesta
clase-remoto`.**

### Los puntos del mes

`resumen_del_mes(p_profesor)` es una función `SECURITY INVOKER` de la base.
Suma `resumen_de_la_clase` de las clases del mes en curso, en hora de Costa
Rica.

- **Devuelve los conteos, no los puntos.** Los puntos de las preguntas los
  suma `puntos_del_mes` (ver «Los puntos de la clase: dificultad, intentos y
  quién acierta primero»); lo demás, con la regla de `js/puntos-clase.js`.
- **Quién ve qué.** Cada fila es de quien pregunta o de una clase suya:
  - el profe ve a sus alumnos;
  - el alumno ve solo lo suyo;
  - otro profe no ve nada.
- **La primera versión filtraba solo con la RLS, y no alcanzaba.** En una
  partida entre alumnos, la RLS le deja ver al alumno la fila del
  compañero, y otro profe veía algo de una clase ajena. Lo arregló
  `resumen_del_mes_solo_lo_propio`. Comprobado impersonando: el profe ve a
  sus diez alumnos; el alumno, su fila (también si pasa el id del profe); otro
  profe, ninguna.
- **Dónde se ven:**
  - el profe, en «📅 Ver los puntos del mes», dentro de «Puntos de esta
    clase»;
  - el alumno, en la tarjeta «Tus puntos de septiembre» de su panel
    (`clases.html`), que no aparece si este mes no tuvo clases.
- **No hay tabla de posiciones de la clase para los alumnos.** Mostrarles la
  de sus compañeros sería una lista que no pasa por una relación directa (ver
  «Las academias son privadas»). La que hay después es el marcador del salón
  de Puntos Ajedrez, que sí pasa por una (compañeros: mismo profe Y misma
  academia) y suma todo lo ganado, no solo la clase (ver «Retos, marcador,
  regalos y bromas» en `puntos-y-premios.md`).
- **El doble de `verificar-clase-registrada.js` aprendió `resumen_del_mes`**,
  y lo calcula de verdad: suma su propio `resumen_de_la_clase` por cada clase
  del mes, con el mismo filtro de quién ve qué.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-remoto
clase-juega`.** Está probado que fallan de verdad:
- sin limpiar al cerrar;
- avisando con cada eco, o avisándole al profe;
- sin anotar los votos, o contando «e7e5» y «e5» aparte;
- con «Jugar votando» sin el color que mueve;
- con el control remoto que no sigue al profe o que no muestra el estado;
- con el alumno pidiendo los puntos de otro.

### La clase en el celular del alumno

Muchos alumnos entran desde el celular, y ahí lo que se rompe no da ningún
error: la página funciona, pero el tablero queda abajo, la cuenta regresiva
no se ve mientras se mira el tablero, o un botón no se acierta con el dedo.
Medido en 375 × 740, con el mapa, el calentamiento, los equipos, el podio y
el tiempo para pensar puestos a la vez.

- **Lo de arriba va más junto en pantallas chicas** (`sm:` recupera lo de
  siempre): el título, «Contraseña/Salir» y la franja de estado. El tablero
  arrancaba a unos 300 px de arriba y ahora a 228: entra entero sin bajar.
- **El turno y el tiempo para pensar van pegados al tablero**, antes del
  mapa, el calentamiento, los equipos y el podio. Antes, en el celular, la
  cuenta regresiva quedaba debajo de todo eso, y quien miraba el tablero no
  la veía. En la computadora también queda mejor.
- **Los botones para el dedo miden 44 px de alto en el celular**: Girar,
  Coordenadas, Levantar la mano, y la ✕ que cierra la pregunta (medía 24).
  En la computadora quedan como estaban.
- Nada se sale a lo ancho, y la tarjeta de la pregunta muestra su tablero
  entero.

**Al tocar la pantalla de la clase, correr `node herramientas/verificar-todo.js
clase-movil`.** Está probado que falla de verdad: con el `sesion.html` de
antes saltan lo de arriba, el orden, la cuenta regresiva y los dos tamaños.

### La clase en el celular del profe

Para quien da la clase presencial caminando por el aula, con el celular
(además del control remoto, que es para manejar el proyector). Medido en
375 × 740, con todas las herramientas.

- **Sus herramientas van antes que el chat.** En una columna, el chat (que
  vive en la columna del tablero) quedaba antes que la barra del profe y las
  pestañas: Preguntar o Alumnos arrancaban a unos 2000 px del tablero.
  `acomodarChatDelProfe()` lo pasa después de la columna de herramientas
  mientras la pantalla es angosta (`max-width: 1023px`, donde las dos
  columnas se apilan), y lo devuelve a su lugar si se agranda (una tablet que
  se gira). Se mueve el nodo, así que sus eventos siguen igual. Solo para el
  profe: el orden del alumno ya estaba medido y no cambia.
- **Lo que se toca mide 44 px de alto en el celular**: ⏮ ◀ ▶ ⏭ (medían 32) y
  todo botón, selector o desplegable de la columna de herramientas, en cada
  pestaña (una regla en `css/styles.css`, `max-width: 639px`). En la
  computadora queda como estaba.
- **La ayuda de las flechas habla del dedo en una pantalla táctil**: con el
  dedo no hay clic derecho. El tablero ya dibujaba con un toque largo
  (`js/clases-board.js`); ahora la ayuda lo dice. Van los dos textos, y
  `.solo-tactil`/`.solo-raton` (`pointer: coarse`) eligen cuál se ve.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-movil`.**
Está probado que falla de verdad: sin mover el chat, o sin devolverlo; con ◀
chico; sin los 44 px de las herramientas o con ellos también en la
computadora; con la ayuda del clic derecho en el celular.

### Lo que más le costó a tu clase

En el panel del profe (`clases.html`), una tarjeta con las preguntas de jugada
de los últimos 30 días que más falló su clase, con su posición. Un botón arma
con ellas un plan de repaso. Así, lo que no quedó se repite en la clase
siguiente sin buscarlo a mano.

- **La cuenta la hace la base**: `preguntas_que_costaron(p_dias)`, `SECURITY
  INVOKER`, solo con las preguntas de quien pregunta.
  - Usa la misma regla de fallo que el repaso personal: marcada mal, o sin
    calificar y distinta de la primera jugada del motor.
  - Solo cuentan las preguntas ya cerradas y con al menos dos respuestas: con
    una sola, el porcentaje no dice nada del grupo.
  - Devuelve las diez que más costaron.
  - Comprobado impersonando: el profe ve sus diez preguntas y el alumno,
    ninguna.
- **El plan de repaso** es uno nuevo, «Repaso: lo que más costó (al …)», con
  un renglón de posición por pregunta, en el mismo orden, y el enunciado como
  su `pregunta` (js/plan-clase.js).
  - La tarjeta lleva a `planes.html?plan=<id>`, que ahora abre ese plan
    directamente.
  - En la clase, cada renglón trae sus botones de siempre: «Al tablero»,
    «Preguntar», «Jugar votando» y «Calentamiento».
- **Se pliega a una línea.** Con diez posiciones ocupaba media pantalla del
  panel, y el profe no siempre la quiere ver. «Ocultar» deja solo el título y
  el botón «Mostrar»; queda así en ese aparato (`localStorage`,
  `panel_lo_que_costo_plegada_v1`), como los grupos plegables del panel. No
  se quita del todo: plegada sigue a mano para cuando haga falta repasar.
- **Mirando a otra persona («Ver como») no se muestra**: la función contesta
  con las preguntas de quien entra, no de la persona que se mira.
- El diagrama es `NotasAlumno.diagrama`, que ahora se exporta: el mismo de
  las notas con posición, una sola copia.
- El doble de `verificar-panel.js` anotaba los insert y no devolvía nada: sin
  id, no se podía probar un plan con sus renglones. Ahora los anota en
  `window.__inserts` y devuelve la fila con su id, como PostgREST.

**Al tocar esto, correr `node herramientas/verificar-todo.js lo-que-costo
panel`.** Está probado que falla de verdad:
- sin el enunciado;
- con los renglones sin orden;
- con `planes.html` que no abre el plan;
- con la tarjeta vacía a la vista;
- con «Ocultar» que no se recuerda al volver al panel.

### La ronda rápida

«⚡ Ronda rápida con 5 de estos, al azar», en Táctica. Toma cinco ejercicios
del tema y la dificultad que se están mirando, sin repetir.

- **El tiempo por posición se elige al lado del botón**, en Táctica mismo. Se
  pensó ponerlo en la pestaña Preguntar, pero entonces el profe tenía que ir y
  volver entre pestañas para arrancar una ronda.
- **Los dos van debajo de la lista de ejercicios, no arriba.** Arriba corrían
  la galería de «Ver todas las posiciones» unos 80 px hacia abajo; en la
  pantalla del CI entraba un solo tablero y `verificar-sesion-curso.js` lo
  marcó.
- **Cada posición es una pregunta con tiempo**, la de siempre (`crearPregunta`
  con su `prompt` y su `tiempo_limite`), y el tablero de la clase la muestra.
  Se cierra sola un poco después del plazo (la base acepta hasta 5 s más), o
  con «Pasar a la siguiente».
- **Se califica sola** (`RondaRapida.esBuena`), porque la solución del
  ejercicio es conocida:
  - vale la jugada de la solución (también escrita «a1a8») o cualquier mate;
  - así cuenta para los puntos y los trofeos como si el profe la hubiera
    marcado.
- **Al terminar sale el resultado:** cuántas buenas tuvo cada uno, con el
  puesto compartido en el empate. «Mostrar el podio de la ronda» usa el mismo
  `game_state.podio` con un `titulo`, que la caja muestra en lugar de «Podio
  de la clase»; su CHECK de forma admite claves de más.
- No arranca si hay una partida votada en curso, y termina al cerrar la
  clase.

### «Mide tu fuerza» en la clase

**La ronda rápida da también un test entero de «Mide tu fuerza»**, para
aplicarlo con todo el grupo a la vez, posición por posición, al estilo
Kahoot. Lo pidió el dueño del repo el 04/12/2026: «que lo pueda aplicar en
clase, todas las preguntas, registre las respuestas y las notas y el elo
final». La otra forma de aplicarlo en clase —cada alumno en su computadora—
es un examen puesto a todo el grupo: ver «La fuerza en Elo de "Mide tu
fuerza"» en `cursos-y-material.md`.

- **Es la ronda rápida, no un cuestionario.** El cuestionario Kahoot es solo
  de opciones, y el libro se contesta con la jugada (con opciones se acierta
  por azar, y la tabla del libro se calculó sin azar). La ronda ya encadena
  posiciones de jugada con tiempo que se califican solas.
- **Se elige en la caja de la ronda** (pestaña Preguntar): «Elegir el test»
  pregunta `puede_bajar()` por cada volumen, baja solo esos (de a uno: usan el
  mismo nombre global) y ofrece **solo tests enteros**. Armar el test es el
  mismo código de Exámenes (`js/examen-banco.js`, que se carga recién ahí):
  la misma clave —la jugada del libro o cualquier mate— y la misma dificultad.
- **Las 8 posiciones en el orden del libro, con el tiempo del libro para cada
  una** (el del test repartido entre 8: 225, 300 o 375 segundos; la base
  acepta hasta 900), o 1, 2 o 3 minutos si el profe lo cambia. La pregunta
  dice «📘 Mide tu fuerza 1, test 40 · 1 de 8.» y el enunciado del libro (el
  tema, la última jugada del rival y quién juega); sin el tema repetido en el
  nombre. La dificultad de la pregunta, para los puntos de la clase, es el
  rating de la posición, como en la ronda de Táctica.
- **Se califica con la clave del libro** (`RondaRapida.esBuena` con
  `jugadas`): vale si la jugada va de esa casilla a esa, o si es mate.
- **Al terminar, la tabla de todos**: el Elo con la tabla del libro
  (`js/mtf-fuerza.js`), los puntos (5 por posición), la nota de 10 y la jugada
  de cada uno en cada posición, ordenados por fuerza. **El Elo, los puntos y
  la nota van al lado del nombre**: en la columna de la clase la tabla no cabe
  entera, y con ellos al final el Elo quedaba fuera de la vista. La explicación
  va arriba y fuera de la caja que se desliza: como leyenda de la tabla se
  estiraba con ella y se cortaba.
- **Lo que queda registrado**: las preguntas y las respuestas de cada alumno
  quedan en `questions` y `question_answers`, como todas las de la clase. El
  Elo se calcula de ellas; **«Bajar los resultados (hoja de cálculo)»** guarda
  la tabla en un CSV con punto y coma (Excel en español lo abre por columnas),
  con la jugada en algebraica española. Un nombre que empieza con `=`, `+`,
  `-` o `@` va con un apóstrofo delante, para que la hoja no lo tome por
  fórmula.
- El podio de la ronda sigue igual, por buenas.

**Al tocarlo, correr `node herramientas/verificar-todo.js clase-ronda
mide-tu-fuerza-examen`.** El doble de la clase contesta `puede_bajar` con lo
que la semilla trae en `puede_bajar` (el mismo que usa Formación Ajedrez: una
segunda respuesta a `puede_bajar` en el doble pisó a esa y rompió
`verificar-clase-formacion.js`). Se rompió a propósito haciendo
que la ronda no usara la clave del libro: saltaron la calificación, la tabla y
la hoja de cálculo.

### El calentamiento de 20 ejercicios

«🔥 Calentamiento: 20 ejercicios de Táctica para cada alumno», en la pestaña
Preguntar (`js/clase-tanda.js`, `game_state.tanda_calentamiento`). Es para
que entren en calor antes de la clase. El profe elige el nivel (en puntos Elo,
de 600 a 2200) y el tiempo (de 5 a 30 minutos). Cada alumno resuelve los suyos
en su tablero, debajo del de la clase; si falla, ve cuál era y pasa al
siguiente. Al terminar los 20, o al acabarse el tiempo, ve su nota.

- **Lo que viaja es la receta, no los ejercicios**: `{at, semilla, elo,
  cantidad, segundos, alumnos}`. Cada alumno arma su tanda con la semilla y su
  id (`TandaCalentamiento.paraAlumno`, un azar con semilla: el mismo en todas
  las computadoras), y el profe rehace la de cualquiera para mirar el
  ejercicio en que está. Veinte posiciones por alumno en `game_state` serían
  varios KB de JSON en cada eco de Realtime.
- **Los ejercicios salen de `entreno/data/temas.json`**, los de Táctica de la
  clase: de Lichess, con su rating. Los que no tienen rating (los de
  `temas_extra.json`) quedan fuera: sin rating no hay nivel.
- **El mismo nivel para todos.** La banda son los ejercicios a ±100 del nivel
  (se abre de 50 en 50 hasta ±300 si no llega a 300). Se parte en 20 tramos
  seguidos y a cada alumno le toca uno de cada tramo: todos tienen el mismo
  reparto de dificultad, de más fácil a más difícil. La media de cada uno no
  se separa más de 30 puntos de la de otro (lo mide el verificador).
- **Distintos para cada uno.** Con un azar por alumno, en los niveles con pocos
  ejercicios (600, 2200) dos alumnos compartían 2 o 3. Por eso el profe manda
  en `alumnos` a los conectados, en orden, y al k-ésimo le toca el ejercicio k
  lugares después del punto de partida del tramo: mientras la clase no tenga
  más de 15 alumnos, no se repite ninguno. Quien entra después cae en un lugar
  al azar con su id, y a él sí le puede coincidir alguno.
- **Una sola respuesta buena.** Los ejercicios de Lichess tienen UNA jugada
  buena en cada paso; la excepción es el mate final, que a veces se da de más
  de una forma. Vale la jugada de la solución o cualquiera que dé mate
  (`TandaCalentamiento.revisar`), en UCI. Hay que jugar la línea entera: el
  rival contesta solo con la jugada de la solución. Un ejercicio cuya solución
  no se reproduce con chess.js, o que termina con una jugada del rival, no se
  usa.
- **Si falla, pasa.** El tablero vuelve a la posición de antes con la buena
  marcada y escrita («Era Ta4#»), y a los 2 segundos viene el siguiente.
  «No sé: pasar al siguiente» hace lo mismo. Ninguno de los dos suma.
- **La nota va de 0 a 100**: buenas sobre 20. Lo que no llegó a hacer cuenta
  como no resuelto; si no, terminar 3 de 3 daba 100.
- **El tiempo lo cuenta la base.** `at` lo pone el trigger con `now()` al
  mandar una tanda nueva (otra semilla), como el de `pensar`, y cada uno cuenta
  con `RelojServidor`: con la hora de cada computadora, una adelantada cortaba
  antes. «Terminar ya y dar las notas» acorta `segundos` hasta lo que pasó,
  con la misma semilla (el trigger no mueve `at`), y cada alumno ve su nota.
- **Lo que lleva cada uno va en la presencia** (`tanda` en
  `metaDePresencia()`: hechos, buenas, en cuál va), como el calentamiento de
  una posición: es de ese rato. El profe lo junta en `tandaVistos`, y quien se
  desconecta no se borra de la lista («(se desconectó)»). El alumno guarda en
  `localStorage` lo que hizo: al recargar sigue donde iba, y no puede volver a
  intentar el que falló.
- **Desde que suma puntos, cada ejercicio terminado queda en
  `tanda_resultados`.** La corrección la sigue haciendo la computadora del
  alumno: la base de ejercicios es pública, así que corregir en la base no
  impediría nada que no se pueda hacer mirando la solución. Lo que pone la
  base es lo que no se puede inventar: la hora, el plazo (el tiempo de la
  tanda más 15 segundos de gracia), el orden (el ejercicio k solo después del
  k − 1), uno por ejercicio (índice único), quién es, de qué profe y de qué
  clase, el modo y el nivel (de `game_state`, no de lo que manda el alumno).
  El alumno manda solo `{semilla, indice, bien}`, de a uno y en fila.
  Comprobado impersonando: saltarse uno, repetirlo, una semilla inventada,
  fuera de tiempo o un alumno de otro profe se rechazan; nadie lo cambia ni lo
  borra; otro alumno no lee nada.
- Solo el profe la pone (`protect_game_state_teacher_columns`, comprobado
  impersonando: el alumno no la puede quitar). El CHECK de forma va envuelto
  en `coalesce(…, false)`, y el trigger solo hace `jsonb_set` sobre un objeto:
  con `[]` daba un error de jsonb en vez de rechazarlo el CHECK.
- Se quita al cerrar la clase (`limpiarLoDeLaClase`). En Modo Adaptado se
  contesta escribiendo (`ClaseAdaptada.montar`), y la nota se dice en voz.

- **El profe cambia el tiempo mientras corre** («Quitar 1 minuto», «Sumar 1
  minuto» y «Que queden N minutos», debajo de la lista). El tiempo al mandarlo
  se escribe (de 1 a 60 minutos), ya no se elige de una lista fija. Lo que
  cambia es `segundos`, con la misma semilla: la base no mueve `at` (lo mismo
  que «Terminar ya»), así que no hizo falta tocar el trigger. «Que queden 3»
  es lo que ya pasó más 3 minutos; restar no corta antes de ahora, y con el
  tiempo acabado solo se ofrece «Dar 1 minuto más», que cuenta desde ahora
  (`TandaCalentamiento.segundosSumando`, pura y probada). Nunca más de 2 horas
  en total (el CHECK ya decía 7200).
- **Si el profe da más tiempo cuando ya se acabó, cada alumno sigue donde
  iba.** El alumno guarda si terminó por el tiempo (`porTiempo`, también en
  `localStorage`) o porque hizo todos: solo en el primer caso se vuelve a abrir
  (`reabrirTandaSiHayTiempo`), en el ejercicio en que iba y sin repetir lo
  hecho. Sin eso, alargar el plazo no servía de nada a quien ya había visto
  «Se acabó el tiempo». Al alumno se le dice en voz «Tu profe cambió el
  tiempo: quedan…».

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-tanda`.**
Está probado que falla de verdad: con un azar por alumno en vez del lugar en la
lista (se repiten), sin aceptar otro mate, sin que el alumno siga al dar más
tiempo, o con los empatados en puestos distintos, salta.

### La competencia de ejercicios

El otro modo del mismo calentamiento («Modo: Competencia», `modo: "reto"` en
`game_state.tanda_calentamiento`): el profe pone el nivel y el tiempo, **todos
reciben los mismos ejercicios en el mismo orden**, y gana quien resuelva más
antes de que se acabe. Es el mismo código de la tanda (`js/clase-tanda.js`):
el tablero, «si falla, pasa», el reloj de la base, la presencia y el cambio de
tiempo son los de arriba.

- **Los mismos para todos** (`TandaCalentamiento.paraTodos`): la banda del
  nivel se baraja con la semilla —por eso salen variados, de temas distintos:
  el verificador pide 5 temas o más entre los primeros 20— y se toman 100,
  ordenados de más fácil a más difícil, como una carrera de ejercicios. No
  depende del alumno: no hace falta la lista de conectados (`alumnos: []`).
  100 son más de los que alguien alcanza en 30 minutos (18 segundos cada uno);
  quien los hace todos termina antes («¡Hiciste todos los ejercicios!»).
- **Una sola respuesta buena**, como en el calentamiento con nota: los de
  Lichess tienen una jugada buena en cada paso; vale también otro mate.
- **Gana quien resuelva más; los empatados comparten puesto**
  (`TandaCalentamiento.puestos`, la regla del podio): nadie queda segundo por el
  orden alfabético. No hay nota: lo que cuenta son los resueltos.
- **El profe ve la tabla en vivo**, siempre ordenada por resueltos, con el
  puesto delante del nombre. **Cada alumno ve en qué puesto va** («vas 2.º de
  8») y, al final, en cuál quedó: lo arma con lo que anuncian los demás en la
  presencia (el canal de la clase, que ya ve cada alumno). Cuenta solo a los
  conectados; la tabla del profe guarda también a quien se desconectó.
- **No se guarda en ninguna tabla**, por lo mismo que el calentamiento con
  nota: lo corrige la computadora de cada alumno.
- La migración `game_state_tanda_competencia` subió el tope de `cantidad` a
  200 (era 40) y admite `modo` ("nota" o "reto"); el CHECK sigue envuelto en
  `coalesce(…, false)`. Comprobado contra la base: un `modo` inventado, `modo:
  null` o 300 ejercicios se rechazan.

### El cuestionario al estilo Kahoot

«🎯 Cuestionario al estilo Kahoot», en la pestaña Preguntar
(`js/clase-cuestionario.js`). El profe arma una lista de preguntas con
opciones (de 2 a 4, con su correcta y su tiempo), la guarda y la juega con
cualquier clase. La ronda rápida ya encadenaba posiciones de Táctica; esto es
lo mismo con preguntas propias, de ajedrez o no, y con puntos por rapidez.

- **Se guarda en `cuestionarios`** (migración `cuestionarios`), una fila por
  cuestionario con sus preguntas en `jsonb`. Es solo del profe que lo
  escribió: la correcta de cada pregunta vive ahí, así que ni sus alumnos ni
  otro profe leen la tabla (comprobado impersonando: el alumno ve 0 filas y
  no puede firmar uno con el id del profe). Lo que se guarda son las
  preguntas limpias (`Cuestionario.limpiar`): sin opciones vacías y con la
  correcta renumerada, igual que «una pregunta con tus opciones».
- **Cada pregunta es una de opciones de las de siempre**
  (`hacer_pregunta_de_opciones`): la correcta va a `preguntas_clave`, la base
  califica sola y cobra el plazo, y cuenta para los puntos de la clase y los
  trofeos. No hay otra forma de preguntar ni otra forma de calificar.
- **Sin posición, sin tablero.** Una pregunta que no habla de una posición
  («¿qué pieza salta?») no le muestra al alumno un tablero que no viene al
  caso: `questions.sin_tablero`, que pone la versión de seis argumentos de
  `hacer_pregunta_de_opciones`. La de cinco quedó como un pasamanos a la
  nueva, **sin valor por omisión** en el sexto: con uno, la llamada de cinco
  sería ambigua entre las dos. La que sí lleva posición la toma del tablero de
  la clase al armarla («📌 Usar la posición del tablero de ahora»), y al
  jugarla se manda con `aplicarPosicionEnClase`: ninguna posición se inventa.
- **Elegida una opción, no se puede cambiar.** La pregunta de opciones de
  siempre (Preguntar) cuenta la ÚLTIMA respuesta a propósito (ver el punto de
  los puntos, abajo): mientras la pregunta siga abierta, tocar otra opción la
  cambia. En el cuestionario eso deja ver cómo contestó el resto y cambiar la
  propia si el profe tarda en cerrar, así que acá no: `questions.bloquea_cambio`,
  que pone la versión de **siete** argumentos de `hacer_pregunta_de_opciones`
  (la de seis, con `sin_tablero`, pasa por ella con `bloquea_cambio` en
  `false`, igual que la de cinco ya pasaba por la de seis). Lo exige la BASE
  (`respuesta_calificar_y_plazo` rechaza el `UPDATE` que cambiaría `opcion`
  cuando ya había una), y la pantalla no espera a que falle: en cuanto hay
  respuesta, los botones quedan deshabilitados y `enviarOpcion` se niega a
  mandar un segundo intento (también el de escribir otra letra en Modo
  Adaptado), con el mismo aviso que daría la base.
  **Una respuesta tampoco se muda** (migración `respuesta_no_se_muda`): el
  mismo trigger rechaza todo `UPDATE` que cambie `question_id` o `student_id`,
  para todos. Sin eso el bloqueo se saltaba desde la consola: comprobado
  impersonando a un alumno, contestaba la opción mala, mudaba su fila a otra
  pregunta (`update … set question_id = otra`, que `question_answers_update`
  le dejaba porque la fila es suya) y volvía a contestar la buena, y la base
  la calificaba correcta. Mudarla también llevaba un `is_correct` ajeno a otra
  pregunta, porque `protect_answer_grading` conserva el de antes. Borrarla no
  se puede: la tabla no tiene política de `DELETE`. Ninguna pantalla muda
  respuestas: todas escriben con `upsert` sobre (`question_id`, `student_id`)
  o solo cambian `is_correct`. `verificar-clase-cuestionario.js` revisa que la
  última definición del trigger siga con las dos reglas.
- **Los puntos: de 500 a 1000 por acertar, más cuanto antes; 0 al fallar**
  (`Cuestionario.puntos`, la regla escrita en `REGLA` y a la vista del profe).
  Se calculan con las horas que pone **la base**: la de la pregunta y la de la
  última respuesta. `created_at`/`updated_at` de `question_answers` los podía
  mandar el alumno desde la consola (un `created_at` igual al de la pregunta
  eran 1000 puntos siempre); el trigger `respuesta_hora_de_la_base` los pisa
  con `now()`. Cuenta la **última** respuesta: contestar rápido cualquier cosa
  y cambiarla después no da puntos de rapidez. Calificar a mano no mueve la
  hora. No se guardan: se derivan de las respuestas.
- **El plazo se cuenta con el reloj de la computadora del profe**, desde que
  llegó la pregunta, más 6 s de la gracia de la base. El de la base puede
  estar corrido unos segundos respecto al del profe.
- **«Ya contestaron: cerrar esta pregunta» acorta el plazo EN LA BASE**
  (`tiempo_limite`, nunca menos de 10 s, que es lo que admite). Cerrarla
  (`closed_at`) no servía: la tarjeta del alumno desaparece al cerrarse, y con
  ella lo que contestó el grupo. Y mostrar la correcta con el plazo abierto
  dejaría cambiar la respuesta.
- **Al terminar cada pregunta** la clase ve qué contestó el grupo, con la
  correcta marcada (`resultados_visibles`), y el podio de cómo va, con su
  título, en el mismo `game_state.podio` de la clase y la ronda (con o sin
  nombres, según «Con nombres» de Puntos de esta clase). Al lanzar la
  siguiente, el podio se quita. El último es «Podio final de…». El profe ve
  además los cinco primeros con lo que sumó cada uno en esa pregunta.
- No arranca con una ronda rápida o una partida votada en curso (ni la ronda
  con un cuestionario), y termina al cerrar la clase. Terminarlo a mitad de una
  pregunta no la suma: no se llegó a ver cuál era.

**Al tocar esto, correr `node herramientas/verificar-todo.js
clase-cuestionario`.** Está probado que falla de verdad: contando la hora de
la primera respuesta en vez de la última, sin mandar `p_sin_tablero` o con el
tablero a la vista en una pregunta sin posición, salta.

#### Los cuestionarios listos y `cuestionarios.html`

El profe arma sus cuestionarios también **fuera de la clase**, en
`cuestionarios.html` (en su panel, «Tus clases»), y tiene **30 listos de la
Academia**: diez por nivel —inicial, intermedio y avanzado—, de 16 a 19
preguntas cada uno, 485 en total. Migración `cuestionarios_listos_y_nivel`,
comprobada impersonando roles.

- **Un solo armador para las dos pantallas** (`js/cuestionario-editor.js`):
  la parte pura (`Cuestionario`), el armador y sus botones (`montarArmador`).
  La clase (`js/clase-cuestionario.js`) y la página (`js/cuestionarios.js`)
  tienen los mismos id y cada una pone en `CQ` lo suyo: de dónde sale la
  posición (en la clase, el tablero; afuera, un FEN pegado, que pasa por la
  misma `PosicionValida` de la clase en vivo), cómo se avisa y qué más se
  hace con uno listo (jugarlo en la clase, o ir a jugarlo).
- **`nivel`** (inicial, intermedio, avanzado o ninguno) y **`listo`** en
  `cuestionarios`. Uno listo no tiene dueño (`profesor_id` nulo; un CHECK lo
  ata a `listo`). Lo leen quienes dan clase y quien administra; **los alumnos
  no**, porque trae las respuestas. Nadie lo cambia ni lo borra desde la
  página: las políticas de escritura siguen siendo solo de lo propio.
  Comprobado: el profe ve los 30, su `update` y su `delete` sobre ellos no
  tocan ninguna fila y no puede crear uno «listo»; el alumno no ve ninguno.
- **También se manda como tarea**, para contestarlo en la casa: «📨
  Mandarlo como tarea», en uno listo y en uno propio ya guardado. Ver «El
  cuestionario como tarea» en `seguimiento-del-alumno.md`.
- **Uno listo se juega tal cual o se copia.** «📋 Copiarlo a mis
  cuestionarios» crea uno propio, con el mismo nivel y las mismas preguntas,
  que ya se puede cambiar. En la clase, «▶️ Jugarlo con la clase» lo juega
  sin copiarlo. Desde la página, cada uno lleva a
  `sesion.html?cuestionario=<id>`, que abre la caja con ese elegido: empezar
  lo decide el profe, con la clase ya conectada.
- **El nivel se guarda al elegirlo**, no al guardar: el armador se vuelve a
  pintar al poner una posición o mover una pregunta, y lo pintaba con el de
  antes (lo encontró `verificar-cuestionarios-pagina.js`).
- **La fuente es `herramientas/cuestionarios-listos.js`**, con cada pregunta
  escrita **con la correcta primero** para revisarla de un vistazo; el script
  reparte su lugar entre A, B, C y D (con un hash del texto: sembrar dos
  veces da lo mismo) y escribe `herramientas/cuestionarios/semilla.sql` (no
  se commitea), que borra los listos y los vuelve a sembrar. Un nivel por
  sentencia, con cada pregunta como `[texto, opciones, correcta, tiempo]`:
  la base arma el objeto y el SQL pesa un cuarto menos. Lo sembrado se
  comparó con el script con un md5 por cuestionario: los 30 idénticos.
- **Ninguna pregunta trae posición**: ninguna se inventa. Las aperturas se
  nombran por sus jugadas, y el verificador las juega todas con chess.js
  desde la posición inicial; las dos que afirman algo del tablero (qué ataca
  6.Cxf7 en el Fegatello, que 3...Ab4 clava el caballo de c3) se comprueban
  en el tablero. El Fegatello decía «¿qué ataca?» y el caballo también ataca
  el peón de e5: ahora pregunta por las dos **piezas**.
- **Los distractores tientan y fallan por algo**: nombres de aperturas
  vecinas, campeones de la misma época, reglas parecidas. Nada que se
  descarte sin saber ajedrez.

**Al tocar el banco, correr `node herramientas/verificar-cuestionarios-listos.js`**
(sin navegador): que sean 30, diez por nivel y de 15 preguntas o más; que cada
uno pase el armador tal cual, sin que se recorte nada; que ninguna opción ni
pregunta se repita; que la correcta caiga en cada letra entre el 18 % y el
32 % de las veces; que las jugadas sean legales, y que el SQL no se rompa.
Después, volver a sembrar. **Al tocar la página, `verificar-cuestionarios-pagina`**,
y la clase sigue en `clase-cuestionario`. Está probado que fallan de verdad:
con una jugada ilegal, con la correcta siempre en la A, sin el filtro de
nivel, perdiendo el nivel al poner la posición o copiando el listo antes de
jugarlo, saltan.

#### Los 15 ejercicios de desequilibrio de material del profe Oscar

Quince posiciones de material desigual que el dueño pidió para dar en clase,
**asignadas a la cuenta «Profe Oscar»** (`30761e7a-…`, la misma de
`vistas_en_prueba`) y **nuevas**: ninguna estaba en el sitio. Salen en dos
formas, de la misma lista (`herramientas/desequilibrios-clase.js`):

- el **plan de clase** «Desequilibrios de material: 15 posiciones»
  (`planes.html` y el panel del plan en la clase en vivo): una nota de cómo
  se da y un renglón `posicion` por ejercicio, con la pregunta y la solución
  entera en la chuleta (`pregunta`, `nota`), que solo ve el profe;
- el **cuestionario** «Desequilibrios de material: 15 ejercicios»
  (`cuestionarios.html`, estilo Kahoot o como tarea), nivel avanzado, con
  cuatro opciones por posición.

Los dos son **suyos**, no listos ni compartidos: los cambia, copia o
comparte como cualquiera de los que arma él.

- **Primero salieron del curso y no servían**: la primera versión usaba
  momentos clave de «Desequilibrios de material» (curso) y el dueño pidió
  posiciones nuevas. Ahora salen de la base abierta de ejercicios de Lichess
  (CC0, tabla «Ejercicios Lichess»), filtrada por el material **en la
  posición del ejercicio** (después de la jugada del rival, que a veces
  captura): dama contra torres, dama contra piezas menores, la calidad, torre
  contra dos menores, alfil contra caballo, alfiles del mismo y de distinto
  color, la pareja de alfiles. Cada ejercicio guarda la fila tal cual
  (`lichess`: FEN de antes y jugadas) y la posición se calcula, no se copia.
- **«Nueva» se comprueba, no se supone**: el verificador busca el tablero de
  cada una (y el de antes) en todo el repositorio. La primera tanda traía una
  que estaba en las candidatas de «Mide tu fuerza 4»
  (`herramientas/datos/mide-tu-fuerza-4-candidatas.txt`) y se cambió.
- **Una sola jugada buena**: Stockfish 16 la aceptó solo si la de Lichess es
  la mejor y la segunda no pasa de +1,5 (la regla del diagnóstico). Cada
  distractor —jaques, capturas, la jugada natural— se evaluó a profundidad 20
  (queda en `motor`). Se cambiaron los que se descartaban sin saber ajedrez:
  una dama que se dejaba tomar por el rey, un alfil regalado, una torre que
  se entregaba con jaque.
- **El texto dice quién juega** («Juegan las blancas / negras») y qué material
  tiene cada bando. La correcta cae 4, 4, 4 y 3 veces en A, B, C y D, en un
  orden barajado con un hash fijo. Las explicaciones solo afirman la línea de
  la solución y la idea: la chuleta de un plan se lee en voz alta en clase.
- Se siembra con `herramientas/cuestionarios/desequilibrios.sql` (lo escribe
  el script, no se commitea): borra el plan y el cuestionario de Oscar con
  esos títulos y los vuelve a crear, sin tocar nada más. Se corrió con
  `execute_sql` el 28/11/2026 y lo guardado se comparó con el script (md5 de
  las FEN del plan). **Volver a sembrarlo pisa lo que Oscar les haya
  cambiado.**

- **Cinco más, para jugar entre alumnos** (`PARA_JUGAR`), al final del plan
  con su nota: posiciones parejas de partidas reales (la FEN de Lichess tal
  cual, antes de la jugada del rival, que fue un error) para jugarlas en
  parejas con «Emparejar a los alumnos conectados» desde la posición del
  tablero, una partida con cada color, y decidir con qué bando fue más fácil
  jugar. Stockfish 16 (profundidad 24) las aceptó con la mejor entre −0,5 y
  +0,5 y tres jugadas razonables; las que daban 0.00 en todas se descartaron
  (perpetuo o fortaleza). No van al cuestionario: no tienen una respuesta.
  La chuleta cuenta el error de la partida real, comprobado jugada por jugada.
  Se agregaron el 28/11/2026 al plan que ya estaba, sin recrearlo (así
  conserva su id, que la clase en vivo recuerda en `plan_en_clase`), después
  de comprobar que Oscar no lo había cambiado; lo guardado se comparó con el
  script (md5 de los 22 renglones). Resembrar con el SQL completo, en cambio,
  recrea el plan.

**Al tocarlo, correr `node herramientas/verificar-desequilibrios-clase.js`**
(sin navegador). Probado que salta con una jugada de Lichess cambiada, con una
correcta que no es la de la solución, con el turno mal dicho en el texto y con
una posición que ya estaba en otro archivo.

#### El tablero de preguntas

`tablero-preguntas.html` (`js/tablero-preguntas.js`), enlazado desde
Cuestionarios: un juego de categorías **para proyectar**. Cada columna es un
cuestionario (de los del profe o de los listos) y cada casilla una de sus
preguntas, de 100 a 500 puntos (3, 4 o 5 filas). Juegan de 2 a 6 equipos: eligen
una casilla, contestan en voz alta y el profe muestra la respuesta y da los
puntos («Acertó …», «Nadie acertó»; con «Restar los puntos al equipo que
falla», también «Falló …»). Termina en el podio. La idea salió de Chessgora,
que lo tiene en sus juegos de clase.

- **No se llama como el programa de la tele**: el nombre es marca de otros. El
  formato de categorías por valores es genérico; el nombre y las preguntas son
  nuestros.
- **No escribe nada en la base.** Los equipos no son cuentas y los puntos son
  del juego, no Puntos Ajedrez: los alumnos no tocan nada, contesta el salón.
  Solo lee `cuestionarios`, con la misma RLS de Cuestionarios (los alumnos no
  ven ninguno, porque traen las respuestas); por eso es solo de quien da clase
  o administra.
- **Las preguntas con posición se quedan afuera**: se proyecta sin tablero de
  ajedrez, y una pregunta sobre una posición que no se ve no se contesta.
  Tampoco entran las que no tienen correcta, ni las de menos de dos opciones.
  Un cuestionario aparece en la lista si tiene al menos 3 jugables, y `armar()`
  dice cuál no alcanza para las filas elegidas.
- Las preguntas de cada columna salen **al azar** del cuestionario, sin
  repetirse; la de 100 no es «la más fácil» (los cuestionarios no traen
  dificultad por pregunta), es la primera que sale.
- **Deshacer el último punto**: un toque equivocado en plena clase se corrige,
  y si ese punto había cerrado una casilla, la casilla vuelve al tablero.
- **El juego a medias se guarda en esa computadora** (`localStorage`, con
  try/catch): recargar en plena clase no lo borra («Seguir el juego que quedó
  a medias»). Es una comodidad, no un dato.
- Accesible: las casillas son botones con nombre («Aperturas, 300 puntos»); la
  que ya salió dice «Ya salió», con `aria-disabled` (sigue alcanzándose con
  Tab); al abrir una pregunta el foco va al texto, y al volver, a la casilla.
  La correcta va escrita («✓ (la correcta)»), no solo en verde. Contrastes
  medidos contra el fondo real: casilla libre 7,85; la que ya salió 6,6 (6,8
  en oscuro); la correcta 8,7.

**Al tocarlo, `node herramientas/verificar-todo.js tablero-preguntas`** (sin
navegador): qué preguntas entran, los límites de `armar()`, que cada casilla sea
una pregunta del cuestionario con su misma correcta y sin repetir, el podio con
empates, que la página esté en la cabecera con sus migas y que nada escrito por
una persona pase por `innerHTML`. Está probado que salta dejando entrar las
preguntas con posición.

### Las prácticas de Formación Ajedrez en la clase

En «Preguntar», debajo del cuestionario, «📝 Prácticas de Formación Ajedrez»
(`js/clase-formacion.js`, `game_state.practica`): el profe elige la práctica de
una sesión y se la manda a la clase. Cada alumno ve **las láminas de los
ejercicios** debajo del tablero, las pasa hacia delante y hacia atrás a su ritmo
(◀ ▶, los números o las flechas del teclado) y marca cada una como
**completada**. El profe ve cuántas lleva cada uno, y cuando todos terminaron
lo dice escrito («✅ Todos terminaron: 4 de 4 alumnos.»). Es para el taller de
los asesores: los ejercicios se resolvían en salas de trabajo y el profe no veía
quién iba por dónde.

- **Qué es «una práctica»**: las láminas de la sesión que son de la práctica
  —«Práctica · …» y «Ejercicio k de N» en las sesiones 2 a 6, de la misma
  `diapositivas.json` que el profe proyecta; la Sesión 1 tiene su presentación
  propia (ver «Las respuestas de la práctica»)—. Las saca
  `herramientas/formacion-practicas.js` a `cursos/recursos/formacion-ajedrez/practicas.json`
  (se genera: no se edita a mano). **Nunca entran las de respuestas, quiz, tarea
  ni receso**: la lámina se le entrega al alumno entera y una respuesta ahí sería
  adelantársela. A diferencia de la presentación de la clase, que le pide al
  alumno solo la lámina que se muestra, acá el alumno tiene la práctica entera
  a su ritmo, y por eso la lista tiene que ser exactamente lo que se puede ver.
  Una lámina nueva con otro título (que no sea «Práctica», «Ejercicio k de N» ni
  «Estación n:») no entra sola: hay que sumarla a `ES_PRACTICA` del generador.
- **Qué se mandó va en la base** (`game_state.practica`: `{id, deck, titulo,
  laminas: [n…]}`), por lo mismo que la presentación: quien entra tarde o
  recarga ve la misma. Solo el profe la pone (`protect_game_state_teacher_columns`
  se la devuelve a cualquier otro) y el CHECK `game_state_practica_forma`, envuelto
  en `coalesce(…, false)`, rechaza otra forma. Como un CHECK no admite
  subconsultas, las láminas se revisan con jsonpath (`jsonb_path_exists`), no
  con `jsonb_array_elements`. Comprobado en la base: lámina 0, 501, decimal,
  texto, lista vacía, `deck` con otra forma o sin `id` se rechazan.
- **Lo que marcó cada alumno NO va en la base**: es de ese rato, como el
  calentamiento. Lo guarda en su aparato (`clase_formacion_v1:<clase>:<id>`) y lo
  anuncia en la presencia (`formacion`: `{id, h: [láminas hechas]}`); el profe lo
  junta en `formacionVistos`, y quien se desconecta no se borra de la lista
  («(se desconectó)»). Va por `anunciarPresencia()` con una espera al azar (0,3–2 s),
  como el calentamiento: 30 alumnos marcando a la vez no anuncian en el mismo
  segundo. Qué lámina está mirando cada uno **no** se anuncia: sería un anuncio
  por cada ◀ ▶, y el tope de la presencia es de 4 en 31 s.
- **`id` cambia con cada envío**: «Mandar de nuevo» empieza de cero, y lo marcado
  en un envío no se cuela en el siguiente. Una marca de otro `id` no cuenta.
- **Quién la ve para mandarla**: quien `puede_bajar('formacion-ajedrez', false)`,
  igual que las presentaciones de ese curso (administración, quien lo compró o a
  quien se lo compartieron, ver «La ficha Asesores»). Sin eso, el espacio no
  aparece.
- **El alumno la ve como lo que tiene que HACER**: en la vista limpia y en la
  pantalla completa para todos le sale encima, como el calentamiento; el
  proyector y el control remoto no la muestran (no tiene `proyector-se-ve`). El
  texto de la lámina solo con el Modo Adaptado (`.formacion-texto`), por lo mismo
  que el de la presentación. El estado de cada lámina va escrito (el número lleva
  «✓» y su `aria-label` dice «completada»), no solo en el color.
- **Al cerrar la clase se quita** con lo demás (`limpiarLoDeLaClase`).
- **Aplicada a mano el 20/10** con `apply_migration`
  (`20261020033100_game_state_practica.sql`): reemplaza la función ENTERA tal
  como estaba en la base (la de `20261017173336`) con una línea más. El retrato
  del esquema se puso al día con la columna nueva a mano, no volviéndolo a armar.

#### Las respuestas de la práctica

En cada lámina el alumno puede **contestar**, y queda el registro para
analizarlo en clase y calificarlo después. Hay tres clases de pregunta
(`practicas.json`, `laminas[].preguntas[]`):

- **De opciones**: cada una con sus opciones; se guarda al elegir. Se corrige sola
  (la correcta está en la base). Son las ocho posiciones de la Estación 2
  («Jaque mate», «Ahogado», «Jaque, pero la partida sigue», «Posición muerta»,
  «No hay jaque ni final»), cuatro por lámina, con la situación que dice el curso
  y que se vuelve a calcular con chess.js al generar (si una posición cambia y
  el curso dice otra cosa, el generador falla).
- **De texto**: una caja para escribir la decisión y el artículo. **No se
  califica** (no tiene una sola respuesta): se analiza en clase. Es lo de los
  reclamos de la Estación 3 (el alumno siempre es la persona árbitra), los cuatro
  casos del laboratorio de la Estación 4, uno por lámina, y cada «Ejercicio k de
  N» de las sesiones 2 a 6.
- **La planilla** del dictado (Estación 1, **lo primero de la práctica**: lámina 1): diez filas de blancas y negras. El
  profe dicta en voz alta, sin mostrar el tablero, y todos anotan. La base la
  compara con la partida dictada (7 jugadas, con capturas, un jaque y el mate:
  el mate de Légal, comprobada con chess.js) jugada por jugada: sin espacios,
  puntos ni mayúsculas (`C f3` vale por `Cf3`), el cero del enroque por la o, pero
  **sin su x, su + o su # NO vale**: es justo lo que el dictado quiere ver. Sale
  bien solo si todas están bien y no hay jugadas de más; el profe ve cuántas y
  cuál falló.

**El orden de la práctica de la Sesión 1** (pedido del dueño, 20/10): el dictado
primero (lámina 1), las ocho posiciones (2 y 3), los tres reclamos (4 a 6) y los
cuatro casos (7 a 10), con las estaciones renumeradas 1 a 4 en ese orden (las
láminas de la presentación de la clase siguen con su numeración de salas). Como
las claves van por número de lámina, el cambio se aplicó con la migración
`practica_dictado_primero`: renumera las claves en dos pasos (la llave primaria no
deja cruzar dos filas en un mismo UPDATE) y vuelve a sembrar las de esa práctica;
se hizo con `practica_respuestas` vacía, porque una respuesta ya guardada habría
quedado en la lámina equivocada. **Cambiar el orden de nuevo con respuestas
guardadas pide mover también `practica_respuestas`.**

**La presentación propia de la Sesión 1** (`presentaciones/practica-01/`, 10
láminas): las láminas de sus estaciones eran para trabajar en salas y no traen
la pregunta de cada posición ni el caso de cada reclamo. La arma el mismo
generador (`formacion-practicas.js`) con el dibujador de las demás
(`formacion-laminas.js`, tipos `tableros`, `filas` y `frase`): las posiciones y
los casos salen del curso (`formacion-ajedrez.json`), no hay una segunda copia.
Los títulos de los reclamos no dicen de qué se trata («Reclamo 1 de 3»): la
persona árbitra no lo sabe de antemano. Está también en la lista de
`PresentacionClase`, para que el profe pueda **proyectar la lámina de un caso
mientras lo analizan**. No lleva `notas` a propósito: ese JSON lo baja todo
alumno.

- **La respuesta correcta NUNCA viaja en `practicas.json`** (lo baja todo
  navegador con acceso a la Academia). Vive en `practica_claves`
  (`deck, lamina, pregunta → tipo, clave, modelo`), que solo lee quien da clase
  (RLS: `role = 'profesor'` o administración) y que siembra el generador:
  `node herramientas/formacion-practicas.js --sql`, aplicado como migración
  (el upsert pone al día). `modelo` es la respuesta modelo del curso, que el
  profe ve junto a lo que contestó cada uno para analizarlo.
- **Quien corrige es la base**, no el navegador del alumno:
  `responder_practica(envio, deck, lamina, pregunta, respuesta)`
  (`SECURITY DEFINER`) comprueba que la práctica sea la que **su profe tiene
  ahora en la clase** (`es_mi_profesor(owner)` y `game_state.practica`), que la
  lámina sea una de las suyas, que tenga el acceso vigente (`acceso_vigente()`,
  como las demás tablas que escribe un alumno), la corrige con la clave y la
  guarda (una fila por alumno, envío, lámina y pregunta: volver a contestar
  reemplaza). **No devuelve la corrección**, y una respuesta vacía borra la
  anterior. No mira el rol: también contesta quien da clase y a la vez estudia
  con otra persona (`profesores_tambien_alumnos`).
- **El alumno no lee `practica_respuestas`** (solo el profe de la clase y
  administración): trae `correcta`, y con ella a la vista iría probando
  opciones hasta acertar. Lo suyo lo pide con `mis_respuestas_practica(envio)`,
  que no trae nota. Ninguna de las dos tablas tiene política de escritura ni
  permiso de escritura: todo pasa por la función.
- **Comprobado en la base, impersonando roles**: el profe pone la práctica; el
  alumno contesta (la buena queda `correcta`, la mala no, y la planilla con una
  jugada sin su x da 12 de 13); una lámina que no es de la práctica, otro
  envío y alguien que no es de ese profe se rechazan; el alumno ve 0 filas de
  `practica_respuestas` y de `practica_claves`, no puede insertar ni actualizar
  directo (`permission denied`) ni quitar la práctica; el profe ve las 4 filas y
  las 41 claves.
- **Lo que ve el profe** («🗂️ Lo que contestaron», en el mismo desplegable):
  la calificación de cada alumno (de las preguntas con respuesta única, cuántas
  salieron bien y cuántas faltan), y por lámina cada pregunta con su
  **respuesta modelo (solo suya)**, lo que eligió cada alumno con su marca
  escrita («✓ bien» / «✗ mal»), cuántos eligieron cada opción, quién no contestó
  y, en la planilla, qué jugada falló y cuál era (y la partida para dictar). Se
  pone al día solo cuando la presencia dice que alguien contestó o marcó
  (`r` = cuántas lleva contestadas; sin Realtime ni tabla nueva en la
  publicación) y con «Actualizar». Lo que escribió una persona va por
  `textContent`.
- **Mostrar la respuesta a los alumnos** (cuando ya la analizaron en clase): en
  «🗂️ Lo que contestaron», sobre cada lámina, «Mostrar la respuesta a los
  alumnos» (y «Mostrar todas las respuestas»); el profe ve escrito si ya la ven.
  La marca va en `game_state.practica.reveladas` (los números de lámina), la
  misma columna que solo escribe el profe, y el CHECK la acepta opcional (hasta
  40 números). El alumno recibe la respuesta de **esa lámina y de ninguna
  otra** por `respuestas_reveladas_practica(envio)`: la correcta, la respuesta
  modelo **con su artículo**, y cómo le fue a él («✓ Tu respuesta fue correcta»,
  «✗ Tu respuesta no era esa», «No contestaste», o «Tu planilla: 12 de 13
  jugadas bien»). Aparece sola, sin recargar, y se le dice en voz.
  **Esa lámina ya no se contesta**: `responder_practica()` la rechaza («Tu
  profe ya mostró la respuesta de esta lámina») y su pantalla la deja apagada:
  con la respuesta a la vista se podría «contestar» copiándola, y el registro
  dejaría de ser de lo que sabía antes. Antes de mostrarla no hay **ni una
  palabra** de la respuesta en su pantalla (lo comprueba el verificador).
  Comprobado en la base con roles: antes de mostrar la función devuelve 0
  filas; una forma mala (lámina 0, un texto) se rechaza; el alumno no puede
  mostrarlas él (el trigger se lo devuelve); alguien que no es de ese profe ve 0.
  Migración `practica_reveladas`.
- **Prácticas anteriores**: lo contestado queda guardado cuando el profe quita
  la práctica o cierra la clase, y el selector «Práctica» lo ofrece después
  (por título y fecha de Costa Rica), para calificar con calma.
- **«Ver como alumno»** muestra las preguntas pero no manda nada a la base.
- **Aplicadas a mano el 20/10** con `apply_migration`: `practica_respuestas`,
  `practica_claves_formacion` y `practica_respuestas_sin_exigir_rol`. El
  aplicador se quedaba colgado con `drop policy if exists`: la migración va con
  `create policy` a secas. El retrato del esquema se puso al día agregando las
  líneas nuevas (en su orden) y no volviéndolo a armar entero.

Lo prueba `verificar-clase-formacion.js`: que `practicas.json` y la
presentación propia estén al día y completos (cada lámina con su imagen, ninguna
de respuestas), que **ninguna respuesta correcta viaje en `practicas.json`**, que
cada pregunta tenga su clave sembrada, que el trigger y el CHECK la protejan, la
parte pura (`FormacionPractica`: cómo se compara una jugada) y, en el navegador,
el alumno (pasa, marca, contesta de las tres clases, recarga y sigue donde iba,
anuncia lo que lleva, la falla de red se dice) y el profe (manda, ve quién falta,
quién terminó, qué contestó cada uno, la respuesta modelo, la calificación; lo
escrito por una persona no se interpreta como HTML, la quita).

### El reloj de práctica

Para la Sesión 4 de Formación Ajedrez (uso, configuración y control del reloj):
en «Preguntar», debajo de las prácticas, «⏱️ Reloj de práctica»
(`js/clase-reloj.js`, `game_state.reloj`). El profe elige con qué control
arranca y lo pone en la clase; a cada alumno le aparece **arriba del tablero un
reloj digital que funciona como uno real**: la palanca, la pantalla de 7
segmentos y los botones − + ▶‖ ✓. Lo configura paso a paso (modo, tiempo
base, incremento, demora o períodos), lo pone en marcha, ve sumarse el
incremento, cambiar de período y caer la bandera, y corrige los tiempos en
pausa como el árbitro. Al lado van la guía de los pasos, la clasificación con
la fórmula de 60 jugadas (y si es obligatorio anotar), escenarios de un clic y
cuatro retos que se marcan solos al confirmar con ✓. Es para que los asesores
practiquen **sin salir de la clase**: antes había que mandarlos a un simulador
en otra página.

- **Qué va en la base**: solo que el reloj está puesto y con qué control
  arranca (`{id, control: {modo, base, inc, dly, mv, add}}`, en segundos). Solo
  el profe lo pone (`protect_game_state_teacher_columns`) y el CHECK
  `game_state_reloj_forma` (envuelto en `coalesce`, los números con jsonpath)
  rechaza otra forma. `id` cambia con cada envío: «Ponerlo de nuevo» hace que
  todos arranquen de cero. Migración `20261110000103_game_state_reloj.sql`,
  con la función entera copiada de la que estaba en la base.
- **Lo que hace cada alumno con su reloj no va a ningún lado**: es suyo y de
  ese rato. Los retos cumplidos se guardan en su aparato
  (`clase_reloj_v1:<profe>:<id>`).
- **El reloj vive en un Shadow DOM** (`#reloj-host`): su CSS no choca con el
  Tailwind de la clase, y sus teclas (A / L la palanca, Espacio ▶‖, Enter ✓,
  ↑ ↓ − +) solo cuentan con el foco dentro del reloj, para no pisar los
  atajos del tablero. Sigue el modo oscuro de la clase (`class="dark"`).
- **Corre con un temporizador, no con `requestAnimationFrame`**: con la
  pestaña de atrás el tiempo sigue bajando y la bandera cae a su hora.
- **El diseño imita un reloj digital de torneo** (la caja, la palanca con su
  eje, la franja azul de botones con sus íconos), sin logos de marcas ni de la
  FIDE: en su lugar dice «Formación Ajedrez JDE».
- **Quién lo ve para ponerlo**: quien `puede_bajar('formacion-ajedrez', false)`,
  como las prácticas. Quien observa la clase no lo ve. Al cerrar la clase se
  quita con lo demás (`limpiarLoDeLaClase`).
- **La migración va ANTES que el código**: `limpiarLoDeLaClase` manda
  `reloj: null`, y sin la columna ese update fallaría entero.
- **El control con que arranca: de la lista o personalizado.** La lista
  (`ESCENARIOS`) trae también demora (delay) en los tres ritmos: 90 · d5,
  25 · d5, 10 · d5 y 5 · d3. Al final, «Personalizado»: el profe elige el
  modo (sin incremento, Fischer, demora o por períodos) y los tiempos; se ven
  solo los campos de ese modo (los mismos de `MODOS[].campos`, que pide el
  reloj al configurarlo) y abajo cómo queda, con el ritmo y la fórmula de 60
  jugadas. Con tiempo base cero, o un dato fuera de rango, lo dice y no manda
  nada. Las filas que se esconden no llevan la clase `flex`: en Tailwind una
  clase de `display` le gana al atributo `hidden`, y la fila seguiría ahí
  (por eso `verificar-reloj-situaciones-profe.js` monta la caja real de
  `sesion.html` con el CSS de verdad y mide con `checkVisibility()`).
- **Una situación de árbitro a la vez** («Situación» y «Poner esta situación a
  todos», en la misma caja del reloj): el profe las pone de a una y a cada
  alumno le sale **solo el reloj y esa situación**, sin la barra, la guía, los
  escenarios, los retos ni la lista, para que no se enrede. Va en el mismo
  `game_state.reloj`, con una llave más: `{id, control, situacion}`, el índice
  en `ILEGALES`. El CHECK no pide nada sobre llaves de más, así que no hizo
  falta migración; `RelojPractica.valido` la acepta solo si la situación
  existe.
  - **El reloj espera parado hasta «Empezar»**: si arrancara corriendo al
    llegar, en un relámpago con 26 segundos le caería la bandera mientras lee.
  - Después de ponerla, la lista del profe pasa sola a la siguiente: para
    seguir basta volver a presionar.
  - «Poner el reloj libre con este control» vuelve al reloj con todo.
  - Lo mide `verificar-reloj-practica.js` con `checkVisibility()`: con la clase
    puesta en el contenedor, el `display` de los hijos sigue diciendo que se
    ven.
- **Cómo van** (debajo de «Poner esta situación a todos»): un cuadro alumno ×
  situación con lo de las últimas 12 horas de esta clase: «✓ a la primera»,
  «✓ en el intento N», «✗ N intentos» o «—», y arriba cuántos ya resolvieron
  la que está puesta. Se pone al día solo cada 10 s mientras haya una
  situación puesta y la caja esté abierta (sin `aria-live`: un lector de
  pantalla lo leería entero cada vez), y con «Actualizar».
  - **Cada «Comprobar» del alumno se anota** en `reloj_situaciones` con
    `reloj_situacion_intento(envío, situación, logrado)`: una fila por alumno
    y envío, con los intentos y en cuál salió (`logrado_en`). La función exige
    que la situación siga puesta en `game_state.reloj` de un profe suyo
    (`es_mi_profesor`) y que quien anota sea alumno; nadie escribe la tabla
    directo, y la lee el dueño de la clase o administración, como
    `practica_respuestas`. Migración `20261111055900_reloj_situaciones.sql`;
    se comprobó impersonando en SQL: el alumno anota solo en la situación
    puesta, no lee la tabla, el profe la lee y no anota, sin sesión nada.
  - **Lo juzga el navegador del alumno**, a propósito: la respuesta de cada
    situación ya viaja en `js/clase-reloj.js` (no hay clave que esconder, como
    en `practica_claves`), así que comprobarla en la base no le quitaría nada a
    quien haga trampa desde la consola; solo se engañaría a sí mismo.
  - Solo se cuenta lo comprobado en la situación que puso el profe y después
    de «Empezar»; en el reloj libre, nada (`alComprobar` de `montar`).
  - Si la misma situación se puso dos veces, el cuadro suma los intentos de
    los dos envíos: falló 2 en el primero y salió al 1.º del segundo es «en el
    intento 3».
  - Lo revisa `verificar-reloj-situaciones-profe.js`, con un doble de Supabase
    que filtra en el resolver: lo que manda el profe, que el alumno anote con
    el envío y la situación de la clase (y el profe y quien observa no), y el
    cuadro, con los nombres por `textContent`.
- **Jugada ilegal: el asesor ajusta el reloj como árbitro** (tarjeta de abajo,
  `RelojPractica.ILEGALES`). Seis situaciones:
  - primera ilegal en clásica: +2 min al rival (art. 7.5.5);
  - primera ilegal en rápida: +1 min (Anexo A.4.2);
  - en relámpago, presionar sin mover: cuenta como ilegal (art. 7.5.3) y da
    +1 min;
  - enrocar con dos manos: cuenta como ilegal (art. 7.5.4);
  - por períodos, quitarle la ilegal al contador de jugadas;
  - la segunda ilegal: no se suma tiempo, la partida termina.
  Y seis más, **dos por ritmo**, donde el árbitro resuelve y ajusta el reloj
  (la tarjeta se llama ahora «Situaciones de árbitro»):
  - clásica: reclamo de tablas equivocado, +2 min al rival de quien reclamó
    (art. 9.5.3); reloj programado 90 + 0 en vez de 90 + 30, +10 min a cada
    uno por las 20 jugadas sin incremento (art. 6.10.2);
  - rápida: 10 + 2, el rey queda en jaque, +1 min; 15 + 10, la ilegal se
    reclama después de haber jugado: ya no se corrige ni se suma nada
    (Anexo A.4.2);
  - relámpago: 5 + 0, enroque por una casilla atacada, +1 min; 3 + 2
    programado 3 + 0, +30 s a cada uno (art. 6.10.2).
  Las que no son una ilegal traen su `aviso` (lo que dice al empezar) y su
  `pista` (lo que contesta si los tiempos quedan mal), porque los mensajes de
  siempre dan por hecho que alguien hizo una ilegal y que el tiempo es para el
  rival. Van al final de la lista: las logradas se guardan por su posición.
  Cada una arranca con el reloj **corriendo** justo después de la ilegal y las
  blancas a la izquierda. El asesor lo detiene con ▶‖, entra a corrección con ✓
  y presiona «Comprobar».
  - **Contra qué se compara:** con lo que marcaba el reloj al detenerlo (se
    vuelve a tomar en cada pausa hasta que se corrige) y con lo que dejó la
    corrección. Así no importa que después lo reanude y siga corriendo.
  - **El tiempo de quien hizo la ilegal no se toca.**
  - **El contador de jugadas solo se exige donde importa** (por períodos). En
    las demás, cambiarlo está mal.
  - **Cada error tiene su propio aviso:** no lo detuvo, no sumó nada, le sumó
    al infractor, sumó lo de clásica en una rápida, o sumó en la segunda
    ilegal.
  - Las logradas se guardan en el aparato (`<clave>:ilegal`). Lo revisa
    `verificar-reloj-practica.js`, que monta el reloj solo, lo maneja con sus
    botones y comprueba que cada error se rechace con su aviso.

#### El reloj de práctica, fuera de la clase

Pedido del dueño (23/11/2026): que los asesores tengan en su cuenta la práctica
con los relojes «como ficha», para practicar cuando quieran y no solo cuando
el profe pone el reloj en la clase.

- **La página es `reloj-practica.html`** (de la Academia: pide sesión, con su
  lugar en la cabecera y en las migas, colgando de `clases.html`), y su código,
  `js/reloj-practica.js`. **No hay una segunda copia del reloj**: carga
  `js/clase-reloj.js` entero y llama a `RelojPractica.montar()`, el mismo
  reloj de la clase con la guía, los escenarios, los retos y las situaciones
  de jugada ilegal. La parte de abajo de `clase-reloj.js` (la de la clase) no
  hace nada fuera de `sesion.html`: espera las cajas del profe, que acá no
  están.
- **Arranca con 10 min + 2 s**, el ritmo mínimo de las etapas Regional e
  Interregional de los JDE, y desde ahí se configura cualquier otro con los
  botones o los escenarios.
- **Nada va a la base**: los retos cumplidos se guardan en el aparato, aparte
  de los de cada clase (`reloj_practica_v1:<cuenta>`). Las situaciones que
  pone el profe en la clase siguen anotando sus intentos allá
  (`reloj_situacion_intento`); acá no hay `alComprobar`.
- **La ficha** está en el panel de los asesores (`clases.html`, panel de
  taller): «Para practicar» (`#practicas-taller`), debajo del calendario y de
  las horas del taller, con dos tarjetas: el reloj y el torneo de práctica de
  la Sesión 6 en Pareo Integral (`pareo.html#practica=regional-alajuela-c-abierto`,
  que nunca se publica). La destapa `pintarPanelTaller()`, con la misma
  respuesta de `mi_panel_taller()` que el calendario: sin panel de taller, o
  si la base no contesta, no se ve.

Lo prueban `verificar-reloj-practica-pagina.js` (la página carga el reloj de
la clase y no uno propio, arranca con 10 + 2 —leído en la pantalla escrita y
en la fórmula de 60 jugadas, porque los números se dibujan en 7 segmentos—, la
palanca lo pone en marcha, cabe en el celular y sin sesión manda a iniciar
sesión y vuelve) y `verificar-panel-taller.js` (la ficha con sus dos enlaces
para la asesora; ni para un alumno sin taller ni si la base no contesta).
Arrancándolo con 10 + 5, salta.

#### El diagnóstico del curso, junto al reloj

Pedido del dueño (24/11/2026): un diagnóstico para los asesores que les salga
junto a la práctica del reloj, con preguntas básicas de lo que se vio en el
curso, unas cinco de cada clase.

- **La página es `diagnostico-asesores.html`** (de la Academia, colgando de
  `clases.html` en las migas) y su código, `js/diagnostico-asesores.js`. La
  tarjeta «Diagnóstico del curso» va en «Para practicar»
  (`#practicas-taller`), entre el reloj y el torneo de práctica: la destapa
  el mismo `pintarPanelTaller()`.
- **Treinta preguntas de opción, cinco de cada una de las seis clases
  virtuales**, todas a la vista y agrupadas por clase. Son básicas a
  propósito (pieza tocada, jugada ilegal, ritmos, suizo, reloj, casos, lista
  de cotejo), con la respuesta que da el curso y el artículo de las Leyes
  cuando lo hay; las que tientan son las confusiones de siempre (la N del
  inglés por el caballo, la demora por el incremento, las 15 partidas por las
  5 rondas, el Sonneborn-Berger por el Buchholz). Ninguna lleva posición.
- **La buena se escribe primero** en el banco y `lugarDe(i)` le da su lugar:
  en cada grupo de cuatro preguntas seguidas cae una vez en A, B, C y D, en un
  orden que cambia. Al azar, una letra salía 11 veces de 30 y se aprendía «es
  la C».
- **Al final, «Ver mi resultado»**: cuántas de 30 y cuántas de cada clase,
  con la nota escrita («Dominada», «Bien», «Para repasar», «Para estudiar de
  nuevo»), y en cada pregunta lo que eligió, cuál era y por qué. Las
  respuestas quedan bloqueadas; «Hacerlo de nuevo» empieza de cero. Si faltan
  preguntas lo dice un aviso de la página (`Avisos.confirmar`) y las que no
  contestó cuentan como no acertadas.
- **El profe ve el resultado de cada asesor** (pedido del dueño el mismo
  24/11, al día siguiente de estrenarlo solo en el aparato). La página lo
  corrige al instante para mostrarlo y manda lo que eligió en cada pregunta
  (0 = A … 3 = D, null la que no contestó, en el orden de la prueba) a
  `diagnostico_asesores_enviar(versión, respuestas)`, que **lo vuelve a
  corregir en la base** y guarda el intento en `diagnostico_asesores`. La
  nota que vale es la de la base: nadie se pone un 30 desde la consola. Cada
  intento queda como acta (lo que eligió y la nota de ese día).
- **La clave no está copiada en la base**: el lugar de la buena es la fórmula
  de `lugarDe()`, `(i*3 + i/4) % 4`, y la función usa la misma (en la base
  `i / 4` es división entera). El verificador lee la migración y compara las
  dos en las 30 preguntas. **Si la prueba cambia de forma** (otra cantidad de
  preguntas o de clases, otra fórmula), sube `VERSION` en la página y la
  función rechaza la versión vieja hasta que una migración le enseñe la nueva.
  Cambiar el TEXTO de una pregunta o de una opción no toca la base.
- **Quién lo lee**: la persona, quien administra y sus profes
  (`interno.alumnos_de()`, como conjunto). Sin política de escritura: entra
  solo por la función, que exige sesión y pone un tope de 50 intentos por día.
  No reparte permisos ni dinero, así que no lleva auditoría.
- **En la ficha Asesores de `admin.html`**, la última columna, «Diag.»: los
  aciertos de la última vez (de 30), la fecha, cuántas veces lo hizo y
  «Repasar C3, C5» con las clases donde acertó 3 o menos de 5 (escrito, no
  solo en color); quien no lo hizo, «—» y «No lo ha hecho» para el lector de
  pantalla. Arriba, cuántos lo hicieron, el promedio del grupo y las dos
  clases donde más falla: lo que conviene repasar en la próxima sesión.
- **Si no se puede guardar**, el resultado se ve igual y abajo dice «✗ No se
  pudo guardar el resultado para tu profe (…)». El último resultado se lee de
  la base (sirve en otra computadora o en el celular) y, si no se puede, de la
  copia del aparato (`diagnostico_asesores_v1:<cuenta>`); siempre filtrado
  por la propia cuenta, porque a quien administra la RLS le deja ver todos.
- Las marcas «✓ / ✗» llevan la palabra escrita; su contraste se midió contra
  el fondo de la tarjeta: más de 7:1 en claro y en oscuro.

Lo prueba `verificar-diagnostico-asesores.js`: el banco (seis clases de cinco,
cuatro opciones distintas, la buena una vez, su porqué), la buena pareja entre
las cuatro letras y nunca tres veces seguida (dejándola siempre en la A,
salta), la corrección, y en el navegador las 30 preguntas, el teclado, el
aviso si faltan, el resultado por clase y de cada pregunta, el último
resultado al volver (leído de la base, con el aparato vacío), «Hacerlo de
nuevo», el celular y sin sesión; y lo de la base: que la fórmula de la
migración dé la misma buena que `lugarDe` (con la fórmula rota, o la versión
de la página distinta de la de la base, salta), lo que se manda a la función
y el aviso si no se puede guardar. La tarjeta, `verificar-panel-taller.js`;
la columna «Diag.» de la ficha Asesores, `verificar-admin.js`. La migración
es `20261124160312_diagnostico_asesores.sql`; se probó impersonando cuentas
en SQL: 30, 7 y 0 aciertos según lo que se manda, sus profes lo ven y una
cuenta sin relación no ve nada.

### La participación pareja

Arriba de las pestañas del profe, y solo para él (nunca lo ve la clase):
«🙋 Llevan un rato sin contestar», con quién no contestó 3 o más de las
últimas 4 preguntas (`Callados.calcular`).

- **Qué preguntas cuentan:**
  - solo las de todos (una dirigida a otro no cuenta);
  - solo las que se hicieron mientras el alumno estaba: a quien acaba de
    entrar no se le cuenta lo de antes. Desde cuándo está lo anota la página
    del profe al verlo llegar; el `online_at` de la presencia no sirve, porque
    cambia con cada anuncio.
- **«🎯 Darle el turno»** usa el turno de siempre (`darTurno`), con un origen
  nuevo, `'profe'` (migración `clase_elegidos_origen_profe`). Sin él, ese
  turno habría quedado en el registro como un sorteo que no fue. Al alumno se
  le dice «Tu profe te eligió», sin mencionar que no contestaba.
- Se vuelve a contar cuando cambia la presencia o una pregunta, juntando las
  llamadas seguidas en una sola consulta.

### Lo que le costó a cada alumno

En su informe (`informes.html?alumno=`), «🧩 Lo que le costó a Ana»: las
preguntas de clase de los últimos 30 días que contestó mal, qué jugó y cuál
era la buena (en notación española), con su posición y cuántas falló de
cuántas contestó. «Armar un plan de repaso para Ana» usa el mismo armado que
la tarjeta de la clase (`LoQueCosto.armarPlan`), y cada renglón dice qué jugó.

- **La base:** `preguntas_que_le_costaron(p_alumno, p_dias)`, `SECURITY
  INVOKER`, con la misma regla de fallo que el repaso personal. Comprobado
  impersonando:
  - su profe ve sus preguntas falladas;
  - un compañero y otro profe no ven ninguna;
  - el propio alumno tampoco, porque su RLS no le da las preguntas de las
    clases cerradas por esa vía. Por eso la sección es solo del informe que
    mira el profe.
- **Mirando a otra persona («Ver como») se ve**, pero no se ofrece armar el
  plan: quedaría a nombre de quien mira.

### «Ver como alumno»

«👁️ Como alumno», junto a «Proyector», abre `sesion.html?como=alumno`. Es la
clase del profe tal como la ve un alumno (la pregunta, el calentamiento, el
podio con «Tú: …», los equipos…), para revisar antes de mostrar algo, sin
otra cuenta. Una barra arriba lo dice siempre y da la salida.

- **Nada se manda desde ahí**, y se corta en el cliente de Supabase mismo, no
  en cada botón. En esa ventana:
  - `insert`, `upsert`, `update` y `delete` no hacen nada;
  - de las funciones de la base, solo corren las de lectura
    (`RPC_DE_LECTURA`).
  - Así, contestar una pregunta no deja respuesta, ni la «en curso».
- **La asistencia y el tiempo en clase (`class_presence_log`) ni se
  intentan.** Al principio se intentaban y, como la escritura devolvía vacío,
  la página se caía antes de mostrarse: lo encontró la prueba.
- **La presencia entra con otra clave y con el rol `vista-previa`**:
  - no cuenta como alumno: ni asistencia, ni turno, ni aviso de quién no
    contesta;
  - con la misma clave, su anuncio se habría mezclado con el de la ventana del
    profe.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-ronda
lo-que-costo`.** Está probado que fallan de verdad:
- **ronda rápida:**
  - sin aceptar un mate que no es el guardado, o sin calificar;
  - con el podio sin título;
- **aviso de quién no contesta:**
  - contándole lo de antes a quien entró tarde;
  - contando las dirigidas a otro;
  - dando el turno como un sorteo;
- **«Ver como alumno»:**
  - con la vista de alumno que manda algo;
  - o que entra a la presencia como alumno;
- **lo que le costó a un alumno:**
  - con el plan ofrecido mirando a otra persona;
  - con las jugadas en inglés.

### Entrar desde el celular con un código QR

En la clase presencial, «📱 Código para entrar», en la barra del proyector
(`sesion.html?proyector=1`), muestra arriba del tablero un código QR grande.
Al lado van la dirección escrita y cuántos alumnos ya entraron. El código
abre `sesion.html?profe=<id del profe>` en el celular; el alumno entra con su
cuenta de siempre y contesta ahí.

- **`?profe=` elige la clase, no da permiso.** `ClaseElegida.resolver` lo usa
  solo si ese profe está en `mis_clases()` del alumno, y la deja recordada. Si
  el id no es de sus profes, no hace nada; y lo que se ve lo decide igual la
  RLS. Lo del id en el código no es un dato que abra nada: sin la relación,
  la base no entrega su clase.
- **El parámetro se quita de la dirección** (`history.replaceState`). Si no,
  al cambiar de clase con el selector (que recarga) volvería a mandar él.
- **Quien no tenía sesión en ese celular pierde el `?profe=`.** La guardia de
  sesión manda a `login.html?next=` solo con la ruta, y `next` no acepta
  parámetros a propósito (una redirección abierta). No se tocó: después del
  login cae en `sesion.html`, y en un celular nuevo no hay clase recordada, así
  que entra a la que está abierta. Solo quedaría mal un alumno con dos profes
  con clase abierta a la vez, en un celular donde nunca entró.
- **El código va negro sobre blanco también en modo oscuro**, con su fondo
  y su margen de 4 módulos dentro del dibujo, no puestos por la caja. Invertido
  o sin margen, muchas cámaras no lo encuentran. La dirección escrita va sin el
  id: quien la teclea entra igual a la clase abierta.
- **La librería es `qrcode-generator`** (MIT, sin dependencias), en
  `js/vendor/qrcode.js` como las demás (ver `herramientas/lib/librerias-vendor.js`).
  `js/clase-qr.js` la pide recién al mostrar el código: solo la usa el
  proyector.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-qr`.** Lee
el código de una captura de la pantalla con `jsqr` (solo de desarrollo), en
modo claro y oscuro. Está probado que falla de verdad:
- con la dirección sin el profe;
- sin el margen o sin el fondo blanco del dibujo, o con la caja oscura;
- sin quitar el parámetro, o aceptando el id de cualquiera;
- sin contar a quien entra;
- cargando la librería siempre;
- con el botón sin `aria-expanded`.

### La clase vista por invitados sin cuenta

Para que alguien conozca la clase antes de tener usuario, el profe comparte un
enlace desde «👥 Alumnos conectados» → «🔗 Que vean la clase sin cuenta» (un desplegable
cerrado; antes vivía en la pestaña «➕ Invitar», que se quitó)
(`js/clase-invitados.js`). Quien lo abre (`ver-clase.html#t=<token>`) escribe
su nombre, acepta la privacidad y ve el tablero en pantalla completa,
siguiendo lo que mira el profe, **sin poder tocar nada**. La idea es que quiera
su cuenta: al terminar, la pantalla le ofrece la prueba gratis y los planes.

- **Lo que ve lo decide la base, no la pantalla.** El invitado no tiene
  `auth.uid()`: no puede leer `game_state` ni por la RLS ni por Realtime. Todo
  pasa por funciones `SECURITY DEFINER` que reciben el token del enlace y el
  secreto del invitado (se guarda solo su sha256), y **cada vez** vuelven a
  mirar que el enlace siga vigente, que la clase esté abierta
  (`clase_abierta_de`) y que el invitado no esté bloqueado:
  `clase_invitado_info` (de quién es la clase), `clase_invitado_entrar`,
  `clase_invitado_ver` y `clase_invitado_salio`. Las del profe
  (`clase_enlace_obtener`, `clase_enlace_apagar`, `clase_enlace_sacar`) solo
  con sesión, y la primera solo para `role = 'profesor'`: quien administra no
  da clase.
- **Solo sale el tablero**: la posición, las jugadas, la vista del profe, sus
  flechas y círculos, y si ocultó las piezas. Nada del chat ni de los alumnos,
  y de `vista` se quita `respuesta` (el nombre del alumno cuya respuesta se
  muestra): las academias son privadas.
- **Pregunta cada 2 s en vez de escuchar Realtime.** Sin sesión no hay RLS que
  lo deje escuchar, y un canal de broadcast lo seguiría escuchando un
  bloqueado desde la consola. Una llamada que vuelve a mirar el permiso cada
  vez es lo que hace cumplir el bloqueo.
- **Salirse de la pantalla, como en el examen**: `visibilitychange`, `blur` y
  salir de pantalla completa. La salida se anota **en el momento**, no al
  volver: así al profe le llega aunque el invitado cierre la pestaña. La
  primera vez, al volver, `Avisos.alerta` le dice que el profe ya lo sabe y que
  si vuelve a salir ya no va a ver el tablero; mientras la lee, el tablero no
  se ve. La segunda, la base lo bloquea (`bloqueado_at`) y
  `clase_invitado_ver` ya no le da el tablero. El `blur` y el
  `visibilitychange` de la misma salida cuentan una vez (en la página y en la
  base, con 3 s de margen). Recargar la página puede contar como salirse: la pestaña se oculta al descargarse.
- **Al profe le llega por Realtime** (`clase_espectadores`, filtrado por
  `owner_id`): quién entró, la primera salida («se le advirtió») y la segunda
  («ya no puede ver el tablero»), con la lista escrita al lado de cada nombre.
  `visto_at` cambia cada 20 s mientras mira (para decir «mirando» o «se fue»)
  y eso NO es un aviso: el aviso sale solo si subieron las `salidas`.
- **Volver a entrar con otro nombre no alcanza**: la IP de cada invitado queda
  en `interno.clase_espectadores_ip` (no la ve nadie, ni el profe) y un
  bloqueado cierra la entrada a esa IP en ese enlace. En la misma computadora
  lo recuerda además el navegador. Desde otra conexión sí se puede: sin cuenta
  no hay forma segura de saber quién es, y para eso está el profe, que ve la
  lista y puede **sacar** a cualquiera.
- **El freno**: entrar crea una fila sin cuenta, así que pasa por
  `interno.frenar_envio_publico('invitado', …)` (30 por IP y 150 por enlace en
  una hora), y hay un cupo de 40 mirando a la vez por enlace.
- **Un solo enlace vigente por profe** (índice único parcial). «Cambiar el
  enlace» y «Apagar el enlace» sacan a todos los invitados y borran sus filas.
  Además, `limpiar-invitados-de-clase` (pg_cron, diario) borra los de hace más
  de dos días, que es lo que promete la política de privacidad.
- **El token va en el `#`, no en `?`**: no viaja al servidor ni queda en
  registros ni en el Referer.
- **En la pantalla de la clase no hay ningún enlace, ni el pie**: tocarlo
  sería salirse. La pantalla completa se pide dentro del clic de «Entrar»
  (después de esperar a la base el navegador ya no la deja); en el iPhone no
  existe y la clase se ve igual, ocupando la ventana. Los primeros 1,5 s
  después de entrar no cuentan como salida: entrar a pantalla completa mueve
  el foco.
- El formulario lleva su casilla de privacidad y manda la versión aceptada;
  la política dice qué se guarda de un invitado.

#### El invitado que no ve la pantalla

La página del invitado se sigue igual que la clase con lector de pantalla, y
además con la voz del navegador para quien no tiene lector:

- **Los dos botones van en la página misma** («🦯 Modo adaptado» con
  `aria-pressed`, y «Activar voz» de `BlindNotation.setupSpeechToggle`, con
  su nombre fijo «solo si no usas lector de pantalla»), en la entrada y en la
  barra de la clase: esta página no tiene el encabezado del sitio, que es
  donde vive el interruptor de siempre. Tocar uno repinta su gemelo.
- **El recuadro es el de la clase** (`ClaseAdaptada.montar` en `#vc-cmd`):
  «posición», «caballos», «qué hay en e4», «ir a e4». Una jugada escrita dice
  que solo se mira y que para jugar hace falta la cuenta, y no cambia nada.
- **Todos los avisos van a UNA región viva, `#vc-voz`**, fuera del recuadro
  (que con el modo apagado va con `display: none` y no habla), y la voz dice
  lo mismo (`anunciar()`): la bienvenida, si la clase está abierta o cuándo
  abre, cada jugada, lo que muestra el profe (`ClaseAdaptada.describirVista`,
  la misma frase que oye un alumno), las piezas ocultas, **las flechas y
  círculos nuevos del profe** («Tu profe marcó una flecha de bella 1 a cesar
  3»), la advertencia al salirse y la pantalla final. Para eso `ClaseAdaptada`
  aceptó `cfg.anunciar`: sin él, sus avisos seguían yendo a su propia región y
  se oían dos veces o ninguna.
- **Lo que llega junto se dice junto**: `anunciar()` junta lo de 80 ms en un
  solo texto. Dos cambios seguidos de la misma región se pisan, y la voz
  (`speechSynthesis.cancel()`) cortaba el primero a la mitad. Por lo mismo la
  bienvenida espera al primer estado del tablero y sale con él.
- `#vc-estado` quedó escrito pero mudo: si hablara, cada aviso se oiría dos
  veces.
- **El foco**: al entrar, al recuadro (con el modo) o al título de la clase;
  al quedar fuera, al título de la pantalla final, porque el tablero donde
  estaba se fue. La voz dice también ese título, que el lector lee solo.
- **En Modo Adaptado, salir de pantalla completa no cuenta como salirse.** Con
  lector de pantalla la tecla Esc es de todos los días (NVDA la usa para salir
  del modo foco) y sacaría de la clase a quien no hizo nada. Irse a otra
  pestaña u otra aplicación cuenta igual. La entrada lo dice.
- La voz no lee los emojis (`ClaseAdaptada.hablar` los quita): diría
  «warning sign».
- **Con la voz del encabezado** (`js/voz-pagina.js`, que lee las regiones
  vivas de toda página con encabezado): esta página no tiene encabezado, así
  que no la carga y dice sus avisos con `anunciar()`. En `sesion.html` sí está,
  y lee la región del recuadro, así que lo que `ClaseAdaptada` además dice
  directo se oiría dos veces; no pasa porque `BlindNotation.speak` descarta el
  mismo texto repetido en 2 s. `verificar-clase-voz.js` comprueba que la
  respuesta del recuadro se oiga una sola vez (falla sin ese descarte).
- `numerarJugadas` y `describirVista` se mudaron de `sesion.js` a
  `js/clase-adaptada.js`, sin cambiar lo que dicen: las usan las dos páginas.

#### El profe le enciende el modo adaptado

Una persona ciega que entra con el enlace no siempre encuentra el botón del
Modo Adaptado. Ahora lo puede encender el profe, de dos maneras:

- **El enlace ya abre en modo adaptado**: la casilla «Que abra con el modo
  adaptado» le suma `&adaptado=1` al enlace, y la página lo enciende antes de
  pedir el nombre (y lo dice: «Tu profe te mandó este enlace con el modo
  adaptado»). No va a la base: es parte del enlace que se copia.
- **El enlace ya abre con la voz encendida**: la casilla «Que abra con la voz
  encendida» le suma `&voz=1`, para quien ve poco y no usa lector de pantalla.
  La página enciende la voz del navegador (la misma preferencia de todo el
  sitio) y lo deja escrito en `#vc-voz`. **Ningún navegador deja hablar a una
  página antes del primer toque o tecla**: lo que se diga antes se pierde sin
  error. Por eso el aviso se dice con el primer toque (`pointerup`, que es
  cuando el celular da el permiso, no `pointerdown`), salvo que ese toque sea
  el mismo botón de la voz. Se puede combinar con `&adaptado=1`, y los dos
  avisos salen juntos. La prueba lleva su propia cuenta del permiso: el
  navegador de prueba ya arranca con `navigator.userActivation` dado.
- **Desde la lista, en plena clase**: cada invitado lleva su botón «🦯
  Adaptado» (`aria-pressed`, con el nombre del invitado en su etiqueta), y la
  lista dice escrito quién lo tiene puesto. `clase_enlace_adaptado()` lo
  cambia en `clase_espectadores.adaptado`, solo a los invitados de ese profe
  (otro profe no puede, comprobado impersonando roles); `clase_invitado_ver()`
  lo devuelve y la página del invitado lo aplica: con el foco en el recuadro y
  «Tu profe te activó el modo adaptado» en la región viva y en la voz.
- **Lo que la persona cambia ella misma también llega a la lista**
  (`clase_invitado_modo()`, con su secreto), y al entrar se manda el modo que
  ya traía.
- **Solo se aplica el CAMBIO, y lo propio espera su confirmación.** Si la
  página copiara lo de la base en cada vuelta, lo que la persona apaga a mano
  se le volvería a encender. Y hay una carrera: una consulta que ya iba en
  camino trae el valor VIEJO, que parecería un cambio del profe. Por eso lo
  que la persona manda queda «por confirmar» y lo que traiga la base se
  ignora hasta que devuelva ese mismo valor (o pasen 10 s). Con esto, si el
  profe lo cambia en esos mismos segundos, su cambio se aplica recién al
  confirmarse: puede tardar hasta 10 s, y es un caso raro.
- El botón encendido lleva también su variante oscura
  (`dark:aria-pressed:…`): sin ella, en modo oscuro se veía igual que apagado.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-invitados
envios-publicos`.** El primero comprueba, con un doble de las cuatro funciones,
que sin la casilla no se entra, que el tablero muestra la posición y sigue la
vista del profe, que no hay enlaces en la clase, que tocar d7 y d6 no mueve,
que la primera salida se anota una vez y advierte, que la segunda saca y deja
de pedir el tablero, que al recargar sigue fuera, y del lado del profe los
avisos, la lista y el enlace nuevo; a la alumna no se le pinta nada. Y sin ver
la pantalla (con la voz interceptada para leer QUÉ diría): los dos botones,
cada aviso en `#vc-voz` y en la voz, el recuadro que pregunta y no mueve, el
foco, y que Esc no saque de la clase. Y el modo que pone el profe: el enlace
con `&adaptado=1`, el botón de la lista, que se aplique el cambio sin pisar lo
que la persona elige (falla sin esperar la confirmación, con la base que guarda
tarde). Está probado que falla con el tablero
movible, sin el freno de la salida doble, sin `cfg.anunciar`, contando la
salida de pantalla completa en Modo Adaptado y leyendo los emojis.
El segundo, que `clase_invitado_entrar` pase por el freno.

### El modo sencillo de la clase en vivo

Aun ordenada, la pantalla del profesor tiene catorce controles delante, y la
primera clase se da con los alumnos mirando. El modo sencillo deja a la vista lo
que hace falta para darla y guarda el resto a un clic.

- **Qué se ve en modo sencillo**: el grupo «El tablero — lo ve toda la clase»
  (debajo del tablero), el motor de análisis, los alumnos conectados y la
  pestaña «Mi plan». **Qué se guarda**: la tarjeta «Tu material» (Curso,
  Archivos, PDF, Armar posición) y las pestañas Táctica, Habilidades,
  Preguntar y Practicar. Una nota encima lo dice con esas palabras, y el
  botón «🧰 Ver todas las herramientas» las devuelve.
- **Arranca así solo quien lleva menos de tres clases**
  (`CLASES_PARA_TODAS_LAS_HERRAMIENTAS`). A quien ya da clases no se le mueve
  nada de lugar. Son tres y no «ninguna» porque la clase se registra al empezar
  (`abrirClaseSiHaceFalta`): con «ninguna», recargar a mitad de la primera
  clase le cambiaría la pantalla en plena clase. Las clases se cuentan en la
  base con `{ count: "exact", head: true }`. Si no se puede saber, se muestran
  todas las herramientas.
- **Lo que uno elige con el botón manda**: se guarda en el aparato
  (`sesion_modo_sencillo_v1`, como la pestaña abierta) y desde ahí gana a la
  cuenta de clases, en los dos sentidos.
- Si la pestaña abierta se esconde (se vuelve al modo sencillo con Táctica
  delante), se abre «Mi plan», que es la primera. Una pestaña escondida con su
  panel abierto sería un panel al que no se puede volver.
- **El botón va FUERA de los grupos**, en su propia fila: dentro de cada grupo
  solo viven sus botones, y `verificar-sesion-orden.js` no deja ni uno suelto.
  En modo sencillo se esconde la tarjeta entera de «Tu material» (es lo único
  que lleva), no solo sus botones: una tarjeta vacía no dice nada.
- Lo prueba `pruebaModoSencillo` en `verificar-sesion-orden.js`:
  - con una clase arranca sencillo (solo «Mi plan», y los alumnos a la vista); con tres, completo;
  - lo elegido en el aparato manda;
  - volver al sencillo con Táctica abierta abre «Mi plan»;
  - a la alumna no se le pinta nada.

  El doble compartido (`verificar-clase-registrada.js`) ahora sabe contar, y su
  `abrir()` entra por defecto con todas las herramientas (preferencia `"0"`),
  para que las pruebas de siempre encuentren cada botón.

### Las herramientas en grande

En la columna de 320 px, con letra de 11-12 px, a veces cuesta encontrar lo que
se busca. «🔎 En grande» (antes «Herramientas en grande»; en la fila del modo sencillo, fuera de la
barra) vuelve esa columna una ventana por encima del tablero, con todo más
grande; «✕ Volver al tablero» o Esc la cierran.

- **Es la MISMA columna, no una copia**: el `<aside id="herramientas-profe">`
  recibe la clase `herramientas-en-grande` (fija, encima de todo) y se le
  quita al cerrar. No se mueve ni se clona ningún nodo, así que cada botón
  sigue con sus eventos y lo que se cambia adentro (la pestaña abierta, lo
  escrito en Preguntar) sigue igual al volver. Una copia serían dos juegos de
  botones que se irían separando.
- **Se agranda con `zoom`** (1,15 en el celular, 1,3 en la tablet, 1,45 en la
  computadora), porque los `text-xs` y los px de Tailwind no crecen con el
  `font-size` del contenedor. Se mide: los botones de la barra salen al menos
  1,3 veces más altos.
- **El fondo es transparente pero oscurecido**: cada tarjeta lleva el suyo y
  entre ellas se ve el tablero apagado (azul de la marca al 55 %; en modo
  oscuro, negro al 60 %, porque el azul no se distinguía de las tarjetas). Se
  probó del todo transparente y las pestañas quedaban encima de las piezas,
  difíciles de leer, que es justo lo que la ventana vino a arreglar. La barra
  de arriba es una tarjeta fija y la nota del modo sencillo lleva su propio
  fondo.
- **Encima del encabezado (z-55) y debajo de lo que sí tiene que verse**: la
  pregunta al alumno (z-60), los avisos (z-70 y la capa superior de
  `<dialog>`).
- **Es un diálogo de verdad**: `role="dialog"` con `aria-modal`, el foco entra
  al título, lo de atrás queda `inert` (cada hermano del camino de la columna
  hasta `<body>`, y solo lo que no estaba inerte ya) y al cerrar el foco
  vuelve al botón que la abrió.
- **Lo que pasa fuera de la ventana la cierra**, para que se vea: un botón de
  «Tu material» (abre su panel al lado del tablero) y cualquier panel o diálogo que aparezca en la columna del
  tablero mientras está abierta (el panel del curso, mirar la práctica de un
  alumno…). Si no, quedaría tapado por la ventana e inerte. Cambiar de pestaña
  adentro no la cierra.

**Al tocar esto, correr `node herramientas/verificar-todo.js
herramientas-grandes`.** Está probado que falla de verdad: sin el zoom, sin que
la barra la cierre, y sin dejar inerte lo de atrás.

### Buscar una herramienta sin salir de la clase

La clase tiene decenas de herramientas: cinco pestañas, cajas plegadas dentro de
Preguntar, la barra del tablero, «Tu material» y la lista de alumnos. Quien
busca «la ronda rápida» con la clase mirando no tiene tiempo de abrir pestaña
por pestaña. Arriba de la columna del profe va **«¿Qué quieres hacer?»**
(`js/clase-buscar.js`, `#buscar-herramienta`): se escribe y te lleva.

- **Lleva, no aprieta.** Abre la pestaña (con su propio botón, así sesion.js
  hace lo de siempre: cargar Táctica, recordar la pestaña), despliega cada
  `<details>` del camino y deja el foco en el botón. Muchas herramientas le
  mandan algo a toda la clase —una pregunta, un calentamiento, reiniciar el
  tablero—: un Enter apurado en el buscador no puede mandarlas. Usarla es el
  Enter siguiente, del profe.
- **El catálogo se escribe a mano** (`HERRAMIENTAS`), con las palabras con que
  se pide cada una. Como las claves del buscador del panel, cada palabra tiene
  que ser cierta. `verificar-clase-buscar.js` pide que cada destino exista en
  `sesion.html`: un `id` renombrado no puede dejar una entrada que lleve a nada.
- **Solo ofrece lo que se puede alcanzar ahora**: el elemento existe y lo único
  que lo esconde es algo que el buscador sabe abrir (una pestaña, una caja
  plegada, «Tu material» en modo sencillo). Lo que esconde el código de cada
  herramienta no se toca: con la clase abierta, «Abrir la clase» no sale.
- **En modo sencillo**, pedir algo de una pestaña avanzada o de «Tu material»
  aprieta «Ver todas las herramientas»: buscarla es pedir verla. Queda
  recordado, como si se hubiera apretado a mano.
- Con «En grande» abierto y un destino fuera de la columna (la barra del
  tablero), la ventana se cierra primero: lo de afuera está inerte.
- **Ctrl + K (⌘ + K) trae este buscador**, no el del panel: en `sesion.html`
  el atajo que cambia de página no va, porque salir tiene que cerrar antes la
  asistencia. Sin «/»: en la clase se escribe en el chat, en los comentarios y
  en el cuadro de comandos.
- Accesible como combobox: `role="combobox"` con su `listbox`, flechas,
  `aria-activedescendant`, Enter y Escape. El resultado se anuncia en un
  `role="status"` cuando se deja de escribir (350 ms), no a cada tecla. La
  herramienta elegida queda 2,5 s con un aro del color de acento
  (`.buscar-resaltado` en `css/styles.css`, sin animación).
- No se monta en el proyector ni en el control remoto, y a la alumna no se le
  pinta.
- Lo prueba `verificar-clase-buscar.js`: llevar a la ronda (pestaña, caja y
  foco), que «¿qué jugarías?» no se mande, flechas y Escape, lo que no está no
  se ofrece, Ctrl + K sin salir, el modo sencillo y la alumna. Haciendo que
  apriete el botón al llegar, salta.

### El riel de la clase en vivo (en prueba)

Lo pidió el dueño el 24/11/2026: «tenemos demasiadas herramientas… siento que
todo está desordenado y a veces es hasta muy difícil encontrar cada una», y
la llamada «abarca demasiado espacio, es muy invasiva». Con la llamada
abierta, su caja medía 975 px de alto (más del doble que el tablero) y las
herramientas vivían en seis lugares: cinco pestañas, cajas plegadas, «Tu
material», la barra del tablero, la tarjeta de alumnos y la llamada. Se le
mostraron tres maquetas (riel lateral, barra inferior como Meet, momentos de
la clase) y eligió la A, **solo para la cuenta «Profe Oscar», para probar
primero**.

- **Solo las cuentas de `vistas_en_prueba` con «clase_riel»** (migración
  `20261124034830`; hoy solo la cuenta «Profe Oscar»). Sin la fila,
  `js/clase-riel.js` no toca la página: a nadie más le cambia nada. Se saca a
  alguien de la prueba borrando su fila.
- **Nueve categorías en el orden de la clase**: Plan, Material, Táctica,
  Entrenar, Preguntar, Practicar, Alumnos, Aperturas y Llamada. Una sola
  abierta a la vez; tocar la abierta la cierra y el tablero queda solo. En un
  monitor ancho (1440 × 801 o más) el riel va vertical en una cuarta columna,
  pegado al panel; debajo de eso, en dos filas arriba de la columna.
- **No se mueve ningún nodo.** Todo es CSS sobre `<html class="clase-riel"
  data-riel="…">`: lo que no es de la categoría abierta no se pinta. Las
  pestañas de siempre siguen por debajo (escondida su barra): el riel aprieta
  el botón de la pestaña, así `sesion.js` hace lo de siempre (cargar Táctica,
  recordarla, pintar los entrenamientos). Si el código abre otra pestaña por
  su cuenta, el riel la sigue. Quitar la clase devuelve la pantalla de
  siempre sin recargar: es lo que hace «↩︎ Vista de siempre», y «🧭 Probar el
  riel» la vuelve a poner (se recuerda en el aparato).
- **Lo que no está en el mapa se ve siempre**, como en el panel jornada: una
  tarjeta nueva de la columna nunca queda escondida por olvido. La lista de
  alumnos (con «Piden la palabra») se ve siempre; elegir al azar, puntos,
  equipos, invitados, bromas y stickers son «Alumnos».
- **El motor se ve siempre**, con cualquier categoría abierta y también con
  todas cerradas. Al principio iba en «Análisis» con las aperturas de
  maestros, como en la maqueta; probándolo, el dueño pidió el 25/11/2026 «que
  el motor siempre se vea, no solo en Análisis», que es lo que la clase en
  vivo ya decía de él («se consulta todo el tiempo mientras se enseña»). La
  categoría quedó con las aperturas y pasó a llamarse «Aperturas».
- **La llamada, achicada**: fuera de la llamada no queda nada debajo del
  tablero (lo pidió el dueño el 25/11/2026, ya probándolo: «si la llamada no
  está abierta en el botón de la izquierda, que no salga nada abajo del
  tablero»). La caja sale con «🎧 Llamada» del riel, que trae «Abrir la
  llamada a la clase», o cuando el profe ya está dentro; dentro, micrófono, quién puede hablar, siguiente mano
  y terminar (unos 300 px). «⚙️ Más opciones de la llamada» abre la categoría
  «Llamada» con todo lo demás (grupos, ronda, tiempo de cada turno, sí o no,
  dictar, marcar, ajustes, quién está), y «▴ Achicar la llamada» la cierra.
  `#llamada-estado`, la región viva, nunca se esconde.
- **Los tableros de los alumnos, a todo el ancho.** Durante la práctica,
  dentro de la columna del tablero cabían dos miniaturas por fila y los lados
  quedaban vacíos (lo pidió el dueño el 25/11/2026: «no me gusta así,
  aprovechar más a lo largo»). Con el riel, `#practice-boards-section` sube
  arriba del tablero, a todo el ancho de la página (seis por fila en 1920):
  mientras practican, lo que el profe mira son sus partidas. Es el único nodo
  que el riel mueve, y «Vista de siempre» lo devuelve a su lugar (un
  comentario marcador). Las tarjetas siguen en 190 px (ver «Las miniaturas
  de la práctica»).
- **El modo sencillo se apaga** con el riel: cada cosa ya tiene su categoría.
- **El buscador sigue llevando a todo**: `alcanzable()` le pregunta a
  `ClaseRiel.esconde()` si algo está detrás de una categoría, y `ir()` llama
  a `ClaseRiel.mostrar()` antes de dejar el foco.
- **El CSS esconde y `grupoDe()` contesta**: las dos listas tienen que decir
  lo mismo. `verificar-clase-riel.js` compara lo que se ve con el riel
  apagado y con todo cerrado: algo escondido sin categoría, o una categoría
  que el CSS no esconde, salta. También prueba que sin la fila no cambie
  nada, abrir y cerrar categorías, la llamada achicada, el buscador abriendo
  la categoría, «Vista de siempre» y que a la alumna no se le pinte. Rompiendo
  la regla del motor o la consulta de la fila, salta.

### La sesión en vivo se abre cuando el profesor la abre

El alumno entraba al tablero a cualquier hora. Veía la posición que hubiera
quedado de la clase anterior y **no tenía forma de saber si había clase o no**:
el tablero se ve exactamente igual un martes a las tres que un domingo. Y como
la clase se abría SOLA al conectarse él, asomarse un domingo le dejaba al
profesor una clase abierta en el registro —con su fecha y su hora— que además
crecía sola hasta que alguien la cerrara.

Ahora la clase existe porque el profesor la abrió, y hasta entonces la sesión
en vivo está cerrada para el alumno. Con eso «hay clase» pasa a significar algo.

- **El candado lo hace cumplir la base, no la pantalla.** `game_state_select` y
  `variant_nodes_select` le entregan la fila al alumno solo con
  `es_mi_profesor(owner_id) and clase_abierta_de(owner_id)` — la misma función
  que ya acotaba el enlace de la videollamada, aplicada a lo que de verdad ES
  la clase. Sin eso, bloquear la pantalla sería dibujar un candado que se salta
  desde la consola. Comprobado impersonando roles en SQL, cinco casos: sin
  clase el alumno recibe **0 filas** de las dos tablas, con clase abierta las
  recibe, la profesora ve SU tablero siempre —entra antes de abrir la clase, y
  un candado ahí le cerraría la puerta por la que tiene que entrar primero— y
  otro profesor sigue sin verlo.
- **La presencia dejó de abrir clases, y con ella se fue `alumnosAlCerrar`.**
  Era el primer disparador —«hay alguien del otro lado»— y ya no puede
  dispararse: sin clase abierta el alumno no llega a conectarse. Lo único que
  seguía alcanzándolo era el rastro de la clase recién cerrada, que es
  justamente lo que aquella variable existía para atajar. Quedan las **dos
  puertas deliberadas del profesor**: mandar una posición
  (`aplicarPosicionEnClase()`) y el botón «Abrir la clase».
  Las dos, desde que cada clase tiene su lista, primero preguntan quién entra
  (ver «A la clase entran solo los asignados»).
  - Eso **no deja clases sin registrar, al revés**: antes el registro dependía
    de que entrara alguien; ahora sin abrirla no hay clase que dar, así que
    queda garantizado por construcción.
  - La comprobación de «después de cerrar, ningún aviso de presencia la vuelve
    a abrir» **se queda** aunque hoy no haya con qué: el día que alguien vuelva
    a enganchar un disparador ahí, salta en la prueba y no al día siguiente con
    la clase de hoy sin registrar.
- **La franja del profesor dice la CONSECUENCIA, no el mecanismo**: «⚪ La clase
  todavía no está abierta: tus alumnos no pueden entrar y no se está
  registrando nada». Un «todavía no hay clase abierta» a secas no le dice a un
  entrenador nuevo que la clase que está por dar no la va a ver nadie.
- **Al alumno se le dice quién tiene que abrirla, y la página se abre sola.**
  `#sin-clase` reemplaza a `#app` con el nombre de su profe («Karina Rojas
  todavía no ha abierto la clase»), el selector de clase y la vuelta al panel.
  Un canal de Realtime **por profesor** —no solo por el que está mirando, que
  es el error fácil: la clase la puede abrir cualquiera de ellos— recarga en
  cuanto la suya abre, y si abre la de OTRO se lo dice en vez de dejarlo
  esperando a quien hoy no va a abrir.
  - **Recargar y no montar a mano** es la misma decisión que cambiar de clase:
    todo cuelga de `boardOwnerId` y montarlo en caliente dejaría la mitad de
    las suscripciones sin hacer.
- **En el panel, la tarjeta «Sesión en vivo» lleva el mismo candado que el
  botón de la videollamada que va a su lado**, y por la misma razón: sin clase
  abierta entrar solo le pintaría una pantalla vacía. Va bloqueada con la pinta
  de `VLL_APAGADO` —fondo gris y borde, no `opacity`, que sobre el blanco de la
  tarjeta deja la nota ilegible— y **sin `href`**: no promete ningún destino,
  pero se alcanza con Tab. Se destapa sola con el aviso de Realtime, sin
  recargar, **y lo dice en voz alta**: la región viva `#aviso-clase` anuncia
  «Karina Rojas abrió la clase: ya puedes entrar a la sesión en vivo» (y «La
  clase en vivo terminó» al cerrarse). Quien ve la pantalla nota el cambio;
  quien usa lector de pantalla no se enteraba hasta volver a pasar por ahí. Se
  anuncia solo el CAMBIO, nunca al cargar: ahí la tarjeta ya lo dice.
  - Se abre si **cualquiera** de sus profesores tiene clase, igual que el botón
    de la videollamada. Si el que entra no es el que está mirando,
    `sesion.html` se lo dice y le ofrece el selector: es un camino coherente,
    no una promesa rota.
  - La tarjeta vive dentro de un envoltorio `#sesion-wrap` con **`contents`**,
    para poder repintarla sola sin cerrar nada de lo que haya abierto debajo.
    `contents` la deja siendo la celda del grid: sin eso, el envoltorio se
    comería el `sm:items-start` y la tarjeta dejaría de estirarse.

**Al tocar esto, correr las dos**: `node herramientas/verificar-clase-registrada.js`
y `node herramientas/verificar-panel.js`. La primera comprueba que conectarse un
alumno **no abre ninguna clase** (ni uno ni dos), que el botón sí, y que la
alumna sin clase abierta **no monta la sesión**, ve el aviso de verdad (con
`checkVisibility()`, no la clase) con el nombre de quien tiene que abrirla, y no
le pide el tablero a la base. La segunda, que la tarjeta esté bloqueada sin
enlace, que **no quede ningún `a[href=sesion.html]` en la grilla** —un enlace
invisible pero presente sigue siendo una parada de tabulador— y que **se destape
sola** al abrirse la clase. Está probado que fallan de verdad: dejando entrar al
alumno saltan 3 comprobaciones en una, volviendo a poner el disparador de
presencia otras 3, y quitando el candado de la tarjeta 3 en la otra.

- **Los dobles tuvieron que aprender dos cosas, y las dos daban verde sobre una
  página rota.** `mis_clases()` devuelve la columna `profesor`, no
  `profesor_nombre` —con el nombre equivocado la pantalla de espera dice «Tu
  profe» y la prueba lo da por bueno— y `clase_abierta` sale de las MISMAS filas
  de `class_sessions` que sirve el doble, como la calcula la base: dejarla fija
  en `false` le cierra al alumno una clase que sí está abierta, y en `true` da
  por buena una página sin candado. Y `verificar-sesion-curso.js` necesitó
  `upsert()`: desde que hay clase abierta la alumna marca su asistencia sola, y
  sin ese método la página muere con un TypeError que la prueba cuenta como
  fallo suyo — era el doble el que estaba incompleto.

### A la clase entran solo los asignados

Con la clase abierta entraba **cualquier** alumno del profe. El de CENFO se
metía por error a la clase del grupo de SJ y quedaba con asistencia en una
clase que no era la suya; y en el informe, el «fue a 3 de N» usaba el total de
clases cerradas, así que **las clases de los otros grupos le contaban a todos
como faltas**. Nada de eso daba un error.

Ahora cada clase en vivo tiene su lista, `public.clase_asignados` (clase,
alumno), y solo entran los de la lista.

- **Lo hace cumplir la base.** `interno.me_toca_la_clase_de(profe)` («su clase
  está abierta y estoy en su lista») reemplazó a `clase_abierta_de()` en
  `game_state_select`, `variant_nodes_select` y `profesor_videollamada_select`:
  fuera de la lista, el tablero, las variantes y la sala de la videollamada dan
  0 filas. `clase_abierta_de()` sigue solo para los invitados, que entran con su
  enlace. Y dos restrictivas, `class_attendance_solo_asignados` y
  `class_presence_log_solo_asignados`, no dejan que un alumno se anote asistencia
  ni tiempo en una clase con lista en la que no está (la ficha presencial, donde
  el profe anota a otros, no se toca).
- **La lista se pide al abrir, siempre.** Una clase en vivo ya no se abre con un
  INSERT suelto: `class_sessions_insert` solo deja crear la ficha presencial, y
  la en vivo se abre con `abrir_clase_en_vivo(p_alumnos, p_titulo)`, que crea la
  clase **y** su lista en una llamada (partido en dos, entre una cosa y la otra
  la clase existiría vacía) y rechaza una lista vacía o con alguien que no es
  alumno de quien la abre. Las dos puertas de `sesion.html` —«Abrir la clase» y
  mandar una posición— muestran «¿Quién entra a esta clase?» y nadie entra hasta
  que el profe confirma. «Iniciar clase» del panel lleva a
  `sesion.html?abrir=1` con el selector abierto (y el título escrito).
  - Si cancela el selector, mandar otra posición **no se lo vuelve a poner
    encima** en cada jugada: queda el botón.
  - Si ya había una abierta (la otra pestaña), la función devuelve ESA sin
    cambiarle la lista.
- **La lista viene marcada**, porque pasar lista de doce es desmarcar a los dos
  que no son: con los del grupo o subgrupo de la clase de su **horario** que toca
  ahora (desde media hora antes) y, si no hay, con los de su **última clase**. Lo
  dice escrito («Vienen marcados los de tu horario de ahora: grupo SJ»), para que
  no se confirme sin mirar. Hay un botón por grupo («Grupo SJ (8)»), el selector
  de subgrupos, «Todos» y «Ninguno»; cada uno marca a esos y desmarca al resto,
  como en Tareas. El selector es `js/clase-asignados.js`, una sola copia.
- **La lista se cambia con la clase en curso**: «👥 Quién entra» (con su
  `aria-expanded`) abre la misma lista y guarda con
  `cambiar_asignados_de_la_clase()`, que la deja **exactamente como llega** (la
  regla de `set_teachers`). Al que agregan le llega el aviso y su pantalla de
  espera entra sola (escucha `clase_asignados` filtrado por su id, por eso la
  tabla va en Realtime con su `verificacion_en_dos_pasos`); al que quitan ya no
  le llega el tablero. La franja dice cuántos pueden entrar.
- **El aviso al celular va solo a los de la lista.** Lo mandaba el trigger
  `class_sessions_avisa_push` a todos los alumnos del profe, y además corre
  antes de que exista la lista; se borró y el aviso lo manda
  `abrir_clase_en_vivo()`.
- **Al alumno que no está en la lista se le dice eso**, no «todavía no ha
  abierto la clase», que lo dejaría esperando a una clase que no es la suya:
  «Karina Rojas tiene una clase en curso ahora, pero no estás en la lista de
  esta clase. Si te toca estar, pídele que te agregue». Para eso `mis_clases()`
  cambió: `clase_abierta` quiere decir **abierta para mí** (así el panel no le
  destapa la tarjeta ni la videollamada) y lleva al final `abierta_sin_mi`. Hubo
  que borrarla y volverla a crear, y devolverle el `execute` a `authenticated`.
  Dentro de la clase, que se abra una NUEVA de su profe recarga la página: el
  arranque decide si le toca.
- **Las ausencias cuentan solo las clases que le tocaban.**
  `clases_que_le_tocaban()` (SECURITY INVOKER) da, por alumno, las clases
  cerradas de su lista, las que entró y —en las que no tienen lista— las de sus
  profesores. `informes.js` usa ese número para el «de N» (si la función falla,
  vuelve al total) y `faltas_justificadas()` ya no cuenta como falta justificada
  una clase con lista en la que no estaba.
  - **`class_sessions.solo_asignados` no es un dato derivado**: dice qué regla
    tiene la clase. Las que se abren desde ahora van en `true`; las de antes y
    las presenciales en `false`, y se siguen contando como siempre (a todos los
    alumnos del profe). Mirar «si tiene filas en la lista» no servía: un alumno
    no ve la lista de los demás y le parecería que ninguna clase la tiene.
  - Las clases que estaban abiertas al aplicar la migración quedaron asignadas
    a todos los alumnos de su profe: nadie se quedó afuera a mitad de clase.
  - La ficha presencial **no tiene lista** todavía: cuenta para todos los
    alumnos del profe, como antes.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-asignados
clase-registrada panel informes`.** `verificar-clase-asignados.js` comprueba la
lista propuesta (horario y última clase), los botones de grupo, cambiar la lista
en curso (manda la lista entera), que la alumna fuera de la lista no monte la
sesión ni marque asistencia y se le diga por qué, que la de la lista sí entre, y
que ninguna página abra una clase con `from("class_sessions").insert`. Está
probado que falla de verdad: dejando entrar a la alumna con `abierta_sin_mi`,
saltan 4 comprobaciones. El doble de `verificar-clase-registrada.js` sabe
`abrir_clase_en_vivo`, `cambiar_asignados_de_la_clase` y calcula `clase_abierta`
de `mis_clases()` con la lista, como la base.

### La clase en vivo, vista por quien supervisa

Quien supervisa puede **mirar la clase de uno de sus profesores mientras la da**:
`sesion.html?observar=<id>`. Se llega desde «🔴 En clase ahora · Mirar la
clase» en `supervision.html` (sale solo junto a quien tiene la clase abierta) y
desde el panel «Ver como» de ese profesor. Quien administra también puede.

- **Lo que puede leer lo decide la RLS**: `game_state_select_supervisor`,
  `variant_nodes_select_supervisor` y `profesor_videollamada_select_supervisor`
  dejan leer el tablero, las variantes y el enlace de la videollamada del
  profesor **solo mientras tiene la clase abierta** y solo si lo supervisa (en
  su academia activa, si tiene varias). El conjunto se arma una vez,
  `interno.clases_que_superviso()`. Cerrada la clase, 0 filas. La única
  escritura que se le abrió es la **ayuda en la práctica** (abajo).
- **Solo mira.** No mueve el tablero (no es interactivo), no marca asistencia
  ni tiempo en clase, no abre ni cierra la clase, no contesta preguntas, no
  juega la práctica ni entra al chat (esos son entre el profesor y cada
  alumno). Una supervisora anotada como alumna ensuciaría justo los registros
  que después revisa.
- **Sí ve la práctica y puede ayudar**, igual que el profe: ve la partida de
  cada alumno y le manda flechas y una pista a uno, sin jugar por él (ver «El
  profe mira la partida de un alumno y lo ayuda»). Nunca crea su propia
  partida: la página no le monta la tarjeta de alumna.
- **Entra a la presencia como `supervision`, no como alumna**: no aparece en la
  lista de alumnos del profesor ni en su chat. Ve quién está conectado.
- **El profesor ve que lo están mirando**: «👁 Marta Solano (supervisión) está
  mirando la clase.», arriba de la franja de la clase, y si está en la partida
  de un alumno, también: «Marta Solano está en la partida de Ana Rojas.» Mirar
  sin que el otro lo sepa no es supervisar.
- La videollamada sale como enlace solo si es `https`.
- Sin clase abierta, lo dice en palabras («Karina Rojas no tiene la clase
  abierta ahora») y lleva de vuelta a Supervisión; al cerrarse la clase,
  vuelve sola a Supervisión.
- Un alumno con `?observar=` en la dirección sigue siendo alumno: el modo solo
  se enciende con `es_supervisor`, `is_admin` o `es_coordinador`, y la RLS
  decide igual.
- **Quien coordina también mira** (y ayuda en la práctica), sobre sus
  profesores. Se llega desde «🔴 En clase ahora · Mirar la clase» en
  `coordinacion.html`, junto al profesor que tiene la clase abierta. El alcance
  es el de coordinación, preguntado con `bajo_mi_coordinacion()` y armado una
  vez en `interno.profesores_que_coordino()` y `interno.clases_que_coordino()`
  (de ésos, los que tienen la clase abierta). Las políticas son las mismas de
  supervisión con `_coordinacion` (`game_state`, `variant_nodes`,
  `profesor_videollamada`, `practice_sessions`, `practice_games` para leer y
  para la ayuda) más `class_sessions_select_coordinacion`, que hace falta para
  saber que la clase está abierta, para esa lista y para enterarse de que se
  cerró. Solo cuentas con `es_coordinador`: quien supervisa y quien
  administra ya tenían lo suyo.
  - **Se nombra por lo que es**: la insignia dice «👁 Coordinación», la
    presencia lleva `como: "coordinación"` (el rol de presencia sigue siendo
    `supervision`, que quiere decir «observa»), y el profe y el alumno leen
    «Luis Vega (coordinación)». Vuelve a `coordinacion.html`, no a
    Supervisión. Quien supervisa y coordina a la vez entra como supervisión.
- **Quien administra también mira y ayuda**, en todas las clases: la base ya
  se lo daba (`is_admin` en las políticas de siempre de `game_state`,
  `variant_nodes`, `profesor_videollamada`, `practice_sessions` y
  `practice_games`; de la partida, el trigger le deja cambiar solo la ayuda) y
  entra desde Supervisión, que le lista a todos los profesores con «En clase
  ahora». Lo que faltaba era nombrarlo: entraba como «Supervisión» y el profe y
  el alumno leían «(supervisión)». Ahora es «👁 Administración» y
  «(administración)»; con varios papeles gana el más amplio (administración,
  después supervisión, después coordinación). Comprobado impersonando a la
  cuenta master: ve el tablero y la partida, y su ayuda entra con su nombre
  sin tocar las jugadas.
  - Comprobado impersonando roles en SQL (revertido): la coordinadora ve la
    clase, el tablero y la partida del profesor de su academia, y su ayuda
    entra con su nombre sin tocar las jugadas; los de un profesor de otra
    academia, 0; una coordinadora sin gente, 0; cerrada la clase, las
    políticas nuevas dan falso (la que se probó seguía viendo la partida por
    ser también profesora del alumno, un acceso que ya tenía).
- Comprobado impersonando roles en SQL (revertido): con la clase abierta la
  supervisora ve el tablero de su profesor (1 fila) y no el de un profesor de
  otra academia (0); cerrada la clase, 0; otro profesor y una llamada sin
  usuario, 0.

**Al tocarlo, correr `node herramientas/verificar-todo.js clase-supervisor
clase-registrada informe-mensual ver-como`.** `verificar-clase-supervisor.js`
comprueba todo lo de arriba desde el navegador; está probado que falla de
verdad: dejando que marque asistencia o que entre como alumna, saltan.

### La clase se registra sola, porque el botón vivía en la página que no era

Todo lo que el sitio sabe de una clase —la asistencia, los minutos en clase, el
«asistió a 4 de 5» del informe a la casa, el reporte de actividades y el «clases
este mes» del panel del profesor— cuelga de que exista una fila **abierta** en
`class_sessions`. Y esa fila la abría un botón que vive en **`clases.html`**,
mientras que la clase se da en **`sesion.html`**.

Al tablero se entra **directo desde el grid del panel**, sin pasar por esa
franja — que además solo aparece cuando tiene algo que decir. O sea: un
entrenador nuevo da su clase entera, con la pizarra, las preguntas y los
alumnos conectados, y **no queda registrada ninguna**. No da ningún error: esa
clase simplemente no existió, y eso no se puede reconstruir después.

- **La clase se abre con un acto deliberado del profesor, no al entrar**: el
  botón «Abrir la clase» o **transmitir una posición**
  (`aplicarPosicionEnClase()`, por donde pasan las tres puertas). Abrirla con
  solo entrar llenaría el registro de clases de dos minutos que nadie dio cada
  vez que se asoma a preparar algo, y los informes contarían de más. Hubo un
  tercer disparador —que se conectara un alumno— y se fue: ver «La sesión en
  vivo se abre cuando el profesor la abre».
- **Se engancha DESPUÉS de que la posición se haya transmitido**, no antes:
  abrir la clase por un intento que falló —una posición que la validación
  rechaza— dejaría registrada una clase que no se dio.
- **Que no se abran dos lo impide un índice único parcial**, no la bandera del
  navegador: `class_sessions_una_abierta_por_profesor` sobre `(created_by) where
  ended_at is null`. Los dos disparadores pueden caer juntos, y dos pestañas del
  mismo profesor, peor. Con dos filas abiertas la asistencia se reparte entre
  las dos y **cada informe cuenta la mitad**, sin que nada falle. Es el mismo
  patrón que el UNIQUE de `examen_respuestas` y el de `avisos_cobro`: lo que no
  puede pasar dos veces lo garantiza un índice, no un `if` que dos pestañas se
  saltan. El insert atiende el `23505` y se queda con la que ya hay, porque eso
  no es un fallo — es el índice haciendo su trabajo.
- **La franja de `sesion.html` dice con todas las letras si se está registrando
  o no**, no con un color: «🔴 Clase en curso: se está registrando la asistencia
  y el tiempo de tus alumnos» o «⚪ La clase todavía no está abierta: tus
  alumnos no pueden entrar y no se está registrando nada». Un punto gris no le
  dice a un entrenador nuevo que la asistencia se está perdiendo.
- **Cerrar pide el nombre y la nota ahí mismo**, en dos toques: el primero
  destapa los campos, el segundo cierra. Así no se cierra de un clic accidental
  en medio de la clase, y se recoge lo único que hace falta para que el registro
  sirva después — mandarlo al panel a escribirlo es mandarlo a otra página justo
  cuando terminó y se va.
- **El botón del panel se queda**, como atajo para abrirla ANTES de entrar, pero
  ahora dice que no hace falta apretarlo. Dos botones que parecen obligatorios
  confunden más que uno que se explica.
- `markAttendance()` y `startPresenceLog()` se disparan con el INSERT que llega
  por Realtime, así que **la clase se puede abrir en cualquier momento** — pero
  hoy el alumno solo entra con la clase ya abierta, así que ese camino es el de
  quien está dentro cuando el profesor la cierra y la vuelve a abrir.

#### Cerrar la clase tiene que SIGNIFICAR cerrarla

El disparador de "hay alguien del otro lado" se vuelve a evaluar en **cada** aviso
de presencia, y los alumnos no cierran su pestaña en el mismo segundo en que el
profesor confirma el cierre. Así que el aviso siguiente encontraba alumnos
conectados y abría una clase NUEVA, uno o dos minutos después de la que se
acababa de cerrar. La franja volvía sola a verde, y el profesor —que ya terminó y
se va— dejaba esa fila abierta para siempre.

**Lo caro viene al día siguiente, y es lo que se ve como "la clase no queda
registrada":** el índice `class_sessions_una_abierta_por_profesor` impide una
segunda fila abierta, así que la clase de mañana no abre ninguna — se cuelga de la
fantasma que quedó, con su fecha y su hora de hace un día. En el registro no
aparece ninguna clase nueva y la duración de la vieja crece sola. Ningún error en
ninguna parte.

- **Se arregló primero guardando quiénes estaban conectados al cerrar**
  (`alumnosAlCerrar`), para que el aviso siguiente no contara el rastro de la
  clase recién cerrada. Esa variable **ya no existe**: al quitar el disparador
  de presencia (ver «La sesión en vivo se abre cuando el profesor la abre») no
  quedó nada que pudiera reabrirla sin querer, y las dos puertas que quedan
  —mandar una posición, el botón «Abrir la clase»— son actos suyos.
- Vale igual **si la cerró desde el panel o desde otra pestaña**: lo que llega por
  Realtime es un cierre igual de deliberado, y la franja de acá tiene que decir
  la verdad igual.
- **El cierre se pide de vuelta con `.select()`**, y se mira si volvió alguna fila.
  Sin eso, un update que no toca ninguna fila —el id quedó viejo porque la cerraron
  desde otro lado— devuelve `error: null` y la pantalla decía "cerrada" con el
  título y la nota tirados a la basura: justo lo que el registro necesita para
  servir después. Ahora se dice y se manda a escribirlos al registro del panel.
- Y cuando sí se cerró, **se dice con todas las letras y con su nombre** («✅ Clase
  cerrada y guardada en el registro como "Finales de rey y peón"»). Cerrar es el
  momento en que uno quiere saber que quedó guardado.

**Al tocar esto, correr `node herramientas/verificar-clase-registrada.js`** (con
el sitio en localhost:8777, playwright y `npm install chess.js@0.10.3`).
Comprueba que entrar solo **no invente ninguna clase**, que conectarse un
alumno tampoco y que el botón sí la abra y a nombre de quien la da, que mandar
una posición también la abra y que una **rechazada** no, que un segundo aviso
de presencia no abra otra, que
cerrar mande el título, la nota y la hora **sobre la clase que estaba abierta**,
que después de cerrar **ningún aviso de presencia la vuelva a abrir** —ni el del
mismo alumno que ya estaba ni uno que entra después—, y que a la alumna no se le
pinte la franja pero su asistencia sí se marque sola. Está probado que falla de
verdad: con el disparador de presencia de antes saltan tres comprobaciones.
Su Supabase de mentira **apunta el filtro al RESOLVER y no en el `update()`**:
`.update(x).eq("id", y)` encadena, así que uno que lo capturara antes daría por
bueno un cierre sobre la clase que no era. Su `delete()` hace lo mismo y además
**borra de verdad de la tabla**, para que una consulta posterior no encuentre lo
que ya no existe. Lo reusan `verificar-sesion-orden.js` y
`verificar-chat-clase.js`, y acepta **filas de arranque** para sembrar una tabla
(los mensajes de una conversación, por ejemplo).

#### Al cerrar se ve lo que hizo cada alumno

Las preguntas («¿Qué jugarías?») y las prácticas contra el motor **no tenían
clase**: lo que contestó cada alumno quedaba guardado, pero no había forma de
decir «en la clase del martes Ana contestó 4 de 5». No daba ningún error: esos
datos simplemente no llegaban a ningún lado.

- **La liga la pone un trigger, no la página**: `ligar_a_la_clase_abierta`
  (BEFORE INSERT en `questions` y `practice_sessions`) les pone la clase
  abierta de quien las crea. En `sesion.js` hay cinco lugares que crean una
  pregunta y cuatro que abren una práctica, y el que se olvidara de mandar la
  clase la dejaría fuera sin avisar. Sin clase abierta queda en null: una
  pregunta de preparación no es de ninguna clase. Es SECURITY INVOKER (el
  profesor ya puede leer sus clases) y no se le deja ejecutar a nadie.
- **La cuenta la hace la base**: `resumen_de_la_clase(p_clase)`, SECURITY
  INVOKER, así que la RLS decide quién ve qué. Comprobado impersonando: el
  profesor ve a los suyos, otro profesor recibe cero filas y la alumna solo la
  suya. Entran los que asistieron **y** los que contestaron sin quedar en la
  asistencia: nadie que hizo algo se pierde.
- **No se guarda**: se deriva de las respuestas y el profesor puede seguir
  calificando después, así que una foto al cerrar quedaría vieja. Se calcula
  cada vez.
- **Se ve al primer toque de «Cerrar la clase»**, junto al título y la nota:
  es el momento en que todavía se pueden calificar las respuestas que faltan,
  y el titular dice cuántas quedan («Queda 1 respuesta sin calificar»).
  Calificar una con el cierre abierto lo vuelve a contar.
- **En el registro del panel**, cada clase en línea tiene «Qué hicieron», que
  lo pide **al abrirlo** (con `aria-expanded`): una llamada por clase para
  cien clases sería pedir cien veces algo que casi nunca se mira.
- Lo pinta `js/resumen-clase.js` (una sola copia para las dos pantallas), todo
  **escrito** —«2 de 3 contestadas: 1 bien, 1 sin calificar», «1 partida: 1
  ganada»— y en una tabla con sus `scope`, porque lo copia quien arma el
  informe.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-resumen
panel`.** El doble de `verificar-clase-registrada.js` cuenta
`resumen_de_la_clase` de sus propias tablas, como la base. Está probado que
falla de verdad: sin pedir el resumen al cerrar, se cae.

### La clase presencial también se registra, y es una `class_sessions` MÁS

La clase del aula no existía para el sitio. El profesor daba su clase
presencial, y esa clase no salía en Informes, no contaba para el «asistió a 4 de
5» que llega a la casa, no entraba al reporte de actividades y no sumaba al
«clases este mes» de su panel. No daba ningún error: simplemente, para la
plataforma, el alumno que solo va presencial no entrenaba nunca.

`asistencia.html` (tarjeta **«✅ Asistencia presencial»** en «Tus clases», al
lado de Planes de clase) es donde se pasa lista: el día, la hora, cuánto duró,
qué se trabajó y quiénes llegaron.

**Lo que se guarda es una `class_sessions` normal con `modalidad =
'presencial'`, no una tabla nueva.** Esa es la decisión de fondo: todo lo que el
sitio sabe de una clase cuelga de `class_sessions` + `class_attendance`, así que
con una tabla aparte habría que tocar las cuatro funciones que las leen
—`informes_resumen_alumnos()`, `informe_de_alumno()`, `reporte_actividades()` y
`panel_profesor()`— y las cuatro se irían separando a la primera corrección.
Siendo la misma fila, la ficha **entra sola**: no hay ni una línea que «lleve»
la asistencia presencial a los informes.

- **La ficha nace CERRADA** (`ended_at` puesto), y eso hace dos cosas de una: no
  choca con el índice `class_sessions_una_abierta_por_profesor` —o sea que
  llenar la ficha del martes no le impide abrir la clase en vivo de hoy— y no es
  una clase «abierta» para ningún alumno.
- **El aviso push tuvo que aprender a callarse.** `class_sessions_avisa_push`
  era un `AFTER INSERT` a secas, así que guardar la ficha de ayer le habría
  mandado a todos sus alumnos «Empezó la clase · Entra cuando puedas» con enlace
  a `/sesion.html`, a un tablero cerrado y por una clase que ya terminó. Lleva
  ahora su `WHEN (new.modalidad = 'en_linea' and new.ended_at is null)` — la
  misma lección que dejó `avisar_examen_reabierto`.
- **Pasar lista es del profesor, y eso hacía falta abrirlo.**
  `class_attendance_insert_own` exige `auth.uid() = student_id`: la asistencia
  en vivo la marca el alumno al conectarse. Las políticas nuevas
  (`class_attendance_insert/update/delete_profesor`) van **acotadas a
  `modalidad = 'presencial'`** a propósito: en una clase en vivo la asistencia la
  registra el sistema, y dejar escribirla a mano ahí sería poder inventar que
  alguien entró a un tablero al que nunca entró. Lo que se abre es la ficha, no
  la asistencia entera. Y el **delete** hace falta tanto como el insert: marcar
  a quien no fue y no poder desmarcarlo le deja una asistencia de más en el
  informe que llega a su casa.
- **Los minutos entran por `class_presence_log`**, un tramo por asistente, como
  cualquier latido de la clase en vivo. Así las tres funciones que cuentan
  minutos los suman **sin tocarlas**, y `minutos_por_tramos()` los une con los
  demás, de modo que una presencial que se solape con una en línea no se cuenta
  dos veces. Sin ese tramo, un alumno que solo va presencial saldría con «5
  clases, 0 minutos» y eso no da ningún error.
  - Eso obligó a la única excepción de `proteger_tiempos_de_presencia()`, que
    existe para que un alumno no se infle los minutos desde la consola: en la
    ficha el tramo **no lo mide un latido, lo DECLARA el profesor**, así que las
    horas tienen que pasar. **La excepción se lee de la FILA** —ser el creador
    de esa clase presencial— y no de una marca local como
    `ajedrez.contando_invitaciones`: una marca hay que acordarse de ponerla y el
    alumno podría poner la suya, mientras que «ser el creador» no se puede
    falsificar. Para el alumno el trigger sigue exactamente igual de cerrado.
- **Guardar es UNA llamada**, `guardar_clase_presencial()`, `SECURITY INVOKER`
  como `crear_tarea()`: partido en dos —la clase y después la lista— si la
  segunda mitad falla queda una clase con cero asistentes, que en el reporte se
  lee como una clase a la que no fue nadie. Deja la lista **exactamente como se
  mandó** (la regla de `set_teachers` y `equipo_set_alumnos`): pasar lista se
  corrige, y una lista que solo suma no se puede corregir.
  - Su `update` filtra por `modalidad = 'presencial'`: sin eso, esta pantalla
    editaría también una clase EN VIVO —moviéndole las horas y borrándole el
    título— desde un formulario que no sabe nada de ella.
  - Rechaza una clase **del futuro** (una ficha se llena después de darla; el
    día de margen es para el huso, no para agendar) y una duración fuera de 5 a
    600 minutos, que no es una regla de negocio sino un error de dedo: 6000
    minutos le meterían cuatro días de «tiempo en clase» a cada asistente, y eso
    se ve perfecto en el informe que llega a su casa.

Comprobado impersonando roles en SQL, 12 casos: la ficha guarda sus dos
asistentes con su tramo de 60 minutos de verdad, desmarcar a uno lo quita de la
asistencia **y de los minutos**, la clase futura y la de 6000 minutos se
rechazan, la ficha queda presencial y cerrada, otro profesor no la edita, el
alumno que intenta insertarse un tramo de veinte años se queda con **0 minutos**
—el trigger le sigue poniendo `now()`— y no puede crear ninguna clase.

#### Llegar tarde no es faltar, y tampoco es llegar

La ficha solo sabía decir «vino» o «no vino», así que a quien entró media hora
después se le marcaba presente y quedaba con la clase entera de «tiempo en
clase». Eso no da ningún error: el informe que llega a su casa dice 60 minutos
donde hubo 30, y la tardanza —que es justo lo que una familia pregunta— no
quedaba registrada en ninguna parte.

Cada alumno marcado tiene ahora, a su derecha, un recuadro donde se escriben
los **minutos** que llegó tarde. En blanco es a tiempo, que es el caso de casi
todos.

- **Se guarda en MINUTOS y no como una marca de «llegó tarde»**, por dos
  razones que son la misma: los minutos dicen si fueron cinco o cuarenta, y son
  lo único con lo que se puede corregir el tiempo. Una marca sola dejaría el
  tramo mintiendo igual.
- **`class_attendance.joined_at` ya significaba «cuándo se unió»**, así que la
  tardanza no estrena una segunda columna de hora: es la misma desplazada, y el
  tramo de `class_presence_log` arranca ahí. Con eso los minutos salen bien en
  Informes, en el informe a la casa y en el reporte **sin tocar ninguna de las
  tres funciones que los cuentan**. `minutos_tarde` se guarda aparte para poder
  contar las veces sin restar horas.
- **Solo lo escribe `guardar_clase_presencial()`**: en una clase en vivo la
  asistencia la marca el alumno al conectarse y su `joined_at` ya es la hora
  real, así que ahí la columna no significa nada y se queda en 0.
- **Una tardanza que no cuadra se RECHAZA, no se ignora.** Llegan de la
  pantalla, así que una de alguien que no está marcado —o más larga que la
  clase— es un error de programación: descartarla en silencio lo dejaría
  escondido hasta que alguien mirara el informe. Se valida **antes de escribir
  nada**, para que un guardado no quede a medias.
- **La pantalla valida lo mismo, pero CON EL NOMBRE.** La base es la que manda;
  un «no se pudo guardar» sobre veinte casillas deja a quien pasó lista sin
  saber cuál arreglar, así que acá se dice «a Bruno Mena le pusiste 90 minutos
  tarde en una clase de 60: eso no es llegar tarde, es no llegar».
- **Desmarcar a alguien le borra la tardanza**, y las tres puertas que
  desmarcan tienen que hacerlo: la casilla, «Ninguno» y el selector de
  subgrupos —que desmarca a quien no es del subgrupo y no sabe que el recuadro
  existe—. Una tardanza colgada hace que la base rechace el guardado entero por
  algo que en pantalla ya se corrigió.
- **El recuadro solo se ve sobre quien está marcado**: preguntar a qué hora
  llegó quien no vino no significa nada.
- **La fila es un `<div>` con el `<label>` dentro**, envolviendo solo la casilla
  y el nombre. Con el recuadro dentro del label, tocarlo para escribir habría
  **desmarcado al alumno** — el clic en cualquier hijo de un label activa su
  control.
- **El formulario va con `novalidate`**, y eso lo destapó este cambio: con
  `min`, `max` y `step` puestos, un número que no cumpla —una duración de 3
  minutos, unos 7 minutos tarde contra un `step` de 5— lo corta el navegador con
  SU globo, en el idioma del navegador, y el `submit` no llega a dispararse: los
  avisos en español de la página no salen nunca y nadie entiende por qué no
  guarda. Los atributos se quedan puestos, que es lo que anuncia el lector de
  pantalla al entrar al campo. Misma decisión que `bienvenida.html`.
- En el reporte, las tardías van en el resumen, en una columna **«Tarde»** por
  clase y en una **«Llegó tarde»** por alumno con las veces Y los minutos: tres
  tardías de cinco minutos y tres de media hora son cosas distintas. Las tres
  solo aparecen si hubo alguna, como la columna de presenciales. Y la nota al
  pie dice que esos minutos **ya están descontados**, o parecería que se cuentan
  dos veces.

Comprobado impersonando roles en SQL, 14 casos: quien llega 20 minutos tarde a
una clase de 60 queda con 40 minutos de clase y su `joined_at` 20 minutos
después del inicio; el que llegó a tiempo con los 60; corregir la ficha
quitándole la tardanza le devuelve sus 60; una tardanza de alguien no marcado y
otra más larga que la clase se rechazan; el reporte las cuenta en los tres
niveles; y **queda UNA sola versión de la función** —la firma vieja se borró, o
PostgREST resolvería una u otra según qué parámetros lleguen y la que quedara
sin tardanzas las borraría al volver a guardar.

#### Qué se hizo en la clase, y cómo lo dice el informe

El campo «Qué se hizo en esta clase» es `class_sessions.notes`, el mismo que ya
pinta el reporte de actividades dentro de «Lo que se trabajó». Es opcional, y la
pantalla dice con todas las letras dónde sale y quién lo lee: nadie más que quien
prepara el informe — ni el alumno ni su casa.

**El reporte dice CUÁLES clases fueron presenciales**, y eso no es cosmético: sin
la modalidad, las del aula entran contadas dentro de «N clases en vivo», que es
falso, y quien lee el informe no tiene forma de separarlas. Lo dice en tres
lugares —el párrafo del resumen, la columna **«Dónde»** de la tabla de clases y
una columna por alumno—, siempre **escrito** y nunca con un color o un icono:
este informe se imprime y lo lee alguien que no sabe nada de la plataforma.

- El reparto solo se dice **cuando hay de las dos**: «y ninguna presencial» es
  ruido en todas las visitas menos una. Con un solo tipo dice «todas
  presenciales» o «todas en la plataforma».
- La columna «De ellas presenciales» **no se pinta si no hay ninguna**: una
  columna entera de ceros ocupa ancho y no dice nada.
- Y si los totales llegaran **sin partir** (una versión vieja de
  `reporte_actividades()`), se cuentan todas como de la plataforma, que es lo que
  eran antes de existir la ficha, en vez de decir «0 y 0».
- La nota al pie de la tabla de tiempos dice de dónde salen los minutos
  presenciales: la duración que anotó quien dio la clase, no una medición de la
  plataforma. Prometer que se midieron sería prometer algo que no pasó.

- **Solo se le pasa lista a un alumno PROPIO.** Las políticas de profesor de
  `class_attendance` y `class_presence_log` exigían ser el creador de la clase
  presencial y nada más: con eso se le podía inventar asistencia y minutos a un
  alumno de OTRA profesora, y le llegaba a su informe y al correo de su casa.
  Ahora exigen además `soy_profesor_de(student_id)` o administrar
  (migración `ficha_presencial_solo_alumnos_propios`, comprobada impersonando:
  el propio entra, el ajeno no).

**Al tocar `asistencia.html`, `js/reporte-armar.js` o la tabla
`class_sessions`, correr `node herramientas/verificar-asistencia.js`** (con el
sitio en localhost:8777 y playwright). Todo lo que se rompe acá se rompe
callado, así que se mira desde afuera: que **la hora de Costa Rica viaje como el
instante que fue** —el verificador fija la zona en `America/Costa_Rica` y comprueba que
las 15:00 salgan como las 21:00 UTC; mandar los dos campos como si fueran UTC
deja la clase fechada el día siguiente sin dar ningún error. Los dos campos se
leen como hora de Costa Rica con `HoraCR.desdeCampo()`, no en la zona de la
computadora: una mal configurada, o la de alguien de viaje, corría la clase
sin avisar (ver «Las fechas y las horas, siempre en hora de Costa Rica» en
sitio-e-infraestructura.md)—, que el buscador
**esconda las casillas en vez de sacarlas del DOM** (con media lista fuera, el
selector de subgrupos dejaría marcada a gente que no fue), que «los del martes»
marque a los suyos y desmarque al resto, que guardar sin nadie marcado pida un
segundo toque, que **corregir mande la lista completa y el id de ESA ficha**, que
los recuadros de minutos tarde **nazcan escondidos** —medido al abrir la página y
no más adelante, porque para entonces el selector de subgrupos y los propios
`change` ya los habrán recalculado y daría verde aunque nacieran todos a la
vista—, que la tardanza viaje con sus minutos, que **desmarcar y volver a marcar
deje el recuadro Y el contador de acuerdo** —se comprueba ANTES de guardar,
porque guardar bien llama a `limpiar()`, que vacía el mapa entero y taparía el
fallo—, que una tardanza más larga que la clase no se mande y se diga de quién
es, que **una duración imposible la rechace la página en español** y no el globo
del navegador, que
la clase EN VIVO del mismo profesor no se ofrezca acá, que borrar filtre por su
id, que a la alumna no se le pinte nada y que la página **se vea** (sin CSS
impreso como texto y en oscuro cuando el tema está en oscuro). Está probado que
falla de verdad: mandando la fecha como UTC salta 1, sacando las casillas del DOM
saltan 2 y quitando la columna «Dónde» saltan 2.

- **Su doble de Supabase apunta los filtros en el RESOLVER**, no dentro del
  `delete()`: `.delete().eq("id", x)` encadena, así que uno que los capturara
  antes daría por bueno un borrado sobre la ficha que no era — la misma trampa
  que ya documentó `verificar-clase-registrada.js`.
- Y sus filas llevan `modalidad` y `created_by`, que es por donde la página las
  pide: un doble sin esas columnas daría verde sobre una página que se baja las
  clases de todo el mundo.
- **`js/subgrupos-marcar.js` va SIN `defer`**, como en Tareas y Exámenes: con él
  corre después de parsear el HTML, o sea después del script del cuerpo que lo
  llama, y el selector no se monta — sin dar ningún error. Es la misma carrera
  que ya documentaron `js/notificaciones.js` y `js/adaptive-mode.js`.
- Ese módulo **marca y desmarca las casillas**, y quien lleva la cuenta en esta
  pantalla es un `Set`: hay que volver a leerlas escuchando su selector y no su
  `alMarcar`, porque ese solo avisa al elegir un subgrupo — al volver a «— un
  subgrupo —» desmarca todo y no avisa, y el `Set` se quedaría lleno de gente
  que ya no está marcada.

#### El horario: la ficha se llena sola, y la que falta se pide

La ficha presencial se llenaba desde cero cada vez —el día, la hora, cuánto
duró y veinte casillas— y la que no se llenaba no existía: la clase no salía en
ningún informe y nadie se enteraba. Cada profesor tiene ahora **«🗓️ Tu
horario»** arriba de la ficha, en `asistencia.html`: «martes 15:00, 90 min,
grupo 7B, en el aula».

- **`public.horario_clases`**: día de la semana, hora (de Costa Rica),
  duración, `grupo` **o** `subgrupo_id`, título, modalidad y `desde`/`hasta`.
  Cada quien escribe lo suyo (la RLS exige `profesor_id = auth.uid()` y un
  subgrupo propio); lo leen también su supervisión y quien administra.
- **Quitar una clase NO la borra, la cierra**: se le pone `hasta` en ayer.
  Borrarla le quitaría al informe de los meses pasados las clases que sí
  estaban programadas —el «7 de 8» de agosto pasaría a «7 de 0» sin que nadie
  lo tocara—. Solo se borra de verdad la agregada hoy mismo, que no tiene
  historia.
- **«Pasar lista» llena la ficha con la última vez que tocaba esa clase** y
  marca a los del grupo o del subgrupo. **Nacen marcados a propósito**: pasar
  lista de doce es desmarcar a los dos que faltaron. Lo peligroso es guardar
  sin mirar, y por eso el aviso no dice «listo», dice cuántos quedaron marcados
  y «desmarca a quien no llegó».
- **Las fechas son de Costa Rica en los dos lados** (`hoyCR()` en la página,
  `at time zone 'America/Costa_Rica'` en la base): el aviso y el informe
  comparan por día, y una ficha fechada con otro huso no le taparía el aviso a
  nadie.

**Cuándo tocaba clase lo cuenta UNA función, `ocurrencias_horario()`** (sin
`execute` para nadie con sesión), y la usan las dos cosas que salen del horario:

- **El aviso de la ficha que falta** (`avisar_fichas_faltantes()`, `pg_cron` a
  los 10 de cada hora): una clase **del aula** de hoy o de ayer que terminó hace
  más de una hora, sin **ninguna** clase de ese profesor ese día. Lleva a
  `asistencia.html?horario=<id>&fecha=<día>`, que abre la ficha ya llena. Sale
  una sola vez por clase y día (`avisos_ficha_faltante`, la llave primaria). Las
  de la plataforma no avisan: se registran solas al abrir la clase en vivo, y si
  no se abrió no hubo clase que registrar.
- **«Clases de su horario dadas: 7 de 8»** en el informe mensual y en
  supervisión. Son dos columnas nuevas **al final** de `actividad_profesor()`
  (`clases_programadas`, `clases_programadas_dadas`), así entran solas en la
  foto que viaja con el informe y en `resumen_profesores_supervisados()`. Hubo
  que borrarla y volverla a crear —cambia lo que devuelve— y devolverle el
  `execute` a `authenticated`.
  - **Solo cuentan las que ya terminaron**: la de esta tarde todavía no se debe.
  - **Se compara por día**: un día con dos clases programadas y una dada cuenta
    una, no dos.
  - Sin horario dice **«Sin horario»** y no «0 de 0», que se lee como un mes
    sin trabajo; una foto enviada antes de esto dice «—».

Comprobado en SQL (revertido): con una clase diaria desde el 1.° el profesor
tiene 23 programadas y 2 dadas, el aviso sale una vez y la segunda corrida no
manda nada; otra profesora no ve el horario ajeno (0 filas), no puede crear uno
a nombre de otra, y un alumno no puede crear ninguno. `verificar-asistencia.js`
comprueba que la dirección del aviso deje la ficha en ESE día con los del grupo
marcados, que agregar mande el subgrupo a nombre de quien da clase, que quitar
cierre con `hasta` en ayer la que tiene historia y borre la de hoy, y que una
fecha del futuro caiga en la última que ya pasó. Está probado que falla de
verdad: haciendo que quitar borre siempre, salta.

### Vaciar el chat: la base siempre lo permitió, lo que fallaba era la pantalla

«Vaciar esta conversación» parecía no funcionar: el profesor apretaba, confirmaba,
y los mensajes seguían ahí. La RLS no tenía nada que ver —`class_chat_messages_delete`
deja borrar el hilo entero del alumno a quien es su profesor, y el borrado SÍ
ocurría—. Lo que no ocurría era el repintado.

- **El DELETE llegaba sin `student_id`.** Con la replica identity por omisión, el
  payload de un borrado solo trae la clave primaria, y `subscribeChat()` decide a
  qué conversación pertenece cada cambio justamente por esa columna. El evento no
  coincidía con ningún hilo, no se recargaba nada, y la lectura natural de eso es
  "no me deja vaciarlos". Al alumno, peor: le quedaban a la vista mensajes que ya
  no existían hasta que recargara. Se arregló con `replica identity full` sobre
  `class_chat_messages` —9 filas de 500 caracteres: replicar la fila entera acá no
  cuesta nada—, que es lo que vacía **la pantalla del alumno**.
- **Y la pantalla de quien apretó el botón no espera ese aviso**: recarga ahí mismo
  y lo dice. Depender de que un aviso dé la vuelta por la red para confirmar algo
  que uno acaba de hacer es la misma apuesta que ya se perdió una vez.
- El aviso de confirmación dice que **se borran también los mensajes del alumno**:
  es lo que pasa, y un «vaciar» que dejara los suyos no vaciaría nada.

**Al tocar el chat, correr `node herramientas/verificar-chat-clase.js`** (con el
sitio en localhost:8777, playwright y `npm install chess.js@0.10.3`). Su doble
**no dispara ningún aviso de Realtime**, igual que la base cuando el DELETE va sin
su fila: si la página volviera a depender del aviso, la prueba falla. Comprueba
que el borrado vaya filtrado por `student_id` y no por `sender_id` —con el filtro
equivocado quedaría media conversación—, que sea **un solo filtro**, que la lista
quede vacía en pantalla, y que a la alumna no se le pinte ni el botón de vaciar ni
el selector de con quién hablar. Está probado que falla de verdad: sin el
`loadChatMessages()` del final, los tres mensajes siguen en pantalla.

### Los dos tableros del alumno llevan coordenadas

`question-board` (la pregunta) y `practice-board` (la práctica contra el motor) son
overlays a pantalla completa con un tablero tan grande como el principal, y eran
los únicos tableros del sitio sin las coordenadas de afuera. Ahí el alumno está
**solo**: el profesor no le está señalando la casilla y no tiene al lado el cuadro
de comandos. Y en el resto del sitio —Mates, Ejercicios por tema, 4×4, el
diagnóstico— ya las tiene siempre, así que su ausencia justo acá se nota.

- Es el mismo `externalCoords` del tablero principal (`_setupExternalCoords` de
  `js/clases-board.js`), no un dibujo aparte. Se giran solas con el tablero, que es
  lo que hace uno de verdad cuando al alumno le tocan las negras.
- **El tope de ancho se lee tal cual esté escrito, no como un número de píxeles.**
  El patrón entendía solo `max-w-[560px]`, que es lo que traía `#chessboard`; los
  dos overlays usan `max-w-[min(92vw,560px)]` y se habrían quedado sin tope — el
  tablero en sus 560 px y la fila de letras estirada a todo el ancho de la tarjeta,
  o sea **las coordenadas señalando la columna que no era**, que se ve igual de
  bien y es peor que no tenerlas.
- Las **miniaturas de supervisión** del profesor siguen sin ellas a propósito: son
  de mirar de lejos y a ese tamaño las letras no se leerían.
- **El tope de ancho se muda al envoltorio como CLASE, no como estilo en línea**, y
  esa es la segunda vez que este mismo defecto aparece por otra puerta. Desde que
  las coordenadas van afuera, **quien decide cuánto mide el tablero es el
  envoltorio** —el tablero es `w-full` dentro de él— y la fila de letras se reparte
  ese mismo ancho: un tope que se quede pegado al tablero lo encoge sin encoger la
  fila.
  - Lo que lo rompió fue la regla `@media (max-height: 800px)` de `css/styles.css`,
    la que achica el tablero para que la clase en vivo quepa sin scroll en un
    laptop de 13". Está escrita con **dos ids** justamente para ganarle a la
    utilidad `max-w-[…]` de Tailwind… pero le seguía aplicando el tope **al
    tablero**, que ya no era quien mandaba: en una pantalla de 800 px o menos el
    tablero se quedaba en 420 px dentro de un envoltorio de 539 y las **ocho letras
    quedaban repartidas sobre 539** — o sea las coordenadas señalando la columna
    que no era, en **los tres tableros de la clase** (el de la pizarra, el de la
    pregunta y el de la práctica). Ningún error, y solo en pantallas bajas: en un
    monitor alto se veía perfecto.
  - Y el estilo en línea era lo que lo hacía imposible de arreglar desde el CSS:
    **un estilo en línea le gana a cualquier hoja**, así que mientras el envoltorio
    llevara `style="max-width:…"` ninguna regla podía alcanzarlo. Mudando la clase,
    el envoltorio queda sujeto a las mismas reglas que el tablero y las dos medidas
    vuelven a salir del mismo lugar.
  - El selector del envoltorio va **dentro de la misma regla** que los tres
    tableros, para que el número siga escrito una sola vez.
- **Se mide en DOS alturas de ventana, y por eso son dos.** Todo lo que cuelgue de
  `@media (max-height: 800px)` existe solo por debajo de esa altura: con un solo
  tamaño se mira la mitad de los casos, y fue justo por ahí que esto se rompió sin
  que nadie se enterara. `verificar-sesion-curso.js` redimensiona y vuelve a medir,
  lo que de paso comprueba que el tope siga saliendo del CSS y no de un número de
  píxeles calculado una vez al montar. **Y mide también `#chessboard`**, el tercero
  que se rotula por fuera y el único que ve toda la clase: no lo miraba ninguna
  prueba, así que se desalineó con los otros dos en silencio. Está probado que
  falla de verdad: dejando el tope pegado al tablero saltan 5 comprobaciones, y
  volviendo a mudarlo como estilo en línea, las mismas 5.

### En un monitor ancho, los alumnos conectados van a la izquierda

La sesión topaba en 1024 px (`max-w-5xl`): en un monitor de 1920 quedaba media
pantalla vacía a los lados. Ahora, **solo desde 1440 px de ancho y 801 de alto**,
`css/styles.css` ensancha la sección a 88rem y arma tres columnas: **«Alumnos
conectados» a la izquierda**, el tablero en el centro y a la derecha el motor, el
material y las pestañas. Debajo de esas medidas no cambia nada.

- **El tablero se queda en sus 560 px.** Primero se probó hacerlo crecer con la
  altura de la ventana (hasta 720, #675) y al profesor le quedó demasiado
  grande: lo que pedía era usar el espacio de los lados, no agrandar el tablero.
- **No se mueve ningún nodo.** «Herramientas en grande» abre esa misma columna
  como ventana, con los alumnos adentro (ver «Las herramientas en grande»). En
  vez de mudar el panel, la columna se vuelve `display: contents` y sus tarjetas
  se acomodan en la cuadrícula de afuera; con la ventana abierta
  (`.herramientas-en-grande`) la regla deja de valer y todo vuelve a su sitio.
- **La última fila es `1fr`** y el tablero y los alumnos ocupan todas las filas:
  así lo alto de la columna del tablero cae en esa fila y no estira las de las
  tarjetas de la derecha. Por eso el espacio entre tarjetas va como margen y no
  como `row-gap`, que contaría también las filas vacías de las escondidas.
- **Solo con el panel de alumnos a la vista** (`:has(#students-panel:not(.hidden))`):
  el alumno no lo tiene, y le quedaría una columna vacía.
- **El proyector y el control remoto quedan fuera**, y el `:has` de la sección
  acota todo a `sesion.html`: `styles.css` lo carga todo el sitio y hay otras
  veinte páginas con un `#app`. El encabezado y las migas se ensanchan lo mismo
  para que el logo siga alineado con el contenido.
- `verificar-sesion-curso.js` mide a 1920 y a 1280 px dónde cae cada tarjeta y
  que la ventana grande siga trayendo a los alumnos; devolviendo el panel a la
  derecha, salta.

### Las miniaturas de la práctica: a 16 px no se distingue una pieza

Mientras la clase practica contra el motor, el profesor ve una miniatura por alumno
debajo de su tablero. Es la pantalla con la que decide a quién ayudar, y estaba
ilegible de dos maneras a la vez — las dos calladas, porque las tarjetas se pintan
igual y con la posición correcta:

- **Las tarjetas topaban en 160 px**, o sea casillas de 16 px y piezas de 10. El tope
  fijo es una decisión que se queda (con `1/N` del ancho, dos alumnos se veían
  enormes y, peor, **todos cambiaban de tamaño en cuanto se conectaba uno más**,
  justo mientras se los está mirando), pero el número estaba mal: **190 px** es lo
  más chico donde la pieza se reconoce de un vistazo y siguen entrando tres por fila.
- **La pieza se dibujaba con el glifo Unicode.** El de las blancas (♔♕♖) es un
  contorno hueco, así que para no confundirse con las negras se apoya en un
  `text-shadow` de 1 px en las cuatro direcciones (ver `css/styles.css`). A 10 px ese
  contorno es el 10 % del glifo: le rellena los huecos y **las blancas se ven tan
  oscuras como las negras**. Agrandar la tarjeta no lo arregla — está medido: a 220 px
  con glifo las dos filas de torres siguen costando.

**En `compact` manda el set dibujado** (`js/chess-piece-svg.js`), pase lo que pase con
la preferencia de pieza y con el tema divertido: tiene relleno sólido, así que se
distingue en cualquier tamaño, y un emoji a 20 px tampoco dice qué pieza es. **No le
cambia el tablero a nadie**: el suyo sigue con lo que eligió en Configuración — `compact`
lo usan solo estas miniaturas. Y el factor de tamaño dejó de ser uno solo: 0,62 es la
fracción que pinta un glifo de texto dentro de su em, pero la pieza dibujada mide 1 em
exacto, así que con 0,62 quedaba flotando en el medio desperdiciando un tercio de la
casilla — va en 0,82.

Dos cosas más de la misma tarjeta, que se rompían igual de calladas:

- **La barra de evaluación era blanca sobre una tarjeta blanca.** Lo blanco es la
  ventaja de las blancas, como en cualquier tablero, pero sin borde esa mitad no se
  veía y la barra se leía al revés — se veía «lo que falta». Lleva borde, y su
  `aria-label` dice en palabras quién va mejor: era un `role="img"` cuyo nombre fijo
  («Barra de evaluación») no decía nada de la partida.
- **De qué color juega el alumno iba pegado al final del nombre**, que se trunca. Con
  un nombre largo —el caso de todos los días— se perdía siempre, y es justo el dato
  que dice cómo leer el tablero, porque se gira según su color. Va afuera y con
  `shrink-0`; el nombre se encoge con `min-w-0`.

`verificar-sesion-curso.js` lo comprueba midiendo la pantalla: qué se dibujó de
verdad (no la preferencia guardada), el alto real de la pieza contra el de su casilla,
que la barra se separe del fondo y que el color se siga viendo con un nombre largo.
Está probado que falla de verdad: con el código de antes saltan seis comprobaciones,
la primera diciendo «pintó ♜, que a esta escala no se distingue».

`verificar-sesion-curso.js` lo comprueba midiendo en el navegador: que cada letra
caiga sobre su columna y cada número sobre su fila —contra las casillas de verdad,
por su `data-square`, no contra lo que diga la página—, que las etiquetas se giren
con el tablero y que el tablero siga cuadrado. Su doble acepta **filas de
arranque** para sembrar una pregunta abierta o una ronda de práctica: sin eso los
dos overlays del alumno no se pueden ni ver.

### La práctica no recarga la lista en cada jugada

El 29 de setiembre, de 6:00 a 6:35 p. m., la base se quedó sin CPU y el sitio
dejó de cargar para todos: 240 consultas cortadas por el tope de 8 s, y hasta
`hora_servidor_ms()`, que solo devuelve la hora, tardaba 5,9 s. A las 5:46 había
arrancado una ronda de práctica con 13 alumnos contra el motor. La pantalla del
profe escuchaba `practice_games` y, **con cada cambio de cualquier fila** —cada
jugada del alumno y cada respuesta del motor—, volvía a pedir la lista entera
con los perfiles (`select("*, profiles(…)")`, que además pasa por la RLS de
`profiles`). Esa sola computadora hizo 466 pedidos en 15 minutos, y quien
supervisaba la clase hacía lo mismo. Sumado a unas 40 personas abriendo sus
paneles, el tráfico pasó de ~700 pedidos cada 15 minutos a casi 8000, en el
servidor más chico de Supabase.

Ahora (`aplicarCambioDePractica()` en `sesion.js`):

- **Un UPDATE de un alumno que ya está en la grilla se pinta con la fila del
  evento**, sin consultar. Se **mezcla** con la que ya estaba: Realtime no manda
  las columnas grandes que no cambiaron (con la identidad de réplica por
  omisión, un `moves` o un `ayuda` sin tocar no viene), y el nombre sale del
  join de la primera carga, que el evento no trae.
- **La lista se vuelve a pedir solo cuando entra o sale un alumno** (INSERT,
  DELETE o una fila que la grilla no conoce), y las altas que llegan juntas
  —la clase entera arrancando la ronda— se juntan: mientras hay una consulta en
  vuelo, las demás esperan y dan una sola más.
- **Una consulta que vuelve tarde no pisa una jugada más nueva.**
  `practice_games.updated_at` no sirve para ordenar (nada lo actualiza), así
  que cada fila pintada por un evento lleva un número de orden, y la carga
  completa salta las que recibieron un evento después de salir.

`verificar-practica-ayuda.js` manda tres jugadas como las manda Realtime (sin el
perfil) y exige cero consultas de la lista, la última jugada pintada y el nombre
intacto. También manda un evento sin `moves` (no puede vaciar el tablero) y tres
avisos de alta seguidos (a lo sumo dos consultas). Con el código viejo salta: 3
consultas con tres jugadas y 7 con tres altas.

### El profe mira la partida de un alumno y lo ayuda

Las miniaturas dicen a quién ayudar, pero a 190 px no se lee una partida, y
ayudar era hablarle al alumno por la llamada («fíjate en tu caballo»)
mientras él miraba otra cosa. Ahora cada miniatura trae **«👁 Mirar y
ayudar»**: abre SU partida en grande (`#practica-mirar`), en vivo, y le deja
al profe mandarle una **ayuda** —flechas, círculos y una pista escrita— que al
alumno le aparece en su propio tablero.

- **Solo mira, y eso lo pone la base.** El tablero grande no es interactivo,
  pero la política `practice_games_update` ya dejaba escribir a sus
  profesores y a administración (para destrabar una partida). El trigger
  `practica_ayuda_proteger` hace que, para quien no es el alumno, la fila
  quede **entera** como estaba salvo `ayuda`: se copia la fila vieja completa
  (`new := old`) y no columna por columna, porque la primera versión nombraba
  las columnas y ya se le había escapado `reloj_ms` —el profe podía cambiarle
  el reloj— sin ningún error. Una columna que se agregue mañana queda cubierta
  sola.
- **La ayuda no se la escribe el alumno**: su update deja `ayuda` como
  estaba. Y al **reintentar** (`attempts` cambia) la base la borra: era de la
  partida anterior. Con la ronda terminada ya no entra ayuda nueva. Quién la dio
  y cuándo (`de`, `en`) los pone el trigger, no quien la manda.
- **La forma la cuida un CHECK** (`practice_games_ayuda_forma`): objeto, el
  número de jugadas de la posición, a lo sumo 12 flechas y 12 círculos, pista
  de hasta 280 caracteres. Va envuelto en `coalesce(..., false)`: sin él, una
  ayuda sin `jugadas` pasaba (el `jsonb_typeof` de una clave que falta da NULL,
  y un CHECK en NULL pasa) — comprobado impersonando al profe, y corregido en
  `practica_ayuda_forma_sin_nulos`.
- **Las flechas son de UNA posición.** La ayuda guarda `jugadas`, y el alumno
  las ve solo mientras su partida tenga ese número de jugadas: después de la
  siguiente señalarían otra cosa. La pista sigue a la vista, y se le dice que
  las flechas eran para antes de su jugada. Del lado del profe, cuando el
  alumno (o el motor) mueve, se borran las flechas que tenía dibujadas y el
  estado lo dice.
- **Todo va también escrito.** El alumno lee «En tu tablero: una flecha de g1
  a f3» en una región viva que está SIEMPRE en la página (vacía si no hay
  ayuda: una región que aparece no se anuncia). El profe puede **escribir**
  las flechas («g1-f3 e4») en vez de dibujarlas con clic derecho: lo que se
  dibuja se escribe en el mismo campo, y lo que no se entiende se dice y no se
  manda. Lo que no depende de la página (limpiar lo que llega, leer y decir
  las marcas) está una sola vez en `js/practica-ayuda.js`.
- **También quien supervisa, y quien coordina** (`sesion.html?observar=`; ver
  «La clase en vivo, vista por quien supervisa»): ve la práctica y
  ayuda igual, con el alcance de todo lo demás que mira —solo mientras ese
  profesor tiene la clase abierta y solo si lo supervisa—
  (`practice_sessions_select_supervisor`, `practice_games_select_supervisor` y
  `practice_games_update_supervisor`, sobre `interno.clases_que_superviso()`).
  El update no le abre nada más que la ayuda: es el mismo trigger. Su página
  no le monta la tarjeta de práctica de alumna, así que no crea partida ni
  queda anotada. La base no se lo impide —`practice_games_insert_own` deja a
  cualquiera crear SU propia partida, como siempre—: lo que la protege es que
  ninguna pantalla de supervisión lo hace, y el verificador exige que no
  escriba ningún insert.
- **La ayuda dice de quién es.** El trigger le pone el `nombre` de quien la
  dio (no quien la manda, que podría escribir cualquiera): el alumno lee
  «Ayuda de Marta Solano» cuando no fue su profe, y la miniatura, «con ayuda
  de Marta Solano».
- **El alumno sabe que lo están mirando**: «👁 Karina Rojas está mirando tu
  partida.», o «Marta Solano (supervisión) está mirando tu partida.» Viaja en
  la **presencia** (`mirando_a`), no en la base:
  al cerrar el diálogo, terminar la ronda o cerrar la pestaña se va solo, y
  nunca queda un «te están mirando» de alguien que ya no está. Mirar sin que el
  otro lo sepa no es ayudar.
- **Se mira lo que QUEDÓ, no lo que se mandó**: el update pide la fila de
  vuelta, porque con la ronda terminada el trigger la devuelve como estaba sin
  dar error, y la pantalla diría «le llegó» de algo que no llegó.
- El alumno escucha su partida por Realtime **con filtro**
  (`student_id=eq.<su id>`) y de ese aviso toma **solo la ayuda**: las jugadas
  las lleva su navegador, y un eco atrasado de la base se las pisaría.

- **El alumno también la pide**: «🙋 Pedir ayuda» en su tarjeta de práctica.
  El pedido vive en su fila (`practice_games.pide_ayuda_at`, migración
  `practica_el_alumno_pide_ayuda`) y no en un mensaje suelto, porque quien
  entra después a mirar —el profe que recarga, supervisión, coordinación—
  también tiene que verlo. Lo hace cumplir el mismo trigger: el alumno lo
  enciende y lo apaga, y la hora la pone la base (pedir otra vez no la corre:
  el que pidió primero sigue primero); quien no es el alumno solo puede
  APAGARLO, nunca encenderlo a su nombre; mandarle una ayuda lo da por
  atendido, y reintentar la partida lo apaga.
  - Al profe (y a quien observa) la tarjeta se le marca **con texto**
    («🙋 Pide ayuda») además del borde, **sube al principio** de la grilla
    (`order: -1`: sin eso, con veinte alumnos el pedido queda abajo, fuera de
    la pantalla), la cuenta de arriba lo suma y se dice en voz una vez por
    pedido (`#practica-pedidos-aviso`). En el diálogo, «✔ Marcar como atendido» lo
    apaga sin mandar nada: muchas veces se ayuda de palabra, por la llamada.
  - Al alumno el botón le dice que pidió y le deja cancelar
    (`aria-pressed`), y cuando alguien lo atiende se le dice.
  - Comprobado impersonando roles (revertido): la hora que manda el
    navegador se ignora; pedir otra vez o jugar no la corre; la ayuda del
    profe lo apaga; el profe no lo puede encender; sí apagarlo; la alumna lo
    cancela; al reintentar se apaga.

- **El alumno le contesta a quien lo ayudó**: debajo de la ayuda, «💬
  Contestarle» (hasta 280 caracteres). Vive en su fila
  (`practice_games.respuesta`, `respuesta_at`, migración
  `practica_el_alumno_contesta`) y **no en el chat privado**: el chat es solo
  entre el alumno y su profe, y la ayuda la puede haber dado alguien de
  supervisión o coordinación, que tiene que leer la respuesta ahí mismo donde
  la mandó. El mismo trigger lo hace cumplir: solo el alumno la escribe, y
  solo si tiene una ayuda a la que contestar (el campo tampoco sale sin ella);
  la hora la pone la base; texto vacío la quita; quien no es el alumno no la
  toca; **una ayuda nueva, o quitar la ayuda, la borra**, porque contestaba a
  otra; reintentar también. Al profe le sale en la miniatura y en el diálogo,
  siempre por `textContent` —es texto que escribe un alumno—, y se dice en voz
  una vez por respuesta. Comprobado impersonando roles: sin ayuda no entra; la
  hora falsa se ignora y los espacios se recortan; jugar no la borra; el profe
  no la puede cambiar; 281 caracteres los rechaza el CHECK; la ayuda nueva, el
  texto vacío y el reintento la borran.
- **Una pista para todos a la vez**: arriba de «Tableros de los alumnos»,
  «📣 Pista para todos». Va **solo texto**: cada alumno va en una posición
  distinta, y una flecha dibujada en una señalaría otra cosa en las demás. Es
  **un solo update filtrado por la ronda** (`session_id`), no un bucle por
  alumno: la RLS decide a qué partidas llega (las del profe, o las que alcanza
  quien observa) y el trigger le pone a cada una quién la dio y apaga los
  pedidos de ayuda —no hizo falta migración—. La ayuda lleva `para_todos` y el
  alumno la lee «Pista de tu profe para toda la clase». **Reemplaza** la ayuda
  individual que tuviera cada uno, y la nota del campo lo dice. Se cuenta lo
  que QUEDÓ guardado («Le llegó a los 12 alumnos», «a 10 de 12»), porque con la
  ronda terminada la base la devuelve como estaba. Comprobado impersonando
  roles: el profe la manda a las dos partidas de una vez, cada una con su `de`,
  sin tocar las jugadas y apagando el pedido; una alumna no se la puede mandar
  a nadie.
  - El doble de `verificar-clase-registrada.js` cambiaba solo la PRIMERA fila
    de un update; ahora cambia todas las que cumplen el filtro, como la base.
    Con el de antes, «le llegó a los 2» se habría visto bien habiendo cambiado
    una sola.

Comprobado impersonando roles en SQL (revertido): el profe manda la ayuda y
queda con su `de`, pero sus cambios a jugadas, estado, intentos y reloj se
devuelven; el alumno no puede cambiarla y sí juega; al reintentar se borra; con
la ronda terminada no entra; otro profesor cambia 0 filas; una sin `jugadas` o
con una pista de 281 caracteres la rechaza el CHECK. Con supervisión
(`practica_ayuda_tambien_supervision`): con la clase abierta la supervisora ve
la ronda y la partida (y el nombre del alumno), su ayuda entra con su nombre y
sus cambios a jugadas y estado se devuelven; un profesor de otra academia ve 0
y cambia 0; cerrada la clase, la política de supervisión da falso.

**Al tocarlo, correr `node herramientas/verificar-todo.js practica-ayuda
sesion-curso clase-supervisor coordinacion`.** `verificar-practica-ayuda.js`
comprueba las pantallas del profe, de supervisión, de coordinación y del
alumno:
que el tablero del profe no mueva ni mande nada, que lo que se manda sea solo
la ayuda y a esa partida, que diga cuándo la base no la guardó, que la
presencia diga a quién mira y vuelva a nadie, que al alumno se le pinten las
flechas solo en su posición y en palabras, y que lo que él guarda nunca lleve
la ayuda. Está probado que falla de verdad: pintando las flechas en cualquier
posición y sin volver la presencia a nadie al cerrar, saltan cinco
comprobaciones; sin cargar la práctica para supervisión, o sin anunciar su
presencia, también.

Escape cierra el diálogo escuchando en todo el documento, no en el diálogo:
al mandar, el botón se desactiva mientras guarda y el foco se cae al `body`,
así que un Escape escuchado en el diálogo dejaba de cerrarlo.

### Táctica por tema: la vista previa y su botón

- **El tablero de la vista previa lo dibuja el mismo diagrama de ejemplo que los
  artículos** (`js/article-example-board.js`, que ahora exporta
  `window.ExampleBoard`). Estaba copiado dentro de `sesion.html`, y la copia ya
  se había separado del original por donde se separan siempre: dibujaba las
  piezas con el `font-size` fijo de 24 px del CSS —pensado para un tablero
  grande— dentro de casillas de 22 px, así que **la pieza era más grande que su
  casilla**; y no entendía el juego de piezas ilustrado, así que a quien lo
  tuviera elegido le salían aquí las de texto. El original **mide la casilla ya
  renderizada** y ajusta la pieza a ella. La vista previa dice además de quién
  es la jugada, que antes había que deducir de la posición.
- **"📥 Al tablero" y "❓ Preguntar" no son lo mismo, por eso son dos botones.**
  El primero transmite solo la posición, para explicarla; el segundo además abre
  la pregunta. Con un solo botón había que preguntar para poder enseñar el
  ejercicio, y entonces el alumno ya está contestando mientras se explica.
- **El rótulo de cada ejercicio va ARRIBA y sus botones DEBAJO**, como en el
  panel de Archivos y en el del plan de clase. Estaban en una misma fila, con el
  grupo de botones en `shrink-0`, y ahí está la trampa: **`shrink-0` y
  `flex-wrap` se contradicen** — el grupo crece hasta su ancho de contenido en
  vez de envolverse, así que el `flex-wrap` no llega a aplicarse nunca. La
  columna del profesor mide 320px fijos y los tres botones no caben: «❓
  Preguntar» quedaba 40 px FUERA del panel, cortado contra el borde y sin forma
  de apretarlo, y «ELO 1397» se partía en tres renglones para hacerle sitio. No
  daba ningún error — la lista se pintaba entera —, así que solo se descubre
  mirando la pantalla. `verificar-sesion-curso.js` mide ahora el rectángulo que
  calcula el navegador, no la clase; está probado que falla de verdad: con la
  fila de antes salta con 18 de 54 botones fuera.

**Al tocar la lección de curso de la clase, los visores o la vista previa de
Táctica, correr `node herramientas/verificar-sesion-curso.js`** (con el sitio en
localhost:8777, playwright y `npm install chess.js@0.10.3`). Existe porque
`sesion.html` está detrás del login **y** detrás del rol: `verificar-css.js` abre
las páginas sin cuenta y no ve nada de esto. Comprueba, en un navegador de
verdad, que al alumno no se le pinte ni un carácter de la lección **aunque su
fila de `game_state` traiga `shown_curso` puesta** (el resto de antes), que abrir
la lección no mande ni un `update`, que el botón mande la posición que está en
pantalla —contra el archivo de datos del curso, leído aparte— antes y después de
avanzar una jugada, y que en la vista previa **la pieza quepa en su casilla**
(se miden los dos en el navegador, no la clase ni el CSS).

### "Jalar un archivo a la clase" tiene las mismas tres acciones que Táctica

El panel de Archivos (`toggle-archivos-btn` en `sesion.html`) lista los PGN que
el profesor subió en `partidas.html` —cada partida de un `.pgn` con varias
queda en su propia fila de `archivos_pgn`, así que un archivo con varios
ejercicios ("Position 2, 1 Move", "Position 3, 1 Move"…) ya llega separado uno
por uno—. Antes solo tenía "Cargar" (la línea entera, jugada a jugada, con
`board.loadMoves`); ahora cada fila suma lo mismo que ya tenía Táctica:

- **👁 Vista previa**, con el mismo `renderTacticsPreviewBoard()` de Táctica —no
  una segunda copia— dibujando la posición de **salida** del PGN (la de
  `archivoStartFen()`, sacada del propio PGN en memoria: el header `FEN` si lo
  trae, o el inicio de siempre). No la posición final (`fen_final`, que sí vive
  en la base): la de salida es la que identifica al ejercicio y la que tiene
  sentido preguntar o practicar.
- **📥 Cargar**, **❓ Preguntar** y **🎯 Practicar** pasan las tres por
  `aplicarPosicionEnClase()`, como cualquier otra puerta que pone una posición
  en el tablero. `Cargar` **mandaba antes la línea entera reproducida con
  `board.loadMoves()`**, o sea la posición FINAL del PGN —jaque mate incluido
  cuando lo traía—, así que la clase veía el desenlace del ejercicio apenas se
  elegía el archivo, sin que se hubiera jugado ni una jugada delante de nadie.
  Ahora manda la misma posición de SALIDA que Vista previa: la clase arranca
  limpia, sin las variantes de la línea anterior colgando (eso ya lo hace
  `aplicarPosicionEnClase()` con `clearVariantTree()`), y la línea se juega en
  vivo desde ahí, jugada por jugada, con el mismo mecanismo de cualquier
  partida (`onMove` → `pushBoardState()`) — no con una reproducción instantánea
  que el resto de la clase no llega a ver. `Preguntar` calcula `expected_plies`
  del propio `move_count` del archivo (con el mismo tope de 6 que usa Táctica);
  `Practicar` inserta en `practice_sessions` con el nivel que esté elegido en
  la pestaña Practicar —el mismo insert que `start-practice-btn`, solo que con
  el fen del archivo en vez de `board.fen()`.

### La presentación de la clase

Para una charla o una capacitación, el profe muestra sus diapositivas **dentro
de la clase**: «📊 Presentación» (en «Tu material», la barra del profe; 📽️ es el Proyector) la pone arriba del
tablero para todos, y la pasa con ◀ ▶ (también con las flechas o Re Pág / Av
Pág en pantalla completa). Los alumnos la ven sin salir de `sesion.html`, junto
al tablero que sigue en vivo. Código en `js/clase-presentacion.js`.

**El profe elige cuál compartir**, de dos listas:

- **«Las del curso»** (`LISTA`): imágenes y `diapositivas.json` en
  `cursos/recursos/<curso>/presentaciones/<clase>/`, detrás del candado del
  worker; `deck` = `"<curso>/<clase>"`. De Formación Ajedrez están las seis
  sesiones virtuales: la Clase 1 es la presentación propia del profe (51
  láminas, transcritas a mano) y las sesiones 2 a 6 las arma
  `herramientas/curso-generar-formacion.py` con el mismo `.pptx` que se baja
  del curso (ver «Las presentaciones de Formación Ajedrez» abajo). Las láminas
  de la Clase 1 son imágenes: si cambia un dato que la lámina dice (horas,
  minutos, cantidad de sesiones), hay que volver a dibujarla además de
  cambiar el `texto`, o se ve una cosa y se lee otra (hoy las dibuja un script:
  ver «Las láminas dicen poco»). Así se rehicieron el mapa del
  curso, el cronograma, los dos recesos, la práctica y la tarea cuando el curso
  pasó a 6 sesiones virtuales de 4 horas, y se sumaron las 12 láminas visibles
  del PowerPoint del profe sobre el papel del árbitro y la planilla.
- **«Las tuyas»**: sube un PDF desde el mismo panel (PowerPoint y Google Slides
  lo exportan; un `.pptx` no, porque el navegador no sabe dibujarlo). pdf.js —el
  mismo de «📄 PDF»— dibuja cada página a 1600 px y se guarda en WebP (JPG si el
  navegador no hace WebP; desde el 23/11/2026 el partido es
  `js/pdf-diapositivas.js`, la misma copia que usan los seminarios de
  arbitraje: ver «Los seminarios de arbitraje» en permisos-y-roles.md) en el
  bucket privado `presentaciones`
  (`<profe>/<id>/<n>.webp`), con el texto de cada página en
  `presentaciones_profe.textos`. **Las imágenes se suben primero y la fila
  después**: una subida a medias no aparece en la lista, y lo que alcanzó a
  subir se borra. `deck` = `"subida/<id>"`, que cabe en el mismo CHECK.
  Tope: 200 páginas, 60 MB el PDF, 3 MB cada imagen.
- **En una diapositiva subida, el profe guarda la posición del tablero**
  («➕ Guardar aquí la posición del tablero», hasta 8 por diapositiva, en
  `presentaciones_profe.posiciones`, `{"<n>": [{nombre, fen}]}`): la arma antes
  con ✏️ Armar posición, 📄 PDF o jugando, y en la clase sale su «📥 Al tablero
  de la clase» como en las del curso. Se valida con `PosicionValida` al
  guardarla y otra vez al mandarla (`aplicarPosicionEnClase`).
- **Quién ve una subida lo decide la base**: la fila la ve su profe, quien
  administra y quien ve la clase MIENTRAS se está mostrando (la subconsulta
  pasa por la RLS de `game_state`); la imagen, su profe y, los demás, **solo la
  `n` que se está mostrando** (la política del bucket compara el nombre del
  archivo con `game_state.presentacion`). Comprobado impersonando: con la
  clase abierta y la 2 a la vista, la alumna ve la fila y solo `2.webp`, y no
  crea ni cambia presentaciones; el profe ve sus tres imágenes.
- La migración se aplicó sin `drop policy if exists` sobre `storage.objects`:
  con ellos, el aplicador de Supabase la cancelaba como destructiva.

- **Es la excepción consciente a «el material del profesor no es el de la
  clase»**: la lámina sí la ve todo el mundo, porque el profe la pone para eso.
  Lo que sigue siendo solo suyo va en `#presentacion-profe`: los botones, las
  notas de cada diapositiva, qué sigue y las posiciones.
- **Qué lámina se ve va en `game_state.presentacion`** (`{deck, n}` o null),
  no en un broadcast, por lo mismo que la vista: quien entra tarde o recarga
  ve la misma. La protege `protect_game_state_teacher_columns` y el CHECK
  `game_state_presentacion_forma` (envuelto en `coalesce`). Comprobado
  impersonando: la alumna cambia la fila y la presentación queda como estaba;
  el profe la cambia; `n` 0, 1.5 o "2", un `deck` con otra forma, un arreglo
  o sin `deck` se rechazan. Al cerrar la clase se limpia con lo demás.
- **Las láminas son imágenes con su texto**: cada una trae en
  `diapositivas.json` su título y su transcripción completa, que va en el
  desplegable «Leer el texto de la diapositiva» y se anuncia en `#clase-voz`
  al cambiar. Una imagen sola no la lee nadie que no la vea.
- **El texto de la diapositiva, solo para el profe y el Modo Adaptado**: el
  desplegable lo ve el profe; el alumno, solo con el Modo Adaptado (quien no
  ve la lámina y la escucha). Para los demás alumnos estorbaba: leían el texto
  de abajo en vez de mirar la lámina, y en el celular ocupaba lugar. Lo decide
  el CSS (`.texto-del-profe` en la tarjeta, que pone `pintarPresentacion`), y
  el aviso en voz solo dice «Su texto está debajo de la imagen» a quien lo
  tiene.
- **Viven con el material del curso** (`cursos/recursos/<curso>/presentaciones/<clase>/`),
  detrás del candado del worker: la ve quien tiene el acceso a la Academia.
  Si no lo tiene, la tarjeta lo dice en vez de quedar vacía.
- **La sesión de AHORA, y en el encabezado, no solo en la cookie.** El
  10/11 y el 11/11 la tarjeta quedó en blanco con «No se pudo abrir la
  presentación. Revisa tu conexión», con la conexión bien. El worker
  contestaba 401 al `diapositivas.json`, por dos causas:
  - una clase dura horas y el token una: `sesion.js` guarda la sesión al
    arrancar y no la actualiza, y escribir la cookie con esa sesión vencida
    (`SesionCursos.guardar`) la BORRA (la Sesión 4 de los asesores);
  - en un perfil de Chrome la cookie no llegaba NUNCA, ni recargando ni
    abriendo la dirección a mano, a un profe con el acceso vigente. En los
    registros de Supabase se veía: el worker no le preguntaba nada por esa
    cuenta.

  Ahora, antes de pedir el `diapositivas.json` y cada lámina del curso,
  `pedirDelCurso` pide la sesión con `SesionCursos.renovar()`
  (`js/supabase-client.js`), que la renueva si venció y escribe la cookie, y
  manda el token también en `Authorization: Bearer` (el worker lo acepta
  igual que la cookie y, si vienen los dos, gana el encabezado: `tokenDe` en
  `worker.js`). Si el worker igual dice 401, `renovar(true)` pide un token
  nuevo y se intenta una vez más. Las imágenes del curso se bajan igual y se
  muestran como `blob:` (un `<img src>` solo puede llevar la cookie); cuál es
  lo dice `data-archivo`. Lo que siga fallando (salvo «sin acceso» o «ya no
  existe») se reintenta solo a los 3, 6, 12, 24 y después cada 30 segundos, y
  en el acto al volver la conexión (`online`); el aviso dice que se venció la
  sesión, no que falló la conexión. Las lecciones del curso en la clase
  también renuevan la cookie. Lo prueban `verificar-clase-presentacion.js`
  (4a, con el `SesionCursos` de verdad sobre el doble, y 6b) y
  `verificar-worker.js`.
- **Al alumno se le pide SOLO la lámina que se ve**; al profe, también la
  siguiente (para pasar sin esperar). Las siguientes son, entre otras, las
  respuestas de la práctica y del quiz.
- **Las posiciones de una lámina pasan por `aplicarPosicionEnClase()`**:
  «📥 Al tablero de la clase», «❓ Preguntar» (solo si la lámina dice cuántas
  jugadas, `jugadas`) y «🎯 Practicar» (solo si la partida no terminó en esa
  posición: practicar un mate ya dado no tiene sentido). Cada FEN se copió de
  la lámina y se comprobó con chess.js y `PosicionValida`; en «Rey y alfil
  contra rey» el alfil de c3 da jaque al rey de f6, así que la posición solo
  es legal con turno de las negras, y así quedó.
- **Los ecos de Realtime no devuelven atrás al profe**: si pasa tres láminas
  seguidas, los ecos de las dos primeras llegan después. Durante 3 segundos
  después de mandar, su pantalla solo acepta lo que mandó.
- **En el proyector** la lámina va a la izquierda y el tablero a la derecha
  (dos tercios y un tercio), sin los botones del profe ni el desplegable: al
  mandar una posición al tablero no se pierde la lámina.
- En el celular de control remoto también se ve con ◀ ▶: sirve para pasar las
  láminas desde el celular.

#### La vista limpia de los alumnos

Con una presentación en pantalla, «🧹 Vista limpia para los alumnos» (en la
tarjeta, junto a ◀ ▶) deja a cada alumno como el proyector: la diapositiva a la
izquierda, el tablero a la derecha y el chat abajo, a lo ancho. Las preguntas,
las prácticas y el aviso del elegido ya eran ventanas al frente; en la vista
limpia también lo son el calentamiento y la competencia de ejercicios (lo que
el alumno tiene que HACER le sale encima, debajo de una pregunta).

- **Va en la misma columna**: `presentacion.limpia = true` (el CHECK solo mira
  `deck` y `n`, y el trigger protege la columna entera). Pasar la diapositiva o
  elegir otra presentación la deja como estaba; quitar la presentación la
  apaga.
- **Lo hace la clase `.vista-limpia` en `<html>`** (`pintarVistaLimpia`), solo
  para alumnos: al profe, al proyector, al control remoto y a quien supervisa
  no se les aplica. Con el Modo Adaptado tampoco (lo dice el selector del CSS):
  quien usa lector de pantalla no gana nada con esconder cosas.
- **Por LISTA NEGRA, al revés que el proyector**: esconde el encabezado, las
  migas, el pie, lo de arriba de la sección (título, franja de estado), la
  columna lateral y la lista de jugadas. En el proyector se esconde por lista
  blanca para que no se cuele una herramienta del profe; aquí el riesgo es el
  contrario —que el alumno no vea algo que le piden—, así que una herramienta
  nueva para él aparece sola.
- Si la diapositiva no se puede abrir (sin acceso, borrada), la vista limpia se
  quita: no se deja al alumno con un recuadro vacío y nada más.
- En el celular es una columna: la diapositiva, el tablero y el chat.

#### En pantalla completa, el tablero de la clase en pequeño

A pantalla completa (⛶ de la tarjeta) la lámina tapa el tablero, y el profe
muchas veces explica ahí. Abajo a la derecha sale el tablero en pequeño, y la
lámina se corre a la izquierda para dejarle su lugar.

- **Es una COPIA de `#chessboard`** (`copiarTableroMini`), que se vuelve a
  copiar con cada cambio: un `MutationObserver` sobre el tablero, solo mientras
  dura la pantalla completa. Copiarlo y no dibujarlo aparte es lo que hace que
  muestre exactamente lo mismo: la posición, la jugada que está mirando el
  profe, sus flechas, el lado y las piezas ocultas. A la copia se le quitan
  los `id` (no puede haber dos `#chessboard`) y no se puede tocar ni enfocar;
  la pieza se vuelve a medir sobre su casilla, que es más chica.
- Cada quien lo oculta o lo muestra con «♟ Ocultar el tablero» / «♟ Ver el
  tablero»; se recuerda en el aparato (`localStorage`).
- Sobre el fondo oscuro, los textos de la tarjeta van en claro: antes eran
  gris oscuro y no se leían.

#### La pantalla completa para todos

Con una presentación en pantalla, «⛶ Pantalla completa para todos» (en la
tarjeta, junto a 🧹) le pone la diapositiva a pantalla completa a cada alumno,
con el tablero de la clase en pequeño, hasta que el profe la quita con el mismo
botón («⛶ Quitar la pantalla completa a todos»). Es para que todos miren la
lámina y nada más mientras el profe explica algo puntual.

- **Va en la misma columna**: `presentacion.completa = true`, como `limpia`
  (el CHECK solo mira `deck` y `n`, y el trigger protege la columna entera).
  Pasar la diapositiva o elegir otra presentación la deja como estaba; quitar
  la presentación la quita.
- **El navegador no deja abrir la pantalla completa de verdad sin un toque de
  la persona**: un `requestFullscreen()` que llega por Realtime se rechaza. Por
  eso la tapa la pone el CSS (`.presentacion-forzada` en `<html>`: la tarjeta
  `position: fixed` sobre toda la ventana, sin el encabezado), que funciona en
  el acto, y la de verdad se pide con el primer toque o tecla del alumno.
- **La de verdad es la de TODA la página, no la de la tarjeta**: con la tarjeta
  a pantalla completa, lo que está fuera de ella no se ve, y una pregunta o una
  práctica que el profe lance quedaría escondida. Así le siguen saliendo
  encima (z-50 contra 48 de la tapa), y el calentamiento y la competencia
  también, como en la vista limpia.
- **Al quitarla se sale también de la de verdad** (`exitFullscreen()` no pide
  toque). Si el alumno sale con Esc, la tapa sigue: la quita el profe.
- Al profe, al proyector y a quien supervisa no se les aplica; con el Modo
  Adaptado tampoco (lo dice el CSS), por lo mismo que la vista limpia.
- Se le dice en voz: «Tu profe puso la presentación en pantalla completa…».
- **También desde el control remoto** (`sesion.html?control=1`): la tarjeta
  de la presentación ya salía ahí con sus botones, así que el mismo botón la
  pone y la quita desde el celular. En el control remoto los botones de la
  presentación miden 44 px de alto para el dedo (antes 28).

#### El chat con el profe, en la pantalla completa

La pantalla completa del profe tapa todo lo de abajo, también el chat, y el
alumno se quedaba sin cómo preguntar. Con ella puesta, la tarjeta le muestra
«💬 Preguntar al profe», que abre su chat privado encima de la diapositiva,
abajo a la izquierda (el tablero pequeño queda a la derecha).

- **Es el MISMO `#chat-caja`**, puesto encima por el CSS (`.chat-flotante` en
  `<html>`, z-49: encima de la tapa y debajo de las preguntas), no una copia:
  los mensajes, el envío y lo que decide la RLS son los de siempre.
- Al abrirlo, el cursor queda en el cuadro para escribir. Se cierra con el
  mismo botón («Cerrar el chat») o con Esc. Al quitar el profe la pantalla
  completa, se cierra solo.
- **Si el profe contesta con el chat cerrado, el botón lo dice** («Tu profe te
  respondió», en amarillo): `renderChatMessages` avisa con el evento
  `chat-clase-pintado` quién mandó el último. Lo que ya estaba al entrar no
  cuenta como nuevo.
- **Con el celular parado y el chat abierto, la lámina deja de estar girada**:
  el chat va derecho, ARRIBA y a lo ancho, y la lámina queda debajo, sin
  girar y sin el tablero pequeño. Al principio el chat se giraba con la
  lámina, y en un celular de verdad salió mal: para escribir se abre el
  teclado, la pantalla se achica, y la lámina girada (medida con `100dvh`)
  quedaba en la mitad de arriba, con la página asomándose debajo. Escribir
  de lado tampoco es cómodo. Arriba, el teclado (que sale abajo) nunca tapa lo
  que se escribe. El chat trae su propio «✕ Cerrar el chat», porque el de la
  tarjeta queda tapado por él.
- **La lámina girada se mide con JavaScript**: `medirVentana()` pone
  `--ventana-alto` y `--ventana-ancho` con `innerHeight`/`innerWidth` en cada
  `resize`, y otra vez al cerrar el chat, que además vuelve la página arriba
  (el celular pudo correrla para mostrar el cuadro de escribir).
- **Un fondo que se sale de la tarjeta para todos lados** (`box-shadow` de
  200vmax): si por lo que sea la tarjeta queda más chica que la pantalla, la
  página de abajo no se asoma. Y `overflow: hidden` también en `<html>`, no
  solo en `<body>`.
- En la prueba, el mensaje nuevo se mete ADELANTE en la tabla del doble: la
  base lo devuelve del más nuevo al más viejo (`order desc`) y el doble no
  ordena.

#### La pantalla completa en el celular, de lado

En el celular parado, la diapositiva (que es ancha) quedaba como una franja
chica en medio de la pantalla negra, con el tablero pequeño de 107 px. Ahora se
pone de lado:

- **Donde el navegador deja, se gira la pantalla de verdad**:
  `screen.orientation.lock("landscape")` apenas entra a la pantalla completa
  de verdad (`pantallaCompletaDe`), solo en pantallas táctiles, y se suelta al
  salir. Solo funciona YA en pantalla completa, y en el iPhone no funciona.
- **Donde no, la gira el CSS**: con el celular parado (`orientation: portrait`
  y hasta 767 px de ancho), la tarjeta se rota 90° desde su esquina de arriba
  a la izquierda, con el ancho de la tarjeta igual al alto de la pantalla
  (`100dvh`) y al revés. El alumno pone el celular de lado y la ve derecha. Si
  el celular gira solo (o lo giró el `lock`), la regla deja de aplicarse sola.
- Con el celular acostado (poca altura), la lámina y el tablero pequeño
  aprovechan casi todo el alto.
- **Las piezas del tablero pequeño se salían de su casilla**: la copia
  heredaba el interlineado de la casilla grande (`text-3xl`, 36 px) en una de
  12 px, y la pieza quedaba corrida y cortada contra el borde. Ahora la casilla
  de la copia lleva interlineado 1, y la medida se vuelve a tomar si la
  ventana cambia (al girar el celular): medida una sola vez, quedaba con el
  tamaño de antes.

#### La pizarra de la presentación

«✏️ Pizarra» (junto a ◀ ▶) deja al profe dibujar ENCIMA de la diapositiva:
lápiz, línea, flecha, círculo y resaltador, en seis colores, con borrador,
«Deshacer» y «Borrar todo». Toda la clase (alumnos, proyector, quien supervisa)
ve las mismas marcas. Código en `js/clase-pizarra.js`.

- **Las marcas van en la misma columna**: `game_state.presentacion.trazos`, no
  en un broadcast, por lo mismo que la lámina: quien entra tarde o recarga la
  ve CON sus marcas. Quién la cambia ya lo decidía
  `protect_game_state_teacher_columns`; el CHECK `game_state_presentacion_tamano`
  le pone tope (60 000 caracteres; el navegador corta en 30 000 y 60 marcas),
  porque la fila de `game_state` viaja entera por Realtime con cada jugada.
  Comprobado impersonando al profe dueño de la fila: 70 000 se rechaza y unas
  marcas normales entran. (Sin sesión el trigger devuelve la columna vieja
  antes del CHECK, así que esa prueba no sirve para el tope.)
- **Cada trazo es `{h, c, p}`**: herramienta, color (por nombre, no un color
  libre) y puntos de 0 a 1000 sobre el ancho y el alto de la IMAGEN. El SVG va
  encima con el viewBox de la imagen y `preserveAspectRatio="xMidYMid meet"`,
  el mismo «contain» de la `<img>`: la marca cae en el mismo punto de la lámina
  en la computadora, el celular, el proyector y a pantalla completa (lo mide el
  verificador). Lo que llega de la base se dibuja solo si tiene esa forma
  (`Pizarra.limpiar`), con `createElementNS`, nunca con `innerHTML`.
- **Se manda al soltar cada trazo**, no a cada movimiento del dedo. Los envíos
  de `mostrarPresentacion` van de a uno y en orden (el último gana): tres rayas
  o tres láminas seguidas no dejan una vieja en la base. Un trazo de lápiz muy
  largo sigue en otro, pegado, para no pasar de 200 puntos.
- **Las marcas son de la diapositiva**: al pasar a otra se van; al volver, el
  profe las trae de nuevo (las recuerda su pantalla mientras dure la página, y
  `mostrarPresentacion` sin `trazos` se lleva las de la lámina). Al cerrar la
  clase se limpian con la presentación.
- **Solo recibe el puntero mientras el profe dibuja** (`pointer-events`); al
  alumno nunca. Para quien usa lector de pantalla, «Tu profe está marcando la
  diapositiva» en `#clase-voz` la primera vez en cada lámina.
- **Colores medidos**: rojo, azul, verde y negro contra el blanco de la lámina y
  el blanco contra el negro (para láminas oscuras), 3:1 como mínimo (lo mide el
  verificador). El amarillo es para el resaltador, que va debajo de lo que
  resalta. Cada botón de color dice su nombre.

#### Las notas del profe en cada diapositiva

Debajo de la diapositiva, «📝 Tus notas de esta diapositiva (solo las ves tú)»:
recordatorios que el profe escribe y edita (qué preguntar, qué ejemplo dar,
cuánto tiempo), en las presentaciones del curso y en las suyas. Las notas que
ya traía el curso (`notas` de `diapositivas.json`) siguen arriba, aparte.

- **Van en `presentacion_notas`** (`profesor_id, deck, n`), con la misma forma
  de `deck` que el CHECK de `game_state`. Cada política es
  `profesor_id = (select auth.uid())` y nada más: **ni quien administra las
  ve** — son apuntes personales, no un dato del alumno. Comprobado
  impersonando: el profe que la escribió la ve; otro profe, quien administra y
  un alumno ven 0, y el otro profe no la cambia.
- Se guarda sola 1,5 s después de dejar de escribir, al salir del cuadro y al
  pasar de diapositiva (en la que era), y con «Guardar la nota». Vaciarla la
  borra. Borrar una presentación subida borra sus notas.
- Van dentro de `#presentacion-profe`: no salen en el proyector.

**Una presentación nueva del curso**: sus imágenes (`01.webp`…, 1600 × 900) y su
`diapositivas.json` en su carpeta, y una línea en `LISTA` de
`js/clase-presentacion.js` con el MISMO título del JSON (lo revisa el
verificador). Las imágenes se sacan del `.pptx` con LibreOffice (a PDF) y
PyMuPDF (cada página a 1600 px de ancho, WebP calidad 80).

#### Las presentaciones de Formación Ajedrez

Las sesiones 2 a 6 no se transcriben a mano: `presentacion()` de
`herramientas/curso-generar-formacion.py` arma el `.pptx` de cada sesión desde
el JSON del curso con el estilo de la Clase 1 del profe (franja azul, letra
grande, una idea por diapositiva), y `presentacion_de_clase()` lo pasa a
imágenes con el texto de cada diapositiva, sus notas y las posiciones de sus
ejercicios. Así el `.pptx` que se baja y la presentación de la clase en vivo
tienen las mismas láminas, en el mismo orden, y cambian juntas al volver a
generar. Las imágenes de la clase en vivo, en cambio, las dibuja
`herramientas/formacion-laminas.js` con poco texto (ver «Las láminas dicen
poco»): el `.pptx` sigue siendo el material completo para leer.

- **Nada por debajo de 22 pt en las listas** (20 en lo que no se puede
  partir): lo que no cabe se parte en una diapositiva «(continuación)», nunca
  se achica hasta no leerse en un proyector. El tamaño se mide con la métrica
  de Carlito (la de Calibri), no a ojo.
- **Cada sesión trae**: portada, objetivos, cronograma, un tema por
  diapositiva con su fuente al pie, recesos (los del cronograma), cada caso en
  dos (la situación para discutir y la decisión), la práctica, los ejercicios
  —con tablero si traen posición, dibujado con `herramientas/lib/tablero-png.js`,
  que usa las piezas del sitio— y sus respuestas, el quiz y sus respuestas, y
  la tarea.
- La Clase 1 lleva `"presentacion_clase": "propia"` en el JSON: el generador no
  la toca. Sus láminas las dibuja `herramientas/formacion-laminas.js` (ver
  «Las láminas dicen poco»).

#### Las láminas dicen poco

Las láminas de la Clase 1 eran imágenes hechas a mano con casi todo lo que el
profe decía escrito: 88 palabras de promedio, 40 de 46 por encima de 60. En un
proyector no se leían, y quien las leía no escuchaba. Se rehicieron con una
idea por lámina, dibujos en vez de frases y el detalle en las `notas`:

- **Lo que se ve** está en `herramientas/datos/formacion-laminas-clase-01.js`,
  una entrada por lámina, y lo dibuja `node herramientas/formacion-laminas.js
  clase-01` (HTML a 1600 × 900, sacado en WebP con Chromium). El título sale
  del `titulo` del JSON y los tableros, de sus `posiciones`: no hay una
  segunda copia que se separe de lo que se dice en voz o se manda al tablero.
- **Lo que sale de la lámina va a las `notas`** (solo las ve el profe), y el
  `texto` sigue con la transcripción completa, para el Modo Adaptado y la voz.
- Una lámina sigue siendo la misma lámina: al rehacerlas se mantuvieron las
  46 y su número, porque la clase en vivo y su verificador las nombran por
  número. Una lámina nueva se puede sumar, pero corre las de atrás: se agrega
  en los datos y en el JSON a la vez y se suben los números de
  `verificar-clase-presentacion.js`. Así entró la 14, «¿En qué se apoya el
  árbitro para decidir?» (la versión de los jugadores, la planilla, el
  tablero y el reloj), después de las sanciones, y la 23, «¿Cuándo cuenta una
  jugada?» (hecha al soltar la pieza, 4.6 y 4.7; completada al presionar el
  reloj, 6.2.1), antes de las jugadas ilegales, y la práctica en salas pasó a
  cuatro estaciones (una por sala: las 8 posiciones, dictado de planilla, juego
  de roles de un reclamo y los casos del laboratorio, láminas 41 a 47, con lo
  que el profe manda a cada sala en las notas): la Clase 1 tiene 51. La tabla
  de finales suma el abandono (5.1.2) y la planilla, cómo se anota el
  resultado (1-0, 0-1, ½-½). Una tabla de más de 8 filas se dibuja con las
  filas más juntas, no con letra más chica.
- **Las sesiones 2 a 6 también** (`formacion-laminas-clase-02.js` a `-06.js`,
  una entrada por diapositiva del JSON que arma `curso-generar-formacion.py`).
  Ahí el `diapositivas.json` lo sigue escribiendo el generador del curso: si
  la sesión tiene sus datos, no pasa por LibreOffice y llama a
  `formacion-laminas.js` al final. Si el curso cambia y una sesión gana o
  pierde láminas, el dibujo falla («Hay N láminas en los datos y M en
  diapositivas.json») hasta que se ajusten sus datos: mejor eso que una lámina
  corrida que dice lo de la vecina. Las notas que se escriben a mano (como las
  de la Clase 1) no sirven en esas sesiones, porque el generador reescribe el
  JSON; ahí el profe tiene el `texto` completo debajo de la lámina.
- **El .pptx que se baja es el que se proyecta.** Lo arma
  `herramientas/formacion-pptx.py` con las mismas láminas: una imagen por
  diapositiva (en JPEG: PowerPoint viejo y LibreOffice no abren WebP dentro de
  un .pptx; en PNG la Clase 1 pesaba 13 MB, así pesa 5), las `notas` en las
  notas del orador y el `texto` como texto alternativo de la imagen. Antes el
  .pptx salía de `presentacion()`, con todo el texto del curso, y se quedó
  viejo sin que nada fallara: el lunes 12 de octubre la Clase 1 se dio con las
  51 láminas nuevas y lo que se bajaba era el PowerPoint del domingo, con
  otra cantidad de diapositivas. El generador del curso lo llama al final; para
  volver a armar solo el PowerPoint, `python3 herramientas/formacion-pptx.py
  clase-01`. En el Asunto del archivo queda la huella (sha-256 de
  `diapositivas.json` y de las imágenes), y `verificar-formacion-pptx.py` la
  vuelve a calcular, junto con una diapositiva por lámina y las notas: lámina
  vuelta a dibujar sin su .pptx, falla. Las fechas van fijas, también las del
  zip, para que el mismo contenido dé el mismo archivo.
- El cronograma reparte sus filas en dos columnas, las que sean.
- Las marcas de color (verde, rojo, ámbar, azul) llevan siempre su palabra y
  su signo (✓, ✗, =, →); los colores de texto se midieron contra su fondo.
- `verificar-formacion-laminas.js` cuenta las palabras que se ven (tope 65; 90
  una tabla), que cada tablero tenga su posición y que las imágenes estén al
  día: el generador deja una huella de los datos, del generador y del JSON, y
  si alguien cambia una lámina sin volver a dibujarla, falla.
- Hace falta LibreOffice y PyMuPDF; sin ellos se avisa y el resto del curso se
  genera igual. `verificar-formacion.js` revisa que cada sesión virtual tenga
  su presentación de clase, que se ofrezca en la clase, que traiga los casos
  de la sesión y sus posiciones.

**Al tocar esto, correr `node herramientas/verificar-todo.js clase-presentacion`.**
Comprueba cada posición con chess.js, que cada lámina tenga su imagen y su
texto, que el trigger proteja la columna, y en el navegador al profe (◀ ▶, los
ecos viejos, «Al tablero de la clase», Practicar solo donde corresponde, el
tope de la última), a la alumna (la ve al entrar, la sigue, se le dice en voz,
no se le piden las siguientes, una forma mala no se muestra, cabe en el
celular), al proyector (la lámina al lado del tablero, sin lo del profe) y las
la vista limpia (el profe la enciende y la apaga, a él no se le aplica, la
alumna queda con la diapositiva, el tablero y el chat en su lugar, el
calentamiento encima y las preguntas más arriba, el Modo Adaptado la anula, en
el celular cabe), la pantalla completa para todos (el profe la pone y la quita, a
la alumna le tapa la ventana sin tocar nada y con su primer toque pasa a la de
verdad de toda la página, las preguntas encima, al quitarla sale), el tablero en pequeño a pantalla completa (copia la jugada
y la flecha en vivo, no tapa la lámina, se oculta y se muestra) y las subidas con un PDF de verdad armado en la prueba y un Storage de mentira
(`opciones.extra` del doble): una imagen por página en su carpeta, la fila
después de las imágenes y con el texto de cada página, elegirla, guardar y
quitar una posición, borrarla (antes la quita de la clase), y a la alumna solo
se le firma la que se ve.
Está probado que falla de verdad sin la guardia de los ecos, adelantándole
láminas a la alumna (las del curso y las subidas), sin la línea del trigger y
guardando la fila antes de subir las imágenes, sin poner el calentamiento al
frente en la vista limpia, sin la tapa fija de la pantalla completa para todos o sin
salir de la de verdad al quitarla, aplicándosela también al profe y sin volver a
copiar el tablero en pequeño cuando cambia.

#### Los desempates, con ejemplos resueltos

La Sesión 3 explicaba el Buchholz y el Sonneborn-Berger con los puntos de los
rivales sueltos («los rivales de Ana terminaron con 3, 2½, 4…»): se entendía la
suma, pero no de dónde salían esos números ni qué pasa con una ronda libre, que
es lo que más se reclama en la Etapa Regional (con número impar, alguien queda
libre cada ronda). Pedido del dueño (28/10): ejemplos prácticos, en cuadros
cruzados. Entraron cinco láminas (10 a 14), después de «Sonneborn-Berger y
encuentro directo»:

- **Un suizo de 7 jugadores a 4 rondas**, con su cuadro (rival, color y
  resultado de cada ronda, Pts, BH-C1, BH y SB). Mateo y Camila empatan en 3 y
  en Buchholz (9); la ronda libre de Camila cuenta como 2 y no como 3 (el rival
  ficticio tiene los puntos del jugador, con tope de la mitad de las rondas,
  C.07 art. 16), y el corte 1 los separa (8 y 7½). El SB tampoco los separaba
  (6¼ cada uno) ni el encuentro directo (tablas). Y el error común, en su
  lámina: contar la libre como 0 (7) o con sus 3 puntos (10).
- **Un todos contra todos de 6** con tres empatados en 3½ que se ganaron en
  círculo: el encuentro directo da 1 a cada uno y no separa; decide el SB (7½,
  7¼ y 7). Que Irene le ganara a Julián ya no cuenta.

**Ningún número está hecho a ojo.** Las rondas del suizo las dio bbpPairings (el
Sistema holandés de Pareo Integral) y los desempates, `js/pareo/desempates.js`.
El cuadro vive **una sola vez**, en el tema del curso (`cuadro` en
`formacion-ajedrez.json`: `cab`, `filas`, `resaltar`, `nota`), y de ahí lo
toman la lámina (tipo `cruzado` de `formacion-laminas.js`, que lo lee del curso
en vez de copiarlo), el cuadernillo (una tabla que no se parte entre páginas) y
la página del curso. Como la lámina lee del curso, lo leído entra en la huella
(`lib/formacion-huella.js`): si cambia el cuadro, la imagen queda vieja y falla.
Las filas de los empatados van en negrita y con fondo, y lo dice la clave: el
color no va solo. En un cuadro cruzado las casillas son datos («5n ½», un
puesto), no frases: `verificar-formacion-laminas.js` cuenta sus encabezados,
los nombres, la nota y la clave, con el tope de una tabla (90).

`node herramientas/verificar-formacion-desempates.js` arma cada torneo DESDE el
cuadro (las casillas de cada ronda, la tabla de Berger) y recalcula todas las
columnas con el motor; el suizo pasa además por el comprobador de bbpPairings
(FPC). Probado que salta: un Buchholz con la libre contada con 3 puntos, una
casilla con el color cambiado, un resultado cambiado en el todos contra todos y
los empatados mal resaltados.

**Sin sorteo: para un puesto que clasifica, el desempate se juega** (pedido del
dueño al revisar la lámina 9, 28/10). El curso ya no enseña el sorteo como
último desempate: propone que, cuando el puesto da un título, una medalla o un
cupo a la etapa siguiente, las bases fijen primero un desempate jugado (dos
rápidas y, si siguen iguales, un armagedón, que siempre da un ganador) y que
los demás puestos usen la lista. Es una propuesta del curso, no una regla de la
FIDE (el C.07 deja el sorteo al final de la lista): por eso se dice «se
propone» y que va en las bases. Cambió en la Sesión 3 (el tema, la lámina 9,
la pregunta 5 del quiz y su respuesta, y la del Kahoot, actualizada también en
la base con `formacion-cuestionarios.js`) y en el caso integrador 2 de la
Sesión 5. El sorteo de colores y el de los números al empezar no se tocan, ni
las opciones incorrectas del Kahoot que lo nombran. Los textos se acortaron
para que ni el tema ni el quiz se partan en otra lámina: una lámina de más
corre la práctica y sus claves.

**Relámpago es menos de 10 minutos** (pedido del dueño, 29/10, después de
avisarle que el apéndice B.1 de la FIDE dice «10 minutos o menos»). El curso
cuenta los 10 minutos justos como rápidas: relámpago es menos de 10 y rápidas,
de 10 a menos de 60. Cambió en la Sesión 3 (el tema, la lámina 5, el caso 1, el
ejercicio 1 y su clave, y la pregunta del Kahoot de los 10 minutos, también en
la base) y en la explicación de la prueba final. La fuente del tema y la del
Kahoot dicen que los 10 minutos justos van por criterio del curso, para que
nadie crea que es la letra de la FIDE.

**El calendario de un todos contra todos, paso a paso.** La práctica de la
Sesión 3 suma ocho pasos de opción múltiple (ejercicios 10 a 17, láminas 56 a
63): cómo se reparten los números, cuántas rondas y partidas, qué número queda
fijo en la tabla de Berger, las rondas 1, 2 y 3 con sus colores, y qué se hace
con 5 jugadores. Son los primeros ejercicios de la sesión que se eligen en
lugar de escribirse: el ejercicio lleva `opciones` y `correcta` (índice) en el
curso; `curso-generar-formacion.py` escribe las opciones en la lámina, el
cuadernillo, el PDF de ejercicios y la página (`enunciado()`), y
`formacion-practicas.js` las manda a la clase como pregunta de opciones con la
correcta en `practica_claves`, que corrige la base como las de la Sesión 1. Las
láminas de los pasos leen la pregunta y las opciones del curso (sin la
correcta marcada) y la huella cuenta lo que leen. `verificar-formacion-desempates.js`
compara cada ronda que el curso da por buena con `T.berger()` del motor de
Pareo Integral; probado que salta con una ronda cambiada, el rival del 6
equivocado y una ronda mal escrita en la respuesta. La práctica empieza igual
en la 46: las láminas 46 a 55 no se movieron, así que sus claves solo se
actualizaron (migración `formacion_sesion3_pasos_todos_contra_todos`, un upsert
sin borrar nada).

Las láminas nuevas corrieron la práctica de la Sesión 3 de las láminas 41-50 a
las 46-55, y sus claves van por número de lámina: la migración
`formacion_sesion3_ejemplos_desempate` las vuelve a sembrar y se niega si hay
respuestas guardadas de esa práctica (cuelgan de las claves con `on delete
cascade`: borrarlas las borraría). Al aplicarla no había ninguna. Se aplicó
pegada en el editor SQL de Supabase (el 28/10: la aprobación de `apply_migration`
no le llegaba al dueño en la app y se cancelaba sola al minuto), así que no
figura en la lista de migraciones de Supabase; el archivo de
`supabase/migraciones/` es lo que se corrió, y se comprobó en la base que las
claves quedaron en las láminas 47 a 55. Para agregar
o quitar láminas en una sesión con práctica: los datos, el curso, la práctica
y las claves, juntos.

**La Sesión 5: acreditación, congresillo y materiales.** Pedido del dueño
(15/11/2026, para la clase del día siguiente): explicar uno a uno los
requisitos de la acreditación con la Boleta Oficial, qué se revisa en cada
congresillo técnico y qué se puede y qué no, y un simulacro de materiales.
Entraron ocho temas después de «Logística antes del torneo», cada uno con sus
artículos de la Normativa PJDE 2026 (2.a, 17, 18, 27 a 30, 33 a 35, 59, 60,
66, 81, 85, 86 y 90), y la logística del cronograma pasó de 35 a 45 minutos
(el método, de 35 a 25). Para que el receso siguiera después de la logística
y no a la mitad de los temas, un tema puede llevar `"receso_despues": true`
(`presentacion()` de `curso-generar-formacion.py`). La sesión pasó de 25 a 33
láminas; la práctica, de las 17-20 a las 25-28, y la migración
`formacion_sesion5_acreditacion_congresillo` vuelve a sembrar sus claves con
la misma guarda que la de la Sesión 3. El ejercicio de materiales ahora cuenta
mesas dobles (40 estudiantes: 20 partidas, 10 mesas dobles).
Se aplicó el 15/11 con `apply_migration` (versión `20261115173251`), sin
respuestas guardadas de esa práctica, y se comprobó que las claves quedaron en
las láminas 26 a 28. Se aplicó sin su comentario de cabecera, así que el
archivo es solo el SQL aplicado (su md5 es el de la base); el porqué está acá.
El esquema no cambió (el retrato dio la misma huella), solo su `# al-dia-con:`.
Al aplicarla, la base ya tenía cuatro migraciones más que el repositorio
(689 contra 685): la huella del punto de restauración no coincide, y no es
por esta.

- **Generado en Windows**: las láminas se dibujaron con Segoe UI Emoji (no
  había Noto Color Emoji), así que los íconos de la Sesión 5 tienen otro
  estilo que los de las demás. La huella se calcula sobre el texto: con
  `core.autocrlf` los archivos quedan en CRLF y la huella sale distinta de la
  del CI, así que se generó con el worktree en LF
  (`git -c core.autocrlf=false reset --hard` después de `git rm -r --cached .`).
  `archivos-catalogo.js` también cuenta kB distintos con CRLF.
- **El simulador de logística, como material de la sesión**: el Excel del
  simulacro (mesas dobles, tableros, relojes, sillas y árbitros a partir de
  los inscritos de cada torneo) va en `extras` de la lección 5, con el botón
  «🧮 Simulador de logística del torneo (Excel)», detrás del mismo candado que
  el resto de `cursos/recursos/`. Lo arma
  `herramientas/formacion-simulador-logistica.py` (openpyxl y Pillow): las
  cuentas son fórmulas, así que Excel las calcula al abrirlo y openpyxl no
  guarda ningún resultado. Viene cargado con los 16 torneos de la Regional de
  Alajuela 2026 (74 mesas dobles y 142 tableros en el turno más cargado,
  comprobado abriéndolo en Excel). Excel no tiene marca de agua detrás de las
  celdas: la de Ajedrez Integral (tomada de `herramientas/lib/marca-agua.js`)
  va como imagen en Instrucciones y en Resumen, a la derecha de lo que se usa,
  y escrita en el pie de cada hoja al imprimir.
- **La sala, el salón virtual y la mesa** (pedido del dueño, 15/11/2026):
  cuatro láminas después de «Calcular los materiales», todas con los números
  de las estadísticas de inscripción de la Regional de Alajuela 2026 (los
  mismos del simulador): 15 la foto de la sala del Tacho Chess 2, 16 el plano
  de la Regional con sus 15 torneos (una fila de mesas por torneo, mesa de
  control al frente, público detrás de la tela y las zonas de los 8 árbitros
  de sala), 17 la lista de lo que se lleva y 18 cómo se coloca cada mesa:
  vistas desde el árbitro de frente al reloj, blancas a su izquierda y negras
  a su derecha, reloj a la derecha de las negras, para que al anotar un
  resultado izquierda sea blancas en toda la sala. Después se sumó la 19, con
  dos fotos de torneos reales: el árbitro mal colocado (el reloj le queda
  incómodo) y bien colocado (de frente al reloj); cada foto lleva su crédito.
  Con las 4 primeras la sesión pasó a 37 láminas y la práctica a las 29-32 (migración
  `formacion_sesion5_salon_virtual`, versión `20261116023301`, aplicada el
  15/11 sin respuestas guardadas; con la misma guarda; el esquema no cambió,
  solo el `# al-dia-con:` del retrato).
  - Más tarde (mismo día) entraron otras cinco: después de «Qué se revisa en
    cada congresillo», la hoja de conformación del equipo y cómo se alinea
    cuando entra el suplente (sistema olímpico, art. 66.2.h: el orden no
    cambia, los de abajo suben y el suplente entra en el tablero 4; sin
    suplente nadie se mueve: si falta B, el tablero 2 queda vacío aunque B
    no llegue, como lo aclaró el dueño); y después de «Calcular
    los materiales», el paso a paso del Excel: paso 1 los torneos
    individuales, paso 2 los de equipos (torneo por torneo: sistema, rondas,
    partidas o encuentros, tableros y mesas) y paso 3 la razón de cada
    cantidad de la lista. Todos los números se comprobaron contra la hoja
    Eventos del simulador abierta en Excel (1848 planillas y 155 hojas de
    resultados en juego). La sesión quedó en 42 láminas y la práctica en las
    34-37: la migración `formacion_sesion5_equipo_y_paso_a_paso` (versión
    `20261116025030`, misma guarda, sin respuestas guardadas) dejó sus claves
    en las 35-37. La lámina 19 de las fotos no tuvo migración propia: se
    juntó con esta.
  - `formacion-laminas.js` tiene cuatro tipos nuevos: `foto` (una foto de
    `herramientas/datos/fotos/`, metida como `data:`; la huella cuenta sus
    bytes), `sala` (el plano, que el verificador mide con el tope de una
    tabla, porque sus rótulos son datos), `fotos` (dos fotos lado a lado,
    cada una con su marca escrita y su crédito) y `mesa` (la mesa vista desde arriba;
    se comprobó que la esquina a la derecha de cada jugador es clara).
  - Cambiar el generador cambia la huella de **todas** las presentaciones.
    Las demás no se volvieron a dibujar: los tipos nuevos no tocan lo que ya
    había, y dibujarlas en Windows les cambiaba los íconos (Segoe UI Emoji en
    vez de Noto). Se les escribió la huella nueva sin redibujar.
    `formacion-practicas.js` sí redibuja `practica-01`: sus imágenes se
    devolvieron a las de antes con `git checkout`.
  - La lámina de la sala real (hoy la 20) pasó de `foto` a `fotos`: la sala
    del Tacho Chess 2 y la de un torneo de la FCA en un gimnasio del ICODER
    (un bloque rotulado por categoría y el público en las graderías), sin
    agregar láminas, para que la práctica no se moviera.
  - La foto de la mesa que mandó el dueño por el chat no quedó en ningún
    archivo, así que la mesa se dibujó; si llega la foto, va como `foto`.

**La Sesión 6: un evento de principio a fin.** Pedido del dueño (23/11/2026):
rehacer la Sesión 6 («Talleres prácticos y simulacros de arbitraje») para
explicar de principio a fin cómo se organiza un evento, con los asesores
tomando decisiones según los datos que se les van dando, y practicar en Pareo
Integral y con los enlaces de los árbitros de sala «como si fuera real». Los
datos son los de las estadísticas de inscripción de la Etapa Regional de los
JDE 2026 en la DRE Alajuela (el mismo Excel de la Sesión 5: 310 estudiantes de
65 centros, 16 torneos). El dueño eligió quedarse de lo viejo solo con el
reparto de roles para la presencial y la tarea (la lámina 40).

- **Cómo quedó** (`archivo` `06-evento-de-principio-a-fin`, 40 láminas): los
  ocho pasos de un evento, la mesa de control con Pareo, los árbitros de sala
  con el celular y la práctica (temas); nueve decisiones, cada una en dos
  láminas, la pregunta con los datos y la decisión fundamentada (los torneos y
  sus sistemas, mesas y tableros, relojes, árbitros, horario, la ronda 1 de la
  C Abierto, el acomodo, quien llega tarde y los resultados que no coinciden);
  la práctica en Pareo (láminas 29 a 35) y el reparto de roles. Las
  decisiones usan las mismas reglas y cuentas que la Sesión 5 (suizo de 7 con
  más de 8, 142 tableros, 76 mesas dobles, 157 relojes, 9 árbitros): no se
  contradicen.
- **Los casos de la sesión preguntan «¿Qué decides?»**: un caso decide como
  quien organiza, no solo como la persona árbitra. La lección puede traer
  `"casos_pregunta"` (`presentacion()` de `curso-generar-formacion.py`); sin
  ella, la de siempre.
- **La práctica es en Pareo Integral de verdad**, con el torneo de práctica
  de la C Abierto (`pareo.html#practica=regional-alajuela-c-abierto`; ver «El
  modo práctica de Pareo Integral» en juegos-y-torneos.md): configuración de
  los JDE, pasar lista, emparejar, enlaces de adjunto, la hoja de resultados
  de la ronda 1 (con una ilegal, dos ilegales y un resultado mal anotado),
  corregirlo y la ronda 2. **Las respuestas no se escribieron a ojo**: salen
  de emparejar ese torneo con el mismo motor de la página
  (`herramientas/formacion-practica-pareo.js --ver`), y
  `verificar-formacion-practica-pareo.js` comprueba que el curso y las
  láminas digan lo que sale (la mesa 1 de cada ronda, contra quién juega el
  que llega tarde, quién queda libre, cuántas mesas dobles).
- **Lo que dicen las respuestas se comprobó en la página**, y dos cosas se
  corrigieron así: aplicar la configuración de los JDE deja fijos el ritmo,
  el sistema, los puntos y los desempates, **pero no el número de rondas**
  (las 7 del congresillo se ponen directo en «Número de rondas»); y corregir
  un resultado de la ronda en juego **no pide motivo**, pide confirmarlo y
  deja la constancia («de 1-0 a ½-½») en las incidencias. El motivo lo pide
  solo una ronda ya cerrada. Las ilegales que manda el árbitro de sala (nota
  «Sanción», artículo 7.5) se marcan «i» por cada una junto al jugador.
- **Las claves** de las seis láminas de ejercicios (30 a 35) van en la
  migración `practica_claves_sesion6_evento` (versión `20261123234312`,
  aplicada el 23/11 con `apply_migration`, con permiso del dueño; se
  comprobó en la base que las claves quedaron en las láminas 30 a 35, y el
  esquema no cambió: solo el `# al-dia-con:` del retrato), que además borra las de las
  láminas 18 y 19 viejas. Antes de escribirla se comprobó en la base que no
  había ninguna respuesta guardada de esa práctica.
- **Generado en Windows**, como la Sesión 5: íconos con Segoe UI Emoji, y la
  huella de las láminas y la del .pptx calculadas con los archivos en LF (con
  `core.autocrlf` el sello del generador no se quita y la huella sale
  distinta de la del CI). El generador del curso redibuja **todas** las
  sesiones y reescribe la cabecera de las páginas del curso: lo de las otras
  sesiones se devolvió con `git checkout` (también el `grabacion.json` de la
  Clase 2, que borraba al rehacer la carpeta), y de las páginas solo se dejó
  la línea de la Sesión 6. La fuente de medir (Carlito) se cambió por
  Calibri, que tiene la misma métrica.

#### El ejercicio del tablero mal colocado

Pedido del dueño (11/11/2026): un ejercicio para el tema «El tablero y el
inicio de la partida» de la Sesión 1 que muestre qué pasa cuando el tablero se
coloca con la casilla **oscura** a la derecha, con los dos tableros en una
misma pantalla: el mal colocado y la misma posición en uno bien colocado. Es
una presentación aparte, `presentaciones/ejercicio-tablero/` (9 láminas: la
regla, cómo se nota, el caso con cuatro opciones, la solución lado a lado, el
caso completo con la planilla, cómo se pasa la posición, el rey y la dama cambiados y el cuadro de las tres
irregularidades del art. 7), y no láminas nuevas en la Clase 1: una lámina de
más corre las de atrás, y la clase en vivo y su verificador las nombran por
número.

- **Se dibuja como las demás** (`node herramientas/formacion-laminas.js
  ejercicio-tablero`, datos en `herramientas/datos/formacion-laminas-ejercicio-tablero.js`),
  pero su `diapositivas.json` se escribe a mano, como el de la Clase 1: no lo
  arma el generador del curso. Lleva `"sesion": 1`, y con eso
  `curso-generar-formacion.py` (`ejercicios_de()`) lo pone en `ejercicios` de
  la Sesión 1 de `sesiones.json`, y la ficha Asesores lo ofrece al lado de la
  presentación de la sesión («🧩 Ejercicio del tablero mal colocado»). Un
  ejercicio nuevo de otro tema es otra carpeta `ejercicio-*` con su `sesion`,
  sus datos y una línea en `LISTA` de `js/clase-presentacion.js` (así se
  proyecta en la clase en vivo). No tiene `.pptx` ni práctica con claves.
- **El tablero mal colocado es el mismo dibujo con los colores de las
  casillas cambiados** (`MAL` en los datos): girado un cuarto de vuelta, cada
  pieza sigue en la misma casilla contando desde cada jugador, y solo cambia el
  color de debajo. Por eso la solución (art. 7.2.2) es pasar la posición tal
  cual, y los dos tableros de esa lámina tienen la MISMA FEN. La estrella
  marca h1: oscura en uno, clara en el otro; la marca de cada tablero lo dice
  escrito («✗ Mal colocado», «✓ Bien colocado»).
- **El caso completo, con la planilla al lado** (lámina 6, pedido del dueño
  el mismo día): «qué pasa si ya se hicieron 10 jugadas en el tablero mal
  colocado». A la izquierda, el tablero mal colocado con la planilla de las
  10 jugadas de cada bando; a la derecha, la misma posición en uno bien
  colocado con la misma planilla, y una flecha entre los dos. La clave dice
  lo que se quiere que quede: con 10 jugadas o con 40, la partida sigue (el
  7.2.2 no cuenta jugadas, a diferencia del 7.3). Lo dibuja el tipo
  `traslado` de `formacion-laminas.js` (`jugadas` es la planilla, una vez para
  los dos tableros), y la planilla no se escribe a mano: los datos la arman
  desde `PARTIDA` en notación española. En el conteo de palabras la planilla
  no cuenta (son datos, como las casillas de un cuadro cruzado).
  **Cambiar el dibujador invalida la huella de TODAS las presentaciones**:
  se volvieron a dibujar las siete en una carpeta aparte y salieron idénticas,
  píxel por píxel, a las del dibujador anterior (seis difieren en ~0,01 % de
  los píxeles de las guardadas, también con el dibujador viejo: es de la
  máquina, no del cambio). Por eso se dejaron las imágenes guardadas y solo
  se escribió la huella nueva, y los .pptx no cambian.
- **La posición del caso no se inventó**: sale de jugar `PARTIDA` (una
  italiana de 10 jugadas por bando) con chess.js, y la lámina dice «van 10
  jugadas de cada bando» porque la opción D (la regla de las 10 jugadas de los
  colores cambiados, art. 7.3) es la que tienta.
- **«Dama en su color» engaña en un tablero girado** (lámina 8): con la oscura
  a la derecha, cada dama en la casilla de su color deja el rey y la dama
  cambiados (dama en e1, rey en d1). Eso ya no es solo el tablero: la posición
  inicial estaba mal (art. 7.2.1) y la partida se anula. Es la diferencia que
  más se confunde, y la que dice el banco de `js/arbitraje-items.js`.
- **Revisado contra el texto oficial de la FIDE** (handbook.fide.com, E.I.01,
  vigente desde el 1/1/2023, pedido del dueño): 2.1 («the near corner square
  to the right of the player is white»), 7.2.1, 7.2.2 («the game shall
  continue but the position reached must be transferred to a correctly placed
  chessboard»), 7.3 y, para detener y reanudar los relojes, 6.11.1 y 6.11.3.
  «La dama en su color» no está escrito en las Leyes: es la regla para
  recordar el diagrama del art. 2.3.
- `node herramientas/verificar-formacion-ejercicio-tablero.js` comprueba que la
  posición sea la de la partida, que la planilla del traslado sea esa misma
  partida en notación española (sacada aparte de la historia de chess.js) y
  sus dos tableros tengan su posición, que el tablero mal colocado tenga h1 y a8
  oscuras (mirando el color que pinta el SVG, no la opción) y el bien colocado
  claras, que los dos de la solución tengan la misma posición, que la
  respuesta dada sea la opción de pasar la posición con el 7.2.2 y que ninguna
  lámina anterior la adelante, que el rey y la dama cambiados sean lo que da
  «dama en su color» en ese tablero, y que esté en `LISTA` y en la Sesión 1 de
  `sesiones.json`. Probado que salta con el tablero de la solución sin los
  colores cambiados, con una pieza corrida entre los dos tableros y con la
  lámina 8 con solo el rey y la dama blancos cambiados; y en el traslado,
  con la planilla en otra notación (el alfil como «B») y con el tablero de la
  izquierda sin los colores cambiados.
  `verificar-formacion-laminas.js` también cuenta sus palabras y su huella
  (lee las `ejercicio-*` además de las `clase-NN`).

### Buscar un ejercicio es mirarlo: «Ver todas las posiciones»

Las dos listas de material del profesor —los PGN de Archivos y los ejercicios de
Táctica— tienen la posición de cada fila **escondida detrás de su propio «👁
Vista previa»**, y el rótulo de la fila no dice nada de ella: «Position 4, 1
Move» o «3. ELO 1397» no distinguen un mate en dos de un final de torre. Así que
para encontrar cuál dar había que abrir y cerrar de a una, con la clase delante.
No fallaba nada: la lista se pintaba entera y el ejercicio estaba ahí — solo que
no había forma de reconocerlo sin destaparlo.

El interruptor de cada lista las destapa todas, y con él encendido **cada fila
NACE destapada**: al cambiar de tema, de dificultad o de carpeta no hay que
volver a apretarlo. Eso es lo que hace que sirva para buscar — si se volviera a
apagar en cada paso de la cascada, buscar costaría lo mismo que antes.

- **Se recuerda en el APARATO** (`localStorage`), como el tema, el Modo Adaptado
  o la clase elegida: es de cómo se está mirando la lista, no de quién mira.
- **Una lista no enciende la otra**, cada una con su clave: son de tamaños muy
  distintos —cientos de PGN contra treinta y pico de ejercicios— y no hay razón
  para que destapar los archivos destape la táctica.
- **Una por una se sigue pudiendo**, que es la mitad del pedido: el interruptor
  decide con qué estado NACE cada fila y no le impone el suyo después, así que
  con todo destapado se puede cerrar la que estorba.
- **El interruptor dice lo que va a pasar**, no el estado en que está («👁 Ver
  todas las posiciones» / «🙈 Ocultar las posiciones»), igual que el «🙈
  Ocultar» de cada fila. Y no se ofrece cuando no hay archivos: un control que no
  cambia nada.

**El tablero se dibuja cuando la fila ENTRA EN PANTALLA**, no al destaparla ni
todos de golpe (`crearVistaPreviaLote()`, un `IntersectionObserver` que las dos
listas comparten — escrito dos veces se separaría a la primera corrección, como
`renderTacticsPreviewBoard()`). Son dos fallas distintas y las dos son calladas:

- Dibujar las 34 posiciones de una tanda de táctica —o los cientos de PGN de un
  profesor— en el mismo cuadro son miles de casillas de una vez: el panel se
  queda congelado unos segundos **en medio de la clase**.
- Y el tamaño de la pieza **se mide sobre la casilla ya renderizada** (ver
  `sizePieces()` de `js/article-example-board.js`), así que dentro de una carpeta
  cerrada —un `<details>`, que es como se agrupan los archivos— esa medida es
  **cero** y el tablero saldría con las piezas del tamaño que no era. Con el
  observador, lo que está guardado en una carpeta se dibuja al abrirla, ya
  medible.

**Al tocar esto, correr `node herramientas/verificar-sesion-curso.js`.** Lo que
mira es lo que se rompe callado: que **cada fila dibuje LA SUYA** —treinta
tableros pintando todos la misma posición se ven perfectos, así que se compara el
patrón de casillas ocupadas de cada uno contra la FEN que le toca, sacada del
primer campo de la propia FEN y no de la página—, que la del PGN sea la posición
de **salida** y no la final, que la de la **carpeta cerrada espere** a que se
abra y aparezca medida, que **bajando por la lista se llegue al último ya
dibujado** (la lista de Táctica tiene su propio scroll: un observador que no
viera lo que entra por ahí dejaría la galería en blanco), que al cambiar de tanda
**nazcan destapadas**, que una lista no encienda la otra y que abrirlas una por
una siga funcionando. Está probado que falla de verdad: dibujándolas todas de
golpe saltan 3 comprobaciones, sin la persistencia 1 y cruzando las posiciones 8.

### Los entrenamientos, en la clase

La pestaña **«🧠 Entrenamientos»** del profe (antes «Habilidades», que ahora
es una de sus tarjetas) trae todos los entrenamientos del sitio a la clase:
Mates, Aprender, Desafíos, Fichas de estudio, Aperturas y celadas,
Visualización, Precisión posicional, Finales contra la máquina, Memoria,
Habilidades, y los que se hacen en su propia página (Coordenadas, 4×4,
Practicar, el Sonar…). Es `js/clase-entrenamientos.js`. Para cada ejercicio:
mostrarlo para explicarlo, preguntarlo a la clase y que lo practiquen.

- **La lista no está escrita en la clase: sale de
  `MaterialPlataforma.HERRAMIENTAS`** (`js/material-plataforma.js`), la misma
  de Tareas. Un entrenamiento nuevo que se agrega ahí aparece solo, en «Se
  hacen en su página» con «📲 Que lo abran todos»; si además se le escribe su
  adaptador (`ADAPTADORES_ENTRENO`), pasa a «Con el tablero de la clase» con
  su lista. `verificar-clase-entrenamientos.js` revisa que cada tarjeta del hub
  (`entreno/index.html`) esté en esa lista: si alguien agrega una tarjeta y no
  la anota, salta. Quedan afuera Táctica (tiene su pestaña), los diagnósticos,
  los cuestionarios y el plan contra un rival.
- **Los datos son los de cada página, sin copia.** Los JSON de `entreno/data`
  y los módulos de `js/` (`aperturas-lineas.js`, `fichas-estudio.js`,
  `precision-posicional-items.js`, `aprender-lecciones.js`) se cargan recién
  al abrir esa tarjeta. Las lecciones de Aprender vivían dentro de
  `js/entreno-aprender.js`, que pinta la página: se mudaron tal cual a
  `js/aprender-lecciones.js` (siguen siendo los mismos globales), y
  `verificar-practicar-aprender.js` y `contenido-panel.js` las leen de ahí.
- **Cada ejercicio trae sus puertas, las de siempre**: «👁 Vista previa»
  (`crearVistaPreviaLote`), «📥 Al tablero» (`aplicarPosicionEnClase`),
  «❓ Preguntar» (`crearPregunta`, con las jugadas del alumno sacadas de la
  solución; Precisión posicional, de opciones, con
  `hacer_pregunta_de_opciones`, así la correcta queda en la base), «🔥
  Calentamiento» (`mandarCalentamiento`), «🤖 Que lo jueguen contra la
  máquina» (Finales, `crearPractica`), «📸 Mostrar y ocultar» (Memoria, la
  Fotografía de Habilidades) y «🔎 Guion»: lo que ve solo el profe para
  explicarlo (la solución, la idea, la explicación de la ficha).
- **«Que lo practiquen» es el calentamiento de `js/clase-tanda.js`** con los
  ejercicios de ese grupo, con nota o en competencia: la receta lleva `banco`
  (`mates`, `desafios`; sin él, Táctica) y `filtro` (`cat:mate2`,
  `tema:fork`, `largo:l3`), y cada alumno arma sus ejercicios de ahí
  (`TandaCalentamiento.normalizar`/`filtrar`). Los que no tienen rating llevan
  el centro de su categoría; el nivel de la receta es la mediana de esa parte
  del banco. Así practicar Mates, un tema de una ficha o un nivel de
  Visualización no necesitó otro mecanismo.
- **Ninguna posición se inventa ni se cuela una inválida.** El verificador
  carga TODOS los ejercicios de todos los adaptadores (más de 3000) y
  comprueba que el tablero de la clase acepta cada posición y que cada
  solución se juega con chess.js (las de Mates, hasta el mate).
- **De Desafíos van TODOS, numerados desde el 1 dentro de su tema.** Antes
  solo iban los que tenían los dos reyes, con el número del cuaderno entero:
  «Carrera a la coronación» mostraba 4 de 42 y empezaba en el 73, y el profe
  creía que faltaban ejercicios (faltaban). Los que no tienen los dos reyes
  —casi todas las carreras de peones— llevan `soloVer`: vista previa, guion y
  «🪟 Que la practiquen» (la página de Desafíos, con su propio motor), pero ni
  «Al tablero» ni «Preguntar» ni «Calentamiento», porque rompen a Stockfish.
  No se les agregan reyes: eso sería inventar otra posición. El verificador
  comprueba que todo `soloVer` sea de verdad una posición que el tablero no
  acepta.
- **«🪟 Que la practiquen» de un desafío abre ESE desafío**, no la sección:
  el recorte es su número del cuaderno y `entreno/desafios.html?n=73` lo abre
  solo, como una serie de uno (sin anotarle estrellas a ninguna serie de la
  lista). Antes abría la página entera y el alumno tenía que buscarlo entre
  noventa. Va en todos los desafíos, con reyes o sin ellos: para los que no
  tienen reyes es la única forma de llevarlos a la clase, porque chess.js los
  da por terminados (ve jaques y mates que no existen: «Bd4#») y el tablero de
  la clase no los puede jugar.
- **Táctica: los temas sin rating van en una sola tanda.** Los de táctica de
  la casa (Ataque doble, Columnas y diagonales, los dos enroques, Última
  línea) no traen rating: la clase los partía en «Fácil/Media/Difícil» —un
  reparto que no medía nada— con «ELO NaN–NaN», y 54 ejercicios decían «ELO
  undefined». Ahora van en «📋 Todos», «Sin ELO».
- **«❓ Preguntarla ahora»: una pregunta del cuestionario, suelta.** Cada
  pregunta del armador (y de los cuestionarios listos) lleva el botón, solo en
  la clase (`CQ.accionesPregunta`; en `cuestionarios.html` no hay a quién
  preguntarle). Va por `hacer_pregunta_de_opciones` igual que una del
  cuestionario en juego —su clave, su tiempo, su posición o sin tablero—, menos
  el «Pregunta 1 de N» y el no dejar cambiar la opción. Con un cuestionario en
  juego no se puede: la pregunta nueva cerraría la que está corriendo.
- **Toda posición de Habilidades la acepta el tablero de la clase.** Dos de
  «Constrúyela tú» (nivel 4, mate en 1) tenían en jaque al rey que no mueve:
  al sacar la pieza que daba mate se descubría el jaque de otra. «Al tablero»
  las rechazaba. El generador ya no las acepta (`--solo construye` rehace ese
  banco sin motor) y `verificar-tipos.js` revisa todas las posiciones con
  `PosicionValida`.
- **Coordenadas se abre ya jugando un modo.** No tiene banco (sortea las 64
  casillas, pesando las que cuestan), así que no le faltaba nada; pero en la
  clase solo se podía abrir la portada, y cada alumno tenía que elegir el modo
  y apretar «Empezar». Ahora hay un botón por modo (`rondasClase` en
  `MaterialPlataforma`) y `entreno/coordenadas.html?ronda=mode10` arranca la
  ronda en ese modo.
- **4×4 se abre ya en un nivel.** Estaba completo (1000 ejercicios, cada uno
  con su tablero y su imagen, sin repetir, y todos con solución con las reglas
  de la página: un solucionador lo comprobó). En la clase hay un botón por
  nivel, y `entreno/4x4.html?nivel=AVANZADO` abre ese nivel en el ejercicio que
  le toca a cada uno (los siguientes se destapan al resolver el anterior). El
  mismo `hrefRecorte` arregla las tareas de un nivel, que abrían siempre Fácil.
- **Practicar tiene su lista en la clase.** Sus 9 series (45 posiciones,
  todas válidas y con la jugada legal) se abrían solo como página. Ahora van
  en Entrenamientos con el tablero de la clase —«Al tablero», «Preguntar»,
  «Calentamiento», «Guion»— y «🪟 Que la practiquen» abre esa posición sola
  (`entreno/practicas.html?abrir=pasillo:2`, el «serie:índice» que ya usaba
  su repaso). `?abrir=tacticas` abre un tema: lo usan las tareas, que antes
  abrían siempre la lista. Las series viven en `js/practicas-series.js`, que
  usan la página y la clase (una sola copia; `metas-indice.py` y los
  verificadores las leen de ahí). Va dentro de una función: dos scripts
  clásicos con `const SETS` arriba chocan y la página no carga.
- **Los juegos se abren ya en un nivel.** Sonar y Batalla naval ya aceptaban
  `?nivel=N`; Concentración (`?nivel=N`) e Ilumina el tablero (`?grupo=G`)
  ahora también, **sin saltarse el candado**: si el alumno todavía no tiene
  abierto ese nivel, se queda en la lista y ve cuál le toca. En la clase, un
  botón por nivel o grupo (`rondasClase`). Los nombres están escritos en el
  juego y en `MaterialPlataforma`: `verificar-clase-entrenamientos.js`
  comprueba que coincidan. Confites no tiene niveles: abrirlo ya es jugar.
- **Finales: los que empieza la máquina no van a la práctica de la clase.**
  Ahí el alumno juega el color que mueve en la posición (`practice_sessions`
  no guarda otro), y en «Dama y peón de alfil» y «Torre contra alfil» —donde
  el alumno defiende y el rival juega primero— le tocaba el bando
  equivocado: el que tenía que hacer tablas con negras jugaba con la dama
  blanca. Esos van solo a su página, que hace mover primero a la máquina.
  Todos los finales llevan «🪟 Que la practiquen» (`finales.html?final=<id>`,
  con su meta y sus pistas).
- **Las posiciones de las clases, en la clase.** «Posiciones de las clases»
  (`entreno/data/finales-clases.json`) estaba en la lista del sitio pero sin
  adaptador: en la clase solo se podía abrir la página. Ahora va con el
  tablero de la clase, **un grupo por día y el más reciente arriba** (el
  entrenamiento preparado para hoy es lo primero), con las mismas puertas de
  Finales: «Al tablero», «🤖 Que lo jueguen contra la máquina», «🪟 Que la
  practiquen» (esa posición en `finales.html?banco=clases&final=…`) y
  «Guion». La fila de los dos bancos sale de una sola función,
  `filaDeFinal`. Para abrirla, `enlaceDe` acepta ahora una consulta fija en
  la dirección de la lista (`?banco=clases`), solo de letras, números, «=»,
  «&», «_» y «-»: antes pedía `.html` pelado y devolvía null.
  `verificar-clase-entrenamientos.js` revisa que estén todas, el orden de los
  días y el enlace; probado que salta con los días al revés.
- **El reloj de la práctica tiene 30 segundos** (`RELOJES_PRACTICA` de
  `js/partidas-clase.js`): lo pidió el profe para los mates básicos. La base
  ya lo permitía (`reloj_segundos between 30 and 3600`). Se elige en
  Practicar ANTES de mandar la posición: «Que lo jueguen contra la máquina»
  pasa por `crearPractica()`, que lee el reloj de ahí.
- **Una lección de Aprender con varias posiciones va una por posición.**
  «¿Jaque mate o ahogado?» tiene dos y la clase solo tomaba la primera (el
  mate): el ahogado no se veía nunca. Cada una va como pregunta de opciones
  («Jaque mate» / «Ahogado»), y el verificador confirma la respuesta con
  chess.js.
- **Visualización ordena como su página**: de fácil a difícil, y los de
  táctica de la casa —que no traen rating— al final, con «Sin ELO» y el
  centro del nivel como dificultad de la pregunta. Antes salían «ELO
  undefined», metidos en cualquier lugar (restar un rating que no está da
  NaN).
- **Memoria trae todo su banco**: las 40 posiciones de cada cantidad de
  piezas, numeradas en cada tramo. Antes iban 8 de cada una (240 de 1200),
  sin que nada lo dijera.
- **«🪟 Abrirlo a todos en una ventana» no manda una dirección**: manda el
  slug (y el recorte) en la presencia del profe, como la Fotografía, y cada
  alumno arma el enlace con la lista del sitio (`EntrenosClase.enlaceDe`).
  Solo cuenta lo que anuncia el dueño del tablero: lo que anuncie otro no
  abre nada.
- **Coordenadas, 4×4 y los que tienen su propio tablero se abren en una
  ventana encima de la clase** (`#entreno-ventana`), como la práctica contra
  el motor: la página del entrenamiento va en un marco. Antes se abrían en
  otra pestaña, y el alumno salía de la clase. No se mudaron a la clase: cada
  página es un script atado a su propio HTML (`gate`, `app`, `unlock`…), y
  cargarlo en `sesion.html` chocaría con el de la clase.
  - **La página, en su modo «en clase»** (`?en-clase=1`, `js/main.js`): sin
    encabezado, migas, pie ni lo que flota (burbuja, avisos), que la clase ya
    tiene. Solo dentro de un marco: abierta sola, aun con `?en-clase=1`, es la
    de siempre.
  - **Se abre sola UNA vez por pedido**; «Volver a la clase» (o Escape) la
    cierra sin recargarla, y el aviso debajo del tablero deja volver («Volver
    a «Coordenadas»»). Si el profe la cierra a todos («Cerrar la ventana a
    todos»), se cierra y el marco se vacía, para que no siga corriendo nada.
    Arriba lleva «Abrir en otra pestaña», para quien lo prefiera.
  - **Para eso el sitio se deja enmarcar, solo por sí mismo**: ver «Las
    páginas se enmarcan solo dentro del sitio» en `sitio-e-infraestructura.md`.
- **Ordenado, sin saturar**: el catálogo en dos partes, cada entrenamiento en
  grupos, y las listas de a 30 con «Mostrar más». Las migas («‹
  Entrenamientos ‹ Mates») dicen dónde se está.

**Al tocar esto, correr `node herramientas/verificar-todo.js
clase-entrenamientos sesion-curso`.** Está probado que falla de verdad: con
una solución cortada (no da mate), aceptando el pedido de cualquiera, sin
abrir la ventana sola o con el encabezado a la vista dentro del marco, salta.

#### Habilidades (los Tipos de entrenamiento)

> En pantalla, la tarjeta y el panel se llaman «Habilidades» (ver «Los Tipos
> de entrenamiento» en `entrenamiento.md`).

La tarjeta «🧩 Habilidades» de la pestaña **"🧠 Entrenamientos"** lista los diecinueve Tipos de
entrenamiento de `entreno/tipos.html` (ver «Los Tipos de entrenamiento» en
entrenamiento.md) en cascada tipo → nivel → ejercicio, con las mismas
posiciones (`entreno/data/tipos.json`) y el mismo catálogo
(`js/tipos-catalogo.js`). Es de las «avanzadas»: en modo sencillo se esconde,
como Táctica.

- **Toda posición entra por `aplicarPosicionEnClase()`**, como Táctica y
  Archivos. Cada fila trae «👁 Vista previa» (el mismo lote de
  `crearVistaPreviaLote()`, con su propia clave) y «📥 Al tablero».
- **Lo que es la respuesta no viaja.** La opción buena del Detective, la
  amenaza, qué candidatas pierden, el número del motor o el mínimo del final
  van en «🔎 Respuesta», que se abre solo en la pantalla del profesor (con
  `aria-expanded`) y ARRIBA de la vista previa: la lista tiene su propio
  scroll, y debajo de un tablero quedaba fuera de la vista.
- **Cada tipo usa la herramienta de la clase que ya existe**, no una nueva:
  ¿Qué quiere el rival? «Preguntar» abre la pregunta de siempre con la
  posición del RIVAL (la respuesta correcta es su amenaza, y la referencia del
  motor la encuentra); Descarte «Preguntar» es «¿qué jugarías?»; Con lo justo
  «Practicar» arranca `practice_sessions` con el final y el motor al máximo;
  Siete diferencias tiene «📥 A al tablero» y «📥 B al tablero», y
  «❓ Preguntar la refutación» abre la pregunta con B DESPUÉS del golpe;
  Rey y peón pregunta la única jugada (nivel 3) y practica contra el motor
  (nivel 4); el maestro pregunta la primera posición de su tramo;
  Fotografía «📸 Mostrar N s y ocultar» pone la posición, la muestra y a los N
  segundos pone `pieces_hidden` —la misma columna del botón 🙈 Ocultar—, así
  que las piezas desaparecen de todos los tableros de verdad.

Los tipos 8 a 14 traen del generador su rótulo (`resumen`, que no delata la
respuesta) y su respuesta (`respuesta`), así que el panel no tiene un caso por
tipo para eso. Las partidas del maestro están detrás del candado de los
cursos: el panel las pide al servidor con la sesión del profesor al abrir ese
tipo (ver «Los tipos 8 a 14» en entrenamiento.md).

**Al tocarlo, correr `node herramientas/verificar-sesion-curso.js`**
(prueba «Tipos de entrenamiento en la clase»): que los botones quepan en el
panel, que cada uno mande la posición que es, que la respuesta no llegue a la
base, que la práctica arranque con el final y que Fotografía mande primero la
posición, después `pieces_hidden=false` y a los segundos `true`.

#### Habilidades: que lo practiquen solos

La mayoría de los tipos (el Detective, la Balanza, el Barrido, Intercambios,
Constrúyela tú, la Ruta segura, Elige a tiempo, ¿Qué apertura es?, Rey y peón
1 y 2…) solo tenían «📥 Al tablero»: se contestan con algo que el tablero de la
clase no sabe pedir (una opción, una cifra, casillas marcadas, piezas para
armar), así que no había cómo mandárselos al alumno para que los hiciera solo.
Rehacer cada juego dentro de la clase era copiar diecinueve juegos; ya existen
en `entreno/tipos.html` y la clase ya sabe abrir una página en la ventana de
cada alumno («Abrirlo a todos en una ventana»).

- **Cada nivel lleva «🪟 Que lo practiquen solos»** (arriba de la lista) y cada
  ejercicio «🪟 Que la practiquen». Es el pedido de siempre de la ventana con
  el recorte `tipo/nivel/id`: la página se abre en ese nivel desde ese
  ejercicio (`abrirJuego` ya aceptaba el id; el nivel entero va desde el
  PRIMERO, no desde el primero que el alumno no tenía resuelto, para que toda
  la clase haga los mismos).
- **La página le avisa a la clase cada ejercicio que termina**: dentro del
  marco con `?en-clase=1`, `terminar()` manda `postMessage({fuente:
  "entreno-en-clase", id: "tipo:id", estrellas})` solo a `location.origin`. La
  clase lo acepta solo si viene de SU marco (`ev.source`), del mismo origen y
  con forma válida: otra ventana no puede sumarle aciertos a nadie (sería
  hacerse trampa a sí mismo, porque solo cambia lo que el alumno anuncia).
- **Cuenta lo primero que sacó en cada ejercicio**: «Otra vez» no lo mejora,
  como en el calentamiento. Bien es con una estrella o más (lo resolvió);
  «sin errores», con tres. Lo lleva en `sessionStorage` por pedido: si recarga,
  sigue con lo que llevaba.
- **El alumno lo anuncia en su presencia** (`entreno_hechos` {at, hechos, bien,
  perfectos}, con el `at` del pedido del profe), con un rato al azar para que
  no anuncie toda la clase a la vez (el tope de la presencia es por cliente).
  El profe ve la tabla debajo de «Cerrar la ventana a todos»
  (`#entreno-aciertos`): quien se desconecta sigue con lo que llevaba, la tabla
  se queda al cerrar la ventana («Así les fue») y se limpia con el pedido
  siguiente. Lo de un pedido viejo no cuenta.
- Además, cada ejercicio resuelto va a `training_progress` desde la página,
  como siempre (meta del día, informes, tareas).

Lo revisa `verificar-clase-entrenamientos.js`: cada tipo con lista tiene los
dos botones, el recorte y el enlace, la tabla del profe, y un Detective
resuelto de verdad dentro de la ventana llega anunciado.

#### Habilidades: los puntos

«Que también generen puntos: a la primera más, y con más intentos, menos.»
Los suma la base, con la regla de las preguntas (ver «Los puntos de la clase:
dificultad, intentos y quién acierta primero»), migración
`habilidades_puntos_en_clase`.

- **Las estrellas son los intentos**: tres (sin error ni pista) es a la
  primera, todo; dos (un error o una pista), el 60 %; una (más), el 30 %;
  ninguna (pidió la solución), nada. La base, de 10 a 50 según la
  dificultad: la de «Preguntar» (el rating del ejercicio o el de su nivel,
  `tiposDificultad`). Sin puesto: cada uno va a su ritmo, no hay «primero».
- **Lo que el profe manda queda en la base** (`entreno_pedidos`): la lista de
  ejercicios del nivel con la dificultad de cada uno, ANTES de pedirlo, y su
  id viaja con el pedido en la presencia. La base pone quién y su clase
  abierta, deja solo de 1 a 60 ejercicios y lleva la dificultad a 400–3000.
  Si no se pudo guardar, se abre igual y el aviso dice que esta vez no suma.
- **Cada ejercicio terminado es un renglón** (`habilidad_resultados`): el
  alumno manda el pedido, el ejercicio y sus estrellas; la base pone quién es,
  el profe y la clase del pedido (que tiene que seguir abierta), la
  dificultad DEL PEDIDO (no la que diga el alumno) y la hora, y rechaza un
  ejercicio que no es de ese pedido. Uno por ejercicio en cada clase (índice
  único): mandar el mismo nivel otra vez no paga dos veces. Las estrellas las
  pone la computadora del alumno, como el «bien» del calentamiento: el banco
  es público, así que corregir en la base no impediría nada.
- **Comprobado impersonando** (y deshecho): el profe que manda otro profe y
  otra clase queda con los suyos, un ejercicio mal escrito se descarta y
  9999 queda en 3000; el alumno que se escribe otra dificultad y otro
  `student_id` queda con los del pedido y el suyo; 3 estrellas en 1000 más 1
  en 3000 dan 35 (20 + 15); repetir choca con el índice; un ejercicio ajeno,
  «Ese ejercicio no es de lo que mandó tu profe»; un alumno que pide, «No
  tienes una clase abierta»; un alumno de otro profe, la RLS; nadie cambia
  las estrellas; el alumno no ve la lista del profe; y al cerrar la clase,
  los 20 llegaron a Puntos Ajedrez.
- **Dónde se ven**: en la tabla del profe («· 35 puntos», de
  `puntos_de_habilidades` de la clase, pedida con un respiro cuando cambia lo
  que anuncian), en «Puntos de esta clase» y el podio
  (`PuntosClase.juntar`, con su renglón «N ejercicios de Habilidades bien
  (M a la primera)»), en los puntos del mes
  (`puntos_de_habilidades_del_mes`) y, al cerrar la clase, en el mismo
  renglón de Puntos Ajedrez que preguntas y calentamiento
  (`otorgar_puntos_de_clase`).

## La clase en vivo, sin ver la pantalla (y lo que quedaba de la Academia)

Se recorrió la Academia como la recorre una persona ciega —Modo Adaptado
encendido, solo teclado, mirando qué anuncia cada control y qué se lee solo— y
la clase en vivo resultó ser **la única parte del sitio que no se podía seguir
con lector de pantalla**, justo la más importante. No daba ningún error: el
tablero se pintaba y se movía, y para quien no lo veía no pasaba nada.

- **Sin el control, las 64 casillas quedaban fuera del teclado**
  (`if (!canInteract) btn.tabIndex = -1` en `js/clases-board.js`), así que no
  había forma de MIRAR la posición que el profesor explicaba. Ahora el tablero
  tiene siempre una parada de tabulador y las flechas lo recorren: **mirar no es
  mover**, solo el clic y la jugada escrita piden el control. Las miniaturas
  (`compact`) siguen fuera, son de mirar de lejos.
- **Las casillas decían «e4» deletreado y «torre blanco»**: ahora «eva 4, torre
  blanca», como en el resto del sitio. Y **con las piezas ocultas la casilla no
  dice qué hay**: «Ocultar» es un ejercicio de memoria, y si el nombre de la
  casilla lo contara, quien usa lector de pantalla lo tendría resuelto y los
  demás no.
- **`js/clase-adaptada.js`** le pone a los tres tableros de la clase (pizarra,
  pregunta y práctica) el mismo recuadro de Entrenamiento: se escribe «Cf3» o se
  pregunta «posición», «caballos», «qué hay en e4».
  - **La jugada escrita entra por `board.jugar()`, la MISMA puerta que el clic**
    (se sacó de `_onSquareClick`). Con su propio camino, el día que cambiara el
    clic la jugada escrita dejaría de contar como respuesta o de llegarle al
    profesor.
  - **Se anuncia la jugada, no la posición**: la posición queda escrita encima
    del recuadro pero muda (`posicionViva: false`, opción nueva de
    `js/cuadro-comandos.js`). Dictar treinta y dos piezas en cada jugada del
    profesor tapa lo único que cambió — la misma corrección que ya se hizo en
    Juegos. Qué cambió lo decide `anunciarCambio()` comparando lo que había en
    el tablero con lo que llegó, así que el eco de la jugada propia no se anuncia
    dos veces.
  - **Con las piezas ocultas el recuadro tampoco las cuenta**: ni la posición ni
    las preguntas. Se dice qué pasa y las jugadas se siguen anunciando, que es lo
    que ven los demás.
  - Sin el control, escribir una jugada **dice por qué no** («Ahora mueve tu
    profe…») y no manda nada a la base.
- **La pregunta y la práctica son diálogos** (`role="dialog"`) que **se llevan el
  foco al abrirse**, y sus renglones de estado son regiones vivas. Ojo con el
  foco: al cargar la página la pregunta abierta se pinta ANTES de destapar
  `#app`, y el navegador no enfoca lo escondido — no falla nada, el foco se queda
  donde estaba. Por eso `enfocarCuandoSeVea()`. Y `#status-banner` ahora es
  región viva: es el que dice «¡El profesor te dio el control!».

Lo demás que salió del mismo recorrido:

- **Ejercicios por tema decía «Haz clic en la pieza»** también en Modo Adaptado,
  y quién juega y qué buscar vivían en una franja que no se anuncia. Ahora el
  aviso que se lee dice «Juegan blancas: encuentra el mate» con la instrucción de
  cada modo, y el foco va al recuadro. Sus 80 botones decían todos «Resolver»:
  llevan el tema y su grupo escondidos a la vista (hay temas con el mismo nombre
  en dos grupos). Y la página tenía **dos `<body>` y dos «Saltar al contenido»**.
- **Abrir una lección o una serie dejaba el foco en el `<body>`** (el botón se va
  con la lista) en Aprender, Practicar y Desafíos: ahora va al título. En Temas,
  en Modo Adaptado, directo al recuadro.
- **En el celular el Modo Adaptado no se encendía nunca solo**: la detección es
  por el primer Tab y por «contraste alto», y con TalkBack o VoiceOver no hay Tab.
  `js/adaptive-mode.js` pregunta ahora UNA vez, en aparatos táctiles y solo
  mientras la preferencia no esté elegida, justo después de «Saltar al
  contenido». En la computadora no, que ahí la detección ya funciona.
- **Los emojis de títulos y tarjetas se leían en voz alta** («persona levantando
  pesas, Entrenamiento»): 107 títulos del sitio los llevan ahora en un
  `<span aria-hidden="true">`, y los iconos de las tarjetas del panel también. Al
  escribir un título con emoji, envolverlo.
- «Activar voz» tiene un nombre fijo que dice para quién es («solo si no usas
  lector de pantalla»): con lector encendido, esa voz habla encima de la suya.

**Al tocar la clase en vivo, `js/clase-adaptada.js`, `js/clases-board.js`, los
títulos o el ofrecimiento del modo, correr `node
herramientas/verificar-clase-adaptada.js`** (con el sitio en localhost:8777,
playwright y `npm install chess.js@0.10.3`). Reusa el doble de
`verificar-clase-registrada.js`, que ahora deja empujar un cambio de la base con
`window.__cambioEnBase(tabla, fila)` como haría Realtime —sin eso no hay forma de
probar qué oye la alumna cuando el profesor mueve—. Comprueba la parada de
tabulador y las flechas, qué dice una casilla, que «posición» conteste, que sin
control no se mande nada, que la jugada del profesor se anuncie sin dictar la
posición, que con el control la jugada escrita llegue a la base como la del
clic, que **con las piezas ocultas no se escape ni una**, que la pregunta se
lleve el foco y se conteste escribiendo, lo de Temas, el foco de las lecciones,
la pregunta en el celular (y que en la computadora no salga), y que ningún h1-h3
del sitio deje un emoji a la vista del lector. Está probado que falla de verdad:
con el `js/clases-board.js` de antes saltan las tres primeras.

Lo que **no** se cambió, a propósito: los tres botones propios de Mates, Aprender
y Coordenadas («Modo normal», «Adaptado», «Activar voz») siguen ahí en vez del
interruptor del encabezado, porque esas páginas los usan para más cosas que
encender el modo; y las regiones vivas de cada lección de un curso siguen como
estaban: están vacías hasta que se marca una lección, así que no hablan solas.

#### Aprende a jugar, nivel por nivel

La tarjeta **Aprende a jugar** trae sus 18 etapas y, adentro, cada nivel en
su fila: el profe elige el ejercicio exacto que quiere que practiquen y lo
manda con **«🪟 Que la practiquen»**. A cada alumno se le abre ESE nivel,
con sus estrellas, en la ventana encima de la clase; el siguiente se manda
igual, uno a uno.

- El nivel viaja como recorte (`torre/3`) y la dirección sale de
  `hrefRecorte` en `js/material-plataforma.js`, que solo acepta
  `etapa` o `etapa/número`: un recorte raro abre la página sin elegir nada.
- La página elige el nivel con el fragmento (`#torre/3`), así que
  `enlaceEnClase` pone el `en-clase=1` ANTES del `#`. Pegado al final quedaba
  dentro del fragmento: la página no se enteraba de que estaba en la clase y
  el nivel no se encontraba.
- El pedido siguiente cambia solo el fragmento y el marco no se recarga: la
  página escucha `hashchange` y abre el nivel nuevo.
- **En la ventana de la clase, solo el ejercicio.** Con `en-clase` (ver
  js/main.js) la página esconde el menú de etapas, el encabezado, la
  descripción, los modos, los botones de niveles y los puntos: queda el
  tablero, el nombre de la etapa, lo que pide el nivel, el aviso y
  «Reintentar». Tampoco sale la presentación de la etapa, el aviso no repite
  lo que ya se lee arriba, y al ganar un nivel que mandó el profe NO pasa
  solo al siguiente: dice «Espera el siguiente ejercicio de tu profe». Si el
  profe mandó la etapa entera (`torre`), sí avanza dentro de ella, pero no
  ofrece la etapa siguiente.
- Va «Al tablero» lo que el tablero de la clase acepta
  (`PosicionValida.motivo`); las estrellas no existen ahí, y la fila lo dice.
- Lo prueba `verificar-clase-entrenamientos.js` (la lista, el pedido y el
  enlace con su fragmento al final) y `verificar-aprende-a-jugar-pagina.js`
  (el cambio de nivel sin recargar).

### Todo lo que lanza el profe, contestado sin ver

Con las cuentas ciegas marcadas se repasó cada cosa que el profe puede lanzar
en la clase. Lo que faltaba:

- **Las flechas y los círculos del profe se dicen** («Tu profe marcó una flecha
  de cesar 1 a cesar 8, la casilla bella 7.»), solo los nuevos. Lo hacía
  `ver-clase.js` y el alumno de la clase no: la lógica vive ahora UNA vez en
  `ClaseAdaptada.vigiaDeMarcas()`, que usan las dos páginas. `ClaseAdaptada`
  junta en un solo aviso lo que llega en 60 ms (jugada, variante, marcas) para
  que un aviso no pise al otro.
- **Las preguntas de opciones se contestan escribiendo** («B», «opción b»,
  «2»): el recuadro ya no se esconde en ellas y manda por `enviarOpcion()`, la
  misma función del botón. Los botones llevan escrito «Opción A. …».
- **Fotografía**: al mostrarla, el profe manda un aviso `fotografia` por el
  canal de la presencia y el alumno oye cuántos segundos tiene y la posición
  entera. Va por la presencia porque la fila de `game_state` no dice que sea
  una Fotografía; si el alumno recarga en esos segundos, no oye el dictado.
- **El calentamiento** se lleva el foco a su recuadro en Modo Adaptado, y sus
  avisos (y la confirmación de «¿Qué jugarías?») dicen la jugada en palabras.
- **El tablero de la clase se recorre como los demás**: `ClaseAdaptada.montar`
  monta `TableroAccesible` sobre los tableros de la clase (no las miniaturas):
  `aria-roledescription`, rol de aplicación, los atajos o/z/m/x e «i» para
  volver al recuadro; Alt + Mayúscula + B lo encuentra. `ClasesBoard` le deja
  las flechas (si no, cada flecha repintaba dos veces), sigue la casilla con el
  foco al repintar y conserva el texto de sus casillas, porque solo él sabe si
  las piezas están ocultas: con ellas ocultas, las teclas que cuentan piezas
  contestan «Las piezas están ocultas».
- **«última jugada» y «jugadas»** en el recuadro de la clase: los contesta
  `js/comandos-tablero.js`; `ClaseAdaptada` solo le pasa «jugadas» a secas y el
  caso de las piezas ocultas.
- **El aviso de partida asignada** (`js/juego-aviso.js`) no manda al tablero a
  los 4 s en Modo Adaptado: con lector no alcanza para oírlo. Dice «Cuando
  estés listo, activa «Entrar ahora»».

Lo miran `verificar-clase-adaptada.js` (y `clase-invitados`, `juego-aviso`,
`clase-preguntas`, `clase-encuesta`).

## «Activar voz»: la clase dicha en voz alta para quien ve poco

Quien ve poco muchas veces **no usa lector de pantalla**: agranda la letra y se
acerca, y el tablero de la clase cambia sin que se entere. El 🔇 del encabezado
(«Activar voz», el mismo de todo el sitio: ver «“Activar voz” en todo el sitio»
en accesibilidad.md) hace que el navegador diga en voz alta las regiones vivas
de la clase: la jugada del profe, «te dio el control», la pregunta, el tiempo.

Lo propio de la clase:

- **La jugada del profe se dice aunque el Modo Adaptado esté apagado.** Se
  anuncia en el aviso del recuadro de comandos (`.cc-msg`), que fuera del modo
  es `display:none`; `js/voz-pagina.js` lo juzga por el lugar donde está
  montado, no por la caja.
- **La jugada propia hecha con clics la dice el tablero** («Torre blanca de
  david 1 a david 5»: ver las jugadas del tablero en accesibilidad.md), y **la
  del profe no se oye dos veces**: la dice el aviso («Se jugó…») y el tablero se
  calla. La prueba de que no se repite atrapó que `/jugó\b/` no calzaba nunca.
- **El destape de `#app` no es un aviso**: se empieza a escuchar cuando `#app`
  se ve, y lo que ya estaba escrito se anota como dicho.
- Al principio el botón vivía en el renglón del título, y en el celular lo
  partía en dos y el tablero bajaba de los 240 px de `verificar-clase-movil.js`.
  En el encabezado, como ícono, no ocupa lugar nuevo.

**Al tocarlo, correr `node herramientas/verificar-todo.js clase-voz voz-pagina
clase-movil`.** `verificar-clase-voz.js` cambia `speechSynthesis` por uno que
anota lo que dice y comprueba, como alumna sin Modo Adaptado: que apagada no
diga nada, que al encenderla confirme, que la jugada del profe se diga una sola
vez, que «te dio el control» se diga y el eco no lo repita, que un panel
escondido no hable, que `#clase-voz` se oiga, que al recargar no lea los
carteles y que apagarla la calle. Está probado que falla de verdad: sin la
excepción de `.cc-msg` salta la jugada del profe, y sin la regla del mismo
texto salta el eco.

## Dos alumnos juegan en el tablero de la clase

La base ya sabe que dos alumnos juegan en el tablero de la clase, uno con cada
color: `game_state.rival_id` mueve el color que no tiene quien lleva el control
(`active_player_id` con `active_player_color` en `w` o `b`). Toda la clase mira
la partida. La migración es `20261017173336_clase_dos_alumnos_juegan.sql`. **La
pantalla para ponerle el rival a un alumno («Contra: …») todavía no está en
`main`**: vive en el PR #693, sin mergear. Hasta que entre, `rival_id` queda
siempre vacío y lo único que cambia en la clase es lo de abajo.

- **Solo el profe decide quién juega y con qué color.** El trigger
  `protect_game_state_teacher_columns` le devuelve al alumno
  `active_player_color` y `rival_id`, como ya hacía con `active_player_id`.
  Antes `active_player_color` no estaba en la lista: desde la consola, un
  alumno con el control de las blancas podía pasarse a los dos colores.
- **Sin control de un solo color no hay rival**: si el profe quita el control,
  pasa a «ambos colores» o se lo da al mismo alumno, la base borra `rival_id`.
- **Con un solo color se juega de a una jugada**, y eso lo dice la base, no el
  botón: se agrega una jugada del color propio o se deshace la propia.
  Deshacer la jugada del otro, meter dos jugadas de golpe o cambiar la posición
  sin jugar se rechaza («Ese color no es el tuyo.», «Con un solo color se juega
  de a una jugada.»). Con dos alumnos escribiendo la misma fila, la pantalla no
  puede ser la que decide.
- Por eso `js/sesion.js` ya no le ofrece a quien juega con un solo color lo que
  la base le rechazaría. Antes, «Deshacer» le aparecía justo cuando le tocaba
  mover, es decir, cuando deshacer quitaba la jugada **del otro**.
  `canUndoNow()` le deja deshacer solo la jugada propia, y «Jugar desde aquí»
  (cortar la partida en una jugada anterior) queda para el profe y para quien
  tiene los dos colores (`puedeReescribirPartida()`).

### Una migración escrita antes se come lo que se sumó después

El SQL se escribió el 3/10 en `supabase/pendientes/` del PR #693 y quedó sin
aplicar dos semanas. En ese tiempo, otras dos migraciones sumaron
`presentacion` (8/10) y `planilla` (12/10) a la lista del trigger. **Aplicado
tal cual, el `create or replace` habría reemplazado la función entera por la
del 3/10** y le habría vuelto a abrir al alumno la diapositiva y la planilla
de la clase. No habría dado ningún error. Se aplicó con las dos sumadas
y se comprobó impersonando al profe y a dos alumnos, en un bloque que se
deshace solo, caso por caso: el rival mueve; ninguno mueve el color del otro,
ni dos jugadas, ni deshace la ajena; el alumno no cambia color, rival,
presentación ni planilla; el profe sigue libre, y con «ambos colores» el rival
se borra.

- **`verificar-game-state-protegido.js`** (sin navegador ni red) lee todas las
  versiones de la función en `supabase/migraciones/` y falla si una le devuelve
  al alumno menos columnas que la anterior. También mira los dos botones de
  `js/sesion.js`. Está probado que salta: sin `planilla` en la migración, con
  «Deshacer» atado otra vez a `canMoveNow()` y con «Jugar desde aquí» sin
  `puedeReescribirPartida()`.
- La política `game_state_update` se cambió con `alter policy` y no borrándola
  para volver a crearla: así no hay un instante sin política. Además, por
  `execute_sql` toda consulta con la palabra `drop` se queda colgada (ver «La
  huella no cuadraba» en sitio-e-infraestructura.md).
- **Si se mergea el PR #693**, su `supabase/pendientes/clase_dos_alumnos_juegan.sql`
  ya está aplicado: no se vuelve a correr, y la carpeta se borra del PR. Su
  otro archivo, `practica_limite_de_intentos.sql`, lo reemplazó
  `20261017180000_practica_intentos_por_alumno.sql` (PR #905).

## Las bromas en la clase: solo si el profe las enciende

Desde el 24/10/2026 las bromas entre compañeros llegan también a la clase en
vivo (antes, nunca): vienen apagadas, el profe las enciende con «🎭 Bromas
apagadas · Encender» al final de «Alumnos conectados» (`js/clase-bromas.js`,
tres horas o hasta que las apague), y cada alumno tiene entonces «Mandar una
broma». Le cae al compañero cuando tiene abierta una actividad (pregunta,
calentamiento, competencia, cuestionario, práctica, Formación, tiempo para
pensar). El detalle, en «Dónde cae una broma y la clase en vivo» de
`puntos-y-premios.md`.

## Los stickers del profe

Pedido del dueño el 28/10/2026: que el profe pueda mandarle a la clase un
dibujo del profe Oscar con una frase —enojado con «¡Esfuérzate más!», feliz
con «¡Muy bien!», aplaudiendo porque todo el grupo lo logró, extrañado con
«¿Y esa vara?», pensativo con «Mmmm…», despidiéndose con «¡Nos vemos la
próxima clase!»—, y que la frase se pueda cambiar.

- **Dónde**: «😀 Mandar un sticker del profe», al final de «Alumnos
  conectados», al lado del interruptor de las bromas (la barra «Tu material»
  tiene sus botones contados, `verificar-sesion-orden.js`). Abre un diálogo
  (`<dialog>` con `showModal()`, foco adentro, Esc cierra) con los dibujos;
  cada uno trae su frase sugerida, que el profe cambia si quiere, y «A quién»:
  toda la clase o un alumno conectado. Solo el profe (`role = 'profesor'`):
  quien administra no da clase.
- **Cómo viaja**: `game_state.sticker = {id, texto, para, at}`, igual que el
  tiempo para pensar. `protect_game_state_teacher_columns` se lo devuelve al
  alumno (la función se reescribió entera, con todas las columnas que ya
  protegía), la hora la cambia la base por la suya en cada sticker nuevo y la
  forma la revisa el CHECK `game_state_sticker_forma` (id de letras y guiones,
  frase hasta 120, `para` un uuid o nada). Comprobado impersonando el 28/10:
  lo del profe queda con la hora de la base, lo del alumno se revierte y una
  forma rara la rechaza el CHECK. Migración `20261028125408_game_state_sticker.sql`.
- **Cuánto se ve**: 8 segundos desde la hora de la base (`js/reloj-servidor.js`),
  abajo a la derecha, con su «×» para cerrarlo antes. Quien entra después no
  ve uno viejo. Al cerrar la clase se limpia con lo demás.
- **«Solo para» un alumno es privado en la pantalla, no en la base**: la fila
  de `game_state` la lee toda la clase abierta. Sirve para animar a uno («¡Tú
  puedes!»), no para decirle algo que el resto no pueda saber.
- **Se dice en voz**: una región viva aparte («Tu profe te manda un sticker:
  …»); el dibujo lleva su texto alternativo. En el proyector sale más grande
  (va suelto en el `<body>`, fuera de la lista blanca, que solo esconde lo de
  adentro de la clase).
- **Los dibujos** son los del avatar del profe Oscar que tienen frase (abajo):
  hoy 35, entre ellos «¿Vas a jugar esa?» con cara burlona, «Tan vagabundo», «Pobrecillo» con cara triste y «¡Qué jugadón!».

### El avatar del profe Oscar

Así se llama la caricatura del profe Oscar en todas sus poses y caras (44
hoy), y el dueño pidió guardarla bien porque se va a usar en más cosas.
Hecha en Canva a partir de sus fotos: la cara con su lunar en la mejilla, un
poco arriba de la barba, y la arruga entre las cejas; camisa y pantalón
negros, el reloj y las pulseras de colores; el logo blanco de Ajedrez
Integral en la camisa (salvo de espalda, de lado o con la mochila).

- **Los originales son la copia buena**:
  `herramientas/avatar-profe-oscar/originales/<id>.png`, en alta resolución
  (unos 1900 px de alto) y sin fondo. Están en `.assetsignore`: no se
  publican, y de ellos sale todo lo demás. También quedan en el diseño de
  Canva donde se hicieron.
- **La lista, una sola**: `js/avatar-profe-oscar.js` (`AvatarProfeOscar`), con
  el id, el texto alternativo y la frase que dice como sticker (`null` si no
  es un sticker: de frente, de espalda, la cara, las escenas). Una página que
  quiera el avatar lo toma de ahí.
- **La versión para la página**: `img/avatar-profe-oscar/<id>.webp`, de 480 px
  de alto (unos 20 KB), la genera `herramientas/avatar-profe-oscar.py` y no
  se edita a mano. Uno nuevo: el PNG en `originales/`, su línea en la lista y
  correr el script; `verificar-clase-stickers.js` exige que estén las tres
  cosas.
- **Los tableros**: el de «tablero-italiana» y el de la pantalla de
  «clase-en-linea» son la Apertura Italiana de verdad (las piezas del sitio,
  la posición comprobada con chess.js, puesta encima del dibujo). Los de
  «jugando» y «ensenando» son de adorno, en perspectiva y sin una posición que
  se lea: si alguno se usa donde importe la posición, se le pone una real.
- **Dónde se usa**: los stickers de la clase en vivo, la invitación de la
  vitrina de Herramientas y las «Aclaraciones del profe» de las grabaciones
  del taller (ver «Las aclaraciones del profe» en `paneles.md`).
- **Las frases van de tú**, como el sitio: «¡Esfuérzate más!» y «¿Vas a jugar
  esa?» (el profe las cambia al mandarlas si quiere decirlas de otra forma).

### La profe Pame: el avatar de CCDR POCOCI

Pedido del dueño el 11/11/2026: la academia nueva **CCDR POCOCI** (su
entrenadora es Pamela Salas, de la Comisión de Ajedrez Femenino) ve a la
**profe Pame** donde las demás ven al profe Oscar.

- **Los mismos 44 dibujos**, con los mismos id y las mismas frases, en
  `herramientas/avatar-profe-pame/originales/` (sin publicar) e
  `img/avatar-profe-pame/` (los arma `herramientas/avatar-profe-oscar.py`,
  que ahora recorre los dos profes). Hechos en Canva a partir de dos fotos
  suyas y con un dibujo del profe Oscar de guía de estilo: pelo largo
  castaño, polo azul con el logo de Ajedrez Integral, pantalón deportivo negro
  y tenis. Se exportaron desde el diseño «Avatar profe Pame — originales»
  y el fondo blanco se les quitó con un relleno desde el borde.
- **Los tableros**: en «tablero-italiana» se movieron las piezas del mismo
  dibujo hasta la Italiana (1.e4 e5 2.Cf3 Cc6 3.Ac4 Ac5, comprobada con
  chess.js); el de la pantalla de «clase-en-linea» estaba inventado y se
  redibujó entero con esa posición. «jugando» y «ensenando» son de adorno,
  como los del profe Oscar.
- **Quién la ve lo decide la academia, no la pantalla de cada página**:
  `js/avatar-profe-oscar.js` (la lista única) lee la marca que
  `js/marca-academia.js` guarda en el navegador (`academia_marca_v1`, con el
  `academia_id` de `mi_marca_academia()`) y, si es de la cuenta con sesión,
  busca su profe en `PROFE_DE_ACADEMIA` (por id: el nombre puede cambiar).
  `ruta()`, `porId()` y `conFrase()` ya devuelven el dibujo y el texto
  alternativo de ese profe, así que los stickers, el calendario del taller,
  Herramientas y el Centroamericano cambian solos.
- **Lo de siempre es el profe Oscar**: sin sesión, de dos o más academias,
  con la marca de OTRA cuenta guardada en la computadora, o en la primera
  página antes de que llegue la marca. Se lee síncrono porque los dibujos se
  pintan apenas abre la página; preguntarle a la base por cada dibujo sería
  otra consulta en cada página.
- **El texto alternativo** es el del profe Oscar con su nombre, salvo los
  que dicen algo que en su dibujo no está (`ALT_PAME`: la barba, el árbitro,
  el niño). Un profe nuevo es: sus originales, su carpeta en `PROFES`, su
  línea en `PROFE_DE_ACADEMIA` y correr el script.
- Lo revisa `verificar-clase-stickers.js` («Los otros profes» y «Quién ve a
  qué profe»).

### La profe Karina: el avatar de ADAPZ

Pedido del dueño el 11/11/2026: la profe Karina (Itzel Karina Rojas, la
directora de la Eliminatoria Cantonal JDN de Pérez Zeledón) para **ADAPZ**
(`e036444a-27ca-44b7-a18e-635c3d906e10` en `PROFE_DE_ACADEMIA`), como la
profe Pame para CCDR POCOCI.

- **Los mismos 44 dibujos**, en `herramientas/avatar-profe-karina/originales/`
  e `img/avatar-profe-karina/`. Hechos con la generación de imágenes de Canva
  desde una foto suya y aprobados por el dueño: piel morena, delgada, lentes,
  pelo largo con mechas, los tatuajes de los antebrazos, camisa blanca con el
  logo de Ajedrez Integral en el pecho, pantaloneta azul marino con el logo
  en un solo lado y tenis blancos con «ALE». Se exportaron al doble desde el
  diseño de Canva «Lienzo vertical en blanco», se bajaron al tamaño nativo y
  el fondo blanco se quitó con un relleno desde el borde (como los de la
  profe Pame).
- **Los tableros**: Canva los dibujó con posiciones imposibles (9 columnas
  en el mural, piezas inventadas en la pantalla). En «tablero-italiana» se
  pidió el mural vacío, con la mano afuera, y en los dos se pegó la Italiana
  (1.e4 e5 2.Cf3 Cc6 3.Ac4 Ac5, comprobada con chess.js) dibujada con
  `herramientas/lib/tablero-svg.js`, las piezas del sitio; en el mural se
  devolvió encima la mano de la profe. «jugando» y «ensenando» son de adorno.
- **El texto alternativo**: `altDe()` toma el del profe Oscar con el nombre
  de la profe (`PROFES[…].nombre`), salvo lo que su dibujo cambia
  (`ALT_PROPIO`: la barba, la árbitra, la niña, y en Karina «esa-no-es», que
  dice que no con la mano y no con el dedo).
- **Su bot no existe**: `js/chess-bot.js` solo tiene libro de Oscar y de la
  profe Pame, así que en ADAPZ se sigue jugando contra Oscar (lo que ya dice
  su tarjeta).
- **En la página del torneo** la ve todo el que entra, con o sin sesión:
  ver «La profe Karina ayuda en la página» en `juegos-y-torneos.md`.

### El profe Sebas: el avatar de un profesor, no de una academia

Pedido del dueño el 21/11/2026: «crear el avatar del profe Sebas», desde sus
fotos, y después: «solo agrega al profe Sebas para que pueda enviarle sus
avatares a sus estudiantes». Es el primer avatar **de un profesor** y no de
una academia.

- **Lo que él manda sale con su dibujo**: los stickers de SU clase, en su
  pantalla (el cuadro para elegirlos) y en la de sus alumnos, sea cual sea la
  academia de quien mira. `PROFE_DE_PROFESOR` (`js/avatar-profe-oscar.js`)
  guarda el id de su cuenta (por id: el nombre puede cambiar) y
  `profeDeProfesor(idDelProfesor)` contesta su avatar o, si ese profesor no
  tiene uno, el de la academia de quien mira, como siempre.
- **No cambia el resto de la plataforma de sus alumnos**: el bot, el «¿Te
  ayudo?» y las páginas siguen saliendo de la academia (`PROFE`). No tiene
  línea en `PROFE_DE_ACADEMIA`.
- **Sin migración**: `game_state.sticker` sigue siendo `{id, texto, para,
  at}`. Quién lo manda ya se sabe —el dueño de la clase, `boardOwnerId` en
  `js/sesion.js`—, así que `ClaseStickers.mostrar()` y `montarProfe()`
  reciben `profe` y no hace falta guardarlo en la fila ni tocar el CHECK.
- Otro profesor con avatar propio: sus originales, su carpeta en `PROFES` y
  su línea en `PROFE_DE_PROFESOR`.

- **Los mismos 44 dibujos**, en `herramientas/avatar-profe-sebas/originales/`
  (sin publicar) e `img/avatar-profe-sebas/`. Hechos con la generación de
  imágenes de Canva: pelo castaño ondulado y despeinado, lentes de marco
  negro arriba y transparente abajo, ojos verde avellana, polo azul marino con
  el logo blanco en el pecho, pantalón negro y tenis negros de lona.
- **La cara costó cinco intentos, y la aprobó el dueño.** Las tres primeras
  salieron genéricas y aniñadas (ojos grandes y redondos, cachetes): se
  juzgaron en la miniatura de Canva, que no deja ver la cara. Lo que sirvió:
  una foto de frente y bien iluminada como referencia principal, describir
  los rasgos uno por uno y **mirar el dibujo de cerca antes de mostrarlo**
  (pegándolo agrandado en un borrador de Canva que se descarta).
- **Las demás poses salen de la pose base aprobada**, como única imagen de
  referencia y con el mismo texto del personaje en cada pedido: así no cambia
  de cara de un dibujo a otro. Quedaron en el diseño de Canva «Avatar profe
  Sebas — originales», en hojas de varias poses a tamaño nativo (una página
  de Canva no pasa de 25 millones de píxeles), que se exportan y se cortan.
- **El fondo** se quita con un relleno desde el borde, y además los huecos
  blancos encerrados (entre el brazo y el cuerpo), que ese relleno no
  alcanza. El logo de la camisa también es un blanco encerrado: se distingue
  porque lo rodea la camisa y no toca piel.
- **Los tableros**: se pidieron vacíos (el mural, con la mano fuera; la
  pantalla, en blanco) y en los dos se pegó la Italiana (1.e4 e5 2.Cf3 Cc6
  3.Ac4 Ac5, comprobada con chess.js) dibujada con
  `herramientas/lib/tablero-svg.js`. En la primera versión del mural la mano
  tapaba f3, justo donde va el caballo: se volvió a pedir. «jugando» y
  «ensenando» son de adorno.
- **El texto alternativo**: `altDe()` ya sabe decir «del profe Sebas» (antes
  armaba «de » + el nombre, que con un profe daba «de el profe»). Lo suyo en
  `ALT_PROPIO`: no tiene barba («mmm») y de árbitro lleva tabla de planillas.
- **Si algún día lo ve una academia entera**: su línea en
  `PROFE_DE_ACADEMIA` y revisar `js/profe-ayuda.js`, que hasta hoy solo
  habló con profesoras.
- Lo revisa `verificar-clase-stickers.js` («Los otros profes», «El avatar de
  un profesor» y, en la página, el sticker del profe Sebas visto por una
  alumna). Roto a propósito (pintando el dibujo de la academia), salta.

### La profe Pame ayuda en el panel

El dueño pidió el «¿Te ayudo?» del Centroamericano (`js/centroamericano-profe.js`)
«pero con los avatares de la profe Pamela», y lo quiso en la Academia: a los
alumnos de CCDR POCOCI les sale en su panel (`clases.html`) un botón con la
cara de la profe Pame abajo a la derecha, y al tocarlo, las preguntas que más
hacen, cada una con su respuesta, su dibujo y un botón a la página que la
resuelve (`js/profe-ayuda.js`).

- **Solo a quien ve a la profe Pame, es alumno y mira su propio panel.** Lo
  monta `js/clases.js` con `ProfeAyuda.montar(profile)` cuando ya sabe quién
  entró; la academia la decide `js/avatar-profe-oscar.js`, como el avatar y el
  bot. Un profesor de la academia no la ve (su panel es otro), ni quien mira
  el panel de otra persona.
- **Las respuestas dicen lo que ya dice el panel** (las tarjetas de
  `js/clases.js`): nada inventado, sin inteligencia artificial. Al cambiar una
  tarjeta de nombre, se cambia también su respuesta.
- Es un módulo aparte y no una copia del del Centroamericano: aquel depende de
  `CentroamericanoVivo` (idiomas, diálogos de esa página) y sus respuestas
  mueven la página en vez de llevar a otra. El aspecto sí es el mismo, con los
  colores de la plataforma (`css/styles.css`, `.profe-ayuda-*`): texto
  #102a43 sobre blanco, y en oscuro blanco sobre `--c-brand-900`.
- El globito «¿Te ayudo?» sale solo la primera vez en cada aparato
  (`profe_ayuda_visto`); con una ventana abierta, la profe se aparta.

- **También la profe Karina, en ADAPZ** (11/11/2026). El mismo módulo sirve a
  cualquier profe que no sea el profe Oscar y habla con su nombre
  (`PROFES` de `js/avatar-profe-oscar.js`). «¿Puedo jugar contra ti?» solo
  la contesta la profe con bot propio (`CON_BOT`); las demás dicen que se
  practica contra Oscar. Cada profe puede tener preguntas suyas (`PROPIAS`):
  la profe Karina lleva a la página de la eliminatoria JDN, sin fechas (las
  dice la página).

Lo prueba `verificar-profe-ayuda.js`: que cada respuesta lleve a una página que
existe, que cada dibujo sea de esa profe, a quién le sale (con un
documento de mentira), quién contesta lo del bot y el orden de los scripts.
Roto a propósito (quitando la condición de alumno), salta.

### Si la marca guardada estaba vieja, la página se corrige sola

El dueño vio que a los alumnos de CCDR POCOCI les seguía saliendo «Juega contra
Oscar». El código estaba bien: el profe se decide **al cargar la página** con
la marca guardada en el aparato (`academia_marca_v1`), porque se dibuja antes
de que llegue la sesión, y esa marca estaba vacía (los alumnos habían quedado
en dos academias por un rato, y con dos `mi_marca_academia()` no devuelve
nada). Lo mismo le pasa a cualquiera la primera vez que entra en un aparato: la
página pinta a Oscar y lo corrige recién en la siguiente.

- `js/marca-academia.js`, cuando pide la marca fresca, la compara con el profe
  que se pintó (`profeAlDia()`): si le toca otro, **recarga la página una vez**.
  `sessionStorage` impide recargar dos veces seguidas por el mismo profe, así
  que no hay bucle aunque la marca vuelva a cambiar.
- Solo pasa cuando la marca guardada no era la de verdad: con la marca al día,
  el profe pintado ya es el que toca y no se recarga nada.

Lo prueba `verificar-profe-ayuda.js` («Si la marca guardada estaba vieja…»: los
cinco casos, con el módulo cargado en Node). Roto a propósito, salta.

### La profe Pame en el resto de la plataforma

Además del avatar, el bot, la tarjeta «Juega contra mí» y el «¿Te ayudo?», lo
que el alumno de CCDR POCOCI leía del profe Oscar en las páginas escritas a
mano: la tarjeta del bot en Juegos (`juegos.html`), el título de `bot.html` y
el «está el bot de Oscar» de Competir cuando no hay nadie en línea.

- **Las páginas no se duplican**: el elemento lleva `data-profe-pame="…"` con
  el texto de ella (también el `<title>`), y la imagen
  `data-profe-pame-src="cara"`; `js/avatar-profe-oscar.js` los cambia al cargar
  (`vestirPagina()`) solo a quien ve a la profe Pame. Quien no, ve la página
  tal cual está escrita. Lo que arma el código (Competir) pregunta
  `AvatarProfeOscar.PROFE`.
- `bot.html` es el bot de niveles para las variantes, no el que juega con el
  libro de cada profe (`tablero.html`): se le cambia el nombre porque en la
  plataforma es «el bot del profe», y para un alumno de Pococi el profe es ella.
- La sección del bot en Informes y en el informe a la casa
  (`js/tiempo-secciones.js` y `SECCIONES` de la función) dejó de decir «El bot
  de Oscar» y dice **«Partidas contra el bot»**, para todas las academias: la
  función que manda el correo no sabe qué profe le toca a cada academia (eso
  vive en `js/avatar-profe-oscar.js`) y un nombre neutro no miente en ninguna.
- Sin cambiar: las páginas sobre Oscar mismo (`sobre-oscar.html`, la portada).

Lo prueba `verificar-profe-ayuda.js` («La profe Pame en el resto de la
plataforma»: `vestirPagina()` con un documento de mentira para las dos
academias, y que cada página lo cargue). Roto a propósito, salta.

## La cámara en la clase en vivo

Pedido del dueño el 29/10/2026 (de las mejoras de la cámara que lee el
tablero): que el profe juegue o muestre en su tablero de verdad y la clase lo
vea en el suyo.

- **«🎥 Cámara»**, en «Tu material» (antes de «Armar posición», que va
  último), abre un panel (`js/clase-camara.js`): en el celular, la cámara
  (`camara-tablero.html`, que ahora abre también quien da clase) calibrada
  encima del tablero y «Transmitir en vivo»; el profe escribe ese código de 8
  letras y se conecta. El código queda recordado en el navegador.
- **Cada jugada que la cámara anota entra por `board.jugar()`**, la MISMA
  puerta que el clic: queda en `game_state` (con `pushBoardState`), la
  planilla, el PGN y la evaluación igual que si la hubiera hecho a mano. Si
  entrara por su propio camino, el día que el clic cambiara (otra cosa que
  hacer después de cada jugada) la de la cámara quedaría atrás sin que nada
  fallara.
- **Solo entra lo que alarga la partida de la clase** (`ClaseCamara.faltan`:
  misma posición de salida y la de la clase es el principio de la de la
  cámara). Si la cámara tiene otra partida (el profe armó otra posición, o la
  cámara empezó otra), no se toca nada y se dice qué hacer.
- **Mientras el profe repasa una jugada vieja o arma una posición, las
  jugadas esperan**: entrar ahí sería crear una variante (`jugar()` en la
  historia la vuelve una). Se reintenta cada 1,5 s y entran al volver al vivo.
- Solo escucha el canal de la cámara: al conectarse le pide su partida
  («pedir»), y nada más. Una cámara de un torneo (con `torneo`) se ignora.
- El proyector, el control remoto, «Ver como» y la vista previa no lo montan.

Lo prueba `verificar-clase-camara.js` (en `sesion.html` de verdad con el
doble: el botón del profe y no de la alumna, el código, las jugadas que
entran también con lo nuevo, otra partida que no toca nada, la espera
mientras se repasa y «Desconectar»). Roto a propósito, salta.

## 100 maestros dijeron

`maestros-dijeron.html` (18/11/2026), un juego por equipos para proyectar en
la clase, al lado del tablero de preguntas (se llega desde Cuestionarios). Sale
una posición de una apertura conocida y los equipos adivinan qué jugaron ahí
los maestros; cada jugada vale lo que pesa («52 de cada 100»). Con tres fallos
el turno pasa al otro equipo. La idea de un concurso de encuestas salió de
Chessgora («100 Ajedrecistas Dijeron»).

- **Los datos son de verdad**: las partidas de maestros del explorador de
  Lichess, por la Edge Function `explorador-maestros` (la del explorador de la
  clase, que guarda lo que contesta). Un «100 ajedrecistas dijeron» con
  respuestas puestas a mano sería una encuesta inventada presentada como real;
  por eso el nombre dice «maestros» y la pantalla dice la fuente.
- **Ninguna posición se inventa**: cada una sale de jugar con chess.js una
  línea de la lista (`APERTURAS` de `js/maestros-dijeron.js`); una línea que
  no se puede jugar se descarta. Una posición con menos de tres respuestas
  (de al menos 1 de cada 100, sin redondear) se salta.
- **Lo que dice el equipo** se entiende en español y en inglés: Cf3 = Nf3,
  Ab5 = Bb5, 0-0 = O-O, sin importar la x ni el jaque. La R mayúscula es el
  Rey, como se escribe acá; por eso la jugada de chess.js (en inglés) se limpia
  pero NO se traduce: traducida, la torre «Rd1» pasaba a rey. Se muestra en
  español.
- No escribe nada en la base: los equipos no son cuentas y los puntos son del
  juego. Solo quien da clase o administra lo arma (como el tablero de
  preguntas). El tablero se dibuja con `ChessPieceSVG` y dice la posición en
  texto («Posición después de 1.e4 e5 2.Cf3. Juegan negras.»); los nombres de
  los equipos van por `textContent`.

Lo prueba `verificar-maestros-dijeron.js`: las cuentas en Node (las 15
aperturas con chess.js, el peso, la notación, el turno y los fallos, el podio)
y la página con su marcado y un doble de la función (solo para quien da clase,
el tablero, destapar y sumar, tres fallos, sin token). Con la jugada de chess.js
traducida, salta.

## El explorador de aperturas en la clase

`js/clase-explorador.js`, el panel «📚 Aperturas de maestros» junto al motor
(18/11/2026). Muestra qué jugaron los maestros en la posición del tablero de la
clase: la apertura con su código ECO, cuántas partidas pasaron por ahí y, por
cada jugada (las ocho más jugadas), qué parte de las veces se juega y cuánto
ganan blancas, tablas y negras. La idea salió de Chessgora, que lo tiene al
lado del tablero del maestro.

- **Solo lo ve el profesor**, como el motor. No se monta en el proyector ni en
  el control remoto, y a los alumnos no les llega nada.
- **Arranca apagado.** Cada posición nueva es un pedido a la Edge Function
  `explorador-maestros` (la misma de «Dónde deja la teoría», en
  `docs/decisiones/paneles.md`), que le pregunta a Lichess con el token del
  servidor y guarda la respuesta 180 días. La mayoría de las clases no son de
  aperturas: encendido siempre, gastaría pedidos en finales y táctica.
- **Se entera de la posición dentro de `updateEngineEval()`** de `sesion.js`,
  antes de mirar si el motor está encendido. Es el único lugar por donde pasa
  cada cambio del tablero del profe; un segundo aviso aparte se olvidaría en el
  próximo camino nuevo.
- **Una posición por vez, con 450 ms de espera**: el profe que recorre una
  línea rápido no pide cada jugada, solo donde se para. Lo ya preguntado en la
  clase se guarda en la página y no se vuelve a pedir.
- **Las cifras van escritas** («ganan blancas 45 % · tablas 30 % · ganan negras
  25 %»); la barrita de colores es `aria-hidden` y no lleva ningún dato que no
  esté en el texto.
- **El permiso de la función se amplió**: antes solo contestaba a quien tenía
  la preparación de rivales activada (`puedo_preparar_rivales()`); ahora
  también a todo profesor y a quien administra. Las dos preguntas van con la
  sesión de quien llama (pasan por `antes_de_cada_pedido()` y la RLS de
  `profiles`), nunca con la clave de servicio. Sigue sin ser un proxy abierto:
  solo `/masters` y solo FEN válidos.
- Sin `LICHESS_TOKEN` en el servidor, el panel lo dice con el mismo texto que
  la preparación de rivales.

Lo prueba `verificar-clase-explorador.js`: las cuentas en Node; el panel con el
marcado de `sesion.html` y un pedido falso (apagado no pide, encendido pide una
vez, mover rápido pide solo la última, lo visto no se repide, fuera de teoría
lo dice, el 403 dice que no está activo); y el cableado (`updateEngineEval`, el
bloque del profe, el permiso de la función). Con la espera en 0, salta.
