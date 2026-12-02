-- Metropolitano 2026: el código de descuento puede cubrir solo los torneos que
-- ya se pagaron (pedido del dueño, 29/11/2026). Los 18 códigos del 100 % son de
-- quienes pagaron por el formulario de Google: cubren lo que pagaron (por
-- ejemplo, el B), y si en el formulario agregan otro torneo (el Blitz) les sale
-- la diferencia. El parqueo y la alimentación ya se cobraban aparte: esos
-- códigos son de la inscripción (`aplica` = {inscripcion}).
--
-- - metropolitano_codigos.torneos: los torneos que cubre en la inscripción.
--   NULL = toda la inscripción, como los códigos de antes.
-- - interno.metropolitano_persona devuelve también `montos`, lo de cada torneo.
-- - metropolitano_inscribir descuenta solo lo de esos torneos.
-- - metropolitano_codigo_ver devuelve los torneos, para que el formulario
--   haga la misma cuenta (js/metropolitano-reglas.js, `descuentoTorneos`).

alter table public.metropolitano_codigos add column torneos text[]
  check (torneos is null or (cardinality(torneos) > 0 and torneos <@ array['A', 'B', 'U14', 'BLITZ']));
comment on column public.metropolitano_codigos.torneos is
  'Los torneos que cubre el código en la inscripción (lo ya pagado por otro lado). NULL: toda la inscripción.';

-- Lo que pagó cada quien por el formulario de Google.
update public.metropolitano_codigos c set torneos = v.t
  from (values
    ('MET-RDSG-96TD', array['B', 'BLITZ']),
    ('MET-PEC7-WMBK', array['B']),
    ('MET-HB9C-J5AC', array['B']),
    ('MET-5UM7-F37C', array['B', 'BLITZ']),
    ('MET-KQK9-HMT6', array['A']),
    ('MET-5UJ9-CQWT', array['B']),
    ('MET-YFJV-73M2', array['U14']),
    ('MET-3W2Y-EHBN', array['B', 'BLITZ']),
    ('MET-8BK2-RDE4', array['U14', 'BLITZ']),
    ('MET-P3A6-CUKD', array['U14']),
    ('MET-ACY4-JV96', array['B', 'BLITZ']),
    ('MET-RQ89-S34P', array['B']),
    ('MET-REVC-A6BN', array['U14']),
    ('MET-28F5-7AZX', array['B']),
    ('MET-THV7-E6HN', array['U14', 'BLITZ']),
    ('MET-YY46-TSGE', array['B']),
    ('MET-34CR-NT77', array['B']),
    ('MET-FBV3-JKZN', array['U14', 'BLITZ'])
  ) v(cod, t)
 where c.codigo = v.cod and c.usado_por is null;

create or replace function public.metropolitano_codigo_ver(p_codigo text)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(
    (select jsonb_build_object('ok', true, 'codigo', c.codigo, 'porcentaje', c.porcentaje, 'aplica', to_jsonb(c.aplica), 'torneos', to_jsonb(c.torneos))
       from public.metropolitano_codigos c
      where c.codigo = upper(btrim(coalesce(p_codigo, ''))) and not c.anulado and c.usado_por is null
        and public.metropolitano_recibe()),
    jsonb_build_object('ok', false, 'error', 'Ese código no existe, ya se usó o fue anulado.'));
$function$;

-- Lo de cada torneo, para descontar solo los que cubre el código.
do $$
declare
  d text := pg_get_functiondef('interno.metropolitano_persona'::regproc);
  a text[] := array[
    E'  t text;\nbegin',
    E'    v_total := v_total + round(v_monto, 2);\n',
    E'''monto'', v_total);'];
  b text[] := array[
    E'  t text;\n  v_montos jsonb := ''{}'';\nbegin',
    E'    v_total := v_total + round(v_monto, 2);\n    v_montos := v_montos || jsonb_build_object(t, round(v_monto, 2));\n',
    E'''monto'', v_total, ''montos'', v_montos);'];
  k int;
begin
  for k in 1 .. 3 loop
    if position(a[k] in d) = 0 then
      raise exception 'metropolitano_persona: no se encontró el texto %', k;
    end if;
    d := replace(d, a[k], b[k]);
  end loop;
  execute d;
end $$;

-- El código atado a torneos descuenta solo lo de esos torneos.
do $$
declare
  d text := pg_get_functiondef('public.metropolitano_inscribir(jsonb)'::regprocedure);
  a text[] := array[
    E'    -- baja el monto de esta persona en su porcentaje; con 100 %, no paga.\n',
    E'      select c.porcentaje, c.aplica into v_pct, v_aplica from public.metropolitano_codigos c\n',
    E'''monto_insc'', (r->>''monto'')::numeric);'];
  b text[] := array[
    E'    -- baja el monto de esta persona en su porcentaje; con 100 %, no paga.\n    -- Si el código tiene torneos (los ya pagados), baja solo lo de esos: otro\n    -- torneo que se agregue se paga (desde el 29/11/2026).\n',
    E'      select c.porcentaje, c.aplica,\n             case when c.torneos is null then (r->>''monto'')::numeric\n                  else (select coalesce(sum((r->''montos''->>tt)::numeric), 0) from unnest(c.torneos) tt) end\n        into v_pct, v_aplica, v_menos from public.metropolitano_codigos c\n',
    E'''monto_insc'', v_menos);'];
  k int;
begin
  for k in 1 .. 3 loop
    if position(a[k] in d) = 0 then
      raise exception 'metropolitano_inscribir: no se encontró el texto %', k;
    end if;
    d := replace(d, a[k], b[k]);
  end loop;
  execute d;
end $$;
