/* El código de sesion.html.

   La presentación de la clase: el profe muestra sus diapositivas DENTRO de la
   clase, arriba del tablero, y las pasa con ◀ ▶; todos (alumnos, proyector,
   quien supervisa, su celular de control remoto) ven la misma sin salir de la
   página. Las diapositivas que traen posiciones tienen, en la pantalla del
   profe, «📥 Al tablero de la clase», «❓ Preguntar» y «🎯 Practicar», que
   pasan por aplicarPosicionEnClase() como cualquier otra puerta.

   Qué diapositiva se ve va en game_state.presentacion ({deck, n} o null), no
   en un mensaje suelto: quien entra tarde o recarga ve la misma. Solo el
   profe la cambia (protect_game_state_teacher_columns) y el CHECK
   game_state_presentacion_forma rechaza otra forma. Ver «La presentación de
   la clase» en docs/decisiones/clase-en-vivo.md.

   Hay dos clases de presentación, y el profe elige cuál compartir:
   - las del curso (LISTA): imágenes y diapositivas.json (título,
     transcripción, notas y posiciones) en cursos/recursos/<curso>/
     presentaciones/<clase>/, con el candado del worker; deck "<curso>/<clase>";
   - las suyas: sube un PDF (PowerPoint y Google Slides lo exportan), el
     navegador lo parte en una imagen por página con pdf.js y las guarda en el
     bucket privado «presentaciones», con el texto de cada página en la tabla
     presentaciones_profe; deck "subida/<id>". En cada diapositiva puede guardar
     la posición del tablero, para mandarla de un toque en la clase.
   Al alumno se le pide SOLO la diapositiva que se está mostrando (en las
   subidas, la política del bucket no le firma otra): adelantarle las
   siguientes sería adelantarle las respuestas.

   Encima de la diapositiva, la pizarra del profe (js/clase-pizarra.js): sus
   marcas van en la misma columna, presentacion.trazos. Y debajo, sus notas de
   cada diapositiva (presentacion_notas): recordatorios que solo ve él, en las
   del curso y en las suyas.

   Como las demás partes de la clase (ver «sesion.js en partes»), un script
   clásico cargado ANTES que sesion.js: usa lo de sesion.js solo dentro de
   funciones. */

window.PresentacionClase = (function () {
    // Las presentaciones del curso. El texto y las posiciones de cada una están
    // en su diapositivas.json: la Clase 1 es la propia del profe; las sesiones
    // 2 a 6 las arma herramientas/curso-generar-formacion.py con su .pptx. El
    // título tiene que ser el mismo de su diapositivas.json (lo revisa
    // verificar-clase-presentacion.js). Las que sube cada profe vienen de la base.
    const LISTA = [
        { deck: "formacion-ajedrez/clase-01", titulo: "Formación Ajedrez · Clase 1: rol arbitral, reglas básicas y notación" },
        // La práctica individual de la Sesión 1 (herramientas/formacion-practicas.js): la que se manda a la
        // clase en «Preguntar» y que el profe también puede proyectar para analizar los casos.
        { deck: "formacion-ajedrez/practica-01", titulo: "Formación Ajedrez · Sesión 1: la práctica (posiciones, dictado y reclamos)" },
        // Los ejercicios de un tema (herramientas/datos/formacion-laminas-ejercicio-*.js): se proyectan en la clase.
        { deck: "formacion-ajedrez/ejercicio-tablero", titulo: "Formación Ajedrez · Sesión 1: ejercicio del tablero mal colocado" },
        { deck: "formacion-ajedrez/clase-02", titulo: "Formación Ajedrez · Sesión 2: Reglas de competición" },
        { deck: "formacion-ajedrez/clase-03", titulo: "Formación Ajedrez · Sesión 3: Apéndices de las Leyes de Ajedrez, normativa JDE y sistemas de emparejamiento" },
        { deck: "formacion-ajedrez/clase-04", titulo: "Formación Ajedrez · Sesión 4: Uso, configuración y control del reloj de ajedrez" },
        { deck: "formacion-ajedrez/clase-05", titulo: "Formación Ajedrez · Sesión 5: Resolución de casos en grupos y experiencias regionales" },
        { deck: "formacion-ajedrez/clase-06", titulo: "Formación Ajedrez · Sesión 6: Un evento de principio a fin: decisiones y simulacro en Pareo Integral" },
    ];
    const FORMA_DECK = /^[a-z0-9-]{1,60}\/[a-z0-9-]{1,40}$/;
    const BUCKET = "presentaciones";

    function esSubida(deck) { return deck.indexOf("subida/") === 0; }

    function carpeta(deck) {
        const [curso, clase] = deck.split("/");
        return "cursos/recursos/" + curso + "/presentaciones/" + clase + "/";
    }

    // La misma forma que exige el CHECK de la base: lo demás se trata como «ninguna».
    function valida(p) {
        return !!(p && typeof p === "object" && typeof p.deck === "string" && FORMA_DECK.test(p.deck)
            && Number.isInteger(p.n) && p.n >= 1 && p.n <= 500);
    }

    // El título de una diapositiva subida: el comienzo de su texto, o su número.
    function tituloDeTexto(texto, n) {
        const primera = String(texto || "").split("\n")[0];
        const frase = primera.match(/^(.*?[.!?:])\s/);
        const linea = (frase ? frase[1] : primera).trim();
        if (!linea) return "Diapositiva " + n;
        return linea.length > 80 ? linea.slice(0, 77).trim() + "…" : linea;
    }

    function armarSubida(fila) {
        const textos = Array.isArray(fila.textos) ? fila.textos : [];
        const posiciones = fila.posiciones && typeof fila.posiciones === "object" ? fila.posiciones : {};
        return {
            titulo: fila.titulo,
            subida: fila,
            diapositivas: Array.from({ length: fila.paginas }, (_, i) => {
                const n = i + 1;
                const texto = String(textos[i] || "").trim();
                return {
                    titulo: tituloDeTexto(texto, n),
                    texto: texto || "Esta diapositiva no trae texto escrito: es solo imagen.",
                    imagen: fila.profesor_id + "/" + fila.id + "/" + n + "." + fila.formato,
                    posiciones: Array.isArray(posiciones[n]) ? posiciones[n] : [],
                };
            }),
        };
    }

    /* Lo del curso pasa por el candado del worker, que necesita ver la sesión.
       Se la mandaba solo la cookie de window.SesionCursos (js/supabase-client.js),
       y el 10/11 eso falló dos veces, sin ningún error a la vista: la tarjeta en
       blanco con «Revisa tu conexión» y la conexión bien.
       - La cookie dura lo mismo que la sesión, una hora: escrita con una sesión
         vencida, se borraba y el worker contestaba 401.
       - En un perfil de Chrome la cookie no llegaba NUNCA, ni recargando, a un
         profe con el acceso vigente.
       Ahora se pide la sesión de AHORA (SesionCursos.renovar, que de paso
       escribe la cookie para lo demás del sitio) y el token va también en
       Authorization: Bearer (el worker lo acepta igual que la cookie, ver
       tokenDe en worker.js); las imágenes se bajan con ese encabezado, no con un
       <img src> que solo puede llevar la cookie. Ante un 401 se pide un token
       nuevo (renovar(true)) y se intenta UNA vez más. El doble de los
       verificadores no trae SesionCursos: se pide sin encabezado. */
    const renovar = (forzar) => (window.SesionCursos && SesionCursos.renovar ? SesionCursos.renovar(forzar) : Promise.resolve(null));
    async function pedirDelCurso(ruta) {
        const pedir = (s) => fetch(ruta, { credentials: "same-origin",
            headers: s && s.access_token ? { Authorization: "Bearer " + s.access_token } : {} });
        let r = await pedir(await renovar());
        if (r.status === 401) {
            const nueva = await renovar(true);
            if (nueva) r = await pedir(nueva);
        }
        if (!r.ok) throw new Error(r.status === 403 ? "sin_acceso" : r.status === 401 ? "sin_sesion" : "error");
        return r;
    }
    async function bajarDelCurso(deck) {
        return (await pedirDelCurso(carpeta(deck) + "diapositivas.json")).json();
    }

    const pedidas = {};
    function cargar(deck) {
        if (!pedidas[deck]) {
            pedidas[deck] = (esSubida(deck)
                ? sb.from("presentaciones_profe").select("id, profesor_id, titulo, paginas, formato, textos, posiciones")
                    .eq("id", deck.slice(7)).maybeSingle().then(({ data, error }) => {
                        if (error) throw new Error("error");
                        if (!data) throw new Error("no_disponible");
                        return armarSubida(data);
                    })
                : bajarDelCurso(deck))
                // Sin acceso no cambia con reintentar: se recuerda, y cada eco de
                // Realtime (cada jugada) no vuelve a pedirla. Lo demás, sí.
                .catch((e) => { if (e.message !== "sin_acceso") delete pedidas[deck]; throw e; });
        }
        return pedidas[deck];
    }
    function olvidar(deck) { delete pedidas[deck]; }

    /* La dirección de la imagen. Las del curso, bajada con el encabezado (ver
       arriba) y servida como blob: una vez bajada, ya no depende de la sesión;
       las subidas, firmada por una hora, y solo si la política del bucket deja:
       al alumno, solo la que se está mostrando. */
    const firmadas = {};
    const bajadas = {};    // ruta → promesa del blob: URL
    async function url(deck, d) {
        if (!esSubida(deck)) {
            const ruta = carpeta(deck) + d.imagen;
            if (!bajadas[ruta]) {
                bajadas[ruta] = pedirDelCurso(ruta)
                    .then((r) => r.blob())
                    .then((b) => URL.createObjectURL(b))
                    .catch((e) => { delete bajadas[ruta]; throw e.message === "error" ? new Error("sin_imagen") : e; });
            }
            return bajadas[ruta];
        }
        const ya = firmadas[d.imagen];
        if (ya && ya.vence > Date.now()) return ya.url;
        const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(d.imagen, 3600);
        if (error || !data || !data.signedUrl) throw new Error("sin_imagen");
        firmadas[d.imagen] = { url: data.signedUrl, vence: Date.now() + 50 * 60 * 1000 };
        return data.signedUrl;
    }
    // Que una imagen que no se pudo mostrar se vuelva a pedir de cero.
    function olvidarImagen(deck, d) {
        if (esSubida(deck)) delete firmadas[d.imagen];
        else delete bajadas[carpeta(deck) + d.imagen];
    }

    return { LISTA, BUCKET, carpeta, valida, cargar, olvidar, url, olvidarImagen, esSubida, tituloDeTexto };
})();

let presentacionActual = null;     // {deck, n} tal como vino de la base (o null)
let presentacionDatos = null;      // los datos de la que se ve
let presentacionPintando = 0;      // para descartar una carga vieja que llega tarde
let presentacionEnviada = null;    // el profe: lo último que mandó, y cuándo
let presentacionEnviadaEn = 0;
let presentacionesMias = null;     // el profe: las que subió (null = sin pedir todavía)
let presentacionCursos = null;     // el profe: los cursos cuyas presentaciones puede mostrar (null = sin preguntar)

function presentacionEsDelProfe() {
    return isTeacher && !esObservador;
}
function presentacionConPosiciones() {
    return presentacionEsDelProfe() && !modoProyector && !modoControl;
}

function presentacionBoton(texto, titulo, fuerte) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "text-xs font-semibold px-2 py-1.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 " + (fuerte
        ? "bg-accent-500 hover:bg-accent-600 text-brand-900"
        : "bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200");
    b.textContent = texto;
    if (titulo) b.title = titulo;
    return b;
}

const PRESENTACION_ERRORES = {
    sin_acceso: "Tu profe está mostrando una presentación, pero tu cuenta no tiene el acceso a la Academia activo para verla.",
    no_disponible: "Esta presentación ya no está disponible (puede que se haya borrado).",
    sin_imagen: "No se pudo abrir esta diapositiva.",
    sin_sesion: "Se venció tu sesión y no se pudo renovar. Si la diapositiva no aparece, recarga la página o vuelve a entrar.",
};
// Lo que no se arregla con volver a pedir: ahí no se reintenta.
const PRESENTACION_SIN_REINTENTO = { sin_acceso: true, no_disponible: true };

/* Si la diapositiva no llega, se vuelve a pedir sola: a los 3, 6, 12, 24 y
   después cada 30 segundos, y en el acto cuando vuelve la conexión. Antes solo
   se reintentaba al pasar de lámina, y si el profe se quedaba explicando en la
   misma, la tarjeta seguía en blanco hasta que alguien recargara. */
let presentacionReintentos = 0;
let presentacionReintento = null;

function presentacionFalla(turno, e) {
    if (turno !== presentacionPintando) return;
    presentacionDatos = null;
    const codigo = e && e.message;
    if (e && !PRESENTACION_ERRORES[codigo]) console.error(e);
    const msg = document.getElementById("presentacion-msg");
    const img = document.getElementById("presentacion-img");
    let texto = PRESENTACION_ERRORES[codigo] || "No se pudo abrir la presentación.";
    clearTimeout(presentacionReintento);
    presentacionReintento = null;
    if (!PRESENTACION_SIN_REINTENTO[codigo]) {
        const segundos = Math.min(30, 3 * Math.pow(2, presentacionReintentos));
        presentacionReintentos += 1;
        presentacionReintento = setTimeout(reintentarPresentacion, segundos * 1000);
        texto += " Se vuelve a intentar sola en " + segundos + " segundos.";
    }
    msg.textContent = texto;
    msg.hidden = false;
    img.removeAttribute("src");
    delete img.dataset.archivo;
    document.getElementById("presentacion-pizarra").replaceChildren();
    // Sin la diapositiva, la vista limpia dejaría al alumno sin nada que mirar.
    document.documentElement.classList.remove("vista-limpia");
    pintarPantallaCompletaForzada(null);
}

function reintentarPresentacion() {
    clearTimeout(presentacionReintento);
    presentacionReintento = null;
    if (!presentacionActual || presentacionDatos) return;
    pintarPresentacion(presentacionActual, true);
}

window.addEventListener("online", () => { if (presentacionReintento) reintentarPresentacion(); });

/* Una imagen que el navegador no pudo mostrar (una firmada que venció, un blob
   dañado): se olvida y se vuelve a pedir como todo lo demás. Cuál es lo dice
   data-archivo, que pone pintarPresentacion. */
document.getElementById("presentacion-img").addEventListener("error", (ev) => {
    const img = ev.currentTarget;
    if (!img.getAttribute("src") || !presentacionActual) return;
    if (img.dataset.archivo) PresentacionClase.olvidarImagen(presentacionActual.deck, { imagen: img.dataset.archivo });
    presentacionFalla(presentacionPintando, new Error("sin_imagen"));
});

/* Lo que llega de la base (applyGameStateRow) y lo que pone el profe. */
/* La forma única de una presentación, con las claves siempre en el mismo orden:
   el eco de Realtime se compara como texto con lo que mandó el profe. */
function formaPresentacion(p) {
    if (!PresentacionClase.valida(p)) return null;
    const q = { deck: p.deck, n: p.n };
    if (p.limpia === true) q.limpia = true;
    if (p.completa === true) q.completa = true;
    const trazos = Pizarra.limpiar(p.trazos);
    if (trazos.length) q.trazos = trazos;
    return q;
}

function mismaDiapositiva(a, b) {
    return !!(a && b && a.deck === b.deck && a.n === b.n);
}

async function pintarPresentacion(p, propia) {
    const caja = document.getElementById("presentacion-caja");
    if (!caja) return;
    const nueva = formaPresentacion(p);
    // Si el profe pasa tres diapositivas seguidas, los ecos de las dos primeras
    // llegan después y lo devolverían atrás: unos segundos, solo vale lo suyo.
    if (!propia && presentacionEsDelProfe() && Date.now() - presentacionEnviadaEn < 3000
        && JSON.stringify(nueva) !== presentacionEnviada) return;
    // El mismo eco de siempre (una jugada, una flecha): no se vuelve a pintar.
    if (presentacionDatos && JSON.stringify(nueva) === JSON.stringify(presentacionActual) && !caja.hidden) return;
    // La misma diapositiva con otras marcas de la pizarra: solo las marcas.
    if (presentacionDatos && !caja.hidden && mismaDiapositiva(nueva, presentacionActual)
        && !!nueva.limpia === !!presentacionActual.limpia && !!nueva.completa === !!presentacionActual.completa) {
        presentacionActual = nueva;
        pintarPizarra(nueva.trazos);
        return;
    }
    presentacionActual = nueva;
    pintarPresentacionPanel();
    pintarVistaLimpia(nueva);
    pintarPantallaCompletaForzada(nueva);
    const turno = ++presentacionPintando;
    clearTimeout(presentacionReintento);
    presentacionReintento = null;
    if (!nueva) {
        presentacionReintentos = 0;
        caja.hidden = true;
        presentacionDatos = null;
        ponerPizarraActiva(false);
        pintarPizarra([]);
        anunciarALaClase("presentacion", null);
        return;
    }
    caja.hidden = false;
    const msg = document.getElementById("presentacion-msg");
    const img = document.getElementById("presentacion-img");
    const fallo = (e) => presentacionFalla(turno, e);
    let datos, d, src, n;
    try {
        datos = await PresentacionClase.cargar(nueva.deck);
        if (turno !== presentacionPintando) return;
        n = Math.min(nueva.n, datos.diapositivas.length);
        d = datos.diapositivas[n - 1];
        src = await PresentacionClase.url(nueva.deck, d);
    } catch (e) {
        if (turno === presentacionPintando) presentacionDatos = null;
        fallo(e);
        return;
    }
    if (turno !== presentacionPintando) return;
    presentacionDatos = datos;
    presentacionReintentos = 0;
    msg.hidden = true;
    const total = datos.diapositivas.length;
    img.dataset.archivo = d.imagen;
    img.src = src;
    pintarPizarra(nueva.trazos);
    img.alt = /^Diapositiva \d+$/.test(d.titulo) ? d.titulo : "Diapositiva " + n + ": " + d.titulo;
    document.getElementById("presentacion-titulo").textContent = datos.titulo;
    document.getElementById("presentacion-cuenta").textContent = "Diapositiva " + n + " de " + total;
    document.getElementById("presentacion-texto").textContent = d.texto;
    // El texto de la lámina, al alumno solo con el Modo Adaptado (lo dice el CSS).
    const conTexto = presentacionEsDelProfe() || document.documentElement.classList.contains("adaptive-mode");
    caja.classList.toggle("texto-del-profe", presentacionEsDelProfe());
    anunciarALaClase("presentacion", nueva.deck + ":" + n,
        "Tu profe muestra la diapositiva " + n + " de " + total + ": " + d.titulo + "." + (conTexto ? " Su texto está debajo de la imagen." : ""));

    // En el proyector no van los botones ni las notas: es lo que ve la clase.
    const delProfe = presentacionEsDelProfe() && !modoProyector;
    document.getElementById("presentacion-profe").hidden = !delProfe;
    if (!delProfe) { ponerPizarraActiva(false); return; }
    const limpia = document.getElementById("presentacion-limpia");
    limpia.setAttribute("aria-pressed", String(!!nueva.limpia));
    limpia.textContent = nueva.limpia ? "🧹 Vista limpia: encendida" : "🧹 Vista limpia para los alumnos";
    const completa = document.getElementById("presentacion-completa-todos");
    completa.setAttribute("aria-pressed", String(!!nueva.completa));
    completa.textContent = nueva.completa ? "⛶ Quitar la pantalla completa a todos" : "⛶ Pantalla completa para todos";
    document.getElementById("presentacion-anterior").disabled = n <= 1;
    document.getElementById("presentacion-siguiente").disabled = n >= total;
    const notas = document.getElementById("presentacion-notas");
    notas.hidden = !d.notas;
    notas.textContent = d.notas ? "Notas (solo tú): " + d.notas : "";
    const sigue = document.getElementById("presentacion-sigue");
    sigue.textContent = n < total ? "Sigue: " + datos.diapositivas[n].titulo : "Es la última diapositiva.";
    // Al profe sí se le adelanta la siguiente: así pasa sin esperar a que cargue.
    if (n < total) {
        PresentacionClase.url(nueva.deck, datos.diapositivas[n])
            .then((u) => { const pre = new Image(); pre.src = u; }).catch(() => {});
    }
    pintarMiNota(nueva.deck, n);
    pintarPresentacionPosiciones(d, n);
}

/* ---------- Las notas del profe en cada diapositiva ----------
   Recordatorios que escribe él (qué preguntar, qué ejemplo dar, cuánto
   tiempo), en las presentaciones del curso y en las suyas, por diapositiva.
   Van en presentacion_notas, cuya RLS solo le da a cada quien las suyas: ni
   los alumnos, ni el proyector, ni quien administra las leen. Se guardan solas
   al dejar de escribir, al salir del cuadro y al pasar de diapositiva. */
const notasPedidas = {};              // deck → promesa de {n: texto}
let notaDe = null;                    // {deck, n} de la nota que está en el cuadro
let notaGuardada = "";                // su texto tal como está en la base
let notaEspera = null;

function cargarMisNotas(deck) {
    if (!notasPedidas[deck]) {
        notasPedidas[deck] = sb.from("presentacion_notas").select("n, texto")
            .eq("profesor_id", session.user.id).eq("deck", deck)
            .then(({ data, error }) => {
                if (error) throw error;
                const m = {};
                (data || []).forEach((r) => { m[r.n] = r.texto; });
                return m;
            })
            .catch((e) => { delete notasPedidas[deck]; throw e; });
    }
    return notasPedidas[deck];
}

function avisoNota(texto) {
    document.getElementById("presentacion-nota-msg").textContent = texto || "";
}

async function guardarMiNota() {
    clearTimeout(notaEspera);
    const area = document.getElementById("presentacion-nota");
    if (!notaDe || area.disabled) return;
    const de = notaDe;
    const texto = area.value.trim().slice(0, 2000);
    if (texto === notaGuardada) return;
    const pedido = texto
        ? sb.from("presentacion_notas").upsert({ profesor_id: session.user.id, deck: de.deck, n: de.n, texto: texto, updated_at: new Date().toISOString() },
            { onConflict: "profesor_id,deck,n" })
        : sb.from("presentacion_notas").delete().eq("profesor_id", session.user.id).eq("deck", de.deck).eq("n", de.n);
    const { error } = await pedido;
    const sigueAhi = mismaDiapositiva(notaDe, de);
    if (error) {
        console.error(error);
        if (sigueAhi) avisoNota("No se pudo guardar la nota: " + error.message);
        else setStatus("No se pudo guardar tu nota de la diapositiva " + de.n + ": " + error.message);
        return;
    }
    if (sigueAhi) notaGuardada = texto;
    cargarMisNotas(de.deck).then((m) => { if (texto) m[de.n] = texto; else delete m[de.n]; }).catch(() => {});
    if (sigueAhi) avisoNota(texto ? "Nota guardada. Solo la ves tú." : "Nota borrada.");
}

async function pintarMiNota(deck, n) {
    if (mismaDiapositiva(notaDe, { deck, n })) return;
    // Lo que quedó escrito en la anterior se guarda antes de cambiar.
    if (notaDe) await guardarMiNota();
    const area = document.getElementById("presentacion-nota");
    notaDe = { deck, n };
    notaGuardada = "";
    area.value = "";
    area.disabled = true;
    avisoNota("Buscando tus notas…");
    let m;
    try { m = await cargarMisNotas(deck); } catch (e) {
        console.error(e);
        if (mismaDiapositiva(notaDe, { deck, n })) avisoNota("No se pudieron cargar tus notas.");
        return;
    }
    if (!mismaDiapositiva(notaDe, { deck, n })) return;
    notaGuardada = m[n] || "";
    area.value = notaGuardada;
    area.disabled = false;
    avisoNota("");
}

document.getElementById("presentacion-nota").addEventListener("input", () => {
    avisoNota("Sin guardar…");
    clearTimeout(notaEspera);
    notaEspera = setTimeout(guardarMiNota, 1500);
});
document.getElementById("presentacion-nota").addEventListener("blur", guardarMiNota);
document.getElementById("presentacion-nota-guardar").addEventListener("click", guardarMiNota);

function pintarPresentacionPosiciones(d, n) {
    const caja = document.getElementById("presentacion-posiciones");
    caja.innerHTML = "";
    const conPosiciones = presentacionConPosiciones();
    const subida = !!(presentacionDatos && presentacionDatos.subida);
    const lista = conPosiciones && Array.isArray(d.posiciones) ? d.posiciones : [];
    caja.hidden = !conPosiciones || (!lista.length && !subida);
    if (caja.hidden) return;
    if (lista.length) {
        const t = document.createElement("p");
        t.className = "text-xs font-semibold text-brand-700 dark:text-brand-200";
        t.textContent = lista.length === 1 ? "La posición de esta diapositiva:" : "Las posiciones de esta diapositiva:";
        caja.appendChild(t);
    }
    lista.forEach((pos, i) => {
        const fila = document.createElement("div");
        fila.className = "flex flex-wrap items-center gap-1.5 mt-1.5";
        const nombre = document.createElement("span");
        nombre.className = "text-xs text-brand-700 dark:text-brand-200 mr-1";
        nombre.textContent = pos.nombre;
        const tablero = presentacionBoton("📥 Al tablero de la clase", "Poner esta posición en el tablero de toda la clase", true);
        tablero.addEventListener("click", () => presentacionAlTablero(pos));
        fila.append(nombre, tablero);
        if (pos.jugadas) {
            const preguntar = presentacionBoton("❓ Preguntar", "Mandar esta posición a la clase como pregunta");
            preguntar.addEventListener("click", () => presentacionPreguntar(pos));
            fila.appendChild(preguntar);
        }
        // Practicar contra el motor solo tiene sentido si la partida no terminó ahí.
        let terminada = true;
        try { terminada = new Chess(pos.fen).game_over(); } catch (e) {}
        if (!terminada) {
            const practicar = presentacionBoton("🎯 Practicar", "Que los alumnos jueguen esta posición contra el motor");
            practicar.addEventListener("click", () => presentacionPracticar(pos));
            fila.appendChild(practicar);
        }
        if (subida) {
            const quitar = presentacionBoton("✕ Quitar", "Quitar esta posición de la diapositiva (no toca el tablero)");
            quitar.setAttribute("aria-label", "Quitar " + pos.nombre + " de la diapositiva");
            quitar.addEventListener("click", () => guardarPosicionesDeDiapositiva(n, lista.filter((_, j) => j !== i), "Se quitó " + pos.nombre + " de la diapositiva."));
            fila.appendChild(quitar);
        }
        caja.appendChild(fila);
    });
    if (subida) {
        const guardar = presentacionBoton("➕ Guardar aquí la posición del tablero",
            "Arma la posición en el tablero (✏️ Armar posición, 📄 PDF o jugando) y guárdala en esta diapositiva: en la clase la mandas con un toque");
        guardar.classList.add("mt-2");
        guardar.addEventListener("click", () => guardarPosicionDelTablero(n, lista));
        caja.appendChild(guardar);
    }
}

async function guardarPosicionDelTablero(n, lista) {
    if (board.freeMode) {
        setStatus("Primero aplica la posición que estás armando (✅ Aplicar posición) y después guárdala en la diapositiva.");
        return;
    }
    const fen = board.fen();
    const motivo = motivoPosicionInvalida(fen);
    if (motivo) { setStatus(motivo); return; }
    if (lista.some((p) => p.fen === fen)) { setStatus("Esa posición ya está guardada en esta diapositiva."); return; }
    if (lista.length >= 8) { setStatus("Una diapositiva lleva hasta 8 posiciones: quita una para guardar otra."); return; }
    const nombre = "Posición " + (lista.length + 1);
    await guardarPosicionesDeDiapositiva(n, lista.concat([{ nombre, fen }]), "Se guardó la posición del tablero en la diapositiva " + n + " como «" + nombre + "».");
}

async function guardarPosicionesDeDiapositiva(n, lista, aviso) {
    const fila = presentacionDatos && presentacionDatos.subida;
    if (!fila) return;
    const nuevas = Object.assign({}, fila.posiciones || {});
    if (lista.length) nuevas[n] = lista; else delete nuevas[n];
    const { error } = await sb.from("presentaciones_profe").update({ posiciones: nuevas }).eq("id", fila.id);
    if (error) { console.error(error); setStatus("No se pudo guardar en la diapositiva: " + error.message); return; }
    fila.posiciones = nuevas;
    presentacionDatos.diapositivas[n - 1].posiciones = lista;
    pintarPresentacionPosiciones(presentacionDatos.diapositivas[n - 1], n);
    setStatus(aviso);
}

async function presentacionAlTablero(pos) {
    await aplicarPosicionEnClase(pos.fen, "En el tablero de la clase: " + pos.nombre + ".");
}

// Igual que Preguntar de Archivos y de Táctica: la posición al tablero y la pregunta.
async function presentacionPreguntar(pos) {
    if (!(await aplicarPosicionEnClase(pos.fen))) return;
    document.getElementById("question-plies-input").value = pos.jugadas;
    const { data, error } = await crearPregunta(pos.fen, pos.jugadas);
    if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
    activateTeacherTab("preguntar");
    setStatus("Se envió \"" + pos.nombre + "\" a la clase como pregunta.");
    computeEngineAnswer(data.id, pos.fen, pos.jugadas); // en segundo plano
}

async function presentacionPracticar(pos) {
    if (!(await aplicarPosicionEnClase(pos.fen))) return;
    if (typeof PracticeEngine !== "undefined") PracticeEngine.preload();
    const { error } = await crearPractica(pos.fen, selectedPracticeLevel);
    if (error) { console.error(error); setStatus("No se pudo iniciar la práctica: " + error.message); return; }
    activateTeacherTab("practicar");
    setStatus("Práctica iniciada desde \"" + pos.nombre + "\": los alumnos ya pueden jugar contra el motor.");
}

/* El profe la pone, la pasa o la quita. Se pinta en su pantalla en el acto y
   el eco de Realtime no la devuelve atrás (presentacionEnviada). */
/* Sin `trazos`, la diapositiva lleva las marcas que el profe le hizo antes
   (o ninguna); con `trazos`, esas. Los envíos van de a uno y en orden: si el
   profe pasa tres láminas o hace tres rayas seguidas, a la base llega la
   última, nunca una vieja después de una nueva. */
let presentacionPorMandar;
let presentacionMandando = null;

async function mostrarPresentacion(p) {
    if (!presentacionEsDelProfe() || !myGameStateId) return;
    if (p && presentacionDatos && p.deck === (presentacionActual && presentacionActual.deck)) {
        p = Object.assign({}, p, { n: Math.max(1, Math.min(p.n, presentacionDatos.diapositivas.length)) });
    }
    if (p && !("trazos" in p)) p = Object.assign({}, p, { trazos: pizarraDeMemoria(p.deck, p.n) });
    p = formaPresentacion(p);
    presentacionEnviada = JSON.stringify(p);
    presentacionEnviadaEn = Date.now();
    const local = pintarPresentacion(p, true);
    presentacionPorMandar = p;
    if (!presentacionMandando) {
        presentacionMandando = (async () => {
            while (presentacionPorMandar !== undefined) {
                const va = presentacionPorMandar;
                presentacionPorMandar = undefined;
                const { error } = await sb.from("game_state").update({ presentacion: va }).eq("id", myGameStateId);
                if (error) { console.error(error); setStatus("No se pudo cambiar la diapositiva: " + error.message); }
            }
        })().finally(() => { presentacionMandando = null; });
    }
    await presentacionMandando;
    await local;
}

function pasarDiapositiva(paso) {
    if (!presentacionActual) return;
    const p = { deck: presentacionActual.deck, n: presentacionActual.n + paso };
    if (presentacionActual.limpia) p.limpia = true;
    if (presentacionActual.completa) p.completa = true;
    mostrarPresentacion(p);
}

/* ---------- La vista limpia de los alumnos ----------
   El profe la enciende («🧹 Vista limpia para los alumnos», presentacion.limpia)
   y a cada alumno le queda la diapositiva al lado del tablero, el chat abajo
   y nada más: las preguntas, las prácticas, el calentamiento y la competencia
   le salen encima. Lo hace la clase .vista-limpia en <html> (css/styles.css),
   que esconde por LISTA NEGRA —al revés que el proyector—: lo que se le
   escapa a un alumno es lo que no ve, así que una herramienta nueva para él
   aparece sin que nadie tenga que acordarse. Al profe, al proyector y a quien
   supervisa no se les aplica, y con el Modo Adaptado tampoco (lo dice el CSS). */
function pintarVistaLimpia(p) {
    const limpia = !!(p && p.limpia) && !isTeacher && !esObservador;
    const habia = document.documentElement.classList.contains("vista-limpia");
    document.documentElement.classList.toggle("vista-limpia", limpia);
    anunciarALaClase("vista-limpia", limpia ? "si" : null,
        "Tu profe dejó la clase en vista limpia: la diapositiva, el tablero y el chat. Las preguntas te salen encima.");
    if (habia !== limpia && limpia) window.scrollTo(0, 0);
}

function cambiarVistaLimpia() {
    if (!presentacionActual) return;
    const p = Object.assign({}, presentacionActual);
    if (p.limpia) delete p.limpia; else p.limpia = true;
    mostrarPresentacion(p);
}

/* ---------- La pantalla completa para todos ----------
   El profe la enciende («⛶ Pantalla completa para todos», presentacion.completa)
   y a cada alumno la diapositiva le tapa la ventana entera, con el tablero de
   la clase en pequeño, hasta que el profe se la quita: así miran lo que él
   quiere que miren. El navegador no deja abrir la pantalla completa de verdad
   sin un toque de la persona, así que la tapa la pone el CSS
   (.presentacion-forzada en <html>, sin esperar a nadie) y la de verdad se pide
   con el primer toque o tecla del alumno; se pide de TODA la página y no de la
   tarjeta, para que las preguntas y las prácticas le sigan saliendo encima.
   Al quitarla, se sale también de la de verdad (para eso no hace falta toque).
   Al profe, al proyector y a quien supervisa no se les aplica, y con el Modo
   Adaptado tampoco (lo dice el CSS). */
function pantallaCompletaForzada() {
    const html = document.documentElement;
    return html.classList.contains("presentacion-forzada") && !html.classList.contains("adaptive-mode");
}

function pedirPantallaCompletaDeVerdad() {
    if (!pantallaCompletaForzada() || document.fullscreenElement) return;
    pantallaCompletaDe(document.documentElement);
}

/* La pantalla completa de verdad, y en el celular, de lado: la diapositiva es
   ancha. El navegador solo deja girarla ya en pantalla completa, y no todos
   (en el iPhone no): donde no se puede, el CSS la gira igual con el celular
   parado (ver «La pantalla completa en el celular, de lado»). */
function pantallaCompletaDe(el) {
    if (!el.requestFullscreen) return;
    el.requestFullscreen().then(() => {
        const o = screen.orientation;
        if (o && o.lock && matchMedia("(pointer: coarse)").matches) o.lock("landscape").catch(() => {});
    }).catch(() => {});
}

/* El alto y el ancho de la ventana, para la lámina girada del celular (el
   CSS usa --ventana-alto y --ventana-ancho). Medidos cada vez que cambian:
   con 100vh/100dvh, un celular que se quedaba con la medida de cuando estaba
   abierto el teclado dejaba la lámina a la mitad. */
function medirVentana() {
    const s = document.documentElement.style;
    s.setProperty("--ventana-alto", window.innerHeight + "px");
    s.setProperty("--ventana-ancho", window.innerWidth + "px");
}
medirVentana();
window.addEventListener("resize", medirVentana);
window.addEventListener("orientationchange", () => setTimeout(medirVentana, 300));

function pintarPantallaCompletaForzada(p) {
    const forzada = !!(p && p.completa) && !isTeacher && !esObservador && !modoProyector;
    const html = document.documentElement;
    const habia = html.classList.contains("presentacion-forzada");
    html.classList.toggle("presentacion-forzada", forzada);
    anunciarALaClase("pantalla-completa", forzada ? "si" : null,
        "Tu profe puso la presentación en pantalla completa para que todos miren la diapositiva. Él te la quita cuando termine.");
    if (habia === forzada) return;
    if (forzada) {
        pedirPantallaCompletaDeVerdad();   // casi siempre la niega: no hubo toque
        document.addEventListener("pointerdown", pedirPantallaCompletaDeVerdad, { capture: true, once: true });
        document.addEventListener("keydown", pedirPantallaCompletaDeVerdad, { capture: true, once: true });
    } else {
        ponerChatFlotante(false);
        document.removeEventListener("pointerdown", pedirPantallaCompletaDeVerdad, { capture: true });
        document.removeEventListener("keydown", pedirPantallaCompletaDeVerdad, { capture: true });
        if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    }
    pintarTableroMini();
}

/* El chat con el profe, en la pantalla completa: la tapa esconde todo lo de
   abajo, también el chat, y el alumno se quedaba sin cómo preguntar.
   «💬 Preguntar al profe» (en la tarjeta, solo con la pantalla completa del
   profe puesta) le abre su chat privado encima de la diapositiva: el MISMO
   #chat-caja, puesto encima por el CSS (.chat-flotante en <html>), no una
   copia. Si el profe le contesta con el chat cerrado, el botón lo dice. */
let chatUltimoVisto = null;
let chatUltimoAjeno = null;

function ponerChatFlotante(abierto) {
    const html = document.documentElement;
    const btn = document.getElementById("presentacion-chat-btn");
    const va = !!abierto && pantallaCompletaForzada();
    html.classList.toggle("chat-flotante", va);
    btn.setAttribute("aria-expanded", String(va));
    // Al cerrarlo, el celular pudo haber corrido la página para mostrar el
    // cuadro de escribir: se vuelve arriba y se vuelve a medir la ventana.
    if (!va) { window.scrollTo(0, 0); medirVentana(); }
    if (va) chatUltimoVisto = chatUltimoAjeno;
    pintarBotonChat();
    if (va) {
        const lista = document.getElementById("chat-messages");
        lista.scrollTop = lista.scrollHeight;
        document.getElementById("chat-input").focus({ preventScroll: true });
    }
}

function pintarBotonChat() {
    const btn = document.getElementById("presentacion-chat-btn");
    const abierto = document.documentElement.classList.contains("chat-flotante");
    const nuevo = !abierto && chatUltimoAjeno !== null && chatUltimoAjeno !== chatUltimoVisto;
    btn.lastChild.textContent = abierto ? "Cerrar el chat" : (nuevo ? "Tu profe te respondió" : "Preguntar al profe");
    btn.classList.toggle("chat-con-nuevo", nuevo);
}

document.addEventListener("chat-clase-pintado", (e) => {
    const d = e.detail || {};
    if (!d.ajeno) { if (chatUltimoAjeno === null) chatUltimoVisto = null; return; }
    // Lo que ya estaba al entrar no es nuevo: solo lo que llega después.
    if (chatUltimoAjeno === null) chatUltimoVisto = d.id;
    chatUltimoAjeno = d.id;
    if (document.documentElement.classList.contains("chat-flotante")) chatUltimoVisto = d.id;
    pintarBotonChat();
});

function cambiarPantallaCompletaTodos() {
    if (!presentacionActual) return;
    const p = Object.assign({}, presentacionActual);
    if (p.completa) delete p.completa; else p.completa = true;
    mostrarPresentacion(p);
}

/* ---------- Elegir qué presentación compartir (panel «📊 Presentación») ---------- */
function cerrarPanelPresentacion() {
    document.getElementById("presentacion-panel").classList.add("hidden");
    document.getElementById("toggle-presentacion-btn").setAttribute("aria-expanded", "false");
}

function filaDePresentacion(deck, titulo, detalle, alBorrar) {
    const li = document.createElement("li");
    li.className = "bg-brand-50 dark:bg-brand-950 rounded-lg px-3 py-2";
    const t = document.createElement("p");
    t.className = "text-sm font-semibold text-brand-800 dark:text-white break-words";
    t.textContent = titulo;   // el título de una subida lo escribió el profe: textContent
    li.appendChild(t);
    if (detalle) {
        const dd = document.createElement("p");
        dd.className = "text-xs text-brand-450 dark:text-brand-350";
        dd.textContent = detalle;
        li.appendChild(dd);
    }
    const acciones = document.createElement("div");
    acciones.className = "flex flex-wrap gap-1.5 mt-2";
    const enCurso = presentacionActual && presentacionActual.deck === deck;
    if (enCurso) {
        const quitar = presentacionBoton("⏹ Quitar de la clase", "Dejar de mostrar la presentación a la clase");
        quitar.addEventListener("click", () => mostrarPresentacion(null));
        acciones.appendChild(quitar);
    } else {
        const mostrar = presentacionBoton("▶ Mostrar a la clase", "Mostrar la primera diapositiva a toda la clase, arriba del tablero", true);
        mostrar.addEventListener("click", () => {
            // Si ya estaba en vista limpia o en pantalla completa, la siguiente sigue igual.
            const nueva = { deck: deck, n: 1 };
            if (presentacionActual && presentacionActual.limpia) nueva.limpia = true;
            if (presentacionActual && presentacionActual.completa) nueva.completa = true;
            mostrarPresentacion(nueva);
            cerrarPanelPresentacion();
        });
        acciones.appendChild(mostrar);
    }
    if (alBorrar) {
        const borrar = presentacionBoton("🗑 Borrar", "Borrar esta presentación de tu lista");
        borrar.setAttribute("aria-label", "Borrar la presentación " + titulo);
        borrar.addEventListener("click", alBorrar);
        acciones.appendChild(borrar);
    }
    li.appendChild(acciones);
    return li;
}

function pintarPresentacionPanel() {
    const ul = document.getElementById("presentacion-panel-lista");
    if (!ul) return;
    ul.innerHTML = "";
    // Las del curso, solo las que le compartieron (admin.html#asesores).
    const delCurso = PresentacionClase.LISTA.filter((pr) => presentacionCursos && presentacionCursos.has(pr.deck.split("/")[0]));
    delCurso.forEach((pr) => ul.appendChild(filaDePresentacion(pr.deck, pr.titulo, "Del curso")));
    if (!delCurso.length) {
        const li = document.createElement("li");
        li.className = "text-xs text-brand-500 dark:text-brand-300";
        li.textContent = presentacionCursos ? "Ninguna compartida contigo todavía." : "Buscando…";
        ul.appendChild(li);
    }
    const mias = document.getElementById("presentacion-panel-mias");
    const vacia = document.getElementById("presentacion-panel-vacia");
    mias.innerHTML = "";
    vacia.hidden = !(presentacionesMias && !presentacionesMias.length);
    (presentacionesMias || []).forEach((pr) => {
        mias.appendChild(filaDePresentacion("subida/" + pr.id, pr.titulo,
            pr.paginas + (pr.paginas === 1 ? " diapositiva" : " diapositivas"), () => borrarPresentacion(pr)));
    });
}

/* Las presentaciones de un curso a medida («Formación Ajedrez») son de quien
   administra y de quien se las comparte (admin.html#asesores). Se pregunta lo
   mismo que el worker a los cursos escondidos: puede_bajar() sin que el acceso
   a la Academia baste. */
async function cargarCursosDePresentacion() {
    const cursos = [...new Set(PresentacionClase.LISTA.map((pr) => pr.deck.split("/")[0]))];
    const si = new Set();
    await Promise.all(cursos.map(async (curso) => {
        const { data, error } = await sb.rpc("puede_bajar", { p_producto: curso, p_basta_acceso: false });
        if (error) console.error(error);
        else if (data === true) si.add(curso);
    }));
    presentacionCursos = si;
    pintarPresentacionPanel();
}

async function cargarMisPresentaciones() {
    const { data, error } = await sb.from("presentaciones_profe").select("id, titulo, paginas, formato, created_at")
        .eq("profesor_id", session.user.id).order("created_at", { ascending: false });
    if (error) { console.error(error); avisoSubida("No se pudo cargar tu lista de presentaciones."); return; }
    presentacionesMias = data || [];
    pintarPresentacionPanel();
}

function avisoSubida(texto) {
    document.getElementById("presentacion-subir-msg").textContent = texto || "";
}

async function borrarPresentacion(pr) {
    const ok = await Avisos.confirmar("Se borra de tu lista con todas sus diapositivas y las posiciones que guardaste. El PDF que tienes en tu computadora no se toca.",
        { titulo: "¿Borrar «" + pr.titulo + "»?", aceptar: "Borrar la presentación", cancelar: "No, dejarla", peligro: true });
    if (!ok) return;
    const deck = "subida/" + pr.id;
    if (presentacionActual && presentacionActual.deck === deck) await mostrarPresentacion(null);
    const rutas = Array.from({ length: pr.paginas }, (_, i) => session.user.id + "/" + pr.id + "/" + (i + 1) + "." + pr.formato);
    const { error: e1 } = await sb.storage.from(PresentacionClase.BUCKET).remove(rutas);
    if (e1) { console.error(e1); avisoSubida("No se pudieron borrar sus imágenes: " + e1.message); return; }
    const { error } = await sb.from("presentaciones_profe").delete().eq("id", pr.id);
    if (error) { console.error(error); avisoSubida("No se pudo borrar: " + error.message); return; }
    // Sus notas no le sirven a nada más: se van con ella.
    const { error: e2 } = await sb.from("presentacion_notas").delete().eq("profesor_id", session.user.id).eq("deck", deck);
    if (e2) console.error(e2);
    delete notasPedidas[deck];
    PresentacionClase.olvidar(deck);
    presentacionesMias = (presentacionesMias || []).filter((x) => x.id !== pr.id);
    pintarPresentacionPanel();
    avisoSubida("Se borró «" + pr.titulo + "».");
}

/* ---------- Subir una presentación: un PDF, una imagen por página ----------
   pdf.js (el mismo de «📄 PDF», vendorizado) dibuja cada página a 1600 px de
   ancho y se guarda en WebP (o JPG si el navegador no sabe hacer WebP, como
   Safari viejo), con el texto de la página para el lector de pantalla. Se
   suben las imágenes y RECIÉN después la fila: una subida a medias no aparece
   en la lista, y lo que alcanzó a subir se borra. */
const PRESENTACION_MAX_PAGINAS = 200;
const PRESENTACION_MAX_MB = 60;
const PRESENTACION_TOPE_IMAGEN = 3 * 1024 * 1024; // el del bucket

let presentacionPdfjs = null;
function cargarPdfjsPresentacion() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!presentacionPdfjs) {
        presentacionPdfjs = new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = "js/pdf.min.js";
            s.onload = () => (window.pdfjsLib ? resolve(window.pdfjsLib) : reject(new Error("sin pdfjsLib")));
            s.onerror = () => reject(new Error("no se pudo bajar pdf.js"));
            document.head.appendChild(s);
        }).catch((e) => { presentacionPdfjs = null; throw e; });
    }
    return presentacionPdfjs;
}

function textoDePagina(contenido) {
    let s = "";
    (contenido.items || []).forEach((it) => { s += (it.str || "") + (it.hasEOL ? "\n" : " "); });
    return s.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim().slice(0, 4000);
}

function lienzoABlob(canvas, tipo, calidad) {
    return new Promise((r) => canvas.toBlob(r, tipo, calidad));
}

async function subirPresentacion(archivo, tituloEscrito) {
    if (!archivo) { avisoSubida("Elige el PDF de tu presentación."); return false; }
    if (!(archivo.type === "application/pdf" || /\.pdf$/i.test(archivo.name))) {
        avisoSubida("Tiene que ser un PDF. En PowerPoint: Archivo → Exportar → PDF. En Google Slides: Archivo → Descargar → PDF.");
        return false;
    }
    if (archivo.size > PRESENTACION_MAX_MB * 1024 * 1024) {
        avisoSubida("El PDF pesa más de " + PRESENTACION_MAX_MB + " MB. Expórtalo con las imágenes comprimidas y vuelve a intentarlo.");
        return false;
    }
    const titulo = (String(tituloEscrito || "").trim() || archivo.name.replace(/\.pdf$/i, "")).slice(0, 120);
    avisoSubida("Preparando el lector de PDF…");
    let doc;
    try {
        const pdfjs = await cargarPdfjsPresentacion();
        if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = "js/pdf.worker.min.js";
        doc = await pdfjs.getDocument({ data: await archivo.arrayBuffer() }).promise;
    } catch (e) {
        console.error(e);
        avisoSubida("No se pudo leer ese PDF. ¿Está protegido con contraseña o dañado?");
        return false;
    }
    const total = doc.numPages;
    if (total > PRESENTACION_MAX_PAGINAS) {
        avisoSubida("Tiene " + total + " páginas: el tope es " + PRESENTACION_MAX_PAGINAS + ". Pártela en dos presentaciones.");
        return false;
    }
    const id = crypto.randomUUID();
    const base = session.user.id + "/" + id + "/";
    const subidas = [];
    const textos = [];
    let formato = null;
    const deshacer = async (texto) => {
        if (subidas.length) await sb.storage.from(PresentacionClase.BUCKET).remove(subidas);
        avisoSubida(texto);
        return false;
    };
    for (let n = 1; n <= total; n++) {
        avisoSubida("Preparando la diapositiva " + n + " de " + total + "…");
        let blob;
        try {
            const pagina = await doc.getPage(n);
            const v1 = pagina.getViewport({ scale: 1 });
            const vista = pagina.getViewport({ scale: 1600 / v1.width });
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(vista.width);
            canvas.height = Math.round(vista.height);
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await pagina.render({ canvasContext: ctx, viewport: vista }).promise;
            textos.push(textoDePagina(await pagina.getTextContent()));
            if (!formato) {
                blob = await lienzoABlob(canvas, "image/webp", 0.8);
                formato = blob && blob.type === "image/webp" ? "webp" : "jpg";
            }
            if (!blob || formato === "jpg") blob = await lienzoABlob(canvas, formato === "webp" ? "image/webp" : "image/jpeg", 0.85);
            if (blob && blob.size > PRESENTACION_TOPE_IMAGEN) blob = await lienzoABlob(canvas, formato === "webp" ? "image/webp" : "image/jpeg", 0.55);
            pagina.cleanup();
        } catch (e) {
            console.error(e);
            return deshacer("No se pudo dibujar la página " + n + " del PDF.");
        }
        if (!blob || blob.size > PRESENTACION_TOPE_IMAGEN) return deshacer("La página " + n + " queda demasiado pesada aun comprimida.");
        const ruta = base + n + "." + formato;
        const { error } = await sb.storage.from(PresentacionClase.BUCKET).upload(ruta, blob, { contentType: blob.type, upsert: false });
        if (error) { console.error(error); return deshacer("No se pudo subir la diapositiva " + n + ": " + error.message); }
        subidas.push(ruta);
    }
    const fila = { id, profesor_id: session.user.id, titulo, paginas: total, formato, textos };
    const { error } = await sb.from("presentaciones_profe").insert(fila);
    if (error) { console.error(error); return deshacer("No se pudo guardar la presentación: " + error.message); }
    presentacionesMias = [Object.assign({ created_at: new Date().toISOString() }, fila)].concat(presentacionesMias || []);
    pintarPresentacionPanel();
    avisoSubida("Lista: «" + titulo + "», " + total + (total === 1 ? " diapositiva" : " diapositivas") + ". Ya la puedes mostrar a la clase.");
    return true;
}

function setupPresentacionTools() {
    const btn = document.getElementById("toggle-presentacion-btn");
    const panel = document.getElementById("presentacion-panel");
    btn.addEventListener("click", () => {
        const abrir = panel.classList.contains("hidden");
        panel.classList.toggle("hidden", !abrir);
        btn.setAttribute("aria-expanded", String(abrir));
        ["board-edit-panel", "lesson-picker-panel", "pdf-panel", "archivos-panel"].forEach((id) => {
            const otro = document.getElementById(id);
            if (otro) otro.classList.add("hidden");
        });
        if (abrir) {
            pintarPresentacionPanel();
            if (presentacionesMias === null) cargarMisPresentaciones();
            if (presentacionCursos === null) cargarCursosDePresentacion();
        }
    });
    document.getElementById("presentacion-panel-close-btn").addEventListener("click", cerrarPanelPresentacion);
    const form = document.getElementById("presentacion-subir");
    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const enviar = document.getElementById("presentacion-subir-btn");
        const archivo = document.getElementById("presentacion-subir-archivo");
        enviar.disabled = true;
        try {
            const ok = await subirPresentacion(archivo.files && archivo.files[0], document.getElementById("presentacion-subir-titulo").value);
            if (ok) form.reset();
        } finally {
            enviar.disabled = false;
        }
    });
}

/* ---------- En pantalla completa, el tablero de la clase en pequeño ----------
   La tarjeta a pantalla completa tapa el tablero, y el profe muchas veces
   explica ahí. Abajo a la derecha va una COPIA de lo que muestra #chessboard
   (la posición, la jugada que está mirando el profe, las flechas, el lado),
   que se vuelve a copiar con cada cambio (un MutationObserver, solo mientras
   dura la pantalla completa). Copiarlo y no dibujarlo aparte es lo que hace
   que muestre exactamente lo mismo, también la vista del profe y las piezas
   ocultas. Cada quien lo oculta o lo muestra en su aparato. */
const MINI_CLAVE = "presentacion_mini_tablero_v1";
let miniObservador = null;
let miniPendiente = false;

function miniQuiereVerse() {
    try { return localStorage.getItem(MINI_CLAVE) !== "0"; } catch (e) { return true; }
}

function copiarTableroMini() {
    miniPendiente = false;
    const mini = document.getElementById("presentacion-mini");
    const fuente = document.getElementById("chessboard");
    if (!mini || !fuente || mini.hidden) return;
    const copia = fuente.cloneNode(true);
    copia.removeAttribute("id");
    copia.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    copia.querySelectorAll("[tabindex]").forEach((el) => el.setAttribute("tabindex", "-1"));
    // Las coordenadas de adentro (ClasesBoard.setCoordsAdentro) no van en la
    // miniatura: a ese tamaño no se leen, como en las de supervisión.
    copia.querySelectorAll(".coord-adentro").forEach((el) => el.remove());
    mini.replaceChildren(copia);
    // La pieza se mide sobre la casilla: la copia es más chica que el original.
    // Se mide en el acto (getBoundingClientRect ya arma el layout) y otra vez si
    // la ventana cambia (el celular se gira): medida una sola vez, quedaba con el
    // tamaño de antes. Y con interlineado 1: el de la casilla grande (36 px) en
    // una de 12 sacaba la pieza de su casilla, cortada contra el borde.
    const casilla = copia.querySelector("[data-square]");
    const ancho = casilla ? casilla.getBoundingClientRect().width : 0;
    if (!ancho) return;
    const px = Math.max(6, ancho * (copia.querySelector(".chess-piece-illustrated") ? 0.82 : 0.62));
    copia.querySelectorAll("[data-square]").forEach((sq) => { sq.style.fontSize = px + "px"; sq.style.lineHeight = "1"; });
}

function programarCopiaMini() {
    if (miniPendiente) return;
    miniPendiente = true;
    requestAnimationFrame(copiarTableroMini);
}

function pintarTableroMini() {
    const caja = document.getElementById("presentacion-caja");
    const mini = document.getElementById("presentacion-mini");
    const btn = document.getElementById("presentacion-mini-btn");
    const fuente = document.getElementById("chessboard");
    const ver = (document.fullscreenElement === caja || pantallaCompletaForzada()) && miniQuiereVerse();
    mini.hidden = !ver;
    btn.textContent = miniQuiereVerse() ? "♟ Ocultar el tablero" : "♟ Ver el tablero";
    btn.setAttribute("aria-expanded", String(ver));
    if (ver && fuente) {
        copiarTableroMini();
        if (!miniObservador) {
            miniObservador = new MutationObserver(programarCopiaMini);
            miniObservador.observe(fuente, { subtree: true, childList: true, attributes: true, characterData: true });
        }
    } else {
        if (miniObservador) { miniObservador.disconnect(); miniObservador = null; }
        mini.replaceChildren();
    }
}

document.addEventListener("fullscreenchange", () => {
    // Al salir, el celular vuelve a girar solo.
    if (!document.fullscreenElement && screen.orientation && screen.orientation.unlock) {
        try { screen.orientation.unlock(); } catch (e) {}
    }
    pintarTableroMini();
});
window.addEventListener("resize", () => {
    if (!document.getElementById("presentacion-mini").hidden) programarCopiaMini();
});
document.getElementById("presentacion-mini-btn").addEventListener("click", () => {
    try { localStorage.setItem(MINI_CLAVE, miniQuiereVerse() ? "0" : "1"); } catch (e) {}
    pintarTableroMini();
});

// Lo de todos: pantalla completa. Lo del profe: ◀ ▶ y quitar (también con el teclado en pantalla completa).
// Con la pantalla completa del profe puesta, la de verdad es la de toda la página (ver arriba).
document.getElementById("presentacion-completa").addEventListener("click", () => {
    const caja = document.getElementById("presentacion-caja");
    if (document.fullscreenElement) document.exitFullscreen();
    else pantallaCompletaDe(pantallaCompletaForzada() ? document.documentElement : caja);
});
document.getElementById("presentacion-anterior").addEventListener("click", () => pasarDiapositiva(-1));
document.getElementById("presentacion-siguiente").addEventListener("click", () => pasarDiapositiva(1));
document.getElementById("presentacion-quitar").addEventListener("click", () => mostrarPresentacion(null));
document.getElementById("presentacion-limpia").addEventListener("click", cambiarVistaLimpia);
document.getElementById("presentacion-completa-todos").addEventListener("click", cambiarPantallaCompletaTodos);
document.getElementById("presentacion-chat-btn").addEventListener("click", () =>
    ponerChatFlotante(!document.documentElement.classList.contains("chat-flotante")));
document.getElementById("chat-cerrar-flotante").addEventListener("click", () => {
    ponerChatFlotante(false);
    document.getElementById("presentacion-chat-btn").focus({ preventScroll: true });
});
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.documentElement.classList.contains("chat-flotante")) {
        ponerChatFlotante(false);
        document.getElementById("presentacion-chat-btn").focus();
    }
});
document.getElementById("presentacion-caja").addEventListener("keydown", (e) => {
    if (!presentacionEsDelProfe() || document.fullscreenElement !== e.currentTarget) return;
    if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); pasarDiapositiva(1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); pasarDiapositiva(-1); }
});

/*! rev bfb5bbb0d2d82f9f */
