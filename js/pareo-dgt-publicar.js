/* «Para las familias y la pantalla de la entrada» (sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 10/12/2026 (octava tanda de la transmisión del
   Metropolitano). Con «Publicar los pareos y resultados», esta computadora
   sube cada PUBLICAR_MS lo que ya es público en chess-results y en Lichess
   (las categorías, cada ronda con su hora, sus mesas con nombre, Elo, puntos
   y resultado oficial, y el enlace a la ronda de Lichess) a
   public.pareo_dgt_publico, que lee cualquiera. Con eso:
   - transmision-dgt.html?e=<slug>: «Sigue a tu jugador», para las familias
     (por el QR de la entrada o el enlace en el chat del club).
   - transmision-dgt.html?e=<slug>&pantalla=entrada: la pantalla de la
     entrada en otra computadora, sin cable desde la de los tableros.
   Nada de la Academia. Desde la novena tanda (13/12/2026) van también las
   jugadas y el reloj de cada mesa que se transmite, CON EL RETRASO de la
   transmisión (PareoDGTDirecto.publicoEnVivo): lo mismo que ya muestra
   Lichess, así que nadie le puede pasar jugadas a un jugador que sigue en su
   partida. Sin retraso elegido, en vivo, igual que Lichess.

   El slug es al azar (12 letras y números) y queda en esta computadora
   (localStorage «pareo-dgt-publico»): el QR impreso sigue sirviendo todo el
   torneo. «Dejar de publicar» borra la fila: la página pública dice que ya no
   está. En el ensayo de la sala no se sube nada.

   Cada vez que cambia lo terminado (una partida acaba en el tablero o llega
   su resultado oficial), se le pide a pareo-publicar (dgt_avisar) que avise a
   las familias que tocaron «Avísame cuando termine» (transmision-dgt-avisame.js).

   Ver «La octava tanda» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const jugador = (j) => j ? { nombre: String(j.nombre || "").slice(0, 120), elo: Number(j.elo) || 0, puntos: j.puntos == null ? null : Number(j.puntos) } : null;

    const JUGADAS_MAX = 400;
    // Lo que se publica. torneos: [{ tnr, nombre }]; rondaDe(tnr, n?) como PareoDGTPagina.ronda; inicioDe(pareo) → ms | null;
    // vivo (opcional): { retrasoMin, mesas: [{ tnr, ronda, mesa, jugadas, resultado, reloj, turno, corre, desde }] }, ya con el retraso.
    function datosPublicos(titulo, torneos, rondaDe, inicioDe, vivo) {
        const categorias = [];
        const deVivo = new Map(((vivo && vivo.mesas) || []).map((v) => [v.tnr + "|" + v.ronda + "|" + v.mesa, v]));
        const conVivo = (tnr, n, m) => {
            const v = deVivo.get(tnr + "|" + n + "|" + m.mesa);
            if (!v || !m.negras) return m;
            const seg = (x) => x == null ? null : Math.max(0, Math.round(Number(x)) || 0);
            return Object.assign(m, v.inicio ? { inicio: String(v.inicio).slice(0, 100) } : {}, { jugadas: (v.jugadas || []).slice(0, JUGADAS_MAX).map((x) => String(x).slice(0, 10)), reloj: v.reloj ? { w: seg(v.reloj.w), b: seg(v.reloj.b) } : null,
                turno: v.turno === "b" ? "b" : "w", corre: !!v.corre, desde: v.corre && Number(v.desde) ? Math.round(Number(v.desde)) : null, final: ["1-0", "0-1", "1/2-1/2"].includes(v.resultado) ? v.resultado : "*" });
        };
        for (const c of torneos || []) {
            const ult = rondaDe(c.tnr);
            if (!ult) continue;
            const rondas = [];
            for (let n = 1; n <= ult.ronda; n++) {
                const r = rondaDe(c.tnr, n);
                if (!r || !r.pareo) continue;
                rondas.push({
                    ronda: n, inicio: inicioDe(r.pareo) || null,
                    lichess: r.lichess && /^https:\/\/lichess\.org\//.test(r.lichess.url || "") ? r.lichess.url : null,
                    mesas: (r.pareo.mesas || []).map((m) => conVivo(c.tnr, n, { mesa: m.mesa, blancas: jugador(m.blancas), negras: jugador(m.negras), sinRival: m.negras ? "" : String(m.sinRival || "").slice(0, 40), resultado: String(m.resultado || "").slice(0, 12) })),
                });
            }
            if (rondas.length) categorias.push({ tnr: c.tnr, nombre: c.nombre, rondas });
        }
        const out = { titulo: String(titulo || "").trim().slice(0, 120) || "Torneo", categorias };
        if (vivo) out.retrasoMin = Math.max(0, Math.round(Number(vivo.retrasoMin) || 0));
        return out;
    }

    // Las partidas que ya terminaron en lo publicado (por el tablero o por el resultado oficial): cuando cambian, se le pide
    // a pareo-publicar que avise a las familias que siguen a esos jugadores («Avísame cuando termine»).
    function terminadas(datos, resultadoCR) {
        const out = [];
        for (const c of (datos && datos.categorias) || []) for (const r of c.rondas || []) for (const m of r.mesas || []) {
            if (m.negras && ((m.final && m.final !== "*") || resultadoCR(m.resultado))) out.push(c.tnr + "|" + r.ronda + "|" + m.mesa);
        }
        return out.join(",");
    }

    function slugNuevo() {
        const abc = "abcdefghijkmnpqrstuvwxyz23456789", b = new Uint8Array(12);
        crypto.getRandomValues(b);
        return [...b].map((x) => abc[x % abc.length]).join("");
    }

    const api = { datosPublicos, terminadas, slugNuevo };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const CLAVE = "pareo-dgt-publico";
    const PUBLICAR_MS = window.PAREO_DGT_PUBLICO_MS || 30000;
    const API = () => window.PareoDGTPagina;
    let estado = leer(), ultimaFirma = "", ultimasTerminadas = null, subiendo = false;

    function leer() { try { const e = JSON.parse(localStorage.getItem(CLAVE) || "{}"); return e && typeof e === "object" ? e : {}; } catch (_) { return {}; } }
    function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (_) { /* nada */ } }
    const enlace = (entrada) => estado.slug ? new URL("transmision-dgt.html?e=" + estado.slug + (entrada ? "&pantalla=entrada" : ""), location.href).href : "";

    function decir(t, malo) { const p = $("publico-estado"); p.textContent = t; p.dataset.error = malo ? "1" : ""; }

    function datosAhora() {
        const P = API();
        const D = window.PareoDGTDirecto;
        return datosPublicos($("publico-titulo").value, P ? P.torneos() : [], (tnr, n) => P.ronda(tnr, n), (p) => PareoDGT.inicioRonda(p.fecha, p.hora), D && D.publicoEnVivo ? D.publicoEnVivo() : null);
    }

    async function publicar(forzar) {
        if (!estado.si || !estado.slug || subiendo || !window.sb) return;
        if (window.PareoDGTSimulador && window.PareoDGTSimulador.activo()) return;   // el ensayo no sale
        const datos = datosAhora();
        const firma = JSON.stringify(datos);
        if (firma === ultimaFirma && !forzar) return;
        subiendo = true;
        try {
            const { error } = await sb.from("pareo_dgt_publico").upsert({ slug: estado.slug, datos }, { onConflict: "slug" });
            if (error) throw new Error(error.message);
            ultimaFirma = firma;
            avisarFamilias(datos);
            decir("Publicado a las " + HoraCR.hora(new Date(), { hour: "numeric", minute: "2-digit" }) + ": " + datos.categorias.length + " categoría" + (datos.categorias.length === 1 ? "" : "s") + ". Se pone al día sola cada " + Math.round(PUBLICAR_MS / 1000) + " s si algo cambió.");
        } catch (e) {
            decir("No se pudo publicar (" + (e && e.message ? e.message : e) + "): se vuelve a intentar sola. Lo de los tableros y Lichess sigue igual.", true);
        } finally { subiendo = false; }
    }

    // Sin esperar ni avisar si falla: la función vuelve a mirar todo lo terminado en la próxima, y no manda dos veces.
    function avisarFamilias(datos) {
        const t = terminadas(datos, window.PareoDGT.resultadoCR);
        if (!t || t === ultimasTerminadas) return;
        ultimasTerminadas = t;
        Promise.resolve().then(() => sb.functions.invoke("pareo-publicar", { body: { accion: "dgt_avisar", slug: estado.slug } })).catch(() => { ultimasTerminadas = null; });
    }

    function pintar() {
        const si = !!estado.si;
        $("publico-si").checked = si;
        $("publico-enlaces").hidden = !si;
        if (!si) return;
        const fam = enlace(false), ent = enlace(true);
        for (const [id, url] of [["publico-familias", fam], ["publico-entrada", ent]]) { $(id).href = url; $(id).textContent = url; }
        const caja = $("publico-qr");
        caja.textContent = "";
        const dibujar = () => { const s = window.QrSvg && QrSvg.dibujar(fam, "Código QR de «Sigue a tu jugador»: " + fam); if (s) caja.append(s); };
        if (window.qrcode) dibujar();
        else {
            const s = document.createElement("script");
            s.src = "js/vendor/qrcode.js";
            s.addEventListener("load", dibujar);
            document.head.append(s);
        }
    }

    async function cambiar() {
        if ($("publico-si").checked) {
            if (!estado.slug) estado.slug = slugNuevo();
            estado.si = true;
            estado.titulo = $("publico-titulo").value;
            guardar();
            pintar();
            decir("Publicando…");
            await publicar(true);
            return;
        }
        const ok = await Avisos.confirmar("Las familias y la pantalla de la entrada dejan de ver los pareos y resultados. El enlace y el QR siguen siendo los mismos si vuelves a publicar.",
            { titulo: "¿Dejar de publicar?", aceptar: "Dejar de publicar" });
        if (!ok) { $("publico-si").checked = true; return; }
        estado.si = false;
        guardar();
        pintar();
        ultimaFirma = "";
        try {
            const { error } = await sb.from("pareo_dgt_publico").delete().eq("slug", estado.slug);
            if (error) throw new Error(error.message);
            decir("Ya no se publica: la página de las familias dice que no hay nada.");
        } catch (e) { decir("No se pudo quitar de internet (" + (e && e.message ? e.message : e) + "). Vuelve a intentarlo.", true); }
    }

    async function copiar() {
        try { await navigator.clipboard.writeText(enlace(false)); decir("Enlace copiado: pégalo en el chat de las familias."); }
        catch (_) { decir("No se pudo copiar solo: copia el enlace de arriba.", true); }
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("directo-publico")) return;
        $("publico-titulo").value = estado.titulo || "";
        $("publico-titulo").addEventListener("change", () => { estado.titulo = $("publico-titulo").value; guardar(); publicar(); });
        $("publico-si").addEventListener("change", cambiar);
        $("publico-copiar").addEventListener("click", copiar);
        pintar();
        setInterval(() => publicar(false), PUBLICAR_MS);
        setTimeout(() => publicar(true), 1500);
    });

    raiz.PareoDGTPublicar = Object.assign({}, api, { enlace });
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
