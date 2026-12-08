# Tareas, planes, bitácora, exámenes y justificaciones de ausencia

Notas de diseño para Claude, sacadas del CLAUDE.md de la raíz: lo que el profesor le pone y le observa a cada alumno.
El índice de todos los temas y las reglas que valen para todo el sitio
están en `CLAUDE.md`.

## Tareas: el profesor pide cantidades y la tarea se llena sola

`tareas.html` es de dos públicos, como `informes.html`: quien es profesor (o
administra) arma una tarea con **varios renglones** y se la manda a uno o
varios de sus alumnos con una fecha de vencimiento; el alumno la ve en un solo
lugar y **no tiene que marcar casi nada**, porque cada renglón se va llenando
con lo que entrena.

    Resolver 10 ejercicios de ataque doble
    Resolver 20 ejercicios de 4×4
    Hacer 10 minutos de coordenadas
    Hacer 25 mates en 1
    Aprender la apertura italiana

No es un curso nuevo ni un tipo de contenido nuevo — es una capa fina que
apunta a lo que ya existe y **cuenta lo que ya se guardaba**.

### Lo que se guarda es lo que pasó; el avance se calcula

`tareas` es el encabezado (a quién, con qué fecha) y **`tarea_items` son los
renglones**: uno por cosa que hacer, con su material, su recorte y su meta.
Cuánto lleva de cada uno **no es una columna**: lo cuenta
`public.tareas_con_avance()` a partir de `training_progress` y
`platform_activity_log`, que son las filas que el alumno ya venía dejando al
entrenar. Es la misma decisión de `cobros.estado`, que no guarda "pagado": un
contador aparte habría que mantenerlo al día con un trigger por cada ejercicio
resuelto y podría contradecir a las filas que lo respaldan.

**Y eso es exactamente lo que hace que la tarea "se rellene sola" y que el
alumno no repita ejercicios.** Entra por el enlace del renglón, la página de
entreno arranca en el primero SIN resolver (`firstUnsolvedIndex`, que ya
existía), y cada uno que resuelve cuenta para la tarea **y** queda marcado
como resuelto. Son el mismo acto, no dos contadores que puedan separarse.

- **Tres metas, y elegir mal la meta no da ningún error**: `cantidad`
  (ejercicios distintos), `minutos` (rato de verdad en la página) y
  `completar` (lo único que el alumno marca a mano). Una herramienta que **no**
  escribe en `training_progress` —Estudio, a propósito— no puede ofrecer
  `cantidad`: la barra se quedaría clavada en cero para siempre y la página se
  vería perfecta. Por eso `js/material-plataforma.js` declara qué metas admite
  cada cosa y `verificar-tareas.js` lo comprueba.
- **`tarea_items.actividades` es un ARREGLO, y ahí está el error fácil.** Con
  qué nombre apunta una página en `training_progress` no siempre es su slug:
  Practicar y Desafíos apuntan las dos como `'practicar'`, y un tema del grupo
  de táctica apunta como `'tactica'` mientras el resto de los temas apunta como
  `'temas'` (ver `temasDeTactica()`). Deducirlo del slug dejaría esos diez
  ejercicios contando contra cero sin que nada fallara. Desafíos por eso **no
  ofrece `cantidad`**: sus series no se pueden distinguir de las de Practicar.
- **Los ejercicios que ya tenía resueltos CUENTAN; los minutos, no.** La meta
  `cantidad` cuenta los ejercicios distintos resueltos **desde siempre**, así
  que si le piden 10 de ataque doble y ya había hecho 12, el renglón nace
  cumplido. Antes contaba desde `tareas.created_at` ("diez nuevos"), y eso
  chocaba con lo de arriba: la página de entreno arranca en el primero SIN
  resolver, así que los ya hechos no se podían volver a sumar y la tarea
  pedía un trabajo que el alumno ya había hecho. La meta `minutos` SÍ sigue
  contando desde que se asigna: un rato de práctica de antes no es hacer la
  tarea. Medido con datos reales al cambiarlo: de 199 renglones de cantidad,
  23 subieron, varios de 0 a cumplidos (0 → 15 de 10, 0 → 26 de 20).
- **En Ejercicios por tema, un ejercicio cuenta para TODO tema que lo
  contiene.** Un mismo ejercicio está en varios temas (28 de los 100 de
  «Ventaja» están también en otros) y la página lo anota UNA vez
  (`isSolved()` es por ejercicio), bajo el tema que estaba abierto. Contar
  solo `detail->>'theme' = filtro_clave` dejaba tareas como «Ventaja · 98 de
  100» con los 100 resueltos en pantalla, sin forma de completarlas; pasó de
  verdad (alumnos con 94, 97 y 98). Para las actividades `temas` y `tactica`
  con recorte, `tareas_con_avance()` cuenta por pertenencia, con la lista de
  `interno.premio_tema_items` entregada por `interno.items_del_tema_conjunto()`
  (la lista de un tema es pública, la baja `temas.json`; la función existe
  porque `authenticated` no lee esas tablas). La lista entra como CONJUNTO y
  se une por id; las migraciones `20261028000722` y `20261028001139`. Es la
  misma razón por la que el premio de «tema terminado» cuenta con cualquier
  tema abierto. `interno.items_del_tema()` (arreglo, de la primera migración)
  quedó sin uso. Medido: 32 ms para el alumno con más tareas; la pasada de
  todos a la vez ronda los 8-9 s, y eso ya era así antes (la rama de minutos).
- **Los minutos se cuentan con `minutos_por_tramos()`**, la misma función que
  los informes: una tarea que dijera otro número que Informes sería peor que no
  tenerla.
- `tareas_con_avance(alumno, profesor, solo_pendientes, limite)` la usan las
  tres pantallas: la del alumno, la del profesor y la franja de `clases.html`
  (que pasa `p_limite: 50`, porque solo pinta la más próxima y el conteo — no
  tiene por qué bajarse los renglones de cien tareas). Escribirla tres veces
  sería tres cuentas que pueden decir cosas distintas del mismo alumno.
- **`tareas.estado` y `tareas.completada_at` quedaron SIN USO.** La situación
  (`pendiente`/`vencida`/`completada`) la calcula la función a partir de los
  renglones, igual que `cobros_vista`. No se borraron de la tabla — quitarlas
  obligaría a una migración para nada, la misma decisión que con
  `game_state.shown_curso`. Las 17 tareas que ya existían se migraron a un
  renglón `completar` cada una, así que hay **una sola forma de leer una
  tarea** y ninguna página tiene que distinguir "de las de antes".

### El enlace deja al alumno DENTRO del ejercicio

Era la otra mitad del problema: una tarea que dice "10 de ataque doble" y un
enlace que cae en la lista de ochenta temas le deja el trabajo de buscar al
alumno, que es justo lo que la tarea viene a evitar.

- `entreno/temas.html?tema=<key>` y `entreno/mates.html?cat=<categoria>` son
  nuevos; `estudio.html?ficha=` y `aperturas.html?linea=` ya existían. El
  `material_href` que queda guardado en el renglón **ya trae el recorte**.
- Los recortes (los 80 temas, las 3 categorías de Mates, las 40 líneas de
  Aperturas, las 56 fichas de Estudio) salen de `entreno/data/metas.json`, que
  **genera `python3 herramientas/metas-indice.py`** leyendo los bancos de
  verdad. No se bajan los bancos enteros en `tareas.html`: `temas.json` ya pesa
  1,8 MB, y esa página es para elegir ejercicios, no para resolverlos — sería
  la piedra de la portada con el libro de aperturas otra vez. **Al agregar un
  tema, una categoría o una línea, correrlo**; el verificador compara el índice
  contra las fuentes, porque un índice viejo le ofrece al profesor un tema que
  ya no existe y eso solo lo descubre el alumno al abrir el enlace.
- **Un recorte puede no tener total**: «Tus propios errores» (Tipos de
  entrenamiento) no tiene banco, cada alumno tiene los suyos. Va en
  `metas.json` con `total: null`: el formulario lo ofrece sin «(N)» y con el
  tope de siempre (1000), y `tareas_con_avance()` lo cuenta igual, porque
  nunca usó el total (cuenta ejercicios distintos de esa `category`). Ver
  «El tipo 18: Tus propios errores» en entrenamiento.md.
- **No se puede pedir más de lo que hay en la plataforma, tampoco con «—
  todo —».** El tope de «todo» es la suma de sus recortes (Practicar: 9
  series; sin tope si algún recorte no tiene total). El campo baja al tope al
  salir de él y el envío lo vuelve a comprobar. Pasó de verdad: las series de
  Practicar y las lecciones de Aprender se mudaron del HTML a
  `js/entreno-practicas.js` y `js/aprender-lecciones.js`, el generador siguió
  leyendo el HTML, escribió listas vacías sin quejarse y se mandaron tareas de
  50 series de Practicar. Ahora el generador revienta si no encuentra
  ninguna, y `verificar-tareas.js` cuenta esas categorías en el JS y prueba
  el tope de «todo». Las que ya se habían mandado (una tarea a 14 alumnos con
  50 series de Practicar) las bajó al tope la migración
  `20261009042516_tareas_sin_pedir_mas_de_lo_que_hay`: como el avance se
  calcula, con cambiar `meta_cantidad` basta. Antes de hacerla se revisaron
  todas las herramientas con tope (temas, mates, 4×4, aprender, practicar,
  aperturas, tipos) y las tareas semanales de los proyectos: solo Practicar
  estaba pasada.

### La franja de la tarea vive dentro del ejercicio

`js/tarea-en-curso.js` (cargado en las 14 páginas que el catálogo puede mandar)
pinta arriba qué le pidieron y cuánto lleva — "Coordenadas · 7 de 10 minutos"—
y avisa al llegar. Sin `?tarea=` en la dirección no hace absolutamente nada,
así que ponerlo en una página de más no cuesta.

Existe porque el alumno está **ahí**, resolviendo: sin la franja tendría que
volver a Tareas para saber si ya hizo los diez, y lo más probable es que no
vuelva — haría siete, o veinte. **No lleva su propia cuenta**: el número sale
de la misma `tareas_con_avance()` que pinta `tareas.html` y el panel. Se
refresca envolviendo `EntrenoProgress.log()`, así sube al resolver y no le pide
nada a la base mientras el alumno piensa.

### Lo que el alumno no puede tocar

- El insert exige `profesor_id = auth.uid()` SIEMPRE, `is_admin` incluido, y
  las tareas siguen **aisladas por profesor**: un profesor solo ve las que ÉL
  mandó, no las de un colega que comparte el mismo alumno. Es la misma decisión
  de aislamiento que `class_sessions` y `game_state`.
- **`proteger_tarea_items_alumno()`** (mismo patrón que
  `proteger_tiempos_de_presencia()`: `new := old` y después solo la columna que
  puede moverse) deja al alumno marcar `completada_at` **y solo en los
  renglones `completar`**. Comprobado impersonando roles en SQL: un update del
  alumno bajándose la meta de 25 mates a 1, quitando el filtro y marcándose el
  renglón medible deja las tres cosas como estaban; el renglón de curso sí
  queda marcado. Una profesora que no tiene a ese alumno recibe **cero filas**.
- **Mandar la tarea es UNA llamada** (`public.crear_tarea()`, `SECURITY
  INVOKER`, así que los dos inserts pasan por la RLS como si los hiciera el
  navegador). Partido en dos —el encabezado y después los renglones— si la
  segunda mitad falla queda una tarea vacía en la lista del alumno y eso no da
  ningún error. Es la decisión que ya tomaron `inscribir-alumno` y
  `create-student`.
- El aviso push sale solo, del trigger `avisar_tarea_asignada`.
- `estado` nunca vale "vencida", igual que `cobros.estado`: eso se calcula
  contra `vence_at`.

**Al tocar `tareas.html`, `js/material-plataforma.js`, `js/tarea-en-curso.js`,
los deep links o la tabla `tareas`, correr `node
herramientas/verificar-tareas.js`** (con el sitio en localhost:8777,
playwright y `npm install chess.js@0.10.3`). Existe porque `tareas.html` está
detrás del login: `verificar-css.js` no la ve nunca. Comprueba que el índice de
metas siga coincidiendo con los bancos, que ninguna herramienta ofrezca una
meta que no puede medir, que el profesor arme dos renglones y se mande **la
actividad correcta** (`tactica` y no `temas` para un tema de táctica — con la
equivocada la barra no subiría nunca), que el enlace lleve el recorte y la
tarea, que el alumno vea su avance con una barra por renglón y **solo pueda
marcar el que no se mide**, que marcar uno de tres no dé la tarea por hecha,
que la franja se vea de verdad dentro del ejercicio (se mide el `display` que
calcula el navegador) y que sin `?tarea=` no aparezca, y que `?tema=` y `?cat=`
abran de verdad lo que piden.

Una tarea también la puede crear otra pantalla, siempre con `crear_tarea()`: la
preparación de rivales manda el plan con un renglón «cantidad» que abre
`plan-rival.html` y se llena solo con las líneas que el alumno juega sin
errores (`material_slug` `plan-rival`, en el catálogo de
`js/material-plataforma.js` con `noSeElige`: no se ofrece en Tareas, porque
cada plan es de un alumno). Ver «Entrenar el plan: etapa 7».

### Nadie se queda sin tarea

Arriba de «Asignar una tarea», el profe ve cuántos de sus alumnos **no tienen
ninguna tarea abierta**, con sus nombres, y un botón «Marcarlos para
mandarles una tarea» que los deja marcados en la lista (`avisarSinTarea()` en
`js/tareas.js`). Es la idea de Chessgora «0 alumnos sin rutina»: con veinte
alumnos nadie se acuerda de a quién le falta, y el que se queda sin nada que
hacer deja de entrenar sin que se note.

- **«Abierta» es que todavía no vence**, programada o no, y de CUALQUIER
  profe: la RLS de `tareas` ya le deja leer al profe las de sus alumnos que
  mandó un colega, y a quien administra, todas. Se lee `alumno_id` de
  `tareas` con `vence_at > ahora`, de mil en mil.
- **No se usa `tareas_con_avance()`**: para quien administra recorre todas las
  tareas del sitio (8-9 s, ver arriba) y podría caerse por statement timeout.
  El precio es que una tarea terminada antes de su fecha cuenta como abierta;
  el texto dice exactamente lo que mide («Todas las que tenían ya vencieron, o
  nunca les mandaron una»).
- Con un error no se muestra nada (un aviso a medias diría que alumnos con
  tarea no tienen ninguna), y no frena la carga: se pide sin `await`.
- `verificar-tareas.js` (prueba «1 ter») siembra una tarea abierta para Ana y
  una vencida para Beto: el aviso tiene que verse, nombrar solo a Beto y dejarlo
  marcado; con las dos abiertas no aparece.

### Tareas que llegan solas

En «Asignar una tarea», **«Cuándo le llega: sola, cuando junte cierta cantidad
de Puntos Ajedrez»** («Llegaste a 3000 puntos: te toca Combinaciones»; la idea
salió de Chessgora). No se manda una tarea: se guarda la REGLA en
`tareas_por_puntos` (`crear_tarea_por_puntos()`), y la base le arma a cada
alumno **la tarea de siempre**, en `tareas` y `tarea_items`, el día que llega
al umbral. Así se llena sola, sale en su lista y en «Tareas enviadas», y manda
su aviso push con `avisar_tarea_asignada`. Migración
`20261118054205_tareas_por_puntos`.

- **Cuentan los puntos GANADOS, no el saldo** (`interno.puntos_ganados()`:
  clase, entrenamiento, tarea, examen, racha, reto semanal y tema terminado).
  Con el saldo, canjear un premio le quitaría la tarea que ya se ganó o se la
  daría dos veces; regalos, bromas, robos y ajustes a mano no son trabajo del
  alumno. La misma función servirá para los rangos.
- **Una vez por alumno, y lo garantiza la llave primaria** de
  `tareas_por_puntos_entregas` (regla, alumno), no un `if`. Borrar la tarea que
  le llegó no se la vuelve a mandar.
- **Quien ya tiene los puntos la recibe al crear la regla** (y al reanudarla,
  quien llegó mientras estaba en pausa). La regla dice «quien llegue a N»; si
  dijera «quien cruce N desde hoy», al que ya pasó nunca le llegaría. La
  pantalla lo dice antes de guardar.
- **El disparo es un trigger AFTER INSERT en `puntos_ajustes`**, solo para filas
  positivas de esos orígenes. Lo primero que mira es si el alumno está en
  alguna regla activa (índice GIN sobre `alumnos`): sin ninguna, ni suma. Va
  dentro de un bloque de excepción: una falla al armar la tarea **no puede
  tumbar los puntos** del ejercicio que la disparó.
- **La fecha límite son «días desde que le llega»** (1 a 90), no una fecha: no
  se sabe cuándo va a llegar. Por eso, con esta opción, «Disponible desde» y
  «Vence» se esconden y «Vence» deja de ser obligatorio (si no, el navegador no
  dejaría mandar el formulario).
- **El permiso se mira dos veces**: al crear (los alumnos tienen que ser del
  profe, por `interno.alumnos_de()`; quien administra, cualquiera, igual que
  `tareas_insert`) y al entregar (si el alumno ya no es de ese profe, no le
  llega: la regla no es una puerta trasera). Las tablas no tienen política de
  escritura salvo borrar la regla propia; crear y pausar pasan por funciones.
- «Tareas que llegan solas», encima de «Tareas enviadas»: cada regla con su
  umbral, sus días y cuántos alumnos; **«Quién va cerca»**
  (`tareas_por_puntos_avance()`) dice escrito cuántos puntos lleva cada uno y
  cuánto le falta, o «✔ Ya le llegó el …»; «Pausar»/«Reanudar» y «Eliminar»
  (lo que ya les llegó se queda).

Comprobado impersonando roles en SQL, dentro de una transacción que se
revierte: con dos alumnos (20 989 y 19 827 puntos ganados) y umbral 20 000, al
crear le llega solo al primero; el segundo gana 200 entrenando y el trigger le
arma la tarea (del profe, con su renglón, vence en 7 días); 50 puntos más no
la repiten; otro profe no puede programársela («Solo puedes programarles
tareas a tus alumnos»), no ve la regla, no la pausa ni la borra; el alumno no
ve reglas ni entregas, no puede crear y el insert directo da «permission
denied»; `anon` no puede llamar a la función. `verificar-tareas.js` (prueba «1
quater») revisa la pantalla con el doble.

### El diagnóstico de nivel se pide como tarea, y solo cuenta el nuevo

El profe le pide el diagnóstico a un alumno con un renglón «Diagnóstico de
nivel» en Tareas. En el catálogo lleva `unaVez` (sin cantidad que elegir: va
fija en 1 y el campo no se muestra) y `frase` («Hacer el diagnóstico de
nivel», en vez de «Hacer 1 diagnósticos de…»), y ya **no ofrece
`completar`**: que el alumno lo marque a mano sin rendirlo no mide nada.

- **Es la única `cantidad` que cuenta desde que se asigna**, no desde siempre
  (migración `diagnostico_asignado_cuenta_desde_la_tarea`). El diagnóstico es
  una medición: si el profe lo pide es porque quiere una nueva, y uno de hace
  meses daría el renglón por cumplido el día que nace — y la tarjeta no se
  iluminaría nunca. El resto sigue contando lo ya resuelto.
- Mientras el renglón no esté cumplido, el panel del alumno **ilumina la
  tarjeta del diagnóstico** y la franja de arriba lo nombra (ver «La tarjeta
  del diagnóstico se ilumina cuando el profe lo pide» en `paneles.md`).
- **En «Tareas enviadas» el profe ve si ya lo hizo**, no un «1/1»: «🧭
  Todavía no hace el diagnóstico» o «✔ Ya hizo el diagnóstico» con **«Ver su
  resultado →»**, que abre `informes.html?tema=diagnostico&alumno=<id>` (el
  diagnóstico de ESE alumno). «Ya lo hizo» sale de `cumplido`, así que quiere
  decir uno rendido después de pedirlo.
- `verificar-tareas.js` arma el renglón y pide que no ofrezca más meta que
  `cantidad`, que esconda la cantidad con 1 puesto, que la frase se lea bien y
  que al cambiar de material vuelva el 10 de siempre. Y del lado del profe,
  que «Tareas enviadas» diga «Todavía no hace…» sin enlace a quien no lo
  rindió, y «Ya hizo…» con su enlace a quien sí.

Lo que se rompe acá no da error: un renglón que cuenta la actividad equivocada,
un enlace sin su recorte, o una tarea que se le manda a todos los alumnos en
vez de a los marcados.

### El cuestionario como tarea

Un renglón «Cuestionario» en Tareas: el profe elige uno de los suyos o de los
30 listos de la Academia, y el alumno lo contesta en su casa, sin reloj, en
`cuestionario-tarea.html` (lo que Blooket llama «Homework»). Desde
`cuestionarios.html`, «📨 Mandarlo como tarea» abre Tareas con el renglón
armado (`?material=cuestionario&recorte=<id>`, lo mismo que «Mandarle 10
de…» desde Informes). Migración `cuestionario_como_tarea`. Desde la ficha
Asesores llega además `&temporales=<detalle>`, que marca las cuentas
temporales abiertas de ese taller (ver «La ficha Asesores»).

- **La correcta no sale de la base hasta que el alumno entrega.** Vive en
  `cuestionarios`, que el alumno no puede leer, así que todo pasa por dos
  funciones `SECURITY DEFINER`: `cuestionario_de_tarea(item)` le da las
  preguntas SIN la correcta, y `contestar_cuestionario_de_tarea(item,
  respuestas)` califica, guarda el intento y recién ahí devuelve cuáles eran.
  Las dos piden que quien llama sea el alumno de esa tarea y que ya se haya
  destapado (`interno.cuestionario_del_renglon()`). Contestar exige además el
  acceso vigente, el mismo candado que entrenar.
- **El cuestionario tiene que ser listo o del profe que mandó la tarea.**
  `filtro_clave` lo escribe el profe (un insert pasa por la RLS de
  `tarea_items`, que no mira qué id trae): sin esa condición, pegando el id de
  un cuestionario ajeno le abriría a su alumno las preguntas de otro profe.
- **Los intentos van en `cuestionario_intentos`**, sin políticas de escritura:
  solo la llena la función que califica. Los lee quien ve el renglón (la RLS
  de `tarea_items` → `tareas`: el alumno, el profe que la mandó,
  administración y quien supervisa), con el conjunto armado una vez. Se borran
  con la tarea; si el profe borra el cuestionario, el intento se queda.
- **No se cuenta desde `training_progress`.** El alumno puede escribir ahí
  desde la consola, y un «ya lo hice» falso daría la tarea por cumplida sin
  nota. `tareas_con_avance()` cuenta los intentos del renglón y le agrega
  `cuestionario`: cuántos, el primero, el mejor y el total. En el catálogo
  (`js/material-plataforma.js`) lleva `cuentaDesde`, y `verificar-tareas.js`
  pide que `tareas_con_avance()` sepa contarlo (al resto le revisa el CHECK de
  `training_progress`). `actividades` es `['cuestionario']` solo porque la
  tabla exige una actividad en las metas que se miden.
- **La nota es la primera vez.** Al entregar ve las correctas, así que la
  segunda ya no mide nada. Puede repetirlo para practicar (hasta 20 veces), y
  el profe ve en «Tareas enviadas» «✔ «El tablero»: 12 de 16 la primera vez
  (lo hizo 3 veces; la mejor, 16 de 16)». El alumno lo lee también en la
  página antes de empezar otra vez.
- **Se pide una vez** (`unaVez`, como el diagnóstico) y no tiene «— todo —»
  (`recorteObligatorio`): sin un cuestionario elegido no hay nada que
  contestar, y no se manda. Sin ninguno a la vista, el renglón dice que se
  arman en Cuestionarios.
- **El enlace del alumno lleva el renglón** (`&item=<id>`, lo agrega
  `tareas.html`): es lo que las funciones usan para dejarlo entrar y dónde se
  guarda lo que contesta. Un cuestionario contestado dos veces se cuenta
  «1/1», no «2/1».
- **En la página** las respuestas son botones de opción, de a una por
  pregunta (se contestan con el teclado), y la que trae posición lleva su
  tablero para mirarla (`TableroPregunta`, tipo `mirar`). Con alguna en
  blanco pregunta antes de entregar; las que quedan en blanco van como `null`.
  Al entregar, cada pregunta dice ESCRITO si estuvo bien y cuál era la
  correcta, el foco va al resultado y la voz lo dice.

Comprobado impersonando roles en SQL, dentro de una transacción que se
revierte: el profe no lee las preguntas por esa vía; el alumno recibe las 16
sin ninguna `correcta`; un cuestionario ajeno puesto en `filtro_clave` se
rechaza; el insert directo en `cuestionario_intentos` da «permission denied»;
una respuesta de más, un texto, un decimal o una opción que no existe se
rechazan; el primer intento (1 de 16) y el segundo (16 de 16) quedan, y
`tareas_con_avance()` le da al alumno y al profe `{intentos: 2, primero: 1,
mejor: 16}`; otro profe ve 0 intentos y no puede contestar; `anon` no tiene
permiso. `tareas_con_avance()` de quien administra siguió en ~70 ms.

**Al tocar esto, correr `node herramientas/verificar-todo.js
cuestionario-tarea tareas`.** Está probado que falla de verdad: sin el
`&item=` en el enlace, sin escribir cuál era la correcta, con «— todo —» en
la lista de cuestionarios o mandando 0 en vez de `null` por una en blanco.

## El tiempo mínimo por semana

Pedido del dueño (2/12/2026): que el profesor le diga a cada alumno cuánto
tiempo tiene que trabajar en la plataforma cada semana, que el alumno vea
cuánto le falta y que el profesor sepa quién cumple. En `tareas.html` el
profesor (o quien administra) marca alumnos, escribe los minutos y «Poner la
meta a los marcados»; debajo, una tabla con la meta, cuánto lleva cada uno
esta semana y si cumplió la anterior, escrito («✔ Cumplió», «No cumplió · 38
min de 2 h») y no solo con color. El alumno ve la tarjeta «Tu tiempo de
trabajo esta semana» en su panel (`clases.html`, debajo de la franja de lo
pendiente) y arriba de sus tareas: cuánto lleva, cuánto le falta y cuánto le
toca por día con los días que quedan. Sin meta no se pinta nada.

- **Se guarda solo la meta; cuánto lleva se calcula.**
  `public.metas_tiempo_semanal` es una fila por (alumno, profesor) con los
  minutos. El avance lo da `public.metas_semanales_con_avance(alumno)`, la
  misma decisión de `tareas_con_avance()`: un contador aparte podría
  contradecir a las filas de tiempo.
- **Cuenta lo que cuenta la meta «minutos» de las Tareas**:
  `platform_activity_log` (ejercicios, entrenamiento y estudio), unido con
  `minutos_por_tramos()` y con el mínimo por ejercicio de CENFO
  (`minutos_minimos_por_ejercicio`). Si la tarjeta y una tarea de minutos
  dijeran cosas distintas del mismo rato, no se le cree a ninguna. **La clase
  en vivo no cuenta**: es tiempo con el profesor, y lo que se pidió es el
  trabajo propio en ejercicios, resolución o estudio.
- **La semana va de lunes a domingo en hora de Costa Rica**, en la base
  (`date_trunc('week', now() at time zone 'America/Costa_Rica')`) y en la
  página (`MetaSemanal.diasQueQuedan`, con `timeZone`). Con la hora de la
  computadora, el domingo en la noche le decía «quedan 7 días»: en UTC ya es
  lunes. Un tramo cuenta en la semana en que empezó. La función trae la
  semana actual y la anterior; la anterior se juzga con la meta de hoy.
- **Dos profesores, dos metas; manda la más alta.** Cada profesor pone y
  quita solo la suya. El alumno ve una sola tarjeta con la meta más alta
  (cumplirla cumple las dos; mostrar la más baja le decía «¡Cumpliste!» a
  quien no llegaba a la otra) y «Meta de tus profes». El profesor ve también
  la del colega, con la columna «Puesta por».
- **Quién ve y quién escribe.** La política de lectura deja al alumno, a quien
  la puso, a sus otros profesores (`interno.alumnos_de()`, el conjunto una
  vez), a quien administra y a quien lo supervisa: los mismos que ya leen su
  `platform_activity_log`. La tabla no tiene permiso de escritura para nadie:
  la escribe `public.fijar_meta_semanal(alumnos, minutos)` (`SECURITY
  DEFINER`), que exige ser profesor de **cada** alumno (`soy_profesor_de`) o
  administrar, y si uno no lo es no toca a ninguno. Sin minutos, quita la
  meta. De 5 a 3000 minutos (lo cuida un CHECK y la función). La función de
  avance es `SECURITY INVOKER`, como las de informes: un alumno recibe solo lo
  suyo.
- Comprobado impersonando roles en SQL dentro de una transacción que se
  deshace, con la profesora que más alumnos tiene: puso la meta a sus 87
  alumnos, a un alumno ajeno la rechazó («Solo puedes ponerles la meta a tus
  alumnos»), el insert directo en la tabla no pasó, el alumno solo ve su fila,
  y los minutos de la semana coinciden con `minutos_por_tramos()` sobre las
  mismas filas (la diferencia es el redondeo hacia abajo por alumno).
- La migración es `20261202225502_tiempo_minimo_por_semana`; el código de las
  dos pantallas vive en `js/meta-semanal.js` (una sola copia).

**Al tocar esto, correr `node herramientas/verificar-todo.js meta-semanal
tareas panel`.** `verificar-meta-semanal.js` está probado que falla de
verdad: con la semana en la hora de la computadora y con la meta más baja en
vez de la más alta.

## Las direcciones del entrenamiento: en qué se reparte el trabajo

La idea es de la escuela cubana. Allí la preparación del ajedrecista se baja a
«direcciones» concretas (aperturas, medio juego, finales, solución de
ejercicios, análisis de partidas, práctica de partidas…) para repartir el
tiempo, dosificarlo y controlar el plan. La fuente es Dorges Heredia
Guilarte, «Los componentes y direcciones del entrenamiento ajedrecístico»,
EFDeportes n.º 144 (2010), que parte de los planes de las EIDE y ESPA.

`js/direcciones-entrenamiento.js` dice a qué dirección va cada cosa, y se ve
en dos lugares:

- **Informes, debajo de «En qué usó su tiempo»:** el mismo tiempo de
  `tiempo_por_seccion()`, sumado por dirección y con su porcentaje escrito (no
  solo la barra). Lo pinta `js/tiempo-secciones.js` cuando la página carga el
  módulo; hoy solo Informes lo carga (Logros usa la misma tabla y no lo
  muestra).
- **El armado de una tarea:** cada renglón dice su dirección y, con más de
  un renglón, se escribe el reparto de la tarea entera («Solución de
  ejercicios: 2 · Finales: 1»).

Las decisiones:

- **La dirección no se guarda: se deduce.** De un renglón, por su material y
  su recorte; del tiempo, por la sección. Una columna aparte sería una
  segunda copia que el profesor tendría que mantener y que podría
  contradecir al material. No hubo migración.
- **El reparto es por contenido, no por herramienta.** Un ejercicio de
  «Final de torres» en Ejercicios por tema es Finales, no Solución de
  ejercicios; «Tus propios errores» es Análisis de partidas, porque sale de
  sus partidas. Los recortes que cambian la dirección están en
  `POR_RECORTE`; las fichas de Estudio van por su grupo de `metas.json`.
- **Lo que mezcla no se reparte a la fuerza.** La clase en vivo, los cursos y
  el tiempo en Estudio (la sección no dice qué ficha) quedan aparte y se
  nombran debajo del reparto, con su tiempo. Si no se nombraran, un alumno
  con mucha clase parecería entrenar poco. Las pruebas (diagnóstico, prueba
  de estilo, exámenes, cuestionarios) tampoco entran: miden, no entrenan.
- **Dos cambios a la lista cubana.** «Visión del tablero» va aparte (allí es
  una habilidad práctica), porque la plataforma tiene ocho herramientas para
  eso y metidas en Ejercicios esconderían ese tiempo. «Historia» y «Cultura
  integral» no están: ningún material de la plataforma es de eso; llegan por
  la clase o por un curso.
- **Con la granularidad que hay.** `tiempo_por_seccion()` da el tiempo por
  sección, no por tema: todo el tiempo de Ejercicios por tema cuenta como
  Solución de ejercicios aunque haya sido de finales. El renglón de una tarea
  sí distingue el recorte. Afinarlo pediría que la función devolviera el
  tema, y eso es otro cambio.
- **El correo a la casa no lo trae todavía.** `informe-html.ts` tiene su
  propia tabla de secciones; sumarle el reparto es un paso aparte.

`verificar-direcciones.js` (sin navegador) exige que toda herramienta de
`MaterialPlataforma` y toda sección de `TiempoSecciones` estén en las tablas,
aunque sea con `null`, y que cada recorte nombrado exista en `metas.json`: una
herramienta nueva sin dirección hace fallar el CI. Lo que se ve en pantalla lo
miran `verificar-informes.js` y `verificar-tareas.js`.

## El plan de temporada: de hoy a la competencia, por etapas

`temporada.html` es la planificación por etapas de la escuela cubana
(macrociclo y mesociclos): de una fecha a una competencia, el trabajo pasa por
etapas, y cada una reparte el tiempo entre las direcciones del entrenamiento
(ver la sección de arriba) de otra manera. Quien da clase la arma; el alumno
ve en qué etapa va y cómo va. Se llega desde Tareas.

- **Una fila por alumno** en `temporadas` (migración `20261110150638`), como
  `tareas` y `notas_alumno`: la RLS es la de siempre y no hace falta una
  tabla de alumnos por temporada. Los alumnos que comparten el plan (un grupo
  que va al mismo torneo) llevan el mismo `lote`, y la página guarda el lote
  entero de una vez: cambia los datos de todos, crea las filas de los que se
  suman y borra (con confirmación) las de los que se sacan.
- **Las etapas van en `etapas` (jsonb)**: nombre, desde, hasta, énfasis
  (`{ dirección: porcentaje }`) y nota. La base exige solo que sea una lista
  de hasta 12; la forma la revisa `Temporada.problemas()` antes de guardar
  (fechas seguidas sin encimarse, cada etapa suma 100, direcciones que
  existen, nada después de la competencia) y la página dice qué falta.
- **«Proponer etapas»** reparte las fechas en cuatro: preparación general
  (≈45 % de los días antes de la última semana), específica (≈35 %),
  precompetitiva (lo que queda) y competitiva (la última semana). Con menos de
  cuatro semanas, solo específica y competitiva; con menos de 14 días, nada.
  **Los porcentajes de cada etapa NO salen de una fuente**: son un punto de
  partida, y la página lo dice. Lo que sí sale de la fuente es la forma: de lo
  general a lo específico.
- **«Cómo va» se calcula, no se guarda**: el tiempo del alumno en la etapa en
  curso (`tiempo_por_seccion()` del primer día de la etapa a hoy, con la hora
  de Costa Rica en los límites: sin ella el día se cortaría a las 6 de la
  tarde), repartido por dirección y comparado con lo planeado. El veredicto
  va escrito («por debajo», «en línea», «por encima», con 10 puntos de
  margen), no solo en color. **Con menos de una hora repartida no se juzga**:
  tres ejercicios no son un reparto, y decir «en línea» de quien no hizo nada
  sería mentirle. Lo que hizo sin estar en el plan también sale.
- La clase en vivo, los cursos y Estudio no entran en el reparto (mezclan
  direcciones), y se dice debajo de la tabla.
- El alumno ve las temporadas que vencen desde hace un mes en adelante; las
  más viejas ya no guían nada.
- **Cada etapa lleva sus planes de clase** (`planes`: ids de `planes_clase`,
  hasta 30, sin repetir; lo revisa `problemas()`). Se eligen de los que el
  profe puede ver: los suyos y los que le comparten (`PlanClase`, la misma
  lectura de `planes.html`), con un filtro, porque los de arranque son más de
  cincuenta. En «Cómo va» salen los de la etapa en curso, con su enlace a
  `planes.html?plan=`. No hizo falta migración: van dentro de la etapa, en el
  mismo jsonb.
  - **Un plan que ya no se ve** (lo borraron o dejaron de compartirlo) se
    dice con esas palabras y **no se saca solo de la etapa**: guardar la
    temporada por otra cosa no puede borrar en silencio lo que el profe
    eligió. Lo quita él, desmarcándolo.
  - **El alumno no ve los planes**: son el material del profe (y la RLS de
    `planes_clase` tampoco se los deja leer).

**Permisos** (las mismas reglas que `tareas`): leen el profesor que la
escribió, el alumno, los demás profesores del alumno (el conjunto
`interno.alumnos_de`, armado una vez) y quien administra. Crea solo un
profesor, a su nombre y para un alumno suyo (o quien administra). Cambia y
borra solo quien la escribió, y el `with check` vuelve a pedir que el alumno
sea suyo: si no, se podría pasar una temporada a un alumno ajeno cambiando
`alumno_id`. **Comprobado impersonando roles en SQL, 14 casos** (10/11/2026):
el profe crea para su alumno y no para uno ajeno, no firma por otro, no pasa
la temporada a un ajeno, la base rechaza etapas que no son lista; el alumno
la ve pero no la edita ni crea; otro profe y un alumno ajeno no la ven; anon
no tiene permiso; el profe la borra. No reparte permisos ni dinero: no lleva
auditoría.

`verificar-temporada.js`: la cuenta sin navegador (300 temporadas al azar sin
huecos ni días encimados, la revisión, la situación y la comparación) y la
pantalla con un doble que filtra en el resolver: la lista por lote, el tiempo
pedido con la hora de Costa Rica, el veredicto escrito, que no se guarde lo
que no suma 100, que un nombre no se lea como HTML y que el celular no se
desborde.

## El plan de clase: preparar la clase antes de darla

`sesion.html` es potentísimo EN VIVO —editor de posición, PDF, lección de curso,
Táctica, archivos PGN, preguntar, practicar— pero todo hay que ir a buscarlo
sobre la marcha, con la clase mirando. `planes.html` es donde se arma antes.

**Lo que de verdad compra es REUSARLO**: el mismo plan se da al grupo de la
mañana y al de la tarde, y ahí es donde una clase suelta se vuelve un programa.
Por eso el plan **no está atado a una clase ni a un grupo**, y por eso tiene
"⧉ Duplicar": se copia entero y se le cambia lo que haga falta sin tocar el
original.

- `planes_clase` es el encabezado (título y las notas del profesor) y
  **`plan_items` son los renglones**, en orden.
- **`js/plan-clase.js` es lo único que sabe leer y escribir un plan**, porque lo
  usan el armador y la clase en vivo. Escrito dos veces, se separarían a la
  primera corrección.

### Los tres tipos existen porque la clase en vivo YA tiene su puerta

| tipo | qué hace | por dónde entra |
|---|---|---|
| `posicion` | la transmite a toda la clase | `aplicarPosicionEnClase()` |
| `leccion` | la abre **solo en su pantalla** | `abrirLeccionLocal()` |
| `nota` | no toca el tablero: es su chuleta | — |

**Un tipo nuevo sin su puerta deja un renglón que no hace nada al tocarlo**, en
medio de la clase y delante de todos, sin dar ningún error. Y ninguno arma su
propio `update`: si lo hiciera, el que se olvidara de limpiar las variantes o de
quitarle el control al alumno dejaría la clase con un resto de la posición
anterior — la misma razón por la que las tres puertas de antes pasan todas por
`aplicarPosicionEnClase()`.

- **El `CHECK plan_items_coherente` es lo que impide guardar un renglón sin lo
  que su tipo necesita** (una posición sin FEN, una lección sin número). Sin él
  el renglón se ve perfecto en el armador y no hace nada en la clase.
- **La `pregunta` de un renglón NO le llega al alumno.** `questions` no tiene
  enunciado: el alumno contesta moviendo, como en Táctica. Es la chuleta del
  profesor para no tener que acordarse de qué iba a preguntar, y el armador lo
  dice con todas las letras — prometer que el alumno la lee sería mentirle.
- **`expected_plies` va en 1 y no se guarda en el plan**, a propósito: el caso de
  todos los días es "¿cuál es la jugada?", y un campo más que llenar al armar se
  queda sin llenar. Si hace falta otra cantidad, el panel de Preguntar la cambia
  como siempre.
- **En pantalla las lecciones se numeran desde 1 y en la base desde 0**, que es
  como las cuenta `abrirLeccionLocal()`. Separarlos abre la lección de al lado, y
  eso no da ningún error: simplemente se da la clase que no era.

### La validación de la posición se mudó a `js/posicion-valida.js`

`motivoPosicionInvalida()` vivía dentro de `sesion.html`. El armador necesita la
**misma** pregunta y la necesita ANTES: una posición que rompe a Stockfish
guardada en el plan no da ningún error hasta que el profesor la manda al
tablero, delante de todos. Enterarse al guardarla cuesta una corrección;
enterarse allá cuesta la clase.

- En `sesion.html` queda el nombre de siempre, que usan sus cuatro puertas, y va
  como **`function` y no como `const`**: la primera de esas puertas está escrita
  más ARRIBA en el archivo, y un `const` no existe hasta que se evalúa su línea
  — el mismo "Cannot access before initialization" que dejó a `4x4.html` colgada
  en "Comprobando tu sesión…".

### Detalles del armador

- **Reordenar manda el `orden` de CADA renglón que se movió**, no solo del que
  cambió: con dos renglones en el mismo número, el orden que sale depende de cómo
  resuelva el empate la base, o sea que el plan se ve distinto cada vez sin que
  nada falle.
- **Los cursos salen de `herramientas/cursos/catalogo.json`**, la misma fuente que
  las tarjetas de `cursos.html`: una segunda lista se iría quedando vieja y le
  ofrecería al profesor un curso que ya no existe.
- **Cuál plan está dando se recuerda en `localStorage`** (`plan_en_clase`), como
  el tema o la clase elegida: si se recarga la página en medio de la clase —que
  pasa— no hay que volver a buscarlo en la lista.
- Las notas del plan **se guardan al salir del campo**, sin botón: es un campo
  que se toca de pasada mientras se arma el resto.
- **Un plan también se arma solo, desde lo que ya pasó**: con las preguntas
  que más le costaron a la clase (ver «Lo que más le costó a tu clase» en
  clase-en-vivo.md) o con los errores de las partidas de un alumno, desde su
  informe (ver «Llevar sus errores a un plan de clase» en informes.md). Los
  dos escriben con la misma API de `js/plan-clase.js`.

### Quién puede qué

Un plan es **del profesor que lo escribió**: una colega no lo ve hasta que él se
lo comparte (ver abajo). Quien administra los ve todos (la regla permanente de
siempre) pero **no los edita** — el material de un colega no es de nadie más. El
insert exige `profesor_id = auth.uid()` y `role = 'profesor'` o `is_admin`, así
que un alumno no puede crear ninguno, y a `anon` se le revocan los permisos de
tabla. Comprobado impersonando roles en SQL, 12 casos.

### Compartir un plan: se ve y se duplica, NO se edita

El dueño elige con quién. Son dos formas, y conviven porque contestan preguntas
distintas: `planes_clase.compartido_todos` es "con todo el equipo docente" —el
caso de los planes de arranque y del material de la Academia, que alcanza además
a quien entre después— y `public.plan_compartidos (plan_id, profesor_id)` es
"esto es para ti". **A quien lo recibe le da igual por cuál de las dos le
llegó**, así que las dos se leen en la misma lista de "Compartidos contigo".

- **Lo único que se amplió es el `select` del plan.** El `update` y el `delete`
  siguen exigiendo `profesor_id = auth.uid()`, así que el colega lo da en su
  clase y lo duplica, pero no lo toca. Los renglones se ampliaron **solos**: la
  política de `plan_items` cuelga del select de `planes_clase` y no de la
  columna — el mismo principio que ya regía para `profesores_de()`.
- **Las dos preguntas van en funciones `SECURITY DEFINER`**
  (`soy_dueno_del_plan()`, `plan_compartido_conmigo()`) y no escritas dentro de
  la política. No es estilo: la política de `planes_clase` mira
  `plan_compartidos` y las de `plan_compartidos` miran `planes_clase` — una RLS
  llamando a la otra es **recursión infinita**, y el error salta en la cara de
  quien abre la página, no al escribirla.
- **"Todo el equipo docente" es el equipo docente.** La política lleva el filtro
  de rol escrito; sin él, un alumno que preguntara por `planes_clase` se llevaría
  todos los planes marcados así —con las soluciones de sus propios ejercicios en
  la chuleta de cada renglón— y no daría ningún error.
- **Y compartir de a uno también.** `plan_compartidos_insert` exige, además de
  ser el dueño, que el destinatario sea del equipo (`es_del_equipo_docente()`):
  sin eso, nada impedía poner ahí el id de un alumno.
- **`equipo_docente()` y `planes_compartidos_conmigo()` existen por lo mismo:**
  la RLS de `profiles` no le deja a un profesor ver a sus colegas (solo sus
  alumnos y a sí mismo — comprobado: uno ve 46 perfiles y **un solo profesor, él
  mismo**). Sin esas dos funciones, el selector saldría vacío y los planes
  compartidos, sin autor — que es justo el dato que dice si vale la pena abrirlo.
- **En pantalla, lo que no se puede hacer no se ofrece.** Sobre un plan ajeno no
  se pintan "Borrar plan", el formulario de renglones, los ↑ ↓ ✖ ni el apartado
  de compartir; las notas van `readOnly` **y no `disabled`** (un campo
  desactivado sale del recorrido del teclado y quien no ve la pantalla no se
  enteraría de que están ahí). La base los rechazaría igual, pero el fallo lo
  descubriría la colega. El modo **se pinta entero al abrir cada plan**, no
  prendiendo y apagando lo que cambió: es el mismo descuido que dejaría el botón
  de borrar encima del material de otra persona.
- **Con "todo el equipo" marcado, elegir de a uno se esconde**: ya lo ven todos,
  así que sería un control que no cambia nada.
- **En la clase en vivo los dos grupos van en el MISMO selector**, con su
  `<optgroup>`: a la hora de dar la clase un plan compartido se da igual que uno
  propio — lo que cambia es quién lo edita, y eso es en el armador. Si los
  compartidos no llegan, se dice y **los propios se siguen ofreciendo**: quedarse
  sin plan en medio de la clase por eso sería peor.

Comprobado impersonando roles en SQL, 16 casos: el colega no ve nada antes de
que se lo compartan; después ve el plan y sus renglones pero editarlo, borrarlo,
borrarle un renglón y quitarse el compartido cambian **0 filas**; otra profesora
no lo ve hasta que se marca "todo el equipo"; un alumno no lo ve ni con eso;
compartirlo con un alumno se rechaza; `equipo_docente()` le da 3 a un profesor
(sin él) y **0 a un alumno**; y el colega sí puede duplicarlo entero.

**Al tocar `planes.html`, `js/plan-clase.js`, `js/posicion-valida.js` o el panel
del plan de la clase en vivo, correr `node herramientas/verificar-planes.js`**
(con el sitio en localhost:8777, playwright y `npm install chess.js@0.10.3`).
Comprueba que una posición que rompe a Stockfish **se rechace al guardarla y no
se mande nada a la base**, que la buena entre con su tipo, su FEN, su pregunta y
su orden, que la lección 5 se guarde como 4, y que subir un renglón **renumere
los dos** que se movieron. De compartir comprueba qué se MANDA (el plan abierto y
el profesor elegido, y que quitar filtre por **las dos** columnas), que sin nada
compartido el apartado no se destape, y que sobre un plan ajeno no se pinte ni un
botón que vaya a fallar —pero sí el de duplicar, y que la copia quede a nombre de
quien la hizo—. Sirve chess.js desde `node_modules`: sin él
`PosicionValida.motivo()` revienta y el armador deja de validar — que es justo lo
que la prueba viene a comprobar.

### Los 53 planes de arranque

`planes.html` nacía vacía, y una página vacía no se usa: el profesor entra, no
ve nada y se vuelve a la forma de siempre. Los planes de arranque son **53
clases listas para dar** —12 de finales, 5 de estrategia, 10 de apertura, 3 de
celadas, 16 de táctica, 5 de mates con nombre y 3 de mates en 1, 2 y 3—, con 303
renglones y 262 posiciones.

**NINGUNA POSICIÓN SE INVENTA.** Todas salen de bancos que este repositorio ya
verificó, y `herramientas/planes-semilla.js` es lo único que las arma:

| de dónde | qué sale |
|---|---|
| `cursos/protegido/data/el-mapa-de-los-finales.json` | 240 diagramas, 12 capítulos |
| `cursos/protegido/data/estrategia-en-el-final.json` | 6 diagramas |
| `js/aperturas-lineas.js` | las 40 líneas |
| `entreno/data/temas.json` | los ejercicios de Lichess |
| `entreno/data/mates.json` | mate en 1, 2 y 3 |

Inventar una posición es el error que este repositorio ya cometió una vez, con
una «Lucena» que no era Lucena. Y cada FEN vuelve a pasar por la **misma**
validación que hace la clase en vivo (`js/posicion-valida.js`) antes de entrar a
un plan: enterarse al sembrar cuesta una corrección; enterarse en clase cuesta la
clase.

- **Qué temas de táctica se siembran es una decisión editorial ESCRITA**
  (`TEMAS_QUE_SE_ENSENAN`), como `AREAS_DEL_CURSO` en los exámenes. `temas.json`
  trae 79 temas y sembrarlos todos daría 79 planes; elegirlos por «el que tenga
  más ejercicios» tampoco sirve, porque casi todos tienen 100 y tener muchos no
  hace a un tema didáctico.
- **La chuleta de cada renglón lleva la solución**, y eso está bien: el panel del
  plan solo lo ve el profesor, como el PDF y la lección de curso. No hay ningún
  lugar donde el alumno la lea.
- **La chuleta de un final se arma con `jugadas[].san`, NO con el campo
  `linea_es` del banco.** Ese campo es texto suelto y tiene capturas escritas sin
  la x: en «Retrasando la captura» dice `Ra5` donde la jugada de verdad es
  `Rxa5`. Como nunca fue más que texto, no falló nada en meses — pero puesto en
  la chuleta es lo que el profesor lee en voz alta delante de la clase, y no se
  puede jugar.
- **Una celada que termina en mate se siembra UNA JUGADA ANTES**, con la chuleta
  diciendo cuál remata. Dos razones: la posición final no tiene jugadas legales y
  no entra al tablero de la clase, y sembrarla sería enseñarles el mate ya
  puesto en vez de darles algo que encontrar.
- Los planes llevan la marca `· AI` en el título, y el SQL que genera el script
  los borra por ahí antes de sembrar: **se puede volver a correr sin duplicar** y
  sin tocar los que el profesor armó a mano.
- La salida (`herramientas/planes/`) **no se commitea**: se regenera con el
  script. Lo que vive en el repositorio es cómo se arman.

**Al tocar el generador o cualquiera de esos bancos, correr `node
herramientas/planes-semilla.js && node
herramientas/verificar-planes-semilla.js`** (necesita `npm install
chess.js@0.10.3`; no hace falta navegador ni red). Comprueba las cuatro cosas que
se rompen calladas: que ninguna posición sembrada la rechace la regla de la clase
en vivo —corriendo **la del propio `js/posicion-valida.js`**, no una copia—, que
**la solución escrita en cada chuleta se pueda jugar de verdad** (1.224 jugadas
con chess.js), que lo que promete mate sea mate, y que cada posición de apertura
salga de jugar su línea (o la de justo antes del mate, con su remate
comprobado). Un plan vacío, repetido o con el orden con huecos también salta.

**Se siembran a nombre de un profesor** (`PROFESOR_ID`, la variable de entorno
del script) y desde ahí se reparten: marcándolos «con todo el equipo docente» en
`planes.html` los ve el equipo entero, incluido quien entre después. Resembrarlos
por profesor ya no hace falta, y no conviene: serían 53 copias que se van
separando a la primera corrección.

### Los planes en carpetas, por libro

Con las 332 sesiones de los libros, «Tus planes» era una lista de 335
renglones: encontrar uno era bajar y bajar. Pedido del 5/12/2026: ordenarlo
para no tener que buscar tanto.

- **`PlanClase.agrupar()` (en `js/plan-clase.js`) es la única que decide las
  carpetas**, y la usan las tres pantallas que listan planes: `planes.html`
  (carpetas plegables), el selector de la clase en vivo (un `<optgroup>` por
  libro) y la temporada (el mismo orden). Un título «Libro · tema» va a la
  carpeta «Libro» cuando hay **al menos tres** que empiezan igual: así sirve
  también para los planes que un profesor nombre de esa forma, y dos sueltos
  no hacen una carpeta de dos.
- Adentro, **el plan de entrenamiento primero** y los temas con el número
  leído como número (`Intl.Collator` con `numeric`): por orden de texto, «10.»
  quedaba antes de «9.». El renglón dice solo el tema; el nombre del libro ya
  está en la carpeta.
- **Las marcas « · LB» y « · LC» se quitan al mostrar**, como « · AI»
  (`tituloVisible`): se guardan porque son las que usan los scripts para
  volver a sembrar sin tocar lo demás.
- El buscador sale desde ocho planes. No importan las tildes, busca también
  por el nombre del libro, abre las carpetas donde hay algo y dice cuántos
  coinciden. Lo que abre la búsqueda no se recuerda: al borrarla, cada carpeta
  vuelve como estaba. **La carpeta del plan abierto sigue abierta** al volver a
  pintar la lista, cosa que pasa después de cada cambio; si se cerrara, se
  perdería de vista el plan que se está editando.

Lo revisa `verificar-planes.js` («Los planes de un libro, en su carpeta»).
Rompiendo el orden numérico a propósito, salta.

### Las sesiones de entrenamiento de los libros, para el Profe Oscar

Pedido del 4/12/2026: con los libros de la plataforma, sesiones de
entrenamiento **completas** por cada tema —con calentamiento, ejercicios para
practicar y todo lo necesario para dar la clase— a nombre del Profe Oscar.
`herramientas/libros-planes.js` las arma (332 planes, unas 3.600
posiciones) y escribe `herramientas/planes/libros.sql` (no se commitea).

- **Todas las sesiones siguen el MISMO guion**, escrito en su primer
  renglón con los minutos: 1. Calentamiento · 2. La idea (la lección del
  curso, lo que dice el libro y el ejemplo) · 3. Práctica guiada · 4. Práctica
  individual · 5. Juego temático · 6. Cierre y tarea. Cada parte empieza con
  una nota que dice cómo darla. Igual en todas, para que el profesor sepa
  dónde está en cualquier plan. Los cuentos de Peonita tienen su guion de 45
  minutos (calentamiento, el cuento, lo que aprendemos, ¡a jugar!, cierre).
- **Una sesión por tema de cada libro**: una por lección en «Rompe el
  estancamiento», «Ganar con poco», «Ideas que ganan partidas», «Cambiar o no
  cambiar», «Estrategia en el final», «Partidas modelo» y «Desequilibrios de
  material»; por bloque en «Una clase al día»; por tema y nivel en «Mide tu
  fuerza» (18 × 3); por categoría en «Ponte a prueba», y por capítulo en los
  tres cuentos (solo los capítulos con alguna posición que la clase en vivo
  acepte: un tablero con un rey solo no entra). Más repasos con los mixtos o
  los ejercicios de examen y, por libro, **un plan de entrenamiento por
  semanas** (dos sesiones por semana, en orden).
- **De dónde sale cada posición**: los ejemplos y la práctica guiada, del
  libro (`material/<libro>/banco.js`, ya comprobados con Stockfish), con los
  ejercicios del tema de la lección primero; la práctica individual, de los
  ejercicios de Lichess del mismo tema (`entreno/data/temas.json`); el
  calentamiento, un mate en una y uno en dos de `entreno/data/mates.json` (sin
  los seis primeros, que usa la semilla) y una táctica del nivel 1 de «Mide
  tu fuerza». **Nada se repite entre sesiones**, y las de «Mide tu fuerza» se
  arman PRIMERO: si los calentamientos se servían antes, se comían el nivel 1
  y seis temas se quedaban sin sesión.
- **La lección del curso se busca por su TÍTULO en el HTML del curso**,
  contando los `<details>` como la clase en vivo (`detallesDeLeccion()`), y no
  por la posición en el JSON: en «Partidas modelo» los exámenes son
  `<details>` entre las lecciones, y en «Rompe» o «Ganar con poco» hay
  lecciones sin tablero. El `<summary>` de «Partidas modelo» trae los
  jugadores en un `span.cp-sum`, que no es parte del título.
- **La solución nunca la corta el tope de 500 caracteres** de la chuleta:
  la pregunta se acorta antes de juntar, y una línea de más de doce jugadas
  sueltas termina en «(la línea sigue en el curso)». Un ejercicio de evaluar,
  sin jugadas, dice «Respuesta:» y no «Solución:».
- Se siembran a nombre del Profe Oscar (`PROFESOR_ID`, la cuenta con rol
  profesor) para que los pueda editar y compartir; se borran y se vuelven a
  sembrar por la marca « · LB», que no choca con « · AI» ni con « · LC».
- **Y una copia propia a cada profe de `PROFESORES`** (pedido del 5/12/2026:
  «también a los demás profes»). Aquí no sirve compartir, como con los 53 de
  arranque: **las academias son privadas** y «con todo el equipo docente»
  desde la cuenta de Oscar solo le llegaba a Sebastián Mora, el único de su
  academia; los otros once están en otras. Se paga lo que ya se sabía de las
  copias (se separan si uno edita las suyas), pero se resiembra a todos con
  una sola corrida del flujo. Quedan fuera Campeones y Profe Prueba, que no
  son cuentas de una persona. Un profe nuevo se agrega a la lista y se vuelve a
  correr el flujo. El SQL se arma una vez para `PROFESOR_ID` y el cargador
  cambia ese id por el de cada profe; el verificador revisa que la lista no
  repita a nadie y que cada id sea un uuid (probado repitiendo uno: salta).

**El SQL pesa unos 2 MB**: más de lo que acepta de una vez el `execute_sql`
del conector de Supabase (y la API de administración, que es la misma). Se
parte en pedazos de unos 400 KB (cada pedazo con planes enteros; el primero
lleva el `delete` de la marca) y se aplican en orden.

**Se cargan con el flujo «Planes de los libros»**
(`.github/workflows/planes-libros.yml`, solo a mano con «Run workflow»): arma
el SQL, corre `verificar-libros-planes.js` (si falla no carga nada) y
`herramientas/libros-planes-cargar.js` manda los pedazos por la API de
administración con el secreto `SUPABASE_ACCESS_TOKEN`, el mismo del despliegue
de funciones. Va por ahí y no por la página porque la RLS de `planes_clase`
solo deja escribir al profesor dueño. Al final cuenta, profe por profe, los
planes y renglones con la marca y falla si a alguno no le quedaron los que se
generaron. Si un pedazo
falla a la mitad quedan los anteriores; volver a correr el flujo lo deja bien,
porque el primer pedazo borra todo lo de la marca. Después de cambiar el
generador, se vuelve a correr el flujo.

Lo revisa `verificar-libros-planes.js` (sin navegador: arma los planes en
memoria): la regla de `js/posicion-valida.js` sobre cada posición, cada
solución jugada con chess.js (y el mate, que sea mate), que ninguna quede
cortada, que cada renglón de lección abra la lección con ese título (contada
como la clase en vivo), que cada sesión traiga sus seis partes con 3
calentamientos, 2 o más guiadas y 3 o más individuales, que ningún
calentamiento se repita, y que cada libro tenga su plan de entrenamiento con
sesiones que existen. Probado rompiéndolo: corrida la lección en uno, salta en
todos los renglones.

## Las sesiones intensivas: una sola manera de ganar, y comprobada

Se pidió una sesión intensiva de finales con unos diez ejercicios en los que
la ventaja sea poca pero suficiente para ganar aunque el rival juegue bien, y
en los que el alumno tenga que entender cada jugada: cálculo preciso y
justificado. Después, otras iguales de estrategia, táctica, aperturas y medio juego. Cada una es un plan de clase
más, de quien administra como los de arranque, así que se da desde
`planes.html` y la clase en vivo sin nada nuevo:

- «Finales · Sesión intensiva: ganar con poca ventaja»
  (`herramientas/sesion-finales-intensiva.js`): diez finales de «El mapa de
  los finales», ocho de peones y dos de torre.
- «Estrategia · Sesión intensiva: conservar una ventaja pequeña»
  (`herramientas/sesion-estrategia-intensiva.js`): nueve partidas reales de
  «Una clase al día» y un ejercicio de «Ganar con poco», de lo técnico (qué
  cambiar, el caballo sin casillas, el alfil malo, las dos debilidades) al
  medio juego (alfiles de distinto color, sacrificios posicionales).
- «Táctica · Sesión intensiva: calcular hasta el final»
  (`herramientas/sesion-tactica-intensiva.js`): diez combinaciones de la base
  abierta de Lichess de Entrenamiento (`entreno/data/temas.json`), varias de
  partidas entre maestros, que parten de material igualado y en las que CADA
  jugada propia de la línea es la única que gana: no alcanza con ver la
  primera.
- «Aperturas · Sesión intensiva: castigar el error de la apertura»
  (`herramientas/sesion-aperturas-intensiva.js`): diez posiciones de las
  jugadas 8 a 15 de partidas reales de «Una clase al día» (Fischer–Najdorf,
  Deep Blue–Kasparov, Byrne–Fischer, Marshall…) en las que el rival se
  equivocó y una sola jugada lo castiga. Cinco de 1.e4 y cinco de 1.d4 y 1.c4,
  cada una de una apertura distinta.
- «Medio juego · Sesión intensiva: atacar, defender y convertir»
  (`herramientas/sesion-medio-juego-intensiva.js`): diez posiciones de las
  jugadas 16 a 30, con las damas en el tablero, de partidas de «Una clase al
  día» (Tal–Andersson, Short–Beliavsky, Gereben–Geller…): cuatro de ataque
  (sacrificios en h7 y g7, la torre que cambia de fila, el peón contra la
  pieza clavada), cuatro de defender o contraatacar con tiempo y dos de
  convertir (simplificar cuando se gana). La diferencia con estrategia es a
  propósito: allá la ventaja es de posición y chica; acá hay piezas
  atacando y la jugada se calcula.

Lo que comparten (leer el banco, la chuleta, el SQL) está en
`herramientas/lib/sesion-intensiva.js`; cada sesión es un archivo con sus diez
ejercicios, sus textos y sus umbrales. El motor y el verificador las
encuentran solas por el nombre (`sesion-*-intensiva.js`), así que una sesión
nueva no se anota en ningún otro lado (el generador sí va en `ANTES` del
corredor).

- **Las posiciones se eligieron por lo que el motor dice de ellas, no por el
  título.** En finales, de dieciocho candidatas se descartaron las que se
  ganan con casi cualquier jugada (el peón pasado alejado, el peón pasado
  defendido, alfil y peón contra caballo…): una posición donde todo gana no
  entrena el cálculo. En estrategia, de unas 150 de los bloques de piezas,
  peones, estructuras y juego posicional de «Una clase al día» quedaron las
  que tienen UNA jugada que conserva la ventaja con todas las demás debajo, y
  se descartaron las que en realidad son una combinación (un ataque doble de
  caballo, un sacrificio sobre h2): en una sesión de estrategia, una táctica
  enseña otra cosa. En táctica, de 467 candidatas (sin mates,
  tres jugadas propias o más, material parejo, rating 1500-2300) quedaron 364
  con una sola primera jugada; se eligieron diez de temas distintos en las que
  también las jugadas siguientes son únicas (desviación, jugada tranquila,
  jugada intermedia, ataque descubierto, ensartada…). En aperturas se
  pasaron por el motor las 35 897 posiciones de las jugadas 6 a 15 de las
  1989 partidas de «Una clase al día»: 125 tenían una sola jugada por encima
  de +1,2 (con la segunda en +0,4 o menos) y el maestro la había encontrado;
  46 eran de partidas con su apertura nombrada en el banco (las de las
  primeras lecciones no la traen, y no se le pone nombre a ojo), y de esas se
  eligieron diez de aperturas distintas. En medio juego, de los bloques de
  ataque al rey, enroques opuestos, centro, columnas y sacrificios
  posicionales salieron unas 24 000 posiciones de las jugadas 16 a 30 con las
  damas en el tablero y material parejo; 288 tenían una sola jugada por
  encima de +1,2, y se descartaron las recapturas obligadas (una sola jugada
  buena porque el rival acaba de comer no enseña nada) y las partidas sin
  nombres en el banco.
- **En aperturas, la posición sale de una PARTIDA, no de un ejercicio.** La
  fuente `ucdp:<partida>@<medias jugadas>` (por ejemplo `ucdp:ml309-1@18`)
  juega las primeras jugadas de la partida y da lo que siguió como línea. La
  nota de cada ejercicio empieza por «Cómo se llegó», con la apertura que
  trae el banco y sus jugadas desde el principio, porque en una apertura el
  error se entiende por el camino; el verificador juega esas jugadas y exige
  que lleguen a la posición. Lo que la nota cuenta de cómo terminó cada
  partida (quién ganó, en qué jugada) se miró en el `resultado` y las
  jugadas del banco. En medio juego la nota no trae «Cómo se llegó»
  (`conLlegada` apagado): treinta jugadas de apertura no dicen nada de la
  posición de la jugada 25.
- **Cada ejercicio son dos renglones**: la posición, con la chuleta (tiempo,
  línea, únicas y trampas, en los 500 de la base; lo que se recorta son las
  trampas, nunca la línea), y la nota «El cálculo», con el porqué de cada
  jugada y la refutación de cada trampa. Arriba va el método de la sesión
  (pensar en papel, defender en voz alta, el profe hace de rival, jugarla
  contra el motor) y al final el cierre, una idea por ejercicio. En
  estrategia, la nota termina con la partida de donde sale, **tal como la
  dice el banco**: no se escribe a mano quién ganó ni un año que el banco no
  trae.
- **Nada de lo que se afirma se cree a ciegas.**
  `node herramientas/sesion-intensiva-motor.js <finales|estrategia|tactica|aperturas|medio-juego>` (a mano,
  como `fichas-motor.js`: el CI no tiene Stockfish) comprueba que la posición
  sea buena al principio y al final de la línea, que cada «única» llegue al
  umbral `gana` y ninguna otra jugada legal pase de `noGana`, que lo que dice
  «también gana» gane, y que cada trampa con su refutación quede en tablas,
  sin la ventaja («escapa») o con la ventaja del rival («pierde»). Cada
  veredicto guarda el umbral con que se dio.
  - **Finales: gana +3, no gana +1.** Sin tablas de finales, un final de torre
    ganado da ~+5 y uno de peones ~+35, y las tablas 0,00; el hueco entre +1 y
    +3 no se da por bueno ni por malo.
  - **Táctica: igual que finales (+3 y +1).** La trampa que «no gana nada»
    es la de «tablas» del motor (entre −1 y +1), con otra palabra en la
    chuleta, porque en una combinación lo que se pierde es la ganancia.
  - **Aperturas y medio juego: gana +1, no gana +0,5.** El error de
    apertura, o la jugada única del medio juego, deja una ventaja de uno a
    tres peones, no un final ganado. Se cuenta también
    «rival» (el rival queda mejor, −0,5 o menos) y «escapa».
  - **Estrategia: gana +0,7, no gana +0,6.** Son ventajas de posición, no
    finales ganados: los números son chicos a propósito, y por eso la única
    exige que TODAS las demás jugadas queden debajo. Alekhine–Yates lleva los
    suyos (+0,5 y +0,1): la ventaja es la más chica de la sesión (algo más de
    medio peón) pero 33.d4 es igual de única, con todas las demás en igualdad
    o peor, y la nota lo dice.
  Al revisarlo aparecieron dos errores en el texto: en finales decía que
  9.b8=D+ era la única del ejercicio de Duras, y 9.b8=T+ también gana; en
  estrategia decía que tras 45...f3? de Saidy–Fischer la ventaja «pasaba al
  blanco», y solo se escapa (−0,6). Se corrigieron los dos.
- **El texto no puede decir más que los datos.**
  `verificar-sesiones-intensivas.js` lee cada «N.jugada! ÚNICA» (o
  «N...jugada! ÚNICA», de las negras) y cada «N.jugada?» escritos en las notas
  y exige que estén entre las únicas y las trampas, con su veredicto bueno del
  motor para la misma posición, la misma refutación y el mismo umbral.
  Corregir la nota sin los datos dejaría una afirmación que el motor nunca
  miró. También vuelve a leer cada banco por su cuenta (no con el código que
  arma la sesión), juega cada línea, trampa y chuleta con chess.js y pasa la
  posición por la regla de «Al tablero».
- El SQL (`herramientas/planes/sesion-<nombre>-intensiva.sql`) borra el plan
  por su título exacto y lo vuelve a sembrar. No lleva la marca «· AI» de los
  de arranque a propósito: el SQL de `planes-semilla.js` borra por esa marca y
  se lo llevaría. **Desde Claude, el borrado pide una confirmación aparte y se
  cancela solo**: la primera vez se sembró insertando directo (el plan todavía
  no existía), en dos tandas de renglones, y se comprobó con una huella md5 de
  los renglones contra el JSON.

## La bitácora: lo que el profesor observa, donde lo observa

Hasta ahora lo único que el profesor podía escribir de un alumno era
`class_sessions.notes`: **un `<input>` de una sola línea, por clase entera y sin
alumno**. No había dónde poner "a Sofía le cuesta el final de torre, revisarlo en
dos semanas", que es la materia prima del seguimiento — y sin eso, ni el plan de
la clase siguiente sabe qué repasar ni el informe a la casa tiene qué explicar.

`public.notas_alumno` es una fila por observación (alumno, profesor, texto,
etiqueta, `compartida`). Se escribe desde dos lugares y se lee desde tres, así
que la lógica vive en **`js/notas-alumno.js`** y no en ninguna de las páginas:

- **`sesion.html`**, con el botón **📝** de cada alumno conectado. Va ahí porque
  ese es **el momento en que se ve lo que hay que anotar**: si hay que esperar a
  volver a Informes, no se anota. En modo compacto (las últimas 5), colgando del
  panel de Alumnos, y solo lo ve el profesor — como el PDF y la lección de curso.
- **`informes.html`**, bloque "📝 Bitácora" del informe individual, que es cuando
  se repasa.
- Y de solo lectura, el **propio alumno**, en su página de Informes.

### La nota lleva la clase y la posición

Desde la clase en vivo, la nota queda en la clase donde se escribió
(`notas_alumno.class_session_id`) y puede llevar la posición del tablero
(`notas_alumno.fen`), que se dibuja con la nota —en la clase y en Informes—
sin chess.js ni tablero: con las casillas y piezas del tablero elegido
(`diagrama()` en `js/notas-alumno.js`). Que la clase sea de quien firma lo
revisa el trigger `notas_alumno_clase_propia`, y la forma de la posición un
CHECK. Cómo se anota desde la clase, en «Notas rápidas desde donde se mira»
(clase-en-vivo.md).

### Quién ve qué lo decide la base

- **Aislada por profesor, igual que `tareas` y `class_sessions`**: un profesor ve
  las notas que ÉL escribió, no las de un colega que comparte el mismo alumno.
  Quien administra ve todas, como en `tareas` — la regla permanente de que todo
  lo de los profesores vale para quien administra, con su alcance.
- **El alumno solo ve las que tienen `compartida = true`** (misma idea que
  `training_plans.shared`) y **no puede escribir ninguna**: no tiene política de
  insert, update ni delete. Por eso su vista **no le pinta ni un botón**:
  ofrecerle "compartir" o "borrar" no rompería nada — la base los rechaza— pero
  el fallo lo descubriría él.
- **El insert exige `profesor_id = auth.uid()` SIEMPRE**, `is_admin` incluido:
  nadie firma una nota con el nombre de otro.
- **`proteger_notas_alumno()`** (mismo patrón que `proteger_tiempos_de_presencia()`:
  `new := old` y después solo lo que puede moverse) revierte `alumno_id`,
  `profesor_id` y `created_at`, y pone `updated_at` con el reloj del servidor.
  Sin eso, una nota se podía mudar de alumno con un update.
- A `anon` se le revocan los permisos de tabla, como en `formularios`.

Comprobado impersonando roles en SQL, 15 casos: el profesor escribe sobre su
alumno y no sobre uno ajeno, no firma como otro; **una colega que comparte el
mismo alumno recibe cero filas**; el alumno no ve la privada, sí la compartida,
y sus intentos de editarla o borrarla cambian **0 filas**; el trigger revierte la
mudanza de alumno y la fecha regalada.

### El bloque del alumno solo aparece si hay algo

`montarLectura()` devuelve cuántas pintó y la página esconde el bloque entero
cuando son cero. Un bloque que diga "tu profesor no te ha escrito nada" es ruido
en todas las visitas menos una — la misma lección del cartel de instalar la app.
Y si la consulta **falla**, se dice: una bitácora vacía y una que no se pudo leer
se ven igual y son cosas muy distintas.

### De la nota a la tarea, sin copiar nada

Cada nota trae **"📋 Convertir en tarea"**, que lleva a
`tareas.html?alumno=<id>&nota=<id>`: marca ese alumno y pone el texto en "Nota
para el alumno". Observo, asigno. Dos detalles que no son de estilo:

- **El texto NO viaja en la dirección, solo el id.** `tareas.html` lo lee de la
  base, que ya se lo deja leer a quien la escribió. Una dirección con lo que el
  profesor anotó de un alumno queda en el historial del navegador, y esa nota
  puede ser privada.
- **El título no se toca.** Lo propone la página desde el renglón elegido;
  pisarlo con la etiqueta de la nota dejaría al profesor corrigiendo a mano un
  campo que antes salía bien.

### Del informe a la tarea, con el renglón armado

La tarjeta del tipo más flojo en Informes lleva a
`tareas.html?alumno=<id>&material=tipos&recorte=balanza&cantidad=10`, y
`desdeElInforme()` (en `js/tareas.js`) deja el primer renglón armado: el
material, el recorte, la meta en cantidad y el número. Al alumno lo marca
`desdeLaBitacora()`, como siempre.

- **Solo se toma lo que el renglón ofrece.** Un material o un recorte que no
  existe se ignora sin decir nada (queda «— todo —»), y la cantidad respeta el
  tope del recorte: `?cantidad=300` de un tipo con 80 queda en 80.
- Lo que viaja no es privado (una herramienta, un recorte y un número), así
  que puede ir en la dirección, a diferencia del texto de una nota.
- `agregarRenglon()` devuelve la promesa de su `refrescarRenglon()` y el
  arranque la espera: si no, la primera carga de recortes (la del material por
  omisión) podía terminar DESPUÉS de la de `tipos` y dejar en el selector los
  recortes equivocados.
- `verificar-tareas.js` (4 ter) prueba el renglón armado, el tope, el recorte y
  el material que no existen.

### Detalles que ya costaron una vez

- **Que la nota esté compartida va ESCRITO** ("👁️ La ve el alumno"), no solo con
  otro color: la misma regla de los gráficos de Informes y de las barras del
  diagnóstico.
- **Borrar pide confirmación en el propio botón**, no con un diálogo del
  navegador: una nota se escribe en medio de una clase, desde el celular, y ahí
  el diálogo tapa la pantalla.
- **Las clases de CSS van escritas enteras**, nunca armadas con una expresión
  regular sobre `className`: el CSS se compila leyendo el código, así que una
  clase a medias no se escribe en la hoja y no pinta nada, sin dar ningún error.
- **El panel se monta entero al cambiar de alumno**, en vez de ir actualizando la
  lista: así no hay que acordarse de limpiar lo del anterior, que es justo el
  descuido que dejaría al profesor escribiendo sobre quien no era.
- El texto de una nota y el nombre de un alumno **los escribe una persona**, así
  que van siempre por `textContent` — la misma regla que ya sigue
  `renderStudentsList()`.

**Al tocar `js/notas-alumno.js`, el bloque de Informes, el botón de la clase en
vivo o el enlace a Tareas, correr `node herramientas/verificar-notas.js`** (con
el sitio en localhost:8777 y playwright). Existe porque todo lo que se rompe acá
se rompe callado: una nota mandada con el `alumno_id` equivocado queda en la
ficha de otro y la pantalla se ve perfecta. Comprueba qué se MANDA al guardar
(alumno, autor, texto, etiqueta y la marca de compartir), que compartir lo diga
con todas las letras, que el enlace a Tareas lleve el id y **no el texto**, que
cambiar de alumno traiga su bitácora y suelte la del anterior, que al alumno no
se le pinte ningún botón, y que su bloque **se vea de verdad** con una nota
compartida y **no se destape** sin ninguna (se mide el `display` que calcula el
navegador, no la clase). Su Supabase de mentira **filtra de verdad por `eq`**:
uno que devolviera siempre la tabla entera daría por buena una página que mezcla
las notas de dos alumnos.

## Mi cuaderno: lo que el alumno guarda y anota él

La bitácora es del profesor: él la escribe y decide qué le comparte. El
alumno no tenía un lugar suyo para anotar «esto no lo vi» sobre una posición.
**«📓 Mi cuaderno»** (`cuaderno.html`, tarjeta en «Tu cuenta» del panel del
alumno) es ese lugar.

- **Se guarda al terminar un ejercicio**: el final de
  `EjercicioTablero.fin()` (Temas y Mates) lleva «📓 Guardar en mi cuaderno»
  si la página carga `js/cuaderno.js`. Guarda la posición de arranque, la
  línea que se jugó, de dónde salió («Mates · Mate en 2») y la dirección para
  volver. También se puede **pegar un FEN** en la página. Antes de guardar, se
  comprueba con chess.js y `PosicionValida` (sin reyes no se guarda, y se dice
  por qué).
- **La ventana pide título, nota y quién la ve** («Solo yo» o «Yo y mi
  profe»). Es `Avisos.formulario`, que para esto aprendió el campo
  `textarea` (con su `max`, el mismo tope de la base).
- **La tabla es `public.cuaderno`** (migración `20261004051951`):
  - La escribe, la cambia y la borra solo su dueño. El profe, quien
    supervisa y administración solo LEEN, y solo lo `compartida`, con el
    alcance de siempre (`interno.alumnos_de`, `supervisados_por_mi`,
    `is_admin`). Con el acceso vencido no se escribe (las restrictivas
    `exige_acceso`, como el resto de lo que escribe un alumno).
  - **Una posición se guarda una vez** (índice único `alumno_id, fen`). Si se
    guarda otra vez la misma, la ventana se abre con lo que tenía y se cambia
    por su id. La búsqueda previa va con `alumno_id` = el propio: a un profe
    la RLS también le muestra las compartidas de sus alumnos, que no son
    suyas.
  - `enlace` solo acepta una dirección del sitio (un CHECK con la forma
    `carpeta/pagina.html?…`), porque se pinta como enlace. Hasta 500
    posiciones por alumno (trigger) y textos con tope (CHECK). El trigger
    `cuaderno_al_cambiar` pone `updated_at` y no deja cambiar el dueño.
  - Probado impersonando roles, con filas revertidas: el dueño ve y escribe
    lo suyo; otro alumno no ve nada ni puede cambiar o borrar; el profe no ve
    lo no compartido y, compartido, lo ve pero no lo cambia; un profe ajeno no
    ve nada; el duplicado, el enlace a otra página y una fila a nombre de otro
    se rechazan; `anon` no tiene permiso.
- **La página pide de a 30** (`range`, con su «Ver más») y **busca en la
  base** (`ilike` en título, nota y origen). Lo que se escribe en el buscador
  se limpia de comas, paréntesis y comodines, que romperían o ensancharían el
  filtro de PostgREST.
- **El profe lo ve desde el informe del alumno**: debajo de la bitácora,
  «📓 Su cuaderno: N posiciones que te compartió →» (se cuenta con `head`, sin
  bajar nada) abre `cuaderno.html?alumno=<id>`, en solo lectura: sin agregar,
  editar ni borrar. Un `?alumno=` que no tiene forma de id se ignora.
- Lo prueba `verificar-cuaderno.js`: la lista, la búsqueda limpia, la posición
  rota que no se guarda, lo que se inserta, borrar por id, la vista del profe
  y el botón del final del ejercicio (que cambia la suya por su id).

## Exámenes: acá se ejecuta y se demuestra, no se practica

`examenes.html` (armar y ver) y `examen.html?id=…` (rendir) son la otra mitad
de Tareas, y la diferencia no es de grado:

| | Tareas | Exámenes |
|---|---|---|
| qué mide | que lo haga | que lo sepa |
| intentos | los que quiera | **uno por pregunta** |
| ayuda | pistas, deshacer, repaso espaciado | ninguna |
| avance | se llena solo con lo que entrena | se rinde de una vez, con reloj |
| resultado | una barra | **una nota**, ponderada por dificultad |

Una tarea dice "resuelve 10 de ataque doble" y el alumno los hace cuando
quiera, con las pistas que quiera. Un examen le pone 10 preguntas delante, con
reloj, y cada una se contesta una sola vez.

### Lo que NO puede pasar, y dónde se impide

Todo lo que sostiene un examen se rompería callado si viviera en el navegador,
así que nada de esto vive ahí:

- **La respuesta correcta no llega nunca al alumno.** Vive en
  `examen_items.clave`, y esa tabla **no tiene política de select para él** —
  ni siquiera para sus propias preguntas, porque la clave viaja en la misma
  fila. Lo que ve se lo sirve `examen_para_alumno()`, que arma el JSON
  **columna por columna**: un `select *` de ahí se llevaría la clave, y es
  justo el descuido que esa función existe para hacer imposible. Comprobado
  impersonando roles en SQL: leer `examen_items` directo le da **0 filas**, y
  el JSON de su examen no contiene ni `clave`, ni `correcta`, ni `casillas`,
  ni `jugadas`. **Tampoco la explicación** (`visible.explica`), desde el
  04/12/2026 (migración `examen_para_alumno_sin_explica`): es la corrección
  que lee el profesor en el informe, y en las preguntas de táctica dice «La
  solución: …». La función mandaba `visible` entero, así que la página no la
  pintaba pero viajaba en la red: 4170 preguntas de los exámenes de rango la
  llevaban. `verificar-mide-tu-fuerza-examen.js` revisa que la última
  definición de la función siga quitándola.
- **El ejecutor tampoco carga el banco.** Las preguntas se COPIAN al examen al
  crearlo, así que `examen.html` no necesita `diagnostico-items.js` — si lo
  cargara, el alumno se bajaría las 301 respuestas junto con su examen.
- **Una sola oportunidad la hace cumplir el UNIQUE de `examen_respuestas`**, no
  un `if`: dos pestañas mandando a la vez no pueden colar dos. Y esa tabla no
  tiene política de insert ni de update — solo escribe `responder_examen()`.
- **El reloj es del servidor.** `termina_at` lo fija `iniciar_examen()` con
  `now()`, y `responder_examen()` rechaza lo que llegue tarde. El alumno no
  puede escribir en `examenes` (no tiene política de update): comprobado, su
  intento de regalarse tiempo cambia **0 filas**. Volver a entrar **no
  reinicia** el reloj: cerrar y abrir la pestaña regalaría el tiempo entero.
- **El mínimo de un minuto por pregunta lo valida `crear_examen()`**, no la
  pantalla. Un mínimo que solo comprueba el navegador se salta desde la
  consola.
- **La nota se guarda, no se recalcula.** Es el acta del examen: recalcularla
  mañana, con un banco que cambió, daría otro número. Es la excepción a la
  regla de `cobros`/`tareas` —donde lo que se calcula no se guarda— y la razón
  es distinta: ahí el estado deriva de filas que siguen vivas; acá deriva de un
  banco que cambia.

### La nota pondera por dificultad

Cada pregunta vale su `peso` (1 a 5, que es la dificultad que ya traía el banco
del diagnóstico). `nota = 10 × puntos / puntos_posibles`. Acertar cinco fáciles
no es lo mismo que acertar dos difíciles, y se nota: en la comprobación, un
alumno que acierta la de peso 1 y la de peso 5 y falla la de peso 2 saca
**7,50**; por aciertos a secas habría sacado 6,67.

Lo que **no** alcanzó a contestar vale cero — eso es lo que significa que se le
acabó el tiempo— pero **cuántas de cuántas respondió se guarda aparte**
(`respondidas`/`total_items`) y el informe lo dice por separado: no es lo mismo
fallar diez que no llegar a verlas.

### Las preguntas no se inventan

Salen de bancos que ya estaban verificados, vía `js/examen-banco.js`:

- **`js/diagnostico-items.js`** — 301 preguntas, 9 áreas, peso 1-5, cuatro
  tipos (opción, opción con tablero, jugada, casilla). De acá salen las
  preguntas "sobre un tema de un curso": `AREAS_DEL_CURSO` dice qué áreas cubre
  cada curso, y es una decisión editorial escrita, no deducida. Un curso que no
  esté ahí **lo dice** en vez de devolver un examen vacío.
- **`js/arbitraje-items.js`** — 200 de reglamento. `examenes.html` no lo trae
  en el HTML: lo pide al elegir «Reglamento (arbitraje)» en un bloque
  (387 KB que antes bajaba cada visita) y, al llegar, borra la previsión,
  cuya clave son los bloques y no cambió. `verificar-examenes.js` comprueba
  que no venga antes y que las preguntas aparezcan igual.
- **`js/aperturas-lineas.js`** — las 40 líneas, para "ejecuta la italiana de
  una vez": el rival contesta solo y el alumno da sus jugadas **sin pistas y
  sin deshacer**. Es la misma línea que en `entreno/aperturas.html` se practica
  con ayuda y repaso espaciado; acá se demuestra.

- **`entreno/data/temas.json`** — los ejercicios de táctica de Entrenamiento
  («Ejercicios por tema»), tema por tema. Ver la sección siguiente.

- **`material/mide-tu-fuerza*/banco.js`** — los diez volúmenes del libro de
  tests «Mide tu fuerza», un test entero con el tiempo del libro, un nivel o el
  volumen. Solo los que puede bajar quien arma el examen. Ver «"Mide tu
  fuerza" en Exámenes» en `cursos-y-material.md`.

**Las opciones se barajan al armar el examen** y la clave guarda el índice ya
barajado, así que el número que queda en la base no dice nada por sí solo. Eso
tiene una trampa que el verificador vigila sobre 1.600 preguntas: si el
barajado mueve el texto y no el índice, **se califica mal el examen entero** y
nadie se entera — los alumnos reprueban y no hay ningún error.

Y `clave.correcta` se guarda como **texto**, no como número: en la base se
compara con `->>'opcion'`, que también es texto. Un número contra un texto en
jsonb da `false` siempre.

### La táctica de Entrenamiento como fuente de examen

«Táctica de Entrenamiento (por tema)» deja armar «10 de clavadas» o «5 de
mate del pasillo» con los mismos ejercicios de Lichess que el alumno practica
en `entreno/temas.html`. Antes, la táctica solo entraba como un área entera
del diagnóstico (96 preguntas, mezcladas), sin poder elegir el tema.

- **Se pide la primera jugada de la solución**, como pregunta `jugada`. En un
  ejercicio de Lichess esa jugada es la única que gana; la base ya calificaba
  este tipo (`clave.jugadas`, por casilla de salida y de llegada), así que no
  hizo falta ninguna migración. **Además vale cualquier jugada que dé mate**,
  igual que en Entrenamiento (`EjercicioTablero.esAcierto`): un mate nunca es
  una respuesta mala.
- **Qué temas entran**: los grupos Recomendado, Temas, Avanzado, Mates y Temas
  de mate. Las fases, los objetivos, la duración y el origen quedan fuera: no
  son un tema que se examine sino otra forma de cortar los mismos ejercicios.
  También queda fuera «Táctica de ataque» (los 148 de la casa): no traen
  rating y su dificultad habría que ponerla a ojo.
- **La dificultad sale del rating de Lichess**, en tramos de 400 (menos de
  1000 → 1; 1000-1399 → 2; 1400-1799 → 3; 1800-2199 → 4; 2200 o más → 5).
- **Una subpromoción no entra**: como la base califica por casillas, coronar
  dama donde había que coronar caballo contaría como buena.
- **El archivo pesa casi 2 MB** y se baja recién cuando el profesor elige esa
  fuente (`ExamenBanco.cargarTactica()`, que trae también chess.js y
  `comandos-tablero.js`). Mientras carga, el bloque dice «Cargando…», no «no
  hay preguntas». Al llegar se tira la previsión: se había calculado sin ellos.
- **El área del informe es el nombre del tema** («Clavada»), así que el
  desglose por áreas dice tema por tema cómo le fue.
- **La misma fuga que el libro y el reglamento, un poco más ancha**: las
  soluciones están en un archivo público (el alumno las usa para practicar).
  Un alumno podría buscar la posición dentro de ese archivo durante el examen,
  a pantalla completa, con el reloj corriendo y las salidas contadas. Queda
  anotado; esconderlo exigiría servir el banco desde la base como el del
  diagnóstico.
- `verificar-examenes.js` pasa a pregunta **cada uno** de los más de 5000
  ejercicios de esos temas y comprueba que la clave lleve la primera jugada,
  que toda jugada de la clave sea legal, que lo visible no traiga la solución,
  que el tema y la dificultad pedidos se respeten y que en un mate en uno
  valga cualquier mate. En la pantalla, que «Clavada» dé siete clavadas.

### Un examen se arma sumando bloques, como los renglones de una tarea

"10 de finales + 5 de reglamento + ejecutar la italiana" es **un** examen. Antes
salía de una sola fuente, así que para medir dos cosas había que poner dos
exámenes — y el alumno recibía dos relojes y dos notas de lo que para el
profesor era una sola prueba.

**La base ya lo aguantaba**: `crear_examen()` recibe las preguntas en un arreglo
y no le importa de dónde salió cada una. Lo único que había que cambiar era la
pantalla, que es la que armaba de una sola fuente.

- Cada bloque tiene su fuente, su recorte, su cantidad y su rango de dificultad,
  y dice cuántas preguntas hay para elegir. Los controles llevan el número del
  bloque en el id (`b1-fuente`, `b2-cantidad`), que es por donde los agarra el
  verificador.
- **Dos bloques pueden pedir del mismo banco**, y ahí está el error fácil: "10
  de finales" y "5 de finales" son dos bloques legítimos, y sin quitar las
  repetidas el examen llevaría la misma pregunta dos veces. El alumno la
  contestaría dos veces y **valdría doble en la nota**, con el examen viéndose
  perfecto. Se descartan por `banco/item_id` **y se dice cuántas se quitaron**,
  en vez de dejar el examen más corto de lo que el profesor pidió sin
  explicación.
- **Con un solo bloque no se ofrece quitarlo.** Un examen sin preguntas no
  existe, y un botón que va a fallar es peor que no tenerlo.
- El título propuesto nombra los dos primeros bloques y cuenta el resto
  ("Examen de Finales y reglamento y 2 cosas más"): encadenar cinco no se lee en
  la lista del alumno.
- El tiempo recomendado se calcula sobre **el examen entero ya armado**, con las
  repetidas fuera.

### Cuántas veces puede salirse de la pantalla lo decide el profesor

Eran tres siempre, escritas como una constante DENTRO de
`registrar_salida_examen()`: el mismo rigor para un quiz de práctica que para
una prueba de fin de curso. Ahora es `examenes.salidas_permitidas`, que elige
quien pone el examen.

- **La columna guarda cuántas salidas se PERDONAN, no el tope al que congela.**
  Es lo que el profesor está decidiendo ("le permito dos") y lo que la pantalla
  le dice al alumno ("te quedan dos"). El 2 por omisión es el comportamiento de
  siempre: perdona la primera y la segunda, y a la tercera congela.
- **NULL es "no congelar nunca"**: las salidas se siguen contando y van igual en
  el informe, pero el examen no se cierra solo. Es para un examen en el aula,
  con el profesor al lado, donde cerrarle la pantalla a un chico porque le entró
  una notificación es peor que anotarlo. En el formulario, `""` viaja como
  `null` y **no** como 0 — cero significa lo contrario, congela a la primera, y
  confundirlos le cerraría el examen en la cara al primer despiste.
- **El tope lo sigue haciendo cumplir el servidor**, igual que el mínimo de
  tiempo: `crear_examen()` valida el rango y `registrar_salida_examen()` lee el
  del examen. La pantalla solo elige.
- **La antesala y el aviso dicen el tope de ESE examen**, no un "a la tercera"
  escrito a mano: avisar de un margen que no se tiene es peor que no avisar. Y
  si el campo **no llega** (una versión vieja de `examen_para_alumno()`), la
  página asume el tope de siempre en vez de "no congela" — equivocarse hacia el
  aviso de más no le cuesta nada al alumno, hacia el de menos le cuesta el
  examen.
- **El informe del profesor dice el número Y el tope**: tres salidas en un
  examen que perdonaba cinco no es lo mismo que tres en uno que perdonaba dos, y
  el número solo no lo dice.
- Comprobado impersonando al alumno en una transacción revertida, los tres
  casos: con 0 la primera salida congela; con 2 quedan 2 avisos, después 1, y la
  tercera congela (idéntico a lo de antes); sin tope, cuatro salidas no congelan
  y **las cuatro quedan contadas**.

### El tiempo: recomendado o a mano, pero siempre el que se enseñó

El profesor elige entre **"Recomendado"** —lo calcula el sitio— y **"Lo elijo
yo"**. El mínimo de un minuto por pregunta lo sigue haciendo cumplir
`crear_examen()` en los dos casos.

**No hay ninguna IA detrás de la recomendación, y no la habría aunque se
quisiera**: este sitio no usa ningún modelo de lenguaje (la misma decisión que
`js/reporte-textos.js`, que ordena pero no resume). Es
`ExamenBanco.minutosRecomendados()`, una cuenta sobre lo que hay que HACER en
cada pregunta: leer cuatro frases (60 s), leer además una posición (90 s),
señalar una casilla (75 s) o calcular una jugada (120 s), estirado o encogido
por la dificultad (×0,7 en peso 1, ×1,3 en peso 5). Una línea de apertura se
mide por las jugadas que le tocan al alumno, a 30 s cada una — y **ahí no se
multiplica por el peso**, porque el peso de una línea ya se calcula a partir de
esa misma longitud en `deLinea()` y sería contar lo mismo dos veces.

- **Que una pregunta de opción media dé justo 60 s no es casualidad ni se puede
  bajar sin pensarlo**: es el mismo minuto por pregunta que exige el servidor.
  La primera versión usaba bases más cortas y el mínimo tapaba el cálculo casi
  siempre — el "recomendado" devolvía la cantidad de preguntas y nada más, o
  sea que no recomendaba nada, y en pantalla se veía perfecto. Lo encontró el
  verificador, no la vista.
- **El `Math.max` contra el mínimo no es una precaución de adorno.** Sin él, un
  examen de diez opciones fáciles recomendaría 7 minutos contra un mínimo de
  10: el sitio le propondría al profesor un número que su propio servidor
  rechaza. El verificador lo mide sobre más de 400 exámenes armados.

**Y lo que se enseña es lo que se manda, en las dos mitades.** Las preguntas se
sortean UNA vez, al cambiar cualquier parámetro del formulario (`prevision`), y
son las mismas que viajan al apretar el botón. Antes se volvían a sortear al
mandar, que es lo natural de escribir y deja el defecto de siempre: el número
que el profesor leyó estaría calculado sobre unas preguntas y el examen
llevaría otras. No falla nada y el tiempo simplemente no corresponde. Después
de mandar, la previsión se tira, o poner el mismo examen al grupo de la mañana
y al de la tarde mandaría exactamente las mismas preguntas.

**El campo de minutos se ve SIEMPRE**, también en "Recomendado", y ahí va de
solo lectura — no desactivado: un campo desactivado sale del recorrido del
teclado y quien no ve la pantalla no se enteraría de cuánto dura el examen que
está por mandar. Debajo va escrito de dónde salió el número ("18 min para estas
12 preguntas (9 de opción, 3 con tablero). El mínimo es 12."), y en modo manual
se sigue diciendo cuánto era lo recomendado.

### El antitrampa: dos avisos y al tercero se congela

**Ninguna página web puede impedir que alguien cambie de pestaña** — eso solo
lo puede una app instalada con permisos del sistema. Prometer más que eso sería
mentirle al profesor. Lo que sí se hace:

- se pide **pantalla completa** al empezar (si el navegador la niega, el examen
  se hace igual: negarle rendir por la configuración de su navegador sería
  castigarlo por otra cosa);
- se detecta cada salida (`visibilitychange`, `blur` y salirse de pantalla
  completa, que es la forma más cómoda de poner otra ventana al lado);
- **el conteo lo lleva `registrar_salida_examen()`, no la página**: un contador
  del cliente se pone en cero desde la consola;
- los **dos primeros avisos perdonan** —una notificación del celular no puede
  costar el examen entero— y **al tercero se congela** y se califica con lo que
  llevaba. Solo el profesor lo reabre.
- **El profesor se entera en su panel**: «Lo urgente» cuenta sus exámenes
  congelados que todavía no vencen, y en `examenes.html` van primero (ver
  «El panel de quien da clase» en `paneles.md`).
- **Las salidas van SIEMPRE en el informe**, aunque no se haya congelado: tres
  salidas cortas siguen siendo un dato que quien lee tiene que tener.

Volver a abrir un examen congelado reinicia **el reloj y el contador de
salidas**. Lo segundo no es un olvido: dejándolo en tres, se volvería a
congelar en cuanto el alumno parpadeara, o sea que reabrirlo no serviría de
nada. Las respuestas que ya dio **sí se conservan** —`examen_respuestas` no se
toca— así que sigue desde donde quedó y no vuelve a contestar lo mismo.

Y un examen congelado **sí tiene informe para el alumno**: `examen_informe()`
acepta los dos estados terminados (`entregado` y `congelado`). Exigir solo
`entregado` le dejaba un error en pantalla justo a quien más falta le hace
entender qué pasó.

### El aviso al celular, y las dos trampas que tenía

Al asignar un examen sale solo un aviso push, igual que con las tareas
(`avisar_tarea_asignada`). El trigger es `avisar_examen_asignado` y ninguna de
las dos cosas que tiene distintas es un capricho:

- **Es un `CONSTRAINT TRIGGER ... DEFERRABLE INITIALLY DEFERRED`, no un `AFTER
  INSERT` de siempre**, porque `crear_examen()` inserta la fila de `examenes`
  **antes** que sus preguntas. Un trigger normal corre ahí en medio y contaría
  `examen_items` cuando todavía no hay ninguna: el aviso diría **«0 preguntas»**
  sin que nada fallara. Diferido corre al COMMIT, con las preguntas ya puestas.
  Está comprobado en una transacción revertida, de las dos formas: diferido dice
  «7 preguntas en 7 minutos», y disparándolo a mano antes de los items dice «0
  preguntas en 7 minutos», que es exactamente el fallo que se evita.
- **La etiqueta lleva el id del examen** (`'examen:' || new.id`), no es
  `'examen'` a secas. `sw.js` la usa como `tag`, y el `tag` hace que un aviso
  REEMPLACE al anterior de la misma etiqueta. En tareas eso no cuesta nada
  porque el aviso lleva a `/tareas.html`, donde están todas; acá lleva a
  `/examen.html?id=<uno>`, así que un segundo examen taparía el aviso del
  primero **y con él su único enlace**. El examen seguiría asignado y el alumno
  no se enteraría de ese: el fallo callado de siempre.

El enlace va **directo a rendirlo** y no a una lista, que es la otra diferencia
con las tareas: un examen tiene reloj y una sola oportunidad, así que buscarlo
entre otros es un paso de más.

**Reabrir también avisa**, con `avisar_examen_reabierto`, y es el momento en
que más falta hace: el alumno se quedó congelado a mitad del examen y no tiene
forma de enterarse de que ya puede volver a entrar — sin aviso tendría que ir
probando la página cada tanto.

- **Ese va como `AFTER UPDATE` normal, no diferido**, al revés que el de
  asignar: acá las preguntas existen desde hace rato, no se están insertando en
  la misma transacción.
- **Su `WHEN` es lo único que lo separa del ruido**: `old.estado is distinct
  from 'asignado' and new.estado = 'asignado'`. Sin él saltaría también cuando
  el alumno empieza su examen, cuando se le cuenta una salida y cuando lo
  entrega — un aviso en el celular por cada cosa que él mismo acaba de hacer.
  Comprobado en una transacción revertida: esos cuatro updates no disparan
  nada, y el quinto —el de reabrir, el mismo que manda `examenes.html`— sí.
- **Dice cuántas le faltan, y ese número NO sale de `examenes.total_items`**:
  al reabrir, esa columna se pone en null junto con la nota (es del cierre
  anterior), así que leerla daría siempre null y el aviso no diría nada. Se
  cuentan `examen_items` menos `examen_respuestas`. Comprobado: con 6 preguntas
  y 2 contestadas dice «te faltan 4 preguntas y tienes 12 minutos», y con una
  sola, «te falta 1 pregunta y tienes 1 minuto».
- **Lleva la MISMA etiqueta que el aviso de asignación** (`examen:<id>`), a
  propósito: así reemplaza al anterior en la bandeja en vez de dejar dos avisos
  del mismo examen, y el que se queda es el que dice la verdad.

### El informe, y qué ve cada quien

`examen_informe()` es **una sola función para los dos públicos**, y lo que
cambia es cuánto devuelve: al profesor le da la respuesta correcta y la
explicación de cada pregunta; **al alumno no**. Dos funciones se habrían
separado a la primera corrección, y la del alumno es justo la que no puede
equivocarse: enseñarle las respuestas convierte el banco en un juego de memoria
para el examen siguiente. Es la misma decisión de `nivel-de-arbitraje.html`.

Al terminar, el alumno ve **su nota y cómo le fue por área**, nunca las
respuestas. El profesor ve pregunta por pregunta, con qué contestó, cuánto
tardó y si no llegó a verla.

**El correo a la casa lo manda `informe-examen`, una Edge Function APARTE de
`informes-encargados`.** Podría haber sido una acción más de aquella, pero esa
es la que `pg_cron` dispara todos los días para todas las familias: meterle
mano por un botón nuevo habría puesto en riesgo el camino que ya funciona, y si
se rompiera no daría ningún error — simplemente dejarían de llegar los
informes. Quién puede mandarlo lo decide la RLS (lee el informe con el JWT de
quien llama), y `informe_enviado_at` se marca **después** de que Resend acepte.
El correo a la casa lleva en qué se equivocó, **no las respuestas correctas**.

**Esto pide desplegar la Edge Function `informe-examen`** (ya desplegada desde
esta tanda; se arma con `node herramientas/funciones-armar.js`). Si algún día
queda sin subir, el botón lo dice en pantalla en vez de dejar creer que salió.

### Lo que este diseño NO cierra

`js/diagnostico-items.js` y `js/arbitraje-items.js` **siguen siendo archivos
estáticos que cualquiera con sesión puede leer**, porque los usan el
diagnóstico y el examen de arbitraje. Un alumno decidido puede buscar ahí la
pregunta que tiene delante. Lo que este diseño quita es lo fácil: su examen no
trae las respuestas, el ejecutor no carga el banco, y con pantalla completa y
un minuto por pregunta buscar entre 301 no sale gratis. Cerrarlo del todo
pediría servir los bancos desde una función con RLS, y eso es otro cambio.

`js/tablero-pregunta.js` es el tablero de una pregunta con respuesta, sacado
aparte para esta página. **`entreno/diagnostico.html` sigue con el suyo**, que
es el mismo dibujo acoplado a su `itemActual` y a su cuadro de comandos:
moverlo ahora arriesgaría `verificar-diagnostico.js` y
`verificar-cuadro-comandos.js` por un cambio que no se pidió. Unificarlos queda
anotado — es el mismo camino que siguió `js/cuadro-comandos.js`, que nació para
las páginas que no lo tenían.

**Al tocar los exámenes, correr `node herramientas/verificar-examenes.js`**
(con el sitio en localhost:8777, playwright y `npm install chess.js@0.10.3`).
Comprueba, sin navegador, que la clave siga apuntando a la respuesta correcta
después de barajar (sobre 1.600 preguntas) y que lo visible no la filtre; y en
un navegador de verdad, que dos bloques de fuentes distintas viajen en el MISMO
examen y que dos del mismo banco no cuelen una pregunta repetida (se mide sobre
las llaves de verdad, no sobre el conteo), que el total y el botón de quitar
sigan a los bloques, que el tope de salidas que se eligió sea el que se manda y
que su nota diga lo que de verdad va a pasar, que el tiempo recomendado nunca
quede por debajo del
mínimo que exige el servidor (sobre más de 400 exámenes) y que de verdad mire
las preguntas en vez de ser una constante disfrazada, que lo que se manda sean
**el mismo tiempo y las mismas preguntas** que la pantalla tenía delante, que el
ejecutor no pinte ninguna respuesta, que mande la opción que se tocó, que no
deje volver atrás, que el reloj salga de la hora
del SERVIDOR (se le corre la de la computadora una hora y la cuenta atrás no se
mueve), que salir de la ventana se le cuente al servidor dos veces y a la
tercera cierre, que el alumno vea nota y áreas pero no las preguntas, y que el
profesor sí las vea. Lo que hace cumplir la base se comprobó impersonando roles
en SQL, como está dicho arriba.

## Las justificaciones de ausencia

`justificaciones.html` (tarjeta **«🩺 Justificar una ausencia»** en «Tu
cuenta» del panel del alumno; **«Justificaciones de ausencia»** en
«Tus alumnos» del profesor —y de quien coordina, que da clase—, en «Cómo van tus
estudiantes» de quien supervisa y en «Supervisión y coordinación» de quien
administra). Una página, dos lados: el alumno cuenta por qué no llegó a clase
—un texto, un documento o las dos cosas— y quien la recibe la lee y la
contesta.

- **La tabla `justificaciones_ausencia` no tiene política de escritura.** La
  escriben tres funciones: `justificar_ausencia()` (solo `role = 'alumno'`,
  exige la versión de la privacidad, fechas de hace menos de cuatro meses o
  hasta dos meses adelante, un mes como máximo por justificación, y texto o
  documento), `responder_justificacion()` (sus profesores —`soy_profesor_de()`—
  o quien lo tiene `bajo_mi_coordinacion()`: coordinación, supervisión y
  administración; nunca el propio alumno) y `retirar_justificacion()` (el
  alumno, y solo mientras nadie la contestó).
- **Lo que no puede pasar dos veces lo impide un índice único**
  (alumno, primer día, último día): el doble toque o el reintento no deja dos.
- **Quién la lee lo decide la RLS**: el alumno, `interno.alumnos_de()` y
  `interno.bajo_mi_coordinacion_conjunto()`, con el conjunto armado una vez.
  La lista la da `justificaciones_recibidas()` (INVOKER, de a 50 con el total
  en cada fila), ordenada por el día de la ausencia y en la pantalla agrupada
  por mes; arranca en «⏳ Por revisar». Los números de arriba se cuentan en la
  base con `count`/`head`.
- **«⬇ Descargar esta lista en Excel»** baja lo que cumple el filtro y la
  búsqueda puestos, no lo que se alcanzó a pintar: la pide a
  `justificaciones_recibidas()` de a 200 hasta una página corta. Una fila por
  justificación (estudiante, grupo, desde, hasta, días, motivo, qué pasó,
  documentos **contados**, estado, respuesta, quién y cuándo contestó, cuándo
  la mandó; las horas en Costa Rica). Lo arma `js/csv-excel.js` (ver abajo).
- **Quién contestó se guarda con su nombre** (`revisada_por_nombre`): la RLS
  de `profiles` no le deja a la supervisión leer a todos los profesores, y
  «contestó alguien» no dice nada.
- **Los documentos van al bucket PRIVADO `justificaciones`**, en
  `<id del alumno>/<id al azar>/<nombre>`, con `js/adjuntos.js` (la misma copia
  que los formularios). Subir: solo a la carpeta propia. Leer: lo propio y lo
  que nombra una justificación que la RLS deja ver (la subconsulta de la
  política pasa por la RLS de la tabla: es la misma pregunta). Borrar: solo lo
  propio que ya no nombra ninguna justificación, así el documento de una ya
  mandada no se cambia por detrás. `justificar_ausencia()` comprueba que cada
  ruta sea de la carpeta de quien manda y que **exista** en Storage.
- **A quién le llega el aviso al celular**: `interno.profesores_de()`,
  `interno.coordinadores_de()` (nueva: los coordinadores de sus profesores y
  los de su academia; no se le da a `authenticated`) y `supervisores_de()`. Al
  contestar, al alumno. Van dentro de un bloque que atrapa el error: un aviso
  que falla no deshace el envío.
- **La casilla de la privacidad se mira antes de subir nada** y la versión
  queda guardada (ver «El consentimiento queda guardado» en `legal.md`): una
  constancia médica es un dato sensible, y `privacidad.html` lo dice.
- **Una aceptada cuenta como falta justificada** (ver abajo).
- Comprobado impersonando roles en SQL (revertido): el alumno manda y ve solo
  las suyas; el doble envío, una sin texto ni documento, una ruta de otra
  carpeta y una sin privacidad se rechazan; el `update` directo da permiso
  denegado; el alumno no se la acepta a sí mismo; su profesor la ve y la
  contesta; la supervisora la ve con la respuesta; un profesor ajeno ve 0 y no
  puede contestar; el alumno no puede retirar la ya contestada; los avisos van
  al profesor y a la supervisora.

**Al tocar `justificaciones.html`, `js/justificaciones.js` o las funciones de
arriba, correr `node herramientas/verificar-justificaciones.js`** (con el sitio
en localhost:8777 y playwright). Comprueba que se suba una vez a la carpeta del
alumno y viaje exactamente esa ruta, que sin texto ni documento o sin la
privacidad no se suba ni se mande nada, que la respuesta viaje con el id de ESA
justificación, que la lista se pida de a 50 y agrupada por mes, que el estado
vaya escrito, que la foto se vea de verdad y que nombres y textos vayan como
texto. Está probado que falla de verdad: subiendo a otra carpeta y
contestando con otro id, saltan 2.

### Las faltas justificadas en la asistencia

Una justificación **aceptada** cuenta como falta justificada: se dice escrita al
lado de la asistencia y no la baja.

- **No se guarda: se cuenta.** `public.faltas_justificadas(desde, hasta)`
  (INVOKER) da, por alumno, las clases **cerradas** de **sus profesores**
  (`interno.profesores_de()`) cuyo día —en hora de Costa Rica— cae dentro de
  una justificación aceptada y a las que **no fue** (sin fila en
  `class_attendance`). No hay columna «justificada» en ninguna parte: si la
  aceptan tarde, cambian de parecer o una ficha se corrige, el número sale bien
  solo. La clase de otro grupo el mismo día no cuenta, ni una a la que sí fue,
  ni una justificación por revisar o no aceptada.
- **Informes** (`js/informes.js`): `cargarResumen()` la pide con las demás y le
  pone `clases_justificadas` a cada fila; `asistenciaDe()` es la ÚNICA copia de
  cómo se dice: «1/4 · 2 faltas justificadas», y el porcentaje se saca sobre
  las clases que NO justificó (1 de 2 = 50 %). Sale igual en la tarjeta del
  alumno, la del profesor, las dos tablas y el tema «Asistencia y tiempo», y
  ordenar por asistencia ordena por ese porcentaje.
- **Reporte de actividades** (`js/reportes.js` → `ReporteArmar.conFaltasJustificadas()`):
  la del MISMO periodo, una fila «Faltas justificadas (aceptadas)» en el resumen
  y una columna por estudiante, solo cuando hubo alguna. Quien faltó a todas
  justificado no está en la lista de `reporte_actividades()` (sale de las
  asistencias), así que se suma con cero clases.
- **Pasar lista** (`asistencia.html`): al lado del nombre, «🩺 Falta
  justificada» o «🩺 Justificación por revisar» si alguna cubre el día de la
  ficha. Solo avisa; la cuenta es la de la base. Si la consulta falla, se dice
  debajo de la lista.
- Comprobado impersonando en SQL (revertido), con una clase real: el alumno
  que faltó con una aceptada da 1; el que fue, 0 aunque tenga una aceptada; una
  por revisar no cuenta; con un periodo que no la toca, nada; el alumno, su
  profesor y su supervisora ven el 1; otro alumno y un profesor ajeno, nada.

**Al tocarlo, correr `verificar-informes.js`, `verificar-reportes.js` y
`verificar-asistencia.js`.** Probado que fallan de verdad: ignorando las
justificadas en `asistenciaDe()` saltan 4 en Informes, y dejando pasar las no
aceptadas en la ficha salta la de asistencia.

### Bajar a Excel: `js/csv-excel.js`, y las fórmulas que escribe una persona

`CsvExcel.bajar(nombre, cabeceras, filas)` arma el CSV con punto y coma y BOM
(lo que Excel en español abre de un doble clic). Y **desarma las fórmulas**:
lo que escribe una persona puede empezar con `=`, `+`, `-` o `@`, y Excel lo
ejecuta al abrir el archivo —un alumno que escribe `=HYPERLINK(…)` en su
justificación le deja un enlace armado a quien la baje—. A esas celdas se les
antepone un apóstrofo, que Excel toma como «esto es texto» y no enseña; los
números que arma la página van tal cual.

- `DetalleMensual.csv()` (informe mensual, supervisión, satisfacción, encuestas
  de curso) ya delega en él.
- **Quedan dos copias aparte, sin desarmar fórmulas**: `bajarCsv()` de
  `js/formularios.js` y de `js/cobros.js`. Pasarlas a `CsvExcel` es cambiar la
  llamada y cargar el módulo en su página.
- `verificar-justificaciones.js` baja el archivo de verdad: BOM, cabeceras, que
  una fila escrita como fórmula salga con el apóstrofo y que con 250 baje las
  250 en dos tandas. Probado que falla: sin el apóstrofo salta 1, y bajando
  solo la primera tanda saltan 2.
