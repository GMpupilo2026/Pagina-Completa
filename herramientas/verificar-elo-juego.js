/* El Elo interno, uno por modalidad (js/elo-juego.js y la migración
 * *_elo_de_juego.sql).
 *
 *   1. LO QUE SE DICE (en Node): el Elo propio y el del rival, el cambio con
 *      su signo de verdad («−12», nunca «-12»), la partida que no contó, y el
 *      resumen por modalidad de la más jugada a la menos.
 *   2. EN LA PARTIDA (en Node, con un documento de mentira): se pide al abrir,
 *      NO se vuelve a pedir en cada jugada, sí cuando la partida termina, y el
 *      renglón va por textContent debajo del estado.
 *   3. EL CABLEADO: las seis páginas de juego cargan el módulo y lo llaman al
 *      abrir y al cambiar la sala; Competir y el informe lo muestran.
 *   4. LA MIGRACIÓN: nadie escribe las tablas desde afuera, el trigger cuenta
 *      una vez por sala, la partida sin jugadas no cuenta y las funciones
 *      internas no son de nadie.
 *
 * Uso:  node herramientas/verificar-elo-juego.js
 */
"use strict";

const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const E = require(path.join(RAIZ, "js", "elo-juego.js"));
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), "utf8");

let fallos = 0;
function ok(cond, msg, detalle) {
  if (cond) console.log("  ✓ " + msg);
  else { console.log("  ✗ " + msg + (detalle !== undefined ? "\n      salió: " + JSON.stringify(detalle) : "")); fallos++; }
}

const SALA = { id: "s1", white_id: "ana", black_id: "luis", status: "playing" };
const FILAS = [{ player_id: "ana", elo: 1220, partidas: 3, cambio: null }, { player_id: "luis", elo: 1180, partidas: 3, cambio: null }];
const FINAL = [{ player_id: "ana", elo: 1232, partidas: 4, cambio: 12 }, { player_id: "luis", elo: 1168, partidas: 4, cambio: -12 }];

console.log("Lo que se dice:");
{
  ok(E.lineaDePartida(FILAS, SALA, "ana") === "Tu Elo en esta modalidad: 1220 · el de tu rival: 1180.", "a quien juega: el suyo y el del rival", E.lineaDePartida(FILAS, SALA, "ana"));
  const fin = E.lineaDePartida(FINAL, { ...SALA, status: "finished" }, "luis");
  ok(fin === "Tu Elo en esta modalidad: 1168 (−12) · el de tu rival: 1232 (+12).", "al terminar, el cambio con el signo de verdad", fin);
  ok(!fin.includes("-12"), "nunca el guion por menos");
  const mira = E.lineaDePartida(FILAS, SALA, "profe");
  ok(mira === "Elo en esta modalidad, blancas: 1220 · negras: 1180.", "a quien mira: blancas y negras", mira);
  const nada = E.lineaDePartida(FILAS, { ...SALA, status: "finished" }, "ana");
  ok(/no movió el Elo/.test(nada), "la partida terminada que no contó lo dice", nada);
  ok(E.lineaDePartida([], SALA, "ana") === "", "sin filas no se dice nada");
  ok(E.lineaDePartida([FILAS[0]], SALA, "luis") === "el de tu rival: 1220.", "si solo se deja ver uno, solo ese", E.lineaDePartida([FILAS[0]], SALA, "luis"));
  ok(E.conSigno(0) === "=" && E.conSigno(null) === "" && E.conSigno(7) === "+7", "cero es «=», sin dato no hay signo");
  const r = E.resumen([{ variant: "cartas", elo: 1190.4, partidas: 1 }, { variant: "estandar", elo: 1250, partidas: 14 }, { variant: "duelo", elo: 1200, partidas: 0 }],
    (id) => ({ cartas: "Cartas", estandar: "Estándar" }[id] || id));
  ok(r === "Estándar 1250 (14 partidas) · Cartas 1190 (1 partida)", "el resumen: de la más jugada a la menos, sin las de cero", r);
  ok(E.resumen([], null) === "", "sin partidas, sin resumen");
}

async function enLaPartida() {
  console.log("En la partida:");
  const hechos = [];
  const banner = { parentNode: { insertBefore: (el, antes) => { hechos.push(["insertado", antes]); } }, nextSibling: "despues-del-estado" };
  let creado = null;
  const doc = {
    getElementById: (id) => (id === "status-banner" ? banner : id === "elo-partida" ? creado : null),
    createElement: (tag) => (creado = { tag, set innerHTML(v) { hechos.push(["innerHTML", v]); } }),
  };
  let pedidos = 0, contesta = FILAS;
  const sb = {
    auth: { getSession: async () => ({ data: { session: { user: { id: "ana" } } } }) },
    rpc: async (nombre, args) => { pedidos++; hechos.push([nombre, args]); return { data: contesta, error: null }; },
  };
  await E.enPartida(sb, SALA, { document: doc });
  ok(pedidos === 1 && hechos.some((h) => h[0] === "elo_de_partida" && h[1].p_sala === "s1"), "al abrir se pide elo_de_partida con la sala");
  ok(creado && creado.id === "elo-partida" && hechos.some((h) => h[0] === "insertado" && h[1] === "despues-del-estado"), "el renglón va justo debajo del estado");
  ok(creado.textContent === "Tu Elo en esta modalidad: 1220 · el de tu rival: 1180." && creado.hidden === false, "y dice el Elo de los dos", creado.textContent);
  ok(!hechos.some((h) => h[0] === "innerHTML"), "por textContent, nunca innerHTML");
  await E.enPartida(sb, { ...SALA, fen: "otra" }, { document: doc });
  await E.enPartida(sb, { ...SALA, fen: "otra más" }, { document: doc });
  ok(pedidos === 1, "una jugada no vuelve a pedir nada", pedidos);
  contesta = FINAL;
  await E.enPartida(sb, { ...SALA, status: "finished" }, { document: doc });
  ok(pedidos === 2 && /1232 \(\+12\)/.test(creado.textContent), "al terminar se vuelve a pedir y sale el cambio", creado.textContent);
  contesta = null;
  const sbRoto = { auth: sb.auth, rpc: async () => ({ data: null, error: { message: "no" } }) };
  await E.enPartida(sbRoto, { ...SALA, id: "s2" }, { document: doc });
  ok(creado.hidden === true && creado.textContent === "", "si la base no contesta, el renglón se esconde");
}

function cableado() {
  console.log("El cableado:");
  for (const pagina of ["estandar", "variante", "cartas", "duelo", "niebla", "crazyhouse"]) {
    const html = leer(pagina + ".html"), js = leer("js/" + pagina + ".js");
    ok(/<script src="js\/elo-juego\.js"><\/script>/.test(html) && html.indexOf("js/elo-juego.js") < html.indexOf("js/" + pagina + ".js"),
      pagina + ".html carga el módulo antes que su página");
    ok(/EloJuego\.enPartida\(sb, room\)/.test(js) && /EloJuego\.enPartida\(sb, row\)/.test(js),
      "js/" + pagina + ".js lo llama al abrir y cuando cambia la sala");
    ok(/id="status-banner"/.test(html), pagina + ".html tiene el estado debajo del que va el renglón");
  }
  const competir = leer("competir.html"), competirJs = leer("js/competir.js");
  ok(/id="mi-elo"/.test(competir) && /id="mi-elo-lista"/.test(competir) && /js\/elo-juego\.js/.test(competir), "competir.html trae «Tu Elo» y carga el módulo");
  ok(/EloJuego\.leer\(sb, session\.user\.id\)/.test(competirJs), "Competir lee solo lo propio");
  ok(!/mi-elo[^]*?innerHTML\s*=/.test(competirJs.slice(competirJs.indexOf("async function mostrarMiElo"), competirJs.indexOf("async function init"))), "y lo pinta sin innerHTML");
  const informes = leer("informes.html"), informesJs = leer("js/informes.js");
  ok(/id="informe-persona-elo"/.test(informes) && /js\/elo-juego\.js/.test(informes) && /js\/juegos-comun\.js/.test(informes), "informes.html tiene su renglón y carga el módulo");
  ok(/EloJuego\.leer\(sb, alumnoId\)/.test(informesJs) && /eloPedido !== alumnoId/.test(informesJs), "el informe lo pide con el id del alumno y no pinta el de otro");
}

function migracion() {
  console.log("La migración:");
  const carpeta = path.join(RAIZ, "supabase", "migraciones");
  const archivo = fs.readdirSync(carpeta).find((f) => /_elo_de_juego\.sql$/.test(f));
  ok(!!archivo, "está guardada en supabase/migraciones (…_elo_de_juego.sql)");
  if (!archivo) return;
  const sql = fs.readFileSync(path.join(carpeta, archivo), "utf8");
  ok(/revoke all on public\.elo_juego from anon, authenticated;\s*grant select on public\.elo_juego to authenticated;/.test(sql)
    && /revoke all on public\.elo_juego_partidas from anon, authenticated;\s*grant select on public\.elo_juego_partidas to authenticated;/.test(sql),
    "a las dos tablas solo se les deja leer");
  const politicas = sql.match(/create policy [^;]+;/g) || [];
  ok(politicas.length === 2 && politicas.every((p) => /for select to authenticated/.test(p)), "sus únicas políticas son de lectura", politicas.length);
  ok(politicas.every((p) => /\(select auth\.uid\(\)\)/.test(p) && /in \(select interno\.alumnos_de\(/.test(p) && !/soy_profesor_de\(/.test(p)),
    "y arman el conjunto una vez, con auth.uid() envuelto");
  ok(/unique \(room_id, player_id\)/.test(sql), "una sala no se anota dos veces: índice único");
  ok(/when \(new\.status = 'finished' and old\.status is distinct from 'finished'\)/.test(sql), "el trigger corre cuando la partida pasa a terminada");
  ok(/if v_medias < 2 then\s*return;/.test(sql), "la partida sin una jugada de cada lado no cuenta");
  ok(/when p_sala\.variant = 'duelo'/.test(sql), "en Duelo se cuentan las rondas, que no usa moves");
  ok(/order by e\.player_id for update/.test(sql), "las dos filas se toman en el mismo orden");
  ok(/exception when others then\s*raise warning/.test(sql), "si la cuenta falla, la partida termina igual");
  ok(/revoke execute on function interno\.elo_juego_aplicar\(public\.game_rooms, timestamptz\) from public, anon, authenticated;/.test(sql)
    && /revoke execute on function interno\.elo_juego_al_terminar\(\) from public, anon, authenticated;/.test(sql),
    "las funciones internas no son de nadie");
  ok(/revoke execute on function public\.elo_de_partida\(uuid\) from public, anon;/.test(sql) && /join public\.nombres_de_jugadores\(/.test(sql),
    "elo_de_partida no es de anon y solo da a quien puede ver el nombre");
  ok(/case when v_nb < 20 then 40 when v_nb < 60 then 24 else 16 end/.test(sql) && /least\(3000, greatest\(400,/.test(sql), "K 40/24/16 y entre 400 y 3000");
}

(async () => {
  await enLaPartida();
  cableado();
  migracion();
  if (fallos) { console.log("\n" + fallos + " comprobación(es) fallaron."); process.exit(1); }
  console.log("\nTodo bien: el Elo interno por modalidad.");
})();

/*! rev bfb5bbb0d2d82f9f */
