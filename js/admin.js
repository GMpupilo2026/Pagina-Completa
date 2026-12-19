/* El código de admin.html.

   Vivía escrito dentro de la página, en un <script> de 96 KB. Se mudó acá
   tal cual, sin tocar una línea (herramientas/mudar-script.py): así el
   navegador lo guarda en caché aparte, y es un paso hacia sacar
   'unsafe-inline' de la CSP. Es un script clásico cargado en el mismo lugar
   donde estaba el bloque: corre en el mismo orden y sus let/const de arriba
   siguen siendo globales. Ver «El código de las páginas sale del HTML» en
   docs/decisiones/sitio-e-infraestructura.md. */

        let session = null;
        let currentUserId = null;
        const FUNCTION_URL = `${window.SUPABASE_URL}/functions/v1/admin-manage-users`;
        // El correo de un alumno no se corrige como el nombre o el grupo, con
        // un update de callAdmin: cambia con qué entra a la cuenta (auth.users,
        // no solo profiles), así que pasa por la misma Edge Function que ya usa
        // la ficha «✉️ Contacto» de cobros.html — es la única que sabe hacerlo
        // sin que el trigger de identidad lo revierta y sin dejar dos cuentas
        // con el mismo correo. Escribirlo de nuevo acá sería una segunda
        // versión que se puede ir separando de la primera corrección.
        const FUNCION_CORREOS = `${window.SUPABASE_URL}/functions/v1/correos-alumno`;

        /* Las páginas de quien administra (informes, cobros, formularios…)
           salen de js/paginas-admin.js, la misma lista que pinta el panel de
           la Academia (ADMIN_GROUPS de js/clases.js): cada una va en la
           pestaña de su tema. Antes este panel no llevaba a ninguna, y quien
           administraba iba y volvía del panel de la Academia para todo. */

        /* ================= Las seis pestañas =================
         *
         * Arriba van seis pestañas por tema y, debajo, las secciones de la
         * pestaña abierta cuando tiene más de una. Cada sección sigue siendo
         * un <section data-seccion> con sus mismos ids, y la dirección lleva
         * su nombre (admin.html#equipos) para que atrás/adelante y un enlace
         * guardado lleven a la misma. «Crear cuenta» es de Personas, pero su
         * puerta es el botón de arriba, a la vista en todas las pestañas.
         * Ver «El panel de Administración en seis secciones» en
         * docs/decisiones/paneles.md.
         */
        const GRUPOS_ADMIN = [
            { id: "inicio", nombre: "Inicio", secciones: ["inicio"] },
            { id: "personas", nombre: "Personas", secciones: ["cuentas", "crear"] },
            { id: "organizacion", nombre: "Organización", secciones: ["profesores", "supervisores", "equipos", "preparacion"] },
            { id: "contenido", nombre: "Contenido", secciones: ["materiales", "asesores", "archivos", "proyectos", "torneos", "novedades"] },
            { id: "cobros", nombre: "Cobros y accesos", secciones: ["cobros"] },
            { id: "informes", nombre: "Informes", secciones: ["informes", "auditoria"] },
        ];
        const SECCIONES = ["inicio", "cuentas", "crear", "profesores", "supervisores", "equipos", "novedades", "torneos", "proyectos", "materiales", "asesores", "archivos", "preparacion", "auditoria", "cobros", "informes"];

        function grupoDeSeccion(nombre) {
            return GRUPOS_ADMIN.find((g) => g.secciones.includes(nombre)) || GRUPOS_ADMIN[0];
        }

        function seccionDelEnlace() {
            const h = location.hash.replace("#", "");
            return SECCIONES.includes(h) ? h : null;
        }

        let seccionActual = null;
        // La última sección abierta de cada pestaña: volver a «Contenido»
        // vuelve a Archivos si ahí se estaba, no a la primera.
        const ultimaDeGrupo = new Map();

        // Una tarjeta por página: js/tarjeta-pagina.js (también la usa supervisor.html).
        const tarjetaPagina = (t) => TarjetaPagina(t);

        function pintarPaginas() {
            if (!window.PaginasAdmin) return;
            document.querySelectorAll("[data-paginas]").forEach((ul) => {
                ul.replaceChildren(...PaginasAdmin.deZona(ul.dataset.paginas).map(tarjetaPagina));
            });
        }

        // Debajo de Personas, Organización y Contenido: las otras páginas de
        // ese tema. Cobros e Informes las tienen como sección propia.
        function pintarPaginasDeZona(grupo) {
            const caja = document.getElementById("paginas-zona");
            const paginas = window.PaginasAdmin && !["inicio", "cobros", "informes"].includes(grupo.id)
                ? PaginasAdmin.deZona(grupo.id) : [];
            caja.hidden = !paginas.length;
            document.getElementById("paginas-zona-titulo").textContent = "Otras páginas de " + grupo.nombre;
            document.getElementById("paginas-zona-lista").replaceChildren(...paginas.map(tarjetaPagina));
        }

        function irA(nombre, opciones) {
            if (!SECCIONES.includes(nombre)) return;
            seccionActual = nombre;
            const grupo = grupoDeSeccion(nombre);
            ultimaDeGrupo.set(grupo.id, nombre);
            document.querySelectorAll("[data-seccion]").forEach((sec) => {
                sec.hidden = sec.dataset.seccion !== nombre;
            });
            document.querySelectorAll(".admin-grupo").forEach((a) => {
                const activa = a.dataset.grupo === grupo.id;
                if (activa) a.setAttribute("aria-current", "true");
                else a.removeAttribute("aria-current");
                a.classList.toggle("border-accent-400", activa);
                a.classList.toggle("text-white", activa);
                a.classList.toggle("border-transparent", !activa);
                a.classList.toggle("text-brand-200", !activa);
            });
            document.querySelectorAll("[data-subnav]").forEach((ul) => {
                ul.hidden = ul.dataset.subnav !== grupo.id;
            });
            document.querySelectorAll(".admin-nav").forEach((a) => {
                const activa = a.dataset.ir === nombre;
                if (activa) a.setAttribute("aria-current", "page");
                else a.removeAttribute("aria-current");
                if (!a.classList.contains("subnav-pestana")) return;
                a.classList.toggle("bg-brand-800", activa);
                a.classList.toggle("text-white", activa);
                a.classList.toggle("border-brand-800", activa);
                a.classList.toggle("bg-white", !activa);
                a.classList.toggle("text-brand-700", !activa);
            });
            pintarPaginasDeZona(grupo);
            // El registro de cambios se pide al abrirlo, no al entrar al panel.
            if (nombre === "auditoria" && window.AdminAuditoria) AdminAuditoria.abrir();
            // Con quién se comparte cada material: también se pide al abrirlo.
            if (nombre === "materiales" && window.AdminMateriales) AdminMateriales.abrir();
            // El curso de los asesores, sesión por sesión (js/admin-asesores.js): al abrirla.
            if (nombre === "asesores" && window.AdminAsesores) AdminAsesores.abrir();
            // La lista de todos los archivos para bajar (data/archivos.json), igual: al abrirla.
            if (nombre === "archivos" && window.AdminArchivos) AdminArchivos.abrir();
            if (!(opciones && opciones.sinHistoria) && location.hash !== "#" + nombre) {
                history.pushState(null, "", "#" + nombre);
            }
        }

        document.querySelectorAll("[data-ir]").forEach((a) => a.addEventListener("click", (e) => {
            e.preventDefault();
            // Una pestaña de arriba vuelve a la última sección que se abrió en ella.
            const destino = a.dataset.grupo ? (ultimaDeGrupo.get(a.dataset.grupo) || a.dataset.ir) : a.dataset.ir;
            irA(destino);
            window.scrollTo({ top: 0 });
        }));
        window.addEventListener("popstate", () => irA(seccionDelEnlace() || "inicio", { sinHistoria: true }));
        pintarPaginas();

        // «Buenos días / buenas tardes / buenas noches», en hora de Costa Rica.
        function pintarSaludo(nombre) {
            const ahora = new Date();
            const hora = Number(new Intl.DateTimeFormat("es-CR", { hour: "numeric", hourCycle: "h23", timeZone: "America/Costa_Rica" }).format(ahora));
            const saludo = hora < 12 ? "Buenos días" : hora < 19 ? "Buenas tardes" : "Buenas noches";
            const primero = String(nombre || "").trim().split(/\s+/)[0];
            document.getElementById("admin-saludo").textContent = primero ? saludo + ", " + primero : saludo;
            const fecha = new Intl.DateTimeFormat("es-CR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/Costa_Rica" }).format(ahora);
            document.getElementById("admin-fecha").textContent = fecha.charAt(0).toUpperCase() + fecha.slice(1);
        }

        /* «Inicio» es solo «Lo urgente». Antes llevaba también los números de
           la plataforma, «Lo de todos los días» y un recuadro de supervisión:
           todo eso estaba repetido en el menú, en Cuentas o en el panel de la
           Academia. */
        function pintarInicio() {
            pintarUrgentes();
            document.getElementById("admin-cuantas").textContent = allUsers.length
                ? allUsers.length.toLocaleString("es-CR") + (allUsers.length === 1 ? " cuenta" : " cuentas")
                : "";
        }

        /* ================= Lo urgente =================
         *
         * El panel mostraba al entrar cuántas cuentas hay, y lo que esperaba a
         * alguien —una solicitud sin responder, una justificación por revisar,
         * un profesor que ningún supervisor ve— había que ir a buscarlo página
         * por página. Ahora «Inicio» es la lista de pendientes, primero lo
         * urgente y después lo que conviene vigilar, y cada uno lleva a donde
         * se resuelve. Ver «Lo urgente primero» en docs/decisiones/paneles.md.
         *
         * Lo que se cuenta en la base (solicitudes, justificaciones, cobros…)
         * está en js/pendientes.js. Lo único que se cuenta acá es lo
         * que sale de las cuentas que la página ya trae enteras (alumnos sin
         * profesor, coordinadores vacíos) y quién tiene a cargo a quién, que
         * se pinta en Supervisores y en Profesores, donde se arregla.
         *
         * Un conteo que falla NO se pinta como cero: se dice que no se pudo
         * revisar. Un «al día» falso es peor que no decir nada.
         */
        let cobertura = null;          // { supervisoresDe: Map(profesor -> [supervisor…]), inactivos: Set } | null
        let conteosRemotos = {};       // clave -> número | null (null = no se pudo)
        let revisando = null;

        /* Quién supervisa a cada profesor lo contesta supervisores_de(), que
           junta lo asignado a mano y lo que llega por la academia: armarlo acá
           con supervisor_cuentas sería una segunda versión de la regla, y se
           dejaría afuera a los de las academias. Una llamada por profesor, en
           paralelo: son decenas, no miles. */
        async function cargarCobertura() {
            const profes = allUsers.filter((u) => u.role === "profesor" && !u.is_admin && !u.es_supervisor);
            const supervisoresDe = new Map();
            let fallo = false;
            await Promise.all(profes.map(async (p) => {
                try {
                    const { data, error } = await sb.rpc("supervisores_de", { p_persona: p.id });
                    if (error) { fallo = true; return; }
                    supervisoresDe.set(p.id, (data || []).map((x) => (typeof x === "string" ? x : x.supervisores_de)).filter(Boolean));
                } catch (_) { fallo = true; }
            }));
            /* Quién lleva 4 días sin entrenar, por id, para contarlos por
               supervisor y por coordinador. Se pide de mil en mil. */
            let inactivos = null;
            try {
                const filas = await traerTodo(() => sb.rpc("informes_inactivos", { p_dias: 4 }).order("id"));
                inactivos = new Set(filas.map((f) => f.id));
            } catch (_) { inactivos = null; }
            cobertura = fallo ? null : { supervisoresDe, inactivos };
        }

        // Los profesores a los que nadie ve: sin supervisor y fuera de toda coordinación.
        function profesoresSinNadie() {
            if (!cobertura) return null;
            const coordinados = new Set();
            coordinadosPor.forEach((lista, coord) => {
                const c = allUsers.find((u) => u.id === coord);
                if (c && c.es_coordinador) lista.forEach((id) => coordinados.add(id));
            });
            // Quien supervisa no cuenta: no hay supervisor de supervisores.
            // Un coordinador sí: también lo revisa un supervisor.
            return allUsers.filter((u) => u.role === "profesor" && !u.is_admin && !u.es_supervisor
                && !(cobertura.supervisoresDe.get(u.id) || []).length && !coordinados.has(u.id))
                .sort((a, b) => teacherLabel(a).localeCompare(teacherLabel(b), "es"));
        }

        function alumnosDeProfesores(ids) {
            const set = new Set(ids);
            const alumnos = new Set();
            profesoresPorAlumno.forEach((profes, alumno) => { if (profes.some((t) => set.has(t))) alumnos.add(alumno); });
            return alumnos;
        }

        function cuantosInactivos(alumnos) {
            if (!cobertura || !cobertura.inactivos) return null;
            let n = 0;
            alumnos.forEach((id) => { if (cobertura.inactivos.has(id)) n += 1; });
            return n;
        }

        // Lo que tiene a cargo cada supervisor y cada coordinador.
        function filasDeMando() {
            const supervisores = allUsers.filter((u) => u.es_supervisor)
                .sort((a, b) => teacherLabel(a).localeCompare(teacherLabel(b), "es"))
                .map((s) => {
                    const profes = [];
                    if (cobertura) cobertura.supervisoresDe.forEach((sups, prof) => { if (sups.includes(s.id)) profes.push(prof); });
                    const alumnos = alumnosDeProfesores(profes);
                    const porId = new Map(allUsers.map((u) => [u.id, u]));
                    (cuentasPorSupervisor.get(s.id) || []).forEach((id) => { if (porId.get(id)?.role === "alumno") alumnos.add(id); });
                    const directas = (cuentasPorSupervisor.get(s.id) || []).length;
                    return { persona: s, profes: cobertura ? profes.length : null, alumnos: alumnos.size, inactivos: cuantosInactivos(alumnos), vacio: cobertura ? !profes.length && !directas : false };
                });
            const coordinadores = allUsers.filter((u) => u.es_coordinador)
                .sort((a, b) => teacherLabel(a).localeCompare(teacherLabel(b), "es"))
                .map((c) => {
                    const profes = coordinadosPor.get(c.id) || [];
                    const alumnos = alumnosDeProfesores(profes.concat([c.id]));
                    return { persona: c, profes: profes.length, alumnos: alumnos.size, inactivos: cuantosInactivos(alumnos), vacio: !profes.length };
                });
            return { supervisores, coordinadores };
        }

        /* Los pendientes, en el orden en que se muestran. `n` es el número (o
           null si no se pudo contar); `ir` cambia de sección y `href` abre otra
           página. */
        function pendientes() {
            const sueltos = allUsers.filter((u) => u.role === "alumno" && !profesoresDe(u.id).length).length;
            const sinNadie = profesoresSinNadie();
            const { supervisores, coordinadores } = filasDeMando();
            const supVacios = cobertura ? supervisores.filter((f) => f.vacio).length : null;
            const coordVacios = coordinadores.filter((f) => f.vacio).length;
            const pl = (n, uno, varios) => (n === 1 ? uno : varios);
            /* Los que se cuentan en la base: el texto es el de
               js/pendientes.js. Lo que lleva a otra sección de ESTA
               página (admin.html#…) cambia de sección en vez de recargarla. */
            const deLaBase = (clave) => {
                const d = Pendientes.EN_LA_BASE.find((x) => x.clave === clave);
                const propia = d.href.startsWith("admin.html#") ? d.href.split("#")[1] : null;
                return Object.assign({}, d, { n: conteosRemotos[clave], href: propia ? null : d.href, ir: propia });
            };
            return [
                deLaBase("solicitudes"),
                deLaBase("justificaciones"),
                { clave: "sin-profesor", nivel: "urgente", emoji: "🎒", n: sueltos,
                  titulo: (n) => pl(n, "alumno sin profesor asignado", "alumnos sin profesor asignado"),
                  porque: "No aparecen en los informes de nadie, así que ningún supervisor ni coordinador los ve.",
                  accion: "Asignarles profesor", filtro: "sin-profesor", alDia: "Todos los alumnos tienen profesor" },
                { clave: "profes-sin-nadie", nivel: "urgente", emoji: "🧭", n: sinNadie ? sinNadie.length : null,
                  titulo: (n) => pl(n, "profesor que nadie supervisa ni coordina", "profesores que nadie supervisa ni coordina"),
                  porque: "Nadie revisa sus clases ni sus informes.",
                  accion: "Ver quiénes son", ir: "profesores", alDia: "Todos los profesores están a cargo de alguien" },
                // Urgente: va con los urgentes, antes de lo que es para vigilar.
                deLaBase("pagosPorConfirmar"),
                deLaBase("recibosSinEntregar"),
                { clave: "sup-vacios", nivel: "vigilar", emoji: "🧭", n: supVacios,
                  titulo: (n) => pl(n, "supervisor sin nadie a cargo", "supervisores sin nadie a cargo"),
                  porque: "Tienen la marca pero ninguna cuenta asignada: su panel sale vacío.",
                  accion: "Asignarles cuentas", ir: "supervisores", alDia: "Cada supervisor tiene gente a cargo" },
                { clave: "coord-vacios", nivel: "vigilar", emoji: "🎓", n: coordVacios,
                  titulo: (n) => pl(n, "coordinador sin profesores asignados", "coordinadores sin profesores asignados"),
                  porque: "Solo ven a sus propios alumnos, y no tienen forma de saber por qué.",
                  accion: "Asignarles profesores", ir: "profesores", alDia: "Cada coordinador tiene profesores" },
                deLaBase("seVan"),
                deLaBase("morosos"),
                deLaBase("inactivos"),
            ];
        }

        function irAlPendiente(p) {
            if (p.filtro) {
                irA("cuentas");
                grupoAbierto = null;
                document.getElementById("user-search").value = "";
                document.getElementById("role-filter").value = p.filtro;
                refiltrarCuentas();
            } else {
                irA(p.ir);
            }
            window.scrollTo({ top: 0 });
        }

        function pintarUrgentes() {
            const lista = document.getElementById("urgentes");
            const alDia = document.getElementById("urgentes-al-dia");
            lista.innerHTML = "";
            alDia.innerHTML = "";
            const todos = pendientes();
            const conAlgo = todos.filter((p) => p.n > 0 || p.n === null);
            const urgentes = todos.filter((p) => p.nivel === "urgente" && p.n > 0);
            conAlgo.forEach((p) => {
                const li = document.createElement("li");
                const urgente = p.nivel === "urgente" && p.n !== null;
                li.dataset.pendiente = p.clave;
                li.className = "flex flex-wrap items-center gap-4 rounded-2xl p-4 shadow-sm "
                    + (urgente ? "bg-accent-50 dark:bg-brand-800 border-l-4 border-accent-500"
                               : "bg-white dark:bg-brand-900 border border-brand-100 dark:border-brand-800");
                const icono = document.createElement("span");
                icono.className = "text-2xl shrink-0";
                icono.setAttribute("aria-hidden", "true");
                icono.textContent = p.emoji;
                const texto = document.createElement("div");
                // Con 14rem de base, en el celular el botón baja a su propia línea
                // en vez de dejar el texto en una columna de tres palabras.
                texto.className = "min-w-0 flex-1 basis-56";
                // El nivel va escrito, no solo en el color.
                const nivel = document.createElement("p");
                nivel.className = "text-xs font-bold uppercase tracking-wide " + (urgente ? "text-accent-700 dark:text-accent-400" : "text-brand-500 dark:text-brand-300");
                nivel.textContent = p.n === null ? "No se pudo revisar" : urgente ? "Urgente" : "A vigilar";
                const titulo = document.createElement("p");
                titulo.className = "font-semibold text-brand-800 dark:text-white";
                if (p.n === null) {
                    titulo.textContent = p.alDia + ": no se pudo contar. Ábrelo para revisarlo.";
                } else {
                    const num = document.createElement("span");
                    num.className = "text-xl font-bold";
                    num.textContent = p.n.toLocaleString("es-CR");
                    titulo.append(num, document.createTextNode(" " + p.titulo(p.n)));
                }
                const porque = document.createElement("p");
                porque.className = "text-xs text-brand-600 dark:text-brand-200 mt-0.5";
                porque.textContent = p.porque;
                texto.append(nivel, titulo, porque);
                const accion = document.createElement("a");
                accion.href = p.href || "#" + (p.ir || "cuentas");
                accion.className = "shrink-0 font-semibold px-4 py-2 rounded-lg text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 "
                    + (urgente ? "bg-accent-500 hover:bg-accent-600 text-brand-900" : "bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-800 dark:text-white");
                accion.textContent = p.accion;
                if (!p.href) accion.addEventListener("click", (e) => { e.preventDefault(); irAlPendiente(p); });
                li.append(icono, texto, accion);
                lista.appendChild(li);
            });
            todos.filter((p) => p.n === 0).forEach((p) => {
                const li = document.createElement("li");
                li.className = "text-xs rounded-full bg-white dark:bg-brand-900 border border-brand-100 dark:border-brand-800 px-3 py-1 text-brand-600 dark:text-brand-200";
                li.textContent = "✓ " + p.alDia;
                alDia.appendChild(li);
            });
            document.getElementById("urgentes-al-dia-caja").hidden = !alDia.children.length;

            const resumen = document.getElementById("urgentes-resumen");
            const vigilar = conAlgo.length - urgentes.length;
            if (revisando) {
                resumen.textContent = "Revisando los pendientes…";
            } else if (!conAlgo.length) {
                resumen.textContent = "Todo al día: no hay nada esperando.";
            } else {
                const partes = [];
                if (urgentes.length) partes.push(urgentes.length + (urgentes.length === 1 ? " cosa urgente" : " cosas urgentes"));
                if (vigilar) partes.push(vigilar + (vigilar === 1 ? " para vigilar" : " para vigilar"));
                // «6:41 a. m.» ya termina en punto: no se le pone otro.
                const hora = new Intl.DateTimeFormat("es-CR", { hour: "numeric", minute: "2-digit", timeZone: "America/Costa_Rica" }).format(new Date()).replace(/\.$/, "");
                resumen.textContent = partes.join(" y ") + ". Revisado a las " + hora + ".";
            }
            // En el menú: cuántas cosas urgentes hay, a la vista desde cualquier sección.
            const enMenu = document.getElementById("nav-urgentes");
            enMenu.classList.toggle("hidden", !urgentes.length);
            enMenu.textContent = urgentes.length ? String(urgentes.length) : "";
            enMenu.title = urgentes.length ? urgentes.length + (urgentes.length === 1 ? " cosa urgente" : " cosas urgentes") : "";
        }

        function botonIr(texto, seccion) {
            const b = document.createElement("a");
            b.href = "#" + seccion;
            b.className = "text-xs font-semibold text-accent-700 dark:text-accent-400 underline underline-offset-2 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            b.textContent = texto;
            b.addEventListener("click", (e) => { e.preventDefault(); irA(seccion); window.scrollTo({ top: 0 }); });
            return b;
        }

        /* «👁 Ver su panel»: el mismo enlace que trae supervision.html. Acá va
           en los profesores y coordinadores; el panel de un supervisor o de un
           estudiante se elige en «Panel de:», arriba del panel
           (personas_para_ver_como() se los da solo a quien administra). */
        function enlaceVerPanel(p) {
            const a = document.createElement("a");
            a.href = "clases.html?ver_como=" + encodeURIComponent(p.id);
            a.className = "text-xs font-semibold text-accent-700 dark:text-accent-400 underline underline-offset-2 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            a.textContent = "👁 Ver su panel";
            a.setAttribute("aria-label", "Ver el panel de " + teacherLabel(p));
            return a;
        }

        /* Los profesores que nadie ve, arriba de la tabla de Profesores: ahí
           mismo se les pone coordinador, y el botón lleva a Supervisores. */
        function pintarSinNadie() {
            const sinNadie = profesoresSinNadie() || [];
            const caja = document.getElementById("mando-sin-nadie-caja");
            const ul = document.getElementById("mando-sin-nadie");
            ul.innerHTML = "";
            caja.hidden = !sinNadie.length;
            const porProfe = new Map();
            profesoresPorAlumno.forEach((ps) => ps.forEach((t) => porProfe.set(t, (porProfe.get(t) || 0) + 1)));
            sinNadie.forEach((p) => {
                const li = document.createElement("li");
                li.className = "flex flex-wrap items-center justify-between gap-2 py-2";
                const n = document.createElement("span");
                n.className = "text-sm text-brand-800 dark:text-white";
                const alumnos = porProfe.get(p.id) || 0;
                n.textContent = teacherLabel(p) + " · " + alumnos + (alumnos === 1 ? " alumno" : " alumnos");
                const acc = document.createElement("span");
                acc.className = "space-x-3";
                acc.append(enlaceVerPanel(p), botonIr("Darle supervisor", "supervisores"));
                li.append(n, acc);
                ul.appendChild(li);
            });
        }

        /* Pregunta todo lo que se cuenta en la base y vuelve a pintar. Lo de
           las cuentas ya cargadas se pinta antes, sin esperar. */
        async function revisarPendientes() {
            if (revisando) return revisando;
            revisando = (async () => {
                pintarUrgentes();
                const [conteos] = await Promise.all([Pendientes.contarEnLaBase(sb, ["solicitudes", "justificaciones", "pagosPorConfirmar", "recibosSinEntregar", "seVan", "morosos", "inactivos"]), cargarCobertura()]);
                conteosRemotos = conteos;
            })();
            try { await revisando; } finally { revisando = null; }
            // Lo que se sabe ahora de quién cubre a quién va en cada lugar donde
            // se arregla: la ficha de cada supervisor y la tabla de profesores.
            pintarUrgentes(); renderSupervisores(); renderProfesores(); pintarSinNadie();
        }

        document.getElementById("urgentes-actualizar").addEventListener("click", () => revisarPendientes());

        function fmtDate(iso) {
            return new Date(iso).toLocaleDateString("es-CR", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Costa_Rica" });
        }
        function escapeHtml(s) {
            return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
        }

        /* ================= Novedades de la plataforma =================
           Changelog manual, solo para administración (ver CLAUDE.md). La RLS
           de actualizaciones_plataforma ya exige is_admin para las cuatro
           operaciones, así que acá se escribe directo con sb.from(), sin
           pasar por una Edge Function — no hay nada que una service role
           tenga que validar que la propia base no valide ya. */
        let allActualizaciones = [];

        function renderActualizaciones() {
            const caja = document.getElementById("actualizaciones-lista");
            document.getElementById("actualizaciones-vacio").classList.toggle("hidden", allActualizaciones.length > 0);
            caja.innerHTML = allActualizaciones.map((a) => `
                <div class="flex items-start justify-between gap-3 rounded-lg bg-brand-50 dark:bg-brand-950 border border-brand-100 dark:border-brand-800 px-3 py-2.5">
                    <div class="min-w-0">
                        <p class="text-sm font-semibold text-brand-800 dark:text-white">${escapeHtml(a.titulo)}</p>
                        <p class="text-xs text-brand-450 dark:text-brand-350 mb-1">${fmtDate(a.created_at)}</p>
                        <p class="text-sm text-brand-600 dark:text-brand-300 whitespace-pre-line">${escapeHtml(a.descripcion)}</p>
                    </div>
                    <button type="button" data-id="${a.id}" class="actualizacion-borrar shrink-0 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded">Borrar</button>
                </div>
            `).join("");
            caja.querySelectorAll(".actualizacion-borrar").forEach((btn) => {
                btn.addEventListener("click", async () => {
                    if (!(await Avisos.confirmar("Ya no se le mostrará a nadie que no la haya visto.", { titulo: "¿Borrar esta novedad?", aceptar: "Borrar", peligro: true }))) return;
                    await sb.from("actualizaciones_plataforma").delete().eq("id", btn.dataset.id);
                    await loadActualizaciones();
                });
            });
        }

        async function loadActualizaciones() {
            const { data, error } = await sb.from("actualizaciones_plataforma")
                .select("id, titulo, descripcion, created_at")
                .order("created_at", { ascending: false });
            if (error) {
                document.getElementById("actualizaciones-lista").innerHTML = '<p class="text-xs text-red-600 dark:text-red-400">No se pudieron cargar las novedades: ' + escapeHtml(error.message || error) + '</p>';
                return;
            }
            allActualizaciones = data || [];
            renderActualizaciones();
        }

        document.getElementById("actualizacion-create-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const tituloEl = document.getElementById("actualizacion-titulo");
            const descEl = document.getElementById("actualizacion-descripcion");
            const msg = document.getElementById("actualizacion-create-msg");
            const titulo = tituloEl.value.trim();
            const descripcion = descEl.value.trim();
            if (!titulo || !descripcion) return;
            msg.textContent = "";
            const btn = document.getElementById("actualizacion-create-btn");
            btn.disabled = true;
            try {
                const { error } = await sb.from("actualizaciones_plataforma").insert({
                    titulo, descripcion, created_by: currentUserId,
                });
                if (error) throw error;
                tituloEl.value = "";
                descEl.value = "";
                await loadActualizaciones();
            } catch (err) {
                msg.textContent = err.message || String(err);
                msg.className = "text-xs mb-4 text-red-600 dark:text-red-400";
            } finally {
                btn.disabled = false;
            }
        });

        async function callAdmin(action, payload) {
            const res = await fetch(FUNCTION_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${await window.tokenDeSesion()}`,
                    "apikey": window.SUPABASE_ANON_KEY,
                },
                body: JSON.stringify({ action, ...payload }),
            });
            const result = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(window.errorDeFuncion(res, result));
            return result;
        }

        async function llamarCorreos(cuerpo) {
            const res = await fetch(FUNCION_CORREOS, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${await window.tokenDeSesion()}`,
                    "apikey": window.SUPABASE_ANON_KEY,
                },
                body: JSON.stringify(cuerpo),
            });
            const datos = await res.json().catch(() => ({}));
            if (!res.ok || datos.error) throw new Error(window.errorDeFuncion(res, datos));
            return datos;
        }

        /* Correo de un alumno: se ve como enlace y, con el lápiz, se abre un
           campo para corregirlo. Solo para alumnos —la función rechaza el
           correo de una cuenta del equipo docente, que no tiene ese camino
           definido— y ni siquiera se ofrece el lápiz para los demás roles. */
        function renderCorreoCelda(u, alCambiar) {
            const caja = document.createElement("div");

            function pintarVista() {
                caja.innerHTML = "";
                const fila = document.createElement("div");
                fila.className = "flex items-center gap-2";
                const correo = document.createElement("a");
                correo.href = "mailto:" + u.email;
                correo.className = "text-sm text-brand-600 dark:text-brand-200 hover:text-accent-500 break-all";
                correo.textContent = u.email;
                correo.title = u.email;          // por si el correo largo se recorta
                fila.appendChild(correo);
                if (u.role === "alumno") {
                    const editar = document.createElement("button");
                    editar.type = "button";
                    editar.className = "shrink-0 text-xs leading-none text-brand-450 dark:text-brand-350 hover:text-accent-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                    editar.textContent = "✏️";
                    editar.setAttribute("aria-label", "Cambiar el correo de " + (u.full_name || u.email));
                    editar.title = "Cambiar el correo con el que entra";
                    editar.addEventListener("click", pintarEdicion);
                    fila.appendChild(editar);
                }
                caja.appendChild(fila);
            }

            function pintarEdicion() {
                caja.innerHTML = "";
                const fila = document.createElement("div");
                fila.className = "flex flex-wrap items-center gap-2";
                const input = document.createElement("input");
                input.type = "text";
                input.value = u.email;
                input.placeholder = "correo@dominio.com";
                input.setAttribute("aria-label", "Nuevo correo de " + (u.full_name || u.email));
                input.className = "min-w-[11rem] px-2 py-1 rounded bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 focus:border-accent-500 outline-none text-xs";
                const guardar = document.createElement("button");
                guardar.type = "button";
                guardar.className = "text-xs font-semibold text-accent-700 dark:text-accent-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                guardar.textContent = "Guardar";
                const cancelar = document.createElement("button");
                cancelar.type = "button";
                cancelar.className = "text-xs text-brand-450 dark:text-brand-350 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                cancelar.textContent = "Cancelar";
                cancelar.addEventListener("click", pintarVista);
                const error = document.createElement("p");
                error.className = "w-full text-xs text-red-600 dark:text-red-400 mt-1";

                async function guardarCorreo() {
                    const nuevo = input.value.trim();
                    if (!nuevo || nuevo.toLowerCase() === String(u.email).toLowerCase()) { pintarVista(); return; }
                    guardar.disabled = true; cancelar.disabled = true; input.disabled = true;
                    guardar.textContent = "Guardando…";
                    error.textContent = "";
                    try {
                        const datos = await llamarCorreos({ action: "cuenta", alumno_id: u.id, email: nuevo });
                        u.email = datos.cuenta?.email ?? nuevo;
                        pintarVista();
                        if (alCambiar) alCambiar();
                    } catch (err) {
                        guardar.disabled = false; cancelar.disabled = false; input.disabled = false;
                        guardar.textContent = "Guardar";
                        error.textContent = err.message;
                    }
                }
                guardar.addEventListener("click", guardarCorreo);
                input.addEventListener("keydown", (e) => {
                    if (e.key === "Enter") { e.preventDefault(); guardarCorreo(); }
                    else if (e.key === "Escape") { e.preventDefault(); pintarVista(); }
                });

                fila.append(input, guardar, cancelar, error);
                caja.appendChild(fila);
                input.focus();
            }

            pintarVista();
            caja.pintarVista = pintarVista;   // cuando el correo cambia por otro lado (le dieron usuario)
            return caja;
        }

        // Todas las cuentas cargadas la última vez (para poder reagrupar sin
        // volver a pedirlas a la base de datos cada vez que cambia el select).
        let allUsers = [];
        // Quién tiene activada la verificación en dos pasos (personas_con_dos_pasos()).
        let conDosPasos = new Set();
        // La cuenta de cobro de cada alumno (cuentas_cobro_vista): con ella se
        // apaga o enciende por falta de pago, igual que en mensualidades.html.
        let cuentaCobroDe = new Map();
        /* La visión de cada persona (public.vision_personas): quién ve poco y
           quién no ve. La marca quien administra y la plataforma se acomoda
           sola en la cuenta de esa persona (js/vision-cuenta.js). */
        let visionPorPersona = new Map();
        /* A quién le encendió quien administra el entrenador de IA
           (public.entrenador_ia_personas): el botón «¿Por qué?» al fallar un
           ejercicio. Apagado para todos hasta que se enciende acá, en la ficha
           de cada persona. Ver «El entrenador de IA» en
           docs/decisiones/entrenamiento.md. */
        let conEntrenadorIA = new Set();
        /* Quién coordina a quién. Se lee directo por PostgREST, como los
           equipos: la tabla tiene política de SELECT y escribirla es cosa de
           set_profesores_del_coordinador(), que exige is_admin. Va declarada
           acá arriba y no junto a su tabla: renderProfesores() la usa, y un
           `let` más abajo no existe hasta que se evalúa su línea — el mismo
           "Cannot access before initialization" que dejó a 4x4.html colgada. */
        let coordinadosPor = new Map();   // coordinador_id -> [profesor_id…]
        /* De qué alumnos está abierto «Usuario y contraseña». Vive fuera de la
           fila porque la tabla se repinta entera (al cambiar un profesor, al
           buscar): sin esto el panel se cerraría en la cara de quien lo usa. */
        const accesoAbierto = new Set();

        function teacherLabel(u) {
            return u.full_name || u.email;
        }

        // Qué profesores tiene cada alumno. Un alumno puede tener varios: la
        // verdad está en la tabla profile_teachers, no en una columna.
        let profesoresPorAlumno = new Map();   // id de alumno -> [id de profesor…]

        function profesoresDe(id) {
            return profesoresPorAlumno.get(id) || [];
        }

        // Una etiqueta por profesor, cada una con su ✕ para quitarlo, y un
        // selector al final para sumar otro. Cambiar esto manda la lista
        // completa (set_teachers): lo que no esté, se quita.
        function renderProfesoresCelda(u, teachers) {
            const caja = document.createElement("div");
            caja.className = "flex flex-wrap items-center gap-1";
            caja.dataset.profesores = u.id;
            const puestos = profesoresDe(u.id);
            const porId = new Map(teachers.map((t) => [t.id, t]));

            async function guardar(lista) {
                try {
                    await callAdmin("set_teachers", { target_id: u.id, teacher_ids: lista });
                    profesoresPorAlumno.set(u.id, lista);
                    pintarCuentas();
                    renderProfesores();
                    if (FichaLateral.abierta() === u.id) {
                        refrescarFicha();
                        document.querySelector("#ficha-cuerpo select[aria-label^='Agregar un profesor']")?.focus();
                    }
                } catch (err) {
                    Avisos.avisar("No se pudo cambiar los profesores: " + err.message, { tipo: "error" });
                }
            }

            puestos.forEach((tid) => {
                const chip = document.createElement("span");
                chip.className = "inline-flex items-center gap-1 rounded-full bg-brand-100 dark:bg-brand-800 px-2 py-0.5 text-xs text-brand-700 dark:text-brand-200";
                chip.append(document.createTextNode(porId.has(tid) ? teacherLabel(porId.get(tid)) : "?"));
                const quitar = document.createElement("button");
                quitar.type = "button";
                quitar.className = "text-brand-500 dark:text-brand-300 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                quitar.textContent = "✕";
                quitar.setAttribute("aria-label", "Quitar a " + (porId.has(tid) ? teacherLabel(porId.get(tid)) : "este profesor"));
                quitar.addEventListener("click", () => guardar(puestos.filter((x) => x !== tid)));
                chip.appendChild(quitar);
                caja.appendChild(chip);
            });

            const libres = teachers.filter((t) => !puestos.includes(t.id) && t.id !== u.id);
            if (libres.length) {
                const sel = document.createElement("select");
                sel.className = "px-2 py-1 rounded bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 text-xs max-w-[9rem]";
                sel.setAttribute("aria-label", "Agregar un profesor a " + teacherLabel(u));
                sel.innerHTML = '<option value="">' + (puestos.length ? "＋ otro…" : "— Sin asignar —") + "</option>" +
                    libres.map((t) => `<option value="${t.id}">${escapeHtml(teacherLabel(t))}</option>`).join("");
                sel.addEventListener("change", () => {
                    if (sel.value) guardar(puestos.concat([sel.value]));
                });
                caja.appendChild(sel);
            } else if (!puestos.length) {
                const vacio = document.createElement("span");
                vacio.className = "text-xs text-brand-450 dark:text-brand-350";
                vacio.textContent = "—";
                caja.appendChild(vacio);
            }
            return caja;
        }

        /* ================= La lista y la ficha de cada persona =================
         *
         * La lista era una tabla de siete columnas de campos editables (nombre,
         * rol, grupo, profesores, visión) y una fila de acciones por persona:
         * con cincuenta filas era una pared, y cada cosa estaba en otra
         * columna. Ahora la fila solo DICE quién es (nombre, correo, rol,
         * grupo, profesores) y se abre su ficha, al costado, donde se cambia
         * todo lo de esa persona en un mismo lugar. Nada de lo que se guarda
         * cambió: los mismos callAdmin, rpc y Edge Functions de antes. Ver «La
         * ficha de cada persona» en docs/decisiones/paneles.md.
         */
        const NOMBRE_ROL = { alumno: "Estudiante", profesor: "Profesor", arbitro: "Árbitro" };

        function nombreDe(u) {
            return u.full_name || u.email;
        }

        function renderRow(u, teachers) {
                const tr = document.createElement("tr");
                tr.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0 align-middle hover:bg-brand-50/70 dark:hover:bg-brand-800/40";
                tr.dataset.persona = u.id;

                // Marcar para asignar en lote. Solo los alumnos: a un profesor no
                // se le asigna profesor.
                const tdMarca = document.createElement("td");
                tdMarca.className = "py-2 pr-2";
                if (u.role === "alumno") {
                    const marca = document.createElement("input");
                    marca.type = "checkbox";
                    marca.className = "marca-alumno w-4 h-4 accent-accent-500 cursor-pointer";
                    marca.dataset.id = u.id;
                    marca.checked = marcados.has(u.id);
                    marca.setAttribute("aria-label", "Marcar a " + nombreDe(u) + " para asignarle profesor");
                    marca.addEventListener("change", () => {
                        if (marca.checked) marcados.add(u.id); else marcados.delete(u.id);
                        pintarBarraDeLote();
                    });
                    tdMarca.appendChild(marca);
                }
                tr.appendChild(tdMarca);

                const tdCuenta = document.createElement("td");
                tdCuenta.className = "py-2 pr-3";
                const nameLine = document.createElement("div");
                nameLine.className = "flex items-center gap-2 min-w-0";
                /* Su foto de perfil, si subió una: administración la ve para
                   poder quitar una que no va (ver «La foto de perfil» en
                   permisos-y-roles.md). Las de toda la tabla salen en una
                   lectura y un pedido de firmas: FotoPerfil las junta. */
                if (u.foto_path && window.FotoPerfil) {
                    nameLine.appendChild(FotoPerfil.avatar(u.id, nombreDe(u), "w-7 h-7 text-xs"));
                }
                // El nombre abre la ficha: es lo que uno busca y donde hace clic.
                const abrir = document.createElement("button");
                abrir.type = "button";
                abrir.className = "persona-abrir min-w-0 text-left font-semibold text-brand-800 dark:text-white hover:text-accent-700 dark:hover:text-accent-400 hover:underline underline-offset-2 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                abrir.textContent = u.full_name || "(sin nombre)";
                abrir.title = nombreDe(u);
                abrir.setAttribute("aria-label", "Abrir la ficha de " + nombreDe(u));
                abrir.addEventListener("click", () => abrirFicha(u.id));
                nameLine.appendChild(abrir);
                if (u.is_admin) {
                    const corona = document.createElement("span");
                    corona.className = "shrink-0 text-xs";
                    corona.innerHTML = '<span aria-hidden="true">👑</span><span class="sr-only">Administrador</span>';
                    corona.title = "Administrador";
                    nameLine.appendChild(corona);
                }
                if (cuentaCobroDe.get(u.id)?.estado === "apagado") {
                    const apagada = document.createElement("span");
                    apagada.className = "shrink-0 text-xs font-semibold text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 rounded px-1.5";
                    apagada.textContent = "Desactivada";
                    apagada.title = "Cuenta apagada por falta de pago";
                    nameLine.appendChild(apagada);
                }
                if (conDosPasos.has(u.id)) {
                    const candado = document.createElement("span");
                    candado.className = "shrink-0 text-xs";
                    candado.innerHTML = '<span aria-hidden="true">🔐</span><span class="sr-only">Con verificación en dos pasos</span>';
                    candado.title = "Con verificación en dos pasos";
                    nameLine.appendChild(candado);
                }
                const correo = document.createElement("div");
                correo.className = "persona-correo text-xs text-brand-450 dark:text-brand-350 truncate max-w-[22rem]";
                correo.textContent = u.email;
                correo.title = u.email;
                tdCuenta.append(nameLine, correo);

                const tdRole = document.createElement("td");
                tdRole.className = "py-2 pr-3 text-sm";
                tdRole.textContent = NOMBRE_ROL[u.role] || u.role || "—";

                const tdGrupo = document.createElement("td");
                tdGrupo.className = "py-2 pr-3 text-sm";
                tdGrupo.textContent = u.grupo || "—";

                // Los profesores se leen acá y se cambian en la ficha. Un alumno
                // sin profesor no sale en los informes de nadie: va escrito.
                const tdTeacher = document.createElement("td");
                tdTeacher.className = "py-2 pr-3 text-sm";
                if (u.role === "alumno") {
                    const porId = new Map(teachers.map((t) => [t.id, t]));
                    const nombres = profesoresDe(u.id).map((tid) => porId.has(tid) ? teacherLabel(porId.get(tid)) : "?");
                    if (nombres.length) {
                        tdTeacher.textContent = nombres.join(", ");
                    } else {
                        tdTeacher.innerHTML = '<span class="inline-block rounded-full bg-accent-50 dark:bg-brand-800 text-accent-700 dark:text-accent-300 px-2 py-0.5 text-xs font-semibold">Sin profesor</span>';
                    }
                } else if (u.role === "profesor" && profesoresDe(u.id).length) {
                    const porId = new Map(teachers.map((t) => [t.id, t]));
                    tdTeacher.textContent = "Estudia con " + profesoresDe(u.id).map((tid) => porId.has(tid) ? teacherLabel(porId.get(tid)) : "?").join(", ");
                } else {
                    tdTeacher.innerHTML = '<span class="text-xs text-brand-450 dark:text-brand-350">—</span>';
                }

                const tdCreated = document.createElement("td");
                tdCreated.className = "hidden md:table-cell py-2 pr-3 text-brand-450 dark:text-brand-350 text-xs whitespace-nowrap";
                tdCreated.textContent = u.created_at ? fmtDate(u.created_at) : "—";

                const tdActions = document.createElement("td");
                tdActions.className = "py-2 text-right whitespace-nowrap";
                const fichaBtn = document.createElement("button");
                fichaBtn.type = "button";
                fichaBtn.className = "text-xs font-semibold border border-brand-200 dark:border-brand-700 hover:border-accent-400 rounded-lg px-3 py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                fichaBtn.textContent = "Abrir ficha";
                fichaBtn.setAttribute("aria-label", "Abrir la ficha de " + nombreDe(u));
                fichaBtn.tabIndex = -1;   // el nombre ya es el botón para el teclado: no dos paradas por fila
                fichaBtn.addEventListener("click", () => abrirFicha(u.id));
                tdActions.appendChild(fichaBtn);

                tr.append(tdCuenta, tdRole, tdGrupo, tdTeacher, tdCreated, tdActions);
                return tr;
        }

        /* La ficha, al costado. Se arma de nuevo cada vez que se abre y cada
           vez que la lista se vuelve a cargar (un cambio de rol, una cuenta
           borrada), así nunca enseña datos viejos. */
        /* El panel al costado (abrir, cerrar, el foco y el teclado) es
           js/ficha-lateral.js, el mismo de supervisor.html; acá se llena. */

        function campoFicha(etiqueta, control, ayuda) {
            const caja = document.createElement("div");
            const lab = document.createElement("p");
            lab.className = "text-xs font-semibold text-brand-500 dark:text-brand-300 uppercase tracking-wide mb-1";
            lab.textContent = etiqueta;
            caja.append(lab, control);
            if (ayuda) {
                const p = document.createElement("p");
                p.className = "text-xs text-brand-450 dark:text-brand-350 mt-1";
                p.textContent = ayuda;
                caja.appendChild(p);
            }
            return caja;
        }

        function bloqueFicha(titulo) {
            const sec = document.createElement("section");
            sec.className = "space-y-4";
            const h = document.createElement("h3");
            h.className = "font-serif font-bold text-brand-800 dark:text-white border-b border-brand-100 dark:border-brand-800 pb-1";
            h.textContent = titulo;
            sec.appendChild(h);
            return sec;
        }

        function botonFicha(texto, peligro) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = peligro
                ? "text-sm font-semibold text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
                : "text-sm font-semibold border border-brand-200 dark:border-brand-700 hover:border-accent-400 rounded-lg px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            b.textContent = texto;
            return b;
        }

        const CLASE_CAMPO = "w-full px-3 py-2 rounded-lg bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

        function cerrarFicha() { FichaLateral.cerrar(); }

        function abrirFicha(id) {
            const u = allUsers.find((x) => x.id === id);
            if (!u) { cerrarFicha(); return; }
            FichaLateral.abrir({
                clave: id,
                titulo: nombreDe(u),
                pintar: () => pintarFicha(u),
                // Si la lista se repintó mientras tanto (se cambió algo), el
                // foco vuelve al nombre de esa persona en la lista nueva.
                foco: () => document.querySelector('#users-body tr[data-persona="' + CSS.escape(id) + '"] .persona-abrir')
                    || document.getElementById("user-search"),
            });
        }

        // Después de volver a cargar las cuentas: la ficha abierta se rehace
        // con la persona como quedó (o se cierra, si ya no está).
        function refrescarFicha() {
            const id = FichaLateral.abierta();
            if (id !== null) abrirFicha(id);
        }

        /* Desactivar por falta de pago es apagar su cuenta de cobro, lo mismo
           que «Apagar ahora» de mensualidades.html: el alumno entra, ve
           «Tu usuario está inactivo» con el monto y el SINPE, sube su
           comprobante, y al registrar el pago se enciende solo. No hay un
           segundo candado: lo decide acceso_vigente() con la cuenta (ver
           «Cobros, versión 2» en cobros-acceso-y-tienda.md). */
        function renderCobroFicha(u, nombre) {
            const caja = document.createElement("div");
            caja.className = "space-y-2";
            const nota = (texto, clase) => {
                const p = document.createElement("p");
                p.className = "text-sm " + (clase || "text-brand-450 dark:text-brand-350");
                p.textContent = texto;
                caja.appendChild(p);
            };
            const enlace = (texto, href) => {
                const a = document.createElement("a");
                a.href = href;
                a.className = "inline-block text-sm font-semibold underline text-accent-700 dark:text-accent-400";
                a.textContent = texto;
                caja.appendChild(a);
            };
            const c = cuentaCobroDe.get(u.id);
            if (!c) {
                nota("No tiene cuenta de cobro. Para poder desactivarla por falta de pago, créale una en Cobros.");
                enlace("Crearle su cuenta de cobro →", "mensualidades.html#nueva");
                return caja;
            }
            const varios = (c.alumnos || []).length > 1;
            if (c.estado === "apagado" && !c.apagada) {
                nota("Desactivada sola por falta de pago: se activa al registrar el pago.", "font-semibold text-red-700 dark:text-red-300");
            } else {
                if (c.apagada) nota("Cuenta desactivada: ve el aviso para pagar y no puede usar la Academia hasta que pague o la actives.", "font-semibold text-red-700 dark:text-red-300");
                const btn = botonFicha(c.apagada ? "Activar la cuenta" : "Desactivar la cuenta", !c.apagada);
                btn.addEventListener("click", async () => {
                    const apagar = !c.apagada;
                    const quienes = varios ? ` Es la cuenta «${c.nombre}», con ${c.alumnos.length} alumnos: se ${apagar ? "desactivan" : "activan"} todos.` : "";
                    const si = await Avisos.confirmar(apagar
                        ? "No va a poder usar la Academia hasta que pague o la actives. Al entrar le sale el aviso con lo que tiene que pagar y puede subir su comprobante." + quienes
                        : "Vuelve a entrar ya. Ojo: activarla no registra ningún pago." + quienes, {
                        titulo: (apagar ? "¿Desactivar la cuenta de " : "¿Activar la cuenta de ") + nombre + "?",
                        aceptar: apagar ? "Desactivar la cuenta" : "Activar la cuenta", peligro: apagar,
                    });
                    if (!si) return;
                    btn.disabled = true;
                    const { error } = await sb.rpc("cuenta_cobro_apagar", { p_id: c.id, p_apagar: apagar });
                    if (error) {
                        btn.disabled = false;
                        Avisos.avisar((apagar ? "No se pudo desactivar: " : "No se pudo activar: ") + error.message, { tipo: "error" });
                        return;
                    }
                    Avisos.avisar(apagar ? `Listo: la cuenta de ${nombre} quedó desactivada.` : `Listo: ${nombre} ya puede entrar otra vez.`);
                    await cargarCuentasCobro();
                    pintarCuentas();
                    refrescarFicha();
                });
                const fila = document.createElement("div");
                fila.className = "flex flex-wrap gap-2";
                fila.appendChild(btn);
                caja.appendChild(fila);
            }
            enlace("Ver su cuenta de cobro →", "mensualidades.html#cuenta=" + encodeURIComponent(c.id));
            return caja;
        }

        async function cargarCuentasCobro() {
            try {
                const filas = await traerTodo(() => sb.from("cuentas_cobro_vista").select("id, nombre, apagada, estado, alumnos").order("nombre"));
                cuentaCobroDe = new Map();
                (filas || []).forEach((c) => (c.alumnos || []).forEach((a) => cuentaCobroDe.set(a, c)));
            } catch (e) { cuentaCobroDe = new Map(); }
        }

        function pintarFicha(u) {
            const isSelf = u.id === currentUserId;
            const nombre = nombreDe(u);
            const teachers = allUsers.filter((x) => x.role === "profesor");
            document.getElementById("ficha-titulo").textContent = nombre;
            const sub = [NOMBRE_ROL[u.role] || u.role];
            if (u.is_admin) sub.push("administra");
            if (cuentaCobroDe.get(u.id)?.estado === "apagado") sub.push("desactivada");
            if (u.grupo) sub.push(u.grupo);
            if (u.created_at) sub.push("cuenta creada el " + fmtDate(u.created_at));
            document.getElementById("ficha-sub").textContent = sub.join(" · ");
            const cuerpo = document.getElementById("ficha-cuerpo");
            cuerpo.replaceChildren();

            /* ---- Sus datos ---- */
            const datos = bloqueFicha("Sus datos");
            const nameInput = document.createElement("input");
            nameInput.type = "text";
            nameInput.value = u.full_name || "";
            nameInput.placeholder = "(sin nombre)";
            nameInput.setAttribute("aria-label", "Nombre de " + u.email);
            nameInput.className = CLASE_CAMPO;
            nameInput.addEventListener("change", async () => {
                try {
                    await callAdmin("update", { target_id: u.id, full_name: nameInput.value.trim() });
                    u.full_name = nameInput.value.trim();
                    document.getElementById("ficha-titulo").textContent = nombreDe(u);
                    pintarCuentas();
                } catch (err) {
                    Avisos.avisar("No se pudo guardar el nombre: " + err.message, { tipo: "error" });
                    nameInput.value = u.full_name || "";
                }
            });
            datos.appendChild(campoFicha("Nombre", nameInput));

            const correoCaja = renderCorreoCelda(u, () => pintarCuentas());
            datos.appendChild(campoFicha("Correo con el que entra", correoCaja));

            const grupoInput = document.createElement("input");
            grupoInput.type = "text";
            grupoInput.value = u.grupo || "";
            grupoInput.placeholder = "Ej: 7° B";
            grupoInput.setAttribute("aria-label", "Grupo de " + nombre);
            grupoInput.className = CLASE_CAMPO;
            grupoInput.addEventListener("change", async () => {
                try {
                    await callAdmin("update", { target_id: u.id, grupo: grupoInput.value.trim() });
                    u.grupo = grupoInput.value.trim() || null;
                    pintarCuentas();
                } catch (err) {
                    Avisos.avisar("No se pudo guardar el grupo: " + err.message, { tipo: "error" });
                    grupoInput.value = u.grupo || "";
                }
            });
            datos.appendChild(campoFicha("Grupo", grupoInput, "Es solo para ordenar la lista: quién ve a quién lo deciden los profesores asignados."));

            /* Visión: con «Baja visión» se le enciende la voz en toda la
               plataforma; con «Ciega», el Modo Adaptado y el panel
               adaptado, sin lo que no se puede usar sin ver. Es un dato de
               salud: lo ven solo esa persona, administración y sus
               profesores (la RLS de vision_personas). */
            const visionSelect = document.createElement("select");
            visionSelect.className = CLASE_CAMPO;
            visionSelect.setAttribute("aria-label", "Visión de " + nombre);
            visionSelect.dataset.vision = u.id;
            visionSelect.innerHTML = '<option value="">Ve bien</option><option value="baja_vision">Baja visión: voz encendida</option><option value="ciego">Ciega: todo adaptado</option>';
            visionSelect.value = visionPorPersona.get(u.id) || "";
            visionSelect.addEventListener("change", async () => {
                const antes = visionPorPersona.get(u.id) || "";
                const nueva = visionSelect.value || null;
                const { error } = await sb.rpc("marcar_vision", { p_persona: u.id, p_vision: nueva });
                if (error) {
                    Avisos.avisar("No se pudo guardar la visión: " + error.message, { tipo: "error" });
                    visionSelect.value = antes;
                    return;
                }
                if (nueva) visionPorPersona.set(u.id, nueva); else visionPorPersona.delete(u.id);
                const n = nombreDe(u);
                Avisos.avisar(nueva === "ciego"
                    ? `Listo: la próxima vez que ${n} abra la plataforma le sale todo adaptado, con su panel solo con lo que se usa con lector de pantalla.`
                    : nueva === "baja_vision"
                    ? `Listo: la próxima vez que ${n} abra la plataforma se le enciende la voz en todas las páginas.`
                    : `Listo: ${n} ya no tiene marcada ninguna ayuda de visión.`);
            });
            datos.appendChild(campoFicha("Visión", visionSelect));

            /* El entrenador de IA de esta persona: un interruptor que solo
               cambia quien administra (activar_entrenador_ia() lo exige) y
               que se pinta con lo que devuelve la base, no con lo que se
               apretó. Cada explicación cuesta dinero: por eso es de a una
               persona y no de a un grupo. */
            const iaBoton = document.createElement("button");
            iaBoton.type = "button";
            iaBoton.setAttribute("role", "switch");
            iaBoton.dataset.entrenadorIa = u.id;
            iaBoton.className = "text-sm font-semibold border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 hover:bg-brand-50 dark:hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            const pintarIA = (activa) => {
                iaBoton.setAttribute("aria-checked", activa ? "true" : "false");
                iaBoton.setAttribute("aria-label", "Entrenador de IA de " + nombre);
                iaBoton.textContent = activa ? "Encendido: toca para apagarlo" : "Apagado: toca para encenderlo";
            };
            pintarIA(conEntrenadorIA.has(u.id));
            iaBoton.addEventListener("click", async () => {
                const quiere = iaBoton.getAttribute("aria-checked") !== "true";
                iaBoton.disabled = true;
                const { data, error } = await sb.rpc("activar_entrenador_ia", { p_persona: u.id, p_activa: quiere });
                iaBoton.disabled = false;
                if (error) { Avisos.avisar("No se pudo cambiar el entrenador de IA: " + error.message, { tipo: "error" }); return; }
                if (data === true) conEntrenadorIA.add(u.id); else conEntrenadorIA.delete(u.id);
                pintarIA(data === true);
                Avisos.avisar(data === true
                    ? `Listo: ${nombreDe(u)} ya ve el botón «¿Por qué?» al fallar un ejercicio de táctica o de mates.`
                    : `Listo: ${nombreDe(u)} ya no tiene el entrenador de IA.`);
            });
            datos.appendChild(campoFicha("Entrenador de IA", iaBoton, "Al fallar un ejercicio puede pedir una explicación: el motor decide qué era mejor y la IA lo cuenta en palabras. Hasta 15 al día. Gasta del presupuesto de IA de su academia (o del general)."));
            cuerpo.appendChild(datos);

            /* ---- Rol y a cargo ---- */
            const cargo = bloqueFicha("Rol y a cargo");
            const roleSelect = document.createElement("select");
            roleSelect.className = CLASE_CAMPO;
            roleSelect.setAttribute("aria-label", "Rol de " + nombre);
            roleSelect.innerHTML = '<option value="alumno">Estudiante</option><option value="profesor">Profesor</option>';
            roleSelect.value = u.role;
            roleSelect.addEventListener("change", async () => {
                const prev = u.role;
                try {
                    await callAdmin("update", { target_id: u.id, role: roleSelect.value });
                    u.role = roleSelect.value;
                    loadUsers();
                } catch (err) {
                    Avisos.avisar("No se pudo cambiar el rol: " + err.message, { tipo: "error" });
                    roleSelect.value = prev;
                }
            });
            if (u.role === "arbitro") {
                /* La cuenta de árbitro no es de la Academia y su rol no se
                   cambia acá: sus herramientas se eligen en «Mis árbitros».
                   Ver «Las cuentas de árbitro» en docs/decisiones/permisos-y-roles.md. */
                const enlaceArb = document.createElement("a");
                enlaceArb.href = "mis-arbitros.html";
                enlaceArb.className = "font-semibold underline text-accent-700 dark:text-accent-400";
                enlaceArb.textContent = "Árbitro: sus herramientas, en Mis árbitros";
                cargo.appendChild(campoFicha("Rol", enlaceArb));
            } else {
                cargo.appendChild(campoFicha("Rol", roleSelect, "Supervisores, coordinadores y equipos se arman en Organización."));
            }
            if (u.role === "alumno") {
                cargo.appendChild(campoFicha("Sus profesores", renderProfesoresCelda(u, teachers),
                    "Cada profesor lo ve en sus informes, su clase y sus tareas. Sin ninguno, no sale en los informes de nadie."));
            }
            /* Un profesor también puede estudiar con otro (Ronaldo con Oscar) sin
               perder nada de lo suyo: sigue siendo profesor de sus alumnos, y
               además entra a la clase de su profesor como un alumno más. */
            if (u.role === "profesor" && !u.is_admin) {
                cargo.appendChild(campoFicha("Estudia con", renderProfesoresCelda(u, teachers),
                    "Si estudia con otro profesor, entra a su clase y recibe sus tareas como cualquier alumno, y ese profesor lo ve en sus informes. Sigue siendo profesor de sus propios alumnos."));
            }
            // Ir a lo suyo en las otras páginas, sin buscarlo de nuevo.
            const enlaces = document.createElement("div");
            enlaces.className = "flex flex-wrap gap-2";
            const enlace = (texto, href) => {
                const a = document.createElement("a");
                a.href = href;
                a.className = "text-sm font-semibold text-accent-700 dark:text-accent-400 underline underline-offset-2 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                a.textContent = texto;
                enlaces.appendChild(a);
            };
            if (u.role === "alumno") enlace("Ver su informe →", "informes.html?alumno=" + encodeURIComponent(u.id));
            if (u.role === "profesor" && !isSelf) enlace("👁 Ver su panel →", "clases.html?ver_como=" + encodeURIComponent(u.id));
            if (enlaces.childElementCount) cargo.appendChild(enlaces);
            cuerpo.appendChild(cargo);

            /* ---- Cómo entra ---- */
            const entra = bloqueFicha("Cómo entra");
            const filaEntra = document.createElement("div");
            filaEntra.className = "flex flex-wrap gap-2";
            const resetBtn = botonFicha("Reenviar acceso");
            resetBtn.addEventListener("click", async () => {
                try {
                    /* Todas las cuentas van por `reenviar-acceso`: con un
                       usuario de la Academia el enlace sale al correo de
                       su casa (correo_de_contacto()), y con un correo de
                       verdad, a ese correo, con nuestro texto y la hora en
                       el asunto. La plantilla de Supabase («Reset your
                       password», igual siempre) hacía que Gmail juntara los
                       correos y la persona abriera uno ya anulado. Solo la
                       cuenta que administra sigue por admin-manage-users:
                       reenviar-acceso no la toca. */
                    if (!u.is_admin) {
                        const res = await fetch(`${window.SUPABASE_URL}/functions/v1/reenviar-acceso`, {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json",
                                "Authorization": `Bearer ${await window.tokenDeSesion()}`,
                                "apikey": window.SUPABASE_ANON_KEY,
                            },
                            body: JSON.stringify({ alumno_id: u.id }),
                        });
                        const datos = await res.json().catch(() => ({}));
                        if (!res.ok || datos.error) throw new Error(window.errorDeFuncion(res, datos));
                        Avisos.avisar(datos.modo === "provisional"
                            ? `Le salió su usuario con una contraseña provisional nueva a ${datos.correo_destino || "el correo de su casa"}.`
                            : `Le salió el enlace para crear su contraseña a ${datos.correo_destino || "el correo de su casa"}.`);
                        return;
                    }
                    const result = await callAdmin("reset_password", { target_id: u.id });
                    Avisos.avisar(`Correo de acceso enviado a ${result.email}.`);
                } catch (err) {
                    Avisos.avisar("No se pudo enviar: " + err.message, { tipo: "error" });
                }
            });
            filaEntra.appendChild(resetBtn);

            let detalleAcceso = null;
            if (u.role === "alumno") {
                const accesoBtn = botonFicha("Usuario y contraseña");
                accesoBtn.setAttribute("aria-label", "Usuario y contraseña de " + nombre);
                accesoBtn.setAttribute("aria-controls", "acceso-" + u.id);
                accesoBtn.setAttribute("aria-expanded", accesoAbierto.has(u.id) ? "true" : "false");
                accesoBtn.addEventListener("click", () => {
                    if (accesoAbierto.has(u.id)) {
                        accesoAbierto.delete(u.id);
                        detalleAcceso?.remove();
                        detalleAcceso = null;
                        accesoBtn.setAttribute("aria-expanded", "false");
                    } else {
                        accesoAbierto.add(u.id);
                        detalleAcceso = renderAccesoFila(u, () => { correoCaja.pintarVista(); pintarCuentas(); });
                        entra.appendChild(detalleAcceso);
                        accesoBtn.setAttribute("aria-expanded", "true");
                        detalleAcceso.querySelector("input")?.focus();
                    }
                });
                filaEntra.appendChild(accesoBtn);
            }

            /* Quien perdió el celular con la app no puede entrar: se le quita
               la verificación y entra con su contraseña. La base solo lo deja
               si quien administra entró con SU código (ver «La verificación
               en dos pasos» en permisos-y-roles.md). */
            if (conDosPasos.has(u.id) && !isSelf) {
                const quitarBtn = botonFicha("Quitar verificación");
                quitarBtn.addEventListener("click", async () => {
                    if (!(await Avisos.confirmar("Desde ese momento entra solo con su contraseña, hasta que la vuelva a activar en Configuración. Hazlo solo si te lo pidió esa persona.", { titulo: `¿Quitarle la verificación en dos pasos a ${nombre}?`, aceptar: "Quitar la verificación", peligro: true }))) return;
                    const { error } = await sb.rpc("quitar_verificacion_en_dos_pasos", { p_persona: u.id });
                    if (error) { Avisos.avisar("No se pudo quitar: " + error.message, { tipo: "error" }); return; }
                    conDosPasos.delete(u.id);
                    Avisos.avisar("Listo: ya entra solo con su contraseña.");
                    pintarCuentas();
                    refrescarFicha();
                });
                filaEntra.appendChild(quitarBtn);
            }
            entra.appendChild(filaEntra);
            if (u.role === "alumno") entra.appendChild(renderCobroFicha(u, nombre));
            if (u.role === "alumno" && accesoAbierto.has(u.id)) {
                detalleAcceso = renderAccesoFila(u, () => { correoCaja.pintarVista(); pintarCuentas(); });
                entra.appendChild(detalleAcceso);
            }
            cuerpo.appendChild(entra);

            /* ---- De vez en cuando ---- */
            const otras = bloqueFicha("De vez en cuando");
            const filaOtras = document.createElement("div");
            filaOtras.className = "flex flex-wrap gap-2";
            if (u.foto_path && window.FotoPerfil) {
                const fotoBtn = botonFicha("Quitar foto");
                fotoBtn.setAttribute("aria-label", "Quitar la foto de " + nombre);
                fotoBtn.addEventListener("click", async () => {
                    if (!(await Avisos.confirmar("En su lugar vuelve la inicial de su nombre. Puede subir otra desde Configuración.", { titulo: `¿Quitar la foto de ${nombre}?`, aceptar: "Quitar la foto", peligro: true }))) return;
                    try {
                        await FotoPerfil.quitar(u.id);
                    } catch (err) {
                        Avisos.avisar("No se pudo quitar la foto: " + err.message, { tipo: "error" });
                        return;
                    }
                    u.foto_path = null;
                    Avisos.avisar("Listo: se quitó la foto.");
                    pintarCuentas();
                    refrescarFicha();
                });
                filaOtras.appendChild(fotoBtn);
            }

            // Transferir la administración es de una vez cada tanto.
            if (!u.is_admin && !isSelf) {
                const makeAdminBtn = botonFicha("Hacer administrador");
                makeAdminBtn.addEventListener("click", async () => {
                    if (!(await Avisos.confirmar(`Perderás tu propio acceso a este panel.`, { titulo: `¿Transferir la administración a ${u.email}?`, aceptar: "Transferir", peligro: true }))) return;
                    try {
                        await callAdmin("update", { target_id: u.id, is_admin: true });
                        loadUsers();
                    } catch (err) {
                        Avisos.avisar("No se pudo transferir: " + err.message, { tipo: "error" });
                    }
                });
                filaOtras.appendChild(makeAdminBtn);
            }

            if (!isSelf) {
                const delBtn = botonFicha("Eliminar la cuenta", true);
                delBtn.addEventListener("click", async () => {
                    if (!(await Avisos.confirmar(`Esta acción no se puede deshacer.`, { titulo: `¿Eliminar la cuenta de ${u.email}?`, aceptar: "Eliminar la cuenta", peligro: true }))) return;
                    try {
                        await callAdmin("delete", { target_id: u.id });
                        loadUsers();
                    } catch (err) {
                        Avisos.avisar("No se pudo eliminar: " + err.message, { tipo: "error" });
                    }
                });
                filaOtras.appendChild(delBtn);
            }
            if (filaOtras.childElementCount) {
                otras.appendChild(filaOtras);
                cuerpo.appendChild(otras);
            }
        }

        window.AdminPanel = { abrirFicha, irA, grupos: GRUPOS_ADMIN };

        /* Lo que encuentra Ctrl + K (js/buscador-panel.js). Las secciones salen
           de los enlaces del propio menú: si se agrega una sección con su
           enlace, el buscador ya la encuentra. */
        window.PanelBuscador = {
            secciones() {
                const vistas = new Map();
                document.querySelectorAll(".admin-nav[data-ir], .admin-grupo[data-ir]").forEach((a) => {
                    const id = a.dataset.ir;
                    // De una pestaña con varias secciones vale la sección, no la pestaña.
                    if (a.classList.contains("admin-grupo") && document.querySelector('.admin-nav[data-ir="' + id + '"]')) return;
                    if (vistas.has(id)) return;
                    vistas.set(id, { id, titulo: a.textContent.replace(/[＋+]/g, "").replace(/\d+$/, "").trim(), grupo: grupoDeSeccion(id).nombre });
                });
                return [...vistas.values()];
            },
            irA,
            personas(texto) {
                const t = sinTildes(texto);
                return allUsers
                    .filter((u) => sinTildes(u.full_name).includes(t) || sinTildes(u.email).includes(t) || sinTildes(u.grupo).includes(t))
                    .slice(0, 6)
                    .map((u) => ({
                        titulo: u.full_name || u.email,
                        detalle: [NOMBRE_ROL[u.role] || u.role, u.grupo, u.email].filter(Boolean).join(" · "),
                        ir: () => abrirFicha(u.id),
                    }));
            },
            paginas() {
                const fuera = [];
                if (window.PaginasAdmin) PaginasAdmin.GRUPOS.forEach((g) => g.tiles.forEach((t) => {
                    if (t.href !== "admin.html") fuera.push({ label: t.label, desc: t.desc, href: t.href, grupo: g.title });
                }));
                return fuera;
            },
        };

        /* «Usuario y contraseña»: para que un alumno pueda entrar sin abrir
           ningún correo. Se le da un usuario de la Academia si no lo tiene (o
           se le cambia) y se le pone la contraseña, y quien administra se los
           da a él o a su familia.

           No hay regla nueva acá: es lo mismo que la ficha de
           coordinacion.html. El usuario lo cambia la acción `cuenta` de
           `correos-alumno` (el desempate numerando lo hace el servidor, y
           exige un encargado para que la cuenta no quede muda) y la
           contraseña la pone `js/contrasena-alumno.js`, que solo sirve con
           usuario de la Academia: la de quien tiene correo propio es de esa
           persona y la crea con su enlace. */
        function renderAccesoFila(u, alCambiarCorreo) {
            const caja = document.createElement("div");
            caja.id = "acceso-" + u.id;
            caja.className = "rounded-xl bg-brand-50 dark:bg-brand-950/60 border border-brand-100 dark:border-brand-800 p-4";
            const nombre = u.full_name || u.email;

            const titulo = document.createElement("h3");
            titulo.className = "font-semibold text-sm text-brand-700 dark:text-brand-200 mb-1";
            titulo.textContent = "Cómo entra " + nombre;
            const estado = document.createElement("p");
            estado.className = "text-sm text-brand-600 dark:text-brand-300 mb-3";
            caja.append(titulo, estado);

            const etiqueta = document.createElement("label");
            etiqueta.className = "block";
            const texto = document.createElement("span");
            texto.className = "block text-xs font-semibold text-brand-500 dark:text-brand-300 uppercase tracking-wide mb-1";
            etiqueta.appendChild(texto);
            const fila = document.createElement("div");
            fila.className = "flex flex-wrap items-center gap-2";
            const input = document.createElement("input");
            input.type = "text";
            input.className = "min-w-[12rem] flex-1 px-3 py-2 rounded-lg bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            input.placeholder = "Vacío: se arma con su nombre";
            ["autocomplete", "off", "autocapitalize", "none", "autocorrect", "off", "spellcheck", "false"].forEach((v, i, a) => {
                if (i % 2 === 0) input.setAttribute(v, a[i + 1]);
            });
            const dominio = document.createElement("span");
            dominio.className = "text-xs text-brand-450 dark:text-brand-350";
            dominio.textContent = "@" + UsuarioAlumno.DOMINIO;
            fila.append(input, dominio);
            etiqueta.appendChild(fila);
            caja.appendChild(etiqueta);
            const ayuda = document.createElement("p");
            ayuda.className = "text-xs text-brand-450 dark:text-brand-350 mt-2";
            caja.appendChild(ayuda);
            const boton = document.createElement("button");
            boton.type = "button";
            boton.className = "mt-3 border border-brand-200 dark:border-brand-700 hover:border-accent-400 px-4 py-2 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            caja.appendChild(boton);

            // La contraseña aparece en cuanto tiene usuario, sin cerrar el panel.
            const clave = ContrasenaAlumno.montar(caja, { alumnoId: u.id, nombre, usuario: () => u.email });

            function pintar() {
                const interno = UsuarioAlumno.esInterno(u.email);
                estado.textContent = interno
                    ? "Entra con el usuario «" + UsuarioAlumno.soloUsuario(u.email) + "» y la contraseña que le pongas abajo."
                    : "Entra con su correo, " + u.email + ". «Reenviar acceso» le manda una contraseña provisional nueva si todavía no ha entrado, o el enlace para crear una si ya entró. "
                      + "Si no puede abrir ese correo, dale un usuario de la Academia y ponle tú la contraseña.";
                texto.textContent = interno ? "Su usuario" : "Usuario de la Academia";
                input.setAttribute("aria-label", (interno ? "Usuario de " : "Usuario de la Academia para ") + nombre);
                input.value = interno ? UsuarioAlumno.soloUsuario(u.email) : "";
                ayuda.textContent = "Sin tildes ni espacios: es lo que va a escribir cada vez que entra. Si ya es de otro alumno, "
                    + "se le agrega un número. Hace falta tener apuntado el correo de la persona encargada, "
                    + "que es a donde le llegan los informes.";
                boton.textContent = interno ? "Cambiar su usuario" : "Darle este usuario";
                clave.pintar();
            }

            async function darUsuario() {
                const interno = UsuarioAlumno.esInterno(u.email);
                if (!interno && !(await Avisos.confirmar(
                    "Desde ese momento ya no entra con " + u.email + " sino con el usuario, y lo que el sitio le escribe va al correo de la persona encargada.",
                    { titulo: "¿Darle un usuario a " + nombre + "?", aceptar: "Darle el usuario" }))) return;
                boton.disabled = true;
                const antes = boton.textContent;
                boton.textContent = "Guardando…";
                try {
                    const datos = await llamarCorreos({
                        action: "cuenta",
                        alumno_id: u.id,
                        sin_correo: true,
                        usuario: input.value.trim(),
                    });
                    if (datos.sin_cambios) {
                        Avisos.avisar("Ese ya era su usuario: no se cambió nada.");
                    } else {
                        /* Lo que se enseña es lo que devolvió el SERVIDOR: el
                           desempate lo hace él, y enseñar el escrito dejaría a
                           la familia intentando entrar con uno que no es. */
                        u.email = datos.cambiado || u.email;
                        Avisos.avisar("Listo: " + nombre + " entra con el usuario «" + UsuarioAlumno.soloUsuario(u.email) + "». Ahora ponle la contraseña.", { tipo: "ok" });
                        // El correo de la ficha y el de la lista también cambian.
                        if (alCambiarCorreo) alCambiarCorreo();
                    }
                    pintar();
                } catch (err) {
                    Avisos.avisar("No se pudo: " + err.message, { tipo: "error" });
                }
                boton.disabled = false;
                if (boton.textContent === "Guardando…") boton.textContent = antes;
            }
            boton.addEventListener("click", darUsuario);
            input.addEventListener("keydown", (e) => {
                if (e.key === "Enter") { e.preventDefault(); darUsuario(); }
            });

            pintar();
            return caja;
        }

        // `cuantas` es cuántas CUENTAS hay en el grupo y `alumnosDelGrupo` cuáles de
        // ellas se pueden marcar: no es lo mismo, y poner el número de alumnos al
        // lado del nombre hacía que un grupo de dos profesores dijera "· 0".
        function groupHeaderRow(label, cuantas, alumnosDelGrupo) {
            const tr = document.createElement("tr");
            const td = document.createElement("td");
            td.colSpan = 8;
            td.className = "pt-4 pb-1 text-xs font-bold uppercase tracking-wide text-accent-700 dark:text-accent-400";
            const texto = document.createElement("span");
            texto.textContent = label + " · " + cuantas;
            td.appendChild(texto);
            // Marcar el grupo entero de una vez: es la forma en que de verdad se
            // reparten los alumnos ("todo 7° B al profesor nuevo").
            const ids = (alumnosDelGrupo || []).map((u) => u.id);
            if (ids.length) {
                const boton = document.createElement("button");
                boton.type = "button";
                boton.className = "ml-3 text-xs font-semibold normal-case underline text-brand-600 dark:text-brand-300 hover:text-accent-700 dark:hover:text-accent-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                const todosMarcados = ids.every((id) => marcados.has(id));
                boton.textContent = todosMarcados ? "quitar la marca a los " + ids.length : "marcar los " + ids.length;
                boton.addEventListener("click", () => {
                    if (todosMarcados) ids.forEach((id) => marcados.delete(id));
                    else ids.forEach((id) => marcados.add(id));
                    pintarCuentas();
                    pintarBarraDeLote();
                });
                td.appendChild(boton);
            }
            tr.appendChild(td);
            return tr;
        }

        /* ================= Buscar, filtrar y mostrar de a poco =================
         *
         * Con treinta cuentas la lista entera se lee de un vistazo; con
         * trescientas, no. Tres cosas, y las tres hacen falta juntas:
         *
         *  - BUSCAR por nombre, correo o grupo, que es como se encuentra a
         *    alguien de verdad. Sin tildes: quien escribe "ramirez" tiene que
         *    encontrar a "Ramírez".
         *  - FILTRAR por rol, con una opción que no es un rol pero es la
         *    pregunta que más se hace acá: "sin profesor asignado" — esos no
         *    salen en los informes de nadie.
         *  - MOSTRAR de 50 en 50. Pintar 300 filas, cada una con sus cuatro
         *    campos editables y sus etiquetas de profesor, deja la página
         *    pesada para nada: casi siempre se busca a uno.
         *
         * El filtro se hace acá y no en la base a propósito: las cuentas ya
         * están todas cargadas (hacen falta enteras para contar los alumnos de
         * cada profesor y para los selectores), así que pedirlas otra vez por
         * cada tecla sería un viaje de más.
         */
        const CUENTAS_POR_PAGINA = 50;
        let cuentasMostradas = CUENTAS_POR_PAGINA;

        /* ================= Las fichas de grupo =================
         *
         * Antes esta página pintaba las cuentas TODAS de una. Con treinta se
         * lee; con trescientas es una pared de filas con sus campos editables y
         * sus etiquetas de profesor, y encontrar un grupo es hacer scroll.
         *
         * Ahora lo primero que se ve son las fichas: una por grupo, con cuánta
         * gente tiene, qué profesores lo llevan y un selector para sumarle otro
         * profesor A TODO EL GRUPO de una vez. Las cuentas aparecen solo al
         * abrir un grupo o al buscar a alguien.
         *
         * `grupoAbierto` es lo que decide qué se ve:
         *   null            -> solo las fichas
         *   "<nombre>"      -> las cuentas de ese grupo
         *   SIN_GRUPO       -> los alumnos a los que nadie les puso grupo
         *   EQUIPO          -> profesores y administración (no tienen grupo, y
         *                      mezclarlos con "(sin grupo)" los escondía entre
         *                      los alumnos sueltos)
         * Una búsqueda o un filtro de rol mandan sobre todo esto y buscan en
         * TODOS los grupos: buscar a alguien sin saber en qué grupo está es
         * justamente para lo que se busca.
         */
        const SIN_GRUPO = "\u0000sin-grupo";
        const EQUIPO = "\u0000equipo";
        let grupoAbierto = null;

        function esDelEquipo(u) {
            return u.role === "profesor" || u.is_admin === true;
        }

        function claveDeGrupo(u) {
            if (esDelEquipo(u)) return EQUIPO;
            return u.grupo || SIN_GRUPO;
        }

        function nombreDeGrupo(clave) {
            if (clave === EQUIPO) return "Profesores y administración";
            if (clave === SIN_GRUPO) return "Sin grupo";
            return clave;
        }

        // Un renglón por grupo, ordenados: primero los grupos de verdad (por
        // nombre), después los sueltos y el equipo docente al final.
        function gruposDeCuentas() {
            const mapa = new Map();
            allUsers.forEach((u) => {
                const k = claveDeGrupo(u);
                if (!mapa.has(k)) mapa.set(k, []);
                mapa.get(k).push(u);
            });
            const claves = [...mapa.keys()].sort((a, b) => {
                const peso = (k) => (k === EQUIPO ? 2 : k === SIN_GRUPO ? 1 : 0);
                return peso(a) - peso(b) || String(a).localeCompare(String(b), "es");
            });
            return claves.map((k) => ({ clave: k, nombre: nombreDeGrupo(k), cuentas: mapa.get(k) }));
        }

        function abrirGrupo(clave) {
            irA("cuentas");
            grupoAbierto = clave;
            cuentasMostradas = CUENTAS_POR_PAGINA;
            document.getElementById("user-search").value = "";
            document.getElementById("role-filter").value = "";
            pintarCuentas();
            document.getElementById("users-panel").scrollIntoView({ behavior: "smooth", block: "start" });
        }

        function volverAGrupos() {
            grupoAbierto = null;
            marcados.clear();
            document.getElementById("user-search").value = "";
            document.getElementById("role-filter").value = "";
            pintarCuentas();
            pintarBarraDeLote();
        }

        /* Sumarle un profesor a TODO un grupo de una vez, desde su ficha. Es la
         * operación que de verdad se hace al empezar el año ("todo 7° B también
         * al profesor nuevo"), y antes pedía marcar el grupo entero y bajar a la
         * barra de lote. Va en modo "agregar": suma, no reemplaza — quitarle un
         * profesor a alguien sin querer es el error caro acá.
         */
        async function agregarProfesorAlGrupo(grupo, teacherId, selectEl) {
            const alumnos = grupo.cuentas.filter((u) => u.role === "alumno").map((u) => u.id);
            if (!alumnos.length || !teacherId) return;
            selectEl.disabled = true;
            try {
                await callAdmin("assign_bulk", { target_ids: alumnos, teacher_id: teacherId, modo: "agregar" });
                await loadUsers();
            } catch (err) {
                Avisos.avisar("No se pudo asignar: " + err.message, { tipo: "error" });
            } finally {
                selectEl.disabled = false;
                selectEl.value = "";
            }
        }

        function renderFichasDeGrupo() {
            const caja = document.getElementById("grupos-fichas");
            caja.innerHTML = "";
            const teachers = allUsers.filter((u) => u.role === "profesor");
            const porId = new Map(teachers.map((t) => [t.id, t]));
            const grupos = gruposDeCuentas();

            if (!grupos.length) {
                caja.innerHTML = '<p class="text-sm text-brand-450 dark:text-brand-350">Todavía no hay ninguna cuenta.</p>';
                return;
            }

            grupos.forEach((g) => {
                const alumnos = g.cuentas.filter((u) => u.role === "alumno");
                const ficha = document.createElement("article");
                ficha.className = "rounded-xl border border-brand-100 dark:border-brand-800 bg-brand-50/60 dark:bg-brand-950/40 p-4 flex flex-col gap-2";

                const titulo = document.createElement("h3");
                titulo.className = "font-serif font-bold text-brand-800 dark:text-white";
                titulo.textContent = g.nombre;
                const cuenta = document.createElement("p");
                cuenta.className = "text-xs text-brand-450 dark:text-brand-350";
                cuenta.textContent = g.clave === EQUIPO
                    ? g.cuentas.length + (g.cuentas.length === 1 ? " cuenta" : " cuentas")
                    : alumnos.length + (alumnos.length === 1 ? " alumno" : " alumnos");
                ficha.append(titulo, cuenta);

                if (g.clave !== EQUIPO) {
                    // Qué profesores llevan este grupo, con cuántos alumnos de él
                    // tiene cada uno: un grupo repartido entre dos profesores se ve
                    // de una, sin abrirlo.
                    const cuantos = new Map();
                    let sinProfesor = 0;
                    alumnos.forEach((u) => {
                        const suyos = profesoresDe(u.id);
                        if (!suyos.length) sinProfesor += 1;
                        suyos.forEach((t) => cuantos.set(t, (cuantos.get(t) || 0) + 1));
                    });
                    const chips = document.createElement("div");
                    chips.className = "flex flex-wrap items-center gap-1";
                    [...cuantos.entries()]
                        .sort((a, b) => b[1] - a[1])
                        .forEach(([tid, n]) => {
                            const chip = document.createElement("span");
                            chip.className = "inline-flex items-center gap-1 rounded-full bg-brand-100 dark:bg-brand-800 px-2 py-0.5 text-xs text-brand-700 dark:text-brand-200";
                            chip.textContent = (porId.has(tid) ? teacherLabel(porId.get(tid)) : "?")
                                + (n < alumnos.length ? ` · ${n}` : "");
                            chips.appendChild(chip);
                        });
                    if (!cuantos.size) {
                        const vacio = document.createElement("span");
                        vacio.className = "text-xs text-brand-450 dark:text-brand-350";
                        vacio.textContent = "Sin ningún profesor asignado";
                        chips.appendChild(vacio);
                    }
                    ficha.appendChild(chips);

                    if (sinProfesor && cuantos.size) {
                        // Un alumno sin profesor no sale en los informes de nadie: que
                        // se vea en la ficha y no solo en el aviso de arriba.
                        const aviso = document.createElement("p");
                        aviso.className = "text-xs text-accent-700 dark:text-accent-400";
                        aviso.textContent = sinProfesor === 1
                            ? "⚠️ 1 sin profesor asignado"
                            : "⚠️ " + sinProfesor + " sin profesor asignado";
                        ficha.appendChild(aviso);
                    }

                    if (alumnos.length && teachers.length) {
                        const sel = document.createElement("select");
                        sel.className = "px-2 py-1.5 rounded-lg bg-white dark:bg-brand-950 border border-brand-200 dark:border-brand-700 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                        sel.setAttribute("aria-label", "Agregar un profesor a todo el grupo " + g.nombre);
                        sel.innerHTML = '<option value="">＋ Agregar profesor a todo el grupo…</option>' +
                            teachers.map((t) => `<option value="${t.id}">${escapeHtml(teacherLabel(t))}</option>`).join("");
                        sel.addEventListener("change", async () => {
                            if (!sel.value) return;
                            const quien = porId.has(sel.value) ? teacherLabel(porId.get(sel.value)) : "ese profesor";
                            if (!(await Avisos.confirmar(`Se SUMA a los profesores que ya tengan: no se le quita ninguno a nadie.`,
                                    { titulo: `¿Agregarle ${quien} a los ${alumnos.length} alumnos de ${g.nombre}?`, aceptar: "Agregar" }))) {
                                sel.value = "";
                                return;
                            }
                            agregarProfesorAlGrupo(g, sel.value, sel);
                        });
                        ficha.appendChild(sel);
                    }
                }

                const ver = document.createElement("button");
                ver.type = "button";
                ver.className = "self-start text-xs font-semibold text-accent-700 dark:text-accent-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                ver.textContent = "Ver las cuentas →";
                ver.addEventListener("click", () => abrirGrupo(g.clave));
                ficha.appendChild(ver);

                caja.appendChild(ficha);
            });
        }

        // Qué se pinta: las fichas, o las cuentas de un grupo / de una búsqueda.
        function hayBusqueda() {
            return !!document.getElementById("user-search").value.trim() || !!document.getElementById("role-filter").value;
        }

        function pintarCuentas() {
            const verCuentas = grupoAbierto !== null || hayBusqueda();
            document.getElementById("grupos-fichas").hidden = verCuentas;
            document.getElementById("users-panel").hidden = !verCuentas;
            if (verCuentas) {
                document.getElementById("users-panel-title").textContent = grupoAbierto !== null
                    ? nombreDeGrupo(grupoAbierto)
                    : "Resultado de la búsqueda";
                renderUsers();
            } else {
                renderFichasDeGrupo();
                pintarResumenCuentas(0, 0);
            }
        }

        // "Ramírez" y "ramirez" tienen que encontrarse: se quitan las tildes.
        function sinTildes(t) {
            return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        }

        function cuentasFiltradas() {
            const texto = sinTildes(document.getElementById("user-search").value.trim());
            const rol = document.getElementById("role-filter").value;
            // Con un grupo abierto se mira SOLO ese grupo; buscando o filtrando por
            // rol se mira todo, que es para lo que sirve buscar.
            const base = (grupoAbierto !== null && !hayBusqueda())
                ? allUsers.filter((u) => claveDeGrupo(u) === grupoAbierto)
                : allUsers;
            return base.filter((u) => {
                if (rol === "admin" && !u.is_admin) return false;
                if (rol === "sin-profesor" && !(u.role === "alumno" && !profesoresDe(u.id).length)) return false;
                if ((rol === "alumno" || rol === "profesor") && u.role !== rol) return false;
                if (!texto) return true;
                return sinTildes(u.full_name).includes(texto)
                    || sinTildes(u.email).includes(texto)
                    || sinTildes(u.grupo).includes(texto);
            });
        }

        function pintarResumenCuentas(mostradas, total) {
            const resumen = document.getElementById("users-summary");
            const masBtn = document.getElementById("users-more");
            const hayFiltro = hayBusqueda();

            // Sin grupo abierto y sin búsqueda, lo que se está viendo son las
            // fichas: el resumen cuenta grupos, no cuentas sueltas.
            if (grupoAbierto === null && !hayFiltro) {
                const grupos = gruposDeCuentas().filter((g) => g.clave !== EQUIPO).length;
                resumen.textContent = allUsers.length
                    ? allUsers.length + (allUsers.length === 1 ? " cuenta" : " cuentas") + " en "
                      + grupos + (grupos === 1 ? " grupo" : " grupos") + ". Abre uno para ver las suyas."
                    : "Todavía no hay ninguna cuenta.";
                masBtn.hidden = true;
                return;
            }
            if (!total) {
                resumen.textContent = hayFiltro
                    ? "Ninguna cuenta coincide con la búsqueda."
                    : "Este grupo no tiene ninguna cuenta.";
                masBtn.hidden = true;
                return;
            }
            const cuantas = total === 1 ? "1 cuenta" : total + " cuentas";
            resumen.textContent = mostradas < total
                ? "Mostrando " + mostradas + " de " + cuantas + (hayFiltro ? " que coinciden." : ".")
                : cuantas + (hayFiltro ? (total === 1 ? " coincide." : " coinciden.") : " en este grupo.");
            masBtn.hidden = mostradas >= total;
        }

        function renderUsers() {
            const body = document.getElementById("users-body");
            body.innerHTML = "";
            const teachers = allUsers.filter((u) => u.role === "profesor");
            const groupBy = document.getElementById("group-by").value;
            const encontradas = cuentasFiltradas();
            const visibles = encontradas.slice(0, cuentasMostradas);

            if (!visibles.length) {
                const tr = document.createElement("tr");
                const td = document.createElement("td");
                td.colSpan = 7;
                td.className = "py-6 text-center text-brand-450 dark:text-brand-350";
                td.textContent = allUsers.length
                    ? "Ninguna cuenta coincide con la búsqueda."
                    : "Todavía no hay ninguna cuenta.";
                tr.appendChild(td); body.appendChild(tr);
                pintarResumenCuentas(0, encontradas.length);
                return;
            }

            if (groupBy === "none") {
                visibles.forEach((u) => body.appendChild(renderRow(u, teachers)));
                pintarResumenCuentas(visibles.length, encontradas.length);
                return;
            }

            const teachersById = new Map(teachers.map((t) => [t.id, t]));
            function keyFor(u) {
                if (groupBy === "grupo") return u.grupo || "(sin grupo)";
                // groupBy === "teacher"
                if (u.role === "profesor") return `👑 ${teacherLabel(u)}`;
                // Con varios profesores hay que elegir uno para agrupar: se usa el
                // principal, que es el que la base guarda en profiles.teacher_id.
                if (u.teacher_id && teachersById.has(u.teacher_id)) {
                    const otros = profesoresDe(u.id).length - 1;
                    return teacherLabel(teachersById.get(u.teacher_id)) + (otros > 0 ? " (+ otros profesores)" : "");
                }
                return "(sin profesor asignado)";
            }
            /* Los grupos se arman sobre TODO lo que coincide, no sobre las 50 que
               se están pintando: si no, un 7° B de 400 alumnos diría "· 50" y su
               botón "marcar los 50" marcaría cincuenta de cuatrocientos, sin
               avisar. Y marcar el grupo entero de una vez es justamente para lo
               que existe ("todo 7° B al profesor nuevo"). Se pintan solo las
               filas visibles, pero el encabezado cuenta y marca el grupo
               completo. */
            const groups = new Map();
            encontradas.forEach((u) => {
                const k = keyFor(u);
                if (!groups.has(k)) groups.set(k, []);
                groups.get(k).push(u);
            });
            const aLaVista = new Set(visibles.map((u) => u.id));
            const sortedKeys = [...groups.keys()].sort((a, b) => a.localeCompare(b, "es"));
            sortedKeys.forEach((k) => {
                const filas = groups.get(k);
                const pintables = filas.filter((u) => aLaVista.has(u.id));
                if (!pintables.length) return;   // este grupo cae entero en las páginas que todavía no se piden
                body.appendChild(groupHeaderRow(k, filas.length, filas.filter((u) => u.role === "alumno")));
                pintables.forEach((u) => body.appendChild(renderRow(u, teachers)));
            });
            pintarResumenCuentas(visibles.length, encontradas.length);
        }

        // Al cambiar el filtro se vuelve a empezar por la primera página: si no,
        // una búsqueda con 3 resultados heredaría el "Ver más" de la anterior.
        function refiltrarCuentas() {
            cuentasMostradas = CUENTAS_POR_PAGINA;
            pintarCuentas();
        }

        /* ================= Asignar alumnos a un profesor ==================
         *
         * Qué profesores tiene cada alumno (tabla profile_teachers) es lo que
         * decide qué ve cada profesor: sus alumnos y nadie más, en Informes, en
         * la clase en vivo y en los retos. Eso lo hace cumplir la base de datos
         * con RLS; acá solo se decide. Un alumno puede tener VARIOS profesores
         * y entonces los dos lo ven; profiles.teacher_id se quedó solo con el
         * papel de "profesor principal" (el que viene preseleccionado cuando el
         * alumno entra a clase) y lo mantiene solo un trigger de esa tabla.
         *
         * La asignación en lote existe porque así se reparte de verdad: "todo
         * 7° B al profesor nuevo", no alumno por alumno. Su modo decide si el
         * profesor se suma a los que ya tienen, si los reemplaza a todos, o si
         * se les quita.
         */
        const marcados = new Set();

        function pintarBarraDeLote() {
            const barra = document.getElementById("asignar-lote");
            const cuenta = document.getElementById("asignar-cuenta");
            const n = marcados.size;
            barra.classList.toggle("hidden", n === 0);
            barra.classList.toggle("flex", n > 0);
            cuenta.textContent = n === 1 ? "1 alumno marcado" : n + " alumnos marcados";
            document.getElementById("asignar-msg").textContent = "";
        }

        async function asignarLote() {
            const btn = document.getElementById("asignar-btn");
            const msg = document.getElementById("asignar-msg");
            const teacher_id = document.getElementById("asignar-profesor").value || null;
            const modo = document.getElementById("asignar-modo").value;
            const ids = [...marcados];
            if (!ids.length) return;
            btn.disabled = true; msg.textContent = "Asignando…";
            msg.className = "text-xs text-brand-500 dark:text-brand-300";
            try {
                const r = await callAdmin("assign_bulk", { target_ids: ids, teacher_id, modo });
                marcados.clear();
                await loadUsers();
                pintarBarraDeLote();
                const donde = modo === "quitar" ? " (se les quitó ese profesor)"
                    : !teacher_id ? " (quedaron sin ningún profesor)"
                    : modo === "reemplazar" ? " (ahora es su único profesor)"
                    : "";
                msg.textContent = r.asignados + (r.asignados === 1 ? " alumno cambiado" : " alumnos cambiados") + donde + ".";
                msg.className = "text-xs text-green-600 dark:text-green-400";
            } catch (err) {
                msg.textContent = err.message;
                msg.className = "text-xs text-red-600 dark:text-red-400";
            } finally {
                btn.disabled = false;
            }
        }

        /* ================= Cupo de invitaciones =================
         *
         * Cuántos alumnos nuevos puede invitar cada profesor por su cuenta desde
         * la Academia. El descuento lo hace la función create-student al invitar,
         * no el navegador: acá solo se fija el techo y se puede reiniciar el
         * contador. Quien administra no tiene tope.
         */
        function renderProfesores() {
            const body = document.getElementById("profesores-body");
            body.innerHTML = "";
            const profes = allUsers.filter((u) => u.role === "profesor")
                .sort((a, b) => teacherLabel(a).localeCompare(teacherLabel(b), "es"));
            // Cuenta TODOS los alumnos de cada profesor, no solo aquellos de los
            // que es el principal: un alumno compartido suma para los dos.
            const porProfe = new Map();
            profesoresPorAlumno.forEach((profes) => {
                profes.forEach((t) => porProfe.set(t, (porProfe.get(t) || 0) + 1));
            });

            profes.forEach((p) => {
                const tr = document.createElement("tr");
                tr.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0 align-middle";

                const tdNombre = document.createElement("td");
                tdNombre.className = "py-2 pr-3 font-medium text-brand-700 dark:text-brand-200";
                tdNombre.textContent = teacherLabel(p) + (p.is_admin ? " 👑" : "");
                tr.appendChild(tdNombre);

                const tdAlumnos = document.createElement("td");
                tdAlumnos.className = "py-2 pr-3 text-right text-brand-600 dark:text-brand-300";
                tdAlumnos.textContent = porProfe.get(p.id) || 0;
                tr.appendChild(tdAlumnos);

                /* Quién lo tiene a cargo: sus supervisores (supervisores_de()) y
                   quién lo coordina. Si nadie, se dice: nadie revisa sus clases. */
                const tdCargo = document.createElement("td");
                tdCargo.className = "py-2 pr-3 text-xs";
                tdCargo.dataset.cargo = p.id;
                if (p.is_admin || p.es_supervisor) {
                    tdCargo.className += " text-brand-450 dark:text-brand-350";
                    tdCargo.textContent = "—";
                } else if (!cobertura) {
                    tdCargo.className += " text-brand-450 dark:text-brand-350";
                    tdCargo.textContent = revisando ? "Revisando…" : "No se pudo revisar";
                } else {
                    const nombreDe = (id) => { const u = allUsers.find((x) => x.id === id); return u ? teacherLabel(u) : "?"; };
                    const sups = (cobertura.supervisoresDe.get(p.id) || []).map(nombreDe);
                    const coords = [];
                    coordinadosPor.forEach((lista, c) => {
                        const cu = allUsers.find((x) => x.id === c);
                        if (cu && cu.es_coordinador && lista.includes(p.id)) coords.push(teacherLabel(cu));
                    });
                    if (!sups.length && !coords.length) {
                        tdCargo.className += " font-semibold text-accent-700 dark:text-accent-400";
                        tdCargo.textContent = "⚠️ Nadie lo supervisa ni coordina";
                    } else {
                        tdCargo.className += " text-brand-600 dark:text-brand-300";
                        tdCargo.textContent = [sups.length ? "Supervisa: " + sups.join(", ") : "", coords.length ? "Coordina: " + coords.join(", ") : ""].filter(Boolean).join(" · ");
                    }
                }
                tr.appendChild(tdCargo);

                // Coordinar es un añadido al rol de profesor, no un rol aparte:
                // así "todos los permisos de profesor" queda garantizado sin
                // tener que revisar una por una las 23 comprobaciones de
                // role === "profesor" que hay en el sitio.
                const tdCoord = document.createElement("td");
                tdCoord.className = "py-2 pr-3";
                const coord = document.createElement("input");
                coord.type = "checkbox";
                coord.checked = !!p.es_coordinador;
                coord.className = "rounded border-brand-300 text-accent-500 focus:ring-accent-400";
                coord.setAttribute("aria-label", "Coordina: " + teacherLabel(p));
                coord.addEventListener("change", async () => {
                    const antes = !coord.checked;
                    const { error } = await sb.rpc("marcar_coordinador", { p_profesor: p.id, p_valor: coord.checked });
                    if (error) { Avisos.avisar("No se pudo cambiar: " + error.message, { tipo: "error" }); coord.checked = antes; return; }
                    p.es_coordinador = coord.checked;
                    revisarPendientes();
                });
                tdCoord.appendChild(coord);
                tr.appendChild(tdCoord);

                /* A QUIÉN COORDINA. Esto es lo que le da alcance: sin ningún
                   profesor puesto, quien coordina solo ve a sus propios
                   alumnos —y no tiene forma de saber por qué, salvo por la
                   franja que se lo dice en su panel—. Se manda la lista
                   COMPLETA, como set_teachers y equipo_set_alumnos: lo que no
                   esté, se quita. */
                const tdCoordA = document.createElement("td");
                tdCoordA.className = "py-2 pr-3";
                if (p.es_coordinador) {
                    const puestos = coordinadosPor.get(p.id) || [];
                    const otros = profes.filter((x) => x.id !== p.id);
                    tdCoordA.appendChild(renderEquipoTags(puestos, otros, async (lista) => {
                        const { error } = await sb.rpc("set_profesores_del_coordinador",
                                                       { p_coordinador: p.id, p_profesores: lista });
                        if (error) { Avisos.avisar("No se pudo guardar: " + error.message, { tipo: "error" }); return; }
                        coordinadosPor.set(p.id, lista);
                        renderProfesores();
                        revisarPendientes();
                    }, "la coordinación de " + teacherLabel(p)));
                    // Lo que abarca su coordinación y a quién llamar.
                    const f = filasDeMando().coordinadores.find((x) => x.persona.id === p.id);
                    const abarca = document.createElement("p");
                    abarca.className = "text-xs mt-1 " + (f && f.vacio ? "font-semibold text-accent-700 dark:text-accent-400" : "text-brand-500 dark:text-brand-300");
                    abarca.dataset.abarca = p.id;
                    abarca.textContent = !f ? "" : f.vacio
                        ? "⚠️ No coordina a ningún profesor: solo ve a sus propios alumnos."
                        : `${f.alumnos} alumno${f.alumnos === 1 ? "" : "s"} (suyos y de ellos)` + (f.inactivos === null ? "" : `; ${f.inactivos} ${f.inactivos === 1 ? "lleva" : "llevan"} 4 días o más sin entrenar`);
                    tdCoordA.appendChild(abarca);
                } else {
                    const sin = document.createElement("span");
                    sin.className = "text-xs text-brand-450 dark:text-brand-350";
                    // Sin la marca, la columna no tendría sentido: se dice en
                    // vez de dejar un selector que no va a servir de nada.
                    sin.textContent = "—";
                    tdCoordA.appendChild(sin);
                }
                tr.appendChild(tdCoordA);

                const tdCupo = document.createElement("td");
                tdCupo.className = "py-2 pr-3";
                if (p.is_admin) {
                    const sin = document.createElement("span");
                    sin.className = "text-xs text-brand-450 dark:text-brand-350";
                    sin.textContent = "sin tope";
                    tdCupo.appendChild(sin);
                } else {
                    const input = document.createElement("input");
                    input.type = "number"; input.min = "0"; input.max = "1000"; input.step = "1";
                    input.value = p.invitaciones_max ?? 0;
                    input.className = "w-24 px-2 py-1 rounded bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                    input.setAttribute("aria-label", "Cupo de invitaciones de " + teacherLabel(p));
                    input.addEventListener("change", async () => {
                        const antes = p.invitaciones_max ?? 0;
                        try {
                            await callAdmin("update", { target_id: p.id, invitaciones_max: Number(input.value) });
                            p.invitaciones_max = Number(input.value);
                            renderProfesores();
                        } catch (err) {
                            Avisos.avisar("No se pudo guardar el cupo: " + err.message, { tipo: "error" });
                            input.value = antes;
                        }
                    });
                    tdCupo.appendChild(input);
                }
                tr.appendChild(tdCupo);

                const tdUsadas = document.createElement("td");
                tdUsadas.className = "py-2 pr-3 text-brand-600 dark:text-brand-300";
                if (p.is_admin) {
                    tdUsadas.textContent = "—";
                } else {
                    const usadas = p.invitaciones_usadas ?? 0;
                    const max = p.invitaciones_max ?? 0;
                    const restantes = Math.max(max - usadas, 0);
                    tdUsadas.textContent = usadas + " de " + max;
                    const nota = document.createElement("span");
                    nota.className = restantes === 0
                        ? "ml-2 text-xs font-semibold text-accent-700 dark:text-accent-400"
                        : "ml-2 text-xs text-brand-450 dark:text-brand-350";
                    nota.textContent = restantes === 0 ? "· sin invitaciones" : "· le quedan " + restantes;
                    tdUsadas.appendChild(nota);
                }
                tr.appendChild(tdUsadas);

                const tdAcc = document.createElement("td");
                tdAcc.className = "py-2 text-right";
                if (!p.is_admin) {
                    const reiniciar = document.createElement("button");
                    reiniciar.type = "button";
                    reiniciar.className = "text-xs font-semibold text-brand-600 dark:text-brand-300 underline hover:text-accent-700 dark:hover:text-accent-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                    reiniciar.textContent = "Reiniciar contador";
                    reiniciar.addEventListener("click", async () => {
                        if (!(await Avisos.confirmar("Vuelve a tener su cupo completo.", { titulo: "¿Poner en cero las invitaciones usadas de " + teacherLabel(p) + "?", aceptar: "Poner en cero" }))) return;
                        try {
                            await callAdmin("update", { target_id: p.id, reset_invitaciones: true });
                            p.invitaciones_usadas = 0;
                            renderProfesores();
                        } catch (err) {
                            Avisos.avisar("No se pudo reiniciar: " + err.message, { tipo: "error" });
                        }
                    });
                    tdAcc.appendChild(reiniciar);
                }
                tr.appendChild(tdAcc);
                body.appendChild(tr);
            });

            if (!profes.length) {
                body.innerHTML = '<tr><td colspan="8" class="py-4 text-brand-450 dark:text-brand-350">Todavía no hay ninguna cuenta con rol de profesor.</td></tr>';
            }

            // Un alumno sin profesor no aparece en los informes de nadie: conviene
            // que salte a la vista en vez de quedarse perdido en la lista.
            const sueltos = allUsers.filter((u) => u.role === "alumno" && !profesoresDe(u.id).length).length;
            // El número va también en «Lo urgente» (y en su marca del menú).
            const aviso = document.getElementById("sin-profesor-aviso");
            aviso.classList.toggle("hidden", sueltos === 0);
            if (sueltos) {
                aviso.textContent = sueltos === 1
                    ? "⚠️ Hay 1 alumno sin profesor asignado: no aparece en los informes de nadie. "
                    : "⚠️ Hay " + sueltos + " alumnos sin profesor asignado: no aparecen en los informes de nadie. ";
                // Un aviso que dice "búscalos abajo" obliga a saber dónde. Este los
                // deja a la vista de un clic, con el filtro ya puesto.
                const ver = document.createElement("button");
                ver.type = "button";
                ver.className = "font-semibold underline hover:text-accent-700 dark:hover:text-accent-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                ver.textContent = sueltos === 1 ? "Ver cuál es" : "Ver cuáles son";
                ver.addEventListener("click", () => {
                    irA("cuentas");
                    grupoAbierto = null;
                    document.getElementById("user-search").value = "";
                    document.getElementById("role-filter").value = "sin-profesor";
                    refiltrarCuentas();
                    document.getElementById("users-panel").scrollIntoView({ behavior: "smooth", block: "start" });
                });
                aviso.appendChild(ver);
            }
        }

        /* ================= Equipos =================
         *
         * Igual que profesoresPorAlumno, la verdad está en dos tablas puente
         * (equipo_alumnos, equipo_entrenadores), no en una columna. Un alumno
         * puede estar en varios equipos y un equipo puede tener cualquier
         * cantidad de entrenadores: por eso cada equipo guarda su propia
         * lista de ids, como profesoresPorAlumno guarda la lista de un
         * alumno.
         */
        /* ================= Supervisores =================
           La lista de cuentas de cada supervisor se manda COMPLETA a
           set_cuentas_del_supervisor(), que la deja exactamente así (la regla
           de set_teachers). Por eso sumar un grupo manda la UNIÓN: mandar solo
           el grupo le quitaría todo lo anterior sin que nadie lo pidiera. */
        let cuentasPorSupervisor = new Map();      // supervisor_id -> [persona_id…]

        async function loadSupervisores() {
            try {
                const filas = await traerTodo(() => sb.from("supervisor_cuentas").select("supervisor_id, persona_id"));
                cuentasPorSupervisor = new Map();
                filas.forEach((r) => {
                    if (!cuentasPorSupervisor.has(r.supervisor_id)) cuentasPorSupervisor.set(r.supervisor_id, []);
                    cuentasPorSupervisor.get(r.supervisor_id).push(r.persona_id);
                });
            } catch (err) {
                document.getElementById("sup-lista").innerHTML = '<p class="text-xs text-red-600 dark:text-red-400">No se pudieron cargar los supervisores: ' + escapeHtml(err.message || err) + '</p>';
                return;
            }
            renderSupervisores();
        }

        function avisoSup(texto, error) {
            const msg = document.getElementById("sup-msg");
            msg.textContent = texto;
            msg.className = "text-xs " + (error ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400");
        }

        async function guardarCuentasSup(sup, lista, frase) {
            const unicos = [...new Set(lista)];
            const { data, error } = await sb.rpc("set_cuentas_del_supervisor", { p_supervisor: sup.id, p_cuentas: unicos });
            if (error) { avisoSup("No se pudo guardar: " + error.message, true); return; }
            cuentasPorSupervisor.set(sup.id, unicos);
            renderSupervisores();
            revisarPendientes();
            avisoSup(frase || ("Guardado: " + teacherLabel(sup) + " tiene " + data + " cuenta" + (data === 1 ? "" : "s") + " a su cargo."));
        }

        function renderSupervisores() {
            const caja = document.getElementById("sup-lista");
            caja.innerHTML = "";
            const supervisores = allUsers.filter((u) => u.es_supervisor)
                .sort((a, b) => teacherLabel(a).localeCompare(teacherLabel(b), "es"));
            document.getElementById("sup-vacio").classList.toggle("hidden", supervisores.length > 0);

            const nuevo = document.getElementById("sup-nuevo");
            const candidatos = allUsers.filter((u) => u.role === "profesor" && !u.es_supervisor && !u.is_admin)
                .sort((a, b) => teacherLabel(a).localeCompare(teacherLabel(b), "es"));
            nuevo.innerHTML = '<option value="">— Elige un profesor —</option>' +
                candidatos.map((u) => `<option value="${u.id}">${escapeHtml(teacherLabel(u))}</option>`).join("");
            nuevo.onchange = async () => {
                const id = nuevo.value;
                if (!id) return;
                const { error } = await sb.rpc("marcar_supervisor", { p_persona: id, p_valor: true });
                if (error) { avisoSup("No se pudo nombrar: " + error.message, true); return; }
                const u = allUsers.find((x) => x.id === id);
                if (u) u.es_supervisor = true;
                renderSupervisores();
                revisarPendientes();
                avisoSup((u ? teacherLabel(u) : "La cuenta") + " ya supervisa. Ahora asígnale sus cuentas.");
            };

            const asignables = allUsers.filter((u) => !u.is_admin)
                .sort((a, b) => teacherLabel(a).localeCompare(teacherLabel(b), "es"));
            const porId = new Map(allUsers.map((u) => [u.id, u]));
            const grupos = [...new Set(allUsers.filter((u) => u.role === "alumno" && u.grupo).map((u) => u.grupo))]
                .sort((a, b) => a.localeCompare(b, "es"));

            supervisores.forEach((sup) => {
                const puestos = cuentasPorSupervisor.get(sup.id) || [];
                const card = document.createElement("div");
                card.className = "rounded-xl border border-brand-100 dark:border-brand-800 p-4";

                const cab = document.createElement("div");
                cab.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
                const nombre = document.createElement("h3");
                nombre.className = "font-serif font-bold text-brand-800 dark:text-white";
                nombre.textContent = teacherLabel(sup);
                const nAlum = puestos.filter((id) => porId.get(id)?.role === "alumno").length;
                const nProf = puestos.filter((id) => porId.get(id)?.role === "profesor").length;
                const resumen = document.createElement("span");
                resumen.className = "text-xs text-brand-500 dark:text-brand-300";
                resumen.textContent = `${nAlum} alumno${nAlum === 1 ? "" : "s"} y ${nProf} profesor${nProf === 1 ? "" : "es"} asignados a mano`;
                /* Lo que de verdad cubre (supervisores_de(): lo asignado a mano
                   y lo que llega por la academia) y a quién llamar. Antes esto
                   vivía en otra sección, «Quién cubre a quién», que repetía la
                   lista de supervisores. */
                const f = filasDeMando().supervisores.find((x) => x.persona.id === sup.id);
                const cubre = document.createElement("p");
                cubre.className = "w-full text-sm " + (f && f.vacio ? "font-semibold text-accent-700 dark:text-accent-400" : "text-brand-700 dark:text-brand-200");
                cubre.dataset.cubre = sup.id;
                if (!f || f.profes === null) {
                    cubre.textContent = cobertura === null && !revisando ? "No se pudo revisar a quién cubre." : "Revisando a quién cubre…";
                } else if (f.vacio) {
                    cubre.textContent = "⚠️ No tiene a nadie a cargo: su panel sale vacío.";
                } else {
                    cubre.textContent = `Cubre ${f.profes} profesor${f.profes === 1 ? "" : "es"} y ${f.alumnos} alumno${f.alumnos === 1 ? "" : "s"}`
                        + (f.inactivos === null ? "." : `; ${f.inactivos} ${f.inactivos === 1 ? "lleva" : "llevan"} 4 días o más sin entrenar.`);
                }
                const quitar = document.createElement("button");
                quitar.type = "button";
                quitar.className = "text-xs text-brand-500 dark:text-brand-300 hover:text-red-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                quitar.textContent = "Quitar la marca de supervisor";
                quitar.addEventListener("click", async () => {
                    if (!(await Avisos.confirmar("Sus cuentas asignadas se vacían también.", { titulo: "¿Quitarle la marca de supervisor a " + teacherLabel(sup) + "?", aceptar: "Quitar la marca", peligro: true }))) return;
                    if (puestos.length) {
                        const r = await sb.rpc("set_cuentas_del_supervisor", { p_supervisor: sup.id, p_cuentas: [] });
                        if (r.error) { avisoSup("No se pudo: " + r.error.message, true); return; }
                    }
                    const { error } = await sb.rpc("marcar_supervisor", { p_persona: sup.id, p_valor: false });
                    if (error) { avisoSup("No se pudo: " + error.message, true); return; }
                    sup.es_supervisor = false;
                    cuentasPorSupervisor.delete(sup.id);
                    renderSupervisores();
                    revisarPendientes();
                    avisoSup(teacherLabel(sup) + " ya no supervisa.");
                });
                const izq = document.createElement("div");
                izq.className = "flex flex-wrap items-baseline gap-3";
                izq.append(nombre, resumen);
                cab.append(izq, quitar, cubre);

                // Sumar un grupo entero: la unión con lo que ya tiene.
                const filaGrupo = document.createElement("div");
                filaGrupo.className = "flex flex-wrap items-center gap-2 mb-3";
                const lblG = document.createElement("label");
                lblG.className = "text-xs font-semibold text-brand-500 dark:text-brand-300";
                lblG.textContent = "Sumar un grupo entero:";
                const selG = document.createElement("select");
                selG.className = "px-2 py-1 rounded bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 text-xs";
                selG.id = "sup-grupo-" + sup.id;
                lblG.setAttribute("for", selG.id);
                selG.innerHTML = '<option value="">— un grupo —</option>' +
                    grupos.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)} (${allUsers.filter((u) => u.role === "alumno" && u.grupo === g).length})</option>`).join("");
                selG.addEventListener("change", () => {
                    const g = selG.value;
                    if (!g) return;
                    const delGrupo = allUsers.filter((u) => u.role === "alumno" && u.grupo === g).map((u) => u.id);
                    const nuevos = delGrupo.filter((id) => !puestos.includes(id));
                    if (!nuevos.length) { avisoSup("Todo el grupo " + g + " ya estaba a su cargo."); selG.value = ""; return; }
                    guardarCuentasSup(sup, puestos.concat(nuevos),
                        `Entraron ${nuevos.length} alumno${nuevos.length === 1 ? "" : "s"} del grupo ${g} a cargo de ${teacherLabel(sup)}.`);
                });
                filaGrupo.append(lblG, selG);

                // Las cuentas una por una, plegadas: pueden ser cientos.
                const det = document.createElement("details");
                const sum = document.createElement("summary");
                sum.className = "cursor-pointer text-xs font-semibold text-accent-700 dark:text-accent-400";
                sum.textContent = `Ver y editar las ${puestos.length} cuenta${puestos.length === 1 ? "" : "s"} una por una`;
                det.appendChild(sum);
                const dentro = document.createElement("div");
                dentro.className = "mt-2";
                dentro.appendChild(renderEquipoTags(puestos, asignables.filter((u) => u.id !== sup.id),
                    (lista) => guardarCuentasSup(sup, lista), "lo que supervisa " + teacherLabel(sup)));
                det.appendChild(dentro);

                card.append(cab, filaGrupo, det);
                caja.appendChild(card);
            });
        }

        let allEquipos = [];                       // [{id, nombre}…]
        let alumnosPorEquipo = new Map();           // id de equipo -> [id de alumno…]
        let entrenadoresPorEquipo = new Map();      // id de equipo -> [id de entrenador…]
        let subgruposAlaVista = [];                 // [{id, nombre, profesor, alumnos:[…]}…]
        let avisoDelLote = new Map();               // id de equipo -> qué pasó al volcar

        // Misma idea que renderProfesoresCelda (una etiqueta por cuenta, con su
        // ✕ para quitarla, y un selector al final para sumar otra) pero para
        // los dos lados de un equipo — se deja aparte en vez de generalizar
        // renderProfesoresCelda para no arriesgar ese camino ya probado.
        function renderEquipoTags(puestos, opciones, guardar, ariaBase) {
            const caja = document.createElement("div");
            caja.className = "flex flex-wrap items-center gap-1";
            const porId = new Map(opciones.map((o) => [o.id, o]));

            puestos.forEach((id) => {
                const chip = document.createElement("span");
                chip.className = "inline-flex items-center gap-1 rounded-full bg-brand-100 dark:bg-brand-800 px-2 py-0.5 text-xs text-brand-700 dark:text-brand-200";
                chip.append(document.createTextNode(porId.has(id) ? teacherLabel(porId.get(id)) : "?"));
                const quitar = document.createElement("button");
                quitar.type = "button";
                quitar.className = "text-brand-500 dark:text-brand-300 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                quitar.textContent = "✕";
                quitar.setAttribute("aria-label", "Quitar a " + (porId.has(id) ? teacherLabel(porId.get(id)) : "esta cuenta") + " de " + ariaBase);
                quitar.addEventListener("click", () => guardar(puestos.filter((x) => x !== id)));
                chip.appendChild(quitar);
                caja.appendChild(chip);
            });

            const libres = opciones.filter((o) => !puestos.includes(o.id));
            if (libres.length) {
                const sel = document.createElement("select");
                sel.className = "px-2 py-1 rounded bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 text-xs max-w-[12rem]";
                sel.setAttribute("aria-label", "Agregar a " + ariaBase);
                sel.innerHTML = '<option value="">' + (puestos.length ? "＋ otro…" : "— Ninguno —") + "</option>" +
                    libres.map((o) => `<option value="${o.id}">${escapeHtml(teacherLabel(o))}</option>`).join("");
                sel.addEventListener("change", () => { if (sel.value) guardar(puestos.concat([sel.value])); });
                caja.appendChild(sel);
            } else if (!puestos.length) {
                const vacio = document.createElement("span");
                vacio.className = "text-xs text-brand-450 dark:text-brand-350";
                vacio.textContent = "—";
                caja.appendChild(vacio);
            }
            return caja;
        }

        function renderEquipos() {
            const caja = document.getElementById("equipos-lista");
            caja.innerHTML = "";
            document.getElementById("equipos-vacio").classList.toggle("hidden", allEquipos.length > 0);

            const profesores = allUsers.filter((u) => u.role === "profesor")
                .sort((a, b) => teacherLabel(a).localeCompare(teacherLabel(b), "es"));
            const alumnos = allUsers.filter((u) => u.role === "alumno")
                .sort((a, b) => teacherLabel(a).localeCompare(teacherLabel(b), "es"));

            allEquipos.forEach((eq) => {
                const card = document.createElement("div");
                card.className = "rounded-xl border border-brand-100 dark:border-brand-800 p-4";

                const encabezado = document.createElement("div");
                encabezado.className = "flex flex-wrap items-center gap-3 mb-3";

                const nombreInput = document.createElement("input");
                nombreInput.type = "text";
                nombreInput.value = eq.nombre;
                nombreInput.setAttribute("aria-label", "Nombre del equipo");
                nombreInput.className = "font-serif font-bold text-brand-800 dark:text-white bg-transparent border border-transparent hover:border-brand-200 dark:hover:border-brand-700 focus:border-accent-500 outline-none rounded px-2 py-1 text-sm flex-1 min-w-[10rem]";
                nombreInput.addEventListener("change", async () => {
                    const nuevo = nombreInput.value.trim();
                    if (!nuevo) { nombreInput.value = eq.nombre; return; }
                    try {
                        await callAdmin("equipo_rename", { equipo_id: eq.id, nombre: nuevo });
                        eq.nombre = nuevo;
                    } catch (err) {
                        Avisos.avisar("No se pudo renombrar el equipo: " + err.message, { tipo: "error" });
                        nombreInput.value = eq.nombre;
                    }
                });

                const borrar = document.createElement("button");
                borrar.type = "button";
                borrar.className = "text-xs text-brand-500 dark:text-brand-300 hover:text-red-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                borrar.textContent = "Borrar equipo";
                borrar.addEventListener("click", async () => {
                    if (!(await Avisos.confirmar(`No borra a sus alumnos ni a sus entrenadores, solo el equipo.`, { titulo: `¿Borrar el equipo «${eq.nombre}»?`, aceptar: "Borrar el equipo", peligro: true }))) return;
                    try {
                        await callAdmin("equipo_delete", { equipo_id: eq.id });
                        await loadEquipos();
                    } catch (err) {
                        Avisos.avisar("No se pudo borrar el equipo: " + err.message, { tipo: "error" });
                    }
                });

                encabezado.append(nombreInput, borrar);

                const filaEntrenadores = document.createElement("div");
                filaEntrenadores.className = "mb-2";
                const etEnt = document.createElement("span");
                etEnt.className = "block text-xs font-semibold text-brand-500 dark:text-brand-300 uppercase tracking-wide mb-1";
                etEnt.textContent = "Entrenadores";
                filaEntrenadores.appendChild(etEnt);
                filaEntrenadores.appendChild(renderEquipoTags(
                    entrenadoresPorEquipo.get(eq.id) || [],
                    profesores,
                    async (lista) => {
                        try {
                            await callAdmin("equipo_set_entrenadores", { equipo_id: eq.id, teacher_ids: lista });
                            entrenadoresPorEquipo.set(eq.id, lista);
                            renderEquipos();
                        } catch (err) {
                            Avisos.avisar("No se pudo cambiar los entrenadores: " + err.message, { tipo: "error" });
                        }
                    },
                    `los entrenadores de ${eq.nombre}`,
                ));

                const filaAlumnos = document.createElement("div");
                const etAl = document.createElement("span");
                etAl.className = "block text-xs font-semibold text-brand-500 dark:text-brand-300 uppercase tracking-wide mb-1";
                etAl.textContent = "Alumnos";
                filaAlumnos.appendChild(etAl);
                filaAlumnos.appendChild(renderEquipoTags(
                    alumnosPorEquipo.get(eq.id) || [],
                    alumnos,
                    async (lista) => {
                        try {
                            await callAdmin("equipo_set_alumnos", { equipo_id: eq.id, alumno_ids: lista });
                            alumnosPorEquipo.set(eq.id, lista);
                            renderEquipos();
                        } catch (err) {
                            Avisos.avisar("No se pudo cambiar los alumnos: " + err.message, { tipo: "error" });
                        }
                    },
                    `los alumnos de ${eq.nombre}`,
                ));

                /* Y el lote, que es lo que hace que armar un equipo no sea una
                   tarde: "todo 7° B" o "los del martes" de una vez. Suma a lo
                   que ya hay — nunca reemplaza. */
                filaAlumnos.appendChild(EquipoVolcar.montar({
                    nombre: eq.nombre,
                    yaEstan: alumnosPorEquipo.get(eq.id) || [],
                    alumnos: alumnos.map((u) => ({ id: u.id, grupo: u.grupo })),
                    subgrupos: subgruposAlaVista,
                    tope: 300,
                    mensaje: avisoDelLote.get(eq.id),
                    guardar: async (lista, dicho) => {
                        await callAdmin("equipo_set_alumnos", { equipo_id: eq.id, alumno_ids: lista });
                        alumnosPorEquipo.set(eq.id, lista);
                        avisoDelLote.set(eq.id, dicho);
                        // La tarjeta se vuelve a pintar entera, como al quitar
                        // una etiqueta: así no hay que acordarse de actualizar
                        // el selector de "sumar otro" con los que acaban de
                        // entrar, que es el descuido que dejaría a un alumno
                        // ofrecido dos veces.
                        renderEquipos();
                    },
                }));

                card.append(encabezado, filaEntrenadores, filaAlumnos);
                caja.appendChild(card);
            });
        }

        async function loadEquipos() {
            let equipos, filasAlumnos, filasEntrenadores;
            try {
                equipos = await traerTodo(() => sb.from("equipos").select("id, nombre").order("nombre", { ascending: true }));
                filasAlumnos = await traerTodo(() => sb.from("equipo_alumnos").select("equipo_id, alumno_id"));
                filasEntrenadores = await traerTodo(() => sb.from("equipo_entrenadores").select("equipo_id, teacher_id"));
                const filasCoord = await traerTodo(() => sb.from("coordinador_profesores").select("coordinador_id, profesor_id"));
                /* Los subgrupos, para poder volcar uno entero dentro de un
                   equipo. Salen de subgrupos_a_la_vista(), que es SECURITY
                   INVOKER: quién ve los de quién lo sigue decidiendo la RLS.
                   Si fallan, los equipos se siguen pudiendo armar a mano —
                   quedarse sin la tarjeta entera por esto sería peor. */
                try {
                    const { data: subs } = await sb.rpc("subgrupos_a_la_vista");
                    subgruposAlaVista = subs || [];
                } catch (_) { subgruposAlaVista = []; }
                coordinadosPor = new Map();
                (filasCoord || []).forEach((r) => {
                    if (!coordinadosPor.has(r.coordinador_id)) coordinadosPor.set(r.coordinador_id, []);
                    coordinadosPor.get(r.coordinador_id).push(r.profesor_id);
                });
                renderProfesores();
            } catch (err) {
                document.getElementById("equipos-lista").innerHTML = '<p class="text-xs text-red-600 dark:text-red-400">No se pudieron cargar los equipos: ' + escapeHtml(err.message || err) + '</p>';
                return;
            }
            allEquipos = equipos || [];
            alumnosPorEquipo = new Map();
            (filasAlumnos || []).forEach((r) => {
                if (!alumnosPorEquipo.has(r.equipo_id)) alumnosPorEquipo.set(r.equipo_id, []);
                alumnosPorEquipo.get(r.equipo_id).push(r.alumno_id);
            });
            entrenadoresPorEquipo = new Map();
            (filasEntrenadores || []).forEach((r) => {
                if (!entrenadoresPorEquipo.has(r.equipo_id)) entrenadoresPorEquipo.set(r.equipo_id, []);
                entrenadoresPorEquipo.get(r.equipo_id).push(r.teacher_id);
            });
            renderEquipos();
        }

        document.getElementById("equipo-create-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const input = document.getElementById("equipo-nombre-nuevo");
            const msg = document.getElementById("equipo-create-msg");
            const nombre = input.value.trim();
            if (!nombre) return;
            msg.textContent = "";
            try {
                await callAdmin("equipo_create", { nombre });
                input.value = "";
                await loadEquipos();
            } catch (err) {
                msg.textContent = err.message;
                msg.className = "text-xs text-red-600 dark:text-red-400";
            }
        });

        function populateTeacherSelect(selectEl, teachers) {
            selectEl.innerHTML = '<option value="">— Sin asignar —</option>' +
                teachers.map((t) => `<option value="${t.id}">${escapeHtml(teacherLabel(t))}</option>`).join("");
        }

        /* PostgREST corta la respuesta a partir de cierta cantidad de filas (mil,
           salvo que se cambie en Settings › API) y NO da ningún error: devuelve
           las primeras y nada más. Esta página se bajaba las cuentas de un solo
           pedido, así que el día que la plataforma pase de mil, el panel de
           administración empezaría a esconder cuentas en silencio —y los
           conteos de alumnos por profesor saldrían mal, calculados sobre un
           pedazo—. Se pide de mil en mil hasta que llega una página corta, la
           misma forma que usa informes.html. */
        async function traerTodo(consulta) {
            const PASO = 1000;
            let desde = 0, todo = [];
            for (;;) {
                const { data, error } = await consulta().range(desde, desde + PASO - 1);
                if (error) throw error;
                todo = todo.concat(data || []);
                if (!data || data.length < PASO) return todo;
                desde += PASO;
            }
        }

        async function loadUsers() {
            const body = document.getElementById("users-body");
            let data, parejas;
            try {
                data = await traerTodo(() => sb.from("profiles").select("*").order("full_name", { ascending: true, nullsFirst: false }));
                // Quién tiene a quién. La RLS ya limita qué filas llegan; quien
                // administra las recibe todas.
                parejas = await traerTodo(() => sb.from("profile_teachers").select("student_id, teacher_id"));
            } catch (err) {
                body.innerHTML = '<tr><td colspan="7" class="py-4 text-brand-450 dark:text-brand-350">No se pudo cargar la lista de cuentas: ' + escapeHtml(err.message || err) + '</td></tr>';
                document.getElementById("users-summary").textContent = "No se pudo cargar la lista de cuentas.";
                return;
            }
            allUsers = data;
            try {
                const { data: dp, error: dpError } = await sb.rpc("personas_con_dos_pasos");
                conDosPasos = new Set(dpError ? [] : (dp || []).map((x) => (typeof x === "string" ? x : Object.values(x)[0])));
            } catch (e) { conDosPasos = new Set(); }
            await cargarCuentasCobro();
            try {
                const vs = await traerTodo(() => sb.from("vision_personas").select("persona_id, vision"));
                visionPorPersona = new Map((vs || []).map((v) => [v.persona_id, v.vision]));
            } catch (e) { visionPorPersona = new Map(); }
            try {
                const es = await traerTodo(() => sb.from("entrenador_ia_personas").select("persona_id"));
                conEntrenadorIA = new Set((es || []).map((x) => x.persona_id));
            } catch (e) { conEntrenadorIA = new Set(); }
            profesoresPorAlumno = new Map();
            (parejas || []).forEach((r) => {
                if (!profesoresPorAlumno.has(r.student_id)) profesoresPorAlumno.set(r.student_id, []);
                profesoresPorAlumno.get(r.student_id).push(r.teacher_id);
            });
            const profes = data.filter((u) => u.role === "profesor");
            populateTeacherSelect(document.getElementById("create-teacher"), profes);
            populateTeacherSelect(document.getElementById("asignar-profesor"), profes);
            // Si alguien marcado ya no está en la lista, se olvida.
            const vivos = new Set(data.map((u) => u.id));
            [...marcados].forEach((id) => { if (!vivos.has(id)) marcados.delete(id); });
            renderProfesores();
            renderEquipos();
            pintarCuentas();
            pintarBarraDeLote();
            pintarInicio();
            refrescarFicha();
            if (window.AdminProyectos) AdminProyectos.pintar();
            if (window.AdminPreparacion) AdminPreparacion.pintar();
            if (window.AdminMateriales) AdminMateriales.pintar();
        }

        document.getElementById("asignar-btn").addEventListener("click", asignarLote);
        document.getElementById("asignar-limpiar").addEventListener("click", () => {
            marcados.clear(); pintarCuentas(); pintarBarraDeLote();
        });

        document.getElementById("group-by").addEventListener("change", renderUsers);
        document.getElementById("volver-grupos").addEventListener("click", volverAGrupos);
        // La búsqueda con un respiro: repintar 50 filas con sus campos editables
        // en cada tecla se siente pesado.
        let buscarTimer = null;
        document.getElementById("user-search").addEventListener("input", (e) => {
            // El buscador está arriba, en todas las secciones: escribir lleva a
            // «Cuentas», que es donde sale lo encontrado.
            // Viniendo de otra sección, el filtro de rol que quedó puesto no se
            // ve: se quita, para que no esconda a nadie sin que se note.
            if (e.target.value.trim() && seccionActual !== "cuentas") {
                document.getElementById("role-filter").value = "";
                irA("cuentas");
            }
            clearTimeout(buscarTimer);
            buscarTimer = setTimeout(refiltrarCuentas, 200);
        });
        document.getElementById("role-filter").addEventListener("change", refiltrarCuentas);
        document.getElementById("users-more").addEventListener("click", () => {
            cuentasMostradas += CUENTAS_POR_PAGINA;
            renderUsers();
        });

        /* «Crear cuenta nueva». Con correo, le llega la invitación con una
           contraseña provisional. Con «Usuario y contraseña», quien administra
           los elige y se los da a la persona: no sale ningún correo (es la
           salida para quien no tiene correo, o no lo abre). Las dos cosas, y la
           fecha de cierre, son solo de estudiante: el usuario de la Academia es
           del dominio sin buzón, y el corte de una cuenta temporal no alcanza a
           quien da clase. Lo decide el servidor; la pantalla solo no las ofrece. */
        const crear = (id) => document.getElementById("create-" + id);

        // El último día que entra, «AAAA-MM-DD» en hora de Costa Rica, o "" sin fecha.
        function ultimoDiaDeValidez() {
            const v = crear("validez").value;
            if (!v) return "";
            if (v === "fecha") return crear("hasta").value || "";
            const hoy = HoraCR.hoy();
            if (v[0] === "d") return HoraCR.sumarDias(hoy, Number(v.slice(1)));
            // n meses: el mismo día del mes, o el último si ese mes es más corto
            // (31 de enero + 1 mes = 28 de febrero, no 3 de marzo).
            const n = Number(v.slice(1));
            const [y, m, d] = hoy.split("-").map(Number);
            const finDeMes = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
            return new Date(Date.UTC(y, m - 1 + n, Math.min(d, finDeMes))).toISOString().slice(0, 10);   // calendario en UTC
        }

        function pintarCrear() {
            const alumno = crear("role").value === "alumno";
            if (!alumno) crear("modo").value = "correo";
            const conUsuario = crear("modo").value === "usuario";
            crear("modo-wrap").hidden = !alumno;
            crear("teacher-wrap").classList.toggle("hidden", !alumno);
            crear("email-wrap").hidden = conUsuario;
            crear("email").required = !conUsuario;
            crear("usuario-wrap").hidden = !conUsuario;
            crear("clave-wrap").hidden = !conUsuario;
            crear("clave").required = conUsuario;
            if (!alumno) crear("validez").value = "";
            crear("validez-wrap").hidden = !alumno;
            const validez = crear("validez").value;
            crear("hasta-wrap").hidden = validez !== "fecha";
            crear("hasta").required = validez === "fecha";
            crear("hasta").min = HoraCR.hoy();
            crear("detalle-wrap").hidden = !validez;
            crear("detalle").required = !!validez;
            const ultimo = ultimoDiaDeValidez();
            const resumen = crear("validez-resumen");
            resumen.hidden = !ultimo;
            if (ultimo) {
                resumen.textContent = "Podrá entrar hasta el " + HoraCR.fecha(ultimo, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
                    + " inclusive. Desde el " + HoraCR.fecha(HoraCR.sumarDias(ultimo, 1), { day: "numeric", month: "long" }) + " la cuenta queda cerrada.";
            }
            if (!crear("btn").disabled) crear("btn").textContent = conUsuario ? "Crear la cuenta" : "Invitar";
            // El usuario que se propone sale del nombre, con la misma regla del servidor
            // (UsuarioAlumno.base); vacío, el servidor arma ese mismo.
            crear("usuario").placeholder = conUsuario ? (window.UsuarioAlumno.base(crear("name").value) || "nombre.apellido") : "";
        }

        ["role", "modo", "validez", "hasta"].forEach((id) => crear(id).addEventListener("change", pintarCrear));
        crear("name").addEventListener("input", pintarCrear);
        crear("clave-proponer").addEventListener("click", () => {
            crear("clave").value = window.ContrasenaAlumno.claveFacil();
            crear("clave").focus();
        });
        pintarCrear();

        // El aviso del final, con texto (nunca HTML: el usuario lo escribió alguien).
        function avisoCrear(lineas, color, copiar) {
            const msg = crear("msg");
            msg.replaceChildren();
            msg.className = "text-xs mt-3 " + color;
            lineas.forEach((t) => { const p = document.createElement("p"); p.textContent = t; msg.append(p); });
            if (copiar) {
                const b = document.createElement("button");
                b.type = "button";
                b.className = "mt-2 px-3 py-1.5 rounded-lg text-xs font-semibold border border-brand-200 dark:border-brand-700 text-brand-700 dark:text-brand-100 hover:border-accent-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                b.textContent = "Copiar usuario y contraseña";
                b.addEventListener("click", async () => {
                    try { await navigator.clipboard.writeText(copiar); b.textContent = "Copiado"; }
                    catch (e) { b.textContent = "No se pudo copiar: cópialo a mano"; }
                });
                msg.append(b);
            }
        }

        crear("form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const btn = crear("btn");
            const role = crear("role").value;
            const conUsuario = role === "alumno" && crear("modo").value === "usuario";
            const full_name = crear("name").value.trim();
            const valida_hasta = role === "alumno" ? ultimoDiaDeValidez() : "";
            const datos = {
                full_name, role,
                grupo: crear("grupo").value.trim(),
                teacher_id: role === "alumno" ? (crear("teacher").value || null) : null,
            };
            if (conUsuario) {
                datos.usuario = crear("usuario").value.trim();
                datos.contrasena = crear("clave").value;
                if (datos.contrasena.length < 8) { avisoCrear(["La contraseña tiene que tener al menos 8 caracteres."], "text-red-600 dark:text-red-400"); crear("clave").focus(); return; }
                if (!datos.usuario && !full_name) { avisoCrear(["Escribe su nombre o su usuario."], "text-red-600 dark:text-red-400"); crear("name").focus(); return; }
            } else {
                datos.email = crear("email").value.trim();
            }
            if (crear("validez").value && role === "alumno") {
                if (!valida_hasta) { avisoCrear(["Elige el último día que entra."], "text-red-600 dark:text-red-400"); crear("hasta").focus(); return; }
                datos.valida_hasta = valida_hasta;
                datos.detalle = crear("detalle").value.trim();
            }
            crear("msg").replaceChildren();
            btn.disabled = true; btn.textContent = conUsuario ? "Creando…" : "Enviando…";
            try {
                const result = await callAdmin("create", datos);
                const cierre = result.vence
                    ? "Se cierra sola: el último día que entra es el " + HoraCR.fecha(valida_hasta) + "."
                    : "";
                if (result.con_contrasena) {
                    const usuario = window.UsuarioAlumno.soloUsuario(result.usuario || result.email);
                    avisoCrear([
                        "Cuenta creada. No salió ningún correo: dale estos datos a la persona.",
                        "Usuario: " + usuario,
                        "Contraseña: " + datos.contrasena,
                        "Entra en ajedrez-integral.com/login.html.",
                        cierre,
                    ].filter(Boolean), "text-green-700 dark:text-green-400",
                    "Usuario: " + usuario + "\nContraseña: " + datos.contrasena + "\nEntra en https://ajedrez-integral.com/login.html");
                } else if (result.correo_enviado === false) {
                    /* La cuenta se crea con una contraseña provisional que solo
                       viaja en el correo: si el correo no salió, nadie la conoce y
                       hay que decirlo ahora, no cuando la persona no pueda entrar. */
                    avisoCrear([`La cuenta de ${result.email} quedó creada, pero el correo con su contraseña provisional no salió. Usa «Reenviar acceso» en su ficha.`, cierre].filter(Boolean), "text-red-600 dark:text-red-400");
                } else {
                    avisoCrear([`Cuenta creada: le llegó a ${result.email} un correo con su usuario y una contraseña provisional.`, cierre].filter(Boolean), "text-green-600 dark:text-green-400");
                }
                if (result.temporal_error) {
                    avisoCrear([`La cuenta de ${result.email} quedó creada y se le mandó la invitación, pero SIN fecha de cierre: ${result.temporal_error}`], "text-red-600 dark:text-red-400");
                }
                /* Crear la cuenta no la suma a ningún paquete: con el acceso
                   exigido, entra y ve todo tapado. Va debajo de lo de arriba,
                   en rojo y con el enlace a Accesos, que es donde se arregla
                   (js/acceso-del-alta.js). */
                const sinAcceso = window.AccesoDelAlta ? await window.AccesoDelAlta.aviso(result, role) : "";
                if (sinAcceso) {
                    const p = document.createElement("p");
                    p.className = "mt-2 font-semibold text-red-600 dark:text-red-400";
                    p.textContent = sinAcceso + " ";
                    const a = document.createElement("a");
                    a.href = "accesos.html";
                    a.className = "underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                    a.textContent = "Ir a Accesos";
                    p.append(a);
                    crear("msg").append(p);
                }
                crear("form").reset();
                pintarCrear();
                loadUsers();
            } catch (err) {
                avisoCrear([err.message], "text-red-600 dark:text-red-400");
            } finally {
                btn.disabled = false;
                pintarCrear();
            }
        });

        async function init() {
            const { data } = await sb.auth.getSession();
            session = data.session;
            if (!session) { window.location.href = "login.html"; return; }
            currentUserId = session.user.id;

            const { data: profile, error } = await sb.from("profiles").select("is_admin, full_name").eq("id", currentUserId).single();
            document.getElementById("loading").classList.add("hidden");

            if (error || !profile?.is_admin) {
                document.getElementById("denied").classList.remove("hidden");
                return;
            }

            pintarSaludo(profile.full_name);
            /* «Ver como» ya no tiene tarjeta acá: está en el selector de arriba
               del panel de la Academia (js/modo-vista.js), que es donde se nota. */
            await loadUsers();
            await loadEquipos();
            await loadSupervisores();
            await loadActualizaciones();
            // Las salas de torneos (js/admin-salas-torneo.js): no se espera, así
            // una Lichess lenta no demora el resto del panel.
            if (window.AdminSalasTorneo) AdminSalasTorneo.iniciar();
            // Los avisos de la organización de una sala (js/admin-sala-anuncios.js).
            if (window.AdminSalaAnuncios) AdminSalaAnuncios.iniciar();
            // A qué profesores se les activa la preparación de rivales
            // (js/admin-preparacion.js). Recibe la lista ya cargada.
            // Los proyectos (js/admin-proyectos.js): fichas por grupo y a quién
            // se le asigna. Recibe la lista de cuentas ya cargada.
            if (window.AdminProyectos) AdminProyectos.iniciar(() => allUsers);
            if (window.AdminPreparacion) AdminPreparacion.iniciar(() => allUsers);
            if (window.AdminMateriales) AdminMateriales.iniciar(() => allUsers);
            if (window.AdminAuditoria) AdminAuditoria.iniciar(() => allUsers);
            document.getElementById("app").classList.remove("hidden");
            irA(seccionDelEnlace() || "inicio", { sinHistoria: true });
            // El número del menú hace falta en cualquier sección en que se entre.
            if (!revisando) revisarPendientes();
        }

        init();
    
/*! rev bfb5bbb0d2d82f9f */
