/* El encargado de pareo de la Mesa del árbitro: resultados, descansos pedidos y a quién sacar de la ronda que sigue.
 *
 * Un solo módulo para las dos entradas:
 *   - centroamericano-encargado-pareo.html#<token>: la persona de pareo, sin cuenta, con el QR que le da la organización
 *     (el token va después del «#»: no viaja en las visitas);
 *   - la pestaña «Pareo» de centroamericano-mesas.html: quien organiza ve lo mismo y crea o apaga esos QR.
 * Las cuentas las hace la Edge Function centroamericano-encargado-pareo (analisis.ts); esto pinta y manda.
 * Nada de aquí cambia Swiss-Manager ni chess-results.
 * Ver «El encargado de pareo» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const VENCE_DIAS = 10;
    const LEER_MS = 30000;
    const PAGINA = "centroamericano-encargado-pareo.html";
    const DECISIONES = [["sacar", "Sacarlo de la ronda"], ["retirar", "Retirarlo del torneo"], ["sigue", "Sigue jugando"]];
    const ESTADOS = { bien: "", incomparecencia: "Incomparecencia", falta: "Falta el resultado", "sin-publicar": "El árbitro lo anotó y no está publicado", "no-coincide": "No coincide con lo que anotó el árbitro" };

    function el(tag, attrs, ...hijos) {
        const n = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (v == null || v === false) continue;
            if (k === "texto") n.textContent = v;
            else if (k === "valor") n.value = v;
            else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
            else n.setAttribute(k, v === true ? "" : v);
        }
        for (const h of hijos) if (h != null && h !== false) n.append(h);
        return n;
    }
    const hora = (iso) => window.HoraCR.hora(new Date(iso));
    const boton = (texto, onclick, extra) => el("button", Object.assign({ type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", onclick }, extra), texto);
    const chip = (texto, clave) => el("span", { class: "cam-chip", "data-clave": clave, texto });
    const seccion = (id, titulo, nota, ...hijos) => el("section", { id, class: "mt-6", "aria-labelledby": id + "-t" }, el("h3", { class: "cam-subtitulo", id: id + "-t", texto: titulo }),
        nota && el("p", { class: "cam-herramientas-nota", texto: nota }), ...hijos);
    const vacio = (texto) => el("p", { class: "cam-nota-vacia", texto });
    const tabla = (titulo, encabezados, filas) => el("div", { class: "cam-tabla-envoltura mt-2", tabindex: "0", role: "group", "aria-label": titulo }, el("table", { class: "cam-tabla cam-rejilla" },
        el("caption", { class: "sr-only", texto: titulo }), el("thead", {}, el("tr", {}, ...encabezados.map((t) => el("th", { scope: "col", texto: t })))),
        el("tbody", {}, ...filas.map((f) => (f instanceof Node ? f : el("tr", {}, ...f.map((c) => el("td", {}, c))))))));

    // o: { raiz, token? | evento? (función), visible? }
    function crear(o) {
        const raiz = o.raiz;
        let torneos = [], tnr = "", datos = null, ronda = 0, filtro = "todos", turno = 0, ocupado = false, leidoEvento = null;
        const partes = {};

        async function pedir(cuerpo) {
            const quien = o.token ? { token: o.token } : { evento: o.evento() };
            const { data, error } = await window.sb.functions.invoke("centroamericano-encargado-pareo", { body: Object.assign(quien, cuerpo) });
            let d = data;
            if (error && error.context && typeof error.context.json === "function") { try { d = await error.context.json(); } catch (e) { /* sin cuerpo */ } }
            if (error || !d || d.error) {
                const e = new Error((d && typeof d.error === "string" && d.error) || "No hubo respuesta. Revisa tu conexión.");
                e.http = error && error.context && error.context.status;
                throw e;
            }
            return d;
        }

        function armar() {
            partes.torneo = el("select", { id: "ep-torneo", class: "cam-select", onchange: () => { tnr = partes.torneo.value; datos = null; ronda = 0; leer(false); } });
            partes.estado = el("p", { id: "ep-estado", class: "cam-herramientas-nota", role: "status" });
            partes.cuerpo = el("div", { id: "ep-cuerpo" });
            raiz.replaceChildren(
                el("div", { class: "cam-herramientas" },
                    el("label", { class: "cam-herramientas-campo", for: "ep-torneo" }, "Torneo"), partes.torneo,
                    boton("Actualizar", () => leer(true), { id: "ep-actualizar" }), partes.estado),
                partes.cuerpo);
        }

        async function torneosDe() {
            const d = await pedir({ action: "torneos" });
            torneos = d.torneos;
            if (!torneos.some((t) => t.tnr === tnr)) { tnr = torneos.length ? torneos[0].tnr : ""; datos = null; ronda = 0; }
            partes.torneo.replaceChildren(...torneos.map((t) => el("option", { value: t.tnr, texto: t.nombre })));
            partes.torneo.value = tnr;
            return d;
        }

        async function leer(fresca) {
            const este = ++turno;
            if (!tnr) { partes.cuerpo.replaceChildren(vacio("Este evento todavía no tiene torneos.")); return; }
            if (!datos) partes.cuerpo.replaceChildren(vacio("Leyendo las rondas…"));
            else partes.estado.textContent = "Actualizando…";
            try {
                const d = await pedir({ action: "leer", tnr, fresca: !!fresca });
                if (este !== turno) return; // ya se pidió otro torneo
                const antes = datos;
                datos = d;
                if (!ronda || (antes && ronda === antes.actual)) ronda = d.actual;
                pintar();
                partes.estado.textContent = "Leído a las " + hora(d.leido);
            } catch (e) {
                if (este !== turno) return;
                partes.estado.textContent = e.message + (datos ? " Sigues viendo lo que se leyó a las " + hora(datos.leido) : "");
                if (!datos) partes.cuerpo.replaceChildren(vacio("No se pudo leer el torneo."));
                if (o.token && [401, 403, 404].includes(e.http)) o.alCaer(e.message);
            }
        }

        async function mandar(cuerpo) {
            if (ocupado) return;
            ocupado = true;
            try { await pedir(Object.assign({ tnr }, cuerpo)); }
            catch (e) { await window.Avisos.alerta(e.message, { titulo: "No se guardó", aceptar: "Entendido" }); }
            finally { ocupado = false; }
            await leer(false);
        }

        const decidir = (jugador, decision, nota) => mandar({ action: "decidir", ronda: datos.siguiente, jugador, decision, nota: nota || "" });
        const hecho = (x, si) => mandar(x.descanso ? { action: "cargado", descanso: x.descanso, hecho: si } : { action: "hecho", ronda: x.ronda, jugador: x.jugador, hecho: si });

        // ------------------------------------------------------------ las secciones
        function pasos(d) {
            if (d.siguiente == null) return seccion("ep-pasos", "El torneo ya va por su última ronda", "No hay otra ronda que emparejar: queda revisar que los resultados estén bien.");
            return seccion("ep-pasos", d.listo ? "Ya se puede hacer el pareo de la ronda " + d.siguiente : "Antes de hacer el pareo de la ronda " + d.siguiente, null,
                el("ul", { class: "ep-pasos" }, ...d.pasos.map((p) => el("li", {}, chip(p.ok ? "Listo" : "Falta", p.ok ? "si" : "no"), " " + p.texto))));
        }

        function porDecidir(d) {
            if (d.siguiente == null) return null;
            const filas = d.porDecidir.map((x) => {
                const dec = x.decision;
                const motivo = (x.seguro ? "Perdió por incomparecencia en la mesa " : "Todavía no ha llegado a la mesa ") + x.mesa
                    + (x.ausencias.length ? ". Ya había faltado en la ronda " + x.ausencias.join(", ") : "") + ".";
                return el("tr", { "data-jugador": x.jugador },
                    el("td", {}, el("strong", { texto: x.jugador }), el("span", { class: "block", texto: motivo })),
                    el("td", {}, x.descansa ? "Ya pidió descanso en la ronda " + d.siguiente : dec ? (DECISIONES.find(([k]) => k === dec.decision) || ["", dec.decision])[1] + " (" + dec.por + ", " + hora(dec.decidido_en) + ")" : chip("Por decidir", "no")),
                    el("td", {}, el("div", { class: "ep-botones" }, ...DECISIONES.map(([k, t]) => boton(t, () => decidir(x.jugador, k), { "data-decision": k, "aria-pressed": dec && dec.decision === k ? "true" : "false", "aria-label": t + ": " + x.jugador })))));
            });
            const quien = el("input", { id: "ep-otro", class: "cam-campo", list: "ep-jugadores", autocomplete: "off", required: true, maxlength: "120" });
            const que = el("select", { id: "ep-otro-que", class: "cam-select" }, ...DECISIONES.slice(0, 2).map(([k, t]) => el("option", { value: k, texto: t })));
            const nota = el("input", { id: "ep-otro-nota", class: "cam-campo", maxlength: "300", autocomplete: "off" });
            return seccion("ep-decidir", "Ausentes de la ronda " + d.actual + ": ¿juegan la " + d.siguiente + "?",
                "Quien perdió por incomparecencia, y quien el árbitro marcó «no ha llegado» y sigue sin resultado. Decide si se le empareja.",
                filas.length ? tabla("Ausentes por decidir", ["Jugador", "Qué se decidió", "Decidir"], filas) : vacio("Nadie perdió por incomparecencia en la ronda " + d.actual + "."),
                el("details", { class: "cam-detalle mt-3" }, el("summary", { texto: "Sacar a otro jugador" }),
                    el("form", { class: "ep-form mt-2", id: "ep-otro-form", onsubmit: (e) => {
                        e.preventDefault();
                        const n = quien.value.trim();
                        if (!d.jugadores.includes(n)) { quien.setCustomValidity("Elige el nombre de la lista, como está en el torneo."); quien.reportValidity(); return; }
                        decidir(n, que.value, nota.value);
                    } },
                    el("label", { for: "ep-otro" }, "Jugador"), quien, el("datalist", { id: "ep-jugadores" }, ...d.jugadores.map((n) => el("option", { value: n }))),
                    el("label", { for: "ep-otro-que" }, "Qué hacer"), que, el("label", { for: "ep-otro-nota" }, "Nota (opcional; nada de salud)"), nota,
                    el("button", { type: "submit", class: "cam-btn cam-btn-chico" }, "Anotarlo"))));
        }

        function noEmparejar(d) {
            if (d.siguiente == null) return null;
            const filas = d.noEmparejar.map((x) => el("tr", { "data-jugador": x.jugador },
                el("td", {}, el("strong", { texto: x.jugador }), el("span", { class: "block", texto: x.motivo })),
                el("td", {}, el("label", { class: "ep-hecho" }, el("input", { type: "checkbox", checked: x.hecho, "aria-label": "Ya está en Swiss-Manager: " + x.jugador, onchange: (e) => hecho(x, e.target.checked) }), x.hecho ? "Hecho" : "Por hacer")),
                el("td", {}, x.descanso ? "" : boton("Deshacer", () => mandar({ action: "decidir", ronda: x.ronda, jugador: x.jugador, decision: "quitar" }), { "aria-label": "Deshacer la decisión de " + x.jugador }))));
            const texto = () => "No emparejar en la ronda " + d.siguiente + " (" + torneos.find((t) => t.tnr === tnr).nombre + "):\n" + d.noEmparejar.map((x) => "- " + x.jugador + ". " + x.motivo).join("\n");
            return seccion("ep-fuera", "A quién no emparejar en la ronda " + d.siguiente, "Los descansos pedidos y las decisiones de arriba, juntos. Sácalos en Swiss-Manager antes de hacer el pareo y márcalos aquí.",
                filas.length ? tabla("Jugadores que no se emparejan en la ronda " + d.siguiente, ["Jugador", "En Swiss-Manager", ""], filas) : vacio("Nadie: se empareja a todos."),
                filas.length ? el("div", { class: "ep-botones mt-2" }, boton("Copiar la lista", async () => {
                    try { await navigator.clipboard.writeText(texto()); partes.estado.textContent = "Lista copiada."; } catch (e) { window.Avisos.alerta(texto(), { titulo: "Cópiala de aquí", aceptar: "Cerrar" }); }
                })) : null);
        }

        function revision(d) {
            return seccion("ep-revision", "Revisión del emparejamiento de la ronda " + d.actual, "Compara lo publicado con los descansos, las decisiones y las rondas anteriores. Avisa; no reemplaza la revisión del árbitro.",
                d.revision.length ? el("ul", { class: "ep-pasos" }, ...d.revision.map((x) => el("li", {}, chip(x.nivel === "mal" ? "Corregir" : "Mirar", x.nivel === "mal" ? "no" : "neutro"), " " + (x.mesa ? "Mesa " + x.mesa + ": " : "") + x.texto)))
                    : vacio("No se encontró nada raro."));
        }

        function resultados(d) {
            const r = d.resultados.find((x) => x.ronda === ronda) || d.resultados[d.resultados.length - 1];
            const FILTROS = [["todos", "Todos", () => true], ["pendientes", "Por revisar", (m) => m.estado !== "bien" && m.estado !== "incomparecencia"], ["incomparecencia", "Incomparecencias", (m) => m.estado === "incomparecencia"]];
            const mesas = r.mesas.filter(FILTROS.find(([k]) => k === filtro)[2]);
            const otras = [...d.faltan, ...d.noCoinciden].filter((m) => m.ronda !== d.actual);
            const sel = el("select", { id: "ep-ronda", class: "cam-select", onchange: () => { ronda = Number(sel.value); pintar("ep-ronda"); } }, ...d.resultados.map((x) => el("option", { value: x.ronda, texto: "Ronda " + x.ronda })));
            sel.value = r.ronda;
            return seccion("ep-resultados", "Resultados", null,
                otras.length ? el("p", { class: "cam-fallo", texto: "Hay resultados por revisar en rondas anteriores: " + otras.map((m) => "ronda " + m.ronda + ", mesa " + m.mesa).join("; ") + "." }) : null,
                el("div", { class: "cam-herramientas" }, el("label", { class: "cam-herramientas-campo", for: "ep-ronda" }, "Ver"), sel,
                    ...FILTROS.map(([k, t, f]) => el("button", { type: "button", class: "cam-filtro", id: "ep-filtro-" + k, "aria-pressed": filtro === k ? "true" : "false", onclick: () => { filtro = k; pintar("ep-filtro-" + k); } }, t + " (" + r.mesas.filter(f).length + ")"))),
                mesas.length ? tabla("Resultados de la ronda " + r.ronda, ["Mesa", "Blancas", "Resultado", "Negras", "Lo que anotó el árbitro", "Estado"], mesas.map((m) => el("tr", { "data-mesa": m.mesa, "data-estado": m.estado },
                    el("td", { texto: m.mesa }), el("td", { texto: m.blancas }), el("td", {}, el("strong", { texto: m.resultado || "—" })), el("td", { texto: m.negras }),
                    el("td", { texto: m.anotado ? m.anotado + " (" + m.arbitro + ")" : "—" }), el("td", {}, ESTADOS[m.estado] ? chip(ESTADOS[m.estado], m.estado === "incomparecencia" ? "neutro" : "no") : "Bien")))) : vacio("Ninguna mesa con ese filtro."),
                r.libres.length ? el("details", { class: "cam-detalle mt-2" }, el("summary", { texto: "Sin rival en la ronda " + r.ronda + " (" + r.libres.length + ")" }),
                    el("ul", { class: "cam-lista-simple mt-2" }, ...r.libres.map((l) => el("li", { texto: l.nombre + ": " + (l.tipo === "bye" ? "bye" : "sin emparejar") })))) : null);
        }

        function descansos(d) {
            if (!d.conDescansos) return null;
            const abierta = d.siguiente != null && !d.cerradas.includes(d.siguiente);
            return seccion("ep-descansos", "Descansos pedidos en el formulario", "Solo los confirmados desde el correo del jugador o anotados en la mesa. Valen 0 puntos.",
                d.descansos.length ? tabla("Descansos pedidos", ["Ronda", "Jugador", "En el torneo", "En Swiss-Manager"], d.descansos.map((x) => [String(x.ronda), x.nombre + " (" + x.codigo + ")",
                    x.enTorneo || (d.jugadores.length ? "No lo encuentro con ese nombre: búscalo a mano" : "Todavía no hay emparejamientos"), x.cargado_en ? "Hecho" : "Por hacer"])) : vacio("Nadie tiene un descanso confirmado."),
                d.siguiente == null ? null : el("div", { class: "ep-botones mt-2" }, abierta
                    ? boton("El pareo de la ronda " + d.siguiente + " ya salió: cerrar sus descansos", async () => {
                        if (await window.Avisos.confirmar("Nadie más puede pedir, confirmar ni cancelar un descanso de la ronda " + d.siguiente + ". Lo puedes deshacer.", { titulo: "¿Ya salió la ronda " + d.siguiente + "?", aceptar: "Sí, cerrarla" })) mandar({ action: "salio", ronda: d.siguiente, salio: true });
                    }, { id: "ep-salio" })
                    : boton("Volver a abrir los descansos de la ronda " + d.siguiente, () => mandar({ action: "salio", ronda: d.siguiente, salio: false }), { id: "ep-salio" })));
        }

        const notas = (d) => (d.notas.length ? seccion("ep-notas", "Cambios que anotó la organización", "De todos los torneos del evento.",
            el("ul", { class: "cam-lista-simple" }, ...d.notas.map((n) => el("li", {}, el("strong", { texto: n.nombre + " (" + n.codigo + "): " }), n.nota)))) : null);

        function pintar(enfocar) {
            const d = datos;
            // Lo que se está escribiendo en «Sacar a otro» no se pierde cuando la página se pone al día sola.
            const escrito = ["ep-otro", "ep-otro-que", "ep-otro-nota"].map((id) => [id, (document.getElementById(id) || {}).value]);
            const abiertos = [...partes.cuerpo.querySelectorAll("details[open]")].map((x) => x.querySelector("summary").textContent);
            const foco = enfocar || (partes.cuerpo.contains(document.activeElement) && document.activeElement.id);
            const hay = d.actual > 0;
            partes.cuerpo.replaceChildren(...[
                hay ? pasos(d) : seccion("ep-pasos", "Todavía no hay emparejamientos", "Cuando salga la ronda 1 aparecen aquí los resultados y los ausentes."),
                hay && porDecidir(d), noEmparejar(d), hay && revision(d), hay && resultados(d), descansos(d), notas(d)].filter(Boolean));
            partes.cuerpo.querySelectorAll("details").forEach((x) => { if (abiertos.includes(x.querySelector("summary").textContent)) x.open = true; });
            for (const [id, v] of escrito) { const c = document.getElementById(id); if (c && v && !ocupado) c.value = v; }
            const otro = document.getElementById("ep-otro");
            if (otro) otro.addEventListener("input", () => otro.setCustomValidity(""));
            if (foco && document.getElementById(foco)) document.getElementById(foco).focus();
        }

        async function abrir() {
            const d = await torneosDe();
            leidoEvento = d.evento;
            await leer(false);
            return d;
        }
        armar();
        setInterval(() => { if (!document.hidden && !ocupado && tnr && datos && (!o.visible || o.visible())) leer(false); }, LEER_MS);
        return { abrir, evento: () => leidoEvento };
    }

    // ---------------------------------------------------------------- los QR, del lado de la organización
    function asignar(raiz, evento) {
        const nombre = el("input", { id: "ep-nombre", class: "cam-select", maxlength: "80", required: true, autocomplete: "off" });
        const lista = el("div", { id: "ep-enlaces", class: "cam-fp-enlaces" });
        const decir = el("p", { id: "ep-aviso", class: "cam-herramientas-nota", role: "status" });
        const fallo = (e) => window.Avisos.alerta(e.message, { titulo: "No se pudo", aceptar: "Entendido" });
        async function cargar() {
            const ev = evento();
            const { data, error } = ev ? await window.sb.from("centroamericano_ep_enlaces").select("id, token, nombre, vence, ultimo_uso").eq("evento", ev).eq("revocada", false)
                .gt("vence", new Date().toISOString()).order("creada", { ascending: true }).range(0, 99) : { data: [] };
            if (error) { decir.textContent = "No se pudieron leer los enlaces: " + error.message; return; }
            const base = location.origin + location.pathname.replace(/[^/]*$/, "") + PAGINA + "#";
            lista.replaceChildren(...(data || []).map((x) => el("article", { class: "cam-fp-enlace", "data-id": x.id },
                el("div", {}, el("p", { class: "font-bold", texto: x.nombre }),
                    el("p", { class: "cam-fp-detalle", texto: (x.ultimo_uso ? "Entró por última vez a las " + hora(x.ultimo_uso) : "Todavía no ha entrado") + " · vence el " + window.HoraCR.fecha(new Date(x.vence)) }),
                    el("div", { class: "cam-fp-acciones mt-1" },
                        boton("Copiar el enlace", () => navigator.clipboard.writeText(base + x.token).then(() => { decir.textContent = "Enlace de " + x.nombre + " copiado."; }, () => window.Avisos.alerta(base + x.token, { titulo: "Cópialo de aquí", aceptar: "Cerrar" }))),
                        el("a", { class: "cam-btn cam-btn-claro cam-btn-chico", target: "_blank", rel: "noopener", href: "https://wa.me/?text=" + encodeURIComponent("Tu herramienta de encargado de pareo en " + ev + " (no la compartas): " + base + x.token) }, "Mandar por WhatsApp"),
                        boton("Apagar", async () => {
                            if (!await window.Avisos.confirmar("El QR de " + x.nombre + " deja de funcionar ya. Lo que decidió se queda.", { titulo: "Apagar el QR de " + x.nombre, aceptar: "Apagar", peligro: true })) return;
                            const r = await window.sb.from("centroamericano_ep_enlaces").update({ revocada: true }).eq("id", x.id);
                            if (r.error) await fallo(r.error);
                            cargar();
                        }))),
                window.QrSvg ? window.QrSvg.dibujar(base + x.token, "QR de " + x.nombre + ", encargado de pareo", { marca: true }) : null)));
        }
        raiz.replaceChildren(el("details", { class: "cam-detalle", id: "ep-asignar" }, el("summary", { texto: "Asignar a la persona de pareo" }),
            el("p", { class: "cam-herramientas-nota mt-2", texto: "Crea su QR: entra sin cuenta, desde su computadora o su celular, y ve lo mismo que esta pestaña. Dura " + VENCE_DIAS + " días y lo puedes apagar." }),
            el("form", { class: "cam-herramientas mt-2", id: "ep-asignar-form", onsubmit: async (e) => {
                e.preventDefault();
                const n = nombre.value.trim(), ev = evento();
                if (!n || !ev) return;
                const { error } = await window.sb.from("centroamericano_ep_enlaces").insert({ evento: ev, nombre: n, vence: new Date(Date.now() + VENCE_DIAS * 864e5).toISOString() });
                if (error) { await fallo(error); return; }
                nombre.value = ""; decir.textContent = "Listo: el QR de " + n + " está abajo."; cargar();
            } }, el("label", { class: "cam-herramientas-campo", for: "ep-nombre" }, "Nombre"), nombre, el("button", { type: "submit", class: "cam-btn cam-btn-chico" }, "Crear su QR")),
            decir, lista));
        return { cargar };
    }

    // La pestaña «Pareo»: se lee al abrirla (y otra vez si cambió el evento), no al cargar la Mesa.
    function iniciar(o) {
        const app = crear({ raiz: o.raiz, evento: o.evento, visible: o.visible });
        const qr = asignar(o.asignar, o.evento);
        return { abrir: async () => {
            qr.cargar();
            if (app.evento() === o.evento()) return;
            try { await app.abrir(); } catch (e) { document.getElementById("ep-estado").textContent = e.message; }
        } };
    }
    window.EncargadoPareo = { iniciar };

    // La página suelta.
    const suelta = document.getElementById("ep-suelta");
    if (!suelta) return;
    const token = (location.hash || "").replace(/^#(t=)?/, "").trim();
    const caer = (texto) => { const s = document.getElementById("sin-enlace"); s.textContent = texto; s.hidden = false; suelta.hidden = true; };
    if (!/^[0-9a-f]{64}$/.test(token)) { caer("Esta página se abre con el QR que te da la organización del torneo. Escanéalo otra vez o pide uno nuevo."); return; }
    const app = crear({ raiz: suelta, token, alCaer: caer });
    suelta.hidden = false;
    const entrar = () => app.abrir().then((d) => { document.getElementById("ep-quien").textContent = d.nombre + " · " + d.evento; }, (e) => {
        if ([401, 403, 404].includes(e.http)) { caer(e.message); return; }
        document.getElementById("ep-estado").textContent = e.message + " Se intenta otra vez en unos segundos.";
        setTimeout(entrar, 8000);
    });
    entrar();
})();

/*! rev bfb5bbb0d2d82f9f */
