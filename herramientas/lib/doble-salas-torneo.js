/* Un Supabase de mentira para las salas de torneos (tabla salas_torneo), que
 * usan verificar-transmision.js y verificar-salas-torneo.js.
 *
 * Se sirve EN LUGAR de js/supabase-client.js (ctx.route) y deja un window.sb
 * que se porta como la base de verdad en lo que importa acá:
 *   - la RLS: sin ser admin se ven solo las visibles, y escribir no toca
 *     ninguna fila (update/delete) o da 42501 (insert), igual que PostgREST;
 *   - los check de la tabla y de interno.enlaces_de_sala_validos: una clave
 *     mala, un enlace que no es https o una clave repetida (23505) se
 *     rechazan, así que la prueba nota si el formulario deja pasar algo;
 *   - los filtros se aplican en el RESOLVER (then), no al encadenar.
 * Lo que la página escribe queda en window.__escrituras, y
 * window.__quitarAdmin() le quita el permiso a la cuenta a mitad de camino.
 *
 *   dobleSalas({ salas, admin, licencia, falla, oficial })  → el texto del script
 *     licencia: una cuenta que NO administra pero tiene la licencia de las
 *       herramientas de arbitraje (tengo_herramienta da true; soy_admin,
 *       false), como quien usa Pareo para DGT sin administrar.
 *     falla: true hace que leer salas_torneo dé error.
 *     quiniela: { rondas, participantes } — la Edge Function quiniela, con
 *       las mismas reglas y mensajes que la base (quiniela_unirse,
 *       quiniela_pronosticar): correo repetido, consentimiento, partida
 *       cerrada. Lo que la página le pide queda en window.__quiniela.
 *       participantes: [{ nombre, correo, token, pronosticos: {partida: «1-0»} }]
 *       rondas: [{ id, nombre, cierra_en, partidas: [{ id, mesa, blancas,
 *       negras, resultado, cerrada }] }]
 *     oficial: lo que contesta la Edge Function pizarra-torneo, por clave
 *       ({ utn: { pizarras: [...] } }); una clave sin respuesta da error,
 *       como la función caída.
 * Cualquier otra tabla contesta vacío (el panel de admin lee varias al
 * arrancar); profiles contesta la cuenta de quien mira.
 */
function dobleSalas(opciones) {
  const o = opciones || {};
  return `
(function () {
  let ADMIN = ${JSON.stringify(!!o.admin)};
  const FALLA = ${JSON.stringify(!!o.falla)};
  const LICENCIA = ${JSON.stringify(!!o.licencia)};
  const USUARIO = ADMIN ? { id: "u-admin", is_admin: true, full_name: "Quien Administra", email: "admin@x.cr", role: "profesor" }
    : LICENCIA ? { id: "u-arbitro", is_admin: false, full_name: "Quien Arbitra", email: "arbitro@x.cr", role: "profesor" } : null;
  let salas = ${JSON.stringify(o.salas || [])};
  const OFICIAL = ${JSON.stringify(o.oficial || {})};
  const Q = ${JSON.stringify(o.quiniela || null)};
  window.__quiniela = [];
  let serieToken = 1;
  function tablaQuiniela() {
    const resultados = {};
    Q.rondas.forEach((r) => r.partidas.forEach((p) => { resultados[p.id] = p.resultado; }));
    const filas = Q.participantes.map((x) => {
      const ps = Object.entries(x.pronosticos || {});
      return { nombre: x.nombre, correo: x.correo,
        aciertos: ps.filter(([id, v]) => resultados[id] && resultados[id] === v).length,
        resueltos: ps.filter(([id]) => resultados[id]).length, pronosticos: ps.length };
    }).sort((a, b) => b.aciertos - a.aciertos || a.nombre.localeCompare(b.nombre));
    filas.forEach((f, i) => { f.puesto = i > 0 && f.aciertos === filas[i - 1].aciertos ? filas[i - 1].puesto : i + 1; });
    return filas;
  }
  function quiniela(b) {
    window.__quiniela.push(JSON.parse(JSON.stringify(b)));
    const yo = Q.participantes.find((x) => x.token && x.token === b.token);
    if (b.accion === "estado") {
      return { rondas: Q.rondas, yo: yo ? { nombre: yo.nombre, pronosticos: Object.assign({}, yo.pronosticos) } : null,
        // Como la Edge Function: la tabla pública va sin correo.
        tabla: tablaQuiniela().map((f) => ({ puesto: f.puesto, nombre: f.nombre, aciertos: f.aciertos, resueltos: f.resueltos, pronosticos: f.pronosticos })) };
    }
    if (b.accion === "unirse") {
      const nombre = String(b.nombre || "").trim(), correo = String(b.correo || "").trim().toLowerCase();
      if (nombre.length < 2 || nombre.length > 60) return { error: "Escribe tu nombre (de 2 a 60 letras)." };
      if (!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(correo)) return { error: "Revisa el correo: tiene que ser como nombre@ejemplo.com." };
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(b.privacidad || "")) return { error: "Para participar tienes que aceptar la Política de privacidad." };
      if (Q.participantes.some((x) => x.correo.toLowerCase() === correo)) return { error: "Ese correo ya está anotado en esta quiniela. Tus pronósticos se cambian desde el navegador donde te anotaste." };
      const token = "token-de-prueba-" + (serieToken++);
      Q.participantes.push({ nombre, correo, token, pronosticos: {} });
      return { token, nombre };
    }
    if (b.accion === "pronosticar") {
      if (!yo) return { error: "No te encontramos en esta quiniela. Anótate de nuevo con tu nombre y tu correo." };
      if (!["1-0", "½-½", "0-1"].includes(b.pronostico)) return { error: "Ese pronóstico no existe." };
      let partida = null;
      Q.rondas.forEach((r) => r.partidas.forEach((p) => { if (p.id === b.partida) partida = p; }));
      if (!partida) return { error: "Esa partida no es de esta sala." };
      if (partida.cerrada || partida.resultado) return { error: "Esa partida ya empezó: los pronósticos se cerraron." };
      yo.pronosticos[b.partida] = b.pronostico;
      return { ok: true };
    }
    return { error: "Acción desconocida." };
  }
  window.__pedidosPizarra = [];
  let serie = 100;
  window.__escrituras = [];

  const CLAVE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  const URL_OK = /^https:\\/\\/[A-Za-z0-9.-]+(:[0-9]+)?(\\/[^\\s"<>]*)?$/;
  function problema(s) {
    if (!CLAVE.test(s.clave || "") || s.clave.length > 40) return "clave";
    if (!s.nombre || s.nombre.trim().length < 2) return "nombre";
    if (!["lichess", "enlaces"].includes(s.tipo)) return "tipo";
    if (s.lichess_id != null && !/^[A-Za-z0-9]{8}$/.test(s.lichess_id)) return "lichess_id";
    if (s.tipo === "lichess" && !s.lichess_id) return "lichess_con_id";
    const e = s.enlaces || [];
    if (!Array.isArray(e) || e.length > 6) return "enlaces";
    if (s.tipo === "enlaces" && !e.length) return "enlaces_con_alguno";
    if (s.video_url != null && (s.video_url.length > 300 || !/^https:\\/\\/((www|m)\\.)?(youtube\\.com|youtu\\.be|twitch\\.tv)\\/[^\\s"<>]*$/.test(s.video_url))) return "video_url";
    // La misma lista que la restricción de salas_torneo.tema (escrita aparte a
    // propósito: si js/escenarios-sala.js suma uno y la base no, esto lo rechaza).
    if (s.tema != null && !["cine", "teatro", "salon", "estadio", "club", "planetario", "arcade"].includes(s.tema)) return "tema";
    const pz = s.pizarras || [];
    if (!Array.isArray(pz) || pz.length > 4) return "pizarras";
    for (const x of pz) {
      if (!x || typeof x !== "object" || Object.keys(x).length !== 2) return "pizarra";
      if (!/^\\S.{0,39}$/.test(x.titulo || "") || !/^https:\\/\\/(s[0-9]{1,2}\\.)?chess-results\\.com\\/tnr[0-9]{1,9}\\.aspx(\\?[^\\s"<>]*)?$/.test(x.url || "") || x.url.length > 400) return "pizarra";
    }
    for (const x of e) {
      if (!x || typeof x !== "object" || Object.keys(x).length !== 2) return "enlace";
      if (!/^\\S.{0,59}$/.test(x.texto || "") || !URL_OK.test(x.url || "") || x.url.length > 500) return "enlace";
    }
    return null;
  }
  const error = (code, message) => ({ data: null, error: { code, message } });

  function orden(a, b) { return (a.orden - b.orden) || a.nombre.localeCompare(b.nombre); }
  // El orden que pide la consulta, como PostgREST: las columnas en el orden en
  // que se encadenaron. Sin order(), el de siempre.
  function ordenar(filas, pedido) {
    if (!pedido.length) return filas.sort(orden);
    return filas.sort((a, b) => {
      for (const [col, asc] of pedido) {
        const x = a[col], y = b[col];
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x == null ? "" : x).localeCompare(String(y == null ? "" : y));
        if (c) return asc ? c : -c;
      }
      return 0;
    });
  }

  function consulta(tabla, params) {
    const q = { tabla, op: "select", filtros: [], orden: [], unica: false, devolver: false, datos: null, params: params || null };
    const b = {
      select() { if (q.op !== "select") q.devolver = true; return b; },
      insert(d) { q.op = "insert"; q.datos = d; return b; },
      update(d) { q.op = "update"; q.datos = d; return b; },
      delete() { q.op = "delete"; return b; },
      eq(col, val) { q.filtros.push([col, val]); return b; },
      in() { return b; }, neq() { return b; }, is() { return b; }, or() { return b; }, gte() { return b; }, lte() { return b; },
      order(col, o) { q.orden.push([col, !(o && o.ascending === false)]); return b; }, range() { return b; }, limit() { return b; },
      single() { q.unica = true; return b; },
      maybeSingle() { q.unica = true; return b; },
      then(res, rej) { return Promise.resolve(resolver(q)).then(res, rej); },
    };
    return b;
  }

  function pasa(fila, filtros) { return filtros.every(([c, v]) => String(fila[c]) === String(v)); }

  // Los avisos de la organización (sala_anuncios): los escriben solo las dos
  // funciones, que validan que quien llama administra (como la base); se leen
  // los vigentes de las salas visibles.
  let ANUNCIOS = [], serieAnuncio = 1;
  function resolverAnuncios(q) {
    const p = q.params || {};
    if (q.tabla === "rpc:sala_anuncio_publicar") {
      if (!ADMIN) return error("42501", "Solo quien administra puede publicar avisos.");
      const texto = String(p.p_texto || "").trim(), en = p.p_texto_en == null ? null : String(p.p_texto_en).trim();
      if (texto.length < 3 || texto.length > 280 || (en !== null && (en.length < 3 || en.length > 280))) return error("23514", "check texto");
      if (!(p.p_horas >= 1 && p.p_horas <= 72)) return error("22023", "El aviso dura de 1 a 72 horas.");
      if (!salas.some((s) => s.clave === p.p_sala && s.visible)) return error("22023", "Esa sala no existe o no está publicada.");
      const ahora = Date.now();
      ANUNCIOS.push({ id: serieAnuncio, sala: p.p_sala, texto, texto_en: en || null, creado: new Date(ahora).toISOString(), hasta: new Date(ahora + p.p_horas * 3600000).toISOString() });
      window.__escrituras.push({ op: "rpc", nombre: "sala_anuncio_publicar", params: p });
      return { data: serieAnuncio++, error: null };
    }
    if (q.tabla === "rpc:sala_anuncio_quitar") {
      if (!ADMIN) return error("42501", "Solo quien administra puede quitar avisos.");
      ANUNCIOS = ANUNCIOS.filter((a) => a.id !== p.p_id);
      window.__escrituras.push({ op: "rpc", nombre: "sala_anuncio_quitar", params: p });
      return { data: null, error: null };
    }
    const filas = ANUNCIOS.filter((a) => salas.some((s) => s.clave === a.sala && s.visible) && pasa(a, q.filtros)).slice().reverse();
    return { data: filas, error: null };
  }

  function resolver(q) {
    if (q.tabla === "sala_anuncios" || /^rpc:sala_anuncio_/.test(q.tabla)) return resolverAnuncios(q);
    if (q.tabla === "rpc:soy_admin") return { data: ADMIN, error: null };
    if (q.tabla === "rpc:tengo_herramienta") return { data: ADMIN || LICENCIA, error: null };
    if (q.tabla === "rpc:quiniela_tabla") {
      // SECURITY INVOKER con RLS de solo admin: sin admin, vacía.
      return { data: ADMIN && Q ? tablaQuiniela() : [], error: null };
    }
    if (q.tabla === "profiles") {
      const filas = USUARIO ? [USUARIO].filter((f) => pasa(f, q.filtros)) : [];
      return { data: q.unica ? (filas[0] || null) : filas, error: null };
    }
    if (q.tabla !== "salas_torneo") return { data: q.unica ? null : [], error: null };
    if (q.op === "select") {
      if (FALLA) return error("PGRST000", "caída de prueba");
      const filas = ordenar(salas.filter((s) => (ADMIN || s.visible) && pasa(s, q.filtros)), q.orden).map((s) => ({ ...s }));
      return { data: q.unica ? (filas[0] || null) : filas, error: null };
    }
    if (q.op === "insert") {
      if (!ADMIN) return error("42501", "new row violates row-level security policy");
      const nuevas = (Array.isArray(q.datos) ? q.datos : [q.datos]).map((d) => ({ visible: true, orden: 0, descripcion: "", emoji: "🏆", enlaces: [], pizarras: [], video_url: null, quiniela: false, tema: "cine", lichess_id: null, ...d, id: "s-" + (serie++), created_at: new Date(Date.now() + serie).toISOString() }));
      for (const n of nuevas) {
        const p = problema(n); if (p) return error("23514", "check " + p);
        if (salas.some((s) => s.clave === n.clave)) return error("23505", "duplicate key salas_torneo_clave_key");
      }
      salas = salas.concat(nuevas);
      window.__escrituras.push({ op: "insert", datos: q.datos });
      return { data: q.devolver ? nuevas.map((n) => ({ id: n.id })) : null, error: null };
    }
    if (q.op === "update") {
      const tocadas = ADMIN ? salas.filter((s) => pasa(s, q.filtros)) : [];
      for (const s of tocadas) {
        const n = { ...s, ...q.datos };
        const p = problema(n); if (p) return error("23514", "check " + p);
        if (salas.some((x) => x.id !== s.id && x.clave === n.clave)) return error("23505", "duplicate key salas_torneo_clave_key");
      }
      salas = salas.map((s) => tocadas.includes(s) ? { ...s, ...q.datos } : s);
      window.__escrituras.push({ op: "update", datos: q.datos, filtros: q.filtros, filas: tocadas.length });
      return { data: q.devolver ? tocadas.map((s) => ({ id: s.id })) : null, error: null };
    }
    if (q.op === "delete") {
      const borradas = ADMIN ? salas.filter((s) => pasa(s, q.filtros)) : [];
      salas = salas.filter((s) => !borradas.includes(s));
      window.__escrituras.push({ op: "delete", filtros: q.filtros, filas: borradas.length });
      return { data: null, error: null };
    }
  }

  window.__salas = () => salas;
  window.__anuncios = () => ANUNCIOS;
  // Como si a la cuenta le quitaran la administración con el panel abierto:
  // la página sigue igual, pero la RLS ya no deja escribir.
  window.__quitarAdmin = () => { ADMIN = false; };
  window.SUPABASE_URL = "https://ejemplo.supabase.co";
  window.SUPABASE_ANON_KEY = "clave-de-mentira";
  window.sb = {
    auth: {
      getSession: () => Promise.resolve({ data: { session: USUARIO ? { user: { id: USUARIO.id }, access_token: "token-de-mentira" } : null } }),
      getUser: () => Promise.resolve({ data: { user: USUARIO ? { id: USUARIO.id } : null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: () => Promise.resolve({}),
    },
    from: (t) => consulta(t),
    rpc: (n, params) => consulta("rpc:" + n, params),
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: () => {},
    functions: {
      invoke: (nombre, opciones) => {
        const clave = opciones && opciones.body && opciones.body.clave;
        window.__pedidosPizarra.push(clave);
        if (nombre === "quiniela") {
          if (!Q) return Promise.resolve({ data: null, error: { message: "sin quiniela", context: { json: () => Promise.resolve({ error: "La quiniela de esta sala no está abierta." }) } } });
          return Promise.resolve({ data: quiniela(opciones.body), error: null });
        }
        if (nombre !== "pizarra-torneo" || !OFICIAL[clave]) return Promise.resolve({ data: null, error: { message: "función caída de prueba" } });
        return Promise.resolve({ data: OFICIAL[clave], error: null });
      },
    },
  };
})();
`;
}

// Las salas con las que arrancan las pruebas: las dos de verdad y una oculta.
// CENFOTEC y UTN se crearon en el mismo instante (como en la base): las
// desempata su `orden`.
const SALAS = [
  { id: "s-1", clave: "cenfotec", nombre: "Desafío Mentes Maestras CENFOTEC 2026", descripcion: "Las partidas del torneo de CENFOTEC.",
    emoji: "🎓", tipo: "lichess", lichess_id: "s7NfNv6H", visible: true, orden: 1, pizarras: [], created_at: "2026-09-27T04:38:56.342Z",
    enlaces: [{ texto: "Verlo directo en Lichess", url: "https://lichess.org/broadcast/desafio-mentes-maestras-cenfotec-2026/s7NfNv6H" }] },
  { id: "s-2", clave: "utn", nombre: "Torneo UTN 2026", descripcion: "Se transmite en idchess.", emoji: "🎓", tipo: "enlaces", lichess_id: null, visible: true, orden: 2, pizarras: [], created_at: "2026-09-27T04:38:56.342Z",
    enlaces: [{ texto: "Partida masculina", url: "https://media.idchess.com/en/tournaments/kYfhVJ/utn-2026/desk/eyJpZCI6OTY1OTU2LCJwYXNzd29yZCI6bnVsbH0=" },
              { texto: "Partida femenina", url: "https://media.idchess.com/en/tournaments/b0fhVJ/utn-2026/desk/eyJpZCI6OTY1OTYxLCJwYXNzd29yZCI6bnVsbH0=" }] },
  { id: "s-3", clave: "copa-secreta", nombre: "Copa en preparación", descripcion: "", emoji: "🏆", tipo: "lichess", lichess_id: "Abcd1234", visible: false, orden: 3, enlaces: [], pizarras: [], created_at: "2026-09-27T05:34:12.810Z" },
];

module.exports = { dobleSalas, SALAS };

/*! rev bfb5bbb0d2d82f9f */
