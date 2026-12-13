/* El guion del ensayo con los tableros reales, en pareo-dgt.html (sección 5).

   Casi todo «Transmitir sin LiveChess» se probó con tableros simulados (la
   sección 6 y los verificadores): lo que falta es verlo con los tableros, los
   cables y la red de la sala. Esta lista dice qué probar, en orden, y anota
   para cada paso si salió bien o falló, a qué hora y qué pasó. Así el ensayo
   no depende de acordarse de todo, y al final queda un informe para bajar.

   Se guarda en esta computadora (localStorage), también si se recarga la
   página. Ver «El guion del ensayo» en docs/decisiones/juegos-y-torneos.md.

   Desde la décima tanda (13/12/2026) suma lo nuevo (el cambio de ronda, la
   batería, los avisos al árbitro de cada sector, las familias con «Avísame
   cuando termine», la bitácora de cortes y el acta) y marca solo «Salió
   bien» en los pasos que la página puede comprobar (AUTO): los tableros en
   sus puertos, las mesas asignadas, las jugadas, el corte de internet y el
   de una cadena (con su duración), el cargador y el cambio de ronda. Lo
   marcado solo dice «Comprobado solo» y cómo; los demás pasos los marca
   quien prueba. Nunca marca «Falló»: eso lo decide una persona. */
(function () {
    "use strict";

    const $ = (id) => document.getElementById(id);
    const CLAVE = "pareo-dgt-ensayo";
    const API = () => window.PareoDGTPagina;

    // Cada paso: qué se prueba y cómo se ve que salió bien.
    const PASOS = [
        { id: "cadenas", titulo: "Cada cadena en su puerto", como: "Conecta un puerto por cadena (una por torneo). Aparecen todos los tableros de cada una, con su número." },
        { id: "asignar", titulo: "Categoría y mesa recorriendo la sala", como: "«Empezar a recorrer» y pon un rey en e4 en cada tablero, en orden de mesa. Cada uno queda con su categoría y su mesa." },
        { id: "listo", titulo: "«¿Está todo listo?»", como: "Con las piezas armadas y los relojes al ritmo del torneo: dice «Todo listo» o qué mesa revisar." },
        { id: "jugadas", titulo: "Las jugadas llegan solas", como: "Juega unas jugadas en una mesa de cada cadena: se ven en la mesa del árbitro en pocos segundos, en la Mesa de árbitros y en Lichess." },
        { id: "reloj", titulo: "El reloj", como: "Echa a andar el reloj: el tiempo corre en el panel de la mesa. Al detenerlo después de la última jugada, pregunta si la partida terminó ahí." },
        { id: "retraso", titulo: "El retraso del público", como: "Pon 2 minutos de retraso en el paso 3. En Lichess, cada jugada aparece 2 minutos después; en la mesa del árbitro y en la Mesa de árbitros, al instante." },
        { id: "bateria", titulo: "El cargador de la computadora", como: "Desenchufa el cargador de esta computadora: sale el aviso «sin cargador» (y con 20 % o menos, uno rojo que llega al reloj del principal). Vuelve a enchufarlo." },
        { id: "sin-red", titulo: "Sin internet un par de minutos", como: "Desconecta el wifi o el cable de red y sigue jugando: sale el aviso rojo y se puede bajar el PGN. Al volver, Lichess recibe todo lo que faltó." },
        { id: "corte", titulo: "Un cable de la cadena suelto", como: "Desconecta un cable en medio de una cadena: el aviso dice entre qué tableros se cortó. Al volver a conectarlo, los tableros vuelven solos." },
        { id: "reloj-principal", titulo: "Los avisos al reloj del principal", como: "Con el celular y el reloj del principal a mano: «Probar el reloj» (en «Al reloj del principal») tiene que vibrar en el reloj. Después desconecta un tablero: a los pocos segundos el reloj dice qué mesa." },
        { id: "sectores", titulo: "Los avisos a la tablet del árbitro", como: "Con un árbitro con su enlace de la Mesa del árbitro y «Mandar los avisos al árbitro de cada mesa» encendido: desconecta un tablero de su sector; a los 15 s le suena en la tablet, hasta que toca «Entendido»." },
        { id: "pieza", titulo: "Una pieza caída", como: "Tumba o corre una pieza: a los pocos segundos el panel de la mesa muestra lo que tiene encima, cómo debería estar y las casillas que no cuadran. Al acomodarla, la partida sigue." },
        { id: "repuesto", titulo: "Pasar a un tablero de repuesto", como: "En el panel de una mesa con partida, «Pasar la partida a otro tablero» y elige el repuesto: sigue ahí con las mismas jugadas." },
        { id: "memoria", titulo: "La memoria del tablero", como: "Con un tablero desconectado de la página, juega dos partidas cortas. Después, en su panel, «Leer su memoria»: aparecen las dos." },
        { id: "recargar", titulo: "Recargar la página", como: "Toca F5: los puertos se conectan solos y los tableros vuelven en unos segundos (la bitácora dice en cuántos), con sus partidas." },
        { id: "ronda", titulo: "El cambio de ronda, sin tocar nada", como: "Con un torneo de prueba en chess-results, empareja la ronda siguiente: en pocos segundos se crea en Lichess, cada tablero pasa solo a su partida nueva y «Cambio de ronda» dice cuáles faltan (sin armar, terminando la anterior) hasta «los N tableros listos»." },
        { id: "sala", titulo: "La sala en un televisor", como: "«Proyectar la sala» con un torneo y «Con el retraso de Lichess»: en pantalla completa se leen los nombres desde lejos y va con el mismo retraso." },
        { id: "familias", titulo: "Las familias en el celular", como: "Con «Publicar los pareos y resultados» encendido, abre el QR en un celular: busca un jugador, toca «Avísame cuando termine» y termina su partida en el tablero. Al celular llega el aviso con el resultado (con el retraso elegido)." },
        { id: "cortes", titulo: "La bitácora de cortes", como: "Abre «Bitácora de cortes»: están el corte de internet y el de la cadena de este ensayo, con su hora y lo que duraron, y las mesas que quedaron sin leer." },
        { id: "salud", titulo: "La salud de los tableros", como: "Al final, abre «Salud de los tableros»: anota los que fallaron o tardan, para cambiarles el cable antes del torneo." },
        { id: "pgn", titulo: "El PGN contra las planillas", como: "Baja el PGN de la ronda y compáralo con las planillas de dos o tres mesas: las mismas jugadas y el mismo resultado." },
        { id: "acta", titulo: "El acta de incidentes", como: "Baja el acta en PDF del día: están los avisos del ensayo, hora por hora, con la marca de agua y el espacio para la firma del principal." },
    ];

    // Lo que la página comprueba sola: cada función devuelve cómo se comprobó, o null.
    const D = () => window.PareoDGTDirecto;
    const CARGADA = Date.now();
    let rondaLista = null;
    const desdeEnsayo = () => estado.desde || CARGADA;
    const cortesDe = (tipo) => (window.PareoDGTCortes ? PareoDGTCortes.entradas() : []).filter((x) => x.tipo === tipo && x.hasta && x.desde >= desdeEnsayo());
    const AUTO = {
        cadenas() { const n = D() ? D().dirs().length : 0; return D() && D().puertos() && n ? "se vieron " + n + " tablero" + (n === 1 ? "" : "s") + " en " + D().puertos() + " puerto" + (D().puertos() === 1 ? "" : "s") + "." : null; },
        asignar() { const m = D() ? D().mapa() : []; return m.length && m.every((x) => x.mesa != null) ? "los " + m.length + " tableros tienen categoría y mesa." : null; },
        jugadas() { const x = D() ? D().filas().find((f) => f.partida && f.partida.jugadas && f.partida.jugadas.length) : null; return x ? "llegaron jugadas del tablero " + x.tablero + " (" + x.categoria + ", mesa " + x.mesa + ")." : null; },
        "sin-red"() { const x = cortesDe("internet").pop(); return x ? "sin internet de " + hora(x.desde) + " a " + hora(x.hasta) + "." : null; },
        corte() { const x = cortesDe("cadena").pop(); return x ? "cadena cortada de " + hora(x.desde) + " a " + hora(x.hasta) + (x.mesas && x.mesas.length ? ", mesas " + x.mesas.map((m) => m.mesa).join(", ") : "") + "." : null; },
        bateria() {
            const h = window.PareoDGTBateria ? PareoDGTBateria.historial().filter((x) => x.hora >= desdeEnsayo()) : [];
            const sin = h.find((x) => !x.cargando), con = sin && h.find((x) => x.cargando && x.hora > sin.hora);
            return con ? "sin cargador de " + hora(sin.hora) + " a " + hora(con.hora) + "." : null;
        },
        ronda() { return rondaLista ? rondaLista.categoria + ", ronda " + rondaLista.ronda + ": " + (rondaLista.tableros === 1 ? "el tablero listo" : "los " + rondaLista.tableros + " tableros listos") + "." : null; },
    };
    function comprobar() {
        if (window.PareoDGTSimulador && window.PareoDGTSimulador.activo()) return;
        let cambio = false;
        for (const p of PASOS) {
            const e = estado.pasos[p.id] || {};
            if (e.resultado || !AUTO[p.id]) continue;
            let como = null;
            try { como = AUTO[p.id](); } catch (_) { como = null; }
            if (!como) continue;
            Object.assign(e, { resultado: "bien", cuando: Date.now(), auto: true, nota: "Comprobado solo: " + como + (e.nota ? " " + e.nota : "") });
            estado.pasos[p.id] = e;
            if (!estado.desde) estado.desde = Date.now();
            cambio = true;
            if (API()) API().anotar("Ensayo, «" + p.titulo + "»: salió bien (comprobado solo: " + como + ")");
        }
        if (cambio) { guardar(); pintar(); }
    }
    document.addEventListener("pareo-dgt:ronda-lista", (ev) => { rondaLista = ev.detail || null; });

    function leer() {
        try {
            const e = JSON.parse(localStorage.getItem(CLAVE) || "{}");
            return { desde: Number(e.desde) || null, pasos: e.pasos && typeof e.pasos === "object" ? e.pasos : {} };
        } catch (_) { return { desde: null, pasos: {} }; }
    }
    let estado = leer();
    function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (_) { /* sigue en memoria */ } }

    const hora = (ms) => (window.HoraCR ? HoraCR.hora(new Date(ms), { hour: "2-digit", minute: "2-digit", hour12: false }) : new Date(ms).toLocaleTimeString("es-CR", { timeZone: "America/Costa_Rica", hour: "2-digit", minute: "2-digit", hour12: false }));
    const QUE = { bien: "salió bien", fallo: "falló" };
    const CLASE_BOTON = "border text-sm font-semibold px-3 py-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 ";
    const CLASE = {
        bien: { si: "bg-green-700 border-green-700 text-white", no: "bg-white dark:bg-brand-900 border-brand-300 dark:border-brand-600 text-brand-900 dark:text-white" },
        fallo: { si: "bg-red-700 border-red-700 text-white", no: "bg-white dark:bg-brand-900 border-brand-300 dark:border-brand-600 text-brand-900 dark:text-white" },
    };

    function pintar() {
        const ol = $("ensayo-pasos");
        if (!ol) return;
        if (!ol.children.length) {
            for (const [i, paso] of PASOS.entries()) {
                const li = document.createElement("li");
                li.dataset.paso = paso.id;
                li.className = "rounded-lg border border-brand-200 dark:border-brand-700 p-3";
                const h = document.createElement("p");
                h.className = "font-semibold text-brand-800 dark:text-white";
                h.id = "ensayo-t-" + paso.id;
                h.textContent = (i + 1) + ". " + paso.titulo;
                const como = document.createElement("p");
                como.className = "mt-1 text-brand-700 dark:text-brand-200";
                como.textContent = paso.como;
                const fila = document.createElement("div");
                fila.className = "mt-2 flex flex-wrap items-center gap-2";
                for (const r of ["bien", "fallo"]) {
                    const b = document.createElement("button");
                    b.type = "button";
                    b.dataset.resultado = r;
                    b.setAttribute("aria-pressed", "false");
                    b.setAttribute("aria-describedby", h.id);
                    b.textContent = r === "bien" ? "Salió bien" : "Falló";
                    fila.append(b);
                }
                const lab = document.createElement("label");
                lab.className = "sr-only";
                lab.htmlFor = "ensayo-nota-" + paso.id;
                lab.textContent = "Qué pasó en «" + paso.titulo + "»";
                const nota = document.createElement("input");
                nota.type = "text";
                nota.id = "ensayo-nota-" + paso.id;
                nota.maxLength = 200;
                nota.autocomplete = "off";
                nota.placeholder = "Qué pasó (opcional)";
                nota.className = "flex-1 min-w-[12rem] bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                fila.append(lab, nota);
                const st = document.createElement("p");
                st.className = "mt-1 text-xs text-brand-600 dark:text-brand-300";
                st.dataset.estado = "";
                li.append(h, como, fila, st);
                ol.append(li);
            }
        }
        let bien = 0, mal = 0;
        for (const li of ol.children) {
            const e = estado.pasos[li.dataset.paso] || {};
            if (e.resultado === "bien") bien += 1;
            if (e.resultado === "fallo") mal += 1;
            for (const b of li.querySelectorAll("button[data-resultado]")) {
                const si = e.resultado === b.dataset.resultado;
                b.setAttribute("aria-pressed", si ? "true" : "false");
                b.className = CLASE_BOTON + CLASE[b.dataset.resultado][si ? "si" : "no"];
            }
            const nota = li.querySelector("input");
            if (document.activeElement !== nota) nota.value = e.nota || "";
            li.querySelector("[data-estado]").textContent = e.resultado ? "Probado a las " + hora(e.cuando) + ": " + QUE[e.resultado] + "." : "Sin probar.";
        }
        const total = PASOS.length;
        $("ensayo-resumen").textContent = !bien && !mal ? "Ningún paso probado todavía." :
            (bien + mal) + " de " + total + " probados: " + bien + (bien === 1 ? " salió bien" : " salieron bien") + (mal ? " y " + mal + (mal === 1 ? " falló" : " fallaron") : "") +
            (bien + mal < total ? "; faltan " + (total - bien - mal) : "") + "." + (estado.desde ? " Ensayo empezado a las " + hora(estado.desde) + "." : "");
    }

    function marcar(ev) {
        const b = ev.target.closest("button[data-resultado]");
        if (!b) return;
        const id = b.closest("li").dataset.paso;
        const paso = PASOS.find((x) => x.id === id);
        const e = estado.pasos[id] || {};
        // Otra vez el mismo botón: se quita (se marcó por error).
        if (e.resultado === b.dataset.resultado) { delete e.resultado; delete e.cuando; }
        else { e.resultado = b.dataset.resultado; e.cuando = Date.now(); }
        estado.pasos[id] = e;
        if (!estado.desde) estado.desde = Date.now();
        guardar();
        pintar();
        if (e.resultado && API()) API().anotar("Ensayo, «" + paso.titulo + "»: " + QUE[e.resultado] + (e.nota ? " (" + e.nota + ")" : "") + ".", e.resultado === "fallo" ? { error: true } : {});
    }

    function anotarNota(ev) {
        const input = ev.target.closest("input");
        if (!input) return;
        const id = input.closest("li").dataset.paso;
        const e = estado.pasos[id] || {};
        e.nota = input.value.trim();
        estado.pasos[id] = e;
        guardar();
    }

    function informe() {
        const fecha = window.HoraCR ? HoraCR.hoy() : new Date().toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
        const lineas = ["Ensayo de la transmisión con los tableros DGT (Pareo para DGT), " + fecha + ".", $("ensayo-resumen").textContent, ""];
        PASOS.forEach((p, i) => {
            const e = estado.pasos[p.id] || {};
            lineas.push((i + 1) + ". " + p.titulo + ": " + (e.resultado ? QUE[e.resultado].toUpperCase() + " a las " + hora(e.cuando) : "sin probar") + (e.nota ? ". " + e.nota : "") + ".");
        });
        return lineas.join("\n") + "\n";
    }
    function bajarInforme() {
        if (!API()) return;
        const fecha = window.HoraCR ? HoraCR.hoy() : new Date().toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
        API().bajar("ensayo-transmision-" + fecha + ".txt", informe());
    }

    async function otroEnsayo() {
        const hay = Object.values(estado.pasos).some((e) => e.resultado || e.nota);
        if (hay && window.Avisos && !(await Avisos.confirmar("Se borran los resultados y las notas de este ensayo. Si los quieres guardar, baja antes el informe.", { titulo: "¿Empezar otro ensayo?", aceptar: "Borrar y empezar otro", peligro: true }))) return;
        estado = { desde: null, pasos: {} };
        guardar();
        pintar();
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("ensayo-pasos")) return;
        pintar();
        $("ensayo-pasos").addEventListener("click", marcar);
        $("ensayo-pasos").addEventListener("change", anotarNota);
        $("ensayo-bajar").addEventListener("click", bajarInforme);
        $("ensayo-otro").addEventListener("click", otroEnsayo);
        setInterval(comprobar, window.PAREO_DGT_ENSAYO_MS || 2000);
    });

    window.PareoDGTEnsayo = { pasos: () => PASOS.map((p) => p.id), auto: () => Object.keys(AUTO), informe, comprobar };
})();

/*! rev bfb5bbb0d2d82f9f */
