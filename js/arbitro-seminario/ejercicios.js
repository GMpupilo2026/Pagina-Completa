/* Los casos y las prácticas del Aula de Arbitraje, para la sala de seminario
   (arbitro.html): convierte cada uno en algo que el instructor lanza y los
   estudiantes resuelven en su pantalla.

   Cada ejercicio queda como { id, grupo, titulo, nivel, segundos, pregunta,
   correcta, solucion }:
   - `pregunta` es LO ÚNICO que viaja a los estudiantes mientras contestan. No
     lleva la respuesta: ni marcada, ni en otro campo.
     · con `opciones`: se elige una (casos de decisión, casos reales, preguntas);
     · con `campos`: se llena un formulario (reloj, desempates, norma).
   - `solucion` la manda el instructor al mostrar la respuesta:
     { explicacion, alternativas: [{ nombre, valores: { campo: … } }] }.

   Los valores de desempates y normas no se escriben acá: los calculan los
   mismos motores del Aula (js/aula-arbitraje/desempates.js y
   js/normas-titulo.js). `corregir()` compara y lo usan las dos pantallas.

   El contenido del Aula pesa casi 1 MB: `cargar()` lo baja solo cuando el
   instructor abre «Casos y prácticas». Los estudiantes nunca lo bajan.
   Ver «La sala de seminario de arbitraje» en docs/decisiones/permisos-y-roles.md. */
(function (raiz) {
    "use strict";
    const ARCHIVOS = ["js/pareo/torneo.js", "js/pareo/desempates.js", "js/aula-arbitraje/torneo-texto.js", "js/aula-arbitraje/desempates.js",
        "js/aula-arbitraje/reloj.js", "js/aula-arbitraje/contenido.js", "js/aula-arbitraje/contenido-revistas.js",
        "js/aula-arbitraje/contenido-practica.js", "js/aula-arbitraje/casos-reales.js"];
    const CON_LICENCIA = "js/normas-titulo.js"; // sin licencia del Aula el worker contesta 403: faltan solo las normas

    function bajar(src) {
        return new Promise((ok, mal) => {
            const s = document.createElement("script");
            s.src = src; s.async = false;
            s.onload = ok;
            s.onerror = () => { s.remove(); mal(new Error("No se pudo bajar " + src)); };
            document.head.appendChild(s);
        });
    }
    let cargando = null;
    function cargar() {
        if (!cargando) {
            cargando = Promise.all([Promise.all(ARCHIVOS.map(bajar)), bajar(CON_LICENCIA).catch(() => null)])
                .then(() => todos(raiz));
            cargando.catch(() => { cargando = null; });
        }
        return cargando;
    }

    // La escena trae algún <b>: en la sala todo se pinta como texto.
    const plano = (h) => String(h == null ? "" : h).replace(/<br\s*\/?>/gi, "\n").replace(/<\/?[a-z][^>]*>/gi, "")
        .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    function fraccion(x) {
        if (typeof x !== "number") return String(x);
        const e = Math.floor(x + 1e-9), r = Math.round((x - e) * 100), f = { 25: "¼", 50: "½", 75: "¾" }[r];
        return r === 0 ? String(e) : f ? (e ? e + f : f) : String(Math.round(x * 100) / 100).replace(".", ",");
    }

    /* ---------- corregir ---------- */
    function leerNumero(t) {
        let s = String(t == null ? "" : t).trim().replace(/\s/g, "").replace(",", "."), extra = 0;
        s = s.replace(/[½¼¾]/g, (c) => { extra += { "½": 0.5, "¼": 0.25, "¾": 0.75 }[c]; return ""; });
        if (!s) return extra || null;
        return /^-?\d*\.?\d+$/.test(s) ? Number(s) + extra : null;
    }
    function leerTiempo(t) {
        const A = raiz.AulaAjuste;
        if (!/^\s*\d{1,2}([:.]\d{1,2}){1,2}\s*$/.test(String(t == null ? "" : t))) return null;
        const ms = A.leerTiempo(t);
        return ms == null ? null : ms / 1000;
    }
    function campoBien(campo, dado, esperado) {
        if (!esperado) return false;
        if (campo.tipo === "casilla") return !!dado === !!esperado.v;
        if (campo.tipo === "elige") return [].concat(esperado.v).includes(dado);
        const n = campo.tipo === "tiempo" ? leerTiempo(dado) : leerNumero(dado);
        return n != null && Math.abs(n - esperado.v) <= (esperado.tol || 0) + 1e-9;
    }
    /* Devuelve { ok, bien, total, campos: { id: bool }, alternativa }: contra la
       alternativa que mejor le queda (un reloj acepta más de una solución). */
    function corregir(pregunta, datos, solucion) {
        const campos = pregunta.campos || [], d = datos || {};
        let mejor = null;
        ((solucion && solucion.alternativas) || []).forEach((alt) => {
            const r = { campos: {}, bien: 0, total: campos.length, alternativa: alt };
            const vistos = {};
            campos.forEach((c) => {
                let ok = campoBien(c, d[c.id], alt.valores[c.id]);
                // En un orden, la misma persona no ocupa dos lugares.
                if (ok && c.sinRepetir) { const k = c.grupo + "|" + d[c.id]; if (vistos[k]) ok = false; vistos[k] = true; }
                r.campos[c.id] = ok;
                if (ok) r.bien++;
            });
            r.ok = r.bien === r.total;
            if (!mejor || r.bien > mejor.bien) mejor = r;
        });
        return mejor || { ok: false, bien: 0, total: campos.length, campos: {}, alternativa: null };
    }
    function textoEsperado(campo, e) {
        if (!e) return "";
        if (campo.tipo === "casilla") return e.v ? "Sí" : "No";
        if (campo.tipo === "elige") return [].concat(e.v).map((v) => ((campo.opciones || []).find((o) => o.v === v) || { t: v }).t).join(" o ");
        if (campo.tipo === "tiempo") return raiz.AulaAjuste.tiempo(e.v * 1000);
        return fraccion(e.v);
    }

    /* ---------- cada tipo de caso ---------- */
    function deDecision(c, grupo) {
        const p = { tipo: "caso", titulo: plano(c.titulo), escena: plano(c.escena), texto: plano(c.decision.texto), opciones: c.decision.opciones.map(plano) };
        if (c.fen) { p.fen = c.fen; if (c.pie) p.pie = plano(c.pie); }
        if (c.secuencia) p.secuencia = { fen: c.secuencia.fen || "", jugadas: c.secuencia.jugadas };
        let exp = plano(c.decision.explicacion);
        if (c.mate) exp += "\nUna serie de jugadas legales que termina en mate: " + c.mate.serie;
        return { id: "caso-" + c.id, grupo, titulo: p.titulo, nivel: c.nivel, segundos: 120, pregunta: p, correcta: c.decision.correcta, solucion: { explicacion: exp } };
    }
    const LADO = [{ v: "w", t: "Las blancas" }, { v: "b", t: "Las negras" }];
    function deReloj(c, ritmos) {
        const R = ritmos && ritmos[c.ritmo], g = "El reloj, como debe quedar";
        const campos = [], fijos = {};
        if (c.decision) {
            campos.push({ id: "decision", grupo: "La decisión", etiqueta: plano(c.decision.texto), tipo: "elige", ancho: true,
                opciones: c.decision.opciones.map((o, i) => ({ v: "o" + i, t: plano(o) })) });
            fijos.decision = { v: "o" + c.decision.correcta };
        }
        campos.push({ id: "w", grupo: g, etiqueta: "Blancas (h:mm:ss)", tipo: "tiempo" }, { id: "b", grupo: g, etiqueta: "Negras (h:mm:ss)", tipo: "tiempo" });
        const e = c.esperadoJugadas;
        if (e) {
            campos.push({ id: "jw", grupo: g, etiqueta: "Jugadas completadas, blancas", tipo: "numero" }, { id: "jb", grupo: g, etiqueta: "Jugadas completadas, negras", tipo: "numero" },
                { id: "turno", grupo: g, etiqueta: "¿A quién le toca?", tipo: "elige", opciones: LADO });
            Object.assign(fijos, { jw: { v: e.jw }, jb: { v: e.jb }, turno: { v: e.turno } });
        }
        const seg = (t) => raiz.AulaAjuste.leerTiempo(t) / 1000, tol = c.tolerancia || 60;
        return {
            id: "caso-" + c.id, grupo: "Ajuste de reloj", titulo: plano(c.titulo), nivel: c.nivel, segundos: 600, correcta: null,
            pregunta: {
                tipo: "caso", titulo: plano(c.titulo), escena: plano(c.escena) + (R ? "\nRitmo: " + R.nombre + "." : ""),
                reloj: { w: c.reloj.w, b: c.reloj.b, jw: c.reloj.jw, jb: c.reloj.jb, turno: c.reloj.turno },
                // `tarea` a veces dice la cuenta hecha: eso va en la solución.
                texto: "Deja el reloj como debe quedar para seguir la partida.", campos,
            },
            solucion: {
                explicacion: (c.decision ? plano(c.decision.explicacion) + "\n" : "") + (c.tarea ? plano(c.tarea) + "\n" : "") + "Se acepta una diferencia de hasta " + tol + " s.",
                alternativas: c.soluciones.map((s) => ({ nombre: plano(s.nombre) + (s.valor === "optima" ? " (recomendada)" : " (también vale)"), comentario: plano(s.comentario),
                    valores: Object.assign({ w: { v: seg(s.w), tol }, b: { v: seg(s.b), tol } }, fijos) })),
            },
        };
    }
    function tablaTorneo(t, nombres) {
        const P = raiz.PareoTorneo, num = new Map(t.numeracion.map((id, i) => [id, i + 1]));
        const celda = (r, id) => {
            const s = P.situacion(t, r, id);
            if (s.tipo === "bye") return "bye (+)";
            if (s.tipo === "ausente") return s.codigo === "H" ? "bye ½" : s.codigo === "F" ? "bye 1" : "– (0)";
            const res = s.tipo === "incomparecencia" ? (s.codigo === "+" ? "+" : "−") : s.codigo === "=" ? "½" : s.codigo;
            return num.get(s.rival) + (s.color === "w" ? "b" : "n") + " " + res;
        };
        return {
            nota: "En cada ronda: el número del rival, el color (b blancas, n negras) y el resultado.",
            columnas: ["N.º", "Jugador", "Elo"].concat(t.rondas.map((_, r) => "R" + (r + 1)), "Pts"),
            filas: t.numeracion.map((id) => [String(num.get(id)), nombres[id], String(t.jugadores.find((j) => j.id === id).elo || "—")]
                .concat(t.rondas.map((_, r) => celda(r, id)), fraccion(P.puntos(t, id)))),
        };
    }
    function deDesempate(c) {
        const AD = raiz.AulaDesempates, leido = raiz.AulaTorneoTexto.leer(c.torneo.texto, { sistema: c.torneo.sistema, puntos: c.torneo.puntos });
        if (leido.errores.length) throw new Error(c.id + ": " + leido.errores.join(" "));
        const t = leido.t, nombres = leido.nombres, g = AD.grupoEmpatado(t), r = AD.desempatar(t, g.ids, c.bases);
        const campos = [], valores = {}, pasos = [];
        r.pasos.forEach((p, k) => {
            p.grupo.forEach((id) => {
                campos.push({ id: "d" + k + "-" + id, grupo: p.codigo + " · " + p.nombre, etiqueta: nombres[id], tipo: "numero" });
                valores["d" + k + "-" + id] = { v: p.valores[id], tol: 0.01 };
            });
            pasos.push(p.codigo + ": " + p.grupo.map((id) => nombres[id] + " " + fraccion(p.valores[id])).join(", ") + ".");
        });
        const ops = g.ids.map((id) => ({ v: id, t: nombres[id] }));
        let lugar = 0;
        r.orden.forEach((parte) => parte.forEach(() => {
            campos.push({ id: "o" + lugar, grupo: "El orden final", etiqueta: (lugar + 1) + ".º del grupo", tipo: "elige", opciones: ops, sinRepetir: true });
            valores["o" + lugar] = { v: parte.slice() };
            lugar++;
        }));
        return {
            id: "caso-" + c.id, grupo: "Desempates", titulo: plano(c.titulo), nivel: c.nivel, segundos: 900, correcta: null,
            pregunta: {
                tipo: "caso", titulo: plano(c.titulo), escena: plano(c.escena), tabla: tablaTorneo(t, nombres),
                texto: "Empatados con " + fraccion(g.puntos) + " puntos: " + g.ids.map((id) => nombres[id]).join(", ") + ". Calcula cada desempate y decide el orden.",
                ayuda: "Escribe las fracciones como 9½ o 9,25.", campos,
            },
            solucion: { explicacion: pasos.join("\n") + "\nOrden final: " + r.orden.map((p) => p.map((id) => nombres[id]).join(" = ")).join(" › ") + ".", alternativas: [{ nombre: "", valores }] },
        };
    }
    const TITULO = { GM: "Gran Maestro (GM)", IM: "Maestro Internacional (MI)", WGM: "Gran Maestra Femenina (WGM)", WIM: "Maestra Internacional Femenina (WIM)" };
    function deNorma(c) {
        const partidas = c.rivales.map((l, i) => {
            const [nombre, titulo, fed, elo, res] = l.split("|").map((x) => x.trim());
            return { ronda: i + 1, puntos: res === "1" || res === "+" ? 1 : res === "½" || res === "=" ? 0.5 : 0, jugada: res !== "+" && res !== "-",
                rival: { nombre, titulo: (titulo || "").toUpperCase(), fed: (fed || "").toUpperCase(), elo: Number(elo) || 0 } };
        });
        const ev = raiz.NormasTitulo.evaluar(Object.assign({}, c.jugador, { partidas }), { sistema: c.sistema || "suizo", rondas: partidas.length });
        const de = (t) => ev.titulos.find((x) => x.titulo === t);
        const titulos = c.titulos.filter(de), calc = de(c.calcula) || de(titulos[0]), m = calc.mejor, g = "Las cuentas para la norma de " + TITULO[calc.titulo];
        const campos = [{ id: "n", grupo: g, etiqueta: "Partidas que cuentan", tipo: "numero" }, { id: "pts", grupo: g, etiqueta: "Puntos en esas partidas", tipo: "numero" },
            { id: "ra", grupo: g, etiqueta: "Promedio de los rivales (Ra)", tipo: "numero" }, { id: "rp", grupo: g, etiqueta: "Rendimiento (Rp)", tipo: "numero" }];
        const valores = { n: { v: m.n }, pts: { v: m.puntos }, ra: { v: m.ra, tol: 1 }, rp: { v: m.rp, tol: 1 } };
        titulos.forEach((t) => {
            campos.push({ id: "norma-" + t, grupo: "La decisión", etiqueta: "¿Hay norma de " + TITULO[t] + "?", tipo: "elige", opciones: [{ v: "si", t: "Sí" }, { v: "no", t: "No" }] });
            valores["norma-" + t] = { v: de(t).norma ? "si" : "no" };
        });
        return {
            id: "caso-" + c.id, grupo: "Normas", titulo: plano(c.titulo), nivel: c.nivel, segundos: 900, correcta: null,
            pregunta: {
                tipo: "caso", titulo: plano(c.titulo), escena: plano(c.escena), texto: "Haz las cuentas con las partidas que más le sirven al jugador y decide si hay norma.",
                tabla: { columnas: ["Ronda", "Rival", "Título", "Fed.", "Elo", "Resultado"],
                    filas: partidas.map((p) => [String(p.ronda), p.rival.nombre, p.rival.titulo || "—", p.rival.fed, p.rival.elo ? String(p.rival.elo) : "sin Elo", p.jugada ? fraccion(p.puntos) : p.puntos ? "+ (incomparecencia)" : "− (incomparecencia)"]) },
                campos,
            },
            solucion: {
                explicacion: m.n + " partidas, " + fraccion(m.puntos) + " puntos, Ra = " + m.ra + ", " + m.pct + " % → dp = " + (m.rp - m.ra) + ", Rp = " + m.rp + ".\n" +
                    titulos.map((t) => { const x = de(t), no = x.mejor ? x.mejor.chequeos.filter((q) => !q.ok) : []; return TITULO[t] + ": " + (x.norma ? "hay norma." : "no hay norma." + (no.length ? " No se cumple: " + no.map((q) => q.art + " " + plano(q.texto)).join("; ") + "." : "")); }).join("\n"),
                alternativas: [{ nombre: "", valores }],
            },
        };
    }
    function deReal(c) {
        return c.pasos.map((ps, k) => {
            const ultimo = k === c.pasos.length - 1;
            const p = { tipo: "real", titulo: c.titulo + " · " + (k + 1) + " de " + c.pasos.length, detalle: [c.partida, c.torneo, c.fecha].filter(Boolean).join(" · "),
                escena: c.hechos.join("\n"), texto: ps.pregunta, opciones: ps.opciones.slice() };
            if (c.video) p.video = c.video.id;
            return { id: "real-" + c.id + "-" + (k + 1), grupo: "Casos reales", titulo: p.titulo, nivel: c.tema, segundos: 180, pregunta: p, correcta: ps.correcta,
                solucion: { explicacion: ps.explicacion + "\nFuente: " + ps.fuente + (ultimo ? "\nQué pasó de verdad: " + c.desenlace.join(" ") + (c.hoy ? "\nCon el reglamento de hoy: " + c.hoy : "") : "") } };
        });
    }
    function dePregunta(q, i, ficha) {
        const p = { tipo: "pregunta", titulo: ficha ? plano(ficha.titulo) : "Práctica", texto: plano(q.texto), opciones: q.opciones.map(plano) };
        if (q.fen) { p.fen = q.fen; if (q.pie) p.pie = plano(q.pie); }
        return { id: "preg-" + i, grupo: "Preguntas de práctica", titulo: p.texto, nivel: p.titulo, segundos: 45, pregunta: p, correcta: q.correcta, solucion: { explicacion: plano(q.explicacion) } };
    }
    function deRepeticion(r) {
        return { id: "rep-" + r.id, grupo: "Repetición de la posición", titulo: plano(r.titulo), nivel: "Práctica", segundos: 240,
            pregunta: { tipo: "caso", titulo: plano(r.titulo), escena: "Recorre la secuencia con los botones y fíjate en el turno, los enroques y la captura al paso.", texto: "¿Aparece la misma posición tres veces?",
                secuencia: { fen: r.fen || "", jugadas: r.jugadas }, opciones: ["Sí, hay triple repetición", "No, no hay triple repetición"] },
            correcta: r.esperado.triple ? 0 : 1, solucion: { explicacion: r.esperado.triple ? "La posición se repite tres veces con el mismo turno y los mismos derechos (art. 9.2)." : "La posición no llega a ser idéntica tres veces: para que cuente tienen que coincidir las piezas, el turno y los derechos de enroque y captura al paso (art. 9.2)." } };
    }

    /* Todo lo que se puede lanzar, en el orden en que se ofrece. */
    function todos(de) {
        const D = de.AULA_CONTENIDO, RIT = (de.AulaReloj && de.AulaReloj.RITMOS) || {};
        const fichas = new Map(D.fichas.map((f) => [f.id, f])), lista = [];
        D.casos.forEach((c) => {
            if (c.tipo === "desempate") lista.push(deDesempate(c));
            else if (c.tipo === "norma") { if (de.NormasTitulo) lista.push(deNorma(c)); }
            else if (c.soluciones) lista.push(deReloj(c, RIT));
            else lista.push(deDecision(c, c.secuencia ? "Repetición de la posición" : "Casos de sala"));
        });
        (de.AULA_CASOS_REALES || []).forEach((c) => lista.push(...deReal(c)));
        (D.repeticiones || []).forEach((r) => lista.push(deRepeticion(r)));
        D.preguntas.forEach((q, i) => lista.push(dePregunta(q, i, fichas.get(q.ficha))));
        return lista;
    }

    /* Las posiciones de una secuencia escrita en español («40. Ta2 Rd8 …»). */
    function posiciones(sec) {
        const A_EN = { R: "K", D: "Q", T: "R", A: "B", C: "N" };
        const g = sec.fen ? new raiz.Chess(sec.fen) : new raiz.Chess();
        const salida = [{ fen: g.fen(), texto: "La posición inicial" }];
        const p = g.fen().split(" ");
        let num = Number(p[5]) || 1, turno = p[1];
        const jug = String(sec.jugadas).replace(/\{[^}]*\}/g, " ").replace(/\d+\s*(\.{3}|…|\.)/g, " ").split(/\s+/).filter((x) => x && !/^(1-0|0-1|½-½|1\/2-1\/2|\*)$/.test(x));
        for (const j of jug) {
            const m = g.move(j.replace(/^[RDTAC]/, (c) => A_EN[c]).replace(/=([DTAC])/, (_, c) => "=" + A_EN[c]), { sloppy: true });
            if (!m) { salida.falla = j; break; }
            salida.push({ fen: g.fen(), texto: "Tras " + num + (turno === "w" ? ". " : "… ") + j });
            if (turno === "b") num++;
            turno = turno === "w" ? "b" : "w";
        }
        return salida;
    }

    raiz.SeminarioEjercicios = { cargar, todos, corregir, textoEsperado, posiciones, fraccion };
})(window);

/*! rev bfb5bbb0d2d82f9f */
