/* El código de metropolitano-acreditacion.html: la acreditación en la entrada
 * del Torneo Metropolitano 2026, para quien administra.
 *
 * Se escanea el QR del gafete (el de cada jugador lleva a «Mi ronda y mi
 * mesa» con su nombre como en FIDE: js/metropolitano-gafete.js, qrDe) con la
 * cámara (js/metropolitano-lector-qr.js, la misma copia de la guarda de
 * dispositivos; sin lector, se busca a mano) o se busca a cualquiera por su nombre, su código MET-…, su documento
 * o la placa del vehículo. «Llegó» lo anota la base
 * (metropolitano_acreditar_llegada), que es la que vale para todos los
 * celulares de la entrada; la lista se vuelve a leer cada 30 segundos.
 *
 * La usa administración, que lee las inscripciones enteras, y el celular de
 * la acreditación (js/metropolitano-dispositivo.js), que lee solo lo que
 * hace falta en la entrada: metropolitano_acreditacion_personas() (del
 * documento, los últimos 4; de la edad, solo si es menor). Ver «Los celulares
 * de la organización».
 *
 * Ver «La acreditación» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const BUCKET = "metropolitano-2026";
  let filas = [];
  let elegidos = null;   // ids de lo que encontró el QR, o null (se busca con el texto)
  let entradas = new Map();   // id de la inscripción → su entrada al parqueo de hoy
  let completa = false;       // administración: las inscripciones enteras
  const diaCorto = (d) => window.HoraCR.fecha(d, { weekday: "short", day: "numeric", month: "short" });

  const codigo = (x) => "MET-" + String(x.numero).padStart(4, "0");
  const plano = window.MetroLectorQr.plano;
  const esTitulado = (x) => x.rol === "jugador" && R.TITULOS_GRATIS.includes(String(x.titulo || "").toUpperCase());

  async function cargar() {
    const todas = [];
    if (!completa) {
      // El celular de la acreditación: lo justo, de una función de la base.
      const { data, error } = await window.sb.rpc("metropolitano_acreditacion_personas");
      if (error) { $("estado").textContent = "No se pudieron leer las inscripciones: " + error.message; return false; }
      todas.push(...(data || []));
    } else for (let desde = 0; ; desde += 1000) {
      const { data, error } = await window.sb.from("metropolitano_inscripciones").select("*").eq("estado", "activa").order("numero").range(desde, desde + 999);
      if (error) { $("estado").textContent = "No se pudieron leer las inscripciones: " + error.message; return false; }
      todas.push(...data);
      if (data.length < 1000) break;
    }
    filas = todas;
    // Las entradas al parqueo de hoy (metropolitano_parqueo_entradas): una por inscripción.
    const { data: ent } = await window.sb.from("metropolitano_parqueo_entradas").select("*").eq("dia", window.HoraCR.hoy()).range(0, 999);
    entradas = new Map((ent || []).map((e) => [e.inscripcion, e]));
    pintar();
    return true;
  }

  function cifras() {
    const caja = $("cifras"); caja.textContent = "";
    const n = (f) => filas.filter(f).length;
    [["Llegaron", n((x) => x.acreditado_en) + " de " + filas.length],
      ["Jugadores", n((x) => x.rol === "jugador" && x.acreditado_en) + " de " + n((x) => x.rol === "jugador")],
      ["Árbitros", n((x) => x.rol === "arbitro" && x.acreditado_en) + " de " + n((x) => x.rol === "arbitro")],
      ["Con parqueo", n((x) => x.parqueo && x.acreditado_en) + " de " + n((x) => x.parqueo)]].forEach(([k, v]) => {
      const d = document.createElement("div"); d.className = "bg-white dark:bg-brand-900 rounded-xl shadow p-3";
      const a = document.createElement("p"); a.className = "text-xs text-brand-500 dark:text-brand-300"; a.textContent = k;
      const b = document.createElement("p"); b.className = "text-xl font-bold text-brand-800 dark:text-white"; b.textContent = v;
      d.append(a, b); caja.append(d);
    });
  }

  // Lo que se busca: el nombre (sin tildes), el código, el documento o la placa.
  function encontrados() {
    if (elegidos) return filas.filter((x) => elegidos.includes(x.id));
    const q = plano($("buscar").value);
    if (q.length < 2) return [];
    const placa = $("buscar").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const num = /^(met)?\s*0*(\d{1,6})$/i.exec($("buscar").value.trim().replace(/-/g, ""));
    return filas.filter((x) => (num && x.numero === Number(num[2]))
      || (placa.length >= 3 && ((x.placa && x.placa.includes(placa)) || (x.placa2 && x.placa2.includes(placa))))
      || plano([x.nombre, x.apellidos, x.nombre_fide, x.documento, x.documento4, x.delegacion].join(" ")).includes(q)).slice(0, 20);
  }

  function linea(texto, clase) { const p = document.createElement("p"); p.className = "text-sm " + (clase || ""); p.textContent = texto; return p; }

  function tarjeta(x) {
    const li = document.createElement("li");
    li.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 flex gap-4" + (x.acreditado_en ? " ring-2 ring-green-600" : "");
    const foto = document.createElement("img"); foto.alt = "Foto de " + x.nombre + " " + x.apellidos;
    foto.className = "w-20 h-28 object-cover rounded-lg border border-brand-200 dark:border-brand-700 bg-brand-50 shrink-0";
    if (x.foto) window.sb.storage.from(BUCKET).download(x.foto).then(({ data }) => { if (data) foto.src = URL.createObjectURL(data); }).catch(() => { /* sin foto */ });
    const cuerpo = document.createElement("div"); cuerpo.className = "grow space-y-1 min-w-0";
    const queEs = x.es_delegado ? "Delegado" + (x.rol === "delegado" ? "" : " y " + R.rolDe(x.rol, x.sexo).toLowerCase()) : R.rolDe(x.rol, x.sexo);
    const t = document.createElement("p"); t.className = "font-bold text-lg text-brand-800 dark:text-white"; t.textContent = codigo(x) + " · " + (x.titulo ? x.titulo + " " : "") + x.nombre + " " + x.apellidos;
    cuerpo.append(t, linea(queEs + (x.torneos.length ? " · " + x.torneos.map((k) => R.TORNEOS[k].nombre).join(" + ") : "") + (x.delegacion ? " · " + x.delegacion : "")));
    // El pago: si no está verificado, se dice en grande (la organización decide en la entrada).
    const pago = { por_revisar: "⚠ El pago está por revisar", rechazado: "⚠ El pago fue rechazado", verificado: "Pago verificado", no_aplica: "Sin costo" }[x.pago_estado];
    cuerpo.append(linea(pago, /⚠/.test(pago) ? "font-bold text-red-800 dark:text-red-300" : "text-green-800 dark:text-green-300"));
    if (esTitulado(x)) cuerpo.append(linea("Invitado titulado: hospedaje y alimentación de la organización" + (x.viaje && x.viaje.llegada ? ", del " + x.viaje.llegada + " al " + x.viaje.salida : "")));
    else if (x.hospedaje) cuerpo.append(linea("Hospedaje del " + x.hospedaje_desde + " al " + x.hospedaje_hasta + (x.acompanantes ? ", con " + x.acompanantes + (x.acompanantes === 1 ? " acompañante" : " acompañantes") : "") + (x.acepta_hospedaje ? " · aceptó las condiciones (puerta a las 10:30 p.m.)" : "")));
    if (x.parqueo) cuerpo.append(...parqueo(x));
    const menor = typeof x.menor === "boolean" ? x.menor : R.edad(x.nacimiento, R.INICIO) < 18;
    if (menor && x.responsable) cuerpo.append(linea("Menor de edad · responsable: " + [x.responsable.nombre, x.responsable.telefono].filter(Boolean).join(" · ")));
    const condicion = x.condicion || [];
    if (condicion.length || x.accesibilidad) cuerpo.append(linea("Accesibilidad: " + [...condicion.map((c) => ({ sordo: "atleta sordo", ciego: "ciego o baja visión", silla: "silla de ruedas" })[c] || c), x.accesibilidad].filter(Boolean).join(", ")));
    const est = linea(x.acreditado_en ? "✓ Llegó: " + window.HoraCR.fechaHora(x.acreditado_en) : "Todavía no llega", x.acreditado_en ? "font-bold text-green-800 dark:text-green-300" : "text-brand-500 dark:text-brand-300");
    const b = document.createElement("button"); b.type = "button";
    b.className = x.acreditado_en ? "metro-boton text-sm border border-brand-300 dark:border-brand-600 font-semibold px-3 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
      : "bg-green-700 hover:bg-green-800 text-white font-bold px-5 py-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    b.textContent = x.acreditado_en ? "Deshacer: no llegó" : "✓ Llegó";
    b.setAttribute("aria-label", (x.acreditado_en ? "Deshacer la llegada de " : "Marcar que llegó ") + x.nombre + " " + x.apellidos);
    b.addEventListener("click", () => acreditar(x, !x.acreditado_en, b));
    cuerpo.append(est, b);
    li.append(foto, cuerpo);
    return li;
  }

  /* El parqueo de una persona: sus placas, sus días, si hoy ya entró y un
     botón por placa para anotar la entrada. Es UN espacio por día: si hoy ya
     entró con una placa, la otra no puede entrar («ya ingresó ese cupo»), y
     eso lo decide la base (metropolitano_parqueo_entrada), no la pantalla. */
  function parqueo(x) {
    const hoy = window.HoraCR.hoy(), dias = x.parqueo_dias || [], e = entradas.get(x.id);
    const placas = [x.placa, x.placa2].filter(Boolean);
    // En grande y en verde (como en la página que abre el QR): que se vea de
    // un vistazo que sí tiene parqueo y con qué placa.
    const caja = document.createElement("div"); caja.className = "metro-parqueo";
    const si = document.createElement("p"); si.className = "metro-parqueo-si"; si.textContent = "🚗 ✓ SÍ TIENE PARQUEO";
    const pl = document.createElement("p"); pl.className = "metro-parqueo-placa"; pl.textContent = (placas.length > 1 ? "Placas " + placas.join(" o ") : "Placa " + x.placa);
    caja.append(si, pl);
    if (placas.length > 1) caja.append(linea("Un solo espacio: entra un vehículo a la vez."));
    const out = [caja];
    out.push(linea("Días: " + (dias.length ? dias.map((d) => diaCorto(d) + (d === hoy ? " (hoy)" : "")).join(", ") : "—")));
    // Si se buscó la OTRA placa y el espacio ya entró hoy: ese vehículo no tiene espacio.
    const buscada = $("buscar").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (e && buscada.length >= 3 && placas.some((pl) => pl !== e.placa && pl.includes(buscada)) && !e.placa.includes(buscada)) {
      out.push(linea("⚠ Ya ingresó ese cupo hoy, con la placa " + e.placa + " a las " + window.HoraCR.hora(e.entro) + ". La placa " + placas.find((pl) => pl !== e.placa) + " no tiene espacio hoy.", "font-bold text-red-800 dark:text-red-300"));
    } else if (e) out.push(linea("✓ Hoy ya entró con la placa " + e.placa + " a las " + window.HoraCR.hora(e.entro) + ".", "font-bold text-green-800 dark:text-green-300"));
    else if (!dias.includes(hoy)) out.push(linea("Hoy no tiene el espacio apartado.", "text-brand-600 dark:text-brand-300"));
    if (dias.includes(hoy) && !e) {
      const fila = document.createElement("div"); fila.className = "flex flex-wrap gap-2";
      placas.forEach((pl) => {
        const b = document.createElement("button"); b.type = "button"; b.dataset.entraPlaca = pl;
        b.className = "metro-boton text-sm font-semibold px-3 py-1.5 rounded-lg border border-brand-300 dark:border-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        b.textContent = "🚗 Entra con la placa " + pl;
        b.addEventListener("click", () => entrarParqueo(x, pl, b));
        fila.append(b);
      });
      out.push(fila);
    }
    return out;
  }

  async function entrarParqueo(x, placa, boton) {
    boton.disabled = true;
    const { data, error } = await window.sb.rpc("metropolitano_parqueo_entrada", { p_placa: placa });
    boton.disabled = false;
    if (error || !data) { window.Avisos.avisar("No se pudo anotar la entrada: " + ((error && error.message) || "sin respuesta"), { tipo: "error" }); return; }
    if (data.entro) entradas.set(x.id, { inscripcion: x.id, dia: data.dia, placa: data.entro_placa, entro: data.entro });
    const hora = data.entro ? window.HoraCR.hora(data.entro) : "";
    const texto = {
      entra: "✓ Entra al parqueo: placa " + placa + " (" + x.nombre + " " + x.apellidos + ").",
      misma_placa: "Es el mismo vehículo: la placa " + placa + " ya había entrado hoy a las " + hora + ".",
      ya_ingreso: "⚠ Ya ingresó ese cupo hoy, con la placa " + data.entro_placa + " a las " + hora + ". La placa " + placa + " no tiene espacio hoy.",
    }[data.estado] || data.error || "No se pudo anotar la entrada.";
    $("estado").textContent = texto;
    pintar();
    // Que no se le pase a quien cuida la entrada: el cupo ya se usó hoy.
    if (data.estado === "ya_ingreso") await window.Avisos.alerta(texto, { titulo: "Ese cupo ya ingresó hoy", aceptar: "Volver a la entrada" });
    else if (!data.ok && data.estado !== "misma_placa") window.Avisos.avisar(texto, { tipo: "error" });
  }

  async function acreditar(x, llego, boton) {
    boton.disabled = true;
    const { data, error } = await window.sb.rpc("metropolitano_acreditar_llegada", { p_id: x.id, p_llego: llego });
    boton.disabled = false;
    if (error || !data) { window.Avisos.avisar("No se pudo anotar: " + ((error && error.message) || "sin respuesta"), { tipo: "error" }); return; }
    // La base devuelve solo la llegada (lo que quedó, no lo pedido).
    x.acreditado_en = data.acreditado_en;
    $("estado").textContent = (llego ? "✓ Anotado: llegó " : "Se deshizo la llegada de ") + x.nombre + " " + x.apellidos + ".";
    pintar();
  }

  function pintar() {
    cifras();
    const l = encontrados();
    const ul = $("resultados"); ul.textContent = "";
    l.forEach((x) => ul.append(tarjeta(x)));
    if (elegidos && !l.length) $("estado").textContent = "Ese QR no es de ninguna inscripción activa.";
    else if (!elegidos && $("buscar").value.trim().length >= 2 && !l.length) $("estado").textContent = "No aparece nadie con eso.";
    // Quién falta, por torneo y por rol.
    const caja = $("faltan"); caja.textContent = "";
    const grupos = [...Object.keys(R.TORNEOS).map((t) => [R.TORNEOS[t].nombre, (x) => x.torneos.includes(t)]),
      ["Árbitros", (x) => x.rol === "arbitro"], ["Entrenadores", (x) => x.rol === "entrenador"], ["Delegados y acompañantes", (x) => x.rol === "delegado" || x.rol === "acompanante"]];
    grupos.forEach(([nombre, f]) => {
      const todos = filas.filter(f), faltan = todos.filter((x) => !x.acreditado_en);
      if (!todos.length) return;
      const d = document.createElement("details"); d.className = "bg-white dark:bg-brand-900 rounded-xl shadow p-3";
      const s = document.createElement("summary"); s.className = "font-semibold cursor-pointer";
      s.textContent = nombre + ": " + (faltan.length ? (faltan.length === 1 ? "falta 1" : "faltan " + faltan.length) + " de " + todos.length : "llegaron todos (" + todos.length + ")");
      d.append(s);
      const ol = document.createElement("ul"); ol.className = "mt-2 text-sm space-y-0.5";
      faltan.sort((a, b) => String(a.apellidos).localeCompare(String(b.apellidos), "es")).forEach((x) => {
        const li = document.createElement("li"); li.textContent = codigo(x) + " · " + x.apellidos + ", " + x.nombre + (x.delegacion ? " (" + x.delegacion + ")" : ""); ol.append(li);
      });
      d.append(ol); caja.append(d);
    });
  }

  $("buscar").addEventListener("input", () => { elegidos = null; $("estado").textContent = ""; pintar(); });

  /* ---------- el QR del gafete ---------- */
  // Lo lee js/metropolitano-lector-qr.js, la misma copia de la guarda de dispositivos.
  let camara = null;
  function apagarCamara() {
    if (camara) camara.apagar();
    camara = null;
    $("camara").classList.add("hidden"); $("escanear").setAttribute("aria-expanded", "false");
    $("escanear").lastChild.textContent = " Escanear el QR del gafete";
  }
  $("escanear").addEventListener("click", async () => {
    if (camara) { apagarCamara(); return; }
    const leido = (texto) => {
      const ids = window.MetroLectorQr.buscar(texto, filas);
      if (ids && ids.length) {
        elegidos = ids; $("buscar").value = "";
        $("estado").textContent = ids.length === 1 ? "Encontrado con el QR." : "El QR coincide con " + ids.length + " personas: elige la correcta.";
        camara = null; apagarCamara(); pintar();
        const b = $("resultados").querySelector("button"); if (b) b.focus();
        return true;
      }
      $("camara-estado").textContent = ids ? "Ese QR no es de ninguna inscripción activa: busca por el nombre." : "Ese no es el QR de un jugador ni de un parqueo: a los demás se les busca por el nombre o el código.";
      return false;
    };
    $("camara").classList.remove("hidden");
    $("camara-estado").textContent = "Apunta al QR del dorso del gafete.";
    const c = await window.MetroLectorQr.camara($("video"), leido);
    if (c.error) {
      $("camara").classList.add("hidden");
      if (c.error === "sin-lector") { window.Avisos.avisar("Este navegador no lee códigos QR. Busca a la persona por su nombre o por el código MET-… del gafete."); $("buscar").focus(); }
      else window.Avisos.avisar("No se pudo abrir la cámara: revisa el permiso del navegador, o busca por el nombre o el código.", { tipo: "error" });
      return;
    }
    if (!c.apagar) return;
    if ($("camara").classList.contains("hidden")) { c.apagar(); return; }   // ya leyó y se apagó
    camara = c;
    $("escanear").setAttribute("aria-expanded", "true");
    $("escanear").lastChild.textContent = " Apagar la cámara";
  });

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    const session = data.session;
    if (!session) { window.location.href = "login.html"; return; }
    const { data: perfil } = await window.sb.from("profiles").select("is_admin").eq("id", session.user.id).maybeSingle();
    completa = !!(perfil && perfil.is_admin);
    // Quien no administra entra solo si la base le deja leer la lista (el
    // celular de la acreditación); si no, 42501 y la página dice que no.
    const pudo = await cargar();
    $("loading").classList.add("hidden");
    if (!pudo) { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    setInterval(() => { if (!document.hidden) cargar(); }, 30000);
    $("buscar").focus();
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
