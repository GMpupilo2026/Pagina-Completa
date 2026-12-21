# Permisos y roles

Notas de diseño para Claude, sacadas del CLAUDE.md de la raíz: quién ve y toca qué: profesores, equipos, subgrupos, coordinación, supervisión, academias y la seguridad de la base.
El índice de todos los temas y las reglas que valen para todo el sitio
están en `CLAUDE.md`.

## Varios profesores por alumno, cada uno con su propia clase en vivo

El sitio pasó de asumir un solo profesor (Oscar) a soportar varios, cada uno
viendo y gestionando **solo sus propios alumnos asignados** — no toda la
plataforma — y pudiendo dar clase en vivo al mismo tiempo que otro profesor
sin pisarse.

- **`public.profile_teachers` (alumno, profesor) es la verdad**: un alumno
  puede tener **varios** profesores y todos lo ven. Lo decide la persona
  administradora desde `admin.html`, o queda asignado automático a quien lo
  invita (`create-student`). Nadie escribe esa tabla desde el navegador —no
  tiene política de insert/update/delete—: solo las Edge Functions con la
  service role, igual que el cupo de invitaciones.
- **`profiles.teacher_id` ya NO decide permisos.** Se quedó con un papel más
  chico: el **profesor principal**, o sea el que viene preseleccionado cuando el
  alumno entra a clase. Lo mantiene solo el trigger
  `profile_teachers_sincroniza_principal`: al sumarle el primer profesor queda
  ese, y al quitarle el principal pasa a otro de los que le queden o a NULL. Los
  dos no pueden contradecirse porque nadie lo escribe a mano.
- `profiles.grupo` es un texto libre (equipo/subgrupo) puramente organizativo,
  sin efecto en permisos.
- `public.my_profile()`: función `SECURITY DEFINER` que da el rol/is_admin de
  quien llama sin volver a pasar por la RLS de `profiles`. **Su tercera
  columna, `teacher_id`, ya no la usa ninguna política** (se dejó para no tener
  que volver a crear las 66 políticas que la nombran en su alias).
- **Las dos preguntas que hace toda política de profesor** tienen su función,
  también `SECURITY DEFINER` para no morderse la cola con la RLS de `profiles`:
  `soy_profesor_de(alumno)` ("este alumno es mío") y `es_mi_profesor(uuid)`
  ("esto lo creó/es de uno de mis profesores"), más `soy_profesor_de_alguno()`
  y `soy_profesor_de_todos()` para las partidas, y `es_companero(otro)` para
  "compartimos profesor". **Al escribir una política nueva se usan estas, nunca
  la columna.** Antes, TODA política de "profesor" era `role = 'profesor'` a
  secas (cualquier profesor veía y gestionaba absolutamente todo).
- Reescribir esto fueron **38 políticas** de las 68 que nombraban `teacher_id`;
  las otras 30 solo la mencionaban dentro del alias de `my_profile()` y no
  hacía falta tocarlas.
- **`es_companero()` arregló una fuga que ya existía**: la regla de "compañeros
  de clase" era "tenemos el mismo `teacher_id`", y un profesor también tenía
  `teacher_id` puesto (el de quien lo creó). Resultado: un profesor nuevo, sin
  un solo alumno asignado, veía los 30 perfiles y las 56 respuestas de la clase
  entera de quien lo creó. Ahora `profile_teachers` solo tiene alumnos como
  `student_id`, así que un profesor nunca es "compañero" de nadie.
- **Tablero en vivo**: `game_state` dejó de ser una fila única global
  (`CHECK (id = 1)`) — ahora cada profesor tiene su propia fila
  (`owner_id`, único). `variant_nodes` igual, vía `teacher_id`. `questions`,
  `class_sessions`, `practice_sessions` y `saved_games` ya tenían
  `created_by`: solo hacía falta filtrar por ahí en vez de tratarlos como
  globales (antes, por ejemplo, un profesor cerraba SIN darse cuenta la
  pregunta o la ronda de práctica abierta de cualquier otro profesor).
- En el cliente (`sesion.html`, `clases.html`), todo gira alrededor de
  `boardOwnerId`: el propio id si es profesor, o **la clase que eligió** si es
  alumno — todas las consultas, canales de Realtime y el canal de presencia
  (`clases-presence:<boardOwnerId>`) se filtran por ahí. Un alumno sin ningún
  profesor ve un aviso pidiendo que se le asigne uno, en vez de mezclarse con
  la clase de otro.
- **`js/clase-elegida.js` decide en qué clase está mirando el alumno**: la que
  eligió la última vez, o —la primera vez— la que tiene clase abierta ahora, o
  la de su profesor principal. El selector **solo aparece con dos o más
  profesores**: con uno sería un control que no hace nada. Se lo sirve
  `public.mis_clases()`, que dice de cada profesor si tiene clase abierta en
  este momento.
- **Cambiar de clase recarga la página, a propósito.** Todo cuelga de
  `boardOwnerId`; cambiarlo en caliente obligaría a desmontar y volver a montar
  cada consulta, cada canal de Realtime y el de presencia, y cualquiera que
  quedara colgado del profesor anterior seguiría recibiendo su clase — justo lo
  que este cambio viene a evitar. La clase elegida vive en `localStorage` y
  **no** se sincroniza entre aparatos: es de dónde se está mirando, como el
  tema.
- `class_chat_messages` no tiene tablero ni sesión: se filtra directo por quién
  es profesor del alumno del hilo (el chat es continuo, no "de una clase
  puntual"). Con dos profesores, los dos ven y escriben en el mismo hilo.
- **Quién ve a quién ya lo hace cumplir la base, no las páginas.** Está
  comprobado impersonando roles en SQL: un profesor solo recibe sus alumnos en
  `profiles` y solo sus filas en `training_progress`, `training_state`,
  `platform_activity_log`, `class_attendance`, `question_answers` y las demás.
  Las funciones de informes (ver abajo) piden los alumnos **sin filtro de
  profesor a propósito**: el filtro es de la RLS. Si algún día hay que tocarlo,
  se toca la política, no la consulta.
- **Sus profesores no los puede cambiar el propio alumno.** `profiles_update_own`
  deja a cada quien editar su fila, y el trigger
  `protect_profiles_identity_columns` revierte `role`, `email`, `is_admin`,
  `teacher_id`, `invitaciones_max` e `invitaciones_usadas`. Y a
  `profile_teachers`, que es lo que de verdad manda, no se puede escribir desde
  el navegador. El trigger respeta la marca local
  `ajedrez.sincronizando_profesores` **solo** para `teacher_id`, para no
  deshacer en silencio lo que pone el trigger del principal — el mismo fallo
  callado que tuvo el contador de invitaciones.
- **Cupo de invitaciones por profesor.** `profiles.invitaciones_max` es cuántos
  alumnos nuevos puede invitar por su cuenta desde la Academia, y
  `invitaciones_usadas` lo que lleva gastado. Lo fija quien administra desde
  `admin.html`; **quien administra no tiene tope**. El descuento lo hace
  `create-student` llamando a `public.consumir_invitacion()`, que comprueba y
  descuenta **en una sola operación**: dos pestañas invitando a la vez no pueden
  pasarse del cupo. Si la invitación falla después, `devolver_invitacion()` la
  repone. Las dos funciones tienen el `execute` revocado de `anon` y
  `authenticated`: solo las llama la Edge Function con la service role.
  `invitaciones_usadas` **no baja** al reasignar o borrar un alumno: lo que se
  controla es cuántas invitaciones manda, no cuántos alumnos tiene hoy.
  - Cuidado con el trigger: es el mismo que protege las columnas, así que las
    dos funciones ponen la marca local `ajedrez.contando_invitaciones` y el
    trigger la respeta **solo** para esas dos columnas. Sin eso el contador
    tenía un fallo silencioso — el trigger deshacía el aumento y la función
    igual devolvía `ok`, porque el `RETURNING` trae la fila ya revertida y
    `found` sigue siendo cierto.
- **Asignar alumnos se hace en lote.** En `admin.html`, cada alumno tiene una
  etiqueta por profesor con su ✕ para quitarlo y un selector para sumar otro
  (manda la lista completa con `set_teachers`: lo que no esté, se quita).
  Además se pueden marcar alumnos (o un grupo entero desde su encabezado) y
  mandarlos a un profesor con `assign_bulk`, que ahora lleva **modo**:
  *agregar* ese profesor a los que ya tienen, *reemplazar* a todos por él, o
  *quitarlo*. Se asegura de que todos sean alumnos. Así se reparte de verdad:
  "todo 7° B al profesor nuevo", no fila por fila. El panel "Profesores" de esa
  misma página muestra cuántos alumnos tiene cada uno —un alumno compartido
  cuenta para los dos— y su cupo, y **avisa si hay alumnos sin ningún profesor
  asignado**: esos no salen en los informes de nadie. Al agrupar la lista por
  profesor se usa el principal, con un "(+ otros profesores)" cuando tiene más.
- **Al tocar esto, correr `node herramientas/verificar-varios-profesores.js`**
  (con el sitio en localhost:8777 y playwright). Comprueba en un navegador de
  verdad lo que manda el panel —las etiquetas, quitar y agregar, los tres modos
  del lote, los conteos— y qué clase elige `js/clase-elegida.js`. Lo que hace
  cumplir la base se comprobó impersonando roles en SQL, con una foto de "quién
  ve qué" antes y después: el único cambio fue el que se buscaba.
- **Regla permanente: todo lo que se haga para los profesores se hace también
  para quien administra**, con el mismo alcance que ya le da la base (el
  profesor ve lo suyo; quien administra, todo). En la práctica: `informes.html`
  trata `is_admin` como profesor, y lo que aparezca ahí para profesores
  aparece igual para administradores; si una función nueva vive en otra
  página, `admin.html` la enlaza.

### Un profesor también puede ser alumno de otro

Ronaldo y Sebastián dan clase a los suyos y estudian con Oscar. **No se les
cambia el rol: siguen siendo `profesor`, con todo su poder sobre sus alumnos, y
además tienen profesor.** La verdad es la de siempre, `profile_teachers`
(alumno, profesor): la tabla nunca pidió que el alumno tuviera `role = 'alumno'`
(solo prohíbe ser profesor de uno mismo) y las políticas de todo lo que hace un
alumno —tareas, exámenes, clase, chat…— preguntan por la relación
(`profesores_de`/`alumnos_de`), no por el rol. Se comprobó: de las políticas
solo `retos_ejercicios_insert` mira el rol del rival, y ninguna pide
`<> 'profesor'`. Lo que se quedaba corto eran las **listas de alumnos de un
profesor**, que filtraban `role = 'alumno'`: Ronaldo era alumno de Oscar en la
base y no salía en nada de Oscar.

- **`interno.profesor_alumno_mio(id)`** es lo que se le suma a `role =
  'alumno'` en esas listas, con el mismo patrón de siempre: `(p.role = 'alumno'
  or interno.profesor_alumno_mio(p.id))`. Un profesor que estudia sale en las
  listas de **su profesor** (directo o por un equipo), en las de quien coordina
  si está bajo su coordinación y en las de quien administra; **no** en las de
  un tercero: Mora no ve en sus Informes a Ronaldo, que es alumno de Oscar y no
  suyo. Comprobado impersonando roles en SQL (revertido): Oscar pasa de 66 a 67
  alumnos y ve a Ronaldo en `informes_resumen_alumnos`; Mora, con 0; Ronaldo
  conserva sus 86 y `mis_clases()` le trae la de Oscar.
- La migración `profesores_tambien_alumnos` reescribe catorce funciones (las
  de Informes, el panel del profesor, los avisos, «se caen del plan»…) sobre el
  cuerpo que tienen en la base, y **falla si alguna ya no trae la línea**, en
  vez de dejarla sin cambiar. Se tocaron a mano `mandar_plan_rival` (un
  profesor puede mandarle el plan de un rival), `justificar_ausencia` (quien
  estudia con alguien puede justificar) y `coord_set_profesores` (quien
  coordina le puede asignar profesores a un profesor).
- **Lo que NO cambió, a propósito**: `acceso_vigente()`/`acceso_resumen()` (el
  corte de acceso es de los alumnos; a un profesor no se le corta), los
  conteos de academias y del supervisor, el marcador del salón y los equipos
  (`equipo_alumnos` sigue siendo de alumnos: un entrenador que a la vez fuera
  alumno del mismo equipo se tendría de profesor a sí mismo), y «Panel de:»
  (`panel_profesor_de`), que cuenta con la persona mirada, no con quien mira.
  `profile_teachers_suma_a_la_academia` tampoco: un profesor que estudia no
  entra solo a la academia de su profesor.
- **Quien administra lo asigna** desde la ficha de la cuenta («Estudia con»,
  `set_teachers`, que ahora acepta a un profesor). Antes `set_teachers` y
  `assign_bulk` solo aceptaban alumnos; `assign_bulk` (el lote) sigue así. **Al
  subir a un alumno a profesor, `admin-manage-users` ya no le borra sus
  profesores** —lo hacía para que la fila no quedara colgada—, y `cambiar_rol`
  nunca lo hizo. Por eso Juan José Picado y Profe Keisy ya estaban asignados a
  Karina Rojas, y desde esta migración salen en sus Informes como alumnos.
- **Las pantallas donde se elige a quién mandarle algo** (Tareas, Exámenes,
  Proyecto, el plan de un rival, Juegos) piden `role = 'alumno'` y suman a los
  profesores que estudian con `js/alumnos-mios.js`
  (`profesores_que_estudian_conmigo()`, `SECURITY INVOKER`, así que pasa por la
  RLS). Si la llamada falla, la lista queda como estaba.
- **Y la misma lista se recorta a SUS alumnos** (`mis_alumnos_para_mandar()`,
  25/11). Quien estudia con otro ve a sus compañeros de la misma academia (la
  rama de compañeros de `profiles_select`), y con `role = 'alumno'` salían en
  «Para quién» como si fueran alumnos suyos. Al marcar uno, `crear_tarea`
  chocaba con `tareas_insert` («new row violates row-level security policy»)
  y no salía la tarea para nadie: Sebastián Mora lo intentó diez veces el
  25/11 (veía 63 alumnos y tiene 53). La función es `SECURITY INVOKER`,
  pregunta con `interno.alumnos_de()` —la misma que decide `soy_profesor_de()`—
  y devuelve una sola fila jsonb (`{todos: false, ids: […]}`, o `{todos: true}`
  para quien administra) para no pasar por el corte de mil filas. Si falla,
  tampoco se recorta: la base vuelve a comprobarlo al mandar. Lo hace
  `sumarProfesores()`, así que vale en las seis pantallas (también Temporada).
- **Su lado de alumno**: la tarjeta «También eres alumno» en su panel
  (`cargarLadoAlumno()` de `js/clases.js`, solo si `mis_clases()` trae a
  alguien) lleva a la clase de su profesor con `sesion.html?como_alumno=1&profe=<id>`;
  Tareas y Exámenes le suman «Tus tareas / exámenes como alumno» debajo de lo de
  dar clase. En la sesión, `como_alumno=1` lo vuelve alumno de esa clase
  (`comoAlumnoDeOtro`): `isTeacher` en falso, presencia con `role: "alumno"`
  —si no, no sale en «Alumnos conectados» de Oscar— y en el chat lo suyo se
  pinta como de alumno (`sender_id <> student_id` decide qué es del profe, ya no
  el rol). El parámetro se queda en la dirección para que el selector de clase,
  que recarga, no lo devuelva a su propia clase. Quien administra no es alumno
  de nadie: no ve nada de esto.

**Al tocarlo, correr `node herramientas/verificar-todo.js profesor-alumno
tareas examenes`.** Para probar la parte de la base, impersonar roles en SQL
con una fila de `profile_teachers` dentro de una transacción que se revierte.

### Equipos: un alumno en varios a la vez, un equipo con cualquier cantidad de entrenadores

**No es lo mismo que `profiles.grupo`.** Ese campo sigue exactamente como
estaba: texto libre, uno solo por alumno, sin ningún efecto en permisos, solo
para ordenar la lista de `admin.html`. "Equipos" es un sistema aparte, real,
con dos tablas puente (`equipo_alumnos`, `equipo_entrenadores`) — muchos a
muchos en los dos sentidos — y **con efecto directo en permisos**: estar en un
equipo con un entrenador le da a ese entrenador los mismos permisos que ya le
da tenerlo asignado directo en `profile_teachers`, sin límite de dos ni de
ningún otro número chico.

- **`profesores_de(alumno)` y `alumnos_de(profesor)` son la ÚNICA fuente de
  esa unión** (asignación directa ∪ la que da compartir un equipo). Se
  agregaron en la migración `equipos_varios_por_alumno_y_entrenador` y las
  cinco funciones que ya hacían cumplir "quién es profesor de quién"
  (`soy_profesor_de`, `es_mi_profesor`, `soy_profesor_de_alguno`,
  `soy_profesor_de_todos`, `es_companero`) se reescribieron sobre ellas, igual
  que `pueden_jugar_entre_si()`, `puedo_armar_partida_con()`,
  `alumnos_del_profesor()`, `mis_clases()` y el trigger
  `avisar_clase_abierta()`. Ninguna política de RLS cambió: todas llaman a
  estas funciones y no a la tabla, así que las 38 políticas que ya usaban
  `soy_profesor_de()`/`es_mi_profesor()`/etc. quedaron con el permiso ampliado
  sin tocarlas — el mismo principio que ya regía para `profile_teachers` sola,
  extendido un nivel más: **al preguntar quién es profesor de quién se usa
  `profesores_de()`/`alumnos_de()`, nunca `profile_teachers` ni `equipo_*`
  directo.**
  - Comprobado con datos reales antes de escribir nada nuevo encima: sin
    ningún equipo creado, `profesores_de()` da exactamente lo mismo que
    `profile_teachers` sola (0 diferencias en 87 alumnos). Y con un equipo de
    prueba (creado y borrado en la misma comprobación, sin dejar rastro), el
    entrenador del equipo aparece en `profesores_de()` del alumno y viceversa.
  - **`es_companero()` y "compañeros de equipo" quedan cubiertos gratis.**
    `profesores_de(alumno)` no es "el entrenador que a MÍ me asignaron dentro
    del equipo": es TODOS los entrenadores de cada equipo al que el alumno
    pertenece. Dos alumnos del mismo equipo comparten automáticamente esos
    entrenadores en la intersección de `profesores_de()`, así que no hizo
    falta una regla aparte de "somos del mismo equipo" en `es_companero()` ni
    en `pueden_jugar_entre_si()`.
- **`equipos`, `equipo_alumnos` y `equipo_entrenadores` no tienen política de
  insert/update/delete**, igual que `profile_teachers`: solo se escriben desde
  la Edge Function `admin-manage-users` con la service role, y solo quien
  administra puede llamarlas (mismo nivel que `assign_bulk`/`set_teachers`,
  no el de `soy_coordinador()`). Acciones nuevas: `equipo_create`,
  `equipo_rename`, `equipo_delete`, `equipo_set_alumnos` y
  `equipo_set_entrenadores` — estas dos últimas, igual que `set_teachers`,
  **dejan la lista EXACTAMENTE como se mandó**: lo que no esté, se quita. El
  único tope es de cordura (`MAX_ENTRENADORES_POR_EQUIPO = 30`,
  `MAX_ALUMNOS_POR_EQUIPO = 300`), para atajar un error de dedo, no una regla
  de negocio — nunca un límite de dos.
- `equipos.nombre` tiene un índice único sobre `lower(trim(nombre))`: dos
  equipos con el mismo nombre (o el mismo nombre con otra mayúscula) serían
  imposibles de distinguir en la lista.
- **En `admin.html`, la tarjeta "Equipos"** (entre "Profesores" y "Las
  cuentas, por grupo") deja crear un equipo, renombrarlo, borrarlo, y sumarle
  o quitarle alumnos y entrenadores con el mismo patrón de etiqueta-con-✕-y-
  selector que ya usaban los profesores de un alumno — a propósito NO se tocó
  `renderProfesoresCelda()` para no arriesgar ese camino ya probado por
  `verificar-varios-profesores.js`: la de equipos es una función aparte,
  `renderEquipoTags()`.

#### Llenar un equipo de una vez, que es lo que evita el uno por uno

Un equipo hace exactamente lo que se pide cuando alguien dice «asignarle
profesores a un grupo», y lo hace **vivo**: quien entre después al equipo
hereda a sus entrenadores sin que nadie vuelva a tocar nada. Lo que faltaba no
era el modelo, era poder llenarlo: el selector ofrecía los alumnos de a uno
entre mil doscientos nombres, así que armar un equipo costaba una tarde y los
permisos se terminaban repartiendo alumno por alumno.

**`js/equipo-volcar.js` es esa pieza**, y está escrito una sola vez para las
dos pantallas —`admin.html` y `coordinacion.html`—, como
`js/subgrupos-marcar.js` lo está para Tareas y Exámenes. Ofrece, en un solo
selector con sus dos `<optgroup>`, **los grupos** (`profiles.grupo`) y **los
subgrupos**.

- **SE MANDA LA UNIÓN, NUNCA SOLO EL GRUPO.** Las dos puertas que escriben los
  alumnos de un equipo —`equipo_set_alumnos` de la Edge Function y
  `coord_equipo_set_alumnos()` en la base— dejan la lista EXACTAMENTE como
  llega, igual que `set_teachers`. Mandar solo los del grupo **vaciaría el
  equipo de todo lo anterior**: se vería perfecto con sus 23 nombres nuevos y
  los 40 de antes habrían perdido a sus entrenadores sin que nadie lo pidiera.
  Por eso este módulo no ofrece «dejar solo estos».
- **El tope se mira ANTES de mandar.** Un equipo aguanta 300 alumnos y un grupo
  de colegio puede tener 400: si viajara, volvería con el error del servidor
  justo cuando quien lo apretó ya no sabe qué arreglar. Se dice el número y se
  propone partirlo en dos.
- **Un id que la pantalla no reconoce se cuenta y se dice** («2 no están en tu
  lista»): es un alumno que se fue de su alcance o un subgrupo de otro
  profesor. Dar por bueno el número del grupo dejaría el equipo con menos gente
  de la que se pidió sin que nada fallara — la misma regla que el selector de
  subgrupos de Tareas.
- **De quién es cada subgrupo va escrito en su opción.** Dos profesores pueden
  tener cada uno su «Los del martes», y son listas distintas.
- **El aviso de qué pasó sobrevive al repintado.** Guardar vuelve a pintar la
  tarjeta entera —es la única forma de que las etiquetas y el selector de
  «sumar otro» queden al día sin olvidos—, así que el renglón donde se escribió
  «Entraron 23» se muere en el acto y no lo lee nadie. Por eso `guardar` recibe
  la frase y quien repinta se la devuelve al control nuevo en `mensaje`.
- **Los subgrupos los sirve `public.subgrupos_a_la_vista()`**, `SECURITY
  INVOKER`: quién ve los de quién lo sigue decidiendo la RLS de `subgrupos`
  (los propios, los de su coordinación, todos si administra). Devuelve el
  arreglo de ids de cada uno, como `mis_subgrupos()`. **Volcarlo no convierte
  al subgrupo en una llave**: lo que queda guardado es la lista del equipo, y
  el subgrupo sigue sin dar ni un permiso.

#### Los equipos también se manejan desde coordinación

Estaban solo en `admin.html` y solo los escribía la Edge Function
`admin-manage-users`, o sea solo quien administra. Ahora `coordinacion.html`
tiene su tarjeta «👥 Equipos», acotada con el patrón de siempre:
`soy_coordinador()` dice quién entra, `bajo_mi_coordinacion()` dice sobre
quién. Son cinco funciones `SECURITY DEFINER` —`coord_equipo_create`,
`_rename`, `_delete`, `_set_alumnos`, `_set_entrenadores`— con el `execute`
revocado de `public` y `anon`.

- **La fuga propia de los equipos, que no existe en `coord_set_profesores()`:**
  meter a un alumno suyo en un equipo con entrenadores AJENOS le daría a esos
  entrenadores acceso a ese alumno — o sea, repartir permisos fuera de su
  coordinación sin que nada fallara. Por eso tocar la gente de un equipo pide
  que **toda** la gente del equipo esté bajo su coordinación, en los dos lados,
  y eso lo contesta `equipo_bajo_mi_coordinacion()`.
- **Repartir no es lo mismo que renombrar o borrar.** Un equipo que armó
  administración puede tener un sentido que no es el de quien coordina, así que
  esos dos verbos se quedan con **lo que ella misma creó**
  (`equipo_lo_cree_yo()`, sobre `equipos.created_by`); repartirle su propia
  gente sí lo puede hacer en cualquier equipo que cumpla lo de arriba. En
  pantalla, sobre un equipo que no puede repartir **no se pinta ni el ✕, ni el
  selector, ni el volcado**, y se dice por qué: la base lo rechazaría igual,
  pero el fallo lo descubriría quien apretó.
- **Lo que ya estaba y no coordina se conserva** al escribir, igual que en
  `coord_set_profesores()`. Hoy no puede pasar —el equipo entero tiene que ser
  suyo— pero la regla se escribe igual: el día que se afloje esa condición, el
  borrado callado ya no estaría esperando.
- **Borrar pide dos toques en el propio botón**, con lo que va a pasar escrito
  encima («sus entrenadores pierden a estos alumnos»), no un diálogo del
  navegador: esto se toca desde el celular.
- **Los alumnos del selector se piden hasta el final**, no con un límite a ojo:
  `mi_gente` viene paginada porque PostgREST corta sin avisar, y un límite
  dejaría fuera del selector a alumnos que sí puede repartir.

Comprobado impersonando roles en SQL, 13 casos: quien coordina crea el equipo,
le mete a su alumno, **un alumno ajeno se rechaza**, pone a su profesor de
entrenador y con eso el entrenador **ya sale en `profesores_de()` de ese
alumno**; sobre un equipo con gente ajena no puede sumar, ni renombrar, ni
borrar; un alumno no crea ninguno, no se pone de entrenador y ve **0**
subgrupos.

### Subgrupos: las listas que cada profesor arma para sí mismo

Son la TERCERA forma de agrupar alumnos que tiene el sitio, y confundirla con
las otras dos es el error caro:

| | quién la pone | cuántas por alumno | ¿da permisos? |
|---|---|---|---|
| `profiles.grupo` | quien administra | una | no |
| **equipos** | quien administra **o quien coordina, sobre su gente** | varias | **SÍ** |
| **subgrupos** | **cada profesor, solo** (y la base, el de cada equipo del que es entrenador) | varias | **no** |

**Cuando alguien pide «asignarle profesores a un subgrupo» está pidiendo un
equipo.** Un subgrupo no da permisos por diseño, y eso es lo que permite que
cada profesor arme los suyos sin pedirle nada a nadie; lo que sí reparte acceso
—de una vez y para los que entren después— es un equipo. Lo que hacía falta no
era convertir el subgrupo en llave, sino poder **volcar** un subgrupo entero
dentro de un equipo, que es lo de abajo.

Un subgrupo se define por lo que NO hace: **no da ni un permiso**. Ninguna de
las funciones que deciden quién es profesor de quién —`profesores_de()`,
`alumnos_de()` y las cinco que cuelgan de ellas— lo mira. Por eso un profesor
puede armarlos solo, sin pedirle nada a quien administra: es una etiqueta para
filtrar («los del martes», «los que van al torneo»), no una llave. Un equipo
sí es una llave, y por eso los equipos siguen siendo de administración.

- **Solo puede contener a quien YA es suyo**: la política de insert de
  `subgrupo_alumnos` exige `soy_profesor_de()`. No es por los permisos —no da
  ninguno— sino porque no hay razón para que sirva de libreta de ids ajenos.
- **Es del profesor que lo armó.** Quien administra los ve todos —la regla
  permanente— pero **no los edita**: la forma en que una colega ordena a sus
  alumnos es suya, igual que sus planes de clase. Comprobado impersonando roles
  en SQL: otra profesora no lo ve (0 filas), no ve sus renglones y renombrarlo
  le cambia **0 filas**; un alumno no puede crear ninguno ni ve ninguno.
- **Dos subgrupos con el mismo nombre serían imposibles de distinguir** en el
  selector, que es para lo único que existen: lo impide un índice único sobre
  `(profesor_id, lower(btrim(nombre)))`. Es por profesor, así que que una colega
  tenga su propio «Grupo de la tarde» no estorba.
- `public.mis_subgrupos()` devuelve **el arreglo de ids** de cada uno, no las
  filas sueltas: quien la llama ya tiene cargada su lista de alumnos, así que
  con los ids le basta para cruzar sin una segunda consulta por subgrupo.

#### Cada entrenador de un equipo tiene el subgrupo de ese equipo

Un equipo da los permisos, pero no aparecía en ninguna de las pantallas donde
el profesor elige «a quiénes»: el filtro de Informes, el selector de Tareas y
Exámenes, el «con quiénes» del Horario. Todas miran los subgrupos. Por eso, al
sumar a alguien como entrenador de un equipo, **la base le crea un subgrupo con
los alumnos del equipo** (migración `equipo_se_ve_como_subgrupo`), marcado con
`subgrupos.equipo_id`, y ese subgrupo **sigue al equipo** con tres triggers:

| pasa en el equipo | pasa en el subgrupo de cada entrenador |
|---|---|
| entra o sale un alumno (`equipo_alumnos`) | entra o sale de ese subgrupo |
| entra un entrenador (`equipo_entrenadores`) | se le crea el suyo, ya lleno |
| sale un entrenador | se borra el suyo |
| se renombra el equipo | se renombra el subgrupo |
| se borra el equipo | se borran todos (`on delete cascade`) |

- **Es una copia de otras filas, así que nadie la escribe a mano.** Las
  políticas de `subgrupos` y `subgrupo_alumnos` exigen `equipo_id is null` para
  crear, renombrar, borrar y cambiar gente; los triggers son `SECURITY DEFINER`
  con `row_security off` y no pasan por ellas. Si el profesor pudiera editarlo,
  el siguiente cambio del equipo le desharía lo suyo sin avisar. Lo que se
  quiera cambiar se cambia en el equipo, que es donde viven los permisos.
- **Por qué una copia y no leer el equipo al vuelo:** `horario_clases.subgrupo_id`
  es una clave foránea a `subgrupos`. Un subgrupo «virtual» armado en
  `mis_subgrupos()` no se podría elegir en el Horario; uno de verdad sirve en
  las cuatro pantallas sin tocarlas.
- **El subgrupo sigue sin dar ni un permiso.** Lo que da acceso es el equipo,
  igual que antes; esto solo lo pone donde el profesor lo busca.
- **Un solo subgrupo por (profesor, equipo)**: lo garantiza el índice único
  parcial `subgrupos_uno_por_equipo`, no un `if`.
- **El nombre es el del equipo**, salvo que el profesor ya tenga uno propio que
  se llame igual (el índice único de nombres es por profesor y sin mayúsculas):
  entonces «Equipo X», y si también existe, «Equipo X (3)». Lo decide
  `interno.nombre_libre_de_subgrupo()`. **Nunca se le cambia el nombre a uno
  suyo** para hacer lugar.
- `mis_subgrupos()` y `subgrupos_de()` devuelven además `equipo_id`. En
  `subgrupos.html` la tarjeta de un subgrupo de equipo dice «Equipo», deja ver
  quiénes están y no ofrece renombrar, borrar ni casillas: el update volvería
  con 0 filas y sin error, y la página diría «Listo».
- Comprobado en una transacción revertida, impersonando al entrenador: se
  crean los de los equipos que ya había (5 de 5, idénticos a su equipo); un
  alumno que entra o sale del equipo entra o sale del subgrupo; renombrar el
  equipo lo renombra, y con un subgrupo propio del mismo nombre queda «Equipo
  …»; a mano, renombrar, borrar y quitar gente cambian 0 filas, meter gente y
  crear uno con `equipo_id` se rechazan, y crear uno propio sigue entrando;
  quitar al entrenador borra su subgrupo.

#### Dónde se usan

- **`subgrupos.html`** (tarjeta «👥 Mis subgrupos» en «Tus alumnos»): crear,
  renombrar, borrar y marcar quiénes están. **Al guardar se manda SOLO lo que
  cambió**, no la lista entera: borrar todo y volver a insertarlo dejaría el
  subgrupo vacío un instante y, si el insert fallara a la mitad, se quedaría
  vacío sin que nadie lo hubiera pedido.
- **El filtro de `informes.html`**: van en el MISMO selector que los grupos,
  con su `<optgroup>` —a la hora de mirar el informe, «los del martes» se elige
  igual que «7° B»—. El valor lleva el prefijo `sub:` porque un grupo es texto
  libre y podría llamarse igual que un subgrupo. Un subgrupo **sin nadie no se
  ofrece**: sería un control que no hace nada.
- **`js/subgrupos-marcar.js`** en Tareas y en Exámenes: elegir un subgrupo
  marca a los suyos **y desmarca al resto**. Es lo que quiere decir «mándasela
  a los del martes», y deja la lista en un estado que se lee de un vistazo;
  sumar sobre lo que ya estaba marcado sería más flexible y mucho menos
  predecible, porque nadie revisa sesenta casillas antes de apretar el botón.
  Está escrito UNA vez para las dos pantallas: son justo las dos donde
  equivocarse cuesta caro —una tarea mandada a toda la Academia en vez de a los
  seis del martes no da ningún error—.
  - **Cuántos quedaron marcados puede no ser cuántos tiene el subgrupo**: si a
    uno de sus alumnos lo reasignaron, ya no está en la lista de esa pantalla.
    Se dice el número de verdad, el de las casillas, y se avisa de la
    diferencia. Dar por bueno el del subgrupo dejaría una tarea con un alumno
    menos sin que nada fallara.

**Al tocar los subgrupos, el filtro de Informes o el selector de Tareas y
Exámenes, correr `node herramientas/verificar-subgrupos.js`** (con el sitio en
localhost:8777 y playwright). Comprueba qué manda la página al crear y al
renombrar, que guardar quiénes están mande **solo la diferencia**, que el
buscador no se pierda con las tildes, que a un alumno no se le pinte nada, que
el subgrupo salga en el selector de Informes y —lo que de verdad importa— que
**filtre**: un filtro que no filtra enseña el informe de la Academia entera y
se ve exactamente igual de bien. Está probado que falla de verdad: quitándole
el filtro a `filteredStudents()`, salta.

## Coordinar es un alcance, no una llave maestra

`soy_coordinador()` contestaba una sola pregunta —«¿coordina o administra?»— y
con eso se abría TODO: los cobros de la Academia entera, las inscripciones, los
formularios. Con miles de alumnos y varios coordinadores eso no es coordinar,
es administrar, y quien coordina un colegio no tiene por qué ver las
mensualidades de otro.

Lo que faltaba era el ALCANCE, y se arma como todo lo demás acá: una tabla
puente que solo escribe quien administra, y una función que contesta la
pregunta.

- **`soy_coordinador()` dice QUIÉN entra a una pantalla;
  `bajo_mi_coordinacion(persona)` dice SOBRE QUIÉN.** Al escribir una política
  o una función de coordinación se pregunta por la segunda, nunca por la tabla
  — el mismo principio que `profesores_de()` para "quién es profesor de quién".
- **`public.coordinador_profesores` NO tiene política de insert/update/delete**,
  igual que `profile_teachers` y `equipos`: darse a sí mismo un profesor sería
  darse sus alumnos. La escribe `set_profesores_del_coordinador()`, que exige
  `is_admin` y **deja la lista EXACTAMENTE como se mandó** — lo que no esté, se
  quita, igual que `set_teachers` y `equipo_set_alumnos`.
- **Quien coordina alcanza a tres clases de gente**, y las tres hacen falta:
  sus profesores, los alumnos de esos profesores y sus propios alumnos.
  Coordinar no quita dar clase.
- **Quien administra da `true` siempre.** Por eso las políticas no llevan una
  segunda rama para él: `bajo_mi_coordinacion()` ya la trae.
- **Los cobros quedaron acotados con eso** (`cobros`, `pagos`, `suscripciones`,
  `cobros_contacto`, y desde la migración `planes_cobro_personalizado_y_privados`
  también `planes_cobro`, ver «Cobros» más abajo — antes era la única excepción,
  compartida por toda la Academia).
  - **Cuidado con `pagos`**, que fue el error de esta tanda y se atajó en el
    momento: colgarlo solo del cobro visible abre la puerta que se quería
    cerrar, porque un alumno VE su propio cobro y podría insertar un pago sobre
    él y darse por pagado. El `soy_coordinador()` va escrito; lo que cuelga del
    cobro es el alcance, no el permiso. Comprobado impersonando a un alumno: ve
    su cobro y su insert de 999.999 queda **rechazado**.
- **Un coordinador sin profesores vinculados ve casi nada**, y eso no puede ser
  callado: el panel se lo dice con todas las letras y nombra quién se los
  vincula. Es la primera cosa que pasa al marcar a alguien como coordinador.

### El acotamiento se quedó a medio hacer en cuatro tablas más

La ronda de arriba dejó acotados `cobros`, `cobros_contacto`, `pagos` y
`suscripciones`, pero **no** tocó todo lo demás que también cuelga de
`soy_coordinador()`. Con datos reales (dos cuentas coordinadoras, ambas con
`grupo = 'SJ'`) quedó comprobado que la fuga era real, no teórica:

- **`formularios` / `formulario_respuestas`** filtraban por `grupo =
  mi_grupo()`, no por `bajo_mi_coordinacion()`. `grupo` es un texto de sede
  (SJ, Santa Ana, ADAPZ) que **dos coordinadoras distintas pueden compartir**
  —y de hecho comparten—, así que una veía los formularios y las respuestas
  de la otra sin ser su coordinación en absoluto. Se cambió a
  `bajo_mi_coordinacion(creado_por)`, igual que el resto. Como
  `formularios_insert` exige `soy_coordinador()`, `creado_por` siempre es una
  coordinadora o quien administra, así que la función de siempre alcanza sin
  agregar ninguna columna.
  - **Efecto secundario a propósito, no un bug**: un formulario que arme
    quien administra (no una coordinadora) deja de aparecerle a las
    coordinadoras aunque comparta su `grupo` — antes sí les aparecía, por la
    misma fuga. Si hace falta que quien administra reparta un formulario a
    una coordinadora puntual, hoy no hay botón para eso; es una función
    aparte si se pide.
- **`avisos_cobro`** y **`datos_facturacion`** solo tenían `soy_coordinador()`
  a secas — cualquier coordinadora veía los avisos de pago y los datos
  fiscales de cualquier alumno de la Academia. Se acotaron exactamente como
  `cobros` (uniendo a `cobros.student_id` en el caso de `avisos_cobro`, que no
  tiene alumno propio).
- **`equipos` / `equipo_alumnos` / `equipo_entrenadores`** (los equipos que
  arma cada coordinadora en `coordinacion.html` con sus propios profesores y
  alumnos) también solo pedían `soy_coordinador()`: cualquier coordinadora
  veía los equipos de las demás. Ya existía
  `public.equipo_bajo_mi_coordinacion(equipo)` —comprueba que CADA alumno y
  CADA entrenador del equipo estén bajo la coordinación de quien pregunta—
  pero **no estaba conectada a ninguna política todavía**. Conectarla tal
  cual disparaba `42P17: infinite recursion detected in policy`: la política
  de `equipos` consulta a `equipo_entrenadores`/`equipo_alumnos`, cuyas
  políticas volvían a consultar `equipos` (a través de la función) dentro del
  mismo plan. Se resolvió con `set row_security to off` **dentro de la
  función** —tanto en `equipo_bajo_mi_coordinacion()` como en la nueva
  `public.puede_ver_equipo(equipo)`, que junta las tres condiciones (bajo mi
  coordinación, soy su entrenador, soy su alumno) en un solo lugar para que
  ninguna política tenga que hacer un `EXISTS` crudo contra otra tabla con
  RLS— así que las tres políticas (`equipos_select`, `equipo_alumnos_select`,
  `equipo_entrenadores_select`) llaman a `puede_ver_equipo()` y nada más.
  Ser `SECURITY DEFINER` con el dueño teniendo `BYPASSRLS` **no alcanzó por sí
  solo**: hace falta el `set row_security to off` explícito en la función
  para que sus propias consultas no vuelvan a disparar la política de la
  tabla que las llamó.
- **`solicitudes_academia` se dejó afuera, a propósito.** Quien llena
  `unirse.html` todavía no es alumna de nadie —no hay profesor, ni grupo, ni
  ningún dato para decidir de qué coordinadora es la solicitud—, así que no
  hay con qué acotarla sin agregar un campo nuevo (una sede que la persona
  elija, o una asignación manual). El dueño del proyecto decidió dejarla
  como bandeja compartida entre todas las coordinadoras y quien administra,
  por ahora. Si se pide acotarla más adelante, hace falta decidir primero
  cómo se liga cada solicitud a una coordinadora concreta — no alcanza con
  repetir el patrón de `bajo_mi_coordinacion()`.
- Comprobado impersonando a las dos coordinadoras reales de `grupo='SJ'`
  (cuentas ya existentes, no de prueba): antes de este cambio ambas verían
  las mismas filas; después, cada una ve solo lo suyo y ninguna ve lo de la
  otra, mientras quien administra sigue viendo todo.

### El supervisor: coordinación sin entrenar, sobre lo que le asignan

Quien coordina recibía el panel entero de profesor —ejercicios, juegos, la
clase en vivo— cuando lo suyo es administrativo. El **supervisor** es ese
papel puesto en limpio: ve el informe de sus estudiantes a cargo tema por tema
(qué hacen y cuánto tiempo), corrige sus cuentas como lo haría quien administra
y llega a cobros, formularios, solicitudes y reportes. No entrena ni juega.

- **Es una marca encima de `role = 'profesor'`** (`profiles.es_supervisor`,
  CHECK `profiles_supervisor_es_profesor`), por la misma razón que
  `es_coordinador`: un tercer valor de `role` obligaría a revisar todas las
  comprobaciones de `role === "profesor"`. La pone y la quita
  `marcar_supervisor()`, que exige `is_admin`; el trigger de identidad la
  revierte salvo con la marca local `ajedrez.nombrando_supervisor`, y la
  función vuelve a leer la fila (la trampa de siempre).
- **Sobre quién lo decide `public.supervisor_cuentas`**, que solo escribe
  `set_cuentas_del_supervisor()` (exige `is_admin`, deja la lista EXACTAMENTE
  como llega). Alcanza a las cuentas asignadas **y a los alumnos de los
  profesores asignados**: la pregunta es `supervisado_por_mi(persona)`, y
  `mis_supervisados()` da la lista.
- **Hereda todo lo de coordinación sin tocar una política**: `soy_coordinador()`
  da `true` a quien supervisa y `bajo_mi_coordinacion()` suma su rama
  (`supervisado_por_mi`), así que `cambiar_rol`, `coord_guardar_cuenta`,
  `coord_set_profesores`, `mi_gente`, cobros y formularios ya lo acotan.
- **Leer la actividad pidió políticas nuevas**, solo `SELECT` y con el sufijo
  `_select_supervisor`, en `training_progress`, `training_state`,
  `platform_activity_log`, `class_attendance`, `class_presence_log`,
  `question_answers`, `training_plans`, `course_unlocks`, `encargados`,
  `tareas`, `examenes` y `class_sessions` (esta vía `sesion_de_supervisado()`,
  `SECURITY DEFINER` con `row_security off` para no morderse la cola con
  `class_attendance`). Las funciones de informes son `SECURITY INVOKER`, así
  que con eso cuentan solas; `resumen_tareas_examenes()` —que es DEFINER y
  pregunta a mano— suma `supervisado_por_mi()`.
- **La bitácora la LEE, y no con una política.** `notas_alumno` está aislada
  por profesor, así que abrirle un `select` le daría las notas sueltas y sin
  autor —la RLS de `profiles` no le deja ver a los profesores—. Las sirve
  `public.bitacora_supervisada(alumno)`, `SECURITY DEFINER`: exige
  `supervisado_por_mi()` (o administrar) y devuelve las notas de TODOS sus
  profesores con el nombre de quien escribió cada una. Escribir, compartir y
  borrar siguen siendo de quien la escribió: ninguna política cambió. En
  Informes, `NotasAlumno.montarLectura(…, { supervisor: true })` la pinta sin
  un solo control y con «De Karina Rojas» en cada nota. Comprobado
  impersonando en SQL (revertido): con el alumno asignado ve las 2 notas de sus
  2 profesores, por la tabla directa ve 0, su update cambia 0 filas, y con un
  alumno ajeno —o siendo un profesor cualquiera— la función se niega.
- **Informes filtra por `mis_supervisados()`**: la RLS de `profiles` le deja
  ver también a «compañeros» sin ni un dato, y el informe los mezclaba.
- **Su panel se pinta ENTERO aparte** (`SUPERVISOR_GROUPS` en `clases.html`),
  no recortando el del equipo docente: «Lo urgente» arriba, y sus profesores,
  Informes (una tarjeta: el tema se elige adentro), Cuentas, Cobros,
  Formularios, Solicitudes y Reportes. Sin clase en vivo ni registro de
  clases. Ver «El panel de quien supervisa, sin caminos repetidos» en
  paneles.md.
- Comprobado impersonando en SQL (revertido): con un alumno asignado ve sus 514
  filas de progreso y 0 de uno ajeno, `bajo_mi_coordinacion` da `true` y
  `false` respectivamente, y sus secciones de tiempo salen.

### El supervisor supervisa también a los PROFESORES, y ellos le mandan un informe mensual

Leer a los alumnos de un profesor no dice qué hizo el profesor. Por eso quien
supervisa tiene además `supervision.html` (tarjeta «Supervisión de profesores»,
grupo «Tus profesores» de su panel; quien administra la tiene en «Supervisión y coordinación»
de su panel) y cada profesor tiene `informe-mensual.html`
(tarjeta «Informe mensual» en «Tus clases», junto a Asistencia presencial).

- **La actividad de un profesor en un mes la cuenta UNA función,
  `public.actividad_profesor(profesor, mes)`**: alumnos a cargo y cuántos
  entrenaron, ejercicios de esos alumnos, clases en línea y presenciales con su
  tiempo y asistencias, tareas puestas/terminadas/vencidas (con
  `tareas_con_avance()`, nunca la columna `estado`), exámenes puestos y
  rendidos con su nota promedio, notas de bitácora y planes nuevos. La usan las
  dos pantallas y la foto que viaja con el informe: si cada una contara por su
  lado, el profesor mandaría unos números y su supervisora leería otros. Es
  `SECURITY DEFINER` y pregunta arriba quién puede (el propio profesor,
  `supervisado_por_mi()` o administrar). El mes va en hora de Costa Rica.
- **`resumen_profesores_supervisados(mes)`** da los profesores asignados
  directo a esa supervisión en `supervisor_cuentas` (a quien administra, todos)
  con su actividad y si mandaron el informe. Del lado del navegador, qué es cada
  número lo dice `js/actividad-profesor.js`, escrito una vez para las dos.
- **`public.informes_profesor` no tiene ni una política de escritura.** Guarda
  `guardar_informe_mensual()` —borrador o envío— y comenta
  `revisar_informe_mensual()`. Así lo que no puede quedar en manos de la
  pantalla lo decide la base: un informe **enviado ya no se cambia** (es lo que
  la supervisión leyó), no se informa de un mes que no empezó, y los números que
  viajan son una **foto tomada al enviar** (`datos`) — la pantalla del enviado
  enseña esa foto y no los de hoy, o una clase corregida después haría que la
  supervisora leyera otra cosa que lo que se mandó.
- **Un borrador no lo ve nadie más que quien lo escribe**: la política de select
  solo abre el enviado a quien lo supervisa y a quien administra. En supervisión
  lo que no se mandó se dice «⏳ Sin enviar», escrito, igual que «📨 sin leer» y
  «✅ leído»: un sin enviar pintado como un sin leer deja sin perseguir a quien
  no mandó nada.
- **Enviar pide dos toques en el propio botón** («Sí, enviarlo — después ya no se
  puede cambiar»), como el resto del sitio, y un resumen de menos de 20
  caracteres no viaja (la base lo rechaza igual). Ya enviado, los campos van
  `readOnly` y **no** `disabled`, por lo de siempre con el teclado.
- **Los avisos al celular salen de la base**: al enviar, a sus supervisores; al
  comentar, al profesor. Van dentro de un bloque que atrapa el error, así un
  aviso que falla no deshace el envío.
- **A quién le llega se dice arriba**, con `mis_supervisores()`; sin nadie
  asignado, lo lee quien administra, y se dice así.
- Comprobado impersonando roles en SQL (revertido), 16 casos: el profesor ve sus
  números, un resumen corto, un mes futuro y un segundo envío se rechazan, el
  supervisor no ve el borrador pero sí el enviado, el update directo y el
  autocomentario se rechazan, otro profesor ve 0 filas y no puede ni pedir el
  resumen ni comentar, y un alumno no puede escribir un informe.

**Al tocar `informe-mensual.html`, `supervision.html`, `js/actividad-profesor.js`
o las funciones de arriba, correr `node herramientas/verificar-informe-mensual.js`**
(con el sitio en localhost:8777 y playwright). Comprueba qué se MANDA —el mes,
el texto, que un borrador no se envíe y que enviar pida dos toques—, que un
enviado enseñe la foto y no pida los números de hoy, que el comentario llegue,
que en supervisión el sin enviar y el sin leer se distingan por escrito, que un
nombre con etiquetas se vea literal, que el comentario y el «leído» viajen con
el id de ESE informe, y que ni la alumna ni un profesor sin supervisión entren.
Está probado que falla de verdad: haciendo que el enviado enseñe los números de
hoy, saltan 2.

#### Los recordatorios: el informe que no llega se pide, no se espera

Un informe que nadie manda no da ningún error: la supervisión simplemente no
tiene nada que leer, y se entera cuando ya pasó el mes. Por eso
`public.recordar_informes_mensuales()`, que corre con pg_cron todos los días a
las 14:00 UTC (8 de la mañana en Costa Rica, job
`recordar-informes-mensuales`), y en tres días del mes hace algo:

- **Los días 1 y 3**, un aviso al celular a cada profesor **que tiene
  supervisión** (`supervisores_de()` no vacío) y no mandó el informe del mes
  anterior. A quien no tiene supervisión nadie le pide informe, así que no se le
  recuerda. Un borrador dice «sigue en borrador: falta enviarlo», que no es lo
  mismo que no haberlo empezado. Los dos avisos llevan la misma etiqueta, así
  que el del día 3 reemplaza al del día 1 en la bandeja.
- **El día 5**, a cada supervisor, cuántos faltan y quiénes («Faltan 3 informes
  de septiembre de 2026: Ana, Bruno y Carla», con «y N más» después de tres),
  con enlace a `supervision.html`. Sin nadie pendiente, no se le manda nada.
- **Que no salga dos veces lo impide la clave primaria de
  `public.recordatorios_informe`** (periodo, tipo, persona), no la hora del
  cron: volver a correrlo el mismo día no manda nada. La tabla no tiene ninguna
  política y se le quitaron los permisos a `anon` y `authenticated`; la función
  tampoco la puede llamar nadie con sesión, solo el cron.
- Recibe una fecha opcional (`p_hoy`) para poder probar cada día sin esperarlo.
  Comprobado así en una transacción revertida: los días 1 y 3 reciben aviso el
  que no mandó y el del borrador, con su texto cada uno, y no el que ya envió;
  repetir el día no manda nada; el día 5 le llega la lista al supervisor; el día
  10 no pasa nada.

#### El detalle del informe mensual: cada clase y cada estudiante

Los números del informe dicen cuánto; el detalle dice **qué clase y quién**. En
`informe-mensual.html` (bloque «El detalle del mes») y en `supervision.html`
(desplegable «El detalle por clase y por estudiante» de cada profesor) van dos
tablas, con las clases en línea y las presenciales JUNTAS:

- **Clase por clase**: cuándo, dónde (escrito: «En línea» o «Presencial», nunca
  un color), el título, la duración, cuántos vinieron y cuántos llegaron tarde,
  y qué se hizo (las notas de la clase, que es donde queda el texto de «Mejorar
  informe»).
- **Estudiante por estudiante**: clases en línea y presenciales, tiempo en clase
  (los tramos unidos con `minutos_por_tramos()`, la misma cuenta de Informes;
  en las presenciales ya va descontada la tardanza), veces y minutos tarde, y
  los ejercicios que hizo en la plataforma ese mes.
- Cada tabla se baja en Excel (punto y coma y BOM, como el resto del sitio).

Cómo está armado, y por qué:

- **Lo cuenta `detalle_mensual_crudo()`** —todo, sin filtrar— y nadie la llama
  directo: tiene el `execute` revocado. Las puertas son dos, con el permiso de
  siempre (el propio profesor, `supervisado_por_mi()` o administrar):
  `detalle_mensual_profesor()` para el mes de hoy y `detalle_informe_mensual()`
  para la foto que viajó con un informe enviado.
- **Al supervisor se le quitan los estudiantes que no supervisa**
  (`detalle_para_mi()`), y se le dice cuántos son. Un profesor puede estar en
  dos academias, y el supervisor de una no tiene por qué ver los nombres de los
  alumnos de la otra. Las clases van enteras: son números y el texto del
  profesor, sin nombres de alumnos.
- **La foto vive en `informes_profesor_detalle`, SIN ninguna política**, y no en
  `informes_profesor.datos`: esa tabla se la entrega al supervisor por su RLS, y
  con el detalle adentro le llegarían todos los nombres sin filtrar. Solo se lee
  por `detalle_informe_mensual()`.
- **La foto se toma en el MISMO acto que el envío** (dentro de
  `guardar_informe_mensual()`): si fallara, falla el envío entero y no queda un
  informe enviado sin su detalle. Un informe enviado antes de esto no tiene
  foto, y la pantalla lo dice.
- **Los minutos de cada clase van con un decimal** y la pantalla redondea al
  pintar: redondeados de a uno en la base, la suma del detalle se separaba en un
  minuto del total de `actividad_profesor()`. Comprobado con datos reales: las
  clases, las asistencias y los minutos del detalle dan lo mismo que la tarjeta.
- **En supervisión el detalle se pide al ABRIRLO**, no al pintar la lista: con
  veinte profesores serían veinte consultas que nadie pidió.
- **El permiso va envuelto en `coalesce(..., false)`.** Sin usuario, la
  condición daba NULL y el `if not (...)` no rechazaba. Lo destapó la prueba en
  SQL. `actividad_profesor()` tenía la misma forma desde antes —comprobado: sin
  usuario devolvía los 60 alumnos de un profesor— y se corrigió igual
  (migración `actividad_profesor_permiso`, solo cambia esa condición). Hoy solo
  la alcanzaban la service role y el cron (`anon` no tiene `execute`), y nada
  del sistema la llama sin usuario. **Al escribir un permiso con `if not (a or
  b or c)` en una función `SECURITY DEFINER`, envolverlo en `coalesce(...,
  false)`**: una sola comparación contra un `auth.uid()` nulo lo vuelve NULL.

Comprobado impersonando roles en SQL (revertido), 10 casos: el profesor ve sus 60
estudiantes y sus 5 clases; el supervisor de su academia ve las 5 clases y 1
estudiante, con 59 «fuera»; otro profesor, un alumno y una llamada sin usuario se
rechazan; al enviar queda la foto; el supervisor la lee filtrada; y la tabla de
fotos no se puede leer directo.

**Al tocar `js/detalle-mensual.js`, las dos pantallas o las funciones del
detalle, correr `node herramientas/verificar-informe-mensual.js`.** Comprueba que
el detalle de hoy se pida con ese profesor y ese mes, que un informe enviado
enseñe su foto y no el de hoy, que el resumen junte las dos modalidades, que cada
clase diga dónde fue, que un nombre con etiquetas se vea literal, que el Excel
salga con BOM y la fila de verdad, que en supervisión no se pida nada hasta
abrirlo, que se diga cuántos estudiantes quedan fuera, y que de quien no envió se
lea el de hoy. Está probado que falla de verdad: haciendo que el enviado enseñe el
detalle de hoy, salta.

#### Quien administra baja el mes completo de cada profesor

En `supervision.html`, a quien administra (`is_admin`) cada profesor le trae
**«⬇ Descargar el mes completo (Excel)»**: un solo archivo con lo que escribió
(resumen, logros, dificultades, plan y el comentario de supervisión), sus
números del mes y el detalle clase por clase y estudiante por estudiante. Quien
supervisa sin administrar no lo tiene: sigue con las dos tablas sueltas del
detalle.

- **No cuenta nada nuevo**: junta lo que ya dan `informes_profesor` (por su
  RLS, que a quien administra solo le abre los enviados),
  `actividad_profesor()` (por `resumen_profesores_supervisados()`) y las dos
  puertas del detalle. Los nombres de los números salen de
  `ActividadProfesor.CAMPOS` y las fechas y el «dónde» de `DetalleMensual`: una
  sola copia de cada cosa.
- **Con el informe enviado, los números y el detalle son la FOTO de ese día**
  (`informes_profesor.datos` y `detalle_informe_mensual()`), como en pantalla;
  sin enviar, los de hoy, y la fila «Estado» lo dice. Un borrador no viaja:
  la base no se lo entrega a quien administra.
- El tiempo va en minutos y como número, para poder sumarlo en Excel. Lo que
  escribió una persona pasa por `CsvExcel`, que le desarma las fórmulas.
- El botón solo cambia lo que se pinta: lo que se baja ya lo podía leer quien
  administra, así que el permiso sigue siendo el de la base.

`verificar-informe-mensual.js` lo comprueba: que quien supervisa sin
administrar no tenga el botón, que el archivo diga de quién y de qué mes, que
el enviado baje la foto y no los números de hoy, que de quien no envió se pida
el detalle de hoy con su id y su mes y no lleve textos, y que una fórmula
escrita por el profesor llegue desarmada. Está probado que falla de verdad:
haciendo que el enviado baje los números de hoy, saltan 2.

### Los modos de vista de quien administra

`js/modo-vista.js`: quien administra elige ver la plataforma «como
estudiante», «como profesor» o «como supervisor» —desde la tarjeta «Ver la
plataforma como…» de `admin.html` o el selector «Ver como» del panel— sin
entrar a la cuenta de nadie. Se guarda en el aparato (`modo_vista_admin_v1`).

- **Cambia la PANTALLA, no los permisos.** `ModoVista.perfilVisto()` devuelve
  el perfil con `role`/`is_admin`/`es_coordinador`/`es_supervisor` del modo, y
  eso decide qué se pinta en `clases.html` e `informes.html`; la base sigue
  viendo a quien administra, así que los datos son los de su cuenta. La franja
  de arriba lo dice con esas palabras: prometer «ves lo que ve Sofía» sería
  mentir.
- La franja va en toda página de la Academia (la pone
  `herramientas/academia-cabecera.py`, bloque `<!-- modo-vista -->`), y
  `AccesoAdmin.esAdmin()` da `false` en un modo: en modo estudiante el
  contenido se ve cerrado, que es lo que hay que poder revisar.
- **Sin `is_admin` no hace nada**, aunque el modo quedara guardado en una
  computadora compartida.

**Al tocar el supervisor, los modos o `SUPERVISOR_GROUPS`, correr `node
herramientas/verificar-supervisor.js`** (sitio en localhost:8777 y
playwright). Reusa el doble de `verificar-panel.js`. Comprueba que al
supervisor no le quede ningún acceso a entrenar, jugar ni dar clase, que cada
tema abra Informes filtrado, que «sin entrenar» cuente solo a los suyos, los
tres modos con su franja y el contenido cerrado, que un modo guardado no afecte
a quien no administra, y que sumar un grupo a un supervisor mande la UNIÓN.
Está probado que falla de verdad: mandando solo el grupo, salta.

### «Ver como» una persona: el supervisor revisa a sus profesores y coordinadores

Los modos de arriba cambian la pantalla y dejan los datos de quien mira. Para
REVISAR a alguien eso no alcanza: quien supervisa necesita el panel de Karina
con los números de Karina. Por eso el selector «Ver como» del panel
(`clases.html`) ofrece además, agrupados en «Coordinadores» y «Profesores», a
las personas del equipo docente que uno supervisa —a quien administra, a todo
el equipo docente— y `supervision.html` trae «👁 Ver su panel» en cada
profesor (`clases.html?ver_como=<id>`).

- **No se entra a su cuenta.** Entrar daría también sus permisos de ESCRITURA,
  y lo que se pide es mirar. La sesión sigue siendo la de quien mira; lo que
  cambia es que las pantallas piden SUS datos, explícitamente con su id, a
  cuatro funciones `SECURITY DEFINER` de solo lectura que preguntan arriba
  `supervisado_por_mi(persona) or is_admin` (envuelto en `coalesce(..., false)`):
  `personas_para_ver_como()` (a quién se puede mirar: profesores y
  coordinadores, nunca otro supervisor ni la cuenta master),
  `panel_profesor_de()` (los números de «Su semana», los de `panel_profesor()`
  escritos con `interno.alumnos_de()` porque acá la RLS no es la suya),
  `funciones_coordinador_de()` (las tarjetas de coordinación que ESA persona
  tiene, la misma cuenta que `coordinador_puede()`) y
  `alumnos_de_para_ver_como()` (en Informes, los alumnos de esa persona
  cortados por lo que uno supervisa: un profesor puede estar en dos
  academias).
- **`profile.id` sigue siendo el de quien mira**, a propósito: lo que una
  página escriba con él se escribe a su nombre (y la base rechaza lo que no le
  toca), nunca al de la persona. `ModoVista.perfilVisto()` pone
  `profile._persona` y el rol de esa persona; los datos se piden con
  `_persona.id` y con nada más.
- **Nada de dar clase**: ni estado de la clase en vivo ni registro de clases —
  abrir una clase desde ahí la abriría a nombre de quien mira—, y tampoco el
  «primer paso» del profesor, que le habla a él. Lo que sí ofrece, si está
  dando clase en ese momento, es **mirarla** en vivo, de solo lectura (ver «La
  clase en vivo, vista por quien supervisa»).
- **La persona se guarda con el id de quien la eligió**
  (`ver_como_persona_v1`, con `de`): en una computadora compartida no le deja a
  la siguiente cuenta mirando a nadie. Si ya no está en la lista de la base (le
  quitaron esa supervisión), el panel vuelve solo a la vista propia en vez de
  pintar uno que la base se niega a llenar. Elegir un modo de rol la quita: son
  dos formas de mirar y no se suman.
- La franja de arriba lo dice: «Estás viendo el panel de Karina Rojas
  (profesor). Sus números y sus alumnos en Informes son los suyos; lo que abras
  o guardes se hace con tu cuenta.»
- Comprobado impersonando roles en SQL (revertido): la supervisora ve a su
  coordinadora con 49 alumnos, 3 clases y sus 7 funciones (le quitaron roles y
  cobros), y 46 alumnos en Informes (los de su academia); otro profesor, un
  alumno y una llamada sin usuario no reciben lista y las tres funciones los
  rechazan; con un profesor que no supervisa, también; quien administra lo ve.

**Al tocarlo, correr `node herramientas/verificar-todo.js ver-como supervisor
informes`.** `verificar-ver-como.js` comprueba que la lista salga de la base, que
los números y las funciones se pidan con el id de ESA persona (y nunca a
`panel_profesor()`), que no se pinte nada de dar clase, que la franja lo diga,
que una persona de otra cuenta, o que ya no está a su cargo, no cambie nada, y el
enlace `?ver_como=`; `verificar-informes.js`, que Informes pida los alumnos de
esa persona. Está probado que fallan de verdad: pidiendo con el id de quien mira,
saltan.

### «Panel de:» un supervisor o un estudiante (solo quien administra)

Para dar soporte —«no me aparece la tarea», «no veo a mis profesores»— quien
administra necesita mirar también el panel de un supervisor y el de un
estudiante, no solo el del equipo docente. El mismo selector «Panel de:» de
`clases.html` los trae en dos grupos más, «Supervisores» y «Estudiantes»
(migración `ver_como_supervisor_y_alumno`). Todo lo de arriba sigue valiendo:
no se entra a la cuenta de nadie, `profile.id` sigue siendo el de quien mira y
solo se LEEN sus datos, con su id.

- **`personas_para_ver_como()` devuelve `tipo`** (`profesor`, `coordinador`,
  `supervisor`, `alumno`) y la persona se guarda con él; `ModoVista.tipoDe()`
  lo lee (una guardada sin `tipo` era del equipo docente). A quien supervisa la
  base le sigue dando solo sus profesores y coordinadores, y `personaDe()`
  descarta un supervisor o un estudiante guardado si quien mira no administra.
- **El panel de un supervisor**: sus tres números los cuenta
  `panel_supervisor_de()` sobre `interno.supervisados_de()`, que es la cuenta
  de `supervisados_por_mi()` + `mis_supervisados()` escrita para otra persona,
  **con su academia activa** (la que eligió, o la primera por nombre).
  Comprobado en SQL contra lo que cada supervisor ve por su cuenta: los mismos
  68 y 7 ids. Sin academia activa salían 64 donde él ve 7. «Lo urgente» no se
  pinta: `Pendientes` cuenta para quien mira. En Informes,
  `alumnos_de_para_ver_como()` da los estudiantes a cargo de ese supervisor.
- **El panel de un estudiante**: tareas, exámenes, racha y logros
  (`Logros.cargar(id)`), «Tu progreso» (`mi_entreno_resumen(p_alumno)`), el
  diagnóstico, el curso a medias y lo último que hizo se piden con SU id
  (`alumnoDelPanel()`), a las mismas funciones de su panel: la RLS se lo deja
  leer a quien administra. **Quedan fuera** la clase en vivo y el selector de
  clase (`mis_clases()` es de quien mira), «Tus clases» (sale de las clases que
  puede leer quien mira) y «Hoy te toca» (sale del progreso guardado en ESTE
  aparato): las tres dirían lo de quien mira. Informes, desde ahí, abre el
  informe de ese estudiante ya elegido, con la cuenta real de quien administra.

`verificar-ver-como.js` lo comprueba: los cuatro grupos, que el panel del
supervisor pida `panel_supervisor_de` con SU id (y no `mi_gente` ni
`mis_supervisados`), que el del estudiante pida sus tareas, exámenes, racha,
progreso y lo último con SU id y nada de la clase ni de «Hoy te toca», y que a
quien solo supervisa un estudiante guardado no le cambie nada. Está probado que
falla de verdad: pidiendo con el id de quien mira, salta.

### El profe ve el panel de su alumno

El pedido: «hacer compatibles los perfiles de alumno y profesor, que el
profesor siempre pueda encontrar fácil lo del estudiante y guiarlo». El profe
veía de su alumno el informe (números, áreas, tareas), pero no lo que el alumno
ve al entrar: qué le dice su panel, qué tarea le aparece primero, por dónde
le dice que siga. Para guiarlo («entra a la tarea de arriba», «toca Seguir el
curso») tenía que pedirle que compartiera la pantalla. Quien administra ya
podía mirar el panel de un estudiante con «Panel de:»; ahora también el profe,
**y solo el de sus alumnos**.

- **Por dónde se entra**: «👁 Ver su panel» en «Con este alumno» de Informes,
  y «👁 Su panel» al lado de su nombre en «¿Qué buscas?» del panel (escribir
  el nombre ya lo encontraba; llevaba solo al informe). Las dos son
  `clases.html?ver_como=<id>`. **No se le pone el selector «Panel de:»
  arriba**: con treinta alumnos sería una lista larga en el encabezado que se
  acababa de limpiar (ver «El panel del profe, con pocas cosas a la vista»), y
  el buscador ya los encuentra por nombre.
- **La lista sale de la base**: `ModoVista.listaParaVerComo()` le pide a quien
  da clase `alumnos_del_profesor_con_nombre(p_profesor)` (SECURITY INVOKER,
  acotada por la RLS de `profiles` a sus alumnos) y la suma a lo que ya daba
  `personas_para_ver_como()` a quien supervisa o administra. `?ver_como=` solo
  fija a alguien de esa lista, y una persona guardada que ya no está (le
  quitaron el alumno) vuelve sola a su vista: lo mismo que ya hacía con quien
  supervisa. `ModoVista.personaDe()` acepta un estudiante si quien mira
  administra o da clase; un supervisor, solo quien administra.
- **Todo lo de «Panel de:» un estudiante sigue valiendo**: no se entra a su
  cuenta, `profile.id` sigue siendo el de quien mira, sus datos se piden con su
  id a las mismas funciones de su panel (`tareas_con_avance`,
  `mi_entreno_resumen`, su racha, lo último que hizo…), todas `SECURITY
  INVOKER` o con su chequeo: lo que el profe lee lo decide la RLS que ya
  tenía sobre sus alumnos (`interno.alumnos_de`). Fuera quedan la clase en
  vivo, «Tus clases» y «Hoy te toca», que dirían lo de quien mira.
- **Ve también lo que le pusieron sus otros profes**: `tareas_select` y
  `examenes_select` le dejan leer al profe lo que OTRO profe le puso a un
  alumno suyo, `alumno_id in (select interno.alumnos_de(...)) and
  disponible_desde <= now()` (migración
  `20261018204456_profe_lee_tareas_y_examenes_de_sus_alumnos`, aplicada
  desde el SQL Editor). Solo lo que el alumno ya ve, y solo leer: escribir
  sigue siendo de quien la puso. `examen_items` no se abre, que guarda la
  clave de las respuestas. Antes del cambio cada profe veía en ese panel solo
  lo suyo y la franja tenía que decirlo. No cambia ningún número del profe:
  `panel_profesor()`, `tareas.html`, `examenes.html` y el calendario filtran
  por `p_profesor`, y las demás funciones que leen esas tablas son `SECURITY
  DEFINER`. Comprobado impersonando a un profe con un alumno compartido: ve
  las 5 tareas del otro profe (6 en el panel del alumno), ninguna de alumnos
  ajenos, ninguna programada ajena y ninguna clave de examen ajena.
- **Para guiarlo, desde la misma franja**: «📊 Su informe» (a quien administra
  también) y «📋 Ponerle una tarea» (solo a quien da clase), con su
  `?alumno=`. Al tocarlos se vuelve a la vista propia, porque la tarea se pone
  como profe, no desde el panel del alumno.
- Lo prueban `pruebaProfeMiraSuAlumno` y `pruebaAdminBarraEstudiante` en
  `verificar-ver-como.js` (el buscador con «Su panel» y su nombre para el
  lector, la lista pedida con SU id y nunca `personas_para_ver_como`, sus
  datos con el id del alumno, la franja y sus enlaces, un alumno ajeno que no
  se fija y uno que ya no es suyo que vuelve a la vista propia),
  `pruebaPersonas` en `verificar-panel.js` y `pruebaConEsteAlumno` en
  `verificar-informes.js`. Negándole el estudiante a quien da clase en
  `personaDe()`, o sin volver a mirar la lista, `verificar-ver-como.js` falla.

### Academias: la unidad del negocio

El negocio se reparte en **academias**. Cada una tiene **un solo supervisor**
—su jefe—, su gente y su nombre en los correos que les llegan a las familias.
Un profesor, un coordinador o un alumno pueden estar en **varias** academias, y
un supervisor también puede tener varias (ver «Un supervisor, varias
academias: se ven de una en una»).
Se maneja en `academias.html` (tarjeta «🏫 Academias» en Herramientas para quien
administra, «🏫 Tu academia» en el grupo «Tus profesores» del panel del
supervisor).

- **`public.academias`** (nombre, `supervisor_id`, `whatsapp`,
  `correo_respuestas`) y **`public.academia_miembros`** (academia, persona). Que
  cada academia tenga UN supervisor lo da la columna `supervisor_id`; el índice
  `academias_un_supervisor`, que además impedía que una persona supervisara dos,
  se quitó en `supervisor_varias_academias_y_clase_en_vivo`. **Ninguna de las tres tablas tiene
  política de escritura**: escriben `academia_guardar()` y `academia_borrar()`
  (solo administración), `academia_guardar_contacto()` (el supervisor pone el
  WhatsApp y el correo de SU academia), `academia_set_miembros()` y
  `academia_set_funciones_coordinador()`.
- **La academia se SUMA al alcance que ya había**, no lo reemplaza:
  `supervisores_de(persona)` junta las dos puertas —`supervisor_cuentas` y ser
  supervisor de una academia de la persona— y `supervisado_por_mi()`,
  `mis_supervisados()`, `mis_supervisores()` y el aviso del informe mensual
  cuelgan de ahí. Todo lo que ya existía para el supervisor (informes tema por
  tema, bitácora, supervisión de profesores, cobros) alcanza a su academia sin
  tocar una política. El coordinador que es miembro de una academia alcanza a
  toda su gente (rama nueva en `bajo_mi_coordinacion()`).
- **El supervisor alcanza a los MIEMBROS, no a los alumnos de sus profesores**,
  a propósito: un profesor puede estar en dos academias y sus alumnos de la
  otra no son de este supervisor. Por eso `academia_set_miembros()` le deja al
  supervisor sumar **solo alumnos de los profesores de su academia** (con el
  número de los que no cumplen en el error), y conserva lo que no puede tocar
  (profesores y coordinadores, que los reparte administración).
- **Un alumno nuevo entra solo** a la academia de su profesor si ese profesor es
  de UNA sola (trigger `profile_teachers_suma_a_la_academia`). Con dos no hay
  forma de saber a cuál, y lo decide quien administra.
- **La lista de gente se manda SIEMPRE completa**, con el cambio encima (la
  regla de `set_teachers`): mandar solo lo nuevo vaciaría la academia.

#### Un supervisor, varias academias: se ven de una en una

Una misma persona puede supervisar dos academias (dos sedes, dos colegios).
Lo que no puede pasar es que las vea **mezcladas**: los alumnos de las dos en
el mismo informe, los cobros de las dos en la misma lista, «sin entrenar»
sumando gente de las dos. Por eso quien supervisa dos o más mira **siempre
una**: su **academia activa**.

- **La separación la hace la BASE.** `interno.academia_activa()` devuelve la
  academia abierta de quien llama —la que eligió en
  `public.supervisor_academia_activa` (sin políticas; la escribe
  `elegir_academia_activa()`, que exige `supervisa_academia()`), o la primera
  por nombre si no eligió— y NULL si supervisa menos de dos. Las tres
  preguntas de la supervisión —`interno.supervisados_por_mi()`,
  `mis_supervisados()` y `supervisado_por_mi()`— contestan, con una academia
  activa, **solo con la gente de esa academia**. Todo lo que cuelga de ahí
  queda separado sin tocar una política: la RLS de `profiles` y de las tablas
  de actividad, Informes, cobros, cuentas (`bajo_mi_coordinacion`), la
  supervisión de profesores, el detalle del informe mensual, «Ver como» y la
  clase en vivo.
- **No existe un «todas juntas».** Con dos o más academias la activa nunca es
  NULL: si la elegida deja de ser suya, se cae a la primera por nombre. Un modo
  «todas» es justo el que mezcla.
- **Con UNA academia (o ninguna) no cambia nada**: la activa es NULL y las tres
  funciones contestan como siempre (también las cuentas de
  `supervisor_cuentas` y sus propios alumnos). Comprobado en la base: las dos
  supervisoras reales ven exactamente los mismos ids antes y después
  (misma huella).
- **`supervisores_de()` NO se acota, a propósito**: dice a quién le llega el
  informe mensual, los recordatorios y la respuesta de las familias, y eso no
  puede depender de qué academia tenga abierta su supervisor ese día.
- **En pantalla**, en toda página de la Academia, `js/marca-academia.js` pinta
  debajo del encabezado la franja «🏫 Estás viendo solo ADAPZ: sus profesores,
  sus alumnos, sus cobros y sus informes», con el selector «Cambiar de
  academia»; cambiar llama a `elegir_academia_activa()` y recarga. El
  encabezado lleva la marca de la academia activa (`mi_marca_academia()`), y
  `academias.html` abre esa. Quien administra puede darle a un supervisor una
  segunda academia: en los selectores se ofrece con «(también supervisa …)».
- Comprobado impersonando roles en SQL (revertido): con ADAPZ y CCDR San José a
  la misma supervisora, en ADAPZ ve 55 personas, a una de CCDR la da por no
  supervisada, lleva la marca de ADAPZ y ve el tablero del profesor de ADAPZ y
  no el de CCDR; al cambiar a CCDR, 53 personas, al revés en todo, y la
  supervisión de profesores y «Ver como» cambian con ella. Elegir una academia
  ajena, o un profesor cualquiera eligiendo, se rechaza.

**Al tocarlo, correr `node herramientas/verificar-todo.js academias`**: que
entre a la academia activa y no a la primera, que la franja lo diga (con el
nombre literal), que cambiar mande ESA academia a `elegir_academia_activa()` y
recargue, y que con una sola no haya franja. Está probado que falla de verdad:
abriendo la primera o mandando la que ya estaba, saltan.

#### Crear una academia desde un grupo, de una vez

Había 0 academias: todo lo de arriba existía y nadie lo veía, porque armar una
era crearla vacía, marcar al supervisor en otra pantalla y sumar la gente de a
poco. La tarjeta **«Crear una academia desde un grupo»** de `academias.html`
(solo quien administra) lo hace en un paso: se elige un grupo
(`profiles.grupo`) y se ve, ANTES de crear, quién va a entrar.

- **Quién entraría lo dice `public.grupo_para_academia(grupo)`**: los alumnos
  del grupo, el equipo docente con ese grupo y los profesores de esos alumnos
  con `profesores_de()` —asignación directa o equipo—, con cuántos alumnos del
  grupo lleva cada uno y en qué academias ya está. El grupo se compara sin
  mayúsculas ni espacios, como el mínimo de CENFO.
- **Crear es UNA llamada, `public.academia_crear_desde_grupo()`**: marca al
  supervisor si todavía no lo es, crea la academia con `academia_guardar()` y
  suma la gente con `academia_set_miembros()`, en la misma transacción. En tres
  llamadas, una falla a mitad dejaría una academia vacía —o un supervisor
  marcado sin academia— que se ve perfecta. Comprobado: con un miembro que no
  existe no queda ni la academia.
- **Viaja SOLO lo que está marcado.** Cada docente es una casilla y los alumnos
  van juntos en otra; el botón dice cuántas personas entran. El supervisor se
  elige entre los profesores del grupo («se marca como supervisor») y los
  supervisores que no tienen academia; el que ya supervisa otra no se ofrece.
- **Se avisa quién queda en dos academias**: sigue recibiendo un solo informe,
  con la suma.

Comprobado impersonando roles en SQL (revertido), 12 casos: quien administra ve
las 52 personas de SJ y crea la academia con ellas, el supervisor queda marcado,
un nombre repetido, una lista vacía y una con una cuenta inexistente se rechazan
sin dejar nada, y un profesor, un alumno y una llamada sin usuario no pueden ni
mirar el grupo. `verificar-academias.js` comprueba qué se manda (una sola
llamada, el nombre escrito, el supervisor y solo la gente marcada) y está probado
que falla de verdad: mandando a todo el equipo sin mirar las casillas, saltan 3.

#### Las funciones del coordinador las decide su supervisor

`public.funciones_coordinacion()` es la lista: formularios, altas (crear
cuentas desde respuestas), solicitudes, cuentas, acceso (reenviarlo), roles,
cobros, equipos y subgrupos. **Se guarda lo QUITADO**
(`coordinador_funciones_quitadas`), no lo permitido: así un coordinador
conserva todo lo que ya podía hasta que su supervisor le apague algo, y ninguno
pierde permisos de golpe al entrar a una academia.

- **`coordinador_puede('<función>')` reemplazó a `soy_coordinador()`** en todo lo
  que se puede apagar: las políticas de cobros (las nueve tablas), formularios y
  sus respuestas, solicitudes y subgrupos ajenos; las funciones `cambiar_rol`,
  `coord_guardar_cuenta`, `coord_set_profesores`, `coord_equipo_*` y
  `generar_cobros`; y las Edge Functions `inscribir-alumno` (altas),
  `reenviar-acceso` (acceso), `correos-alumno` (cuentas **o** cobros: la ficha
  de contacto de Cobros pasa por ahí) y `cobros-recordatorios` (cobros).
  **`soy_coordinador()` sigue existiendo** y sigue diciendo quién entra a una
  pantalla de coordinación; lo que cambió es qué puede hacer adentro.
- Quien administra o supervisa da `true` siempre. **Un coordinador sin
  academia sigue como hasta hoy** (todo), porque lo maneja administración.
- La lista está escrita dos veces a la fuerza: en la base y en
  `js/funciones-coordinacion.js` (el navegador). `verificar-academias.js` falla
  si se separan: una clave que solo existiera en la pantalla sería una casilla
  que no apaga nada.
- En pantalla, lo apagado **no se pinta** (las tarjetas del panel, los botones
  de `coordinacion.html`, «Crear cuenta» de Formularios) y una página entera
  apagada dice **quién se la quitó** en vez de verse vacía. Si la consulta de
  las funciones falla, la pantalla las muestra todas: la base rechaza igual lo
  que no toca.
- Comprobado impersonando roles en SQL (revertido): el coordinador pierde lo
  apagado (`cobros` en 0 filas, `cambiar_rol` rechazado), no puede darse
  funciones a sí mismo, el supervisor no renombra la academia ni suma un alumno
  ajeno, un segundo supervisor para la misma persona se rechaza, un alumno no
  crea academias, `anon` recibe `false` sin error, y el trigger suma al alumno
  nuevo.

#### Las familias le contestan al supervisor

Los informes a la casa, los avisos de cobro y el informe de un examen salen
desde `informes@ajedrez-integral.com` **con el nombre de la academia** como
remitente, y con `reply_to` al correo de respuestas de la academia o, si está
vacío, al del supervisor. Lo arma `_compartido/remitente-academia.ts` con
`correos_de_supervision()` (solo la service role puede llamarla).

- **Un alumno en varias academias recibe UN informe**, con la suma de lo que
  entrenó —lo que importa es cuánto entrenó en total—: sale como «Ajedrez
  Integral» y la respuesta va a los supervisores de todas.
- **Sin supervisor, o si la consulta falla, el correo sale igual** con el
  remitente de siempre y la respuesta cae en `informes@`, que Cloudflare
  reenvía. Un nombre de más no justifica dejar a una familia sin su informe.

**Y los tres correos llevan arriba la marca de la academia**: su color de
fondo, su logo y su nombre, y el asunto firma con ese nombre. Con dos
academias o ninguna, la cabecera de Ajedrez Integral, con su logo (el crema del
encabezado del sitio, `https://ajedrez-integral.com/img/logo-marca.png`, con la
dirección completa porque el correo se abre lejos del sitio) y la etiqueta en
ámbar (la misma regla del remitente). Una academia **sin** logo lleva solo su
nombre: el logo de Ajedrez Integral no se le presta a otra marca.
`verificar-marca-correo.js` comprueba los tres casos. El correo de
**bienvenida** (`invitacion-email.ts`, lo mandan `create-student` e
`inscribir-alumno`) lleva esa misma franja, siempre sin marca de academia:
todo su texto habla de la «Academia de Ajedrez Integral», y el logo de otra
marca arriba lo contradiría. Por eso `funciones-armar.js` acepta que un
compartido lo importe otro compartido, y no solo el `index.ts`. La franja la arma **una sola función**,
`cabeceraCorreo()` de `_compartido/marca-correo.ts`, y la marca llega dentro
del `Remitente` (`remitenteDe()` llama a `marca_de_alumno()`, que solo puede
llamar la service role): así ningún correo tiene que acordarse de pedirla.

- **Los generadores de HTML reciben la cabecera armada** (un parámetro
  `cabecera`), no importan el compartido: `informe-html.ts` y compañía los
  corren también las pruebas con Node, donde el compartido no está copiado al
  lado.
- **El color y el logo vienen de la base y terminan dentro de un atributo**,
  así que se vuelven a comprobar: el color tiene que ser un `#rrggbb` y el logo
  una dirección `https:` sin comillas ni espacios; si no, se cae a la cabecera
  de siempre o se omite el logo. Sobre un color propio la etiqueta va en blanco
  (el ámbar de siempre no está medido contra un color que eligió otra persona;
  el blanco sí, lo exige `color_con_texto_blanco()`).
- `verificar-informe-casa.js` lo comprueba: cabecera de siempre sin academia,
  color, nombre y logo con una, un color malo rechazado, el nombre escapado y
  un logo `javascript:` que no se pinta.

#### La marca de cada academia: su logo y su color

Quien es de una academia ve **su logo y su nombre** en el encabezado de la
Academia, con el fondo en **su color**, y sus formularios de inscripción salen
con esa misma marca. Lo eligen quien administra o el supervisor de la academia,
en «La marca de la academia» de `academias.html`.

- **La pinta `js/marca-academia.js`**, que pone `academia-cabecera.py` en las
  mismas páginas de siempre (bloque `<!-- marca: inicio -->`) y que busca el
  enlace `#marca-enlace` del encabezado. Qué marca le toca a quien mira lo
  decide `public.mi_marca_academia()`: **solo si es de UNA academia** (miembro
  o supervisor). Con dos se ve Ajedrez Integral, la misma decisión que el
  remitente de los correos: no hay forma de saber cuál.
- **El color es el fondo y el texto va en blanco, así que tiene que dar 4.5 de
  contraste** (WCAG AA). Lo hace cumplir la base —`color_con_texto_blanco()`
  en el CHECK de `academias.color` y en `academia_guardar_marca()`— y la
  pantalla dice el número antes de guardar. `verificar-academias.js` falla si
  la fórmula de la pantalla y la de la base se separan. Un color elegido a ojo
  deja el nombre de la academia ilegible en cada página de su gente.
- **El tema de la plataforma que eligió el alumno MANDA sobre el color de la
  academia**: es su pantalla, igual que su color de casillas le gana al tema.
  El logo y el nombre se ven siempre.
- **El logo vive en el bucket PÚBLICO `academia-marca`**, en
  `<id de la academia>/logo-<azar>.<ext>`: es para verse, también en un
  formulario que se abre sin cuenta. Solo PNG, JPG o WebP y hasta medio mega
  —un SVG puede llevar código, y abierto por su dirección se ejecutaría—, y se
  achica en el navegador a 512 px. Escribir en la carpeta de una academia lo
  decide `puede_marcar_academia()` (su supervisor o quien administra).
  `academia_guardar_marca()` exige que el archivo **exista**: una ruta que no
  apunta a nada pintaría un recuadro roto en cada página. Al cambiar el logo, el
  de antes se borra; si guardar falla, se borra el recién subido.
- **Por eso `img-src` de `_headers` incluye el proyecto de la Academia**: es el
  mismo origen que ya estaba en `connect-src`.
- **La marca se guarda en `localStorage`** (`academia_marca_v1`, con el id de
  quien la recibió) para pintarla enseguida en la página siguiente en vez de
  parpadear del azul al color. Si entra otra cuenta, no se usa; y si la persona
  deja de ser de esa academia, vuelve el encabezado de siempre.
- **Un formulario puede ser de una academia** (`formularios.academia_id`), y
  `formulario_publico()` devuelve su nombre, color y logo. En el armador, el
  selector «Marca» arranca con la academia de quien lo arma si es de una sola.
  **El trigger `formularios_academia_propia` impide poner la marca de una
  academia de la que uno no es**: sin eso, un coordinador podría vestir su
  formulario con la marca de otra.

Comprobado impersonando roles en SQL (revertido), 11 casos: el supervisor guarda
la marca de su academia y no la de otra; un color claro y un logo que no existe
se rechazan; puede subir a la carpeta de la suya y no a la ajena ni a una ruta
inventada; el alumno ve la marca de su academia y no puede cambiarla, y en dos
academias no ve ninguna; el coordinador pone en su formulario la marca de su
academia y no la de otra; y el formulario se ve con la marca sin cuenta.

#### El logo del login

`login.html` muestra el logo completo de Ajedrez Integral (el gris en modo
claro, el crema en oscuro). Pero quien es de una academia espera ver la suya,
y el login no puede saberlo: todavía nadie inició sesión.

- **Se usa la marca que quedó guardada** (`academia_marca_v1`) de la última
  cuenta que entró en ese aparato. Cerrar sesión no la borra, y
  `pintarLogin()` en `js/marca-academia.js` **no mira el uid** a propósito:
  quien entra al login no tiene uno todavía.
- Si esa cuenta no era de una academia, si la academia no tiene logo o si el
  logo no carga, queda el de Ajedrez Integral que trae la página.
- El logo va sobre blanco en los dos modos, como en el encabezado: el de una
  academia puede ser oscuro y perderse en la tarjeta del modo oscuro.
- **Consecuencia aceptada** (la decidió el dueño del sitio): en una computadora
  compartida, el login muestra el logo de la academia de quien entró antes. Lo
  único que dice es de qué academia era esa cuenta; ni su nombre ni su correo.
- `verificar-logo-login.js` cubre los casos: sin marca guardada, con marca y
  logo, marca sin logo, logo roto, y que un nombre con HTML no se ejecute.

#### «Mejorar informe»: la IA por academia, y solo quien administra la ve

Quien da clase tiene un botón **«✨ Mejorar informe»** debajo de «Qué se hizo en
esta clase» (`asistencia.html`) y del resumen del informe mensual
(`informe-mensual.html`). Reescribe su texto en un objetivo general, los
objetivos específicos y lo que se trabajó. **Qué modelo usa cada academia, cuánto
puede gastar por mes y cuánto lleva lo decide y lo ve SOLO quien administra**, en
la sección «Mejorar informe» de `academias.html`. Los profesores ven el botón y
nada más; si su academia no tiene IA o se quedó sin presupuesto, el botón
simplemente no aparece.

- **Dos tablas sin una sola política de escritura**: `academia_ia` (una fila por
  academia con su `modelo` —null es «sin IA»— y su `tope_mensual_usd`; la fila
  con `academia_id` null es la de quien administra y la de quien no es de
  ninguna academia) y `ia_uso` (cada llamada, con sus tokens y su costo). Las dos
  se leen solo con `soy_admin()`; las escriben `ia_guardar_config()` (exige
  administrar) y la Edge Function con la service role.
- **El profesor pregunta UNA cosa: `ia_disponible()`, que devuelve un booleano.**
  Qué modelo y cuánto queda lo contesta `ia_para_usuario()`, que **solo puede
  llamar la service role**: si la pudiera llamar el profesor, sabría el modelo
  desde la consola, que es justo lo que se decidió que no sepa. Toma primero sus
  academias (por nombre) y la fila general al final; solo cuentan las que tienen
  modelo y todavía tienen presupuesto.
- **La Edge Function `mejorar-informe`** (verify_jwt en true) llama a Claude con
  el SDK oficial (`npm:@anthropic-ai/sdk`) y la clave `ANTHROPIC_API_KEY`, que
  vive en los secretos de las Edge Functions de Supabase y **no en el
  repositorio**. Sin la clave, contesta «todavía no está configurado».
  - **Lo peor que puede costar una llamada se calcula antes**, con el
    `max_tokens` y el precio de salida: si no cabe en lo que queda del mes, no se
    hace. Dos llamadas simultáneas pueden pasarse del tope por lo que cuesta UNA,
    y eso se acepta.
  - **El gasto sale de `usage`**, con el precio del modelo que SIRVIÓ la
    respuesta (`response.model`): con Opus 5 va el respaldo por defecto
    (`fallbacks: "default"`), que puede responder con otro modelo si el primero
    declina. Un modelo que no esté en la tabla `PRECIOS` se cobra al precio más
    alto, para que el tope nunca se quede corto.
  - **Se anota también la llamada que falló**, con costo cero si no llegó a
    responder: el gasto que ve quien administra no esconde nada.
  - Haiku 4.5 va sin razonamiento; Sonnet 5 y Opus 5, con esfuerzo `low`: es
    reescribir un párrafo, no razonar un problema.
- **Viaja SOLO el texto**, ni nombres de alumnos ni la lista de asistencia, y la
  pantalla pide no escribir datos personales. Las instrucciones además le
  prohíben inventar y poner nombres de personas.
- **El texto mejorado NO pisa el del profesor**: se enseña debajo y hace falta
  «Usar este texto» para ponerlo en el campo (y después guardar). Un texto
  reescrito que reemplaza el original sin preguntar se pierde de una manera que
  no se puede deshacer.
- **La lista de modelos está escrita tres veces, a la fuerza**: el CHECK de
  `academia_ia`, la tabla `PRECIOS` de la función y `MODELOS_IA` de
  `academias.html`. `verificar-mejorar-informe.js` falla si se separan.
- La sección de IA de `academias.html` **se arma con JavaScript solo para quien
  administra**: al supervisor no le llega ni el marcado.
- **Al 80 % del tope, y otra vez al agotarlo, le llega un aviso al celular a
  quien administra.** Sin eso el botón desaparecía en silencio y quien se
  enteraba era el profesor, a mitad de un informe. Lo manda el trigger
  `ia_uso_avisa_tope` (`avisar_tope_ia()`), que corre con cada llamada que
  anota la Edge Function: el gasto ya está ahí, así que no hace falta ningún
  cron ni tocar la función. Una llamada fallida (costo 0) no dispara nada.
  - **Sale una sola vez por academia, mes, umbral y TOPE**: lo garantiza la
    clave primaria de `avisos_ia_tope`, no un `if`. Que el tope esté en la
    clave es a propósito: si quien administra lo sube, el aviso del 80 % se
    vuelve a armar sobre el tope nuevo — un aviso que ya salió con el tope viejo
    no dice nada del nuevo.
  - Llegar de golpe al 100 % anota también el 80 %, para que no llegue después
    un «vas por el 80 %» sobre un presupuesto ya agotado.
  - El aviso va dentro de un bloque que atrapa el error: un push que falla no
    puede deshacer el registro del gasto, que es lo que hace cumplir el tope.
  - La tabla no tiene ninguna política ni permiso para `anon` ni
    `authenticated`, y la función no la puede llamar nadie con sesión.
  - Comprobado en una transacción revertida con un tope de US$1: a 0,50 no sale
    nada; a 0,85 sale el del 80 %; a 0,95 nada más; a 1,05 el del 100 %; a 1,15
    nada; al subir el tope a 1,40 vuelve a salir el del 80 %; una llamada
    fallida no dispara nada. Tres avisos encolados, ni uno de más.

Comprobado impersonando roles en SQL (revertido), 13 casos: sin configuración el
botón no va; el profesor no puede configurar, lee 0 filas de configuración, no
puede llamar a `ia_para_usuario()` ni ver el gasto; quien administra configura y
lo ve; un modelo que no se ofrece se rechaza; el alumno no tiene botón; un
profesor sin academia usa la fila general; y con el tope gastado el botón deja de
aparecer.

**Al tocar `js/mejorar-informe.js`, la función `mejorar-informe` o la sección de
IA de `academias.html`, correr `node herramientas/verificar-mejorar-informe.js`**
(con el sitio en localhost:8777 y playwright; `--sin-navegador` corre solo la
comparación de listas) y `node herramientas/verificar-academias.js`. Comprueban
que las tres listas de modelos digan lo mismo, que ninguna pantalla del profesor
nombre un modelo o un tope, que un texto corto no viaje, que se mande solo el
texto y el tipo, que **el campo siga con lo del profesor hasta que acepte**, que
sin IA no haya botón, que si se acaba el presupuesto se vaya, que un informe ya
enviado no ofrezca mejorarse, que guardar la configuración mande la academia, el
modelo y el tope, y que al supervisor no se le pinte nada. Está probado que
falla de verdad: haciendo que la propuesta pise el campo, salta.

**Al tocar las academias, las funciones del coordinador o
`js/funciones-coordinacion.js`, `js/marca-academia.js` o la marca de los
formularios, correr `node herramientas/verificar-academias.js`**
(con el sitio en localhost:8777 y playwright; `--sin-navegador` corre solo la
comparación de la lista). Comprueba que la lista diga lo mismo que la base, que
crear mande el nombre sin id, que sumar un grupo o los alumnos de los
profesores mande la UNIÓN, que quitar mande la lista entera sin esa persona,
que desmarcar una función mande las permitidas, que al supervisor no se le
ofrezca ni el nombre, ni el supervisor, ni borrar, ni quitar a un profesor, que
un nombre con etiquetas se vea literal, y que Formularios y Cobros apagados
digan quién decide. De la marca comprueba que un color claro no viaje, que el
logo se suba a la carpeta de ESA academia y se guarde esa misma ruta, que
cambiarlo borre el anterior, que un SVG no se acepte, que el encabezado tome el
color y el logo (y que un tema elegido no se pise), que un formulario nuevo
arranque con la academia de quien lo arma, y que el formulario público salga
con la marca. Está probado que falla de verdad: haciendo que sumar mande solo
lo nuevo saltan 3, subiendo el logo a otra carpeta 1, y pisando el tema 1.

- **Los dobles de Supabase tuvieron que aprender `mis_funciones_coordinacion`.**
  Contestaban `[]` a todo lo que no conocían, y la página lee `[]` como «le
  quitaron todas»: `verificar-coordinacion.js`, `verificar-formularios.js` y
  `verificar-cobros.js` se cayeron esperando botones que ya no se pintaban.
  Era el doble el que estaba incompleto: en la base real, quien administra,
  supervisa o coordina sin academia recibe la lista entera.

#### El tablero por academia: el negocio se mide por academia

Supervisión lee profesor por profesor, pero el negocio se mide por academia.
`tablero-academias.html` (atajo «📊 Tablero por academia» en Herramientas y en
`admin.html` › Reportes; «📊 Tablero de tu academia» en el grupo «Tus
profesores» del supervisor) pone **una fila por academia** con las cifras del
mes: clases y horas (en línea y presenciales), cuántas del horario se dieron,
alumnos que entrenaron contra inscritos, informes mensuales enviados y sin
enviar, gasto de «Mejorar informe» contra su tope, y cobros pendientes.

- **Lo arma `public.tablero_academias(mes)` y NO cuenta nada por su lado**: las
  clases, las horas y el horario salen de `actividad_profesor()` sumada por
  cada profesor miembro — la misma cuenta del informe mensual y de
  supervisión. Una segunda cuenta diría otra cosa del mismo profesor.
- **Quien administra ve todas; un supervisor, SOLO la suya y sin nada de IA.**
  Las columnas de IA le llegan en null desde la base (la IA es solo de
  administración) y la pantalla ni pinta su encabezado: un «US$0.00» ya diría
  que existe. Un profesor, una llamada sin usuario y `anon` no entran
  (comprobado en SQL). El permiso va envuelto en `coalesce(..., false)`.
- **Quien está en dos academias cuenta en las dos**, con todas sus clases del
  mes (la clase no dice de qué academia es). Por eso la fila de abajo se llama
  «Suma de las filas» y una nota dice que puede ser mayor que la de la
  plataforma.
- **Los cobros van por moneda** (un `jsonb` con una entrada por moneda) y son
  los pendientes de HOY, no los del mes: un cobro vencido en agosto sigue
  pendiente en septiembre. La suma de abajo junta colones con colones.
- Lo que pide actuar va **escrito**: «⚠ 2 sin enviar» (con «el mes no ha
  terminado» si todavía no terminó), «⚠ 1 sin dar», «⚠ 2 vencidos»,
  «se acabó el presupuesto». Sin horario dice «Sin horario», nunca «0 de 0».
- Sin academias, a quien administra se le ofrece «Crear una academia desde un
  grupo»; al supervisor sin academia se le dice que se la asigna quien
  administra, sin pedir el tablero.
- Cuesta ~200 ms por profesor (es `actividad_profesor()` por cada uno): con dos
  academias y cuatro profesores tarda un segundo. El día que sean decenas, lo
  que hay que acelerar es esa función, no escribir otra cuenta.

**Al tocar la página o la función, correr `node
herramientas/verificar-tablero-academias.js`** (con el sitio en localhost:8777
y playwright). Comprueba que se pida el mes del selector y otra vez al
cambiarlo, qué dice cada celda, que las monedas no se sumen entre sí, que un
nombre con etiquetas se vea literal, que un color que no es color no se pinte,
que en el celular la página no se salga por el costado, el vacío, el error, y
que al supervisor no le quede ni un «US$» en la página. Está probado que falla
de verdad: pintándole la columna de IA al supervisor, saltan 2.

**Las cuatro fases que se decidieron con el dueño están hechas**: las academias
con su supervisor y las funciones del coordinador, su marca, «Mejorar informe» y
el detalle del informe mensual (ver «El detalle del informe mensual» más arriba).

#### Las academias son privadas: nada cruza de una a otra, salvo Juegos

**Nadie ve nada de la gente de otra academia**, en ninguna pantalla. La única
excepción es Juegos: el canal de presencia de `juegos.html` y el reto son
globales a propósito, para poder retar a cualquiera.

Lo que se ve por una relación **directa** (mi alumno, mi profesor, lo que
coordino o superviso) ya estaba acotado por academia. Lo que se escapaba eran
las vías **laterales**, que no pasan por esa relación. Medido impersonando a
cada una de las 137 cuentas en SQL (revertido), antes del cambio:

- **Compañeros**: el alumno de un profesor veía a TODOS los alumnos de ese
  profesor, también los de otra academia. En total, 1924 filas de `profiles`
  de otras academias entre los 130 alumnos (~15 cada uno). Salía por
  `profiles_select` y por `es_companero()`, que usan también `game_rooms`, la
  burbuja y la racha táctica.
- **`equipo_docente()`**: todo profesor recibía nombre y correo de todos los
  profesores de la plataforma (22 ajenos entre los 6). Es la lista de «Compartir
  este plan».
- **`coordinadores_disponibles()`**: igual, con los coordinadores (la lista de
  compartir un formulario).
- **Los planes «con todo el equipo docente»** los veían los profesores de todas
  las academias, y se podía compartir un plan o un formulario con alguien de
  otra.
- **`puzzle_rush_scores`** se leía entera: 3764 rachas ajenas entre los alumnos.

**La regla es UNA, `interno.comparten_academia(a, b)`**: dos personas comparten
academia si están en una misma (como miembro o como su supervisor), o si
**ninguna de las dos es de ninguna** —la gente que maneja directamente Ajedrez
Integral es también un grupo aparte—. Quien administra comparte con todos, y a
quien administra lo ven todos (los 53 planes de la plataforma son suyos y
siguen llegando a todo profesor). Para las políticas está el mismo permiso como
conjunto, `interno.gente_de_mis_academias()` (ver «La RLS de las tablas de
actividad arma el conjunto UNA vez»): si se cambia una, se cambian las dos.

- **Se aplica a las vías laterales, no a las directas.** Un profesor sigue
  viendo a su alumno aunque la academia de uno y otro no coincidan: cortar eso
  dejaría a un profesor sin su alumno en plena clase, que es peor que lo que
  protege. Esos casos son datos por ordenar en `academias.html`, no un permiso:
  al aplicar el cambio eran 19 alumnos **sin academia** con un profesor de
  ADAPZ o de CCDR San José, y 1 alumno de ADAPZ con un profesor de CCDR. Se
  consultan con la consulta de abajo.
- `profiles_select`: la rama de compañeros exige además
  `id in (select interno.gente_de_mis_academias())`. `es_companero()` exige
  `comparten_academia()`.
- `equipo_docente()` y `coordinadores_disponibles()` devuelven solo la gente de
  mis academias (y a quien administra).
- `planes_clase_select` y `planes_compartidos_conmigo()`: lo compartido (con
  todos o con uno) solo si el autor es de mi academia. Las políticas de
  inserción de `plan_compartidos` y `formulario_compartidos` exigen
  `comparten_academia()` con quien lo recibe: la lista ya no lo ofrece, y la
  consola tampoco lo puede hacer.
- `puzzle_rush_scores`: solo la racha de quien uno ya puede ver en `profiles`
  (un subselect que pasa por SU política: la misma regla, sin escribirla dos
  veces).

Comprobado impersonando las 137 cuentas (revertido), después del cambio: 0
perfiles ajenos que no vengan de una relación directa, 0 colegas ajenos en
`equipo_docente()` y 0 rachas ajenas fuera de esas mismas relaciones; quien
administra sigue viendo las 137 cuentas y cada uno sigue viendo su propia
racha. `pintarEnLinea()` de Juegos no pasa por nada de esto: sigue ofreciendo
retar a cualquiera conectado.

**Un alumno en dos academias: la supervisión ve solo las clases de la suya**
(9 de octubre, `supervision_solo_clases_de_su_academia`). Un alumno puede estar
en dos academias a la vez (dos de ADAPZ entraron también a Campeones Colegiales
Medio Juego, con su asistencia vieja cargada). Los profesores de cada academia
ya veían solo sus propias clases, pero la supervisión veía TODA la actividad de
clase del alumno: `sesiones_de_supervisados()` sumaba cualquier clase con
asistencia de alguien supervisado, y las políticas de supervisión de
`class_attendance`, `class_presence_log`, `question_answers` y
`tanda_resultados` miraban solo al alumno. La supervisión de ADAPZ veía así 28
clases ajenas y 30 asistencias de ellas.

- **La regla**: lo de una clase lo ve la supervisión si quien la dio es de una
  de sus academias o no es de ninguna (`interno.autores_visibles_para_mi_supervision()`,
  armada sobre `gente_de_mis_academias()`, que ya trae a quien administra).
  Lo que no es de una clase (entrenamiento, tareas, puntos) no cambió.
- `sesiones_de_supervisados()` y su inverso fila por fila `sesion_de_supervisado()`
  cambiaron juntos: si se cambia una, se cambia la otra.
- **Las preguntas van por un conjunto con `row_security off`**
  (`interno.preguntas_visibles_para_mi_supervision()`). Escrito como subselect
  directo a `questions`, pasaba por la política de esa tabla, que la
  supervisión no lee, y la supervisión de ADAPZ se quedó con 0 de sus 462
  respuestas: un permiso que se pregunta adentro de otro pasa por la RLS de la
  tabla que nombra.
- Comprobado impersonando las 212 cuentas antes y después: solo cambió lo que
  ve esa supervisión (clases de 42 a 14, asistencias de 132 a 102, presencia de
  271 a 269); sus 462 respuestas siguen, ninguna de otra academia.
- Las políticas se cambiaron con `alter policy`, no con `drop` + `create`: la
  política nunca deja de existir, y el conector de la base pide confirmación
  para cualquier `drop` (se queda esperando sin decirlo).

Los alumnos y profesores con la relación directa cruzada, para ordenarlos:

```sql
select pr.id profesor, al alumno
  from profiles pr cross join lateral interno.alumnos_de(pr.id) al
 where not coalesce(pr.is_admin, false)
   and not interno.comparten_academia(pr.id, al);
```

### `role = 'admin'`: la cuenta master no es alumna de nadie

`role` solo valía 'profesor' o 'alumno', así que quien administra estaba
guardado como ALUMNO con `is_admin` encima. No rompía ningún permiso —`is_admin`
va escrito aparte en todas las políticas que le importan— pero la metía donde no
pinta nada: salía en la lista de «para quién» al mandar una tarea o un examen,
contaba como alumna en los conteos y podía ser «compañera de clase» de
cualquiera.

**Por qué esto NO es el tercer valor contra el que avisa este archivo.** Aquel
aviso era por `es_coordinador`: hacer de "coordinar" un tercer rol habría
obligado a revisar las 23 comprobaciones de `role === 'profesor'` del navegador
y las 13 de la base, porque quien coordina SÍ tiene que poder todo lo de un
profesor. Acá es al revés — la cuenta master ya no cumplía ninguna de esas
comprobaciones, porque era 'alumno'. Pasar a 'admin' no le quita ni un permiso
de los que tenía; lo único que cambia es de qué listas desaparece.

- **La cuenta master también da clase**, y eso hubo que arreglarlo aparte:
  cinco políticas pedían `role = 'profesor'` A SECAS —`class_sessions_insert`,
  `questions_insert`, `practice_sessions_insert`, `saved_games_insert` y
  `archivos_pgn_insert`, más `tv_settings_update_profesor`— así que al pasar a
  'admin' no podía abrir una clase en vivo, plantear una pregunta, abrir una
  ronda de práctica, guardar una partida ni subir un PGN. Ahora las seis
  preguntan `is_admin or role = 'profesor'`, que es la regla permanente de la
  casa. En el navegador, `isTeacher` hacía la misma comprobación a secas en
  diez páginas (`sesion.html`, las siete de partida, `partidas.html`,
  `clases.html`, `tv.html`) y las diez pasaron a `|| profile.is_admin`.
  Comprobado impersonando roles en SQL: la cuenta master abre la clase y un
  alumno sigue sin poder.
  - **Quien coordina nunca dejó de poder**, y por eso no hizo falta tocar nada
    para eso: coordinar es una marca ENCIMA de `role = 'profesor'`, no un
    tercer valor — es justamente lo que esa decisión compra.
  - En el chat de la clase en vivo, `isFromTeacher` miraba lo mismo, así que
    los mensajes de quien administra se pintaban del lado del alumno. Va con
    `is_admin` también, y la consulta trae esa columna.
- El CHECK de `es_coordinador` acepta ahora 'profesor' o 'admin'.

### Cambiar el rol de una cuenta, desde coordinación

`public.cambiar_rol(persona, rol)` sube a un alumno a profesor o baja a un
profesor a alumno. Es lo que pasa en una academia de verdad: el alumno grande
empieza a dar clase a los pequeños.

- **Va por una función `SECURITY DEFINER` con la marca local
  `ajedrez.cambiando_rol`**, porque el trigger de identidad revierte `role` —el
  rol no lo decide quien lo tiene—. Y **vuelve a leer la fila y falla si no
  quedó**: es exactamente la trampa que ya se comió `marcar_coordinador()`, que
  devolvía "listo" con el valor revertido detrás.
- **Bajar a alumno a alguien que todavía tiene alumnos asignados se rechaza,
  CON EL NÚMERO** — y también desde `admin.html` (`admin-manage-users`,
  acción `update`), que no lo comprobaba: sus filas de `profile_teachers` y
  `equipo_entrenadores` le seguían dando acceso a esos alumnos sin rol de
  profesor: esos alumnos se quedarían sin profesor y sus informes
  dejarían de salirle a nadie, sin que nada fallara.
- **Nunca deja poner 'admin'**: la cuenta master es una decisión de quien ya
  administra y se da con su interruptor.
- **Y lo que más se rompe callado: que la persona DESAPAREZCA de la vista de
  quien la cambió.** Subir a un alumno a profesor lo saca de `profile_teachers`
  en la práctica, así que quien coordina lo perdería de vista en el mismo acto
  de ascenderlo. Por eso queda bajo su coordinación; y al revés, quien baja a un
  profesor a alumno se queda con él como alumno suyo.
- Comprobado impersonando roles en SQL: un alumno ajeno se rechaza, el suyo sube
  y queda coordinado, vuelve a bajar y deja de estarlo, la cuenta master se
  rechaza y un alumno no puede ascenderse solo.

### `coordinacion.html`: por dónde se entra a la gente que uno coordina

Sus profesores y sus alumnos, con buscador, filtro por rol y «Ver más» (primero
la lista y abajo Equipos: ver «La página de coordinación, lo de todos los días
primero» en paneles.md). Por
cada cuenta: entrar a sus subgrupos, reenviarle el acceso y cambiarle el rol.
Junto al profesor que está dando clase, «🔴 En clase ahora · Mirar la clase»:
quien coordina la mira en vivo y ayuda en la práctica, como supervisión (ver
«La clase en vivo, vista por quien supervisa», en `clase-en-vivo.md`). La
lista de clases abiertas la entrega la base (`class_sessions_select_coordinacion`),
solo de su gente.

- **La lista la filtra y la corta `mi_gente()`, en la base.** Nace pensando en
  miles: bajarse las cuentas para filtrarlas en el navegador es la piedra con la
  que ya tropezaron Informes, el registro de clases y Cobros — PostgREST corta
  la respuesta a partir de cierta cantidad de filas sin dar ningún error.
  La búsqueda va **sin tildes** en el propio SQL, para no tener que bajarlas.
- **No se ofrece lo que la base va a rechazar**: ni cambiarle el rol a la cuenta
  master ni a la propia. Un botón que va a fallar es peor que ninguno.
- **Cambiar el rol pide dos toques en el propio botón**, no un diálogo del
  navegador: esto se toca desde el celular. Y cuando la base dice que no, se
  enseña SU mensaje —«todavía tiene 12 alumnos asignados»—, porque un «no se
  pudo» a secas deja a quien coordina sin saber qué arreglar.
- **Reenviar el acceso dice a qué bandeja salió.** Con un alumno sin buzón no
  salió a la suya, y ese es justo el dato que hace falta para avisarle a la
  familia. `reenviar-acceso` vale ahora también para un PROFESOR bajo
  coordinación —quien coordina da de alta al equipo y es quien recibe el «no me
  llegó nada»—; lo único que no se toca desde ahí es la cuenta master.

### La ficha de una cuenta: coordinar es también corregir

Quien coordina veía a su gente y no podía tocar nada: un correo mal escrito, un
nombre con una letra de más o un alumno sin grupo había que pedírselos a quien
administra. Cada cuenta tiene ahora su **«✏️ Su ficha»** —que se despliega
debajo, sin salir de la lista— con el nombre, el grupo, el correo con el que
entra y sus profesores.

- **Lo escriben dos funciones de la base, NO la Edge Function del panel de
  administración.** El alcance de la coordinación ya vive en SQL
  —`bajo_mi_coordinacion()`, `cambiar_rol()`,
  `set_profesores_del_coordinador()`— y partirlo entre la base y una función
  que tendría que volver a preguntar lo mismo es exactamente cómo se separan
  dos versiones de la misma regla. Son `public.coord_guardar_cuenta()` (nombre
  y grupo) y `public.coord_set_profesores()`, las dos `SECURITY DEFINER`, las
  dos exigiendo `soy_coordinador()` **y** `bajo_mi_coordinacion()` de la cuenta
  que se toca, con el `execute` revocado de `public` y `anon`.
- **`coord_guardar_cuenta()` vuelve a leer la fila y falla si no quedó**: es la
  trampa que ya se comieron `marcar_coordinador()` y `cambiar_rol()` —el
  trigger de identidad revierte por detrás y la función devuelve «listo» con el
  valor viejo—. Acá el trigger no toca `full_name` ni `grupo`, pero la relectura
  se escribe igual: el día que alguien le sume una columna protegida, el fallo
  ya no puede ser callado.
- **Lo que no puede mover no se ofrece**: el rol va por su propio botón (con
  sus dos toques), el cupo de invitaciones es de quien administra, y la cuenta
  master no se toca desde acá. Su firma solo acepta persona, nombre y grupo, así
  que no hay por dónde colar el rol ni `is_admin`.
- **`coord_set_profesores()` conserva a los profesores fuera de su alcance.**
  «Lo que no esté, se quita» es la regla de `set_teachers` y de
  `equipo_set_alumnos`, y acá sola sería un desastre callado: la lista que la
  pantalla tiene delante son los profesores **que esa coordinación ve**, y
  mandarla entera le borraría a la alumna el profesor de otra coordinación sin
  que nada fallara. La función une lo pedido con lo que ya tiene y no coordina.
  En pantalla, esa etiqueta se pinta **sin su ✕**: un botón que va a fallar es
  peor que ninguno.
- **Por eso `mi_gente()` devuelve una columna `profesores`** (un arreglo de
  `{id, nombre}` de `profesores_de()`), y no se resuelven en el navegador: el
  join con `profiles` pasa por la RLS, así que un profesor que esa coordinación
  no ve **saldría como un hueco** y la lista se mandaría sin él.
- **El correo lo sigue cambiando `correos-alumno`**, que es donde ya vivía esa
  regla —el 409 cuando el correo ya es de otra cuenta, el usuario de la Academia
  para quien no tiene buzón, y la relectura de la fila porque el trigger de
  identidad revierte `email`—. Escribirlo otra vez acá sería una segunda versión
  de la misma decisión. La casilla **«No tiene correo propio»** apaga el campo
  en vez de esconderlo, y lo que la pantalla enseña al final es **el usuario que
  devolvió el servidor**, no el que ella propuso: el desempate (`ana.rojas2`) lo
  hace el servidor, y enseñar el propuesto dejaría a la familia intentando
  entrar con uno que no es.
- **Guardar no repinta la lista.** Se actualiza el encabezado de esa tarjeta y
  nada más: repintar cerraría la ficha en la cara de quien acaba de guardar.

### Armarle los subgrupos a un profesor

`subgrupos.html?profesor=<id>` abre los de otra persona. Un profesor nuevo con
cuarenta alumnos no se pone a ordenarlos solo: parte del trabajo de coordinar es
dejarle los grupos hechos.

- **El dueño no cambia.** Quien coordina entra a los suyos, no se los queda, y
  la página lo dice arriba con todas las letras. **El fallo callado de esta
  pantalla es crear con el id de quien coordina en vez del de su profesor**: se
  vería exactamente igual, y los subgrupos que creía estar armándole a otro
  serían suyos. El verificador lo mide, y está probado que falla de verdad.
- Los propios salen de `mis_subgrupos()` —la de todos los días, la que usan el
  filtro de Informes y el selector de Tareas— y los de otra persona de
  `subgrupos_de()`. Dos nombres para dos preguntas distintas.

**Al tocar la coordinación, correr `node herramientas/verificar-coordinacion.js`**
(con el sitio en localhost:8777 y playwright). Comprueba que la lista se le pida
a la base con su filtro y su rango —y que nadie se baje la tabla de cuentas—,
que no se ofrezca cambiar el rol de la cuenta master, que cambiar el rol mande a
quién y a qué rol, que reenviar el acceso diga a qué bandeja salió, que a quien
todavía no tiene profesores vinculados se le diga por qué no ve a nadie (se mide
el `display` que calcula el navegador) y que crear un subgrupo ajeno lo deje a
nombre del profesor. De la ficha comprueba qué MANDA —que guardar vaya por
`coord_guardar_cuenta` con esa cuenta y solo con el nombre y el grupo, que
quitarle un profesor mande la lista sin él por `coord_set_profesores` y que **no
se llame a la Edge Function del panel de administración**—, que se vean todos
sus profesores pero solo se pueda quitar al que coordina, y que al cambiar el
correo se enseñe el que devolvió el servidor. Está probado que falla de verdad:
mandando el id de quien coordina en vez del de la alumna, salta.

De los equipos comprueba que sobre uno con gente ajena **no se pinte ni un
control**, que volcar un grupo mande la UNIÓN —con el que ya estaba dentro— y
que volcar algo que ya está no mande nada, que crear, sumar entrenadores y
borrar vayan por sus funciones de la base, y que el «Entraron 2 alumnos» se lea
**en la tarjeta que se ve** y no en la que se acaba de repintar. Está probado
que falla de verdad: haciendo que el volcado reemplace en vez de sumar, salta.

- **Sus filas se buscan por el correo, nunca por su posición.** Sumar una
  cuenta a los datos de prueba corre los índices y deja media docena de
  comprobaciones fallando por algo que no tiene nada que ver con lo que miran
  — la misma razón por la que el panel de la Academia busca sus grupos por
  nombre.
- **Y los handles se vuelven a pedir después de cada guardado.** Guardar
  repinta la lista entera, así que un handle tomado antes apunta a un nodo
  huérfano —con su mensaje escrito y su estado viejo—: mirándolo a él, la
  prueba daría verde sobre una pantalla donde no se ve nada.

## Tablas con RLS y sin ninguna política, a propósito

Supabase avisa `rls_enabled_no_policy` sobre cuatro tablas. No es un olvido:
es la forma más cerrada que hay. Con RLS encendida y ninguna política, nadie
lee ni escribe desde el navegador, ni siquiera con permiso de tabla; y además
`anon` y `authenticated` **no tienen permiso de tabla** sobre ellas. Solo las
tocan funciones `SECURITY DEFINER`, que validan antes:

| Tabla | La escribe o la lee | Para qué |
|---|---|---|
| `avisos_ficha_faltante` | `avisar_fichas_faltantes()` | Que el aviso de ficha faltante salga una vez por clase y día (la llave primaria) |
| `avisos_ia_tope` | `avisar_tope_ia()` | Que el aviso de tope de IA salga una vez (la llave primaria, no un `if`) |
| `informes_profesor_detalle` | `guardar_informe_mensual()`, `detalle_informe_mensual()` | La foto del informe mensual enviado: se lee solo por la función, que decide quién la ve |
| `recordatorios_informe` | `recordar_informes_mensuales()` | Qué recordatorio de informe ya se mandó (periodo, tipo, persona) |

**Una tabla nueva que solo usa una función va igual**: RLS encendida, sin
política y sin `grant` a `anon` ni a `authenticated`. Si algún día hace falta
leerla desde una página, se agrega una función que conteste, no una política.

## Una función de TRIGGER no es una API

Postgres le da `EXECUTE` a **PUBLIC** a toda función nueva, y `anon` y
`authenticated` lo heredan de ahí. Así que las diecisiete funciones de trigger
del sitio —las que protegen los relojes, los tiempos de presencia, las notas y
las marcas de progreso, y las que mandan los avisos push— nacen publicadas en
`/rest/v1/rpc/` sin que nadie lo pida.

**Hoy no es una fuga, y por eso nadie lo notó en meses**: al llamarlas, Postgres
contesta «trigger functions can only be called as triggers» —comprobado, no
supuesto—. Lo que cuesta es el RUIDO. El linter de Supabase levantaba **80
avisos**; casi todos son por diseño (las funciones de permiso validan por
dentro: `generar_cobros` exige `soy_coordinador()`, `set_student_elo` exige ser
profesor del alumno, las dos revisadas una por una). Entre ese montón, estas
diez eran las únicas sin ninguna razón de estar — y el día que aparezca un aviso
de verdad va a estar enterrado en la misma lista que nadie lee. Quitadas, el
linter bajó a **61**.

**Ya era la costumbre de la casa**: las siete funciones de trigger más viejas
(`handle_new_user`, `protect_answer_grading`, `protect_profiles_identity_columns`,
`sincronizar_profesor_principal`, `avisar_clase_abierta`, `avisar_desafio`,
`protect_game_state_teacher_columns`) llevaban revocadas desde siempre. Se fue
olvidando en las diez que se escribieron después.

- **Se revoca de los TRES: `public, anon, authenticated`.** Acá estuvo escrito
  lo contrario —que bastaba con `PUBLIC` porque los otros dos no tenían ningún
  grant propio que quitar— y **hoy no es cierto**: Supabase les da el suyo con
  `alter default privileges`, así que una función nueva nace con los tres.
  Revocar solo de `PUBLIC` "pasa" y la función **sigue publicada**, que es el
  mismo fallo callado en el SQL, ahora al revés. Lo que manda es el ACL, no lo
  que devuelva el comando: una función bien revocada es
  `{postgres=X/postgres,service_role=X/postgres}` y nada más; cada entrada
  `anon=X/...`, `authenticated=X/...` o **`=X/postgres`** (ése es PUBLIC) es una
  puerta abierta. Y lo que de verdad contesta es
  `has_function_privilege('anon', oid, 'execute')`, que es lo que pregunta la
  consulta de abajo.
- **A `authenticated` NO se le quita el execute de una función que llame una
  política de RLS.** Una política se evalúa con los privilegios de quien
  escribe, así que sin ese execute la política rechaza a todo el mundo — y ahí
  sí se rompe algo de verdad. Solo se le quita a `anon`, que no tiene nada que
  hacer ahí. Es la diferencia con las de trigger, que el motor dispara sin
  pedirle `EXECUTE` a nadie.
- **`service_role` conserva el suyo**, que es el que usan las Edge Functions.
- **Revocar NO afecta a los triggers.** El motor los dispara con los privilegios
  del trigger y no le pide `EXECUTE` a quien hace el insert. Está comprobado
  impersonando a un alumno en una transacción revertida, los cinco casos: la
  hora inventada en `platform_activity_log` se sigue ignorando, la marca de
  coordenadas de 999999 se sigue rechazando y la legítima sigue entrando, el
  reloj de 999999 se sigue rechazando y el cálculo de una jugada normal sigue
  pasando.
- **`proteger_reloj_de_partida` era la ÚNICA de las diecisiete sin `search_path`
  fijo.** Sin él lo pone quien dispara el trigger, así que un esquema propio por
  delante puede cambiar qué `now()` se resuelve — y ese trigger existe
  justamente para que la hora la ponga el servidor. Quedó en `''` y no en
  `'public'` porque su cuerpo no toca ninguna tabla: solo `now()`, `greatest`,
  `coalesce`, `extract` y los operadores de jsonb, todos de `pg_catalog`.

**Al escribir una función de trigger nueva, revocarle el execute de PUBLIC.**
Estas dos consultas lo dicen — la primera tiene que devolver cero filas:

```sql
-- Funciones de trigger publicadas como API, o sin search_path fijo.
select proname,
       has_function_privilege('anon', oid, 'execute') as anon,
       has_function_privilege('authenticated', oid, 'execute') as auth,
       coalesce(proconfig::text, '(SIN search_path)') as config
from pg_proc
where pronamespace = 'public'::regnamespace
  and prorettype = 'pg_catalog.trigger'::regtype
  and (has_function_privilege('anon', oid, 'execute')
    or has_function_privilege('authenticated', oid, 'execute')
    or proconfig is null);

revoke execute on function public.<la_nueva>() from public, anon, authenticated;
```

### `anon` sacaba el mapa de quién estudia con quién

La ronda de arriba miró las funciones de TRIGGER. Hay una clase más que nace
publicada por el mismo descuido y que **no** es de trigger: las funciones
auxiliares que contestan una pregunta sobre OTRA persona.
`public.profesores_de(alumno)` y `public.alumnos_de(profesor)` son
`SECURITY DEFINER` —tienen que serlo: de ellas cuelgan las cinco que hacen
cumplir «quién es profesor de quién»— y tenían `EXECUTE` de PUBLIC y de `anon`.

**La fuga era real, no teórica.** Comprobado antes de tocar nada: con `set
local role anon`, `alumnos_de(<un profesor cualquiera>)` devolvía sus **53
alumnos**, y `profesores_de(<un alumno cualquiera>)` sus 2 profesores. La clave
pública está escrita dentro del HTML, así que eso lo podía pedir **cualquiera
desde internet, sin cuenta**: el mapa completo de quién estudia con quién, y de
paso la lista de alumnos de cada profesor. No salen nombres ni correos —son
uuid— pero es justo la relación que `profiles_select` acota con tanto cuidado.

- **A `anon` se le quita y a `authenticated` NO.** Es la regla que ya está
  escrita arriba: hay **cinco funciones `SECURITY INVOKER`** que las llaman
  —`mis_clases()`, `mi_gente()`, `alumnos_del_profesor()`,
  `alumnos_del_profesor_con_nombre()` y `grupos_de_mis_alumnos()`— y una
  función INVOKER corre con los privilegios de quien llama. Sin ese execute,
  `mis_clases()` falla para todo el mundo y el alumno se queda sin saber
  quiénes son sus profesores. Ninguna POLÍTICA las nombra directamente
  (comprobado sobre `pg_policy`), así que la RLS no se ve afectada.
- Comprobado después: `anon` recibe **«permission denied for function
  alumnos_de»**; el alumno sigue recibiendo sus 3 clases de `mis_clases()`; el
  profesor sus 53 alumnos por `alumnos_del_profesor()`, sus 2 grupos y sus 54
  perfiles; y la coordinadora su `mi_gente()`. Ninguna página del sitio las
  llamaba por RPC — se buscó.

**Y se cerró del todo mudándolas a `interno`.** Un alumno con sesión
(`authenticated`) las seguía pudiendo llamar por RPC con el id de cualquiera, y
no se les podía quitar el execute sin romper esas cinco funciones. La migración
`mover_profesores_de_a_interno` las pasó al esquema **`interno`**, que PostgREST
no expone: siguen existiendo, las cinco INVOKER las siguen llamando con los
permisos de quien mira (`authenticated` tiene `usage` sobre el esquema), pero
desde el navegador ya no hay dirección que las alcance.

- **Las 22 funciones que las nombraban se reescribieron solas**, en la misma
  migración: un bloque que toma cada definición con `pg_get_functiondef()`,
  cambia `public.profesores_de(`/`public.alumnos_de(` por `interno.…` y la
  vuelve a crear (`CREATE OR REPLACE` conserva dueño, permisos y triggers). Al
  final comprueba que no quede ninguna en `public` nombrándolas; si queda una,
  la migración entera se deshace. Ninguna política ni vista las nombra directo.
- **Al escribir una función nueva que pregunte quién es profesor de quién, se
  llama a `interno.profesores_de()` / `interno.alumnos_de()`**, con el esquema
  escrito. Sin él, no se encuentran (el `search_path` de las funciones es
  `public`).
- Se aplicó **sin ninguna clase en vivo abierta**, a propósito: si se hubiera
  escapado una de las 22, la regla «¿es mi profesor?» que decide si el alumno
  ve el tablero habría fallado en medio de la clase. Antes se probó entera
  dentro de una transacción que se deshacía, con una clase abierta de verdad:
  en seis cuentas reales (alumna, profesora, supervisores, coordinador,
  administración) las 16 medidas de «quién ve qué» dieron idénticas antes y
  después —incluido que la alumna viera el tablero de esa clase— y la llamada
  directa pasó a «la función no existe» (42883).
- La vuelta atrás es el mismo bloque al revés: `alter function
  interno.profesores_de(uuid) set schema public` (y `alumnos_de`) y reescribir
  `interno.` por `public.` en las funciones de `public` que las nombren.

**La regla que deja esto:** una función `SECURITY DEFINER` que conteste sobre
una persona que NO es quien llama es una API aunque no lo parezca. Al escribir
una, preguntarse quién tiene que poder llamarla — y si la respuesta no incluye
al público, revocarle el execute de `public` y de `anon`.

**Y se volvió a colar, en dieciséis funciones más.** El linter de Supabase las
listaba entre las 29 `SECURITY DEFINER` que `anon` podía llamar, y varias ya
traían un `revoke ... from anon` escrito — que no sirve si no se revoca también
de `public`, de donde `anon` lo vuelve a heredar. La fuga de verdad era
`profesores_del_coordinador(<uuid>)`: sin cuenta devolvía qué profesores lleva
cada coordinación, y `es_del_equipo_docente(<uuid>)` decía quién da clase. La
migración `quitar_a_anon_las_funciones_internas` las revoca de `public, anon` y
se las devuelve a `authenticated` y `service_role`. **Las que usa una política
con el rol `public` NO se tocaron** (`bajo_mi_coordinacion`,
`es_del_equipo_docente`, `soy_dueno_del_plan`,
`plan_compartido_conmigo`, `estoy_inscrito_en`): una política `to public` se
evalúa también para `anon`, y sin el execute la consulta de una página pública
tronaría con un error de permisos en vez de dar «0 filas». Esas se arreglan
moviéndolas fuera de `public` o reescribiendo la política `to authenticated`,
que es un cambio aparte. (`es_del_equipo_docente` ya se cerró así, el
10/11/2026: `plan_compartidos_insert` pasó a `to authenticated` —anon no tiene
insert en esa tabla, no cambió nada para nadie— y se le revocó a `public, anon`.
Quedan las otras cuatro, que contestan sobre quien llama: sin sesión dan falso
y no dicen nada de nadie.) (`equipo_docente()` sí se cerró, en
`equipo_docente_solo_con_sesion`: ninguna política la usa —la de
`plan_compartidos` usa `es_del_equipo_docente()`, que se parece en el nombre—,
solo `js/plan-clase.js`, en páginas con sesión.) Las que quedan a propósito para
`anon` son las de las páginas sin sesión: `formulario_publico`,
`responder_formulario`, `formulario_acepta_adjuntos`,
`registrar_arbitraje_publico` y `solicitar_academia`.
`solicitud_para_elegir_plan` y `elegir_plan` ya no: ver «Elegir un plan pide
sesión» en `cuentas-y-formularios.md`.

### Lo que se hace en el panel, no desde acá

**La protección contra contraseñas filtradas está encendida** desde el 30 de
setiembre de 2026. Supabase compara cada contraseña nueva contra
HaveIBeenPwned y rechaza las que ya se filtraron; el sitio es de menores de
edad y antes aceptaba cualquiera. Es un interruptor del panel, no SQL, así que
no entra en ninguna migración: si algún día se restaura el proyecto desde cero,
**hay que volver a encenderlo a mano**. Es de plan Pro: mientras la
organización estuvo en el gratuito, el interruptor aparecía con candado.

- Está en **Authentication › Sign In / Providers › Email › "Prevent use of
  leaked passwords"**, y hay que apretar **Save** al final de ese panel:
  encender el interruptor solo no lo guarda. No es «Authentication ›
  Policies» —ahí no hay nada de esto— y mucho menos **Database › Policies**,
  que son las reglas RLS de las tablas.
- Se comprueba con el revisor de seguridad de Supabase: el aviso
  `auth_leaked_password_protection` desaparece.
- Las cuentas que ya existían siguen entrando; al que tenga una contraseña
  filtrada, Supabase se la marca como débil al iniciar sesión, y el rechazo
  vale al crear una o al cambiarla.
- El mínimo sigue en 6 caracteres (`bienvenida.html`, lo que trae Supabase).
  Subirlo a 8 es otro campo de esa misma pantalla, pero un mínimo más largo no
  distingue una contraseña filtrada de una nueva: son cosas distintas.

**Las conexiones de Auth van en porcentaje: 15 %** (desde el 30 de setiembre
de 2026). Estaban fijas en 10, y así no crecían con la base. Con la base Small
(90 conexiones) son unas 13; no van apartadas, Auth las usa en la hora pico y
las devuelve. **No poner 10 %**: con 90 da 9, menos que antes. Está en
**Authentication › Performance › Connection management** («Allocation
strategy»), no en Database. Se comprueba con el aviso
`auth_db_connections_absolute`, que desaparece. Tampoco está en ninguna
migración: si se restaura el proyecto, se vuelve a poner a mano.

## La verificación en dos pasos

Salió de la revisión para ISO 27001 (control 8.5, autenticación segura): las
cuentas que ven a otras personas —quien da clase, coordina, supervisa o
administra— entraban con la contraseña sola. Ahora pueden activar un segundo
paso: el código de 6 números de una app del celular (TOTP, Google
Authenticator o cualquiera). Lo hace Supabase Auth (`sb.auth.mfa`); la página
solo pone la pantalla (`js/dos-pasos.js`).

- **Se activa en `configuracion.html`**, tarjeta «Verificación en dos pasos»,
  que solo ven quien no es alumno o tiene `es_supervisor`. QR y la clave para
  escribirla a mano; queda activada recién con el primer código bueno. Un
  intento que quedó a medias se borra antes de empezar otro: Supabase los
  guarda y se irían acumulando. **Quitarla pide dos toques**, y Supabase solo
  la deja quitar desde una sesión que ya pasó el segundo paso: con la
  contraseña robada no se desarma.
- **Al entrar, `login.html` pide el código** después de la contraseña. Y si la
  página abre con una sesión a medias (entró con la contraseña y no puso el
  código), pide el código en vez de mandarla a `next`: si no, la guardia de la
  página la devolvía al login, el login a la página, y así en rueda.
- **La guardia de la sesión a medias está en `js/supabase-client.js`**, que
  cargan todas las páginas: en las de la Academia (las que llevan el comentario
  `guardia: inicio`, más `cobros.html`) manda a `/login.html?next=<la página>`.
  No va en la guardia de sesión del `<head>` porque esa va por hash en la CSP y
  no tiene la librería: esta necesita `getAuthenticatorAssuranceLevel()`, que
  lo saca del token guardado, sin ir a la red.

### Quien la exige es la base, no la pantalla

La regla de siempre: la pantalla no decide nada. **Con la contraseña sola, una
cuenta que la activó no lee ni escribe nada**, llame como llame.

- **`public.antes_de_cada_pedido()`**, puesta como `pgrst.db_pre_request` del
  rol `authenticator`: PostgREST la corre antes de CADA pedido, a tablas y a
  funciones. Si la sesión está a medias, corta con `42501` y el mensaje «Falta
  el segundo paso…». Un solo candado cubre todas las tablas y todas las
  funciones `SECURITY DEFINER`, incluidas las que no pasan por `soy_admin()`.
  - **La corren `anon`, `authenticated` y `service_role`**, así que los tres
    tienen que poder ejecutarla: sin ese permiso se cae la API entera. Por eso
    vive en `public` y no en `interno` (`anon` no tiene uso de `interno`).
  - Cuesta una búsqueda por índice en `auth.mfa_factors` por pedido, y nada con
    `aal2` (lo resuelve el token).
  - **Probado contra la API de verdad** (pg_net, desde la base): con la
    condición forzada, PostgREST contestó 401 con ese mensaje; sin ella, 200.
  - Para apagarla de urgencia: `alter role authenticator reset
    pgrst.db_pre_request; notify pgrst, 'reload config';`.
- **Realtime y Storage no pasan por PostgREST**: leen con la RLS. Cada tabla
  de Realtime y `storage.objects` llevan la política **restrictiva**
  `verificacion_en_dos_pasos`, con `(select interno.verificacion_al_dia())`
  (una vez por consulta, no por fila). **Una tabla que se sume a Realtime
  necesita la suya**: `verificar-dos-pasos-base.js` lo revisa en el retrato.
- **Las Edge Functions que miran el permiso con el JWT de quien llama** (un
  cliente con `Authorization: Bearer <jwt>`) pasan por PostgREST y quedan
  cubiertas solas. **Las que lo miran con la clave de servicio no**:
  `prueba-gratis` (solo administración) comprueba a mano el `aal` del token
  (`sesionAMedias`). `mejorar-informe` también usa la clave de servicio y se
  había quedado sin él (con una contraseña robada se podía gastar el tope de la
  IA de la academia); lo lleva desde el 10/11/2026, versión 5.
  `verificar-funciones-dos-pasos.js` falla si una función valida la sesión con
  `auth.getUser` y la clave de servicio sin llamar a `sesionAMedias` (las que
  arman un cliente con el token de quien llama ya pasan por PostgREST).
- `interno.verificacion_al_dia()` es la única pregunta: sí si no hay sesión, si
  el token dice `aal2` o si la cuenta no tiene ningún factor verificado.
  Comprobado impersonando roles en SQL: sin factor pasa; con factor y `aal1`
  la función corta y Realtime devuelve 0 filas; con `aal2` pasa; `anon` y
  `service_role` pasan.

### Perdió el celular

Sin la app no hay código, y sin código no entra. **Quien administra se la
quita** desde `admin.html` («Quitar verificación», junto a la cuenta con el
🔐), con `quitar_verificacion_en_dos_pasos(persona)`:

- **Solo quien administra, y entrando con SU propio código (`aal2`).** Con una
  contraseña de administración robada no se desarma la de nadie. La
  consecuencia: para poder ayudar a otros, quien administra tiene que tenerla
  activada.
- La suya no se quita por ahí: se quita en Configuración.
- `personas_con_dos_pasos()` dice quién la tiene (solo a administración):
  sirve también para la revisión periódica de accesos.
- También se puede desde el panel de Supabase (Authentication › Users).

### Todavía es voluntaria

Hoy la activa quien quiere. **Hacerla obligatoria para administración y
quienes dan clase es el paso siguiente**, y se decide aparte: una cuenta
obligada que no la tiene tiene que poder llegar a Configuración a activarla,
así que no alcanza con cerrarle la base.

- TOTP viene encendido en Supabase (Authentication › Multi-Factor). Si se
  restaura el proyecto desde cero, revisar que siga así: apagado, la tarjeta
  de Configuración falla al activar.

## La bitácora de auditoría

Salió de la revisión para ISO 27001 (controles 8.15 y 8.17, registros): nadie
podía contestar «¿quién le quitó el profesor a este alumno?» o «¿quién anuló
este cobro?». Ahora **la base anota sola** cada cambio en lo que reparte
permisos, accesos y dinero, en `public.auditoria`: cuándo, quién
(`auth.uid()`, o nadie si fue una tarea automática), por dónde (`via`: el rol
del token —`authenticated`, `service_role`— o el de la sesión, `postgres`
para pg_cron), la tabla, alta/cambio/baja, sobre quién y los datos de antes y
después.

- **La escriben triggers**, `interno.auditar()`, en: `profile_teachers`, los
  equipos y sus miembros, `coordinador_profesores`,
  `coordinador_funciones_quitadas`, `supervisor_cuentas`, las academias y sus
  miembros, `academia_ia`, `preparacion_rivales_profesores`, el acceso
  (`acceso_config`, paquetes, pruebas gratis) y los cobros (planes,
  suscripciones, cobros, pagos). **Una tabla nueva que reparta permisos,
  accesos o dinero lleva el suyo** y va en `VIGILADAS` de
  `verificar-auditoria.js`.
- **De `profiles` solo lo que da o quita permisos** (`role`, `is_admin`,
  `es_coordinador`, `es_supervisor`, `teacher_id`) y el correo con que se
  entra. El trigger de cambio lleva `WHEN`: no corre en cada cambio de nombre
  o de Elo, que son la mayoría. Al anotar un alta o una baja guarda solo esas
  columnas: la bitácora no es otra copia de los datos personales.
- **Un cambio que no cambió nada no se anota**: el trigger compara columna por
  columna (y se salta `updated_at`). Como es `AFTER`, ve lo que quedó: si el
  trigger de identidad revirtió un cambio de rol, no hay nada que anotar, y
  así se comprobó.
- `quitar_verificacion_en_dos_pasos()` escribe su propia fila
  (`verificacion_en_dos_pasos`): `auth.mfa_factors` no es nuestra y no lleva
  triggers.

### Que no se pueda tocar

Una bitácora que alguien puede escribir o borrar no prueba nada.

- **Nadie escribe directo**: ni la página (`authenticated` solo tiene
  `SELECT`) ni las Edge Functions (a `service_role` se le quitó todo). Los
  triggers corren como dueño. Supabase da por defecto también `REFERENCES` y
  `TRIGGER` a `authenticated`; acá se quitaron (migración aparte).
- **No se cambia, no se borra, no se vacía**: `auditoria_intocable` corta
  `UPDATE`, `DELETE` y `TRUNCATE`, también al dueño. Quien administre la
  base con superusuario podría apagar el trigger: eso no lo evita nada dentro
  de la base, y por eso Supabase guarda aparte su propio registro.
- **Solo la lee quien administra** (`auditoria_select_admin`, con
  `soy_admin()`).
- **Se guarda dos años.** `interno.purgar_auditoria()` corre el día 1 de cada
  mes (pg_cron `auditoria-purga`) y es lo único que puede borrar: levanta la
  marca local `ajedrez.purgando_auditoria`, que solo vive en su transacción.
- **`compras_tienda` y `course_unlocks` se habían quedado afuera** hasta el
  10/11/2026 (`revision_auditoria_indices_y_equipo_docente`): abren material
  de pago y cursos antes de tiempo, y nadie podía contestar «¿quién le abrió
  esto?». `verificar-auditoria.js` solo revisa las tablas de su lista, así que
  una tabla que reparte acceso y no está en `VIGILADAS` pasa sin aviso: al
  crear una, la pregunta es si abre algo, no si se llama «acceso». En
  `compras_tienda` la persona queda en la fila (`profile_id`), no en `sobre`.
- Comprobado impersonando roles en SQL: el cambio de `teacher_id` se anota
  con quién y sobre quién; uno que no cambió nada, no; el profesor lee 0 filas
  y administración todas; insertar como `authenticated` o `service_role` se
  rechaza; `UPDATE` y `DELETE` como dueño también; un borrado hecho con la
  clave de servicio queda anotado con `via = service_role`.

### Dónde se ve

`admin.html#auditoria`, «Registro de cambios» (`js/admin-auditoria.js`): lo más
nuevo primero, de 50 en 50 con `range()`, con filtro (permisos y cuentas,
accesos y academias, cobros y pagos) que filtra en la base. Cada fila dice qué
pasó en palabras, quién y sobre quién (el nombre, no el id), el cambio campo
por campo y, plegado, todo lo guardado. Todo va por `textContent`: adentro hay
textos que escribió la gente. `verificar-admin.js` lo prueba y
`verificar-auditoria.js` mira en el retrato del esquema que no falte ningún
trigger ni sobre ningún permiso.

- Las entradas y salidas de sesión no van acá: las guarda Supabase Auth en su
  propio registro (Authentication › Logs).

## El nombre de un alumno es texto ajeno

`profiles_update_own` deja a cada quien editar su propia fila y el trigger de
identidad revierte `role`, `email`, `is_admin`, `es_coordinador` y el cupo de
invitaciones — **pero no `full_name`**. O sea que el nombre que se ve en toda la
plataforma lo escribe el alumno, y hay que tratarlo como lo que es.

La regla ya estaba escrita para la bitácora y para `renderStudentsList()` —el
nombre va por `textContent`— y `informes.html` no la cumplía: pintaba el nombre
con `innerHTML` en una docena de sitios, dos de ellos **dentro de un atributo**
(el `title=` de una barra y el `aria-label=` del perfil por área), y no tenía
ninguna función de escape a mano. Tenía una, `escVis`, pero declarada dentro del
bloque de visitantes, como si el único texto ajeno de la página fuera el de un
formulario público.

Un `full_name` con una etiqueta adentro se ejecutaba **en la pantalla de su
profesor**, con la sesión del profesor puesta — o la de quien administra, que lo
ve todo: los 90 perfiles, la bitácora, los cobros y las inscripciones con
cédulas y fechas de nacimiento de menores. Y la CSP del sitio lleva
`'unsafe-inline'`, así que no había nada que lo frenara. La página se veía
perfecta.

- `escVis` subió al principio del script, que es donde se ve que es del archivo
  entero, y **escapa también la comilla** por los dos atributos.
- Se escapa **dentro de `barRow()` y `barraHTML()`**, no en cada llamada: las
  dos reciben a veces un título del catálogo (seguro) y a veces un nombre de
  alumno, y acordarse en cada sitio es cuestión de tiempo.
- Lo que **no** se escapa, a propósito, son los nombres de las nueve áreas del
  diagnóstico y los títulos del plan: salen de `js/plan-entrenamiento.js`, o sea
  del repositorio, y escaparlos sería sugerir que algo de eso es ajeno.

**Al tocar `informes.html`, correr `node herramientas/verificar-informes.js`**,
que ahora abre la página con un alumno cuyo nombre ataca las dos formas a la vez
—una etiqueta para el cuerpo, una comilla para el atributo— y mira lo que pasó
DE VERDAD en el navegador: si algo se ejecutó, si nació algún elemento que no
estaba en la página. **Y comprueba que el nombre se siga viendo, literal**:
borrarlo también quitaría el ataque, y dejaría al profesor sin saber de quién es
esa fila. Está probado que falla de verdad: contra el archivo de antes,
`window.__xss` queda puesto y nacen cinco elementos que nadie pintó.

## La foto de perfil

Desde `20260930172140_foto_de_perfil`, cada persona puede subir su foto en
**Configuración › Perfil**, y se ve donde antes iba la inicial de su nombre: el
avatar del panel (`clases.html`, también con «Ver como»), la lista de la burbuja
de conectados, la tabla de cuentas de `admin.html`, la clase en vivo, Informes, los rankings
y el informe que llega a la casa (ver abajo). El módulo es uno solo,
`js/foto-perfil.js` (`FotoPerfil.subir`, `quitar`, `url`, `urls`, `pintar`).

### Quién la ve: la misma pregunta que el perfil

- **El bucket `fotos-perfil` es PRIVADO**, al revés que el logo de una academia
  (`academia-marca`, público porque es para verse sin cuenta). Son fotos de
  personas, muchas menores de edad: no hay dirección pública, solo una firmada
  que dura una hora.
- La política de lectura de `storage.objects` pregunta
  `exists (select 1 from public.profiles p where p.foto_path = objects.name)`.
  Esa subconsulta pasa por la RLS de `profiles`, así que **ve la foto quien ya
  ve el perfil** (sus profesores, sus compañeros de la misma academia, la
  coordinación y la supervisión, administración), y las academias siguen siendo
  privadas sin escribir otra regla. Una segunda copia del permiso se habría
  desincronizado con la primera.
- Solo se lee la foto **vigente**: una que se reemplazó ya no la ve nadie más
  que su dueño, aunque el archivo tardara en borrarse.
- Se comprobó impersonando roles en SQL: la alumna sube y guarda, su profesor
  (sin `is_admin`) la ve pero no la puede quitar ni borrar, alguien de otra
  academia no la ve, y un `update` directo de `foto_path` no cambia nada.

### Cómo se guarda

- Se sube a `<id>/foto-<16 al azar>.jpg`, sin `upsert`: el nombre cambia con
  cada foto, así la caché del navegador nunca enseña la vieja como si fuera la
  nueva. La restricción `profiles_foto_path_check` exige esa forma.
- **Antes de subir, el navegador la rehace**: cuadrado de 320 px recortado al
  centro, JPEG de menos de 300 KB (el tope del bucket). Pesa poco en una lista
  y, de paso, **pierde los EXIF**, entre ellos el lugar donde se tomó.
- `foto_path` solo se escribe con `guardar_mi_foto(ruta, version_privacidad)`
  y `quitar_foto(persona)`: el trigger `profiles_foto_por_funcion` revierte en
  silencio un update directo, como las columnas de identidad. Por eso
  `guardar_mi_foto` vuelve a leer la fila y devuelve lo que QUEDÓ.
- `guardar_mi_foto` exige que el archivo exista en el bucket (una ruta que no
  apunta a nada pinta un círculo roto en cada pantalla) y **la versión de la
  Política de privacidad** (`interno.version_legal_valida`), que guarda con la
  hora del servidor en `foto_privacidad_version` y `foto_aceptada_en`. La
  casilla se mira antes de subir: subir ya es tratar el dato. Está en la tabla
  de «El consentimiento queda guardado» de `legal.md` a través de
  `verificar-legal.js`.
- Si guardar falla, la página borra lo que subió; al cambiarla, borra la
  anterior. La base no puede borrar archivos (Storage no lo deja desde SQL),
  por eso `quitar_foto` devuelve la ruta vieja y el borrado lo hace la página.
- **Quitar**: la persona la suya, y administración cualquiera (el botón
  «Quitar foto» de la tabla de cuentas), para una foto que no corresponde. Un
  profesor no: si ve una, avisa a administración.

### Cómo se pinta

- `FotoPerfil.urls(ids)` son dos pedidos para toda una lista (las rutas de
  `profiles` y las firmas). **Las firmas pedidas en el mismo momento salen
  juntas**: la tabla de `admin.html` pinta fila por fila y aun así es un solo
  `createSignedUrls`.
- Las firmas se guardan en `sessionStorage` hasta 5 minutos antes de vencer:
  la misma dirección de página en página deja que el navegador reuse la foto
  que ya bajó.
- La foto es **decoración** (`alt=""`, dentro de un avatar `aria-hidden`): el
  nombre va escrito al lado en todos lados. Si la dirección no carga, vuelve la
  inicial.
- **La inicial no va como texto**: va en `data-inicial` y la dibuja el CSS
  (`before:content-[attr(data-inicial)]`). Como texto, `aria-hidden` la
  callaba para el lector pero se colaba en el `textContent` de lo que la
  rodea: el aviso de la clase quedaba «BTu profe le dio la palabra a Beto
  Mora», y así se copiaba. Lo encontraron `verificar-clase-elegido.js` y
  `verificar-clase-participacion.js`.
- La burbuja de conectados va en 65 páginas y la lista solo la abre quien da
  clase: carga `foto-perfil.js` recién cuando hay una foto que pintar, y la ruta
  la trae en la misma lectura de `profiles` que ya hacía para los nombres.
- Al cambiar la foto, `FotoPerfil` avisa con el evento `foto-perfil:cambio` y
  olvida `MiPerfil`, para que lo ya pintado se ponga al día sin recargar.

### En la clase en vivo

`sesion.html` pone la foto en: la lista de conectados del profe, el elegido
(grande al lado de su nombre en el panel del profe, y chica en el aviso «Tu
profe eligió a…» de los compañeros), los tableros de respuesta de cada alumno
y el podio.

- **La lista de conectados se repinta con cada latido de presencia**, por eso
  existe `FotoPerfil.poner(caja, id, nombre)` / `avatar(id, nombre)`: recuerda
  la dirección de cada persona en la página, así repintar no pide nada y la
  foto sale en el mismo instante, sin parpadear con la inicial. Los ids que se
  piden juntos salen en una sola lectura de `profiles`.
- **El podio SIN nombres no lleva fotos**: el profe lo elige así para que cada
  uno vea solo su lugar, y una cara diría quién es igual que el nombre.
- Un compañero ve la foto porque la RLS de `profiles` ya le deja ver a sus
  compañeros de la misma academia. Un invitado sin cuenta
  (`clase-invitados.js`) no ve ningún perfil: le sale la inicial.

### En Informes

`informes.html` pone la foto al lado de cada nombre del índice «👥 Tus
alumnos», y arriba del informe de UN alumno (`#informe-persona`: foto, nombre y
grupo), tanto para quien lo mira como para el propio alumno en el suyo. Al
volver a «Todos los alumnos» esa cabecera se va (`hideAllReportPanels`).
Lo prueba `pruebaFotos` de `verificar-informes.js`.

### En los rankings

- **La tabla de posiciones de un torneo** (`torneo.html`) y **los rankings de
  puntos** (los de la clase, los del mes y los del cierre: los tres los pinta
  `pintarListaDePuntos()` de `js/clase-puntos.js`) llevan la foto al lado de
  cada nombre, con `FotoPerfil.avatar()`.
- En el torneo la foto sale para quien ya puede ver ese perfil: un jugador de
  otra academia (en Juegos se puede retar entre academias) sale con su
  inicial, sin escribir otra regla.
- **Los rankings públicos no la llevan**, a propósito: «¡Te reto!», el Salón de
  la Fama (`campeones.html`) y la TV se abren sin cuenta, y ahí no hay perfil
  detrás (en «¡Te reto!» y el Salón de la Fama solo un nombre escrito). La foto
  de un menor no se muestra a quien entra sin cuenta.
- Lo prueban `pruebaFotosEnPosiciones` de `verificar-profesor-juega.js` y la
  parte de la clase de `verificar-foto-perfil.js`.

### En el informe que llega a la casa

El correo de `informes-encargados` lleva la foto al lado del nombre del
alumno. Al principio se dejó afuera, y la forma de meterla es lo que importa:

- **Va ADJUNTA dentro del correo**, no como dirección: Resend la manda como
  `attachments` con `content_id: "foto-alumno"` y el HTML la muestra con
  `<img src="cid:foto-alumno">`. Una dirección firmada vence en una hora (el
  correo se lee días después) y una que no venza sería un enlace a la foto de un
  menor que circula fuera de la plataforma. Gmail tampoco muestra `data:`.
- En la **vista previa y la descarga** de la página (acción `vista_previa`) va
  pegada en `data:image/jpeg;base64,…`, que el navegador sí muestra.
- La lee la función con la service role (`fotoDe()`), pero **solo después** de
  que `informe_de_alumno()` contestó: en la vista previa esa llamada va con el
  JWT de quien mira, así que quien no puede ver al alumno nunca llega a la foto.
- **La foto nunca frena un informe**: si no hay, no se puede bajar o pesa de
  más, el informe sale sin ella.
- `informe-html.ts` solo acepta `cid:` o `data:image/(jpeg|webp);base64,`
  (`fotoAceptada()`); cualquier otra cosa se descarta. Lo prueba
  `verificar-informe-casa.js`, también con una dirección y con un `src` que
  intenta colar un atributo.
- El empujoncito de «invitar a practicar» no la lleva: es otro correo.
- Que la foto va en el correo a la casa lo dicen la casilla de Configuración y
  «Qué datos recogemos» de `privacidad.html`.

`verificar-foto-perfil.js` lo prueba en el navegador: sin la casilla no se
sube; lo que se sube es un JPEG de 320×320 en la carpeta propia; se guarda con
la versión vigente de la política; la vieja se borra; si la base rechaza, no
queda archivo huérfano; se ve (y si no carga, vuelve la inicial); quitar
pregunta con los avisos de la página; diez firmas a la vez son un pedido; el
avatar del panel lleva la foto; y en la clase, la lista de conectados (sin
volver a pedir al repintar), el elegido para el profe y para los compañeros, y
el podio con nombres —y sin nombres, ninguna cara—.

## Borrar una cuenta

«Eliminar» en `admin.html` llama a `admin-manage-users` (`action: "delete"`),
que borra en `auth.users`; eso cascadea a `public.profiles`, y de ahí a todo lo
que apunte al perfil. **Si una sola clave foránea a `profiles` (o a
`auth.users`) no dice qué hacer al borrar, queda en NO ACTION y la base
rechaza el borrado entero.** El panel solo muestra «Database error deleting
user»; el motivo de verdad está en el registro de Auth (`auth_logs`):
`violates foreign key constraint "practice_games_student_id_fkey"`.

Pasó el 3/10/2026 con dos cuentas: bastaba haber jugado una partida de
práctica o tener una fila de actividad. Había 23 claves así, de las tablas más
viejas. La migración `20261004000748_borrar_cuenta_sin_trabas` le dio a cada
una su regla:

| la fila… | regla | tablas |
|---|---|---|
| es DE la persona | `on delete cascade` | `practice_games`, `platform_activity_log`, `question_answers`, `class_chat_messages` (quien manda y el alumno), `tournament_registrations`, `game_rooms` |
| solo anota quién la hizo | `on delete set null` (sin `not null`) | `created_by` / `updated_by` / `actualizado_por` / `creado_por` / `revisado_por` de `tournaments`, `class_sessions`, `questions`, `saved_games`, `variant_nodes`, `practice_sessions`, `fourplayer_games`, `game_state`, `tv_settings`, `ajustes_academia`, `cobros_contacto`, `cobros_recordatorios_programados`, `solicitudes_academia` |
| es un pareo de torneo | `on delete set null` | `tournament_pairings` (`white_id`, `black_id`, `advance_id`): la partida queda y el jugador, vacío |

`tournaments.created_by` era `not null` y se le quitó: un torneo con otros
jugadores inscritos no puede desaparecer porque se borre quien lo creó.

**El segundo eslabón también cuenta.** `game_rooms` se borra en cascada con
quien jugó o la creó, y `tournament_pairings.game_room_id` apuntaba a ella sin
regla: borrar a quien jugó una partida de torneo seguía fallando, ahora con
`violates foreign key constraint "tournament_pairings_game_room_id_fkey"` (se
reprodujo el 4/10 dentro de una transacción). La migración
`20261005141012_borrar_cuenta_pareos_con_sala` la deja en `on delete set null`
(el pareo queda, sin sala) y termina revisando la cadena entera: toda tabla que
se borra en cascada desde `auth.users`, y cada clave que apunte a cualquiera de
ellas.

Se comprobó borrando las dos cuentas que fallaban dentro de una transacción
que se deshace (`raise exception` al final): se borraron sin error. La misma
migración termina mirando el catálogo y no entra si queda alguna sin regla.

**Una columna nueva que apunte a una cuenta lleva su `on delete`** en la misma
migración: `verificar-borrar-cuenta.js` lo revisa en cada migración desde esa.

## Las cuentas de árbitro

El dueño lo pidió el 8/11/2026, al decidir que la Mesa del árbitro del
Centroamericano será la que se ofrezca en las herramientas: «crear usuarios a
árbitros y poder elegir qué herramientas pueden usar, al igual que alumnos pero
que sea exclusivo de árbitros». Se le preguntaron tres cosas y eligió:

- **Quién las crea:** administración **y cada organizador**, es decir, quien
  tiene una licencia propia de alguna herramienta. El organizador solo le puede
  dar a sus árbitros **las herramientas que él mismo tiene**, y solo ve a los
  suyos.
- **Cómo entran:** con **usuario y contraseña**, sin correo. Es el mismo usuario
  de la Academia que el de los alumnos sin correo (`alumno.ajedrez-integral.com`,
  el dominio sin MX) y la misma regla de contraseña (`problemaDeContrasena()`).
- **Qué ven:** **solo sus herramientas** (`arbitro.html`, «Mis herramientas»),
  nada de la Academia.

**No se hizo una puerta nueva para cada herramienta: las herramientas de un
árbitro son licencias de siempre.** Ver «Todas las herramientas llevan
licencia» en juegos-y-torneos.md. `arbitro_herramientas_fijar()` le pone a la
cuenta licencias de `licencias_herramientas` con `otorgada_por` = quien se la
dio. Así, el candado de cada página (`js/candado-herramienta.js`), las Edge
Functions y el worker (`CODIGO_CON_LICENCIA`), que ya preguntan
`tengo_herramienta()`, atienden al árbitro sin cambiar una línea.

**Una licencia dada vale solo mientras quien la dio la tenga.**
`tengo_herramienta()` exige, para una licencia con `otorgada_por`, que
`interno.herramienta_propia(otorgada_por, herramienta)` diga que sí: que quien
la dio administre o tenga esa herramienta por una licencia **propia** (sin
`otorgada_por`) vigente.

- Si al organizador se le vence o se le anula la suya, a sus árbitros se les
  apaga en el mismo momento, sin que nadie se acuerde de hacerlo. Si la renueva,
  vuelven a tenerla.
- Es una sola vuelta: una licencia dada no sostiene a otra. Además,
  `arbitros_puedo_dar()` le dice «nada» a una cuenta de árbitro, así que un
  árbitro no crea árbitros.
- «Mis árbitros» enseña esas licencias como «sin usar por ahora» (`pausadas` de
  `arbitros_mis()`), y `mis_herramientas()` no las cuenta.
- Comprobado en la base impersonando roles (8/11, dentro de una transacción que
  se deshizo): el organizador da la que tiene y no la que no tiene; el árbitro
  abre esa y ninguna otra, no puede dar ninguna y `acceso_vigente()` le dice que
  no; otra cuenta no ve al árbitro ni le puede quitar nada; y al anular la
  licencia del organizador, al árbitro se le cerró la herramienta.

**Fuera de la Academia lo decide la base.** `profiles.role` acepta `'arbitro'`.

- `acceso_vigente()` le dice que no a esa cuenta. Con eso, las políticas
  restrictivas de la Academia (progreso, clase, exámenes) y el candado de los
  cursos en el worker la dejan afuera.
- `mi_acceso()` contesta `motivo: 'arbitro'`, y `js/acceso-vigente.js`, que va
  en todas las páginas de la Academia, hace dos cosas:
  - cambia los enlaces a `clases.html` (el «Academia» del encabezado y de las
    migas) por `arbitro.html`;
  - si la página no es la de una herramienta, la reemplaza por `arbitro.html`.
    Cuáles son las páginas de herramientas sale de la lista de la vitrina,
    `js/herramientas-arbitraje.js`, que se baja solo para estas cuentas.
- Así, al entrar (el login lleva a `clases.html`), el árbitro llega a su panel.
- No sale en ninguna lista de alumnos, porque todas filtran por
  `role = 'alumno'` o por `profile_teachers`.
- En `admin.html` figura como «Árbitro», y su rol no se cambia desde ahí: la
  ficha lleva a «Mis árbitros». `admin-manage-users` sigue aceptando solo
  `profesor` y `alumno`.

**De quién es cada árbitro: `arbitros_cuentas`.**

- Tiene RLS y ninguna política de escritura; el navegador solo la lee, y la
  política deja ver la fila al organizador, al propio árbitro y a
  administración.
- La escribe la Edge Function `arbitro-cuentas`.
- Lleva el trigger de la bitácora y está en `VIGILADAS`.
- Si se borra la cuenta del organizador, la fila queda con `organizador_id`
  nulo y la ve administración. Sus licencias dadas se borran con él
  (`on delete cascade`): ya no valdrían de todos modos.

**La Edge Function `arbitro-cuentas`** (`verify_jwt` en true) tiene dos
acciones, `crear` y `contrasena`. Todo permiso se le pregunta a la base **con el
token de quien llama**, así que pasa por la verificación en dos pasos:

- `arbitros_puedo_dar()` dice si puede crear árbitros;
- las herramientas las fija `arbitro_herramientas_fijar()` con su identidad,
  nunca con la clave de servicio, que habría dejado dar cualquier herramienta;
- `arbitros_mis()` dice si el árbitro de `contrasena` es suyo.

La clave de servicio se usa solo para lo que la base no deja hacer desde
afuera:

- crear la cuenta en Auth;
- ponerle el rol (el trigger de identidad no deja que nadie se cambie el rol);
- anotarla en `arbitros_cuentas`.

**La cuenta nace entera o no nace.** Si después de crearla falla el perfil, la
fila o las herramientas, se borra: una cuenta suelta con rol de alumno sería un
alumno más en la Academia. Además:

- Hay un tope de 200 árbitros por organizador.
- La contraseña solo se le cambia a una cuenta con rol `arbitro`.
- No hay «olvidé mi contraseña» por correo, porque no tiene buzón: se la cambia
  su organizador desde «Mis árbitros».

**`arbitro_herramientas_fijar()` deja la lista exactamente como llega**, como
las funciones `set_*`, **pero solo entre las que quien llama puede dar**:

- Lo que puso administración y el organizador no tiene no se le quita por no
  aparecer en su pantalla, y la pantalla lo dice («También tiene…»).
- «Todas las herramientas» solo la da administración.
- Al final vuelve a **leer** lo que quedó, no devuelve lo pedido.

**Las pantallas:**

- **`mis-arbitros.html`** (sesión; quien no tiene licencia propia ve el aviso):
  - el formulario lleva nombre, usuario (se propone del nombre con
    `UsuarioAlumno.base()`, la misma regla del servidor, y se enseña el que
    devolvió el servidor), contraseña con «Proponer una fácil»
    (`ContrasenaAlumno.claveFacil()`), las herramientas que puede dar por ficha
    de la vitrina (`HerramientasArbitraje.conLicenciaPropia()`) y la casilla de
    consentimiento con su enlace a `privacidad.html`;
  - al crearla, el mensaje listo para copiar o mandar por WhatsApp, porque no
    sale ningún correo;
  - cada árbitro con sus casillas y «Guardar sus herramientas», y «Cambiar su
    contraseña».
- Se llega desde la vitrina (`herramientas-arbitraje.html`, debajo de «Mis
  licencias», solo si `arbitros_puedo_dar()` trae algo) y desde las páginas de
  administración (`js/paginas-admin.js`).
- **`arbitro.html`** pinta una tarjeta por herramienta que abre
  `mis_herramientas()` (`HerramientasArbitraje.abre()`). Va sin la burbuja de
  conectados, sin el aviso de partida y sin el aviso del profe.

### Las fichas a la vista

El dueño lo pidió el 16/11/2026 con la cuenta de Brandon: «permitir que vea
las fichas pero sin poder entrar hasta tener la licencia» de Pareo Integral,
Pareo para DGT, Notara, Normas de título, Reclamos de tablas, Bases del torneo
y Mesa del árbitro.

- **No es un permiso.** Ver la ficha no abre nada: abrir lo siguen decidiendo
  `tengo_herramienta()`, el candado de cada página, las Edge Functions y el
  worker, que no miran esta lista. La ficha es lo mismo que la vitrina pública
  le enseña a cualquiera. Por eso el organizador puede poner a la vista
  **cualquier** herramienta, también una que él no tiene: justo la que el
  árbitro tendría que conseguir.
- **Dónde vive:** `arbitros_cuentas.a_la_vista` (migración
  `20261116171834`), una lista por árbitro, que hereda la política de lectura
  (el propio árbitro, su organizador, administración), la falta de política de
  escritura y la bitácora de esa tabla. La escribe
  `arbitro_fichas_a_la_vista_fijar()`: solo su organizador o administración
  (con `coalesce`), deja la lista exactamente como llega y la vuelve a leer.
- **`arbitro.html`** pinta debajo de sus herramientas «Para cuando tengas la
  licencia»: las fichas a la vista que todavía no abre (si ya la abre, sale
  arriba y no se repite), con el borde punteado, «Sin licencia todavía» escrito
  y «Cómo conseguir la licencia», que lleva a la ficha de su tema en la
  vitrina. Una tarjeta cerrada no lleva `href`, se alcanza con Tab y lleva
  `aria-disabled`.
- **Desde el 20/12/2026, las de arbitraje las ve todo árbitro** (lo pidió el
  dueño: «que salgan las herramientas de arbitraje pero con candado si no
  tienen la licencia»). `HerramientasArbitraje.siempreALaVista()` dice cuáles:
  las del tema «arbitraje». `a_la_vista` queda para las demás (JDE, JDN,
  universidades, clubes).
- **`mis-arbitros.html`**: en cada árbitro, el desplegable «Otras fichas a la
  vista, sin abrir», con las herramientas que no son de arbitraje y su propio
  botón de guardar.
- Comprobado impersonando roles en SQL (16/11, dentro de una transacción que
  se deshizo): administración las fija; el árbitro lee su lista, no abre la
  herramienta, no puede fijarse la lista ni escribir la tabla directo; otro
  profesor no la fija ni ve la fila; sin sesión, rechaza.
  `verificar-arbitros-cuentas.js` prueba las promesas de la migración y las dos
  pantallas.

**Lo que falta** (el punto 1 de lo conversado con el dueño): que lo de la Mesa
del árbitro del Centroamericano (`centroamericano_*`) tenga dueño por evento.
Hoy cualquiera con la licencia `mesa-arbitro` ve todo lo del Centroamericano,
así que **dar `mesa-arbitro` a un árbitro le abre `centroamericano-mesas.html`
entero**. Hasta que eso tenga dueño, no conviene repartir esa licencia.

Lo prueba `verificar-arbitros-cuentas.js`:

- las promesas, leídas en la migración, la función y los scripts;
- las dos páginas con un Supabase de mentira: solo las herramientas que tiene,
  lo que se manda al crear y al guardar, el nombre ajeno literal, el panel con
  sus tarjetas, y el árbitro que va a su panel desde una página de la Academia
  y se queda en la de una herramienta.

Rompiendo a propósito que lo lleve a su panel o que se ofrezcan todas las
herramientas, salta.

## La sala de seminario de arbitraje

El dueño lo pidió el 16/11/2026, para «ajedrez-integral.com/arbitro»: además
de estudiar y entrenar (eso ya es el Aula de Arbitraje, una herramienta con
licencia que el organizador le marca a cada árbitro en «Mis árbitros»), «un
espacio para sesión de seminario y poder correr todo ese contenido, que esté
cerrada solo para cuando el instructor la abra y decida quién entra». Se le
preguntaron cuatro cosas y eligió:

- **Estudiar y entrenar:** como una herramienta más (el Aula de Arbitraje, que
  ya existía), no algo que vea toda cuenta de árbitro.
- **Instructor:** administración **y** cada organizador (quien puede dar
  herramientas: `arbitros_puedo_dar()` no vacío). El organizador solo deja
  entrar a **sus** árbitros (`arbitros_cuentas.organizador_id`); la sala de
  administración la puede pedir cualquier cuenta de árbitro.
- **Entrada:** **solo sala de espera**. Con la sala abierta, el árbitro pide
  entrar y el instructor lo deja entrar o lo rechaza, uno por uno («Dejar
  entrar a todos los que esperan» es un atajo para lo mismo). Sin sala
  abierta no hay nada que pedir. Quien fue rechazado o sacado puede volver a
  pedir: vuelve a la sala de espera y el instructor decide otra vez.
- **Contenido:** las diapositivas del seminario AF (tres días, cinco temas por
  día, `js/arbitro-seminario/contenido.js`), preguntas con tiempo (quién
  contestó qué) y el examen de práctica de 25 preguntas con su nota sobre 100
  (se aprueba con 80).
- **Cómo se ven (18/11/2026):** el dueño pidió que las diapositivas se vieran
  como las del seminario de asesores (Formación Ajedrez). Se dibujan en HTML
  con el mismo diseño de `herramientas/formacion-laminas.js`: 16:9, franja azul
  #1d5c99 con la sección y el título, tarjetas blancas con ícono y la portada
  azul mientras el instructor no proyecta nada. Todo se mide en `cqw`, así que
  la lámina escala entera; si un texto no cabe, `ajustar()` baja la letra
  (hasta el 70 %). En una pantalla de menos de 600 px la lámina deja el 16:9 y
  se apila con letra legible. Las preguntas usan la misma franja.
- **El instructor de la sala de administración (18/11/2026):** el dueño pidió
  que se viera como «IA Oscar Angulo Cubero», con el avatar del profe Oscar,
  y que el avatar fuera cambiando. `seminario_salas_para_mi` devuelve ese
  nombre cuando quien abrió la sala es administración
  (migración `…_seminario_instructor_ia.sql`); las salas de un organizador
  siguen con el nombre de su perfil. La página, al ver ese nombre, pone el
  avatar (`js/avatar-profe-oscar.js`, siempre los dibujos del profe Oscar) en
  la tarjeta de la sala, en la cabecera y en la portada, y cambia de pose cada
  6 s con un fundido; con «reducir movimiento» elige una al azar y no cambia.

**Todo pasa en `arbitro.html`**, en la sección «Sala de seminario»
(`js/arbitro-seminario.js`, `css/arbitro-seminario.css`): el árbitro la ve
siempre; la cuenta que no es de árbitro, solo si puede instruir. No es una
página nueva de la Academia porque la cuenta de árbitro no entra a la
Academia (`acceso_vigente()` le dice que no) y su panel es este.

**Quién ve qué lo decide la base** (migración `…_seminario_arbitraje.sql`):

- Cuatro tablas (`seminario_salas`, `seminario_participantes`,
  `seminario_respuestas`, `seminario_examenes`) **sin política de
  escritura**: las escriben las funciones `seminario_*`, que validan.
  `seminario_participantes` es la que da el permiso (quién está admitido):
  lleva el trigger de la bitácora y está en `VIGILADAS`.
- Un árbitro lee la sala **solo admitido** (`interno.seminario_admitido_en()`,
  el conjunto una vez); en la sala de espera no la ve. Ve solo **sus**
  respuestas y su nota; el instructor, las de su sala. Los nombres los da
  `seminario_participantes_de()` / `seminario_respuestas_de()` /
  `seminario_examenes_de()`, solo al instructor o a administración.
- **La opción buena no viaja con la pregunta.** `seminario_preguntar()` no la
  recibe y deja `correcta` nula; la pone `seminario_revelar()`, que además
  cierra la pregunta: desde ahí `seminario_responder()` rechaza. La página
  del instructor baraja las opciones al lanzar y recuerda, en
  `sessionStorage` (`seminario_pregunta_<sala>`), cuál quedó como buena. Si
  la pregunta se lanzó desde otra pestaña, lo dice y pide volver a lanzarla.
- **El examen se corrige en la página** (el banco del curso ya está en el
  navegador) y `seminario_entregar_examen()` guarda aciertos, total y la nota
  **una sola vez por sala** (índice primario y `do nothing`). Es una nota de
  práctica para el instructor, no un acta: quien sabe usar la consola podría
  mandar otro número. Si algún día cuenta para algo, las respuestas y la
  corrección van a la base.
- Una sala por instructor (índice único parcial); `seminario_abrir()`
  devuelve la que ya tiene abierta. Una sala sin movimiento del instructor por
  3 horas se cierra sola (`interno.cerrar_seminarios_inactivos()`, pg_cron
  cada 15 min), como la clase en vivo.
- Realtime: `seminario_salas` (lo que se proyecta), `seminario_participantes`
  (la sala de espera y la admisión) y `seminario_respuestas` (el conteo),
  cada una con `verificacion_en_dos_pasos` restrictiva y escuchadas siempre
  con filtro (`id=eq.`, `sala_id=eq.`, `arbitro_id=eq.`). Las salas que se
  abren se buscan cada 20 s mientras la página está a la vista: no hay una
  columna por la que filtrar «salas nuevas para mí».
- Comprobado en la base impersonando roles (16/11, dentro de una transacción
  que se deshizo): el organizador abre y reabre la misma; un árbitro de otro
  organizador no ve la sala ni puede pedir, admitir ni ver participantes; el
  árbitro en espera no lee la sala ni contesta; admitido ve la diapositiva sin
  la buena, contesta y cambia, no puede mandar una opción que no existe ni
  contestar después de revelar; entrega el examen una vez (80,00 con 20/25);
  sacado deja de ver la sala y puede volver a pedir; la sala de
  administración la pide un árbitro de administración; cerrada no se lista; y
  la inactiva se cierra sola.

Lo prueba `verificar-seminario-arbitraje.js`: las promesas de la migración,
que cada posición del contenido sea legal (chess.js) y cada pregunta tenga su
buena, y `arbitro.html` con un Supabase de mentira como árbitro (sin sala,
pedir entrar, la diapositiva con su tablero, contestar, el examen con su nota
exacta) y como instructor (abrir, dejar entrar con el nombre literal,
proyectar, lanzar sin la buena y revelar la buena ya barajada). Rompiendo a
propósito lo que recuerda como buena al barajar, salta.

### El congresillo del Metropolitano

El dueño lo pidió el 20/12/2026: adaptar al XLVII Metropolitano (26 al 30 de
diciembre) la presentación de la reunión arbitral del Centroamericano, para
proyectarla en la sala de seminario, y agregarle el uso de la Mesa del árbitro
con capturas, cómo se suben las planillas y los avisos que le pueden llegar al
árbitro (del principal, de Transmisión, de Fair Play).

- **Es un módulo más del contenido, en su propio archivo**
  (`js/arbitro-seminario/metropolitano.js`): se carga después de
  `contenido.js`, se pone **primero** en la lista «Tema» y no toca ni los tres
  días del seminario AF ni el banco del examen. Seis temas: las bases, el
  equipo, la Mesa del árbitro, las planillas, los avisos y los casos de
  estudio, cada uno con preguntas para lanzar. Pasado el torneo se quita con
  borrar su `<script>`.
- **Láminas con imagen.** `diapositiva()` acepta `imagen` (`archivo`, `ancho`,
  `alto`, `texto`): va al lado del texto, o encima si es apaisada (más de 2,2
  veces más ancha que alta). Las medidas van escritas porque `ajustar()` mide
  la lámina antes de que la imagen cargue; `texto` es el `alt`.
- **Las capturas son de la Mesa de verdad**, no dibujos:
  `herramientas/congresillo-capturas.js` la abre con el doble, con jugadores
  inventados y la vista **«Tres toques»** (la pidió el dueño para el equipo), y
  escribe los WebP de `img/congresillo-metropolitano/` y sus medidas en el
  módulo. La cámara de las planillas es la real, con dos hojas dibujadas como
  video; las alertas del tablero salen del ensayo de la propia página. Si la
  Mesa cambia, se vuelve a correr.
- **Las salas y los baños** van con las fotos que mandó el dueño el 20/12
  (`sala-ab`, `sala-u14`, `banos`), sin personas y achicadas a 1200 px. No
  las escribe el script de capturas: si se vuelve a correr, sus medidas se
  conservan.
- **El tema de Fair Play** (`cm-fair-play`, el 21/12) es la presentación del
  equipo de Juego Limpio **tal cual**: sus 8 diapositivas como imágenes
  (`fp-presentacion-1` a `-8`, sacadas del PDF), con sus fotos y los nombres
  de quienes la hicieron, porque así lo pidió el dueño. Una lámina con
  `imagen` y sin texto la muestra a lo ancho (`sem-l-sola`); el `alt` lleva
  todo el texto de la diapositiva. Las preguntas sí son propias.
- **El archivo es público**: no lleva quién cuida qué sector ni quiénes son
  los responsables de Juego Limpio (salvo la portada de su propia presentación) («se confirman en esta reunión»).
- **El ritmo de los relojes en la Mesa:** el paso «Los relojes» decía «90
  minutos» en todo torneo clásico (el ritmo del Centroamericano). Desde el
  20/12 lo toma de `js/metropolitano-reglas.js` por el número de chess-results
  del torneo (A 90 + 30, B 60 + 30, U14 30 + 30), y es también el ritmo por
  defecto de «Consultar»; en otro evento de Ajedrez Integral pide el de sus
  bases sin dar un número. Lo prueba `verificar-centroamericano-mesas-pagina.js`.
- Vestimenta, hora de llegada y el «20 minutos antes» vienen de la reunión del
  Centroamericano; las bases del Metropolitano no los dicen.

`verificar-seminario-arbitraje.js` comprueba que los ritmos y horarios sean
los de `js/metropolitano-reglas.js`, que cada captura exista con su texto y sus
medidas, y pasa todas las láminas en el navegador, en computadora y en celular,
mirando que nada se salga. Con `SEMINARIO_FOTOS=carpeta` guarda cada una.

### La sala como una clase (20/12/2026)

El dueño pidió que la sala funcionara «como una clase normal de alumnos»,
igual que la clase en vivo de la Academia pero solo de arbitraje: la pregunta
**encima** de la diapositiva, que el profesor eligiera si la respuesta se puede
cambiar («lo ideal es que no puedan»), la presentación **sin distracciones**,
**levantar la mano**, lanzar los **casos y prácticas** del Aula para que los
resuelvan, un examen **con imágenes** y un botón para **volver a la portada**.
Migración `…_seminario_como_clase.sql`, compatible con la página anterior:

- **La pregunta va encima de la lámina.** La diapositiva y la pregunta ocupan
  la misma celda de una rejilla (`.sem-escenario`): la pregunta tapa la lámina
  y crece lo que haga falta, y lo tapado queda `inert` (ni el tabulador ni el
  lector de pantalla llegan a lo que no se ve). «Ver la diapositiva» la recoge
  y la vuelve a abrir sin perder lo escrito. El instructor ve el conteo en el
  mismo lugar.
- **Cambiar la respuesta lo decide el instructor, y por defecto no se puede**
  (`seminario_salas.puede_cambiar default false`, una casilla apagada en la
  consola). La regla la hace cumplir la base: `interno.seminario_guardar_respuesta()`
  solo actualiza `where s.puede_cambiar`; si no, dice «Ya contestaste». Por eso,
  con la respuesta fija, elegir solo marca y hay que tocar «Enviar mi
  respuesta» (con un aviso); al acabarse el tiempo se manda lo marcado.
- **Sin distracciones** (`sin_distracciones default true`, una casilla del
  instructor, `seminario_enfoque()`): la sala ocupa toda la ventana del
  estudiante (`#seminario-caja.sem-enfoque`, `position: fixed`, z-index 70,
  debajo de los avisos que van en 80) y lo demás de la página queda `inert`.
  No es la pantalla completa del navegador: esa solo la puede pedir la
  persona, y para eso está su botón.
- **La mano** es una tabla aparte, `seminario_manos` (una fila por persona y
  sala, con `levantada_en` y `palabra_en`), sin política de escritura, con
  `verificacion_en_dos_pasos` y en Realtime: el estudiante la levanta o la baja
  con `seminario_mano()` (solo admitido) y el instructor da la palabra, la
  quita o baja la mano con `seminario_palabra()`. Las manos salen en el orden
  en que se levantaron. Sacar a alguien borra su mano. El estudiante puede
  **salir de la clase** (`seminario_salir()`, estado `'salio'`) y volver a
  pedir entrar.
- **Los casos y prácticas del Aula** (`js/arbitro-seminario/ejercicios.js`):
  los casos de sala, la repetición de la posición, el ajuste de reloj, los
  desempates, las normas, los casos reales y las preguntas de práctica (unos
  mil), bajados recién al abrir el panel. Un caso de cálculo se contesta con
  **campos** (`seminario_responder_caso()`, guarda `datos jsonb`; la respuesta
  es una opción **o** unos datos, `num_nonnulls(opcion, datos) = 1`), y se
  corrige en la página con la misma `corregir()` para el estudiante y para el
  instructor. Igual que con la opción buena, **la solución no viaja con la
  pregunta**: `seminario_lanzar()` rechaza una pregunta que traiga `correcta`,
  `solucion` o `buena`, y la solución la pone `seminario_resolver()` al
  mostrar la respuesta. El instructor elige el tiempo (el sugerido de cada uno,
  o de 30 s a 30 min).
- **El examen va de a una pregunta, con su dibujo**
  (`js/arbitro-seminario/ilustraciones.js`: SVG propios de reloj, planilla,
  cruces, medalla…, o un tablero comprobado con chess.js), una barra de avance,
  un mapa de números, la portada con el avatar y el repaso con los dibujos. Lo
  contestado se guarda en `sessionStorage`, así que recargar no borra el
  examen ni devuelve el tiempo.
- **«🏠 Portada»** proyecta la portada (`seminario_mostrar(null, 0)`), y
  «Anterior» desde la primera diapositiva también vuelve a ella.

Lo prueba `verificar-seminario-arbitraje.js` (la pregunta encima y lo tapado
inerte, elegir sin mandar y enviar, cambiar cuando se permite, un caso con
campos, sin distracciones, la mano, salir, el examen de a una con sus dibujos,
la portada, el enfoque y lanzar un caso del Aula sin la solución) y
`verificar-seminario-ejercicios.js` (los mil ejercicios: ninguno lleva la
respuesta en la pregunta, contestar la solución sale bien, los diagramas y las
imágenes del examen son legales). Rompiendo a propósito la regla de no
cambiar (que elegir mande siempre), salta.

## Los seminarios de arbitraje

El dueño lo pidió el 23/11/2026, después de cursar un seminario de árbitros
FIDE en el aula virtual de otra escuela: una plataforma propia para dar **sus**
seminarios de arbitraje a gente de afuera, con un espacio de prácticas. Se
decidió con él:

- **Participantes de afuera** que se inscriben y reciben acceso. No hay
  pasarela de pago, por decisión suya: se paga por SINPE y se verifica a mano,
  como la inscripción del Metropolitano.
- **Prácticas:** casos de reglamento que se corrigen solos, cálculos de
  Elo, desempates y normas con números al azar, parear un suizo a mano
  (`PareoMotor.comprobar`) y retos de reloj (`RelojPractica`).
- **Contenido:** la base del curso Árbitro Nacional, más las presentaciones
  propias del docente en PDF.
- **Cuatro etapas, cada una con su PR:** 1, la base (esta); 2, la inscripción;
  3, las prácticas; 4, el examen final (sobre los exámenes de seguimiento).

**No es la sala de seminario de `arbitro.html`** (la sección de arriba): aquella
es una sala en vivo que abre un instructor y a la que se entra por sala de
espera. Esto es un seminario con fechas, programa, clases y participantes con
acceso. Por eso los nombres: `seminarios`, `seminario_clases` y
`seminario_inscritos` (`seminario_participantes` ya era de la sala), y las
funciones empiezan con `seminarios_`, en plural. Lo que se pidió como «tabla
`seminario_participantes`» es `seminario_inscritos`.

**El diseño es de Ajedrez Integral:** no se copió ningún texto, diapositiva ni
diseño de la otra escuela.

### El examen del seminario, pregunta por pregunta (20/12/2026)

- **El instructor ve las notas por pregunta.** La entrega
  (`seminario_entregar_examen`) manda también `p_detalle`, una fila por
  pregunta `{i, t, ok, r}`: el índice en el banco, el enunciado, si acertó y la
  opción elegida **del banco, sin barajar**. Va en
  `seminario_examenes.detalle` (migración `seminario_examen_por_pregunta`). En
  la consola salen dos `details`: «Notas por pregunta» (la más fallada arriba,
  con la buena, cuántos acertaron y quién la falló) y «Cada árbitro, pregunta
  por pregunta».
- **El detalle tiene que cuadrar**: tantas filas como preguntas y tantos `ok`
  como aciertos, o la base lo rechaza. Sigue siendo práctica corregida en la
  página (el banco está en `contenido.js`), no un acta.
- **Se empareja por el enunciado, no por el índice**: si el banco cambia de
  orden, un índice viejo colgaría la respuesta en otra pregunta. El índice
  solo se usa si la fila no trae texto.
- `p_detalle` tiene valor por defecto y se borró la versión de tres
  argumentos (dos versiones serían ambiguas para PostgREST): una página vieja
  abierta sigue entregando, sin detalle. Las entregas de antes del 20/12 no lo
  tienen y la consola lo dice.
- **Con el examen cerrado, el árbitro no ve nada del examen**: ni la portada,
  ni el examen a medias, ni su nota (lo pidió el instructor: cerrar el examen
  es quitarlo de la pantalla). Lo contestado a medias sigue en la pestaña por
  si se vuelve a abrir. Lo revisa `verificar-seminario-arbitraje.js`.

### El acceso es una fila de `seminario_inscritos`, no una licencia

Se pensó en usar `licencias_herramientas`, como las herramientas de un
árbitro, y se descartó:

- Una licencia es de una **herramienta del catálogo** (`js/herramientas-arbitraje.js`),
  con un id fijo. Un seminario es un evento: hay uno nuevo cada vez, con sus
  fechas, y no va en la vitrina.
- Una licencia dada (`otorgada_por`) vale **solo mientras quien la dio tenga la
  suya** (`interno.herramienta_propia`). Un seminario no depende de la licencia
  de nadie.
- El candado de las herramientas (página, Edge Functions, worker) pregunta
  `tengo_herramienta(id)`: meter ahí los seminarios mezclaba dos cosas que no
  tienen nada que ver.

`seminario_inscritos` (seminario, persona, `hasta`, nota, quién lo dio) es lo
que da el permiso:

- Sin política de escritura: la escriben `seminarios_acceso_dar()` (si ya
  estaba, le cambia la fecha de corte; vuelve a **leer** la fila) y
  `seminarios_acceso_quitar()`, solo administración, con `coalesce`.
- Lleva el trigger de la bitácora (la columna es `persona_id`, que
  `interno.auditar()` ya reconoce como «sobre quién») y está en `VIGILADAS`.
- `hasta` nulo es sin fecha de corte; el día cuenta en hora de Costa Rica.

### Quién ve qué (migración `seminarios_base`)

- **`interno.seminarios_mios()`**: los seminarios donde quien llama tiene el
  acceso vigente y que **no están en borrador**. Es el conjunto, una vez, y lo
  usan las políticas de las tablas y del bucket.
- `seminarios` y `seminario_clases`: los lee administración o quien está en el
  seminario; los escribe **solo administración**, directamente (políticas con
  `soy_admin()`), porque no reparten ningún permiso.
- `seminario_inscritos`: cada quien su fila (para saber hasta cuándo);
  administración, todas. Los nombres de los participantes los da
  `seminarios_inscritos_de()`, solo a administración.
- **Estados:** borrador (solo administración), publicado (lo ven los
  participantes), terminado (sigue visible, con las grabaciones).
- **Todo lo que es de profesores vale para administración**: acá no hay nada
  de profesores; el seminario lo arma administración y lo da quien el dueño
  ponga como docente (un texto en cada clase, no una cuenta).

### La cuenta del participante es una cuenta de árbitro

La gente de afuera entra con la **cuenta de árbitro** de siempre (rol
`arbitro`, usuario y contraseña, sin correo, nada de la Academia: ver «Las
cuentas de árbitro»). Lo que cambió para eso:

- **`arbitro-cuentas`, acción `crear`, acepta `seminario` (y `hasta`).** Con
  seminario, la cuenta puede nacer **sin herramientas**; el acceso lo da
  `seminarios_acceso_dar()` **con el token de quien llama**, así que solo
  administración puede, y si la base dice que no, la cuenta se borra (nace
  entera o no nace). Sin seminario, sigue exigiendo al menos una herramienta.
- **`js/acceso-vigente.js`** lleva la lista `FUERA_DE_LA_ACADEMIA`
  (`seminario.html`): páginas que exigen sesión pero cuyo acceso decide su
  propia tabla. Ahí no se tapa nada por el acceso de la Academia y la cuenta de
  árbitro se queda (antes la mandaba a `arbitro.html`). Sigue cambiando sus
  enlaces de «Academia» por su panel.
- **`arbitro.html`** pinta «Mis seminarios» (los suyos vigentes y publicados,
  cruzados con su propia fila de `seminario_inscritos`), y no dice «Todavía no
  tienes herramientas» a quien solo tiene un seminario.
- Un alumno o un profesor de la Academia también puede estar en un seminario:
  `seminario_inscritos` apunta a cualquier cuenta.

### Las diapositivas

**Las propias del docente:** cada clase puede llevar un PDF partido en una
imagen por página.

- El partido es **una sola copia**, `js/pdf-diapositivas.js`
  (`PdfDiapositivas.partir`): pdf.js a 1600 px, WebP (o JPG), con el texto de
  cada página. Se sacó de `js/clase-presentacion.js`, que ahora lo usa también
  (ver «La presentación de la clase» en clase-en-vivo.md).
- Van al bucket privado **`seminarios`**, en
  `<seminario>/<clase>/<versión>/<n>.webp`. Volver a subir el PDF cambia la
  versión (`pdf_carpeta`) y después borra la anterior: un participante que
  tenía la página abierta no ve una mezcla de las dos.
- La política deja ver **todas** las del seminario a quien está en él (la
  carpeta de primer nivel tiene que estar en `seminarios_mios()`), no solo la
  que se proyecta como en la clase en vivo: acá no hay nada que adelantar. Sube
  y borra solo administración.
- La página las firma por una hora (`createSignedUrls`) y pone cada imagen
  recién al mostrarla.

**Sin PDF propio, las del curso:** la clase guarda el tema del curso Árbitro
Nacional del que parte (`leccion`: el nombre del `.pptx` de
`cursos/recursos/arbitro-nacional/` sin la extensión). La lista sale de
`js/seminario-temas.js`, que **arma** `herramientas/seminario-temas.js` desde
`herramientas/cursos/arbitro-nacional.json` (que no se publica) y no se edita a
mano. El `.pptx` lo pinta `VistaPrevia.pintarPptx` (js/vista-previa.js), lámina
por lámina.

- El `.pptx` está detrás del candado del worker, que pregunta
  `puede_bajar('arbitro-nacional', true)`. Una cuenta de árbitro no tiene el
  acceso a la Academia, así que **`puede_bajar()` suma
  `interno.seminario_material_mio()`**: sí al material de un curso que usa
  alguna clase de un seminario donde la persona está. Solo ese curso, y solo
  mientras su acceso al seminario esté vigente.

**El visor** (`js/seminario-visor.js`): un `<dialog>` con una diapositiva a la
vez, «Anterior» / «Siguiente», «Ir a la diapositiva», pantalla completa y el
aviso «Diapositiva n de N» para el lector de pantalla. Flechas, Inicio y Fin;
Esc cierra y el foco vuelve al botón que lo abrió. En las del PDF, el texto de
cada página va debajo, desplegable.

### Las páginas

**`seminario.html#<id>`** (sesión; `js/seminario.js`): el encabezado con
título, fechas, docentes (los de las clases) y zona horaria; la tarjeta del
Zoom; el aviso de asistencia; el programa por día en una tabla y las clases
como tarjetas con sus diapositivas, su grabación y sus enlaces (solo los
`https`); y «Prácticas» y «Examen final» apagados, con «Pendiente» (sin `href`,
alcanzables con Tab). Sin `#id`, lista los seminarios que la cuenta puede ver
(si es uno solo, lo abre). Va sin burbuja, sin aviso de partida y sin aviso del
profe, como `arbitro.html`.

- **Las horas:** cada clase se escribe en la **zona del seminario**
  (`zona_horaria`, porque un seminario puede ser para otro país). La página
  busca el momento que marca esa hora en esa zona y lo muestra también en hora
  de Costa Rica (una segunda columna; si la zona es la de Costa Rica, una
  sola). Con eso no importa la zona de la computadora de quien mira.

**`seminarios-admin.html`** (`js/seminarios-admin.js`, en `js/paginas-admin.js`,
sección Herramientas): crear y editar el seminario, sus clases (con el
selector de temas del curso), subir o quitar el PDF de cada clase, pegar la
grabación y los enlaces («Título | https://…», uno por línea), y quién entra:
buscar una cuenta que ya existe y darle acceso, o crearle una cuenta de
árbitro con el seminario ya puesto, con el mensaje listo para copiar o mandar
por WhatsApp (no sale ningún correo). Borrar una clase o el seminario borra
también sus diapositivas.

### Lo que queda listo para las etapas 2 y 3

- **Etapa 2, la inscripción con comprobante SINPE:** la pantalla pública del
  formulario y su tabla de solicitudes son lo nuevo. Al verificar el pago,
  administración crea la cuenta con `arbitro-cuentas` (`crear` con `seminario`
  y `hasta`, sin herramientas) o, si la persona ya tiene cuenta, llama a
  `seminarios_acceso_dar(seminario, persona, hasta, nota)`; la nota sirve para
  anotar el comprobante. Un seminario publicado ya es lo que se le enseña.
- **Etapa 3, las prácticas:** el lugar está en `seminario.html`
  (`#practicas-tarjeta`, hoy apagada). Quién puede practicar es la misma
  pregunta, `interno.seminarios_mios()`; los intentos irán en una tabla propia
  con `seminario_id` y `persona_id`, con su política armada sobre ese conjunto.
- **Etapa 4, el examen final:** `#examen-tarjeta`, sobre `js/examen-banco.js`
  y `responder_examen` / `cerrar_examen`, con el banco de `js/arbitraje-items.js`.

`verificar-seminarios.js` lee las promesas de la migración (sin escritura en
`seminario_inscritos`, funciones con `coalesce` y su `revoke`, el bucket por
seminario, `puede_bajar()`, la bitácora), que `js/seminario-temas.js` esté al
día con su generador, y abre las dos páginas con un Supabase de mentira que
filtra: el participante (las horas en Costa Rica desde una computadora en
Tokio, el nombre raro literal, el enlace que no es https fuera, el visor con
el teclado, el `.pptx` del curso de verdad, que `acceso-vigente.js` no lo saque),
el que no tiene acceso, «Mis seminarios» en `arbitro.html` y la pantalla de
administración. Rompiendo a propósito la política del bucket, el regreso de
`acceso-vigente.js` o el `textContent` del título, salta.

## El regreso al panel de arbitraje

El dueño lo pidió el 20/12/2026 con la cuenta de un árbitro: al entrar a
«Árbitros de Costa Rica» o al «Aula de Arbitraje» no había cómo devolverse. En
la primera, la miga ya llevaba al panel, pero no se notaba; el Aula es una
página pública con candado y no tiene migas: su «Academia» mandaba a otra parte.

`js/volver-arbitraje.js` pone debajo del encabezado «← Volver al panel de
arbitraje». Lo piden `js/acceso-vigente.js` (páginas de la Academia),
`js/candado-herramienta.js` (las públicas con candado, con licencia o sin
ella) y la vitrina, adonde lleva «Cómo conseguir la licencia».

- **La cuenta de árbitro lo ve siempre**; queda en `localStorage` con el id de
  la cuenta, para que en un aparato compartido no le salga a otra persona.
- **Quien instruye, solo si entró por el panel** en esa pestaña
  (`sessionStorage`), hasta que pasa por `clases.html`.
- No sale en un enlace público (`liberar()`), dentro de un marco, al imprimir,
  en la clase ni en un examen, ni en las páginas de los celulares del
  Metropolitano.

Lo prueba `verificar-arbitros-cuentas.js`.

## El panel de arbitraje

El dueño lo pidió el 23/11/2026, con una captura del encabezado del sitio: «que el acceso para el instructor y los árbitros lo puedan hacer desde la Academia, que al iniciar sesión les abra todo lo relacionado a arbitraje», con una presentación elegante, de movimientos suaves y finos. Se le preguntó y eligió:

- **Instructor:** administración **y** cada organizador, es decir, quien puede dar herramientas (`arbitros_puedo_dar()` no vacío), como en la sala de seminario en vivo.
- **Al entrar:** directo al panel de arbitraje, también el instructor. Desde ahí, «Ir a la Academia» lo lleva a su panel de siempre, y ahí «⚖️ Ir a arbitraje», arriba junto a «Cerrar sesión», lo devuelve.

**Cómo llega cada uno.** El «Academia» del encabezado público lleva a `clases.html`, y la guardia de sesión manda al login con `next=clases.html`. `js/login.js` (`panelDeEntrada()`), justo antes de salir, hace dos preguntas a la base: el rol y `arbitros_puedo_dar()`. Si es una cuenta de árbitro o alguien que instruye, cambia el destino por `arbitro.html`.

- Solo cuando el destino es el panel de la Academia. Si venía de otra página (una herramienta, un seminario), vuelve a esa.
- Si la pregunta falla, va a la Academia como siempre.
- No es un permiso: el panel de la Academia sigue abierto para quien instruye, y una cuenta de árbitro igual termina en su panel por `js/acceso-vigente.js`.
- Quien ya tenía la sesión abierta y aprieta «Academia» llega a la Academia: el cambio es al iniciar sesión.
- **La vuelta** (20/12/2026): de la Academia no había cómo regresar al panel de arbitraje sin cerrar la sesión. `ofrecerArbitraje()` (`js/clases.js`) destapa «Ir a arbitraje» con la misma pregunta del login; a administración le sale sin preguntar, y con «Ver como» no sale. Quien administra la tiene además como tarjeta en «Herramientas» (`js/paginas-admin.js`), así que el buscador la encuentra.

**`arbitro.html` es el panel de las dos cuentas** (el nombre del archivo se quedó; en las migas se llama «Panel de arbitraje»):

- **Encabezado:** el saludo, el rol («Árbitro», «Instructor» o «Administración»), «Ir a la Academia» (no para la cuenta de árbitro) y «Cerrar sesión».
- **La barra de secciones,** fija debajo del encabezado, con una píldora por cada sección que se ve. La sección que se está leyendo queda marcada (`aria-current`, con IntersectionObserver).
- **Las secciones, en este orden:**
  - **Seminarios:** los suyos; administración ve todos, también los borradores, con «Administrar los seminarios».
  - **Gestión:** solo quien instruye. «Mis árbitros», la vitrina y la Academia para todos; «Seminarios de arbitraje» y «Licencias» solo para administración, porque esas páginas no dejarían entrar a un organizador.
  - **Sala en vivo:** la sala de seminario, que decide sola si mostrarse.
  - **Herramientas:** al final, porque administración tiene más de veinte.

**El movimiento** (`css/panel-arbitraje.css`), fino y nunca obligatorio:

- Las tarjetas suben 10 px con un fundido al entrar en pantalla, una detrás de otra (60 ms entre una y otra). Al pasar el puntero o el foco, se elevan 3 px con una sombra más honda.
- El contenido solo se esconde para animarlo si el programa puso `pa-mueve` en `<html>`. Sin el programa, todo está a la vista.
- Con «reducir movimiento» o con el Modo Adaptado no se anima nada. Tampoco hay desplazamiento suave: `styles.css` lo pone en todo el sitio, y acá se apaga.
- Los colores son los del tema (`--c-brand-*`, `--c-accent-*`), los mismos pares ya medidos del sitio: siguen al tema elegido y al modo oscuro.

`verificar-panel-arbitraje.js` comprueba:

- los tres roles: lo que ve cada uno, lo que no se le ofrece a un organizador, la barra y su marca, que nada quede transparente y que con «reducir movimiento» nada se esconda ni se anime;
- el login: administración, un organizador y una cuenta de árbitro van al panel de arbitraje; un profesor sin licencias, a la Academia; y quien venía de otra página vuelve a esa.

Rompiendo a propósito la redirección del login o la condición del movimiento, salta.

### La pizarra del seminario (20/12/2026)

- **El instructor raya la diapositiva** desde su consola («✏️ Pizarra»:
  colores, fino o grueso, resaltador, «Deshacer» y «Borrar todo») con el
  dedo, el lápiz o el ratón, y **los árbitros lo ven en su lámina**.
  `js/arbitro-seminario/pizarra.js`.
- **Los trazos van en la fila de la sala** (`seminario_salas.pizarra`,
  migración `seminario_pizarra`) y llegan por el mismo Realtime de
  `seminario_salas` que ya escucha cada árbitro, con su RLS y sus dos pasos.
  No se usó un canal de broadcast: abierto, cualquier árbitro podría dibujar
  en la pantalla de los demás. Solo escribe `seminario_pizarra`, que exige ser
  el instructor de la sala abierta, con tope de 400 trazos y 200 kB.
- **Los trazos se quedan en su diapositiva**: la pizarra guarda `tema` y `d`,
  y la página la pinta solo si son los de la lámina que se ve. Al volver a esa
  diapositiva, lo dibujado reaparece; al dibujar en otra, la reemplaza.
- Los puntos van de 0 a 1000 sobre la lámina y el grosor se escala con su
  ancho: el trazo cae en el mismo lugar en el proyector y en el celular (en un
  celular angosto la lámina deja de ser 16:9 y el trazo puede correrse un
  poco). Solo se pintan los colores de la lista; otro llega en rojo.
- La capa es `aria-hidden` y no atrapa el puntero salvo con la pizarra
  prendida; quien usa lector oye «El instructor dibujó N trazos sobre esta
  diapositiva». Lo revisa `verificar-seminario-arbitraje.js`.
- **Un árbitro también puede usar la pizarra, con permiso** (migración
  `seminario_pizarra_permiso`). El instructor se la da a UNA persona a la vez
  con «✏️ Dar la pizarra», junto a su nombre en «En la sala», y se la quita
  cuando quiere (`seminario_salas.pizarra_de`, que escribe solo
  `seminario_pizarra_permiso`). Ese árbitro agrega sus trazos de a uno
  (`seminario_pizarra_trazo`, con la fila bloqueada) y deshace solo los
  suyos: no reemplaza la lista, así no borra lo de otros ni se pisan los dos
  que dibujan. Su trazo cae en la diapositiva que se proyecta, la de la sala,
  y lleva su autor. Sin «Borrar todo»: eso es del instructor. El instructor
  escucha la sala y ve llegar los trazos del árbitro.
- **En el celular, la lámina con dibujos se ve como en el proyector.** Bajo
  600 px de ancho la lámina se apila (otra forma) y un trazo caería en otro
  lado. Mientras haya trazos o se esté dibujando, `pizarra.js` la arma con 960
  px de ancho (la regla `@container` no la apila) y la achica con `zoom`
  hasta caber, con un aviso para girar el celular o poner la pantalla
  completa. Sin trazos se apila como siempre, que se lee mejor.
- **La capa de la pizarra va siempre encima, también en la portada** (21/12,
  en pleno congresillo). La portada con el dibujo de «IA Oscar Angulo Cubero»
  ponía `position: relative` a todos los hijos del marco menos el avatar
  (`:not(.sem-l-portada-avatar)`), y esa regla le ganaba a
  `.sem-pizarra { position: absolute }`: la capa entraba al flujo con el alto
  de la lámina, el centrado vertical sacaba el título por arriba y solo se
  leía «árbitros Metro». Sin ningún error. Ahora la regla nombra los cuatro
  textos de la portada, y el centrado es `safe center` (si algo no cabe, se
  corta abajo, nunca el título). `verificar-seminario-arbitraje.js` mide con
  `getBoundingClientRect` que cada texto quede dentro del marco y que la
  pizarra lo cubra entero, a 1440 y a 390 px.
