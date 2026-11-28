-- Metropolitano 2026: la factura electrónica de quien está exonerado del IVA.
--
-- Pedido del dueño (27/11/2026): «en la factura electrónica, agregar que si
-- está exonerado debe adjuntar la exoneración según la ley». Y su decisión:
-- con la exoneración adjunta, NO se cobra el IVA (o se cobra solo la parte
-- que la exoneración no cubre); administración revisa el documento al
-- verificar el pago y, si no vale, rechaza el pago como siempre.
--
-- 1. interno.metropolitano_factura(): si la factura dice «exonerado», pide lo
--    que lleva una factura exonerada en Hacienda: el número del documento de
--    exoneración, la institución que la emitió, la ley o norma que la
--    autoriza, la fecha de emisión (no en el futuro) y el porcentaje exonerado
--    (de 1 a 100), y el documento mismo, ya subido al bucket privado
--    (documento/…, la carpeta que ya reciben los tiquetes y pasaportes; la
--    base comprueba que exista). Todo eso queda en factura.exoneracion.
-- 2. metropolitano_inscribir(): el IVA de cada persona es
--    round(base × 0,13 × (100 − porcentaje) / 100, 2): con el 100 %, cero.
--    La misma cuenta que js/metropolitano-reglas.js (precio, `exoneracion`).
--
-- interno.metropolitano_factura se reescribe entera (es corta y solo la usa
-- inscribir); en inscribir se cambian solo las líneas del IVA, con reemplazos
-- de texto sobre su definición en la base (cada uno tiene que encontrar su
-- texto, o la migración falla).
--
-- Ver «La factura de quien está exonerado del IVA» en
-- docs/decisiones/cuentas-y-formularios.md.

create or replace function interno.metropolitano_factura(f jsonb)
returns jsonb
language plpgsql
set search_path to 'public'
as $function$
declare
  v_tipo text := coalesce(f->>'tipo', '');
  v_num text := regexp_replace(coalesce(f->>'identificacion', ''), '[\s-]', '', 'g');
  v_nombre text := btrim(coalesce(f->>'nombre', ''));
  v_correo text := lower(btrim(coalesce(f->>'correo', '')));
  v_copia text := nullif(lower(btrim(coalesce(f->>'correo_copia', ''))), '');
  v_tel text := nullif(btrim(coalesce(f->>'telefono', '')), '');
  v_act text := nullif(btrim(coalesce(f->>'actividad', '')), '');
  e jsonb := f->'exoneracion';
  v_exo jsonb;
  v_pct int;
begin
  if v_tipo not in ('fisica', 'juridica', 'dimex', 'nite', 'extranjero') then
    raise exception 'elige el tipo de identificación.';
  end if;
  if (v_tipo = 'fisica' and v_num !~ '^\d{9}$')
     or (v_tipo = 'juridica' and v_num !~ '^\d{10}$')
     or (v_tipo = 'dimex' and v_num !~ '^\d{11,12}$')
     or (v_tipo = 'nite' and v_num !~ '^\d{10}$')
     or (v_tipo = 'extranjero' and v_num !~ '^[A-Za-z0-9]{4,20}$') then
    raise exception 'revisa el número de identificación.';
  end if;
  if length(v_nombre) < 2 or length(v_nombre) > 100 then
    raise exception 'falta el nombre o la razón social.';
  end if;
  if v_correo !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' or length(v_correo) > 120 then
    raise exception 'revisa el correo para la factura.';
  end if;
  if v_copia is not null and v_copia !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then
    raise exception 'revisa el correo de copia.';
  end if;
  if v_tel is not null and length(regexp_replace(v_tel, '\D', '', 'g')) not between 8 and 15 then
    raise exception 'revisa el teléfono.';
  end if;
  if v_act is not null and v_act !~ '^[0-9.]{4,10}$' then
    raise exception 'revisa el código de actividad económica.';
  end if;
  if v_tipo <> 'extranjero' and (btrim(coalesce(f->>'provincia', '')) = '' or btrim(coalesce(f->>'canton', '')) = ''
       or btrim(coalesce(f->>'distrito', '')) = '' or btrim(coalesce(f->>'senas', '')) = '') then
    raise exception 'falta la dirección: provincia, cantón, distrito y otras señas.';
  end if;
  -- La exoneración del IVA: con sus datos y el documento adjunto, como lo pide la ley.
  if coalesce((f->>'exonerado')::boolean, false) then
    if jsonb_typeof(e) is distinct from 'object' then
      raise exception 'faltan los datos de la exoneración y el documento.';
    end if;
    if length(btrim(coalesce(e->>'numero', ''))) not between 3 and 40 then
      raise exception 'falta el número del documento de exoneración.';
    end if;
    if length(btrim(coalesce(e->>'institucion', ''))) not between 3 and 100 then
      raise exception 'falta la institución que emitió la exoneración.';
    end if;
    if length(btrim(coalesce(e->>'ley', ''))) not between 3 and 120 then
      raise exception 'falta la ley o norma que autoriza la exoneración.';
    end if;
    if coalesce(e->>'fecha', '') !~ '^(19|20)[0-9]{2}-[01][0-9]-[0-3][0-9]$'
       or (e->>'fecha')::date > (now() at time zone 'America/Costa_Rica')::date then
      raise exception 'revisa la fecha de emisión de la exoneración.';
    end if;
    if coalesce(e->>'porcentaje', '') !~ '^[0-9]{1,3}$' or (e->>'porcentaje')::int not between 1 and 100 then
      raise exception 'el porcentaje exonerado va de 1 a 100.';
    end if;
    v_pct := (e->>'porcentaje')::int;
    if coalesce(e->>'documento', '') !~ '^documento/[a-z0-9-]{8,64}/[A-Za-z0-9._-]{1,70}\.(jpg|png|webp|pdf)$'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'metropolitano-2026' and o.name = e->>'documento') then
      raise exception 'falta adjuntar el documento de la exoneración.';
    end if;
    v_exo := jsonb_build_object('numero', left(btrim(e->>'numero'), 40), 'institucion', left(btrim(e->>'institucion'), 100),
      'ley', left(btrim(e->>'ley'), 120), 'fecha', e->>'fecha', 'porcentaje', v_pct, 'documento', e->>'documento');
  end if;
  return jsonb_build_object(
    'tipo', v_tipo, 'identificacion', v_num, 'nombre', v_nombre,
    'comercial', nullif(left(btrim(coalesce(f->>'comercial', '')), 100), ''),
    'correo', v_correo, 'correo_copia', v_copia, 'telefono', v_tel,
    'provincia', nullif(left(btrim(coalesce(f->>'provincia', '')), 60), ''),
    'canton', nullif(left(btrim(coalesce(f->>'canton', '')), 60), ''),
    'distrito', nullif(left(btrim(coalesce(f->>'distrito', '')), 60), ''),
    'senas', nullif(left(btrim(coalesce(f->>'senas', '')), 160), ''),
    'actividad', v_act)
    || case when v_exo is not null then jsonb_build_object('exoneracion', v_exo) else '{}'::jsonb end;
end;
$function$;
revoke execute on function interno.metropolitano_factura(jsonb) from public, anon, authenticated;

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  v_iva numeric;$a$,
      $a$  v_iva numeric;
  v_tasa_iva numeric := 0.13;$a$),
    -- Exonerado: el IVA baja en su porcentaje (con el 100 %, no se cobra).
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    v_con_iva := true;
    v_total := 0;$a$,
      $a$    v_con_iva := true;
    if jsonb_typeof(v_fac->'exoneracion') = 'object' then
      v_tasa_iva := 0.13 * (100 - (v_fac#>>'{exoneracion,porcentaje}')::numeric) / 100;
    end if;
    v_total := 0;$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      v_total := v_total + v_base + round(v_base * 0.13, 2);$a$,
      $a$      v_total := v_total + v_base + round(v_base * v_tasa_iva, 2);$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      v_iva := case when v_con_iva then round(v_base * 0.13, 2) else 0 end;$a$,
      $a$      v_iva := case when v_con_iva then round(v_base * v_tasa_iva, 2) else 0 end;$a$)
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
