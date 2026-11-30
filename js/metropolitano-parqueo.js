/* El código de metropolitano-parqueo.html: el control de acceso vehicular al
 * parqueo del Torneo Metropolitano 2026, para quien administra.
 *
 * La pantalla es para el portón: de un vistazo, quién tiene derecho a entrar
 * el día elegido (apartó ese día y su pago está verificado), quién ya entró y
 * quién falta. Se busca por la placa, el nombre o el código MET-… (o con el QR
 * del gafete, js/metropolitano-lector-qr.js, la misma copia de la
 * acreditación y la guarda) y «Entra» lo anota la base
 * (metropolitano_parqueo_entrada): una entrada por espacio y por día, con la
 * clave primaria de metropolitano_parqueo_entradas, no con la pantalla. Si
 * ese espacio ya entró con la OTRA placa, la base contesta «ya ingresó ese
 * cupo» y no anota nada. La base anota siempre en el día de hoy (hora de
 * Costa Rica): los otros días se pueden mirar, no anotar.
 *
 * La regla de «tiene derecho» es la de la base (pago verificado y el día entre
 * los apartados); la pantalla solo la pinta.
 *
 * Ver «El control de acceso vehicular» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const plano = window.MetroLectorQr.plano;
  const codigo = (x) => "MET-" + String(x.numero).padStart(4, "0");
  const soloPlaca = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const diaLargo = (d) => window.HoraCR.fecha(d, { weekday: "long", day: "numeric", month: "long" });
  const diaCorto = (d) => window.HoraCR.fecha(d, { weekday: "short", day: "numeric", month: "short" });

  let filas = [];            // las inscripciones activas con parqueo
  let entradas = new Map();  // id de la inscripción → su entrada del día elegido
  let elegidos = null;       // ids de lo que encontró el QR, o null (se busca con el texto)
  let filtro = "faltan";     // faltan | entraron | todos
  const hoy = window.HoraCR.hoy();
  // El día que se mira: hoy, si es día de parqueo; si no, el próximo (o el último).
  let dia = R.DIAS_PARQUEO.includes(hoy) ? hoy : (R.DIAS_PARQUEO.find((d) => d > hoy) || R.DIAS_PARQUEO[R.DIAS_PARQUEO.length - 1]);

  const placas = (x) => [x.placa, x.placa2].filter(Boolean);
  const aparto = (x) => (x.parqueo_dias || []).includes(dia);
  const derecho = (x) => x.pago_estado === "verificado" && aparto(x);

  async function cargar() {
    const todas = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await window.sb.from("metropolitano_inscripciones")
        .select("id,numero,nombre,apellidos,nombre_fide,rol,sexo,es_delegado,delegacion,parqueo,placa,placa2,parqueo_dias,pago_estado")
        .eq("estado", "activa").eq("parqueo", true).order("numero").range(desde, desde + 999);
      if (error) { $("estado").textContent = "No se pudieron leer las inscripciones: " + error.message; return; }
      todas.push(...data);
      if (data.length < 1000) break;
    }
    filas = todas;
    const { data: ent, error: e2 } = await window.sb.from("metropolitano_parqueo_entradas").select("*").eq("dia", dia).range(0, 4999);
    if (e2) { $("estado").textContent = "No se pudieron leer las entradas: " + e2.message; return; }
    entradas = new Map((ent || []).map((e) => [e.inscripcion, e]));
    pintar();
  }

  function linea(texto, clase) { const p = document.createElement("p"); p.className = "text-sm " + (clase || ""); p.textContent = texto; return p; }

  function botonChip(texto, activo, al) {
    const b = document.createElement("button"); b.type = "button";
    b.className = "px-3 py-1.5 rounded-lg text-sm font-semibold border focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 "
      + (activo ? "bg-brand-800 text-white border-brand-800 dark:bg-accent-500 dark:text-brand-900 dark:border-accent-500" : "metro-boton border-brand-300 dark:border-brand-600");
    b.setAttribute("aria-pressed", activo ? "true" : "false");
    b.textContent = texto;
    b.addEventListener("click", al);
    return b;
  }

  function pintarDias() {
    const caja = $("dias"); caja.textContent = "";
    R.DIAS_PARQUEO.forEach((d) => caja.append(botonChip(diaCorto(d) + (d === hoy ? " (hoy)" : ""), d === dia, async () => {
      if (d === dia) return;
      dia = d; elegidos = null; pintarDias(); $("estado").textContent = ""; await cargar();
    })));
  }

  function pintarFiltros(n) {
    const caja = $("filtros"); caja.textContent = "";
    [["faltan", "Faltan (" + n.faltan + ")"], ["entraron", "Ya entraron (" + n.entraron + ")"], ["todos", "Todos (" + n.derecho + ")"]].forEach(([k, t]) =>
      caja.append(botonChip(t, filtro === k, () => { filtro = k; pintar(); })));
  }

  function cifras() {
    const conDerecho = filas.filter(derecho);
    const n = { derecho: conDerecho.length, entraron: conDerecho.filter((x) => entradas.has(x.id)).length };
    n.faltan = n.derecho - n.entraron;
    const sinPago = filas.filter((x) => aparto(x) && x.pago_estado !== "verificado").length;
    const caja = $("cifras"); caja.textContent = "";
    [["Con derecho " + (dia === hoy ? "hoy" : "ese día"), n.derecho], ["Ya entraron", n.entraron], ["Faltan", n.faltan], ["Apartaron sin pago verificado", sinPago]].forEach(([k, v]) => {
      const d = document.createElement("div"); d.className = "bg-white dark:bg-brand-900 rounded-xl shadow p-3";
      const a = document.createElement("p"); a.className = "text-xs text-brand-500 dark:text-brand-300"; a.textContent = k;
      const b = document.createElement("p"); b.className = "text-2xl font-bold text-brand-800 dark:text-white"; b.textContent = String(v);
      d.append(a, b); caja.append(d);
    });
    return n;
  }

  // Lo que se busca: la placa (sin guiones ni espacios), el código o el nombre (sin tildes).
  function encontrados() {
    if (elegidos) return filas.filter((x) => elegidos.includes(x.id));
    const texto = $("buscar").value;
    const q = plano(texto), placa = soloPlaca(texto);
    if (q.length < 2) return null;
    const num = /^(met)?\s*0*(\d{1,6})$/i.exec(texto.trim().replace(/-/g, ""));
    return filas.filter((x) => (num && x.numero === Number(num[2]))
      || (placa.length >= 2 && placas(x).some((p) => p.includes(placa)))
      || plano([x.nombre, x.apellidos, x.nombre_fide, x.delegacion].join(" ")).includes(q));
  }

  // Por qué alguien con parqueo NO entra el día elegido.
  function motivo(x) {
    if (x.pago_estado !== "verificado") return aparto(x) ? "El pago no está verificado: no tiene el espacio apartado." : "No apartó este día y el pago no está verificado.";
    const dias = x.parqueo_dias || [];
    return "No apartó este día. Sus días: " + (dias.length ? dias.map(diaCorto).join(", ") : "—") + ".";
  }

  function nombreDe(x) {
    const p = document.createElement("p"); p.className = "text-sm text-brand-700 dark:text-brand-200";
    p.textContent = codigo(x) + " · " + x.nombre + " " + x.apellidos + " · " + (x.es_delegado ? "Delegado" : R.rolDe(x.rol, x.sexo)) + (x.delegacion ? " · " + x.delegacion : "");
    return p;
  }

  function placasDe(x) {
    const p = document.createElement("p"); p.className = "font-mono text-2xl font-extrabold tracking-wider text-brand-800 dark:text-white";
    p.textContent = placas(x).join(" · ");
    return p;
  }

  function filaDerecho(x) {
    const e = entradas.get(x.id);
    const li = document.createElement("li");
    li.className = "bg-white dark:bg-brand-900 rounded-2xl shadow p-3 flex flex-wrap items-center justify-between gap-3 border-l-8 " + (e ? "border-green-700" : "border-brand-300 dark:border-brand-600");
    const izq = document.createElement("div"); izq.className = "min-w-0";
    izq.append(placasDe(x), nombreDe(x));
    if (placas(x).length > 1) izq.append(linea("Un solo espacio: entra un vehículo a la vez.", "text-brand-500 dark:text-brand-300"));
    const der = document.createElement("div"); der.className = "flex flex-wrap gap-2 items-center";
    const buscada = soloPlaca($("buscar").value);
    if (e) {
      // Se buscó la OTRA placa y el espacio ya entró: ese vehículo no entra.
      if (buscada.length >= 3 && !e.placa.includes(buscada) && placas(x).some((p) => p !== e.placa && p.includes(buscada))) {
        der.append(linea("⚠ YA INGRESÓ ESE CUPO: entró con la placa " + e.placa + " a las " + window.HoraCR.hora(e.entro) + ". Esta placa no entra.", "font-bold text-red-800 dark:text-red-300"));
      } else der.append(linea("✓ Entró a las " + window.HoraCR.hora(e.entro) + " con la placa " + e.placa, "font-bold text-green-800 dark:text-green-300"));
    } else if (dia === hoy) {
      placas(x).forEach((pl) => {
        const b = document.createElement("button"); b.type = "button"; b.dataset.entraPlaca = pl;
        b.className = "bg-green-700 hover:bg-green-800 text-white font-bold px-4 py-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        b.textContent = "✓ Entra " + pl;
        b.setAttribute("aria-label", "Anotar que entra la placa " + pl + " de " + x.nombre + " " + x.apellidos);
        b.addEventListener("click", () => entrar(x, pl, b));
        der.append(b);
      });
    } else der.append(linea("Todavía no entra (la entrada se anota el mismo día).", "text-brand-500 dark:text-brand-300"));
    li.append(izq, der);
    return li;
  }

  function filaSinDerecho(x) {
    const li = document.createElement("li");
    li.className = "bg-red-50 dark:bg-red-950 rounded-2xl shadow p-3 border-l-8 border-red-700";
    li.append(placasDe(x), linea("⛔ NO TIENE DERECHO A ENTRAR " + (dia === hoy ? "HOY" : "ESE DÍA"), "font-extrabold text-red-800 dark:text-red-300 text-base"), linea(motivo(x), "text-red-800 dark:text-red-300"), nombreDe(x));
    return li;
  }

  function pintar() {
    const n = cifras();
    pintarFiltros(n);
    $("lista-titulo").textContent = "Con derecho a entrar el " + diaLargo(dia);
    const hallados = encontrados();
    const base = (hallados || filas).filter(derecho);
    const visibles = (hallados ? base : base.filter((x) => filtro === "todos" || (filtro === "entraron") === entradas.has(x.id)))
      .sort((a, b) => String(a.placa).localeCompare(String(b.placa), "es"));
    const ul = $("lista"); ul.textContent = "";
    visibles.forEach((x) => ul.append(filaDerecho(x)));
    if (!visibles.length) ul.append(linea(hallados ? "Nadie con derecho a entrar coincide con lo buscado." : filtro === "faltan" && n.derecho ? "✓ Ya entraron todos los que tienen derecho." : "No hay nadie en esta lista.", "text-brand-500 dark:text-brand-300"));
    // Lo buscado que NO tiene derecho, en rojo y arriba: que no se le pase al portón.
    const sd = $("sin-derecho"); sd.textContent = "";
    if (hallados) {
      hallados.filter((x) => !derecho(x)).forEach((x) => sd.append(filaSinDerecho(x)));
      const placa = soloPlaca($("buscar").value);
      if (!hallados.length) {
        const li = document.createElement("li"); li.className = "bg-red-50 dark:bg-red-950 rounded-2xl shadow p-3 border-l-8 border-red-700";
        li.append(linea(elegidos ? "⛔ Ese QR no es de ninguna inscripción con parqueo." : placa.length >= 3 ? "⛔ La placa " + placa + " no tiene parqueo: no entra." : "No aparece nadie con eso.", "font-bold text-red-800 dark:text-red-300 text-base"));
        sd.append(li);
      }
    }
  }

  async function entrar(x, placa, boton) {
    boton.disabled = true;
    const { data, error } = await window.sb.rpc("metropolitano_parqueo_entrada", { p_placa: placa });
    boton.disabled = false;
    if (error || !data) { window.Avisos.avisar("No se pudo anotar la entrada: " + ((error && error.message) || "sin respuesta"), { tipo: "error" }); return; }
    if (data.entro) entradas.set(x.id, { inscripcion: x.id, dia: data.dia, placa: data.entro_placa, entro: data.entro });
    const hora = data.entro ? window.HoraCR.hora(data.entro) : "";
    const texto = {
      entra: "✓ Entra: placa " + placa + " (" + x.nombre + " " + x.apellidos + ").",
      misma_placa: "Es el mismo vehículo: la placa " + placa + " ya había entrado hoy a las " + hora + ".",
      ya_ingreso: "⚠ Ya ingresó ese cupo hoy, con la placa " + data.entro_placa + " a las " + hora + ". La placa " + placa + " no tiene espacio hoy.",
    }[data.estado] || data.error || "No se pudo anotar la entrada.";
    $("estado").textContent = texto;
    // Lista para el siguiente vehículo.
    if (data.estado === "entra") { $("buscar").value = ""; elegidos = null; }
    pintar();
    if (data.estado === "ya_ingreso") await window.Avisos.alerta(texto, { titulo: "Ese cupo ya ingresó hoy", aceptar: "Volver al portón" });
    else if (!data.ok && data.estado !== "misma_placa") window.Avisos.avisar(texto, { tipo: "error" });
    $("buscar").focus();
  }

  $("buscar").addEventListener("input", () => { elegidos = null; $("estado").textContent = ""; pintar(); });

  /* ---------- el QR del gafete ---------- */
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
      if (ids) {
        elegidos = ids; $("buscar").value = "";
        $("estado").textContent = ids.length ? "Encontrado con el QR." : "";
        camara = null; apagarCamara(); pintar();
        const b = $("lista").querySelector("button"); if (b) b.focus();
        return true;
      }
      $("camara-estado").textContent = "Ese no es el QR de un gafete del Metropolitano: busca por la placa.";
      return false;
    };
    $("camara").classList.remove("hidden");
    $("camara-estado").textContent = "Apunta al QR del dorso del gafete.";
    const c = await window.MetroLectorQr.camara($("video"), leido);
    if (c.error) {
      $("camara").classList.add("hidden");
      if (c.error === "sin-lector") { window.Avisos.avisar("Este navegador no lee códigos QR. Busca por la placa."); $("buscar").focus(); }
      else window.Avisos.avisar("No se pudo abrir la cámara: revisa el permiso del navegador, o busca por la placa.", { tipo: "error" });
      return;
    }
    if (!c.apagar) return;
    if ($("camara").classList.contains("hidden")) { c.apagar(); return; }
    camara = c;
    $("escanear").setAttribute("aria-expanded", "true");
    $("escanear").lastChild.textContent = " Apagar la cámara";
  });

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    const session = data.session;
    if (!session) { window.location.href = "login.html"; return; }
    const { data: perfil } = await window.sb.from("profiles").select("is_admin").eq("id", session.user.id).maybeSingle();
    $("loading").classList.add("hidden");
    if (!perfil || !perfil.is_admin) { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    pintarDias();
    await cargar();
    setInterval(() => { if (!document.hidden) cargar(); }, 20000);
    $("buscar").focus();
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
