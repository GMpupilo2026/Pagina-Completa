# El sitio y su infraestructura

Notas de diseño para Claude, sacadas del CLAUDE.md de la raíz: cómo se sirve, se despliega, se respalda y se encuentra el sitio.
El índice de todos los temas y las reglas que valen para todo el sitio
están en `CLAUDE.md`.

## El dominio: `www` manda al dominio sin `www`

`worker.js` redirige `www.ajedrez-integral.com` a `ajedrez-integral.com` con un
301. **No es una preferencia de estilo.** Para el navegador son **dos orígenes
distintos**, así que si los dos sirvieran el sitio, quien entrara por `www`
tendría:

- otro `localStorage` — o sea otro progreso, otro tema y otra clase elegida;
- **otro service worker**, es decir una segunda app instalable con el estado en
  blanco;
- **otra suscripción de avisos push**, que no recibiría nada de la primera.

Y de paso: todos los `canonical`, el `sitemap.xml` y el Open Graph apuntan al
dominio sin `www`, así que servir las dos direcciones sería contenido duplicado.

- **Las dos correcciones del worker se resuelven en UNA respuesta.** Quien entra
  por `www` a una dirección vieja de "Los 100 finales" recibe un solo 301, ya
  con el dominio y la dirección arreglados. Encadenar dos redirecciones —una
  para el dominio y otra para la dirección— es el error natural si cada arreglo
  devuelve lo suyo, y le cuesta un viaje de más a quien entra.
- Lo único que hay que hacer **fuera del repositorio** es que el nombre
  exista. En Cloudflare son dos cosas, en este orden: un **CNAME `www` →
  `ajedrez-integral.com` con el proxy encendido** (la nube naranja; en "Solo
  DNS" el tráfico no pasa por Cloudflare y el worker nunca ve la petición) y
  una **ruta `www.ajedrez-integral.com/*`** apuntando al worker. La ruta
  necesita que el nombre ya exista en el DNS, por eso ese orden.
  El camino corto es "Añadir dominio" en la pestaña Dominios del worker, que
  hace las dos cosas de una; pero acá ese diálogo respondía "ninguna zona
  coincide con www.ajedrez-integral.com" aunque la zona estaba en la misma
  cuenta, así que queda escrito el de dos pasos, que no depende de esa
  búsqueda.
- **El 301 del worker no alcanza a las páginas.** Desde que el worker corre
  solo en las rutas de `run_worker_first` (`wrangler.jsonc`), las páginas las
  sirve Cloudflare directo, también por `www`: la página abría, y lo que sí
  pasa por el worker (`cursos/recursos/`, `cursos/protegido/`, `material/`)
  contestaba con el 301 al dominio sin `www`, que la CSP (`connect-src 'self'`)
  corta sin más aviso que la consola. El 16/11 la presentación de la Sesión 5
  quedó en «No se pudo abrir la presentación» para un profe que había entrado
  por `www`. Ahora la primera línea de `js/errores.js` (el primer script,
  síncrono, de todas las páginas) manda a la misma dirección sin `www` antes
  de que la página haga nada; lo revisa `verificar-www.js`. Lo limpio sería una
  regla de redirección de Cloudflare (Reglas → Redirecciones, `www` → dominio
  sin `www`, 301, conservando la ruta y los parámetros), que actúa antes de
  servir nada; con ella, lo de `js/errores.js` queda de respaldo.
- **Al tocar `worker.js`, correr `node herramientas/verificar-worker.js`.** No
  necesita ni Cloudflare ni internet: el worker es una función que recibe una
  petición y devuelve una respuesta, así que se la llama y se mira qué contesta,
  con un `env.ASSETS` de mentira. Lo que se comprueba es lo que no se ve: que la
  redirección **conserve la dirección completa y sus parámetros**. Una que se
  coma lo que va después del dominio manda a la portada a quien venía a un
  curso, y de eso no se entera nadie salvo quien se quedó mirando la página que
  no era.

### El correo del dominio

El dominio **manda y recibe por caminos distintos**, y conviven porque viven en
nombres distintos. Confundirlos es lo único que puede romper esto:

- **Sale** por Resend, con sus registros en **`send.ajedrez-integral.com`** (el
  MX y el SPF) y la firma en `resend._domainkey`. Es por donde salen los
  informes a la casa y los avisos de cobro.
- **Entra** por Cloudflare Email Routing, con sus tres MX, su SPF y su DKIM
  (`cf2024-1._domainkey`) en el **dominio raíz**. No es un buzón: reenvía a una
  cuenta de correo de siempre.

**No se borran los registros de `send.` ni el `resend._domainkey`.** Sin ellos
el sitio deja de mandar los informes y los avisos, y —como casi todo lo de
correo— no da ningún error: simplemente dejan de llegar.

- **`informes@` es la dirección que más importa.** El sitio manda desde ahí a
  las familias, o sea que es correo que invita a contestar. Antes de esto el
  raíz no tenía ningún MX: la respuesta de una madre rebotaba y no se enteraba
  nadie, ni ella ni quien daba la clase.
- **El catch-all va en "Enviar a un correo", no en "Descartar".** "Descartar"
  no rechaza: acepta el correo y lo tira, así que quien escribió mal la
  dirección se queda convencido de que llegó. Es la misma clase de falla
  callada contra la que están escritas media docena de decisiones de este
  archivo.
- **Un solo SPF por nombre.** Si algún día manda otro servicio desde
  `@ajedrez-integral.com`, su `include:` va DENTRO del TXT que ya está, nunca
  en un segundo registro: con dos, los dos se invalidan y el correo empieza a
  caer en spam sin avisar.
- El reenvío solo trae correo. Para **responder** desde una dirección del
  dominio hace falta además un SMTP —Gmail → "Enviar como", con
  `smtp.resend.com` y una API key de Resend—, y eso es de cada persona, no del
  sitio.

## Cloudflare sirve las páginas sin .html

Cloudflare (Workers Assets, `html_handling` por omisión) contesta
`/entreno/temas.html` con un 307 a `/entreno/temas`, y las carpetas con barra
(`/entreno/`). **En producción `location.pathname` nunca termina en `.html`.**
En la máquina, el servidor de prueba sí la deja, así que todo lo que compara la
dirección contra `"algo.html"` funciona perfecto en los verificadores y en
producción nunca coincide, sin ningún error. El 4/10/2026 se encontraron seis
así:

- `js/vision-cuenta.js`: los atajos de la cuenta ciega sacaban de la clase en
  vivo y del examen a medias (`puedeSalir()` buscaba `sesion.html`), y el
  aviso de página no adaptada no salía nunca.
- `js/tarea-en-curso.js`: la franja «Resolver 10… · 4 de 10» no salía en
  ninguna página de Entrenamiento.
- `js/supabase-client.js`: la sesión a medias (falta el código de dos pasos)
  volvía a `clases.html` en vez de a la página, porque el login solo acepta un
  `next` con `.html`; y en `/cobros` no mandaba al login.
- `js/curso-academia.js`: con la sesión vencida, volvía al catálogo y no al
  curso.
- `js/tanda-diez.js`: la barra de la tanda marcaba el paso equivocado.
- `sw.js`: `/offline.html` quedaba guardado siguiendo el 307, y una respuesta
  redirigida no sirve para una navegación: sin señal salía el error del
  navegador. Se rearma antes de devolverla.

La regla: **se compara con `(\.html)?$`, o se quita la extensión de los dos
lados**; y lo que va al login como `next` se manda con la extensión puesta
(`index.html` a una carpeta), como la guardia. Lo que se arma para ir a otra
página va desde la raíz (`/estandar.html`) si el script corre en más de una
carpeta: `js/juego-aviso.js` llevaba a `entreno/estandar.html`, un 404.
`verificar-rutas.js` lo revisa (y que cada `href` propio a una página exista);
`verificar-vision-cuenta.js` abre una página también sin la extensión.

## El sitio se instala como app (PWA)

`manifest.json`, `sw.js`, `js/pwa.js` y los iconos de `img/app/` hacen que el
sitio se pueda instalar en el celular: queda un icono, abre a pantalla completa
sin barra del navegador y entra directo a la Academia (`start_url` es
`/clases.html`, que ya redirige al login sin sesión).

Es además **el cimiento de la app de Google Play**: la ruta elegida es una TWA
—la app *es* esta PWA corriendo en el motor de Chrome—, así que publicar en el
sitio actualiza la app sin pasar por la tienda. Lo que falta para eso son
trámites, no código, y está escrito en
`herramientas/plantillas/LEEME-app-android.md` con su `assetlinks.json` listo
para pegarle la huella de firma.

### El service worker es deliberadamente tonto

**La red va SIEMPRE primero y la caché es solo la red de seguridad para cuando
no hay señal.** Servir de la caché primero haría que el sitio arrancara más
rápido, y abriría la puerta a la peor falla que tiene este sitio: **HTML nuevo
con CSS viejo**. El CSS se compila y los archivos no llevan huella en el
nombre, así que una hoja vieja en caché deja la página sin la mitad de sus
clases — y eso **no da error**: simplemente se ve mal, que es exactamente
contra lo que existe `verificar-css.js`.

Lo que el service worker no toca nunca:

- nada que no sea de este dominio (Supabase, los CDN): ni lo mira;
- nada que no sea `GET`;
- `cursos/protegido/` y `cursos/recursos/` — guardar el contenido de la
  Academia o el material de uso docente sería dejarlos en el teléfono después
  de cerrar sesión;
- las respuestas que no vengan bien: un 404 no se guarda.

**Lo pesado pasa, pero no se suma a la caché (`NO_GUARDAR`).** Hasta el
10/11/2026 la caché general guardaba toda respuesta que llegara bien y crecía
sin tope hasta el próximo cambio de `VERSION`: el visor de PDF (1,5 MB),
three.js, los bancos de `entreno/data/` (4 MB), cada PDF que se abría y las
tarjetas que arma el worker (`/t/`, `/o/`, `/calendario/`, `/incrustar/`).
Eso no va en `NUNCA` porque `NUNCA` ni siquiera pasa por el service worker, y
sin señal hay que seguir buscando en las cachés: Pareo Integral y el
Centroamericano guardan PDF y scripts en `ajedrez-integral-sin-red`, y un
pedido que no pasara por acá no los encontraría. `verificar-pwa.js` comprueba
que esas cuatro no queden guardadas y que un script común sí.

**La única caché que sobrevive a un cambio de versión es la de «Ejercicios sin
internet»** (`ajedrez-integral-sin-red`): la llena esa página con ella misma y
sus scripts cuando el alumno guarda una tanda, y la renueva cada vez que se
abre con señal. La usa también Pareo Integral (`pareo.html`), que se guarda
ahí solo, con su motor, para emparejar sin conexión el día del torneo (ver
«El Elo de cada jugador, sin internet y con un evento grande» en
`juegos-y-torneos.md`). Sin red, `sw.js` busca una página también con el otro
nombre (con o sin `.html`) y rearma una respuesta que llegó redirigida. Ver
«Ejercicios sin internet» en `entrenamiento.md`.

**`img/*` lleva un día de caché en `_headers`** (`max-age=86400`): sin eso
cada visita volvía a preguntar por cada imagen. `js/vendor/` NO, a propósito:
una librería vieja junto al código nuevo de la página es el mismo error callado
que el CSS viejo.

**`sw.js` y `manifest.json` llevan `Cache-Control: no-cache` en `_headers`.** Si
el navegador se queda con un `sw.js` viejo, la app deja de actualizarse y no hay
forma de avisarle a nadie: sigue sirviendo lo de antes sin dar ningún error.

### Los iconos de la app y el favicon salen del logo de la marca

`node herramientas/pwa-iconos.js` dibuja los iconos de la app y el de la
pestaña a partir del logo de la marca (`img/logo-oscar-angulo.png`, el crema),
sobre el azul del encabezado. Antes el icono de la app era el caballo genérico
del juego de piezas, en ámbar, y el favicon un emoji ♟️, que cada sistema dibuja
distinto: ninguno de los dos era la marca.

- **Sin la cinta.** El logo trae abajo «Oscar Angulo Cubero · Profesional de
  Ajedrez», que a tamaño de icono no se lee: se queda el caballo, el peón y los
  cuadros, el mismo recorte que el encabezado (`logo-encabezado.py`), pero
  hecho desde el original grande, porque el del encabezado mide 96 px y a 512
  se vería borroso.
- **Van dos de 512 y no uno**: Android recorta el icono en círculo y solo
  garantiza el 80 % central, así que el `maskable` lleva más margen; sin eso le
  come los cuadros de los lados.
- **La pestaña lleva solo el caballo con el peón.** A 16 y 32 px los cuadros
  vuelven el logo diminuto y ruidoso. `img/favicon.svg` es un SVG con el PNG
  adentro, para que las páginas lo sigan pidiendo por el mismo nombre sin
  tocar ninguna.
- Un celular que ya instaló la app puede tardar en mostrar el icono nuevo:
  el sistema lo vuelve a pedir cuando quiere, y desde el sitio no se puede
  forzar.

### La cabecera va en TODAS las páginas

`python3 herramientas/pwa-cabecera.py` pone el `manifest`, el `theme-color`, el
icono de iPhone y `js/pwa.js` en las 76 páginas del sitio, no solo en la
portada: la gente entra por donde sea —un enlace a un curso, lo que le mandaron
por WhatsApp— y el celular **solo ofrece instalar si la página por la que entró
lo declara**. Se puede correr todas las veces que se quiera; reconoce lo suyo
por las marcas `<!-- app: inicio -->`.

El aviso de instalación de `clases.html` (`#instalar-app`) **arranca oculto** y
`js/pwa.js` lo destapa solo cuando el navegador confirma que se puede instalar.
Un botón que no haría nada es peor que ningún botón.

**Se muestra UNA vez.** Antes salía en cada carga de la página, porque el
navegador dispara `beforeinstallprompt` cada vez: quien entraba a diario lo veía
a diario, y un cartel que se repite deja de leerse y empieza a molestar. Ahora
se apunta en `localStorage` (`app_instalar_v2`, con `visto` y `rechazado`) y solo
vuelve en un caso: **quien apretó "Ahora no" lo ve de nuevo una semana después**,
por si en ese momento le venía mal. Quien lo dejó pasar sin tocar nada tampoco lo
vuelve a ver — no contestar también es una respuesta. Al instalarse se borra todo,
por si algún día la desinstala.

**Y durante meses nada de eso se cumplió, porque el cartel no se escondía.** El
atributo `hidden` y la clase `flex` de Tailwind tienen la MISMA especificidad
(`[hidden]:where(:not([hidden=until-found]))` vale 0,1,0 — `:where` no suma
nada), y la utilidad va después en la hoja: gana `.flex`. El cartel lleva las
dos cosas, así que salía en cada carga y "Ahora no" no lo hacía desaparecer. Lo
arregla una línea en `css/styles.css` — `[hidden] { display: none !important; }`
—, que va ahí y no en la página porque el atributo tiene que significar lo mismo
en todo el sitio.

**Y no daba ningún error, ni siquiera en la comprobación**: `verificar-pwa.js`
preguntaba por `elemento.hidden`, la propiedad, que sí estaba puesta. Daba verde
sobre una página rota. Ahora pregunta por `getComputedStyle(...).display`, que
es lo que ve quien entra. **Al comprobar que algo se esconde, mirar la pantalla,
nunca el atributo.**

**Al tocar cualquiera de estas piezas, correr `node
herramientas/verificar-pwa.js`** (con el sitio en localhost:8777 y playwright).
Comprueba el manifest, que los iconos midan lo que prometen, que las 77 páginas
lo declaren, que el service worker tome el control y —lo que de verdad
importa— que **no guarde** `cursos/protegido/`, `cursos/recursos/` ni nada de
otro dominio, y que sin red una página caiga en `offline.html`.

- **La red se corta apagando un servidor, no con `setOffline()`.** En el
  Chromium de playwright, `contexto.setOffline(true)` no alcanza a las
  peticiones que hace el propio service worker (tampoco `route()`): su
  `fetch()` llegaba igual al servidor, recibía el 404 de la página inexistente y
  nunca pasaba por la rama de «sin conexión». La prueba fallaba sobre un
  `sw.js` sano — y uno roto en esa rama habría fallado igual, o sea que no
  medía nada. Ahora esa parte levanta su propio servidor estático, deja que el
  service worker tome el control y lo apaga: el fallo de red es de verdad.
  Comprobado que discrimina: quitándole a `sw.js` el `caches.match("/offline.html")`,
  salta.

### Avisos push: los manda el sitio, no la tienda

**Los avisos no son de la app, son del sitio**, y por eso funcionan igual en la
PWA instalada desde el navegador y dentro de la TWA. (Acá quedó escrito una vez
lo contrario —"una TWA no las trae"— y era falso: lo único que la TWA agrega es
que salgan con el nombre y el icono de la Academia en vez de con los de Chrome,
y eso se pide con la *delegación de notificaciones* de Bubblewrap; está en
`herramientas/plantillas/LEEME-app-android.md`.)

- **El permiso se pide SOLO al apretar el interruptor**, nunca al cargar la
  página. El navegador deja pedirlo **una vez por aparato**: si se pide de
  entrada y dicen que no, se perdió el único tiro y ya no hay forma de volver a
  preguntar desde el sitio. El interruptor vive en `configuracion.html` →
  "Avisos en el celular".
- **La fila es por aparato, no por persona.** `push_suscripciones` se escribe
  con `upsert ... onConflict: "endpoint"`: la compu y el celular se encienden
  por separado, y volver a suscribir el mismo aparato actualiza en vez de dejar
  dos filas apuntando al mismo lugar.
- **Apagar borra la fila ANTES de darse de baja.** Al revés, si el borrado
  falla queda un endpoint muerto al que el sitio le sigue mandando.
- **El navegador renueva la suscripción por su cuenta** y avisa al service
  worker (`pushsubscriptionchange`). Si no se vuelve a guardar, el aparato deja
  de recibir **en silencio** — nadie se entera hasta que alguien pregunta por
  qué no le llegan los avisos. `Notificaciones.atenderRenovaciones()` la vuelve
  a guardar sola, y cualquier página que cargue `js/notificaciones.js` la
  atiende: busca la sesión por su cuenta a propósito.
- **`js/notificaciones.js` va SIN `defer`.** Con `defer` corre después de
  parsear el HTML, o sea después del script del cuerpo que lo llama: la tarjeta
  de avisos salía vacía cuando la sesión resolvía rápido, sin dar ningún error.
  Misma carrera que `js/adaptive-mode.js`.

#### El cifrado se escribió a mano, y por eso se prueba

La Edge Function `notificar` implementa VAPID (RFC 8292) y el cifrado
`aes128gcm` (RFC 8291/8188) con Web Crypto, sin ninguna dependencia de npm:
`webpush.ts`. **Un mensaje mal cifrado no da error en ninguna parte** — el
servidor de push lo acepta, lo reenvía y el teléfono lo descarta callado.

- **El par VAPID lo genera la propia función la primera vez** y lo guarda en el
  Vault (`push_vapid_publica` / `push_vapid_privada`). No está escrito en
  ninguna migración, ni en el repositorio, ni se imprime nunca.
- **La tanda va firmada**, igual que los informes a la casa y los avisos de
  cobro: `verify_jwt` en `false` y un secreto del Vault
  (`tanda_push_secreto`) que la función vuelve a leer con la service role.
  Comprobado: con una firma inventada responde 401.
- **Quién puede avisarle a quién lo decide la RLS, no un `if`.** Para la acción
  `avisar`, la función lee `profiles` con el JWT de quien llama: solo se le
  manda a los ids que la RLS le devuelve. Un profesor no puede meterle una
  notificación en el teléfono a un alumno que no es suyo.
  - **Pero antes se exige dar clase.** La RLS de `profiles` a un alumno le
    devuelve también a sus compañeros y a sus profesores, así que sola no
    alcanzaba: cualquier alumno podía mandarle a su clase un aviso con la
    marca de la Academia. Y **el enlace del aviso solo puede ser del propio
    sitio** —la función lo exige y `sw.js` lo vuelve a comprobar al abrirlo—:
    uno de afuera con esa marca encima es la puerta perfecta para un engaño.
- Los avisos salen solos de dos disparadores: `class_sessions` (empezó la
  clase) y `desafios` (te retaron), los dos por `pg_net`.
- Un endpoint que responde 404 o 410 está muerto: se marca `activa = false` en
  vez de seguir intentándolo.

**Al tocar cualquiera de estas piezas, correr `node
herramientas/verificar-notificaciones.js`** (con el sitio en localhost:8777 y
playwright). Son dos partes, por dos peligros distintos: cifra un mensaje con
llaves de aparato de verdad y lo descifra de vuelta haciendo el papel del
navegador (y comprueba que dos envíos del mismo texto salgan distintos: si
salieran iguales, se estaría reusando la llave efímera); y abre
`configuracion.html` en un navegador de verdad para ver **cuándo** se pide el
permiso, qué se guarda y qué se borra. Esa segunda parte le pone un servicio de
push de mentira porque Chromium sin cabeza no tiene ninguno detrás — lo que se
comprueba ahí es qué hace la página, no que Chromium alcance a Google.

## El CSS va compilado, no por CDN

`css/tailwind.css` lo genera `node herramientas/css-construir.js` (después de
`npm install tailwindcss@3`). Antes el sitio cargaba `cdn.tailwindcss.com`, que
es el modo de juguete de Tailwind: baja unos 400 KB de JavaScript y **compila el
CSS dentro del navegador, en cada carga y de cada visitante** — de ahí el
parpadeo sin estilos al entrar. Compilado, el sitio entero son 50 KB de CSS que
el navegador cachea.

- **`npm run css` también corre en Windows** (18/11/2026): en Windows
  `css-construir.js` usa `node_modules/.bin/tailwindcss.cmd` con shell (el
  `tailwindcss` de al lado es un guion de sh que `execFileSync` no puede
  ejecutar y salía `ENOENT`).

- **La paleta ya no se compila dentro de cada clase: son variables CSS.**
  Estuvo copiada en el `<head>` de las 73 páginas, después vivió en
  `herramientas/css-construir.js`, y hoy vive en `js/temas-plataforma.js` —
  porque dejó de haber UNA paleta y hay una por tema (ver «El tema de toda la
  plataforma»). Lo que el generador le pasa a Tailwind es
  `rgb(var(--c-brand-800) / <alpha-value>)`, y las variables de cada tema se
  escriben al final del archivo compilado.
- `inscripcion.html` lleva su propio `css/tailwind-inscripcion.css`: tiene otro
  diseño y su `brand` es verde, así que los dos no pueden convivir en un mismo
  archivo.
- **Al agregar una clase que no estaba en ninguna parte del sitio, hay que
  volver a compilar**: el compilador solo escribe las clases que encuentra
  leyendo el código. Ese es el riesgo de este cambio, y por eso existe la
  comprobación de abajo.
- Se quitó `cdn.tailwindcss.com` del `script-src` en `_headers`.

### Comprobar que no falte ninguna clase

`node herramientas/verificar-css.js` (con el sitio servido en localhost:8777).
**No lee los archivos**: abre 49 páginas en un navegador de verdad, deja correr
el JavaScript, enciende el modo oscuro y el adaptado, abre los `<details>`,
destapa lo escondido, y recorre el DOM juntando **todas** las clases que
quedaron puestas — unas 14.500. Después comprueba que cada una esté definida en
alguna de las hojas que el navegador cargó.

Es así porque el peligro es justamente el que no se ve leyendo el código: una
clase armada en JavaScript, o que solo aparece después de una interacción,
falta en el CSS y la página se ve mal **sin que nada falle ni avise**.

- Leer el CSS a mano no sirve: los caracteres raros van escapados
  (`grid-rows-[repeat(8,minmax(0,1fr))]` se escribe con `\2c ` en lugar de la
  coma) y Tailwind 3.4 escribe el modo oscuro como
  `.dark\:text-white:is(.dark *)`, con los dos puntos de la variante escapados
  y los de `:is` sin escapar. Por eso las clases conocidas se piden al
  navegador, que ya las tiene interpretadas.
- Las clases que **a propósito** no definen ningún estilo —marcadores de estado
  y ganchos para `querySelectorAll`, como `filter-btn` o `color-opt`— están
  listadas en `SIN_ESTILO`. Si aparece una nueva que no hace nada, va ahí.
  - **Que una clase no tenga CSS no quiere decir que esté muerta.** Los cuatro
    `total-*` de los exámenes de arbitraje parecían restos: no los encuentra
    ningún grep, porque el nombre se **arma concatenando** (`'.total-' +
    n.clave` sobre `NIVELES_EXAMEN`). Son ganchos vivos, y de los que importan:
    cada `<span>` dice cuántas preguntas trae ese examen y el número lo rellena
    el propio banco con `totalPara(techo)`, así que la página no puede prometer
    24 preguntas y armar otra cantidad. Antes de dar una clase por muerta, hay
    que buscarla también por pedazos.
- La primera corrida encontró **huecos de la paleta que ya estaban muertos con
  el CDN**: `bg-accent-50` y `hover:text-accent-300` no pintaban nada porque el
  ámbar solo tenía tres tonos, y a `inscripcion.html` le faltaban `brand-300`,
  `brand-400`, `brand-950` y el ámbar entero. Se agregaron.

## Las librerías de terceros tampoco vienen de un CDN

Por la misma razón que el CSS, y con más consecuencias: `js/vendor/supabase.js`
está **en el repositorio**, no pedido a jsDelivr. Estaba escrito así en las 77
páginas que lo cargan:

    <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>

Eso es un **rango**, no una versión, y sin `integrity`. O sea que cada visita
ejecutaba lo que hubiera publicado ahí en ese momento, con la sesión de quien
entrara —un alumno, un profesor, quien administra—, y con acceso al cliente que
guarda el token. No es un peligro teórico: es lo que pasó con polyfill.io en
2024. Y **no habría dado ningún error**: las páginas se seguirían viendo igual
mientras las sesiones se van, que es el fallo callado de siempre pero con todo
el sitio adentro.

- **Vive al lado de Stockfish**, en `js/vendor/`, que ya estaba servido así.
- Se trae con `node herramientas/vendor.js`, después de `npm install`. Queda **byte a byte como viene de
  npm** —sin cabecera de comentario— para que se pueda comparar contra el
  paquete; la versión no se anota aparte porque el bundle la lleva dentro
  (`supabase-js/2.116.0`).
- **chess.js (0.10.3) y three.js (r128) siguieron el mismo camino.** Venían de
  cdnjs, con la versión fija pero sin `integrity`, en 43 páginas y en
  `inscripcion.html`. Además del riesgo de lo que se publique ahí, el CDN caído
  tampoco avisa: sin chess.js la portada se queda sin el tablero de prueba
  («Falta el tablero o la librería chess.js» en la consola y nada en la
  pantalla). Ahora viven en `js/vendor/chess.js` y `js/vendor/three.min.js`,
  byte a byte como vienen de npm, y **cdnjs salió de la CSP**: era lo único que
  se pedía de ahí. La lista de librerías está UNA vez, en
  `herramientas/lib/librerias-vendor.js`: la leen `vendor.js` y el verificador.
  `curso-generar.py` escribe también la ruta local, así que un curso nuevo no
  vuelve a traer el CDN. Los verificadores ya no interceptan chess.js (ni
  `cdnjs.cloudflare.com` ni `**/chess.min.js`): esas rutas quedaron sin efecto
  con la mudanza y se quitaron, junto con la copia de `node_modules` que
  servían. Un verificador nuevo no necesita hacer nada: el sitio servido trae
  su chess.js.
- **`qrcode-generator` (2.0.4) entró igual**, en `js/vendor/qrcode.js`, para
  el código QR del proyector (ver «Entrar desde el celular con un código QR»).
  Su `exports` no deja pedir `dist/qrcode.js` por la ruta, así que la lista lo
  nombra por el paquete, que resuelve justo a ese archivo. `jsqr`, que lee el
  código en el verificador, es solo de desarrollo: no se sirve.
- **jsDelivr sigue en el `script-src` de `_headers`, pero ya solo por la
  transcripción** de `reportes.html`, que importa `@huggingface/transformers`
  desde ahí (fijado a 3.3.3). Si algún día se quita esa función, jsDelivr se va
  de las dos directivas.
- **`js/supabase-client.js` no pisa un `window.sb` que ya exista.** Dos clientes
  en la misma página son dos suscripciones de auth y dos juegos de canales de
  Realtime sobre la misma sesión: no falla, las cosas llegan dos veces. Y de
  paso los verificadores pueden poner el suyo con `addInitScript` sin depender
  —como hasta ahora— de que esa línea **reventara** por no encontrar la
  librería. Eso último no es un detalle: media docena de verificadores pasaban
  gracias a ese accidente, y al traer la librería al repositorio se cayeron
  todos a la vez. `verificar-planes.js` necesitó además su doble en
  `pruebaResumen`, que abría la página a pelo: con el cliente funcionando de
  verdad, `planes.html` hace lo que tiene que hacer —mandar al login sin
  sesión— y se lleva `PlanClase` con ella.

**Al agregar una página que use el cliente o chess.js, o al actualizar una
librería, correr `node herramientas/verificar-vendor.js`** (no necesita navegador, ni red, ni el
sitio servido). Comprueba que ninguna página la pida a un CDN, que la ruta
relativa de cada una **llegue de verdad al archivo** —`js/vendor/…` escrito
desde `entreno/`, que está un piso abajo, da un 404 que tampoco avisa: la
página se queda en «Comprobando tu sesión…» para siempre—, que toda página que
use `js/supabase-client.js` cargue antes la librería, y que el archivo siga
siendo el de npm sin editar a mano.

### Las dependencias se vigilan solas

Salió de la revisión para ISO 27001 (control 8.8, vulnerabilidades técnicas).
Las versiones están fijadas en `package.json` —a propósito: lo que corre es lo
que está commiteado—, y eso tiene la contracara: si sale un arreglo de
seguridad de Supabase o de Sentry, nadie se entera.

- **Dependabot** (`.github/dependabot.yml`) abre un PR cada lunes con lo que
  tenga versión nueva (npm) y una vez al mes con las acciones del CI. Las
  herramientas de desarrollo (Playwright, esbuild, Tailwind) van en un solo PR.
  **chess.js y three quedan fijados**: el sitio está escrito contra su API
  (chess.js 1.x la cambió entera), así que solo se ofrecen parches; Tailwind,
  sin saltar a la 4.
- **Un PR que sube una librería de `js/vendor/` sale en rojo, y está bien**:
  `verificar-vendor.js` compara la copia con el paquete. Se trae la rama, se
  corre `node herramientas/vendor.js` y se commitea la copia. La versión que
  llega al navegador de la gente no cambia sin que alguien la mire.
- **Subir Playwright rompía los verificadores en las sesiones de Claude
  Code, no en el CI.** Cada versión de Playwright busca SU Chromium
  (`chromium-1243` para la 1.63). El CI lo instala; una sesión de Claude Code
  trae uno fijo en `/opt/pw-browsers`, de otra versión, y ahí no se puede
  instalar otro. Los verificadores que lanzan el navegador sin decir dónde
  fallaban todos con «Executable doesn't exist». `verificar-todo.js` carga en
  cada uno `lib/navegador-local.js` (`NODE_OPTIONS=--require`): si el Chromium
  de Playwright no está, les pone el de `CHROME_PATH` o el de
  `/opt/pw-browsers`; si está, no toca nada. Por eso los verificadores se
  corren con `verificar-todo.js` y no sueltos.
- **`npm audit`** corre en `.github/workflows/dependencias.yml`: en los PR que
  tocan `package.json` o su lock, cada lunes y a mano. **No en todos los PR**:
  un aviso nuevo de npm aparece sin que nadie cambie nada y dejaría en rojo
  cualquier PR que no tiene que ver. Frena desde «high»; lo moderado se lee en
  el informe. Al 30 de setiembre de 2026 daba 0 vulnerabilidades.
- **Lo que no se puede encender desde el repositorio**: las alertas de
  Dependabot y sus arreglos de seguridad automáticos son un interruptor de
  GitHub (Settings › Code security › Dependabot alerts y Dependabot security
  updates). Hay que encenderlos a mano, una vez; sin eso Dependabot abre
  los PR de versiones nuevas pero no avisa de una vulnerabilidad publicada.
- Queda fuera el modelo de transcripción de `reportes.html`
  (`@huggingface/transformers@3.3.3`, desde jsDelivr): va con la versión
  exacta, que en npm no se puede volver a publicar, pero sin `integrity`.

## Cuántas personas entran: Cloudflare Web Analytics, sin cookies

El dueño preguntó el 3/11/2026, con el Centroamericano empezado, cuántas
personas entraban a la página, y el sitio no lo podía decir: no había ningún
contador, a propósito (nada de Google Analytics). Lo que sí estaba en la base
(celulares con avisos, cuentas gratis abiertas) no cuenta visitas.

- **Cloudflare Web Analytics, en modo automático**: Cloudflare ya sirve el
  sitio y mete él mismo, en cada página HTML, su `beacon.min.js` (un script
  externo de `static.cloudflareinsights.com` que manda a
  `cloudflareinsights.com`). No va escrito en ninguna página ni en ningún
  generador, y no hace falta su token en el repositorio. **Se enciende y se
  apaga en el panel de Cloudflare** (Analytics & Logs → Web Analytics, el
  sitio `ajedrez-integral.com`, «Enable» con la instalación automática).
- La CSP de `_headers` le abre solo esas dos direcciones: el script en
  `script-src` y el envío en `connect-src`. Sin ellas el navegador bloquea el
  script sin avisar a nadie y el panel se queda en cero.
- **No usa cookies ni guarda nada en el aparato** y no sigue a nadie de un
  sitio a otro: cuenta visitas, páginas, país, aparato y navegador. Por eso
  no hace falta ningún aviso de cookies; sí va en la lista de proveedores de
  `privacidad.html` (en Cloudflare), y la frase «no hay rastreadores … de
  estadísticas» se cambió por lo que de verdad pasa.

## Los errores de la gente llegan a Sentry

Hasta acá, cuando algo se caía en la computadora o el celular de alguien —un
tablero que no carga en un Android viejo, un panel que revienta en Safari—,
nadie se enteraba salvo que la persona escribiera. Los verificadores prueban con
un navegador y datos de mentira; esto ve lo que pasa con aparatos, cuentas y
datos de verdad. **Lo que no ve**: la mayoría de lo que se rompe en este sitio
no da ningún error. Eso lo siguen cuidando los verificadores; Sentry no los
reemplaza.

- **`js/errores.js` va en todas las páginas** (lo pone `pwa-cabecera.py`, en el
  mismo bloque que `pwa.js`) y **síncrono**: tiene que estar escuchando antes de
  que corran los scripts del final del `<body>`. Con `defer` correría después
  que ellos y sus errores no los vería nadie. Pesa 7 KB sin comprimir.
  Quedan fuera las mismas páginas que no llevan la cabecera de app
  (`inscripcion.html`, `formulario.html`, `offline.html` y los documentos
  accesibles).
- **La librería de Sentry no se baja al entrar**: `js/vendor/sentry.js` (92 KB,
  32 comprimida) se pide recién cuando hay un error que mandar. Quien no tiene
  ninguno —casi todos— no la descarga nunca. Los errores que pasan mientras
  llega esperan en una cola.
- **Sentry ya no publica en npm un archivo para el navegador** (solo en su CDN,
  y un CDN es justo lo que se sacó del sitio: ver «Las librerías de terceros
  tampoco vienen de un CDN»). Lo arma esbuild desde `@sentry/browser`, con las
  dos versiones fijadas en `package.json`; la entrada es
  `herramientas/lib/sentry-entrada.mjs` y lo corre `vendor.js` como a las demás.
  Armar dos veces da los mismos bytes, así que `verificar-vendor.js` lo compara
  igual.
- **Sin datos de la gente**: `sendDefaultPii: false` (ni IP ni cuenta), sin las
  migas de pan de clics, consola y pedidos (guardan textos y direcciones), y la
  dirección —la de la página y la de cada línea de la pila— va **sin lo que
  sigue al `?` ni al `#`**: el enlace de un correo de Supabase trae el token de
  la sesión en el `#`. Eso lo encontró el verificador: un error de un script
  escrito en la página lleva de archivo la dirección entera. Sentry está en la
  lista de proveedores de `privacidad.html`. Conviene además activar en el
  proyecto de Sentry «Prevent Storing of IP Addresses».
- **Tope de 10 avisos por página**, y el mismo error cuenta una vez: un error en
  un bucle no se come la cuota del mes (el plan gratis trae unos 5000).
- **No se manda** lo que viene de una extensión del navegador ni «Script error.»
  (un script de otro dominio, sin nada adentro): no es nuestro y no se puede
  arreglar. Tampoco un recurso que no cargó (una imagen): no es un error de
  código.
- **Solo en el sitio publicado.** En localhost está apagado; los verificadores
  lo prenden con `window.__erroresPrueba = { dsn }` y atrapan el envío.
- **Para prenderlo hacen falta DOS cosas**: el DSN en `js/errores.js` y su
  dirección (`oNNN.ingest.us.sentry.io`, exacta, no `*.sentry.io`: un comodín
  dejaría a un script inyectado mandar datos a cualquier proyecto de Sentry) en
  el `connect-src` de `_headers`. Sin la segunda, la CSP corta cada envío y
  solo lo dice en la consola de la persona. `verificar-errores.js` revisa las
  dos juntas.

**Al tocar `js/errores.js` o su cabecera, correr
`node herramientas/verificar-todo.js errores`**: que todas las páginas lo
carguen síncrono y con una ruta que llega, que al cargar no se baje la
librería, que lleguen un error del final del `<body>` y una promesa rechazada
(también desde `entreno/`), que no viaje nada del `?` ni del `#`, que lo de una
extensión no se mande y que el tope sea 10. Comprobado que discrimina: con
`defer`, con el tope en 30 y sin limpiar la pila, salta.

## Lo pesado se baja cuando se usa, no al entrar

La portada pesaba **7,9 MB** y tardaba 16 segundos en terminar de cargar con red
de celular. No era el diseño ni el CSS: eran tres archivos del bot que se
bajaban al abrir la página, jugara alguien o no.

- `js/oscar-book.js` traía el libro de aperturas **escrito adentro**: 2,9 MB con
  las 94.106 posiciones de las ~32.400 partidas de Oscar.
- `tablero-board.js` pedía al cargar la **procedencia** de cada jugada
  (`data/oscar-book-provenance.json`, 4,2 MB) — y en `index.html` el panel que
  la muestra **ni existe**: se bajaba entera para tirarla a la basura.
- …y arrancaba el motor Stockfish (587 KB de WASM) con un `preload()`.

Quien entra a leer que hay clases en vivo y se va sin tocar una pieza —que es
la mayoría— se descargaba los tres. Ahora:

- **El libro vive en `data/oscar-book.json`** y lo baja `chess-bot.js` con
  `cargarLibro()`, memoizado, la primera vez que al bot le toca mover. En
  `js/oscar-book.js` solo quedó `OSCAR_ELO_CALIB` (medio kilobyte), que sí hace
  falta enseguida: es con lo que el bot sabe con qué Elo juega en "Difícil".
- **La procedencia se pide cuando el bot juega su primera jugada del libro**,
  que es el primer momento en que el panel tiene algo que decir, y **solo en las
  páginas que tienen el panel**.
- **El motor y el libro se precalientan al tocar el tablero**, no al cargar la
  página. Entre que alguien agarra una pieza y la suelta hay tiempo de sobra,
  así que para quien juega no cambia nada.
- Los scripts del tablero van con `defer`.

Resultado medido en un navegador de verdad, con 4G lenta y el procesador a un
cuarto: **7,9 MB → 0,21 MB**, y el `load` de 16,6 s a 1,6 s.

**Si la descarga del libro falla, no pasa nada, y es a propósito**:
`getBookMoveForHash()` ya devolvía `null` para una posición que el libro no
conoce, así que sin libro el bot juega con el motor — exactamente lo que hacía
antes en cualquier posición fuera del repertorio.

Y ahí está el peligro de todo esto: **nada de esto da error**. Si el libro no
llega, el bot no falla — deja de jugar como Oscar y nadie se entera. Si mañana
algo vuelve a pedir el libro al cargar, tampoco falla nada: la portada vuelve a
pesar 8 MB en silencio. Por eso:

**Al tocar el tablero, el bot o lo que carga, correr `node
herramientas/verificar-carga-tablero.js`** (con el sitio en localhost:8777,
playwright y `npm install chess.js@0.10.3`). Comprueba las dos mitades en un
navegador de verdad: que al CARGAR no se pida ninguno de los tres pesos
pesados y que la portada quepa en 1 MB; y que al JUGAR sí se pidan, que el
libro llegue **completo** (cuenta las posiciones contra el archivo, porque un
JSON truncado o un 404 tampoco darían error) y que el bot conteste.

- **`_headers` le pone un día de caché a los dos archivos de datos.** Cambian
  cuando se regeneran con partidas nuevas, o sea casi nunca, y sin eso quien
  juega un par de partidas se los vuelve a bajar en cada visita. Que queden un
  día viejos no rompe nada — ahí está la diferencia con el CSS, que si queda
  viejo deja la página sin la mitad de sus clases (por eso `sw.js` va a la red
  primero). Un libro viejo es un repertorio de hace unos días.
- **El service worker no los guarda** (`/data/oscar-book` está en `NUNCA`):
  serían 7 MB en el teléfono de quien probó el tablero una vez. Jugar sin red no
  es algo que el sitio prometa.
- `img/oscar-avatar-160.jpg` existe porque el de 480 px se mostraba en casillas
  de 40 y 80 px. El grande se sigue usando donde de verdad se ve grande
  (`sobre-oscar.html`, a 256 px).

## Lo que frena el primer pintado

«Lo pesado se baja cuando se usa» arregló la portada; esto es lo mismo en el
resto del sitio. Se midió **cada página** en un navegador de verdad, con 4G
lenta (1,6 Mbps, 150 ms) y el procesador a un cuarto, y casi todas tardaban lo
mismo en pintar el primer texto que en terminar de cargar: nada se ve hasta que
llegan y corren todos los scripts síncronos del `<head>`. Lo que había ahí:

- **pdf.js (368 KB) en la clase en vivo**, síncrono, para una función que se
  usa de vez en cuando (leer un PDF y sacarle los diagramas). Ahora lo pide
  `js/pdf-diagramas.js` la primera vez que el profesor elige un archivo; si
  falla, avisa «No se pudo cargar el lector de PDF.» y el siguiente intento lo
  vuelve a pedir.
- **Los bancos de ejercicios en el `<head>`**: `data/puzzle-rush-data.js`
  (355 KB, Racha táctica y Te reto), `js/arbitraje-items.js` (387 KB, los dos
  de arbitraje y `examenes.html`), `js/diagnostico-items.js` (189 KB). Los usa
  el script del final de cada página, así que van **justo antes de `main.js`**,
  en el mismo orden: siguen llegando antes de quien los usa, pero la página ya
  se pintó.
- **chess.js se pedía a cdnjs** en 43 archivos: otro origen, así que antes del
  primer byte el celular abre una conexión nueva (DNS, TCP y TLS, unos 600 ms
  en 4G), y casi siempre síncrono, con la página en blanco mientras tanto. Ya
  vive en `js/vendor/chess.js` (ver «La librería de Supabase tampoco viene de
  un CDN»), y las mediciones de abajo cuentan esa mudanza.
- **three.js (589 KB) en `inscripcion.html`**, síncrono en el `<head>`, para
  el fondo animado de piezas: el formulario quedaba en blanco hasta bajarlo.
  Ahora no va en ningún `<script src>`: `cargarFondo3D()` lo pide cuando la
  página ya terminó de cargar, y la animación arranca al llegar (si no llega, el
  formulario funciona igual). Con 4G lenta el formulario queda listo
  (`DOMContentLoaded`) a los 1,9 s en vez de 5 s. Como la ruta va escrita en el
  código y no en un `src="…"`, `verificar-vendor.js` la busca también entre
  comillas, y sigue comprobando que llegue al archivo.
- **La hoja de Google Fonts frenaba el pintado** de las 107 páginas: otro
  origen más. Va con `media="print"` y `onload="this.media='all'"`: se baja
  igual, pero el texto sale enseguida con la fuente del sistema y cambia a Inter
  al llegar (que es lo que `display=swap` ya prometía). Sin JavaScript se queda
  con la del sistema, y el sitio sin JavaScript no funciona de todos modos.
- `nivel-de-arbitraje.html` cargaba **`main.js` dos veces**: cada botón tenía
  dos manejadores y el menú del celular y el del modo oscuro se abrían y se
  cerraban en el mismo clic. `academias.html` cargaba dos veces
  `marca-academia.js` (ese se protege y no corría dos veces, pero se bajaba);
  `academia-cabecera.py` ya no lo suma si la página lo carga.

Primer pintado (FCP), mediana de 3 a 5 corridas, con el servidor comprimiendo
como Cloudflare y los orígenes de terceros simulados con 600 ms:

| Página | Antes | Después |
|---|---|---|
| `sesion.html` (clase en vivo) | 2,85 s | 1,94 s |
| `racha-tactica.html` | 1,91 s | 1,21 s |
| `te-reto.html` | 1,90 s | 1,28 s |
| `examenes.html` | 1,93 s | 1,48 s |
| `arbitraje.html` | 1,51 s | 1,23 s |
| `nivel-de-arbitraje.html` | 1,60 s | 1,32 s |
| `entreno/diagnostico.html` | 1,62 s | 1,44 s |
| `index.html` | 1,05 s | 0,88 s |
| `cursos.html` | 0,97 s | 0,65 s |
| un artículo | 0,96 s | 0,78 s |
| `tablero.html` | 1,01 s | 0,81 s |
| `bot.html` | 1,47 s | 1,58 s |

- **`bot.html` sale 0,1 s peor, y es la medición**: el archivo «de cdnjs» lo
  entrega Playwright sin pasar por la red simulada —ancho de banda gratis—,
  mientras que el local comparte los 1,6 Mbps con los otros 26 scripts de esa
  página. En un celular las dos descargas pasan por la misma radio, y la de
  cdnjs además paga la conexión.
- Quedaba Supabase, que se llevaba casi todo lo que faltaba en la Academia:
  ver la sección que sigue.

### Supabase va al final del `<body>`

`js/vendor/supabase.js` (213 KB, ~55 KB comprimido) iba síncrono en el
`<head>` de 69 páginas —toda la Academia, el login, Unirse—, y detrás de él
entre 2 y 25 scripts más: su cliente, lo que lo usa y los módulos del tablero.
Nada se pintaba hasta que llegaban y corrían todos. Ahora van **justo antes
del primer script del `<body>`**, en el mismo orden que tenían.

- **En el `<head>` se quedan solo los que cambian la pantalla al cargar**:
  `adaptive-mode.js` (pone la clase del Modo Adaptado), `temas-plataforma.js`
  y los tres del tablero que ponen colores y estilo de pieza. Sacarlos sería
  pintar primero con los colores de otra persona. Ninguno depende de lo que se
  movió. La guardia de sesión tampoco se movió: lee `localStorage`, no
  necesita la librería.
- **Todo lo que usa `sb` arranca cuando la página ya se leyó** (`async`, o
  `DOMContentLoaded`); se revisaron uno por uno. Y lo que está en el `<body>`
  lo encuentra igual, porque va antes que cualquier script del `<body>`.
- **Supabase tiene que seguir corriendo PRIMERO entre los movidos.** La primera
  versión movía solo Supabase y lo que lo usa, y dejaba el resto en el
  `<head>`: el primer pintado mejoró, pero el cliente quedaba listo **hasta
  medio segundo después** (`sesion.html`), porque ahora corría detrás de los
  motores y el tablero. O sea, se veía antes pero los datos llegaban después.
  Moviendo todo el bloque con su orden, las dos cosas mejoran.
- **Los tres módulos del tablero que no pintan** (`board-themes`,
  `chess-piece-svg`, `pieza-preferida`) los pone ahora `tablero-cabecera.py`
  en su propio bloque `<!-- tablero-js -->` del `<body>`, en todas las páginas
  con tablero. Si se movieran a mano, la próxima corrida del generador los
  devolvía al `<head>`.
- **Nunca dentro de un bloque generado**: un script insertado entre
  `<!-- x: inicio -->` y `<!-- x: fin -->` lo borra el generador de ese bloque
  la próxima vez que se corre, sin avisar. Pasó en la primera prueba de este
  cambio: Supabase desapareció de las páginas con tablero.

Se comprobó cargando las 84 páginas tocadas con una sesión de prueba, antes y
después, y comparando los errores de JavaScript: los mismos (y con el cliente
cargado antes que la librería, a propósito, la prueba sí salta). Primer
pintado y cliente listo (FCP / `window.sb`), misma red que arriba:

| Página | Primer pintado | Cliente listo | Fin de lectura |
|---|---|---|---|
| `sesion.html` | 1,95 → 0,77 s | 1,43 → 1,51 s | 2,16 → 2,08 s |
| `clases.html` | 1,10 → 0,74 s | 1,02 → 1,00 s | 1,40 → 1,28 s |
| `juegos.html` | 1,22 → 0,77 s | 1,11 → 1,16 s | 1,45 → 1,31 s |
| `torneo.html` | 1,34 → 0,68 s | 1,21 → 1,33 s | 1,68 → 1,52 s |
| `informes.html` | 1,30 → 0,78 s | 1,17 → 1,23 s | 1,44 → 1,36 s |
| `entreno/aprender.html` | 1,13 → 0,68 s | 1,02 → 1,34 s | 1,62 → 1,67 s |
| `racha-tactica.html` | 1,23 → 0,68 s | 1,11 → 1,52 s | 2,02 → 2,04 s |
| `login.html` | 1,06 → 0,71 s | 1,01 → 0,99 s | 1,39 → 1,28 s |

- **«Cliente listo» empeora en algunas, y no es lo que importa.** Antes la
  librería corría antes de leer el `<body>`, pero nadie pedía datos con ella
  hasta el script de la página, que está al final: ese arranca con el «fin de
  lectura» (`DOMContentLoaded`), que quedó igual o antes (lo peor, +0,05 s).
  Lo que se corrió es que ahora el navegador pinta antes de llegar ahí, y ese
  pintado ocupa el procesador.

### El código de las páginas sale del HTML

Las pantallas grandes traían todo su código escrito dentro, en un `<script>`
de la página: `sesion.html` 237 KB, `informes.html` 183, `clases.html` 131.
Eso tiene dos costos que no dan ningún error:

- **Se baja entero en cada visita.** Un archivo de `js/` el navegador lo guarda
  en caché y solo pregunta si cambió; el código escrito en el HTML viaja con
  la página, cada vez.
- **Obliga a dejar `'unsafe-inline'` en la CSP** (`_headers`), que es lo que
  deja correr cualquier `<script>` escrito en una página, incluido uno que
  alguien lograra colar. Sacarlo es la meta; para eso no puede quedar código
  escrito en ninguna página.

**Se muda tal cual, de a una página**: el bloque pasa a `js/<pagina>.js` byte
por byte (con una cabecera que dice de dónde salió) y en su lugar queda un
`<script src>` **en la misma posición**. Un script clásico externo corre en el
mismo orden que el escrito en la página y sus `let`/`const` de arriba siguen
siendo globales, así que no cambia nada de lo que hace. Antes de mudar uno se
revisa que no use `document.currentScript` ni tenga un `</script>` escrito, y
después se recompila el CSS (`npm run css`): **tiene que quedar idéntico**, porque
el compilador ya mira los `.js` de hasta 350 KB.

- **La mudanza la hace `herramientas/mudar-script.py <página> js/<destino>.js`**,
  siempre igual: toma el bloque más grande, se niega si usa
  `document.currentScript`, es `type="module"`, trae atributos o tiene un
  `</script` escrito adentro, copia el bloque byte por byte (sin reindentar: un
  template literal de varias líneas cambiaría de contenido), deja el
  `<script src>` en su lugar y comprueba que el archivo termine con el bloque
  original. Un `<!--` dentro de un string que arma HTML no es problema.
- **Los verificadores que leen el código de una página** tienen que leerlo con
  `herramientas/lib/codigo-de-pagina.js` (el `.html` más su código mudado), no
  con `readFileSync` del `.html`: al mudar `informes.html`,
  `verificar-admin.js` dejó de encontrar lo que buscaba y el CI salió en rojo.
  Uno escrito de otra forma habría pasado sin comprobar nada.
  Con las trece de gestión aparecieron los que no se encuentran buscando el
  nombre de la página: los que **barren todos los `.html`** buscando código
  (`alert`, «quien usa `Avisos` carga el módulo», las rutas a `js/vendor/`,
  los enlaces legales, los PDF de administración) o la tienen en una lista de
  excepciones (`EXCEPTUADOS` de `verificar-tablero-preferido.js`). Esos no
  fallan: dejan de mirar la página. Se pasaron a `codigo-de-pagina.js`, y cada
  uno se rompió a propósito en un `js/<pagina>.js` para ver que salta. Los que
  barren el `.html` buscando **marcado** (la pantalla de carga, el «?», las
  migas, el tema) se quedan como están. Con las de juegos, lo mismo en
  `verificar-reloj-y-repeticion.js` («el reloj no se calcula con la hora de la
  computadora») y `verificar-ritmos.js` («no tiene su propia lista de
  ritmos»): una comprobación de que algo NO está es la primera que pasa sin
  mirar.
- `codigo-de-pagina.js` reconoce el código de una página por la **primera
  línea** del archivo (`/* El código de <pagina>.`): mirando toda la cabecera
  se llevaba `js/precios-acceso.js` como código de `precios.html`, porque la
  nombra, y `verificar-accesos.js` le encontraba los «₡» del módulo.
- `sesion.html` fue la primera: de 330 KB a 91 KB de HTML, y `js/sesion.js`.
  `informes.html`, de 227 KB a 42 KB, y `js/informes.js`. `clases.html`, de
  178 KB a 38 KB, y `js/clases.js`. `admin.html`, de 134 KB a 35 KB, y
  `js/admin.js`. Después, en grupo, las trece de gestión (cobros, formularios,
  configuración, academias, jugadores, coordinación, exámenes, asistencia,
  accesos, tareas, reportes, planes e inscripción), cada una a su
  `js/<pagina>.js`. `inscripcion.html` tiene su propio CSS
  (`tailwind-inscripcion.css`), que `css-construir.js` arma mirando solo esa
  página: su código mudado tuvo que entrar a esa lista (`INSCRIPCION`), o las
  clases que pone el script se habrían quedado sin estilo sin que nada avisara.
  Luego las diez de juegos (juegos, bot, tv, torneo, arbitraje, variante,
  partidas, niebla, lector de planillas y cuatro jugadores). Y por último las
  ocho de `entreno/`, que van a `js/entreno-<pagina>.js` (la página las carga
  con `../js/`). Con eso no queda ninguna página con un bloque de más de 20 KB.
  Después el límite bajó a **2 KB** (34 páginas más, 432 KB): primero las 18
  de juegos y ejercicios (te-reto, visualización, crazyhouse, cartas,
  coordenadas, estándar, nivel de arbitraje, Sonar, concentración, duelo,
  examen, racha táctica, precisión posicional, Confites, ilumina, torneos,
  Estudio y logros —esta a `js/logros-pagina.js`, porque `js/logros.js` es
  el módulo compartido—). Y después las 16 de gestión y páginas públicas
  (tienda, subgrupos, inscripciones, supervisión, tablero de academias,
  solicitudes, formulario, bienvenida, informe mensual, novedades, precios,
  elegir plan, campeones, cursos, login e inscripción). `inscripcion.html`
  tenía dos bloques: el fondo 3D va a `js/inscripcion-fondo.js` y el cliente
  de su base a `js/inscripcion-datos.js`, y los dos entraron a `INSCRIPCION`
  de `css-construir.js`. Con eso no queda ninguna página con un bloque de más
  de 2 KB escrito adentro.
- `mudar-script.py` y `verificar-carga-paginas.js` recorren el HTML en orden
  para encontrar los bloques: un `<script` escrito dentro de un comentario
  HTML no es un bloque. `inscripcion.html` tiene uno («ni en un
  `<script src>`»), y con la regex suelta la mudanza habría empezado en medio
  del comentario.
- `verificar-carga-paginas.js` lleva la lista `PENDIENTES` de las que todavía
  traen un bloque de más de 2 KB (el límite empezó en 20): **ya está vacía**. La
  lista solo se achica, así que una página nueva con un bloque grande falla:
  su código va a `js/` desde el primer día.
- Después se mudaron los nueve bloques chicos que quedaban (unirse,
  artículos, entreno/index y entreno/tactica, ciegos, offline, la red de
  seguridad de la invitación de `clases.html`, el enlace del correo de
  `bienvenida.html` y el botón de tema de `inscripcion.html`). `offline.html`
  lo sirve el service worker sin red: `js/offline.js` entró a su `CASCARON`
  y `VERSION` subió, o sin conexión la página habría salido sin su código.

#### Cuatro scripts en línea, iguales en todas las páginas

**Hoy son tres**: el de `fuentes` desapareció cuando las fuentes pasaron a
servirse desde el sitio (ver «Las fuentes las sirve el sitio»). La marca
`<!-- fuentes: inicio/fin -->` sigue, pero lo que pone es un `<link>`.

Lo que tiene que correr ANTES del primer pintado sigue escrito en la página:
un `<script src>` más en el `<head>` de cien páginas frena el pintado de
todas para tres líneas (ver `tema-cabecera.py`). Son cuatro, y los pone cada
uno su generador, detrás de su marca:

| Bloque | Qué hace | Lo pone |
|---|---|---|
| `guardia` | sin ninguna sesión guardada, al login antes de bajar nada | `academia-cabecera.py` |
| `oscuro` | la clase `dark` según lo guardado o el sistema | `cabecera-en-linea.py` |
| `tema` | el tema de plataforma (`data-tema`) | `tema-cabecera.py` |

**Cada uno es idéntico, byte por byte, en todas las páginas**: es lo que deja
autorizarlos en la CSP por su hash y sacar `'unsafe-inline'` de `script-src`.
Una versión distinta en una sola página quedaría bloqueada ahí, callada. Para
eso:

- La **guardia** ya no lleva escrita su página: la saca de
  `location.pathname`. Cloudflare sirve las páginas sin `.html`
  (`/entreno/estudio`) y las carpetas con barra (`/entreno/`), y el login solo
  acepta un `next` que termine en `.html`, así que se le devuelve la extensión
  (y `index.html` a una carpeta). El login va con ruta absoluta
  (`/login.html`), porque una relativa cambiaba con la profundidad.
  `verificar-guardia-sesion.js` ya no busca el nombre de la página escrito:
  **corre** la guardia con la dirección de cada una, con y sin `.html`, y
  mira adónde manda.
- El **modo oscuro** estaba escrito a mano en 115 páginas en cuatro formatos
  que hacían lo mismo. `cabecera-en-linea.py` reconoce esos cuatro y los
  cambia por el mismo bloque; uno que no sea exactamente uno de ellos no lo
  toca, porque sería código distinto.
- Las **fuentes** tenían `onload="this.media='all'"` en el `<link>`: un
  atributo `on…` es JavaScript en línea que ningún hash autoriza. Queda el
  `<link id="fuentes" media="print">` y, justo después, el bloque: si la hoja
  ya llegó la aplica, y si no, al llegar. Probado con la hoja respondiendo al
  instante y con 1,5 s de demora.

`verificar-csp.js` lo sostiene: ningún `<script>` escrito en una página que no
sea uno de esos cuatro detrás de su marca, cada uno con una sola versión,
ningún atributo `on…` ni `href="javascript:"`, y ningún archivo de `js/` que
arme HTML con `onclick="…"` (un `innerHTML` así también es JavaScript en
línea). `mudar-script.py` no muda esos cuatro: son de los generadores.

**La CSP ya no tiene `'unsafe-inline'` en `script-src`.** Autoriza esos cuatro
por su hash, que escribe `node herramientas/csp-hashes.js` en `_headers`.
Ojo con el orden: en cuanto la CSP lleva un solo hash, el navegador **ignora**
`'unsafe-inline'`, así que no se podía poner el primero antes de que no quedara
ningún otro script en línea. Si un generador cambia su bloque, cambia su hash:
`verificar-csp.js` falla (y dice que se corra `csp-hashes.js`) antes de que la
página llegue a producción con su bloque bloqueado. `style-src` sigue con
`'unsafe-inline'`: hay 64 atributos `style="…"`, y un estilo inyectado no
ejecuta código.

`verificar-csp-navegador.js` abre las más de 300 páginas con la CSP exacta de
`_headers` (el sitio local no manda las cabeceras: se le pone a cada página
interceptando la respuesta) y falla con cualquier violación de `script-src`.
Antes comprueba que un `<script>` metido en la página **no** corra: si
corriera, la CSP no se estaría aplicando y todo lo demás pasaría sin mirar.
También prueba, con la CSP puesta, que la guardia manda al login sin sesión,
que el modo oscuro se pone y que la hoja de fuentes se aplica al llegar. Roto a
propósito (sin el hash del modo oscuro): las 115 páginas que lo llevan saltan.

### Sin sesión, al login antes de bajar nada

Cada página de la Academia decide que no hay sesión en su propio script, **al
final**, después de bajar todo lo demás. Sin sesión, `sesion.html` bajaba
773 KB, `entreno/mates.html` 647 KB y `juegos.html` 509 KB solo para mandar al
login, y `juegos.html`, `torneos.html`, `clases.html` y otras ni siquiera
volvían: `login.html` sin `next`.

- **La guardia de sesión** (la pone `academia-cabecera.py`, justo después de
  `<meta charset>`) mira si hay una sesión guardada (`sb-<proyecto>-auth-token`,
  la clave de supabase-js; el proyecto se lee de `js/supabase-client.js`) y si
  no hay **ninguna**, detiene la carga y manda a `login.html?next=<la página>`.
- **`window.stop()` va ANTES de `location.replace()`**, y el orden importa. El
  navegador ya lanzó por adelantado los scripts del `<head>` (el *preload
  scanner*) antes de que la guardia corra: sin cortarlos, igual se bajaban 150 a
  200 KB. Al revés —navegar y después `stop()`— cancelaría la propia navegación
  al login. Medido desde la página original: de 390 a 773 KB a **10 KB** en la
  mayoría (hasta 107 KB si la hoja de estilos alcanza a llegar).
- **Solo decide lo seguro.** Con una sesión guardada, aunque esté vencida, no
  hace nada: la renueva o la rechaza el flujo de siempre. Si `localStorage`
  falla, tampoco. Si ya hay un `window.sb` (el doble que ponen los
  verificadores antes de cargar la página), se aparta.
- **`cobros.html` va sin guardia** (`SIN_GUARDIA`): sin sesión enseña su propia
  tarjeta de «Iniciar sesión», a propósito.
- `node herramientas/verificar-guardia-sesion.js` (sin navegador) comprueba que
  cada página de `PAGINAS` la lleve una vez, en su lugar, con la clave del
  proyecto, su propio `next` y una ruta al login que llegue.

**Al agregar un script o una página, correr
`node herramientas/verificar-carga-paginas.js`** (sin navegador): que ningún
script de más de 150 KB vaya síncrono en el `<head>` (tampoco Supabase), que
ninguna página cargue dos veces el mismo script y que la hoja de fuentes no
frene el pintado. `verificar-vendor.js` vigila además que nadie vuelva a pedir
chess.js a un CDN.

## De `herramientas/` solo se publica lo que pide una página

El worker sirve todo el directorio salvo lo de `.assetsignore`, y
`herramientas/` no se puede excluir entera: el navegador pide
`herramientas/cursos/catalogo.json` (armador de planes, tienda) y
`herramientas/torneos-universitarios/*.js` (cenfotec, utn, tacho, jdn-pz). Así
que se excluye por partes, y cada carpeta nueva quedaba abierta sin que nadie
lo notara. La auditoría del 21/11/2026 encontró que se podían bajar, con solo
escribir la dirección (todos daban 200 en el sitio publicado):

- las fuentes de los ocho cursos de pago (`herramientas/cursos/*.json`), que
  dejaban sin efecto el candado de `cursos/protegido/`;
- el banco del examen de rango con la solución de cada ítem
  (`herramientas/rangos/banco.sql`), el mismo caso que
  `js/diagnostico-items.js`;
- el SQL que retrata la base (`inventario-esquema.sql`, `arbitros-cr/`,
  `jdn-comites/`, `universidades/`), por la misma razón que `supabase/`;
- las grabaciones originales del rival del profe, los datos de trabajo de los
  generadores y un paquete de Python (`pglite-…whl`) que había entrado sin
  querer en la raíz (se borró del repositorio).

Los cursos van uno por uno en `.assetsignore`, y no con `!catalogo.json`, para
no depender de que el despliegue entienda la negación (no hay cómo probarlo en
la máquina). **`verificar-herramientas-publicadas.js`** aplica `.assetsignore`
a lo que git conoce y falla si algo de `herramientas/` queda publicado sin
estar en su lista `PERMITIDOS`: un curso nuevo, o una carpeta nueva de datos,
hace saltar el CI hasta que se excluya. También comprueba que lo que piden las
páginas siga publicado.

## Las páginas se enmarcan solo dentro del sitio

`_headers` decía `frame-ancestors 'none'` y `X-Frame-Options: DENY`: ninguna
página se podía meter en un marco, ni en otra del propio sitio. Desde que la
clase en vivo abre Coordenadas, 4×4 y los demás en una ventana encima del
tablero (ver «Los entrenamientos, en la clase» en `clase-en-vivo.md`), dice
`frame-ancestors 'self'` y `X-Frame-Options: SAMEORIGIN`, y `frame-src` suma
`'self'`.

- **Otro sitio sigue sin poder enmarcar ninguna**: lo que cuida el
  clickjacking (un sitio ajeno que tapa el nuestro con un botón falso) es que
  nadie de afuera pueda; un marco del propio sitio ya tiene todo lo que tendría
  esa página.
- **Los cursos protegidos no cambian**: los sirve el worker con sus propias
  cabeceras, todavía con `frame-ancestors 'none'` y `DENY`
  (`verificar-worker.js` lo revisa).
- Una página dentro de un marco con `?en-clase=1` se muestra sin encabezado ni
  pie (`js/main.js`); fuera de un marco no cambia nada.

## Metadatos: que el enlace se vea y la página se encuentre

Cada página pública lleva su descripción, su `canonical` y su bloque de Open
Graph, todo junto debajo del `<title>`. **Lo del Open Graph no es un detalle
acá**: el botón principal del sitio manda a WhatsApp, o sea que WhatsApp es por
donde se comparte esto, y sin `og:image` el enlace sale pelado.

- `img/og-ajedrez-integral.jpg` (1200×630) es la imagen que se ve al compartir.
  **No se edita a mano**: la genera `herramientas/og-imagen.js` con los colores
  de la paleta, así que si cambian se vuelve a correr (`node
  herramientas/og-imagen.js`, con playwright). Va en JPEG y no en PNG porque es
  un degradado: el mismo dibujo pesa 490 KB en PNG y 91 en JPEG, y WhatsApp
  descarta las previsualizaciones pesadas.
- `img/redes/` tiene las imágenes de las redes: la portada de Facebook
  (`portada-facebook.png`, 1640×624) y la publicación de Instagram
  (`instagram.png`, 1080×1350, 4:5). **Tampoco se editan a mano**: las genera
  `herramientas/imagenes-redes.js`, con la misma paleta y el logo, y el diseño
  común está una sola vez. Cada red recorta lo que se sube —Facebook, en el
  celular, deja solo el centro 16:9 de la portada; Instagram, en la cuadrícula
  del perfil, el centro 3:4 de la publicación—, así que el script **falla si
  algo del contenido se sale de la franja que siempre se ve**. En Facebook,
  además, la foto de perfil de la página tapa el centro de la mitad de abajo en
  el celular (la primera versión de la portada tenía ahí el lema y la
  dirección, y quedaban tapados): esa zona, medida en una captura real, va en
  `tapado` y el script falla si un texto cae debajo. Por eso el nombre, el lema
  y la dirección van arriba, y abajo solo hay textos cortos a los costados. Van en PNG porque
  las dos recomprimen lo que se sube y un JPEG recomprimido ensucia las letras.
  No las pide ninguna página, así que `img/redes/` está en `.assetsignore`.
- `img/redes/whatsapp/` tiene los **estados de WhatsApp** (1080×1920, 9:16),
  una serie de siete: clases en vivo, qué recibe cada estudiante, el
  diagnóstico, la accesibilidad, los tres pasos, el motor y Pareo Integral.
  Los genera el mismo script. WhatsApp pone encima la barra de avance y el
  nombre (arriba) y «Responder» (abajo), así que el contenido va entre los
  220 px de arriba y los 280 de abajo, y el script falla si algo se sale.
  Llevan la marca de Ajedrez Integral (no el logo con el nombre de Oscar),
  las fuentes del sitio incrustadas, y el contraste de cada par de colores
  medido contra el tono más claro del fondo. **Solo dicen lo que ya dice la
  portada**: si cambia allá (una cifra, un paso), se cambia acá y se vuelve a
  correr.
- Dos series más, con el mismo diseño: `img/redes/whatsapp-academia/` (la
  Academia por dentro: clase en vivo, cuestionarios con podio, entrenamiento,
  puntos e informes; abajo, «3 días gratis por WhatsApp», la prueba gratis que
  crea administración) y `img/redes/whatsapp-mesa-arbitro/` (la Mesa del
  árbitro: qué hace, los tres pasos, lo que comprueba y la bitácora; abajo,
  «Pide tu licencia por WhatsApp» y la vitrina de herramientas). Los textos
  salen de la documentación de cada pieza y de la ficha de la vitrina
  (`js/herramientas-arbitraje.js`); si cambian allá, se cambian acá.
- **Los estados de la herramienta de mesas llevan pantallas de verdad, de la
  versión al día: la del Centroamericano** (pedido del dueño: «que la gente
  vea cómo va a ver el torneo»; la primera tanda, de `mesa-arbitro.html`, «no
  corresponde a la herramienta actualizada»). Las saca
  `herramientas/capturas-centroamericano.js`: abre `centroamericano-arbitro.html`
  en una tableta (820 px, a 2x) y `centroamericano-mesas.html` a 1080 px, con
  los mismos dobles de Supabase que `verificar-centroamericano-mesas-pagina.js`
  (`herramientas/lib/doble-centroamericano-arbitro.js` y
  `-organizacion.js`, una sola copia; el de la organización vivía dentro del
  verificador) y el reloj en una mañana de ronda; aprueba la revisión previa,
  marca el inicio y que llegaron todas, guarda dos resultados, y fotografía
  cada parte en `img/redes/capturas/centroamericano/`. `imagenes-redes.js` las
  pone en un marco de tableta y falla si faltan. **El torneo es de ejemplo y
  cada imagen lo dice**; los nombres de las jugadoras son inventados a
  propósito, para no poner jugadores reales —muchos, menores— en una
  publicidad sin su permiso. Si la página cambia, se vuelven a sacar.
- **Las páginas que piden sesión llevan `noindex`** y no llevan `canonical`: no
  tiene sentido indexar una pantalla de acceso, y así no compiten con las
  públicas. Lo mismo `cursos/academia/`, que es el espejo del catálogo dentro de
  la Academia — si se indexara, competiría con `cursos/` por el mismo contenido.
- **El canonical va sin .html.** El `canonical`, el `og:url`, el `sitemap.xml`
  y los datos estructurados nombran la dirección **final**, la que Cloudflare
  sirve de verdad: `/cursos`, `/articulos/el-centro-del-tablero`, `/` para la
  portada. Una sola copia de la regla: `herramientas/lib/direccion_publica.py`
  (`direccion("cursos.html")` → `https://ajedrez-integral.com/cursos`), que usan
  `sitemap.py`, `datos-estructurados.py`, `verificar-metadatos.py`; los
  generadores de cursos y `torneo-universitario.js` escriben lo mismo.
  - **Antes apuntaba a la dirección con `.html`**, con el argumento de que
    «Cloudflare sirve además `/cursos` con el mismo contenido». Era falso:
    `/cursos.html` no sirve nada, contesta con un **307** a `/cursos` (ver
    «Cloudflare sirve las páginas sin .html»). O sea que el canonical, el
    sitemap y el og:url le decían a Google «la oficial es X» y, al pedir X,
    «X está **temporalmente** en otro lado». No daba ningún error: se veía en
    el panel de Cloudflare como miles de 3xx y en Google como un sitemap lleno
    de direcciones que redirigen. Se encontró el 5/11/2026.
  - **Los enlaces internos siguen con `.html` a propósito**: el servidor de
    prueba en la máquina y `verificar-rutas.js` trabajan con el archivo, y
    cada uno de esos 307 lo resuelve Cloudflare sin tocar el worker. Lo que va
    sin extensión es solo lo que se le dice a Google y a WhatsApp.
  - **`robots.txt` deja pasar las dos direcciones del diagnóstico**:
    `Allow: /entreno/diagnostico$` (la final) y la de `.html`. Con solo la de
    `.html`, Google seguía el 307 y caía en `Disallow: /entreno/`: el
    diagnóstico, la puerta de entrada del sitio, no se podía indexar.
  - `verificar-metadatos.py` falla si un canonical, un og:url o una dirección
    del sitemap lleva `.html`.
- `sitemap.xml` **no se escribe a mano**: lo arma `herramientas/sitemap.py`
  leyendo qué páginas NO tienen `noindex`. Si una página se abre o se cierra,
  se vuelve a correr y el sitemap se entera solo.
- **Una página sin enlaces ni sitemap no es necesariamente huérfana.**
  `ruta-a-la-beca.html` (Club Cenfotec, con `noindex`) no la nombra ninguna
  página a propósito: el enlace se comparte a mano. Confirmado con el dueño el
  10/11/2026, en una revisión que la había marcado para sacarla del sitio. Antes
  de mandar a `.assetsignore` algo que «nadie pide», preguntar.
  - **Los que barren `**/*.html` tienen que saltarse `node_modules/`.**
    `sitemap.py` y `verificar-metadatos.py` no lo hacían, y como `node_modules`
    está en `.gitignore` la falla solo aparece en la máquina de quien siguió las
    instrucciones de este mismo archivo y corrió `npm install`: el sitemap salía
    ofreciéndole a Google media docena de páginas internas de playwright, y no
    daba ningún error — quedaban escritas en el archivo y ya. `pwa-cabecera.py`
    y `verificar-voseo.py` ya lo hacían; ahora lo hacen los cuatro.
  - **Las dos listas de páginas exceptuadas de la app tienen que decir lo
    mismo.** `verificar-pwa.js` exceptuaba `libro-de-diagnostico-accesible.html`
    y `pwa-cabecera.py` no, así que el generador le ponía el `manifest` en cada
    corrida y el verificador no se quejaba nunca. Es un documento que se abre
    suelto, hasta por correo y sin red: declarar un `manifest` que no va a poder
    cargar es peor que no declararlo.
- Los datos estructurados (JSON-LD) los genera
  `herramientas/datos-estructurados.py` desde el propio HTML —título,
  descripción, fecha impresa del artículo, lista de cursos de la portada—, así
  que no se pueden desincronizar del contenido. Falta a propósito `offers` y
  `hasCourseInstance` en cada curso (precio, duración, modalidad): sin esos
  datos Google no muestra la ficha enriquecida, y se prefiere el marcado a
  medias antes que inventar números.
- **Todo esto se comprueba de una corrida**, sin instalar nada:
  `python3 herramientas/verificar-metadatos.py` (unos 330 chequeos). **Al tocar
  metadatos, correrlo**, y volver a generar sitemap y datos estructurados.
- Las fuentes (servidas por el sitio: ver «Las fuentes las sirve el sitio»):
  solo los pesos que el sitio usa. Inter en 400, 500, 600 y 700;
  **Merriweather solo en 700**, porque `font-serif` aparece 963 veces y
  siempre con `font-bold`, ni una sin peso. Antes se bajaban nueve archivos de
  fuente y se usaban cinco.
- `js/adaptive-mode.js` **sigue sin `defer` a propósito**: aplica la clase
  `adaptive-mode` en el `<html>` al ejecutarse, igual que el script del tema que
  está justo arriba. Con `defer` correría después de parsear el HTML y quien
  tiene el modo adaptado encendido vería un parpadeo con la página sin adaptar.

## Las fuentes las sirve el sitio

Inter, Merriweather y Quicksand salen de `fonts/` con su hoja `css/fuentes.css`,
y ya no de Google Fonts. Pedirlas a Google eran **dos conexiones a terceros
antes de poder pintar bien el texto**: una por la hoja y, recién cuando esa
llegaba, otra por el `.woff2`. Se había hecho en el PR #248 (19/9), que quedó
sin mergear; se rehizo sobre lo de hoy, con sus mismas mediciones.

- **Lo generan scripts, no se edita a mano**: `herramientas/fuentes-bajar.js`
  baja de Google los subconjuntos `latin` y `latin-ext` (el sitio está en
  español) y escribe la hoja; Inter es **variable**, un solo archivo para los
  cuatro pesos. `herramientas/fuentes-metricas.js` mide en un navegador el
  respaldo y lo agrega al final; `herramientas/fuentes-cabecera.py` pone el
  `<link>` en cada página, con la ruta relativa de su carpeta.
- **El respaldo se calcula, y por eso el texto no brinca.** Mientras la
  fuente viaja se pinta con Arial o Times ajustadas (`size-adjust` y los
  `override`) para que ocupen lo mismo: sin eso, al llegar la fuente cada línea
  se reacomodaba un 5,9 % (12,6 % en las serif). En la portada con 4G lenta el
  CLS bajó de 0,0868 a 0,0202 (medido en #248). Las pilas de
  `css-construir.js` llevan `Inter respaldo` y `Merriweather respaldo`.
- **No se precargan**, aunque el manual diga que sí: medido, precargar las dos
  deja el LCP de la portada en 1488 ms y no precargar ninguna en 1060 ms. Lo
  más grande de la pantalla es texto y lo que lo demora es `tailwind.css`; un
  `preload` le saca banda justo a eso. El salto ya lo evita el respaldo.
- **Quicksand, la de los títulos de tres temas** (Princesas, Unicornio,
  Sirenas), va declarada en la misma hoja y solo en 700. Declarada no le
  cuesta a nadie: el navegador baja una fuente solo cuando algo la usa. Antes
  el `<head>` (`tema-cabecera.py`) y `js/temas-plataforma.js` la pedían a
  Google al poner el tema; eso se quitó, y la clave vieja
  `plataforma_tema_fuente_v1` se borra al aplicar un tema.
- **Atkinson Hyperlegible, Comic Neue y Cinzel** son las de «Letra» en
  Configuración (y Cinzel, la de los títulos del tema Magia). Van igual que
  Quicksand: en la misma hoja, y se bajan solo si alguien las eligió. Ver «La
  letra se elige aparte del tema» en `tableros-y-apariencia.md`.
- **La CSP ya no deja pasar a Google** (`style-src` y `font-src` solo
  `'self'`): una etiqueta de Google copiada de una cabecera vieja se bloquea
  y se ve, en vez de funcionar a escondidas.
- La navegación anticipada que traía también #248 va aparte: ver «La
  navegación se adelanta».

`verificar-fuentes.js` lo sostiene: nada le pide fuentes a Google y la CSP no
lo deja, las 128 páginas piden la hoja con la ruta de su carpeta, los `.woff2`
existen, la pila de Tailwind lleva los respaldos, y en el navegador (una
página de cada profundidad pública) la hoja carga, Inter carga del propio sitio
y nada se precarga; con el tema Princesas, Quicksand se baja del sitio, y sin
tema no se baja. Falla con las fuentes de Google (probado antes del cambio).

## La navegación se adelanta, y solo con `prefetch`

Cada clic pedía la página en frío. Ahora, cuando alguien deja el mouse encima
de un enlace (~200 ms) o apoya el dedo, el navegador se baja la página antes
del clic: al soltar ya la tiene. Venía en #248 y se rehízo aparte, porque allá
eran un `<script type="speculationrules">` escrito en cada página, y la CSP de
hoy no deja pasar scripts en línea.

- **Las reglas van en `anticipar.json`** y las anuncia la cabecera
  `Speculation-Rules: "/anticipar.json"` del bloque `/*` de `_headers`. El
  archivo lleva `Content-Type: application/speculationrules+json`: **con otro
  tipo el navegador lo baja y no lo aplica**, sin dar ningún error.
- **Es `prefetch` y NUNCA `prerender`.** `prerender` ejecuta la página, y
  `js/tiempo-plataforma.js` inserta al arrancar una fila en
  `platform_activity_log`: pasar el mouse por «4×4» le apuntaría al alumno
  minutos de una página que nunca abrió, y esos minutos son los que el profesor
  ve en Informes y los que llegan a la casa. `prefetch` solo trae el HTML.
- `eagerness: moderate`: se dispara con intención (mouse quieto o dedo
  apoyado). Con `eager` bajaría todo lo que hay en pantalla —en el panel son
  veinte tarjetas— y gastaría los datos de todos para acertarle a una.
- **Se excluye** lo que no es una página o pesa: los `.pdf`, `cursos/recursos/`,
  cerrar sesión, `mailto:`, `tel:`, WhatsApp, `target="_blank"`, `download`.
  Se excluye por `selector_matches` (mira el enlace) y **no** por
  `href_matches`: ahí el `?` separa la dirección de sus parámetros, y un `/*\?*`
  dentro de un `not` excluía el sitio entero. La regla seguía bien formada y el
  navegador la aceptaba sin aplicarla.
- Las respuestas que arma el worker (`cursos/protegido/`) no llevan las
  cabeceras de `_headers`, así que ahí no hay reglas: es lo esperado.

`verificar-anticipar.js` lo sostiene sin creerle al archivo: levanta un
servidor propio que manda las cabeceras de `_headers` tal cual (CSP incluida;
reescritas por Playwright, el navegador ignora `Speculation-Rules`), pasa el
mouse por «Cursos» y mira que la descarga salga con `Sec-Purpose: prefetch`;
comprueba que un PDF y cerrar sesión no se adelanten, que no haya `prerender`
ni `eager`, y que la CSP no se queje. Probado rompiéndolo: sin el tipo, con la
trampa del `?` y con `prerender`, falla.

## La navegación se siente inmediata

«La navegación se adelanta» trae el HTML antes del clic; esto es lo que pasa
entre el clic y la página nueva. Se hicieron tres cosas, y se descartaron dos
más tentadoras a propósito.

**1. El service worker ya no frena cada clic (navigation preload).** Con un
service worker instalado, toda navegación pasa por su `fetch`, y si estaba
dormido —lo normal después de unos segundos sin actividad— el navegador lo
despertaba ANTES de pedir la página: de 50 ms a varios cientos en un celular,
sumados a cada clic. `sw.js` enciende `navigationPreload` en su `activate`:
el navegador pide el HTML a la red a la vez que lo despierta, y el `fetch`
usa esa respuesta (`evento.preloadResponse`). La red sigue yendo primero, lo
guardado sigue igual y, si la adelantada falla, se intenta una vez con
`fetch` antes de caer en `offline.html`.

**2. La página no parpadea en blanco (`@view-transition`).** `css/styles.css`
lleva `@view-transition { navigation: auto; }`: entre dos páginas del sitio el
navegador funde la vieja con la nueva en 160 ms. El encabezado tiene su propio
`view-transition-name` (`encabezado`), así que se queda quieto y solo cambia lo
de abajo — que es lo que hace que se sienta una app y no páginas sueltas.

- **Va dentro de `@media (prefers-reduced-motion: no-preference)`**: quien
  pidió menos movimiento cambia de página como siempre, sin fundido.
- El navegador que no lo conoce (Firefox, por ahora) lo ignora sin errores.
- `view-transition-name` tiene que ser único en la página: va en `#header`,
  que hay uno solo. No ponérselo a nada que se repita.
- **Cuando la página de llegada no pide la transición** (`inscripcion.html`,
  `offline.html`, un PDF), el navegador la cancela. Si la página vieja
  todavía está viva, eso rechaza las promesas de la transición y saldría como
  error de la página (`InvalidStateError: … ViewTransition opt-in disabled`):
  `js/errores.js` las atrapa en `pageswap` y `pagereveal`. **Va ahí, síncrono
  en el `<head>`, y no en `js/navegacion.js`**, que va con `defer`:
  `pagereveal` sale en el primer pintado, que puede llegar antes de que corran
  los scripts con `defer`, y una página que cambia antes de terminar de cargar
  (un marco de la clase en vivo al que el profe le pide otro entrenamiento) no
  tenía todavía quien escuchara. Así se escapó una vez en el CI
  (`verificar-clase-entrenamientos.js`: «AbortError: Transition was skipped.
  Navigation aborted»). Va antes del «apagado» de Sentry, para que atrape
  también con Sentry apagado. Pero cuando la
  cancelación llega con la página vieja ya descargándose, Chrome 153 la anota
  igual y no hay evento ni `unhandledrejection` donde atraparla (se probó: ni
  `preventDefault()` en `errores.js` la calla). La página cambia igual, sin
  fundido, así que en el sitio no importa; **en un verificador sí**, porque
  `verificar-ritmos.js` reemplazaba `torneo.html` por un doble que decía
  «ok» a secas, sin la transición, y fallaba a veces (una corrida sí, otra
  no). **Un doble de una página del sitio pide la transición como la de
  verdad** (`<style>@view-transition { navigation: auto; }</style>`): el
  problema era el doble, no la página.

**3. Una barra dice «ya va» (`js/navegacion.js`).** En el navegador, mientras
llega la página nueva se ve la ruedita de la pestaña. En la app instalada no
hay pestaña: durante ese medio segundo no pasaba nada en la pantalla, y la
gente volvía a tocar o creía que el botón no servía. Ahora una barra de 3 px
arriba crece mientras la página carga.

- Sale a los **100 ms**: si la página llega antes (adelantada por
  `anticipar.json`), no parpadea nada.
- Usa la Navigation API (el evento `navigate`), que ve también las
  navegaciones del código (`location.href = …`, que en la Academia son
  muchas); donde no existe, escucha los clics en los enlaces.
- **Solo para páginas de este sitio**, nunca un ancla de la misma página ni
  un enlace afuera: WhatsApp en el celular abre la app y la página se queda
  donde estaba, con la barra pegada. Por lo mismo se apaga sola a los 10 s
  (una descarga, un «¿Salir de la página?» cancelado) y en cada `pageshow`
  (volver con «Atrás» a una página guardada entera la devuelve tal como quedó).
- El color está medido: `accent-400` sobre el encabezado (`brand-800`) da
  7,8:1 en los ocho temas, con un borde de `brand-900` abajo para cuando no
  hay encabezado detrás. Con el color de una academia va **blanca**, que es
  contra lo único que ese color está medido. Es adorno (`aria-hidden`): el
  lector de pantalla ya anuncia la página nueva. Con «reducir movimiento»
  sale entera y quieta.
- La pone `pwa-cabecera.py`, con `defer`, en las mismas páginas que el
  service worker. Una página nueva la recibe al correr el generador.
- **El generador reemplaza su bloque en el mismo lugar**, y solo una página
  nueva lo recibe al final del `<head>`. La primera versión de este cambio lo
  sacaba y lo volvía a poner al final, y con eso la `<meta name="theme-color">`
  quedó DESPUÉS del bloque del tema, que es el que le pone el color: con
  Princesas la barra del celular seguía azul, sin ningún error. Lo atrapó
  `verificar-temas-plataforma.js` en el CI.

**Lo que se descartó:**

- **Servir de la caché primero, o `stale-while-revalidate`.** Es lo que más
  rápido haría cada página, y es exactamente la falla de «El service worker es
  deliberadamente tonto»: HTML nuevo con CSS viejo, que no da error. Para eso
  primero los archivos tendrían que llevar la huella en el nombre.
- **Dejar que «Atrás» devuelva la página guardada entera (bfcache) en la
  Academia.** Hoy casi ninguna página de la Academia entra al bfcache porque
  tiene abierto el socket de Realtime (la burbuja de conectados va en 65).
  Cerrarlo en `pagehide` y reabrirlo en `pageshow` funciona —los canales de
  supabase-js se vuelven a unir solos—, pero la mayoría de las páginas escucha
  cambios sin volver a leer al reconectarse (`clases.js`, `partidas.js`…): al
  volver, el panel mostraría las tareas como estaban antes de hacerlas, sin
  ningún error. Antes de eso, cada página con Realtime tendría que volver a
  leer en su `SUBSCRIBED`, como ya hacen `sala-juego.js` y `torneo.js`.

`verificar-navegacion.js` lo sostiene en un navegador de verdad: que la barra
salga mientras la página tarda (opacidad y `checkVisibility`, no la clase) y
se vaya al llegar, que no salga con un ancla ni con un enlace afuera, que
`pageshow` la apague, su contraste en la pantalla y en los ocho temas, que la
transición esté y se apague con «reducir movimiento», que el preload quede
encendido y la página llegue y se guarde con él, y que las 128 páginas
carguen `js/navegacion.js`. Probado rompiéndolo: sin el preload, sin el
filtro de otro sitio y sacando la barra de una página, falla.

## El encabezado ocupa su propio espacio

El encabezado del sitio es `sticky top-0`, **no `fixed`**, y esa es la razón por
la que ninguna página tiene que compensar su altura a mano. Antes era `fixed` y
cada página descontaba esa altura por su cuenta: `pt-16 md:pt-20` en el `<main>`,
un `<div class="hidden lg:block h-8">` suelto, `pt-28` en los artículos, `pt-32`
en las pantallas de carga, `pt-20 min-h-screen` en las de acceso. Seis maneras
distintas de escribir el mismo número.

El problema es que la altura real cambia de cuatro formas —en `md`, en `lg`
cuando aparece la barra de arriba, al hacer scroll (`#header.scrolled` la baja a
3.5rem) y en modo adaptado, que sube la tipografía a 112%—, y ninguno de esos
números escritos a mano se entera. Con `sticky` el encabezado está en el flujo:
ocupa su espacio solo, se pega al hacer scroll y no hay nada que descontar.

- **Regla: si te encontrás compensando a mano una altura que el navegador ya
  sabe calcular, es que hay que dejarlo calcular.**
- `html { scroll-padding-top }` en `css/styles.css` es lo que hace que saltar a
  un ancla no deje el destino debajo de la barra — incluye el propio "Saltar al
  contenido principal". Sin eso, `scroll-behavior: smooth` lleva el destino
  exactamente a donde la barra lo tapa.
- Las alturas del encabezado son `min-h-*`, nunca `h-*`: con altura fija, en
  modo adaptado el contenido se sale de la caja en vez de empujarla.
- **Al encogerse, el encabezado usa dos umbrales, no uno** (`js/main.js`: se
  encoge pasando de 80px de scroll y se agranda bajando de 20px). Estar en el
  flujo tiene un precio: cuando `.scrolled` le quita 24px, todo lo de abajo
  sube 24px y el navegador corrige el scroll para que el contenido no se mueva
  (*scroll anchoring*), así que `scrollY` baja 24px. Con un solo umbral en 30,
  cualquier scroll quieto entre 31 y ~54px lo devolvía debajo del umbral, se
  agrandaba, volvía a pasarlo… unas 60 veces por segundo: el encabezado
  temblaba y se veía doble (lo reportaron en `sesion.html`, pero pasaba en
  todo el sitio). El hueco entre los dos umbrales tiene que ser más grande
  que lo que cambia la altura, también en modo adaptado.
  `verificar-encabezado-scroll.js` deja el scroll quieto en cada posición y
  mira que la clase no cambie sola.
- Lo que quiere ocupar la pantalla entera resta la barra en vez de sumarle
  padding: `min-h-[calc(100vh-5rem)]`, no `pt-20 min-h-screen` (que daba una
  página más alta que la pantalla).

## Dentro de la Academia no hay encabezado de marketing

Decisión: quien ya inició sesión no vuelve a ver el encabezado ni el pie del
sitio público. Hasta este cambio los compartían las 76 páginas del sitio por
igual — la portada, un artículo, **y también** el panel de Clases, un
ejercicio de Entrenamiento o la partida en vivo con el profesor: Inicio,
Cursos, Artículos, Jugar contra el profe, el botón "💬 Inscríbete" (que invita
a inscribirse a quien ya está inscrito) y la barra de arriba con "🏆 ¡Te
reto!" y "TV en vivo". Nada de eso rompía nada — es exactamente la clase de
falla que no truena: un alumno resolviendo un ejercicio o mirando su registro
de clases tenía ahí arriba seis destinos que no tienen nada que ver con lo
que estaba haciendo, y de ahí a irse por donde no corresponde hay un clic.

- **El criterio es "exige sesión", no la carpeta ni el nombre.** Una página
  cae en esto si redirige a `login.html` sin sesión (`location.href =
  "login.html"`) o si la pide con `requireLoginThenGate()`. Por eso
  `entreno/diagnostico.html` y `nivel-de-arbitraje.html` **quedan afuera** a
  propósito: se pueden hacer sin cuenta, están pensadas para llegar desde un
  buscador, y ahí el encabezado público —con su enlace a "Cursos" y su
  "Inscríbete"— es lo que corresponde mostrarle a quien todavía no es alumno.
  `cobros.html` **sí** entra aunque no redirija (muestra un aviso de "inicia
  sesión" en vez de mandar a otra página): es una página que solo tiene
  sentido con cuenta, igual que el resto.
- **Aplica a todo el mundo con sesión, profesor y administración incluidos.**
  No es una regla solo para alumnos: dentro de la Academia nadie necesita el
  menú de marketing, y tenerlo iba a la deriva por página según quién la
  escribió — algunas ya traían un encabezado reducido a mano (`entreno/*` sin
  "Cursos" ni la barra de arriba), otras el completo. Ahora es una sola forma.
- **El encabezado queda en dos elementos: el logo y el interruptor de
  tema.** El logo lleva de vuelta a `clases.html` (el panel, no `index.html`)
  — es la puerta de salida de cualquier página de la Academia, con un
  `sr-only` ("— panel de la Academia") para quien no lo intuye por el nombre.
  Sin menú no hace falta el botón de hamburguesa ni el `#mobile-menu`:
  `js/main.js` ya los busca con `if (menuToggle && mobileMenu)` antes de
  engancharlos, así que su ausencia no rompe nada.
- **El pie queda en una sola línea** (`&copy; 2026 Ajedrez Integral…`), la
  misma que ya traían de antes los `entreno/*` y algunas páginas de
  `cursos/academia/`: se pareja el resto en vez de inventar una tercera
  forma.
- **`herramientas/academia-cabecera.py`** hace el cambio y se puede correr
  todas las veces que se quiera: reemplaza el único
  `<header id="header">…</header>` y el único `<footer>…</footer>` de cada
  página de su lista, así que una corrida encima de otra da lo mismo. **Al
  agregar una página nueva que exige sesión, sumarla a la lista `PAGINAS` del
  script y correrlo** — copiar el encabezado de otra página de la Academia a
  mano es exactamente como esas 76 páginas terminaron todas con el mismo
  encabezado de marketing.
- Las páginas públicas (`index.html`, `cursos.html`, `cursos/<curso>.html`,
  `tv.html`, `te-reto.html`, `bot.html`, `tablero.html`, los dos
  diagnósticos públicos, etc.) **no se tocan**: siguen con el encabezado y el
  pie completos, porque ahí sí hace falta poder llegar a cualquier parte del
  sitio y la invitación a inscribirse tiene sentido.

### Las migas de pan: el camino de vuelta, igual en todas

Debajo del encabezado de la Academia va una franja con el camino: «🏛️
Academia › Juegos › Niebla de Guerra». Antes cada página se escribía su propio
enlace para volver, y había de todo: «← 🏛️ Academia», «Volver al panel»,
«← Panel», «← Volver al panel de Clases», un botón en `sesion.html`, dos enlaces
sueltos en la barra de cada ejercicio de Entrenamiento… y varias páginas sin
ninguno. El único camino de salida seguro era saber que el logo lleva al panel.

- **Las pone `herramientas/academia-cabecera.py`**, con la misma lista
  `PAGINAS`: una página nueva de la Academia las recibe al correr el script.
  `NOMBRE_Y_PADRE` dice cómo se llama cada página y **de cuál cuelga**. El
  camino se arma subiendo hasta `clases.html`, que es la raíz y no lleva migas.
  El padre es desde donde se llega de verdad (Niebla cuelga de Juegos, el
  examen de Exámenes, Actualizaciones de Administración), no la carpeta. Una
  página de `PAGINAS` que no esté en `NOMBRE_Y_PADRE` **hace fallar el
  script**, para que nadie la agregue sin decir de dónde cuelga. Los cursos de
  `cursos/academia/` no hace falta anotarlos: su nombre sale del `<title>`.
- **Van FUERA del encabezado, no adentro.** El encabezado es `sticky`: cada
  renglón que se le suma se come pantalla en todas las páginas con tablero. La
  franja se va con el scroll como cualquier otro contenido. Se alinea con el
  logo (el `max-w-7xl` del encabezado), no con el contenido de cada página,
  que tiene anchos distintos.
- **Se quitaron los «←» sueltos que llevaban al mismo lugar.** Un destino no
  va dos veces. Se quedaron los botones de los estados de error y de acceso
  denegado («← Volver a la Academia» debajo de «Esta página no es para tu
  cuenta»): ahí el botón ES lo que se le ofrece a quien no puede seguir. También
  se quedaron los «volver» de adentro de una herramienta («← Todos los
  niveles», «← Todas las lecciones»), que no salen de la página.
- **El «← Mis cursos · Panel de Academia» de los cursos salía de un
  generador** (`herramientas/curso-generar-formacion.py`): se quitó de ahí
  también, o volvía al regenerar.
- **Dos páginas tocan sus migas desde su propio código**, y ninguna más debería:
  - `sesion.html`: salir de la clase por las migas o por el logo cierra antes
    el registro de asistencia del alumno (`stopPresenceLog()`), igual que lo
    hacía su botón «← Academia». Si no, el registro diría que el alumno siguió
    en la clase hasta que se venció la conexión.
  - `subgrupos.html`: cuando quien coordina abre los subgrupos de un profesor,
    le agrega el paso «Coordinación», que es de donde vino.
- Los enlaces van **subrayados** (el color no va solo) y el paso actual va con
  `aria-current="page"`, sin enlace. El `<nav>` se llama «Estás en».
- Lo comprueba `herramientas/verificar-avisos.js`: todas las páginas con el
  encabezado de la Academia tienen un solo bloque de migas justo debajo del
  encabezado, cada paso existe, el primero es el panel, y en la pantalla se ven,
  no desbordan a 360 px y pasan AA en claro y en oscuro.

### El «?» de la guía, para el equipo docente

Al lado del botón de tema, las páginas de la Academia que la guía del profesor
explica llevan un «?». Lleva al capítulo de la guía que habla de esa página:
Informes al capítulo «Informes», Niebla al capítulo «Jugar», un curso al
capítulo «Los cursos de la Academia».

- **Es del equipo docente**: quien da clase (`role = 'profesor'`, y con eso
  quien coordina o supervisa) y quien administra, igual que la tarjeta
  «📘 Guía del profesor», que va en «Tu cuenta» del panel docente
  (`PANEL_DOCENTE`) y en «Revisar el contenido» del de administración. Al
  alumnado no se le ofrece: su tarjeta es `soloDocente`. Primero fue solo de
  administración, mientras la guía se escribía; el dueño la abrió al equipo
  docente cuando quedó revisada contra el sitio de hoy (octubre de 2026: rutas
  del panel nuevo, botones con su nombre actual, lo que se agregó a la clase en
  vivo y lo que dejó de ser del profesor, como el lector de planilla y el
  arbitraje del equipo).
- El enlace llega en el HTML **escondido** (clase `hidden`), y
  `js/ayuda-guia.js` lo destapa a ese equipo. Quien administra mirando «como
  estudiante» (`js/modo-vista.js`) no lo ve, porque ese rol no lo tiene;
  «como profesor» o «como supervisor», sí.
- La guía no se protege con esto: es una página pública. Lo que se decide es a
  quién se le **ofrece**.
- **El capítulo va por su `id`** de `herramientas/guia/contenido.json`
  (`AYUDA_GUIA` en `academia-cabecera.py`), no por su número. El número del
  ancla (`#cap-N`) se calcula al generar, con el mismo orden con que
  `guia-profesores.js` escribe las anclas. Reordenar la guía no deja un «?»
  apuntando al capítulo de al lado, y un `id` que no existe hace fallar el
  script.
- **Solo llevan «?» las páginas que la guía de verdad explica.** Un «?» que
  lleva a un capítulo que no habla de la página es peor que no tenerlo: quien
  lo abre lee el capítulo entero buscando algo que no está. Por eso, antes de
  sumar una página a `AYUDA_GUIA`, se le escribe su apartado. Así entraron
  después la asistencia presencial y el horario (en «La clase en vivo»), los
  subgrupos (en «Tareas»), los cupos de acceso (en «Administración») y un
  capítulo nuevo, «Supervisión y academias», con el informe mensual,
  supervisión, academias y el tablero por academia. Cada apartado se escribió
  leyendo la página y su decisión, no de memoria. Siguen sin «?» Novedades, la
  tienda (todavía cerrada), Sonar y la vista de jugador de administración.
  Al abrirla al equipo docente entraron también las de su día a día que la
  guía revisada ya cuenta: crear la cuenta de un alumno (en «Lo primero»), los
  cuestionarios (en «La clase en vivo»), los proyectos (en «Planes»), el
  cuaderno y la libreta de torneos (en «Informes»), la preparación de rivales
  (en «Jugar») y repasar las clases (en «Archivos»).
  `verificar-ayuda.js` comprueba que cada una de esas siete páginas lleve a SU
  capítulo.
- Se abre en otra pestaña, para no perder lo que se estaba haciendo, y el
  nombre accesible lo dice: «Ayuda: capítulo «Informes» de la guía del
  profesor (se abre en otra pestaña)».
- Lo comprueba `herramientas/verificar-ayuda.js`:
  - que cada ancla exista en la guía y sea el capítulo que dice su nombre;
  - que llegue escondido;
  - que lo vea un profesor y quien administra (también «como profesor»), y no
    una alumna ni administración mirando «como estudiante»;
  - el contraste contra el encabezado.

### Ctrl + K en toda la Academia

En cualquier página de la Academia, **Ctrl + K** (⌘ + K en Mac) lleva al
buscador del panel (`clases.html?buscar=…`), que encuentra tarjetas y
personas. Si había texto seleccionado, llega ya buscándolo: seleccionar «María
Rojas» en una lista y apretar Ctrl + K la busca.

- Lo pone `herramientas/academia-cabecera.py` (`js/atajo-buscar.js`, con
  `data-arriba` para volver a la raíz desde `entreno/` o `cursos/academia/`).
- **No va en tres páginas, a propósito**:
  - `clases.html` tiene su propio atajo, que lleva al campo sin recargar;
  - `sesion.html`, porque salir de la clase en vivo tiene que cerrar antes la
    asistencia del alumno (lo hacen sus migas y su logo), y un atajo que cambia
    de página por su cuenta se la saltaría. Ahí Ctrl + K trae el buscador de
    herramientas de la clase, sin salir (ver «Buscar una herramienta sin salir
    de la clase» en clase-en-vivo.md);
  - `examen.html`, porque salir del examen cuenta como salida y lo congela.
- Solo Ctrl + K, no «/»: fuera del panel hay tableros, ejercicios y cuadros de
  comandos donde «/» es parte de lo que se escribe.
- Lo comprueba `herramientas/verificar-atajo.js`:
  - que las 65 páginas lo carguen con su ruta y las tres de la excepción no;
  - que Ctrl + K y ⌘ + K lleven al panel con lo seleccionado;
  - que una «k» sola no haga nada;
  - que desde `entreno/` suba bien.

## Los avisos son de la página, no del navegador

`alert()`, `confirm()` y `prompt()` quedaron **prohibidos en todo el sitio**. En
su lugar va `js/avisos.js`:

| Antes | Ahora | Para qué |
|---|---|---|
| `alert("Listo")` | `Avisos.avisar(texto)` | Un mensaje arriba que se va solo a los 6 s |
| `alert("No se pudo…")` | `Avisos.avisar(texto, { tipo: "error" })` | No se va solo: se cierra con ✕ |
| `alert()` que hay que leer sí o sí | `await Avisos.alerta(texto, { titulo })` | El aviso de salida de un examen, el usuario de una cuenta nueva |
| `if (!confirm(…)) return` | `if (!(await Avisos.confirmar(texto, { titulo, aceptar, peligro }))) return` | La función tiene que ser `async` |
| `prompt()` | `await Avisos.pedir(texto, { etiqueta, valor })` | Devuelve `null` si se cancela, como `prompt()` |
| varios `prompt()` seguidos | `await Avisos.formulario({ titulo, campos })` | El pago de un cobro: monto, método (una lista, ya no se escribe) y comprobante |

Por qué se cambió: había más de cien en veinte páginas. No seguían el modo
oscuro ni el tema, congelaban la página entera (con el reloj de una partida
adentro), en el celular parecían un error del sistema, el botón decía siempre
«Aceptar» y no dejaban ofrecer «Deshacer».

- **El botón dice lo que va a pasar** («Eliminar», «Rendirme», «Mandar
  ahora»), nunca «Aceptar». Así se entiende sin leer la pregunta. La pregunta
  va en `titulo` y la consecuencia en el texto.
- **Con `peligro: true`** el botón va en rojo y **el foco arranca en
  «Cancelar»**: un Enter apurado no borra nada. Escape siempre cancela, y al
  cerrar el foco vuelve al botón que abrió el diálogo.
- **De a un diálogo por vez**: si se piden dos seguidos, el segundo espera.
- **Con un diálogo abierto, los mensajes van adentro de él.** Un diálogo modal
  deja inerte todo lo de afuera: un mensaje que saliera en la página se veía
  detrás, oscurecido, y su «Deshacer» no se podía tocar. Ahora la zona de
  mensajes se muda al diálogo modal que esté abierto (también los que ya
  estaban a la vista cuando se abre), y al cerrarse vuelven a la página con su
  tiempo y su botón intactos.
- **Un mensaje de error no se va solo.** Un error que desaparece mientras uno lo
  lee es un error que no se leyó. Los de «listo» sí se van, y mientras el mouse
  o el foco están encima no se van: nadie tiene que alcanzar «Deshacer» contra
  el reloj.
- **«Deshacer» en vez de preguntar, solo donde deshacer es de verdad
  devolver la fila.** Hoy son dos: borrar un PGN propio en Archivos (se
  borra, y «Deshacer» lo vuelve a insertar igual: mismo id, carpeta y fecha) y
  quitar un encargado que uno mismo apuntó en Informes (vuelve con su id,
  frecuencia, hora, día y último envío, así el próximo informe sale cuando
  tocaba). De esas filas no cuelga nada, y quitar un encargado no manda correo. Donde algo cuelga en cascada (una tarea y sus
  renglones, un examen y sus respuestas) o hay un correo que ya salió, se sigue
  preguntando antes: reinsertar la fila no devolvería lo que se borró con ella
  ni desmandaría el correo. Cualquier otro «Deshacer» nuevo tiene que pasar la
  misma prueba antes de reemplazar una confirmación. El PGN de OTRO profesor (lo que borra
  quien administra) y el encargado que apuntó otra persona también se
  preguntan: sus políticas de insert exigen `profesor_id = auth.uid()` y
  `creado_por = auth.uid()`, y no se podrían devolver tal cual.
  `verificar-informes.js` comprueba las dos ramas.
- **Una sola forma de avisar.** Ocho páginas (academias, accesos, asistencia,
  cobros, coordinación, informe mensual, subgrupos y supervisión) tenían su
  franja `#aviso` propia, arriba del contenido: quien había bajado a una fila
  del final apretaba «Guardar» y el «listo» o el error salían donde no los
  veía, cada página con sus colores y su tiempo (cobros la escondía a los 6
  segundos, las demás nunca). Ahora su `avisar(texto, malo)` llama a
  `Avisos.avisar` y la franja no existe. Se quedan dos, que no son mensajes
  sino el estado de la página: la de `tablero-academias.html` y la de
  `novedades.html` dicen que la página no se pudo cargar y ocupan el lugar del
  contenido. Tampoco son esto las regiones `#aviso` de Sonar y de Confites:
  narran la partida. Los verificadores leen los mensajes con
  `mensajesVisibles(page)` de `herramientas/lib/avisos-prueba.js`, que mide
  con `checkVisibility()`.
- Se carga con `<script src="js/avisos.js"></script>` en el `<head>`, **sin
  `defer`**: los scripts de cada página van al final del `<body>` sin `defer`
  y corren ANTES que uno diferido, así que un aviso pedido mientras la página
  arranca encontraría `Avisos` sin definir.
- **Los verificadores contestan los diálogos apretando sus botones**, con
  `herramientas/lib/avisos-prueba.js` (`contestarAvisos` como init script o
  dentro del cliente falso). Lo que la página mostró queda en
  `window.__avisos`, y lo que hay que escribir se prepara en
  `window.__respuestas`. Ya no sirve `page.on("dialog")` ni pisar
  `window.confirm`.
- **Contestado un diálogo, se espera a que se vaya antes de la próxima
  tecla**: `page.waitForFunction(() => !document.querySelector("dialog[data-avisos]"))`.
  El botón lo cierra con `d.close()`, pero el evento `close` —que saca el
  diálogo de la página y le devuelve el foco a donde estaba— llega en una
  tarea aparte. En el CI cargado cayó entre el foco que pone un localizador y
  su `press("Enter")`: el foco volvió al título y el Enter se perdió
  (`verificar-panel.js`, «con Enter y «Ver los planes»…», en los PR #1082 y
  #1086). Se reprodujo soltando el `close` en la tarea siguiente al foco.
- `herramientas/verificar-avisos.js` barre **todo** el sitio buscando un
  `alert(`/`confirm(`/`prompt(` nuevo (sin contar comentarios), revisa que toda
  página que llama a `Avisos` cargue el archivo, y prueba en el navegador el
  comportamiento de arriba con el contraste medido.

## Las pantallas de carga y las listas vacías

**Toda pantalla de carga (`#loading`) tiene la misma forma**:

```html
<div id="loading" role="status" class="min-h-[50vh] flex flex-col items-center justify-center gap-3 …">
  <span aria-hidden="true" class="… animate-spin motion-reduce:animate-none"></span>
  <p class="text-sm">Cargando…</p>
</div>
```

Había cinco formas escritas a mano (`pt-16`, `py-20`, `py-24`,
`min-h-[calc(100vh-5rem)]`, con y sin `<p>`), y en 45 páginas. Una página nueva
se copiaba de cualquiera.

- `role="status"`: el lector de pantalla dice que está cargando. La ruedita va
  con `aria-hidden`, porque es adorno, y se queda **quieta** para quien pidió
  menos movimiento (`motion-reduce:animate-none`).
- El texto va en su `<p>` y cada página conserva el suyo («Comprobando tu
  sesión…», «Cargando tu panel…»). Cuando algo falla, la página escribe el
  error con `loading.textContent = …`. Eso reemplaza también la ruedita, y está
  bien: un error no tiene que seguir girando.
- `clases.html` la lleva en `#loading-spinner`, porque su `#loading` también
  contiene la pantalla de error.

**Las listas vacías de trabajo dicen qué hacer**, nombrando el botón tal como
se llama en la pantalla, entre comillas latinas. Un «Todavía no hay nada» a
secas deja a la persona delante de una caja vacía sin saber si está rota. Por
ejemplo: «Todavía no le has mandado ninguna tarea a nadie. Arma la primera
arriba, en «Asignar una tarea».» Las demás ya lo hacían (Cobros, los encargados
de Informes, Juegos, Torneos).

Lo comprueba `herramientas/verificar-estados.js`:

- que las 45 pantallas de carga tengan la forma compartida;
- que las listas vacías de tareas, exámenes, planes, horario y archivos nombren
  su botón, y que ese botón exista;
- en la pantalla, que la ruedita gire, que con «reducir movimiento» se quede
  quieta y que el texto tenga contraste AA en claro y en oscuro.

Al agregar una pantalla de carga, se copia la de arriba. Al agregar una lista
vacía de trabajo, se escribe su paso siguiente y se suma a `VACIAS` del
verificador.

## El punto de restauración: la base no vivía en ninguna parte

`RESTAURAR.md` es el documento operativo —qué hacer si algo falla— y esto es
por qué existe. El sitio siempre estuvo respaldado: es un repositorio de git,
se vuelve atrás con una etiqueta. Lo que no estaba respaldado era **todo lo
demás**, y no daba ningún error porque la plataforma funcionaba igual.

- **Las 179 migraciones de la Academia vivían SOLO en Supabase.** Ahí están las
  62 tablas, las 110 funciones, las 176 políticas de RLS y los 20 triggers: o
  sea, quién ve a quién, quién puede escribir qué y todas las decisiones que
  este archivo explica. Si ese proyecto se perdiera o alguien borrara de más,
  no había de dónde reconstruirlo. Ahora están en `supabase/migraciones/`
  (y las 5 del proyecto de inscripciones en `supabase/migraciones-colegios/`),
  bajadas de `supabase_migrations.schema_migrations` **y comprobadas una por
  una con su md5**: una migración transcrita a medias se ve igual de bien que
  una entera, y la diferencia solo aparece el día que hay que restaurar.
- **Cinco Edge Functions estaban desplegadas y no estaban en el repositorio**:
  `notificar` (el VAPID y el cifrado `aes128gcm` escritos a mano, o sea lo más
  difícil de rehacer de todo el sitio), `chess-results-proxy`, `ocr-scoresheet`,
  `enviar-resultado-arbitraje` y `bootstrap-admin`. Es el mismo agujero que ya
  se había tapado de a una con `cobros-recordatorios`, `informes-encargados` y
  `admin-manage-users`; ahora están las 14.
- **El retrato del esquema** (`supabase/esquema/`) no restaura nada: sirve para
  comprobar, DESPUÉS de restaurar, que no falte ninguna política ni ningún
  trigger. Un esquema al que le falta una política se ve perfecto y deja
  abierto —o cerrado— algo que no era.

### Los datos de la gente: copias diarias del plan Pro, y una copia afuera

**Los datos de la gente están en las copias diarias de Supabase.** La
organización pasó al plan **Pro** (la base, a tamaño **Small**), que guarda una
copia automática por día con **siete días** de ventana. Comprobado el 30 de
setiembre de 2026 en Database › Backups: ocho copias seguidas, del 23 al 30.
Antes, en el plan gratuito, debajo de los datos no había nada, y lo que se
borraba se perdía.

Las copias diarias no cubren dos cosas, y por eso queda también el volcado a
mano (detalle en `RESTAURAR.md`, «Lo que las copias diarias no cubren»):

- **Los archivos de Storage.** La copia guarda la fila que describe un archivo,
  no el archivo. Hoy casi no hay (los logos de `academia-marca`), pero los
  adjuntos de formularios y las justificaciones lo necesitan, y por eso
  existe `herramientas/respaldo-storage.js` (ver «Los archivos de Storage se
  respaldan aparte», abajo).
- **Una copia fuera de Supabase.** Las copias diarias viven donde vive la base:
  si se pierde el proyecto o la cuenta, se pierden con él.

`herramientas/respaldo-datos.sh` es esa copia de afuera: `pg_dump` con la
cadena de conexión por variable de entorno (nunca escrita en el repositorio) y
la salida en `respaldos/`, que está en `.gitignore` **y** en `.assetsignore`.
Los dos candados son para el mismo descuido: ahí adentro van cédulas y correos
de menores, de git no se borra nada, y el despliegue sube la carpeta de
trabajo, no lo que hay en git.

- **`.assetsignore` ahora excluye `supabase/` entero.** El worker sirve TODO el
  directorio, así que lo que no se excluya queda publicado: las migraciones son
  el modelo de permisos completo, y publicarlas es regalarle a cualquiera el
  mapa de por dónde buscarle la vuelta. Ninguna página las pide.
- **Y también `CLAUDE.md` y los scripts de `herramientas/`**, por la misma
  razón: este archivo explica el modelo de permisos entero. De `herramientas/`
  se excluye todo MENOS `herramientas/cursos/`, porque su `catalogo.json` lo
  piden `planes.html`, la tienda y el catálogo de Tareas — excluir la carpeta
  entera les dejaría la lista de cursos vacía, sin ningún error.
- **Un volcado que depende de que alguien se acuerde de correrlo, tarde o
  temprano no se corre.** Por eso lo principal son las copias diarias, que no
  dependen de nadie, y el volcado queda para antes de una migración que toque
  datos y para tener una copia afuera.

### Los archivos de Storage se respaldan aparte

Salió de la revisión para ISO 27001 (control 8.13, copias de seguridad): el
cuadro de `RESTAURAR.md` decía «en ninguna parte todavía» en la fila de los
archivos subidos, y eso lo nota cualquier auditor. Hoy son pocos (los logos),
pero las justificaciones de ausencia traen constancias médicas y los adjuntos
de formularios traen documentos de menores: cuando empiecen a llegar, no se
puede empezar a respaldar recién ahí.

- **`respaldo-storage.js` baja todos los buckets**, también los privados, con
  la clave de servicio **por variable de entorno** (la misma regla que la
  cadena de `respaldo-datos.sh`). Deja los archivos en
  `respaldos/storage-<fecha>/` y un `manifiesto.json` con el sha256 de cada uno
  y la configuración de cada bucket.
- **Pagina siempre.** Storage lista por páginas, igual que PostgREST: una
  carpeta con más archivos que una página se respaldaría a medias sin ningún
  aviso. Y baja a las subcarpetas, porque Storage no tiene carpetas: una
  entrada sin `id` es el prefijo de otras rutas.
- **Comprueba lo que bajó**: si llegan menos bytes de los que dice Storage,
  falla y dice cuál; y al terminar vuelve a leer del disco cada archivo y lo
  compara con el manifiesto. Un respaldo cortado se ve igual que uno entero.
- **`restaurar-storage.js` recrea cada bucket como era**: un bucket privado
  recreado como público dejaría las constancias médicas a la vista, y eso no
  da ningún error. No pisa lo que ya está (salvo con `--pisar`), y si un
  archivo del respaldo no cuadra con su sha256, no sube ninguno.
- **Las políticas de Storage no van en el respaldo**: son de la base y
  vuelven con las migraciones.

`verificar-respaldo-storage.js` prueba los dos scripts contra un Storage de
mentira (un servidor local), sin red ni claves: subcarpetas, páginas, bytes
iguales, una descarga cortada, el bucket privado que vuelve privado, no pisar
y el respaldo dañado. Probado que falla: sin paginar y sin comparar el tamaño,
saltan tres comprobaciones.

### Al aplicar una migración o desplegar una función, actualizar el respaldo

**Correr `node herramientas/verificar-punto-restauracion.js`** (no necesita
red, ni navegador, ni el sitio servido). Comprueba que no falte ninguna pieza
—las migraciones, las 14 funciones con su código, los inventarios, los cuatro
archivos de Cloudflare— e imprime la **huella** md5 de las migraciones, que se
compara contra la base con la consulta que el propio script deja escrita. Si no
coincide, hay migraciones aplicadas que no están respaldadas. Está probado que
falla de verdad: quitando una migración y una función, saltan las dos.

Un respaldo a medias no da ningún error —la carpeta está, los archivos se
ven— y eso solo se descubre en el peor momento posible.

- **El archivo respaldado es lo que se APLICÓ, byte a byte, y no una versión
  mejor comentada.** Ya pasó una vez: una tanda aplicó su migración sin el
  encabezado de comentarios y después guardó el archivo CON él. El respaldo se
  lee mejor y la huella deja de cuadrar, así que a partir de ahí el verificador
  no puede distinguir «hay algo sin respaldar» de «alguien le agregó una línea
  al archivo». El porqué va en este archivo, que es donde se lee; la migración
  guarda lo que corrió. (Y el md5 se calcula sobre el archivo tal cual, así que
  tampoco lleva el salto de línea final si lo guardado no lo trae.)

`ocr-scoresheet` se bajó tal cual estaba y traía tres formas de voseo
(«Avisá al profesor», «Probá con una foto»). Se corrigieron en el repositorio
y ya está desplegada (versión 2), igual que `admin-manage-users` con su «elegí
un plan».

### La etiqueta del punto de restauración se pone a mano

`RESTAURAR.md` nombra el **commit** del estado bueno, no una etiqueta, y es a
propósito: las credenciales de una sesión de Claude Code en la web empujan
ramas pero reciben un **403 con `refs/tags`**, así que la etiqueta no se crea
sola por más que el commit sí quede en `main`. Un documento que mandara a
`git checkout restauracion-…` con esa etiqueta sin existir sería justo el fallo
callado de siempre: se lee bien, y el día que hace falta no está.

El comando queda escrito en `RESTAURAR.md` para correrlo desde una máquina con
permiso de escribir etiquetas.

### La huella no cuadraba: lo anotado en la base no era el archivo

El 17/10 la huella de `schema_migrations` no coincidía con la del repositorio,
y no por un cambio de esquema: todo lo que dicen esas migraciones está
aplicado (se comprobó política por política, 119 de 119, y las tablas y
funciones de las consultas de arbitraje). Era la anotación:

- **Seis archivos tenían un salto de línea al final que la base no**
  (`apply_migration` guarda el texto sin él) y **tres tenían el comentario de
  cabecera agregado después** (las de los JDN: tableros, jugadores, partidas).
  Mismo SQL, otro md5.
- `20261010191238_jdn_comites_sin_licencia` estaba aplicada y anotada, pero
  **nunca se guardó en el repositorio**: se armó el archivo con su texto exacto.
- `20261008195500_consultas_arbitraje` estaba aplicada y **no anotada**.
- `20261011031200_politicas_rls_sin_duplicar` estaba anotada **sin texto**
  (`statements` nulo).

Se arregló dejando en la base el texto exacto de cada archivo (el criterio de
siempre: `statements` = el archivo entero), sin tocar el esquema. Los saltos de
línea se sumaron en la base sin copiar texto; las cabeceras y la de arbitraje
se mandaron con una guarda que solo escribe si el md5 da el del archivo.

**La de `politicas_rls_sin_duplicar` se corrió a mano en el editor SQL de
Supabase**: su texto lleva `drop policy`, y por `execute_sql` toda consulta con
`drop` pide una confirmación aparte que en la sesión web nunca llega (se
cuelga; ver «Retos, marcador, regalos y bromas» en puntos-y-premios.md).
Pegado desde Windows, **cada salto de línea llegó como `\r\n`** y la huella
salió otra; se arregló en la base con `replace(…, E'\r', '')`, con una guarda
que solo escribe si el md5 da el del archivo. Si se vuelve a pegar algo a mano,
mirar la huella que devuelve antes de darlo por bueno. Y al aplicar una
migración, guardar el archivo **sin** el salto de línea final o sumárselo en
la base: si no, el desfase vuelve.

### El 21/10, otra vez: comentarios agregados después de aplicar

Cuatro días después la huella volvía a no cuadrar, ahora con veintitrés
migraciones:

- **Doce tenían comentarios agregados después de aplicar**: torneos y duelo
  (17-18/10), prácticas de Formación Ajedrez y profesores que también son
  alumnos (20/10). No había ninguna corrección sin aplicar. Se comprobó línea
  por línea: cada línea de lo aplicado está en el archivo, en el mismo orden,
  y lo que sobra son solo comentarios y líneas vacías.
- **Siete tenían el salto de línea final** que la base no.
- **Tres estaban aplicadas y no estaban en el repositorio**:
  `20261019042746_arbitros_cr_festivales`, `20261021044459_grabaciones_clase`
  y `20261021051602_grabaciones_clase_tema_y_duracion`. Las dos de las
  grabaciones se aplicaron esa misma noche desde otra sesión que todavía
  no había subido su rama, la segunda mientras se hacía esta comparación.
- **Una estaba en el repositorio y no anotada en la base**:
  `20261018204456_profe_lee_tareas_y_examenes_de_sus_alumnos`. Se corrió en
  el editor SQL (su propia cabecera lo dice), y las dos políticas en la base
  son las del archivo.

**Esta vez el arreglo fue al revés que el 17/10: el archivo quedó igual a lo
aplicado**, como dice CLAUDE.md («tal cual se aplicó»). Si se reescribe el
renglón de la base para que coincida con un archivo editado después, el
renglón deja de decir lo que de verdad se corrió. Los comentarios que salieron
de los archivos siguen en la historia de git (en `main` hasta `b873fa2`). Lo
que explicaban ya está en las secciones de `docs/decisiones/` que ellos mismos
citaban.

**La regla: los comentarios de una migración van ANTES de aplicarla.** Una vez
aplicada, el archivo no se toca. Lo que haga falta explicar después va en
`docs/decisiones/`. Y una migración aplicada se sube a una rama apenas se
aplica, no al terminar el resto del trabajo: mientras tanto el punto de
restauración no cuadra para nadie.

**Cómo encontrar la diferencia sin copiar el texto entero.** Se pide, por
migración, el md5 corto de cada línea de lo aplicado:

```sql
select version, string_agg(left(md5(l), 8), ' ' order by n)
from supabase_migrations.schema_migrations m,
     lateral unnest(string_to_array(array_to_string(m.statements, E'\n\n'), E'\n'))
       with ordinality as u(l, n)
where version in ('…') group by version;
```

Se compara contra el md5 de cada línea del archivo (la subsecuencia común más
larga). Si toda línea de la base está en el archivo, lo aplicado se rearma con
las líneas del archivo, sin copiar texto a mano. Solo se bajan las líneas que
falten. Al final, el md5 del archivo entero tiene que dar el de la base.

**Lo que lleva `drop` se corrió en el editor SQL de Supabase**: anotar la del
18/10 y borrar las tablas temporales de la carga universitaria (ver «Las
tablas temporales de la carga universitaria» en `juegos-y-torneos.md`). Por
`execute_sql` y `apply_migration` las dos se colgaron (la confirmación aparte
de siempre). Se mandó un solo bloque `do`, todo o nada:

- tiene el texto exacto de cada archivo, con `replace(…, E'\r', '')`;
- se niega a seguir si el md5 no da el del archivo;
- corre ese mismo texto con `execute`, que acepta varias sentencias;
- y lo anota en `schema_migrations` con `on conflict do nothing`.

Así lo que corre y lo que queda anotado son el mismo texto, byte a byte.

**El 10/12, una más.** Al aplicar la de los baños del albergue la huella no
cuadraba: `20261208180731_centroamericano_enlaces_practica` tenía una cabecera
de comentarios que no estaba en lo aplicado (las sentencias, idénticas). Se
dejó el archivo igual a lo aplicado, como el 21/10; la cabecera sigue en la
historia de git (PR #1664) y lo que explicaba está en la sección de los QR de
práctica de `juegos-y-torneos.md`.

## Realtime escucha solo lo que la pantalla muestra

Pregunta del dueño del sitio: «¿aguanta 10 mil usuarios?». Las páginas sí, porque
las sirve Cloudflare. Lo que no aguantaba era el Realtime de Supabase: **Realtime
revisa la RLS de cada cambio una vez por cada persona que lo escucha, en un solo
hilo** (así lo dice su documentación: subir de máquina casi no lo mejora). Una
escucha sin filtro funciona perfecto con diez personas: la página descarta lo que
no es suyo y no da ningún error. Con mil, cada cambio se convierte en mil
lecturas.

- **El chat de la clase** (`subscribeChat()` en `js/sesion.js`) escuchaba todos
  los mensajes de todas las clases. Ahora el alumno filtra `student_id=eq.<yo>`
  y quien da clase `student_id=in.(<sus alumnos>)`, en tandas de 100 porque
  Realtime no acepta más valores en un `in`. **El DELETE va aparte y sin filtro**:
  Realtime no filtra borrados. Son raros (solo «Vaciar esta conversación») y el
  callback ya descarta los ajenos.
- **Las listas de Competir** (`js/competir.js`) escuchaban todo cambio de
  `game_rooms` y `fourplayer_games`, y cada jugada actualiza su fila: con cada
  movida de cualquier partida, todas las pantallas de Competir volvían a pedir
  las dos listas enteras (con `select("*")`, las jugadas incluidas). Ahora
  escuchan el INSERT, el DELETE y solo el UPDATE con `status=eq.finished`, que es
  la única actualización que cambia una tarjeta (las partidas nacen `playing` y
  el `check` solo admite esos dos estados). Las recargas se juntan en una por
  segundo y esperan si la pestaña está escondida, y `game_rooms` pide solo las
  columnas de la tarjeta.
- **El aviso de partida nueva** (`js/juego-aviso.js`, en todas las páginas de la
  Academia) escuchaba todas las partidas que nacían en la plataforma. Ahora son
  dos escuchas, `white_id` y `black_id`, porque un filtro mira una sola columna.
  La de cuatro jugadores se deja sin filtro: los asientos son un jsonb.
- **El canal de presencia de Competir (`juegos-en-linea`) sigue siendo uno solo
  para toda la Academia**, porque retarse es justo lo único que se comparte
  entre academias (ver «Retar a quien está en línea»). Partirlo cambiaría a
  quién se puede retar, y eso lo decide el dueño del sitio, no el rendimiento.
  Lo que sí se hizo: la lista se pinta a lo sumo una vez cada medio segundo,
  porque con mucha gente llegan varios `sync` por segundo.
- **La práctica, del lado de quien da clase** (`escucharPartidasDeLaRonda()` en
  `js/sesion.js`) escuchaba todas las partidas de práctica de la plataforma, y
  cada jugada actualiza su fila: en la hora pico del 29/9 fueron 703 jugadas,
  y Realtime revisaba cada una contra cada profe y supervisor conectado en
  cualquier clase. Ahora filtra `session_id=eq.<su ronda>`: al empezar otra se
  cierra ese canal y se abre el nuevo, y al quedar suscrito se recarga la lista
  una vez, por si una partida nació mientras tanto o se cortó la conexión. Los
  DELETE no traen `session_id`, así que no llegaban antes tampoco
  (`aplicarCambioDePractica` los descartaba). Un canal viejo que todavía no
  terminó de cerrarse no pinta nada: cada oyente compara su ronda con la que se
  escucha. `verificar-practica-ayuda.js` comprueba el filtro.
- **Quedan sin filtro, anotadas con su porqué**, las escuchas que abren pocas
  pantallas (la TV, el panel de partidas guardadas, el lado del profesor en
  las preguntas). `torneo.js` sobre `game_rooms` ya se acotó a las mesas de la
  ronda, con `id=in.(…)` (ver «Las jugadas llegan siempre» en
  `juegos-y-torneos.md`).

`verificar-realtime-filtros.js` (sin navegador) recorre `js/` y falla ante
cualquier `postgres_changes` sin `filter` que no sea DELETE ni esté en su lista
de excepciones, y también ante una excepción que ya no se usa. Está probado que
falla de verdad: quitándole el filtro al chat, salta en las dos escuchas.

## Lo que marcó el asesor de rendimiento

Del asesor de rendimiento de Supabase (28 de setiembre de 2026, 143 cuentas):

- **Seis claves foráneas sin índice** (`encuestas_curso`, `insignias`,
  `salas_torneo`, `trofeos_ajustes`): se agregaron, con el sufijo `_fk` de las
  demás. Sin índice, borrar un perfil recorre cada una de esas tablas entera.
- **`Ejercicios Lichess` no tenía clave primaria.** Se le puso `PuzzleId`, el id
  de Lichess (comprobado antes: 343 161 filas, ninguna nula, todas distintas).
- **Las 45 «políticas permisivas múltiples» NO se juntaron, a propósito.**
  Postgres ya combina con `OR` las políticas permisivas de una misma tabla y
  acción en una sola condición: escribirlas juntas a mano da el mismo plan. El
  aviso es de estilo, no de velocidad. En cambio, reescribir 25 tablas de
  permisos (varias con roles distintos, `public` en una y `authenticated` en la
  otra, o una `ALL` que habría que partir) es exactamente el tipo de cambio que
  abre o cierra algo sin dar ningún error. Lo que sí pesa es **cómo** pregunta
  cada política (el conjunto una vez, no fila por fila: ver «La RLS de las
  tablas de actividad arma el conjunto UNA vez»), y eso ya está hecho en las
  tablas que crecen.
- **Los 31 «índices sin usar» tampoco se borraron**: el proyecto tiene menos de
  un mes y sus estadísticas de uso son de un puñado de personas. Un índice que
  hoy nadie usa puede ser el que sostiene un informe con mil alumnos.

## La base saturada del 29/9: qué la cargaba y qué se hizo

El 29 de setiembre, a las 6 p. m., con 4 clases abiertas, unos 25 alumnos en
clase y otras 17 personas en la plataforma, la base cortó consultas por
*statement timeout* y tres grupos no pudieron dar clase. Eran solo unas **4
consultas por segundo**: el problema no es el volumen, es la máquina. El
proyecto estaba en el **plan gratuito** (base Nano, procesador compartido), que
aguanta ratos de actividad pero frena cuando la carga se sostiene. **Esa misma
noche se pasó a Pro con la base Small** (de 224 MB a 512 MB de `shared_buffers`,
de 60 a 90 conexiones): eso es lo que lo resuelve. Lo de abajo baja la carga y
hace que una base lenta no bloquee, pero no reemplaza el tamaño: si el aviso de
abajo empieza a llegar seguido, es la señal para subir otro escalón.

Cómo se decidió qué tocar: **por tiempo total de base, no por número de
pedidos.** Leer el perfil propio se pedía unas 2400 veces por hora (cada página
lo lee 4 o 5 veces, desde módulos distintos), pero cuesta 1-2 ms por la llave:
juntarlas ahorra unos segundos de base por hora. Lo que pesaba era lo que tarda
cientos de milisegundos y va en cada panel. (Después se juntaron igual, por
otra razón: ver «El perfil propio, una lectura por página».)

### Lo que cada página pedía de nuevo

`mi_acceso()`, `mi_marca_academia()` y `mis_academias_supervisadas()` iban en
**cada página de la Academia** (unas 500 veces por hora cada una) para contestar
casi siempre lo mismo.

- **`js/acceso-vigente.js` recuerda un «sí» 5 minutos** (sessionStorage, por
  pestaña y por cuenta). **Un «no» no se recuerda nunca**: quien acaba de pagar
  entra en la página siguiente. Lo peor que puede pasar es que a alguien a quien
  se le venció le siga abriendo las páginas cinco minutos más, sin poder guardar
  nada: el candado de verdad está en la base (`acceso_vigente()`).
- **`js/marca-academia.js` no vuelve a preguntar la marca durante 10 minutos**
  (localStorage, donde ya la guardaba para pintarla sin parpadeo). Se da por
  fresca solo si llegaron las dos respuestas: sin la lista de academias, quien
  supervisa varias se quedaría sin su franja. **Cambiar de academia activa y
  guardar la marca en `academias.html` la olvidan** (`MarcaAcademia.olvidar()`),
  así quien hizo el cambio lo ve enseguida; los demás, en unos minutos.

### Dos funciones del panel, más livianas (mismo resultado)

Migración `20260930040202`. Comprobadas impersonando en SQL: la huella (md5 de
todas las filas) de 21 respuestas —7 cuentas, alumnos y profesores, con y sin
`p_profesor`— es **idéntica antes y después**.

- **`resumen_del_mes()`** (los puntos del mes en el panel del alumno): para un
  alumno armaba el resumen COMPLETO de cada clase del mes de sus profesores y
  después se quedaba con su renglón. Ahora solo entran las clases que dio quien
  llama o en las que aparece, que las junta `interno.clases_donde_aparezco()`
  (las mismas cinco fuentes de `resumen_de_la_clase()`: asistencia, respuestas,
  práctica, partidas y turnos). Alumnos: de 100-180 a **13-20 ms**; un profesor
  con 23 alumnos en el mes: de 289 a 76 ms.
  - Probado primero con las cinco como `EXISTS` dentro de la consulta: al alumno
    le daba lo mismo, pero **al profesor le sumaba 10-20 ms** en cada llamada
    (planificar las políticas de cinco tablas). Por eso van en una función
    `SECURITY DEFINER` aparte, que devuelve **solo ids de clases de quien
    llama**.
- **`mis_clases()`** (la pide cada página del alumno): buscaba «mi fila» con
  `auth.uid()` sin envolver, **sin índice**, y recorría `profiles` entera
  evaluando su política (cuatro subconsultas) en cada fila. Ahora «yo» sale por
  la llave: de 16-22 a 2-11 ms. Sigue `SECURITY INVOKER`: la videollamada la
  decide la RLS de `profesor_videollamada`.
- `panel_profesor()` (87 ms con la base tranquila) se midió y se dejó: se pide
  una vez por panel de profesor, pocas veces por hora.

### Los resúmenes del mes, de una sola vez y no clase por clase

Migración `20261121224429`. Ya con el arreglo de arriba, `resumen_del_mes()` y
`ventajas_perdidas_del_mes()` seguían entre lo que más tiempo de base gastaba
(222 y 284 ms de promedio, picos de 4 s). La causa: llamaban a
`resumen_de_la_clase()` / `ventajas_perdidas()` **una vez por clase**, y como
son `SECURITY INVOKER`, cada llamada volvía a calcular desde cero las
subconsultas de las políticas de RLS de seis tablas (`my_profile`, la lista de
alumnos, coordinación…) para diez o veinte filas de datos.

- **La lógica vive ahora en una versión para varias clases**
  (`resumen_de_las_clases(uuid[])`, `ventajas_perdidas_de_las_clases(uuid[])`):
  una consulta para todo el mes, y la RLS se calcula una vez. Las de una clase
  son esa misma función con un arreglo de un elemento, así que la lógica sigue
  en un solo lugar. Siguen `SECURITY INVOKER`.
- **El profe que juega en su propia clase se excluye con `LEFT JOIN`**, no con
  `JOIN`: antes era un `select created_by` suelto que, con la clase invisible
  por RLS, daba NULL y no excluía a nadie. Con `JOIN`, una clase invisible se
  habría llevado todas sus filas.
- **`ventajas_perdidas_del_mes()` elegía las clases del alumno recorriendo
  todas las `practice_sessions` visibles**, con `es_mi_profesor()` fila por
  fila (~0,35 ms cada una), para quedarse con unas pocas. Ahora las busca por
  llave: `s.id = any (array(select session_id … de mis partidas))`. Un
  `in (select …)` o un CTE `materialized` NO bastan: el planificador sigue
  eligiendo el recorrido (medido, mismo tiempo).
- **Comprobado impersonando, antes de aplicar** (transacción que se deshizo):
  104 respuestas con huella idéntica (4 profesores y 6 alumnos, con y sin
  `p_profesor`, más las de una clase). Profesor con 16 clases: resumen de 136 a
  39 ms, ventajas de 108 a 20 ms. Alumnos: resumen igual, ventajas de 95-130 a
  5-41 ms.

### Lo que falta, y es lo más grande

**Realtime** (`realtime.list_changes`) es, con diferencia, lo que más tiempo de
base consume en total: cada cambio de una tabla escuchada se comprueba contra la
RLS de cada suscriptor. Pasar lo más frecuente de la clase (el tablero, las
partidas de práctica) a mensajes directos (*broadcast*) casi no toca la base.
Es un cambio grande, que queda pendiente. Las partidas entre alumnos ya dieron
el primer paso: la jugada viaja también por un canal privado de Broadcast y la
base solo la confirma (ver «La jugada viaja por Broadcast, y las pre-jugadas»
en `juegos-y-torneos.md`); siguen escuchando `game_rooms` para eso. La práctica con reloj volvía a bajar
la lista entera de partidas, con los nombres, por cada jugada (797 veces en la
hora de la caída): eso ya lo arregló #606 (`aplicarCambioDePractica` usa la
fila que trae Realtime), que entró a las 8:18 p. m. del 29, **después** de la
caída. Desde entonces esa lectura casi no aparece en los registros.

### Lo que se escucha por Realtime tiene que estar publicado

Una tabla que el sitio escucha con `postgres_changes` **y que no está en la
publicación `supabase_realtime` no manda nada**: la suscripción se abre sin
error y la página se queda con lo que cargó. Y una tabla publicada que nadie
escucha le da trabajo a Realtime en cada cambio, para nada. Las dos pasaron
(migración `20260930145834`):

- `torneo.js` escuchaba `tournaments`, `tournament_registrations`,
  `tournament_rounds` y `tournament_pairings`, filtradas por torneo, y ninguna
  estaba publicada. Quien miraba un torneo interno no veía el resultado de una
  partida ni la ronda nueva hasta recargar (las jugadas sí llegaban, por
  `game_rooms`). Se publicaron: la RLS de cada una decide qué le llega a cada
  uno, igual que al leerla, y cambian poco (una inscripción, una ronda, un
  resultado).
- `class_attendance` estaba publicada y **nadie la escucha**: solo se escribe
  (`upsert`) y se lee (`select`). Se sacó.

**Una tabla que entra a Realtime lleva, en la misma migración, la política
restrictiva `verificacion_en_dos_pasos`** (ver «La verificación en dos pasos» en
`permisos-y-roles.md`): Realtime no pasa por el candado de PostgREST, lee con la
RLS de cada tabla. Las cuatro de torneos entraron sin ella y quedaron así unos
siete minutos, hasta `20260930150549` (estaban vacías: no se filtró nada).
`verificar-dos-pasos-base.js` lo detectó en el CI.

`verificar-realtime-publicadas.js` (sin navegador) compara las tablas que
nombran los `postgres_changes` de `js/` —también las que se recorren en una
lista, como en `competir.js` y `torneo.js`— con las líneas `realtime` del
retrato del esquema. Una tabla nueva que se escuche va a la publicación en su
misma migración; una que se deje de escuchar, sale. Con el retrato de antes de
este arreglo, salta en las cinco.

**Son dos proyectos y dos retratos**: las tablas de la Academia salen de
`inventario-academia.txt` y las de «Base de Colegios» (`arena_partidas`, que
escucha la sala de arena, `js/sala.js`) de `inventario-colegios.txt`. La
verificación compara contra la unión de los dos.

### El perfil propio, una lectura por página

**`window.MiPerfil.obtener(uid)`** (en `js/supabase-client.js`, que cargan todas
las páginas) pide la fila entera de `profiles` de quien entró **una vez** y se
la reparte a quien la pida después, cada uno con su propia copia. La usan los
tres módulos que van en casi todas las páginas —`juego-aviso.js` (66),
`burbuja-en-linea.js` (65), `ayuda-guia.js` (55)—, `modo-vista.js` y los
arranques de `clases.js` y `sesion.js`.

- **Por qué, si cada lectura cuesta 1-2 ms de base:** no es por la base, es por
  la página. Eran cuatro viajes de ida y vuelta al cargar cada una (en la hora
  pico, ~1500 de los 13 600 pedidos), cada uno con su latencia y su lugar en la
  fila de conexiones. Tocando 6 archivos, no 45: los demás que leen el perfil
  propio se quedan como están, y conviene que uno nuevo use `MiPerfil`.
- **Un error no se guarda**: el siguiente vuelve a pedir. Se olvida al entrar,
  al salir o al cambiar la cuenta (`onAuthStateChange`).
- **Cada módulo mantiene su lectura de antes como respaldo**, por si
  `MiPerfil` no existe: hay verificadores que reemplazan `supabase-client.js`
  entero por su doble.
- `verificar-mi-perfil.js` (sin navegador) comprueba que cuatro pedidos a la
  vez salgan como uno solo, que cada uno reciba su copia, que un error no se
  guarde y que esos seis archivos lo usen. Rompiendo la memoria o sacándolo de
  un módulo, salta.

**Lo que se midió y se dejó como está:**

- **Las 78 funciones de lectura que pide el sitio**, impersonando a cuatro
  cuentas (un profesor con 52 alumnos que además supervisa, un coordinador con
  65, administración y el alumno con más actividad), después del arreglo de
  `tareas_con_avance` (ver «Una función SQL con CTE: el que se usa en varios
  lados va `materialized`» en `informes.md`): **ninguna pasa de medio segundo**.
  La más lenta es `mi_gente` (414 ms al coordinador, 221 a administración), que
  se pide poco. Las que fallaron en la caída (`mis_clases`, `resumen_del_mes`,
  `resumen_de_la_clase`, `informes_resumen_alumnos`) tardan entre 2 y 130 ms
  en reposo: se cayeron por la base saturada, no por su propio costo.
- **`class_presence_log`** (692 escrituras por hora en la caída) es el «sigo en
  clase» de cada alumno cada 20 s, que hace exactos los minutos en clase. Cada
  una es una fila por su llave, en una tabla que no está en Realtime: espaciarlo
  ahorra casi nada y le quita precisión a los informes.

## El aviso de base saturada

El 29/9 los registros de Supabase decían desde las 6:00 p. m. que la base
cortaba consultas, pero nadie los estaba mirando: nos enteramos cuando ya no
entraba nadie. Ahora la base se vigila sola (migración `20260930040604`,
Edge Function `alerta-base`).

- **Cada cinco minutos** (pg_cron `vigilar-base`) `public.vigilar_base()` mide
  tres señales y guarda una fila en `interno.salud_base` (dos semanas, sin
  acceso desde la web):
  - **una consulta de prueba** fija (contar `profiles` y las clases abiertas),
    que con la base tranquila tarda 0-3 ms: salta a **250 ms**;
  - **consultas de la web** (rol `authenticator`) activas hace más de 3 s:
    salta con **3**;
  - **tareas de pg_cron que fallaron** en los últimos 10 minutos: salta con
    **1**. Es la señal más limpia: en los 7 días anteriores no había fallado
    ninguna, salvo 3 «job startup timeout» justo durante la caída.
- Si salta alguna, llama a `alerta-base`, que le escribe **a cada cuenta con
  `is_admin`** (se leen en la base; el pedido no elige destinatario). **Como
  mucho un correo cada dos horas**: una caída de una hora no son doce correos.
  Va por correo y no por push porque la cuenta de administración no tiene
  avisos push encendidos en ningún aparato.
- **Si la base está tan saturada que la propia vigilancia no arranca**, su
  fallo queda en `cron.job_run_details` y la vuelta siguiente lo ve.
- `alerta-base` va con **`verify_jwt` en false** (la llama la base, sin sesión)
  y exige el secreto `alerta_base_secreto` de la bóveda, que genera la propia
  migración y lee solo la service role: igual que `avisar-diagnostico`.
  Probado de punta a punta: con el secreto, 200 y un correo real a
  administración; con uno inventado, 401.
- `verificar-alerta-base.js` revisa el correo (una línea por señal, la hora de
  Costa Rica, qué hacer), que la función compare el secreto antes de leer nada,
  y en la migración los umbrales, el máximo de un correo cada dos horas y los
  permisos.

## El aviso de racha

- La racha (días seguidos con al menos 5 ejercicios, la de Logros) solo se veía
  entrando a la plataforma: quien no entraba un día la perdía sin enterarse, y
  ese es justo el día en que un aviso sirve.
- Migración `20260929163207_aviso_de_racha.sql`: `public.avisar_rachas()`
  corre con pg_cron a las **6:05 p. m. de Costa Rica** (`5 0 * * *` UTC) y
  manda, por `avisar_push()`, «🔥 Tu racha de N días está en juego — te faltan
  M ejercicios para que hoy cuente» a cada alumno con racha, con menos de 5
  ejercicios hoy y un aparato con avisos encendidos. Un aviso por día y por
  alumno (`avisos_racha`, que no lee ni escribe nadie más que la función).
- Se apaga por persona en Configuración (`preferencias_avisos.racha`, RLS: cada
  quien la suya; sin fila está encendido). Los demás avisos no cambian.
- **Casi nadie tenía los avisos encendidos** (2 alumnos al estrenarlo), así que
  «Hoy te toca» (`entreno/index.html`) ofrece encenderlos junto a la racha:
  «🔔 Avísame si mi racha de N días está en juego». El permiso se pide solo al
  apretar, nunca al cargar (el navegador deja pedirlo una vez), y «Ahora no»
  lo calla dos semanas en ese aparato.
- Probado en la base dentro de un bloque que se deshace solo: a una alumna con
  racha de ayer y 2 ejercicios hoy le sale el aviso con «faltan 3»; la segunda
  corrida no repite; a quien lo apagó no le sale. La página, en
  `verificar-notificaciones.js`.

## Las fechas y las horas, siempre en hora de Costa Rica

La Academia está en Costa Rica (UTC−6 todo el año, sin horario de verano),
pero casi nada de lo que muestra una fecha corre ahí: la base y las Edge
Functions corren en UTC, y el navegador usa la zona de la computadora de quien
mira. Nada de eso da ningún error: la fecha sale perfecta y es la de otro día.
Lo que se encontró al revisarlo todo (octubre de 2026):

- **Un formato sin zona usa la de quien mira.** `toLocaleDateString()`,
  `toLocaleTimeString()`, `toLocaleString()` e `Intl.DateTimeFormat` sin
  `timeZone` dan la hora de la computadora: en una mal configurada, o en la de
  alguien de viaje, una clase de las 3 p. m. salía a otra hora. En una Edge
  Function es peor, porque el servidor está en UTC: el informe a la casa
  armado a las 7 de la noche decía «al 2 de octubre» el 1, y el resultado de un
  examen entregado de noche salía con el día siguiente.
- **Un día de calendario («2026-09-30», una columna `date`) no tiene hora**, y
  `new Date("2026-09-30")` lo lee como la medianoche UTC, que en Costa Rica es
  el 29 a las 6 de la tarde: la fecha de nacimiento de las inscripciones, el
  vencimiento de un acceso o de un cobro salían **un día antes**.
- **`toISOString().slice(0, 10)` es el día en UTC**: de las 6 de la tarde a la
  medianoche ya es «mañana». El «hoy» de una racha, de los finales de curso, de
  «Te reto», el mes de los reportes y el nombre de un archivo descargado
  cambiaban de día seis horas antes.
- **Un `<input type="datetime-local">` se leía en la zona de la computadora**
  (`new Date(valor)`): el vencimiento de una tarea, de un examen, de una
  preparación o de un recordatorio de cobro se corría con ella.
- **En la base, `current_date` es el día de UTC**: un cobro que vencía hoy
  salía «vencido», con un día de atraso, desde las 6 p. m. del día en que
  todavía se podía pagar, y «lo cobrado este mes» arrancaba el último día del
  mes anterior a las 6 p. m. (migraciones `cobros_dia_de_costa_rica` y `cobros_vista_dia_cr_y_recibos_anulados`, que le devuelve el filtro de los recibos anulados de #672 que la primera pisó:
  `cobros_vista` y `cobros_resumen()` cuentan con
  `(now() at time zone 'America/Costa_Rica')::date`).

Cómo quedó:

- **`js/hora-cr.js` (`HoraCR`) es la copia única para las páginas**:
  `fecha()`, `hora()`, `fechaHora()` formatean siempre con
  `timeZone: "America/Costa_Rica"`; `dia()`, `hoy()` y `mes()` dan el día y el
  mes de Costa Rica; `momento()` lee un día de calendario como el **mediodía**
  de ese día en Costa Rica (el mismo día en cualquier zona);
  `desdeCampo()` y `paraCampo()` leen y llenan un campo de fecha y hora como
  hora de Costa Rica, sea cual sea la zona de la computadora. Una página que
  usa `HoraCR.` carga `js/hora-cr.js` antes.
- **Lo que no puede depender de otro archivo** (los módulos que se comparten
  entre páginas, lo generado, los cálculos sueltos) lleva la zona escrita en la
  misma llamada: `{ ..., timeZone: "America/Costa_Rica" }`, y el día de hoy es
  `new Date().toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" })`.
- **La cuenta de días de calendario se hace en UTC a propósito**
  (`Date.UTC(y, m - 1, d + n)` y `toISOString().slice(0, 10)`): ahí no hay horas
  que se corran. Esas líneas llevan el comentario `// calendario en UTC`, y un
  día de calendario armado así se muestra con `timeZone: "UTC"`.
- **Las Edge Functions**: `supabase/functions/_compartido/hora-cr.ts`
  (`fechaCR`, `diaCR`) para el `index.ts` que lo necesite (hoy,
  `cobros-recordatorios`, que cuenta los días que faltan para el vencimiento
  desde el día de hoy en Costa Rica y no desde el instante en UTC). **Los
  `*-html.ts` de los correos no lo importan**: los corren también las pruebas
  de `herramientas/` con Node, donde el compartido no está copiado al lado
  (por eso sus otros imports son solo de tipos), así que llevan la zona escrita
  en su propio `fecha()`.
- Los horarios de pg_cron siguen en UTC, como los pide pg_cron, y cada uno dice
  en su migración a qué hora de Costa Rica corresponde.

**`node herramientas/verificar-hora-cr.js`** (sin navegador) lee todo el código
propio (`js/`, `entreno/`, `cursos/`, `supabase/functions/`, el worker; no
`js/vendor/` ni lo minificado) y falla si un formato de fecha u hora no dice su
zona, si un día se saca con `toISOString()` sin el comentario
`calendario en UTC`, o si una página usa `HoraCR` sin cargar antes
`js/hora-cr.js` (se caería con «HoraCR is not defined» al pintar la primera
fecha). Comprobado rompiéndolo a propósito: quitarle la zona a un formato de
`cobros.js` o del informe a la casa, sacar `hora-cr.js` de `tareas.html` y
agregar un `toISOString().slice(0, 10)` lo hacen fallar cada uno.

## El token de una Edge Function se pide en el momento

El 6 de octubre, crear una cuenta desde `admin.html` decía solo «Error
desconocido». Los registros de Supabase mostraban `POST | 401` en
`admin-manage-users` sin que la función llegara a correr: la puerta de
Supabase rechazaba el token antes. La página guardaba `session` al cargar y
llamaba con `Bearer ${session.access_token}`; ese token vence a la hora, y
supabase-js lo renueva por dentro sin que la variable se entere. Con el panel
abierto más de una hora, toda llamada a una función fallaba. Y el 401 de la
puerta trae `{ message: "Invalid JWT" }`, no `{ error }`, así que la pantalla
no tenía nada que decir.

- Toda llamada a una Edge Function pide el token en el momento con
  `window.tokenDeSesion()` (`js/token-sesion.js`), que lee `getSession()`: esa
  sí trae la sesión renovada. Ya lo hacían `tokenFresco()` de `js/cobros.js` y
  `js/informes.js`; ahora también admin, admin-jugador, coordinación,
  formularios, solicitudes y el lector de planilla.
- El mensaje sale de `window.errorDeFuncion(res, cuerpo)`: el `error` de la
  función si lo hay; si no, un 401 dice que la sesión venció, y cualquier otro
  dice el código. Nunca «Error desconocido».
- `js/token-sesion.js` va aparte de `js/supabase-client.js` a propósito: los
  verificadores cambian ese archivo por su doble, y lo que viviera ahí
  desaparecería con él.

`verificar-token-sesion.js` falla si un archivo de `js/` vuelve a mandar
`session.access_token` o si una página usa el ayudante sin cargar
`js/token-sesion.js` después del cliente.

## La marca de agua de Ajedrez Integral en todos los documentos

Pedido del dueño del sitio: «toda la documentación de todo con marca de agua
de AJEDREZ INTEGRAL». Hasta acá, la marca de agua de los libros, cuadernillos,
fichas, guías, materiales de los cursos, Programas de Estudio e informes era
`img/logo-oscar-angulo-marca.png`: el dibujo del caballo con la cinta «Oscar
Angulo Cubero». Ahora es `img/marca-agua-ajedrez-integral.png`: el mismo
dibujo, sin la cinta y con «AJEDREZ INTEGRAL» en Cinzel debajo. La arma
`herramientas/marca-agua-ajedrez-integral.js` (que saca también la de Word,
`herramientas/programas-estudio/marca.png`: a la mitad y ya lavada al
12,5 %, porque Word no le baja la opacidad a una imagen) y no se edita a
mano.

- **Una sola copia**: los generadores de `herramientas/` la toman de
  `herramientas/lib/marca-agua.js` (`MARCA_AGUA`); las páginas, de
  `js/marca-agua.js` (`MarcaAgua.preparar()`), que ahora cuenta la dirección
  desde su propio archivo y no desde la página: sirve igual en `entreno/`.
- **Un PDF que arma una página la lleva aunque no la pida**:
  `ReportePDF.generar()` le pone la de Ajedrez Integral a todo documento que
  no trae `marca` (si la página cargó `js/marca-agua.js`; por eso lo cargan
  también `jdn-comites.html`, `universidades.html` y `arbitros-cr.html`). Quien
  trae otra —el logo de una academia en el diagnóstico de un visitante— o
  `null` a propósito, se queda con lo suyo. Sin conexión sale sin marca.
- **Las tablas que se bajan como imagen también la llevan**:
  `TablaImagen.armar()` (`js/tabla-imagen.js`: los resultados JDN y
  universitarios, y el ranking, el medallero, las aperturas y la ficha de un
  jugador de «Torneos en Pareo Integral») dibuja el mismo
  `img/marca-agua-ajedrez-integral.png` al centro, al 10 %: se ve, pero no
  tapa ningún dato. Si el dibujo no carga, la imagen sale igual, sin ella.
- **Lo que no cambió, a propósito**: el logo junto al nombre de quien escribe
  (el diploma de los cuentos de Peonita, la firma chica de cada carta de las
  fichas) no es una marca de agua y sigue siendo el de siempre; el logo del
  encabezado tampoco. Las versiones adaptadas (para lector de pantalla y baja
  visión) siguen sin marca: una imagen detrás del texto le estorba a quien ve
  poco. La ficha de los JDN es la plantilla del ICODER y no lleva marca.
- **Todo se volvió a generar**: los libros (con sus tomos y volúmenes), las
  fichas, la guía del profesor, los materiales de los cursos y los 89 Word de
  los Programas de Estudio. La medalla del centro de la ficha de Estudio
  impresa (`entreno/estudio.html`) también es la nueva.

`node herramientas/verificar-marca-agua.js` (sin navegador) revisa que nadie
vuelva a usar la vieja salvo los que lo dicen en `PERMITIDOS`, que los
generadores tomen la copia única y que los libros publicados traigan la
imagen nueva (la buscan por su tamaño, 760 × 564; la vieja mide 760 × 571).

## El sello escondido en cada archivo

El dueño preguntó si se podía cifrar el sitio para que nadie copiara las
herramientas con «Inspeccionar». **No se puede**: lo que corre en el
navegador, quien lo recibe lo lee. Ofuscar solo lo hace más lento de leer, y
bloquear el clic derecho o F12 se salta en segundos y le estorba a quien usa
lector de pantalla. Lo que de verdad protege es otra cosa: que la lógica
valiosa viva en la base o en una Edge Function, que el código de lo que
exige cuenta lo sirva el worker solo con sesión (el candado de
`cursos/protegido/`) y que **el repositorio sea privado**. El 5/11/2026 era
público: cualquiera podía bajar los cursos de `cursos/protegido/` desde
`raw.githubusercontent.com` sin pasar por el candado, y con ellos
`supabase/` y `docs/`, que `.assetsignore` saca del sitio justamente para
que no se publiquen. Pasarlo a privado lo decide el dueño en GitHub.

Lo que sí se puede es **reconocer una copia**. Para eso cada archivo de
código lleva el mismo sello, `rev bfb5bbb0d2d82f9f`, que no existe en
ningún otro lado: si aparece en otra página o en otro repositorio, salió de
acá, y queda la prueba. Una búsqueda de ese texto en Google o en GitHub
encuentra la copia de cualquier archivo.

- **Una sola copia**: `herramientas/lib/sello.js` (el sello, cómo se escribe
  en cada tipo de archivo, `estampar()` y `quitar()`). Los generadores de
  Python lo leen de ahí con `herramientas/lib/sello.py`.
- **Parece un número de versión y no dice de quién es.** Un sello que se
  anuncia es un sello que se borra antes de copiar: no lleva el nombre del
  sitio ni la palabra «sello», y no se nombra en ninguna página.
- **Va en una línea propia al final del archivo**, debajo de lo que había,
  que queda intacto letra por letra. Al principio no podía ir: un comentario
  antes del `<!DOCTYPE html>` pone la página en modo «quirks», antes del
  `<?xml ?>` rompe el SVG y antes del `#!` el script no se ejecuta. Y la
  primera línea de un archivo de `js/` dice de qué página es el código
  (`herramientas/lib/codigo-de-pagina.js` la lee): la primera versión, con
  el sello arriba, hizo fallar cuatro verificadores que de pronto no
  encontraban el código de su página.
- **En JS y CSS va como `/*! … */`**: los minificadores borran los
  comentarios, pero conservan los que empiezan con `!`. Quien copia y
  minifica se lo lleva igual (`verificar-sello.js` lo prueba con esbuild).
- **Dónde va**: todo `.html`, `.js`, `.mjs`, `.mts`, `.css`, `.svg`, `.py`,
  `.gs`, `.sh` y `.ps1` que git conoce. **Dónde no**: `supabase/` (cada
  migración y cada función se guarda tal cual se aplicó), `js/vendor/` y
  `js/pdf*.min.js` (librerías de otros, comparadas con su versión publicada),
  `img/banderas/` (las de flag-icons, que `verificar-gafetes.js` compara con
  el paquete)
  y `docs/`. El zip de la línea de comandos de Pareo Integral lo lleva solo,
  porque empaqueta los mismos archivos de `js/pareo/`.
- **Un generador que reescribe un archivo le borra el sello**, y el CI lo
  avisa: `node herramientas/sello-estampar.js` lo vuelve a poner. Los que
  comparan lo que arman con el archivo (el banco de La partida perdida, las
  páginas universitarias, la división territorial, la versión accesible de
  las fichas, las páginas de Formación Ajedrez y los datos de su práctica propia) lo ponen ellos mismos con
  `estampar()`, y la huella de las láminas de Formación se calcula con
  `quitar()`: el sello no es parte de lo que el archivo dice.
- **Los documentos (PDF, Word, PowerPoint) todavía no lo llevan**: ya
  llevan la marca de agua visible, y meterles el sello pide volver a
  generarlos.

`node herramientas/verificar-sello.js` (sin navegador) revisa que cada
archivo lo lleve, que vaya al final, que `quitar()` devuelva el texto exacto
y que sobreviva a un minificador.

## El CI en una máquina propia

Desde que el repositorio es privado, GitHub cobra cada minuto de Actions que
pase de los gratis del mes, y «Verificar» gasta entre 60 y 150 minutos por PR
(la rápida y cuatro tandas con navegador). Un *runner autoalojado* —el programa
de GitHub instalado en una máquina del dueño— corre los mismos flujos sin
cobrar nada, aunque el repositorio sea privado.

**Cómo se elige dónde corre.** `verificar.yml` y `dependencias.yml` dicen
`runs-on: ${{ vars.RUNNER || 'ubuntu-latest' }}`. Con la variable del
repositorio `RUNNER` = `self-hosted` (Settings → Secrets and variables →
Actions → pestaña Variables) corren en la máquina propia; sin ella, en las de
GitHub. Es una variable y no un cambio del archivo para que, si la máquina se
apaga por días, baste borrarla para que los PR no se queden esperando.

**Los flujos de datos no se mueven** (`ajedrez-estudiantil.yml`,
`centroamericano-ejercicios.yml`): abren un PR, piden «Verificar» y se quedan
esperando que termine. Con un solo runner propio, ese trabajo lo ocuparía
mientras «Verificar» espera el mismo runner, y ninguno de los dos terminaría
nunca, sin dar ningún error. Corren poco (uno al mes; el otro solo del 1 al 9
de noviembre), así que se quedan en las de GitHub.

**Lo que no hay que olvidar en la máquina propia:**

- Linux o macOS. En Windows, el runner va dentro de WSL (Ubuntu): los pasos
  usan bash, `python3` y `sudo apt`.
- Una vez, las librerías que necesita Chromium:
  `sudo npx playwright install-deps chromium` (en las de GitHub lo hace
  `--with-deps` en cada corrida; en la propia se salta para no pedir sudo).
- **Un solo runner por máquina**, y nada escuchando en el 8777: los
  verificadores usan el sitio que encuentren ahí, y con el de la carpeta de
  trabajo probarían otro código. El paso «¿El puerto 8777 está libre?» lo
  revisa y frena antes de correr.
- **En la máquina propia la tanda con navegador es UNA, de a cuatro a la vez**
  (`--parte=1/1 --paralelo=4`; desde el 9/11/2026). Con cuatro tandas y un solo
  runner iban una tras otra, y cada una repetía `npm ci`, la instalación de
  Chromium y el arranque del sitio: unos 70 minutos por PR. En las de GitHub
  siguen las cuatro, cada una en su máquina, de a una. Los verificadores con
  navegador aguantan correr juntos: ninguno abre un puerto fijo, y el sitio del
  8777 es solo de lectura. Menos dos, los más pesados (`verificar-camara-tablero.js` y
  `verificar-partidas-simultaneas.js`): de a cuatro se pasaban de tiempo, y
  solos pasan. Van en `SOLOS` de `verificar-todo.js`, que con `--paralelo` los
  deja para el final, de a uno. `verificar-pareo-pagina.js` leía la dirección
  del QR antes de que terminara de armarse; ahora la espera.
- **Las cuatro tandas de GitHub se reparten por lo que tarda cada verificador**
  (`DURACION` de `verificar-todo.js`, desde el 18/11/2026): el más lento
  primero, cada uno a la tanda más liviana. Antes iban de a uno por turno y a
  la 4 le tocaron cámara y simultáneas juntas: 43 minutos contra 19 de la 1, y
  se cortaba en el límite de 45 con todo en verde (el PR quedaba «cancelado»,
  sin ningún verificador en rojo, y cada reintento eran otros 45 minutos
  pagados). Repartidas, quedan en unos 28 minutos cada una. Un verificador
  nuevo que tarde más de un minuto va a esa tabla; los demás cuentan 10 s.
- **De a dos en las máquinas de GitHub** (`--paralelo=2`, desde el
  21/11/2026). Hasta ahí cada una de las cuatro tandas corría sus
  verificadores de a uno, y la máquina pasaba la mayor parte del tiempo
  esperando a que el navegador cargara una página: un PR que tocaba algo
  compartido tardaba unos 45 minutos (12 de la rápida y 30 a 35 de las
  tandas). De a dos se cobran los mismos minutos y la espera se reparte. Los
  dos pesados de `SOLOS` siguen corriendo solos al final, y los que miden
  tiempos ya aguantan la máquina cargada (ver más abajo
  `verificar-partidas-simultaneas.js`). Si uno empieza a fallar solo en el CI
  por tiempo, va a `SOLOS`; no se vuelve a `--paralelo=1` para todos.
- **La máquina propia está en hora de Costa Rica; las de GitHub, en UTC.** La
  primera corrida ahí destapó un error real que en UTC no se veía: el día de
  cierre de los formularios se leía en UTC y al volver a abrirlo decía el día
  siguiente. Un verificador que pase en las dos zonas es la prueba de que la
  página no depende de la de la computadora.
- `verificar-partidas-simultaneas.js` arma la mitad de partidas con menos de 4
  núcleos **o menos de 12 GB de memoria**: con los 10 GB de Ubuntu, 100
  pestañas atrasaban los relojes por la propia computadora, no por la página.
- **Un PR que solo cambia `docs/` o un `.md` de la raíz no corre las tandas con
  navegador** (paso «¿El cambio toca el sitio?» de la rápida): ninguna lee esos
  archivos. La rápida sí corre siempre: `verificar-alumno-sin-correo.js` lee
  `CLAUDE.md`. Un `.md` dentro de otra carpeta (un curso) sí cuenta como sitio.
- Si la máquina está apagada, el PR queda «Queued» sin fallar; no se mergea
  hasta que pase. Para salir del apuro, borrar `RUNNER`.

**La auto-mezcla del PR** (desde el 21/11/2026). El PR se abría, se esperaba
el CI y recién entonces alguien lo mergeaba: entre el verde y la publicación
pasaban minutos (u horas, si la sesión ya había terminado). Ahora, apenas se
abre y se marca listo, se programa
`gh pr merge NN --auto --squash --subject "Título (#NN)"` y GitHub lo mergea
solo con el verde. Es seguro porque el ruleset «main protegida» exige las
cinco comprobaciones de «Verificar» (`Sin navegador` y `Con navegador (1/4)`
a `(4/4)`); sin esa regla, `--auto` mergearía al instante. Un PR que solo
cambia `docs/` hace arrancar igual las cuatro tandas con navegador, pero con
todos sus pasos saltados: terminan en segundos con su nombre y en verde. **No
se salta el trabajo entero** con un `if:` a nivel del trabajo: un trabajo con
matriz que se salta no se expande, su comprobación sale como «Con navegador
(${{ matrix.parte }})» y la regla se queda esperando «(1/4)» a «(4/4)» para
siempre. Pasó con el #1543 (27/11), el primer PR solo de `docs/` desde la
auto-mezcla. Si se cambian los nombres de las tandas o su número, hay que
cambiar también el ruleset, o los PR se quedan esperando una comprobación que
ya no existe. El `--subject` va siempre: sin él, un PR de un solo commit se
mergea con el título del commit y sin el `(#NN)`.

## Los verificadores que fallaban por tiempo, sin relación con el PR

El 17-18/11/2026 cuatro verificadores con navegador fallaron en el CI sin que
el PR tocara nada suyo, y hubo que repetir tandas (que se pagan). Ninguno se
arregló subiendo una espera: cada uno dependía de que la máquina fuera
rápida, y se buscó **cuál era la condición de verdad** y se esperó esa.

- **`verificar-camara-tablero.js`, «Calibrar» apagado 30 s** (mesa por QR).
  Dos causas. Una de la página: en el modo mesa abre la cámara sola, y si
  mientras tanto se elegía una foto, la cámara llegaba después, le ganaba a la
  foto y borraba las esquinas. Ahora cada pedido de cámara lleva su número
  (`pedidoCamara`): elegir una foto o soltar la cámara lo deja sin vigencia y
  el flujo que llega tarde se suelta. Lo comprueba una cámara de mentira que
  abre cuando la prueba dice (`CAMARA_LENTA`), no cuando la máquina puede. La
  otra, de la prueba: el aviso de cómo le fue a la cámara cambia de alto el
  recuadro de arriba y corre el lienzo; si llegaba entre medir y tocar, los
  toques caían fuera. `tocar()` ahora espera el lienzo quieto, anota dónde
  estaba en el instante de cada `pointerdown` (en la captura de `window`,
  antes que la página lo atienda) y, si no coincide con lo medido, borra y
  vuelve a tocar; si no se movió y una esquina no llegó, falla (eso es de la
  página). La página deja `lienzo.dataset.esquinas` para eso.
- **`verificar-camara-tablero.js`, «0:30» que salía «0:29».** Quien mira
  muestra lo que quedaba al mandarse menos lo que pasó desde que llegó,
  redondeado hacia arriba: con más de un segundo de verdad entre el arranque
  y la lectura, cambiaba. Mientras se mira, los relojes de las dos páginas
  quedan **quietos** (solo avanzan lo que la prueba adelanta) y después se
  sueltan.
- **`verificar-partidas-simultaneas.js`, «ningún reloj que llegó a tiempo
  hubo que recortarlo → 2».** «Lenta» era solo la escritura que la base de
  mentira atrasaba a propósito; en la máquina de 2 núcleos con 50 pestañas, la
  computadora misma atrasaba el pedido de la pestaña a Node más de un segundo,
  la base lo cobraba y salía como si la página hubiera dado tiempo de más. La
  página anota cuándo armó la escritura (`pedido.creado`) y la raya es la de
  siempre: más de 0,8 s desde ahí hasta la base es lenta, la cause quien la
  cause.
- **`verificar-preparacion-rivales.js`, «evaluación» escrita.** Contesta lo
  que dice la línea del motor en ese momento; si la evaluación de la salida
  todavía no llegaba, contestaba «Stockfish está evaluando…» y la prueba
  esperaba otra cosa que nunca venía. Se pregunta con la posición ya
  evaluada, y la respuesta tiene que ser igual a esa línea.
- **`verificar-centroamericano-mesas-pagina.js`, «avisar a los árbitros».**
  El doble le ponía a cada fila de un mismo `insert` su propio `new Date()`;
  si el ciclo cruzaba un milisegundo, el aviso «a todos» quedaba con dos horas,
  la página lo agrupaba como dos envíos y la tabla nunca llegaba a 2 filas.
  Postgres da la misma hora (`now()`, la de la transacción) a toda la
  sentencia: el doble ahora también. **Un doble que pone la hora fila por fila
  no se parece a la base.**

Lo que queda para la próxima: **una espera con `.catch(() => {})` que sigue
de largo esconde la causa** (en `tocar()` la cámara no llegaba en 10 s y se
tocaba igual); y **un dato que la página calcula «ahora» no se lee contra un
reloj que corre**: o se congela, o se compara con lo que la misma página
muestra. Antes de dar por bueno cada arreglo se rompió a propósito lo que
comprueba (la página sin `pedidoCamara`, los relojes sin congelar con una
espera de 1,5 s, el doble con horas distintas) y saltó.

## En un PR corren los verificadores que toca el cambio

Hasta el 19/11/2026 cada PR corría los casi 480 verificadores, aunque
cambiara una sola página: unos 113 minutos de navegador repartidos en cuatro
tandas. Desde entonces el CI pasa `--cambios-desde=<base del PR>` a
`verificar-todo.js`, y `herramientas/lib/verificadores-afectados.js` elige
**los que leen algo de lo que cambió**. Simulado sobre los 60 PR anteriores:
113 → 76 minutos de promedio (la mitad, en menos de 50), y 11 de 60 seguían
corriendo todo.

Cómo decide, y por qué así:

- **Lo que nombra cada verificador, y en cadena lo que eso carga.** Del
  verificador, todo lo que nombra (páginas, módulos, migraciones, datos,
  `path.join(RAIZ, "js", "x.js")`, los `require` de otros verificadores y de
  `lib/`); de una página, sus `<script src>` y `<link href>`; de un JS, los
  `.js`/`.json`/`.css` que nombra. **De una página no se siguen los enlaces a
  otras**: desde el inicio se llega a todo el sitio y todos dependerían de
  todo. La ruta no tiene que ir entre comillas (`${BASE}/torneos-pareo.html`
  viene después de una llave); lo que no es un archivo del repositorio se
  descarta al resolver.
- **Los comentarios no cuentan.** «Ver js/x.js» o «una sola copia:
  js/y.js» no es cargarlo; contados, un cambio en una sola página elegía 459
  de 478. Se borran antes de leer (las cadenas quedan).
- **Ante la duda, todos.** Un archivo cambiado que ningún verificador nombra
  (un generador de `herramientas/`, un `.json` que se lee con la ruta armada,
  `supabase/esquema/`) no se sabe a quién afecta: corren todos. También si
  cambia lo que usan todos: el corredor, este módulo, los dos que el corredor
  carga en todos (`navegador-local.js`, `candado-de-prueba.js`),
  `package*.json` y el flujo del CI.
- **Los que recorren carpetas corren siempre** (`readdirSync`, `glob`,
  `ls-files`…; unos 114): revisan todo el sitio sin nombrarlo (el voseo, la
  CSP, el sello, la hora de Costa Rica).
- **Una carpeta de primer nivel no «cubre».** `path.join(RAIZ, "js", nombre)`
  hace que el verificador corra con cualquier cambio en `js/`, pero no cuenta
  como que alguien nombre ESE archivo: si contara, un `.js` nuevo que nadie
  carga quedaría cubierto y no correrían todos. Una carpeta más honda
  (`supabase/migraciones`) sí cubre.
- **La documentación y lo que no es código** (fotos, PDF, descargas) que nadie
  nombra no hacen correr a nadie.
- **Un verificador que cambió corre**, aunque sea de los que barren.

Lo que esta lectura no puede ver (una ruta armada con variables, un `fetch`
calculado) lo atrapa **la corrida completa de los domingos** (`schedule` en
`verificar.yml`, 3 a. m. de Costa Rica), y a mano con `workflow_dispatch`.
Si un domingo salta algo que el PR no corrió, lo que falta es que el
verificador nombre el archivo (o que el archivo nombre lo que carga), no
volver a correr todo en cada PR.

`verificar-verificadores-afectados.js` lo comprueba con el repositorio real:
lo global y el archivo sin dueño hacen correr todos, la cadena
verificador → página → módulo elige a quien no nombra el módulo, los que abren
`torneos-pareo.html` corren al cambiar su JS, los que barren corren siempre,
un comentario no es dependencia y un cambio de una página elige menos de la
mitad. Se rompió a propósito cada regla (sin la del archivo sin dueño, sin
quitar comentarios, sin los que barren) y saltó.

Además, el corredor dice al terminar **los diez más lentos**, y
`--tiempos=t.json` deja cuánto tardó cada uno: con eso se pone al día
`DURACION`, que reparte las tandas parejas.

## Las Edge Functions se despliegan solas desde GitHub

Hasta el 10/11/2026 cada Edge Function se desplegaba a mano: a veces desde el
repositorio y a veces pegando el código en Supabase. Lo que estaba en `main` no
siempre era lo que corría. Ese día apareció un caso: `centroamericano-mesas-vivo`
llevaba días corriendo con el ahorro de internet de las tablets, que vivía en una
rama nunca mergeada (`claude/bandwidth-data-extraction-nyb6vq`), y desplegarla
desde `main` lo habría borrado. Además, desplegar desde una sesión de Claude
significaba copiar a mano cientos de KB, y un error de copia rompe una función en
uso. El dueño eligió que GitHub las despliegue solo.

- **Qué se despliega.** `.github/workflows/funciones.yml` corre al entrar a
  `main` un cambio en `supabase/functions/`. `herramientas/funciones-desplegar.js`
  compara el commit de antes con el de después y elige:
  - las funciones de las carpetas que cambiaron;
  - las que llevan un archivo de `_compartido/` que cambió, según la lista de
    `funciones-armar.js`, que es una sola copia.

  Arma cada una con lo compartido y la sube con `supabase functions deploy
  --use-api`, que no necesita Docker. Una carpeta borrada no se borra en
  Supabase: eso se hace a mano y a propósito.
- **El `verify_jwt` sale de `supabase/esquema/funciones-desplegadas.txt`**, no
  de un valor por omisión. Equivocarse ahí deja una función abierta o rechazando
  a quien la llama (pg_cron, la tablet sin cuenta, quien perdió la contraseña),
  y eso no da ningún error. Por eso una función que no esté anotada **no se
  despliega**: el flujo falla y lo dice.
  - El 10/11 se comparó la lista con lo que tiene cada función en Supabase y
    coincidían todas.
  - `explicar-posicion` corre en Supabase y no está en el repositorio (otra
    sesión): el flujo no la toca.
- **A mano**: Actions → Funciones → «Run workflow», con los nombres separados
  por comas. Lo escrito entra al comando por una variable de entorno, nunca
  pegado.
- **La clave** es el secreto del repositorio `SUPABASE_ACCESS_TOKEN`, una clave
  de acceso personal de supabase.com/dashboard/account/tokens. Sin ella el flujo
  falla y lo dice; no se escribe en ningún archivo.
- **La herramienta va fijada** en la 2.122.0, como todo lo demás. Nunca hay dos
  despliegues a la vez: el segundo espera al primero. Corre en la máquina propia
  si `RUNNER` lo dice (ver «El CI en una máquina propia»).
- Lo prueba `verificar-funciones-despliegue.js`, sin red:
  - cada carpeta de función está anotada con su `verify_jwt`;
  - un archivo compartido despliega todas las que lo llevan;
  - el flujo va al proyecto de la Academia, con la versión fijada y la clave del
    secreto, y nada de afuera entra pegado en un comando.
