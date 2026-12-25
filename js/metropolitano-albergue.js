/* El código de metropolitano-albergue.html: las habitaciones del albergue del
 * Estadio Nacional para el Torneo Metropolitano 2026.
 *
 * Solo administración (la base contesta 42501 a cualquier otra cuenta). Todo
 * sale de UNA llamada, metropolitano_albergue_ver(): las 58 habitaciones, cada
 * persona que duerme ahí (quien se inscribió con hospedaje y cada uno de sus
 * acompañantes, y los titulados invitados que se hospedan), con su habitación
 * si ya la tiene, y las asignaciones que quedaron sueltas (alguien anuló o
 * quitó el hospedaje).
 *
 * El mapa repite la geometría de la imagen que se armó con los planos de 2010
 * (E:\Estadio-Nacional-fotos\mapa_albergue.py): el arco de la gradería este,
 * norte a la izquierda, la fachada arriba y la cancha abajo, cada habitación
 * con un ancho según su área. Se pinta para UNA noche: las camas se cuentan
 * noche por noche, como en el cupo del hospedaje.
 *
 * La pantalla solo pinta y propone. Quien decide si cabe es la base
 * (metropolitano_albergue_asignar bloquea la habitación y cuenta noche por
 * noche); confirmar (metropolitano_albergue_confirmar) es lo que hace que la
 * persona la vea en «Mi inscripción»; mover a alguien le quita la
 * confirmación.
 *
 * Ver «El albergue, habitación por habitación» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const SVG = "http://www.w3.org/2000/svg";
  const R = window.MetropolitanoReglas;
  const PR = window.MetropolitanoAlberguePropuesta;
  // El sexo que vale: el puesto a mano, el de la inscripción o el deducido del parentesco.
  const sexoEf = (p) => PR.sexoDe(p).sexo;
  // Las noches del préstamo: de la noche del 25/12 a la del 2/01 (se sale el 3).
  const NOCHES = ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"];
  const nocheCorta = (d) => window.HoraCR.fecha(d, { weekday: "short", day: "numeric", month: "short" });
  const nocheLarga = (d) => window.HoraCR.fecha(d, { weekday: "long", day: "numeric", month: "long" });
  const diaCorto = (d) => window.HoraCR.fecha(d, { day: "numeric", month: "short" });
  const clave = (p) => p.inscripcion + ":" + p.persona;

  let cuartos = [], personas = [], sueltas = [];
  let noche = NOCHES[2];
  let abierto = null; // el número de la habitación abierta
  let propuesta = null; // la última propuesta automática, sin aplicar
  let fotosAbiertas = false; // el desplegable de las fotos del tipo de habitación
  // La foto de la inscripción (la del gafete), por id de inscripción: un enlace
  // firmado del bucket privado, o null si no tiene. Solo la tiene quien se
  // inscribió (persona 0); sus acompañantes, no.
  const BUCKET = "metropolitano-2026";
  const fotos = new Map();
  // Las llaves (metropolitano_llaves, las mismas de la guarda de dispositivos):
  // número de habitación → sus movimientos, del último al primero. null: no se
  // pudieron leer (no es lo mismo que «sin entregar»).
  let llaves = null;

  const nochesDe = (p) => NOCHES.filter((n) => n >= p.desde && n < p.hasta);
  const duerme = (p, n) => n >= p.desde && n < p.hasta;
  const sexoTexto = (s) => (s === "f" ? "mujer" : s === "m" ? "hombre" : "sin dato de sexo");
  function edad(nac) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(nac || "");
    if (!m) return null;
    // La edad al empezar el torneo (26/12/2026), sin pasar por Date.
    let a = 2026 - Number(m[1]);
    if (Number(m[2]) > 12 || (Number(m[2]) === 12 && Number(m[3]) > 26)) a--;
    return a;
  }
  const rolTexto = (p) => (p.persona > 0 ? "Acompañante" + (p.parentesco ? " (" + p.parentesco + ")" : "") + " de " + p.acompanante_de : (R.rolDe(p.rol, p.sexo) || p.rol));

  // ---------------------------------------------------------------- la cuenta de cada habitación
  const enCuarto = (num) => personas.filter((p) => p.cuarto === num);
  // Las camas ocupadas: quien está de más (colchón extra o compartiendo cama,
  // `extra`) no ocupa cama ni cuenta contra la capacidad; se cuenta aparte.
  // Ver «Gente de más: colchón extra o compartiendo cama».
  const ocupadasLaNoche = (num, n, sin) => enCuarto(num).filter((p) => duerme(p, n) && !p.extra && clave(p) !== sin).length;
  const extrasLaNoche = (num, n) => enCuarto(num).filter((p) => duerme(p, n) && p.extra);
  const EXTRA = { colchon: "colchón extra", comparte: "comparte cama" };
  const MAX_EXTRAS = 6; // lo mismo que la base en metropolitano_albergue_asignar_extra
  const masExtras = (num, n) => { const x = extrasLaNoche(num, n).length; return x ? " + " + x + " de más" : ""; };
  // ¿Cabe p en la habitación todas sus noches? (la base lo vuelve a contar)
  // Una habitación reservada (para la organización) no se le asigna a nadie.
  const disponible = (c) => c.se_presta && !c.reservada_para;
  function cabe(c, p) {
    if (!disponible(c)) return false;
    return nochesDe(p).every((n) => ocupadasLaNoche(c.numero, n, clave(p)) < c.capacidad);
  }
  function sexoDelCuarto(num) {
    const s = new Set(enCuarto(num).filter((p) => duerme(p, noche) && sexoEf(p)).map(sexoEf));
    return s.size === 2 ? "mixta" : s.has("f") ? "mujeres" : s.has("m") ? "hombres" : "";
  }
  // Los espacios con colchonetas (tipo «colchonetas», número C1, C2…) se asignan como una habitación.
  const esZona = (c) => !!c && c.tipo === "colchonetas";
  const cuartoDe = (num) => cuartos.find((c) => c.numero === num);
  const corto = (num) => (esZona(cuartoDe(num)) ? cuartoDe(num).nombre : num);          // «Salón» o «315»
  const lugar = (num) => (esZona(cuartoDe(num)) ? "«" + cuartoDe(num).nombre + "»" : "la " + num); // «quedó en …»
  const lugarLargo = (num) => (esZona(cuartoDe(num)) ? "colchonetas en «" + cuartoDe(num).nombre + "»" : "habitación " + num);
  const habitaciones = () => cuartos.filter((c) => !esZona(c));
  const zonas = () => cuartos.filter(esZona);
  const camasTotal = () => habitaciones().filter(disponible).reduce((a, c) => a + c.capacidad, 0);
  const colchonetasTotal = () => zonas().filter(disponible).reduce((a, c) => a + c.capacidad, 0);
  // Las camas «individuales» (las de 4, 6 y 12) son camarotes: la mitad de las
  // camas están arriba (lo dicen las fotos del 8/12/2026). Abajo, la mitad de la
  // capacidad redondeada hacia arriba; arriba, hacia abajo. Lo mismo cuenta la
  // base en metropolitano_albergue_cama.
  const conCamarotes = (c) => !!c && !esZona(c) && /individuales/i.test(c.camas || "");
  const camasDeLado = (c, lado) => (lado === "abajo" ? Math.ceil(c.capacidad / 2) : Math.floor(c.capacidad / 2));
  const enLadoLaNoche = (num, lado, n) => enCuarto(num).filter((p) => p.cama === lado && duerme(p, n)).length;
  // A quién le conviene la de abajo: los niños pequeños y las personas mayores.
  // Es una sugerencia; quien asigna decide.
  const EDAD_ABAJO = { menor: 12, mayor: 60 };
  function convieneAbajo(p) {
    const e = edad(p.nacimiento);
    return e != null && (e < EDAD_ABAJO.menor || e >= EDAD_ABAJO.mayor);
  }
  // Quién queda a cargo de una habitación esa noche (pedido del dueño,
  // 16/12/2026: «la persona encargada con una foto»). Lo calcula la pantalla con
  // una regla fija, sin guardarlo: primero los adultos; entre ellos, quien viene
  // a cargo de otros (entrenador, delegado, árbitro), después los acompañantes
  // y por último los jugadores; a igual rol, quien tiene foto y luego el de más
  // edad. Si solo hay menores, el mayor de ellos. Ver «Quién duerme en cada
  // habitación y quién queda a cargo».
  const RANGO_ENCARGADO = { entrenador: 0, delegado: 1, arbitro: 2, acompanante: 3, jugador: 4 };
  // El elegido a mano (metropolitano_albergue_cuartos.encargado_*; migración
  // 20261217010850_metropolitano_albergue_encargado): la persona, si sigue asignada a
  // esa habitación; null si no hay elegido o ya no está.
  function elegidoDe(num) {
    const c = cuartoDe(num);
    if (!c || !c.encargado_inscripcion || c.encargado_persona == null) return null;
    return enCuarto(num).find((p) => p.inscripcion === c.encargado_inscripcion && p.persona === c.encargado_persona) || null;
  }
  function encargadoDe(num, n) {
    const aqui = enCuarto(num).filter((p) => duerme(p, n));
    if (!aqui.length) return null;
    const eleg = elegidoDe(num);
    if (eleg && duerme(eleg, n)) return eleg;
    const e = (p) => edad(p.nacimiento);
    // Sin fecha de nacimiento (un acompañante que no la puso) cuenta como adulto.
    const adulto = (p) => e(p) == null || e(p) >= 18;
    const rango = (p) => (adulto(p) ? 0 : 10) + (p.persona > 0 ? 3.5 : (RANGO_ENCARGADO[p.rol] ?? 4));
    return aqui.slice().sort((a, b) => rango(a) - rango(b)
      || (fotos.get(b.inscripcion) && b.persona === 0 ? 1 : 0) - (fotos.get(a.inscripcion) && a.persona === 0 ? 1 : 0)
      || (a.nacimiento || "9999").localeCompare(b.nacimiento || "9999")
      || a.nombre.localeCompare(b.nombre))[0];
  }
  // Por qué quedó a cargo, en pocas palabras.
  function porQueEncargado(p, num, n) {
    const eleg = elegidoDe(num);
    if (eleg && clave(eleg) === clave(p)) return (sexoEf(p) === "f" ? "elegida" : "elegido") + " a mano";
    // Hay elegido, pero esa noche no duerme ahí: manda la regla, y se dice.
    if (eleg) return "esa noche, porque " + eleg.nombre + " (" + (sexoEf(eleg) === "f" ? "elegida" : "elegido") + " a mano) no duerme ahí";
    const e = edad(p.nacimiento);
    if (e != null && e < 18) return "solo hay menores de edad: el de más edad";
    if (p.persona === 0 && ["entrenador", "delegado", "arbitro"].includes(p.rol)) return "viene a cargo del grupo";
    return enCuarto(num).filter((x) => duerme(x, n)).length === 1 ? "es la única persona esa noche" : "la persona adulta a cargo";
  }
  // Los invitados especiales (pedido del dueño, 16/12/2026): a ellos la
  // organización les pone toda la ropa de cama, y limpieza les da prioridad. Los
  // GM, IM y WGM lo son siempre, por su título (las condiciones del hospedaje ya
  // les dan ropa de cama); CM, FM y los demás títulos, no (pedido del dueño,
  // 17/12/2026). Al resto lo marca administración (metropolitano_albergue_especial).
  // Ver «Los invitados especiales y la lista para limpieza».
  const TITULOS_INVITADOS = ["GM", "IM", "WGM"];
  const tituloInvitado = (p) => p.persona === 0 && TITULOS_INVITADOS.includes(String(p.titulo || "").trim().toUpperCase());
  const esEspecial = (p) => !!(p.especial || tituloInvitado(p));
  const especialesLaNoche = (num, n) => enCuarto(num).filter((p) => duerme(p, n) && esEspecial(p));
  const necesitan = (n) => personas.filter((p) => duerme(p, n)).length;
  const asignadasLaNoche = (n) => personas.filter((p) => p.cuarto && duerme(p, n)).length;

  // ---------------------------------------------------------------- leer
  async function cargar() {
    const [{ data, error }, deLlaves] = await Promise.all([window.sb.rpc("metropolitano_albergue_ver"), window.sb.rpc("metropolitano_llaves_ver")]);
    if (error) {
      if (error.code === "42501") return "denegado";
      $("estado").textContent = "No se pudo leer el albergue: " + error.message;
      return "error";
    }
    cuartos = (data && data.cuartos) || [];
    personas = (data && data.personas) || [];
    sueltas = (data && data.sueltas) || [];
    llaves = deLlaves.error || !Array.isArray(deLlaves.data) ? null : new Map(deLlaves.data.map((x) => [x.cuarto, x.movimientos]));
    // Una propuesta a la vista se vuelve a armar con lo nuevo (alguien se asignó, se corrigió un sexo…).
    if (propuesta) propuesta = proponer();
    pintar();
    cargarFotos();
    return "ok";
  }

  // Las fotos de quienes se inscribieron, para el encargado de cada habitación.
  // Se piden una vez por inscripción (de cien en cien) y no detienen la página:
  // sin foto, sale la inicial.
  async function cargarFotos() {
    const faltan = [...new Set(personas.filter((p) => p.persona === 0 && p.cuarto).map((p) => p.inscripcion))].filter((id) => !fotos.has(id));
    if (!faltan.length) return;
    try {
      const rutas = new Map();
      for (let i = 0; i < faltan.length; i += 100) {
        const { data, error } = await window.sb.from("metropolitano_inscripciones").select("id,foto").in("id", faltan.slice(i, i + 100));
        if (error) return;
        (data || []).forEach((r) => { if (r.foto && faltan.includes(r.id)) rutas.set(r.id, r.foto); });
      }
      faltan.forEach((id) => fotos.set(id, null));
      const lista = [...rutas.entries()];
      for (let i = 0; i < lista.length; i += 100) {
        const trozo = lista.slice(i, i + 100);
        const { data, error } = await window.sb.storage.from(BUCKET).createSignedUrls(trozo.map(([, r]) => r), 3600);
        if (error || !Array.isArray(data)) continue;
        data.forEach((d, k) => { if (d && d.signedUrl) fotos.set(trozo[k][0], d.signedUrl); });
      }
      if (rutas.size) pintar();
    } catch (e) { /* sin fotos: la inicial */ }
  }

  async function llamar(fn, args, hecho) {
    const { data, error } = await window.sb.rpc(fn, args);
    if (error) { window.Avisos.avisar(error.message, { tipo: "error" }); return null; }
    if (hecho) $("estado").textContent = hecho;
    await cargar();
    return data;
  }
  const asignar = (p, num, hecho) => llamar("metropolitano_albergue_asignar", { p_inscripcion: p.inscripcion, p_persona: p.persona, p_cuarto: num || null }, hecho);
  const asignarExtra = (p, num, como, hecho) => llamar("metropolitano_albergue_asignar_extra", { p_inscripcion: p.inscripcion, p_persona: p.persona, p_cuarto: num, p_como: como }, hecho);
  const ponerCama = (p, lado, hecho) => llamar("metropolitano_albergue_cama", { p_inscripcion: p.inscripcion, p_persona: p.persona, p_cama: lado || null }, hecho);
  const confirmar = (lista, si, hecho) => llamar("metropolitano_albergue_confirmar", { p_personas: lista.map((p) => ({ inscripcion: p.inscripcion, persona: p.persona })), p_si: si }, hecho);

  // ---------------------------------------------------------------- piezas
  function el(tag, clase, texto) { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }
  function boton(texto, clase, al, datos) {
    const b = el("button", clase || "metro-boton", texto); b.type = "button";
    Object.assign(b.dataset, datos || {});
    b.addEventListener("click", al);
    return b;
  }
  const BOTON = "bg-brand-800 hover:bg-brand-700 text-white text-sm font-semibold px-3 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
  const BOTON_SUAVE = "metro-boton focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

  function pintar() {
    if (!NOCHES.includes(noche)) noche = NOCHES[0];
    pintarSueltas(); pintarHalladas(); pintarCifras(); pintarNoches(); pintarMapas(); pintarEspacios(); pintarLimpieza(); pintarCuarto(); pintarPropuesta(); pintarPendientes(); pintarAsignadas();
  }

  function pintarSueltas() {
    const caja = $("sueltas"); caja.textContent = "";
    caja.classList.toggle("hidden", !sueltas.length);
    if (!sueltas.length) return;
    caja.className = "mb-4 rounded-xl border-2 border-red-700 bg-red-50 dark:bg-red-950 p-3 text-sm";
    caja.append(el("p", "font-semibold text-red-800 dark:text-red-200 mb-1", "Asignadas que ya no se hospedan (anularon o quitaron el hospedaje): libera su lugar."));
    const ul = el("ul", "space-y-1");
    sueltas.forEach((s) => {
      const li = el("li", "flex flex-wrap items-center gap-2");
      li.append(el("span", "", s.codigo + " · " + s.nombre + " — " + lugarLargo(s.cuarto)));
      li.append(boton("Liberar", BOTON_SUAVE, () => asignar(s, null, "Se liberó el lugar de " + s.nombre + ".")));
      ul.append(li);
    });
    caja.append(ul);
  }

  // ---------------------------------------------------------------- buscar una persona y ver su habitación
  // Sin tildes ni mayúsculas, y cada palabra por su lado: «valverde ronaldo»
  // encuentra a «Ronaldo Valverde Marín». Ver «Buscar una persona y ver su habitación».
  const llano = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function coincide(p, texto) {
    const donde = llano([p.nombre, p.codigo, p.delegacion, p.acompanante_de].filter(Boolean).join(" "));
    return llano(texto).split(/\s+/).every((x) => donde.includes(x));
  }
  const habitacionTexto = (p) => {
    const c = cuartoDe(p.cuarto);
    return "🛏️ " + (esZona(c) ? "Colchoneta: " + c.nombre : "Habitación " + p.cuarto + (c && c.piso ? " · " + (c.piso === 3 ? "3.er" : "4.º") + " piso" : ""));
  };
  const MAX_HALLADAS = 20;
  function pintarHalladas() {
    const ul = $("buscar-persona-lista"), cuenta = $("buscar-persona-cuenta"); ul.textContent = "";
    const q = $("buscar-persona").value.trim();
    if (q.length < 2) { cuenta.textContent = ""; return; }
    const lista = personas.filter((p) => coincide(p, q)).sort((a, b) => a.nombre.localeCompare(b.nombre));
    cuenta.textContent = !lista.length ? "Nadie de los que se hospedan coincide con esa búsqueda."
      : lista.length === 1 ? "1 persona:"
        : lista.length + " personas" + (lista.length > MAX_HALLADAS ? "; se ven las primeras " + MAX_HALLADAS + ": escribe algo más para afinar." : ":");
    lista.slice(0, MAX_HALLADAS).forEach((p) => {
      const li = el("li", "border border-brand-200 dark:border-brand-700 rounded-lg p-2 flex flex-wrap items-center gap-2");
      li.dataset.hallada = clave(p);
      const info = el("div", "flex-1 min-w-[14rem]");
      info.append(el("p", "font-semibold", p.nombre + " · " + p.codigo));
      const donde = el("p", "text-lg font-bold", p.cuarto ? habitacionTexto(p) : "Sin habitación todavía");
      donde.dataset.donde = p.cuarto || "";
      info.append(donde);
      info.append(el("p", "text-xs text-brand-600 dark:text-brand-300",
        [rolTexto(p), p.delegacion, "del " + diaCorto(p.desde) + " al " + diaCorto(p.hasta), p.cama ? "cama de " + p.cama : "", p.extra ? EXTRA[p.extra] : "",
          p.cuarto ? (p.confirmada_en ? "✓ confirmada" : "sin confirmar") : ""].filter(Boolean).join(" · ")));
      li.append(info, p.cuarto
        ? boton(esZona(cuartoDe(p.cuarto)) ? "Abrir " + lugar(p.cuarto) : "Abrir la habitación " + p.cuarto, BOTON, () => {
          abierto = p.cuarto;
          // Si no duerme ahí la noche que se mira, se pasa a su primera noche: si no, se abriría sin esa persona en el mapa.
          if (!duerme(p, noche)) noche = nochesDe(p)[0] || noche;
          pintar(); $("cuarto").focus();
        })
        : boton("Asignarle habitación", BOTON, () => {
          $("buscar").value = p.nombre; $("f-sexo").value = "";
          pintarPendientes();
          const sel = document.querySelector('#pendientes [data-persona="' + clave(p) + '"] select[aria-label]');
          (sel || $("buscar")).focus();
        }));
      ul.append(li);
    });
  }

  function cifra(titulo, valor, detalle, clase, datos) {
    const d = el("div", "bg-white dark:bg-brand-900 rounded-xl shadow p-3 " + (clase || ""));
    Object.assign(d.dataset, datos || {});
    d.append(el("p", "text-xs font-semibold text-brand-600 dark:text-brand-300", titulo), el("p", "text-2xl font-bold", String(valor)));
    if (detalle) d.append(el("p", "text-xs text-brand-600 dark:text-brand-300", detalle));
    return d;
  }
  function pintarCifras() {
    const caja = $("cifras"); caja.textContent = "";
    const camas = camasTotal(), colch = colchonetasTotal();
    const pico = NOCHES.reduce((a, n) => (necesitan(n) > necesitan(a) ? n : a), NOCHES[0]);
    const maxN = necesitan(pico);
    // Los que están de más (colchón o compartiendo cama) ya tienen lugar sin cama.
    const conExtras = (n) => necesitan(n) - personas.filter((p) => p.extra && p.cuarto && duerme(p, n)).length;
    const maxCama = Math.max(0, ...NOCHES.map(conExtras));
    const sinCuarto = personas.filter((p) => !p.cuarto);
    const asignadas = personas.filter((p) => p.cuarto);
    const sinConf = asignadas.filter((p) => !p.confirmada_en);
    caja.append(
      cifra("Camas en habitaciones", camas, habitaciones().filter(disponible).length + " habitaciones que se prestan"
        + (habitaciones().some((c) => c.reservada_para) ? " (sin las " + habitaciones().filter((c) => c.reservada_para).length + " reservadas)" : ""), "", { cifra: "camas" }),
      cifra("Colchonetas", colch, zonas().length ? "En " + zonas().length + (zonas().length === 1 ? " espacio" : " espacios") + " fuera de las habitaciones" : "Todavía sin espacios", "", { cifra: "colchonetas" }),
      cifra("Personas que se hospedan", personas.length, maxN ? "La noche con más: " + maxN + " (" + nocheCorta(pico) + ")" : "Nadie todavía", "", { cifra: "personas" }),
      cifra("Por asignar", sinCuarto.length, sinCuarto.length ? "Sin habitación todavía" : "Todas tienen habitación", "", { cifra: "pendientes" }),
      cifra("Asignadas", asignadas.length, "", "", { cifra: "asignadas" }),
      cifra("Sin confirmar", sinConf.length, sinConf.length ? "No saben todavía su habitación" : "", sinConf.length ? "ring-2 ring-accent-500" : "", { cifra: "sin-confirmar" }),
      cifra("Llaves entregadas", llaves ? [...llaves.keys()].filter(entregada).length : "—", llaves ? "De " + llaves.size + " habitaciones" : "No se pudieron leer", "", { cifra: "llaves" }),
      cifra("Faltan lugares", Math.max(0, maxCama - camas - colch), maxCama > camas + colch ? "La noche más llena: agrega espacios con colchonetas o gente de más en las habitaciones" : maxCama > camas ? "Las que no caben en habitaciones van en colchonetas" : "Alcanzan las habitaciones",
        maxCama > camas + colch ? "ring-2 ring-red-700" : "", { cifra: "faltan" }));
    $("confirmar-todas").textContent = sinConf.length === 1 ? "Confirmar la que falta" : sinConf.length ? "Confirmar las " + sinConf.length + " sin confirmar" : "Confirmar todas";
    $("confirmar-todas").disabled = !sinConf.length;
    $("confirmar-todas").classList.toggle("opacity-50", !sinConf.length);
  }

  function pintarNoches() {
    const caja = $("noches"); caja.textContent = "";
    const camas = camasTotal() + colchonetasTotal();
    NOCHES.forEach((n) => {
      const b = boton(nocheCorta(n) + " · " + asignadasLaNoche(n) + "/" + necesitan(n), "px-3 py-1.5 rounded-lg text-sm font-semibold border focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 "
        + (n === noche ? "bg-brand-800 text-white border-brand-800 dark:bg-accent-500 dark:text-brand-900 dark:border-accent-500" : "metro-boton border-brand-300 dark:border-brand-600"), () => { noche = n; pintar(); }, { noche: n });
      b.setAttribute("aria-pressed", n === noche ? "true" : "false");
      b.setAttribute("aria-label", "Noche del " + nocheLarga(n) + ": " + asignadasLaNoche(n) + " asignadas de " + necesitan(n) + " que se hospedan; " + camas + " lugares");
      caja.append(b);
    });
  }

  // ---------------------------------------------------------------- el mapa (la geometría de mapa_albergue.py)
  // Colores claros: el texto oscuro (#1a1a1a) encima pasa de 10:1. El color nunca va solo:
  // cada habitación dice su cuenta escrita, y su aria-label lo dice todo.
  const COLOR = { vacia: "#ffffff", parte: "#cfe8fb", llena: "#7cc0ee", sobre: "#f4a3a3", cerrada: "#d9d9d9", reservada: "#fde7c8" };
  function nivel(c) {
    if (!c.se_presta) return "cerrada";
    if (c.reservada_para) return "reservada";
    const n = ocupadasLaNoche(c.numero, noche);
    return n === 0 ? "vacia" : n > c.capacidad ? "sobre" : n === c.capacidad ? "llena" : "parte";
  }
  function sector(cx, cy, r1, r2, a1, a2) {
    const p = [], pasos = 10;
    for (let k = 0; k <= pasos; k++) { const a = (a1 + (a2 - a1) * k / pasos) * Math.PI / 180; p.push((cx + r2 * Math.cos(a)).toFixed(1) + "," + (cy + r2 * Math.sin(a)).toFixed(1)); }
    for (let k = pasos; k >= 0; k--) { const a = (a1 + (a2 - a1) * k / pasos) * Math.PI / 180; p.push((cx + r1 * Math.cos(a)).toFixed(1) + "," + (cy + r1 * Math.sin(a)).toFixed(1)); }
    return p.join(" ");
  }
  function nodo(tag, attrs, texto) {
    const e = document.createElementNS(SVG, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v));
    if (texto != null) e.textContent = texto;
    return e;
  }
  // Después de qué habitación queda el vestíbulo de los ascensores, y cuánto
  // ocupa del arco (en m², como las habitaciones).
  const VESTIBULO = { 3: "311", 4: "409" };
  // Después de qué habitación quedan, del lado de la gradería, las puertas de la
  // salida de emergencia por las gradas. Solo donde se vio: en el 4.º piso,
  // frente a la 414 y la 415; en el 3.er piso falta confirmarla.
  const SALIDA = { 4: "414" };
  const PESO_VESTIBULO = 30;
  // Las habitaciones que comparten baño, de a dos: las que tienen el mismo `bano` en
  // metropolitano_albergue_cuartos (migración 20261210054227_metropolitano_albergue_banos).
  // Sale del Excel del Estadio, que cuenta a las personas por par (301-302, 303-304…; en
  // el 4.º piso, las de 6 camas: 402-403…), y de la lámina 9 de los planos de 2010, con un
  // bloque de baño entre dos habitaciones. No se ha visto en el sitio: si se ve otra cosa,
  // se corrige en la base. La propuesta automática lee el mismo dato.
  const conBano = (num) => { const c = cuartoDe(num); const o = c && c.bano ? cuartos.find((x) => x.numero !== num && x.bano === c.bano) : null; return o ? o.numero : null; };
  const paresDeBano = () => [...new Set(cuartos.filter((c) => c.bano).map((c) => c.bano))]
    .map((b) => cuartos.filter((c) => c.bano === b).map((c) => c.numero)).filter((par) => par.length === 2);
  // ¿Usan ese baño, esa noche, hombres y mujeres? Solo si las dos habitaciones tienen
  // gente: una familia sola en su habitación, con la de al lado vacía, no cuenta.
  function banoMixto(num) {
    const otro = conBano(num);
    if (!otro) return false;
    const aqui = enCuarto(num).filter((p) => duerme(p, noche)), alla = enCuarto(otro).filter((p) => duerme(p, noche));
    if (!aqui.length || !alla.length) return false;
    return new Set(aqui.concat(alla).map(sexoEf).filter(Boolean)).size === 2;
  }
  const PESO = (c) => { const a = String(c.area || "").split("-").map(Number).filter((x) => x > 0); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 25; };

  function mapaPiso(piso) {
    const lista = cuartos.filter((c) => c.piso === piso).sort((a, b) => a.orden - b.orden);
    const W = 3300, RR = 1500, GROSOR = 250, PAS = 70, A1 = 212, A2 = 328, ESC = 3;
    const cx = W / 2, cy = 110 + RR;
    const svg = nodo("svg", { viewBox: "120 30 3060 1000", class: "w-full h-auto", role: "group", "aria-label": (piso === 3 ? "3.er piso" : "4.º piso") + ", noche del " + nocheLarga(noche) });
    svg.append(nodo("rect", { x: 120, y: 30, width: 3060, height: 1000, fill: "#ffffff" }));
    svg.append(nodo("text", { x: 150, y: 100, "font-size": 60, "font-weight": 700, fill: "#1a1a1a" }, piso === 3 ? "3.er piso · +9,40 m" : "4.º piso · +13,30 m"));
    const enPiso = personas.filter((p) => p.cuarto && duerme(p, noche) && lista.some((c) => c.numero === p.cuarto)).length;
    const capPiso = lista.filter(disponible).reduce((a, c) => a + c.capacidad, 0);
    svg.append(nodo("text", { x: 150, y: 160, "font-size": 40, fill: "#333333" }, enPiso + " de " + capPiso + " camas esta noche"));
    // Escaleras de las puntas y el pasillo.
    [[A1, A1 + ESC], [A2 - ESC, A2]].forEach(([b1, b2]) => svg.append(nodo("polygon", { points: sector(cx, cy, RR - GROSOR, RR, b1, b2), fill: "#eeeeee", stroke: "#888888", "stroke-width": 3 })));
    svg.append(nodo("polygon", { points: sector(cx, cy, RR - GROSOR - PAS, RR - GROSOR, A1, A2), fill: "#f4f4f4", stroke: "#999999", "stroke-width": 2 }));
    // Al salir de los ascensores no hay ninguna habitación de frente: un vestíbulo
    // que da al pasillo, y la numeración sigue a los dos lados (lo vio el dueño el
    // 8/12/2026: en el 3.er piso la 311 a la izquierda y la 312 a la derecha; en
    // el 4.º, la 410 a la derecha).
    const tras = VESTIBULO[piso];
    const total = lista.reduce((a, c) => a + PESO(c), 0) + (tras ? PESO_VESTIBULO : 0);
    const util = (A2 - A1) - 2 * ESC;
    let a = A1 + ESC;
    let aVest = (A1 + A2) / 2;
    let aSalida = null;
    const tramo = {};   // número → [ángulo de inicio, ángulo de fin], para las líneas del baño
    lista.forEach((c) => {
      const g = util * PESO(c) / total;
      const n = ocupadasLaNoche(c.numero, noche);
      const gente = enCuarto(c.numero);
      const todasConf = gente.length > 0 && gente.every((p) => p.confirmada_en);
      const sx = sexoDelCuarto(c.numero);
      const grupo = nodo("g", { role: "button", tabindex: "0", class: "albergue-cuarto", "data-cuarto": c.numero, "data-nivel": nivel(c), "aria-pressed": abierto === c.numero ? "true" : "false",
        "aria-label": "Habitación " + c.numero + ": " + (c.reservada_para ? "reservada para " + c.reservada_para : c.se_presta ? n + " de " + c.capacidad + " esta noche" + (extrasLaNoche(c.numero, noche).length ? ", más " + extrasLaNoche(c.numero, noche).length + " de más (colchón o compartiendo cama)" : "") + (sx ? ", " + sx : "") + (gente.length ? (todasConf ? ", todas confirmadas" : ", con asignaciones sin confirmar") : "") : "no se presta")
          + (conBano(c.numero) ? ", comparte baño con la " + conBano(c.numero) + (banoMixto(c.numero) ? ": esa noche lo usan hombres y mujeres" : "") : "")
          + (especialesLaNoche(c.numero, noche).length ? ", con invitados especiales: lleva ropa de cama" : "")
          + (entregada(c.numero) ? ", llave entregada a " + llaveDe(c.numero).nombre : "") });
      grupo.append(nodo("polygon", { points: sector(cx, cy, RR - GROSOR, RR, a, a + g), fill: COLOR[nivel(c)], stroke: abierto === c.numero ? "#b45309" : "#333333", "stroke-width": abierto === c.numero ? 12 : 3 }));
      const am = (a + g / 2) * Math.PI / 180;
      const ancho = RR * g * Math.PI / 180;
      const t1 = nodo("text", { x: (cx + (RR - GROSOR * 0.36) * Math.cos(am)).toFixed(1), y: (cy + (RR - GROSOR * 0.36) * Math.sin(am)).toFixed(1), "font-size": ancho > 80 ? 40 : 34, "font-weight": 700, fill: "#1a1a1a", "text-anchor": "middle", "dominant-baseline": "middle" }, c.numero);
      const t2 = nodo("text", { x: (cx + (RR - GROSOR * 0.72) * Math.cos(am)).toFixed(1), y: (cy + (RR - GROSOR * 0.72) * Math.sin(am)).toFixed(1), "font-size": 28, fill: "#1a1a1a", "text-anchor": "middle", "dominant-baseline": "middle" },
        c.reservada_para ? "reservada" : c.se_presta ? n + "/" + c.capacidad + (extrasLaNoche(c.numero, noche).length ? "+" + extrasLaNoche(c.numero, noche).length : "") + (todasConf ? " ✓" : "") : "—");
      grupo.append(t1, t2);
      // ★ dentro de la habitación, del lado del pasillo: hay un invitado especial esa noche.
      if (especialesLaNoche(c.numero, noche).length) {
        grupo.append(nodo("text", { x: (cx + (RR - GROSOR * 0.92) * Math.cos(am)).toFixed(1), y: (cy + (RR - GROSOR * 0.92) * Math.sin(am)).toFixed(1), "font-size": 30, "font-weight": 700, fill: "#7a3e00", "text-anchor": "middle", "dominant-baseline": "middle", "data-especial": c.numero }, "★"));
      }
      // 🔑 dentro de la habitación, del lado de la fachada: la llave ya se entregó.
      if (entregada(c.numero)) {
        grupo.append(nodo("text", { x: (cx + (RR - GROSOR * 0.13) * Math.cos(am)).toFixed(1), y: (cy + (RR - GROSOR * 0.13) * Math.sin(am)).toFixed(1), "font-size": 32, "text-anchor": "middle", "dominant-baseline": "middle", "data-llave-entregada": c.numero }, "🔑"));
      }
      if (sx) {
        const t3 = nodo("text", { x: (cx + (RR + 40) * Math.cos(am)).toFixed(1), y: (cy + (RR + 40) * Math.sin(am)).toFixed(1), "font-size": 28, "font-weight": 700, fill: sx === "mixta" ? "#6b21a8" : sx === "mujeres" ? "#9d174d" : "#1e40af", "text-anchor": "middle", "dominant-baseline": "middle" }, sx === "mixta" ? "X" : sx === "mujeres" ? "M" : "H");
        grupo.append(t3);
      }
      const abrir = () => { abierto = abierto === c.numero ? null : c.numero; pintar(); if (abierto) $("cuarto").focus(); };
      grupo.addEventListener("click", abrir);
      grupo.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(); } });
      svg.append(grupo);
      tramo[c.numero] = [a, a + g];
      a += g;
      if (c.numero === SALIDA[piso]) aSalida = a;
      if (c.numero === tras) {
        const gv = util * PESO_VESTIBULO / total;
        svg.append(nodo("polygon", { points: sector(cx, cy, RR - GROSOR, RR, a, a + gv), fill: "#f4f4f4", stroke: "#999999", "stroke-width": 2 }));
        aVest = a + gv / 2;
        a += gv;
      }
    });
    // Las habitaciones que comparten baño: una línea por fuera, sobre las dos. Si esa
    // noche lo usan hombres y mujeres, en rojo, punteada y con ⚠ (el color nunca solo).
    paresDeBano().forEach(([x, y]) => {
      if (!tramo[x] || !tramo[y]) return;
      const b1 = Math.min(tramo[x][0], tramo[y][0]) + 0.35, b2 = Math.max(tramo[x][1], tramo[y][1]) - 0.35;
      const mixto = banoMixto(x), rb = RR + 16, pts = [];
      for (let k = 0; k <= 12; k++) { const t = (b1 + (b2 - b1) * k / 12) * Math.PI / 180; pts.push((cx + rb * Math.cos(t)).toFixed(1) + "," + (cy + rb * Math.sin(t)).toFixed(1)); }
      const linea = nodo("polyline", { points: pts.join(" "), fill: "none", stroke: mixto ? "#b91c1c" : "#1f5fa8", "stroke-width": 9, "stroke-linecap": "round", "data-bano": x + "-" + y, "data-mixto": mixto ? "si" : "no" });
      if (mixto) linea.setAttribute("stroke-dasharray", "18 10");
      svg.append(linea);
      if (mixto) {
        const t = ((b1 + b2) / 2) * Math.PI / 180;
        svg.append(nodo("text", { x: (cx + (RR + 82) * Math.cos(t)).toFixed(1), y: (cy + (RR + 82) * Math.sin(t)).toFixed(1), "font-size": 40, "font-weight": 700, fill: "#b91c1c", "text-anchor": "middle", "dominant-baseline": "middle", "data-bano-aviso": x + "-" + y }, "⚠"));
      }
    });
    // Los ascensores, del lado de la gradería, frente al vestíbulo.
    const ra = aVest * Math.PI / 180, rAsc = RR - GROSOR - PAS - 75;
    const ax = cx + rAsc * Math.cos(ra), ayc = cy + rAsc * Math.sin(ra);
    // Como en las fotos del lobby: dos ascensores frente a frente y, entre ellos,
    // el paso que lleva al pasillo.
    const giro = "rotate(" + (aVest + 90).toFixed(1) + " " + ax.toFixed(1) + " " + ayc.toFixed(1) + ")";
    const enAsc = (dx, dy) => ({ x: (ax + dx).toFixed(1), y: (ayc + dy).toFixed(1) });
    svg.append(nodo("rect", Object.assign(enAsc(-40, -75), { width: 80, height: 120, fill: "#f4f4f4", stroke: "#999999", "stroke-width": 2, transform: giro })));
    [-150, 45].forEach((dx) => {
      svg.append(nodo("rect", Object.assign(enAsc(dx, -40), { width: 105, height: 80, fill: "#fff1d6", stroke: "#7a3e00", "stroke-width": 5, transform: giro })));
      svg.append(nodo("text", Object.assign(enAsc(dx + 52, 0), { "font-size": 30, "font-weight": 700, fill: "#7a3e00", "text-anchor": "middle", "dominant-baseline": "middle", transform: giro }), "▲▼"));
    });
    svg.append(nodo("text", Object.assign(enAsc(0, 75), { "font-size": 30, "font-weight": 700, fill: "#7a3e00", "text-anchor": "middle", "dominant-baseline": "middle", transform: giro }), "ascensores"));
    if (aSalida != null) {
      const rs = aSalida * Math.PI / 180, rS = RR - GROSOR - PAS - 45;
      const sx = cx + rS * Math.cos(rs), sy = cy + rS * Math.sin(rs);
      const giroS = "rotate(" + (aSalida + 90).toFixed(1) + " " + sx.toFixed(1) + " " + sy.toFixed(1) + ")";
      svg.append(nodo("rect", { x: (sx - 190).toFixed(1), y: (sy - 30).toFixed(1), width: 380, height: 60, fill: "#e3f4e6", stroke: "#1b5e20", "stroke-width": 4, transform: giroS }));
      svg.append(nodo("text", { x: sx.toFixed(1), y: sy.toFixed(1), "font-size": 28, "font-weight": 700, fill: "#1b5e20", "text-anchor": "middle", "dominant-baseline": "middle", transform: giroS }, "salida de emergencia"));
    }
    const ay = 110 + GROSOR + PAS;
    // NORTE y SUR, más allá de cada punta del arco.
    [[A1 - 4, "NORTE"], [A2 + 4, "SUR"]].forEach(([ang, t]) => {
      const r = ang * Math.PI / 180;
      svg.append(nodo("text", { x: (cx + (RR - GROSOR / 2) * Math.cos(r)).toFixed(1), y: (cy + (RR - GROSOR / 2) * Math.sin(r)).toFixed(1), "font-size": 46, "font-weight": 700, fill: "#1a1a1a", "text-anchor": "middle", "dominant-baseline": "middle" }, t));
    });
    svg.append(nodo("text", { x: 150, y: 215, "font-size": 34, fill: "#333333" }, "▲ arriba, la fachada este"));
    svg.append(nodo("text", { x: cx, y: ay + 250, "font-size": 34, fill: "#333333", "text-anchor": "middle" }, "▼ gradería y cancha"));
    return svg;
  }

  // ---------------------------------------------------------------- quién duerme en cada habitación
  // La foto del gafete (solo la tiene quien se inscribió) o, sin ella, la inicial.
  function retrato(p, clase) {
    const url = p.persona === 0 ? fotos.get(p.inscripcion) : null;
    if (url) {
      const im = el("img", clase + " object-cover rounded-full border-2 border-brand-700 bg-white");
      im.src = url; im.alt = "Foto de " + p.nombre; im.loading = "lazy"; im.decoding = "async";
      return im;
    }
    // Sin foto: la inicial sobre fondo claro (texto #1a1a1a sobre #e5e7eb, 15:1).
    const s = el("span", clase + " inline-flex items-center justify-center rounded-full border-2 border-brand-700 font-bold", (p.nombre || "?").trim().charAt(0).toUpperCase());
    s.style.background = "#e5e7eb"; s.style.color = "#1a1a1a";
    s.setAttribute("aria-hidden", "true");
    return s;
  }
  function bloqueEncargado(p, num, n, grande) {
    const d = el("div", "flex items-center gap-3");
    d.dataset.encargado = clave(p);
    d.append(retrato(p, grande ? "w-16 h-16 text-2xl shrink-0" : "w-12 h-12 text-xl shrink-0"));
    const t = el("div", "min-w-0");
    t.append(el("p", "text-xs font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200", (sexoEf(p) === "f" ? "Encargada" : "Encargado") + " de la habitación"));
    t.append(el("p", "font-semibold leading-tight break-words", (esEspecial(p) ? "★ " : "") + p.nombre));
    t.append(el("p", "text-xs text-brand-600 dark:text-brand-300", rolTexto(p) + " · " + porQueEncargado(p, num, n)));
    d.append(t);
    return d;
  }
  // Debajo del mapa de cada piso: una tarjeta por habitación con gente esa noche,
  // el encargado con su foto y la lista de los demás. Así se ve quién está dónde
  // sin abrir una por una.
  function ocupantesPiso(piso) {
    const sec = el("section", "p-3 bg-brand-50 dark:bg-brand-950");
    sec.dataset.ocupantesPiso = piso;
    const lista = cuartos.filter((c) => c.piso === piso).sort((a, b) => a.orden - b.orden);
    const conGente = lista.filter((c) => enCuarto(c.numero).some((p) => duerme(p, noche)));
    const reservadas = lista.filter((c) => c.reservada_para);
    const tit = el("h3", "font-semibold mb-2", "Quién duerme en cada habitación del " + (piso === 3 ? "3.er" : "4.º") + " piso la noche del " + nocheLarga(noche)
      + " (" + conGente.length + (conGente.length === 1 ? " habitación con gente)" : " habitaciones con gente)"));
    sec.append(tit);
    if (!conGente.length && !reservadas.length) { sec.append(el("p", "text-sm text-brand-600 dark:text-brand-300", "Nadie asignado en este piso esa noche.")); return sec; }
    const g = el("div", "grid gap-2 sm:grid-cols-2 xl:grid-cols-3");
    lista.filter((c) => conGente.includes(c) || reservadas.includes(c)).forEach((c) => {
      const card = el("article", "rounded-xl border-2 p-3 bg-white dark:bg-brand-900 " + (abierto === c.numero ? "border-accent-500" : "border-brand-200 dark:border-brand-700"));
      card.dataset.ocupantesCuarto = c.numero;
      const aqui = enCuarto(c.numero).filter((p) => duerme(p, noche)).sort((a, b) => a.nombre.localeCompare(b.nombre));
      const cab = el("div", "flex items-center justify-between gap-2 mb-2");
      const todasConf = aqui.length > 0 && aqui.every((p) => p.confirmada_en);
      const h = el("h4", "font-bold text-lg", "Habitación " + c.numero);
      const info = el("span", "text-xs font-semibold", c.reservada_para ? "reservada" : (aqui.length - extrasLaNoche(c.numero, noche).length) + " de " + c.capacidad + masExtras(c.numero, noche) + (todasConf ? " · ✓ confirmadas" : aqui.some((p) => !p.confirmada_en) ? " · sin confirmar" : ""));
      cab.append(h, info);
      card.append(cab);
      const esp = especialesLaNoche(c.numero, noche);
      if (esp.length) {
        const b = el("p", "mb-2 inline-block rounded-full px-2 py-0.5 text-xs font-bold", "★ Ropa de cama: " + esp.length + (esp.length === 1 ? " invitado especial" : " invitados especiales"));
        b.style.background = "#fff1d6"; b.style.color = "#7a3e00"; b.dataset.ropaDeCama = esp.length;
        card.append(b);
      }
      if (c.reservada_para) {
        card.append(el("p", "text-sm", "Reservada para " + c.reservada_para + "."));
      } else {
        const enc = encargadoDe(c.numero, noche);
        card.append(bloqueEncargado(enc, c.numero, noche, false));
        const otros = aqui.filter((p) => p !== enc);
        if (otros.length) {
          const ul = el("ul", "mt-2 text-sm space-y-0.5 border-t border-brand-200 dark:border-brand-700 pt-2");
          otros.forEach((p) => {
            const e = edad(p.nacimiento);
            const li = el("li", "", (esEspecial(p) ? "★ " : "") + p.nombre + " · " + (p.persona > 0 ? "acompañante" : (R.rolDe(p.rol, p.sexo) || p.rol).toLowerCase()) + (e != null ? " · " + e + " años" : "") + (p.cama ? " · cama de " + p.cama : "") + (p.extra ? " · " + EXTRA[p.extra] : ""));
            li.dataset.ocupante = clave(p);
            ul.append(li);
          });
          card.append(ul);
        }
      }
      card.append(bloqueLlave(c.numero, "tarjeta"));
      card.append(boton(abierto === c.numero ? "Cerrar la habitación " + c.numero : "Abrir la habitación " + c.numero, BOTON_SUAVE + " mt-2 text-sm",
        () => { abierto = abierto === c.numero ? null : c.numero; pintar(); if (abierto) $("cuarto").focus(); }, { abrirCuarto: c.numero }));
      g.append(card);
    });
    sec.append(g);
    return sec;
  }

  // ---------------------------------------------------------------- la llave de cada habitación
  // Pedido del dueño (25/12/2026): ver y anotar aquí que la llave ya se entregó.
  // Quién la tiene es el último movimiento. Ver «Las llaves de las habitaciones».
  const llaveDe = (num) => (llaves && llaves.get(num) && llaves.get(num)[0]) || null;
  const entregada = (num) => { const m = llaveDe(num); return !!m && !m.nosotros; };
  async function anotarLlave(num, datos) {
    const m = llaveDe(num);
    const { data, error } = await window.sb.rpc("metropolitano_llaves_anotar", {
      p_cuarto: num, p_nosotros: datos.nosotros, p_inscripcion: datos.inscripcion || null,
      p_nombre: datos.nombre || null, p_nota: datos.nota || null, p_visto: m ? m.id : null });
    if (error || !data || !data.ok) {
      window.Avisos.avisar(data && data.error ? data.error : "No se pudo anotar la llave: " + ((error && error.message) || "sin respuesta"), { tipo: "error" });
      if (data && data.cambio) await cargar(); // otro celular la anotó: se ve quién la tiene ahora
      return false;
    }
    await cargar();
    const a = llaveDe(num);
    $("estado").textContent = "Llave de la " + num + ": " + (a && !a.nosotros ? "entregada a " + a.nombre : "la tenemos nosotros") + ".";
    return true;
  }
  // `donde`: «tarjeta» o «panel»; la misma habitación puede salir en los dos a la vez.
  function bloqueLlave(num, donde) {
    const d = el("div", "mt-2 pt-2 border-t border-brand-200 dark:border-brand-700 flex flex-wrap items-center gap-2 text-sm");
    d.dataset.llave = num; d.dataset.donde = donde;
    if (!llaves) { d.append(el("p", "", "🔑 No se pudo leer si la llave se entregó.")); return d; }
    const m = llaveDe(num);
    d.dataset.entregada = entregada(num) ? "si" : "no";
    const enfocar = () => { const b = document.querySelector('[data-llave="' + num + '"][data-donde="' + donde + '"] button'); if (b) b.focus(); };
    const cuando = (t) => window.HoraCR.fecha(t, { day: "numeric", month: "short" }) + ", " + window.HoraCR.hora(t);
    if (entregada(num)) {
      d.append(el("p", "flex-1 min-w-[12rem] break-words font-semibold text-green-800 dark:text-green-300", "🔑 ✓ Llave entregada a " + m.nombre + " · " + cuando(m.anotado) + (m.nota ? " · " + m.nota : "")));
      const b = boton("La devolvió", BOTON_SUAVE + " text-sm", async () => {
        b.disabled = true;
        const ok = await anotarLlave(num, { nosotros: true });
        b.disabled = false; enfocar();
        if (ok) window.Avisos.avisar("La llave de la " + num + " la tenemos nosotros.", { deshacer: () => anotarLlave(num, { nosotros: false, inscripcion: m.inscripcion, nombre: m.nombre, nota: m.nota }) });
      });
      b.setAttribute("aria-label", "La devolvió: llave de la habitación " + num);
      d.append(b);
      return d;
    }
    d.append(el("p", "w-full font-semibold", "🔑 Llave sin entregar"));
    // A quién: el encargado de esa noche de primero, y los demás de la habitación.
    const enc = encargadoDe(num, noche);
    const gente = enCuarto(num).sort((a, b) => (b === enc) - (a === enc) || a.nombre.localeCompare(b.nombre));
    const sel = el("select", "min-w-0 max-w-full flex-1 bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-sm");
    sel.setAttribute("aria-label", "A quién se le entrega la llave de la habitación " + num);
    gente.forEach((p) => { const o = el("option", "", p.nombre); o.value = clave(p); sel.append(o); });
    const otra = el("option", "", "Otra persona…"); otra.value = ""; sel.append(otra);
    const nombre = el("input", "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-sm");
    nombre.type = "text"; nombre.maxLength = 120; nombre.autocomplete = "off"; nombre.placeholder = "Nombre de quien se la lleva";
    nombre.setAttribute("aria-label", "Nombre de quien se lleva la llave de la habitación " + num);
    const ver = () => nombre.classList.toggle("hidden", !!sel.value);
    sel.addEventListener("change", () => { ver(); if (!sel.value) nombre.focus(); });
    ver();
    const b = boton("Entregar la llave", BOTON, async () => {
      const p = gente.find((x) => clave(x) === sel.value);
      const escrito = nombre.value.trim();
      if (!p && escrito.length < 2) { window.Avisos.avisar("Escribe el nombre de quien se lleva la llave.", { tipo: "error" }); nombre.focus(); return; }
      b.disabled = true;
      // Un acompañante no tiene inscripción propia: va por su nombre.
      await anotarLlave(num, { nosotros: false, inscripcion: p && p.persona === 0 ? p.inscripcion : null, nombre: p ? (p.persona === 0 ? null : p.nombre) : escrito });
      b.disabled = false; enfocar();
    });
    b.setAttribute("aria-label", "Entregar la llave de la habitación " + num);
    d.append(sel, b, nombre);
    return d;
  }

  function pintarMapas() {
    const caja = $("mapas"); caja.textContent = "";
    [3, 4].forEach((p) => { const d = el("div", "rounded-xl overflow-hidden border border-brand-200 dark:border-brand-700"); d.append(mapaPiso(p), ocupantesPiso(p)); caja.append(d); });
    const ley = $("leyenda"); ley.textContent = "";
    [["vacia", "Vacía"], ["parte", "Con gente"], ["llena", "Llena"], ["sobre", "Sobrecupo (alguien cambió sus fechas)"], ["cerrada", "No se presta"], ["reservada", "Reservada (organización)"]].forEach(([k, t]) => {
      const s = el("span", "inline-flex items-center gap-1");
      const m = el("span", "inline-block w-4 h-4 rounded border border-brand-700"); m.style.background = COLOR[k];
      s.append(m, document.createTextNode(t)); ley.append(s);
    });
    ley.append(el("span", "", "M mujeres · H hombres · X mixta (esa noche)"));
    ley.append(el("span", "", "★ invitado especial: lleva ropa de cama"));
    ley.append(el("span", "", "🔑 la llave ya se entregó (ahora, no por noche)"));
    const raya = (color, punteada, texto) => {
      const s = el("span", "inline-flex items-center gap-1");
      const m = el("span", "inline-block w-8 rounded"); m.style.height = "5px";
      m.style.background = punteada ? "repeating-linear-gradient(90deg, " + color + " 0 8px, transparent 8px 12px)" : color;
      s.append(m, document.createTextNode(texto)); ley.append(s);
    };
    raya("#1f5fa8", false, "Las dos habitaciones comparten baño");
    raya("#b91c1c", true, "⚠ Ese baño lo usan hombres y mujeres esa noche");
  }

  // ---------------------------------------------------------------- las colchonetas fuera de las habitaciones
  function pintarEspacios() {
    const caja = $("espacios"); caja.textContent = "";
    const lista = zonas().sort((a, b) => a.orden - b.orden);
    if (!lista.length) { caja.append(el("p", "text-sm text-brand-600 dark:text-brand-300", "Todavía no hay espacios con colchonetas.")); return; }
    lista.forEach((c) => {
      const n = ocupadasLaNoche(c.numero, noche), gente = enCuarto(c.numero);
      const todasConf = gente.length > 0 && gente.every((p) => p.confirmada_en);
      const sx = sexoDelCuarto(c.numero);
      const b = boton("", "text-left rounded-xl border-2 p-3 focus:outline-none focus-visible:ring-4 focus-visible:ring-accent-400 " + (abierto === c.numero ? "border-accent-500" : "border-brand-300 dark:border-brand-600"),
        () => { abierto = abierto === c.numero ? null : c.numero; pintar(); if (abierto) $("cuarto").focus(); }, { cuarto: c.numero, nivel: nivel(c) });
      // Fondo claro fijo (también en modo oscuro): el texto oscuro encima pasa de 10:1.
      b.style.background = COLOR[nivel(c)]; b.style.color = "#1a1a1a";
      b.setAttribute("aria-pressed", abierto === c.numero ? "true" : "false");
      b.setAttribute("aria-label", "Colchonetas en " + c.nombre + ": " + (c.se_presta ? n + " de " + c.capacidad + " esta noche" + (extrasLaNoche(c.numero, noche).length ? ", más " + extrasLaNoche(c.numero, noche).length + " de más (colchón o compartiendo cama)" : "") + (sx ? ", " + sx : "") + (gente.length ? (todasConf ? ", todas confirmadas" : ", con asignaciones sin confirmar") : "") : "no se presta"));
      b.append(el("span", "block font-bold", c.nombre), el("span", "block text-sm", (c.se_presta ? n + "/" + c.capacidad + " esta noche" + (todasConf ? " ✓" : "") : "no se presta") + (sx ? " · " + sx : "")));
      const barra = el("span", "block h-3 rounded mt-2 bg-white border border-brand-700 overflow-hidden");
      const lleno = el("span", "block h-full"); lleno.style.width = Math.min(100, c.capacidad ? Math.round(100 * n / c.capacidad) : 0) + "%"; lleno.style.background = "#1d4ed8";
      barra.append(lleno); b.append(barra);
      caja.append(b);
    });
  }
  $("espacio-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const nombre = $("espacio-nombre").value.trim(), cap = Number($("espacio-capacidad").value);
    const num = await llamar("metropolitano_albergue_espacio_crear", { p_nombre: nombre, p_capacidad: cap }, "Se agregó el espacio «" + nombre + "».");
    if (num) { $("espacio-nombre").value = ""; $("espacio-capacidad").value = ""; }
  });

  // ---------------------------------------------------------------- una habitación
  function filaPersona(p, extra, conHabitacion) {
    const li = el("li", "border border-brand-200 dark:border-brand-700 rounded-lg p-2 flex flex-wrap items-center gap-2");
    li.dataset.persona = clave(p);
    const e = edad(p.nacimiento);
    const info = el("div", "flex-1 min-w-[14rem]");
    const nom = el("p", "font-semibold", p.nombre + " · " + p.codigo);
    // La habitación que tiene, a la vista en su fila (pedido del dueño, 16/12/2026).
    if (conHabitacion && p.cuarto) {
      const chip = el("span", "ml-2 inline-block align-middle rounded-full border border-brand-700 px-2 py-0.5 text-xs font-bold",
        habitacionTexto(p));
      chip.style.background = "#fff1d6"; chip.style.color = "#1a1a1a";
      chip.dataset.habitacion = p.cuarto;
      nom.append(chip);
      if (p.extra) {
        const ce = el("span", "ml-2 inline-block align-middle rounded-full border border-brand-700 px-2 py-0.5 text-xs font-bold", "De más: " + EXTRA[p.extra]);
        ce.style.background = "#e5e7eb"; ce.style.color = "#1a1a1a";
        ce.dataset.extraChip = p.extra;
        nom.append(ce);
      }
    }
    info.append(nom);
    info.append(el("p", "text-xs text-brand-600 dark:text-brand-300",
      [rolTexto(p), sexoTexto(sexoEf(p)) + (PR.sexoDe(p).fuente === "parentesco" ? " (por el parentesco)" : ""), e != null ? (e < 18 ? "menor de edad (" + e + ")" : e + " años") : "", p.delegacion, "del " + diaCorto(p.desde) + " al " + diaCorto(p.hasta),
        p.pago_estado === "verificado" ? "" : "pago " + (p.pago_estado === "por_revisar" ? "por revisar" : p.pago_estado === "no_aplica" ? "no aplica" : p.pago_estado)].filter(Boolean).join(" · ")));
    li.append(info);
    li.append(marcaEspecial(p));
    if (extra) extra(li);
    return li;
  }
  // La casilla de invitado especial; GM, IM y WGM lo son por su título, sin casilla.
  function marcaEspecial(p) {
    if (tituloInvitado(p)) {
      const s = el("span", "text-xs font-semibold text-amber-900 dark:text-amber-200", "★ Titulado (" + p.titulo + "): ropa de cama");
      s.dataset.especialTitulado = clave(p);
      return s;
    }
    const l = el("label", "flex items-center gap-1 text-xs font-semibold");
    const c = el("input"); c.type = "checkbox"; c.checked = !!p.especial; c.dataset.especial = clave(p);
    c.addEventListener("change", () => llamar("metropolitano_albergue_especial_poner", { p_inscripcion: p.inscripcion, p_persona: p.persona, p_si: c.checked },
      c.checked ? p.nombre + " quedó como invitado especial: lleva ropa de cama." : p.nombre + " ya no es invitado especial."));
    l.append(c, document.createTextNode("★ Invitado especial (ropa de cama)"));
    return l;
  }

  // ---------------------------------------------------------------- la lista para limpieza
  // Para la noche elegida: primero las habitaciones con invitados especiales
  // (llevan toda la ropa de cama y van de primeras), después las demás con
  // gente, cada una con cuántos juegos de ropa de cama y quién llega esa noche
  // (lo que hay que tener listo antes de que entre). Solo nombres de los
  // especiales: limpieza no necesita la lista de todos.
  function pintarLimpieza() {
    const caja = $("limpieza"); caja.textContent = "";
    const t = el("h2", "font-serif text-2xl font-bold text-brand-800 dark:text-white mb-1", "Para limpieza: la noche del " + nocheLarga(noche)); t.id = "limpieza-titulo";
    caja.append(t);
    const lista = cuartos.filter((c) => c.se_presta && enCuarto(c.numero).some((p) => duerme(p, noche)));
    const con = lista.filter((c) => especialesLaNoche(c.numero, noche).length);
    const sin = lista.filter((c) => !especialesLaNoche(c.numero, noche).length);
    const juegos = con.reduce((a, c) => a + especialesLaNoche(c.numero, noche).length, 0);
    caja.append(el("p", "text-sm mb-3", con.length
      ? con.length + (con.length === 1 ? " habitación lleva" : " habitaciones llevan") + " ropa de cama (" + juegos + (juegos === 1 ? " juego" : " juegos") + "): van de primeras. Después, " + sin.length + (sin.length === 1 ? " habitación más con gente." : " habitaciones más con gente.")
      : "Esa noche no hay invitados especiales. " + sin.length + (sin.length === 1 ? " habitación con gente." : " habitaciones con gente.")));
    if (!lista.length) return;
    const ol = el("ol", "space-y-1 text-sm list-decimal pl-6"); ol.id = "limpieza-lista";
    con.concat(sin).forEach((c) => {
      const esp = especialesLaNoche(c.numero, noche);
      const aqui = enCuarto(c.numero).filter((p) => duerme(p, noche));
      const llegan = aqui.filter((p) => p.desde === noche);
      const li = el("li", esp.length ? "font-semibold" : "");
      li.dataset.limpieza = c.numero;
      li.textContent = (esZona(c) ? "Colchonetas en «" + c.nombre + "»" : "Habitación " + c.numero + " (" + (c.piso === 3 ? "3.er" : "4.º") + " piso)") + " · " + aqui.length + (aqui.length === 1 ? " persona" : " personas")
        + (esp.length ? " · ★ ropa de cama: " + esp.length + (esp.length === 1 ? " juego" : " juegos") + " (" + esp.map((p) => p.nombre).join(", ") + ")" : "")
        + (llegan.length ? " · " + (llegan.length === 1 ? "1 llega" : llegan.length + " llegan") + " esa noche" : "")
        + (aqui.filter((p) => p.extra === "colchon").length ? " · " + aqui.filter((p) => p.extra === "colchon").length + (aqui.filter((p) => p.extra === "colchon").length === 1 ? " colchón extra" : " colchones extra") : "");
      ol.append(li);
    });
    caja.append(ol);
  }

  // ---------------------------------------------------------------- las fotos de cada tipo de habitación
  // Las tomó el dueño el 8/12/2026 (img/albergue/, achicadas y sin los datos de la
  // cámara ni la ubicación). Son de UNA habitación de cada tipo, no de cada número.
  // De las de camarotes no se sabe todavía cuál es de 4, de 6 o de 12; el baño con
  // tina se vio en una habitación de baño propio y el de cubículos en una de camarotes.
  const FOTO = (archivo, alt) => ({ src: "img/albergue/" + archivo + ".jpg", alt });
  const FOTOS = {
    matrimoniales: [FOTO("matrimoniales-1", "Habitación de 2 matrimoniales: dos camas con mesitas de noche y ventana"), FOTO("matrimoniales-2", "Habitación de 2 matrimoniales vista desde la puerta")],
    king: [FOTO("king-1", "Habitación con una cama grande, cómoda con espejo, escritorio y mesa redonda")],
    camarotes: [FOTO("camarotes-1", "Habitación grande con camarotes junto a las ventanas"), FOTO("camarotes-2", "Habitación con varios camarotes de colchón azul"),
      FOTO("camarotes-3", "Habitación con camarotes y cómoda con espejo"), FOTO("camarotes-4", "Habitación con camarotes, escritorio y la puerta al fondo")],
    banoPropio: [FOTO("bano-propio-1", "Baño con tina, inodoro y lavatorio")],
    banoCubiculos: [FOTO("bano-cubiculos-1", "Baño con varios lavatorios, espejo largo y cubículos"), FOTO("bano-cubiculos-2", "Baño con fila de cubículos")],
  };
  function fotosDelTipo(c) {
    const tipo = /king/i.test(c.camas) ? "king" : /matrimonial/i.test(c.camas) ? "matrimoniales" : /individual/i.test(c.camas) ? "camarotes" : null;
    const d = el("details", "mb-3 rounded-lg border border-brand-200 dark:border-brand-700 p-2");
    d.id = "cuarto-fotos";
    // Se vuelve a pintar con cada cambio: que no se cierre solo.
    d.open = fotosAbiertas;
    d.addEventListener("toggle", () => { fotosAbiertas = d.open; });
    if (!tipo) return d;
    const lista = FOTOS[tipo].concat(tipo === "camarotes" ? FOTOS.banoCubiculos : FOTOS.banoPropio);
    const s = el("summary", "cursor-pointer text-sm font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Fotos de este tipo de habitación (" + lista.length + ")");
    d.append(s);
    d.append(el("p", "text-xs text-brand-600 dark:text-brand-300 my-2", "Fotos de referencia del 8/12/2026: son de una habitación de este tipo, no necesariamente de la " + c.numero + "."
      + (tipo === "camarotes" ? " Todavía no se sabe cuáles son de 4, de 6 o de 12 camas." : "")));
    const g = el("div", "grid grid-cols-2 sm:grid-cols-3 gap-2");
    lista.forEach((f) => {
      const a = el("a", "block rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
      a.href = f.src; a.target = "_blank"; a.rel = "noopener";
      const im = el("img", "w-full h-32 object-cover rounded");
      im.src = f.src; im.alt = f.alt; im.loading = "lazy"; im.decoding = "async";
      a.append(im);
      g.append(a);
    });
    d.append(g);
    return d;
  }

  function pintarCuarto() {
    const caja = $("cuarto"); caja.textContent = "";
    const c = cuartos.find((x) => x.numero === abierto);
    caja.classList.toggle("hidden", !c);
    if (!c) return;
    const cab = el("div", "flex flex-wrap items-start justify-between gap-2 mb-2");
    const zona = esZona(c);
    const t = el("h2", "font-serif text-2xl font-bold text-brand-800 dark:text-white", zona ? "Colchonetas: " + c.nombre : "Habitación " + c.numero); t.id = "cuarto-titulo";
    cab.append(t, boton("Cerrar", BOTON_SUAVE, () => { abierto = null; pintar(); }));
    caja.append(cab);
    caja.append(el("p", "text-sm mb-3", (zona ? "Fuera de las habitaciones (" + c.numero + ")" : (c.piso === 3 ? "3.er piso" : "4.º piso") + " · " + c.camas + (c.area ? " · " + c.area + " m²" : "")) + " · capacidad " + c.capacidad
      + (c.se_presta ? "" : " · no se presta") + " · la noche del " + nocheLarga(noche) + ": " + ocupadasLaNoche(c.numero, noche) + " de " + c.capacidad + masExtras(c.numero, noche)));
    const otroBano = conBano(c.numero);
    if (otroBano) {
      const allaBano = enCuarto(otroBano).filter((p) => duerme(p, noche));
      const sxOtro = sexoDelCuarto(otroBano);
      const pb = el("p", "text-sm mb-3 " + (banoMixto(c.numero) ? "font-semibold text-red-800 dark:text-red-200" : "text-brand-800 dark:text-brand-100"),
        (banoMixto(c.numero) ? "⚠ " : "🚿 ") + "Comparte baño con la " + otroBano + ": "
        + (allaBano.length ? allaBano.length + (allaBano.length === 1 ? " persona" : " personas") + " esa noche" + (sxOtro ? " (" + sxOtro + ")" : "") : "vacía esa noche")
        + (banoMixto(c.numero) ? ". Ese baño lo usan hombres y mujeres." : "."));
      pb.id = "cuarto-bano";
      caja.append(pb);
    }
    if (c.reservada_para) {
      const pr = el("p", "text-sm font-semibold mb-3 text-amber-900 dark:text-amber-200", "Reservada para " + c.reservada_para + ": no se le asigna a nadie.");
      pr.id = "cuarto-reservada";
      caja.append(pr);
    }
    if (!zona && c.se_presta) { const ll = bloqueLlave(c.numero, "panel"); ll.classList.add("mb-3"); caja.append(ll); }
    if (!zona) caja.append(fotosDelTipo(c));

    // Capacidad y si se presta.
    const f = el("form", "flex flex-wrap items-end gap-3 mb-3");
    const lc = el("label", "text-xs font-semibold", "Capacidad");
    const cap = el("input", "block w-24 bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-sm"); cap.type = "number"; cap.min = "0"; cap.max = zona ? "400" : "20"; cap.value = c.capacidad; cap.id = "cuarto-capacidad";
    lc.append(cap);
    const lp = el("label", "flex items-center gap-2 text-sm"); const pr = el("input"); pr.type = "checkbox"; pr.checked = c.se_presta; pr.id = "cuarto-presta"; lp.append(pr, document.createTextNode("Se presta"));
    const g = el("button", BOTON, zona ? "Guardar el espacio" : "Guardar la habitación"); g.type = "submit";
    f.append(lc, lp, g);
    // Reservarla para alguien que no está inscrito (la organización), o quitar la reserva.
    const fr = el("form", "flex flex-wrap items-end gap-3 mb-3");
    const lr = el("label", "text-xs font-semibold flex-1 min-w-[16rem]", "Reservada para (alguien que no está inscrito, como la organización)");
    const rv = el("input", "block w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-sm");
    rv.type = "text"; rv.maxLength = 120; rv.value = c.reservada_para || ""; rv.id = "cuarto-reserva";
    lr.append(rv);
    const gr = el("button", BOTON, c.reservada_para ? "Guardar la reserva" : "Reservarla"); gr.type = "submit";
    fr.append(lr, gr);
    if (c.reservada_para) fr.append(boton("Quitar la reserva", BOTON_SUAVE, () => llamar("metropolitano_albergue_reservar", { p_numero: c.numero, p_para: null }, "Se quitó la reserva de " + lugar(c.numero) + "."), { quitarReserva: c.numero }));
    fr.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const para = rv.value.trim();
      if (!para) { window.Avisos.avisar("Escribe para quién queda reservada."); rv.focus(); return; }
      llamar("metropolitano_albergue_reservar", { p_numero: c.numero, p_para: para }, lugar(c.numero).replace(/^la/, "La") + " quedó reservada para " + para + ".");
    });
    f.addEventListener("submit", (ev) => { ev.preventDefault(); llamar("metropolitano_albergue_cuarto", { p_numero: c.numero, p_capacidad: Number(cap.value), p_se_presta: pr.checked }, "Se guardó " + (zona ? "«" + c.nombre + "»" : "la habitación " + c.numero) + "."); });
    // Un espacio con colchonetas vacío se puede quitar (las habitaciones no).
    if (zona && !enCuarto(c.numero).length) {
      f.append(boton("Quitar este espacio", BOTON_SUAVE, async () => {
        if (!(await window.Avisos.confirmar("Se quita el espacio «" + c.nombre + "».", { aceptar: "Quitarlo" }))) return;
        const hecho = "Se quitó «" + c.nombre + "».";
        abierto = null;
        await llamar("metropolitano_albergue_espacio_quitar", { p_numero: c.numero }, hecho);
      }));
    }
    caja.append(f);
    if (!zona) caja.append(fr);

    const gente = enCuarto(c.numero).sort((a, b) => a.desde.localeCompare(b.desde));
    const camarotes = conCamarotes(c);
    if (camarotes) {
      // Cuántas camas de cada lado quedan esta noche, escrito (no solo con color).
      const ab = enLadoLaNoche(c.numero, "abajo", noche), ar = enLadoLaNoche(c.numero, "arriba", noche);
      const sinDecidir = gente.filter((p) => duerme(p, noche) && !p.cama && !p.extra).length;
      const ca = camasDeLado(c, "abajo"), cr = camasDeLado(c, "arriba");
      const pc = el("p", "text-sm mb-3", "Camarotes, la noche del " + nocheLarga(noche) + ": abajo " + ab + " de " + ca + " · arriba " + ar + " de " + cr
        + (sinDecidir ? " · " + sinDecidir + " sin cama decidida" : ""));
      pc.id = "cuarto-camas";
      caja.append(pc);
      if (ab > ca || ar > cr) {
        caja.append(el("p", "text-sm font-semibold text-red-800 dark:text-red-300 mb-3",
          "Hay más personas de las que caben " + (ab > ca ? "abajo" : "arriba") + " esta noche (bajó la capacidad): cambia a alguien de cama."));
      }
    }
    const enc = encargadoDe(c.numero, noche);
    if (enc) {
      const be = el("div", "mb-3 rounded-xl border-2 border-amber-700 p-3");
      be.id = "cuarto-encargado";
      be.append(bloqueEncargado(enc, c.numero, noche, true));
      // Elegirlo a mano, entre quienes están asignados a la habitación (cualquier
      // noche); «Automático» vuelve a la regla.
      const le = el("label", "block text-xs font-semibold mt-3", "Elegir el encargado");
      const se = el("select", "block max-w-full mt-1 bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-sm");
      se.id = "cuarto-encargado-elegir";
      const elegido = elegidoDe(c.numero);
      se.append(new Option("Automático (por la regla)", "", false, !elegido));
      gente.forEach((p) => se.append(new Option(p.nombre + " · " + rolTexto(p) + (duerme(p, noche) ? "" : " (no duerme esta noche)"), clave(p), false, !!elegido && clave(elegido) === clave(p))));
      se.addEventListener("change", () => {
        const p = gente.find((x) => clave(x) === se.value);
        llamar("metropolitano_albergue_encargado_poner", { p_cuarto: c.numero, p_inscripcion: p ? p.inscripcion : null, p_persona: p ? p.persona : null },
          p ? p.nombre + " quedó como " + (sexoEf(p) === "f" ? "encargada" : "encargado") + " de " + lugar(c.numero) + "." : lugar(c.numero).replace(/^la/, "La") + " vuelve al encargado automático.");
      });
      le.append(se);
      be.append(le);
      if (c.encargado_inscripcion && !elegido) be.append(el("p", "text-xs font-semibold text-amber-900 dark:text-amber-200 mt-1", "Quien se eligió a mano ya no está en esta habitación: manda la regla automática."));
      caja.append(be);
    }
    caja.append(el("h3", "font-semibold mb-1", gente.length ? "Asignadas aquí (" + gente.length + ")" : "Nadie asignado todavía"));
    const ul = el("ul", "space-y-2 mb-3");
    gente.forEach((p) => ul.append(filaPersona(p, (li) => {
      if (enc && clave(enc) === clave(p)) li.append(el("span", "text-xs font-semibold text-amber-900 dark:text-amber-200", "★ " + (sexoEf(p) === "f" ? "Encargada" : "Encargado")));
      li.append(el("span", "text-xs font-semibold " + (p.confirmada_en ? "text-green-800 dark:text-green-300" : "text-amber-800 dark:text-amber-300"),
        p.confirmada_en ? "✓ Confirmada" : "Sin confirmar"));
      if (!duerme(p, noche)) li.append(el("span", "text-xs", "(no duerme esta noche)"));
      if (!zona && p.extra) {
        // Pasarlo a una cama, o cambiar cómo duerme de más.
        const lx = el("label", "text-xs font-semibold flex items-center gap-1", "De más");
        const sx = el("select", "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-sm");
        sx.dataset.extra = clave(p);
        [["colchon", EXTRA.colchon], ["comparte", EXTRA.comparte], ["", "pasarlo a una cama"]].forEach(([v, t]) => sx.append(new Option(t, v, false, p.extra === v)));
        sx.addEventListener("change", () => (sx.value
          ? asignarExtra(p, c.numero, sx.value, p.nombre + " queda en la " + c.numero + ": " + EXTRA[sx.value] + ".")
          : asignar(p, c.numero, p.nombre + " pasa a una cama de la " + c.numero + ".")));
        lx.append(sx);
        li.append(lx);
      }
      if (camarotes && !p.extra) {
        const lc = el("label", "text-xs font-semibold flex items-center gap-1", "Cama");
        const sc = el("select", "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-sm");
        sc.dataset.cama = clave(p);
        [["", "sin decidir"], ["abajo", "abajo"], ["arriba", "arriba"]].forEach(([v, t]) => sc.append(new Option(t, v, false, (p.cama || "") === v)));
        sc.addEventListener("change", () => ponerCama(p, sc.value, sc.value ? p.nombre + " duerme " + sc.value + " en la " + c.numero + "." : p.nombre + " quedó sin cama decidida."));
        lc.append(sc);
        li.append(lc);
        if (convieneAbajo(p) && p.cama !== "abajo") {
          li.append(el("span", "text-xs font-semibold text-amber-800 dark:text-amber-300", "Le conviene la de abajo (" + edad(p.nacimiento) + " años)"));
        }
      }
      li.append(p.confirmada_en
        ? boton("Deshacer la confirmación", BOTON_SUAVE, () => confirmar([p], false, p.nombre + " quedó sin confirmar."))
        : boton("Confirmar", BOTON, () => confirmar([p], true, "Se confirmó a " + p.nombre + " en " + lugar(c.numero) + ".")));
      li.append(boton("Sacar", BOTON_SUAVE, async () => {
        if (p.confirmada_en && !(await window.Avisos.confirmar(p.nombre + " ya tiene confirmado su lugar en " + lugar(c.numero) + " y lo ve en «Mi inscripción». ¿Sacarla de todos modos?", { aceptar: "Sacarla" }))) return;
        asignar(p, null, "Se sacó a " + p.nombre + " de " + lugar(c.numero) + ".");
      }));
    }, true)));
    caja.append(ul);

    // Agregar a alguien que quepa todas sus noches.
    if (disponible(c)) {
      const caben = personas.filter((p) => !p.cuarto && cabe(c, p));
      const fa = el("form", "flex flex-wrap items-end gap-2");
      const la = el("label", "text-xs font-semibold flex-1 min-w-[16rem]", "Agregar a alguien (solo salen quienes caben todas sus noches)");
      const sel = el("select", "block w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm"); sel.id = "cuarto-agregar";
      sel.append(new Option(caben.length ? "Elige a una persona…" : "Nadie por asignar cabe aquí", ""));
      caben.forEach((p) => sel.append(new Option(p.nombre + " · " + (sexoEf(p) === "f" ? "M" : sexoEf(p) === "m" ? "H" : "?") + " · " + (p.delegacion || "sin delegación") + " · " + diaCorto(p.desde) + "–" + diaCorto(p.hasta) + etiquetaCompas(p), clave(p))));
      la.append(sel);
      const b = el("button", BOTON, "Asignar aquí"); b.type = "submit";
      fa.append(la, b);
      // Al elegir a alguien, si trae acompañantes (o es acompañante de alguien), a
      // la vista antes de asignar, con la casilla para meterlos juntos.
      const aviso = el("div", "basis-full text-sm"); aviso.id = "cuarto-agregar-compas"; aviso.setAttribute("aria-live", "polite");
      let juntos = null;
      sel.addEventListener("change", () => {
        const p = personas.find((x) => clave(x) === sel.value);
        juntos = pintarAvisoCompas(aviso, p, c, true);
      });
      fa.append(aviso);
      fa.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const p = personas.find((x) => clave(x) === sel.value);
        if (!p) return;
        const sinCuarto = juntos && juntos.checked ? compasDe(p).filter((x) => !x.cuarto) : [];
        if (sinCuarto.length) asignarVarios([p, ...sinCuarto], c.numero, (sinCuarto.length + 1) + " personas (" + p.nombre + " y sus compañeros de inscripción) quedaron en " + lugar(c.numero) + " (sin confirmar).");
        else asignar(p, c.numero, p.nombre + " quedó en " + lugar(c.numero) + " (sin confirmar).");
      });
      caja.append(fa);
      if (!zona) caja.append(formExtra(c));
    }
  }

  /* Los acompañantes al agregar a alguien a mano (pedido del dueño, 17/12/2026:
     «darme vista, si voy a agregar a una persona, si trae acompañantes»). Los
     de una inscripción son quien se inscribió (persona 0) y sus acompañantes. */
  const compasDe = (p) => personas.filter((x) => x.inscripcion === p.inscripcion && x.persona !== p.persona);
  // Lo que se agrega al nombre en la lista para elegir: se ve antes de abrirla.
  function etiquetaCompas(p) {
    const otros = compasDe(p);
    if (p.persona > 0) return " · acompañante de " + (p.acompanante_de || "otra persona");
    return otros.length ? " · trae " + otros.length + (otros.length === 1 ? " acompañante" : " acompañantes") : "";
  }
  // ¿Caben todos (p y sus compañeros sin habitación) en c, cada noche?
  function cabenJuntos(c, grupo) {
    return NOCHES.every((n) => ocupadasLaNoche(c.numero, n, null) + grupo.filter((x) => duerme(x, n)).length <= c.capacidad);
  }
  // Pinta en `caja` quiénes vienen con p y dónde está cada uno. Con `casilla`,
  // agrega «Asignar también a…» (marcada si caben). Devuelve la casilla o null.
  function pintarAvisoCompas(caja, p, c, casilla) {
    caja.textContent = "";
    if (!p) return null;
    const otros = compasDe(p);
    if (!otros.length) { caja.append(el("p", "text-xs text-brand-600 dark:text-brand-300", p.nombre + ": no trae acompañantes en su inscripción.")); return null; }
    const marco = el("div", "rounded-lg border-2 border-amber-700 p-2 space-y-1");
    marco.style.background = "#fff1d6"; marco.style.color = "#1a1a1a";
    marco.dataset.avisoCompas = String(otros.length);
    const titulo = p.persona === 0
      ? "👥 " + p.nombre + " trae " + otros.length + (otros.length === 1 ? " acompañante" : " acompañantes") + ": ocupan " + (otros.length + 1) + " camas en total."
      : "👥 " + p.nombre + " es acompañante de " + (p.acompanante_de || "otra persona") + ": en su inscripción vienen " + (otros.length + 1) + " personas.";
    marco.append(el("p", "font-semibold", titulo));
    const ul = el("ul", "list-disc pl-5 text-xs");
    otros.forEach((x) => {
      const quien = x.persona === 0 ? x.nombre + " (quien se inscribió)" : x.nombre + (x.parentesco ? " (" + x.parentesco + ")" : "");
      const e = edad(x.nacimiento);
      ul.append(el("li", "", quien + (e != null ? " · " + e + " años" : "") + " · del " + diaCorto(x.desde) + " al " + diaCorto(x.hasta) + " · "
        + (x.cuarto ? "ya está en " + lugar(x.cuarto) + (x.extra ? " (de más)" : "") : "sin habitación todavía")));
    });
    marco.append(ul);
    const sinCuarto = otros.filter((x) => !x.cuarto);
    let chk = null;
    if (casilla && sinCuarto.length) {
      const ok = cabenJuntos(c, [p, ...sinCuarto]);
      const l = el("label", "flex items-center gap-2 text-xs font-semibold");
      chk = el("input"); chk.type = "checkbox"; chk.id = "cuarto-agregar-juntos"; chk.checked = ok; chk.disabled = !ok;
      l.append(chk, document.createTextNode(ok
        ? "Asignar también aquí a " + (sinCuarto.length === 1 ? sinCuarto[0].nombre : "los " + sinCuarto.length + " sin habitación")
        : "No caben todos aquí (" + (sinCuarto.length + 1) + " camas): se asigna solo a " + p.nombre));
      marco.append(l);
    }
    caja.append(marco);
    return chk;
  }
  async function asignarVarios(lista, num, hecho) {
    for (const x of lista) {
      const { error } = await window.sb.rpc("metropolitano_albergue_asignar", { p_inscripcion: x.inscripcion, p_persona: x.persona, p_cuarto: num });
      if (error) { window.Avisos.avisar(x.nombre + ": " + error.message, { tipo: "error" }); await cargar(); return; }
    }
    $("estado").textContent = hecho;
    await cargar();
  }
  // Alguien de más, aunque la habitación esté llena (pedido del dueño, 17/12/2026):
  // en un colchón extra o compartiendo cama (una familia de 3 en una de 2). No
  // cuenta contra la capacidad. Salen todas las personas sin habitación.
  function formExtra(c) {
    const fx = el("form", "flex flex-wrap items-end gap-2 mt-3 pt-3 border-t border-brand-200 dark:border-brand-700");
    fx.id = "cuarto-extra";
    const sinCuarto = personas.filter((p) => !p.cuarto);
    const lp = el("label", "text-xs font-semibold flex-1 min-w-[16rem]", "Agregar a alguien de más (colchón extra o compartiendo cama: no cuenta en la capacidad)");
    const sel = el("select", "block w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm"); sel.id = "cuarto-extra-persona";
    sel.append(new Option(sinCuarto.length ? "Elige a una persona…" : "Todas tienen habitación", ""));
    // Primero la gente de las inscripciones que ya están en esta habitación (la familia).
    const deAqui = new Set(enCuarto(c.numero).map((p) => p.inscripcion));
    sinCuarto.slice().sort((a, b) => (deAqui.has(b.inscripcion) - deAqui.has(a.inscripcion)) || a.nombre.localeCompare(b.nombre)).forEach((p) =>
      sel.append(new Option((deAqui.has(p.inscripcion) ? "★ " : "") + p.nombre + " · " + rolTexto(p) + " · " + diaCorto(p.desde) + "–" + diaCorto(p.hasta) + (p.persona === 0 ? etiquetaCompas(p) : ""), clave(p))));
    lp.append(sel);
    const lc = el("label", "text-xs font-semibold", "Cómo");
    const como = el("select", "block bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm"); como.id = "cuarto-extra-como";
    como.append(new Option("Colchón extra", "colchon"), new Option("Comparte cama", "comparte"));
    lc.append(como);
    const b = el("button", BOTON, "Agregar de más"); b.type = "submit";
    fx.append(lp, lc, b);
    // También aquí, a la vista si trae acompañantes (sin casilla: cada uno va de más por su lado).
    const aviso = el("div", "basis-full text-sm"); aviso.id = "cuarto-extra-compas"; aviso.setAttribute("aria-live", "polite");
    sel.addEventListener("change", () => pintarAvisoCompas(aviso, personas.find((x) => clave(x) === sel.value), c, false));
    fx.append(aviso);
    fx.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const p = personas.find((x) => clave(x) === sel.value);
      if (!p) { window.Avisos.avisar("Elige a la persona que va de más."); sel.focus(); return; }
      if (nochesDe(p).some((n) => extrasLaNoche(c.numero, n).length >= MAX_EXTRAS)) { window.Avisos.avisar("La " + c.numero + " ya tiene " + MAX_EXTRAS + " personas de más alguna de sus noches."); return; }
      asignarExtra(p, c.numero, como.value, p.nombre + " quedó en la " + c.numero + ": " + EXTRA[como.value] + " (sin confirmar).");
    });
    return fx;
  }

  // ---------------------------------------------------------------- por asignar
  function opcionesCuartos(p, sel, conCompas) {
    sel.append(new Option("Habitación…", ""));
    [3, 4].forEach((piso) => {
      const og = document.createElement("optgroup"); og.label = piso === 3 ? "3.er piso" : "4.º piso";
      cuartos.filter((c) => c.piso === piso && disponible(c)).forEach((c) => {
        const ok = cabe(c, p);
        const libres = Math.min(...nochesDe(p).map((n) => c.capacidad - ocupadasLaNoche(c.numero, n, clave(p))));
        const ob = conBano(c.numero);
        const o = new Option(c.numero + " · " + c.camas + " · " + (ok ? libres + " libre" + (libres === 1 ? "" : "s") : "llena alguna noche") + (sexoDelCuarto(c.numero) ? " · " + sexoDelCuarto(c.numero) : "")
          + (ob ? " · baño con la " + ob + (sexoDelCuarto(ob) ? " (" + sexoDelCuarto(ob) + ")" : "") : ""), c.numero);
        o.disabled = !ok;
        if (conCompas && libres < conCompas) o.textContent += " (no caben todos)";
        og.append(o);
      });
      sel.append(og);
    });
    const zs = zonas().filter(disponible);
    if (zs.length) {
      const og = document.createElement("optgroup"); og.label = "Colchonetas fuera de las habitaciones";
      zs.forEach((c) => {
        const ok = cabe(c, p);
        const libres = Math.min(...nochesDe(p).map((n) => c.capacidad - ocupadasLaNoche(c.numero, n, clave(p))));
        const o = new Option(c.nombre + " · " + (ok ? libres + " libre" + (libres === 1 ? "" : "s") : "lleno alguna noche") + (sexoDelCuarto(c.numero) ? " · " + sexoDelCuarto(c.numero) : ""), c.numero);
        o.disabled = !ok;
        if (conCompas && libres < conCompas) o.textContent += " (no caben todos)";
        og.append(o);
      });
      sel.append(og);
    }
  }

  // El sexo de un acompañante (o de quien no lo tiene): deducido del parentesco o puesto a mano.
  function selectorSexo(p) {
    const l = el("label", "text-xs font-semibold flex items-center gap-1", "Sexo");
    const s = el("select", "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-sm");
    s.dataset.sexo = clave(p);
    const sin = PR.sexoDe(Object.assign({}, p, { sexo_a_mano: null }));
    const auto = sin.sexo ? "deducido: " + sexoTexto(sin.sexo) + (sin.fuente === "parentesco" ? " (de «" + p.parentesco + "»)" : "") : "sin dato";
    [["", auto], ["f", "mujer"], ["m", "hombre"]].forEach(([v, t]) => s.append(new Option(t, v, false, (p.sexo_a_mano || "") === v)));
    s.addEventListener("change", () => llamar("metropolitano_albergue_sexo_poner", { p_inscripcion: p.inscripcion, p_persona: p.persona, p_sexo: s.value || null },
      s.value ? p.nombre + " quedó como " + sexoTexto(s.value) + "." : p.nombre + " vuelve al sexo deducido."));
    l.append(s);
    return l;
  }

  // ---------------------------------------------------------------- la propuesta automática
  const proponer = () => PR.proponer({ noches: NOCHES, cuartos, personas });
  function pintarPropuesta() {
    const caja = $("propuesta"); caja.textContent = "";
    caja.classList.toggle("hidden", !propuesta);
    if (!propuesta) return;
    const { asignaciones, sinLugar, sinSexo } = propuesta;
    const cab = el("div", "flex flex-wrap items-start justify-between gap-2 mb-2");
    const t = el("h2", "font-serif text-2xl font-bold text-brand-800 dark:text-white", "Propuesta automática"); t.id = "propuesta-titulo";
    cab.append(t);
    caja.append(cab);
    const nCuartos = new Set(asignaciones.map((a) => a.cuarto)).size;
    const resumen = el("p", "text-sm mb-2", asignaciones.length
      ? "Propone lugar para " + asignaciones.length + (asignaciones.length === 1 ? " persona" : " personas") + " en " + nCuartos + (nCuartos === 1 ? " habitación o espacio" : " habitaciones o espacios") + "."
        + (sinLugar.length ? " " + sinLugar.length + (sinLugar.length === 1 ? " queda" : " quedan") + " sin lugar." : "")
        + " Lo ya asignado no se toca, y lo que apliques queda sin confirmar."
      : "No encontró lugar para nadie" + (sinLugar.length ? ": " + sinLugar.length + " sin lugar." : "."));
    resumen.id = "propuesta-resumen";
    caja.append(resumen);
    if (sinSexo.length) {
      const av = el("p", "text-sm font-semibold mb-2 text-amber-900 dark:text-amber-200",
        (sinSexo.length === 1 ? "1 persona no tiene" : sinSexo.length + " personas no tienen") + " dato de sexo y cuenta" + (sinSexo.length === 1 ? "" : "n") + " como grupo mixto: corrígelo en «Por asignar» (" + sinSexo.map((p) => p.nombre).join(", ") + ") y la propuesta se vuelve a armar.");
      av.id = "propuesta-sin-sexo";
      caja.append(av);
    }
    const ul = el("ul", "space-y-2 mb-3"); ul.id = "propuesta-lista";
    cuartos.filter((c) => asignaciones.some((a) => a.cuarto === c.numero)).forEach((c) => {
      const li = el("li", "border border-brand-200 dark:border-brand-700 rounded-lg p-2");
      li.dataset.propuestaCuarto = c.numero;
      const ya = enCuarto(c.numero).length;
      li.append(el("p", "font-semibold", (esZona(c) ? "Colchonetas: " + c.nombre : "Habitación " + c.numero + " · " + c.camas) + (ya ? " · ya hay " + ya + " asignada" + (ya === 1 ? "" : "s") : "")));
      const ul2 = el("ul", "text-sm");
      asignaciones.filter((a) => a.cuarto === c.numero).forEach((a) => {
        const l2 = el("li", "", a.p.nombre + " · " + a.p.codigo + " · " + sexoTexto(sexoEf(a.p)) + " — " + a.razon);
        l2.dataset.propuestaPersona = clave(a.p);
        ul2.append(l2);
      });
      li.append(ul2);
      ul.append(li);
    });
    caja.append(ul);
    if (sinLugar.length) {
      caja.append(el("h3", "font-semibold mb-1", "Sin lugar (" + sinLugar.length + ")"));
      const us = el("ul", "text-sm mb-3 list-disc pl-5"); us.id = "propuesta-sin-lugar";
      sinLugar.forEach((p) => { const l3 = el("li", "", p.nombre + " · " + p.codigo + (PR.esMenor(p) ? " · menor de edad: no comparte con adultos de otra inscripción" : "")); l3.dataset.propuestaPersona = clave(p); us.append(l3); });
      caja.append(us);
    }
    const acc = el("div", "flex flex-wrap gap-2");
    if (asignaciones.length) {
      const ap = boton(asignaciones.length === 1 ? "Aplicar la propuesta (1 persona)" : "Aplicar la propuesta (" + asignaciones.length + " personas)", BOTON, aplicarPropuesta);
      ap.id = "propuesta-aplicar";
      acc.append(ap);
    }
    const de = boton("Descartar la propuesta", BOTON_SUAVE, () => { propuesta = null; pintar(); $("proponer").focus(); });
    de.id = "propuesta-descartar";
    acc.append(de);
    caja.append(acc);
  }
  async function aplicarPropuesta() {
    const lista = propuesta ? propuesta.asignaciones : [];
    if (!lista.length) return;
    const n = lista.length;
    if (!(await window.Avisos.confirmar((n === 1 ? "Se asigna 1 persona" : "Se asignan " + n + " personas") + " como dice la propuesta, sin confirmar: nadie ve su habitación hasta que la confirmes.",
      { aceptar: n === 1 ? "Asignarla" : "Asignar las " + n }))) return;
    const { error } = await window.sb.rpc("metropolitano_albergue_asignar_varios", { p_lista: lista.map((a) => ({ inscripcion: a.inscripcion, persona: a.persona, cuarto: a.cuarto })) });
    if (error) { window.Avisos.avisar("No se aplicó nada: " + error.message, { tipo: "error" }); await cargar(); return; }
    propuesta = null;
    $("estado").textContent = (n === 1 ? "Se asignó 1 persona" : "Se asignaron " + n + " personas") + " con la propuesta (sin confirmar).";
    await cargar();
  }
  $("proponer").addEventListener("click", () => {
    if (!personas.some((p) => !p.cuarto)) { window.Avisos.avisar("Todas las personas tienen habitación: no hay nada que proponer."); return; }
    propuesta = proponer();
    pintar();
    $("propuesta").focus();
  });

  function pintarPendientes() {
    const ul = $("pendientes"); ul.textContent = "";
    const q = $("buscar").value.trim();
    const fs = $("f-sexo").value;
    const lista = personas.filter((p) => !p.cuarto)
      .filter((p) => !q || coincide(p, q))
      .filter((p) => !fs || (fs === "-" ? !sexoEf(p) : sexoEf(p) === fs));
    if (!lista.length) { ul.append(el("li", "text-sm text-brand-600 dark:text-brand-300", personas.some((p) => !p.cuarto) ? "Nadie con ese filtro." : "Todas las personas tienen habitación.")); return; }
    lista.forEach((p) => ul.append(filaPersona(p, (li) => {
      li.classList.add("bg-white", "dark:bg-brand-900");
      if (p.persona > 0 || !p.sexo || p.sexo_a_mano) li.append(selectorSexo(p));
      // Quienes vienen en la misma inscripción y tampoco tienen habitación: se pueden asignar juntos.
      const compas = personas.filter((x) => x.inscripcion === p.inscripcion && x.persona !== p.persona && !x.cuarto);
      const sel = el("select", "max-w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-sm");
      sel.setAttribute("aria-label", "Habitación para " + p.nombre);
      opcionesCuartos(p, sel, compas.length ? compas.length + 1 : 0);
      let juntos = null;
      if (compas.length) {
        const l = el("label", "flex items-center gap-1 text-xs"); juntos = el("input"); juntos.type = "checkbox"; juntos.checked = true;
        l.append(juntos, document.createTextNode("con " + (compas.length === 1 ? compas[0].nombre : "sus " + compas.length + " compañeros de inscripción")));
        li.append(l);
      }
      li.append(sel, boton("Asignar", BOTON, async () => {
        if (!sel.value) { window.Avisos.avisar("Elige la habitación para " + p.nombre + "."); sel.focus(); return; }
        const todos = juntos && juntos.checked ? [p, ...compas] : [p];
        for (const x of todos) {
          const { error } = await window.sb.rpc("metropolitano_albergue_asignar", { p_inscripcion: x.inscripcion, p_persona: x.persona, p_cuarto: sel.value });
          if (error) { window.Avisos.avisar(x.nombre + ": " + error.message, { tipo: "error" }); break; }
        }
        $("estado").textContent = (todos.length > 1 ? todos.length + " personas quedaron" : p.nombre + " quedó") + " en " + lugar(sel.value) + " (sin confirmar).";
        await cargar();
      }));
    })));
  }

  // ---------------------------------------------------------------- asignadas
  function pintarAsignadas() {
    const ul = $("asignadas"); ul.textContent = "";
    const lista = personas.filter((p) => p.cuarto).sort((a, b) => a.cuarto.localeCompare(b.cuarto) || a.nombre.localeCompare(b.nombre));
    if (!lista.length) { ul.append(el("li", "text-sm text-brand-600 dark:text-brand-300", "Nadie asignado todavía.")); return; }
    lista.forEach((p) => ul.append(filaPersona(p, (li) => {
      li.classList.add("bg-white", "dark:bg-brand-900");
      li.insertBefore(el("span", "font-bold " + (esZona(cuartoDe(p.cuarto)) ? "text-sm w-28" : "text-lg w-14"), corto(p.cuarto)), li.firstChild);
      li.append(el("span", "text-xs font-semibold " + (p.confirmada_en ? "text-green-800 dark:text-green-300" : "text-amber-800 dark:text-amber-300"),
        p.confirmada_en ? "✓ Confirmada el " + window.HoraCR.fechaHora(p.confirmada_en) : "Sin confirmar"));
      const sel = el("select", "max-w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-sm");
      sel.setAttribute("aria-label", "Mover a " + p.nombre + " a otra habitación");
      opcionesCuartos(p, sel, 0);
      sel.value = p.cuarto;
      sel.addEventListener("change", async () => {
        if (!sel.value || sel.value === p.cuarto) return;
        if (p.confirmada_en && !(await window.Avisos.confirmar(p.nombre + " ya tiene confirmado su lugar en " + lugar(p.cuarto) + ". Al moverla a " + lugar(sel.value) + " queda sin confirmar hasta que la vuelvas a confirmar.", { aceptar: "Moverla" }))) { sel.value = p.cuarto; return; }
        asignar(p, sel.value, p.nombre + " pasó a " + lugar(sel.value) + " (sin confirmar).");
      });
      li.append(sel);
      li.append(p.confirmada_en
        ? boton("Deshacer", BOTON_SUAVE, () => confirmar([p], false, p.nombre + " quedó sin confirmar."))
        : boton("Confirmar", BOTON, () => confirmar([p], true, "Se confirmó a " + p.nombre + ".")));
    })));
  }

  $("confirmar-todas").addEventListener("click", async () => {
    const lista = personas.filter((p) => p.cuarto && !p.confirmada_en);
    if (!lista.length) return;
    if (!(await window.Avisos.confirmar(lista.length === 1 ? "Se confirma 1 persona: desde ya ve su habitación en «Mi inscripción»." : "Se confirman " + lista.length + " personas: desde ya ven su habitación en «Mi inscripción».", { aceptar: lista.length === 1 ? "Confirmarla" : "Confirmar las " + lista.length }))) return;
    const n = await confirmar(lista, true);
    if (n != null) $("estado").textContent = n === 1 ? "Se confirmó 1 persona." : "Se confirmaron " + n + " personas.";
  });
  $("buscar-persona").addEventListener("input", pintarHalladas);
  $("buscar").addEventListener("input", pintarPendientes);
  $("f-sexo").addEventListener("change", pintarPendientes);

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html"; return; }
    const res = await cargar();
    $("loading").classList.add("hidden");
    if (res === "denegado") { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    // La noche que se mira al abrir: la que tiene más gente.
    noche = NOCHES.reduce((a, n) => (necesitan(n) > necesitan(a) ? n : a), NOCHES[2]);
    pintar();
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
