/* La sala de seminario de arbitraje, en arbitro.html («/arbitro»).

   Lo pidió el dueño (16/11/2026): un espacio para correr el seminario, cerrado
   hasta que el instructor lo abre, donde él decide quién entra. Lo que eligió:
   instructor = administración o un organizador (quien puede dar herramientas);
   entrada = SOLO sala de espera (el árbitro pide, el instructor admite o
   rechaza uno por uno); contenido = las diapositivas del curso, preguntas con
   tiempo y el examen de práctica con su nota.

   Quién ve qué lo decide la base (supabase/migraciones/…_seminario_arbitraje.sql):
   esta página solo pinta. El árbitro que no está admitido no puede leer la
   sala (RLS), y la opción buena de una pregunta no está en la sala hasta que
   el instructor la muestra.

   Dos vistas en la misma sección:
   - Instructor (`arbitros_puedo_dar()` no vacío): abre su sala, elige tema y
     diapositiva (o vuelve a la portada), admite o rechaza, da la palabra,
     lanza preguntas y los casos del Aula (js/arbitro-seminario/ejercicios.js),
     decide si la respuesta se puede cambiar, muestra la respuesta, abre el
     examen y ve las notas.
   - Árbitro: ve las salas abiertas que puede pedir, pide entrar, espera, y ya
     admitido está en la clase: sigue la diapositiva, levanta la mano, contesta
     encima de ella y hace el examen ilustrado. Con «sin distracciones» (lo
     decide el instructor) la sala ocupa toda su ventana.

   Realtime escucha siempre con filtro (por sala o por persona). Las salas que
   se abren se buscan cada 20 s mientras la página está a la vista: no hay una
   columna por la que filtrar «salas nuevas para mí».

   Ver «La sala de seminario de arbitraje» en docs/decisiones/permisos-y-roles.md. */
(function () {
    "use strict";
    const C = window.SEMINARIO_CONTENIDO;
    const $ = (id) => document.getElementById(id);
    const EXAMEN_PREGUNTAS = 25;
    const EXAMEN_MINUTOS = 45;

    let yo = null;          // id de la cuenta
    let soyAdmin = false;   // la sala de administración la da la IA (INSTRUCTOR_IA)
    let caja = null;        // la sección
    let canales = [];
    let sondeo = null;
    const relojes = {};     // una cuenta atrás por cosa: la pregunta y el examen corren a la vez

    function el(tag, clase, texto) {
        const e = document.createElement(tag);
        if (clase) e.className = clase;
        if (texto != null) e.textContent = texto;
        return e;
    }
    function boton(texto, clase, alHacer) {
        const b = el("button", clase || "sem-btn", texto);
        b.type = "button";
        if (alHacer) b.addEventListener("click", alHacer);
        return b;
    }
    function avisar(msg) {
        if (window.Avisos && Avisos.avisar) Avisos.avisar(msg);
    }
    function errorDe(e) { return (e && (e.message || e.error_description)) || String(e); }
    async function rpc(nombre, args) {
        const r = await sb.rpc(nombre, args || {});
        if (r.error) throw r.error;
        return r.data;
    }
    function barajar(n) {
        const a = Array.from({ length: n }, (_, i) => i);
        for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
        return a;
    }
    function soltarCanales() {
        canales.forEach((c) => { try { sb.removeChannel(c); } catch (e) { /* ya cerrado */ } });
        canales = [];
    }
    // Cada escucha escribe su tabla y su filtro a la vista: así las leen
    // verificar-realtime-publicadas.js y verificar-realtime-filtros.js.
    function escuchar(nombre, cambio, alCambiar) {
        const c = sb.channel(nombre)
            .on("postgres_changes", cambio, alCambiar)
            .subscribe();
        canales.push(c);
        return c;
    }

    // ------------------------------------------------------------ contenido
    const TEMAS = [];
    (C && C.modulos || []).forEach((m) => m.temas.forEach((t) => TEMAS.push(Object.assign({ modulo: m.nombre }, t))));
    const temaPorId = (id) => TEMAS.find((t) => t.id === id) || null;
    // Los trazos de la pizarra, solo si son de la diapositiva que se ve.
    const trazosDe = (s) => {
        const pz = s && s.pizarra;
        return pz && (pz.tema || null) === (s.tema || null) && pz.d === s.diapositiva ? pz.trazos : [];
    };

    function pintarTablero(cont, fen, pie, clase) {
        const fig = el("figure", clase || "sem-diagrama");
        const tab = el("div", "example-board sem-tablero");
        fig.appendChild(tab);
        let lectura = "";
        try {
            const juego = new window.Chess(fen);
            if (window.ExampleBoard) window.ExampleBoard.render(tab, juego);
            if (window.BlindNotation) lectura = window.BlindNotation.positionSentence(juego);
        } catch (e) { /* queda la descripción */ }
        const cap = el("figcaption", "sem-pie");
        if (pie) cap.appendChild(el("span", null, pie + " "));
        if (lectura) cap.appendChild(el("span", "sr-only", lectura));
        fig.appendChild(cap);
        cont.appendChild(fig);
    }

    /* El instructor de la sala de administración es «IA Oscar Angulo Cubero»
       (ese nombre lo manda seminario_salas_para_mi): donde sale, sale con su
       avatar, y el avatar va cambiando de pose (js/avatar-profe-oscar.js,
       siempre los dibujos del profe Oscar, sin mirar la academia). Con
       «reducir movimiento» se elige una pose al azar y se queda quieta. */
    const INSTRUCTOR_IA = "IA Oscar Angulo Cubero";
    const POSES = {
        tarjeta: ["hola", "bienvenidos", "arbitro", "presentando", "brazos-cruzados", "reloj-de-ajedrez"],
        cabecera: ["arbitro", "presentando", "atencion", "idea", "reloj-de-ajedrez", "caballo", "a-repasar", "mmm"],
        portada: ["bienvenidos", "presentando", "hola", "arbitro", "tablero-italiana", "clase-en-linea", "ensenando"],
    };
    const quieto = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    function avatarIA(clase, poses) {
        const A = window.AvatarProfeOscar;
        if (!A) return null;
        const lista = poses.map((id) => A.LISTA.find((a) => a.id === id)).filter(Boolean);
        if (!lista.length) return null;
        let i = Math.floor(Math.random() * lista.length);
        const img = el("img", "sem-avatar " + (clase || ""));
        img.decoding = "async";
        img.width = 160; img.height = 480;
        const poner = (a) => { img.src = A.rutaDe("oscar", a.id); img.alt = a.alt; };
        poner(lista[i]);
        if (quieto() || lista.length < 2) return img;
        // Precarga las demás para que el cambio no parpadee.
        lista.forEach((a) => { const p = new Image(); p.src = A.rutaDe("oscar", a.id); });
        const t = setInterval(() => {
            if (!img.isConnected) { clearInterval(t); return; }
            img.classList.add("sem-avatar-sale");
            setTimeout(() => {
                i = (i + 1) % lista.length;
                poner(lista[i]);
                img.classList.remove("sem-avatar-sale");
            }, 350);
        }, 6000);
        return img;
    }
    // «Instructor: …» con el avatar al lado cuando es la IA.
    function lineaInstructor(nombre, extra) {
        const p = el("p", "sem-nota sem-instructor", "Instructor: " + nombre + (extra || ""));
        if (nombre !== INSTRUCTOR_IA) return p;
        const fila = el("div", "sem-con-avatar");
        const img = avatarIA("sem-avatar-chico", POSES.tarjeta);
        if (img) fila.appendChild(img);
        const txt = el("div", "sem-con-avatar-txt");
        txt.appendChild(p);
        fila.appendChild(txt);
        return fila;
    }

    /* Las diapositivas se ven como las láminas del seminario de asesores
       (Formación Ajedrez, herramientas/formacion-laminas.js): 16:9, franja azul
       con la sección arriba y el título grande, y el contenido en tarjetas
       blancas con su ícono. Se dibujan en HTML (no son imágenes) y todo se mide
       en cqw, así que la lámina entera escala con el ancho de la pantalla. */
    function lamina(clase) {
        const art = el("article", "sem-diapositiva sem-lamina" + (clase ? " " + clase : ""));
        const marco = el("div", "sem-l-marco");
        art.appendChild(marco);
        return { art, marco };
    }
    function cabecera(marco, seccion, titulo, extras) {
        const head = el("header", "sem-l-cab");
        const txt = el("div", "sem-l-cab-txt");
        if (seccion) txt.appendChild(el("p", "sem-l-seccion", seccion));
        const h = el("h3", "sem-diap-titulo sem-l-titulo", titulo);
        if (titulo.length > 30) h.classList.add("sem-l-largo");
        txt.appendChild(h);
        head.appendChild(txt);
        if (extras && extras.length) {
            const der = el("div", "sem-l-cab-der");
            extras.forEach((x) => { if (x) der.appendChild(x); });
            head.appendChild(der);
        }
        marco.appendChild(head);
        return head;
    }
    function fila(texto, icono, clase) {
        const f = el("div", "sem-l-fila sem-l-caja" + (clase ? " " + clase : ""));
        const ic = el("span", "sem-l-ic", icono || "");
        ic.setAttribute("aria-hidden", "true");
        f.append(ic, el("p", "sem-l-texto", texto));
        return f;
    }
    // Si el texto no cabe, se achica un poco la letra (nunca de menos del 70 %).
    function ajustar(art) {
        const cuerpo = art.querySelector(".sem-l-cuerpo");
        if (!cuerpo) return;
        let esc = 1;
        art.style.setProperty("--esc", "1");
        // Se mide cada caja contra el cuerpo: lo centrado se sale por arriba
        // y por abajo, y scrollHeight solo ve lo de abajo.
        const pasa = () => {
            const c = cuerpo.getBoundingClientRect();
            return Array.from(cuerpo.querySelectorAll(".sem-l-caja, .sem-l-clave"))
                .some((x) => { const r = x.getBoundingClientRect(); return r.bottom > c.bottom + 1 || r.top < c.top - 1; });
        };
        while (pasa() && esc > 0.7) { esc -= 0.05; art.style.setProperty("--esc", esc.toFixed(2)); }
    }
    function alPintar(art) {
        requestAnimationFrame(() => ajustar(art));
        if (window.ResizeObserver) {
            let ancho = 0;
            new ResizeObserver((e) => {
                const w = Math.round(e[0].contentRect.width);
                if (w && w !== ancho) { ancho = w; ajustar(art); }
            }).observe(art);
        }
        return art;
    }

    // Una diapositiva tal como la ven todos (instructor y árbitros).
    function diapositiva(tema, n, tituloSala, instructor) {
        const d = tema && tema.diapositivas[n];
        if (!d) {
            // Portada, como la primera lámina de cada sesión de asesores.
            const { art, marco } = lamina("sem-l-portada");
            marco.appendChild(el("p", "sem-l-seccion", "Ajedrez Integral · Arbitraje"));
            marco.appendChild(el("h3", "sem-diap-titulo sem-l-portada-titulo", tituloSala || "Seminario de Árbitro FIDE"));
            marco.appendChild(el("p", "sem-l-portada-sub", "En un momento empezamos."));
            const fig = instructor === INSTRUCTOR_IA ? avatarIA("sem-l-portada-avatar", POSES.portada) : null;
            if (fig) {
                marco.appendChild(el("p", "sem-l-portada-instructor", "Instructor: " + INSTRUCTOR_IA));
                marco.appendChild(fig);
                art.classList.add("sem-l-con-avatar");
            } else {
                const deco = el("span", "sem-l-deco", "♞");
                deco.setAttribute("aria-hidden", "true");
                marco.appendChild(deco);
            }
            return art;
        }
        // Con imagen (una captura de pantalla): al lado del texto, o encima si es apaisada. `ancho` y `alto` son los del
        // archivo: la caja ya tiene su medida antes de que cargue, y ajustar() no mide una imagen vacía. Sin texto, la
        // imagen ocupa la lámina (la diapositiva de otra presentación, tal cual).
        const img = d.imagen, apaisada = !!img && img.ancho / img.alto > 2.2;
        const sola = !!img && !(d.parrafos || []).length && !(d.lista || []).length;
        const { art, marco } = lamina(d.fen || img ? "sem-l-con-tablero" : "");
        const cuenta = el("span", "sem-l-cuenta", (n + 1) + " / " + tema.diapositivas.length);
        cuenta.setAttribute("aria-label", "Diapositiva " + (n + 1) + " de " + tema.diapositivas.length);
        cabecera(marco, tema.modulo + " · " + tema.titulo, d.titulo, [d.articulo ? el("span", "sem-l-art", d.articulo) : null, cuenta]);

        const cuerpo = el("div", "sem-l-cuerpo");
        marco.appendChild(cuerpo);
        let destino = cuerpo;
        if (d.fen) {
            const lado = el("div", "sem-l-lado");
            pintarTablero(lado, d.fen, d.pie, "sem-diagrama sem-l-tabcaja sem-l-caja");
            destino = el("div", "sem-l-filas");
            lado.appendChild(destino);
            cuerpo.appendChild(lado);
        } else if (img) {
            const lado = el("div", sola ? "sem-l-lado sem-l-sola" : apaisada ? "sem-l-lado sem-l-apilado" : "sem-l-lado");
            const caja = el("figure", "sem-l-imagen sem-l-caja");
            caja.style.setProperty("--prop", (img.ancho / img.alto).toFixed(3));
            const foto = el("img");
            foto.width = img.ancho; foto.height = img.alto; foto.alt = img.texto; foto.src = img.archivo;
            caja.appendChild(foto);
            destino = el("div", "sem-l-filas");
            lado.append(caja, destino);
            cuerpo.appendChild(lado);
        } else {
            destino = el("div", "sem-l-filas");
            cuerpo.appendChild(destino);
        }
        const parrafos = d.parrafos || [];
        const lista = d.lista || [];
        // Un párrafo que presenta una lista («…, y además:») va como clave arriba de ella.
        parrafos.forEach((p, i) => {
            const presenta = lista.length && i === parrafos.length - 1 && /:\s*$/.test(p);
            if (presenta) { destino.appendChild(el("p", "sem-l-clave", p)); return; }
            destino.appendChild(fila(p, i === 0 ? (d.icono || "📌") : "▸", i === 0 ? "" : "sem-l-sigue"));
        });
        if (lista.length) {
            const ul = el("ul", "sem-l-lista" + (lista.length > 3 && !d.fen && (!img || apaisada) ? " sem-l-dos" : ""));
            lista.forEach((x, k) => {
                const li = el("li", "sem-l-caja");
                const num = el("span", "sem-l-num", String(k + 1));
                num.setAttribute("aria-hidden", "true");
                li.append(num, el("span", "sem-l-texto", x));
                ul.appendChild(li);
            });
            if (!parrafos.length && d.icono) destino.classList.add("sem-l-solo-lista");
            destino.appendChild(ul);
        }
        return alPintar(art);
    }

    // El marco de una pregunta: la misma franja azul de las láminas, sin el 16:9
    // (la pregunta crece con sus opciones).
    function marcoPregunta(seccion, texto, tiempo) {
        const { art, marco } = lamina("sem-l-libre sem-pregunta");
        cabecera(marco, seccion, texto, [tiempo]);
        const cuerpo = el("div", "sem-l-cuerpo-libre");
        marco.appendChild(cuerpo);
        return { art, cuerpo };
    }

    function pararReloj(nombre) { clearInterval(relojes[nombre]); delete relojes[nombre]; }
    function cuentaAtras(nombre, destino, hasta, alTerminar) {
        pararReloj(nombre);
        const tic = () => {
            const s = Math.max(0, Math.ceil((new Date(hasta).getTime() - Date.now()) / 1000));
            const m = Math.floor(s / 60);
            destino.textContent = s <= 0 ? "Tiempo terminado" : s >= 60 ? m + " min " + String(s % 60).padStart(2, "0") + " s" : s + " s";
            if (s <= 0) { pararReloj(nombre); if (alTerminar) alTerminar(); }
        };
        tic();
        relojes[nombre] = setInterval(tic, 500);
    }

    // ============================================================ ÁRBITRO
    let salaArbitro = null; // id de la sala donde está (admitido)

    async function vistaArbitro() {
        soltarCanales();
        clearInterval(sondeo);
        caja.textContent = "";
        caja.appendChild(el("h2", "sem-h2", "🎓 Sala de seminario"));
        const lista = el("div", "sem-lista");
        lista.setAttribute("aria-live", "polite");
        caja.appendChild(lista);
        escuchar("sem-yo-" + yo, { event: "*", schema: "public", table: "seminario_participantes", filter: "arbitro_id=eq." + yo }, () => refrescarArbitro(lista));
        await refrescarArbitro(lista);
        sondeo = setInterval(() => { if (!document.hidden && !salaArbitro) refrescarArbitro(lista); }, 20000);
    }

    async function refrescarArbitro(lista) {
        let salas;
        try { salas = (await rpc("seminario_salas_para_mi")) || []; }
        catch (e) { lista.textContent = "No se pudo ver si hay una sala abierta: " + errorDe(e); return; }
        const admitida = salas.find((s) => s.mi_estado === "admitido");
        if (admitida) { if (salaArbitro !== admitida.sala_id) entrarSala(admitida); return; }
        if (salaArbitro) { salirDeSala(); return; }
        lista.textContent = "";
        if (!salas.length) {
            lista.appendChild(el("p", "sem-nota", "No hay ninguna sala abierta para ti. Cuando tu instructor abra el seminario, aparece aquí y puedes pedir entrar."));
            return;
        }
        salas.forEach((s) => {
            const fila = el("div", "sem-tarjeta");
            fila.appendChild(el("h3", "sem-h3", s.titulo));
            fila.appendChild(lineaInstructor(s.instructor));
            if (s.mi_estado === "esperando") {
                fila.appendChild(el("p", "sem-estado", "⏳ Estás en la sala de espera. El instructor te deja entrar en cuanto te vea."));
            } else {
                if (s.mi_estado === "rechazado") fila.appendChild(el("p", "sem-estado", "El instructor no te dejó entrar. Puedes volver a pedirlo."));
                if (s.mi_estado === "salio") fila.appendChild(el("p", "sem-estado", "Saliste de la clase. Para volver, pide entrar otra vez."));
                if (s.mi_estado === "sacado") fila.appendChild(el("p", "sem-estado", "El instructor te sacó de la sala. Puedes volver a pedir entrar."));
                fila.appendChild(boton("Pedir entrar", "sem-btn", async (ev) => {
                    ev.currentTarget.disabled = true;
                    try { await rpc("seminario_pedir_entrar", { p_sala: s.sala_id }); }
                    catch (e) { avisar("No se pudo pedir entrar: " + errorDe(e)); }
                    refrescarArbitro(lista);
                }));
            }
            lista.appendChild(fila);
        });
    }

    /* ---------------------------------------------------- el escenario
       La diapositiva y, encima, la pregunta: las dos ocupan la misma celda de
       una rejilla, así que la pregunta la tapa sin sacarla de la página y crece
       lo que haga falta. Lo tapado queda `inert`: ni el tabulador ni el lector
       de pantalla llegan a lo que no se ve. Con «Ver la diapositiva» la
       pregunta se recoge y se vuelve a abrir, sin perder lo escrito. */
    function escenario() {
        const caja2 = el("div", "sem-escenario");
        const vista = el("div", "sem-vista");
        const capa = el("div", "sem-capa");
        capa.hidden = true;
        const tira = el("div", "sem-tira");
        const alternar = boton("", "sem-btn sem-btn-sec sem-btn-chico", () => { recogida = !recogida; aplicar(); });
        tira.appendChild(alternar);
        tira.hidden = true;
        caja2.append(vista, capa);
        let hay = false, recogida = false;
        const aplicar = () => {
            const tapa = hay && !recogida;
            capa.hidden = !tapa;
            vista.inert = tapa;
            vista.classList.toggle("sem-tapada", tapa);
            tira.hidden = !hay;
            alternar.textContent = recogida ? "Volver a la pregunta" : "Ver la diapositiva";
        };
        return { caja: caja2, vista, capa, tira,
            pregunta(si, nueva) { hay = si; if (nueva || !si) recogida = false; aplicar(); } };
    }

    // El enunciado de una pregunta o de un caso: lo mismo para todos.
    function enunciado(cont, p) {
        if (p.detalle) cont.appendChild(el("p", "sem-nota", p.detalle));
        String(p.escena || "").split("\n").filter(Boolean).forEach((x) => cont.appendChild(el("p", "sem-relato", x)));
        if (/^[\w-]{11}$/.test(p.video || "")) {
            const a = el("a", "sem-enlace", "▶ Ver el video en YouTube (se abre aparte)");
            a.href = "https://www.youtube.com/watch?v=" + p.video; a.target = "_blank"; a.rel = "noopener";
            const pa = el("p"); pa.appendChild(a); cont.appendChild(pa);
        }
        if (p.reloj) {
            const r = el("dl", "sem-reloj");
            [["Blancas", p.reloj.w, p.reloj.jw, "w"], ["Negras", p.reloj.b, p.reloj.jb, "b"]].forEach((x) => {
                const d = el("div", p.reloj.turno === x[3] ? "sem-reloj-turno" : "");
                d.append(el("dt", null, x[0]), el("dd", "sem-reloj-hora", x[1]), el("dd", null, x[2] + " jugadas" + (p.reloj.turno === x[3] ? " · le toca" : "")));
                r.appendChild(d);
            });
            cont.appendChild(r);
        }
        if (p.tabla) cont.appendChild(tabla(p.tabla));
        if (p.fen) pintarTablero(cont, p.fen, p.pie);
        if (p.secuencia) secuencia(cont, p.secuencia);
    }
    function tabla(t) {
        const caja2 = el("div", "sem-tabla");
        caja2.tabIndex = 0;
        caja2.setAttribute("role", "region");
        caja2.setAttribute("aria-label", "Tabla del ejercicio");
        const tb = el("table"), th = el("thead"), tr = el("tr");
        t.columnas.forEach((c) => { const x = el("th", null, c); x.scope = "col"; tr.appendChild(x); });
        th.appendChild(tr);
        const cu = el("tbody");
        t.filas.forEach((f) => { const r = el("tr"); f.forEach((c) => r.appendChild(el("td", null, c))); cu.appendChild(r); });
        tb.append(th, cu);
        caja2.appendChild(tb);
        if (t.nota) caja2.appendChild(el("p", "sem-nota", t.nota));
        return caja2;
    }
    function secuencia(cont, sec) {
        const P = window.SeminarioEjercicios.posiciones(sec);
        let k = 0;
        const fig = el("div", "sem-secuencia");
        const tab = el("div"), donde = el("p", "sem-estado");
        donde.setAttribute("aria-live", "polite");
        const ir = (n) => {
            k = Math.max(0, Math.min(P.length - 1, n));
            tab.textContent = "";
            pintarTablero(tab, P[k].fen);
            donde.textContent = P[k].texto + " (" + k + " de " + (P.length - 1) + ")";
        };
        const nav = el("div", "sem-fila sem-controles");
        [["|◀", "Ir a la posición inicial", () => 0], ["◀", "Jugada anterior", () => k - 1], ["▶", "Jugada siguiente", () => k + 1], ["▶|", "Ir a la última jugada", () => P.length - 1]].forEach((x) => {
            const b = boton(x[0], "sem-btn sem-btn-sec sem-btn-chico", () => ir(x[2]()));
            b.setAttribute("aria-label", x[1]);
            nav.appendChild(b);
        });
        fig.append(el("p", "sem-relato sem-jugadas", sec.jugadas), tab, nav, donde);
        cont.appendChild(fig);
        ir(0);
    }
    function explicacion(cont, texto) {
        if (!texto) return;
        const d = el("div", "sem-explica");
        d.appendChild(el("p", "sem-explica-t", "Por qué"));
        String(texto).split("\n").filter(Boolean).forEach((x) => d.appendChild(el("p", null, x)));
        cont.appendChild(d);
    }
    // Los valores correctos de un caso de cálculo, campo por campo.
    function valoresBuenos(cont, p, solucion) {
        (solucion.alternativas || []).forEach((alt) => {
            const d = el("div", "sem-valores");
            if (alt.nombre) d.appendChild(el("p", "sem-explica-t", alt.nombre));
            const ul = el("ul");
            (p.campos || []).forEach((c) => ul.appendChild(el("li", null, (/ · /.test(c.grupo) ? c.grupo.split(" · ")[0] + ", " : "") + c.etiqueta + ": " + window.SeminarioEjercicios.textoEsperado(c, alt.valores[c.id]))));
            d.appendChild(ul);
            if (alt.comentario) d.appendChild(el("p", "sem-nota", alt.comentario));
            cont.appendChild(d);
        });
    }

    /* «Sin distracciones» lo decide el instructor (seminario_salas.sin_distracciones):
       la sala ocupa toda la ventana y lo demás de la página queda inerte. No es
       la pantalla completa del navegador, que solo la puede pedir la persona:
       para eso está su botón. */
    let apartados = [];
    function enfocar(si) {
        const sec = $("seminario-caja");
        if (!sec || sec.classList.contains("sem-enfoque") === si) return;
        sec.classList.toggle("sem-enfoque", si);
        document.documentElement.classList.toggle("sem-sin-scroll", si);
        if (si) {
            for (let n = sec; n && n.parentElement && n !== document.body; n = n.parentElement) {
                Array.from(n.parentElement.children).forEach((h) => { if (h !== n && !h.inert && !/^(SCRIPT|STYLE|LINK)$/.test(h.tagName)) { h.inert = true; apartados.push(h); } });
            }
        } else {
            apartados.forEach((h) => { h.inert = false; });
            apartados = [];
            if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        }
    }
    function salirDeSala() { salaArbitro = null; enfocar(false); pararReloj("pregunta"); pararReloj("examen"); vistaArbitro(); }

    async function entrarSala(info) {
        salaArbitro = info.sala_id;
        clearInterval(sondeo);
        soltarCanales();
        caja.textContent = "";
        const cab = el("div", "sem-barra");
        const quien = el("div", "sem-con-avatar");
        if (info.instructor === INSTRUCTOR_IA) { const img = avatarIA("sem-avatar-barra", POSES.cabecera); if (img) quien.appendChild(img); }
        const txt = el("div", "sem-con-avatar-txt");
        txt.append(el("h2", "sem-h2 sem-barra-t", "🎓 " + info.titulo), el("p", "sem-nota sem-instructor", "Instructor: " + info.instructor));
        quien.appendChild(txt);
        const acciones = el("div", "sem-barra-acciones");
        const mano = boton("🖐️ Levantar la mano", "sem-btn sem-mano");
        mano.setAttribute("aria-pressed", "false");
        const pantalla = boton("⛶ Pantalla completa", "sem-btn sem-btn-sec", () => {
            if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
            else document.documentElement.requestFullscreen().catch(() => avisar("Tu navegador no dejó poner la pantalla completa."));
        });
        pantalla.hidden = !document.documentElement.requestFullscreen;
        const salir = boton("Salir de la clase", "sem-btn sem-btn-sec", async () => {
            const ok = window.Avisos && Avisos.confirmar
                ? await Avisos.confirmar("Para volver tienes que pedir entrar y que el instructor te deje pasar.", { titulo: "¿Salir de la clase?", aceptar: "Salir de la clase", cancelar: "Quedarme" }) : true;
            if (!ok) return;
            try { await rpc("seminario_salir", { p_sala: info.sala_id }); } catch (e) { avisar("No se pudo salir: " + errorDe(e)); return; }
            salirDeSala();
        });
        acciones.append(mano, pantalla, salir);
        cab.append(quien, acciones);
        const aviso = el("p", "sem-palabra");
        aviso.setAttribute("role", "status");
        const esc = escenario();
        const exam = el("div", "sem-examen-caja");
        // La pizarra: la barra sale solo si el instructor le da el permiso.
        const avisoPz = el("p", "sem-palabra sem-palabra-mia");
        avisoPz.setAttribute("role", "status");
        avisoPz.hidden = true;
        const edArb = window.SeminarioPizarra ? SeminarioPizarra.editor({
            yo,
            alTrazo: (t) => rpc("seminario_pizarra_trazo", { p_sala: info.sala_id, p_trazo: t, p_quitar: false }).catch((e) => avisar("No se pudo guardar el trazo: " + errorDe(e))),
            alDeshacer: () => rpc("seminario_pizarra_trazo", { p_sala: info.sala_id, p_trazo: null, p_quitar: true }).catch((e) => avisar("No se pudo deshacer: " + errorDe(e))),
        }) : null;
        caja.append(cab, aviso, avisoPz);
        if (edArb) caja.appendChild(edArb.barra);
        caja.append(esc.tira, esc.caja, exam);

        // ---- la mano y la palabra
        let arriba = false;
        const pintarMano = async () => {
            const r = await sb.from("seminario_manos").select("levantada_en,palabra_en").eq("sala_id", info.sala_id).eq("arbitro_id", yo).maybeSingle();
            if (r.error) return;
            const antes = arriba;
            arriba = !!(r.data && r.data.levantada_en);
            const palabra = !!(r.data && r.data.palabra_en);
            mano.textContent = arriba ? "✋ Bajar la mano" : "🖐️ Levantar la mano";
            mano.setAttribute("aria-pressed", String(arriba));
            const dice = palabra ? "🎤 Tienes la palabra." : arriba ? "Tu mano está levantada: el instructor ya la ve." : antes ? "Tu mano está abajo." : "";
            if (aviso.textContent !== dice) aviso.textContent = dice;
            aviso.classList.toggle("sem-palabra-mia", palabra);
        };
        mano.addEventListener("click", async () => {
            mano.disabled = true;
            try { await rpc("seminario_mano", { p_sala: info.sala_id, p_arriba: !arriba }); await pintarMano(); }
            catch (e) { avisar("No se pudo: " + errorDe(e)); }
            mano.disabled = false;
        });

        let ultima = null;
        const pintar = async () => {
            const r = await sb.from("seminario_salas").select("*").eq("id", info.sala_id).maybeSingle();
            if (salaArbitro !== info.sala_id || r.error) return; // un corte de red no saca a nadie: se vuelve a mirar
            if (!r.data || r.data.cerrada_en) { salirDeSala(); return; }
            const s = r.data, u = ultima;
            ultima = s; // antes de los await: dos avisos seguidos no pintan dos veces lo mismo
            enfocar(!!s.sin_distracciones);
            if (!u || u.tema !== s.tema || u.diapositiva !== s.diapositiva) {
                esc.vista.replaceChildren(diapositiva(temaPorId(s.tema), s.diapositiva, info.titulo, info.instructor));
                const marco = esc.vista.querySelector(".sem-l-marco");
                if (edArb && marco) edArb.poner(marco, trazosDe(s));
            } else if (edArb && JSON.stringify(u.pizarra) !== JSON.stringify(s.pizarra)) edArb.actualizar(trazosDe(s));
            const conPizarra = s.pizarra_de === yo;
            if (edArb && (!u || (u.pizarra_de === yo) !== conPizarra)) {
                edArb.permitir(conPizarra);
                const QUITO = "El instructor te quitó la pizarra.";
                if (conPizarra) { avisoPz.textContent = "✏️ El instructor te dio la pizarra: toca «✏️ Pizarra» para dibujar sobre la diapositiva."; avisoPz.hidden = false; }
                else if (u) { avisoPz.textContent = QUITO; avisoPz.hidden = false; setTimeout(() => { if (avisoPz.textContent === QUITO) avisoPz.hidden = true; }, 6000); }
                else avisoPz.hidden = true;
            }
            if (!u || u.pregunta_id !== s.pregunta_id || u.correcta !== s.correcta || !u.solucion !== !s.solucion || u.pregunta_hasta !== s.pregunta_hasta) {
                const nueva = !!s.pregunta_id && (!u || u.pregunta_id !== s.pregunta_id);
                await pintarPreguntaArbitro(esc, s, nueva);
            }
            if (!u || u.examen_abierto !== s.examen_abierto) await pintarExamen(exam, s);
        };
        escuchar("sem-sala-" + info.sala_id, { event: "*", schema: "public", table: "seminario_salas", filter: "id=eq." + info.sala_id }, pintar);
        escuchar("sem-mano-" + yo, { event: "*", schema: "public", table: "seminario_manos", filter: "arbitro_id=eq." + yo }, pintarMano);
        // Si lo sacan, su fila cambia: vuelve a la lista.
        escuchar("sem-yo-" + yo, { event: "*", schema: "public", table: "seminario_participantes", filter: "arbitro_id=eq." + yo }, (p) => {
            if (p.new && p.new.sala_id === info.sala_id && p.new.estado !== "admitido") salirDeSala();
        });
        // Realtime se puede cortar sin avisar: cada 15 s se mira la sala igual.
        sondeo = setInterval(() => { if (!document.hidden) { pintar(); pintarMano(); } }, 15000);
        await pintar();
        pintarMano();
    }

    let turnoPregunta = 0;
    async function pintarPreguntaArbitro(esc, s, nueva) {
        const turno = ++turnoPregunta;
        pararReloj("pregunta");
        if (!s.pregunta_id || !s.pregunta) { esc.capa.textContent = ""; esc.pregunta(false); return; }
        const p = s.pregunta, cerrada = s.correcta != null || !!s.solucion;
        const mia = await sb.from("seminario_respuestas").select("opcion,datos").eq("sala_id", s.id).eq("pregunta_id", s.pregunta_id).eq("arbitro_id", yo).maybeSingle();
        if (turno !== turnoPregunta) return;
        let elegida = mia.data && mia.data.opcion != null ? mia.data.opcion : null;
        const misDatos = mia.data ? mia.data.datos : null;
        let enviada = !!mia.data;
        const tiempo = el("span", "sem-tiempo");
        const marco = marcoPregunta(p.titulo || "Pregunta", p.texto, tiempo);
        const cuerpo = marco.cuerpo;
        enunciado(cuerpo, p);
        const abierta = !cerrada && new Date(s.pregunta_hasta).getTime() > Date.now();
        const estado = el("p", "sem-estado");
        estado.setAttribute("role", "status");
        const letra = (i) => String.fromCharCode(65 + i);
        const regla = s.puede_cambiar ? "Puedes cambiarla mientras corre el tiempo." : "Ya no se puede cambiar.";
        let alAcabar = null;

        if (p.campos) {
            const E = window.SeminarioEjercicios;
            const res = cerrada ? E.corregir(p, misDatos, s.solucion) : null;
            const form = el("form", "sem-campos");
            const ctrl = camposDe(form, p, misDatos || {}, res && enviada ? res.campos : null);
            const enviar = boton(enviada && s.puede_cambiar ? "Cambiar mi respuesta" : "Enviar mi respuesta", "sem-btn");
            enviar.type = "submit";
            const cerrarForm = () => { ctrl.bloquear(true); enviar.hidden = true; };
            const mandar = async () => {
                const datos = ctrl.leer();
                ctrl.bloquear(true); enviar.disabled = true;
                try {
                    await rpc("seminario_responder_caso", { p_sala: s.id, p_pregunta_id: s.pregunta_id, p_datos: datos });
                    enviada = true;
                    estado.textContent = "Respuesta enviada. " + regla;
                    if (s.puede_cambiar) { ctrl.bloquear(false); enviar.disabled = false; enviar.textContent = "Cambiar mi respuesta"; } else cerrarForm();
                } catch (e) { estado.textContent = "No se pudo enviar: " + errorDe(e); ctrl.bloquear(false); enviar.disabled = false; }
            };
            form.addEventListener("submit", async (ev) => {
                ev.preventDefault();
                const faltan = ctrl.faltan();
                if (faltan && window.Avisos && Avisos.confirmar && !(await Avisos.confirmar((faltan === 1 ? "Te falta 1 dato." : "Te faltan " + faltan + " datos.") + (s.puede_cambiar ? "" : " Después no la puedes cambiar."), { titulo: "¿Enviar así?", aceptar: "Enviar así", cancelar: "Seguir" }))) return;
                mandar();
            });
            if (!s.puede_cambiar && abierta && !enviada) form.appendChild(el("p", "sem-nota", "Revisa antes de enviar: la respuesta no se puede cambiar."));
            form.appendChild(enviar);
            cuerpo.append(form, estado);
            if (!abierta || (enviada && !s.puede_cambiar)) cerrarForm();
            if (abierta && enviada) estado.textContent = "Respuesta enviada. " + regla;
            alAcabar = () => { if (!enviada && ctrl.faltan() < p.campos.length) mandar(); cerrarForm(); };
            if (cerrada) {
                estado.textContent = !enviada ? "No contestaste este caso." : res.ok ? "¡Bien! Todo correcto." : "Tienes " + res.bien + " de " + res.total + " bien.";
                valoresBuenos(cuerpo, p, s.solucion);
            }
        } else {
            const ops = el("div", "sem-opciones");
            let marcada = elegida;
            const enviar = boton("Enviar mi respuesta", "sem-btn");
            const botones = (p.opciones || []).map((o, i) => {
                const b = boton(letra(i) + ". " + o, "sem-opcion");
                if (s.correcta != null) {
                    if (i === s.correcta) { b.classList.add("sem-bien"); b.textContent += "  ✓ correcta"; }
                    else if (i === elegida) { b.classList.add("sem-mal"); b.textContent += "  ✗ tu respuesta"; }
                }
                b.addEventListener("click", () => {
                    marcada = i;
                    pintarMarca();
                    if (s.puede_cambiar) mandar();
                    else { enviar.hidden = false; estado.textContent = "Elegiste la " + letra(i) + ". Envíala para que cuente: después no se puede cambiar."; }
                });
                ops.appendChild(b);
                return b;
            });
            const pintarMarca = () => botones.forEach((x, k) => x.setAttribute("aria-pressed", String(k === marcada)));
            const bloquear = (si) => botones.forEach((b) => { b.disabled = si; });
            const mandar = async () => {
                const i = marcada;
                bloquear(true); enviar.disabled = true;
                try {
                    await rpc("seminario_responder", { p_sala: s.id, p_pregunta_id: s.pregunta_id, p_opcion: i });
                    elegida = i; enviada = true; enviar.hidden = true;
                    estado.textContent = "Respuesta enviada: " + letra(i) + ". " + regla;
                    if (s.puede_cambiar) bloquear(false);
                } catch (e) { estado.textContent = "No se pudo enviar: " + errorDe(e); bloquear(false); enviar.disabled = false; }
            };
            enviar.addEventListener("click", mandar);
            enviar.hidden = true;
            pintarMarca();
            bloquear(!abierta || (enviada && !s.puede_cambiar));
            cuerpo.append(ops, estado, enviar);
            if (abierta) estado.textContent = enviada ? "Respuesta enviada: " + letra(elegida) + ". " + regla : s.puede_cambiar ? "Elige una opción. " + regla : "Elige una opción y envíala. Después no se puede cambiar.";
            alAcabar = () => { if (!enviada && marcada != null) mandar(); else bloquear(true); enviar.hidden = true; };
            if (s.correcta != null) estado.textContent = !enviada ? "No contestaste esta pregunta." : elegida === s.correcta ? "¡Bien! Acertaste." : "Esta vez no: la correcta está marcada.";
        }
        if (cerrada) {
            tiempo.textContent = "Cerrada";
            explicacion(cuerpo, s.solucion && s.solucion.explicacion);
        } else if (abierta) {
            cuentaAtras("pregunta", tiempo, s.pregunta_hasta, () => { alAcabar(); tiempo.textContent = "Tiempo terminado"; estado.textContent = "Se acabó el tiempo. Espera a que el instructor muestre la respuesta."; });
        } else {
            tiempo.textContent = "Tiempo terminado";
            estado.textContent = "Se acabó el tiempo. Espera a que el instructor muestre la respuesta.";
        }
        esc.capa.replaceChildren(marco.art);
        esc.pregunta(true, nueva);
        if (nueva) {
            // Que quien usa teclado o lector llegue a la pregunta nueva (salvo que esté en el examen).
            const h = marco.art.querySelector(".sem-l-titulo");
            h.tabIndex = -1;
            if (!document.querySelector(".sem-examen")) { h.focus({ preventScroll: true }); esc.caja.scrollIntoView({ block: "start", behavior: quieto() ? "auto" : "smooth" }); }
        }
    }

    // El formulario de un caso de cálculo, agrupado.
    function camposDe(form, p, datos, veredicto) {
        const grupos = new Map(), ctrl = {};
        if (p.ayuda) form.appendChild(el("p", "sem-nota", p.ayuda));
        p.campos.forEach((c) => {
            if (!grupos.has(c.grupo)) {
                const fs = el("fieldset", "sem-grupo"); fs.appendChild(el("legend", null, c.grupo));
                const g = el("div", "sem-entradas"); fs.appendChild(g); form.appendChild(fs); grupos.set(c.grupo, g);
            }
            const lab = el("label", "sem-campo" + (c.ancho ? " sem-campo-ancho" : ""), c.etiqueta);
            let e;
            if (c.tipo === "elige") {
                e = el("select", "sem-input");
                const v = el("option", null, "Elige…"); v.value = ""; e.appendChild(v);
                c.opciones.forEach((o) => { const x = el("option", null, o.t); x.value = o.v; e.appendChild(x); });
            } else {
                e = el("input", "sem-input"); e.type = "text"; e.autocomplete = "off"; e.maxLength = 30;
                if (c.tipo === "numero") e.inputMode = "decimal"; else e.placeholder = "0:00:00";
            }
            e.name = c.id;
            if (datos[c.id] != null) e.value = datos[c.id];
            lab.appendChild(e);
            if (veredicto) lab.appendChild(el("span", "sem-marca " + (veredicto[c.id] ? "sem-marca-bien" : "sem-marca-mal"), veredicto[c.id] ? "✓ bien" : "✗ revisa"));
            grupos.get(c.grupo).appendChild(lab);
            ctrl[c.id] = e;
        });
        const ids = Object.keys(ctrl);
        return {
            leer() { const d = {}; ids.forEach((k) => { if (ctrl[k].value.trim()) d[k] = ctrl[k].value.trim(); }); return d; },
            faltan: () => ids.filter((k) => !ctrl[k].value.trim()).length,
            bloquear(si) { ids.forEach((k) => { ctrl[k].disabled = si; }); },
        };
    }

    // ------------------------------------------------------------ examen
    const APROBAR = 80;
    const notaTexto = (n) => Number(n).toFixed(2).replace(".", ",");
    const claveExamen = (id) => "seminario_examen_" + id + "_" + yo;

    function imagenDe(q, clase) {
        const caja2 = el("div", "sem-ex-img " + (clase || ""));
        const I = window.SeminarioIlustraciones;
        if (!q.imagen || !I || !I.conoce(q.imagen)) return caja2;
        if (q.imagen.tipo === "tablero") {
            caja2.classList.add("sem-ex-img-tab");
            pintarTablero(caja2, q.imagen.fen, "");
        } else caja2.innerHTML = I.svg(q.imagen); // dibujo propio de contenido.js, con todo el texto escapado
        return caja2;
    }
    function tarjetaNota(nota, aciertos, total) {
        const bien = Number(nota) >= APROBAR;
        const t = el("div", "sem-ex-portada" + (bien ? " sem-ex-aprobado" : ""));
        const txt = el("div", "sem-ex-portada-txt");
        txt.append(el("p", "sem-l-seccion", "Examen de práctica"), el("h3", "sem-ex-titulo", bien ? "¡Aprobaste!" : "Todavía no, pero ya casi"),
            el("p", "sem-nota-grande", "Tu nota: " + notaTexto(nota) + " / 100"),
            el("p", "sem-ex-sub", aciertos + " de " + total + " correctas. Se aprueba con " + APROBAR + "."));
        t.appendChild(txt);
        const img = avatarIA("sem-ex-avatar", bien ? ["felicidades", "campeones", "excelente"] : ["tu-puedes", "a-repasar", "esfuerzate"]);
        if (img) t.appendChild(img);
        return t;
    }

    /* Con el examen cerrado no se ve nada: ni la portada, ni el examen a
       medias, ni la nota de quien ya entregó (lo pidió el instructor). */
    async function pintarExamen(cont, s) {
        pararReloj("examen");
        if (!s.examen_abierto) { cont.textContent = ""; return; }
        const hecha = await sb.from("seminario_examenes").select("aciertos,total,nota").eq("sala_id", s.id).eq("arbitro_id", yo).maybeSingle();
        cont.textContent = "";
        if (hecha.data) { cont.appendChild(tarjetaNota(hecha.data.nota, hecha.data.aciertos, hecha.data.total)); return; }
        const guardado = leerExamen(s.id);
        const t = el("div", "sem-ex-portada");
        const txt = el("div", "sem-ex-portada-txt");
        txt.append(el("p", "sem-l-seccion", "Seminario de arbitraje"), el("h3", "sem-ex-titulo", "Examen de práctica"));
        const datos = el("ul", "sem-ex-datos");
        [["📝", EXAMEN_PREGUNTAS + " preguntas"], ["⏱️", EXAMEN_MINUTOS + " minutos"], ["🎯", "Se aprueba con " + APROBAR], ["📨", "Se entrega una vez"]].forEach((x) => {
            const li = el("li"), i = el("span", null, x[0]); i.setAttribute("aria-hidden", "true"); li.append(i, document.createTextNode(" " + x[1])); datos.appendChild(li);
        });
        txt.appendChild(datos);
        txt.appendChild(boton(guardado ? "Seguir con el examen" : "Empezar el examen", "sem-btn sem-btn-grande", () => hacerExamen(cont, s)));
        t.appendChild(txt);
        const img = avatarIA("sem-ex-avatar", ["arbitro", "reloj-de-ajedrez", "tu-puedes"]);
        if (img) t.appendChild(img);
        cont.appendChild(t);
    }

    // Lo contestado se guarda en esta pestaña: recargar no borra el examen ni devuelve el tiempo.
    function leerExamen(id) {
        try { const g = JSON.parse(sessionStorage.getItem(claveExamen(id)) || "null"); return g && g.preguntas.every((x) => C.examen[x.i]) ? g : null; } catch (e) { return null; }
    }

    /* Una pregunta a la vez, con su imagen: adelante, atrás o saltando por los
       números. Se puede cambiar lo contestado hasta entregar. */
    function hacerExamen(cont, s) {
        const banco = C.examen;
        let g = leerExamen(s.id);
        if (!g) {
            g = { hasta: Date.now() + EXAMEN_MINUTOS * 60000, preguntas: barajar(banco.length).slice(0, Math.min(EXAMEN_PREGUNTAS, banco.length)).map((i) => ({ i, orden: barajar(banco[i].opciones.length), resp: null })) };
        }
        const guardar = () => { try { sessionStorage.setItem(claveExamen(s.id), JSON.stringify(g)); } catch (e) { /* sin almacenamiento */ } };
        guardar();
        const elegidas = g.preguntas.map((x) => ({ g: x, q: banco[x.i], orden: x.orden, buena: x.orden.indexOf(banco[x.i].correcta) }));
        cont.textContent = "";
        const form = el("form", "sem-examen");
        const cab = el("div", "sem-ex-cab");
        const cuenta = el("p", "sem-ex-cuenta");
        cuenta.setAttribute("aria-live", "polite");
        const tiempo = el("span", "sem-tiempo");
        cab.append(el("h3", "sem-h3", "Examen de práctica"), cuenta, tiempo);
        const barra = el("div", "sem-ex-barra"), lleno = el("div");
        barra.setAttribute("aria-hidden", "true");
        barra.appendChild(lleno);
        form.append(cab, barra);
        let actual = 0;
        const hojas = elegidas.map((x, n) => {
            const fs = el("fieldset", "sem-examen-preg");
            const leg = el("legend", "sem-ex-texto", (n + 1) + ". " + x.q.texto);
            leg.tabIndex = -1;
            const dos = el("div", "sem-ex-dos"), ops = el("div", "sem-ex-ops");
            x.orden.forEach((oi, k) => {
                const lab = el("label", "sem-examen-op");
                const r = el("input");
                r.type = "radio"; r.name = "p" + n; r.value = String(k); r.checked = x.g.resp === k;
                r.addEventListener("change", () => { x.g.resp = k; guardar(); pintar(); });
                const l = el("span", "sem-ex-letra", String.fromCharCode(65 + k));
                l.setAttribute("aria-hidden", "true");
                lab.append(r, l, el("span", "sem-ex-op-t", x.q.opciones[oi]));
                ops.appendChild(lab);
            });
            dos.append(imagenDe(x.q), ops);
            fs.append(leg, dos);
            form.appendChild(fs);
            return fs;
        });
        const nav = el("div", "sem-fila sem-ex-nav");
        const ant = boton("◀ Anterior", "sem-btn sem-btn-sec", () => ir(actual - 1));
        const sig = boton("Siguiente ▶", "sem-btn", () => ir(actual + 1));
        const enviar = boton("Entregar el examen", "sem-btn");
        enviar.type = "submit";
        nav.append(ant, sig, enviar);
        const mapa = el("nav", "sem-ex-mapa");
        mapa.setAttribute("aria-label", "Preguntas del examen");
        const nums = elegidas.map((_, n) => { const b = boton(String(n + 1), "sem-ex-num", () => ir(n)); mapa.appendChild(b); return b; });
        form.append(nav, mapa);
        const pintar = () => {
            const listas = elegidas.filter((x) => x.g.resp != null).length;
            hojas.forEach((h, n) => { h.hidden = n !== actual; });
            cuenta.textContent = "Pregunta " + (actual + 1) + " de " + elegidas.length + " · " + listas + (listas === 1 ? " contestada" : " contestadas");
            lleno.style.width = listas * 100 / elegidas.length + "%";
            ant.disabled = actual === 0;
            sig.hidden = actual === elegidas.length - 1;
            enviar.classList.toggle("sem-btn-sec", listas < elegidas.length);
            nums.forEach((b, n) => {
                const ya = elegidas[n].g.resp != null;
                b.classList.toggle("sem-ex-num-ya", ya);
                if (n === actual) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
                b.setAttribute("aria-label", "Pregunta " + (n + 1) + (ya ? ", contestada" : ", sin contestar"));
            });
        };
        const ir = (n, sinFoco) => {
            actual = Math.max(0, Math.min(elegidas.length - 1, n));
            pintar();
            if (sinFoco) return;
            hojas[actual].querySelector("legend").focus({ preventScroll: true });
            form.scrollIntoView({ block: "nearest" });
        };
        let entregado = false;
        const entregar = async () => {
            if (entregado) return;
            entregado = true;
            enviar.disabled = true;
            const aciertos = elegidas.filter((x) => x.g.resp === x.buena).length;
            // Pregunta por pregunta, para las notas del instructor: el índice, el enunciado, si acertó y la opción elegida (la del banco, sin barajar).
            const detalle = elegidas.map((x) => ({ i: x.g.i, t: x.q.texto, ok: x.g.resp === x.buena, r: x.g.resp == null ? null : x.orden[x.g.resp] }));
            let nota;
            try { nota = await rpc("seminario_entregar_examen", { p_sala: s.id, p_aciertos: aciertos, p_total: elegidas.length, p_detalle: detalle }); }
            catch (e) { avisar("No se pudo entregar: " + errorDe(e)); entregado = false; enviar.disabled = false; return; }
            pararReloj("examen");
            try { sessionStorage.removeItem(claveExamen(s.id)); } catch (e) { /* sin almacenamiento */ }
            cont.textContent = "";
            cont.appendChild(tarjetaNota(nota, aciertos, elegidas.length));
            cont.appendChild(el("h3", "sem-h3 sem-mt", "Repaso, pregunta por pregunta"));
            const ol = el("ol", "sem-revision");
            elegidas.forEach((x) => {
                const r = x.g.resp, ok = r === x.buena;
                const li = el("li", ok ? "sem-bien" : "sem-mal"), t = el("div", "sem-rev-t");
                t.appendChild(el("p", "sem-rev-q", (ok ? "✓ " : "✗ ") + x.q.texto));
                t.appendChild(el("p", null, "Correcta: " + x.q.opciones[x.q.correcta] + (r != null && !ok ? " · Tu respuesta: " + x.q.opciones[x.orden[r]] : r == null ? " · Sin responder" : "")));
                if (x.q.explicacion) t.appendChild(el("p", null, x.q.explicacion));
                li.append(imagenDe(x.q, "sem-ex-img-chica"), t);
                ol.appendChild(li);
            });
            cont.appendChild(ol);
            cont.scrollIntoView({ block: "start" });
        };
        form.addEventListener("submit", async (ev) => {
            ev.preventDefault();
            const faltan = elegidas.filter((x) => x.g.resp == null).length;
            if (window.Avisos && Avisos.confirmar && !(await Avisos.confirmar((faltan ? (faltan === 1 ? "Te falta 1 pregunta por contestar. " : "Te faltan " + faltan + " preguntas por contestar. ") : "") + "Se entrega una sola vez.", { titulo: "¿Entregar el examen?", aceptar: "Entregar el examen", cancelar: "Seguir revisando" }))) return;
            entregar();
        });
        cont.appendChild(form);
        ir(Math.max(0, elegidas.findIndex((x) => x.g.resp == null)));
        cuentaAtras("examen", tiempo, new Date(g.hasta).toISOString(), entregar);
    }

    // ============================================================ INSTRUCTOR
    let sala = null;        // la fila de la sala abierta
    let pregActual = null;  // { id, buena, solucion } de lo lanzado (la buena, ya barajada)

    const clave = (id) => "seminario_pregunta_" + id;
    function guardarPregunta() {
        try { if (sala && pregActual) sessionStorage.setItem(clave(sala.id), JSON.stringify(pregActual)); } catch (e) { /* sin almacenamiento */ }
    }
    function leerPregunta() {
        try { return JSON.parse(sessionStorage.getItem(clave(sala.id)) || "null"); } catch (e) { return null; }
    }

    async function vistaInstructor() {
        soltarCanales();
        caja.textContent = "";
        caja.appendChild(el("h2", "sem-h2", "🎓 Sala de seminario"));
        const r = await sb.from("seminario_salas").select("*").eq("instructor_id", yo).is("cerrada_en", null).maybeSingle();
        if (r.data) { sala = r.data; return consola(); }
        sala = null;
        const t = el("div", "sem-tarjeta");
        t.appendChild(el("p", "sem-nota", "La sala está cerrada: nadie la ve. Al abrirla, tus árbitros pueden pedir entrar y tú decides a quién dejas pasar, uno por uno."));
        const lab = el("label", "sem-label", "Nombre del seminario");
        const inp = el("input", "sem-input");
        inp.id = "sem-titulo"; inp.maxLength = 120; inp.value = "Seminario de Árbitro FIDE";
        lab.htmlFor = "sem-titulo";
        t.append(lab, inp);
        t.appendChild(boton("Abrir la sala", "sem-btn", async (ev) => {
            ev.currentTarget.disabled = true;
            try { await rpc("seminario_abrir", { p_titulo: inp.value }); }
            catch (e) { avisar("No se pudo abrir la sala: " + errorDe(e)); }
            vistaInstructor();
        }));
        caja.appendChild(t);
    }

    async function recargarSala() {
        const r = await sb.from("seminario_salas").select("*").eq("id", sala.id).maybeSingle();
        if (r.data) sala = r.data;
    }

    // Los cuadros de la consola que ya están en la página.
    let esc = null, manosCaja = null, conteo = null, gente = [], reglasLanzar = null;

    function consola() {
        pregActual = leerPregunta();
        conteo = null;
        const cab = el("div", "sem-cabecera sem-fila");
        cab.appendChild(el("h3", "sem-h3", "Abierta: " + sala.titulo));
        cab.appendChild(boton("Cerrar la sala", "sem-btn sem-btn-sec", async () => {
            const ok = window.Avisos && Avisos.confirmar
                ? await Avisos.confirmar("Al cerrar la sala, todos salen y nadie puede volver a entrar a esta sala.", { aceptar: "Cerrar la sala", peligro: true })
                : true;
            if (!ok) return;
            try { await rpc("seminario_cerrar", { p_sala: sala.id }); } catch (e) { avisar("No se pudo cerrar: " + errorDe(e)); }
            vistaInstructor();
        }));
        caja.appendChild(cab);

        // Cómo lo ven los estudiantes.
        const enf = el("label", "sem-casilla"), chk = el("input");
        chk.type = "checkbox"; chk.id = "sem-enfoque-chk"; chk.checked = !!sala.sin_distracciones;
        enf.append(chk, document.createTextNode(" Los estudiantes ven solo la clase, sin distracciones (ocupa toda su ventana)"));
        chk.addEventListener("change", async () => {
            try { await rpc("seminario_enfoque", { p_sala: sala.id, p_activo: chk.checked }); }
            catch (e) { chk.checked = !chk.checked; avisar("No se pudo cambiar: " + errorDe(e)); }
        });
        caja.appendChild(enf);

        const grilla = el("div", "sem-consola");
        const izq = el("div", "sem-col-proyecta");
        const der = el("div", "sem-col-gente");
        grilla.append(izq, der);
        caja.appendChild(grilla);

        // Tema y diapositiva.
        const ctrl = el("div", "sem-fila sem-controles");
        const selLab = el("label", "sem-label", "Tema");
        const sel = el("select", "sem-input");
        sel.id = "sem-tema"; selLab.htmlFor = "sem-tema";
        (C.modulos || []).forEach((m) => {
            const g = el("optgroup"); g.label = m.nombre;
            m.temas.forEach((t) => { const o = el("option", null, t.titulo); o.value = t.id; g.appendChild(o); });
            sel.appendChild(g);
        });
        sel.value = sala.tema || TEMAS[0].id;
        const ini = boton("🏠 Portada", "sem-btn sem-btn-sec");
        ini.setAttribute("aria-label", "Volver a la diapositiva de inicio");
        const ant = boton("◀ Anterior", "sem-btn sem-btn-sec");
        const sig = boton("Siguiente ▶", "sem-btn sem-btn-sec");
        const proyectar = boton("Proyectar este tema", "sem-btn");
        ctrl.append(selLab, sel, proyectar, ini, ant, sig);
        izq.appendChild(ctrl);
        // La pizarra: lo que se dibuja se guarda en la sala y les llega a todos.
        let envio = null;
        const pizarra = window.SeminarioPizarra ? SeminarioPizarra.editor({
            alCambiar(trazos) {
                const pz = { tema: sala.tema || null, d: sala.diapositiva, trazos };
                sala.pizarra = pz;
                clearTimeout(envio);
                envio = setTimeout(async () => {
                    try { await rpc("seminario_pizarra", { p_sala: sala.id, p_pizarra: pz }); }
                    catch (e) { avisar("No se pudo guardar la pizarra: " + errorDe(e)); }
                }, 150);
            },
        }) : null;
        if (pizarra) izq.appendChild(pizarra.barra);
        esc = escenario();
        izq.append(esc.tira, esc.caja);
        const pregCaja = el("div", "sem-lanzar");
        izq.appendChild(pregCaja);

        const mostrar = async (tema, n) => {
            try { await rpc("seminario_mostrar", { p_sala: sala.id, p_tema: tema, p_diapositiva: n }); await recargarSala(); }
            catch (e) { avisar("No se pudo proyectar: " + errorDe(e)); }
            pintarVista();
        };
        let temaPintado;
        const delTema = el("div");
        const pintarVista = () => {
            const t = temaPorId(sala.tema);
            esc.vista.replaceChildren(diapositiva(t, sala.diapositiva, sala.titulo, soyAdmin ? INSTRUCTOR_IA : null));
            const marco = esc.vista.querySelector(".sem-l-marco");
            if (pizarra && marco) pizarra.poner(marco, trazosDe(sala));
            // Antes de la primera diapositiva de cada tema está la portada.
            ini.disabled = ant.disabled = !t;
            sig.disabled = !!t && sala.diapositiva >= t.diapositivas.length - 1;
            if (temaPintado !== sala.tema) { temaPintado = sala.tema; pintarPreguntasDelTema(delTema); }
        };
        proyectar.addEventListener("click", () => mostrar(sel.value, 0));
        ini.addEventListener("click", () => mostrar(null, 0));
        ant.addEventListener("click", () => (sala.diapositiva > 0 ? mostrar(sala.tema, sala.diapositiva - 1) : mostrar(null, 0)));
        sig.addEventListener("click", () => (temaPorId(sala.tema) ? mostrar(sala.tema, sala.diapositiva + 1) : mostrar(sel.value, 0)));

        // Lanzar: las reglas valen para lo que se lance, del tema o del Aula.
        const reglas = el("div", "sem-tarjeta sem-reglas");
        reglas.appendChild(el("h3", "sem-h3", "Preguntas y casos"));
        const segLab = el("label", "sem-label", "Tiempo para contestar");
        const seg = el("select", "sem-input");
        seg.id = "sem-segundos"; segLab.htmlFor = "sem-segundos";
        [["", "El sugerido de cada uno"], [30, "30 segundos"], [45, "45 segundos"], [60, "1 minuto"], [120, "2 minutos"], [180, "3 minutos"], [300, "5 minutos"], [600, "10 minutos"], [900, "15 minutos"], [1800, "30 minutos"]]
            .forEach((x) => { const o = el("option", null, x[1]); o.value = String(x[0]); seg.appendChild(o); });
        const camb = el("label", "sem-casilla"), cambChk = el("input");
        cambChk.type = "checkbox"; cambChk.id = "sem-cambiar-chk";
        camb.append(cambChk, document.createTextNode(" Dejar que cambien su respuesta mientras corre el tiempo"));
        const fila1 = el("div", "sem-fila sem-controles sem-sin-margen");
        fila1.append(segLab, seg);
        reglas.append(fila1, camb);
        reglasLanzar = { segundos: () => Number(seg.value) || 0, cambiar: () => cambChk.checked };
        reglas.append(delTema, panelEjercicios());
        pregCaja.appendChild(reglas);
        pintarVista();
        pintarConteo();

        // La gente: manos, sala de espera y admitidos.
        manosCaja = el("div", "sem-manos");
        manosCaja.setAttribute("aria-live", "polite");
        const cajaGente = el("div", "sem-gente");
        cajaGente.setAttribute("aria-live", "polite");
        const examen = el("div", "sem-examen-instructor");
        der.append(manosCaja, cajaGente, examen);
        const pintarGente = async () => { await pintarParticipantes(cajaGente); pintarManos(); };
        escuchar("sem-gente-" + sala.id, { event: "*", schema: "public", table: "seminario_participantes", filter: "sala_id=eq." + sala.id }, pintarGente);
        escuchar("sem-manos-" + sala.id, { event: "*", schema: "public", table: "seminario_manos", filter: "sala_id=eq." + sala.id }, () => pintarManos());
        escuchar("sem-resp-" + sala.id, { event: "*", schema: "public", table: "seminario_respuestas", filter: "sala_id=eq." + sala.id }, () => pintarConteo());
        // La sala: lo que dibuja el árbitro con la pizarra, y a quién se le dio.
        escuchar("sem-sala-ins-" + sala.id, { event: "*", schema: "public", table: "seminario_salas", filter: "id=eq." + sala.id }, async () => {
            const antes = sala;
            await recargarSala();
            if (pizarra && JSON.stringify(antes.pizarra) !== JSON.stringify(sala.pizarra)) pizarra.actualizar(trazosDe(sala));
            if (antes.pizarra_de !== sala.pizarra_de) pintarGente();
        });
        pintarGente();
        pintarExamenInstructor(examen);
    }

    // ---- las manos, en el orden en que se levantaron
    async function pintarManos() {
        const cont = manosCaja;
        if (!cont || !sala) return;
        const r = await sb.from("seminario_manos").select("arbitro_id,levantada_en,palabra_en").eq("sala_id", sala.id);
        if (r.error) return;
        const nombre = new Map(gente.filter((f) => f.estado === "admitido").map((f) => [f.arbitro_id, f.nombre]));
        const filas = (r.data || []).filter((m) => nombre.has(m.arbitro_id));
        const habla = filas.find((m) => m.palabra_en);
        const manos = filas.filter((m) => m.levantada_en).sort((a, b) => (a.levantada_en < b.levantada_en ? -1 : 1));
        const palabra = async (id, accion) => {
            try { await rpc("seminario_palabra", { p_sala: sala.id, p_arbitro: id, p_accion: accion }); } catch (e) { avisar("No se pudo: " + errorDe(e)); }
            pintarManos();
        };
        cont.textContent = "";
        cont.appendChild(el("h3", "sem-h3", "Manos levantadas (" + manos.length + ")"));
        if (habla) {
            const f = el("div", "sem-persona sem-habla");
            f.append(el("span", "sem-persona-nombre", "🎤 " + nombre.get(habla.arbitro_id) + " tiene la palabra"), boton("Terminar", "sem-btn sem-btn-sec sem-btn-chico", () => palabra(habla.arbitro_id, "quitar")));
            cont.appendChild(f);
        }
        if (!manos.length) cont.appendChild(el("p", "sem-nota", "Nadie tiene la mano levantada."));
        manos.forEach((m, i) => {
            const n = nombre.get(m.arbitro_id), f = el("div", "sem-persona");
            const dar = boton("Dar la palabra", "sem-btn sem-btn-chico", () => palabra(m.arbitro_id, "dar"));
            dar.setAttribute("aria-label", "Dar la palabra a " + n);
            const baja = boton("Bajar la mano", "sem-btn sem-btn-sec sem-btn-chico", () => palabra(m.arbitro_id, "quitar"));
            baja.setAttribute("aria-label", "Bajar la mano de " + n);
            f.append(el("span", "sem-persona-nombre", "✋ " + (i + 1) + ". " + n), dar, baja);
            cont.appendChild(f);
        });
    }

    async function pintarParticipantes(cont) {
        let filas;
        try { filas = (await rpc("seminario_participantes_de", { p_sala: sala.id })) || []; }
        catch (e) { cont.textContent = "No se pudo leer la sala de espera: " + errorDe(e); return; }
        gente = filas;
        cont.textContent = "";
        const espera = filas.filter((f) => f.estado === "esperando");
        const dentro = filas.filter((f) => f.estado === "admitido");
        const h1 = el("h3", "sem-h3", "Sala de espera (" + espera.length + ")");
        cont.appendChild(h1);
        if (!espera.length) cont.appendChild(el("p", "sem-nota", "Nadie esperando."));
        espera.forEach((f) => {
            const fila = el("div", "sem-persona");
            fila.appendChild(el("span", "sem-persona-nombre", f.nombre));
            fila.appendChild(boton("Dejar entrar", "sem-btn sem-btn-chico", () => decidir(f.arbitro_id, "admitido", cont)));
            const no = boton("Rechazar", "sem-btn sem-btn-sec sem-btn-chico", () => decidir(f.arbitro_id, "rechazado", cont));
            no.setAttribute("aria-label", "Rechazar a " + f.nombre);
            fila.appendChild(no);
            cont.appendChild(fila);
        });
        if (espera.length > 1) {
            cont.appendChild(boton("Dejar entrar a todos los que esperan", "sem-btn sem-btn-sec", async () => {
                for (const f of espera) { try { await rpc("seminario_decidir", { p_sala: sala.id, p_arbitro: f.arbitro_id, p_estado: "admitido" }); } catch (e) { avisar(errorDe(e)); } }
                pintarParticipantes(cont);
            }));
        }
        cont.appendChild(el("h3", "sem-h3 sem-mt", "En la sala (" + dentro.length + ")"));
        if (!dentro.length) cont.appendChild(el("p", "sem-nota", "Todavía no dejaste entrar a nadie."));
        dentro.forEach((f) => {
            const fila = el("div", "sem-persona");
            fila.appendChild(el("span", "sem-persona-nombre", f.nombre));
            // La pizarra, a una persona a la vez.
            const tiene = sala.pizarra_de === f.arbitro_id;
            const pz = boton(tiene ? "Quitar la pizarra" : "✏️ Dar la pizarra", "sem-btn sem-btn-sec sem-btn-chico", async () => {
                try { await rpc("seminario_pizarra_permiso", { p_sala: sala.id, p_arbitro: tiene ? null : f.arbitro_id }); await recargarSala(); }
                catch (e) { avisar("No se pudo: " + errorDe(e)); }
                pintarParticipantes(cont);
            });
            pz.setAttribute("aria-label", (tiene ? "Quitarle la pizarra a " : "Darle la pizarra a ") + f.nombre);
            if (tiene) fila.classList.add("sem-con-pizarra");
            const b = boton("Sacar", "sem-btn sem-btn-sec sem-btn-chico", () => decidir(f.arbitro_id, "sacado", cont));
            b.setAttribute("aria-label", "Sacar de la sala a " + f.nombre);
            fila.append(pz, b);
            cont.appendChild(fila);
        });
    }

    async function decidir(arbitro, estado, cont) {
        try { await rpc("seminario_decidir", { p_sala: sala.id, p_arbitro: arbitro, p_estado: estado }); }
        catch (e) { avisar("No se pudo: " + errorDe(e)); }
        pintarParticipantes(cont);
    }

    // Las preguntas del tema que se proyecta, para lanzarlas.
    function pintarPreguntasDelTema(cont) {
        cont.textContent = "";
        const t = temaPorId(sala.tema);
        if (!t || !t.preguntas.length) return;
        const det = el("details", "sem-plegable sem-del-tema");
        det.appendChild(el("summary", "sem-h3", "Preguntas de este tema (" + t.preguntas.length + ")"));
        t.preguntas.forEach((q, i) => {
            const fila = el("div", "sem-persona");
            fila.appendChild(el("span", "sem-persona-nombre", (i + 1) + ". " + q.texto));
            const pregunta = { tipo: "pregunta", titulo: "Pregunta · " + t.titulo, texto: q.texto, opciones: q.opciones };
            if (q.fen) pregunta.fen = q.fen;
            fila.appendChild(boton("Lanzar", "sem-btn sem-btn-chico", (ev) => lanzar({ id: t.id + "#" + (i + 1), segundos: 45, pregunta, correcta: q.correcta, solucion: { explicacion: q.explicacion || "" } }, ev.currentTarget)));
            det.appendChild(fila);
        });
        cont.appendChild(det);
    }

    /* «Casos y prácticas»: todo el Aula de Arbitraje para lanzarlo acá. Se baja
       al abrirlo (js/arbitro-seminario/ejercicios.js). */
    function panelEjercicios() {
        const det = el("details", "sem-plegable sem-casos");
        det.appendChild(el("summary", "sem-h3", "Casos y prácticas del Aula de Arbitraje"));
        const cont = el("div", "sem-casos-caja");
        det.appendChild(cont);
        let listo = false;
        det.addEventListener("toggle", async () => {
            if (!det.open || listo) return;
            listo = true;
            cont.textContent = "Cargando los casos…";
            let todos;
            try { todos = await window.SeminarioEjercicios.cargar(); }
            catch (e) { listo = false; cont.textContent = "No se pudieron cargar los casos: " + errorDe(e) + ". Cierra y vuelve a abrir esta sección."; return; }
            cont.textContent = "";
            const grupos = [...new Set(todos.map((x) => x.grupo))];
            const tipo = el("select", "sem-input"), tLab = el("label", "sem-label", "Tipo");
            tipo.id = "sem-casos-tipo"; tLab.htmlFor = tipo.id;
            grupos.forEach((g) => { const o = el("option", null, g + " (" + todos.filter((x) => x.grupo === g).length + ")"); o.value = g; tipo.appendChild(o); });
            const bus = el("input", "sem-input"), bLab = el("label", "sem-label", "Buscar");
            bus.type = "search"; bus.id = "sem-casos-buscar"; bLab.htmlFor = bus.id; bus.placeholder = "reloj, tablas, celular…";
            const f = el("div", "sem-fila sem-controles sem-sin-margen");
            f.append(tLab, tipo, bLab, bus);
            const cuantos = el("p", "sem-nota"), lista = el("div");
            cuantos.setAttribute("role", "status");
            cont.append(f, cuantos, lista);
            const llano = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
            const indice = new Map(todos.map((x) => [x, llano([x.titulo, x.nivel, x.pregunta.escena || "", x.pregunta.texto].join(" "))]));
            let tope = 12;
            const pintar = () => {
                const pal = llano(bus.value).split(/\s+/).filter(Boolean);
                const hay = todos.filter((x) => x.grupo === tipo.value && pal.every((p) => indice.get(x).includes(p)));
                lista.textContent = "";
                cuantos.textContent = hay.length ? hay.length + (hay.length === 1 ? " ejercicio." : " ejercicios.") : "Ninguno de este tipo dice eso. Prueba con otra palabra u otro tipo.";
                hay.slice(0, tope).forEach((x) => lista.appendChild(filaEjercicio(x)));
                if (hay.length > tope) lista.appendChild(boton("Ver más", "sem-btn sem-btn-sec", () => { tope += 24; pintar(); }));
            };
            const deNuevo = () => { tope = 12; pintar(); };
            tipo.addEventListener("change", deNuevo);
            bus.addEventListener("input", deNuevo);
            pintar();
        });
        return det;
    }
    function filaEjercicio(x) {
        const caja2 = el("div", "sem-caso");
        const fila = el("div", "sem-persona");
        const txt = el("span", "sem-persona-nombre", x.titulo);
        if (x.nivel) txt.appendChild(el("span", "sem-chip", x.nivel));
        const ver = boton("Ver", "sem-btn sem-btn-sec sem-btn-chico"), previa = el("div", "sem-previa");
        previa.hidden = true;
        ver.setAttribute("aria-expanded", "false");
        ver.setAttribute("aria-label", "Ver antes de lanzar: " + x.titulo);
        ver.addEventListener("click", () => {
            previa.hidden = !previa.hidden;
            ver.setAttribute("aria-expanded", String(!previa.hidden));
            ver.textContent = previa.hidden ? "Ver" : "Ocultar";
            if (previa.childElementCount) return;
            const p = x.pregunta;
            enunciado(previa, p);
            previa.appendChild(el("p", "sem-estado", p.texto));
            if (p.opciones) { const ul = el("ul", "sem-conteo"); p.opciones.forEach((o, k) => ul.appendChild(el("li", k === x.correcta ? "sem-bien" : "", o + (k === x.correcta ? "  ✓ correcta" : "")))); previa.appendChild(ul); }
            if (p.campos) valoresBuenos(previa, p, x.solucion);
            explicacion(previa, x.solucion.explicacion);
        });
        const va = boton("Lanzar", "sem-btn sem-btn-chico", (ev) => lanzar(x, ev.currentTarget));
        va.setAttribute("aria-label", "Lanzar: " + x.titulo);
        fila.append(txt, ver, va);
        caja2.append(fila, previa);
        return caja2;
    }

    /* Lanza un ejercicio { id, segundos, pregunta, correcta, solucion }. La
       solución NO sale de esta pestaña hasta «Mostrar la respuesta». */
    async function lanzar(x, btn) {
        if (sala.pregunta_id && sala.correcta == null && !sala.solucion && window.Avisos && Avisos.confirmar &&
            !(await Avisos.confirmar("Hay una pregunta en curso. Si lanzas otra, la actual se quita.", { titulo: "¿Lanzar otra?", aceptar: "Lanzar esta", cancelar: "Seguir con la actual" }))) return;
        if (btn) btn.disabled = true;
        const pregunta = Object.assign({}, x.pregunta);
        const id = x.id + "-" + Date.now().toString(36);
        let buena = null;
        if (pregunta.opciones) {
            const orden = barajar(pregunta.opciones.length);
            buena = orden.indexOf(x.correcta);
            pregunta.opciones = orden.map((k) => x.pregunta.opciones[k]);
        }
        try {
            await rpc("seminario_lanzar", { p_sala: sala.id, p_pregunta_id: id, p_pregunta: pregunta, p_segundos: reglasLanzar.segundos() || x.segundos, p_puede_cambiar: reglasLanzar.cambiar() });
            pregActual = { id, buena, solucion: x.solucion };
            guardarPregunta();
            await pintarConteo();
            esc.caja.scrollIntoView({ block: "nearest", behavior: quieto() ? "auto" : "smooth" });
        } catch (e) { avisar("No se pudo lanzar: " + errorDe(e)); }
        if (btn) btn.disabled = false;
    }

    /* La pregunta en curso, encima de la diapositiva. El enunciado se pinta una
       vez por pregunta; con cada respuesta cambia solo el conteo, para no
       devolver a cero el tablero que el instructor está recorriendo. */
    let turnoConteo = 0;
    async function pintarConteo() {
        if (!esc || !sala) return;
        const turno = ++turnoConteo;
        await recargarSala();
        if (turno !== turnoConteo) return;
        if (!sala.pregunta_id || !sala.pregunta) { pararReloj("pregunta"); conteo = null; esc.capa.textContent = ""; esc.pregunta(false); return; }
        const id = sala.pregunta_id, p = sala.pregunta;
        let resp = [];
        try { resp = (await rpc("seminario_respuestas_de", { p_sala: sala.id, p_pregunta_id: id })) || []; } catch (e) { /* sin conteo */ }
        if (turno !== turnoConteo) return;
        const nueva = !conteo || conteo.id !== id;
        if (nueva) {
            const tiempo = el("span", "sem-tiempo");
            const marco = marcoPregunta(p.titulo || "Pregunta en curso", p.texto, tiempo);
            enunciado(marco.cuerpo, p);
            const res = el("div", "sem-resultado");
            marco.cuerpo.appendChild(res);
            marco.art.classList.add("sem-pregunta-viva");
            esc.capa.replaceChildren(marco.art);
            conteo = { id, tiempo, res };
        }
        esc.pregunta(true, nueva);
        const t = conteo.res, tiempo = conteo.tiempo;
        const conocida = pregActual && pregActual.id === id ? pregActual : null;
        const mostrada = sala.correcta != null || !!sala.solucion;
        const solucion = sala.solucion || (conocida && conocida.solucion) || {};
        const dentro = gente.filter((f) => f.estado === "admitido").length;
        t.textContent = "";
        if (p.opciones) {
            const buena = sala.correcta != null ? sala.correcta : conocida ? conocida.buena : null;
            const ul = el("ul", "sem-conteo");
            p.opciones.forEach((o, k) => {
                const n = resp.filter((r) => r.opcion === k).length;
                ul.appendChild(el("li", sala.correcta === k ? "sem-bien" : "", String.fromCharCode(65 + k) + ". " + o + " — " + n + (n === 1 ? " respuesta" : " respuestas") + (buena === k ? "  (correcta)" : "")));
            });
            t.appendChild(ul);
        }
        t.appendChild(el("p", "sem-nota", resp.length + (resp.length === 1 ? " persona contestó" : " personas contestaron") + (dentro ? " de " + dentro + " en la sala" : "") + ". " +
            (sala.puede_cambiar ? "Pueden cambiar su respuesta." : "La respuesta no se puede cambiar.")));
        // En un caso de cálculo el instructor ve desde ya cómo va cada uno.
        if (resp.length && (mostrada || (p.campos && conocida))) {
            const quien = el("ul", "sem-quien");
            resp.forEach((r) => {
                if (p.campos) {
                    const c = window.SeminarioEjercicios.corregir(p, r.datos, solucion);
                    quien.appendChild(el("li", c.ok ? "sem-bien" : "sem-mal", (c.ok ? "✓ " : "✗ ") + r.nombre + ": " + c.bien + " de " + c.total + " bien"));
                } else {
                    const ok = r.opcion === sala.correcta;
                    quien.appendChild(el("li", ok ? "sem-bien" : "sem-mal", (ok ? "✓ " : "✗ ") + r.nombre + ": " + String.fromCharCode(65 + r.opcion)));
                }
            });
            t.appendChild(quien);
        }
        const botones = el("div", "sem-fila sem-controles sem-sin-margen");
        if (mostrada) {
            pararReloj("pregunta");
            tiempo.textContent = "Respuesta mostrada";
            if (p.campos) valoresBuenos(t, p, solucion);
            explicacion(t, solucion.explicacion);
        } else {
            cuentaAtras("pregunta", tiempo, sala.pregunta_hasta);
            if (conocida) {
                botones.appendChild(boton("Mostrar la respuesta", "sem-btn", async () => {
                    try { await rpc("seminario_resolver", { p_sala: sala.id, p_correcta: conocida.buena, p_solucion: conocida.solucion || {} }); } catch (e) { avisar(errorDe(e)); }
                    pintarConteo();
                }));
            } else {
                t.appendChild(el("p", "sem-nota", "Esta pregunta se lanzó desde otra pestaña: vuelve a lanzarla para mostrar la respuesta."));
            }
        }
        botones.appendChild(boton("Quitar la pregunta", "sem-btn sem-btn-sec", async () => {
            try { await rpc("seminario_quitar_pregunta", { p_sala: sala.id }); } catch (e) { avisar(errorDe(e)); }
            pintarConteo();
        }));
        t.appendChild(botones);
    }

    async function pintarExamenInstructor(cont) {
        await recargarSala();
        cont.textContent = "";
        cont.appendChild(el("h3", "sem-h3 sem-mt", "Examen de práctica"));
        cont.appendChild(el("p", "sem-nota", EXAMEN_PREGUNTAS + " preguntas al azar del banco del curso, " + EXAMEN_MINUTOS + " minutos, nota sobre 100 (se aprueba con 80)."));
        cont.appendChild(boton(sala.examen_abierto ? "Cerrar el examen" : "Abrir el examen", "sem-btn", async () => {
            try { await rpc("seminario_examen", { p_sala: sala.id, p_abierto: !sala.examen_abierto }); } catch (e) { avisar(errorDe(e)); }
            pintarExamenInstructor(cont);
        }));
        let notas = [];
        try { notas = (await rpc("seminario_examenes_de", { p_sala: sala.id })) || []; } catch (e) { /* sin notas */ }
        if (notas.length) {
            const tabla = el("table", "sem-notas");
            const tr0 = el("tr");
            ["Árbitro", "Correctas", "Nota"].forEach((x) => tr0.appendChild(el("th", null, x)));
            tabla.appendChild(tr0);
            notas.forEach((n) => {
                const tr = el("tr");
                tr.appendChild(el("td", null, n.nombre));
                tr.appendChild(el("td", null, n.aciertos + " / " + n.total));
                tr.appendChild(el("td", null, notaTexto(n.nota) + (Number(n.nota) >= APROBAR ? " · aprobado" : "")));
                tabla.appendChild(tr);
            });
            cont.appendChild(tabla);
            pintarPorPregunta(cont, notas);
        }
        cont.appendChild(boton("Actualizar las notas", "sem-btn sem-btn-sec", () => pintarExamenInstructor(cont)));
    }

    /* Las notas pregunta por pregunta: qué pregunta se le cae a la sala (la
       peor arriba) y, por árbitro, cuáles acertó y cuáles no. Cada fila del
       detalle trae su enunciado: se empareja por el texto, y por el índice
       solo si no lo hay, para no colgar una respuesta en otra pregunta si el
       banco cambió de orden. */
    function preguntaDe(d) {
        const porTexto = d.t ? C.examen.find((q) => q.texto === d.t) : null;
        return porTexto || (!d.t && C.examen[d.i]) || null;
    }
    function pintarPorPregunta(cont, notas) {
        const con = notas.filter((n) => Array.isArray(n.detalle) && n.detalle.length);
        if (!con.length) return;
        const porPreg = new Map();
        con.forEach((n) => n.detalle.forEach((d) => {
            const q = preguntaDe(d), clave2 = d.t || (q && q.texto) || "Pregunta " + (Number(d.i) + 1);
            const f = porPreg.get(clave2) || { texto: clave2, q, bien: 0, total: 0, fallaron: [] };
            f.total++;
            if (d.ok) f.bien++; else f.fallaron.push(n.nombre);
            porPreg.set(clave2, f);
        }));
        const filas = [...porPreg.values()].sort((a, b) => a.bien / a.total - b.bien / b.total || b.total - a.total);
        const cajaP = el("details", "sem-por-pregunta");
        cajaP.appendChild(el("summary", null, "Notas por pregunta (" + filas.length + ")"));
        cajaP.appendChild(el("p", "sem-nota", "Primero las que más se fallaron. " + con.length + (con.length === 1 ? " examen" : " exámenes") + " con el detalle" + (con.length < notas.length ? " (los entregados antes del 20/12 no lo traen)" : "") + "."));
        const t = el("table", "sem-notas");
        const cab = el("tr");
        ["Pregunta", "Acertaron", "La fallaron"].forEach((x) => cab.appendChild(el("th", null, x)));
        t.appendChild(cab);
        filas.forEach((f) => {
            const tr = el("tr");
            const pct = Math.round(f.bien * 100 / f.total);
            const td = el("td", null, f.texto);
            if (f.q) td.appendChild(el("span", "sem-nota sem-bloque", "Correcta: " + f.q.opciones[f.q.correcta]));
            tr.append(td, el("td", null, f.bien + " de " + f.total + " (" + pct + " %)"), el("td", null, f.fallaron.length ? f.fallaron.join(", ") : "Nadie"));
            t.appendChild(tr);
        });
        cajaP.appendChild(t);
        cont.appendChild(cajaP);

        const cajaA = el("details", "sem-por-pregunta");
        cajaA.appendChild(el("summary", null, "Cada árbitro, pregunta por pregunta"));
        con.forEach((n) => {
            const d2 = el("details", "sem-por-arbitro");
            d2.appendChild(el("summary", null, n.nombre + ": " + n.aciertos + " de " + n.total + " · " + notaTexto(n.nota)));
            const ol = el("ol", "sem-revision");
            n.detalle.forEach((d) => {
                const q = preguntaDe(d);
                const li = el("li", d.ok ? "sem-bien" : "sem-mal"), tx = el("div", "sem-rev-t");
                tx.appendChild(el("p", "sem-rev-q", (d.ok ? "✓ Bien: " : "✗ Mal: ") + (d.t || (q && q.texto) || "Pregunta " + (Number(d.i) + 1))));
                if (q && !d.ok) tx.appendChild(el("p", null, "Correcta: " + q.opciones[q.correcta] + (d.r == null ? " · Sin responder" : q.opciones[d.r] != null ? " · Contestó: " + q.opciones[d.r] : "")));
                li.appendChild(tx);
                ol.appendChild(li);
            });
            d2.appendChild(ol);
            cajaA.appendChild(d2);
        });
        cont.appendChild(cajaA);
    }

    // ============================================================ arranque
    async function iniciar() {
        caja = $("seminario");
        if (!caja || !C || !window.sb) return;
        try {
            const { data: { session } } = await sb.auth.getSession();
            if (!session) return;
            yo = session.user.id;
            const perfil = await sb.from("profiles").select("role, is_admin").eq("id", yo).maybeSingle();
            soyAdmin = !!(perfil.data && perfil.data.is_admin);
            const esArbitro = perfil.data && perfil.data.role === "arbitro";
            if (esArbitro) { $("seminario-caja").hidden = false; return vistaArbitro(); }
            const puede = await sb.rpc("arbitros_puedo_dar");
            if (!puede.error && Array.isArray(puede.data) && puede.data.length) {
                $("seminario-caja").hidden = false;
                return vistaInstructor();
            }
        } catch (e) {
            if (caja) caja.textContent = "No se pudo cargar la sala de seminario: " + errorDe(e);
        }
    }
    window.addEventListener("pagehide", () => { soltarCanales(); clearInterval(sondeo); Object.keys(relojes).forEach(pararReloj); });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();

    // Para el verificador.
    window.SeminarioArbitraje = { TEMAS, diapositiva, barajar };
})();

/*! rev bfb5bbb0d2d82f9f */
