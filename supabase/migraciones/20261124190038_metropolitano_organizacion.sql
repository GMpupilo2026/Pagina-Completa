-- La organización del Metropolitano 2026 (metropolitano-organizacion.html):
-- la checklist de todo lo que hay que tener listo antes del torneo, compartida
-- con el equipo organizador, con quién marcó cada tarea, a quién se le asignó
-- y el historial de quién ha trabajado en qué.
--
-- Ver «La organización del Metropolitano 2026» en
-- docs/decisiones/cuentas-y-formularios.md.
--
-- - metropolitano_equipo: quién es del equipo (y quién coordina: asigna y
--   escribe tareas). Reparte un permiso, así que lleva su bitácora
--   (interno.auditar) y va en VIGILADAS. La escribe solo administración, con
--   metropolitano_equipo_fijar / _quitar.
-- - metropolitano_tareas: una fila por tarea. Nadie la escribe desde afuera:
--   marcar, anotar, asignar y editar son funciones que validan y dejan la
--   línea en el historial.
-- - metropolitano_tareas_historial: quién hizo qué y cuándo. Lo escriben
--   solo esas funciones.
-- Lo ven el equipo y administración; nadie más.

-- ---------------------------------------------------------------- 1. tablas
create table public.metropolitano_equipo (
  persona_id uuid primary key references public.profiles(id) on delete cascade,
  coordina boolean not null default false,
  agregado_por uuid references public.profiles(id) on delete set null,
  agregado_en timestamptz not null default now()
);

create table public.metropolitano_tareas (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  seccion text not null check (char_length(seccion) between 1 and 80),
  orden integer not null default 0,
  titulo text not null check (char_length(titulo) between 3 and 300),
  detalle text check (detalle is null or char_length(detalle) <= 1000),
  para date,
  plataforma boolean not null default false,
  responsable_id uuid references public.profiles(id) on delete set null,
  hecho boolean not null default false,
  hecho_por uuid references public.profiles(id) on delete set null,
  hecho_en timestamptz,
  nota text check (nota is null or char_length(nota) <= 1000),
  activa boolean not null default true,
  creada_por uuid references public.profiles(id) on delete set null,
  creada_en timestamptz not null default now(),
  cambiada_por uuid references public.profiles(id) on delete set null,
  cambiada_en timestamptz not null default now()
);
create index metropolitano_tareas_responsable on public.metropolitano_tareas (responsable_id);

create table public.metropolitano_tareas_historial (
  id bigint generated always as identity primary key,
  tarea_id text not null references public.metropolitano_tareas(id) on delete cascade,
  persona_id uuid references public.profiles(id) on delete set null,
  accion text not null check (accion in ('creo', 'marco', 'desmarco', 'asigno', 'solto', 'tomo', 'nota', 'edito', 'archivo', 'reactivo')),
  detalle text check (detalle is null or char_length(detalle) <= 1200),
  en timestamptz not null default now()
);
create index metropolitano_historial_tarea on public.metropolitano_tareas_historial (tarea_id, en desc);
create index metropolitano_historial_persona on public.metropolitano_tareas_historial (persona_id, en desc);

-- ---------------------------------------------------------------- 2. quién es del equipo
-- Administración siempre; el resto, si está en metropolitano_equipo.
create or replace function interno.metropolitano_en_equipo()
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce((select public.soy_admin()), false)
      or exists (select 1 from public.metropolitano_equipo e where e.persona_id = (select auth.uid()));
$function$;
revoke execute on function interno.metropolitano_en_equipo() from public, anon;
grant execute on function interno.metropolitano_en_equipo() to authenticated;

-- Coordina: administración, o quien tenga coordina = true.
create or replace function interno.metropolitano_coordina()
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce((select public.soy_admin()), false)
      or exists (select 1 from public.metropolitano_equipo e where e.persona_id = (select auth.uid()) and e.coordina);
$function$;
revoke execute on function interno.metropolitano_coordina() from public, anon;
grant execute on function interno.metropolitano_coordina() to authenticated;

-- ---------------------------------------------------------------- 3. RLS
alter table public.metropolitano_equipo enable row level security;
alter table public.metropolitano_tareas enable row level security;
alter table public.metropolitano_tareas_historial enable row level security;
revoke all on public.metropolitano_equipo, public.metropolitano_tareas, public.metropolitano_tareas_historial from public, anon, authenticated;
grant select on public.metropolitano_equipo, public.metropolitano_tareas, public.metropolitano_tareas_historial to authenticated;

-- El permiso no depende de la fila: se pregunta una vez por consulta.
create policy metropolitano_equipo_ver on public.metropolitano_equipo
  for select to authenticated using ((select interno.metropolitano_en_equipo()));
create policy metropolitano_tareas_ver on public.metropolitano_tareas
  for select to authenticated using ((select interno.metropolitano_en_equipo()));
create policy metropolitano_historial_ver on public.metropolitano_tareas_historial
  for select to authenticated using ((select interno.metropolitano_en_equipo()));

create trigger auditar after insert or update or delete on public.metropolitano_equipo
  for each row execute function interno.auditar();

-- ---------------------------------------------------------------- 4. el equipo con su nombre
-- Los del equipo pueden ser de academias distintas y no leerse en profiles:
-- esta función les da solo el nombre de sus compañeros de organización (y de
-- quien aparezca en una tarea o en el historial).
create or replace function public.metropolitano_equipo_ver()
 returns table (persona_id uuid, nombre text, coordina boolean, es_admin boolean, en_equipo boolean, yo boolean)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Esta página es del equipo organizador del Metropolitano.' using errcode = '42501';
  end if;
  return query
    select p.id, coalesce(nullif(trim(p.full_name), ''), 'Sin nombre'),
           coalesce(e.coordina, false) or coalesce(p.is_admin, false),
           coalesce(p.is_admin, false), e.persona_id is not null or coalesce(p.is_admin, false),
           p.id = (select auth.uid())
      from public.profiles p
      left join public.metropolitano_equipo e on e.persona_id = p.id
     where e.persona_id is not null
        or p.id = (select auth.uid())
        or p.id in (select t.responsable_id from public.metropolitano_tareas t where t.responsable_id is not null)
        or p.id in (select t.hecho_por from public.metropolitano_tareas t where t.hecho_por is not null)
        or p.id in (select h.persona_id from public.metropolitano_tareas_historial h where h.persona_id is not null)
     order by 2;
end;
$function$;
revoke execute on function public.metropolitano_equipo_ver() from public, anon;
grant execute on function public.metropolitano_equipo_ver() to authenticated;

-- Solo administración agrega a alguien o le cambia si coordina.
create or replace function public.metropolitano_equipo_fijar(p_persona uuid, p_coordina boolean default false)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración arma el equipo del Metropolitano.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_persona) then
    raise exception 'No se encontró esa cuenta.' using errcode = 'P0002';
  end if;
  insert into public.metropolitano_equipo (persona_id, coordina, agregado_por)
  values (p_persona, coalesce(p_coordina, false), (select auth.uid()))
  on conflict (persona_id) do update set coordina = excluded.coordina;
  return (select e.coordina from public.metropolitano_equipo e where e.persona_id = p_persona);
end;
$function$;
revoke execute on function public.metropolitano_equipo_fijar(uuid, boolean) from public, anon;
grant execute on function public.metropolitano_equipo_fijar(uuid, boolean) to authenticated;

-- Quitar a alguien no borra lo que hizo ni su historial; sí suelta las tareas
-- que tenía sin hacer, para que se vean «sin responsable».
create or replace function public.metropolitano_equipo_quitar(p_persona uuid)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  t record;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración arma el equipo del Metropolitano.' using errcode = '42501';
  end if;
  for t in select x.id from public.metropolitano_tareas x where x.responsable_id = p_persona and not x.hecho loop
    update public.metropolitano_tareas set responsable_id = null, cambiada_por = (select auth.uid()), cambiada_en = now() where id = t.id;
    insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle)
    values (t.id, (select auth.uid()), 'solto', 'Salió del equipo');
  end loop;
  delete from public.metropolitano_equipo where persona_id = p_persona;
  return not exists (select 1 from public.metropolitano_equipo e where e.persona_id = p_persona);
end;
$function$;
revoke execute on function public.metropolitano_equipo_quitar(uuid) from public, anon;
grant execute on function public.metropolitano_equipo_quitar(uuid) to authenticated;

-- Las cuentas que administración puede agregar: busca por nombre entre los
-- profesores y quienes administran (los que dan clase o ayudan a organizar).
create or replace function public.metropolitano_equipo_buscar(p_texto text)
 returns table (persona_id uuid, nombre text, rol text)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  q text := lower(trim(coalesce(p_texto, '')));
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración arma el equipo del Metropolitano.' using errcode = '42501';
  end if;
  if char_length(q) < 2 then
    return;
  end if;
  return query
    select p.id, coalesce(nullif(trim(p.full_name), ''), 'Sin nombre'), p.role
      from public.profiles p
     where (p.role in ('profesor', 'coordinador', 'admin') or coalesce(p.is_admin, false))
       and translate(lower(coalesce(p.full_name, '')), 'áéíóúüñ', 'aeiouun') like '%' || translate(q, 'áéíóúüñ', 'aeiouun') || '%'
     order by 2
     limit 15;
end;
$function$;
revoke execute on function public.metropolitano_equipo_buscar(text) from public, anon;
grant execute on function public.metropolitano_equipo_buscar(text) to authenticated;

-- ---------------------------------------------------------------- 5. trabajar las tareas
-- Marcar o desmarcar: cualquiera del equipo. Vuelve a leer la fila.
create or replace function public.metropolitano_tarea_marcar(p_id text, p_hecho boolean)
 returns public.metropolitano_tareas
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_tareas;
  yo uuid := (select auth.uid());
  h boolean := coalesce(p_hecho, false);
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo el equipo organizador marca tareas.' using errcode = '42501';
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id for update;
  if not found or not v.activa then
    raise exception 'Esa tarea no existe.' using errcode = 'P0002';
  end if;
  if v.hecho is distinct from h then
    update public.metropolitano_tareas
       set hecho = h,
           hecho_por = case when h then yo end,
           hecho_en = case when h then now() end,
           cambiada_por = yo, cambiada_en = now()
     where id = p_id;
    insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion)
    values (p_id, yo, case when h then 'marco' else 'desmarco' end);
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_tarea_marcar(text, boolean) from public, anon;
grant execute on function public.metropolitano_tarea_marcar(text, boolean) to authenticated;

-- La nota de una tarea: cualquiera del equipo. El texto queda en el historial.
create or replace function public.metropolitano_tarea_nota(p_id text, p_nota text)
 returns public.metropolitano_tareas
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_tareas;
  yo uuid := (select auth.uid());
  n text := nullif(trim(coalesce(p_nota, '')), '');
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo el equipo organizador escribe notas.' using errcode = '42501';
  end if;
  if n is not null and char_length(n) > 1000 then
    raise exception 'La nota es de 1000 letras como mucho.' using errcode = '22023';
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id for update;
  if not found or not v.activa then
    raise exception 'Esa tarea no existe.' using errcode = 'P0002';
  end if;
  if v.nota is distinct from n then
    update public.metropolitano_tareas set nota = n, cambiada_por = yo, cambiada_en = now() where id = p_id;
    insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle)
    values (p_id, yo, 'nota', coalesce(n, '(borró la nota)'));
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_tarea_nota(text, text) from public, anon;
grant execute on function public.metropolitano_tarea_nota(text, text) to authenticated;

-- Asignar: quien coordina asigna a cualquiera del equipo (o la deja sin
-- responsable). Los demás solo se toman una tarea sin responsable o sueltan
-- la suya.
create or replace function public.metropolitano_tarea_asignar(p_id text, p_persona uuid)
 returns public.metropolitano_tareas
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_tareas;
  yo uuid := (select auth.uid());
  coordino boolean := coalesce((select interno.metropolitano_coordina()), false);
  que text;
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo el equipo organizador trabaja las tareas.' using errcode = '42501';
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id for update;
  if not found or not v.activa then
    raise exception 'Esa tarea no existe.' using errcode = 'P0002';
  end if;
  if v.responsable_id is not distinct from p_persona then
    return v;
  end if;
  if p_persona is not null and not exists (
      select 1 from public.metropolitano_equipo e where e.persona_id = p_persona
      union all
      select 1 from public.profiles p where p.id = p_persona and coalesce(p.is_admin, false)) then
    raise exception 'Esa persona no es del equipo organizador.' using errcode = '22023';
  end if;
  if coordino then
    que := case when p_persona is null then 'solto' when p_persona = yo then 'tomo' else 'asigno' end;
  elsif p_persona = yo and v.responsable_id is null then
    que := 'tomo';
  elsif p_persona is null and v.responsable_id = yo then
    que := 'solto';
  else
    raise exception 'Solo quien coordina asigna tareas a otra persona. Puedes tomar una tarea sin responsable o soltar la tuya.' using errcode = '42501';
  end if;
  update public.metropolitano_tareas set responsable_id = p_persona, cambiada_por = yo, cambiada_en = now() where id = p_id;
  insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle)
  values (p_id, yo, que,
          case when que = 'asigno' then (select coalesce(nullif(trim(p.full_name), ''), 'Sin nombre') from public.profiles p where p.id = p_persona) end);
  select * into v from public.metropolitano_tareas t where t.id = p_id;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_tarea_asignar(text, uuid) from public, anon;
grant execute on function public.metropolitano_tarea_asignar(text, uuid) to authenticated;

-- Crear o editar una tarea (quien coordina). p: {id?, seccion, titulo,
-- detalle, para, plataforma, activa}. Sin id se crea, al final de su sección.
create or replace function public.metropolitano_tarea_guardar(p jsonb)
 returns public.metropolitano_tareas
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_tareas;
  yo uuid := (select auth.uid());
  vid text := nullif(trim(coalesce(p->>'id', '')), '');
  vsec text := nullif(trim(coalesce(p->>'seccion', '')), '');
  vtit text := nullif(trim(coalesce(p->>'titulo', '')), '');
  vdet text := nullif(trim(coalesce(p->>'detalle', '')), '');
  vpara date;
  vplat boolean := coalesce((p->>'plataforma')::boolean, false);
  vact boolean := coalesce((p->>'activa')::boolean, true);
  vorden integer;
begin
  if not coalesce((select interno.metropolitano_coordina()), false) then
    raise exception 'Solo quien coordina crea o cambia tareas.' using errcode = '42501';
  end if;
  if vsec is null or char_length(vsec) > 80 then
    raise exception 'Falta la sección (80 letras como mucho).' using errcode = '22023';
  end if;
  if vtit is null or char_length(vtit) < 3 or char_length(vtit) > 300 then
    raise exception 'La tarea necesita un título de 3 a 300 letras.' using errcode = '22023';
  end if;
  if vdet is not null and char_length(vdet) > 1000 then
    raise exception 'El detalle es de 1000 letras como mucho.' using errcode = '22023';
  end if;
  begin
    vpara := nullif(p->>'para', '')::date;
  exception when others then
    raise exception 'La fecha no es válida.' using errcode = '22023';
  end;
  if vid is null then
    select max(t.orden) + 10 into vorden from public.metropolitano_tareas t where t.seccion = vsec;
    if vorden is null then
      select coalesce((max(t.orden) / 1000 + 1) * 1000, 1000) + 10 into vorden from public.metropolitano_tareas t;
    end if;
    vid := 'nueva-' || substr(md5(gen_random_uuid()::text), 1, 10);
    insert into public.metropolitano_tareas (id, seccion, orden, titulo, detalle, para, plataforma, creada_por, cambiada_por)
    values (vid, vsec, vorden, vtit, vdet, vpara, vplat, yo, yo);
    insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle) values (vid, yo, 'creo', vtit);
  else
    select * into v from public.metropolitano_tareas t where t.id = vid for update;
    if not found then
      raise exception 'Esa tarea no existe.' using errcode = 'P0002';
    end if;
    if v.seccion <> vsec then
      select coalesce(max(t.orden) + 10, v.orden) into vorden from public.metropolitano_tareas t where t.seccion = vsec;
    else
      vorden := v.orden;
    end if;
    update public.metropolitano_tareas
       set seccion = vsec, titulo = vtit, detalle = vdet, para = vpara, plataforma = vplat, activa = vact,
           orden = vorden, cambiada_por = yo, cambiada_en = now()
     where id = vid;
    insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle)
    values (vid, yo, case when v.activa and not vact then 'archivo' when not v.activa and vact then 'reactivo' else 'edito' end, vtit);
  end if;
  select * into v from public.metropolitano_tareas t where t.id = vid;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_tarea_guardar(jsonb) from public, anon;
grant execute on function public.metropolitano_tarea_guardar(jsonb) to authenticated;

-- ---------------------------------------------------------------- 6. la checklist de partida
-- Las 113 tareas de la checklist del 24/11/2026 (bases 2025 y 2026, FIDE,
-- Ministerio de Salud y lo ya construido en la plataforma). Fechas sugeridas.
insert into public.metropolitano_tareas (id, seccion, orden, titulo, detalle, para, plataforma) values
  ('dir-roles', 'Dirección, acuerdos y dinero', 1010, 'Acuerdo escrito con la FCA: qué hace la FCA, qué hace Ajedrez Integral y quién firma cada cosa', 'Incluye quién cobra, quién paga premios, quién factura y quién responde ante el Estadio.', '2026-11-27', false),
  ('dir-director', 'Dirección, acuerdos y dinero', 1020, 'Nombrar director/a del torneo y un responsable por área', 'Sede, arbitraje, inscripciones y pagos, hospedaje, alimentación, transporte, prensa, voluntarios.', '2026-11-27', false),
  ('dir-dudas-bases', 'Dirección, acuerdos y dinero', 1030, 'Confirmar con la FCA las tres dudas de las bases', '¿El recargo del 30 % se cobra en el blitz? ¿«Mayores de 65» es 65 cumplidos? ¿Los GM, IM y WGM tampoco pagan el blitz? Hoy el formulario lo resolvió como no, sí y no.', '2026-11-27', true),
  ('dir-presupuesto', 'Dirección, acuerdos y dinero', 1040, 'Presupuesto completo de gastos', 'Premios ($2200 A, $1350 B, $610 U14, $900 Blitz = $5060), sede, arbitraje, hospedaje y comida de titulados y árbitros, traslados, seguridad, limpieza, materiales, impresión, trofeos, seguros, cuota de Elo FIDE.', '2026-11-30', false),
  ('dir-equilibrio', 'Dirección, acuerdos y dinero', 1050, 'Calcular el punto de equilibrio: cuántos inscritos que pagan hacen falta', 'Precios 2026: A $75, B $45, U14 $35, Blitz $12; recargo 30 % del 17 al 20/12; −10 % mayores de 65; titulados gratis.', '2026-11-30', false),
  ('dir-patrocinio', 'Dirección, acuerdos y dinero', 1060, 'Cerrar patrocinadores y recibir sus logos', 'Los logos tienen que llegar antes de imprimir la lona y los gafetes.', '2026-12-07', false),
  ('dir-caja', 'Dirección, acuerdos y dinero', 1070, 'Definir quién verifica los comprobantes de pago y cada cuánto', 'En metropolitano-inscritos.html: por revisar, verificado o rechazado. Al verificar o rechazar sale el correo solo.', '2026-11-30', true),
  ('dir-factura', 'Dirección, acuerdos y dinero', 1080, 'Definir quién emite las facturas electrónicas (Hacienda) y en cuántos días', 'El formulario ya pide los datos del receptor y suma el 13 % de IVA a quien pide factura.', '2026-12-04', true),
  ('dir-premios-pago', 'Dirección, acuerdos y dinero', 1090, 'Definir cómo se pagan los premios', 'Efectivo, transferencia o PayPal (extranjeros); recibo firmado por cada premio; los premios no se acumulan; mínimo 4 inscritos y 6 partidas jugadas para premios especiales.', '2026-12-18', false),
  ('dir-codigos', 'Dirección, acuerdos y dinero', 1100, 'Generar los códigos de descuento de rifas y donaciones de la FCA', 'En metropolitano-inscritos.html, «Códigos de descuento» (10 %, 20 % o 100 %).', '2026-12-04', true),
  ('sede-contrato', 'Sede: Estadio Nacional', 2110, 'Contrato o convenio de uso firmado con la administración del Estadio', 'Fechas de juego 26–30/12, montaje (¿24–25/12, Navidad?), desmontaje, y las noches de hospedaje del 20/12 al 2/1. Costo, depósito y horario de puertas.', '2026-11-27', false),
  ('sede-calendario', 'Sede: Estadio Nacional', 2120, 'Preguntar si el Estadio tiene otros eventos del 20/12 al 2/1', 'Conciertos o partidos traen ruido, cierre de accesos y parqueo ocupado.', '2026-11-27', false),
  ('sede-visita', 'Sede: Estadio Nacional', 2130, 'Visita técnica con plano en mano', 'Sala de juego (A, B y U14 juegan a la vez), zona de árbitros, acreditación, sala de análisis, transmisión, bodega, comedor, dormitorios, baños.', '2026-12-01', false),
  ('sede-espacio', 'Sede: Estadio Nacional', 2140, 'Calcular mesas y espacio según inscritos', 'Una mesa por cada dos jugadores más un 10 % de reserva; unos 2,5–3 m² por jugador; separar los torneos con pasillos o vallas.', '2026-12-14', false),
  ('sede-electricidad', 'Sede: Estadio Nacional', 2150, 'Tomacorrientes, regletas y extensiones para árbitros, tableros electrónicos y transmisión', 'Preguntar por respaldo (UPS o planta) si se va la luz.', '2026-12-14', false),
  ('sede-internet', 'Sede: Estadio Nacional', 2160, 'Internet cableado o dedicado para árbitros y transmisión', 'Distinto del wifi del público. Probarlo en la visita técnica.', '2026-12-14', false),
  ('sede-luz', 'Sede: Estadio Nacional', 2170, 'Iluminación, ventilación y temperatura de la sala revisadas', null, '2026-12-01', false),
  ('sede-banos', 'Sede: Estadio Nacional', 2180, 'Baños suficientes y contrato de limpieza en horario de rondas', 'Incluye las duchas del hospedaje.', '2026-12-14', false),
  ('sede-7600', 'Sede: Estadio Nacional', 2190, 'Accesibilidad (Ley 7600)', 'Ruta y rampas sin escalones, baño accesible, mesa para silla de ruedas. La inscripción pregunta quién la usa.', '2026-12-14', false),
  ('sede-parqueo', 'Sede: Estadio Nacional', 2200, 'Saber cuántos espacios de parqueo da el Estadio y a qué precio', 'Luego se configuran en la plataforma (sección Inscripciones).', '2026-12-01', false),
  ('sede-senal', 'Sede: Estadio Nacional', 2210, 'Señalización: rutas, zonas restringidas, baños, comedor, salida de emergencia', 'Las bases piden respetar las zonas restringidas del Estadio.', '2026-12-21', false),
  ('sede-planb', 'Sede: Estadio Nacional', 2220, 'Plan B si la sala cambia o falla algo (lluvia, luz, otro evento)', null, '2026-12-14', false),
  ('leg-salud', 'Permisos, seguros y temas legales', 3230, 'Permiso del Ministerio de Salud para evento de concentración masiva, si aplica', 'Decreto 43432-S. Preguntar en el Área Rectora de Salud de San José el plazo y los requisitos según el número de personas; puede pedir plan de emergencias y Cruz Roja.', '2026-11-27', false),
  ('leg-poliza', 'Permisos, seguros y temas legales', 3240, 'Póliza de responsabilidad civil del evento', 'INS u otra aseguradora. Preguntar si el Estadio la exige a nombre suyo.', '2026-12-04', false),
  ('leg-voluntarios', 'Permisos, seguros y temas legales', 3250, 'Cobertura para personal y voluntarios (riesgos del trabajo o póliza de accidentes)', null, '2026-12-11', false),
  ('leg-exoneracion', 'Permisos, seguros y temas legales', 3260, 'Que el comisionado de asuntos jurídicos de la FCA revise el texto de seguro y exoneración', 'Hoy es un borrador. Si cambia, se sube su versión en la base para saber qué aceptó cada quien.', '2026-11-30', true),
  ('leg-convivencia', 'Permisos, seguros y temas legales', 3270, 'Confirmar las condiciones de convivencia del hospedaje con la FCA y el Estadio', 'Puerta a las 10:30 p.m., no fumar (Ley 9028), no cocinar, sin visitas ni mascotas, menores con su responsable, pérdida del hospedaje sin devolución.', '2026-11-30', true),
  ('leg-emergencias', 'Permisos, seguros y temas legales', 3280, 'Plan de emergencias escrito', 'Brigadista o enfermería en horario de rondas, botiquín, DEA, rutas de evacuación, hospital más cercano y teléfono de la Cruz Roja.', '2026-12-14', false),
  ('leg-menores', 'Permisos, seguros y temas legales', 3290, 'Protocolo de menores', 'Siempre con su responsable o delegado, también en el hospedaje; a quién se avisa si se pierde un niño; nadie del staff a solas con un menor.', '2026-12-14', false),
  ('leg-alimentos', 'Permisos, seguros y temas legales', 3300, 'Permisos sanitarios y carné de manipulación de alimentos de las cocinas', null, '2026-12-11', false),
  ('leg-invitacion', 'Permisos, seguros y temas legales', 3310, 'Plantilla de carta de invitación para visas, y quién la firma', 'La página del torneo dice que se pide a metropolitano@fcacostarica.com.', '2026-11-27', false),
  ('fide-registro', 'FIDE y reglamento deportivo', 4320, 'Registrar en FIDE los cuatro torneos (A, B, U14 y Blitz)', 'Lo hace la FCA. Plazo normal: 3 días antes. Si juega alguien de más de 2700 o una mujer de más de 2500, 30 días antes: el 26 de noviembre.', '2026-11-26', false),
  ('fide-normas', 'FIDE y reglamento deportivo', 4330, 'Decidir si el A da normas de título (MI/GM)', 'Si sí: registro como torneo de normas con 30 días, árbitro principal IA y las condiciones de federaciones y titulados del Reglamento de Títulos.', '2026-11-26', false),
  ('fide-principal', 'FIDE y reglamento deportivo', 4340, 'Contratar al árbitro principal (con licencia FIDE) y a los adjuntos', 'Como guía, un adjunto por cada 20–25 tableros en los clásicos y más gente en el blitz. Confirmar honorarios, hospedaje y comidas.', '2026-11-30', false),
  ('fide-arbitros-plataforma', 'FIDE y reglamento deportivo', 4350, 'Que cada árbitro se inscriba en la plataforma con el rol «Árbitro»', 'Así sale su gafete y se cuenta su cama y su comida.', '2026-12-14', true),
  ('fide-ids', 'FIDE y reglamento deportivo', 4360, 'Tramitar el ID FIDE de los nacionales que no tienen', 'El formulario recoge nombre, documento, nacimiento y correo para tramitarlo; a los extranjeros se lo pide su federación.', '2026-12-21', false),
  ('fide-cuota', 'FIDE y reglamento deportivo', 4370, 'Pagar la cuota de Elo de FIDE de los cuatro torneos', null, '2026-12-18', false),
  ('fide-apelaciones', 'FIDE y reglamento deportivo', 4380, 'Nombrar el Comité de Apelaciones y confirmar el costo de una apelación', 'En 2025 eran los comisionados de competición, arbitraje y asuntos jurídicos, y la apelación costaba $100, a más tardar una hora después de la partida.', '2026-12-11', false),
  ('fide-swiss', 'FIDE y reglamento deportivo', 4390, 'Crear los cuatro torneos en Swiss-Manager con los desempates de las bases', '«Jugadores para Swiss-Manager» en metropolitano-inscritos.html baja un Excel con una hoja por torneo.', '2026-12-21', true),
  ('fide-chessresults', 'FIDE y reglamento deportivo', 4400, 'Publicar los torneos en chess-results y poner los enlaces en admin.html#torneos', 'Sala «metropolitano-2026»: con eso se encienden solas las fichas de resultados y «Mi ronda y mi mesa» del QR del gafete.', '2026-12-23', true),
  ('fide-antitrampas', 'FIDE y reglamento deportivo', 4410, 'Medidas de juego limpio', 'Celulares apagados o guardados (casilleros o bolsas), revisión con detector si hay, transmisión con 15 minutos de retraso, aviso en la sala.', '2026-12-18', false),
  ('fide-reglas-sala', 'FIDE y reglamento deportivo', 4420, 'Reglas de sala impresas y anunciadas', 'Tiempo de espera 30 minutos en clásicos y 3 en blitz; silencio; acompañantes fuera de la zona de juego.', '2026-12-21', false),
  ('fide-tecnica', 'FIDE y reglamento deportivo', 4430, 'Reunión técnica del 25/12 a las 19:00 (solo si algún torneo es todos contra todos)', 'Enlace de Meet listo y avisado.', '2026-12-22', false),
  ('mat-juegos', 'Material de juego', 5440, 'Juegos de piezas y tableros para todas las mesas más un 10 %', 'Inventario de la FCA y préstamos de clubes y de Ajedrez Integral.', '2026-12-14', false),
  ('mat-relojes', 'Material de juego', 5450, 'Relojes digitales con incremento, configurados y con baterías nuevas', 'A 90+30, B 60+30, U14 30+30, Blitz 3+2, todos con incremento desde la jugada 1.', '2026-12-21', false),
  ('mat-dgt', 'Material de juego', 5460, 'Tableros electrónicos para las mesas de arriba y la computadora de transmisión', null, '2026-12-14', false),
  ('mat-planillas', 'Material de juego', 5470, 'Planillas de anotación y lapiceros', 'Clásicos A, B y U14.', '2026-12-18', false),
  ('mat-numeros', 'Material de juego', 5480, 'Números de mesa y rótulos de cada torneo', null, '2026-12-18', false),
  ('mat-mesas', 'Material de juego', 5490, 'Mesas, sillas y manteles', null, '2026-12-14', false),
  ('mat-impresora', 'Material de juego', 5500, 'Impresora, papel y pizarras para publicar los emparejamientos', null, '2026-12-21', false),
  ('mat-computadoras', 'Material de juego', 5510, 'Dos computadoras para los árbitros con Swiss-Manager y su licencia', null, '2026-12-18', false),
  ('mat-banderas', 'Material de juego', 5520, 'Banderas de las federaciones para las mesas de arriba (opcional)', null, '2026-12-21', false),
  ('insc-probar', 'Inscripciones y comunicación (plataforma)', 6530, 'Probar la inscripción completa en vivo en español, inglés y francés', 'Una individual, una delegación con entrenador y acompañante, y un titulado de afuera. Revisar que llegue el correo de confirmación.', '2026-11-28', true),
  ('insc-abrir', 'Inscripciones y comunicación (plataforma)', 6540, 'Revisar la tarjeta del Metropolitano en «Torneos»', 'Se abrió el 24/11 (antes estaba bloqueada con «Pronto»). Comprobar que la información, la inscripción y las bases abran bien.', '2026-11-28', true),
  ('insc-camas', 'Inscripciones y comunicación (plataforma)', 6550, 'Poner la cantidad real de camas en «Hospedaje»', 'Vacío es sin tope. La base cuenta las camas noche por noche y deja de ofrecer cuando se llena.', '2026-12-01', true),
  ('insc-parqueo', 'Inscripciones y comunicación (plataforma)', 6560, 'Configurar el parqueo: precio por vehículo y espacios', 'Sección «🚗 Parqueo» en metropolitano-inscritos.html.', '2026-12-01', true),
  ('insc-menus', 'Inscripciones y comunicación (plataforma)', 6570, 'Cargar las cocinas y los platos con foto y precio por día', null, '2026-12-04', true),
  ('insc-drive', 'Inscripciones y comunicación (plataforma)', 6580, 'Conectar el Drive (puente de Apps Script) y probar que suban las fotos', null, '2026-11-30', true),
  ('insc-pagos-diario', 'Inscripciones y comunicación (plataforma)', 6590, 'Revisar los pagos todos los días y responder los rechazos', null, '2026-12-20', true),
  ('insc-recordatorios', 'Inscripciones y comunicación (plataforma)', 6600, 'Recordatorios de cierre en redes y WhatsApp', '16/12 cierre sin recargo, 20/12 cierre de los clásicos, 26/12 cierre del blitz.', '2026-12-14', false),
  ('insc-canales', 'Inscripciones y comunicación (plataforma)', 6610, 'Quién responde el correo metropolitano@fcacostarica.com y el grupo de WhatsApp (también en inglés)', null, '2026-11-28', false),
  ('insc-quien-viene', 'Inscripciones y comunicación (plataforma)', 6620, 'Anunciar a los titulados confirmados («¿Quién viene?» en la página)', 'Solo salen con nombre quienes dieron el permiso de publicidad.', '2026-12-07', true),
  ('insc-listas', 'Inscripciones y comunicación (plataforma)', 6630, 'Bajar las listas finales para Swiss-Manager y para gafetes', null, '2026-12-21', true),
  ('tit-lista', 'Titulados e invitados internacionales', 7640, 'Lista de GM, IM y WGM a invitar, con prioridad', null, '2026-11-27', false),
  ('tit-condiciones', 'Titulados e invitados internacionales', 7650, 'Condiciones por escrito a cada titulado', 'Hospedaje, comidas, ropa de cama, traslado; ¿honorarios o boleto? En 2025 se pedía escribir a la organización para las condiciones de los GM.', '2026-11-30', false),
  ('tit-confirmados', 'Titulados e invitados internacionales', 7660, 'Cada titulado inscrito con vuelo, tiquete y pasaporte', 'El formulario los pide a los de afuera; a los nacionales, el día de llegada y salida.', '2026-12-14', true),
  ('tit-visas', 'Titulados e invitados internacionales', 7670, 'Cartas de invitación enviadas a quien necesita visa', 'Las visas tardan: cuanto antes.', '2026-12-01', false),
  ('tit-traslados', 'Titulados e invitados internacionales', 7680, 'Traslados del aeropuerto (Juan Santamaría) al Estadio', 'La lista de logística trae los vuelos por día: vehículos, choferes y horarios.', '2026-12-18', true),
  ('tit-bienvenida', 'Titulados e invitados internacionales', 7690, 'Kit de bienvenida y quién recibe a cada delegación', null, '2026-12-18', false),
  ('hosp-camas', 'Hospedaje en el Estadio', 8700, 'Confirmar camas o colchonetas reales y en qué espacios', null, '2026-12-01', false),
  ('hosp-asignacion', 'Hospedaje en el Estadio', 8710, 'Plan de dormitorios: hombres, mujeres, familias y delegaciones', 'Con «Quién duerme cada noche» de la logística.', '2026-12-21', true),
  ('hosp-ropa', 'Hospedaje en el Estadio', 8720, 'Ropa de cama para los titulados', null, '2026-12-18', false),
  ('hosp-duchas', 'Hospedaje en el Estadio', 8730, 'Duchas, agua caliente y horario de limpieza', null, '2026-12-14', false),
  ('hosp-puerta', 'Hospedaje en el Estadio', 8740, 'Control de puerta a las 10:30 p.m. y seguridad nocturna', null, '2026-12-14', false),
  ('hosp-nocturno', 'Hospedaje en el Estadio', 8750, 'Responsable de la organización en la noche, con teléfono 24 horas', null, '2026-12-14', false),
  ('hosp-casilleros', 'Hospedaje en el Estadio', 8760, 'Casilleros o bodega para las pertenencias', null, '2026-12-18', false),
  ('com-cocinas', 'Alimentación', 9770, 'Contratar las cocinas con precio por día', null, '2026-12-04', false),
  ('com-cantidades', 'Alimentación', 9780, 'Cerrar las cantidades con la estimación de la plataforma', 'Platos pagados más un porcentaje de los «Aún no lo sé».', '2026-12-21', true),
  ('com-dietas', 'Alimentación', 9790, 'Pasar a las cocinas la lista de dietas y alergias', null, '2026-12-21', true),
  ('com-comedor', 'Alimentación', 9800, 'Comedor con mesas y horarios que no choquen con las rondas', 'Rondas del A a las 9:00 y 16:00, del B a las 10:00 y 15:00, del U14 a las 9:00, 13:00 y 16:00.', '2026-12-14', false),
  ('com-agua', 'Alimentación', 9810, 'Agua para jugadores y café para árbitros durante las rondas', null, '2026-12-21', false),
  ('com-staff', 'Alimentación', 9820, 'Comidas de titulados, árbitros y voluntarios', null, '2026-12-18', false),
  ('gen-voluntarios', 'Personal y voluntarios', 10830, 'Lista de voluntarios con turnos', 'Acreditación, sala, comedor, hospedaje, transporte, prensa.', '2026-12-11', false),
  ('gen-capacitacion', 'Personal y voluntarios', 10840, 'Capacitar a los voluntarios', 'La acreditación con el QR, las reglas de sala, qué hacer en una emergencia, a quién llamar.', '2026-12-21', false),
  ('gen-camisetas', 'Personal y voluntarios', 10850, 'Camisetas o identificación del staff', null, '2026-12-18', false),
  ('gen-seguridad', 'Personal y voluntarios', 10860, 'Seguridad en la entrada y en la sala', null, '2026-12-14', false),
  ('gen-salud', 'Personal y voluntarios', 10870, 'Brigadista o enfermería durante las rondas', null, '2026-12-14', false),
  ('gen-foto', 'Personal y voluntarios', 10880, 'Fotógrafo y encargado de redes', null, '2026-12-11', false),
  ('acr-gafetes', 'Acreditación y gafetes', 11890, 'Imprimir los gafetes (frente y dorso, con el QR de «Mi ronda y mi mesa»)', 'Un lote cuando cierran los clásicos y otro el 26 para el blitz. En la Brother, el dorso corrido −2,5 mm.', '2026-12-22', true),
  ('acr-porta', 'Acreditación y gafetes', 11900, 'Portagafetes y cintas', null, '2026-12-18', false),
  ('acr-celulares', 'Acreditación y gafetes', 11910, 'Celulares de la entrada probados con metropolitano-acreditacion.html', 'Chrome en Android lee el QR; en iPhone se busca por nombre.', '2026-12-22', true),
  ('acr-mesa', 'Acreditación y gafetes', 11920, 'Mesa de acreditación con internet, extensión y lista impresa de respaldo', null, '2026-12-23', false),
  ('acr-placas', 'Acreditación y gafetes', 11930, 'Lista de placas impresa para la entrada del parqueo', null, '2026-12-23', true),
  ('pre-lichess', 'Transmisión, prensa y difusión', 12940, 'Transmisión en Lichess y su enlace en admin.html#torneos', 'Enciende sola la ficha «Partidas en vivo» de la página.', '2026-12-23', true),
  ('pre-pantalla', 'Transmisión, prensa y difusión', 12950, 'Pantalla o proyector para el público', null, '2026-12-21', false),
  ('pre-redes', 'Transmisión, prensa y difusión', 12960, 'Calendario de publicaciones', 'Cuenta regresiva, titulados confirmados, cierres de inscripción, horarios.', '2026-11-30', false),
  ('pre-medios', 'Transmisión, prensa y difusión', 12970, 'Comunicado a medios deportivos y a las federaciones de la región', null, '2026-12-07', false),
  ('pre-lona', 'Transmisión, prensa y difusión', 12980, 'Lona o fondo con patrocinadores y banner de entrada', null, '2026-12-14', false),
  ('pre-publico', 'Transmisión, prensa y difusión', 12990, 'Decidir si entra público y dónde se ubica', null, '2026-12-11', false),
  ('pre-fotos', 'Transmisión, prensa y difusión', 13000, 'Usar solo las fotos de quienes dieron el permiso de publicidad', 'La lista de inscritos se filtra por ese permiso.', '2026-12-21', true),
  ('prem-trofeos', 'Premiación y ceremonias', 14010, 'Trofeos y medallas por categoría', 'A: 5 premios, B: 7, U14: 6, Blitz: 10.', '2026-12-14', false),
  ('prem-validacion', 'Premiación y ceremonias', 14020, 'Validación previa de atletas sordos (ADAS) y ciegos o de baja visión (ADAES)', 'Para los premios de $75 del B. Pedir la lista a cada asociación.', '2026-12-21', false),
  ('prem-recibos', 'Premiación y ceremonias', 14030, 'Recibos de premios listos para firmar', null, '2026-12-23', false),
  ('prem-inauguracion', 'Premiación y ceremonias', 14040, 'Inauguración corta el 26/12 antes de la ronda 1 del A (9:00)', 'Invitados de honor: FCA, Ministerio del Deporte e ICODER.', '2026-12-18', false),
  ('prem-clausura', 'Premiación y ceremonias', 14050, 'Clausura y premiación el 30/12 después del blitz', null, '2026-12-18', false),
  ('prem-certificados', 'Premiación y ceremonias', 14060, 'Certificados de participación con la marca de agua de Ajedrez Integral', null, '2026-12-23', false),
  ('dia-navidad', 'Montaje y últimos días (22 al 25 de diciembre)', 15070, 'Confirmar personal y acceso al Estadio el 24 y el 25', null, '2026-12-11', false),
  ('dia-montaje', 'Montaje y últimos días (22 al 25 de diciembre)', 15080, 'Montaje: mesas, tableros, relojes configurados, números y señalización', null, '2026-12-25', false),
  ('dia-prueba', 'Montaje y últimos días (22 al 25 de diciembre)', 15090, 'Prueba técnica: internet, transmisión, impresora y acreditación', null, '2026-12-25', false),
  ('dia-ronda1', 'Montaje y últimos días (22 al 25 de diciembre)', 15100, 'Emparejamientos de la ronda 1 del A y del B publicados la noche del 25', 'El U14 empieza el 27.', '2026-12-25', false),
  ('dia-reunion', 'Montaje y últimos días (22 al 25 de diciembre)', 15110, 'Reunión con árbitros y voluntarios', null, '2026-12-25', false),
  ('dia-kit', 'Montaje y últimos días (22 al 25 de diciembre)', 15120, 'Caja de emergencia', 'Baterías, relojes y juegos de repuesto, extensiones, cinta, papel, lapiceros, botiquín.', '2026-12-25', false),
  ('dia-llegadas', 'Montaje y últimos días (22 al 25 de diciembre)', 15130, 'Llegadas de afuera confirmadas con su traslado', 'Del 20 al 25: la logística trae las llegadas por día.', '2026-12-20', true);

-- El equipo de partida (lo pidió el dueño el 24/11/2026): Karina Rojas, Jean
-- Quesada y María Herrera, con sus cuentas de profesor de siempre. Oscar
-- administra, así que ya entra y coordina.
insert into public.metropolitano_equipo (persona_id, coordina)
select p.id, false from public.profiles p
 where p.id in ('324261a2-c194-46f8-a3fc-653cb7a60bbe', '3b98d890-7e37-4926-a674-cdb91c8508dc', 'fe29d06d-1599-42f2-bda5-228660f2fcfb')
on conflict (persona_id) do nothing;
