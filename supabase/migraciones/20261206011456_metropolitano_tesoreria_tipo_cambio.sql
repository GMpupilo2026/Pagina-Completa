-- Metropolitano 2026: tesorería ve con qué tipo de cambio se calculó cada
-- inscripción (`tipo_cambio`, el de venta del BCCR del día; ver
-- 20261206011239_metropolitano_tipo_cambio_bccr). Sin él (las de antes del
-- 5/12/2026), la página usa el de las bases.

do $migracion$
declare
  d text;
  viejo text := $a$'monto_usd', m.monto_usd, 'monto_crc', m.monto_crc,$a$;
begin
  d := pg_get_functiondef('public.metropolitano_tesoreria_pagos()'::regprocedure);
  if array_length(string_to_array(d, viejo), 1) <> 2 then
    raise exception 'tesorería: el reemplazo no aparece exactamente una vez';
  end if;
  d := replace(d, viejo, $b$'monto_usd', m.monto_usd, 'monto_crc', m.monto_crc, 'tipo_cambio', m.tipo_cambio,$b$);
  execute d;
end
$migracion$;
