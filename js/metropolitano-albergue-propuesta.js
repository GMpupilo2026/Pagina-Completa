/* La propuesta automática de habitaciones del albergue del Metropolitano 2026.
 *
 * Pedido del dueño (8/12/2026): primero cada inscripción en su propia
 * habitación («aunque sea grande, pero primero que esté sola»), y recién
 * cuando ya no queden vacías, que compartan, «siempre manteniendo algún tipo
 * de equidad»: mujeres con mujeres, hombres con hombres, y un par mixto con
 * otro par mixto. Las de 2 camas, primero para los titulados que vienen solos.
 *
 * Las reglas, en el orden en que se aplican:
 *   0. Quien tiene a alguien de su inscripción ya asignado va con esa persona
 *      si cabe (la familia no se separa).
 *   1. Los titulados (GM, IM, WGM…) que vienen solos: una habitación de 2
 *      camas vacía para cada uno.
 *   2. Las king (cama king) quedan para las parejas: primero un titulado con
 *      su acompañante, después esposos o novios. Nadie más va a una king.
 *   3. Cada inscripción que queda, su propia habitación mientras haya vacías:
 *      la más pequeña en la que caben todos, los grupos más grandes primero.
 *      Quien pidió «compartida» va de último aquí (es quien primero comparte)
 *      y quien pidió «individual», de primero.
 *   4. Ya sin vacías, comparten: mismo grupo (solo mujeres, solo hombres o
 *      mixto), de preferencia la misma composición y la misma delegación, y
 *      donde sobre menos espacio. Ahora va primero «compartida» y de último
 *      «individual».
 *   5. Lo que no cabe en habitaciones va a los espacios con colchonetas, con
 *      las mismas reglas; lo que tampoco cabe ahí queda «sin lugar».
 *
 * En todo momento: un menor de edad nunca comparte con adultos de otra
 * inscripción (solo con otros menores del mismo sexo y la misma delegación);
 * las habitaciones que comparten baño (las de 4 y las de 6, de a dos) solo
 * juntan grupos que podrían compartir habitación, y para tener habitación
 * propia se prefiere la que tiene vacía la del baño de al lado;
 * el cupo se cuenta noche por noche (dos personas que no coinciden ninguna
 * noche usan la misma cama); lo ya asignado no se toca, y una habitación
 * reservada (para la organización) no se usa.
 *
 * El sexo de los acompañantes no lo pide la inscripción: se deduce del
 * parentesco («madre» → mujer) y administración lo corrige a mano
 * (metropolitano_albergue_sexo_poner). Sin dato, la persona cuenta como
 * grupo mixto, que es lo más prudente.
 *
 * Solo propone: la página la muestra, el dueño la revisa y la aplica con
 * metropolitano_albergue_asignar_varios (todo o nada, sin confirmar), y la
 * base vuelve a contar el cupo.
 *
 * Ver «La propuesta automática» en docs/decisiones/cuentas-y-formularios.md.
 */
(function (raiz) {
  "use strict";

  const MAYORIA = 18;
  const clave = (p) => p.inscripcion + ":" + p.persona;

  // ---------------------------------------------------------------- el sexo
  const sinTildes = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const MUJER = /\b(madre|mama|mami|madrastra|esposa|hija|hijastra|hermana|hermanastra|abuela|tia|novia|prima|sobrina|nieta|suegra|cunada|nuera|madrina|amiga|entrenadora|senora)\b/;
  const HOMBRE = /\b(padre|papa|papi|padrastro|esposo|hijo|hijastro|hermano|hermanastro|abuelo|tio|novio|primo|sobrino|nieto|suegro|cunado|yerno|padrino|amigo|entrenador|senor)\b/;
  function sexoDelParentesco(par) {
    const t = sinTildes(par);
    const f = MUJER.test(t), m = HOMBRE.test(t);
    return f && !m ? "f" : m && !f ? "m" : null;
  }
  // { sexo: 'f'|'m'|null, fuente: 'mano'|'inscripcion'|'parentesco'|null }
  function sexoDe(p) {
    if (p.sexo_a_mano === "f" || p.sexo_a_mano === "m") return { sexo: p.sexo_a_mano, fuente: "mano" };
    if (p.persona === 0 && (p.sexo === "f" || p.sexo === "m")) return { sexo: p.sexo, fuente: "inscripcion" };
    const s = p.persona > 0 ? sexoDelParentesco(p.parentesco) : null;
    return s ? { sexo: s, fuente: "parentesco" } : { sexo: null, fuente: null };
  }

  function edad(nac) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(nac || "");
    if (!m) return null;
    // La edad al empezar el torneo (26/12/2026), sin pasar por Date.
    let a = 2026 - Number(m[1]);
    if (Number(m[2]) > 12 || (Number(m[2]) === 12 && Number(m[3]) > 26)) a--;
    return a;
  }
  const esMenor = (p) => { const e = edad(p.nacimiento); return e != null && e < MAYORIA; };

  // ---------------------------------------------------------------- los grupos
  const PAREJA = /\b(esposa|esposo|pareja|novia|novio|conyuge|companera sentimental|companero sentimental)\b/;
  function categoria(sexos) {
    if (sexos.some((s) => !s)) return "mixto";
    const u = new Set(sexos);
    return u.size === 1 ? (u.has("f") ? "mujeres" : "hombres") : "mixto";
  }
  const composicion = (sexos) => {
    const f = sexos.filter((s) => s === "f").length, m = sexos.filter((s) => s === "m").length;
    return f + "f" + m + "m" + (sexos.length - f - m) + "x";
  };
  const CATEGORIA_TEXTO = { mujeres: "mujeres", hombres: "hombres", mixto: "mixto" };

  // Las habitaciones king (una cama king): solo para parejas.
  const esKing = (c) => /king/i.test(c.camas || "");
  const esZona = (c) => c.tipo === "colchonetas";
  const ORDEN_PROPIA = { individual: 0, organizacion: 1, doble: 2, "": 2, compartida: 3 };
  const ORDEN_COMPARTIR = { compartida: 0, "": 1, doble: 1, organizacion: 2, individual: 3 };

  function proponer(entrada) {
    const noches = entrada.noches;
    const cuartos = (entrada.cuartos || []).filter((c) => c.se_presta && !c.reservada_para && c.capacidad > 0)
      .slice().sort((a, b) => (esZona(a) - esZona(b)) || (a.piso || 9) - (b.piso || 9) || (a.orden || 0) - (b.orden || 0) || String(a.numero).localeCompare(String(b.numero)));
    const personas = entrada.personas || [];
    const nochesDe = (p) => noches.map((n, i) => (n >= p.desde && n < p.hasta ? i : -1)).filter((i) => i >= 0);

    // Quién ocupa cada habitación (lo ya asignado y lo que se va proponiendo).
    const ocupa = new Map(cuartos.map((c) => [c.numero, []]));
    const ficha = (p) => ({ p, ins: p.inscripcion, sexo: sexoDe(p).sexo, menor: esMenor(p), noches: nochesDe(p), delegacion: p.delegacion || "", codigo: p.codigo });
    // Quien está de más (colchón extra o compartiendo cama) no ocupa cama.
    personas.filter((p) => p.cuarto && !p.extra && ocupa.has(p.cuarto)).forEach((p) => ocupa.get(p.cuarto).push(ficha(p)));

    // Los grupos: quienes de una misma inscripción todavía no tienen habitación.
    const porIns = new Map();
    personas.filter((p) => !p.cuarto).forEach((p) => {
      if (!porIns.has(p.inscripcion)) porIns.set(p.inscripcion, []);
      porIns.get(p.inscripcion).push(ficha(p));
    });
    const grupos = [...porIns.values()].map((miembros) => {
      miembros.sort((a, b) => a.p.persona - b.p.persona);
      const titular = personas.find((p) => p.inscripcion === miembros[0].ins && p.persona === 0) || miembros[0].p;
      const sexos = miembros.map((m) => m.sexo);
      const total = miembros.length;
      const parejaDeclarada = total === 2 && miembros.every((m) => !m.menor)
        && miembros.some((m) => m.p.persona > 0 && PAREJA.test(sinTildes(m.p.parentesco)));
      return {
        miembros, ins: miembros[0].ins, codigo: titular.codigo, delegacion: titular.delegacion || "",
        preferencia: titular.preferencia || "", titulo: titular.titulo || "",
        categoria: categoria(sexos), composicion: composicion(sexos),
        hayMenor: miembros.some((m) => m.menor), todosMenores: miembros.every((m) => m.menor),
        tituladoSolo: !!titular.titulo && total === 1 && miembros[0].p.persona === 0
          && !personas.some((p) => p.inscripcion === miembros[0].ins && p.persona > 0),
        parejaTitulado: !!titular.titulo && total === 2 && miembros.every((m) => !m.menor),
        parejaDeclarada,
        // Para ordenar «los más grandes primero»: cuántos duermen la noche más llena.
        tamano: Math.max(0, ...noches.map((_, i) => miembros.filter((m) => m.noches.includes(i)).length)),
      };
    });

    const libresLaNoche = (c, i) => c.capacidad - ocupa.get(c.numero).filter((o) => o.noches.includes(i)).length;
    const cabeGrupo = (c, miembros) => {
      const usa = new Map();
      miembros.forEach((m) => m.noches.forEach((i) => usa.set(i, (usa.get(i) || 0) + 1)));
      return [...usa].every(([i, n]) => libresLaNoche(c, i) >= n);
    };
    const coinciden = (a, b) => a.noches.some((i) => b.noches.includes(i));
    // Las otras inscripciones que dormirían en la habitación alguna noche con el grupo.
    function vecinos(c, g) {
      const por = new Map();
      ocupa.get(c.numero).filter((o) => o.ins !== g.ins && g.miembros.some((m) => coinciden(m, o))).forEach((o) => {
        if (!por.has(o.ins)) por.set(o.ins, []);
        por.get(o.ins).push(o);
      });
      return [...por.values()].map((os) => ({
        ins: os[0].ins, codigo: os[0].codigo, delegacion: os[0].delegacion,
        categoria: categoria(os.map((o) => o.sexo)), composicion: composicion(os.map((o) => o.sexo)),
        hayMenor: os.some((o) => o.menor), todosMenores: os.every((o) => o.menor),
      }));
    }
    function compatibles(g, v) {
      if (g.categoria !== v.categoria) return false;
      if (!g.hayMenor && !v.hayMenor) return true;
      // Menores: solo con otros menores, del mismo sexo y de la misma delegación.
      return g.todosMenores && v.todosMenores && g.categoria !== "mixto" && !!g.delegacion && g.delegacion === v.delegacion;
    }
    const vacia = (c, g) => vecinos(c, g).length === 0;
    // Las habitaciones con las que comparte el baño (mismo `bano`), y quiénes duermen ahí con el grupo.
    const deBano = (c) => (c.bano ? cuartos.filter((x) => x.numero !== c.numero && x.bano === c.bano) : []);
    const vecinosDeBano = (c, g) => deBano(c).flatMap((x) => vecinos(x, g));
    const banoOk = (c, g) => vecinosDeBano(c, g).every((v) => compatibles(g, v));
    const conBano = (c, g) => {
      const vs = vecinosDeBano(c, g);
      return vs.length ? " · baño compartido con la " + deBano(c).map((x) => x.numero).join(", ") + " (" + [...new Set(vs.map((v) => v.codigo))].join(", ") + ")" : "";
    };

    const propuesta = [];
    const sinLugar = [];
    function poner(g, c, razon) {
      g.miembros.forEach((m) => {
        ocupa.get(c.numero).push(m);
        propuesta.push({ inscripcion: m.p.inscripcion, persona: m.p.persona, cuarto: c.numero, razon, p: m.p });
      });
      g.puesto = true;
    }
    const pendientes = () => grupos.filter((g) => !g.puesto);
    const habitaciones = () => cuartos.filter((c) => !esZona(c));
    const porCodigo = (a, b) => String(a.codigo).localeCompare(String(b.codigo));

    // 0. Con quien de su inscripción ya tiene habitación.
    pendientes().forEach((g) => {
      const ya = personas.filter((p) => p.inscripcion === g.ins && p.cuarto && ocupa.has(p.cuarto)).map((p) => p.cuarto);
      const c = cuartos.find((x) => ya.includes(x.numero) && cabeGrupo(x, g.miembros) && vecinos(x, g).every((v) => compatibles(g, v)) && banoOk(x, g));
      if (c) poner(g, c, "Junto a quien de su inscripción ya está en " + (esZona(c) ? "«" + c.nombre + "»" : "la " + c.numero));
    });

    // 1. Titulados solos: una de 2 camas vacía para cada uno.
    pendientes().filter((g) => g.tituladoSolo).sort(porCodigo).forEach((g) => {
      const c = habitaciones().find((x) => x.capacidad === 2 && !esKing(x) && vacia(x, g) && banoOk(x, g) && cabeGrupo(x, g.miembros));
      if (c) poner(g, c, "Titulado (" + g.titulo + ") sin acompañantes: una habitación de 2 camas");
    });

    // 2. Las king, para las parejas (primero el titulado con su acompañante).
    pendientes().filter((g) => g.parejaTitulado || g.parejaDeclarada)
      .sort((a, b) => (b.parejaTitulado - a.parejaTitulado) || porCodigo(a, b)).forEach((g) => {
        const c = habitaciones().find((x) => esKing(x) && vacia(x, g) && banoOk(x, g) && cabeGrupo(x, g.miembros));
        if (c) poner(g, c, g.parejaTitulado ? g.titulo + " con su acompañante: la king" : "Pareja: la king");
      });

    const puedeKing = (g) => g.parejaTitulado || g.parejaDeclarada;

    // 3. Su propia habitación mientras haya vacías: la más pequeña en la que caben.
    pendientes().sort((a, b) => b.tamano - a.tamano
      || (ORDEN_PROPIA[a.preferencia] ?? 2) - (ORDEN_PROPIA[b.preferencia] ?? 2) || porCodigo(a, b)).forEach((g) => {
      const c = habitaciones().filter((x) => (!esKing(x) || puedeKing(g)) && vacia(x, g) && banoOk(x, g) && cabeGrupo(x, g.miembros))
        // La más pequeña; entre iguales, la que tiene vacía la del baño de al lado.
        .sort((a, b) => a.capacidad - b.capacidad || esKing(a) - esKing(b)
          || (vecinosDeBano(a, g).length > 0) - (vecinosDeBano(b, g).length > 0))[0];
      if (c) poner(g, c, "Habitación propia" + (g.miembros.length > 1 ? " para su inscripción" : "") + conBano(c, g));
    });

    // 4 y 5. Compartir, con las mismas reglas, primero en habitaciones y después en colchonetas.
    function compartir(lista, enZonas) {
      lista.sort((a, b) => (ORDEN_COMPARTIR[a.preferencia] ?? 1) - (ORDEN_COMPARTIR[b.preferencia] ?? 1)
        || b.tamano - a.tamano || porCodigo(a, b)).forEach((g) => {
        let mejor = null;
        cuartos.filter((x) => esZona(x) === enZonas && (!esKing(x) || puedeKing(g)) && cabeGrupo(x, g.miembros)).forEach((c) => {
          const vs = vecinos(c, g);
          if (!vs.every((v) => compatibles(g, v)) || !banoOk(c, g)) return;
          const misma = vs.length > 0 && vs.every((v) => v.composicion === g.composicion);
          const deleg = vs.length > 0 && !!g.delegacion && vs.every((v) => v.delegacion === g.delegacion);
          const sobra = Math.min(...noches.map((_, i) => libresLaNoche(c, i)));
          // Lo que más pesa: la misma composición (la equidad), después la delegación, después lo justo.
          const puntos = (misma ? 0 : 1000) + (deleg ? 0 : 100) + sobra;
          if (!mejor || puntos < mejor.puntos) mejor = { c, puntos, vs, misma, deleg };
        });
        if (!mejor) return;
        const con = mejor.vs.map((v) => v.codigo).join(", ");
        const razon = enZonas ? "Colchonetas: ya no quedan camas" + (con ? " (con " + con + ")" : "")
          : mejor.vs.length ? "Comparte con " + con + " (" + CATEGORIA_TEXTO[g.categoria]
            + (mejor.misma ? ", misma composición" : "") + (mejor.deleg ? ", misma delegación" : "") + ")"
          : "Habitación propia";
        poner(g, mejor.c, razon + (enZonas ? "" : conBano(mejor.c, g)));
      });
    }
    compartir(pendientes(), false);
    compartir(pendientes(), true);
    pendientes().forEach((g) => g.miembros.forEach((m) => sinLugar.push(m.p)));

    // Avisos: a quién se le adivinó el sexo o no se le sabe.
    const sinSexo = personas.filter((p) => !p.cuarto && !sexoDe(p).sexo);
    return { asignaciones: propuesta, sinLugar, sinSexo };
  }

  const api = { proponer, sexoDe, sexoDelParentesco, edad, esMenor, clave };
  raiz.MetropolitanoAlberguePropuesta = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
