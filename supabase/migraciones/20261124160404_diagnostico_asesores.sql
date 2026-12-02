-- El diagnóstico del curso de los asesores (diagnostico-asesores.html), guardado
-- en la base para que el profe vea cómo le fue a cada uno. Lo pidió el dueño
-- del sitio el 24/11/2026. Ver «El diagnóstico del curso, junto al reloj» en
-- docs/decisiones/clase-en-vivo.md.
--
-- Lo corrige la BASE, no la página: la página manda qué letra eligió en cada
-- pregunta y la nota la saca diagnostico_asesores_enviar(). Así nadie se pone
-- un 30 de 30 desde la consola.
--
-- La clave no se copia acá: el lugar de la buena es una fórmula,
-- (i*3 + i/4) % 4 para la pregunta i (0 a 29, en el orden de la prueba), la
-- misma lugarDe() de js/diagnostico-asesores.js. verificar-diagnostico-asesores.js
-- comprueba que las dos digan lo mismo. Si la prueba cambia de forma (otra
-- cantidad de preguntas o de clases), sube la versión y esta función la
-- rechaza hasta que se le enseñe la nueva.
--
-- Cada intento queda como acta: lo que eligió y la nota de ese día. No
-- reparte permisos ni dinero, así que no lleva auditoría.

create table public.diagnostico_asesores (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.profiles (id) on delete cascade,
  version smallint not null,
  -- Lo que eligió en cada pregunta: 0 = A … 3 = D, null = no la contestó.
  respuestas smallint[] not null check (cardinality(respuestas) = 30),
  aciertos smallint not null check (aciertos between 0 and 30),
  -- Los aciertos de cada una de las seis clases, en orden.
  por_clase smallint[] not null check (cardinality(por_clase) = 6),
  hecho_en timestamptz not null default now()
);
comment on table public.diagnostico_asesores is
  'Cada vez que un asesor hace el diagnóstico del curso (diagnostico-asesores.html): lo que eligió y la nota que le puso la base. La escribe solo diagnostico_asesores_enviar().';
create index diagnostico_asesores_persona_idx on public.diagnostico_asesores (persona_id, hecho_en desc);

alter table public.diagnostico_asesores enable row level security;
revoke all on public.diagnostico_asesores from public, anon, authenticated;
grant select on public.diagnostico_asesores to authenticated;

-- La lee la persona, quien administra y sus profes. Sin política de
-- escritura: entra solo por la función, que corrige.
create policy diagnostico_asesores_ver on public.diagnostico_asesores
  for select to authenticated
  using (persona_id = (select auth.uid())
         or (select public.soy_admin())
         or persona_id in (select interno.alumnos_de((select auth.uid()))));

-- Corrige y guarda. Devuelve la nota tal como quedó en la fila.
create or replace function public.diagnostico_asesores_enviar(p_version smallint, p_respuestas smallint[])
returns table(aciertos smallint, por_clase smallint[], hecho_en timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  yo uuid := (select auth.uid());
  v_por smallint[] := array[0, 0, 0, 0, 0, 0]::smallint[];
  v_total smallint := 0;
  v_id uuid;
  i integer;
  r smallint;
begin
  if yo is null then
    raise exception 'Entra con tu cuenta para guardar el diagnóstico.' using errcode = '42501';
  end if;
  if p_version is distinct from 1 then
    raise exception 'Esta versión del diagnóstico no se puede guardar. Vuelve a cargar la página.' using errcode = '22023';
  end if;
  if p_respuestas is null or cardinality(p_respuestas) <> 30 then
    raise exception 'Faltan respuestas: el diagnóstico tiene 30 preguntas.' using errcode = '22023';
  end if;
  -- Un tope para que nadie llene la tabla: de sobra para practicar.
  if (select count(*) from public.diagnostico_asesores d
       where d.persona_id = yo and d.hecho_en > now() - interval '1 day') >= 50 then
    raise exception 'Ya hiciste el diagnóstico muchas veces hoy. Vuelve a intentarlo mañana.' using errcode = '22023';
  end if;
  for i in 0..29 loop
    r := p_respuestas[i + 1];
    if r is not null and r not between 0 and 3 then
      raise exception 'Una respuesta no es A, B, C ni D.' using errcode = '22023';
    end if;
    -- El lugar de la buena: la misma fórmula que lugarDe() de la página.
    if r = ((i * 3 + i / 4) % 4) then
      v_por[i / 5 + 1] := v_por[i / 5 + 1] + 1;
      v_total := v_total + 1;
    end if;
  end loop;
  insert into public.diagnostico_asesores (persona_id, version, respuestas, aciertos, por_clase)
  values (yo, p_version, p_respuestas, v_total, v_por)
  returning id into v_id;
  return query select d.aciertos, d.por_clase, d.hecho_en
                 from public.diagnostico_asesores d where d.id = v_id;
end;
$$;
revoke execute on function public.diagnostico_asesores_enviar(smallint, smallint[]) from public, anon;
grant execute on function public.diagnostico_asesores_enviar(smallint, smallint[]) to authenticated;
