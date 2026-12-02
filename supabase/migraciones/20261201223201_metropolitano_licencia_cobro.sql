-- Metropolitano 2026: quien juega por Costa Rica sin la licencia de la FCA
-- activa paga la licencia de un solo torneo, ₡5 000.
--
-- Pedido del dueño (1/12/2026): «identificar si la persona tiene la licencia
-- activa; si no la tiene, debe pagar 5 mil colones adicionales que equivale a
-- la licencia de 1 solo torneo». El «Procedimiento para el cobro de licencias»
-- de la FCA (Junta Directiva, acta 262, 3/3/2025) lo dice: la licencia es
-- obligatoria en los campeonatos oficiales y en los torneos valederos para
-- Elo (art. 4), el organizador no puede inscribir sin ella y responde por su
-- pago (4.2), y para un único torneo hay una cuota de ₡5 000 netos (art. 8.b).
-- Lo que decidió el dueño:
--   - solo se ofrece la de un torneo (la anual 2026 vence el 31/12);
--   - no la pagan los titulados invitados (GM, IM, WGM) ni los mayores de 65
--     (el reglamento los exonera, art. 7.d; basta la fecha de nacimiento);
--   - quien juega por Costa Rica SIN ID FIDE la paga: no hay cómo comprobarla;
--   - no lleva IVA ni la bajan los códigos de descuento: se suma aparte;
--   - a los ya inscritos se les suma y se les avisa por correo.
--
-- De dónde sale: la lista oficial de la FCA (fcacostarica.com, columna ACTIVO),
-- que la Edge Function licencia-fca carga en interno.fca_licencias con
-- public.fca_licencias_cargar(). Una sola fuente para el formulario, la base y
-- la lista de inscritos: el formulario pregunta a fca_licencia_estado(), la
-- misma tabla con la que cobra metropolitano_inscribir(). Reemplaza la revisión
-- por ajedrezcostarica.com de la migración 20261201050554 (que nunca se
-- desplegó): se quitan sus funciones y metropolitano_avisos_hay() vuelve a no
-- despertar al correo por eso. Las columnas licencia_fca y licencia_revisada_en
-- se quedan: ahora las llena la carga de la lista.
--
-- Ver «La licencia de un torneo» en docs/decisiones/cuentas-y-formularios.md.

-- ===================== La lista de la FCA =====================
create table interno.fca_licencias (
  fide_id text primary key check (fide_id ~ '^[1-9][0-9]{2,11}$'),
  activo boolean not null,
  carnet text
);
create table interno.fca_lista (
  id boolean primary key default true check (id),
  fecha date,
  cargada timestamptz not null,
  filas int not null
);
alter table interno.fca_licencias enable row level security;
alter table interno.fca_lista enable row level security;
revoke all on interno.fca_licencias, interno.fca_lista from public, anon, authenticated;

-- 'con', 'sin', 'no_aparece' o NULL si todavía no hay lista cargada.
create or replace function interno.fca_licencia_de(p_fide text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (select 1 from interno.fca_lista) then null
    else coalesce((select case when l.activo then 'con' else 'sin' end from interno.fca_licencias l
                    where l.fide_id = ltrim(regexp_replace(coalesce(p_fide, ''), '\D', '', 'g'), '0')), 'no_aparece')
  end;
$$;
revoke all on function interno.fca_licencia_de(text) from public, anon, authenticated;

-- ¿Juega por Costa Rica? Federación CRC, o sin federación y viene de Costa Rica.
create or replace function interno.metropolitano_juega_por_cr(p_rol text, p_fed text, p_origen text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_rol = 'jugador' and (upper(btrim(coalesce(p_fed, ''))) = 'CRC'
                  or (btrim(coalesce(p_fed, '')) = '' and p_origen = 'cr')), false);
$$;
revoke all on function interno.metropolitano_juega_por_cr(text, text, text) from public, anon, authenticated;

-- Lo que paga de licencia (₡): 5000 o 0. Las mismas reglas que
-- MetropolitanoReglas.licenciaCrc() en la página.
create or replace function interno.metropolitano_licencia_crc(p_rol text, p_titulo text, p_fed text, p_origen text, p_fide text, p_nacimiento text)
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estado text;
begin
  if not interno.metropolitano_juega_por_cr(p_rol, p_fed, p_origen) then return 0; end if;
  if upper(coalesce(p_titulo, '')) in ('GM', 'IM', 'WGM') then return 0; end if;
  -- Mayores de 65, contados por año como el descuento senior (EDAD_SENIOR, ANIO_TORNEO = 2026).
  if coalesce(p_nacimiento, '') ~ '^\d{4}-' and 2026 - left(p_nacimiento, 4)::int >= 65 then return 0; end if;
  if coalesce(btrim(p_fide), '') = '' then return 5000; end if;
  v_estado := interno.fca_licencia_de(p_fide);
  -- Sin lista cargada no se cobra a quien tiene ID FIDE: no se adivina.
  return case when v_estado is null or v_estado = 'con' then 0 else 5000 end;
end;
$$;
revoke all on function interno.metropolitano_licencia_crc(text, text, text, text, text, text) from public, anon, authenticated;

-- El formulario pregunta por un ID FIDE (dato público, como la lista de la FCA).
create or replace function public.fca_licencia_estado(p_fide text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('estado', interno.fca_licencia_de(p_fide), 'fecha', (select fecha from interno.fca_lista));
$$;
revoke all on function public.fca_licencia_estado(text) from public;
grant execute on function public.fca_licencia_estado(text) to anon, authenticated;

-- La carga de la lista (solo la Edge Function licencia-fca, con la clave de
-- servicio): la reemplaza entera y pone al día el estado de cada inscrito.
-- p_filas: [[fide_id, activo, carnet], ...]. Una lista con menos de mil
-- jugadores se rechaza: es una lista rota, no una federación que se vació.
create or replace function public.fca_licencias_cargar(p_fecha date, p_filas jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) < 1000 then
    raise exception 'La lista de la FCA trae muy pocos jugadores: no se carga.';
  end if;
  delete from interno.fca_licencias where true;
  insert into interno.fca_licencias (fide_id, activo, carnet)
  select distinct on (ltrim(e->>0, '0')) ltrim(e->>0, '0'), (e->>1)::boolean, nullif(btrim(e->>2), '')
    from jsonb_array_elements(p_filas) e
   where ltrim(coalesce(e->>0, ''), '0') ~ '^[1-9][0-9]{2,11}$';
  get diagnostics v_n = row_count;
  insert into interno.fca_lista (id, fecha, cargada, filas) values (true, p_fecha, now(), v_n)
    on conflict (id) do update set fecha = excluded.fecha, cargada = excluded.cargada, filas = excluded.filas;
  update public.metropolitano_inscripciones m
     set licencia_fca = interno.fca_licencia_de(m.fide_id), licencia_revisada_en = now(), licencia_error = null
   where m.estado = 'activa' and m.fide_id is not null and interno.metropolitano_juega_por_cr(m.rol, m.federacion, m.origen)
     and m.licencia_fca is distinct from interno.fca_licencia_de(m.fide_id);
  return v_n;
end;
$$;
revoke all on function public.fca_licencias_cargar(date, jsonb) from public, anon, authenticated;
grant execute on function public.fca_licencias_cargar(date, jsonb) to service_role;

-- ===================== El cobro en cada inscripción =====================
alter table public.metropolitano_inscripciones
  add column licencia_crc int not null default 0 check (licencia_crc in (0, 5000)),
  add column licencia_avisar boolean not null default false,
  add column licencia_aviso_en timestamptz;

-- metropolitano_inscribir(): la licencia se decide por persona, se suma
-- después del IVA (no lo lleva, ni la baja el código) y en colones va exacta.
do $mig$
declare
  d text := pg_get_functiondef('public.metropolitano_inscribir(jsonb)'::regprocedure);
  pares text[][] := array[
    [$a$    calc := calc || r;
    v_total := v_total + (r->>'monto')::numeric;
  end loop;$a$,
     $b$    -- La licencia de la FCA de un torneo (₡5 000) de quien juega por Costa Rica sin
    -- la licencia activa (interno.metropolitano_licencia_crc). Va aparte de `monto`:
    -- no lleva IVA ni la baja el código de descuento (lo decidió el dueño, 1/12/2026).
    r := r || jsonb_build_object('licencia_crc', interno.metropolitano_licencia_crc(r->>'rol', r->>'titulo', x->>'federacion', x->>'origen',
      case when coalesce((r->>'sin_fide')::boolean, false) then null else r->>'fide_id' end, r->>'nacimiento'));
    calc := calc || r;
    v_total := v_total + (r->>'monto')::numeric;
  end loop;$b$],
    [$a$  -- El pago: un solo comprobante por el total.
  if v_total > 0 then$a$,
     $b$  -- La licencia de la FCA, después del IVA: también pide el comprobante.
  v_total := v_total + (select coalesce(sum(round(coalesce((e->>'licencia_crc')::numeric, 0) / 460, 2)), 0) from unnest(calc) e);

  -- El pago: un solo comprobante por el total.
  if v_total > 0 then$b$],
    [$a$      returning id, numero into v_id, v_numero;$a$,
     $b$      returning id, numero into v_id, v_numero;
      -- La licencia: el cobro (en colones exacto) y el estado según la lista de la FCA.
      if (r->>'licencia_crc')::int > 0 or interno.metropolitano_juega_por_cr(r->>'rol', x->>'federacion', x->>'origen') then
        update public.metropolitano_inscripciones
           set licencia_crc = (r->>'licencia_crc')::int,
               monto_usd = monto_usd + round((r->>'licencia_crc')::numeric / 460, 2),
               monto_crc = monto_crc + (r->>'licencia_crc')::int,
               pago_estado = case when (r->>'licencia_crc')::int > 0 then 'por_revisar' else pago_estado end,
               licencia_fca = case when fide_id is not null then interno.fca_licencia_de(fide_id) end,
               licencia_revisada_en = case when fide_id is not null and interno.fca_licencia_de(fide_id) is not null then now() end
         where id = v_id;
      end if;$b$],
    [$a$'monto_usd', v_base + v_iva, 'iva_usd', v_iva);$a$,
     $b$'monto_usd', v_base + v_iva + round((r->>'licencia_crc')::numeric / 460, 2), 'iva_usd', v_iva, 'licencia_crc', (r->>'licencia_crc')::int);$b$],
    [$a$from unnest(calc) e))::int,
    'con_iva', v_con_iva);$a$,
     $b$from unnest(calc) e)
      + (select coalesce(sum(coalesce((e->>'licencia_crc')::numeric, 0) - round(coalesce((e->>'licencia_crc')::numeric, 0) / 460, 2) * 460), 0) from unnest(calc) e))::int,
    'con_iva', v_con_iva);$b$]
  ];
  k int;
begin
  for k in 1 .. array_length(pares, 1) loop
    if (length(d) - length(replace(d, pares[k][1], ''))) / length(pares[k][1]) <> 1 then
      raise exception 'metropolitano_inscribir: el texto % no está una sola vez', k;
    end if;
    d := replace(d, pares[k][1], pares[k][2]);
  end loop;
  execute d;
end;
$mig$;

-- ===================== El aviso a los ya inscritos =====================
-- Tomar lo pendiente (solo la Edge Function metropolitano-correo): un id por
-- envío (el correo va a quien lo mandó y lista a las personas con licencia
-- sumada), marcando todas las filas de ese envío.
create or replace function public.metropolitano_licencia_aviso_tomar()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  with cand as (
    select distinct on (coalesce(m.grupo, m.id)) m.id, m.grupo
      from public.metropolitano_inscripciones m
     where m.estado = 'activa' and m.licencia_avisar and m.licencia_aviso_en is null
     order by coalesce(m.grupo, m.id), m.numero
     limit 20),
  hechos as (
    update public.metropolitano_inscripciones u set licencia_aviso_en = now()
      from cand
     where u.licencia_avisar and u.licencia_aviso_en is null
       and (u.id = cand.id or (cand.grupo is not null and u.grupo = cand.grupo))
    returning cand.id)
  select coalesce(jsonb_agg(distinct id), '[]'::jsonb) into v from hechos;
  return v;
end;
$$;
revoke all on function public.metropolitano_licencia_aviso_tomar() from public, anon, authenticated;
grant execute on function public.metropolitano_licencia_aviso_tomar() to service_role;

-- La base despierta al correo por los pagos, los enlaces pedidos y los avisos
-- de licencia (ya no por la revisión de 20261201050554, que se quita).
create or replace function interno.metropolitano_avisos_hay()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.metropolitano_inscripciones p
                  where (p.es_delegado or p.grupo is null) and p.estado = 'activa' and p.confirmacion_en is not null
                    and p.pago_aviso_intentos < 3
                    and interno.metropolitano_pago_envio(p.id) in ('verificado', 'rechazado')
                    and p.pago_aviso_estado is distinct from interno.metropolitano_pago_envio(p.id))
      or exists (select 1 from public.metropolitano_inscripciones p
                  where p.enlace_pedido_en is not null and p.enlace_pedido_en > coalesce(p.enlace_enviado_en, '-infinity'::timestamptz))
      or exists (select 1 from public.metropolitano_inscripciones p
                  where p.estado = 'activa' and p.licencia_avisar and p.licencia_aviso_en is null);
$$;
revoke execute on function interno.metropolitano_avisos_hay() from public, anon, authenticated;

drop function public.metropolitano_licencias_tomar(boolean, integer);
drop function interno.metropolitano_licencia_toca(public.metropolitano_inscripciones, boolean);

-- La lista de la FCA, al día en la base: cada hora se le pide a licencia-fca
-- que la baje y la cargue (ver supabase/esquema/cron.txt).
select cron.schedule('licencia-fca', '20 * * * *', $cron$select net.http_post(
    url := 'https://bgtijpimpcokxatxxbki.supabase.co/functions/v1/licencia-fca',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"sincronizar": true}'::jsonb,
    timeout_milliseconds := 60000)$cron$);
