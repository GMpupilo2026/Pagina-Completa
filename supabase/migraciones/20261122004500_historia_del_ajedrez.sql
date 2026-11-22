-- «La historia del ajedrez»: un material nuevo (historia-ajedrez.html, con su
-- contenido en material/historia-del-ajedrez/, detrás de puede_bajar()) para
-- el profe Oscar, que se lo puede compartir a sus alumnos. Pedido del dueño
-- el 21/11/2026. Ver «La historia del ajedrez» en
-- docs/decisiones/cursos-y-material.md.
--
-- Decisiones:
--
-- * Se comparte con la tabla de siempre, material_compartido: así el candado
--   del worker (puede_bajar) ya lo entiende, la bitácora (interno.auditar) lo
--   anota y administración lo ve y lo cambia en admin.html#materiales.
-- * Hasta hoy solo administración escribía ahí (material_compartir). Para que
--   un profesor se lo pase a SUS alumnos hay otra función,
--   material_compartir_alumno(), que exige tres cosas: que el material sea
--   de los que se pueden pasar a los alumnos (hoy solo este: los libros de
--   Materiales de clase NO, porque compartirlos sigue siendo decisión de
--   administración), que quien llama pueda bajarlo, y que sea profesor de
--   ese alumno (soy_profesor_de). La fila queda con otorgado_por = quien la
--   compartió, y un profesor solo quita las que dio él.
-- * material_mis_alumnos() le dice al profesor a cuáles de SUS alumnos ya se
--   les compartió (por quien sea), sin abrirle la tabla: material_compartido
--   sigue siendo de lectura solo para administración. El conjunto de sus
--   alumnos se arma una vez (interno.alumnos_de), no fila por fila.
-- * La primera fila: la cuenta «Profe Oscar»
--   (30761e7a-cb28-49f2-ba55-4b89de9e41d3), la misma de vistas_en_prueba.
--   `on conflict do nothing`: correrla dos veces no falla.

insert into public.material_compartido (producto, persona_id)
values ('historia-del-ajedrez', '30761e7a-cb28-49f2-ba55-4b89de9e41d3')
on conflict do nothing;

create or replace function public.material_compartir_alumno(
  p_producto text,
  p_alumno uuid,
  p_compartir boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_producto is null or p_producto <> all (array['historia-del-ajedrez']) then
    raise exception 'Ese material no se puede compartir con los alumnos desde aquí.' using errcode = '42501';
  end if;
  if p_alumno is null or not exists (select 1 from public.profiles where id = p_alumno) then
    raise exception 'No se encontró esa cuenta.' using errcode = 'P0002';
  end if;
  if not coalesce(
       public.soy_admin()
       or (public.puede_bajar(p_producto) and public.soy_profesor_de(p_alumno)),
       false) then
    raise exception 'Solo puedes compartirlo con tus alumnos, y si tú lo tienes.' using errcode = '42501';
  end if;

  if coalesce(p_compartir, true) then
    insert into public.material_compartido (producto, persona_id, otorgado_por)
    values (p_producto, p_alumno, (select auth.uid()))
    on conflict do nothing;
  else
    delete from public.material_compartido m
    where m.producto = p_producto
      and m.persona_id = p_alumno
      and (m.otorgado_por = (select auth.uid()) or coalesce(public.soy_admin(), false));
  end if;
end;
$$;
revoke execute on function public.material_compartir_alumno(text, uuid, boolean) from public, anon;
grant execute on function public.material_compartir_alumno(text, uuid, boolean) to authenticated;

create or replace function public.material_mis_alumnos(p_producto text)
returns table (alumno_id uuid, lo_di_yo boolean)
language sql
stable
security definer
set search_path = public
as $$
  select m.persona_id, coalesce(m.otorgado_por = (select auth.uid()), false)
  from public.material_compartido m
  where m.producto = p_producto
    and m.persona_id in (select interno.alumnos_de((select auth.uid())));
$$;
revoke execute on function public.material_mis_alumnos(text) from public, anon;
grant execute on function public.material_mis_alumnos(text) to authenticated;
