-- Metropolitano 2026: quien se inscribe puede mandar varios comprobantes, y
-- ninguno se pierde (pedido del dueño, 2/12/2026: «que se muestren en el
-- sistema todos los comprobantes adjuntos y permitir a las personas agregar
-- varios comprobantes»).
--
-- * metropolitano_inscribir(p) acepta, además de `comprobante` (el primero),
--   `comprobantes_extra`: una lista de hasta 9 rutas más. Cada una tiene que
--   existir en el bucket, no repetirse y no ser ya de otra inscripción. Van a
--   `comprobantes_extra` de cada fila del envío como {ruta, por: null, en,
--   origen: 'formulario'}: por es null porque las manda la persona, sin cuenta.
-- * metropolitano_corregir(token, p) ya no REEMPLAZA el comprobante con el
--   nuevo: lo agrega a `comprobantes_extra` (origen 'correccion'), así la
--   organización sigue viendo el que rechazó y el que llegó después. Acepta
--   `comprobantes` (una lista, hasta 5 por vez) además del `comprobante` de
--   antes. El tope del envío es el de tesorería: 1 + 10.
-- * metropolitano_mi_inscripcion(token) dice cuántos comprobantes tiene el
--   envío (`comprobantes`), para que la persona vea que llegaron.
--
-- Ver «Un envío puede tener varios comprobantes» en
-- docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  d text;
  par record;
begin
  ---------------------------------------------------------------- inscribir
  d := pg_get_functiondef('public.metropolitano_inscribir(jsonb)'::regprocedure);
  for par in select * from (values
    (1, $a$  v_comp text := nullif(p->>'comprobante', '');
$a$, $b$  v_comp text := nullif(p->>'comprobante', '');
  -- Los demás comprobantes del formulario (hasta 9): {ruta, por, en, origen}.
  v_extra jsonb := '[]'::jsonb;
  v_ruta text;
$b$),
    (2, $a$      return jsonb_build_object('ok', false, 'error', 'Falta el comprobante de pago.');
    end if;
$a$, $b$      return jsonb_build_object('ok', false, 'error', 'Falta el comprobante de pago.');
    end if;
    if jsonb_typeof(p->'comprobantes_extra') = 'array' then
      if jsonb_array_length(p->'comprobantes_extra') > 9 then
        return jsonb_build_object('ok', false, 'error', 'Se pueden mandar hasta 10 comprobantes.');
      end if;
      for v_ruta in select jsonb_array_elements_text(p->'comprobantes_extra') loop
        if v_ruta !~ '^comprobante/[a-z0-9-]{8,64}/[A-Za-z0-9._-]{1,70}\.(jpg|png|webp|pdf)$'
           or not exists (select 1 from storage.objects o where o.bucket_id = 'metropolitano-2026' and o.name = v_ruta)
           or v_ruta = v_comp or v_extra @> jsonb_build_array(jsonb_build_object('ruta', v_ruta))
           or exists (select 1 from public.metropolitano_inscripciones m
                       where m.comprobante = v_ruta or m.comprobantes_extra @> jsonb_build_array(jsonb_build_object('ruta', v_ruta))) then
          return jsonb_build_object('ok', false, 'error', 'No se pudo leer uno de los comprobantes: vuelve a elegirlo.');
        end if;
        v_extra := v_extra || jsonb_build_array(jsonb_build_object('ruta', v_ruta, 'por', null, 'en', now(), 'origen', 'formulario'));
      end loop;
    end if;
$b$),
    (3, $a$    v_metodo := null; v_comp := null;
$a$, $b$    v_metodo := null; v_comp := null; v_extra := '[]'::jsonb;
$b$),
    (4, $a$      returning id, numero into v_id, v_numero;
$a$, $b$      returning id, numero into v_id, v_numero;
      if v_extra <> '[]'::jsonb then
        update public.metropolitano_inscripciones set comprobantes_extra = v_extra where id = v_id;
      end if;
$b$)
  ) as t(n, viejo, nuevo) loop
    if array_length(string_to_array(d, par.viejo), 1) <> 2 then
      raise exception 'inscribir: el reemplazo % no aparece exactamente una vez', par.n;
    end if;
    d := replace(d, par.viejo, par.nuevo);
  end loop;
  execute d;

  ---------------------------------------------------------------- corregir
  d := pg_get_functiondef('public.metropolitano_corregir(text,jsonb)'::regprocedure);
  for par in select * from (values
    (1, $a$  v_comp text;
$a$, $b$  v_comp text;
  v_comps text[];
  v_extras int;
  v_tiene boolean;
$b$),
    (2, $a$    -- Otro comprobante: el pago del envío vuelve a «por revisar».
    v_comp := nullif(p->>'comprobante', '');
    if v_comp is not null then
      if v_comp !~ '^comprobante/[a-z0-9-]{8,64}/[A-Za-z0-9._-]{1,70}\.(jpg|png|webp|pdf)$'
         or not exists (select 1 from storage.objects o where o.bucket_id = 'metropolitano-2026' and o.name = v_comp) then
        raise exception 'No se pudo leer el comprobante nuevo: vuelve a elegirlo.';
      end if;
      update public.metropolitano_inscripciones
         set comprobante = v_comp, pago_estado = 'por_revisar',
$a$, $b$    -- Otros comprobantes: se AGREGAN (el que había sigue a la vista de la
    -- organización) y el pago del envío vuelve a «por revisar».
    select coalesce(array_agg(distinct r), '{}') into v_comps
      from (select nullif(p->>'comprobante', '') r
            union all
            select jsonb_array_elements_text(case when jsonb_typeof(p->'comprobantes') = 'array' then p->'comprobantes' else '[]'::jsonb end)) s
     where r is not null;
    if cardinality(v_comps) > 5 then
      raise exception 'Se pueden subir hasta 5 comprobantes a la vez.';
    end if;
    if cardinality(v_comps) > 0 then
      if not exists (select 1 from public.metropolitano_inscripciones
                      where (id = v_p.id or (v_p.grupo is not null and grupo = v_p.grupo)) and estado = 'activa' and pago_estado in ('rechazado', 'por_revisar')) then
        raise exception 'Este pago ya está verificado o no tiene costo: no hace falta otro comprobante.';
      end if;
      foreach v_comp in array v_comps loop
        if v_comp !~ '^comprobante/[a-z0-9-]{8,64}/[A-Za-z0-9._-]{1,70}\.(jpg|png|webp|pdf)$'
           or not exists (select 1 from storage.objects o where o.bucket_id = 'metropolitano-2026' and o.name = v_comp) then
          raise exception 'No se pudo leer el comprobante nuevo: vuelve a elegirlo.';
        end if;
        if exists (select 1 from public.metropolitano_inscripciones m
                    where m.comprobante = v_comp or m.comprobantes_extra @> jsonb_build_array(jsonb_build_object('ruta', v_comp))) then
          raise exception 'Ese comprobante ya está en una inscripción.';
        end if;
        select bool_or(m.comprobante is not null), max(jsonb_array_length(m.comprobantes_extra)) into v_tiene, v_extras
          from public.metropolitano_inscripciones m where m.id = v_p.id or (v_p.grupo is not null and m.grupo = v_p.grupo);
        if not coalesce(v_tiene, false) then
          update public.metropolitano_inscripciones m set comprobante = v_comp
           where m.id = v_p.id or (v_p.grupo is not null and m.grupo = v_p.grupo);
        elsif coalesce(v_extras, 0) >= 10 then
          raise exception 'Este envío ya tiene 11 comprobantes: no se pueden agregar más. Escribe a metropolitano@fcacostarica.com.';
        else
          update public.metropolitano_inscripciones m
             set comprobantes_extra = m.comprobantes_extra
                   || jsonb_build_array(jsonb_build_object('ruta', v_comp, 'por', null, 'en', now(), 'origen', 'correccion'))
           where m.id = v_p.id or (v_p.grupo is not null and m.grupo = v_p.grupo);
        end if;
      end loop;
      update public.metropolitano_inscripciones
         set pago_estado = 'por_revisar',
$b$)
  ) as t(n, viejo, nuevo) loop
    if array_length(string_to_array(d, par.viejo), 1) <> 2 then
      raise exception 'corregir: el reemplazo % no aparece exactamente una vez', par.n;
    end if;
    d := replace(d, par.viejo, par.nuevo);
  end loop;
  execute d;

  ---------------------------------------------------------------- mi_inscripcion
  d := pg_get_functiondef('public.metropolitano_mi_inscripcion(text)'::regprocedure);
  for par in select * from (values
    (1, $a$  return jsonb_build_object('ok', true, 'delegacion', v_p.delegacion, 'grupo', v_p.grupo is not null,
$a$, $b$  return jsonb_build_object('ok', true, 'delegacion', v_p.delegacion, 'grupo', v_p.grupo is not null,
    'comprobantes', (case when v_p.comprobante is not null then 1 else 0 end) + jsonb_array_length(coalesce(v_p.comprobantes_extra, '[]'::jsonb)),
$b$)
  ) as t(n, viejo, nuevo) loop
    if array_length(string_to_array(d, par.viejo), 1) <> 2 then
      raise exception 'mi_inscripcion: el reemplazo % no aparece exactamente una vez', par.n;
    end if;
    d := replace(d, par.viejo, par.nuevo);
  end loop;
  execute d;
end;
$migracion$;
