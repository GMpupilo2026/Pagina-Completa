-- De quién es un código, en el formulario del descanso (22/12/2026).
--
-- Pedido del dueño: «que cuando coloquen el código les salga el nombre de la
-- persona así saben si lo pusieron bien».
--
-- public.metropolitano_descanso_quien(p_codigo): el nombre y las INICIALES de
-- los apellidos («Ana M. S.») del jugador activo con ese código. Alcanza para
-- reconocerlo; el nombre completo, no: los códigos van en orden y muchos son
-- menores, así que probándolos uno por uno saldría la lista de inscritos
-- (en «¿Quién viene?» sale completo solo quien lo aceptó). No da la fecha de
-- nacimiento ni nada más. Con su propio tope en el freno de los envíos
-- públicos ('descanso_nombre'), para que revisar el código no gaste los pedidos.
-- Ver «El descanso pedido» en docs/decisiones/cuentas-y-formularios.md.

create or replace function interno.frenar_envio_publico(p_tipo text, p_ambito text, p_correo text, p_ip text DEFAULT NULL::text)
 returns text
 language plpgsql
 set search_path to 'public'
as $function$
declare
  cab jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ip text := nullif(btrim(coalesce(
                 p_ip,
                 cab->>'cf-connecting-ip',
                 cab->>'x-real-ip',
                 split_part(cab->>'x-forwarded-for', ',', 1))), '');
  v_correo text := nullif(lower(btrim(coalesce(p_correo, ''))), '');
  v_ambito text := left(coalesce(p_ambito, ''), 200);
  -- Topes: por IP en una hora, por correo en el período, total por hora.
  tope_ip int;  tope_correo int;  periodo_correo interval;  tope_total int;
begin
  case p_tipo
    when 'formulario' then tope_ip := 40; tope_correo := null; periodo_correo := null;              tope_total := 300;
    when 'arbitraje'  then tope_ip := 40; tope_correo := 10;   periodo_correo := interval '1 hour'; tope_total := 200;
    when 'solicitud'  then tope_ip := 5;  tope_correo := 3;    periodo_correo := interval '1 day';  tope_total := 30;
    when 'prueba'     then tope_ip := 3;  tope_correo := null; periodo_correo := null;              tope_total := 40;
    when 'encuesta'   then tope_ip := 40; tope_correo := null; periodo_correo := null;              tope_total := 300;
    when 'quiniela'   then tope_ip := 40; tope_correo := 5;    periodo_correo := interval '1 day';  tope_total := 500;
    when 'invitado'   then tope_ip := 30; tope_correo := null; periodo_correo := null;              tope_total := 150;
    -- Espacio de consultas (herramientas-arbitraje.html): cada una llama a la
    -- IA, así que el tope existe para proteger el gasto, no solo para parar un
    -- script. Diez por IP en una hora alcanza de sobra para una familia o un
    -- club haciendo varias preguntas seguidas; cinco por correo al día frena
    -- probar la misma dirección una y otra vez.
    when 'arbitraje_consulta' then tope_ip := 10; tope_correo := 5; periodo_correo := interval '1 day'; tope_total := 80;
    -- Las cuentas de invitado del Centroamericano (cuenta_invitado_frenar).
    when 'cuenta_evento' then tope_ip := 20; tope_correo := null; periodo_correo := null;           tope_total := 150;
    -- El aviso de ausencia desde la página de la familia: una familia avisa
    -- unas pocas al mes. Seis al día por encargado sobra, y frena un enlace
    -- reenviado que alguien se ponga a apretar.
    when 'familia_ausencia' then tope_ip := 12; tope_correo := 6; periodo_correo := interval '1 day'; tope_total := 200;
    -- El descanso pedido del Metropolitano: el «correo» es el código MET-….
    when 'descanso' then tope_ip := 40; tope_correo := 5; periodo_correo := interval '1 day'; tope_total := 200;
    -- Ver de quién es un código, en ese mismo formulario: aparte, para que
    -- revisar el código no gaste los pedidos.
    when 'descanso_nombre' then tope_ip := 60; tope_correo := null; periodo_correo := null;       tope_total := 600;
    else raise exception 'tipo de envío desconocido: %', p_tipo;
  end case;

  -- Dos envíos a la vez del mismo tipo no se cuentan uno al otro por fuera.
  perform pg_advisory_xact_lock(hashtext('envios_publicos:' || p_tipo));

  if v_ip is not null and (select count(*) from interno.envios_publicos
        where tipo = p_tipo and ip = v_ip and creado > now() - interval '1 hour') >= tope_ip then
    return 'Llegaron demasiados envíos seguidos desde tu conexión. Espera un rato e intenta de nuevo.';
  end if;

  if v_correo is not null and tope_correo is not null and (select count(*) from interno.envios_publicos
        where tipo = p_tipo and correo = v_correo and creado > now() - periodo_correo) >= tope_correo then
    return 'Ya recibimos varios envíos con este correo. Espera un rato antes de mandar otro.';
  end if;

  if (select count(*) from interno.envios_publicos
        where tipo = p_tipo and ambito = v_ambito and creado > now() - interval '1 hour') >= tope_total then
    return 'Este formulario está recibiendo demasiados envíos en este momento. Intenta de nuevo en una hora.';
  end if;

  insert into interno.envios_publicos (tipo, ambito, ip, correo)
  values (p_tipo, v_ambito, v_ip, v_correo);

  -- Lo de hace más de dos días ya no cuenta para ningún tope.
  delete from interno.envios_publicos where creado < now() - interval '2 days';
  return null;
end;
$function$;

create or replace function public.metropolitano_descanso_quien(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_num int := interno.metropolitano_codigo_num(p_codigo);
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
