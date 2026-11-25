/* Pareo Integral: el encuentro directo (DE), artículo por artículo.
 *
 * El encuentro directo no es un número que se compara: es un procedimiento
 * (C.07, vigente desde el 1/3/2026, arts. 4.2, 6 y 13.3). Hasta noviembre de
 * 2026 Pareo Integral sumaba lo jugado contra TODOS los empatados en puntos y
 * comparaba esa suma, y con eso ordenaba distinto que FIDE sin dar ningún
 * error. Cada caso de acá es un torneo armado a mano donde la cuenta vieja y
 * la del reglamento dan órdenes distintos:
 *
 *   4.2    el desempate se aplica solo al subgrupo que sigue empatado;
 *   6.1.1  una incomparecencia no cuenta en un suizo, sí en todos contra todos;
 *   6.1.2  dos que se enfrentaron más de una vez: el promedio;
 *   6.2    si todos jugaron entre sí, se vuelve a aplicar a los que siguen iguales;
 *   6.3    en un suizo sin todas las partidas, solo sube quien queda solo
 *          arriba pase lo que pase; si no, no decide aunque las sumas difieran;
 *   13.3.1 en equipos, primero puntos de encuentro y después de tablero.
 *
 * Lee js/pareo/desempates.js, js/pareo/equipos.js, js/pareo/torneo.js y
 * js/aula-arbitraje/desempates.js (que usa la misma copia del art. 6).
 *
 * Uso:  node herramientas/verificar-pareo-encuentro-directo.js
 */
const path = require("path");
const RAIZ = path.join(__dirname, "..");
const T = require(path.join(RAIZ, "js/pareo/torneo.js"));
const D = require(path.join(RAIZ, "js/pareo/desempates.js"));
const E = require(path.join(RAIZ, "js/pareo/equipos.js"));
const AD = require(path.join(RAIZ, "js/aula-arbitraje/desempates.js"));

let fallos = 0;
const igual = (m, a, b) => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  if (ja === jb) console.log("  ✓ " + m);
  else { fallos++; console.log("  ✗ " + m + "\n      esperaba " + jb + ", salió " + ja); }
};

// Un torneo con las rondas escritas a mano: "A-B 1-0" (blancas primero).
// Quien no aparece en una ronda no jugó (0 puntos).
function torneo(sistema, ids, rondas, mas) {
  const t = T.nuevo(Object.assign({ sistema, jugadores: ids.map((id, i) => ({ id, nombre: id, elo: 2000 - i * 10 })), rondas: [] }, mas || {}));
  t.numeracion = ids.slice();
  for (const r of rondas) t.rondas.push({ ausencias: {}, mesas: r.map((x) => { const [par, res] = x.split(" "); const [b, n] = par.split("-"); return { b, n, r: res }; }) });
  return t;
}
const orden = (t, lista) => D.clasificacion(t, lista).map((f) => f.id + ":" + f.puesto).join(" ");
const valor = (t, lista, cod) => Object.fromEntries(D.clasificacion(t, lista).map((f) => [f.id, f.valores[cod]]));

console.log("=== 6.2: todos jugaron entre sí, y se vuelve a aplicar a los que siguen iguales ===");
{
  // A, B, C y D terminan con 2. Entre ellos: A 2 (ganó a B, tablas con C y
  // D), B 2 (ganó a C y a D), C 1 y D 1 (tablas entre sí). A y B siguen
  // iguales: se vuelve a aplicar entre los dos, y A le ganó a B.
  const t = torneo("suizo", ["A", "B", "C", "D", "W", "X", "Y", "Z"], [
    ["A-B 1-0", "C-D ="], ["A-C =", "B-D 1-0"], ["A-D =", "B-C 1-0"],
    ["X-A 1-0", "Y-B 1-0", "C-Z 1-0", "D-W 1-0"],
  ]);
  igual("los cuatro tienen 2 puntos", ["A", "B", "C", "D"].map((id) => T.puntos(t, id)), [2, 2, 2, 2]);
  igual("A le ganó a B: va primero; C y D siguen iguales", orden(t, ["DE"]).split(" ").slice(0, 4), ["A:1", "B:2", "C:3", "D:3"]);
  igual("la columna muestra la suma entre los cuatro", ["A", "B", "C", "D"].map((id) => valor(t, ["DE"], "DE")[id]), [2, 2, 1, 1]);
}

console.log("=== 6.3: en un suizo sin todas las partidas ===");
{
  // A le ganó a B y a C, que no jugaron entre sí: A queda solo arriba pase
  // lo que pase. B y C no se pueden separar: decide el que sigue (el Elo).
  const t = torneo("suizo", ["C", "B", "A", "X", "Y", "Z"], [
    ["A-B 1-0", "C-X 1-0"], ["A-C 1-0", "B-X 1-0"], ["Y-A 1-0", "B-Z 1-0", "C-X 1-0"],
  ]);
  igual("los tres tienen 2 puntos", ["A", "B", "C"].map((id) => T.puntos(t, id)), [2, 2, 2]);
  igual("A primero; B y C comparten puesto", orden(t, ["DE"]).split(" ").slice(0, 3), ["A:1", "C:2", "B:2"]);
  igual("y el desempate que sigue (el Elo) los separa", orden(t, ["DE", "RTNG"]).split(" ").slice(0, 3), ["A:1", "C:2", "B:3"]);
}
{
  // A le ganó a B, y C no jugó con ninguno: C todavía podría ganarles a los
  // dos, así que nadie queda solo arriba y el encuentro directo NO decide,
  // aunque A sume 1 y los otros 0. Decide el Elo: C, B, A.
  const t = torneo("suizo", ["C", "B", "A", "X", "Y", "Z"], [
    ["A-B 1-0", "C-X 1-0"], ["A-X 1-0", "B-Y 1-0", "C-Z ="], ["Y-A 1-0", "B-Z 1-0", "C-X ="],
  ]);
  igual("los tres tienen 2 puntos", ["A", "B", "C"].map((id) => T.puntos(t, id)), [2, 2, 2]);
  igual("nadie queda solo arriba: comparten puesto", orden(t, ["DE"]).split(" ").slice(0, 3), ["C:1", "B:1", "A:1"]);
  igual("decide el que sigue, no la suma del encuentro directo", orden(t, ["DE", "RTNG"]).split(" ").slice(0, 3), ["C:1", "B:2", "A:3"]);
  const g = D.explicar(t, "A", "DE", ["DE", "RTNG"]);
  igual("explicar() lo dice: suma 1 pero no decide", [g.total, /no decide nada/.test(g.nota), g.orden.length], [1, true, 1]);
}

console.log("=== 6.1.1: las incomparecencias ===");
{
  const rondas = [["A-B +-", "C-D 1-0"], ["B-C 1-0", "D-A 1-0"], ["A-C =", "B-D ="]];
  // A 1½ (1 por incomparecencia), B 1½, C 1½, D 1½.
  const s = torneo("suizo", ["A", "B", "C", "D"], rondas);
  igual("en un suizo no cuenta: A y B «no jugaron»", D.sumasEncuentroDirecto(s, ["A", "B"]), { s: { A: 0, B: 0 }, faltan: { A: 1, B: 1 } });
  const r = torneo("todos", ["A", "B", "C", "D"], rondas);
  igual("en todos contra todos cuenta como una partida (15.2)", D.sumasEncuentroDirecto(r, ["A", "B"]), { s: { A: 1, B: 0 }, faltan: { A: 0, B: 0 } });
}

console.log("=== 6.1.2: dos que se enfrentaron más de una vez ===");
{
  // Doble vuelta de tres. A y B terminan con 2½: entre ellos, A ganó una y
  // empató la otra: cuenta el promedio (¾ y ¼), no la suma (1½ y ½).
  const t = torneo("todos", ["A", "B", "C"], [
    ["A-B 1-0"], ["B-C 1-0"], ["C-A 1-0"], ["B-A ="], ["C-B 0-1"], ["A-C 1-0"],
  ], { dobleVuelta: true });
  igual("A y B tienen 2½", [T.puntos(t, "A"), T.puntos(t, "B")], [2.5, 2.5]);
  igual("el promedio de las dos partidas", [valor(t, ["DE"], "DE").A, valor(t, ["DE"], "DE").B], [0.75, 0.25]);
  igual("A va primero", orden(t, ["DE"]), "A:1 B:2 C:3");
}

console.log("=== 4.2: solo al subgrupo que sigue empatado ===");
{
  // A, B y C con 2 puntos y en círculo (A ganó a B, B a C, C a A): entre los
  // tres, 1 cada uno. Pero antes va «victorias»: A y B tienen 2, C tiene 1.
  // El encuentro directo se aplica solo entre A y B, y A le ganó a B.
  const t = torneo("suizo", ["A", "B", "C", "D1", "D2", "X1", "X2", "Y1", "Y2"], [
    ["A-B 1-0", "C-D1 ="], ["B-C 1-0", "A-X1 1-0"], ["C-A 1-0", "B-X2 1-0"], ["Y1-A 1-0", "Y2-B 1-0", "C-D2 ="],
  ]);
  igual("los tres tienen 2 puntos", ["A", "B", "C"].map((id) => T.puntos(t, id)), [2, 2, 2]);
  igual("con el encuentro directo primero, el círculo no se rompe", orden(t, ["DE"]).split(" ").slice(0, 3), ["A:1", "B:1", "C:1"]);
  igual("después de «victorias», se aplica entre A y B", orden(t, ["WIN", "DE"]).split(" ").slice(0, 3), ["A:1", "B:2", "C:3"]);
  const v = valor(t, ["WIN", "DE"], "DE");
  igual("y la columna muestra lo de ese subgrupo (C no llegó a usarlo)", [v.A, v.B, v.C], [1, 0, 0]);
  const g = D.explicar(t, "A", "DE", ["WIN", "DE"]);
  igual("explicar(): contra B cuenta, contra C ya no", g.filas.filter((f) => ["B", "C"].includes(f.rivalId)).map((f) => f.rivalId + (f.incluido ? "+" : "-")), ["B+", "C-"]);
}

console.log("=== El Aula de Arbitraje usa la misma copia ===");
{
  const t = torneo("suizo", ["A", "B", "C", "D", "W", "X", "Y", "Z"], [
    ["A-B 1-0", "C-D ="], ["A-C =", "B-D 1-0"], ["A-D =", "B-C 1-0"],
    ["X-A 1-0", "Y-B 1-0", "C-Z 1-0", "D-W 1-0"],
  ]);
  igual("AulaDesempates.encuentroDirecto()", AD.encuentroDirecto(t, ["A", "B", "C", "D"]), [["A"], ["B"], ["C", "D"]]);
  igual("AulaDesempates.desempatar() ordena igual que la clasificación", AD.desempatar(t, ["A", "B", "C", "D"], ["DE"]).orden, [["A"], ["B"], ["C", "D"]]);
}

console.log("=== 13.3.1: en equipos, primero los puntos de encuentro y después los de tablero ===");
{
  let n = 0;
  const id = () => "e" + (++n);
  const equipo = (nombre) => E.armarEquipos([1, 2, 3, 4].map((k) => ({ id: id(), nombre: nombre + k, institucion: nombre, elo: 0, categoria: "C" })), id)[0];
  const t = T.nuevo({ tipo: "equipos", tableros: 4, sistema: "todos", puntos: Object.assign({}, E.PUNTOS_EQUIPOS), desempates: ["DE"],
    jugadores: [equipo("Uno"), equipo("Dos"), equipo("Tres")] });
  const [U, Do, Tr] = t.jugadores;
  const enc = (b, nn, rs) => { const x = E.prepararMesa(t, { b: b.id, n: nn.id, r: null }); x.alineacion.n = E.alineacionPorOmision(t, nn.id); rs.forEach((r, k) => { x.partidas[k].r = r; }); x.r = E.resultadoEncuentro(t, x); return x; };
  // En círculo: Uno gana a Dos 4–0, Dos a Tres 3–1, Tres a Uno 2½–1½. En
  // puntos de encuentro, 2 cada uno; en los de tablero de esos encuentros,
  // Uno 5½, Tres 3½, Dos 3.
  t.rondas.push({ ausencias: {}, mesas: [enc(U, Do, ["1-0", "0-1", "1-0", "0-1"])] });
  t.rondas.push({ ausencias: {}, mesas: [enc(Do, Tr, ["1-0", "0-1", "1-0", "1-0"])] });
  t.rondas.push({ ausencias: {}, mesas: [enc(Tr, U, ["1-0", "0-1", "=", "1-0"])] });
  igual("los tres encuentros", t.rondas.map((r) => { const p = E.puntosDelEncuentro(t, r.mesas[0]); return p.b + "-" + p.n; }), ["4-0", "3-1", "2.5-1.5"]);
  igual("2 puntos de encuentro cada uno", [U, Do, Tr].map((e) => T.puntos(t, e.id)), [2, 2, 2]);
  const nombre = (f) => t.jugadores.find((e) => e.id === f.id).nombre + ":" + f.puesto;
  igual("deciden los puntos de tablero de esos encuentros", E.clasificacion(t, ["DE"]).map(nombre), ["Uno:1", "Tres:2", "Dos:3"]);
}

console.log(fallos ? `\n${fallos} fallo(s).` : "\nTodo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
