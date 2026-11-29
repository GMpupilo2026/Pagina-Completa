#!/usr/bin/env node
/* Verifica los rangos que se ganan con un examen.

   Sin navegador:
   - Los umbrales y los rangos de js/rangos.js son los de interno.umbral_rango()
     (dos copias que tienen que coincidir).
   - El banco (herramientas/rangos/banco.sql) es exactamente lo que genera
     herramientas/rangos-examen-banco.js; cada pregunta de táctica rearmada
     desde lo compacto es la misma que arma ExamenBanco; sus jugadas son
     legales; las posiciones de los finales son legales, juegan blancas y
     llevan las piezas de su final; las de rey y peón se ganan (tabla kpk).
   - _compartido/defensa-mate.js está al día con sus fuentes.
   - La defensa de la dama y de la torre: partidas completas con las blancas
     jugando perfecto (la tabla exacta) y el rey eligiendo como examen-mate
     (la jugada que deja el mate más lejos): el mate llega en exactamente las
     jugadas que dice la tabla. Si el rey defendiera peor, el mate llegaría
     antes. Los dos alfiles: con blancas perfectas (su tabla) contra el rey de
     «Con lo justo» el mate llega, y no después de lo que dice la tabla. Rey y
     peón: jugando solo jugadas que siguen ganando, se corona.
   - La base: 90 % y los finales obligatorios, con 3 intentos cada uno, un examen pendiente por alumno,
     «corona» cuenta como acertar, el reloj de cada final, los exámenes de
     verificación (primero los rangos que ya tiene; aprobado no cambia el
     rango, reprobado lo deja en el de abajo), el reintento con 500 puntos
     más y los diplomas juntados en mi_rango(),
     responder_examen() no acepta mates, mate_estado()/mate_registrar() solo
     para la clave de servicio, la resta de 500 solo en el avance.
   - examen.js juega el mate contra examen-mate y no lo manda a
     responder_examen; la función está en el armado y en la lista de
     desplegadas con verify_jwt; el certificado dice «aprobó el examen del».

     node herramientas/verificar-rangos-examen.js */

const fs = require("fs");
const path = require("path");
const RAIZ = path.join(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8").replace(/\r\n/g, "\n");
const { Chess } = require(path.join(RAIZ, "node_modules/chess.js"));
const fallos = [];
const ok = (cond, msg) => { if (!cond) fallos.push(msg); };

const migr = (nombre) => {
    const f = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).filter((x) => x.endsWith("_" + nombre + ".sql"));
    return f.length === 1 ? leer("supabase/migraciones/" + f[0]) : (ok(false, `falta la migración *_${nombre}.sql`), "");
};
const base = migr("rangos_con_examen");
const mates = migr("rangos_examen_mates");
const alfil = migr("rangos_examen_alfil_y_verificacion");
const torre = migr("rangos_examen_torre");
const dama = migr("rangos_examen_dama_rey");
const dragon = migr("rangos_examen_dragon");
const tres = migr("rangos_examen_tres_intentos");

// 1) Umbrales: JS == SQL.
const R = require(path.join(RAIZ, "js/rangos.js"));
// La ÚLTIMA migración que define interno.umbral_rango() es la que vale (Torre subió de 7000 a 10 000 el 24/11).
const conUmbral = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).filter((x) => x.endsWith(".sql")).sort()
    .map((x) => leer("supabase/migraciones/" + x)).filter((x) => /function interno\.umbral_rango/.test(x));
const m = (conUmbral[conUmbral.length - 1] || "").match(/function interno\.umbral_rango[\s\S]*?select case p_rango ([\s\S]*?) end;/);
const sql = {};
if (m) for (const x of m[1].matchAll(/when '([a-z_]+)' then (\d+)/g)) sql[x[1]] = Number(x[2]);
ok(R.RANGOS.length === 6 && R.RANGOS.every((r) => sql[r.id] === r.desde),
    `los umbrales de js/rangos.js tienen que ser los de interno.umbral_rango(): JS ${JSON.stringify(R.RANGOS.map((r) => [r.id, r.desde]))} SQL ${JSON.stringify(sql)}`);
ok(R.RANGOS.some((r) => r.id === "dama_rey") && R.RANGOS[R.RANGOS.length - 1].id === "dragon", "Dama y Rey son un solo rango y el más alto es Dragón");

// 2) El banco.
const B = require("./rangos-examen-banco.js");
const filas = B.principal();
const finalesDe = (r) => [...new Set(B.mates().filter((x) => x.rango === r).map((x) => x.compacta.fin))].sort().join(",");
ok(finalesDe("caballo") === "q,rr", "el banco de Caballo tiene que traer los mates de dama y de dos torres: " + finalesDe("caballo"));
ok(finalesDe("alfil") === "bb,kp,r", "el banco de Alfil tiene que traer torre, dos alfiles y rey y peón: " + finalesDe("alfil"));
ok(finalesDe("torre") === "bn", "el banco de Torre tiene que traer el mate de alfil y caballo: " + finalesDe("torre"));
ok(finalesDe("dama_rey") === "krp", "el banco de Dama o Rey tiene que traer la posición de Lucena: " + finalesDe("dama_rey"));
ok(finalesDe("dragon") === "phil,qp", "el banco de Dragón tiene que traer dama contra peón y la defensa de Philidor: " + finalesDe("dragon"));
ok(B.unicas().length >= 10 && B.unicas().every((x) => x.rango === "torre"), "el banco de Torre tiene que traer «La única jugada» de rey y peón");
for (const fin of ["q", "rr", "r", "bb", "kp", "bn", "krp", "qp", "phil"]) ok(B.mates().filter((x) => x.compacta.fin === fin).length >= 10, "muy pocas posiciones del final " + fin);
let malRearmado = 0, ilegales = 0;
for (const f of filas) {
    const { item_id, ...resto } = f.item;
    if (JSON.stringify(B.rearmar(B.compacta(f.item, f.ej))) !== JSON.stringify(resto)) malRearmado++;
    const g = new Chess(f.item.visible.fen);
    if (!f.item.clave.jugadas.every((j) => g.moves({ verbose: true }).some((x) => x.from === j.from && x.to === j.to))) ilegales++;
}
ok(!malRearmado, `${malRearmado} preguntas de táctica no vuelven iguales desde lo compacto (la plantilla de pregunta_de_rango se separó de ExamenBanco)`);
ok(!ilegales, `${ilegales} preguntas de táctica con una jugada de la clave que no es legal`);
for (const r of Object.keys(B.FRANJAS)) ok(filas.filter((f) => f.rango === r).length >= 30, `el rango ${r} tiene muy pocas preguntas`);
const piezasDe = (fen) => fen.split(" ")[0].replace(/[^a-zA-Z]/g, "").split("").sort().join("");
for (const x of B.mates()) {
    const g = new Chess(x.compacta.f);
    const piezas = piezasDe(x.compacta.f);
    const mueve = x.compacta.fin === "phil" ? "b" : "w";   // en Philidor el alumno defiende con negras
    ok(g.turn() === mueve && !g.in_checkmate() && !g.in_stalemate() && !g.in_check(), `la posición del final ${x.item_id} tiene que ser legal, sin mate ni ahogado, y con ${mueve === "b" ? "negras" : "blancas"} al mover`);
    const PIEZAS = { q: "KQk", rr: "KRRk", r: "KRk", bb: "BBKk", kp: "KPk", bn: "BKNk", krp: "KPRkr", qp: "KQkp", phil: "KPRkr" };
    ok(piezas === PIEZAS[x.compacta.fin], `la posición ${x.item_id} no trae las piezas de su final ${x.compacta.fin} (${piezas})`);
}
const generado = (() => { const { execFileSync } = require("child_process"); return execFileSync(process.execPath, [path.join(__dirname, "rangos-examen-banco.js")], { encoding: "utf8", maxBuffer: 1 << 24 }); })();
ok(generado === leer("herramientas/rangos/banco.sql"), "herramientas/rangos/banco.sql no es lo que genera rangos-examen-banco.js: vuelve a generarlo");

// 3) La defensa armada al día, y la dama defendiendo bien.
const D = require("./defensa-mate-armar.js");
ok(D.armar() === leer("supabase/functions/_compartido/defensa-mate.js"), "_compartido/defensa-mate.js está viejo: corre node herramientas/defensa-mate-armar.js");
const F = require(path.join(RAIZ, "herramientas/lib/finales-dtm.js"));
const TABLAS = { q: F.resolver("q"), r: F.resolver("r") };
// La regla de examen-mate: el rey elige la jugada que deja el mate más lejos (tablas = lo mejor).
function reyDeExamen(fen, q) {
    const g = new Chess(fen); let mejor = null, mejorV = -Infinity;
    for (const mv of g.moves({ verbose: true })) {
        g.move(mv);
        const d = g.insufficient_material() || g.in_stalemate() ? 0 : q.dtm(g.fen());
        const v = d === 0 ? 1e6 : (d || 0);
        g.undo();
        if (v > mejorV) { mejorV = v; mejor = mv; }
    }
    return mejor;
}
const funcion = leer("supabase/functions/examen-mate/index.ts");
ok(/if \(final === "q" \|\| final === "r"\) \{/.test(funcion)
   && /const d = g\.insufficient_material\(\) \|\| g\.in_stalemate\(\) \? 0 : tabla\.dtm\(g\.fen\(\)\);/.test(funcion) && /const v = d === 0 \? 1e6 : \(d \?\? 0\);/.test(funcion),
    "la defensa de la dama y la torre de examen-mate se separó de la que prueba este verificador");
ok(/TiposReglas\.defensaRey\(Chess, fen\)/.test(funcion), "las dos torres y los dos alfiles defienden con TiposReglas.defensaRey");
ok(/if \(final === "kp"\) return TiposReglasMas\.defensaKpk\(Chess, kpk\(\), fen\);/.test(funcion), "rey y peón defiende con TiposReglasMas.defensaKpk y la tabla kpk");
ok(/https:\/\/tablebase\.lichess\.ovh\/standard\?fen=/.test(funcion) && /AbortSignal\.timeout\(/.test(funcion)
   && /const conTabla = estado\.final === "krp" \|\| estado\.final === "qp" \|\| defiende;/.test(funcion)
   && /if \(!t\) resultado = "anulada";/.test(funcion)
   && /\} else if \(t\.category !== "loss"\) resultado = "tablas";[^\n]*\s*else if \(estado\.final === "krp" && mia\.promotion\) resultado = "corona";/.test(funcion),
    "Lucena: la tabla de Lichess juzga cada jugada (con tiempo límite); sin respuesta, anulada; si deja de ganar, tablas; coronar ganando, corona");
ok(/const defiende = estado\.final === "phil";/.test(funcion) && /if \(g\.turn\(\) !== \(defiende \? "b" : "w"\)\)/.test(funcion)
   && /if \(!\["draw", "loss", "blessed-loss", "cursed-win"\]\.includes\(t\.category\)\) resultado = "pierde";/.test(funcion)
   && /\+ 1 >= 20\) resultado = "salva";/.test(funcion)
   && /estado\.final === "qp" && !tablero\.includes\("p"\)\) resultado = "gana";/.test(funcion),
    "Dragón: en Philidor el alumno juega con negras y salva aguantando 20 jugadas (pierde si la tabla dice que las blancas ganan); dama contra peón gana al comerse el peón");
ok(/estado\.final === "kp" && mia\.promotion[\s\S]{0,200}"tablas" : "corona"/.test(funcion)
   && /estado\.final === "kp" && !TiposReglasMas\.kpkGana\(kpk\(\), g\.fen\(\)\)\) \{\s*resultado = "tablas";/.test(funcion),
    "rey y peón: coronar con la pieza viva es «corona», y dejar escapar la victoria son tablas");
for (const x of B.mates().filter((y) => y.compacta.fin === "q" || y.compacta.fin === "r")) {
    const q = TABLAS[x.compacta.fin];
    const g = new Chess(x.compacta.f);
    const esperado = q.dtm(x.compacta.f);
    let jugadas = 0;
    while (!g.game_over() && jugadas < 30) {
        // Blancas perfectas: la que deja el menor dtm (o da mate).
        let mejor = null, mejorD = Infinity;
        for (const mv of g.moves({ verbose: true })) {
            g.move(mv);
            const d = g.in_checkmate() ? -1 : (g.in_stalemate() || g.insufficient_material() ? 1e9 : (() => { const r = reyDeExamen(g.fen(), q); g.move(r); const dd = q.dtm(g.fen()); g.undo(); return (dd === 0 || dd == null) ? 1e9 : dd; })());   // 0 o null (se comió la dama) = ya no se gana
            g.undo();
            if (d < mejorD) { mejorD = d; mejor = mv; }
        }
        g.move(mejor); jugadas++;
        if (g.in_checkmate()) break;
        g.move(reyDeExamen(g.fen(), q));
    }
    ok(g.in_checkmate() && jugadas === esperado, `${x.item_id}: con blancas perfectas el mate tiene que llegar en ${esperado} y llegó en ${jugadas} (${g.in_checkmate() ? "mate" : "sin mate"})`);
}

// Los dos alfiles: blancas perfectas (su tabla, unos 10 s) contra el rey de «Con lo justo».
const TR = require(path.join(RAIZ, "js/tipos-reglas.js"));
const bb = F.resolver("bb");
// Cuatro posiciones alcanzan: cada partida con blancas perfectas mira todas sus jugadas.
for (const x of B.mates().filter((y) => y.compacta.fin === "bb").slice(0, 4)) {
    const g = new Chess(x.compacta.f);
    const esperado = bb.dtm(x.compacta.f);
    let jugadas = 0;
    while (!g.game_over() && jugadas < 40) {
        let mejor = null, mejorD = Infinity;
        for (const mv of g.moves({ verbose: true })) {
            g.move(mv);
            let d;
            if (g.in_checkmate()) d = -1;
            else if (g.in_draw()) d = 1e9;
            else { const r = TR.defensaRey(Chess, g.fen()); g.move(r); const dd = bb.dtm(g.fen()); g.undo(); d = dd ? dd : 1e9; }
            g.undo();
            if (d < mejorD) { mejorD = d; mejor = mv; }
        }
        g.move(mejor); jugadas++;
        if (g.game_over()) break;
        g.move(TR.defensaRey(Chess, g.fen()));
    }
    ok(g.in_checkmate() && jugadas <= esperado, `${x.item_id}: con los dos alfiles perfectos el mate tiene que llegar en ${esperado} o menos (${g.in_checkmate() ? "llegó en " + jugadas : "no llegó"})`);
}

// Alfil y caballo: blancas perfectas (su tabla, unos 13 s) contra el rey de «Con lo justo».
const bn = F.resolver("bn");
// Dos posiciones alcanzan: son las partidas más largas (hasta 30 jugadas).
for (const x of B.mates().filter((y) => y.compacta.fin === "bn").slice(0, 2)) {
    const g = new Chess(x.compacta.f);
    const esperado = bn.dtm(x.compacta.f);
    let jugadas = 0;
    while (!g.game_over() && jugadas < 60) {
        let mejor = null, mejorD = Infinity;
        for (const mv of g.moves({ verbose: true })) {
            g.move(mv);
            let d;
            if (g.in_checkmate()) d = -1;
            else if (g.in_draw()) d = 1e9;
            else { const r = TR.defensaRey(Chess, g.fen()); g.move(r); const dd = bn.dtm(g.fen()); g.undo(); d = dd ? dd : 1e9; }
            g.undo();
            if (d < mejorD) { mejorD = d; mejor = mv; }
        }
        g.move(mejor); jugadas++;
        if (g.game_over()) break;
        g.move(TR.defensaRey(Chess, g.fen()));
    }
    ok(g.in_checkmate() && jugadas <= esperado, `${x.item_id}: con alfil y caballo perfectos el mate tiene que llegar en ${esperado} o menos (${g.in_checkmate() ? "llegó en " + jugadas : "no llegó"})`);
}

// Rey y peón: la misma tabla del sitio, posiciones ganadas, y que se puede coronar.
const Kpk = require(path.join(RAIZ, "herramientas/lib/kpk.js"));
const TRM = require(path.join(RAIZ, "js/tipos-reglas-mas.js"));
const bits = Kpk.bits(Kpk.resolver());
ok(Buffer.from(bits).toString("base64") === JSON.parse(leer("entreno/data/kpk.json")).bits, "la tabla kpk de examen-mate tiene que ser la misma de entreno/data/kpk.json");
for (const x of B.mates().filter((y) => y.compacta.fin === "kp")) {
    ok(TRM.kpkGana(bits, x.compacta.f) === true, `${x.item_id}: la posición de rey y peón tiene que estar ganada`);
    // Las blancas juegan solo jugadas que siguen ganando, como pide examen-mate: primero
    // coronar, después avanzar el peón, después acercar el rey, sin repetir posiciones.
    const g = new Chess(x.compacta.f);
    const vistas = new Set();
    let corona = false;
    for (let i = 0; i < 60 && !corona; i++) {
        const cands = g.moves({ verbose: true }).map((mv) => {
            g.move(mv);
            const sigue = mv.promotion ? !g.in_stalemate() && !g.moves({ verbose: true }).some((y) => y.to === mv.to) : TRM.kpkGana(bits, g.fen());
            const k = g.fen().split(" ").slice(0, 2).join(" ");
            g.undo();
            const dist = mv.piece === "k" ? 8 - +mv.to[1] : 0;
            return { mv, sigue, k, v: (mv.promotion === "q" ? -100 : 0) + (mv.piece === "p" ? -10 : 0) + dist };
        }).filter((c) => c.sigue && !vistas.has(c.k)).sort((a, b) => a.v - b.v);
        if (!cands.length) break;
        g.move(cands[0].mv); vistas.add(cands[0].k);
        if (cands[0].mv.promotion) { corona = true; break; }
        g.move(TRM.defensaKpk(Chess, bits, g.fen()));
    }
    ok(corona, `${x.item_id}: jugando solo jugadas que ganan, el peón tiene que coronar`);
}
// «La única jugada»: de todas las jugadas legales, gana UNA y es la de la clave.
for (const x of B.unicas()) {
    const g = new Chess(x.compacta.f);
    const ganan = g.moves({ verbose: true }).filter((mv) => {
        g.move(mv);
        const gana = mv.promotion ? !g.in_stalemate() && !g.moves({ verbose: true }).some((y) => y.to === mv.to) : TRM.kpkGana(bits, g.fen()) === true;
        g.undo();
        return gana;
    });
    const [de, a] = x.compacta.j[0];
    ok(g.turn() === "w" && ganan.length === 1 && ganan[0].from === de && ganan[0].to === a,
        `${x.item_id}: tiene que ganar UNA sola jugada, la de la clave (${de}-${a}); ganan ${ganan.map((m) => m.san).join(", ") || "ninguna"}`);
}

// Dama o Rey. Lucena: cada posición tiene la forma de Lucena (sale de las
// candidatas del generador) y la tabla de Lichess la dio ganada, sin resolverse
// en la primera jugada y con trabajo (dtz de 8 a 30).
const Lu = require("./rangos-lucena.js");
const lucena = JSON.parse(leer("herramientas/rangos/lucena.json")).posiciones;
const formas = new Set(Lu.candidatas());
ok(lucena.length >= 8, "muy pocas posiciones de Lucena");
for (const x of lucena) {
    ok(formas.has(x.fen) && x.tabla && x.tabla.category === "win" && x.tabla.dtz >= 8 && x.tabla.dtz <= 30,
        `${x.id}: tiene que ser una posición de Lucena que la tabla de Lichess dio ganada (dtz de 8 a 30)`);
}
// Dragón: las posiciones tienen su forma (salen de las candidatas del generador)
// y la tabla de Lichess las dio ganadas (dama contra peón) o tablas con pocas
// jugadas que salvan (Philidor).
const Dr = require("./rangos-dragon.js");
const dragonDatos = JSON.parse(leer("herramientas/rangos/dragon.json"));
const formasQP = new Set(Dr.candidatasQP()), formasPhil = new Set(Dr.candidatasPhil());
ok(dragonDatos.qp.length >= 8 && dragonDatos.phil.length >= 8, "muy pocas posiciones de Dragón");
for (const x of dragonDatos.qp) {
    ok(formasQP.has(x.fen) && x.tabla.category === "win" && x.tabla.dtz >= 8 && x.tabla.dtz <= 40,
        `${x.id}: tiene que ser dama contra peón en séptima, ganada según la tabla (dtz de 8 a 40)`);
}
for (const x of dragonDatos.phil) {
    ok(formasPhil.has(x.fen) && x.tabla.category === "draw" && x.tabla.salvan.length >= 1 && x.tabla.salvan.length <= 6,
        `${x.id}: tiene que ser una posición de Philidor tablas según la tabla, con 1 a 6 jugadas que salvan`);
}

// Aguanta: solo las de defensa SOLA, con la jugada de la clave legal. Detective:
// cuatro opciones y la correcta es la única sin motivo de imposible.
const tiposDatos = JSON.parse(leer("entreno/data/tipos.json"));
const otras = B.otrasDeDama();
const agu = otras.filter((x) => x.compacta.t === "agu"), det = otras.filter((x) => x.compacta.t === "det");
ok(agu.length >= 10 && det.length >= 10, `Dama o Rey necesita preguntas de defensa y de Detective (${agu.length} y ${det.length})`);
for (const x of agu) {
    const o = tiposDatos.aguanta.find((y) => "agu-" + y.id === x.item_id);
    const g = new Chess(x.compacta.f);
    const [de, a] = x.compacta.j[0];
    ok(o && B.defensaSola(o) && g.moves({ verbose: true }).some((m) => m.from === de && m.to === a),
        `${x.item_id}: tiene que ser una defensa SOLA (la segunda pierde ${B.DEFENSA_SOLA} centipeones o más, o recibe mate) y legal`);
}
const TRr = require(path.join(RAIZ, "js/tipos-reglas.js"));
for (const x of det) {
    const o = tiposDatos.detective.find((y) => "det-" + y.id === x.item_id);
    const buena = o && o.opciones.find((y) => !y.motivo);
    ok(o && x.compacta.o.length === 4 && o.opciones.filter((y) => !y.motivo).length === 1
       && x.compacta.o[Number(x.compacta.c)] === TRr.etiquetaRetro(buena),
        `${x.item_id}: cuatro opciones, una sola posible, y la clave apunta a esa`);
}

// 4) La base.
// La ÚLTIMA definición de cada función es la que vale.
const ultimaQueDefine = (re) => fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).filter((x) => x.endsWith(".sql")).sort()
    .map((x) => leer("supabase/migraciones/" + x)).filter((x) => re.test(x)).pop() || "";
ok(ultimaQueDefine(/function interno\.resolver_examen_rango/) === tres
   && ultimaQueDefine(/function interno\.mate_finalizar/) === tres && ultimaQueDefine(/function public\.mate_estado/) === tres,
    "las últimas definiciones de resolver_examen_rango, mate_finalizar y mate_estado son las de los tres intentos");
ok(/coalesce\(e\.porcentaje, 0\) >= 90/.test(tres), "un examen de rango se aprueba con el 90 %");
ok(/v_bien boolean := p_resultado in \('mate', 'corona'\);/.test(alfil) && /check \(resultado in \('mate', 'corona', 'tiempo', 'tablas'\)\)/.test(alfil)
   && /if p_resultado in \('mate', 'corona', 'tablas'\) then perform interno\.mate_finalizar/.test(alfil),
    "«corona» (rey y peón) cuenta como acertar el final");
ok(/'segundos', case p_item->>'fin' when 'bn' then 360 when 'bb' then 240 when 'r' then 180 when 'kp' then 180 else 120 end/.test(torre),
    "cada final con su reloj: alfil y caballo 6 minutos, dos alfiles 4, torre y rey y peón 3, dama y dos torres 2");
ok(/when p_item->>'t' = 'kp1' then\s+jsonb_build_object\(\s*'tipo', 'jugada'/.test(torre)
   && /item->>'t' = 'kp1' order by random\(\) limit 2\)/.test(torre),
    "«La única jugada» es una pregunta de jugada y el examen de Torre sortea dos");
ok(/v_bien boolean := p_resultado in \('mate', 'corona', 'anulada'\);/.test(dama)
   && /check \(resultado in \('mate', 'corona', 'tiempo', 'tablas', 'anulada'\)\)/.test(dama)
   && /if p_resultado in \('mate', 'corona', 'tablas', 'anulada'\) then perform interno\.mate_finalizar/.test(dama),
    "un final anulado (la tabla de Lichess no contestó) no le resta al alumno");
ok(/'segundos', case p_item->>'fin' when 'bn' then 360 when 'krp' then 300 when 'bb' then 240/.test(dama), "Lucena con 5 minutos");
ok(/v_bien boolean := p_resultado in \('mate', 'corona', 'gana', 'salva', 'anulada'\);/.test(dragon)
   && /check \(resultado in \('mate', 'corona', 'gana', 'salva', 'tiempo', 'tablas', 'pierde', 'anulada'\)\)/.test(dragon)
   && /if p_resultado in \('mate', 'corona', 'gana', 'salva', 'tablas', 'pierde', 'anulada'\) then/.test(dragon)
   && /when 'qp' then 300 when 'phil' then 300/.test(dragon),
    "Dragón: «gana» y «salva» cuentan como acertar, «pierde» como fallar, y los dos finales con 5 minutos");
ok(/when p_item->>'t' = 'agu' then\s+jsonb_build_object\(\s*'tipo', 'jugada'/.test(dama)
   && /when p_item->>'t' = 'det' then\s+jsonb_build_object\(\s*'tipo', 'opcion_tablero'/.test(dama)
   && /row_number\(\) over \(partition by item->>'t' order by random\(\)\) n[\s\S]{0,200}where n <= 2\)/.test(dama),
    "defensa (jugada) y Detective (opción con tablero), y el examen sortea dos de cada tipo propio del rango");
ok(/v_sig := interno\.rango_por_verificar\(p_alumno\);\s*v_verifica := v_sig is not null;/.test(dama)
   && /interno\.puntos_ganados\(p_alumno\) < v_ultimo \+ 500 then return null;/.test(dama),
    "el armado de Dama o Rey sigue verificando primero los rangos que tiene y pidiendo 500 puntos para reintentar");
ok(/v_sig := interno\.rango_por_verificar\(p_alumno\);\s*v_verifica := v_sig is not null;/.test(torre)
   && /interno\.puntos_ganados\(p_alumno\) < v_ultimo \+ 500 then return null;/.test(torre),
    "el armado nuevo sigue verificando primero los rangos que tiene y pidiendo 500 puntos para reintentar");
ok(/v_sig := interno\.rango_por_verificar\(p_alumno\);\s*v_verifica := v_sig is not null;/.test(alfil),
    "antes del siguiente rango, los rangos que ya tiene y no rindió");
ok(/if not r\.verifica then\s+insert into public\.rangos_alumno/.test(alfil), "aprobar el examen de un rango que ya tenía no le cambia el rango");
ok(/if r\.verifica then\s+v_abajo := interno\.rango_anterior\(r\.rango\);/.test(alfil), "reprobar el de verificación lo deja en el rango de abajo del examen");
ok(/interno\.puntos_ganados\(p_alumno\) < v_ultimo \+ 500 then return null;/.test(alfil) && /puntos_al_resolver = interno\.puntos_ganados\(r\.alumno_id\)/.test(alfil),
    "después de reprobar, el examen vuelve a salir con 500 puntos ganados más");
ok(/diplomas jsonb\)/.test(alfil) && /'codigo', c\.codigo/.test(alfil), "mi_rango() devuelve los diplomas juntados");
ok(/revoke execute on function public\.mi_rango\(uuid\) from public, anon;\s*grant execute on function public\.mi_rango\(uuid\) to authenticated;/.test(alfil), "mi_rango() vuelve a tener sus permisos");
ok(/it\.tipo = 'mate'\s+and not exists \(select 1 from public\.examen_respuestas er where er\.item_id = it\.id and er\.correcta\)/.test(tres),
    "los finales son obligatorios: sin todos ganados no se aprueba (el 28/11 se quitó por error y volvió el mismo día)");
ok(/add column intento integer not null default 1 check \(intento between 1 and 3\)/.test(tres)
   && /if not v_bien and p\.intento < 3 then/.test(tres)
   && /if e\.estado = 'en_curso' and \(e\.termina_at is null or now\(\) < e\.termina_at\) then/.test(tres),
    "cada final tiene 3 intentos, y no hay intento nuevo con el examen cerrado o sin tiempo");
ok(/fen = it\.visible->>'fen',[\s\S]{0,200}jugadas = '\[\]'::jsonb,\s*empezo_at = now\(\)/.test(tres)
   && /update public\.examenes set termina_at = termina_at \+ make_interval\(secs => v_seg\)/.test(tres),
    "el intento nuevo arranca de la posición inicial con el reloj entero, y el examen se alarga lo mismo");
ok(/'intento', p\.intento, 'intentos', 3,/.test(tres) && /'termina_at', e\.termina_at\)/.test(tres)
   && /grant execute on function public\.mate_estado\(uuid, uuid\) to service_role;/.test(tres)
   && /revoke all on function interno\.mate_finalizar\(uuid, text\) from public, anon, authenticated;/.test(tres),
    "mate_estado dice el intento y el nuevo fin del examen, y las dos siguen solo para la clave de servicio");
const pantalla = leer("js/examen.js");
ok(/function \(nuevo\) \{|const otroIntento = \(nuevo\) =>/.test(pantalla) && /if \(otroIntento\(nuevo\)\) return;/.test(pantalla)
   && /if \(otroIntento\(fuera\)\) return;/.test(pantalla) && /terminaEn = new Date\(nuevo\.termina_at\)\.getTime\(\)/.test(pantalla),
    "la pantalla del examen nota el intento nuevo (al jugar y al acabarse el reloj) y corre el reloj del examen");
ok(/create unique index rango_examenes_uno_pendiente on public\.rango_examenes \(alumno_id\) where resultado = 'pendiente'/.test(base), "un examen de rango pendiente por alumno, con un índice único");
ok(/if it\.tipo = 'mate' then\s+return jsonb_build_object\('guardada', false, 'motivo', 'se_juega'\);/.test(mates), "responder_examen() no puede aceptar una pregunta de mate");
ok(/revoke execute on function public\.mate_estado\(uuid, uuid\) from public, anon, authenticated;\s*grant execute on function public\.mate_estado\(uuid, uuid\) to service_role;/.test(mates)
   && /revoke execute on function public\.mate_registrar\([^)]*\) from public, anon, authenticated;\s*grant execute on function public\.mate_registrar\([^)]*\) to service_role;/.test(mates),
    "mate_estado() y mate_registrar() solo para la clave de servicio");
ok(/if p\.fen <> p_fen_antes then/.test(mates), "una jugada de mate se encadena con la posición anterior");
ok(/- 500 \* \(select count\(\*\) from public\.rango_examenes r where r\.alumno_id = p_alumno and r\.resultado = 'reprobado'\)/.test(base)
   && !/'rango_fallido'/.test(base + mates), "la resta de 500 es del avance (puntos_para_rango), no del ledger ni del saldo");

// 5) Las pantallas y la función.
const examen = leer("js/examen.js");
ok(/it\.tipo === "mate"\) \{\s*prepararMate\(it\);/.test(examen) && /sb\.functions\.invoke\("examen-mate"/.test(examen), "examen.js tiene que jugar el mate contra examen-mate");
ok(/pendientes\[indice\]\.tipo === "mate"\) \{\s*clearInterval\(relojMate\);/.test(examen), "un mate no se manda a responder_examen: ya lo guardó el servidor");
ok(/estado\.resultado === "corona"/.test(examen) && /\(estado\.final === "kp" \|\| estado\.final === "krp"\) \? "corona"/.test(examen)
   && /estado\.resultado === "anulada"/.test(examen), "examen.js entiende coronar (rey y peón, Lucena) y la pregunta anulada");
ok(/estado\.resultado === "gana"/.test(examen) && /estado\.resultado === "salva"/.test(examen) && /estado\.resultado === "pierde"/.test(examen)
   && /orientacion: orientacion \|\| "w"/.test(examen), "examen.js entiende ganar, salvar y perder, y da vuelta el tablero cuando el alumno juega con negras");
ok(/tabla de finales de Lichess/.test(leer("privacidad.html")), "la tabla de finales de Lichess tiene que estar en los proveedores de privacidad.html");
ok(/desbloquear, escribir,/.test(leer("js/tablero-pregunta.js")), "TableroPregunta tiene que poder desbloquearse (el mate se juega en varias jugadas)");
ok(/"examen-mate": \["defensa-mate\.js"\]/.test(leer("herramientas/funciones-armar.js")), "examen-mate tiene que estar en el armado con defensa-mate.js");
ok(/^examen-mate\s+true\s/m.test(leer("supabase/esquema/funciones-desplegadas.txt")), "examen-mate tiene que estar en las desplegadas con verify_jwt true");
ok(/sesionAMedias\(usuario\.user\.factors, jwt\)/.test(funcion), "examen-mate exige el segundo paso");
ok(/String\(c\.curso \|\| ""\)\.startsWith\("rango:"\)/.test(leer("js/certificado.js")), "el certificado de un rango dice «aprobó el examen del»");
ok(/sb\.rpc\("mi_rango"/.test(leer("js/puntos-tienda-pagina.js")), "la tienda pinta el rango con mi_rango()");

if (fallos.length) {
    console.error("✗ rangos con examen:\n  - " + fallos.join("\n  - "));
    process.exit(1);
}
console.log("✓ rangos con examen: umbrales, banco, defensa, base, examen y diploma en orden.");

/*! rev bfb5bbb0d2d82f9f */
