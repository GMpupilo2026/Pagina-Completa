/* El reloj de la pantalla dividida de la sala de control del Metropolitano
 * (js/metropolitano-camaras.js). Corre en un Web Worker porque los relojes de
 * un worker no se frenan como los de la página: con la pestaña de la sala de
 * control detrás de otra, setInterval en la página baja a una vez por segundo
 * (y a una por minuto al rato), y la transmisión saldría congelada.
 *
 * Recibe { cada: ms } para empezar (o cambiar el ritmo) y { cada: 0 } para
 * parar; manda un mensaje vacío en cada tic.
 */
let reloj = null;
self.onmessage = (e) => {
  clearInterval(reloj);
  reloj = null;
  const cada = Number(e.data && e.data.cada) || 0;
  if (cada > 0) reloj = setInterval(() => self.postMessage(0), cada);
};

/*! rev bfb5bbb0d2d82f9f */
