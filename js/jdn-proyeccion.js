/* El código de jdn-proyeccion.html: la proyección JDN por comité.

   - Los datos están en jdn_inscripciones: cada persona inscrita en la próxima
     eliminatoria de los JDN(P), tal como la exporta el sistema del ICODER (no
     chess-results), con su cédula y su fecha de nacimiento. Es una
     herramienta de arbitraje con licencia (RLS: tengo_herramienta
     ('jdn-proyeccion')), igual que jdn-comites; la tabla se llena a mano con
     cada export nuevo.
   - «Activos 2026» cruza el nombre de cada atleta con los mismos datos de
     «Ajedrez estudiantil» que usa historial-jugador.html (js/jde-datos.js):
     si alguien con ese nombre jugó un torneo estudiantil en 2026, se marca
     como activo. Es el mismo criterio de esa herramienta (una persona es su
     nombre), con la misma limitación: dos personas con el mismo nombre
     quedan juntas.
   - «Elo Nacional» cruza el mismo nombre con elo_nacional_activos: los
     menores de 20 años que ajedrezcostarica.com/es/national-rating marca
     como activos, con su club. Ahí el nombre ya viene «Apellidos, Nombre»,
     igual que en jdn_inscripciones (los dos lo arman igual desde su propia
     fuente), así que la comparación es por el nombre completo normalizado,
     no por palabra suelta como en «Activos 2026».

   Ver «Proyección JDN por comité» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const $ = (id) => document.getElementById(id);

    // Los comités del dueño del sitio: van primero, marcados con ⭐.
    const MIS_COMITES = ["San José", "Pérez Zeledón"];

    const ESTADOS = {
        "REGISTRADO": { texto: "Registrado", emoji: "✅", grupo: "registrado" },
        "APROBADO ICODER": { texto: "Aprobado por ICODER", emoji: "🟦", grupo: "tramite" },
        "PASE CANTONAL": { texto: "Pase cantonal", emoji: "🟨", grupo: "tramite" },
        "DEBEN CORREGIR LO SOLICITADO": { texto: "Debe corregir", emoji: "🟧", grupo: "tramite" },
        "NO CONVOCATORIA": { texto: "No convocado", emoji: "⬛", grupo: "fuera" },
    };
    function estadoInfo(estado) { return ESTADOS[estado] || { texto: estado, emoji: "", grupo: "tramite" }; }
    function grupoEdad(categoria) {
        if (categoria.startsWith("U-12")) return "u12";
        if (categoria.startsWith("U-16")) return "u16";
        if (categoria.startsWith("U-20")) return "u20";
        return null; // CUERPO TÉCNICO
    }

    const slug = (n) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    // «AAAA-MM-DD» a «DD/MM/AAAA» sin pasar por Date (nunca se lee un día de
    // calendario con new Date("AAAA-MM-DD"): corre el riesgo de leerlo en UTC).
    function fechaCorta(iso) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
        return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
    }

    async function leerInscripciones() {
        const filas = [];
        for (let desde = 0; ; desde += 1000) {
            const { data, error } = await sb.from("jdn_inscripciones")
                .select("comite,tipo,nombre,categoria,estado,identificacion,nacimiento")
                .order("comite").order("nombre")
                .range(desde, desde + 999);
            if (error) throw error;
            filas.push(...data);
            if (data.length < 1000) return filas;
        }
    }

    async function leerEloNacional() {
        const filas = [];
        for (let desde = 0; ; desde += 1000) {
            const { data, error } = await sb.from("elo_nacional_activos")
                .select("nombre,club,edad")
                .range(desde, desde + 999);
            if (error) throw error;
            filas.push(...data);
            if (data.length < 1000) return filas;
        }
    }

    // Las dos tablas arman el nombre igual, «Apellidos, Nombre» desde su
    // propia fuente (el export del ICODER y el Elo Nacional), así que se
    // compara el nombre completo normalizado, sin la coincidencia parcial
    // por palabra que usa «Activos 2026» contra Ajedrez estudiantil.
    function eloPorNombreDe(filas) {
        const m = new Map();
        for (const f of filas) {
            const k = JdeDatos.normalizar(f.nombre);
            if (k && !m.has(k)) m.set(k, f);
        }
        return m;
    }

    // Busca a la misma persona en los datos de Ajedrez estudiantil (JDE) por
    // nombre, igual que historial-jugador.html: cada palabra del nombre debe
    // aparecer en la clave normalizada del jugador.
    function activoEn2026(nombre, datosJde) {
        if (!datosJde) return null;
        const partes = JdeDatos.normalizar(nombre).split(" ").filter(Boolean);
        if (!partes.length) return { activo: false, clave: null };
        const candidatos = datosJde.jugadores.filter((j) => j.part.length && partes.every((p) => j.clave.includes(p)));
        const conTorneo2026 = candidatos.find((j) => j.part.some((p) => p.torneo.anio === 2026));
        return { activo: !!conTorneo2026, clave: (conTorneo2026 || candidatos[0] || {}).clave || null };
    }

    /* El historial de un jugador de los JDN en «Ajedrez estudiantil»
       (historial-jugador.html): todos los torneos de chess-results que jugó y
       lo de 2026 resumido. Más estricto que activoEn2026, porque acá se
       enlaza a una persona: todas las palabras del nombre de chess-results
       (al menos tres) tienen que estar en el del ICODER, o los dos nombres ser
       iguales, y tiene que haber UNA sola persona así. Con dos que se llaman
       igual no se enlaza a ninguna: mandar al historial de otro es peor que
       no mandar. */
    const ANIO_HISTORIAL = 2026;
    function historialDe(nombre, datosJde) {
        if (!datosJde) return null;
        const partes = JdeDatos.normalizar(nombre).split(" ").filter(Boolean);
        if (partes.length < 2) return null;
        const mias = new Set(partes);
        const cands = datosJde.jugadores.filter((j) => {
            if (!j.part.length) return false;
            const w = j.clave.split(" ").filter(Boolean);
            const iguales = w.length === mias.size && w.every((x) => mias.has(x));
            return iguales || (w.length >= 3 && w.every((x) => mias.has(x)));
        });
        if (cands.length !== 1) return cands.length ? { varios: cands.length } : null;
        const j = cands[0];
        const del = j.part.filter((p) => p.torneo.anio === ANIO_HISTORIAL);
        let puntos = 0, rondas = 0;
        for (const p of del) if (p.puntos != null && p.torneo.rondas) { puntos += p.puntos; rondas += p.torneo.rondas; }
        return { clave: j.clave, torneos: del.length, total: j.part.length, puntos, rondas };
    }
    const decimal = (n) => n.toLocaleString("es-CR", { maximumFractionDigits: 1 });
    function resumenHistorial(h) {
        if (!h) return "";
        if (h.varios) return `Hay ${h.varios} personas con ese nombre en los torneos estudiantiles`;
        if (!h.torneos) return `Sin torneos estudiantiles en ${ANIO_HISTORIAL} (${h.total} antes)`;
        return `${ANIO_HISTORIAL}: ${h.torneos} torneo${h.torneos === 1 ? "" : "s"}` + (h.rondas ? ` · ${decimal(h.puntos)} de ${h.rondas} puntos (${Math.round(100 * h.puntos / h.rondas)} %)` : "");
    }
    const enlaceHistorial = (h) => (h && h.clave ? "historial-jugador.html?j=" + encodeURIComponent(h.clave) : null);

    /* Lo que jugó en los JDN mismos (no en los estudiantiles): jdn_jugadores,
       los torneos de chess-results que lee «Resultados JDN por comité»
       (jdn-comites.html, licencia jdn-comites; sin ella la tabla llega vacía y
       acá no se muestra nada). Cada año de la trayectoria es un ciclo del
       ICODER: el informe «2025» es la edición Guanacaste 2024 (eliminatoria
       2024-E y final 2024-F) y el «2026» la de Limón 2026 (eliminatoria
       2025-E y final 2026-F). Una persona es su nombre, como en esa
       herramienta: la clave es el nombre sin tildes, en minúscula, solo
       letras (la misma clave() de jdn-comites.js, para que el enlace a su
       ficha la encuentre). Para cruzarla con el ICODER, todas las palabras de
       la clave (al menos tres) tienen que estar en el nombre del ICODER, la
       última puede venir cortada por chess-results. */
    const CICLOS = { 2025: ["2024-E", "2024-F"], 2026: ["2025-E", "2026-F"] };
    const EDICIONES_JDN = [].concat(...Object.values(CICLOS));
    const claveJdn = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
    async function leerResultadosJdn() {
        const filas = [];
        for (let desde = 0; ; desde += 1000) {
            const { data, error } = await sb.from("jdn_jugadores")
                .select("edicion,codigo,tnr,equipo,tablero,nombre,elo,partidas,puntos,elo_rivales")
                .in("edicion", EDICIONES_JDN)
                .order("id")
                .range(desde, desde + 999);
            if (error) throw error;
            filas.push(...data);
            if (data.length < 1000) return filas;
        }
    }
    function indiceJdn(filas) {
        const m = new Map();
        for (const f of filas) {
            const k = claveJdn(f.nombre);
            if (!k) continue;
            if (!m.has(k)) m.set(k, []);
            m.get(k).push(f);
        }
        return m;
    }
    function resultadosJdnDe(nombre, idx) {
        if (!idx || !idx.size) return null;
        const mias = claveJdn(nombre).split(" ").filter(Boolean);
        if (mias.length < 2) return null;
        const set = new Set(mias);
        const esta = (w, ultima) => set.has(w) || (ultima && w.length >= 4 && mias.some((x) => x.startsWith(w)));
        const claves = [...idx.keys()].filter((k) => {
            const w = k.split(" ");
            const iguales = w.length === set.size && w.every((x) => set.has(x));
            return iguales || (w.length >= 3 && w.every((x, i) => esta(x, i === w.length - 1)));
        });
        if (!claves.length) return null;
        const filas = [].concat(...claves.map((k) => idx.get(k)));
        const clave = claves.sort((a, b) => b.length - a.length)[0];
        return { clave, filas };
    }
    const RITMOS = { C: "clásico", R: "rápido", B: "blitz" };
    function lineaJdn(f) {
        const m = /^(Z1|Z2|C|R|B|)-U(\d+)-([IE])([AF])$/.exec(f.codigo || "");
        const fase = /-E$/.test(f.edicion) ? "Eliminatoria" : "Final" + (m && RITMOS[m[1]] ? " " + RITMOS[m[1]] : "");
        const modo = m ? (m[3] === "I" ? "individual" : "por equipos") + (m[4] === "F" ? " femenino" : "") : "";
        const donde = f.equipo ? `«${f.equipo}», tablero ${f.tablero || "—"}` : modo;
        const pts = f.partidas ? `${decimal(Number(f.puntos))} de ${f.partidas}` : "sin partidas";
        return `${fase} ${f.edicion.slice(0, 4)}: ${donde} · ${pts}` + (f.elo_rivales ? ` · rivales ${f.elo_rivales}` : "");
    }
    const lineasCiclo = (r, anio) => (r ? r.filas.filter((f) => CICLOS[anio].includes(f.edicion))
        .sort((a, b) => a.edicion.localeCompare(b.edicion) || a.codigo.localeCompare(b.codigo)).map(lineaJdn) : []);
    // La ficha del jugador en «Resultados JDN por comité»: «#~~j=<clave>» (la lee su init).
    const enlaceFichaJdn = (r) => (r ? "jdn-comites.html#~~" + new URLSearchParams({ j: r.clave }).toString() : null);

    function el(tag, attrs, ...hijos) {
        const e = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) { if (k === "class") e.className = v; else e.setAttribute(k, v); }
        for (const h of hijos) if (h != null && h !== "") e.append(h instanceof Node ? h : document.createTextNode(String(h)));
        return e;
    }
    const TD = "px-3 py-2 border-t border-brand-100 dark:border-brand-800 whitespace-nowrap align-top";
    const TDN = TD + " text-right tabular-nums";
    // Una celda que sí puede partirse en dos líneas (textos largos de la tabla de jugadores).
    const TDP = "px-3 py-2 border-t border-brand-100 dark:border-brand-800 align-top min-w-[11rem]";
    const td = (v, num) => el("td", { class: num ? TDN : TD }, v);
    function tabla(caption, cabeza, filas) {
        const t = el("table", { class: "w-full text-sm" }, el("caption", { class: "sr-only" }, caption),
            el("thead", { class: "text-left text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300" },
                el("tr", {}, ...cabeza.map((h) => el("th", { scope: "col", class: "px-3 py-2" + (h.num ? " text-right" : "") }, h.t || h)))));
        const b = el("tbody"); for (const f of filas) b.append(f); t.append(b);
        return el("div", { class: "overflow-x-auto mt-2 bg-white dark:bg-brand-900 rounded-2xl shadow-md" }, t);
    }

    let comites = []; // [{nombre, mio, atletas:[{nombre,categoria,estado,activo2026,clave,elo}], tecnico, u12, u16, u20, registrado, tramite, fuera, activos, enEloNacional}]

    function preparar(filas, datosJde, eloPorNombre) {
        const C = {};
        const c = (n) => C[n] || (C[n] = {
            nombre: n, mio: MIS_COMITES.includes(n), atletas: [], tecnico: 0,
            u12: 0, u16: 0, u20: 0, registrado: 0, tramite: 0, fuera: 0, activos: 0, conDato: 0, enEloNacional: 0,
        });
        for (const f of filas) {
            const x = c(f.comite);
            if (f.tipo !== "Atleta") { x.tecnico++; continue; }
            const eg = grupoEdad(f.categoria);
            if (eg) x[eg]++;
            const ei = estadoInfo(f.estado);
            x[ei.grupo]++;
            const act = activoEn2026(f.nombre, datosJde);
            if (act && act.clave) { x.conDato++; if (act.activo) x.activos++; }
            const elo = (eloPorNombre && eloPorNombre.get(JdeDatos.normalizar(f.nombre))) || null;
            if (elo) x.enEloNacional++;
            x.atletas.push({
                nombre: f.nombre, categoria: f.categoria, estado: f.estado,
                identificacion: f.identificacion || "", nacimiento: f.nacimiento,
                activo: act && act.activo, clave: act && act.clave, elo,
            });
        }
        return Object.values(C).sort((a, b) => (b.mio - a.mio) || a.nombre.localeCompare(b.nombre, "es"));
    }

    function cifraActivos(x) {
        if (!x.conDato) return "—";
        return x.activos + " de " + x.conDato;
    }

    function pintarGeneral() {
        $("mis-comites-nombres").textContent = MIS_COMITES.join(" y ");
        const tb = document.querySelector("#tabla-comites tbody"); tb.replaceChildren();
        for (const x of comites) {
            const totalAtletas = x.u12 + x.u16 + x.u20;
            const b = el("button", { type: "button", "data-c": slug(x.nombre), class: "font-semibold text-left underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500" },
                (x.mio ? "⭐ " : "") + x.nombre);
            b.addEventListener("click", () => elegir(b.dataset.c));
            tb.append(el("tr", {}, el("td", { class: TD }, b),
                td(x.u12, 1), td(x.u16, 1), td(x.u20, 1), td(totalAtletas, 1),
                td(x.registrado, 1), td(x.tramite, 1), td(x.fuera, 1), td(cifraActivos(x), 1), td(x.enEloNacional, 1)));
        }
        if (!comites.length) tb.append(el("tr", {}, el("td", { class: TD, colspan: "10" }, "Todavía no hay ningún export cargado.")));
    }

    function cifra(n, texto) {
        return el("div", { class: "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4" },
            el("p", { class: "font-serif text-3xl font-bold text-brand-800 dark:text-white" }, n),
            el("p", { class: "text-sm text-brand-500 dark:text-brand-300" }, texto));
    }

    function pintarFicha(s) {
        const x = comites.find((y) => slug(y.nombre) === s);
        const ficha = $("ficha");
        if (!x) {
            ficha.classList.add("hidden"); $("general").classList.remove("hidden"); $("volver").classList.add("hidden");
            $("comite").value = ""; return;
        }
        $("comite").value = s; $("general").classList.add("hidden"); ficha.classList.remove("hidden"); $("volver").classList.remove("hidden");
        ficha.replaceChildren();
        ficha.append(el("div", { class: "flex flex-wrap items-baseline justify-between gap-2" },
            el("h2", { id: "ficha-titulo", class: "font-serif text-2xl font-bold text-brand-800 dark:text-white" }, (x.mio ? "⭐ " : "") + x.nombre),
            el("p", { class: "text-sm text-brand-500 dark:text-brand-300" }, x.tecnico + " en el cuerpo técnico (entrenadores, asistentes y chaperonas)")));
        ficha.append(el("div", { class: "grid grid-cols-2 md:grid-cols-5 gap-3 mt-4" },
            cifra(x.u12 + x.u16 + x.u20, "atletas inscritos (" + x.u12 + " U-12, " + x.u16 + " U-16, " + x.u20 + " U-20)"),
            cifra(x.registrado, "con el trámite registrado"),
            cifra(x.tramite, "todavía en trámite (aprobado por ICODER, pase cantonal o debe corregir)"),
            cifra(cifraActivos(x), "activos en 2026 (de quienes se pudo buscar)"),
            cifra(x.enEloNacional, "en el Elo Nacional de la FCA (menores de 20, activos)")));
        const filas = [...x.atletas].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nombre.localeCompare(b.nombre, "es"));
        ficha.append(el("h3", { class: "font-serif text-lg font-bold text-brand-800 dark:text-white mt-6" }, "Atletas"));
        ficha.append(tabla("Atletas de " + x.nombre, ["Nombre", "Cédula", "Nacimiento", "Categoría", "Estado del trámite", "Activo 2026", "Elo Nacional"], filas.map((a) => {
            const ei = estadoInfo(a.estado);
            const activoCel = a.clave
                ? el("a", { href: "historial-jugador.html?j=" + encodeURIComponent(a.clave), class: "underline underline-offset-2 hover:no-underline" }, a.activo ? "Sí, ver historial" : "No en 2026, ver historial")
                : "Sin dato";
            const eloCel = a.elo ? a.elo.club + " · " + a.elo.edad + " años" : "No encontrado";
            return el("tr", {}, td(a.nombre), td(a.identificacion || "—"), td(fechaCorta(a.nacimiento)), td(a.categoria),
                el("td", { class: TD }, el("span", { "aria-hidden": "true" }, ei.emoji + " "), ei.texto),
                el("td", { class: TD }, activoCel), td(eloCel));
        })));
    }

    /* ---- Jugadores 2025–2027 (jdn_trayectoria) ----
       La categoría de 2027 se calcula con la edad que cumple en 2027, como
       manda el Reglamento General de los JDPN (art. 19.1 f: «cumplidos o a
       cumplir a partir del 1 de enero»), y los tramos de las Normas de
       ajedrez 2027 (art. 1). Nada de esto se guarda: sale del nacimiento. */
    const ANIO = 2027;
    const TRAMOS = [["U-12", 7, 12], ["U-16", 13, 16], ["U-20", 17, 20]];
    const ESTADOS_2027 = {
        "REGISTRADO": "Registrado",
        "APROBADO ICODER": "Aprobado por ICODER",
        "ADVERTENCIA ATLETA DE OTRO CCDR": "Advertencia: atleta de otro comité",
        "NO CONVOCATORIA": "No convocatoria",
        "PASE CANTONAL": "Pase cantonal",
        "DEBEN CORREGIR LO SOLICITADO": "Debe corregir",
    };
    function edadEn(anio, iso) {
        const m = /^(\d{4})-/.exec(iso || "");
        return m ? anio - Number(m[1]) : null;
    }
    function categoriaPorEdad(edad) {
        if (edad == null) return null;
        const t = TRAMOS.find(([, a, b]) => edad >= a && edad <= b);
        return t ? t[0] : null;
    }
    const siguiente = (cat) => { const i = TRAMOS.findIndex((t) => t[0] === cat); return i >= 0 && i < TRAMOS.length - 1 ? TRAMOS[i + 1][0] : null; };

    let jugadores = [];

    /* Actividad 2026: todos los torneos de 2026 de chess-results en que jugó
       (jdn_actividad, una fila por jugador y torneo, ya cruzada con la cédula
       al cargarla; ver herramientas/jdn-actividad/leer.py). Se resume en
       torneos, partidas, puntos, Elo medio de los rivales con Elo y cuánto
       sacó contra ellos frente a lo que su Elo hacía esperar. El esperado es
       aproximado: por torneo, con el Elo medio de sus rivales (no partida por
       partida) y solo cuando el jugador tenía Elo en ese torneo. */
    async function leerActividad() {
        const filas = [];
        for (let desde = 0; ; desde += 1000) {
            const { data, error } = await sb.from("jdn_actividad")
                .select("identificacion,tnr,torneo,tipo,inicio,ritmo,elo,partidas,puntos,con_elo,puntos_elo,elo_rivales")
                .order("identificacion").order("tnr")
                .range(desde, desde + 999);
            if (error) throw error;
            filas.push(...data);
            if (data.length < 1000) return filas;
        }
    }
    const esperado = (elo, rival) => 1 / (1 + Math.pow(10, (rival - elo) / 400));
    function resumirActividad(lista) {
        if (!lista || !lista.length) return null;
        const t = { torneos: lista.length, partidas: 0, puntos: 0, conElo: 0, sumaRiv: 0, ptsElo: 0, esp: 0, conEsp: 0, ptsEsp: 0, ritmos: {}, lista };
        for (const f of lista) {
            t.partidas += f.partidas; t.puntos += Number(f.puntos);
            if (f.ritmo) t.ritmos[f.ritmo] = (t.ritmos[f.ritmo] || 0) + 1;
            if (f.con_elo && f.elo_rivales) {
                t.conElo += f.con_elo; t.sumaRiv += f.con_elo * f.elo_rivales; t.ptsElo += Number(f.puntos_elo);
                if (f.elo) { t.esp += f.con_elo * esperado(f.elo, f.elo_rivales); t.ptsEsp += Number(f.puntos_elo); t.conEsp += f.con_elo; }
            }
        }
        t.eloRivales = t.conElo ? Math.round(t.sumaRiv / t.conElo) : null;
        t.dif = t.conEsp ? t.ptsEsp - t.esp : null;
        t.lista = [...lista].sort((a, b) => String(a.inicio || "").localeCompare(String(b.inicio || "")) || a.tnr - b.tnr);
        return t;
    }
    const pct = (p, n) => (n ? Math.round(100 * p / n) + " %" : "—");
    const signo1 = (x) => (x >= 0 ? "+" : "−") + decimal(Math.abs(Math.round(x * 10) / 10));
    function textoActividad(a) {
        if (!a) return "";
        return `${a.torneos} torneo${a.torneos === 1 ? "" : "s"} · ${a.partidas} partidas · ${decimal(a.puntos)} pts (${pct(a.puntos, a.partidas)})`;
    }
    function textoFuerza(a) {
        if (!a || !a.eloRivales) return "";
        return `Rivales con Elo: ${a.eloRivales} de media` + (a.dif != null ? ` · ${signo1(a.dif)} sobre lo esperado` : "");
    }
    const enlaceCr = (tnr) => "https://chess-results.com/tnr" + encodeURIComponent(tnr) + ".aspx?lan=2";

    function prepararTrayectoria(filas, datosJde, idxJdn, actividad) {
        return filas.map((f) => {
            const jdn = resultadosJdnDe(f.nombre, idxJdn);
            const hist = historialDe(f.nombre, datosJde);
            const edad = edadEn(ANIO, f.nacimiento);
            const natural = categoriaPorEdad(edad);
            const oficial = !!f.comite_2027;
            const comites = [f.comite_2025, f.comite_2026, f.comite_2027].filter(Boolean);
            return {
                ...f, edad, natural, oficial,
                categoria: oficial ? String(f.categoria_2027 || "").slice(0, 4) : natural,
                posible: !oficial && !!natural,
                cambia: new Set(comites).size > 1,
                comites: new Set(comites),
                traslado: [f.estado_2025, f.estado_2026].some((e) => e === "PASE CANTONAL" || e === "NO CONVOCATORIA"),
                hist, historial: enlaceHistorial(hist), resumenHistorial: resumenHistorial(hist),
                jdn, fichaJdn: enlaceFichaJdn(jdn), jdn2025: lineasCiclo(jdn, 2025), jdn2026: lineasCiclo(jdn, 2026),
                actividad: resumirActividad(actividad && actividad.get(f.identificacion)),
                get resumenActividad() { return this.actividad ? "2026: " + textoActividad(this.actividad) + (this.actividad.eloRivales ? " · rivales " + this.actividad.eloRivales : "") : ""; },
            };
        });
    }

    function armarFiltrosTrayectoria() {
        const todos = new Set();
        for (const j of jugadores) for (const c of j.comites) todos.add(c);
        const lista = [...todos].sort((a, b) => (MIS_COMITES.includes(b) - MIS_COMITES.includes(a)) || a.localeCompare(b, "es"));
        const sel = $("tr-equipo");
        sel.replaceChildren(el("option", { value: "" }, "Todos los comités"));
        for (const c of lista) sel.append(el("option", { value: c }, (MIS_COMITES.includes(c) ? "⭐ " : "") + c));
        for (const id of ["tr-equipo", "tr-situacion", "tr-categoria", "tr-orden"]) $(id).addEventListener("change", pintarTrayectoria);
        $("tr-buscar").addEventListener("input", pintarTrayectoria);
        $("tr-excel").addEventListener("click", bajarTrayectoria);
    }

    /* «Bajar en Excel»: lo que la tabla muestra con los filtros puestos, una
       columna por dato (no como se ve en pantalla, donde van juntos), para
       poder ordenar y filtrar en la hoja. La cédula y el código FIDE van como
       texto: una cédula con cero adelante no se vuelve número. */
    let visibles = [];
    const situacion = (j) => (j.oficial ? "Oficial 2027" : j.posible ? "Posible 2027" : "No juega 2027");
    const categoria2027 = (j) => (j.oficial ? j.categoria_2027 : j.natural || (j.edad > 20 ? "Ya no le da la edad" : ""));
    function bajarTrayectoria() {
        const cab = ["Jugador", "Cédula", "Nacimiento", "Edad en 2027", "Situación 2027", "Categoría 2027", "Puede subir a",
            "Comité 2025", "Categorías 2025", "Estado 2025", "Comité 2026", "Categorías 2026", "Equipo 2026", "Rama 2026", "Estado 2026",
            "Comité 2027", "Estado 2027", "Cambia de comité", "Elo nacional", "Código FIDE", "Título", "FIDE estándar", "FIDE rápido", "FIDE blitz", "Lichess", "Chess.com",
            "Torneos estudiantiles 2026", "Puntos 2026", "Rondas 2026", "Historial",
            "JDN 2025 (eliminatoria y final 2024)", "JDN 2026 (eliminatoria 2025 y final 2026)", "Ficha en Resultados JDN",
            "Torneos 2026", "Partidas 2026", "Puntos 2026", "% 2026", "Elo medio de los rivales 2026", "Sobre lo esperado 2026"];
        const filas = visibles.map((j) => [
            j.nombre, { texto: j.identificacion }, fechaCorta(j.nacimiento), j.edad, situacion(j), categoria2027(j), (!j.oficial && siguiente(j.natural)) || "",
            j.comite_2025 || "", (j.categorias_2025 || []).join(", "), j.estado_2025 || "",
            j.comite_2026 || "", (j.categorias_2026 || []).join(", "), j.equipo_2026 || "", j.rama || "", j.estado_2026 || "",
            j.comite_2027 || "", ESTADOS_2027[j.estado_2027] || j.estado_2027 || "", j.cambia ? "Sí" : "No",
            j.elo_nacional || "", j.fide_id ? { texto: j.fide_id } : "", j.titulo || "", j.fide_estandar || "", j.fide_rapido || "", j.fide_blitz || "",
            j.lichess || "", j.chesscom || "",
            j.hist && j.hist.clave ? j.hist.torneos : "", j.hist && j.hist.rondas ? decimal(j.hist.puntos) : "", j.hist && j.hist.rondas ? j.hist.rondas : "",
            j.historial ? new URL(j.historial, location.href).href : "",
            j.jdn2025.join(" | "), j.jdn2026.join(" | "), j.fichaJdn ? new URL(j.fichaJdn, location.href).href : "",
            ...(j.actividad ? [j.actividad.torneos, j.actividad.partidas, decimal(j.actividad.puntos), j.actividad.partidas ? Math.round(100 * j.actividad.puntos / j.actividad.partidas) : "",
                j.actividad.eloRivales || "", j.actividad.dif != null ? decimal(Math.round(j.actividad.dif * 10) / 10) : ""] : [0, 0, "", "", "", ""])]);
        // Segunda hoja: cada torneo de 2026 de los jugadores que se ven.
        const torneos = [["Jugador", "Cédula", "Fecha", "Torneo", "Ritmo", "Tipo", "Su Elo", "Partidas", "Puntos", "Contra rivales con Elo", "Puntos contra ellos", "Elo medio de esos rivales", "chess-results"]];
        for (const j of visibles) for (const f of (j.actividad ? j.actividad.lista : [])) {
            torneos.push([j.nombre, { texto: j.identificacion }, fechaCorta(f.inicio), f.torneo, f.ritmo || "", { suizo: "Suizo", rr: "Todos contra todos", equipos: "Por equipos" }[f.tipo] || f.tipo,
                f.elo || "", f.partidas, decimal(Number(f.puntos)), f.con_elo, decimal(Number(f.puntos_elo)), f.elo_rivales || "", enlaceCr(f.tnr)]);
        }
        TablaExcel.bajar("jdn-jugadores-2025-2027.xlsx", [{ nombre: "Jugadores 2025-2027", filas: [cab].concat(filas) }, { nombre: "Torneos 2026", filas: torneos }]);
    }

    // El comité de un año, con sus categorías, el equipo (solo 2026 lo trae)
    // y si llegó por pase cantonal o no convocatoria (el estado del trámite
    // en el informe del ICODER de ese año).
    const TRASLADOS = { "PASE CANTONAL": "Pase cantonal", "NO CONVOCATORIA": "No convocatoria" };
    // Debajo, lo que jugó en los JDN de ese ciclo (eliminatoria y final), de
    // chess-results: modalidad o equipo y tablero, puntos y Elo de los rivales.
    function celdaComite(comite, cats, estado, equipo, lineasJdn) {
        const jdn = (lineasJdn || []).map((t) => el("span", { class: "block text-xs text-brand-700 dark:text-brand-200" }, t));
        if (!comite) return el("td", { class: TDP + " text-brand-500 dark:text-brand-300" }, "No jugó", ...jdn);
        const detalle = (cats || []).join(", ") + (equipo ? ` · Equipo ${equipo}` : "");
        return el("td", { class: TDP }, el("span", { class: "font-semibold" }, comite),
            detalle ? el("span", { class: "block text-xs text-brand-500 dark:text-brand-300" }, detalle) : null,
            TRASLADOS[estado] ? el("span", { class: "block text-xs font-semibold text-brand-800 dark:text-accent-300" }, TRASLADOS[estado]) : null,
            ...jdn);
    }

    // La actividad de 2026, corta: el resumen y la fuerza de los rivales. Cada
    // torneo, con su enlace, está en la ficha del jugador (se abre con el nombre).
    function celdaActividad(a) {
        if (!a) return el("td", { class: TDP + " text-brand-500 dark:text-brand-300" }, "Sin torneos en 2026");
        return el("td", { class: TDP + " min-w-[16rem]" },
            el("span", { class: "font-semibold" }, textoActividad(a)),
            textoFuerza(a) ? el("span", { class: "block text-xs text-brand-600 dark:text-brand-300" }, textoFuerza(a)) : null);
    }

    function enlaceCuenta(url, usuario) {
        if (!usuario) return el("td", { class: TD }, "—");
        return el("td", { class: TD }, el("a", { href: url + encodeURIComponent(usuario), target: "_blank", rel: "noopener", class: "underline underline-offset-2 hover:no-underline" }, usuario));
    }

    function pintarTrayectoria() {
        const equipo = $("tr-equipo").value, sit = $("tr-situacion").value, cat = $("tr-categoria").value, orden = $("tr-orden").value;
        const q = JdeDatos.normalizar($("tr-buscar").value || "");
        const vis = jugadores.filter((j) => {
            if (equipo && !j.comites.has(equipo)) return false;
            if (sit === "oficial" && !j.oficial) return false;
            if (sit === "posible" && !j.posible) return false;
            if (sit === "cambia" && !j.cambia) return false;
            if (sit === "traslado" && !j.traslado) return false;
            if (sit === "" && !(j.oficial || j.posible)) return false;
            if (cat && j.categoria !== cat) return false;
            if (q && !(JdeDatos.normalizar(j.nombre).includes(q) || String(j.identificacion).includes(q))) return false;
            return true;
        });
        const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, "es");
        const desc = (k) => (a, b) => ((b[k] || 0) - (a[k] || 0)) || porNombre(a, b);
        const porActividad = (a, b) => ((b.actividad ? b.actividad.partidas : 0) - (a.actividad ? a.actividad.partidas : 0)) || porNombre(a, b);
        vis.sort(orden === "nombre" ? porNombre : orden === "fide" ? desc("fide_estandar") : orden === "actividad" ? porActividad : desc("elo_nacional"));
        visibles = vis;
        $("tr-excel").disabled = !vis.length;

        const of = vis.filter((j) => j.oficial).length, po = vis.filter((j) => j.posible).length;
        $("tr-cuenta").textContent = `${vis.length} jugador${vis.length === 1 ? "" : "es"}: ${of} oficial${of === 1 ? "" : "es"} 2027 y ${po} posible${po === 1 ? "" : "s"}.`;

        const tb = document.querySelector("#tabla-trayectoria tbody");
        tb.replaceChildren();
        for (const j of vis) {
            // El nombre abre su ficha (js/jdn-ficha-jugador.js): todos sus
            // torneos de 2026, lo que jugó en los JDN y los enlaces a
            // Resultados JDN y a su historial estudiantil. En la tabla, solo
            // lo corto: cada año, el comité y si fue con pase cantonal o no
            // convocatoria.
            const nombre = el("td", { class: TDP + " min-w-[13rem]" },
                window.JdnFicha ? JdnFicha.boton(j) : el("span", { class: "font-semibold" }, j.nombre),
                el("span", { class: "block text-xs text-brand-500 dark:text-brand-300" }, j.identificacion + " · " + fechaCorta(j.nacimiento)));
            let catTexto;
            if (j.oficial) {
                const sube = j.natural && j.categoria !== j.natural ? ` (le toca ${j.natural}, sube una)` : "";
                catTexto = j.categoria_2027 + sube;
            } else if (j.natural) {
                const s = siguiente(j.natural);
                catTexto = j.natural + (s ? ` · puede subir a ${s}` : "");
            } else {
                catTexto = j.edad != null && j.edad > 20 ? "Ya no le da la edad" : "Sin dato de edad";
            }
            const catCel = el("td", { class: TDP }, catTexto,
                j.edad != null ? el("span", { class: "block text-xs text-brand-500 dark:text-brand-300" }, `cumple ${j.edad} años en ${ANIO}`) : null);
            let c27;
            if (j.oficial) {
                c27 = el("td", { class: TDP }, el("span", { class: "font-semibold" }, j.comite_2027),
                    el("span", { class: "block text-xs text-brand-500 dark:text-brand-300" }, ESTADOS_2027[j.estado_2027] || j.estado_2027 || ""));
            } else {
                c27 = el("td", { class: TDP + " text-brand-500 dark:text-brand-300" }, j.posible ? "Posible, sin inscribir" : "No juega 2027");
            }
            if (j.cambia) c27.append(el("span", { class: "block text-xs font-semibold text-brand-800 dark:text-accent-300" }, el("span", { "aria-hidden": "true" }, "↔ "), "Cambia de comité"));
            const fide = [j.fide_estandar, j.fide_rapido, j.fide_blitz].map((x) => x || "—").join(" · ");
            const fideCel = el("td", { class: TD + " tabular-nums" },
                j.fide_id ? el("a", { href: "https://ratings.fide.com/profile/" + encodeURIComponent(j.fide_id), target: "_blank", rel: "noopener", class: "underline underline-offset-2 hover:no-underline" }, (j.titulo ? j.titulo + " " : "") + fide) : "No encontrado");
            tb.append(el("tr", {}, nombre, catCel, celdaComite(j.comite_2025, j.categorias_2025, j.estado_2025, null), celdaComite(j.comite_2026, j.categorias_2026, j.estado_2026, j.equipo_2026), c27,
                td(j.elo_nacional || "—", 1), fideCel,
                enlaceCuenta("https://lichess.org/@/", j.lichess), enlaceCuenta("https://www.chess.com/member/", j.chesscom), celdaActividad(j.actividad)));
        }
        if (!vis.length) tb.append(el("tr", {}, el("td", { class: TD, colspan: "10" }, jugadores.length ? "Nadie cumple esos filtros." : "Todavía no hay jugadores cargados.")));
        const lista = jugadores.find((j) => j.elo_lista);
        $("tr-lista").textContent = lista ? `Elo de la lista nacional de ${lista.elo_lista} (ajedrezcostarica.com), que trae el nacional y los tres de FIDE. Lichess y Chess.com, solo las cuentas que ya se conocen: ninguno de los dos deja buscar a alguien por su nombre.` : "";
    }

    async function leerTrayectoria() {
        const filas = [];
        for (let desde = 0; ; desde += 1000) {
            const { data, error } = await sb.from("jdn_trayectoria")
                .select("identificacion,nombre,nacimiento,comite_2025,categorias_2025,comite_2026,categorias_2026,comite_2027,categoria_2027,estado_2027,fide_id,titulo,elo_nacional,fide_estandar,fide_rapido,fide_blitz,elo_lista,lichess,chesscom,estado_2025,estado_2026,rama,equipo_2026")
                .order("nombre")
                .range(desde, desde + 999);
            if (error) throw error;
            filas.push(...data);
            if (data.length < 1000) return filas;
        }
    }

    function elegir(s) {
        try { history.replaceState(null, "", s ? "#" + s : location.pathname); } catch (e) { /* sin historial */ }
        pintarFicha(s);
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function armarControles() {
        const sel = $("comite");
        sel.append(el("option", { value: "" }, "Todos los comités"));
        for (const x of comites) sel.append(el("option", { value: slug(x.nombre) }, (x.mio ? "⭐ " : "") + x.nombre));
        sel.addEventListener("change", () => elegir(sel.value));
        $("volver").addEventListener("click", () => elegir(""));
    }

    /* La última puesta al día de los confirmados 2027: la Edge Function
       jdn-2027-diario corre cada hora de 8 a. m. a 5 p. m. (pg_cron) y deja su
       fila en jdn_actualizaciones. Se dice cuándo, cuántos atletas trajo el
       informe del ICODER y qué cambió; si falló, el error. */
    async function pintarActualizacion() {
        const p = $("act-2027");
        const { data, error } = await sb.from("jdn_actualizaciones")
            .select("cuando,atletas,nuevos,cambios,quitados,sin_quitar,error")
            .order("cuando", { ascending: false }).limit(1);
        if (error) return;
        const f = data && data[0];
        const cuando = (x) => HoraCR.fecha(x, { day: "numeric", month: "long" }) + ", " + HoraCR.hora(x);
        if (!f) { p.textContent = "Los confirmados 2027 se ponen al día solos cada hora de 8 a. m. a 5 p. m., con el informe de inscripciones del ICODER."; return; }
        if (f.error) { p.textContent = `La puesta al día de los confirmados 2027 del ${cuando(f.cuando)} falló: ${f.error}. Se vuelve a intentar cada hora de 8 a. m. a 5 p. m.`; return; }
        const nombres = (l) => l.map((x) => x.nombre + (x.comite ? ` (${x.comite})` : "")).join(", ");
        const partes = [];
        if (f.nuevos.length) partes.push(`entr${f.nuevos.length === 1 ? "ó" : "aron"} ${nombres(f.nuevos)}`);
        if (f.cambios.length) partes.push(`cambi${f.cambios.length === 1 ? "ó algo de" : "aron datos de"} ${f.cambios.map((x) => x.nombre).join(", ")}`);
        if (f.quitados.length) partes.push(`ya no ${f.quitados.length === 1 ? "sale" : "salen"} ${nombres(f.quitados)}`);
        if (f.sin_quitar) partes.push(`${f.sin_quitar} ya no salían, pero el informe venía muy corto y no se quitó a nadie`);
        p.textContent = `Confirmados 2027 puestos al día el ${cuando(f.cuando)} (${f.atletas} atletas en el informe del ICODER): ${partes.length ? partes.join("; ") : "sin cambios"}. Se ponen al día solos cada hora de 8 a. m. a 5 p. m.`;
    }

    async function init() {
        const { data: { session } } = await sb.auth.getSession();
        if (!session) { location.href = "login.html?next=jdn-proyeccion.html"; return; }
        const { data: puede, error } = await sb.rpc("tengo_herramienta", { p_herramienta: "jdn-proyeccion" });
        if (error || puede !== true) { $("loading").classList.add("hidden"); $("denegado").classList.remove("hidden"); return; }

        let filas;
        try { filas = await leerInscripciones(); } catch (e) {
            $("loading").classList.add("hidden"); $("app").classList.remove("hidden");
            $("error").textContent = "No se pudieron leer los inscritos: " + (e.message || e) + ". Vuelve a cargar la página en un rato.";
            $("error").classList.remove("hidden");
            return;
        }
        const avisos = [];
        pintarActualizacion().catch(() => { /* sin la línea, la página sigue */ });
        let datosJde = null;
        try { datosJde = await JdeDatos.cargar(); } catch (e) {
            avisos.push("No se pudo cruzar con la actividad de chess-results en 2026: " + (e.message || e) + ".");
        }
        let filasElo = [];
        try { filasElo = await leerEloNacional(); } catch (e) {
            avisos.push("No se pudo leer el Elo Nacional: " + (e.message || e) + ".");
        }
        let filasTr = [];
        try { filasTr = await leerTrayectoria(); } catch (e) {
            avisos.push("No se pudieron leer los jugadores de 2025 a 2027: " + (e.message || e) + ".");
        }
        if (avisos.length) { $("error").textContent = avisos.join(" ") + " El resto de la página se ve igual."; $("error").classList.remove("hidden"); }
        // Sin la licencia de «Resultados JDN» la RLS devuelve la tabla vacía:
        // no es un error, solo no se muestran los resultados de los JDN.
        let filasJdn = [];
        try { filasJdn = await leerResultadosJdn(); } catch (e) {
            avisos.push("No se pudieron leer los resultados de los JDN: " + (e.message || e) + ".");
        }
        let filasAct = [];
        try { filasAct = await leerActividad(); } catch (e) {
            avisos.push("No se pudo leer la actividad de 2026: " + (e.message || e) + ".");
        }
        const actividad = new Map();
        for (const f of filasAct) { if (!actividad.has(f.identificacion)) actividad.set(f.identificacion, []); actividad.get(f.identificacion).push(f); }
        jugadores = prepararTrayectoria(filasTr, datosJde, indiceJdn(filasJdn), actividad);
        if (window.JdnFicha) JdnFicha.iniciar({ el, td, TDP, decimal, fechaCorta, enlaceCr, esperado, textoActividad, textoFuerza, traslados: TRASLADOS });
        armarFiltrosTrayectoria();
        pintarTrayectoria();
        if (window.JdnEquipos) JdnEquipos.iniciar({ jugadores, el, td, TD, TDP, misComites: MIS_COMITES });
        if (window.JdnAnalisis) JdnAnalisis.iniciar({ jugadores, el, misComites: MIS_COMITES });
        comites = preparar(filas, datosJde, eloPorNombreDe(filasElo));
        const totalAtletas = comites.reduce((s, x) => s + x.u12 + x.u16 + x.u20, 0);
        const oficiales = jugadores.filter((j) => j.oficial).length, posibles = jugadores.filter((j) => j.posible).length;
        $("intro").textContent = `${oficiales} jugador${oficiales === 1 ? "" : "es"} ya inscrito${oficiales === 1 ? "" : "s"} oficialmente para 2027 y ${posibles} posible${posibles === 1 ? "" : "s"}, con su comité de 2025 y de 2026. Abajo, las inscripciones de Limón 2026: ${filas.length ? comites.length : 0} comités y ${totalAtletas} atletas.`;
        armarControles();
        pintarGeneral();
        $("loading").classList.add("hidden"); $("app").classList.remove("hidden");
        const h = decodeURIComponent((location.hash || "").slice(1));
        if (h) pintarFicha(h);
    }

    init();
})();

/*! rev bfb5bbb0d2d82f9f */
