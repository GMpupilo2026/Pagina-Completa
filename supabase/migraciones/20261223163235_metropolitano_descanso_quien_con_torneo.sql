-- El descanso del Metropolitano: al reconocer al jugador, su torneo (23/12/2026).
--
-- Pedido del dueño: «que cuando reconozca que jugador es, le de las opciones y
-- horarios de sus rondas para que no se equivoque seleccionando otro torneo».
--
-- public.metropolitano_descanso_quien() contesta además `torneo` (A, B o U14;
-- nulo si está solo en el Blitz), y la página lo elige sola y muestra solo sus
-- rondas. Lo demás queda igual. Quién juega en cuál no es reservado: sale en el
-- emparejamiento. Ver «El descanso pedido» en
-- docs/decisiones/cuentas-y-formularios.md.

create or replace function public.metropolitano_descanso_quien(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_num int := interno.metropolitano_descanso_numero(p_codigo);
  v_p public.metropolitano_inscripciones;
  v_torneo text;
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
  v_torneo := interno.metropolitano_clasico_de(v_p.torneos);
  return jsonb_build_object('ok', true,
    'nombre', btrim(v_p.nombre) || coalesce(' ' || (
      select string_agg(upper(left(x.palabra, 1)) || '.', ' ' order by x.n)
        from regexp_split_to_table(btrim(v_p.apellidos), '\s+') with ordinality x(palabra, n)
       where x.palabra <> ''), ''),
    'torneo', v_torneo,
    'solo_blitz', v_torneo is null);
end;
$$;
revoke execute on function public.metropolitano_descanso_quien(text) from public;
grant execute on function public.metropolitano_descanso_quien(text) to anon, authenticated;
