# Las Edge Functions, versionadas

Estas funciones corren en Supabase (proyecto **AjedrezIntegral**), no en
Cloudflare. Hasta ahora su código vivía **solo allá**: no se podía leer en un
diff, ni revisar en un PR, ni saber qué cambió entre dos despliegues. Esta
carpeta es la fuente; lo que corre en Supabase es su despliegue.

> Ojo: por ahora aquí están **solo las funciones que se han tocado desde que
> existe esta carpeta**. Las demás siguen viviendo únicamente en Supabase. Al
> tocar una, se baja primero su código de allá y se agrega aquí — si no, la
> carpeta empieza a mentir sobre lo que hay desplegado.
>
> `admin-manage-users` entró así, y de paso demostró para qué sirve. Su correo
> de «elige un plan» decía **«elegí un plan»**: un voseo que llevaba meses
> saliendo a familias de verdad y que no podía ver nadie, porque ese texto no
> estaba en ningún archivo del repositorio. Y tampoco lo habría visto
> `verificar-voseo.py`, que barría `.html`, `.js` y `.json` pero no los `.ts`
> de esta carpeta — justo donde vive el texto que solo aparece en la bandeja de
> alguien. Ahora los barre.

## Se despliegan solas al entrar a `main`

Desde el 10/11/2026, `.github/workflows/funciones.yml` despliega en Supabase las
funciones que cambiaron en cada merge a `main`, con su `verify_jwt` de
`supabase/esquema/funciones-desplegadas.txt` (una función sin anotar ahí no se
despliega). A mano: Actions → Funciones → «Run workflow», con los nombres. Ver
«Las Edge Functions se despliegan solas desde GitHub» en
`docs/decisiones/sitio-e-infraestructura.md`.

## Cómo se arma un despliegue

Cada función se despliega con SUS archivos y no puede importar de una carpeta
hermana, así que lo compartido se copia al armar:

    node herramientas/funciones-armar.js          # deja los archivos listos
    node herramientas/funciones-armar.js --json   # lo que hay que subir

`_compartido/` es la única copia de lo que usan varias funciones. Hoy son dos:

- `invitacion-email.ts` — el correo de bienvenida que mandan las dos puertas de
  alta: el formulario de inscripción y la invitación directa del profesor.
- `usuario-alumno.ts` — el usuario de un alumno sin correo propio y el dominio
  interno. Lo usan las dos puertas de alta y `recuperar-acceso`.

## `recuperar-acceso` va con `verify_jwt` en **false**

Quien olvidó su contraseña, por definición, no tiene sesión. A cambio la
función no dice nunca si la cuenta existe: contesta lo mismo en todos los
casos. Al desplegarla hay que dejar esa casilla desmarcada — con `verify_jwt`
en true, el olvido de contraseña de los alumnos sin buzón deja de funcionar y
la página no lo nota: sigue diciendo que el correo salió.

## `avisar-diagnostico` va con `verify_jwt` en **false**

La llama la base (el trigger `diagnosticos_publicos_avisa`, con pg_net), que no
trae sesión de persona. A cambio exige el secreto `aviso_diagnostico_secreto`
de la bóveda y solo recibe el `id` del diagnóstico: a quién se le escribe y qué
dice sale de la fila. Con `verify_jwt` en true el trigger recibe un 401 y el
supervisor simplemente no se entera, sin que nada falle a la vista.

## `metropolitano-correo` va con `verify_jwt` en **false**

Manda el correo de confirmación de cada inscripción al Metropolitano 2026. La
llama la base apenas se guarda una inscripción (el trigger
`metropolitano_correo_avisa`, por pg_net, una vez por envío) y cada 10 minutos
para reintentar (`interno.metropolitano_correo_tocar`), sin sesión de persona:
trae en `x-aviso` el secreto `metropolitano_correo_aviso` de la bóveda y con
él solo puede «enviar» lo pendiente. Quien administra entra con su sesión, el
`aal2` e `is_admin`, para «reenviar». Ver «Los correos de confirmación» en
`docs/decisiones/cuentas-y-formularios.md`.

## `metropolitano-drive` va con `verify_jwt` en **false**

Pasa al Drive las inscripciones del Metropolitano 2026 (foto, comprobante,
tiquete, pasaporte y ficha), ordenadas por torneo y por delegación. La llama
la base cada 10 minutos (`interno.metropolitano_drive_tocar`, pg_net), sin
sesión de persona: trae en `x-aviso` el secreto `metropolitano_drive_aviso` de
la bóveda y con él solo puede «enviar». Quien administra entra con su sesión,
el `aal2` e `is_admin`. Ver «Las inscripciones en el Drive» en
`docs/decisiones/cuentas-y-formularios.md`.

## `jdn-drive` va con `verify_jwt` en **false**

La ficha de los JDN 2027 (`jdn.html`) la manda también la familia, sin cuenta:
una página sin sesión no trae un JWT de persona. A cambio la función decide
sola: «estado», «conectar» y el «guardar» de administración exigen la sesión,
el `aal2` e `is_admin`; el «guardar» sin cuenta pasa antes por el freno de los
envíos públicos (`jdn_frenar`) y sus archivos llevan fecha y hora en el nombre,
para no reemplazar los de nadie. Ver «La ficha de los JDN 2027» en
`docs/decisiones/cuentas-y-formularios.md`.

## `jdn-2027-diario` va con `verify_jwt` en **false**

La dispara pg_cron (`jdn-2027-diario`, cada hora de 14:00 a 23:00 UTC, de
8 a. m. a 5 p. m. en Costa Rica) por medio de `public.disparar_jdn_2027()`, que no trae
sesión de persona. A cambio, la función exige el secreto `jdn_2027_secreto`
de la bóveda y lo vuelve a leer con la service role (`secreto_jdn_2027()`).
Con `verify_jwt` en true el disparo recibiría un 401 y los confirmados 2027
dejarían de ponerse al día sin que nada avise, salvo la bitácora
`jdn_actualizaciones`. Cuando hay inscritos nuevos le escribe a
administración la lista, con `RESEND_API_KEY` (un error, solo en la revisión de
las 5 p. m.). Ver «Los confirmados 2027 se ponen al día solos» en
`docs/decisiones/juegos-y-torneos.md`.

## `alerta-base` va con `verify_jwt` en **false**

La llama `public.vigilar_base()` (pg_cron, cada cinco minutos) cuando la base
está al límite, sin sesión de persona. A cambio exige el secreto
`alerta_base_secreto` de la bóveda, y a quién le escribe (las cuentas con
`is_admin`) lo lee de la base: el pedido solo trae los números medidos. Con
`verify_jwt` en true la base recibe un 401 y el aviso no llega, sin que nada
falle a la vista. Ver «El aviso de base saturada» en
`docs/decisiones/sitio-e-infraestructura.md`.

## `arbitros-avisos` va con `verify_jwt` en **false**

La llama `public.disparar_avisos_arbitros()` (pg_cron `avisos-arbitros`, el
día 1 de cada mes), sin sesión de persona. A cambio exige el secreto
`tanda_arbitros_secreto` de la bóveda, y a quién le escribe (los árbitros con
correo y avisos encendidos en `arbitros_cr_contacto`) lo lee de la base con
`arbitros_cr_por_vencer()`: el pedido no trae destinatarios. Lo avisado queda
en `arbitros_cr_avisos_enviados` y no se repite. Ver «El aviso por correo de lo
que se vence» en `docs/decisiones/juegos-y-torneos.md`.

## `sala-jugadores` va con `verify_jwt` en **false**

La llama `public.disparar_sala_avisos()` (pg_cron `sala-avisos`, cada cinco
minutos del 1 al 8 de noviembre) con la acción «revisar», sin sesión de
persona. A cambio exige el secreto `sala_avisos_secreto` de la bóveda, y a quién
avisar lo lee de `sala_suscripciones_push`: el pedido no trae destinatarios. Lo
demás es público: «datos» solo lee los torneos de chess-results de una sala
visible, y «seguir» pasa por `sala_avisos_frenar()` para un aparato nuevo. Con
`verify_jwt` en true la base recibe un 401 y los avisos de ronda no salen, sin
que nada falle a la vista. Para el recordatorio de cada ronda lee el `.ics` del
calendario desde el sitio publicado (`CALENDARIOS`): si cambia de dirección, se
cambia ahí. Ver «Seguir a mis jugadores y los avisos en el
celular» en `docs/decisiones/juegos-y-torneos.md`.

## `prueba-gratis` va con `verify_jwt` en **true**, y solo para administración

La prueba gratis se pide por WhatsApp y la crea quien administra desde
`prueba-gratis.html`. La función, además de la sesión, mira `is_admin` del
perfil: una sesión de alumno no se abre pruebas llamándola directo. Crea la
cuenta **bloqueada** y solo la abre después de que la base guardó cuándo vence.

## `explorador-maestros` necesita `LICHESS_TOKEN`

Desde 2026, el explorador de aperturas de Lichess exige un token en cada pedido.
La función lo lee del secreto **`LICHESS_TOKEN`**: un token personal de
Lichess, creado en https://lichess.org/account/oauth/token **sin marcar ningún
permiso** (el explorador no pide ninguno). Sin el secreto, la función contesta
`motivo: "sin_token"` y la preparación de rivales lo explica en pantalla. Solo
pide `/masters`, solo con posiciones que tienen forma de FEN, y solo para quien
puede preparar rivales. Lo que contesta se guarda en
`explorador_maestros_cache`, que solo ve el service role.

## `partida-fin` va con `verify_jwt` en **false**

La dispara `public.disparar_fin_de_partida()` (el trigger de `game_rooms`,
con pg_net) cuando una partida de ajedrez estándar entre dos alumnos termina
con un ganador, sin sesión de persona. A cambio exige el secreto
`partida_robo_secreto` de la bóveda y solo recibe el `room_id`: vuelve a leer
la sala, reproduce las jugadas con chess.js y decide sola si hubo robo. Con
`verify_jwt` en true el disparador recibe un 401 y nadie pierde ni gana
puntos por esto, sin que nada falle a la vista. Ver «El robo de puntos» en
`docs/decisiones/puntos-y-premios.md`.

## Los secretos

No están aquí ni pueden estarlo: viven en los secretos del proyecto de
Supabase. Los que usan estas funciones son `RESEND_API_KEY` y, opcionalmente,
`RESEND_FROM` (por omisión, `informes@ajedrez-integral.com`, que es el dominio
verificado). **Sin `RESEND_API_KEY` la invitación sigue saliendo**, solo que la
manda Supabase con su propia plantilla en vez del correo de bienvenida.

## `elo-fide` va con `verify_jwt` en **false**

La tanda la dispara `public.disparar_tanda_elo()` (pg_cron
`elo-fide-nacional`, cada día), sin sesión de persona. A cambio exige el
secreto `tanda_elo_secreto` de la bóveda. La otra acción, «actualizar» (la
llama Configuración al guardar el código FIDE), pregunta el permiso con el JWT
de quien llama (`puedo_cambiar_fide_id()`). Con `verify_jwt` en true la tanda
recibe un 401 y el Elo deja de leerse sin que nada falle a la vista. Ver «El
Elo oficial, mes a mes» en `docs/decisiones/informes.md`.

## `pareo-publicar` va con `verify_jwt` en **false**

La llama Pareo Integral, que se usa sin cuenta, para publicar un torneo en
«Torneos en Pareo Integral». El candado no es la sesión sino la clave secreta
que recibe quien publica (acá solo se guarda su sha256), y antes de escribir
pasa por el freno `pareo_frenar`. Con `verify_jwt` en true nadie podría
publicar. Ver «Torneos en Pareo Integral: el espacio público» en
`docs/decisiones/juegos-y-torneos.md`.

## `prueba-autoservicio` va con `verify_jwt` en **false**

La prueba gratis de 5 días que cualquiera se abre sola desde `prueba-gratis.html`
(sin WhatsApp ni administración). La llama quien todavía no tiene cuenta, así
que no pide sesión. Lo que la cuida está en la base: `prueba_autoservicio_frenar()`
pasa por el freno de envíos públicos (tipo `prueba`) antes de crear nada, y
`prueba_autoservicio_activar()` guarda los 5 días después. La cuenta nace
bloqueada y se desbloquea solo cuando su vencimiento ya está guardado. Ver
«La prueba gratis de 5 días» en `docs/decisiones/cobros-acceso-y-tienda.md`.

## `cuenta-invitado` va con `verify_jwt` en **false**

La llama `centroamericano-2026.html` para que la persona se abra sola una
cuenta de invitado de 5 días, del 1 al 9 de noviembre de 2026: quien la llama
todavía no tiene cuenta. Lo que la cuida está en la base, no en la casilla:
`cuenta_invitado_frenar()` rechaza fuera de esas fechas y pasa por el freno de
envíos públicos (tipo `cuenta_evento`), y `cuenta_invitado_activar()` vuelve a
mirar las fechas, exige la aceptación legal y una cuenta de alumno recién
creada. La cuenta nace bloqueada y solo se abre después de guardar su
vencimiento, como la prueba gratis. Ver «Las cuentas de invitado del
Centroamericano» en `docs/decisiones/cobros-acceso-y-tienda.md`.

## `centroamericano-mesa` va con `verify_jwt` en **false**

La usa el árbitro del Centroamericano 2026 desde el enlace (QR) que le dio la organización, sin cuenta: no trae un JWT de persona. A cambio decide sola, y todo lo valida acá: el token de 64 caracteres (de una asignación que no se apagó ni venció), el **rango de mesas** (pedir o guardar una mesa ajena da 403) y la clave del torneo, que sale de la bóveda con `centroamericano_acceso()` (solo `service_role`) y nunca viaja al navegador. El registro lo escribe ella, con lo que comprobó al volver a leer chess-results. Con `verify_jwt` en true el árbitro recibiría un 401 y la página no abriría. Su hermana `centroamericano-clave` (la de la organización) sí exige sesión y licencia. Ver «Mesas de los árbitros del Centroamericano» en `docs/decisiones/juegos-y-torneos.md`.
