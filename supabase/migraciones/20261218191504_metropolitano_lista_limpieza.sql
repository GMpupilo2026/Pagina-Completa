-- La lista de limpieza del Metropolitano 2026, aparte, más abajo en
-- metropolitano-materiales.html, y cinco cosas más para lo que lleva el equipo.
--
-- Pedido del dueño (18/12/2026): «hacer una lista de limpieza separado más
-- abajo: escobas, detergente, papel higiénico, trapeador», y sumar a lo que
-- lleva el equipo «trípodes, 1 laptop, 1 reloj grande para la sala, cinta y
-- cuerda de precaución, botiquín de primeros auxilios». Y, el mismo día,
-- «que se puedan colocar observaciones en cada uno para comunicar detalles».
--
-- Es una columna de la misma tabla (metropolitano_equipo_checklist.lista) y no
-- una tabla aparte: las políticas, el sello de quién la tocó, quién la puede
-- ver (también los ayudantes) y metropolitano_materiales_marcar() valen igual
-- para las dos listas, sin una segunda copia de nada. Las filas que ya había
-- quedan en «equipo».
--
-- Las observaciones son la columna nota (hasta 300 letras). Las escribe quien
-- puede marcar —el equipo y los ayudantes— con metropolitano_materiales_nota(),
-- que toca solo esa columna, como marcar toca solo «listo».
--
-- Ver «La lista de limpieza» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_equipo_checklist
  add column lista text not null default 'equipo' check (lista in ('equipo', 'limpieza'));
comment on column public.metropolitano_equipo_checklist.lista is
  'En qué lista de metropolitano-materiales.html va: «equipo» (lo que lleva el equipo al torneo) o «limpieza».';

insert into public.metropolitano_equipo_checklist (nombre, cantidad, orden, lista) values
  ('Trípodes', null, 180, 'equipo'),
  ('Laptop', '1', 190, 'equipo'),
  ('Reloj grande para la sala', '1', 200, 'equipo'),
  ('Cinta y cuerda de precaución', null, 210, 'equipo'),
  ('Botiquín de primeros auxilios', null, 220, 'equipo'),
  ('Escobas', null, 10, 'limpieza'),
  ('Detergente', null, 20, 'limpieza'),
  ('Papel higiénico', null, 30, 'limpieza'),
  ('Trapeador', null, 40, 'limpieza'),
  -- Sugeridas por Claude y aceptadas por el dueño el mismo día.
  ('Bolsas de basura', null, 50, 'limpieza'),
  ('Basureros', null, 60, 'limpieza'),
  ('Jabón de manos', null, 70, 'limpieza'),
  ('Toallas de papel', null, 80, 'limpieza'),
  ('Alcohol en gel', null, 90, 'limpieza'),
  ('Desinfectante o cloro', null, 100, 'limpieza'),
  ('Trapos', null, 110, 'limpieza'),
  ('Pala para recoger', null, 120, 'limpieza');

-- ---------------------------------------------------------------- las observaciones
alter table public.metropolitano_equipo_checklist
  add column nota text check (nota is null or char_length(nota) between 1 and 300);
comment on column public.metropolitano_equipo_checklist.nota is
  'Observaciones para el resto del equipo (quién lo trae, dónde está, qué falta). La escriben el equipo y los ayudantes con metropolitano_materiales_nota().';

create function public.metropolitano_materiales_nota(p_id bigint, p_nota text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  if not coalesce((select interno.metropolitano_materiales_ayuda()), false) then
    raise exception 'Solo quien ayuda con los materiales del Metropolitano escribe observaciones.' using errcode = '42501';
  end if;
  if char_length(v_nota) > 300 then raise exception 'La observación va hasta 300 letras.'; end if;
  update public.metropolitano_equipo_checklist set nota = v_nota where id = p_id;
  if not found then raise exception 'Eso ya no está en la lista: vuelve a cargar la página.'; end if;
end;
$$;
revoke execute on function public.metropolitano_materiales_nota(bigint, text) from public, anon;
grant execute on function public.metropolitano_materiales_nota(bigint, text) to authenticated;
