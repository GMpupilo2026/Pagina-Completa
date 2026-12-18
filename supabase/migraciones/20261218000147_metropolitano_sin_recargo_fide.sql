-- Metropolitano 2026: inscripción sin el 30 % de recargo para unos ID FIDE.
--
-- Pedido del dueño (17/12/2026): «que se inscriban sin el 30 % de recargo, ya
-- que habían inscrito pero no llenado el formulario». Se apuntaron a tiempo
-- (antes del cierre regular del 16) por otro lado, y el formulario les cobró
-- la tardía. Son: Juan Marvez (6544339) y Carlos Murillo (6504892), que ya
-- llenaron el formulario (su monto se corrigió a mano, con el motivo en
-- `cobro_a_mano`), y Jaime Murillo (6501079), Ricardo Arostegui González
-- (6502032), Ricardo Antonio Moreno Aquino (6502458) y Jesús Alonso Moreno
-- Montero (6503365), que todavía no.
--
-- - interno.metropolitano_persona(): el recargo no se cobra a estos ID FIDE.
--   La misma lista está en js/metropolitano-reglas.js (SIN_RECARGO_FIDE), y
--   verificar-metropolitano.js comprueba que sean iguales.
--
-- Ver «Sin recargo para quien se apuntó a tiempo por otro lado» en
-- docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$  v_recargo := hoy > date '2026-12-16' and hoy <= date '2026-12-20';$a$,
      $a$  -- Sin recargo para quien se apuntó a tiempo por otro lado (pedido del dueño, 17/12/2026):
  -- la misma lista que SIN_RECARGO_FIDE en js/metropolitano-reglas.js.
  v_recargo := hoy > date '2026-12-16' and hoy <= date '2026-12-20'
               and not coalesce(v_fide = any (array['6544339', '6504892', '6501079', '6502032', '6502458', '6503365']), false);$a$)
  );
  c jsonb;
  defs jsonb := '{}';
  f text;
  d text;
begin
  for c in select * from jsonb_array_elements(cambios) loop
    f := c->>0;
    d := coalesce(defs->>f, pg_get_functiondef(f::regprocedure));
    if position(c->>1 in d) = 0 then
      raise exception 'No encontré en % el texto «%»', f, c->>1;
    end if;
    defs := defs || jsonb_build_object(f, replace(d, c->>1, c->>2));
  end loop;
  for f, d in select key, value from jsonb_each_text(defs) loop
    execute d;
  end loop;
end
$migracion$;
