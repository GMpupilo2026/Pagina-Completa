/* Partir un PDF en diapositivas: una imagen por página, en el navegador.

   Una sola copia para las dos pantallas que suben presentaciones propias:
   - la clase en vivo (js/clase-presentacion.js, bucket «presentaciones»);
   - los seminarios de arbitraje (js/seminarios-admin.js, bucket «seminarios»).

   pdf.js (vendorizado: js/pdf.min.js y su worker) dibuja cada página a 1600 px
   de ancho y se guarda en WebP (o JPG si el navegador no sabe hacer WebP, como
   Safari viejo), con el texto de la página para el lector de pantalla. Quien
   llama decide dónde va cada imagen (`subir`): este módulo no sabe de buckets.

     PdfDiapositivas.problema(archivo)   → texto del problema o null
     PdfDiapositivas.partir(archivo, { alPaso(texto), subir(n, blob, formato) → ruta })
       → { paginas, formato, textos, subidas }
       Si algo falla, lanza un Error con el mensaje para la persona y, en
       `error.subidas`, las rutas que alcanzaron a subir: quien llama las borra
       (una subida a medias no tiene que quedar).

   Ver «La presentación de la clase» en docs/decisiones/clase-en-vivo.md y «Los
   seminarios de arbitraje» en docs/decisiones/permisos-y-roles.md. */
window.PdfDiapositivas = (function () {
    "use strict";
    const MAX_PAGINAS = 200;
    const MAX_MB = 60;
    const TOPE_IMAGEN = 3 * 1024 * 1024; // el de los dos buckets
    const ANCHO = 1600;

    let cargando = null;
    function cargarPdfjs() {
        if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
        if (!cargando) {
            cargando = new Promise((resolve, reject) => {
                const s = document.createElement("script");
                s.src = "js/pdf.min.js";
                s.onload = () => (window.pdfjsLib ? resolve(window.pdfjsLib) : reject(new Error("sin pdfjsLib")));
                s.onerror = () => reject(new Error("no se pudo bajar pdf.js"));
                document.head.appendChild(s);
            }).catch((e) => { cargando = null; throw e; });
        }
        return cargando;
    }

    function textoDePagina(contenido) {
        let s = "";
        (contenido.items || []).forEach((it) => { s += (it.str || "") + (it.hasEOL ? "\n" : " "); });
        return s.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim().slice(0, 4000);
    }

    const lienzoABlob = (canvas, tipo, calidad) => new Promise((r) => canvas.toBlob(r, tipo, calidad));

    function problema(archivo) {
        if (!archivo) return "Elige el PDF de la presentación.";
        if (!(archivo.type === "application/pdf" || /\.pdf$/i.test(archivo.name))) {
            return "Tiene que ser un PDF. En PowerPoint: Archivo → Exportar → PDF. En Google Slides: Archivo → Descargar → PDF.";
        }
        if (archivo.size > MAX_MB * 1024 * 1024) {
            return "El PDF pesa más de " + MAX_MB + " MB. Expórtalo con las imágenes comprimidas y vuelve a intentarlo.";
        }
        return null;
    }

    function falla(texto, subidas) {
        const e = new Error(texto);
        e.subidas = subidas.slice();
        return e;
    }

    async function partir(archivo, op) {
        const alPaso = (op && op.alPaso) || function () {};
        const subir = op && op.subir;
        const p = problema(archivo);
        if (p) throw falla(p, []);
        alPaso("Preparando el lector de PDF…");
        let doc;
        try {
            const pdfjs = await cargarPdfjs();
            if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = "js/pdf.worker.min.js";
            doc = await pdfjs.getDocument({ data: await archivo.arrayBuffer() }).promise;
        } catch (e) {
            console.error(e);
            throw falla("No se pudo leer ese PDF. ¿Está protegido con contraseña o dañado?", []);
        }
        const total = doc.numPages;
        if (total > MAX_PAGINAS) throw falla("Tiene " + total + " páginas: el tope es " + MAX_PAGINAS + ". Pártela en dos presentaciones.", []);
        const subidas = [];
        const textos = [];
        let formato = null;
        for (let n = 1; n <= total; n++) {
            alPaso("Preparando la diapositiva " + n + " de " + total + "…");
            let blob;
            try {
                const pagina = await doc.getPage(n);
                const v1 = pagina.getViewport({ scale: 1 });
                const vista = pagina.getViewport({ scale: ANCHO / v1.width });
                const canvas = document.createElement("canvas");
                canvas.width = Math.round(vista.width);
                canvas.height = Math.round(vista.height);
                const ctx = canvas.getContext("2d");
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                await pagina.render({ canvasContext: ctx, viewport: vista }).promise;
                textos.push(textoDePagina(await pagina.getTextContent()));
                if (!formato) {
                    blob = await lienzoABlob(canvas, "image/webp", 0.8);
                    formato = blob && blob.type === "image/webp" ? "webp" : "jpg";
                }
                if (!blob || formato === "jpg") blob = await lienzoABlob(canvas, formato === "webp" ? "image/webp" : "image/jpeg", 0.85);
                if (blob && blob.size > TOPE_IMAGEN) blob = await lienzoABlob(canvas, formato === "webp" ? "image/webp" : "image/jpeg", 0.55);
                pagina.cleanup();
            } catch (e) {
                console.error(e);
                throw falla("No se pudo dibujar la página " + n + " del PDF.", subidas);
            }
            if (!blob || blob.size > TOPE_IMAGEN) throw falla("La página " + n + " queda demasiado pesada aun comprimida.", subidas);
            let ruta;
            try {
                ruta = await subir(n, blob, formato);
            } catch (e) {
                console.error(e);
                throw falla((e && e.message) || ("No se pudo subir la diapositiva " + n + "."), subidas);
            }
            subidas.push(ruta);
        }
        return { paginas: total, formato, textos, subidas };
    }

    return { MAX_PAGINAS, MAX_MB, TOPE_IMAGEN, ANCHO, problema, partir };
})();

/*! rev bfb5bbb0d2d82f9f */
