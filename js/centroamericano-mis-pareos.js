/* «Mis pareos»: lo que abren el logo de Ajedrez Integral y la «Ronda abierta» de la página del árbitro (centroamericano-arbitro.html).

   Muestra los pareos de SUS mesas —las de su enlace y las de sus otros enlaces, nada de las demás mesas ni categorías— de TODAS las rondas,
   con el resultado: se elige la ronda (1, 2, 3…; las que todavía no se emparejan no se pueden elegir) y salen, por torneo, las mesas con
   quién juega con blancas, con negras y cómo terminó. Sirve para recordar o ayudar a un atleta con una ronda anterior sin salirse de la
   página. Se pone al día sola cada 30 s mientras está abierta (la ronda abierta sale de la copia compartida de chess-results; las anteriores,
   de lo que guarda el sorteo de Fair Play).

   La foto de las planillas de una ronda ANTERIOR: en las rondas ya cerradas del torneo de este enlace, cada mesa trae su camarita
   («Tomar foto», o «✓ Cambiar foto» si ya la tiene, y «+ Planilla 2» si la partida siguió en otra hoja), por si al árbitro se le pasó
   alguna. La cámara la pone la página (`foto`, de centroamericano-arbitro.js): la ventana se cierra mientras se toma la foto (la guía
   de la cámara quedaría debajo de un diálogo modal) y se vuelve a abrir en la misma ronda. Ver «Las fotos de las planillas de rondas
   anteriores» en docs/decisiones/juegos-y-torneos.md.

   Lo pide a la Edge Function centroamericano-mesa (acción «mis_pareos»), que solo contesta lo de SUS mesas. Todo texto que viene de
   chess-results va por textContent. Ver «Mis pareos» en docs/decisiones/juegos-y-torneos.md. */
(function (global) {
    "use strict";

    function el(tag, atributos, ...hijos) {
        const n = document.createElement(tag);
        for (const [k, v] of Object.entries(atributos || {})) {
            if (v == null || v === false) continue;
            if (k === "class") n.className = v;
            else if (k === "texto") n.textContent = v;
            else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
            else n.setAttribute(k, v === true ? "" : v);
        }
        for (const h of hijos.flat()) if (h != null) n.append(h.nodeType ? h : document.createTextNode(String(h)));
        return n;
    }

    const REFRESCO_MS = 30000;
    // La banderita del país de cada jugador (js/centroamericano-banderas.js), al final de su nombre; sin ella, nada.
    const bandera = (m, color) => (global.CentroamericanoBanderas ? global.CentroamericanoBanderas.deMesa(m, color) : null);

    // Las rondas que hay en algún torneo suyo (1 hasta la más alta emparejada), en orden.
    function rondasDe(torneos) {
        const maxima = Math.max(0, ...(torneos || []).map((t) => Math.max(t.abierta || 0, ...(t.rondas || []).map((r) => r.ronda))));
        return Array.from({ length: maxima }, (_, i) => i + 1);
    }
    // Lo que un torneo tiene en una ronda: sus mesas y si es la abierta (en vivo), o null si todavía no hay nada.
    const deRonda = (t, n) => (t.rondas || []).find((r) => r.ronda === n) || null;

    let ultima = null;   // { datos, cuando }: vale para todas las veces que se abra
    let trayendo = null;
    async function traer(pedir, ahora = () => Date.now()) {
        if (trayendo) return trayendo;
        trayendo = (async () => {
            try { const d = await pedir({}); ultima = { datos: d, cuando: ahora() }; return ultima; }
            finally { trayendo = null; }
        })();
        return trayendo;
    }

    // Las planillas seguidas que ya tienen foto en una mesa de una ronda (0 a 3): la 2 solo cuenta si está la 1, y la 3 si está la 2.
    const MAX_HOJAS = 3;
    function hojasCon(t, ronda, mesa) {
        const hay = new Set((t.fotos || []).filter((f) => f.ronda === ronda && f.mesa === mesa).map((f) => f.hoja || 1));
        let n = 0;
        while (n < MAX_HOJAS && hay.has(n + 1)) n++;
        return n;
    }

    /* `pedir(cuerpo)` manda el pedido a la función y devuelve su respuesta (o lanza un Error con el mensaje). `ronda` es la que se muestra al
       abrir (la abierta). `ahora()` es solo para las pruebas.
       `foto({ tnr, ronda, mesa, blancas, negras, hoja })` (opcional): toma y sube la foto de las planillas de una mesa de una ronda anterior;
       resuelve { ok, texto, error } (sin ella no salen las camaritas). `mensaje` y `enfocar` son para cuando se vuelve a abrir después de la foto. */
    function abrir({ pedir, ronda, ahora = () => Date.now(), foto = null, mensaje = null, enfocar = null }) {
        const previo = document.getElementById("mis-pareos"); if (previo) previo.remove();
        let elegida = ronda || 0, reloj = null, sinSenal = false;

        const dialogo = el("dialog", { id: "mis-pareos", class: "cam-dj cam-mp", "aria-labelledby": "mp-titulo" });
        const cerrar = el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "cerrar-mp" }, "Cerrar");
        const chips = el("div", { class: "cam-dj-chips", role: "group", "aria-label": "Rondas" });
        const estadoP = el("p", { id: "mp-estado", class: "cam-dj-estado", role: "status" });
        const reintentar = el("button", { type: "button", class: "cam-btn cam-btn-chico", hidden: true }, "Intentar de nuevo");
        const cuerpo = el("div", { class: "cam-mp-cuerpo" });
        // Cómo quedó la foto que se acaba de tomar (se queda a la vista: la línea de «Actualizado» cambia sola).
        const avisoFoto = el("p", { id: "mp-foto-estado", class: "cam-dj-estado" + (mensaje && mensaje.error ? " cam-fallo" : ""), role: "status", hidden: !mensaje, texto: mensaje ? mensaje.texto : "" });
        dialogo.append(
            el("div", { class: "cam-dj-cabeza" }, el("h2", { id: "mp-titulo", class: "font-serif text-xl font-bold" }, el("span", { "aria-hidden": "true", texto: "🗂 " }), "Mis pareos"), cerrar),
            el("p", { class: "text-sm", texto: "Los pareos de tus mesas, ronda por ronda, con el resultado. Se actualiza solo." + (foto ? " En las rondas anteriores puedes tomar la foto de las planillas que te falte." : "") }),
            chips, avisoFoto, estadoP, reintentar, cuerpo);
        document.body.append(dialogo);

        const decir = (t, error) => { estadoP.textContent = t; estadoP.className = "cam-dj-estado" + (error ? " cam-fallo" : ""); };
        const hace = (t) => { const s = Math.max(0, Math.round((ahora() - t) / 1000)); return s < 60 ? "hace " + s + " s" : "hace " + Math.round(s / 60) + " min"; };

        function pintar() {
            if (!ultima) return;
            const torneos = ultima.datos.torneos || [];
            const rondas = rondasDe(torneos);
            if (!rondas.includes(elegida)) elegida = rondas.length ? rondas[rondas.length - 1] : 0;
            const abierta = Math.max(0, ...torneos.map((t) => t.abierta || 0));
            chips.replaceChildren(...rondas.map((n) => el("button", {
                type: "button", class: "cam-pestana", "data-ronda": String(n), "aria-pressed": String(n === elegida),
                onclick: () => { elegida = n; pintar(); },
            }, "Ronda " + n + (n === abierta ? " · abierta" : ""))));
            const bloques = torneos.map((t) => {
                const r = deRonda(t, elegida);
                const titulo = el("h3", { class: "cam-mp-titulo", texto: t.nombre + " · mesas " + t.desde + " a " + t.hasta });
                if (!r || !r.mesas.length) return el("section", { class: "cam-mp-torneo", "data-tnr": t.tnr }, titulo, el("p", { class: "cam-dj-vacio", texto: "Esta ronda todavía no tiene pareo guardado para tus mesas." }));
                // Las camaritas: solo en las rondas ya cerradas del torneo de este enlace (la abierta se fotografía en la página, mesa por mesa).
                const conFoto = !!foto && t.propio === true && !r.vivo;
                const celdaFoto = (m) => {
                    const hay = hojasCon(t, elegida, m.mesa);
                    const donde = " de la mesa " + m.mesa + ", ronda " + elegida + " (" + m.blancas + " contra " + m.negras + ")";
                    const boton = (hoja, texto, etiqueta) => el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "mp-foto", "data-mesa": String(m.mesa), "data-hoja": String(hoja),
                        "data-hecho": hoja <= hay ? "si" : null, "aria-label": etiqueta + donde, onclick: () => tomar(t, m, hoja) }, texto);
                    const otra = Math.min(MAX_HOJAS, hay + 1);
                    return el("td", { class: "cam-mp-foto" },
                        boton(1, hay ? "✓ Cambiar foto" : "Tomar foto", hay ? "Cambiar la foto de las planillas" : "Tomar la foto de las dos planillas"),
                        hay ? boton(otra, hay >= MAX_HOJAS ? "✓ Cambiar planilla " + otra : "+ Planilla " + otra, hay >= MAX_HOJAS ? "Cambiar la foto de la planilla " + otra : "Agregar la foto de la planilla " + otra + " (la partida siguió en otra hoja)") : null);
                };
                const tabla = el("table", { class: "cam-tabla cam-mp-tabla", "data-con-foto": conFoto ? "si" : null },
                    el("caption", { class: "sr-only", texto: "Pareos de " + t.nombre + ", ronda " + elegida }),
                    el("thead", {}, el("tr", {}, el("th", { scope: "col", texto: "Mesa" }), el("th", { scope: "col", texto: "Blancas" }), el("th", { scope: "col", texto: "Negras" }), el("th", { scope: "col", texto: "Resultado" }),
                        conFoto ? el("th", { scope: "col", texto: "Foto de las planillas" }) : null)),
                    el("tbody", {}, ...r.mesas.map((m) => el("tr", { "data-mesa": String(m.mesa) },
                        el("th", { scope: "row", texto: String(m.mesa) }), el("td", {}, m.blancas, bandera(m, "blancas")), el("td", {}, m.negras, bandera(m, "negras")),
                        el("td", { class: "cam-mp-res", "data-vacio": m.resultado ? null : "si", texto: m.resultado || (r.vivo ? "sin resultado" : "—") }),
                        conFoto ? celdaFoto(m) : null))));
                return el("section", { class: "cam-mp-torneo", "data-tnr": t.tnr }, titulo, el("div", { class: "cam-tabla-envoltura" }, tabla));
            });
            // La tabla se vuelve a dibujar con cada relectura (cada 30 s): el foco que estaba en una camarita vuelve a la misma.
            const activo = document.activeElement;
            const tenia = activo && cuerpo.contains(activo) && activo.dataset.accion === "mp-foto" ? { mesa: activo.dataset.mesa, hoja: activo.dataset.hoja } : null;
            cuerpo.replaceChildren(...(bloques.length ? bloques : [el("p", { class: "cam-dj-vacio", texto: "Todavía no hay pareos de tus mesas." })]));
            decir((sinSenal ? "Sin señal: son los pareos de " : "Actualizado ") + hace(ultima.cuando), sinSenal);
            const va = enfocar || tenia;
            enfocar = null;
            if (va) {
                const b = cuerpo.querySelector('[data-accion="mp-foto"][data-mesa="' + va.mesa + '"][data-hoja="' + (va.hoja || 1) + '"]') || cuerpo.querySelector('[data-accion="mp-foto"][data-mesa="' + va.mesa + '"]');
                if (b) b.focus();
            }
        }

        // La foto de una mesa de una ronda anterior. La ventana se cierra (la guía de la cámara es una capa de la página y quedaría
        // debajo de un diálogo modal) y se vuelve a abrir en la misma ronda, diciendo cómo quedó y con el foco en esa camarita.
        async function tomar(t, m, hoja) {
            const rondaFoto = elegida;
            dialogo.close();
            let r = null;
            try { r = await foto({ tnr: t.tnr, ronda: rondaFoto, mesa: m.mesa, blancas: m.blancas, negras: m.negras, hoja }); }
            catch (e) { r = { ok: false, error: true, texto: e && e.message ? e.message : "No se pudo subir la foto." }; }
            // Lo que ya subió se marca enseguida (la lectura siguiente lo confirma); lo que quedó en la cola sin señal, todavía no.
            if (r && r.ok && !r.pendiente && ultima) {
                const suyo = (ultima.datos.torneos || []).find((x) => x.tnr === t.tnr && x.propio);
                if (suyo) suyo.fotos = (suyo.fotos || []).filter((f) => !(f.ronda === rondaFoto && f.mesa === m.mesa && (f.hoja || 1) === hoja)).concat([{ ronda: rondaFoto, mesa: m.mesa, hoja }]);
            }
            abrir({ pedir, ronda: rondaFoto, ahora, foto, mensaje: r && r.texto ? { texto: r.texto, error: !!r.error } : null, enfocar: { mesa: m.mesa, hoja } });
        }

        async function actualizar() {
            try { await traer(pedir, ahora); sinSenal = false; reintentar.hidden = true; pintar(); }
            catch (e) {
                if (ultima) { sinSenal = true; pintar(); return; }
                decir("No se pudieron leer los pareos: " + (e && e.message ? e.message : "revisa la conexión."), true);
                reintentar.hidden = false; reintentar.onclick = () => { decir("Leyendo…"); actualizar(); };
            }
        }

        cerrar.addEventListener("click", () => dialogo.close());
        dialogo.addEventListener("close", () => { clearInterval(reloj); dialogo.remove(); });
        try { dialogo.showModal(); } catch (e) { dialogo.setAttribute("open", ""); }
        cerrar.focus();
        pintar();
        if (!ultima) decir("Leyendo tus pareos…");
        actualizar();
        reloj = setInterval(() => { if (!document.hidden) actualizar(); }, REFRESCO_MS);
        return dialogo;
    }

    global.CentroamericanoMisPareos = { abrir, rondasDe, deRonda, hojasCon, estado: () => ultima };
})(window);

/*! rev bfb5bbb0d2d82f9f */
