-- La vista de solo lectura de la organización del Metropolitano 2026, para la
-- Federación Central de Ajedrez (y quien más haga falta): una página que se
-- abre con un enlace secreto, sin cuenta (metropolitano-avance.html#k=…), y que
-- muestra el avance sin dejar tocar nada.
--
-- Por qué un enlace y no una cuenta: quien mira desde la federación no es del
-- equipo ni tiene cuenta en la Academia, y darle una cuenta para mirar es darle
-- una puerta a todo lo demás. El enlace solo abre ESTA vista, y se apaga.
--
-- Qué hay acá:
--   · metropolitano_org_enlaces: cada enlace, con para quién es. Nadie la lee desde
--     afuera; reparte acceso, así que lleva el trigger de auditoría.
--   · metropolitano_org_enlace_crear / _apagar / _enlaces_ver: solo
--     quien administra.
--   · metropolitano_org_avance(token): todo lo que pinta la vista, de una vez. Para
--     anon. NO trae las notas internas ni el historial completo: las tareas,
--     su fecha, si están hechas y cuándo, quién es responsable, a quién de
--     afuera le corresponden, y las últimas tareas cumplidas (sacadas de las
--     tareas mismas, no del historial, que trae las notas).
--
-- Ver «La vista de la federación» en docs/decisiones/cuentas-y-formularios.md.

create table public.metropolitano_org_enlaces (
  token      text primary key check (token ~ '^[0-9a-f]{64}$'),
  para       text not null check (char_length(btrim(para)) between 1 and 80),
  creado     timestamptz not null default now(),
  creado_por uuid references public.profiles(id) on delete set null,
  visto_at   timestamptz,
  visitas    integer not null default 0
);
comment on table public.metropolitano_org_enlaces is
  'Los enlaces de solo lectura de la organización del Metropolitano 2026 (para la federación). Sin políticas: los escriben y leen solo las funciones metropolitano_org_*.';
alter table public.metropolitano_org_enlaces enable row level security;
revoke all on public.metropolitano_org_enlaces from anon, authenticated;
-- Solo al crear y al apagar: cada visita actualiza visto_at y visitas, y eso
-- no reparte nada (anotarlo llenaría la bitácora de una línea por visita).
create trigger auditar after insert or delete on public.metropolitano_org_enlaces
  for each row execute function interno.auditar();

-- Crear un enlace nuevo. Devuelve el token (el enlace se arma en la página).
create function public.metropolitano_org_enlace_crear(p_para text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo la administración comparte la organización del Metropolitano.';
  end if;
  if p_para is null or char_length(btrim(p_para)) not between 1 and 80 then
    raise exception 'Escribe para quién es el enlace (hasta 80 letras).';
  end if;
  insert into public.metropolitano_org_enlaces (token, para, creado_por)
  values (v_token, btrim(p_para), auth.uid());
  return v_token;
end;
$$;
revoke execute on function public.metropolitano_org_enlace_crear(text) from public, anon;
grant execute on function public.metropolitano_org_enlace_crear(text) to authenticated;

-- Apagar un enlace: quien lo tenga deja de ver la vista.
create function public.metropolitano_org_enlace_apagar(p_token text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo la administración comparte la organización del Metropolitano.';
  end if;
  delete from public.metropolitano_org_enlaces where token = p_token;
end;
$$;
revoke execute on function public.metropolitano_org_enlace_apagar(text) from public, anon;
grant execute on function public.metropolitano_org_enlace_apagar(text) to authenticated;

-- Los enlaces encendidos, para que quien administra los copie o los apague.
create function public.metropolitano_org_enlaces_ver()
returns table (token text, para text, creado timestamptz, creado_por text, visto_at timestamptz, visitas integer)
language sql stable security definer set search_path = public as $$
  select e.token, e.para, e.creado, p.full_name, e.visto_at, e.visitas
    from public.metropolitano_org_enlaces e
    left join public.profiles p on p.id = e.creado_por
   where coalesce((select public.soy_admin()), false)
   order by e.creado desc;
$$;
revoke execute on function public.metropolitano_org_enlaces_ver() from public, anon;
grant execute on function public.metropolitano_org_enlaces_ver() to authenticated;

-- Todo lo que pinta la vista, de una vez. Para anon: la identidad es el token.
create function public.metropolitano_org_avance(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_para text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false);
  end if;
  update public.metropolitano_org_enlaces
     set visto_at = now(), visitas = visitas + 1
   where token = p_token
  returning para into v_para;
  if not found then return jsonb_build_object('ok', false); end if;

  return jsonb_build_object(
    'ok', true,
    'para', v_para,
    'al_dia', now(),
    'tareas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'seccion', t.seccion, 'titulo', t.titulo, 'detalle', t.detalle,
               'para', t.para, 'hecho', t.hecho, 'hecho_en', t.hecho_en,
               'hecho_por', nullif(btrim(hp.full_name), ''),
               'responsable', nullif(btrim(r.full_name), ''),
               'externo', case t.externo
                            when 'tesoreria' then 'Tesorería'
                            when 'elo' then 'Elo'
                            when 'admin_fca' then 'Administrador FCA'
                            when 'otros' then coalesce(t.externo_detalle, 'Otros')
                          end)
             order by t.orden, t.id)
        from public.metropolitano_tareas t
        left join public.profiles r on r.id = t.responsable_id
        left join public.profiles hp on hp.id = t.hecho_por
       where t.activa), '[]'::jsonb),
    -- Las últimas tareas que se cumplieron (no el historial: sin notas).
    'recientes', coalesce((
      select jsonb_agg(jsonb_build_object('titulo', q.titulo, 'quien', q.quien, 'en', q.en) order by q.en desc)
        from (
          select t.titulo, nullif(btrim(p.full_name), '') as quien, t.hecho_en as en
            from public.metropolitano_tareas t
            left join public.profiles p on p.id = t.hecho_por
           where t.activa and t.hecho and t.hecho_en is not null
           order by t.hecho_en desc limit 12) q), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.metropolitano_org_avance(text) from public;
grant execute on function public.metropolitano_org_avance(text) to anon, authenticated;
