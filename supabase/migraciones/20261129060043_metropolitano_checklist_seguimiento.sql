-- La checklist del Metropolitano 2026 (metropolitano-organizacion.html), con
-- lo que el dueño pidió el 29/11/2026 para empujar el trabajo:
--
--   · «Esperando respuesta»: casi todo depende de otros (el Estadio, la FCA,
--     el ICODER). Una tarea puede decir de quién espera y cuándo volver a
--     preguntar (espera_de, espera_volver). La anota cualquiera del equipo,
--     con metropolitano_tarea_esperar; marcarla como hecha la borra.
--   · Dependencias («bloqueada por»): metropolitano_tareas_dependencias, que
--     escribe quien coordina con metropolitano_tarea_dependencias (deja la
--     lista EXACTAMENTE como llega y no deja armar un círculo). No impide
--     marcar: lo que pasa en la realidad manda; la página avisa.
--   · El documento obligatorio (pide_adjunto): la tarea no se marca como
--     hecha sin un archivo, y el último archivo de una tarea hecha que lo
--     pide no se quita. Lo exige la base, no solo la página.
--   · Montos en colones (monto_estimado, monto_real): los pone quien coordina
--     o el responsable de la tarea, con metropolitano_tarea_montos.
--   · La agenda de los días del torneo (metropolitano_agenda), del 22/12 al
--     4/01, hora por hora, con el encargado del equipo y los voluntarios del
--     turno. La escribe quien coordina; la ve el equipo.
--   · Plantillas (metropolitano_plantillas): la foto de la checklist y la
--     agenda con las fechas contadas desde la ronda 1 (días antes), para la
--     edición siguiente. Es un acta: se guarda tal cual y no se recalcula.
--
-- marcar, guardar y quitar un adjunto ya existen: se toma su definición de la
-- base y se reemplaza solo lo que cambia (cada reemplazo tiene que encontrar
-- su texto, o la migración falla), como en 20261127191452.
--
-- Ver «La checklist del 29/11: esperas, dependencias, documentos, montos,
-- agenda y plantillas» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. columnas nuevas
alter table public.metropolitano_tareas
  add column espera_de text check (espera_de is null or char_length(espera_de) between 1 and 80),
  add column espera_volver date,
  add column pide_adjunto boolean not null default false,
  add column monto_estimado numeric(12, 0) check (monto_estimado is null or monto_estimado between 0 and 9999999999),
  add column monto_real numeric(12, 0) check (monto_real is null or monto_real between 0 and 9999999999),
  add constraint metropolitano_tareas_volver_con_quien check (espera_volver is null or espera_de is not null);

alter table public.metropolitano_tareas_historial drop constraint metropolitano_tareas_historial_accion_check;
alter table public.metropolitano_tareas_historial add constraint metropolitano_tareas_historial_accion_check
  check (accion in ('creo', 'marco', 'desmarco', 'asigno', 'solto', 'tomo', 'nota', 'edito', 'archivo', 'reactivo',
                    'externo', 'adjunto', 'quito_adjunto', 'espera', 'depende', 'monto'));

-- ---------------------------------------------------------------- 2. tablas nuevas
create table public.metropolitano_tareas_dependencias (
  tarea_id   text not null references public.metropolitano_tareas(id) on delete cascade,
  depende_de text not null references public.metropolitano_tareas(id) on delete cascade,
  primary key (tarea_id, depende_de),
  check (tarea_id <> depende_de)
);
create index metropolitano_dependencias_de on public.metropolitano_tareas_dependencias (depende_de);

create table public.metropolitano_agenda (
  id           bigint generated always as identity primary key,
  dia          date not null check (dia between date '2026-12-22' and date '2027-01-04'),
  inicio       time not null,
  fin          time check (fin is null or fin > inicio),
  que          text not null check (char_length(que) between 3 and 200),
  lugar        text check (lugar is null or char_length(lugar) <= 80),
  encargado_id uuid references public.profiles(id) on delete set null,
  personas     text check (personas is null or char_length(personas) <= 300),
  nota         text check (nota is null or char_length(nota) <= 500),
  creado_por   uuid references public.profiles(id) on delete set null,
  creado_en    timestamptz not null default now(),
  cambiado_por uuid references public.profiles(id) on delete set null,
  cambiado_en  timestamptz not null default now()
);
create index metropolitano_agenda_dia on public.metropolitano_agenda (dia, inicio);

create table public.metropolitano_plantillas (
  id         bigint generated always as identity primary key,
  nombre     text not null check (char_length(nombre) between 3 and 80),
  inicio     date not null,
  contenido  jsonb not null,
  creada_por uuid references public.profiles(id) on delete set null,
  creada_en  timestamptz not null default now()
);

-- Lo ven el equipo y administración; nadie las escribe desde afuera.
alter table public.metropolitano_tareas_dependencias enable row level security;
alter table public.metropolitano_agenda enable row level security;
alter table public.metropolitano_plantillas enable row level security;
revoke all on public.metropolitano_tareas_dependencias, public.metropolitano_agenda, public.metropolitano_plantillas
  from public, anon, authenticated;
grant select on public.metropolitano_tareas_dependencias, public.metropolitano_agenda, public.metropolitano_plantillas
  to authenticated;
create policy metropolitano_dependencias_ver on public.metropolitano_tareas_dependencias
  for select to authenticated using ((select interno.metropolitano_en_equipo()));
create policy metropolitano_agenda_ver on public.metropolitano_agenda
  for select to authenticated using ((select interno.metropolitano_en_equipo()));
create policy metropolitano_plantillas_ver on public.metropolitano_plantillas
  for select to authenticated using ((select interno.metropolitano_en_equipo()));

-- ---------------------------------------------------------------- 3. marcar, guardar y quitar un adjunto
do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    -- Marcar como hecha una tarea que pide el documento, sin ningún archivo: no.
    jsonb_build_array('public.metropolitano_tarea_marcar(text,boolean)',
      $a$  if v.hecho is distinct from h then$a$,
      $a$  if h and not v.hecho and v.pide_adjunto
     and not exists (select 1 from public.metropolitano_tareas_adjuntos a where a.tarea_id = p_id) then
    raise exception 'Esta tarea pide el documento: adjúntalo antes de marcarla como hecha.' using errcode = '22023';
  end if;
  if v.hecho is distinct from h then$a$),
    -- Hecha, ya no espera a nadie.
    jsonb_build_array('public.metropolitano_tarea_marcar(text,boolean)',
      $a$hecho_en = case when h then now() end,$a$,
      $a$hecho_en = case when h then now() end,
           espera_de = case when h then null else espera_de end,
           espera_volver = case when h then null else espera_volver end,$a$),
    -- «Pide el documento»: lo pone quien coordina al crear o editar. Si no
    -- viene (archivar), se queda como estaba.
    jsonb_build_array('public.metropolitano_tarea_guardar(jsonb)',
      $a$  vorden integer;
$a$,
      $a$  vorden integer;
  vpide boolean := (p->>'pide_adjunto')::boolean;
$a$),
    jsonb_build_array('public.metropolitano_tarea_guardar(jsonb)',
      $a$(id, seccion, orden, titulo, detalle, para, plataforma, creada_por, cambiada_por)
    values (vid, vsec, vorden, vtit, vdet, vpara, vplat, yo, yo);$a$,
      $a$(id, seccion, orden, titulo, detalle, para, plataforma, pide_adjunto, creada_por, cambiada_por)
    values (vid, vsec, vorden, vtit, vdet, vpara, vplat, coalesce(vpide, false), yo, yo);$a$),
    jsonb_build_array('public.metropolitano_tarea_guardar(jsonb)',
      $a$plataforma = vplat, activa = vact,$a$,
      $a$plataforma = vplat, activa = vact, pide_adjunto = coalesce(vpide, v.pide_adjunto),$a$),
    -- El último archivo de una tarea hecha que pide el documento no se quita.
    jsonb_build_array('public.metropolitano_adjunto_quitar(bigint)',
      $a$  delete from public.metropolitano_tareas_adjuntos where id = p_id;$a$,
      $a$  if exists (select 1 from public.metropolitano_tareas t where t.id = v.tarea_id and t.hecho and t.pide_adjunto)
     and not exists (select 1 from public.metropolitano_tareas_adjuntos a where a.tarea_id = v.tarea_id and a.id <> p_id) then
    raise exception 'Es el documento que pide esta tarea hecha: desmárcala antes de quitarlo, o sube otro primero.';
  end if;
  delete from public.metropolitano_tareas_adjuntos where id = p_id;$a$)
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

-- ---------------------------------------------------------------- 4. esperar, montos y dependencias
-- «Esperando respuesta»: cualquiera del equipo. p_de nulo quita la espera.
create or replace function public.metropolitano_tarea_esperar(p_id text, p_de text, p_volver date)
 returns public.metropolitano_tareas
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_tareas;
  yo uuid := (select auth.uid());
  de text := nullif(trim(coalesce(p_de, '')), '');
  volver date := case when nullif(trim(coalesce(p_de, '')), '') is null then null else p_volver end;
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo el equipo organizador trabaja las tareas.' using errcode = '42501';
  end if;
  if de is not null and char_length(de) > 80 then
    raise exception 'Escribe de quién esperan respuesta en 80 letras como mucho.' using errcode = '22023';
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id for update;
  if not found or not v.activa then
    raise exception 'Esa tarea no existe.' using errcode = 'P0002';
  end if;
  if v.hecho and de is not null then
    raise exception 'Esa tarea ya está hecha: no espera a nadie.' using errcode = '22023';
  end if;
  if v.espera_de is distinct from de or v.espera_volver is distinct from volver then
    update public.metropolitano_tareas
       set espera_de = de, espera_volver = volver, cambiada_por = yo, cambiada_en = now()
     where id = p_id;
    insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle)
    values (p_id, yo, 'espera',
            case when de is null then '(ya respondieron)'
                 else de || case when volver is not null then ' · volver a preguntar el ' || to_char(volver, 'DD/MM') else '' end end);
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_tarea_esperar(text, text, date) from public, anon;
grant execute on function public.metropolitano_tarea_esperar(text, text, date) to authenticated;

-- Los montos, en colones: quien coordina o el responsable de la tarea.
create or replace function public.metropolitano_tarea_montos(p_id text, p_estimado numeric, p_real numeric)
 returns public.metropolitano_tareas
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_tareas;
  yo uuid := (select auth.uid());
  est numeric := round(p_estimado);
  rea numeric := round(p_real);
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo el equipo organizador trabaja las tareas.' using errcode = '42501';
  end if;
  if (est is not null and (est < 0 or est > 9999999999)) or (rea is not null and (rea < 0 or rea > 9999999999)) then
    raise exception 'Los montos van en colones, sin negativos.' using errcode = '22023';
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id for update;
  if not found or not v.activa then
    raise exception 'Esa tarea no existe.' using errcode = 'P0002';
  end if;
  if not coalesce((select interno.metropolitano_coordina()) or v.responsable_id = yo, false) then
    raise exception 'Los montos los pone quien coordina o el responsable de la tarea.' using errcode = '42501';
  end if;
  if v.monto_estimado is distinct from est or v.monto_real is distinct from rea then
    update public.metropolitano_tareas
       set monto_estimado = est, monto_real = rea, cambiada_por = yo, cambiada_en = now()
     where id = p_id;
    insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle)
    values (p_id, yo, 'monto',
            'estimado ' || coalesce('₡' || to_char(est, 'FM999G999G999G999'), 'sin monto')
            || ' · real ' || coalesce('₡' || to_char(rea, 'FM999G999G999G999'), 'sin monto'));
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_tarea_montos(text, numeric, numeric) from public, anon;
grant execute on function public.metropolitano_tarea_montos(text, numeric, numeric) to authenticated;

-- De qué tareas depende una (quien coordina). Deja la lista EXACTAMENTE como
-- llega: para sumar una, se manda la unión con las que ya estaban. Un círculo
-- (A depende de B y B de A, directo o con pasos en el medio) no se deja.
create or replace function public.metropolitano_tarea_dependencias(p_id text, p_de text[])
 returns setof text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  yo uuid := (select auth.uid());
  nuevas text[] := coalesce((select array_agg(distinct x order by x) from unnest(coalesce(p_de, '{}')) x where x is not null), '{}');
  antes text[];
  malas text;
  titulos text;
begin
  if not coalesce((select interno.metropolitano_coordina()), false) then
    raise exception 'Solo quien coordina dice de qué depende una tarea.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.metropolitano_tareas t where t.id = p_id and t.activa) then
    raise exception 'Esa tarea no existe.' using errcode = 'P0002';
  end if;
  if p_id = any (nuevas) then
    raise exception 'Una tarea no puede depender de sí misma.' using errcode = '22023';
  end if;
  select string_agg(x, ', ') into malas
    from unnest(nuevas) x
   where not exists (select 1 from public.metropolitano_tareas t where t.id = x and t.activa);
  if malas is not null then
    raise exception 'Esas tareas no existen: %', malas using errcode = 'P0002';
  end if;
  -- ¿Alguna de las nuevas llega, siguiendo sus dependencias, de vuelta a esta?
  if exists (
    with recursive cadena(id) as (
      select x from unnest(nuevas) x
      union
      select d.depende_de from public.metropolitano_tareas_dependencias d
        join cadena c on c.id = d.tarea_id
       where d.tarea_id <> p_id)
    select 1 from cadena where id = p_id) then
    raise exception 'Eso armaría un círculo: una de esas tareas ya depende de esta.' using errcode = '22023';
  end if;
  select coalesce(array_agg(d.depende_de order by d.depende_de), '{}') into antes
    from public.metropolitano_tareas_dependencias d where d.tarea_id = p_id;
  if antes is distinct from nuevas then
    delete from public.metropolitano_tareas_dependencias d where d.tarea_id = p_id and not (d.depende_de = any (nuevas));
    insert into public.metropolitano_tareas_dependencias (tarea_id, depende_de)
    select p_id, x from unnest(nuevas) x on conflict do nothing;
    select string_agg('«' || t.titulo || '»', ', ' order by t.orden) into titulos
      from public.metropolitano_tareas t where t.id = any (nuevas);
    insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle)
    values (p_id, yo, 'depende', left(coalesce(titulos, '(ya no depende de ninguna)'), 1200));
  end if;
  return query select d.depende_de from public.metropolitano_tareas_dependencias d where d.tarea_id = p_id order by 1;
end;
$function$;
revoke execute on function public.metropolitano_tarea_dependencias(text, text[]) from public, anon;
grant execute on function public.metropolitano_tarea_dependencias(text, text[]) to authenticated;

-- ---------------------------------------------------------------- 5. la agenda de los días del torneo
-- Crear o editar un momento de la agenda (quien coordina). p: {id?, dia,
-- inicio, fin, que, lugar, encargado_id, personas, nota}.
create or replace function public.metropolitano_agenda_guardar(p jsonb)
 returns public.metropolitano_agenda
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_agenda;
  yo uuid := (select auth.uid());
  vid bigint;
  vdia date;
  vini time;
  vfin time;
  vque text := nullif(trim(coalesce(p->>'que', '')), '');
  vlug text := nullif(trim(coalesce(p->>'lugar', '')), '');
  vper text := nullif(trim(coalesce(p->>'personas', '')), '');
  vnota text := nullif(trim(coalesce(p->>'nota', '')), '');
  venc uuid;
begin
  if not coalesce((select interno.metropolitano_coordina()), false) then
    raise exception 'Solo quien coordina arma la agenda.' using errcode = '42501';
  end if;
  begin
    vid := nullif(p->>'id', '')::bigint;
    vdia := nullif(p->>'dia', '')::date;
    vini := nullif(p->>'inicio', '')::time;
    vfin := nullif(p->>'fin', '')::time;
    venc := nullif(p->>'encargado_id', '')::uuid;
  exception when others then
    raise exception 'La fecha o la hora no son válidas.' using errcode = '22023';
  end;
  if vdia is null or vdia not between date '2026-12-22' and date '2027-01-04' then
    raise exception 'El día va del 22 de diciembre al 4 de enero (el montaje y la entrega del Estadio).' using errcode = '22023';
  end if;
  if vini is null then
    raise exception 'Falta la hora de inicio.' using errcode = '22023';
  end if;
  if vfin is not null and vfin <= vini then
    raise exception 'La hora de fin va después de la de inicio.' using errcode = '22023';
  end if;
  if vque is null or char_length(vque) < 3 or char_length(vque) > 200 then
    raise exception 'Escribe qué pasa a esa hora (de 3 a 200 letras).' using errcode = '22023';
  end if;
  if char_length(coalesce(vlug, '')) > 80 or char_length(coalesce(vper, '')) > 300 or char_length(coalesce(vnota, '')) > 500 then
    raise exception 'El lugar es de 80 letras, los voluntarios de 300 y la nota de 500, como mucho.' using errcode = '22023';
  end if;
  if venc is not null and not exists (
      select 1 from public.metropolitano_equipo e where e.persona_id = venc
      union all
      select 1 from public.profiles pr where pr.id = venc and coalesce(pr.is_admin, false)) then
    raise exception 'El encargado tiene que ser del equipo organizador.' using errcode = '22023';
  end if;
  if vid is null then
    insert into public.metropolitano_agenda (dia, inicio, fin, que, lugar, encargado_id, personas, nota, creado_por, cambiado_por)
    values (vdia, vini, vfin, vque, vlug, venc, vper, vnota, yo, yo)
    returning id into vid;
  else
    update public.metropolitano_agenda
       set dia = vdia, inicio = vini, fin = vfin, que = vque, lugar = vlug, encargado_id = venc,
           personas = vper, nota = vnota, cambiado_por = yo, cambiado_en = now()
     where id = vid;
    if not found then
      raise exception 'Ese momento de la agenda ya no está.' using errcode = 'P0002';
    end if;
  end if;
  select * into v from public.metropolitano_agenda a where a.id = vid;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_agenda_guardar(jsonb) from public, anon;
grant execute on function public.metropolitano_agenda_guardar(jsonb) to authenticated;

create or replace function public.metropolitano_agenda_quitar(p_id bigint)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not coalesce((select interno.metropolitano_coordina()), false) then
    raise exception 'Solo quien coordina arma la agenda.' using errcode = '42501';
  end if;
  delete from public.metropolitano_agenda a where a.id = p_id;
  return found;
end;
$function$;
revoke execute on function public.metropolitano_agenda_quitar(bigint) from public, anon;
grant execute on function public.metropolitano_agenda_quitar(bigint) to authenticated;

-- ---------------------------------------------------------------- 6. plantillas para la edición siguiente
-- La foto de la checklist y la agenda, con cada fecha contada desde la ronda 1
-- (dias_antes: 14 quiere decir «dos semanas antes de la primera ronda»).
create or replace function public.metropolitano_plantilla_guardar(p_nombre text)
 returns bigint
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  yo uuid := (select auth.uid());
  n text := nullif(trim(coalesce(p_nombre, '')), '');
  ronda1 constant date := date '2026-12-26';
  vid bigint;
begin
  if not coalesce((select interno.metropolitano_coordina()), false) then
    raise exception 'Solo quien coordina guarda la plantilla.' using errcode = '42501';
  end if;
  if n is null or char_length(n) < 3 or char_length(n) > 80 then
    raise exception 'Ponle un nombre a la plantilla (de 3 a 80 letras).' using errcode = '22023';
  end if;
  insert into public.metropolitano_plantillas (nombre, inicio, contenido, creada_por)
  values (n, ronda1, jsonb_build_object(
    'tareas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'seccion', t.seccion, 'orden', t.orden, 'titulo', t.titulo, 'detalle', t.detalle,
               'dias_antes', case when t.para is not null then ronda1 - t.para end,
               'plataforma', t.plataforma, 'externo', t.externo, 'externo_detalle', t.externo_detalle,
               'pide_adjunto', t.pide_adjunto, 'monto_estimado', t.monto_estimado, 'monto_real', t.monto_real,
               'depende_de', coalesce((select jsonb_agg(d.depende_de order by d.depende_de)
                                         from public.metropolitano_tareas_dependencias d where d.tarea_id = t.id), '[]'::jsonb))
             order by t.orden, t.id)
        from public.metropolitano_tareas t where t.activa), '[]'::jsonb),
    'agenda', coalesce((
      select jsonb_agg(jsonb_build_object(
               'dia_desde_ronda1', a.dia - ronda1, 'inicio', to_char(a.inicio, 'HH24:MI'),
               'fin', to_char(a.fin, 'HH24:MI'), 'que', a.que, 'lugar', a.lugar, 'personas', a.personas, 'nota', a.nota)
             order by a.dia, a.inicio)
        from public.metropolitano_agenda a), '[]'::jsonb)), yo)
  returning id into vid;
  return vid;
end;
$function$;
revoke execute on function public.metropolitano_plantilla_guardar(text) from public, anon;
grant execute on function public.metropolitano_plantilla_guardar(text) to authenticated;

-- ---------------------------------------------------------------- 7. la vista de la federación
-- Suma de quién se espera respuesta y qué tareas la bloquean (sus títulos).
-- Sigue sin las notas, el historial ni los montos.
create or replace function public.metropolitano_org_avance(p_token text)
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
                          end,
               'espera_de', t.espera_de, 'espera_volver', t.espera_volver,
               'bloqueada_por', coalesce((
                 select jsonb_agg(b.titulo order by b.orden)
                   from public.metropolitano_tareas_dependencias d
                   join public.metropolitano_tareas b on b.id = d.depende_de
                  where d.tarea_id = t.id and b.activa and not b.hecho), '[]'::jsonb))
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
