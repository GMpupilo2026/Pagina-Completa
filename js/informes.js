/* El código de informes.html.

   Vivía escrito dentro de la página, en un <script> de 185 KB. Se mudó acá
   tal cual, sin tocar una línea (herramientas/mudar-script.py): así el
   navegador lo guarda en caché aparte, y es un paso hacia sacar
   'unsafe-inline' de la CSP. Es un script clásico cargado en el mismo lugar
   donde estaba el bloque: corre en el mismo orden y sus let/const de arriba
   siguen siendo globales. Ver «El código de las páginas sale del HTML» en
   docs/decisiones/sitio-e-infraestructura.md. */

        let session = null, profile = null, isTeacher = false;

        function fmtDuration(totalMinutes) {
            const m = Math.round(totalMinutes);
            const h = Math.floor(m / 60), mm = m % 60;
            return h > 0 ? `${h} h ${mm} min` : `${mm} min`;
        }

        // Las tablas de actividad ya no se bajan enteras: las cuenta la base y devuelve
        // un renglón por alumno (informes_resumen_alumnos). Antes esta página se traía
        // question_answers, class_attendance, class_presence_log, platform_activity_log
        // y training_progress completas y sumaba en el navegador, y eso tenía un techo
        // invisible: PostgREST corta la respuesta a partir de cierta cantidad de filas
        // (mil, salvo que se cambie en Settings › API) y los totales salían calculados
        // sobre un pedazo de los datos, sin ningún error a la vista. Con mil alumnos ese
        // techo se cruza en días.
        //
        // Ahí también vive el cálculo del tiempo conectado, que no es sumar filas:
        // una ventana sin cierre (la pestaña se cerró antes del primer "toque" a los
        // 20 s) vale como mucho un latido, y dos pestañas abiertas a la vez se solapan,
        // así que sus ventanas se unen antes de sumar. Está comprobado contra el bucle
        // que hacía esta página, con tramos inventados al azar.
        //
        // Lo que sí sigue viniendo fila por fila (planes, diagnósticos del público,
        // exámenes de arbitraje) se pide por páginas con traerTodo, hasta que llega una
        // corta: ninguna consulta de esta página puede quedar cortada sin que se note.
        const PAGINA = 1000;
        async function traerTodo(construir) {
            const filas = [];
            for (let desde = 0; ; desde += PAGINA) {
                const { data, error } = await construir().range(desde, desde + PAGINA - 1);
                if (error) throw error;
                filas.push(...(data || []));
                if (!data || data.length < PAGINA) return filas;
            }
        }

        // Todo texto que escribió una persona pasa por aquí antes de entrar a un
        // innerHTML. Vivía dentro del bloque de visitantes, como si el único texto
        // ajeno de esta página fuera el de un formulario público — y no: el nombre
        // de un alumno lo escribe él, `profiles_update_own` le deja editarlo y el
        // trigger de identidad no lo revierte (solo role, email, is_admin y
        // compañía). Un `full_name` con una etiqueta adentro se ejecutaba en la
        // pantalla de SU PROFESOR, con la sesión del profesor puesta. No daba
        // ningún error: la página se veía normal.
        //
        // La regla del sitio es la de `renderStudentsList()` y `js/notas-alumno.js`:
        // el nombre de un alumno va por textContent. Donde hace falta armar HTML,
        // va por aquí — y escapa también la comilla, porque hay nombres que entran
        // en un atributo (el `title=` de barraHTML).
        function escVis(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

        /* `extra` marca los números de segunda fila: se pintan igual pero nacen
           escondidos detrás de "Ver todos los números". Dieciséis tarjetas de golpe
           no las lee nadie y tapan las ocho que se miran de verdad. No se sacan del
           DOM —no son enfocables, así que no dejan ninguna parada de tabulador
           fantasma— y por eso siguen siendo hijas directas de #stat-cards. */
        function statCard(emoji, value, label, extra) {
            const div = document.createElement("div");
            div.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5 text-center";
            if (extra) { div.dataset.extra = "1"; div.classList.add("hidden"); }
            // El emoji es adorno: el lector lo leía delante de la cifra («🎯 0% Precisión», «dardo…»).
            /* Y cada cifra es un elemento de la lista (#stat-cards es role="list")
               que se lee «Precisión: 0 %», con el nombre delante: antes salían
               todas en un texto corrido («0% Precisión 0/0 Asistencia…») y no se
               sabía qué número iba con qué. Lo que se ve queda igual, fuera del
               lector; lo que se lee va en un párrafo sr-only. */
            div.setAttribute("role", "listitem");
            div.innerHTML = `<div class="text-3xl mb-1" aria-hidden="true">${emoji}</div><div class="text-2xl font-bold text-brand-800 dark:text-white" aria-hidden="true">${value}</div><div class="text-xs text-brand-450 dark:text-brand-350 mt-1" aria-hidden="true">${label}</div><p class="sr-only"></p>`;
            const [, valor, rotulo] = div.children;
            div.querySelector("p.sr-only").textContent = textoParaLeer(rotulo) + ": " + textoParaLeer(valor);
            return div;
        }
        // El texto de un pedazo de la tarjeta como lo diría el lector: sin lo que va con
        // aria-hidden (la ⭐ tiene su «estrellas» aparte) y con el % separado («0 %»).
        function textoParaLeer(el) {
            const copia = el.cloneNode(true);
            copia.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove());
            return copia.textContent.replace(/\s+/g, " ").replace(/(\d)\s*%/g, "$1 %").trim();
        }
        /* El título del resumen desplegable del diagnóstico: la brújula es adorno
           (el lector decía «brújula, Tu nivel…»), así que va aparte y con
           aria-hidden; el «+» de al lado ya lo lleva. */
        function tituloDiagnostico(texto) {
            const h = document.getElementById("diagnostico-title");
            const ico = document.createElement("span");
            ico.setAttribute("aria-hidden", "true");
            ico.textContent = "🧭 ";
            h.replaceChildren(ico, document.createTextNode(texto));
        }

        /* Ejercicios por tema, Visualización, Tipos, Aperturas y Precisión
           posicional: lo que informes_entreno_modulos() cuenta y antes no se
           mostraba en ningún lado (el profesor solo veía los minutos). Una sola
           copia para la vista del alumno y la del profesor. */
        function porcentajeLimpio(e) {
            return e.conComoSalio ? Math.round(100 * e.limpios / e.conComoSalio) : null;
        }
        function tarjetaDeTemas(e) {
            const pct = porcentajeLimpio(e);
            return statCard("🗂️", e.temas, "Ejercicios por tema resueltos" + (pct === null ? "" : ` (${pct} % sin error ni pista)`), true);
        }
        function textoPrecision(e) {
            if (!e.precisionRondas) return "—";
            return (e.precisionUltima === null ? "" : e.precisionUltima + " % en la última") +
                ` · ${e.precisionRondas} ${e.precisionRondas === 1 ? "ronda" : "rondas"}`;
        }
        /* El tema más flojo (js/tema-flojo.js): el motivo que menos sale limpio.
           Sin cinco ejercicios de un mismo motivo con «cómo salió», no hay con qué
           opinar, y la tarjeta lo dice en vez de mostrar un cero. */
        function tarjetaTemaFlojo(e) {
            const f = e.temaFlojo;
            if (!f) return statCard("🔎", "—", "Tema más flojo (hace falta resolver 5 de un mismo tema)", true);
            return statCard("🔎", `${escVis(f.nombre)} · ${f.porcentaje} %`, `Tema más flojo: limpio en ${f.limpios} de ${f.intentos}`, true);
        }
        /* El Tipo de entrenamiento más flojo (js/tipo-flojo.js): el tipo que
           menos sale con tres estrellas. Igual que el tema: sin cinco ejercicios
           de un mismo tipo no hay con qué opinar, y la tarjeta lo dice. */
        /* Con `alumnoId` (la ficha de un alumno, vista por quien puede mandar
           tareas), la tarjeta trae «Mandarle 10 de La balanza»: abre Tareas con
           el alumno marcado y el renglón armado (tareas.html?material=…, ver
           desdeElInforme en js/tareas.js). Sin eso, el profe veía el hueco y
           tenía que ir a Tareas a buscar el mismo tipo en la lista. */
        const EJERCICIOS_DEL_TIPO_FLOJO = 10;
        function tarjetaTipoFlojo(e, alumnoId) {
            const f = e.tipoFlojo;
            if (!f) return statCard("📉", "—", "Habilidad más floja (hace falta resolver 5 de una misma habilidad)", true);
            const card = statCard("📉", `${escVis(f.nombre)} · ${f.porcentaje} %`, `Habilidad más floja: tres estrellas en ${f.limpios} de ${f.intentos}`, true);
            if (alumnoId && puedeMandarTareas()) {
                const a = document.createElement("a");
                a.href = "tareas.html?" + new URLSearchParams({ alumno: alumnoId, material: "tipos", recorte: f.tipo, cantidad: String(EJERCICIOS_DEL_TIPO_FLOJO) });
                a.className = "inline-block mt-2 text-sm font-semibold text-accent-700 dark:text-accent-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 rounded";
                a.dataset.tipoFlojo = f.tipo;
                a.textContent = `Mandarle ${EJERCICIOS_DEL_TIPO_FLOJO} de ${f.nombre} →`;
                card.appendChild(a);
            }
            return card;
        }
        /* Lo mismo que decide tareas.html (puedeAsignar); «Ver como» otra persona
           no manda nada. */
        function puedeMandarTareas() {
            return !!(profile && (profile.role === "profesor" || profile.is_admin) && !profile._persona);
        }
        /* Las casillas que más le cuestan en Coordenadas: la base manda los
           contadores (coord_casillas) y el orden lo pone el mismo módulo de la
           página (js/coordenadas-casillas.js), para no tener la fórmula dos veces. */
        function tarjetaCoordenadas(e) {
            const lista = e.coordCasillas && window.CoordenadasCasillas ? CoordenadasCasillas.masDificiles(e.coordCasillas, 3) : [];
            if (!lista.length) return statCard("📍", "—", "Coordenadas: casillas que le cuestan (todavía ninguna fallada dos veces)", true);
            return statCard("📍", lista.map((x) => x.sq).join(" · "),
                "Coordenadas, las que más le cuestan: " + lista.map((x) => `${x.sq} (falló ${x.fallos} de ${x.fallos + x.aciertos})`).join(", "), true);
        }
        function tarjetasDeModulos(e, alumnoId) {
            return [
                tarjetaTemaFlojo(e),
                statCard("👁️", e.visualizacion, "Ejercicios de Visualización resueltos", true),
                statCard("🧩", `${e.tiposEjercicios} (${e.tiposEstrellas}<span aria-hidden="true">⭐</span><span class="sr-only"> estrellas</span>)`, "Habilidades: ejercicios con estrellas", true),
                tarjetaTipoFlojo(e, alumnoId),
                statCard("📖", `${e.aperturasEmpezadas} (${e.aperturasFirmes} firmes)`, "Líneas de Aperturas estudiadas", true),
                statCard("🎯", textoPrecision(e), "Precisión posicional", true),
                statCard("🏁", e.finales, "Finales contra la máquina logrados", true),
                tarjetaCoordenadas(e),
            ];
        }

        // Le pone nombre a los números que ya vienen contados de la base: ejercicios
        // 4x4 y lecciones de Aprender distintos (una misma actividad repetida cuenta una
        // vez), la mejor marca de Coordenadas, las series de Practicar con sus estrellas,
        // los mates por categoría (en 1, en 2, en 3), las posiciones de Táctica y los
        // ejercicios de Concentración distintos, y los temas de curso estudiados.
        //
        // El diagnóstico vive en dos lugares: training_progress y, por el espejo de
        // progreso de la cuenta (js/progreso-usuario.js), también en training_state con
        // la clave "diagnostico_resultado_v1". Durante un tiempo la base rechazó en
        // silencio las filas con activity = 'diagnostico' (la actividad faltaba en el
        // CHECK de training_progress), así que hay pruebas terminadas que solo existen
        // en esa copia. informes_diagnosticos_alumnos mira los dos lados y se queda con
        // la más reciente: ninguna se pierde y ninguna se cuenta dos veces.
        /* El botón solo aparece donde de verdad hay tarjetas escondidas (el informe
           de un alumno), no en el resumen del grupo, que tiene cuatro. Y vuelve a
           su estado cerrado cada vez: dejarlo abierto de la visita anterior con el
           rótulo al revés es peor que no tenerlo. */
        function mostrarBotonDeNumeros() {
            const extras = document.querySelectorAll("#stat-cards [data-extra]");
            const caja = document.getElementById("stat-cards-mas");
            const btn = document.getElementById("stat-cards-ver");
            caja.classList.toggle("hidden", !extras.length);
            btn.setAttribute("aria-expanded", "false");
            btn.textContent = "Ver todos los números ▾";
        }

        function entrenoDeFila(fila, cursos, diagnostico, modulos) {
            const f = fila || {};
            // Los módulos que no cuenta informes_resumen_alumnos() salen de
            // informes_entreno_modulos() (ver tarjetasDeModulos).
            const m = modulos || {};
            return {
                temas: m.temas || 0,
                conComoSalio: m.con_como_salio || 0,
                limpios: m.limpios || 0,
                visualizacion: m.visualizacion || 0,
                tiposEjercicios: m.tipos_ejercicios || 0,
                tiposEstrellas: m.tipos_estrellas || 0,
                aperturasEmpezadas: m.aperturas_empezadas || 0,
                aperturasFirmes: m.aperturas_firmes || 0,
                precisionRondas: m.precision_rondas || 0,
                precisionUltima: typeof m.precision_ultima === "number" ? m.precision_ultima : null,
                precisionFecha: m.precision_fecha || null,
                temaFlojo: m.temaFlojo || null,
                tipoFlojo: m.tipoFlojo || null,
                finales: m.finales || 0,
                coordCasillas: m.coord_casillas && typeof m.coord_casillas === "object" ? m.coord_casillas : null,
                puzzles: f.puzzles || 0,
                lessons: f.lecciones || 0,
                bestCoord: f.mejor_coord || 0,
                practiceCompleted: f.practicar_series || 0,
                practiceStars: f.practicar_estrellas || 0,
                matesTotal: (f.mate1 || 0) + (f.mate2 || 0) + (f.mate3 || 0),
                mate1: f.mate1 || 0, mate2: f.mate2 || 0, mate3: f.mate3 || 0,
                tacticaTotal: f.tactica || 0,
                concentracionTotal: f.concentracion || 0,
                cursosTemas: f.cursos_temas || 0,
                cursos: (cursos || []).map((c) => ({
                    slug: c.slug, titulo: c.titulo, total: c.total, hechos: c.hechos,
                    ultimo: c.ultimo_titulo ? { titulo: c.ultimo_titulo, fecha: c.ultima_fecha } : null,
                })),
                diagnostico: diagnostico && diagnostico.detalle
                    ? { created_at: diagnostico.fecha, detail: diagnostico.detalle }
                    : null,
            };
        }

        // Las tres consultas que alimentan todo lo anterior. Respetan la RLS igual que
        // antes: un profesor recibe solo sus alumnos y quien administra todos. Un
        // alumno recibe lo que la RLS de profiles le deja ver —que puede incluir a sus
        // compañeros—, así que su vista busca SU renglón por id y nunca toma el primero.
        // Por eso sirven para las dos vistas sin escribir la cuenta dos veces.
        async function cargarResumen() {
            const [alumnos, cursos, diagnosticos, modulos, justificadas, flojos, tiposFlojos, tocaban] = await Promise.all([
                traerTodo(() => sb.rpc("informes_resumen_alumnos")),
                traerTodo(() => sb.rpc("informes_cursos_alumnos")),
                traerTodo(() => sb.rpc("informes_diagnosticos_alumnos")),
                traerTodo(() => sb.rpc("informes_entreno_modulos")),
                // Las clases a las que faltó con una justificación ACEPTADA: las
                // cuenta la base (faltas_justificadas), no se guardan.
                traerTodo(() => sb.rpc("faltas_justificadas")),
                // Si la cuenta del tema más flojo falla, el informe sale igual, sin esa tarjeta.
                window.TemaFlojo ? TemaFlojo.cargar(sb, "").catch(() => ({})) : Promise.resolve({}),
                // Y la del tipo más flojo, igual.
                window.TipoFlojo ? TipoFlojo.cargar(sb).catch(() => ({})) : Promise.resolve({}),
                // Cuántas clases le TOCABAN a cada uno (clases_que_le_tocaban): las
                // de su lista, las que entró y las de antes de que hubiera listas.
                // Sin esto, el «de N» era el total de clases cerradas y las de los
                // otros grupos le contaban como faltas. Si falla, se usa el total.
                traerTodo(() => sb.rpc("clases_que_le_tocaban")).catch(() => []),
            ]);
            const tocabanPorAlumno = {};
            (tocaban || []).forEach((t) => { tocabanPorAlumno[t.student_id] = t.clases || 0; });
            if ((tocaban || []).length) alumnos.forEach((a) => { a.clases_que_tocaban = tocabanPorAlumno[a.id] || 0; });
            const justificadasPorAlumno = {};
            justificadas.forEach((j) => { justificadasPorAlumno[j.student_id] = j.clases_justificadas || 0; });
            alumnos.forEach((a) => { a.clases_justificadas = justificadasPorAlumno[a.id] || 0; });
            const cursosPorAlumno = {}, diagnosticoPorAlumno = {}, modulosPorAlumno = {};
            cursos.forEach((c) => { (cursosPorAlumno[c.student_id] = cursosPorAlumno[c.student_id] || []).push(c); });
            diagnosticos.forEach((d) => { diagnosticoPorAlumno[d.student_id] = d; });
            modulos.forEach((m) => { modulosPorAlumno[m.student_id] = m; });
            Object.keys(flojos).forEach((id) => { modulosPorAlumno[id] = Object.assign({}, modulosPorAlumno[id], { temaFlojo: flojos[id] }); });
            Object.keys(tiposFlojos).forEach((id) => { modulosPorAlumno[id] = Object.assign({}, modulosPorAlumno[id], { tipoFlojo: tiposFlojos[id] }); });
            return { alumnos, cursosPorAlumno, diagnosticoPorAlumno, modulosPorAlumno };
        }

        /* La asistencia de un alumno: «fue a 3 de 5». Una falta justificada (una
           justificación ACEPTADA, ver justificaciones.html) se dice escrita al
           lado y no cuenta en contra: el porcentaje se saca sobre las clases que
           NO justificó. Una sola copia, porque la asistencia sale en cinco
           lugares de esta página y cada uno la contaba a su manera. */
        const justificadasTexto = (n) => n ? " · " + n + (n === 1 ? " falta justificada" : " faltas justificadas") : "";
        // cerradas === null: no se pudo contar las clases. «3/0» o «0 %» se
        // leerían como un dato; un «—» dice que falta.
        function tarjetaAsistencia(a, cerradas) {
            if (cerradas === null) return statCard("🏫", "—", "Asistencia (no se pudo cargar)");
            return statCard("🏫", a.fue + "/" + a.de, "Asistencia (" + a.tasa + "%)" + justificadasTexto(a.just));
        }

        /* El «de N» es el de ESE alumno (clases_que_tocaban) cuando la base lo
           dio: solo las clases que le tocaban, no las de los otros grupos. */
        function asistenciaDe(fila, cerradas) {
            const fue = (fila && fila.clases_asistidas) || 0;
            const just = (fila && fila.clases_justificadas) || 0;
            const de = (fila && typeof fila.clases_que_tocaban === "number") ? Math.max(fila.clases_que_tocaban, fue) : (cerradas || 0);
            const base = Math.max(0, de - just);
            return {
                fue, just, de,
                texto: fue + "/" + de + justificadasTexto(just),
                tasa: base ? Math.round((fue / base) * 100) : 0,
            };
        }

        // Tarjeta "Cursos": una barra por curso con los temas estudiados sobre el total y
        // el último tema marcado. propio=true cuando la mira el propio alumno. Cuando el
        // profesor mira a un alumno puntual (studentId + unlocksPorCurso), suma un control
        // para saltarle el orden de lecciones a ese alumno (ver course_unlocks).
        function renderCursosReport(entreno, propio, nombre, studentId, unlocksPorCurso) {
            const box = document.getElementById("cursos-report"), body = document.getElementById("cursos-report-body");
            body.innerHTML = "";
            document.getElementById("cursos-report-title").textContent = propio ? "Tus cursos" : "Cursos de " + nombre;
            if (!entreno.cursos.length) {
                body.innerHTML = `<p class="text-sm text-brand-450 dark:text-brand-350">${propio ? "Todavía no has marcado ningún tema como estudiado. Tus cursos están en " : (escVis(nombre) + " todavía no ha marcado ningún tema como estudiado. Los cursos están en ")}<a href="cursos/academia/index.html" class="text-accent-700 dark:text-accent-400 hover:underline">Academia › Cursos</a>.</p>`;
            } else {
                entreno.cursos.forEach((c) => {
                    const wrap = document.createElement("div");
                    wrap.appendChild(barRow(c.titulo, c.hechos, c.total || c.hechos));
                    const nota = document.createElement("p");
                    nota.className = "text-xs text-brand-450 dark:text-brand-350 mt-1";
                    const fecha = c.ultimo ? HoraCR.fecha(c.ultimo.fecha, { day: "2-digit", month: "short", year: "numeric" }) : "";
                    nota.textContent = c.total && c.hechos >= c.total ? `🏁 Curso completo (último tema el ${fecha})` : c.ultimo ? `Último tema estudiado: ${c.ultimo.titulo} (${fecha})` : "";
                    if (propio && !(window.CursosOcultos && CursosOcultos.es(c.slug))) {
                        const a = document.createElement("a"); a.href = "cursos/academia/" + c.slug + ".html"; a.className = "ml-2 text-accent-600 dark:text-accent-400 hover:underline"; a.textContent = "Continuar →";
                        nota.appendChild(a);
                    }
                    wrap.appendChild(nota);
                    if (c.total && c.hechos >= c.total) wrap.appendChild(cursoCertificado(propio ? profile.id : studentId, c, propio));
                    if (!propio && studentId && c.total) wrap.appendChild(cursoUnlockControl(studentId, c, unlocksPorCurso));
                    body.appendChild(wrap);
                });
            }
            box.classList.remove("hidden");
        }

        /* El certificado de un curso completo (ver «Los certificados de curso» en
           docs/decisiones/cursos-y-material.md). Si ya lo tiene: «Ver certificado».
           Si no, el profesor (o administración) lo da con «Dar certificado»; el
           alumno ve que falta que su profe lo confirme. Quién puede darlo y que el
           curso esté completo lo decide la base (emitir_certificado), no este botón. */
        function cursoCertificado(alumnoId, c, propio) {
            const caja = document.createElement("div");
            caja.className = "mt-2 flex items-center gap-2 flex-wrap text-xs";
            const msg = document.createElement("span");
            msg.className = "text-brand-500 dark:text-brand-300";
            msg.setAttribute("role", "status");
            const verEnlace = (codigo) => {
                const a = document.createElement("a");
                a.href = "certificado.html?c=" + encodeURIComponent(codigo);
                a.target = "_blank";
                a.rel = "noopener";
                a.className = "inline-flex items-center gap-1 font-semibold text-accent-700 dark:text-accent-400 hover:underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500";
                const ic = document.createElement("span"); ic.setAttribute("aria-hidden", "true"); ic.textContent = "🎓";
                a.append(ic, "Ver certificado", Object.assign(document.createElement("span"), { className: "sr-only", textContent: " (se abre en otra pestaña)" }));
                return a;
            };
            const pintar = (codigo) => {
                caja.replaceChildren();
                if (codigo) {
                    caja.appendChild(verEnlace(codigo));
                    if (!propio && puedeMandarTareas()) {
                        const anular = document.createElement("button");
                        anular.type = "button";
                        anular.className = "text-brand-500 dark:text-brand-300 hover:underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500";
                        anular.textContent = "Anular";
                        anular.addEventListener("click", async () => {
                            if (!(await Avisos.confirmar("Deja de valer y lo dice en el mismo enlace. Después se puede dar uno nuevo.", { titulo: `¿Anular el certificado de «${c.titulo}»?`, aceptar: "Anular el certificado", peligro: true }))) return;
                            const { error } = await sb.rpc("anular_certificado", { p_codigo: codigo });
                            if (error) { msg.textContent = "No se pudo anular: " + error.message; return; }
                            pintar(null);
                            msg.textContent = "Certificado anulado.";
                        });
                        caja.appendChild(anular);
                    }
                } else if (!propio && puedeMandarTareas()) {
                    const dar = document.createElement("button");
                    dar.type = "button";
                    dar.className = "inline-flex items-center gap-1 bg-brand-800 hover:bg-brand-900 dark:bg-brand-700 dark:hover:bg-brand-600 text-white font-semibold px-2.5 py-1 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                    const ic = document.createElement("span"); ic.setAttribute("aria-hidden", "true"); ic.textContent = "🎓";
                    dar.append(ic, "Dar certificado");
                    dar.addEventListener("click", async () => {
                        if (!(await Avisos.confirmar("Lleva el logo de su academia y el de Ajedrez Integral, y un código para que cualquiera compruebe que es auténtico.", { titulo: `¿Darle el certificado de «${c.titulo}»?`, aceptar: "Dar el certificado" }))) return;
                        dar.disabled = true;
                        const { data, error } = await sb.rpc("emitir_certificado", { p_alumno: alumnoId, p_curso: c.slug });
                        if (error || !data) { dar.disabled = false; msg.textContent = "No se pudo dar: " + (error ? error.message : "sin respuesta"); return; }
                        pintar(String(data));
                        msg.textContent = "Certificado dado. El alumno ya lo ve en sus cursos.";
                    });
                    caja.appendChild(dar);
                } else if (propio) {
                    msg.textContent = "🎓 Cuando tu profe lo confirme, aquí sale tu certificado.";
                }
                caja.appendChild(msg);
            };
            caja.textContent = "";
            // El certificado vigente de este curso, si hay (la RLS deja ver los
            // propios, los de sus alumnos y, a administración, todos).
            sb.from("certificados").select("codigo").eq("student_id", alumnoId).eq("curso", c.slug).is("anulado_at", null).limit(1)
                .then(({ data }) => pintar(data && data[0] ? data[0].codigo : null), () => pintar(null));
            return caja;
        }

        // Control "Desbloquear hasta el tema N": le salta a ESTE alumno el orden de
        // lecciones de este curso, sin que tenga que marcar las anteriores como
        // estudiadas (curso-academia.js lee course_unlocks para abrir las lecciones hasta
        // ese número). No toca training_progress: lo que el alumno estudió de verdad
        // sigue siendo lo único que cuenta ahí y en el resto de Informes.
        function cursoUnlockControl(studentId, c, unlocksPorCurso) {
            const wrap = document.createElement("div");
            wrap.className = "mt-2 flex items-center gap-2 flex-wrap";
            const label = document.createElement("label");
            label.className = "text-xs text-brand-500 dark:text-brand-300";
            label.textContent = "Desbloquear hasta el tema:";
            const selectId = "unlock-" + c.slug + "-" + studentId;
            label.htmlFor = selectId;
            const select = document.createElement("select");
            select.id = selectId;
            select.className = "text-xs bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-brand-700 dark:text-brand-200 focus:outline-none focus:ring-2 focus:ring-accent-500";
            const noneOpt = document.createElement("option"); noneOpt.value = "0"; noneOpt.textContent = "Sin desbloqueo manual";
            select.appendChild(noneOpt);
            for (let n = 1; n <= c.total; n++) {
                const opt = document.createElement("option"); opt.value = String(n); opt.textContent = "Tema " + n;
                select.appendChild(opt);
            }
            select.value = String((unlocksPorCurso && unlocksPorCurso[c.slug]) || 0);
            const status = document.createElement("span");
            status.className = "text-xs text-brand-450 dark:text-brand-350";
            status.setAttribute("aria-live", "polite");
            select.addEventListener("change", async () => {
                const n = parseInt(select.value, 10) || 0;
                status.textContent = "Guardando…";
                try {
                    if (n <= 0) {
                        const { error } = await sb.from("course_unlocks").delete().eq("student_id", studentId).eq("curso", c.slug);
                        if (error) throw error;
                        status.textContent = "Desbloqueo manual quitado.";
                    } else {
                        const { error } = await sb.from("course_unlocks").upsert(
                            { student_id: studentId, curso: c.slug, hasta_leccion: n, granted_by: profile.id, updated_at: new Date().toISOString() },
                            { onConflict: "student_id,curso" }
                        );
                        if (error) throw error;
                        status.textContent = "Desbloqueado hasta el tema " + n + ".";
                    }
                } catch (e) {
                    status.textContent = "No se pudo guardar: " + e.message;
                }
            });
            wrap.append(label, select, status);
            return wrap;
        }

        function barRow(name, correct, total) {
            const pct = total ? Math.round((correct / total) * 100) : 0;
            const wrap = document.createElement("div");
            const head = document.createElement("div");
            head.className = "flex items-center justify-between text-sm mb-1";
            head.innerHTML = `<span class="font-medium text-brand-700 dark:text-brand-200">${escVis(name)}</span><span class="text-brand-450 dark:text-brand-350">${correct}/${total} · ${pct}%</span>`;
            const track = document.createElement("div");
            track.className = "h-2 rounded-full bg-brand-100 dark:bg-brand-800 overflow-hidden";
            const fill = document.createElement("div");
            fill.className = "h-full bg-accent-500 rounded-full";
            fill.style.width = pct + "%";
            track.appendChild(fill);
            wrap.append(head, track);
            return wrap;
        }

        async function loadStudentReport() {
            // Las mismas tres consultas que usa el profesor: la RLS hace que a un alumno
            // le devuelvan únicamente su propio renglón.
            const { alumnos, cursosPorAlumno, diagnosticoPorAlumno, modulosPorAlumno } = await cargarResumen();
            const fila = alumnos.find((a) => a.id === profile.id) || {};
            pintarPersonaDelInforme(profile);
            const entreno = entrenoDeFila(fila, cursosPorAlumno[profile.id], diagnosticoPorAlumno[profile.id], modulosPorAlumno[profile.id]);

            const respondidas = fila.respuestas || 0;
            const correct = fila.correctas || 0;
            const calificadas = fila.calificadas || 0;
            const accuracy = calificadas ? Math.round((correct / calificadas) * 100) : 0;

            const { data: totales, error: errTotales } = await sb.rpc("informes_totales").maybeSingle();
            const closedCount = errTotales ? null : ((totales && totales.clases_cerradas) || 0);
            const asistencia = asistenciaDe(fila, closedCount);
            const totalMinutes = fila.minutos_clase || 0;
            const exerciseMinutesStudent = fila.minutos_ejercicios || 0;

            // El historial enseña las últimas quince respuestas: se piden quince.
            const { data: answers, error: errRespuestas } = await sb.from("question_answers")
                .select("created_at, is_correct").eq("student_id", profile.id)
                .order("created_at", { ascending: false }).limit(15);
            const list = answers || [];
            // La política de la tabla solo devuelve el plan cuando el profesor lo compartió.
            const { data: planCompartido } = await sb.from("training_plans").select("*").eq("student_id", profile.id).maybeSingle();

            const cards = document.getElementById("stat-cards");
            cards.append(
                statCard("🎯", accuracy + "%", "Precisión"),
                tarjetaAsistencia(asistencia, closedCount),
                statCard("⏱️", fmtDuration(totalMinutes + exerciseMinutesStudent), "Tiempo total en la plataforma"),
                statCard("🧩", entreno.puzzles, "Ejercicios 4×4 resueltos"),
                statCard("🎓", entreno.lessons, "Lecciones de Aprender completadas"),
                statCard("♚", entreno.matesTotal, `Mates resueltos (${entreno.mate1}·${entreno.mate2}·${entreno.mate3} en 1/2/3)`),
                statCard("⚔️", entreno.tacticaTotal, "Posiciones de Táctica resueltas"),
                tarjetaDeTemas(entreno),
                statCard("🏛️", entreno.cursosTemas, "Temas de cursos estudiados"),
                statCard("🚩", respondidas, "Asignaciones respondidas", true),
                statCard("✅", correct, "Correctas", true),
                statCard("⏳", Math.max(respondidas - calificadas, 0), "Pendientes de revisar", true),
                statCard("⏱️", fmtDuration(totalMinutes), "Tiempo en clase", true),
                statCard("⏱️", fmtDuration(exerciseMinutesStudent), "Tiempo en ejercicios", true),
                statCard("⚡", entreno.bestCoord, "Mejor puntuación en Coordenadas", true),
                statCard("🏆", `${entreno.practiceCompleted} (${entreno.practiceStars}<span aria-hidden="true">⭐</span><span class="sr-only"> estrellas</span>)`, "Series de Practicar completadas", true),
                statCard("🧠", entreno.concentracionTotal, "Ejercicios de Concentración resueltos", true),
                ...tarjetasDeModulos(entreno)
            );
            mostrarBotonDeNumeros();

            renderCursosReport(entreno, true);
            renderTiempo(profile.id, true, "");
            renderParticipacion(profile.id, true, "");
            renderEvolucion(profile.id, true, "");
            renderAntesYAhora(profile.id, true, "");
            renderDeberes(profile.id, true);
            renderPremios(profile.id, true);
            renderNotasDelAlumno(profile.id);
            renderPracticaClase(profile.id, true);
            renderDiagnosticoAlumno(entreno, planCompartido);

            const historyEl = document.getElementById("student-history");
            if (errRespuestas) {
                historyEl.innerHTML = '<li class="text-red-600 dark:text-red-400">No se pudieron cargar tus asignaciones. Recarga la página.</li>';
            } else if (!list.length) {
                historyEl.innerHTML = '<li class="text-brand-450 dark:text-brand-350">Todavía no has respondido ninguna asignación.</li>';
            } else {
                list.slice(0, 15).forEach((a) => {
                    const li = document.createElement("li");
                    li.className = "flex items-center justify-between border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2";
                    const date = HoraCR.fecha(a.created_at, { day: "2-digit", month: "short", year: "numeric" });
                    let badge = "Pendiente";
                    if (a.is_correct === true) badge = "<span aria-hidden=\"true\">✅ </span>Correcta";
                    else if (a.is_correct === false) badge = "<span aria-hidden=\"true\">❌ </span>Incorrecta";
                    li.innerHTML = `<span class="text-brand-500 dark:text-brand-300">${date}</span><span class="font-medium text-brand-700 dark:text-brand-200">${badge}</span>`;
                    historyEl.appendChild(li);
                });
            }
            document.getElementById("student-report").classList.remove("hidden");
        }

        // Todo lo que ve el profesor sale de esta única carga (ver fetchTeacherData):
        // los dos filtros de arriba (alumno puntual, tema/actividad puntual) solo cambian
        // qué parte de estos mismos datos ya cargados se muestra, sin volver a consultar
        // Supabase cada vez que el profesor cambia de selección.
        let teacherData = null;

        async function fetchTeacherData() {
            const [{ alumnos, cursosPorAlumno, diagnosticoPorAlumno, modulosPorAlumno }, totalesRes, planes, visitantes, arbitrajes, subgruposRes, inactivosRes, misAlumnosRes] = await Promise.all([
                cargarResumen(),
                sb.rpc("informes_totales").maybeSingle(),
                traerTodo(() => sb.from("training_plans").select("*").order("student_id")),
                /* Lo que se hace FUERA de la plataforma —el diagnóstico público y
                   el examen de arbitraje de nivel-de-arbitraje.html— es de
                   administración y de nadie más: son visitantes del sitio, no
                   alumnos de nadie, y lo que dejan (nombre y correo) son
                   contactos para invitar a Academia. A un profesor ni se le pinta
                   ni se le baja: la RLS se lo devolvería igual, así que el filtro
                   tiene que estar acá. Son dos páginas de mil filas que además no
                   iba a mirar. */
                /* Con una excepción: quien supervisa tiene su propio enlace del
                   diagnóstico (?s=…), y lo que llega por él es suyo. La base
                   solo le devuelve esos (diagnosticos_publicos_select); el
                   .eq es para que quien administra, mirando «como supervisor»,
                   vea lo de su propio enlace y no la bandeja entera. */
                profile.is_admin ? traerTodo(() => sb.from("diagnosticos_publicos").select("*").order("created_at", { ascending: false }))
                    : profile.es_supervisor ? traerTodo(() => sb.from("diagnosticos_publicos").select("*").eq("supervisor_id", profile.id).order("created_at", { ascending: false }))
                    : [],
                profile.is_admin ? traerTodo(() => sb.from("arbitrajes_publicos")
                    .select("id, created_at, nombre, email, porcentaje, nivel, revisado, revisado_at, detalle")
                    .order("created_at", { ascending: false })) : [],
                // Los subgrupos de quien mira: sus propias listas de alumnos.
                // Si fallan, el filtro se queda con los grupos de siempre en
                // vez de tumbar el informe entero — son un extra, no el dato.
                sb.rpc("mis_subgrupos"),
                // Misma definición de "entrenar" que panel_profesor() en clases.html
                // (Tu semana): una fila en training_progress en los últimos 4 días.
                sb.rpc("informes_inactivos", { p_dias: 4 }),
                /* A quién le puede escribir el plan: la política de
                   training_plans pide is_admin o soy_profesor_de(). Quien
                   supervisa y además da clase ve en el informe a alumnos que
                   solo supervisa, y uno solo de ellos en el lote hacía que la
                   base rechazara el lote ENTERO («0 de 28»). Quien administra
                   los puede todos; «Ver como» no escribe nada. */
                profile.is_admin || profile._persona ? null
                    : sb.rpc("alumnos_del_profesor_con_nombre", { p_profesor: session.user.id }),
            ]);
            if (totalesRes.error) throw totalesRes.error;
            const totales = totalesRes.data || { clases_cerradas: 0, preguntas: 0, partidas: 0 };
            /* Quien supervisa ve por RLS también a los "compañeros" que le
               deja profiles (sin ni un dato de actividad): el informe se queda
               con sus estudiantes a cargo y nada más, que es lo que viene a
               mirar. La lista la da mis_supervisados(), no la página. */
            let alumnosDelInforme = alumnos, inactivosDelInforme = inactivosRes?.data || [];
            /* Mirando como uno de sus profesores («Ver como», js/modo-vista.js):
               los alumnos de ESE profesor que quien mira puede leer. La lista
               la corta la base (alumnos_de_para_ver_como), que antes pregunta
               si lo supervisa. */
            if (profile._persona) {
                const { data: ids, error: errP } = await sb.rpc("alumnos_de_para_ver_como", { p_profesor: profile._persona.id });
                if (errP) throw errP;
                const suyos = new Set((ids || []).map((x) => (typeof x === "string" ? x : x.alumnos_de_para_ver_como)));
                alumnosDelInforme = alumnos.filter((a) => suyos.has(a.id));
                inactivosDelInforme = inactivosDelInforme.filter((a) => suyos.has(a.id));
            } else if (profile.es_supervisor && !profile.is_admin) {
                const { data: ids, error: errSup } = await sb.rpc("mis_supervisados");
                if (errSup) throw errSup;
                const aCargo = new Set((ids || []).map((x) => (typeof x === "string" ? x : x.mis_supervisados)));
                alumnosDelInforme = alumnos.filter((a) => aCargo.has(a.id));
                inactivosDelInforme = inactivosDelInforme.filter((a) => aCargo.has(a.id));
            }
            /* El enlace propio del diagnóstico (quien supervisa) y, para quien
               administra, de quién era el enlace por el que llegó cada uno.
               Si algo falla, el panel sale igual sin eso: es un extra. */
            let enlaceDiagnostico = null, nombresSupervisores = {};
            if (profile.es_supervisor) {
                const { data: cod, error: errCod } = await sb.rpc("mi_enlace_diagnostico");
                if (!errCod && typeof cod === "string") enlaceDiagnostico = cod;
            }
            const conEnlace = [...new Set((visitantes || []).map((v) => v.supervisor_id).filter(Boolean))];
            if (profile.is_admin && conEnlace.length) {
                const { data: sups } = await sb.from("profiles").select("id, full_name").in("id", conEnlace);
                (sups || []).forEach((p) => { nombresSupervisores[p.id] = p.full_name || "un supervisor"; });
            }
            // null = todos (quien administra); un Set vacío = ninguno.
            let planEscribible = null;
            if (profile._persona) planEscribible = new Set();
            else if (misAlumnosRes) {
                if (misAlumnosRes.error) throw misAlumnosRes.error;
                planEscribible = new Set((misAlumnosRes.data || []).map((a) => a.id));
            }
            const plansByStudent = {}, resumenPorAlumno = {};
            planes.forEach((pl) => { plansByStudent[pl.student_id] = pl; });
            alumnosDelInforme.forEach((a) => { resumenPorAlumno[a.id] = a; });
            teacherData = {
                totales, closedSessions: totales.clases_cerradas,
                students: alumnosDelInforme, resumenPorAlumno, cursosPorAlumno, diagnosticoPorAlumno, modulosPorAlumno,
                plansByStudent, planEscribible, visitantes, arbitrajes, enlaceDiagnostico, nombresSupervisores,
                subgrupos: subgruposRes?.data || [],
                inactivos: inactivosDelInforme,
            };
        }

        // El progreso de un alumno, armado con los renglones que ya trajo la base.
        function entrenoDeAlumno(id) {
            return entrenoDeFila(teacherData.resumenPorAlumno[id],
                                 teacherData.cursosPorAlumno[id],
                                 teacherData.diagnosticoPorAlumno[id],
                                 teacherData.modulosPorAlumno[id]);
        }

        function populateStudentFilter() {
            const select = document.getElementById("student-filter");
            teacherData.students
                .slice()
                .sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email, "es"))
                .forEach((s) => {
                    const opt = document.createElement("option");
                    opt.value = s.id;
                    opt.textContent = s.full_name || s.email;
                    select.appendChild(opt);
                });
        }

        // Grupo es un campo de texto libre (equipo/subgrupo, puramente organizativo —
        // ver profiles.grupo): las opciones salen de los valores que de verdad usan
        // los alumnos de este profesor, no de una lista fija.
        function populateGroupFilter() {
            const select = document.getElementById("group-filter");
            const grupos = Array.from(new Set(teacherData.students.map((s) => s.grupo).filter(Boolean))).sort((a, b) => a.localeCompare(b, "es"));
            grupos.forEach((g) => {
                const opt = document.createElement("option");
                opt.value = g;
                opt.textContent = g;
                select.appendChild(opt);
            });

            /* Los subgrupos propios van en el MISMO selector, con su <optgroup>:
               a la hora de mirar el informe, "los del martes" se elige igual que
               "7° B" — lo que cambia es quién lo armó, y eso se lee en el rótulo
               del grupo. Es la misma decisión que los planes compartidos en la
               clase en vivo. El valor lleva el prefijo `sub:` porque un grupo es
               un texto libre y podría llamarse igual que un subgrupo. */
            const subgrupos = (teacherData.subgrupos || []).filter((s) => s.cuantos > 0);
            if (!subgrupos.length) return;
            const caja = document.createElement("optgroup");
            caja.label = "Mis subgrupos";
            subgrupos.forEach((s) => {
                const opt = document.createElement("option");
                opt.value = "sub:" + s.id;
                opt.textContent = s.nombre + " (" + s.cuantos + ")";
                caja.appendChild(opt);
            });
            select.appendChild(caja);
        }

        // Alumnos que corresponden al grupo elegido en el filtro (o todos, sin filtro).
        // Afecta a la vista agregada y a la de un tema puntual — no a la de un
        // alumno puntual, que ya identifica a uno solo sin importar su grupo.
        function filteredStudents() {
            const grupo = document.getElementById("group-filter").value;
            if (!grupo) return teacherData.students;
            if (grupo.startsWith("sub:")) {
                const sub = (teacherData.subgrupos || []).find((s) => "sub:" + s.id === grupo);
                // Un subgrupo que ya no existe (se borró en otra pestaña) no
                // puede dejar el informe mostrando a todo el mundo como si no
                // hubiera filtro: sin él, la lista va vacía y se ve.
                const dentro = new Set(sub ? sub.alumnos : []);
                return teacherData.students.filter((s) => dentro.has(s.id));
            }
            return teacherData.students.filter((s) => s.grupo === grupo);
        }

        /* ---------------- El índice de la clase ----------------

           Una fila por alumno con lo que contesta "¿a quién hay que mirar?", y
           el resto a un toque. Antes esta misma gente salía TRES veces seguidas
           —precisión, asistencia y entrenamiento— sin buscador ni corte: con
           cien alumnos eran trescientas filas de corrido, y encontrar a uno era
           abrir un <select> de cien nombres. Nada de esto daba ningún error: la
           página se veía perfecta y el profesor simplemente no usaba Informes.

           El corte no es cosmético. `alumnos-tbody` se pinta de tres en tres
           —lo que se ve de un vistazo sin bajar la pantalla—; las tablas completas de abajo siguen pintándose enteras
           porque viven dentro de un <details> cerrado, así que no cuestan
           pantalla — y son las que sirven para comparar columna a columna, que
           es lo único que un índice de una fila por alumno no puede dar. */
        const PASO_ALUMNOS = 3;
        const panelAlumnos = { busqueda: "", orden: "nombre", mostrados: PASO_ALUMNOS };

        // Buscar "ramirez" tiene que encontrar a "Ramírez": nadie escribe las
        // tildes en un buscador. Misma regla que la lista de cuentas de admin.html.
        function sinTildes(t) {
            return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        }

        // Quién lleva 4 días o más sin entrenar, por id. Sale de informes_inactivos(),
        // la misma lista que cuenta panel_profesor() en "Tu semana" de clases.html:
        // un segundo criterio escrito acá podría decir otra cosa del mismo alumno.
        function inactivosPorId() {
            const mapa = new Map();
            (teacherData.inactivos || []).forEach((i) => mapa.set(i.id, i));
            return mapa;
        }

        function diasSin(iso) {
            if (!iso) return null;
            return Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 86400000));
        }

        // El nivel que ya calculó el diagnóstico, para no volver a resumirlo en cada
        // fila. Null cuando ese alumno todavía no lo hizo.
        function nivelDeAlumno(s) {
            const diag = teacherData.diagnosticoPorAlumno[s.id];
            if (!diag || !diag.detalle) return null;
            try { return PE.resumir(conEloActual(diag.detalle, s)); } catch (e) { return null; }
        }

        /* Los alumnos que le tocan a ESTE panel: los del grupo o subgrupo elegido
           arriba, más lo que se haya escrito en el buscador. Lo usan el índice Y
           las tres tablas completas de abajo: buscar "Ana" y que las tablas
           siguieran enseñando a los cien sería exactamente la clase de sorpresa
           que este cambio viene a quitar. */
        function alumnosDelPanel() {
            const q = sinTildes(panelAlumnos.busqueda).trim();
            const base = filteredStudents();
            if (!q) return base;
            return base.filter((s) => sinTildes((s.full_name || "") + " " + (s.email || "") + " " + (s.grupo || "")).includes(q));
        }

        function alumnosOrdenados() {
            const lista = alumnosDelPanel().slice();
            const inact = inactivosPorId();
            const nombre = (s) => s.full_name || s.email || "";
            const pct = (s) => (s.respuestas ? s.correctas / s.respuestas : -1);
            const porNombre = (a, b) => nombre(a).localeCompare(nombre(b), "es");
            if (panelAlumnos.orden === "inactivos") {
                // Primero quien lleva más tiempo sin entrenar; "nunca entrenó" va
                // antes que "hace 40 días", que es el orden en que hay que llamarlos.
                const peso = (s) => {
                    const i = inact.get(s.id);
                    if (!i) return Infinity;
                    return i.ultima_actividad ? new Date(i.ultima_actividad).getTime() : -Infinity;
                };
                return lista.sort((a, b) => peso(a) - peso(b) || porNombre(a, b));
            }
            if (panelAlumnos.orden === "tiempo") {
                const min = (s) => (s.minutos_clase || 0) + (s.minutos_ejercicios || 0);
                return lista.sort((a, b) => min(b) - min(a) || porNombre(a, b));
            }
            if (panelAlumnos.orden === "precision") return lista.sort((a, b) => pct(b) - pct(a) || porNombre(a, b));
            // Por el porcentaje, que ya no cuenta las faltas justificadas.
            if (panelAlumnos.orden === "asistencia") return lista.sort((a, b) => asistenciaDe(a, teacherData.closedSessions).tasa - asistenciaDe(b, teacherData.closedSessions).tasa || porNombre(a, b));
            return lista.sort(porNombre);
        }

        function abrirInformeDe(studentId) {
            document.getElementById("student-filter").value = studentId;
            applyTeacherFilters();
            window.scrollTo({ top: 0, behavior: "smooth" });
        }

        function renderIndiceAlumnos() {
            const cuerpo = document.getElementById("alumnos-tbody");
            const lista = alumnosOrdenados();
            const inact = inactivosPorId();
            cuerpo.innerHTML = "";
            if (!lista.length) {
                cuerpo.innerHTML = `<tr><td colspan="6" class="py-4 text-brand-450 dark:text-brand-350">${panelAlumnos.busqueda.trim() ? "Ningún alumno con ese nombre." : "Todavía no hay alumnos registrados."}</td></tr>`;
                document.getElementById("alumnos-cuenta").textContent = "";
                document.getElementById("alumnos-mas").classList.add("hidden");
                return;
            }
            lista.slice(0, panelAlumnos.mostrados).forEach((s) => {
                const nombre = s.full_name || s.email;
                const resumen = nivelDeAlumno(s);
                const i = inact.get(s.id);
                const dias = i ? diasSin(i.ultima_actividad) : null;
                const tr = document.createElement("tr");
                tr.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0 hover:bg-brand-50 dark:hover:bg-brand-800/40 transition-colors cursor-pointer";
                const pct = s.respuestas ? Math.round((s.correctas / s.respuestas) * 100) : null;
                tr.innerHTML = `
                    <td class="py-2 pr-4">
                        <span class="flex items-center gap-2"><span data-foto-fila="${escVis(s.id)}"></span><button type="button" data-abrir="${escVis(s.id)}" class="font-medium text-brand-700 dark:text-brand-200 hover:text-accent-600 dark:hover:text-accent-400 transition-colors text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded">${escVis(nombre)}</button></span>
                        ${s.grupo ? `<span class="block text-xs text-brand-450 dark:text-brand-350">${escVis(s.grupo)}</span>` : ""}
                    </td>
                    <td class="py-2 pr-4 text-brand-500 dark:text-brand-300">${escVis(asistenciaDe(s, teacherData.closedSessions).texto)}</td>
                    <td class="py-2 pr-4 text-brand-500 dark:text-brand-300">${fmtDuration((s.minutos_clase || 0) + (s.minutos_ejercicios || 0))}</td>
                    <td class="py-2 pr-4 text-brand-500 dark:text-brand-300">${pct === null ? "—" : `${s.correctas}/${s.respuestas} · ${pct}%`}</td>
                    <td class="py-2 pr-4 text-brand-500 dark:text-brand-300">${resumen ? escVis(resumen.nivel.etiqueta) : "<span class=\"text-brand-450 dark:text-brand-350\">Sin diagnóstico</span>"}</td>
                    <td class="py-2 ${i ? "text-red-600 dark:text-red-400" : "text-brand-500 dark:text-brand-300"}">${i ? (dias ? `<span aria-hidden="true">⚠️ </span>Hace ${dias} ${dias === 1 ? "día" : "días"}` : "<span aria-hidden=\"true\">⚠️ </span>Nunca entrenó") : "<span aria-hidden=\"true\">✅ </span>Esta semana"}</td>`;
                tr.querySelector("[data-abrir]").addEventListener("click", (ev) => { ev.stopPropagation(); abrirInformeDe(s.id); });
                // Su foto de perfil, o su inicial (js/foto-perfil.js).
                if (window.FotoPerfil) tr.querySelector("[data-foto-fila]").replaceWith(FotoPerfil.avatar(s.id, nombre, "w-8 h-8 text-sm"));
                else tr.querySelector("[data-foto-fila]").remove();
                // La fila entera lleva al informe; el botón de arriba es lo que
                // la hace alcanzable con el teclado, así que no hay dos paradas
                // de tabulador para el mismo destino.
                tr.addEventListener("click", () => abrirInformeDe(s.id));
                cuerpo.appendChild(tr);
            });
            const vistos = Math.min(panelAlumnos.mostrados, lista.length);
            document.getElementById("alumnos-cuenta").textContent = vistos < lista.length
                ? `Mostrando ${vistos} de ${lista.length}`
                : `${lista.length} ${lista.length === 1 ? "alumno" : "alumnos"}`;
            const mas = document.getElementById("alumnos-mas");
            mas.classList.toggle("hidden", vistos >= lista.length);
            mas.textContent = `Ver más alumnos (faltan ${lista.length - vistos})`;
        }

        /* ---------------- Lo que pide atención ----------------

           Quién lleva 4 días o más sin entrenar, a quién le falta el
           diagnóstico y cuántos planes están sin compartir. No tiene una franja
           propia: va escrito DENTRO de la pregunta de siempre que lo contesta
           («¿Quién no está entrenando? · 3 sin entrenar»). Antes eran dos filas
           de botones que llevaban al mismo tema, y dos puertas al mismo lugar
           hacen pensar que son dos cosas (ver «Lo que pide atención va en su
           pregunta» en docs/decisiones/informes.md). Se cuenta sobre el grupo
           elegido, igual que la lista que abre. */
        function pendientesPorTema() {
            const dentro = new Set(filteredStudents().map((s) => s.id));
            const inactivos = (teacherData.inactivos || []).filter((i) => dentro.has(i.id)).length;
            const { conDiagnostico, pendientes } = diagnosticosDeClase();
            // Un plan sin compartir no lo ve ni el alumno ni su casa, o sea que
            // cuenta como que no existe: es lo mismo que dice "Tu semana".
            const faltanPlan = planesQueFaltan(conDiagnostico).total;
            const diag = [];
            if (pendientes.length) diag.push(`${pendientes.length} sin diagnóstico`);
            if (faltanPlan) diag.push(`${faltanPlan} ${faltanPlan === 1 ? "plan sin compartir" : "planes sin compartir"}`);
            return {
                inactivos: inactivos ? `${inactivos} sin entrenar` : "",
                diagnostico: diag.join(" · "),
            };
        }

        function pintarPendientesDePreguntas() {
            const pend = pendientesPorTema();
            let cuantas = 0;
            document.querySelectorAll("#preguntas-rapidas button").forEach((b) => {
                const texto = pend[b.dataset.tema] || "";
                const span = b.querySelector("[data-pendiente]");
                span.textContent = texto ? ` · ⚠️ ${texto}` : "";
                // El borde marca cuál pide atención, pero no va solo: el número
                // está escrito en el botón.
                b.classList.toggle("border-accent-500", !!texto);
                b.classList.toggle("border-brand-200", !texto);
                b.classList.toggle("dark:border-brand-700", !texto);
                if (texto) cuantas++;
            });
            document.getElementById("preguntas-rapidas-titulo").textContent = cuantas
                ? "Preguntas de siempre · lo marcado con ⚠️ pide atención"
                : "Preguntas de siempre";
        }

        /* Lo de fuera de la plataforma se QUITA, no se esconde: un <details>
           escondido con una clase sigue recibiendo el foco del teclado, y un
           panel al que se llega tabulando pero no se ve es peor que no tenerlo.
           Misma decisión que `soloParaAdministracion()` en el panel de la
           Academia. Las dos opciones del filtro se van con ellos, o quedaría un
           tema que enseña un panel que ya no está. */
        function veVisitantes() {
            return !!(profile && (profile.is_admin || profile.es_supervisor));
        }

        function quitarLoDeFueraSiNoEsAdmin() {
            if (profile && profile.is_admin) return;
            /* Quien supervisa se queda con los diagnósticos de visitantes: los
               que llegan por SU enlace. El arbitraje sigue siendo de
               administración. */
            if (veVisitantes()) {
                const caja = document.getElementById("arbitrajes-publicos")?.closest("details");
                if (caja) caja.remove();
                document.querySelector('#temas-publico option[value="arbitraje"]')?.remove();
                return;
            }
            ["arbitrajes-publicos", "diagnosticos-visitantes"].forEach((id) => {
                const panel = document.getElementById(id);
                const caja = panel && panel.closest("details");
                if (caja) caja.remove();
            });
            // Con su bloque entero: un <optgroup> vacío se pinta igual, como un
            // rótulo que no lleva a nada.
            const publico = document.getElementById("temas-publico");
            if (publico) publico.remove();
        }

        /* De quién es el informe que se está mirando: su foto (o su inicial)
           y su nombre, arriba de los números. Sin persona, se esconde. */
        function pintarPersonaDelInforme(persona) {
            const caja = document.getElementById("informe-persona");
            if (!caja) return;
            caja.hidden = !persona;
            if (!persona) return;
            const nombre = persona.full_name || persona.email || "";
            document.getElementById("informe-persona-nombre").textContent = nombre;   // lo escribió una persona
            document.getElementById("informe-persona-grupo").textContent = persona.grupo ? "Grupo " + persona.grupo : "";
            const foto = document.getElementById("informe-persona-foto");
            if (window.FotoPerfil) FotoPerfil.poner(foto, persona.id, nombre);
            else foto.dataset.inicial = nombre.trim().charAt(0).toUpperCase();
            pintarNivel(persona.id);
            pintarRatingTactico(persona.id);
            pintarEloDeJuego(persona.id);
        }

        /* Su Elo interno, uno por modalidad (elo_juego, con la RLS de quien
           mira): el que mueven sus partidas contra otras personas. Ver «El Elo
           interno, uno por modalidad» en docs/decisiones/juegos-y-torneos.md. */
        let eloPedido = null;
        async function pintarEloDeJuego(alumnoId) {
            const el = document.getElementById("informe-persona-elo");
            if (!el || !window.EloJuego) return;
            el.hidden = true;
            eloPedido = alumnoId;
            const filas = await EloJuego.leer(sb, alumnoId);
            if (eloPedido !== alumnoId) return;
            const texto = EloJuego.resumen(filas, (id) => {
                const v = typeof VARIANTS !== "undefined" && VARIANTS.find((x) => x.id === id);
                return v ? v.label : id;
            });
            if (!texto) return;
            el.textContent = "Elo de partidas: " + texto;
            el.hidden = false;
        }

        /* Su nivel en la academia: lo ve todo el que llega a su informe (la RLS
           decide); se lo cambia quien da clase o administra, nunca mirando como
           otra persona (lo pondría a su nombre), ni el propio alumno. Ver «Los
           niveles de la academia» en docs/decisiones/paneles.md. */
        let nivelPedido = null;
        function pintarNivel(alumnoId) {
            const caja = document.getElementById("informe-persona-nivel");
            if (!caja || !window.Niveles) return;
            nivelPedido = alumnoId;
            const esOtro = alumnoId !== (profile && profile.id);
            Niveles.montarFicha({
                caja, alumnoId,
                puedeCambiar: esOtro && (profile.role === "profesor" || profile.is_admin) && !profile._persona,
                vigente: () => nivelPedido === alumnoId,
            }).catch(() => { caja.hidden = true; });
        }

        /* Su rating táctico: el mismo número que ve el alumno en Ejercicios por
           tema (public.rating_tactico, con la RLS de quien mira). Si mientras
           contesta se cambió de alumno, no se pinta. Ver «El rating táctico» en
           docs/decisiones/entrenamiento.md. */
        let ratingPedido = null;
        async function pintarRatingTactico(alumnoId) {
            const el = document.getElementById("informe-persona-rating");
            if (!el || !window.RatingTactico) return;
            el.hidden = true;
            ratingPedido = alumnoId;
            const r = await RatingTactico.leer(sb, alumnoId);
            if (ratingPedido !== alumnoId) return;
            if (!r || !r.ejercicios) return;
            const hoy = RatingTactico.conSigno(r.cambio_hoy);
            el.textContent = "Rating táctico: " + r.rating + (hoy ? " (" + hoy + " hoy)" : "")
                + " · " + r.ejercicios + (r.ejercicios === 1 ? " ejercicio" : " ejercicios") + " · su mejor: " + r.mejor;
            el.hidden = false;
        }

        /* «Con este alumno»: lo que un profe hace con UN alumno vivía en cinco
           páginas, y desde el informe había que volver al panel y buscarlo otra
           vez. Cada atajo abre su página con el alumno ya elegido (la misma
           `?alumno=` que ya leen Tareas, Exámenes, el cuaderno y la libreta).
           Ponerle una tarea o un examen es dar clase: solo a quien da clase
           (como el plan, `profile.role === "profesor"`) y nunca mirando como
           otra persona, que lo mandaría a su nombre. Lo que es mirar (el
           cuaderno, la libreta, la bitácora) sí lo ve todo el que llega acá.
           Ver «La ficha del alumno: lo que se hace con él, a un clic» en
           docs/decisiones/informes.md. */
        function pintarAccionesDelAlumno(studentId) {
            const caja = document.getElementById("informe-acciones");
            const lista = document.getElementById("informe-acciones-lista");
            if (!caja || !lista) return;
            lista.replaceChildren();
            lista.dataset.alumno = studentId || "";
            caja.hidden = !studentId;
            if (!studentId) return;
            const id = encodeURIComponent(studentId);
            const daClase = profile.role === "profesor" && !profile._persona;
            /* Ver su panel como lo ve él (clases.html?ver_como=): quien da
               clase, sus alumnos; quien administra, cualquiera. El panel
               vuelve a preguntar si está en su lista. Ver «El profe ve el
               panel de su alumno» en docs/decisiones/permisos-y-roles.md. */
            const veSuPanel = (profile.role === "profesor" || profile.is_admin) && !profile._persona;
            const acciones = [
                veSuPanel && { emoji: "👁", texto: "Ver su panel", href: "clases.html?ver_como=" + id },
                daClase && { emoji: "📋", texto: "Ponerle una tarea", href: "tareas.html?alumno=" + id },
                daClase && { emoji: "📝", texto: "Ponerle un examen", href: "examenes.html?alumno=" + id },
                { emoji: "✍️", texto: "Su bitácora", seccion: "notas-report" },
                { emoji: "📧", texto: "Informes a la casa", seccion: "encargados-report" },
                { emoji: "📓", texto: "Su cuaderno", href: "cuaderno.html?alumno=" + id },
                { emoji: "🏆", texto: "Su libreta de torneos", href: "libreta-torneos.html?alumno=" + id },
                { emoji: "♟️", texto: "Sus partidas", href: "mis-partidas.html?alumno=" + id },
            ].filter(Boolean);
            const pintarAccion = (a) => {
                const li = document.createElement("li");
                const el = document.createElement("a");
                el.className = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-brand-200 dark:border-brand-700 bg-white dark:bg-brand-900 text-sm font-medium text-brand-700 dark:text-brand-100 hover:border-accent-400 hover:text-accent-700 dark:hover:text-accent-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                el.href = a.href || "#" + a.seccion;
                if (a.seccion) {
                    /* Lleva a la sección de esta misma página; la de la casa
                       va plegada (un <details>), así que se abre al llegar. */
                    el.addEventListener("click", (ev) => {
                        const destino = document.getElementById(a.seccion);
                        if (!destino) return;
                        ev.preventDefault();
                        if (destino.tagName === "DETAILS") destino.open = true;
                        destino.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
                        const foco = destino.querySelector("summary, h2, h3");
                        if (foco) {
                            if (!foco.matches("summary")) foco.setAttribute("tabindex", "-1");
                            foco.focus({ preventScroll: true });
                        }
                    });
                }
                const ic = document.createElement("span");
                ic.setAttribute("aria-hidden", "true");
                ic.textContent = a.emoji;
                el.append(ic, document.createTextNode(a.texto));
                li.appendChild(el);
                lista.appendChild(li);
            };
            acciones.forEach(pintarAccion);
            /* «Sus estudios»: solo si el alumno marcó alguno «Que lo vea mi
               profe» (lo que no compartió, la RLS no lo da). Se cuenta sin
               bajar los PGN; si ya eligieron a otro alumno, no se pinta. */
            sb.from("estudios").select("id", { count: "exact", head: true })
                .eq("alumno_id", studentId).eq("compartido", true)
                .then(({ count, error }) => {
                    if (error || !count || lista.dataset.alumno !== studentId) return;
                    pintarAccion({ emoji: "🔬", texto: "Sus estudios", href: "entreno/mis-estudios.html?alumno=" + id });
                });
        }

        function hideAllReportPanels() {
            pintarPersonaDelInforme(null);
            pintarAccionesDelAlumno(null);
            document.getElementById("stat-cards").innerHTML = "";
            document.getElementById("stat-cards").classList.add("hidden");
            document.getElementById("stat-cards-mas").classList.add("hidden");
            document.getElementById("student-report").classList.add("hidden");
            document.getElementById("cursos-report").classList.add("hidden");
            document.getElementById("diagnostico-report").classList.add("hidden");
            document.getElementById("acceso-report").classList.add("hidden");
            document.getElementById("encargados-report").classList.add("hidden");
            document.getElementById("aperturas-alumno-report").classList.add("hidden");
            document.getElementById("deberes-report").classList.add("hidden");
            document.getElementById("premios-report").classList.add("hidden");
            document.getElementById("errores-report").classList.add("hidden");
            document.getElementById("tiempo-report").classList.add("hidden");
            document.getElementById("participacion-report").classList.add("hidden");
            document.getElementById("evolucion-report").classList.add("hidden");
            document.getElementById("notas-report").classList.add("hidden");
            document.getElementById("le-costo-report").hidden = true;
            document.getElementById("practica-report").classList.add("hidden");
            document.getElementById("notas-alumno-report").classList.add("hidden");
            document.getElementById("topic-report").classList.add("hidden");
            document.getElementById("teacher-report").classList.add("hidden");
        }

        /* Las tres tablas completas y el índice miran a los MISMOS alumnos
           (alumnosDelPanel): el grupo o subgrupo de arriba más el buscador del
           panel. Se pintan juntas y aparte del resto para que escribir en el
           buscador no obligue a rehacer los diagnósticos ni los conteos de
           arriba, que no dependen de lo que se escriba. */
        function renderPanelAlumnos() {
            const students = alumnosDelPanel();
            const { closedSessions } = teacherData;
            renderIndiceAlumnos();

            const leaderboard = document.getElementById("leaderboard");
            leaderboard.innerHTML = "";
            const rows = students
                .map((s) => ({ name: s.full_name || s.email, total: s.respuestas, correct: s.correctas }))
                .sort((a, b) => b.total - a.total);
            if (!rows.length) {
                leaderboard.innerHTML = '<p class="text-brand-450 dark:text-brand-350 text-sm">Todavía no hay alumnos registrados.</p>';
            } else {
                rows.forEach((r) => leaderboard.appendChild(barRow(r.name, r.correct, r.total)));
            }

            const attBody = document.getElementById("attendance-table-body");
            attBody.innerHTML = "";
            if (!students.length) {
                attBody.innerHTML = '<tr><td colspan="6" class="py-4 text-brand-450 dark:text-brand-350">Todavía no hay alumnos registrados.</td></tr>';
            } else {
                students.forEach((s) => {
                    const tr = document.createElement("tr");
                    tr.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0";
                    const tdName = document.createElement("td"); tdName.className = "py-2 pr-4 font-medium text-brand-700 dark:text-brand-200"; tdName.textContent = s.full_name || s.email;
                    const tdGrupo = document.createElement("td"); tdGrupo.className = "py-2 pr-4 text-brand-500 dark:text-brand-300"; tdGrupo.textContent = s.grupo || "—";
                    const tdAtt = document.createElement("td"); tdAtt.className = "py-2 pr-4 text-brand-500 dark:text-brand-300"; tdAtt.textContent = asistenciaDe(s, closedSessions).texto;
                    const tdClase = document.createElement("td"); tdClase.className = "py-2 pr-4 text-brand-500 dark:text-brand-300"; tdClase.textContent = fmtDuration(s.minutos_clase);
                    const tdEjercicios = document.createElement("td"); tdEjercicios.className = "py-2 pr-4 text-brand-500 dark:text-brand-300"; tdEjercicios.textContent = fmtDuration(s.minutos_ejercicios);
                    const tdTotal = document.createElement("td"); tdTotal.className = "py-2 font-semibold text-brand-700 dark:text-brand-200"; tdTotal.textContent = fmtDuration(s.minutos_clase + s.minutos_ejercicios);
                    tr.append(tdName, tdGrupo, tdAtt, tdClase, tdEjercicios, tdTotal);
                    attBody.appendChild(tr);
                });
            }

            const entrenoBody = document.getElementById("entreno-table-body");
            entrenoBody.innerHTML = "";
            if (!students.length) {
                entrenoBody.innerHTML = '<tr><td colspan="8" class="py-4 text-brand-450 dark:text-brand-350">Todavía no hay alumnos registrados.</td></tr>';
            } else {
                students.forEach((s) => {
                    const entreno = entrenoDeAlumno(s.id);
                    const tr = document.createElement("tr");
                    tr.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0";
                    const tdName = document.createElement("td"); tdName.className = "py-2 pr-4 font-medium text-brand-700 dark:text-brand-200"; tdName.textContent = s.full_name || s.email;
                    const tdPuzzles = document.createElement("td"); tdPuzzles.className = "py-2 pr-4 text-brand-500 dark:text-brand-300"; tdPuzzles.textContent = String(entreno.puzzles);
                    const tdLessons = document.createElement("td"); tdLessons.className = "py-2 pr-4 text-brand-500 dark:text-brand-300"; tdLessons.textContent = String(entreno.lessons);
                    const tdCoord = document.createElement("td"); tdCoord.className = "py-2 pr-4 text-brand-500 dark:text-brand-300"; tdCoord.textContent = entreno.bestCoord || "—";
                    const tdPractice = document.createElement("td"); tdPractice.className = "py-2 pr-4 text-brand-500 dark:text-brand-300"; tdPractice.textContent = entreno.practiceCompleted ? `${entreno.practiceCompleted} (${entreno.practiceStars}⭐)` : "—";
                    const tdMates = document.createElement("td"); tdMates.className = "py-2 pr-4 text-brand-500 dark:text-brand-300"; tdMates.textContent = entreno.matesTotal ? `${entreno.matesTotal} (${entreno.mate1}·${entreno.mate2}·${entreno.mate3})` : "—";
                    const tdTactica = document.createElement("td"); tdTactica.className = "py-2 pr-4 text-brand-500 dark:text-brand-300"; tdTactica.textContent = entreno.tacticaTotal || "—";
                    const tdConcentracion = document.createElement("td"); tdConcentracion.className = "py-2 text-brand-500 dark:text-brand-300"; tdConcentracion.textContent = entreno.concentracionTotal || "—";
                    tr.append(tdName, tdPuzzles, tdLessons, tdCoord, tdPractice, tdMates, tdTactica, tdConcentracion);
                    entrenoBody.appendChild(tr);
                });
            }
        }

        function renderAggregateReport() {
            const { totales, closedSessions } = teacherData;
            const students = filteredStudents();
            document.getElementById("stat-cards").classList.remove("hidden");
            const cards = document.getElementById("stat-cards");
            cards.append(
                statCard("🧑‍🎓", students.length, "Alumnos"),
                statCard("🏫", closedSessions, "Clases cerradas"),
                statCard("🚩", totales.preguntas, "Preguntas planteadas"),
                statCard("📥", totales.partidas, "Partidas guardadas")
            );

            // Al volver al resumen se arranca otra vez por el principio: dejar el
            // corte donde estaba haría que cambiar de grupo enseñara ochenta filas
            // del grupo nuevo sin que nadie lo hubiera pedido.
            panelAlumnos.mostrados = PASO_ALUMNOS;
            renderPanelAlumnos();

            const cajaArbitrajes = document.getElementById("arbitrajes-publicos");
            const cajaVisitantes = document.getElementById("diagnosticos-visitantes");
            if (cajaArbitrajes) renderArbitrajesPublicos(cajaArbitrajes);
            renderDiagnosticosClase(document.getElementById("diagnosticos-clase"));
            renderErroresDelGrupo(students);
            if (cajaVisitantes) renderDiagnosticosVisitantes(cajaVisitantes);

            /* Los dos paneles del público van plegados, así que su conteo tiene
               que leerse SIN abrirlos: si no, hay que abrir los dos en cada
               visita solo para saber si llegó algo nuevo, que es justo el paso
               que el plegado viene a quitar. */
            const vis = (teacherData.visitantes || []).length;
            const resumenVis = document.getElementById("visitantes-resumen");
            if (resumenVis && !profile.is_admin) {
                resumenVis.textContent = vis
                    ? `${vis} ${vis === 1 ? "persona sin cuenta hizo" : "personas sin cuenta hicieron"} el diagnóstico por tu enlace`
                    : "Todavía nadie lo hizo por tu enlace. Aquí lo copias.";
            }
            if (!cajaArbitrajes) { document.getElementById("teacher-report").classList.remove("hidden"); return; }
            const arb = (teacherData.arbitrajes || []).length;
            const sinRevisar = (teacherData.arbitrajes || []).filter((a) => !a.revisado).length;
            document.getElementById("arbitrajes-resumen").textContent = arb
                ? `${arb} ${arb === 1 ? "examen recibido" : "exámenes recibidos"}${sinRevisar ? ` · ${sinRevisar} sin responder` : " · todos respondidos"}`
                : "Todavía no llegó ninguno.";
            document.getElementById("visitantes-resumen").textContent = vis
                ? `${vis} ${vis === 1 ? "persona sin cuenta" : "personas sin cuenta"} hicieron el diagnóstico público`
                : "Todavía no lo hizo nadie de fuera.";

            document.getElementById("teacher-report").classList.remove("hidden");
        }

        // Detalle completo de UN alumno puntual, elegido en el filtro "Alumno" — mismas
        // tarjetas y el mismo historial que ve el propio alumno en su vista
        // (loadStudentReport más arriba). Los totales ya vienen contados en teacherData,
        // así que cambiar de alumno en el filtro no vuelve a consultar la base; lo único
        // que se pide aparte es su historial, y son quince filas.
        /* Cada repintado del informe tiene su turno. Recorriendo la lista de
           alumnos con las flechas, cada flecha pide su alumno; sin el turno,
           la respuesta que llegaba tarde sumaba sus tarjetas a las del alumno
           nuevo y pintaba sus asignaciones bajo el nombre del otro. La que
           llega con un turno viejo no pinta nada (como clases.js y
           coordinacion.js con sus buscadores). */
        var turnoDetalle = 0;   // var: applyTeacherFilters está más abajo

        async function renderStudentDetail(studentId) {
            const mio = turnoDetalle;
            const student = teacherData.resumenPorAlumno[studentId];
            const name = student ? (student.full_name || student.email) : "el alumno";
            tituloConEmoji("student-report-title", "🚩", "Últimas asignaciones de " + name);
            pintarPersonaDelInforme(student ? Object.assign({ id: studentId }, student) : { id: studentId });
            pintarAccionesDelAlumno(studentId);

            const fila = student || {};
            const respondidas = fila.respuestas || 0;
            const correct = fila.correctas || 0;
            const calificadas = fila.calificadas || 0;
            const accuracy = calificadas ? Math.round((correct / calificadas) * 100) : 0;
            const asistencia = asistenciaDe(fila, teacherData.closedSessions);
            const totalMinutes = fila.minutos_clase || 0;
            const exerciseMinutesDetail = fila.minutos_ejercicios || 0;
            const entreno = entrenoDeAlumno(studentId);

            const { data: answers, error: errRespuestas } = await sb.from("question_answers")
                .select("created_at, is_correct").eq("student_id", studentId)
                .order("created_at", { ascending: false }).limit(15);
            const list = answers || [];

            const { data: unlocks } = await sb.from("course_unlocks").select("curso, hasta_leccion").eq("student_id", studentId);
            if (mio !== turnoDetalle) return;   // ya se eligió otro alumno (u otra vista)
            const unlocksPorCurso = {};
            (unlocks || []).forEach((u) => { unlocksPorCurso[u.curso] = u.hasta_leccion; });

            const cards = document.getElementById("stat-cards");
            cards.classList.remove("hidden");
            cards.append(
                statCard("🎯", accuracy + "%", "Precisión"),
                tarjetaAsistencia(asistencia, teacherData.closedSessions),
                statCard("⏱️", fmtDuration(totalMinutes + exerciseMinutesDetail), "Tiempo total en la plataforma"),
                statCard("🧩", entreno.puzzles, "Ejercicios 4×4 resueltos"),
                statCard("🎓", entreno.lessons, "Lecciones de Aprender completadas"),
                statCard("♚", entreno.matesTotal, `Mates resueltos (${entreno.mate1}·${entreno.mate2}·${entreno.mate3} en 1/2/3)`),
                statCard("⚔️", entreno.tacticaTotal, "Posiciones de Táctica resueltas"),
                tarjetaDeTemas(entreno),
                statCard("🏛️", entreno.cursosTemas, "Temas de cursos estudiados"),
                statCard("🚩", respondidas, "Asignaciones respondidas", true),
                statCard("✅", correct, "Correctas", true),
                statCard("⏳", Math.max(respondidas - calificadas, 0), "Pendientes de revisar", true),
                statCard("⏱️", fmtDuration(totalMinutes), "Tiempo en clase", true),
                statCard("⏱️", fmtDuration(exerciseMinutesDetail), "Tiempo en ejercicios", true),
                statCard("⚡", entreno.bestCoord, "Mejor puntuación en Coordenadas", true),
                statCard("🏆", `${entreno.practiceCompleted} (${entreno.practiceStars}<span aria-hidden="true">⭐</span><span class="sr-only"> estrellas</span>)`, "Series de Practicar completadas", true),
                statCard("🧠", entreno.concentracionTotal, "Ejercicios de Concentración resueltos", true),
                ...tarjetasDeModulos(entreno, studentId)
            );
            mostrarBotonDeNumeros();

            renderCursosReport(entreno, false, name, studentId, unlocksPorCurso);
            renderTiempo(studentId, false, name);
            renderParticipacion(studentId, false, name);
            renderEvolucion(studentId, false, name);
            renderAntesYAhora(studentId, false, name);
            renderDiagnosticoProfesor(studentId, name, entreno);
            renderDeberes(studentId, false);
            renderPremios(studentId, false);
            renderErroresPartidas(studentId, name);
            renderPracticaClase(studentId, false);
            renderAcceso(studentId, name);
            renderNotas(studentId);
            renderCuadernoCompartido(studentId);
            // Lo que le costó en clase. Mirando a otra persona («Ver como») se ve, pero el plan no se arma: sería de quien mira.
            LoQueCosto.pintarDelAlumno(sb, document.getElementById("le-costo-report"), studentId, name, session.user.id, !profile._persona)
                .catch((e) => console.error(e));
            renderEncargados(studentId, name);
            // «Unas palabras para la casa»: se monta UNA vez por alumno, no en
            // cada repintado de la lista de encargados (borraría el borrador),
            // y recién cuando se abre «Informes a la casa»: va plegado, y pedir
            // cómo viene a la Edge Function en cada alumno que se mira sería
            // una llamada por clic para algo que casi nunca se abre. Mirando
            // como otra persona se ve, pero no se escribe a su nombre.
            mensajeCasaPendiente = { id: studentId, nombre: name };
            montarMensajeCasa();
            aperturasPendiente = { id: studentId, nombre: name };
            document.getElementById("aperturas-alumno-report").classList.remove("hidden");
            montarAperturasAlumno();

            const historyEl = document.getElementById("student-history");
            historyEl.innerHTML = "";
            if (errRespuestas) {
                historyEl.innerHTML = '<li class="text-red-600 dark:text-red-400">No se pudieron cargar sus asignaciones. Recarga la página.</li>';
            } else if (!list.length) {
                historyEl.innerHTML = '<li class="text-brand-450 dark:text-brand-350">Todavía no ha respondido ninguna asignación.</li>';
            } else {
                list.slice(0, 15).forEach((a) => {
                    const li = document.createElement("li");
                    li.className = "flex items-center justify-between border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2";
                    const date = HoraCR.fecha(a.created_at, { day: "2-digit", month: "short", year: "numeric" });
                    let badge = "Pendiente";
                    if (a.is_correct === true) badge = "<span aria-hidden=\"true\">✅ </span>Correcta";
                    else if (a.is_correct === false) badge = "<span aria-hidden=\"true\">❌ </span>Incorrecta";
                    li.innerHTML = `<span class="text-brand-500 dark:text-brand-300">${date}</span><span class="font-medium text-brand-700 dark:text-brand-200">${badge}</span>`;
                    historyEl.appendChild(li);
                });
            }
            document.getElementById("student-report").classList.remove("hidden");
        }

        /* ---------------- Los errores de sus partidas ----------------

           «Tus propios errores» (js/errores-propios.js) revisa las partidas del
           alumno en SU navegador y deja los ejercicios en su training_state, que
           la RLS deja leer a sus profesores, a quien supervisa y a
           administración. Acá solo se leen: ErroresPropios.deFilas() descarta lo
           que no tenga forma de ejercicio (lo escribió el navegador del alumno)
           y todo se pinta con textContent. Tres claves, una sola consulta. */
        /* Los temas de los errores de TODO el grupo (el filtro de arriba). Los
           cuenta la base —errores_temas_del_grupo(), SECURITY INVOKER sobre
           training_state—: bajarse los ejercicios de cada alumno para sumarlos
           acá chocaría con el corte de ~1000 filas de PostgREST. Se le pasan los
           ids del grupo elegido; lo que de verdad se ve lo sigue decidiendo la
           RLS. `erroresGrupoVez`: si se cambia de grupo antes de que conteste,
           la respuesta vieja no pisa a la nueva. */
        let erroresGrupoVez = 0;
        async function renderErroresDelGrupo(students) {
            const caja = document.getElementById("errores-grupo");
            const body = document.getElementById("errores-grupo-body");
            if (!caja || !body) return;
            const TEMAS = window.PreparacionTactica ? PreparacionTactica.TEMAS : null;
            if (!TEMAS) { caja.classList.add("hidden"); return; }
            caja.classList.remove("hidden");
            const vez = ++erroresGrupoVez;
            body.textContent = "";
            const p = (texto, cls) => { const x = document.createElement("p"); x.className = cls || "text-sm text-brand-600 dark:text-brand-300"; x.textContent = texto; body.appendChild(x); return x; };
            if (!students.length) { p("No hay alumnos en este grupo."); return; }
            p("Cargando…");
            const ids = students.map((s) => s.id);
            const [{ data, error }, celadasR] = await Promise.all([
                sb.rpc("errores_temas_del_grupo", { p_alumnos: ids }),
                sb.rpc("errores_celadas_del_grupo", { p_alumnos: ids }),
            ]);
            if (vez !== erroresGrupoVez) return;
            body.textContent = "";
            if (error) { p("No se pudieron cargar los errores del grupo. Intenta de nuevo en un momento."); return; }
            // Solo los temas que la página sabe nombrar: la clave la escribió el
            // navegador de cada alumno.
            const filas = (data || []).filter((f) => f && TEMAS[f.tema] && f.tema !== "otra" && f.errores > 0).slice(0, 6);
            // Y solo las celadas que están en el banco de Aperturas.
            const LINEAS = window.AperturasLineas ? AperturasLineas.LINEAS : null;
            const celadas = LINEAS && !celadasR.error ? (celadasR.data || []).map((f) => ({ f, L: LINEAS.find((l) => l.id === f.linea && l.tipo === "celada") })).filter((x) => x.L && x.f.errores > 0).slice(0, 4) : [];
            if (!filas.length && !celadas.length) {
                p("Todavía no hay errores con tema en las partidas de este grupo. Aparecen cuando tus alumnos las revisan en Entrenamiento → Habilidades → «Tus propios errores».");
                return;
            }
            const ol = document.createElement("ol");
            ol.className = "space-y-2";
            filas.forEach((f) => {
                const t = TEMAS[f.tema];
                const li = document.createElement("li");
                li.className = "flex flex-wrap items-baseline justify-between gap-2 border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2";
                const izq = document.createElement("span");
                izq.className = "text-sm text-brand-700 dark:text-brand-200";
                const nombre = document.createElement("strong");
                nombre.textContent = t.nombre;
                izq.append(nombre, " · " + pluralES(f.errores, "error", "errores") + " en " + pluralES(f.alumnos, "alumno", "alumnos"));
                li.appendChild(izq);
                if (t.practica) {
                    const a = document.createElement("a");
                    a.href = "entreno/temas.html?tema=" + encodeURIComponent(t.practica);
                    a.className = "text-sm font-semibold text-accent-700 dark:text-accent-400 underline";
                    a.textContent = "Ejercicios de " + t.plural + " →";
                    li.appendChild(a);
                }
                ol.appendChild(li);
            });
            if (filas.length) body.appendChild(ol);
            if (celadas.length) pintarCeladasDelGrupo(body, celadas);
        }

        /* Las celadas del banco de Aperturas en que más cae el grupo (las cuenta
           errores_celadas_del_grupo()): cuántas veces y cuántos alumnos, el
           enlace a la línea y, para quien da clase, un plan de clase con ella. */
        function pintarCeladasDelGrupo(body, celadas) {
            const h = document.createElement("h3");
            h.className = "text-sm font-semibold text-brand-700 dark:text-brand-200 mt-5 mb-2";
            h.textContent = "Las celadas en que más cae el grupo";
            body.appendChild(h);
            const puedePlan = window.PlanClase && window.PosicionValida && window.Chess && profile.role === "profesor" && !profile._persona;
            const ol = document.createElement("ol");
            ol.className = "space-y-2";
            ol.setAttribute("data-celadas", "");
            celadas.forEach(({ f, L }) => {
                const li = document.createElement("li");
                li.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2";
                const fila = document.createElement("div");
                fila.className = "flex flex-wrap items-baseline justify-between gap-2";
                const izq = document.createElement("span");
                izq.className = "text-sm text-brand-700 dark:text-brand-200";
                const nombre = document.createElement("strong");
                nombre.textContent = "«" + L.nombre + "»";
                izq.append(nombre, " · " + (f.errores === 1 ? "1 vez" : f.errores + " veces") + " en " + pluralES(f.alumnos, "alumno", "alumnos"));
                const a = document.createElement("a");
                a.href = "entreno/aperturas.html?linea=" + encodeURIComponent(L.id);
                a.className = "text-sm font-semibold text-accent-700 dark:text-accent-400 underline";
                a.textContent = "La línea en Aperturas →";
                fila.append(izq, a);
                li.appendChild(fila);
                if (puedePlan) {
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "mt-2 text-sm font-semibold px-3 py-1.5 rounded-lg border border-brand-200 dark:border-brand-700 text-brand-700 dark:text-brand-200 hover:border-accent-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                    const ic = document.createElement("span"); ic.setAttribute("aria-hidden", "true"); ic.textContent = "📋 ";
                    btn.append(ic, document.createTextNode("Armar un plan de clase con esta celada"));
                    const msg = document.createElement("p");
                    msg.className = "text-sm mt-1 text-brand-600 dark:text-brand-300";
                    msg.setAttribute("role", "status");
                    btn.addEventListener("click", () => planDeCelada(L, f.fen, btn, msg));
                    li.append(btn, msg);
                }
                ol.appendChild(li);
            });
            body.appendChild(ol);
        }

        /* El plan de una celada: la posición de una de las partidas del grupo
           donde se cayó (si es una posición legal) y cómo termina la línea del
           banco, reproducida con chess.js. Ninguna posición se inventa. */
        async function planDeCelada(L, fen, btn, msg) {
            btn.disabled = true;
            msg.textContent = "Armando el plan…";
            const sanEs = (x) => (window.TiposReglas ? TiposReglas.sanEs(x) : x);
            try {
                const g = new Chess();
                const texto = [];
                L.jugadas.forEach((m, i) => { const r = g.move(m); if (r) texto.push((i % 2 === 0 ? (i / 2 + 1) + "." : "") + sanEs(r.san)); });
                const items = [];
                if (fen && !PosicionValida.motivo(fen)) items.push({ tipo: "posicion", fen, titulo: ("Aquí se cae en la «" + L.nombre + "»").slice(0, 200),
                    pregunta: ("¿Qué jugarías? De esta posición sale la «" + L.nombre + "»: la jugada que parece natural pierde.").slice(0, 500) });
                items.push({ tipo: "posicion", fen: g.fen(), titulo: ("Así termina la «" + L.nombre + "»").slice(0, 200), pregunta: ("¿Qué pasó? " + L.idea).slice(0, 500) });
                const plan = await PlanClase.crearPlan(sb, profile.id, ("Celada: «" + L.nombre + "»").slice(0, 200),
                    (L.idea + " " + L.clave + " La línea: " + texto.join(" ") + ".").slice(0, 2000));
                for (let i = 0; i < items.length; i += 1) await PlanClase.agregarItem(sb, plan.id, Object.assign({ orden: i }, items[i]));
                msg.textContent = "Listo: el plan quedó en tus Planes de clase. ";
                const a = document.createElement("a");
                a.href = "planes.html?plan=" + encodeURIComponent(plan.id);
                a.className = "font-semibold text-accent-700 dark:text-accent-400 underline";
                a.textContent = "Abrir el plan";
                msg.appendChild(a);
            } catch (e) {
                console.error(e);
                msg.textContent = "No se pudo armar el plan. Intenta de nuevo en un momento.";
                btn.disabled = false;
            }
        }

        const ERRORES_A_LA_VISTA = 5;
        /* Las partidas de torneo que anotó el alumno (partidas_torneo, «Mis
           partidas de torneo» en docs/decisiones/entrenamiento.md): van al pie
           de sus errores, con cómo le fue y sus jugadas. Las deja leer la RLS
           (sus profesores, quien supervisa, administración); las jugadas se
           comprobaron con chess.js al anotarlas, pero acá igual se pinta con
           textContent y se descarta lo que no tenga forma de jugada. `torneoVez`:
           si se cambia de alumno antes de que conteste, no se pinta. */
        let torneoVez = 0;
        const TORNEO_A_LA_VISTA = 10;
        async function renderErroresPartidas(studentId, name) {
            const vez = ++torneoVez;
            await renderErroresDePartidas(studentId, name);
            if (vez !== torneoVez || !window.ErroresPropios) return;
            const { data, error, count } = await sb.from("partidas_torneo")
                .select("id, evento, fecha, color, resultado, rival_elo, jugadas", { count: "exact" })
                .eq("student_id", studentId)
                .order("fecha", { ascending: false }).order("created_at", { ascending: false })
                .range(0, TORNEO_A_LA_VISTA - 1);
            if (vez !== torneoVez || error || !data || !data.length) return;
            const body = document.getElementById("errores-body");
            const SAN = /^(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?$/;
            const sanEs = (x) => (window.TiposReglas ? TiposReglas.sanEs(x) : x);
            const sec = document.createElement("div");
            sec.id = "partidas-torneo";
            sec.className = "mt-5 border-t border-brand-100 dark:border-brand-800 pt-4";
            const h = document.createElement("h3");
            h.className = "text-sm font-bold text-brand-800 dark:text-brand-100 mb-1";
            const ic = document.createElement("span"); ic.setAttribute("aria-hidden", "true"); ic.textContent = "🏆 ";
            h.append(ic, document.createTextNode("Partidas de torneo que anotó"));
            const total = typeof count === "number" ? count : data.length;
            const como = (f) => f.resultado === "1/2-1/2" ? "tablas" : f.resultado === "*" ? "sin resultado" : (f.resultado === "1-0") === (f.color === "w") ? "ganó" : "perdió";
            const cuenta = { "ganó": 0, "tablas": 0, "perdió": 0 };
            data.forEach((f) => { if (cuenta[como(f)] !== undefined) cuenta[como(f)] += 1; });
            const res = document.createElement("p");
            res.className = "text-sm text-brand-600 dark:text-brand-300 mb-2";
            res.textContent = (total > data.length ? "Las últimas " + data.length + " de " + total + ": " : pluralES(total, "partida", "partidas") + ": ") +
                pluralES(cuenta["ganó"], "ganada", "ganadas") + ", " + cuenta["tablas"] + " tablas, " + pluralES(cuenta["perdió"], "perdida", "perdidas") +
                ". Al anotarlas se revisan con el motor: sus errores salen arriba como «Partida de torneo».";
            const ul = document.createElement("ul");
            ul.className = "space-y-2";
            data.forEach((f) => {
                const jug = Array.isArray(f.jugadas) ? f.jugadas.filter((x) => typeof x === "string" && SAN.test(x)) : [];
                const li = document.createElement("li");
                li.className = "text-sm";
                const cab = document.createElement("p");
                cab.className = "font-semibold text-brand-700 dark:text-brand-200";
                const dia = /^\d{4}-\d{2}-\d{2}$/.test(f.fecha || "") ? new Date(f.fecha + "T18:00:00Z").toLocaleDateString("es-CR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Costa_Rica" }) : "";
                cab.textContent = [dia, f.color === "w" ? "con blancas" : "con negras", como(f),
                    Number.isInteger(f.rival_elo) ? "rival de " + f.rival_elo + " Elo" : null,
                    pluralES(Math.ceil(jug.length / 2), "jugada", "jugadas"),
                    f.evento ? String(f.evento).slice(0, 120) : null].filter(Boolean).join(" · ");
                const det = document.createElement("details");
                const sum = document.createElement("summary");
                sum.className = "cursor-pointer text-xs text-accent-700 dark:text-accent-400 underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                sum.textContent = "Ver las jugadas";
                const txt = document.createElement("p");
                txt.className = "mt-1 text-xs font-mono text-brand-700 dark:text-brand-200";
                txt.textContent = jug.map((x, i) => (i % 2 === 0 ? (i / 2 + 1) + ". " : "") + sanEs(x)).join(" ");
                det.append(sum, txt);
                li.append(cab, det);
                ul.appendChild(li);
            });
            // La libreta: por torneo, con lo que pensaba en cada jugada.
            const libreta = document.createElement("a");
            libreta.href = "libreta-torneos.html?alumno=" + encodeURIComponent(studentId);
            libreta.className = "inline-block mt-3 text-sm font-semibold text-accent-700 dark:text-accent-400 underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            libreta.textContent = "Ver su libreta de torneos →";
            sec.append(h, res, ul, libreta);
            body.appendChild(sec);
        }
        /* ---------------- Practicar en clase ----------------

           Sus partidas contra el motor en la clase en vivo, de la más nueva a la
           más vieja, con cada intento y sus jugadas. Los intentos terminados los
           guarda la base al reintentar (practice_intentos); el último sigue en
           practice_games. Las rondas (practice_sessions) dan la posición de
           salida para numerar las jugadas: las lee todo profesor del alumno
           aunque las haya armado un colega (interno.rondas_de_mis_alumnos).
           Se piden pocas y con su total: la tabla crece con cada clase. */
        const PRACTICA_A_LA_VISTA = 5;
        let practicaVez = 0;
        async function renderPracticaClase(studentId, propio) {
            const vez = ++practicaVez;
            const caja = document.getElementById("practica-report");
            if (!caja || !window.PracticaIntentos) return;
            caja.classList.add("hidden");
            const { data: juegos, error, count } = await sb.from("practice_games")
                .select("id, session_id, attempts, status, moves, student_color, created_at", { count: "exact" })
                .eq("student_id", studentId)
                .order("created_at", { ascending: false })
                .range(0, PRACTICA_A_LA_VISTA - 1);
            if (vez !== practicaVez) return;
            if (error) { console.error(error); return; }
            if (!juegos || !juegos.length) return;
            const [guardados, rondas] = await Promise.all([
                sb.from("practice_intentos").select("game_id, intento, status, moves")
                    .in("game_id", juegos.map((g) => g.id)).order("intento").range(0, 999),
                sb.from("practice_sessions").select("id, fen").in("id", [...new Set(juegos.map((g) => g.session_id))]),
            ]);
            if (vez !== practicaVez) return;
            if (guardados.error) console.error(guardados.error);
            if (rondas.error) console.error(rondas.error);
            const fenDe = new Map((rondas.data || []).map((r) => [r.id, r.fen]));
            const porJuego = PracticaIntentos.juntar(juegos, guardados.data || []);
            const sanEs = (x) => (window.TiposReglas ? TiposReglas.sanEs(x) : x);
            const total = typeof count === "number" ? count : juegos.length;
            document.getElementById("practica-sub").textContent =
                (total > juegos.length ? "Las últimas " + juegos.length + " de " + total + " rondas. " : "")
                + (propio ? "Tus partidas contra el motor en la clase en vivo, intento por intento, con todas tus jugadas."
                    : "Sus partidas contra el motor en la clase en vivo, intento por intento, con todas sus jugadas.");
            const body = document.getElementById("practica-body");
            body.replaceChildren();
            for (const g of juegos) {
                const intentos = porJuego.get(g.id) || [];
                const fen = fenDe.get(g.session_id) || null;
                const li = document.createElement("li");
                const cab = document.createElement("p");
                cab.className = "text-sm font-semibold text-brand-700 dark:text-brand-200";
                cab.textContent = [HoraCR.fecha(g.created_at, { day: "numeric", month: "short", year: "numeric" }),
                    g.student_color === "b" ? "con negras" : "con blancas",
                    pluralES(intentos.length, "intento", "intentos")].join(" · ");
                const ul = document.createElement("ul");
                ul.className = "mt-1 space-y-1";
                for (const i of intentos) {
                    const fila = document.createElement("li");
                    fila.className = "text-sm";
                    const n = i.moves.length;
                    const linea = document.createElement("p");
                    linea.className = "text-brand-600 dark:text-brand-300";
                    linea.textContent = "Intento " + i.intento + " · " + PracticaIntentos.estado(i.status, propio)
                        + " · " + pluralES(n, "jugada", "jugadas") + (i.ultimo && i.status === "playing" ? " (sin terminar)" : "");
                    fila.appendChild(linea);
                    if (n) {
                        const det = document.createElement("details");
                        const sum = document.createElement("summary");
                        sum.className = "cursor-pointer text-xs text-accent-700 dark:text-accent-400 underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                        sum.textContent = "Ver las jugadas del intento " + i.intento;
                        const txt = document.createElement("p");
                        txt.className = "mt-1 text-xs font-mono text-brand-700 dark:text-brand-200 break-words";
                        txt.textContent = PracticaIntentos.numerar(fen, i.moves, sanEs);
                        det.append(sum, txt);
                        fila.appendChild(det);
                    }
                    ul.appendChild(fila);
                }
                li.append(cab, ul);
                body.appendChild(li);
            }
            caja.classList.remove("hidden");
        }

        async function renderErroresDePartidas(studentId, name) {
            const caja = document.getElementById("errores-report");
            const body = document.getElementById("errores-body");
            if (!window.ErroresPropios) { caja.classList.add("hidden"); return; }
            tituloConEmoji("errores-title", "🪞", "Errores de las partidas de " + name);
            body.textContent = "Cargando…";
            caja.classList.remove("hidden");
            const { data, error } = await sb.from("training_state").select("key, value")
                .eq("student_id", studentId)
                .in("key", [ErroresPropios.CLAVE_EJERCICIOS, ErroresPropios.CLAVE_VISTAS, "tipos_estrellas_v1"]);
            body.textContent = "";
            const p = (texto, cls) => { const x = document.createElement("p"); x.className = cls || "text-sm text-brand-600 dark:text-brand-300"; x.textContent = texto; body.appendChild(x); return x; };
            if (error) { p("No se pudieron cargar sus errores. Intenta de nuevo en un momento."); return; }
            const r = ErroresPropios.deFilas(data);
            if (!r.revisadas) {
                p("Todavía no revisó sus partidas. Se hace desde Entrenamiento → Habilidades → «Tus propios errores», con el botón «Buscar errores en mis partidas».");
                return;
            }
            const regalados = r.ejercicios.filter((x) => x.nivel === 1).length;
            const escapados = r.ejercicios.length - regalados;
            const resueltos = Object.keys(r.resueltos).length;
            p(pluralES(r.revisadas, "partida revisada", "partidas revisadas") + " · " +
              (r.ejercicios.length
                ? pluralES(r.ejercicios.length, "error", "errores") + " (" + regalados + " en que regaló, " + escapados + " en que se le escapó la ventaja) · " + pluralES(resueltos, "ya resuelto", "ya resueltos") + "."
                : "no salió ningún error."), "text-sm font-semibold text-brand-700 dark:text-brand-200 mb-3");
            if (!r.ejercicios.length) return;
            // Los temas que más se repiten (el reconocedor de la preparación de rivales).
            const TEMAS = window.PreparacionTactica ? PreparacionTactica.TEMAS : null;
            const temas = TEMAS ? ErroresPropios.temasDe(r.ejercicios, TEMAS) : [];
            if (temas.length) p("Lo que más se repite: " + temas.slice(0, 3).map((t) => t.plural + " (" + t.n + ")").join(", ") + ".", "text-sm text-brand-700 dark:text-brand-200 mb-3");
            const sanEs = (s) => (window.TiposReglas ? TiposReglas.sanEs(s) : s);
            const num = (cp) => (window.TiposReglas ? TiposReglas.numeroBalanza(cp / 100) : String(cp / 100));
            const ul = document.createElement("ul");
            ul.className = "space-y-2";
            r.ejercicios.forEach((x, i) => {
                const li = document.createElement("li");
                li.className = "text-sm border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2" + (i >= ERRORES_A_LA_VISTA ? " hidden" : "");
                if (i >= ERRORES_A_LA_VISTA) li.dataset.extra = "1";
                const cab = document.createElement("p");
                cab.className = "font-semibold text-brand-700 dark:text-brand-200";
                cab.textContent = String(x.resumen || fmtFecha(x.fecha)).slice(0, 80) + " — " + (x.nivel === 2 ? "se le escapó la ventaja" : "regaló") +
                    (x.tema && TEMAS && TEMAS[x.tema] ? " · " + TEMAS[x.tema].nombre.toLowerCase() : "");
                const det = document.createElement("p");
                det.className = "text-brand-600 dark:text-brand-300";
                det.textContent = "Jugó " + sanEs(x.jugada) + " (" + num(x.antes) + " → " + num(x.despues) + "). Lo bueno: " + x.buenas.map(sanEs).join(" o ") + ".";
                const est = document.createElement("p");
                est.className = "text-xs text-brand-450 dark:text-brand-350";
                const n = r.resueltos[x.id];
                est.textContent = n ? "✓ Ya lo resolvió " + "★".repeat(n) + "☆".repeat(3 - n) : "✗ Todavía no lo resolvió";
                li.append(cab, det, est);
                ul.appendChild(li);
            });
            body.appendChild(ul);
            if (r.ejercicios.length > ERRORES_A_LA_VISTA) {
                const ver = document.createElement("button");
                ver.type = "button";
                ver.className = "mt-3 text-sm font-semibold text-accent-700 dark:text-accent-400 underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                ver.setAttribute("aria-expanded", "false");
                const rotulo = () => { const abierto = ver.getAttribute("aria-expanded") === "true"; ver.textContent = abierto ? "Ver menos" : "Ver todos (" + r.ejercicios.length + ")"; };
                rotulo();
                ver.addEventListener("click", () => {
                    const abrir = ver.getAttribute("aria-expanded") !== "true";
                    ul.querySelectorAll("li[data-extra]").forEach((li) => li.classList.toggle("hidden", !abrir));
                    ver.setAttribute("aria-expanded", abrir ? "true" : "false");
                    rotulo();
                });
                body.appendChild(ver);
            }
            // ¿Comete menos errores? La misma curva que ve en su ficha, mes a mes.
            const curva = ErroresPropios.curvaEnPantalla ? ErroresPropios.curvaEnPantalla(r.curva, "su") : null;
            if (curva) { curva.classList.add("mt-4"); body.appendChild(curva); }
            botonPlanDeErrores(body, name, r);
        }

        /* Llevar sus errores a la clase: un plan de clase nuevo (js/plan-clase.js)
           con una posición por error, como hace «Lo que más le costó a tu clase»
           (js/lo-que-costo.js). Primero los que todavía no resolvió, hasta 12. Es
           de quien da clase: administración no da clase (lo revisa con «Ver
           como: profesor») y mirando «como» otra persona no se escribe nada a su
           nombre. Las posiciones las guardó el navegador del alumno: cada una
           pasa por PosicionValida antes de entrar al plan. */
        const PLAN_ERRORES_MAX = 12;
        function botonPlanDeErrores(body, name, r) {
            if (!window.PlanClase || !window.PosicionValida || profile.role !== "profesor" || profile._persona) return;
            const orden = r.ejercicios.filter((x) => !r.resueltos[x.id]).concat(r.ejercicios.filter((x) => r.resueltos[x.id]));
            const elegidos = orden.filter((x) => !PosicionValida.motivo(x.fen)).slice(0, PLAN_ERRORES_MAX);
            if (!elegidos.length) return;
            const caja = document.createElement("div");
            caja.className = "mt-4 border-t border-brand-100 dark:border-brand-800 pt-4";
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "text-sm font-semibold px-4 py-2 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            const ic = document.createElement("span"); ic.setAttribute("aria-hidden", "true"); ic.textContent = "📋 ";
            btn.append(ic, document.createTextNode(elegidos.length === 1 ? "Llevar este error a un plan de clase" : "Llevar " + elegidos.length + " errores a un plan de clase"));
            const msg = document.createElement("p");
            msg.className = "text-sm mt-2 text-brand-600 dark:text-brand-300";
            msg.setAttribute("role", "status");
            btn.addEventListener("click", async () => {
                btn.disabled = true;
                msg.textContent = "Armando el plan…";
                const T = window.PreparacionTactica ? PreparacionTactica.TEMAS : null;
                const sanEs = (s) => (window.TiposReglas ? TiposReglas.sanEs(s) : s);
                try {
                    const hoy = new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", day: "numeric", month: "long" }).format(new Date());
                    const plan = await ErroresPropios.llevarAPlan(sb, PlanClase, profile.id,
                        "Errores de las partidas de " + name + " (al " + hoy + ")", elegidos, { TEMAS: T, sanEs });
                    msg.textContent = "Listo: el plan quedó en tus Planes de clase. En la clase lo abres y pones cada posición en el tablero. ";
                    const a = document.createElement("a");
                    a.href = "planes.html?plan=" + encodeURIComponent(plan.id);
                    a.className = "font-semibold text-accent-700 dark:text-accent-400 underline";
                    a.textContent = "Abrir el plan";
                    msg.appendChild(a);
                } catch (e) {
                    console.error(e);
                    msg.textContent = "No se pudo armar el plan. Intenta de nuevo en un momento.";
                    btn.disabled = false;
                }
            });
            caja.append(btn, msg);
            body.appendChild(caja);
        }

        /* ---------------- Tareas y exámenes ----------------

           Un solo bloque para los dos públicos, como el resto de esta página:
           el profesor mirando a un alumno y el alumno mirándose a sí mismo ven
           lo mismo, porque lo pinta la misma función con los mismos números.

           Los números NO se cuentan acá: los da public.resumen_tareas_examenes(),
           que es la misma que usa el informe que llega a la casa. Si esta página
           los sumara por su cuenta, el correo y la pantalla podrían decir cosas
           distintas del mismo alumno y nadie se enteraría hasta que una madre
           preguntara. */

        function pluralES(n, uno, varios) {
            return `${n} ${n === 1 ? uno : varios}`;
        }

        function filaDeber(etiqueta, valor, alerta) {
            const li = document.createElement("li");
            li.className = "flex items-center justify-between gap-3 border-b border-brand-50 dark:border-brand-800/60 last:border-0 py-2";
            const izq = document.createElement("span");
            izq.className = "text-brand-500 dark:text-brand-300 text-sm";
            izq.textContent = etiqueta;
            const der = document.createElement("span");
            der.className = "font-semibold text-sm " + (alerta
                ? "text-red-600 dark:text-red-400"
                : "text-brand-700 dark:text-brand-200");
            der.textContent = valor;
            li.append(izq, der);
            return li;
        }

        function bloqueDeberes(titulo, filas, vacio) {
            const caja = document.createElement("div");
            const h = document.createElement("h3");
            h.className = "font-semibold text-brand-700 dark:text-brand-200 mb-1";
            h.textContent = titulo;
            caja.appendChild(h);
            if (!filas.length) {
                const p = document.createElement("p");
                p.className = "text-sm text-brand-450 dark:text-brand-350";
                p.textContent = vacio;
                caja.appendChild(p);
                return caja;
            }
            const ul = document.createElement("ul");
            filas.forEach((f) => ul.appendChild(f));
            caja.appendChild(ul);
            return caja;
        }

        function fechaCortaES(iso) {
            return HoraCR.fecha(iso, { day: "numeric", month: "long" });
        }

        /* ---------------- La bitácora ----------------

           Las dos caras de siempre, pero acá NO son la misma vista: el profesor
           escribe y el alumno lee, y lo que ve cada uno lo decide la RLS de
           `notas_alumno`, no estas funciones. El profesor ve las que él escribió
           (un colega que comparta el alumno no las ve); el alumno, solo las que
           tienen compartida = true. */

        /* "En qué usó su tiempo": cuánto rato en cada sección (cada curso,
           cada herramienta, las partidas, la clase) y qué hizo ahí. Lo pinta
           js/tiempo-secciones.js, que lo comparten las dos vistas. Sin nada
           registrado el panel no se destapa, como el de "Cómo viene". */
        async function renderTiempo(studentId, propio, nombre) {
            const panel = document.getElementById("tiempo-report");
            const titulo = document.getElementById("tiempo-title");
            titulo.textContent = "";
            const ic = document.createElement("span");
            ic.setAttribute("aria-hidden", "true");
            ic.textContent = "⏱️ ";
            titulo.append(ic, document.createTextNode(propio ? "En qué usaste tu tiempo" : "En qué usó su tiempo " + nombre));
            document.getElementById("tiempo-sub").textContent = propio
                ? "Cuánto tiempo pasaste en cada sección de la plataforma y qué hiciste ahí."
                : "Cuánto tiempo pasó en cada sección de la plataforma y qué hizo ahí: cada curso, cada herramienta de Entrenamiento, las partidas y la clase en vivo.";
            panel.classList.remove("hidden");
            const cuantas = await TiempoSecciones.montar(sb, "tiempo-body", studentId, { propio });
            if (!cuantas) panel.classList.add("hidden");
        }

        /* Cuánto habló en la llamada de la clase, mes a mes (js/participacion-llamada.js).
           Como el tiempo: sin minutos hablados, el bloque no se destapa. */
        async function renderParticipacion(studentId, propio, nombre) {
            const panel = document.getElementById("participacion-report");
            if (!panel || !window.ParticipacionLlamada) return;
            tituloConEmoji("participacion-title", "🎧", propio ? "Tu participación en la llamada" : "Participación de " + nombre + " en la llamada");
            document.getElementById("participacion-sub").textContent = propio
                ? "Cuánto hablaste en la llamada de la clase, mes a mes."
                : "Cuánto habló en la llamada de la clase, mes a mes. Una clase sin minutos puede haber sido sin llamada.";
            // Es un extra: si falla, el bloque no se destapa y el resto del informe sigue igual.
            let meses = 0;
            try { meses = await ParticipacionLlamada.montar(sb, "participacion-body", studentId, { propio }); }
            catch (e) { console.warn("La participación en la llamada no se pudo cargar:", e); }
            panel.classList.toggle("hidden", !meses);
        }

        /* "Cómo viene": la curva semanal y, si hizo el diagnóstico más de una
           vez, en qué áreas mejoró. Lo pinta js/evolucion-alumno.js, que lo
           comparten las dos vistas — escrito acá dentro, la del alumno y la del
           profesor se irían separando a la primera corrección.

           El bloque se esconde entero cuando no hay semanas con nada: un panel
           que diga "todavía no hay datos" es ruido en todas las visitas menos
           una, la misma decisión que la bitácora. */
        async function renderEvolucion(studentId, propio, nombre) {
            const panel = document.getElementById("evolucion-report");
            tituloConEmoji("evolucion-title", "📈", propio ? "Cómo vienes" : "Cómo viene " + nombre);
            document.getElementById("evolucion-sub").textContent = propio
                ? "Tus últimas 12 semanas, para ver si vas subiendo o si te frenaste."
                : "Las últimas 12 semanas. Las tarjetas de arriba son totales de siempre: solo suben, así que no dicen si se frenó.";
            panel.classList.remove("hidden");

            const comparacion = await comparacionDeDiagnosticos(studentId);
            const semanas = await EvolucionAlumno.montar(sb, "evolucion-body", studentId, { propio, comparacion });
            // Sin curva y sin dos diagnósticos no hay nada que mirar acá.
            if (!semanas && !comparacion) panel.classList.add("hidden");
        }

        /* «Antes y ahora»: si sabe más, no solo si trabaja (ver
           js/antes-y-ahora.js). Sin diagnóstico medido ni nada superado, el
           bloque no se destapa, como «Cómo viene». */
        async function renderAntesYAhora(studentId, propio, nombre) {
            const panel = document.getElementById("antes-report");
            if (!panel || !window.AntesYAhora) return;
            tituloConEmoji("antes-title", "🌱", "Antes y ahora");
            document.getElementById("antes-sub").textContent = propio
                ? "Cuánto cambiaste: tu fuerza medida en cada diagnóstico y lo que antes fallabas y ahora te sale."
                : "Si sabe más, no solo si trabaja: su fuerza medida en cada diagnóstico y lo que antes fallaba y ahora le sale.";
            panel.classList.add("hidden");
            try {
                const n = await AntesYAhora.montar(sb, "antes-body", studentId, { propio, raiz: "" });
                panel.classList.toggle("hidden", !n);
            } catch (e) { console.error(e); }
        }

        /* Los diagnósticos anteriores salen de `training_progress` y no del
           espejo `training_state`: el espejo guarda SOLO el último, así que con
           él no hay con qué comparar. Son pocas filas por alumno y la RLS ya
           decide de quién se pueden pedir. */
        async function comparacionDeDiagnosticos(studentId) {
            const { data, error } = await sb.from("training_progress")
                .select("created_at, detail")
                .eq("student_id", studentId).eq("activity", "diagnostico")
                .order("created_at", { ascending: false }).limit(5);
            if (error || !data || data.length < 2) return "";
            const ultimo = data[0], anterior = data[1];
            // El resumen lo hace PlanEntrenamiento, que es quien sabe de áreas y
            // porcentajes: una segunda cuenta acá podría decir otro nivel que el
            // resto del informe. Sin el Elo, que no afecta a las áreas.
            const lista = EvolucionAlumno.compararDiagnosticos(
                PE.resumir(anterior.detail), PE.resumir(ultimo.detail));
            return '<div class="mt-5 border-t border-brand-100 dark:border-brand-800 pt-4">'
                + EvolucionAlumno.comparacionHTML(lista, fmtFecha(anterior.created_at), fmtFecha(ultimo.created_at))
                + "</div>";
        }

        /* Lo que el alumno guardó en su cuaderno y decidió compartir: se
           cuenta (sin bajar nada) y se lleva a cuaderno.html?alumno=…, que lo
           pinta en solo lectura. Lo que no compartió, la RLS no lo da. */
        async function renderCuadernoCompartido(studentId) {
            const caja = document.getElementById("cuaderno-compartido");
            if (!caja) return;
            caja.hidden = true;
            const { count, error } = await sb.from("cuaderno").select("id", { count: "exact", head: true })
                .eq("alumno_id", studentId).eq("compartida", true);
            if (error || !count) return;
            const a = document.getElementById("cuaderno-compartido-enlace");
            a.href = "cuaderno.html?alumno=" + encodeURIComponent(studentId);
            const ic = document.createElement("span");
            ic.setAttribute("aria-hidden", "true");
            ic.textContent = "📓 ";
            a.replaceChildren(ic, document.createTextNode("Su cuaderno: " + (count === 1 ? "1 posición que te compartió" : count + " posiciones que te compartió") + " →"));
            caja.hidden = false;
        }

        function renderNotas(studentId) {
            document.getElementById("notas-report").classList.remove("hidden");
            /* Quien supervisa no escribe en la bitácora: lee la de todos los
               profesores del alumno, con el nombre de quien escribió cada nota. */
            if ((profile.es_supervisor && !profile.is_admin) || profile._persona) {
                document.getElementById("notas-sub").textContent =
                    "Lo que anotaron sus profesores, con el nombre de quien escribió cada nota. Es de solo lectura: escribir y compartir sigue siendo de cada profesor.";
                NotasAlumno.montarLectura(document.getElementById("notas-body"), {
                    sb, alumnoId: studentId, supervisor: true,
                });
                return;
            }
            NotasAlumno.montarPanel(document.getElementById("notas-body"), {
                sb,
                alumnoId: studentId,
                profesorId: profile.id,
            });
        }

        /* Un título con su emoji, reescrito: el emoji va en un <span
           aria-hidden="true"> como en el HTML. Con textContent a secas el lector
           volvía a decir «gráfico con tendencia al alza, Cómo viene…» en cada
           título que la página cambiaba. El nombre (lo escribió una persona) va
           como texto, nunca como HTML. */
        function tituloConEmoji(id, emoji, texto) {
            const el = document.getElementById(id);
            if (!el) return;
            const icono = document.createElement("span");
            icono.setAttribute("aria-hidden", "true");
            icono.textContent = emoji;
            el.replaceChildren(icono, document.createTextNode(" " + texto));
        }

        async function renderNotasDelAlumno(studentId) {
            const cuantas = await NotasAlumno.montarLectura(
                document.getElementById("notas-alumno-body"), { sb, alumnoId: studentId });
            // Sin ninguna nota compartida el bloque ni aparece.
            document.getElementById("notas-alumno-report").classList.toggle("hidden", cuantas === 0);
        }

        /* Trofeos e insignias de la clase en vivo (js/trofeos.js). Se pinta con
           la misma lectura que Logros, en la voz de quien mira. */
        async function renderPremios(studentId, propio) {
            const caja = document.getElementById("premios-report");
            if (!window.Trofeos) return;
            if (propio) {
                document.getElementById("premios-sub").textContent = "Lo que ganaste en las clases en vivo, desde siempre.";
            }
            caja.classList.remove("hidden");
            await Trofeos.montarLectura(document.getElementById("premios-body"), {
                sb, alumnoId: studentId, quien: propio ? "alumno" : "profesor",
            });
        }

        async function renderDeberes(studentId, propio) {
            const cuerpo = document.getElementById("deberes-body");
            cuerpo.innerHTML = "";
            tituloConEmoji("deberes-title", "📋", "Tareas y exámenes");

            // Desde siempre, como el resto de los números de esta página. El
            // tope de arriba va un minuto adelante porque el filtro es `<`: sin
            // eso, una tarea puesta en este mismo instante quedaría fuera.
            const { data, error } = await sb.rpc("resumen_tareas_examenes", {
                p_alumno: studentId,
                p_desde: new Date(0).toISOString(),
                p_hasta: new Date(Date.now() + 60000).toISOString(),
            });
            if (error || !data) {
                cuerpo.innerHTML = '<p class="text-sm text-red-600 dark:text-red-400">No se pudieron cargar las tareas y los exámenes.</p>';
                document.getElementById("deberes-report").classList.remove("hidden");
                return;
            }

            const t = data.tareas || {}, e = data.examenes || {};
            const quien = propio ? "Tienes" : "Tiene";

            const filasT = [];
            if (Number(t.puestas) > 0) {
                filasT.push(filaDeber("Le pusieron", pluralES(Number(t.puestas), "tarea", "tareas")));
                filasT.push(filaDeber("Terminadas", `${Number(t.completadas) || 0} de ${Number(t.puestas)}`));
                if (Number(t.renglones) > 0) {
                    filasT.push(filaDeber("Renglones cumplidos",
                        `${Number(t.cumplidos) || 0} de ${Number(t.renglones)}`));
                }
            }
            if (Number(t.sin_hacer_hoy) > 0) {
                filasT.push(filaDeber("Se le pasó la fecha de",
                    pluralES(Number(t.sin_hacer_hoy), "tarea", "tareas"), true));
            }
            if (Number(t.pendientes) > 0) {
                filasT.push(filaDeber("Por hacer",
                    pluralES(Number(t.pendientes), "tarea", "tareas") +
                    (t.proxima_vence ? ` · la próxima vence el ${fechaCortaES(t.proxima_vence)}` : "")));
            }

            const filasE = [];
            if (Number(e.rendidos) > 0) {
                filasE.push(filaDeber("Rendidos", pluralES(Number(e.rendidos), "examen", "exámenes")));
                if (e.nota_media != null) {
                    filasE.push(filaDeber(Number(e.rendidos) > 1 ? "Nota promedio" : "Nota",
                        Number(e.nota_media).toFixed(2).replace(".", ",") + " de 10"));
                }
                if (e.mejor_nota != null && Number(e.rendidos) > 1) {
                    filasE.push(filaDeber("Mejor nota",
                        Number(e.mejor_nota).toFixed(2).replace(".", ",") + " de 10"));
                }
            }
            if (Number(e.sin_hacer_hoy) > 0) {
                filasE.push(filaDeber("Se le pasó la fecha de",
                    pluralES(Number(e.sin_hacer_hoy), "examen", "exámenes"), true));
            }
            if (Number(e.pendientes) > 0) {
                filasE.push(filaDeber("Por rendir",
                    pluralES(Number(e.pendientes), "examen", "exámenes") +
                    (e.proximo_vence ? ` · hasta el ${fechaCortaES(e.proximo_vence)}` : "")));
            }

            const grid = document.createElement("div");
            grid.className = "grid gap-6 sm:grid-cols-2";
            grid.append(
                bloqueDeberes("Tareas", filasT, propio ? "Todavía no te han puesto ninguna tarea." : "Todavía no le han puesto ninguna tarea."),
                bloqueDeberes("Exámenes", filasE, propio ? "Todavía no te han puesto ningún examen." : "Todavía no le han puesto ningún examen.")
            );
            cuerpo.appendChild(grid);

            // El aviso de lo atrasado va arriba y con todas las letras: es la
            // única línea de este bloque que pide hacer algo hoy.
            const atrasado = (Number(t.sin_hacer_hoy) || 0) + (Number(e.sin_hacer_hoy) || 0);
            if (atrasado > 0) {
                const aviso = document.createElement("p");
                aviso.className = "mb-4 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-sm font-medium";
                aviso.textContent = `${quien} ${pluralES(atrasado, "entrega vencida", "entregas vencidas")} sin hacer.`;
                cuerpo.insertBefore(aviso, grid);
            }
            document.getElementById("deberes-report").classList.remove("hidden");
        }

        /* ---------------- Acceso a la cuenta ----------------
           Reenviar a UN alumno el enlace para crear o cambiar su contraseña,
           a pedido de quien coordina o administra — no del propio alumno, que
           ya tiene su "¿Olvidaste tu contraseña?" en login.html. Existe para
           cuando una familia dice que el correo de bienvenida nunca llegó o
           que ya no encuentra la contraseña: sin esto, la única salida era
           pedirle a alguien de sistemas que la reseteara a mano.

           La Edge Function reenviar-acceso decide a quién se le puede mandar
           (soy_coordinador() y que ese alumno sea suyo) y a dónde sale el
           correo (correo_de_contacto(), la misma regla que usan los informes
           a la casa): acá solo se pinta el botón y se dice qué contestó. */
        const FUNCION_ACCESO = `${window.SUPABASE_URL}/functions/v1/reenviar-acceso`;

        function esCoordinadorOAdmin() {
            return !!(profile && (profile.es_coordinador || profile.es_supervisor || profile.is_admin));
        }

        function renderAcceso(studentId, nombreAlumno) {
            const card = document.getElementById("acceso-report");
            const alumno = teacherData.resumenPorAlumno[studentId] || {};
            const coordina = esCoordinadorOAdmin();
            /* A un alumno que entra con usuario de la Academia también su
               profesor le puede poner la contraseña: es quien lo tiene en la
               clase y se la puede dar. correos-alumno vuelve a comprobar que
               sea su profesor (soy_profesor_de) y que de verdad tenga usuario. */
            const conUsuario = UsuarioAlumno.esInterno(alumno.email);
            const clave = document.getElementById("acceso-clave");
            clave.innerHTML = "";
            if (conUsuario) {
                ContrasenaAlumno.montar(clave, { alumnoId: studentId, nombre: nombreAlumno, usuario: () => alumno.email });
            }
            if (!coordina && !conUsuario) { card.classList.add("hidden"); return; }
            card.classList.remove("hidden");
            // Reenviar el enlace sigue siendo de coordinación (reenviar-acceso
            // pide la función «acceso»): al profesor se le vería y fallaría.
            document.getElementById("acceso-enlace").hidden = !coordina;
            if (!coordina) return;
            document.getElementById("acceso-info").textContent =
                `Por si la familia dice que el correo de bienvenida nunca llegó o que ya no encuentra ` +
                `la contraseña. Si todavía no ha entrado nunca, le llega su usuario con una contraseña provisional ` +
                `nueva; si ya entró, un enlace para crear una contraseña nueva.`;

            const btn = document.getElementById("acceso-reenviar");
            const msg = document.getElementById("acceso-msg");
            msg.textContent = "";
            btn.disabled = false;
            btn.textContent = "Reenviar el acceso";
            btn.onclick = async () => {
                if (!(await Avisos.confirmar(`Si todavía no ha entrado nunca, le llega su usuario con una contraseña provisional nueva y la de antes deja de servir. Si ya entró, le llega un enlace para crear una contraseña nueva.`, { titulo: `¿Reenviarle el acceso a ${nombreAlumno}?`, aceptar: "Reenviar el acceso" }))) return;
                btn.disabled = true;
                btn.textContent = "Enviando…";
                msg.textContent = "";
                try {
                    // El token se pide fresco, no del `session` guardado al cargar la
                    // página: ese es una foto de un solo momento y el access_token
                    // expira. Misma razón que llamarInformes() más abajo.
                    const { data: fresca } = await sb.auth.getSession();
                    if (!fresca.session) { window.location.href = "login.html"; return; }
                    const res = await fetch(FUNCION_ACCESO, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            "Authorization": `Bearer ${fresca.session.access_token}`,
                            "apikey": window.SUPABASE_ANON_KEY,
                        },
                        body: JSON.stringify({ alumno_id: studentId }),
                    });
                    const r = await res.json().catch(() => ({}));
                    if (!res.ok || r.error) throw new Error(r.error || "No se pudo enviar");
                    msg.textContent = r.modo === "provisional"
                        ? `Le salió su usuario con una contraseña provisional nueva a ${r.correo_destino}.`
                        : `Le salió el enlace para crear una contraseña nueva a ${r.correo_destino}.`;
                    msg.className = "text-sm mt-3 text-green-700 dark:text-green-400";
                } catch (err) {
                    msg.textContent = err.message;
                    msg.className = "text-sm mt-3 text-red-600 dark:text-red-400";
                } finally {
                    btn.disabled = false;
                    btn.textContent = "Reenviar el acceso";
                }
            };
        }

        /* ---------------- Informes a la casa ----------------
           A quién se le manda el informe de este alumno, cada cuánto y a qué
           hora. El envío automático lo hace pg_cron, cada hora, llamando a la
           Edge Function informes-encargados: cada encargado recibe el suyo
           solo en SU hora (y, si es semanal, en SU día), no todos a las 7 de
           la mañana. Acá solo se decide eso, más los dos botones de "ahora
           mismo".

           El HTML del informe NO se arma en esta página: lo devuelve la misma
           función que manda el correo (acción "vista_previa"). Así lo que se ve
           en pantalla, lo que se descarga y lo que le llega a la casa son
           exactamente lo mismo; si estuviera escrito dos veces, se irían
           separando. */
        const FUNCION_INFORMES = `${window.SUPABASE_URL}/functions/v1/informes-encargados`;
        const FRECUENCIAS = { diario: "todos los días", semanal: "cada semana", mensual: "cada mes", anual: "cada año" };
        const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
        let encargadoAlumno = null;   // el alumno que se está mirando

        // "7:00 a. m.", "1:00 p. m." — la hora es siempre la de Costa Rica,
        // que es la que usa la Edge Function para decidir a quién le toca.
        function horaLabel(h) {
            const h12 = h % 12 === 0 ? 12 : h % 12;
            return `${h12}:00 ${h < 12 ? "a. m." : "p. m."}`;
        }
        function horasOptionsHTML(seleccionada) {
            return Array.from({ length: 24 }, (_, h) =>
                `<option value="${h}"${h === seleccionada ? " selected" : ""}>${horaLabel(h)}</option>`).join("");
        }
        // NULL (el valor "") sigue siendo "el día que caiga", como se comportaba
        // esto antes de que existiera la columna: no todo el mundo necesita fijar
        // uno.
        function diasOptionsHTML(seleccionado) {
            const suelto = `<option value=""${seleccionado == null ? " selected" : ""}>El día que caiga</option>`;
            return suelto + DIAS_SEMANA.map((d, i) =>
                `<option value="${i}"${i === seleccionado ? " selected" : ""}>${d.charAt(0).toUpperCase() + d.slice(1)}</option>`).join("");
        }

        async function llamarInformes(cuerpo) {
            // El token se pide fresco en cada llamada, no del `session` que se
            // guardó al cargar la página: ese es una foto de un solo momento y
            // el access_token expira (una hora). sb lo renueva solo por dentro
            // mientras la pestaña sigue abierta, pero la variable `session`
            // nunca se entera del renuevo. Con el token viejo, la función
            // respondía "Token inválido" sin ninguna otra pista.
            const { data: fresca } = await sb.auth.getSession();
            if (!fresca.session) { window.location.href = "login.html"; return; }
            const res = await fetch(FUNCION_INFORMES, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${fresca.session.access_token}`,
                    "apikey": window.SUPABASE_ANON_KEY,
                },
                body: JSON.stringify(cuerpo),
            });
            const r = await res.json().catch(() => ({}));
            if (!res.ok || r.error) throw new Error(r.error || "No se pudo completar");
            return r;
        }

        /* «Sus aperturas» (js/analisis-alumno.js): igual que el mensaje a la
           casa, se pide recién cuando se abre, una vez por alumno. Escribir
           (poner sus usuarios, volver a analizar) es de quien le da clase o
           administra; «Ver como» y quien supervisa solo miran. */
        var aperturasPendiente = null, aperturasMontado = null;
        function montarAperturasAlumno() {
            const caja = document.getElementById("aperturas-alumno-report");
            if (!window.AnalisisAlumno || !aperturasPendiente || !caja.open) return;
            if (aperturasMontado === aperturasPendiente.id) return;
            aperturasMontado = aperturasPendiente.id;
            AnalisisAlumno.montarProfe(document.getElementById("aperturas-alumno-cuerpo"), {
                sb, alumnoId: aperturasPendiente.id, nombre: aperturasPendiente.nombre,
                puedeEscribir: !profile._persona && (profile.is_admin || profile.role === "profesor"),
            }).catch((e) => console.error(e));
            // Su estilo y la apertura sugerida (la prueba la hace el alumno; acá se mira).
            // Su profe (o quien administra) dice si coincide con lo que ve; «Ver
            // como» y quien supervisa solo miran. Quién escribe lo decide la RLS.
            if (window.EstiloTarjeta) EstiloTarjeta.montarProfe(document.getElementById("estilo-alumno-cuerpo"), {
                sb, alumnoId: aperturasPendiente.id, nombre: aperturasPendiente.nombre, yo: profile.id,
                puedeEscribir: !profile._persona && (profile.is_admin || profile.role === "profesor"),
            }).catch((e) => console.error(e));
        }
        document.getElementById("aperturas-alumno-report").addEventListener("toggle", montarAperturasAlumno);
        var mensajeCasaPendiente = null, mensajeCasaMontado = null;   // var: renderStudentDetail está más arriba
        function montarMensajeCasa() {
            const caja = document.getElementById("encargados-report");
            if (!window.PlantillasCasa || !mensajeCasaPendiente || !caja.open) return;
            if (mensajeCasaMontado === mensajeCasaPendiente.id) return;
            mensajeCasaMontado = mensajeCasaPendiente.id;
            PlantillasCasa.montar(document.getElementById("mensaje-casa"), {
                sb, alumno: mensajeCasaPendiente, yo: session.user.id,
                llamar: llamarInformes, soloLectura: !!profile._persona,
            }).catch((e) => console.error(e));
        }
        document.getElementById("encargados-report").addEventListener("toggle", montarMensajeCasa);

        async function renderEncargados(studentId, nombreAlumno) {
            encargadoAlumno = { id: studentId, nombre: nombreAlumno };
            pintarParaTodos();
            document.getElementById("encargados-report").classList.remove("hidden");
            document.getElementById("enc-msg").textContent = "";
            document.getElementById("enc-ver-msg").textContent = "";
            const caja = document.getElementById("encargados-lista");
            caja.innerHTML = '<p class="text-sm text-brand-450 dark:text-brand-350">Cargando…</p>';

            const { data, error } = await sb.from("encargados")
                .select("*").eq("student_id", studentId).order("created_at");
            if (error) {
                caja.innerHTML = '<p class="text-sm text-red-600 dark:text-red-400">No se pudo cargar: ' + escVis(error.message) + "</p>";
                return;
            }
            caja.innerHTML = "";
            if (!(data || []).length) {
                caja.innerHTML = '<p class="text-sm text-brand-450 dark:text-brand-350">Todavía no hay nadie apuntado. Agrega un correo abajo y el informe empieza a salir solo.</p>';
                return;
            }

            // La página de la familia: cuáles encargados tienen su enlace
            // encendido (el enlace en sí se pide al abrir su cajita).
            const { data: enlaces } = await sb.rpc("familia_enlaces_de", { p_alumno: studentId });
            const conEnlace = new Map((enlaces || []).map((x) => [x.encargado_id, x]));

            data.forEach((e) => {
                const fila = document.createElement("div");
                fila.className = "flex flex-wrap items-center gap-2 border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2";

                // Con nodos y textContent, no con innerHTML: el nombre y el correo
                // los escribe una persona y no tienen por qué pasar por el parser.
                const quien = document.createElement("div");
                quien.className = "flex-1 min-w-[12rem]";
                const titulo = document.createElement("p");
                titulo.className = "text-sm font-medium text-brand-700 dark:text-brand-200";
                titulo.textContent = e.nombre || e.email;
                const detalle = document.createElement("p");
                detalle.className = "text-xs text-brand-450 dark:text-brand-350";
                detalle.textContent = (e.nombre ? e.email + " · " : "") + (e.ultimo_envio_at
                    ? "último envío el " + HoraCR.fecha(e.ultimo_envio_at, { day: "2-digit", month: "short", year: "numeric" })
                    : "todavía sin mandar");
                quien.append(titulo, detalle);

                const frec = document.createElement("select");
                frec.className = "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                frec.setAttribute("aria-label", "Cada cuánto se le manda a " + (e.nombre || e.email));
                frec.innerHTML = Object.keys(FRECUENCIAS).map((f) =>
                    `<option value="${f}"${e.frecuencia === f ? " selected" : ""}>${FRECUENCIAS[f]}</option>`).join("");
                // Cambiar la frecuencia puede sumar o quitar el selector de día (solo
                // aplica a "semanal"), así que la fila se vuelve a pintar entera en vez
                // de parchar un pedazo del DOM.
                frec.addEventListener("change", async () => {
                    const { error } = await sb.from("encargados").update({ frecuencia: frec.value }).eq("id", e.id);
                    if (error) { Avisos.avisar("No se pudo cambiar: " + error.message, { tipo: "error" }); frec.value = e.frecuencia; return; }
                    renderEncargados(studentId, nombreAlumno);
                });

                const hora = document.createElement("select");
                hora.className = "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                hora.setAttribute("aria-label", "A qué hora se le manda a " + (e.nombre || e.email));
                hora.innerHTML = horasOptionsHTML(e.hora_envio ?? 7);
                hora.addEventListener("change", async () => {
                    const { error } = await sb.from("encargados").update({ hora_envio: Number(hora.value) }).eq("id", e.id);
                    if (error) { Avisos.avisar("No se pudo cambiar: " + error.message, { tipo: "error" }); hora.value = e.hora_envio ?? 7; return; }
                    e.hora_envio = Number(hora.value);
                });

                // El día solo importa con frecuencia semanal: con las demás sería un
                // control que no hace nada.
                let dia = null;
                if (e.frecuencia === "semanal") {
                    dia = document.createElement("select");
                    dia.className = "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                    dia.setAttribute("aria-label", "Qué día se le manda a " + (e.nombre || e.email));
                    dia.innerHTML = diasOptionsHTML(e.dia_semana ?? null);
                    dia.addEventListener("change", async () => {
                        const valor = dia.value === "" ? null : Number(dia.value);
                        const { error } = await sb.from("encargados").update({ dia_semana: valor }).eq("id", e.id);
                        if (error) { Avisos.avisar("No se pudo cambiar: " + error.message, { tipo: "error" }); dia.value = e.dia_semana ?? ""; return; }
                        e.dia_semana = valor;
                    });
                }

                const activo = document.createElement("label");
                activo.className = "flex items-center gap-1.5 text-xs text-brand-600 dark:text-brand-300";
                const activoInput = document.createElement("input");
                activoInput.type = "checkbox"; activoInput.checked = !!e.activo;
                activoInput.className = "rounded border-brand-300 text-accent-500 focus:ring-accent-400";
                activoInput.addEventListener("change", async () => {
                    const { error } = await sb.from("encargados").update({ activo: activoInput.checked }).eq("id", e.id);
                    if (error) { Avisos.avisar("No se pudo cambiar: " + error.message, { tipo: "error" }); activoInput.checked = !activoInput.checked; }
                });
                activo.append(activoInput, document.createTextNode("activo"));

                const ahora = document.createElement("button");
                ahora.type = "button"; ahora.textContent = "Enviar ahora";
                ahora.className = "text-xs bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200 font-semibold px-3 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                ahora.addEventListener("click", async () => {
                    if (!(await Avisos.confirmar(`Sale ahora mismo, aparte de los envíos programados.`, { titulo: `¿Mandarle el informe de ${nombreAlumno} a ${e.email}?`, aceptar: "Mandar ahora" }))) return;
                    ahora.disabled = true; ahora.textContent = "Enviando…";
                    try {
                        await llamarInformes({ action: "enviar_ahora", encargado_id: e.id });
                        ahora.textContent = "¡Enviado!";
                        setTimeout(() => renderEncargados(studentId, nombreAlumno), 1200);
                    } catch (err) {
                        Avisos.avisar("No se pudo enviar: " + err.message, { tipo: "error" });
                        ahora.disabled = false; ahora.textContent = "Enviar ahora";
                    }
                });

                const quitar = document.createElement("button");
                quitar.type = "button"; quitar.textContent = "✕";
                quitar.setAttribute("aria-label", "Quitar a " + (e.nombre || e.email));
                quitar.className = "text-brand-500 dark:text-brand-300 hover:text-red-600 px-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                /* Quitar el encargado que uno mismo apuntó no se pregunta: se
                   quita y el mensaje ofrece «Deshacer», que lo vuelve a
                   insertar tal cual (mismo id, frecuencia, hora, día y último
                   envío, así el próximo informe sale cuando tocaba). De esa
                   fila no cuelga nada y quitarla no manda ningún correo. La
                   política de insert exige creado_por = auth.uid(): el que
                   apuntó OTRA persona no se podría devolver igual, así que ahí
                   se pregunta antes, como siempre. */
                quitar.addEventListener("click", async () => {
                    const mio = e.creado_por === profile.id;
                    if (!mio && !(await Avisos.confirmar(`Deja de recibir los informes de ${nombreAlumno}. Lo apuntó otra persona, así que no se puede deshacer.`, { titulo: `¿Quitar a ${e.email}?`, aceptar: "Quitar", peligro: true }))) return;
                    const { error } = await sb.from("encargados").delete().eq("id", e.id);
                    if (error) { Avisos.avisar("No se pudo quitar: " + error.message, { tipo: "error" }); return; }
                    renderEncargados(studentId, nombreAlumno);
                    const fila = Object.assign({}, e);
                    Avisos.avisar(`${e.email} ya no recibe los informes de ${nombreAlumno}.`, !mio ? {} : {
                        deshacer: async () => {
                            const { error: eVolver } = await sb.from("encargados").insert(fila);
                            if (eVolver) throw eVolver;
                            Avisos.avisar(`${e.email} vuelve a recibir los informes.`);
                            if (encargadoAlumno && encargadoAlumno.id === studentId) renderEncargados(studentId, nombreAlumno);
                        },
                    });
                });

                const partes = [quien, frec, hora];
                if (dia) partes.push(dia);
                partes.push(activo, ahora, quitar);
                fila.append(...partes);
                caja.appendChild(fila);
                caja.appendChild(cajaFamilia(e, conEnlace.get(e.id), studentId, nombreAlumno));
            });
        }

        /* La página de la familia de UN encargado (familia.html#t=…): lo
           que le llega por correo, en una página que abre sin cuenta. Está
           apagada hasta que quien le da clase la enciende aquí; el enlace se
           copia para mandárselo, se cambia (el anterior deja de servir) o se
           apaga. Quién puede lo decide la base (familia_enlace*). Ver «La
           página de la familia» en docs/decisiones/informes.md. */
        function cajaFamilia(e, enlace, studentId, nombreAlumno) {
            const quien = e.nombre || e.email;
            const BOTON = "text-xs font-semibold border border-brand-200 dark:border-brand-700 rounded-lg px-2.5 py-1 hover:bg-brand-50 dark:hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            const det = document.createElement("details");
            det.className = "enc-familia text-xs border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2 mb-1";
            const sum = document.createElement("summary");
            sum.className = "cursor-pointer text-brand-600 dark:text-brand-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
            sum.textContent = "Página de la familia de " + quien + ": " + (enlace
                ? "encendida" + (enlace.visto_at ? " (la abrió el " + HoraCR.fecha(enlace.visto_at, { day: "numeric", month: "short" }) + ")" : " (todavía no la abre)")
                : "apagada");
            const cuerpo = document.createElement("div");
            cuerpo.className = "mt-2 space-y-2";
            const nota = document.createElement("p");
            nota.className = "text-brand-600 dark:text-brand-300";
            nota.textContent = "Con este enlace, y sin cuenta, " + quien + " ve la próxima clase, la práctica, las tareas, la asistencia y los pagos de " + nombreAlumno + ", y puede avisar una ausencia. Quien tenga el enlace ve lo mismo: mándaselo solo a esa persona.";
            const campo = document.createElement("input");
            campo.type = "text"; campo.readOnly = true; campo.hidden = true;
            campo.setAttribute("aria-label", "Enlace de la página de la familia de " + quien);
            campo.className = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            const botones = document.createElement("div");
            botones.className = "flex flex-wrap gap-2";
            const boton = (texto, alHacer) => {
                const b = document.createElement("button");
                b.type = "button"; b.className = BOTON; b.textContent = texto;
                b.addEventListener("click", alHacer);
                return b;
            };
            const pedir = async (renovar) => {
                const { data, error } = await sb.rpc("familia_enlace", { p_encargado: e.id, p_renovar: !!renovar });
                if (error || !data || !data.token) { Avisos.avisar("No se pudo preparar el enlace: " + ((error && error.message) || "sin respuesta"), { tipo: "error" }); return null; }
                campo.value = location.origin + "/familia.html#t=" + data.token;
                campo.hidden = false;
                return campo.value;
            };
            const copiar = boton(enlace ? "Copiar el enlace" : "Encender y copiar el enlace", async () => {
                const url = await pedir(false);
                if (!url) return;
                try { await navigator.clipboard.writeText(url); Avisos.avisar("Enlace copiado. Mándaselo a " + quien + "."); }
                catch (x) { campo.focus(); campo.select(); Avisos.avisar("El enlace está en el recuadro: cópialo de ahí.", { tipo: "info" }); }
                if (!enlace) renderEncargados(studentId, nombreAlumno);
            });
            botones.append(copiar);
            if (enlace) {
                botones.append(
                    boton("Cambiar el enlace", async () => {
                        if (!(await Avisos.confirmar("El enlace que " + quien + " tiene ahora deja de servir, y hay que mandarle el nuevo.", { titulo: "¿Cambiar el enlace?", aceptar: "Cambiar el enlace" }))) return;
                        if (await pedir(true)) Avisos.avisar("Enlace cambiado. El anterior ya no abre nada.");
                    }),
                    boton("Apagar la página", async () => {
                        if (!(await Avisos.confirmar(quien + " deja de poder abrir la página. Los informes por correo siguen llegando igual.", { titulo: "¿Apagar la página de la familia?", aceptar: "Apagar la página", peligro: true }))) return;
                        const { error } = await sb.rpc("familia_enlace_apagar", { p_encargado: e.id });
                        if (error) { Avisos.avisar("No se pudo apagar: " + error.message, { tipo: "error" }); return; }
                        Avisos.avisar("Página apagada: el enlace ya no abre nada.");
                        renderEncargados(studentId, nombreAlumno);
                    }));
            }
            cuerpo.append(nota, campo, botones);
            det.append(sum, cuerpo);
            return det;
        }

        // La hora y el día del formulario de "agregar" se arman una sola vez; el
        // día solo tiene sentido con frecuencia semanal, así que se esconde con
        // cualquier otra (mismo criterio que la fila de cada encargado ya
        // guardado).
        document.getElementById("enc-hora").innerHTML = horasOptionsHTML(7);
        document.getElementById("enc-dia").innerHTML = diasOptionsHTML(null);
        function actualizarCajaDia() {
            const esSemanal = document.getElementById("enc-frecuencia").value === "semanal";
            document.getElementById("enc-dia-caja").classList.toggle("hidden", !esSemanal);
        }
        document.getElementById("enc-frecuencia").addEventListener("change", actualizarCajaDia);
        actualizarCajaDia();

        /* «El mismo día y hora para todos»: cambiar la hora del informe alumno
           por alumno, con veinte alumnos, eran cuarenta selectores. Lo pidió el
           dueño para la profe Pame. Toca a los encargados de los alumnos que el
           informe muestra (el filtro de grupo los acota) y a los que quien mira
           les da clase; quién puede escribir lo decide la RLS de encargados.
           El día solo se le pone a los que reciben el informe cada semana: con
           otra frecuencia no significa nada. Ver «El mismo día y hora para
           todos» en docs/decisiones/informes.md. */
        function alumnosParaTodos() {
            if (!teacherData) return [];
            const s = teacherData.planEscribible;
            return filteredStudents().filter((a) => !s || s.has(a.id));
        }
        function pintarParaTodos() {
            const caja = document.getElementById("enc-todos");
            const puede = !profile._persona && (profile.is_admin || profile.role === "profesor");
            const n = puede ? alumnosParaTodos().length : 0;
            caja.classList.toggle("hidden", n < 2);
            document.getElementById("enc-todos-ayuda").textContent =
                `Se les cambia a todos los encargados de tus ${n} alumnos del informe (el filtro de grupo de arriba los acota). El día solo cuenta para quienes lo reciben cada semana.`;
        }
        document.getElementById("enc-todos-dia").innerHTML = diasOptionsHTML(1);
        document.getElementById("enc-todos-hora").innerHTML = horasOptionsHTML(13);
        document.getElementById("enc-todos-aplicar").addEventListener("click", async () => {
            const btn = document.getElementById("enc-todos-aplicar");
            const msg = document.getElementById("enc-todos-msg");
            const ids = alumnosParaTodos().map((a) => a.id);
            if (!ids.length) return;
            const diaValor = document.getElementById("enc-todos-dia").value;
            const dia = diaValor === "" ? null : Number(diaValor);
            const hora = Number(document.getElementById("enc-todos-hora").value);
            const cuando = (dia == null ? "el día que caiga" : "los " + DIAS_SEMANA[dia]) + " a las " + horaLabel(hora);
            if (!(await Avisos.confirmar(`A los encargados de tus ${ids.length} alumnos les va a llegar el informe ${cuando}. Los que lo reciben todos los días, cada mes o cada año solo cambian la hora.`,
                { titulo: "¿Cambiar el día y la hora a todos?", aceptar: "Cambiarlo a todos" }))) return;
            btn.disabled = true;
            msg.textContent = "Guardando…"; msg.className = "text-xs w-full text-brand-500 dark:text-brand-300";
            try {
                // De cien en cien: los id van en la dirección del pedido.
                let cambiados = 0;
                for (let i = 0; i < ids.length; i += 100) {
                    const tanda = ids.slice(i, i + 100);
                    const r1 = await sb.from("encargados").update({ hora_envio: hora }).in("student_id", tanda).select("id");
                    if (r1.error) throw r1.error;
                    cambiados += (r1.data || []).length;
                    const r2 = await sb.from("encargados").update({ dia_semana: dia }).in("student_id", tanda).eq("frecuencia", "semanal").select("id");
                    if (r2.error) throw r2.error;
                }
                msg.textContent = cambiados
                    ? `Listo: ${cambiados === 1 ? "1 encargado" : cambiados + " encargados"} ahora lo reciben ${cuando}` + (cuando.endsWith(".") ? "" : ".")
                    : "Ninguno de esos alumnos tiene todavía a alguien apuntado.";
                msg.className = "text-xs w-full text-green-700 dark:text-green-400";
                if (encargadoAlumno) renderEncargados(encargadoAlumno.id, encargadoAlumno.nombre);
            } catch (e) {
                msg.textContent = "No se pudo cambiar: " + e.message;
                msg.className = "text-xs w-full text-red-600 dark:text-red-400";
            } finally {
                btn.disabled = false;
            }
        });

        document.getElementById("enc-agregar").addEventListener("click", async () => {
            if (!encargadoAlumno) return;
            const btn = document.getElementById("enc-agregar");
            const msg = document.getElementById("enc-msg");
            const email = document.getElementById("enc-email").value.trim();
            const nombre = document.getElementById("enc-nombre").value.trim();
            if (!email) { msg.textContent = "Escribe el correo."; msg.className = "text-xs w-full text-red-600 dark:text-red-400"; return; }
            btn.disabled = true;
            msg.textContent = "Guardando…"; msg.className = "text-xs w-full text-brand-500 dark:text-brand-300";
            const frecuencia = document.getElementById("enc-frecuencia").value;
            const diaValor = document.getElementById("enc-dia").value;
            const { error } = await sb.from("encargados").insert({
                student_id: encargadoAlumno.id,
                nombre: nombre || null,
                email,
                frecuencia,
                hora_envio: Number(document.getElementById("enc-hora").value),
                dia_semana: frecuencia === "semanal" && diaValor !== "" ? Number(diaValor) : null,
                creado_por: profile.id,
            });
            btn.disabled = false;
            if (error) {
                msg.textContent = error.code === "23505"
                    ? "Ese correo ya está apuntado para este alumno."
                    : "No se pudo guardar: " + error.message;
                msg.className = "text-xs w-full text-red-600 dark:text-red-400";
                return;
            }
            document.getElementById("enc-email").value = "";
            document.getElementById("enc-nombre").value = "";
            msg.textContent = "";
            renderEncargados(encargadoAlumno.id, encargadoAlumno.nombre);
        });

        // Ver y descargar piden el MISMO HTML que sale por correo.
        async function informeHtmlDelAlumno() {
            return (await llamarInformes({
                action: "vista_previa",
                student_id: encargadoAlumno.id,
                frecuencia: document.getElementById("enc-ver-frecuencia").value,
            })).html;
        }

        document.getElementById("enc-ver").addEventListener("click", async () => {
            const msg = document.getElementById("enc-ver-msg");
            msg.textContent = "Armando…"; msg.className = "text-xs text-brand-500 dark:text-brand-300";
            try {
                const html = await informeHtmlDelAlumno();
                // En una pestaña aparte, escrito con Blob: así no hereda nada de
                // esta página y se ve tal cual le va a llegar a la casa.
                const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
                window.open(url, "_blank", "noopener");
                setTimeout(() => URL.revokeObjectURL(url), 30000);
                msg.textContent = "";
            } catch (err) {
                msg.textContent = err.message; msg.className = "text-xs text-red-600 dark:text-red-400";
            }
        });

        document.getElementById("enc-descargar").addEventListener("click", async () => {
            const msg = document.getElementById("enc-ver-msg");
            msg.textContent = "Armando…"; msg.className = "text-xs text-brand-500 dark:text-brand-300";
            try {
                const html = await informeHtmlDelAlumno();
                const a = document.createElement("a");
                a.href = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
                const limpio = (encargadoAlumno.nombre || "alumno").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
                    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
                a.download = `informe-${limpio}-${document.getElementById("enc-ver-frecuencia").value}.html`;
                document.body.appendChild(a); a.click(); document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                msg.textContent = "";
            } catch (err) {
                msg.textContent = err.message; msg.className = "text-xs text-red-600 dark:text-red-400";
            }
        });

        const TOPIC_LABELS = {
            inactivos: "😴 Sin entrenar en los últimos 4 días",
            asignaciones: "🚩 Asignaciones — precisión por alumno",
            asistencia: "🏫 Asistencia y tiempo en la plataforma",
            "4x4": "🧩 4×4 — ejercicios resueltos",
            aprender: "🎓 Lecciones de Aprender completadas",
            coordenadas: "⚡ Coordenadas — mejor puntuación",
            practicar: "🏆 Practicar — series completadas",
            mates: "♚ Mates resueltos",
            tactica: "⚔️ Táctica — posiciones resueltas",
            diagnostico: "🧭 Diagnóstico de nivel — resumen y gráficos del grupo",
            "diagnostico-publico": "🌐 Diagnósticos de nivel del público — quiénes lo hicieron y a quién falta atender",
            arbitraje: "⚖️ Exámenes de arbitraje del público — quiénes lo hicieron y a quién falta responder",
            concentracion: "🧠 Concentración — ejercicios resueltos",
            temas: "🗂️ Ejercicios por tema — resueltos y cuántos sin error ni pista",
            visualizacion: "👁️ Visualización — ejercicios resueltos",
            tipos: "🧩 Habilidades — ejercicios con estrellas",
            aperturas: "📖 Aperturas — líneas estudiadas (firmes: aguantan tres semanas sin repasar)",
            precision: "🎯 Precisión posicional — porcentaje de la última ronda",
            cursos: "🏛️ Cursos — temas estudiados por alumno",
            estilo: "🎭 Prueba de estilo — el estilo de cada uno y si la prueba funciona",
            campeon: "🏆 Campeón mundial de cada uno — el test de 30 preguntas",
        };

        // Un solo tema/actividad elegido en el segundo filtro: cuánto ha hecho CADA alumno
        // en ese apartado puntual, ordenado de mayor a menor — en vez de las tres tablas
        // completas del resumen general.
        function renderTopicReport(topic) {
            document.getElementById("topic-report-title").textContent = TOPIC_LABELS[topic] || "Detalle";
            const body = document.getElementById("topic-report-body");
            body.innerHTML = "";
            if (topic === "diagnostico") {
                const alumnos = document.createElement("div");
                alumnos.innerHTML = '<h3 class="font-serif font-bold text-brand-800 dark:text-white mb-3">Alumnos registrados</h3>';
                const cajaAlumnos = document.createElement("div"); alumnos.appendChild(cajaAlumnos);
                renderDiagnosticosClase(cajaAlumnos);
                if (!veVisitantes()) {
                    // Los visitantes no son alumnos de nadie: son de administración
                    // (o de quien supervisa, los de su enlace).
                    body.append(alumnos);
                    document.getElementById("topic-report").classList.remove("hidden");
                    return;
                }
                const visitantes = document.createElement("div");
                visitantes.className = "mt-8 border-t border-brand-100 dark:border-brand-800 pt-6";
                visitantes.innerHTML = '<h3 class="font-serif font-bold text-brand-800 dark:text-white mb-1">🌐 Visitantes (diagnóstico público, fuera del panel)</h3><p class="text-xs text-brand-450 dark:text-brand-350 mb-3">Aparte de los alumnos y sin entrar en los promedios de la clase.</p>';
                const cajaVis = document.createElement("div"); visitantes.appendChild(cajaVis);
                renderDiagnosticosVisitantes(cajaVis);
                body.append(alumnos, visitantes);
                document.getElementById("topic-report").classList.remove("hidden");
                return;
            }
            // El estilo de cada alumno y la salud de la prueba (js/estilo-tarjeta.js).
            if (topic === "estilo") {
                if (window.EstiloTarjeta) EstiloTarjeta.montarClase(body, {
                    sb, alumnos: filteredStudents().map((s) => ({ id: s.id, nombre: s.full_name || s.email || "Sin nombre" })),
                }).catch((e) => { console.error(e); body.textContent = "No se pudo cargar la prueba de estilo."; });
                document.getElementById("topic-report").classList.remove("hidden");
                return;
            }
            // Qué campeón mundial le tocó a cada uno (js/estilo-campeon-clase.js).
            if (topic === "campeon") {
                if (window.EstiloCampeonClase) EstiloCampeonClase.montar(body, {
                    sb, alumnos: filteredStudents().map((s) => ({ id: s.id, nombre: s.full_name || s.email || "Sin nombre" })),
                }).catch((e) => { console.error(e); body.textContent = "No se pudo cargar el test de los campeones."; });
                document.getElementById("topic-report").classList.remove("hidden");
                return;
            }
            if (topic === "cursos") {
                renderCursosClase(body);
                document.getElementById("topic-report").classList.remove("hidden");
                return;
            }
            /* El diagnóstico público, SOLO. Ya sale dentro del tema "diagnostico"
               (debajo de los alumnos) y en el resumen general, pero ahí es un
               apartado al que hay que bajar; acá es la pregunta entera, igual
               que con los exámenes de arbitraje del público. Son contactos para
               invitar a Academia, así que se consultan seguido. */
            if (topic === "diagnostico-publico") {
                renderDiagnosticosVisitantes(body);
                document.getElementById("topic-report").classList.remove("hidden");
                return;
            }
            if (topic === "arbitraje") {
                renderArbitrajesPublicos(body);
                document.getElementById("topic-report").classList.remove("hidden");
                return;
            }
            // Misma lista que cuenta panel_profesor() en Tu semana (clases.html):
            // alumnos sin ninguna fila de training_progress en los últimos 4 días.
            // Ya viene ordenada por quien lleva más tiempo sin entrenar primero.
            // Cada fila trae un botón para mandarle a la casa, con un clic, una
            // invitación a practicar (acción "invitar_practicar" de la Edge
            // Function) — no es el informe programado, es un empujón puntual.
            if (topic === "inactivos") {
                // Del grupo elegido, como el número de su pregunta: sin esto,
                // «3 sin entrenar» en 7A abría la lista de todos los grupos.
                const dentro = new Set(filteredStudents().map((x) => x.id));
                const inactivos = (teacherData.inactivos || []).filter((x) => dentro.has(x.id));
                if (!inactivos.length) {
                    body.innerHTML = '<p class="text-brand-450 dark:text-brand-350 text-sm">Nadie: toda la clase entrenó en los últimos 4 días. 🎉</p>';
                } else {
                    const hoy = Date.now();
                    inactivos.forEach((s) => {
                        const nombre = s.full_name || s.email;
                        const cuando = s.ultima_actividad
                            ? (() => {
                                const dias = Math.max(1, Math.round((hoy - new Date(s.ultima_actividad).getTime()) / 86400000));
                                return `Hace ${dias} ${dias === 1 ? "día" : "días"}`;
                              })()
                            : "Nunca entrenó";
                        const row = document.createElement("div");
                        row.className = "flex items-center justify-between gap-3 text-sm border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2";
                        row.innerHTML = `<span class="font-medium text-brand-700 dark:text-brand-200">${escVis(nombre)}${s.grupo ? ` <span class="text-brand-450 dark:text-brand-350 font-normal">· ${escVis(s.grupo)}</span>` : ""}</span>`;

                        const der = document.createElement("div");
                        der.className = "flex items-center gap-3 shrink-0";
                        const cuandoSpan = document.createElement("span");
                        cuandoSpan.className = "text-red-600 dark:text-red-400";
                        cuandoSpan.textContent = cuando;

                        const invitar = document.createElement("button");
                        invitar.type = "button";
                        invitar.textContent = "✉️ Invitar a practicar";
                        invitar.className = "text-xs whitespace-nowrap bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200 font-semibold px-3 py-1.5 rounded-lg hover:bg-brand-200 dark:hover:bg-brand-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                        invitar.addEventListener("click", async () => {
                            if (!(await Avisos.confirmar(`El correo avisa que ${cuando.toLowerCase()}.`, { titulo: `¿Mandarle a la casa de ${nombre} una invitación a practicar?`, aceptar: "Mandar la invitación" }))) return;
                            invitar.disabled = true; invitar.textContent = "Enviando…";
                            try {
                                const r = await llamarInformes({ action: "invitar_practicar", student_id: s.id });
                                invitar.textContent = r.mandados === 1 ? "¡Enviado!" : `¡Enviado a ${r.mandados}!`;
                                setTimeout(() => { invitar.disabled = false; invitar.textContent = "✉️ Invitar a practicar"; }, 2500);
                            } catch (err) {
                                Avisos.avisar("No se pudo enviar: " + err.message, { tipo: "error" });
                                invitar.disabled = false; invitar.textContent = "✉️ Invitar a practicar";
                            }
                        });

                        der.append(cuandoSpan, invitar);
                        row.appendChild(der);
                        body.appendChild(row);
                    });
                }
                document.getElementById("topic-report").classList.remove("hidden");
                return;
            }
            const students = filteredStudents();
            if (!students.length) {
                body.innerHTML = '<p class="text-brand-450 dark:text-brand-350 text-sm">Todavía no hay alumnos registrados.</p>';
                document.getElementById("topic-report").classList.remove("hidden");
                return;
            }

            if (topic === "asignaciones") {
                students
                    .map((s) => ({ name: s.full_name || s.email, total: s.respuestas, correct: s.correctas }))
                    .sort((a, b) => b.total - a.total)
                    .forEach((r) => body.appendChild(barRow(r.name, r.correct, r.total)));
            } else if (topic === "asistencia") {
                students
                    .map((s) => ({
                        name: s.full_name || s.email,
                        asistencia: asistenciaDe(s, teacherData.closedSessions),
                        minutes: s.minutos_clase,
                        exerciseMinutes: s.minutos_ejercicios,
                    }))
                    .sort((a, b) => (b.minutes + b.exerciseMinutes) - (a.minutes + a.exerciseMinutes))
                    .forEach((r) => {
                        const row = document.createElement("div");
                        row.className = "flex items-center justify-between text-sm border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2";
                        row.innerHTML = `<span class="font-medium text-brand-700 dark:text-brand-200">${escVis(r.name)}</span><span class="text-brand-500 dark:text-brand-300">${r.asistencia.fue}/${r.asistencia.de} clases${justificadasTexto(r.asistencia.just)} · ⏱️ ${fmtDuration(r.minutes)} en clase + ${fmtDuration(r.exerciseMinutes)} en ejercicios = ${fmtDuration(r.minutes + r.exerciseMinutes)}</span>`;
                        body.appendChild(row);
                    });
            } else {
                students
                    .map((s) => {
                        const entreno = entrenoDeAlumno(s.id);
                        let value = 0, label = "—";
                        if (topic === "4x4") { value = entreno.puzzles; label = value ? value + " ejercicios" : "—"; }
                        else if (topic === "aprender") { value = entreno.lessons; label = value ? value + " lecciones" : "—"; }
                        else if (topic === "coordenadas") { value = entreno.bestCoord; label = value ? value + " puntos" : "—"; }
                        else if (topic === "practicar") { value = entreno.practiceCompleted; label = value ? `${value} series (${entreno.practiceStars}⭐)` : "—"; }
                        else if (topic === "mates") { value = entreno.matesTotal; label = value ? `${value} (${entreno.mate1}·${entreno.mate2}·${entreno.mate3} en 1/2/3)` : "—"; }
                        else if (topic === "tactica") { value = entreno.tacticaTotal; label = value ? String(value) : "—"; }
                        else if (topic === "concentracion") { value = entreno.concentracionTotal; label = value ? value + " ejercicios" : "—"; }
                        else if (topic === "temas") {
                            value = entreno.temas;
                            const pct = porcentajeLimpio(entreno);
                            label = value ? `${value} ejercicios` + (pct === null ? "" : ` · ${pct} % sin error ni pista`) : "—";
                        }
                        else if (topic === "visualizacion") { value = entreno.visualizacion; label = value ? value + " ejercicios" : "—"; }
                        else if (topic === "tipos") { value = entreno.tiposEjercicios; label = value ? `${value} ejercicios (${entreno.tiposEstrellas}⭐)` : "—"; }
                        else if (topic === "aperturas") { value = entreno.aperturasEmpezadas; label = value ? `${value} líneas · ${entreno.aperturasFirmes} firmes` : "—"; }
                        else if (topic === "precision") { value = entreno.precisionUltima || 0; label = textoPrecision(entreno); }
                        return { name: s.full_name || s.email, value, label };
                    })
                    .sort((a, b) => b.value - a.value)
                    .forEach((r) => {
                        const row = document.createElement("div");
                        row.className = "flex items-center justify-between text-sm border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2";
                        row.innerHTML = `<span class="font-medium text-brand-700 dark:text-brand-200">${escVis(r.name)}</span><span class="text-brand-500 dark:text-brand-300">${r.label}</span>`;
                        body.appendChild(row);
                    });
            }
            document.getElementById("topic-report").classList.remove("hidden");
        }

        // Tema "Cursos": cada alumno con una barra por curso empezado (temas estudiados
        // sobre el total), los que más avanzaron primero; al final, los que no empezaron.
        function renderCursosClase(contenedor) {
            const filas = teacherData.students.map((s) => ({ name: s.full_name || s.email, entreno: entrenoDeAlumno(s.id) }))
                .sort((a, b) => b.entreno.cursosTemas - a.entreno.cursosTemas || a.name.localeCompare(b.name, "es"));
            const sinEmpezar = [];
            filas.forEach((f) => {
                if (!f.entreno.cursos.length) { sinEmpezar.push(f.name); return; }
                const bloque = document.createElement("div");
                bloque.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-3 space-y-2";
                const h = document.createElement("p"); h.className = "font-semibold text-brand-800 dark:text-white text-sm"; h.textContent = f.name + " · " + f.entreno.cursosTemas + " temas";
                bloque.appendChild(h);
                f.entreno.cursos.forEach((c) => bloque.appendChild(barRow(c.titulo, c.hechos, c.total || c.hechos)));
                contenedor.appendChild(bloque);
            });
            if (sinEmpezar.length) {
                const p = document.createElement("p"); p.className = "text-sm text-brand-450 dark:text-brand-350";
                p.textContent = "Sin empezar ningún curso: " + sinEmpezar.join(", ") + ".";
                contenedor.appendChild(p);
            }
        }

        // Los dos filtros combinados: un alumno puntual manda (su informe completo, sin
        // importar el tema elegido — por eso se deshabilita el segundo filtro mientras haya
        // uno elegido); sin alumno, el tema puntual manda; sin ninguno de los dos, el
        // resumen general de siempre.
        /* Las preguntas de siempre. Cada una es un tema del filtro y nada más:
           no hay un informe aparte que se pueda desordenar del filtro. Se
           arman desde el propio <select>, así que una pregunta cuyo tema no
           está (el de alguien sin ese permiso) no se pinta. */
        const PREGUNTAS_RAPIDAS = [
            ["inactivos", "¿Quién no está entrenando?"],
            ["asistencia", "¿Quién viene a clase?"],
            ["asignaciones", "¿Cómo contestan en clase?"],
            ["diagnostico", "¿Qué nivel tiene cada uno?"],
        ];
        function pintarPreguntasRapidas() {
            const caja = document.querySelector("#preguntas-rapidas > div");
            caja.innerHTML = "";
            const selector = document.getElementById("topic-filter");
            PREGUNTAS_RAPIDAS.forEach(([tema, texto]) => {
                if (![...selector.options].some((o) => o.value === tema)) return;
                const b = document.createElement("button");
                b.type = "button";
                b.dataset.tema = tema;
                const pregunta = document.createElement("span");
                pregunta.textContent = texto;
                const pendiente = document.createElement("span");
                pendiente.dataset.pendiente = "";
                b.append(pregunta, pendiente);
                b.className = "px-3 py-1.5 rounded-full text-sm font-semibold border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 "
                    + "border-brand-200 dark:border-brand-700 bg-white dark:bg-brand-900 text-brand-700 dark:text-brand-200 hover:border-accent-500 "
                    + "aria-pressed:bg-accent-500 aria-pressed:border-accent-500 aria-pressed:text-brand-900";
                b.setAttribute("aria-pressed", "false");
                b.addEventListener("click", () => {
                    // La pregunta es de todo el grupo: suelta al alumno elegido.
                    document.getElementById("student-filter").value = "";
                    selector.value = tema;
                    applyTeacherFilters();
                });
                caja.appendChild(b);
            });
            document.getElementById("preguntas-rapidas").hidden = !caja.children.length;
        }

        async function applyTeacherFilters() {
            const studentId = document.getElementById("student-filter").value;
            const topic = document.getElementById("topic-filter").value;
            document.getElementById("topic-filter").disabled = !!studentId;
            // La pregunta que está contestada queda marcada (y lo dice: aria-pressed).
            document.querySelectorAll("#preguntas-rapidas button").forEach((b) => {
                b.setAttribute("aria-pressed", String(!studentId && b.dataset.tema === topic));
            });
            pintarPendientesDePreguntas();
            turnoDetalle++;
            hideAllReportPanels();
            if (studentId) await renderStudentDetail(studentId);
            else if (topic) renderTopicReport(topic);
            else renderAggregateReport();
        }

        document.getElementById("student-filter").addEventListener("change", applyTeacherFilters);
        document.getElementById("topic-filter").addEventListener("change", applyTeacherFilters);
        document.getElementById("group-filter").addEventListener("change", applyTeacherFilters);
        document.getElementById("group-filter").addEventListener("change", () => { if (encargadoAlumno) pintarParaTodos(); });

        /* El buscador y el orden del panel de alumnos NO pasan por
           applyTeacherFilters: repintarían los diagnósticos, los conteos de
           arriba y los dos paneles del público, que no dependen de lo que se
           escriba. Solo se vuelve a pintar el panel. */
        document.getElementById("alumnos-buscar").addEventListener("input", (ev) => {
            panelAlumnos.busqueda = ev.target.value;
            panelAlumnos.mostrados = PASO_ALUMNOS;
            renderPanelAlumnos();
        });
        document.getElementById("alumnos-orden").addEventListener("change", (ev) => {
            panelAlumnos.orden = ev.target.value;
            renderPanelAlumnos();
        });
        document.getElementById("alumnos-mas").addEventListener("click", () => {
            panelAlumnos.mostrados += PASO_ALUMNOS;
            renderIndiceAlumnos();
            // El foco se queda en el botón mientras quede gente por ver; cuando
            // ya no queda, el botón se esconde y sin esto el foco se perdería
            // al principio de la página.
            const mas = document.getElementById("alumnos-mas");
            if (mas.classList.contains("hidden")) document.getElementById("alumnos-buscar").focus();
        });

        // Los ocho números de segunda fila (ver statCard).
        document.getElementById("stat-cards-ver").addEventListener("click", (ev) => {
            const extras = [...document.querySelectorAll("#stat-cards [data-extra]")];
            const abrir = extras.some((d) => d.classList.contains("hidden"));
            extras.forEach((d) => d.classList.toggle("hidden", !abrir));
            ev.currentTarget.setAttribute("aria-expanded", abrir ? "true" : "false");
            ev.currentTarget.textContent = abrir ? "Ver solo lo principal ▴" : "Ver todos los números ▾";
        });


        /* ---------------- Diagnóstico de nivel y plan de entrenamiento ----------------
           El diagnóstico lo hace el alumno en entreno/diagnostico.html y queda en
           training_progress. Aquí se lee esa foto y se arma, con el mismo criterio
           pedagógico que ve el alumno (js/plan-entrenamiento.js), un plan de cuatro
           semanas. El profesor puede guardarlo, anotarle algo y compartirlo: el alumno
           solo ve el plan cuando shared = true (lo impone la propia base, no esta
           pantalla). */
        const PE = window.PlanEntrenamiento;

        function fmtFecha(iso) {
            return HoraCR.fecha(iso, { day: "numeric", month: "long", year: "numeric" });
        }

        function barrasAreasHTML(resumen) {
            return resumen.porArea.map((a) => {
                // La banda sale de la nota (PlanEntrenamiento.notaDeArea): en los
                // diagnósticos nuevos, cómo rinde el área respecto de su fuerza.
                const nota = typeof a.nota === "number" ? a.nota : a.porcentaje;
                const color = nota >= 80 ? "bg-green-500" : nota >= 60 ? "bg-accent-500" : "bg-red-500";
                return `<div>
                    <div class="flex items-center justify-between gap-3 text-sm mb-1">
                        <span class="font-medium text-brand-700 dark:text-brand-200">${a.emoji} ${a.nombre}</span>
                        <span class="text-brand-500 dark:text-brand-300">${a.aciertos}/${a.total} · ${a.porcentaje}%${typeof a.esperado === "number" ? ` (esperable ${a.esperado}%)` : ""} · ${PE.bandaDeNota(nota).etiqueta}${a.nosabe ? ` · 🤔 ${a.nosabe}` : ""}</span>
                    </div>
                    <div class="w-full h-2 bg-brand-100 dark:bg-brand-800 rounded-full overflow-hidden"><div class="h-full ${color}" style="width:${a.porcentaje}%"></div></div>
                </div>`;
            }).join("");
        }

        // El diagnóstico se guardó con el Elo que el alumno tenía entonces; el informe usa
        // siempre el Elo ACTUAL del perfil (el alumno lo cambia en Configuración, el profesor
        // desde aquí), así el nivel y la lectura se recalculan al ajustarlo.
        function conEloActual(detail, fila) {
            const d = Object.assign({}, detail || {}, { perfil: Object.assign({}, (detail && detail.perfil) || {}) });
            if (fila && fila.elo) { d.perfil.elo = fila.elo; d.perfil.elo_tipo = fila.elo_tipo || null; }
            else if (fila) { d.perfil.elo = null; d.perfil.elo_tipo = null; }
            return d;
        }

        function eloLineaHTML(resumen, propio) {
            return eloLineaSolaHTML(resumen, propio) + (PE.notaRecalibrado(resumen)
                ? `<p class="text-xs text-brand-500 dark:text-brand-300 mt-1">${escVis(PE.notaRecalibrado(resumen))}</p>` : "");
        }
        function eloLineaSolaHTML(resumen, propio) {
            const e = resumen.elo || {};
            // Desde la versión 5 la prueba trae su margen de error («≈1720 ± 110»).
            const m = (v, err) => err ? `≈${v} ± ${err}` : `≈${v}`;
            if (e.declarado) {
                return `<p class="text-xs text-brand-600 dark:text-brand-300 mt-2"><strong>Elo ${e.declarado}</strong> (${e.tipoEtiqueta}) · la prueba sugiere ${m(e.estimado, e.error)} · nivel calculado con ambos (${m(e.combinado, e.errorCombinado)}). ${e.lectura.texto}</p>`;
            }
            return `<p class="text-xs text-brand-450 dark:text-brand-350 mt-2">Sin Elo registrado: el nivel sale solo de la prueba (${m(e.estimado, e.error)}).${propio ? ' <a href="configuracion.html" class="text-accent-700 dark:text-accent-400 hover:underline">Agrega tu Elo en Configuración</a> y el análisis lo tendrá en cuenta.' : ''}</p>`;
        }

        // Elo del alumno, editable por su profesor o un administrador (función
        // set_student_elo en Supabase, que solo permite esas dos cosas). Sirve para ir
        // ajustándolo cuando el rating cambia o cuando el alumno no lo puso.
        function eloEditorHTML(student) {
            const tipos = PE.ELO_TIPOS.map((t) => `<option value="${t.id}"${student.elo_tipo === t.id ? " selected" : ""}>${t.etiqueta}</option>`).join("");
            const cuando = student.elo_actualizado ? ` · actualizado el ${fmtFecha(student.elo_actualizado)}` : "";
            return `<div class="border border-brand-100 dark:border-brand-800 rounded-xl p-4 mb-5">
                <p class="text-sm font-semibold text-brand-800 dark:text-white mb-1">Elo del alumno</p>
                <p class="text-xs text-brand-450 dark:text-brand-350 mb-2">${student.elo ? `Registrado: ${student.elo}${cuando}.` : "Sin Elo registrado."} Al cambiarlo, el nivel estimado, la lectura y el plan se recalculan.</p>
                <div class="flex flex-wrap gap-2 items-center">
                    <input id="elo-alumno" type="number" inputmode="numeric" min="100" max="3500" step="1" value="${student.elo || ""}" placeholder="Ej. 1350" aria-label="Elo del alumno" class="w-28 bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm text-brand-800 dark:text-brand-100">
                    <select id="elo-alumno-tipo" aria-label="Origen del Elo" class="bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm text-brand-800 dark:text-brand-100">${tipos}</select>
                    <button type="button" id="elo-alumno-guardar" class="bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-4 py-2 rounded-lg text-sm transition-colors">Guardar Elo</button>
                    <span id="elo-alumno-msg" class="text-xs text-brand-450 dark:text-brand-350" aria-live="polite"></span>
                </div>
                <p class="text-sm font-semibold text-brand-800 dark:text-white mt-4 mb-1"><label for="fide-alumno">Código FIDE</label></p>
                <p class="text-xs text-brand-450 dark:text-brand-350 mb-2">Con el código, la plataforma lee sola cada mes su Elo FIDE Estándar y Nacional de Costa Rica, y el informe a la casa dice si subió o bajó.</p>
                <div class="flex flex-wrap gap-2 items-center">
                    <input id="fide-alumno" type="text" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="Ej. 6501435" class="w-28 bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm text-brand-800 dark:text-brand-100">
                    <button type="button" id="fide-alumno-guardar" class="bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-4 py-2 rounded-lg text-sm transition-colors">Guardar y leer su Elo</button>
                    <span id="fide-alumno-msg" class="text-xs text-brand-450 dark:text-brand-350" aria-live="polite"></span>
                </div>
            </div>`;
        }

        /* El código FIDE del alumno, también desde acá: guardar_fide_id() deja a
           cualquiera de sus profesores y a administración, y elo-fide lee el Elo
           en ese momento. El resumen del grupo no trae el código, así que se lee
           al abrir. Ver «El Elo oficial, mes a mes» en docs/decisiones/informes.md. */
        const MESES_ELO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
        function textoEloOficial(f) {
            const partes = [];
            if (f && f.fide) partes.push("FIDE Estándar " + f.fide);
            if (f && f.nacional) partes.push("Nacional " + f.nacional);
            if (!partes.length) return "";
            const mes = MESES_ELO[Number(String(f.periodo || "").slice(5, 7)) - 1];
            return "Elo oficial" + (mes ? " (" + mes + ")" : "") + ": " + partes.join(" · ") + ".";
        }
        async function conectarFideAlumno(student) {
            const btn = document.getElementById("fide-alumno-guardar");
            if (!btn) return;
            const input = document.getElementById("fide-alumno");
            const msg = document.getElementById("fide-alumno-msg");
            const [{ data: p }, { data: h }] = await Promise.all([
                sb.from("profiles").select("fide_id").eq("id", student.id).maybeSingle(),
                sb.from("elo_historial").select("periodo, fide_estandar, nacional").eq("student_id", student.id)
                    .order("periodo", { ascending: false }).limit(1).maybeSingle(),
            ]);
            if (!document.body.contains(btn)) return;
            input.value = (p && p.fide_id) || "";
            if (h) msg.textContent = textoEloOficial({ periodo: h.periodo, fide: h.fide_estandar, nacional: h.nacional });
            btn.addEventListener("click", async () => {
                const raw = input.value.replace(/\s/g, "");
                if (raw && !/^[0-9]{4,10}$/.test(raw)) { msg.textContent = "El código FIDE son solo números (entre 4 y 10 cifras)."; return; }
                btn.disabled = true;
                try {
                    msg.textContent = "Guardando…";
                    const { data: quedo, error } = await sb.rpc("guardar_fide_id", { p_persona: student.id, p_fide_id: raw || null });
                    if (error) { msg.textContent = "No se pudo guardar: " + error.message; return; }
                    input.value = quedo || "";
                    if (!quedo) { msg.textContent = "Código FIDE borrado."; return; }
                    msg.textContent = "Código guardado. Leyendo su Elo…";
                    let { data: r, error: err2 } = await sb.functions.invoke("elo-fide", { body: { action: "actualizar", student_id: student.id } });
                    if (err2 && err2.context && typeof err2.context.json === "function") {
                        try { r = await err2.context.json(); } catch (e) { /* sin cuerpo */ }
                    }
                    if (err2 || !r || !r.ok) { msg.textContent = "El código quedó guardado, pero ahora no se pudo leer su Elo (" + ((r && r.error) || "las páginas no contestaron") + ")."; return; }
                    msg.textContent = textoEloOficial(r) || "Código guardado. Esa ficha todavía no tiene Elo FIDE Estándar ni Nacional.";
                    const elo = r.fide || r.nacional;
                    if (elo) {
                        student.elo = elo; student.elo_tipo = r.fide ? "fide" : "nacional"; student.elo_actualizado = new Date().toISOString();
                        const campo = document.getElementById("elo-alumno"), tipo = document.getElementById("elo-alumno-tipo");
                        if (campo) campo.value = elo;
                        if (tipo) tipo.value = student.elo_tipo;
                    }
                } finally {
                    btn.disabled = false;
                }
            });
        }

        function conectarEloEditor(student) {
            const btn = document.getElementById("elo-alumno-guardar");
            if (!btn) return;
            conectarFideAlumno(student);
            btn.addEventListener("click", async () => {
                const msg = document.getElementById("elo-alumno-msg");
                const raw = document.getElementById("elo-alumno").value.trim();
                const tipo = document.getElementById("elo-alumno-tipo").value;
                const elo = raw ? PE.eloValido(raw) : null;
                if (raw && !elo) { msg.textContent = "El Elo tiene que estar entre 100 y 3500."; return; }
                msg.textContent = "Guardando…";
                const { error } = await sb.rpc("set_student_elo", { p_student: student.id, p_elo: elo, p_tipo: elo ? tipo : null });
                if (error) { msg.textContent = "No se pudo guardar: " + error.message; return; }
                student.elo = elo; student.elo_tipo = elo ? tipo : null; student.elo_actualizado = new Date().toISOString();
                applyTeacherFilters();
            });
        }

        function cabeceraDiagnosticoHTML(resumen, fecha, propio) {
            const perfil = resumen.perfil || {};
            /* El perfil lo escribe quien hace el diagnóstico —también un visitante sin
               cuenta, en diagnosticos_publicos—, así que es texto ajeno: va escapado,
               y pasado por String() porque tampoco está garantizado que sea texto. */
            const contexto = escVis([perfil.tiempo, perfil.torneos && "torneos: " + String(perfil.torneos).toLowerCase(), perfil.practica && "practica: " + String(perfil.practica).toLowerCase()]
                .filter(Boolean).join(" · "));
            return `<div class="bg-brand-50 dark:bg-brand-800 rounded-xl p-4 mb-5">
                <p class="text-xs text-brand-450 dark:text-brand-350">Diagnóstico del ${fmtFecha(fecha)}</p>
                <p class="font-serif text-xl font-bold text-brand-800 dark:text-white">${resumen.nivel.etiqueta} · ${resumen.porcentaje}%</p>
                <p class="text-sm text-brand-600 dark:text-brand-300 mt-1">${resumen.nivel.descripcion}</p>
                <p class="text-xs text-brand-450 dark:text-brand-350 mt-2">${resumen.aciertos} de ${resumen.total} respuestas correctas${resumen.nosabe ? ` · 🤔 ${resumen.nosabe} marcadas como "no lo sé"` : ""} · fuerza estimada ${resumen.nivel.rango} (estimación para orientar el estudio, no un rating oficial).</p>
                ${resumen.nosabe ? `<p class="text-xs text-brand-500 dark:text-brand-300 mt-1">Las marcadas como "no lo sé" son huecos que enseñar, no errores que corregir: se pueden dar por clase nueva, no por repaso.</p>` : ""}
                ${contexto ? `<p class="text-xs text-brand-450 dark:text-brand-350 mt-1">Lo que cuenta el alumno: ${contexto}.</p>` : ""}
                ${eloLineaHTML(resumen, propio)}
                ${escaleraHTML(resumen)}
            </div>`;
        }

        /* De dónde sale el nivel: los cinco escalones de dificultad de la prueba.
           El nivel es el escalón más alto superado (60% de aciertos), no el
           porcentaje total — con el porcentaje, quien contesta bien todo lo fácil
           salía "Experto" sin resolver nada difícil. Los resultados viejos, de
           cuando la prueba no tenía escalones 4 y 5, no traen este dato. */
        function escaleraHTML(resumen) {
            const escalones = (resumen.escalones || []).filter((e) => e.total > 0);
            if (!escalones.length || resumen.escalonAlcanzado === null || resumen.escalonAlcanzado === undefined) return "";
            const alcanzado = resumen.escalonAlcanzado;
            return `<div class="mt-3 pt-3 border-t border-brand-100 dark:border-brand-700">
                <p class="text-xs text-brand-500 dark:text-brand-300 mb-2">${resumen.modelo === "elo"
                    ? `Escalones a su alcance: <strong class="text-brand-700 dark:text-brand-200">${alcanzado} de 5</strong>. El nivel sale de la fuerza medida en puntos (≈${resumen.elo.estimado} ± ${resumen.elo.error}): cada pregunta tiene su dificultad, y resolver una difícil de tablero pesa mucho más que acertar una fácil de opción.`
                    : `Escalones de dificultad superados: <strong class="text-brand-700 dark:text-brand-200">${alcanzado} de 5</strong>. El nivel es el escalón más alto con 60% de aciertos o más, no la suma de respuestas correctas.`}</p>
                <div class="space-y-1">
                    ${escalones.map((e) => `
                        <div class="flex items-center gap-2 text-xs">
                            <span class="w-16 shrink-0 text-brand-500 dark:text-brand-300">${"★".repeat(e.peso)}</span>
                            <div class="flex-1 h-1.5 bg-brand-100 dark:bg-brand-700 rounded-full overflow-hidden">
                                <div class="h-full ${e.peso <= alcanzado ? "bg-green-500" : "bg-brand-300 dark:bg-brand-600"}" style="width:${e.porcentaje}%"></div>
                            </div>
                            <span class="w-24 shrink-0 text-right text-brand-500 dark:text-brand-300">${e.aciertos}/${e.total} · ${e.porcentaje}%</span>
                            <span class="w-20 shrink-0 ${e.peso <= alcanzado ? "text-green-600 dark:text-green-400" : "text-brand-450 dark:text-brand-350"}">${e.peso <= alcanzado ? (resumen.modelo === "elo" ? "a su alcance" : "superado") : "todavía no"}</span>
                        </div>`).join("")}
                </div>
            </div>`;
        }

        // Los campos de acá abajo (rutina, prioridad, meta de Elo, cada semana y
        // la medición) ya no salen siempre del repositorio: el profesor los puede
        // reescribir a mano (ver planEditorHTML). Por eso se escapan como
        // cualquier texto que escribe una persona — la misma regla que ya sigue
        // el nombre del alumno en esta página. Los recursos (título y enlace de
        // cada semana) NO se editan a mano y siguen saliendo tal cual del
        // repositorio, verificados contra el material real.
        /* El avance del plan: cuánto hizo el alumno, desde el diagnóstico del
           que salió, en cada lugar al que manda un recurso (avance_del_plan()
           cuenta en la base; PlanEntrenamiento.marcarAvance lo pone al lado de
           cada enlace, igual que en la página del diagnóstico). Se guarda la
           última respuesta para volver a marcar cuando el plan se repinta
           (editar, recalcular). */
        let avancePlan = { clave: null, datos: null };
        async function marcarAvanceDelPlan(contenedor, alumnoId, desde) {
            const clave = alumnoId + "|" + (desde || "");
            if (avancePlan.clave !== clave) {
                avancePlan = { clave, datos: null };
                try {
                    const { data, error } = await sb.rpc("avance_del_plan", { p_alumno: alumnoId, p_desde: desde || null });
                    if (error || avancePlan.clave !== clave) return;
                    avancePlan.datos = PE.avancePorClave(data);
                } catch (e) { return; }
            }
            if (avancePlan.datos) PE.marcarAvance(contenedor, avancePlan.datos);
        }
        function pintarPlanCuerpo(plan) {
            const cuerpo = document.getElementById("plan-cuerpo");
            cuerpo.innerHTML = planHTML(plan);
            if (avancePlan.datos) PE.marcarAvance(cuerpo, avancePlan.datos);
        }

        function planHTML(plan) {
            return `<p class="text-sm text-brand-600 dark:text-brand-300 mb-1"><strong>Rutina sugerida:</strong> ${escVis(plan.rutina)}.</p>
                <p class="text-sm text-brand-600 dark:text-brand-300 mb-1"><strong>Prioridad:</strong> ${plan.prioridad.map(escVis).join(" → ")}.</p>
                ${plan.metaElo ? `<p class="text-sm text-brand-600 dark:text-brand-300 mb-4"><strong>Meta de Elo:</strong> ${escVis(plan.metaElo.texto)}</p>` : '<p class="mb-3"></p>'}
                <div class="space-y-3">${plan.semanas.map((s) => `
                    <div class="border border-brand-100 dark:border-brand-800 rounded-xl p-4">
                        <p class="font-serif font-bold text-brand-800 dark:text-white mb-1">${escVis(s.titulo)}</p>
                        <p class="text-xs text-brand-450 dark:text-brand-350 mb-1">${escVis(s.porque)}</p>
                        <p class="text-xs text-brand-500 dark:text-brand-300 mb-2"><strong>Meta:</strong> ${escVis(s.objetivo)}</p>
                        <ul class="list-disc pl-5 space-y-1 text-sm text-brand-600 dark:text-brand-300">${s.tareas.map((x) => `<li>${escVis(x)}</li>`).join("")}</ul>
                        <p class="text-xs mt-2">${s.recursos.map((r) => { const c = PE.claveDeAvance(r.href); return `<a href="${r.href}"${c ? ` data-clave="${escVis(c)}"` : ""} class="text-accent-700 dark:text-accent-400 hover:underline">${escVis(r.texto)}</a>`; }).join(" · ")}</p>
                    </div>`).join("")}</div>
                <p class="text-xs text-brand-450 dark:text-brand-350 mt-3">${escVis(plan.medicion)}</p>`;
        }

        /* El plan que arma el diagnóstico es un punto de partida, no una
           sentencia: el profesor conoce al alumno mejor que cualquier fórmula, y
           a veces lo que hace falta decir no es lo que el cálculo produjo. Acá
           se edita a mano la rutina, la prioridad, la meta de Elo, cada semana
           (título, por qué, meta y tareas) y cómo se mide — los RECURSOS de cada
           semana quedan fuera a propósito: son enlaces verificados contra el
           material real del sitio, y dejar que se escriban a mano abriría la
           puerta a un enlace roto que solo descubre el alumno.

           Lo editado se guarda en `training_plans.plan.editado`, aparte de
           `plan.generado` (que es lo que de verdad ve el alumno y lo que
           lee el correo a la casa — ver informe_de_alumno() en la base). Al
           volver a abrir esta página, `editado` se reaplica ENCIMA de un plan
           recién calculado del diagnóstico (aplicarEdicionManual): así, si el
           Elo cambia, lo que depende de él se recalcula solo, y lo que el
           profesor escribió a mano sigue ahí. */
        function planEditorHTML(plan) {
            const campo = "w-full bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm text-brand-800 dark:text-brand-100 focus:outline-none focus:ring-2 focus:ring-accent-500";
            const etiqueta = "block text-xs font-semibold text-brand-500 dark:text-brand-300 uppercase tracking-wide mb-1 mt-3";
            return `
                <p class="text-xs text-brand-450 dark:text-brand-350 mb-1">Esto es lo mismo que calculó el diagnóstico: se puede ajustar a mano. Los enlaces de cada semana no se tocan acá.</p>
                <label class="${etiqueta} mt-0" for="pe-rutina">Rutina sugerida</label>
                <input type="text" id="pe-rutina" value="${escVis(plan.rutina)}" class="${campo}">
                <label class="${etiqueta}" for="pe-prioridad">Prioridad (una por línea)</label>
                <textarea id="pe-prioridad" rows="${Math.min(6, Math.max(2, plan.prioridad.length))}" class="${campo}">${escVis(plan.prioridad.join("\n"))}</textarea>
                ${plan.metaElo ? `
                <label class="${etiqueta}" for="pe-meta-elo">Meta de Elo</label>
                <input type="text" id="pe-meta-elo" value="${escVis(plan.metaElo.texto)}" class="${campo}">` : ""}
                <div class="space-y-3 mt-3">${plan.semanas.map((s) => `
                    <div class="border border-brand-100 dark:border-brand-800 rounded-xl p-4" data-semana="${s.numero}">
                        <label class="${etiqueta} mt-0" for="pe-titulo-${s.numero}">Título de la semana ${s.numero}</label>
                        <input type="text" id="pe-titulo-${s.numero}" class="pe-sem-titulo ${campo}" value="${escVis(s.titulo)}">
                        <label class="${etiqueta}" for="pe-porque-${s.numero}">Por qué</label>
                        <textarea id="pe-porque-${s.numero}" rows="2" class="pe-sem-porque ${campo}">${escVis(s.porque)}</textarea>
                        <label class="${etiqueta}" for="pe-objetivo-${s.numero}">Meta</label>
                        <input type="text" id="pe-objetivo-${s.numero}" class="pe-sem-objetivo ${campo}" value="${escVis(s.objetivo)}">
                        <label class="${etiqueta}" for="pe-tareas-${s.numero}">Tareas (una por línea)</label>
                        <textarea id="pe-tareas-${s.numero}" rows="${Math.min(6, Math.max(2, s.tareas.length))}" class="pe-sem-tareas ${campo}">${escVis(s.tareas.join("\n"))}</textarea>
                    </div>`).join("")}</div>
                <label class="${etiqueta}" for="pe-medicion">Cómo se mide</label>
                <input type="text" id="pe-medicion" value="${escVis(plan.medicion)}" class="${campo}">
                <div class="flex flex-wrap gap-2 mt-4">
                    <button type="button" id="pe-aplicar" class="bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-4 py-2 rounded-lg text-sm transition-colors">Aplicar los cambios</button>
                    <button type="button" id="pe-cancelar" class="border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-300 font-semibold px-4 py-2 rounded-lg text-sm hover:border-accent-500 transition-colors">Cancelar</button>
                </div>`;
        }

        // Reaplica encima de un plan RECIÉN CALCULADO lo que el profesor escribió
        // a mano la última vez (si algo): lo hecho a mano no se pierde con solo
        // recargar la página, pero lo que depende del Elo (metaElo cuando no se
        // tocó, el nivel, los recursos) sigue viniendo fresco del diagnóstico.
        // Empareja las semanas por NÚMERO, no por posición a ciegas: si el plan
        // recalculado trae menos semanas que las editadas, las que sobran del
        // guardado simplemente no tienen dónde aplicarse.
        function aplicarEdicionManual(plan, ed) {
            if (!ed) return plan;
            if (ed.rutina) plan.rutina = ed.rutina;
            if (Array.isArray(ed.prioridad) && ed.prioridad.length) plan.prioridad = ed.prioridad.slice();
            if (ed.medicion) plan.medicion = ed.medicion;
            if (ed.metaElo && plan.metaElo) plan.metaElo.texto = ed.metaElo;
            if (ed.semanas) {
                plan.semanas.forEach((s) => {
                    const e = ed.semanas[String(s.numero)];
                    if (!e) return;
                    if (e.titulo) s.titulo = e.titulo;
                    if (e.porque) s.porque = e.porque;
                    if (e.objetivo) s.objetivo = e.objetivo;
                    if (Array.isArray(e.tareas) && e.tareas.length) s.tareas = e.tareas.slice();
                });
            }
            plan.editado = ed;   // se conserva la marca: guardar sin volver a editar no la pierde
            return plan;
        }

        // Lee lo que el profesor escribió en planEditorHTML(), lo aplica sobre
        // `plan` (mutándolo: es el mismo objeto que ya capturaron los botones de
        // Guardar/Compartir) y arma el resumen que se guarda como
        // `training_plans.plan.editado`.
        function leerEdicionPlan(plan) {
            const rutina = document.getElementById("pe-rutina").value.trim();
            if (rutina) plan.rutina = rutina;
            const prioridad = document.getElementById("pe-prioridad").value.split("\n").map((l) => l.trim()).filter(Boolean);
            if (prioridad.length) plan.prioridad = prioridad;
            if (plan.metaElo) {
                const metaTxt = document.getElementById("pe-meta-elo").value.trim();
                if (metaTxt) plan.metaElo.texto = metaTxt;
            }
            document.querySelectorAll("#plan-cuerpo [data-semana]").forEach((div) => {
                const s = plan.semanas.find((x) => String(x.numero) === div.dataset.semana);
                if (!s) return;
                const titulo = div.querySelector(".pe-sem-titulo").value.trim();
                const porque = div.querySelector(".pe-sem-porque").value.trim();
                const objetivo = div.querySelector(".pe-sem-objetivo").value.trim();
                const tareas = div.querySelector(".pe-sem-tareas").value.split("\n").map((l) => l.trim()).filter(Boolean);
                if (titulo) s.titulo = titulo;
                if (porque) s.porque = porque;
                if (objetivo) s.objetivo = objetivo;
                if (tareas.length) s.tareas = tareas;
            });
            const medicion = document.getElementById("pe-medicion").value.trim();
            if (medicion) plan.medicion = medicion;
            plan.editado = {
                rutina: plan.rutina,
                prioridad: plan.prioridad.slice(),
                medicion: plan.medicion,
                metaElo: plan.metaElo ? plan.metaElo.texto : null,
                semanas: Object.fromEntries(plan.semanas.map((s) => [String(s.numero), {
                    titulo: s.titulo, porque: s.porque, objetivo: s.objetivo, tareas: s.tareas.slice(),
                }])),
            };
        }

        function activarEdicionPlan(plan) {
            document.getElementById("plan-cuerpo").innerHTML = planEditorHTML(plan);
            document.getElementById("plan-editar").classList.add("hidden");
            document.getElementById("plan-recalcular").classList.add("hidden");
            document.getElementById("pe-cancelar").addEventListener("click", () => {
                pintarPlanCuerpo(plan);
                document.getElementById("plan-editar").classList.remove("hidden");
                document.getElementById("plan-recalcular").classList.remove("hidden");
            });
            document.getElementById("pe-aplicar").addEventListener("click", () => {
                leerEdicionPlan(plan);
                pintarPlanCuerpo(plan);
                document.getElementById("plan-editar").classList.remove("hidden");
                document.getElementById("plan-recalcular").classList.remove("hidden");
                document.getElementById("plan-estado").textContent = "Cambios aplicados: falta guardar o compartir para que queden.";
            });
        }

        function sinDiagnosticoHTML(nombre, esProfesor) {
            return esProfesor
                ? `<p class="text-sm text-brand-500 dark:text-brand-300">${escVis(nombre)} todavía no ha hecho el diagnóstico de nivel. Está en Entrenamiento › Aprende › Asignaciones y toma unos 20 minutos; en cuanto lo entregue, aquí aparece su informe y su plan.</p>`
                : `<p class="text-sm text-brand-500 dark:text-brand-300 mb-3">Todavía no has hecho el diagnóstico de nivel. Son 60 preguntas y posiciones en cinco escalones de dificultad: al terminar sabrás tu fuerza estimada en puntos Elo, tu nivel y qué estudiar primero.</p>
                   <a href="entreno/diagnostico.html" class="inline-block bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-5 py-2.5 rounded-lg text-sm transition-colors">Hacer el diagnóstico →</a>`;
        }

        // Vista del profesor (o administrador) para un alumno concreto.
        function renderDiagnosticoProfesor(studentId, nombre, entreno) {
            const panel = document.getElementById("diagnostico-report");
            const body = document.getElementById("diagnostico-body");
            tituloDiagnostico("Diagnóstico y plan de entrenamiento — " + nombre);
            panel.classList.remove("hidden");
            /* Plegado cuando lo mira quien da clase: es el bloque más largo del
               informe y casi nunca es a lo que se venía —el nivel ya se lee en el
               índice de la clase—. Para el propio alumno se abre (más abajo, en
               renderDiagnosticoAlumno): su plan es justamente a lo que viene. */
            panel.open = false;

            const student = teacherData.resumenPorAlumno[studentId] || { id: studentId };
            if (!entreno.diagnostico) { body.innerHTML = eloEditorHTML(student) + sinDiagnosticoHTML(nombre, true); conectarEloEditor(student); return; }

            const resumen = PE.resumir(conEloActual(entreno.diagnostico.detail, student));
            const plan = PE.generarPlan(resumen);
            const guardado = (teacherData.plansByStudent || {})[studentId];
            // Lo que el profesor escribió a mano la última vez se reaplica encima
            // del plan recién calculado (ver el comentario de aplicarEdicionManual).
            if (guardado && guardado.plan && guardado.plan.editado) aplicarEdicionManual(plan, guardado.plan.editado);
            const editadoNota = guardado && guardado.plan && guardado.plan.editado ? " · con ajustes a mano" : "";
            // Lo mismo que el lote: si la base no le deja escribirlo, no se le ofrece.
            const escribible = puedeEscribirPlan(studentId);
            const estado = !guardado
                ? "Sin guardar todavía."
                : guardado.shared
                    ? `Compartido con el alumno el ${fmtFecha(guardado.updated_at)}${editadoNota}: lo ve en su propia página de Informes.`
                    : `Guardado el ${fmtFecha(guardado.updated_at)}${editadoNota}, sin compartir: el alumno no lo ve.`;

            body.innerHTML = `
                ${cabeceraDiagnosticoHTML(resumen, entreno.diagnostico.created_at, false)}
                ${eloEditorHTML(student)}
                <h3 class="font-serif font-bold text-brand-800 dark:text-white mb-2">Área por área</h3>
                <div class="space-y-3 mb-5">${barrasAreasHTML(resumen)}</div>
                <div class="grid sm:grid-cols-2 gap-4 mb-5">
                    <div class="bg-red-50 dark:bg-red-950/30 rounded-xl p-4">
                        <p class="text-sm font-semibold text-red-700 dark:text-red-400 mb-1">Debilidades a atacar</p>
                        <ul class="list-disc pl-5 text-sm text-brand-600 dark:text-brand-300 space-y-1">${
                            resumen.debilidades.length
                                ? resumen.debilidades.map((d) => `<li>${d.nombre} (${d.porcentaje}%): ${PE.AREA_POR_ID[d.id].flojo}</li>`).join("")
                                : "<li>Ninguna área por debajo del 60%: el plan trabaja las tres más bajas para seguir subiendo.</li>"}</ul>
                    </div>
                    <div class="bg-green-50 dark:bg-green-950/30 rounded-xl p-4">
                        <p class="text-sm font-semibold text-green-700 dark:text-green-400 mb-1">Fortalezas a sostener</p>
                        <ul class="list-disc pl-5 text-sm text-brand-600 dark:text-brand-300 space-y-1">${
                            resumen.fortalezas.length
                                ? resumen.fortalezas.map((f) => `<li>${f.nombre} (${f.porcentaje}%): ${PE.AREA_POR_ID[f.id].solido}</li>`).join("")
                                : "<li>Todavía ninguna área por encima del 80%: conviene consolidar antes de ampliar temario.</li>"}</ul>
                    </div>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h3 class="font-serif font-bold text-brand-800 dark:text-white">Plan de entrenamiento · 4 semanas</h3>
                    ${!escribible ? "" : `<div class="flex gap-2">
                        <button type="button" id="plan-editar" class="text-xs border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-300 font-semibold px-3 py-1.5 rounded-lg hover:border-accent-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">✏️ Editar a mano</button>
                        <button type="button" id="plan-recalcular" class="text-xs border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-300 font-semibold px-3 py-1.5 rounded-lg hover:border-accent-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">🔄 Recalcular</button>
                    </div>`}
                </div>
                <div id="plan-cuerpo">${planHTML(plan)}</div>
                <div class="mt-5 border-t border-brand-100 dark:border-brand-800 pt-4">
                    <label for="plan-nota" class="block text-xs font-semibold text-brand-500 dark:text-brand-300 mb-1">Nota para el alumno (opcional)</label>
                    <textarea id="plan-nota" rows="2" class="w-full bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm text-brand-800 dark:text-brand-100 focus:outline-none focus:ring-2 focus:ring-accent-500" placeholder="Ej.: Empieza por los finales; el jueves los repasamos juntos.">${escVis(guardado && guardado.nota ? guardado.nota : "")}</textarea>
                    <p id="plan-estado" class="text-xs text-brand-450 dark:text-brand-350 mt-2">${estado}</p>
                    ${!escribible ? `<p class="text-xs text-brand-500 dark:text-brand-300 mt-3">Es de solo lectura: el plan lo guarda y lo comparte quien le da clase.</p>` : `<div class="flex flex-wrap gap-2 mt-3">
                        <button type="button" id="plan-compartir" class="bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-4 py-2 rounded-lg text-sm transition-colors">${guardado && guardado.shared ? "Actualizar lo compartido" : "Compartir con el alumno"}</button>
                        <button type="button" id="plan-guardar" class="border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-300 font-semibold px-4 py-2 rounded-lg text-sm hover:border-accent-500 transition-colors">Guardar sin compartir</button>
                        ${guardado && guardado.shared ? '<button type="button" id="plan-ocultar" class="border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-300 font-semibold px-4 py-2 rounded-lg text-sm hover:border-red-500 transition-colors">Dejar de compartir</button>' : ""}
                    </div>`}
                </div>`;

            conectarEloEditor(student);
            marcarAvanceDelPlan(document.getElementById("plan-cuerpo"), studentId, entreno.diagnostico.created_at);
            if (!escribible) return;
            document.getElementById("plan-editar").addEventListener("click", () => activarEdicionPlan(plan));
            document.getElementById("plan-recalcular").addEventListener("click", async () => {
                if (!(await Avisos.confirmar("Se pierden los ajustes que hiciste a mano.", { titulo: "¿Volver al plan que calcula el diagnóstico?", aceptar: "Recalcular", peligro: true }))) return;
                Object.assign(plan, PE.generarPlan(resumen));
                plan.editado = null;
                pintarPlanCuerpo(plan);
                document.getElementById("plan-estado").textContent = "Recalculado desde el diagnóstico: falta guardar o compartir para que quede así.";
            });
            const guardar = (compartir) => guardarPlan(studentId, plan, entreno.diagnostico, compartir);
            document.getElementById("plan-compartir").addEventListener("click", () => guardar(true));
            document.getElementById("plan-guardar").addEventListener("click", () => guardar(false));
            const ocultar = document.getElementById("plan-ocultar");
            if (ocultar) ocultar.addEventListener("click", () => guardar(false));
        }

        async function guardarPlan(studentId, plan, diagnostico, compartir) {
            const estadoEl = document.getElementById("plan-estado");
            const nota = (document.getElementById("plan-nota").value || "").trim();
            estadoEl.textContent = "Guardando…";
            const fila = {
                student_id: studentId,
                teacher_id: profile.id,
                // `generado` es lo que de verdad ve el alumno y lo que lee el
                // correo a la casa (informe_de_alumno() en la base). `editado` es
                // aparte: solo lo usa esta misma página, para reaplicar los
                // ajustes a mano encima de un plan recién calculado la próxima
                // vez que se abra (ver aplicarEdicionManual).
                plan: { generado: plan, diagnostico_fecha: diagnostico.created_at, editado: plan.editado || null },
                nota: nota || null,
                shared: compartir,
                updated_at: new Date().toISOString(),
            };
            const { data, error } = await sb.from("training_plans").upsert(fila, { onConflict: "student_id" }).select().maybeSingle();
            if (error) {
                estadoEl.textContent = "No se pudo guardar el plan: " + error.message;
                return;
            }
            teacherData.plansByStudent[studentId] = data || fila;
            estadoEl.textContent = compartir
                ? "Compartido con el alumno: ya lo ve en su página de Informes."
                : "Guardado sin compartir: el alumno no lo ve.";
            applyTeacherFilters();
        }

        // Vista del propio alumno: su diagnóstico y, si el profesor se lo compartió, su plan.
        function renderDiagnosticoAlumno(entreno, planCompartido) {
            const panel = document.getElementById("diagnostico-report");
            const body = document.getElementById("diagnostico-body");
            tituloDiagnostico("Tu nivel y tu plan de entrenamiento");
            panel.classList.remove("hidden");
            // Para el alumno va ABIERTO: su plan es a lo que viene a esta página.
            panel.open = true;

            if (!entreno.diagnostico) { body.innerHTML = sinDiagnosticoHTML("", false); return; }
            const resumen = PE.resumir(conEloActual(entreno.diagnostico.detail, profile));
            const plan = (planCompartido && planCompartido.plan && planCompartido.plan.generado) || null;

            body.innerHTML = `
                ${cabeceraDiagnosticoHTML(resumen, entreno.diagnostico.created_at, true)}
                <h3 class="font-serif font-bold text-brand-800 dark:text-white mb-2">Área por área</h3>
                <div class="space-y-3 mb-5">${barrasAreasHTML(resumen)}</div>
                ${plan ? `
                    <div class="bg-accent-500/10 border border-accent-500/40 rounded-xl p-4 mb-4">
                        <p class="text-sm font-semibold text-brand-800 dark:text-white">Tu profesor te compartió un plan de entrenamiento</p>
                        ${planCompartido.nota ? `<p class="text-sm text-brand-600 dark:text-brand-300 mt-1">“${escVis(planCompartido.nota)}”</p>` : ""}
                    </div>
                    ${planHTML(plan)}`
                  : `<p class="text-sm text-brand-500 dark:text-brand-300">Tu profesor todavía no te ha compartido un plan. Mientras tanto, lo más flojo del diagnóstico es ${resumen.debilidades.length ? resumen.debilidades.map((d) => d.nombre.toLowerCase()).join(", ") : "nada en particular: sigue con tu ritmo"} — por ahí conviene empezar.</p>
                     <p class="text-xs text-brand-450 dark:text-brand-350 mt-2"><a href="entreno/diagnostico.html" class="text-accent-700 dark:text-accent-400 hover:underline">Ver el detalle completo de tu diagnóstico</a></p>`}`;
            if (plan) marcarAvanceDelPlan(body, profile.id, (planCompartido.plan && planCompartido.plan.diagnostico_fecha) || entreno.diagnostico.created_at);
        }


        /* ---------------- Diagnósticos de la clase ----------------
           Resumen y gráficos de los diagnósticos de todos los alumnos asignados
           (para un administrador, de todos los alumnos que ve).

           Sobre el color: las barras de las áreas usan las tres bandas
           pedagógicas —menos de 60 a trabajar, 60-79 en camino, 80 o más firme—
           sobre la NOTA del área (PlanEntrenamiento.notaDeArea): el porcentaje en
           los diagnósticos viejos y, en los de 60 preguntas, el rendimiento
           respecto de lo esperable para la fuerza de cada alumno. Verde y ámbar no
           se distinguen con daltonismo (se comprobó: ΔE 5.7 en deutan), así que
           el color NUNCA va solo: cada barra lleva su valor y el nombre de su
           banda en texto, y hay leyenda. La barra de «Nivel por alumno» es una
           magnitud (la fuerza), no un juicio, y va de un solo color. */
        const BANDAS = [
            { desde: 80, clase: "bg-green-600", etiqueta: "firme" },
            { desde: 60, clase: "bg-accent-500", etiqueta: "en camino" },
            { desde: 0,  clase: "bg-red-500",   etiqueta: "a trabajar" },
        ];
        const bandaDe = (pct) => BANDAS.find((b) => pct >= b.desde);

        // Barra horizontal: pista recesiva, marca de 10px con el extremo redondeado
        // y pegada a la línea de base, y el valor siempre en texto al lado.
        function barraHTML(pct, titulo, clase) {
            const banda = bandaDe(pct);
            return `<div class="w-full h-2.5 bg-brand-100 dark:bg-brand-800 rounded-sm overflow-hidden" title="${escVis(titulo)}">
                <div class="h-full ${clase || banda.clase} rounded-r" style="width:${Math.max(pct, 1)}%"></div>
            </div>`;
        }

        function leyendaBandasHTML() {
            return `<p class="text-xs text-brand-450 dark:text-brand-350 mt-4">
                ${BANDAS.slice().reverse().map((b) => `<span class="inline-flex items-center gap-1 mr-3"><span class="inline-block w-2.5 h-2.5 rounded-sm ${b.clase}"></span>${b.etiqueta} (${b.desde === 0 ? "menos de 60" : b.desde === 60 ? "60 a 79" : "80 o más"})</span>`).join("")}
            </p>`;
        }

        // Junta el último diagnóstico de cada alumno visible.
        function diagnosticosDeClase() {
            const conDiagnostico = [], pendientes = [];
            filteredStudents().forEach((s) => {
                const diag = teacherData.diagnosticoPorAlumno[s.id];
                const nombre = s.full_name || s.email;
                if (diag && diag.detalle) {
                    conDiagnostico.push({ id: s.id, nombre, elo: s.elo || null, fecha: diag.fecha, resumen: PE.resumir(conEloActual(diag.detalle, s)) });
                } else {
                    // "Lo dejó a medias" no es lo mismo que "no lo ha empezado": al primero
                    // se le recuerda que lo termine, al segundo hay que asignárselo.
                    const aMedias = diag && diag.a_medias_pregunta
                        ? { pregunta: diag.a_medias_pregunta, fecha: diag.a_medias_fecha }
                        : null;
                    pendientes.push({ id: s.id, nombre, aMedias });
                }
            });
            // Por fuerza estimada y no por porcentaje: un 60 % de la prueba nueva
            // (con la mitad difícil) vale mucho más que un 60 % de la vieja.
            conDiagnostico.sort((a, b) => (b.resumen.elo.combinado - a.resumen.elo.combinado) || (b.resumen.porcentaje - a.resumen.porcentaje));
            return { conDiagnostico, pendientes };
        }

/* ---------------- Exámenes de arbitraje del público ----------------
   Los deja cualquiera en nivel-de-arbitraje.html: no son alumnos, así que los
   filtros de alumno y de grupo no les aplican. Por eso llevan el suyo, el de
   estado, que es la pregunta que de verdad se hace desde acá: ¿a quién falta
   responderle? La retroalimentación se escribe en arbitraje.html, que es donde
   está el detalle pregunta por pregunta. */
let filtroArbitraje = "";   // "" | "pendientes" | "respondidos"

function arbitrajesFiltrados() {
  const todos = (teacherData.arbitrajes || []);
  if (filtroArbitraje === "pendientes") return todos.filter((r) => !r.revisado);
  if (filtroArbitraje === "respondidos") return todos.filter((r) => r.revisado);
  return todos;
}

function renderArbitrajesPublicos(contenedor) {
  if (!contenedor) return;
  const todos = (teacherData.arbitrajes || []);
  const pendientes = todos.filter((r) => !r.revisado).length;
  const conNota = todos.filter((r) => typeof r.porcentaje === "number");
  const promedio = conNota.length ? Math.round(conNota.reduce((t, r) => t + r.porcentaje, 0) / conNota.length) : null;

  contenedor.innerHTML = `
    <div class="grid grid-cols-3 gap-3 mb-4">
      <div class="bg-brand-50 dark:bg-brand-800 rounded-xl p-3">
        <p class="text-xl font-bold text-brand-800 dark:text-white">${todos.length}</p>
        <p class="text-xs text-brand-500 dark:text-brand-300">exámenes recibidos</p>
      </div>
      <div class="bg-brand-50 dark:bg-brand-800 rounded-xl p-3">
        <p class="text-xl font-bold ${pendientes ? "text-accent-600" : "text-brand-800 dark:text-white"}">${pendientes}</p>
        <p class="text-xs text-brand-500 dark:text-brand-300">sin responder</p>
      </div>
      <div class="bg-brand-50 dark:bg-brand-800 rounded-xl p-3">
        <p class="text-xl font-bold text-brand-800 dark:text-white">${promedio === null ? "—" : promedio + "%"}</p>
        <p class="text-xs text-brand-500 dark:text-brand-300">promedio del grupo</p>
      </div>
    </div>
    <div class="mb-3 max-w-xs">
      <label for="arbitraje-estado" class="block text-xs font-semibold text-brand-500 dark:text-brand-300 mb-1">Estado</label>
      <select id="arbitraje-estado" class="w-full bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm text-brand-800 dark:text-brand-100 focus:outline-none focus:ring-2 focus:ring-accent-500">
        <option value="">Todos</option>
        <option value="pendientes">🟡 Sin responder</option>
        <option value="respondidos">✅ Respondidos</option>
      </select>
    </div>
    <div class="overflow-x-auto"><table class="w-full text-sm">
      <thead><tr class="text-left text-brand-450 dark:text-brand-350 uppercase text-xs border-b border-brand-100 dark:border-brand-800">
        <th class="py-2 pr-4 font-semibold">Persona</th>
        <th class="py-2 pr-4 font-semibold">Fecha</th>
        <th class="py-2 pr-4 font-semibold">Nivel estimado</th>
        <th class="py-2 pr-4 font-semibold">%</th>
        <th class="py-2 pr-4 font-semibold">A reforzar</th>
        <th class="py-2 font-semibold">Estado</th>
      </tr></thead>
      <tbody id="arbitrajes-tbody"></tbody>
    </table></div>`;

  const selector = contenedor.querySelector("#arbitraje-estado");
  selector.value = filtroArbitraje;
  selector.addEventListener("change", () => {
    filtroArbitraje = selector.value;
    pintarFilasArbitraje(contenedor);
  });
  pintarFilasArbitraje(contenedor);
}

function pintarFilasArbitraje(contenedor) {
  const tbody = contenedor.querySelector("#arbitrajes-tbody");
  if (!tbody) return;
  const filas = arbitrajesFiltrados();
  tbody.innerHTML = "";
  if (!filas.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.className = "py-3 text-brand-450 dark:text-brand-350";
    td.textContent = (teacherData.arbitrajes || []).length
      ? "Ninguno con ese estado."
      : "Todavía no ha llegado ninguno.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }
  filas.forEach((r) => {
    const tr = document.createElement("tr");
    tr.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0";

    const persona = document.createElement("td");
    persona.className = "py-2 pr-4";
    const nom = document.createElement("p");
    nom.className = "font-medium text-brand-700 dark:text-brand-200";
    nom.textContent = r.nombre || "—";
    const correo = document.createElement("p");
    correo.className = "text-xs text-brand-450 dark:text-brand-350";
    correo.textContent = r.email || "";
    persona.append(nom, correo);

    const fecha = document.createElement("td");
    fecha.className = "py-2 pr-4 text-brand-500 dark:text-brand-300";
    fecha.textContent = fmtFecha(r.created_at);

    const nivel = document.createElement("td");
    nivel.className = "py-2 pr-4 text-brand-500 dark:text-brand-300";
    nivel.textContent = r.nivel || "—";

    const nota = document.createElement("td");
    nota.className = "py-2 pr-4 text-brand-500 dark:text-brand-300";
    nota.textContent = typeof r.porcentaje === "number" ? r.porcentaje + "%" : "—";

    const flojas = document.createElement("td");
    flojas.className = "py-2 pr-4 text-xs text-brand-500 dark:text-brand-300";
    flojas.textContent = areasFlojasArbitraje(r).join(", ") || "—";

    const estado = document.createElement("td");
    estado.className = "py-2 text-xs " + (r.revisado ? "text-green-600 dark:text-green-400" : "text-accent-600");
    estado.textContent = r.revisado
      ? "✅ respondido" + (r.revisado_at ? " · " + fmtFecha(r.revisado_at) : "")
      : "🟡 sin responder";

    tr.append(persona, fecha, nivel, nota, flojas, estado);
    tbody.appendChild(tr);
  });
}

/* Las áreas por debajo del 60%, con el mismo corte que usa el resultado que ve
   la persona. Sale del detalle guardado, no se vuelve a calcular nada. */
function areasFlojasArbitraje(fila) {
  const AN = window.ArbitrajeNivel;
  const areas = (fila.detalle && fila.detalle.areas) || {};
  return (AN ? AN.AREAS : [])
    .map((a) => {
      const d = areas[a.id];
      if (!d || !d.peso) return null;
      return { nombre: a.nombre, porcentaje: Math.round((d.logrado / d.peso) * 100) };
    })
    .filter((a) => a && a.porcentaje < 60)
    .sort((x, y) => x.porcentaje - y.porcentaje)
    .map((a) => `${a.nombre.toLowerCase()} (${a.porcentaje}%)`);
}

        /* ---------------- El informe del grupo en PDF ----------------
           Para una reunión con las familias o el colegio: el grupo elegido
           arriba (o todos), con los MISMOS números de esta página (asistencia
           sin las justificadas, el nivel de PlanEntrenamiento, la nota de cada
           área). El buscador no cuenta: un informe de grupo es del grupo. Los
           tres archivos se bajan al apretar el botón. Ver «El informe del grupo
           en PDF» en docs/decisiones/informes.md. */
        function datosInformeGrupo() {
            const sel = document.getElementById("group-filter");
            const grupo = sel.value ? sel.selectedOptions[0].textContent : "";
            const alumnos = filteredStudents().map((s) => {
                const r = nivelDeAlumno(s);
                return {
                    nombre: s.full_name || s.email || "Sin nombre",
                    asistencia: asistenciaDe(s, teacherData.closedSessions),
                    minutosClase: s.minutos_clase || 0,
                    minutosEjercicios: s.minutos_ejercicios || 0,
                    respuestas: s.respuestas || 0,
                    correctas: s.correctas || 0,
                    nivel: r ? { etiqueta: r.nivel.etiqueta, elo: r.elo.combinado, porArea: r.porArea } : null,
                };
            });
            const conDiag = alumnos.filter((a) => a.nivel);
            const areas = conDiag.length ? PE.AREAS.map((a) => {
                const notas = conDiag.map((x) => (x.nivel.porArea.find((y) => y.id === a.id) || {}).nota).filter((v) => typeof v === "number");
                const promedio = notas.length ? Math.round(notas.reduce((t, v) => t + v, 0) / notas.length) : 0;
                return { nombre: a.nombre, promedio, banda: bandaDe(promedio).etiqueta };
            }) : [];
            return { grupo, profesor: profile.full_name || "", fecha: new Date(), clasesCerradas: teacherData.closedSessions || 0, alumnos, areas };
        }
        let pdfGrupoListo = null;
        function cargarPdfGrupo() {
            if (!pdfGrupoListo) {
                const cargar = (src) => new Promise((ok, mal) => {
                    const sc = document.createElement("script");
                    sc.src = src;
                    sc.onload = ok;
                    sc.onerror = () => mal(new Error("no se pudo cargar " + src));
                    document.head.appendChild(sc);
                });
                pdfGrupoListo = Promise.all([
                    window.ReportePDF ? null : cargar("js/reporte-pdf.js"),
                    window.MarcaAgua ? null : cargar("js/marca-agua.js"),
                    window.InformeGrupoPDF ? null : cargar("js/informe-grupo-pdf.js"),
                ]).catch((e) => { pdfGrupoListo = null; throw e; });
            }
            return pdfGrupoListo;
        }
        async function bajarInformeGrupo() {
            const boton = document.getElementById("informe-grupo-pdf");
            const estado = document.getElementById("informe-grupo-estado");
            const datos = datosInformeGrupo();
            if (!datos.alumnos.length) { estado.textContent = "No hay alumnos en este grupo."; return; }
            boton.disabled = true;
            estado.textContent = "Armando el PDF…";
            try {
                await cargarPdfGrupo();
                const r = await InformeGrupoPDF.descargar(datos);
                estado.textContent = "Listo: se bajó «" + r.nombre + "» con " + datos.alumnos.length + (datos.alumnos.length === 1 ? " alumno." : " alumnos.");
            } catch (e) {
                console.error(e);
                estado.textContent = "";
                Avisos.avisar("No se pudo armar el PDF. Vuelve a intentarlo.", { tipo: "error" });
            } finally {
                boton.disabled = false;
            }
        }
        document.getElementById("informe-grupo-pdf").addEventListener("click", bajarInformeGrupo);

        /* El PDF de un visitante: los tres archivos se bajan al apretar el botón,
           no al abrir Informes. Este panel es solo de administración y el
           generador no le sirve a nadie más que la vea. */
        let pdfVisitanteListo = null;
        function cargarPdfVisitante() {
            if (!pdfVisitanteListo) {
                const cargar = (src) => new Promise((ok, mal) => {
                    const sc = document.createElement("script");
                    sc.src = src;
                    sc.onload = ok;
                    sc.onerror = () => mal(new Error("no se pudo cargar " + src));
                    document.head.appendChild(sc);
                });
                pdfVisitanteListo = Promise.all([
                    window.ReportePDF ? null : cargar("js/reporte-pdf.js"),
                    window.MarcaAgua ? null : cargar("js/marca-agua.js"),
                    window.DiagnosticoVisitantePDF ? null : cargar("js/diagnostico-visitante-pdf.js"),
                ]).catch((e) => { pdfVisitanteListo = null; throw e; });
            }
            return pdfVisitanteListo;
        }

        /* El número al que escribir sale de los ajustes de la Academia, como en
           los correos a las familias: si no hay ninguno no se inventa uno, y el
           PDF sale solo con el sitio. */
        async function whatsappAcademia() {
            try {
                const { data } = await sb.from("ajustes_academia").select("valor").eq("clave", "whatsapp_consultas").maybeSingle();
                return (data && data.valor) ? String(data.valor).trim() : null;
            } catch (e) { return null; }
        }

        /* El enlace propio del diagnóstico: se arma desde la CARPETA de esta
           página (informes.html está en la raíz), no cortándole el nombre,
           así sirve igual abierta como /informes o /informes.html (ver «Los
           formularios» en docs/decisiones/cuentas-y-formularios.md). */
        function enlaceDiagnosticoDe(codigo) {
            return new URL("entreno/diagnostico.html?s=" + encodeURIComponent(codigo), location.href).href;
        }

        function bloqueEnlaceDiagnostico(codigo) {
            const caja = document.createElement("div");
            caja.className = "rounded-xl bg-brand-50 dark:bg-brand-800 px-4 py-3 mb-4";
            caja.innerHTML = `
                <label for="enlace-diagnostico" class="block text-sm font-semibold text-brand-800 dark:text-white">Tu enlace del diagnóstico</label>
                <p class="text-xs text-brand-500 dark:text-brand-300 mt-1 mb-2">Compártelo con quien quieras medirle el nivel: no necesita cuenta. Lo que se haga por este enlace te llega solo a ti, aquí.</p>
                <div class="flex flex-wrap gap-2">
                    <input id="enlace-diagnostico" type="text" readonly class="flex-1 min-w-0 px-3 py-2 rounded-lg border border-brand-200 dark:border-brand-700 bg-white dark:bg-brand-900 text-brand-800 dark:text-white text-xs font-mono">
                    <button type="button" data-copiar class="text-xs bg-accent-500 hover:bg-accent-400 text-brand-900 font-semibold px-3 py-2 rounded-lg transition-colors">Copiar enlace</button>
                </div>
                <p data-copiado class="text-xs text-brand-500 dark:text-brand-300 mt-1" role="status"></p>`;
            const campo = caja.querySelector("input");
            campo.value = enlaceDiagnosticoDe(codigo);
            campo.addEventListener("focus", () => campo.select());
            caja.querySelector("[data-copiar]").addEventListener("click", async () => {
                const estado = caja.querySelector("[data-copiado]");
                try {
                    await navigator.clipboard.writeText(campo.value);
                    estado.textContent = "Enlace copiado.";
                } catch (e) {
                    campo.select();
                    estado.textContent = "No se pudo copiar solo: ya quedó seleccionado, cópialo con Ctrl + C.";
                }
            });
            return caja;
        }

        /* La academia del PDF: si el diagnóstico llegó por el enlace del supervisor
           de UNA academia, el PDF lleva su marca (su nombre, su logo, su color y
           su WhatsApp). Lo decide la base, marca_de_diagnostico(), que solo
           contesta a quien puede ver ese diagnóstico. El color se vuelve a medir
           contra el blanco: si no da 4,5, el PDF va con su nombre y su logo pero
           sin su color. Si algo falla, el PDF sale como siempre. Ver «El PDF del
           diagnóstico con la marca de la academia» en docs/decisiones/informes.md. */
        async function marcaDelDiagnostico(v) {
            if (!v.supervisor_id) return null;
            try {
                const { data, error } = await sb.rpc("marca_de_diagnostico", { p_id: v.id });
                const f = Array.isArray(data) ? data[0] : data;
                if (error || !f || !f.nombre) return null;
                const MA = window.MarcaAcademia;
                const c = MA && f.color ? MA.contrasteConBlanco(f.color) : null;
                return {
                    nombre: f.nombre,
                    color: c != null && c >= 4.5 ? f.color : null,
                    logoUrl: MA && f.logo_path ? MA.urlDelLogo(f.logo_path) : "",
                    whatsapp: f.whatsapp || null,
                };
            } catch (e) { return null; }
        }

        // Visitantes: lista de más reciente a más antiguo, con contacto, nivel y Elo; cada uno
        // se puede desplegar (mismas barras por área que un alumno) y marcar como atendido.
        function renderDiagnosticosVisitantes(contenedor) {
            const lista = teacherData.visitantes || [];
            contenedor.innerHTML = "";
            if (teacherData.enlaceDiagnostico) contenedor.appendChild(bloqueEnlaceDiagnostico(teacherData.enlaceDiagnostico));
            if (!lista.length && !profile.is_admin) {
                const p = document.createElement("p");
                p.className = "text-sm text-brand-450 dark:text-brand-350";
                p.textContent = teacherData.enlaceDiagnostico
                    ? "Todavía no llegó ningún diagnóstico por tu enlace. Cuando alguien lo haga, aparece aquí con su nombre, su correo y su nivel."
                    : "No se pudo traer tu enlace del diagnóstico. Vuelve a cargar la página en un momento.";
                contenedor.appendChild(p);
                return;
            }
            if (!lista.length) {
                contenedor.innerHTML = '<p class="text-sm text-brand-450 dark:text-brand-350">Todavía nadie ha hecho el diagnóstico público. El enlace está en la portada, en Cursos y en cada curso: <code class="text-xs">entreno/diagnostico.html</code>.</p>';
                return;
            }
            const nuevos = lista.filter((v) => !v.atendido).length;
            const cab = document.createElement("p");
            cab.className = "text-xs text-brand-450 dark:text-brand-350 mb-3";
            cab.textContent = `${lista.length} diagnóstico${lista.length === 1 ? "" : "s"} de visitantes` + (nuevos ? ` · ${nuevos} sin atender` : " · todos atendidos");
            contenedor.appendChild(cab);
            lista.forEach((v) => {
                const resumen = PE.resumir(v.detalle || {});
                const fila = document.createElement("div");
                fila.className = "border border-brand-100 dark:border-brand-800 rounded-xl p-3 mb-2" + (v.atendido ? "" : " border-l-4 border-l-accent-500");
                const tel = (v.telefono || "").replace(/[^\d+]/g, "");
                const contacto = [
                    v.email ? `<a href="mailto:${escVis(v.email)}" class="text-accent-700 dark:text-accent-400 hover:underline">${escVis(v.email)}</a>` : "",
                    v.telefono ? `<a href="https://wa.me/${escVis(tel.replace(/^\+/, ""))}" target="_blank" rel="noopener" class="text-accent-700 dark:text-accent-400 hover:underline">WhatsApp ${escVis(v.telefono)}</a>` : "",
                ].filter(Boolean).join(" · ");
                fila.innerHTML = `
                    <div class="flex flex-wrap items-baseline justify-between gap-2">
                        <p class="text-sm font-semibold text-brand-800 dark:text-white">${escVis(v.nombre)}${v.atendido ? "" : ' <span class="text-[10px] uppercase tracking-wide text-accent-700 dark:text-accent-400 ml-1">nuevo</span>'}</p>
                        <p class="text-xs text-brand-500 dark:text-brand-300 whitespace-nowrap">${fmtFecha(v.created_at)} · <strong>${escVis(v.nivel || resumen.nivel.etiqueta)}</strong> · ${v.porcentaje != null ? v.porcentaje : resumen.porcentaje}%${v.elo ? ` · Elo ${v.elo}` : ""}</p>
                    </div>
                    ${contacto ? `<p class="text-xs text-brand-500 dark:text-brand-300 mt-1">${contacto}</p>` : ""}
                    ${profile.is_admin && v.supervisor_id ? `<p class="text-xs text-brand-500 dark:text-brand-300 mt-1">Llegó por el enlace de ${escVis((teacherData.nombresSupervisores || {})[v.supervisor_id] || "un supervisor")}</p>` : ""}
                    <div class="flex flex-wrap gap-2 mt-2">
                        <button type="button" data-ver class="text-xs border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-300 font-semibold px-3 py-1.5 rounded-lg hover:border-accent-500 transition-colors" aria-expanded="false">Ver detalle</button>
                        <button type="button" data-atendido class="text-xs border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-300 font-semibold px-3 py-1.5 rounded-lg hover:border-accent-500 transition-colors">${v.atendido ? "Marcar como pendiente" : "Marcar como atendido"}</button>
                        <button type="button" data-pdf class="text-xs border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-300 font-semibold px-3 py-1.5 rounded-lg hover:border-accent-500 transition-colors" aria-label="Descargar en PDF el diagnóstico de ${escVis(v.nombre)}">⬇ Descargar PDF</button>
                    </div>
                    <p data-pdf-estado class="text-xs text-brand-500 dark:text-brand-300 mt-1" role="status"></p>
                    <div data-detalle class="hidden mt-3"></div>`;
                const det = fila.querySelector("[data-detalle]");
                fila.querySelector("[data-ver]").addEventListener("click", (ev) => {
                    const abierto = det.classList.toggle("hidden");
                    ev.currentTarget.setAttribute("aria-expanded", String(!abierto));
                    ev.currentTarget.textContent = abierto ? "Ver detalle" : "Ocultar detalle";
                    if (!abierto && !det.innerHTML) {
                        det.innerHTML = cabeceraDiagnosticoHTML(resumen, v.created_at, false) + `<div class="space-y-3">${barrasAreasHTML(resumen)}</div>` +
                            `<p class="text-xs text-brand-450 dark:text-brand-350 mt-3">Debilidades: ${resumen.debilidades.length ? resumen.debilidades.map((d) => `${d.nombre} (${d.porcentaje}%)`).join(", ") : "ninguna por debajo del 60%"}.</p>`;
                    }
                });
                fila.querySelector("[data-pdf]").addEventListener("click", async (ev) => {
                    const boton = ev.currentTarget;
                    const estado = fila.querySelector("[data-pdf-estado]");
                    boton.disabled = true;
                    estado.textContent = "Armando el PDF…";
                    try {
                        await cargarPdfVisitante();
                        const academia = await marcaDelDiagnostico(v);
                        const r = await DiagnosticoVisitantePDF.descargar(v, academia
                            ? { academia: academia }
                            : { whatsapp: await whatsappAcademia() });
                        estado.textContent = "Listo, se descargó " + r.nombre + ".";
                    } catch (e) {
                        estado.textContent = "No se pudo armar el PDF: " + ((e && e.message) || e);
                    } finally {
                        boton.disabled = false;
                    }
                });
                fila.querySelector("[data-atendido]").addEventListener("click", async (ev) => {
                    const boton = ev.currentTarget;
                    boton.disabled = true;
                    const { error } = await sb.from("diagnosticos_publicos").update({ atendido: !v.atendido }).eq("id", v.id);
                    if (error) { boton.disabled = false; boton.textContent = "No se pudo guardar"; return; }
                    v.atendido = !v.atendido;
                    applyTeacherFilters();
                });
                contenedor.appendChild(fila);
            });
        }

        /* ---------------- Compartir los planes de una vez ----------------
           El plan se genera solo desde el diagnóstico y ya tenía su botón de
           compartir — pero uno por alumno, dentro del informe individual. Con
           veintitantos alumnos eso son veintitantas visitas, así que
           `training_plans` estuvo en CERO desde que la tabla existe: nadie lo
           hizo nunca, ni una vez.

           Y sin plan compartido no lo ve ni el alumno en su página ni su casa
           en el informe, o sea que el plan cuenta como que no existe.

           El botón NO aparece cuando ya están todos: un control que no cambia
           nada es peor que no tenerlo. */
        /* Los que la base le deja escribir: el lote es UN insert, y una sola
           fila rechazada por la RLS tumba las demás. Los que no son suyos
           (alumnos que solo supervisa) se cuentan aparte: su plan lo comparte
           quien les da clase. */
        function puedeEscribirPlan(id) {
            const s = teacherData.planEscribible;
            return !s || s.has(id);
        }

        function planesQueFaltan(conDiagnostico) {
            const guardados = teacherData.plansByStudent || {};
            const nuevos = [], soloCompartir = [], ajenos = [];
            for (const d of conDiagnostico) {
                const g = guardados[d.id];
                if (g && g.shared) continue;                    // ya está: no se toca
                if (!puedeEscribirPlan(d.id)) ajenos.push(d);   // no es alumno suyo
                else if (g) soloCompartir.push(d);              // tiene borrador guardado
                else nuevos.push(d);
            }
            return { nuevos, soloCompartir, ajenos, total: nuevos.length + soloCompartir.length };
        }

        function bloqueCompartirPlanes(conDiagnostico) {
            // «Ver como» otra persona no publica nada.
            if (profile._persona) return "";
            const { total, ajenos } = planesQueFaltan(conDiagnostico);
            const compartidos = conDiagnostico.length - total - ajenos.length;
            const lineaAjenos = !ajenos.length ? "" : ajenos.length === 1
                ? "1 alumno sin plan compartido no es alumno tuyo: lo comparte su profesor."
                : `${ajenos.length} alumnos sin plan compartido no son alumnos tuyos: los comparte su profesor.`;
            if (!total) {
                // Todos al día: se dice en una línea y sin botón.
                if (ajenos.length) {
                    return `<p class="mb-5 text-sm text-brand-500 dark:text-brand-300">
                        ✅ Tus alumnos con diagnóstico tienen su plan compartido. ${lineaAjenos}</p>`;
                }
                return `<p class="mb-5 text-sm text-brand-500 dark:text-brand-300">
                    ✅ Los ${conDiagnostico.length} alumnos con diagnóstico tienen su plan compartido:
                    lo ven en su página y va en el informe que llega a su casa.</p>`;
            }
            return `
                <div class="mb-6 rounded-xl border border-accent-500/40 bg-accent-50 dark:bg-brand-800 p-4">
                    <p class="text-sm font-semibold text-brand-800 dark:text-white mb-1">
                        ${compartidos} de ${conDiagnostico.length} tienen su plan compartido
                    </p>
                    <p class="text-xs text-brand-500 dark:text-brand-300 mb-3">
                        A ${total === 1 ? "el que falta no lo ve" : `los ${total} que faltan no los ven`}
                        ni ellos ni su casa. El plan ya está armado a partir de su diagnóstico:
                        esto solo lo publica.${lineaAjenos ? ` ${lineaAjenos}` : ""}
                    </p>
                    <button type="button" id="compartir-planes"
                        class="bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-4 py-2 rounded-lg text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">
                        Compartir ${total === 1 ? "el plan que falta" : `los ${total} planes que faltan`}
                    </button>
                    <p id="compartir-planes-estado" class="text-xs text-brand-500 dark:text-brand-300 mt-2"></p>
                </div>`;
        }

        /* Se confirma EN EL PROPIO BOTÓN y no con un diálogo del navegador, la
           misma decisión que borrar una nota de la bitácora. Acá pesa más
           todavía: esto publica material de veintitantos alumnos de una vez, y
           el segundo toque tiene que caer sobre un texto que diga exactamente
           qué va a pasar. */
        function conectarCompartirPlanes(contenedor) {
            const boton = contenedor.querySelector("#compartir-planes");
            if (!boton) return;
            const estado = contenedor.querySelector("#compartir-planes-estado");
            let confirmando = false;

            boton.addEventListener("click", async () => {
                const { conDiagnostico } = diagnosticosDeClase();
                const { nuevos, soloCompartir, total } = planesQueFaltan(conDiagnostico);
                if (!total) return;

                if (!confirmando) {
                    confirmando = true;
                    boton.textContent = `Sí, compartir con ${total === 1 ? "1 alumno" : `los ${total}`}`;
                    estado.textContent = total === 1
                        ? "Lo va a ver en su página, y su plan entrará en el informe que llega a su casa."
                        : `Los van a ver en su página, y sus planes entrarán en los informes que llegan a sus casas.`;
                    return;
                }

                boton.disabled = true;
                estado.textContent = "Compartiendo…";
                const ahora = new Date().toISOString();
                const fallos = [];
                let hechos = 0;

                /* A quien YA tiene un plan guardado sin compartir solo se le
                   cambia la marca: su plan y su nota se dejan como están.
                   Regenerarlo pisaría lo que el profesor ajustó a mano, y eso
                   no daría ningún error — simplemente perdería su trabajo. */
                if (soloCompartir.length) {
                    const { data, error } = await sb.from("training_plans")
                        .update({ shared: true, updated_at: ahora })
                        .in("student_id", soloCompartir.map((d) => d.id))
                        .select();
                    if (error) fallos.push(error.message);
                    else { (data || []).forEach((f) => { teacherData.plansByStudent[f.student_id] = f; }); hechos += (data || []).length; }
                }

                /* Y a quien no tiene ninguno se le arma el suyo. Va con
                   `ignoreDuplicates`: si entre que se pintó la pantalla y se
                   apretó el botón alguien le guardó un plan, se salta en vez de
                   pisárselo. */
                if (nuevos.length) {
                    const filas = nuevos.map((d) => ({
                        student_id: d.id,
                        teacher_id: profile.id,
                        plan: { generado: PE.generarPlan(d.resumen), diagnostico_fecha: d.fecha },
                        nota: null,
                        shared: true,
                        updated_at: ahora,
                    }));
                    const { data, error } = await sb.from("training_plans")
                        .upsert(filas, { onConflict: "student_id", ignoreDuplicates: true })
                        .select();
                    if (error) fallos.push(error.message);
                    else { (data || []).forEach((f) => { teacherData.plansByStudent[f.student_id] = f; }); hechos += (data || []).length; }
                }

                if (fallos.length) {
                    // Se dice lo que sí se hizo Y lo que falló: decir solo el
                    // error dejaría creer que no se compartió ninguno.
                    boton.disabled = false;
                    confirmando = false;
                    estado.textContent = `Se compartieron ${hechos} de ${total}. No se pudo con el resto: ${fallos[0]}`;
                    return;
                }
                estado.textContent = hechos === 1
                    ? "Listo: ya lo ve en su página, y entra en el próximo informe a su casa."
                    : `Listo: los ${hechos} ya lo ven en su página, y entran en el próximo informe a sus casas.`;
                // Se repinta desde los datos ya actualizados, así el bloque pasa
                // solo a la línea de "todos al día".
                applyTeacherFilters();
            });
        }

        // Cuántos diagnósticos se ven antes de tocar "ver más". Los mismos tres
        // que el índice de la clase: es lo que cabe de un vistazo sin bajar.
        const NIVELES_A_LA_VISTA = 3;
        // Y los mismos tres para la lista de quienes todavía no lo hicieron.
        const PENDIENTES_A_LA_VISTA = 3;

        function renderDiagnosticosClase(contenedor) {
            const { conDiagnostico, pendientes } = diagnosticosDeClase();
            const total = conDiagnostico.length + pendientes.length;

            if (!conDiagnostico.length) {
                const empezados = pendientes.filter((p) => p.aMedias);
                contenedor.innerHTML = `<p class="text-sm text-brand-500 dark:text-brand-300">Todavía ningún alumno ha terminado el diagnóstico${total ? ` (${total} asignado${total === 1 ? "" : "s"})` : ""}${empezados.length ? `; ${empezados.map((p) => `${escVis(p.nombre)} lo dejó en la pregunta ${p.aMedias.pregunta}`).join(", ")}` : ""}. Está en Evaluaciones › Diagnóstico de nivel y toma unos 20 minutos.${profile && profile.is_admin ? ` También se puede aplicar en papel con <a href="material/diagnostico-de-nivel/diagnostico-de-nivel.pdf" class="text-accent-700 dark:text-accent-400 hover:underline">la versión imprimible</a>, y para estudiar y corregir está <a href="material/libro-de-diagnostico/libro-de-diagnostico.pdf" class="text-accent-700 dark:text-accent-400 hover:underline">el libro con el banco entero</a> (los dos traen las respuestas: son solo para administración).` : ""}</p>`;
                return;
            }

            // Promedio de la clase por área y promedio general.
            const promedioPorArea = PE.AREAS.map((a) => {
                // La nota, no el porcentaje (ver PlanEntrenamiento.notaDeArea):
                // en los diagnósticos viejos es lo mismo; en los nuevos, compara
                // cada área con lo esperable para la fuerza de ese alumno.
                const valores = conDiagnostico.map((d) => d.resumen.porArea.find((x) => x.id === a.id).nota);
                return { id: a.id, nombre: a.nombre, emoji: a.emoji, promedio: Math.round(valores.reduce((s, v) => s + v, 0) / valores.length) };
            }).sort((x, y) => x.promedio - y.promedio);
            // Fuerza media y no porcentaje medio: los porcentajes de la prueba
            // vieja y de la nueva (con la mitad difícil) no se pueden promediar.
            const fuerzaMedia = Math.round(conDiagnostico.reduce((s, d) => s + d.resumen.elo.combinado, 0) / conDiagnostico.length);
            /* La etiqueta del grupo sale del nivel de cada alumno, no del
               porcentaje promedio: desde que el nivel se mide por escalones, un
               promedio de porcentajes ya no se traduce a un nivel. */
            const nivelPromedio = PE.NIVELES[Math.round(conDiagnostico.reduce((s, d) => {
                const i = PE.NIVELES.findIndex((n) => n.clave === d.resumen.nivel.clave);
                return s + (i < 0 ? 0 : i);
            }, 0) / conDiagnostico.length)];
            const masFloja = promedioPorArea[0];

            const tile = (valor, etiqueta, detalle) => `<div class="bg-brand-50 dark:bg-brand-800 rounded-xl p-4">
                <p class="font-serif text-2xl font-bold text-brand-800 dark:text-white">${valor}</p>
                <p class="text-xs text-brand-500 dark:text-brand-300 mt-0.5">${etiqueta}</p>
                ${detalle ? `<p class="text-[11px] text-brand-450 dark:text-brand-350 mt-1">${detalle}</p>` : ""}
            </div>`;

            contenedor.innerHTML = `
                <div class="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-6">
                    ${tile(`${conDiagnostico.length}/${total}`, "alumnos con diagnóstico hecho", pendientes.length ? `${pendientes.length} pendiente${pendientes.length === 1 ? "" : "s"}` : "todos al día")}
                    ${tile(`≈${fuerzaMedia}`, "fuerza media del grupo", `nivel medio: ${nivelPromedio.etiqueta}`)}
                    ${tile(`${masFloja.emoji} ${masFloja.promedio}`, "área más floja del grupo", masFloja.nombre)}
                </div>

                ${bloqueCompartirPlanes(conDiagnostico)}

                <h3 class="font-serif font-bold text-brand-800 dark:text-white mb-1">Nivel por alumno</h3>
                <p class="text-xs text-brand-450 dark:text-brand-350 mb-3">Fuerza estimada por el diagnóstico (en los nuevos, junto con su Elo), de mayor a menor; la barra va de 400 a 2400. Toca un nombre para abrir su informe y su plan.</p>
                <!-- Los tres primeros y el resto detrás del botón, como el índice de
                     la clase: con cuarenta diagnósticos esto era una pared de barras
                     y lo que se viene a ver de un vistazo son los de arriba. Se
                     pintan todos y se esconden con la clase: no son enfocables
                     mientras están escondidos, así que no dejan ninguna parada de
                     tabulador fantasma, y "ver más" no tiene que repintar nada
                     —repintar cerraría "El perfil de cada alumno" si estuviera
                     abierto—. -->
                <div class="space-y-2.5">
                    ${conDiagnostico.map((d, i) => `
                        <div data-nivel-fila${i < NIVELES_A_LA_VISTA ? "" : ' class="hidden"'}>
                            <div class="flex items-baseline justify-between gap-3 text-sm mb-1">
                                <button type="button" data-alumno="${d.id}" class="font-medium text-brand-700 dark:text-brand-200 hover:text-accent-600 dark:hover:text-accent-400 transition-colors text-left">${escVis(d.nombre)}</button>
                                <span class="text-brand-500 dark:text-brand-300 whitespace-nowrap">≈${d.resumen.elo.combinado} · ${d.resumen.nivel.etiqueta}${d.elo ? ` · Elo ${d.elo}` : ""}</span>
                            </div>
                            ${barraHTML(Math.max(0, Math.min(100, Math.round((d.resumen.elo.combinado - 400) / 20))), `${d.nombre}: fuerza estimada ≈${d.resumen.elo.combinado}`, "bg-brand-500 dark:bg-brand-400")}
                        </div>`).join("")}
                </div>
                ${conDiagnostico.length > NIVELES_A_LA_VISTA ? `<button type="button" id="niveles-mas" class="mt-3 border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-300 font-semibold px-4 py-2 rounded-lg text-sm hover:border-accent-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">Ver más alumnos (faltan ${conDiagnostico.length - NIVELES_A_LA_VISTA})</button>` : ""}

                <!-- Las nueve áreas van SIEMPRE completas y sin plegar: es lo que
                     contesta "¿qué doy la clase que viene?", y son nueve renglones,
                     no una lista que crezca con la clase. -->
                <h3 class="font-serif font-bold text-brand-800 dark:text-white mt-7 mb-1">Dónde se debe mejorar</h3>
                <p class="text-xs text-brand-450 dark:text-brand-350 mb-3">Promedio del grupo en cada área, de la más floja a la más firme: por arriba se elige qué trabajar en clase. En los diagnósticos de 60 preguntas cada área se compara con lo esperable para la fuerza de cada alumno (70 es rendir lo esperable), porque la mitad de la prueba es difícil y el porcentaje solo ya no dice si hay un hueco.</p>
                <div class="space-y-2.5">
                    ${promedioPorArea.map((a) => `
                        <div>
                            <div class="flex items-baseline justify-between gap-3 text-sm mb-1">
                                <span class="font-medium text-brand-700 dark:text-brand-200">${a.emoji} ${a.nombre}</span>
                                <span class="text-brand-500 dark:text-brand-300 whitespace-nowrap">${a.promedio} · ${bandaDe(a.promedio).etiqueta}</span>
                            </div>
                            ${barraHTML(a.promedio, `${a.nombre}: promedio ${a.promedio}`)}
                        </div>`).join("")}
                </div>
                ${leyendaBandasHTML()}

                <details class="group mt-7">
                <summary class="cursor-pointer list-none flex items-center justify-between gap-4">
                    <h3 class="font-serif font-bold text-brand-800 dark:text-white inline">El perfil de cada alumno</h3>
                    <span class="text-accent-700 dark:text-accent-400 group-open:rotate-45 transition-transform text-xl leading-none shrink-0" aria-hidden="true">+</span>
                </summary>
                <p class="text-xs text-brand-450 dark:text-brand-350 mt-2 mb-3">Las nueve áreas de cada diagnóstico, en el mismo orden en todos: se ve de un vistazo quién tiene un perfil parejo y quién un hueco puntual.</p>
                <div class="grid sm:grid-cols-2 gap-4">
                    ${conDiagnostico.map((d) => `
                        <div class="border border-brand-100 dark:border-brand-800 rounded-xl p-3">
                            <div class="flex items-baseline justify-between gap-2 mb-2">
                                <button type="button" data-alumno="${d.id}" class="text-sm font-medium text-brand-700 dark:text-brand-200 hover:text-accent-600 dark:hover:text-accent-400 transition-colors text-left">${escVis(d.nombre)}</button>
                                <span class="text-xs text-brand-450 dark:text-brand-350 whitespace-nowrap">${d.resumen.nivel.etiqueta} · ${fmtFecha(d.fecha)}</span>
                            </div>
                            <div class="flex items-end gap-[2px] h-16" role="img" aria-label="Perfil por área de ${escVis(d.nombre)}: ${d.resumen.porArea.map((a) => `${a.nombre} ${a.porcentaje}%`).join(", ")}">
                                ${d.resumen.porArea.map((a) => `<div class="flex-1 ${bandaDe(a.nota).clase} rounded-t" style="height:${Math.max(a.nota, 3)}%" title="${a.emoji} ${a.nombre}: ${a.porcentaje}% (${bandaDe(a.nota).etiqueta})"></div>`).join("")}
                            </div>
                            <div class="flex gap-[2px] mt-1">
                                ${d.resumen.porArea.map((a) => `<span class="flex-1 text-center text-[10px] text-brand-450 dark:text-brand-350" title="${a.nombre}">${a.emoji}</span>`).join("")}
                            </div>
                            <p class="text-[11px] text-brand-450 dark:text-brand-350 mt-2">Más floja: ${d.resumen.porArea.slice().sort((x, y) => x.nota - y.nota)[0].nombre.toLowerCase()}.</p>
                        </div>`).join("")}
                </div>
                </details>

                ${conDiagnostico.length >= 2 ? `<details class="group mt-7" id="comparar-alumnos">
                <summary class="cursor-pointer list-none flex items-center justify-between gap-4">
                    <h3 class="font-serif font-bold text-brand-800 dark:text-white inline">Comparar alumnos</h3>
                    <span class="text-accent-700 dark:text-accent-400 group-open:rotate-45 transition-transform text-xl leading-none shrink-0" aria-hidden="true">+</span>
                </summary>
                <p class="text-xs text-brand-450 dark:text-brand-350 mt-2 mb-3">Dos o tres alumnos lado a lado, área por área: para armar grupos de nivel o parejas de práctica.</p>
                <div id="comparar-alumnos-cuerpo"></div>
                </details>` : ""}

                ${pendientes.length ? (() => {
                    /* El nombre lo escribe el alumno (ver «El nombre de un alumno
                       es texto ajeno»): acá se pintaba CRUDO. Es el único sitio de
                       esta función que se había quedado sin `escVis`, y no saltaba
                       en ninguna prueba porque el nombre atacante se le ponía a una
                       alumna CON diagnóstico, o sea que nunca caía en esta lista. */
                    const texto = (p) => escVis(p.nombre) + (p.aMedias ? ` <em>(empezado, va en la pregunta ${p.aMedias.pregunta})</em>` : "");
                    const restan = pendientes.length - PENDIENTES_A_LA_VISTA;
                    /* Con cuarenta sin diagnóstico esto era media pantalla de nombres
                       de corrido, y quedó siendo lo más largo del panel justo después
                       de acortar todo lo demás. Se dice cuántos son —que es el dato— y
                       los nombres se destapan a pedido. Los dos textos se pintan de una
                       y se cambia cuál se ve: son cuarenta nombres, no cuesta nada, y
                       así el botón no tiene que repintar el panel. */
                    return `<p class="text-xs text-brand-450 dark:text-brand-350 mt-6"><strong class="text-brand-500 dark:text-brand-300">Sin diagnóstico todavía (${pendientes.length}):</strong>
                        <span data-pend-corto>${pendientes.slice(0, PENDIENTES_A_LA_VISTA).map(texto).join(", ")}${restan > 0 ? ` y ${restan} más` : ""}.</span>
                        <span data-pend-todos class="hidden">${pendientes.map(texto).join(", ")}.</span>
                        ${restan > 0 ? `<button type="button" id="pendientes-mas" class="ml-1 underline text-brand-500 dark:text-brand-300 hover:text-accent-600 dark:hover:text-accent-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded">Ver los ${pendientes.length}</button>` : ""}</p>`;
                })() : ""}`;

            /* "Ver más" destapa los siguientes tres y dice cuántos quedan; cuando
               ya no queda ninguno el botón se va, y con él el foco, así que pasa
               al último nombre destapado en vez de perderse al principio. */
            const masNiveles = contenedor.querySelector("#niveles-mas");
            if (masNiveles) {
                masNiveles.addEventListener("click", () => {
                    const escondidas = [...contenedor.querySelectorAll("[data-nivel-fila].hidden")];
                    escondidas.slice(0, NIVELES_A_LA_VISTA).forEach((d) => d.classList.remove("hidden"));
                    const quedan = escondidas.length - Math.min(NIVELES_A_LA_VISTA, escondidas.length);
                    if (!quedan) {
                        const ultimo = [...contenedor.querySelectorAll("[data-nivel-fila] [data-alumno]")].pop();
                        masNiveles.remove();
                        if (ultimo) ultimo.focus();
                    } else {
                        masNiveles.textContent = `Ver más alumnos (faltan ${quedan})`;
                    }
                });
            }

            /* Los nombres de quienes no lo hicieron se destapan y se vuelven a
               guardar con el mismo botón: si desapareciera al abrirlo, el foco se
               perdería al principio de la página — acá no hay ningún nombre
               enfocable al que pasarlo, al revés que en «Nivel por alumno». */
            const masPend = contenedor.querySelector("#pendientes-mas");
            if (masPend) {
                const corto = contenedor.querySelector("[data-pend-corto]");
                const todos = contenedor.querySelector("[data-pend-todos]");
                let abierto = false;
                masPend.addEventListener("click", () => {
                    abierto = !abierto;
                    corto.classList.toggle("hidden", abierto);
                    todos.classList.toggle("hidden", !abierto);
                    masPend.textContent = abierto ? "Ver solo los primeros" : `Ver los ${pendientes.length}`;
                });
            }

            if (window.CompararAlumnos) CompararAlumnos.montar(contenedor.querySelector("#comparar-alumnos-cuerpo"), conDiagnostico, { escapar: escVis });

            // Los nombres llevan al informe completo de ese alumno.
            contenedor.querySelectorAll("[data-alumno]").forEach((btn) => {
                btn.addEventListener("click", () => {
                    document.getElementById("student-filter").value = btn.dataset.alumno;
                    applyTeacherFilters();
                });
            });
            conectarCompartirPlanes(contenedor);
        }

        let alumnoDeLaPersona = null;
        async function init() {
            const { data } = await sb.auth.getSession();
            session = data.session;
            if (!session) { window.location.href = "login.html"; return; }
            const { data: profileData, error: profileError } = await sb.from("profiles").select("*").eq("id", session.user.id).single();
            if (profileError || !profileData) { document.getElementById("loading").textContent = "No se pudo cargar tu perfil."; return; }
            // En un modo de vista de administración ("como estudiante",
            // "como supervisor"…) se pinta la página de ese rol: ver js/modo-vista.js.
            profile = window.ModoVista ? ModoVista.perfilVisto(profileData) : profileData;
            /* Mirando el panel de un estudiante («Panel de:»): su informe es el
               que ve quien administra al elegirlo en la lista, con sus datos y
               no con los de quien mira. Se abre ese, ya elegido. */
            if (profile._persona && ModoVista.tipoDe(profile._persona) === "alumno") {
                alumnoDeLaPersona = profile._persona.id;
                profile = profileData;
            }
            isTeacher = profile.role === "profesor" || profile.is_admin === true;
            // Quien administra ve a todo el mundo; un profesor, solo a los alumnos
            // que tiene asignados. No es un filtro de esta página: la base de datos
            // no le devuelve el resto (RLS sobre profiles y sobre cada tabla de
            // actividad). Se dice en pantalla para que no parezca que faltan datos.
            document.getElementById("subtitle").textContent = isTeacher
                ? (profile._persona
                    ? "Los alumnos de " + (profile.full_name || "esta persona") + " que tienes a tu cargo: lo que ve en su informe."
                    : profile.is_admin
                    ? "Panorama general de toda la plataforma: asistencia, participación y precisión, de todos los alumnos."
                    : profile.es_supervisor
                    ? "Tus estudiantes a cargo: qué están haciendo, cuánto tiempo le dedican y cómo les va, tema por tema."
                    : "Panorama general de tu clase: asistencia, participación y precisión de los alumnos que tienes asignados.")
                : "Tu actividad y progreso en las asignaciones de clase.";
            // Si alguna consulta falla se dice; antes el error se tragaba y la página
            // pintaba ceros, que es justo lo que no se quiere de un informe.
            try {
                await cargarInforme();
            } catch (e) {
                document.getElementById("loading").textContent =
                    "No se pudo cargar el informe: " + (e && e.message ? e.message : e) +
                    ". Vuelve a intentarlo en un momento.";
                return;
            }
            document.getElementById("loading").classList.add("hidden");
            document.getElementById("app").classList.remove("hidden");
        }

        async function cargarInforme() {
            if (isTeacher) {
                await fetchTeacherData();
                if (!profile.is_admin && !(teacherData.students || []).length) {
                    const aviso = document.createElement("p");
                    aviso.className = "max-w-3xl mb-6 rounded-xl bg-accent-50 dark:bg-brand-800 border-l-4 border-accent-500 px-4 py-3 text-sm text-brand-700 dark:text-brand-200";
                    aviso.textContent = profile._persona
                        ? "No tiene alumnos a tu cargo, así que no hay nada que mostrar."
                        : profile.es_supervisor
                        ? "Todavía no tienes estudiantes a tu cargo, así que no hay nada que mostrar. Quien administra te los asigna desde el panel de Administración › Supervisores."
                        : "Todavía no tienes alumnos asignados, así que no hay nada que mostrar. Pídele a la persona administradora que te asigne alumnos desde el panel de Administración, o invita a los tuyos desde la Academia.";
                    const cont = document.getElementById("teacher-filters");
                    if (cont && cont.parentNode) cont.parentNode.insertBefore(aviso, cont);
                }
                quitarLoDeFueraSiNoEsAdmin();
                populateStudentFilter();
                populateGroupFilter();
                pintarPreguntasRapidas();
                document.getElementById("teacher-filters").classList.remove("hidden");
                // Permite enlazar directo a un tema, p. ej. informes.html?tema=diagnostico
                // desde el panel de administración.
                const temaPedido = new URLSearchParams(location.search).get("tema");
                const selectorTema = document.getElementById("topic-filter");
                if (temaPedido && [...selectorTema.options].some((o) => o.value === temaPedido)) {
                    selectorTema.value = temaPedido;
                }
                // Y a un alumno, informes.html?alumno=<id>: así lo abre el buscador
                // del panel. Solo si está en la lista de quien mira —la que ya
                // armó la base—; si no está, se queda el resumen de siempre.
                const alumnoPedido = new URLSearchParams(location.search).get("alumno") || alumnoDeLaPersona;
                const selectorAlumno = document.getElementById("student-filter");
                if (alumnoPedido && [...selectorAlumno.options].some((o) => o.value === alumnoPedido)) {
                    selectorAlumno.value = alumnoPedido;
                }
                await applyTeacherFilters();
            } else {
                await loadStudentReport();
            }
        }
        init();
    
/*! rev bfb5bbb0d2d82f9f */
