/* Comprueba las dos páginas de formularios de inscripción en un navegador de
   verdad, con un Supabase de mentira:
     · formularios.html — el armador: que solo entre quien coordina, que la
       plantilla ponga las preguntas, y sobre todo QUÉ manda a guardar; y que
       compartir un formulario con otro coordinador solo aparezca en uno
       propio ya guardado, y mande el formulario y el coordinador elegidos.
     · formulario.html — el lado público: que pinte cada tipo de pregunta, que
       no deje mandar sin los obligatorios y que el cuerpo que envía sea el
       correcto.

   Lo que hace cumplir la base (quién puede crear, quién ve qué respuestas) se
   comprobó impersonando roles en SQL. Esto es lo otro: que la página mande lo
   correcto, que es lo que se rompe al tocarla y no da ningún error.

   Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
         node herramientas/verificar-formularios.js                */
const { chromium } = require("./lib/playwright-con-sesion");
const { contestarAvisos } = require("./lib/avisos-prueba.js");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

const CAMPOS = [
    { id: "nombre",    etiqueta: "Nombre completo",   tipo: "texto",    requerido: true,  ayuda: "", opciones: [] },
    { id: "nacimiento", etiqueta: "Fecha de nacimiento", tipo: "fecha", requerido: true,  ayuda: "", opciones: [] },
    { id: "correo",    etiqueta: "Correo del encargado", tipo: "correo", requerido: true, ayuda: "Ahí se manda la confirmación.", opciones: [] },
    { id: "modalidad", etiqueta: "Modalidad",         tipo: "opcion",   requerido: false, ayuda: "", opciones: ["Presencial", "En línea"] },
    { id: "dias",      etiqueta: "Días que puede",    tipo: "varias",   requerido: false, ayuda: "", opciones: ["Sábado", "Domingo"] },
    { id: "notas",     etiqueta: "Algo más",          tipo: "parrafo",  requerido: false, ayuda: "", opciones: [] },
    { id: "autoriza",  etiqueta: "Autorizo el uso de los datos", tipo: "si_no", requerido: true, ayuda: "", opciones: [] },
    // El papel declarado manda sobre la etiqueta…
    { id: "correo_alumno", etiqueta: "Su propio correo", tipo: "correo", requerido: false, ayuda: "", opciones: [], papel: "alumno_correo" },
    // …y este no lo declara: hay que deducirlo, como los formularios viejos.
    { id: "enc_nombre", etiqueta: "Nombre de la persona encargada", tipo: "texto", requerido: false, ayuda: "", opciones: [] },
];

const FORM = {
    id: "form-1", slug: "torneo-sub14-ab12", titulo: "Inscripción al Torneo Sub-14",
    descripcion: "Sábado 4 de octubre, en el Liceo.", grupo: "7A",
    campos: CAMPOS, abierto: true, cierra_el: null,
    creado_por: "u-karina", created_at: "2026-09-01T00:00:00Z",
    formulario_respuestas: [{ count: 2 }],
};

const RESPUESTAS = [
    { id: "resp-1", created_at: "2026-09-10T10:00:00Z", cuenta_id: null, cuenta_creada_at: null,
      respuestas: { nombre: "Ana Rojas", correo: "mama@x.cr", dias: ["Sábado", "Domingo"], autoriza: true,
                    correo_alumno: "ana@x.cr", enc_nombre: "Gina Rojas" } },
    // Esta ya tiene cuenta: su celda es una marca, no un botón.
    { id: "resp-2", created_at: "2026-09-09T10:00:00Z", cuenta_id: "u-bruno", cuenta_creada_at: "2026-09-11T10:00:00Z",
      respuestas: { nombre: "Bruno Mena", correo: "papa@x.cr", modalidad: "En línea", autoriza: false } },
];

function clienteFalso(datos, usuarioId) {
  return `
window.__escrituras = [];
window.__rpc = [];
window.__edge = [];
/* Los pone el cliente de verdad, que acá está ruteado; sin ellos la llamada a
   la Edge Function sale a "undefined/functions/v1/...". */
window.SUPABASE_URL = "https://ejemplo.supabase.co";
window.SUPABASE_ANON_KEY = "anon-de-mentira";
(function () {
  const original = window.fetch;
  window.fetch = function (url, opciones) {
    const u = String(url);
    if (u.indexOf("/functions/v1/") !== -1) {
      const cuerpo = JSON.parse((opciones && opciones.body) || "{}");
      window.__edge.push({ url: u, cuerpo: cuerpo, auth: opciones.headers.Authorization });
      const respuesta = window.__edgeRespuesta ||
        { ok: true, alumno_id: "u-nuevo", email: cuerpo.alumno_email, ya_tenia_cuenta: false, encargado_guardado: !!cuerpo.encargado_email };
      return Promise.resolve(new Response(JSON.stringify(respuesta),
        { status: respuesta.ok ? 200 : 400, headers: { "Content-Type": "application/json" } }));
    }
    return original.apply(this, arguments);
  };
})();
(function () {
  const DATOS = ${JSON.stringify(datos)};
  function constructor(nombre, filas) {
    let unica = false;
    let escritura = null;   // para anotarle a qué filas apunta (sus eq)
    const b = {
      select() { return b; },
      eq(col, val) { if (escritura) (escritura.filtros = escritura.filtros || []).push([col, val]); return b; }, order() { return b; }, in() { return b; },
      limit() { return b; }, range() { return b; }, is() { return b; }, not() { return b; },
      maybeSingle() { unica = true; return b; },
      single() { unica = true; return b; },
      insert(fila) { window.__escrituras.push({ tabla: nombre, accion: "insert", fila: fila }); return b; },
      update(fila) { escritura = { tabla: nombre, accion: "update", fila: fila }; window.__escrituras.push(escritura); return b; },
      delete() { window.__escrituras.push({ tabla: nombre, accion: "delete" }); return b; },
      then(res, rej) {
        let d = filas;
        if (Array.isArray(d) && unica) d = d.length ? d[0] : null;
        return Promise.resolve({ data: d, error: null }).then(res, rej);
      },
    };
    return b;
  }
  window.sb = {
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: ${JSON.stringify(usuarioId)}, }, access_token: "t" } } }) },
    from: (t) => constructor(t, DATOS.tablas[t] !== undefined ? DATOS.tablas[t] : []),
    rpc: (n, args) => {
      // Quien administra, supervisa o coordina sin academia recibe todas.
      if (n === "mis_funciones_coordinacion") return Promise.resolve({ data: (window.__misFunciones || ["formularios","altas","solicitudes","cuentas","acceso","roles","cobros","equipos","subgrupos"]), error: null });
      window.__rpc.push({ nombre: n, args: args || null });
      const v = DATOS.rpc[n] !== undefined ? DATOS.rpc[n]
        // La caja de alta exige elegir un paquete con cupo.
        : n === "paquetes_para_alta" ? [{ id: "00000000-0000-4000-8000-0000000000aa", nombre: "Paquete de prueba", cupos: 10, usados: 3, vigente_hasta: "2026-12-15" }] : undefined;
      return constructor("rpc:" + n, typeof v === "function" ? v : v !== undefined ? v : []);
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    /* Storage de mentira: anota qué se sube y adónde, y al bajar entrega un PNG
       de verdad —o un error para las rutas marcadas como rotas—. */
    storage: {
      from: (bucket) => ({
        upload: (ruta, blob, op) => {
          window.__subidas = window.__subidas || [];
          window.__subidas.push({ bucket: bucket, ruta: ruta, tipo: op && op.contentType, bytes: blob.size, upsert: op && op.upsert });
          return Promise.resolve({ data: { path: ruta }, error: null });
        },
        download: (ruta) => {
          window.__bajadas = window.__bajadas || [];
          window.__bajadas.push({ bucket: bucket, ruta: ruta });
          if (/rota/.test(ruta)) return Promise.resolve({ data: null, error: { message: "Object not found" } });
          const b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          return Promise.resolve({ data: new Blob([bytes], { type: "image/png" }), error: null });
        },
        list: () => Promise.resolve({ data: [], error: null }),
        remove: () => Promise.resolve({ data: [], error: null }),
      }),
    },
  };
})();
`;
}

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = typeof hallado === "object" ? JSON.stringify(hallado) : String(hallado);
  const b = typeof esperado === "object" ? JSON.stringify(esperado) : String(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + a);
}

async function abrir(browser, ruta, script) {
  const page = await browser.newPage();
  const errores = [];
  page.on("pageerror", (e) => { errores.push(String(e)); if (process.env.DEPURAR) console.log("PAGEERR", String(e)); });
  page.on("console", (m) => { if (m.type() === "error") errores.push("console: " + m.text()); });
  await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: script }));
  await page.goto(BASE + ruta, { waitUntil: "networkidle" });
  return { page, errores };
}

async function pruebaArmador(browser) {
  console.log("\n=== El armador (formularios.html) ===");

  // Un profesor que NO coordina no pasa de la puerta.
  const sinPermiso = await abrir(browser, "/formularios.html", clienteFalso({
    rpc: {}, tablas: { profiles: [{ id: "u-luis", role: "profesor", is_admin: false, es_coordinador: false }] },
  }, "u-luis"));
  await sinPermiso.page.waitForSelector("#denegado:not(.hidden)", { timeout: 20000 });
  igual("profesor sin coordinar: no entra",
    await sinPermiso.page.evaluate(() => document.getElementById("app").classList.contains("hidden")), "true");
  igual("profesor sin coordinar: no se escribió nada",
    await sinPermiso.page.evaluate(() => window.__escrituras.length), 0);
  await sinPermiso.page.close();

  // Quien coordina sí.
  const { page, errores } = await abrir(browser, "/formularios.html", clienteFalso({
    rpc: { informes_resumen_alumnos: [{ id: "a1", grupo: "7A" }, { id: "a2", grupo: "7B" }, { id: "a3", grupo: null }] },
    tablas: {
      profiles: [{ id: "u-karina", role: "profesor", is_admin: false, es_coordinador: true, full_name: "Karina" }],
      formularios: [FORM],
      formulario_respuestas: RESPUESTAS,
    },
  }, "u-karina"));
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });

  igual("la lista muestra el formulario con sus respuestas",
    await page.evaluate(() => document.querySelector("#lista h3").textContent.trim() + " · " +
      document.querySelector("#lista p").textContent.replace(/\s+/g, " ").trim()),
    "Inscripción al Torneo Sub-14 · 7A · 9 preguntas · 2 respuestas");
  igual("los equipos salen de los alumnos que uno ve",
    await page.evaluate(() => [...document.getElementById("f-grupo").options].map((o) => o.textContent)),
    ["— Sin equipo en particular —", "7A", "7B"]);

  /* El enlace que copia el botón, que es el único producto de esta página que
     sale de ella. Se mira DOS veces, con las dos direcciones en que Cloudflare
     sirve la misma página: con ".html" y sin él. Cortarle la extensión al
     pathname funciona en la primera y pega los dos nombres en la segunda
     ("/formulariosformulario.html"), y eso no da ningún error acá — el enlace
     se copia igual y el 404 lo ve quien lo recibe. */
  const copiado = async () => {
    await page.evaluate(() => {
      window.__copiado = null;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: (t) => { window.__copiado = t; return Promise.resolve(); } },
      });
    });
    // El botón dice "¡Copiado!" un segundo y medio: hay que esperar a que vuelva.
    await page.waitForFunction(() => [...document.querySelectorAll("#lista button")].some((b) => b.textContent === "Copiar enlace"));
    await page.evaluate(() => [...document.querySelectorAll("#lista button")].find((b) => b.textContent === "Copiar enlace").click());
    await page.waitForFunction(() => window.__copiado !== null);
    return page.evaluate(() => window.__copiado);
  };

  igual("el enlace que se copia, abriendo la página con .html",
    (await copiado()).replace(BASE, ""), "/formulario.html?f=torneo-sub14-ab12");

  // La misma página servida sin extensión, que es como la deja Cloudflare.
  await page.evaluate(() => history.replaceState(null, "", "/formularios"));
  igual("el enlace que se copia, abriendo la página sin .html",
    (await copiado()).replace(BASE, ""), "/formulario.html?f=torneo-sub14-ab12");
  await page.evaluate(() => history.replaceState(null, "", "/formularios.html"));

  // Formulario nuevo con la plantilla.
  await page.click("#nuevo-btn");
  await page.waitForSelector("#vista-editor:not(.hidden)");
  // Las confirmaciones son de js/avisos.js: se aprietan como una persona.
  await page.evaluate(contestarAvisos);
  await page.click("#plantilla-btn");
  igual("la plantilla pone las preguntas de una inscripción",
    await page.evaluate(() => document.querySelectorAll("#campos > div").length), 13);

  await page.fill("#f-titulo", "Torneo Nacional Sub-16");
  await page.selectOption("#f-grupo", "7B");
  await page.fill("#f-cierra", "2026-10-20");
  await page.click("#guardar-btn");
  await page.waitForFunction(() => window.__escrituras.length > 0);
  const insercion = await page.evaluate(() => window.__escrituras[0]);
  igual("guarda en la tabla correcta", insercion.tabla + "/" + insercion.accion, "formularios/insert");
  igual("el título y el equipo", [insercion.fila.titulo, insercion.fila.grupo], ["Torneo Nacional Sub-16", "7B"]);
  igual("el slug es legible y lleva algo al azar",
    /^torneo-nacional-sub-16-[a-z0-9]{4}$/.test(insercion.fila.slug), "true");
  // El final del 20 en hora de Costa Rica (UTC−6), sea cual sea la zona de la
  // computadora: antes se leía en la del navegador, y la prueba en la del
  // verificador; las dos coincidían en UTC y fallaban en una máquina en hora
  // de Costa Rica.
  igual("«cierra el 20» deja contestar todo el día 20, en hora de Costa Rica",
    insercion.fila.cierra_el, "2026-10-21T05:59:59.000Z");
  igual("cada pregunta lleva su id, y no se repiten",
    (() => {
      const ids = insercion.fila.campos.map((c) => c.id);
      return new Set(ids).size === ids.length ? ids.slice(0, 3).join(",") : "HAY REPETIDOS";
    })(), "nombre_completo,correo_del_alumno,fecha_de_nacimiento");
  igual("una pregunta de opciones guarda sus opciones",
    insercion.fila.campos.find((c) => c.id === "modalidad").opciones, ["Presencial", "En línea"]);
  igual("se guarda quién lo creó", insercion.fila.creado_por, "u-karina");
  igual("sin nota de cierre, va vacía (no un texto en blanco)", insercion.fila.mensaje_cierre, null);

  // Al guardar ya vuelve solo a la lista; desde ahí, las respuestas.
  await page.waitForSelector("#vista-lista:not(.hidden)");
  // Y al volver a abrirlo dice el 20, no el 21 (el final del 20 en Costa Rica
  // ya es el 21 en UTC: leer la fecha cortando el texto la corría un día).
  await page.evaluate((f) => abrirEditor(f), insercion.fila);
  await page.waitForSelector("#vista-editor:not(.hidden)");
  igual("al volver a abrirlo, el cierre sigue siendo el 20", await page.inputValue("#f-cierra"), "2026-10-20");
  await page.click("#volver-btn");
  await page.waitForSelector("#vista-lista:not(.hidden)");
  await page.evaluate(() => [...document.querySelectorAll("#lista button")].find((b) => b.textContent === "Respuestas").click());
  await page.waitForSelector("#vista-respuestas:not(.hidden)");
  await pruebaPestanas(page);
  await page.click("#tab-tabla");
  igual("la tabla de respuestas: cabecera",
    await page.evaluate(() => [...document.querySelectorAll("#respuestas-cabecera th")].map((t) => t.textContent)),
    ["Fecha", "Nombre completo", "Fecha de nacimiento", "Correo del encargado", "Modalidad", "Días que puede", "Algo más", "Autorizo el uso de los datos", "Su propio correo", "Nombre de la persona encargada", "Cuenta"]);
  igual("varias opciones se leen juntas, y sí/no se lee en palabras",
    await page.evaluate(() => {
      const f = document.querySelectorAll("#respuestas-cuerpo tr")[0];
      return [...f.children].map((c) => c.textContent).slice(1, 8).join(" | ");
    }),
    "Ana Rojas |  | mama@x.cr |  | Sábado, Domingo |  | Sí");
  igual("y el «no» también", await page.evaluate(() => {
      const f = document.querySelectorAll("#respuestas-cuerpo tr")[1];
      return f.children[7].textContent;
    }), "No");

  await pruebaBuscador(page);
  await pruebaAlta(page);

  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

/* Las cuatro pestañas de las respuestas, como en Google Forms: Resumen (los
   gráficos), Por pregunta, Individual y Tabla. Se mide lo que se ve. */
async function pruebaPestanas(page) {
  console.log("\n=== Resumen, Por pregunta e Individual ===");
  const visibles = () => page.evaluate(() => ["resumen", "pregunta", "individual", "tabla"]
    .filter((p) => document.getElementById("panel-" + p).checkVisibility()));
  igual("«Por persona» no sale en un formulario que no es de comida", await page.evaluate(() => document.getElementById("tab-comidas").checkVisibility()), false);
  igual("arriba dice cuántas respuestas hay", await page.textContent("#respuestas-total"), "2 respuestas");
  igual("abre en el Resumen, y solo se ve ese panel", await visibles(), ["resumen"]);
  igual("la pestaña abierta lo dice", await page.evaluate(() =>
    [...document.querySelectorAll("[role=tab]")].filter((t) => t.closest("#vista-respuestas") && !t.hidden).map((t) => t.getAttribute("aria-selected")).join(",")), "true,false,false,false");

  const tarjetas = () => page.evaluate(() => [...document.querySelectorAll("#resumen-graficos .resumen-tarjeta")].map((t) => ({
    titulo: t.querySelector("h3").textContent,
    pastel: !!t.querySelector("svg.resumen-pastel") && t.querySelector("svg.resumen-pastel").checkVisibility(),
    porciones: t.querySelectorAll(".resumen-porcion").length,
    filas: [...t.querySelectorAll(".resumen-fila")].map((f) => f.querySelector(".resumen-nombre").textContent + " " + f.querySelector(".resumen-dato").textContent),
    notas: [...t.querySelectorAll("p")].map((x) => x.textContent).join(" | "),
  })));
  const ts = await tarjetas();
  igual("hay gráfico de las preguntas que se cuentan, y no de nombres ni correos (todos distintos)",
    ts.map((t) => t.titulo), ["Modalidad", "Días que puede", "Autorizo el uso de los datos"]);
  igual("una de opción va en pastel, con cuántos y el porcentaje escritos, y lo que nadie eligió",
    [ts[0].pastel, ts[0].porciones, ts[0].filas, ts[0].notas],
    [true, 1, ["En línea 1 · 100 %"], "1 de 2 contestaron | Nadie eligió: Presencial. | 1 la dejaron en blanco."]);
  igual("«Varias opciones» va en barras, no en pastel (una persona cuenta en varias)",
    [ts[1].pastel, ts[1].filas, /más de una/.test(ts[1].notas)], [false, ["Sábado 1 · 100 %", "Domingo 1 · 100 %"], true]);
  igual("Sí o no, en pastel con sus dos porciones", [ts[2].pastel, ts[2].porciones, ts[2].filas], [true, 2, ["Sí 1 · 50 %", "No 1 · 50 %"]]);
  igual("cada porción tiene el mismo color que su muestra en la leyenda, y son distintos",
    await page.evaluate(() => {
      const t = [...document.querySelectorAll("#resumen-graficos .resumen-tarjeta")][2];
      const porc = [...t.querySelectorAll(".resumen-porcion")].map((p) => getComputedStyle(p).fill);
      const mues = [...t.querySelectorAll(".resumen-muestra")].map((m) => getComputedStyle(m).backgroundColor);
      return porc.join() === mues.join() && new Set(porc).size === porc.length && porc.every((c) => c.startsWith("rgb("));
    }), true);
  // El porcentaje dentro de cada porción, como el «92 %» de Google Forms:
  // se ve, y su contraste contra el color REAL de la porción llega al 3:1 de
  // un texto grande en negrita (se mide aquí, no se confía en la cuenta de la página).
  igual("cada porción grande lleva su porcentaje escrito adentro, grande y con contraste medido",
    await page.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const con = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
      const t = [...document.querySelectorAll("#resumen-graficos .resumen-tarjeta")][2];
      return [...t.querySelectorAll(".resumen-rotulo")].map((r) => {
        const fondo = getComputedStyle(r.previousElementSibling).fill;
        return [r.textContent, getComputedStyle(r).visibility, con(getComputedStyle(r).fill, fondo) >= 3, r.getBoundingClientRect().height >= 18];
      });
    }), [["50 %", "visible", true, true], ["50 %", "visible", true, true]]);
  // «Sí» y «No» armados como «Varias opciones» (así estaba el formulario de
  // la actividad presencial): si nadie marcó dos, va en pastel; si alguien
  // marcó dos («Días que puede», arriba), en barras.
  igual("una de «Varias opciones» donde nadie marcó más de una va en pastel, como en Google Forms",
    await page.evaluate(() => {
      const caja = document.createElement("div");
      document.getElementById("resumen-graficos").appendChild(caja);
      FormularioResumen.pintar(caja, [{ id: "h", etiqueta: "Hospedaje", tipo: "varias", opciones: ["Sí", "No"] }],
        [{ respuestas: { h: ["Sí"] } }, { respuestas: { h: ["Sí"] } }, { respuestas: { h: ["No"] } }]);
      const t = caja.querySelector(".resumen-tarjeta");
      const out = [!!t.querySelector("svg.resumen-pastel"), t.querySelectorAll(".resumen-porcion").length,
        t.querySelector("p").textContent, [...t.querySelectorAll(".resumen-rotulo")].map((r) => r.textContent + ":" + getComputedStyle(r).visibility)];
      caja.remove();
      return out;
    }), [true, 2, "3 de 3 contestaron", ["67 %:visible", "33 %:visible"]]);
  igual("al pasar el mouse por una porción dice qué es", await page.evaluate(() =>
    [...document.querySelectorAll("#resumen-graficos .resumen-tarjeta")][2].querySelector(".resumen-porcion title").textContent), "Sí: 1 (50 %)");

  // «Copiar gráfico»: copia un PNG con la marca de agua. El portapapeles se
  // atrapa para mirar qué se copió de verdad.
  await page.evaluate(() => {
    window.__copiado = null; window.__marcas = 0;
    const marcar = TablaImagen.marcar;
    TablaImagen.marcar = (c) => { window.__marcas += 1; return marcar(c); };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { write: async (items) => {
      const b = await items[0].getType("image/png");
      const bmp = await createImageBitmap(b);
      window.__copiado = { tipo: b.type, ancho: bmp.width, alto: bmp.height };
    } } });
  });
  igual("cada gráfico tiene su botón «Copiar gráfico», que dice de cuál es",
    await page.evaluate(() => [...document.querySelectorAll("#resumen-graficos .resumen-copiar")].map((b) => b.getAttribute("aria-label"))),
    ["Copiar el gráfico de «Modalidad» como imagen", "Copiar el gráfico de «Días que puede» como imagen", "Copiar el gráfico de «Autorizo el uso de los datos» como imagen"]);
  await page.locator("#resumen-graficos .resumen-copiar").nth(2).click();
  await page.waitForFunction(() => window.__copiado);
  igual("copia un PNG nítido (a dos por uno), con la marca de agua de Ajedrez Integral",
    await page.evaluate(() => [window.__copiado.tipo, window.__copiado.ancho, window.__copiado.alto > 400, window.__marcas]),
    ["image/png", 1440, true, 1]);
  igual("y dice que se copió", await page.evaluate(() => document.body.textContent.includes("Gráfico copiado.")), true);
  // Un navegador que no deja copiar imágenes: se baja el archivo.
  await page.evaluate(() => { window.__ClipboardItem = window.ClipboardItem; delete window.ClipboardItem; window.ClipboardItem = undefined; });
  const [bajada] = await Promise.all([page.waitForEvent("download"), page.locator("#resumen-graficos .resumen-copiar").nth(1).click()]);
  igual("si el navegador no deja copiar imágenes, se baja con un nombre que dice de qué es", bajada.suggestedFilename(), "grafico-dias-que-puede.png");
  await page.evaluate(() => { window.ClipboardItem = window.__ClipboardItem; });

  await page.fill("#buscar-respuestas", "bruno");
  igual("el buscador también acota los gráficos, y lo dice",
    [await page.textContent("#resumen-nota"), (await tarjetas())[2].filas],
    ["Cuenta solo la respuesta que deja la búsqueda (de 2).", ["No 1 · 100 %"]]);
  await page.fill("#buscar-respuestas", "");

  // Con el teclado: la flecha pasa a la pestaña de al lado.
  await page.focus("#tab-resumen");
  await page.keyboard.press("ArrowRight");
  igual("la flecha abre «Por pregunta» y le pasa el foco",
    [await visibles(), await page.evaluate(() => document.activeElement.id)], [["pregunta"], "tab-pregunta"]);
  await page.selectOption("#pregunta-elegida", "nombre");
  igual("«Por pregunta» enseña todo lo que contestaron a esa pregunta",
    await page.evaluate(() => [...document.querySelectorAll("#pregunta-detalle li")].map((l) => l.textContent.trim())), ["Ana Rojas", "Bruno Mena"]);
  await page.selectOption("#pregunta-elegida", "autoriza");
  igual("y si se puede contar, también su gráfico",
    await page.evaluate(() => !!document.querySelector("#pregunta-detalle svg.resumen-pastel")), true);

  await page.click("#tab-individual");
  const ficha = () => page.evaluate(() => [document.getElementById("individual-posicion").textContent,
    document.querySelector("#individual-ficha dd").textContent,
    document.getElementById("individual-anterior").disabled, document.getElementById("individual-siguiente").disabled]);
  igual("«Individual» enseña una respuesta entera, la más nueva primero", await ficha(), ["1 de 2", "Ana Rojas", true, false]);
  await page.click("#individual-siguiente");
  igual("y «Siguiente» pasa a la otra", await ficha(), ["2 de 2", "Bruno Mena", false, true]);
  igual("lo que no contestó lo dice", await page.evaluate(() =>
    [...document.querySelectorAll("#individual-ficha dd")][1].textContent), "Sin contestar");
}

/* El buscador de las respuestas: filtra la tabla sin tildes ni mayúsculas, con
   todas las palabras, y dice cuántas quedan. Lo que se mide son las filas que
   se ven, no la función de filtrar. Al final se vacía: pruebaAlta cuenta con
   las dos filas en su lugar. */
async function pruebaBuscador(page) {
  console.log("\n=== Buscar en las respuestas ===");
  const nombresVisibles = () => page.evaluate(() =>
    [...document.querySelectorAll("#respuestas-cuerpo tr")]
      .filter((tr) => tr.checkVisibility()).map((tr) => tr.children[1] ? tr.children[1].textContent : tr.textContent));
  const cuenta = () => page.evaluate(() => document.getElementById("buscar-respuestas-cuenta").textContent);

  igual("el buscador se ve", await page.evaluate(() => document.getElementById("buscar-respuestas").checkVisibility()), true);
  igual("sin buscar no dice ningún conteo", await cuenta(), "");

  await page.fill("#buscar-respuestas", "BRUNO");
  igual("encuentra por nombre, sin importar mayúsculas", await nombresVisibles(), ["Bruno Mena"]);
  igual("y dice cuántas quedan", await cuenta(), "1 de 2 respuestas");

  await page.fill("#buscar-respuestas", "sabado");
  igual("sin tildes encuentra lo que las lleva, y busca en cualquier pregunta", await nombresVisibles(), ["Ana Rojas"]);

  await page.fill("#buscar-respuestas", "rojas linea");
  igual("con varias palabras tienen que estar todas",
    await nombresVisibles(), ["Ninguna respuesta coincide con esa búsqueda."]);

  await page.fill("#buscar-respuestas", "cuenta creada");
  igual("encuentra también por si ya tiene cuenta", await nombresVisibles(), ["Bruno Mena"]);

  await page.fill("#buscar-respuestas", "");
  igual("al vaciarlo vuelven todas", await nombresVisibles(), ["Ana Rojas", "Bruno Mena"]);
}

/* Crear la cuenta desde una respuesta. Es lo único de esta página que le manda
   un correo a una persona de verdad, y lo que decide a QUIÉN se lo manda es
   adivinar cuál de las preguntas era el correo del alumno: por eso lo que se
   mira acá es qué sale puesto en el diálogo y qué cuerpo se manda, no que el
   botón "haga algo". */
async function pruebaAlta(page) {
  console.log("\n=== Crear la cuenta desde una respuesta ===");

  // Qué pregunta es cuál, con las etiquetas de un formulario de verdad que NO
  // declara ningún papel — que es como están todos los que ya existen.
  igual("se deduce qué pregunta es cuál por su etiqueta",
    await page.evaluate(() => papelesDe([
      { id: "pregunta",   etiqueta: "Nombre y 2 apellidos", tipo: "texto" },
      { id: "pregunta_2", etiqueta: "correo electrónico",   tipo: "texto" },
      { id: "pregunta_4", etiqueta: "Nombre encargado",     tipo: "texto" },
      { id: "pregunta_3", etiqueta: "correo encargado",     tipo: "texto" },
    ])),
    { alumno_nombre: "pregunta", alumno_correo: "pregunta_2",
      encargado_nombre: "pregunta_4", encargado_correo: "pregunta_3" });

  igual("«Correo de la persona encargada» no se confunde con el del alumno",
    await page.evaluate(() => papelesDe([
      { id: "a", etiqueta: "Nombre completo", tipo: "texto" },
      { id: "b", etiqueta: "Correo de la persona encargada", tipo: "correo" },
    ])),
    { alumno_nombre: "a", encargado_correo: "b" });

  igual("el papel declarado manda sobre lo que diga la etiqueta",
    await page.evaluate(() => papelesDe([
      { id: "x", etiqueta: "Correo de la mamá", tipo: "correo", papel: "alumno_correo" },
    ])), { alumno_correo: "x" });

  // Una respuesta que ya tiene cuenta no vuelve a ofrecer invitar.
  igual("la que ya tiene cuenta muestra la marca, no el botón",
    await page.evaluate(() => {
      const f = document.querySelectorAll("#respuestas-cuerpo tr")[1];
      const celda = f.children[f.children.length - 1];
      return celda.querySelector("button") ? "BOTÓN" : celda.textContent.split(" el ")[0].trim();
    }), "✅ Creada");

  /* Que el diálogo esté escondido se mide por el `display` que calcula el
     navegador, no por la clase: una utilidad de Tailwind con la misma
     especificidad ya dejó una vez un cartel a la vista con su `hidden` puesto,
     y la comprobación daba verde igual. */
  igual("el diálogo arranca invisible de verdad",
    await page.evaluate(() => getComputedStyle(document.getElementById("alta-fondo")).display), "none");

  // La que no la tiene, sí.
  await page.evaluate(() => {
    const f = document.querySelectorAll("#respuestas-cuerpo tr")[0];
    f.children[f.children.length - 1].querySelector("button").click();
  });
  await page.waitForSelector("#alta-fondo:not(.hidden)");
  igual("y al abrirlo se ve",
    await page.evaluate(() => getComputedStyle(document.getElementById("alta-fondo")).display), "block");

  igual("quien solo coordina no elige profesor",
    await page.evaluate(() => document.getElementById("alta-profesor").checkVisibility()), false);
  igual("a un profesor sí se le dice que queda en su clase",
    await page.evaluate(() => document.getElementById("alta-asignado").textContent),
    "queda asignado a tu clase");

  igual("el diálogo abre con cada dato en su lugar",
    await page.evaluate(() => [
      document.getElementById("alta-alumno-nombre").value,
      document.getElementById("alta-alumno-correo").value,
      document.getElementById("alta-encargado-nombre").value,
      document.getElementById("alta-encargado-correo").value,
      document.getElementById("alta-grupo").value,
    ]),
    ["Ana Rojas", "ana@x.cr", "Gina Rojas", "mama@x.cr", "7A"]);

  /* Sin correo del alumno no se manda nada: la invitación no tendría a dónde
     ir. El aviso además dice la salida —marcar «No tiene correo propio»—,
     porque este caso es justamente el de una familia que comparte el correo
     entre hermanos (ver verificar-alumno-sin-correo.js). */
  await page.fill("#alta-alumno-correo", "");
  await page.click("#alta-enviar");
  igual("sin el correo del alumno, avisa y no manda nada",
    await page.evaluate(() => document.getElementById("alta-msg").textContent + " · llamadas: " + window.__edge.length),
    "Falta el correo del alumno: es a donde va la invitación. Si no tiene, marca «No tiene correo propio». · llamadas: 0");

  await page.fill("#alta-alumno-correo", "ana@x.cr");
  await page.click("#alta-enviar");
  await page.waitForFunction(() => window.__edge.length > 0);

  const envio = await page.evaluate(() => window.__edge[0]);
  igual("llama a la función que da de alta", envio.url.replace(/^.*\/functions/, "/functions"),
    "/functions/v1/inscribir-alumno");
  /* `sin_correo: false`, `usuario: ""` y `contrasena: ""` van SIEMPRE, también
     en el alta normal: el servidor decide por ese campo y no por la ausencia
     del otro. Con correo propio la contraseña va vacía: es de la persona. */
  igual("manda el alumno, el encargado y de qué respuesta sale", envio.cuerpo,
    { respuesta_id: "resp-1", alumno_nombre: "Ana Rojas", alumno_email: "ana@x.cr",
      sin_correo: false, usuario: "",
      encargado_nombre: "Gina Rojas", encargado_email: "mama@x.cr",
      frecuencia: "semanal", grupo: "7A", contrasena: "",
      // El único paquete con cupo queda elegido solo, y viaja.
      paquete_id: "00000000-0000-4000-8000-0000000000aa" });
  igual("va firmada con la sesión de quien lo hace", envio.auth, "Bearer t");

  await page.waitForFunction(() =>
    getComputedStyle(document.getElementById("alta-fondo")).display === "none");
  igual("y esa fila pasa a mostrar la marca",
    await page.evaluate(() => {
      const f = document.querySelectorAll("#respuestas-cuerpo tr")[0];
      const celda = f.children[f.children.length - 1];
      return celda.querySelector("button") ? "SIGUE EL BOTÓN" : celda.textContent.split(" el ")[0].trim();
    }), "✅ Creada");
}

/* Quien administra da de alta aunque su rol no sea `profesor` (la cuenta de
   administración tiene role = 'admin'), pero no da clase: el alumno no se le
   asigna. Lo que decide eso son las Edge Functions (`asignado: false`); esto
   comprueba que la pantalla no prometa «queda asignado a tu clase» y que el
   aviso final diga que quedó sin profesor. */
async function pruebaAdministracion(browser) {
  console.log("\n=== Quien administra sin ser profesor ===");

  const { page, errores } = await abrir(browser, "/formularios.html", clienteFalso({
    rpc: {
      informes_resumen_alumnos: [],
      // Lo que la base le da a administración: todos los profesores.
      mi_gente: [
        { id: "p-zoe", full_name: "Zoe Mora", email: "zoe@x.cr", role: "profesor", total: 2 },
        { id: "p-beto", full_name: "Beto Solís", email: "beto@x.cr", role: "profesor", total: 2 },
      ],
    },
    tablas: {
      profiles: [{ id: "u-admin", role: "admin", is_admin: true, es_coordinador: false, full_name: "Oscar" }],
      formularios: [], formulario_respuestas: [],
    },
  }, "u-admin"));
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  igual("administración ve el botón «Alumno nuevo»",
    await page.evaluate(() => document.getElementById("alumno-nuevo-btn").checkVisibility()), true);

  await page.click("#alumno-nuevo-btn");
  await page.waitForSelector("#alta-fondo:not(.hidden)");
  igual("el diálogo no le promete asignarlo a su clase",
    await page.evaluate(() => document.getElementById("alta-asignado").textContent),
    "queda sin profesor hasta que se lo asignes en Administración");

  await page.evaluate(() => {
    window.__avisos = [];
    Avisos.avisar = (t) => { window.__avisos.push(t); };
    window.__edgeRespuesta = { ok: true, user_id: "u-nuevo", email: "ana@x.cr", usuario: "ana@x.cr",
      sin_correo: false, encargado_guardado: false, asignado: false, correo_enviado: true };
  });
  igual("puede elegir el profesor, y la lista viene de la base",
    await page.evaluate(() => [document.getElementById("alta-profesor").checkVisibility(),
      [...document.getElementById("alta-profesor").options].map((o) => o.textContent)]),
    [true, ["— Sin profesor por ahora —", "Beto Solís", "Zoe Mora"]]);
  igual("pide la lista entera de profesores, de a 200",
    await page.evaluate(() => window.__rpc.filter((r) => r.nombre === "mi_gente").map((r) => [r.args.p_rol, r.args.p_limite, r.args.p_desde])),
    [["profesor", 200, 0]]);

  await page.fill("#alta-alumno-nombre", "Ana Rojas");
  await page.fill("#alta-alumno-correo", "ana@x.cr");
  await page.click("#alta-enviar");
  await page.waitForFunction(() => window.__avisos.length > 0);
  igual("llama a create-student",
    await page.evaluate(() => window.__edge[0].url.replace(/^.*\/functions/, "/functions")),
    "/functions/v1/create-student");
  igual("sin elegir, no manda profesor",
    await page.evaluate(() => "profesor_id" in window.__edge[0].cuerpo), false);
  igual("el aviso dice que quedó sin profesor",
    await page.evaluate(() => /Quedó sin profesor: asígnaselo en Administración\./.test(window.__avisos[0])), true);

  // Eligiendo a una profesora: viaja su id y el aviso dice en qué clase quedó.
  await page.click("#alumno-nuevo-btn");
  await page.waitForSelector("#alta-fondo:not(.hidden)");
  igual("al volver a abrir, la elección arranca en blanco",
    await page.evaluate(() => document.getElementById("alta-profesor").value), "");
  await page.selectOption("#alta-profesor", "p-zoe");
  igual("el diálogo dice en qué clase queda",
    await page.evaluate(() => document.getElementById("alta-asignado").textContent), "queda en la clase de Zoe Mora");
  await page.evaluate(() => {
    window.__edgeRespuesta = Object.assign({}, window.__edgeRespuesta, { asignado: true, profesor_id: "p-zoe" });
  });
  await page.fill("#alta-alumno-nombre", "Luis Rojas");
  await page.fill("#alta-alumno-correo", "luis@x.cr");
  await page.click("#alta-enviar");
  await page.waitForFunction(() => window.__avisos.length > 1);
  igual("manda el profesor elegido",
    await page.evaluate(() => window.__edge[1].cuerpo.profesor_id), "p-zoe");
  igual("y el aviso lo dice",
    await page.evaluate(() => /Quedó en la clase de Zoe Mora\./.test(window.__avisos[1])), true);
  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

/* Quien supervisa también elige, entre los suyos, y la primera opción es él
   mismo: sin elegir, el alumno queda en su clase como siempre. Un profesor que
   no supervisa no ve el selector. */
async function pruebaSupervisor(browser) {
  console.log("\n=== Quien supervisa elige entre sus profesores ===");
  const { page, errores } = await abrir(browser, "/formularios.html", clienteFalso({
    rpc: {
      informes_resumen_alumnos: [],
      // mi_gente también lo trae a él mismo: no se ofrece dos veces.
      mi_gente: [
        { id: "u-sup", full_name: "Sara Vega", email: "sara@x.cr", role: "profesor", total: 2 },
        { id: "p-zoe", full_name: "Zoe Mora", email: "zoe@x.cr", role: "profesor", total: 2 },
      ],
    },
    tablas: {
      profiles: [{ id: "u-sup", role: "profesor", is_admin: false, es_supervisor: true, es_coordinador: true, full_name: "Sara Vega" }],
      formularios: [], formulario_respuestas: [],
    },
  }, "u-sup"));
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.click("#alumno-nuevo-btn");
  await page.waitForSelector("#alta-fondo:not(.hidden)");
  await page.waitForFunction(() => document.getElementById("alta-profesor").options.length > 0);
  igual("ve el selector, con ella misma primero",
    await page.evaluate(() => [document.getElementById("alta-profesor").checkVisibility(),
      [...document.getElementById("alta-profesor").options].map((o) => o.textContent)]),
    [true, ["Yo (Sara Vega)", "Zoe Mora"]]);
  igual("sin elegir, queda en su clase",
    await page.evaluate(() => document.getElementById("alta-asignado").textContent), "queda asignado a tu clase");
  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

/* formularios.html?alta=1 es «Cuenta nueva» del panel de quien supervisa:
   abre ya la caja de «＋ Alumno nuevo» y deja la dirección limpia, para que
   recargar no la vuelva a abrir. */
async function pruebaAltaDirecta(browser) {
  console.log("\n=== «Cuenta nueva» abre el alta directo ===");
  const { page, errores } = await abrir(browser, "/formularios.html?alta=1", clienteFalso({
    rpc: { informes_resumen_alumnos: [], mi_gente: [] },
    tablas: {
      profiles: [{ id: "u-sup", role: "profesor", is_admin: false, es_supervisor: true, es_coordinador: false, full_name: "Sara Vega" }],
      formularios: [], formulario_respuestas: [],
    },
  }, "u-sup"));
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  igual("la caja del alumno nuevo está abierta y con el foco en el nombre",
    await page.evaluate(() => [document.getElementById("alta-fondo").checkVisibility(),
      document.getElementById("alta-titulo").textContent, document.activeElement.id]),
    [true, "Crear una cuenta de alumno", "alta-alumno-nombre"]);
  igual("la dirección queda limpia", new URL(page.url()).search, "");
  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

/* Compartir un formulario con otro coordinador. Lo que hace cumplir quién
   puede leer qué se comprobó impersonando roles en SQL; esto es lo otro: que
   el bloque solo aparezca donde tiene que aparecer y que mande a la base
   exactamente lo que la pantalla dice que va a mandar. */
async function pruebaCompartir(browser) {
  console.log("\n=== Compartir con otro coordinador ===");

  const { page, errores } = await abrir(browser, "/formularios.html", clienteFalso({
    rpc: {
      informes_resumen_alumnos: [{ id: "a1", grupo: "7A" }],
      coordinadores_disponibles: [
        { id: "u-otro", nombre: "Otro Coordinador", email: "otro@x.cr" },
        { id: "u-tercero", nombre: "Tercera Coordinadora", email: "tercera@x.cr" },
      ],
    },
    tablas: {
      profiles: [{ id: "u-karina", role: "profesor", is_admin: false, es_coordinador: true, full_name: "Karina" }],
      formularios: [FORM],
      formulario_respuestas: RESPUESTAS,
      formulario_compartidos: [],
    },
  }, "u-karina"));
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });

  // Uno nuevo, sin id, no tiene con qué compartir todavía.
  await page.click("#nuevo-btn");
  await page.waitForSelector("#vista-editor:not(.hidden)");
  igual("un formulario nuevo no ofrece compartir",
    await page.evaluate(() => getComputedStyle(document.getElementById("bloque-compartir")).display), "none");
  await page.click("#volver-btn");
  await page.waitForSelector("#vista-lista:not(.hidden)");

  // El de siempre, que ya es de esta cuenta, sí.
  await page.evaluate(() => [...document.querySelectorAll("#lista button")].find((b) => b.textContent === "Editar").click());
  await page.waitForSelector("#vista-editor:not(.hidden)");
  await page.waitForFunction(() => getComputedStyle(document.getElementById("bloque-compartir")).display !== "none");
  igual("un formulario propio SÍ ofrece compartir",
    await page.evaluate(() => getComputedStyle(document.getElementById("bloque-compartir")).display), "block");
  igual("el selector ofrece a los coordinadores disponibles",
    await page.evaluate(() => [...document.getElementById("c-agregar").options].map((o) => o.textContent)),
    ["Otro Coordinador", "Tercera Coordinadora"]);
  igual("todavía no se comparte con nadie", await page.evaluate(() =>
    getComputedStyle(document.getElementById("c-nadie")).display), "block");

  await page.selectOption("#c-agregar", "u-otro");
  await page.click("#c-sumar");
  await page.waitForFunction(() => window.__escrituras.some((e) => e.tabla === "formulario_compartidos"));
  const compartido = await page.evaluate(() => window.__escrituras.find((e) => e.tabla === "formulario_compartidos"));
  igual("compartir manda el formulario y el coordinador elegidos",
    [compartido.accion, compartido.fila.formulario_id, compartido.fila.coordinador_id],
    ["insert", FORM.id, "u-otro"]);
  igual("la etiqueta se pinta con su nombre",
    await page.evaluate(() => document.getElementById("c-etiquetas").textContent.trim()), "Otro Coordinador✕");
  igual("y ya no se ofrece de nuevo en el selector",
    await page.evaluate(() => [...document.getElementById("c-agregar").options].map((o) => o.textContent)),
    ["Tercera Coordinadora"]);

  await page.click("#c-etiquetas button");
  await page.waitForFunction(() => window.__escrituras.some((e) => e.tabla === "formulario_compartidos" && e.accion === "delete"));
  igual("dejar de compartir se lo dice a la base",
    await page.evaluate(() => window.__escrituras.filter((e) => e.tabla === "formulario_compartidos").map((e) => e.accion)),
    ["insert", "delete"]);
  igual("y la etiqueta desaparece",
    await page.evaluate(() => document.getElementById("c-etiquetas").children.length), 0);

  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

/* Cerrar y reabrir desde la lista, sin entrar al editor. Uno abierto se
   cierra con abierto=false; uno que cerró su FECHA se reabre quitándole la
   fecha también: con solo abierto=true seguiría cerrado para todo el mundo,
   y el botón «funcionaría» sin cambiar nada. */
async function pruebaCerrar(browser) {
  console.log("\n=== Cerrar y reabrir un formulario (formularios.html) ===");
  const VENCIDO = Object.assign({}, FORM, { id: "form-2", slug: "torneo-viejo-zz99", titulo: "Torneo de octubre",
    cierra_el: "2026-10-04T05:59:59Z", formulario_respuestas: [{ count: 0 }] });
  const { page, errores } = await abrir(browser, "/formularios.html", clienteFalso({
    rpc: { informes_resumen_alumnos: [] },
    tablas: {
      profiles: [{ id: "u-karina", role: "profesor", is_admin: false, es_coordinador: true, full_name: "Karina" }],
      formularios: [FORM, VENCIDO],
    },
  }, "u-karina"));
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.evaluate(contestarAvisos);

  const tarjeta = (titulo) => `#lista > div:has(h3:text-is("${titulo}"))`;
  igual("la insignia: abierto, y el vencido dice cuándo venció",
    await page.evaluate(() => [...document.querySelectorAll("#lista > div")].map((d) => d.querySelector("h3 + span").textContent)),
    ["abierto", "venció el 3 oct"]);
  igual("cada uno ofrece lo que corresponde",
    await page.evaluate(() => [...document.querySelectorAll("#lista > div")].map((d) =>
      [...d.querySelectorAll("button")].map((b) => b.textContent).find((t) => /inscripciones/.test(t)))),
    ["Cerrar inscripciones", "Reabrir inscripciones"]);

  const llamadas = () => page.evaluate(() => window.__rpc.filter((r) => r.nombre === "formulario_fijar_abierto").map((r) => r.args));
  await page.click(`${tarjeta(FORM.titulo)} button:text-is("Cerrar inscripciones")`);
  await page.waitForFunction(() => window.__rpc.some((r) => r.nombre === "formulario_fijar_abierto"));
  igual("cerrar pregunta antes, con un botón que dice lo que hace",
    await page.evaluate(() => window.__avisos[0]), "¿Cerrar «Inscripción al Torneo Sub-14»?Quien abra el enlace va a ver que las inscripciones ya cerraron, y no va a poder mandar nada. Lo puedes reabrir cuando quieras.CancelarCerrar inscripciones");
  // Va por la función que valida (y que, al reabrir uno vencido, le quita la
  // fecha): no por un update directo, que al coordinador con quien se
  // compartió la RLS se lo rechaza.
  igual("cerrar le pide a la base cerrar ESE formulario", await llamadas(), [{ p_formulario: "form-1", p_abierto: false }]);
  igual("y no escribe la tabla directo", await page.evaluate(() => window.__escrituras.length), 0);

  await page.click(`${tarjeta("Torneo de octubre")} button:text-is("Reabrir inscripciones")`);
  await page.waitForFunction(() => window.__rpc.filter((r) => r.nombre === "formulario_fijar_abierto").length === 2);
  igual("reabrir uno vencido avisa que se le quita la fecha",
    await page.evaluate(() => /La fecha de cierre ya pasó/.test(window.__avisos[1])), true);
  igual("y le pide a la base reabrirlo", (await llamadas())[1], { p_formulario: "form-2", p_abierto: true });

  // El editor guarda la nota para quien llegue tarde.
  await page.evaluate((f) => abrirEditor(f), Object.assign({}, FORM, { mensaje_cierre: "Escríbenos si quedan cupos." }));
  await page.waitForSelector("#vista-editor:not(.hidden)");
  igual("el editor trae la nota guardada", await page.inputValue("#f-mensaje-cierre"), "Escríbenos si quedan cupos.");
  await page.fill("#f-mensaje-cierre", "  Pregunta por WhatsApp.  ");
  await page.click("#guardar-btn");
  await page.waitForFunction(() => window.__escrituras.length === 1);
  igual("y la guarda limpia", await page.evaluate(() => window.__escrituras[0].fila.mensaje_cierre), "Pregunta por WhatsApp.");

  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

/* El coordinador con quien se compartió (la cuenta que lleva el torneo)
   puede cerrar y reabrir, pero sigue sin poder editar ni borrar. Uno que solo
   ve por su coordinación, sin que se lo compartieran, no tiene el botón: la
   base se lo rechazaría. */
async function pruebaCerrarCompartido(browser) {
  console.log("\n=== Cerrar un formulario compartido conmigo (formularios.html) ===");
  const AJENO = Object.assign({}, FORM, { id: "form-3", titulo: "De mi equipo, sin compartir", creado_por: "u-otra",
    formulario_compartidos: [], formulario_respuestas: [{ count: 0 }] });
  const COMPARTIDO = Object.assign({}, FORM, { creado_por: "u-admin", formulario_compartidos: [{ coordinador_id: "u-campeones" }] });
  const { page, errores } = await abrir(browser, "/formularios.html", clienteFalso({
    rpc: { informes_resumen_alumnos: [] },
    tablas: {
      profiles: [{ id: "u-campeones", role: "profesor", is_admin: false, es_coordinador: true, full_name: "Campeones" }],
      formularios: [COMPARTIDO, AJENO],
    },
  }, "u-campeones"));
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.evaluate(contestarAvisos);
  igual("el compartido trae Cerrar, pero no Editar ni Borrar; el ajeno, ninguno",
    await page.evaluate(() => [...document.querySelectorAll("#lista > div")].map((d) =>
      [...d.querySelectorAll("button")].map((b) => b.textContent).join(", "))),
    ["Respuestas, Copiar enlace, Cerrar inscripciones", "Respuestas, Copiar enlace"]);
  await page.click('#lista button:text-is("Cerrar inscripciones")');
  await page.waitForFunction(() => window.__rpc.some((r) => r.nombre === "formulario_fijar_abierto"));
  igual("y cerrarlo va a la función que valida",
    await page.evaluate(() => window.__rpc.find((r) => r.nombre === "formulario_fijar_abierto").args),
    { p_formulario: "form-1", p_abierto: false });
  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

async function pruebaPublica(browser) {
  console.log("\n=== El lado público (formulario.html) ===");

  const sinSlug = await abrir(browser, "/formulario.html", clienteFalso({ rpc: {}, tablas: {} }, null));
  await sinSlug.page.waitForSelector("#no-esta:not(.hidden)", { timeout: 20000 });
  igual("sin enlace válido, lo dice", "ok", "ok");
  await sinSlug.page.close();

  const { page, errores } = await abrir(browser, "/formulario.html?f=torneo-sub14-ab12", clienteFalso({
    rpc: { formulario_publico: [{ titulo: FORM.titulo, descripcion: FORM.descripcion, grupo: FORM.grupo, campos: CAMPOS, cierra_el: "2026-10-04T23:59:59Z" }],
           responder_formulario: { ok: true } },
    tablas: {},
  }, null));
  await page.waitForSelector("#formulario:not(.hidden)", { timeout: 20000 });

  igual("el título, el equipo y la fecha de cierre",
    await page.evaluate(() => [document.getElementById("titulo").textContent,
                               document.getElementById("equipo").textContent,
                               document.getElementById("cierre").textContent].join(" | ")),
    "Inscripción al Torneo Sub-14 | 7A | Se puede llenar hasta el 4 de octubre de 2026.");
  igual("cada pregunta con su control",
    await page.evaluate(() => [...document.querySelectorAll("#campos > div")].map((d) => {
      const c = d.querySelector("input, select, textarea, fieldset");
      return c.tagName.toLowerCase() + (c.type ? ":" + c.type : "");
    })),
    ["input:text", "input:date", "input:email", "select:select-one", "fieldset:fieldset", "textarea:textarea", "fieldset:fieldset", "input:email", "input:text"]);
  // «Sí o no» son DOS botones de radio. Era una sola casilla «Sí», y en una
  // pregunta obligatoria nadie podía contestar que no.
  igual("una pregunta Sí o no trae las dos opciones, rotuladas con legend",
    await page.evaluate(() => {
      const f = document.getElementById("campo-6");
      return [f.querySelector("legend").textContent.trim(),
              ...[...f.querySelectorAll("input[type=radio]")].map((r) => r.value + ":" + r.parentElement.textContent.trim())].join(" | ");
    }), "Autorizo el uso de los datos * | si:Sí | no:No");
  igual("los obligatorios llevan su marca",
    await page.evaluate(() => document.querySelectorAll('#campos span[aria-hidden="true"]').length), 4);
  igual("un grupo de casillas se rotula con legend, no con label",
    await page.evaluate(() => !!document.querySelector("#campo-4 legend") && !document.querySelector('label[for="campo-4"]')), "true");
  igual("la aclaración aparece", await page.evaluate(() =>
    document.querySelectorAll("#campos > div")[2].textContent.indexOf("Ahí se manda la confirmación.") !== -1), "true");

  // Mandar sin los obligatorios no llama a la base.
  await page.click("#enviar");
  igual("sin los obligatorios, avisa y no manda nada",
    await page.evaluate(() => document.getElementById("msg").textContent + " · llamadas: " +
      window.__rpc.filter((r) => r.nombre === "responder_formulario").length),
    "Falta llenar: Nombre completo · llamadas: 0");

  await page.fill("#campo-0", "Ana Rojas");
  await page.fill("#campo-1", "2012-05-03");
  await page.fill("#campo-2", "mama@x.cr");
  await page.selectOption("#campo-3", "En línea");
  await page.check("#campo-4 input[value='Sábado']");
  await page.click("#enviar");
  igual("una Sí o no obligatoria sin contestar avisa, y el foco va a la primera opción",
    await page.evaluate(() => document.getElementById("msg").textContent + " · foco: " +
      (document.activeElement.closest("#campo-6") ? document.activeElement.value : document.activeElement.id)),
    "Falta llenar: Autorizo el uso de los datos · foco: si");
  // Contestar «No» es una respuesta: se puede mandar, y llega como false.
  await page.check("#campo-6 input[value='no']");
  // Con todo lleno pero sin aceptar la Política de privacidad (Ley 8968,
  // art. 5), tampoco se manda: el consentimiento va antes que los datos.
  await page.click("#enviar");
  igual("sin aceptar el uso de los datos, avisa y no manda nada",
    await page.evaluate(() => document.getElementById("msg").textContent + " · llamadas: " +
      window.__rpc.filter((r) => r.nombre === "responder_formulario").length + " · foco: " +
      document.activeElement.id),
    "Falta aceptar el uso de los datos (la casilla de la Política de privacidad). · llamadas: 0 · foco: acepto-datos");
  await page.check("#acepto-datos");
  await page.click("#enviar");
  await page.waitForSelector("#listo:not(.hidden)");
  const envio = await page.evaluate(() => window.__rpc.find((r) => r.nombre === "responder_formulario").args);
  igual("manda el slug del enlace", envio.p_slug, "torneo-sub14-ab12");
  igual("manda qué versión de la Política de privacidad se aceptó (la base la guarda)",
    envio.p_version_privacidad, await page.evaluate(() => window.LegalVersion.PRIVACIDAD));
  igual("manda las respuestas con la clave de cada pregunta", envio.p_respuestas,
    { nombre: "Ana Rojas", nacimiento: "2012-05-03", correo: "mama@x.cr", modalidad: "En línea", dias: ["Sábado"], autoriza: false });
  igual("lo que se dejó en blanco no se manda", "notas" in envio.p_respuestas, "false");

  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

/* Imágenes adjuntas. Lo que se rompe callado acá: subir a la carpeta de OTRO
   formulario (la base lo rechazaría, pero la familia vería "no se pudo"), mandar
   rutas distintas de las que se subieron, o una respuesta con foto que en la
   tabla se ve como un cuadro vacío o sin forma de bajarla. */
const PNG_1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

/* Un formulario cerrado no es «un enlace que no existe»: quien llega se
   entera de que las inscripciones cerraron, y de cuándo. Antes caía en el
   mismo cartel que un enlace mal copiado. */
async function pruebaPublicaCerrada(browser) {
  console.log("\n=== El lado público de un formulario cerrado ===");
  const cerrado = (fila) => abrir(browser, "/formulario.html?f=torneo-sub14-ab12", clienteFalso({
    rpc: { formulario_publico: [], formulario_cerrado: fila ? [fila] : [] }, tablas: {},
  }, null));
  const visible = (page, id) => page.evaluate((i) => document.getElementById(i).checkVisibility(), id);

  let { page, errores } = await cerrado({ titulo: FORM.titulo, grupo: "7A", cierra_el: "2026-10-05T05:59:59Z",
    motivo: "fecha", mensaje_cierre: "Si quedan cupos, escríbenos al WhatsApp." });
  await page.waitForSelector("#cerrado:not(.hidden)", { timeout: 20000 });
  igual("venció la fecha: lo dice, con el día en hora de Costa Rica",
    await page.evaluate(() => ["cerrado-titulo", "cerrado-equipo", "cerrado-motivo", "cerrado-mensaje"]
      .map((i) => document.getElementById(i).textContent).join(" | ")),
    "Inscripción al Torneo Sub-14 | 7A | El plazo para inscribirse venció el 4 de octubre de 2026. | Si quedan cupos, escríbenos al WhatsApp.");
  igual("se ve el aviso, no el formulario ni el «no existe»",
    [await visible(page, "cerrado"), await visible(page, "formulario"), await visible(page, "no-esta")], [true, false, false]);
  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();

  ({ page, errores } = await cerrado({ titulo: FORM.titulo, grupo: null, cierra_el: null, motivo: "cerrado", mensaje_cierre: null }));
  await page.waitForSelector("#cerrado:not(.hidden)", { timeout: 20000 });
  igual("lo cerró quien organiza: lo dice así, y sin nota no sale la caja",
    [await page.evaluate(() => document.getElementById("cerrado-motivo").textContent),
     await visible(page, "cerrado-mensaje"), await visible(page, "cerrado-equipo")],
    ["Quien organiza cerró el formulario: ya no se reciben más inscripciones.", false, false]);
  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();

  ({ page, errores } = await cerrado(null));
  await page.waitForSelector("#no-esta:not(.hidden)", { timeout: 20000 });
  igual("un enlace que no existe sigue diciendo que no está", await visible(page, "cerrado"), false);
  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

async function pruebaImagenes(browser) {
  console.log("\n=== Archivos adjuntos ===");
  const CAMPOS_FOTO = [
    { id: "nombre", etiqueta: "Nombre completo", tipo: "texto", requerido: true, ayuda: "", opciones: [], papel: "alumno_nombre" },
    { id: "cedula", etiqueta: "Foto de la cédula", tipo: "imagen", requerido: true, ayuda: "", opciones: [] },
    { id: "comprobante", etiqueta: "Comprobante de pago", tipo: "archivo", requerido: false, ayuda: "", opciones: [] },
  ];
  const ID = "0b6f0c7e-1111-4222-8333-444455556666";
  const { page, errores } = await abrir(browser, "/formulario.html?f=con-foto", clienteFalso({
    rpc: { formulario_publico: [{ id: ID, titulo: "Con foto", descripcion: "", grupo: "", campos: CAMPOS_FOTO, cierra_el: null }],
           responder_formulario: { ok: true } },
    tablas: {},
  }, null));
  await page.waitForSelector("#formulario:not(.hidden)", { timeout: 20000 });
  // Estas pruebas son de los adjuntos: el consentimiento ya se probó arriba.
  await page.check("#acepto-datos");
  igual("la pregunta de imagen es un selector de archivos de imagen",
    await page.evaluate(() => { const i = document.getElementById("campo-1"); return [i.type, i.accept, i.multiple]; }),
    ["file", "image/*", true]);
  igual("la de archivo acepta también PDF, Word y Excel",
    await page.evaluate(() => document.getElementById("campo-2").accept), "image/*,.pdf,.doc,.docx,.xls,.xlsx");

  await page.fill("#campo-0", "Ana Rojas");
  await page.click("#enviar");
  igual("sin la foto obligatoria no sube ni manda nada",
    await page.evaluate(() => document.getElementById("msg").textContent + " · " + (window.__subidas || []).length),
    "Falta llenar: Foto de la cédula · 0");

  const archivo = (n) => ({ name: n, mimeType: "image/png", buffer: PNG_1x1 });
  await page.setInputFiles("#campo-1", [archivo("frente.png"), archivo("atras.png"), archivo("sobra.png")]);
  igual("las elegidas se ven antes de mandar",
    await page.evaluate(() => [...document.querySelectorAll("#campo-1-lista img")].map((i) => i.alt)),
    ["Archivo 1: frente.png", "Archivo 2: atras.png", "Archivo 3: sobra.png"]);
  await page.click('#campo-1-lista button[aria-label^="Quitar el archivo 3"]');
  igual("quitar una la saca de la lista y lo dice",
    await page.evaluate(() => [document.querySelectorAll("#campo-1-lista img").length, document.getElementById("campo-1-estado").textContent]),
    [2, "2 archivos elegidos."]);

  // Un formato que no se recibe se dice ANTES de mandar, con su nombre.
  await page.setInputFiles("#campo-2", [{ name: "virus.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") }]);
  await page.click("#enviar");
  await page.waitForFunction(() => /virus\.exe/.test(document.getElementById("msg").textContent));
  igual("un .exe no se sube y se dice cuál",
    await page.evaluate(() => [/no es un formato/.test(document.getElementById("msg").textContent),
      window.__rpc.filter((r) => r.nombre === "responder_formulario").length]), [true, 0]);
  await page.click('#campo-2-lista button[aria-label^="Quitar el archivo 1"]');
  await page.setInputFiles("#campo-2", [{ name: "Comprobante SINPE.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 prueba") }]);
  igual("un PDF se enseña con su nombre, no como miniatura",
    await page.evaluate(() => document.getElementById("campo-2-lista").textContent.replace("✕", "").trim()), "📄 Comprobante SINPE.pdf");

  await page.click("#enviar");
  await page.waitForSelector("#listo:not(.hidden)");
  const subidas = await page.evaluate(() => window.__subidas);
  igual("sube solo los que quedaron, al bucket privado",
    subidas.map((x) => x.bucket), ["formulario-adjuntos", "formulario-adjuntos", "formulario-adjuntos"]);
  igual("las fotos van a la carpeta de ESTE formulario, como JPG achicado, con su nombre y sin pisar nada",
    subidas.slice(0, 2).map((x) => [new RegExp("^" + ID + "/[a-z0-9-]{8,64}/").test(x.ruta), x.ruta.split("/").pop(), x.tipo, x.upsert]),
    [[true, "frente.jpg", "image/jpeg", false], [true, "atras.jpg", "image/jpeg", false]]);
  igual("el PDF va tal cual, con su nombre saneado y su tipo",
    [subidas[2].ruta.split("/").pop(), subidas[2].tipo], ["Comprobante-SINPE.pdf", "application/pdf"]);
  const envio = await page.evaluate(() => window.__rpc.find((r) => r.nombre === "responder_formulario").args);
  igual("la respuesta lleva exactamente las rutas que se subieron",
    [envio.p_respuestas.cedula, envio.p_respuestas.comprobante], [subidas.slice(0, 2).map((x) => x.ruta), [subidas[2].ruta]]);
  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();

  // Del otro lado: quien coordina ve las fotos y las baja.
  const FORM_FOTO = Object.assign({}, FORM, { id: ID, campos: CAMPOS_FOTO, formulario_respuestas: [{ count: 1 }] });
  const r2 = await abrir(browser, "/formularios.html", clienteFalso({
    rpc: { informes_resumen_alumnos: [] },
    tablas: {
      profiles: [{ id: "u-karina", role: "profesor", is_admin: false, es_coordinador: true, full_name: "Karina" }],
      formularios: [FORM_FOTO],
      formulario_respuestas: [{ id: "r-f", created_at: "2026-09-20T10:00:00Z", cuenta_id: null, cuenta_creada_at: null,
        respuestas: { nombre: "Ana Rojas", cedula: [ID + "/aaaaaaaa-1111/frente.jpg", ID + "/rota-0000/atras.jpg"],
                     comprobante: [ID + "/bbbbbbbb-2222/Comprobante-SINPE.pdf"] } }],
      formulario_compartidos: [],
    },
  }, "u-karina"));
  const p2 = r2.page;
  await p2.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await p2.evaluate(() => [...document.querySelectorAll("#lista button")].find((b) => b.textContent === "Respuestas").click());
  await p2.waitForSelector("#vista-respuestas:not(.hidden)");
  await p2.click("#tab-tabla");
  // La tabla se pinta al abrir su pestaña: se espera a que la foto termine de cargar.
  await p2.waitForFunction(() => document.querySelector("#respuestas-cuerpo img[src^='blob:']")
    && document.querySelector("#respuestas-cuerpo img").complete
    && document.querySelector("#respuestas-cuerpo td").parentElement.textContent.indexOf("No se pudo abrir") !== -1);
  igual("se piden al bucket privado, no por una URL pública",
    await p2.evaluate(() => window.__bajadas.map((b) => b.bucket)), ["formulario-adjuntos", "formulario-adjuntos", "formulario-adjuntos"]);
  igual("la miniatura se ve de verdad",
    await p2.evaluate(() => { const i = document.querySelector("#respuestas-cuerpo img"); return i.complete && i.naturalWidth > 0 && i.getBoundingClientRect().height > 0; }),
    true);
  igual("y se abre en grande y se descarga con un nombre que dice de quién es",
    await p2.evaluate(() => { const f = document.querySelector("#respuestas-cuerpo figure"); const [ver, bajar] = f.querySelectorAll("a");
      return [ver.href.startsWith("blob:"), ver.target, bajar.href === ver.href, bajar.download]; }),
    [true, "_blank", true, "Ana-Rojas-Foto-de-la-cedula-frente.jpg"]);
  igual("el PDF se ofrece por su nombre, y se descarga con él",
    await p2.evaluate(() => { const f = [...document.querySelectorAll("#respuestas-cuerpo figure")].pop(); const [ver, bajar] = f.querySelectorAll("a");
      return [ver.textContent, bajar.download, !!f.querySelector("img")]; }),
    ["📄 Comprobante-SINPE.pdf", "Ana-Rojas-Comprobante-de-pago-Comprobante-SINPE.pdf", false]);
  igual("la que no se pudo bajar lo dice, sin enlace de descarga",
    await p2.evaluate(() => [document.querySelectorAll("#respuestas-cuerpo figure a[download]").length,
      /No se pudo abrir «atras\.jpg»/.test(document.getElementById("respuestas-cuerpo").textContent)]), [2, true]);
  const csv = await p2.evaluate(() => {
    let texto = ""; const orig = URL.createObjectURL;
    URL.createObjectURL = (b) => { b.text().then((t) => { window.__csv = t; }); return orig(b); };
    document.getElementById("csv-btn") && document.getElementById("csv-btn").click();
    return new Promise((ok) => setTimeout(() => ok(window.__csv || ""), 300));
  });
  igual("en el CSV la foto se cuenta, no se pega una ruta", csv.indexOf("2 archivos adjuntos") !== -1 && csv.indexOf(ID + "/") === -1, true);
  r2.errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await p2.close();
}

/* Un pedido de comida (js/formulario-comidas.js) abre en «Por persona»: una
   ficha por persona, con su plato en su día, y los platos sumados por día. */
async function pruebaComidas(browser) {
  console.log("\n=== El pedido de comida, por persona ===");
  const campo = (id, tipo) => ({ id, etiqueta: id, tipo, requerido: false });
  const campos = [campo("responsable", "texto"), campo("telefono", "telefono"), campo("alergias", "parrafo"), campo("desayunos_detalle", "parrafo"),
    campo("almuerzos_detalle", "parrafo"), campo("cenas_detalle", "parrafo"), campo("total_crc", "numero")];
  const { page, errores } = await abrir(browser, "/formularios.html", clienteFalso({
    rpc: { informes_resumen_alumnos: [] },
    tablas: {
      profiles: [{ id: "u-karina", role: "profesor", is_admin: false, es_coordinador: true, full_name: "Karina" }],
      formularios: [Object.assign({}, FORM, { campos })],
      formulario_respuestas: [
        { id: "p1", created_at: "2026-12-03T10:00:00Z", cuenta_id: null, respuestas: { responsable: "Zoe Mora", telefono: "80000000", total_crc: 14800,
          alergias: ["Beto Mora — Maní; y leche"],
          desayunos_detalle: ["Zoe Mora — sáb 26 · dom 27: Desayuno tico con huevo y queso, y café"],
          almuerzos_detalle: ["Zoe Mora — sáb 26: Casado con pollo", "Beto Mora — sáb 26: Casado con pollo; dom 27: Casado con chuleta"],
          cenas_detalle: ["Beto Mora — dom 27: Plato del día: casado con chuleta"] } },
        { id: "p2", created_at: "2026-12-04T10:00:00Z", cuenta_id: null, respuestas: { responsable: "Álvaro Sol", telefono: "81111111", total_crc: 2800,
          almuerzos_detalle: ["Álvaro Sol — lo que haya"] } },
      ],
    },
  }, "u-karina"));
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.evaluate(() => [...document.querySelectorAll("#lista button")].find((b) => b.textContent === "Respuestas").click());
  await page.waitForSelector("#vista-respuestas:not(.hidden)");
  const nombres = () => page.evaluate(() => [...document.querySelectorAll(".comidas-persona h4")].map((h) => h.textContent));
  const filasDe = (sel) => page.evaluate((s) => [...document.querySelectorAll(s + " tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent)), sel);
  igual("abre en «Por persona», y se ve", await page.evaluate(() => document.getElementById("panel-comidas").checkVisibility()), true);
  igual("una ficha por persona, en orden alfabético", await nombres(), ["Álvaro Sol", "Beto Mora", "Zoe Mora"]);
  igual("cada plato en su día y su comida", await filasDe(".comidas-persona:nth-child(2)"),
    [["sáb 26", "—", "Casado con pollo", "—"], ["dom 27", "—", "Casado con chuleta", "Casado con chuleta"]]);
  igual("el desayuno se reparte en sus días", (await filasDe(".comidas-persona:nth-child(3)")).map((f) => f[1]),
    ["Tico con huevo y queso, y café", "Tico con huevo y queso, y café"]);
  igual("la alergia sale entera y solo en su persona", await page.evaluate(() => [...document.querySelectorAll(".comidas-alergia")].map((p) => p.parentElement.querySelector("h4").textContent + " " + p.textContent)),
    ["Beto Mora ⚠ Alergias o restricciones: Maní; y leche"]);
  igual("un renglón con otra forma no se pierde", await page.evaluate(() => document.querySelector(".comidas-persona").textContent.includes("Almuerzo: lo que haya")), true);
  igual("los platos se suman por día", (await filasDe(".comidas-platos"))[0], ["sáb 26", "1 plato1 × Tico con huevo y queso, y café", "2 platos2 × Casado con pollo", "—"]);
  await page.fill("#buscar-respuestas", "beto mora");
  igual("el buscador deja solo a esa persona, no a todo el pedido", await nombres(), ["Beto Mora"]);
  await page.fill("#buscar-respuestas", "");
  const csv = await page.evaluate(() => FormularioComidas.csv(respuestasActuales.filas).split("\r\n"));
  igual("el CSV lleva una fila por persona y día", [csv.length, csv[2].startsWith('"Beto Mora";"sáb 26";"";"Casado con pollo";""')], [6, true]);
  await page.focus("#tab-comidas");
  await page.keyboard.press("ArrowLeft");
  igual("con el teclado se pasa a la Tabla", await page.evaluate(() => document.activeElement.id), "tab-tabla");
  igual("en la Tabla, cada persona en su renglón", await page.evaluate(() => document.querySelector("#respuestas-cuerpo tr").children[5].textContent.split("\n\n").length), 2);
  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaArmador(browser);
    await pruebaAdministracion(browser);
    await pruebaSupervisor(browser);
    await pruebaAltaDirecta(browser);
    await pruebaCompartir(browser);
    await pruebaCerrar(browser);
    await pruebaCerrarCompartido(browser);
    await pruebaPublica(browser);
    await pruebaPublicaCerrada(browser);
    await pruebaImagenes(browser);
    await pruebaComidas(browser);
  } finally {
    await browser.close();
  }
  console.log(fallos ? "\n" + fallos + " comprobación(es) fallaron" : "\nTodo bien: las dos páginas mandan lo correcto.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
