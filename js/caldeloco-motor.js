/* Las reglas de Caldeloco (caldeloco.html), sin DOM.
 *
 * Caldeloco es ajedrez en un tablero de 16×16 (columnas a–p, filas 1–16) con
 * DOS juegos completos por bando, uno al lado del otro: cada bando tiene dos
 * reyes, el izquierdo (e1 / e16) y el derecho (m1 / m16). Para ganar hay que
 * derribar a los dos reyes del rival.
 *
 * El jaque, con dos reyes: las jugadas legales son las que dejan la MENOR
 * cantidad posible de reyes propios en jaque. Con un solo rey es el ajedrez de
 * siempre (salir del jaque es obligatorio). Si no hay forma de salvarlos a
 * todos, se juega igual y el rey que quede en jaque se puede capturar: ese rey
 * cae, y la partida sigue mientras quede uno.
 *
 * Cada rey se enroca con las torres de su propio juego (a/h el izquierdo, i/p
 * el derecho), con las reglas de siempre. El peón avanza dos desde su fila,
 * come al paso y corona en la última.
 *
 * La posición: { b, turno, ap, cap, ult }. b es b[fila][columna], 0..15, con
 * la fila 0 = la fila 1 del tablero; cada pieza es { t, c, m, id }: tipo
 * (k q r b n p), color ("w" / "b"), si ya se movió y, en los reyes,
 * "izquierdo" / "derecho". ap es la casilla del al paso ({ r, c }) o null.
 *
 * Se comprueba contra chess.js en herramientas/verificar-caldeloco.js: en una
 * esquina de 8×8 del tablero, con un rey por bando, las jugadas son las de
 * chess.js.
 */
(function (raiz) {
  "use strict";
  const COLUMNAS = "abcdefghijklmnop";
  const N = 16;
  const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  const SALTOS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const RECTAS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const DIAGONALES = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const TODAS = RECTAS.concat(DIAGONALES);
  const otro = (c) => (c === "w" ? "b" : "w");
  const dentro = (r, c) => r >= 0 && r < N && c >= 0 && c < N;
  const nombre = (r, c) => COLUMNAS[c] + (r + 1);

  function leerCasilla(sq) {
    const m = /^([a-p])(1[0-6]|[1-9])$/.exec(String(sq || "").toLowerCase());
    return m ? { r: Number(m[2]) - 1, c: COLUMNAS.indexOf(m[1]) } : null;
  }
  function vacio() { const b = []; for (let r = 0; r < N; r++) b.push(new Array(N).fill(null)); return b; }

  function inicial() {
    const b = vacio(), fila = "rnbqkbnrrnbqkbnr";
    for (let c = 0; c < N; c++) {
      b[0][c] = { t: fila[c], c: "w", m: false };
      b[1][c] = { t: "p", c: "w", m: false };
      b[14][c] = { t: "p", c: "b", m: false };
      b[15][c] = { t: fila[c], c: "b", m: false };
    }
    for (const r of [0, 15]) { b[r][4].id = "izquierdo"; b[r][12].id = "derecho"; }
    return { b, turno: "w", ap: null, cap: null, ult: null };
  }

  // ¿Alguna pieza de `por` ataca la casilla (r, c)?
  function atacada(b, r, c, por) {
    const pr = por === "w" ? r - 1 : r + 1;
    for (const dc of [-1, 1]) { const p = dentro(pr, c + dc) && b[pr][c + dc]; if (p && p.c === por && p.t === "p") return true; }
    for (const [dr, dc] of SALTOS) { const p = dentro(r + dr, c + dc) && b[r + dr][c + dc]; if (p && p.c === por && p.t === "n") return true; }
    for (const [dr, dc] of TODAS) { const p = dentro(r + dr, c + dc) && b[r + dr][c + dc]; if (p && p.c === por && p.t === "k") return true; }
    for (const [dirs, t] of [[RECTAS, "r"], [DIAGONALES, "b"]]) {
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (dentro(rr, cc)) {
          const p = b[rr][cc];
          if (p) { if (p.c === por && (p.t === t || p.t === "q")) return true; break; }
          rr += dr; cc += dc;
        }
      }
    }
    return false;
  }

  function reyes(b, color) {
    const out = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const p = b[r][c]; if (p && p.t === "k" && p.c === color) out.push({ r, c, id: p.id }); }
    return out;
  }
  const enJaque = (pos, color) => reyes(pos.b, color).filter((k) => atacada(pos.b, k.r, k.c, otro(color)));

  // Las jugadas sin mirar el jaque (salvo el enroque, que nunca pasa por jaque).
  function seudo(pos) {
    const { b, turno: yo } = pos, out = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const p = b[r][c];
      if (!p || p.c !== yo) continue;
      const agregar = (tr, tc, extra) => out.push(Object.assign({ fr: r, fc: c, tr, tc }, extra));
      if (p.t === "p") {
        const d = yo === "w" ? 1 : -1, fin = yo === "w" ? N - 1 : 0, r1 = r + d;
        const empujar = (tr, tc, extra) => {
          if (tr === fin) for (const pr of "qrbn") agregar(tr, tc, Object.assign({ promo: pr }, extra));
          else agregar(tr, tc, extra);
        };
        if (dentro(r1, c) && !b[r1][c]) {
          empujar(r1, c);
          if (r === (yo === "w" ? 1 : N - 2) && !b[r + 2 * d][c]) agregar(r + 2 * d, c, { doble: true });
        }
        for (const dc of [-1, 1]) {
          const tc = c + dc;
          if (!dentro(r1, tc)) continue;
          const t = b[r1][tc];
          if (t && t.c !== yo) empujar(r1, tc);
          else if (!t && pos.ap && pos.ap.r === r1 && pos.ap.c === tc) agregar(r1, tc, { alPaso: true });
        }
      } else if (p.t === "n" || p.t === "k") {
        for (const [dr, dc] of p.t === "n" ? SALTOS : TODAS) {
          const tr = r + dr, tc = c + dc;
          if (!dentro(tr, tc)) continue;
          const t = b[tr][tc];
          if (!t || t.c !== yo) agregar(tr, tc);
        }
        if (p.t === "k" && !p.m && p.id && !atacada(b, r, c, otro(yo))) {
          const base = p.id === "izquierdo" ? 0 : 8;
          if (c === base + 4) {
            const corta = b[r][base + 7];
            if (corta && corta.t === "r" && corta.c === yo && !corta.m && !b[r][base + 5] && !b[r][base + 6]
                && !atacada(b, r, base + 5, otro(yo)) && !atacada(b, r, base + 6, otro(yo))) agregar(r, base + 6, { enroque: [base + 7, base + 5] });
            const larga = b[r][base];
            if (larga && larga.t === "r" && larga.c === yo && !larga.m && !b[r][base + 1] && !b[r][base + 2] && !b[r][base + 3]
                && !atacada(b, r, base + 3, otro(yo)) && !atacada(b, r, base + 2, otro(yo))) agregar(r, base + 2, { enroque: [base, base + 3] });
          }
        }
      } else {
        for (const [dr, dc] of p.t === "r" ? RECTAS : p.t === "b" ? DIAGONALES : TODAS) {
          let tr = r + dr, tc = c + dc;
          while (dentro(tr, tc)) {
            const t = b[tr][tc];
            if (t) { if (t.c !== yo) agregar(tr, tc); break; }
            agregar(tr, tc);
            tr += dr; tc += dc;
          }
        }
      }
    }
    return out;
  }

  function aplicar(pos, j) {
    const b = pos.b.map((f) => f.slice()), p = b[j.fr][j.fc];
    let cap = b[j.tr][j.tc];
    b[j.fr][j.fc] = null;
    if (j.alPaso) { cap = b[j.fr][j.tc]; b[j.fr][j.tc] = null; }
    b[j.tr][j.tc] = j.promo ? { t: j.promo, c: p.c, m: true } : Object.assign({}, p, { m: true });
    if (j.enroque) {
      const torre = b[j.tr][j.enroque[0]];
      b[j.tr][j.enroque[0]] = null;
      b[j.tr][j.enroque[1]] = Object.assign({}, torre, { m: true });
    }
    return { b, turno: otro(pos.turno), ap: j.doble ? { r: (j.fr + j.tr) / 2, c: j.fc } : null, cap: cap || null, ult: j };
  }

  /* Las legales: las que dejan la menor cantidad de reyes propios en jaque.
     Derribar al último rey del rival siempre se puede: la partida termina ahí. */
  function legales(pos) {
    const yo = pos.turno;
    let menor = Infinity, out = [];
    for (const j of seudo(pos)) {
      const tras = aplicar(pos, j);
      const n = reyes(tras.b, otro(yo)).length === 0 ? 0 : enJaque(tras, yo).length;
      if (n < menor) { menor = n; out = [j]; } else if (n === menor) out.push(j);
    }
    return { jugadas: out, forzado: out.length ? menor : 0 };
  }

  /* Cómo está la partida para quien le toca. */
  function estado(pos) {
    const yo = pos.turno;
    if (!reyes(pos.b, yo).length) return { fin: true, gana: otro(yo), motivo: "cayeron los dos reyes " + (yo === "w" ? "blancos" : "negros") };
    const L = legales(pos);
    if (!L.jugadas.length) return { fin: true, gana: null, motivo: (yo === "w" ? "las blancas" : "las negras") + " no tienen ninguna jugada" };
    let soloReyes = true;
    for (const f of pos.b) for (const p of f) if (p && p.t !== "k") soloReyes = false;
    if (soloReyes) return { fin: true, gana: null, motivo: "solo quedan reyes en el tablero" };
    return { fin: false, jugadas: L.jugadas, forzado: L.forzado, enJaque: enJaque(pos, yo) };
  }

  const LETRA = { k: "R", q: "D", r: "T", b: "A", n: "C", p: "" };
  const NOMBRE = { k: "rey", q: "dama", r: "torre", b: "alfil", n: "caballo", p: "peón" };
  // La jugada en la planilla: «Cg1–f3», «e2–e4», «Dd1×h5», «e15–e16=D», «O-O m1–o1».
  function nota(pos, j, tras) {
    const p = pos.b[j.fr][j.fc];
    let t = j.enroque ? (Math.abs(j.tc - j.fc) === 2 && j.tc > j.fc ? "O-O " : "O-O-O ") + nombre(j.fr, j.fc) + "–" + nombre(j.tr, j.tc)
      : LETRA[p.t] + nombre(j.fr, j.fc) + (tras.cap ? "×" : "–") + nombre(j.tr, j.tc) + (j.promo ? "=" + LETRA[j.promo] : "");
    if (tras.cap && tras.cap.t === "k") t += " (cae un rey)";
    else if (enJaque(tras, tras.turno).length) t += "+";
    return t;
  }

  /* Una jugada escrita: dos casillas («e2 e4», «e2e4», «m1-o1») y, si corona,
     la pieza al final («e15 e16 D», «=C»). Devuelve { desde, hasta, promo }. */
  function leerJugada(texto) {
    const m = String(texto || "").toLowerCase().match(/([a-p])\s*(1[0-6]|[1-9])\D*?([a-p])\s*(1[0-6]|[1-9])\s*=?\s*([dtacqrbn])?\s*$/);
    if (!m) return null;
    const pieza = m[5] ? { d: "q", t: "r", a: "b", c: "n", q: "q", r: "r", b: "b", n: "n" }[m[5]] : null;
    return { desde: { r: Number(m[2]) - 1, c: COLUMNAS.indexOf(m[1]) }, hasta: { r: Number(m[4]) - 1, c: COLUMNAS.indexOf(m[3]) }, promo: pieza };
  }

  /* La computadora: mira su jugada y la mejor captura que le queda al rival
     después (si la casilla está defendida, le descuenta la pieza que captura).
     Prefiere enrocar, desarrollar y avanzar peones; nunca regala un rey si
     puede evitarlo. `azar` es Math.random o uno con semilla. */
  function jugadaDeLaComputadora(pos, azar) {
    azar = azar || Math.random;
    const yo = pos.turno, { jugadas } = legales(pos);
    let mejor = null, puntos = -Infinity;
    for (const j of jugadas) {
      if (j.promo && j.promo !== "q") continue;
      const tras = aplicar(pos, j), p = pos.b[j.fr][j.fc];
      let s = (tras.cap ? VALOR[tras.cap.t] : 0) + (j.promo ? VALOR[j.promo] - 1 : 0);
      if (tras.cap && tras.cap.t === "k" && !reyes(tras.b, otro(yo)).length) s += 1e6;
      const misReyes = reyes(tras.b, yo).length;
      let peor = 0;
      for (const r of seudo(tras)) {
        const v = r.alPaso ? { t: "p" } : tras.b[r.tr][r.tc];
        if (!v) continue;
        let neto = VALOR[v.t];
        if (v.t === "k" && misReyes === 1) neto = 1e5;
        else if (atacada(tras.b, r.tr, r.tc, yo)) neto -= VALOR[tras.b[r.fr][r.fc].t];
        if (neto > peor) peor = neto;
      }
      s -= peor * 0.9;
      if (enJaque(tras, otro(yo)).length) s += 0.25;
      if (p.t === "p") s += 0.04 * (yo === "w" ? j.tr - j.fr : j.fr - j.tr);
      if ((p.t === "n" || p.t === "b") && !p.m) s += 0.15;
      if (j.enroque) s += 0.3;
      s += azar() * 0.06;
      if (s > puntos) { puntos = s; mejor = j; }
    }
    return mejor;
  }

  const api = { COLUMNAS, N, NOMBRE, LETRA, VALOR, inicial, vacio, atacada, reyes, enJaque, seudo, aplicar, legales, estado, nota, nombre, leerCasilla, leerJugada, jugadaDeLaComputadora, otro };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.Caldeloco = api;
})(typeof window !== "undefined" ? window : this);

/*! rev bfb5bbb0d2d82f9f */
