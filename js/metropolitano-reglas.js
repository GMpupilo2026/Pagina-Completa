/* Ajedrez Integral — las reglas del XLVII Torneo Internacional Metropolitano
 * 2026 (FCA), tal como las dicen sus bases
 * (fcacostarica.com/wp-content/uploads/2026/08/Bases-Metropolitano-2026-2.pdf).
 *
 * Una sola copia de las reglas en el navegador: la usan la inscripción
 * (inscripcion-metropolitano.html), la lista de inscritos
 * (metropolitano-inscritos.html) y el verificador. Lo que se decide acá es
 * CORTESÍA —decirle a la persona en qué puede jugar y cuánto paga antes de
 * mandar—. Quien decide de verdad es la base: public.metropolitano_inscribir()
 * vuelve a calcular la categoría y el monto con las mismas cifras, y
 * herramientas/verificar-metropolitano.js comprueba que las dos copias digan
 * lo mismo. Ver «La inscripción del Metropolitano 2026» en
 * docs/decisiones/cuentas-y-formularios.md.
 *
 * Todas las fechas son días de calendario en hora de Costa Rica
 * («AAAA-MM-DD»): se comparan como texto, nunca con new Date().
 */
(function (raiz) {
  "use strict";

  /* Los colores salieron de las hojas de las bases del Metropolitano. El
     5/12/2026 el dueño cambió cuatro para los gafetes: el B a verde oliva (el que era del acompañante), el U14 al rojo Pantone 032 C, el Blitz
     a celeste y el acompañante a amarillo. Los oscuros llevan 4,5:1 o más
     contra el blanco (letra blanca en la franja del gafete); el rojo, el
     celeste y el amarillo son claros y el dibujo les pone letra negra encima (esClaro()
     de js/gafetes-dibujo.js). */
  /* chessResults: el número de cada torneo en chess-results (tnr), cargado por
     la FCA el 9/12/2026. Lo usan los enlaces y la comparación de
     metropolitano-pareo.html; si la FCA rehace un torneo, se cambia solo aquí.
     `fide` es el código FRS de FIDE (el «FIDE-Event-ID» que muestra
     chess-results), leído de cada torneo el 21/12/2026: lo usan las normas
     de árbitro (FA1, IA1, IT3, IA3). */
  const TORNEOS = {
    A: { nombre: "Metropolitano A", corto: "A", clasico: true, ritmo: "90 min + 30 s", usd: 75, paypal: 79.88, color: "#043576", chessResults: 1559854, fide: 505560,
      quien: "1900 o más de Elo FIDE estándar" },
    B: { nombre: "Metropolitano B", corto: "B", clasico: true, ritmo: "60 min + 30 s", usd: 45, paypal: 47.93, color: "#5f6604", chessResults: 1559860, fide: 505561,
      quien: "menos de 1900 de Elo FIDE estándar, o sin Elo" },
    U14: { nombre: "Metropolitano U14", corto: "U14", clasico: true, ritmo: "30 min + 30 s", usd: 35, paypal: 37.28, color: "#ef3340", chessResults: 1559863, fide: 505562,
      quien: "nacidos desde el 1 de enero de 2012" },
    BLITZ: { nombre: "Metropolitano Blitz", corto: "Blitz", clasico: false, ritmo: "3 min + 2 s", usd: 12, paypal: 12.78, color: "#29b6f6", chessResults: 1559867,
      quien: "abierto a todos (30 de diciembre, 16:00)" },
  };

  /* Quién se inscribe. Solo el jugador juega y paga; los demás se inscriben
     para su gafete, su acceso a la sala y la logística (hospedaje, comidas).
     El delegado solo existe en la inscripción de grupo: es quien la llena. */
  const ROLES = {
    jugador: { nombre: "Jugador", femenino: "Jugadora", color: null },
    entrenador: { nombre: "Entrenador", femenino: "Entrenadora", color: "#0e7c86" },
    acompanante: { nombre: "Acompañante", femenino: "Acompañante", color: "#ffd100" },
    delegado: { nombre: "Delegado", femenino: "Delegada", color: "#1d134d" },
    // El árbitro se inscribe como el entrenador (no juega ni paga) para su
    // gafete y para pedir hospedaje y alimentación. Franja negra (pedido
    // del dueño, 5/12/2026): blanco encima a 21 a 1.
    arbitro: { nombre: "Árbitro", femenino: "Árbitra", color: "#000000" },
    // Quien no se inscribe al torneo y solo compra un espacio de parqueo (28/11/2026): sin gafete.
    parqueo: { nombre: "Solo parqueo", femenino: "Solo parqueo", color: null },
  };
  const rolDe = (rol, sexo) => (ROLES[rol] ? (sexo === "f" ? ROLES[rol].femenino : ROLES[rol].nombre) : "");
  // El jugador que solo juega el Blitz.
  const soloBlitz = (x) => {
    const t = x && Array.isArray(x.torneos) ? x.torneos : [];
    return !!x && (x.rol || "jugador") === "jugador" && t.length > 0 && t.every((c) => c === "BLITZ");
  };
  // Quién tiene gafete digital: todos menos quien compra solo el parqueo.
  const llevaGafete = (x) => !!x && x.rol !== "parqueo";
  // A quién se le imprime y se le entrega en la acreditación: no a quien solo juega el
  // Blitz (pedido del dueño, 18/12/2026), que lo tiene solo en digital, de recuerdo
  // (pedido del dueño, 23/12/2026).
  const gafeteImpreso = (x) => llevaGafete(x) && !soloBlitz(x);
  const MAX_GRUPO = 80;

  const ELO_A = 1900;
  const NACIDOS_U14_DESDE = 2012;
  const INICIO = "2026-12-26";            // primer día de juego: ahí se cuenta la edad
  const CIERRE_REGULAR = "2026-12-16";    // hasta este día, sin recargo
  const CIERRE_CLASICOS = "2026-12-20";   // del 17 al 20, con el 30 % de recargo
  const CIERRE_BLITZ = "2026-12-26";
  // La reapertura de los clásicos (pedido del dueño, 21/12/2026): el lunes 21, hasta las
  // 4:00 p. m. de Costa Rica, con el recargo y pendiente de aprobación. La misma hora que
  // interno.metropolitano_persona() en la base, que es la que decide.
  const REAPERTURA = "2026-12-21";
  const REAPERTURA_HASTA = "2026-12-21T16:00:00-06:00";
  // Y solo el A, el miércoles 23 completo (pedido del dueño, 23/12/2026), con las mismas reglas.
  const REAPERTURA_A = "2026-12-23";
  const REAPERTURA_A_HASTA = "2026-12-24T00:00:00-06:00";
  // Y ese mismo 23, el B hasta las 10:00 p. m. (otro pedido del dueño, el mismo día).
  const REAPERTURA_B_HASTA = "2026-12-23T22:00:00-06:00";
  // Y otra vez solo el A, el jueves 24 hasta las 11:00 p. m. (pedido del dueño, 24/12/2026).
  const REAPERTURA_A2 = "2026-12-24";
  const REAPERTURA_A2_HASTA = "2026-12-24T23:00:00-06:00";
  const diaReabierto = (dia) => dia === REAPERTURA || dia === REAPERTURA_A || dia === REAPERTURA_A2;
  const RECARGO = 0.30;
  const EDAD_SENIOR = 65;                 // «mayores de 65 años»: 10 % en los clásicos, contados por año
  const ANIO_TORNEO = 2026;
  const DESCUENTO_SENIOR = 0.10;
  const TITULOS_GRATIS = ["GM", "IM", "WGM"];
  /* Colones por dólar: el tipo de cambio de referencia de VENTA del Banco Central
     del día (pedido del dueño, 5/12/2026). Lo pone la página con fijarTipoCambio()
     al leer metropolitano_tipo_cambio(); mientras tanto (o sin base), el de las
     bases. La base usa el mismo (interno.metropolitano_tc()). */
  let TIPO_CAMBIO = 460;
  let TIPO_CAMBIO_FECHA = null;
  function fijarTipoCambio(venta, fecha) {
    const v = Number(venta);
    if (Number.isFinite(v) && v >= 300 && v <= 1000) { TIPO_CAMBIO = v; TIPO_CAMBIO_FECHA = fecha || null; }
  }
  const IVA = 0.13;                       // con factura electrónica: lo paga quien se inscribe
  /* El parqueo: los días en que se puede apartar un espacio (los del torneo;
     la misma lista que interno.metropolitano_parqueo_dias() en la base) y
     cuántas placas se pueden anotar (un solo espacio por día: entra un
     vehículo a la vez). El precio por día, en colones, lo pone administración
     (₡1 500 para carro o moto). */
  const DIAS_PARQUEO = ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"];
  const MAX_PLACAS = 2;

  /* La factura electrónica de Costa Rica (Hacienda): los datos del receptor.
     El número va sin guiones; cada tipo tiene su largo. */
  const FACTURA_TIPOS = {
    fisica: { nombre: "Cédula física", patron: /^\d{9}$/, ayuda: "9 dígitos, sin guiones: 105430678" },
    juridica: { nombre: "Cédula jurídica", patron: /^\d{10}$/, ayuda: "10 dígitos, sin guiones: 3002291916" },
    dimex: { nombre: "DIMEX", patron: /^\d{11,12}$/, ayuda: "11 o 12 dígitos" },
    nite: { nombre: "NITE", patron: /^\d{10}$/, ayuda: "10 dígitos" },
    extranjero: { nombre: "Extranjero no domiciliado", patron: /^[A-Za-z0-9]{4,20}$/, ayuda: "pasaporte o identificación de su país, sin espacios" },
  };

  const METODOS = {
    colones: { nombre: "Transferencia en colones (BCR)", moneda: "CRC",
      datos: ["Cuenta: 903694719", "IBAN: CR45010200009036947191", "A nombre de: Federación Costarricense de Ajedrez (FCA)", "Cédula jurídica: 3002291916"] },
    dolares: { nombre: "Transferencia en dólares (BCR)", moneda: "USD",
      datos: ["Cuenta: 925556045", "IBAN: CR83010200009255560451", "A nombre de: Federación Costarricense de Ajedrez (FCA)", "Cédula jurídica: 3002291916"] },
    paypal: { nombre: "PayPal", moneda: "USD",
      datos: ["Correo: tesoreria@fcacostarica.com", "A nombre de: Federación Costarricense de Ajedrez"] },
    sinpe: { nombre: "SINPE Móvil", moneda: "CRC",
      datos: ["Número: 7179-4947", "Solo desde una cuenta de Costa Rica"] },
    /* SICOP (Sistema Integrado de Compras Públicas): solo un grupo con delegado de
       Costa Rica. El tesorero de la institución hace el trámite; el formulario no
       pide comprobante ni factura (pedido del dueño, 5/12/2026). Ver «El pago por SICOP». */
    sicop: { nombre: "SICOP (institución pública)", moneda: "CRC", soloGrupoNacional: true,
      datos: ["El tesorero de la institución hace todo el trámite en SICOP, la factura y el pago.", "No hace falta subir comprobante ni llenar datos de factura."] },
  };

  const HORARIOS = {
    A: [["Ronda 1", "26/12", "9:00"], ["Ronda 2", "26/12", "16:00"], ["Ronda 3", "27/12", "9:00"], ["Ronda 4", "27/12", "16:00"],
      ["Ronda 5", "28/12", "9:00"], ["Ronda 6", "28/12", "16:00"], ["Ronda 7", "29/12", "9:00"], ["Ronda 8", "29/12", "16:00"],
      ["Ronda 9", "30/12", "9:00"]],
    B: [["Ronda 1", "26/12", "10:00"], ["Ronda 2", "26/12", "15:00"], ["Ronda 3", "27/12", "10:00"], ["Ronda 4", "27/12", "15:00"],
      ["Ronda 5", "28/12", "10:00"], ["Ronda 6", "28/12", "15:00"], ["Ronda 7", "29/12", "10:00"], ["Ronda 8", "29/12", "15:00"],
      ["Ronda 9", "30/12", "10:00"]],
    U14: [["Ronda 1", "27/12", "9:00"], ["Ronda 2", "27/12", "13:00"], ["Ronda 3", "27/12", "16:00"], ["Ronda 4", "28/12", "9:00"],
      ["Ronda 5", "28/12", "13:00"], ["Ronda 6", "29/12", "9:00"], ["Ronda 7", "29/12", "13:00"], ["Ronda 8", "29/12", "16:00"],
      ["Ronda 9", "30/12", "9:00"]],
    BLITZ: [["Blitz", "30/12", "16:00"]],
  };

  /* Los premios, como los dicen las bases (en dólares). No se acumulan: a
     quien gana dos se le da el más alto. Los de atleta sordo y ciego piden la
     validación previa de su asociación y al menos 4 inscritos en esa
     categoría que hayan jugado al menos 6 partidas; ese mínimo es solo de
     esos dos (aclarado por el dueño, 22/12/2026: en las bases está dentro del
     recuadro de los asteriscos). Los demás premios no tienen mínimo. */
  const PREMIOS = {
    A: [["1.er lugar", 700], ["2.º lugar", 600], ["3.er lugar", 400], ["Mejor femenina", 250], ["Mejor senior +50", 250]],
    B: [["1.er lugar", 400], ["2.º lugar", 250], ["3.er lugar", 150], ["Mejor femenina", 200], ["Mejor senior +50", 200],
      ["Mejor atleta sordo", 75], ["Mejor atleta ciego o de baja visión", 75]],
    U14: [["1.er lugar", 200], ["2.º lugar", 150], ["3.er lugar", 100], ["Mejor U10", 60], ["Mejor femenina U10", 50], ["2.º mejor U10", 50]],
    BLITZ: [["1.er lugar", 200], ["2.º lugar", 100], ["3.er lugar", 75], ["Mejor U2200", 75], ["Mejor U2000", 75], ["Mejor U1600", 75],
      ["Mejor U14", 75], ["Mejor U10", 75], ["Mejor femenina", 75], ["Mejor senior +50", 75]],
  };

  /* Las rondas con su día y su hora de verdad (hora de Costa Rica, UTC−6 todo
     el año): para la cuenta regresiva y «Agregar a mi calendario». Cuánto
     dura cada una es lo que se le aparta en el calendario, no una regla. */
  const DURACION_HORAS = { A: 5, B: 4, U14: 2, BLITZ: 3 };
  function rondas(torneo) {
    return (HORARIOS[torneo] || []).map(([nombre, dm, hora], i) => {
      const [d, m] = dm.split("/");
      const [h, mi] = hora.split(":");
      const inicio = "2026-" + m + "-" + d + "T" + h.padStart(2, "0") + ":" + mi + ":00-06:00";
      const fin = new Date(new Date(inicio).getTime() + DURACION_HORAS[torneo] * 3600000).toISOString();
      return { torneo, numero: i + 1, nombre, inicio, fin };
    });
  }

  const anio = (diaISO) => (diaISO && /^\d{4}-\d{2}-\d{2}$/.test(diaISO) ? Number(diaISO.slice(0, 4)) : null);

  // Años cumplidos el día `al` (los dos, «AAAA-MM-DD»).
  function edad(nacimiento, al) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nacimiento || "")) return null;
    const ref = al || INICIO;
    let e = anio(ref) - anio(nacimiento);
    if (ref.slice(5) < nacimiento.slice(5)) e -= 1;
    return e;
  }

  /* En qué torneo clásico puede jugar. `estandar` es el Elo FIDE estándar
     (null sin Elo); `nacimiento` la fecha o, si solo se sabe el año (la
     búsqueda de FIDE trae el año), un número. Devuelve las claves y, por
     cada una que no, el porqué. */
  function elegibles(estandar, nacimiento) {
    const a = typeof nacimiento === "number" ? nacimiento : anio(nacimiento);
    const elo = Number.isFinite(estandar) && estandar > 0 ? estandar : null;
    const si = [], no = {};
    if (elo !== null && elo >= ELO_A) si.push("A");
    else no.A = elo === null ? "Pide Elo FIDE estándar de " + ELO_A + " o más, y no tienes Elo FIDE." : "Pide " + ELO_A + " o más de Elo FIDE estándar; tienes " + elo + ".";
    if (elo === null || elo < ELO_A) si.push("B");
    else no.B = "Es para menos de " + ELO_A + " de Elo FIDE estándar; tienes " + elo + ".";
    if (a !== null && a >= NACIDOS_U14_DESDE) si.push("U14");
    else no.U14 = a === null ? "Falta la fecha de nacimiento." : "Es para nacidos desde el 1 de enero de " + NACIDOS_U14_DESDE + ".";
    si.push("BLITZ");
    return { si, no };
  }

  /* Si todavía se recibe cada tipo de torneo el día `hoy` (hora de Costa Rica).
     `ahora` (milisegundos, opcional): solo con él cuentan las reaperturas:
     el 21 hasta las 4:00 p. m.; el 23, el A completo y el B hasta las 10:00 p. m.;
     y el 24, solo el A, hasta las 11:00 p. m.
     (`fueraDePlazo`); sin él, esos días los clásicos están cerrados. `soloClasicos` es null, o la
     lista de los únicos clásicos que se reciben. El recargo vale también esos
     días, como en la base. */
  function abierto(hoy, ahora) {
    const antesDe = (hasta) => Number.isFinite(ahora) && ahora < Date.parse(hasta);
    const soloA = (hoy === REAPERTURA_A && antesDe(REAPERTURA_A_HASTA)) || (hoy === REAPERTURA_A2 && antesDe(REAPERTURA_A2_HASTA));
    const fueraDePlazo = soloA || (hoy === REAPERTURA && antesDe(REAPERTURA_HASTA));
    return { clasicos: hoy <= CIERRE_CLASICOS || fueraDePlazo, blitz: hoy <= CIERRE_BLITZ,
      recargo: hoy > CIERRE_REGULAR && (hoy <= CIERRE_CLASICOS || diaReabierto(hoy)), fueraDePlazo, soloClasicos: !soloA ? null : antesDe(REAPERTURA_B_HASTA) ? ["A", "B"] : ["A"] };
  }

  const redondear = (x) => Math.round(x * 100) / 100;

  /* La licencia de la FCA de un solo torneo (pedido del dueño, 1/12/2026; art. 8.b del
     «Procedimiento para el cobro de licencias» de la FCA): ₡5 000 para quien juega por
     Costa Rica sin la licencia activa. No la pagan los titulados invitados ni los
     mayores de 65 (art. 7.d), y sí quien no tiene ID FIDE (no hay cómo comprobarla).
     `estado`: lo que dice la lista de la FCA para su ID FIDE («con», «sin»,
     «no_aparece» o null si no hay lista). Las mismas reglas que
     interno.metropolitano_licencia_crc() en la base, que es la que cobra. */
  const LICENCIA_CRC = 5000;
  function juegaPorCR(o) {
    const fed = String(o.federacion || "").trim().toUpperCase();
    return o.rol === "jugador" && (fed === "CRC" || (!fed && o.origen === "cr"));
  }
  function licenciaCrc(o) {
    if (!juegaPorCR(o) || TITULOS_GRATIS.includes(String(o.titulo || "").toUpperCase())) return 0;
    if (anio(o.nacimiento) !== null && ANIO_TORNEO - anio(o.nacimiento) >= EDAD_SENIOR) return 0;
    if (!o.fideId) return LICENCIA_CRC;
    return o.estado === "sin" || o.estado === "no_aparece" ? LICENCIA_CRC : 0;
  }
  // El parqueo de una persona en dólares: días × colones por día, al tipo de
  // cambio de las bases. La misma cuenta que interno.metropolitano_parqueo_usd().
  const parqueoUsd = (dias, crcDia) => redondear(Math.max(0, Number(dias) || 0) * Math.max(0, Number(crcDia) || 0) / TIPO_CAMBIO);

  /* Lo que paga: { lineas: [{ torneo, texto, usd }], usd, crc, gratis,
     moneda, avisos }. `torneos` es la lista elegida (["A", "BLITZ"]),
     `metodo` una clave de METODOS. */
  function precio(o) {
    const torneos = o.rol && o.rol !== "jugador" ? [] : (o.torneos || []), metodo = o.metodo || "dolares";
    const hoy = o.hoy, est = abierto(hoy);
    const titulado = TITULOS_GRATIS.includes(String(o.titulo || "").toUpperCase());
    // Senior se cuenta por AÑO, desde el 1 de enero (lo decidió la FCA):
    // quien cumple 65 en 2026, o sea, nacidos en 1961 o antes.
    const senior = anio(o.nacimiento) !== null && ANIO_TORNEO - anio(o.nacimiento) >= EDAD_SENIOR;
    const lineas = [], avisos = [];
    let total = 0;
    for (const t of torneos) {
      const T = TORNEOS[t];
      if (!T) continue;
      let monto = metodo === "paypal" ? T.paypal : T.usd;
      const notas = [];
      // `sinRecargo`: su ID FIDE está en metropolitano_sin_recargo (se apuntó a tiempo por otro lado; 17/12/2026).
      if (T.clasico && est.recargo && !o.sinRecargo) { monto = monto * (1 + RECARGO); notas.push("+30 % por inscripción tardía"); }
      if (T.clasico && senior) { monto = monto * (1 - DESCUENTO_SENIOR); notas.push("−10 % senior"); }
      if (titulado) { monto = 0; notas.push("gratis por título " + String(o.titulo).toUpperCase()); }
      monto = redondear(monto);
      total += monto;
      lineas.push({ torneo: t, texto: T.nombre + (notas.length ? " (" + notas.join(", ") + ")" : ""), usd: monto });
    }
    total = redondear(total);
    // El código atado a torneos (`descuentoTorneos`, los que ya se pagaron por
    // otro lado) baja solo esos: otro torneo que se agregue se paga (29/11/2026).
    const cubiertos = Array.isArray(o.descuentoTorneos) && o.descuentoTorneos.length ? o.descuentoTorneos : null;
    const inscripcion = cubiertos ? redondear(lineas.filter((l) => cubiertos.includes(l.torneo)).reduce((s, l) => s + l.usd, 0)) : total;
    // El parqueo (lo ofrece administración con su precio por día): se suma
    // antes del IVA. Las mismas cuentas que metropolitano_inscribir() en la base.
    // Al invitado (el jugador GM, IM o WGM) el parqueo no se le cobra (pedido del dueño, 28/11/2026),
    // ni al árbitro, tenga o no título (pedido del dueño, 16/12/2026). Igual en metropolitano_inscribir().
    const invitado = titulado && (!o.rol || o.rol === "jugador");
    const arbitro = o.rol === "arbitro";
    const sinCostoParqueo = invitado || arbitro;
    const parqueo = sinCostoParqueo ? 0 : redondear(Number(o.parqueo) || 0);
    const nd = Number(o.parqueoDias) || 0;
    const textoParqueo = "Parqueo" + (nd ? ", " + nd + (nd === 1 ? " día" : " días") : "") + (o.placa ? " (placa " + o.placa + ")" : "");
    if (sinCostoParqueo && Number(o.parqueo) > 0) lineas.push({ torneo: "PARQUEO", usd: 0,
      texto: textoParqueo + (invitado ? " (sin costo por título " + String(o.titulo).toUpperCase() + ")" : " (sin costo para árbitros)") });
    if (parqueo > 0) {
      lineas.push({ torneo: "PARQUEO", texto: textoParqueo, usd: parqueo });
      total = redondear(total + parqueo);
    }
    // La alimentación con menú (js/metropolitano-menu.js): cada comida con el
    // plato elegido por los días, antes del IVA, como el parqueo. Las mismas
    // cuentas que metropolitano_inscribir().
    let comidasUsd = 0;
    (o.comidas || []).forEach((l) => {
      const usd = redondear(Number(l.usd) || 0);
      if (usd <= 0) return;
      lineas.push({ torneo: "COMIDA", texto: l.texto, usd });
      total = redondear(total + usd);
      comidasUsd = redondear(comidasUsd + usd);
    });
    // El código de descuento que genera administración (una sola vez): baja su
    // porcentaje en cada cosa que cubre (`descuentoAplica`: la inscripción, la
    // alimentación, el parqueo), cada una redondeada a céntimos, antes del IVA.
    // Sin decir para qué, es de la inscripción (los códigos de antes). Las
    // mismas cuentas que metropolitano_inscribir() en la base.
    // Cada cosa con SU porcentaje (`descuentoPorcentajes`, desde el 17/12/2026:
    // 30 % en la inscripción y 100 % en el parqueo, en el mismo código).
    const pcts = porcentajesCodigo(o.descuento, o.descuentoAplica, o.descuentoPorcentajes);
    let descuentoUsd = 0, parqueoNeto = parqueo, parqueoCrcNeto = sinCostoParqueo ? 0 : Number(o.parqueoCrc) || 0;
    if (pcts.inscripcion || pcts.alimentacion || pcts.parqueo) {
      const de = (x, pct) => redondear(x * pct / 100);
      const menosParqueo = de(parqueo, pcts.parqueo);
      descuentoUsd = redondear(de(inscripcion, pcts.inscripcion) + menosParqueo + de(comidasUsd, pcts.alimentacion));
      // El parqueo descontado baja también en colones, exacto y en su porcentaje.
      if (menosParqueo > 0) { parqueoNeto = redondear(parqueo - menosParqueo); parqueoCrcNeto = Math.round(parqueoCrcNeto * (100 - pcts.parqueo) / 100); }
      if (descuentoUsd > 0) {
        const distintos = new Set(Object.values(pcts).filter(Boolean)).size > 1;
        const etiqueta = distintos ? textoCodigo(0, null, null, pcts) : "−" + Math.max(pcts.inscripcion, pcts.alimentacion, pcts.parqueo) + " %";
        lineas.push({ torneo: "CODIGO", texto: "Código de descuento (" + etiqueta + ")", usd: -descuentoUsd });
        total = redondear(total - descuentoUsd);
      }
    }
    // Con factura electrónica, el IVA lo asume quien se inscribe (lo decidió
    // la FCA): el 13 % sobre lo de esta persona, redondeado a céntimos.
    const subtotal = total;
    // Con una exoneración del IVA adjunta (`exoneracion`, el porcentaje de 1 a
    // 100), el IVA baja en ese porcentaje: con el 100 %, no se cobra. La misma
    // cuenta que metropolitano_inscribir(): round(base × 0,13 × (100 − %) / 100, 2).
    // En céntimos enteros: 45 × 0,13 × 50 % = 2,925 en coma flotante redondea a
    // 2,92, y la base (decimal exacto) a 2,93.
    const exo = Math.min(100, Math.max(0, Math.round(Number(o.exoneracion) || 0)));
    const iva = o.factura && subtotal > 0 ? Math.round(Math.round(subtotal * 100) * Math.round(IVA * 100) * (100 - exo) / 10000) / 100 : 0;
    total = redondear(subtotal + iva);
    // La licencia de la FCA de un torneo: después del IVA (no lo lleva) y sin código de
    // descuento; en colones va exacta (₡5 000), como el parqueo. La misma cuenta que
    // metropolitano_inscribir() en la base.
    const licenciaCrcN = Math.max(0, Number(o.licenciaCrc) || 0);
    const licenciaUsd = redondear(licenciaCrcN / TIPO_CAMBIO);
    if (licenciaCrcN > 0) {
      lineas.push({ torneo: "LICENCIA", texto: "Licencia FCA de un torneo (" + colones(licenciaCrcN) + ")", usd: licenciaUsd });
      total = redondear(total + licenciaUsd);
    }
    const M = METODOS[metodo] || METODOS.dolares;
    if (metodo === "paypal") avisos.push("El monto de PayPal ya trae su comisión, como dicen las bases.");
    else avisos.push("La comisión de la transferencia la cubre quien se inscribe.");
    // En colones, el parqueo va exacto (días × ₡ por día, `parqueoCrc`): 2 días a ₡1 500 son
    // ₡3 000, no los ₡2 999 de pasar por los $6,52. La misma cuenta que metropolitano_inscribir().
    const ajusteParqueo = parqueo > 0 && Number(o.parqueoCrc) > 0 ? parqueoCrcNeto - parqueoNeto * TIPO_CAMBIO : 0;
    const ajusteLicencia = licenciaCrcN - licenciaUsd * TIPO_CAMBIO;
    const crc = Math.round(total * TIPO_CAMBIO + ajusteParqueo + ajusteLicencia);
    /* Cada línea también en colones, para los nacionales (pedido del dueño, 5/12/2026):
       el parqueo y la licencia, exactos (₡1 500 por día, ₡5 000), sin pasar por
       dólares; lo que está en dólares (torneos, comidas, el código y el IVA), al tipo
       de cambio. Los redondeos se reparten para que las líneas sumen justo `crc`,
       el mismo total que guarda la base. */
    const parqueoCrcBruto = sinCostoParqueo ? 0 : Math.round(Number(o.parqueoCrc) || 0);
    const descParqueoCrc = parqueoCrcBruto - parqueoCrcNeto;
    const descParqueoUsd = redondear(parqueo - parqueoNeto);
    let ivaCrc = Math.round(iva * TIPO_CAMBIO);
    lineas.forEach((l) => {
      if (l.torneo === "LICENCIA") l.crc = licenciaCrcN;
      else if (l.torneo === "PARQUEO") l.crc = parqueo > 0 ? parqueoCrcBruto : 0;
      else if (l.torneo === "CODIGO") l.crc = -(descParqueoCrc + Math.round((descuentoUsd - descParqueoUsd) * TIPO_CAMBIO));
      else l.crc = Math.round(l.usd * TIPO_CAMBIO);
    });
    const resto = crc - lineas.reduce((s, l) => s + l.crc, 0) - ivaCrc;
    if (resto) {
      // El ajuste de redondeo (un colón o dos) va a la línea en dólares más grande, o al IVA.
      const enUsd = lineas.filter((l) => l.torneo !== "LICENCIA" && l.torneo !== "PARQUEO" && l.torneo !== "CODIGO");
      const mayor = enUsd.reduce((m, l) => (!m || l.crc > m.crc ? l : m), null);
      if (mayor) mayor.crc += resto; else ivaCrc += resto;
    }
    return { lineas, subtotal, iva, ivaCrc, usd: total, crc, moneda: M.moneda, gratis: titulado, senior, recargo: est.recargo, avisos, descuentoUsd, licenciaCrc: licenciaCrcN };
  }

  /* Para qué sirve un código de descuento, en palabras: «la inscripción, la
     alimentación y el parqueo». Sin decirlo, es de la inscripción. */
  const ALCANCE_CODIGO = { inscripcion: "la inscripción", alimentacion: "la alimentación", parqueo: "el parqueo" };
  function alcanceCodigo(aplica) {
    const l = (Array.isArray(aplica) && aplica.length ? aplica : ["inscripcion"]).map((k) => ALCANCE_CODIGO[k]).filter(Boolean);
    return l.length > 1 ? l.slice(0, -1).join(", ") + " y " + l[l.length - 1] : l[0] || "";
  }
  const nombresTorneos = (torneos) => torneos.map((t) => (TORNEOS[t] ? TORNEOS[t].nombre : t)).join(" + ");
  const soloInscripcion = (aplica) => !Array.isArray(aplica) || !aplica.length || (aplica.length === 1 && aplica[0] === "inscripcion");
  /* El porcentaje de cada cosa de un código: { inscripcion, alimentacion,
     parqueo } (0 si no la cubre). Con `porcentajes` (el de cada cosa, desde el
     17/12/2026), esos; sin él, el mismo `pct` en cada cosa de `aplica`, y sin
     `aplica`, la inscripción (los códigos de antes). */
  function porcentajesCodigo(pct, aplica, porcentajes) {
    const r = { inscripcion: 0, alimentacion: 0, parqueo: 0 };
    if (porcentajes && typeof porcentajes === "object" && Object.keys(porcentajes).length) {
      Object.keys(r).forEach((k) => { r[k] = Math.max(0, Math.min(100, Math.round(Number(porcentajes[k]) || 0))); });
      return r;
    }
    const n = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    (Array.isArray(aplica) && aplica.length ? aplica : ["inscripcion"]).forEach((k) => { if (k in r) r[k] = n; });
    return r;
  }
  /* El recargo del 30 % por inscripción tardía que pagó una inscripción ya hecha
     (pedido del dueño, 19/12/2026: «cuánto se ha recaudado por los recargos de
     inscribirse luego del 16»). La base no lo guarda aparte: se saca de lo que
     quedó. Solo jugadores que se inscribieron del 17 al 20 (`dia`, el día de
     Costa Rica en que se inscribieron) en un clásico. `torneosUsd`: lo que pagó
     por los torneos (sin comidas, parqueo, IVA ni licencia; el desglose de la
     página). Como en precio(): el 30 % de cada clásico, con el −10 % senior; los
     GM, IM y WGM no pagan. Si lo pagado se parece más a «sin recargo» (su ID FIDE
     estaba en la lista sin recargo, o tesorería corrigió el monto), da 0. Lleva
     el código de la inscripción (`pctInscripcion`) y el IVA (`ivaTasa`, la que
     se le cobró: 0 sin factura). */
  function recargoTardia(o) {
    const torneos = Array.isArray(o.torneos) ? o.torneos : [];
    if ((o.rol || "jugador") !== "jugador" || !o.dia || o.dia <= CIERRE_REGULAR || (o.dia > CIERRE_CLASICOS && !diaReabierto(o.dia))) return 0;
    if (TITULOS_GRATIS.includes(String(o.titulo || "").toUpperCase())) return 0;
    const factor = 1 - Math.max(0, Math.min(100, Number(o.pctInscripcion) || 0)) / 100;
    if (factor <= 0) return 0;
    const senior = anio(o.nacimiento) !== null && ANIO_TORNEO - anio(o.nacimiento) >= EDAD_SENIOR;
    const clave = o.metodo === "paypal" ? "paypal" : "usd";
    let sin = 0, con = 0, otros = 0;
    torneos.forEach((t) => {
      const T = TORNEOS[t]; if (!T) return;
      if (!T.clasico) { otros += T[clave]; return; }
      let a = T[clave], b = T[clave] * (1 + RECARGO);
      if (senior) { a *= 1 - DESCUENTO_SENIOR; b *= 1 - DESCUENTO_SENIOR; }
      sin += redondear(a); con += redondear(b);
    });
    if (con <= sin) return 0;
    const pagado = (Number(o.torneosUsd) || 0) / factor;
    if (Math.abs(pagado - (con + otros)) >= Math.abs(pagado - (sin + otros))) return 0;
    return redondear((con - sin) * factor * (1 + Math.max(0, Number(o.ivaTasa) || 0)));
  }
  /* Lo que dice un código ya aplicado: «inscripción sin costo» (los de
     siempre), «50 % de descuento», «sin costo en el parqueo», «50 % de
     descuento en la alimentación y el parqueo». Con un porcentaje distinto en
     cada cosa: «30 % de descuento en la inscripción y sin costo en el parqueo». */
  function textoCodigo(pct, aplica, torneos, porcentajes) {
    const pcts = porcentajesCodigo(pct, aplica, porcentajes);
    const cosas = Object.keys(pcts).filter((k) => pcts[k] > 0);
    if (new Set(cosas.map((k) => pcts[k])).size > 1) {
      // Agrupadas por porcentaje, del mayor al menor: «sin costo en el parqueo y 30 % de descuento en la inscripción».
      const grupos = [...new Set(cosas.map((k) => pcts[k]))].sort((a, b) => b - a)
        .map((n) => (n === 100 ? "sin costo en " : n + " % de descuento en ") + alcanceCodigo(cosas.filter((k) => pcts[k] === n)));
      const texto = grupos.slice(0, -1).join(", ") + " y " + grupos[grupos.length - 1];
      return Array.isArray(torneos) && torneos.length && pcts.inscripcion ? texto + " (la inscripción, solo en " + nombresTorneos(torneos) + ")" : texto;
    }
    if (porcentajes && cosas.length) { pct = pcts[cosas[0]]; aplica = cosas; }
    // Atado a los torneos que ya se pagaron: «inscripción sin costo solo en Metropolitano B + Metropolitano Blitz».
    if (soloInscripcion(aplica) && Array.isArray(torneos) && torneos.length) return (pct === 100 ? "inscripción sin costo" : pct + " % de descuento") + " solo en " + nombresTorneos(torneos);
    if (soloInscripcion(aplica)) return pct === 100 ? "inscripción sin costo" : pct + " % de descuento";
    return (pct === 100 ? "sin costo en " : pct + " % de descuento en ") + alcanceCodigo(aplica);
  }

  /* Cuántos jugadores que PAGAN hacen falta en cada torneo para cubrir sus
     premios con las inscripciones: lo que reparte, entre lo que cuesta
     inscribirse (el precio normal), hacia arriba. Los GM, IM y WGM no cuentan:
     juegan gratis. Lo usan los inscritos y la checklist de la organización.
     `pagan` es cuántos van; devuelve { premios, minimo, pagan, faltan,
     cubierto, pct }. */
  function coberturaPremios(torneo, pagan) {
    const premios = PREMIOS[torneo].reduce((s, p) => s + p[1], 0);
    const minimo = Math.ceil(premios / TORNEOS[torneo].usd);
    const n = Math.max(0, Number(pagan) || 0);
    return { premios, minimo, pagan: n, faltan: Math.max(0, minimo - n), cubierto: n >= minimo, pct: Math.min(100, Math.round((n / minimo) * 100)) };
  }

  /* Cómo llega quien viene de otro país (viaje.medio). La organización no
     da transporte del aeropuerto ni de la terminal (27/11/2026). */
  const MEDIOS = { avion: "En avión", bus: "En bus internacional", carro: "En carro", otro: "De otra forma" };

  /* El congresillo técnico (pedido del dueño, 17/12/2026): el viernes 25 a
     las 19:00, virtual, por Google Meet, para jugadores y acompañantes. La
     página lo pone como «Lo próximo» antes de la ronda 1 y en el calendario;
     el correo de la inscripción lo dice con su propia copia (Deno), en
     supabase/functions/metropolitano-correo/correo.ts. */
  const CONGRESILLO = { inicio: "2026-12-25T19:00:00-06:00", fin: "2026-12-25T20:00:00-06:00", meet: "https://meet.google.com/bvg-ztii-hmm" };

  const dinero = (usd) => "$" + usd.toFixed(2);
  const colones = (crc) => "₡" + crc.toLocaleString("es-CR");
  /* Un monto en dólares y, entre paréntesis, en colones (pedido del dueño,
     19/12/2026: «agregar todos los montos en colones también»). Sin `crc`, al
     tipo de cambio de hoy. */
  const signo = (v) => (v < 0 ? "−" : "");
  const ambos = (usd, crc) => {
    const c = Math.round(crc === undefined ? usd * TIPO_CAMBIO : crc);
    return signo(usd) + dinero(Math.abs(usd)) + " (" + signo(c) + colones(Math.abs(c)) + ")";
  };
  // El tipo de cambio de una inscripción: el de su día; si no lo trae, el que dan sus dos montos, o el de hoy.
  const tipoCambioDe = (x) => Number(x.tipo_cambio) || (Number(x.monto_crc) && Number(x.monto_usd) ? Number(x.monto_crc) / Number(x.monto_usd) : 0) || TIPO_CAMBIO;
  /* En colones, un monto en dólares de una inscripción (monto_usd, iva_usd,
     comidas_usd, parqueo_usd). El total es el que quedó guardado; el parqueo se
     cobró exacto de ₡50 en ₡50 y la ida y vuelta por dólares deja ₡7 498 donde
     fueron ₡7 500, así que se redondea a ₡50. */
  const crcDe = (x, campo) => {
    const usd = Number(x[campo]) || 0;
    if (campo === "monto_usd" && usd && Number(x.monto_crc)) return Number(x.monto_crc);
    const c = usd * tipoCambioDe(x);
    return campo === "parqueo_usd" ? Math.round(c / 50) * 50 : Math.round(c);
  };

  /* El descanso pedido (reglas del dueño, 22/12/2026): vale cero puntos, solo en los clásicos, en
     cualquier ronda y sin máximo, hasta 1 hora antes de que empiece (y nunca si su emparejamiento
     ya salió: eso lo sabe la base, metropolitano_descanso_salidas). La regla que decide es la de la
     base (interno.metropolitano_descanso_corte): verificar-metropolitano-descanso.js compara las
     dos. Ver «El descanso pedido». */
  function corteDescanso(torneo, ronda) {
    const r = TORNEOS[torneo] && TORNEOS[torneo].clasico ? rondas(torneo)[ronda - 1] : null;
    return r ? new Date(new Date(r.inicio).getTime() - 3600000).toISOString() : null;
  }

  const api = {
    TORNEOS, METODOS, HORARIOS, CONGRESILLO, PREMIOS, rondas, ROLES, rolDe, soloBlitz, llevaGafete, gafeteImpreso, MAX_GRUPO, ELO_A, NACIDOS_U14_DESDE, INICIO, CIERRE_REGULAR, CIERRE_CLASICOS, CIERRE_BLITZ, REAPERTURA, REAPERTURA_HASTA, REAPERTURA_A, REAPERTURA_A_HASTA, REAPERTURA_B_HASTA, REAPERTURA_A2, REAPERTURA_A2_HASTA,
    RECARGO, EDAD_SENIOR, ANIO_TORNEO, DESCUENTO_SENIOR, TITULOS_GRATIS, fijarTipoCambio, IVA, FACTURA_TIPOS, DIAS_PARQUEO, MAX_PLACAS, alcanceCodigo, textoCodigo, porcentajesCodigo, soloInscripcion, nombresTorneos, recargoTardia,
    edad, elegibles, abierto, corteDescanso, precio, dinero, colones, ambos, tipoCambioDe, crcDe, coberturaPremios, MEDIOS, parqueoUsd, LICENCIA_CRC, licenciaCrc, juegaPorCR,
  };
  // El tipo de cambio cambia al leerlo de la base: se lee siempre el de ahora.
  Object.defineProperty(api, "TIPO_CAMBIO", { get: () => TIPO_CAMBIO, enumerable: true });
  Object.defineProperty(api, "TIPO_CAMBIO_FECHA", { get: () => TIPO_CAMBIO_FECHA, enumerable: true });
  raiz.MetropolitanoReglas = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
