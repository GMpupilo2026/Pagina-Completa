-- El descanso del Metropolitano, también con el ID FIDE (23/12/2026).
--
-- El dueño pidió que se pudiera con la cédula. De los 331 jugadores del A, el B
-- y el U14 solo 46 dieron un documento (desde el 6/12 no se le pide a quien
-- elige su ID FIDE), así que decidió: «solo el ID FIDE», que tienen 324.
--
-- interno.metropolitano_descanso_numero(p_texto): el número de la inscripción
-- (el de MET-0012) a partir de lo que se escribió, sea el código o el ID FIDE.
-- Nulo si no tiene forma de ninguno de los dos; 0 si es un ID FIDE que no está
-- inscrito. Cinco cifras o más sin «MET» son un ID FIDE (el más corto que hay
-- tiene seis); los códigos llevan cuatro. No se tocó
-- interno.metropolitano_codigo_num(), que también usa la mesa del árbitro.
--
-- public.metropolitano_descanso_quien() y _pedir() la usan. El tope de cinco
-- solicitudes al día se cuenta por jugador, se escriba el código o el ID FIDE.
-- Ver «El descanso pedido» en docs/decisiones/cuentas-y-formularios.md.

create or replace function interno.metropolitano_descanso_numero(p_texto text)
returns int
language sql
stable
set search_path = ''
as $$
  select case
    when upper(btrim(coalesce(p_texto, ''))) ~ '^((ID[-\s]*)?FIDE[-:\s]*)?[0-9]{5,10}$'
      then coalesce((select p.numero from public.metropolitano_inscripciones p
                      where p.fide_id = regexp_replace(p_texto, '[^0-9]', '', 'g') and p.estado = 'activa'), 0)
    else interno.metropolitano_codigo_num(p_texto)
  end;
$$;
revoke execute on function interno.metropolitano_descanso_numero(text) from public;

create or replace function public.metropolitano_descanso_quien(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_num int := interno.metropolitano_descanso_numero(p_codigo);
  v_p public.metropolitano_inscripciones;
begin
  if v_num is null then
    return jsonb_build_object('ok', false, 'motivo', 'forma');
  end if;
  if interno.frenar_envio_publico('descanso_nombre', 'metropolitano-descanso', null) is not null then
    return jsonb_build_object('ok', false, 'motivo', 'freno');
  end if;
  select p.* into v_p from public.metropolitano_inscripciones p
   where p.numero = v_num and p.estado = 'activa' and p.rol = 'jugador';
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'no_hay');
  end if;
  return jsonb_build_object('ok', true,
    'nombre', btrim(v_p.nombre) || coalesce(' ' || (
      select string_agg(upper(left(x.palabra, 1)) || '.', ' ' order by x.n)
        from regexp_split_to_table(btrim(v_p.apellidos), '\s+') with ordinality x(palabra, n)
       where x.palabra <> ''), ''),
    'solo_blitz', interno.metropolitano_clasico_de(v_p.torneos) is null);
end;
$$;
revoke execute on function public.metropolitano_descanso_quien(text) from public;
grant execute on function public.metropolitano_descanso_quien(text) to anon, authenticated;

create or replace function public.metropolitano_descanso_pedir(p_codigo text, p_nacimiento date, p_torneo text, p_rondas integer[], p_motivo text, p_acepta boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_num int := interno.metropolitano_descanso_numero(p_codigo);
  v_torneo text := upper(btrim(coalesce(p_torneo, '')));
  v_rondas int[];
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_freno text;
  v_p public.metropolitano_inscripciones;
  v_env public.metropolitano_inscripciones;
  v_para text;
  v_sol uuid;
  r int;
begin
  if v_num is null then
    return jsonb_build_object('ok', false, 'error', 'Escribe el código como viene en el gafete o en el correo de confirmación (MET-0012), o el ID FIDE del jugador.');
  end if;
  if p_nacimiento is null or p_nacimiento < date '1920-01-01' or p_nacimiento > date '2024-01-01' then
    return jsonb_build_object('ok', false, 'error', 'Escribe la fecha de nacimiento del jugador.');
  end if;
  if v_torneo not in ('A', 'B', 'U14') then
    return jsonb_build_object('ok', false, 'error', 'Elige el torneo: el descanso se pide en el A, el B o el U14 (el Blitz no lleva).');
  end if;
  select array_agg(distinct x order by x) into v_rondas from unnest(coalesce(p_rondas, '{}')) x;
  if v_rondas is null or cardinality(v_rondas) = 0 then
    return jsonb_build_object('ok', false, 'error', 'Elige la ronda (o las rondas) en que no quieres ser emparejado.');
  end if;
  foreach r in array v_rondas loop
    if r is null or r < 1 or r > 9 then
      return jsonb_build_object('ok', false, 'error', 'Elige rondas de la 1 a la 9.');
    end if;
    if interno.metropolitano_ronda_salio(v_torneo, r) then
      return jsonb_build_object('ok', false, 'error', 'La ronda ' || r || ' ya no se puede pedir: su emparejamiento ya salió. Habla con el árbitro en la sala.');
    end if;
    if interno.metropolitano_descanso_corte(v_torneo, r) <= now() then
      return jsonb_build_object('ok', false, 'error', 'La ronda ' || r || ' ya no se puede pedir: se pide hasta 1 hora antes de que empiece. Habla con el árbitro en la sala.');
    end if;
  end loop;
  if char_length(coalesce(v_motivo, '')) > 500 then
    return jsonb_build_object('ok', false, 'error', 'El motivo es muy largo: 500 letras como mucho.');
  end if;
  if not coalesce(p_acepta, false) then
    return jsonb_build_object('ok', false, 'error', 'Marca la casilla de los datos personales para mandar la solicitud.');
  end if;

  -- Por jugador; un ID FIDE que no está inscrito, por ese ID.
  v_freno := interno.frenar_envio_publico('descanso', 'metropolitano-descanso',
    case when v_num = 0 then 'fide-' || regexp_replace(p_codigo, '[^0-9]', '', 'g') else 'met-' || v_num end);
  if v_freno is not null then
    if v_freno like 'Ya recibimos%' then
      v_freno := 'Ya llegaron varias solicitudes de este jugador hoy. Si no te llega el correo, habla con el árbitro en la sala.';
    end if;
    return jsonb_build_object('ok', false, 'error', v_freno);
  end if;

  select p.* into v_p from public.metropolitano_inscripciones p
   where p.numero = v_num and p.estado = 'activa' and p.rol = 'jugador'
     and p.nacimiento = p_nacimiento
     and interno.metropolitano_clasico_de(p.torneos) = v_torneo;
  if not found then
    return jsonb_build_object('ok', true);
  end if;

  -- A quién: el correo propio del jugador mayor de edad; si es menor o no dio
  -- uno, el de quien lo inscribió (su encargado o el delegado).
  select e.* into v_env from public.metropolitano_inscripciones e where e.id = interno.metropolitano_principal(v_p.id);
  if v_p.nacimiento <= date '2008-12-26' and coalesce(v_p.correo, '') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then
    v_para := lower(btrim(v_p.correo));
  elsif coalesce(v_env.correo, '') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then
    v_para := lower(btrim(v_env.correo));
  elsif coalesce(v_p.correo, '') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then
    v_para := lower(btrim(v_p.correo));
  end if;
  if v_para is null then
    return jsonb_build_object('ok', true);
  end if;

  insert into public.metropolitano_descanso_solicitudes (inscripcion, torneo, motivo, origen, token, para)
  values (v_p.id, v_torneo, v_motivo, 'formulario', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), v_para)
  returning id into v_sol;
  insert into public.metropolitano_descansos (solicitud, inscripcion, torneo, ronda)
  select v_sol, v_p.id, v_torneo, x from unnest(v_rondas) x;
  perform interno.metropolitano_descanso_tocar();
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_descanso_pedir(text, date, text, integer[], text, boolean) from public;
grant execute on function public.metropolitano_descanso_pedir(text, date, text, integer[], text, boolean) to anon, authenticated;
