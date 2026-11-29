-- Metropolitano 2026: el recordatorio de lo pendiente y la misma persona dos veces.
--
-- Pedidos del dueño (28/11/2026):
--
-- 1. «Recordatorio automático de lo pendiente»: a quien se le avisó que su
--    inscripción quedó aceptada con algo pendiente (la foto, el pago…), si a los
--    3 días sigue faltando, se le vuelve a mandar el aviso, hasta 3 veces y solo
--    antes del torneo (26 de diciembre). Columnas en la fila de quien mandó el
--    envío: pendientes_aviso_en (el último aviso) y pendientes_recordatorios
--    (cuántos recordatorios van). metropolitano_pendientes_tomar() las toma (en
--    un solo update, como los otros avisos) y la Edge Function
--    metropolitano-correo manda el correo en su vuelta de cada 10 minutos. Solo
--    la llama la Edge Function con la clave de servicio.
--
-- 2. «Avisar si ya hay alguien inscrito con esa cédula»: el índice
--    metropolitano_un_documento comparaba el documento tal como se escribió
--    («1-1111-1111» y «111111111» eran dos personas), y el error mezclaba el ID
--    FIDE, el código y la placa. Ahora metropolitano_inscribir() compara el
--    documento sin guiones ni espacios (y la nacionalidad) y dice con qué
--    inscripción choca, o que está dos veces en el mismo grupo; y el índice
--    único compara igual, para que dos envíos a la vez tampoco pasen.
--
-- Ver «El recordatorio de lo pendiente y la misma persona dos veces» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. el recordatorio
alter table public.metropolitano_inscripciones
  add column pendientes_aviso_en timestamptz,
  add column pendientes_recordatorios integer not null default 0;

create or replace function public.metropolitano_pendientes_tomar()
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v jsonb;
begin
  with cand as (
    select p.id from public.metropolitano_inscripciones p
     where p.estado = 'activa' and p.pendientes_aviso_en is not null
       and p.pendientes_aviso_en < now() - interval '3 days'
       and p.pendientes_recordatorios < 3
       and now() < timestamptz '2026-12-26 00:00:00-06'
       and exists (select 1 from public.metropolitano_inscripciones m
                    where (m.id = p.id or (p.grupo is not null and m.grupo = p.grupo)) and m.estado = 'activa' and m.aceptada
                      and (cardinality(m.pendientes) > 0 or m.pago_estado not in ('verificado', 'no_aplica')))
     order by p.pendientes_aviso_en
     limit 20
     for update skip locked),
  hechos as (
    update public.metropolitano_inscripciones u
       set pendientes_aviso_en = now(), pendientes_recordatorios = u.pendientes_recordatorios + 1
      from cand where u.id = cand.id
    returning u.id)
  select coalesce(jsonb_agg(id), '[]'::jsonb) into v from hechos;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_pendientes_tomar() from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. la misma persona dos veces
create unique index metropolitano_un_documento_normal on public.metropolitano_inscripciones
  (upper(regexp_replace(documento, '[^0-9A-Za-z]', '', 'g')), lower(coalesce(nacionalidad, '')))
  where estado = 'activa' and documento is not null;
drop index public.metropolitano_un_documento;

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  v_tit boolean;$a$,
      $a$  v_tit boolean;
  v_dup text;$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    -- Quien compra solo el parqueo no pide hospedaje ni alimentación.$a$,
      $a$    -- La misma persona no se inscribe dos veces: el documento se compara sin guiones ni
    -- espacios, con la nacionalidad (desde el 28/11/2026). Se dice con qué inscripción choca.
    if coalesce(btrim(x->>'documento'), '') <> '' then
      select 'MET-' || lpad(m.numero::text, 4, '0') into v_dup from public.metropolitano_inscripciones m
       where m.estado = 'activa' and m.documento is not null
         and upper(regexp_replace(m.documento, '[^0-9A-Za-z]', '', 'g')) = upper(regexp_replace(x->>'documento', '[^0-9A-Za-z]', '', 'g'))
         and lower(coalesce(m.nacionalidad, '')) = lower(coalesce(nullif(btrim(x->>'nacionalidad'), ''), ''))
       limit 1;
      if v_dup is not null then
        return jsonb_build_object('ok', false, 'persona', i, 'error', (case when quien = '' then 'Ya' else quien || 'ya' end) || ' hay una inscripción con el documento ' || btrim(x->>'documento') || ' (' || v_dup
          || '). Si es la misma persona, no hace falta inscribirla otra vez: para corregir algo, usa el enlace del correo de confirmación.');
      end if;
      if exists (select 1 from jsonb_array_elements(v_personas) with ordinality as e(q, k)
                  where k < i and upper(regexp_replace(coalesce(e.q->>'documento', ''), '[^0-9A-Za-z]', '', 'g')) = upper(regexp_replace(x->>'documento', '[^0-9A-Za-z]', '', 'g'))) then
        return jsonb_build_object('ok', false, 'persona', i, 'error', (case when quien = '' then 'El' else quien || 'el' end) || ' documento ' || btrim(x->>'documento') || ' está dos veces en esta inscripción.');
      end if;
    end if;
    -- Quien compra solo el parqueo no pide hospedaje ni alimentación.$a$)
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
