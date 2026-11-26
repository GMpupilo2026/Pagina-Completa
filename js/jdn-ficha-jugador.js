/* La ficha de un jugador en «Proyección JDN» (jdn-proyeccion.html): se abre
   desde su nombre, en la tabla de jugadores y en las tarjetas de «Posibles
   equipos 2027», y muestra su trayectoria de 2026: TODOS los torneos de
   chess-results que jugó ese año (jdn_actividad: los de Costa Rica y los de afuera de
   arbitros_cr_cr, los estudiantiles y los de los JDN), uno por fila, en orden
   de fecha, con sus totales por ritmo. Debajo, lo que jugó en los JDN y los
   enlaces a su ficha de Resultados JDN y a su historial estudiantil.

   El rendimiento de cada torneo es el lineal: Elo medio de los rivales con
   Elo + 400 × (2 × porcentaje − 1) contra ellos. Es una aproximación (no la
   tabla de FIDE) y solo sale cuando hubo rivales con Elo. Lo arma
   js/jdn-proyeccion.js, que le pasa sus ayudantes en iniciar(). Ver «La ficha
   de cada jugador» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    let ctx = null, dialogo = null, cuerpo = null, titulo = null, volverA = null;

    const TIPOS = { suizo: "Suizo", rr: "Todos contra todos", equipos: "Por equipos" };
    const RITMOS = ["clásico", "rápido", "blitz"];
    const TH = "px-3 py-2 text-left font-semibold";
    const THN = TH + " text-right";

    function rendimiento(rival, puntos, n) {
        if (!rival || !n) return null;
        return Math.round(rival + 400 * (2 * puntos / n - 1));
    }

    function armarDialogo() {
        const el = ctx.el;
        titulo = el("h2", { id: "ficha-jugador-titulo", class: "font-serif text-xl font-bold text-brand-800 dark:text-white" });
        const cerrar = el("button", { type: "button", class: "shrink-0 text-sm font-semibold px-3 py-1.5 rounded-lg bg-brand-100 dark:bg-brand-800 hover:bg-brand-200 dark:hover:bg-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500" }, "Cerrar la ficha");
        cerrar.addEventListener("click", () => dialogo.close());
        cuerpo = el("div", { class: "mt-4 space-y-5" });
        dialogo = el("dialog", { id: "ficha-jugador", "aria-labelledby": "ficha-jugador-titulo", class: "w-[calc(100%-2rem)] max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl p-0 bg-white dark:bg-brand-900 text-brand-800 dark:text-white backdrop:bg-black/50" },
            el("div", { class: "p-5 sm:p-6" }, el("div", { class: "flex items-start justify-between gap-3" }, titulo, cerrar), cuerpo));
        // Al cerrar, el foco vuelve al nombre que la abrió.
        dialogo.addEventListener("close", () => { if (volverA && volverA.isConnected) volverA.focus(); });
        // Un clic en el fondo (fuera del recuadro) también la cierra.
        dialogo.addEventListener("click", (e) => { if (e.target === dialogo) dialogo.close(); });
        document.body.append(dialogo);
    }

    function dato(etiqueta, valor) {
        const el = ctx.el;
        return el("div", {}, el("dt", { class: "text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300" }, etiqueta), el("dd", { class: "font-semibold" }, valor || "—"));
    }

    function enlace(href, texto, fuera) {
        return ctx.el("a", Object.assign({ href, class: "underline underline-offset-2 hover:no-underline" }, fuera ? { target: "_blank", rel: "noopener" } : {}), texto);
    }

    function cabecera(j) {
        const el = ctx.el;
        const comite = (anio) => j["comite_" + anio] ? j["comite_" + anio] + (ctx.traslados[j["estado_" + anio]] ? " · " + ctx.traslados[j["estado_" + anio]] : "") : "No jugó";
        const fide = [j.fide_estandar, j.fide_rapido, j.fide_blitz].map((x) => x || "—").join(" · ");
        return el("dl", { class: "grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 text-sm" },
            dato("Categoría 2027", j.oficial ? j.categoria_2027 : (j.natural ? j.natural + " (posible)" : "—")),
            dato("Edad en 2027", j.edad != null ? j.edad + " años" : ""),
            dato("Comité 2025", comite(2025)),
            dato("Comité 2026", comite(2026)),
            dato("Comité 2027", j.comite_2027 || (j.posible ? "Posible, sin inscribir" : "No juega 2027")),
            dato("Elo nacional", j.elo_nacional ? String(j.elo_nacional) : ""),
            dato("FIDE (estándar · rápido · blitz)", j.fide_id ? enlace("https://ratings.fide.com/profile/" + encodeURIComponent(j.fide_id), (j.titulo ? j.titulo + " " : "") + fide, true) : "No encontrado"),
            dato("En línea", (j.lichess || j.chesscom) ? el("span", {},
                j.lichess ? enlace("https://lichess.org/@/" + encodeURIComponent(j.lichess), "Lichess: " + j.lichess, true) : null,
                j.lichess && j.chesscom ? " · " : null,
                j.chesscom ? enlace("https://www.chess.com/member/" + encodeURIComponent(j.chesscom), "Chess.com: " + j.chesscom, true) : null) : ""));
    }

    // Los totales del año: uno por ritmo y el general, en una tabla corta.
    function totales(a) {
        const el = ctx.el;
        const fila = (nombre, lista) => {
            let partidas = 0, puntos = 0, con = 0, suma = 0, ptsCon = 0;
            for (const f of lista) {
                partidas += f.partidas; puntos += Number(f.puntos);
                if (f.con_elo && f.elo_rivales) { con += f.con_elo; suma += f.con_elo * f.elo_rivales; ptsCon += Number(f.puntos_elo); }
            }
            const riv = con ? Math.round(suma / con) : null;
            const ren = rendimiento(riv, ptsCon, con);
            return el("tr", {}, ctx.td(nombre), ctx.td(lista.length, 1), ctx.td(partidas, 1), ctx.td(ctx.decimal(puntos), 1),
                ctx.td(partidas ? Math.round(100 * puntos / partidas) + " %" : "—", 1), ctx.td(riv || "—", 1), ctx.td(ren || "—", 1));
        };
        const filas = RITMOS.filter((r) => a.lista.some((f) => f.ritmo === r)).map((r) => fila(r[0].toUpperCase() + r.slice(1), a.lista.filter((f) => f.ritmo === r)));
        if (a.lista.some((f) => !f.ritmo)) filas.push(fila("Sin ritmo escrito", a.lista.filter((f) => !f.ritmo)));
        const total = fila("Todo 2026", a.lista);
        total.classList.add("font-semibold");
        return el("div", { class: "overflow-x-auto rounded-xl border border-brand-100 dark:border-brand-800" },
            el("table", { class: "w-full text-sm" },
                el("caption", { class: "sr-only" }, "Totales de 2026 por ritmo"),
                el("thead", { class: "text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300" }, el("tr", {},
                    el("th", { scope: "col", class: TH }, "Ritmo"), el("th", { scope: "col", class: THN }, "Torneos"), el("th", { scope: "col", class: THN }, "Partidas"),
                    el("th", { scope: "col", class: THN }, "Puntos"), el("th", { scope: "col", class: THN }, "%"), el("th", { scope: "col", class: THN }, "Elo medio de rivales"),
                    el("th", { scope: "col", class: THN }, "Rendimiento (aprox.)"))),
                el("tbody", {}, ...filas, total)));
    }

    // Todos los torneos del año, en orden de fecha.
    function torneos(a) {
        const el = ctx.el;
        const filas = a.lista.map((f) => {
            const ren = rendimiento(f.elo_rivales, Number(f.puntos_elo), f.con_elo);
            const dif = f.elo && f.con_elo && f.elo_rivales ? Number(f.puntos_elo) - f.con_elo * ctx.esperado(f.elo, f.elo_rivales) : null;
            return el("tr", {},
                ctx.td(f.inicio ? ctx.fechaCorta(f.inicio) : "—"),
                el("td", { class: ctx.TDP + " min-w-[16rem]" }, enlace(ctx.enlaceCr(f.tnr), f.torneo, true)),
                ctx.td(f.ritmo || "—"),
                ctx.td(TIPOS[f.tipo] || f.tipo),
                ctx.td(f.elo || "—", 1),
                ctx.td(f.partidas, 1),
                ctx.td(ctx.decimal(Number(f.puntos)), 1),
                ctx.td(f.partidas ? Math.round(100 * Number(f.puntos) / f.partidas) + " %" : "—", 1),
                ctx.td(f.con_elo && f.elo_rivales ? `${f.elo_rivales} (${f.con_elo})` : "—", 1),
                ctx.td(ren || "—", 1),
                ctx.td(dif != null ? (dif >= 0 ? "+" : "−") + ctx.decimal(Math.abs(Math.round(dif * 10) / 10)) : "—", 1));
        });
        return el("div", { class: "overflow-x-auto rounded-xl border border-brand-100 dark:border-brand-800" },
            el("table", { class: "w-full text-sm" },
                el("caption", { class: "sr-only" }, "Todos sus torneos de 2026 en chess-results, en orden de fecha"),
                el("thead", { class: "text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300" }, el("tr", {},
                    el("th", { scope: "col", class: TH }, "Fecha"), el("th", { scope: "col", class: TH }, "Torneo"), el("th", { scope: "col", class: TH }, "Ritmo"),
                    el("th", { scope: "col", class: TH }, "Sistema"), el("th", { scope: "col", class: THN }, "Su Elo"), el("th", { scope: "col", class: THN }, "Partidas"),
                    el("th", { scope: "col", class: THN }, "Puntos"), el("th", { scope: "col", class: THN }, "%"),
                    el("th", { scope: "col", class: THN }, "Elo medio de rivales (partidas)"), el("th", { scope: "col", class: THN }, "Rendimiento (aprox.)"),
                    el("th", { scope: "col", class: THN }, "Sobre lo esperado"))),
                el("tbody", {}, ...filas)));
    }

    function pintar(j) {
        const el = ctx.el;
        titulo.textContent = j.nombre;
        const a = j.actividad;
        const partes = [
            el("p", { class: "text-sm text-brand-500 dark:text-brand-300" }, `${j.identificacion} · nació el ${ctx.fechaCorta(j.nacimiento)}`),
            cabecera(j),
            el("h3", { class: "font-serif text-lg font-bold text-brand-800 dark:text-white" }, "Su trayectoria en 2026 (chess-results)"),
        ];
        if (a) {
            partes.push(
                el("p", { class: "text-sm" }, el("span", { class: "font-semibold" }, ctx.textoActividad(a)), ctx.textoFuerza(a) ? " · " + ctx.textoFuerza(a) : ""),
                totales(a),
                el("h4", { class: "font-semibold text-brand-800 dark:text-white" }, `Los ${a.torneos === 1 ? "" : a.torneos + " "}torneo${a.torneos === 1 ? "" : "s"}, del primero al último`),
                torneos(a),
                el("p", { class: "text-xs text-brand-500 dark:text-brand-300" }, "Todos los torneos de 2026 en chess-results en que aparece con su nombre: los de Costa Rica, los de afuera donde jugaron ticos, los estudiantiles y los de los JDN. Una partida ganada sin jugar o un bye no cuentan. En los torneos por equipos, chess-results no da los rivales: solo partidas y puntos. «Rendimiento» es el Elo medio de los rivales con Elo más 400 × (2 × porcentaje − 1) contra ellos; «sobre lo esperado» compara sus puntos con lo que su Elo de ese torneo hacía esperar."));
        } else {
            partes.push(el("p", { class: "text-sm text-brand-600 dark:text-brand-300" }, "No aparece en ningún torneo de 2026 de chess-results con este nombre."));
        }
        if (window.JdnAnalisis) partes.push(...analisis(j));
        const jdn = [...(j.jdn2025 || []).map((t) => "2025 · " + t), ...(j.jdn2026 || []).map((t) => "2026 · " + t)];
        if (jdn.length || j.fichaJdn || j.historial) {
            partes.push(el("h3", { class: "font-serif text-lg font-bold text-brand-800 dark:text-white" }, "En los JDN y los estudiantiles"),
                jdn.length ? el("ul", { class: "text-sm list-disc pl-5 space-y-1" }, ...jdn.map((t) => el("li", {}, t))) : null,
                el("p", { class: "text-sm space-x-3" },
                    j.fichaJdn ? enlace(j.fichaJdn, "Su ficha en Resultados JDN") : null,
                    j.historial ? enlace(j.historial, "Su historial estudiantil" + (j.resumenHistorial ? " (" + j.resumenHistorial + ")" : "")) : null));
        }
        cuerpo.replaceChildren(...partes.filter(Boolean));
    }

    // Los análisis que el entrenador anotó de este jugador (js/jdn-analisis.js)
    // y el botón para anotar uno nuevo: cierra la ficha y deja listo el
    // formulario de «Mis análisis» con el jugador puesto.
    function analisis(j) {
        const el = ctx.el;
        const suyos = JdnAnalisis.de(String(j.identificacion));
        const anotar = el("button", { type: "button", class: "text-sm font-semibold px-4 py-2 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500" }, "Anotar un análisis de este jugador");
        anotar.addEventListener("click", () => {
            volverA = null;
            dialogo.close();
            JdnAnalisis.nuevo({ identificacion: String(j.identificacion), comite: j.comite_2027 || j.comite_2026 || j.comite_2025 || null, categoria: j.categoria || null });
        });
        return [
            el("h3", { class: "font-serif text-lg font-bold text-brand-800 dark:text-white" }, "Tus análisis de este jugador"),
            suyos.length
                ? el("ul", { class: "space-y-2" }, ...suyos.map((a) => el("li", { class: "rounded-xl border border-brand-100 dark:border-brand-800 p-3" },
                    el("p", { class: "font-semibold" }, a.titulo),
                    el("p", { class: "text-xs text-brand-500 dark:text-brand-300" }, JdnAnalisis.cuando(a)),
                    a.texto ? el("p", { class: "mt-1 text-sm whitespace-pre-wrap break-words" }, a.texto) : null)))
                : el("p", { class: "text-sm text-brand-600 dark:text-brand-300" }, "Todavía no has anotado ninguno."),
            el("p", {}, anotar),
        ];
    }

    function abrir(j, desde) {
        if (!ctx) return;
        if (!dialogo) armarDialogo();
        volverA = desde || document.activeElement;
        pintar(j);
        dialogo.showModal();
        dialogo.scrollTop = 0;
    }

    // El nombre que abre la ficha: un botón con el aspecto de un enlace.
    function boton(j, clase) {
        const b = ctx.el("button", { type: "button", class: (clase || "font-semibold") + " text-left underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500", "aria-haspopup": "dialog", title: "Ver su ficha: todos sus torneos de 2026" }, j.nombre);
        b.addEventListener("click", () => abrir(j, b));
        return b;
    }

    function iniciar(c) { ctx = c; }

    window.JdnFicha = { iniciar, abrir, boton };
})();

/*! rev bfb5bbb0d2d82f9f */
