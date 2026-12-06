-- Metropolitano 2026: un grupo con delegado de Costa Rica puede pagar por
-- SICOP (pedido del dueño, 5/12/2026: «agregar la opción de que se hará por
-- SICOP, eso sí si el delegado es nacional. Si es por SICOP, que no pida
-- muchos datos, ya que el tesorero se encargará de todo el proceso»).
--
-- * pago_metodo acepta 'sicop'.
-- * metropolitano_inscribir(p): 'sicop' solo en un grupo cuyo delegado es de
--   Costa Rica (origen 'cr'; al agregar personas a un grupo ya enviado, el
--   delegado de ese grupo). Con SICOP no se piden comprobante, fecha ni hora
--   del pago: solo el nombre de la institución que paga, que va en
--   pago_referencia. La factura tampoco se pide ni se guarda (la tramita el
--   tesorero en SICOP), así que el total va sin el IVA de la factura.
-- * metropolitano_tesoreria_cobro acepta 'sicop' al corregir el cobro.
-- * metropolitano_mi_inscripcion(token) dice el origen del delegado, para que
--   el formulario de agregar personas sepa si ofrece SICOP.
--
-- Ver «El pago por SICOP» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_inscripciones drop constraint metropolitano_inscripciones_pago_metodo_check;
alter table public.metropolitano_inscripciones add constraint metropolitano_inscripciones_pago_metodo_check
  check (pago_metodo in ('colones', 'dolares', 'paypal', 'sinpe', 'sicop'));

do $migracion$
declare
  d text;
  par record;
begin
  ---------------------------------------------------------------- inscribir
  d := pg_get_functiondef('public.metropolitano_inscribir(jsonb)'::regprocedure);
  for par in select * from (values
    (1, $a$    if v_metodo is null or v_metodo not in ('colones', 'dolares', 'paypal', 'sinpe') then
      return jsonb_build_object('ok', false, 'error', 'Elige cómo pagaste.');
    end if;
$a$, $b$    if v_metodo is null or v_metodo not in ('colones', 'dolares', 'paypal', 'sinpe', 'sicop') then
      return jsonb_build_object('ok', false, 'error', 'Elige cómo pagaste.');
    end if;
    -- SICOP: solo un grupo con delegado de Costa Rica, y sin comprobante ni fecha del
    -- pago: el trámite lo hace el tesorero de la institución (desde el 5/12/2026).
    if v_metodo = 'sicop' then
      if not v_grupo_modo or coalesce(case when v_agregado is null then v_personas->0->>'origen'
            else (select dd.origen from public.metropolitano_inscripciones dd where dd.grupo = v_agregado and dd.es_delegado limit 1) end, '') <> 'cr' then
        return jsonb_build_object('ok', false, 'error', 'El pago por SICOP es solo para un grupo con delegado de Costa Rica.');
      end if;
      if length(btrim(coalesce(p->>'pago_referencia', ''))) < 3 then
        return jsonb_build_object('ok', false, 'error', 'Falta el nombre de la institución que paga por SICOP.');
      end if;
      v_comp := null; v_extra := '[]'::jsonb;
    else
$b$),
    (2, $a$      return jsonb_build_object('ok', false, 'error', 'Falta la fecha y la hora del depósito o la transferencia.');
    end if;
  else
$a$, $b$      return jsonb_build_object('ok', false, 'error', 'Falta la fecha y la hora del depósito o la transferencia.');
    end if;
    end if;
  else
$b$),
    (3, $a$  if v_total > 0 and jsonb_typeof(p->'factura') = 'object' then
$a$, $b$  if v_total > 0 and jsonb_typeof(p->'factura') = 'object' and v_metodo is distinct from 'sicop' then
$b$)
  ) as t(n, viejo, nuevo) loop
    if array_length(string_to_array(d, par.viejo), 1) <> 2 then
      raise exception 'inscribir: el reemplazo % no aparece exactamente una vez', par.n;
    end if;
    d := replace(d, par.viejo, par.nuevo);
  end loop;
  execute d;

  ---------------------------------------------------------------- tesorería
  d := pg_get_functiondef('public.metropolitano_tesoreria_cobro(uuid,text,text,date,time without time zone,jsonb,text)'::regprocedure);
  if array_length(string_to_array(d, $a$p_metodo not in ('colones', 'dolares', 'paypal', 'sinpe')$a$), 1) <> 2 then
    raise exception 'tesorería: el reemplazo no aparece exactamente una vez';
  end if;
  d := replace(d, $a$p_metodo not in ('colones', 'dolares', 'paypal', 'sinpe')$a$, $b$p_metodo not in ('colones', 'dolares', 'paypal', 'sinpe', 'sicop')$b$);
  execute d;

  ---------------------------------------------------------------- mi inscripción
  d := pg_get_functiondef('public.metropolitano_mi_inscripcion(text)'::regprocedure);
  if array_length(string_to_array(d, $a$'telefono', d.telefono, 'sexo', d.sexo)$a$), 1) <> 2 then
    raise exception 'mi inscripción: el reemplazo no aparece exactamente una vez';
  end if;
  d := replace(d, $a$'telefono', d.telefono, 'sexo', d.sexo)$a$, $b$'telefono', d.telefono, 'sexo', d.sexo, 'origen', d.origen)$b$);
  execute d;
end
$migracion$;
