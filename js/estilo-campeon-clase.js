/* ===== Ajedrez Integral — Qué campeón mundial le tocó a cada alumno (Informes) =====
 *
 * Informes, tema «🏆 Campeón mundial de cada uno»: la última vez que cada
 * alumno hizo el test «¿Qué campeón mundial juega como tú?»
 * (entreno/campeon.html), con su estilo, su campeón o campeona, la afinidad y
 * la fecha; arriba, cuántos de la clase salieron con cada campeón, y abajo
 * quiénes todavía no lo hicieron.
 *
 * - Quién ve qué lo decide la RLS de public.estilo_campeon (el alumno, quien
 *   le da clase, quien lo supervisa y administración): acá solo se pide lo de
 *   los alumnos del filtro de Informes.
 * - Las filas guardan respuestas, no el campeón: se calcula aquí con
 *   EstiloCampeones.resultado. Una fila de otra versión del banco no se
 *   vuelve a etiquetar con la regla nueva: se dice que es de una versión
 *   anterior y que lo repita.
 * - De mil en mil y de a 100 alumnos (PostgREST corta a ~1000 filas sin
 *   avisar, y la lista de ids va en la dirección del pedido).
 *
 *   EstiloCampeonClase.montar(contenedor, { sb, alumnos: [{ id, nombre }], sinIntro })
 *
 * También lo usa la clase en vivo (js/clase-entrenamientos.js) con los
 * alumnos conectados, sin el párrafo que explica el test (`sinIntro`).
 *
 * Ver «¿Qué campeón mundial juega como tú?» en docs/decisiones/entrenamiento.md.
 * Lo comprueba herramientas/verificar-estilo-campeon-clase.js.
 */
(function () {
  "use strict";
  const SUB = "text-sm text-brand-500 dark:text-brand-300";

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }

  async function ultimas(sb, alumnos) {
    const ultima = new Map();
    for (let i = 0; i < alumnos.length; i += 100) {
      const ids = alumnos.slice(i, i + 100).map((a) => a.id);
      for (let desde = 0; ; desde += 1000) {
        const { data, error } = await sb.from("estilo_campeon").select("alumno_id, version, respuestas, created_at")
          .in("alumno_id", ids).order("created_at", { ascending: false }).range(desde, desde + 999);
        if (error) throw error;
        (data || []).forEach((f) => { if (!ultima.has(f.alumno_id)) ultima.set(f.alumno_id, f); });
        if (!data || data.length < 1000) break;
      }
    }
    return ultima;
  }

  async function montar(contenedor, o) {
    if (!contenedor || !o || !o.sb) return;
    const C = window.EstiloCampeones;
    contenedor.textContent = "";
    const estado = el("p", SUB, "Cargando…");
    estado.setAttribute("role", "status");
    contenedor.appendChild(estado);
    const alumnos = o.alumnos || [];
    let ultima;
    try { ultima = await ultimas(o.sb, alumnos); }
    catch (e) { estado.textContent = "No se pudieron leer los resultados: " + (e.message || e); return; }
    estado.textContent = "";

    const con = alumnos.filter((a) => ultima.has(a.id)).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    const sin = alumnos.filter((a) => !ultima.has(a.id)).map((a) => a.nombre).sort((a, b) => a.localeCompare(b, "es"));

    if (!o.sinIntro) contenedor.appendChild(el("p", SUB + " mb-3",
      "El test «¿Qué campeón mundial juega como tú?» (30 preguntas, en el panel del alumno). Mide lo que cada uno dice que haría: sirve para abrir la charla en clase, no para elegir aperturas (para eso está la prueba de estilo)."));

    if (!con.length) {
      contenedor.appendChild(el("p", "text-sm text-brand-700 dark:text-brand-200", "Todavía nadie de la lista hizo el test."));
    } else {
      const filas = con.map((a) => {
        const f = ultima.get(a.id);
        const vigente = C && f.version === C.VERSION && Array.isArray(f.respuestas);
        return { a, f, r: vigente ? C.resultado(f.respuestas) : null };
      });

      // Cuántos salieron con cada campeón.
      const cuenta = new Map();
      for (const x of filas) if (x.r) cuenta.set(x.r.campeon.id, { c: x.r.campeon, n: ((cuenta.get(x.r.campeon.id) || {}).n || 0) + 1 });
      if (cuenta.size) {
        const resumen = el("div", "bg-white dark:bg-brand-900 rounded-xl shadow-md p-4 mb-4");
        resumen.setAttribute("data-campeon-resumen", "");
        resumen.appendChild(el("h3", "font-serif font-bold text-brand-800 dark:text-white mb-2", "En la clase"));
        const ul = el("ul", "flex flex-wrap gap-2");
        [...cuenta.values()].sort((x, y) => y.n - x.n || x.c.nombre.localeCompare(y.c.nombre, "es")).forEach(({ c, n }) => {
          ul.appendChild(el("li", "text-sm bg-brand-50 dark:bg-brand-800 text-brand-800 dark:text-brand-100 rounded-full px-3 py-1",
            `${c.nombre}: ${n} ${n === 1 ? "alumno" : "alumnos"}`));
        });
        resumen.appendChild(ul);
        contenedor.appendChild(resumen);
      }

      const envoltura = el("div", "overflow-x-auto");
      const tabla = el("table", "w-full text-sm text-left");
      tabla.setAttribute("data-campeon-tabla", "");
      const cab = el("thead", "text-xs uppercase text-brand-500 dark:text-brand-300");
      const trc = el("tr");
      ["Alumno", "Estilo", "Campeón o campeona", "Afinidad", "Lo hizo el"].forEach((t) => { const th = el("th", "py-2 pr-3 font-semibold", t); th.scope = "col"; trc.appendChild(th); });
      cab.appendChild(trc);
      tabla.appendChild(cab);
      const cuerpo = el("tbody");
      for (const { a, f, r } of filas) {
        const tr = el("tr", "border-t border-brand-100 dark:border-brand-800 align-top");
        tr.setAttribute("data-alumno", a.id);
        const th = el("th", "py-2 pr-3 font-semibold text-brand-800 dark:text-white", a.nombre);
        th.scope = "row";
        tr.appendChild(th);
        if (r) {
          tr.appendChild(el("td", "py-2 pr-3 text-brand-700 dark:text-brand-200", r.estilo.nombre));
          const td = el("td", "py-2 pr-3 text-brand-700 dark:text-brand-200");
          td.appendChild(el("span", "font-semibold", r.campeon.nombre));
          td.appendChild(el("span", "block text-xs text-brand-500 dark:text-brand-300",
            `${r.campeon.genero === "f" ? "Campeona" : "Campeón"} mundial ${r.campeon.anios}. También: ${r.parecidos.map((c) => c.nombre).join(" y ")}`));
          tr.appendChild(td);
          tr.appendChild(el("td", "py-2 pr-3 text-brand-700 dark:text-brand-200", r.campeon.afinidad + " %"));
        } else {
          const td = el("td", "py-2 pr-3 text-brand-500 dark:text-brand-300", "Lo hizo con una versión anterior del test: pídele que lo repita.");
          td.colSpan = 3;
          tr.appendChild(td);
        }
        tr.appendChild(el("td", "py-2 pr-3 text-brand-500 dark:text-brand-300 whitespace-nowrap",
          window.HoraCR ? HoraCR.fecha(f.created_at, { day: "numeric", month: "short", year: "numeric" }) : ""));
        cuerpo.appendChild(tr);
      }
      tabla.appendChild(cuerpo);
      envoltura.appendChild(tabla);
      contenedor.appendChild(envoltura);
    }
    if (sin.length) {
      const p = el("p", SUB + " mt-3", "Sin el test: " + sin.join(", ") + ".");
      p.setAttribute("data-campeon-sin", "");
      contenedor.appendChild(p);
    }
  }

  window.EstiloCampeonClase = { montar };
})();

/*! rev bfb5bbb0d2d82f9f */
