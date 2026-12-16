-- Metropolitano 2026: los árbitros ya inscritos con parqueo, sin costo.
--
-- Sigue a metropolitano_parqueo_arbitro_gratis (16/12/2026): el parqueo no se
-- le cobra al árbitro. Al aplicarla había 3 árbitros activos con parqueo,
-- todos con el total (`monto_usd`, `monto_crc`) ya en cero y el pago
-- verificado, pero con `parqueo_usd` guardado de antes. Tesorería
-- (js/metropolitano-tesoreria.js) y Delegaciones (js/metropolitano-delegaciones.js)
-- suman `parqueo_usd` como ingreso del parqueo, así que contaban un dinero que
-- nadie pagó. Se pone en cero solo eso: los días, las placas y el cupo
-- quedan como estaban, y el total no se toca (ya era cero). Una inscripción
-- de árbitro con el total distinto de cero no entra aquí: esa la revisa
-- administración a mano.

update public.metropolitano_inscripciones
   set parqueo_usd = 0
 where rol = 'arbitro'
   and parqueo
   and coalesce(parqueo_usd, 0) > 0
   and coalesce(monto_usd, 0) = 0
   and coalesce(monto_crc, 0) = 0;
