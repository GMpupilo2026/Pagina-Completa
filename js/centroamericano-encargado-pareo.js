/* El encargado de pareo de la Mesa del árbitro: resultados, descansos pedidos y a quién sacar de la ronda que sigue.
 *
 * Un solo módulo para las dos entradas:
 *   - centroamericano-encargado-pareo.html#<token>: la persona de pareo, sin cuenta, con el QR que le da la organización
 *     (el token va después del «#»: no viaja en las visitas);
 *   - la pestaña «Pareo» de centroamericano-mesas.html: quien organiza ve lo mismo y crea o apaga esos QR.
 * Las cuentas las hace la Edge Function centroamericano-encargado-pareo (analisis.ts); esto pinta y manda.
 * El pareo que se pega o se sube para revisarlo se manda a la función y no se guarda.
 * Nada de aquí cambia Swiss-Manager ni chess-results.
 * Ver «El encargado de pareo» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const VENCE_DIAS = 10;
    const LEER_MS = 30000;
    const TODOS_MS = 60000;
    const DE_LA_LISTA = "Elige el nombre de la lista, como está en el torneo.";
    const PAGINA = "centroamericano-encargado-pareo.html";
    const DECISIONES = [["sacar", "Sacarlo de la ronda"], ["retirar", "Retirarlo del torneo"], ["sigue", "Sigue jugando"]];
    const ESTADOS = { bien: "", incomparecencia: "Incomparecencia", falta: "Falta el resultado", "sin-publicar": "El árbitro lo anotó y no está publicado", "no-coincide": "No coincide con lo que anotó el árbitro" };

    // Lo que le puede faltar a una mesa. Los códigos son los de bitacora.ts, que arma el texto del aviso.
    const FALTAS = [["planilla", "La planilla"], ["firma-blancas", "Firma de las blancas"], ["firma-negras", "Firma de las negras"], ["firma-arbitro", "Firma del árbitro"], ["resultado", "El resultado en la planilla"],
        ["ilegible", "Planilla incompleta o ilegible"], ["foto", "La foto de las planillas"], ["orden", "Mesa sin ordenar"], ["otro", "Otra cosa (escríbela en la nota)"]];
    const nombreFalta = (f) => (FALTAS.find(([k]) => k === f) || ["", f])[1].replace(/ \(.*/, "");

    // «3, 5-7 y 12» → [3, 5, 6, 7, 12]. Algo que no se entiende es null: nunca se anota a medias.
    function leerMesas(texto) {
        const out = new Set();
        for (const p of String(texto).replace(/\s+(?:a|al)\s+|\s*[-–]\s*/g, "-").split(/[\s,;]+|\by\b/).filter(Boolean)) {
            const m = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(p), a = m && Number(m[1]), b = m && Number(m[2] || m[1]);
            if (!m || a < 1 || b < a || b - a > 99) return null;
            for (let i = a; i <= b; i++) out.add(i);
        }
        return out.size <= 100 ? [...out].sort((x, y) => x - y) : null;
    }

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

    // Lo que lleva un jugador, ronda por ronda, con lo publicado. El bye vale 1 punto; sin emparejar (el descanso), 0.
    function historial(d, jugador) {
        let puntos = 0;
        const filas = d.resultados.map((r) => {
            const m = r.mesas.find((x) => x.blancas === jugador || x.negras === jugador), l = r.libres.find((x) => x.nombre === jugador);
            if (!m) { if (l && l.tipo === "bye") puntos += 1; return [String(r.ronda), "—", l ? (l.tipo === "bye" ? "Bye" : "Sin emparejar") : "No estaba", "", l && l.tipo === "bye" ? "1" : "0"]; }
            const blancas = m.blancas === jugador, lado = (m.resultado || "").split("-")[blancas ? 0 : 1] || "";
            const v = m.resultado === "1/2" ? 0.5 : /^1/.test(lado) ? 1 : 0;
            puntos += v;
            return [String(r.ronda), String(m.mesa), blancas ? m.negras : m.blancas, blancas ? "Blancas" : "Negras",
                !m.resultado ? "Sin resultado" : lado === "0f" ? "0 (no se presentó)" : lado === "1f" ? "1 (el rival no se presentó)" : v === 0.5 ? "½" : String(v)];
        });
        return { puntos: String(puntos).replace(/^0?\.5$/, "½").replace(".5", "½"), filas };
    }

    // La bitácora de los árbitros de un torneo, para ReportePDF.generar. x: { evento, torneo, por }.
    function bitacoraPDF(d, x) {
        const corta = (iso) => new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", day: "2-digit", month: "2-digit" }).format(new Date(iso)) + " " + hora(iso);
        const b = [{ tipo: "titulo", texto: "Resumen" }, { tipo: "tabla", encabezados: ["Árbitro", "Anotado", "Pendiente"], anchos: [6, 2, 2], filas: d.arbitros.map((a) => [a.nombre, String(a.entradas.filter((e) => e.faltas.length).length), String(a.pendientes)]) }];
        for (const a of d.arbitros.filter((y) => y.entradas.length)) {
            b.push({ tipo: "titulo", texto: a.nombre }, { tipo: "lista", items: a.entradas.map((e) => ((e.ronda ? "Ronda " + e.ronda : "General") + (e.mesa ? ", mesa " + e.mesa : "") + ": " + (e.faltas.length ? "faltó " + e.faltas.map(nombreFalta).join(", ").toLowerCase() + (e.nota ? ". " + e.nota : "") : "nota: " + e.nota)
                + ". Anotado " + corta(e.creada) + "; " + (!e.faltas.length ? "no se le mandó" : (e.avisada_en ? "avisado " + corta(e.avisada_en) : "sin avisar") + "; " + (e.resuelta_en ? "entregado " + corta(e.resuelta_en) : "pendiente"))).replace(/\.?$/, ".")) });
        }
        b.push({ tipo: "nota", texto: "Documento interno de la organización, con las notas de quien lleva el pareo. Las horas son de Costa Rica." });
        return { titulo: "Bitácora de los árbitros", subtitulo: x.torneo + " · " + x.evento + (x.por ? " · " + x.por : ""), autor: "Ajedrez Integral", bloques: b, fotos: [] };
    }

    // El acta de una ronda, para ReportePDF.generar. x: { evento, torneo, por }.
    function acta(d, ronda, x) {
        const r = d.resultados.find((y) => y.ronda === ronda), t = (d.tiempos || []).find((y) => y.ronda === ronda), t2 = (d.tiempos || []).find((y) => y.ronda === ronda + 1);
        const aus = r.mesas.flatMap((m) => [[m.blancas, /^0f/.test(m.resultado)], [m.negras, /0f$/.test(m.resultado)]].filter(([, si]) => si).map(([n]) => [String(m.mesa), n]));
        const que = { sacar: "Fuera de la ronda", retirar: "Retirado del torneo", sigue: "Sigue jugando" };
        const dec = (d.decisiones || []).filter((y) => y.ronda === ronda), des = d.descansos.filter((y) => y.ronda === ronda);
        const con = (d.consultas || []).filter((y) => y.ronda === ronda), sin = r.mesas.filter((m) => !m.resultado), no = r.mesas.filter((m) => m.estado === "no-coincide");
        const cuando = (iso, exacta) => (iso ? (exacta ? "" : "a más tardar a las ") + window.HoraCR.fecha(new Date(iso)) + ", " + hora(iso) : "sin registro");
        const corta = (iso) => new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", day: "2-digit", month: "2-digit" }).format(new Date(iso)) + " " + hora(iso);
        const b = [], poner = (titulo, encabezados, anchos, filas, nada) => { b.push({ tipo: "titulo", texto: titulo }); b.push(filas.length ? { tipo: "tabla", encabezados, anchos, filas } : { tipo: "parrafo", texto: nada }); };
        b.push({ tipo: "titulo", texto: "Resumen" }, { tipo: "lista", items: [r.mesas.length + " partidas; " + sin.length + " sin resultado publicado.", "Emparejamiento publicado: " + cuando(t && t.publicada_en, t && t.publicada_exacta),
            "Último resultado: " + cuando(t && t.completa_en, t && t.completa_exacta), "Emparejamiento de la ronda siguiente: " + cuando(t2 && t2.publicada_en, t2 && t2.publicada_exacta)] });
        poner("Incomparecencias", ["Mesa", "Jugador"], [1, 7], aus, "Ninguna.");
        poner("Sin rival", ["Jugador", "Cómo"], [5, 3], r.libres.map((l) => [l.nombre, l.tipo === "bye" ? "Bye" : "Sin emparejar"]), "Nadie.");
        poner("Descansos pedidos para esta ronda", ["Código", "Jugador", "Confirmado", "En Swiss-Manager"], [2, 5, 3, 3], des.map((y) => [y.codigo, y.enTorneo || y.nombre, y.confirmado_en ? corta(y.confirmado_en) : "—", y.cargado_en ? corta(y.cargado_en) : "Sin marcar"]), "Ninguno.");
        poner("Decisiones para esta ronda", ["Jugador", "Decisión", "Quién y cuándo", "En Swiss-Manager"], [4, 4, 4, 3], dec.map((y) => [y.jugador, (que[y.decision] || y.decision) + (y.nota ? ": " + y.nota : ""), y.por + ", " + corta(y.decidido_en), y.hecho_en ? corta(y.hecho_en) : "Sin marcar"]), "Ninguna.");
        if (no.length) poner("Resultados que no coinciden", ["Mesa", "Partida", "Publicado", "El árbitro anotó"], [1, 5, 2, 3], no.map((m) => [String(m.mesa), m.blancas + " y " + m.negras, m.resultado, m.anotado + " (" + m.arbitro + ")"]), "");
        if (con.length) poner("Consultas a los árbitros", ["Mesa", "Árbitro", "Enviada", "Leída"], [1, 4, 3, 3], con.map((y) => [String(y.mesa), y.arbitro, corta(y.creado), y.leido_en ? corta(y.leido_en) : "No"]), "");
        b.push({ tipo: "nota", texto: "Los resultados son los publicados en chess-results cuando se generó esta acta (" + cuando(d.leido, true) + "). Las horas son de Costa Rica. «A más tardar» quiere decir que a esa hora ya estaba, y nadie lo había visto antes." });
        b.push({ tipo: "titulo", texto: "Firmas" }, { tipo: "parrafo", texto: "Encargado de pareo: " + (x.por || "______________________________") }, { tipo: "parrafo", texto: "Árbitro principal: ______________________________" });
        return { titulo: "Acta de la ronda " + ronda, subtitulo: x.torneo + " · " + x.evento, autor: "Ajedrez Integral", bloques: b, fotos: [] };
    }

    const minutos = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));

    // o: { raiz, token? | evento? (función), visible? }
    function crear(o) {
        const raiz = o.raiz;
        let torneos = [], tnr = "", datos = null, ronda = 0, filtro = "todos", turno = 0, ocupado = false, leidoEvento = null, quien = "", turnoTodos = 0;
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
            partes.torneo = el("select", { id: "ep-torneo", class: "cam-select", onchange: () => elegir(partes.torneo.value) });
            partes.estado = el("p", { id: "ep-estado", class: "cam-herramientas-nota", role: "status" });
            partes.cuerpo = el("div", { id: "ep-cuerpo" });
            partes.todos = el("div", { id: "ep-todos" });
            partes.avisos = o.token ? el("div", { id: "ep-avisos", class: "cam-herramientas mt-2" }) : null;
            const pegado = el("textarea", { id: "ep-pegado", class: "cam-campo", rows: "5", spellcheck: "false" });
            const archivo = el("input", { id: "ep-archivo", type: "file", accept: ".txt,.trf,.csv", class: "cam-campo", onchange: async () => { if (archivo.files[0]) { pegado.value = await textoDe(archivo.files[0]); archivo.value = ""; } } });
            partes.revisado = el("div", { id: "ep-revisado", role: "status" });
            // Vive fuera del cuerpo: lo pegado no se pierde cuando la página se pone al día sola.
            partes.previo = el("details", { class: "cam-detalle mt-6", id: "ep-previo" }, el("summary", { texto: "Revisar el pareo antes de publicarlo" }),
                el("form", { id: "ep-previo-form", class: "ep-form ep-form-ancho mt-2", onsubmit: (e) => { e.preventDefault(); revisarPrevio(pegado.value); } },
                    el("p", { class: "cam-herramientas-nota", texto: "Haz el pareo en Swiss-Manager y, sin subirlo todavía, copia la tabla (con su fila de títulos) y pégala aquí, o elige el archivo TRF. No se guarda." }),
                    el("label", { for: "ep-pegado" }, "Tabla del emparejamiento"), pegado, el("label", { for: "ep-archivo" }, "O elige el archivo (TRF, TXT o CSV)"), archivo,
                    el("button", { type: "submit", class: "cam-btn cam-btn-chico" }, "Revisarlo")), partes.revisado);
            raiz.replaceChildren(...[partes.avisos, partes.todos,
                el("div", { class: "cam-herramientas mt-4" },
                    el("label", { class: "cam-herramientas-campo", for: "ep-torneo" }, "Torneo"), partes.torneo,
                    boton("Actualizar", () => { leer(true); leerTodos(); }, { id: "ep-actualizar" }), partes.estado),
                armarBitacora(), partes.previo, partes.cuerpo].filter(Boolean));
        }

        // ------------------------------------------------------------ la bitácora de los árbitros
        // El formulario y la lista viven fuera del cuerpo: lo que se está anotando no se pierde al ponerse al día.
        let verTodo = false, datosBit = null;
        function armarBitacora() {
            const rondaB = el("input", { id: "ep-bt-ronda", class: "cam-campo", type: "number", min: "1", max: "99", inputmode: "numeric" });
            const mesasB = el("input", { id: "ep-bt-mesas", class: "cam-campo", autocomplete: "off", placeholder: "3, 5-7, 12", "aria-describedby": "ep-bt-ayuda" });
            const quienB = el("input", { id: "ep-bt-arbitro", class: "cam-campo", list: "ep-bt-arbitros", maxlength: "80", autocomplete: "off" });
            const notaB = el("input", { id: "ep-bt-nota", class: "cam-campo", maxlength: "300", autocomplete: "off" });
            const cajas = FALTAS.map(([k, t]) => el("label", { class: "ep-hecho" }, el("input", { type: "checkbox", value: k, id: "ep-bt-" + k }), t));
            const marcadas = () => cajas.map((c) => c.firstChild).filter((c) => c.checked).map((c) => c.value);
            partes.btDecir = el("p", { id: "ep-bt-decir", class: "cam-herramientas-nota", role: "status" });
            partes.btLista = el("div", { id: "ep-bt-lista" });
            partes.btTitulo = el("summary", { texto: "Bitácora de los árbitros" });
            partes.btNombres = el("datalist", { id: "ep-bt-arbitros" });
            partes.btFotos = el("p", { id: "ep-bt-fotos", class: "cam-herramientas-nota" });
            const anotar = async (avisar) => {
                const mesas = leerMesas(mesasB.value), faltas = marcadas(), decir = (t) => { partes.btDecir.textContent = t; };
                if (!mesas) { decir("No entendí las mesas. Escríbelas así: 3, 5-7, 12."); mesasB.focus(); return; }
                if (!mesas.length && !quienB.value.trim()) { decir("Escribe las mesas o elige al árbitro."); mesasB.focus(); return; }
                if (mesas.length && !rondaB.value) { decir("Escribe la ronda."); rondaB.focus(); return; }
                if (!faltas.length && !notaB.value.trim()) { decir("Marca qué faltó o escribe una nota."); return; }
                if (avisar && !faltas.length) { decir("Una nota sin nada marcado es solo tuya: usa «Anotar»."); return; }
                const r = await mandarBt({ action: "anotar", ronda: rondaB.value ? Number(rondaB.value) : null, mesas, faltas, nota: notaB.value.trim(), arbitro: quienB.value.trim(), avisar });
                if (!r) return;
                mesasB.value = quienB.value = notaB.value = "";
                cajas.forEach((c) => { c.firstChild.checked = false; });
                decir("Anotado a " + r.arbitros.join(", ") + "." + (r.avisados.length ? " Avisado en su tablet: " + r.avisados.join(", ") + "." : "") + (r.sinTablet.length ? " Sin tablet, avísale tú: " + r.sinTablet.join(", ") + "." : ""));
                mesasB.focus();
            };
            partes.bitacora = el("details", { class: "cam-detalle mt-4", id: "ep-bitacora" }, partes.btTitulo,
                el("p", { class: "cam-herramientas-nota mt-2", texto: "Anota lo que le faltó a cada mesa. El árbitro de la mesa se busca solo. Esto lo ven tú y la organización; al árbitro solo le llega lo que le mandas." }),
                el("form", { id: "ep-bt-form", class: "ep-form ep-form-ancho mt-2", onsubmit: (e) => { e.preventDefault(); anotar(false); } },
                    el("div", { class: "ep-fila" }, el("div", {}, el("label", { for: "ep-bt-ronda" }, "Ronda"), rondaB), el("div", {}, el("label", { for: "ep-bt-mesas" }, "Mesas"), mesasB),
                        el("div", {}, el("label", { for: "ep-bt-arbitro" }, "Árbitro (si no es el de la mesa)"), quienB, partes.btNombres)),
                    el("fieldset", { class: "ep-faltas" }, el("legend", { texto: "Qué faltó" }), ...cajas),
                    el("label", { for: "ep-bt-nota" }, "Nota (opcional)"), notaB,
                    el("p", { id: "ep-bt-ayuda", class: "cam-herramientas-nota", texto: "Si marcas algo, la nota le llega al árbitro con el aviso. Si no marcas nada, es una nota solo tuya. Nada de salud." }),
                    el("div", { class: "ep-botones" }, el("button", { type: "submit", class: "cam-btn cam-btn-chico" }, "Anotar"), boton("Anotar y avisarle", () => anotar(true), { id: "ep-bt-avisar" }))),
                partes.btDecir, partes.btFotos, partes.btLista);
            // Desde la tabla de resultados: la ronda y la mesa ya puestas.
            partes.anotarMesa = (r, m) => { partes.bitacora.open = true; rondaB.value = r; mesasB.value = m; quienB.value = ""; partes.bitacora.scrollIntoView({ block: "start" }); cajas[0].firstChild.focus({ preventScroll: true }); };
            partes.rondaBt = rondaB;
            return partes.bitacora;
        }
        async function mandarBt(cuerpo) {
            if (ocupado) return null;
            ocupado = true;
            let r = null;
            try { r = await pedir(Object.assign({ tnr }, cuerpo)); }
            catch (e) { partes.btDecir.textContent = e.message; }
            finally { ocupado = false; }
            if (r) { await leer(false); leerTodos(); }
            return r;
        }
        function pintarBitacora(d) {
            datosBit = d;
            const deben = d.arbitros.reduce((n, a) => n + a.pendientes, 0), foco = partes.btLista.contains(document.activeElement) && document.activeElement.id;
            partes.btTitulo.textContent = "Bitácora de los árbitros" + (deben ? " (" + deben + (deben === 1 ? " pendiente)" : " pendientes)") : "");
            partes.btNombres.replaceChildren(...d.arbitros.map((a) => el("option", { value: a.nombre })));
            // La ronda sigue a la del torneo mientras nadie la haya cambiado a mano.
            if (d.actual && (!partes.rondaBt.value || partes.rondaBt.value === partes.rondaPuesta)) partes.rondaBt.value = partes.rondaPuesta = String(d.actual);
            // Solo si en esa ronda ya se subió alguna foto: hay torneos en que no se toman.
            const r = d.resultados.find((x) => x.ronda === ronda), con = new Set(d.fotos.filter(([x]) => x === ronda).map(([, m]) => m)), sin = r && con.size ? r.mesas.filter((m) => m.resultado && !con.has(m.mesa)).map((m) => m.mesa) : [];
            partes.btFotos.textContent = sin.length ? "Ronda " + ronda + ", con resultado y sin foto de las planillas: mesa " + sin.join(", ") + "." : "";
            // Un torneo dura varios días: de otro día va también la fecha.
            const f = (iso) => (window.HoraCR.fecha(new Date(iso)) === window.HoraCR.fecha(new Date()) ? "a las " : "el " + window.HoraCR.fecha(new Date(iso)) + " a las ") + hora(iso);
            const fila = (e) => {
                const que = e.faltas.length ? "Falta: " + e.faltas.map(nombreFalta).join(", ") + (e.nota ? ". " + e.nota : "") : "Nota tuya: " + e.nota, donde = (e.ronda ? "Ronda " + e.ronda : "General") + (e.mesa ? ", mesa " + e.mesa : "");
                const aviso = !e.faltas.length ? "" : !e.avisada_en ? "Sin avisar" : "Avisado " + f(e.avisada_en) + (!e.por_tablet ? " (a mano)" : e.leido_en ? ", leído " + f(e.leido_en) : ", todavía no lo lee");
                return el("li", { "data-id": e.id, "data-hecho": e.resuelta_en ? "si" : null }, el("div", {}, el("strong", { texto: donde + ". " }), que, el("span", { class: "block cam-herramientas-nota", texto: e.resuelta_en ? "Entregado " + f(e.resuelta_en) + " (" + e.resuelta_por + ")" : aviso })),
                    el("div", { class: "ep-botones" }, e.faltas.length ? el("label", { class: "ep-hecho" }, el("input", { type: "checkbox", id: "ep-bt-ok-" + e.id, checked: !!e.resuelta_en, "aria-label": "Ya lo entregó: " + donde, onchange: (x) => mandarBt({ action: "entregado", id: e.id, hecho: x.target.checked }) }), "Entregado") : null,
                        boton("Borrar", async () => { if (await window.Avisos.confirmar(donde + ". " + que, { titulo: "¿Borrar esta línea?", aceptar: "Borrar", peligro: true })) mandarBt({ action: "borrar", id: e.id }); }, { id: "ep-bt-x-" + e.id, "aria-label": "Borrar: " + donde })));
            };
            const arbitros = d.arbitros.map((a, i) => {
                const ver = a.entradas.filter((e) => verTodo || !e.resuelta_en), mensaje = a.texto;
                return el("article", { class: "ep-arbitro", "data-arbitro": a.nombre }, el("h4", { class: "font-bold" }, a.nombre + " ", a.pendientes ? chip("Pendientes: " + a.pendientes, "no") : chip("Al día", "si")),
                    el("p", { class: "cam-herramientas-nota", texto: a.tablet ? (a.mesas.length === 1 && a.mesas[0][0] === a.mesas[0][1] ? "Mesa " : "Mesas ") + a.mesas.map(([x, y]) => (x === y ? x : x + " a " + y)).join(", ") : "Sin tablet con mesas asignadas: el aviso se lo mandas tú." }),
                    ver.length ? el("ul", { class: "ep-lineas" }, ...ver.map(fila)) : null,
                    a.pendientes ? el("div", { class: "ep-botones mt-2" }, a.tablet ? boton("Avisarle lo pendiente", async () => { const x = await mandarBt({ action: "avisar", arbitro: a.nombre }); if (x) partes.btDecir.textContent = "Aviso mandado a la tablet de " + a.nombre + "."; }, { id: "ep-bt-av-" + i, "aria-label": "Avisarle lo pendiente a " + a.nombre }) : null,
                        boton("Copiar el mensaje", async () => {
                            try { await navigator.clipboard.writeText(mensaje); partes.btDecir.textContent = "Mensaje para " + a.nombre + " copiado."; } catch (e) { window.Avisos.alerta(mensaje, { titulo: "Cópialo de aquí", aceptar: "Cerrar" }); }
                        }, { id: "ep-bt-cp-" + i, "aria-label": "Copiar el mensaje para " + a.nombre }),
                        el("a", { class: "cam-btn cam-btn-claro cam-btn-chico", target: "_blank", rel: "noopener", "aria-label": "Mandar por WhatsApp a " + a.nombre, href: "https://wa.me/?text=" + encodeURIComponent(mensaje) }, "WhatsApp"),
                        boton("Ya está avisado", () => mandarBt({ action: "avisar", arbitro: a.nombre, a_mano: true }), { id: "ep-bt-ya-" + i, "aria-label": "Ya está avisado: " + a.nombre })) : null);
            });
            const conTablet = d.arbitros.filter((a) => a.pendientes && a.tablet).length;
            partes.btLista.replaceChildren(...[el("div", { class: "ep-botones mt-3" },
                el("button", { type: "button", class: "cam-filtro", id: "ep-bt-todo", "aria-pressed": verTodo ? "true" : "false", onclick: () => { verTodo = !verTodo; pintarBitacora(datosBit); } }, "Ver también lo entregado"),
                conTablet > 1 ? boton("Avisarles a todos", async () => {
                    if (!await window.Avisos.confirmar("A cada uno le llega a su tablet solo lo suyo. Árbitros con algo pendiente y tablet: " + conTablet + ".", { titulo: "¿Avisarles a todos?", aceptar: "Sí, avisarles" })) return;
                    const x = await mandarBt({ action: "avisar" });
                    if (x) partes.btDecir.textContent = "Avisado en su tablet: " + x.avisados.join(", ") + "." + (x.sinTablet.length ? " Sin tablet, avísale tú: " + x.sinTablet.join(", ") + "." : "");
                }, { id: "ep-bt-todos" }) : null,
                window.ReportePDF && d.arbitros.some((a) => a.entradas.length) ? boton("Bajar la bitácora", () => bajar(bitacoraPDF(d, { evento: leidoEvento, torneo: elTorneo().nombre, por: o.token ? quien : "" }), "bitacora-arbitros", "Bitácora descargada."), { id: "ep-bt-pdf" }) : null),
            ...(arbitros.length ? arbitros : [vacio("Todavía no hay árbitros con mesas en este torneo. Puedes anotar escribiendo el nombre del árbitro.")])]);
            if (foco && document.getElementById(foco)) document.getElementById(foco).focus();
        }

        // Swiss-Manager guarda en Windows: si no es UTF-8, es windows-1252 (las tildes de los nombres).
        async function textoDe(f) {
            const b = await f.arrayBuffer();
            try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { return new TextDecoder("windows-1252").decode(b); }
        }
        async function revisarPrevio(texto) {
            if (!texto.trim()) { partes.revisado.textContent = "Pega la tabla o elige el archivo."; return; }
            const de = tnr;
            partes.revisado.textContent = "Revisando…";
            try {
                const d = await pedir({ action: "revisar", tnr: de, texto });
                if (de !== tnr) return;
                const mal = d.revision.filter((x) => x.nivel === "mal").length;
                partes.revisado.replaceChildren(el("p", { class: "font-bold mt-3", texto: "Ronda " + d.ronda + ": " + d.partidas + " partidas y " + d.libres + " sin rival. " + (mal ? "Hay " + mal + " por corregir." : d.revision.length ? "Nada por corregir; mira esto:" : "No se encontró nada raro.") }),
                    d.conMesas ? "" : el("p", { class: "cam-herramientas-nota", texto: "La lista no trae el número de mesa: las mesas fijas no se revisaron." }), listaRevision(d.revision));
            } catch (e) { if (de === tnr) partes.revisado.textContent = e.message; }
        }
        const listaRevision = (xs) => el("ul", { class: "ep-pasos" }, ...xs.map((x) => el("li", {}, chip(x.nivel === "mal" ? "Corregir" : "Mirar", x.nivel === "mal" ? "no" : "neutro"), " " + (x.mesa ? "Mesa " + x.mesa + ": " : "") + x.texto)));

        // ------------------------------------------------------------ todos los torneos en una tabla
        function elegir(cual) {
            tnr = cual; datos = null; ronda = 0; partes.torneo.value = cual; partes.revisado.textContent = partes.btDecir.textContent = partes.rondaBt.value = "";
            leer(false);
        }
        async function leerTodos() {
            if (torneos.length < 2) { partes.todos.replaceChildren(); return; }
            const este = ++turnoTodos;
            let d;
            try { d = await pedir({ action: "resumen" }); }
            catch (e) { if (este === turnoTodos && !partes.todos.firstChild) partes.todos.replaceChildren(vacio("No se pudo leer el resumen de los torneos.")); return; }
            if (este !== turnoTodos || !d.torneos) return;
            const foco = partes.todos.contains(document.activeElement) && document.activeElement.dataset.tnr;
            const n = (x) => (x ? el("strong", { texto: String(x) }) : "0");
            partes.todos.replaceChildren(seccion("ep-todos-tabla", "Todos los torneos", "Lo que falta en cada uno antes de emparejar. Leído a las " + hora(d.leido),
                tabla("Todos los torneos", ["Torneo", "Ronda", "Estado", "Sin resultado", "No coinciden", "Por decidir", "Por sacar", "Por volver", "Deben árbitros"], d.torneos.map((t) => {
                    const b = el("button", { type: "button", class: "ep-nombre", "data-tnr": t.tnr, onclick: () => elegir(t.tnr) }, t.nombre);
                    if (t.error) return el("tr", {}, el("td", {}, b), el("td", { colspan: "8", texto: t.error }));
                    const falta = t.faltan + t.noCoinciden + t.porDecidir + t.porSacar + t.porVolver;
                    return el("tr", { "data-tnr": t.tnr }, el("td", {}, b), el("td", { "data-t": "Ronda", texto: t.actual || "—" }),
                        el("td", {}, !t.actual ? "Sin empezar" : t.siguiente == null ? (falta ? chip("Última ronda", "neutro") : chip("Terminado", "si")) : chip(t.listo ? "Ya se puede emparejar" : "Falta", t.listo ? "si" : "no"), t.corregir ? el("span", { class: "block" }, chip("Pareo por corregir: " + t.corregir, "no")) : null),
                        el("td", { "data-t": "Sin resultado" }, n(t.faltan), t.faltan && t.faltan <= 5 ? " (mesa " + t.mesas.join(", ") + ")" : ""), el("td", { "data-t": "No coinciden" }, n(t.noCoinciden)), el("td", { "data-t": "Por decidir" }, n(t.porDecidir)), el("td", { "data-t": "Por sacar" }, n(t.porSacar)), el("td", { "data-t": "Por volver" }, n(t.porVolver)), el("td", { "data-t": "Deben árbitros" }, n(t.deArbitros)));
                }))));
            const otra = foco && [...partes.todos.querySelectorAll("button")].find((b) => b.dataset.tnr === foco);
            if (otra) otra.focus();
        }

        // ------------------------------------------------------------ los avisos en este celular (solo con el QR)
        const octetos = (s) => Uint8Array.from(atob((s + "===".slice((s.length + 3) % 4)).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
        const llaveDe = (sus) => btoa(String.fromCharCode(...new Uint8Array(sus.options.applicationServerKey || []))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        async function pintarAvisos(decir) {
            if (!partes.avisos) return;
            const hay = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
            const reg = hay && await navigator.serviceWorker.getRegistration(), sus = reg && await reg.pushManager.getSubscription();
            let en = false; try { en = !!sus && localStorage.getItem("ep-avisos") === o.token; } catch (e) { /* sin almacenamiento */ }
            const estado = el("p", { class: "cam-herramientas-nota", role: "status", texto: decir || (!hay ? "Este navegador no puede recibir avisos. En un iPhone, primero agrega esta página a la pantalla de inicio y ábrela desde ahí."
                : Notification.permission === "denied" ? "Los avisos están bloqueados: permítelos para este sitio en la configuración del navegador."
                : en ? "Este aparato recibe el aviso cuando ya se puede emparejar, aunque la página esté cerrada." : "Te avisamos cuando ya puedas emparejar, si falta una sola mesa o si alguien pide descanso a última hora.") });
            const b = hay && Notification.permission !== "denied" ? boton(en ? "Apagar los avisos" : "Avisarme en este aparato", async () => {
                b.disabled = true;
                try {
                    if (en) { await pedir({ action: "sin-aparato", endpoint: sus.endpoint }); localStorage.removeItem("ep-avisos"); pintarAvisos("Avisos apagados en este aparato."); return; }
                    if (await Notification.requestPermission() !== "granted") throw new Error("Sin permiso no se pueden mandar avisos.");
                    const { llave } = await pedir({ action: "llave" }), r = await navigator.serviceWorker.ready;
                    let s = await r.pushManager.getSubscription();
                    if (s && llaveDe(s) !== llave) { await s.unsubscribe(); s = null; }
                    if (!s) s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octetos(llave) });
                    const j = s.toJSON(), x = await pedir({ action: "aparato", suscripcion: { endpoint: s.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth } });
                    localStorage.setItem("ep-avisos", o.token);
                    pintarAvisos(x.llego ? "Listo: te acaba de llegar un aviso de prueba." : "Quedó encendido, pero el aviso de prueba no salió. Apágalo y enciéndelo otra vez.");
                } catch (e) { pintarAvisos(e.name === "AbortError" ? "Este navegador no logró conectarse con su servicio de avisos. Prueba en Chrome." : e.message); }
            }, { id: "ep-avisarme" }) : null;
            partes.avisos.replaceChildren(...[b, estado].filter(Boolean));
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
            leerTodos();
        }

        const decidir = (jugador, decision, nota) => mandar({ action: "decidir", ronda: datos.siguiente, jugador, decision, nota: nota || "" });
        const hecho = (x, si) => mandar(x.descanso ? { action: "cargado", descanso: x.descanso, hecho: si } : { action: "hecho", ronda: x.ronda, jugador: x.jugador, hecho: si });

        // El nombre de un jugador, que abre lo que lleva en el torneo.
        const nombre = (n) => el("button", { type: "button", class: "ep-nombre", "aria-haspopup": "dialog", onclick: (e) => abrirHistorial(n, e.currentTarget) }, n);
        function abrirHistorial(n, desde) {
            const h = historial(datos, n), f = (datos.fijas || []).find((x) => x.jugador === n);
            const cerrar = boton("Cerrar", () => dlg.close(), { id: "ep-historial-cerrar" });
            const dlg = el("dialog", { id: "ep-historial", class: "ep-dialogo", "aria-labelledby": "ep-historial-t", onclose: () => { dlg.remove(); if (desde.isConnected) desde.focus(); } },
                el("h3", { class: "cam-subtitulo", id: "ep-historial-t", texto: n }), el("p", { class: "mt-2", texto: "Puntos con lo publicado: " + h.puntos + "." + (f ? " Mesa fija: " + f.mesa + "." : "") }),
                tabla("Partidas de " + n, ["Ronda", "Mesa", "Rival", "Color", "Punto"], h.filas), el("div", { class: "mt-3" }, cerrar));
            document.body.append(dlg);
            dlg.showModal();
        }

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
                    el("td", {}, d.jugadores.includes(x.jugador) ? nombre(x.jugador) : el("strong", { texto: x.jugador }), el("span", { class: "block", texto: motivo })),
                    el("td", {}, x.descansa ? "Ya pidió descanso en la ronda " + d.siguiente : dec ? (DECISIONES.find(([k]) => k === dec.decision) || ["", dec.decision])[1] + " (" + dec.por + ", " + hora(dec.decidido_en) + ")" : chip("Por decidir", "no")),
                    el("td", {}, el("div", { class: "ep-botones" }, ...DECISIONES.map(([k, t]) => boton(t, () => decidir(x.jugador, k), { "data-decision": k, "aria-pressed": dec && dec.decision === k ? "true" : "false", "aria-label": t + ": " + x.jugador })))));
            });
            const otro = el("input", { id: "ep-otro", class: "cam-campo", list: "ep-jugadores", autocomplete: "off", required: true, maxlength: "120" });
            const que = el("select", { id: "ep-otro-que", class: "cam-select" }, ...DECISIONES.slice(0, 2).map(([k, t]) => el("option", { value: k, texto: t })));
            const nota = el("input", { id: "ep-otro-nota", class: "cam-campo", maxlength: "300", autocomplete: "off" });
            return seccion("ep-decidir", "Ausentes de la ronda " + d.actual + ": ¿juegan la " + d.siguiente + "?",
                "Quien perdió por incomparecencia, y quien el árbitro marcó «no ha llegado» y sigue sin resultado. Decide si se le empareja.",
                filas.length ? tabla("Ausentes por decidir", ["Jugador", "Qué se decidió", "Decidir"], filas) : vacio("Nadie perdió por incomparecencia en la ronda " + d.actual + "."),
                el("details", { class: "cam-detalle mt-3" }, el("summary", { texto: "Sacar a otro jugador" }),
                    el("form", { class: "ep-form mt-2", id: "ep-otro-form", onsubmit: (e) => {
                        e.preventDefault();
                        const n = otro.value.trim();
                        if (!d.jugadores.includes(n)) { otro.setCustomValidity(DE_LA_LISTA); otro.reportValidity(); return; }
                        const escrita = nota.value;
                        otro.value = nota.value = "";
                        decidir(n, que.value, escrita);
                    } },
                    el("label", { for: "ep-otro" }, "Jugador"), otro, el("datalist", { id: "ep-jugadores" }, ...d.jugadores.map((n) => el("option", { value: n }))),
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

        function regresos(d) {
            if (d.siguiente == null || !d.regresos.length) return null;
            return seccion("ep-regresos", "Vuelven en la ronda " + d.siguiente, "No jugaron la ronda " + d.actual + " y sí juegan esta. Confirma en Swiss-Manager que se les empareja otra vez.",
                tabla("Jugadores que vuelven en la ronda " + d.siguiente, ["Jugador", "En Swiss-Manager"], d.regresos.map((x) => el("tr", { "data-jugador": x.jugador },
                    el("td", {}, el("strong", { texto: x.jugador }), el("span", { class: "block", texto: x.motivo })),
                    el("td", {}, el("label", { class: "ep-hecho" }, el("input", { type: "checkbox", checked: x.hecho, "aria-label": "Ya está incluido otra vez: " + x.jugador, onchange: (e) => mandar({ action: "regreso", ronda: d.siguiente, jugador: x.jugador, hecho: e.target.checked }) }), x.hecho ? "Incluido" : "Por incluir"))))));
        }

        function fijas(d) {
            const quienF = el("input", { id: "ep-fija-jugador", class: "cam-campo", list: "ep-jugadores-fija", autocomplete: "off", required: true, maxlength: "120" });
            const mesaF = el("input", { id: "ep-fija-mesa", class: "cam-campo", type: "number", min: "1", max: "9999", inputmode: "numeric", required: true });
            quienF.addEventListener("input", () => quienF.setCustomValidity(""));
            return seccion("ep-fijas", "Mesas fijas", "Quien no se cambia de mesa. Se avisa si el pareo lo puso en otra; no se escribe el motivo.",
                d.fijas.length ? tabla("Mesas fijas", ["Jugador", "Mesa", ""], d.fijas.map((f) => el("tr", {}, el("td", { texto: f.jugador }), el("td", { texto: f.mesa }), el("td", {}, boton("Quitar", () => mandar({ action: "fija", jugador: f.jugador, mesa: null }), { "aria-label": "Quitar la mesa fija de " + f.jugador }))))) : vacio("Nadie tiene mesa fija."),
                d.jugadores.length ? el("details", { class: "cam-detalle mt-2" }, el("summary", { texto: "Agregar una mesa fija" }), el("form", { class: "ep-form mt-2", id: "ep-fija-form", onsubmit: (e) => {
                    e.preventDefault();
                    const n = quienF.value.trim();
                    if (!d.jugadores.includes(n)) { quienF.setCustomValidity(DE_LA_LISTA); quienF.reportValidity(); return; }
                    const mesa = Number(mesaF.value);
                    quienF.value = mesaF.value = "";
                    mandar({ action: "fija", jugador: n, mesa });
                } }, el("label", { for: "ep-fija-jugador" }, "Jugador"), quienF, el("datalist", { id: "ep-jugadores-fija" }, ...d.jugadores.map((n) => el("option", { value: n }))),
                el("label", { for: "ep-fija-mesa" }, "Mesa, como sale en chess-results"), mesaF, el("button", { type: "submit", class: "cam-btn cam-btn-chico" }, "Guardarla"))) : null);
        }

        function tiempos(d) {
            if (!d.tiempos.length) return null;
            const h = (iso, exacta) => (iso ? (exacta ? "" : "a más tardar ") + hora(iso) : "—");
            return seccion("ep-tiempos", "Tiempo entre rondas", "Desde el último resultado hasta que salió el pareo siguiente. «A más tardar»: nadie lo estaba mirando en ese momento.",
                tabla("Tiempo entre rondas", ["Ronda", "Salió el pareo", "Último resultado", "Hasta el pareo siguiente"], d.tiempos.map((t) => {
                    const s = d.tiempos.find((x) => x.ronda === t.ronda + 1);
                    return [String(t.ronda), h(t.publicada_en, t.publicada_exacta), h(t.completa_en, t.completa_exacta),
                        s && t.completa_en ? (t.completa_exacta && s.publicada_exacta ? "" : "unos ") + minutos(t.completa_en, s.publicada_en) + " min" : t.completa_en && !s && d.siguiente != null ? "Van " + minutos(t.completa_en, d.leido) + " min" : "—"];
                })));
        }

        const elTorneo = () => torneos.find((t) => t.tnr === tnr);
        const bajarActa = (d, r) => bajar(acta(d, r, { evento: leidoEvento, torneo: elTorneo().nombre, por: o.token ? quien : "" }), "acta-ronda-" + r, "Acta de la ronda " + r + " descargada.");
        async function bajar(doc, archivo, listo) {
            try {
                const bytes = await window.ReportePDF.generar(doc);
                const url = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes], { type: "application/pdf" }));
                const a = el("a", { href: url, download: archivo + "-" + elTorneo().nombre.normalize("NFD").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase() + ".pdf" });
                document.body.append(a); a.click(); a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 30000);
                partes.estado.textContent = listo;
            } catch (e) { window.Avisos.alerta(e.message, { titulo: "No se pudo armar el PDF", aceptar: "Entendido" }); }
        }

        // «¿Cuál es?» a la tablet del árbitro de esa mesa, y si ya la leyó.
        function pregunta(d, r, m) {
            if (!["no-coincide", "falta", "sin-publicar"].includes(m.estado)) return null;
            const c = d.consultas.find((x) => x.ronda === r && x.mesa === m.mesa);
            return el("span", { class: "ep-pregunta" }, c ? el("span", { class: "block", texto: "Se le preguntó a " + c.arbitro + " a las " + hora(c.creado) + (c.leido_en ? "; lo leyó a las " + hora(c.leido_en) : "; todavía no lo lee") + "." }) : null,
                boton(c ? "Preguntar otra vez" : "Preguntarle al árbitro", () => mandar({ action: "preguntar", ronda: r, mesa: m.mesa }), { "aria-label": "Preguntarle al árbitro por la mesa " + m.mesa }));
        }

        function revision(d) {
            return seccion("ep-revision", "Revisión del emparejamiento de la ronda " + d.actual, "Compara lo publicado con los descansos, las decisiones y las rondas anteriores. Avisa; no reemplaza la revisión del árbitro.",
                d.revision.length ? listaRevision(d.revision)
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
                    el("td", { texto: m.mesa }), el("td", {}, nombre(m.blancas)), el("td", {}, el("strong", { texto: m.resultado || "—" })), el("td", {}, nombre(m.negras)),
                    el("td", { texto: m.anotado ? m.anotado + " (" + m.arbitro + ")" : "—" }), el("td", {}, ESTADOS[m.estado] ? chip(ESTADOS[m.estado], m.estado === "incomparecencia" ? "neutro" : "no") : "Bien", pregunta(d, r.ronda, m), el("span", { class: "ep-anotar" }, boton("Anotar falta", () => partes.anotarMesa(r.ronda, m.mesa), { "aria-label": "Anotar qué faltó en la mesa " + m.mesa })))))) : vacio("Ninguna mesa con ese filtro."),
                r.libres.length ? el("details", { class: "cam-detalle mt-2" }, el("summary", { texto: "Sin rival en la ronda " + r.ronda + " (" + r.libres.length + ")" }),
                    el("ul", { class: "cam-lista-simple mt-2" }, ...r.libres.map((l) => el("li", { texto: l.nombre + ": " + (l.tipo === "bye" ? "bye" : "sin emparejar") })))) : null,
                window.ReportePDF ? el("div", { class: "ep-botones mt-2" }, boton("Bajar el acta de la ronda " + r.ronda, () => bajarActa(d, r.ronda), { id: "ep-acta" })) : null);
        }

        // Cierra en el formulario del jugador la ronda que sigue, antes de publicarla. La que ya salió se cierra sola
        // en la base (interno.metropolitano_ronda_salio), y por eso aquí no se ofrece.
        function cierre(d) {
            if (!d.conDescansos || d.siguiente == null) return null;
            const n = d.siguiente, abierta = !d.cerradas.includes(n);
            return seccion("ep-cierre", "Pedidos de descanso de la ronda " + n, abierta
                ? "Los jugadores los piden en el formulario hasta 1 hora antes de la ronda. Ciérralos cuando vayas a hacer el pareo; si no, se cierran solos cuando el pareo sale publicado."
                : "En el formulario la ronda " + n + " sale bloqueada: nadie más puede pedir, confirmar ni cancelar un descanso.",
            el("div", { class: "ep-botones mt-2" }, chip(abierta ? "Sin cerrar" : "Cerrados", abierta ? "neutro" : "si"), abierta
                ? boton("Cerrar los descansos de la ronda " + n, async () => {
                    if (await window.Avisos.confirmar("Nadie más puede pedir, confirmar ni cancelar un descanso de la ronda " + n + ". Lo puedes deshacer.", { titulo: "¿Cerrar los descansos de la ronda " + n + "?", aceptar: "Sí, cerrarlos" })) mandar({ action: "salio", ronda: n, salio: true });
                }, { id: "ep-salio" })
                : boton("Volver a abrirlos", () => mandar({ action: "salio", ronda: n, salio: false }), { id: "ep-salio", "aria-label": "Volver a abrir los descansos de la ronda " + n })),
            d.actual ? el("p", { class: "cam-herramientas-nota mt-2", texto: "La ronda " + d.actual + " ya está cerrada: su pareo salió." }) : null);
        }

        function descansos(d) {
            if (!d.conDescansos) return null;
            return seccion("ep-descansos", "Descansos pedidos en el formulario", "Solo los confirmados desde el correo del jugador o anotados en la mesa. Valen 0 puntos.",
                d.descansos.length ? tabla("Descansos pedidos", ["Ronda", "Jugador", "En el torneo", "En Swiss-Manager"], d.descansos.map((x) => [String(x.ronda), x.nombre + " (" + x.codigo + ")",
                    x.enTorneo || (d.jugadores.length ? "No lo encuentro con ese nombre: búscalo a mano" : "Todavía no hay emparejamientos"), x.cargado_en ? "Hecho" : "Por hacer"])) : vacio("Nadie tiene un descanso confirmado."));
        }

        const notas = (d) => (d.notas.length ? seccion("ep-notas", "Cambios que anotó la organización", "De todos los torneos del evento.",
            el("ul", { class: "cam-lista-simple" }, ...d.notas.map((n) => el("li", {}, el("strong", { texto: n.nombre + " (" + n.codigo + "): " }), n.nota)))) : null);

        function pintar(enfocar) {
            const d = datos;
            // Lo que se está escribiendo en «Sacar a otro» no se pierde cuando la página se pone al día sola.
            const escrito = ["ep-otro", "ep-otro-que", "ep-otro-nota", "ep-fija-jugador", "ep-fija-mesa"].map((id) => [id, (document.getElementById(id) || {}).value]);
            const abiertos = [...partes.cuerpo.querySelectorAll("details[open]")].map((x) => x.querySelector("summary").textContent);
            const foco = enfocar || (partes.cuerpo.contains(document.activeElement) && document.activeElement.id);
            const hay = d.actual > 0;
            pintarBitacora(d);
            partes.cuerpo.replaceChildren(...[
                hay ? pasos(d) : seccion("ep-pasos", "Todavía no hay emparejamientos", "Cuando salga la ronda 1 aparecen aquí los resultados y los ausentes."),
                cierre(d), hay && porDecidir(d), noEmparejar(d), regresos(d), hay && revision(d), hay && resultados(d), descansos(d), fijas(d), tiempos(d), notas(d)].filter(Boolean));
            partes.cuerpo.querySelectorAll("details").forEach((x) => { if (abiertos.includes(x.querySelector("summary").textContent)) x.open = true; });
            for (const [id, v] of escrito) { const c = document.getElementById(id); if (c && v && !ocupado) c.value = v; }
            const otro = document.getElementById("ep-otro");
            if (otro) otro.addEventListener("input", () => otro.setCustomValidity(""));
            if (foco && document.getElementById(foco)) document.getElementById(foco).focus();
        }

        async function abrir() {
            const d = await torneosDe();
            leidoEvento = d.evento;
            quien = d.nombre;
            leerTodos();
            await leer(false);
            return d;
        }
        armar();
        setInterval(() => { if (!document.hidden && !ocupado && tnr && datos && (!o.visible || o.visible())) leer(false); }, LEER_MS);
        setInterval(() => { if (!document.hidden && !ocupado && torneos.length && (!o.visible || o.visible())) leerTodos(); }, TODOS_MS);
        pintarAvisos();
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
    window.EncargadoPareo = { leerMesas, bitacoraPDF, iniciar, historial, acta };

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
