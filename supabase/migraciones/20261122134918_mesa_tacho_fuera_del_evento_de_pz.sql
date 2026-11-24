-- Dos torneos del Tacho Chess 2 (Diversificada y Tercer Ciclo, del 14/11, ya archivados) quedaron en el evento
-- «U20-U16», el mismo donde el 19/11 se vincularon los dos torneos de la Eliminatoria Cantonal JDN de Pérez
-- Zeledón: en la Mesa del árbitro de PZ salían las 151 anotaciones del Tacho, porque todo se filtra por evento.
-- Pasan a un evento propio, del mismo dueño, y siguen archivados. No se borra nada.
insert into public.centroamericano_eventos (evento, dueno_id, marca)
select 'Tacho Chess 2', e.dueno_id, e.marca
  from public.centroamericano_eventos e
 where e.evento = 'U20-U16'
on conflict (evento) do nothing;

update public.centroamericano_torneos t
   set evento = 'Tacho Chess 2'
 where t.evento = 'U20-U16'
   and t.archivado
   and t.tnr in ('p548f0c00a7a34e11a51edba45cda23b2', 'pe71b43bc530d4aaab57f83c0077bca68');
