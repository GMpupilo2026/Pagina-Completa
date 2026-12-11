/* «Ensayar la sala sin tableros» (sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 10/12/2026, en la séptima tanda de la transmisión del
   Metropolitano: probar la sala, OBS, los avisos, las mesas para mirar y la
   pantalla de la entrada sin armar 60 tableros. Un puerto de mentira con
   tableros DGT simulados (los mismos de las pruebas: js/pareo/dgt-tablero.js,
   que contestan como uno de verdad por el bus), puestos en las mesas de la
   ronda de una categoría, juegan solos partidas que ya existen: las que
   quedaron guardadas de esa categoría o, si no hay, partidas de maestros
   (js/estilo-modelos.js). Ninguna posición se inventa.

   Lo que no puede pasar: que el ensayo se mezcle con el torneo.
   - Antes de empezar se guarda lo de ahora (lo mismo que la copia para otra
     computadora) y al terminar vuelve tal cual, con la página recargada. Si
     la página se cierra o se recarga a media prueba, al abrirla vuelve sola.
     Vuelve AL CARGAR, antes que nada: este archivo va antes que
     js/pareo-dgt.js en la página, porque la página que se va todavía guarda
     lo suyo mientras se cierra (devolver la copia antes de recargar no
     servía: en el CI, lo del ensayo la pisaba).
   - Mientras dura no sale nada: ni a Lichess, ni a la Mesa del árbitro, ni al
     reloj del principal, ni al respaldo en la nube, ni a los árbitros
     (PareoDGTSimulador.activo() lo preguntan esos módulos).
   - Solo con los puertos de verdad desconectados.

   Ver «La séptima tanda» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";

    const $ = (id) => document.getElementById(id);
    const CLAVE = "pareo-dgt-ensayo-sala";            // lo de antes del ensayo, mientras dura
    const VUELTO = "pareo-dgt-ensayo-sala-vuelto";     // en sessionStorage: «volvió todo», para decirlo después de recargar
    const MAX_MESAS = 30;
    const API = () => window.PareoDGTPagina;
    const D = () => window.PareoDGTDirecto;
    let activo = false, timer = null, tabs = [];

    // Lo de antes del ensayo, tal cual: corre al cargar el archivo, antes de
    // que la página lea lo suyo.
    (function volverAlCargar() {
        let copia = null;
        try { copia = JSON.parse(localStorage.getItem(CLAVE) || "null"); } catch (_) { copia = null; }
        if (!copia) { localStorage.removeItem(CLAVE); return; }
        for (const k of copia.todas || Object.keys(copia.claves || {})) {
            if (typeof (copia.claves || {})[k] === "string") localStorage.setItem(k, copia.claves[k]);
            else localStorage.removeItem(k);
        }
        localStorage.removeItem(CLAVE);
        try { sessionStorage.setItem(VUELTO, "1"); } catch (_) { /* nada */ }
    })();

    // ------------------------------------------------------------ el puerto de mentira

    // Un puerto serie con los tableros en cadena, como el de las pruebas: lo
    // que se escribe le llega a cada tablero y lo que contestan se lee. Un
    // «¿quién está?» general lo contesta uno solo, como en un bus de verdad
    // (chocan); el lector los encuentra igual, uno por uno.
    function puertoCon(tableros) {
        let ctl;
        const puerto = {
            simulado: true,
            readable: new ReadableStream({ start(c) { ctl = c; } }),
            writable: new WritableStream({ write(chunk) {
                let resp = [];
                for (const t of tableros) resp.push(...t.recibir(Array.from(chunk)));
                if (chunk[0] === 0x87 && chunk[1] === 0 && chunk[2] === 0 && resp.length > 1) resp = [resp[0]];
                for (const m of resp) setTimeout(() => { try { ctl.enqueue(Uint8Array.from(m)); } catch (_) { /* cerrado */ } }, 2);
            } }),
            open: () => Promise.resolve(), close: () => Promise.resolve(), setSignals: () => Promise.resolve(),
            getInfo: () => ({}), forget: () => Promise.resolve(),
        };
        return puerto;
    }

    // ------------------------------------------------------------ las partidas

    function partidas(tnr, desde) {
        const propias = desde === "guardadas" && D() ? D().partidasDe(tnr).filter((x) => x.jugadas.length >= 10) : [];
        if (propias.length) return { cuales: "las partidas guardadas de esta categoría", lista: propias };
        const modelos = Object.values(window.EstiloModelos || {}).filter((m) => Array.isArray(m.jugadas) && m.jugadas.length > 10).map((m) => ({ jugadas: m.jugadas }));
        return { cuales: desde === "guardadas" ? "partidas de maestros (esta categoría todavía no tiene partidas guardadas)" : "partidas de maestros", lista: modelos };
    }

    // ------------------------------------------------------------ empezar y terminar

    function estado(texto, malo) {
        const p = $("sim-estado");
        p.textContent = texto;
        p.dataset.error = malo ? "1" : "";
    }

    function opciones() {
        const sel = $("sim-cat");
        const lista = API() ? API().torneos() : [];
        const firma = lista.map((c) => c.tnr + ":" + c.nombre).join("|");
        if (sel.dataset.firma === firma) return;
        sel.dataset.firma = firma;
        const antes = sel.value;
        sel.textContent = "";
        for (const c of lista) { const o = document.createElement("option"); o.value = c.tnr; o.textContent = c.nombre; sel.append(o); }
        if (lista.some((c) => c.tnr === antes)) sel.value = antes;
    }

    async function empezar() {
        if (activo) return;
        const tnr = $("sim-cat").value;
        const r = tnr && API() ? API().ronda(tnr) : null;
        if (!r || !r.pareo) { estado("Esa categoría todavía no tiene ronda: lee su pareo en el paso 1.", true); return; }
        if (D().puertos()) { estado("Desconecta primero los puertos de los tableros de verdad: el ensayo los reemplaza mientras dura.", true); return; }
        const mesas = PareoDGT.partidas(r.pareo, { mesas: r.mesas }).map((m) => m.mesa);
        const n = Math.max(1, Math.min(MAX_MESAS, mesas.length, Number($("sim-mesas").value) || mesas.length));
        const ritmo = Number($("sim-ritmo").value) || 3000;
        const fuente = partidas(tnr, $("sim-partidas").value);
        if (!fuente.lista.length) { estado("No hay partidas para jugar.", true); return; }
        const ok = await Avisos.confirmar("Se guarda lo que esta computadora tiene ahora de la transmisión y, al terminar, vuelve tal cual. Mientras dura el ensayo no sale nada: ni a Lichess, ni a la Mesa del árbitro, ni al reloj del principal, ni al respaldo en la nube.",
            { titulo: "¿Empezar el ensayo con " + n + " tablero" + (n === 1 ? "" : "s") + " simulado" + (n === 1 ? "" : "s") + "?", aceptar: "Empezar el ensayo" });
        if (!ok) return;
        const claves = {};
        for (const k of window.PareoDGTOtra.CLAVES) { const v = localStorage.getItem(k); if (v != null) claves[k] = v; }
        localStorage.setItem(CLAVE, JSON.stringify({ hecha: Date.now(), claves, todas: window.PareoDGTOtra.CLAVES.slice() }));
        activo = true;
        document.documentElement.dataset.ensayoSala = "1";
        pintar();
        // Los números de los tableros: de arriba para abajo, sin chocar con los que ya conoce la página.
        const conocidos = new Set(D().conocidos());
        const dirs = [];
        for (let d = 16383; dirs.length < n && d > 0; d--) if (!conocidos.has(d)) dirs.push(d);
        tabs = dirs.map((d, i) => {
            const t = DgtTablero.crear({ serie: String(d), reloj: { izquierda: i === 0 ? 75 : 300, derecha: i === 0 ? 75 : 300, turno: null } });
            const g = fuente.lista[i % fuente.lista.length];
            t.sim = { jugadas: g.jugadas.slice(), k: 0, chess: new Chess(), mesa: mesas[i] };
            return t;
        });
        estado("Conectando " + n + " tablero" + (n === 1 ? "" : "s") + " simulado" + (n === 1 ? "" : "s") + "…");
        await D().abrirPuerto(puertoCon(tabs));
        // Cuando la página ya los encontró, cada uno a su mesa.
        const hasta = Date.now() + 60000;
        while (D().dirs().filter((d) => dirs.includes(d)).length < n && Date.now() < hasta) await new Promise((ok) => setTimeout(ok, 300));
        D().asignarVarios(tabs.map((t) => [Number(t.serie), tnr, t.sim.mesa]));
        estado("Ensayo en marcha: " + n + " tablero" + (n === 1 ? "" : "s") + " en " + r.nombre + ", ronda " + r.ronda + ", con " + fuente.cuales +
            ", una jugada cada " + Math.round(ritmo / 1000) + " s en cada mesa. La mesa " + mesas[0] + " empieza con poco tiempo, para ver el apuro. Proyecta la sala o la pantalla de la entrada y míralas.");
        timer = setInterval(jugarUna, Math.max(300, Math.round(ritmo / Math.max(1, tabs.length))));
    }

    // Una jugada en el tablero que le toca (de a uno, en ronda), con su reloj.
    let turno = 0;
    function jugarUna() {
        const vivos = tabs.filter((t) => t.sim.k < t.sim.jugadas.length);
        if (!vivos.length) { clearInterval(timer); timer = null; estado($("sim-estado").textContent.replace(/^Ensayo en marcha/, "Ensayo: las partidas terminaron") ); return; }
        const t = vivos[turno++ % vivos.length];
        const mv = t.sim.chess.move(t.sim.jugadas[t.sim.k]);
        if (!mv) { t.sim.k = t.sim.jugadas.length; return; }
        t.sim.k += 1;
        const lado = mv.color === "w" ? "izquierda" : "derecha";
        t.reloj[lado] = Math.max(1, t.reloj[lado] - (2 + Math.floor(Math.random() * 7)));
        t.jugar(mv, t.sim.chess.fen());
        t.apretar(lado);
    }

    async function terminar() {
        const ok = await Avisos.confirmar("Todo vuelve a como estaba antes del ensayo y la página se recarga.", { titulo: "¿Terminar el ensayo?", aceptar: "Terminar el ensayo" });
        if (!ok) return;
        volver();
    }

    // A recargar: lo de antes vuelve al cargar (volverAlCargar).
    function volver() {
        if (timer) clearInterval(timer);
        location.reload();
    }

    function pintar() {
        $("sim-empezar").hidden = activo;
        $("sim-terminar").hidden = !activo;
        for (const id of ["sim-cat", "sim-mesas", "sim-ritmo", "sim-partidas"]) $(id).disabled = activo;
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("directo-ensayo-sala")) return;
        let vuelto = null;
        try { vuelto = sessionStorage.getItem(VUELTO); sessionStorage.removeItem(VUELTO); } catch (_) { /* nada */ }
        if (vuelto) { $("directo-ensayo-sala").open = true; estado("Ensayo terminado: todo volvió a como estaba antes."); }
        $("sim-empezar").addEventListener("click", empezar);
        $("sim-terminar").addEventListener("click", terminar);
        $("directo-ensayo-sala").addEventListener("toggle", opciones);
        opciones();
        setInterval(opciones, 5000);
        pintar();
    });

    window.PareoDGTSimulador = { activo: () => activo, tableros: () => tabs };
})();

/*! rev bfb5bbb0d2d82f9f */
