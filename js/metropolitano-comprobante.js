/* Los comprobantes de pago de un envío del Metropolitano 2026: adjuntar,
 * agregar otro y quitar uno agregado. Lo usan la página de tesorería
 * (metropolitano-tesoreria.html) y la lista de inscritos de administración
 * (metropolitano-inscritos.html), así que va en una sola copia.
 *
 * Pedidos del dueño (29/11/2026): «poder adjuntar comprobante a mano» y «que
 * se puedan agregar varios comprobantes, por si pagan por separado». El
 * primero queda en `comprobante` (el que mandó la persona o el primero que se
 * adjuntó a mano) y los demás en `comprobantes_extra` ({ruta, por, en}). Lo
 * decide la base: metropolitano_tesoreria_comprobante() pone el primero o
 * agrega otro (cambiar el primero es solo de administración) y
 * metropolitano_tesoreria_comprobante_quitar() saca uno agregado (quien lo
 * agregó o administración). Las dos lo ponen en todo el envío.
 * Desde el 2/12/2026 la persona también manda varios desde el formulario y
 * con su enlace (`origen` 'formulario' o 'correccion', sin `por`): solo
 * administración los quita.
 * Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const BUCKET = "metropolitano-2026";
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
  const extras = (x) => (Array.isArray(x && x.comprobantes_extra) ? x.comprobantes_extra : []).filter((e) => e && typeof e.ruta === "string");
  // Todos los comprobantes del envío, el primero adelante.
  const rutas = (x) => [x && x.comprobante].concat(extras(x).map((e) => e.ruta)).filter((r) => typeof r === "string" && r);
  // La lista de administración lee la tabla directo y trae el id, no el nombre.
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const quien = (nombre, id, yo) => (nombre && !UUID.test(nombre) ? nombre : (id || nombre) && (id || nombre) === yo ? "ti" : "tesorería");
  const fecha = (t) => window.HoraCR.fechaHora(t).replace(/\.?$/, ".");

  /* El botón que sube un archivo y lo pone en el envío. `id` es una fila del
     envío; `listo(filas)` recibe las filas que devuelve la base, ya al día. */
  function boton(o) {
    const caja = el("div");
    const inp = el("input", "sr-only"); inp.type = "file"; inp.accept = "image/*,.pdf,application/pdf"; inp.dataset.adjuntarComprobante = "";
    inp.id = "adjuntar-" + o.clave + (o.reemplazar ? "-cambiar" : "");
    const lab = el("label", "inline-block cursor-pointer border border-accent-500 text-sm font-semibold px-3 py-1.5 rounded focus-within:ring-2 focus-within:ring-accent-400", o.texto);
    lab.htmlFor = inp.id;
    lab.setAttribute("aria-label", o.texto + " de " + o.etiqueta + " (foto o PDF)");
    const est = el("p", "text-xs text-brand-500 dark:text-brand-300 mt-1"); est.setAttribute("aria-live", "polite");
    caja.append(inp, lab, est);
    inp.addEventListener("change", async () => {
      const a = inp.files[0]; inp.value = "";
      if (!a) return;
      inp.disabled = true; est.textContent = "Subiendo «" + a.name + "»…";
      try {
        const listo = await window.Adjuntos.preparar(a, false);
        const ext = (/\.([a-z0-9]+)$/.exec(listo.nombre) || [])[1];
        if (!["jpg", "png", "webp", "pdf"].includes(ext)) throw new Error("«" + a.name + "» no es una foto ni un PDF.");
        const id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
        const ruta = "comprobante/" + id + "/" + listo.nombre;
        const sub = await window.sb.storage.from(BUCKET).upload(ruta, listo.blob, { contentType: listo.tipo, upsert: false });
        if (sub.error) throw new Error("No se pudo subir «" + a.name + "». Revisa la conexión e intenta de nuevo.");
        const args = { p_id: o.id, p_ruta: ruta };
        if (o.reemplazar) args.p_reemplazar = true;
        const { data, error } = await window.sb.rpc("metropolitano_tesoreria_comprobante", args);
        if (error) throw new Error(error.message);
        window.Avisos.avisar((o.reemplazar ? "Comprobante cambiado" : o.hayOtro ? "Comprobante agregado" : "Comprobante adjuntado") + ": " + o.etiqueta + ".");
        o.listo(data || []);
      } catch (e) {
        est.textContent = "";
        inp.disabled = false;
        window.Avisos.avisar("No se pudo adjuntar el comprobante: " + (e.message || e), { tipo: "error" });
      }
    });
    return caja;
  }

  /* Quién agregó cada comprobante y, a quien puede, el botón para quitarlo.
     `yo` es el id de quien mira; `admin`, si es administración. */
  function detalle(x, o) {
    const lista = extras(x);
    const ul = el("ul", "text-xs text-brand-500 dark:text-brand-300 space-y-1 max-w-[16rem]"); ul.dataset.comprobantesExtra = "";
    if (x.comprobante_a_mano_en) ul.append(el("li", "", "1.º adjuntado a mano por " + quien(x.comprobante_a_mano_por, x.comprobante_a_mano_por, o.yo) + " el " + fecha(x.comprobante_a_mano_en)));
    lista.forEach((e, i) => {
      const li = el("li", "flex flex-wrap items-center gap-x-2");
      // Los que manda la persona (sin cuenta: `por` va vacío) dicen de dónde vinieron.
      const deQuien = e.origen === "formulario" ? "mandado por la persona al inscribirse"
        : e.origen === "correccion" ? "mandado por la persona con su enlace"
        : "agregado por " + quien(e.por_nombre, e.por, o.yo);
      li.append(el("span", "", (i + 2) + ".º " + deQuien + (e.en ? " el " + fecha(e.en) : ".")));
      if (o.admin || (o.yo && e.por === o.yo)) {
        const q = el("button", "underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded", "Quitar");
        q.type = "button"; q.dataset.quitarComprobante = e.ruta;
        q.setAttribute("aria-label", "Quitar el comprobante " + (i + 2) + " de " + o.etiqueta);
        q.addEventListener("click", async () => {
          if (!(await window.Avisos.confirmar("El comprobante " + (i + 2) + " deja de estar en " + o.etiqueta + ". El estado del pago no cambia.",
            { titulo: "¿Quitar este comprobante?", aceptar: "Quitar el comprobante", peligro: true }))) return;
          q.disabled = true;
          const { data, error } = await window.sb.rpc("metropolitano_tesoreria_comprobante_quitar", { p_id: o.id, p_ruta: e.ruta });
          if (error) { q.disabled = false; window.Avisos.avisar("No se pudo quitar: " + error.message, { tipo: "error" }); return; }
          window.Avisos.avisar("Comprobante quitado de " + o.etiqueta + ".");
          o.listo(data || []);
        });
        li.append(q);
      }
      ul.append(li);
    });
    return ul;
  }

  window.MetropolitanoComprobante = { rutas, extras, boton, detalle };
})();

/*! rev bfb5bbb0d2d82f9f */
